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

export interface StorageProviderItem {
  id: string;
  name: string;
  icon: string;
  iconColor: string;
  usedBytes: number;
  totalBytes: number;
  barColor?: string;
}

export interface IpfsStorageProvidersProps {
  /** Bytes reais ocupados pelo repositório local Kubo */
  localRepoBytes?: number;
  /** Cota configurada para o repositório local (padrão: 10 GB) */
  localQuotaBytes?: number;
  /** Lista customizada de provedores (opcional) */
  providers?: StorageProviderItem[];
  onRefreshLocal?: () => void;
  /** Callback acionado ao clicar em um card para abrir o gerenciador de arquivos do provedor */
  onSelectProvider?: (providerId: string) => void;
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
      id: 'local-kubo',
      name: 'Nó Local (Kubo)',
      icon: 'solar:server-path-bold-duotone',
      iconColor: '#00A76F',
      usedBytes: localRepoBytes,
      totalBytes: localQuotaBytes,
    },
    {
      id: 'pinata-psa',
      name: 'Pinata (PSA)',
      icon: 'solar:cloud-storage-bold-duotone',
      iconColor: '#0284C7',
      usedBytes: 2.24 * GB,
      totalBytes: 22.35 * GB,
    },
    {
      id: 'depin-cluster',
      name: 'Cluster DePIN',
      icon: 'solar:database-bold-duotone',
      iconColor: '#6366F1',
      usedBytes: 4.47 * GB,
      totalBytes: 22.35 * GB,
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
    if (activeProviderId === 'local-kubo') {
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
          // Mantém um traço mínimo visível quando há uso > 0 mas percentual < 2%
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
              {/* Topo: Ícone à esquerda + Menu ⋮ à direita */}
              <Stack
                direction="row"
                sx={{ alignItems: 'flex-start', justifyContent: 'space-between', mb: 2.5 }}
              >
                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: 1.75,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: alpha(item.iconColor, isDark ? 0.16 : 0.1),
                    color: item.iconColor,
                  }}
                >
                  <Iconify icon={item.icon} width={28} />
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

              {/* Nome do provedor */}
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
