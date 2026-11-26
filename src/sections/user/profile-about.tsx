import type { UserProfileAbout } from './types';

import React from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';
import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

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

  return (
    <Card sx={{ borderRadius: 2, overflow: 'hidden' }}>
      <SurfaceCardHeader
        icon="solar:user-id-bold-duotone"
        title="Identificação & Sobre"
        subtitle="Dossiê Soberano"
        action={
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
                boxShadow: isCredentialConfigured
                  ? '0 0 8px rgba(14, 203, 129, 0.7)'
                  : '0 0 8px rgba(240, 185, 11, 0.55)',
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
                  ? theme.vars.palette.success.dark
                  : theme.vars.palette.primary.darker,
                ...theme.applyStyles('dark', {
                  color: isCredentialConfigured
                    ? theme.vars.palette.success.main
                    : theme.vars.palette.primary.light,
                }),
              })}
            >
              {isCredentialConfigured ? 'Ativo' : 'Pendente'}
            </Typography>
          </Box>
        }
      />

      <Box sx={{ px: 3, py: 2.5 }}>
      {/* Placa Criptográfica Metal Black Card (Micro-Guilloché Carbono Escovado & Ouro 24k) */}
      <Box
        sx={(theme) => ({
          position: 'relative',
          p: 2,
          mb: 2.25,
          borderRadius: '14px',
          overflow: 'hidden',
          backgroundImage: [
            'repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.018) 0px, rgba(255, 255, 255, 0.018) 1px, transparent 1px, transparent 8px)',
            'radial-gradient(circle at 92% 8%, rgba(240, 185, 11, 0.18) 0%, rgba(240, 185, 11, 0) 56%)',
            theme.vars.gradients.carbonCapsule,
          ].join(', '),
          border: `1px solid ${theme.vars.borders.institutional}`,
          boxShadow:
            '0 16px 30px -12px rgba(9, 12, 16, 0.54), inset 0 1px 0 rgba(252, 213, 53, 0.28), inset 0 -1px 0 rgba(255, 255, 255, 0.05)',
          '&::before': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 14,
            right: 14,
            height: '1px',
            background: theme.vars.gradients.goldAccentLine,
            pointerEvents: 'none',
          },
        })}
      >
        <Stack
          direction="row"
          sx={{
            alignItems: 'center',
            justifyContent: 'space-between',
            mb: 1.5,
            position: 'relative',
            zIndex: 1,
          }}
        >
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Iconify icon="solar:shield-check-bold-duotone" width={15} sx={{ color: 'var(--palette-primary-light)' }} />
            <Typography
              variant="caption"
              sx={{
                color: 'var(--palette-grey-300)',
                fontSize: '0.64rem',
                fontWeight: 700,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
              }}
            >
              Credencial do Cofre
            </Typography>
          </Stack>

          {about.walletNetwork ? (
            <Box
              sx={{
                px: 0.9,
                py: 0.2,
                borderRadius: '999px',
                bgcolor: 'rgba(240, 185, 11, 0.14)',
                border: '1px solid rgba(252, 213, 53, 0.35)',
              }}
            >
              <Typography
                variant="caption"
                sx={{ color: 'var(--palette-primary-light)', fontWeight: 800, fontSize: '0.64rem', letterSpacing: '0.03em' }}
              >
                {about.walletNetwork}
              </Typography>
            </Box>
          ) : (
            !isCredentialConfigured &&
            onConfigure && (
              <Button
                size="small"
                onClick={onConfigure}
                endIcon={<Iconify icon="solar:alt-arrow-right-bold-duotone" width={13} />}
                sx={{
                  minHeight: 0,
                  minWidth: 0,
                  px: 1,
                  py: 0.25,
                  borderRadius: '999px',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  color: 'var(--palette-primary-light)',
                  bgcolor: 'rgba(240, 185, 11, 0.12)',
                  border: '1px solid rgba(240, 185, 11, 0.3)',
                  '& .MuiButton-endIcon': { ml: 0.35 },
                  '&:hover': {
                    bgcolor: 'rgba(240, 185, 11, 0.22)',
                    borderColor: 'rgba(252, 213, 53, 0.55)',
                  },
                }}
              >
                Configurar
              </Button>
            )
          )}
        </Stack>

        <Stack spacing={1.25} sx={{ position: 'relative', zIndex: 1 }}>
          {/* 1. Número do Usuário */}
          <Box
            sx={{
              px: 1.5,
              py: 1.15,
              borderRadius: '10px',
              bgcolor: 'rgba(255, 255, 255, 0.045)',
              border: '1px solid rgba(255, 255, 255, 0.09)',
              transition: 'border-color 180ms ease, background-color 180ms ease',
              '&:hover': {
                bgcolor: 'rgba(255, 255, 255, 0.07)',
                borderColor: 'rgba(240, 185, 11, 0.42)',
              },
            }}
          >
            <Typography
              variant="caption"
              sx={{
                color: 'var(--palette-grey-400)',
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
                    color: hasUserNumber ? 'var(--palette-primary-light)' : 'var(--palette-grey-400)',
                    flexShrink: 0,
                  }}
                />
                <Typography
                  variant={hasUserNumber ? 'subtitle2' : 'caption'}
                  sx={{
                    fontFamily: hasUserNumber ? 'monospace' : 'inherit',
                    fontWeight: hasUserNumber ? 800 : 500,
                    color: hasUserNumber ? 'var(--palette-grey-200)' : 'var(--palette-grey-300)',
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
                    sx={{
                      color: 'var(--palette-grey-300)',
                      bgcolor: 'rgba(255, 255, 255, 0.06)',
                      '&:hover': { bgcolor: 'rgba(240, 185, 11, 0.22)', color: 'var(--palette-primary-light)' },
                    }}
                  >
                    <Iconify icon="solar:copy-bold-duotone" width={15} />
                  </IconButton>
                </Tooltip>
              )}
            </Stack>
          </Box>

          {/* 2. Endereço Público da Carteira */}
          <Box
            sx={{
              px: 1.5,
              py: 1.15,
              borderRadius: '10px',
              bgcolor: 'rgba(255, 255, 255, 0.045)',
              border: '1px solid rgba(255, 255, 255, 0.09)',
              transition: 'border-color 180ms ease, background-color 180ms ease',
              '&:hover': {
                bgcolor: 'rgba(255, 255, 255, 0.07)',
                borderColor: 'rgba(240, 185, 11, 0.42)',
              },
            }}
          >
            <Typography
              variant="caption"
              sx={{
                color: 'var(--palette-grey-400)',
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
                      fontFamily: 'monospace',
                      fontWeight: 700,
                      color: 'var(--palette-grey-200)',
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
                    sx={{
                      color: 'var(--palette-grey-300)',
                      bgcolor: 'rgba(255, 255, 255, 0.06)',
                      '&:hover': { bgcolor: 'rgba(240, 185, 11, 0.22)', color: 'var(--palette-primary-light)' },
                    }}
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
                  sx={{ color: 'var(--palette-grey-300)', fontWeight: 500 }}
                >
                  Nenhuma carteira vinculada
                </Typography>
              </Stack>
            )}
          </Box>
        </Stack>

        {/* Rodapé Criptográfico Institucional da Placa Metálica */}
        <Stack
          direction="row"
          sx={{
            mt: 1.5,
            pt: 1.15,
            borderTop: '1px solid rgba(255, 255, 255, 0.07)',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
            zIndex: 1,
          }}
        >
          <Stack direction="row" spacing={0.6} sx={{ alignItems: 'center' }}>
            <Iconify icon="solar:lock-keyhole-bold-duotone" width={13} sx={{ color: 'var(--palette-primary-main)' }} />
            <Typography
              variant="caption"
              sx={{
                fontFamily: 'monospace',
                fontSize: '0.6rem',
                fontWeight: 700,
                letterSpacing: '0.08em',
                color: 'rgba(194, 200, 209, 0.68)',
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
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'rgba(154, 163, 176, 0.52)',
            }}
          >
            Soberania Digital
          </Typography>
        </Stack>
      </Box>

      {/* Biografia / Nota Editorial Enquadrada (Vidro Interno) */}
      <Box
        sx={(theme) => ({
          px: 1.75,
          py: 1.35,
          mb: 2.25,
          borderRadius: '10px',
          bgcolor: theme.vars.surfaces.glassOverlay,
          border: `1px solid ${theme.vars.borders.subtle}`,
          borderLeft: `3px solid ${
            hasQuote ? theme.vars.palette.primary.main : theme.vars.borders.institutional
          }`,
        })}
      >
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
      </Box>

      <Divider
        sx={(theme) => ({
          mb: 1.75,
          borderColor: theme.vars.borders.subtle,
        })}
      />

      {/* Lista Estruturada de Metadados — Vidro sobre Vidro */}
      <Stack spacing={0.5}>
        {infoItems.map((item, idx) => (
          <Stack
            key={item.key}
            direction="row"
            spacing={1.5}
            sx={(theme) => ({
              alignItems: 'center',
              px: 1,
              py: 0.9,
              mx: -1,
              borderRadius: '10px',
              borderBottom:
                idx < infoItems.length - 1 || Boolean(about.school)
                  ? `1px solid ${theme.vars.borders.subtle}`
                  : 'none',
              transition: 'background-color 180ms ease',
              '&:hover': {
                bgcolor: varAlpha(theme.vars.palette.grey['500Channel'], 0.08),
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
                  item.configured
                    ? theme.vars.borders.institutional
                    : theme.vars.borders.subtle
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
              px: 1,
              py: 0.85,
              mx: -1,
              borderRadius: '11px',
              transition: 'background-color 180ms ease',
              '&:hover': {
                bgcolor: varAlpha(theme.vars.palette.grey['500Channel'], 0.08),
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
      </Stack>
      </Box>
    </Card>
  );
}
