import type { VolumeInfo } from 'src/platform/tauri/storage/contracts/storage-contracts';

import React from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';

export interface StorageVolumesPanelProps {
  volumes: VolumeInfo[];
  loading?: boolean;
  onRescan?: () => void;
  onRelocate?: (sourceVolumeId: string) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Painel de Volumes de Armazenamento (exclusivo do **DevOS Node** — Fase 5).
 *
 * Exibe o volume interno (catálogo SQLCipher + blobs) e volumes externos (exclusivamente blobs),
 * destacando de forma honesta estados `ONLINE` / `OFFLINE_VOLUME` e limites FAT32 (`4 GB`).
 */
export function StorageVolumesPanel({
  volumes,
  loading = false,
  onRescan,
  onRelocate,
}: StorageVolumesPanelProps) {
  return (
    <Card sx={{ p: 2.5, mb: 3 }}>
      <Stack
        direction="row"
        sx={{
          alignItems: 'center',
          justifyContent: 'space-between',
          mb: 1.75,
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Iconify icon="solar:ssd-round-bold-duotone" width={20} />
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            Volumes de Armazenamento
          </Typography>
          <Chip size="small" variant="outlined" label={`${volumes.length}`} />
        </Stack>

        <Button
          size="small"
          variant="outlined"
          disabled={loading}
          startIcon={<Iconify icon="solar:refresh-bold-duotone" width={16} />}
          onClick={onRescan}
        >
          Reescanear volumes
        </Button>
      </Stack>

      {volumes.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Nenhum volume carregado no momento. Desbloqueie o cofre ou clique em &quot;Reescanear
          volumes&quot;.
        </Typography>
      ) : (
        <Stack spacing={1.25}>
          {volumes.map((vol) => {
            const isOnline = vol.state === 'ONLINE';
            const isFat32Limited =
              typeof vol.maxFileBytes === 'number' && vol.maxFileBytes <= 4_294_967_295;

            return (
              <Box
                key={vol.id}
                sx={{
                  p: 1.5,
                  borderRadius: 1.5,
                  border: '1px solid',
                  borderColor: isOnline ? 'divider' : 'warning.main',
                  display: 'flex',
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  justifyContent: 'space-between',
                  flexDirection: { xs: 'column', sm: 'row' },
                  gap: 1.25,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      {vol.label}
                    </Typography>
                    <Chip
                      size="small"
                      color={isOnline ? 'success' : 'warning'}
                      label={isOnline ? 'Online' : 'Volume Offline'}
                    />
                    <Chip
                      size="small"
                      variant="outlined"
                      label={vol.isInternal ? 'Interno (Catálogo + Blobs)' : 'Externo (Apenas Blobs)'}
                    />
                    {isFat32Limited && (
                      <Chip size="small" color="warning" variant="outlined" label="Limite FAT32 (4 GB)" />
                    )}
                  </Stack>

                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5 }}>
                    {`FS: ${vol.fsType} · ${vol.blobCount} ${vol.blobCount === 1 ? 'blob' : 'blobs'} · ${formatBytes(vol.usedBytes)}`}
                  </Typography>
                </Box>

                {isOnline && onRelocate && (
                  <Button
                    size="small"
                    variant="text"
                    startIcon={<Iconify icon="solar:transfer-horizontal-bold-duotone" width={16} />}
                    onClick={() => onRelocate(vol.id)}
                  >
                    Realocar blobs...
                  </Button>
                )}
              </Box>
            );
          })}
        </Stack>
      )}
    </Card>
  );
}
