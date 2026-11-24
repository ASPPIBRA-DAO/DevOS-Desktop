import type { BoxProps } from '@mui/material/Box';

import React from 'react';

import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';

import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';

import { colors } from 'src/theme';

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
              backgroundColor: colors.background.paper,
              border: `1px solid ${glowing ? colors.primary.main : colors.background.border}`,
              boxShadow: glowing
                ? '0 0 24px -4px rgba(0, 240, 255, 0.25)'
                : '0 4px 20px -2px rgba(0, 0, 0, 0.12)',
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
