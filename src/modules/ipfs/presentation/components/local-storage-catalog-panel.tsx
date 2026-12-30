import type {
  VaultFileItem,
  FileVersionItem,
  VaultFolderSummary,
  StoragePreviewDescriptor,
} from 'src/platform/tauri/storage/storage-bridge';

import React, { useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import TableRow from '@mui/material/TableRow';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import DialogTitle from '@mui/material/DialogTitle';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import TableContainer from '@mui/material/TableContainer';

import { IpfsBridge } from 'src/platform/tauri';
import { StorageBridge } from 'src/platform/tauri/storage/storage-bridge';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

import { CustodyStatusBadge } from './custody-status-badge';
import { StorageRecoveryDialog } from './storage-recovery-dialog';
import { useStorageCatalog } from '../../hooks/use-storage-catalog';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Gerenciador real do Catálogo Local SQLCipher (`storage.sqlite` — DevOS Node Fase 1B).
 *
 * Exibe rigorosamente os **3 selos visuais honestos** via `CustodyStatusBadge`:
 * - `IMPORTED_UNENCRYPTED` -> `Importado (Sem Criptografia)`
 * - `PROTECTED_LOCAL` -> `Protegido (Criptografado Local)`
 * - `PROTECTED_SYNCED` -> `Protegido & Sincronizado`
 */
export function LocalStorageCatalogPanel() {
  const {
    folders,
    files,
    totalFiles,
    scanResult,
    loading,
    error,
    refreshCatalog,
    createFolder,
    deleteFolder,
    pickRoots,
    scanRoots,
    importDiscovered,
    importFilesNative,
    toggleFavorite,
    renameItem,
    moveItems,
  } = useStorageCatalog();

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState<{
    itemType: 'file' | 'folder';
    itemId: string;
    name: string;
  } | null>(null);
  const [moveTargetFile, setMoveTargetFile] = useState<VaultFileItem | null>(null);
  const [versionsTarget, setVersionsTarget] = useState<VaultFileItem | null>(null);
  const [versionsList, setVersionsList] = useState<FileVersionItem[]>([]);
  const [allRootFolders, setAllRootFolders] = useState<VaultFolderSummary[]>([]);
  const [showTrashed, setShowTrashed] = useState(false);
  const [recoveryDialogOpen, setRecoveryDialogOpen] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<VaultFileItem | null>(null);
  const [previewDescriptor, setPreviewDescriptor] = useState<StoragePreviewDescriptor | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);

  useEffect(() => {
    void refreshCatalog({
      folderId: showTrashed ? undefined : (currentFolderId ?? undefined),
      query: searchQuery.trim() || undefined,
      includeTrashed: showTrashed,
    });
  }, [currentFolderId, refreshCatalog, searchQuery, showTrashed]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    StorageBridge.onVaultLocked(() => {
      if (active) {
        setPreviewTarget(null);
        setPreviewDescriptor(null);
        setPreviewText(null);
      }
    })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    StorageBridge.listFolders(null)
      .then(setAllRootFolders)
      .catch(() => setAllRootFolders([]));
  }, [folders.length]);

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    try {
      await createFolder(trimmed, currentFolderId);
      setNewFolderName('');
      toast.success('Pasta criada no catálogo local.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao criar pasta.');
    }
  };

  const handleImportNative = async () => {
    const targetFolderId = currentFolderId ?? folders[0]?.id ?? allRootFolders[0]?.id;
    if (!targetFolderId) {
      toast.info('Crie ou selecione uma pasta antes de importar arquivos.');
      return;
    }
    try {
      const res = await importFilesNative(targetFolderId);
      if (!res.cancelled) {
        toast.success('Importação verificada enfileirada.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao iniciar importação.');
    }
  };

  const handlePickAndScan = async () => {
    try {
      const picked = await pickRoots();
      if (picked.cancelled) return;
      const scanned = await scanRoots();
      toast.success(
        `Varredura concluída: ${scanned.discoveredItems.length} item(ns) encontrado(s).`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha na varredura endurecida.');
    }
  };

  const handleImportAllDiscovered = async () => {
    const targetFolderId = currentFolderId ?? folders[0]?.id ?? allRootFolders[0]?.id;
    if (!targetFolderId || !scanResult?.discoveredItems.length) {
      toast.info('Selecione uma pasta de destino e execute uma varredura primeiro.');
      return;
    }
    try {
      const ids = scanResult.discoveredItems.map((d) => d.discoveredId);
      await importDiscovered(targetFolderId, ids);
      toast.success(`${ids.length} item(ns) descoberto(s) enviados para a fila de importação.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao importar descobertos.');
    }
  };

  const handleOpenVersions = async (file: VaultFileItem) => {
    setVersionsTarget(file);
    try {
      const list = await StorageBridge.listFileVersions(file.fileId);
      setVersionsList(list);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao carregar versões.');
    }
  };

  const handlePruneVersions = async () => {
    if (!versionsTarget) return;
    try {
      const res = await StorageBridge.deleteOldVersions(versionsTarget.fileId, 1);
      toast.success(
        `${res.deletedVersionsCount} versão(ões) antiga(s) removida(s) (v${res.keptVersionNumber} mantida).`
      );
      const list = await StorageBridge.listFileVersions(versionsTarget.fileId);
      setVersionsList(list);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao podar versões antigas.');
    }
  };

  const handlePublishCatalogFile = async (file: VaultFileItem) => {
    try {
      const res = await IpfsBridge.publishPublic({ fileId: file.fileId, pin: true });
      if (!res.cancelled && res.publication) {
        toast.success(`Publicado no IPFS público: ${res.publication.cid}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao publicar item do catálogo.');
    }
  };

  const handleEncryptFile = async (file: VaultFileItem) => {
    try {
      await StorageBridge.encryptItems([file.fileId], []);
      toast.success(`Cifragem .devosenc enfileirada para "${file.displayName}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao enfileirar cifragem.');
    }
  };

  const handleExportFile = async (file: VaultFileItem) => {
    try {
      const res = await StorageBridge.exportFileNative(file.fileId);
      if (!res.cancelled) {
        toast.success(`Cópia exportada com sucesso (${formatBytes(res.bytesWritten ?? 0)}).`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao exportar arquivo.');
    }
  };

  const handleOpenPreview = async (file: VaultFileItem) => {
    setPreviewTarget(file);
    setPreviewDescriptor(null);
    setPreviewText(null);
    try {
      const desc = await StorageBridge.getPreviewDescriptor(file.fileId);
      setPreviewDescriptor(desc);
      if (desc.mode === 'protocol' && desc.previewUrl && desc.mimeType.startsWith('text/plain')) {
        const response = await fetch(desc.previewUrl);
        if (response.ok) {
          setPreviewText(await response.text());
        } else {
          setPreviewText(null);
          toast.error('Preview revogado ou expirado.');
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao abrir preview seguro.');
    }
  };

  const handleTrashFile = async (file: VaultFileItem) => {
    try {
      await StorageBridge.trashFiles([file.fileId]);
      toast.info(`"${file.displayName}" movido para a lixeira.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao mover para a lixeira.');
    }
  };

  const handleRestoreFile = async (file: VaultFileItem) => {
    try {
      await StorageBridge.restoreFromTrash([file.fileId]);
      toast.success(`"${file.displayName}" restaurado da lixeira.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao restaurar da lixeira.');
    }
  };

  const handlePurgeTrashFile = async (file: VaultFileItem) => {
    try {
      const res = await StorageBridge.purgeTrash([file.fileId], true);
      toast.success(`${res.purgedFilesCount} arquivo(s) removido(s) definitivamente.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao remover da lixeira.');
    }
  };

  const handleSyncSingleFile = async (file: VaultFileItem) => {
    try {
      const res = await StorageBridge.syncItems({
        fileIds: [file.fileId],
        providers: ['google_drive'],
      });
      if (res.conflictDetected) {
        toast.warning(
          `Conflito Single-Writer (${res.conflictCode ?? 'CONFLICT'}): resolva na visão geral.`
        );
      } else {
        toast.success(`"${file.displayName}" sincronizado com Google Drive.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao sincronizar arquivo.');
    }
  };

  const handleRemoveOriginal = async (file: VaultFileItem) => {
    try {
      const res = await StorageBridge.removeOriginalSource(file.fileId, true);
      if (res.removed) {
        toast.success(res.warning ?? 'Arquivo original removido do computador com segurança.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível remover o original.');
    }
  };

  const handleRelinkOriginal = async (file: VaultFileItem) => {
    try {
      const res = await StorageBridge.relinkOriginalSourceNative(file.fileId);
      if (!res.cancelled && res.linked) {
        toast.success(`"${file.displayName}" revinculado com sucesso.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao revincular arquivo original.');
    }
  };

  return (
    <Stack spacing={2.5}>
      {error && <Alert severity="warning">{error}</Alert>}

      {/* Barra de ações reais do catálogo */}
      <Card sx={{ p: 2 }}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.5}
          sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <TextField
              size="small"
              placeholder="Nova pasta..."
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
            />
            <Button
              variant="outlined"
              onClick={() => void handleCreateFolder()}
              startIcon={<Iconify icon="solar:folder-with-files-bold-duotone" width={16} />}
            >
              Criar pasta
            </Button>
            {currentFolderId && (
              <Button size="small" onClick={() => setCurrentFolderId(null)}>
                Raiz
              </Button>
            )}
          </Stack>

          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
            <Button
              variant={showTrashed ? 'contained' : 'outlined'}
              color={showTrashed ? 'warning' : 'inherit'}
              onClick={() => setShowTrashed((prev) => !prev)}
              startIcon={<Iconify icon="solar:trash-bin-trash-bold" width={16} />}
            >
              {showTrashed ? 'Ver Ativos' : 'Lixeira'}
            </Button>
            <Button
              variant="outlined"
              onClick={() => setRecoveryDialogOpen(true)}
              startIcon={<Iconify icon="solar:key-bold-duotone" width={16} />}
            >
              Recovery & Backup
            </Button>
            <Button
              variant="outlined"
              onClick={() => void handlePickAndScan()}
              startIcon={<Iconify icon="solar:magnifer-zoom-in-bold-duotone" width={16} />}
            >
              Varrer Pastas
            </Button>
            <Button
              variant="contained"
              onClick={() => void handleImportNative()}
              startIcon={<Iconify icon="solar:import-bold-duotone" width={16} />}
            >
              Importar Arquivos
            </Button>
          </Stack>
        </Stack>

        <TextField
          fullWidth
          size="small"
          sx={{ mt: 1.5 }}
          placeholder="Buscar por nome no catálogo SQLCipher..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </Card>

      {/* Resultado da varredura endurecida */}
      {scanResult && (
        <Alert
          severity="info"
          action={
            scanResult.discoveredItems.length > 0 ? (
              <Button color="inherit" size="small" onClick={() => void handleImportAllDiscovered()}>
                Importar ({scanResult.discoveredItems.length})
              </Button>
            ) : undefined
          }
        >
          {`Varredura: ${scanResult.rootsScanned} raiz(es), ${scanResult.discoveredItems.length} arquivo(s) elegível(is), ${scanResult.skippedSymlinks} symlinks, ${scanResult.skippedReservedNames} nomes reservados e ${scanResult.skippedMaxDepth} acima da profundidade 64 bloqueados.`}
        </Alert>
      )}

      {/* Pastas */}
      {folders.length > 0 && (
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
          {folders.map((folder) => (
            <Chip
              key={folder.id}
              icon={
                <Iconify
                  icon={folder.isFavorited ? 'eva:star-fill' : 'solar:folder-bold-duotone'}
                  width={16}
                />
              }
              label={folder.name}
              onClick={() => setCurrentFolderId(folder.id)}
              onDelete={() => void deleteFolder(folder.id, true)}
              variant="outlined"
              sx={{ fontWeight: 600 }}
            />
          ))}
        </Stack>
      )}

      {/* Tabela paginada de arquivos com os 3 selos honestos */}
      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Arquivo</TableCell>
                <TableCell>Status de Custódia</TableCell>
                <TableCell>Versão</TableCell>
                <TableCell>Tamanho</TableCell>
                <TableCell align="right">Ações</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {files.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    {loading
                      ? 'Carregando catálogo local...'
                      : 'Nenhum arquivo catalogado nesta pasta.'}
                  </TableCell>
                </TableRow>
              ) : (
                files.map((file) => (
                  <TableRow key={file.fileId} hover>
                    <TableCell>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                        {file.displayName}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <CustodyStatusBadge badge={file.visualBadge} />
                    </TableCell>
                    <TableCell>{`v${file.latestVersion}`}</TableCell>
                    <TableCell>{formatBytes(file.sizeBytes)}</TableCell>
                    <TableCell align="right">
                      {showTrashed && file.catalogState === 'TRASHED' ? (
                        <>
                          <IconButton
                            size="small"
                            aria-label="Restaurar da lixeira"
                            onClick={() => void handleRestoreFile(file)}
                          >
                            <Iconify icon="solar:restart-bold-duotone" width={16} />
                          </IconButton>
                          <IconButton
                            size="small"
                            color="error"
                            aria-label="Excluir definitivamente"
                            onClick={() => void handlePurgeTrashFile(file)}
                          >
                            <Iconify icon="solar:trash-bin-trash-bold" width={16} />
                          </IconButton>
                        </>
                      ) : (
                        <>
                          <IconButton
                            size="small"
                            aria-label="Visualizar"
                            onClick={() => void handleOpenPreview(file)}
                          >
                            <Iconify icon="solar:eye-bold-duotone" width={16} />
                          </IconButton>
                          {file.protectionState === 'PLAIN_MANAGED' && (
                            <IconButton
                              size="small"
                              color="primary"
                              aria-label="Criptografar"
                              onClick={() => void handleEncryptFile(file)}
                            >
                              <Iconify icon="solar:lock-keyhole-bold-duotone" width={16} />
                            </IconButton>
                          )}
                          {file.protectionState === 'ENCRYPTED' && (
                            <IconButton
                              size="small"
                              color="success"
                              aria-label="Sincronizar com Google Drive"
                              onClick={() => void handleSyncSingleFile(file)}
                            >
                              <Iconify icon="solar:cloud-storage-bold-duotone" width={16} />
                            </IconButton>
                          )}
                          {file.visualBadge === 'PROTECTED_SYNCED' && (
                            <IconButton
                              size="small"
                              color="warning"
                              aria-label="Remover arquivo original do computador"
                              onClick={() => void handleRemoveOriginal(file)}
                            >
                              <Iconify icon="solar:eraser-bold" width={16} />
                            </IconButton>
                          )}
                          <IconButton
                            size="small"
                            aria-label="Revincular arquivo original"
                            onClick={() => void handleRelinkOriginal(file)}
                          >
                            <Iconify icon="solar:link-bold-duotone" width={16} />
                          </IconButton>
                          <IconButton
                            size="small"
                            aria-label="Exportar cópia"
                            onClick={() => void handleExportFile(file)}
                          >
                            <Iconify icon="solar:download-square-bold-duotone" width={16} />
                          </IconButton>
                          <IconButton
                            size="small"
                            aria-label="Favoritar"
                            onClick={() =>
                              void toggleFavorite('file', file.fileId, !file.isFavorited)
                            }
                          >
                            <Iconify
                              icon={file.isFavorited ? 'eva:star-fill' : 'eva:star-outline'}
                              width={16}
                            />
                          </IconButton>
                          <IconButton
                            size="small"
                            aria-label="Renomear"
                            onClick={() =>
                              setRenameTarget({
                                itemType: 'file',
                                itemId: file.fileId,
                                name: file.displayName,
                              })
                            }
                          >
                            <Iconify icon="solar:pen-bold-duotone" width={16} />
                          </IconButton>
                          <IconButton
                            size="small"
                            aria-label="Mover"
                            onClick={() => setMoveTargetFile(file)}
                          >
                            <Iconify icon="solar:transfer-horizontal-bold-duotone" width={16} />
                          </IconButton>
                          <IconButton
                            size="small"
                            aria-label="Histórico de versões"
                            onClick={() => void handleOpenVersions(file)}
                          >
                            <Iconify icon="solar:clock-circle-bold-duotone" width={16} />
                          </IconButton>
                          <IconButton
                            size="small"
                            aria-label="Publicar no IPFS público"
                            onClick={() => void handlePublishCatalogFile(file)}
                          >
                            <Iconify icon="solar:cloud-upload-bold-duotone" width={16} />
                          </IconButton>
                          <IconButton
                            size="small"
                            color="warning"
                            aria-label="Mover para lixeira"
                            onClick={() => void handleTrashFile(file)}
                          >
                            <Iconify icon="solar:trash-bin-trash-bold" width={16} />
                          </IconButton>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <Box sx={{ px: 2, py: 1, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {`Total no catálogo: ${totalFiles} arquivo(s)`}
          </Typography>
        </Box>
      </Card>

      {/* Dialog: Renomear */}
      <Dialog open={Boolean(renameTarget)} onClose={() => setRenameTarget(null)}>
        <DialogTitle>Renomear item</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            size="small"
            sx={{ mt: 1 }}
            value={renameTarget?.name ?? ''}
            onChange={(e) =>
              setRenameTarget((prev) => (prev ? { ...prev, name: e.target.value } : null))
            }
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRenameTarget(null)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={async () => {
              if (!renameTarget) return;
              try {
                await renameItem(renameTarget.itemType, renameTarget.itemId, renameTarget.name);
                setRenameTarget(null);
                toast.success('Item renomeado.');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Falha ao renomear.');
              }
            }}
          >
            Salvar
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: Mover arquivo */}
      <Dialog open={Boolean(moveTargetFile)} onClose={() => setMoveTargetFile(null)}>
        <DialogTitle>Mover arquivo</DialogTitle>
        <DialogContent>
          <Stack spacing={1} sx={{ mt: 1, minWidth: 260 }}>
            {allRootFolders.map((target) => (
              <Button
                key={target.id}
                variant="outlined"
                onClick={async () => {
                  if (!moveTargetFile) return;
                  try {
                    await moveItems([moveTargetFile.fileId], [], target.id);
                    setMoveTargetFile(null);
                    toast.success(`Movido para "${target.name}".`);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Falha ao mover.');
                  }
                }}
              >
                {target.name}
              </Button>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMoveTargetFile(null)}>Fechar</Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: Versões */}
      <Dialog
        open={Boolean(versionsTarget)}
        onClose={() => setVersionsTarget(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{`Histórico de versões — ${versionsTarget?.displayName ?? ''}`}</DialogTitle>
        <DialogContent>
          <Stack spacing={1} sx={{ mt: 1 }}>
            {versionsList.map((v) => (
              <Box
                key={v.versionNumber}
                sx={{
                  p: 1.25,
                  borderRadius: 1,
                  border: '1px solid',
                  borderColor: 'divider',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <Typography variant="subtitle2">{`v${v.versionNumber} · ${v.localState}`}</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {formatBytes(v.sizeBytes)}
                </Typography>
              </Box>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => void handlePruneVersions()} color="warning">
            Remover antigas (manter atual)
          </Button>
          <Button onClick={() => setVersionsTarget(null)}>Fechar</Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={Boolean(previewTarget)}
        onClose={() => {
          setPreviewTarget(null);
          setPreviewDescriptor(null);
          setPreviewText(null);
        }}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>{`Preview Seguro — ${previewTarget?.displayName ?? ''}`}</DialogTitle>
        <DialogContent>
          {!previewDescriptor ? (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Preparando sessão segura devos-preview://...
            </Typography>
          ) : previewDescriptor.mode === 'unsupported' || !previewDescriptor.previewUrl ? (
            <Alert severity="info">
              {`Visualização direta bloqueada ou não suportada para "${previewDescriptor.mimeType}". Use "Exportar cópia" para abrir externamente.`}
            </Alert>
          ) : previewDescriptor.mimeType.startsWith('image/') ? (
            <Box
              component="img"
              src={previewDescriptor.previewUrl}
              alt={previewTarget?.displayName ?? 'preview'}
              sx={{ maxWidth: '100%', maxHeight: 520, display: 'block', mx: 'auto' }}
            />
          ) : previewDescriptor.mimeType.startsWith('video/') ? (
            <Box
              component="video"
              controls
              src={previewDescriptor.previewUrl}
              sx={{ width: '100%', maxHeight: 520 }}
            />
          ) : previewDescriptor.mimeType.startsWith('audio/') ? (
            <Box
              component="audio"
              controls
              src={previewDescriptor.previewUrl}
              sx={{ width: '100%' }}
            />
          ) : previewDescriptor.mimeType.startsWith('text/plain') ? (
            <Box
              component="pre"
              sx={{
                p: 1.5,
                maxHeight: 480,
                overflow: 'auto',
                bgcolor: 'background.neutral',
                borderRadius: 1,
                fontSize: 12,
              }}
            >
              {previewText ?? 'Carregando conteúdo de texto via devos-preview://...'}
            </Box>
          ) : (
            <Alert severity="info">
              {`Conteúdo disponível via protocolo seguro (${previewDescriptor.mimeType}).`}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setPreviewTarget(null);
              setPreviewDescriptor(null);
              setPreviewText(null);
            }}
          >
            Fechar
          </Button>
        </DialogActions>
      </Dialog>

      <StorageRecoveryDialog
        open={recoveryDialogOpen}
        onClose={() => setRecoveryDialogOpen(false)}
      />
    </Stack>
  );
}
