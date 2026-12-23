import type { BandwidthDataPoint } from '../../hooks/use-ipfs-bandwidth';
import type { HostTelemetryDataPoint } from '../../hooks/use-host-telemetry';
import type { IpfsBandwidthStats, HostTelemetrySnapshot } from 'src/platform/tauri';

import { varAlpha } from 'minimal-shared/utils';
import React, { useId, useRef, useMemo, useState } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme, keyframes, useColorScheme } from '@mui/material/styles';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------
// Tipos públicos do monitor de telemetria do sistema & rede (Padrão Infra)
// ----------------------------------------------------------------------

export type TimeframeOption = '5m' | '15m' | '1h' | '6h';
export type ViewModeOption = 'simple' | 'technical' | 'machine';

export interface IPFSBandwidthChartProps {
  /** Amostras reais coletadas de /api/v0/stats/bw */
  samples?: BandwidthDataPoint[];
  /** Última amostra bruta consolidada do Kubo */
  latestStats?: IpfsBandwidthStats | null;
  /** Série temporal de telemetria nativa do host (CPU, RAM, Disco, Rede SO) */
  hostSamples?: HostTelemetryDataPoint[];
  /** Último snapshot nativo do host */
  latestHost?: HostTelemetrySnapshot | null;
  /** Erro eventual na coleta de telemetria do host */
  hostError?: string | null;
  /** Mensagem de erro de telemetria P2P, quando houver */
  metricsError?: string | null;
  /** Indica se Swarm.DisableBandwidthMetrics está ativo no Kubo */
  metricsDisabled?: boolean;
  /** Mantido por compatibilidade retroativa de contrato */
  isPreviewMode?: boolean;
  /** Quantidade de pares P2P conectados */
  peerCount?: number;
  /** Tamanho atual do repositório local em bytes */
  repoSizeBytes?: number;
  /** Mantido para compatibilidade de interface */
  hostedStorageGb?: number;
  /** Indica se o daemon IPFS local está online */
  isNodeOnline?: boolean;
  /** Controla externamente se a telemetria ao vivo está ativa */
  isLive?: boolean;
  initialTimeframe?: TimeframeOption;
  initialMode?: ViewModeOption;
}

type StatusTone = 'success' | 'warning' | 'error';

interface HeaderStatusBadge {
  label: string;
  tone: StatusTone;
  pulse: boolean;
}

type Point2D = { x: number; y: number };

// ----------------------------------------------------------------------
// Constantes e utilitários matemáticos
// ----------------------------------------------------------------------

const KB = 1024;
const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;
const TB = 1024 * 1024 * 1024 * 1024;

const TIMEFRAME_WINDOW_MS: Record<TimeframeOption, number> = {
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
};

const MAX_RENDERED_SVG_POINTS = 72;
const TIMEFRAMES: TimeframeOption[] = ['5m', '15m', '1h', '6h'];

const NICE_BYTE_SCALE_TOPS: readonly number[] = [
  4 * KB,
  8 * KB,
  16 * KB,
  32 * KB,
  64 * KB,
  128 * KB,
  256 * KB,
  512 * KB,
  1 * MB,
  2 * MB,
  4 * MB,
  8 * MB,
  16 * MB,
  32 * MB,
  64 * MB,
  128 * MB,
  256 * MB,
  512 * MB,
  1024 * MB,
];

const PERCENT_Y_TICKS: readonly number[] = [0, 25, 50, 75, 100];

const pingKeyframes = keyframes`
  0% {
    transform: scale(1);
    opacity: 0.75;
  }
  75%, 100% {
    transform: scale(2.2);
    opacity: 0;
  }
`;

function computeNiceByteScale(peakBytesPerSec: number): { maxScale: number; yTicks: number[] } {
  const safePeak = Number.isFinite(peakBytesPerSec) && peakBytesPerSec > 0 ? peakBytesPerSec : 0;
  const chosenTop =
    NICE_BYTE_SCALE_TOPS.find((candidate) => candidate >= safePeak * 1.05) ??
    Math.ceil(Math.max(safePeak, 4 * KB) / (256 * MB)) * (256 * MB);

  const ticks = [0, 1, 2, 3, 4].map((step) => Math.round((chosenTop / 4) * step));
  return { maxScale: chosenTop, yTicks: ticks };
}

function formatBytesPerSec(bytesPerSec: number): string {
  const safe = Number.isFinite(bytesPerSec) && bytesPerSec >= 0 ? bytesPerSec : 0;
  if (safe === 0) {
    return '0 B/s';
  }
  if (safe >= MB) {
    const mb = safe / MB;
    const isRoundMb = Math.abs(mb - Math.round(mb)) < 0.005;
    return `${isRoundMb ? Math.round(mb) : mb.toFixed(2)} MB/s`;
  }
  if (safe >= KB) {
    const kb = safe / KB;
    const isRoundKb = Math.abs(kb - Math.round(kb)) < 0.05;
    return `${isRoundKb ? Math.round(kb) : kb.toFixed(1)} KB/s`;
  }
  return `${Math.round(safe)} B/s`;
}

function formatTotalBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes >= 0 ? bytes : 0;
  if (safe >= TB) {
    return `${(safe / TB).toFixed(2)} TB`;
  }
  if (safe >= GB) {
    return `${(safe / GB).toFixed(2)} GB`;
  }
  if (safe >= MB) {
    return `${(safe / MB).toFixed(1)} MB`;
  }
  if (safe >= KB) {
    return `${(safe / KB).toFixed(1)} KB`;
  }
  return `${Math.round(safe)} B`;
}

function formatPtBrDecimal(value: number, decimals = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toFixed(decimals).replace('.', ',');
}

function formatCompactUnitNumber(value: number): string {
  if (value >= 100 || Math.abs(value - Math.round(value)) < 0.01) {
    return String(Math.round(value));
  }
  if (value >= 10) {
    return value.toFixed(1).replace('.', ',');
  }
  return value.toFixed(2).replace('.', ',');
}

function formatCompactByteRatio(partBytes: number, totalBytes: number): string {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    return '—';
  }
  const safePart = Number.isFinite(partBytes) && partBytes >= 0 ? partBytes : 0;
  let divisor = KB;
  let unit = 'KB';
  if (totalBytes >= TB) {
    divisor = TB;
    unit = 'TB';
  } else if (totalBytes >= GB) {
    divisor = GB;
    unit = 'GB';
  } else if (totalBytes >= MB) {
    divisor = MB;
    unit = 'MB';
  }

  const partVal = safePart / divisor;
  const totalVal = totalBytes / divisor;
  return `${formatCompactUnitNumber(partVal)} / ${formatCompactUnitNumber(totalVal)} ${unit}`;
}

function formatNodeMemoryPtBr(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes >= 0 ? bytes : 0;
  if (safe >= GB) {
    return `${formatPtBrDecimal(safe / GB, 2)} GB`;
  }
  if (safe >= MB) {
    return `${formatPtBrDecimal(safe / MB, 1)} MB`;
  }
  if (safe >= KB) {
    return `${formatPtBrDecimal(safe / KB, 0)} KB`;
  }
  return `${Math.round(safe)} B`;
}

function formatUptime(uptimeSecs?: number | null): string {
  if (uptimeSecs === null || uptimeSecs === undefined || !Number.isFinite(uptimeSecs) || uptimeSecs < 0) {
    return 'Ativo';
  }
  const total = Math.floor(uptimeSecs);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;

  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h`;
  }
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

function evaluateMachineHealth(
  cpuPercent: number,
  ramPercent: number,
  diskPercent: number,
  netConnected: boolean,
  isLive: boolean
): HeaderStatusBadge {
  if (!netConnected) {
    return { label: 'Sem Link', tone: 'warning', pulse: false };
  }
  if (cpuPercent >= 90 || ramPercent >= 92 || diskPercent >= 95) {
    return { label: 'Sobrecarga', tone: 'error', pulse: false };
  }
  if (cpuPercent >= 75 || ramPercent >= 82 || diskPercent >= 88) {
    return { label: 'Carga Elevada', tone: 'warning', pulse: false };
  }
  return { label: 'Operacional', tone: 'success', pulse: isLive };
}

function downsampleUniform<T>(data: T[], maxPoints: number): T[] {
  if (data.length <= maxPoints || maxPoints < 2) {
    return data;
  }
  const result: T[] = [];
  const step = (data.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    result.push(data[Math.round(i * step)]);
  }
  return result;
}

/**
 * Interpolação Monotônica Cúbica (Fritsch–Carlson) sem overshoot.
 */
function buildMonotoneSplinePath(pts: Point2D[]): string {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  if (n === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];

  for (let i = 0; i < n - 1; i += 1) {
    dx[i] = pts[i + 1].x - pts[i].x;
    dy[i] = pts[i + 1].y - pts[i].y;
    m[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
    }
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = dx[i] / 3;
    const cp1x = pts[i].x + h;
    const cp1y = pts[i].y + tangents[i] * h;
    const cp2x = pts[i + 1].x - h;
    const cp2y = pts[i + 1].y - tangents[i + 1] * h;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(
      1
    )}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }

  return d;
}

// ----------------------------------------------------------------------
// Componente Principal — Padrão Infra (Hardware · Uplink · Swarm P2P)
// ----------------------------------------------------------------------

export function IPFSBandwidthChart({
  samples = [],
  latestStats = null,
  hostSamples = [],
  latestHost = null,
  hostError = null,
  metricsError = null,
  metricsDisabled = false,
  peerCount = 0,
  repoSizeBytes = 0,
  isNodeOnline = true,
  isLive = true,
  initialTimeframe = '15m',
  initialMode = 'machine',
}: IPFSBandwidthChartProps) {
  const theme = useTheme();
  const { mode, systemMode } = useColorScheme();
  const resolvedMode = mode === 'system' ? systemMode : mode;
  const isDark = resolvedMode === 'dark';
  const uid = useId().replace(/:/g, '');

  const [timeframe, setTimeframe] = useState<TimeframeOption>(initialTimeframe);
  const [viewMode, setViewMode] = useState<ViewModeOption>(initialMode);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  const visibleBandwidthData = useMemo(() => {
    if (samples.length === 0) {
      return [];
    }
    const windowMs = TIMEFRAME_WINDOW_MS[timeframe];
    const referenceNow = samples[samples.length - 1].timestampMs;
    const filtered = samples.filter((pt) => pt.timestampMs >= referenceNow - windowMs);
    return downsampleUniform(filtered, MAX_RENDERED_SVG_POINTS);
  }, [samples, timeframe]);

  const visibleHostData = useMemo(() => {
    if (hostSamples.length === 0) {
      return [];
    }
    const windowMs = TIMEFRAME_WINDOW_MS[timeframe];
    const referenceNow = hostSamples[hostSamples.length - 1].timestampMs;
    const filtered = hostSamples.filter((pt) => pt.timestampMs >= referenceNow - windowMs);
    return downsampleUniform(filtered, MAX_RENDERED_SVG_POINTS);
  }, [hostSamples, timeframe]);

  const hasHostNetworkData =
    hostSamples.length > 0 ||
    Boolean(
      latestHost &&
        (latestHost.net_rx_bytes_per_sec !== undefined ||
          latestHost.net_tx_bytes_per_sec !== undefined ||
          latestHost.net_connected !== undefined)
    );

  const usingHostNetwork = viewMode === 'technical' && hasHostNetworkData;
  const usingHostSeries = viewMode === 'machine' || usingHostNetwork;

  const activeTimestamps = useMemo(
    () =>
      usingHostSeries
        ? visibleHostData.map((d) => ({ id: d.id, timestamp: d.timestamp }))
        : visibleBandwidthData.map((d) => ({ id: d.id, timestamp: d.timestamp })),
    [usingHostSeries, visibleBandwidthData, visibleHostData]
  );

  const activeDataLength = activeTimestamps.length;

  const activeIdx = useMemo(() => {
    if (activeDataLength === 0) return -1;
    if (scrubIndex !== null && scrubIndex < activeDataLength) return scrubIndex;
    if (pinnedIndex !== null && pinnedIndex < activeDataLength) return pinnedIndex;
    return activeDataLength - 1;
  }, [activeDataLength, pinnedIndex, scrubIndex]);

  const activeBandwidthPoint =
    !usingHostSeries && activeIdx >= 0 ? visibleBandwidthData[activeIdx] : undefined;
  const activeHostPoint =
    usingHostSeries && activeIdx >= 0
      ? visibleHostData[activeIdx]
      : visibleHostData[visibleHostData.length - 1];

  const hostNetConnected = activeHostPoint
    ? activeHostPoint.netConnected
    : (latestHost?.net_connected ?? true);
  const hostNetInterface = latestHost?.net_interface_name ?? null;

  // Séries numéricas A e B conforme a aba selecionada
  const seriesA = useMemo(() => {
    if (viewMode === 'machine') {
      return visibleHostData.map((d) => d.cpuUsagePercent);
    }
    if (usingHostNetwork) {
      return visibleHostData.map((d) => d.netRxBytesPerSec);
    }
    if (viewMode === 'technical') {
      return visibleBandwidthData.map((d) => d.inBytesPerSec);
    }
    return visibleBandwidthData.map((d) => d.signalingInBytesPerSec);
  }, [usingHostNetwork, viewMode, visibleBandwidthData, visibleHostData]);

  const seriesB = useMemo(() => {
    if (viewMode === 'machine') {
      return visibleHostData.map((d) => d.memoryUsagePercent);
    }
    if (usingHostNetwork) {
      return visibleHostData.map((d) => d.netTxBytesPerSec);
    }
    if (viewMode === 'technical') {
      return visibleBandwidthData.map((d) => d.outBytesPerSec);
    }
    return visibleBandwidthData.map((d) => d.filesInBytesPerSec);
  }, [usingHostNetwork, viewMode, visibleBandwidthData, visibleHostData]);

  // Escala Y simétrica: 0%–100% em Máquina e 4 intervalos redondos em Internet / IPFS P2P
  const { maxScale, yTicks } = useMemo(() => {
    if (viewMode === 'machine') {
      return { maxScale: 100, yTicks: [...PERCENT_Y_TICKS] };
    }
    const peakVal = Math.max(0, ...seriesA, ...seriesB);
    return computeNiceByteScale(peakVal);
  }, [seriesA, seriesB, viewMode]);

  const avgPrimary = useMemo(() => {
    if (seriesA.length === 0) return 0;
    return seriesA.reduce((acc, v) => acc + v, 0) / seriesA.length;
  }, [seriesA]);

  // Geometria SVG
  const width = 940;
  const height = 248;
  const padL = 66;
  const padR = 18;
  const padT = 20;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const coordsA = useMemo<Point2D[]>(
    () =>
      seriesA.map((val, idx) => ({
        x: padL + (seriesA.length <= 1 ? plotW / 2 : (idx / (seriesA.length - 1)) * plotW),
        y: padT + plotH - (Math.min(Math.max(val, 0), maxScale) / maxScale) * plotH,
      })),
    [maxScale, padL, padT, plotH, plotW, seriesA]
  );

  const coordsB = useMemo<Point2D[]>(
    () =>
      seriesB.map((val, idx) => ({
        x: padL + (seriesB.length <= 1 ? plotW / 2 : (idx / (seriesB.length - 1)) * plotW),
        y: padT + plotH - (Math.min(Math.max(val, 0), maxScale) / maxScale) * plotH,
      })),
    [maxScale, padL, padT, plotH, plotW, seriesB]
  );

  const pathA = useMemo(() => buildMonotoneSplinePath(coordsA), [coordsA]);
  const pathB = useMemo(() => buildMonotoneSplinePath(coordsB), [coordsB]);

  const areaA = useMemo(() => {
    if (!pathA) return '';
    const bottomY = padT + plotH;
    return `${pathA} L ${(padL + plotW).toFixed(1)} ${bottomY} L ${padL.toFixed(1)} ${bottomY} Z`;
  }, [padL, padT, pathA, plotH, plotW]);

  const areaB = useMemo(() => {
    if (!pathB) return '';
    const bottomY = padT + plotH;
    return `${pathB} L ${(padL + plotW).toFixed(1)} ${bottomY} L ${padL.toFixed(1)} ${bottomY} Z`;
  }, [padL, padT, pathB, plotH, plotW]);

  // Determinação de overlay informativo
  const showOverlay = useMemo(() => {
    if (viewMode === 'machine') {
      return activeDataLength < 2;
    }
    if (usingHostNetwork) {
      return !hostNetConnected || activeDataLength < 2;
    }
    return !isNodeOnline || metricsDisabled || Boolean(metricsError) || activeDataLength < 2;
  }, [
    activeDataLength,
    hostNetConnected,
    isNodeOnline,
    metricsDisabled,
    metricsError,
    usingHostNetwork,
    viewMode,
  ]);

  const overlayMessage = useMemo(() => {
    if (viewMode === 'machine') {
      if (hostError) {
        return `Falha ao coletar telemetria do hardware: ${hostError}`;
      }
      return activeDataLength === 1
        ? '1 amostra de hardware coletada — aguardando próxima leitura para traçar a curva.'
        : 'Aguardando primeiras amostras de hardware (CPU e RAM)...';
    }
    if (usingHostNetwork) {
      if (!hostNetConnected) {
        return 'Sem link de rede ativo nas interfaces locais do sistema operacional.';
      }
      return activeDataLength === 1
        ? '1 amostra de rede coletada — aguardando próxima leitura para traçar a curva.'
        : 'Aguardando primeiras amostras de tráfego da interface de rede...';
    }
    if (!isNodeOnline) {
      return 'Nó IPFS offline — ligue o daemon local para iniciar a coleta de tráfego P2P.';
    }
    if (metricsDisabled) {
      return 'Métricas de largura de banda desabilitadas no Kubo (Swarm.DisableBandwidthMetrics).';
    }
    if (metricsError) {
      return `Falha ao consultar /api/v0/stats/bw: ${metricsError}`;
    }
    return activeDataLength === 1
      ? '1 amostra real coletada — aguardando próxima leitura para traçar a curva ao vivo.'
      : 'Aguardando primeiras amostras reais de /api/v0/stats/bw...';
  }, [
    activeDataLength,
    hostError,
    hostNetConnected,
    isNodeOnline,
    metricsDisabled,
    metricsError,
    usingHostNetwork,
    viewMode,
  ]);

  const canInteract = activeDataLength >= 2 && !showOverlay;
  const isInspecting = canInteract && (scrubIndex !== null || pinnedIndex !== null);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!canInteract || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padL, Math.min(padL + plotW, relX));
    const ratio = (clampedX - padL) / Math.max(plotW, 1);
    const idx = Math.round(ratio * (activeDataLength - 1));
    setScrubIndex(Math.max(0, Math.min(activeDataLength - 1, idx)));
  };

  const activeCoordA = activeIdx >= 0 ? coordsA[activeIdx] : undefined;
  const activeCoordB = activeIdx >= 0 ? coordsB[activeIdx] : undefined;
  const lastCoordA = coordsA[coordsA.length - 1];
  const lastCoordB = coordsB[coordsB.length - 1];
  const avgY = padT + plotH - (Math.min(Math.max(avgPrimary, 0), maxScale) / maxScale) * plotH;

  // Paleta semântica do Theme System (zero hex / zero rgba literais)
  const activePalette = theme.colorSchemes?.[isDark ? 'dark' : 'light']?.palette ?? theme.palette;

  const toneTint = (tone: StatusTone | 'info' | 'primary' | 'secondary', opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette[tone].mainChannel, opacity)
      : alpha(activePalette[tone].main, opacity);

  const greyTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.grey['500Channel'], opacity)
      : alpha(activePalette.grey[500], opacity);

  const paperTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.background.paperChannel, opacity)
      : alpha(activePalette.background.paper, opacity);

  // Cores das curvas por aba (Máquina: Info + Primary; Internet: Info + Secondary; Swarm P2P: Success + Primary)
  const primaryStart =
    viewMode === 'simple' ? activePalette.success.main : activePalette.info.main;
  const primaryEnd =
    viewMode === 'simple'
      ? isDark
        ? activePalette.info.light
        : activePalette.info.main
      : isDark
        ? activePalette.info.light
        : activePalette.info.dark;
  const primaryAccent =
    viewMode === 'simple'
      ? isDark
        ? activePalette.success.light
        : activePalette.success.dark
      : isDark
        ? activePalette.info.light
        : activePalette.info.dark;

  const secondaryStart =
    viewMode === 'technical' ? activePalette.secondary.main : activePalette.primary.main;
  const secondaryEnd =
    viewMode === 'technical'
      ? isDark
        ? activePalette.secondary.light
        : activePalette.secondary.dark
      : isDark
        ? activePalette.primary.light
        : activePalette.primary.dark;
  const secondaryAccent =
    viewMode === 'technical'
      ? isDark
        ? activePalette.secondary.light
        : activePalette.secondary.dark
      : isDark
        ? activePalette.primary.light
        : activePalette.primary.dark;

  // Cores travadas do rodapé de hardware
  const machineCpuAccent = isDark ? 'info.light' : 'info.dark';
  const machineRamAccent = isDark ? 'primary.light' : 'primary.dark';

  const gridStroke = alpha(activePalette.grey[500], 0.14);
  const baseLineStroke = alpha(activePalette.grey[500], 0.24);
  const axisTextColor = activePalette.text.secondary;
  const dotFill = activePalette.background.paper;
  const subtleBorder = theme.vars?.borders.subtle ?? alpha(activePalette.grey[500], 0.14);
  const pillBg = greyTint(0.08);
  const activeTabBg = isDark ? greyTint(0.22) : 'background.paper';
  const activeTabShadow = !isDark ? (theme.vars?.customShadows.z1 ?? theme.shadows[1]) : 'none';

  const primaryStrokeGradId = `ipfs-bw-stroke-a-${uid}`;
  const secondaryStrokeGradId = `ipfs-bw-stroke-b-${uid}`;
  const primaryAreaGradId = `ipfs-bw-area-a-${uid}`;
  const secondaryAreaGradId = `ipfs-bw-area-b-${uid}`;
  const crosshairGradId = `ipfs-bw-crosshair-${uid}`;
  const lineShadowId = `ipfs-bw-shadow-${uid}`;

  // Métricas ativas do cabeçalho, legenda e rodapé
  const activeCpuPct = activeHostPoint?.cpuUsagePercent ?? latestHost?.cpu_usage_percent ?? 0;
  const activeRamPct = activeHostPoint?.memoryUsagePercent ?? latestHost?.memory_usage_percent ?? 0;
  const activeDiskPct = activeHostPoint?.diskUsagePercent ?? latestHost?.disk_usage_percent ?? 0;

  const headerTitle =
    viewMode === 'machine' ? 'Hardware' : viewMode === 'technical' ? 'Uplink' : 'Swarm P2P';

  const headerBadge: HeaderStatusBadge = useMemo(() => {
    if (viewMode === 'machine') {
      return evaluateMachineHealth(
        activeCpuPct,
        activeRamPct,
        activeDiskPct,
        hostNetConnected,
        isLive
      );
    }
    if (viewMode === 'technical') {
      if (usingHostNetwork) {
        return hostNetConnected
          ? { label: 'Operacional', tone: 'success', pulse: isLive }
          : { label: 'Sem Link', tone: 'error', pulse: false };
      }
      if (!isNodeOnline) {
        return { label: 'Offline', tone: 'warning', pulse: false };
      }
      if (!hostNetConnected) {
        return { label: 'Sem Link', tone: 'error', pulse: false };
      }
      return isLive
        ? { label: 'Operacional', tone: 'success', pulse: true }
        : { label: 'Pausado', tone: 'warning', pulse: false };
    }
    if (!isNodeOnline) {
      return { label: 'Offline', tone: 'warning', pulse: false };
    }
    if (!isLive) {
      return { label: 'Pausado', tone: 'warning', pulse: false };
    }
    return { label: 'Operacional', tone: 'success', pulse: true };
  }, [
    activeCpuPct,
    activeDiskPct,
    activeRamPct,
    hostNetConnected,
    isLive,
    isNodeOnline,
    usingHostNetwork,
    viewMode,
  ]);

  const isModeLiveActive =
    isLive &&
    (viewMode === 'machine' ||
      (viewMode === 'technical' && (usingHostNetwork ? hostNetConnected : isNodeOnline)) ||
      (viewMode === 'simple' && isNodeOnline));

  const primaryLabel =
    viewMode === 'machine' ? 'CPU' : viewMode === 'technical' ? 'Download' : 'Rotas';
  const secondaryLabel =
    viewMode === 'machine' ? 'RAM' : viewMode === 'technical' ? 'Upload' : 'Blocos';

  const activePrimaryValue =
    viewMode === 'machine'
      ? activeCpuPct
      : usingHostNetwork
        ? (activeHostPoint?.netRxBytesPerSec ?? latestHost?.net_rx_bytes_per_sec ?? 0)
        : viewMode === 'technical'
          ? (activeBandwidthPoint?.inBytesPerSec ?? latestStats?.rate_in_bytes_per_sec ?? 0)
          : (activeBandwidthPoint?.signalingInBytesPerSec ??
            latestStats?.signaling_rate_in_bytes_per_sec ??
            0);

  const activeSecondaryValue =
    viewMode === 'machine'
      ? activeRamPct
      : usingHostNetwork
        ? (activeHostPoint?.netTxBytesPerSec ?? latestHost?.net_tx_bytes_per_sec ?? 0)
        : viewMode === 'technical'
          ? (activeBandwidthPoint?.outBytesPerSec ?? latestStats?.rate_out_bytes_per_sec ?? 0)
          : (activeBandwidthPoint?.filesInBytesPerSec ??
            latestStats?.bitswap_rate_in_bytes_per_sec ??
            0);

  const activeSessionRx = usingHostNetwork
    ? (activeHostPoint?.netTotalRxBytes ?? latestHost?.net_total_rx_bytes ?? 0)
    : (activeBandwidthPoint?.totalInBytes ?? latestStats?.total_in_bytes ?? 0);

  const activeSessionTx = usingHostNetwork
    ? (activeHostPoint?.netTotalTxBytes ?? latestHost?.net_total_tx_bytes ?? 0)
    : (activeBandwidthPoint?.totalOutBytes ?? latestStats?.total_out_bytes ?? 0);

  const primaryFormatted =
    viewMode === 'machine'
      ? `${formatPtBrDecimal(activePrimaryValue)}%`
      : formatBytesPerSec(activePrimaryValue);

  const secondaryFormatted =
    viewMode === 'machine'
      ? `${formatPtBrDecimal(activeSecondaryValue)}%`
      : formatBytesPerSec(activeSecondaryValue);

  // Dados consolidados do rodapé de 4 colunas
  const latestHostPoint = visibleHostData[visibleHostData.length - 1];
  const hasHostData = Boolean(latestHost || latestHostPoint);
  const footerCpuPct = latestHost?.cpu_usage_percent ?? latestHostPoint?.cpuUsagePercent ?? 0;
  const footerNodeCpuPct = isNodeOnline
    ? (latestHost?.node_cpu_percent ?? latestHostPoint?.nodeCpuPercent ?? 0)
    : 0;
  const footerMemUsed = latestHost?.memory_used_bytes ?? latestHostPoint?.memoryUsedBytes ?? 0;
  const footerMemTotal = latestHost?.memory_total_bytes ?? latestHostPoint?.memoryTotalBytes ?? 0;
  const footerNodeMemBytes = isNodeOnline
    ? (latestHost?.node_memory_bytes ?? latestHostPoint?.nodeMemoryBytes ?? 0)
    : 0;
  const footerDiskAvail =
    latestHost?.disk_available_bytes ?? latestHostPoint?.diskAvailableBytes ?? 0;
  const footerDiskTotal = latestHost?.disk_total_bytes ?? latestHostPoint?.diskTotalBytes ?? 0;
  const footerDiskFreePct =
    footerDiskTotal > 0 ? Math.round((footerDiskAvail / footerDiskTotal) * 100) : 0;
  const footerDiskKind = latestHost?.disk_kind || 'SSD';
  const footerDiskMount = latestHost?.disk_mount_point || '/';
  const cpuCores = latestHost?.cpu_cores ?? 0;
  const osName = latestHost?.os_name ?? '';

  // Guarda anti-colisão do eixo X
  const xLabelStep = Math.max(1, Math.ceil(activeDataLength / 6));
  const xLabelMinGapToLast = 56;
  const lastX = coordsA.length > 0 ? coordsA[coordsA.length - 1].x : 0;

  // Posição percentual do tooltip flutuante
  const tooltipLeftPct = activeCoordA ? (activeCoordA.x / width) * 100 : 80;
  const flipTooltipLeft = tooltipLeftPct > 66;
  const activeTimestampLabel = activeIdx >= 0 ? activeTimestamps[activeIdx]?.timestamp : '';

  return (
    <Box
      className={getNativeLiquidGlassClassName({
        variant: 'crystal',
        relief: 'elevated',
        polished: true,
      })}
      style={getNativeLiquidGlassStyle({
        variant: 'crystal',
        relief: 'elevated',
        polished: true,
        borderRadius: 20,
        borderWidth: 1.5,
        rimGap: 3,
      })}
      sx={{
        width: '100%',
        p: { xs: 2, sm: 3 },
      }}
    >
      {/* Cabeçalho Padrão Infra: Título curto + Selo único à esquerda | Abas + Janelas à direita */}
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={1.5}
        sx={{
          justifyContent: 'space-between',
          alignItems: { md: 'center' },
          mb: 2,
        }}
      >
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Typography
            variant="h6"
            sx={{ fontWeight: 800, letterSpacing: '-0.02em', color: 'text.primary' }}
          >
            {headerTitle}
          </Typography>

          <Stack
            direction="row"
            spacing={0.75}
            sx={{
              alignItems: 'center',
              px: 1.15,
              py: 0.3,
              borderRadius: '999px',
              fontSize: '0.7rem',
              fontWeight: 700,
              border: `1px solid ${toneTint(headerBadge.tone, 0.28)}`,
              bgcolor: toneTint(headerBadge.tone, 0.12),
              color: isDark ? `${headerBadge.tone}.light` : `${headerBadge.tone}.dark`,
            }}
          >
            <Box sx={{ position: 'relative', display: 'inline-flex', width: 7, height: 7 }}>
              {headerBadge.pulse && (
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    bgcolor: `${headerBadge.tone}.main`,
                    animation: `${pingKeyframes} 1.6s cubic-bezier(0, 0, 0.2, 1) infinite`,
                  }}
                />
              )}
              <Box
                sx={{
                  position: 'relative',
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  bgcolor: `${headerBadge.tone}.main`,
                }}
              />
            </Box>
            <span>{headerBadge.label}</span>
          </Stack>
        </Stack>

        {/* Controles segmentados: Máquina / Internet / IPFS P2P + Janela temporal */}
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Box
            sx={{
              display: 'inline-flex',
              p: 0.35,
              borderRadius: 1.25,
              border: `1px solid ${subtleBorder}`,
              bgcolor: pillBg,
            }}
          >
            {(
              [
                { id: 'machine', label: 'Máquina', tone: 'info' as const },
                { id: 'technical', label: 'Internet', tone: 'secondary' as const },
                { id: 'simple', label: 'IPFS P2P', tone: 'success' as const },
              ] as const
            ).map((tab) => {
              const selected = viewMode === tab.id;
              return (
                <Button
                  key={tab.id}
                  size="small"
                  onClick={() => {
                    setViewMode(tab.id);
                    setScrubIndex(null);
                    setPinnedIndex(null);
                  }}
                  sx={{
                    minWidth: 'auto',
                    textTransform: 'none',
                    borderRadius: 1,
                    px: 1.35,
                    py: 0.35,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: selected
                      ? isDark
                        ? `${tab.tone}.light`
                        : `${tab.tone}.dark`
                      : 'text.secondary',
                    bgcolor: selected
                      ? isDark
                        ? toneTint(tab.tone, 0.2)
                        : 'background.paper'
                      : 'transparent',
                    boxShadow: selected ? activeTabShadow : 'none',
                  }}
                >
                  {tab.label}
                </Button>
              );
            })}
          </Box>

          <Box
            sx={{
              display: 'inline-flex',
              p: 0.35,
              borderRadius: 1.25,
              border: `1px solid ${subtleBorder}`,
              bgcolor: pillBg,
            }}
          >
            {TIMEFRAMES.map((tf) => {
              const active = timeframe === tf;
              return (
                <Button
                  key={tf}
                  size="small"
                  onClick={() => {
                    setTimeframe(tf);
                    setScrubIndex(null);
                    setPinnedIndex(null);
                  }}
                  sx={{
                    minWidth: 34,
                    px: 1,
                    py: 0.35,
                    borderRadius: 1,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    color: active ? 'text.primary' : 'text.secondary',
                    bgcolor: active ? activeTabBg : 'transparent',
                    boxShadow: active ? activeTabShadow : 'none',
                  }}
                >
                  {tf}
                </Button>
              );
            })}
          </Box>
        </Stack>
      </Stack>

      {/* Legenda inline enxuta (zero duplicação com o rodapé) */}
      <Stack
        direction="row"
        spacing={2.5}
        sx={{
          flexWrap: 'wrap',
          gap: 1.5,
          alignItems: 'center',
          justifyContent: 'space-between',
          mb: 1.5,
        }}
      >
        <Stack direction="row" spacing={2.5} sx={{ flexWrap: 'wrap', gap: 1.5 }}>
          <Stack direction="row" spacing={0.85} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 14,
                height: 3.5,
                borderRadius: 2,
                background: `linear-gradient(90deg, ${primaryStart}, ${primaryEnd})`,
              }}
            />
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary' }}>
              {primaryLabel}
            </Typography>
            <Typography
              variant="caption"
              sx={{ fontWeight: 800, color: primaryAccent, fontVariantNumeric: 'tabular-nums' }}
            >
              {primaryFormatted}
            </Typography>
          </Stack>

          <Stack direction="row" spacing={0.85} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 14,
                height: 3.5,
                borderRadius: 2,
                background: `linear-gradient(90deg, ${secondaryStart}, ${secondaryEnd})`,
              }}
            />
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary' }}>
              {secondaryLabel}
            </Typography>
            <Typography
              variant="caption"
              sx={{ fontWeight: 800, color: secondaryAccent, fontVariantNumeric: 'tabular-nums' }}
            >
              {secondaryFormatted}
            </Typography>
          </Stack>
        </Stack>

        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          {viewMode === 'machine' && (
            <>
              <Typography
                variant="caption"
                sx={{ color: 'text.disabled', fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}
              >
                Média CPU: <strong>{formatPtBrDecimal(avgPrimary)}%</strong>
              </Typography>
              {cpuCores > 0 && (
                <Typography
                  variant="caption"
                  sx={{ color: 'text.disabled', fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}
                >
                  <strong>
                    {`${cpuCores} ${cpuCores === 1 ? 'núcleo' : 'núcleos'}${osName ? ` · ${osName}` : ''}`}
                  </strong>
                </Typography>
              )}
            </>
          )}

          {viewMode === 'technical' && (
            <>
              <Typography
                variant="caption"
                sx={{ color: 'text.disabled', fontSize: '0.72rem', fontFamily: 'var(--font-monospace)' }}
              >
                <strong>{hostNetInterface ?? 'Interface Local'}</strong>
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: 'text.disabled', fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}
              >
                Sessão: <strong>{formatTotalBytes(activeSessionRx)} ↓</strong> /{' '}
                <strong>{formatTotalBytes(activeSessionTx)} ↑</strong>
              </Typography>
            </>
          )}

          {viewMode === 'simple' && (
            <>
              <Typography
                variant="caption"
                sx={{ color: 'text.disabled', fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}
              >
                Média: <strong>{formatBytesPerSec(avgPrimary)}</strong>
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: 'text.disabled', fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}
              >
                Pares: <strong>{peerCount}</strong> · Repo:{' '}
                <strong>{formatTotalBytes(repoSizeBytes)}</strong>
              </Typography>
            </>
          )}

          {pinnedIndex !== null && canInteract && (
            <Button
              size="small"
              variant="text"
              onClick={() => setPinnedIndex(null)}
              sx={{
                minWidth: 'auto',
                p: 0,
                ml: 0.5,
                fontSize: '0.7rem',
                textTransform: 'none',
                textDecoration: 'underline',
                color: 'text.secondary',
              }}
            >
              Desafixar ponto
            </Button>
          )}
        </Stack>
      </Stack>

      {/* Container relativo para o gráfico SVG + Overlay + Tooltip flutuante */}
      <Box sx={{ position: 'relative', width: '100%' }}>
        <Box
          component="svg"
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setScrubIndex(null)}
          onClick={() => {
            if (canInteract && scrubIndex !== null) {
              setPinnedIndex((prev) => (prev === scrubIndex ? null : scrubIndex));
            }
          }}
          role="img"
          aria-label={`Gráfico de telemetria — ${headerTitle}`}
          sx={{
            width: '100%',
            height: 'auto',
            display: 'block',
            overflow: 'visible',
            touchAction: 'none',
            cursor: canInteract ? 'crosshair' : 'default',
            userSelect: 'none',
          }}
        >
          <defs>
            <linearGradient id={primaryStrokeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={primaryStart} />
              <stop offset="100%" stopColor={primaryEnd} />
            </linearGradient>

            <linearGradient id={secondaryStrokeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={secondaryStart} />
              <stop offset="100%" stopColor={secondaryEnd} />
            </linearGradient>

            <linearGradient id={primaryAreaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryStart} stopOpacity={isDark ? '0.3' : '0.2'} />
              <stop offset="55%" stopColor={primaryEnd} stopOpacity={isDark ? '0.09' : '0.06'} />
              <stop offset="100%" stopColor={primaryEnd} stopOpacity="0" />
            </linearGradient>

            <linearGradient id={secondaryAreaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={secondaryStart} stopOpacity={isDark ? '0.22' : '0.15'} />
              <stop offset="100%" stopColor={secondaryEnd} stopOpacity="0" />
            </linearGradient>

            <linearGradient id={crosshairGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryAccent} stopOpacity="0" />
              <stop offset="18%" stopColor={primaryAccent} stopOpacity="0.65" />
              <stop offset="85%" stopColor={primaryAccent} stopOpacity="0.65" />
              <stop offset="100%" stopColor={primaryAccent} stopOpacity="0" />
            </linearGradient>

            <filter id={lineShadowId} x="-5%" y="-15%" width="110%" height="145%">
              <feDropShadow
                dx="0"
                dy="4"
                stdDeviation="3.5"
                floodColor={primaryStart}
                floodOpacity={isDark ? '0.42' : '0.2'}
              />
            </filter>
          </defs>

          {/* Grade horizontal (5 linhas / 4 intervalos simétricos) */}
          {yTicks.map((val, idx) => {
            const y = padT + plotH - (val / maxScale) * plotH;
            const isBase = idx === 0;
            const tickLabel = viewMode === 'machine' ? `${val}%` : formatBytesPerSec(val);
            return (
              <g key={`ytick-${val}`}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke={isBase ? baseLineStroke : gridStroke}
                  strokeDasharray={isBase ? undefined : '2 5'}
                  strokeWidth="1"
                />
                <text
                  x={padL - 12}
                  y={y + 4}
                  textAnchor="end"
                  fill={axisTextColor}
                  fontSize="10.5"
                  fontWeight="600"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {tickLabel}
                </text>
              </g>
            );
          })}

          {/* Linha tracejada da média principal */}
          {canInteract && avgPrimary > 0 && (
            <line
              x1={padL}
              y1={avgY}
              x2={padL + plotW}
              y2={avgY}
              stroke={alpha(primaryStart, isDark ? 0.3 : 0.25)}
              strokeDasharray="6 6"
              strokeWidth="1"
            />
          )}

          {/* Curvas e áreas (somente quando há >= 2 pontos válidos e sem overlay bloqueante) */}
          {canInteract && (
            <>
              <path d={areaB} fill={`url(#${secondaryAreaGradId})`} />
              <path
                d={pathB}
                fill="none"
                stroke={`url(#${secondaryStrokeGradId})`}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <path d={areaA} fill={`url(#${primaryAreaGradId})`} />
              <path
                d={pathA}
                fill="none"
                stroke={`url(#${primaryStrokeGradId})`}
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter={`url(#${lineShadowId})`}
              />
            </>
          )}

          {/* Rótulos do eixo X com guarda anti-colisão */}
          {canInteract &&
            activeTimestamps.map((pt, idx) => {
              const lastIdx = activeDataLength - 1;
              const isFirst = idx === 0;
              const isLast = idx === lastIdx;
              const onStep = idx % xLabelStep === 0;
              if (!isLast && !onStep) return null;

              const coord = coordsA[idx];
              if (!coord) return null;
              if (!isLast && lastX - coord.x < xLabelMinGapToLast) {
                return null;
              }

              const anchor = isFirst ? 'start' : isLast ? 'end' : 'middle';
              return (
                <text
                  key={`xlbl-${pt.id}`}
                  x={coord.x}
                  y={padT + plotH + 22}
                  textAnchor={anchor}
                  fill={axisTextColor}
                  fontSize="10.5"
                  fontWeight="500"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {pt.timestamp}
                </text>
              );
            })}

          {/* Pontas ao vivo com halo suave simétrico nas duas curvas */}
          {canInteract && isModeLiveActive && !isInspecting && lastCoordA && lastCoordB && (
            <g>
              <circle
                cx={lastCoordB.x}
                cy={lastCoordB.y}
                r="8"
                fill={secondaryEnd}
                fillOpacity="0.16"
              />
              <circle
                cx={lastCoordB.x}
                cy={lastCoordB.y}
                r="3.8"
                fill={dotFill}
                stroke={secondaryStart}
                strokeWidth="2.2"
              />
              <circle
                cx={lastCoordA.x}
                cy={lastCoordA.y}
                r="9"
                fill={primaryEnd}
                fillOpacity="0.18"
              />
              <circle
                cx={lastCoordA.x}
                cy={lastCoordA.y}
                r="4.2"
                fill={dotFill}
                stroke={primaryStart}
                strokeWidth="2.5"
              />
            </g>
          )}

          {/* Crosshair vertical e pontos inspecionados */}
          {isInspecting && activeCoordA && (
            <g>
              <line
                x1={activeCoordA.x}
                y1={padT - 6}
                x2={activeCoordA.x}
                y2={padT + plotH}
                stroke={`url(#${crosshairGradId})`}
                strokeWidth="1.5"
              />
              <circle
                cx={activeCoordA.x}
                cy={activeCoordA.y}
                r="9"
                fill={primaryStart}
                fillOpacity="0.18"
              />
              <circle
                cx={activeCoordA.x}
                cy={activeCoordA.y}
                r="4.5"
                fill={dotFill}
                stroke={primaryStart}
                strokeWidth="2.5"
              />
              {activeCoordB && (
                <>
                  <circle
                    cx={activeCoordB.x}
                    cy={activeCoordB.y}
                    r="7.5"
                    fill={secondaryStart}
                    fillOpacity="0.16"
                  />
                  <circle
                    cx={activeCoordB.x}
                    cy={activeCoordB.y}
                    r="3.8"
                    fill={dotFill}
                    stroke={secondaryStart}
                    strokeWidth="2.2"
                  />
                </>
              )}
            </g>
          )}
        </Box>

        {/* Overlay de estado (offline P2P, sem link, erro ou aquecendo amostras) */}
        {showOverlay && (
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              px: 3,
              textAlign: 'center',
              pointerEvents: 'none',
            }}
          >
            <Box
              sx={{
                px: 2,
                py: 1.25,
                borderRadius: 1.5,
                border: `1px solid ${subtleBorder}`,
                bgcolor: pillBg,
              }}
            >
              <Typography
                variant="caption"
                sx={{ fontWeight: 700, color: 'text.secondary', display: 'block' }}
              >
                {overlayMessage}
              </Typography>
            </Box>
          </Box>
        )}

        {/* Tooltip flutuante Padrão Infra */}
        {isInspecting && activeCoordA && (
          <Box
            sx={{
              pointerEvents: 'none',
              position: 'absolute',
              top: 8,
              left: `${tooltipLeftPct}%`,
              transform: flipTooltipLeft ? 'translateX(calc(-100% - 14px))' : 'translateX(14px)',
              minWidth: 204,
              px: 1.5,
              py: 1.15,
              borderRadius: 1.75,
              border: `1px solid ${subtleBorder}`,
              bgcolor: paperTint(0.92),
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              boxShadow: theme.vars?.customShadows.z16 ?? theme.shadows[16],
              transition: 'left 70ms linear',
              zIndex: 2,
            }}
          >
            <Stack
              direction="row"
              spacing={1}
              sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}
            >
              <Typography
                variant="caption"
                sx={{
                  fontFamily: 'var(--font-monospace)',
                  fontWeight: 800,
                  fontSize: '0.7rem',
                  color: primaryAccent,
                }}
              >
                {activeTimestampLabel}
              </Typography>

              <Typography
                variant="caption"
                sx={{ fontWeight: 700, fontSize: '0.67rem', color: 'text.secondary' }}
              >
                {viewMode === 'simple'
                  ? isNodeOnline
                    ? 'Nó Operacional'
                    : 'Nó Offline'
                  : !hostNetConnected
                    ? 'Sem Link'
                    : isNodeOnline
                      ? 'Operacional · Nó ON'
                      : 'Operacional · Nó OFF'}
              </Typography>
            </Stack>

            <Typography
              variant="caption"
              sx={{
                display: 'block',
                fontWeight: 800,
                color: 'text.primary',
                fontSize: '0.73rem',
                mb: 0.75,
              }}
            >
              {viewMode === 'machine'
                ? 'Hardware'
                : viewMode === 'technical'
                  ? `Uplink (${hostNetInterface ?? 'Interface Local'})`
                  : 'Swarm P2P'}
            </Typography>

            <Stack spacing={0.4}>
              <Stack
                direction="row"
                sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}
              >
                <Stack direction="row" spacing={0.65} sx={{ alignItems: 'center' }}>
                  <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: primaryStart }} />
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
                    {primaryLabel}
                  </Typography>
                </Stack>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 800,
                    color: 'text.primary',
                    fontVariantNumeric: 'tabular-nums',
                    fontSize: '0.72rem',
                  }}
                >
                  {primaryFormatted}
                </Typography>
              </Stack>

              <Stack
                direction="row"
                sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}
              >
                <Stack direction="row" spacing={0.65} sx={{ alignItems: 'center' }}>
                  <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: secondaryStart }} />
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
                    {secondaryLabel}
                  </Typography>
                </Stack>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 800,
                    color: 'text.primary',
                    fontVariantNumeric: 'tabular-nums',
                    fontSize: '0.72rem',
                  }}
                >
                  {secondaryFormatted}
                </Typography>
              </Stack>

              {viewMode === 'machine' && activeHostPoint && (
                <>
                  <Stack
                    direction="row"
                    sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}
                  >
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.69rem' }}>
                      Nó IPFS:
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 700,
                        color: 'text.primary',
                        fontVariantNumeric: 'tabular-nums',
                        fontSize: '0.7rem',
                      }}
                    >
                      {`${formatPtBrDecimal(activeHostPoint.nodeCpuPercent)}% · ${formatNodeMemoryPtBr(activeHostPoint.nodeMemoryBytes)}`}
                    </Typography>
                  </Stack>

                  <Stack
                    direction="row"
                    sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}
                  >
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.69rem' }}>
                      Uplink:
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 700,
                        color: 'text.primary',
                        fontVariantNumeric: 'tabular-nums',
                        fontSize: '0.7rem',
                      }}
                    >
                      {`${formatBytesPerSec(activeHostPoint.netRxBytesPerSec)} ↓ · ${formatBytesPerSec(activeHostPoint.netTxBytesPerSec)} ↑`}
                    </Typography>
                  </Stack>
                </>
              )}

              {viewMode === 'technical' && (
                <Stack
                  direction="row"
                  sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}
                >
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.69rem' }}>
                    Sessão:
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 700,
                      color: 'text.primary',
                      fontVariantNumeric: 'tabular-nums',
                      fontSize: '0.7rem',
                    }}
                  >
                    {`${formatTotalBytes(activeSessionRx)} ↓ · ${formatTotalBytes(activeSessionTx)} ↑`}
                  </Typography>
                </Stack>
              )}

              {viewMode === 'simple' && (activeBandwidthPoint || latestStats) && (
                <Stack
                  direction="row"
                  sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}
                >
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.69rem' }}>
                    Sessão P2P:
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 700,
                      color: 'text.primary',
                      fontVariantNumeric: 'tabular-nums',
                      fontSize: '0.7rem',
                    }}
                  >
                    {`${formatTotalBytes(activeBandwidthPoint?.totalInBytes ?? latestStats?.total_in_bytes ?? 0)} ↓ · ${formatTotalBytes(activeBandwidthPoint?.totalOutBytes ?? latestStats?.total_out_bytes ?? 0)} ↑`}
                  </Typography>
                </Stack>
              )}
            </Stack>
          </Box>
        )}
      </Box>

      {/* Rodapé limpo em CSS Grid de 4 colunas simétricas (cores travadas em todas as abas) */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            sm: 'repeat(4, minmax(0, auto))',
          },
          justifyContent: { sm: 'space-between' },
          gap: { xs: 1.5, sm: 2 },
          mt: 2,
          pt: 1.75,
          borderTop: `1px solid ${subtleBorder}`,
        }}
      >
        {/* Coluna 1: CPU */}
        <Box>
          <Stack direction="row" spacing={0.6} sx={{ alignItems: 'center', mb: 0.25 }}>
            <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'info.main' }} />
            <Typography variant="caption" sx={{ fontWeight: 700, color: machineCpuAccent }}>
              CPU
            </Typography>
          </Stack>
          <Typography
            variant="caption"
            sx={{
              display: 'block',
              fontWeight: 700,
              color: 'text.primary',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {hasHostData
              ? `${formatPtBrDecimal(footerCpuPct)}% (Nó ${formatPtBrDecimal(footerNodeCpuPct)}%)`
              : '—'}
          </Typography>
        </Box>

        {/* Coluna 2: RAM */}
        <Box>
          <Stack direction="row" spacing={0.6} sx={{ alignItems: 'center', mb: 0.25 }}>
            <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'primary.main' }} />
            <Typography variant="caption" sx={{ fontWeight: 700, color: machineRamAccent }}>
              RAM
            </Typography>
          </Stack>
          <Typography
            variant="caption"
            sx={{
              display: 'block',
              fontWeight: 700,
              color: 'text.primary',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {hasHostData && footerMemTotal > 0
              ? `${formatCompactByteRatio(footerMemUsed, footerMemTotal)} (Nó ${formatNodeMemoryPtBr(footerNodeMemBytes)})`
              : '—'}
          </Typography>
        </Box>

        {/* Coluna 3: SSD / HD / Disco */}
        <Tooltip title={`Partição: ${footerDiskMount}`} arrow>
          <Box sx={{ cursor: 'help' }}>
            <Typography
              variant="caption"
              sx={{ display: 'block', fontWeight: 700, color: 'text.secondary', mb: 0.25 }}
            >
              {footerDiskKind}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                fontWeight: 700,
                color: 'text.primary',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {hasHostData && footerDiskTotal > 0
                ? `${formatCompactByteRatio(footerDiskAvail, footerDiskTotal)} · ${footerDiskFreePct}% livre`
                : '—'}
            </Typography>
          </Box>
        </Tooltip>

        {/* Coluna 4: Tempo Ativo */}
        <Tooltip
          title={
            isNodeOnline && latestHost?.node_pid
              ? `Processo local ativo · PID ${latestHost.node_pid}`
              : 'Daemon IPFS local desligado'
          }
          arrow
        >
          <Box sx={{ cursor: 'help' }}>
            <Typography
              variant="caption"
              sx={{ display: 'block', fontWeight: 700, color: 'text.secondary', mb: 0.25 }}
            >
              Tempo Ativo
            </Typography>
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                fontWeight: 700,
                color: isNodeOnline ? 'text.primary' : 'text.disabled',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {isNodeOnline ? formatUptime(latestHost?.node_uptime_secs) : 'Desligado'}
            </Typography>
          </Box>
        </Tooltip>
      </Box>
    </Box>
  );
}

export default IPFSBandwidthChart;
