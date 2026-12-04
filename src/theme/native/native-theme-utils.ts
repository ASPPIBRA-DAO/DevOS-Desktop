// ----------------------------------------------------------------------
// DEVOS DESKTOP — NATIVE THEME PRIMITIVE UTILITIES (100% ZERO MUI / ZERO EXTERNAL DEPS)
// ----------------------------------------------------------------------

export const NATIVE_FALLBACK_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"';

export const NATIVE_BREAKPOINTS = {
  xs: 0,
  sm: 600,
  md: 900,
  lg: 1200,
  xl: 1536,
} as const;

export type NativeBreakpointKey = keyof typeof NATIVE_BREAKPOINTS;

export type WithRgbChannels<T extends Record<string, string>> = T & {
  [K in keyof T as `${Extract<K, string>}Channel`]: string;
};

export function nativeSetFont(fontName?: string): string {
  return fontName ? `"${fontName}", ${NATIVE_FALLBACK_FONT_STACK}` : NATIVE_FALLBACK_FONT_STACK;
}

export function nativePxToRem(px: number): string {
  if (typeof px !== 'number' || Number.isNaN(px)) {
    throw new Error(`Invalid pixel value: ${px}`);
  }
  return `${px / 16}rem`;
}

export function nativeRemToPx(rem: string): number {
  const numeric = Number.parseFloat(rem);
  return Math.round(numeric * 16);
}

export function nativeBreakpointUp(key: NativeBreakpointKey): string {
  return `@media (min-width:${NATIVE_BREAKPOINTS[key]}px)`;
}

const SIX_DIGIT_HEX_PATTERN = new RegExp('^\\x23[0-9A-F]{6}$', 'i');

export function nativeHexToRgbChannel(hexColor: string): string {
  if (!hexColor) {
    throw new Error('Hex color is undefined!');
  }
  if (!SIX_DIGIT_HEX_PATTERN.test(hexColor)) {
    throw new Error(`Invalid 6-digit hex color token: ${hexColor}`);
  }

  const r = Number.parseInt(hexColor.slice(1, 3), 16);
  const g = Number.parseInt(hexColor.slice(3, 5), 16);
  const b = Number.parseInt(hexColor.slice(5, 7), 16);

  return `${r} ${g} ${b}`;
}

export function createNativePaletteChannel<T extends Record<string, string>>(
  hexRecord: T
): WithRgbChannels<T> {
  const channels: Record<string, string> = {};

  Object.entries(hexRecord).forEach(([key, value]) => {
    if (value) {
      channels[`${key}Channel`] = nativeHexToRgbChannel(value);
    }
  });

  return {
    ...hexRecord,
    ...channels,
  } as WithRgbChannels<T>;
}

function normalizeAlphaPercentage(alpha: number | string, targetColor: string): string {
  if (typeof alpha === 'string') {
    const trimmed = alpha.trim();
    if (trimmed.endsWith('%')) {
      return trimmed;
    }
    if (trimmed.includes('var(--')) {
      return `calc(${trimmed} * 100%)`;
    }
    const parsed = Number.parseFloat(trimmed);
    if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 1) {
      return `${Number((parsed * 100).toFixed(2))}%`;
    }
    throw new Error(`[Alpha]: Invalid opacity "${alpha}" for ${targetColor}.`);
  }

  if (typeof alpha === 'number' && !Number.isNaN(alpha) && alpha >= 0 && alpha <= 1) {
    return `${Number((alpha * 100).toFixed(2))}%`;
  }

  throw new Error(`[Alpha]: Invalid opacity "${alpha}" for ${targetColor}.`);
}

export function nativeVarAlpha(colorChannel: string, alpha: number | string = 1): string {
  const trimmed = colorChannel?.trim();
  if (!trimmed) {
    throw new Error('[Alpha]: Color channel is undefined or empty!');
  }

  if (
    trimmed.startsWith('\x23') ||
    trimmed.startsWith('rgb') ||
    trimmed.startsWith('rgba') ||
    (!trimmed.includes('var') && trimmed.includes('Channel'))
  ) {
    throw new Error(`[Alpha]: Unsupported color format "${trimmed}". Expected RGB channel or CSS var.`);
  }

  const pct = normalizeAlphaPercentage(alpha, trimmed);

  if (trimmed.toLowerCase() === 'currentcolor') {
    return `color-mix(in srgb, currentColor ${pct}, transparent)`;
  }

  return `rgba(${trimmed} / ${pct})`;
}
