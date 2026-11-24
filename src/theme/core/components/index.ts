import type { Theme, Components } from '@mui/material/styles';

import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';

/**
 * Agregador de overrides de componentes do MUI.
 * Sistema Visual Oficial: Vidro Refrativo Neutro / Cristal (Liquid Glass Estático).
 * Fonte única de verdade: `src/shared/components/liquid-glass/liquid-glass.ts`.
 *
 * Blindagens aplicadas:
 * - `variant="elevation"` (padrão): herda diretamente `getLiquidGlassSx()`.
 * - `variant="outlined"` (grades densas / planilhas / subcards): Cristal Leve sem blur e sem `::after`.
 * - `@media print`: Reset integral para impressão A4/PDF limpa sem rasterização de vidro.
 */
export const components: Components<Theme> = {
  MuiCard: {
    styleOverrides: {
      root: ({ theme }) => ({
        ...getLiquidGlassSx({ isDark: false, borderRadius: 20, borderWidth: 1.5, enableBlur: true }),
        overflow: 'hidden',
        backgroundColor: 'transparent',
        ...theme.applyStyles('dark', {
          ...getLiquidGlassSx({ isDark: true, borderRadius: 20, borderWidth: 1.5, enableBlur: true }),
          backgroundColor: 'transparent',
        }),
        '&.MuiPaper-outlined': {
          backgroundColor: 'rgba(255, 255, 255, 0.72)',
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: '1px solid rgba(148, 163, 184, 0.28)',
          boxShadow:
            '0 4px 14px -6px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
          '&::after': {
            display: 'none',
          },
          ...theme.applyStyles('dark', {
            backgroundColor: 'rgba(24, 26, 32, 0.86)',
            backgroundImage: 'none',
            border: '1px solid rgba(255, 255, 255, 0.12)',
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
      contained: {
        '&.MuiButton-containedPrimary': {
          background: 'linear-gradient(180deg, #FFE066 0%, #FCD535 46%, #E8AF06 100%)',
          color: '#1E2329',
          fontWeight: 800,
          border: '1px solid rgba(180, 134, 11, 0.45)',
          boxShadow:
            '0 6px 16px -6px rgba(240, 185, 11, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.72), inset 0 -1px 0 rgba(161, 98, 7, 0.22)',
          '&:hover': {
            background: 'linear-gradient(180deg, #FFE98A 0%, #FDE047 48%, #F0B90B 100%)',
            boxShadow:
              '0 10px 22px -6px rgba(240, 185, 11, 0.62), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
          },
          '&.Mui-disabled': {
            background: 'rgba(148, 163, 184, 0.24)',
            borderColor: 'transparent',
            boxShadow: 'none',
            color: 'rgba(30, 35, 41, 0.42)',
          },
        },
      },
    },
  },
};
