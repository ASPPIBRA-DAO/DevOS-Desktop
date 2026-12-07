import './user-avatar.css';

import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';

import React, { useState, forwardRef } from 'react';

// ----------------------------------------------------------------------
// DEVOS NATIVE USER AVATAR — INFRAESTRUTURA CENTRALIZADA DE IDENTIDADE VISUAL
// ----------------------------------------------------------------------

const RAW_BASE_URL =
  typeof import.meta !== 'undefined' && typeof import.meta.env?.BASE_URL === 'string'
    ? import.meta.env.BASE_URL
    : '/';

const NORMALIZED_BASE_URL = RAW_BASE_URL.endsWith('/') ? RAW_BASE_URL : `${RAW_BASE_URL}/`;

/** Endereço canônico único da imagem padrão de perfil no DevOS Desktop (Tauri v2 / Vite). */
export const DEFAULT_USER_AVATAR_URL = `${NORMALIZED_BASE_URL}default-avatar.png`;

/** Escala óptica aplicada exclusivamente à imagem padrão de fallback (nunca em fotos reais). */
export const DEFAULT_USER_AVATAR_FALLBACK_SCALE = 1.14;

export type UserAvatarSizePreset = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';

export type UserAvatarRing = 'gold' | 'subtle' | 'neutral' | 'glass' | 'none';

export type UserAvatarVariant = 'circle' | 'rounded' | 'square';

export type UserAvatarFallbackMode = 'default-image' | 'initials' | 'silhouette';

export type UserAvatarStage = 'primary' | 'default-image' | 'symbolic';

export interface UserAvatarErrorState {
  failedPrimarySrc: string | null;
  defaultImageFailedForKey: string | null;
}

export interface ResolvedUserAvatarCascade {
  stage: UserAvatarStage;
  resolvedImgSrc: string | null;
  isDefaultFallbackImage: boolean;
  cycleKey: string;
}

export interface UserAvatarProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Endereço da fotografia real do usuário (`null`/`undefined`/`''` aciona o fallback). */
  src?: string | null;
  /** Nome completo ou identificador usado para gerar iniciais e descrição acessível padrão. */
  name?: string | null;
  /** Descrição acessível explícita da imagem. */
  alt?: string;
  /** Marca o avatar como puramente decorativo quando o nome já aparece ao lado no DOM. */
  decorative?: boolean;
  /** Escala predefinida (`xs`..`hero`), número em `px` ou medida CSS customizada. */
  size?: UserAvatarSizePreset | number | string;
  /** Estilo do anel perimetral alinhado ao Gold Carbon Glass. */
  ring?: UserAvatarRing;
  /** Silhueta geométrica do recorte. */
  variant?: UserAvatarVariant;
  /** Enquadramento da fotografia real (`object-position`). */
  objectPosition?: CSSProperties['objectPosition'];
  /** Política de fallback quando não há fotografia válida (`default-image` por padrão). */
  fallbackMode?: UserAvatarFallbackMode;
  /** Conteúdo simbólico opcional exibido apenas no estágio final simbólico (`initials`). */
  children?: ReactNode;
}

export const INITIAL_USER_AVATAR_ERROR_STATE: UserAvatarErrorState = {
  failedPrimarySrc: null,
  defaultImageFailedForKey: null,
};

/**
 * Sanitiza `src`: valores vazios ou referências diretas à própria imagem padrão retornam `null`
 * para que entrem sempre no estágio oficial de fallback (com enquadramento óptico correto).
 */
export function normalizeUserAvatarSrc(src?: string | null): string | null {
  if (typeof src !== 'string') {
    return null;
  }

  const trimmed = src.trim();
  if (!trimmed) {
    return null;
  }

  if (
    trimmed === DEFAULT_USER_AVATAR_URL ||
    trimmed === '/default-avatar.png' ||
    trimmed.endsWith('/default-avatar.png')
  ) {
    return null;
  }

  return trimmed;
}

/**
 * Extrai iniciais previsíveis preservando letras acentuadas (`pt-BR`) e ignorando separadores (`•`, `-`).
 */
export function getUserAvatarInitials(name?: string | null): string {
  if (typeof name !== 'string') {
    return '';
  }

  const words = name.trim().match(/\p{L}[\p{L}\p{M}]*/gu);
  if (!words || words.length === 0) {
    return '';
  }

  const firstChar = Array.from(words[0])[0] ?? '';
  if (words.length === 1) {
    return firstChar.toLocaleUpperCase('pt-BR');
  }

  const lastChar = Array.from(words[words.length - 1])[0] ?? '';
  return `${firstChar}${lastChar}`.toLocaleUpperCase('pt-BR');
}

/**
 * Máquina pura determinística de resolução dos 3 estágios de cascata do `UserAvatar`.
 */
export function resolveUserAvatarCascade(
  src: string | null | undefined,
  fallbackMode: UserAvatarFallbackMode = 'default-image',
  errorState: UserAvatarErrorState = INITIAL_USER_AVATAR_ERROR_STATE
): ResolvedUserAvatarCascade {
  const normalizedSrc = normalizeUserAvatarSrc(src);
  const cycleKey = normalizedSrc ?? '__empty__';

  if (normalizedSrc !== null && errorState.failedPrimarySrc !== normalizedSrc) {
    return {
      stage: 'primary',
      resolvedImgSrc: normalizedSrc,
      isDefaultFallbackImage: false,
      cycleKey,
    };
  }

  if (
    fallbackMode === 'default-image' &&
    errorState.defaultImageFailedForKey !== cycleKey
  ) {
    return {
      stage: 'default-image',
      resolvedImgSrc: DEFAULT_USER_AVATAR_URL,
      isDefaultFallbackImage: true,
      cycleKey,
    };
  }

  return {
    stage: 'symbolic',
    resolvedImgSrc: null,
    isDefaultFallbackImage: false,
    cycleKey,
  };
}

/**
 * Aplica transição de falha protegida contra eventos `onError` atrasados de imagens anteriores.
 */
export function applyUserAvatarError(
  prevState: UserAvatarErrorState,
  currentSrc: string | null | undefined,
  fallbackMode: UserAvatarFallbackMode,
  erroredSrc: string | null | undefined
): UserAvatarErrorState {
  if (!erroredSrc) {
    return prevState;
  }

  const cascade = resolveUserAvatarCascade(currentSrc, fallbackMode, prevState);

  if (cascade.stage === 'primary' && erroredSrc === cascade.resolvedImgSrc) {
    return {
      ...prevState,
      failedPrimarySrc: cascade.resolvedImgSrc,
    };
  }

  if (cascade.stage === 'default-image' && erroredSrc === DEFAULT_USER_AVATAR_URL) {
    return {
      ...prevState,
      defaultImageFailedForKey: cascade.cycleKey,
    };
  }

  return prevState;
}

function isSizePreset(value: UserAvatarProps['size']): value is UserAvatarSizePreset {
  return (
    value === 'xs' ||
    value === 'sm' ||
    value === 'md' ||
    value === 'lg' ||
    value === 'xl' ||
    value === 'hero'
  );
}

export const UserAvatar = forwardRef<HTMLSpanElement, UserAvatarProps>(function UserAvatarRender(
  {
    src,
    name,
    alt,
    decorative = false,
    size = 'lg',
    ring = 'gold',
    variant = 'circle',
    objectPosition,
    fallbackMode = 'default-image',
    children,
    className,
    style,
    ...other
  },
  ref
) {
  const [errorState, setErrorState] = useState<UserAvatarErrorState>(
    INITIAL_USER_AVATAR_ERROR_STATE
  );

  const cascade = resolveUserAvatarCascade(src, fallbackMode, errorState);
  const initials = getUserAvatarInitials(name);
  const accessibleLabel = decorative
    ? ''
    : alt?.trim() || (name?.trim() ? `Foto de perfil de ${name.trim()}` : 'Foto de perfil');

  const presetClass = isSizePreset(size) ? `devos-user-avatar--size-${size}` : '';
  const customSizeValue =
    !isSizePreset(size) && size !== undefined
      ? typeof size === 'number'
        ? `${size}px`
        : size
      : undefined;

  const mergedStyle: CSSProperties = {
    ...(customSizeValue ? { ['--user-avatar-size' as string]: customSizeValue } : {}),
    ...(objectPosition ? { ['--user-avatar-object-position' as string]: objectPosition } : {}),
    ['--user-avatar-fallback-scale' as string]: String(DEFAULT_USER_AVATAR_FALLBACK_SCALE),
    ...style,
  };

  const rootClasses = [
    'devos-user-avatar',
    presetClass,
    `devos-user-avatar--variant-${variant}`,
    `devos-user-avatar--ring-${ring}`,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleImageError = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const failedAttrSrc = event.currentTarget.getAttribute('src');
    setErrorState((prev) => applyUserAvatarError(prev, src, fallbackMode, failedAttrSrc));
  };

  const showInitialsInSymbolic =
    fallbackMode !== 'silhouette' && (Boolean(children) || initials.length > 0);

  return (
    <span
      ref={ref}
      data-component="user-avatar"
      data-avatar-stage={cascade.stage}
      className={rootClasses}
      style={mergedStyle}
      aria-hidden={decorative ? 'true' : undefined}
      role={!decorative && cascade.stage === 'symbolic' ? 'img' : undefined}
      aria-label={!decorative && cascade.stage === 'symbolic' ? accessibleLabel : undefined}
      {...other}
    >
      {cascade.resolvedImgSrc !== null ? (
        <img
          className={`devos-user-avatar__img${
            cascade.isDefaultFallbackImage ? ' devos-user-avatar__img--default-fallback' : ''
          }`}
          src={cascade.resolvedImgSrc}
          alt={decorative ? '' : accessibleLabel}
          decoding="async"
          onError={handleImageError}
        />
      ) : showInitialsInSymbolic ? (
        <span className="devos-user-avatar__initials" aria-hidden="true">
          {children ?? initials}
        </span>
      ) : (
        <svg className="devos-user-avatar__silhouette" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c.5-4.4 3.2-6.8 8-6.8s7.5 2.4 8 6.8" />
        </svg>
      )}
    </span>
  );
});
