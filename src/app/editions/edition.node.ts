import type { EditionConfig } from './types';

import { paths } from '../router/paths';
import { ChatPage } from '../../pages/devos/chat-page';
import { UserWalletPage } from '../../pages/user/wallet';
import { UserProfilePage } from '../../pages/user/profile';
import { NodeDashboardPage } from './node/node-dashboard-page';
import { AccountTwoFAPage } from '../../pages/user/account/2fa';
import { IpfsView, IpfsFileManagerView } from '../../modules/ipfs';
import { AccountGeneralPage } from '../../pages/user/account/general';
import { AccountSocialsPage } from '../../pages/user/account/socials';
import { InfrastructurePage } from '../../pages/devos/infrastructure-page';
import { AccountNotificationsPage } from '../../pages/user/account/notifications';
import { AccountChangePasswordPage } from '../../pages/user/account/change-password';

export const currentEdition: EditionConfig = {
  editionId: 'node',
  name: 'DevOS Node',
  subtitle: 'Operador de Nós & Armazenamento DePIN',
  bundleId: 'br.aspp.devos.node',
  navigation: [
    {
      id: 'overview',
      subheader: 'INÍCIO',
      items: [
        {
          title: 'Visão Geral',
          path: '/',
          icon: 'solar:home-2-linear',
        },
      ],
    },
    {
      id: 'user',
      subheader: 'USUÁRIO',
      items: [
        {
          title: 'Perfil',
          path: paths.dashboard.user.profile,
          icon: 'solar:user-id-linear',
        },
        {
          title: 'Carteira',
          path: paths.dashboard.user.wallet,
          icon: 'solar:wallet-linear',
        },
      ],
    },
    {
      id: 'services',
      subheader: 'SERVIÇOS',
      items: [
        {
          title: 'Storage',
          path: paths.devos.ipfs,
          icon: 'solar:ssd-round-linear',
        },
        {
          title: 'Chat',
          path: paths.dashboard.chat,
          icon: 'solar:chat-round-dots-linear',
        },
      ],
    },
    {
      id: 'infrastructure',
      subheader: 'INFRAESTRUTURA',
      items: [
        {
          title: 'Telemetria',
          path: paths.devos.infrastructure,
          icon: 'solar:chart-square-linear',
        },
      ],
    },
  ],
  routes: [
    {
      path: '/',
      label: 'Visão Geral',
      icon: 'solar:home-2-linear',
      component: NodeDashboardPage,
    },
    {
      path: paths.dashboard.user.wallet,
      label: 'Carteira',
      icon: 'solar:wallet-linear',
      component: UserWalletPage,
    },
    {
      path: paths.dashboard.chat,
      label: 'Chat',
      icon: 'solar:chat-round-dots-linear',
      component: ChatPage,
    },
    {
      path: paths.devos.ipfs,
      label: 'Storage',
      icon: 'solar:ssd-round-linear',
      component: IpfsView,
    },
    {
      path: `${paths.devos.ipfs}/:providerId`,
      label: 'Gerenciador de Arquivos',
      icon: 'solar:folder-with-files-bold-duotone',
      component: IpfsFileManagerView,
    },
    {
      path: paths.devos.infrastructure,
      label: 'Telemetria',
      icon: 'solar:chart-square-linear',
      component: InfrastructurePage,
    },
    {
      path: '/user',
      label: 'Perfil do Usuário',
      icon: 'solar:user-circle-bold-duotone',
      component: UserProfilePage,
    },
    {
      path: paths.dashboard.user.profile,
      label: 'Perfil do Usuário',
      icon: 'solar:user-circle-bold-duotone',
      component: UserProfilePage,
    },
    {
      path: paths.dashboard.user.account,
      label: 'Identidade Digital',
      icon: 'solar:user-id-bold-duotone',
      component: AccountGeneralPage,
    },
    {
      path: `${paths.dashboard.user.account}/notifications`,
      label: 'Notificações',
      icon: 'solar:bell-bing-bold-duotone',
      component: AccountNotificationsPage,
    },
    {
      path: `${paths.dashboard.user.account}/socials`,
      label: 'Redes Sociais',
      icon: 'solar:global-bold-duotone',
      component: AccountSocialsPage,
    },
    {
      path: `${paths.dashboard.user.account}/change-password`,
      label: 'Segurança',
      icon: 'solar:lock-password-bold-duotone',
      component: AccountChangePasswordPage,
    },
    {
      path: `${paths.dashboard.user.account}/2fa`,
      label: 'Autenticador 2FA',
      icon: 'solar:shield-check-bold-duotone',
      component: AccountTwoFAPage,
    },
  ],
};

export default currentEdition;
