import { IpcError } from 'src/platform/tauri/contracts/ipc-errors';
import { NativeIpcTimeoutError } from 'src/platform/tauri/core/invoke';

// ----------------------------------------------------------------------
// Constantes Canônicas de Backup Criptografado V3 (.devosvault + .manifest.json)
// ----------------------------------------------------------------------

export const BACKUP_FILE_EXTENSION = '.devosvault';
export const MANIFEST_FILE_EXTENSION = '.manifest.json';
export const MAX_BACKUP_PATH_LENGTH = 512;

export type BackupPathValidationResult =
  | {
      ok: true;
      normalizedPath: string;
      manifestPath: string;
    }
  | {
      ok: false;
      error: string;
    };

export type VaultBackupOperation = 'export' | 'restore';

export type VaultBackupErrorKind =
  | 'timeout'
  | 'rate_limited'
  | 'missing_manifest'
  | 'invalid_path'
  | 'invalid_credentials'
  | 'vault_locked'
  | 'uninitialized'
  | 'unsupported_runtime'
  | 'crypto'
  | 'storage'
  | 'unknown';

export type VaultBackupErrorResolution = {
  kind: VaultBackupErrorKind;
  message: string;
  retryAfterSeconds?: number;
};

// ----------------------------------------------------------------------
// Helpers Puros (Sem React / Sem MUI)
// ----------------------------------------------------------------------

function hasAsciiControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isAbsoluteBackupPath(value: string): boolean {
  // Unix absoluto (`/caminho/...`) ou Windows absoluto (`C:\...` / `C:/...`)
  return value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value);
}

/**
 * Espelha `Path::with_extension("manifest.json")` da biblioteca padrão do Rust:
 * - Substitui a última extensão do nome do arquivo por `.manifest.json`.
 * - Para arquivos sem extensão ou dotfiles (ex.: `.devosvault`), anexa `.manifest.json`.
 */
export function deriveBackupManifestPath(filePath: string): string {
  const trimmed = filePath.trim();
  if (!trimmed) {
    return '';
  }

  const lastSlash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  const dirPart = lastSlash >= 0 ? trimmed.slice(0, lastSlash + 1) : '';
  const baseName = lastSlash >= 0 ? trimmed.slice(lastSlash + 1) : trimmed;

  if (!baseName) {
    return '';
  }

  const lastDot = baseName.lastIndexOf('.');
  // Sem ponto ou dotfile sem segunda extensão (ex.: ".devosvault") -> anexa
  if (lastDot <= 0) {
    return `${dirPart}${baseName}${MANIFEST_FILE_EXTENSION}`;
  }

  return `${dirPart}${baseName.slice(0, lastDot)}${MANIFEST_FILE_EXTENSION}`;
}

/**
 * Valida caminhos absolutos de backup (Unix/Windows), rejeitando controles ASCII,
 * barras finais, segmentos `..` e comprimento excessivo.
 */
export function validateBackupFilePath(rawPath: string): BackupPathValidationResult {
  if (typeof rawPath !== 'string') {
    return {
      ok: false,
      error: 'Informe o caminho absoluto do arquivo de backup.',
    };
  }

  if (hasAsciiControlChars(rawPath)) {
    return {
      ok: false,
      error: 'O caminho do arquivo contém caracteres de controle inválidos.',
    };
  }

  const normalizedPath = rawPath.trim();
  if (!normalizedPath) {
    return {
      ok: false,
      error: 'Informe o caminho absoluto do arquivo de backup.',
    };
  }

  if (normalizedPath.length > MAX_BACKUP_PATH_LENGTH) {
    return {
      ok: false,
      error: `O caminho do arquivo não pode exceder ${MAX_BACKUP_PATH_LENGTH} caracteres.`,
    };
  }

  if (!isAbsoluteBackupPath(normalizedPath)) {
    return {
      ok: false,
      error: 'Utilize um caminho absoluto válido (ex.: /home/usuario/backup.devosvault ou C:\\backup.devosvault).',
    };
  }

  if (normalizedPath.endsWith('/') || normalizedPath.endsWith('\\')) {
    return {
      ok: false,
      error: 'O caminho deve apontar para um arquivo, não para um diretório.',
    };
  }

  const segments = normalizedPath.split(/[\\/]+/);
  if (segments.some((segment) => segment === '..')) {
    return {
      ok: false,
      error: 'Segmentos de travessia de diretório ("..") não são permitidos no caminho.',
    };
  }

  const manifestPath = deriveBackupManifestPath(normalizedPath);
  return {
    ok: true,
    normalizedPath,
    manifestPath,
  };
}

/**
 * Formata tamanho de arquivo em B, KB ou MB com proteção contra negativos/NaN/Infinity.
 */
export function formatBackupByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }

  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }

  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  }

  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 100 ? 0 : 2)} MB`;
}

function extractBackupErrorDetails(error: unknown): {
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
    const message = typeof record.message === 'string' ? record.message : '';
    const technicalMessage =
      typeof record.technicalMessage === 'string' ? record.technicalMessage : '';
    return {
      name,
      code,
      text: `${technicalMessage} ${message}`.slice(0, 2048),
    };
  }

  return { name: '', code: '', text: '' };
}

/**
 * Classifica falhas nativas de exportação e restauração de backup sem vazar
 * detalhes internos ou segredos para a interface.
 */
export function resolveVaultBackupError(
  error: unknown,
  operation: VaultBackupOperation
): VaultBackupErrorResolution {
  const actionLabel = operation === 'export' ? 'exportação' : 'restauração';

  if (error instanceof NativeIpcTimeoutError) {
    return {
      kind: 'timeout',
      message: `A ${actionLabel} do backup excedeu o tempo limite de resposta. Verifique o arquivo e o estado do cofre antes de tentar novamente.`,
    };
  }

  const { name, code, text } = extractBackupErrorDetails(error);

  if (name === 'NativeIpcTimeoutError' || /timeout|excedeu o limite/i.test(text)) {
    return {
      kind: 'timeout',
      message: `A ${actionLabel} do backup excedeu o tempo limite de resposta. Verifique o arquivo e o estado do cofre antes de tentar novamente.`,
    };
  }

  if (/VAULT_ERR_RATE_LIMITED|rate_limited/i.test(text)) {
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

  if (/manifesto criptogr[aá]fico|\.manifest\.json/i.test(text)) {
    return {
      kind: 'missing_manifest',
      message:
        'Manifesto criptográfico (.manifest.json) obrigatório não encontrado ao lado do arquivo .devosvault.',
    };
  }

  if (/VAULT_ERR_INVALID_PATH|extens[aã]o inv[aá]lida/i.test(text)) {
    return {
      kind: 'invalid_path',
      message:
        'O caminho ou arquivo selecionado não é válido. Utilize exclusivamente um backup com extensão .devosvault.',
    };
  }

  if (/senha mestre (?:atual )?incorreta|senha incorreta|InvalidPassword/i.test(text)) {
    return {
      kind: 'invalid_credentials',
      message:
        operation === 'export'
          ? 'A senha mestre informada está incorreta. Exportação cancelada.'
          : 'A senha mestre ou senha do backup está incorreta. Restauração cancelada.',
    };
  }

  if (
    code === 'PERMISSION_DENIED_ERROR' ||
    /cofre precisa estar desbloqueado|acesso negado|VAULT_LOCKED/i.test(text)
  ) {
    return {
      kind: 'vault_locked',
      message:
        'O cofre criptográfico está bloqueado. Desbloqueie sua sessão antes de realizar esta operação.',
    };
  }

  if (/n[aã]o inicializado|n[aã]o migrado|ou migrado/i.test(text)) {
    return {
      kind: 'uninitialized',
      message: 'O cofre criptográfico V2 ainda não foi inicializado ou migrado neste dispositivo.',
    };
  }

  if (/ambiente n[aã]o suportado|tauri v2/i.test(text)) {
    return {
      kind: 'unsupported_runtime',
      message: `A ${actionLabel} do cofre exige execução nativa no aplicativo Desktop (Tauri v2).`,
    };
  }

  if (code === 'CRYPTO_ERROR' || /VAULT_ERR_CRYPTO|STORAGE_ERR_CRYPTO/i.test(text)) {
    return {
      kind: 'crypto',
      message: `Falha de autenticação criptográfica durante a ${actionLabel} do backup. Verifique a integridade do arquivo e do manifesto.`,
    };
  }

  if (code === 'STORAGE_ERROR' || /VAULT_STORAGE_ERR|VAULT_ERR_STORAGE/i.test(text)) {
    return {
      kind: 'storage',
      message: `Falha ao acessar ou gravar o arquivo durante a ${actionLabel} do backup. Nenhuma alteração parcial foi aplicada.`,
    };
  }

  return {
    kind: 'unknown',
    message: `Não foi possível concluir a ${actionLabel} do backup criptografado do cofre. Verifique o arquivo selecionado e tente novamente.`,
  };
}
