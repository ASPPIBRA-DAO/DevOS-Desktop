//! Motor Local de Armazenamento e Custódia (`Storage Core` — Fase 1A).
//!
//! Único proprietário da hierarquia `SMK`, `StorageSession`, `StorageKeyLease`, `GlobalMemoryBudget` (`64 MiB`),
//! catálogo SQLCipher (`storage.sqlite` de 18 tabelas), manifesto externo `backup-manifest.json` (`245B` HMAC `0x14`),
//! protocolo transacional de 9 passos (`operation_journal` + `swap-journal.json`) e fila cooperativa de jobs.

pub mod catalog_sync;
pub mod custody;
pub mod dvbackup;
pub mod job_queue;
pub mod journal;
pub mod local_backup;
pub mod models;
pub mod original_source;
pub mod preview_protocol;
pub mod providers;
pub mod recovery;
pub mod restore_session;
pub mod scanner;
pub mod session;
pub mod stream_crypto;
pub mod volumes;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rusqlite::params;
use tokio::sync::Mutex as AsyncMutex;

use crate::modules::storage_manager::custody::{
    CatalogPublishCandidate, ResolvedVersionObject, collect_plain_object_ids_for_encryption,
    create_folder_in_conn, delete_folder_in_conn, delete_old_versions_in_conn,
    get_activity_series_in_conn, get_overview_in_conn, list_file_versions_in_conn,
    list_files_in_conn, list_folders_in_conn, list_public_publications_in_conn,
    migrate_legacy_managed_pins_in_conn, move_items_in_conn, purge_trash_in_conn,
    record_public_publication_in_conn, rename_item_in_conn,
    resolve_catalog_publish_candidate_in_conn, resolve_version_object_in_conn,
    restore_from_trash_in_conn, toggle_favorite_in_conn, trash_files_in_conn,
};
use crate::modules::storage_manager::dvbackup::{
    export_dvbackup_blocking, restore_dvbackup_blocking,
};
use crate::modules::storage_manager::job_queue::{
    JOB_TYPE_ENCRYPT_ITEMS, JOB_TYPE_IMPORT_FILES, JOB_TYPE_IMPORT_NEW_VERSION,
    JOB_TYPE_VERIFY_INTEGRITY_LOCAL, JobPayload, StorageJobQueue, insert_queued_job,
    list_jobs_in_conn, read_job_by_id, spawn_job_worker,
};
use crate::modules::storage_manager::journal::{
    SwapFaultInjectionPoint, execute_restore_local_catalog_backup_9_steps,
    reconcile_in_db_journal_and_jobs_on_unlock, recover_swap_journal_before_open,
};
use crate::modules::storage_manager::local_backup::{
    ConfigDirMonotonicAnchor, MonotonicAnchorPort, load_and_authenticate_manifest,
};
use crate::modules::storage_manager::models::{
    BeginRecoveryRotationResponse, CancelRecoveryRotationResponse, ConfirmRecoveryKeyResponse,
    ConfirmRecoveryRotationResponse, DeleteFolderResult, DeleteOldVersionsResult,
    EnqueuedJobResponse, ExportDvbackupResult, FileVersionItem, JobMutationResponse,
    ListFilesFilter, LocalCatalogBackupItem, LockReason, MoveItemsResult, NativeExportFileResponse,
    NativeImportJobResponse, PaginatedVaultFiles, PublicPublicationItem, PurgeTrashResult,
    QueuePauseResponse, RecoveryKitMetadata, RenameItemResult, RestoreFromLocalBackupResult,
    RestoreFromTrashResult, RestoreLocalCatalogBackupResult, RestoreTargetPolicy,
    RootSelectionResponse, ScanRootsResult, StorageActivitySeries, StorageCatalogUpdatedEvent,
    StorageEventSink, StorageJobItem, StorageOverview, StoragePreviewDescriptor,
    StorageProviderAlertEvent, StorageRuntimeStatus, ToggleFavoriteResult, TrashFilesResult,
    VaultFolderSummary, VaultLockedEventPayload,
};
use crate::modules::storage_manager::preview_protocol::PreviewTokenRegistry;
use crate::modules::storage_manager::recovery::{
    PendingRecoveryStore, RECOVERY_CIPHER_NAME, RECOVERY_KDF_NAME, RECOVERY_SESSION_TTL,
    RecoveryWordCheck, SmkRecoveryEnvelope,
};
use crate::modules::storage_manager::restore_session::{
    PendingRemoteRestoreStore, RemoteRestoreExecuteResult, RemoteRestoreInspectionResult,
};
use crate::modules::storage_manager::scanner::{
    DiscoveredSourceEntry, MAX_SCAN_DEPTH, register_watched_roots_in_db, scan_roots_blocking,
};
use crate::modules::storage_manager::session::{GlobalMemoryBudget, StorageSession};
use crate::modules::storage_manager::stream_crypto::{
    decrypt_devosenc_to_writer, unwrap_fek_with_storage_key,
};
use crate::modules::vault::VaultSession;
use crate::shared::dialog_port::DialogPort;
use crate::storage::LocalDatabase;
use crate::storage::storage_database::StorageDatabase;

/// Runtime coordenador do `Storage Core` registrado exclusivamente no DevOS Node (`!is_cockpit`).
#[derive(Clone)]
pub struct StorageRuntime {
    vault_db: Arc<LocalDatabase>,
    storage_db: Arc<StorageDatabase>,
    session: StorageSession,
    memory_budget: GlobalMemoryBudget,
    job_queue: Arc<StorageJobQueue>,
    anchor: Arc<dyn MonotonicAnchorPort>,
    event_sink: Arc<dyn StorageEventSink>,
    lifecycle_mutex: Arc<AsyncMutex<()>>,
    discovered_cache: Arc<Mutex<HashMap<String, DiscoveredSourceEntry>>>,
    preview_registry: PreviewTokenRegistry,
    recovery_store: PendingRecoveryStore,
    remote_restore_store: PendingRemoteRestoreStore,
}

impl StorageRuntime {
    pub fn new(
        vault_db: Arc<LocalDatabase>,
        db_dir: PathBuf,
        store_dir: PathBuf,
        anchor: Arc<dyn MonotonicAnchorPort>,
        event_sink: Arc<dyn StorageEventSink>,
    ) -> Self {
        let preview_registry = PreviewTokenRegistry::new();
        let recovery_store = PendingRecoveryStore::new();
        let remote_restore_store = PendingRemoteRestoreStore::new();
        let session = StorageSession::new();
        // Passo 1 de `lock_all_sessions()`: revoga instantaneamente previews e sessões em RAM!
        let pr_clone = preview_registry.clone();
        let rs_clone = recovery_store.clone();
        let rr_clone = remote_restore_store.clone();
        session.register_preview_revoker(move || {
            pr_clone.revoke_all();
            rs_clone.purge_all();
            rr_clone.purge_all();
        });

        Self {
            vault_db,
            storage_db: Arc::new(StorageDatabase::new(db_dir, store_dir)),
            session,
            memory_budget: GlobalMemoryBudget::new(),
            job_queue: Arc::new(StorageJobQueue::new()),
            anchor,
            event_sink,
            lifecycle_mutex: Arc::new(AsyncMutex::new(())),
            discovered_cache: Arc::new(Mutex::new(HashMap::new())),
            preview_registry,
            recovery_store,
            remote_restore_store,
        }
    }

    pub fn preview_registry(&self) -> &PreviewTokenRegistry {
        &self.preview_registry
    }

    pub fn recovery_store(&self) -> &PendingRecoveryStore {
        &self.recovery_store
    }

    pub fn remote_restore_store(&self) -> &PendingRemoteRestoreStore {
        &self.remote_restore_store
    }

    pub fn new_default_anchor(
        vault_db: Arc<LocalDatabase>,
        db_dir: PathBuf,
        store_dir: PathBuf,
        event_sink: Arc<dyn StorageEventSink>,
    ) -> Self {
        Self::new(
            vault_db,
            db_dir,
            store_dir,
            Arc::new(ConfigDirMonotonicAnchor::new_default()),
            event_sink,
        )
    }

    pub fn session(&self) -> &StorageSession {
        &self.session
    }

    pub fn storage_db(&self) -> &Arc<StorageDatabase> {
        &self.storage_db
    }

    pub fn vault_db(&self) -> &Arc<LocalDatabase> {
        &self.vault_db
    }

    pub fn memory_budget(&self) -> &GlobalMemoryBudget {
        &self.memory_budget
    }

    pub fn job_queue(&self) -> &Arc<StorageJobQueue> {
        &self.job_queue
    }

    pub fn anchor(&self) -> &Arc<dyn MonotonicAnchorPort> {
        &self.anchor
    }

    /// Inicia o watchdog periódico de bloqueio automático por inatividade (padrão `15 minutos`).
    pub fn spawn_inactivity_watchdog(
        &self,
        vault_session: Arc<VaultSession>,
        poll_interval: Duration,
    ) {
        let runtime = self.clone();
        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(poll_interval);
            ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            loop {
                ticker.tick().await;
                if runtime.session.has_inactivity_expired(None) {
                    let _ = runtime
                        .lock_all_sessions(&vault_session, LockReason::Inactivity)
                        .await;
                }
            }
        });
    }

    /// Provisiona ou desencapsula a `SMK` a partir da `DEK` ativa na `VaultSession`, recupera qualquer
    /// `swap-journal.json` pendente, abre o pool SQLCipher (`storage.sqlite`), reconcilia `operation_journal`,
    /// valida o manifesto contra a âncora monotônica e retoma jobs `AWAITING_UNLOCK`.
    pub async fn unlock_from_vault_session(
        &self,
        vault_session: Arc<VaultSession>,
    ) -> Result<(), String> {
        let _lifecycle = self.lifecycle_mutex.lock().await;

        let (header, smk) = vault_session
            .with_dek(|dek| {
                self.vault_db
                    .ensure_or_unlock_storage_smk(dek)
                    .map_err(|e| {
                        log::error!("[Storage Core] Falha ao preparar SMK no unlock: {e}");
                        crate::modules::vault::AccessControlError::Locked
                    })
            })
            .map_err(|_| {
                "STORAGE_ERR_LOCKED: Não foi possível desbloquear a SMK a partir da sessão do cofre."
                    .to_string()
            })?;

        let db_key = self.session.unlock_with_smk(
            &vault_session,
            header.vault_id.clone(),
            header.writer_device_id.clone(),
            smk,
        )?;

        // 1. Crash-recovery de swap de banco (`swap-journal.json`) ANTES da abertura normal
        let _ = recover_swap_journal_before_open(
            &self.vault_db,
            self.storage_db.db_dir(),
            self.storage_db.db_path(),
            &db_key,
            self.anchor.as_ref(),
        )?;

        // 2. Abre pool SQLCipher (`1` writer + `2` readers WAL, `PRAGMA cache_size = -8192`)
        let refreshed_header = self
            .vault_db
            .get_storage_vault_header()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
            .unwrap_or(header);
        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        self.storage_db.open_and_initialize(
            &db_key,
            &refreshed_header.vault_id,
            refreshed_header.last_manifest_seq,
            &now_utc,
        )?;

        // 3. Verifica integridade/anti-rollback do `backup-manifest.json` no unlock
        if let Ok(lease) = self.session.acquire_key_lease(&vault_session) {
            let manifest_check = load_and_authenticate_manifest(
                self.storage_db.db_dir(),
                lease.storage_manifest_key(),
                lease.vault_id(),
                refreshed_header.last_manifest_seq,
                self.anchor.as_ref(),
            );
            drop(lease);

            if let Err(err) = manifest_check {
                let code = if err.contains("LOCAL_STATE_ROLLBACK_DETECTED") {
                    self.session.set_rollback_detected(true);
                    "LOCAL_STATE_ROLLBACK_DETECTED"
                } else {
                    "BACKUP_MANIFEST_CORRUPTED"
                };
                self.event_sink
                    .emit_provider_alert(StorageProviderAlertEvent {
                        provider: "local".to_string(),
                        code: code.to_string(),
                        message:
                            "Alerta de integridade no manifesto de backups locais; coleta de lixo bloqueada preventivamente."
                                .to_string(),
                    });
            }
        }

        // 4. Migração idempotente de `managed-pins.json -> public_publications` (somente DevOS Node)
        if let Ok(legacy_pins) = crate::modules::ipfs::pinning::list_managed_pins()
            && !legacy_pins.is_empty()
        {
            let _ = self
                .storage_db
                .with_writer(|conn| migrate_legacy_managed_pins_in_conn(conn, &legacy_pins));
        }

        // 5. Reconcilia `operation_journal` e retoma jobs pausados pelo bloqueio anterior
        let resumed_jobs = reconcile_in_db_journal_and_jobs_on_unlock(&self.storage_db)?;
        let epoch = vault_session.current_epoch();
        for jid in resumed_jobs {
            spawn_job_worker(
                jid,
                Arc::clone(&self.job_queue),
                self.session.clone(),
                epoch,
                Arc::clone(&self.vault_db),
                Arc::clone(&self.storage_db),
                self.memory_budget.clone(),
                Arc::clone(&self.anchor),
                Arc::clone(&self.event_sink),
                Some(Arc::clone(&vault_session)),
            );
        }

        Ok(())
    }

    /// Protocolo único e atômico de encerramento de sessão em **7 Passos Exatos** (Seção 5.6):
    /// 1. Fecha admissão (`admission_closed = true`) e revoga capability tokens de preview;
    /// 2. Aciona `cancel_token.cancel()` para todos os workers da `job_queue`;
    /// 3. Aguarda assincronamente `active_leases == 0` e o término cooperativo das tasks em voo;
    /// 4. Marca jobs interrompidos como `AWAITING_UNLOCK` (`COMMIT`) e fecha conexões SQLCipher;
    /// 5. Somente com `active_leases == 0` e conexões fechadas: zeroiza `SMK` e subchaves em RAM;
    /// 6. Chama `VaultSession::lock()` + `GLOBAL_CREATION_STORE.purge_all()`;
    /// 7. Emite `storage://vault-locked { pausedJobsCount, reason }`.
    pub async fn lock_all_sessions(
        &self,
        vault_session: &VaultSession,
        reason: LockReason,
    ) -> VaultLockedEventPayload {
        let _lifecycle = self.lifecycle_mutex.lock().await;

        // Passo 1
        self.session.step1_close_admission_and_revoke_previews();

        // Passo 2
        self.session.step2_cancel_workers();

        // Passo 3
        self.session.step3_wait_leases_drained_async().await;
        self.job_queue.wait_until_workers_drained().await;
        self.session.step3_wait_leases_drained_async().await;

        // Passo 4
        let paused_jobs_count = if self.storage_db.is_open() {
            self.storage_db
                .with_writer(|conn| {
                    let count = conn
                        .execute(
                            "UPDATE jobs SET state = 'AWAITING_UNLOCK' WHERE state IN ('RUNNING', 'QUEUED')",
                            [],
                        )
                        .unwrap_or(0);
                    Ok(count)
                })
                .unwrap_or(0)
        } else {
            0
        };
        self.storage_db.close_all();

        // Passo 5
        self.session.step5_zeroize_keys_after_drain();
        if let Ok(mut cache) = self.discovered_cache.lock() {
            cache.clear();
        }

        // Passo 6
        vault_session.lock();
        crate::modules::wallets::GLOBAL_CREATION_STORE.purge_all();

        // Passo 7
        let payload = VaultLockedEventPayload {
            paused_jobs_count,
            reason,
        };
        self.event_sink.emit_vault_locked(payload.clone());
        payload
    }

    /// Variante síncrona de `lock_all_sessions` para fluxos bloqueantes em `spawn_blocking` (ex.: `restore_vault_backup_inner`).
    pub fn lock_all_sessions_blocking(
        &self,
        vault_session: &VaultSession,
        reason: LockReason,
    ) -> VaultLockedEventPayload {
        self.session.step1_close_admission_and_revoke_previews();
        self.session.step2_cancel_workers();
        self.session.step3_wait_leases_drained_blocking();
        while self.job_queue.active_workers_count() > 0 {
            std::thread::sleep(Duration::from_millis(5));
        }
        self.session.step3_wait_leases_drained_blocking();

        let paused_jobs_count = if self.storage_db.is_open() {
            self.storage_db
                .with_writer(|conn| {
                    let count = conn
                        .execute(
                            "UPDATE jobs SET state = 'AWAITING_UNLOCK' WHERE state IN ('RUNNING', 'QUEUED')",
                            [],
                        )
                        .unwrap_or(0);
                    Ok(count)
                })
                .unwrap_or(0)
        } else {
            0
        };
        self.storage_db.close_all();
        self.session.step5_zeroize_keys_after_drain();
        if let Ok(mut cache) = self.discovered_cache.lock() {
            cache.clear();
        }
        vault_session.lock();
        crate::modules::wallets::GLOBAL_CREATION_STORE.purge_all();

        let payload = VaultLockedEventPayload {
            paused_jobs_count,
            reason,
        };
        self.event_sink.emit_vault_locked(payload.clone());
        payload
    }

    // ------------------------------------------------------------------
    // Operações dos 15 Comandos IPC da Fase 1A
    // ------------------------------------------------------------------

    pub fn get_status(&self, vault_session: &VaultSession) -> Result<StorageRuntimeStatus, String> {
        let header_opt = self
            .vault_db
            .get_storage_vault_header()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let unlocked = self.session.is_unlocked(vault_session) && self.storage_db.is_open();
        if unlocked {
            self.session.touch_activity();
        }
        let active_jobs_count = if unlocked {
            self.storage_db
                .with_writer(|conn| {
                    let cnt: i64 = conn
                        .query_row(
                            "SELECT COUNT(*) FROM jobs WHERE state IN ('QUEUED', 'RUNNING')",
                            [],
                            |r| r.get(0),
                        )
                        .unwrap_or(0);
                    Ok(usize::try_from(cnt).unwrap_or(0))
                })
                .unwrap_or(0)
        } else {
            0
        };

        Ok(StorageRuntimeStatus {
            initialized: header_opt.is_some(),
            unlocked,
            vault_id: if unlocked {
                header_opt.as_ref().map(|h| h.vault_id.clone())
            } else {
                None
            },
            writer_device_id: if unlocked {
                header_opt.as_ref().map(|h| h.writer_device_id.clone())
            } else {
                None
            },
            active_jobs_count,
            paused_queue: self.job_queue.is_paused(),
            auto_lock_minutes: self.session.auto_lock_minutes(),
            rollback_detected: self.session.is_rollback_detected(),
        })
    }

    pub async fn list_folders(
        &self,
        vault_session: &VaultSession,
        parent_id: Option<String>,
    ) -> Result<Vec<VaultFolderSummary>, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);
        self.storage_db
            .with_reader(move |conn| list_folders_in_conn(conn, parent_id.as_deref()))
            .await
    }

    pub fn create_folder(
        &self,
        vault_session: &VaultSession,
        name: String,
        parent_id: Option<String>,
    ) -> Result<VaultFolderSummary, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let created = self
            .storage_db
            .with_writer(|conn| create_folder_in_conn(conn, &name, parent_id.as_deref()))?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "import".to_string(),
            });
        Ok(created)
    }

    pub fn delete_folder(
        &self,
        vault_session: &VaultSession,
        folder_id: String,
        recursive_to_trash: bool,
    ) -> Result<DeleteFolderResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let res = self
            .storage_db
            .with_writer(|conn| delete_folder_in_conn(conn, &folder_id, recursive_to_trash))?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "delete_folder".to_string(),
            });
        Ok(res)
    }

    pub async fn list_files(
        &self,
        vault_session: &VaultSession,
        filter: ListFilesFilter,
    ) -> Result<PaginatedVaultFiles, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);
        self.storage_db
            .with_reader(move |conn| list_files_in_conn(conn, &filter))
            .await
    }

    pub async fn import_files_with_dialog(
        &self,
        vault_session: Arc<VaultSession>,
        dialog: &dyn DialogPort,
        folder_id: String,
    ) -> Result<NativeImportJobResponse, String> {
        {
            let _lease = self.session.acquire_key_lease(&vault_session)?;
            self.session.touch_activity();
            self.storage_db.with_writer(|conn| {
                let exists: bool = conn
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM vault_folders WHERE id = ?1)",
                        params![&folder_id],
                        |r| r.get(0),
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                if !exists {
                    return Err(
                        "STORAGE_ERR_NOT_FOUND: Pasta de destino não encontrada.".to_string()
                    );
                }
                Ok(())
            })?;
        }

        let Some(selected_paths) = dialog
            .pick_open_files("Importar Arquivos para Custódia Local DevOS", &[])
            .await?
        else {
            return Ok(NativeImportJobResponse {
                cancelled: true,
                job_id: None,
            });
        };

        if selected_paths.is_empty() {
            return Ok(NativeImportJobResponse {
                cancelled: true,
                job_id: None,
            });
        }

        let job_id = self.enqueue_import_files_paths(vault_session, folder_id, selected_paths)?;
        Ok(NativeImportJobResponse {
            cancelled: false,
            job_id: Some(job_id),
        })
    }

    /// Helper interno para enfileirar e disparar importação de caminhos já validados pelo seletor nativo.
    pub fn enqueue_import_files_paths(
        &self,
        vault_session: Arc<VaultSession>,
        folder_id: String,
        paths: Vec<PathBuf>,
    ) -> Result<String, String> {
        let lease = self.session.acquire_key_lease(&vault_session)?;
        let epoch = lease.vault_epoch();
        self.session.touch_activity();

        let mut total_bytes = 0u64;
        let mut path_strings = Vec::with_capacity(paths.len());
        for p in &paths {
            // Pré-valida cada origem imediatamente para recusar paths protegidos/hardlinks/symlinks antes de enfileirar!
            let validated = crate::shared::fs_atomic::open_validated_external_source(p)?;
            total_bytes = total_bytes.saturating_add(validated.size_bytes);
            drop(validated.file);
            path_strings.push(p.to_string_lossy().into_owned());
        }

        let payload = JobPayload::ImportFiles {
            folder_id: folder_id.clone(),
            source_paths: path_strings,
        };
        let job_id = insert_queued_job(
            &self.storage_db,
            JOB_TYPE_IMPORT_FILES,
            Some(&folder_id),
            &payload,
            total_bytes,
            self.job_queue.is_paused(),
        )?;
        drop(lease);

        spawn_job_worker(
            job_id.clone(),
            Arc::clone(&self.job_queue),
            self.session.clone(),
            epoch,
            Arc::clone(&self.vault_db),
            Arc::clone(&self.storage_db),
            self.memory_budget.clone(),
            Arc::clone(&self.anchor),
            Arc::clone(&self.event_sink),
            Some(vault_session),
        );
        Ok(job_id)
    }

    pub async fn import_new_version_with_dialog(
        &self,
        vault_session: Arc<VaultSession>,
        dialog: &dyn DialogPort,
        file_id: String,
    ) -> Result<NativeImportJobResponse, String> {
        {
            let _lease = self.session.acquire_key_lease(&vault_session)?;
            self.session.touch_activity();
            self.storage_db.with_writer(|conn| {
                let exists: bool = conn
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM vault_files WHERE file_id = ?1 AND catalog_state = 'ACTIVE')",
                        params![&file_id],
                        |r| r.get(0),
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                if !exists {
                    return Err("STORAGE_ERR_NOT_FOUND: Arquivo ativo não encontrado.".to_string());
                }
                Ok(())
            })?;
        }

        let Some(chosen) = dialog
            .pick_open_file("Importar Nova Versão do Arquivo", &[])
            .await?
        else {
            return Ok(NativeImportJobResponse {
                cancelled: true,
                job_id: None,
            });
        };

        let lease = self.session.acquire_key_lease(&vault_session)?;
        let epoch = lease.vault_epoch();
        let validated = crate::shared::fs_atomic::open_validated_external_source(&chosen)?;
        let total_bytes = validated.size_bytes;
        drop(validated.file);

        let payload = JobPayload::ImportNewVersion {
            file_id: file_id.clone(),
            source_path: chosen.to_string_lossy().into_owned(),
        };
        let job_id = insert_queued_job(
            &self.storage_db,
            JOB_TYPE_IMPORT_NEW_VERSION,
            Some(&file_id),
            &payload,
            total_bytes,
            self.job_queue.is_paused(),
        )?;
        drop(lease);

        spawn_job_worker(
            job_id.clone(),
            Arc::clone(&self.job_queue),
            self.session.clone(),
            epoch,
            Arc::clone(&self.vault_db),
            Arc::clone(&self.storage_db),
            self.memory_budget.clone(),
            Arc::clone(&self.anchor),
            Arc::clone(&self.event_sink),
            Some(vault_session),
        );

        Ok(NativeImportJobResponse {
            cancelled: false,
            job_id: Some(job_id),
        })
    }

    pub fn list_local_catalog_backups(
        &self,
        vault_session: &VaultSession,
    ) -> Result<Vec<LocalCatalogBackupItem>, String> {
        let lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let header = self
            .vault_db
            .get_storage_vault_header()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
            .ok_or_else(|| {
                "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string()
            })?;

        let manifest_opt = load_and_authenticate_manifest(
            self.storage_db.db_dir(),
            lease.storage_manifest_key(),
            lease.vault_id(),
            header.last_manifest_seq,
            self.anchor.as_ref(),
        )?;
        drop(lease);

        let Some(manifest) = manifest_opt else {
            return Ok(Vec::new());
        };

        let mut items: Vec<LocalCatalogBackupItem> = manifest
            .backups
            .into_iter()
            .map(|b| LocalCatalogBackupItem {
                backup_id: b.backup_id,
                kind: b.kind.as_str().to_string(),
                file_name: b.file_name,
                db_sha256: b.db_sha256,
                db_size_bytes: b.db_size_bytes,
                snapshot_id: b.snapshot_id,
                created_utc: b.created_utc,
                expires_utc: b.expires_utc,
                referenced_objects_count: b.referenced_object_ids.len(),
            })
            .collect();
        items.sort_by(|a, b| b.created_utc.cmp(&a.created_utc));
        Ok(items)
    }

    pub async fn restore_local_catalog_backup(
        &self,
        vault_session: &VaultSession,
        backup_id: String,
    ) -> Result<RestoreLocalCatalogBackupResult, String> {
        self.restore_local_catalog_backup_with_fault_hook(vault_session, backup_id, None)
            .await
    }

    pub async fn restore_local_catalog_backup_with_fault_hook(
        &self,
        vault_session: &VaultSession,
        backup_id: String,
        fault_point: Option<SwapFaultInjectionPoint>,
    ) -> Result<RestoreLocalCatalogBackupResult, String> {
        let _lifecycle = self.lifecycle_mutex.lock().await;
        self.job_queue.set_paused(true);
        self.session.step2_cancel_workers();
        self.job_queue.wait_until_workers_drained().await;

        let lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let db_key = *lease.storage_db_key();
        let manifest_key = *lease.storage_manifest_key();
        let vault_id = lease.vault_id().to_string();
        drop(lease);

        let vault_db = Arc::clone(&self.vault_db);
        let storage_db = Arc::clone(&self.storage_db);
        let anchor = Arc::clone(&self.anchor);

        let res = tokio::task::spawn_blocking(move || {
            execute_restore_local_catalog_backup_9_steps(
                &vault_db,
                &storage_db,
                &db_key,
                &manifest_key,
                &vault_id,
                &backup_id,
                anchor.as_ref(),
                fault_point,
            )
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?;

        self.job_queue.set_paused(false);
        if res.is_ok() {
            self.event_sink
                .emit_catalog_updated(StorageCatalogUpdatedEvent {
                    reason: "restore".to_string(),
                });
        }
        res
    }

    pub async fn list_jobs(
        &self,
        vault_session: &VaultSession,
        active_only: bool,
    ) -> Result<Vec<StorageJobItem>, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);
        self.storage_db
            .with_reader(move |conn| list_jobs_in_conn(conn, active_only))
            .await
    }

    pub fn pause_queue(&self, vault_session: &VaultSession) -> Result<QueuePauseResponse, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        self.job_queue.set_paused(true);
        self.storage_db.with_writer(|conn| {
            let _ = conn.execute(
                "UPDATE jobs SET state = 'PAUSED' WHERE state = 'QUEUED'",
                [],
            );
            Ok(())
        })?;
        Ok(QueuePauseResponse { paused: true })
    }

    pub fn resume_queue(
        &self,
        vault_session: Arc<VaultSession>,
    ) -> Result<QueuePauseResponse, String> {
        let lease = self.session.acquire_key_lease(&vault_session)?;
        let epoch = lease.vault_epoch();
        self.session.touch_activity();
        self.job_queue.set_paused(false);

        let queued_ids = self.storage_db.with_writer(|conn| {
            let _ = conn.execute(
                "UPDATE jobs SET state = 'QUEUED' WHERE state = 'PAUSED'",
                [],
            );
            let mut st = conn
                .prepare("SELECT job_id FROM jobs WHERE state = 'QUEUED' ORDER BY created_utc ASC")
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let rows = st
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let mut ids = Vec::new();
            for r in rows {
                ids.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
            }
            Ok(ids)
        })?;
        drop(lease);

        for jid in queued_ids {
            spawn_job_worker(
                jid,
                Arc::clone(&self.job_queue),
                self.session.clone(),
                epoch,
                Arc::clone(&self.vault_db),
                Arc::clone(&self.storage_db),
                self.memory_budget.clone(),
                Arc::clone(&self.anchor),
                Arc::clone(&self.event_sink),
                Some(Arc::clone(&vault_session)),
            );
        }
        Ok(QueuePauseResponse { paused: false })
    }

    pub fn cancel_job(
        &self,
        vault_session: &VaultSession,
        job_id: String,
    ) -> Result<JobMutationResponse, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        self.job_queue.trigger_job_cancel(&job_id);

        let updated = self.storage_db.with_writer(|conn| {
            let existing = read_job_by_id(conn, &job_id)?
                .ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Job não encontrado.".to_string())?;
            if matches!(
                existing.state.as_str(),
                "QUEUED" | "PAUSED" | "RETRY_WAIT" | "AWAITING_UNLOCK" | "RUNNING"
            ) {
                conn.execute(
                    "UPDATE jobs SET state = 'CANCELLED' WHERE job_id = ?1",
                    params![&job_id],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            }
            read_job_by_id(conn, &job_id)?
                .ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Job não encontrado.".to_string())
        })?;

        Ok(JobMutationResponse { job: updated })
    }

    pub fn retry_job(
        &self,
        vault_session: Arc<VaultSession>,
        job_id: String,
    ) -> Result<JobMutationResponse, String> {
        let lease = self.session.acquire_key_lease(&vault_session)?;
        let epoch = lease.vault_epoch();
        self.session.touch_activity();

        let next_state = if self.job_queue.is_paused() {
            "PAUSED"
        } else {
            "QUEUED"
        };

        let updated = self.storage_db.with_writer(|conn| {
            let existing = read_job_by_id(conn, &job_id)?
                .ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Job não encontrado.".to_string())?;
            if !matches!(existing.state.as_str(), "FAILED" | "CANCELLED") {
                return Err(
                    "STORAGE_ERR_VALIDATION: Apenas jobs em estado FAILED ou CANCELLED podem ser reexecutados."
                        .to_string(),
                );
            }
            conn.execute(
                "UPDATE jobs SET state = ?1, last_error = NULL WHERE job_id = ?2",
                params![next_state, &job_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            read_job_by_id(conn, &job_id)?
                .ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Job não encontrado.".to_string())
        })?;
        drop(lease);

        if next_state == "QUEUED" {
            spawn_job_worker(
                job_id,
                Arc::clone(&self.job_queue),
                self.session.clone(),
                epoch,
                Arc::clone(&self.vault_db),
                Arc::clone(&self.storage_db),
                self.memory_budget.clone(),
                Arc::clone(&self.anchor),
                Arc::clone(&self.event_sink),
                Some(vault_session),
            );
        }

        Ok(JobMutationResponse { job: updated })
    }

    pub fn verify_integrity(
        &self,
        vault_session: Arc<VaultSession>,
        scope: String,
    ) -> Result<EnqueuedJobResponse, String> {
        let lease = self.session.acquire_key_lease(&vault_session)?;
        let epoch = lease.vault_epoch();
        self.session.touch_activity();

        match scope.as_str() {
            "local" => {}
            "remote" | "all" => {
                let enabled_remote: i64 = self.storage_db.with_writer(|conn| {
                    conn.query_row(
                        "SELECT COUNT(*) FROM provider_configs WHERE enabled = 1",
                        [],
                        |r| r.get(0),
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))
                })?;
                if enabled_remote == 0 {
                    return Err(
                        "STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED: Nenhum provedor remoto está habilitado nesta instalação para verificação remota."
                            .to_string(),
                    );
                }
            }
            _ => {
                return Err(
                    "STORAGE_ERR_VALIDATION: Escopo inválido em storage_verify_integrity (use 'local', 'remote' ou 'all')."
                        .to_string(),
                );
            }
        }

        let job_id = insert_queued_job(
            &self.storage_db,
            JOB_TYPE_VERIFY_INTEGRITY_LOCAL,
            None,
            &JobPayload::VerifyIntegrityLocal,
            0,
            self.job_queue.is_paused(),
        )?;
        drop(lease);

        spawn_job_worker(
            job_id.clone(),
            Arc::clone(&self.job_queue),
            self.session.clone(),
            epoch,
            Arc::clone(&self.vault_db),
            Arc::clone(&self.storage_db),
            self.memory_budget.clone(),
            Arc::clone(&self.anchor),
            Arc::clone(&self.event_sink),
            Some(vault_session),
        );

        Ok(EnqueuedJobResponse { job_id })
    }

    pub fn is_valid_local_root(_p: &Path) -> bool {
        true
    }

    // ------------------------------------------------------------------
    // Operações dos 11 Comandos IPC da Fase 1B
    // ------------------------------------------------------------------

    pub async fn get_overview(
        &self,
        vault_session: &VaultSession,
    ) -> Result<StorageOverview, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);
        self.storage_db.with_reader(get_overview_in_conn).await
    }

    pub async fn get_activity_series(
        &self,
        vault_session: &VaultSession,
        period: String,
    ) -> Result<StorageActivitySeries, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);
        self.storage_db
            .with_reader(move |conn| get_activity_series_in_conn(conn, &period))
            .await
    }

    pub async fn pick_roots_with_dialog(
        &self,
        vault_session: &VaultSession,
        dialog: &dyn DialogPort,
    ) -> Result<RootSelectionResponse, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);

        let Some(selected_roots) = dialog
            .pick_open_folders("Selecionar Pastas Raiz para Catalogação Local")
            .await?
        else {
            return Ok(RootSelectionResponse {
                cancelled: true,
                roots_added: 0,
            });
        };

        if selected_roots.is_empty() {
            return Ok(RootSelectionResponse {
                cancelled: true,
                roots_added: 0,
            });
        }

        let storage_db = Arc::clone(&self.storage_db);
        let accepted = tokio::task::spawn_blocking(move || {
            register_watched_roots_in_db(&storage_db, &selected_roots)
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))??;

        Ok(RootSelectionResponse {
            cancelled: false,
            roots_added: accepted.len(),
        })
    }

    pub async fn scan_roots(
        &self,
        vault_session: &VaultSession,
        max_depth: Option<u32>,
    ) -> Result<ScanRootsResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);

        let roots: Vec<PathBuf> = self
            .storage_db
            .with_reader(|conn| {
                let mut st = conn
                    .prepare("SELECT os_path FROM watched_roots ORDER BY os_path ASC")
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                let rows = st
                    .query_map([], |r| r.get::<_, String>(0))
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                let mut list = Vec::new();
                for r in rows {
                    list.push(PathBuf::from(
                        r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?,
                    ));
                }
                Ok(list)
            })
            .await?;

        let depth = max_depth
            .map(|d| d as usize)
            .unwrap_or(MAX_SCAN_DEPTH)
            .min(MAX_SCAN_DEPTH);
        let storage_db = Arc::clone(&self.storage_db);
        let cancel = self.session.current_cancel_token();

        let (report, discovered) = tokio::task::spawn_blocking(move || {
            scan_roots_blocking(&storage_db, &roots, depth, &cancel)
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))??;

        if let Ok(mut cache) = self.discovered_cache.lock() {
            *cache = discovered;
        }
        Ok(report)
    }

    pub fn import_discovered(
        &self,
        vault_session: Arc<VaultSession>,
        folder_id: String,
        discovered_ids: Vec<String>,
    ) -> Result<NativeImportJobResponse, String> {
        let _lease = self.session.acquire_key_lease(&vault_session)?;
        self.session.touch_activity();
        if discovered_ids.is_empty() {
            return Err(
                "STORAGE_ERR_VALIDATION: Nenhum item descoberto foi selecionado para importação."
                    .to_string(),
            );
        }

        let selected_paths: Vec<PathBuf> = {
            let cache = self
                .discovered_cache
                .lock()
                .map_err(|_| "STORAGE_ERR_INTERNAL: Cache de descoberta envenenado.".to_string())?;
            let mut paths = Vec::with_capacity(discovered_ids.len());
            for id in &discovered_ids {
                let entry = cache.get(id).ok_or_else(|| {
                    "STORAGE_ERR_NOT_FOUND: Item descoberto ausente ou sessão expirada; execute nova varredura."
                        .to_string()
                })?;
                paths.push(entry.path.clone());
            }
            paths
        };
        drop(_lease);

        let job_id = self.enqueue_import_files_paths(vault_session, folder_id, selected_paths)?;
        Ok(NativeImportJobResponse {
            cancelled: false,
            job_id: Some(job_id),
        })
    }

    pub fn toggle_favorite(
        &self,
        vault_session: &VaultSession,
        item_type: String,
        item_id: String,
        is_favorited: bool,
    ) -> Result<ToggleFavoriteResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let res = self.storage_db.with_writer(|conn| {
            toggle_favorite_in_conn(conn, &item_type, &item_id, is_favorited)
        })?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "favorite".to_string(),
            });
        Ok(res)
    }

    pub fn rename_item(
        &self,
        vault_session: &VaultSession,
        item_type: String,
        item_id: String,
        new_name: String,
    ) -> Result<RenameItemResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let res = self
            .storage_db
            .with_writer(|conn| rename_item_in_conn(conn, &item_type, &item_id, &new_name))?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "rename".to_string(),
            });
        Ok(res)
    }

    pub fn move_items(
        &self,
        vault_session: &VaultSession,
        file_ids: Vec<String>,
        folder_ids: Vec<String>,
        target_folder_id: String,
    ) -> Result<MoveItemsResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let res = self.storage_db.with_writer(|conn| {
            move_items_in_conn(conn, &file_ids, &folder_ids, &target_folder_id)
        })?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "move".to_string(),
            });
        Ok(res)
    }

    pub async fn list_file_versions(
        &self,
        vault_session: &VaultSession,
        file_id: String,
    ) -> Result<Vec<FileVersionItem>, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);
        self.storage_db
            .with_reader(move |conn| list_file_versions_in_conn(conn, &file_id))
            .await
    }

    pub fn delete_old_versions(
        &self,
        vault_session: &VaultSession,
        file_id: String,
        keep_latest_count: Option<u32>,
    ) -> Result<DeleteOldVersionsResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let keep = keep_latest_count.unwrap_or(1).max(1);
        let res = self
            .storage_db
            .with_writer(|conn| delete_old_versions_in_conn(conn, &file_id, keep))?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "version_prune".to_string(),
            });
        Ok(res)
    }

    pub async fn list_public_publications(
        &self,
        vault_session: &VaultSession,
    ) -> Result<Vec<PublicPublicationItem>, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);
        self.storage_db
            .with_reader(list_public_publications_in_conn)
            .await
    }

    pub async fn resolve_catalog_publish_candidate(
        &self,
        vault_session: &VaultSession,
        file_id: String,
    ) -> Result<CatalogPublishCandidate, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);
        self.storage_db
            .with_reader(move |conn| resolve_catalog_publish_candidate_in_conn(conn, &file_id))
            .await
    }

    pub fn record_public_publication(
        &self,
        vault_session: &VaultSession,
        display_name: &str,
        cid: &str,
        repo_context: &str,
        pin_type: &str,
        plaintext_sha256: &str,
        size_bytes: u64,
        origin: &str,
        published_utc: &str,
    ) -> Result<PublicPublicationItem, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let item = self.storage_db.with_writer(|conn| {
            record_public_publication_in_conn(
                conn,
                display_name,
                cid,
                repo_context,
                pin_type,
                plaintext_sha256,
                size_bytes,
                origin,
                published_utc,
            )
        })?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "public_publish".to_string(),
            });
        Ok(item)
    }

    pub fn migrate_legacy_managed_pins_now(
        &self,
        vault_session: &VaultSession,
        records: &[crate::modules::ipfs::models::ManagedPinRecord],
    ) -> Result<usize, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        self.storage_db
            .with_writer(|conn| migrate_legacy_managed_pins_in_conn(conn, records))
    }

    // ------------------------------------------------------------------
    // Operações dos 13 Comandos IPC Reais da Fase 2 (1ª Entrega Comercial)
    // ------------------------------------------------------------------

    pub async fn resolve_version_object(
        &self,
        vault_session: &VaultSession,
        file_id: String,
        version: Option<u32>,
    ) -> Result<ResolvedVersionObject, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        drop(_lease);
        self.storage_db
            .with_reader(move |conn| resolve_version_object_in_conn(conn, &file_id, version))
            .await
    }

    pub fn encrypt_items(
        &self,
        vault_session: Arc<VaultSession>,
        file_ids: Vec<String>,
        folder_ids: Vec<String>,
    ) -> Result<EnqueuedJobResponse, String> {
        let lease = self.session.acquire_key_lease(&vault_session)?;
        let epoch = lease.vault_epoch();
        self.session.touch_activity();

        let items = self.storage_db.with_writer(|conn| {
            collect_plain_object_ids_for_encryption(conn, &file_ids, &folder_ids)
        })?;
        if items.is_empty() {
            return Err(
                "STORAGE_ERR_VALIDATION: Nenhum item em estado PLAIN_MANAGED elegível para cifragem."
                    .to_string(),
            );
        }
        let total_bytes: u64 = items.iter().map(|i| i.3).sum();
        let job_id = insert_queued_job(
            &self.storage_db,
            JOB_TYPE_ENCRYPT_ITEMS,
            file_ids.first().map(String::as_str),
            &JobPayload::EncryptObjects { items },
            total_bytes,
            self.job_queue.is_paused(),
        )?;
        drop(lease);

        spawn_job_worker(
            job_id.clone(),
            Arc::clone(&self.job_queue),
            self.session.clone(),
            epoch,
            Arc::clone(&self.vault_db),
            Arc::clone(&self.storage_db),
            self.memory_budget.clone(),
            Arc::clone(&self.anchor),
            Arc::clone(&self.event_sink),
            Some(vault_session),
        );

        Ok(EnqueuedJobResponse { job_id })
    }

    pub async fn export_file_with_dialog(
        &self,
        vault_session: &VaultSession,
        dialog: &dyn DialogPort,
        file_id: String,
        version: Option<u32>,
    ) -> Result<NativeExportFileResponse, String> {
        let lease = self.session.acquire_key_lease(vault_session)?;
        let storage_key = zeroize::Zeroizing::new(*lease.storage_key());
        self.session.touch_activity();
        drop(lease);

        let resolved = self
            .resolve_version_object(vault_session, file_id, version)
            .await?;
        if resolved.local_state != "VERIFIED" {
            return Err(
                "STORAGE_ERR_VALIDATION: Objeto não está verificado localmente.".to_string(),
            );
        }

        let Some(dest_path) = dialog
            .pick_save_file(
                "Exportar Cópia do Arquivo",
                Some(&resolved.display_name),
                &[],
            )
            .await?
        else {
            return Ok(NativeExportFileResponse {
                cancelled: true,
                bytes_written: None,
            });
        };

        let check_dest = dest_path.clone();
        tokio::task::spawn_blocking(move || {
            crate::modules::ipfs::content::validate_user_file_path(&check_dest, false)
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))??;

        let blob_path = volumes::ensure_volume_online_and_resolve_blob(
            &resolved.volume_id,
            &resolved.volume_root_path,
            &resolved.volume_state,
            &resolved.blob_rel_path,
        )?;
        let bytes_written = tokio::task::spawn_blocking(move || -> Result<u64, String> {
            let (mut tmp_file, tmp_path) =
                crate::shared::fs_atomic::create_private_temp_sibling(&dest_path, "export")
                    .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;

            let copy_res = if resolved.protection_state == "ENCRYPTED" {
                let wrapped = resolved
                    .wrapped_fek_aead
                    .as_deref()
                    .ok_or_else(|| "STORAGE_ERR_CRYPTO: wrapped_fek_aead ausente.".to_string())?;
                let fek = unwrap_fek_with_storage_key(&storage_key, &resolved.object_id, wrapped)
                    .map_err(|e| e.to_string())?;
                decrypt_devosenc_to_writer(
                    &blob_path,
                    &resolved.object_id,
                    resolved.plaintext_size_bytes,
                    &resolved.plaintext_sha256,
                    &fek,
                    &mut tmp_file,
                )
                .map_err(|e| e.to_string())
            } else {
                let mut src =
                    std::fs::File::open(&blob_path).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
                std::io::copy(&mut src, &mut tmp_file)
                    .map(|_| ())
                    .map_err(|e| format!("STORAGE_ERR_IO: {e}"))
            };

            if let Err(err) = copy_res {
                let _ = std::fs::remove_file(&tmp_path);
                return Err(err);
            }
            tmp_file
                .sync_all()
                .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            drop(tmp_file);
            crate::shared::fs_atomic::atomic_replace_file(&tmp_path, &dest_path)
                .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            Ok(resolved.plaintext_size_bytes)
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))??;

        Ok(NativeExportFileResponse {
            cancelled: false,
            bytes_written: Some(bytes_written),
        })
    }

    pub async fn get_preview_descriptor(
        &self,
        vault_session: &VaultSession,
        file_id: String,
        version: Option<u32>,
    ) -> Result<StoragePreviewDescriptor, String> {
        let lease = self.session.acquire_key_lease(vault_session)?;
        let epoch = lease.vault_epoch();
        let storage_key = zeroize::Zeroizing::new(*lease.storage_key());
        self.session.touch_activity();
        drop(lease);

        let resolved = self
            .resolve_version_object(vault_session, file_id, version)
            .await?;
        if resolved.local_state != "VERIFIED" {
            return Err("STORAGE_ERR_VALIDATION: Objeto indisponível para preview.".to_string());
        }

        let is_encrypted = resolved.protection_state == "ENCRYPTED";
        let fek = if is_encrypted {
            let wrapped = resolved
                .wrapped_fek_aead
                .as_deref()
                .ok_or_else(|| "STORAGE_ERR_CRYPTO: wrapped_fek_aead ausente.".to_string())?;
            Some(
                unwrap_fek_with_storage_key(&storage_key, &resolved.object_id, wrapped)
                    .map_err(|e| e.to_string())?,
            )
        } else {
            None
        };

        let blob_path = volumes::ensure_volume_online_and_resolve_blob(
            &resolved.volume_id,
            &resolved.volume_root_path,
            &resolved.volume_state,
            &resolved.blob_rel_path,
        )?;
        self.preview_registry.build_preview_descriptor(
            epoch,
            resolved.object_id,
            blob_path,
            is_encrypted,
            fek,
            resolved.plaintext_size_bytes,
            &resolved.extension,
            &resolved.mime_type,
        )
    }

    pub fn trash_files(
        &self,
        vault_session: &VaultSession,
        file_ids: Vec<String>,
    ) -> Result<TrashFilesResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let res = self
            .storage_db
            .with_writer(|conn| trash_files_in_conn(conn, &file_ids))?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "trash".to_string(),
            });
        Ok(res)
    }

    pub fn restore_from_trash(
        &self,
        vault_session: &VaultSession,
        file_ids: Vec<String>,
    ) -> Result<RestoreFromTrashResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let res = self
            .storage_db
            .with_writer(|conn| restore_from_trash_in_conn(conn, &file_ids))?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "restore_trash".to_string(),
            });
        Ok(res)
    }

    pub fn purge_trash(
        &self,
        vault_session: &VaultSession,
        file_ids: Option<Vec<String>>,
        confirm_only_copy: bool,
    ) -> Result<PurgeTrashResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let res = self.storage_db.with_writer(|conn| {
            purge_trash_in_conn(conn, file_ids.as_deref(), confirm_only_copy)
        })?;
        drop(_lease);
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "purge_trash".to_string(),
            });
        Ok(res)
    }

    pub fn generate_storage_recovery_key(
        &self,
        vault_session: &VaultSession,
        master_password: &str,
        is_rotation: bool,
    ) -> Result<(String, Vec<String>, RecoveryKitMetadata), String> {
        let hdr_v2 = self
            .vault_db
            .get_header_v2()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
            .ok_or_else(|| "STORAGE_ERR_NOT_INITIALIZED: Cofre V2 ausente.".to_string())?;
        let dek = hdr_v2
            .unlock(master_password, "devos-desktop")
            .map_err(|_| "STORAGE_ERR_CRYPTO: Senha mestre incorreta.".to_string())?;
        let (storage_hdr, smk) = self
            .vault_db
            .ensure_or_unlock_storage_smk(&dek)
            .map_err(|e| format!("STORAGE_ERR_CRYPTO: {e}"))?;

        let _ = vault_session;
        let (env, words) =
            SmkRecoveryEnvelope::seal_smk_with_new_mnemonic(&storage_hdr.vault_id, &smk)?;
        let env_json =
            serde_json::to_string(&env).map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?;
        let session_id = self.recovery_store.insert_session(
            storage_hdr.vault_id.clone(),
            is_rotation,
            env_json,
            words.clone(),
        )?;
        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let plain_words: Vec<String> = words.iter().map(|w| w.to_string()).collect();

        Ok((
            session_id,
            plain_words,
            RecoveryKitMetadata {
                vault_id: storage_hdr.vault_id,
                created_utc: now_utc,
                ttl_seconds: RECOVERY_SESSION_TTL.as_secs(),
                kdf: RECOVERY_KDF_NAME.to_string(),
                cipher: RECOVERY_CIPHER_NAME.to_string(),
            },
        ))
    }

    pub fn confirm_storage_recovery_key(
        &self,
        vault_session: &VaultSession,
        session_id: &str,
        word_checks: &[RecoveryWordCheck],
        is_rotation: bool,
    ) -> Result<ConfirmRecoveryKeyResponse, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        let (vault_id, envelope_json) =
            self.recovery_store
                .verify_and_consume(session_id, is_rotation, word_checks)?;

        let mut hdr = self
            .vault_db
            .get_storage_vault_header()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
            .ok_or_else(|| {
                "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string()
            })?;
        if hdr.vault_id != vault_id {
            return Err(
                "STORAGE_ERR_CRYPTO: vault_id diverge da sessão de recuperação.".to_string(),
            );
        }
        hdr.smk_recovery_envelope = Some(envelope_json);
        hdr.pending_smk_recovery_envelope = None;
        hdr.recovery_confirmed = true;
        hdr.updated_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        self.vault_db
            .upsert_storage_vault_header(&hdr)
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let _ = self.vault_db.sync_storage_header_mirror(&hdr);

        Ok(ConfirmRecoveryKeyResponse { confirmed: true })
    }

    pub async fn export_local_vault_backup_with_dialog(
        &self,
        vault_session: &VaultSession,
        dialog: &dyn DialogPort,
        include_encrypted_only_confirm: bool,
    ) -> Result<ExportDvbackupResult, String> {
        if !include_encrypted_only_confirm {
            return Err(
                "STORAGE_ERR_VALIDATION: Confirme explicitamente que apenas itens criptografados entram no .dvbackup."
                    .to_string(),
            );
        }
        let lease = self.session.acquire_key_lease(vault_session)?;
        let storage_key = zeroize::Zeroizing::new(*lease.storage_key());
        let storage_db_key = zeroize::Zeroizing::new(*lease.storage_db_key());
        let vault_id = lease.vault_id().to_string();
        let source_device_id = lease.writer_device_id().to_string();
        drop(lease);

        let hdr = self
            .vault_db
            .get_storage_vault_header()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
            .ok_or_else(|| {
                "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string()
            })?;
        let env_json = hdr.smk_recovery_envelope.ok_or_else(|| {
            "STORAGE_ERR_RECOVERY_NOT_CONFIGURED: Gere e confirme a Storage Recovery Key antes de exportar .dvbackup."
                .to_string()
        })?;

        let filters = [crate::shared::dialog_port::DialogFilter {
            name: "Pacote de Custódia DevOS (.dvbackup)",
            extensions: &["dvbackup"],
        }];
        let Some(chosen) = dialog
            .pick_save_file(
                "Exportar Backup Local de Custódia (.dvbackup)",
                Some("devos-custody.dvbackup"),
                &filters,
            )
            .await?
        else {
            return Ok(ExportDvbackupResult {
                cancelled: true,
                exported: false,
                exported_objects_count: 0,
                skipped_plain_count: 0,
            });
        };

        let check_dest = chosen.clone();
        tokio::task::spawn_blocking(move || {
            crate::modules::ipfs::content::validate_user_file_path(&check_dest, false)
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))??;

        let storage_db = Arc::clone(&self.storage_db);
        tokio::task::spawn_blocking(move || {
            export_dvbackup_blocking(
                &storage_db,
                &vault_id,
                &source_device_id,
                &storage_key,
                &storage_db_key,
                &env_json,
                &chosen,
            )
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?
    }

    pub async fn restore_from_local_backup_with_dialog(
        &self,
        vault_session: &VaultSession,
        dialog: &dyn DialogPort,
        recovery_words: zeroize::Zeroizing<Vec<zeroize::Zeroizing<String>>>,
        policy: RestoreTargetPolicy,
    ) -> Result<RestoreFromLocalBackupResult, String> {
        let filters = [crate::shared::dialog_port::DialogFilter {
            name: "Pacote de Custódia DevOS (.dvbackup)",
            extensions: &["dvbackup"],
        }];
        let Some(chosen) = dialog
            .pick_open_file("Selecionar Pacote .dvbackup para Restauração", &filters)
            .await?
        else {
            return Ok(RestoreFromLocalBackupResult {
                cancelled: true,
                restored_vault_id: None,
                restored_files_count: None,
                marked_unlinked_restored: false,
            });
        };

        let active_dek = match policy {
            RestoreTargetPolicy::ReplaceStorageOnly => {
                let dek = vault_session
                    .with_dek(|d| Ok(zeroize::Zeroizing::new(*d)))
                    .map_err(|_| {
                        "STORAGE_ERR_VAULT_LOCKED: Desbloqueie o cofre ativo para executar 'replace_storage_only'."
                            .to_string()
                    })?;
                Some(dek)
            }
            RestoreTargetPolicy::Clean { .. } => None,
        };

        let vault_db = Arc::clone(&self.vault_db);
        let storage_db = Arc::clone(&self.storage_db);
        tokio::task::spawn_blocking(move || {
            let dek_ref = active_dek.as_deref();
            restore_dvbackup_blocking(
                &vault_db,
                &storage_db,
                dek_ref,
                &chosen,
                &recovery_words,
                &policy,
            )
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?
    }

    /// Helpers diretos para comandos `vault_*recovery*` sem acoplar `vault_commands.rs` ao store.
    pub fn cancel_recovery_rotation(&self, rotation_id: &str) -> CancelRecoveryRotationResponse {
        let _ = self.recovery_store.cancel_session(rotation_id);
        CancelRecoveryRotationResponse { cancelled: true }
    }

    pub fn begin_recovery_key_rotation(
        &self,
        vault_session: &VaultSession,
        master_password: &str,
    ) -> Result<BeginRecoveryRotationResponse, String> {
        let (rotation_id, words, _) =
            self.generate_storage_recovery_key(vault_session, master_password, true)?;
        Ok(BeginRecoveryRotationResponse { rotation_id, words })
    }

    pub fn confirm_recovery_key_rotation(
        &self,
        vault_session: &VaultSession,
        rotation_id: &str,
        word_checks: &[RecoveryWordCheck],
    ) -> Result<ConfirmRecoveryRotationResponse, String> {
        let _ = self.confirm_storage_recovery_key(vault_session, rotation_id, word_checks, true)?;
        Ok(ConfirmRecoveryRotationResponse {
            status: "activated".to_string(),
            recovery_confirmed: true,
        })
    }

    // ------------------------------------------------------------------
    // Operações dos 11 Comandos IPC Reais da Fase 3 (Google Drive, .dvss & Original)
    // ------------------------------------------------------------------

    pub async fn connect_google_drive(
        &self,
        vault_session: &VaultSession,
        consent_accepted: bool,
    ) -> Result<models::ConnectProviderResponse, String> {
        if !consent_accepted {
            return Err(
                "STORAGE_ERR_VALIDATION: Aceite o consentimento explícito de acesso 'drive.file' antes de conectar o Google Drive."
                    .to_string(),
            );
        }
        let lease = self.session.acquire_key_lease(vault_session)?;
        let storage_key = zeroize::Zeroizing::new(*lease.storage_key());
        let vault_id = lease.vault_id().to_string();
        self.session.touch_activity();
        drop(lease);

        let client_id = providers::google_drive::resolve_google_drive_client_id_from_env()?;
        let provider = providers::google_drive::GoogleDriveProvider::new_production(client_id)?;
        let creds = provider
            .run_interactive_oauth_flow(true, Duration::from_secs(180))
            .await?;
        let hint = creds.account_hint.clone();
        let sealed = providers::google_drive::seal_provider_credentials_0x13(
            &storage_key,
            &vault_id,
            "google_drive",
            &creds,
        )?;

        self.storage_db.with_writer(|conn| {
            conn.execute(
                "INSERT INTO provider_configs (provider, enabled, remote_deletions_suspended, config_json_encrypted, account_hint)
                 VALUES ('google_drive', 1, 0, ?1, ?2)
                 ON CONFLICT(provider) DO UPDATE SET
                    enabled = 1,
                    config_json_encrypted = excluded.config_json_encrypted,
                    account_hint = excluded.account_hint",
                params![sealed, &hint],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            Ok(())
        })?;
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "sync".to_string(),
            });
        Ok(models::ConnectProviderResponse {
            connected: true,
            account_hint: hint,
        })
    }

    pub fn disconnect_provider(
        &self,
        vault_session: &VaultSession,
        provider: &str,
        purge_pending_queue: bool,
    ) -> Result<models::DisconnectProviderResponse, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let parsed = providers::StorageProviderKind::parse_id(provider)?;
        let prov_id = parsed.as_provider_id();

        self.storage_db.with_writer(|conn| {
            conn.execute(
                "UPDATE provider_configs
                 SET enabled = 0, config_json_encrypted = NULL
                 WHERE provider = ?1",
                params![prov_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if purge_pending_queue {
                let _ = conn.execute(
                    "DELETE FROM pending_deletions WHERE provider = ?1 AND state != 'DONE'",
                    params![prov_id],
                );
            }
            Ok(())
        })?;
        Ok(models::DisconnectProviderResponse {
            disconnected: true,
            soft_disabled: !purge_pending_queue,
        })
    }

    fn load_google_drive_creds(
        &self,
        storage_key: &[u8; 32],
        vault_id: &str,
    ) -> Result<providers::google_drive::GoogleDriveCredentials, String> {
        let sealed: Option<String> = self.storage_db.with_writer(|conn| {
            conn.query_row(
                "SELECT config_json_encrypted FROM provider_configs WHERE provider = 'google_drive' AND enabled = 1",
                [],
                |r| r.get(0),
            )
            .map_err(|_| {
                "STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED: Google Drive não está conectado nesta instalação."
                    .to_string()
            })
        })?;
        let sealed_str = sealed.ok_or_else(|| {
            "STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED: Credenciais do Google Drive ausentes."
                .to_string()
        })?;
        providers::google_drive::unseal_provider_credentials_0x13(
            storage_key,
            vault_id,
            "google_drive",
            &sealed_str,
        )
    }

    fn load_asppibra_creds(
        &self,
        storage_key: &[u8; 32],
        vault_id: &str,
    ) -> Result<providers::asppibra_provider::AsppibraSessionCredentials, String> {
        let sealed: Option<String> = self.storage_db.with_writer(|conn| {
            conn.query_row(
                "SELECT config_json_encrypted FROM provider_configs WHERE provider = 'asppibra_managed' AND enabled = 1",
                [],
                |r| r.get(0),
            )
            .map_err(|_| {
                "STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED: Armazenamento Gerenciado ASPPIBRA não está conectado nesta instalação."
                    .to_string()
            })
        })?;
        let sealed_str = sealed.ok_or_else(|| {
            "STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED: Credenciais da sessão ASPPIBRA ausentes."
                .to_string()
        })?;
        providers::asppibra_provider::unseal_asppibra_credentials_0x13(
            storage_key,
            vault_id,
            &sealed_str,
        )
    }

    pub async fn sync_items_to_providers(
        &self,
        vault_session: &VaultSession,
        file_ids: Vec<String>,
        folder_ids: Vec<String>,
        providers_list: Vec<String>,
    ) -> Result<models::SyncItemsResult, String> {
        let effective = if providers_list.is_empty() {
            vec!["google_drive".to_string()]
        } else {
            providers_list
        };
        if effective.iter().any(|p| p == "asppibra_managed")
            && !effective.iter().any(|p| p == "google_drive")
        {
            return self
                .sync_items_to_asppibra(vault_session, file_ids, folder_ids)
                .await;
        }
        if effective.iter().any(|p| p == "google_drive")
            && !effective.iter().any(|p| p == "asppibra_managed")
        {
            return self
                .sync_items_to_google_drive(
                    vault_session,
                    file_ids,
                    folder_ids,
                    vec!["google_drive".to_string()],
                )
                .await;
        }
        if effective.iter().any(|p| p == "google_drive")
            && effective.iter().any(|p| p == "asppibra_managed")
        {
            let gdrive = self
                .sync_items_to_google_drive(
                    vault_session,
                    file_ids.clone(),
                    folder_ids.clone(),
                    vec!["google_drive".to_string()],
                )
                .await?;
            let aspp = self
                .sync_items_to_asppibra(vault_session, file_ids, folder_ids)
                .await?;
            return Ok(models::SyncItemsResult {
                synced_objects_count: gdrive.synced_objects_count.max(aspp.synced_objects_count),
                snapshot_id: aspp.snapshot_id.or(gdrive.snapshot_id),
                snapshot_seq: aspp.snapshot_seq.or(gdrive.snapshot_seq),
                conflict_detected: gdrive.conflict_detected || aspp.conflict_detected,
                conflict_code: aspp.conflict_code.or(gdrive.conflict_code),
            });
        }
        Err(
            "STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED: Apenas 'google_drive' e 'asppibra_managed' estão habilitados na Fase 4."
                .to_string(),
        )
    }

    pub async fn sync_items_to_asppibra(
        &self,
        vault_session: &VaultSession,
        file_ids: Vec<String>,
        folder_ids: Vec<String>,
    ) -> Result<models::SyncItemsResult, String> {
        let lease = self.session.acquire_key_lease(vault_session)?;
        let storage_key = zeroize::Zeroizing::new(*lease.storage_key());
        let vault_id = lease.vault_id().to_string();
        let writer_device_id = lease.writer_device_id().to_string();
        self.session.touch_activity();
        drop(lease);

        let hdr = self
            .vault_db
            .get_storage_vault_header()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
            .ok_or_else(|| {
                "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string()
            })?;
        let env_json = hdr.smk_recovery_envelope.ok_or_else(|| {
            "STORAGE_ERR_RECOVERY_NOT_CONFIGURED: Confirme a Storage Recovery Key antes de sincronizar."
                .to_string()
        })?;
        let recovery_env: recovery::SmkRecoveryEnvelope = serde_json::from_str(&env_json)
            .map_err(|_| "STORAGE_ERR_CRYPTO: smk_recovery_envelope inválido.".to_string())?;

        let creds = self.load_asppibra_creds(&storage_key, &vault_id)?;
        let api_url = providers::asppibra_provider::resolve_asppibra_api_base_url_from_env()?;
        let aspp = providers::asppibra_provider::AsppibraManagedProvider::new_production(api_url)?;

        let remote_files = aspp
            .list_remote_objects(&creds.session_token, None)
            .await
            .inspect_err(|e| {
                if e.starts_with("TOKEN_REVOKED") {
                    self.event_sink
                        .emit_provider_alert(StorageProviderAlertEvent {
                            provider: "asppibra_managed".to_string(),
                            code: "TOKEN_REVOKED".to_string(),
                            message: "Sessão ASPPIBRA expirada ou revogada.".to_string(),
                        });
                }
            })?;
        let mut remote_headers = Vec::new();
        let mut remote_min_manifests = Vec::new();
        for (rf, _) in &remote_files {
            if catalog_sync::is_snapshot_filename(&rf.name) {
                let raw = aspp
                    .download_object_bytes(
                        &creds.session_token,
                        &rf.remote_ref,
                        catalog_sync::DVSS_MAX_COMPRESSED_BYTES + 64 * 1024 + 16,
                    )
                    .await?;
                let (h, p) = catalog_sync::decode_dvss_v1(&storage_key, &raw)?;
                remote_min_manifests.push(p.min_local_manifest_seq);
                remote_headers.push(h);
            }
        }
        let (local_synced_id, local_synced_seq): (Option<String>, u64) = self.storage_db.with_writer(|conn| {
            let row = conn
                .query_row(
                    "SELECT last_synced_snapshot_id, last_synced_snapshot_seq FROM provider_configs WHERE provider = 'asppibra_managed'",
                    [],
                    |r| Ok((r.get::<_, Option<String>>(0)?, u64::try_from(r.get::<_, i64>(1)?).unwrap_or(0))),
                )
                .unwrap_or((None, 0));
            Ok(row)
        })?;
        match catalog_sync::detect_single_writer_conflict(
            &writer_device_id,
            hdr.writer_lease_epoch,
            local_synced_seq,
            local_synced_id.as_deref(),
            hdr.last_manifest_seq,
            &remote_headers,
            &remote_min_manifests,
        ) {
            catalog_sync::ConflictDetectionOutcome::Clean => {}
            catalog_sync::ConflictDetectionOutcome::Conflict { reason_code, .. } => {
                let _ = self.storage_db.with_writer(|conn| {
                    catalog_sync::suspend_remote_deletions_for_provider(conn, "asppibra_managed")
                });
                self.event_sink.emit_provider_alert(StorageProviderAlertEvent {
                    provider: "asppibra_managed".to_string(),
                    code: reason_code.to_string(),
                    message: "Conflito Single-Writer detectado; exclusões remotas suspensas até reconciliação."
                        .to_string(),
                });
                return Ok(models::SyncItemsResult {
                    synced_objects_count: 0,
                    snapshot_id: None,
                    snapshot_seq: None,
                    conflict_detected: true,
                    conflict_code: Some(reason_code.to_string()),
                });
            }
            catalog_sync::ConflictDetectionOutcome::RollbackDetected { .. } => {
                let _ = self.storage_db.with_writer(|conn| {
                    catalog_sync::suspend_remote_deletions_for_provider(conn, "asppibra_managed")
                });
                self.session.set_rollback_detected(true);
                return Err("LOCAL_STATE_ROLLBACK_DETECTED: Snapshot remoto indica manifesto local mais recente.".to_string());
            }
            catalog_sync::ConflictDetectionOutcome::ReplayDetected { .. } => {
                return Err("STALE_REMOTE: Snapshot remoto mais antigo que o último sincronizado localmente.".to_string());
            }
        }

        let candidates: Vec<(String, String, String)> = self.storage_db.with_writer(|conn| {
            let mut list = Vec::new();
            let mut seen = std::collections::HashSet::new();
            let mut collect_obj = |fid: &str| {
                if let Ok(Some(row)) = rusqlite::OptionalExtension::optional(conn.query_row(
                    "SELECT co.object_id, co.blob_rel_path, co.ciphertext_sha256
                     FROM file_versions fv
                     JOIN content_objects co ON co.object_id = fv.object_id
                     WHERE fv.file_id = ?1 AND co.protection_state = 'ENCRYPTED' AND co.local_state = 'VERIFIED'
                     ORDER BY fv.version_number DESC LIMIT 1",
                    params![fid],
                    |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)),
                )) && seen.insert(row.0.clone())
                {
                    list.push(row);
                }
            };
            for fid in &file_ids {
                collect_obj(fid);
            }
            let _ = &folder_ids;
            if file_ids.is_empty() {
                let mut st = conn
                    .prepare(
                        "SELECT object_id, blob_rel_path, ciphertext_sha256
                         FROM content_objects
                         WHERE protection_state = 'ENCRYPTED' AND local_state = 'VERIFIED'",
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                for r in st
                    .query_map([], |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                        ))
                    })
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
                {
                    let row = r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                    if seen.insert(row.0.clone()) {
                        list.push(row);
                    }
                }
            }
            Ok(list)
        })?;

        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let mut synced_count = 0usize;
        for (obj_id, rel_path, ct_sha) in candidates {
            let blob_path = self.storage_db.store_dir().join(&rel_path);
            let blob_bytes = std::fs::read(&blob_path)
                .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler .devosenc '{obj_id}': {e}"))?;
            let remote_name = format!("blob-{obj_id}.devosenc");
            let (remote_ref, cid_opt) = aspp
                .upload_immutable_object(&creds.session_token, &remote_name, blob_bytes)
                .await?;
            let canonical_cid = cid_opt
                .and_then(|raw| crate::commands::ipfs_commands::canonicalize_cid_v1(&raw).ok());
            self.storage_db.with_writer(|conn| {
                conn.execute(
                    "INSERT INTO sync_replicas (
                        object_id, provider, remote_ref, cid_canonical_v1, replica_state,
                        verified_ciphertext_sha256, last_verified_utc, last_error
                     ) VALUES (?1, 'asppibra_managed', ?2, ?3, 'SYNCED', ?4, ?5, NULL)
                     ON CONFLICT(object_id, provider) DO UPDATE SET
                        remote_ref = excluded.remote_ref,
                        cid_canonical_v1 = COALESCE(excluded.cid_canonical_v1, sync_replicas.cid_canonical_v1),
                        replica_state = 'SYNCED',
                        verified_ciphertext_sha256 = excluded.verified_ciphertext_sha256,
                        last_verified_utc = excluded.last_verified_utc,
                        last_error = NULL",
                    params![&obj_id, &remote_ref, &canonical_cid, &ct_sha, &now_utc],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                Ok(())
            })?;
            synced_count += 1;
        }

        let next_seq = remote_headers
            .iter()
            .map(|h| h.snapshot_seq)
            .max()
            .unwrap_or(0)
            .max(local_synced_seq)
            .saturating_add(1);
        let snap_id = uuid::Uuid::new_v4().to_string();
        let payload = self.storage_db.with_writer(|conn| {
            catalog_sync::export_portable_payload_from_conn(conn, hdr.last_manifest_seq)
        })?;
        let (dvss_hdr, wire) = catalog_sync::encode_dvss_v1(
            &storage_key,
            &vault_id,
            &snap_id,
            local_synced_id,
            next_seq,
            &writer_device_id,
            hdr.writer_lease_epoch,
            recovery_env,
            &payload,
        )?;
        let snap_filename = catalog_sync::format_snapshot_filename(next_seq, &snap_id);
        let (snap_ref, snap_cid_opt) = aspp
            .upload_immutable_object(&creds.session_token, &snap_filename, wire)
            .await?;
        let snap_canonical_cid = snap_cid_opt
            .and_then(|raw| crate::commands::ipfs_commands::canonicalize_cid_v1(&raw).ok());

        self.storage_db.with_writer(|conn| {
            conn.execute(
                "INSERT INTO remote_snapshots (
                    snapshot_id, parent_snapshot_id, snapshot_seq, writer_device_id,
                    writer_lease_epoch, provider, remote_ref, cid_canonical_v1,
                    retention_state, created_utc
                 ) VALUES (?1, ?2, ?3, ?4, ?5, 'asppibra_managed', ?6, ?7, 'ACTIVE', ?8)",
                params![
                    &dvss_hdr.snapshot_id,
                    &dvss_hdr.parent_snapshot_id,
                    i64::try_from(dvss_hdr.snapshot_seq).unwrap_or(1),
                    &dvss_hdr.writer_device_id,
                    i64::try_from(dvss_hdr.writer_lease_epoch).unwrap_or(1),
                    &snap_ref,
                    &snap_canonical_cid,
                    &dvss_hdr.created_utc,
                ],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            conn.execute(
                "UPDATE provider_configs
                 SET last_synced_snapshot_id = ?1,
                     last_synced_snapshot_seq = ?2,
                     remote_deletions_suspended = 0
                 WHERE provider = 'asppibra_managed'",
                params![
                    &dvss_hdr.snapshot_id,
                    i64::try_from(dvss_hdr.snapshot_seq).unwrap_or(0),
                ],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            Ok(())
        })?;

        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "sync".to_string(),
            });

        Ok(models::SyncItemsResult {
            synced_objects_count: synced_count,
            snapshot_id: Some(dvss_hdr.snapshot_id),
            snapshot_seq: Some(dvss_hdr.snapshot_seq),
            conflict_detected: false,
            conflict_code: None,
        })
    }

    pub async fn sync_items_to_google_drive(
        &self,
        vault_session: &VaultSession,
        file_ids: Vec<String>,
        folder_ids: Vec<String>,
        providers_list: Vec<String>,
    ) -> Result<models::SyncItemsResult, String> {
        if !providers_list.is_empty() && !providers_list.iter().any(|p| p == "google_drive") {
            return Err(
                "STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED: Apenas 'google_drive' está habilitado na Fase 3."
                    .to_string(),
            );
        }
        let lease = self.session.acquire_key_lease(vault_session)?;
        let storage_key = zeroize::Zeroizing::new(*lease.storage_key());
        let vault_id = lease.vault_id().to_string();
        let writer_device_id = lease.writer_device_id().to_string();
        self.session.touch_activity();
        drop(lease);

        let hdr = self
            .vault_db
            .get_storage_vault_header()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
            .ok_or_else(|| {
                "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string()
            })?;
        let env_json = hdr.smk_recovery_envelope.ok_or_else(|| {
            "STORAGE_ERR_RECOVERY_NOT_CONFIGURED: Confirme a Storage Recovery Key antes de sincronizar."
                .to_string()
        })?;
        let recovery_env: recovery::SmkRecoveryEnvelope = serde_json::from_str(&env_json)
            .map_err(|_| "STORAGE_ERR_CRYPTO: smk_recovery_envelope inválido.".to_string())?;

        let mut creds = self.load_google_drive_creds(&storage_key, &vault_id)?;
        let client_id = providers::google_drive::resolve_google_drive_client_id_from_env()?;
        let drive = providers::google_drive::GoogleDriveProvider::new_production(client_id)?;
        let folder_id = match creds.app_folder_id {
            Some(ref id) => id.clone(),
            None => {
                let id = drive.ensure_app_folder(&creds.access_token).await?;
                creds.app_folder_id = Some(id.clone());
                id
            }
        };

        // 1. Pré-checagem Single-Writer listando snapshots existentes no Drive
        let remote_files = drive
            .list_folder_files(&creds.access_token, &folder_id)
            .await
            .inspect_err(|e| {
                if e.starts_with("TOKEN_REVOKED") {
                    self.event_sink
                        .emit_provider_alert(StorageProviderAlertEvent {
                            provider: "google_drive".to_string(),
                            code: "TOKEN_REVOKED".to_string(),
                            message: "Sessão Google Drive expirada ou revogada.".to_string(),
                        });
                }
            })?;
        let mut remote_headers = Vec::new();
        let mut remote_min_manifests = Vec::new();
        for rf in &remote_files {
            if catalog_sync::is_snapshot_filename(&rf.name) {
                let raw = drive
                    .download_file_bytes(
                        &creds.access_token,
                        &rf.remote_ref,
                        catalog_sync::DVSS_MAX_COMPRESSED_BYTES + 64 * 1024 + 16,
                    )
                    .await?;
                let (h, p) = catalog_sync::decode_dvss_v1(&storage_key, &raw)?;
                remote_min_manifests.push(p.min_local_manifest_seq);
                remote_headers.push(h);
            }
        }
        let (local_synced_id, local_synced_seq): (Option<String>, u64) = self.storage_db.with_writer(|conn| {
            let row = conn
                .query_row(
                    "SELECT last_synced_snapshot_id, last_synced_snapshot_seq FROM provider_configs WHERE provider = 'google_drive'",
                    [],
                    |r| Ok((r.get::<_, Option<String>>(0)?, u64::try_from(r.get::<_, i64>(1)?).unwrap_or(0))),
                )
                .unwrap_or((None, 0));
            Ok(row)
        })?;
        match catalog_sync::detect_single_writer_conflict(
            &writer_device_id,
            hdr.writer_lease_epoch,
            local_synced_seq,
            local_synced_id.as_deref(),
            hdr.last_manifest_seq,
            &remote_headers,
            &remote_min_manifests,
        ) {
            catalog_sync::ConflictDetectionOutcome::Clean => {}
            catalog_sync::ConflictDetectionOutcome::Conflict { reason_code, .. } => {
                let _ = self.storage_db.with_writer(|conn| {
                    catalog_sync::suspend_remote_deletions_for_provider(conn, "google_drive")
                });
                self.event_sink.emit_provider_alert(StorageProviderAlertEvent {
                    provider: "google_drive".to_string(),
                    code: reason_code.to_string(),
                    message: "Conflito Single-Writer detectado; exclusões remotas suspensas até reconciliação."
                        .to_string(),
                });
                return Ok(models::SyncItemsResult {
                    synced_objects_count: 0,
                    snapshot_id: None,
                    snapshot_seq: None,
                    conflict_detected: true,
                    conflict_code: Some(reason_code.to_string()),
                });
            }
            catalog_sync::ConflictDetectionOutcome::RollbackDetected { .. } => {
                let _ = self.storage_db.with_writer(|conn| {
                    catalog_sync::suspend_remote_deletions_for_provider(conn, "google_drive")
                });
                self.session.set_rollback_detected(true);
                return Err("LOCAL_STATE_ROLLBACK_DETECTED: Snapshot remoto indica manifesto local mais recente.".to_string());
            }
            catalog_sync::ConflictDetectionOutcome::ReplayDetected { .. } => {
                return Err("STALE_REMOTE: Snapshot remoto mais antigo que o último sincronizado localmente.".to_string());
            }
        }

        // 2. Coleta objetos ENCRYPTED elegíveis e envia blobs `.devosenc`
        let candidates: Vec<(String, String, String)> = self.storage_db.with_writer(|conn| {
            let mut list = Vec::new();
            let mut seen = std::collections::HashSet::new();
            let mut collect_obj = |fid: &str| {
                if let Ok(Some(row)) = rusqlite::OptionalExtension::optional(conn.query_row(
                    "SELECT co.object_id, co.blob_rel_path, co.ciphertext_sha256
                     FROM file_versions fv
                     JOIN content_objects co ON co.object_id = fv.object_id
                     WHERE fv.file_id = ?1 AND co.protection_state = 'ENCRYPTED' AND co.local_state = 'VERIFIED'
                     ORDER BY fv.version_number DESC LIMIT 1",
                    params![fid],
                    |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)),
                )) && seen.insert(row.0.clone())
                {
                    list.push(row);
                }
            };
            for fid in &file_ids {
                collect_obj(fid);
            }
            let _ = &folder_ids;
            if file_ids.is_empty() {
                let mut st = conn
                    .prepare(
                        "SELECT object_id, blob_rel_path, ciphertext_sha256
                         FROM content_objects
                         WHERE protection_state = 'ENCRYPTED' AND local_state = 'VERIFIED'",
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                for r in st
                    .query_map([], |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                        ))
                    })
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
                {
                    let row = r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                    if seen.insert(row.0.clone()) {
                        list.push(row);
                    }
                }
            }
            Ok(list)
        })?;

        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let mut synced_count = 0usize;
        for (obj_id, rel_path, ct_sha) in candidates {
            let blob_path = self.storage_db.store_dir().join(&rel_path);
            let blob_bytes = std::fs::read(&blob_path)
                .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler .devosenc '{obj_id}': {e}"))?;
            let remote_name = format!("blob-{obj_id}.devosenc");
            let remote_ref = drive
                .upload_immutable_file(&creds.access_token, &folder_id, &remote_name, blob_bytes)
                .await?;
            self.storage_db.with_writer(|conn| {
                conn.execute(
                    "INSERT INTO sync_replicas (
                        object_id, provider, remote_ref, cid_canonical_v1, replica_state,
                        verified_ciphertext_sha256, last_verified_utc, last_error
                     ) VALUES (?1, 'google_drive', ?2, NULL, 'SYNCED', ?3, ?4, NULL)
                     ON CONFLICT(object_id, provider) DO UPDATE SET
                        remote_ref = excluded.remote_ref,
                        replica_state = 'SYNCED',
                        verified_ciphertext_sha256 = excluded.verified_ciphertext_sha256,
                        last_verified_utc = excluded.last_verified_utc,
                        last_error = NULL",
                    params![&obj_id, &remote_ref, &ct_sha, &now_utc],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                Ok(())
            })?;
            synced_count += 1;
        }

        // 3. Publica novo Snapshot `.dvss` v1 imutável (append-only)
        let next_seq = remote_headers
            .iter()
            .map(|h| h.snapshot_seq)
            .max()
            .unwrap_or(0)
            .max(local_synced_seq)
            .saturating_add(1);
        let snap_id = uuid::Uuid::new_v4().to_string();
        let payload = self.storage_db.with_writer(|conn| {
            catalog_sync::export_portable_payload_from_conn(conn, hdr.last_manifest_seq)
        })?;
        let (dvss_hdr, wire) = catalog_sync::encode_dvss_v1(
            &storage_key,
            &vault_id,
            &snap_id,
            local_synced_id,
            next_seq,
            &writer_device_id,
            hdr.writer_lease_epoch,
            recovery_env,
            &payload,
        )?;
        let snap_filename = catalog_sync::format_snapshot_filename(next_seq, &snap_id);
        let snap_ref = drive
            .upload_immutable_file(&creds.access_token, &folder_id, &snap_filename, wire)
            .await?;

        self.storage_db.with_writer(|conn| {
            conn.execute(
                "INSERT INTO remote_snapshots (
                    snapshot_id, parent_snapshot_id, snapshot_seq, writer_device_id,
                    writer_lease_epoch, provider, remote_ref, cid_canonical_v1,
                    retention_state, created_utc
                 ) VALUES (?1, ?2, ?3, ?4, ?5, 'google_drive', ?6, NULL, 'ACTIVE', ?7)",
                params![
                    &dvss_hdr.snapshot_id,
                    &dvss_hdr.parent_snapshot_id,
                    i64::try_from(dvss_hdr.snapshot_seq).unwrap_or(1),
                    &dvss_hdr.writer_device_id,
                    i64::try_from(dvss_hdr.writer_lease_epoch).unwrap_or(1),
                    &snap_ref,
                    &dvss_hdr.created_utc,
                ],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            conn.execute(
                "UPDATE provider_configs
                 SET last_synced_snapshot_id = ?1,
                     last_synced_snapshot_seq = ?2,
                     remote_deletions_suspended = 0
                 WHERE provider = 'google_drive'",
                params![
                    &dvss_hdr.snapshot_id,
                    i64::try_from(dvss_hdr.snapshot_seq).unwrap_or(0),
                ],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            Ok(())
        })?;

        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "sync".to_string(),
            });

        Ok(models::SyncItemsResult {
            synced_objects_count: synced_count,
            snapshot_id: Some(dvss_hdr.snapshot_id),
            snapshot_seq: Some(dvss_hdr.snapshot_seq),
            conflict_detected: false,
            conflict_code: None,
        })
    }

    pub async fn resolve_conflict(
        &self,
        vault_session: &VaultSession,
        provider: &str,
        resolution: &str,
    ) -> Result<models::ResolveConflictResult, String> {
        if provider != "google_drive" && provider != "asppibra_managed" {
            return Err(
                "STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED: Apenas 'google_drive' e 'asppibra_managed' estão habilitados na Fase 4."
                    .to_string(),
            );
        }
        let lease = self.session.acquire_key_lease(vault_session)?;
        let storage_key = zeroize::Zeroizing::new(*lease.storage_key());
        let db_key = zeroize::Zeroizing::new(*lease.storage_db_key());
        let manifest_key = zeroize::Zeroizing::new(*lease.storage_manifest_key());
        let vault_id = lease.vault_id().to_string();
        let writer_device_id = lease.writer_device_id().to_string();
        self.session.touch_activity();
        drop(lease);

        let mut hdr = self
            .vault_db
            .get_storage_vault_header()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
            .ok_or_else(|| {
                "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string()
            })?;

        if provider == "asppibra_managed" {
            let creds = self.load_asppibra_creds(&storage_key, &vault_id)?;
            let api_url = providers::asppibra_provider::resolve_asppibra_api_base_url_from_env()?;
            let aspp =
                providers::asppibra_provider::AsppibraManagedProvider::new_production(api_url)?;
            let listed = aspp.list_remote_objects(&creds.session_token, None).await?;
            let mut decoded = Vec::new();
            for (rf, _) in listed {
                if catalog_sync::is_snapshot_filename(&rf.name) {
                    let raw = aspp
                        .download_object_bytes(
                            &creds.session_token,
                            &rf.remote_ref,
                            catalog_sync::DVSS_MAX_COMPRESSED_BYTES + 64 * 1024 + 16,
                        )
                        .await?;
                    let (sh, sp) = catalog_sync::decode_dvss_v1(&storage_key, &raw)?;
                    decoded.push((rf.remote_ref, sh, sp));
                }
            }
            let (top_ref, top_hdr, top_payload) = decoded
                .into_iter()
                .max_by_key(|(_, h, _)| (h.writer_lease_epoch, h.snapshot_seq))
                .ok_or_else(|| {
                    "STORAGE_ERR_NOT_FOUND: Nenhum snapshot remoto encontrado.".to_string()
                })?;

            return match resolution {
                "adopt_remote" => {
                    let backup_rec = local_backup::create_authenticated_catalog_backup(
                        &self.vault_db,
                        &self.storage_db,
                        &db_key,
                        &manifest_key,
                        &vault_id,
                        local_backup::CatalogBackupKind::PreAdopt,
                        Some(top_hdr.snapshot_id.clone()),
                        self.anchor.as_ref(),
                    )?;
                    let _ = catalog_sync::apply_portable_payload_in_db(
                        &self.storage_db,
                        &top_hdr,
                        &top_payload,
                        "asppibra_managed",
                        &top_ref,
                        true,
                    )?;
                    hdr.writer_lease_epoch = top_hdr.writer_lease_epoch;
                    hdr.updated_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
                    let _ = self.vault_db.upsert_storage_vault_header(&hdr);
                    self.event_sink
                        .emit_catalog_updated(StorageCatalogUpdatedEvent {
                            reason: "conflict".to_string(),
                        });
                    Ok(models::ResolveConflictResult {
                        resolved: true,
                        resolution: "adopt_remote".to_string(),
                        backup_id: Some(backup_rec.backup_id),
                        snapshot_id: Some(top_hdr.snapshot_id),
                    })
                }
                "publish_local" => {
                    let env_json = hdr.smk_recovery_envelope.clone().ok_or_else(|| {
                        "STORAGE_ERR_RECOVERY_NOT_CONFIGURED: Recovery Key obrigatória.".to_string()
                    })?;
                    let rec_env: recovery::SmkRecoveryEnvelope = serde_json::from_str(&env_json)
                        .map_err(|_| {
                            "STORAGE_ERR_CRYPTO: smk_recovery_envelope inválido.".to_string()
                        })?;
                    let new_epoch = hdr
                        .writer_lease_epoch
                        .max(top_hdr.writer_lease_epoch)
                        .saturating_add(1);
                    let new_seq = top_hdr.snapshot_seq.saturating_add(1);
                    let new_snap_id = uuid::Uuid::new_v4().to_string();
                    let payload = self.storage_db.with_writer(|conn| {
                        catalog_sync::export_portable_payload_from_conn(conn, hdr.last_manifest_seq)
                    })?;
                    let (dvss_hdr, wire) = catalog_sync::encode_dvss_v1(
                        &storage_key,
                        &vault_id,
                        &new_snap_id,
                        Some(top_hdr.snapshot_id),
                        new_seq,
                        &writer_device_id,
                        new_epoch,
                        rec_env,
                        &payload,
                    )?;
                    let snap_name = catalog_sync::format_snapshot_filename(new_seq, &new_snap_id);
                    let (snap_ref, snap_cid_opt) = aspp
                        .upload_immutable_object(&creds.session_token, &snap_name, wire)
                        .await?;
                    let snap_canonical_cid = snap_cid_opt.and_then(|raw| {
                        crate::commands::ipfs_commands::canonicalize_cid_v1(&raw).ok()
                    });
                    hdr.writer_lease_epoch = new_epoch;
                    hdr.updated_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
                    let _ = self.vault_db.upsert_storage_vault_header(&hdr);
                    self.storage_db.with_writer(|conn| {
                        conn.execute(
                            "INSERT INTO remote_snapshots (
                                snapshot_id, parent_snapshot_id, snapshot_seq, writer_device_id,
                                writer_lease_epoch, provider, remote_ref, cid_canonical_v1,
                                retention_state, created_utc
                             ) VALUES (?1, ?2, ?3, ?4, ?5, 'asppibra_managed', ?6, ?7, 'ACTIVE', ?8)",
                            params![
                                &dvss_hdr.snapshot_id,
                                &dvss_hdr.parent_snapshot_id,
                                i64::try_from(new_seq).unwrap_or(1),
                                &writer_device_id,
                                i64::try_from(new_epoch).unwrap_or(1),
                                &snap_ref,
                                &snap_canonical_cid,
                                &dvss_hdr.created_utc,
                            ],
                        )
                        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                        conn.execute(
                            "UPDATE provider_configs
                             SET last_synced_snapshot_id = ?1,
                                 last_synced_snapshot_seq = ?2,
                                 remote_deletions_suspended = 0
                             WHERE provider = 'asppibra_managed'",
                            params![&dvss_hdr.snapshot_id, i64::try_from(new_seq).unwrap_or(1)],
                        )
                        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                        Ok(())
                    })?;
                    self.event_sink
                        .emit_catalog_updated(StorageCatalogUpdatedEvent {
                            reason: "conflict".to_string(),
                        });
                    Ok(models::ResolveConflictResult {
                        resolved: true,
                        resolution: "publish_local".to_string(),
                        backup_id: None,
                        snapshot_id: Some(dvss_hdr.snapshot_id),
                    })
                }
                other => Err(format!(
                    "STORAGE_ERR_VALIDATION: Resolução de conflito inválida ('{other}'). Use 'adopt_remote' ou 'publish_local'."
                )),
            };
        }

        let creds = self.load_google_drive_creds(&storage_key, &vault_id)?;
        let client_id = providers::google_drive::resolve_google_drive_client_id_from_env()?;
        let drive = providers::google_drive::GoogleDriveProvider::new_production(client_id)?;
        let folder_id = creds.app_folder_id.clone().ok_or_else(|| {
            "STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED: Pasta do app ausente.".to_string()
        })?;
        let listed = drive
            .list_folder_files(&creds.access_token, &folder_id)
            .await?;
        let mut decoded = Vec::new();
        for rf in listed {
            if catalog_sync::is_snapshot_filename(&rf.name) {
                let raw = drive
                    .download_file_bytes(
                        &creds.access_token,
                        &rf.remote_ref,
                        catalog_sync::DVSS_MAX_COMPRESSED_BYTES + 64 * 1024 + 16,
                    )
                    .await?;
                let (sh, sp) = catalog_sync::decode_dvss_v1(&storage_key, &raw)?;
                decoded.push((rf.remote_ref, sh, sp));
            }
        }
        let (top_ref, top_hdr, top_payload) = decoded
            .into_iter()
            .max_by_key(|(_, h, _)| (h.writer_lease_epoch, h.snapshot_seq))
            .ok_or_else(|| {
                "STORAGE_ERR_NOT_FOUND: Nenhum snapshot remoto encontrado.".to_string()
            })?;

        match resolution {
            "adopt_remote" => {
                // Backup obrigatório `pre_adopt` (retido 30 dias)
                let backup_rec = local_backup::create_authenticated_catalog_backup(
                    &self.vault_db,
                    &self.storage_db,
                    &db_key,
                    &manifest_key,
                    &vault_id,
                    local_backup::CatalogBackupKind::PreAdopt,
                    Some(top_hdr.snapshot_id.clone()),
                    self.anchor.as_ref(),
                )?;
                let _ = catalog_sync::apply_portable_payload_in_db(
                    &self.storage_db,
                    &top_hdr,
                    &top_payload,
                    "google_drive",
                    &top_ref,
                    true,
                )?;
                hdr.writer_lease_epoch = top_hdr.writer_lease_epoch;
                hdr.updated_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
                let _ = self.vault_db.upsert_storage_vault_header(&hdr);
                self.event_sink
                    .emit_catalog_updated(StorageCatalogUpdatedEvent {
                        reason: "conflict".to_string(),
                    });
                Ok(models::ResolveConflictResult {
                    resolved: true,
                    resolution: "adopt_remote".to_string(),
                    backup_id: Some(backup_rec.backup_id),
                    snapshot_id: Some(top_hdr.snapshot_id),
                })
            }
            "publish_local" => {
                let env_json = hdr.smk_recovery_envelope.clone().ok_or_else(|| {
                    "STORAGE_ERR_RECOVERY_NOT_CONFIGURED: Recovery Key obrigatória.".to_string()
                })?;
                let rec_env: recovery::SmkRecoveryEnvelope = serde_json::from_str(&env_json)
                    .map_err(|_| {
                        "STORAGE_ERR_CRYPTO: smk_recovery_envelope inválido.".to_string()
                    })?;
                let new_epoch = hdr
                    .writer_lease_epoch
                    .max(top_hdr.writer_lease_epoch)
                    .saturating_add(1);
                let new_seq = top_hdr.snapshot_seq.saturating_add(1);
                let new_snap_id = uuid::Uuid::new_v4().to_string();
                let payload = self.storage_db.with_writer(|conn| {
                    catalog_sync::export_portable_payload_from_conn(conn, hdr.last_manifest_seq)
                })?;
                let (dvss_hdr, wire) = catalog_sync::encode_dvss_v1(
                    &storage_key,
                    &vault_id,
                    &new_snap_id,
                    Some(top_hdr.snapshot_id),
                    new_seq,
                    &writer_device_id,
                    new_epoch,
                    rec_env,
                    &payload,
                )?;
                let snap_name = catalog_sync::format_snapshot_filename(new_seq, &new_snap_id);
                let snap_ref = drive
                    .upload_immutable_file(&creds.access_token, &folder_id, &snap_name, wire)
                    .await?;
                hdr.writer_lease_epoch = new_epoch;
                hdr.updated_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
                let _ = self.vault_db.upsert_storage_vault_header(&hdr);
                self.storage_db.with_writer(|conn| {
                    conn.execute(
                        "INSERT INTO remote_snapshots (
                            snapshot_id, parent_snapshot_id, snapshot_seq, writer_device_id,
                            writer_lease_epoch, provider, remote_ref, cid_canonical_v1,
                            retention_state, created_utc
                         ) VALUES (?1, ?2, ?3, ?4, ?5, 'google_drive', ?6, NULL, 'ACTIVE', ?7)",
                        params![
                            &dvss_hdr.snapshot_id,
                            &dvss_hdr.parent_snapshot_id,
                            i64::try_from(new_seq).unwrap_or(1),
                            &writer_device_id,
                            i64::try_from(new_epoch).unwrap_or(1),
                            &snap_ref,
                            &dvss_hdr.created_utc,
                        ],
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                    conn.execute(
                        "UPDATE provider_configs
                         SET last_synced_snapshot_id = ?1,
                             last_synced_snapshot_seq = ?2,
                             remote_deletions_suspended = 0
                         WHERE provider = 'google_drive'",
                        params![&dvss_hdr.snapshot_id, i64::try_from(new_seq).unwrap_or(1)],
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                    Ok(())
                })?;
                self.event_sink
                    .emit_catalog_updated(StorageCatalogUpdatedEvent {
                        reason: "conflict".to_string(),
                    });
                Ok(models::ResolveConflictResult {
                    resolved: true,
                    resolution: "publish_local".to_string(),
                    backup_id: None,
                    snapshot_id: Some(dvss_hdr.snapshot_id),
                })
            }
            other => Err(format!(
                "STORAGE_ERR_VALIDATION: Resolução de conflito inválida ('{other}'). Use 'adopt_remote' ou 'publish_local'."
            )),
        }
    }

    pub fn expire_retained_snapshots(
        &self,
        vault_session: &VaultSession,
        provider: &str,
        keep_latest_only: bool,
    ) -> Result<models::ExpireRetainedSnapshotsResult, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let (expired, queued) = self.storage_db.with_writer(|conn| {
            catalog_sync::expire_retained_snapshots_in_conn(conn, provider, keep_latest_only)
        })?;
        Ok(models::ExpireRetainedSnapshotsResult {
            expired_snapshots_count: expired,
            queued_deletions_count: queued,
        })
    }

    pub async fn remove_original_source(
        &self,
        vault_session: &VaultSession,
        file_id: String,
        confirmed_cloud_propagation: bool,
    ) -> Result<models::RemoveOriginalSourceResponse, String> {
        let lease = self.session.acquire_key_lease(vault_session)?;
        let writer_dev = lease.writer_device_id().to_string();
        self.session.touch_activity();
        drop(lease);

        let recovery_confirmed = self
            .vault_db
            .get_storage_vault_header()
            .ok()
            .flatten()
            .map(|h| h.recovery_confirmed)
            .unwrap_or(false);
        let storage_db = Arc::clone(&self.storage_db);
        let outcome = tokio::task::spawn_blocking(move || {
            original_source::remove_original_source_blocking(
                &storage_db,
                &writer_dev,
                recovery_confirmed,
                &file_id,
                confirmed_cloud_propagation,
            )
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))??;

        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "rename".to_string(),
            });
        Ok(models::RemoveOriginalSourceResponse {
            removed: outcome.removed,
            warning: outcome.warning,
        })
    }

    pub async fn relink_original_source_with_dialog(
        &self,
        vault_session: &VaultSession,
        dialog: &dyn DialogPort,
        file_id: String,
    ) -> Result<models::RelinkOriginalSourceResponse, String> {
        let lease = self.session.acquire_key_lease(vault_session)?;
        let writer_dev = lease.writer_device_id().to_string();
        self.session.touch_activity();
        drop(lease);

        let Some(chosen) = dialog
            .pick_open_file("Selecionar Arquivo Original para Re-vínculo", &[])
            .await?
        else {
            return Ok(models::RelinkOriginalSourceResponse {
                cancelled: true,
                linked: false,
            });
        };
        let storage_db = Arc::clone(&self.storage_db);
        let linked = tokio::task::spawn_blocking(move || {
            original_source::relink_original_source_blocking(
                &storage_db,
                &writer_dev,
                &file_id,
                &chosen,
            )
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))??;
        Ok(models::RelinkOriginalSourceResponse {
            cancelled: false,
            linked,
        })
    }

    pub async fn restore_begin_google_drive(
        &self,
        consent_accepted: bool,
    ) -> Result<models::RestoreBeginResponse, String> {
        let client_id = providers::google_drive::resolve_google_drive_client_id_from_env()?;
        let provider = providers::google_drive::GoogleDriveProvider::new_production(client_id)?;
        let creds = provider
            .run_interactive_oauth_flow(consent_accepted, Duration::from_secs(180))
            .await?;
        let snapshots =
            restore_session::fetch_google_drive_snapshots_for_restore(&provider, &creds).await?;
        let (session_id, account_hint) = self.remote_restore_store.create_session(
            "google_drive".to_string(),
            creds,
            snapshots,
        )?;
        Ok(models::RestoreBeginResponse {
            session_id,
            account_hint,
        })
    }

    pub fn restore_inspect_remote_snapshot(
        &self,
        session_id: &str,
    ) -> Result<RemoteRestoreInspectionResult, String> {
        self.remote_restore_store
            .inspect_session(session_id, &self.vault_db)
    }

    pub async fn restore_execute_from_session(
        &self,
        vault_session: &VaultSession,
        session_id: String,
        recovery_words: zeroize::Zeroizing<Vec<zeroize::Zeroizing<String>>>,
        policy: RestoreTargetPolicy,
        selected_snapshot_id: Option<String>,
    ) -> Result<RemoteRestoreExecuteResult, String> {
        let active_dek = match policy {
            RestoreTargetPolicy::ReplaceStorageOnly => {
                let dek = vault_session
                    .with_dek(|d| Ok(zeroize::Zeroizing::new(*d)))
                    .map_err(|_| {
                        "STORAGE_ERR_VAULT_LOCKED: Desbloqueie o cofre ativo para executar 'replace_storage_only'."
                            .to_string()
                    })?;
                Some(dek)
            }
            RestoreTargetPolicy::Clean { .. } => None,
        };
        let store = self.remote_restore_store.clone();
        let vault_db = Arc::clone(&self.vault_db);
        let storage_db = Arc::clone(&self.storage_db);
        tokio::task::spawn_blocking(move || {
            store.execute_restore(
                &session_id,
                &vault_db,
                &storage_db,
                active_dek.as_deref(),
                &recovery_words,
                &policy,
                selected_snapshot_id.as_deref(),
            )
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?
    }

    pub fn restore_cancel_session(&self, session_id: &str) -> models::RestoreCancelResponse {
        let _ = self.remote_restore_store.cancel_session(session_id);
        models::RestoreCancelResponse { cleared: true }
    }

    // ------------------------------------------------------------------
    // Operações da Fase 4 (`asppibra_managed` & Rotação Multi-Provedor)
    // ------------------------------------------------------------------

    pub async fn connect_asppibra_provider(
        &self,
        vault_session: &VaultSession,
        consent_accepted: bool,
    ) -> Result<models::ConnectAsppibraProviderResponse, String> {
        let lease = self.session.acquire_key_lease(vault_session)?;
        let storage_key = zeroize::Zeroizing::new(*lease.storage_key());
        let vault_id = lease.vault_id().to_string();
        self.session.touch_activity();
        drop(lease);

        let api_url = providers::asppibra_provider::resolve_asppibra_api_base_url_from_env()?;
        let provider =
            providers::asppibra_provider::AsppibraManagedProvider::new_production(api_url)?;
        let creds = provider.create_client_session(consent_accepted).await?;
        let hint = creds.account_hint.clone();
        let quota_bytes = creds.quota_bytes;
        let sealed = providers::asppibra_provider::seal_asppibra_credentials_0x13(
            &storage_key,
            &vault_id,
            &creds,
        )?;

        self.storage_db.with_writer(|conn| {
            conn.execute(
                "INSERT INTO provider_configs (provider, enabled, remote_deletions_suspended, config_json_encrypted, account_hint)
                 VALUES ('asppibra_managed', 1, 0, ?1, ?2)
                 ON CONFLICT(provider) DO UPDATE SET
                    enabled = 1,
                    config_json_encrypted = excluded.config_json_encrypted,
                    account_hint = excluded.account_hint",
                params![sealed, &hint],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            Ok(())
        })?;
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "sync".to_string(),
            });
        Ok(models::ConnectAsppibraProviderResponse {
            connected: true,
            account_hint: hint,
            quota_bytes,
        })
    }

    pub async fn restore_begin_asppibra_provider(
        &self,
        snapshot_label: Option<String>,
        consent_accepted: bool,
    ) -> Result<models::RestoreBeginAsppibraResponse, String> {
        let api_url = providers::asppibra_provider::resolve_asppibra_api_base_url_from_env()?;
        let provider =
            providers::asppibra_provider::AsppibraManagedProvider::new_production(api_url)?;
        let creds = provider.create_client_session(consent_accepted).await?;
        let snapshots = restore_session::fetch_asppibra_snapshots_for_restore(
            &provider,
            &creds,
            snapshot_label.as_deref(),
        )
        .await?;
        let (session_id, _) = self
            .remote_restore_store
            .create_asppibra_session(creds, snapshots)?;
        Ok(models::RestoreBeginAsppibraResponse { session_id })
    }

    /// Coordena a rotação multi-provedor da Storage Recovery Key (`key_rotation_state`).
    ///
    /// **Regra de segurança inviolável:** se **1 de N** provedores falhar, grava `FAILED` em
    /// `key_rotation_state`, emite `storage://provider-alert` (`ROTATION_SYNC_PENDING`) e
    /// **preserva a Recovery Key anterior ativa** em `storage_vault_header.smk_recovery_envelope`.
    pub fn apply_multi_provider_rotation_results(
        &self,
        vault_session: &VaultSession,
        rotation_id: &str,
        new_envelope_json: &str,
        provider_results: &[(String, Result<String, String>)],
    ) -> Result<models::ConfirmRecoveryRotationResponse, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let mut any_failed = false;

        self.storage_db.with_writer(|conn| {
            for (prov, outcome) in provider_results {
                let (status_str, snap_id) = match outcome {
                    Ok(sid) => ("CONFIRMED", Some(sid.as_str())),
                    Err(_) => {
                        any_failed = true;
                        ("FAILED", None)
                    }
                };
                conn.execute(
                    "INSERT INTO key_rotation_state (rotation_id, provider, status, new_snapshot_id, updated_utc)
                     VALUES (?1, ?2, ?3, ?4, ?5)
                     ON CONFLICT(rotation_id, provider) DO UPDATE SET
                        status = excluded.status,
                        new_snapshot_id = excluded.new_snapshot_id,
                        updated_utc = excluded.updated_utc",
                    params![rotation_id, prov, status_str, snap_id, &now_utc],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            }
            Ok(())
        })?;

        let mut hdr = self
            .vault_db
            .get_storage_vault_header()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
            .ok_or_else(|| {
                "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string()
            })?;

        if any_failed {
            // Preserva a Recovery Key anterior ativa e guarda a nova apenas como pendente!
            hdr.pending_smk_recovery_envelope = Some(new_envelope_json.to_string());
            hdr.updated_utc = now_utc;
            self.vault_db
                .upsert_storage_vault_header(&hdr)
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            self.event_sink
                .emit_provider_alert(StorageProviderAlertEvent {
                    provider: "multi_provider".to_string(),
                    code: "ROTATION_SYNC_PENDING".to_string(),
                    message: "Falha ao sincronizar nova Recovery Key em um dos provedores; a Recovery Key anterior permanece ativa até confirmação integral.".to_string(),
                });
            Ok(models::ConfirmRecoveryRotationResponse {
                status: "pending_providers".to_string(),
                recovery_confirmed: hdr.recovery_confirmed,
            })
        } else {
            hdr.smk_recovery_envelope = Some(new_envelope_json.to_string());
            hdr.pending_smk_recovery_envelope = None;
            hdr.recovery_confirmed = true;
            hdr.updated_utc = now_utc;
            self.vault_db
                .upsert_storage_vault_header(&hdr)
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let _ = self.vault_db.sync_storage_header_mirror(&hdr);
            Ok(models::ConfirmRecoveryRotationResponse {
                status: "activated".to_string(),
                recovery_confirmed: true,
            })
        }
    }

    // ------------------------------------------------------------------
    // Operações da Fase 5 (Volumes Externos — Final do Storage v1)
    // ------------------------------------------------------------------

    pub fn list_volumes(
        &self,
        vault_session: &VaultSession,
    ) -> Result<Vec<models::VolumeInfo>, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        self.storage_db
            .with_writer(|conn| volumes::list_volumes_in_conn(conn))
    }

    pub fn rescan_volumes(
        &self,
        vault_session: &VaultSession,
    ) -> Result<Vec<models::VolumeInfo>, String> {
        let _lease = self.session.acquire_key_lease(vault_session)?;
        self.session.touch_activity();
        let list = volumes::rescan_volumes(&self.storage_db, self.event_sink.as_ref())?;
        self.event_sink
            .emit_catalog_updated(StorageCatalogUpdatedEvent {
                reason: "sync".to_string(),
            });
        Ok(list)
    }

    pub async fn relocate_blobs_with_dialog(
        &self,
        vault_session: Arc<VaultSession>,
        dialog: &dyn DialogPort,
        source_volume_id: String,
    ) -> Result<models::RelocateBlobsResponse, String> {
        let lease = self.session.acquire_key_lease(&vault_session)?;
        let epoch = lease.vault_epoch();
        self.session.touch_activity();
        drop(lease);

        let Some(picked_dirs) = dialog
            .pick_open_folders("Selecionar Pasta do Volume Destino para Blobs")
            .await?
        else {
            return Ok(models::RelocateBlobsResponse {
                cancelled: true,
                job_id: None,
            });
        };
        let Some(dest_dir) = picked_dirs.into_iter().next() else {
            return Ok(models::RelocateBlobsResponse {
                cancelled: true,
                job_id: None,
            });
        };

        let target_vol = tokio::task::spawn_blocking({
            let db = Arc::clone(&self.storage_db);
            move || volumes::register_external_volume(&db, &dest_dir, None, None)
        })
        .await
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))??;

        let target_vol_id = target_vol.id.clone();
        let candidates = self.storage_db.with_writer(|conn| {
            let (_, _, items) = volumes::collect_and_validate_relocation_candidates(
                conn,
                &source_volume_id,
                &target_vol_id,
            )?;
            Ok(items)
        })?;
        let total_bytes: u64 = candidates
            .iter()
            .fold(0u64, |acc, c| acc.saturating_add(c.expected_size_bytes));

        let job_id = insert_queued_job(
            &self.storage_db,
            job_queue::JOB_TYPE_RELOCATE_BLOBS,
            Some(&target_vol_id),
            &JobPayload::RelocateBlobs {
                source_volume_id,
                target_volume_id: target_vol.id,
            },
            total_bytes,
            self.job_queue.is_paused(),
        )?;

        spawn_job_worker(
            job_id.clone(),
            Arc::clone(&self.job_queue),
            self.session.clone(),
            epoch,
            Arc::clone(&self.vault_db),
            Arc::clone(&self.storage_db),
            self.memory_budget.clone(),
            Arc::clone(&self.anchor),
            Arc::clone(&self.event_sink),
            Some(vault_session),
        );

        Ok(models::RelocateBlobsResponse {
            cancelled: false,
            job_id: Some(job_id),
        })
    }
}
