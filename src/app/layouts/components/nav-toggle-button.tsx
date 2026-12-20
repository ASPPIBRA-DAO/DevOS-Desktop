import type { IconButtonProps } from '@mui/material/IconButton';

import { varAlpha } from 'minimal-shared/utils';

import IconButton from '@mui/material/IconButton';

import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

export type NavToggleButtonProps = IconButtonProps & {
  isNavMini: boolean;
};

export function NavToggleButton({ isNavMini, sx, ...other }: NavToggleButtonProps) {
  const toggleLabel = isNavMini ? 'Expandir barra lateral' : 'Recolher barra lateral';

  return (
    <IconButton
      size="small"
      aria-label={toggleLabel}
      title={toggleLabel}
      sx={[
        (theme) => ({
          p: 0,
          width: 26,
          height: 26,
          borderRadius: '50%',
          position: 'absolute',
          color: 'action.active',
          background: `linear-gradient(180deg, ${theme.vars.palette.background.paper} 0%, ${theme.vars.palette.background.subtle} 100%)`,
          transform: 'translate(-50%, -50%)',
          zIndex: 'var(--layout-nav-zIndex)',
          top: 27,
          left: isNavMini ? 'var(--layout-nav-mini-width)' : 'var(--layout-nav-vertical-width)',
          border: `1px solid ${theme.vars.borders.subtle}`,
          boxShadow: `0 4px 12px 0 ${varAlpha(theme.vars.palette.grey['900Channel'], 0.14)}, inset 0 1px 0 ${theme.vars.palette.common.white}`,
          backdropFilter: 'blur(8px)',
          transition: theme.transitions.create(['left', 'transform', 'box-shadow', 'border-color'], {
            easing: 'var(--layout-transition-easing)',
            duration: 'var(--layout-transition-duration)',
          }),
          '&:hover': {
            color: 'primary.main',
            borderColor: 'primary.main',
            transform: 'translate(-50%, -50%) scale(1.1)',
            boxShadow: `0 6px 18px 0 ${varAlpha(theme.vars.palette.primary.mainChannel, 0.32)}, inset 0 1px 0 ${theme.vars.palette.common.white}`,
          },
          '&:focus-visible': {
            outline: `2px solid ${theme.vars.palette.primary.main}`,
            outlineOffset: 2,
          },
          ...theme.applyStyles('dark', {
            background: `linear-gradient(180deg, ${varAlpha(theme.vars.palette.grey['700Channel'], 0.92)} 0%, ${varAlpha(theme.vars.palette.grey['800Channel'], 0.96)} 100%)`,
            border: `1px solid ${theme.vars.borders.subtle}`,
            boxShadow: `0 4px 14px 0 ${varAlpha(theme.vars.palette.common.blackChannel, 0.55)}, inset 0 1px 1px ${theme.vars.borders.lightHighlight}`,
            '&:hover': {
              color: 'primary.light',
              borderColor: 'primary.light',
              boxShadow: `0 6px 18px 0 ${varAlpha(theme.vars.palette.primary.mainChannel, 0.38)}, inset 0 1px 1px ${theme.vars.borders.lightHighlight}`,
            },
          }),
        }),
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...other}
    >
      <Iconify
        width={15}
        icon={isNavMini ? 'eva:arrow-ios-forward-fill' : 'eva:arrow-ios-back-fill'}
        sx={(theme) => ({
          ...(theme.direction === 'rtl' && { transform: 'scaleX(-1)' }),
        })}
      />
    </IconButton>
  );
}
