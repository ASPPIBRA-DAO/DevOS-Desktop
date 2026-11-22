import type { Theme, Components } from '@mui/material/styles';

/**
 * Agregador de overrides de componentes do MUI.
 * Sistema Visual Oficial: Cristal Líquido Lapidado + Carbono & Ouro Binance.
 *
 * Blindagens aplicadas:
 * - `variant="elevation"` (padrão): Cristal Líquido Lapidado + bisel metálico gradiente (blur 14px otimizado para GPU).
 * - `variant="outlined"` (grades densas / planilhas / subcards): Cristal Leve sem blur pesado e sem `::before` (zero borda dupla).
 * - `@media print`: Reset integral para impressão A4/PDF limpa sem rasterização de vidro.
 */
export const components: Components<Theme> = {
  MuiCard: {
    styleOverrides: {
      root: ({ theme }) => ({
        position: 'relative',
        borderRadius: 16,
        overflow: 'hidden',
        border: 'none',
        backgroundColor: 'transparent',
        backgroundImage: [
          // 1. Lâmina especular diagonal (vidro líquido lapidado)
          'linear-gradient(135deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.18) 28%, transparent 56%)',
          // 2. Refração cáustica champanhe-ouro concentrada na quina superior esquerda
          'radial-gradient(ellipse 56% 42% at 0% 0%, rgba(240, 185, 11, 0.14) 0%, rgba(240, 185, 11, 0.03) 48%, transparent 72%)',
          // 3. Núcleo cristal perolado frio (zero bege/amarelado no centro)
          'linear-gradient(160deg, rgba(255, 255, 255, 0.56) 0%, rgba(241, 245, 249, 0.44) 55%, rgba(226, 232, 240, 0.46) 100%)',
        ].join(', '),
        backdropFilter: 'blur(14px) saturate(165%)',
        WebkitBackdropFilter: 'blur(14px) saturate(165%)',
        // Duplo chanfro óptico de cristal espesso + sombra difusa profunda
        boxShadow:
          '0 14px 34px -10px rgba(15, 23, 42, 0.12), 0 4px 16px -6px rgba(240, 185, 11, 0.14), inset 0 1.5px 1px rgba(255, 255, 255, 0.96), inset 1px 0 0 rgba(255, 255, 255, 0.62), inset 0 -1px 1px rgba(180, 134, 11, 0.12)',
        // Bisel metálico direcional de 1px (Champanhe → Ouro 24k → Platina)
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: 0,
          borderRadius: 'inherit',
          padding: '1px',
          background:
            'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(240, 185, 11, 0.6) 38%, rgba(212, 160, 18, 0.34) 68%, rgba(148, 163, 184, 0.32) 100%)',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
          pointerEvents: 'none',
          zIndex: 3,
        },
        ...theme.applyStyles('dark', {
          backgroundColor: 'transparent',
          backgroundImage: [
            'linear-gradient(135deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0.02) 28%, transparent 56%)',
            'radial-gradient(ellipse 56% 42% at 0% 0%, rgba(240, 185, 11, 0.16) 0%, rgba(240, 185, 11, 0.03) 48%, transparent 72%)',
            'linear-gradient(160deg, rgba(28, 32, 40, 0.84) 0%, rgba(20, 23, 29, 0.86) 55%, rgba(13, 16, 22, 0.92) 100%)',
          ].join(', '),
          backdropFilter: 'blur(14px) saturate(155%)',
          WebkitBackdropFilter: 'blur(14px) saturate(155%)',
          boxShadow:
            '0 18px 38px -10px rgba(0, 0, 0, 0.68), 0 4px 18px -6px rgba(240, 185, 11, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.15), inset 1px 0 0 rgba(255, 255, 255, 0.06), inset 0 -1px 0 rgba(0, 0, 0, 0.35)',
          '&::before': {
            background:
              'linear-gradient(135deg, rgba(252, 213, 53, 0.62) 0%, rgba(240, 185, 11, 0.32) 38%, rgba(255, 255, 255, 0.14) 72%, rgba(255, 255, 255, 0.06) 100%)',
          },
        }),
        '&.MuiPaper-outlined': {
          backgroundColor: 'rgba(255, 255, 255, 0.78)',
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: '1px solid rgba(240, 185, 11, 0.28)',
          boxShadow:
            '0 4px 16px -6px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
          '&::before': {
            display: 'none',
          },
          ...theme.applyStyles('dark', {
            backgroundColor: 'rgba(24, 26, 32, 0.86)',
            backgroundImage: 'none',
            border: '1px solid rgba(240, 185, 11, 0.22)',
            boxShadow:
              '0 6px 20px -8px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
          }),
        },
        '@media print': {
          backgroundImage: 'none !important',
          backgroundColor: '#FFFFFF !important',
          backdropFilter: 'none !important',
          WebkitBackdropFilter: 'none !important',
          boxShadow: 'none !important',
          border: '1px solid #CBD5E1 !important',
          '&::before': {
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
