import type { VolumeInfo } from 'src/platform/tauri/storage/contracts/storage-contracts';

import { useNavigate } from 'react-router';
import React, { useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { StorageBridge } from 'src/platform/tauri/storage/storage-bridge';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';
import { StatusBadge } from 'src/shared/components/data-display';

import { useIpfsDaemon } from '../../hooks/use-ipfs-daemon';
import { useStorageJobs } from '../../hooks/use-storage-jobs';
import { useIpfsStorage } from '../../hooks/use-ipfs-storage';
import { useStorageCatalog } from '../../hooks/use-storage-catalog';
import { StorageVolumesPanel } from '../components/storage-volumes-panel';
import { IpfsStorageProviders } from '../components/ipfs-storage-providers';
import { IpfsDataActivityCard } from '../components/ipfs-data-activity-card';
import { IpfsStorageOverviewCard } from '../components/ipfs-storage-overview-card';

/**
 * Visão Principal do Módulo Armazenamento & Custódia (exclusiva do **DevOS Node**).
 *
 * O DevOS Cockpit utiliza `CockpitIpfsView` (100% isolada de `StorageDatabase`).
 */
export function IpfsView() {
  const navigate = useNavigate();
  const { status, refresh: refreshDaemon, isOnline } = useIpfsDaemon();
  const { files } = useIpfsStorage();
  const { overview, activitySeries } = useStorageCatalog();
  const {
    jobs,
    pausedQueue,
    alerts,
    pauseQueue,
    resumeQueue,
    cancelJob,
    retryJob,
    verifyLocalIntegrity,
  } = useStorageJobs();
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveAccountHint, setDriveAccountHint] = useState<string | null>(null);
  const [asppibraConnected, setAsppibraConnected] = useState(false);
  const [asppibraAccountHint, setAsppibraAccountHint] = useState<string | null>(null);
  const [asppibraQuotaBytes, setAsppibraQuotaBytes] = useState(0);
  const [syncBusy, setSyncBusy] = useState(false);
  const [volumes, setVolumes] = useState<VolumeInfo[]>([]);
  const [volumesLoading, setVolumesLoading] = useState(false);

  const loadVolumes = useCallback(async () => {
    setVolumesLoading(true);
    try {
      const list = await StorageBridge.listVolumes();
      setVolumes(list);
    } catch {
      // Cofre pode estar bloqueado durante o render inicial
    } finally {
      setVolumesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVolumes();
  }, [loadVolumes]);

  const handleRescanVolumes = async () => {
    setVolumesLoading(true);
    try {
      const list = await StorageBridge.rescanVolumes();
      setVolumes(list);
      toast.success('Volumes de armazenamento reescaneados.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao reescanear volumes.');
    } finally {
      setVolumesLoading(false);
    }
  };

  const handleRelocateBlobs = async (sourceVolumeId: string) => {
    try {
      const res = await StorageBridge.relocateBlobsNative(sourceVolumeId);
      if (!res.cancelled) {
        toast.success('Realocação retomável de blobs enfileirada.');
        void loadVolumes();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao iniciar realocação de blobs.');
    }
  };

  const hasConflictAlert = alerts.some(
    (a) => a.code === 'CONFLICT' || a.code === 'WRITER_LEASE_SUPERSEDED'
  );
  const hasRotationPendingAlert = alerts.some((a) => a.code === 'ROTATION_SYNC_PENDING');
  const hasOfflineVolumeAlert =
    alerts.some((a) => a.code === 'OFFLINE_VOLUME') ||
    volumes.some((v) => v.state === 'OFFLINE_VOLUME');

  const handleConnectAsppibra = async () => {
    try {
      const res = await StorageBridge.connectAsppibraProvider(true);
      setAsppibraConnected(res.connected);
      setAsppibraAccountHint(res.accountHint);
      setAsppibraQuotaBytes(res.quotaBytes ?? 0);
      toast.success(`Armazenamento Gerenciado ASPPIBRA conectado (${res.accountHint}).`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Falha ao conectar ao Armazenamento ASPPIBRA.'
      );
    }
  };

  const handleDisconnectAsppibra = async () => {
    try {
      await StorageBridge.disconnectProvider('asppibra_managed', false);
      setAsppibraConnected(false);
      setAsppibraAccountHint(null);
      setAsppibraQuotaBytes(0);
      toast.info('Armazenamento Gerenciado ASPPIBRA desconectado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao desconectar ASPPIBRA.');
    }
  };

  const handleConnectDrive = async () => {
    try {
      const res = await StorageBridge.connectGoogleDrive(true);
      setDriveConnected(res.connected);
      setDriveAccountHint(res.accountHint);
      toast.success(`Google Drive conectado (${res.accountHint}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao conectar Google Drive.');
    }
  };

  const handleDisconnectDrive = async () => {
    try {
      await StorageBridge.disconnectProvider('google_drive', false);
      setDriveConnected(false);
      setDriveAccountHint(null);
      toast.info('Google Drive desconectado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao desconectar Google Drive.');
    }
  };

  const handleSyncDrive = async () => {
    setSyncBusy(true);
    try {
      const res = await StorageBridge.syncItems({ providers: ['google_drive'] });
      if (res.conflictDetected) {
        toast.warning(
          `Conflito Single-Writer detectado (${res.conflictCode ?? 'CONFLICT'}). Exclusões remotas suspensas.`
        );
      } else {
        toast.success(
          `Sincronizado: ${res.syncedObjectsCount} objeto(s) cifrado(s) (snapshot seq ${res.snapshotSeq ?? '-'}).`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao sincronizar com Google Drive.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleResolveConflict = async (resolution: 'adopt_remote' | 'publish_local') => {
    try {
      const res = await StorageBridge.resolveConflict('google_drive', resolution);
      toast.success(
        resolution === 'adopt_remote'
          ? `Conflito resolvido adotando remoto (backup pre_adopt: ${res.backupId ?? '-'}).`
          : 'Conflito resolvido publicando catálogo local com nova época de escrita.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao resolver conflito.');
    }
  };

  const seriesByPeriod = activitySeries
    ? { [activitySeries.period]: activitySeries.buckets }
    : undefined;

  return (
    <Box
      sx={{
        p: { xs: 1.5, sm: 2.5, md: 3 },
        maxWidth: 1400,
        mx: 'auto',
        width: '100%',
        minWidth: 0,
      }}
    >
      {/* Cabeçalho */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          alignItems: { xs: 'flex-start', sm: 'center' },
          justifyContent: 'space-between',
          gap: 2,
          mb: 3.5,
          pb: 2.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
          minWidth: 0,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 0.5 }}>
            <Typography
              variant="h3"
              sx={{
                fontWeight: 800,
                letterSpacing: '-0.02em',
                fontSize: { xs: '1.4rem', sm: '1.75rem', md: '2rem' },
                wordBreak: 'break-word',
              }}
            >
              Armazenamento &amp; Custódia
            </Typography>
            <StatusBadge
              status={isOnline ? 'ACTIVE' : 'OFFLINE'}
              label={isOnline ? 'Daemon Operacional' : 'Daemon Inativo'}
            />
          </Box>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Gerencie seu catálogo local verificado, integridade, fila de tarefas e publicações IPFS.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            disabled={syncBusy}
            startIcon={<Iconify icon="solar:cloud-upload-bold-duotone" width={18} />}
            onClick={() => void handleSyncDrive()}
          >
            Sincronizar Drive
          </Button>
          <Button
            variant="outlined"
            startIcon={<Iconify icon="solar:shield-check-bold-duotone" width={18} />}
            onClick={async () => {
              try {
                await verifyLocalIntegrity();
                toast.success('Verificação local de integridade enfileirada.');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Falha ao iniciar verificação.');
              }
            }}
          >
            Verificar Integridade
          </Button>
        </Stack>
      </Box>

      {/* Banner de volume externo desconectado (Princípio 3) */}
      {hasOfflineVolumeAlert && (
        <Alert
          severity="warning"
          sx={{ mb: 2.5 }}
          action={
            <Button color="inherit" size="small" onClick={() => void handleRescanVolumes()}>
              Reescanear
            </Button>
          }
        >
          Um volume externo de armazenamento está desconectado (OFFLINE_VOLUME). Nenhum arquivo foi
          excluído da nuvem — reconecte o disco e clique em &quot;Reescanear&quot;.
        </Alert>
      )}

      {/* Banner de rotação multi-provedor pendente */}
      {hasRotationPendingAlert && (
        <Alert severity="warning" sx={{ mb: 2.5 }}>
          Rotação da Recovery Key pendente em um dos provedores conectados. A Recovery Key anterior
          permanece ativa até confirmação integral.
        </Alert>
      )}

      {/* Banner de reconciliação Single-Writer em conflito */}
      {hasConflictAlert && (
        <Alert
          severity="error"
          sx={{ mb: 2.5 }}
          action={
            <Stack direction="row" spacing={1}>
              <Button
                color="inherit"
                size="small"
                onClick={() => void handleResolveConflict('adopt_remote')}
              >
                Adotar Remoto
              </Button>
              <Button
                color="inherit"
                size="small"
                onClick={() => void handleResolveConflict('publish_local')}
              >
                Publicar Local
              </Button>
            </Stack>
          }
        >
          Conflito Single-Writer detectado: exclusões remotas foram suspensas automaticamente até
          reconciliação explícita.
        </Alert>
      )}

      {/* Alertas de integridade / manifesto (sem PII) */}
      {alerts.length > 0 && (
        <Stack spacing={1} sx={{ mb: 2.5 }}>
          {alerts.map((alert, idx) => (
            <Alert key={`${alert.code}-${idx}`} severity="warning">
              {`[${alert.code}] ${alert.message}`}
            </Alert>
          ))}
        </Stack>
      )}

      {/* Cards de Provedores e Cotas de Armazenamento no Topo */}
      <Box sx={{ mb: 3 }}>
        <IpfsStorageProviders
          localRepoBytes={status?.repo_size_bytes ?? 0}
          localQuotaBytes={status?.storage_max_bytes ?? 0}
          managedLocalBytes={overview?.totalManagedBytes ?? 0}
          managedLocalFilesCount={overview?.totalFiles ?? 0}
          googleDriveConnected={driveConnected}
          googleDriveAccountHint={driveAccountHint}
          asppibraConnected={asppibraConnected}
          asppibraAccountHint={asppibraAccountHint}
          asppibraQuotaBytes={asppibraQuotaBytes}
          onConnectGoogleDrive={() => void handleConnectDrive()}
          onDisconnectGoogleDrive={() => void handleDisconnectDrive()}
          onConnectAsppibra={() => void handleConnectAsppibra()}
          onDisconnectAsppibra={() => void handleDisconnectAsppibra()}
          onRefreshLocal={refreshDaemon}
          onSelectProvider={(providerId) => navigate(`/devos/ipfs/${providerId}`)}
        />
      </Box>

      {/* Atividade de Dados + Visão Geral de Armazenamento */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            lg: 'minmax(0, 2fr) minmax(0, 1fr)',
          },
          gap: { xs: 2, sm: 2.5, md: 3 },
          width: '100%',
          minWidth: 0,
          mb: 3,
        }}
      >
        <IpfsDataActivityCard seriesByPeriod={seriesByPeriod} />
        <IpfsStorageOverviewCard
          files={files}
          overview={overview}
          totalQuotaBytes={status?.storage_max_bytes ?? 0}
        />
      </Box>

      {/* Painel de Volumes Externos & Interno (Fase 5 — DevOS Node) */}
      <StorageVolumesPanel
        volumes={volumes}
        loading={volumesLoading}
        onRescan={() => void handleRescanVolumes()}
        onRelocate={(volId) => void handleRelocateBlobs(volId)}
      />

      {/* Fila Real de Jobs Cooperativos (Fase 1B) */}
      <Card sx={{ p: 2.5 }}>
        <Stack
          direction="row"
          sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              Fila de Operações Locais
            </Typography>
            <Chip
              size="small"
              color={pausedQueue ? 'warning' : 'success'}
              variant="outlined"
              label={pausedQueue ? 'Pausada' : 'Ativa'}
            />
          </Stack>

          <Button
            size="small"
            variant="outlined"
            onClick={() => void (pausedQueue ? resumeQueue() : pauseQueue())}
          >
            {pausedQueue ? 'Retomar fila' : 'Pausar fila'}
          </Button>
        </Stack>

        {jobs.length === 0 ? (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Nenhuma tarefa em andamento no motor local.
          </Typography>
        ) : (
          <Stack spacing={1}>
            {jobs.slice(0, 8).map((job) => (
              <Box
                key={job.jobId}
                sx={{
                  p: 1.25,
                  borderRadius: 1.25,
                  border: '1px solid',
                  borderColor: 'divider',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {`${job.jobType} · ${job.state}`}
                  </Typography>
                  {job.lastError && (
                    <Typography variant="caption" sx={{ color: 'error.main' }}>
                      {job.lastError}
                    </Typography>
                  )}
                </Box>

                <Stack direction="row" spacing={0.5}>
                  {['QUEUED', 'RUNNING', 'PAUSED', 'AWAITING_UNLOCK'].includes(job.state) && (
                    <IconButton
                      size="small"
                      aria-label="Cancelar tarefa"
                      onClick={() => void cancelJob(job.jobId)}
                    >
                      <Iconify icon="solar:close-circle-bold-duotone" width={16} />
                    </IconButton>
                  )}
                  {['FAILED', 'CANCELLED'].includes(job.state) && (
                    <IconButton
                      size="small"
                      aria-label="Reexecutar tarefa"
                      onClick={() => void retryJob(job.jobId)}
                    >
                      <Iconify icon="solar:refresh-bold-duotone" width={16} />
                    </IconButton>
                  )}
                </Stack>
              </Box>
            ))}
          </Stack>
        )}
      </Card>
    </Box>
  );
}
