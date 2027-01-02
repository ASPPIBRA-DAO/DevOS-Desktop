import type { UserPostItem, UserPostComment } from './types';
import type { SocialField } from 'src/platform/tauri/contracts/identity-contracts';

// ----------------------------------------------------------------------
// Constantes de Segurança, Allowlists e Cotas do Mural Local (Zero PII)
// ----------------------------------------------------------------------

export const FEED_STORAGE_KEY = 'devos:profile-postfeed:v1';
export const MAX_FEED_STORAGE_BYTES = 64 * 1024;
export const MAX_FEED_POSTS = 50;
export const MAX_COMMENTS_PER_POST = 50;
export const MAX_POST_LENGTH = 280;
export const MAX_COMMENT_LENGTH = 240;
export const MAX_FILES_PER_POST = 4;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

const MAX_SAFE_URL_BYTES = 2048;

export const ALLOWED_SOCIAL_HOSTS: Record<SocialField, readonly string[]> = {
  facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com', 'www.fb.com'],
  instagram: ['instagram.com', 'www.instagram.com'],
  linkedin: ['linkedin.com', 'www.linkedin.com'],
  twitter: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
};

export const ALLOWED_IMAGE_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

export const ALLOWED_VIDEO_MIME_TYPES = new Set<string>([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export const MEDIA_ACCEPT_ATTRIBUTE = [
  ...ALLOWED_IMAGE_MIME_TYPES,
  ...ALLOWED_VIDEO_MIME_TYPES,
].join(',');

// ----------------------------------------------------------------------
// Helpers Internos de Inspeção de Bytes e Caracteres Perigosos
// ----------------------------------------------------------------------

function getSafeStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getUtf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return value.length;
}

function isAsciiControlCode(code: number): boolean {
  return code <= 0x1f || code === 0x7f;
}

function isBidiControlCode(code: number): boolean {
  return (
    (code >= 0x200e && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

function hasDangerousControlOrBidi(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (isAsciiControlCode(code) || isBidiControlCode(code)) {
      return true;
    }
  }
  return false;
}

function hasExplicitHttpsAuthorityPort(trimmedUrl: string): boolean {
  const withoutScheme = trimmedUrl.slice('https://'.length);
  const slashIdx = withoutScheme.indexOf('/');
  const queryIdx = withoutScheme.indexOf('?');
  const hashIdx = withoutScheme.indexOf('#');

  let endIdx = withoutScheme.length;
  if (slashIdx !== -1 && slashIdx < endIdx) endIdx = slashIdx;
  if (queryIdx !== -1 && queryIdx < endIdx) endIdx = queryIdx;
  if (hashIdx !== -1 && hashIdx < endIdx) endIdx = hashIdx;

  const authority = withoutScheme.slice(0, endIdx);
  const atIdx = authority.lastIndexOf('@');
  const hostPort = atIdx !== -1 ? authority.slice(atIdx + 1) : authority;

  return hostPort.includes(':');
}

// ----------------------------------------------------------------------
// Helpers Puros Exportados (Validação de URLs, Mídia, Texto e Persistência)
// ----------------------------------------------------------------------

/**
 * Validação 1:1 com `sanitize_social_url` do backend Rust (`service.rs`):
 * exige HTTPS estrito, ausência de credenciais, portas, caracteres de controle/bidi
 * e hostname pertencente à allowlist oficial da plataforma.
 */
export function isSafeSocialUrl(
  platform: SocialField,
  rawUrl: string | null | undefined
): boolean {
  if (typeof rawUrl !== 'string') {
    return false;
  }

  const allowedHosts = ALLOWED_SOCIAL_HOSTS[platform];
  if (!allowedHosts) {
    return false;
  }

  if (getUtf8ByteLength(rawUrl) > MAX_SAFE_URL_BYTES || hasDangerousControlOrBidi(rawUrl)) {
    return false;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (getUtf8ByteLength(parsed.toString()) > MAX_SAFE_URL_BYTES) {
      return false;
    }
    if (parsed.username || parsed.password || parsed.port) {
      return false;
    }
    if (hasExplicitHttpsAuthorityPort(trimmed)) {
      return false;
    }

    const hostname = parsed.hostname.toLowerCase();
    return allowedHosts.includes(hostname);
  } catch {
    return false;
  }
}

/**
 * Permite exclusivamente URLs `blob:` de sessão ou `https:` estrito sem credenciais.
 */
export function isSafePostMediaUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') {
    return false;
  }

  if (hasDangerousControlOrBidi(url)) {
    return false;
  }

  const trimmed = url.trim();
  if (!trimmed || getUtf8ByteLength(trimmed) > MAX_SAFE_URL_BYTES) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'blob:') {
      return trimmed.length > 'blob:'.length;
    }

    if (parsed.protocol === 'https:') {
      if (parsed.username || parsed.password) {
        return false;
      }
      return Boolean(parsed.hostname && parsed.hostname.includes('.'));
    }

    return false;
  } catch {
    return false;
  }
}

export type PostMediaFileValidationResult =
  | { valid: true; mediaType: 'image' | 'video' }
  | { valid: false; reason: string };

/**
 * Valida arquivos de mídia anexados ao mural contra allowlist estrita de MIME
 * (bloqueando `image/svg+xml` e `text/html`) e limites de tamanho.
 */
export function validatePostMediaFile(
  file: Pick<File, 'name' | 'type' | 'size'>
): PostMediaFileValidationResult {
  const mime = (file.type || '').trim().toLowerCase();
  const isImage = ALLOWED_IMAGE_MIME_TYPES.has(mime);
  const isVideo = ALLOWED_VIDEO_MIME_TYPES.has(mime);

  if (!isImage && !isVideo) {
    if (mime === 'image/svg+xml') {
      return {
        valid: false,
        reason: `"${file.name}": arquivos SVG não são permitidos por segurança.`,
      };
    }
    return {
      valid: false,
      reason: `"${file.name}": formato não suportado.`,
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      reason: `"${file.name}": arquivo vazio ou inválido.`,
    };
  }

  const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > maxBytes) {
    return {
      valid: false,
      reason: `"${file.name}" excede o limite de ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }

  return {
    valid: true,
    mediaType: isVideo ? 'video' : 'image',
  };
}

/**
 * Remove caracteres de controle ASCII e marcadores bidirecionais Unicode,
 * preservando `\n` quando `allowNewlines` for `true`, aplicando `.trim()` e teto de comprimento.
 */
export function sanitizeFeedText(
  raw: unknown,
  maxLength: number,
  allowNewlines = false
): string {
  if (typeof raw !== 'string' || maxLength <= 0) {
    return '';
  }

  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);

    if (isBidiControlCode(code)) {
      continue;
    }

    if (code === 0x0d) {
      if (allowNewlines && raw.charCodeAt(i + 1) !== 0x0a) {
        out += '\n';
      }
      continue;
    }

    if (code === 0x0a) {
      if (allowNewlines) {
        out += '\n';
      }
      continue;
    }

    if (isAsciiControlCode(code)) {
      continue;
    }

    out += raw[i];
  }

  return out.trim().slice(0, maxLength);
}

export function createFeedEntityId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  );
}

export type ParseStoredFeedResult = {
  status: 'missing' | 'valid' | 'invalid';
  posts: UserPostItem[];
};

export function parseStoredFeedPosts(raw: string | null): ParseStoredFeedResult {
  if (raw === null || raw.trim().length === 0) {
    return { status: 'missing', posts: [] };
  }

  if (getUtf8ByteLength(raw) > MAX_FEED_STORAGE_BYTES) {
    return { status: 'invalid', posts: [] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'invalid', posts: [] };
  }

  if (!Array.isArray(parsed)) {
    return { status: 'invalid', posts: [] };
  }

  const posts: UserPostItem[] = [];

  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue;
    }

    const record = entry as Record<string, unknown>;
    const id = sanitizeFeedText(record.id, 80, false);
    const message = sanitizeFeedText(record.message, MAX_POST_LENGTH, true);

    // Descarta registros sem id ou sem texto para evitar cards fantasmas vazios
    if (!id || !message) {
      continue;
    }

    const rawMs = Number(record.createdAtMs);
    const createdAtMs =
      Number.isFinite(rawMs) && rawMs > 0 && rawMs <= 8640000000000000 ? rawMs : Date.now();
    const createdAt = sanitizeFeedText(record.createdAt, 40, false) || 'Agora';
    const likes = Math.max(0, Math.floor(Number(record.likes) || 0));
    const liked = Boolean(record.liked);

    const rawComments = Array.isArray(record.comments) ? record.comments : [];
    const comments: UserPostComment[] = [];

    for (const rawComment of rawComments) {
      if (!rawComment || typeof rawComment !== 'object' || Array.isArray(rawComment)) {
        continue;
      }

      const commentRecord = rawComment as Record<string, unknown>;
      const commentMessage = sanitizeFeedText(commentRecord.message, MAX_COMMENT_LENGTH, false);
      if (!commentMessage) {
        continue;
      }

      const commentId = sanitizeFeedText(commentRecord.id, 80, false) || createFeedEntityId();
      const commentCreatedAt = sanitizeFeedText(commentRecord.createdAt, 40, false) || 'Agora';

      comments.push({
        id: commentId,
        author: { name: '', avatarUrl: '' },
        createdAt: commentCreatedAt,
        message: commentMessage,
      });

      if (comments.length >= MAX_COMMENTS_PER_POST) {
        break;
      }
    }

    posts.push({
      id,
      author: { name: '', avatarUrl: '' },
      createdAt,
      createdAtMs,
      message,
      likes,
      liked,
      comments,
    });

    if (posts.length >= MAX_FEED_POSTS) {
      break;
    }
  }

  return { status: 'valid', posts };
}

type StoredCommentDto = {
  id: string;
  createdAt: string;
  message: string;
};

type StoredPostDto = {
  id: string;
  createdAt: string;
  createdAtMs: number;
  message: string;
  likes: number;
  liked: boolean;
  comments: StoredCommentDto[];
};

/**
 * Serializa o mural local omitindo 100% de PII (`author` em posts e comentários) e URLs `blob:`,
 * ignorando posts sem mensagem textual e garantindo teto estrito de 64 KB.
 */
export function serializeFeedPostsForStorage(posts: readonly UserPostItem[]): string {
  const sanitizedRecords: StoredPostDto[] = [];

  for (const post of posts) {
    if (!post || typeof post !== 'object') {
      continue;
    }

    const id = sanitizeFeedText(post.id, 80, false);
    const message = sanitizeFeedText(post.message, MAX_POST_LENGTH, true);
    if (!id || !message) {
      continue;
    }

    const rawMs = Number(post.createdAtMs);
    const createdAtMs =
      Number.isFinite(rawMs) && rawMs > 0 && rawMs <= 8640000000000000 ? rawMs : Date.now();
    const createdAt = sanitizeFeedText(post.createdAt, 40, false) || 'Agora';
    const likes = Math.max(0, Math.floor(Number(post.likes) || 0));
    const liked = Boolean(post.liked);

    const comments: StoredCommentDto[] = [];
    const rawComments = Array.isArray(post.comments) ? post.comments : [];

    for (const comment of rawComments) {
      if (!comment || typeof comment !== 'object') {
        continue;
      }

      const commentMessage = sanitizeFeedText(comment.message, MAX_COMMENT_LENGTH, false);
      if (!commentMessage) {
        continue;
      }

      const commentId = sanitizeFeedText(comment.id, 80, false) || createFeedEntityId();
      const commentCreatedAt = sanitizeFeedText(comment.createdAt, 40, false) || 'Agora';

      comments.push({
        id: commentId,
        createdAt: commentCreatedAt,
        message: commentMessage,
      });

      if (comments.length >= MAX_COMMENTS_PER_POST) {
        break;
      }
    }

    sanitizedRecords.push({
      id,
      createdAt,
      createdAtMs,
      message,
      likes,
      liked,
      comments,
    });

    if (sanitizedRecords.length >= MAX_FEED_POSTS) {
      break;
    }
  }

  let json = JSON.stringify(sanitizedRecords);
  while (sanitizedRecords.length > 0 && getUtf8ByteLength(json) > MAX_FEED_STORAGE_BYTES) {
    sanitizedRecords.pop();
    json = JSON.stringify(sanitizedRecords);
  }

  return json;
}

export function loadLocalFeedPosts(): {
  posts: UserPostItem[];
  recoveredFromCorruption: boolean;
} {
  const storage = getSafeStorage();
  if (!storage) {
    return { posts: [], recoveredFromCorruption: false };
  }

  let raw: string | null = null;
  try {
    raw = storage.getItem(FEED_STORAGE_KEY);
  } catch {
    return { posts: [], recoveredFromCorruption: false };
  }

  const parsed = parseStoredFeedPosts(raw);
  if (parsed.status === 'invalid') {
    try {
      storage.removeItem(FEED_STORAGE_KEY);
    } catch {
      // Limpeza best-effort de payload corrompido
    }
    return { posts: [], recoveredFromCorruption: true };
  }

  return {
    posts: parsed.posts,
    recoveredFromCorruption: false,
  };
}

export function saveLocalFeedPosts(posts: readonly UserPostItem[]): boolean {
  const storage = getSafeStorage();
  if (!storage) {
    return false;
  }

  try {
    const serialized = serializeFeedPostsForStorage(posts);
    storage.setItem(FEED_STORAGE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}
