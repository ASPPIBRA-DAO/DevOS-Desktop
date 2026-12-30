import type { Palette } from '@mui/material/styles';

import React, { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Menu from '@mui/material/Menu';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TableRow from '@mui/material/TableRow';
import Collapse from '@mui/material/Collapse';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import InputAdornment from '@mui/material/InputAdornment';
import TableContainer from '@mui/material/TableContainer';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

import { useIpfsStorage } from '../../hooks/use-ipfs-storage';
import { LocalStorageCatalogPanel } from '../components/local-storage-catalog-panel';

// ----------------------------------------------------------------------
// Tipos de visualização dos pins públicos reais do Kubo (zero mocks)
// ----------------------------------------------------------------------

type FileCategory = 'all' | 'photos' | 'documents' | 'videos' | 'audio' | 'other';
type DateFilter = 'all' | '7d' | '30d';
type ViewLayout = 'grid' | 'list';

interface PublishedPinViewItem {
  id: string;
  cid: string;
  name: string;
  originalSha256: string;
  sizeBytes: number;
  sizeLabel: string;
  pinnedAtUtc: string;
  dateLabel: string;
  category: Exclude<FileCategory, 'all'>;
}

function getProviderMeta(palette: Palette): Record<
  string,
  { label: string; color: string; textColor: string; icon: string }
> {
  const isDark = palette.mode === 'dark';
  return {
    local: {
      label: 'Armazenamento Local',
      color: palette.primary.main,
      textColor: isDark ? palette.primary.light : palette.primary.dark,
      icon: 'solar:ssd-square-bold-duotone',
    },
    drive: {
      label: 'Google Drive',
      color: palette.info.main,
      textColor: isDark ? palette.info.light : palette.info.dark,
      icon: 'solar:cloud-storage-bold-duotone',
    },
    ipfs: {
      label: 'IPFS Público',
      color: palette.success.main,
      textColor: isDark ? palette.success.light : palette.success.dark,
      icon: 'solar:server-path-bold-duotone',
    },
  };
}

const TYPE_OPTIONS: { value: FileCategory; label: string }[] = [
  { value: 'all', label: 'Todos os tipos' },
  { value: 'photos', label: 'Fotos' },
  { value: 'documents', label: 'Documentos' },
  { value: 'videos', label: 'Vídeos' },
  { value: 'audio', label: 'Áudios' },
  { value: 'other', label: 'Outros' },
];

const DATE_OPTIONS: { value: DateFilter; label: string }[] = [
  { value: 'all', label: 'Todas as datas' },
  { value: '7d', label: 'Últimos 7 dias' },
  { value: '30d', label: 'Últimos 30 dias' },
];

function classifyFileCategory(name: string): Exclude<FileCategory, 'all'> {
  const lower = name.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/.test(lower)) return 'photos';
  if (/\.(mp4|mov|mkv|webm|avi)$/.test(lower)) return 'videos';
  if (/\.(mp3|wav|ogg|flac|m4a)$/.test(lower)) return 'audio';
  if (/\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|json)$/.test(lower)) return 'documents';
  return 'other';
}

function getFileVisual(name: string, category: Exclude<FileCategory, 'all'>, palette: Palette) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) {
    return {
      color: palette.error.main,
      contrastText: palette.error.contrastText,
      icon: 'solar:document-text-bold',
    };
  }
  if (lower.endsWith('.xlsx') || lower.endsWith('.csv')) {
    return {
      color: palette.success.main,
      contrastText: palette.success.contrastText,
      icon: 'solar:chart-square-bold',
    };
  }
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) {
    return {
      color: palette.info.main,
      contrastText: palette.info.contrastText,
      icon: 'solar:document-bold',
    };
  }
  if (lower.endsWith('.pptx') || lower.endsWith('.ppt')) {
    return {
      color: palette.warning.dark,
      contrastText: palette.common.white,
      icon: 'solar:presentation-graph-bold',
    };
  }
  if (category === 'photos') {
    return {
      color: palette.success.main,
      contrastText: palette.success.contrastText,
      icon: 'solar:gallery-bold',
    };
  }
  if (category === 'videos') {
    return {
      color: palette.error.main,
      contrastText: palette.error.contrastText,
      icon: 'solar:play-circle-bold',
    };
  }
  if (category === 'audio') {
    return {
      color: palette.secondary.main,
      contrastText: palette.secondary.contrastText,
      icon: 'solar:music-note-bold',
    };
  }
  if (category === 'documents') {
    return {
      color: palette.primary.main,
      contrastText: palette.primary.contrastText,
      icon: 'solar:document-text-bold',
    };
  }
  return {
    color: palette.grey[600],
    contrastText: palette.common.white,
    icon: 'solar:zip-file-bold',
  };
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function isWithinDateFilter(isoUtc: string, filter: DateFilter): boolean {
  if (filter === 'all') return true;
  const ts = Date.parse(isoUtc);
  if (Number.isNaN(ts)) return true;
  const days = filter === '7d' ? 7 : 30;
  return Date.now() - ts <= days * 24 * 60 * 60 * 1000;
}

// ----------------------------------------------------------------------
// Componente Principal — Gerenciador de Publicações Públicas IPFS (Saneado)
// ----------------------------------------------------------------------

export function IpfsFileManagerView() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { providerId = 'ipfs' } = useParams<{ providerId: string }>();

  const {
    files: realPins,
    uploading,
    downloading,
    unpinning,
    publishPublic,
    downloadPublicNative,
    unpinCid,
  } = useIpfsStorage();

  const providerMeta = useMemo(() => getProviderMeta(theme.palette), [theme.palette]);
  const provider = providerMeta[providerId] ?? providerMeta.ipfs;
  const isPublicIpfs = providerId === 'ipfs';
  const isLocalCatalog = providerId === 'local';

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<FileCategory>('all');
  const [selectedDate, setSelectedDate] = useState<DateFilter>('all');
  const [viewLayout, setViewLayout] = useState<ViewLayout>('grid');
  const [filesOpen, setFilesOpen] = useState(true);

  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null);
  const [typeAnchor, setTypeAnchor] = useState<HTMLElement | null>(null);

  const realItems = useMemo<PublishedPinViewItem[]>(() => {
    if (!isPublicIpfs) return [];
    return realPins.map((pin) => {
      const parsedDate = Date.parse(pin.pinned_at_utc);
      const dateLabel = Number.isNaN(parsedDate)
        ? pin.pinned_at_utc
        : new Date(parsedDate).toLocaleDateString('pt-BR');
      return {
        id: `pin-${pin.cid}`,
        cid: pin.cid,
        name: pin.name,
        originalSha256: pin.original_sha256,
        sizeBytes: pin.size_bytes,
        sizeLabel: formatBytes(pin.size_bytes),
        pinnedAtUtc: pin.pinned_at_utc,
        dateLabel,
        category: classifyFileCategory(pin.name),
      };
    });
  }, [isPublicIpfs, realPins]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return realItems.filter((f) => {
      if (selectedType !== 'all' && f.category !== selectedType) return false;
      if (!isWithinDateFilter(f.pinnedAtUtc, selectedDate)) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.cid.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [realItems, selectedType, selectedDate, searchQuery]);

  const handlePublishPublic = async () => {
    try {
      const res = await publishPublic(true);
      if (res.cancelled) return;
      if (res.publication) {
        toast.success(`Arquivo "${res.publication.name}" publicado no IPFS!`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao publicar arquivo no IPFS.');
    }
  };

  const handleDownloadNative = async (item: PublishedPinViewItem) => {
    try {
      const res = await downloadPublicNative(item.cid, item.originalSha256);
      if (res.cancelled) return;
      toast.success(`Arquivo "${item.name}" salvo e verificado com sucesso!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao recuperar arquivo do IPFS.');
    }
  };

  const handleUnpin = async (item: PublishedPinViewItem) => {
    try {
      const res = await unpinCid(item.cid, false, false);
      if (res.cancelled) return;
      toast.success(`Fixação local removida para "${item.name}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao remover fixação do CID.');
    }
  };

  const cardBg = theme.vars?.surfaces.primary ?? 'background.paper';
  const cardBorder = `1px solid ${theme.vars?.borders.subtle ?? theme.palette.divider}`;
  const activeTypeLabel =
    TYPE_OPTIONS.find((t) => t.value === selectedType)?.label ?? 'Todos os tipos';
  const activeDateLabel =
    DATE_OPTIONS.find((d) => d.value === selectedDate)?.label ?? 'Todas as datas';

  return (
    <Box sx={{ p: { xs: 2, sm: 3, md: 4 }, maxWidth: 1440, mx: 'auto', width: '100%' }}>
      {/* Cabeçalho: Voltar + Título + Provedor + Publicação Nativa */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', mb: 3 }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <IconButton
            size="small"
            onClick={() => navigate('/devos/ipfs')}
            aria-label="Voltar para Armazenamento IPFS"
            sx={{
              border: cardBorder,
              bgcolor: cardBg,
              borderRadius: 1.5,
            }}
          >
            <Iconify icon="solar:arrow-left-bold" width={18} />
          </IconButton>

          <Typography variant="h4" sx={{ fontWeight: 800, letterSpacing: '-0.02em' }}>
            Gerenciador de Arquivos
          </Typography>

          <Chip
            size="small"
            icon={<Iconify icon={provider.icon} width={15} sx={{ color: `${provider.textColor} !important` }} />}
            label={provider.label}
            sx={{
              fontWeight: 700,
              fontSize: '0.74rem',
              bgcolor: alpha(provider.color, 0.12),
              color: provider.textColor,
              border: `1px solid ${alpha(provider.color, 0.28)}`,
            }}
          />
        </Stack>

        {isPublicIpfs && (
          <Button
            variant="contained"
            color="primary"
            disabled={uploading}
            onClick={() => void handlePublishPublic()}
            startIcon={<Iconify icon="solar:cloud-upload-bold-duotone" width={18} />}
            sx={{
              borderRadius: 1.5,
              textTransform: 'none',
              fontWeight: 700,
              px: 2.25,
              py: 1,
            }}
          >
            {uploading ? 'Publicando...' : 'Publicar no IPFS'}
          </Button>
        )}
      </Stack>

      {/* Catálogo Local SQLCipher (DevOS Node — Fase 1B) */}
      {isLocalCatalog && <LocalStorageCatalogPanel />}

      {/* Barra de Busca, Filtros e Alternância Lista / Grade */}
      {!isLocalCatalog && (
        <>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between', mb: 3.5 }}
      >
        <TextField
          size="small"
          placeholder="Buscar por nome ou CID..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          sx={{ width: { xs: '100%', md: 320 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Iconify icon="eva:search-fill" width={18} sx={{ color: 'text.disabled' }} />
                </InputAdornment>
              ),
            },
          }}
        />

        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Button
            size="small"
            variant="text"
            onClick={(e) => setDateAnchor(e.currentTarget)}
            endIcon={<Iconify icon="eva:chevron-down-fill" width={16} />}
            sx={{ textTransform: 'none', fontWeight: 600, color: 'text.primary' }}
          >
            {activeDateLabel}
          </Button>
          <Menu anchorEl={dateAnchor} open={Boolean(dateAnchor)} onClose={() => setDateAnchor(null)}>
            {DATE_OPTIONS.map((opt) => (
              <MenuItem
                key={opt.value}
                selected={opt.value === selectedDate}
                onClick={() => {
                  setSelectedDate(opt.value);
                  setDateAnchor(null);
                }}
              >
                {opt.label}
              </MenuItem>
            ))}
          </Menu>

          <Button
            size="small"
            variant="text"
            onClick={(e) => setTypeAnchor(e.currentTarget)}
            endIcon={<Iconify icon="eva:chevron-down-fill" width={16} />}
            sx={{ textTransform: 'none', fontWeight: 600, color: 'text.primary' }}
          >
            {activeTypeLabel}
          </Button>
          <Menu anchorEl={typeAnchor} open={Boolean(typeAnchor)} onClose={() => setTypeAnchor(null)}>
            {TYPE_OPTIONS.map((opt) => (
              <MenuItem
                key={opt.value}
                selected={opt.value === selectedType}
                onClick={() => {
                  setSelectedType(opt.value);
                  setTypeAnchor(null);
                }}
              >
                {opt.label}
              </MenuItem>
            ))}
          </Menu>

          <Box
            sx={{
              display: 'inline-flex',
              p: 0.35,
              borderRadius: 1.25,
              border: cardBorder,
              bgcolor: cardBg,
            }}
          >
            <IconButton
              size="small"
              onClick={() => setViewLayout('list')}
              aria-label="Visualização em lista"
              sx={{
                borderRadius: 1,
                bgcolor: viewLayout === 'list' ? alpha(theme.palette.primary.main, 0.14) : 'transparent',
                color: viewLayout === 'list' ? 'primary.main' : 'text.secondary',
              }}
            >
              <Iconify icon="solar:list-bold" width={17} />
            </IconButton>
            <IconButton
              size="small"
              onClick={() => setViewLayout('grid')}
              aria-label="Visualização em grade"
              sx={{
                borderRadius: 1,
                bgcolor: viewLayout === 'grid' ? alpha(theme.palette.primary.main, 0.14) : 'transparent',
                color: viewLayout === 'grid' ? 'primary.main' : 'text.secondary',
              }}
            >
              <Iconify icon="solar:widget-2-bold" width={17} />
            </IconButton>
          </Box>
        </Stack>
      </Stack>

      {/* SEÇÃO DE CONTEÚDOS REAIS */}
      <Box>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {isPublicIpfs ? 'Publicações Públicas Gerenciadas' : provider.label}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {filteredFiles.length} {filteredFiles.length === 1 ? 'item' : 'itens'}
            </Typography>
          </Box>

          <IconButton size="small" onClick={() => setFilesOpen((p) => !p)}>
            <Iconify icon={filesOpen ? 'eva:arrow-ios-upward-fill' : 'eva:arrow-ios-downward-fill'} width={18} />
          </IconButton>
        </Stack>

        <Collapse in={filesOpen}>
          {filteredFiles.length === 0 ? (
            <Stack
              spacing={1.25}
              sx={{
                py: 7,
                px: 3,
                borderRadius: 2.5,
                border: cardBorder,
                bgcolor: cardBg,
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
              }}
            >
              <Iconify
                icon="solar:folder-with-files-bold-duotone"
                width={44}
                sx={{ color: 'text.disabled' }}
              />
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'text.primary' }}>
                {isPublicIpfs
                  ? 'Nenhum arquivo público publicado neste nó'
                  : `Nenhum item catalogado em ${provider.label}`}
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', maxWidth: 460 }}>
                {isPublicIpfs
                  ? 'Use "Publicar no IPFS" para selecionar um arquivo pelo diálogo nativo do sistema e fixá-lo com confirmação explícita.'
                  : 'Este espaço permanece sem dados simulados até que o catálogo criptografado ou provedor remoto seja habilitado.'}
              </Typography>
            </Stack>
          ) : viewLayout === 'grid' ? (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: '1fr',
                  sm: 'repeat(2, minmax(0, 1fr))',
                  md: 'repeat(3, minmax(0, 1fr))',
                  lg: 'repeat(4, minmax(0, 1fr))',
                },
                gap: 2.5,
              }}
            >
              {filteredFiles.map((file) => {
                const visual = getFileVisual(file.name, file.category, theme.palette);
                return (
                  <Box
                    key={file.id}
                    className={getNativeLiquidGlassClassName({
                      variant: 'crystal',
                      relief: 'elevated',
                      polished: true,
                      enableBlur: false,
                    })}
                    style={getNativeLiquidGlassStyle({
                      variant: 'crystal',
                      relief: 'elevated',
                      polished: true,
                      borderRadius: 16,
                      borderWidth: 1.5,
                      rimGap: 3,
                      enableBlur: false,
                    })}
                    sx={{ p: 2.5 }}
                  >
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
                      <Box
                        sx={{
                          width: 34,
                          height: 34,
                          borderRadius: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          bgcolor: visual.color,
                          color: visual.contrastText,
                        }}
                      >
                        <Iconify icon={visual.icon} width={20} />
                      </Box>

                      <Stack direction="row" spacing={0.5}>
                        <IconButton
                          size="small"
                          disabled={downloading}
                          aria-label={`Baixar ${file.name}`}
                          onClick={() => void handleDownloadNative(file)}
                        >
                          <Iconify icon="solar:download-bold" width={17} />
                        </IconButton>
                        <IconButton
                          size="small"
                          disabled={unpinning}
                          color="error"
                          aria-label={`Desfixar ${file.name}`}
                          onClick={() => void handleUnpin(file)}
                        >
                          <Iconify icon="solar:trash-bin-trash-bold" width={17} />
                        </IconButton>
                      </Stack>
                    </Stack>

                    <Typography variant="subtitle2" noWrap title={file.name} sx={{ fontWeight: 700, mb: 0.5 }}>
                      {file.name}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 0.5 }}>
                      {file.sizeLabel} • {file.dateLabel}
                    </Typography>
                    <Typography
                      variant="caption"
                      noWrap
                      title={file.cid}
                      sx={{ color: 'text.disabled', display: 'block', fontFamily: 'monospace' }}
                    >
                      {file.cid}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          ) : (
            <TableContainer sx={{ borderRadius: 2, border: cardBorder, bgcolor: cardBg }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Nome</TableCell>
                    <TableCell>CID</TableCell>
                    <TableCell>Tamanho</TableCell>
                    <TableCell>Data</TableCell>
                    <TableCell align="right">Ações</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredFiles.map((file) => {
                    const visual = getFileVisual(file.name, file.category, theme.palette);
                    return (
                      <TableRow key={file.id} hover>
                        <TableCell>
                          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                            <Box
                              sx={{
                                width: 28,
                                height: 28,
                                borderRadius: 0.75,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                bgcolor: visual.color,
                                color: visual.contrastText,
                                flexShrink: 0,
                              }}
                            >
                              <Iconify icon={visual.icon} width={16} />
                            </Box>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                              {file.name}
                            </Typography>
                          </Stack>
                        </TableCell>
                        <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.76rem' }}>
                          {file.cid}
                        </TableCell>
                        <TableCell>{file.sizeLabel}</TableCell>
                        <TableCell>{file.dateLabel}</TableCell>
                        <TableCell align="right">
                          <IconButton
                            size="small"
                            disabled={downloading}
                            aria-label={`Baixar ${file.name}`}
                            onClick={() => void handleDownloadNative(file)}
                          >
                            <Iconify icon="solar:download-bold" width={17} />
                          </IconButton>
                          <IconButton
                            size="small"
                            disabled={unpinning}
                            color="error"
                            aria-label={`Desfixar ${file.name}`}
                            onClick={() => void handleUnpin(file)}
                          >
                            <Iconify icon="solar:trash-bin-trash-bold" width={17} />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Collapse>
      </Box>
        </>
      )}
    </Box>
  );
}

export default IpfsFileManagerView;
