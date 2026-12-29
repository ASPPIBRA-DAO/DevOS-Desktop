import React from 'react';
import { useNavigate } from 'react-router';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

import { StatusBadge } from 'src/shared/components/data-display';

import { useIpfsDaemon } from '../../hooks/use-ipfs-daemon';
import { useIpfsStorage } from '../../hooks/use-ipfs-storage';
import { IpfsStorageProviders } from '../components/ipfs-storage-providers';
import { IpfsDataActivityCard } from '../components/ipfs-data-activity-card';
import { IpfsStorageOverviewCard } from '../components/ipfs-storage-overview-card';

/**
 * Visão Principal do Módulo Armazenamento IPFS.
 * Compartilhada entre DevOS Node e DevOS Admin (Cockpit).
 */
export function IpfsView() {
  const navigate = useNavigate();
  const { status, refresh: refreshDaemon, isOnline } = useIpfsDaemon();
  const { files } = useIpfsStorage();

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
        <Box sx={{ minWidth: 0, width: '100%' }}>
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
              Armazenamento IPFS
            </Typography>
            <StatusBadge
              status={isOnline ? 'ACTIVE' : 'OFFLINE'}
              label={isOnline ? 'Daemon Operacional' : 'Daemon Inativo'}
            />
          </Box>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Gerencie seus espaços de Armazenamento Local, Google Drive e IPFS.
          </Typography>
        </Box>
      </Box>

      {/* Cards de Provedores e Cotas de Armazenamento no Topo */}
      <Box sx={{ mb: 3 }}>
        <IpfsStorageProviders
          localRepoBytes={status?.repo_size_bytes ?? 0}
          localQuotaBytes={status?.storage_max_bytes ?? 0}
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
        }}
      >
        <IpfsDataActivityCard />
        <IpfsStorageOverviewCard
          files={files}
          totalQuotaBytes={status?.storage_max_bytes ?? 0}
        />
      </Box>
    </Box>
  );
}
