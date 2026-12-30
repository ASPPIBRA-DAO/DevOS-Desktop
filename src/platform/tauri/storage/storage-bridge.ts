import type { UnlistenFn } from '@tauri-apps/api/event';
import type {
  VaultFileItem,
  StorageJobItem,
  ListFilesFilter,
  StorageLockReason,
  CustodyVisualBadge,
  DeleteFolderResult,
  QueuePauseResponse,
  VaultFolderSummary,
  EnqueuedJobResponse,
  JobMutationResponse,
  PaginatedVaultFiles,
  IntegrityVerifyScope,
  StorageRuntimeStatus,
  LocalCatalogBackupItem,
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
  ListFilesFilter,
  StorageLockReason,
  CustodyVisualBadge,
  DeleteFolderResult,
  QueuePauseResponse,
  VaultFolderSummary,
  EnqueuedJobResponse,
  JobMutationResponse,
  PaginatedVaultFiles,
  IntegrityVerifyScope,
  StorageRuntimeStatus,
  LocalCatalogBackupItem,
  NativeImportJobResponse,
  StorageJobProgressEvent,
  VaultLockedEventPayload,
  StorageProviderAlertEvent,
  StorageCatalogUpdatedEvent,
  RestoreLocalCatalogBackupResult,
};

/**
 * Ponte de comunicação IPC do módulo de Armazenamento & Custódia (Fase 1A — DevOS Node).
 *
 * Contém exclusivamente os 15 comandos reais entregues na Fase 1A e os assinantes
 * tipados dos 4 eventos `storage://*` livres de PII (zero comandos stub).
 */
export const StorageBridge = {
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
