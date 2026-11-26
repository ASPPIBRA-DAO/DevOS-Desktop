import type { UserProfileSocials } from './types';

import React from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';
import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

// ----------------------------------------------------------------------

type Props = {
  socials: UserProfileSocials;
  onConfigure?: () => void;
};

export function ProfileSocialInfo({ socials, onConfigure }: Props) {
  const socialList = [
    {
      name: 'Facebook',
      url: socials.facebook,
      icon: 'socials:facebook',
      color: 'var(--palette-info-dark)',
      bgTint: 'rgba(24, 119, 242, 0.1)',
    },
    {
      name: 'Instagram',
      url: socials.instagram,
      icon: 'socials:instagram',
      color: 'var(--palette-error-main)',
      bgTint: 'rgba(225, 48, 108, 0.1)',
    },
    {
      name: 'LinkedIn',
      url: socials.linkedin,
      icon: 'socials:linkedin',
      color: 'var(--palette-info-main)',
      bgTint: 'rgba(10, 102, 194, 0.1)',
    },
    {
      name: 'X / Twitter',
      url: socials.twitter,
      icon: 'socials:twitter',
      color: 'var(--palette-text-primary)',
      bgTint: 'rgba(145, 158, 171, 0.12)',
    },
  ];

  const activeSocials = socialList.filter((s) => Boolean(s.url));

  return (
    <Card sx={{ borderRadius: 2, overflow: 'hidden' }}>
      <SurfaceCardHeader
        icon="solar:global-bold-duotone"
        title="Redes Sociais"
        subtitle="Canais Públicos"
        action={
          <Box
            sx={(theme) => ({
              px: 1.15,
              py: 0.35,
              borderRadius: '999px',
              bgcolor:
                activeSocials.length > 0
                  ? varAlpha(theme.vars.palette.primary.mainChannel, 0.14)
                  : theme.vars.surfaces.glassOverlay,
              border: `1px solid ${
                activeSocials.length > 0
                  ? theme.vars.borders.institutional
                  : theme.vars.borders.subtle
              }`,
            })}
          >
            <Typography
              variant="caption"
              sx={(theme) => ({
                fontSize: '0.68rem',
                fontWeight: 800,
                color:
                  activeSocials.length > 0
                    ? theme.vars.palette.primary.dark
                    : theme.vars.palette.text.secondary,
                ...theme.applyStyles('dark', {
                  color:
                    activeSocials.length > 0
                      ? theme.vars.palette.primary.light
                      : theme.vars.palette.text.secondary,
                }),
              })}
            >
              {activeSocials.length}/{socialList.length}
            </Typography>
          </Box>
        }
      />

      <Box sx={{ px: 3, py: 2.5 }}>
      {activeSocials.length === 0 ? (
        <Box
          sx={(theme) => ({
            p: 2,
            borderRadius: '12px',
            bgcolor: theme.vars.surfaces.glassOverlay,
            border: `1px dashed ${theme.vars.borders.institutional}`,
          })}
        >
          <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
            {socialList.map((social) => (
              <Box
                key={social.name}
                sx={(theme) => ({
                  width: 34,
                  height: 34,
                  borderRadius: '9px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: theme.vars.surfaces.glassOverlay,
                  border: `1px solid ${theme.vars.borders.subtle}`,
                  color: 'var(--palette-text-secondary)',
                  filter: 'grayscale(100%)',
                  opacity: 0.65,
                  transition: 'all 180ms ease',
                  '&:hover': {
                    filter: 'grayscale(0%)',
                    opacity: 1,
                    borderColor: theme.vars.borders.institutional,
                  },
                })}
              >
                <Iconify icon={social.icon} width={16} />
              </Box>
            ))}
          </Stack>

          <Typography
            variant="body2"
            sx={{
              color: 'var(--palette-text-primary)',
              fontWeight: 700,
              fontSize: '0.82rem',
            }}
          >
            Nenhuma rede social configurada.
          </Typography>
          <Typography
            variant="caption"
            sx={{
              color: 'var(--palette-text-secondary)',
              display: 'block',
              mt: 0.25,
            }}
          >
            Vincule seus perfis públicos na aba Redes Sociais.
          </Typography>

          {onConfigure && (
            <Button
              size="small"
              onClick={onConfigure}
              endIcon={<Iconify icon="solar:alt-arrow-right-bold-duotone" width={15} />}
              sx={(theme) => ({
                mt: 1.5,
                px: 1.35,
                py: 0.48,
                borderRadius: '8px',
                fontSize: '0.75rem',
                fontWeight: 700,
                color: theme.vars.palette.text.primary,
                bgcolor: theme.vars.surfaces.glassOverlay,
                border: `1px solid ${theme.vars.borders.subtle}`,
                '& .MuiButton-endIcon': { ml: 0.4, color: theme.vars.palette.primary.main },
                '&:hover': {
                  borderColor: theme.vars.palette.primary.main,
                  bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.14),
                },
              })}
            >
              Vincular redes
            </Button>
          )}
        </Box>
      ) : (
        <Stack spacing={1.1}>
          {activeSocials.map((social) => (
            <Link
              key={social.name}
              href={social.url}
              target="_blank"
              rel="noopener noreferrer"
              underline="none"
              sx={(theme) => ({
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                p: 1.15,
                borderRadius: '11px',
                bgcolor: theme.vars.surfaces.glassOverlay,
                border: `1px solid ${theme.vars.borders.subtle}`,
                transition: 'all 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                '&:hover': {
                  transform: 'translateX(2px)',
                  bgcolor: theme.vars.surfaces.translucent,
                  borderColor: theme.vars.borders.institutional,
                  boxShadow: '0 6px 16px -8px rgba(30, 35, 41, 0.14)',
                },
              })}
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
                  bgcolor: social.bgTint,
                  color: social.color,
                }}
              >
                <Iconify icon={social.icon} width={18} />
              </Box>

              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography
                  variant="caption"
                  sx={{
                    display: 'block',
                    fontWeight: 800,
                    color: 'var(--palette-text-primary)',
                    lineHeight: 1.2,
                  }}
                >
                  {social.name}
                </Typography>
                <Typography
                  variant="caption"
                  noWrap
                  sx={{
                    color: 'var(--palette-text-secondary)',
                    display: 'block',
                    fontSize: '0.76rem',
                  }}
                >
                  {social.url}
                </Typography>
              </Box>

              <Iconify
                icon="solar:alt-arrow-right-bold-duotone"
                width={18}
                sx={{ color: 'var(--palette-primary-main)', flexShrink: 0 }}
              />
            </Link>
          ))}
        </Stack>
      )}
      </Box>
    </Card>
  );
}
