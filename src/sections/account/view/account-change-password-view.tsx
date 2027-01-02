import type { SecuritySession, ChangePasswordHandler } from '../account-change-password';

import React from 'react';

import { useBootstrap } from 'src/app/bootstrap';

import { isTauriDesktop } from 'src/platform/tauri/core/invoke';
import { VaultBridge } from 'src/platform/tauri/vault/vault-bridge';

import { AccountLayout } from '../account-layout';
import { resetAccountStore } from '../use-account';
import { AccountChangePassword } from '../account-change-password';
import { resetNotificationPreferencesStore } from '../use-notification-preferences';

// ----------------------------------------------------------------------

type Props = {
  onChangePassword?: ChangePasswordHandler;
  sessions?: SecuritySession[];
  onRevokeSession?: (sessionId: string) => Promise<void>;
  onConfigureBiometrics?: () => Promise<void>;
};

export function AccountChangePasswordView({ onChangePassword, ...other }: Props) {
  const { state: bootstrapState, lock: lockVault, refreshStatus } = useBootstrap();
  const isDesktopRuntime = isTauriDesktop();
  const isVaultLocked =
    bootstrapState === 'READY_LOCKED' || bootstrapState === 'UNINITIALIZED';

  const handleChangePassword: ChangePasswordHandler =
    onChangePassword ??
    (async ({ currentPassword, newPassword }) => {
      await VaultBridge.rotatePassword(currentPassword, newPassword);
    });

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
    <AccountLayout>
      <AccountChangePassword
        onChangePassword={handleChangePassword}
        onLockVault={lockVault}
        onExportBackup={handleExportBackup}
        onRestoreBackup={handleRestoreBackup}
        onAfterRestore={handleAfterRestore}
        isVaultLocked={isVaultLocked}
        isDesktopRuntime={isDesktopRuntime}
        {...other}
      />
    </AccountLayout>
  );
}

export default AccountChangePasswordView;
