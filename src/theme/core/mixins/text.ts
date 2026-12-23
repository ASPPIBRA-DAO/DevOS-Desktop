import type { CSSObject } from '@mui/material/styles';

const DEFAULT_TEXT_GRADIENT = '90deg, var(--palette-primary-light), var(--palette-primary-main)';

export function textGradient(color?: string): CSSObject {
  const resolvedGradient = color && color.trim().length > 0 ? color : DEFAULT_TEXT_GRADIENT;

  return {
    background: `linear-gradient(${resolvedGradient})`,
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    color: 'transparent',
  };
}

export type MaxLineProps = {
  line: number;
};

export function maxLine({ line }: MaxLineProps): CSSObject {
  return {
    overflow: 'hidden',
    display: '-webkit-box',
    WebkitLineClamp: line,
    WebkitBoxOrient: 'vertical',
  };
}
