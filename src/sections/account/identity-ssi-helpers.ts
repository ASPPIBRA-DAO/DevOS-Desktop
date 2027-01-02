import { isOfficialUserNumber } from './use-account';

// ----------------------------------------------------------------------
// Helpers Puros — Identidade Digital Soberana (SSI / DID · ASP-ID · VCs)
// ----------------------------------------------------------------------

export type SsiCredentialId = 'associate_vc' | 'siwe_eoa' | 'membership_card_hpke';

export type SsiCredentialStatus =
  | 'locked'
  | 'ready_for_issuance'
  | 'pending_requirements'
  | 'upcoming';

export type SsiCredentialSlot = {
  id: SsiCredentialId;
  title: string;
  standard: string;
  description: string;
  status: SsiCredentialStatus;
  badgeLabel: string;
  badgeColor: 'success' | 'warning' | 'info' | 'default';
};

export type SsiIdentitySummaryInput = {
  userNumber?: string | null;
  personType?: 'PF' | 'PJ';
  publicWalletAddress?: string | null;
  publicWalletNetwork?: string | null;
  completenessScore?: number;
  isVaultLocked?: boolean;
};

export type SsiIdentitySummary = {
  aspId: string | null;
  hasOfficialAspId: boolean;
  did: string | null;
  chainId: number;
  isVaultLocked: boolean;
  credentials: SsiCredentialSlot[];
};

const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;

/**
 * Resolve o chainId EIP-155 a partir do nome da rede configurada na carteira do cofre.
 * Padrão operacional institucional: Polygon PoS (137).
 */
export function resolveEip155ChainId(network?: string | null): number {
  const normalized = (network || '').trim().toLowerCase();

  if (normalized.includes('amoy')) return 80002;
  if (normalized.includes('ethereum') || normalized === 'eth' || normalized === 'mainnet') {
    return 1;
  }
  if (normalized.includes('bsc') || normalized.includes('bnb') || normalized.includes('binance')) {
    return 56;
  }
  if (normalized.includes('arbitrum') || normalized === 'arb') return 42161;
  if (normalized.includes('optimism') || normalized === 'op') return 10;
  if (normalized.includes('base')) return 8453;

  return 137;
}

/**
 * Deriva deterministicamente o DID local no padrão `did:pkh:eip155:<chainId>:<address>`
 * a partir de um endereço EVM válido (20 bytes hex).
 */
export function deriveLocalPkhDid(
  walletAddress?: string | null,
  walletNetwork?: string | null
): string | null {
  if (typeof walletAddress !== 'string') {
    return null;
  }

  const trimmed = walletAddress.trim();
  if (!EVM_ADDRESS_PATTERN.test(trimmed)) {
    return null;
  }

  const chainId = resolveEip155ChainId(walletNetwork);
  return `did:pkh:eip155:${chainId}:${trimmed}`;
}

/**
 * Consolida o estado honesto da Identidade Digital Soberana (SSI/DID),
 * garantindo ocultação total de identificadores quando o cofre estiver trancado.
 */
export function resolveSsiIdentitySummary({
  userNumber,
  personType = 'PF',
  publicWalletAddress,
  publicWalletNetwork,
  completenessScore = 0,
  isVaultLocked = false,
}: SsiIdentitySummaryInput): SsiIdentitySummary {
  const chainId = resolveEip155ChainId(publicWalletNetwork);

  if (isVaultLocked) {
    return {
      aspId: null,
      hasOfficialAspId: false,
      did: null,
      chainId,
      isVaultLocked: true,
      credentials: [
        {
          id: 'associate_vc',
          title:
            personType === 'PJ'
              ? 'Credencial Institucional de Associado (PJ)'
              : 'Credencial Civil de Associado (PF)',
          standard: 'W3C VC',
          description: 'Desbloqueie o cofre para consultar a elegibilidade desta credencial.',
          status: 'locked',
          badgeLabel: 'Cofre Bloqueado',
          badgeColor: 'warning',
        },
        {
          id: 'siwe_eoa',
          title: 'Prova de Posse de Carteira (SIWE / EOA)',
          standard: 'EIP-4361',
          description: 'Desbloqueie o cofre para derivar seu DID did:pkh local.',
          status: 'locked',
          badgeLabel: 'Cofre Bloqueado',
          badgeColor: 'warning',
        },
        {
          id: 'membership_card_hpke',
          title: 'Carteirinha Digital Verificável (HPKE)',
          standard: 'HPKE • Fail-Closed',
          description:
            'Credencial cifrada com verificação de revogação fail-closed disponível na etapa institucional.',
          status: 'upcoming',
          badgeLabel: 'Disponível em breve',
          badgeColor: 'info',
        },
      ],
    };
  }

  const trimmedUserNumber = userNumber?.trim() || '';
  const hasOfficialAspId = isOfficialUserNumber(trimmedUserNumber);
  const aspId = hasOfficialAspId ? trimmedUserNumber : null;
  const did = deriveLocalPkhDid(publicWalletAddress, publicWalletNetwork);
  const isProfileReadyForVc = hasOfficialAspId && completenessScore >= 70;

  return {
    aspId,
    hasOfficialAspId,
    did,
    chainId,
    isVaultLocked: false,
    credentials: [
      {
        id: 'associate_vc',
        title:
          personType === 'PJ'
            ? 'Credencial Institucional de Associado (PJ)'
            : 'Credencial Civil de Associado (PF)',
        standard: 'W3C VC',
        description: isProfileReadyForVc
          ? 'Perfil elegível para emissão institucional assinada (ASP-ID emitido e completude >= 70%).'
          : 'Requer ASP-ID oficial emitido pelo servidor e completude cadastral mínima de 70%.',
        status: isProfileReadyForVc ? 'ready_for_issuance' : 'pending_requirements',
        badgeLabel: isProfileReadyForVc ? 'Pronta para Emissão' : 'Requisitos Pendentes',
        badgeColor: isProfileReadyForVc ? 'success' : 'default',
      },
      {
        id: 'siwe_eoa',
        title: 'Prova de Posse de Carteira (SIWE / EOA)',
        standard: 'EIP-4361',
        description: did
          ? `DID local derivado na rede EIP-155 (${chainId}). Assinatura SIWE ativa quando sincronizado.`
          : 'Crie ou importe uma carteira EVM no cofre local para habilitar o DID did:pkh.',
        status: did ? 'ready_for_issuance' : 'pending_requirements',
        badgeLabel: did ? 'DID Local Pronto' : 'Carteira Ausente',
        badgeColor: did ? 'success' : 'default',
      },
      {
        id: 'membership_card_hpke',
        title: 'Carteirinha Digital Verificável (HPKE)',
        standard: 'HPKE • Fail-Closed',
        description:
          'Apresentação portátil cifrada com verificação de revogação fail-closed em implantação institucional.',
        status: 'upcoming',
        badgeLabel: 'Disponível em breve',
        badgeColor: 'info',
      },
    ],
  };
}
