//! Modelos tipados, contratos IPC, eventos assíncronos (`storage://*`) livres de PII e porta de emissão
//! do módulo de Armazenamento e Custódia (Fase 1A).

use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

pub const EVENT_STORAGE_JOB_PROGRESS: &str = "storage://job-progress";
pub const EVENT_STORAGE_CATALOG_UPDATED: &str = "storage://catalog-updated";
pub const EVENT_STORAGE_PROVIDER_ALERT: &str = "storage://provider-alert";
pub const EVENT_STORAGE_VAULT_LOCKED: &str = "storage://vault-locked";

/// Motivo canônico de bloqueio em `lock_all_sessions`.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LockReason {
    Manual,
    Inactivity,
    Maintenance,
}

impl LockReason {
    pub fn as_str(self) -> &'static str {
        match self {
            LockReason::Manual => "manual",
            LockReason::Inactivity => "inactivity",
            LockReason::Maintenance => "maintenance",
        }
    }
}

/// Evento `storage://vault-locked` (100% livre de PII).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultLockedEventPayload {
    pub paused_jobs_count: usize,
    pub reason: LockReason,
}

/// Evento `storage://job-progress` (apenas IDs opacos e contadores — zero nomes ou caminhos).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageJobProgressEvent {
    pub job_id: String,
    pub job_type: String,
    pub processed_bytes: u64,
    pub total_bytes: u64,
    pub processed_items: usize,
    pub total_items: usize,
    pub state: String,
}

/// Evento `storage://catalog-updated`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageCatalogUpdatedEvent {
    pub reason: String,
}

/// Evento `storage://provider-alert` (mensagem institucional sem nomes de arquivos, caminhos ou segredos).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageProviderAlertEvent {
    pub provider: String,
    pub code: String,
    pub message: String,
}

/// Porta abstrata para emissão de eventos Tauri e inspeção determinística em testes sem GUI.
pub trait StorageEventSink: Send + Sync {
    fn emit_job_progress(&self, payload: StorageJobProgressEvent);
    fn emit_catalog_updated(&self, payload: StorageCatalogUpdatedEvent);
    fn emit_provider_alert(&self, payload: StorageProviderAlertEvent);
    fn emit_vault_locked(&self, payload: VaultLockedEventPayload);
}

pub struct TauriStorageEventSink {
    app: AppHandle,
}

impl TauriStorageEventSink {
    pub fn new(app: AppHandle) -> Self {
        Self { app }
    }
}

impl StorageEventSink for TauriStorageEventSink {
    fn emit_job_progress(&self, payload: StorageJobProgressEvent) {
        let _ = self.app.emit(EVENT_STORAGE_JOB_PROGRESS, payload);
    }

    fn emit_catalog_updated(&self, payload: StorageCatalogUpdatedEvent) {
        let _ = self.app.emit(EVENT_STORAGE_CATALOG_UPDATED, payload);
    }

    fn emit_provider_alert(&self, payload: StorageProviderAlertEvent) {
        let _ = self.app.emit(EVENT_STORAGE_PROVIDER_ALERT, payload);
    }

    fn emit_vault_locked(&self, payload: VaultLockedEventPayload) {
        let _ = self.app.emit(EVENT_STORAGE_VAULT_LOCKED, payload);
    }
}

/// Coletor em memória para testes automatizados validarem emissão e ausência absoluta de PII.
#[derive(Default)]
pub struct RecordingStorageEventSink {
    pub job_progress: Mutex<Vec<StorageJobProgressEvent>>,
    pub catalog_updated: Mutex<Vec<StorageCatalogUpdatedEvent>>,
    pub provider_alerts: Mutex<Vec<StorageProviderAlertEvent>>,
    pub vault_locked: Mutex<Vec<VaultLockedEventPayload>>,
}

impl StorageEventSink for RecordingStorageEventSink {
    fn emit_job_progress(&self, payload: StorageJobProgressEvent) {
        if let Ok(mut g) = self.job_progress.lock() {
            g.push(payload);
        }
    }

    fn emit_catalog_updated(&self, payload: StorageCatalogUpdatedEvent) {
        if let Ok(mut g) = self.catalog_updated.lock() {
            g.push(payload);
        }
    }

    fn emit_provider_alert(&self, payload: StorageProviderAlertEvent) {
        if let Ok(mut g) = self.provider_alerts.lock() {
            g.push(payload);
        }
    }

    fn emit_vault_locked(&self, payload: VaultLockedEventPayload) {
        if let Ok(mut g) = self.vault_locked.lock() {
            g.push(payload);
        }
    }
}

// ----------------------------------------------------------------------
// DTOs dos Comandos IPC da Fase 1A
// ----------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageRuntimeStatus {
    pub initialized: bool,
    pub unlocked: bool,
    pub vault_id: Option<String>,
    pub writer_device_id: Option<String>,
    pub active_jobs_count: usize,
    pub paused_queue: bool,
    pub auto_lock_minutes: u32,
    pub rollback_detected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultFolderSummary {
    pub id: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub system_category: Option<String>,
    pub is_favorited: bool,
    pub created_utc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeleteFolderResult {
    pub deleted_folder_count: usize,
    pub trashed_file_count: usize,
}

/// Taxonomia visual obrigatória de 3 estados (`Importado (Sem Criptografia)` | `Protegido (Criptografado Local)` | `Protegido & Sincronizado`).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum CustodyVisualBadge {
    #[serde(rename = "IMPORTED_UNENCRYPTED")]
    ImportedUnencrypted,
    #[serde(rename = "PROTECTED_LOCAL")]
    ProtectedLocal,
    #[serde(rename = "PROTECTED_SYNCED")]
    ProtectedSynced,
}

impl CustodyVisualBadge {
    pub fn from_states(protection_state: &str, has_verified_remote_replica: bool) -> Self {
        if protection_state == "ENCRYPTED" {
            if has_verified_remote_replica {
                Self::ProtectedSynced
            } else {
                Self::ProtectedLocal
            }
        } else {
            Self::ImportedUnencrypted
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultFileItem {
    pub file_id: String,
    pub folder_id: String,
    pub display_name: String,
    pub extension: String,
    pub mime_type: String,
    pub category: String,
    pub is_favorited: bool,
    pub catalog_state: String,
    pub latest_version: u32,
    pub object_id: String,
    pub size_bytes: u64,
    pub local_state: String,
    pub protection_state: String,
    pub visual_badge: CustodyVisualBadge,
    pub trashed_utc: Option<String>,
    pub created_utc: String,
    pub updated_utc: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListFilesFilter {
    pub folder_id: Option<String>,
    pub category: Option<String>,
    pub query: Option<String>,
    pub date_from_utc: Option<String>,
    pub date_to_utc: Option<String>,
    pub include_trashed: Option<bool>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PaginatedVaultFiles {
    pub items: Vec<VaultFileItem>,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeImportJobResponse {
    #[serde(default)]
    pub cancelled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub job_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalCatalogBackupItem {
    pub backup_id: String,
    pub kind: String,
    pub file_name: String,
    pub db_sha256: String,
    pub db_size_bytes: u64,
    pub snapshot_id: Option<String>,
    pub created_utc: String,
    pub expires_utc: Option<String>,
    pub referenced_objects_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RestoreLocalCatalogBackupResult {
    pub restored: bool,
    pub pre_restore_backup_id: String,
    pub newer_orphan_blobs_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageJobItem {
    pub job_id: String,
    pub job_type: String,
    pub target_id: Option<String>,
    pub state: String,
    pub progress_bytes: u64,
    pub total_bytes: u64,
    pub attempts: u32,
    pub last_error: Option<String>,
    pub created_utc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct QueuePauseResponse {
    pub paused: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct JobMutationResponse {
    pub job: StorageJobItem,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EnqueuedJobResponse {
    pub job_id: String,
}

// ----------------------------------------------------------------------
// DTOs dos 11 Comandos IPC da Fase 1B
// ----------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageCategoryStat {
    pub category: String,
    pub files_count: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageOverview {
    pub total_files: usize,
    pub total_versions: usize,
    pub total_managed_bytes: u64,
    pub imported_unencrypted_count: usize,
    pub protected_local_count: usize,
    pub protected_synced_count: usize,
    pub trashed_files_count: usize,
    pub active_jobs_count: usize,
    pub public_publications_count: usize,
    pub categories: Vec<StorageCategoryStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageActivityBucket {
    pub label: String,
    pub images: usize,
    pub media: usize,
    pub documents: usize,
    pub other: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageActivitySeries {
    pub period: String,
    pub buckets: Vec<StorageActivityBucket>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RootSelectionResponse {
    pub cancelled: bool,
    pub roots_added: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredFileItem {
    pub discovered_id: String,
    pub display_name: String,
    pub extension: String,
    pub category: String,
    pub size_bytes: u64,
    pub mtime_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScanRootsResult {
    pub roots_scanned: usize,
    pub discovered_items: Vec<DiscoveredFileItem>,
    pub skipped_symlinks: usize,
    pub skipped_reserved_names: usize,
    pub skipped_cross_device: usize,
    pub skipped_cloud_placeholders: usize,
    pub skipped_protected_paths: usize,
    pub skipped_max_depth: usize,
    pub skipped_special_files: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ToggleFavoriteResult {
    pub item_type: String,
    pub item_id: String,
    pub is_favorited: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RenameItemResult {
    pub item_type: String,
    pub item_id: String,
    pub new_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MoveItemsResult {
    pub moved_files_count: usize,
    pub moved_folders_count: usize,
    pub target_folder_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileVersionItem {
    pub file_id: String,
    pub version_number: u32,
    pub object_id: String,
    pub size_bytes: u64,
    pub plaintext_sha256: String,
    pub local_state: String,
    pub protection_state: String,
    pub created_utc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeleteOldVersionsResult {
    pub file_id: String,
    pub deleted_versions_count: usize,
    pub tombstoned_objects_count: usize,
    pub kept_version_number: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PublicPublicationItem {
    pub pub_id: String,
    pub display_name: String,
    pub cid: String,
    pub repo_context: String,
    pub pin_type: String,
    pub plaintext_sha256: String,
    pub size_bytes: u64,
    pub origin: String,
    pub published_utc: String,
}

// ----------------------------------------------------------------------
// DTOs dos 13 Comandos IPC Reais da Fase 2 (1ª Entrega Comercial)
// ----------------------------------------------------------------------

/// Descritor do preview unificado `devos-preview://` (zero `textContent` em IPC).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StoragePreviewDescriptor {
    pub mode: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expires_utc: Option<String>,
    pub mime_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrashFilesResult {
    pub trashed_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RestoreFromTrashResult {
    pub restored_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PurgeTrashResult {
    pub purged_files_count: usize,
    pub tombstoned_objects_count: usize,
    pub deferred_by_retention: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryKitMetadata {
    pub vault_id: String,
    pub created_utc: String,
    pub ttl_seconds: u64,
    pub kdf: String,
    pub cipher: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GenerateRecoveryKeyResponse {
    pub session_id: String,
    pub words: Vec<String>,
    pub kit_metadata: RecoveryKitMetadata,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConfirmRecoveryKeyResponse {
    pub confirmed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BeginRecoveryRotationResponse {
    pub rotation_id: String,
    pub words: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConfirmRecoveryRotationResponse {
    pub status: String,
    pub recovery_confirmed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CancelRecoveryRotationResponse {
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExportDvbackupResult {
    pub cancelled: bool,
    pub exported: bool,
    pub exported_objects_count: usize,
    pub skipped_plain_count: usize,
}

/// União discriminada estrita (`#[serde(deny_unknown_fields)]`) para restauração `.dvbackup`.
#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "targetVaultPolicy",
    rename_all = "snake_case",
    deny_unknown_fields
)]
pub enum RestoreTargetPolicy {
    Clean {
        #[serde(rename = "newMasterPassword")]
        new_master_password: String,
    },
    ReplaceStorageOnly,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RestoreFromLocalBackupResult {
    pub cancelled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub restored_vault_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub restored_files_count: Option<usize>,
    pub marked_unlinked_restored: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeExportFileResponse {
    pub cancelled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bytes_written: Option<u64>,
}

// ----------------------------------------------------------------------
// DTOs dos 11 Comandos IPC Reais da Fase 3 (Google Drive, .dvss & Original)
// ----------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConnectProviderResponse {
    pub connected: bool,
    pub account_hint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DisconnectProviderResponse {
    pub disconnected: bool,
    pub soft_disabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncItemsResult {
    pub synced_objects_count: usize,
    pub snapshot_id: Option<String>,
    pub snapshot_seq: Option<u64>,
    pub conflict_detected: bool,
    pub conflict_code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ResolveConflictResult {
    pub resolved: bool,
    pub resolution: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub backup_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snapshot_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExpireRetainedSnapshotsResult {
    pub expired_snapshots_count: usize,
    pub queued_deletions_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoveOriginalSourceResponse {
    pub removed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RelinkOriginalSourceResponse {
    pub cancelled: bool,
    pub linked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RestoreBeginResponse {
    pub session_id: String,
    pub account_hint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RestoreCancelResponse {
    pub cleared: bool,
}

// ----------------------------------------------------------------------
// DTOs dos 2 Novos Comandos IPC Reais da Fase 4 (`asppibra_managed`)
// ----------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConnectAsppibraProviderResponse {
    pub connected: bool,
    pub account_hint: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quota_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RestoreBeginAsppibraResponse {
    pub session_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RotationProviderStatusItem {
    pub provider: String,
    pub status: String,
}

// ----------------------------------------------------------------------
// DTOs dos 3 Novos Comandos IPC Reais da Fase 5 (Volumes Externos)
// ----------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VolumeInfo {
    pub id: String,
    pub label: String,
    pub root_path: String,
    pub fs_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_file_bytes: Option<u64>,
    pub state: String,
    pub blob_count: usize,
    pub used_bytes: u64,
    pub is_internal: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RelocateBlobsResponse {
    pub cancelled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub job_id: Option<String>,
}
