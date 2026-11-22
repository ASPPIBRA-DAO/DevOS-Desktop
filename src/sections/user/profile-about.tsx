import type { UserProfileAbout } from './types';

import React from 'react';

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
            sx={{
              px: 1.1,
              py: 0.35,
              borderRadius: '999px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.65,
              bgcolor: isCredentialConfigured
                ? (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(14, 203, 129, 0.14)'
                      : 'rgba(230, 251, 243, 0.78)'
                : (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(240, 185, 11, 0.14)'
                      : 'rgba(254, 246, 216, 0.8)',
              border: isCredentialConfigured
                ? '1px solid rgba(14, 203, 129, 0.35)'
                : '1px solid rgba(240, 185, 11, 0.38)',
            }}
          >
            <Box
              sx={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                bgcolor: isCredentialConfigured ? '#0ECB81' : '#F0B90B',
                boxShadow: isCredentialConfigured
                  ? '0 0 8px rgba(14, 203, 129, 0.7)'
                  : '0 0 8px rgba(240, 185, 11, 0.55)',
              }}
            />
            <Typography
              variant="caption"
              sx={{
                fontSize: '0.64rem',
                fontWeight: 800,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                color: isCredentialConfigured
                  ? '#0ECB81'
                  : (theme) => (theme.palette.mode === 'dark' ? '#FCD535' : '#B88600'),
              }}
            >
              {isCredentialConfigured ? 'Ativo' : 'Pendente'}
            </Typography>
          </Box>
        }
      />

      <Box sx={{ px: 3, py: 2.5 }}>
      {/* Placa Criptográfica Metal Black Card (Micro-Guilloché Carbono Escovado & Ouro 24k) */}
      <Box
        sx={{
          position: 'relative',
          p: 2,
          mb: 2.25,
          borderRadius: '14px',
          overflow: 'hidden',
          backgroundImage: [
            'repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.018) 0px, rgba(255, 255, 255, 0.018) 1px, transparent 1px, transparent 8px)',
            'radial-gradient(circle at 92% 8%, rgba(240, 185, 11, 0.18) 0%, rgba(240, 185, 11, 0) 56%)',
            'linear-gradient(145deg, #090C10 0%, #13171F 54%, #1A1F29 100%)',
          ].join(', '),
          border: '1px solid rgba(240, 185, 11, 0.28)',
          boxShadow:
            '0 16px 30px -12px rgba(9, 12, 16, 0.54), inset 0 1px 0 rgba(252, 213, 53, 0.28), inset 0 -1px 0 rgba(255, 255, 255, 0.05)',
          '&::before': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 14,
            right: 14,
            height: '1px',
            background:
              'linear-gradient(90deg, transparent 0%, rgba(252, 213, 53, 0.65) 50%, transparent 100%)',
            pointerEvents: 'none',
          },
        }}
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
            <Iconify icon="solar:shield-check-bold-duotone" width={15} sx={{ color: '#FCD535' }} />
            <Typography
              variant="caption"
              sx={{
                color: '#C2C8D1',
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
                sx={{ color: '#FCD535', fontWeight: 800, fontSize: '0.64rem', letterSpacing: '0.03em' }}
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
                  color: '#FCD535',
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
                color: '#9AA3B0',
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
                    color: hasUserNumber ? '#FCD535' : '#9AA3B0',
                    flexShrink: 0,
                  }}
                />
                <Typography
                  variant={hasUserNumber ? 'subtitle2' : 'caption'}
                  sx={{
                    fontFamily: hasUserNumber ? 'monospace' : 'inherit',
                    fontWeight: hasUserNumber ? 800 : 500,
                    color: hasUserNumber ? '#EAECEF' : '#C2C8D1',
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
                      color: '#C2C8D1',
                      bgcolor: 'rgba(255, 255, 255, 0.06)',
                      '&:hover': { bgcolor: 'rgba(240, 185, 11, 0.22)', color: '#FCD535' },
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
                color: '#9AA3B0',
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
                    sx={{ color: '#0ECB81', flexShrink: 0 }}
                  />
                  <Typography
                    variant="caption"
                    sx={{
                      fontFamily: 'monospace',
                      fontWeight: 700,
                      color: '#EAECEF',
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
                      color: '#C2C8D1',
                      bgcolor: 'rgba(255, 255, 255, 0.06)',
                      '&:hover': { bgcolor: 'rgba(240, 185, 11, 0.22)', color: '#FCD535' },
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
                  sx={{ color: '#9AA3B0', flexShrink: 0 }}
                />
                <Typography
                  variant="caption"
                  sx={{ color: '#C2C8D1', fontWeight: 500 }}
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
            <Iconify icon="solar:lock-keyhole-bold-duotone" width={13} sx={{ color: '#F0B90B' }} />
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
        sx={{
          px: 1.75,
          py: 1.35,
          mb: 2.25,
          borderRadius: '10px',
          bgcolor: (theme) =>
            theme.palette.mode === 'dark'
              ? 'rgba(11, 14, 17, 0.42)'
              : 'rgba(255, 255, 255, 0.34)',
          border: (theme) =>
            theme.palette.mode === 'dark'
              ? '1px solid rgba(255, 255, 255, 0.07)'
              : '1px solid rgba(30, 35, 41, 0.08)',
          boxShadow: (theme) =>
            theme.palette.mode === 'dark'
              ? 'none'
              : 'inset 0 1px 0 rgba(255, 255, 255, 0.72)',
          borderLeft: hasQuote
            ? '3px solid #F0B90B'
            : (theme) =>
                theme.palette.mode === 'dark' ? '3px solid #474D57' : '3px solid rgba(240, 185, 11, 0.45)',
        }}
      >
        <Typography
          variant="body2"
          sx={{
            color: (theme) =>
              hasQuote
                ? theme.palette.mode === 'dark'
                  ? '#EAECEF'
                  : '#474D57'
                : theme.palette.mode === 'dark'
                  ? '#848E9C'
                  : '#707A8A',
            lineHeight: 1.6,
            fontSize: '0.82rem',
          }}
        >
          {hasQuote
            ? about.quote
            : 'Nenhuma descrição configurada. Preencha seus dados na aba Identidade Civil.'}
        </Typography>
      </Box>

      <Divider
        sx={{
          mb: 1.75,
          borderColor: (theme) =>
            theme.palette.mode === 'dark'
              ? 'rgba(255, 255, 255, 0.07)'
              : 'rgba(30, 35, 41, 0.07)',
        }}
      />

      {/* Lista Estruturada de Metadados — Vidro sobre Vidro */}
      <Stack spacing={0.5}>
        {infoItems.map((item, idx) => (
          <Stack
            key={item.key}
            direction="row"
            spacing={1.5}
            sx={{
              alignItems: 'center',
              px: 1,
              py: 0.9,
              mx: -1,
              borderRadius: '10px',
              borderBottom:
                idx < infoItems.length - 1 || Boolean(about.school)
                  ? (theme) =>
                      theme.palette.mode === 'dark'
                        ? '1px solid rgba(255, 255, 255, 0.055)'
                        : '1px solid rgba(30, 35, 41, 0.065)'
                  : 'none',
              transition: 'background-color 180ms ease',
              '&:hover': {
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(255, 255, 255, 0.035)'
                    : 'rgba(255, 255, 255, 0.35)',
              },
            }}
          >
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: '9px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                bgcolor: item.configured
                  ? (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(240, 185, 11, 0.14)'
                        : 'rgba(254, 246, 216, 0.78)'
                  : (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(255, 255, 255, 0.06)'
                        : 'rgba(255, 255, 255, 0.48)',
                border: item.configured
                  ? '1px solid rgba(240, 185, 11, 0.38)'
                  : (theme) =>
                      theme.palette.mode === 'dark'
                        ? '1px solid rgba(255, 255, 255, 0.09)'
                        : '1px solid rgba(30, 35, 41, 0.08)',
                boxShadow: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'none'
                    : 'inset 0 1px 0 rgba(255, 255, 255, 0.85)',
                color: item.configured
                  ? (theme) => (theme.palette.mode === 'dark' ? '#FCD535' : '#C99400')
                  : (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
              }}
            >
              <Iconify icon={item.icon} width={18} />
            </Box>

            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography
                variant="caption"
                sx={{
                  display: 'block',
                  color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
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
                  sx={{
                    color: (theme) => (theme.palette.mode === 'dark' ? '#FCD535' : '#C99400'),
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    wordBreak: 'break-all',
                  }}
                >
                  {item.value}
                </Link>
              ) : (
                <Typography
                  variant="subtitle2"
                  sx={{
                    color: (theme) =>
                      item.configured
                        ? theme.palette.mode === 'dark'
                          ? '#EAECEF'
                          : '#1E2329'
                        : theme.palette.mode === 'dark'
                          ? '#848E9C'
                          : '#848E9C',
                    fontWeight: item.configured ? 700 : 500,
                    fontSize: '0.84rem',
                    wordBreak: item.breakAll ? 'break-all' : 'normal',
                  }}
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
            sx={{
              alignItems: 'center',
              px: 1,
              py: 0.85,
              mx: -1,
              borderRadius: '11px',
              transition: 'background-color 180ms ease',
              '&:hover': {
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.035)' : '#FAFAFA',
              },
            }}
          >
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: '9px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(240, 185, 11, 0.14)' : '#FEF6D8',
                border: '1px solid rgba(240, 185, 11, 0.35)',
                color: (theme) => (theme.palette.mode === 'dark' ? '#FCD535' : '#C99400'),
              }}
            >
              <Iconify icon="solar:diploma-bold-duotone" width={18} />
            </Box>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography
                variant="caption"
                sx={{
                  display: 'block',
                  color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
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
                  color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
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
