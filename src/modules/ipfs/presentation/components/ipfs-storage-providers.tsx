import React, { useState } from 'react';

import Box from '@mui/material/Box';
import Menu from '@mui/material/Menu';
import Stack from '@mui/material/Stack';
import MenuItem from '@mui/material/MenuItem';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import LinearProgress from '@mui/material/LinearProgress';

import { Iconify } from 'src/shared/components/iconify';

// ----------------------------------------------------------------------
// Tipos públicos dos cards de armazenamento
// ----------------------------------------------------------------------

export type BuiltInStorageIcon = 'local' | 'drive' | 'ipfs';

export interface StorageProviderItem {
  id: string;
  name: string;
  brandIcon?: BuiltInStorageIcon;
  icon?: string;
  iconColor: string;
  usedBytes: number;
  totalBytes: number;
  barColor?: string;
}

export interface IpfsStorageProvidersProps {
  /** Bytes reais ocupados pelo repositório local Kubo (IPFS) */
  localRepoBytes?: number;
  /** Cota configurada para o armazenamento IPFS (padrão: 10 GB) */
  localQuotaBytes?: number;
  /** Lista customizada de provedores (opcional) */
  providers?: StorageProviderItem[];
  onRefreshLocal?: () => void;
  /** Callback acionado ao clicar em um card para abrir o gerenciador de arquivos do provedor */
  onSelectProvider?: (providerId: string) => void;
}

// ----------------------------------------------------------------------
// Ícones SVG originais (Armazenamento Local, Google Drive, IPFS)
// ----------------------------------------------------------------------

function LocalStorageIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect x="6" y="10" width="36" height="28" rx="6" fill="#1E293B" />
      <rect x="6" y="26" width="36" height="12" rx="5" fill="#0F172A" />
      <path d="M12 16H36" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
      <circle cx="15" cy="32" r="2.2" fill="#00A76F" />
      <circle cx="22" cy="32" r="2.2" fill="#38BDF8" />
      <rect x="28" y="30.5" width="9" height="3" rx="1.5" fill="#64748B" />
    </svg>
  );
}

function GoogleDriveIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 87.3 78" fill="none" aria-hidden="true">
      <path
        d="M6.6 66.85l3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8H0c0 1.55.4 3.1 1.2 4.5l5.4 9.35z"
        fill="#0066DA"
      />
      <path
        d="M43.65 25L29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5C.4 49.9 0 51.45 0 53h27.5l16.15-28z"
        fill="#00AC47"
      />
      <path
        d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5 7.9 12.3z"
        fill="#EA4335"
      />
      <path
        d="M43.65 25L57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2L43.65 25z"
        fill="#00832D"
      />
      <path
        d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2L59.8 53z"
        fill="#2684FC"
      />
      <path
        d="M73.4 26.5l-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5L73.4 26.5z"
        fill="#FFBA00"
      />
    </svg>
  );
}

function IpfsLogoIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <polygon
        points="24,4 42,14.4 42,33.6 24,44 6,33.6 6,14.4"
        fill="#469EA2"
        fillOpacity="0.14"
        stroke="#469EA2"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M24 4V24M24 24L42 14.4M24 24L6 14.4M24 24V44"
        stroke="#469EA2"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M6 33.6L24 24L42 33.6"
        stroke="#65C2CB"
        strokeWidth="1.6"
        strokeDasharray="3 3"
      />
      <circle cx="24" cy="4" r="3" fill="#469EA2" />
      <circle cx="42" cy="14.4" r="3" fill="#469EA2" />
      <circle cx="42" cy="33.6" r="3" fill="#469EA2" />
      <circle cx="24" cy="44" r="3" fill="#469EA2" />
      <circle cx="6" cy="33.6" r="3" fill="#469EA2" />
      <circle cx="6" cy="14.4" r="3" fill="#469EA2" />
      <circle cx="24" cy="24" r="3.4" fill="#00A76F" />
    </svg>
  );
}

function renderProviderIcon(item: StorageProviderItem) {
  if (item.brandIcon === 'local') return <LocalStorageIcon />;
  if (item.brandIcon === 'drive') return <GoogleDriveIcon />;
  if (item.brandIcon === 'ipfs') return <IpfsLogoIcon />;

  return (
    <Box
      sx={{
        width: 42,
        height: 42,
        borderRadius: 1.5,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: alpha(item.iconColor, 0.12),
        color: item.iconColor,
      }}
    >
      <Iconify icon={item.icon ?? 'solar:folder-bold-duotone'} width={28} />
    </Box>
  );
}

// ----------------------------------------------------------------------
// Utilitários
// ----------------------------------------------------------------------

const GB = 1024 * 1024 * 1024;

function formatStorageSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes >= GB) {
    return `${(bytes / GB).toFixed(2)} GB`;
  }
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// ----------------------------------------------------------------------
// Componente Principal (Grid de 3 cards clean no topo da página)
// ----------------------------------------------------------------------

export function IpfsStorageProviders({
  localRepoBytes = 0,
  localQuotaBytes = 10 * GB,
  providers,
  onRefreshLocal,
  onSelectProvider,
}: IpfsStorageProvidersProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [activeProviderId, setActiveProviderId] = useState<string | null>(null);

  const items: StorageProviderItem[] = providers ?? [
    {
      id: 'local',
      name: 'Armazenamento Local',
      brandIcon: 'local',
      iconColor: '#00A76F',
      usedBytes: 2.24 * GB,
      totalBytes: 22.35 * GB,
    },
    {
      id: 'drive',
      name: 'Google Drive',
      brandIcon: 'drive',
      iconColor: '#2684FC',
      usedBytes: 4.47 * GB,
      totalBytes: 22.35 * GB,
    },
    {
      id: 'ipfs',
      name: 'IPFS',
      brandIcon: 'ipfs',
      iconColor: '#469EA2',
      usedBytes: localRepoBytes,
      totalBytes: localQuotaBytes,
    },
  ];

  const handleOpenMenu = (event: React.MouseEvent<HTMLElement>, id: string) => {
    setMenuAnchor(event.currentTarget);
    setActiveProviderId(id);
  };

  const handleCloseMenu = () => {
    setMenuAnchor(null);
    setActiveProviderId(null);
  };

  const handleSync = () => {
    if (activeProviderId === 'ipfs' || activeProviderId === 'local-kubo') {
      onRefreshLocal?.();
    }
    handleCloseMenu();
  };

  return (
    <>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            md: 'repeat(3, minmax(0, 1fr))',
          },
          gap: { xs: 2, sm: 2.5, md: 3 },
          width: '100%',
        }}
      >
        {items.map((item) => {
          const pct =
            item.totalBytes > 0
              ? Math.min(100, Math.max(0, (item.usedBytes / item.totalBytes) * 100))
              : 0;
          const displayPct = item.usedBytes > 0 ? Math.max(pct, 2) : 0;

          return (
            <Box
              key={item.id}
              onClick={() => onSelectProvider?.(item.id)}
              role={onSelectProvider ? 'button' : undefined}
              tabIndex={onSelectProvider ? 0 : undefined}
              onKeyDown={(e) => {
                if (onSelectProvider && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelectProvider(item.id);
                }
              }}
              sx={{
                position: 'relative',
                p: 3,
                borderRadius: 2.5,
                cursor: onSelectProvider ? 'pointer' : 'default',
                bgcolor: isDark ? 'rgba(22, 28, 36, 0.9)' : '#FFFFFF',
                border: isDark
                  ? '1px solid rgba(255, 255, 255, 0.08)'
                  : '1px solid rgba(145, 158, 171, 0.14)',
                boxShadow: isDark
                  ? '0 12px 28px -8px rgba(0, 0, 0, 0.45)'
                  : '0 8px 24px -6px rgba(15, 23, 42, 0.06), 0 2px 6px -1px rgba(15, 23, 42, 0.03)',
                transition: 'transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease',
                '&:hover': {
                  transform: 'translateY(-2px)',
                  borderColor: onSelectProvider ? alpha(item.iconColor, 0.45) : undefined,
                  boxShadow: isDark
                    ? '0 16px 36px -8px rgba(0, 0, 0, 0.6)'
                    : '0 14px 32px -8px rgba(15, 23, 42, 0.1)',
                },
              }}
            >
              {/* Topo: Logo original à esquerda + Menu ⋮ à direita */}
              <Stack
                direction="row"
                sx={{ alignItems: 'flex-start', justifyContent: 'space-between', mb: 2.5 }}
              >
                <Box sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  {renderProviderIcon(item)}
                </Box>

                <IconButton
                  size="small"
                  aria-label={`Opções de ${item.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenMenu(e, item.id);
                  }}
                  sx={{ color: 'text.secondary', mr: -0.75, mt: -0.5 }}
                >
                  <Iconify icon="eva:more-vertical-fill" width={20} />
                </IconButton>
              </Stack>

              {/* Nome do serviço */}
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 700, color: 'text.primary', mb: 2 }}
              >
                {item.name}
              </Typography>

              {/* Barra de progresso limpa */}
              <LinearProgress
                variant="determinate"
                value={displayPct}
                sx={{
                  height: 6,
                  borderRadius: 3,
                  bgcolor: isDark
                    ? 'rgba(145, 158, 171, 0.2)'
                    : 'rgba(145, 158, 171, 0.24)',
                  '& .MuiLinearProgress-bar': {
                    borderRadius: 3,
                    bgcolor: item.barColor ?? (isDark ? '#F8FAFC' : '#1C252E'),
                  },
                }}
              />

              {/* Leitura usado / total alinhada à direita */}
              <Stack
                direction="row"
                spacing={0.5}
                sx={{
                  mt: 1.75,
                  justifyContent: 'flex-end',
                  alignItems: 'baseline',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.8rem' }}>
                  {formatStorageSize(item.usedBytes)}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.disabled', fontSize: '0.8rem' }}>
                  /
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: 'text.primary', fontWeight: 700, fontSize: '0.8rem' }}
                >
                  {formatStorageSize(item.totalBytes)}
                </Typography>
              </Stack>
            </Box>
          );
        })}
      </Box>

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={handleCloseMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem onClick={handleSync}>
          <Iconify icon="solar:refresh-bold-duotone" width={18} sx={{ mr: 1.25 }} />
          Atualizar uso
        </MenuItem>
      </Menu>
    </>
  );
}

export default IpfsStorageProviders;
