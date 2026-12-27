import './edger-lights.css';

import type { EdgerButtonProps } from './types';

import { Icon } from '@iconify/react';

import { registerIcons } from '../iconify/register-icons';

// ----------------------------------------------------------------------
// EDGER Micro Action Button: "Sharp Edges, Tactile Feedback" (100% Nativo)
// Modelo Oficial sincronizado com AppPriorityAlerts · Polimórfico (button / link)
// ----------------------------------------------------------------------

const ICON_SIZE_BY_BUTTON_SIZE = {
  small: 15,
  medium: 18,
  large: 20,
} as const;

export function EdgerButton({
  children,
  variant = 'sky',
  size = 'medium',
  icon,
  iconPosition = 'start',
  component,
  href,
  target,
  rel,
  type = 'button',
  onClick,
  disabled = false,
  fullWidth = false,
  className,
  style,
}: EdgerButtonProps) {
  registerIcons();

  const iconSize = ICON_SIZE_BY_BUTTON_SIZE[size];
  const Component = component ?? (href ? 'a' : 'button');
  const isNativeButton = Component === 'button';

  const classes = [
    'devos-edger',
    `devos-edger--${variant}`,
    'devos-edger-btn',
    `devos-edger-btn--${size}`,
    fullWidth ? 'devos-edger-btn--full-width' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const renderIcon = () => {
    if (!icon) return null;

    return (
      <span className="devos-edger-btn__icon" aria-hidden="true">
        {typeof icon === 'string' ? <Icon icon={icon} width={iconSize} height={iconSize} /> : icon}
      </span>
    );
  };

  return (
    <Component
      className={classes}
      style={style}
      onClick={disabled ? undefined : onClick}
      {...(isNativeButton ? { type, disabled } : { href, target, rel, 'aria-disabled': disabled || undefined })}
    >
      {iconPosition === 'start' && renderIcon()}
      <span>{children}</span>
      {iconPosition === 'end' && renderIcon()}
    </Component>
  );
}
