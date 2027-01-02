import type { SaveSocialLinks } from '../../account/account-socials';
import type { ChangePasswordHandler } from '../../account/account-change-password';

import { useSearchParams } from 'react-router';
import React, { useState, useEffect } from 'react';

import Box from '@mui/material/Box';

import { useBootstrap } from 'src/app/bootstrap';

import { isTauriDesktop } from 'src/platform/tauri/core/invoke';
import { VaultBridge } from 'src/platform/tauri/vault/vault-bridge';

import { ProfileHome } from '../profile-home';
import { TABS, ProfileCover } from '../profile-cover';
import { AccountTwoFA } from '../../account/account-2fa';
import { AccountGeneral } from '../../account/account-general';
import { AccountSocials } from '../../account/account-socials';
import { AccountNotifications } from '../../account/account-notifications';
import { AccountChangePassword } from '../../account/account-change-password';
import { resetNotificationPreferencesStore } from '../../account/use-notification-preferences';
import {
  useAccountFacade,
  resetAccountStore,
  isOfficialUserNumber,
} from '../../account/use-account';

// ----------------------------------------------------------------------

const VALID_TAB_VALUES = new Set<string>(TABS.map((tab) => tab.value));

export function UserProfileView() {
  const { lock: lockVault, refreshStatus } = useBootstrap();
  const isDesktopRuntime = isTauriDesktop();

  const {
    user: accountUser,
    loadStatus,
    isLoading,
    isVaultLocked,
    isSaving,
    migrationStatus,
    updateProfile,
  } = useAccountFacade();

  const rawConfiguredName =
    accountUser.personType === 'PJ'
      ? accountUser.companyName?.trim()
      : `${accountUser.firstName} ${accountUser.lastName}`.trim();

  const displayName =
    rawConfiguredName || accountUser.username?.trim() || 'Perfil Não Configurado';

  const displayRole =
    accountUser.occupation?.trim() || 'Não configurado';

  const isVerified = isOfficialUserNumber(accountUser.userNumber);

  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const currentTab = rawTab && VALID_TAB_VALUES.has(rawTab) ? rawTab : 'profile';
  const [visitedTabs, setVisitedTabs] = useState<Record<string, boolean>>({ [currentTab]: true });

  useEffect(() => {
    if (!visitedTabs[currentTab]) {
      setVisitedTabs((prev) => ({ ...prev, [currentTab]: true }));
    }
  }, [currentTab, visitedTabs]);

  const handleNavigateTab = (tab: string) => {
    const safeTab = VALID_TAB_VALUES.has(tab) ? tab : 'profile';
    if (safeTab === currentTab) return;
    setVisitedTabs((prev) => ({ ...prev, [safeTab]: true }));
    setSearchParams({ tab: safeTab }, { replace: true });
  };

  const handleChangeTab = (_event: React.SyntheticEvent, newValue: string) => {
    handleNavigateTab(newValue);
  };

  const canSaveProfile =
    loadStatus === 'ready' &&
    !isLoading &&
    !isVaultLocked &&
    !isSaving &&
    migrationStatus !== 'conflict' &&
    migrationStatus !== 'error';

  const handleUpdateAvatar = async (photoURL: string) => {
    if (!canSaveProfile) {
      throw new Error('A identidade civil não está pronta para gravação no cofre seguro.');
    }
    await updateProfile({ photoURL });
  };

  const handleUpdateCover = async (coverURL: string) => {
    if (!canSaveProfile) {
      throw new Error('A identidade civil não está pronta para gravação no cofre seguro.');
    }
    await updateProfile({ coverURL });
  };

  const handleSaveSocials: SaveSocialLinks = async (links) => {
    await updateProfile({ socialLinks: links });
  };

  const handleRotatePassword: ChangePasswordHandler = async ({ currentPassword, newPassword }) => {
    await VaultBridge.rotatePassword(currentPassword, newPassword);
  };

  const handleExportBackup = async (masterPassword: string) =>
    VaultBridge.exportBackup(masterPassword);

  const handleRestoreBackup = async (masterPassword: string, backupPassword?: string) =>
    VaultBridge.restoreBackup(masterPassword, backupPassword);

  const handleAfterRestore = async () => {
    resetAccountStore();
    resetNotificationPreferencesStore();
    await refreshStatus();
  };

  return (
    <Box sx={{ width: '100%', maxWidth: 1400, mx: 'auto', p: { xs: 2, md: 3 } }}>
      {/* Banner Panorâmico com Avatar e Roteador de Abas Integrado */}
      <ProfileCover
        name={displayName}
        role={displayRole}
        isVerified={isVerified}
        avatarUrl={accountUser.photoURL || undefined}
        coverUrl={accountUser.coverURL || undefined}
        currentTab={currentTab}
        canEditMedia={canSaveProfile}
        onChangeTab={handleChangeTab}
        onUpdateAvatar={handleUpdateAvatar}
        onUpdateCover={handleUpdateCover}
      />

      {/* Conteúdo Dinâmico por Ferramenta Selecionada (Mantido em Cache de Renderização) */}
      <Box sx={{ display: currentTab === 'profile' ? 'block' : 'none' }}>
        {visitedTabs.profile && <ProfileHome onNavigateTab={handleNavigateTab} />}
      </Box>

      <Box sx={{ display: currentTab === 'identity' ? 'block' : 'none' }}>
        {visitedTabs.identity && <AccountGeneral />}
      </Box>

      <Box sx={{ display: currentTab === 'notifications' ? 'block' : 'none' }}>
        {visitedTabs.notifications && <AccountNotifications />}
      </Box>

      <Box sx={{ display: currentTab === 'socials' ? 'block' : 'none' }}>
        {visitedTabs.socials && (
          <AccountSocials
            socialLinks={accountUser.socialLinks}
            onSave={handleSaveSocials}
            canSave={canSaveProfile}
            isVaultLocked={isVaultLocked}
            isActive={currentTab === 'socials'}
          />
        )}
      </Box>

      <Box sx={{ display: currentTab === 'security' ? 'block' : 'none' }}>
        {visitedTabs.security && (
          <AccountChangePassword
            onChangePassword={handleRotatePassword}
            onLockVault={lockVault}
            onExportBackup={handleExportBackup}
            onRestoreBackup={handleRestoreBackup}
            onAfterRestore={handleAfterRestore}
            isVaultLocked={isVaultLocked}
            isDesktopRuntime={isDesktopRuntime}
            isActive={currentTab === 'security'}
          />
        )}
      </Box>

      <Box sx={{ display: currentTab === '2fa' ? 'block' : 'none' }}>
        {visitedTabs['2fa'] && <AccountTwoFA />}
      </Box>
    </Box>
  );
}

export default UserProfileView;
