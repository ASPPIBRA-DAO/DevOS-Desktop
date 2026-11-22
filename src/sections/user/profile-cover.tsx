import React from 'react';

import Box from '@mui/material/Box';
import Tab from '@mui/material/Tab';
import Card from '@mui/material/Card';
import Tabs from '@mui/material/Tabs';
import Stack from '@mui/material/Stack';
import Avatar from '@mui/material/Avatar';
import Tooltip from '@mui/material/Tooltip';
import { useTheme } from '@mui/material/styles';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

// ----------------------------------------------------------------------

type Props = {
  name: string;
  role?: string;
  isVerified?: boolean;
  userNumber?: string;
  walletAddress?: string;
  walletNetwork?: string;
  avatarUrl?: string;
  coverUrl?: string;
  currentTab: string;
  onChangeTab: (event: React.SyntheticEvent, newValue: string) => void;
  onUpdateAvatar?: (url: string) => void;
  onUpdateCover?: (url: string) => void;
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export const TABS = [
  { value: 'profile', label: 'Visão Geral', icon: 'solar:user-circle-bold-duotone' },
  { value: 'identity', label: 'Identidade Civil', icon: 'solar:user-id-bold-duotone' },
  { value: 'notifications', label: 'Notificações', icon: 'solar:bell-bing-bold-duotone' },
  { value: 'socials', label: 'Redes Sociais', icon: 'solar:global-bold-duotone' },
  { value: 'security', label: 'Segurança', icon: 'solar:lock-password-bold-duotone' },
  { value: '2fa', label: 'Autenticador 2FA', icon: 'solar:shield-check-bold-duotone' },
];

export function ProfileCover({
  name,
  isVerified = false,
  avatarUrl,
  coverUrl,
  currentTab,
  onChangeTab,
  onUpdateAvatar,
  onUpdateCover,
}: Props) {
  const theme = useTheme();

  const handleCoverChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      onUpdateCover?.(url);
      toast.success('Foto de capa atualizada!');
    }
  };

  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      onUpdateAvatar?.(url);
      toast.success('Foto de perfil atualizada!');
    }
  };

  return (
    <Card
      sx={{
        mb: 3,
        height: 280,
        position: 'relative',
        borderRadius: 2,
        overflow: 'hidden',
        border: '1px solid #2B3139',
        boxShadow:
          '0 18px 40px -16px rgba(11, 14, 17, 0.38), 0 4px 12px -4px rgba(11, 14, 17, 0.18)',
        '&::before': {
          display: 'none',
        },
        '&:hover': {
          transform: 'none',
          borderColor: 'rgba(240, 185, 11, 0.35)',
          boxShadow:
            '0 18px 40px -16px rgba(11, 14, 17, 0.38), 0 4px 12px -4px rgba(11, 14, 17, 0.18)',
        },
      }}
    >
      {/* Imagem de Capa Panorâmica com Fallback Padrão */}
      <Box
        sx={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: `url(${coverUrl || '/banner-falback.jpeg'}) center center / cover no-repeat`,
          '&::after': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background:
              'linear-gradient(to bottom, rgba(0, 0, 0, 0.05) 0%, rgba(0, 0, 0, 0.45) 100%)',
          },
        }}
      />

      {/* Botão de Trocar Capa Diretamente no Banner */}
      <IconButton
        component="label"
        size="small"
        sx={{
          position: 'absolute',
          top: 14,
          right: 14,
          zIndex: 10,
          bgcolor: 'rgba(11, 14, 17, 0.68)',
          color: '#EAECEF',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255, 255, 255, 0.2)',
          transition: 'all 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          '&:hover': {
            bgcolor: 'rgba(11, 14, 17, 0.9)',
            borderColor: 'rgba(240, 185, 11, 0.6)',
            color: '#FCD535',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)',
          },
          px: 1.5,
          py: 0.65,
          borderRadius: '10px',
          gap: 0.8,
        }}
      >
        <Iconify icon="solar:camera-add-bold-duotone" width={17} />
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'inherit' }}>
          Trocar Capa
        </Typography>
        <input type="file" hidden accept="image/*" onChange={handleCoverChange} />
      </IconButton>

      {/* Conteúdo Sobreposto: Avatar + Nome + Tabs */}
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        sx={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 9,
          px: { xs: 2.5, md: 3 },
          pb: { xs: 1.5, md: 2 },
          alignItems: { xs: 'flex-start', md: 'flex-end' },
          justifyContent: 'space-between',
        }}
      >
        {/* Lado Esquerdo: Avatar Circular, Nome com Selo de Verificado e Cargo */}
        <Stack
          direction="row"
          spacing={2.5}
          sx={{ alignItems: 'center', mb: { xs: 1.5, md: 0 }, flexShrink: 0 }}
        >
          <Box sx={{ position: 'relative' }}>
            <Avatar
              src={avatarUrl || '/default-avatar.png'}
              alt={name}
              sx={{
                width: { xs: 82, md: 100 },
                height: { xs: 82, md: 100 },
                border: avatarUrl
                  ? '2.5px solid rgba(255, 255, 255, 0.35)'
                  : '1.5px solid rgba(255, 255, 255, 0.25)',
                bgcolor: 'rgba(4, 25, 18, 0.6)',
                color: theme.palette.common.white,
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
                fontSize: { xs: '1.5rem', md: '1.85rem' },
                fontWeight: 800,
                '& .MuiAvatar-img': {
                  objectFit: 'cover',
                  transform: avatarUrl ? 'none' : 'scale(1.14)',
                },
              }}
            >
              {getInitials(name)}
            </Avatar>

            <Tooltip title="Alterar foto de perfil" arrow>
              <IconButton
                component="label"
                size="small"
                sx={{
                  position: 'absolute',
                  bottom: 0,
                  right: 0,
                  bgcolor: '#1E2329',
                  color: '#FCD535',
                  backdropFilter: 'blur(8px)',
                  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.55)',
                  border: '1.5px solid rgba(240, 185, 11, 0.55)',
                  transition: 'all 0.2s cubic-bezier(0.22, 1, 0.36, 1)',
                  '&:hover': {
                    bgcolor: '#FCD535',
                    color: '#1E2329',
                    borderColor: '#FCD535',
                    transform: 'scale(1.06)',
                  },
                  width: 30,
                  height: 30,
                }}
              >
                <Iconify icon="solar:camera-bold-duotone" width={15} />
                <input type="file" hidden accept="image/*" onChange={handleAvatarChange} />
              </IconButton>
            </Tooltip>
          </Box>

          <Box sx={{ color: 'common.white', minWidth: 0, flexShrink: 0 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography
                variant="h4"
                sx={{
                  fontSize: { xs: '1.35rem', md: '1.6rem' },
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  lineHeight: 1.2,
                  textShadow: '0 2px 10px rgba(0, 0, 0, 0.45)',
                  whiteSpace: 'nowrap',
                }}
              >
                {name}
              </Typography>

              <Tooltip
                title={
                  isVerified
                    ? 'Identidade Soberana Verificada'
                    : 'Identidade pendente de configuração no cofre local'
                }
                arrow
                placement="top"
              >
                <Box
                  component="span"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: isVerified ? '#FCD535' : 'rgba(255, 255, 255, 0.38)',
                    filter: isVerified
                      ? 'drop-shadow(0 2px 8px rgba(240, 185, 11, 0.55))'
                      : 'none',
                    transition: 'all 0.2s ease-in-out',
                  }}
                >
                  <Iconify icon="solar:verified-check-bold" width={23} />
                </Box>
              </Tooltip>
            </Stack>
          </Box>
        </Stack>

        {/* Lado Direito: Barra de Ícones de Navegação (Dock Carbono & Ouro Binance) */}
        <Box
          sx={{
            bgcolor: 'rgba(11, 14, 17, 0.72)',
            backdropFilter: 'blur(14px)',
            borderRadius: 2.25,
            p: 0.6,
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.38)',
            border: '1px solid rgba(240, 185, 11, 0.24)',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <Tabs
            value={currentTab}
            onChange={onChangeTab}
            sx={{
              minHeight: 40,
              '& .MuiTabs-indicator': {
                display: 'none',
              },
              '& .MuiTabs-flexContainer': {
                gap: 0.5,
              },
              '& .MuiTab-root': {
                minHeight: 40,
                minWidth: 42,
                width: 42,
                p: 0,
                m: '0 !important',
                borderRadius: 1.5,
                border: '1px solid transparent',
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                color: 'rgba(234, 236, 239, 0.72)',
                '&:hover': {
                  color: '#FCD535',
                  bgcolor: 'rgba(240, 185, 11, 0.12)',
                },
                '&.Mui-selected': {
                  color: '#1E2329',
                  background: 'linear-gradient(135deg, #FCD535 0%, #F0B90B 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.38)',
                  boxShadow: '0 4px 14px rgba(240, 185, 11, 0.45)',
                },
              },
            }}
          >
            {TABS.map((tab) => (
              <Tab
                key={tab.value}
                value={tab.value}
                aria-label={tab.label}
                icon={
                  <Tooltip title={tab.label} arrow placement="top" enterDelay={200}>
                    <Box
                      component="span"
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 1,
                        height: 1,
                      }}
                    >
                      <Iconify icon={tab.icon} width={22} />
                    </Box>
                  </Tooltip>
                }
              />
            ))}
          </Tabs>
        </Box>
      </Stack>
    </Card>
  );
}
