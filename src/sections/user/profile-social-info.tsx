import type { UserProfileSocials } from './types';

import React from 'react';

import Link from '@mui/material/Link';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';

// ----------------------------------------------------------------------

type Props = {
  socials: UserProfileSocials;
};

export function ProfileSocialInfo({ socials }: Props) {
  const socialList = [
    {
      name: 'Facebook',
      url: socials.facebook,
      icon: 'socials:facebook',
      color: '#1877F2',
    },
    {
      name: 'Instagram',
      url: socials.instagram,
      icon: 'socials:instagram',
      color: '#DF3E30',
    },
    {
      name: 'Linkedin',
      url: socials.linkedin,
      icon: 'socials:linkedin',
      color: '#0A66C2',
    },
    {
      name: 'Twitter',
      url: socials.twitter,
      icon: 'socials:twitter',
      color: '#000000',
    },
  ];

  const activeSocials = socialList.filter((s) => Boolean(s.url));

  return (
    <Card sx={{ p: 3, borderRadius: 2 }}>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 2 }}>
        <Iconify icon="solar:global-bold-duotone" width={22} sx={{ color: 'primary.main' }} />
        <Typography variant="h6" sx={{ fontWeight: 800 }}>
          Redes Sociais
        </Typography>
      </Stack>

      {activeSocials.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.disabled' }}>
          Nenhuma rede social configurada.
        </Typography>
      ) : (
        <Stack spacing={2}>
          {activeSocials.map((social) => (
            <Stack key={social.name} direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              <Iconify icon={social.icon} width={20} sx={{ color: social.color, flexShrink: 0 }} />
              <Link
                href={social.url}
                target="_blank"
                rel="noopener noreferrer"
                variant="body2"
                color="inherit"
                underline="hover"
                sx={{
                  color: 'text.secondary',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: '0.85rem',
                }}
              >
                {social.url}
              </Link>
            </Stack>
          ))}
        </Stack>
      )}
    </Card>
  );
}
