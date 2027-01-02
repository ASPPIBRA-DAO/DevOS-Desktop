// ----------------------------------------------------------------------
// Helpers Puros — Presença Digital / Redes Sociais (Paridade com service.rs)
// ----------------------------------------------------------------------

export type SocialField = 'facebook' | 'instagram' | 'linkedin' | 'twitter';

export type SocialLinks = Partial<Record<SocialField, string | null>>;

export type SocialFormValues = Record<SocialField, string>;

export type SaveSocialLinks = (links: SocialFormValues) => Promise<void> | void;

export type SocialFieldConfig = {
  name: SocialField;
  label: string;
  placeholder: string;
  icon: string;
  color: string;
};

// ----------------------------------------------------------------------

export const SOCIAL_FIELDS = [
  {
    name: 'linkedin',
    label: 'LinkedIn',
    placeholder: 'https://www.linkedin.com/in/seu-perfil',
    icon: 'socials:linkedin',
    color: 'var(--palette-info-main)',
  },
  {
    name: 'twitter',
    label: 'X / Twitter',
    placeholder: 'https://x.com/seu_usuario',
    icon: 'socials:twitter',
    color: 'text.primary',
  },
  {
    name: 'instagram',
    label: 'Instagram',
    placeholder: 'https://www.instagram.com/seu_usuario',
    icon: 'socials:instagram',
    color: 'var(--palette-error-main)',
  },
  {
    name: 'facebook',
    label: 'Facebook',
    placeholder: 'https://www.facebook.com/seu.perfil',
    icon: 'socials:facebook',
    color: 'var(--palette-info-dark)',
  },
] as const satisfies readonly SocialFieldConfig[];

// ----------------------------------------------------------------------

export const ALLOWED_HOSTS: Record<SocialField, readonly string[]> = {
  facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com', 'www.fb.com'],
  instagram: ['instagram.com', 'www.instagram.com'],
  linkedin: ['linkedin.com', 'www.linkedin.com'],
  twitter: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
};

export const MAX_URL_LENGTH = 2048;

// ----------------------------------------------------------------------

function safeString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function hasAsciiControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function hasProfilePath(parsedUrl: URL): boolean {
  const cleanedPath = parsedUrl.pathname.replace(/^\/+|\/+$/g, '');
  return cleanedPath.length > 0;
}

// ----------------------------------------------------------------------

export function createDefaultValues(socialLinks?: SocialLinks | null): SocialFormValues {
  return {
    facebook: safeString(socialLinks?.facebook),
    instagram: safeString(socialLinks?.instagram),
    linkedin: safeString(socialLinks?.linkedin),
    twitter: safeString(socialLinks?.twitter),
  };
}

// ----------------------------------------------------------------------

export function normalizeSocialLinks(
  input: Partial<Record<SocialField, unknown>>
): {
  values: SocialFormValues;
  errors: Partial<Record<SocialField, string>>;
} {
  const values: SocialFormValues = {
    facebook: '',
    instagram: '',
    linkedin: '',
    twitter: '',
  };
  const errors: Partial<Record<SocialField, string>> = {};

  for (const field of SOCIAL_FIELDS) {
    const { name } = field;
    const candidate = input[name];

    if (candidate === undefined || candidate === null) {
      values[name] = '';
      continue;
    }

    if (typeof candidate !== 'string') {
      errors[name] = 'O valor informado deve ser um texto válido.';
      continue;
    }

    if (hasAsciiControlChars(candidate)) {
      errors[name] = 'A URL contém caracteres de controle inválidos.';
      continue;
    }

    const rawValue = candidate.trim();

    // Campos opcionais podem permanecer vazios para remoção explícita
    if (!rawValue) {
      values[name] = '';
      continue;
    }

    const urlByteLength = new TextEncoder().encode(rawValue).byteLength;
    if (urlByteLength > MAX_URL_LENGTH) {
      errors[name] = 'A URL ultrapassa o tamanho permitido de 2.048 bytes.';
      continue;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawValue);
    } catch {
      errors[name] = 'Informe uma URL válida, incluindo https://.';
      continue;
    }

    const validProtocol = parsedUrl.protocol === 'https:';
    const validHost = ALLOWED_HOSTS[name].includes(parsedUrl.hostname.toLowerCase());
    const hasCredentials = Boolean(parsedUrl.username) || Boolean(parsedUrl.password);
    const hasCustomPort = Boolean(parsedUrl.port);

    if (!validProtocol || !validHost || hasCredentials || hasCustomPort) {
      errors[name] = 'Informe uma URL HTTPS válida da plataforma correspondente.';
      continue;
    }

    if (!hasProfilePath(parsedUrl)) {
      errors[name] = 'Informe o endereço completo do seu perfil, não apenas o domínio raiz.';
      continue;
    }

    values[name] = parsedUrl.href;
  }

  return { values, errors };
}

/**
 * Retorna a URL HTTPS normalizada somente se for válida e segura para a plataforma especificada.
 */
export function getSafeExternalSocialUrl(
  field: SocialField,
  rawValue: string | null | undefined
): string | null {
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    return null;
  }

  const { values, errors } = normalizeSocialLinks({ [field]: rawValue });
  if (errors[field] || !values[field]) {
    return null;
  }

  return values[field];
}
