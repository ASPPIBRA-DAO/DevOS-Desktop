import './edger-lights.css';

import type { EdgerCardProps } from './types';

import { Icon } from '@iconify/react';

import { EdgerButton } from './edger-button';
import { EdgerSquircleBadge } from './edger-badge';
import { registerIcons } from '../iconify/register-icons';

// ----------------------------------------------------------------------
// EDGER Lights Card: "Soft Colors. Sharp Edges." (100% Nativo · Zero MUI)
// ----------------------------------------------------------------------

export function EdgerCard({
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
}: EdgerCardProps) {
  registerIcons();

  const hasPrimaryAction = Boolean(actionText && (onAction || actionHref));
  const hasSecondaryAction = Boolean(secondaryActionText && (onSecondaryAction || secondaryActionHref));

  const classes = [
    'devos-edger',
    `devos-edger--${variant}`,
    'devos-edger-card',
    elevation3D ? 'devos-edger-card--3d' : '',
    elevation3D ? `devos-edger-card--edge-${edgeStyle}` : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article
      data-edger-variant={variant}
      data-edger-edge={edgeStyle}
      className={classes}
      style={style}
    >
      <div className="devos-edger-card__body">
        {icon && <EdgerSquircleBadge icon={icon} variant={variant} size={48} />}

        <div className="devos-edger-card__content">
          <div className="devos-edger-card__header">
            <div className="devos-edger-card__title-group">
              <h4 className="devos-edger-card__title">{title}</h4>
              {unread && <span className="devos-edger-dot" aria-label="Não lida" />}
            </div>

            {(timestamp || onClose) && (
              <div className="devos-edger-card__meta">
                {timestamp && <span className="devos-edger-inline__timestamp">{timestamp}</span>}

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

          <p className="devos-edger-card__description">{description}</p>

          {(hasPrimaryAction || hasSecondaryAction) && (
            <div className="devos-edger-card__actions">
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
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
