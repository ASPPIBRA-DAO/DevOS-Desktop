import type {
  TypeAction,
  PaletteColor,
  ColorSystemOptions,
  PaletteColorChannel,
} from '@mui/material/styles';
import type {
  SchemesRecord,
  PaletteColorKey,
  ThemeColorScheme,
  PaletteColorNoChannels,
  ThemeBorderSchemeTokens,
  ThemeSurfaceSchemeTokens,
  ThemeGradientSchemeTokens,
  ThemeLiquidGlassCssVarsTokens,
} from '../types';

import { varAlpha, createPaletteChannel } from 'minimal-shared/utils';

import { opacity } from './opacity';
import { themeConfig } from '../theme-config';

// ----------------------------------------------------------------------

export type { PaletteColorKey, PaletteColorNoChannels };
export type CommonColorsKeys = 'black' | 'white';

export type PaletteColorWithChannels = PaletteColor & PaletteColorChannel;

export type PaletteColorExtend = {
  lighter: string;
  darker: string;
  lighterChannel: string;
  darkerChannel: string;
};

export type CommonColorsExtend = {
  whiteChannel: string;
  blackChannel: string;
};

export type TypeTextExtend = {
  disabledChannel: string;
};

export type TypeBackgroundExtend = {
  subtle: string;
  subtleChannel: string;
  neutral: string;
  neutralChannel: string;
  elevated: string;
  elevatedChannel: string;
};

export type GreyExtend = {
  '50Channel': string;
  '100Channel': string;
  '200Channel': string;
  '300Channel': string;
  '400Channel': string;
  '500Channel': string;
  '600Channel': string;
  '700Channel': string;
  '800Channel': string;
  '900Channel': string;
};

export type PaletteExtend = {
  shared: {
    inputOutlined: string;
    inputUnderline: string;
    paperOutlined: string;
    buttonOutlined: string;
  };
};

export type ActionExtend = {
  hoverOpacity: number;
  selectedOpacity: number;
  focusOpacity: number;
  disabledOpacity: number;
  activatedOpacity: number;
};

// ----------------------------------------------------------------------

/**
 * Core palette (primary, secondary, info, success, warning, error, common, grey)
 */
export const primary = createPaletteChannel(themeConfig.palette.primary);
export const secondary = createPaletteChannel(themeConfig.palette.secondary);
export const info = createPaletteChannel(themeConfig.palette.info);
export const success = createPaletteChannel(themeConfig.palette.success);
export const warning = createPaletteChannel(themeConfig.palette.warning);
export const error = createPaletteChannel(themeConfig.palette.error);
export const common = createPaletteChannel(themeConfig.palette.common);
export const grey = createPaletteChannel(themeConfig.palette.grey);

/**
 * Text & Background (Derived 100% from themeConfig.palette)
 */
export const text = {
  light: createPaletteChannel(themeConfig.palette.text.light),
  dark: createPaletteChannel(themeConfig.palette.text.dark),
};

export const background = {
  light: createPaletteChannel(themeConfig.palette.background.light),
  dark: createPaletteChannel(themeConfig.palette.background.dark),
};

/**
 * Surfaces & Borders per color scheme (Derived 100% from themeConfig)
 */
export const surfaces: Record<ThemeColorScheme, ThemeSurfaceSchemeTokens> = {
  light: themeConfig.surfaces.light,
  dark: themeConfig.surfaces.dark,
};

export const borders: Record<ThemeColorScheme, ThemeBorderSchemeTokens> = {
  light: themeConfig.borders.light,
  dark: themeConfig.borders.dark,
};

export const gradients: Record<ThemeColorScheme, ThemeGradientSchemeTokens> = {
  light: themeConfig.gradients.light,
  dark: themeConfig.gradients.dark,
};

export const liquidGlass: Record<ThemeColorScheme, ThemeLiquidGlassCssVarsTokens> = {
  light: {
    blur: themeConfig.liquidGlass.blur,
    ...themeConfig.liquidGlass.light,
  },
  dark: {
    blur: themeConfig.liquidGlass.blur,
    ...themeConfig.liquidGlass.dark,
  },
};

/**
 * Action tokens
 */
export const action = (mode: 'light' | 'dark'): Partial<TypeAction> => ({
  active: mode === 'light' ? grey[600] : grey[500],
  hover: varAlpha(grey['500Channel'], 0.08),
  selected: varAlpha(grey['500Channel'], 0.16),
  focus: varAlpha(grey['500Channel'], 0.24),
  disabled: varAlpha(grey['500Channel'], 0.8),
  disabledBackground: varAlpha(grey['500Channel'], 0.24),
  hoverOpacity: 0.08,
  selectedOpacity: 0.08,
  focusOpacity: 0.12,
  activatedOpacity: 0.12,
  disabledOpacity: 0.48,
});

/**
 * Extended palette
 */
export const extendPalette: PaletteExtend = {
  shared: {
    inputUnderline: varAlpha(grey['500Channel'], opacity.inputUnderline),
    inputOutlined: varAlpha(grey['500Channel'], 0.2),
    paperOutlined: varAlpha(grey['500Channel'], 0.16),
    buttonOutlined: varAlpha(grey['500Channel'], 0.32),
  },
};

/**
 * Base configuration
 */
export const basePalette: ColorSystemOptions['palette'] = {
  primary,
  secondary,
  info,
  success,
  warning,
  error,
  common,
  grey,
  divider: varAlpha(grey['500Channel'], 0.2),
  TableCell: { border: varAlpha(grey['500Channel'], 0.2) },
  ...extendPalette,
};

export const palette: SchemesRecord<ColorSystemOptions['palette']> = {
  light: {
    ...basePalette,
    text: text.light,
    background: background.light,
    action: action('light'),
  },
  dark: {
    ...basePalette,
    text: text.dark,
    background: background.dark,
    action: action('dark'),
  },
};

export const colorKeys: {
  palette: PaletteColorKey[];
  common: CommonColorsKeys[];
} = {
  palette: ['primary', 'secondary', 'info', 'success', 'warning', 'error'],
  common: ['black', 'white'],
};
