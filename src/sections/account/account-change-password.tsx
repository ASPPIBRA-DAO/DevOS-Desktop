import type {
  ExportVaultBackupHandler,
  RestoreVaultBackupHandler,
} from './account-vault-backup';

import * as z from 'zod';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import React, { useMemo, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';

import { IpcError } from 'src/platform/tauri/contracts/ipc-errors';
import { NativeIpcTimeoutError } from 'src/platform/tauri/core/invoke';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';
import { Form, Field } from 'src/shared/components/hook-form';

import { AccountVaultBackup } from './account-vault-backup';

// ----------------------------------------------------------------------
// Constantes e Helpers Puros (Paridade 1:1 com vault_commands.rs & step_up.rs)
// ----------------------------------------------------------------------

const isCockpitEdition = import.meta.env.MODE === 'cockpit';
const EDITION_LABEL = isCockpitEdition ? 'DevOS Cockpit' : 'DevOS Node';

export const MIN_PASSWORD_LENGTH = 15;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_PASSWORD_UTF8_BYTES = 512;

const INVISIBLE_MARGINAL_CODEPOINTS = new Set<string>([
  '\uFEFF', // BOM
  '\u200B', // Zero-Width Space
  '\u200C', // Zero-Width Non-Joiner
  '\u200D', // Zero-Width Joiner
  '\u2060', // Word Joiner
  '\u00A0', // Non-Breaking Space
]);

function isMarginalWhitespaceChar(char: string): boolean {
  return /^\s$/u.test(char) || INVISIBLE_MARGINAL_CODEPOINTS.has(char);
}

export function countCharacters(value: string): number {
  return Array.from(value).length;
}

export function countUtf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * Rejeita espaços e caracteres invisíveis no início ou no fim da senha,
 * preservando espaços internos legítimos em frases-senha (NIST SP 800-63B).
 */
export function hasMarginalWhitespaceOrInvisible(value: string): boolean {
  if (!value) return false;
  const codePoints = Array.from(value);
  if (codePoints.length === 0) return false;

  const first = codePoints[0];
  const last = codePoints[codePoints.length - 1];
  return isMarginalWhitespaceChar(first) || isMarginalWhitespaceChar(last);
}

/**
 * Rejeita caracteres de controle ASCII (0x00–0x1F e 0x7F) sem usar regex de controle.
 */
export function hasAsciiControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export type PasswordStrengthLevel = 'empty' | 'weak' | 'adequate' | 'strong' | 'institutional';

export type PasswordStrengthEvaluation = {
  chars: number;
  utf8Bytes: number;
  progress: number;
  level: PasswordStrengthLevel;
  label: string;
  color: 'inherit' | 'error' | 'warning' | 'info' | 'success';
  hasMarginalWhitespace: boolean;
  hasControlChars: boolean;
  exceedsLimit: boolean;
};

export function evaluatePasswordStrength(password: string): PasswordStrengthEvaluation {
  const chars = countCharacters(password);
  const utf8Bytes = countUtf8Bytes(password);
  const hasMarginalWhitespace = hasMarginalWhitespaceOrInvisible(password);
  const hasControlChars = hasAsciiControlCharacters(password);
  const exceedsLimit = chars > MAX_PASSWORD_LENGTH || utf8Bytes > MAX_PASSWORD_UTF8_BYTES;

  if (chars === 0) {
    return {
      chars: 0,
      utf8Bytes: 0,
      progress: 0,
      level: 'empty',
      label: `Mínimo de ${MIN_PASSWORD_LENGTH} caracteres (frases-senha com espaços internos são recomendadas).`,
      color: 'inherit',
      hasMarginalWhitespace: false,
      hasControlChars: false,
      exceedsLimit: false,
    };
  }

  if (exceedsLimit) {
    return {
      chars,
      utf8Bytes,
      progress: 100,
      level: 'weak',
      label: `Limite excedido (máx. ${MAX_PASSWORD_LENGTH} caracteres / ${MAX_PASSWORD_UTF8_BYTES} bytes UTF-8).`,
      color: 'error',
      hasMarginalWhitespace,
      hasControlChars,
      exceedsLimit,
    };
  }

  if (hasControlChars) {
    return {
      chars,
      utf8Bytes,
      progress: 25,
      level: 'weak',
      label: 'Caracteres de controle ou quebras de linha não são permitidos.',
      color: 'error',
      hasMarginalWhitespace,
      hasControlChars,
      exceedsLimit,
    };
  }

  if (hasMarginalWhitespace) {
    return {
      chars,
      utf8Bytes,
      progress: 30,
      level: 'weak',
      label: 'Remova espaços ou caracteres invisíveis no início ou no fim da senha.',
      color: 'error',
      hasMarginalWhitespace,
      hasControlChars,
      exceedsLimit,
    };
  }

  if (chars < MIN_PASSWORD_LENGTH) {
    const progress = Math.min(35, Math.max(8, Math.round((chars / MIN_PASSWORD_LENGTH) * 35)));
    return {
      chars,
      utf8Bytes,
      progress,
      level: 'weak',
      label: `Insuficiente — adicione pelo menos mais ${MIN_PASSWORD_LENGTH - chars} caractere(s).`,
      color: 'error',
      hasMarginalWhitespace,
      hasControlChars,
      exceedsLimit,
    };
  }

  if (chars <= 19) {
    return {
      chars,
      utf8Bytes,
      progress: 60,
      level: 'adequate',
      label: 'Adequada — atende ao requisito mínimo NIST SP 800-63B.',
      color: 'warning',
      hasMarginalWhitespace,
      hasControlChars,
      exceedsLimit,
    };
  }

  if (chars <= 27) {
    return {
      chars,
      utf8Bytes,
      progress: 82,
      level: 'strong',
      label: 'Forte — excelente extensão contra ataques offline.',
      color: 'info',
      hasMarginalWhitespace,
      hasControlChars,
      exceedsLimit,
    };
  }

  return {
    chars,
    utf8Bytes,
    progress: 100,
    level: 'institutional',
    label: 'Institucional — frase-senha de alta entropia criptográfica.',
    color: 'success',
    hasMarginalWhitespace,
    hasControlChars,
    exceedsLimit,
  };
}

export type PasswordRotationErrorKind =
  | 'rate_limited'
  | 'validation'
  | 'vault_locked'
  | 'uninitialized'
  | 'unsupported_runtime'
  | 'invalid_credentials'
  | 'storage'
  | 'timeout'
  | 'unknown';

export type PasswordRotationErrorResolution = {
  kind: PasswordRotationErrorKind;
  message: string;
  retryAfterSeconds?: number;
};

function extractInspectionText(error: unknown): {
  name: string;
  code: string;
  text: string;
} {
  if (typeof error === 'string') {
    return { name: '', code: '', text: error.slice(0, 2048) };
  }

  if (error instanceof IpcError) {
    return {
      name: error.name,
      code: error.code,
      text: `${error.technicalMessage} ${error.userMessage}`.slice(0, 2048),
    };
  }

  if (error instanceof Error) {
    const maybeCode =
      typeof (error as { code?: unknown }).code === 'string'
        ? ((error as { code?: string }).code ?? '')
        : '';
    return {
      name: error.name || '',
      code: maybeCode,
      text: (error.message || '').slice(0, 2048),
    };
  }

  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    const name = typeof record.name === 'string' ? record.name : '';
    const code = typeof record.code === 'string' ? record.code : '';
    const msg = typeof record.message === 'string' ? record.message : '';
    const tech = typeof record.technicalMessage === 'string' ? record.technicalMessage : '';
    return {
      name,
      code,
      text: `${tech} ${msg}`.slice(0, 2048),
    };
  }

  return { name: '', code: '', text: '' };
}

/**
 * Classifica erros de rotação de senha mestre sem jamais expor payloads brutos ou segredos.
 */
export function resolvePasswordRotationError(error: unknown): PasswordRotationErrorResolution {
  if (error instanceof NativeIpcTimeoutError) {
    return {
      kind: 'timeout',
      message:
        'A operação criptográfica excedeu o tempo limite de resposta. Verifique o estado do cofre antes de tentar novamente.',
    };
  }

  const { name, code, text } = extractInspectionText(error);

  if (name === 'NativeIpcTimeoutError' || /timeout|excedeu o limite/i.test(text)) {
    return {
      kind: 'timeout',
      message:
        'A operação criptográfica excedeu o tempo limite de resposta. Verifique o estado do cofre antes de tentar novamente.',
    };
  }

  if (/VAULT_ERR_RATE_LIMITED/i.test(text)) {
    const match = /aguarde\s+(\d+)\s*s/i.exec(text);
    const parsed = match ? Number.parseInt(match[1], 10) : 30;
    const retryAfterSeconds = Number.isFinite(parsed)
      ? Math.min(900, Math.max(1, parsed))
      : 30;

    return {
      kind: 'rate_limited',
      retryAfterSeconds,
      message: `Limite de tentativas atingido por proteção anti-força bruta. Aguarde ${retryAfterSeconds}s antes de tentar novamente.`,
    };
  }

  if (/VAULT_ERR_MARGINAL_WHITESPACE/i.test(text)) {
    return {
      kind: 'validation',
      message:
        'A nova senha mestre não pode conter espaços ou caracteres invisíveis no início ou no fim.',
    };
  }

  if (/VAULT_ERR_INVALID_LENGTH/i.test(text)) {
    return {
      kind: 'validation',
      message: `A senha mestre deve respeitar os limites de ${MIN_PASSWORD_LENGTH} a ${MAX_PASSWORD_LENGTH} caracteres (máx. ${MAX_PASSWORD_UTF8_BYTES} bytes UTF-8).`,
    };
  }

  if (
    code === 'PERMISSION_DENIED_ERROR' ||
    /acesso negado|cofre precisa estar desbloqueado|VAULT_LOCKED/i.test(text)
  ) {
    return {
      kind: 'vault_locked',
      message:
        'O cofre criptográfico está bloqueado. Desbloqueie sua sessão antes de rotacionar a senha mestre.',
    };
  }

  if (/n[aã]o inicializado|(?:n[aã]o|ou)\s+migrado/i.test(text)) {
    return {
      kind: 'uninitialized',
      message:
        'O cofre criptográfico local ainda não foi inicializado ou migrado neste dispositivo.',
    };
  }

  if (/ambiente n[aã]o suportado|tauri v2/i.test(text)) {
    return {
      kind: 'unsupported_runtime',
      message: `A rotação da senha mestre exige execução nativa no aplicativo Desktop (${EDITION_LABEL} / Tauri v2).`,
    };
  }

  if (/senha mestre (?:atual )?incorreta|InvalidPassword/i.test(text)) {
    return {
      kind: 'invalid_credentials',
      message: 'A senha mestre atual informada está incorreta.',
    };
  }

  if (
    code === 'STORAGE_ERROR' ||
    /VAULT_STORAGE_ERR|VAULT_ERR_STORAGE|STORAGE_ERROR/i.test(text)
  ) {
    return {
      kind: 'storage',
      message:
        'Falha ao persistir o novo cabeçalho no armazenamento seguro local. Nenhuma alteração parcial foi aplicada.',
    };
  }

  return {
    kind: 'unknown',
    message:
      'Não foi possível concluir a rotação da senha mestre no cofre seguro. Verifique sua sessão e tente novamente.',
  };
}

// ----------------------------------------------------------------------
// Schema Zod Estrito (NIST SP 800-63B + Limites Argon2id / UTF-8)
// ----------------------------------------------------------------------

export const ChangePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, {
        message: 'Informe sua senha atual.',
      })
      .refine((value) => countCharacters(value) <= MAX_PASSWORD_LENGTH, {
        message: `A senha atual não pode ultrapassar ${MAX_PASSWORD_LENGTH} caracteres.`,
      })
      .refine((value) => countUtf8Bytes(value) <= MAX_PASSWORD_UTF8_BYTES, {
        message: `A senha atual não pode ultrapassar ${MAX_PASSWORD_UTF8_BYTES} bytes UTF-8.`,
      }),

    newPassword: z
      .string()
      .refine((value) => countCharacters(value) >= MIN_PASSWORD_LENGTH, {
        message: `A nova senha deve possuir pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      })
      .refine((value) => countCharacters(value) <= MAX_PASSWORD_LENGTH, {
        message: `A nova senha não pode ultrapassar ${MAX_PASSWORD_LENGTH} caracteres.`,
      })
      .refine((value) => countUtf8Bytes(value) <= MAX_PASSWORD_UTF8_BYTES, {
        message: `A nova senha não pode ultrapassar ${MAX_PASSWORD_UTF8_BYTES} bytes UTF-8.`,
      })
      .refine((value) => !hasAsciiControlCharacters(value), {
        message: 'A nova senha não pode conter caracteres de controle ou quebras de linha.',
      })
      .refine((value) => !hasMarginalWhitespaceOrInvisible(value), {
        message:
          'A nova senha não pode conter espaços ou caracteres invisíveis no início ou no fim.',
      }),

    confirmNewPassword: z.string().min(1, {
      message: 'Confirme sua nova senha.',
    }),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword !== data.confirmNewPassword) {
      ctx.addIssue({
        code: 'custom',
        message: 'As senhas não coincidem.',
        path: ['confirmNewPassword'],
      });
    }

    if (data.currentPassword && data.newPassword === data.currentPassword) {
      ctx.addIssue({
        code: 'custom',
        message: 'A nova senha deve ser diferente da senha atual.',
        path: ['newPassword'],
      });
    }
  });

export type ChangePasswordForm = z.infer<typeof ChangePasswordSchema>;

export type ChangePasswordPayload = {
  currentPassword: string;
  newPassword: string;
};

export type ChangePasswordHandler = (payload: ChangePasswordPayload) => Promise<void>;

// ----------------------------------------------------------------------

export type SecuritySession = {
  id: string;
  deviceName: string;
  lastActiveAt: string;
  isCurrent: boolean;
};

type Props = {
  onChangePassword?: ChangePasswordHandler;
  sessions?: SecuritySession[];
  onRevokeSession?: (sessionId: string) => Promise<void>;
  onConfigureBiometrics?: () => Promise<void>;
  onLockVault?: () => Promise<void>;
  onExportBackup?: ExportVaultBackupHandler;
  onRestoreBackup?: RestoreVaultBackupHandler;
  onAfterRestore?: () => Promise<void> | void;
  isVaultLocked?: boolean;
  isDesktopRuntime?: boolean;
  isActive?: boolean;
};

const EMPTY_FORM_VALUES: ChangePasswordForm = {
  currentPassword: '',
  newPassword: '',
  confirmNewPassword: '',
};

// ----------------------------------------------------------------------

type PasswordFieldProps = {
  name: keyof ChangePasswordForm;
  label: string;
  autoComplete: string;
  visible: boolean;
  disabled?: boolean;
  onToggle: () => void;
  helperText?: string;
};

function PasswordField({
  name,
  label,
  autoComplete,
  visible,
  disabled = false,
  onToggle,
  helperText,
}: PasswordFieldProps) {
  return (
    <Field.Text
      name={name}
      label={label}
      type={visible ? 'text' : 'password'}
      autoComplete={autoComplete}
      disabled={disabled}
      helperText={helperText}
      slotProps={{
        htmlInput: {
          spellCheck: false,
          autoCorrect: 'off',
          autoCapitalize: 'none',
          maxLength: MAX_PASSWORD_LENGTH,
        },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                type="button"
                edge="end"
                disabled={disabled}
                aria-label={visible ? `Ocultar ${label}` : `Mostrar ${label}`}
                aria-pressed={visible}
                onClick={onToggle}
              >
                <Iconify
                  icon={visible ? 'solar:eye-bold-duotone' : 'solar:eye-closed-bold-duotone'}
                />
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

// ----------------------------------------------------------------------

function formatLastActive(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Data indisponível';
  }

  return date.toLocaleString();
}

// ----------------------------------------------------------------------

export function AccountChangePassword({
  onChangePassword,
  sessions,
  onRevokeSession,
  onConfigureBiometrics,
  onLockVault,
  onExportBackup,
  onRestoreBackup,
  onAfterRestore,
  isVaultLocked = false,
  isDesktopRuntime = true,
  isActive = true,
}: Props) {
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [rateLimitSeconds, setRateLimitSeconds] = useState(0);
  const [rotationFeedback, setRotationFeedback] = useState<{
    severity: 'success' | 'error';
    message: string;
  } | null>(null);

  const [lockingVault, setLockingVault] = useState(false);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [configuringBiometrics, setConfiguringBiometrics] = useState(false);

  // --------------------------------------------------------------------

  const methods = useForm<ChangePasswordForm>({
    resolver: zodResolver(ChangePasswordSchema),
    defaultValues: EMPTY_FORM_VALUES,
    mode: 'onBlur',
  });

  const {
    reset,
    control,
    setFocus,
    handleSubmit,
    formState: { isSubmitting },
  } = methods;

  const watchedNewPassword = useWatch({
    control,
    name: 'newPassword',
  });

  const passwordStrength = useMemo(
    () => evaluatePasswordStrength(watchedNewPassword || ''),
    [watchedNewPassword]
  );

  const clearSensitiveFormState = useCallback(() => {
    reset(EMPTY_FORM_VALUES);
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
  }, [reset]);

  // Higieniza credenciais ao trancar cofre ou ao sair da aba ativa (display: none)
  useEffect(() => {
    if (isVaultLocked || !isActive) {
      clearSensitiveFormState();
      if (isVaultLocked) {
        setRotationFeedback(null);
      }
    }
  }, [isVaultLocked, isActive, clearSensitiveFormState]);

  // Higieniza credenciais no unmount do componente
  useEffect(
    () => () => {
      clearSensitiveFormState();
    },
    [clearSensitiveFormState]
  );

  // Contador regressivo de backoff anti-força bruta (StepUpLimiter)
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

  const canRotatePassword =
    Boolean(onChangePassword) && isDesktopRuntime && !isVaultLocked && rateLimitSeconds <= 0;

  // --------------------------------------------------------------------

  const onSubmit = handleSubmit(
    async ({ currentPassword, newPassword }) => {
      if (!onChangePassword) {
        toast.error('O serviço de rotação de senha mestre não está conectado.');
        return;
      }

      if (!isDesktopRuntime) {
        toast.error(
          `A rotação da senha mestre exige execução nativa no aplicativo Desktop (${EDITION_LABEL}).`
        );
        return;
      }

      if (isVaultLocked) {
        toast.error('O cofre está bloqueado. Desbloqueie a sessão antes de alterar a senha.');
        return;
      }

      if (rateLimitSeconds > 0) {
        toast.error(`Aguarde ${rateLimitSeconds}s antes de tentar novamente.`);
        return;
      }

      setRotationFeedback(null);

      try {
        await onChangePassword({
          currentPassword,
          newPassword,
        });

        clearSensitiveFormState();
        setRateLimitSeconds(0);
        setRotationFeedback({
          severity: 'success',
          message:
            'Senha mestre rotacionada com sucesso! O cabeçalho criptográfico V2 do cofre local foi re-encapsulado com segurança.',
        });
        toast.success('Senha mestre atualizada com sucesso!');
      } catch (err: unknown) {
        setShowCurrentPassword(false);
        const resolved = resolvePasswordRotationError(err);

        if (resolved.kind === 'rate_limited' && resolved.retryAfterSeconds) {
          setRateLimitSeconds(resolved.retryAfterSeconds);
        }

        if (resolved.kind === 'invalid_credentials') {
          setFocus('currentPassword');
        }

        setRotationFeedback({
          severity: 'error',
          message: resolved.message,
        });
        toast.error(resolved.message);
      }
    },
    (fieldErrors) => {
      const orderedFields: (keyof ChangePasswordForm)[] = [
        'currentPassword',
        'newPassword',
        'confirmNewPassword',
      ];
      const firstErrorField = orderedFields.find((key) => Boolean(fieldErrors[key]));
      if (firstErrorField) {
        setFocus(firstErrorField);
      }

      if (typeof document !== 'undefined') {
        const firstInvalidEl = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (firstInvalidEl) {
          firstInvalidEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  );

  // --------------------------------------------------------------------

  const handleLockVaultNow = async () => {
    if (!onLockVault || !isDesktopRuntime || isVaultLocked) {
      return;
    }

    setLockingVault(true);
    clearSensitiveFormState();

    try {
      await onLockVault();
      toast.info('Cofre criptográfico trancado com segurança.');
    } catch {
      toast.error('Não foi possível trancar o cofre local.');
    } finally {
      setLockingVault(false);
    }
  };

  // --------------------------------------------------------------------

  const handleConfigureBiometrics = async () => {
    if (!onConfigureBiometrics) {
      return;
    }

    setConfiguringBiometrics(true);

    try {
      await onConfigureBiometrics();
      toast.success('Configuração biométrica concluída.');
    } catch {
      toast.error('Não foi possível configurar a autenticação biométrica.');
    } finally {
      setConfiguringBiometrics(false);
    }
  };

  // --------------------------------------------------------------------

  const handleRevokeSession = async (sessionId: string) => {
    if (!onRevokeSession) {
      return;
    }

    setRevokingSessionId(sessionId);

    try {
      await onRevokeSession(sessionId);
      toast.success('Sessão encerrada com sucesso.');
    } catch {
      toast.error('Não foi possível encerrar a sessão.');
    } finally {
      setRevokingSessionId(null);
    }
  };

  // --------------------------------------------------------------------

  const inputsDisabled = !canRotatePassword || isSubmitting;

  const localSessionStatusText = !isDesktopRuntime
    ? 'Modo Pré-visualização Web (cofre criptográfico nativo inativo)'
    : isVaultLocked
      ? 'Cofre Local Bloqueado · Chaves em memória zeroizadas'
      : 'Cofre Local Desbloqueado · Sessão Criptográfica Ativa';

  return (
    <Stack spacing={4} sx={{ width: 1 }}>
      {/* CARD 1: ROTAÇÃO DA SENHA MESTRE DO COFRE */}
      <Form methods={methods} onSubmit={onSubmit}>
        <Card sx={{ p: 4, borderRadius: 2 }}>
          <Typography variant="h6" sx={{ mb: 1, fontWeight: 800 }}>
            Senha Mestre do Cofre ({EDITION_LABEL})
          </Typography>

          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
            A senha mestre protege localmente a chave de criptografia do seu cofre via{' '}
            <strong>Argon2id + AES-256-GCM</strong>. Por soberania criptográfica, não existe
            recuperação remota por servidor ou e-mail — utilize uma frase-senha longa e guarde-a em
            um gerenciador confiável.
          </Typography>

          {isVaultLocked && (
            <Alert severity="warning" sx={{ mb: 3 }}>
              O cofre criptográfico está bloqueado. Desbloqueie sua sessão com a senha mestre atual
              para habilitar a rotação de credenciais.
            </Alert>
          )}

          {!isDesktopRuntime && (
            <Alert severity="info" sx={{ mb: 3 }}>
              Modo Pré-visualização Web detectado — a rotação criptográfica da senha mestre opera
              exclusivamente no aplicativo Desktop nativo ({EDITION_LABEL} / Tauri v2).
            </Alert>
          )}

          {!onChangePassword && isDesktopRuntime && (
            <Alert severity="warning" sx={{ mb: 3 }}>
              O serviço nativo de rotação de senha mestre não está conectado. A alteração está
              temporariamente desabilitada.
            </Alert>
          )}

          {rateLimitSeconds > 0 && (
            <Alert severity="error" sx={{ mb: 3 }}>
              Proteção anti-força bruta ativa. Aguarde <strong>{rateLimitSeconds}s</strong> para
              realizar uma nova tentativa de verificação da senha mestre.
            </Alert>
          )}

          {rotationFeedback && rateLimitSeconds === 0 && (
            <Alert severity={rotationFeedback.severity} sx={{ mb: 3 }}>
              {rotationFeedback.message}
            </Alert>
          )}

          <Stack spacing={3}>
            <PasswordField
              name="currentPassword"
              label="Senha Mestre Atual"
              autoComplete="current-password"
              visible={showCurrentPassword}
              disabled={inputsDisabled}
              onToggle={() => setShowCurrentPassword((prev) => !prev)}
            />

            <Box>
              <PasswordField
                name="newPassword"
                label="Nova Senha Mestre"
                autoComplete="new-password"
                visible={showNewPassword}
                disabled={inputsDisabled}
                onToggle={() => setShowNewPassword((prev) => !prev)}
                helperText="Mínimo de 15 e máximo de 128 caracteres. Espaços internos e Unicode são permitidos (sem espaços nas extremidades)."
              />

              <Box sx={{ mt: 1.25 }} aria-live="polite">
                <LinearProgress
                  variant="determinate"
                  value={passwordStrength.progress}
                  color={
                    passwordStrength.color === 'inherit' ? 'primary' : passwordStrength.color
                  }
                  sx={{ height: 6, borderRadius: 1, mb: 0.75 }}
                />

                <Stack
                  direction="row"
                  sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 600,
                      color:
                        passwordStrength.color === 'inherit'
                          ? 'text.secondary'
                          : `${passwordStrength.color}.main`,
                    }}
                  >
                    {passwordStrength.label}
                  </Typography>

                  <Typography
                    variant="caption"
                    sx={{
                      fontFamily: 'var(--font-monospace)',
                      color: passwordStrength.exceedsLimit ? 'error.main' : 'text.disabled',
                      flexShrink: 0,
                    }}
                  >
                    {passwordStrength.chars}/{MAX_PASSWORD_LENGTH}
                  </Typography>
                </Stack>
              </Box>
            </Box>

            <PasswordField
              name="confirmNewPassword"
              label="Confirmar Nova Senha Mestre"
              autoComplete="new-password"
              visible={showConfirmPassword}
              disabled={inputsDisabled}
              onToggle={() => setShowConfirmPassword((prev) => !prev)}
            />
          </Stack>

          <Stack direction="row" sx={{ justifyContent: 'flex-end', mt: 4 }}>
            <Button
              type="submit"
              variant="contained"
              disabled={!canRotatePassword || isSubmitting}
              size="large"
              startIcon={<Iconify icon="solar:key-bold-duotone" />}
              sx={{ px: 4, fontWeight: 800 }}
            >
              {isSubmitting
                ? 'Rotacionando Chave...'
                : rateLimitSeconds > 0
                  ? `Aguarde ${rateLimitSeconds}s`
                  : 'Atualizar Senha Mestre'}
            </Button>
          </Stack>
        </Card>
      </Form>

      {/* CARD 2: BACKUP E RESTAURAÇÃO DO COFRE */}
      <AccountVaultBackup
        isVaultLocked={isVaultLocked}
        isDesktopRuntime={isDesktopRuntime}
        isActive={isActive}
        onExportBackup={onExportBackup}
        onRestoreBackup={onRestoreBackup}
        onAfterRestore={onAfterRestore}
      />

      {/* CARD 3: AUTENTICAÇÃO BIOMÉTRICA */}
      <Card sx={{ p: 4, borderRadius: 2 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          sx={{
            alignItems: { sm: 'center' },
            justifyContent: 'space-between',
            gap: 2.5,
          }}
        >
          <Stack direction="row" spacing={2.5} sx={{ alignItems: 'center' }}>
            <Box
              sx={(theme) => ({
                width: 52,
                height: 52,
                borderRadius: '14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: theme.vars.gradients.carbonCapsule,
                color: 'primary.light',
                border: '1px solid rgba(252, 213, 53, 0.36)',
                boxShadow:
                  '0 0 0 3px rgba(240, 185, 11, 0.12), 0 8px 18px -6px rgba(11, 14, 17, 0.42)',
                flexShrink: 0,
              })}
            >
              <Iconify icon="solar:scanner-bold-duotone" width={30} />
            </Box>

            <Box>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                Face ID e Biometria
              </Typography>

              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                Desbloqueio rápido assistido por hardware seguro do sistema operacional (Touch ID,
                Windows Hello ou chaveiro biométrico do sistema).
              </Typography>
            </Box>
          </Stack>

          <Button
            type="button"
            variant="contained"
            color="primary"
            disabled={!onConfigureBiometrics || configuringBiometrics}
            startIcon={<Iconify icon="solar:shield-check-bold-duotone" />}
            onClick={() => {
              void handleConfigureBiometrics();
            }}
            sx={{
              fontWeight: 800,
              px: 3,
              flexShrink: 0,
            }}
          >
            {configuringBiometrics ? 'Configurando...' : 'Configurar Biometria'}
          </Button>
        </Stack>

        {!onConfigureBiometrics && (
          <Alert severity="info" sx={{ mt: 3 }}>
            Disponível em breve — a integração biométrica nativa do {EDITION_LABEL} está em
            desenvolvimento.
          </Alert>
        )}
      </Card>

      {/* CARD 3: SESSÃO DO COFRE E DISPOSITIVOS CONECTADOS */}
      <Card sx={{ p: 4, borderRadius: 2 }}>
        <Typography variant="h6" sx={{ mb: 1, fontWeight: 800 }}>
          Sessão do Cofre e Dispositivos Conectados
        </Typography>

        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          Monitore o estado da sessão criptográfica local deste computador e gerencie dispositivos
          vinculados à sua identidade.
        </Typography>

        {/* Sessão Local Real deste Dispositivo */}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          sx={{
            alignItems: { sm: 'center' },
            justifyContent: 'space-between',
            gap: 2,
            p: 2.25,
            bgcolor: (theme) => theme.palette.action.hover,
            borderRadius: 1.5,
          }}
        >
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
            <Iconify
              icon={
                isVaultLocked || !isDesktopRuntime
                  ? 'solar:lock-keyhole-bold-duotone'
                  : 'solar:shield-keyhole-bold-duotone'
              }
              width={32}
              sx={{
                color: !isDesktopRuntime
                  ? 'info.main'
                  : isVaultLocked
                    ? 'warning.main'
                    : 'success.main',
                flexShrink: 0,
              }}
            />

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                {EDITION_LABEL} · Este Dispositivo (Sessão Local)
              </Typography>

              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {localSessionStatusText}
              </Typography>
            </Box>
          </Stack>

          {onLockVault && isDesktopRuntime && (
            <Button
              type="button"
              variant="outlined"
              color="warning"
              size="small"
              disabled={isVaultLocked || lockingVault}
              startIcon={<Iconify icon="solar:lock-keyhole-minimalistic-bold-duotone" />}
              onClick={() => {
                void handleLockVaultNow();
              }}
              sx={{ fontWeight: 800, flexShrink: 0 }}
            >
              {lockingVault ? 'Trancando...' : 'Trancar Cofre Agora'}
            </Button>
          )}
        </Stack>

        <Divider sx={{ my: 3 }} />

        {/* Sessões Remotas */}
        <Typography variant="subtitle2" sx={{ mb: 1.5, fontWeight: 800 }}>
          Outros Dispositivos e Sessões Remotas
        </Typography>

        {sessions === undefined ? (
          <Alert severity="info">
            Disponível em breve — a consulta e revogação de sessões em outros dispositivos será
            liberada com a sincronização institucional.
          </Alert>
        ) : sessions.length === 0 ? (
          <Alert severity="info">Nenhuma sessão adicional foi encontrada.</Alert>
        ) : (
          <Stack spacing={2}>
            {sessions.map((session) => (
              <Stack
                key={session.id}
                direction={{ xs: 'column', sm: 'row' }}
                sx={{
                  alignItems: { sm: 'center' },
                  justifyContent: 'space-between',
                  gap: 2,
                  p: 2,
                  bgcolor: (theme) => theme.palette.action.hover,
                  borderRadius: 1.5,
                }}
              >
                <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
                  <Iconify
                    icon="solar:laptop-minimalistic-bold-duotone"
                    width={32}
                    sx={{
                      color: session.isCurrent ? 'success.main' : 'text.secondary',
                    }}
                  />

                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                      {session.deviceName}
                      {session.isCurrent ? ' (Sessão Atual)' : ''}
                    </Typography>

                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      Última atividade: {formatLastActive(session.lastActiveAt)}
                    </Typography>
                  </Box>
                </Stack>

                <Button
                  type="button"
                  size="small"
                  color="error"
                  disabled={
                    session.isCurrent || !onRevokeSession || revokingSessionId === session.id
                  }
                  onClick={() => {
                    void handleRevokeSession(session.id);
                  }}
                  sx={{ fontWeight: 700 }}
                >
                  {revokingSessionId === session.id
                    ? 'Desconectando...'
                    : session.isCurrent
                      ? 'Sessão Atual'
                      : 'Desconectar'}
                </Button>
              </Stack>
            ))}
          </Stack>
        )}
      </Card>
    </Stack>
  );
}

export default AccountChangePassword;
