import type { UserPostItem, UserProfileAbout, UserProfileSocials } from './types';

import React, { useRef, useMemo, useState } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Grid from '@mui/material/Grid';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';

import { ProfileAbout } from './profile-about';
import { ProfilePostItem } from './profile-post-item';
import { ProfilePostInput } from './profile-post-input';
import { ProfileSocialInfo } from './profile-social-info';
import { useAccountFacade, deriveDefaultUserNumber } from '../account/use-account';

// ----------------------------------------------------------------------

type Props = {
  onNavigateTab?: (tab: string) => void;
};

export function ProfileHome({ onNavigateTab }: Props) {
  const postInputRef = useRef<HTMLTextAreaElement>(null);
  const {
    user,
    publicWalletAddress,
    publicWalletNetwork,
    publicWalletLabel,
  } = useAccountFacade();

  const rawConfiguredName =
    user.personType === 'PJ'
      ? user.companyName?.trim()
      : `${user.firstName} ${user.lastName}`.trim();

  const displayName =
    rawConfiguredName || user.username?.trim() || 'Perfil Não Configurado';

  const hasConfiguredIdentity = Boolean(
    rawConfiguredName ||
    user.username?.trim() ||
    user.cpf?.trim() ||
    user.cnpj?.trim() ||
    user.email?.trim() ||
    user.userNumber?.trim()
  );

  const resolvedUserNumber =
    user.userNumber?.trim() ||
    (hasConfiguredIdentity ? deriveDefaultUserNumber(user) : '');

  const aboutData: UserProfileAbout = useMemo(
    () => ({
      quote: user.about?.trim() || '',
      country: user.country?.trim() || '',
      city: user.city?.trim() || undefined,
      state: user.state?.trim() || undefined,
      email: user.email?.trim() || '',
      role: user.occupation?.trim() || '',
      company: user.company?.trim() || user.companyName?.trim() || undefined,
      website: user.website?.trim() || undefined,
      userNumber: resolvedUserNumber || undefined,
      walletAddress: publicWalletAddress || undefined,
      walletNetwork: publicWalletNetwork || undefined,
      walletLabel: publicWalletLabel || undefined,
    }),
    [
      user.about,
      user.country,
      user.city,
      user.state,
      user.email,
      user.occupation,
      user.company,
      user.companyName,
      user.website,
      resolvedUserNumber,
      publicWalletAddress,
      publicWalletNetwork,
      publicWalletLabel,
    ]
  );

  const socialsData: UserProfileSocials = useMemo(
    () => ({
      facebook: user.socialLinks?.facebook || undefined,
      instagram: user.socialLinks?.instagram || undefined,
      linkedin: user.socialLinks?.linkedin || undefined,
      twitter: user.socialLinks?.twitter || undefined,
    }),
    [user.socialLinks]
  );

  const [posts, setPosts] = useState<UserPostItem[]>([]);

  const handleAddPost = (content: string) => {
    const newPost: UserPostItem = {
      id: `post-${Date.now()}`,
      author: {
        name: displayName,
        avatarUrl: user.photoURL || '',
      },
      createdAt: 'Agora',
      message: content,
      likes: 0,
      comments: [],
    };
    setPosts((prev) => [newPost, ...prev]);
  };

  return (
    <Grid container spacing={3}>
      {/* Coluna Esquerda: Identificação & Sobre e Redes Sociais */}
      <Grid size={{ xs: 12, md: 4 }}>
        <Stack spacing={3}>
          <ProfileAbout
            about={aboutData}
            onConfigure={onNavigateTab ? () => onNavigateTab('identity') : undefined}
          />

          <ProfileSocialInfo
            socials={socialsData}
            onConfigure={onNavigateTab ? () => onNavigateTab('socials') : undefined}
          />
        </Stack>
      </Grid>

      {/* Coluna Direita: Caixa de Publicação e Feed */}
      <Grid size={{ xs: 12, md: 8 }}>
        <Stack spacing={3}>
          <ProfilePostInput onPost={handleAddPost} inputRef={postInputRef} />

          {posts.length === 0 ? (
            <Card sx={{ borderRadius: 2, overflow: 'hidden' }}>
              {/* Cabeçalho Discreto da Linha do Tempo */}
              <Stack
                direction="row"
                sx={{
                  px: 3,
                  py: 2,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                  <Box
                    sx={{
                      width: 32,
                      height: 32,
                      borderRadius: '9px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'linear-gradient(135deg, #181A20 0%, #2B3139 100%)',
                      color: '#FCD535',
                      border: '1px solid rgba(240, 185, 11, 0.3)',
                    }}
                  >
                    <Iconify icon="solar:notes-bold-duotone" width={17} />
                  </Box>
                  <Typography
                    variant="subtitle2"
                    sx={{
                      fontWeight: 800,
                      letterSpacing: '-0.015em',
                      color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
                    }}
                  >
                    Linha do Tempo
                  </Typography>
                </Stack>

                <Box
                  sx={{
                    px: 1.15,
                    py: 0.35,
                    borderRadius: '999px',
                    bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#2B3139' : '#F5F5F5'),
                    border: (theme) =>
                      theme.palette.mode === 'dark' ? '1px solid #363C45' : '1px solid #EAECEF',
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
                    }}
                  >
                    0 publicações
                  </Typography>
                </Box>
              </Stack>

              <Divider
                sx={{
                  borderColor: (theme) => (theme.palette.mode === 'dark' ? '#2B3139' : '#F0F2F5'),
                }}
              />

              {/* Palco Editorial Centralizado */}
              <Box
                sx={{
                  position: 'relative',
                  px: { xs: 3, sm: 5 },
                  py: { xs: 6, sm: 8 },
                  minHeight: 330,
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    inset: 0,
                    backgroundImage: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'radial-gradient(rgba(132, 142, 156, 0.15) 1px, transparent 1px)'
                        : 'radial-gradient(rgba(30, 35, 41, 0.08) 1px, transparent 1px)',
                    backgroundSize: '20px 20px',
                    maskImage:
                      'radial-gradient(ellipse 68% 68% at 50% 48%, black 22%, transparent 82%)',
                    WebkitMaskImage:
                      'radial-gradient(ellipse 68% 68% at 50% 48%, black 22%, transparent 82%)',
                    pointerEvents: 'none',
                  },
                }}
              >
                {/* Emblema Orbital Carbono & Ouro Binance */}
                <Box
                  sx={{
                    position: 'relative',
                    zIndex: 1,
                    width: 84,
                    height: 84,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    mb: 2.5,
                    bgcolor: 'rgba(240, 185, 11, 0.07)',
                    border: '1px dashed rgba(240, 185, 11, 0.42)',
                  }}
                >
                  <Box
                    sx={{
                      width: 56,
                      height: 56,
                      borderRadius: '14px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'linear-gradient(145deg, #0B0E11 0%, #181A20 65%, #232730 100%)',
                      color: '#FCD535',
                      border: '1px solid rgba(240, 185, 11, 0.38)',
                      boxShadow:
                        '0 14px 28px -8px rgba(11, 14, 17, 0.42), 0 4px 16px -4px rgba(240, 185, 11, 0.28), inset 0 1px 0 rgba(252, 213, 53, 0.24)',
                    }}
                  >
                    <Iconify icon="solar:notes-bold-duotone" width={26} />
                  </Box>
                </Box>

                <Typography
                  variant="subtitle1"
                  sx={{
                    position: 'relative',
                    zIndex: 1,
                    color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
                    fontWeight: 800,
                    letterSpacing: '-0.02em',
                  }}
                >
                  Nenhuma publicação registrada neste perfil
                </Typography>

                <Typography
                  variant="body2"
                  sx={{
                    position: 'relative',
                    zIndex: 1,
                    color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
                    maxWidth: 370,
                    mt: 0.75,
                    mb: 2.75,
                    fontSize: '0.84rem',
                    lineHeight: 1.6,
                  }}
                >
                  As atualizações e comunicados publicados aparecerão aqui em ordem cronológica.
                </Typography>

                <Button
                  size="small"
                  onClick={() => postInputRef.current?.focus()}
                  startIcon={
                    <Iconify
                      icon="solar:pen-new-round-bold-duotone"
                      width={16}
                      sx={{ color: '#F0B90B' }}
                    />
                  }
                  sx={{
                    position: 'relative',
                    zIndex: 1,
                    px: 2,
                    py: 0.75,
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
                    bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#181A20' : '#FAFAFA'),
                    border: (theme) =>
                      theme.palette.mode === 'dark' ? '1px solid #2B3139' : '1px solid #EAECEF',
                    transition: 'all 180ms ease',
                    '&:hover': {
                      borderColor: '#F0B90B',
                      bgcolor: (theme) =>
                        theme.palette.mode === 'dark' ? 'rgba(240, 185, 11, 0.12)' : '#FEF6D8',
                    },
                  }}
                >
                  Escrever primeira atualização
                </Button>
              </Box>
            </Card>
          ) : (
            posts.map((post) => (
              <ProfilePostItem
                key={post.id}
                post={{
                  ...post,
                  author: {
                    name: post.author.name,
                    avatarUrl: post.author.avatarUrl || user.photoURL || '',
                  },
                }}
                currentUserName={displayName}
                currentUserAvatar={user.photoURL || undefined}
              />
            ))
          )}
        </Stack>
      </Grid>
    </Grid>
  );
}
