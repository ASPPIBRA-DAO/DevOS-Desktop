import { useRef, useState, useEffect, useCallback } from 'react';

import {
  IpfsBridge,
  isTauriDesktop,
  type IpfsSwarmPeer,
  type IpfsSwarmPeersSnapshot,
} from 'src/platform/tauri';

// ----------------------------------------------------------------------

export interface UseIpfsSwarmPeersOptions {
  enabled: boolean;
  pollIntervalMs?: number;
}

export interface UseIpfsSwarmPeersResult {
  snapshot: IpfsSwarmPeersSnapshot | null;
  peers: IpfsSwarmPeer[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  lastUpdatedMs: number | null;
  refresh: () => Promise<void>;
}

export function useIpfsSwarmPeers({
  enabled,
  pollIntervalMs = 5000,
}: UseIpfsSwarmPeersOptions): UseIpfsSwarmPeersResult {
  const [snapshot, setSnapshot] = useState<IpfsSwarmPeersSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);

  const inFlightRef = useRef(false);
  const isMountedRef = useRef(true);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchPeers = useCallback(async () => {
    if (!enabled || !isTauriDesktop() || inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    if (isMountedRef.current) {
      if (!hasLoadedOnceRef.current) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
    }

    try {
      const nextSnapshot = await IpfsBridge.getSwarmPeers();
      if (!isMountedRef.current) {
        return;
      }
      hasLoadedOnceRef.current = true;
      setSnapshot(nextSnapshot);
      setError(null);
      setLastUpdatedMs(nextSnapshot.collected_at_ms || Date.now());
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Falha ao consultar peers conectados no enxame.';
      setError(message);
    } finally {
      inFlightRef.current = false;
      if (isMountedRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      hasLoadedOnceRef.current = false;
      setSnapshot(null);
      setError(null);
      setIsLoading(false);
      setIsRefreshing(false);
      setLastUpdatedMs(null);
      return undefined;
    }

    if (!isTauriDesktop()) {
      return undefined;
    }

    void fetchPeers();
    const timer = window.setInterval(() => {
      void fetchPeers();
    }, pollIntervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [enabled, pollIntervalMs, fetchPeers]);

  return {
    snapshot,
    peers: snapshot?.peers ?? [],
    isLoading,
    isRefreshing,
    error,
    lastUpdatedMs,
    refresh: fetchPeers,
  };
}
