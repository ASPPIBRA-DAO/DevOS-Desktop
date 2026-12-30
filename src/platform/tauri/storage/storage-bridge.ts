import type { UnlistenFn } from '@tauri-apps/api/event';
import type {
  VaultFileItem,
  StorageJobItem,
  CatalogItemType,
  FileVersionItem,
  ListFilesFilter,
  MoveItemsResult,
  ScanRootsResult,
  StorageOverview,
  RenameItemResult,
  StorageLockReason,
  CustodyVisualBadge,
  DeleteFolderResult,
  DiscoveredFileItem,
  QueuePauseResponse,
  VaultFolderSummary,
  EnqueuedJobResponse,
  JobMutationResponse,
  PaginatedVaultFiles,
  StorageCategoryStat,
  IntegrityVerifyScope,
  StorageRuntimeStatus,
  ToggleFavoriteResult,
  PublicPublicationItem,
  RootSelectionResponse,
  StorageActivityBucket,
  StorageActivityPeriod,
  StorageActivitySeries,
  LocalCatalogBackupItem,
  DeleteOldVersionsResult,
  NativeImportJobResponse,
  StorageJobProgressEvent,
  VaultLockedEventPayload,
  StorageProviderAlertEvent,
  StorageCatalogUpdatedEvent,
  RestoreLocalCatalogBackupResult,
} from './contracts/storage-contracts';

import { listen } from '@tauri-apps/api/event';

import { invokeNative } from '../core/invoke';
import { STORAGE_EVENTS } from './contracts/storage-contracts';

export { STORAGE_EVENTS };

export type {
  VaultFileItem,
  StorageJobItem,
  CatalogItemType,
  FileVersionItem,
  ListFilesFilter,
  MoveItemsResult,
  ScanRootsResult,
  StorageOverview,
  RenameItemResult,
  StorageLockReason,
  CustodyVisualBadge,
  DeleteFolderResult,
  DiscoveredFileItem,
  QueuePauseResponse,
  VaultFolderSummary,
  EnqueuedJobResponse,
  JobMutationResponse,
  PaginatedVaultFiles,
  StorageCategoryStat,
  IntegrityVerifyScope,
  StorageRuntimeStatus,
  ToggleFavoriteResult,
  PublicPublicationItem,
  RootSelectionResponse,
  StorageActivityBucket,
  StorageActivityPeriod,
  StorageActivitySeries,
  LocalCatalogBackupItem,
  DeleteOldVersionsResult,
  NativeImportJobResponse,
  StorageJobProgressEvent,
  VaultLockedEventPayload,
  StorageProviderAlertEvent,
  StorageCatalogUpdatedEvent,
  RestoreLocalCatalogBackupResult,
};

/**
 * Ponte de comunicação IPC do módulo de Armazenamento & Custódia (Fases 1A + 1B — DevOS Node).
 *
 * Contém exclusivamente os 26 comandos reais (15 F1A + 11 F1B) e os assinantes
 * tipados dos 4 eventos `storage://*` livres de PII (zero comandos stub).
 */
export const StorageBridge = {
  // --------------------------------------------------------------------
  // Fase 1A (15 comandos)
  // --------------------------------------------------------------------

  async getStatus(): Promise<StorageRuntimeStatus> {
    return invokeNative<StorageRuntimeStatus>('storage_get_status');
  },

  async listFolders(parentId?: string | null): Promise<VaultFolderSummary[]> {
    return invokeNative<VaultFolderSummary[]>('storage_list_folders', {
      ...(parentId !== undefined ? { parentId } : {}),
    });
  },

  async createFolder(name: string, parentId?: string | null): Promise<VaultFolderSummary> {
    return invokeNative<VaultFolderSummary>('storage_create_folder', {
      name,
      ...(parentId !== undefined ? { parentId } : {}),
    });
  },

  async deleteFolder(
    folderId: string,
    recursiveToTrash = false
  ): Promise<DeleteFolderResult> {
    return invokeNative<DeleteFolderResult>('storage_delete_folder', {
      folderId,
      recursiveToTrash,
    });
  },

  async listFiles(filter: ListFilesFilter = {}): Promise<PaginatedVaultFiles> {
    return invokeNative<PaginatedVaultFiles>('storage_list_files', {
      ...(filter.folderId !== undefined ? { folderId: filter.folderId } : {}),
      ...(filter.category !== undefined ? { category: filter.category } : {}),
      ...(filter.query !== undefined ? { query: filter.query } : {}),
      ...(filter.dateFromUtc !== undefined ? { dateFromUtc: filter.dateFromUtc } : {}),
      ...(filter.dateToUtc !== undefined ? { dateToUtc: filter.dateToUtc } : {}),
      ...(filter.includeTrashed !== undefined ? { includeTrashed: filter.includeTrashed } : {}),
      ...(filter.limit !== undefined ? { limit: filter.limit } : {}),
      ...(filter.offset !== undefined ? { offset: filter.offset } : {}),
    });
  },

  async importFilesNative(folderId: string): Promise<NativeImportJobResponse> {
    return invokeNative<NativeImportJobResponse>('storage_import_files_native', {
      folderId,
    });
  },

  async importNewVersionNative(fileId: string): Promise<NativeImportJobResponse> {
    return invokeNative<NativeImportJobResponse>('storage_import_new_version_native', {
      fileId,
    });
  },

  async listLocalCatalogBackups(): Promise<LocalCatalogBackupItem[]> {
    return invokeNative<LocalCatalogBackupItem[]>('storage_list_local_catalog_backups');
  },

  async restoreLocalCatalogBackup(backupId: string): Promise<RestoreLocalCatalogBackupResult> {
    return invokeNative<RestoreLocalCatalogBackupResult>('storage_restore_local_catalog_backup', {
      backupId,
    });
  },

  async listJobs(activeOnly = false): Promise<StorageJobItem[]> {
    return invokeNative<StorageJobItem[]>('storage_list_jobs', {
      activeOnly,
    });
  },

  async pauseQueue(): Promise<QueuePauseResponse> {
    return invokeNative<QueuePauseResponse>('storage_pause_queue');
  },

  async resumeQueue(): Promise<QueuePauseResponse> {
    return invokeNative<QueuePauseResponse>('storage_resume_queue');
  },

  async cancelJob(jobId: string): Promise<JobMutationResponse> {
    return invokeNative<JobMutationResponse>('storage_cancel_job', {
      jobId,
    });
  },

  async retryJob(jobId: string): Promise<JobMutationResponse> {
    return invokeNative<JobMutationResponse>('storage_retry_job', {
      jobId,
    });
  },

  async verifyIntegrity(scope: IntegrityVerifyScope = 'local'): Promise<EnqueuedJobResponse> {
    return invokeNative<EnqueuedJobResponse>('storage_verify_integrity', {
      scope,
    });
  },

  // --------------------------------------------------------------------
  // Fase 1B (11 comandos)
  // --------------------------------------------------------------------

  async getOverview(): Promise<StorageOverview> {
    return invokeNative<StorageOverview>('storage_get_overview');
  },

  async getActivitySeries(period: StorageActivityPeriod): Promise<StorageActivitySeries> {
    return invokeNative<StorageActivitySeries>('storage_get_activity_series', {
      period,
    });
  },

  async pickRootsNative(): Promise<RootSelectionResponse> {
    return invokeNative<RootSelectionResponse>('storage_pick_roots_native');
  },

  async scanRoots(maxDepth?: number): Promise<ScanRootsResult> {
    return invokeNative<ScanRootsResult>('storage_scan_roots', {
      ...(maxDepth !== undefined ? { maxDepth } : {}),
    });
  },

  async importDiscovered(
    folderId: string,
    discoveredIds: string[]
  ): Promise<NativeImportJobResponse> {
    return invokeNative<NativeImportJobResponse>('storage_import_discovered', {
      folderId,
      discoveredIds,
    });
  },

  async toggleFavorite(
    itemType: CatalogItemType,
    itemId: string,
    isFavorited: boolean
  ): Promise<ToggleFavoriteResult> {
    return invokeNative<ToggleFavoriteResult>('storage_toggle_favorite', {
      itemType,
      itemId,
      isFavorited,
    });
  },

  async renameItem(
    itemType: CatalogItemType,
    itemId: string,
    newName: string
  ): Promise<RenameItemResult> {
    return invokeNative<RenameItemResult>('storage_rename_item', {
      itemType,
      itemId,
      newName,
    });
  },

  async moveItems(
    fileIds: string[],
    folderIds: string[],
    targetFolderId: string
  ): Promise<MoveItemsResult> {
    return invokeNative<MoveItemsResult>('storage_move_items', {
      fileIds,
      folderIds,
      targetFolderId,
    });
  },

  async listFileVersions(fileId: string): Promise<FileVersionItem[]> {
    return invokeNative<FileVersionItem[]>('storage_list_file_versions', {
      fileId,
    });
  },

  async deleteOldVersions(
    fileId: string,
    keepLatestCount = 1
  ): Promise<DeleteOldVersionsResult> {
    return invokeNative<DeleteOldVersionsResult>('storage_delete_old_versions', {
      fileId,
      keepLatestCount,
    });
  },

  async listPublicPublications(): Promise<PublicPublicationItem[]> {
    return invokeNative<PublicPublicationItem[]>('storage_list_public_publications');
  },

  // --------------------------------------------------------------------
  // Assinatura Tipada de Eventos Assíncronos (`core:event:allow-listen`)
  // --------------------------------------------------------------------

  async onJobProgress(
    handler: (payload: StorageJobProgressEvent) => void
  ): Promise<UnlistenFn> {
    return listen<StorageJobProgressEvent>(STORAGE_EVENTS.JOB_PROGRESS, (event) => {
      handler(event.payload);
    });
  },

  async onCatalogUpdated(
    handler: (payload: StorageCatalogUpdatedEvent) => void
  ): Promise<UnlistenFn> {
    return listen<StorageCatalogUpdatedEvent>(STORAGE_EVENTS.CATALOG_UPDATED, (event) => {
      handler(event.payload);
    });
  },

  async onProviderAlert(
    handler: (payload: StorageProviderAlertEvent) => void
  ): Promise<UnlistenFn> {
    return listen<StorageProviderAlertEvent>(STORAGE_EVENTS.PROVIDER_ALERT, (event) => {
      handler(event.payload);
    });
  },

  async onVaultLocked(
    handler: (payload: VaultLockedEventPayload) => void
  ): Promise<UnlistenFn> {
    return listen<VaultLockedEventPayload>(STORAGE_EVENTS.VAULT_LOCKED, (event) => {
      handler(event.payload);
    });
  },
};
