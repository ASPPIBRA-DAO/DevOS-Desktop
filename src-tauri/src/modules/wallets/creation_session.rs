use bip32::ChildNumber;
use rand::RngCore;
use std::collections::HashMap;
use std::sync::{Arc, LazyLock, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use super::derivation::MAX_DERIVATION_BATCH_COUNT;
use super::limits::sanitize_metadata;
use super::mnemonic::MnemonicService;

/// Limite de sessões simultâneas ativas em memória para prevenção de exaustão de recursos.
pub const MAX_ACTIVE_SESSIONS: usize = 20;

/// TTL padrão de uma sessão em estado Pending (5 minutos).
pub const DEFAULT_PENDING_TTL: Duration = Duration::from_secs(300);

/// TTL de tolerância após uma sessão ser reservada para confirmação atômica no cofre (60 segundos).
pub const RESERVED_TTL: Duration = Duration::from_secs(60);

/// Limite máximo de revelações da mnemônica permitidas por sessão `Pending`.
pub const MAX_REVEALS_PER_SESSION: u8 = 2;

#[derive(Debug, thiserror::Error)]
pub enum SessionError {
    #[error("Creation session not found or expired.")]
    NotFoundOrExpired,

    #[error("Session is in an invalid state for this operation.")]
    InvalidState,

    #[error("Session creation_id mismatch.")]
    CreationIdMismatch,

    #[error("Maximum active sessions limit reached (capacity: {0}).")]
    CapacityExceeded(usize),

    #[error("Session store internal mutex poisoned.")]
    Poisoned,

    #[error("Invalid BIP-39 mnemonic.")]
    InvalidMnemonic,

    #[error("Invalid session parameter: {0}")]
    InvalidParameters(&'static str),

    #[error("Reveal limit reached for this session.")]
    RevealLimitReached,
}

/// Estado formal da sessão de criação no ciclo de vida de custódia.
/// Sessões consumidas são removidas imediatamente do mapa.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionState {
    Pending,
    Reserved,
}

/// Estrutura de material mnemônico com garantia de limpeza via Zeroize e Drop.
#[derive(Zeroize, ZeroizeOnDrop)]
pub struct StagedMnemonic {
    mnemonic: String,
}

impl StagedMnemonic {
    pub fn new(mnemonic: String) -> Self {
        Self { mnemonic }
    }

    pub fn from_zeroizing(mut mnemonic: Zeroizing<String>) -> Self {
        Self {
            mnemonic: std::mem::take(&mut *mnemonic),
        }
    }

    pub fn as_str(&self) -> &str {
        &self.mnemonic
    }

    pub fn to_zeroizing(&self) -> Zeroizing<String> {
        Zeroizing::new(self.mnemonic.clone())
    }

    /// Extrai a mnemônica movendo o buffer existente para `Zeroizing<String>` sem clonar na heap.
    pub fn take_zeroizing(&mut self) -> Zeroizing<String> {
        Zeroizing::new(std::mem::take(&mut self.mnemonic))
    }
}

/// Privado ao módulo para proteger as invariantes da máquina de estados.
struct StagedSession {
    creation_id: String,
    staged: StagedMnemonic,
    target: String,
    account_branch: u32,
    count: u32,
    network_id: String,
    state: SessionState,
    created_at: Instant,
    reserved_at: Option<Instant>,
    reveal_count: u8,
}

/// Dados extraídos ao reservar a sessão para validação e persistência atômica no cofre.
pub struct ReservedSessionData {
    pub creation_id: String,
    pub mnemonic: Zeroizing<String>,
    pub target: String,
    pub account_branch: u32,
    pub count: u32,
    pub network_id: String,
}

type SessionMap = HashMap<String, StagedSession>;

pub struct CreationSessionStore {
    sessions: Mutex<SessionMap>,
    pending_ttl: Duration,
}

impl CreationSessionStore {
    pub fn new(ttl_secs: u64) -> Self {
        Self {
            sessions: Mutex::new(HashMap::new()),
            pending_ttl: Duration::from_secs(ttl_secs),
        }
    }

    /// Inicia uma thread de varredura periódica que encerra automaticamente quando o store é
    /// descartado (usa `Weak`), evitando que segredos expirados permaneçam na RAM em ociosidade.
    pub fn spawn_sweeper(store: &Arc<Self>, interval: Duration) {
        let weak = Arc::downgrade(store);
        let _ = std::thread::Builder::new()
            .name("creation-session-sweeper".into())
            .spawn(move || {
                loop {
                    std::thread::sleep(interval);
                    match weak.upgrade() {
                        Some(store) => {
                            let _ = store.purge_expired();
                        }
                        None => break,
                    }
                }
            });
    }

    /// Adquire o lock do mapa de sessões. Em caso de envenenamento (poisoning),
    /// destrói imediatamente todas as sessões retidas (ZeroizeOnDrop), limpa o flag
    /// de poison para não inutilizar permanentemente o store global e retorna `SessionError::Poisoned`.
    fn lock_or_purge(&self) -> Result<MutexGuard<'_, SessionMap>, SessionError> {
        match self.sessions.lock() {
            Ok(guard) => Ok(guard),
            Err(poisoned) => {
                poisoned.into_inner().clear();
                self.sessions.clear_poison();
                Err(SessionError::Poisoned)
            }
        }
    }

    fn sweep(map: &mut SessionMap, pending_ttl: Duration) {
        map.retain(|_, s| match s.state {
            SessionState::Pending => s.created_at.elapsed() <= pending_ttl,
            SessionState::Reserved => s
                .reserved_at
                .is_some_and(|t| t.elapsed() <= RESERVED_TTL),
        });
    }

    /// Centraliza o padrão `lock -> sweep -> operação`.
    fn with_swept<R>(
        &self,
        op: impl FnOnce(&mut SessionMap) -> Result<R, SessionError>,
    ) -> Result<R, SessionError> {
        let mut map = self.lock_or_purge()?;
        Self::sweep(&mut map, self.pending_ttl);
        op(&mut map)
    }

    /// Gera um identificador de sessão de 256 bits (`stag_<64_hex>`) zeroizando os bytes brutos na stack.
    fn generate_session_token() -> String {
        let mut token_bytes = Zeroizing::new([0u8; 32]);
        rand::rngs::OsRng.fill_bytes(&mut *token_bytes);
        format!("stag_{}", hex::encode(&*token_bytes))
    }

    /// Cria uma sessão de geração de carteiras validando a mnemônica BIP-39 e sanitizando metadados.
    /// Retorna `(session_id, creation_id)`.
    pub fn create_session_with_metadata(
        &self,
        mnemonic: Zeroizing<String>,
        target: &str,
        account_branch: u32,
        count: u32,
        network_id: &str,
    ) -> Result<(String, String), SessionError> {
        // Move imediatamente para StagedMnemonic (ZeroizeOnDrop).
        let staged = StagedMnemonic::from_zeroizing(mnemonic);

        if !MnemonicService::validate(staged.as_str()) {
            return Err(SessionError::InvalidMnemonic);
        }
        if count == 0 || count > MAX_DERIVATION_BATCH_COUNT {
            return Err(SessionError::InvalidParameters("count"));
        }
        if account_branch >= ChildNumber::HARDENED_FLAG {
            return Err(SessionError::InvalidParameters("account_branch"));
        }

        let target =
            sanitize_metadata(target, false).ok_or(SessionError::InvalidParameters("target"))?;
        let network_id = sanitize_metadata(network_id, false)
            .ok_or(SessionError::InvalidParameters("network_id"))?;

        self.with_swept(|map| {
            if map.len() >= MAX_ACTIVE_SESSIONS {
                return Err(SessionError::CapacityExceeded(MAX_ACTIVE_SESSIONS));
            }

            let session_id = Self::generate_session_token();
            let creation_id = uuid::Uuid::new_v4().to_string();

            map.insert(
                session_id.clone(),
                StagedSession {
                    creation_id: creation_id.clone(),
                    staged,
                    target: target.to_owned(),
                    account_branch,
                    count,
                    network_id: network_id.to_owned(),
                    state: SessionState::Pending,
                    created_at: Instant::now(),
                    reserved_at: None,
                    reveal_count: 0,
                },
            );

            Ok((session_id, creation_id))
        })
    }

    /// Reserva a sessão (`Pending -> Reserved`) garantindo acesso exclusivo antes da transação SQLite.
    pub fn reserve_session(&self, session_id: &str) -> Result<ReservedSessionData, SessionError> {
        self.with_swept(|map| {
            let session = map
                .get_mut(session_id)
                .ok_or(SessionError::NotFoundOrExpired)?;

            if session.state != SessionState::Pending {
                return Err(SessionError::InvalidState);
            }

            session.state = SessionState::Reserved;
            session.reserved_at = Some(Instant::now());

            Ok(ReservedSessionData {
                creation_id: session.creation_id.clone(),
                mnemonic: session.staged.to_zeroizing(),
                target: session.target.clone(),
                account_branch: session.account_branch,
                count: session.count,
                network_id: session.network_id.clone(),
            })
        })
    }

    /// Reverte uma sessão reservada de volta para `Pending` (`Reserved -> Pending`) após falha
    /// recuperável. Se o TTL total (`pending_ttl`) já venceu, descarta a sessão com segurança.
    pub fn release_reserved_session(
        &self,
        session_id: &str,
        expected_creation_id: &str,
    ) -> Result<(), SessionError> {
        let ttl = self.pending_ttl;
        self.with_swept(|map| {
            let session = map
                .get_mut(session_id)
                .ok_or(SessionError::NotFoundOrExpired)?;

            if session.state != SessionState::Reserved {
                return Err(SessionError::InvalidState);
            }

            if session.creation_id != expected_creation_id {
                return Err(SessionError::CreationIdMismatch);
            }

            if session.created_at.elapsed() > ttl {
                map.remove(session_id);
                return Err(SessionError::NotFoundOrExpired);
            }

            session.state = SessionState::Pending;
            session.reserved_at = None;
            Ok(())
        })
    }

    /// Consome e remove a sessão reservada validando `RESERVED_TTL` e `creation_id`.
    /// Em `CreationIdMismatch`, a sessão é preservada (comportamento não destrutivo, consistente
    /// com `release_reserved_session`).
    pub fn consume_reserved_session(
        &self,
        session_id: &str,
        expected_creation_id: &str,
    ) -> Result<Zeroizing<String>, SessionError> {
        self.with_swept(|map| {
            let session = map.get(session_id).ok_or(SessionError::NotFoundOrExpired)?;

            if session.state != SessionState::Reserved {
                return Err(SessionError::InvalidState);
            }

            if session.creation_id != expected_creation_id {
                return Err(SessionError::CreationIdMismatch);
            }

            let mut session = map
                .remove(session_id)
                .ok_or(SessionError::NotFoundOrExpired)?;
            Ok(session.staged.take_zeroizing())
        })
    }

    /// Revela temporariamente a mnemônica se a sessão estiver no estado `Pending`,
    /// impondo o limite máximo de `MAX_REVEALS_PER_SESSION` revelações por sessão.
    pub fn reveal_pending_mnemonic(
        &self,
        session_id: &str,
    ) -> Result<Zeroizing<String>, SessionError> {
        self.with_swept(|map| {
            let session = map
                .get_mut(session_id)
                .ok_or(SessionError::NotFoundOrExpired)?;

            if session.state != SessionState::Pending {
                return Err(SessionError::InvalidState);
            }

            if session.reveal_count >= MAX_REVEALS_PER_SESSION {
                return Err(SessionError::RevealLimitReached);
            }

            session.reveal_count += 1;
            Ok(session.staged.to_zeroizing())
        })
    }

    /// Destrói e zeroiza imediatamente todas as sessões em memória (`ZeroizeOnDrop`).
    /// Deve ser chamado após `VaultSession::lock()` no bloqueio ou restauração do cofre.
    pub fn purge_all(&self) -> usize {
        let Ok(mut map) = self.lock_or_purge() else {
            return 0;
        };
        let count = map.len();
        map.clear();
        count
    }

    /// Cancela imediatamente a sessão `Pending` em progresso, destruindo e zeroizando o segredo.
    /// Sessões em estado `Reserved` não são canceladas concorrentemente.
    pub fn cancel_session(&self, session_id: &str) -> bool {
        self.with_swept(|map| {
            let can_cancel =
                matches!(map.get(session_id), Some(s) if s.state == SessionState::Pending);
            if can_cancel {
                map.remove(session_id);
            }
            Ok(can_cancel)
        })
        .unwrap_or(false)
    }

    /// Retorna a quantidade de sessões ativas atualmente na memória, expurgando sessões vencidas.
    pub fn session_count(&self) -> usize {
        self.with_swept(|map| Ok(map.len())).unwrap_or(0)
    }

    /// Executa varredura de limpeza explícita e retorna a quantidade de sessões expurgadas.
    pub fn purge_expired(&self) -> usize {
        let Ok(mut map) = self.lock_or_purge() else {
            return 0;
        };
        let initial_len = map.len();
        Self::sweep(&mut map, self.pending_ttl);
        initial_len - map.len()
    }
}

/// Instância global com TTL de 5 minutos.
pub static GLOBAL_CREATION_STORE: LazyLock<Arc<CreationSessionStore>> =
    LazyLock::new(|| Arc::new(CreationSessionStore::new(DEFAULT_PENDING_TTL.as_secs())));

#[cfg(test)]
mod tests {
    use super::*;

    const TEST_MNEMONIC: &str = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

    fn new_session(store: &CreationSessionStore) -> (String, String) {
        store
            .create_session_with_metadata(
                Zeroizing::new(TEST_MNEMONIC.to_string()),
                "DAO",
                0,
                1,
                "arbitrum-one",
            )
            .expect("Criação de sessão deve ter sucesso")
    }

    #[test]
    fn test_creation_session_state_machine_pending_reserved_consumed() {
        let store = CreationSessionStore::new(60);

        let (session_id, creation_id) = store
            .create_session_with_metadata(
                Zeroizing::new(TEST_MNEMONIC.to_string()),
                "DAO",
                0,
                5,
                "arbitrum-one",
            )
            .expect("Criação de sessão deve ter sucesso");

        assert!(session_id.starts_with("stag_"));
        assert_eq!(session_id.len(), 5 + 64);
        assert_eq!(store.session_count(), 1);

        // 1. Revelação permitida em Pending
        let revealed = store
            .reveal_pending_mnemonic(&session_id)
            .expect("Deve revelar em Pending");
        assert_eq!(*revealed, TEST_MNEMONIC);

        // 2. Reserva de sessão (Pending -> Reserved)
        let reserved = store
            .reserve_session(&session_id)
            .expect("Deve reservar sessão com sucesso");
        assert_eq!(reserved.creation_id, creation_id);
        assert_eq!(*reserved.mnemonic, TEST_MNEMONIC);
        assert_eq!(reserved.count, 5);

        // Tentativa de reservar novamente ou revelar em Reserved deve falhar
        assert!(matches!(
            store.reserve_session(&session_id),
            Err(SessionError::InvalidState)
        ));
        assert!(matches!(
            store.reveal_pending_mnemonic(&session_id),
            Err(SessionError::InvalidState)
        ));

        // 3. Consumo com creation_id incompatível falha SEM destruir a sessão reservada
        assert!(matches!(
            store.consume_reserved_session(&session_id, "wrong_creation_id"),
            Err(SessionError::CreationIdMismatch)
        ));
        assert_eq!(store.session_count(), 1);

        // 4. Consumo com creation_id correto tem sucesso na mesma sessão
        let consumed = store
            .consume_reserved_session(&session_id, &creation_id)
            .expect("Consumo com creation_id correspondente");
        assert_eq!(*consumed, TEST_MNEMONIC);
        assert_eq!(store.session_count(), 0);
    }

    #[test]
    fn test_capacity_exceeded_rejection() {
        let store = CreationSessionStore::new(60);

        for _ in 0..MAX_ACTIVE_SESSIONS {
            new_session(&store);
        }

        let overflow = store.create_session_with_metadata(
            Zeroizing::new(TEST_MNEMONIC.to_string()),
            "DAO",
            0,
            1,
            "arbitrum-one",
        );
        assert!(matches!(overflow, Err(SessionError::CapacityExceeded(_))));
    }

    #[test]
    fn test_reject_invalid_mnemonic_and_parameters() {
        let store = CreationSessionStore::new(60);

        let res = store.create_session_with_metadata(
            Zeroizing::new("invalid word sequence not bip39 valid words".to_string()),
            "DAO",
            0,
            1,
            "arbitrum-one",
        );
        assert!(matches!(res, Err(SessionError::InvalidMnemonic)));

        let res_branch = store.create_session_with_metadata(
            Zeroizing::new(TEST_MNEMONIC.to_string()),
            "DAO",
            ChildNumber::HARDENED_FLAG,
            1,
            "arbitrum-one",
        );
        assert!(matches!(res_branch, Err(SessionError::InvalidParameters(_))));

        let huge_target = "A".repeat(129);
        let res_meta = store.create_session_with_metadata(
            Zeroizing::new(TEST_MNEMONIC.to_string()),
            &huge_target,
            0,
            1,
            "arbitrum-one",
        );
        assert!(matches!(res_meta, Err(SessionError::InvalidParameters(_))));

        let res_ctrl = store.create_session_with_metadata(
            Zeroizing::new(TEST_MNEMONIC.to_string()),
            "DA\nO",
            0,
            1,
            "arbitrum-one",
        );
        assert!(matches!(res_ctrl, Err(SessionError::InvalidParameters(_))));
    }

    #[test]
    fn test_cancel_and_release_and_isolation() {
        let store = CreationSessionStore::new(60);
        let (session_id, creation_id) = new_session(&store);

        // Chamar consume_reserved_session em Pending não destrói a sessão
        assert!(matches!(
            store.consume_reserved_session(&session_id, &creation_id),
            Err(SessionError::InvalidState)
        ));
        assert_eq!(store.session_count(), 1);

        // Sessão Reserved não pode ser cancelada
        store.reserve_session(&session_id).unwrap();
        assert!(!store.cancel_session(&session_id));
        assert_eq!(store.session_count(), 1);

        // Rollback para Pending permite revelação e cancelamento
        store
            .release_reserved_session(&session_id, &creation_id)
            .expect("Rollback ok");
        assert!(store.reveal_pending_mnemonic(&session_id).is_ok());
        assert!(store.cancel_session(&session_id));
        assert_eq!(store.session_count(), 0);
    }

    #[test]
    fn test_expiry_of_reserved_and_pending() {
        let store = CreationSessionStore::new(300);
        let (session_id, creation_id) = new_session(&store);
        store.reserve_session(&session_id).unwrap();

        {
            let mut map = store.sessions.lock().unwrap();
            let sess = map.get_mut(&session_id).unwrap();
            sess.reserved_at = Some(Instant::now() - RESERVED_TTL - Duration::from_secs(1));
        }

        assert!(matches!(
            store.consume_reserved_session(&session_id, &creation_id),
            Err(SessionError::NotFoundOrExpired)
        ));
        assert_eq!(store.session_count(), 0);

        let store2 = CreationSessionStore::new(60);
        let (sid2, _) = new_session(&store2);
        {
            let mut map = store2.sessions.lock().unwrap();
            let sess = map.get_mut(&sid2).unwrap();
            sess.created_at = Instant::now() - Duration::from_secs(61);
        }
        assert_eq!(store2.session_count(), 0);
    }

    #[test]
    fn test_poison_recovery_clears_secrets_and_unpoisons_store_for_next_operations() {
        use std::thread;

        let store = Arc::new(CreationSessionStore::new(60));
        new_session(&store);

        let poison_store = Arc::clone(&store);
        let _ = thread::spawn(move || {
            let _guard = poison_store.sessions.lock().unwrap();
            panic!("Simulated panic while holding sessions lock");
        })
        .join();

        assert!(matches!(
            store.reveal_pending_mnemonic("stag_any"),
            Err(SessionError::Poisoned)
        ));
        assert_eq!(store.session_count(), 0);

        let (new_sid, _) = new_session(&store);
        assert!(store.cancel_session(&new_sid));
    }
}
