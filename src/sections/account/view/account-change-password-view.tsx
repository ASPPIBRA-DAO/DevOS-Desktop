import type { SecuritySession, ChangePasswordHandler } from '../account-change-password';

import React from 'react';

import { useBootstrap } from 'src/app/bootstrap';

import { isTauriDesktop } from 'src/platform/tauri/core/invoke';
import { VaultBridge } from 'src/platform/tauri/vault/vault-bridge';

import { AccountLayout } from '../account-layout';
import { AccountChangePassword } from '../account-change-password';

// ----------------------------------------------------------------------

type Props = {
  onChangePassword?: ChangePasswordHandler;
  sessions?: SecuritySession[];
  onRevokeSession?: (sessionId: string) => Promise<void>;
  onConfigureBiometrics?: () => Promise<void>;
};

export function AccountChangePasswordView({ onChangePassword, ...other }: Props) {
  const { state: bootstrapState, lock: lockVault } = useBootstrap();
  const isDesktopRuntime = isTauriDesktop();
  const isVaultLocked =
    bootstrapState === 'READY_LOCKED' || bootstrapState === 'UNINITIALIZED';

  const handleChangePassword: ChangePasswordHandler =
    onChangePassword ??
    (async ({ currentPassword, newPassword }) => {
      await VaultBridge.rotatePassword(currentPassword, newPassword);
    });

  return (
    <AccountLayout>
      <AccountChangePassword
        onChangePassword={handleChangePassword}
        onLockVault={lockVault}
        isVaultLocked={isVaultLocked}
        isDesktopRuntime={isDesktopRuntime}
        {...other}
      />
    </AccountLayout>
  );
}

export default AccountChangePasswordView;
