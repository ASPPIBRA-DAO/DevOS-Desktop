import type { UserPostItem } from './types';

import React, { useState } from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Avatar from '@mui/material/Avatar';
import InputBase from '@mui/material/InputBase';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { Image } from 'src/shared/components/image';
import { Iconify } from 'src/shared/components/iconify';

// ----------------------------------------------------------------------

type Props = {
  post: UserPostItem;
  currentUserName?: string;
  currentUserAvatar?: string;
};

export function ProfilePostItem({
  post,
  currentUserName = 'Usuário',
  currentUserAvatar,
}: Props) {
  const [likes, setLikes] = useState(post.likes);
  const [hasLiked, setHasLiked] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [comments, setComments] = useState(post.comments);

  const handleLike = () => {
    setLikes((prev) => (hasLiked ? prev - 1 : prev + 1));
    setHasLiked(!hasLiked);
  };

  const handleAddComment = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && commentText.trim()) {
      e.preventDefault();
      setComments([
        ...comments,
        {
          id: `c-${Date.now()}`,
          author: { name: currentUserName, avatarUrl: currentUserAvatar },
          createdAt: 'Agora',
          message: commentText.trim(),
        },
      ]);
      setCommentText('');
    }
  };

  return (
    <Card sx={{ p: 3, borderRadius: 2 }}>
      {/* Cabeçalho do Post */}
      <Stack direction="row" sx={{ mb: 2, alignItems: 'center', justifyContent: 'space-between' }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Avatar
            src={post.author.avatarUrl || '/default-avatar.png'}
            alt={post.author.name}
            sx={{
              bgcolor: 'var(--palette-grey-800)',
              color: 'var(--palette-primary-light)',
              fontWeight: 700,
              width: 42,
              height: 42,
              border: '2px solid rgba(240, 185, 11, 0.45)',
              boxShadow: '0 4px 12px -4px rgba(11, 14, 17, 0.28)',
            }}
          />

          <Box>
            <Typography
              variant="subtitle2"
              sx={{
                fontWeight: 800,
                letterSpacing: '-0.01em',
                color: 'var(--palette-text-primary)',
              }}
            >
              {post.author.name}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                color: 'var(--palette-text-secondary)',
                fontWeight: 600,
              }}
            >
              {post.createdAt}
            </Typography>
          </Box>
        </Stack>

        <IconButton
          size="small"
          sx={(theme) => ({
            border: `1px solid ${theme.vars.borders.subtle}`,
            bgcolor: theme.vars.surfaces.glassOverlay,
            borderRadius: '10px',
          })}
        >
          <Iconify icon="solar:menu-dots-bold-duotone" />
        </IconButton>
      </Stack>

      {/* Mensagem */}
      <Typography
        variant="body2"
        sx={{
          color: 'var(--palette-text-primary)',
          mb: 2,
          lineHeight: 1.68,
          fontSize: '0.92rem',
        }}
      >
        {post.message}
      </Typography>

      {/* Mídia da Postagem */}
      {post.media && (
        <Box
          sx={(theme) => ({
            borderRadius: '12px',
            overflow: 'hidden',
            mb: 2,
            border: `1px solid ${theme.vars.borders.subtle}`,
          })}
        >
          <Image
            alt="Post media"
            src={post.media}
            ratio="16/9"
            sx={{ width: 1, borderRadius: '12px' }}
          />
        </Box>
      )}

      {/* Barra de Reações (Vidro sobre Vidro) */}
      <Stack
        direction="row"
        sx={{
          py: 1,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Box
          onClick={handleLike}
          sx={(theme) => ({
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.75,
            px: 1.25,
            py: 0.5,
            borderRadius: '999px',
            cursor: 'pointer',
            bgcolor: hasLiked
              ? varAlpha(theme.vars.palette.error.mainChannel, 0.16)
              : theme.vars.surfaces.glassOverlay,
            border: `1px solid ${
              hasLiked
                ? varAlpha(theme.vars.palette.error.mainChannel, 0.4)
                : theme.vars.borders.subtle
            }`,
            transition: 'all 180ms ease',
            '&:hover': {
              borderColor: varAlpha(theme.vars.palette.error.mainChannel, 0.45),
            },
          })}
        >
          <Iconify icon="solar:heart-bold-duotone" width={18} sx={{ color: 'var(--palette-error-main)' }} />
          <Typography variant="caption" sx={{ fontWeight: 800, color: 'var(--palette-text-primary)' }}>
            {likes}
          </Typography>
        </Box>

        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
          <IconButton
            size="small"
            sx={(theme) => ({
              borderRadius: '10px',
              bgcolor: theme.vars.surfaces.glassOverlay,
              border: `1px solid ${theme.vars.borders.subtle}`,
            })}
          >
            <Iconify icon="solar:chat-round-dots-bold-duotone" width={17} sx={{ color: 'var(--palette-text-secondary)' }} />
          </IconButton>
          <IconButton
            size="small"
            sx={(theme) => ({
              borderRadius: '10px',
              bgcolor: theme.vars.surfaces.glassOverlay,
              border: `1px solid ${theme.vars.borders.subtle}`,
            })}
          >
            <Iconify icon="solar:share-bold-duotone" width={17} sx={{ color: 'var(--palette-text-secondary)' }} />
          </IconButton>
        </Stack>
      </Stack>

      {/* Lista de Comentários */}
      {comments.length > 0 && (
        <Stack
          spacing={1.5}
          sx={(theme) => ({
            mt: 1.5,
            pt: 1.75,
            borderTop: `1px solid ${theme.vars.borders.subtle}`,
          })}
        >
          {comments.map((comment) => (
            <Stack key={comment.id} direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
              <Avatar
                src={comment.author.avatarUrl || '/default-avatar.png'}
                alt={comment.author.name}
                sx={{
                  width: 32,
                  height: 32,
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  bgcolor: 'var(--palette-grey-800)',
                  color: 'var(--palette-primary-light)',
                }}
              />

              <Box
                sx={(theme) => ({
                  flexGrow: 1,
                  p: 1.5,
                  borderRadius: '11px',
                  bgcolor: theme.vars.surfaces.glassOverlay,
                  border: `1px solid ${theme.vars.borders.subtle}`,
                })}
              >
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, fontSize: '0.8rem' }}>
                    {comment.author.name}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--palette-text-secondary)', fontSize: '0.7rem' }}>
                    {comment.createdAt}
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ color: 'var(--palette-text-secondary)', fontSize: '0.82rem', lineHeight: 1.5 }}>
                  {comment.message}
                </Typography>
              </Box>
            </Stack>
          ))}
        </Stack>
      )}

      {/* Input de Novo Comentário */}
      <Stack direction="row" spacing={1.5} sx={{ mt: 2, alignItems: 'center' }}>
        <Avatar
          src={currentUserAvatar || '/default-avatar.png'}
          alt={currentUserName}
          sx={{
            width: 34,
            height: 34,
            fontSize: '0.75rem',
            fontWeight: 700,
            bgcolor: 'var(--palette-grey-800)',
            color: 'var(--palette-primary-light)',
          }}
        />

        <Box
          sx={(theme) => ({
            flexGrow: 1,
            display: 'flex',
            alignItems: 'center',
            borderRadius: '11px',
            bgcolor: theme.vars.surfaces.glassOverlay,
            border: `1px solid ${theme.vars.borders.subtle}`,
            px: 1.5,
            py: 0.5,
            transition: 'all 180ms ease',
            '&:focus-within': {
              bgcolor: theme.vars.surfaces.translucent,
              borderColor: theme.vars.palette.primary.main,
              boxShadow: `0 0 0 3px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.18)}`,
            },
          })}
        >
          <InputBase
            fullWidth
            placeholder="Escreva um comentário..."
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={handleAddComment}
            sx={{ fontSize: '0.85rem' }}
          />

          <IconButton size="small" sx={{ color: 'var(--palette-text-secondary)' }}>
            <Iconify icon="solar:gallery-add-bold-duotone" width={18} />
          </IconButton>
          <IconButton size="small" sx={{ color: 'var(--palette-text-secondary)' }}>
            <Iconify icon="solar:smile-circle-bold-duotone" width={18} />
          </IconButton>
        </Box>
      </Stack>
    </Card>
  );
}
