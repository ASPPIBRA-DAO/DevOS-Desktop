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
const PREVIEW_SEED_COUNT = 24;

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

interface PreviewBandwidthTotals {
  inBytes: number;
  outBytes: number;
}

function buildPreviewBandwidthStats(
  stepIndex: number,
  timestampMs: number,
  intervalSecs: number,
  totals: PreviewBandwidthTotals
): IpfsBandwidthStats {
  const safeInterval = Math.max(0.5, intervalSecs);
  const signalingIn = Math.max(
    512,
    Math.round(14 * 1024 + Math.sin(stepIndex * 0.58) * 5 * 1024)
  );
  const bitswapIn = Math.max(
    2048,
    Math.round(92 * 1024 + Math.cos(stepIndex * 0.46) * 34 * 1024)
  );
  const rateIn = signalingIn + bitswapIn;

  const signalingOut = Math.max(
    384,
    Math.round(9 * 1024 + Math.cos(stepIndex * 0.52) * 3 * 1024)
  );
  const bitswapOut = Math.max(
    1024,
    Math.round(44 * 1024 + Math.sin(stepIndex * 0.41) * 16 * 1024)
  );
  const rateOut = signalingOut + bitswapOut;

  totals.inBytes += Math.max(0, Math.round(rateIn * safeInterval));
  totals.outBytes += Math.max(0, Math.round(rateOut * safeInterval));

  return {
    total_in_bytes: totals.inBytes,
    total_out_bytes: totals.outBytes,
    rate_in_bytes_per_sec: rateIn,
    rate_out_bytes_per_sec: rateOut,
    bitswap_rate_in_bytes_per_sec: bitswapIn,
    bitswap_rate_out_bytes_per_sec: bitswapOut,
    signaling_rate_in_bytes_per_sec: signalingIn,
    signaling_rate_out_bytes_per_sec: signalingOut,
    sampled_at_utc: new Date(timestampMs).toISOString(),
  };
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
 * Mantém buffer circular em nível de sessão (até 6 horas / 7.200 amostras) no Desktop
 * e série interativa monotônica no modo preview web.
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
  const previewSeededRef = useRef<boolean>(false);
  const previewStepRef = useRef<number>(0);
  const previewTotalsRef = useRef<PreviewBandwidthTotals>({
    inBytes: 18 * 1024 * 1024,
    outBytes: 7 * 1024 * 1024,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearHistory = useCallback(() => {
    sessionPoints = [];
    sessionLatest = null;
    previewSeededRef.current = false;
    if (mountedRef.current) {
      setPoints([]);
      setLatest(null);
    }
  }, []);

  useEffect(() => {
    if (!isPreviewMode) {
      return;
    }
    if (!isOnline) {
      previewSeededRef.current = false;
      return;
    }
    if (previewSeededRef.current) {
      return;
    }
    previewSeededRef.current = true;

    const intervalMs = pollIntervalMs > 0 ? pollIntervalMs : DEFAULT_POLL_INTERVAL_MS;
    const intervalSecs = Math.max(0.5, intervalMs / 1000);
    const now = Date.now();
    const seeded: BandwidthDataPoint[] = [];
    let lastStats: IpfsBandwidthStats | null = null;

    for (let i = PREVIEW_SEED_COUNT - 1; i >= 0; i -= 1) {
      previewStepRef.current += 1;
      seqRef.current += 1;
      const sampleTs = now - i * intervalMs;
      const stats = buildPreviewBandwidthStats(
        previewStepRef.current,
        sampleTs,
        intervalSecs,
        previewTotalsRef.current
      );
      lastStats = stats;
      seeded.push(toBandwidthDataPoint(stats, seqRef.current));
    }

    setPoints(seeded);
    setLatest(lastStats);
  }, [isOnline, isPreviewMode, pollIntervalMs]);

  const fetchSample = useCallback(async () => {
    if (!isOnline || paused) {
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
      previewStepRef.current += 1;
      seqRef.current += 1;
      const stats = buildPreviewBandwidthStats(
        previewStepRef.current,
        Date.now(),
        intervalSecs,
        previewTotalsRef.current
      );
      const point = toBandwidthDataPoint(stats, seqRef.current);
      const cutoff = point.timestampMs - MAX_HISTORY_WINDOW_MS;

      setPoints((prev) => {
        const next = prev.filter((p) => p.timestampMs >= cutoff);
        next.push(point);
        if (next.length > MAX_BUFFER_POINTS) {
          next.splice(0, next.length - MAX_BUFFER_POINTS);
        }
        return next;
      });
      setLatest(stats);
      setError(null);
      setMetricsDisabled(false);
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
  }, [isDesktop, isOnline, paused, pollIntervalMs]);

  useEffect(() => {
    if (!isOnline || paused) {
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
  }, [fetchSample, isDesktop, isOnline, paused, pollIntervalMs]);

  return {
    points,
    latest,
    loading,
    error,
    metricsDisabled,
    isPreviewMode,
    clearHistory,
  };
}
