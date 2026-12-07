import type { UserAvatarProps } from 'src/shared/components/user-avatar';

import React from 'react';

import { UserAvatar } from 'src/shared/components/user-avatar';

export type IdentityAvatarProps = UserAvatarProps;

export function IdentityAvatar(props: IdentityAvatarProps) {
  return <UserAvatar {...props} />;
}
