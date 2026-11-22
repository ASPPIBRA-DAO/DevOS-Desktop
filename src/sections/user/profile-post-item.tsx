import type { UserPostItem } from './types';

import React, { useState } from 'react';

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
              bgcolor: '#181A20',
              color: '#FCD535',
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
                color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
              }}
            >
              {post.author.name}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
                fontWeight: 600,
              }}
            >
              {post.createdAt}
            </Typography>
          </Box>
        </Stack>

        <IconButton
          size="small"
          sx={{
            border: (theme) =>
              theme.palette.mode === 'dark'
                ? '1px solid rgba(255, 255, 255, 0.1)'
                : '1px solid rgba(30, 35, 41, 0.09)',
            bgcolor: (theme) =>
              theme.palette.mode === 'dark'
                ? 'rgba(255, 255, 255, 0.05)'
                : 'rgba(255, 255, 255, 0.45)',
            borderRadius: '10px',
          }}
        >
          <Iconify icon="solar:menu-dots-bold-duotone" />
        </IconButton>
      </Stack>

      {/* Mensagem */}
      <Typography
        variant="body2"
        sx={{
          color: 'text.primary',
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
          sx={{
            borderRadius: '12px',
            overflow: 'hidden',
            mb: 2,
            border: (theme) =>
              theme.palette.mode === 'dark'
                ? '1px solid rgba(255, 255, 255, 0.09)'
                : '1px solid rgba(30, 35, 41, 0.08)',
          }}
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
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.75,
            px: 1.25,
            py: 0.5,
            borderRadius: '999px',
            cursor: 'pointer',
            bgcolor: hasLiked
              ? (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(246, 70, 93, 0.16)'
                    : 'rgba(254, 236, 239, 0.8)'
              : (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(255, 255, 255, 0.05)'
                    : 'rgba(255, 255, 255, 0.45)',
            border: hasLiked
              ? '1px solid rgba(246, 70, 93, 0.4)'
              : (theme) =>
                  theme.palette.mode === 'dark'
                    ? '1px solid rgba(255, 255, 255, 0.1)'
                    : '1px solid rgba(30, 35, 41, 0.09)',
            transition: 'all 180ms ease',
            '&:hover': {
              borderColor: 'rgba(246, 70, 93, 0.45)',
            },
          }}
        >
          <Iconify icon="solar:heart-bold-duotone" width={18} sx={{ color: '#F6465D' }} />
          <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.primary' }}>
            {likes}
          </Typography>
        </Box>

        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
          <IconButton
            size="small"
            sx={{
              borderRadius: '10px',
              bgcolor: (theme) =>
                theme.palette.mode === 'dark'
                  ? 'rgba(255, 255, 255, 0.05)'
                  : 'rgba(255, 255, 255, 0.45)',
              border: (theme) =>
                theme.palette.mode === 'dark'
                  ? '1px solid rgba(255, 255, 255, 0.1)'
                  : '1px solid rgba(30, 35, 41, 0.09)',
            }}
          >
            <Iconify icon="solar:chat-round-dots-bold-duotone" width={17} sx={{ color: 'text.secondary' }} />
          </IconButton>
          <IconButton
            size="small"
            sx={{
              borderRadius: '10px',
              bgcolor: (theme) =>
                theme.palette.mode === 'dark'
                  ? 'rgba(255, 255, 255, 0.05)'
                  : 'rgba(255, 255, 255, 0.45)',
              border: (theme) =>
                theme.palette.mode === 'dark'
                  ? '1px solid rgba(255, 255, 255, 0.1)'
                  : '1px solid rgba(30, 35, 41, 0.09)',
            }}
          >
            <Iconify icon="solar:share-bold-duotone" width={17} sx={{ color: 'text.secondary' }} />
          </IconButton>
        </Stack>
      </Stack>

      {/* Lista de Comentários */}
      {comments.length > 0 && (
        <Stack
          spacing={1.5}
          sx={{
            mt: 1.5,
            pt: 1.75,
            borderTop: (theme) =>
              theme.palette.mode === 'dark'
                ? '1px solid rgba(255, 255, 255, 0.07)'
                : '1px solid rgba(30, 35, 41, 0.07)',
          }}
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
                  bgcolor: '#181A20',
                  color: '#FCD535',
                }}
              />

              <Box
                sx={{
                  flexGrow: 1,
                  p: 1.5,
                  borderRadius: '11px',
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(11, 14, 17, 0.42)'
                      : 'rgba(255, 255, 255, 0.4)',
                  border: (theme) =>
                    theme.palette.mode === 'dark'
                      ? '1px solid rgba(255, 255, 255, 0.08)'
                      : '1px solid rgba(30, 35, 41, 0.08)',
                }}
              >
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, fontSize: '0.8rem' }}>
                    {comment.author.name}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.disabled', fontSize: '0.7rem' }}>
                    {comment.createdAt}
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.82rem', lineHeight: 1.5 }}>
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
            bgcolor: '#181A20',
            color: '#FCD535',
          }}
        />

        <Box
          sx={{
            flexGrow: 1,
            display: 'flex',
            alignItems: 'center',
            borderRadius: '11px',
            bgcolor: (theme) =>
              theme.palette.mode === 'dark'
                ? 'rgba(11, 14, 17, 0.48)'
                : 'rgba(255, 255, 255, 0.42)',
            border: (theme) =>
              theme.palette.mode === 'dark'
                ? '1px solid rgba(255, 255, 255, 0.09)'
                : '1px solid rgba(30, 35, 41, 0.1)',
            px: 1.5,
            py: 0.5,
            transition: 'all 180ms ease',
            '&:focus-within': {
              bgcolor: (theme) =>
                theme.palette.mode === 'dark'
                  ? 'rgba(11, 14, 17, 0.78)'
                  : 'rgba(255, 255, 255, 0.78)',
              borderColor: '#F0B90B',
              boxShadow: '0 0 0 3px rgba(240, 185, 11, 0.18)',
            },
          }}
        >
          <InputBase
            fullWidth
            placeholder="Escreva um comentário..."
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={handleAddComment}
            sx={{ fontSize: '0.85rem' }}
          />

          <IconButton size="small" sx={{ color: '#707A8A' }}>
            <Iconify icon="solar:gallery-add-bold-duotone" width={18} />
          </IconButton>
          <IconButton size="small" sx={{ color: '#707A8A' }}>
            <Iconify icon="solar:smile-circle-bold-duotone" width={18} />
          </IconButton>
        </Box>
      </Stack>
    </Card>
  );
}
