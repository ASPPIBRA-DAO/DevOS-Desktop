import type { UserProfileAbout } from './types';

import React from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Divider from '@mui/material/Divider';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

// ----------------------------------------------------------------------

type Props = {
  about: UserProfileAbout;
};

export function ProfileAbout({ about }: Props) {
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

  return (
    <Card sx={{ p: 3, borderRadius: 2 }}>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 2 }}>
        <Iconify icon="solar:user-id-bold-duotone" width={22} sx={{ color: 'primary.main' }} />
        <Typography variant="h6" sx={{ fontWeight: 800 }}>
          Identificação & Sobre
        </Typography>
      </Stack>

      {/* Bloco Destacado: Número do Usuário (Perfil Único) + Endereço Público da Carteira */}
      <Stack
        spacing={1.5}
        sx={{
          p: 2,
          mb: 2.5,
          borderRadius: 1.5,
          bgcolor: (theme) => theme.palette.action.hover,
          border: (theme) => `1px solid ${theme.palette.divider}`,
        }}
      >
        {/* 1. Número do Usuário */}
        <Box>
          <Typography
            variant="caption"
            sx={{ color: 'text.secondary', fontWeight: 700, display: 'block', mb: 0.25 }}
          >
            Número do Usuário (Perfil Único)
          </Typography>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }} spacing={1}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
              <Iconify
                icon="solar:hashtag-square-bold-duotone"
                width={18}
                sx={{ color: hasUserNumber ? 'primary.main' : 'text.disabled', flexShrink: 0 }}
              />
              <Typography
                variant={hasUserNumber ? 'subtitle2' : 'caption'}
                sx={{
                  fontFamily: hasUserNumber ? 'monospace' : 'inherit',
                  fontWeight: hasUserNumber ? 800 : 600,
                  color: hasUserNumber ? 'text.primary' : 'text.disabled',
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
                >
                  <Iconify icon="solar:copy-bold-duotone" width={16} />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </Box>

        <Divider sx={{ borderStyle: 'dashed' }} />

        {/* 2. Endereço Público da Carteira */}
        <Box>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.25 }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
              Endereço Público da Carteira (Cofre)
            </Typography>
            {about.walletNetwork && (
              <Typography
                variant="caption"
                sx={{ color: 'primary.main', fontWeight: 700, fontSize: '0.7rem' }}
              >
                {about.walletNetwork}
              </Typography>
            )}
          </Stack>

          {about.walletAddress ? (
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }} spacing={1}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
                <Iconify icon="solar:wallet-money-bold-duotone" width={18} sx={{ color: 'success.main', flexShrink: 0 }} />
                <Typography
                  variant="caption"
                  sx={{
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    color: 'text.primary',
                    wordBreak: 'break-all',
                  }}
                >
                  {about.walletAddress}
                </Typography>
              </Stack>
              <Tooltip title="Copiar Endereço Público da Carteira" arrow>
                <IconButton
                  size="small"
                  onClick={() => handleCopy(about.walletAddress || '', 'Endereço público da carteira')}
                >
                  <Iconify icon="solar:copy-bold-duotone" width={16} />
                </IconButton>
              </Tooltip>
            </Stack>
          ) : (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Iconify icon="solar:wallet-money-bold-duotone" width={18} sx={{ color: 'text.disabled', flexShrink: 0 }} />
              <Typography variant="caption" sx={{ color: 'text.disabled', fontWeight: 600 }}>
                Nenhuma carteira vinculada
              </Typography>
            </Stack>
          )}
        </Box>
      </Stack>

      <Typography
        variant="body2"
        sx={{
          color: hasQuote ? 'text.secondary' : 'text.disabled',
          mb: 2.5,
          lineHeight: 1.6,
        }}
      >
        {hasQuote
          ? about.quote
          : 'Nenhuma descrição configurada. Preencha seus dados na aba Identidade Civil.'}
      </Typography>

      <Stack spacing={2}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Iconify
            icon="solar:map-point-wave-bold-duotone"
            width={20}
            sx={{ color: locationParts.length > 0 ? 'primary.main' : 'text.disabled', flexShrink: 0 }}
          />
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Localização:{' '}
            <Typography
              component="span"
              variant="subtitle2"
              sx={{
                color: locationParts.length > 0 ? 'text.primary' : 'text.disabled',
                fontWeight: locationParts.length > 0 ? 700 : 500,
              }}
            >
              {locationLabel}
            </Typography>
          </Typography>
        </Stack>

        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Iconify
            icon="solar:letter-bold-duotone"
            width={20}
            sx={{ color: hasEmail ? 'primary.main' : 'text.disabled', flexShrink: 0 }}
          />
          <Typography variant="body2" sx={{ color: 'text.secondary', wordBreak: 'break-all' }}>
            E-mail:{' '}
            <Typography
              component="span"
              variant="subtitle2"
              sx={{
                color: hasEmail ? 'text.primary' : 'text.disabled',
                fontWeight: hasEmail ? 700 : 500,
              }}
            >
              {hasEmail ? about.email : 'Não configurado'}
            </Typography>
          </Typography>
        </Stack>

        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Iconify
            icon="solar:case-round-bold-duotone"
            width={20}
            sx={{ color: roleParts.length > 0 ? 'primary.main' : 'text.disabled', flexShrink: 0 }}
          />
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Ocupação:{' '}
            <Typography
              component="span"
              variant="subtitle2"
              sx={{
                color: roleParts.length > 0 ? 'text.primary' : 'text.disabled',
                fontWeight: roleParts.length > 0 ? 700 : 500,
              }}
            >
              {roleAndCompany}
            </Typography>
          </Typography>
        </Stack>

        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Iconify
            icon="solar:global-bold-duotone"
            width={20}
            sx={{ color: hasWebsite ? 'primary.main' : 'text.disabled', flexShrink: 0 }}
          />
          <Typography variant="body2" sx={{ color: 'text.secondary', wordBreak: 'break-all' }}>
            Website:{' '}
            {hasWebsite ? (
              <Link
                href={about.website}
                target="_blank"
                rel="noopener noreferrer"
                variant="subtitle2"
                underline="hover"
                sx={{ color: 'primary.main', fontWeight: 700 }}
              >
                {about.website}
              </Link>
            ) : (
              <Typography
                component="span"
                variant="subtitle2"
                sx={{ color: 'text.disabled', fontWeight: 500 }}
              >
                Não configurado
              </Typography>
            )}
          </Typography>
        </Stack>

        {about.school && (
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Iconify icon="solar:diploma-bold-duotone" width={20} sx={{ color: 'primary.main', flexShrink: 0 }} />
            <Typography variant="body2" sx={{ color: 'text.primary', fontWeight: 600 }}>
              {about.school}
            </Typography>
          </Stack>
        )}
      </Stack>
    </Card>
  );
}
