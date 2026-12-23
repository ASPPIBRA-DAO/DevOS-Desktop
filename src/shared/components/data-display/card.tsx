import type { BoxProps } from '@mui/material/Box';
import type {
  ThemeLiquidGlassRelief,
  ThemeLiquidGlassVariant,
} from 'src/theme/native';

import React from 'react';

import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

export interface CardProps extends BoxProps {
  variant?: 'glass' | 'solid' | 'interactive';
  glassVariant?: ThemeLiquidGlassVariant;
  relief?: ThemeLiquidGlassRelief;
  polished?: boolean;
  borderRadius?: number | string;
  glowing?: boolean;
}

export function Card({
  children,
  variant = 'glass',
  glassVariant = 'crystal',
  relief = 'elevated',
  polished = true,
  borderRadius = 20,
  glowing = false,
  className,
  style,
  sx,
  ...rest
}: CardProps) {
  const theme = useTheme();
  const isGlass = variant === 'glass' || variant === 'interactive';
  const isInteractive = variant === 'interactive';

  const resolvedClassName = isGlass
    ? getNativeLiquidGlassClassName({
        variant: glassVariant,
        relief,
        polished,
        className,
      })
    : className;

  const resolvedStyle = isGlass
    ? {
        ...getNativeLiquidGlassStyle({
          variant: glassVariant,
          relief,
          polished,
          borderRadius,
        }),
        ...style,
      }
    : style;

  return (
    <Box
      className={resolvedClassName}
      style={resolvedStyle}
      sx={[
        !isGlass && {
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
