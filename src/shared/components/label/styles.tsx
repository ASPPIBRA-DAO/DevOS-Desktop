import type { CSSObject } from '@mui/material/styles';
import type { LabelColor, LabelVariant } from './types';

import { varAlpha } from 'minimal-shared/utils';

import { styled } from '@mui/material/styles';

export const LabelRoot = styled('span', {
  shouldForwardProp: (prop: string) => !['color', 'variant', 'disabled', 'sx'].includes(prop),
})<{ variant?: LabelVariant; color?: LabelColor; disabled?: boolean }>(({
  theme,
  variant = 'soft',
  color = 'default',
  disabled,
}) => {
  const isDefault = color === 'default';
  const varsPalette = theme.vars.palette;

  const getStyles = (): CSSObject => {
    if (variant === 'filled') {
      if (isDefault) {
        return {
          color: varsPalette.common.white,
          backgroundColor: varsPalette.grey[800],
          ...theme.applyStyles('dark', {
            color: varsPalette.grey[900],
            backgroundColor: varsPalette.common.white,
          }),
        };
      }
      const token = varsPalette[color];
      return {
        color: token.contrastText,
        backgroundColor: token.main,
      };
    }

    if (variant === 'outlined') {
      if (isDefault) {
        return {
          color: varsPalette.text.primary,
          border: `1px solid ${varsPalette.grey[500]}`,
        };
      }
      const token = varsPalette[color];
      return {
        color: token.darker,
        border: `1px solid ${token.dark}`,
        ...theme.applyStyles('dark', {
          color: token.light,
          borderColor: token.main,
        }),
      };
    }

    // Default: 'soft' — Contraste WCAG 2.2 AA (>= 4.5:1) em Light Mode (token.darker) e Dark Mode (token.light)
    if (isDefault) {
      return {
        color: varsPalette.text.secondary,
        backgroundColor: varAlpha(varsPalette.grey['500Channel'], 0.16),
      };
    }

    const token = varsPalette[color];
    return {
      color: token.darker,
      backgroundColor: varAlpha(token.mainChannel, 0.16),
      ...theme.applyStyles('dark', {
        color: token.light,
        backgroundColor: varAlpha(token.mainChannel, 0.2),
      }),
    };
  };

  return {
    height: 24,
    minWidth: 24,
    lineHeight: 1,
    cursor: 'default',
    alignItems: 'center',
    whiteSpace: 'nowrap',
    display: 'inline-flex',
    justifyContent: 'center',
    padding: theme.spacing(0, 0.75),
    fontSize: theme.typography.pxToRem(12),
    fontWeight: 700,
    borderRadius: Number(theme.shape.borderRadius) * 0.75,
    transition: 'all 0.2s ease',
    ...(disabled && {
      opacity: 0.48,
      pointerEvents: 'none',
    }),
    ...getStyles(),
  };
});

export const LabelIcon = styled('span')({
  width: 16,
  height: 16,
  flexShrink: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  '& svg, & img': {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
});
