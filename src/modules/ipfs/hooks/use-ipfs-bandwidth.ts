import type { IpfsBandwidthStats } from '../../../platform/tauri';

import { useRef, useState, useEffect, useCallback } from 'react';

import { IpfsBridge, isTauriDesktop } from '../../../platform/tauri';

export interface BandwidthDataPoint {
  id: string;
  timestampMs: number;
  timestamp: string;
  inBytesPerSec: number;
  outBytesPerSec: number;
  signalingInBytesPerSec: number;
  filesInBytesPerSec: number;
  totalInBytes: number;
  totalOutBytes: number;
}

export interface UseIpfsBandwidthOptions {
  pollIntervalMs?: number;
  paused?: boolean;
}

export interface UseIpfsBandwidthReturn {
  points: BandwidthDataPoint[];
  latest: IpfsBandwidthStats | null;
  loading: boolean;
  error: string | null;
  metricsDisabled: boolean;
  isPreviewMode: boolean;
  clearHistory: () => void;
}

const DEFAULT_POLL_INTERVAL_MS = 3000;
const MAX_HISTORY_WINDOW_MS = 6 * 60 * 60 * 1000;
const MAX_BUFFER_POINTS = 7200;

let sessionPoints: BandwidthDataPoint[] = [];
let sessionLatest: IpfsBandwidthStats | null = null;

function formatTimestamp(ms: number): string {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
}

function toBandwidthDataPoint(stats: IpfsBandwidthStats, seq: number): BandwidthDataPoint {
  const parsed = Date.parse(stats.sampled_at_utc);
  const timestampMs = Number.isFinite(parsed) ? parsed : Date.now();
  return {
    id: `bw-${timestampMs}-${seq}`,
    timestampMs,
    timestamp: formatTimestamp(timestampMs),
    inBytesPerSec: stats.rate_in_bytes_per_sec,
    outBytesPerSec: stats.rate_out_bytes_per_sec,
    signalingInBytesPerSec: stats.signaling_rate_in_bytes_per_sec,
    filesInBytesPerSec: stats.bitswap_rate_in_bytes_per_sec,
    totalInBytes: stats.total_in_bytes,
    totalOutBytes: stats.total_out_bytes,
  };
}

function isBandwidthMetricsDisabledError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('bandwidth metrics') ||
    lower.includes('disablebandwidthmetrics') ||
    (lower.includes('bandwidth') && lower.includes('disabled'))
  );
}

/**
 * Limpa o buffer circular de sessão (uso exclusivo em testes unitários).
 */
export function resetIpfsBandwidthHistoryForTest(): void {
  sessionPoints = [];
  sessionLatest = null;
}

/**
 * Hook de telemetria real de largura de banda P2P do Kubo (`/api/v0/stats/bw`).
 * Mantém buffer circular em nível de sessão (até 6 horas / 7.200 amostras) sem dados sintéticos.
 */
export function useIpfsBandwidth(
  isOnline: boolean,
  options?: UseIpfsBandwidthOptions
): UseIpfsBandwidthReturn {
  const pollIntervalMs = options?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const paused = options?.paused ?? false;
  const isDesktop = isTauriDesktop();
  const isPreviewMode = !isDesktop;

  const [points, setPoints] = useState<BandwidthDataPoint[]>(() =>
    isPreviewMode ? [] : [...sessionPoints]
  );
  const [latest, setLatest] = useState<IpfsBandwidthStats | null>(() =>
    isPreviewMode ? null : sessionLatest
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [metricsDisabled, setMetricsDisabled] = useState<boolean>(false);

  const inFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const seqRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearHistory = useCallback(() => {
    sessionPoints = [];
    sessionLatest = null;
    if (mountedRef.current) {
      setPoints([]);
      setLatest(null);
    }
  }, []);

  const fetchSample = useCallback(async () => {
    if (!isDesktop || !isOnline || paused) {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    if (mountedRef.current && sessionPoints.length === 0) {
      setLoading(true);
    }

    try {
      const stats = await IpfsBridge.getBandwidthStats();
      seqRef.current += 1;
      const point = toBandwidthDataPoint(stats, seqRef.current);
      const cutoff = point.timestampMs - MAX_HISTORY_WINDOW_MS;

      const pruned = sessionPoints.filter((p) => p.timestampMs >= cutoff);
      pruned.push(point);
      if (pruned.length > MAX_BUFFER_POINTS) {
        pruned.splice(0, pruned.length - MAX_BUFFER_POINTS);
      }

      sessionPoints = pruned;
      sessionLatest = stats;

      if (mountedRef.current) {
        setPoints([...sessionPoints]);
        setLatest(stats);
        setError(null);
        setMetricsDisabled(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (mountedRef.current) {
        setError(msg);
        setMetricsDisabled(isBandwidthMetricsDisabledError(msg));
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [isDesktop, isOnline, paused]);

  useEffect(() => {
    if (!isDesktop || !isOnline || paused) {
      return undefined;
    }

    void fetchSample();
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
  }, [fetchSample, isDesktop, isOnline, paused, pollIntervalMs]);

  return {
    points: isPreviewMode ? [] : points,
    latest: isPreviewMode ? null : latest,
    loading,
    error,
    metricsDisabled,
    isPreviewMode,
    clearHistory,
  };
}
