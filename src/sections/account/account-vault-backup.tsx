import type { VaultBackupNativeResponse } from 'src/platform/tauri/contracts/vault-contracts';

import React, { useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Checkbox from '@mui/material/Checkbox';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import DialogTitle from '@mui/material/DialogTitle';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import InputAdornment from '@mui/material/InputAdornment';
import FormControlLabel from '@mui/material/FormControlLabel';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

import {
  formatBackupByteSize,
  BACKUP_FILE_EXTENSION,
  MANIFEST_FILE_EXTENSION,
  resolveVaultBackupError,
} from './vault-backup-helpers';

// ----------------------------------------------------------------------

const isCockpitEdition = import.meta.env.MODE === 'cockpit';
const EDITION_LABEL = isCockpitEdition ? 'DevOS Cockpit' : 'DevOS Node';
const MAX_PASSWORD_INPUT_LENGTH = 128;

export type ExportVaultBackupHandler = (
  masterPassword: string
) => Promise<VaultBackupNativeResponse>;

export type RestoreVaultBackupHandler = (
  masterPassword: string,
  backupPassword?: string
) => Promise<VaultBackupNativeResponse>;

type BackupDialogMode = 'export' | 'restore' | null;

type LastExportSummary = {
  bytes: number;
  exportedAtIso: string;
};

type Props = {
  isVaultLocked?: boolean;
  isDesktopRuntime?: boolean;
  isActive?: boolean;
  onExportBackup?: ExportVaultBackupHandler;
  onRestoreBackup?: RestoreVaultBackupHandler;
  onAfterRestore?: () => Promise<void> | void;
};

// ----------------------------------------------------------------------

export function AccountVaultBackup({
  isVaultLocked = false,
  isDesktopRuntime = true,
  isActive = true,
  onExportBackup,
  onRestoreBackup,
  onAfterRestore,
}: Props) {
  const [dialogMode, setDialogMode] = useState<BackupDialogMode>(null);
  const [masterPassword, setMasterPassword] = useState('');
  const [backupPassword, setBackupPassword] = useState('');
  const [useDifferentBackupPassword, setUseDifferentBackupPassword] = useState(false);
  const [showMasterPassword, setShowMasterPassword] = useState(false);
  const [showBackupPassword, setShowBackupPassword] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [rateLimitSeconds, setRateLimitSeconds] = useState(0);
  const [lastExportSummary, setLastExportSummary] = useState<LastExportSummary | null>(null);

  const clearDialogSecrets = useCallback(() => {
    setMasterPassword('');
    setBackupPassword('');
    setUseDifferentBackupPassword(false);
    setShowMasterPassword(false);
    setShowBackupPassword(false);
    setConfirmReplace(false);
    setDialogError(null);
  }, []);

  const closeDialog = useCallback(() => {
    if (submitting) {
      return;
    }
    clearDialogSecrets();
    setDialogMode(null);
  }, [clearDialogSecrets, submitting]);

  // Limpeza imediata de credenciais ao sair da aba ou ao trancar o cofre durante exportação
  useEffect(() => {
    if (!isActive) {
      clearDialogSecrets();
      setDialogMode(null);
    }
  }, [isActive, clearDialogSecrets]);

  useEffect(() => {
    if (isVaultLocked && dialogMode === 'export') {
      clearDialogSecrets();
      setDialogMode(null);
    }
  }, [isVaultLocked, dialogMode, clearDialogSecrets]);

  // Limpeza no unmount
  useEffect(
    () => () => {
      clearDialogSecrets();
    },
    [clearDialogSecrets]
  );

  // Contagem regressiva em tempo real do StepUpLimiter
  useEffect(() => {
    if (rateLimitSeconds <= 0) {
      return undefined;
    }

    const timer = setInterval(() => {
      setRateLimitSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, [rateLimitSeconds]);

  const canExport =
    isDesktopRuntime && !isVaultLocked && Boolean(onExportBackup) && rateLimitSeconds <= 0;
  const canRestore = isDesktopRuntime && Boolean(onRestoreBackup) && rateLimitSeconds <= 0;

  const handleOpenDialog = (mode: 'export' | 'restore') => {
    clearDialogSecrets();
    setDialogMode(mode);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dialogMode || submitting) {
      return;
    }

    if (rateLimitSeconds > 0) {
      setDialogError(`Aguarde ${rateLimitSeconds}s antes de tentar novamente.`);
      return;
    }

    if (!masterPassword) {
      setDialogError('Informe a senha mestre atual do cofre para confirmar a operação.');
      return;
    }

    if (dialogMode === 'export') {
      if (!onExportBackup || !isDesktopRuntime || isVaultLocked) {
        setDialogError('O cofre precisa estar desbloqueado no aplicativo Desktop para exportar.');
        return;
      }

      setSubmitting(true);
      setDialogError(null);

      try {
        const result = await onExportBackup(masterPassword);
        if (result.cancelled) {
          clearDialogSecrets();
          setDialogMode(null);
          toast.info('Exportação de backup cancelada.');
          return;
        }

        const exportedBytes = Number(result.bytes) || 0;
        setLastExportSummary({
          bytes: exportedBytes,
          exportedAtIso: new Date().toISOString(),
        });
        clearDialogSecrets();
        setDialogMode(null);
        toast.success(
          `Backup criptografado exportado (${formatBackupByteSize(exportedBytes)}) junto com o manifesto ${MANIFEST_FILE_EXTENSION}.`
        );
      } catch (err: unknown) {
        setShowMasterPassword(false);
        const resolved = resolveVaultBackupError(err, 'export');
        if (resolved.kind === 'rate_limited' && resolved.retryAfterSeconds) {
          setRateLimitSeconds(resolved.retryAfterSeconds);
        }
        setDialogError(resolved.message);
        toast.error(resolved.message);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Restauração do cofre
    if (!onRestoreBackup || !isDesktopRuntime) {
      setDialogError('A restauração exige execução nativa no aplicativo Desktop.');
      return;
    }

    if (!confirmReplace) {
      setDialogError('Confirme explicitamente que deseja substituir o cofre local ativo.');
      return;
    }

    const effectiveBackupPassword =
      useDifferentBackupPassword && backupPassword.trim().length > 0 ? backupPassword : undefined;

    setSubmitting(true);
    setDialogError(null);

    try {
      const result = await onRestoreBackup(masterPassword, effectiveBackupPassword);
      if (result.cancelled) {
        clearDialogSecrets();
        setDialogMode(null);
        toast.info('Restauração de backup cancelada.');
        return;
      }

      clearDialogSecrets();
      setDialogMode(null);
      toast.success('Cofre restaurado com sucesso! A sessão foi bloqueada por segurança.');
      await onAfterRestore?.();
    } catch (err: unknown) {
      setShowMasterPassword(false);
      setShowBackupPassword(false);
      const resolved = resolveVaultBackupError(err, 'restore');
      if (resolved.kind === 'rate_limited' && resolved.retryAfterSeconds) {
        setRateLimitSeconds(resolved.retryAfterSeconds);
      }
      setDialogError(resolved.message);
      toast.error(resolved.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card sx={{ p: 4, borderRadius: 2 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', mb: 2 }}
        >
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Iconify
              icon="solar:database-bold-duotone"
              width={24}
              sx={{ color: 'primary.main', flexShrink: 0 }}
            />
            <Typography variant="h6" sx={{ fontWeight: 800 }}>
              Backup e Restauração do Cofre
            </Typography>
          </Stack>

          <Chip
            label={`AEAD V3 • ${BACKUP_FILE_EXTENSION}`}
            size="small"
            color="primary"
            variant="outlined"
            sx={{ fontWeight: 700, fontFamily: 'var(--font-monospace)', alignSelf: { xs: 'flex-start', sm: 'center' } }}
          />
        </Stack>

        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          Exporte um snapshot integralmente criptografado (<strong>{BACKUP_FILE_EXTENSION}</strong>
          ) acompanhado do manifesto autenticado obrigatório (
          <strong>{MANIFEST_FILE_EXTENSION}</strong>) usando o seletor nativo do sistema
          operacional. Na restauração, a sessão do {EDITION_LABEL} é trancada automaticamente.
        </Typography>

        {!isDesktopRuntime && (
          <Alert severity="info" sx={{ mb: 3 }}>
            Modo Pré-visualização Web — a exportação e restauração criptográfica do cofre operam
            exclusivamente no aplicativo Desktop nativo ({EDITION_LABEL} / Tauri v2).
          </Alert>
        )}

        {isDesktopRuntime && isVaultLocked && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            O cofre criptográfico está bloqueado. Desbloqueie a sessão para exportar um novo backup.
            A restauração autenticada permanece disponível mediante senha mestre.
          </Alert>
        )}

        {rateLimitSeconds > 0 && (
          <Alert severity="error" sx={{ mb: 3 }}>
            Proteção anti-força bruta ativa (Step-Up). Aguarde <strong>{rateLimitSeconds}s</strong>{' '}
            para tentar novamente.
          </Alert>
        )}

        {lastExportSummary && (
          <Alert severity="success" sx={{ mb: 3 }}>
            Último backup exportado nesta sessão em{' '}
            <strong>{new Date(lastExportSummary.exportedAtIso).toLocaleString()}</strong> (
            <strong>{formatBackupByteSize(lastExportSummary.bytes)}</strong>) — mantenha o arquivo{' '}
            <strong>{BACKUP_FILE_EXTENSION}</strong> e o manifesto{' '}
            <strong>{MANIFEST_FILE_EXTENSION}</strong> sempre juntos na mesma pasta.
          </Alert>
        )}

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          sx={{ justifyContent: 'flex-end' }}
        >
          <Button
            type="button"
            variant="outlined"
            color="warning"
            size="large"
            disabled={!canRestore}
            startIcon={<Iconify icon="solar:import-bold-duotone" />}
            onClick={() => handleOpenDialog('restore')}
            sx={{ fontWeight: 800 }}
          >
            Restaurar Backup
          </Button>

          <Button
            type="button"
            variant="contained"
            color="primary"
            size="large"
            disabled={!canExport}
            startIcon={<Iconify icon="solar:download-square-bold-duotone" />}
            onClick={() => handleOpenDialog('export')}
            sx={{ px: 3, fontWeight: 800 }}
          >
            Exportar Backup Criptografado
          </Button>
        </Stack>
      </Card>

      <Dialog
        open={Boolean(dialogMode)}
        onClose={closeDialog}
        maxWidth="sm"
        fullWidth
      >
        <Box component="form" onSubmit={handleSubmit}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {dialogMode === 'export'
              ? 'Exportar Backup Criptografado do Cofre'
              : 'Restaurar Cofre a partir de Backup'}
          </DialogTitle>

          <DialogContent sx={{ pt: 1 }}>
            <Stack spacing={2.5} sx={{ mt: 0.5 }}>
              {dialogMode === 'export' ? (
                <Alert severity="info">
                  Após confirmar sua senha mestre, o sistema operacional abrirá a janela nativa para
                  você escolher onde salvar o arquivo <strong>{BACKUP_FILE_EXTENSION}</strong>. O
                  manifesto autenticado <strong>{MANIFEST_FILE_EXTENSION}</strong> será gravado
                  automaticamente ao lado dele.
                </Alert>
              ) : (
                <Alert severity="warning">
                  A restauração substituirá o banco local atual pelo backup selecionado (exige o
                  par <strong>{BACKUP_FILE_EXTENSION}</strong> +{' '}
                  <strong>{MANIFEST_FILE_EXTENSION}</strong> na mesma pasta) e{' '}
                  <strong>trancará o cofre automaticamente</strong> ao concluir.
                </Alert>
              )}

              {dialogError && <Alert severity="error">{dialogError}</Alert>}

              <TextField
                fullWidth
                autoFocus
                required
                disabled={submitting}
                type={showMasterPassword ? 'text' : 'password'}
                label={
                  dialogMode === 'export'
                    ? 'Senha Mestre do Cofre'
                    : 'Senha Mestre do Cofre Atual'
                }
                autoComplete="current-password"
                value={masterPassword}
                onChange={(event) => setMasterPassword(event.target.value)}
                slotProps={{
                  htmlInput: {
                    spellCheck: false,
                    autoCorrect: 'off',
                    autoCapitalize: 'none',
                    maxLength: MAX_PASSWORD_INPUT_LENGTH,
                  },
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          type="button"
                          edge="end"
                          disabled={submitting}
                          aria-label={
                            showMasterPassword ? 'Ocultar senha mestre' : 'Mostrar senha mestre'
                          }
                          aria-pressed={showMasterPassword}
                          onClick={() => setShowMasterPassword((prev) => !prev)}
                        >
                          <Iconify
                            icon={
                              showMasterPassword
                                ? 'solar:eye-bold-duotone'
                                : 'solar:eye-closed-bold-duotone'
                            }
                          />
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />

              {dialogMode === 'restore' && (
                <>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={useDifferentBackupPassword}
                        disabled={submitting}
                        onChange={(_, checked) => {
                          setUseDifferentBackupPassword(checked);
                          if (!checked) {
                            setBackupPassword('');
                            setShowBackupPassword(false);
                          }
                        }}
                      />
                    }
                    label={
                      <Typography variant="body2">
                        O backup foi criado com uma senha mestre diferente da atual
                      </Typography>
                    }
                  />

                  {useDifferentBackupPassword && (
                    <TextField
                      fullWidth
                      disabled={submitting}
                      type={showBackupPassword ? 'text' : 'password'}
                      label="Senha do Backup (.devosvault)"
                      autoComplete="off"
                      value={backupPassword}
                      onChange={(event) => setBackupPassword(event.target.value)}
                      slotProps={{
                        htmlInput: {
                          spellCheck: false,
                          autoCorrect: 'off',
                          autoCapitalize: 'none',
                          maxLength: MAX_PASSWORD_INPUT_LENGTH,
                        },
                        input: {
                          endAdornment: (
                            <InputAdornment position="end">
                              <IconButton
                                type="button"
                                edge="end"
                                disabled={submitting}
                                aria-label={
                                  showBackupPassword
                                    ? 'Ocultar senha do backup'
                                    : 'Mostrar senha do backup'
                                }
                                aria-pressed={showBackupPassword}
                                onClick={() => setShowBackupPassword((prev) => !prev)}
                              >
                                <Iconify
                                  icon={
                                    showBackupPassword
                                      ? 'solar:eye-bold-duotone'
                                      : 'solar:eye-closed-bold-duotone'
                                  }
                                />
                              </IconButton>
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  )}

                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={confirmReplace}
                        disabled={submitting}
                        color="warning"
                        onChange={(_, checked) => setConfirmReplace(checked)}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        Confirmo que desejo substituir o cofre local ativo e trancar a sessão após a
                        restauração.
                      </Typography>
                    }
                  />
                </>
              )}
            </Stack>
          </DialogContent>

          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button
              type="button"
              variant="outlined"
              color="inherit"
              disabled={submitting}
              onClick={closeDialog}
            >
              Cancelar
            </Button>

            <Button
              type="submit"
              variant="contained"
              color={dialogMode === 'export' ? 'primary' : 'warning'}
              disabled={
                submitting ||
                rateLimitSeconds > 0 ||
                !masterPassword ||
                (dialogMode === 'restore' && !confirmReplace)
              }
              sx={{ fontWeight: 800, px: 3 }}
            >
              {submitting
                ? dialogMode === 'export'
                  ? 'Exportando...'
                  : 'Restaurando...'
                : rateLimitSeconds > 0
                  ? `Aguarde ${rateLimitSeconds}s`
                  : dialogMode === 'export'
                    ? 'Selecionar Destino e Exportar'
                    : 'Selecionar Backup e Restaurar'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}

export default AccountVaultBackup;
