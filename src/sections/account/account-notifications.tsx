import React from 'react';
import { useForm, Controller } from 'react-hook-form';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

// ----------------------------------------------------------------------

const NOTIFICATIONS = [
  {
    subheader: 'Canais de Notificação',
    icon: 'solar:bell-bing-bold-duotone',
    caption: 'Selecione os canais através dos quais deseja receber alertas do sistema.',
    items: [
      {
        id: 'email_notifications',
        label: 'E-mail',
        icon: 'solar:letter-bold-duotone',
        desc: 'Receber relatórios e notificações críticas por e-mail.',
      },
      {
        id: 'sms_notifications',
        label: 'Mensagens SMS',
        icon: 'solar:smartphone-2-bold-duotone',
        desc: 'Alertas de segurança e códigos de autenticação via SMS.',
      },
      {
        id: 'whatsapp_notifications',
        label: 'WhatsApp',
        icon: 'solar:chat-round-dots-bold-duotone',
        desc: 'Avisos da diretoria e comunicados do associado via WhatsApp.',
      },
      {
        id: 'push_notifications',
        label: 'Push no Navegador / Desktop',
        icon: 'solar:monitor-bold-duotone',
        desc: 'Alertas em tempo real enquanto estiver utilizando a plataforma.',
      },
    ],
  },
  {
    subheader: 'Eventos e Atividades',
    icon: 'solar:settings-bold-duotone',
    caption: 'Defina para quais eventos específicos você quer ser avisado.',
    items: [
      {
        id: 'activity_comments',
        label: 'Comentários e Menções',
        icon: 'solar:users-group-rounded-bold-duotone',
        desc: 'Quando alguém comentar em seus posts ou marcar seu usuário.',
      },
      {
        id: 'activity_transactions',
        label: 'Transações Financeiras',
        icon: 'solar:wallet-money-bold-duotone',
        desc: 'Envios, recebimentos e assinaturas de transações bancárias.',
      },
      {
        id: 'security_alerts',
        label: 'Segurança da Conta',
        icon: 'solar:shield-check-bold-duotone',
        desc: 'Tentativas de login em novos dispositivos e trocas de credenciais.',
      },
    ],
  },
];

export function AccountNotifications() {
  const { control, handleSubmit } = useForm({
    defaultValues: {
      email_notifications: true,
      sms_notifications: false,
      whatsapp_notifications: true,
      push_notifications: true,
      activity_comments: true,
      activity_transactions: true,
      security_alerts: true,
    },
  });

  const onSubmit = handleSubmit(() => {
    toast.success('Preferências de notificação salvas com sucesso!');
  });

  return (
    <form onSubmit={onSubmit}>
      <Stack spacing={4} sx={{ width: 1 }}>
        {NOTIFICATIONS.map((section) => (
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
              {section.items.map((item) => (
                <Stack
                  key={item.id}
                  direction="row"
                  sx={{ alignItems: 'center', justifyContent: 'space-between' }}
                >
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                    <Iconify icon={item.icon} width={22} sx={{ color: 'primary.main', flexShrink: 0 }} />
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{item.label}</Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                        {item.desc}
                      </Typography>
                    </Box>
                  </Stack>

                  <Controller
                    name={item.id as any}
                    control={control}
                    render={({ field }) => (
                      <Switch {...field} checked={field.value} color="primary" />
                    )}
                  />
                </Stack>
              ))}
            </Stack>
          </Card>
        ))}

        <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
          <Button
            type="submit"
            variant="contained"
            size="large"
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
