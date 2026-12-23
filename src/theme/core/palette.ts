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

import { opacity } from './opacity';
import { themeConfig } from '../theme-config';
import { nativeVarAlpha, createNativePaletteChannel } from '../native/native-theme-utils';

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
 * Derived 100% natively without external runtime libraries.
 */
export const primary = createNativePaletteChannel(themeConfig.palette.primary);
export const secondary = createNativePaletteChannel(themeConfig.palette.secondary);
export const info = createNativePaletteChannel(themeConfig.palette.info);
export const success = createNativePaletteChannel(themeConfig.palette.success);
export const warning = createNativePaletteChannel(themeConfig.palette.warning);
export const error = createNativePaletteChannel(themeConfig.palette.error);
export const common = createNativePaletteChannel(themeConfig.palette.common);
export const grey = createNativePaletteChannel(themeConfig.palette.grey);

/**
 * Text & Background (Derived 100% from themeConfig.palette)
 */
export const text = {
  light: createNativePaletteChannel(themeConfig.palette.text.light),
  dark: createNativePaletteChannel(themeConfig.palette.text.dark),
};

export const background = {
  light: createNativePaletteChannel(themeConfig.palette.background.light),
  dark: createNativePaletteChannel(themeConfig.palette.background.dark),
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

export const gemstones = {
  ouro: createNativePaletteChannel(themeConfig.gemstones.ouro),
  paraiba: createNativePaletteChannel(themeConfig.gemstones.paraiba),
  skyblue: createNativePaletteChannel(themeConfig.gemstones.skyblue),
  indicolita: createNativePaletteChannel(themeConfig.gemstones.indicolita),
  ametista: createNativePaletteChannel(themeConfig.gemstones.ametista),
};

const ACTION_OPACITIES = {
  hover: 0.08,
  selected: 0.16,
  focus: 0.24,
  activated: 0.12,
  disabled: 0.48,
  disabledBackground: 0.24,
} as const;

/**
 * Action tokens
 */
export const action = (mode: 'light' | 'dark'): Partial<TypeAction> => ({
  active: mode === 'light' ? grey[600] : grey[500],
  hover: nativeVarAlpha(grey['500Channel'], ACTION_OPACITIES.hover),
  selected: nativeVarAlpha(grey['500Channel'], ACTION_OPACITIES.selected),
  focus: nativeVarAlpha(grey['500Channel'], ACTION_OPACITIES.focus),
  disabled: nativeVarAlpha(grey['500Channel'], ACTION_OPACITIES.disabled),
  disabledBackground: nativeVarAlpha(grey['500Channel'], ACTION_OPACITIES.disabledBackground),
  hoverOpacity: ACTION_OPACITIES.hover,
  selectedOpacity: ACTION_OPACITIES.selected,
  focusOpacity: ACTION_OPACITIES.focus,
  activatedOpacity: ACTION_OPACITIES.activated,
  disabledOpacity: ACTION_OPACITIES.disabled,
});

/**
 * Extended palette
 */
export const extendPalette: PaletteExtend = {
  shared: {
    inputUnderline: nativeVarAlpha(grey['500Channel'], opacity.inputUnderline),
    inputOutlined: nativeVarAlpha(grey['500Channel'], 0.2),
    paperOutlined: nativeVarAlpha(grey['500Channel'], 0.16),
    buttonOutlined: nativeVarAlpha(grey['500Channel'], 0.32),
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
  divider: nativeVarAlpha(grey['500Channel'], 0.2),
  TableCell: { border: nativeVarAlpha(grey['500Channel'], 0.2) },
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
