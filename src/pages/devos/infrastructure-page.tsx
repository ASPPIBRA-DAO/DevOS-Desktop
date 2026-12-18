import React from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';

import { PowerButton } from 'src/shared/components/power-button';
import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';

import { CONFIG } from 'src/global-config';
import { Iconify } from 'src/components/iconify';

import {
  useIpfsDaemon,
  useIpfsBandwidth,
  useIpfsSwarmPeers,
  IPFSBandwidthChart,
  IpfsSwarmPeersPanel,
} from 'src/modules/ipfs';

// ----------------------------------------------------------------------

const metadata = { title: `DevOS Cockpit - Infrastructure - ${CONFIG.appName}` };

interface PinningNode {
  id: string;
  flag: string;
  location: string;
  apy: string;
  operatorStatus: string;
  stake: string;
  monthlyReward: string;
  latency: string;
  uptime: string;
  operationalLoad: number;
}

const PINNING_NODES: PinningNode[] = [
  {
    id: 'node-gru-01',
    flag: '🇧🇷',
    location: 'São Paulo',
    apy: '+8.5% APY',
    operatorStatus: 'Verificado',
    stake: '50.000 ASPP',
    monthlyReward: 'R$ 1.450,00',
    latency: '4 ms',
    uptime: '99.98%',
    operationalLoad: 18,
  },
  {
    id: 'node-gig-01',
    flag: '🇧🇷',
    location: 'Rio de Janeiro',
    apy: '+8.2% APY',
    operatorStatus: 'Verificado',
    stake: '45.000 ASPP',
    monthlyReward: 'R$ 1.320,00',
    latency: '9 ms',
    uptime: '99.95%',
    operationalLoad: 12,
  },
  {
    id: 'node-mia-01',
    flag: '🇺🇸',
    location: 'Miami',
    apy: '+9.1% APY',
    operatorStatus: 'Verificado',
    stake: '60.000 ASPP',
    monthlyReward: 'R$ 1.780,00',
    latency: '32 ms',
    uptime: '99.92%',
    operationalLoad: 45,
  },
  {
    id: 'node-iad-01',
    flag: '🇺🇸',
    location: 'Virginia',
    apy: '+9.4% APY',
    operatorStatus: 'Verificado',
    stake: '75.000 ASPP',
    monthlyReward: 'R$ 2.100,00',
    latency: '41 ms',
    uptime: '99.99%',
    operationalLoad: 38,
  },
];

export function InfrastructurePage() {
  const theme = useTheme();
  const {
    isOnline,
    actionLoading,
    error: daemonError,
    startDaemon,
    stopDaemon,
    peersCount,
    repoSizeBytes,
    isDevOsSpawned,
  } = useIpfsDaemon();
  const {
    points: bandwidthSamples,
    latest: latestBandwidthStats,
    error: bandwidthError,
    metricsDisabled: bandwidthMetricsDisabled,
    isPreviewMode,
  } = useIpfsBandwidth(isOnline, { paused: actionLoading });
  const {
    snapshot: swarmPeersSnapshot,
    isLoading: swarmPeersLoading,
    isRefreshing: swarmPeersRefreshing,
    error: swarmPeersError,
    refresh: refreshSwarmPeers,
  } = useIpfsSwarmPeers({ enabled: isOnline && !actionLoading });

  const canTogglePower = !actionLoading && (!isOnline || isDevOsSpawned);
  const powerLabel = actionLoading
    ? isOnline
      ? 'Encerrando nó...'
      : 'Iniciando nó...'
    : isOnline
      ? isDevOsSpawned
        ? 'Nó Ativo (DevOS)'
        : 'Nó Externo Ativo'
      : 'Nó Desligado';
  const powerTooltip =
    isOnline && !isDevOsSpawned
      ? 'Daemon externo em execução fora do ciclo do DevOS (protegido contra desligamento).'
      : isOnline
        ? 'Desligar nó local gerenciado pelo DevOS'
        : 'Ligar nó local gerenciado pelo DevOS';

  const primaryTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.primary.mainChannel, opacity)
      : alpha(theme.palette.primary.main, opacity);

  return (
    <>
      <title>{metadata.title}</title>

      <Box
        sx={{
          p: { xs: 2, sm: 3, md: 4 },
          maxWidth: 1440,
          mx: 'auto',
          width: '100%',
        }}
      >
        {/* Monitoramento de Tráfego da Rede IPFS */}
        <Box sx={{ mb: 4 }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1.5,
              mb: 2,
            }}
          >
            <Chip
              label="MONITORAMENTO DE TRÁFEGO P2P"
              size="small"
              sx={{
                height: 22,
                fontSize: '0.65rem',
                fontWeight: 800,
                letterSpacing: '0.06em',
                bgcolor: primaryTint(0.12),
                color: 'primary.dark',
                borderRadius: 0.75,
                ...theme.applyStyles('dark', { color: 'primary.light' }),
              }}
            />

            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 700,
                  fontSize: '0.75rem',
                  color: isOnline ? 'success.dark' : 'text.disabled',
                  ...theme.applyStyles('dark', {
                    color: isOnline ? 'success.light' : 'text.disabled',
                  }),
                }}
              >
                {powerLabel}
              </Typography>
              <PowerButton
                checked={isOnline}
                disabled={!canTogglePower}
                onChange={(next) => {
                  void (next ? startDaemon() : stopDaemon());
                }}
                size="sm"
                variant="emerald"
                ariaLabel={powerTooltip}
                tooltip={powerTooltip}
              />
            </Stack>
          </Box>

          {daemonError && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {daemonError}
            </Alert>
          )}

          <IPFSBandwidthChart
            samples={bandwidthSamples}
            latestStats={latestBandwidthStats}
            metricsError={bandwidthError}
            metricsDisabled={bandwidthMetricsDisabled}
            isPreviewMode={isPreviewMode}
            peerCount={peersCount}
            repoSizeBytes={repoSizeBytes}
            isNodeOnline={isOnline}
            isLive={isOnline && !actionLoading}
            initialTimeframe="15m"
            initialMode="simple"
          />
        </Box>

        {/* Subheader da Seção: Rede de Pinning */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1.5,
            mb: 2,
          }}
        >
          <Chip
            label="REDE DE PINNING"
            size="small"
            sx={{
              height: 22,
              fontSize: '0.65rem',
              fontWeight: 800,
              letterSpacing: '0.06em',
              bgcolor: primaryTint(0.12),
              color: 'primary.dark',
              borderRadius: 0.75,
              ...theme.applyStyles('dark', { color: 'primary.light' }),
            }}
          />

          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                bgcolor: isOnline ? 'success.main' : 'warning.main',
                boxShadow: `0 0 8px ${
                  isOnline
                    ? (theme.vars?.palette.success.main ?? theme.palette.success.main)
                    : (theme.vars?.palette.warning.main ?? theme.palette.warning.main)
                }`,
              }}
            />
            <Typography
              variant="caption"
              sx={{
                fontWeight: 700,
                color: isOnline ? 'success.dark' : 'warning.dark',
                fontSize: '0.78rem',
                ...theme.applyStyles('dark', {
                  color: isOnline ? 'success.light' : 'warning.light',
                }),
              }}
            >
              {isOnline ? 'Todos os Nós Aptos a Recompensa' : 'Nó em Espera (Desligado)'}
            </Typography>
          </Stack>
        </Box>

        {/* Grid dos 4 Nós Operacionais */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: '1fr',
              sm: 'repeat(2, 1fr)',
              lg: 'repeat(4, 1fr)',
            },
            gap: 2.5,
            mb: 3.5,
          }}
        >
          {PINNING_NODES.map((node) => {
            const isWarningLoad = node.operationalLoad > 40;
            const progressColor = isWarningLoad ? 'warning.main' : 'primary.main';

            return (
              <Box
                key={node.id}
                sx={[
                  getLiquidGlassSx({ borderRadius: 20, borderWidth: 1.5, enableBlur: true }),
                  {
                    p: 2.5,
                  },
                ]}
              >
                {/* Cabeçalho do Card: ID do Nó + APY */}
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Iconify icon="solar:server-square-bold-duotone" width={18} sx={{ color: 'primary.main' }} />
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 800,
                        fontFamily: 'var(--font-monospace)',
                        color: 'text.primary',
                        fontSize: '0.82rem',
                      }}
                    >
                      {node.id}
                    </Typography>
                  </Stack>

                  <Chip
                    label={node.apy}
                    size="small"
                    sx={{
                      height: 20,
                      fontSize: '0.65rem',
                      fontWeight: 800,
                      bgcolor: 'primary.main',
                      color: 'primary.contrastText',
                      borderRadius: 1,
                      px: 0.5,
                    }}
                  />
                </Stack>

                {/* Localização com Bandeira */}
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 2 }}>
                  <Typography variant="body1" sx={{ fontSize: '1.05rem', lineHeight: 1 }}>
                    {node.flag}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800, color: 'text.primary', fontSize: '0.9rem' }}>
                    {node.location}
                  </Typography>
                </Stack>

                {/* Linha 1: Holder / Operador */}
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.74rem' }}>
                    Holder / Operador:
                  </Typography>
                  <Chip
                    label={node.operatorStatus}
                    size="small"
                    sx={{
                      height: 18,
                      fontSize: '0.62rem',
                      fontWeight: 800,
                      bgcolor: theme.vars
                        ? varAlpha(theme.vars.palette.success.mainChannel, 0.14)
                        : alpha(theme.palette.success.main, 0.14),
                      color: 'success.dark',
                      borderRadius: 0.75,
                      ...theme.applyStyles('dark', { color: 'success.light' }),
                    }}
                  />
                </Stack>

                {/* Linha 2: Stake em Garantia */}
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1.75 }}>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.74rem' }}>
                    Stake em Garantia:
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 800,
                      color: 'primary.dark',
                      fontSize: '0.82rem',
                      fontFamily: 'var(--font-monospace)',
                      ...theme.applyStyles('dark', { color: 'primary.light' }),
                    }}
                  >
                    {node.stake}
                  </Typography>
                </Stack>

                {/* Divisor sutil */}
                <Box sx={{ borderBottom: `1px solid ${theme.vars?.borders.subtle ?? theme.palette.divider}`, mb: 1.75 }} />

                {/* Linha 3: Recompensa do Mês */}
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.74rem' }}>
                    Recompensa do Mês:
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{
                      fontWeight: 800,
                      color: 'primary.dark',
                      fontSize: '1rem',
                      ...theme.applyStyles('dark', { color: 'primary.light' }),
                    }}
                  >
                    {node.monthlyReward}
                  </Typography>
                </Stack>

                {/* Linha 4: Latência • Uptime */}
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.74rem' }}>
                    Latência • Uptime:
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 700,
                      color: 'text.primary',
                      fontSize: '0.76rem',
                      fontFamily: 'var(--font-monospace)',
                    }}
                  >
                    {node.latency} • {node.uptime}
                  </Typography>
                </Stack>

                {/* Linha 5: Carga Operacional */}
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 0.75 }}>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.74rem' }}>
                    Carga Operacional:
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 800,
                      color: 'text.primary',
                      fontSize: '0.76rem',
                    }}
                  >
                    {node.operationalLoad}%
                  </Typography>
                </Stack>

                {/* Barra de Progresso Operacional */}
                <Box
                  sx={{
                    width: '100%',
                    height: 5,
                    bgcolor: theme.vars
                      ? varAlpha(theme.vars.palette.grey['500Channel'], 0.16)
                      : alpha(theme.palette.grey[500], 0.16),
                    borderRadius: 3,
                    overflow: 'hidden',
                  }}
                >
                  <Box
                    sx={{
                      width: `${node.operationalLoad}%`,
                      height: '100%',
                      bgcolor: progressColor,
                      borderRadius: 3,
                      transition: 'width 0.4s ease',
                    }}
                  />
                </Box>
              </Box>
            );
          })}
        </Box>

        {/* Seção Inferior: Peers Conectados no Enxame */}
        <IpfsSwarmPeersPanel
          isNodeOnline={isOnline}
          isStartingNode={actionLoading && !isOnline}
          onStartNode={() => {
            void startDaemon();
          }}
          snapshot={swarmPeersSnapshot}
          isLoading={swarmPeersLoading}
          isRefreshing={swarmPeersRefreshing}
          error={swarmPeersError}
          onRefresh={() => {
            void refreshSwarmPeers();
          }}
        />
      </Box>
    </>
  );
}

export default InfrastructurePage;
