import type { RestoreTargetPolicy } from 'src/platform/tauri/storage/storage-bridge';

import React, { useMemo, useState } from 'react';

import Box from '@mui/material/Box';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Checkbox from '@mui/material/Checkbox';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import DialogTitle from '@mui/material/DialogTitle';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

import { useStorageRestore } from '../../hooks/use-storage-restore';

interface StorageRecoveryDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Diálogo de Custódia da Fase 2 (DevOS Node):
 * - Geração, confirmação (3 índices) e rotação da Storage Recovery Key (24 palavras isoladas na SMK).
 * - Exportação e restauração de pacotes `.dvbackup` (`clean` | `replace_storage_only`).
 * - Aviso explícito: a Recovery Key do Storage NÃO recupera carteiras nem DIDs.
 */
export function StorageRecoveryDialog({ open, onClose }: StorageRecoveryDialogProps) {
  const {
    busy,
    error,
    activeSessionId,
    isRotationMode,
    ephemeralWords,
    kitMetadata,
    remoteSessionId,
    remoteAccountHint,
    remoteInspection,
    generateRecoveryKey,
    beginRotation,
    confirmRecoveryKey,
    cancelRecoveryKey,
    exportDvbackup,
    restoreDvbackup,
    beginGoogleDriveRestore,
    beginAsppibraRestore,
    executeRemoteRestore,
    cancelRemoteRestore,
    clearEphemeralState,
  } = useStorageRestore();

  const [tab, setTab] = useState<'key' | 'backup' | 'remote'>('key');
  const [driveConsent, setDriveConsent] = useState(false);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [checkInputs, setCheckInputs] = useState<Record<number, string>>({});
  const [confirmEncryptedOnly, setConfirmEncryptedOnly] = useState(false);
  const [restorePhrase, setRestorePhrase] = useState('');
  const [restorePolicy, setRestorePolicy] = useState<RestoreTargetPolicy>('replace_storage_only');
  const [newMasterPw, setNewMasterPw] = useState('');

  // Seleciona 3 posições fixas determinísticas para confirmação sem expor palavras fora da sessão
  const checkIndices = useMemo(() => (ephemeralWords.length === 24 ? [0, 11, 23] : []), [ephemeralWords.length]);

  const handleClose = () => {
    setMasterPassword('');
    setCheckInputs({});
    setRestorePhrase('');
    setNewMasterPw('');
    setDriveConsent(false);
    setSelectedSnapshotId('');
    void cancelRecoveryKey();
    void cancelRemoteRestore();
    clearEphemeralState();
    onClose();
  };

  const handleGenerate = async (rotation: boolean) => {
    try {
      if (rotation) {
        await beginRotation(masterPassword);
      } else {
        await generateRecoveryKey(masterPassword);
      }
      setMasterPassword('');
      setCheckInputs({});
      toast.info('Anote as 24 palavras fora do computador e confirme os 3 índices solicitados.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao gerar Recovery Key.');
    }
  };

  const handleConfirm = async () => {
    const checks = checkIndices.map((idx) => ({
      index: idx,
      word: (checkInputs[idx] ?? '').trim().toLowerCase(),
    }));
    try {
      const ok = await confirmRecoveryKey(checks);
      if (ok) {
        setCheckInputs({});
        toast.success(
          isRotationMode
            ? 'Rotação da Storage Recovery Key ativada com sucesso.'
            : 'Storage Recovery Key confirmada com sucesso.'
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'As palavras informadas não conferem.');
    }
  };

  const handleExportBackup = async () => {
    try {
      const res = await exportDvbackup(confirmEncryptedOnly);
      if (!res.cancelled && res.exported) {
        toast.success(
          `Backup .dvbackup exportado: ${res.exportedObjectsCount} objeto(s) cifrado(s) (${res.skippedPlainCount} em claro ignorados).`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao exportar .dvbackup.');
    }
  };

  const handleRestoreBackup = async () => {
    try {
      const res = await restoreDvbackup(
        restorePhrase,
        restorePolicy,
        restorePolicy === 'clean' ? newMasterPw : undefined
      );
      setRestorePhrase('');
      setNewMasterPw('');
      if (!res.cancelled && res.restoredVaultId) {
        toast.success(
          `Backup restaurado (${res.restoredFilesCount ?? 0} arquivo(s)).${
            res.markedUnlinkedRestored
              ? ' Vínculos locais desta máquina marcados como UNLINKED_RESTORED.'
              : ''
          }`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao restaurar .dvbackup.');
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Iconify icon="solar:key-bold-duotone" width={22} />
        <span>Recovery Key do Storage & Backup .dvbackup</span>
      </DialogTitle>

      <DialogContent>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab value="key" label="Storage Recovery Key (24 palavras)" />
          <Tab value="backup" label="Exportar / Restaurar .dvbackup" />
          <Tab value="remote" label="Restaurar Google Drive" />
        </Tabs>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {tab === 'remote' ? (
          <Stack spacing={2}>
            <Alert severity="info">
              A restauração remota pré-cofre utiliza apenas o escopo mínimo drive.file. As 24
              palavras permanecem exclusivamente em memória durante a operação.
            </Alert>

            {!remoteSessionId ? (
              <Stack spacing={1.5}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={driveConsent}
                      onChange={(e) => setDriveConsent(e.target.checked)}
                    />
                  }
                  label="Autorizo acesso mínimo (drive.file) para localizar os snapshots .dvss."
                />
                <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
                  <Button
                    variant="contained"
                    disabled={busy || !driveConsent}
                    onClick={async () => {
                      try {
                        const info = await beginGoogleDriveRestore(true);
                        setSelectedSnapshotId(info.snapshotId);
                      } catch (err) {
                        toast.error(
                          err instanceof Error ? err.message : 'Falha ao iniciar restauração remota.'
                        );
                      }
                    }}
                  >
                    Restaurar do Google Drive
                  </Button>
                  <Button
                    variant="outlined"
                    disabled={busy || !driveConsent}
                    onClick={async () => {
                      try {
                        const info = await beginAsppibraRestore(true);
                        setSelectedSnapshotId(info.snapshotId);
                      } catch (err) {
                        toast.error(
                          err instanceof Error
                            ? err.message
                            : 'Falha ao iniciar restauração na ASPPIBRA.'
                        );
                      }
                    }}
                  >
                    Restaurar da ASPPIBRA
                  </Button>
                </Stack>
              </Stack>
            ) : (
              <Stack spacing={2}>
                {remoteInspection && (
                  <Alert severity="warning">
                    {`Conta: ${remoteAccountHint ?? 'Google Drive'} · Vault: ${remoteInspection.vaultId} · Seq #${remoteInspection.snapshotSeq} · Época ${remoteInspection.writerLeaseEpoch} · Dispositivo: ${remoteInspection.writerDeviceHint} · Criado: ${remoteInspection.createdUtc}`}
                  </Alert>
                )}

                {remoteInspection && remoteInspection.candidates.length > 1 && (
                  <TextField
                    select
                    size="small"
                    label="Snapshot candidato"
                    value={selectedSnapshotId || remoteInspection.snapshotId}
                    onChange={(e) => setSelectedSnapshotId(e.target.value)}
                  >
                    {remoteInspection.candidates.map((c) => (
                      <MenuItem key={c.snapshotId} value={c.snapshotId}>
                        {`Seq #${c.snapshotSeq} · Época ${c.writerLeaseEpoch} · ${c.createdUtc}`}
                      </MenuItem>
                    ))}
                  </TextField>
                )}

                <TextField
                  select
                  size="small"
                  label="Política de restauração"
                  value={restorePolicy}
                  onChange={(e) => setRestorePolicy(e.target.value as RestoreTargetPolicy)}
                  disabled={busy}
                >
                  <MenuItem value="replace_storage_only">
                    Substituir apenas Storage (mantém cofre/carteiras atuais)
                  </MenuItem>
                  <MenuItem value="clean">Instalação limpa (criar nova senha mestre)</MenuItem>
                </TextField>

                <TextField
                  size="small"
                  type="password"
                  label="Recovery Key do Storage (24 palavras separadas por espaço)"
                  value={restorePhrase}
                  onChange={(e) => setRestorePhrase(e.target.value)}
                  disabled={busy}
                  autoComplete="off"
                />

                {restorePolicy === 'clean' && (
                  <TextField
                    size="small"
                    type="password"
                    label="Nova senha mestre (mínimo 12 caracteres)"
                    value={newMasterPw}
                    onChange={(e) => setNewMasterPw(e.target.value)}
                    disabled={busy}
                  />
                )}

                <Stack direction="row" spacing={1}>
                  <Button
                    variant="contained"
                    color="warning"
                    disabled={busy || restorePhrase.trim().split(/\s+/).length !== 24}
                    onClick={async () => {
                      try {
                        const res = await executeRemoteRestore(
                          restorePhrase,
                          restorePolicy,
                          restorePolicy === 'clean' ? newMasterPw : undefined,
                          selectedSnapshotId || undefined
                        );
                        setRestorePhrase('');
                        setNewMasterPw('');
                        toast.success(
                          `Restaurado do Google Drive (${res.restoredFilesCount} arquivo(s)).`
                        );
                      } catch (err) {
                        toast.error(
                          err instanceof Error ? err.message : 'Falha ao executar restauração remota.'
                        );
                      }
                    }}
                  >
                    Restaurar do Google Drive
                  </Button>
                  <Button
                    color="inherit"
                    disabled={busy}
                    onClick={() => void cancelRemoteRestore()}
                  >
                    Cancelar Sessão
                  </Button>
                </Stack>
              </Stack>
            )}
          </Stack>
        ) : tab === 'key' ? (
          <Stack spacing={2}>
            <Alert severity="warning">
              Isolamento criptográfico estrito: esta frase de 24 palavras protege e recupera
              exclusivamente os arquivos criptografados do Storage (chave SMK). Ela não concede
              acesso às suas carteiras Web3 nem aos seus DIDs.
            </Alert>

            {!activeSessionId ? (
              <Stack spacing={1.5}>
                <TextField
                  type="password"
                  size="small"
                  label="Confirme sua senha mestre"
                  value={masterPassword}
                  onChange={(e) => setMasterPassword(e.target.value)}
                  disabled={busy}
                />
                <Stack direction="row" spacing={1}>
                  <Button
                    variant="contained"
                    disabled={busy || masterPassword.length < 1}
                    onClick={() => void handleGenerate(false)}
                    startIcon={<Iconify icon="solar:shield-check-bold-duotone" width={16} />}
                  >
                    Gerar Recovery Key
                  </Button>
                  <Button
                    variant="outlined"
                    color="warning"
                    disabled={busy || masterPassword.length < 1}
                    onClick={() => void handleGenerate(true)}
                    startIcon={<Iconify icon="solar:restart-bold-duotone" width={16} />}
                  >
                    Rotacionar Chave
                  </Button>
                </Stack>
              </Stack>
            ) : (
              <Stack spacing={2}>
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 1.5,
                    border: '1px solid',
                    borderColor: 'divider',
                    display: 'grid',
                    gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' },
                    gap: 1,
                  }}
                >
                  {ephemeralWords.map((word, index) => (
                    <Chip
                      key={`${index}-${word.length}`}
                      label={`${index + 1}. ${word}`}
                      variant="outlined"
                      sx={{ justifyContent: 'flex-start', fontWeight: 600 }}
                    />
                  ))}
                </Box>

                {kitMetadata && (
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {`KDF: ${kitMetadata.kdf} · Cifra: ${kitMetadata.cipher} · Expiração da sessão em RAM: ${Math.round(kitMetadata.ttlSeconds / 60)} min`}
                  </Typography>
                )}

                <Typography variant="subtitle2">
                  Confirme as palavras nas posições indicadas para concluir:
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  {checkIndices.map((idx) => (
                    <TextField
                      key={idx}
                      size="small"
                      label={`Palavra ${idx + 1}`}
                      value={checkInputs[idx] ?? ''}
                      onChange={(e) =>
                        setCheckInputs((prev) => ({ ...prev, [idx]: e.target.value }))
                      }
                      disabled={busy}
                      autoComplete="off"
                    />
                  ))}
                </Stack>

                <Stack direction="row" spacing={1}>
                  <Button
                    variant="contained"
                    disabled={busy || checkIndices.some((i) => !(checkInputs[i] ?? '').trim())}
                    onClick={() => void handleConfirm()}
                  >
                    Confirmar e Ativar
                  </Button>
                  <Button
                    variant="text"
                    color="inherit"
                    onClick={() => void cancelRecoveryKey()}
                    disabled={busy}
                  >
                    Cancelar
                  </Button>
                </Stack>
              </Stack>
            )}
          </Stack>
        ) : (
          <Stack spacing={3}>
            <Box sx={{ p: 2, borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="subtitle1" sx={{ mb: 1, fontWeight: 700 }}>
                Exportar Pacote Local de Custódia (.dvbackup)
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
                O pacote TAR PAX inclui apenas o catálogo SQLCipher e objetos criptografados
                (.devosenc). Arquivos em claro (PLAIN_MANAGED) não entram neste pacote.
              </Typography>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={confirmEncryptedOnly}
                    onChange={(e) => setConfirmEncryptedOnly(e.target.checked)}
                  />
                }
                label="Confirmo que apenas itens criptografados serão exportados no .dvbackup."
              />
              <Box sx={{ mt: 1 }}>
                <Button
                  variant="contained"
                  disabled={busy || !confirmEncryptedOnly}
                  onClick={() => void handleExportBackup()}
                  startIcon={<Iconify icon="solar:export-bold" width={16} />}
                >
                  Exportar .dvbackup
                </Button>
              </Box>
            </Box>

            <Box sx={{ p: 2, borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="subtitle1" sx={{ mb: 1, fontWeight: 700 }}>
                Restaurar Pacote .dvbackup
              </Typography>
              <Stack spacing={1.5}>
                <TextField
                  select
                  size="small"
                  label="Política de restauração"
                  value={restorePolicy}
                  onChange={(e) => setRestorePolicy(e.target.value as RestoreTargetPolicy)}
                  disabled={busy}
                >
                  <MenuItem value="replace_storage_only">
                    Substituir apenas Storage (mantém cofre/carteiras atuais)
                  </MenuItem>
                  <MenuItem value="clean">Instalação limpa (criar nova senha mestre)</MenuItem>
                </TextField>

                <TextField
                  size="small"
                  type="password"
                  label="Recovery Key do Storage (24 palavras separadas por espaço)"
                  value={restorePhrase}
                  onChange={(e) => setRestorePhrase(e.target.value)}
                  disabled={busy}
                  autoComplete="off"
                />

                {restorePolicy === 'clean' && (
                  <TextField
                    size="small"
                    type="password"
                    label="Nova senha mestre (mínimo 12 caracteres)"
                    value={newMasterPw}
                    onChange={(e) => setNewMasterPw(e.target.value)}
                    disabled={busy}
                  />
                )}

                <Box>
                  <Button
                    variant="outlined"
                    color="warning"
                    disabled={busy || restorePhrase.trim().split(/\s+/).length !== 24}
                    onClick={() => void handleRestoreBackup()}
                    startIcon={<Iconify icon="solar:import-bold-duotone" width={16} />}
                  >
                    Selecionar e Restaurar .dvbackup
                  </Button>
                </Box>
              </Stack>
            </Box>
          </Stack>
        )}
      </DialogContent>

      <DialogActions>
        <Button onClick={handleClose}>Fechar</Button>
      </DialogActions>
    </Dialog>
  );
}
