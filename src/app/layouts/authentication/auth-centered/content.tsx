import type { BoxProps } from '@mui/material/Box';

import { varAlpha, mergeClasses } from 'minimal-shared/utils';

import Box from '@mui/material/Box';

import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';

import { layoutClasses } from '../../core';

// ----------------------------------------------------------------------

export type AuthCenteredContentProps = BoxProps;

export function AuthCenteredContent({
  sx,
  children,
  className,
  ...other
}: AuthCenteredContentProps) {
  // Normaliza os estilos personalizados sem incluir valores ausentes.
  const customSx = Array.isArray(sx)
    ? sx
    : sx == null
      ? []
      : [sx];

  return (
    <Box
      className={mergeClasses([layoutClasses.content, className])}
      sx={[
        {
          ...getLiquidGlassSx({
            borderRadius: 20,
            borderWidth: 1.5,
            enableBlur: false,
          }),
          py: { xs: 3, sm: 4 },
          px: { xs: 2.5, sm: 3.5 },
          my: 'auto',
          width: 1,
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          maxWidth: { xs: '100%', sm: 480, md: 520 },
          position: 'relative',
          color: 'var(--palette-text-primary)',
        },
        (theme) => ({
          backgroundColor: varAlpha(theme.vars.palette.background.paperChannel, 0.9),
          ...theme.applyStyles('dark', {
            backgroundColor: varAlpha(theme.vars.palette.background.paperChannel, 0.82),
          }),
        }),
        ...customSx,
      ]}
      {...other}
    >
      {children}
    </Box>
  );
}
