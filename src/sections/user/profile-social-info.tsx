import type { UserProfileSocials } from './types';

import React from 'react';

import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';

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
      color: '#1877F2',
      bgTint: 'rgba(24, 119, 242, 0.1)',
    },
    {
      name: 'Instagram',
      url: socials.instagram,
      icon: 'socials:instagram',
      color: '#E1306C',
      bgTint: 'rgba(225, 48, 108, 0.1)',
    },
    {
      name: 'LinkedIn',
      url: socials.linkedin,
      icon: 'socials:linkedin',
      color: '#0A66C2',
      bgTint: 'rgba(10, 102, 194, 0.1)',
    },
    {
      name: 'X / Twitter',
      url: socials.twitter,
      icon: 'socials:twitter',
      color: '#0F172A',
      bgTint: 'rgba(15, 23, 42, 0.08)',
    },
  ];

  const activeSocials = socialList.filter((s) => Boolean(s.url));

  return (
    <Card sx={{ p: 3, borderRadius: 2 }}>
      {/* Cabeçalho Editorial — Carbono & Ouro Binance */}
      <Stack
        direction="row"
        sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2.25 }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: '11px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              background: 'linear-gradient(135deg, #181A20 0%, #2B3139 100%)',
              color: '#FCD535',
              border: '1px solid rgba(240, 185, 11, 0.32)',
              boxShadow:
                '0 8px 18px -6px rgba(11, 14, 17, 0.38), inset 0 1px 0 rgba(252, 213, 53, 0.18)',
            }}
          >
            <Iconify icon="solar:global-bold-duotone" width={20} />
          </Box>

          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="subtitle1"
              noWrap
              sx={{
                fontWeight: 800,
                letterSpacing: '-0.02em',
                lineHeight: 1.2,
                color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
              }}
            >
              Redes Sociais
            </Typography>
            <Typography
              variant="caption"
              sx={{
                color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
                fontSize: '0.68rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                display: 'block',
                mt: 0.2,
              }}
            >
              Canais Públicos
            </Typography>
          </Box>
        </Stack>

        <Box
          sx={{
            px: 1.1,
            py: 0.35,
            borderRadius: '999px',
            bgcolor:
              activeSocials.length > 0
                ? (theme) =>
                    theme.palette.mode === 'dark' ? 'rgba(240, 185, 11, 0.14)' : '#FEF6D8'
                : (theme) => (theme.palette.mode === 'dark' ? '#2B3139' : '#F5F5F5'),
            border:
              activeSocials.length > 0
                ? '1px solid rgba(240, 185, 11, 0.35)'
                : (theme) =>
                    theme.palette.mode === 'dark' ? '1px solid #363C45' : '1px solid #EAECEF',
          }}
        >
          <Typography
            variant="caption"
            sx={{
              fontSize: '0.68rem',
              fontWeight: 800,
              color:
                activeSocials.length > 0
                  ? (theme) => (theme.palette.mode === 'dark' ? '#FCD535' : '#C99400')
                  : (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
            }}
          >
            {activeSocials.length}/{socialList.length}
          </Typography>
        </Box>
      </Stack>

      {activeSocials.length === 0 ? (
        <Box
          sx={{
            p: 2,
            borderRadius: '12px',
            bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#181A20' : '#FAFAFA'),
            border: (theme) =>
              theme.palette.mode === 'dark' ? '1px dashed #2B3139' : '1px dashed #D8DCE1',
          }}
        >
          <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
            {socialList.map((social) => (
              <Box
                key={social.name}
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: '9px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#2B3139' : '#FFFFFF'),
                  border: (theme) =>
                    theme.palette.mode === 'dark' ? '1px solid #363C45' : '1px solid #EAECEF',
                  color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
                  filter: 'grayscale(100%)',
                  opacity: 0.62,
                  transition: 'all 180ms ease',
                  '&:hover': {
                    filter: 'grayscale(0%)',
                    opacity: 1,
                    borderColor: 'rgba(240, 185, 11, 0.45)',
                  },
                }}
              >
                <Iconify icon={social.icon} width={16} />
              </Box>
            ))}
          </Stack>

          <Typography
            variant="body2"
            sx={{
              color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
              fontWeight: 700,
              fontSize: '0.82rem',
            }}
          >
            Nenhuma rede social configurada.
          </Typography>
          <Typography
            variant="caption"
            sx={{
              color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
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
              sx={{
                mt: 1.5,
                px: 1.25,
                py: 0.45,
                borderRadius: '8px',
                fontSize: '0.75rem',
                fontWeight: 700,
                color: (theme) => (theme.palette.mode === 'dark' ? '#FCD535' : '#1E2329'),
                bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#2B3139' : '#FFFFFF'),
                border: (theme) =>
                  theme.palette.mode === 'dark' ? '1px solid #363C45' : '1px solid #EAECEF',
                '& .MuiButton-endIcon': { ml: 0.4, color: '#F0B90B' },
                '&:hover': {
                  borderColor: '#F0B90B',
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark' ? 'rgba(240, 185, 11, 0.12)' : '#FEF6D8',
                },
              }}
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
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                p: 1.15,
                borderRadius: '11px',
                bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#181A20' : '#FAFAFA'),
                border: (theme) =>
                  theme.palette.mode === 'dark' ? '1px solid #2B3139' : '1px solid #EAECEF',
                transition: 'all 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                '&:hover': {
                  transform: 'translateX(2px)',
                  bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#2B3139' : '#FFFFFF'),
                  borderColor: 'rgba(240, 185, 11, 0.5)',
                  boxShadow: '0 6px 16px -8px rgba(30, 35, 41, 0.14)',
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
                  bgcolor: social.bgTint,
                  color: (theme) =>
                    social.name === 'X / Twitter' && theme.palette.mode === 'dark'
                      ? '#EAECEF'
                      : social.color,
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
                    color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
                    lineHeight: 1.2,
                  }}
                >
                  {social.name}
                </Typography>
                <Typography
                  variant="caption"
                  noWrap
                  sx={{
                    color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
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
                sx={{ color: '#F0B90B', flexShrink: 0 }}
              />
            </Link>
          ))}
        </Stack>
      )}
    </Card>
  );
}
