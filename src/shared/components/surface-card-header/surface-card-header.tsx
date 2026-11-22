import React from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { Iconify } from '../iconify';

// ----------------------------------------------------------------------

export type SurfaceCardHeaderProps = {
  icon: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
};

/**
 * Cabeçalho oficial de card em Vidro Lapidado com cápsula carbono-ouro cravejada.
 * Padrão global reutilizável (Cristal Líquido + Carbono & Ouro Binance).
 */
export function SurfaceCardHeader({ icon, title, subtitle, action }: SurfaceCardHeaderProps) {
  return (
    <Stack
      direction="row"
      sx={{
        px: 3,
        py: 2,
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1.5,
        background: (theme) =>
          theme.palette.mode === 'dark'
            ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.045) 0%, rgba(255, 255, 255, 0.008) 100%)'
            : 'linear-gradient(180deg, rgba(255, 255, 255, 0.48) 0%, rgba(255, 255, 255, 0.08) 100%)',
        borderBottom: (theme) =>
          theme.palette.mode === 'dark'
            ? '1px solid rgba(255, 255, 255, 0.07)'
            : '1px solid rgba(30, 35, 41, 0.065)',
      }}
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            background: 'linear-gradient(145deg, #161A22 0%, #262C36 100%)',
            color: '#FCD535',
            border: '1px solid rgba(252, 213, 53, 0.36)',
            boxShadow:
              '0 0 0 3px rgba(240, 185, 11, 0.11), 0 8px 18px -6px rgba(11, 14, 17, 0.42), inset 0 1px 0 rgba(252, 213, 53, 0.32)',
          }}
        >
          <Iconify icon={icon} width={19} />
        </Box>

        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="subtitle2"
            noWrap
            sx={{
              fontWeight: 800,
              fontSize: '0.92rem',
              letterSpacing: '-0.015em',
              lineHeight: 1.2,
              color: 'text.primary',
            }}
          >
            {title}
          </Typography>

          {subtitle && (
            <Typography
              variant="caption"
              noWrap
              sx={{
                color: 'text.secondary',
                fontSize: '0.65rem',
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                display: 'block',
                mt: 0.2,
              }}
            >
              {subtitle}
            </Typography>
          )}
        </Box>
      </Stack>

      {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
    </Stack>
  );
}
