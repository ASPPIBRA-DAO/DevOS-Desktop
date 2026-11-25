import type { BoxProps } from '@mui/material/Box';

import React from 'react';

import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';

import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';

export interface CardProps extends BoxProps {
  variant?: 'glass' | 'solid' | 'interactive';
  glowing?: boolean;
}

export function Card({
  children,
  variant = 'glass',
  glowing = false,
  sx,
  ...rest
}: CardProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const isGlass = variant === 'glass' || variant === 'interactive';
  const isInteractive = variant === 'interactive';

  return (
    <Box
      sx={[
        isGlass
          ? getLiquidGlassSx({ isDark, borderRadius: 20, borderWidth: 1.5, enableBlur: true })
          : {
              position: 'relative',
              borderRadius: 2.5,
              backgroundColor: theme.vars?.surfaces.primary ?? 'background.paper',
              border: `1px solid ${
                glowing
                  ? (theme.vars?.palette.primary.main ?? theme.palette.primary.main)
                  : (theme.vars?.borders.institutional ?? theme.palette.divider)
              }`,
              boxShadow: glowing
                ? (theme.vars?.customShadows.primary ?? theme.shadows[8])
                : (theme.vars?.customShadows.card ?? theme.shadows[2]),
            },
        {
          p: 2.5,
          ...(isInteractive && {
            cursor: 'pointer',
          }),
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
      {...rest}
    >
      {children}
    </Box>
  );
}
