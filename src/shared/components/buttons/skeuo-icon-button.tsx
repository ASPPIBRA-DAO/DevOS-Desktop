import './skeuo-icon-button.css';

import type { ElementType } from 'react';
import type { SkeuoIconButtonProps } from './types';

import React, { forwardRef } from 'react';

import { getNativeCarbonStyle } from 'src/theme/native';

import { SkeuoSpinner } from './skeuo-button';

// ----------------------------------------------------------------------
// Geometria #2 (Skeuomorphism): SkeuoIconButton (1:1 Somente Ícone + Polimórfico)
// ----------------------------------------------------------------------

export const SkeuoIconButton = forwardRef<HTMLElement, SkeuoIconButtonProps>(
  function SkeuoIconButtonRender(
    {
      component,
      variant = 'ghost',
      tone = 'neutral',
      size = 'md',
      shape = 'round',
      carbonVariant,
      tooltip,
      tooltipPlacement = 'top',
      badge,
      statusTone,
      active,
      loading = false,
      disabled = false,
      icon,
      children,
      ariaLabel,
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

    const iconNode = icon ?? children;
    const extraChildren = icon ? children : null;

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
      'devos-skeuo-ib',
      `devos-skeuo-ib--variant-${variant}`,
      `devos-skeuo-ib--tone-${tone}`,
      `devos-skeuo-ib--size-${size}`,
      `devos-skeuo-ib--shape-${shape}`,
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

    const formattedBadge =
      typeof badge === 'number' ? (badge > 99 ? '99+' : String(badge)) : badge;
    const showBadge =
      badge === true ||
      (typeof badge === 'number' && badge > 0) ||
      (typeof badge === 'string' && badge.length > 0);

    const coreIcon = (
      <span className="devos-skeuo-ib__icon">
        {loading ? <SkeuoSpinner className="devos-skeuo-ib__spinner" /> : iconNode}
      </span>
    );

    return (
      <Component
        ref={ref}
        type={isButtonTag ? (type ?? 'button') : undefined}
        disabled={isButtonTag ? disabled : undefined}
        aria-disabled={!isButtonTag && disabled ? true : undefined}
        aria-busy={loading || undefined}
        aria-pressed={active !== undefined ? active : undefined}
        aria-label={ariaLabel ?? other['aria-label'] ?? tooltip}
        title={!tooltip ? title : undefined}
        data-component="skeuo-icon-button"
        data-zone="root"
        data-variant={variant}
        data-shape={shape}
        data-tone={tone}
        data-tooltip={tooltip || undefined}
        data-tooltip-placement={tooltip ? tooltipPlacement : undefined}
        className={classes}
        style={rootStyle}
        onClick={handleClick}
        {...other}
      >
        {variant === 'bezel' ? (
          <span className="devos-skeuo-ib__cap" data-zone="cap" style={carbonStyle}>
            {coreIcon}
          </span>
        ) : (
          coreIcon
        )}

        {extraChildren}

        {showBadge && (
          <span
            aria-hidden="true"
            className={[
              'devos-skeuo-ib__badge',
              badge === true ? 'devos-skeuo-ib__badge--dot' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {badge === true ? null : formattedBadge}
          </span>
        )}

        {statusTone && (
          <span
            aria-hidden="true"
            className={`devos-skeuo-ib__status devos-skeuo-ib__status--${statusTone}`}
          />
        )}
      </Component>
    );
  }
);

export default SkeuoIconButton;
