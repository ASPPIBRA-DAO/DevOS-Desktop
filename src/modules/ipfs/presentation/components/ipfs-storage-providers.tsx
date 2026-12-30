import React, { useState } from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Menu from '@mui/material/Menu';
import Stack from '@mui/material/Stack';
import MenuItem from '@mui/material/MenuItem';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import LinearProgress from '@mui/material/LinearProgress';

import { Iconify } from 'src/shared/components/iconify';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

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
  statusLabel?: string;
  barColor?: string;
}

export interface IpfsStorageProvidersProps {
  /** Bytes reais ocupados pelo repositório local Kubo (IPFS) */
  localRepoBytes?: number;
  /** Cota real reportada pelo Kubo (`storage_max_bytes`, 0 quando indisponível) */
  localQuotaBytes?: number;
  /** Bytes reais catalogados no `storage.sqlite` local (DevOS Node — Fase 1B) */
  managedLocalBytes?: number;
  /** Quantidade real de arquivos ativos catalogados no `storage.sqlite` local */
  managedLocalFilesCount?: number;
  /** Estado opcional de conexão do Google Drive pessoal (Fase 3) */
  googleDriveConnected?: boolean;
  googleDriveAccountHint?: string | null;
  /** Estado opcional de conexão do Armazenamento Gerenciado ASPPIBRA (Fase 4 — sem token Pinata) */
  asppibraConnected?: boolean;
  asppibraAccountHint?: string | null;
  asppibraQuotaBytes?: number;
  /** Lista customizada de provedores (opcional) */
  providers?: StorageProviderItem[];
  onRefreshLocal?: () => void;
  onConnectGoogleDrive?: () => void;
  onDisconnectGoogleDrive?: () => void;
  onConnectAsppibra?: () => void;
  onDisconnectAsppibra?: () => void;
  /** Callback acionado ao clicar em um card para abrir o gerenciador de arquivos do provedor */
  onSelectProvider?: (providerId: string) => void;
}

// ----------------------------------------------------------------------
// Ícones SVG originais (Armazenamento Local, Google Drive, IPFS)
// ----------------------------------------------------------------------

function LocalStorageIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect x="6" y="10" width="36" height="28" rx="6" fill="var(--palette-grey-800)" />
      <rect x="6" y="26" width="36" height="12" rx="5" fill="var(--palette-grey-900)" />
      <path d="M12 16H36" stroke="var(--palette-primary-main)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="15" cy="32" r="2.2" fill="var(--palette-success-main)" />
      <circle cx="22" cy="32" r="2.2" fill="var(--palette-primary-light)" />
      <rect x="28" y="30.5" width="9" height="3" rx="1.5" fill="var(--palette-grey-500)" />
    </svg>
  );
}

function GoogleDriveIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 87.3 78" fill="none" aria-hidden="true">
      <path
        d="M6.6 66.85l3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8H0c0 1.55.4 3.1 1.2 4.5l5.4 9.35z"
        fill="var(--palette-info-dark)"
      />
      <path
        d="M43.65 25L29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5C.4 49.9 0 51.45 0 53h27.5l16.15-28z"
        fill="var(--palette-success-main)"
      />
      <path
        d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5 7.9 12.3z"
        fill="var(--palette-error-main)"
      />
      <path
        d="M43.65 25L57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2L43.65 25z"
        fill="var(--palette-success-dark)"
      />
      <path
        d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2L59.8 53z"
        fill="var(--palette-info-main)"
      />
      <path
        d="M73.4 26.5l-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5L73.4 26.5z"
        fill="var(--palette-warning-main)"
      />
    </svg>
  );
}

function IpfsLogoIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <polygon
        points="24,4 42,14.4 42,33.6 24,44 6,33.6 6,14.4"
        fill="var(--palette-info-main)"
        fillOpacity="0.14"
        stroke="var(--palette-info-main)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M24 4V24M24 24L42 14.4M24 24L6 14.4M24 24V44"
        stroke="var(--palette-info-main)"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M6 33.6L24 24L42 33.6"
        stroke="var(--palette-info-light)"
        strokeWidth="1.6"
        strokeDasharray="3 3"
      />
      <circle cx="24" cy="4" r="3" fill="var(--palette-info-main)" />
      <circle cx="42" cy="14.4" r="3" fill="var(--palette-info-main)" />
      <circle cx="42" cy="33.6" r="3" fill="var(--palette-info-main)" />
      <circle cx="24" cy="44" r="3" fill="var(--palette-info-main)" />
      <circle cx="6" cy="33.6" r="3" fill="var(--palette-info-main)" />
      <circle cx="6" cy="14.4" r="3" fill="var(--palette-info-main)" />
      <circle cx="24" cy="24" r="3.4" fill="var(--palette-primary-main)" />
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
  localQuotaBytes = 0,
  managedLocalBytes = 0,
  managedLocalFilesCount = 0,
  googleDriveConnected = false,
  googleDriveAccountHint = null,
  asppibraConnected = false,
  asppibraAccountHint = null,
  asppibraQuotaBytes = 0,
  providers,
  onRefreshLocal,
  onConnectGoogleDrive,
  onDisconnectGoogleDrive,
  onConnectAsppibra,
  onDisconnectAsppibra,
  onSelectProvider,
}: IpfsStorageProvidersProps) {
  const theme = useTheme();

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [activeProviderId, setActiveProviderId] = useState<string | null>(null);

  const localStatusLabel =
    managedLocalFilesCount > 0
      ? `${formatStorageSize(managedLocalBytes)} (${managedLocalFilesCount} ${managedLocalFilesCount === 1 ? 'arquivo' : 'arquivos'})`
      : '0 MB catalogados';

  const items: StorageProviderItem[] = providers ?? [
    {
      id: 'local',
      name: 'Armazenamento Local',
      brandIcon: 'local',
      iconColor: theme.palette.primary.main,
      usedBytes: managedLocalBytes,
      totalBytes: 0,
      statusLabel: localStatusLabel,
    },
    {
      id: 'drive',
      name: 'Google Drive',
      brandIcon: 'drive',
      iconColor: theme.palette.info.main,
      usedBytes: 0,
      totalBytes: 0,
      statusLabel: googleDriveConnected
        ? `Conectado (${googleDriveAccountHint ?? 'drive.file'})`
        : 'Não conectado',
    },
    {
      id: 'ipfs',
      name: 'ASPPIBRA Gerenciado / IPFS',
      brandIcon: 'ipfs',
      iconColor: theme.palette.success.main,
      usedBytes: localRepoBytes,
      totalBytes: asppibraQuotaBytes > 0 ? asppibraQuotaBytes : localQuotaBytes,
      statusLabel: asppibraConnected
        ? `Conectado (${asppibraAccountHint ?? 'ASPPIBRA'})`
        : localQuotaBytes <= 0
          ? `${formatStorageSize(localRepoBytes)} no nó local`
          : undefined,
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
              className={getNativeLiquidGlassClassName({
                variant: 'crystal',
                relief: 'elevated',
                polished: true,
              })}
              style={getNativeLiquidGlassStyle({
                variant: 'crystal',
                relief: 'elevated',
                polished: true,
                borderRadius: 20,
                borderWidth: 1.5,
                rimGap: 3,
              })}
              sx={{
                p: 3,
                cursor: onSelectProvider ? 'pointer' : 'default',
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
                  bgcolor: theme.vars
                    ? varAlpha(theme.vars.palette.grey['500Channel'], 0.2)
                    : alpha(theme.palette.grey[500], 0.2),
                  '& .MuiLinearProgress-bar': {
                    borderRadius: 3,
                    bgcolor: item.barColor ?? 'primary.main',
                  },
                }}
              />

              {/* Leitura honesta usado / total ou status real alinhada à direita */}
              <Stack
                direction="row"
                spacing={0.75}
                sx={{
                  mt: 1.75,
                  justifyContent: item.statusLabel && item.totalBytes > 0 ? 'space-between' : 'flex-end',
                  alignItems: 'baseline',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {item.statusLabel && item.totalBytes <= 0 ? (
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.8rem' }}>
                    {item.statusLabel}
                  </Typography>
                ) : (
                  <>
                    {item.statusLabel ? (
                      <Typography
                        variant="caption"
                        noWrap
                        sx={{ color: 'text.secondary', fontSize: '0.75rem' }}
                      >
                        {item.statusLabel}
                      </Typography>
                    ) : null}
                    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'baseline', flexShrink: 0 }}>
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
                  </>
                )}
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
        {activeProviderId === 'drive' && !googleDriveConnected && onConnectGoogleDrive && (
          <MenuItem
            onClick={() => {
              onConnectGoogleDrive();
              handleCloseMenu();
            }}
          >
            <Iconify icon="solar:link-bold-duotone" width={18} sx={{ mr: 1.25 }} />
            Conectar Google Drive
          </MenuItem>
        )}
        {activeProviderId === 'drive' && googleDriveConnected && onDisconnectGoogleDrive && (
          <MenuItem
            onClick={() => {
              onDisconnectGoogleDrive();
              handleCloseMenu();
            }}
          >
            <Iconify icon="solar:close-circle-bold-duotone" width={18} sx={{ mr: 1.25 }} />
            Desconectar Google Drive
          </MenuItem>
        )}
        {activeProviderId === 'ipfs' && !asppibraConnected && onConnectAsppibra && (
          <MenuItem
            onClick={() => {
              onConnectAsppibra();
              handleCloseMenu();
            }}
          >
            <Iconify icon="solar:cloud-storage-bold-duotone" width={18} sx={{ mr: 1.25 }} />
            Conectar Armazenamento ASPPIBRA
          </MenuItem>
        )}
        {activeProviderId === 'ipfs' && asppibraConnected && onDisconnectAsppibra && (
          <MenuItem
            onClick={() => {
              onDisconnectAsppibra();
              handleCloseMenu();
            }}
          >
            <Iconify icon="solar:close-circle-bold-duotone" width={18} sx={{ mr: 1.25 }} />
            Desconectar ASPPIBRA
          </MenuItem>
        )}
      </Menu>
    </>
  );
}

export default IpfsStorageProviders;
