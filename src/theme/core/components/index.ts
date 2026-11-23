import type { Theme, Components } from '@mui/material/styles';

/**
 * Agregador de overrides de componentes do MUI.
 * Sistema Visual Oficial: Vidro Refrativo Neutro / Cristal (Liquid Glass Estático).
 *
 * Blindagens aplicadas:
 * - `variant="elevation"` (padrão): Vidro Refrativo Neutro (`conic-gradient -75deg`, bisel `inset`, `blur(2px)` leve).
 * - `variant="outlined"` (grades densas / planilhas / subcards): Cristal Leve sem blur e sem `::after` (zero borda dupla).
 * - `@media print`: Reset integral para impressão A4/PDF limpa sem rasterização de vidro.
 */
export const components: Components<Theme> = {
  MuiCard: {
    styleOverrides: {
      root: ({ theme }) => ({
        position: 'relative',
        borderRadius: 20,
        overflow: 'hidden',
        border: 'none',
        backgroundColor: 'transparent',
        backgroundImage:
          'linear-gradient(-75deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.42), rgba(255, 255, 255, 0.16))',
        backdropFilter: 'blur(2px)',
        WebkitBackdropFilter: 'blur(2px)',
        boxShadow: [
          'inset 0 2px 2px rgba(0, 0, 0, 0.05)',
          'inset 0 -2px 2px rgba(255, 255, 255, 0.65)',
          '0 6px 14px -4px rgba(0, 0, 0, 0.14)',
          '0 0 2px 3px inset rgba(255, 255, 255, 0.28)',
        ].join(', '),
        // Aro refrativo estático (conic-gradient a -75deg vazado via mask-composite)
        '&::after': {
          content: '""',
          position: 'absolute',
          inset: 0,
          borderRadius: 'inherit',
          padding: '1.5px',
          boxSizing: 'border-box',
          pointerEvents: 'none',
          zIndex: 3,
          background: `conic-gradient(
            from -75deg at 50% 50%,
            rgba(0, 0, 0, 0.42),
            rgba(0, 0, 0, 0) 5% 40%,
            rgba(0, 0, 0, 0.42) 50%,
            rgba(0, 0, 0, 0) 60% 95%,
            rgba(0, 0, 0, 0.42)
          ),
          linear-gradient(180deg, rgba(255, 255, 255, 0.65), rgba(255, 255, 255, 0.55))`,
          WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
          WebkitMaskComposite: 'xor',
          mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
          maskComposite: 'exclude',
          boxShadow: 'inset 0 0 0 0.75px rgba(255, 255, 255, 0.55)',
        },
        ...theme.applyStyles('dark', {
          backgroundColor: 'transparent',
          backgroundImage:
            'linear-gradient(-75deg, rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.04))',
          backdropFilter: 'blur(2px)',
          WebkitBackdropFilter: 'blur(2px)',
          boxShadow: [
            'inset 0 2px 2px rgba(0, 0, 0, 0.35)',
            'inset 0 -2px 2px rgba(255, 255, 255, 0.18)',
            '0 8px 20px -6px rgba(0, 0, 0, 0.55)',
            '0 0 2px 3px inset rgba(255, 255, 255, 0.08)',
          ].join(', '),
          '&::after': {
            background: `conic-gradient(
              from -75deg at 50% 50%,
              rgba(255, 255, 255, 0.38),
              rgba(255, 255, 255, 0.04) 5% 40%,
              rgba(255, 255, 255, 0.38) 50%,
              rgba(255, 255, 255, 0.04) 60% 95%,
              rgba(255, 255, 255, 0.38)
            ),
            linear-gradient(180deg, rgba(255, 255, 255, 0.2), rgba(255, 255, 255, 0.12))`,
            boxShadow: 'inset 0 0 0 0.75px rgba(255, 255, 255, 0.22)',
          },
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
