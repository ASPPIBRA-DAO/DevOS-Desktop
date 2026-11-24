import type { IconButtonProps } from '@mui/material/IconButton';

import { useCallback } from 'react';
import { useLocation } from 'react-router';
import { useBoolean } from 'minimal-shared/hooks';

import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Avatar from '@mui/material/Avatar';
import Button from '@mui/material/Button';
import Drawer from '@mui/material/Drawer';
import Tooltip from '@mui/material/Tooltip';
import MenuList from '@mui/material/MenuList';
import MenuItem from '@mui/material/MenuItem';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { paths } from 'src/app/router/paths';
import { useBootstrap } from 'src/app/bootstrap';
import { RouterLink } from 'src/app/router/components';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';
import { Scrollbar } from 'src/shared/components/scrollbar';
import { AnimateBorder } from 'src/shared/components/animate';
import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';

import { useAccountFacade, deriveDefaultUserNumber } from 'src/sections/account/use-account';

import { AccountButton } from './account-button';

// ----------------------------------------------------------------------

export type AccountDrawerMenuItem = {
  id: string;
  label: string;
  href: string;
  icon: string;
  matchPath: string;
  matchTab?: string;
};

const DEFAULT_ACCOUNT_ITEMS: AccountDrawerMenuItem[] = [
  {
    id: 'home',
    label: 'Visão Geral',
    href: paths.dashboard.root,
    icon: 'solar:widget-5-bold-duotone',
    matchPath: paths.dashboard.root,
  },
  {
    id: 'profile',
    label: 'Visão Geral do Perfil',
    href: paths.dashboard.user.profile,
    icon: 'solar:user-circle-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'profile',
  },
  {
    id: 'identity',
    label: 'Identidade Civil',
    href: `${paths.dashboard.user.profile}?tab=identity`,
    icon: 'solar:user-id-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'identity',
  },
  {
    id: 'notifications',
    label: 'Notificações',
    href: `${paths.dashboard.user.profile}?tab=notifications`,
    icon: 'solar:bell-bing-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'notifications',
  },
  {
    id: 'socials',
    label: 'Redes Sociais',
    href: `${paths.dashboard.user.profile}?tab=socials`,
    icon: 'solar:global-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'socials',
  },
  {
    id: 'security',
    label: 'Segurança & Senha',
    href: `${paths.dashboard.user.profile}?tab=security`,
    icon: 'solar:lock-password-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'security',
  },
  {
    id: '2fa',
    label: 'Autenticador 2FA',
    href: `${paths.dashboard.user.profile}?tab=2fa`,
    icon: 'solar:shield-check-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: '2fa',
  },
];

function formatWalletShort(address: string): string {
  const clean = address.trim();
  if (clean.length <= 16) return clean;
  return `${clean.slice(0, 8)}...${clean.slice(-6)}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

// ----------------------------------------------------------------------

export type AccountDrawerProps = IconButtonProps & {
  items?: AccountDrawerMenuItem[];
};

/**
 * Gaveta nativa de conta e cofre do DevOS Desktop.
 * Integrada ao cofre local (`useAccountFacade` + `useBootstrap`) e estilizada
 * no padrão oficial Cristal Líquido Lapidado + Carbono & Ouro Binance.
 */
export function AccountDrawer({ items = DEFAULT_ACCOUNT_ITEMS, sx, ...other }: AccountDrawerProps) {
  const location = useLocation();
  const { lock } = useBootstrap();
  const { user, publicWalletAddress, publicWalletNetwork } = useAccountFacade();
  const { value: open, onFalse: onClose, onTrue: onOpen } = useBoolean();

  const rawConfiguredName =
    user.personType === 'PJ'
      ? user.companyName?.trim()
      : `${user.firstName} ${user.lastName}`.trim();

  const displayName = rawConfiguredName || user.username?.trim() || 'Perfil Não Configurado';
  const displayEmail = user.email?.trim() || 'Identidade pendente de configuração';

  const hasConfiguredIdentity = Boolean(
    rawConfiguredName ||
      user.username?.trim() ||
      user.cpf?.trim() ||
      user.cnpj?.trim() ||
      user.email?.trim() ||
      user.userNumber?.trim()
  );

  const isVerified =
    Boolean(rawConfiguredName) &&
    ((user.completenessScore ?? 0) >= 80 ||
      Boolean(user.cpf?.trim()) ||
      Boolean(user.cnpj?.trim()));

  const resolvedUserNumber =
    user.userNumber?.trim() || (hasConfiguredIdentity ? deriveDefaultUserNumber(user) : '');

  const isCredentialActive = Boolean(resolvedUserNumber || publicWalletAddress);

  const activeTab = new URLSearchParams(location.search).get('tab') || 'profile';

  const handleCopy = useCallback((value: string, label: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    toast.success(`${label} copiado!`);
  }, []);

  const handleLockVault = useCallback(async () => {
    try {
      onClose();
      await lock();
    } catch (error) {
      console.error(error);
      toast.error('Não foi possível trancar o cofre.');
    }
  }, [lock, onClose]);

  const isItemActive = (item: AccountDrawerMenuItem) => {
    if (item.matchTab) {
      return location.pathname === item.matchPath && activeTab === item.matchTab;
    }
    return location.pathname === item.matchPath;
  };

  return (
    <>
      <AccountButton
        displayName={displayName}
        avatarUrl={user.photoURL || undefined}
        isConfigured={isCredentialActive}
        onClick={onOpen}
        sx={sx}
        {...other}
      />

      <Drawer
        open={open}
        onClose={onClose}
        anchor="right"
        slotProps={{
          backdrop: {
            sx: {
              bgcolor: 'rgba(11, 14, 17, 0.28)',
              backdropFilter: 'blur(3px)',
            },
          },
          paper: {
            sx: (theme) => {
              const isDark = theme.palette.mode === 'dark';
              return {
                ...getLiquidGlassSx({ isDark, borderRadius: 16, borderWidth: 1.5, enableBlur: true }),
                position: 'fixed',
                top: { xs: 0, sm: 10 },
                right: { xs: 0, sm: 10 },
                height: { xs: '100vh', sm: 'calc(100vh - 20px)' },
                width: { xs: '100%', sm: 344 },
                maxWidth: '100vw',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                backgroundColor: isDark ? 'rgba(15, 20, 28, 0.88)' : 'rgba(248, 250, 252, 0.84)',
                backdropFilter: 'blur(18px) saturate(150%)',
                WebkitBackdropFilter: 'blur(18px) saturate(150%)',
                boxShadow: isDark
                  ? '-16px 0 42px -12px rgba(0, 0, 0, 0.72)'
                  : '-16px 0 40px -14px rgba(15, 23, 42, 0.16)',
              };
            },
          },
        }}
      >
        {/* Barra Superior da Gaveta (Vidro Lapidado) */}
        <Stack
          direction="row"
          sx={{
            px: 2.25,
            py: 1.25,
            alignItems: 'center',
            justifyContent: 'space-between',
            background: (theme) =>
              theme.palette.mode === 'dark'
                ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.045) 0%, rgba(255, 255, 255, 0.008) 100%)'
                : 'linear-gradient(180deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0.12) 100%)',
            borderBottom: (theme) =>
              theme.palette.mode === 'dark'
                ? '1px solid rgba(255, 255, 255, 0.07)'
                : '1px solid rgba(30, 35, 41, 0.07)',
          }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Box
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  bgcolor: isCredentialActive ? '#00A76F' : '#94A3B8',
                  boxShadow: isCredentialActive
                    ? '0 0 8px rgba(0, 167, 111, 0.65)'
                    : 'none',
                }}
              />
            <Typography
              variant="caption"
              sx={{
                fontWeight: 800,
                fontSize: '0.68rem',
                letterSpacing: '0.09em',
                textTransform: 'uppercase',
                color: 'text.secondary',
              }}
            >
              Conta & Cofre
            </Typography>
          </Stack>

          <IconButton
            size="small"
            onClick={onClose}
            aria-label="Fechar menu da conta"
            sx={{
              color: 'text.secondary',
              bgcolor: (theme) =>
                theme.palette.mode === 'dark'
                  ? 'rgba(255, 255, 255, 0.06)'
                  : 'rgba(255, 255, 255, 0.58)',
              border: (theme) =>
                theme.palette.mode === 'dark'
                  ? '1px solid rgba(255, 255, 255, 0.1)'
                  : '1px solid rgba(30, 35, 41, 0.09)',
              borderRadius: '9px',
              '&:hover': {
                color: 'text.primary',
                borderColor: 'rgba(240, 185, 11, 0.45)',
              },
            }}
          >
            <Iconify icon="solar:close-circle-bold-duotone" width={18} />
          </IconButton>
        </Stack>

        <Scrollbar sx={{ flex: 1 }}>
          {/* Identidade Principal */}
          <Box
            sx={{
              pt: 2,
              pb: 1.75,
              px: 2.25,
              display: 'flex',
              alignItems: 'center',
              flexDirection: 'column',
              textAlign: 'center',
            }}
          >
            <AnimateBorder
              sx={{ mb: 1.25, p: '4px', width: 76, height: 76, borderRadius: '50%' }}
              slotProps={{
                primaryBorder: { size: 94, sx: { color: '#00A76F' } },
              }}
            >
              <Avatar
                src={user.photoURL || '/default-avatar.png'}
                alt={displayName}
                sx={{
                  width: 1,
                  height: 1,
                  bgcolor: '#1E293B',
                  color: '#F8FAFC',
                  fontSize: '1.35rem',
                  fontWeight: 800,
                  '& .MuiAvatar-img': {
                    objectFit: 'cover',
                    transform: user.photoURL ? 'none' : 'scale(1.14)',
                  },
                }}
              >
                {getInitials(displayName)}
              </Avatar>
            </AnimateBorder>

            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', maxWidth: 1 }}>
              <Typography
                variant="subtitle1"
                noWrap
                sx={{ fontWeight: 800, letterSpacing: '-0.015em', color: 'text.primary', lineHeight: 1.25 }}
              >
                {displayName}
              </Typography>
              <Tooltip
                title={
                  isVerified
                    ? 'Identidade Soberana Verificada'
                    : 'Identidade pendente de configuração no cofre local'
                }
                arrow
              >
                <Box
                  component="span"
                  sx={{
                    display: 'inline-flex',
                    color: isVerified ? '#00A76F' : 'text.disabled',
                    flexShrink: 0,
                  }}
                >
                  <Iconify icon="solar:verified-check-bold" width={17} />
                </Box>
              </Tooltip>
            </Stack>

            <Typography
              variant="caption"
              noWrap
              sx={{ color: 'text.secondary', mt: 0.25, maxWidth: 1, fontWeight: 500 }}
            >
              {displayEmail}
            </Typography>
          </Box>

          {/* Mini-Card Liquid Glass do Cofre Local */}
          <Box sx={{ px: 2.25, pb: 1.75 }}>
            <Box
              sx={(theme) => {
                const isDark = theme.palette.mode === 'dark';
                return {
                  ...getLiquidGlassSx({ isDark, borderRadius: 14, borderWidth: 1.5, enableBlur: false }),
                  p: 1.5,
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.55)',
                };
              }}
            >
              <Stack
                direction="row"
                sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}
              >
                <Stack direction="row" spacing={0.65} sx={{ alignItems: 'center' }}>
                  <Iconify icon="solar:shield-check-bold-duotone" width={15} sx={{ color: '#00A76F' }} />
                  <Typography
                    variant="caption"
                    sx={{
                      color: 'text.secondary',
                      fontSize: '0.64rem',
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Cofre Soberano
                  </Typography>
                </Stack>

                <Typography
                  variant="caption"
                  sx={{
                    fontSize: '0.62rem',
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    color: isCredentialActive ? '#00A76F' : 'text.secondary',
                  }}
                >
                  {isCredentialActive ? publicWalletNetwork || 'Ativo' : 'Pendente'}
                </Typography>
              </Stack>

              <Stack spacing={0.75}>
                {/* Número do Usuário */}
                <Stack
                  direction="row"
                  sx={{
                    px: 1.1,
                    py: 0.6,
                    borderRadius: '9px',
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(255, 255, 255, 0.05)'
                        : 'rgba(15, 23, 42, 0.04)',
                    border: (theme) =>
                      theme.palette.mode === 'dark'
                        ? '1px solid rgba(255, 255, 255, 0.08)'
                        : '1px solid rgba(15, 23, 42, 0.07)',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                  }}
                >
                  <Stack direction="row" spacing={0.8} sx={{ alignItems: 'center', minWidth: 0 }}>
                    <Iconify
                      icon="solar:hashtag-square-bold-duotone"
                      width={15}
                      sx={{ color: resolvedUserNumber ? '#00A76F' : 'text.disabled', flexShrink: 0 }}
                    />
                    <Typography
                      variant="caption"
                      noWrap
                      sx={{
                        fontFamily: resolvedUserNumber ? 'monospace' : 'inherit',
                        fontWeight: resolvedUserNumber ? 700 : 500,
                        color: resolvedUserNumber ? 'text.primary' : 'text.secondary',
                        fontSize: '0.73rem',
                      }}
                    >
                      {resolvedUserNumber || 'ID aguardando configuração'}
                    </Typography>
                  </Stack>

                  {resolvedUserNumber && (
                    <Tooltip title="Copiar ID" arrow>
                      <IconButton
                        size="small"
                        onClick={() => handleCopy(resolvedUserNumber, 'Número do usuário')}
                        sx={{
                          p: 0.3,
                          color: 'text.secondary',
                          '&:hover': { color: '#00A76F' },
                        }}
                      >
                        <Iconify icon="solar:copy-bold-duotone" width={14} />
                      </IconButton>
                    </Tooltip>
                  )}
                </Stack>

                {/* Carteira Pública */}
                <Stack
                  direction="row"
                  sx={{
                    px: 1.1,
                    py: 0.6,
                    borderRadius: '9px',
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(255, 255, 255, 0.05)'
                        : 'rgba(15, 23, 42, 0.04)',
                    border: (theme) =>
                      theme.palette.mode === 'dark'
                        ? '1px solid rgba(255, 255, 255, 0.08)'
                        : '1px solid rgba(15, 23, 42, 0.07)',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                  }}
                >
                  <Stack direction="row" spacing={0.8} sx={{ alignItems: 'center', minWidth: 0 }}>
                    <Iconify
                      icon="solar:wallet-money-bold-duotone"
                      width={15}
                      sx={{ color: publicWalletAddress ? '#00A76F' : 'text.disabled', flexShrink: 0 }}
                    />
                    <Typography
                      variant="caption"
                      noWrap
                      sx={{
                        fontFamily: publicWalletAddress ? 'monospace' : 'inherit',
                        fontWeight: publicWalletAddress ? 700 : 500,
                        color: publicWalletAddress ? 'text.primary' : 'text.secondary',
                        fontSize: '0.73rem',
                      }}
                    >
                      {publicWalletAddress
                        ? formatWalletShort(publicWalletAddress)
                        : 'Nenhuma carteira vinculada'}
                    </Typography>
                  </Stack>

                  {publicWalletAddress && (
                    <Tooltip title="Copiar Carteira" arrow>
                      <IconButton
                        size="small"
                        onClick={() => handleCopy(publicWalletAddress, 'Endereço da carteira')}
                        sx={{
                          p: 0.3,
                          color: 'text.secondary',
                          '&:hover': { color: '#00A76F' },
                        }}
                      >
                        <Iconify icon="solar:copy-bold-duotone" width={14} />
                      </IconButton>
                    </Tooltip>
                  )}
                </Stack>
              </Stack>

              {!isCredentialActive && (
                <Button
                  component={RouterLink}
                  href={`${paths.dashboard.user.profile}?tab=identity`}
                  onClick={onClose}
                  size="small"
                  fullWidth
                  endIcon={<Iconify icon="solar:alt-arrow-right-bold-duotone" width={14} />}
                  sx={{
                    mt: 1.1,
                    py: 0.55,
                    borderRadius: '9px',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    textTransform: 'none',
                    color: (theme) => (theme.palette.mode === 'dark' ? '#F8FAFC' : '#FFFFFF'),
                    bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#00A76F' : '#1C252E'),
                    '&:hover': {
                      bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#007867' : '#334155'),
                    },
                  }}
                >
                  Configurar Identidade
                </Button>
              )}
            </Box>
          </Box>

          {/* Navegação Rápida da Conta (Rotas Reais + Solar Duotone) */}
          <MenuList
            disablePadding
            sx={{
              py: 1.25,
              px: 1.75,
              borderTop: (theme) =>
                theme.palette.mode === 'dark'
                  ? '1px dashed rgba(255, 255, 255, 0.1)'
                  : '1px dashed rgba(30, 35, 41, 0.11)',
              '& li': { p: 0, mb: 0.3 },
              '& li:last-of-type': { mb: 0 },
            }}
          >
            {items.map((item) => {
              const active = isItemActive(item);

              return (
                <MenuItem
                  key={item.id}
                  sx={{
                    borderRadius: '10px',
                    overflow: 'hidden',
                    '&:hover': { bgcolor: 'transparent' },
                  }}
                >
                  <Link
                    component={RouterLink}
                    href={item.href}
                    underline="none"
                    onClick={onClose}
                    sx={{
                      px: 1.15,
                      py: 0.65,
                      width: 1,
                      borderRadius: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.25,
                      color: active ? 'text.primary' : 'text.secondary',
                      fontWeight: active ? 700 : 600,
                      fontSize: '0.82rem',
                      bgcolor: active
                        ? (theme) =>
                            theme.palette.mode === 'dark'
                              ? 'rgba(0, 167, 111, 0.14)'
                              : 'rgba(0, 167, 111, 0.09)'
                        : 'transparent',
                      border: active
                        ? '1px solid rgba(0, 167, 111, 0.32)'
                        : '1px solid transparent',
                      transition: 'all 180ms ease',
                      '&:hover': {
                        color: 'text.primary',
                        bgcolor: (theme) =>
                          active
                            ? theme.palette.mode === 'dark'
                              ? 'rgba(0, 167, 111, 0.2)'
                              : 'rgba(0, 167, 111, 0.14)'
                            : theme.palette.mode === 'dark'
                              ? 'rgba(255, 255, 255, 0.05)'
                              : 'rgba(15, 23, 42, 0.04)',
                        borderColor: active
                          ? 'rgba(0, 167, 111, 0.45)'
                          : 'rgba(148, 163, 184, 0.22)',
                      },
                    }}
                  >
                    <Box
                      sx={{
                        width: 28,
                        height: 28,
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        background: active
                          ? '#00A76F'
                          : (theme) =>
                              theme.palette.mode === 'dark'
                                ? 'rgba(255, 255, 255, 0.06)'
                                : 'rgba(255, 255, 255, 0.65)',
                        color: active ? '#FFFFFF' : 'text.secondary',
                        border: active
                          ? '1px solid rgba(0, 167, 111, 0.4)'
                          : (theme) =>
                              theme.palette.mode === 'dark'
                                ? '1px solid rgba(255, 255, 255, 0.08)'
                                : '1px solid rgba(30, 35, 41, 0.08)',
                      }}
                    >
                      <Iconify icon={item.icon} width={16} />
                    </Box>

                    <Box component="span" sx={{ flex: 1 }}>
                      {item.label}
                    </Box>

                    {active && (
                      <Box
                        sx={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          bgcolor: '#00A76F',
                        }}
                      />
                    )}
                  </Link>
                </MenuItem>
              );
            })}
          </MenuList>
        </Scrollbar>

        {/* Rodapé: Ação Real de Segurança (Trancar Cofre Local) */}
        <Box
          sx={{
            px: 2.25,
            py: 1.5,
            borderTop: (theme) =>
              theme.palette.mode === 'dark'
                ? '1px solid rgba(255, 255, 255, 0.07)'
                : '1px solid rgba(30, 35, 41, 0.07)',
            background: (theme) =>
              theme.palette.mode === 'dark'
                ? 'rgba(11, 14, 17, 0.45)'
                : 'rgba(255, 255, 255, 0.32)',
          }}
        >
          <Button
            fullWidth
            size="medium"
            onClick={() => void handleLockVault()}
            startIcon={<Iconify icon="solar:lock-keyhole-bold-duotone" width={18} />}
            sx={{
              py: 0.85,
              borderRadius: '10px',
              fontWeight: 800,
              fontSize: '0.83rem',
              color: '#F6465D',
              bgcolor: (theme) =>
                theme.palette.mode === 'dark'
                  ? 'rgba(246, 70, 93, 0.14)'
                  : 'rgba(254, 236, 239, 0.78)',
              border: '1px solid rgba(246, 70, 93, 0.34)',
              transition: 'all 180ms ease',
              '&:hover': {
                bgcolor: 'rgba(246, 70, 93, 0.22)',
                borderColor: '#F6465D',
              },
            }}
          >
            Trancar Cofre
          </Button>
        </Box>
      </Drawer>
    </>
  );
}
