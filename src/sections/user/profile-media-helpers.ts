// ----------------------------------------------------------------------
// Helpers Puros — Upload de Avatar/Capa sem EXIF e Bloqueio Estrito de SVG
// ----------------------------------------------------------------------

export const ALLOWED_PROFILE_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
] as const;

export const ALLOWED_PROFILE_IMAGE_ACCEPT = ALLOWED_PROFILE_IMAGE_MIME_TYPES.join(',');
export const MAX_PROFILE_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_AVATAR_DIMENSION = 512;
export const MAX_COVER_DIMENSION = 1600;
export const DEFAULT_COVER_FALLBACK_URL = '/banner-falback.jpeg';

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_PROFILE_IMAGE_MIME_TYPES);
const SANITIZED_RASTER_DATA_URL_REGEX = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;

export type ProfileImageValidationInput = {
  type: string;
  size: number;
  name?: string;
};

export type ProfileImageValidationResult = { ok: true } | { ok: false; error: string };

function hasAsciiControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isSvgFileName(name?: string): boolean {
  if (!name) {
    return false;
  }
  const lower = name.trim().toLowerCase();
  return lower.endsWith('.svg') || lower.endsWith('.svgz');
}

/**
 * Valida arquivos de avatar/capa contra allowlist raster estrita,
 * bloqueando explicitamente SVG/SVGZ (MIME e extensão) e limites de tamanho.
 */
export function validateProfileImageFile(
  file: ProfileImageValidationInput
): ProfileImageValidationResult {
  const mime = (file.type || '').trim().toLowerCase();
  const label = file.name?.trim() ? `"${file.name.trim()}"` : 'Arquivo';

  if (mime === 'image/svg+xml' || isSvgFileName(file.name)) {
    return {
      ok: false,
      error: `${label}: arquivos SVG não são permitidos por segurança. Use JPEG, PNG, WebP, AVIF ou GIF.`,
    };
  }

  if (!ALLOWED_MIME_SET.has(mime)) {
    return {
      ok: false,
      error: `${label}: formato não suportado. Selecione uma imagem JPEG, PNG, WebP, AVIF ou GIF.`,
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      ok: false,
      error: `${label}: o arquivo de imagem está vazio ou inválido.`,
    };
  }

  if (file.size > MAX_PROFILE_IMAGE_BYTES) {
    return {
      ok: false,
      error: `${label}: a imagem excede o limite máximo de 25 MB.`,
    };
  }

  return { ok: true };
}

/**
 * Garante que uma Data URL resultante do canvas seja estritamente raster base64 (webp, png ou jpeg).
 */
export function isSanitizedRasterDataUrl(value: string | null | undefined): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  return SANITIZED_RASTER_DATA_URL_REGEX.test(value.trim());
}

/**
 * Protege `background: url("...")` contra injeção CSS, SVG, HTTP, traversal (`..`) e protocol-relative (`//`).
 * Aceita apenas Data URL raster sanitizada, caminho relativo local seguro (`/banner-falback.jpeg`) ou `https://` limpo.
 */
export function sanitizeCoverBackgroundUrl(
  rawUrl: string | null | undefined,
  fallback: string = DEFAULT_COVER_FALLBACK_URL
): string {
  if (typeof rawUrl !== 'string') {
    return fallback;
  }

  if (hasAsciiControlChars(rawUrl)) {
    return fallback;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return fallback;
  }

  // Bloqueio explícito de caracteres capazes de escapar de `url("...")` no CSS
  if (
    trimmed.includes("'") ||
    trimmed.includes('"') ||
    trimmed.includes('(') ||
    trimmed.includes(')') ||
    trimmed.includes('\\')
  ) {
    return fallback;
  }

  const lower = trimmed.toLowerCase();

  // Permite apenas Data URLs raster base64 geradas/sanitizadas
  if (lower.startsWith('data:')) {
    return isSanitizedRasterDataUrl(trimmed) ? trimmed : fallback;
  }

  // Bloqueia esquemas perigosos ou não criptografados
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('http:') ||
    lower.startsWith('file:') ||
    lower.startsWith('blob:')
  ) {
    return fallback;
  }

  // Rejeita protocol-relative (`//evil.com/...`) e traversal (`..`)
  if (trimmed.startsWith('//') || trimmed.includes('..')) {
    return fallback;
  }

  // Caminho relativo local seguro (ex.: /banner-falback.jpeg)
  if (trimmed.startsWith('/')) {
    if (trimmed.includes('//') || /\s/.test(trimmed)) {
      return fallback;
    }
    return trimmed;
  }

  // URL HTTPS absoluta estrita
  if (lower.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        return fallback;
      }
      if (parsed.username || parsed.password) {
        return fallback;
      }
      if (!parsed.hostname || !parsed.hostname.includes('.')) {
        return fallback;
      }
      if (parsed.pathname.includes('..') || parsed.pathname.includes('//')) {
        return fallback;
      }
      const href = parsed.href;
      if (
        hasAsciiControlChars(href) ||
        href.includes("'") ||
        href.includes('"') ||
        href.includes('(') ||
        href.includes(')') ||
        href.includes('\\')
      ) {
        return fallback;
      }
      return href;
    } catch {
      return fallback;
    }
  }

  return fallback;
}
