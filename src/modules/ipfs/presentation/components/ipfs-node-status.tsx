import type { IpfsDaemonStatus } from '../../../../platform/tauri';

import React, { useState } from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import CircularProgress from '@mui/material/CircularProgress';

import { Card, StatusBadge } from 'src/shared/components/data-display';

export interface IpfsNodeStatusProps {
  status: IpfsDaemonStatus | null;
  loading?: boolean;
  actionLoading?: boolean;
  onRefresh?: () => void;
  onStartDaemon?: () => void;
  onStopDaemon?: () => void;
  onRestartDaemon?: () => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

/**
 * Painel Operacional do Nó IPFS / Kubo com telemetria e diagnóstico em tempo real.
 */
export function IpfsNodeStatus({
  status,
  loading = false,
  actionLoading = false,
  onRefresh,
  onStartDaemon,
  onStopDaemon,
  onRestartDaemon,
}: IpfsNodeStatusProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const [copied, setCopied] = useState(false);

  const isRunning = Boolean(status?.running);
  const peerId = status?.peer_id || 'Não detectado';
  const peersCount = status?.peers_count ?? 0;
  const version = status?.version || 'Kubo (Offline)';
  const repoSize = formatBytes(status?.repo_size_bytes);
  const origin = status?.origin || (isRunning ? 'External' : 'Offline');
  const isDevOsSpawned = origin === 'DevOsSpawned';

  const handleCopyPeerId = () => {
    if (status?.peer_id) {
      navigator.clipboard.writeText(status.peer_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const rowBorder = `1px solid ${theme.vars?.borders.subtle ?? theme.palette.divider}`;

  return (
    <Card variant="glass" sx={{ height: '100%', minWidth: 0 }}>
      {/* Cabeçalho */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, mb: 2.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>
            Telemetria do Nó Kubo
          </Typography>
          <StatusBadge
            status={isRunning ? 'ACTIVE' : 'OFFLINE'}
            label={isRunning ? 'ONLINE' : 'OFFLINE'}
          />
        </Box>
        {onRefresh && (
          <Button
            size="small"
            variant="outlined"
            onClick={onRefresh}
            disabled={loading || actionLoading}
            startIcon={loading ? <CircularProgress size={14} color="inherit" /> : undefined}
            sx={{
              borderColor: 'primary.main',
              color: isDark ? 'primary.light' : 'primary.dark',
              textTransform: 'none',
              fontSize: '0.8125rem',
              '&:hover': {
                borderColor: 'primary.light',
                backgroundColor: theme.vars
                  ? varAlpha(theme.vars.palette.primary.mainChannel, 0.08)
                  : alpha(theme.palette.primary.main, 0.08),
              },
            }}
          >
            {loading ? 'Consultando...' : 'Atualizar'}
          </Button>
        )}
      </Box>

      {/* Grid de Informações Técnicas */}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, minWidth: 0 }}>
        {/* PeerID */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'flex-start', sm: 'center' },
            justifyContent: 'space-between',
            gap: 0.5,
            py: 1,
            borderBottom: rowBorder,
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Identidade do Nó (PeerID):
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, maxWidth: '100%', minWidth: 0 }}>
            <Typography
              variant="body2"
              sx={{
                fontWeight: 600,
                fontFamily: 'var(--font-monospace)',
                maxWidth: { xs: 200, sm: 260 },
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {peerId}
            </Typography>
            {status?.peer_id && (
              <Tooltip title={copied ? 'Copiado!' : 'Copiar PeerID'}>
                <Button
                  size="small"
                  onClick={handleCopyPeerId}
                  sx={{
                    minWidth: 28,
                    p: 0.5,
                    color: copied
                      ? isDark
                        ? 'success.light'
                        : 'success.dark'
                      : isDark
                        ? 'primary.light'
                        : 'primary.dark',
                  }}
                >
                  {copied ? '✓' : '⧉'}
                </Button>
              </Tooltip>
            )}
          </Box>
        </Box>

        {/* Versão Kubo */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            justifyContent: 'space-between',
            alignItems: { xs: 'flex-start', sm: 'center' },
            gap: 0.5,
            py: 1,
            borderBottom: rowBorder,
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Versão do Motor:
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {version}
          </Typography>
        </Box>

        {/* Origem e Contexto do Repositório */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            justifyContent: 'space-between',
            alignItems: { xs: 'flex-start', sm: 'center' },
            gap: 0.5,
            py: 1,
            borderBottom: rowBorder,
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Origem do Processo:
          </Typography>
          <Typography
            variant="body2"
            sx={{
              fontWeight: 600,
              color: isDevOsSpawned
                ? isDark
                  ? 'primary.light'
                  : 'primary.dark'
                : isRunning
                  ? isDark
                    ? 'warning.light'
                    : 'warning.dark'
                  : 'text.disabled',
            }}
          >
            {isDevOsSpawned
              ? 'DevOS Dedicado (Repositório Exclusivo)'
              : isRunning
                ? 'Nó Externo / Sistema (Compartilhado)'
                : 'Inativo (Offline)'}
          </Typography>
        </Box>

        {/* Peers Conectados */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            justifyContent: 'space-between',
            alignItems: { xs: 'flex-start', sm: 'center' },
            gap: 0.5,
            py: 1,
            borderBottom: rowBorder,
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Enxame P2P (Peers Ativos):
          </Typography>
          <Typography
            variant="body2"
            sx={{
              fontWeight: 700,
              color: isRunning ? (isDark ? 'primary.light' : 'primary.dark') : 'text.disabled',
            }}
          >
            {isRunning ? `${peersCount} conexões ativas` : '0 peers (daemon desligado)'}
          </Typography>
        </Box>

        {/* Consumo do Repositório */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            justifyContent: 'space-between',
            alignItems: { xs: 'flex-start', sm: 'center' },
            gap: 0.5,
            py: 1,
            borderBottom: rowBorder,
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Tamanho do Repositório:
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {repoSize}
          </Typography>
        </Box>

        {/* Endereço RPC Local */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            justifyContent: 'space-between',
            alignItems: { xs: 'flex-start', sm: 'center' },
            gap: 0.5,
            py: 1,
            borderBottom: rowBorder,
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Interface Administrativa RPC:
          </Typography>
          <Typography
            variant="body2"
            sx={{
              fontWeight: 600,
              fontFamily: 'var(--font-monospace)',
              color: isDark ? 'success.light' : 'success.dark',
            }}
          >
            127.0.0.1:5001 (Local Estrito)
          </Typography>
        </Box>

        {/* Barra de Controles Operacionais do Daemon */}
        <Box sx={{ mt: 1.5, pt: 1, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
          {!isRunning && onStartDaemon && (
            <Button
              variant="contained"
              size="small"
              onClick={onStartDaemon}
              disabled={actionLoading}
              startIcon={actionLoading ? <CircularProgress size={14} color="inherit" /> : undefined}
              sx={{
                backgroundColor: 'primary.main',
                color: 'primary.contrastText',
                fontWeight: 600,
                textTransform: 'none',
                '&:hover': { backgroundColor: 'primary.light' },
              }}
            >
              {actionLoading ? 'Iniciando Nó...' : 'Iniciar Nó DevOS'}
            </Button>
          )}

          {isRunning && isDevOsSpawned && (
            <>
              {onRestartDaemon && (
                <Button
                  variant="outlined"
                  size="small"
                  onClick={onRestartDaemon}
                  disabled={actionLoading}
                  startIcon={actionLoading ? <CircularProgress size={14} color="inherit" /> : undefined}
                  sx={{
                    borderColor: 'warning.main',
                    color: isDark ? 'warning.light' : 'warning.dark',
                    textTransform: 'none',
                  }}
                >
                  {actionLoading ? 'Reiniciando...' : 'Reiniciar Nó'}
                </Button>
              )}
              {onStopDaemon && (
                <Button
                  variant="outlined"
                  size="small"
                  onClick={onStopDaemon}
                  disabled={actionLoading}
                  startIcon={actionLoading ? <CircularProgress size={14} color="inherit" /> : undefined}
                  sx={{
                    borderColor: 'error.main',
                    color: isDark ? 'error.light' : 'error.dark',
                    textTransform: 'none',
                  }}
                >
                  {actionLoading ? 'Encerrando...' : 'Parar Nó'}
                </Button>
              )}
            </>
          )}

          {isRunning && !isDevOsSpawned && (
            <Typography
              variant="caption"
              sx={{ color: isDark ? 'warning.light' : 'warning.dark' }}
            >
              🛡️ Processo externo detectado: encerramento bloqueado para proteger serviços do sistema.
            </Typography>
          )}
        </Box>
      </Box>
    </Card>
  );
}
