import type { TypographyVariantsOptions } from '@mui/material/styles';
import type { NativeBreakpointKey } from '../native/native-theme-utils';

import { themeConfig } from '../theme-config';
import {
  nativeSetFont,
  nativePxToRem,
  NATIVE_BREAKPOINTS,
  nativeBreakpointUp,
} from '../native/native-theme-utils';

// ----------------------------------------------------------------------

/**
 * TypeScript (type definition and extension)
 * @to {@link file://./../extend-theme-types.d.ts}
 */
export type TypographyVariantsExtend = {
  fontWeightSemiBold: React.CSSProperties['fontWeight'];
  fontWeightExtraBold: React.CSSProperties['fontWeight'];
  fontSecondaryFamily: React.CSSProperties['fontFamily'];
  fontDisplayFamily: React.CSSProperties['fontFamily'];
  fontMonospaceFamily: React.CSSProperties['fontFamily'];
};

type FontSizesInput = Partial<Record<NativeBreakpointKey, number>>;
type FontSizesResult = Record<string, { fontSize: React.CSSProperties['fontSize'] }>;

const ORDERED_BREAKPOINT_KEYS = Object.keys(NATIVE_BREAKPOINTS) as NativeBreakpointKey[];

function responsiveFontSizes(sizes: FontSizesInput): FontSizesResult {
  return ORDERED_BREAKPOINT_KEYS.reduce((styles, breakpoint) => {
    const size = sizes[breakpoint];

    if (size !== undefined && size >= 0) {
      styles[nativeBreakpointUp(breakpoint)] = {
        fontSize: nativePxToRem(size),
      };
    }

    return styles;
  }, {} as FontSizesResult);
}

// ----------------------------------------------------------------------

const { fontFamilies, fontWeights, lineHeights, letterSpacing, responsiveScales } =
  themeConfig.typography;

const primaryFont = nativeSetFont(fontFamilies.primary);
const secondaryFont = nativeSetFont(fontFamilies.secondary);
const displayFont = nativeSetFont(fontFamilies.display);
const monospaceFont = fontFamilies.monospace;

/**
 * Origem única das variáveis CSS tipográficas injetadas nativamente em `:root`.
 */
export const typographyCssVars: Record<string, string> = {
  '--font-primary': primaryFont,
  '--font-secondary': secondaryFont,
  '--font-display': displayFont,
  '--font-monospace': monospaceFont,
  '--font-public-sans': primaryFont,
  '--font-barlow': secondaryFont,
  '--font-orbitron': displayFont,
};

const baseTypography: TypographyVariantsOptions = {
  fontFamily: primaryFont,
  fontSecondaryFamily: secondaryFont,
  fontDisplayFamily: displayFont,
  fontMonospaceFamily: monospaceFont,
  fontWeightLight: fontWeights.light,
  fontWeightRegular: fontWeights.regular,
  fontWeightMedium: fontWeights.medium,
  fontWeightSemiBold: fontWeights.semiBold,
  fontWeightBold: fontWeights.bold,
  fontWeightExtraBold: fontWeights.extraBold,
};

// ----------------------------------------------------------------------

export const typography: TypographyVariantsOptions = {
  ...baseTypography,
  h1: {
    fontFamily: secondaryFont,
    fontWeight: baseTypography.fontWeightExtraBold,
    lineHeight: lineHeights.h1,
    fontSize: nativePxToRem(responsiveScales.h1.basePx),
    ...responsiveFontSizes({
      sm: responsiveScales.h1.sm,
      md: responsiveScales.h1.md,
      lg: responsiveScales.h1.lg,
    }),
  },
  h2: {
    fontFamily: secondaryFont,
    fontWeight: baseTypography.fontWeightExtraBold,
    lineHeight: lineHeights.h2,
    fontSize: nativePxToRem(responsiveScales.h2.basePx),
    ...responsiveFontSizes({
      sm: responsiveScales.h2.sm,
      md: responsiveScales.h2.md,
      lg: responsiveScales.h2.lg,
    }),
  },
  h3: {
    fontFamily: secondaryFont,
    fontWeight: baseTypography.fontWeightBold,
    lineHeight: lineHeights.h3,
    fontSize: nativePxToRem(responsiveScales.h3.basePx),
    ...responsiveFontSizes({
      sm: responsiveScales.h3.sm,
      md: responsiveScales.h3.md,
      lg: responsiveScales.h3.lg,
    }),
  },
  h4: {
    fontWeight: baseTypography.fontWeightBold,
    lineHeight: lineHeights.h4,
    fontSize: nativePxToRem(responsiveScales.h4.basePx),
    ...responsiveFontSizes({ md: responsiveScales.h4.md }),
  },
  h5: {
    fontWeight: baseTypography.fontWeightBold,
    lineHeight: lineHeights.h5,
    fontSize: nativePxToRem(responsiveScales.h5.basePx),
    ...responsiveFontSizes({ sm: responsiveScales.h5.sm }),
  },
  h6: {
    fontWeight: baseTypography.fontWeightSemiBold,
    lineHeight: lineHeights.h6,
    fontSize: nativePxToRem(responsiveScales.h6.basePx),
    ...responsiveFontSizes({ sm: responsiveScales.h6.sm }),
  },
  subtitle1: {
    fontWeight: baseTypography.fontWeightSemiBold,
    lineHeight: lineHeights.subtitle1,
    fontSize: nativePxToRem(responsiveScales.subtitle1.basePx),
  },
  subtitle2: {
    fontWeight: baseTypography.fontWeightSemiBold,
    lineHeight: lineHeights.subtitle2,
    fontSize: nativePxToRem(responsiveScales.subtitle2.basePx),
  },
  body1: {
    lineHeight: lineHeights.body1,
    fontSize: nativePxToRem(responsiveScales.body1.basePx),
  },
  body2: {
    lineHeight: lineHeights.body2,
    fontSize: nativePxToRem(responsiveScales.body2.basePx),
  },
  caption: {
    lineHeight: lineHeights.caption,
    fontSize: nativePxToRem(responsiveScales.caption.basePx),
  },
  overline: {
    fontWeight: baseTypography.fontWeightBold,
    lineHeight: lineHeights.overline,
    fontSize: nativePxToRem(responsiveScales.overline.basePx),
    letterSpacing: letterSpacing.institutional,
    textTransform: 'uppercase',
  },
  button: {
    fontWeight: baseTypography.fontWeightBold,
    lineHeight: lineHeights.button,
    fontSize: nativePxToRem(responsiveScales.button.basePx),
    textTransform: 'unset',
  },
};
