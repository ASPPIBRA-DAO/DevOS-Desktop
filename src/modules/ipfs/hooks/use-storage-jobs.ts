import type {
  StorageJobItem,
  StorageProviderAlertEvent,
} from 'src/platform/tauri/storage/storage-bridge';

import { useState, useEffect, useCallback } from 'react';

import { StorageBridge } from 'src/platform/tauri/storage/storage-bridge';

/**
 * Hook reativo da fila cooperativa de jobs e alertas de integridade (DevOS Node — Fase 1B).
 */
export function useStorageJobs() {
  const [jobs, setJobs] = useState<StorageJobItem[]>([]);
  const [pausedQueue, setPausedQueue] = useState(false);
  const [alerts, setAlerts] = useState<StorageProviderAlertEvent[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [status, list] = await Promise.all([
        StorageBridge.getStatus(),
        StorageBridge.listJobs(false),
      ]);
      setPausedQueue(status.pausedQueue);
      setJobs(list);
    } catch {
      // Cofre pode estar bloqueado.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    let active = true;
    let unlistenProgress: (() => void) | null = null;
    let unlistenAlert: (() => void) | null = null;
    let unlistenLocked: (() => void) | null = null;

    Promise.all([
      StorageBridge.onJobProgress(() => {
        if (!active) return;
        void refresh();
      }),
      StorageBridge.onProviderAlert((alert) => {
        if (!active) return;
        setAlerts((prev) => [alert, ...prev].slice(0, 10));
      }),
      StorageBridge.onVaultLocked(() => {
        if (!active) return;
        setJobs([]);
        setAlerts([]);
        setPausedQueue(false);
      }),
    ])
      .then(([u1, u2, u3]) => {
        if (!active) {
          u1();
          u2();
          u3();
          return;
        }
        unlistenProgress = u1;
        unlistenAlert = u2;
        unlistenLocked = u3;
      })
      .catch(() => {
        // Ambiente sem runtime nativo.
      });

    return () => {
      active = false;
      unlistenProgress?.();
      unlistenAlert?.();
      unlistenLocked?.();
    };
  }, [refresh]);

  const pauseQueue = useCallback(async () => {
    const res = await StorageBridge.pauseQueue();
    setPausedQueue(res.paused);
    await refresh();
    return res;
  }, [refresh]);

  const resumeQueue = useCallback(async () => {
    const res = await StorageBridge.resumeQueue();
    setPausedQueue(res.paused);
    await refresh();
    return res;
  }, [refresh]);

  const cancelJob = useCallback(
    async (jobId: string) => {
      const res = await StorageBridge.cancelJob(jobId);
      await refresh();
      return res;
    },
    [refresh]
  );

  const retryJob = useCallback(
    async (jobId: string) => {
      const res = await StorageBridge.retryJob(jobId);
      await refresh();
      return res;
    },
    [refresh]
  );

  const verifyLocalIntegrity = useCallback(async () => {
    const res = await StorageBridge.verifyIntegrity('local');
    await refresh();
    return res;
  }, [refresh]);

  return {
    jobs,
    pausedQueue,
    alerts,
    loading,
    refresh,
    pauseQueue,
    resumeQueue,
    cancelJob,
    retryJob,
    verifyLocalIntegrity,
  };
}
