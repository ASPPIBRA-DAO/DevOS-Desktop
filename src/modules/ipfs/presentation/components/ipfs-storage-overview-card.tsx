import type { ManagedPinRecord } from '../../../../platform/tauri';
import type { StorageOverview } from '../../../../platform/tauri/storage/storage-bridge';

import React, { useId, useMemo } from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------
// Tipos públicos do card de visão geral de armazenamento
// ----------------------------------------------------------------------

export interface StorageCategorySummary {
  id: 'images' | 'media' | 'documents' | 'other';
  label: string;
  filesCount: number;
  sizeBytes: number;
  color: string;
  icon: string;
}

export interface IpfsStorageOverviewCardProps {
  /** Lista real de conteúdos gerenciados no IPFS (zero dados simulados) */
  files?: ManagedPinRecord[];
  /** Agregados reais do catálogo SQLCipher (DevOS Node — Fase 1B) */
  overview?: StorageOverview | null;
  /** Espaço total da cota real em bytes (0 quando não reportado pelo daemon) */
  totalQuotaBytes?: number;
}

// ----------------------------------------------------------------------
// Utilitários
// ----------------------------------------------------------------------

const GB = 1024 * 1024 * 1024;

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes >= GB) return `${(bytes / GB).toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function classifyFileName(name: string): StorageCategorySummary['id'] {
  const lower = name.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/.test(lower)) return 'images';
  if (/\.(mp4|mov|mkv|webm|mp3|wav|ogg|flac)$/.test(lower)) return 'media';
  if (/\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|json)$/.test(lower)) return 'documents';
  return 'other';
}

const CATEGORY_TEMPLATES: Omit<StorageCategorySummary, 'filesCount' | 'sizeBytes'>[] = [
  {
    id: 'images',
    label: 'Imagens',
    color: 'var(--palette-success-main)',
    icon: 'solar:gallery-bold',
  },
  {
    id: 'media',
    label: 'Mídia',
    color: 'var(--palette-error-main)',
    icon: 'solar:play-circle-bold',
  },
  {
    id: 'documents',
    label: 'Documentos',
    color: 'var(--palette-primary-main)',
    icon: 'solar:document-text-bold',
  },
  {
    id: 'other',
    label: 'Outros',
    color: 'var(--palette-grey-500)',
    icon: 'solar:file-bold',
  },
];

// ----------------------------------------------------------------------
// Componente Principal (Gauge semicircular + Lista real de categorias)
// ----------------------------------------------------------------------

export function IpfsStorageOverviewCard({
  files = [],
  overview = null,
  totalQuotaBytes = 0,
}: IpfsStorageOverviewCardProps) {
  const theme = useTheme();
  const uid = useId().replace(/:/g, '');

  const { categories, percent, subtitleText } = useMemo(() => {
    const grouped: Record<StorageCategorySummary['id'], { count: number; bytes: number }> = {
      images: { count: 0, bytes: 0 },
      media: { count: 0, bytes: 0 },
      documents: { count: 0, bytes: 0 },
      other: { count: 0, bytes: 0 },
    };

    if (overview) {
      for (const stat of overview.categories) {
        if (stat.category === 'photos') {
          grouped.images.count += stat.filesCount;
          grouped.images.bytes += stat.totalBytes;
        } else if (stat.category === 'videos' || stat.category === 'audio') {
          grouped.media.count += stat.filesCount;
          grouped.media.bytes += stat.totalBytes;
        } else if (stat.category === 'documents') {
          grouped.documents.count += stat.filesCount;
          grouped.documents.bytes += stat.totalBytes;
        } else {
          grouped.other.count += stat.filesCount;
          grouped.other.bytes += stat.totalBytes;
        }
      }
    } else {
      for (const file of files) {
        const cat = classifyFileName(file.name);
        grouped[cat].count += 1;
        grouped[cat].bytes += file.size_bytes || 0;
      }
    }

    const mapped: StorageCategorySummary[] = CATEGORY_TEMPLATES.map((base) => ({
      ...base,
      filesCount: grouped[base.id].count,
      sizeBytes: grouped[base.id].bytes,
    }));

    const used = overview ? overview.totalManagedBytes : mapped.reduce((acc, c) => acc + c.sizeBytes, 0);
    const pct = totalQuotaBytes > 0 ? Math.min(100, Math.round((used / totalQuotaBytes) * 100)) : 0;
    const sub =
      totalQuotaBytes > 0
        ? `Usado ${formatSize(used)} / ${formatSize(totalQuotaBytes)}`
        : overview
          ? `${formatSize(used)} catalogados (${overview.totalFiles} ${overview.totalFiles === 1 ? 'arquivo' : 'arquivos'})`
          : `${formatSize(used)} publicados (${files.length} pins)`;

    return {
      categories: mapped,
      percent: pct,
      subtitleText: sub,
    };
  }, [files, overview, totalQuotaBytes]);

  const radius = 84;
  const strokeWidth = 18;
  const cx = 112;
  const cy = 108;
  const semiCircumference = Math.PI * radius;
  const dashOffset = semiCircumference * (1 - percent / 100);
  const arcPath = `M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`;

  const gradId = `ipfs-storage-gauge-${uid}`;
  const trackStroke = theme.vars
    ? varAlpha(theme.vars.palette.grey['500Channel'], 0.18)
    : theme.palette.divider;

  return (
    <Box
      className={getNativeLiquidGlassClassName({
        variant: 'crystal',
        relief: 'elevated',
        polished: true,
      })}
      style={getNativeLiquidGlassStyle({
        variant: 'crystal',
        relief: 'elevated',
        polished: true,
        borderRadius: 20,
        borderWidth: 1.5,
        rimGap: 3,
      })}
      sx={{
        p: 3,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      {/* Arco semicircular de uso */}
      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          pt: 0.5,
          pb: 2,
        }}
      >
        <Box
          component="svg"
          viewBox="0 0 224 126"
          role="img"
          aria-label={`Uso de armazenamento: ${percent}%`}
          sx={{ width: 224, maxWidth: '100%', height: 'auto', overflow: 'visible' }}
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--palette-secondary-light)" />
              <stop offset="100%" stopColor="var(--palette-secondary-dark)" />
            </linearGradient>
          </defs>

          <path
            d={arcPath}
            fill="none"
            stroke={trackStroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />

          <path
            d={arcPath}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={semiCircumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 450ms ease' }}
          />
        </Box>

        <Box sx={{ mt: -5.25, textAlign: 'center' }}>
          <Typography
            variant="h4"
            sx={{
              fontWeight: 800,
              color: 'text.primary',
              lineHeight: 1.15,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {percent}%
          </Typography>
          <Typography
            variant="caption"
            sx={{
              display: 'block',
              mt: 0.5,
              color: 'text.secondary',
              fontSize: '0.78rem',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {subtitleText}
          </Typography>
          {overview && (
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                mt: 0.5,
                color: 'text.disabled',
                fontSize: '0.72rem',
              }}
            >
              {`${overview.importedUnencryptedCount} sem criptografia · ${overview.protectedLocalCount} locais · ${overview.protectedSyncedCount} sincronizados`}
            </Typography>
          )}
        </Box>
      </Box>

      {/* Lista real das 4 categorias de arquivos */}
      <Stack spacing={2.25} sx={{ mt: 2 }}>
        {categories.map((cat) => (
          <Stack
            key={cat.id}
            direction="row"
            sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1.5 }}
          >
            <Stack direction="row" spacing={1.75} sx={{ alignItems: 'center', minWidth: 0 }}>
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: 1.25,
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: cat.color,
                  color:
                    cat.id === 'other'
                      ? 'common.white'
                      : cat.id === 'documents'
                        ? 'primary.contrastText'
                        : cat.id === 'images'
                          ? 'success.contrastText'
                          : 'error.contrastText',
                }}
              >
                <Iconify icon={cat.icon} width={20} />
              </Box>

              <Box sx={{ minWidth: 0 }}>
                <Typography
                  variant="subtitle2"
                  noWrap
                  sx={{ fontWeight: 700, color: 'text.primary', lineHeight: 1.3 }}
                >
                  {cat.label}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: 'text.secondary', fontSize: '0.76rem' }}
                >
                  {`${cat.filesCount} ${cat.filesCount === 1 ? 'arquivo' : 'arquivos'}`}
                </Typography>
              </Box>
            </Stack>

            <Typography
              variant="subtitle2"
              sx={{
                fontWeight: 700,
                color: 'text.primary',
                fontVariantNumeric: 'tabular-nums',
                flexShrink: 0,
              }}
            >
              {formatSize(cat.sizeBytes)}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}

export default IpfsStorageOverviewCard;
