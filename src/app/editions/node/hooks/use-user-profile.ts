import { useAccountFacade, deriveDefaultUserNumber } from 'src/sections/account/use-account';

export type UserProfile = {
  id: string;
  userNumber: string;
  walletAddress?: string;
  name: string;
  role: string;
  roles: string[];
};

/**
 * Hook de perfil do usuário no DevOS Node integrado ao store reativo do cofre local.
 * Mantém valores padrão seguros quando o perfil ainda não foi preenchido.
 */
export function useUserProfile(): UserProfile {
  const { user, publicWalletAddress } = useAccountFacade();

  const fullName =
    user.personType === 'PJ'
      ? user.companyName?.trim()
      : `${user.firstName} ${user.lastName}`.trim();

  const userNumber = user.userNumber || deriveDefaultUserNumber(user) || 'node-operator-01';

  return {
    id: userNumber,
    userNumber,
    walletAddress: publicWalletAddress || undefined,
    name: fullName || user.username || 'Operador de Nó Holder',
    role: user.occupation || 'Holder Beta',
    roles: ['holder', 'admin'],
  };
}

