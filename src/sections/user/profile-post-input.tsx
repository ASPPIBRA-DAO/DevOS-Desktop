import React, { useState } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import InputBase from '@mui/material/InputBase';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';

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
    <Card sx={{ p: 3, borderRadius: 2 }}>
      {/* Cabeçalho Editorial Alinhado — Carbono & Ouro Binance */}
      <Stack
        direction="row"
        sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}
      >
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
          <Box
            sx={{
              width: 34,
              height: 34,
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              background: 'linear-gradient(135deg, #181A20 0%, #2B3139 100%)',
              color: '#FCD535',
              border: '1px solid rgba(240, 185, 11, 0.32)',
              boxShadow:
                '0 6px 14px -6px rgba(11, 14, 17, 0.38), inset 0 1px 0 rgba(252, 213, 53, 0.18)',
            }}
          >
            <Iconify icon="solar:pen-new-round-bold-duotone" width={18} />
          </Box>

          <Box>
            <Typography
              variant="subtitle2"
              sx={{
                fontWeight: 800,
                letterSpacing: '-0.015em',
                lineHeight: 1.2,
                color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
              }}
            >
              Comunicado na Rede
            </Typography>
            <Typography
              variant="caption"
              sx={{
                color: (theme) => (theme.palette.mode === 'dark' ? '#848E9C' : '#707A8A'),
                fontSize: '0.68rem',
                fontWeight: 600,
                display: 'block',
              }}
            >
              Publique atualizações para os membros
            </Typography>
          </Box>
        </Stack>

        <Box
          sx={{
            px: 1.15,
            py: 0.35,
            borderRadius: '999px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.6,
            bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#2B3139' : '#F5F5F5'),
            border: (theme) =>
              theme.palette.mode === 'dark' ? '1px solid #363C45' : '1px solid #EAECEF',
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
      </Stack>

      <Divider
        sx={{
          mb: 2,
          borderColor: (theme) => (theme.palette.mode === 'dark' ? '#2B3139' : '#F0F2F5'),
        }}
      />

      {/* Superfície de Escrita com Anel Óptico Ouro Binance */}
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
          bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#181A20' : '#FAFAFA'),
          border: (theme) =>
            theme.palette.mode === 'dark' ? '1px solid #2B3139' : '1px solid #EAECEF',
          color: (theme) => (theme.palette.mode === 'dark' ? '#EAECEF' : '#1E2329'),
          fontSize: '0.92rem',
          lineHeight: 1.6,
          mb: 2,
          transition: 'all 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          '&.Mui-focused': {
            bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#0B0E11' : '#FFFFFF'),
            borderColor: '#F0B90B',
            boxShadow: '0 0 0 3px rgba(240, 185, 11, 0.16)',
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
              bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#181A20' : '#FFFFFF'),
              border: (theme) =>
                theme.palette.mode === 'dark' ? '1px solid #2B3139' : '1px solid #EAECEF',
              pl: 0.9,
              pr: 1.5,
              py: 0.6,
              borderRadius: '8px',
              transition: 'all 180ms ease',
              '&:hover': {
                transform: 'translateY(-1px)',
                borderColor: 'rgba(14, 203, 129, 0.45)',
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(14, 203, 129, 0.12)' : '#F2FDF8',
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
              bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#181A20' : '#FFFFFF'),
              border: (theme) =>
                theme.palette.mode === 'dark' ? '1px solid #2B3139' : '1px solid #EAECEF',
              pl: 0.9,
              pr: 1.5,
              py: 0.6,
              borderRadius: '8px',
              transition: 'all 180ms ease',
              '&:hover': {
                transform: 'translateY(-1px)',
                borderColor: 'rgba(246, 70, 93, 0.45)',
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(246, 70, 93, 0.12)' : '#FFF5F6',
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

          {/* CTA Assinatura Binance Gold (#FCD535 com texto Carbono #1E2329) */}
          <Button
            size="small"
            variant="contained"
            onClick={handlePost}
            endIcon={<Iconify icon="solar:plain-bold-duotone" width={16} />}
            sx={{
              background: 'linear-gradient(135deg, #FCD535 0%, #F0B90B 100%)',
              color: '#1E2329',
              fontWeight: 800,
              fontSize: '0.82rem',
              letterSpacing: '0.01em',
              px: 2.5,
              py: 0.85,
              borderRadius: '8px',
              border: '1px solid rgba(240, 185, 11, 0.5)',
              boxShadow:
                '0 6px 16px -6px rgba(240, 185, 11, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.48)',
              transition: 'all 200ms cubic-bezier(0.22, 1, 0.36, 1)',
              '&:hover': {
                background: 'linear-gradient(135deg, #FFE066 0%, #FCD535 100%)',
                transform: 'translateY(-1px)',
                boxShadow:
                  '0 10px 22px -6px rgba(240, 185, 11, 0.64), inset 0 1px 0 rgba(255, 255, 255, 0.6)',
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
    </Card>
  );
}
