import type { Theme, Components } from '@mui/material/styles';

/**
 * Agregador de overrides de componentes do MUI.
 * Sistema Visual: Binance Institutional Gold & Carbon (#FCD535 / #F0B90B / #1E2329 / #EAECEF).
 */
export const components: Components<Theme> = {
  MuiCard: {
    styleOverrides: {
      root: ({ theme }) => ({
        position: 'relative',
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: '#FFFFFF',
        backgroundImage: 'none',
        border: '1px solid #EAECEF',
        boxShadow:
          '0 1px 2px rgba(30, 35, 41, 0.03), 0 8px 20px -10px rgba(30, 35, 41, 0.075)',
        transition: theme.transitions.create(['transform', 'box-shadow', 'border-color'], {
          duration: 220,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }),
        '&::before': {
          content: '""',
          position: 'absolute',
          top: 0,
          left: 18,
          right: 18,
          height: '1.5px',
          background:
            'linear-gradient(90deg, transparent 0%, rgba(240, 185, 11, 0.55) 50%, transparent 100%)',
          pointerEvents: 'none',
          zIndex: 1,
          opacity: 0.45,
          transition: 'opacity 220ms ease',
        },
        '&:hover': {
          transform: 'translateY(-2px)',
          borderColor: 'rgba(240, 185, 11, 0.45)',
          boxShadow:
            '0 2px 4px rgba(30, 35, 41, 0.04), 0 14px 30px -12px rgba(30, 35, 41, 0.11), 0 4px 16px -6px rgba(240, 185, 11, 0.14)',
          '&::before': {
            opacity: 1,
          },
        },
        ...theme.applyStyles('dark', {
          backgroundColor: '#1E2329',
          backgroundImage: 'linear-gradient(180deg, #1E2329 0%, #181A20 100%)',
          border: '1px solid #2B3139',
          boxShadow:
            '0 2px 4px rgba(0, 0, 0, 0.35), 0 14px 32px -12px rgba(0, 0, 0, 0.62)',
          '&::before': {
            background:
              'linear-gradient(90deg, transparent 0%, rgba(252, 213, 53, 0.52) 50%, transparent 100%)',
          },
          '&:hover': {
            borderColor: 'rgba(240, 185, 11, 0.45)',
            boxShadow:
              '0 4px 8px rgba(0, 0, 0, 0.4), 0 20px 40px -14px rgba(0, 0, 0, 0.72), 0 6px 20px -8px rgba(240, 185, 11, 0.18)',
          },
        }),
      }),
    },
  },
};
