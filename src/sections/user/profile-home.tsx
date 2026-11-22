import type { UserPostItem, UserProfileAbout, UserProfileSocials } from './types';

import React, { useMemo, useState } from 'react';

import Card from '@mui/material/Card';
import Grid from '@mui/material/Grid';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';

import { ProfileAbout } from './profile-about';
import { ProfilePostItem } from './profile-post-item';
import { ProfilePostInput } from './profile-post-input';
import { ProfileSocialInfo } from './profile-social-info';
import { useAccountFacade, deriveDefaultUserNumber } from '../account/use-account';

// ----------------------------------------------------------------------

export function ProfileHome() {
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
          <ProfileAbout about={aboutData} />

          <ProfileSocialInfo socials={socialsData} />
        </Stack>
      </Grid>

      {/* Coluna Direita: Caixa de Publicação e Feed */}
      <Grid size={{ xs: 12, md: 8 }}>
        <Stack spacing={3}>
          <ProfilePostInput onPost={handleAddPost} />

          {posts.length === 0 ? (
            <Card
              sx={{
                p: 4,
                borderRadius: 2,
                textAlign: 'center',
                color: 'text.disabled',
              }}
            >
              <Iconify
                icon="solar:notes-bold-duotone"
                width={40}
                sx={{ mb: 1, mx: 'auto', opacity: 0.5 }}
              />
              <Typography variant="subtitle2" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                Nenhuma publicação registrada neste perfil
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 0.5 }}>
                As atualizações e comunicados publicados aparecerão aqui.
              </Typography>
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
