import React, { useState } from 'react';

import Box from '@mui/material/Box';
import Tab from '@mui/material/Tab';
import Card from '@mui/material/Card';
import Tabs from '@mui/material/Tabs';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';
import { UserAvatar } from 'src/shared/components/user-avatar';

import { getNativeLiquidGlassStyle, getNativeLiquidGlassClassName } from 'src/theme/native';

import {
  MAX_COVER_DIMENSION,
  MAX_AVATAR_DIMENSION,
  isSanitizedRasterDataUrl,
  validateProfileImageFile,
  sanitizeCoverBackgroundUrl,
  ALLOWED_PROFILE_IMAGE_ACCEPT,
} from './profile-media-helpers';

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
  canEditMedia?: boolean;
  onChangeTab: (event: React.SyntheticEvent, newValue: string) => void;
  onUpdateAvatar?: (url: string) => Promise<void> | void;
  onUpdateCover?: (url: string) => Promise<void> | void;
};

/**
 * Re-encoda imagens raster via `<canvas>` para remover 100% de metadados EXIF/GPS/XMP/ICC.
 * Fail-closed: nunca retorna os bytes originais do arquivo se qualquer etapa falhar.
 */
async function fileToExifStrippedDataUrl(
  file: File,
  maxDimension: number,
  quality = 0.86
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Não foi possível decodificar a imagem selecionada.'));
      element.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!Number.isFinite(naturalW) || !Number.isFinite(naturalH) || naturalW <= 0 || naturalH <= 0) {
      throw new Error('As dimensões da imagem selecionada são inválidas.');
    }

    const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Não foi possível inicializar o canvas para higienizar a imagem.');
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webpUrl = canvas.toDataURL('image/webp', quality);
    if (isSanitizedRasterDataUrl(webpUrl)) {
      return webpUrl;
    }

    const pngUrl = canvas.toDataURL('image/png');
    if (isSanitizedRasterDataUrl(pngUrl)) {
      return pngUrl;
    }

    throw new Error('Falha ao gerar imagem raster sanitizada sem metadados EXIF.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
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
  canEditMedia = true,
  onChangeTab,
  onUpdateAvatar,
  onUpdateCover,
}: Props) {
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const safeCoverUrl = sanitizeCoverBackgroundUrl(coverUrl);
  const isCoverDisabled = !canEditMedia || uploadingCover;
  const isAvatarDisabled = !canEditMedia || uploadingAvatar;

  const handleCoverChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isCoverDisabled) {
      return;
    }

    const validation = validateProfileImageFile(file);
    if (!validation.ok) {
      toast.error(validation.error);
      return;
    }

    setUploadingCover(true);
    try {
      const sanitizedUrl = await fileToExifStrippedDataUrl(file, MAX_COVER_DIMENSION, 0.86);
      await onUpdateCover?.(sanitizedUrl);
      toast.success('Foto de capa atualizada sem metadados EXIF!');
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível processar a imagem selecionada.';
      toast.error(message);
    } finally {
      setUploadingCover(false);
    }
  };

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isAvatarDisabled) {
      return;
    }

    const validation = validateProfileImageFile(file);
    if (!validation.ok) {
      toast.error(validation.error);
      return;
    }

    setUploadingAvatar(true);
    try {
      const sanitizedUrl = await fileToExifStrippedDataUrl(file, MAX_AVATAR_DIMENSION, 0.88);
      await onUpdateAvatar?.(sanitizedUrl);
      toast.success('Foto de perfil atualizada sem metadados EXIF!');
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível processar a foto selecionada.';
      toast.error(message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const coverTooltipTitle = !canEditMedia
    ? 'Desbloqueie o cofre para alterar a foto de capa'
    : 'Trocar capa (EXIF/GPS removidos automaticamente; SVG bloqueado)';

  const avatarTooltipTitle = !canEditMedia
    ? 'Desbloqueie o cofre para alterar a foto de perfil'
    : 'Alterar foto de perfil (EXIF/GPS removidos automaticamente; SVG bloqueado)';

  return (
    <Card
      sx={{
        mb: 3,
        height: 280,
        position: 'relative',
        borderRadius: 2,
        overflow: 'hidden',
        border: '1px solid rgba(var(--palette-primary-mainChannel) / 0.38)',
        boxShadow:
          '0 18px 40px -16px rgba(var(--palette-grey-900Channel) / 0.38), 0 4px 16px -6px rgba(var(--palette-primary-mainChannel) / 0.16)',
        '&::before': {
          display: 'none',
        },
      }}
    >
      {/* Imagem de Capa Panorâmica Sanitizada com Fallback Padrão */}
      <Box
        sx={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: `url("${safeCoverUrl}") center center / cover no-repeat`,
          '&::after': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background:
              'linear-gradient(to bottom, rgba(var(--palette-common-blackChannel) / 0.05) 0%, rgba(var(--palette-common-blackChannel) / 0.45) 100%)',
          },
        }}
      />

      {/* Botão de Trocar Capa Diretamente no Banner (Obsidiana V1) */}
      <Tooltip title={coverTooltipTitle} arrow placement="left">
        <Box
          component="span"
          sx={{
            position: 'absolute',
            top: { xs: 14, md: 20 },
            right: { xs: 20, md: 24 },
            zIndex: 10,
          }}
        >
          <IconButton
            component="label"
            size="small"
            disabled={isCoverDisabled}
            className={getNativeLiquidGlassClassName({
              variant: 'obsidian',
              relief: 'elevated',
              polished: true,
            })}
            style={getNativeLiquidGlassStyle({
              variant: 'obsidian',
              relief: 'elevated',
              polished: true,
              borderRadius: 10,
              borderWidth: 1.25,
              rimGap: 3,
            })}
            sx={{
              color: 'var(--palette-grey-200)',
              px: 1.5,
              py: 0.65,
              gap: 0.8,
            }}
          >
            <Iconify icon="solar:camera-add-bold-duotone" width={17} />
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'inherit' }}>
              {uploadingCover ? 'Processando...' : 'Trocar Capa'}
            </Typography>
            <input
              type="file"
              hidden
              disabled={isCoverDisabled}
              accept={ALLOWED_PROFILE_IMAGE_ACCEPT}
              onChange={(event) => {
                void handleCoverChange(event);
              }}
            />
          </IconButton>
        </Box>
      </Tooltip>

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
            <UserAvatar src={avatarUrl} name={name} size="hero" ring="glass" />

            <Tooltip title={avatarTooltipTitle} arrow>
              <Box component="span">
                <IconButton
                  component="label"
                  size="small"
                  disabled={isAvatarDisabled}
                  sx={{
                    position: 'absolute',
                    bottom: 0,
                    right: 0,
                    bgcolor: 'var(--palette-grey-800)',
                    color: 'var(--palette-primary-light)',
                    boxShadow: '0 4px 14px rgba(var(--palette-common-blackChannel) / 0.55)',
                    border: '1.5px solid rgba(var(--palette-primary-mainChannel) / 0.55)',
                    '&:hover': {
                      bgcolor: 'var(--palette-primary-light)',
                      color: 'var(--palette-grey-800)',
                      borderColor: 'var(--palette-primary-light)',
                    },
                    width: 30,
                    height: 30,
                  }}
                >
                  <Iconify icon="solar:camera-bold-duotone" width={15} />
                  <input
                    type="file"
                    hidden
                    disabled={isAvatarDisabled}
                    accept={ALLOWED_PROFILE_IMAGE_ACCEPT}
                    onChange={(event) => {
                      void handleAvatarChange(event);
                    }}
                  />
                </IconButton>
              </Box>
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
                  textShadow: '0 2px 10px rgba(var(--palette-common-blackChannel) / 0.45)',
                  whiteSpace: 'nowrap',
                }}
              >
                {name}
              </Typography>

              <Tooltip
                title={
                  isVerified
                    ? 'Identidade Oficial Emitida (padrão ISO-2)'
                    : 'Cadastro local — aguardando emissão institucional'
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
                    color: isVerified
                      ? 'var(--palette-primary-light)'
                      : 'rgba(var(--palette-common-whiteChannel) / 0.38)',
                    filter: isVerified
                      ? 'drop-shadow(0 2px 8px rgba(var(--palette-primary-mainChannel) / 0.55))'
                      : 'none',
                  }}
                >
                  <Iconify icon="solar:verified-check-bold" width={23} />
                </Box>
              </Tooltip>
            </Stack>
          </Box>
        </Stack>

        {/* Lado Direito: Barra de Ícones de Navegação (Dock Obsidiana & Ouro V1) */}
        <Box
          className={getNativeLiquidGlassClassName({
            variant: 'obsidian-gold',
            relief: 'elevated',
            polished: true,
          })}
          style={getNativeLiquidGlassStyle({
            variant: 'obsidian-gold',
            relief: 'elevated',
            polished: true,
            borderRadius: 16,
            borderWidth: 1.25,
            rimGap: 3,
          })}
          sx={{
            p: 0.75,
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
                color: 'rgba(var(--palette-grey-200Channel) / 0.72)',
                '&:hover': {
                  color: 'var(--palette-primary-light)',
                  bgcolor: 'rgba(var(--palette-primary-mainChannel) / 0.12)',
                },
                '&.Mui-selected': {
                  color: 'var(--palette-primary-contrastText)',
                  background: 'var(--gradients-primary)',
                  border: '1px solid rgba(var(--palette-common-whiteChannel) / 0.38)',
                  boxShadow: '0 4px 14px rgba(var(--palette-primary-mainChannel) / 0.45)',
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
