import './edger-lights.css';

import type { EdgerInlineNotificationProps } from './types';

import { Icon } from '@iconify/react';

import { EdgerButton } from './edger-button';
import { registerIcons } from '../iconify/register-icons';

// ----------------------------------------------------------------------
// EDGER Lights: Inline Notification (100% Nativo · Zero MUI · Zero Animações)
// Formato horizontal oficial de barra de notificação tátil com vidro líquido e borda 3D
// ----------------------------------------------------------------------

export function EdgerInlineNotification({
  title,
  description,
  variant = 'rose',
  edgeStyle = 'lateral',
  timestamp,
  icon,
  actionText,
  actionHref,
  actionComponent,
  onAction,
  secondaryActionText,
  secondaryActionHref,
  secondaryActionComponent,
  onSecondaryAction,
  onClose,
  closeLabel = 'Fechar notificação',
  unread = false,
  elevation3D = true,
  className,
  style,
}: EdgerInlineNotificationProps) {
  registerIcons();

  const hasPrimaryAction = Boolean(actionText && (onAction || actionHref));
  const hasSecondaryAction = Boolean(secondaryActionText && (onSecondaryAction || secondaryActionHref));
  const hasActionsArea = Boolean(hasPrimaryAction || hasSecondaryAction || timestamp || onClose);

  const classes = [
    'devos-edger',
    `devos-edger--${variant}`,
    'devos-edger-inline',
    elevation3D ? 'devos-edger-inline--3d' : '',
    elevation3D ? `devos-edger-inline--edge-${edgeStyle}` : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      role={variant === 'rose' ? 'alert' : 'status'}
      data-edger-variant={variant}
      data-edger-edge={edgeStyle}
      className={classes}
      style={style}
    >
      <div className="devos-edger-inline__body">
        <div className="devos-edger-inline__main">
          {icon && (
            <span className="devos-edger-inline__icon" aria-hidden="true">
              {typeof icon === 'string' ? <Icon icon={icon} width={22} height={22} /> : icon}
            </span>
          )}

          <div className="devos-edger-inline__text">
            <div className="devos-edger-inline__title-row">
              <strong className="devos-edger-inline__title">{title}</strong>
              {unread && <span className="devos-edger-dot" aria-label="Não lida" />}
            </div>
            <p className="devos-edger-inline__description">{description}</p>
          </div>
        </div>

        {hasActionsArea && (
          <div className="devos-edger-inline__actions">
            {timestamp && <span className="devos-edger-inline__timestamp">{timestamp}</span>}

            {hasSecondaryAction && (
              <EdgerButton
                variant="slate"
                size="small"
                component={secondaryActionComponent}
                href={secondaryActionHref}
                onClick={onSecondaryAction}
              >
                {secondaryActionText}
              </EdgerButton>
            )}

            {hasPrimaryAction && (
              <EdgerButton
                variant={variant}
                size="small"
                component={actionComponent}
                href={actionHref}
                onClick={onAction}
              >
                {actionText}
              </EdgerButton>
            )}

            {onClose && (
              <button
                type="button"
                className="devos-edger-close"
                onClick={onClose}
                aria-label={closeLabel}
                title={closeLabel}
              >
                <Icon icon="solar:close-circle-bold-duotone" width={18} height={18} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
