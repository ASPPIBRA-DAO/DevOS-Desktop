use bip32::ChildNumber;
use rand::RngCore;
use std::collections::HashMap;
use std::sync::{Arc, LazyLock, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use super::derivation::MAX_DERIVATION_BATCH_COUNT;
use super::mnemonic::MnemonicService;

/// Limite de sessões simultâneas ativas em memória para prevenção de exaustão de recursos.
pub const MAX_ACTIVE_SESSIONS: usize = 20;

/// TTL padrão de uma sessão em estado Pending (5 minutos).
pub const DEFAULT_PENDING_TTL: Duration = Duration::from_secs(300);

/// TTL de tolerância após uma sessão ser reservada para confirmação atômica no cofre (60 segundos).
pub const RESERVED_TTL: Duration = Duration::from_secs(60);

/// Limite máximo de bytes para strings de metadados (`target`, `network_id`).
const MAX_SESSION_METADATA_LEN: usize = 128;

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

    #[error("Invalid mnemonic: {0}")]
    InvalidMnemonic(String),
}

/// Estado formal da sessão de criação no ciclo de vida de custódia
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionState {
    Pending,
    Reserved,
    Consumed,
}

/// Estrutura de material mnemônico com garantia de limpeza via Zeroize e Drop
#[derive(Zeroize, ZeroizeOnDrop)]
pub struct StagedMnemonic {
    mnemonic: String,
}

impl StagedMnemonic {
    pub fn new(mnemonic: String) -> Self {
        Self { mnemonic }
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

pub struct StagedSession {
    pub creation_id: String,
    pub staged: StagedMnemonic,
    pub target: String,
    pub account_branch: u32,
    pub count: usize,
    pub network_id: String,
    pub state: SessionState,
    pub created_at: Instant,
    pub reserved_at: Option<Instant>,
}

/// Dados extraídos ao reservar a sessão para validação e persistência atômica no cofre.
pub struct ReservedSessionData {
    pub creation_id: String,
    pub mnemonic: Zeroizing<String>,
    pub target: String,
    pub account_branch: u32,
    pub count: usize,
    pub network_id: String,
}

pub struct CreationSessionStore {
    sessions: Arc<Mutex<HashMap<String, StagedSession>>>,
    ttl: Duration,
}

impl CreationSessionStore {
    pub fn new(ttl_secs: u64) -> Self {
        let ttl = Duration::from_secs(ttl_secs);
        let sessions = Arc::new(Mutex::new(HashMap::new()));
        Self { sessions, ttl }
    }

    /// Cria uma nova instância mantendo compatibilidade de API (sem thread detached).
    pub fn with_sweep_interval(ttl_secs: u64, _sweep_secs: u64) -> Self {
        Self::new(ttl_secs)
    }

    /// Adquire o lock do mapa de sessões. Em caso de envenenamento (poisoning),
    /// destrói imediatamente todas as sessões retidas (ZeroizeOnDrop), limpa o flag
    /// de poison para não inutilizar permanentemente o store global e retorna `SessionError::Poisoned`.
    fn lock_sessions_or_purge(
        &self,
    ) -> Result<MutexGuard<'_, HashMap<String, StagedSession>>, SessionError> {
        match self.sessions.lock() {
            Ok(guard) => Ok(guard),
            Err(poisoned) => {
                let mut guard = poisoned.into_inner();
                guard.clear();
                self.sessions.clear_poison();
                Err(SessionError::Poisoned)
            }
        }
    }

    /// Gera um identificador de sessão de 256 bits (`stag_<64_hex>`) zeroizando os bytes brutos na stack.
    fn generate_session_token() -> String {
        let mut token_bytes = Zeroizing::new([0u8; 32]);
        rand::rngs::OsRng.fill_bytes(&mut *token_bytes);
        format!("stag_{}", hex::encode(*token_bytes))
    }

    // ------------------------------------------------------------------
    // Métodos Operacionais V2 com Máquina de Estados Estrita
    // ------------------------------------------------------------------

    /// Cria uma sessão de geração de carteiras validando a mnemônica BIP-39 e registrando metadados.
    /// Retorna `(session_id, creation_id)` onde:
    /// - `session_id` é um token CSPRNG de 256 bits (64 hex)
    /// - `creation_id` é um UUIDv4 único da operação
    pub fn create_session_with_metadata(
        &self,
        mnemonic: String,
        target: String,
        account_branch: u32,
        count: usize,
        network_id: String,
    ) -> Result<(String, String), SessionError> {
        // Encapsula imediatamente em StagedMnemonic (ZeroizeOnDrop) para garantir limpeza
        // mesmo que qualquer validação subsequente ou limite de capacidade retorne erro.
        let staged = StagedMnemonic::new(mnemonic);

        if !MnemonicService::validate(staged.as_str()) {
            return Err(SessionError::InvalidMnemonic(
                "Mnemônica BIP-39 inválida ou com checksum incorreto.".to_string(),
            ));
        }

        let trimmed_target = target.trim();
        let trimmed_network = network_id.trim();

        if count == 0
            || count > MAX_DERIVATION_BATCH_COUNT as usize
            || account_branch >= ChildNumber::HARDENED_FLAG
            || trimmed_target.is_empty()
            || trimmed_target.len() > MAX_SESSION_METADATA_LEN
            || trimmed_network.is_empty()
            || trimmed_network.len() > MAX_SESSION_METADATA_LEN
        {
            return Err(SessionError::InvalidState);
        }

        let mut map = self.lock_sessions_or_purge()?;

        self.sweep_expired_internal(&mut map);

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
                target: trimmed_target.to_string(),
                account_branch,
                count,
                network_id: trimmed_network.to_string(),
                state: SessionState::Pending,
                created_at: Instant::now(),
                reserved_at: None,
            },
        );

        Ok((session_id, creation_id))
    }

    /// Reserva a sessão (Pending -> Reserved) garantindo acesso exclusivo antes da transação SQLite.
    pub fn reserve_session(&self, session_id: &str) -> Result<ReservedSessionData, SessionError> {
        let mut map = self.lock_sessions_or_purge()?;

        self.sweep_expired_internal(&mut map);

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
    }

    /// Reverte uma sessão reservada de volta para `Pending` (Reserved -> Pending) caso a
    /// validação pré-commit ou a transação no banco de dados falhe de forma recuperável.
    pub fn release_reserved_session(
        &self,
        session_id: &str,
        expected_creation_id: &str,
    ) -> Result<(), SessionError> {
        let mut map = self.lock_sessions_or_purge()?;

        self.sweep_expired_internal(&mut map);

        let session = map
            .get_mut(session_id)
            .ok_or(SessionError::NotFoundOrExpired)?;

        if session.state != SessionState::Reserved {
            return Err(SessionError::InvalidState);
        }

        if session.creation_id != expected_creation_id {
            return Err(SessionError::CreationIdMismatch);
        }

        if session.created_at.elapsed() > self.ttl {
            map.remove(session_id);
            return Err(SessionError::NotFoundOrExpired);
        }

        session.state = SessionState::Pending;
        session.reserved_at = None;
        Ok(())
    }

    /// Consome a sessão reservada (Reserved -> Consumed) validando expiração (`RESERVED_TTL`)
    /// e limpando o segredo da memória.
    pub fn consume_reserved_session(
        &self,
        session_id: &str,
        expected_creation_id: &str,
    ) -> Result<Zeroizing<String>, SessionError> {
        let mut map = self.lock_sessions_or_purge()?;

        self.sweep_expired_internal(&mut map);

        let current_state = map
            .get(session_id)
            .ok_or(SessionError::NotFoundOrExpired)?
            .state;

        if current_state != SessionState::Reserved {
            return Err(SessionError::InvalidState);
        }

        let mut session = map
            .remove(session_id)
            .ok_or(SessionError::NotFoundOrExpired)?;

        if session.creation_id != expected_creation_id {
            session.staged.zeroize();
            return Err(SessionError::CreationIdMismatch);
        }

        session.state = SessionState::Consumed;
        Ok(session.staged.take_zeroizing())
    }

    /// Revela temporariamente a mnemônica se a sessão estiver no estado Pending.
    pub fn reveal_pending_mnemonic(
        &self,
        session_id: &str,
    ) -> Result<Zeroizing<String>, SessionError> {
        let mut map = self.lock_sessions_or_purge()?;

        self.sweep_expired_internal(&mut map);

        let session = map.get(session_id).ok_or(SessionError::NotFoundOrExpired)?;

        if session.state != SessionState::Pending {
            return Err(SessionError::InvalidState);
        }

        Ok(session.staged.to_zeroizing())
    }

    // ------------------------------------------------------------------
    // Métodos Legados V1 (Compatibilidade Temporária)
    // ------------------------------------------------------------------

    /// Armazena a mnemônica gerada em memória segura no Rust com TTL (compatibilidade legada)
    pub fn create_session(&self, mnemonic: String) -> String {
        match self.create_session_with_metadata(
            mnemonic,
            "DAO".to_string(),
            0,
            1,
            "arbitrum-one".to_string(),
        ) {
            Ok((session_id, _)) => session_id,
            Err(e) => {
                log::error!(
                    "[CreationSessionStore] create_session legado falhou ({}); nenhuma sessão foi registrada.",
                    e
                );
                String::new()
            }
        }
    }

    /// Revela a mnemônica efêmera mediante solicitação autorizada
    pub fn get_mnemonic(&self, session_id: &str) -> Option<Zeroizing<String>> {
        self.reveal_pending_mnemonic(session_id).ok()
    }

    /// Consome e remove atomicamente a mnemônica da sessão apenas se estiver em `Pending`,
    /// respeitando o isolamento de sessões em `SessionState::Reserved`.
    pub fn consume_mnemonic(&self, session_id: &str) -> Option<Zeroizing<String>> {
        let mut map = self.lock_sessions_or_purge().ok()?;
        self.sweep_expired_internal(&mut map);

        let is_pending = map
            .get(session_id)
            .map(|s| s.state == SessionState::Pending && s.created_at.elapsed() <= self.ttl)
            .unwrap_or(false);

        if !is_pending {
            return None;
        }

        let mut session = map.remove(session_id)?;
        session.state = SessionState::Consumed;
        Some(session.staged.take_zeroizing())
    }

    /// Cancela imediatamente a sessão `Pending` em progresso, destruindo e zeroizando o segredo da memória.
    /// Sessões em estado `Reserved` não são canceladas concorrentemente.
    pub fn cancel_session(&self, session_id: &str) -> bool {
        let Ok(mut map) = self.lock_sessions_or_purge() else {
            return false;
        };

        self.sweep_expired_internal(&mut map);

        let can_cancel = map
            .get(session_id)
            .map(|s| s.state == SessionState::Pending)
            .unwrap_or(false);

        if !can_cancel {
            return false;
        }

        if let Some(mut session) = map.remove(session_id) {
            session.staged.zeroize();
            true
        } else {
            false
        }
    }

    /// Retorna a quantidade de sessões ativas atualmente na memória, expurgando sessões vencidas.
    pub fn session_count(&self) -> usize {
        let Ok(mut map) = self.lock_sessions_or_purge() else {
            return 0;
        };
        self.sweep_expired_internal(&mut map);
        map.len()
    }

    /// Executa varredura de limpeza explícita e retorna a quantidade de sessões expurgadas
    pub fn purge_expired(&self) -> usize {
        let Ok(mut map) = self.lock_sessions_or_purge() else {
            return 0;
        };
        let initial_len = map.len();
        self.sweep_expired_internal(&mut map);
        initial_len - map.len()
    }

    fn sweep_expired_internal(&self, map: &mut HashMap<String, StagedSession>) {
        let ttl = self.ttl;
        map.retain(|_, s| match s.state {
            SessionState::Pending => s.created_at.elapsed() <= ttl,
            SessionState::Reserved => s
                .reserved_at
                .map(|t| t.elapsed() <= RESERVED_TTL)
                .unwrap_or(false),
            SessionState::Consumed => false,
        });
    }
}

/// Instância global com TTL de 5 minutos
pub static GLOBAL_CREATION_STORE: LazyLock<Arc<CreationSessionStore>> =
    LazyLock::new(|| Arc::new(CreationSessionStore::new(DEFAULT_PENDING_TTL.as_secs())));

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_creation_session_state_machine_pending_reserved_consumed() {
        let store = CreationSessionStore::new(60);
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        let (session_id, creation_id) = store
            .create_session_with_metadata(
                secret.clone(),
                "DAO".to_string(),
                0,
                5,
                "arbitrum-one".to_string(),
            )
            .expect("Criação de sessão deve ter sucesso");

        assert!(session_id.starts_with("stag_"));
        assert_eq!(session_id.len(), 5 + 64); // "stag_" + 64 hex characters (256 bits)
        assert_eq!(store.session_count(), 1);

        // 1. Revelação permitida em Pending
        let revealed = store
            .reveal_pending_mnemonic(&session_id)
            .expect("Deve revelar em Pending");
        assert_eq!(*revealed, secret);

        // 2. Reserva de sessão (Pending -> Reserved)
        let reserved = store
            .reserve_session(&session_id)
            .expect("Deve reservar sessão com sucesso");
        assert_eq!(reserved.creation_id, creation_id);
        assert_eq!(*reserved.mnemonic, secret);
        assert_eq!(reserved.count, 5);

        // Tentativa de reservar novamente deve falhar (já está Reserved)
        assert!(matches!(
            store.reserve_session(&session_id),
            Err(SessionError::InvalidState)
        ));

        // Revelação não é permitida em Reserved
        assert!(matches!(
            store.reveal_pending_mnemonic(&session_id),
            Err(SessionError::InvalidState)
        ));

        // 3. Consumo com creation_id incompatível deve falhar
        assert!(matches!(
            store.consume_reserved_session(&session_id, "wrong_creation_id"),
            Err(SessionError::CreationIdMismatch)
        ));

        // 4. Consumo com creation_id correto tem sucesso
        // Como o store consumiu na falha por segurança (zeroize), criamos nova sessão para confirmar o consumo positivo
        let (session_id2, creation_id2) = store
            .create_session_with_metadata(
                secret.clone(),
                "DAO".to_string(),
                0,
                1,
                "arbitrum-one".to_string(),
            )
            .unwrap();
        store.reserve_session(&session_id2).unwrap();
        let consumed = store
            .consume_reserved_session(&session_id2, &creation_id2)
            .expect("Consumo com creation_id correspondente");
        assert_eq!(*consumed, secret);

        // Sessão não deve mais existir no store
        assert_eq!(store.session_count(), 0);
    }

    #[test]
    fn test_capacity_exceeded_rejection() {
        let store = CreationSessionStore::new(60);
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        for _ in 0..MAX_ACTIVE_SESSIONS {
            let res = store.create_session_with_metadata(
                secret.clone(),
                "DAO".to_string(),
                0,
                1,
                "arbitrum-one".to_string(),
            );
            assert!(res.is_ok());
        }

        // 21ª sessão deve ser rejeitada por estouro de capacidade
        let overflow = store.create_session_with_metadata(
            secret.clone(),
            "DAO".to_string(),
            0,
            1,
            "arbitrum-one".to_string(),
        );
        assert!(matches!(overflow, Err(SessionError::CapacityExceeded(_))));
    }

    #[test]
    fn test_reject_invalid_bip39_mnemonic_on_create() {
        let store = CreationSessionStore::new(60);
        let invalid = "invalid word sequence not bip39 valid words".to_string();

        let res = store.create_session_with_metadata(
            invalid,
            "DAO".to_string(),
            0,
            1,
            "arbitrum-one".to_string(),
        );
        assert!(matches!(res, Err(SessionError::InvalidMnemonic(_))));
    }

    #[test]
    fn test_cancel_session_purges_secret() {
        let store = CreationSessionStore::new(60);
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        let (session_id, _) = store
            .create_session_with_metadata(
                secret,
                "DAO".to_string(),
                0,
                1,
                "arbitrum-one".to_string(),
            )
            .unwrap();
        assert_eq!(store.session_count(), 1);
        assert!(store.cancel_session(&session_id));
        assert_eq!(store.session_count(), 0);
    }

    #[test]
    fn test_poison_recovery_clears_secrets_and_unpoisons_store_for_next_operations() {
        use std::thread;

        let store = Arc::new(CreationSessionStore::new(60));
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        store
            .create_session_with_metadata(
                secret.clone(),
                "DAO".to_string(),
                0,
                1,
                "arbitrum-one".to_string(),
            )
            .unwrap();

        let poison_store = Arc::clone(&store);
        let _ = thread::spawn(move || {
            let _guard = poison_store.sessions.lock().unwrap();
            panic!("Simulated panic while holding sessions lock");
        })
        .join();

        // A primeira operação após o pânico detecta o poison, expurga o mapa e limpa o flag de poison
        assert!(matches!(
            store.reveal_pending_mnemonic("stag_any"),
            Err(SessionError::Poisoned)
        ));
        assert_eq!(store.session_count(), 0);

        // Operações subsequentes voltam a funcionar normalmente sem DoS permanente no store
        let (new_sid, _) = store
            .create_session_with_metadata(secret, "DAO".to_string(), 0, 1, "arbitrum-one".to_string())
            .expect("Store deve se recuperar após clear_poison");
        assert!(store.cancel_session(&new_sid));
    }

    #[test]
    fn test_consume_reserved_session_rejects_expired_reserved_ttl() {
        let store = CreationSessionStore::new(300);
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        let (session_id, creation_id) = store
            .create_session_with_metadata(secret, "DAO".to_string(), 0, 1, "arbitrum-one".to_string())
            .unwrap();
        store.reserve_session(&session_id).unwrap();

        // Simula expiração do RESERVED_TTL retrocedendo reserved_at
        {
            let mut map = store.sessions.lock().unwrap();
            let sess = map.get_mut(&session_id).unwrap();
            sess.reserved_at = Some(Instant::now() - RESERVED_TTL - Duration::from_secs(1));
        }

        // consume_reserved_session deve varrer sessões expiradas e rejeitar com NotFoundOrExpired
        assert!(matches!(
            store.consume_reserved_session(&session_id, &creation_id),
            Err(SessionError::NotFoundOrExpired)
        ));
        assert_eq!(store.session_count(), 0);
    }

    #[test]
    fn test_reserved_session_cannot_be_hijacked_by_legacy_consume_or_cancel() {
        let store = CreationSessionStore::new(60);
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        let (session_id, creation_id) = store
            .create_session_with_metadata(
                secret.clone(),
                "DAO".to_string(),
                0,
                1,
                "arbitrum-one".to_string(),
            )
            .unwrap();

        store.reserve_session(&session_id).unwrap();

        // Métodos legados ou de cancelamento não podem destruir uma sessão Reserved
        assert!(!store.cancel_session(&session_id));
        assert!(store.consume_mnemonic(&session_id).is_none());
        assert_eq!(store.session_count(), 1);

        // A transação V2 consegue concluir o consumo normalmente
        let consumed = store
            .consume_reserved_session(&session_id, &creation_id)
            .expect("Sessão reservada deve permanecer íntegra");
        assert_eq!(*consumed, secret);
    }

    #[test]
    fn test_consume_reserved_on_pending_session_does_not_destroy_pending_session() {
        let store = CreationSessionStore::new(60);
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        let (session_id, creation_id) = store
            .create_session_with_metadata(
                secret,
                "DAO".to_string(),
                0,
                1,
                "arbitrum-one".to_string(),
            )
            .unwrap();

        // Chamar consume_reserved_session antes de reserve_session deve retornar InvalidState
        // SEM destruir a sessão Pending do usuário
        assert!(matches!(
            store.consume_reserved_session(&session_id, &creation_id),
            Err(SessionError::InvalidState)
        ));
        assert_eq!(store.session_count(), 1);
        assert!(store.reveal_pending_mnemonic(&session_id).is_ok());
    }

    #[test]
    fn test_release_reserved_session_rolls_back_to_pending() {
        let store = CreationSessionStore::new(60);
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        let (session_id, creation_id) = store
            .create_session_with_metadata(
                secret,
                "DAO".to_string(),
                0,
                1,
                "arbitrum-one".to_string(),
            )
            .unwrap();

        store.reserve_session(&session_id).unwrap();

        // Rollback após falha recuperável de persistência
        store
            .release_reserved_session(&session_id, &creation_id)
            .expect("Deve permitir rollback para Pending");

        // Sessão volta a aceitar revelação e nova reserva
        assert!(store.reveal_pending_mnemonic(&session_id).is_ok());
        let reserved_again = store.reserve_session(&session_id).expect("Nova reserva ok");
        assert_eq!(reserved_again.creation_id, creation_id);
    }

    #[test]
    fn test_legacy_create_session_does_not_return_fake_token_on_failure() {
        let store = CreationSessionStore::new(60);
        let token = store.create_session("invalid mnemonic words".to_string());
        assert!(
            token.is_empty(),
            "Não deve gerar token stag_ falso quando a criação falha"
        );
        assert_eq!(store.session_count(), 0);
    }

    #[test]
    fn test_reject_unhardened_overflow_account_branch_and_oversized_metadata() {
        let store = CreationSessionStore::new(60);
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        // account_branch >= HARDENED_FLAG deve ser rejeitado já na criação da sessão
        let res_branch = store.create_session_with_metadata(
            secret.clone(),
            "DAO".to_string(),
            ChildNumber::HARDENED_FLAG,
            1,
            "arbitrum-one".to_string(),
        );
        assert!(matches!(res_branch, Err(SessionError::InvalidState)));

        // Metadados acima de MAX_SESSION_METADATA_LEN devem ser rejeitados
        let huge_target = "A".repeat(MAX_SESSION_METADATA_LEN + 1);
        let res_meta = store.create_session_with_metadata(
            secret,
            huge_target,
            0,
            1,
            "arbitrum-one".to_string(),
        );
        assert!(matches!(res_meta, Err(SessionError::InvalidState)));
    }

    #[test]
    fn test_session_count_purges_expired_sessions_automatically() {
        let store = CreationSessionStore::new(60);
        let secret = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".to_string();

        let (session_id, _) = store
            .create_session_with_metadata(
                secret,
                "DAO".to_string(),
                0,
                1,
                "arbitrum-one".to_string(),
            )
            .unwrap();

        {
            let mut map = store.sessions.lock().unwrap();
            let sess = map.get_mut(&session_id).unwrap();
            sess.created_at = Instant::now() - Duration::from_secs(61);
        }

        // session_count deve varrer e zeroizar sessões expiradas, reportando 0
        assert_eq!(store.session_count(), 0);
    }
}
