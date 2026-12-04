import { varAlpha } from 'minimal-shared/utils';
import React, { useId, useRef, useMemo, useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { alpha, useTheme, keyframes, useColorScheme } from '@mui/material/styles';

import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';

// ----------------------------------------------------------------------
// Tipos públicos do monitor de largura de banda IPFS
// ----------------------------------------------------------------------

export type TimeframeOption = '5m' | '15m' | '1h' | '6h';
export type ViewModeOption = 'simple' | 'technical';

export interface BandwidthDataPoint {
  id: string;
  timestamp: string;
  /** Velocidade de entrada total em Kb/s */
  inKbps: number;
  /** Velocidade de saída total em Kb/s */
  outKbps: number;
  /** Parcela de entrada referente apenas à sinalização/rotas (DHT/Peers) em Kb/s */
  signalingInKbps: number;
  /** Parcela de entrada referente a blocos de arquivos reais em Kb/s */
  filesInKbps: number;
  /** Rótulo curto em linguagem humana */
  eventLabel: string;
  /** Explicação clara para o usuário final */
  eventDescription: string;
  /** Indica pico normal de descoberta ou sincronização */
  isPeak?: boolean;
}

export interface IPFSBandwidthChartProps {
  /** Mantido para compatibilidade de interface */
  peerCount?: number;
  /** Mantido para compatibilidade de interface */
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

// ----------------------------------------------------------------------
// Constantes e utilitários matemáticos
// ----------------------------------------------------------------------

const TIMEFRAME_POINT_COUNTS: Record<TimeframeOption, number> = {
  '5m': 14,
  '15m': 24,
  '1h': 36,
  '6h': 48,
};

const TIMEFRAMES: TimeframeOption[] = ['5m', '15m', '1h', '6h'];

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

function formatTimestamp(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
}

function formatSpeed(kbps: number): string {
  if (kbps >= 1000) {
    return `${(kbps / 1000).toFixed(2)} Mb/s`;
  }
  return `${Math.round(kbps)} Kb/s`;
}

/**
 * Gera uma série histórica inicial realista de telemetria IPFS
 */
function generateTelemetrySeries(count = 48): BandwidthDataPoint[] {
  const now = Date.now();
  return Array.from({ length: count }, (_, idx) => {
    const offsetSec = (count - 1 - idx) * 60;
    const timestamp = formatTimestamp(new Date(now - offsetSec * 1000));

    if (idx === Math.max(2, Math.floor(count * 0.18))) {
      return {
        id: `pt-init-${idx}`,
        timestamp,
        inKbps: 640,
        outKbps: 290,
        signalingInKbps: 605,
        filesInKbps: 35,
        eventLabel: 'Descoberta Inicial de Pares',
        eventDescription: 'Sincronização inicial de rotas DHT com nós vizinhos.',
        isPeak: true,
      };
    }

    if (idx === Math.floor(count * 0.72)) {
      return {
        id: `pt-dht-${idx}`,
        timestamp,
        inKbps: 560,
        outKbps: 420,
        signalingInKbps: 515,
        filesInKbps: 45,
        eventLabel: 'Atualização de Rotas (DHT)',
        eventDescription: 'Troca periódica de endereços entre pares.',
        isPeak: true,
      };
    }

    const wave = Math.sin(idx * 0.65) * 42 + Math.cos(idx * 0.35) * 24;
    const jitter = ((idx * 17) % 39) - 18;
    const inKbps = Math.max(38, Math.round(115 + wave + jitter));
    const outKbps = Math.max(16, Math.round(48 + Math.cos(idx * 0.55) * 22 + ((idx * 11) % 19)));
    const filesInKbps = idx % 9 === 0 ? Math.round(inKbps * 0.14) : 0;
    const signalingInKbps = Math.max(0, inKbps - filesInKbps);

    return {
      id: `pt-${idx}-${offsetSec}`,
      timestamp,
      inKbps,
      outKbps,
      signalingInKbps,
      filesInKbps,
      eventLabel: 'Manutenção de Rotas',
      eventDescription: 'Sinalização leve mantendo conexão ativa com a rede.',
    };
  });
}

type Point2D = { x: number; y: number };

/**
 * Interpolação Monotônica Cúbica (Fritsch–Carlson):
 * produz curvas suaves e orgânicas sem overshoot ou ondulações artificiais.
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

  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    dy[i] = pts[i + 1].y - pts[i].y;
    m[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
    }
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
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
// Componente Principal (Card único refinado focado na telemetria)
// ----------------------------------------------------------------------

export function IPFSBandwidthChart({
  isNodeOnline = true,
  isLive = true,
  initialTimeframe = '15m',
  initialMode = 'simple',
}: IPFSBandwidthChartProps) {
  const theme = useTheme();
  const { mode, systemMode } = useColorScheme();
  const resolvedMode = mode === 'system' ? systemMode : mode;
  const isDark = resolvedMode === 'dark';
  const uid = useId().replace(/:/g, '');

  const [series, setSeries] = useState<BandwidthDataPoint[]>(() => generateTelemetrySeries(48));
  const [timeframe, setTimeframe] = useState<TimeframeOption>(initialTimeframe);
  const [viewMode, setViewMode] = useState<ViewModeOption>(initialMode);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  const visibleData = useMemo(() => {
    const count = TIMEFRAME_POINT_COUNTS[timeframe];
    return series.slice(-count);
  }, [series, timeframe]);

  useEffect(() => {
    if (!isLive) return undefined;

    const timer = setInterval(() => {
      setSeries((prev) => {
        const timestamp = formatTimestamp(new Date());
        const inKbps = isNodeOnline ? Math.round(70 + Math.random() * 95) : 0;
        const outKbps = isNodeOnline ? Math.round(22 + Math.random() * 52) : 0;

        const nextPoint: BandwidthDataPoint = {
          id: `live-${Date.now()}`,
          timestamp,
          inKbps,
          outKbps,
          signalingInKbps: inKbps,
          filesInKbps: 0,
          eventLabel: isNodeOnline ? 'Sinalização Ativa' : 'Nó Offline',
          eventDescription: isNodeOnline
            ? 'Conexão ativa mantendo rotas atualizadas.'
            : 'Daemon IPFS inativo no momento.',
        };

        return [...prev.slice(1), nextPoint];
      });
    }, 2400);

    return () => clearInterval(timer);
  }, [isLive, isNodeOnline]);

  const isInspecting = scrubIndex !== null || pinnedIndex !== null;

  const activeIdx = useMemo(() => {
    if (scrubIndex !== null && scrubIndex < visibleData.length) return scrubIndex;
    if (pinnedIndex !== null && pinnedIndex < visibleData.length) return pinnedIndex;
    return visibleData.length - 1;
  }, [scrubIndex, pinnedIndex, visibleData.length]);

  const activePoint = visibleData[activeIdx] || visibleData[visibleData.length - 1];

  // Geometria SVG
  const width = 940;
  const height = 248;
  const padL = 64;
  const padR = 18;
  const padT = 20;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const seriesA = useMemo(
    () =>
      viewMode === 'simple'
        ? visibleData.map((d) => d.signalingInKbps)
        : visibleData.map((d) => d.inKbps),
    [visibleData, viewMode]
  );

  const seriesB = useMemo(
    () =>
      viewMode === 'simple'
        ? visibleData.map((d) => d.filesInKbps)
        : visibleData.map((d) => d.outKbps),
    [visibleData, viewMode]
  );

  // Escala Y limpa em múltiplos exatos (3 intervalos exatos: 0, 1/3, 2/3, max)
  const { maxSpeed, yTicks } = useMemo(() => {
    const peakVal = Math.max(...seriesA, ...seriesB, 180);
    const step = peakVal <= 300 ? 100 : peakVal <= 750 ? 250 : 500;
    const top = Math.max(step * 3, Math.ceil(peakVal / step) * step);
    const tickCount = 3;
    const ticks = Array.from({ length: tickCount + 1 }, (_, i) => Math.round((top / tickCount) * i));
    return { maxSpeed: top, yTicks: ticks };
  }, [seriesA, seriesB]);

  // Média da série principal na janela visível
  const avgPrimary = useMemo(() => {
    if (seriesA.length === 0) return 0;
    return Math.round(seriesA.reduce((acc, v) => acc + v, 0) / seriesA.length);
  }, [seriesA]);

  const coordsA = useMemo<Point2D[]>(
    () =>
      seriesA.map((val, idx) => ({
        x: padL + (seriesA.length <= 1 ? plotW / 2 : (idx / (seriesA.length - 1)) * plotW),
        y: padT + plotH - (Math.min(val, maxSpeed) / maxSpeed) * plotH,
      })),
    [seriesA, maxSpeed, padL, padT, plotW, plotH]
  );

  const coordsB = useMemo<Point2D[]>(
    () =>
      seriesB.map((val, idx) => ({
        x: padL + (seriesB.length <= 1 ? plotW / 2 : (idx / (seriesB.length - 1)) * plotW),
        y: padT + plotH - (Math.min(val, maxSpeed) / maxSpeed) * plotH,
      })),
    [seriesB, maxSpeed, padL, padT, plotW, plotH]
  );

  const pathA = useMemo(() => buildMonotoneSplinePath(coordsA), [coordsA]);
  const pathB = useMemo(() => buildMonotoneSplinePath(coordsB), [coordsB]);

  const areaA = useMemo(() => {
    if (!pathA) return '';
    const bottomY = padT + plotH;
    return `${pathA} L ${(padL + plotW).toFixed(1)} ${bottomY} L ${padL.toFixed(1)} ${bottomY} Z`;
  }, [pathA, padL, padT, plotW, plotH]);

  const areaB = useMemo(() => {
    if (!pathB) return '';
    const bottomY = padT + plotH;
    return `${pathB} L ${(padL + plotW).toFixed(1)} ${bottomY} L ${padL.toFixed(1)} ${bottomY} Z`;
  }, [pathB, padL, padT, plotW, plotH]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current || visibleData.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padL, Math.min(padL + plotW, relX));
    const ratio = (clampedX - padL) / Math.max(plotW, 1);
    const idx = Math.round(ratio * (visibleData.length - 1));
    setScrubIndex(Math.max(0, Math.min(visibleData.length - 1, idx)));
  };

  const activeCoordA = coordsA[activeIdx];
  const activeCoordB = coordsB[activeIdx];
  const lastCoordA = coordsA[coordsA.length - 1];
  const avgY = padT + plotH - (Math.min(avgPrimary, maxSpeed) / maxSpeed) * plotH;

  // Paleta oficial alinhada ao Theme System do DevOS (Success + Info / Primary Gold / Secondary Violet)
  const activePalette = theme.colorSchemes?.[isDark ? 'dark' : 'light']?.palette ?? theme.palette;
  const primaryStart = activePalette.success.main;
  const primaryEnd = isDark ? activePalette.info.light : activePalette.info.main;
  const primaryAccent = isDark ? activePalette.info.light : activePalette.success.dark;
  const secondaryStart =
    viewMode === 'simple' ? activePalette.primary.main : activePalette.secondary.main;
  const secondaryEnd =
    viewMode === 'simple'
      ? activePalette.primary.dark
      : isDark
        ? activePalette.secondary.light
        : activePalette.secondary.dark;
  const secondaryAccent =
    viewMode === 'simple'
      ? isDark
        ? activePalette.primary.light
        : activePalette.primary.dark
      : isDark
        ? activePalette.secondary.light
        : activePalette.secondary.dark;

  const gridStroke = alpha(activePalette.grey[500], 0.14);
  const baseLineStroke = alpha(activePalette.grey[500], 0.24);
  const axisTextColor = activePalette.text.secondary;
  const dotFill = activePalette.background.paper;
  const subtleBorder = theme.vars?.borders.subtle ?? alpha(activePalette.grey[500], 0.14);
  const pillBg = theme.vars
    ? varAlpha(theme.vars.palette.grey['500Channel'], 0.08)
    : alpha(activePalette.grey[500], 0.08);

  const primaryStrokeGradId = `ipfs-bw-stroke-a-${uid}`;
  const secondaryStrokeGradId = `ipfs-bw-stroke-b-${uid}`;
  const primaryAreaGradId = `ipfs-bw-area-a-${uid}`;
  const secondaryAreaGradId = `ipfs-bw-area-b-${uid}`;
  const crosshairGradId = `ipfs-bw-crosshair-${uid}`;
  const lineShadowId = `ipfs-bw-shadow-${uid}`;

  const primaryLabel = viewMode === 'simple' ? 'Sinalização & Rotas' : 'Entrada (In)';
  const secondaryLabel = viewMode === 'simple' ? 'Conteúdo / Blocos' : 'Saída (Out)';
  const activePrimaryValue =
    viewMode === 'simple' ? (activePoint?.signalingInKbps ?? 0) : (activePoint?.inKbps ?? 0);
  const activeSecondaryValue =
    viewMode === 'simple' ? (activePoint?.filesInKbps ?? 0) : (activePoint?.outKbps ?? 0);

  // Posição percentual do tooltip flutuante (evita corte nas laterais)
  const tooltipLeftPct = activeCoordA ? (activeCoordA.x / width) * 100 : 80;
  const flipTooltipLeft = tooltipLeftPct > 68;

  return (
    <Box
      sx={[
        getLiquidGlassSx({ borderRadius: 20, borderWidth: 1.5, enableBlur: true }),
        {
          width: '100%',
          p: { xs: 2, sm: 3 },
        },
      ]}
    >
      {/* Cabeçalho compacto em uma linha */}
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
            Largura de Banda da Rede
          </Typography>

          {/* Indicador compacto de status */}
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
              border: `1px solid ${
                theme.vars
                  ? varAlpha(
                      isNodeOnline
                        ? theme.vars.palette.success.mainChannel
                        : theme.vars.palette.warning.mainChannel,
                      0.28
                    )
                  : alpha(
                      isNodeOnline ? activePalette.success.main : activePalette.warning.main,
                      0.28
                    )
              }`,
              bgcolor: theme.vars
                ? varAlpha(
                    isNodeOnline
                      ? theme.vars.palette.success.mainChannel
                      : theme.vars.palette.warning.mainChannel,
                    0.12
                  )
                : alpha(
                    isNodeOnline ? activePalette.success.main : activePalette.warning.main,
                    0.12
                  ),
              color: isNodeOnline
                ? isDark
                  ? 'success.light'
                  : 'success.dark'
                : isDark
                  ? 'warning.light'
                  : 'warning.dark',
            }}
          >
            <Box sx={{ position: 'relative', display: 'inline-flex', width: 7, height: 7 }}>
              {isLive && isNodeOnline && (
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    bgcolor: 'success.main',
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
                  bgcolor: isNodeOnline ? 'success.main' : 'warning.main',
                }}
              />
            </Box>
            <span>{!isNodeOnline ? 'Offline' : isLive ? 'Ao Vivo' : 'Pausado'}</span>
          </Stack>
        </Stack>

        {/* Controles compactos à direita */}
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          {/* Alternância Simples / Técnico */}
          <Box
            sx={{
              display: 'inline-flex',
              p: 0.35,
              borderRadius: 1.25,
              border: `1px solid ${subtleBorder}`,
              bgcolor: pillBg,
            }}
          >
            <Button
              size="small"
              onClick={() => setViewMode('simple')}
              sx={{
                minWidth: 'auto',
                textTransform: 'none',
                borderRadius: 1,
                px: 1.35,
                py: 0.35,
                fontSize: '0.72rem',
                fontWeight: 700,
                color:
                  viewMode === 'simple'
                    ? isDark
                      ? 'success.light'
                      : 'success.dark'
                    : 'text.secondary',
                bgcolor:
                  viewMode === 'simple'
                    ? isDark
                      ? theme.vars
                        ? varAlpha(theme.vars.palette.success.mainChannel, 0.2)
                        : alpha(activePalette.success.main, 0.2)
                      : 'background.paper'
                    : 'transparent',
                boxShadow:
                  viewMode === 'simple' && !isDark
                    ? (theme.vars?.customShadows.z1 ?? theme.shadows[1])
                    : 'none',
              }}
            >
              Simples
            </Button>
            <Button
              size="small"
              onClick={() => setViewMode('technical')}
              sx={{
                minWidth: 'auto',
                textTransform: 'none',
                borderRadius: 1,
                px: 1.35,
                py: 0.35,
                fontSize: '0.72rem',
                fontWeight: 700,
                color:
                  viewMode === 'technical'
                    ? isDark
                      ? 'secondary.light'
                      : 'secondary.dark'
                    : 'text.secondary',
                bgcolor:
                  viewMode === 'technical'
                    ? isDark
                      ? theme.vars
                        ? varAlpha(theme.vars.palette.secondary.mainChannel, 0.22)
                        : alpha(activePalette.secondary.main, 0.22)
                      : 'background.paper'
                    : 'transparent',
                boxShadow:
                  viewMode === 'technical' && !isDark
                    ? (theme.vars?.customShadows.z1 ?? theme.shadows[1])
                    : 'none',
              }}
            >
              Técnico
            </Button>
          </Box>

          {/* Janela de tempo */}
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
                    bgcolor: active
                      ? isDark
                        ? 'rgba(255,255,255,0.12)'
                        : 'background.paper'
                      : 'transparent',
                    boxShadow: active && !isDark ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
                  }}
                >
                  {tf}
                </Button>
              );
            })}
          </Box>
        </Stack>
      </Stack>

      {/* Legenda inline limpa */}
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
              {formatSpeed(activePrimaryValue)}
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
              {formatSpeed(activeSecondaryValue)}
            </Typography>
          </Stack>
        </Stack>

        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Typography
            variant="caption"
            sx={{ color: 'text.disabled', fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}
          >
            Média: <strong>{formatSpeed(avgPrimary)}</strong>
          </Typography>
          {pinnedIndex !== null && (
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

      {/* Container relativo para o gráfico SVG + Tooltip flutuante em vidro */}
      <Box sx={{ position: 'relative', width: '100%' }}>
        <Box
          component="svg"
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setScrubIndex(null)}
          onClick={() => {
            if (scrubIndex !== null) {
              setPinnedIndex((prev) => (prev === scrubIndex ? null : scrubIndex));
            }
          }}
          role="img"
          aria-label="Gráfico interativo de largura de banda do IPFS"
          sx={{
            width: '100%',
            height: 'auto',
            display: 'block',
            overflow: 'visible',
            touchAction: 'none',
            cursor: 'crosshair',
            userSelect: 'none',
          }}
        >
          <defs>
            {/* Gradientes horizontais das linhas */}
            <linearGradient id={primaryStrokeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={primaryStart} />
              <stop offset="100%" stopColor={primaryEnd} />
            </linearGradient>

            <linearGradient id={secondaryStrokeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={secondaryStart} />
              <stop offset="100%" stopColor={secondaryEnd} />
            </linearGradient>

            {/* Gradientes verticais de área (multi-stop suave) */}
            <linearGradient id={primaryAreaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryStart} stopOpacity={isDark ? '0.32' : '0.22'} />
              <stop offset="55%" stopColor={primaryEnd} stopOpacity={isDark ? '0.1' : '0.07'} />
              <stop offset="100%" stopColor={primaryEnd} stopOpacity="0" />
            </linearGradient>

            <linearGradient id={secondaryAreaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={secondaryStart} stopOpacity={isDark ? '0.24' : '0.16'} />
              <stop offset="100%" stopColor={secondaryEnd} stopOpacity="0" />
            </linearGradient>

            {/* Crosshair com fade nas extremidades */}
            <linearGradient id={crosshairGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryAccent} stopOpacity="0" />
              <stop offset="18%" stopColor={primaryAccent} stopOpacity="0.65" />
              <stop offset="85%" stopColor={primaryAccent} stopOpacity="0.65" />
              <stop offset="100%" stopColor={primaryAccent} stopOpacity="0" />
            </linearGradient>

            {/* Sombra sutil sob a linha principal */}
            <filter id={lineShadowId} x="-5%" y="-15%" width="110%" height="145%">
              <feDropShadow
                dx="0"
                dy="4"
                stdDeviation="3.5"
                floodColor={primaryStart}
                floodOpacity={isDark ? '0.45' : '0.22'}
              />
            </filter>
          </defs>

          {/* Grade horizontal refinada e eixo Y */}
          {yTicks.map((val, idx) => {
            const y = padT + plotH - (val / maxSpeed) * plotH;
            const isBase = idx === 0;
            return (
              <g key={idx}>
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
                  {formatSpeed(val)}
                </text>
              </g>
            );
          })}

          {/* Linha de referência da média */}
          {avgPrimary > 0 && (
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

          {/* Área e curva secundária */}
          <path d={areaB} fill={`url(#${secondaryAreaGradId})`} />
          <path
            d={pathB}
            fill="none"
            stroke={`url(#${secondaryStrokeGradId})`}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Área e curva principal com gradiente e sombra suave */}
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

          {/* Marcadores sutis de pico */}
          {visibleData.map((pt, idx) => {
            if (!pt.isPeak || !coordsA[idx]) return null;
            const { x, y } = coordsA[idx];
            return (
              <g key={`peak-${pt.id}`}>
                <circle cx={x} cy={y} r="7" fill="var(--palette-primary-main)" fillOpacity="0.16" />
                <circle
                  cx={x}
                  cy={y}
                  r="3.5"
                  fill={dotFill}
                  stroke="var(--palette-primary-main)"
                  strokeWidth="2"
                />
              </g>
            );
          })}

          {/* Rótulos do eixo X */}
          {visibleData.map((pt, idx) => {
            const step = Math.max(1, Math.floor(visibleData.length / 6));
            const showLabel = idx % step === 0 || idx === visibleData.length - 1;
            if (!showLabel || !coordsA[idx]) return null;
            return (
              <text
                key={`lbl-${pt.id}`}
                x={coordsA[idx].x}
                y={padT + plotH + 22}
                textAnchor="middle"
                fill={axisTextColor}
                fontSize="10.5"
                fontWeight="500"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {pt.timestamp}
              </text>
            );
          })}

          {/* Ponta ao vivo com halo suave */}
          {lastCoordA && isLive && isNodeOnline && !isInspecting && (
            <g>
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

          {/* Crosshair vertical suave e halos nos pontos inspecionados */}
          {activeCoordA && isInspecting && (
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

        {/* Tooltip flutuante em vidro ao passar o mouse ou fixar ponto */}
        {isInspecting && activePoint && activeCoordA && (
          <Box
            sx={{
              pointerEvents: 'none',
              position: 'absolute',
              top: 8,
              left: `${tooltipLeftPct}%`,
              transform: flipTooltipLeft ? 'translateX(calc(-100% - 14px))' : 'translateX(14px)',
              minWidth: 186,
              px: 1.5,
              py: 1.15,
              borderRadius: 1.75,
              border: `1px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)'}`,
              bgcolor: isDark ? 'rgba(11, 14, 22, 0.88)' : 'rgba(255, 255, 255, 0.92)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              boxShadow: isDark
                ? '0 14px 32px -8px rgba(0, 0, 0, 0.65)'
                : '0 12px 28px -8px rgba(15, 23, 42, 0.16)',
              transition: 'left 70ms linear',
              zIndex: 2,
            }}
          >
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 0.6 }}>
              <Typography
                variant="caption"
                sx={{
                  fontFamily: 'var(--font-monospace)',
                  fontWeight: 800,
                  fontSize: '0.7rem',
                  color: primaryAccent,
                }}
              >
                {activePoint.timestamp}
              </Typography>
              {activePoint.isPeak && (
                <Typography
                  variant="caption"
                  sx={{
                    fontSize: '0.64rem',
                    fontWeight: 800,
                    color: 'warning.main',
                    textTransform: 'uppercase',
                  }}
                >
                  Pico
                </Typography>
              )}
            </Stack>

            <Typography
              variant="caption"
              sx={{
                display: 'block',
                fontWeight: 700,
                color: 'text.primary',
                fontSize: '0.73rem',
                mb: 0.75,
              }}
            >
              {activePoint.eventLabel}
            </Typography>

            <Stack spacing={0.4}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}>
                <Stack direction="row" spacing={0.65} sx={{ alignItems: 'center' }}>
                  <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: primaryStart }} />
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
                    {primaryLabel}
                  </Typography>
                </Stack>
                <Typography
                  variant="caption"
                  sx={{ fontWeight: 800, color: 'text.primary', fontVariantNumeric: 'tabular-nums', fontSize: '0.72rem' }}
                >
                  {formatSpeed(activePrimaryValue)}
                </Typography>
              </Stack>

              <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}>
                <Stack direction="row" spacing={0.65} sx={{ alignItems: 'center' }}>
                  <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: secondaryStart }} />
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
                    {secondaryLabel}
                  </Typography>
                </Stack>
                <Typography
                  variant="caption"
                  sx={{ fontWeight: 800, color: 'text.primary', fontVariantNumeric: 'tabular-nums', fontSize: '0.72rem' }}
                >
                  {formatSpeed(activeSecondaryValue)}
                </Typography>
              </Stack>
            </Stack>
          </Box>
        )}
      </Box>
    </Box>
  );
}

export default IPFSBandwidthChart;
