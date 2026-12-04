import React, { useState } from 'react';
import { varAlpha } from 'minimal-shared/utils';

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
            sx={(theme) => ({
              px: 1.15,
              py: 0.35,
              borderRadius: '999px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.6,
              bgcolor: theme.vars.surfaces.glassOverlay,
              border: `1px solid ${theme.vars.borders.subtle}`,
            })}
          >
            <Iconify icon="solar:global-bold-duotone" width={13} sx={{ color: 'var(--palette-primary-main)' }} />
            <Typography
              variant="caption"
              sx={{
                fontSize: '0.68rem',
                fontWeight: 700,
                color: 'var(--palette-text-secondary)',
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
        sx={(theme) => ({
          p: 1.75,
          borderRadius: '10px',
          bgcolor: theme.vars.surfaces.glassOverlay,
          border: `1px solid ${theme.vars.borders.subtle}`,
          color: theme.vars.palette.text.primary,
          fontSize: '0.92rem',
          lineHeight: 1.6,
          mb: 2,
          transition: 'all 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          '&.Mui-focused': {
            bgcolor: theme.vars.surfaces.translucent,
            borderColor: theme.vars.palette.primary.main,
            boxShadow: `0 0 0 3px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.2)}`,
          },
        })}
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
                sx={(theme) => ({
                  width: 24,
                  height: 24,
                  borderRadius: '6px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: varAlpha(theme.vars.palette.success.mainChannel, 0.16),
                  color: theme.vars.palette.success.main,
                })}
              >
                <Iconify icon="solar:gallery-wide-bold-duotone" width={15} />
              </Box>
            }
            sx={(theme) => ({
              fontWeight: 700,
              fontSize: '0.8rem',
              color: theme.vars.palette.text.primary,
              bgcolor: theme.vars.surfaces.glassOverlay,
              border: `1px solid ${theme.vars.borders.subtle}`,
              pl: 0.9,
              pr: 1.5,
              py: 0.6,
              borderRadius: '8px',
              transition: 'all 180ms ease',
              '&:hover': {
                transform: 'translateY(-1px)',
                borderColor: varAlpha(theme.vars.palette.success.mainChannel, 0.45),
                bgcolor: varAlpha(theme.vars.palette.success.mainChannel, 0.12),
              },
            })}
          >
            Imagem/Vídeo
          </Button>

          <Button
            size="small"
            color="inherit"
            startIcon={
              <Box
                component="span"
                sx={(theme) => ({
                  width: 24,
                  height: 24,
                  borderRadius: '6px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: varAlpha(theme.vars.palette.error.mainChannel, 0.16),
                  color: theme.vars.palette.error.main,
                })}
              >
                <Iconify icon="solar:videocamera-record-bold-duotone" width={15} />
              </Box>
            }
            sx={(theme) => ({
              fontWeight: 700,
              fontSize: '0.8rem',
              color: theme.vars.palette.text.primary,
              bgcolor: theme.vars.surfaces.glassOverlay,
              border: `1px solid ${theme.vars.borders.subtle}`,
              pl: 0.9,
              pr: 1.5,
              py: 0.6,
              borderRadius: '8px',
              transition: 'all 180ms ease',
              '&:hover': {
                transform: 'translateY(-1px)',
                borderColor: varAlpha(theme.vars.palette.error.mainChannel, 0.45),
                bgcolor: varAlpha(theme.vars.palette.error.mainChannel, 0.12),
              },
            })}
          >
            Transmissão
          </Button>
        </Stack>

        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
          {content.length > 0 && (
            <Typography
              variant="caption"
              sx={{ color: 'var(--palette-text-secondary)', fontFamily: 'var(--font-monospace)', fontWeight: 700 }}
            >
              {content.length}
            </Typography>
          )}

          {/* CTA Lingote de Ouro 24k Binance */}
          <Button
            size="small"
            variant="contained"
            onClick={handlePost}
            endIcon={<Iconify icon="solar:plain-bold-duotone" width={16} />}
            sx={(theme) => ({
              background: theme.vars.gradients.primary,
              color: theme.vars.palette.primary.contrastText,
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
                background: theme.vars.gradients.primaryHover,
                transform: 'translateY(-1px)',
                boxShadow:
                  '0 12px 24px -6px rgba(240, 185, 11, 0.64), inset 0 1px 0 rgba(255, 255, 255, 0.85), inset 0 -1px 0 rgba(161, 98, 7, 0.22)',
              },
              '&:active': {
                transform: 'translateY(0px)',
              },
            })}
          >
            Publicar
          </Button>
        </Stack>
      </Stack>
      </Box>
    </Card>
  );
}
