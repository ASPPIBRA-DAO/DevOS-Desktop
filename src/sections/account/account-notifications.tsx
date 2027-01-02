import type { BrowserPushPermission, NotificationChannelKey } from './use-notification-preferences';
import type {
  NotificationPreferences,
  NotificationPreferenceKey,
} from 'src/platform/tauri/contracts/identity-contracts';

import { zodResolver } from '@hookform/resolvers/zod';
import React, { useMemo, useState, useEffect } from 'react';
import { useForm, useWatch, Controller } from 'react-hook-form';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

import { useAccountFacade } from './use-account';
import {
  getBrowserPushPermission,
  useNotificationPreferences,
  requestBrowserPushPermission,
  NotificationPreferencesSchema,
  getNotificationChannelReadiness,
} from './use-notification-preferences';

// ----------------------------------------------------------------------

const isCockpitEdition = import.meta.env.MODE === 'cockpit';

type NotificationItemConfig = {
  id: NotificationPreferenceKey;
  label: string;
  icon: string;
  desc: string;
  channelKey?: NotificationChannelKey;
};

type NotificationSectionConfig = {
  subheader: string;
  icon: string;
  caption: string;
  items: NotificationItemConfig[];
};

const NOTIFICATION_SECTIONS: NotificationSectionConfig[] = [
  {
    subheader: 'Canais de Notificação',
    icon: 'solar:bell-bing-bold-duotone',
    caption: isCockpitEdition
      ? 'Selecione os canais autorizados para alertas operacionais e institucionais do DevOS Cockpit.'
      : 'Selecione os canais através dos quais deseja receber alertas do seu nó e da conta no DevOS Node.',
    items: [
      {
        id: 'email_notifications',
        channelKey: 'email_notifications',
        label: 'E-mail',
        icon: 'solar:letter-bold-duotone',
        desc: 'Receber relatórios operacionais e notificações críticas por e-mail.',
      },
      {
        id: 'sms_notifications',
        channelKey: 'sms_notifications',
        label: 'Mensagens SMS',
        icon: 'solar:smartphone-2-bold-duotone',
        desc: 'Alertas emergenciais opcionais via SMS (a autenticação 2FA utiliza exclusivamente TOTP local).',
      },
      {
        id: 'whatsapp_notifications',
        channelKey: 'whatsapp_notifications',
        label: 'WhatsApp',
        icon: 'solar:chat-round-dots-bold-duotone',
        desc: isCockpitEdition
          ? 'Avisos da governança institucional e comunicados executivos via WhatsApp.'
          : 'Avisos da diretoria e comunicados do associado via WhatsApp.',
      },
      {
        id: 'push_notifications',
        channelKey: 'push_notifications',
        label: 'Push no Navegador / Desktop',
        icon: 'solar:monitor-bold-duotone',
        desc: isCockpitEdition
          ? 'Alertas nativos em tempo real durante a operação do DevOS Cockpit.'
          : 'Alertas nativos em tempo real enquanto estiver utilizando o DevOS Node.',
      },
    ],
  },
  {
    subheader: 'Eventos e Atividades',
    icon: 'solar:settings-bold-duotone',
    caption: isCockpitEdition
      ? 'Defina quais eventos administrativos, financeiros e de segurança disparam notificações.'
      : 'Defina para quais eventos específicos da conta e do nó você deseja ser avisado.',
    items: [
      {
        id: 'activity_comments',
        label: 'Comentários e Menções',
        icon: 'solar:users-group-rounded-bold-duotone',
        desc: 'Quando alguém comentar em suas publicações ou marcar seu identificador.',
      },
      {
        id: 'activity_transactions',
        label: 'Transações Financeiras',
        icon: 'solar:wallet-money-bold-duotone',
        desc: isCockpitEdition
          ? 'Liquidações, movimentações de tesouraria e assinaturas de carteiras institucionais.'
          : 'Envios, recebimentos e assinaturas de transações na sua carteira.',
      },
      {
        id: 'security_alerts',
        label: 'Segurança da Conta',
        icon: 'solar:shield-check-bold-duotone',
        desc: 'Tentativas de acesso, bloqueios do cofre local e alterações de credenciais.',
      },
    ],
  },
];

function resolveSeverityColor(severity: 'success' | 'warning' | 'error' | 'info'): string {
  switch (severity) {
    case 'success':
      return 'success.main';
    case 'warning':
      return 'warning.main';
    case 'error':
      return 'error.main';
    default:
      return 'info.main';
  }
}

export function AccountNotifications() {
  const {
    user,
    loadStatus,
    isLoading,
    isSaving,
    isVaultLocked,
    error,
    hasLoadedInitially,
    refreshProfile,
  } = useAccountFacade();

  const { preferences, isLoaded, storageWarning, savePreferences, resetToDefaults } =
    useNotificationPreferences();

  const [pushPermission, setPushPermission] = useState<BrowserPushPermission>(() =>
    getBrowserPushPermission()
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const syncPermission = () => {
      setPushPermission(getBrowserPushPermission());
    };

    window.addEventListener('focus', syncPermission);
    return () => {
      window.removeEventListener('focus', syncPermission);
    };
  }, []);

  const {
    control,
    reset,
    handleSubmit,
    formState: { isDirty, isSubmitting },
  } = useForm<NotificationPreferences>({
    resolver: zodResolver(NotificationPreferencesSchema),
    defaultValues: preferences,
  });

  useEffect(() => {
    if (isLoaded && !isDirty) {
      reset(preferences);
    }
  }, [isLoaded, isDirty, preferences, reset]);

  const watchedSecurityAlerts = useWatch({
    control,
    name: 'security_alerts',
  });

  const channelReadiness = useMemo(
    () => getNotificationChannelReadiness(user, pushPermission),
    [user, pushPermission]
  );

  const canSave = loadStatus === 'ready' && !isVaultLocked && !isSaving && isLoaded;

  const handleToggleChange = async (
    id: NotificationPreferenceKey,
    checked: boolean,
    onChange: (nextValue: boolean) => void
  ): Promise<void> => {
    if (id === 'push_notifications' && checked) {
      let currentPerm = getBrowserPushPermission();
      if (currentPerm === 'default') {
        currentPerm = await requestBrowserPushPermission();
      }
      setPushPermission(currentPerm);

      if (currentPerm === 'denied') {
        onChange(false);
        toast.warning(
          'Permissão de notificações Push bloqueada. Libere nas configurações do sistema ou navegador.'
        );
        return;
      }

      if (currentPerm === 'unsupported') {
        onChange(false);
        toast.info('Notificações Push não são suportadas neste ambiente de execução.');
        return;
      }
    }

    onChange(checked);
  };

  const onSubmit = handleSubmit((data) => {
    if (!canSave) {
      toast.error('O cofre não está pronto para salvar alterações no momento.');
      return;
    }

    try {
      const saved = savePreferences(data);
      reset(saved);
      toast.success('Preferências de notificação salvas com sucesso!');
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível salvar as preferências de notificação.';
      toast.error(message);
    }
  });

  const handleResetDefaults = () => {
    if (!canSave) return;
    try {
      const defaults = resetToDefaults();
      reset(defaults);
      toast.info('Preferências restauradas para o padrão de privacidade.');
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível restaurar os padrões de notificação.';
      toast.error(message);
    }
  };

  if (isVaultLocked) {
    return (
      <Alert
        severity="warning"
        sx={{ borderRadius: 2 }}
        action={
          <Button color="inherit" size="small" onClick={() => void refreshProfile()}>
            Verificar Cofre
          </Button>
        }
      >
        O cofre criptográfico está bloqueado. Desbloqueie sua sessão com a chave mestre para
        consultar e alterar preferências de notificação com segurança.
      </Alert>
    );
  }

  if (loadStatus === 'error') {
    return (
      <Alert
        severity="error"
        sx={{ borderRadius: 2 }}
        action={
          <Button color="inherit" size="small" onClick={() => void refreshProfile()}>
            Tentar Novamente
          </Button>
        }
      >
        {error ||
          'Falha ao carregar o estado de identidade do cofre seguro. As alterações de notificação estão temporariamente bloqueadas.'}
      </Alert>
    );
  }

  if (isLoading || !isLoaded || !hasLoadedInitially) {
    return (
      <Stack spacing={4} sx={{ width: 1 }}>
        <Skeleton variant="rounded" height={280} sx={{ borderRadius: 2 }} />
        <Skeleton variant="rounded" height={240} sx={{ borderRadius: 2 }} />
      </Stack>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack spacing={3.5} sx={{ width: 1 }}>
        {storageWarning && (
          <Alert severity="warning" sx={{ borderRadius: 1.5 }}>
            {storageWarning}
          </Alert>
        )}

        {!watchedSecurityAlerts && (
          <Alert severity="warning" sx={{ borderRadius: 1.5 }}>
            Os alertas de <strong>Segurança da Conta</strong> estão desativados. Recomendamos
            mantê-los ativos para ser avisado sobre bloqueios do cofre e alterações de credenciais.
          </Alert>
        )}

        {NOTIFICATION_SECTIONS.map((section) => (
          <Card key={section.subheader} sx={{ p: 4, borderRadius: 2 }}>
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 0.5 }}>
              <Iconify icon={section.icon} width={22} sx={{ color: 'primary.main' }} />
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                {section.subheader}
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
              {section.caption}
            </Typography>

            <Stack spacing={2.5}>
              {section.items.map((item) => {
                const readiness = item.channelKey ? channelReadiness[item.channelKey] : null;

                return (
                  <Stack
                    key={item.id}
                    direction="row"
                    spacing={2}
                    sx={{ alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start', minWidth: 0 }}>
                      <Iconify
                        icon={item.icon}
                        width={22}
                        sx={{ color: 'primary.main', flexShrink: 0, mt: 0.25 }}
                      />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                          {item.label}
                        </Typography>
                        <Typography
                          variant="caption"
                          sx={{ display: 'block', color: 'text.secondary' }}
                        >
                          {item.desc}
                        </Typography>
                        {readiness && (
                          <Typography
                            variant="caption"
                            sx={{
                              display: 'block',
                              mt: 0.35,
                              fontWeight: 600,
                              color: resolveSeverityColor(readiness.severity),
                            }}
                          >
                            {readiness.statusLabel}
                          </Typography>
                        )}
                      </Box>
                    </Stack>

                    <Controller
                      name={item.id}
                      control={control}
                      render={({ field }) => (
                        <Switch
                          name={field.name}
                          checked={Boolean(field.value)}
                          onBlur={field.onBlur}
                          disabled={!canSave || isSubmitting}
                          onChange={(_, checked) => {
                            void handleToggleChange(item.id, checked, field.onChange);
                          }}
                          color="primary"
                          slotProps={{
                            input: {
                              ref: field.ref,
                              'aria-label': item.label,
                            },
                          }}
                        />
                      )}
                    />
                  </Stack>
                );
              })}
            </Stack>
          </Card>
        ))}

        <Stack direction="row" spacing={2} sx={{ justifyContent: 'flex-end' }}>
          <Button
            type="button"
            variant="outlined"
            color="inherit"
            size="large"
            disabled={isSubmitting || !canSave}
            onClick={handleResetDefaults}
            startIcon={<Iconify icon="solar:restart-bold-duotone" />}
            sx={{ fontWeight: 700 }}
          >
            Restaurar Padrões
          </Button>

          <Button
            type="submit"
            variant="contained"
            color="primary"
            size="large"
            disabled={!isDirty || isSubmitting || !canSave}
            startIcon={<Iconify icon="solar:diskette-bold-duotone" />}
            sx={{ px: 4, fontWeight: 800 }}
          >
            Salvar Preferências
          </Button>
        </Stack>
      </Stack>
    </form>
  );
}

export default AccountNotifications;
