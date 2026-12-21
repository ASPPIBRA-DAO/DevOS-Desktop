import type { HostTelemetrySnapshot } from '../../../platform/tauri';

import { useRef, useState, useEffect, useCallback } from 'react';

import { SystemBridge, isTauriDesktop } from '../../../platform/tauri';

export interface HostTelemetryDataPoint {
  id: string;
  timestampMs: number;
  timestamp: string;
  cpuUsagePercent: number;
  memoryUsagePercent: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  diskUsagePercent: number;
  diskAvailableBytes: number;
  diskTotalBytes: number;
  nodeCpuPercent: number;
  nodeMemoryBytes: number;
  netRxBytesPerSec: number;
  netTxBytesPerSec: number;
  netTotalRxBytes: number;
  netTotalTxBytes: number;
  netConnected: boolean;
}

export interface UseHostTelemetryOptions {
  isNodeOnline?: boolean;
  pollIntervalMs?: number;
  paused?: boolean;
}

export interface UseHostTelemetryReturn {
  points: HostTelemetryDataPoint[];
  latest: HostTelemetrySnapshot | null;
  loading: boolean;
  error: string | null;
  isPreviewMode: boolean;
  clearHistory: () => void;
}

const DEFAULT_POLL_INTERVAL_MS = 3000;
const MAX_HISTORY_WINDOW_MS = 6 * 60 * 60 * 1000;
const MAX_BUFFER_POINTS = 7200;
const PREVIEW_SEED_COUNT = 24;

let sessionHostPoints: HostTelemetryDataPoint[] = [];
let sessionHostLatest: HostTelemetrySnapshot | null = null;

function formatTimestamp(ms: number): string {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
}

function sanitizeNonNegative(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function toHostDataPoint(snap: HostTelemetrySnapshot, seq: number): HostTelemetryDataPoint {
  const parsed = Date.parse(snap.sampled_at_utc);
  const timestampMs = Number.isFinite(parsed) ? parsed : Date.now();
  return {
    id: `host-${timestampMs}-${seq}`,
    timestampMs,
    timestamp: formatTimestamp(timestampMs),
    cpuUsagePercent: Math.min(100, sanitizeNonNegative(snap.cpu_usage_percent)),
    memoryUsagePercent: Math.min(100, sanitizeNonNegative(snap.memory_usage_percent)),
    memoryUsedBytes: sanitizeNonNegative(snap.memory_used_bytes),
    memoryTotalBytes: sanitizeNonNegative(snap.memory_total_bytes),
    diskUsagePercent: Math.min(100, sanitizeNonNegative(snap.disk_usage_percent)),
    diskAvailableBytes: sanitizeNonNegative(snap.disk_available_bytes),
    diskTotalBytes: sanitizeNonNegative(snap.disk_total_bytes),
    nodeCpuPercent: Math.min(100, sanitizeNonNegative(snap.node_cpu_percent)),
    nodeMemoryBytes: sanitizeNonNegative(snap.node_memory_bytes),
    netRxBytesPerSec: sanitizeNonNegative(snap.net_rx_bytes_per_sec),
    netTxBytesPerSec: sanitizeNonNegative(snap.net_tx_bytes_per_sec),
    netTotalRxBytes: sanitizeNonNegative(snap.net_total_rx_bytes),
    netTotalTxBytes: sanitizeNonNegative(snap.net_total_tx_bytes),
    netConnected: snap.net_connected ?? true,
  };
}

interface PreviewHostTotals {
  rxBytes: number;
  txBytes: number;
  uptimeSecs: number;
}

function buildPreviewHostSnapshot(
  stepIndex: number,
  timestampMs: number,
  isNodeOnline: boolean,
  intervalSecs: number,
  totals: PreviewHostTotals
): HostTelemetrySnapshot {
  const safeInterval = Math.max(0.5, intervalSecs);
  const cpuWave = Math.sin(stepIndex * 0.55) * 3.6 + Math.cos(stepIndex * 0.27) * 1.5;
  const cpuBase = isNodeOnline ? 20.0 : 14.2;
  const cpuUsagePercent = Math.min(100, Math.max(3.5, Number((cpuBase + cpuWave).toFixed(1))));

  const nodeCpuPercent = isNodeOnline
    ? Math.min(100, Math.max(0.8, Number((4.9 + Math.sin(stepIndex * 0.62) * 1.3).toFixed(1))))
    : 0;

  const memoryTotalBytes = 16 * 1024 * 1024 * 1024;
  const nodeMemoryBytes = isNodeOnline
    ? Math.round((151.4 + Math.sin(stepIndex * 0.4) * 3.8) * 1024 * 1024)
    : 0;
  const memoryUsedBytes = Math.round(
    (7.18 + (isNodeOnline ? 0.16 : 0) + Math.sin(stepIndex * 0.22) * 0.08) * 1024 * 1024 * 1024
  );
  const memoryUsagePercent = Number(((memoryUsedBytes / memoryTotalBytes) * 100).toFixed(1));

  const diskTotalBytes = 512 * 1024 * 1024 * 1024;
  const diskAvailableBytes = 218 * 1024 * 1024 * 1024;
  const diskUsagePercent = Number(
    (((diskTotalBytes - diskAvailableBytes) / diskTotalBytes) * 100).toFixed(1)
  );

  const rxBase = isNodeOnline ? 152 * 1024 : 56 * 1024;
  const txBase = isNodeOnline ? 64 * 1024 : 19 * 1024;
  const netRxBytesPerSec = Math.max(
    4096,
    Math.round(rxBase + Math.sin(stepIndex * 0.68) * 38 * 1024 + Math.cos(stepIndex * 0.31) * 14 * 1024)
  );
  const netTxBytesPerSec = Math.max(
    1536,
    Math.round(txBase + Math.cos(stepIndex * 0.59) * 16 * 1024)
  );

  totals.rxBytes += Math.max(0, Math.round(netRxBytesPerSec * safeInterval));
  totals.txBytes += Math.max(0, Math.round(netTxBytesPerSec * safeInterval));
  if (isNodeOnline) {
    totals.uptimeSecs += Math.max(1, Math.round(safeInterval));
  } else {
    totals.uptimeSecs = 0;
  }

  return {
    cpu_usage_percent: cpuUsagePercent,
    cpu_cores: 8,
    memory_used_bytes: memoryUsedBytes,
    memory_total_bytes: memoryTotalBytes,
    memory_usage_percent: memoryUsagePercent,
    disk_available_bytes: diskAvailableBytes,
    disk_total_bytes: diskTotalBytes,
    disk_usage_percent: diskUsagePercent,
    disk_mount_point: '/',
    disk_kind: 'SSD',
    node_pid: isNodeOnline ? 4821 : null,
    node_cpu_percent: nodeCpuPercent,
    node_memory_bytes: nodeMemoryBytes,
    node_uptime_secs: isNodeOnline ? totals.uptimeSecs : null,
    net_rx_bytes_per_sec: netRxBytesPerSec,
    net_tx_bytes_per_sec: netTxBytesPerSec,
    net_total_rx_bytes: totals.rxBytes,
    net_total_tx_bytes: totals.txBytes,
    net_interface_name: 'eth0',
    net_connected: true,
    os_name: 'Linux x86_64',
    sampled_at_utc: new Date(timestampMs).toISOString(),
  };
}

/**
 * Limpa o buffer circular de sessão da telemetria do host (uso em testes unitários).
 */
export function resetHostTelemetryHistoryForTest(): void {
  sessionHostPoints = [];
  sessionHostLatest = null;
}

/**
 * Hook de telemetria nativa do host (CPU, RAM, SSD/HD, processo IPFS e tráfego de rede do SO).
 */
export function useHostTelemetry(options?: UseHostTelemetryOptions): UseHostTelemetryReturn {
  const isNodeOnline = options?.isNodeOnline ?? false;
  const pollIntervalMs = options?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const paused = options?.paused ?? false;
  const isDesktop = isTauriDesktop();
  const isPreviewMode = !isDesktop;

  const [points, setPoints] = useState<HostTelemetryDataPoint[]>(() =>
    isPreviewMode ? [] : [...sessionHostPoints]
  );
  const [latest, setLatest] = useState<HostTelemetrySnapshot | null>(() =>
    isPreviewMode ? null : sessionHostLatest
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const inFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const seqRef = useRef<number>(0);
  const previewSeededRef = useRef<boolean>(false);
  const previewStepRef = useRef<number>(0);
  const prevNodeOnlineRef = useRef<boolean>(isNodeOnline);
  const previewTotalsRef = useRef<PreviewHostTotals>({
    rxBytes: 128 * 1024 * 1024,
    txBytes: 42 * 1024 * 1024,
    uptimeSecs: isNodeOnline ? 3720 : 0,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearHistory = useCallback(() => {
    sessionHostPoints = [];
    sessionHostLatest = null;
    previewSeededRef.current = false;
    if (mountedRef.current) {
      setPoints([]);
      setLatest(null);
    }
  }, []);

  const appendPreviewSample = useCallback(
    (onlineState: boolean, intervalSecs: number) => {
      previewStepRef.current += 1;
      seqRef.current += 1;
      const now = Date.now();
      const snap = buildPreviewHostSnapshot(
        previewStepRef.current,
        now,
        onlineState,
        intervalSecs,
        previewTotalsRef.current
      );
      const point = toHostDataPoint(snap, seqRef.current);
      const cutoff = point.timestampMs - MAX_HISTORY_WINDOW_MS;

      setPoints((prev) => {
        const next = prev.filter((p) => p.timestampMs >= cutoff);
        next.push(point);
        if (next.length > MAX_BUFFER_POINTS) {
          next.splice(0, next.length - MAX_BUFFER_POINTS);
        }
        return next;
      });
      setLatest(snap);
      setError(null);
    },
    []
  );

  useEffect(() => {
    if (!isPreviewMode || previewSeededRef.current) {
      return;
    }
    previewSeededRef.current = true;
    const intervalMs = pollIntervalMs > 0 ? pollIntervalMs : DEFAULT_POLL_INTERVAL_MS;
    const intervalSecs = Math.max(0.5, intervalMs / 1000);
    const now = Date.now();
    const seeded: HostTelemetryDataPoint[] = [];
    let lastSnap: HostTelemetrySnapshot | null = null;

    for (let i = PREVIEW_SEED_COUNT - 1; i >= 0; i -= 1) {
      previewStepRef.current += 1;
      seqRef.current += 1;
      const sampleTs = now - i * intervalMs;
      const snap = buildPreviewHostSnapshot(
        previewStepRef.current,
        sampleTs,
        isNodeOnline,
        intervalSecs,
        previewTotalsRef.current
      );
      lastSnap = snap;
      seeded.push(toHostDataPoint(snap, seqRef.current));
    }

    setPoints(seeded);
    setLatest(lastSnap);
  }, [isNodeOnline, isPreviewMode, pollIntervalMs]);

  const fetchSample = useCallback(async () => {
    if (paused) {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }

    if (!isDesktop) {
      const intervalSecs = Math.max(
        0.5,
        (pollIntervalMs > 0 ? pollIntervalMs : DEFAULT_POLL_INTERVAL_MS) / 1000
      );
      appendPreviewSample(isNodeOnline, intervalSecs);
      return;
    }

    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    if (mountedRef.current && sessionHostPoints.length === 0) {
      setLoading(true);
    }

    try {
      const snap = await SystemBridge.getHostTelemetry();
      seqRef.current += 1;
      const point = toHostDataPoint(snap, seqRef.current);
      const cutoff = point.timestampMs - MAX_HISTORY_WINDOW_MS;

      const pruned = sessionHostPoints.filter((p) => p.timestampMs >= cutoff);
      pruned.push(point);
      if (pruned.length > MAX_BUFFER_POINTS) {
        pruned.splice(0, pruned.length - MAX_BUFFER_POINTS);
      }

      sessionHostPoints = pruned;
      sessionHostLatest = snap;

      if (mountedRef.current) {
        setPoints([...sessionHostPoints]);
        setLatest(snap);
        setError(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (mountedRef.current) {
        setError(msg);
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [appendPreviewSample, isDesktop, isNodeOnline, paused, pollIntervalMs]);

  useEffect(() => {
    if (prevNodeOnlineRef.current === isNodeOnline) {
      return;
    }
    prevNodeOnlineRef.current = isNodeOnline;
    if (paused) {
      return;
    }
    if (!isDesktop) {
      appendPreviewSample(isNodeOnline, 0.5);
    } else {
      void fetchSample();
    }
  }, [appendPreviewSample, fetchSample, isDesktop, isNodeOnline, paused]);

  useEffect(() => {
    if (paused) {
      return undefined;
    }

    if (isDesktop) {
      void fetchSample();
    }

    if (pollIntervalMs <= 0) {
      return undefined;
    }

    const interval = setInterval(() => {
      void fetchSample();
    }, pollIntervalMs);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void fetchSample();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      clearInterval(interval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [fetchSample, isDesktop, paused, pollIntervalMs]);

  return {
    points,
    latest,
    loading,
    error,
    isPreviewMode,
    clearHistory,
  };
}
