import type { UserPostItem, UserProfileAbout, UserProfileSocials } from './types';

import React, { useRef, useMemo, useState } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Grid from '@mui/material/Grid';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';
import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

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
      <Grid size={{ xs: 12, md: 8 }} sx={{ display: 'flex', flexDirection: 'column' }}>
        <Stack spacing={3} sx={{ flex: 1 }}>
          <ProfilePostInput onPost={handleAddPost} inputRef={postInputRef} />

          {posts.length === 0 ? (
            <Card
              sx={{
                borderRadius: 2,
                overflow: 'hidden',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <SurfaceCardHeader
                icon="solar:notes-bold-duotone"
                title="Linha do Tempo"
                subtitle="Histórico de Atividade"
                action={
                  <Box
                    sx={{
                      px: 1.15,
                      py: 0.35,
                      borderRadius: '999px',
                      bgcolor: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'rgba(255, 255, 255, 0.06)'
                          : 'rgba(255, 255, 255, 0.5)',
                      border: (theme) =>
                        theme.palette.mode === 'dark'
                          ? '1px solid rgba(255, 255, 255, 0.1)'
                          : '1px solid rgba(30, 35, 41, 0.09)',
                      boxShadow: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'none'
                          : 'inset 0 1px 0 rgba(255, 255, 255, 0.85)',
                    }}
                  >
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        color: 'text.secondary',
                      }}
                    >
                      0 publicações
                    </Typography>
                  </Box>
                }
              />

              {/* Palco Editorial Centralizado */}
              <Box
                sx={{
                  position: 'relative',
                  flex: 1,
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
                        ? 'radial-gradient(rgba(132, 142, 156, 0.14) 1px, transparent 1px)'
                        : 'radial-gradient(rgba(30, 35, 41, 0.07) 1px, transparent 1px)',
                    backgroundSize: '20px 20px',
                    maskImage:
                      'radial-gradient(ellipse 68% 68% at 50% 48%, black 22%, transparent 82%)',
                    WebkitMaskImage:
                      'radial-gradient(ellipse 68% 68% at 50% 48%, black 22%, transparent 82%)',
                    pointerEvents: 'none',
                  },
                }}
              >
                {/* Emblema Orbital Triplo de Precisão (Mostrador Carbono & Ouro 24k) */}
                <Box
                  sx={{
                    position: 'relative',
                    zIndex: 1,
                    width: 122,
                    height: 122,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    mb: 2.5,
                    background:
                      'radial-gradient(circle, rgba(240, 185, 11, 0.08) 0%, rgba(240, 185, 11, 0.02) 60%, transparent 100%)',
                    border: '1px solid rgba(240, 185, 11, 0.16)',
                  }}
                >
                  <Box
                    sx={{
                      width: 86,
                      height: 86,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      bgcolor: 'rgba(240, 185, 11, 0.06)',
                      border: '1px dashed rgba(240, 185, 11, 0.44)',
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
                        background:
                          'linear-gradient(145deg, #090C10 0%, #161A22 60%, #242A36 100%)',
                        color: '#FCD535',
                        border: '1px solid rgba(252, 213, 53, 0.42)',
                        boxShadow:
                          '0 0 0 4px rgba(240, 185, 11, 0.12), 0 16px 30px -8px rgba(9, 12, 16, 0.46), 0 4px 16px -4px rgba(240, 185, 11, 0.3), inset 0 1px 0 rgba(252, 213, 53, 0.34)',
                      }}
                    >
                      <Iconify icon="solar:notes-bold-duotone" width={26} />
                    </Box>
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
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(24, 26, 32, 0.65)'
                        : 'rgba(255, 255, 255, 0.45)',
                    border: (theme) =>
                      theme.palette.mode === 'dark'
                        ? '1px solid rgba(255, 255, 255, 0.1)'
                        : '1px solid rgba(240, 185, 11, 0.32)',
                    transition: 'all 180ms ease',
                    '&:hover': {
                      borderColor: '#F0B90B',
                      bgcolor: (theme) =>
                        theme.palette.mode === 'dark' ? 'rgba(240, 185, 11, 0.14)' : 'rgba(254, 246, 216, 0.78)',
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
