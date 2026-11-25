import type { DeviceStatusResponse } from '../../../../platform/tauri';

import React from 'react';

import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { Card, StatusBadge } from 'src/shared/components/data-display';

export interface HostIntegrityCardProps {
  deviceStatus: DeviceStatusResponse | null;
  isDesktop: boolean;
}

/**
 * Componente do módulo de Identidade responsável por apresentar
 * a integridade do hardware host e status de isolamento de privilégios.
 */
export function HostIntegrityCard({ deviceStatus, isDesktop }: HostIntegrityCardProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const rowBorder = `1px solid ${theme.vars?.borders.subtle ?? theme.palette.divider}`;

  return (
    <Card variant="glass">
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Typography variant="h5" sx={{ fontWeight: 700 }}>
          Integridade do Host
        </Typography>
        <StatusBadge
          status={deviceStatus?.status || 'UNINITIALIZED'}
          label={deviceStatus?.status || 'UNINITIALIZED'}
        />
      </Box>

      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5 }}>
        O núcleo nativo Rust executa em sandbox com controle estrito de privilégios (Zero-Privilege Capability Manifest).
      </Typography>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            py: 1,
            borderBottom: rowBorder,
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Ambiente de Execução:
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600, color: isDark ? 'primary.light' : 'primary.dark' }}>
            {isDesktop ? 'Tauri v2 Desktop Nativo (Linux)' : 'Web Browser Preview'}
          </Typography>
        </Box>

        <Box
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            py: 1,
            borderBottom: rowBorder,
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Dispositivo Inscrito:
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {deviceStatus?.enrolled ? 'Sim (Hardware Vinculado)' : 'Não (Aguardando Enrollment)'}
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 1 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Isolamento de Segredos:
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600, color: isDark ? 'success.light' : 'success.dark' }}>
            Ativo (Argon2id + Zeroize em RAM)
          </Typography>
        </Box>
      </Box>
    </Card>
  );
}
