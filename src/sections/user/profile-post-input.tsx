import React, { useState } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import InputBase from '@mui/material/InputBase';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';
import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

// ----------------------------------------------------------------------

type Props = {
  onPost?: (content: string) => void;
  inputRef?: React.Ref<HTMLInputElement | HTMLTextAreaElement>;
};

export function ProfilePostInput({ onPost, inputRef }: Props) {
  const [content, setContent] = useState('');

  const handlePost = () => {
    if (content.trim()) {
      onPost?.(content);
      setContent('');
    }
  };

  return (
    <Card sx={{ borderRadius: 2, overflow: 'hidden' }}>
      <SurfaceCardHeader
        icon="solar:pen-new-round-bold-duotone"
        title="Comunicado na Rede"
        subtitle="Atualizações da Rede"
        action={
          <Box
            sx={{
              px: 1.15,
              py: 0.35,
              borderRadius: '999px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.6,
              bgcolor: (theme) =>
                theme.palette.mode === 'dark'
                  ? 'rgba(255, 255, 255, 0.06)'
                  : 'rgba(255, 255, 255, 0.5)',
              border: (theme) =>
                theme.palette.mode === 'dark'
                  ? '1px solid rgba(255, 255, 255, 0.1)'
                  : '1px solid rgba(30, 35, 41, 0.09)',
              boxShadow: (theme) =>
                theme.palette.mode === 'dark' ? 'none' : 'inset 0 1px 0 rgba(255, 255, 255, 0.85)',
            }}
          >
            <Iconify icon="solar:global-bold-duotone" width={13} sx={{ color: '#F0B90B' }} />
            <Typography
              variant="caption"
              sx={{
                fontSize: '0.68rem',
                fontWeight: 700,
                color: (theme) => (theme.palette.mode === 'dark' ? '#B7BDC6' : '#474D57'),
              }}
            >
              Público • DAO
            </Typography>
          </Box>
        }
      />

      <Box sx={{ px: 3, py: 2.5 }}>
      {/* Superfície de Escrita em Vidro Líquido com Anel Óptico Ouro Binance */}
      <InputBase
        inputRef={inputRef}
        multiline
        fullWidth
        rows={3}
        placeholder="Compartilhe uma atualização ou comunicado com a rede..."
        value={content}
        onChange={(e) => setContent(e.target.value)}
        sx={{
          p: 1.75,
          borderRadius: '10px',
          bgcolor: (theme) =>
            theme.palette.mode === 'dark'
              ? 'rgba(11, 14, 17, 0.48)'
              : 'rgba(255, 255, 255, 0.4)',
          border: (theme) =>
            theme.palette.mode === 'dark'
              ? '1px solid rgba(255, 255, 255, 0.09)'
              : '1px solid rgba(30, 35, 41, 0.1)',
          boxShadow: (theme) =>
            theme.palette.mode === 'dark'
              ? 'inset 0 2px 6px rgba(0, 0, 0, 0.25)'
              : 'inset 0 1px 3px rgba(30, 35, 41, 0.04)',
          color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
          fontSize: '0.92rem',
          lineHeight: 1.6,
          mb: 2,
          transition: 'all 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          '&.Mui-focused': {
            bgcolor: (theme) =>
              theme.palette.mode === 'dark'
                ? 'rgba(11, 14, 17, 0.78)'
                : 'rgba(255, 255, 255, 0.72)',
            borderColor: '#F0B90B',
            boxShadow: '0 0 0 3px rgba(240, 185, 11, 0.2)',
          },
        }}
      />

      {/* Barra de Ferramentas Tátil */}
      <Stack
        direction="row"
        sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.25 }}
      >
        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            color="inherit"
            startIcon={
              <Box
                component="span"
                sx={{
                  width: 24,
                  height: 24,
                  borderRadius: '6px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark' ? 'rgba(14, 203, 129, 0.16)' : '#E6FBF3',
                  color: '#0ECB81',
                }}
              >
                <Iconify icon="solar:gallery-wide-bold-duotone" width={15} />
              </Box>
            }
            sx={{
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
                  : '1px solid rgba(30, 35, 41, 0.1)',
              pl: 0.9,
              pr: 1.5,
              py: 0.6,
              borderRadius: '8px',
              transition: 'all 180ms ease',
              '&:hover': {
                transform: 'translateY(-1px)',
                borderColor: 'rgba(14, 203, 129, 0.45)',
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(14, 203, 129, 0.12)'
                    : 'rgba(230, 251, 243, 0.7)',
              },
            }}
          >
            Imagem/Vídeo
          </Button>

          <Button
            size="small"
            color="inherit"
            startIcon={
              <Box
                component="span"
                sx={{
                  width: 24,
                  height: 24,
                  borderRadius: '6px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark' ? 'rgba(246, 70, 93, 0.16)' : '#FEECEF',
                  color: '#F6465D',
                }}
              >
                <Iconify icon="solar:videocamera-record-bold-duotone" width={15} />
              </Box>
            }
            sx={{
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
                  : '1px solid rgba(30, 35, 41, 0.1)',
              pl: 0.9,
              pr: 1.5,
              py: 0.6,
              borderRadius: '8px',
              transition: 'all 180ms ease',
              '&:hover': {
                transform: 'translateY(-1px)',
                borderColor: 'rgba(246, 70, 93, 0.45)',
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(246, 70, 93, 0.12)'
                    : 'rgba(254, 236, 239, 0.72)',
              },
            }}
          >
            Transmissão
          </Button>
        </Stack>

        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
          {content.length > 0 && (
            <Typography
              variant="caption"
              sx={{ color: '#707A8A', fontFamily: 'monospace', fontWeight: 700 }}
            >
              {content.length}
            </Typography>
          )}

          {/* CTA Lingote de Ouro 24k Binance (#FFE066 → #FCD535 → #E8AF06) */}
          <Button
            size="small"
            variant="contained"
            onClick={handlePost}
            endIcon={<Iconify icon="solar:plain-bold-duotone" width={16} />}
            sx={{
              background: 'linear-gradient(180deg, #FFE066 0%, #FCD535 46%, #E8AF06 100%)',
              color: '#1E2329',
              fontWeight: 800,
              fontSize: '0.82rem',
              letterSpacing: '0.01em',
              px: 2.5,
              py: 0.85,
              borderRadius: '8px',
              border: '1px solid rgba(180, 134, 11, 0.45)',
              boxShadow:
                '0 8px 18px -6px rgba(240, 185, 11, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.72), inset 0 -1px 0 rgba(161, 98, 7, 0.25)',
              transition: 'all 200ms cubic-bezier(0.22, 1, 0.36, 1)',
              '&:hover': {
                background: 'linear-gradient(180deg, #FFE98A 0%, #FDE047 48%, #F0B90B 100%)',
                transform: 'translateY(-1px)',
                boxShadow:
                  '0 12px 24px -6px rgba(240, 185, 11, 0.64), inset 0 1px 0 rgba(255, 255, 255, 0.85), inset 0 -1px 0 rgba(161, 98, 7, 0.22)',
              },
              '&:active': {
                transform: 'translateY(0px)',
              },
            }}
          >
            Publicar
          </Button>
        </Stack>
      </Stack>
      </Box>
    </Card>
  );
}
