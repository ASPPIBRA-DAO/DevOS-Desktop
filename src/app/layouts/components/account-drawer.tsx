import type { DevOSAccountMenuItem, DevOSAccountButtonProps } from '../core';

import { useLocation } from 'react-router';
import { useState, useCallback } from 'react';

import { paths } from 'src/app/router/paths';
import { useBootstrap } from 'src/app/bootstrap';

import { toast } from 'src/shared/components/snackbar';

import { useAccountFacade, deriveDefaultUserNumber } from 'src/sections/account/use-account';

import { DevOSAccountDrawer } from '../core';
import { AccountButton } from './account-button';

// ----------------------------------------------------------------------

export type AccountDrawerMenuItem = Omit<DevOSAccountMenuItem, 'active'> & {
  matchPath: string;
  matchTab?: string;
};

const DEFAULT_ACCOUNT_ITEMS: AccountDrawerMenuItem[] = [
  {
    id: 'home',
    label: 'Painel Principal',
    href: paths.dashboard.root,
    icon: 'solar:home-angle-bold-duotone',
    matchPath: paths.dashboard.root,
  },
  {
    id: 'profile',
    label: 'Visão Geral do Perfil',
    href: paths.dashboard.user.profile,
    icon: 'solar:user-circle-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'profile',
  },
  {
    id: 'identity',
    label: 'Identidade Civil',
    href: `${paths.dashboard.user.profile}?tab=identity`,
    icon: 'solar:user-id-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'identity',
  },
  {
    id: 'notifications',
    label: 'Notificações',
    href: `${paths.dashboard.user.profile}?tab=notifications`,
    icon: 'solar:bell-bing-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'notifications',
  },
  {
    id: 'socials',
    label: 'Redes Sociais',
    href: `${paths.dashboard.user.profile}?tab=socials`,
    icon: 'solar:global-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'socials',
  },
  {
    id: 'security',
    label: 'Segurança & Senha',
    href: `${paths.dashboard.user.profile}?tab=security`,
    icon: 'solar:lock-password-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: 'security',
  },
  {
    id: '2fa',
    label: 'Autenticador 2FA',
    href: `${paths.dashboard.user.profile}?tab=2fa`,
    icon: 'solar:shield-check-bold-duotone',
    matchPath: paths.dashboard.user.profile,
    matchTab: '2fa',
  },
];

// ----------------------------------------------------------------------

export type AccountDrawerProps = Omit<
  DevOSAccountButtonProps,
  'displayName' | 'avatarUrl' | 'isConfigured' | 'open'
> & {
  items?: AccountDrawerMenuItem[];
};

export function AccountDrawer({
  items = DEFAULT_ACCOUNT_ITEMS,
  onClick,
  ...other
}: AccountDrawerProps) {
  const location = useLocation();
  const { lock } = useBootstrap();
  const { user, publicWalletAddress, publicWalletNetwork } = useAccountFacade();
  const [open, setOpen] = useState(false);

  const handleOpen = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      setOpen(true);
    },
    [onClick]
  );

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  const rawConfiguredName =
    user.personType === 'PJ'
      ? user.companyName?.trim()
      : `${user.firstName} ${user.lastName}`.trim();

  const displayName = rawConfiguredName || user.username?.trim() || 'Perfil Não Configurado';
  const displayEmail = user.email?.trim() || 'Identidade pendente de configuração';

  const hasConfiguredIdentity = Boolean(
    rawConfiguredName ||
      user.username?.trim() ||
      user.cpf?.trim() ||
      user.cnpj?.trim() ||
      user.email?.trim() ||
      user.userNumber?.trim()
  );

  const isVerified =
    Boolean(rawConfiguredName) &&
    ((user.completenessScore ?? 0) >= 80 ||
      Boolean(user.cpf?.trim()) ||
      Boolean(user.cnpj?.trim()));

  const resolvedUserNumber =
    user.userNumber?.trim() || (hasConfiguredIdentity ? deriveDefaultUserNumber(user) : '');

  const isCredentialActive = Boolean(resolvedUserNumber || publicWalletAddress);

  const activeTab = new URLSearchParams(location.search).get('tab') || 'profile';

  const handleCopy = useCallback((value: string, label: string) => {
    if (!value) {
      return;
    }
    navigator.clipboard?.writeText(value);
    toast.success(`${label} copiado!`);
  }, []);

  const handleLockVault = useCallback(async () => {
    try {
      setOpen(false);
      await lock();
    } catch (error) {
      console.error(error);
      toast.error('Não foi possível trancar o cofre.');
    }
  }, [lock]);

  return (
    <>
      <AccountButton
        displayName={displayName}
        avatarUrl={user.photoURL || undefined}
        isConfigured={isCredentialActive}
        open={open}
        onClick={handleOpen}
        {...other}
      />

      <DevOSAccountDrawer
        open={open}
        onClose={handleClose}
        displayName={displayName}
        displayEmail={displayEmail}
        avatarUrl={user.photoURL || undefined}
        isVerified={isVerified}
        isCredentialActive={isCredentialActive}
        userNumber={resolvedUserNumber}
        walletAddress={publicWalletAddress || undefined}
        walletNetwork={publicWalletNetwork || undefined}
        configureIdentityHref={`${paths.dashboard.user.profile}?tab=identity`}
        items={items}
        pathname={location.pathname}
        activeTab={activeTab}
        onCopyUserNumber={(val) => handleCopy(val, 'Número do usuário')}
        onCopyWalletAddress={(val) => handleCopy(val, 'Endereço da carteira')}
        onLockVault={() => void handleLockVault()}
      />
    </>
  );
}
