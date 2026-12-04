import type {
  Theme,
  Shadows,
  Components,
  ColorSystemOptions,
  CssVarsThemeOptions,
  SupportedColorScheme,
  ThemeOptions as MuiThemeOptions,
} from '@mui/material/styles';

// ----------------------------------------------------------------------

export type ThemeDirection = 'ltr' | 'rtl';
export type ThemeColorScheme = SupportedColorScheme;
export type PaletteColorKey = 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error';

export type ThemeCommonColors = {
  black: string;
  white: string;
};

export type PaletteColorNoChannels = {
  lighter: string;
  light: string;
  main: string;
  dark: string;
  darker: string;
  contrastText: string;
};

export type ThemeSurfaceSchemeTokens = {
  primary: string;
  secondary: string;
  elevated: string;
  translucent: string;
  glass: string;
  glassHeader: string;
  glassOverlay: string;
};

export type ThemeBorderSchemeTokens = {
  subtle: string;
  institutional: string;
  institutionalStrong: string;
  focus: string;
  lightHighlight: string;
};

export type ThemeBorderOpacityTokens = {
  subtle: number;
  institutional: number;
  institutionalStrong: number;
  focus: number;
};

export type ThemeTextTokens = {
  primary: string;
  secondary: string;
  disabled: string;
};

export type ThemeBackgroundTokens = {
  paper: string;
  default: string;
  subtle: string;
  neutral: string;
  elevated: string;
};

export type ThemeFontFamilies = {
  primary: string;
  secondary: string;
  display: string;
  monospace: string;
};

export type ThemeFontWeights = {
  light: number;
  regular: number;
  medium: number;
  semiBold: number;
  bold: number;
  extraBold: number;
};

export type ThemeResponsiveFontScale = {
  basePx: number;
  sm?: number;
  md?: number;
  lg?: number;
};

export type ThemeTypographyTokens = {
  fontFamilies: ThemeFontFamilies;
  fontWeights: ThemeFontWeights;
  lineHeights: {
    h1: number;
    h2: number;
    h3: number;
    h4: number;
    h5: number;
    h6: number;
    subtitle1: number;
    subtitle2: number;
    body1: number;
    body2: number;
    caption: number;
    overline: number;
    button: number;
  };
  letterSpacing: {
    tight: string;
    normal: string;
    wide: string;
    institutional: string;
  };
  responsiveScales: {
    h1: ThemeResponsiveFontScale;
    h2: ThemeResponsiveFontScale;
    h3: ThemeResponsiveFontScale;
    h4: ThemeResponsiveFontScale;
    h5: ThemeResponsiveFontScale;
    h6: ThemeResponsiveFontScale;
    subtitle1: ThemeResponsiveFontScale;
    subtitle2: ThemeResponsiveFontScale;
    body1: ThemeResponsiveFontScale;
    body2: ThemeResponsiveFontScale;
    caption: ThemeResponsiveFontScale;
    overline: ThemeResponsiveFontScale;
    button: ThemeResponsiveFontScale;
  };
};

export type ThemeGradientSchemeTokens = {
  primary: string;
  primaryHover: string;
  surfaceHeader: string;
  carbonCapsule: string;
  goldAccentLine: string;
};

export type ThemeGradientsTokens = {
  primary: string;
  primaryHover: string;
  carbonHeaderLight: string;
  carbonHeaderDark: string;
  carbonCapsule: string;
  goldAccentLine: string;
  light: ThemeGradientSchemeTokens;
  dark: ThemeGradientSchemeTokens;
};

export type ThemeLiquidGlassSchemeTokens = {
  background: string;
  boxShadow: string;
  rimBackground: string;
  rimBoxShadow: string;
  innerRimBackground?: string;
};

export type ThemeLiquidGlassCssVarsTokens = ThemeLiquidGlassSchemeTokens & {
  blur: string;
};

export type ThemeLiquidGlassTokens = {
  blur: string;
  defaults: {
    borderRadius: number;
    borderWidth: number;
  };
  light: ThemeLiquidGlassSchemeTokens;
  dark: ThemeLiquidGlassSchemeTokens;
};

/** **************************************
 * Carbon Fiber Textures (Gold Carbon Glass)
 *************************************** */

/** Catálogo oficial das 21 variantes de textura de fibra de carbono. */
export type ThemeCarbonVariant =
  | 'twill-2x2'
  | 'plain-1x1'
  | 'twill-45-bias'
  | 'honeycomb-3d'
  | 'hybrid-i-pattern'
  | 'gold-weave'
  | 'satin-5hs'
  | 'forged-carbon'
  | 'spread-tow'
  | 'chevron-v'
  | 'unidirectional-ud'
  | 'dry-carbon-matte'
  | 'knurled-diamond-3d'
  | 'triaxial-isogrid-3d'
  | 'isometric-cube-3d'
  | 'dragon-scale-armor-3d'
  | 'perforated-acoustic-3d'
  | 'micro-obsidian-3d'
  | 'twill-epoxy-3d'
  | 'carbon-gold-3d'
  | 'hex-honeycomb-3d';

/**
 * Referência tipada a um token cromático de `themeConfig.palette` (SSOT).
 * Nenhuma cor literal é armazenada nas texturas — apenas ponteiros para a paleta.
 */
export type ThemeCarbonColorRef =
  | { group: 'grey'; key: '50' | '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900' }
  | { group: 'primary'; key: 'lighter' | 'light' | 'main' | 'dark' | 'darker' }
  | { group: 'common'; key: 'black' | 'white' }
  | {
      group: 'background';
      scheme: 'light' | 'dark';
      key: 'paper' | 'default' | 'subtle' | 'neutral' | 'elevated';
    };

export type ThemeCarbonSchemeTokens = {
  /** Fundo mais profundo (sulcos, cavidades, sombras). */
  deep: ThemeCarbonColorRef;
  /** Resina / base da placa. */
  base: ThemeCarbonColorRef;
  /** Feixe iluminado (tow claro). */
  fiberA: ThemeCarbonColorRef;
  /** Feixe em sombra (tow escuro). */
  fiberB: ThemeCarbonColorRef;
  /** Tom intermediário (faces laterais, chanfros). */
  mid: ThemeCarbonColorRef;
  /** Realce especular (usado sempre com opacidade). */
  highlight: ThemeCarbonColorRef;
  /** Fio de ouro principal. */
  gold: ThemeCarbonColorRef;
  /** Fio de ouro iluminado. */
  goldLight: ThemeCarbonColorRef;
  /** Fio de ouro em sombra. */
  goldDark: ThemeCarbonColorRef;
};

export type ThemeCarbonTextureTokens = {
  defaultVariant: ThemeCarbonVariant;
  /** Tamanho-base (px) usado nas fórmulas de `tile` de cada variante. */
  weaveSize: number;
  /** Intensidade (0..1) da camada de brilho especular. */
  gloss: number;
  light: ThemeCarbonSchemeTokens;
  dark: ThemeCarbonSchemeTokens;
};

/** Alias oficial para variantes de fibra de carbono em componentes de Card. */
export type CarbonVariant = ThemeCarbonVariant;

/** Variações de esquema de superfície da geometria #01 DoubleSlotCard. */
export type DoubleSlotSurfaceScheme = 'carbon-frame' | 'glass-frame';

/** Legado/compatibilidade com model='1' | '2' em DoubleSlotCard. */
export type DoubleSlotCardModel = '1' | '2' | '#1' | '#2' | 1 | 2;

/** As 4 topologias estruturais nativas de Cards (#01 a #04) + aliases de compatibilidade. */
export type ThemeCardFrameVariant =
  | 'double-slot'
  | 'header-slot'
  | 'open-frame'
  | 'divider-surface'
  | '1'
  | '2'
  | '#1'
  | '#2'
  | 'full-carbon-contrast'
  | 'crystal-dual-carbon-modules';

export type CustomShadows = {
  z1: string;
  z4: string;
  z8: string;
  z12: string;
  z16: string;
  z20: string;
  z24: string;
  primary: string;
  secondary: string;
  info: string;
  success: string;
  warning: string;
  error: string;
  card: string;
  dialog: string;
  dropdown: string;
};

export type ThemeCssVariables = Pick<
  CssVarsThemeOptions,
  | 'cssVarPrefix'
  | 'rootSelector'
  | 'colorSchemeSelector'
  | 'disableCssColorScheme'
  | 'shouldSkipGeneratingVar'
>;

type ColorSchemeOptionsExtended = ColorSystemOptions & {
  shadows?: Partial<Shadows>;
  customShadows?: Partial<CustomShadows>;
  surfaces?: Partial<ThemeSurfaceSchemeTokens>;
  borders?: Partial<ThemeBorderSchemeTokens>;
  gradients?: Partial<ThemeGradientSchemeTokens>;
  liquidGlass?: Partial<ThemeLiquidGlassCssVarsTokens>;
};

export type SchemesRecord<T> = Partial<Record<ThemeColorScheme, T>>;

export type ThemeOptions = Omit<MuiThemeOptions, 'components'> &
  Pick<CssVarsThemeOptions, 'defaultColorScheme'> & {
    colorSchemes?: SchemesRecord<ColorSchemeOptionsExtended>;
    cssVariables?: ThemeCssVariables;
    components?: Components<Theme>;
    liquidGlass?: ThemeLiquidGlassTokens;
  };

export type DeepPartial<T> = T extends object ? { [P in keyof T]?: DeepPartial<T[P]> } : T;
