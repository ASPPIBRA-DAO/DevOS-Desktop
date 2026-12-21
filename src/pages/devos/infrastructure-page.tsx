import { varAlpha } from 'minimal-shared/utils';
import React, { useMemo, useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';

import { PowerButton } from 'src/shared/components/power-button';

import { CONFIG } from 'src/global-config';
import { Iconify } from 'src/components/iconify';

import {
  useIpfsDaemon,
  useIpfsStorage,
  useHostTelemetry,
  useIpfsBandwidth,
  useIpfsSwarmPeers,
  IPFSBandwidthChart,
  IpfsSwarmPeersPanel,
  IpfsPinningReadinessSection,
} from 'src/modules/ipfs';

// ----------------------------------------------------------------------

const metadata = { title: `DevOS Cockpit - Infrastructure - ${CONFIG.appName}` };

type PreviewScenario = 'public' | 'nat' | 'zero_peers' | 'offline';

export function InfrastructurePage() {
  const theme = useTheme();
  const [previewScenario] = useState<PreviewScenario>('public');

  const {
    isOnline,
    actionLoading,
    error: daemonError,
    startDaemon,
    stopDaemon,
    restartDaemon,
    peerId,
    peersCount,
    repoSizeBytes,
    storageMaxBytes,
    addresses,
    version,
    isDevOsSpawned,
  } = useIpfsDaemon();

  const {
    points: hostSamples,
    latest: latestHostTelemetry,
    error: hostTelemetryError,
    isPreviewMode,
  } = useHostTelemetry({
    isNodeOnline: previewScenario !== 'offline' && isOnline,
    paused: actionLoading,
  });

  const effectiveOnline = isPreviewMode ? previewScenario !== 'offline' && isOnline : isOnline;

  const { files, refreshFiles } = useIpfsStorage();

  const {
    points: bandwidthSamples,
    latest: latestBandwidthStats,
    error: bandwidthError,
    metricsDisabled: bandwidthMetricsDisabled,
  } = useIpfsBandwidth(effectiveOnline, { paused: actionLoading });

  const {
    snapshot: swarmPeersSnapshot,
    isLoading: swarmPeersLoading,
    isRefreshing: swarmPeersRefreshing,
    error: swarmPeersError,
    refresh: refreshSwarmPeers,
  } = useIpfsSwarmPeers({ enabled: effectiveOnline && !actionLoading });

  useEffect(() => {
    if (effectiveOnline) {
      void refreshFiles();
    }
  }, [effectiveOnline, refreshFiles]);

  const managedPinsCount = files.length;
  const managedPinsSizeBytes = useMemo(
    () =>
      files.reduce(
        (acc, item) => acc + (Number.isFinite(item.size_bytes) ? item.size_bytes : 0),
        0
      ),
    [files]
  );

  const canTogglePower = !actionLoading && (!effectiveOnline || isDevOsSpawned);
  const canRestartNode = !actionLoading && effectiveOnline && isDevOsSpawned;

  const powerLabel = actionLoading
    ? effectiveOnline
      ? 'Encerrando nó...'
      : 'Iniciando nó...'
    : effectiveOnline
      ? isDevOsSpawned
        ? 'Nó Ativo (DevOS)'
        : 'Nó Externo Ativo'
      : 'Nó Desligado';

  const powerTooltip =
    effectiveOnline && !isDevOsSpawned
      ? 'Daemon externo em execução fora do ciclo do DevOS (protegido contra desligamento).'
      : effectiveOnline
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
          color: effectiveOnline ? 'success.dark' : 'text.disabled',
          ...theme.applyStyles('dark', {
            color: effectiveOnline ? 'success.light' : 'text.disabled',
          }),
        }}
      >
        {powerLabel}
      </Typography>

      {effectiveOnline && isDevOsSpawned && (
        <Tooltip title="Reiniciar nó local gerenciado pelo DevOS">
          <span>
            <IconButton
              size="small"
              disabled={!canRestartNode}
              onClick={() => {
                void restartDaemon();
              }}
              aria-label="Reiniciar nó local"
            >
              <Iconify icon="solar:restart-bold" width={17} />
            </IconButton>
          </span>
        </Tooltip>
      )}

      <PowerButton
        checked={effectiveOnline}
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
        {/* 1ª Seção (Topo): Telemetria do Sistema & Rede */}
        <Box sx={{ mb: 4 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{
              mb: 2,
              justifyContent: 'space-between',
              alignItems: { xs: 'flex-start', sm: 'center' },
            }}
          >
            <Chip
              label="TELEMETRIA DO SISTEMA & REDE"
              size="small"
              sx={{
                height: 22,
                fontSize: '0.68rem',
                fontWeight: 800,
                letterSpacing: '0.06em',
                bgcolor: primaryTint(0.14),
                color: 'primary.dark',
                borderRadius: 1,
                ...theme.applyStyles('dark', { color: 'primary.light' }),
              }}
            />

            {powerControl}
          </Stack>

          {daemonError && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {daemonError}
            </Alert>
          )}

          <IPFSBandwidthChart
            samples={bandwidthSamples}
            latestStats={latestBandwidthStats}
            hostSamples={hostSamples}
            latestHost={latestHostTelemetry}
            hostError={hostTelemetryError}
            metricsError={bandwidthError}
            metricsDisabled={bandwidthMetricsDisabled}
            isPreviewMode={isPreviewMode}
            peerCount={peersCount}
            repoSizeBytes={repoSizeBytes}
            isNodeOnline={effectiveOnline}
            isLive={!actionLoading}
            initialTimeframe="15m"
            initialMode="machine"
          />
        </Box>

        {/* 2ª Seção (Meio): Nó Local & Rede de Pinning */}
        <IpfsPinningReadinessSection
          isNodeOnline={effectiveOnline}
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
        />

        {/* 3ª Seção (Base): Enxame libp2p & Conexões */}
        <Box>
          <Box sx={{ mb: 2 }}>
            <Chip
              label="ENXAME LIBP2P & CONEXÕES"
              size="small"
              sx={{
                height: 22,
                fontSize: '0.68rem',
                fontWeight: 800,
                letterSpacing: '0.06em',
                bgcolor: primaryTint(0.14),
                color: 'primary.dark',
                borderRadius: 1,
                ...theme.applyStyles('dark', { color: 'primary.light' }),
              }}
            />
          </Box>

          <IpfsSwarmPeersPanel
            isNodeOnline={effectiveOnline}
            isStartingNode={actionLoading && !effectiveOnline}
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
      </Box>
    </>
  );
}

export default InfrastructurePage;
