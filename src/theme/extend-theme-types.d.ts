import type {} from '@mui/lab/themeAugmentation';
import type {} from '@mui/x-data-grid/themeAugmentation';
import type {} from '@mui/x-date-pickers/themeAugmentation';
import type {} from '@mui/material/themeCssVarsAugmentation';
import type { MixinsExtend } from './core/mixins';
import type { OpacityExtend } from './core/opacity';
import type { TypographyVariantsExtend } from './core/typography';
import type {
  GreyExtend,
  ActionExtend,
  PaletteExtend,
  TypeTextExtend,
  CommonColorsExtend,
  PaletteColorExtend,
  TypeBackgroundExtend,
} from './core/palette';
import type {
  DeepPartial,
  CustomShadows,
  ThemeLiquidGlassTokens,
  ThemeBorderSchemeTokens,
  ThemeSurfaceSchemeTokens,
  ThemeGradientSchemeTokens,
  ThemeLiquidGlassCssVarsTokens,
} from './types';

// ----------------------------------------------------------------------

declare module '@mui/material/styles' {
  // primary, secondary, info, success, warning, error
  interface PaletteColor extends PaletteColorExtend {}
  interface SimplePaletteColorOptions extends Partial<PaletteColorExtend> {}

  // text, background, common, grey, action
  interface Color extends GreyExtend {}
  interface TypeText extends TypeTextExtend {}
  interface TypeAction extends ActionExtend {}
  interface CommonColors extends CommonColorsExtend {}
  interface TypeBackground extends TypeBackgroundExtend {}

  // extend palette
  interface Palette extends PaletteExtend {}
  interface PaletteOptions extends DeepPartial<PaletteExtend> {}

  // typography
  interface TypographyVariants extends TypographyVariantsExtend {}
  interface TypographyVariantsOptions extends Partial<TypographyVariantsExtend> {}

  // mixins
  interface Mixins extends MixinsExtend {}
  interface MixinsOptions extends Partial<MixinsExtend> {}

  // opacity
  interface Opacity extends OpacityExtend {}

  // color schemes & vars
  interface ColorSystem {
    customShadows: CustomShadows;
    surfaces: ThemeSurfaceSchemeTokens;
    borders: ThemeBorderSchemeTokens;
    gradients: ThemeGradientSchemeTokens;
    liquidGlass: ThemeLiquidGlassCssVarsTokens;
  }

  interface Theme {
    customShadows: CustomShadows;
    surfaces: ThemeSurfaceSchemeTokens;
    borders: ThemeBorderSchemeTokens;
    gradients: ThemeGradientSchemeTokens;
    liquidGlass: ThemeLiquidGlassTokens;
  }

  interface ThemeOptions {
    customShadows?: Partial<CustomShadows>;
    surfaces?: Partial<ThemeSurfaceSchemeTokens>;
    borders?: Partial<ThemeBorderSchemeTokens>;
    gradients?: Partial<ThemeGradientSchemeTokens>;
    liquidGlass?: ThemeLiquidGlassTokens;
  }

  interface ThemeVars {
    customShadows: CustomShadows;
    opacity: OpacityExtend;
    surfaces: ThemeSurfaceSchemeTokens;
    borders: ThemeBorderSchemeTokens;
    gradients: ThemeGradientSchemeTokens;
    liquidGlass: ThemeLiquidGlassCssVarsTokens;
  }
}

declare module '@mui/material' {
  interface Color extends GreyExtend {}
}
