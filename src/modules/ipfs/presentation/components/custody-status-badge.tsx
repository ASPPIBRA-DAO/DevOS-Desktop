import type { CustodyVisualBadge } from 'src/platform/tauri/storage/storage-bridge';

import React from 'react';

import Chip from '@mui/material/Chip';
import { alpha, useTheme } from '@mui/material/styles';

import { Iconify } from 'src/shared/components/iconify';

/**
 * Selo visual canônico de custódia (Bloco B #23 — Taxonomia Honesta de 3 Estados):
 *
 * - `IMPORTED_UNENCRYPTED`: **"Importado (Sem Criptografia)"** — JAMAIS exibe "Protegido" nem cadeado verde.
 * - `PROTECTED_LOCAL`: **"Protegido (Criptografado Local)"**
 * - `PROTECTED_SYNCED`: **"Protegido & Sincronizado"**
 */
export function getCustodyBadgeMeta(badge: CustodyVisualBadge): {
  label: string;
  icon: string;
  tone: 'warning' | 'info' | 'success';
} {
  switch (badge) {
    case 'PROTECTED_SYNCED':
      return {
        label: 'Protegido & Sincronizado',
        icon: 'solar:shield-check-bold',
        tone: 'success',
      };
    case 'PROTECTED_LOCAL':
      return {
        label: 'Protegido (Criptografado Local)',
        icon: 'solar:lock-keyhole-bold-duotone',
        tone: 'info',
      };
    case 'IMPORTED_UNENCRYPTED':
    default:
      return {
        label: 'Importado (Sem Criptografia)',
        icon: 'solar:shield-warning-bold-duotone',
        tone: 'warning',
      };
  }
}

export interface CustodyStatusBadgeProps {
  badge: CustodyVisualBadge;
  size?: 'small' | 'medium';
}

export function CustodyStatusBadge({ badge, size = 'small' }: CustodyStatusBadgeProps) {
  const theme = useTheme();
  const meta = getCustodyBadgeMeta(badge);
  const color = theme.palette[meta.tone].main;
  const textColor =
    theme.palette.mode === 'dark' ? theme.palette[meta.tone].light : theme.palette[meta.tone].dark;

  return (
    <Chip
      size={size}
      data-custody-badge={badge}
      icon={<Iconify icon={meta.icon} width={14} sx={{ color: `${textColor} !important` }} />}
      label={meta.label}
      sx={{
        fontWeight: 700,
        fontSize: '0.7rem',
        bgcolor: alpha(color, 0.12),
        color: textColor,
        border: `1px solid ${alpha(color, 0.3)}`,
      }}
    />
  );
}
