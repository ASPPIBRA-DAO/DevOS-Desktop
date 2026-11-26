import React from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';

export type NodeStatusType =
  | 'ONLINE'
  | 'OFFLINE'
  | 'ACTIVE'
  | 'PENDING'
  | 'SYNCING'
  | 'SLASHED'
  | 'UNINITIALIZED';

export interface StatusBadgeProps {
  status: NodeStatusType | string;
  label?: string;
  pulse?: boolean;
}

type StatusTone = 'success' | 'primary' | 'warning' | 'error' | 'neutral';

const STATUS_META: Record<string, { tone: StatusTone; defaultLabel: string }> = {
  ONLINE: { tone: 'success', defaultLabel: 'Online' },
  ACTIVE: { tone: 'success', defaultLabel: 'Ativo' },
  SYNCING: { tone: 'primary', defaultLabel: 'Sincronizando' },
  PENDING: { tone: 'warning', defaultLabel: 'Pendente' },
  UNINITIALIZED: { tone: 'warning', defaultLabel: 'Não Inicializado' },
  OFFLINE: { tone: 'neutral', defaultLabel: 'Offline' },
  SLASHED: { tone: 'error', defaultLabel: 'Sancionado' },
};

export function StatusBadge({ status, label, pulse = true }: StatusBadgeProps) {
  const theme = useTheme();
  const norm = status.toUpperCase();
  const meta = STATUS_META[norm] ?? { tone: 'neutral' as const, defaultLabel: status };

  const resolveColors = (tone: StatusTone) => {
    if (tone === 'neutral') {
      const textSecondary =
        theme.vars?.palette.text.secondary ?? theme.palette.text.secondary;
      return {
        dotColor: theme.vars?.palette.text.disabled ?? theme.palette.text.disabled,
        lightTextColor: textSecondary,
        darkTextColor: textSecondary,
        bg: theme.vars
          ? varAlpha(theme.vars.palette.grey['500Channel'], 0.16)
          : alpha(theme.palette.grey[500], 0.16),
        border: theme.vars
          ? varAlpha(theme.vars.palette.grey['500Channel'], 0.24)
          : alpha(theme.palette.grey[500], 0.24),
      };
    }

    const varsChannel = theme.vars?.palette[tone];
    const palChannel = theme.palette[tone];
    return {
      dotColor: varsChannel?.main ?? palChannel.main,
      lightTextColor: varsChannel?.dark ?? palChannel.dark,
      darkTextColor: varsChannel?.light ?? palChannel.light,
      bg: varsChannel
        ? varAlpha(varsChannel.mainChannel, 0.12)
        : alpha(palChannel.main, 0.12),
      border: varsChannel
        ? varAlpha(varsChannel.mainChannel, 0.28)
        : alpha(palChannel.main, 0.28),
    };
  };

  const cfg = resolveColors(meta.tone);

  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
        px: 1.25,
        py: 0.5,
        borderRadius: 9999,
        backgroundColor: cfg.bg,
        border: `1px solid ${cfg.border}`,
      }}
    >
      <Box
        sx={{
          width: 7,
          height: 7,
          borderRadius: '50%',
          backgroundColor: cfg.dotColor,
          ...(pulse && {
            boxShadow: `0 0 8px ${cfg.dotColor}`,
            animation: 'pulse 2s infinite',
            '@keyframes pulse': {
              '0%': { opacity: 1, transform: 'scale(1)' },
              '50%': { opacity: 0.4, transform: 'scale(0.85)' },
              '100%': { opacity: 1, transform: 'scale(1)' },
            },
          }),
        }}
      />
      <Typography
        variant="caption"
        sx={{
          color: cfg.lightTextColor,
          fontWeight: 700,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          fontSize: '0.6875rem',
          ...theme.applyStyles('dark', {
            color: cfg.darkTextColor,
          }),
        }}
      >
        {label || meta.defaultLabel}
      </Typography>
    </Box>
  );
}
