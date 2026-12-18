import { varAlpha } from 'minimal-shared/utils';
import React, { useMemo, useEffect } from 'react';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';

import { PowerButton } from 'src/shared/components/power-button';

import { CONFIG } from 'src/global-config';

import {
  useIpfsDaemon,
  useIpfsStorage,
  useIpfsBandwidth,
  useIpfsSwarmPeers,
  IPFSBandwidthChart,
  IpfsSwarmPeersPanel,
  IpfsPinningReadinessSection,
} from 'src/modules/ipfs';

// ----------------------------------------------------------------------

const metadata = { title: `DevOS Cockpit - Infrastructure - ${CONFIG.appName}` };

export function InfrastructurePage() {
  const theme = useTheme();
  const {
    isOnline,
    actionLoading,
    error: daemonError,
    startDaemon,
    stopDaemon,
    peerId,
    peersCount,
    repoSizeBytes,
    storageMaxBytes,
    addresses,
    version,
    isDevOsSpawned,
  } = useIpfsDaemon();
  const { files, refreshFiles } = useIpfsStorage();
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

  useEffect(() => {
    if (isOnline) {
      void refreshFiles();
    }
  }, [isOnline, refreshFiles]);

  const managedPinsCount = files.length;
  const managedPinsSizeBytes = useMemo(
    () => files.reduce((acc, item) => acc + (Number.isFinite(item.size_bytes) ? item.size_bytes : 0), 0),
    [files]
  );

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

  const powerControl = (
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
  );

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
        {/* 1ª Seção (Topo): Nó Local & Rede de Pinning */}
        <IpfsPinningReadinessSection
          isNodeOnline={isOnline}
          peerId={peerId}
          version={version}
          isDevOsSpawned={isDevOsSpawned}
          repoSizeBytes={repoSizeBytes}
          storageMaxBytes={storageMaxBytes}
          addresses={addresses}
          managedPinsCount={managedPinsCount}
          managedPinsSizeBytes={managedPinsSizeBytes}
          inboundPeersCount={swarmPeersSnapshot?.inbound_count ?? 0}
          totalPeersCount={swarmPeersSnapshot?.total_count ?? peersCount}
          isPeersLoading={swarmPeersLoading}
          headerRightSlot={powerControl}
          bannerSlot={
            daemonError ? (
              <Alert severity="warning">{daemonError}</Alert>
            ) : undefined
          }
        />

        {/* 2ª Seção (Meio): Monitoramento de Tráfego da Rede IPFS */}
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
          </Box>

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

        {/* 3ª Seção (Base): Peers Conectados no Enxame */}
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
