// ----------------------------------------------------------------------
// DEVOS DESKTOP — 100% NATIVE THEME TYPES (ZERO FRAMEWORK DEPENDENCIES)
// ----------------------------------------------------------------------

export type ThemeDirection = 'ltr' | 'rtl';
export type ThemeColorScheme = 'light' | 'dark';
export type PaletteColorKey = 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error';

export type ThemeGemstoneKey = 'ouro' | 'paraiba' | 'skyblue' | 'indicolita' | 'ametista';

export type ThemeGemstoneScale = {
  lighter: string;
  light: string;
  main: string;
  dark: string;
  darker: string;
};

export type ThemeGemstonesTokens = Record<ThemeGemstoneKey, ThemeGemstoneScale>;

export type ThemeLiquidGlassVariant =
  | 'crystal'
  | 'smoked-gold'
  | 'obsidian'
  | 'obsidian-gold'
  | 'inner-gold'
  | 'bicolor'
  | 'paraiba'
  | 'skyblue'
  | 'indicolita'
  | 'ametista'
  | 'alexandrita';

export type ThemeLiquidGlassRelief = 'elevated' | 'recessed';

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
  innerRimBackground: string;
  goldBackground: string;
  goldBoxShadow: string;
  goldRimBackground: string;
  goldRimBoxShadow: string;
  goldInnerRimBackground: string;
  fallbackBackground: string;
};

export type ThemeLiquidGlassCssVarsTokens = ThemeLiquidGlassSchemeTokens & {
  blur: string;
};

export type ThemeLiquidGlassTokens = {
  blur: string;
  defaults: {
    borderRadius: number;
    borderWidth: number;
    rimGap: number;
  };
  light: ThemeLiquidGlassSchemeTokens;
  dark: ThemeLiquidGlassSchemeTokens;
};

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
  deep: ThemeCarbonColorRef;
  base: ThemeCarbonColorRef;
  fiberA: ThemeCarbonColorRef;
  fiberB: ThemeCarbonColorRef;
  mid: ThemeCarbonColorRef;
  highlight: ThemeCarbonColorRef;
  gold: ThemeCarbonColorRef;
  goldLight: ThemeCarbonColorRef;
  goldDark: ThemeCarbonColorRef;
};

export type ThemeCarbonTextureTokens = {
  defaultVariant: ThemeCarbonVariant;
  weaveSize: number;
  gloss: number;
  light: ThemeCarbonSchemeTokens;
  dark: ThemeCarbonSchemeTokens;
};

export type CarbonVariant = ThemeCarbonVariant;

export type DoubleSlotSurfaceScheme = 'carbon-frame' | 'glass-frame';

export type DoubleSlotCardModel = '1' | '2' | '#1' | '#2' | 1 | 2;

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

export type ThemeCssVariablesBase = {
  cssVarPrefix?: string;
  rootSelector?: string;
  colorSchemeSelector?: string;
  disableCssColorScheme?: boolean;
};

export type ThemeColorPreset =
  | 'default'
  | 'preset1'
  | 'preset2'
  | 'preset3'
  | 'preset4'
  | 'preset5';

export type NativeThemeSettingsInput = {
  colorScheme?: ThemeColorScheme;
  contrast?: 'default' | 'high';
  primaryColor?: ThemeColorPreset | string;
  fontFamily?: string;
  fontSize?: number;
};
