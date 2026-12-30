import fs from 'node:fs';
import React from 'react';
import path from 'node:path';
import { renderToString } from 'react-dom/server';
import { it, vi, expect, describe, beforeEach } from 'vitest';

import { currentEdition as cockpitEdition } from 'src/app/editions/edition.cockpit';

import { VaultBridge } from 'src/platform/tauri/vault/vault-bridge';
import { StorageBridge } from 'src/platform/tauri/storage/storage-bridge';

import { StorageVolumesPanel } from 'src/modules/ipfs/presentation/components/storage-volumes-panel';
import {
  CockpitIpfsView,
  CustodyStatusBadge,
  getCustodyBadgeMeta,
  IpfsStorageProviders,
  IpfsStorageOverviewCard,
} from 'src/modules/ipfs';

import { ipcHandlers } from './setup';

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

describe('Fase 1B — 3 Selos Honestos, StorageBridge (26 cmds) e Isolamento CockpitIpfsView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('impõe rigorosamente a taxonomia visual de 3 selos honestos (PLAIN_MANAGED jamais exibe "Protegido")', () => {
    const importedMeta = getCustodyBadgeMeta('IMPORTED_UNENCRYPTED');
    expect(importedMeta.label).toBe('Importado (Sem Criptografia)');
    expect(importedMeta.label.toLowerCase()).not.toContain('protegido');
    expect(importedMeta.tone).not.toBe('success');

    const localMeta = getCustodyBadgeMeta('PROTECTED_LOCAL');
    expect(localMeta.label).toBe('Protegido (Criptografado Local)');

    const syncedMeta = getCustodyBadgeMeta('PROTECTED_SYNCED');
    expect(syncedMeta.label).toBe('Protegido & Sincronizado');

    const importedHtml = renderToString(<CustodyStatusBadge badge="IMPORTED_UNENCRYPTED" />);
    expect(importedHtml).toContain('Importado (Sem Criptografia)');
    expect(importedHtml).not.toContain('Protegido');

    const localHtml = renderToString(<CustodyStatusBadge badge="PROTECTED_LOCAL" />);
    expect(localHtml).toContain('Protegido (Criptografado Local)');

    const syncedHtml = renderToString(<CustodyStatusBadge badge="PROTECTED_SYNCED" />);
    expect(syncedHtml).toContain('Protegido &amp; Sincronizado');
  });

  it('encaminha os 11 novos comandos IPC reais da Fase 1B via StorageBridge', async () => {
    const called: string[] = [];
    const register = (cmd: string, result: unknown) => {
      ipcHandlers.set(cmd, () => {
        called.push(cmd);
        return result;
      });
    };

    register('storage_get_overview', {
      totalFiles: 3,
      totalVersions: 5,
      totalManagedBytes: 2048,
      importedUnencryptedCount: 3,
      protectedLocalCount: 0,
      protectedSyncedCount: 0,
      trashedFilesCount: 0,
      activeJobsCount: 0,
      publicPublicationsCount: 1,
      categories: [],
    });
    register('storage_get_activity_series', { period: 'Anual', buckets: [] });
    register('storage_pick_roots_native', { cancelled: false, rootsAdded: 1 });
    register('storage_scan_roots', {
      rootsScanned: 1,
      discoveredItems: [],
      skippedSymlinks: 0,
      skippedReservedNames: 0,
      skippedCrossDevice: 0,
      skippedCloudPlaceholders: 0,
      skippedProtectedPaths: 0,
      skippedMaxDepth: 0,
      skippedSpecialFiles: 0,
    });
    register('storage_import_discovered', { cancelled: false, jobId: 'job-scan' });
    register('storage_toggle_favorite', { itemType: 'file', itemId: 'f1', isFavorited: true });
    register('storage_rename_item', { itemType: 'file', itemId: 'f1', newName: 'novo.pdf' });
    register('storage_move_items', {
      movedFilesCount: 1,
      movedFoldersCount: 0,
      targetFolderId: 'd1',
    });
    register('storage_list_file_versions', []);
    register('storage_delete_old_versions', {
      fileId: 'f1',
      deletedVersionsCount: 1,
      tombstonedObjectsCount: 1,
      keptVersionNumber: 2,
    });
    register('storage_list_public_publications', []);

    await StorageBridge.getOverview();
    await StorageBridge.getActivitySeries('Anual');
    await StorageBridge.pickRootsNative();
    await StorageBridge.scanRoots(64);
    await StorageBridge.importDiscovered('d1', ['disc-1']);
    await StorageBridge.toggleFavorite('file', 'f1', true);
    await StorageBridge.renameItem('file', 'f1', 'novo.pdf');
    await StorageBridge.moveItems(['f1'], [], 'd1');
    await StorageBridge.listFileVersions('f1');
    await StorageBridge.deleteOldVersions('f1', 1);
    await StorageBridge.listPublicPublications();

    expect(called).toEqual([
      'storage_get_overview',
      'storage_get_activity_series',
      'storage_pick_roots_native',
      'storage_scan_roots',
      'storage_import_discovered',
      'storage_toggle_favorite',
      'storage_rename_item',
      'storage_move_items',
      'storage_list_file_versions',
      'storage_delete_old_versions',
      'storage_list_public_publications',
    ]);
  });

  it('exibe agregados reais do catálogo SQLCipher nos cards de overview e provedores', () => {
    const providersHtml = renderToString(
      <IpfsStorageProviders managedLocalBytes={5 * 1024 * 1024} managedLocalFilesCount={2} />
    );
    expect(providersHtml).toContain('5.00 MB (2 arquivos)');

    const overviewHtml = renderToString(
      <IpfsStorageOverviewCard
        overview={{
          totalFiles: 2,
          totalVersions: 3,
          totalManagedBytes: 5 * 1024 * 1024,
          importedUnencryptedCount: 2,
          protectedLocalCount: 0,
          protectedSyncedCount: 0,
          trashedFilesCount: 0,
          activeJobsCount: 0,
          publicPublicationsCount: 0,
          categories: [
            { category: 'documents', filesCount: 2, totalBytes: 5 * 1024 * 1024 },
          ],
        }}
      />
    );
    expect(overviewHtml).toContain('5.00 MB catalogados (2 arquivos)');
    expect(overviewHtml).toContain('2 sem criptografia');
  });

  it('mantém CockpitIpfsView 100% isolado de storage-bridge e roteado em /devos/ipfs no Cockpit', () => {
    const sourcePath = path.resolve(
      process.cwd(),
      'src/modules/ipfs/presentation/views/cockpit-ipfs-view.tsx'
    );
    const source = fs.readFileSync(sourcePath, 'utf-8');
    expect(source).not.toMatch(/from\s+['"].*storage-bridge/);
    expect(source).not.toContain('storage-bridge');
    expect(source).not.toContain('useStorageCatalog');
    expect(source).not.toContain('useStorageJobs');

    const cockpitIpfsRoute = cockpitEdition.routes.find((r) => r.path === '/devos/ipfs');
    expect(cockpitIpfsRoute?.component).toBe(CockpitIpfsView);

    const cockpitInfraRoute = cockpitEdition.routes.find((r) => r.path === '/devos/infrastructure');
    expect(cockpitInfraRoute).toBeDefined();

    const html = renderToString(<CockpitIpfsView />);
    expect(html).toContain('Cockpit Isolado');
    expect(html).toContain('Kubo &amp; Pinagens (Admin)');
  });
});

describe('Fase 2 — StorageBridge / VaultBridge (39 cmds), Preview Seguro e Higiene de Recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('encaminha os 13 novos comandos IPC reais da Fase 2 (8 storage/restore + 5 vault recovery)', async () => {
    const called: string[] = [];
    const register = (cmd: string, result: unknown) => {
      ipcHandlers.set(cmd, () => {
        called.push(cmd);
        return result;
      });
    };

    register('storage_encrypt_items', { jobId: 'enc-1' });
    register('storage_export_file_native', { cancelled: false, bytesWritten: 1024 });
    register('storage_get_preview_descriptor', {
      mode: 'protocol',
      previewUrl: 'devos-preview://0123456789abcdef',
      expiresUtc: '2026-12-30T00:00:00Z',
      mimeType: 'text/plain; charset=utf-8',
    });
    register('storage_trash_files', { trashedCount: 1 });
    register('storage_restore_from_trash', { restoredCount: 1 });
    register('storage_purge_trash', {
      purgedFilesCount: 1,
      tombstonedObjectsCount: 1,
      deferredByRetention: 0,
    });
    register('storage_export_local_vault_backup_native', {
      cancelled: false,
      exported: true,
      exportedObjectsCount: 2,
      skippedPlainCount: 0,
    });
    register('restore_from_local_backup_native', {
      cancelled: false,
      restoredVaultId: 'v-1',
      restoredFilesCount: 2,
      markedUnlinkedRestored: true,
    });
    register('vault_generate_storage_recovery_key', {
      sessionId: 's-1',
      words: Array.from({ length: 24 }, (_, i) => `word${i}`),
      kitMetadata: {
        vaultId: 'v-1',
        createdUtc: '2026-12-30T00:00:00Z',
        ttlSeconds: 300,
        kdf: 'HKDF-SHA256-BIP39-ENTROPY-V1',
        cipher: 'AES-256-GCM',
      },
    });
    register('vault_confirm_storage_recovery_key', { confirmed: true });
    register('vault_begin_recovery_key_rotation', {
      rotationId: 'r-1',
      words: Array.from({ length: 24 }, (_, i) => `new${i}`),
    });
    register('vault_confirm_recovery_key_rotation', {
      status: 'activated',
      recoveryConfirmed: true,
    });
    register('vault_cancel_recovery_key_rotation', { cancelled: true });

    await StorageBridge.encryptItems(['f1'], []);
    await StorageBridge.exportFileNative('f1', 1);
    const previewDesc = await StorageBridge.getPreviewDescriptor('f1');
    expect('textContent' in previewDesc).toBe(false);
    await StorageBridge.trashFiles(['f1']);
    await StorageBridge.restoreFromTrash(['f1']);
    await StorageBridge.purgeTrash(['f1'], true);
    await StorageBridge.exportLocalVaultBackupNative(true);
    await StorageBridge.restoreFromLocalBackupNative({
      recoveryWords: Array.from({ length: 24 }, () => 'abandon'),
      targetVaultPolicy: 'replace_storage_only',
    });

    await VaultBridge.generateStorageRecoveryKey('MasterPassword!2026');
    await VaultBridge.confirmStorageRecoveryKey('s-1', [{ index: 0, word: 'word0' }]);
    await VaultBridge.beginRecoveryKeyRotation('MasterPassword!2026');
    await VaultBridge.confirmRecoveryKeyRotation('r-1', [{ index: 0, word: 'new0' }]);
    await VaultBridge.cancelRecoveryKeyRotation('r-1');

    expect(called).toEqual([
      'storage_encrypt_items',
      'storage_export_file_native',
      'storage_get_preview_descriptor',
      'storage_trash_files',
      'storage_restore_from_trash',
      'storage_purge_trash',
      'storage_export_local_vault_backup_native',
      'restore_from_local_backup_native',
      'vault_generate_storage_recovery_key',
      'vault_confirm_storage_recovery_key',
      'vault_begin_recovery_key_rotation',
      'vault_confirm_recovery_key_rotation',
      'vault_cancel_recovery_key_rotation',
    ]);
  });

  it('garante higiene efêmera de use-storage-restore (zero localStorage/sessionStorage/textContent)', () => {
    const hookSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/modules/ipfs/hooks/use-storage-restore.ts'),
      'utf-8'
    );
    expect(hookSrc).not.toContain('localStorage');
    expect(hookSrc).not.toContain('sessionStorage');
    expect(hookSrc).toContain('onVaultLocked');
    expect(hookSrc).toContain('wipeWordsArray');

    const contractsSrc = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/platform/tauri/storage/contracts/storage-contracts.ts'
      ),
      'utf-8'
    );
    expect(contractsSrc).not.toMatch(/textContent\??:/);
  });
});

describe('Fase 3 — Google Drive, Single-Writer .dvss, Restauração Remota e Original (50 cmds)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('encaminha os 11 novos comandos IPC reais da Fase 3 via StorageBridge', async () => {
    const called: string[] = [];
    const register = (cmd: string, result: unknown) => {
      ipcHandlers.set(cmd, () => {
        called.push(cmd);
        return result;
      });
    };

    register('storage_connect_google_drive', {
      connected: true,
      accountHint: 'op***@asppibra.org',
    });
    register('storage_disconnect_provider', {
      disconnected: true,
      softDisabled: true,
    });
    register('storage_sync_items', {
      syncedObjectsCount: 2,
      snapshotId: 'snap-1',
      snapshotSeq: 1,
      conflictDetected: false,
      conflictCode: null,
    });
    register('storage_resolve_conflict', {
      resolved: true,
      resolution: 'adopt_remote',
      backupId: 'bak-pre-adopt',
      snapshotId: 'snap-2',
    });
    register('storage_expire_retained_snapshots', {
      expiredSnapshotsCount: 1,
      queuedDeletionsCount: 1,
    });
    register('storage_remove_original_source', {
      removed: true,
      warning: undefined,
    });
    register('storage_relink_original_source_native', {
      cancelled: false,
      linked: true,
    });
    register('restore_begin_google_drive', {
      sessionId: 'rs-1',
      accountHint: 'op***@asppibra.org',
    });
    register('restore_inspect_remote_snapshot', {
      vaultId: 'v-1',
      snapshotId: 'snap-2',
      snapshotSeq: 2,
      writerDeviceHint: 'abc12345...',
      writerLeaseEpoch: 1,
      createdUtc: '2026-12-30T00:00:00Z',
      existingLocalWalletsOrDids: false,
      candidates: [],
    });
    register('restore_execute_from_session', {
      restoredVaultId: 'v-1',
      restoredFilesCount: 2,
      markedUnlinkedRestored: true,
      downloadJobId: null,
    });
    register('restore_cancel_session', { cleared: true });

    await StorageBridge.connectGoogleDrive(true);
    await StorageBridge.disconnectProvider('google_drive', false);
    await StorageBridge.syncItems({ providers: ['google_drive'] });
    await StorageBridge.resolveConflict('google_drive', 'adopt_remote');
    await StorageBridge.expireRetainedSnapshots('google_drive', false);
    await StorageBridge.removeOriginalSource('f1', true);
    await StorageBridge.relinkOriginalSourceNative('f1');
    await StorageBridge.restoreBeginGoogleDrive(true);
    await StorageBridge.restoreInspectRemoteSnapshot('rs-1');
    await StorageBridge.restoreExecuteFromSession({
      sessionId: 'rs-1',
      recoveryWords: Array.from({ length: 24 }, () => 'abandon'),
      targetVaultPolicy: 'clean',
      newMasterPassword: 'NewMasterPassword!2026',
    });
    await StorageBridge.restoreCancelSession('rs-1');

    expect(called).toEqual([
      'storage_connect_google_drive',
      'storage_disconnect_provider',
      'storage_sync_items',
      'storage_resolve_conflict',
      'storage_expire_retained_snapshots',
      'storage_remove_original_source',
      'storage_relink_original_source_native',
      'restore_begin_google_drive',
      'restore_inspect_remote_snapshot',
      'restore_execute_from_session',
      'restore_cancel_session',
    ]);
  });

  it('exibe estado real de conexão do Google Drive no IpfsStorageProviders', () => {
    const html = renderToString(
      <IpfsStorageProviders
        googleDriveConnected
        googleDriveAccountHint="op***@asppibra.org"
      />
    );
    expect(html).toContain('Conectado (op***@asppibra.org)');
  });
});

describe('Fase 4 — Armazenamento Gerenciado ASPPIBRA (52 cmds) & Isolamento', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('encaminha os 2 novos comandos IPC reais da Fase 4 via StorageBridge', async () => {
    const called: string[] = [];
    ipcHandlers.set('storage_connect_asppibra_provider', () => {
      called.push('storage_connect_asppibra_provider');
      return {
        connected: true,
        accountHint: 'cl***@asppibra.org',
        quotaBytes: 53687091200,
      };
    });
    ipcHandlers.set('restore_begin_asppibra_provider', () => {
      called.push('restore_begin_asppibra_provider');
      return { sessionId: 'asp-rs-1' };
    });

    const connected = await StorageBridge.connectAsppibraProvider(true);
    expect(connected.connected).toBe(true);
    expect(connected.accountHint).toBe('cl***@asppibra.org');

    const begun = await StorageBridge.restoreBeginAsppibraProvider(true, 'snap-latest');
    expect(begun.sessionId).toBe('asp-rs-1');

    expect(called).toEqual([
      'storage_connect_asppibra_provider',
      'restore_begin_asppibra_provider',
    ]);
  });

  it('renderiza card ASPPIBRA Gerenciado sem campo de token Pinata e mantém CockpitIpfsView isolado', () => {
    const html = renderToString(
      <IpfsStorageProviders
        asppibraConnected
        asppibraAccountHint="cl***@asppibra.org"
        asppibraQuotaBytes={50 * 1024 * 1024 * 1024}
      />
    );
    expect(html).toContain('ASPPIBRA Gerenciado / IPFS');
    expect(html).toContain('Conectado (cl***@asppibra.org)');
    expect(html.toLowerCase()).not.toContain('pinata');
    expect(html).not.toContain('<input');

    const cockpitHtml = renderToString(<CockpitIpfsView />);
    expect(cockpitHtml).toContain('Cockpit Isolado');
    expect(cockpitHtml).not.toContain('ASPPIBRA Gerenciado');
  });
});

describe('Fase 5 — Volumes Externos (55 cmds — Final do Storage v1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('encaminha os 3 novos comandos IPC reais da Fase 5 via StorageBridge', async () => {
    const called: string[] = [];
    const sampleVolumes = [
      {
        id: 'internal',
        label: 'Armazenamento Interno',
        rootPath: '/var/lib/devos/store',
        fsType: 'ext4',
        state: 'ONLINE',
        blobCount: 2,
        usedBytes: 4096,
        isInternal: true,
      },
      {
        id: 'ext-1',
        label: 'Pendrive Campo',
        rootPath: '/mnt/usb',
        fsType: 'vfat',
        maxFileBytes: 4_294_967_295,
        state: 'OFFLINE_VOLUME',
        blobCount: 1,
        usedBytes: 1024,
        isInternal: false,
      },
    ];

    ipcHandlers.set('storage_list_volumes', () => {
      called.push('storage_list_volumes');
      return sampleVolumes;
    });
    ipcHandlers.set('storage_rescan_volumes', () => {
      called.push('storage_rescan_volumes');
      return sampleVolumes;
    });
    ipcHandlers.set('storage_relocate_blobs_native', () => {
      called.push('storage_relocate_blobs_native');
      return { cancelled: false, jobId: 'job-reloc-1' };
    });

    const listed = await StorageBridge.listVolumes();
    expect(listed).toHaveLength(2);
    const rescanned = await StorageBridge.rescanVolumes();
    expect(rescanned[1].state).toBe('OFFLINE_VOLUME');
    const reloc = await StorageBridge.relocateBlobsNative('internal');
    expect(reloc.jobId).toBe('job-reloc-1');

    expect(called).toEqual([
      'storage_list_volumes',
      'storage_rescan_volumes',
      'storage_relocate_blobs_native',
    ]);
  });

  it('renderiza estados honestos Online, Volume Offline e Limite FAT32 no StorageVolumesPanel', () => {
    const html = renderToString(
      <StorageVolumesPanel
        volumes={[
          {
            id: 'internal',
            label: 'Interno DevOS',
            rootPath: '/internal',
            fsType: 'ext4',
            state: 'ONLINE',
            blobCount: 3,
            usedBytes: 2 * 1024 * 1024,
            isInternal: true,
          },
          {
            id: 'ext-fat',
            label: 'Pendrive FAT32',
            rootPath: '/mnt/fat',
            fsType: 'vfat',
            maxFileBytes: 4_294_967_295,
            state: 'OFFLINE_VOLUME',
            blobCount: 1,
            usedBytes: 512 * 1024,
            isInternal: false,
          },
        ]}
      />
    );
    expect(html).toContain('Interno DevOS');
    expect(html).toContain('Online');
    expect(html).toContain('Pendrive FAT32');
    expect(html).toContain('Volume Offline');
    expect(html).toContain('Limite FAT32 (4 GB)');
    expect(html).toContain('Externo (Apenas Blobs)');

    const cockpitHtml = renderToString(<CockpitIpfsView />);
    expect(cockpitHtml).not.toContain('Volumes de Armazenamento');
  });
});
