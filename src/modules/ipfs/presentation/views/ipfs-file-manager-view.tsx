import type { Palette } from '@mui/material/styles';

import React, { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Menu from '@mui/material/Menu';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import MenuItem from '@mui/material/MenuItem';
import TableRow from '@mui/material/TableRow';
import Collapse from '@mui/material/Collapse';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import DialogTitle from '@mui/material/DialogTitle';
import { alpha, useTheme } from '@mui/material/styles';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import InputAdornment from '@mui/material/InputAdornment';
import TableContainer from '@mui/material/TableContainer';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

import { useIpfsStorage } from '../../hooks/use-ipfs-storage';

// ----------------------------------------------------------------------
// Tipos e catálogos de pastas / arquivos
// ----------------------------------------------------------------------

type FileCategory = 'all' | 'photos' | 'documents' | 'videos' | 'audio' | 'other';
type DateFilter = 'all' | '7d' | '30d';
type ViewLayout = 'grid' | 'list';

interface FolderItem {
  id: string;
  name: string;
  sizeLabel: string;
  filesCount: number;
  category: FileCategory;
  isFavorited: boolean;
}

interface ManagedFileItem {
  id: string;
  name: string;
  sizeLabel: string;
  dateLabel: string;
  category: Exclude<FileCategory, 'all'>;
  folderId: string;
  isFavorited: boolean;
  cid?: string;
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
      label: 'IPFS',
      color: palette.success.main,
      textColor: isDark ? palette.success.light : palette.success.dark,
      icon: 'solar:server-path-bold-duotone',
    },
  };
}

const INITIAL_FOLDERS: FolderItem[] = [
  { id: 'fotos', name: 'Fotos', sizeLabel: '2.24 GB', filesCount: 148, category: 'photos', isFavorited: true },
  { id: 'documentos', name: 'Documentos', sizeLabel: '581.4 MB', filesCount: 94, category: 'documents', isFavorited: false },
  { id: 'videos', name: 'Vídeos', sizeLabel: '1.12 GB', filesCount: 36, category: 'videos', isFavorited: true },
  { id: 'projetos', name: 'Projetos', sizeLabel: '457.7 MB', filesCount: 62, category: 'documents', isFavorited: true },
  { id: 'backups', name: 'Backups', sizeLabel: '572.2 MB', filesCount: 28, category: 'other', isFavorited: false },
  { id: 'audios', name: 'Áudios', sizeLabel: '214.8 MB', filesCount: 41, category: 'audio', isFavorited: false },
];

const INITIAL_FILES: ManagedFileItem[] = [
  { id: 'f-1', name: 'capa-projeto-01.jpg', sizeLabel: '3.05 MB', dateLabel: '22 Nov 2026 14:30', category: 'photos', folderId: 'fotos', isFavorited: false },
  { id: 'f-2', name: 'foto-vistoria-terreno.png', sizeLabel: '1.98 MB', dateLabel: '21 Nov 2026 11:15', category: 'photos', folderId: 'fotos', isFavorited: true },
  { id: 'f-3', name: 'galeria-evento-dao.webp', sizeLabel: '4.78 MB', dateLabel: '20 Nov 2026 18:45', category: 'photos', folderId: 'fotos', isFavorited: true },
  { id: 'f-4', name: 'registro-imovel-lote12.jpg', sizeLabel: '2.16 MB', dateLabel: '19 Nov 2026 09:20', category: 'photos', folderId: 'fotos', isFavorited: false },
  { id: 'f-5', name: 'contrato-cessao-posse.pdf', sizeLabel: '11.44 MB', dateLabel: '22 Nov 2026 16:05', category: 'documents', folderId: 'documentos', isFavorited: true },
  { id: 'f-6', name: 'ata-assembleia-2026.docx', sizeLabel: '4.58 MB', dateLabel: '18 Nov 2026 10:12', category: 'documents', folderId: 'documentos', isFavorited: false },
  { id: 'f-7', name: 'planilha-tesouraria.xlsx', sizeLabel: '3.81 MB', dateLabel: '17 Nov 2026 15:40', category: 'documents', folderId: 'projetos', isFavorited: false },
  { id: 'f-8', name: 'apresentacao-depin.pptx', sizeLabel: '6.54 MB', dateLabel: '15 Nov 2026 19:00', category: 'documents', folderId: 'projetos', isFavorited: false },
  { id: 'f-9', name: 'video-demonstracao-no.mp4', sizeLabel: '75.20 MB', dateLabel: '21 Nov 2026 20:10', category: 'videos', folderId: 'videos', isFavorited: true },
  { id: 'f-10', name: 'gravacao-reuniao-geral.mp4', sizeLabel: '48.90 MB', dateLabel: '16 Nov 2026 13:25', category: 'videos', folderId: 'videos', isFavorited: false },
  { id: 'f-11', name: 'podcast-comunidade-04.mp3', sizeLabel: '22.89 MB', dateLabel: '14 Nov 2026 17:50', category: 'audio', folderId: 'audios', isFavorited: true },
  { id: 'f-12', name: 'backup-cofre-2026.zip', sizeLabel: '18.30 MB', dateLabel: '12 Nov 2026 08:00', category: 'other', folderId: 'backups', isFavorited: false },
];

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

// ----------------------------------------------------------------------
// Componente Principal — Subpágina Gerenciador de Arquivos IPFS
// ----------------------------------------------------------------------

export function IpfsFileManagerView() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { providerId = 'ipfs' } = useParams<{ providerId: string }>();

  const { files: realPins, uploading, uploadFile } = useIpfsStorage();

  const providerMeta = useMemo(() => getProviderMeta(theme.palette), [theme.palette]);
  const provider = providerMeta[providerId] ?? providerMeta.ipfs;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<FileCategory>('all');
  const [selectedDate, setSelectedDate] = useState<DateFilter>('all');
  const [viewLayout, setViewLayout] = useState<ViewLayout>('grid');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  const [foldersOpen, setFoldersOpen] = useState(true);
  const [filesOpen, setFilesOpen] = useState(true);
  const [folders, setFolders] = useState<FolderItem[]>(INITIAL_FOLDERS);
  const [localFiles, setLocalFiles] = useState<ManagedFileItem[]>(INITIAL_FILES);

  // Menus de filtro
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null);
  const [typeAnchor, setTypeAnchor] = useState<HTMLElement | null>(null);

  // Diálogo de Nova Pasta
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Diálogo de Upload
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadPath, setUploadPath] = useState('');

  // Combina arquivos reais do Kubo (no provedor IPFS) com o catálogo organizado
  const allFiles = useMemo<ManagedFileItem[]>(() => {
    const pinnedMapped: ManagedFileItem[] =
      providerId === 'ipfs'
        ? realPins.map((pin) => {
            const cat = classifyFileCategory(pin.name);
            const folderMap: Record<Exclude<FileCategory, 'all'>, string> = {
              photos: 'fotos',
              documents: 'documentos',
              videos: 'videos',
              audio: 'audios',
              other: 'backups',
            };
            return {
              id: `pin-${pin.cid}`,
              name: pin.name,
              sizeLabel: formatBytes(pin.size_bytes),
              dateLabel: new Date(pin.pinned_at_utc).toLocaleDateString('pt-BR'),
              category: cat,
              folderId: folderMap[cat],
              isFavorited: false,
              cid: pin.cid,
            };
          })
        : [];

    return [...pinnedMapped, ...localFiles];
  }, [providerId, realPins, localFiles]);

  const filteredFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return folders.filter((f) => {
      if (selectedType !== 'all' && f.category !== selectedType) return false;
      if (q && !f.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [folders, searchQuery, selectedType]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allFiles.filter((f) => {
      if (selectedFolderId && f.folderId !== selectedFolderId) return false;
      if (selectedType !== 'all' && f.category !== selectedType) return false;
      if (q && !f.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allFiles, selectedFolderId, selectedType, searchQuery]);

  const handleToggleFolderFav = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setFolders((prev) =>
      prev.map((f) => (f.id === id ? { ...f, isFavorited: !f.isFavorited } : f))
    );
  };

  const handleToggleFileFav = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setLocalFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, isFavorited: !f.isFavorited } : f))
    );
  };

  const handleCreateFolder = () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const newItem: FolderItem = {
      id: `folder-${Date.now()}`,
      name: trimmed,
      sizeLabel: '0 KB',
      filesCount: 0,
      category: 'other',
      isFavorited: false,
    };
    setFolders((prev) => [newItem, ...prev]);
    setNewFolderName('');
    setNewFolderOpen(false);
    toast.success(`Pasta "${trimmed}" criada.`);
  };

  const handleUploadSubmit = async () => {
    const trimmed = uploadPath.trim();
    if (!trimmed) return;
    try {
      await uploadFile(trimmed, true);
      toast.success('Arquivo enviado e fixado no nó IPFS!');
      setUploadPath('');
      setUploadOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao enviar arquivo.');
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
      {/* Cabeçalho: Voltar + Título + Provedor + Botão Upload */}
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

        <Button
          variant="contained"
          color="primary"
          onClick={() => setUploadOpen(true)}
          startIcon={<Iconify icon="solar:cloud-upload-bold-duotone" width={18} />}
          sx={{
            borderRadius: 1.5,
            textTransform: 'none',
            fontWeight: 700,
            px: 2.25,
            py: 1,
          }}
        >
          Upload
        </Button>
      </Stack>

      {/* Barra de Busca, Filtros e Alternância Lista / Grade */}
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between', mb: 3.5 }}
      >
        <TextField
          size="small"
          placeholder="Buscar arquivos ou pastas..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          sx={{ width: { xs: '100%', md: 300 } }}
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
                  setSelectedFolderId(null);
                  setTypeAnchor(null);
                }}
              >
                {opt.label}
              </MenuItem>
            ))}
          </Menu>

          {/* Alternância Lista / Grade */}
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

      {/* SEÇÃO 1 — PASTAS (Folders) */}
      <Box sx={{ mb: 3 }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
          <Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Pastas
              </Typography>
              <IconButton
                size="small"
                onClick={() => setNewFolderOpen(true)}
                aria-label="Criar nova pasta"
                sx={{
                  width: 24,
                  height: 24,
                  bgcolor: 'primary.main',
                  color: 'primary.contrastText',
                  '&:hover': { bgcolor: 'primary.dark', color: 'common.white' },
                }}
              >
                <Iconify icon="mingcute:add-line" width={16} />
              </IconButton>
              {selectedFolderId && (
                <Chip
                  size="small"
                  label={`Filtrando pasta: ${folders.find((f) => f.id === selectedFolderId)?.name ?? ''}`}
                  onDelete={() => setSelectedFolderId(null)}
                  sx={{ ml: 1, fontWeight: 600 }}
                />
              )}
            </Stack>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {filteredFolders.length} pastas
            </Typography>
          </Box>

          <IconButton size="small" onClick={() => setFoldersOpen((p) => !p)}>
            <Iconify icon={foldersOpen ? 'eva:arrow-ios-upward-fill' : 'eva:arrow-ios-downward-fill'} width={18} />
          </IconButton>
        </Stack>

        <Collapse in={foldersOpen}>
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
            {filteredFolders.map((folder) => {
              const isSelected = selectedFolderId === folder.id;
              return (
                <Box
                  key={folder.id}
                  onClick={() => setSelectedFolderId(isSelected ? null : folder.id)}
                  className={getNativeLiquidGlassClassName({
                    variant: isSelected ? 'smoked-gold' : 'crystal',
                    relief: 'elevated',
                    polished: true,
                    enableBlur: false,
                  })}
                  style={getNativeLiquidGlassStyle({
                    variant: isSelected ? 'smoked-gold' : 'crystal',
                    relief: 'elevated',
                    polished: true,
                    borderRadius: 16,
                    borderWidth: 1.5,
                    rimGap: 3,
                    enableBlur: false,
                  })}
                  sx={{
                    p: 2.5,
                    cursor: 'pointer',
                    ...(isSelected && {
                      outline: `2px solid ${theme.vars?.palette.primary.main ?? theme.palette.primary.main}`,
                      outlineOffset: 1,
                    }),
                  }}
                >
                  <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
                    <Iconify icon="solar:folder-with-files-bold-duotone" width={34} sx={{ color: 'primary.main' }} />
                    <Stack direction="row" spacing={0.25}>
                      <IconButton
                        size="small"
                        onClick={(e) => handleToggleFolderFav(folder.id, e)}
                        sx={{ color: folder.isFavorited ? 'primary.main' : 'text.disabled' }}
                      >
                        <Iconify
                          icon={folder.isFavorited ? 'eva:star-fill' : 'eva:star-outline'}
                          width={18}
                        />
                      </IconButton>
                    </Stack>
                  </Stack>

                  <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700, mb: 0.5 }}>
                    {folder.name}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {folder.sizeLabel} • {folder.filesCount} arquivos
                  </Typography>
                </Box>
              );
            })}
          </Box>
        </Collapse>
      </Box>

      {/* Divisor tracejado */}
      <Box sx={{ borderBottom: `1px dashed ${theme.vars?.borders.subtle ?? theme.palette.divider}`, my: 3.5 }} />

      {/* SEÇÃO 2 — ARQUIVOS (Files) */}
      <Box>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
          <Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Arquivos
              </Typography>
              <IconButton
                size="small"
                onClick={() => setUploadOpen(true)}
                aria-label="Adicionar arquivo"
                sx={{
                  width: 24,
                  height: 24,
                  bgcolor: 'primary.main',
                  color: 'primary.contrastText',
                  '&:hover': { bgcolor: 'primary.dark', color: 'common.white' },
                }}
              >
                <Iconify icon="mingcute:add-line" width={16} />
              </IconButton>
            </Stack>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {filteredFiles.length} arquivos
            </Typography>
          </Box>

          <IconButton size="small" onClick={() => setFilesOpen((p) => !p)}>
            <Iconify icon={filesOpen ? 'eva:arrow-ios-upward-fill' : 'eva:arrow-ios-downward-fill'} width={18} />
          </IconButton>
        </Stack>

        <Collapse in={filesOpen}>
          {viewLayout === 'grid' ? (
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
                    sx={{
                      p: 2.5,
                    }}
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

                      <IconButton
                        size="small"
                        onClick={(e) => handleToggleFileFav(file.id, e)}
                        sx={{ color: file.isFavorited ? 'primary.main' : 'text.disabled' }}
                      >
                        <Iconify
                          icon={file.isFavorited ? 'eva:star-fill' : 'eva:star-outline'}
                          width={18}
                        />
                      </IconButton>
                    </Stack>

                    <Typography variant="subtitle2" noWrap title={file.name} sx={{ fontWeight: 700, mb: 0.5 }}>
                      {file.name}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                      {file.sizeLabel} • {file.dateLabel}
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
                    <TableCell>Tamanho</TableCell>
                    <TableCell>Categoria</TableCell>
                    <TableCell>Data</TableCell>
                    <TableCell align="right">Favorito</TableCell>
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
                        <TableCell>{file.sizeLabel}</TableCell>
                        <TableCell>
                          {TYPE_OPTIONS.find((t) => t.value === file.category)?.label ?? 'Outros'}
                        </TableCell>
                        <TableCell>{file.dateLabel}</TableCell>
                        <TableCell align="right">
                          <IconButton
                            size="small"
                            onClick={(e) => handleToggleFileFav(file.id, e)}
                            sx={{ color: file.isFavorited ? 'primary.main' : 'text.disabled' }}
                          >
                            <Iconify
                              icon={file.isFavorited ? 'eva:star-fill' : 'eva:star-outline'}
                              width={18}
                            />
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

      {/* Modal: Nova Pasta */}
      <Dialog open={newFolderOpen} onClose={() => setNewFolderOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Nova Pasta</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label="Nome da pasta"
            placeholder="Ex.: Fotos 2026"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setNewFolderOpen(false)}>Cancelar</Button>
          <Button variant="contained" onClick={handleCreateFolder} disabled={!newFolderName.trim()}>
            Criar
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal: Upload para o Nó IPFS */}
      <Dialog open={uploadOpen} onClose={() => setUploadOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 700 }}>Enviar Arquivo ({provider.label})</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label="Caminho do arquivo local"
            placeholder="/home/usuario/documento.pdf"
            value={uploadPath}
            onChange={(e) => setUploadPath(e.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setUploadOpen(false)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={() => void handleUploadSubmit()}
            disabled={uploading || !uploadPath.trim()}
          >
            {uploading ? 'Enviando...' : 'Enviar para IPFS'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default IpfsFileManagerView;
