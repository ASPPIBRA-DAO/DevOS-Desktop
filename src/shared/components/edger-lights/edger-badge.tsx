import './edger-lights.css';

import type { CSSProperties } from 'react';
import type { EdgerSquircleBadgeProps } from './types';

import { Icon } from '@iconify/react';

import { registerIcons } from '../iconify/register-icons';

// ----------------------------------------------------------------------
// EDGER Squircle Badge: "Glass-Squircle com Anel Interno de Luz" (100% Nativo)
// ----------------------------------------------------------------------

export function EdgerSquircleBadge({
  icon,
  variant = 'sky',
  size = 46,
  solid = false,
  className,
  style,
}: EdgerSquircleBadgeProps) {
  registerIcons();

  const iconSize = Math.round(size * 0.52);
  const borderRadius = Math.round(size * 0.36);

  const classes = [
    'devos-edger',
    `devos-edger--${variant}`,
    'devos-edger-badge',
    solid ? 'devos-edger-badge--solid' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const mergedStyle: CSSProperties = {
    width: size,
    height: size,
    minWidth: size,
    borderRadius,
    ...style,
  };

  return (
    <span className={classes} style={mergedStyle} aria-hidden="true">
      {typeof icon === 'string' ? <Icon icon={icon} width={iconSize} height={iconSize} /> : icon}
    </span>
  );
}
