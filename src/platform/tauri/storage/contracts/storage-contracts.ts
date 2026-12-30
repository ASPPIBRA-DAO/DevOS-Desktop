/**
 * Contratos tipados da Fase 1A — Motor Local de Armazenamento & Custódia (`Storage Core`).
 *
 * Sincronizados 1:1 com `src-tauri/src/modules/storage_manager/models.rs` e
 * `src-tauri/src/commands/storage_commands.rs` (zero comandos stub).
 */

export const STORAGE_EVENTS = {
  JOB_PROGRESS: 'storage://job-progress',
  CATALOG_UPDATED: 'storage://catalog-updated',
  PROVIDER_ALERT: 'storage://provider-alert',
  VAULT_LOCKED: 'storage://vault-locked',
} as const;

export type StorageLockReason = 'manual' | 'inactivity' | 'maintenance';

/**
 * Taxonomia visual obrigatória de 3 estados (Bloco B #23):
 * - `IMPORTED_UNENCRYPTED`: Importado (Sem Criptografia)
 * - `PROTECTED_LOCAL`: Protegido (Criptografado Local)
 * - `PROTECTED_SYNCED`: Protegido & Sincronizado
 */
export type CustodyVisualBadge =
  | 'IMPORTED_UNENCRYPTED'
  | 'PROTECTED_LOCAL'
  | 'PROTECTED_SYNCED';

export type IntegrityVerifyScope = 'local' | 'remote' | 'all';

// ----------------------------------------------------------------------
// Payloads de Eventos Assíncronos (`storage://*` — 100% livres de PII)
// ----------------------------------------------------------------------

export interface VaultLockedEventPayload {
  pausedJobsCount: number;
  reason: StorageLockReason;
}

export interface StorageJobProgressEvent {
  jobId: string;
  jobType: string;
  processedBytes: number;
  totalBytes: number;
  processedItems: number;
  totalItems: number;
  state: string;
}

export interface StorageCatalogUpdatedEvent {
  reason: string;
}

export interface StorageProviderAlertEvent {
  provider: string;
  code: string;
  message: string;
}

// ----------------------------------------------------------------------
// DTOs dos 15 Comandos IPC Reais da Fase 1A
// ----------------------------------------------------------------------

export interface StorageRuntimeStatus {
  initialized: boolean;
  unlocked: boolean;
  vaultId: string | null;
  writerDeviceId: string | null;
  activeJobsCount: number;
  pausedQueue: boolean;
  autoLockMinutes: number;
  rollbackDetected: boolean;
}

export interface VaultFolderSummary {
  id: string;
  parentId: string | null;
  name: string;
  systemCategory: string | null;
  isFavorited: boolean;
  createdUtc: string;
}

export interface DeleteFolderResult {
  deletedFolderCount: number;
  trashedFileCount: number;
}

export interface VaultFileItem {
  fileId: string;
  folderId: string;
  displayName: string;
  extension: string;
  mimeType: string;
  category: string;
  isFavorited: boolean;
  catalogState: string;
  latestVersion: number;
  objectId: string;
  sizeBytes: number;
  localState: string;
  protectionState: string;
  visualBadge: CustodyVisualBadge;
  trashedUtc: string | null;
  createdUtc: string;
  updatedUtc: string;
}

export interface ListFilesFilter {
  folderId?: string;
  category?: string;
  query?: string;
  dateFromUtc?: string;
  dateToUtc?: string;
  includeTrashed?: boolean;
  limit?: number;
  offset?: number;
}

export interface PaginatedVaultFiles {
  items: VaultFileItem[];
  total: number;
}

export interface NativeImportJobResponse {
  cancelled: boolean;
  jobId?: string;
}

export interface LocalCatalogBackupItem {
  backupId: string;
  kind: string;
  fileName: string;
  dbSha256: string;
  dbSizeBytes: number;
  snapshotId: string | null;
  createdUtc: string;
  expiresUtc: string | null;
  referencedObjectsCount: number;
}

export interface RestoreLocalCatalogBackupResult {
  restored: boolean;
  preRestoreBackupId: string;
  newerOrphanBlobsCount: number;
}

export interface StorageJobItem {
  jobId: string;
  jobType: string;
  targetId: string | null;
  state: string;
  progressBytes: number;
  totalBytes: number;
  attempts: number;
  lastError: string | null;
  createdUtc: string;
}

export interface QueuePauseResponse {
  paused: boolean;
}

export interface JobMutationResponse {
  job: StorageJobItem;
}

export interface EnqueuedJobResponse {
  jobId: string;
}

// ----------------------------------------------------------------------
// DTOs dos 11 Comandos IPC Reais da Fase 1B
// ----------------------------------------------------------------------

export type StorageActivityPeriod = 'Semanal' | 'Mensal' | 'Anual';
export type CatalogItemType = 'file' | 'folder';

export interface StorageCategoryStat {
  category: string;
  filesCount: number;
  totalBytes: number;
}

export interface StorageOverview {
  totalFiles: number;
  totalVersions: number;
  totalManagedBytes: number;
  importedUnencryptedCount: number;
  protectedLocalCount: number;
  protectedSyncedCount: number;
  trashedFilesCount: number;
  activeJobsCount: number;
  publicPublicationsCount: number;
  categories: StorageCategoryStat[];
}

export interface StorageActivityBucket {
  label: string;
  images: number;
  media: number;
  documents: number;
  other: number;
}

export interface StorageActivitySeries {
  period: StorageActivityPeriod;
  buckets: StorageActivityBucket[];
}

export interface RootSelectionResponse {
  cancelled: boolean;
  rootsAdded: number;
}

export interface DiscoveredFileItem {
  discoveredId: string;
  displayName: string;
  extension: string;
  category: string;
  sizeBytes: number;
  mtimeMs: number;
}

export interface ScanRootsResult {
  rootsScanned: number;
  discoveredItems: DiscoveredFileItem[];
  skippedSymlinks: number;
  skippedReservedNames: number;
  skippedCrossDevice: number;
  skippedCloudPlaceholders: number;
  skippedProtectedPaths: number;
  skippedMaxDepth: number;
  skippedSpecialFiles: number;
}

export interface ToggleFavoriteResult {
  itemType: CatalogItemType;
  itemId: string;
  isFavorited: boolean;
}

export interface RenameItemResult {
  itemType: CatalogItemType;
  itemId: string;
  newName: string;
}

export interface MoveItemsResult {
  movedFilesCount: number;
  movedFoldersCount: number;
  targetFolderId: string;
}

export interface FileVersionItem {
  fileId: string;
  versionNumber: number;
  objectId: string;
  sizeBytes: number;
  plaintextSha256: string;
  localState: string;
  protectionState: string;
  createdUtc: string;
}

export interface DeleteOldVersionsResult {
  fileId: string;
  deletedVersionsCount: number;
  tombstonedObjectsCount: number;
  keptVersionNumber: number;
}

export interface PublicPublicationItem {
  pubId: string;
  displayName: string;
  cid: string;
  repoContext: string;
  pinType: string;
  plaintextSha256: string;
  sizeBytes: number;
  origin: string;
  publishedUtc: string;
}

// ----------------------------------------------------------------------
// DTOs dos 13 Comandos IPC Reais da Fase 2 (1ª Entrega Comercial — Node)
// ----------------------------------------------------------------------

/** Descritor seguro do preview unificado `devos-preview://` (zero `textContent` em IPC). */
export interface StoragePreviewDescriptor {
  mode: 'protocol' | 'unsupported';
  previewUrl?: string;
  expiresUtc?: string;
  mimeType: string;
}

export interface TrashFilesResult {
  trashedCount: number;
}

export interface RestoreFromTrashResult {
  restoredCount: number;
}

export interface PurgeTrashResult {
  purgedFilesCount: number;
  tombstonedObjectsCount: number;
  deferredByRetention: number;
}

export interface RecoveryKitMetadata {
  vaultId: string;
  createdUtc: string;
  ttlSeconds: number;
  kdf: string;
  cipher: string;
}

export interface RecoveryWordCheck {
  index: number;
  word: string;
}

export interface GenerateRecoveryKeyResponse {
  sessionId: string;
  words: string[];
  kitMetadata: RecoveryKitMetadata;
}

export interface ConfirmRecoveryKeyResponse {
  confirmed: boolean;
}

export interface BeginRecoveryRotationResponse {
  rotationId: string;
  words: string[];
}

export interface ConfirmRecoveryRotationResponse {
  status: string;
  recoveryConfirmed: boolean;
}

export interface CancelRecoveryRotationResponse {
  cancelled: boolean;
}

export interface ExportDvbackupResult {
  cancelled: boolean;
  exported: boolean;
  exportedObjectsCount: number;
  skippedPlainCount: number;
}

export type RestoreTargetPolicy = 'clean' | 'replace_storage_only';

export interface RestoreFromLocalBackupPayload {
  recoveryWords: string[];
  targetVaultPolicy: RestoreTargetPolicy;
  newMasterPassword?: string;
}

export interface RestoreFromLocalBackupResult {
  cancelled: boolean;
  restoredVaultId?: string;
  restoredFilesCount?: number;
  markedUnlinkedRestored: boolean;
}

export interface NativeExportFileResponse {
  cancelled: boolean;
  bytesWritten?: number;
}

// ----------------------------------------------------------------------
// DTOs dos 11 Comandos IPC Reais da Fase 3 (Google Drive, .dvss & Original)
// ----------------------------------------------------------------------

export type ConflictResolutionStrategy = 'adopt_remote' | 'publish_local';

export interface ConnectProviderResponse {
  connected: boolean;
  accountHint: string;
}

export interface DisconnectProviderResponse {
  disconnected: boolean;
  softDisabled: boolean;
}

export interface SyncItemsResult {
  syncedObjectsCount: number;
  snapshotId?: string | null;
  snapshotSeq?: number | null;
  conflictDetected: boolean;
  conflictCode?: string | null;
}

export interface ResolveConflictResult {
  resolved: boolean;
  resolution: ConflictResolutionStrategy;
  backupId?: string;
  snapshotId?: string;
}

export interface ExpireRetainedSnapshotsResult {
  expiredSnapshotsCount: number;
  queuedDeletionsCount: number;
}

export interface RemoveOriginalSourceResponse {
  removed: boolean;
  warning?: string;
}

export interface RelinkOriginalSourceResponse {
  cancelled: boolean;
  linked: boolean;
}

export interface RestoreBeginResponse {
  sessionId: string;
  accountHint: string;
}

export interface RemoteSnapshotCandidateSummary {
  snapshotId: string;
  remoteRef: string;
  vaultId: string;
  snapshotSeq: number;
  writerDeviceHint: string;
  writerLeaseEpoch: number;
  createdUtc: string;
}

export interface RemoteRestoreInspectionResult {
  vaultId: string;
  snapshotId: string;
  snapshotSeq: number;
  writerDeviceHint: string;
  writerLeaseEpoch: number;
  createdUtc: string;
  existingLocalWalletsOrDids: boolean;
  candidates: RemoteSnapshotCandidateSummary[];
}

export interface RemoteRestoreExecuteResult {
  restoredVaultId: string;
  restoredFilesCount: number;
  markedUnlinkedRestored: boolean;
  downloadJobId?: string | null;
}

export interface RestoreCancelResponse {
  cleared: boolean;
}

// ----------------------------------------------------------------------
// DTOs dos 2 Novos Comandos IPC Reais da Fase 4 (`asppibra_managed`)
// ----------------------------------------------------------------------

export interface ConnectAsppibraProviderResponse {
  connected: boolean;
  accountHint: string;
  quotaBytes?: number;
}

export interface RestoreBeginAsppibraResponse {
  sessionId: string;
}

// ----------------------------------------------------------------------
// DTOs dos 3 Novos Comandos IPC Reais da Fase 5 (Volumes Externos)
// ----------------------------------------------------------------------

export type VolumeState = 'ONLINE' | 'OFFLINE_VOLUME';

export interface VolumeInfo {
  id: string;
  label: string;
  rootPath: string;
  fsType: string;
  maxFileBytes?: number;
  state: VolumeState;
  blobCount: number;
  usedBytes: number;
  isInternal: boolean;
}

export interface RelocateBlobsResponse {
  cancelled: boolean;
  jobId?: string;
}
