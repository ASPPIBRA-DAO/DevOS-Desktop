import type {
  CustodyState,
  IntegrityState,
  AvailabilityState,
  IpfsCidCustodyStatus,
} from '../../../../platform/tauri';

import React from 'react';

import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { Card, StatusBadge } from 'src/shared/components/data-display';

export interface IpfsPinningStatusProps {
  status?: IpfsCidCustodyStatus | null;
  cid?: string;
}

export function IpfsPinningStatus({ status, cid }: IpfsPinningStatusProps) {
  const theme = useTheme();
  const integrity: IntegrityState = status?.integrity ?? 'PENDING';
  const custody: CustodyState = status?.custody ?? 'NOT_PINNED';
  const availability: AvailabilityState = status?.availability ?? 'UNVERIFIED';

  const getIntegrityBadge = (state: IntegrityState) => {
    switch (state) {
      case 'CONFIRMED':
        return <StatusBadge status="ACTIVE" label="Integridade Confirmada" />;
      case 'FAILED':
        return <StatusBadge status="OFFLINE" label="Falha de Checksum" />;
      case 'PENDING':
      default:
        return <StatusBadge status="SYNCING" label="Pendente de Verificação" />;
    }
  };

  const getCustodyBadge = (state: CustodyState) => {
    switch (state) {
      case 'RECURSIVE_PIN':
        return <StatusBadge status="ACTIVE" label="Pin Recursivo (Fixado)" />;
      case 'DIRECT_PIN':
        return <StatusBadge status="ACTIVE" label="Pin Direto (Fixado)" />;
      case 'INDIRECT_PIN':
        return <StatusBadge status="ACTIVE" label="Pin Indireto (Via DAG)" />;
      case 'INCOMPLETE_PIN':
        return <StatusBadge status="SYNCING" label="Pin Incompleto" />;
      case 'NOT_PINNED':
      default:
        return <StatusBadge status="OFFLINE" label="Não Fixado" />;
    }
  };

  const getAvailabilityBadge = (state: AvailabilityState) => {
    switch (state) {
      case 'RECOVERY_CONFIRMED':
        return <StatusBadge status="ACTIVE" label="Recuperação P2P Confirmada" />;
      case 'PROVIDERS_FOUND':
        return <StatusBadge status="SYNCING" label={`${status?.providers_count || 1} Provedor(es) na DHT`} />;
      case 'LOOKUP_FAILED':
        return <StatusBadge status="OFFLINE" label="Falha na Busca DHT" />;
      case 'UNAVAILABLE':
        return <StatusBadge status="OFFLINE" label="Indisponível na Rede" />;
      case 'UNVERIFIED':
      default:
        return <StatusBadge status="OFFLINE" label="Não Verificada" />;
    }
  };

  return (
    <Card variant="glass" sx={{ p: 2.5, minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          Indicadores de Armazenamento DePIN
        </Typography>
        {cid && (
          <Typography
            variant="caption"
            sx={{
              fontFamily: 'var(--font-monospace)',
              color: 'text.secondary',
              maxWidth: { xs: 200, sm: 280, md: 360 },
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            CID: {cid}
          </Typography>
        )}
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            sm: 'repeat(auto-fit, minmax(220px, 1fr))',
          },
          gap: 2,
          minWidth: 0,
        }}
      >
        {/* 1. Integridade Física */}
        <Box
          sx={{
            p: 2,
            borderRadius: 1.5,
            border: `1px solid ${theme.vars?.borders.subtle ?? theme.palette.divider}`,
            backgroundColor: theme.vars?.surfaces.translucent ?? 'background.neutral',
          }}
        >
          <Typography
            variant="caption"
            sx={{ color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5, mb: 1, display: 'block' }}
          >
            1. Integridade Criptográfica
          </Typography>
          <Box sx={{ mb: 1.5 }}>{getIntegrityBadge(integrity)}</Box>
          <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block' }}>
            {status?.recovered_sha256
              ? `Digest: ${status.recovered_sha256.slice(0, 10)}...${status.recovered_sha256.slice(-8)}`
              : 'Checksum SHA-256 local vs original'}
          </Typography>
        </Box>

        {/* 2. Custódia Local */}
        <Box
          sx={{
            p: 2,
            borderRadius: 1.5,
            border: `1px solid ${theme.vars?.borders.subtle ?? theme.palette.divider}`,
            backgroundColor: theme.vars?.surfaces.translucent ?? 'background.neutral',
          }}
        >
          <Typography
            variant="caption"
            sx={{ color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5, mb: 1, display: 'block' }}
          >
            2. Custódia Local (Nó)
          </Typography>
          <Box sx={{ mb: 1.5 }}>{getCustodyBadge(custody)}</Box>
          <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block' }}>
            {status?.is_managed_by_devos
              ? 'Conteúdo sob custódia gerenciada pelo DevOS'
              : 'Verificação física dos blocos no repositório'}
          </Typography>
        </Box>

        {/* 3. Disponibilidade Descentralizada */}
        <Box
          sx={{
            p: 2,
            borderRadius: 1.5,
            border: `1px solid ${theme.vars?.borders.subtle ?? theme.palette.divider}`,
            backgroundColor: theme.vars?.surfaces.translucent ?? 'background.neutral',
          }}
        >
          <Typography
            variant="caption"
            sx={{ color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5, mb: 1, display: 'block' }}
          >
            3. Disponibilidade P2P
          </Typography>
          <Box sx={{ mb: 1.5 }}>{getAvailabilityBadge(availability)}</Box>
          <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block' }}>
            Consulta na DHT sem falsos positivos locais
          </Typography>
        </Box>
      </Box>
    </Card>
  );
}
