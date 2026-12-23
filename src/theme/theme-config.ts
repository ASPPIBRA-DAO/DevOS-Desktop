import type {
  ThemeDirection,
  ThemeTextTokens,
  ThemeColorScheme,
  ThemeCommonColors,
  ThemeFontFamilies,
  ThemeGradientsTokens,
  ThemeGemstonesTokens,
  ThemeTypographyTokens,
  ThemeBackgroundTokens,
  ThemeCssVariablesBase,
  PaletteColorNoChannels,
  ThemeLiquidGlassTokens,
  ThemeBorderSchemeTokens,
  ThemeSurfaceSchemeTokens,
  ThemeBorderOpacityTokens,
  ThemeCarbonTextureTokens,
} from './native/native-types';

// ----------------------------------------------------------------------

export type {
  CarbonVariant,
  ThemeTextTokens,
  ThemeFontWeights,
  ThemeGemstoneKey,
  ThemeCommonColors,
  ThemeFontFamilies,
  ThemeGemstoneScale,
  ThemeCarbonVariant,
  DoubleSlotCardModel,
  ThemeCarbonColorRef,
  ThemeGradientsTokens,
  ThemeGemstonesTokens,
  ThemeTypographyTokens,
  ThemeBackgroundTokens,
  ThemeCardFrameVariant,
  ThemeLiquidGlassTokens,
  ThemeLiquidGlassRelief,
  ThemeBorderSchemeTokens,
  ThemeCarbonSchemeTokens,
  DoubleSlotSurfaceScheme,
  ThemeLiquidGlassVariant,
  ThemeSurfaceSchemeTokens,
  ThemeBorderOpacityTokens,
  ThemeResponsiveFontScale,
  ThemeCarbonTextureTokens,
  ThemeGradientSchemeTokens,
  ThemeLiquidGlassSchemeTokens,
} from './native/native-types';

export type ThemeConfig = {
  direction: ThemeDirection;
  classesPrefix: string;
  modeStorageKey: string;
  defaultMode: ThemeColorScheme;
  cssVariables: ThemeCssVariablesBase;
  fontFamily: ThemeFontFamilies;
  typography: ThemeTypographyTokens;
  palette: Record<
    'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error',
    PaletteColorNoChannels
  > & {
    common: ThemeCommonColors;
    grey: Record<
      '50' | '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900',
      string
    >;
    text: Record<'light' | 'dark', ThemeTextTokens>;
    background: Record<'light' | 'dark', ThemeBackgroundTokens>;
  };
  surfaces: Record<'light' | 'dark', ThemeSurfaceSchemeTokens>;
  borders: Record<'light' | 'dark', ThemeBorderSchemeTokens> & {
    opacity: ThemeBorderOpacityTokens;
  };
  gradients: ThemeGradientsTokens;
  gemstones: ThemeGemstonesTokens;
  liquidGlass: ThemeLiquidGlassTokens;
  carbonTexture: ThemeCarbonTextureTokens;
};

const DEFAULT_FONT_FAMILIES: ThemeFontFamilies = {
  primary: 'Public Sans Variable',
  secondary: 'Barlow',
  display: 'Orbitron',
  monospace:
    '"Liberation Mono", "JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Courier New", monospace',
};

export const themeConfig: ThemeConfig = {
  /** **************************************
   * Base
   *************************************** */
  defaultMode: 'light',
  modeStorageKey: 'theme-mode',
  direction: 'ltr',
  classesPrefix: 'devos',
  /** **************************************
   * CSS Variables
   *************************************** */
  cssVariables: {
    cssVarPrefix: '',
    colorSchemeSelector: 'data-color-scheme',
  },
  /** **************************************
   * Typography (Centralized Families, Weights, LineHeights, LetterSpacing & Responsive Scales)
   *************************************** */
  fontFamily: DEFAULT_FONT_FAMILIES,
  typography: {
    fontFamilies: DEFAULT_FONT_FAMILIES,
    fontWeights: {
      light: 300,
      regular: 400,
      medium: 500,
      semiBold: 600,
      bold: 700,
      extraBold: 800,
    },
    lineHeights: {
      h1: 80 / 64,
      h2: 64 / 48,
      h3: 1.5,
      h4: 1.5,
      h5: 1.5,
      h6: 28 / 18,
      subtitle1: 1.5,
      subtitle2: 22 / 14,
      body1: 1.5,
      body2: 22 / 14,
      caption: 1.5,
      overline: 1.5,
      button: 24 / 14,
    },
    letterSpacing: {
      tight: '-0.02em',
      normal: '0em',
      wide: '0.04em',
      institutional: '0.08em',
    },
    responsiveScales: {
      h1: { basePx: 40, sm: 52, md: 58, lg: 64 },
      h2: { basePx: 32, sm: 40, md: 44, lg: 48 },
      h3: { basePx: 24, sm: 26, md: 30, lg: 32 },
      h4: { basePx: 20, md: 24 },
      h5: { basePx: 18, sm: 19 },
      h6: { basePx: 17, sm: 18 },
      subtitle1: { basePx: 16 },
      subtitle2: { basePx: 14 },
      body1: { basePx: 16 },
      body2: { basePx: 14 },
      caption: { basePx: 12 },
      overline: { basePx: 12 },
      button: { basePx: 14 },
    },
  },
  /** **************************************
   * Palette (Exclusively 6-digit #RRGGBB hex values for createPaletteChannel)
   *************************************** */
  palette: {
    primary: {
      lighter: '#FFF8D6',
      light: '#FCD535',
      main: '#F0B90B',
      dark: '#C99400',
      darker: '#7A5900',
      contrastText: '#1E2329', // WCAG AAA (8.77:1 sobre #F0B90B)
    },
    secondary: {
      lighter: '#EFD6FF',
      light: '#C684FF',
      main: '#8E33FF',
      dark: '#5119B7',
      darker: '#27097A',
      contrastText: '#FFFFFF', // WCAG AA (5.16:1 sobre #8E33FF)
    },
    info: {
      lighter: '#CAFDF5',
      light: '#61F3F3',
      main: '#00B8D9',
      dark: '#006C9C',
      darker: '#003768',
      contrastText: '#0B0E11', // WCAG AAA (8.16:1 sobre #00B8D9)
    },
    success: {
      lighter: '#D3FCD2',
      light: '#58E5A4',
      main: '#0ECB81',
      dark: '#089961',
      darker: '#035E3D',
      contrastText: '#0B0E11', // WCAG AAA (9.10:1 sobre #0ECB81)
    },
    warning: {
      lighter: '#FEF3C7',
      light: '#FBBF24',
      main: '#F59E0B',
      dark: '#92400E',
      darker: '#5C2808',
      contrastText: '#0B0E11', // WCAG AAA (9.01:1 sobre #F59E0B; dark 7.09:1 sobre #FFFFFF)
    },
    error: {
      lighter: '#FFE9D5',
      light: '#FF8F9C',
      main: '#F6465D',
      dark: '#C42542',
      darker: '#7A0D28',
      contrastText: '#0B0E11', // WCAG AA (5.49:1 sobre #F6465D)
    },
    common: {
      black: '#000000',
      white: '#FFFFFF',
    },
    grey: {
      '50': '#FAFAFA',
      '100': '#F5F5F5',
      '200': '#EAECEF',
      '300': '#B7BDC6',
      '400': '#848E9C',
      '500': '#707A8A',
      '600': '#474D57',
      '700': '#2B3139',
      '800': '#1E2329',
      '900': '#0B0E11',
    },
    text: {
      light: {
        primary: '#1E2329', // WCAG AAA (15.78:1 sobre #FFFFFF, 13.41:1 sobre #E9EDF3)
        secondary: '#5E6673', // WCAG AA (5.79:1 sobre #FFFFFF, 4.93:1 sobre #E9EDF3)
        disabled: '#929AA5',
      },
      dark: {
        primary: '#EAECEF', // WCAG AAA (13.46:1 sobre #1E2329, 16.53:1 sobre #0B0E11)
        secondary: '#848E9C', // WCAG AA (4.77:1 sobre #1E2329, 5.90:1 sobre #0B0E11)
        disabled: '#5E6673',
      },
    },
    background: {
      light: {
        paper: '#FFFFFF',
        default: '#E9EDF3',
        subtle: '#F5F7FA',
        neutral: '#EAECEF',
        elevated: '#FFFFFF',
      },
      dark: {
        paper: '#1E2329',
        default: '#0B0E11',
        subtle: '#151A21',
        neutral: '#2B3139',
        elevated: '#2B3139',
      },
    },
  },
  /** **************************************
   * Surfaces (Primary, Secondary, Elevated, Translucent & Glass per Scheme)
   *************************************** */
  surfaces: {
    light: {
      primary: '#FFFFFF',
      secondary: '#F5F7FA',
      elevated: '#FFFFFF',
      translucent: 'rgba(255, 255, 255, 0.72)',
      glass:
        'linear-gradient(160deg, rgba(255, 255, 255, 0.56) 0%, rgba(241, 245, 249, 0.44) 55%, rgba(226, 232, 240, 0.46) 100%)',
      glassHeader:
        'linear-gradient(180deg, rgba(255, 255, 255, 0.48) 0%, rgba(255, 255, 255, 0.08) 100%)',
      glassOverlay: 'rgba(255, 255, 255, 0.58)',
    },
    dark: {
      primary: '#1E2329',
      secondary: '#151A21',
      elevated: '#2B3139',
      translucent: 'rgba(30, 35, 41, 0.78)',
      glass:
        'linear-gradient(160deg, rgba(30, 35, 41, 0.72) 0%, rgba(18, 22, 28, 0.64) 55%, rgba(11, 14, 17, 0.76) 100%)',
      glassHeader:
        'linear-gradient(180deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.03) 100%)',
      glassOverlay: 'rgba(30, 35, 41, 0.65)',
    },
  },
  /** **************************************
   * Semantic Borders & Opacities
   *************************************** */
  borders: {
    light: {
      subtle: 'rgba(30, 35, 41, 0.08)',
      institutional: 'rgba(240, 185, 11, 0.34)',
      institutionalStrong: 'rgba(240, 185, 11, 0.64)',
      focus: 'rgba(240, 185, 11, 0.80)',
      lightHighlight: 'rgba(255, 255, 255, 0.95)',
    },
    dark: {
      subtle: 'rgba(234, 236, 239, 0.10)',
      institutional: 'rgba(240, 185, 11, 0.34)',
      institutionalStrong: 'rgba(252, 213, 53, 0.68)',
      focus: 'rgba(252, 213, 53, 0.85)',
      lightHighlight: 'rgba(255, 255, 255, 0.16)',
    },
    opacity: {
      subtle: 0.12,
      institutional: 0.34,
      institutionalStrong: 0.64,
      focus: 0.8,
    },
  },
  /** **************************************
   * Institutional Gradients (Light/Dark & Shared)
   *************************************** */
  gradients: {
    primary: 'linear-gradient(180deg, #FFE066 0%, #FCD535 46%, #E8AF06 100%)',
    primaryHover: 'linear-gradient(180deg, #FFE98A 0%, #FDE047 48%, #F0B90B 100%)',
    carbonHeaderLight:
      'linear-gradient(180deg, rgba(255, 255, 255, 0.48) 0%, rgba(255, 255, 255, 0.08) 100%)',
    carbonHeaderDark:
      'linear-gradient(180deg, rgba(255, 255, 255, 0.045) 0%, rgba(255, 255, 255, 0.008) 100%)',
    carbonCapsule: 'linear-gradient(145deg, #161A22 0%, #262C36 100%)',
    goldAccentLine:
      'linear-gradient(90deg, transparent 0%, rgba(252, 213, 53, 0.25) 18%, rgba(252, 213, 53, 0.95) 50%, rgba(252, 213, 53, 0.25) 82%, transparent 100%)',
    light: {
      primary: 'linear-gradient(180deg, #FFE066 0%, #FCD535 46%, #E8AF06 100%)',
      primaryHover: 'linear-gradient(180deg, #FFE98A 0%, #FDE047 48%, #F0B90B 100%)',
      surfaceHeader:
        'linear-gradient(180deg, rgba(255, 255, 255, 0.48) 0%, rgba(255, 255, 255, 0.08) 100%)',
      carbonCapsule: 'linear-gradient(145deg, #161A22 0%, #262C36 100%)',
      goldAccentLine:
        'linear-gradient(90deg, transparent 0%, rgba(252, 213, 53, 0.25) 18%, rgba(252, 213, 53, 0.95) 50%, rgba(252, 213, 53, 0.25) 82%, transparent 100%)',
    },
    dark: {
      primary: 'linear-gradient(180deg, #FFE066 0%, #FCD535 46%, #E8AF06 100%)',
      primaryHover: 'linear-gradient(180deg, #FFE98A 0%, #FDE047 48%, #F0B90B 100%)',
      surfaceHeader:
        'linear-gradient(180deg, rgba(255, 255, 255, 0.045) 0%, rgba(255, 255, 255, 0.008) 100%)',
      carbonCapsule: 'linear-gradient(145deg, #161A22 0%, #262C36 100%)',
      goldAccentLine:
        'linear-gradient(90deg, transparent 0%, rgba(252, 213, 53, 0.25) 18%, rgba(252, 213, 53, 0.95) 50%, rgba(252, 213, 53, 0.25) 82%, transparent 100%)',
    },
  },
  /** **************************************
   * Gemological Palette V1 — Brazilian Gemstones & 24k Gold (SSOT)
   *************************************** */
  gemstones: {
    ouro: {
      lighter: '#FFF8D6',
      light: '#FCD535',
      main: '#F0B90B',
      dark: '#C99400',
      darker: '#7A5900',
    },
    paraiba: {
      lighter: '#CCFFFA',
      light: '#48F5E8',
      main: '#00D4C6',
      dark: '#008482',
      darker: '#004A4E',
    },
    skyblue: {
      lighter: '#E0F6FF',
      light: '#7AD4FF',
      main: '#2EA8EE',
      dark: '#0E6CAC',
      darker: '#083E6C',
    },
    indicolita: {
      lighter: '#CCE0FF',
      light: '#609AFF',
      main: '#205EDA',
      dark: '#103898',
      darker: '#081C58',
    },
    ametista: {
      lighter: '#EFD6FF',
      light: '#C684FF',
      main: '#8E33FF',
      dark: '#5E22BA',
      darker: '#341070',
    },
  },
  /** **************************************
   * Liquid Glass Visual Infrastructure V1 (Adaptive Crystal + 24k Gold + 3px Double Rim)
   *************************************** */
  liquidGlass: {
    blur: 'blur(0.6px) saturate(145%) contrast(104%)',
    defaults: {
      borderRadius: 20,
      borderWidth: 1.5,
      rimGap: 3,
    },
    light: {
      background:
        'linear-gradient(180deg, rgba(var(--palette-common-whiteChannel) / 0.62) 0%, rgba(var(--palette-common-whiteChannel) / 0.34) 52%, rgba(var(--palette-common-whiteChannel) / 0.54) 100%)',
      boxShadow: [
        'inset 0 1.75px 2px rgba(var(--palette-common-blackChannel) / 0.1)',
        'inset 0 -2.25px 2.25px rgba(var(--palette-common-whiteChannel) / 0.92)',
        'inset 0 0 2.25px 3px rgba(var(--palette-common-whiteChannel) / 0.44)',
        'inset 0 1.5px 1px rgba(var(--palette-common-whiteChannel) / 0.98)',
        '0 5px 5px -2px rgba(var(--palette-common-blackChannel) / 0.16)',
        '0 12px 20px -5px rgba(var(--palette-common-blackChannel) / 0.1)',
      ].join(', '),
      rimBackground: [
        'conic-gradient(from -65deg at 50% 50%, rgba(var(--palette-grey-900Channel) / 0.38) 0%, rgba(var(--palette-grey-900Channel) / 0.13) 14% 36%, rgba(var(--palette-grey-900Channel) / 0.38) 50%, rgba(var(--palette-grey-900Channel) / 0.13) 64% 86%, rgba(var(--palette-grey-900Channel) / 0.38) 100%)',
        'linear-gradient(180deg, rgba(var(--palette-common-whiteChannel) / 0.98), rgba(var(--palette-grey-200Channel) / 0.86))',
      ].join(', '),
      rimBoxShadow: 'inset 0 0 0 0.75px rgba(var(--palette-common-whiteChannel) / 0.96)',
      innerRimBackground:
        'linear-gradient(155deg, rgba(var(--palette-common-whiteChannel) / 0.96) 0%, rgba(var(--palette-common-whiteChannel) / 0.16) 36%, rgba(var(--palette-grey-900Channel) / 0.22) 68%, rgba(var(--palette-common-whiteChannel) / 0.88) 100%)',
      goldBackground:
        'linear-gradient(180deg, rgba(var(--palette-primary-mainChannel) / 0.12) 0%, rgba(var(--palette-common-whiteChannel) / 0.28) 52%, rgba(var(--palette-primary-mainChannel) / 0.09) 100%)',
      goldBoxShadow: [
        'inset 0 1.75px 2px rgba(var(--palette-common-blackChannel) / 0.09)',
        'inset 0 -2.25px 2.25px rgba(var(--palette-primary-lighterChannel) / 0.78)',
        'inset 0 0 2.25px 3px rgba(var(--palette-primary-lightChannel) / 0.18)',
        'inset 0 1.5px 1px rgba(var(--palette-primary-lighterChannel) / 0.94)',
        '0 4.5px 3.5px -2px rgba(var(--palette-common-blackChannel) / 0.2)',
        '0 10px 18px -6px rgba(var(--palette-primary-darkChannel) / 0.22)',
      ].join(', '),
      goldRimBackground: [
        'conic-gradient(from -65deg at 50% 50%, rgba(var(--palette-primary-darkChannel) / 0.72) 0%, rgba(var(--palette-primary-mainChannel) / 0.2) 14% 36%, rgba(var(--palette-primary-darkChannel) / 0.72) 50%, rgba(var(--palette-primary-mainChannel) / 0.2) 64% 86%, rgba(var(--palette-primary-darkChannel) / 0.72) 100%)',
        'linear-gradient(180deg, rgba(var(--palette-primary-lighterChannel) / 0.96), rgba(var(--palette-primary-lightChannel) / 0.52))',
      ].join(', '),
      goldRimBoxShadow: 'inset 0 0 0 0.75px rgba(var(--palette-primary-lighterChannel) / 0.88)',
      goldInnerRimBackground:
        'linear-gradient(155deg, rgba(var(--palette-primary-lightChannel) / 0.82) 0%, rgba(var(--palette-primary-mainChannel) / 0.16) 38%, rgba(var(--palette-primary-darkerChannel) / 0.2) 68%, rgba(var(--palette-primary-lightChannel) / 0.68) 100%)',
      fallbackBackground: 'rgba(var(--palette-background-paperChannel) / 0.94)',
    },
    dark: {
      background:
        'linear-gradient(180deg, rgba(var(--palette-grey-900Channel) / 0.64) 0%, rgba(var(--palette-common-blackChannel) / 0.74) 52%, rgba(var(--palette-grey-900Channel) / 0.66) 100%)',
      boxShadow: [
        'inset 0 1.75px 2.5px rgba(var(--palette-common-blackChannel) / 0.58)',
        'inset 0 -2.25px 2.25px rgba(var(--palette-common-whiteChannel) / 0.2)',
        'inset 0 0 2.5px 3px rgba(var(--palette-common-blackChannel) / 0.34)',
        'inset 0 1.5px 1px rgba(var(--palette-common-whiteChannel) / 0.34)',
        '0 5px 5px -2px rgba(var(--palette-common-blackChannel) / 0.56)',
        '0 12px 20px -5px rgba(var(--palette-common-blackChannel) / 0.44)',
      ].join(', '),
      rimBackground: [
        'conic-gradient(from -65deg at 50% 50%, rgba(var(--palette-common-whiteChannel) / 0.56) 0%, rgba(var(--palette-grey-400Channel) / 0.12) 14% 36%, rgba(var(--palette-common-whiteChannel) / 0.56) 50%, rgba(var(--palette-grey-400Channel) / 0.12) 64% 86%, rgba(var(--palette-common-whiteChannel) / 0.56) 100%)',
        'linear-gradient(180deg, rgba(var(--palette-grey-300Channel) / 0.38), rgba(var(--palette-grey-700Channel) / 0.44))',
      ].join(', '),
      rimBoxShadow: 'inset 0 0 0 0.75px rgba(var(--palette-common-whiteChannel) / 0.26)',
      innerRimBackground:
        'linear-gradient(155deg, rgba(var(--palette-common-whiteChannel) / 0.42) 0%, rgba(var(--palette-common-whiteChannel) / 0.05) 36%, rgba(var(--palette-common-blackChannel) / 0.64) 68%, rgba(var(--palette-common-whiteChannel) / 0.28) 100%)',
      goldBackground:
        'linear-gradient(180deg, rgba(var(--palette-primary-mainChannel) / 0.13) 0%, rgba(var(--palette-grey-900Channel) / 0.42) 52%, rgba(var(--palette-primary-mainChannel) / 0.08) 100%)',
      goldBoxShadow: [
        'inset 0 1.75px 2px rgba(var(--palette-common-blackChannel) / 0.48)',
        'inset 0 -2.25px 2.25px rgba(var(--palette-primary-lightChannel) / 0.22)',
        'inset 0 0 2.25px 3px rgba(var(--palette-primary-mainChannel) / 0.09)',
        'inset 0 1.5px 1px rgba(var(--palette-primary-lightChannel) / 0.52)',
        '0 4.5px 3.5px -2px rgba(var(--palette-common-blackChannel) / 0.6)',
        '0 12px 22px -8px rgba(var(--palette-primary-mainChannel) / 0.24)',
      ].join(', '),
      goldRimBackground: [
        'conic-gradient(from -65deg at 50% 50%, rgba(var(--palette-primary-lightChannel) / 0.8) 0%, rgba(var(--palette-primary-mainChannel) / 0.15) 14% 36%, rgba(var(--palette-primary-lightChannel) / 0.8) 50%, rgba(var(--palette-primary-mainChannel) / 0.15) 64% 86%, rgba(var(--palette-primary-lightChannel) / 0.8) 100%)',
        'linear-gradient(180deg, rgba(var(--palette-primary-lightChannel) / 0.38), rgba(var(--palette-primary-mainChannel) / 0.14))',
      ].join(', '),
      goldRimBoxShadow: 'inset 0 0 0 0.75px rgba(var(--palette-primary-lightChannel) / 0.42)',
      goldInnerRimBackground:
        'linear-gradient(155deg, rgba(var(--palette-primary-lightChannel) / 0.58) 0%, rgba(var(--palette-primary-mainChannel) / 0.1) 38%, rgba(var(--palette-common-blackChannel) / 0.44) 68%, rgba(var(--palette-primary-lightChannel) / 0.38) 100%)',
      fallbackBackground: 'rgba(var(--palette-background-paperChannel) / 0.92)',
    },
  },
  /** **************************************
   * Carbon Fiber Textures — Gold Carbon Glass (SSOT)
   * Apenas parâmetros e REFERÊNCIAS à paleta acima (zero cores literais).
   * Consumido por `bgCarbon` / `getCarbonTextureSx` em `core/mixins/background.ts`.
   *************************************** */
  carbonTexture: {
    defaultVariant: 'twill-2x2',
    weaveSize: 8,
    gloss: 0.18,
    light: {
      deep: { group: 'grey', key: '900' },
      base: { group: 'grey', key: '800' },
      fiberA: { group: 'grey', key: '600' },
      fiberB: { group: 'grey', key: '800' },
      mid: { group: 'grey', key: '700' },
      highlight: { group: 'common', key: 'white' },
      gold: { group: 'primary', key: 'main' },
      goldLight: { group: 'primary', key: 'light' },
      goldDark: { group: 'primary', key: 'dark' },
    },
    dark: {
      deep: { group: 'common', key: 'black' },
      base: { group: 'grey', key: '900' },
      fiberA: { group: 'grey', key: '700' },
      fiberB: { group: 'grey', key: '900' },
      mid: { group: 'grey', key: '800' },
      highlight: { group: 'common', key: 'white' },
      gold: { group: 'primary', key: 'main' },
      goldLight: { group: 'primary', key: 'light' },
      goldDark: { group: 'primary', key: 'dark' },
    },
  },
};
