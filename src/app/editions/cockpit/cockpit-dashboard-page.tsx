import React from 'react';
import { useNavigate } from 'react-router';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';

import { paths } from 'src/app/router/paths';

import { MetricBox, StatusBadge } from 'src/shared/components/data-display';

import { Iconify } from '../../../shared/components/iconify';

export function CockpitDashboardPage() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const navigate = useNavigate();

  const primaryTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.primary.mainChannel, opacity)
      : alpha(theme.palette.primary.main, opacity);
  const infoTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.info.mainChannel, opacity)
      : alpha(theme.palette.info.main, opacity);

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1400, mx: 'auto' }}>
      <Box sx={{ mb: 4, pb: 3, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 0.75 }}>
          <Typography variant="h3" sx={{ fontWeight: 800 }}>
            DevOS Admin
          </Typography>
          <StatusBadge status="ACTIVE" label="Edição Administrador" />
        </Box>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Painel Institucional de Administração de Cluster & Governança ASPPIBRA DAO
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            sm: '1fr 1fr',
            md: 'repeat(4, 1fr)',
          },
          gap: 2.5,
        }}
      >
        <MetricBox
          label="Total de Nós Ativos"
          value="128 Nós"
          subtext="Rede global de armazenamento"
          accentColor="primary.main"
        />
        <MetricBox
          label="Capacidade Total Pinada"
          value="512 TB"
          subtext="Replicação mínima 3x por CID"
          accentColor="success.main"
        />
        <MetricBox
          label="SLA Médio da Rede"
          value="99.98%"
          subtext="Desafios DePIN validados com sucesso"
          accentColor="info.main"
        />
        <MetricBox
          label="Tesouraria / Staking"
          value="6.400.000 ASPPBR"
          subtext="Bloqueado em smart contract de nós"
          accentColor="warning.main"
        />
      </Box>

      {/* Acesso Direto às Ferramentas Críticas */}
      <Card
        sx={{
          mt: 4,
          p: 3,
          borderRadius: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 2,
          background: `linear-gradient(135deg, ${primaryTint(0.08)} 0%, ${infoTint(0.04)} 100%)`,
          border: `1px solid ${theme.vars?.borders.institutional ?? alpha(theme.palette.primary.main, 0.28)}`,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box
            sx={{
              width: 48,
              height: 48,
              borderRadius: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: primaryTint(0.16),
              color: isDark ? 'primary.light' : 'primary.dark',
            }}
          >
            <Iconify icon="solar:city-bold-duotone" width={28} />
          </Box>
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                Banco de Dados Imobiliário & Auditoria
              </Typography>
              <StatusBadge status="ACTIVE" label="Pronto para Análise" />
            </Box>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Motor de conciliação territorial com SQLite segregado em modo WAL, proveniência SHA-256 e emissão de laudos oficiais.
            </Typography>
          </Box>
        </Box>

        <Button
          variant="contained"
          color="primary"
          onClick={() => navigate(paths.devos.cadastre)}
          endIcon={<Iconify icon="solar:double-alt-arrow-right-bold-duotone" />}
          sx={{ fontWeight: 700, px: 2.5 }}
        >
          Acessar Banco Imobiliário
        </Button>
      </Card>

      {/* Acesso Direto ao Armazenamento IPFS & DePIN */}
      <Card
        sx={{
          mt: 2.5,
          p: 3,
          borderRadius: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 2,
          background: `linear-gradient(135deg, ${infoTint(0.08)} 0%, ${primaryTint(0.04)} 100%)`,
          border: `1px solid ${theme.vars?.borders.institutional ?? alpha(theme.palette.primary.main, 0.28)}`,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box
            sx={{
              width: 48,
              height: 48,
              borderRadius: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: primaryTint(0.16),
              color: isDark ? 'primary.light' : 'primary.dark',
            }}
          >
            <Iconify icon="solar:server-path-bold-duotone" width={28} />
          </Box>
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                Armazenamento Descentralizado IPFS (Kubo)
              </Typography>
              <StatusBadge status="ACTIVE" label="Módulo 11 Ativo" />
            </Box>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Controle operacional do nó Kubo, upload/download em streaming com SHA-256 e resolução de desafios DePIN ADR-012.
            </Typography>
          </Box>
        </Box>

        <Button
          variant="contained"
          color="primary"
          onClick={() => navigate(paths.devos.ipfs)}
          endIcon={<Iconify icon="solar:double-alt-arrow-right-bold-duotone" />}
          sx={{
            fontWeight: 700,
            px: 2.5,
          }}
        >
          Acessar Armazenamento IPFS
        </Button>
      </Card>
    </Box>
  );
}

// Alias de compatibilidade com nomenclatura anterior
export const CockpitDashboardView = CockpitDashboardPage;
