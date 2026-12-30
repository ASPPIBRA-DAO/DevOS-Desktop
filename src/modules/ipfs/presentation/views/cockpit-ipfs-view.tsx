import React from 'react';
import { useNavigate } from 'react-router';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';
import { StatusBadge } from 'src/shared/components/data-display';

import { useIpfsDaemon } from '../../hooks/use-ipfs-daemon';
import { useIpfsStorage } from '../../hooks/use-ipfs-storage';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Visão Administrativa Isolada de IPFS & Kubo exclusiva do **DevOS Cockpit** (decisões 45 e 45b).
 *
 * REGRAS DE ISOLAMENTO:
 * - NÃO importa módulos nem hooks de Storage privado (catálogo SQLCipher).
 * - NÃO requer `node-storage.json` nem cria `storage.sqlite` pessoal dos clientes.
 * - Base arquitetural para evolução futura do Painel Administrativo da infraestrutura ASPPIBRA
 *   (autenticação, autorização, revogação, métricas do IPFS Cluster, capacidade e pinagens).
 */
export function CockpitIpfsView() {
  const navigate = useNavigate();
  const { status, refresh, isOnline } = useIpfsDaemon();
  const { files } = useIpfsStorage();

  return (
    <Box
      data-testid="cockpit-ipfs-view"
      sx={{
        p: { xs: 1.5, sm: 2.5, md: 3 },
        maxWidth: 1400,
        mx: 'auto',
        width: '100%',
        minWidth: 0,
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{
          alignItems: { xs: 'flex-start', sm: 'center' },
          justifyContent: 'space-between',
          mb: 3,
          pb: 2.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 0.5 }}>
            <Typography variant="h3" sx={{ fontWeight: 800, letterSpacing: '-0.02em' }}>
              Kubo &amp; Pinagens (Admin)
            </Typography>
            <StatusBadge
              status={isOnline ? 'ACTIVE' : 'OFFLINE'}
              label={isOnline ? 'Daemon Operacional' : 'Daemon Inativo'}
            />
            <Chip
              size="small"
              color="info"
              variant="outlined"
              label="Cockpit Isolado"
              sx={{ fontWeight: 700 }}
            />
          </Stack>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Telemetria administrativa do nó Kubo e pins públicos (`managed-pins.json`), 100% isolada do armazenamento privado dos clientes.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.25}>
          <Button
            variant="outlined"
            startIcon={<Iconify icon="solar:refresh-bold-duotone" width={16} />}
            onClick={() => void refresh()}
          >
            Atualizar
          </Button>
          <Button
            variant="contained"
            startIcon={<Iconify icon="solar:server-square-bold-duotone" width={16} />}
            onClick={() => navigate('/devos/infrastructure')}
          >
            Infraestrutura
          </Button>
        </Stack>
      </Stack>

      <Alert severity="info" sx={{ mb: 3 }}>
        Este painel opera em modo administrativo isolado (sem acesso ao banco pessoal `storage.sqlite` nem à capability `node-storage`), preparando a futura integração com métricas do IPFS Cluster e gestão institucional da ASPPIBRA.
      </Alert>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
          gap: 2.5,
          mb: 3,
        }}
      >
        <Card sx={{ p: 2.5 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
            PEERS CONECTADOS
          </Typography>
          <Typography variant="h4" sx={{ mt: 0.75, fontWeight: 800 }}>
            {status?.peers_count ?? 0}
          </Typography>
        </Card>

        <Card sx={{ p: 2.5 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
            REPOSITÓRIO KUBO LOCAL
          </Typography>
          <Typography variant="h4" sx={{ mt: 0.75, fontWeight: 800 }}>
            {formatBytes(status?.repo_size_bytes ?? 0)}
          </Typography>
        </Card>

        <Card sx={{ p: 2.5 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
            PINS PÚBLICOS (`managed-pins.json`)
          </Typography>
          <Typography variant="h4" sx={{ mt: 0.75, fontWeight: 800 }}>
            {files.length}
          </Typography>
        </Card>
      </Box>

      <Card sx={{ p: 2.5 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
          Registro de Pins Públicos Administrativos
        </Typography>
        {files.length === 0 ? (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Nenhum pin administrativo registrado no fallback local (`managed-pins.json`).
          </Typography>
        ) : (
          <Stack spacing={1}>
            {files.map((pin) => (
              <Box
                key={`${pin.cid}-${pin.repo_context ?? 'default'}`}
                sx={{
                  p: 1.5,
                  borderRadius: 1.5,
                  border: '1px solid',
                  borderColor: 'divider',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 2,
                  flexWrap: 'wrap',
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {pin.name}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontFamily: 'monospace' }}>
                    {pin.cid}
                  </Typography>
                </Box>
                <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                  {formatBytes(pin.size_bytes)}
                </Typography>
              </Box>
            ))}
          </Stack>
        )}
      </Card>
    </Box>
  );
}
