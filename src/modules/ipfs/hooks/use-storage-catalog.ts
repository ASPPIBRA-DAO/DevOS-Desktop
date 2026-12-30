import type {
  VaultFileItem,
  ListFilesFilter,
  ScanRootsResult,
  StorageOverview,
  VaultFolderSummary,
  PublicPublicationItem,
  StorageActivityPeriod,
  StorageActivitySeries,
} from 'src/platform/tauri/storage/storage-bridge';

import { useState, useEffect, useCallback } from 'react';

import { StorageBridge } from 'src/platform/tauri/storage/storage-bridge';

/**
 * Hook reativo do catálogo local SQLCipher (DevOS Node — Fase 1B).
 * Reage automaticamente a `storage://catalog-updated` e limpa estado em `storage://vault-locked`.
 */
export function useStorageCatalog(initialPeriod: StorageActivityPeriod = 'Anual') {
  const [overview, setOverview] = useState<StorageOverview | null>(null);
  const [period, setPeriod] = useState<StorageActivityPeriod>(initialPeriod);
  const [activitySeries, setActivitySeries] = useState<StorageActivitySeries | null>(null);
  const [folders, setFolders] = useState<VaultFolderSummary[]>([]);
  const [files, setFiles] = useState<VaultFileItem[]>([]);
  const [totalFiles, setTotalFiles] = useState(0);
  const [publications, setPublications] = useState<PublicPublicationItem[]>([]);
  const [scanResult, setScanResult] = useState<ScanRootsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshOverview = useCallback(async () => {
    try {
      const [ov, series] = await Promise.all([
        StorageBridge.getOverview(),
        StorageBridge.getActivitySeries(period),
      ]);
      setOverview(ov);
      setActivitySeries(series);
      setError(null);
    } catch {
      // Cofre pode estar bloqueado no momento da montagem.
    }
  }, [period]);

  const refreshCatalog = useCallback(
    async (filter: ListFilesFilter = {}) => {
      setLoading(true);
      try {
        const [fList, filesPage, pubs] = await Promise.all([
          StorageBridge.listFolders(filter.folderId ?? null),
          StorageBridge.listFiles({ limit: 100, offset: 0, ...filter }),
          StorageBridge.listPublicPublications(),
        ]);
        setFolders(fList);
        setFiles(filesPage.items);
        setTotalFiles(filesPage.total);
        setPublications(pubs);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao carregar catálogo local.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const refreshAll = useCallback(
    async (filter: ListFilesFilter = {}) => {
      await Promise.all([refreshOverview(), refreshCatalog(filter)]);
    },
    [refreshCatalog, refreshOverview]
  );

  useEffect(() => {
    void refreshOverview();
  }, [refreshOverview]);

  useEffect(() => {
    let active = true;
    let unlistenCatalog: (() => void) | null = null;
    let unlistenLocked: (() => void) | null = null;

    Promise.all([
      StorageBridge.onCatalogUpdated(() => {
        if (!active) return;
        void refreshAll();
      }),
      StorageBridge.onVaultLocked(() => {
        if (!active) return;
        setOverview(null);
        setActivitySeries(null);
        setFolders([]);
        setFiles([]);
        setTotalFiles(0);
        setPublications([]);
        setScanResult(null);
      }),
    ])
      .then(([u1, u2]) => {
        if (!active) {
          u1();
          u2();
          return;
        }
        unlistenCatalog = u1;
        unlistenLocked = u2;
      })
      .catch(() => {
        // Ambiente sem runtime nativo ou listener indisponível.
      });

    return () => {
      active = false;
      unlistenCatalog?.();
      unlistenLocked?.();
    };
  }, [refreshAll]);

  const createFolder = useCallback(async (name: string, parentId?: string | null) => {
    const res = await StorageBridge.createFolder(name, parentId);
    await refreshAll({ folderId: parentId ?? undefined });
    return res;
  }, [refreshAll]);

  const deleteFolder = useCallback(
    async (folderId: string, recursiveToTrash = true) => {
      const res = await StorageBridge.deleteFolder(folderId, recursiveToTrash);
      await refreshAll();
      return res;
    },
    [refreshAll]
  );

  const pickRoots = useCallback(async () => StorageBridge.pickRootsNative(), []);

  const scanRoots = useCallback(async (maxDepth?: number) => {
    const res = await StorageBridge.scanRoots(maxDepth);
    setScanResult(res);
    return res;
  }, []);

  const importDiscovered = useCallback(
    async (folderId: string, discoveredIds: string[]) => {
      const res = await StorageBridge.importDiscovered(folderId, discoveredIds);
      await refreshAll({ folderId });
      return res;
    },
    [refreshAll]
  );

  const importFilesNative = useCallback(
    async (folderId: string) => {
      const res = await StorageBridge.importFilesNative(folderId);
      await refreshAll({ folderId });
      return res;
    },
    [refreshAll]
  );

  const toggleFavorite = useCallback(
    async (itemType: 'file' | 'folder', itemId: string, isFavorited: boolean) => {
      const res = await StorageBridge.toggleFavorite(itemType, itemId, isFavorited);
      await refreshCatalog();
      return res;
    },
    [refreshCatalog]
  );

  const renameItem = useCallback(
    async (itemType: 'file' | 'folder', itemId: string, newName: string) => {
      const res = await StorageBridge.renameItem(itemType, itemId, newName);
      await refreshCatalog();
      return res;
    },
    [refreshCatalog]
  );

  const moveItems = useCallback(
    async (fileIds: string[], folderIds: string[], targetFolderId: string) => {
      const res = await StorageBridge.moveItems(fileIds, folderIds, targetFolderId);
      await refreshCatalog();
      return res;
    },
    [refreshCatalog]
  );

  return {
    overview,
    period,
    setPeriod,
    activitySeries,
    folders,
    files,
    totalFiles,
    publications,
    scanResult,
    loading,
    error,
    refreshOverview,
    refreshCatalog,
    refreshAll,
    createFolder,
    deleteFolder,
    pickRoots,
    scanRoots,
    importDiscovered,
    importFilesNative,
    toggleFavorite,
    renameItem,
    moveItems,
  };
}
