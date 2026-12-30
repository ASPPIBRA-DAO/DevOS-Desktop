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
