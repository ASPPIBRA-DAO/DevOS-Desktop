import type { Theme, CSSObject } from '@mui/material/styles';
import type { CarbonVariant, ThemeCardFrameVariant } from '../../native/native-types';
import type { CarbonColorScheme, CarbonTextureOptions } from '../../native/native-carbon';

import { themeConfig } from '../../theme-config';
import { nativeVarAlpha } from '../../native/native-theme-utils';
import {
  buildCarbonSvg,
  getNativeCarbonStyle,
  carbonTextureVariants,
} from '../../native/native-carbon';

export { buildCarbonSvg, getNativeCarbonStyle, carbonTextureVariants };
export type { CarbonColorScheme, CarbonTextureOptions };

export type BgGradientProps = {
  images: string[];
  sizes?: string[];
  positions?: string[];
  repeats?: string[];
};

export function bgGradient({ sizes, repeats, images, positions }: BgGradientProps): CSSObject {
  return {
    backgroundImage: images?.join(', '),
    backgroundSize: sizes?.join(', ') ?? 'cover',
    backgroundRepeat: repeats?.join(', ') ?? 'no-repeat',
    backgroundPosition: positions?.join(', ') ?? 'center',
  };
}

export type BgBlurProps = {
  color: string;
  blur?: number;
  imgUrl?: string;
};

export function bgBlur({ color, blur = 6, imgUrl }: BgBlurProps): CSSObject {
  if (imgUrl) {
    return {
      position: 'relative',
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
      backgroundImage: `url(${imgUrl})`,
      '&::before': {
        position: 'absolute',
        top: 0,
        left: 0,
        zIndex: 9,
        content: '""',
        width: '100%',
        height: '100%',
        backdropFilter: `blur(${blur}px)`,
        WebkitBackdropFilter: `blur(${blur}px)`,
        backgroundColor: color,
      },
    };
  }
  return {
    backdropFilter: `blur(${blur}px)`,
    WebkitBackdropFilter: `blur(${blur}px)`,
    backgroundColor: color,
  };
}

// ----------------------------------------------------------------------
// Carbon Fiber Mixins (Ponte Legada MUI -> Motor Nativo Puro)
// ----------------------------------------------------------------------

const CARBON_PRINT_GUARD: CSSObject = {
  background: 'none !important',
  backgroundImage: 'none !important',
  backgroundColor: 'transparent !important',
};

/** Mixin estático (um único esquema) da textura de carbono. Inclui proteção `@media print`. */
export function bgCarbon(options: CarbonTextureOptions = {}): CSSObject {
  return {
    ...getNativeCarbonStyle(options),
    '@media print': CARBON_PRINT_GUARD,
  };
}

/**
 * Mixin reativo Light/Dark da textura de carbono (Dono Único para consumidores).
 * Com `theme`, usa `theme.applyStyles('dark')`; sem `theme`, usa o seletor
 * `[data-color-scheme="dark"]` definido em `themeConfig.cssVariables`.
 */
export function getCarbonTextureSx(
  theme?: Theme,
  options: Omit<CarbonTextureOptions, 'scheme'> = {}
): CSSObject {
  const light = bgCarbon({ ...options, scheme: 'light' });
  const dark = bgCarbon({ ...options, scheme: 'dark' });

  return {
    ...light,
    ...(theme
      ? theme.applyStyles('dark', dark)
      : { [`[${themeConfig.cssVariables.colorSchemeSelector}="dark"] &`]: dark }),
  };
}

// ----------------------------------------------------------------------
// Card Frame Factory (Sanitized Skeleton — Topologias #01 a #04)
// ----------------------------------------------------------------------

export type CardFrameOptions = {
  /** Topologia estrutural do Card (#01 'double-slot', #02 'header-slot', #03 'open-frame', #04 'divider-surface'). */
  variant?: ThemeCardFrameVariant;
  /** Variante de fibra de carbono do catálogo (padrão: `themeConfig.carbonTexture.defaultVariant`). */
  carbonVariant?: CarbonVariant;
};

/**
 * Fábrica pura da casca externa para as 4 topologias estruturais de Cards (#01 a #04).
 * Opera sobre `<Box component="article">` nativo (100% livre de overrides globais de `MuiCard`).
 */
export function getCardFrameSx(theme?: Theme, options: CardFrameOptions = {}): CSSObject {
  const { variant = 'double-slot' } = options;
  const isCarbonShell =
    variant === 'open-frame' ||
    variant === '1' ||
    variant === '#1' ||
    variant === 'full-carbon-contrast';

  const institutionalBorder =
    theme?.vars?.borders?.institutional ?? themeConfig.borders.light.institutional;
  const blackChannel = theme?.vars?.palette?.common?.blackChannel ?? '0 0 0';
  const goldLightChannel = theme?.vars?.palette?.primary?.lightChannel ?? '252 213 53';
  const whiteChannel = theme?.vars?.palette?.common?.whiteChannel ?? '255 255 255';

  if (isCarbonShell) {
    return {
      position: 'relative',
      boxSizing: 'border-box',
      border: `1px solid ${institutionalBorder}`,
      boxShadow: `0 16px 30px -12px ${nativeVarAlpha(blackChannel, 0.65)}, inset 0 1px 0 ${nativeVarAlpha(goldLightChannel, 0.28)}, inset 0 -1px 0 ${nativeVarAlpha(whiteChannel, 0.06)}`,
      '@media print': CARBON_PRINT_GUARD,
    };
  }

  return {
    position: 'relative',
    boxSizing: 'border-box',
    background: 'var(--liquidGlass-background)',
    boxShadow: 'var(--liquidGlass-boxShadow)',
    backdropFilter: 'var(--liquidGlass-blur)',
    WebkitBackdropFilter: 'var(--liquidGlass-blur)',
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      borderRadius: 'inherit',
      padding: `${themeConfig.liquidGlass.defaults.borderWidth}px`,
      boxSizing: 'border-box',
      pointerEvents: 'none',
      background: 'var(--liquidGlass-rimBackground)',
      WebkitMask:
        'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
      WebkitMaskComposite: 'xor',
      mask: 'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
      maskComposite: 'exclude',
      boxShadow: 'var(--liquidGlass-rimBoxShadow)',
    },
    '@media print': CARBON_PRINT_GUARD,
  };
}
