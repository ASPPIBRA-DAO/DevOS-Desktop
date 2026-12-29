import type {
  ManagedPinRecord,
  IpfsDownloadResult,
  IpfsCidCustodyStatus,
  IpfsUnpinNativeResponse,
  PublicPublicationRecord,
  IpfsPublishPublicResponse,
  IpfsDownloadPublicResponse,
} from '../../../platform/tauri';

import { useState, useEffect, useCallback } from 'react';

import { IpfsBridge, isTauriDesktop } from '../../../platform/tauri';

export interface UseIpfsStorageReturn {
  files: ManagedPinRecord[];
  loadingFiles: boolean;
  uploading: boolean;
  downloading: boolean;
  verifying: boolean;
  unpinning: boolean;
  error: string | null;
  lastPublication: PublicPublicationRecord | null;
  lastDownloadResult: IpfsDownloadResult | null;
  custodyMap: Record<string, IpfsCidCustodyStatus>;
  refreshFiles: () => Promise<void>;
  publishPublic: (pin?: boolean, fileId?: string) => Promise<IpfsPublishPublicResponse>;
  downloadPublicNative: (
    cid: string,
    expectedSha256?: string
  ) => Promise<IpfsDownloadPublicResponse>;
  pinCid: (cid: string, recursive?: boolean) => Promise<void>;
  unpinCid: (
    cid: string,
    forceExternal?: boolean,
    confirmShared?: boolean
  ) => Promise<IpfsUnpinNativeResponse>;
  verifyCustody: (cid: string, expectedSha256?: string) => Promise<IpfsCidCustodyStatus>;
  clearError: () => void;
}

/**
 * Hook para gerenciamento de operações reais de publicação pública e pins do DevOS no IPFS.
 */
export function useIpfsStorage(): UseIpfsStorageReturn {
  const [files, setFiles] = useState<ManagedPinRecord[]>([]);
  const [loadingFiles, setLoadingFiles] = useState<boolean>(true);
  const [uploading, setUploading] = useState<boolean>(false);
  const [downloading, setDownloading] = useState<boolean>(false);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [unpinning, setUnpinning] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastPublication, setLastPublication] = useState<PublicPublicationRecord | null>(null);
  const [lastDownloadResult, setLastDownloadResult] = useState<IpfsDownloadResult | null>(null);
  const [custodyMap, setCustodyMap] = useState<Record<string, IpfsCidCustodyStatus>>({});

  const isDesktop = isTauriDesktop();

  const refreshFiles = useCallback(async () => {
    setLoadingFiles(true);
    try {
      if (isDesktop) {
        const managed = await IpfsBridge.listManagedPins();
        setFiles(managed);
      } else {
        setFiles([]);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingFiles(false);
    }
  }, [isDesktop]);

  useEffect(() => {
    refreshFiles();
  }, [refreshFiles]);

  const publishPublic = useCallback(
    async (pin = true, fileId?: string): Promise<IpfsPublishPublicResponse> => {
      setUploading(true);
      setError(null);
      try {
        const res = await IpfsBridge.publishPublic({ fileId, pin });
        if (!res.cancelled && res.publication) {
          setLastPublication(res.publication);
          await refreshFiles();
        }
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        throw err;
      } finally {
        setUploading(false);
      }
    },
    [refreshFiles]
  );

  const downloadPublicNative = useCallback(
    async (cid: string, expectedSha256?: string): Promise<IpfsDownloadPublicResponse> => {
      setDownloading(true);
      setError(null);
      try {
        const res = await IpfsBridge.downloadPublicNative({ cid, expectedSha256 });
        if (!res.cancelled && res.result) {
          setLastDownloadResult(res.result);
        }
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        throw err;
      } finally {
        setDownloading(false);
      }
    },
    []
  );

  const pinCid = useCallback(
    async (cid: string, recursive = true): Promise<void> => {
      setError(null);
      try {
        await IpfsBridge.pinCid({ cid, recursive });
        await refreshFiles();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        throw err;
      }
    },
    [refreshFiles]
  );

  const unpinCid = useCallback(
    async (
      cid: string,
      forceExternal = false,
      confirmShared = false
    ): Promise<IpfsUnpinNativeResponse> => {
      setUnpinning(true);
      setError(null);
      try {
        const res = await IpfsBridge.unpinCid({
          cid,
          recursive: true,
          force_external_unpin: forceExternal,
          confirm_shared_repo_unpin: confirmShared,
        });
        if (!res.cancelled) {
          await refreshFiles();
        }
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        throw err;
      } finally {
        setUnpinning(false);
      }
    },
    [refreshFiles]
  );

  const verifyCustody = useCallback(
    async (cid: string, expectedSha256?: string): Promise<IpfsCidCustodyStatus> => {
      setVerifying(true);
      setError(null);
      try {
        const status = await IpfsBridge.verifyCidCustody(cid, expectedSha256);
        setCustodyMap((prev) => ({ ...prev, [cid]: status }));
        return status;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        throw err;
      } finally {
        setVerifying(false);
      }
    },
    []
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    files,
    loadingFiles,
    uploading,
    downloading,
    verifying,
    unpinning,
    error,
    lastPublication,
    lastDownloadResult,
    custodyMap,
    refreshFiles,
    publishPublic,
    downloadPublicNative,
    pinCid,
    unpinCid,
    verifyCustody,
    clearError,
  };
}
