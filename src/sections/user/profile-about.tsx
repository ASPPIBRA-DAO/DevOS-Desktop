import type { UserProfileAbout } from './types';

import React from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';
import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';
import { OpenFrameCard, DividerSurfaceCard } from 'src/shared/components/cards';

// ----------------------------------------------------------------------

type Props = {
  about: UserProfileAbout;
  onConfigure?: () => void;
};

export function ProfileAbout({ about, onConfigure }: Props) {
  const locationParts = [about.city, about.state, about.country].filter(Boolean);
  const locationLabel = locationParts.length > 0 ? locationParts.join(', ') : 'Não configurado';

  const roleParts = [about.role, about.company].filter(Boolean);
  const roleAndCompany = roleParts.length > 0 ? roleParts.join(' • ') : 'Não configurado';

  const hasUserNumber = Boolean(about.userNumber && about.userNumber.trim().length > 0);
  const hasQuote = Boolean(about.quote && about.quote.trim().length > 0);
  const hasEmail = Boolean(about.email && about.email.trim().length > 0);
  const hasWebsite = Boolean(about.website && about.website.trim().length > 0);

  const handleCopy = (value: string, label: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    toast.success(`${label} copiado!`);
  };

  const isCredentialConfigured = Boolean(hasUserNumber || about.walletAddress);

  const infoItems = [
    {
      key: 'location',
      label: 'Localização',
      value: locationLabel,
      configured: locationParts.length > 0,
      icon: 'solar:map-point-wave-bold-duotone',
    },
    {
      key: 'email',
      label: 'E-mail',
      value: hasEmail ? about.email : 'Não configurado',
      configured: hasEmail,
      icon: 'solar:letter-bold-duotone',
      breakAll: true,
    },
    {
      key: 'role',
      label: 'Ocupação',
      value: roleAndCompany,
      configured: roleParts.length > 0,
      icon: 'solar:case-round-bold-duotone',
    },
    {
      key: 'website',
      label: 'Website',
      value: hasWebsite ? about.website : 'Não configurado',
      configured: hasWebsite,
      icon: 'solar:global-bold-duotone',
      href: hasWebsite ? about.website : undefined,
      breakAll: true,
    },
  ];

  const configuredInfoCount =
    infoItems.filter((item) => item.configured).length +
    (hasQuote ? 1 : 0) +
    (about.school ? 1 : 0);
  const totalInfoCount = infoItems.length + 1 + (about.school ? 1 : 0);

  return (
    <Stack spacing={3}>
      {/* 1º CARD — Credencial do Cofre usando #03 OpenFrameCard (1 Único Card com Header e Footer abertos + 2 Field Slots) */}
      <OpenFrameCard
        carbonVariant="twill-2x2"
        icon="solar:shield-check-bold-duotone"
        title="Credencial do Cofre"
        subtitle="Dossiê Soberano"
        headerAction={
          about.walletNetwork ? (
            <Box
              sx={(theme) => ({
                px: 1,
                py: 0.25,
                borderRadius: '999px',
                bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.14),
                border: `1px solid ${theme.vars.borders.institutional}`,
              })}
            >
              <Typography
                variant="caption"
                sx={(theme) => ({
                  color: theme.vars.palette.primary.light,
                  fontWeight: 800,
                  fontSize: '0.64rem',
                  letterSpacing: '0.03em',
                })}
              >
                {about.walletNetwork}
              </Typography>
            </Box>
          ) : !isCredentialConfigured && onConfigure ? (
            <Button
              size="small"
              onClick={onConfigure}
              endIcon={<Iconify icon="solar:alt-arrow-right-bold-duotone" width={13} />}
              sx={(theme) => ({
                minHeight: 0,
                minWidth: 0,
                px: 1.15,
                py: 0.3,
                borderRadius: '999px',
                fontSize: '0.68rem',
                fontWeight: 700,
                color: theme.vars.palette.primary.light,
                bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.14),
                border: `1px solid ${theme.vars.borders.institutional}`,
                '& .MuiButton-endIcon': { ml: 0.35, color: theme.vars.palette.primary.light },
                '&:hover': {
                  bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.24),
                  borderColor: theme.vars.palette.primary.main,
                },
              })}
            >
              Configurar
            </Button>
          ) : (
            <Box
              sx={(theme) => ({
                px: 1.1,
                py: 0.35,
                borderRadius: '999px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.65,
                bgcolor: isCredentialConfigured
                  ? varAlpha(theme.vars.palette.success.mainChannel, 0.14)
                  : varAlpha(theme.vars.palette.primary.mainChannel, 0.14),
                border: `1px solid ${
                  isCredentialConfigured
                    ? varAlpha(theme.vars.palette.success.mainChannel, 0.35)
                    : theme.vars.borders.institutional
                }`,
              })}
            >
              <Box
                sx={(theme) => ({
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  bgcolor: isCredentialConfigured
                    ? theme.vars.palette.success.main
                    : theme.vars.palette.primary.main,
                })}
              />
              <Typography
                variant="caption"
                sx={(theme) => ({
                  fontSize: '0.64rem',
                  fontWeight: 800,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  color: isCredentialConfigured
                    ? theme.vars.palette.success.main
                    : theme.vars.palette.primary.light,
                })}
              >
                {isCredentialConfigured ? 'Ativo' : 'Pendente'}
              </Typography>
            </Box>
          )
        }
        footer={
          <Stack
            direction="row"
            sx={{
              pt: 0.5,
              borderTop: '1px solid rgba(255, 255, 255, 0.12)',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Stack direction="row" spacing={0.6} sx={{ alignItems: 'center' }}>
              <Iconify
                icon="solar:lock-keyhole-bold-duotone"
                width={13}
                sx={{ color: 'var(--palette-primary-main)' }}
              />
              <Typography
                variant="caption"
                sx={{
                  fontFamily: 'var(--font-monospace)',
                  fontSize: '0.6rem',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  color: 'var(--palette-grey-300)',
                }}
              >
                COFRE LOCAL • ED25519
              </Typography>
            </Stack>

            <Typography
              variant="caption"
              sx={{
                fontSize: '0.58rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'var(--palette-grey-400)',
              }}
            >
              Soberania Digital
            </Typography>
          </Stack>
        }
      >
        {/* Field Box 1 • R: 12px (Direto na casca do OpenFrameCard, sem caixa intermediária) */}
        <Box
          sx={{
            ...getLiquidGlassSx({
              borderRadius: 12,
              borderWidth: 1.25,
              enableBlur: true,
            }),
            px: 1.75,
            py: 1.5,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              color: 'var(--palette-grey-300)',
              fontSize: '0.68rem',
              fontWeight: 600,
              display: 'block',
              mb: 0.4,
            }}
          >
            Número do Usuário (Perfil Único)
          </Typography>
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
              <Iconify
                icon="solar:hashtag-square-bold-duotone"
                width={17}
                sx={{
                  color: hasUserNumber
                    ? 'var(--palette-primary-light)'
                    : 'var(--palette-grey-400)',
                  flexShrink: 0,
                }}
              />
              <Typography
                variant={hasUserNumber ? 'subtitle2' : 'caption'}
                sx={{
                  fontFamily: hasUserNumber ? 'var(--font-monospace)' : 'inherit',
                  fontWeight: hasUserNumber ? 800 : 500,
                  color: hasUserNumber
                    ? 'var(--palette-common-white)'
                    : 'var(--palette-grey-200)',
                  letterSpacing: hasUserNumber ? '0.02em' : 0,
                }}
              >
                {hasUserNumber ? about.userNumber : 'Aguardando configuração'}
              </Typography>
            </Stack>

            {hasUserNumber && (
              <Tooltip title="Copiar Número do Usuário" arrow>
                <IconButton
                  size="small"
                  onClick={() => handleCopy(about.userNumber || '', 'Número do usuário')}
                  sx={(theme) => ({
                    color: theme.vars.palette.grey[300],
                    bgcolor: 'rgba(255, 255, 255, 0.08)',
                    '&:hover': {
                      bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.22),
                      color: theme.vars.palette.primary.light,
                    },
                  })}
                >
                  <Iconify icon="solar:copy-bold-duotone" width={15} />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </Box>

        {/* Field Box 2 • R: 12px (Direto na casca do OpenFrameCard, sem caixa intermediária) */}
        <Box
          sx={{
            ...getLiquidGlassSx({
              borderRadius: 12,
              borderWidth: 1.25,
              enableBlur: true,
            }),
            px: 1.75,
            py: 1.5,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              color: 'var(--palette-grey-300)',
              fontSize: '0.68rem',
              fontWeight: 600,
              display: 'block',
              mb: 0.4,
            }}
          >
            Endereço Público da Carteira (Cofre)
          </Typography>

          {about.walletAddress ? (
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center', justifyContent: 'space-between' }}
            >
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
                <Iconify
                  icon="solar:wallet-money-bold-duotone"
                  width={17}
                  sx={{ color: 'var(--palette-success-main)', flexShrink: 0 }}
                />
                <Typography
                  variant="caption"
                  sx={{
                    fontFamily: 'var(--font-monospace)',
                    fontWeight: 700,
                    color: 'var(--palette-common-white)',
                    wordBreak: 'break-all',
                  }}
                >
                  {about.walletAddress}
                </Typography>
              </Stack>
              <Tooltip title="Copiar Endereço Público da Carteira" arrow>
                <IconButton
                  size="small"
                  onClick={() =>
                    handleCopy(about.walletAddress || '', 'Endereço público da carteira')
                  }
                  sx={(theme) => ({
                    color: theme.vars.palette.grey[300],
                    bgcolor: 'rgba(255, 255, 255, 0.08)',
                    '&:hover': {
                      bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.22),
                      color: theme.vars.palette.primary.light,
                    },
                  })}
                >
                  <Iconify icon="solar:copy-bold-duotone" width={15} />
                </IconButton>
              </Tooltip>
            </Stack>
          ) : (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Iconify
                icon="solar:wallet-money-bold-duotone"
                width={17}
                sx={{ color: 'var(--palette-grey-400)', flexShrink: 0 }}
              />
              <Typography
                variant="caption"
                sx={{ color: 'var(--palette-grey-200)', fontWeight: 500 }}
              >
                Nenhuma carteira vinculada
              </Typography>
            </Stack>
          )}
        </Box>
      </OpenFrameCard>

      {/* 2º CARD — Identificação & Sobre usando #04 DividerSurfaceCard */}
      <DividerSurfaceCard
        icon="solar:user-id-bold-duotone"
        title="Identificação & Sobre"
        subtitle="Identidade Civil"
        headerAction={
          <Box
            sx={(theme) => ({
              px: 1.05,
              py: 0.3,
              borderRadius: '999px',
              bgcolor: theme.vars.surfaces.glassOverlay,
              border: `1px solid ${theme.vars.borders.subtle}`,
            })}
          >
            <Typography
              variant="caption"
              sx={{
                fontSize: '0.68rem',
                fontWeight: 700,
                color: 'var(--palette-text-secondary)',
              }}
            >
              {configuredInfoCount}/{totalInfoCount}
            </Typography>
          </Box>
        }
        callout={
          <Typography
            variant="body2"
            sx={(theme) => ({
              color: hasQuote
                ? theme.vars.palette.text.primary
                : theme.vars.palette.text.secondary,
              lineHeight: 1.6,
              fontSize: '0.82rem',
            })}
          >
            {hasQuote
              ? about.quote
              : 'Nenhuma descrição configurada. Preencha seus dados na aba Identidade Civil.'}
          </Typography>
        }
      >
        {/* Lista Estruturada de Metadados — Vidro sobre Vidro */}
        {infoItems.map((item) => (
          <Stack
            key={item.key}
            direction="row"
            spacing={1.5}
            sx={(theme) => ({
              alignItems: 'center',
              px: 1.25,
              py: 1,
              borderRadius: '10px',
              bgcolor: theme.vars.surfaces.glassOverlay,
              border: `1px solid ${theme.vars.borders.subtle}`,
              transition: 'background-color 180ms ease, border-color 180ms ease',
              '&:hover': {
                bgcolor: varAlpha(theme.vars.palette.grey['500Channel'], 0.08),
                borderColor: theme.vars.borders.institutional,
              },
            })}
          >
            <Box
              sx={(theme) => ({
                width: 34,
                height: 34,
                borderRadius: '9px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                bgcolor: item.configured
                  ? varAlpha(theme.vars.palette.primary.mainChannel, 0.14)
                  : varAlpha(theme.vars.palette.grey['500Channel'], 0.08),
                border: `1px solid ${
                  item.configured ? theme.vars.borders.institutional : theme.vars.borders.subtle
                }`,
                color: item.configured
                  ? theme.vars.palette.primary.dark
                  : theme.vars.palette.text.secondary,
                ...theme.applyStyles('dark', {
                  color: item.configured
                    ? theme.vars.palette.primary.light
                    : theme.vars.palette.text.secondary,
                }),
              })}
            >
              <Iconify icon={item.icon} width={18} />
            </Box>

            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography
                variant="caption"
                sx={{
                  display: 'block',
                  color: 'var(--palette-text-secondary)',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.03em',
                  textTransform: 'uppercase',
                  lineHeight: 1.2,
                }}
              >
                {item.label}
              </Typography>

              {item.href ? (
                <Link
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="subtitle2"
                  underline="hover"
                  sx={(theme) => ({
                    color: theme.vars.palette.primary.dark,
                    ...theme.applyStyles('dark', {
                      color: theme.vars.palette.primary.light,
                    }),
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    wordBreak: 'break-all',
                  })}
                >
                  {item.value}
                </Link>
              ) : (
                <Typography
                  variant="subtitle2"
                  sx={(theme) => ({
                    color: item.configured
                      ? theme.vars.palette.text.primary
                      : theme.vars.palette.text.secondary,
                    fontWeight: item.configured ? 700 : 500,
                    fontSize: '0.84rem',
                    wordBreak: item.breakAll ? 'break-all' : 'normal',
                  })}
                >
                  {item.value}
                </Typography>
              )}
            </Box>
          </Stack>
        ))}

        {about.school && (
          <Stack
            direction="row"
            spacing={1.5}
            sx={(theme) => ({
              alignItems: 'center',
              px: 1.25,
              py: 1,
              borderRadius: '10px',
              bgcolor: theme.vars.surfaces.glassOverlay,
              border: `1px solid ${theme.vars.borders.subtle}`,
              transition: 'background-color 180ms ease, border-color 180ms ease',
              '&:hover': {
                bgcolor: varAlpha(theme.vars.palette.grey['500Channel'], 0.08),
                borderColor: theme.vars.borders.institutional,
              },
            })}
          >
            <Box
              sx={(theme) => ({
                width: 34,
                height: 34,
                borderRadius: '9px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.14),
                border: `1px solid ${theme.vars.borders.institutional}`,
                color: theme.vars.palette.primary.dark,
                ...theme.applyStyles('dark', {
                  color: theme.vars.palette.primary.light,
                }),
              })}
            >
              <Iconify icon="solar:diploma-bold-duotone" width={18} />
            </Box>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography
                variant="caption"
                sx={{
                  display: 'block',
                  color: 'var(--palette-text-secondary)',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.03em',
                  textTransform: 'uppercase',
                  lineHeight: 1.2,
                }}
              >
                Formação
              </Typography>
              <Typography
                variant="subtitle2"
                sx={{
                  color: 'var(--palette-text-primary)',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                }}
              >
                {about.school}
              </Typography>
            </Box>
          </Stack>
        )}
      </DividerSurfaceCard>
    </Stack>
  );
}
