import type { Theme, Components } from '@mui/material/styles';
import type { PaletteColorKey } from '../palette';

import { varAlpha } from 'minimal-shared/utils';

import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';

import { themeConfig } from '../../theme-config';
import { typographyCssVars } from '../typography';

// ----------------------------------------------------------------------

const SEMANTIC_COLORS: PaletteColorKey[] = [
  'primary',
  'secondary',
  'info',
  'success',
  'warning',
  'error',
];

function isSemanticColor(color?: string): color is PaletteColorKey {
  return Boolean(color && SEMANTIC_COLORS.includes(color as PaletteColorKey));
}

/**
 * Agregador oficial de overrides de componentes do MUI.
 * Identidade Visual Oficial: Binance Gold & Carbon + Liquid Glass Estático.
 * Fonte única de verdade: `src/theme/theme-config.ts`.
 */
export const components: Components<Theme> = {
  MuiCssBaseline: {
    styleOverrides: {
      ':root': typographyCssVars,
    },
  },

  MuiCard: {
    styleOverrides: {
      root: ({ theme }) => ({
        ...getLiquidGlassSx({
          isDark: false,
          borderRadius: themeConfig.liquidGlass.defaults.borderRadius,
          borderWidth: themeConfig.liquidGlass.defaults.borderWidth,
          enableBlur: true,
        }),
        overflow: 'hidden',
        backgroundColor: 'transparent',
        ...theme.applyStyles('dark', {
          ...getLiquidGlassSx({
            isDark: true,
            borderRadius: themeConfig.liquidGlass.defaults.borderRadius,
            borderWidth: themeConfig.liquidGlass.defaults.borderWidth,
            enableBlur: true,
          }),
          backgroundColor: 'transparent',
        }),
        '&.MuiPaper-outlined': {
          backgroundColor:
            theme.vars?.surfaces?.translucent ?? themeConfig.surfaces.light.translucent,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: `1px solid ${theme.vars?.borders?.subtle ?? themeConfig.borders.light.subtle}`,
          boxShadow:
            '0 4px 14px -6px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
          '&::after': {
            display: 'none',
          },
          ...theme.applyStyles('dark', {
            backgroundColor: themeConfig.surfaces.dark.translucent,
            backgroundImage: 'none',
            border: `1px solid ${themeConfig.borders.dark.subtle}`,
            boxShadow:
              '0 6px 18px -8px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
          }),
        },
        '@media print': {
          background: 'none !important',
          backgroundImage: 'none !important',
          backgroundColor: '#FFFFFF !important',
          backdropFilter: 'none !important',
          WebkitBackdropFilter: 'none !important',
          boxShadow: 'none !important',
          border: '1px solid #CBD5E1 !important',
          '&::after': {
            display: 'none !important',
          },
        },
      }),
    },
  },

  MuiButton: {
    styleOverrides: {
      contained: ({ theme, ownerState }) => {
        const colorKey = isSemanticColor(ownerState.color) ? ownerState.color : undefined;
        const isGoldBullion = colorKey === 'primary' || colorKey === 'warning';

        return {
          ...(colorKey && {
            backgroundColor: theme.palette[colorKey].main,
            color: theme.palette[colorKey].contrastText,
            fontWeight: 700,
            '&:hover': {
              backgroundColor: theme.palette[colorKey].dark,
            },
          }),
          ...(isGoldBullion && {
            background: theme.vars?.gradients?.primary ?? themeConfig.gradients.primary,
            backgroundColor: themeConfig.palette.primary.main,
            color: themeConfig.palette.primary.contrastText,
            fontWeight: 800,
            border: '1px solid rgba(180, 134, 11, 0.45)',
            boxShadow:
              '0 6px 16px -6px rgba(240, 185, 11, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.72), inset 0 -1px 0 rgba(161, 98, 7, 0.22)',
            '&:hover': {
              background: theme.vars?.gradients?.primaryHover ?? themeConfig.gradients.primaryHover,
              backgroundColor: themeConfig.palette.primary.light,
              boxShadow:
                '0 10px 22px -6px rgba(240, 185, 11, 0.62), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
            },
          }),
          '&.Mui-disabled': {
            background: 'none',
            backgroundColor:
              theme.vars?.palette.action.disabledBackground ??
              theme.palette.action.disabledBackground,
            borderColor: 'transparent',
            boxShadow: 'none',
            color: theme.vars?.palette.action.disabled ?? theme.palette.action.disabled,
          },
        };
      },
    },
  },

  MuiChip: {
    styleOverrides: {
      root: ({ theme, ownerState }) => {
        const variant = ownerState.variant ?? 'filled';
        const colorKey = isSemanticColor(ownerState.color) ? ownerState.color : undefined;

        if (!colorKey) {
          return {};
        }

        if (variant === 'outlined') {
          return {
            backgroundColor: 'transparent',
            borderColor: theme.palette[colorKey].main,
            color:
              theme.palette.mode === 'dark'
                ? theme.palette[colorKey].light
                : theme.palette[colorKey].dark,
            '& .MuiChip-icon, & .MuiChip-deleteIcon': {
              color: 'inherit',
            },
          };
        }

        // variant === 'filled'
        return {
          backgroundColor: theme.palette[colorKey].main,
          color: theme.palette[colorKey].contrastText,
          fontWeight: 700,
          '& .MuiChip-icon, & .MuiChip-deleteIcon': {
            color: theme.palette[colorKey].contrastText,
          },
        };
      },
    },
  },

  MuiFab: {
    styleOverrides: {
      root: ({ theme, ownerState }) => {
        const colorKey = isSemanticColor(ownerState.color) ? ownerState.color : undefined;
        const isGoldBullion = colorKey === 'primary' || colorKey === 'warning';

        return {
          ...(colorKey && {
            backgroundColor: theme.palette[colorKey].main,
            color: theme.palette[colorKey].contrastText,
            fontWeight: 700,
            '&:hover': {
              backgroundColor: theme.palette[colorKey].dark,
            },
          }),
          ...(isGoldBullion && {
            background: theme.vars?.gradients?.primary ?? themeConfig.gradients.primary,
            backgroundColor: themeConfig.palette.primary.main,
            color: themeConfig.palette.primary.contrastText,
            boxShadow: '0 8px 18px -4px rgba(240, 185, 11, 0.48)',
            '&:hover': {
              background: theme.vars?.gradients?.primaryHover ?? themeConfig.gradients.primaryHover,
              backgroundColor: themeConfig.palette.primary.light,
            },
          }),
          '&.Mui-disabled': {
            background: 'none',
            backgroundColor:
              theme.vars?.palette.action.disabledBackground ??
              theme.palette.action.disabledBackground,
            boxShadow: 'none',
            color: theme.vars?.palette.action.disabled ?? theme.palette.action.disabled,
          },
        };
      },
    },
  },

  MuiBadge: {
    styleOverrides: {
      badge: ({ theme, ownerState }) => {
        const colorKey = isSemanticColor(ownerState.color) ? ownerState.color : undefined;
        if (!colorKey) {
          return {};
        }

        return {
          backgroundColor: theme.palette[colorKey].main,
          color: theme.palette[colorKey].contrastText,
          fontWeight: 700,
        };
      },
    },
  },

  MuiAlert: {
    styleOverrides: {
      root: ({ theme, ownerState }) => {
        const severity = ownerState.severity ?? 'info';
        const colorKey: PaletteColorKey = isSemanticColor(ownerState.color)
          ? ownerState.color
          : isSemanticColor(severity)
            ? severity
            : 'info';
        const variant = ownerState.variant ?? 'standard';
        const paletteColor = theme.palette[colorKey];

        if (variant === 'filled') {
          return {
            backgroundColor: paletteColor.main,
            color: paletteColor.contrastText,
            fontWeight: 600,
            '& .MuiAlert-icon, & .MuiAlert-action': {
              color: paletteColor.contrastText,
            },
          };
        }

        if (variant === 'outlined') {
          return {
            backgroundColor: 'transparent',
            borderColor: paletteColor.main,
            color: theme.vars?.palette.text.primary ?? theme.palette.text.primary,
            '& .MuiAlert-icon': {
              color: paletteColor.main,
            },
          };
        }

        // variant === 'standard'
        const channel =
          theme.vars?.palette[colorKey]?.mainChannel ??
          (paletteColor as unknown as { mainChannel?: string }).mainChannel;

        return {
          backgroundColor: channel ? varAlpha(channel, 0.14) : paletteColor.lighter,
          color: theme.vars?.palette.text.primary ?? theme.palette.text.primary,
          border: `1px solid ${channel ? varAlpha(channel, 0.28) : paletteColor.light}`,
          '& .MuiAlert-icon': {
            color:
              theme.palette.mode === 'dark' ? paletteColor.light : paletteColor.dark,
          },
        };
      },
    },
  },
};
