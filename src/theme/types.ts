import type {
  Theme,
  Shadows,
  Direction,
  Components,
  PaletteColor,
  ColorSystemOptions,
  CssVarsThemeOptions,
  SupportedColorScheme,
  ThemeOptions as MuiThemeOptions,
} from '@mui/material/styles';

// ----------------------------------------------------------------------

export type ThemeDirection = Direction;
export type ThemeColorScheme = SupportedColorScheme;
export type PaletteColorKey = 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error';

export type PaletteColorNoChannels = Omit<PaletteColor, 'lighterChannel' | 'darkerChannel'> & {
  lighter: string;
  darker: string;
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
