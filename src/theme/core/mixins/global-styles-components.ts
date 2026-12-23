import type { Theme, CSSObject } from '@mui/material/styles';
import type { PaletteColorKey } from '../palette';

import { themeConfig } from '../../theme-config';
import { nativeVarAlpha } from '../../native/native-theme-utils';

export type SoftStylesProps = {
  color?: PaletteColorKey | string;
  theme?: Theme;
  hover?: boolean;
};

const SEMANTIC_KEYS: PaletteColorKey[] = [
  'primary',
  'secondary',
  'info',
  'success',
  'warning',
  'error',
];

export function softStyles(props?: SoftStylesProps): CSSObject {
  const colorKey = (
    props?.color && SEMANTIC_KEYS.includes(props.color as PaletteColorKey)
      ? props.color
      : 'primary'
  ) as PaletteColorKey;

  const theme = props?.theme;
  const channel =
    theme?.vars?.palette[colorKey]?.mainChannel ?? `var(--palette-${colorKey}-mainChannel)`;
  const darkText =
    theme?.vars?.palette[colorKey]?.darker ?? themeConfig.palette[colorKey].darker;
  const lightText =
    theme?.vars?.palette[colorKey]?.light ?? themeConfig.palette[colorKey].light;

  return {
    backgroundColor: nativeVarAlpha(channel, 0.16),
    color: darkText,
    ...(props?.hover && {
      '&:hover': {
        backgroundColor: nativeVarAlpha(channel, 0.28),
      },
    }),
    ...(theme
      ? theme.applyStyles('dark', {
          color: lightText,
        })
      : {
          '[data-color-scheme="dark"] &': {
            color: lightText,
          },
        }),
  };
}

export function paperStyles(
  theme: Theme,
  options?: { dropdown?: boolean; blur?: boolean }
): CSSObject {
  const { dropdown = true, blur = true } = options ?? {};

  return {
    backgroundImage: 'none',
    backgroundColor:
      theme.vars?.surfaces?.translucent ?? theme.vars?.palette.background.paper,
    border: `1px solid ${theme.vars?.borders?.subtle ?? theme.palette.divider}`,
    ...(blur && {
      backdropFilter: 'var(--liquidGlass-blur)',
      WebkitBackdropFilter: 'var(--liquidGlass-blur)',
    }),
    ...(dropdown && {
      padding: theme.spacing(0.5),
      boxShadow: theme.vars?.customShadows?.dropdown ?? theme.shadows[8],
      borderRadius: Number(theme.shape.borderRadius) * 1.25,
    }),
  };
}

export function filledStyles(
  theme?: Theme,
  options?: { color?: PaletteColorKey }
): CSSObject {
  const colorKey = options?.color ?? 'primary';
  const paletteColor = theme?.vars?.palette[colorKey] ?? themeConfig.palette[colorKey];

  return {
    backgroundColor: paletteColor.main,
    color: paletteColor.contrastText,
    fontWeight: 700,
    '&:hover': {
      backgroundColor: paletteColor.dark,
    },
  };
}

export function menuItemStyles(theme?: Theme): CSSObject {
  const primaryChannel =
    theme?.vars?.palette.primary.mainChannel ?? 'var(--palette-primary-mainChannel)';

  return {
    borderRadius: 8,
    fontWeight: 500,
    ...(theme && {
      ...theme.typography.body2,
      padding: theme.spacing(0.75, 1),
    }),
    '&.Mui-selected': {
      backgroundColor: nativeVarAlpha(primaryChannel, 0.14),
      fontWeight: 700,
      '&:hover': {
        backgroundColor: nativeVarAlpha(primaryChannel, 0.22),
      },
    },
  };
}
