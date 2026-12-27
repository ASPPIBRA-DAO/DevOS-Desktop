import type { PriorityAlert } from '../types/home';
import type { EdgerVariant } from 'src/shared/components/edger-lights';

import { useState } from 'react';

import { RouterLink } from 'src/app/router/components/router-link';

import { EdgerInlineNotification } from 'src/shared/components/edger-lights';

// ----------------------------------------------------------------------

type Props = {
  alerts: PriorityAlert[];
};

const ALERT_VISUAL_CONFIG: Record<
  PriorityAlert['type'],
  { variant: EdgerVariant; icon: string }
> = {
  urgente: {
    variant: 'rose',
    icon: 'solar:danger-bold-duotone',
  },
  importante: {
    variant: 'amber',
    icon: 'solar:danger-triangle-bold-duotone',
  },
};

export function AppPriorityAlerts({ alerts }: Props) {
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});

  const visibleAlerts = alerts.filter((alert) => !dismissedIds[alert.id]);

  const handleClose = (id: string) => {
    setDismissedIds((prev) => ({ ...prev, [id]: true }));
  };

  if (!visibleAlerts.length) return null;

  return (
    <section className="devos-edger-stack" aria-label="Alertas prioritários">
      {visibleAlerts.map((alert) => {
        const config = ALERT_VISUAL_CONFIG[alert.type];

        return (
          <EdgerInlineNotification
            key={alert.id}
            variant={config.variant}
            icon={config.icon}
            title={alert.title}
            description={alert.message}
            actionText={alert.actionText}
            actionHref={alert.actionUrl}
            actionComponent={alert.actionUrl ? RouterLink : undefined}
            onAction={alert.actionHandler}
            onClose={alert.isDismissible ? () => handleClose(alert.id) : undefined}
            closeLabel={`Fechar alerta ${alert.title}`}
          />
        );
      })}
    </section>
  );
}
