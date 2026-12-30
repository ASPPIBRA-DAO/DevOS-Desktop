import type { UnlistenFn } from '@tauri-apps/api/event';
import type {
  VolumeInfo,
  VaultFileItem,
  StorageJobItem,
  CatalogItemType,
  FileVersionItem,
  ListFilesFilter,
  MoveItemsResult,
  ScanRootsResult,
  StorageOverview,
  SyncItemsResult,
  RenameItemResult,
  TrashFilesResult,
  PurgeTrashResult,
  StorageLockReason,
  RecoveryWordCheck,
  CustodyVisualBadge,
  DeleteFolderResult,
  DiscoveredFileItem,
  QueuePauseResponse,
  VaultFolderSummary,
  EnqueuedJobResponse,
  JobMutationResponse,
  PaginatedVaultFiles,
  StorageCategoryStat,
  RecoveryKitMetadata,
  RestoreTargetPolicy,
  IntegrityVerifyScope,
  StorageRuntimeStatus,
  ToggleFavoriteResult,
  ExportDvbackupResult,
  RestoreBeginResponse,
  PublicPublicationItem,
  RootSelectionResponse,
  StorageActivityBucket,
  StorageActivityPeriod,
  StorageActivitySeries,
  ResolveConflictResult,
  RestoreCancelResponse,
  RelocateBlobsResponse,
  LocalCatalogBackupItem,
  RestoreFromTrashResult,
  DeleteOldVersionsResult,
  NativeImportJobResponse,
  StorageJobProgressEvent,
  VaultLockedEventPayload,
  ConnectProviderResponse,
  StoragePreviewDescriptor,
  NativeExportFileResponse,
  StorageProviderAlertEvent,
  StorageCatalogUpdatedEvent,
  ConfirmRecoveryKeyResponse,
  DisconnectProviderResponse,
  ConflictResolutionStrategy,
  RemoteRestoreExecuteResult,
  GenerateRecoveryKeyResponse,
  RestoreFromLocalBackupResult,
  RelinkOriginalSourceResponse,
  RemoveOriginalSourceResponse,
  RestoreBeginAsppibraResponse,
  RestoreFromLocalBackupPayload,
  BeginRecoveryRotationResponse,
  ExpireRetainedSnapshotsResult,
  RemoteRestoreInspectionResult,
  CancelRecoveryRotationResponse,
  RemoteSnapshotCandidateSummary,
  ConfirmRecoveryRotationResponse,
  ConnectAsppibraProviderResponse,
  RestoreLocalCatalogBackupResult,
} from './contracts/storage-contracts';

import { listen } from '@tauri-apps/api/event';

import { invokeNative } from '../core/invoke';
import { STORAGE_EVENTS } from './contracts/storage-contracts';

export { STORAGE_EVENTS };

export type {
  VolumeInfo,
  VaultFileItem,
  StorageJobItem,
  CatalogItemType,
  FileVersionItem,
  ListFilesFilter,
  MoveItemsResult,
  ScanRootsResult,
  StorageOverview,
  SyncItemsResult,
  RenameItemResult,
  TrashFilesResult,
  PurgeTrashResult,
  StorageLockReason,
  RecoveryWordCheck,
  CustodyVisualBadge,
  DeleteFolderResult,
  DiscoveredFileItem,
  QueuePauseResponse,
  VaultFolderSummary,
  EnqueuedJobResponse,
  JobMutationResponse,
  PaginatedVaultFiles,
  StorageCategoryStat,
  RecoveryKitMetadata,
  RestoreTargetPolicy,
  IntegrityVerifyScope,
  StorageRuntimeStatus,
  ToggleFavoriteResult,
  ExportDvbackupResult,
  RestoreBeginResponse,
  PublicPublicationItem,
  RootSelectionResponse,
  StorageActivityBucket,
  StorageActivityPeriod,
  StorageActivitySeries,
  ResolveConflictResult,
  RestoreCancelResponse,
  RelocateBlobsResponse,
  LocalCatalogBackupItem,
  RestoreFromTrashResult,
  DeleteOldVersionsResult,
  NativeImportJobResponse,
  StorageJobProgressEvent,
  VaultLockedEventPayload,
  ConnectProviderResponse,
  StoragePreviewDescriptor,
  NativeExportFileResponse,
  StorageProviderAlertEvent,
  StorageCatalogUpdatedEvent,
  ConfirmRecoveryKeyResponse,
  DisconnectProviderResponse,
  ConflictResolutionStrategy,
  RemoteRestoreExecuteResult,
  GenerateRecoveryKeyResponse,
  RestoreFromLocalBackupResult,
  RelinkOriginalSourceResponse,
  RemoveOriginalSourceResponse,
  RestoreFromLocalBackupPayload,
  BeginRecoveryRotationResponse,
  ExpireRetainedSnapshotsResult,
  RemoteRestoreInspectionResult,
  CancelRecoveryRotationResponse,
  RemoteSnapshotCandidateSummary,
  ConfirmRecoveryRotationResponse,
  RestoreLocalCatalogBackupResult,
};

/**
 * Ponte de comunicação IPC do módulo de Armazenamento & Custódia (Fases 1A–5 — DevOS Node).
 *
 * Contém exclusivamente os 55 comandos reais (15 F1A + 11 F1B + 13 F2 + 11 F3 + 2 F4 + 3 F5) e os
 * assinantes tipados dos 4 eventos `storage://*` livres de PII (zero comandos stub).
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
  // Fase 2 — 1ª Entrega Comercial (8 comandos `storage_*` / restore)
  // --------------------------------------------------------------------

  async encryptItems(fileIds: string[], folderIds: string[] = []): Promise<EnqueuedJobResponse> {
    return invokeNative<EnqueuedJobResponse>('storage_encrypt_items', {
      fileIds,
      folderIds,
    });
  },

  async exportFileNative(fileId: string, version?: number): Promise<NativeExportFileResponse> {
    return invokeNative<NativeExportFileResponse>('storage_export_file_native', {
      fileId,
      ...(version !== undefined ? { version } : {}),
    });
  },

  async getPreviewDescriptor(
    fileId: string,
    version?: number
  ): Promise<StoragePreviewDescriptor> {
    return invokeNative<StoragePreviewDescriptor>('storage_get_preview_descriptor', {
      fileId,
      ...(version !== undefined ? { version } : {}),
    });
  },

  async trashFiles(fileIds: string[]): Promise<TrashFilesResult> {
    return invokeNative<TrashFilesResult>('storage_trash_files', {
      fileIds,
    });
  },

  async restoreFromTrash(fileIds: string[]): Promise<RestoreFromTrashResult> {
    return invokeNative<RestoreFromTrashResult>('storage_restore_from_trash', {
      fileIds,
    });
  },

  async purgeTrash(
    fileIds?: string[] | null,
    confirmOnlyCopy = false
  ): Promise<PurgeTrashResult> {
    return invokeNative<PurgeTrashResult>('storage_purge_trash', {
      ...(fileIds !== undefined ? { fileIds } : {}),
      confirmOnlyCopy,
    });
  },

  async exportLocalVaultBackupNative(
    includeEncryptedOnlyConfirm: boolean
  ): Promise<ExportDvbackupResult> {
    return invokeNative<ExportDvbackupResult>('storage_export_local_vault_backup_native', {
      includeEncryptedOnlyConfirm,
    });
  },

  async restoreFromLocalBackupNative(
    payload: RestoreFromLocalBackupPayload
  ): Promise<RestoreFromLocalBackupResult> {
    return invokeNative<RestoreFromLocalBackupResult>('restore_from_local_backup_native', {
      recoveryWords: payload.recoveryWords,
      targetVaultPolicy: payload.targetVaultPolicy,
      ...(payload.newMasterPassword !== undefined
        ? { newMasterPassword: payload.newMasterPassword }
        : {}),
    });
  },

  // --------------------------------------------------------------------
  // Fase 3 — Google Drive, Snapshots .dvss & Exclusão Segura de Original (11 cmds)
  // --------------------------------------------------------------------

  async connectGoogleDrive(consentAccepted: boolean): Promise<ConnectProviderResponse> {
    return invokeNative<ConnectProviderResponse>('storage_connect_google_drive', {
      consentAccepted,
    });
  },

  async disconnectProvider(
    provider: string,
    purgePendingQueue = false
  ): Promise<DisconnectProviderResponse> {
    return invokeNative<DisconnectProviderResponse>('storage_disconnect_provider', {
      provider,
      purgePendingQueue,
    });
  },

  async syncItems(
    options: { fileIds?: string[]; folderIds?: string[]; providers?: string[] } = {}
  ): Promise<SyncItemsResult> {
    return invokeNative<SyncItemsResult>('storage_sync_items', {
      ...(options.fileIds !== undefined ? { fileIds: options.fileIds } : {}),
      ...(options.folderIds !== undefined ? { folderIds: options.folderIds } : {}),
      ...(options.providers !== undefined ? { providers: options.providers } : {}),
    });
  },

  async resolveConflict(
    provider: string,
    resolution: ConflictResolutionStrategy
  ): Promise<ResolveConflictResult> {
    return invokeNative<ResolveConflictResult>('storage_resolve_conflict', {
      provider,
      resolution,
    });
  },

  async expireRetainedSnapshots(
    provider: string,
    keepLatestOnly = false
  ): Promise<ExpireRetainedSnapshotsResult> {
    return invokeNative<ExpireRetainedSnapshotsResult>('storage_expire_retained_snapshots', {
      provider,
      keepLatestOnly,
    });
  },

  async removeOriginalSource(
    fileId: string,
    confirmedCloudPropagation = false
  ): Promise<RemoveOriginalSourceResponse> {
    return invokeNative<RemoveOriginalSourceResponse>('storage_remove_original_source', {
      fileId,
      confirmedCloudPropagation,
    });
  },

  async relinkOriginalSourceNative(fileId: string): Promise<RelinkOriginalSourceResponse> {
    return invokeNative<RelinkOriginalSourceResponse>('storage_relink_original_source_native', {
      fileId,
    });
  },

  async restoreBeginGoogleDrive(consentAccepted: boolean): Promise<RestoreBeginResponse> {
    return invokeNative<RestoreBeginResponse>('restore_begin_google_drive', {
      consentAccepted,
    });
  },

  async restoreInspectRemoteSnapshot(sessionId: string): Promise<RemoteRestoreInspectionResult> {
    return invokeNative<RemoteRestoreInspectionResult>('restore_inspect_remote_snapshot', {
      sessionId,
    });
  },

  async restoreExecuteFromSession(payload: {
    sessionId: string;
    recoveryWords: string[];
    targetVaultPolicy: RestoreTargetPolicy;
    newMasterPassword?: string;
    selectedSnapshotId?: string;
  }): Promise<RemoteRestoreExecuteResult> {
    return invokeNative<RemoteRestoreExecuteResult>('restore_execute_from_session', {
      sessionId: payload.sessionId,
      recoveryWords: payload.recoveryWords,
      targetVaultPolicy: payload.targetVaultPolicy,
      ...(payload.newMasterPassword !== undefined
        ? { newMasterPassword: payload.newMasterPassword }
        : {}),
      ...(payload.selectedSnapshotId !== undefined
        ? { selectedSnapshotId: payload.selectedSnapshotId }
        : {}),
    });
  },

  async restoreCancelSession(sessionId: string): Promise<RestoreCancelResponse> {
    return invokeNative<RestoreCancelResponse>('restore_cancel_session', {
      sessionId,
    });
  },

  // --------------------------------------------------------------------
  // Fase 4 — Armazenamento Gerenciado ASPPIBRA (`asppibra_managed`, 2 cmds)
  // --------------------------------------------------------------------

  async connectAsppibraProvider(
    consentAccepted: boolean
  ): Promise<ConnectAsppibraProviderResponse> {
    return invokeNative<ConnectAsppibraProviderResponse>('storage_connect_asppibra_provider', {
      consentAccepted,
    });
  },

  async restoreBeginAsppibraProvider(
    consentAccepted: boolean,
    snapshotLabel?: string
  ): Promise<RestoreBeginAsppibraResponse> {
    return invokeNative<RestoreBeginAsppibraResponse>('restore_begin_asppibra_provider', {
      consentAccepted,
      ...(snapshotLabel !== undefined ? { snapshotLabel } : {}),
    });
  },

  // --------------------------------------------------------------------
  // Fase 5 — Volumes Externos para Blobs (3 cmds — Final do Storage v1)
  // --------------------------------------------------------------------

  async listVolumes(): Promise<VolumeInfo[]> {
    return invokeNative<VolumeInfo[]>('storage_list_volumes');
  },

  async rescanVolumes(): Promise<VolumeInfo[]> {
    return invokeNative<VolumeInfo[]>('storage_rescan_volumes');
  },

  async relocateBlobsNative(sourceVolumeId: string): Promise<RelocateBlobsResponse> {
    return invokeNative<RelocateBlobsResponse>('storage_relocate_blobs_native', {
      sourceVolumeId,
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
