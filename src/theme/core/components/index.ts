import type { Theme, Components } from '@mui/material/styles';
import type { PaletteColorKey } from '../palette';

import { varAlpha } from 'minimal-shared/utils';

import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';

import { themeConfig } from '../../theme-config';
import { typographyCssVars } from '../typography';
import { buildNativeGemstoneCssVars } from '../../native/native-theme-vars';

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
  // =========================================================================
  // 1. BASE & SUPERFÍCIES (7 Componentes)
  // =========================================================================
  MuiCssBaseline: {
    styleOverrides: {
      ':root': {
        ...typographyCssVars,
        ...buildNativeGemstoneCssVars(),
      },
      '*:focus-visible': {
        outline: '2px solid var(--borders-focus)',
        outlineOffset: '2px',
      },
    },
  },

  MuiPaper: {
    styleOverrides: {
      root: {
        backgroundImage: 'none',
      },
    },
  },

  MuiCard: {
    styleOverrides: {
      root: ({ theme }) => ({
        ...getLiquidGlassSx({
          borderRadius: themeConfig.liquidGlass.defaults.borderRadius,
          borderWidth: themeConfig.liquidGlass.defaults.borderWidth,
          enableBlur: true,
        }),
        overflow: 'hidden',
        backgroundColor: 'transparent',
        '&.MuiPaper-outlined': {
          backgroundColor:
            theme.vars?.surfaces?.translucent ?? themeConfig.surfaces.light.translucent,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: `1px solid ${theme.vars?.borders?.subtle ?? themeConfig.borders.light.subtle}`,
          boxShadow:
            '0 4px 14px -6px rgba(var(--palette-grey-900Channel) / 0.08), inset 0 1px 0 rgba(var(--palette-common-whiteChannel) / 0.9)',
          '&::before, &::after': {
            display: 'none',
          },
          ...theme.applyStyles('dark', {
            backgroundColor: themeConfig.surfaces.dark.translucent,
            backgroundImage: 'none',
            border: `1px solid ${themeConfig.borders.dark.subtle}`,
            boxShadow:
              '0 6px 18px -8px rgba(var(--palette-common-blackChannel) / 0.52), inset 0 1px 0 rgba(var(--palette-common-whiteChannel) / 0.08)',
          }),
        },
        '@media print': {
          background: 'none !important',
          backgroundImage: 'none !important',
          backgroundColor: 'rgb(255 255 255) !important',
          backdropFilter: 'none !important',
          WebkitBackdropFilter: 'none !important',
          boxShadow: 'none !important',
          border: '1px solid rgb(203 213 225) !important',
          '&::before, &::after': {
            display: 'none !important',
          },
        },
      }),
    },
  },

  MuiDialog: {
    styleOverrides: {
      paper: () => ({
        ...getLiquidGlassSx({
          borderRadius: themeConfig.liquidGlass.defaults.borderRadius,
          borderWidth: themeConfig.liquidGlass.defaults.borderWidth,
          enableBlur: true,
        }),
        backgroundImage: 'none',
      }),
    },
  },

  MuiDrawer: {
    styleOverrides: {
      paper: ({ theme }) => ({
        backgroundImage: 'none',
        backgroundColor:
          theme.vars?.palette.background.paper ?? theme.palette.background.paper,
        borderColor: theme.vars?.borders?.subtle ?? theme.palette.divider,
      }),
    },
  },

  MuiPopover: {
    styleOverrides: {
      paper: ({ theme }) => ({
        backgroundImage: 'none',
        backgroundColor:
          theme.vars?.palette.background.paper ?? theme.palette.background.paper,
        border: `1px solid ${theme.vars?.borders?.subtle ?? theme.palette.divider}`,
        boxShadow: theme.vars?.customShadows?.dropdown ?? theme.shadows[8],
        borderRadius: 12,
      }),
    },
  },

  MuiMenu: {
    styleOverrides: {
      paper: ({ theme }) => ({
        backgroundImage: 'none',
        backgroundColor:
          theme.vars?.palette.background.paper ?? theme.palette.background.paper,
        border: `1px solid ${theme.vars?.borders?.subtle ?? theme.palette.divider}`,
        boxShadow: theme.vars?.customShadows?.dropdown ?? theme.shadows[8],
        borderRadius: 12,
      }),
    },
  },

  // =========================================================================
  // 2. CONTROLES & FORMULÁRIOS (10 Componentes)
  // =========================================================================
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
            border: '1px solid rgba(var(--palette-primary-darkChannel) / 0.45)',
            boxShadow:
              '0 6px 16px -6px rgba(var(--palette-primary-mainChannel) / 0.48), inset 0 1px 0 rgba(var(--palette-common-whiteChannel) / 0.72), inset 0 -1px 0 rgba(var(--palette-primary-darkerChannel) / 0.22)',
            '&:hover': {
              background: theme.vars?.gradients?.primaryHover ?? themeConfig.gradients.primaryHover,
              backgroundColor: themeConfig.palette.primary.light,
              boxShadow:
                '0 10px 22px -6px rgba(var(--palette-primary-mainChannel) / 0.62), inset 0 1px 0 rgba(var(--palette-common-whiteChannel) / 0.85)',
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

  MuiIconButton: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: 10,
        transition: theme.transitions.create([
          'background-color',
          'border-color',
          'color',
          'box-shadow',
        ]),
      }),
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
            boxShadow: '0 8px 18px -4px rgba(var(--palette-primary-mainChannel) / 0.48)',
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

  MuiTextField: {
    defaultProps: {
      variant: 'outlined',
    },
  },

  MuiInput: {
    styleOverrides: {
      underline: ({ theme }) => ({
        '&::before': {
          borderBottomColor: theme.vars?.borders?.subtle ?? theme.palette.divider,
        },
        '&::after': {
          borderBottomColor:
            theme.vars?.palette.primary.main ?? theme.palette.primary.main,
        },
      }),
    },
  },

  MuiOutlinedInput: {
    styleOverrides: {
      root: ({ theme }) => ({
        '& .MuiOutlinedInput-notchedOutline': {
          borderColor: theme.vars?.borders?.subtle ?? theme.palette.divider,
        },
        '&:hover .MuiOutlinedInput-notchedOutline': {
          borderColor:
            theme.vars?.borders?.institutional ?? theme.palette.primary.main,
        },
        '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
          borderColor:
            theme.vars?.palette.primary.main ?? theme.palette.primary.main,
          borderWidth: 2,
        },
      }),
    },
  },

  MuiInputLabel: {
    styleOverrides: {
      root: ({ theme }) => ({
        color: theme.vars?.palette.text.secondary ?? theme.palette.text.secondary,
        '&.Mui-focused': {
          color: theme.vars?.palette.primary.dark ?? theme.palette.primary.dark,
          ...theme.applyStyles('dark', {
            color: theme.vars?.palette.primary.light ?? theme.palette.primary.light,
          }),
        },
      }),
    },
  },

  MuiSelect: {
    styleOverrides: {
      icon: ({ theme }) => ({
        color: theme.vars?.palette.text.secondary ?? theme.palette.text.secondary,
      }),
    },
  },

  MuiCheckbox: {
    styleOverrides: {
      root: ({ theme }) => ({
        color: theme.vars?.palette.text.secondary ?? theme.palette.text.secondary,
        '&.Mui-checked, &.MuiCheckbox-indeterminate': {
          color: theme.vars?.palette.primary.main ?? theme.palette.primary.main,
        },
      }),
    },
  },

  MuiSwitch: {
    styleOverrides: {
      switchBase: ({ theme }) => ({
        '&.Mui-checked': {
          color: theme.vars?.palette.primary.main ?? theme.palette.primary.main,
          '& + .MuiSwitch-track': {
            backgroundColor:
              theme.vars?.palette.primary.main ?? theme.palette.primary.main,
            opacity: 0.48,
          },
        },
      }),
      track: ({ theme }) => ({
        backgroundColor: theme.vars?.palette.grey[500] ?? theme.palette.grey[500],
        opacity: 0.32,
      }),
    },
  },

  // =========================================================================
  // 3. NAVEGAÇÃO & FEEDBACK (5 Componentes)
  // =========================================================================
  MuiTabs: {
    styleOverrides: {
      indicator: ({ theme }) => ({
        backgroundColor:
          theme.vars?.palette.primary.main ?? theme.palette.primary.main,
        height: 3,
        borderRadius: '3px 3px 0 0',
      }),
    },
  },

  MuiTab: {
    styleOverrides: {
      root: ({ theme }) => ({
        textTransform: 'none',
        fontWeight: 600,
        color: theme.vars?.palette.text.secondary ?? theme.palette.text.secondary,
        '&.Mui-selected': {
          fontWeight: 700,
          color: theme.vars?.palette.text.primary ?? theme.palette.text.primary,
        },
      }),
    },
  },

  MuiMenuItem: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: 8,
        fontWeight: 500,
        '&.Mui-selected': {
          backgroundColor: theme.vars
            ? varAlpha(theme.vars.palette.primary.mainChannel, 0.14)
            : theme.palette.action.selected,
          fontWeight: 700,
          '&:hover': {
            backgroundColor: theme.vars
              ? varAlpha(theme.vars.palette.primary.mainChannel, 0.22)
              : theme.palette.action.hover,
          },
        },
      }),
    },
  },

  MuiTooltip: {
    styleOverrides: {
      tooltip: ({ theme }) => ({
        backgroundColor: theme.vars?.palette.grey[800] ?? theme.palette.grey[800],
        color: theme.vars?.palette.common.white ?? theme.palette.common.white,
        fontSize: theme.typography.pxToRem(12),
        fontWeight: 600,
        borderRadius: 8,
      }),
      arrow: ({ theme }) => ({
        color: theme.vars?.palette.grey[800] ?? theme.palette.grey[800],
      }),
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
            color: paletteColor.dark,
            ...theme.applyStyles('dark', {
              color: paletteColor.light,
            }),
          },
        };
      },
    },
  },

  // =========================================================================
  // 4. TABELAS & EXIBIÇÃO DE DADOS (9 Componentes)
  // =========================================================================
  MuiTable: {
    styleOverrides: {
      root: {
        borderCollapse: 'separate',
        borderSpacing: 0,
      },
    },
  },

  MuiTableHead: {
    styleOverrides: {
      root: ({ theme }) => ({
        backgroundColor:
          theme.vars?.palette.background.neutral ?? theme.palette.background.neutral,
      }),
    },
  },

  MuiTableRow: {
    styleOverrides: {
      root: ({ theme }) => ({
        '&.Mui-selected': {
          backgroundColor: theme.vars
            ? varAlpha(theme.vars.palette.primary.mainChannel, 0.08)
            : theme.palette.action.selected,
          '&:hover': {
            backgroundColor: theme.vars
              ? varAlpha(theme.vars.palette.primary.mainChannel, 0.14)
              : theme.palette.action.hover,
          },
        },
      }),
    },
  },

  MuiTableCell: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderBottomColor: theme.vars?.borders?.subtle ?? theme.palette.divider,
      }),
      head: ({ theme }) => ({
        fontWeight: 700,
        color: theme.vars?.palette.text.secondary ?? theme.palette.text.secondary,
        backgroundColor:
          theme.vars?.palette.background.neutral ?? theme.palette.background.neutral,
      }),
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
            color: theme.palette[colorKey].dark,
            ...theme.applyStyles('dark', {
              color: theme.palette[colorKey].light,
            }),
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

  MuiAvatar: {
    styleOverrides: {
      root: ({ theme }) => ({
        fontWeight: 700,
        backgroundColor: theme.vars?.palette.grey[800] ?? theme.palette.grey[800],
        color: theme.vars?.palette.primary.light ?? theme.palette.primary.light,
      }),
    },
  },

  MuiSkeleton: {
    styleOverrides: {
      root: ({ theme }) => ({
        backgroundColor: theme.vars
          ? varAlpha(theme.vars.palette.grey['500Channel'], 0.14)
          : theme.palette.action.hover,
        borderRadius: 8,
      }),
    },
  },

  MuiLinearProgress: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: 6,
        overflow: 'hidden',
        backgroundColor: theme.vars
          ? varAlpha(theme.vars.palette.grey['500Channel'], 0.2)
          : theme.palette.action.hover,
      }),
      bar: {
        borderRadius: 6,
      },
    },
  },
};
