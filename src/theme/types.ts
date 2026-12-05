import type {
  Theme,
  Shadows,
  Components,
  ColorSystemOptions,
  CssVarsThemeOptions,
  ThemeOptions as MuiThemeOptions,
} from '@mui/material/styles';
import type {
  CustomShadows,
  ThemeColorScheme,
  ThemeLiquidGlassTokens,
  ThemeBorderSchemeTokens,
  ThemeSurfaceSchemeTokens,
  ThemeGradientSchemeTokens,
  ThemeLiquidGlassCssVarsTokens,
} from './native/native-types';

// ----------------------------------------------------------------------

export type * from './native/native-types';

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
