import React from 'react';

import { VaultBridge } from 'src/platform/tauri/vault/vault-bridge';

import { AccountLayout } from '../account-layout';
import {
  type SecuritySession,
  AccountChangePassword,
  type ChangePasswordHandler,
} from '../account-change-password';

// ----------------------------------------------------------------------

type Props = {
  onChangePassword?: ChangePasswordHandler;
  sessions?: SecuritySession[];
  onRevokeSession?: (sessionId: string) => Promise<void>;
  onConfigureBiometrics?: () => Promise<void>;
};

export function AccountChangePasswordView({ onChangePassword, ...other }: Props) {
  const handleChangePassword: ChangePasswordHandler =
    onChangePassword ??
    (async ({ currentPassword, newPassword }) => {
      await VaultBridge.rotatePassword(currentPassword, newPassword);
    });

  return (
    <AccountLayout>
      <AccountChangePassword onChangePassword={handleChangePassword} {...other} />
    </AccountLayout>
  );
}

export default AccountChangePasswordView;
