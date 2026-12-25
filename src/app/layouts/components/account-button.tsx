import type { DevOSAccountButtonProps } from '../core';

import { DevOSAccountButton } from '../core';

// ----------------------------------------------------------------------

export type AccountButtonProps = DevOSAccountButtonProps;

export function AccountButton(props: AccountButtonProps) {
  return <DevOSAccountButton {...props} />;
}
