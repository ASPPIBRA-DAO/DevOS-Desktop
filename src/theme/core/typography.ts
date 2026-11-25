import type { Breakpoint, TypographyVariantsOptions } from '@mui/material/styles';

import { pxToRem, setFont } from 'minimal-shared/utils';

import { createTheme } from '@mui/material/styles';

import { themeConfig } from '../theme-config';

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

type FontSizesInput = Partial<Record<Breakpoint, number>>;
type FontSizesResult = Record<string, { fontSize: React.CSSProperties['fontSize'] }>;

function responsiveFontSizes(sizes: FontSizesInput): FontSizesResult {
  const {
    breakpoints: { keys, up },
  } = createTheme();

  return keys.reduce((styles, breakpoint) => {
    const size = sizes[breakpoint];

    if (size !== undefined && size >= 0) {
      styles[up(breakpoint)] = {
        fontSize: pxToRem(size),
      };
    }

    return styles;
  }, {} as FontSizesResult);
}

// ----------------------------------------------------------------------

const { fontFamilies, fontWeights, lineHeights, responsiveScales } = themeConfig.typography;

const primaryFont = setFont(fontFamilies.primary);
const secondaryFont = setFont(fontFamilies.secondary);
const displayFont = setFont(fontFamilies.display);
const monospaceFont = fontFamilies.monospace;

/**
 * Origem única das variáveis CSS tipográficas injetadas em `:root` via `MuiCssBaseline` (Revisão A04).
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
    fontSize: pxToRem(responsiveScales.h1.basePx),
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
    fontSize: pxToRem(responsiveScales.h2.basePx),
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
    fontSize: pxToRem(responsiveScales.h3.basePx),
    ...responsiveFontSizes({
      sm: responsiveScales.h3.sm,
      md: responsiveScales.h3.md,
      lg: responsiveScales.h3.lg,
    }),
  },
  h4: {
    fontWeight: baseTypography.fontWeightBold,
    lineHeight: lineHeights.h4,
    fontSize: pxToRem(responsiveScales.h4.basePx),
    ...responsiveFontSizes({ md: responsiveScales.h4.md }),
  },
  h5: {
    fontWeight: baseTypography.fontWeightBold,
    lineHeight: lineHeights.h5,
    fontSize: pxToRem(responsiveScales.h5.basePx),
    ...responsiveFontSizes({ sm: responsiveScales.h5.sm }),
  },
  h6: {
    fontWeight: baseTypography.fontWeightSemiBold,
    lineHeight: lineHeights.h6,
    fontSize: pxToRem(responsiveScales.h6.basePx),
    ...responsiveFontSizes({ sm: responsiveScales.h6.sm }),
  },
  subtitle1: {
    fontWeight: baseTypography.fontWeightSemiBold,
    lineHeight: lineHeights.subtitle1,
    fontSize: pxToRem(responsiveScales.subtitle1.basePx),
  },
  subtitle2: {
    fontWeight: baseTypography.fontWeightSemiBold,
    lineHeight: lineHeights.subtitle2,
    fontSize: pxToRem(responsiveScales.subtitle2.basePx),
  },
  body1: {
    lineHeight: lineHeights.body1,
    fontSize: pxToRem(responsiveScales.body1.basePx),
  },
  body2: {
    lineHeight: lineHeights.body2,
    fontSize: pxToRem(responsiveScales.body2.basePx),
  },
  caption: {
    lineHeight: lineHeights.caption,
    fontSize: pxToRem(responsiveScales.caption.basePx),
  },
  overline: {
    fontWeight: baseTypography.fontWeightBold,
    lineHeight: lineHeights.overline,
    fontSize: pxToRem(responsiveScales.overline.basePx),
    textTransform: 'uppercase',
  },
  button: {
    fontWeight: baseTypography.fontWeightBold,
    lineHeight: lineHeights.button,
    fontSize: pxToRem(responsiveScales.button.basePx),
    textTransform: 'unset',
  },
};
