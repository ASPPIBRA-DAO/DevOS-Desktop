import React, { useId, useRef, useMemo, useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { alpha, useTheme, keyframes } from '@mui/material/styles';

import { Iconify } from 'src/shared/components/iconify';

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
  initialTimeframe?: TimeframeOption;
  initialMode?: ViewModeOption;
}

// ----------------------------------------------------------------------
// Constantes e utilitários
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

// ----------------------------------------------------------------------
// Componente Principal (Card único clean focado na telemetria)
// ----------------------------------------------------------------------

export function IPFSBandwidthChart({
  isNodeOnline = true,
  initialTimeframe = '15m',
  initialMode = 'simple',
}: IPFSBandwidthChartProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const uid = useId().replace(/:/g, '');

  const [series, setSeries] = useState<BandwidthDataPoint[]>(() => generateTelemetrySeries(48));
  const [timeframe, setTimeframe] = useState<TimeframeOption>(initialTimeframe);
  const [viewMode, setViewMode] = useState<ViewModeOption>(initialMode);
  const [isLive, setIsLive] = useState<boolean>(true);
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

  const activeIdx = useMemo(() => {
    if (scrubIndex !== null && scrubIndex < visibleData.length) return scrubIndex;
    if (pinnedIndex !== null && pinnedIndex < visibleData.length) return pinnedIndex;
    return visibleData.length - 1;
  }, [scrubIndex, pinnedIndex, visibleData.length]);

  const activePoint = visibleData[activeIdx] || visibleData[visibleData.length - 1];

  // Geometria SVG
  const width = 920;
  const height = 236;
  const padL = 62;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxSpeed = useMemo(() => {
    const peakVal = Math.max(
      ...visibleData.map((d) =>
        viewMode === 'simple'
          ? Math.max(d.signalingInKbps, d.filesInKbps, 220)
          : Math.max(d.inKbps, d.outKbps, 220)
      )
    );
    return Math.ceil(peakVal / 250) * 250;
  }, [visibleData, viewMode]);

  const yTicks = [0, maxSpeed * 0.33, maxSpeed * 0.66, maxSpeed];

  const seriesA =
    viewMode === 'simple'
      ? visibleData.map((d) => d.signalingInKbps)
      : visibleData.map((d) => d.inKbps);

  const seriesB =
    viewMode === 'simple'
      ? visibleData.map((d) => d.filesInKbps)
      : visibleData.map((d) => d.outKbps);

  const getCoords = (values: number[]) =>
    values.map((val, idx) => {
      const x = padL + (values.length <= 1 ? plotW / 2 : (idx / (values.length - 1)) * plotW);
      const y = padT + plotH - (Math.min(val, maxSpeed) / maxSpeed) * plotH;
      return { x, y };
    });

  const buildCurvePath = (values: number[]) => {
    const pts = getCoords(values);
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = (p0.x + p1.x) / 2;
      d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(
        1
      )}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  };

  const buildAreaFill = (values: number[]) => {
    const curve = buildCurvePath(values);
    if (!curve) return '';
    const bottomY = padT + plotH;
    return `${curve} L ${(padL + plotW).toFixed(1)} ${bottomY} L ${padL.toFixed(1)} ${bottomY} Z`;
  };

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

  const coordsA = getCoords(seriesA);
  const coordsB = getCoords(seriesB);
  const activeCoordA = coordsA[activeIdx];
  const activeCoordB = coordsB[activeIdx];

  const primaryColor = isDark ? '#22d3ee' : '#0284c7';
  const secondaryColor = viewMode === 'simple' ? '#f59e0b' : isDark ? '#a78bfa' : '#7c3aed';
  const gridStroke = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)';
  const axisTextColor = isDark ? '#94a3b8' : '#64748b';
  const dotFill = isDark ? '#0D111A' : '#FFFFFF';
  const surfaceBg = isDark
    ? 'linear-gradient(165deg, rgba(13, 17, 26, 0.94) 0%, rgba(8, 11, 18, 0.98) 100%)'
    : 'linear-gradient(135deg, rgba(255, 255, 255, 0.92) 0%, rgba(248, 250, 252, 0.85) 55%, rgba(241, 245, 249, 0.92) 100%)';
  const borderColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.9)';
  const subtleBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)';
  const pillBg = isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 23, 42, 0.04)';

  const primaryGradId = `ipfs-bw-primary-${uid}`;
  const secondaryGradId = `ipfs-bw-secondary-${uid}`;
  const glowFilterId = `ipfs-bw-glow-${uid}`;

  const primaryLabel = viewMode === 'simple' ? 'Sinalização & Rotas' : 'Entrada (In)';
  const secondaryLabel = viewMode === 'simple' ? 'Conteúdo / Blocos' : 'Saída (Out)';
  const activePrimaryValue =
    viewMode === 'simple' ? (activePoint?.signalingInKbps ?? 0) : (activePoint?.inKbps ?? 0);
  const activeSecondaryValue =
    viewMode === 'simple' ? (activePoint?.filesInKbps ?? 0) : (activePoint?.outKbps ?? 0);

  return (
    <Box
      sx={{
        width: '100%',
        p: { xs: 2, sm: 3 },
        borderRadius: 2.5,
        border: `1px solid ${borderColor}`,
        background: surfaceBg,
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        boxShadow: isDark
          ? '0 20px 48px -16px rgba(0, 0, 0, 0.6)'
          : '0 12px 30px -8px rgba(15, 23, 42, 0.08), 0 4px 10px -2px rgba(15, 23, 42, 0.04)',
      }}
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
            sx={{ fontWeight: 800, letterSpacing: '-0.015em', color: 'text.primary' }}
          >
            Largura de Banda da Rede
          </Typography>

          {/* Indicador compacto de status */}
          <Stack
            direction="row"
            spacing={0.75}
            sx={{
              alignItems: 'center',
              px: 1.1,
              py: 0.3,
              borderRadius: '999px',
              fontSize: '0.7rem',
              fontWeight: 700,
              bgcolor: isNodeOnline
                ? 'rgba(16, 185, 129, 0.12)'
                : 'rgba(245, 158, 11, 0.12)',
              color: isNodeOnline
                ? isDark
                  ? '#6ee7b7'
                  : '#047857'
                : isDark
                  ? '#fcd34d'
                  : '#b45309',
            }}
          >
            <Box sx={{ position: 'relative', display: 'inline-flex', width: 7, height: 7 }}>
              {isLive && isNodeOnline && (
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    bgcolor: '#10b981',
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
                  bgcolor: isNodeOnline ? '#10b981' : '#f59e0b',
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
                px: 1.25,
                py: 0.35,
                fontSize: '0.72rem',
                fontWeight: 700,
                color: viewMode === 'simple' ? (isDark ? '#a5f3fc' : '#0369a1') : 'text.secondary',
                bgcolor:
                  viewMode === 'simple' ? alpha(primaryColor, isDark ? 0.18 : 0.12) : 'transparent',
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
                px: 1.25,
                py: 0.35,
                fontSize: '0.72rem',
                fontWeight: 700,
                color:
                  viewMode === 'technical' ? (isDark ? '#ddd6fe' : '#6d28d9') : 'text.secondary',
                bgcolor:
                  viewMode === 'technical'
                    ? alpha('#8b5cf6', isDark ? 0.2 : 0.12)
                    : 'transparent',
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
                        : '#FFFFFF'
                      : 'transparent',
                    boxShadow: active && !isDark ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
                  }}
                >
                  {tf}
                </Button>
              );
            })}
          </Box>

          {/* Pausar / Retomar */}
          <Tooltip title={isLive ? 'Pausar atualização ao vivo' : 'Retomar atualização ao vivo'}>
            <IconButton
              size="small"
              onClick={() => setIsLive((prev) => !prev)}
              sx={{
                border: `1px solid ${subtleBorder}`,
                bgcolor: pillBg,
                borderRadius: 1.25,
                color: isLive ? primaryColor : '#10b981',
              }}
            >
              <Iconify
                icon={isLive ? 'solar:pause-bold' : 'solar:play-bold'}
                width={15}
              />
            </IconButton>
          </Tooltip>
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
                width: 9,
                height: 9,
                borderRadius: '50%',
                bgcolor: primaryColor,
                boxShadow: `0 0 8px ${alpha(primaryColor, 0.7)}`,
              }}
            />
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary' }}>
              {primaryLabel}
            </Typography>
            <Typography
              variant="caption"
              sx={{ fontWeight: 800, color: primaryColor, fontVariantNumeric: 'tabular-nums' }}
            >
              {formatSpeed(activePrimaryValue)}
            </Typography>
          </Stack>

          <Stack direction="row" spacing={0.85} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                bgcolor: secondaryColor,
                boxShadow: `0 0 8px ${alpha(secondaryColor, 0.7)}`,
              }}
            />
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary' }}>
              {secondaryLabel}
            </Typography>
            <Typography
              variant="caption"
              sx={{ fontWeight: 800, color: secondaryColor, fontVariantNumeric: 'tabular-nums' }}
            >
              {formatSpeed(activeSecondaryValue)}
            </Typography>
          </Stack>
        </Stack>

        {activePoint && (
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography
              variant="caption"
              sx={{
                fontFamily: 'monospace',
                fontWeight: 700,
                color: 'text.secondary',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {activePoint.timestamp}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              •
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
              {activePoint.eventLabel}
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
                Desafixar
              </Button>
            )}
          </Stack>
        )}
      </Stack>

      {/* Gráfico SVG direto no card principal */}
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
          <linearGradient id={primaryGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={primaryColor} stopOpacity={isDark ? '0.34' : '0.24'} />
            <stop offset="75%" stopColor={primaryColor} stopOpacity="0.05" />
            <stop offset="100%" stopColor={primaryColor} stopOpacity="0" />
          </linearGradient>

          <linearGradient id={secondaryGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={secondaryColor} stopOpacity={isDark ? '0.26' : '0.18'} />
            <stop offset="100%" stopColor={secondaryColor} stopOpacity="0" />
          </linearGradient>

          <filter id={glowFilterId} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Grade horizontal e eixo Y */}
        {yTicks.map((val, idx) => {
          const y = padT + plotH - (val / maxSpeed) * plotH;
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={padL + plotW}
                y2={y}
                stroke={gridStroke}
                strokeDasharray={idx === 0 ? undefined : '4 4'}
                strokeWidth="1"
              />
              <text
                x={padL - 10}
                y={y + 4}
                textAnchor="end"
                fill={axisTextColor}
                fontSize="11"
                fontWeight="600"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatSpeed(val)}
              </text>
            </g>
          );
        })}

        {/* Área e curva secundária */}
        <path d={buildAreaFill(seriesB)} fill={`url(#${secondaryGradId})`} />
        <path
          d={buildCurvePath(seriesB)}
          fill="none"
          stroke={secondaryColor}
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Área e curva principal */}
        <path d={buildAreaFill(seriesA)} fill={`url(#${primaryGradId})`} />
        <path
          d={buildCurvePath(seriesA)}
          fill="none"
          stroke={primaryColor}
          strokeWidth="2.5"
          strokeLinecap="round"
          filter={isDark ? `url(#${glowFilterId})` : undefined}
        />

        {/* Marcadores discretos de pico */}
        {visibleData.map((pt, idx) => {
          if (!pt.isPeak || !coordsA[idx]) return null;
          const { x, y } = coordsA[idx];
          return (
            <circle
              key={`peak-${pt.id}`}
              cx={x}
              cy={y}
              r="4.5"
              fill="#f59e0b"
              fillOpacity="0.25"
              stroke="#f59e0b"
              strokeWidth="1.5"
            />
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
              y={padT + plotH + 20}
              textAnchor="middle"
              fill={axisTextColor}
              fontSize="11"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {pt.timestamp}
            </text>
          );
        })}

        {/* Crosshair vertical interativo */}
        {activeCoordA && (
          <g>
            <line
              x1={activeCoordA.x}
              y1={padT - 4}
              x2={activeCoordA.x}
              y2={padT + plotH}
              stroke={primaryColor}
              strokeWidth="1.25"
              strokeDasharray="3 3"
              opacity="0.85"
            />
            <circle
              cx={activeCoordA.x}
              cy={activeCoordA.y}
              r="5"
              fill={dotFill}
              stroke={primaryColor}
              strokeWidth="2.5"
            />
            {activeCoordB && (
              <circle
                cx={activeCoordB.x}
                cy={activeCoordB.y}
                r="4"
                fill={dotFill}
                stroke={secondaryColor}
                strokeWidth="2"
              />
            )}
          </g>
        )}
      </Box>
    </Box>
  );
}

export default IPFSBandwidthChart;
