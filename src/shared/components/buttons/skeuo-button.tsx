import './skeuo-button.css';

import type { ElementType } from 'react';
import type { SkeuoButtonProps } from './types';

import React, { forwardRef } from 'react';

import { getNativeCarbonStyle } from 'src/theme/native';

// ----------------------------------------------------------------------
// Spinner SVG Nativo Compartilhado (Zero Dependências Externas)
// ----------------------------------------------------------------------

export function SkeuoSpinner({ className = 'devos-skeuo-btn__spinner' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="2.8"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

// ----------------------------------------------------------------------
// Geometria #1 (Skeuomorphism): SkeuoButton (100% Nativo + Polimórfico)
// ----------------------------------------------------------------------

export const SkeuoButton = forwardRef<HTMLElement, SkeuoButtonProps>(function SkeuoButtonRender(
  {
    component,
    variant = 'solid',
    tone = 'gold',
    size = 'md',
    shape = 'rounded',
    fullWidth = false,
    carbonVariant,
    startIcon,
    endIcon,
    label,
    children,
    loading = false,
    loadingPosition = 'center',
    disabled = false,
    tooltip,
    title,
    type,
    onClick,
    className,
    style,
    ...other
  },
  ref
) {
  const Component: ElementType = component ?? 'button';
  const isButtonTag = Component === 'button';
  const isBlocked = disabled || loading;
  const contentText = children ?? label;

  const carbonStyle = carbonVariant
    ? getNativeCarbonStyle({
        variant: carbonVariant,
        weaveSize: 5,
        gloss: 0.14,
        scheme: 'dark',
      })
    : undefined;

  const rootStyle =
    variant !== 'bezel' && carbonStyle ? { ...carbonStyle, ...style } : style;

  const classes = [
    'devos-skeuo-btn',
    `devos-skeuo-btn--variant-${variant}`,
    `devos-skeuo-btn--tone-${tone}`,
    `devos-skeuo-btn--size-${size}`,
    shape === 'pill' ? 'devos-skeuo-btn--shape-pill' : '',
    fullWidth ? 'devos-skeuo-btn--full' : '',
    loading && loadingPosition === 'center' ? 'devos-skeuo-btn--loading-center' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (isBlocked) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  };

  const innerContent = (
    <>
      <span className="devos-skeuo-btn__content">
        {loading && loadingPosition === 'start' ? (
          <span className="devos-skeuo-btn__icon">
            <SkeuoSpinner />
          </span>
        ) : (
          startIcon && <span className="devos-skeuo-btn__icon">{startIcon}</span>
        )}
        {contentText !== undefined && contentText !== null && (
          <span className="devos-skeuo-btn__label">{contentText}</span>
        )}
        {endIcon && <span className="devos-skeuo-btn__icon">{endIcon}</span>}
      </span>

      {loading && loadingPosition === 'center' && (
        <span className="devos-skeuo-btn__spinner-overlay">
          <SkeuoSpinner />
        </span>
      )}
    </>
  );

  return (
    <Component
      ref={ref}
      type={isButtonTag ? (type ?? 'button') : undefined}
      disabled={isButtonTag ? disabled : undefined}
      aria-disabled={!isButtonTag && disabled ? true : undefined}
      aria-busy={loading || undefined}
      title={tooltip ?? title}
      data-component="skeuo-button"
      data-zone="root"
      data-variant={variant}
      data-tone={tone}
      className={classes}
      style={rootStyle}
      onClick={handleClick}
      {...other}
    >
      {variant === 'bezel' ? (
        <span className="devos-skeuo-btn__cap" data-zone="cap" style={carbonStyle}>
          {innerContent}
        </span>
      ) : (
        innerContent
      )}
    </Component>
  );
});

export default SkeuoButton;
