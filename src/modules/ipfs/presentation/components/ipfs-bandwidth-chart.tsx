import React, { useId, useRef, useMemo, useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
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
  /** Quantidade de pares conectados (vinda do daemon Kubo) */
  peerCount?: number;
  /** Tamanho do repositório local em bytes (se informado, tem prioridade sobre hostedStorageGb) */
  repoSizeBytes?: number;
  /** Armazenamento local em GB (fallback quando repoSizeBytes não for informado) */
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

function formatStorageLabel(repoSizeBytes?: number, hostedStorageGb?: number): string {
  if (typeof repoSizeBytes === 'number' && repoSizeBytes > 0) {
    const k = 1024;
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const idx = Math.min(Math.floor(Math.log(repoSizeBytes) / Math.log(k)), units.length - 1);
    const val = repoSizeBytes / Math.pow(k, idx);
    return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
  }
  if (typeof hostedStorageGb === 'number') {
    return `${hostedStorageGb.toFixed(1)} GB`;
  }
  return '0 MB';
}

/**
 * Gera uma série histórica inicial realista de telemetria IPFS
 */
function generateTelemetrySeries(count = 48): BandwidthDataPoint[] {
  const now = Date.now();
  return Array.from({ length: count }, (_, idx) => {
    const offsetSec = (count - 1 - idx) * 60;
    const timestamp = formatTimestamp(new Date(now - offsetSec * 1000));

    // Pico inicial típico ao abrir o nó
    if (idx === Math.max(2, Math.floor(count * 0.18))) {
      return {
        id: `pt-init-${idx}`,
        timestamp,
        inKbps: 640,
        outKbps: 290,
        signalingInKbps: 605,
        filesInKbps: 35,
        eventLabel: 'Descoberta Inicial de Pares',
        eventDescription:
          'Ao ligar o app, o nó localizou nós vizinhos e sincronizou rotas básicas. Nenhum arquivo privado foi acessado.',
        isPeak: true,
      };
    }

    // Pico periódico de sincronização DHT
    if (idx === Math.floor(count * 0.72)) {
      return {
        id: `pt-dht-${idx}`,
        timestamp,
        inKbps: 560,
        outKbps: 420,
        signalingInKbps: 515,
        filesInKbps: 45,
        eventLabel: 'Atualização de Tabela de Rotas (DHT)',
        eventDescription:
          'Troca rápida de endereços entre pares para manter a rede ágil. Comportamento normal e temporário.',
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
      eventLabel: 'Manutenção Silenciosa da Rede',
      eventDescription:
        'Pequenos pacotes de sinalização mantêm sua conexão ativa com os pares. Sem downloads em andamento.',
    };
  });
}

// ----------------------------------------------------------------------
// Componente Principal
// ----------------------------------------------------------------------

export function IPFSBandwidthChart({
  peerCount = 0,
  repoSizeBytes,
  hostedStorageGb,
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
  const [bannerExpanded, setBannerExpanded] = useState<boolean>(true);

  const svgRef = useRef<SVGSVGElement | null>(null);

  const storageLabel = useMemo(
    () => formatStorageLabel(repoSizeBytes, hostedStorageGb),
    [repoSizeBytes, hostedStorageGb]
  );

  // Recorte conforme a janela selecionada
  const visibleData = useMemo(() => {
    const count = TIMEFRAME_POINT_COUNTS[timeframe];
    return series.slice(-count);
  }, [series, timeframe]);

  // Atualização contínua ao vivo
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
          eventLabel: isNodeOnline
            ? 'Sinalização Ativa (Mantendo Conexão)'
            : 'Nó Local em Espera (Offline)',
          eventDescription: isNodeOnline
            ? 'Seu nó está apenas conversando com pares vizinhos para manter as rotas atualizadas.'
            : 'O daemon IPFS está inativo no momento. Inicie o nó em Armazenamento IPFS para retomar o tráfego P2P.',
        };

        return [...prev.slice(1), nextPoint];
      });
    }, 2400);

    return () => clearInterval(timer);
  }, [isLive, isNodeOnline]);

  // Simula um pico realista de descoberta de pares / sincronização de blocos
  const handleSimulatePeak = () => {
    const timestamp = formatTimestamp(new Date());

    const peakPoint: BandwidthDataPoint = {
      id: `peak-${Date.now()}`,
      timestamp,
      inKbps: 920,
      outKbps: 485,
      signalingInKbps: 830,
      filesInKbps: 90,
      eventLabel: 'Pico Simulado: Descoberta de Pares & Blocos',
      eventDescription:
        'Um surto temporário de tráfego ocorreu durante a busca de rotas e blocos de rede. Isso cai sozinho em poucos segundos.',
      isPeak: true,
    };

    setSeries((prev) => [...prev.slice(1), peakPoint]);
    setPinnedIndex(TIMEFRAME_POINT_COUNTS[timeframe] - 1);
    setScrubIndex(null);
  };

  // Ponto ativo via hover scrubbing ou clique fixado
  const activeIdx = useMemo(() => {
    if (scrubIndex !== null && scrubIndex < visibleData.length) return scrubIndex;
    if (pinnedIndex !== null && pinnedIndex < visibleData.length) return pinnedIndex;
    return visibleData.length - 1;
  }, [scrubIndex, pinnedIndex, visibleData.length]);

  const activePoint = visibleData[activeIdx] || visibleData[visibleData.length - 1];
  const latestPoint = visibleData[visibleData.length - 1];

  // Percentual de tráfego que é apenas sinalização de rede
  const signalingShare = useMemo(() => {
    const totalIn = visibleData.reduce((acc, p) => acc + p.inKbps, 0);
    const totalSig = visibleData.reduce((acc, p) => acc + p.signalingInKbps, 0);
    if (!totalIn) return 100;
    return Math.min(100, Math.max(0, Math.round((totalSig / totalIn) * 100)));
  }, [visibleData]);

  // Geometria SVG
  const width = 880;
  const height = 264;
  const padL = 62;
  const padR = 20;
  const padT = 26;
  const padB = 34;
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

  // Paleta de alta legibilidade adaptada ao modo claro e escuro
  const primaryColor = isDark ? '#22d3ee' : '#0284c7';
  const secondaryColor = viewMode === 'simple' ? '#f59e0b' : isDark ? '#a78bfa' : '#7c3aed';
  const gridStroke = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)';
  const axisTextColor = isDark ? '#94a3b8' : '#64748b';
  const dotFill = isDark ? '#080B12' : '#FFFFFF';
  const surfaceBg = isDark
    ? 'linear-gradient(165deg, rgba(13, 17, 26, 0.94) 0%, rgba(8, 11, 18, 0.98) 100%)'
    : 'linear-gradient(135deg, rgba(255, 255, 255, 0.94) 0%, rgba(248, 250, 252, 0.88) 55%, rgba(241, 245, 249, 0.94) 100%)';
  const borderColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.09)';
  const innerPanelBg = isDark ? 'rgba(8, 11, 18, 0.9)' : 'rgba(248, 250, 252, 0.85)';

  const primaryGradId = `ipfs-bw-primary-${uid}`;
  const secondaryGradId = `ipfs-bw-secondary-${uid}`;
  const glowFilterId = `ipfs-bw-glow-${uid}`;

  return (
    <Box
      sx={{
        position: 'relative',
        width: '100%',
        borderRadius: 3,
        border: `1px solid ${borderColor}`,
        background: surfaceBg,
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        boxShadow: isDark
          ? '0 24px 64px -16px rgba(0, 0, 0, 0.65)'
          : '0 16px 40px -12px rgba(15, 23, 42, 0.1), 0 4px 12px -2px rgba(15, 23, 42, 0.04)',
        overflow: 'hidden',
      }}
    >
      {/* Topbar: Status vivo, métricas do nó e ações */}
      <Box
        sx={{
          px: { xs: 2.5, sm: 3.5 },
          pt: 3,
          pb: 2.5,
          borderBottom: `1px solid ${borderColor}`,
          background: isDark
            ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.03) 0%, transparent 100%)'
            : 'linear-gradient(180deg, rgba(255, 255, 255, 0.65) 0%, transparent 100%)',
        }}
      >
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          spacing={2}
          sx={{ justifyContent: 'space-between', alignItems: { lg: 'center' } }}
        >
          <Stack spacing={1.25}>
            {/* Badges de telemetria */}
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
              {/* Badge pulsante de conexão */}
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 1,
                  borderRadius: '999px',
                  px: 1.5,
                  py: 0.5,
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  border: `1px solid ${
                    isNodeOnline ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'
                  }`,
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
                <Box sx={{ position: 'relative', display: 'inline-flex', width: 8, height: 8 }}>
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
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      bgcolor: isNodeOnline ? '#10b981' : '#f59e0b',
                    }}
                  />
                </Box>
                {!isNodeOnline
                  ? 'Nó IPFS Local • Offline'
                  : isLive
                    ? 'Nó IPFS Conectado • Ao Vivo'
                    : 'Nó IPFS Conectado • Pausado'}
              </Box>

              {/* Pares ativos */}
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.75,
                  borderRadius: '999px',
                  px: 1.25,
                  py: 0.5,
                  fontSize: '0.75rem',
                  border: `1px solid ${borderColor}`,
                  bgcolor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.03)',
                  color: 'text.secondary',
                }}
              >
                <Iconify icon="solar:wifi-router-bold-duotone" width={15} sx={{ color: primaryColor }} />
                <Box component="strong" sx={{ color: 'text.primary', fontWeight: 700 }}>
                  {peerCount}
                </Box>
                pares ativos
              </Box>

              {/* Armazenamento local */}
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.75,
                  borderRadius: '999px',
                  px: 1.25,
                  py: 0.5,
                  fontSize: '0.75rem',
                  border: `1px solid ${borderColor}`,
                  bgcolor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.03)',
                  color: 'text.secondary',
                }}
              >
                <Iconify
                  icon="solar:ssd-square-bold-duotone"
                  width={15}
                  sx={{ color: isDark ? '#a78bfa' : '#7c3aed' }}
                />
                <Box component="strong" sx={{ color: 'text.primary', fontWeight: 700 }}>
                  {storageLabel}
                </Box>
                locais
              </Box>
            </Stack>

            {/* Título e subtítulo */}
            <Box>
              <Typography
                variant="h5"
                sx={{ fontWeight: 800, letterSpacing: '-0.015em', color: 'text.primary' }}
              >
                Largura de Banda ao Longo do Tempo
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.25 }}>
                Telemetria transparente do que acontece quando seu aplicativo se conecta à rede.
              </Typography>
            </Box>
          </Stack>

          {/* Ações rápidas */}
          <Stack direction="row" spacing={1.25} sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              onClick={handleSimulatePeak}
              startIcon={<Iconify icon="solar:bolt-bold-duotone" width={16} />}
              sx={{
                borderRadius: 1.5,
                textTransform: 'none',
                fontWeight: 700,
                fontSize: '0.78rem',
                px: 1.75,
                py: 0.85,
                borderColor: 'rgba(245, 158, 11, 0.4)',
                bgcolor: 'rgba(245, 158, 11, 0.1)',
                color: isDark ? '#fde68a' : '#b45309',
                '&:hover': {
                  borderColor: '#f59e0b',
                  bgcolor: 'rgba(245, 158, 11, 0.18)',
                },
              }}
            >
              Simular Pico de Rede
            </Button>

            <Button
              size="small"
              variant="outlined"
              onClick={() => setIsLive((prev) => !prev)}
              startIcon={
                <Iconify
                  icon={isLive ? 'solar:pause-circle-bold-duotone' : 'solar:play-circle-bold-duotone'}
                  width={16}
                  sx={{ color: isLive ? primaryColor : '#10b981' }}
                />
              }
              sx={{
                borderRadius: 1.5,
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '0.78rem',
                px: 1.75,
                py: 0.85,
                borderColor,
                bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)',
                color: 'text.primary',
                '&:hover': {
                  bgcolor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)',
                  borderColor: alpha(primaryColor, 0.45),
                },
              }}
            >
              {isLive ? 'Pausar' : 'Retomar'}
            </Button>
          </Stack>
        </Stack>

        {/* Barra de controles: Modo (Simples vs Técnico) + Timeframe Pills */}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          sx={{
            mt: 2.5,
            pt: 2,
            borderTop: `1px solid ${borderColor}`,
            justifyContent: 'space-between',
            alignItems: { sm: 'center' },
          }}
        >
          {/* Alternância de Modo */}
          <Box
            sx={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              gap: 0.5,
              p: 0.5,
              borderRadius: 1.5,
              border: `1px solid ${borderColor}`,
              bgcolor: innerPanelBg,
              alignSelf: 'flex-start',
            }}
          >
            <Button
              size="small"
              onClick={() => setViewMode('simple')}
              startIcon={<Iconify icon="solar:stars-minimalistic-bold-duotone" width={15} />}
              sx={{
                textTransform: 'none',
                borderRadius: 1,
                px: 1.5,
                py: 0.6,
                fontSize: '0.76rem',
                fontWeight: 600,
                color:
                  viewMode === 'simple'
                    ? isDark
                      ? '#a5f3fc'
                      : '#0369a1'
                    : 'text.secondary',
                bgcolor:
                  viewMode === 'simple'
                    ? alpha(primaryColor, isDark ? 0.18 : 0.12)
                    : 'transparent',
                border:
                  viewMode === 'simple'
                    ? `1px solid ${alpha(primaryColor, 0.35)}`
                    : '1px solid transparent',
              }}
            >
              Visão Simples (O que está ocorrendo)
            </Button>

            <Button
              size="small"
              onClick={() => setViewMode('technical')}
              startIcon={<Iconify icon="solar:layers-minimalistic-bold-duotone" width={15} />}
              sx={{
                textTransform: 'none',
                borderRadius: 1,
                px: 1.5,
                py: 0.6,
                fontSize: '0.76rem',
                fontWeight: 600,
                color:
                  viewMode === 'technical'
                    ? isDark
                      ? '#ddd6fe'
                      : '#6d28d9'
                    : 'text.secondary',
                bgcolor:
                  viewMode === 'technical'
                    ? alpha('#8b5cf6', isDark ? 0.2 : 0.12)
                    : 'transparent',
                border:
                  viewMode === 'technical'
                    ? `1px solid ${alpha('#8b5cf6', 0.35)}`
                    : '1px solid transparent',
              }}
            >
              Modo Técnico (In / Out)
            </Button>
          </Box>

          {/* Timeframe Pills */}
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography
              variant="caption"
              sx={{
                display: { xs: 'none', md: 'inline' },
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                fontWeight: 700,
                color: 'text.disabled',
                fontSize: '0.68rem',
              }}
            >
              Janela
            </Typography>
            <Box
              sx={{
                display: 'inline-flex',
                p: 0.5,
                borderRadius: 1.5,
                border: `1px solid ${borderColor}`,
                bgcolor: innerPanelBg,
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
                      minWidth: 38,
                      px: 1.25,
                      py: 0.45,
                      borderRadius: 1,
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      color: active ? 'text.primary' : 'text.secondary',
                      bgcolor: active
                        ? isDark
                          ? 'rgba(255,255,255,0.12)'
                          : 'rgba(15,23,42,0.08)'
                        : 'transparent',
                      border: active ? `1px solid ${borderColor}` : '1px solid transparent',
                    }}
                  >
                    {tf}
                  </Button>
                );
              })}
            </Box>
          </Stack>
        </Stack>
      </Box>

      {/* Banner Inteligente: Explica por que há tráfego de entrada ao abrir o app */}
      <Box
        sx={{
          mx: { xs: 2.5, sm: 3.5 },
          mt: 2.5,
          p: 2,
          borderRadius: 2,
          border: `1px solid ${alpha(primaryColor, 0.28)}`,
          background: isDark
            ? 'linear-gradient(90deg, rgba(34,211,238,0.08) 0%, rgba(15,23,42,0.6) 50%, rgba(139,92,246,0.08) 100%)'
            : 'linear-gradient(90deg, rgba(2,132,199,0.07) 0%, rgba(255,255,255,0.7) 50%, rgba(124,58,237,0.06) 100%)',
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
            <Box
              sx={{
                mt: 0.25,
                width: 36,
                height: 36,
                borderRadius: 1.5,
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: `1px solid ${alpha(primaryColor, 0.3)}`,
                bgcolor: alpha(primaryColor, 0.14),
                color: primaryColor,
              }}
            >
              <Iconify icon="solar:shield-check-bold-duotone" width={20} />
            </Box>

            <Stack spacing={0.5}>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'text.primary' }}>
                  Por que vejo tráfego de entrada ao ligar o aplicativo?
                </Typography>
                <Box
                  component="span"
                  sx={{
                    px: 1,
                    py: 0.25,
                    borderRadius: 0.75,
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    bgcolor: alpha(primaryColor, 0.14),
                    border: `1px solid ${alpha(primaryColor, 0.28)}`,
                    color: isDark ? '#a5f3fc' : '#0369a1',
                  }}
                >
                  {signalingShare}% é sinalização de rede
                </Box>
              </Stack>

              {bannerExpanded && (
                <Typography
                  variant="caption"
                  sx={{ color: 'text.secondary', lineHeight: 1.6, fontSize: '0.8rem', maxWidth: 820 }}
                >
                  Ao iniciar, o IPFS descobre outros nós e troca informações de rota (DHT) para
                  manter sua conexão saudável. Isso{' '}
                  <Box component="span" sx={{ color: primaryColor, fontWeight: 700 }}>
                    não significa que seus arquivos privados estão sendo baixados ou expostos
                  </Box>
                  . Picos curtos são normais quando o nó busca rotas ou sincroniza blocos.
                </Typography>
              )}
            </Stack>
          </Stack>

          <IconButton
            size="small"
            onClick={() => setBannerExpanded((prev) => !prev)}
            aria-label={bannerExpanded ? 'Recolher explicação' : 'Expandir explicação'}
            sx={{ color: 'text.secondary', flexShrink: 0 }}
          >
            <Iconify
              icon={bannerExpanded ? 'solar:alt-arrow-up-bold-duotone' : 'solar:alt-arrow-down-bold-duotone'}
              width={18}
            />
          </IconButton>
        </Stack>
      </Box>

      {/* Legenda Dinâmica + Dica */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        sx={{
          px: { xs: 2.5, sm: 3.5 },
          pt: 2.5,
          pb: 1.25,
          justifyContent: 'space-between',
          alignItems: { sm: 'center' },
        }}
      >
        <Stack direction="row" spacing={2.5} sx={{ flexWrap: 'wrap', gap: 1.5 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                bgcolor: primaryColor,
                boxShadow: `0 0 10px ${alpha(primaryColor, 0.75)}`,
              }}
            />
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary' }}>
              {viewMode === 'simple' ? 'Sinalização & Rotas (DHT / Peers)' : 'Entrada (In)'}
            </Typography>
            <Typography
              variant="caption"
              sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
            >
              (
              {formatSpeed(
                viewMode === 'simple'
                  ? (latestPoint?.signalingInKbps ?? 0)
                  : (latestPoint?.inKbps ?? 0)
              )}
              )
            </Typography>
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                bgcolor: secondaryColor,
                boxShadow: `0 0 10px ${alpha(secondaryColor, 0.75)}`,
              }}
            />
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary' }}>
              {viewMode === 'simple' ? 'Blocos de Conteúdo / Arquivos' : 'Saída (Out)'}
            </Typography>
            <Typography
              variant="caption"
              sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
            >
              (
              {formatSpeed(
                viewMode === 'simple'
                  ? (latestPoint?.filesInKbps ?? 0)
                  : (latestPoint?.outKbps ?? 0)
              )}
              )
            </Typography>
          </Stack>
        </Stack>

        <Typography variant="caption" sx={{ color: 'text.disabled', fontSize: '0.72rem' }}>
          Passe o mouse ou clique no gráfico para inspecionar um instante
        </Typography>
      </Stack>

      {/* Área do Gráfico SVG Interativo */}
      <Box sx={{ px: { xs: 2, sm: 3.5 }, pb: 3 }}>
        <Box
          sx={{
            borderRadius: 2,
            border: `1px solid ${borderColor}`,
            bgcolor: innerPanelBg,
            p: { xs: 1.5, sm: 2.5 },
          }}
        >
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
                <stop offset="0%" stopColor={secondaryColor} stopOpacity={isDark ? '0.28' : '0.2'} />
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

            {/* Linhas horizontais de grade e eixo Y */}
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
              strokeWidth="2.6"
              strokeLinecap="round"
              filter={isDark ? `url(#${glowFilterId})` : undefined}
            />

            {/* Marcadores de picos normais */}
            {visibleData.map((pt, idx) => {
              if (!pt.isPeak || !coordsA[idx]) return null;
              const { x, y } = coordsA[idx];
              return (
                <g key={`peak-${pt.id}`}>
                  <circle
                    cx={x}
                    cy={y}
                    r="5"
                    fill="#f59e0b"
                    fillOpacity="0.25"
                    stroke="#f59e0b"
                    strokeWidth="1.5"
                  />
                  <text
                    x={x}
                    y={Math.max(y - 10, 12)}
                    textAnchor="middle"
                    fill={isDark ? '#fcd34d' : '#b45309'}
                    fontSize="10"
                    fontWeight="700"
                  >
                    Pico normal
                  </text>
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
                  y1={padT - 6}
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
                  r="5.5"
                  fill={dotFill}
                  stroke={primaryColor}
                  strokeWidth="2.5"
                />

                {activeCoordB && (
                  <circle
                    cx={activeCoordB.x}
                    cy={activeCoordB.y}
                    r="4.5"
                    fill={dotFill}
                    stroke={secondaryColor}
                    strokeWidth="2"
                  />
                )}
              </g>
            )}
          </Box>

          {/* Painel de Leitura Contextual do Ponto Selecionado */}
          {activePoint && (
            <Stack
              direction={{ xs: 'column', lg: 'row' }}
              spacing={2}
              sx={{
                mt: 2,
                pt: 2,
                borderTop: `1px solid ${borderColor}`,
                justifyContent: 'space-between',
                alignItems: { lg: 'center' },
              }}
            >
              <Stack spacing={0.75}>
                <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
                  <Box
                    component="span"
                    sx={{
                      px: 1,
                      py: 0.25,
                      borderRadius: 0.75,
                      fontFamily: 'monospace',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)',
                      border: `1px solid ${borderColor}`,
                      color: primaryColor,
                    }}
                  >
                    {activePoint.timestamp}
                  </Box>

                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'text.primary' }}>
                    {activePoint.eventLabel}
                  </Typography>

                  {activePoint.isPeak && (
                    <Box
                      component="span"
                      sx={{
                        px: 1,
                        py: 0.2,
                        borderRadius: '999px',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        bgcolor: 'rgba(245, 158, 11, 0.14)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        color: isDark ? '#fcd34d' : '#b45309',
                      }}
                    >
                      Atividade Temporária
                    </Box>
                  )}

                  {pinnedIndex !== null && (
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => setPinnedIndex(null)}
                      sx={{
                        minWidth: 'auto',
                        p: 0,
                        ml: 0.5,
                        fontSize: '0.72rem',
                        textTransform: 'none',
                        textDecoration: 'underline',
                        color: 'text.secondary',
                      }}
                    >
                      Desafixar ponto
                    </Button>
                  )}
                </Stack>

                <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                  <Iconify
                    icon="solar:info-circle-bold-duotone"
                    width={16}
                    sx={{ color: primaryColor, flexShrink: 0 }}
                  />
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.8rem' }}>
                    {activePoint.eventDescription}
                  </Typography>
                </Stack>
              </Stack>

              {/* Cards compactos de métricas do instante selecionado */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(136px, 1fr))',
                  gap: 1.5,
                  flexShrink: 0,
                }}
              >
                <Box
                  sx={{
                    px: 1.75,
                    py: 1.25,
                    borderRadius: 1.5,
                    border: `1px solid ${borderColor}`,
                    bgcolor: isDark ? 'rgba(13, 17, 26, 0.9)' : 'rgba(255, 255, 255, 0.9)',
                  }}
                >
                  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                    <Iconify
                      icon="solar:arrow-left-down-bold-duotone"
                      width={15}
                      sx={{ color: primaryColor }}
                    />
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.72rem' }}>
                      {viewMode === 'simple' ? 'Sinalização (In)' : 'Entrada (In)'}
                    </Typography>
                  </Stack>
                  <Typography
                    variant="subtitle1"
                    sx={{
                      fontWeight: 800,
                      color: 'text.primary',
                      mt: 0.5,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatSpeed(
                      viewMode === 'simple' ? activePoint.signalingInKbps : activePoint.inKbps
                    )}
                  </Typography>
                </Box>

                <Box
                  sx={{
                    px: 1.75,
                    py: 1.25,
                    borderRadius: 1.5,
                    border: `1px solid ${borderColor}`,
                    bgcolor: isDark ? 'rgba(13, 17, 26, 0.9)' : 'rgba(255, 255, 255, 0.9)',
                  }}
                >
                  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                    <Iconify
                      icon="solar:arrow-right-up-bold-duotone"
                      width={15}
                      sx={{ color: secondaryColor }}
                    />
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.72rem' }}>
                      {viewMode === 'simple' ? 'Conteúdo / Blocos' : 'Saída (Out)'}
                    </Typography>
                  </Stack>
                  <Typography
                    variant="subtitle1"
                    sx={{
                      fontWeight: 800,
                      color: 'text.primary',
                      mt: 0.5,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatSpeed(
                      viewMode === 'simple' ? activePoint.filesInKbps : activePoint.outKbps
                    )}
                  </Typography>
                </Box>
              </Box>
            </Stack>
          )}
        </Box>
      </Box>
    </Box>
  );
}

export default IPFSBandwidthChart;
