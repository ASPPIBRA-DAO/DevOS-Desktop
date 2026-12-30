import fs from 'node:fs';
import React from 'react';
import path from 'node:path';
import { renderToString } from 'react-dom/server';
import { it, vi, expect, describe, beforeEach } from 'vitest';

import { currentEdition as cockpitEdition } from 'src/app/editions/edition.cockpit';

import { StorageBridge } from 'src/platform/tauri/storage/storage-bridge';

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
