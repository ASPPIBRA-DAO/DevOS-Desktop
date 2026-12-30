//! Gerenciamento de sessão criptográfica do Storage (`StorageSession`), concessões curtas RAII
//! (`StorageKeyLease`) e orçamento global rígido de memória (`GlobalMemoryBudget` = `64 MiB`).

use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use tokio::sync::{Notify, OwnedSemaphorePermit, Semaphore};
use tokio_util::sync::CancellationToken;
use zeroize::{Zeroize, Zeroizing};

use crate::modules::vault::VaultSession;
use crate::modules::vault::encryption::SmkSubkeys;

pub const DEFAULT_AUTO_LOCK_MINUTES: u32 = 15;
pub const MIN_AUTO_LOCK_MINUTES: u32 = 1;
pub const MAX_AUTO_LOCK_MINUTES: u32 = 240;

/// Orçamento global unificado de memória para buffers em trânsito (`1024 × 64 KiB = 64 MiB` exatos).
///
/// Soma das reservas máximas simultâneas conforme Seção 5.7:
/// - Workers de criptografia `.devosenc`: `<= 2 × 32 permits` = `4 MiB`
/// - Workers de cópia e hash local: `<= 2 × 16 permits` = `2 MiB`
/// - Canais de rede (Drive / Provedor ASPPIBRA): `<= 3 × 64 permits` = `12 MiB`
/// - Sessões ativas de preview (`devos-preview://`): `<= 8 × 32 permits` = `16 MiB`
/// - Streaming `zstd` de Snapshot `.dvss`: `<= 1 × 480 permits` = `30 MiB`
/// - **Total:** `4 + 2 + 12 + 16 + 30 = 64 MiB` (`1024` permissões de `64 KiB`).
#[derive(Clone)]
pub struct GlobalMemoryBudget {
    semaphore: Arc<Semaphore>,
}

impl GlobalMemoryBudget {
    pub const PERMIT_UNIT_BYTES: usize = 64 * 1024; // 64 KiB
    pub const TOTAL_PERMITS: usize = 1024; // 64 MiB exatos
    pub const TOTAL_BUDGET_BYTES: usize = Self::PERMIT_UNIT_BYTES * Self::TOTAL_PERMITS;

    pub const CRYPTO_STREAM_PERMITS: u32 = 32; // 2 MiB
    pub const LOCAL_COPY_PERMITS: u32 = 16; // 1 MiB
    pub const NETWORK_STREAM_PERMITS: u32 = 64; // 4 MiB
    pub const PREVIEW_SESSION_PERMITS: u32 = 32; // 2 MiB
    pub const ZSTD_SNAPSHOT_MAX_PERMITS: u32 = 480; // 30 MiB

    pub fn new() -> Self {
        Self {
            semaphore: Arc::new(Semaphore::new(Self::TOTAL_PERMITS)),
        }
    }

    pub fn available_permits(&self) -> usize {
        self.semaphore.available_permits()
    }

    pub fn available_bytes(&self) -> usize {
        self.available_permits() * Self::PERMIT_UNIT_BYTES
    }

    pub async fn acquire_permits(&self, permits: u32) -> Result<OwnedSemaphorePermit, String> {
        if permits == 0 || (permits as usize) > Self::TOTAL_PERMITS {
            return Err(format!(
                "STORAGE_ERR_MEMORY_BUDGET: Solicitação inválida de permissões ({permits} de {}).",
                Self::TOTAL_PERMITS
            ));
        }
        self.semaphore
            .clone()
            .acquire_many_owned(permits)
            .await
            .map_err(|_| "STORAGE_ERR_LOCKED: GlobalMemoryBudget encerrado.".to_string())
    }

    pub async fn acquire_bytes(&self, bytes: usize) -> Result<OwnedSemaphorePermit, String> {
        if bytes == 0 || bytes > Self::TOTAL_BUDGET_BYTES {
            return Err(format!(
                "STORAGE_ERR_MEMORY_BUDGET: Solicitação de {bytes} bytes excede o orçamento global de {} bytes.",
                Self::TOTAL_BUDGET_BYTES
            ));
        }
        let permits = bytes.div_ceil(Self::PERMIT_UNIT_BYTES);
        let permits_u32 = u32::try_from(permits)
            .map_err(|_| "STORAGE_ERR_MEMORY_BUDGET: Overflow de permissões.".to_string())?;
        self.acquire_permits(permits_u32).await
    }
}

impl Default for GlobalMemoryBudget {
    fn default() -> Self {
        Self::new()
    }
}

struct StorageSessionState {
    unlocked: bool,
    admission_closed: bool,
    vault_epoch: u64,
    vault_id: Option<String>,
    writer_device_id: Option<String>,
    active_leases: usize,
    smk: Option<Zeroizing<[u8; 32]>>,
    storage_key: Option<Zeroizing<[u8; 32]>>,
    storage_db_key: Option<Zeroizing<[u8; 32]>>,
    storage_manifest_key: Option<Zeroizing<[u8; 32]>>,
    oauth_access_token: Option<Zeroizing<String>>,
    cancel_token: CancellationToken,
    auto_lock_minutes: u32,
    last_activity_instant: Instant,
    rollback_detected: bool,
}

impl Default for StorageSessionState {
    fn default() -> Self {
        Self {
            unlocked: false,
            admission_closed: true,
            vault_epoch: 0,
            vault_id: None,
            writer_device_id: None,
            active_leases: 0,
            smk: None,
            storage_key: None,
            storage_db_key: None,
            storage_manifest_key: None,
            oauth_access_token: None,
            cancel_token: CancellationToken::new(),
            auto_lock_minutes: DEFAULT_AUTO_LOCK_MINUTES,
            last_activity_instant: Instant::now(),
            rollback_detected: false,
        }
    }
}

struct StorageSessionInner {
    state: Mutex<StorageSessionState>,
    drain_notify: Notify,
    drain_cvar: Condvar,
    preview_revokers: Mutex<Vec<Box<dyn Fn() + Send + Sync>>>,
}

/// Concessão curta RAII (`StorageKeyLease`) restrita a 1 bloco de `1 MiB` ou 1 transação curta SQLCipher.
///
/// Nunca implementa `Clone` nem `Debug`. No `Drop`, zeroiza todas as cópias locais de subchaves
/// **antes** de decrementar `active_leases` e liberar `lock_all_sessions()`.
pub struct StorageKeyLease {
    inner: Arc<StorageSessionInner>,
    vault_epoch: u64,
    vault_id: String,
    writer_device_id: String,
    storage_key: Zeroizing<[u8; 32]>,
    storage_db_key: Zeroizing<[u8; 32]>,
    storage_manifest_key: Zeroizing<[u8; 32]>,
}

impl StorageKeyLease {
    pub fn vault_epoch(&self) -> u64 {
        self.vault_epoch
    }

    pub fn vault_id(&self) -> &str {
        &self.vault_id
    }

    pub fn writer_device_id(&self) -> &str {
        &self.writer_device_id
    }

    pub fn storage_key(&self) -> &[u8; 32] {
        &self.storage_key
    }

    pub fn storage_db_key(&self) -> &[u8; 32] {
        &self.storage_db_key
    }

    pub fn storage_manifest_key(&self) -> &[u8; 32] {
        &self.storage_manifest_key
    }
}

impl Drop for StorageKeyLease {
    fn drop(&mut self) {
        // 1. Zeroiza explicitamente o material criptográfico local ANTES de notificar o coordenador de drain.
        self.storage_key.zeroize();
        self.storage_db_key.zeroize();
        self.storage_manifest_key.zeroize();

        // 2. Decrementa `active_leases` e acorda `lock_all_sessions()` quando zerar.
        let mut guard = match self.inner.state.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        if guard.active_leases > 0 {
            guard.active_leases -= 1;
            if guard.active_leases == 0 {
                self.inner.drain_notify.notify_waiters();
                self.inner.drain_cvar.notify_all();
            }
        }
    }
}

/// Sessão criptográfica isolada do módulo Storage & Custódia.
#[derive(Clone)]
pub struct StorageSession {
    inner: Arc<StorageSessionInner>,
}

impl Default for StorageSession {
    fn default() -> Self {
        Self::new()
    }
}

impl StorageSession {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(StorageSessionInner {
                state: Mutex::new(StorageSessionState::default()),
                drain_notify: Notify::new(),
                drain_cvar: Condvar::new(),
                preview_revokers: Mutex::new(Vec::new()),
            }),
        }
    }

    /// Registra callback de revogação instantânea de capability tokens de preview (acionado no Passo 1 do lock).
    pub fn register_preview_revoker<F>(&self, revoker: F)
    where
        F: Fn() + Send + Sync + 'static,
    {
        if let Ok(mut list) = self.inner.preview_revokers.lock() {
            list.push(Box::new(revoker));
        }
    }

    /// Instala `SMK` e deriva `storage_key`, `storage_db_key` e `storage_manifest_key` vinculadas ao `vault_epoch`.
    pub fn unlock_with_smk(
        &self,
        vault_session: &VaultSession,
        vault_id: String,
        writer_device_id: String,
        smk: Zeroizing<[u8; 32]>,
    ) -> Result<Zeroizing<[u8; 32]>, String> {
        if !vault_session.is_unlocked() {
            return Err(
                "STORAGE_ERR_LOCKED: VaultSession precisa estar desbloqueada antes de abrir StorageSession."
                    .to_string(),
            );
        }
        let current_vault_epoch = vault_session.current_epoch();

        let storage_key = SmkSubkeys::derive_storage_key(&smk);
        let storage_db_key = SmkSubkeys::derive_storage_db_key(&smk);
        let storage_manifest_key = SmkSubkeys::derive_storage_manifest_key(&smk);

        let mut db_key_for_open = Zeroizing::new([0u8; 32]);
        db_key_for_open.copy_from_slice(&*storage_db_key);

        let mut guard = self
            .inner
            .state
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: StorageSession envenenada.".to_string())?;

        if guard.active_leases > 0 {
            return Err(
                "STORAGE_ERR_LOCKED: Ainda existem leases ativos da época anterior em drenagem."
                    .to_string(),
            );
        }

        guard.unlocked = true;
        guard.admission_closed = false;
        guard.vault_epoch = current_vault_epoch;
        guard.vault_id = Some(vault_id);
        guard.writer_device_id = Some(writer_device_id);
        guard.smk = Some(smk);
        guard.storage_key = Some(storage_key);
        guard.storage_db_key = Some(storage_db_key);
        guard.storage_manifest_key = Some(storage_manifest_key);
        guard.oauth_access_token = None;
        guard.cancel_token = CancellationToken::new();
        guard.last_activity_instant = Instant::now();
        guard.rollback_detected = false;

        Ok(db_key_for_open)
    }

    /// Adquire um `StorageKeyLease` curto verificando admissão aberta, desbloqueio e igualdade de `vault_epoch`.
    pub fn acquire_key_lease(
        &self,
        vault_session: &VaultSession,
    ) -> Result<StorageKeyLease, String> {
        if !vault_session.is_unlocked() {
            return Err("STORAGE_ERR_LOCKED: O cofre está bloqueado.".to_string());
        }
        let vault_ep = vault_session.current_epoch();

        let mut guard = self
            .inner
            .state
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: StorageSession envenenada.".to_string())?;

        if !guard.unlocked || guard.admission_closed {
            return Err(
                "STORAGE_ERR_LOCKED: A sessão de armazenamento está bloqueada.".to_string(),
            );
        }
        if guard.vault_epoch != vault_ep {
            return Err(
                "STORAGE_ERR_INVALID_EPOCH: Época da StorageSession diverge da VaultSession."
                    .to_string(),
            );
        }

        let vault_id = guard
            .vault_id
            .clone()
            .ok_or_else(|| "STORAGE_ERR_LOCKED: vault_id ausente na sessão.".to_string())?;
        let writer_device_id = guard
            .writer_device_id
            .clone()
            .ok_or_else(|| "STORAGE_ERR_LOCKED: writer_device_id ausente na sessão.".to_string())?;

        let sk_ref = guard
            .storage_key
            .as_ref()
            .ok_or_else(|| "STORAGE_ERR_LOCKED: storage_key ausente.".to_string())?;
        let dbk_ref = guard
            .storage_db_key
            .as_ref()
            .ok_or_else(|| "STORAGE_ERR_LOCKED: storage_db_key ausente.".to_string())?;
        let mk_ref = guard
            .storage_manifest_key
            .as_ref()
            .ok_or_else(|| "STORAGE_ERR_LOCKED: storage_manifest_key ausente.".to_string())?;

        let mut sk = Zeroizing::new([0u8; 32]);
        sk.copy_from_slice(&**sk_ref);
        let mut dbk = Zeroizing::new([0u8; 32]);
        dbk.copy_from_slice(&**dbk_ref);
        let mut mk = Zeroizing::new([0u8; 32]);
        mk.copy_from_slice(&**mk_ref);

        guard.active_leases = guard
            .active_leases
            .checked_add(1)
            .ok_or_else(|| "STORAGE_ERR_INTERNAL: Overflow de leases.".to_string())?;

        Ok(StorageKeyLease {
            inner: Arc::clone(&self.inner),
            vault_epoch: guard.vault_epoch,
            vault_id,
            writer_device_id,
            storage_key: sk,
            storage_db_key: dbk,
            storage_manifest_key: mk,
        })
    }

    pub fn is_unlocked(&self, vault_session: &VaultSession) -> bool {
        if !vault_session.is_unlocked() {
            return false;
        }
        let ep = vault_session.current_epoch();
        self.inner
            .state
            .lock()
            .map(|g| g.unlocked && !g.admission_closed && g.vault_epoch == ep && g.smk.is_some())
            .unwrap_or(false)
    }

    pub fn active_leases_count(&self) -> usize {
        self.inner
            .state
            .lock()
            .map(|g| g.active_leases)
            .unwrap_or(0)
    }

    pub fn current_cancel_token(&self) -> CancellationToken {
        self.inner
            .state
            .lock()
            .map(|g| g.cancel_token.clone())
            .unwrap_or_default()
    }

    pub fn touch_activity(&self) {
        if let Ok(mut g) = self.inner.state.lock()
            && g.unlocked
            && !g.admission_closed
        {
            g.last_activity_instant = Instant::now();
        }
    }

    pub fn set_auto_lock_minutes(&self, minutes: u32) -> Result<u32, String> {
        if !(MIN_AUTO_LOCK_MINUTES..=MAX_AUTO_LOCK_MINUTES).contains(&minutes) {
            return Err(format!(
                "STORAGE_ERR_VALIDATION: auto_lock_minutes deve estar entre {MIN_AUTO_LOCK_MINUTES} e {MAX_AUTO_LOCK_MINUTES}."
            ));
        }
        let mut g = self
            .inner
            .state
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: StorageSession envenenada.".to_string())?;
        g.auto_lock_minutes = minutes;
        Ok(minutes)
    }

    pub fn auto_lock_minutes(&self) -> u32 {
        self.inner
            .state
            .lock()
            .map(|g| g.auto_lock_minutes)
            .unwrap_or(DEFAULT_AUTO_LOCK_MINUTES)
    }

    pub fn set_rollback_detected(&self, detected: bool) {
        if let Ok(mut g) = self.inner.state.lock() {
            g.rollback_detected = detected;
        }
    }

    pub fn is_rollback_detected(&self) -> bool {
        self.inner
            .state
            .lock()
            .map(|g| g.rollback_detected)
            .unwrap_or(false)
    }

    pub fn session_identifiers(&self) -> (Option<String>, Option<String>) {
        self.inner
            .state
            .lock()
            .map(|g| (g.vault_id.clone(), g.writer_device_id.clone()))
            .unwrap_or((None, None))
    }

    pub fn has_inactivity_expired(&self, custom_timeout_override: Option<Duration>) -> bool {
        if let Ok(g) = self.inner.state.lock() {
            if !g.unlocked || g.admission_closed {
                return false;
            }
            let threshold = custom_timeout_override
                .unwrap_or_else(|| Duration::from_secs(u64::from(g.auto_lock_minutes) * 60));
            g.last_activity_instant.elapsed() >= threshold
        } else {
            false
        }
    }

    // ------------------------------------------------------------------
    // Primitivas internas invocadas exclusivamente por `lock_all_sessions()`
    // ------------------------------------------------------------------

    /// Passo 1 de `lock_all_sessions`: fecha barreira de admissão e revoga capability tokens de preview.
    pub(crate) fn step1_close_admission_and_revoke_previews(&self) {
        if let Ok(mut g) = self.inner.state.lock() {
            g.admission_closed = true;
        }
        if let Ok(revokers) = self.inner.preview_revokers.lock() {
            for revoke in revokers.iter() {
                revoke();
            }
        }
    }

    /// Passo 2 de `lock_all_sessions`: aciona `cancel_token.cancel()` para os workers cooperativos.
    pub(crate) fn step2_cancel_workers(&self) {
        if let Ok(g) = self.inner.state.lock() {
            g.cancel_token.cancel();
        }
    }

    /// Passo 3 de `lock_all_sessions`: aguarda assincronamente até `active_leases == 0`.
    pub(crate) async fn step3_wait_leases_drained_async(&self) {
        loop {
            let notified = self.inner.drain_notify.notified();
            {
                let g = match self.inner.state.lock() {
                    Ok(g) => g,
                    Err(p) => p.into_inner(),
                };
                if g.active_leases == 0 {
                    return;
                }
            }
            notified.await;
        }
    }

    /// Variante síncrona de drenagem (utilizada apenas em caminhos bloqueantes como `restore_vault_backup_inner`).
    pub(crate) fn step3_wait_leases_drained_blocking(&self) {
        let mut g = match self.inner.state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        while g.active_leases > 0 {
            g = match self.inner.drain_cvar.wait(g) {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
        }
    }

    /// Passo 5 de `lock_all_sessions`: zeroiza `SMK`, subchaves e `access_token` OAuth somente após `active_leases == 0`
    /// e fechamento das conexões SQLCipher.
    pub(crate) fn step5_zeroize_keys_after_drain(&self) {
        let mut g = match self.inner.state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        debug_assert_eq!(
            g.active_leases, 0,
            "Zeroização de StorageSession exigida somente com active_leases == 0"
        );
        g.unlocked = false;
        g.admission_closed = true;
        g.smk = None;
        g.storage_key = None;
        g.storage_db_key = None;
        g.storage_manifest_key = None;
        g.oauth_access_token = None;
        g.vault_id = None;
        g.writer_device_id = None;
    }
}
