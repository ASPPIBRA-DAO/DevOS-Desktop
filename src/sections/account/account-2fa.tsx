import type { StoredWallet } from 'src/platform/tauri/contracts/wallet-contracts';

import React, { useMemo } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';
import FormControlLabel from '@mui/material/FormControlLabel';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

import { useAccountFacade } from './use-account';

// ----------------------------------------------------------------------
// Helpers Puros de Validação e Custódia Real do Cofre
// ----------------------------------------------------------------------

const isCockpitEdition = import.meta.env.MODE === 'cockpit';
const EDITION_LABEL = isCockpitEdition ? 'DevOS Cockpit' : 'DevOS Node';
const WALLET_MODULE_LABEL = isCockpitEdition ? 'Carteiras & Banco Digital' : 'Carteira';

export function isValidEvmAddress(address: string | null | undefined): boolean {
  if (typeof address !== 'string') {
    return false;
  }
  return /^0x[0-9a-fA-F]{40}$/.test(address.trim());
}

export function selectPrimaryVaultWallet(wallets: readonly StoredWallet[]): StoredWallet | null {
  if (!Array.isArray(wallets) || wallets.length === 0) {
    return null;
  }

  const validWallets = wallets.filter((wallet) => isValidEvmAddress(wallet?.address));
  if (validWallets.length === 0) {
    return null;
  }

  return (
    validWallets.find(
      (wallet) => wallet.status === 'ACTIVE' && wallet.custody_type === 'CUSTODIAL_LOCAL'
    ) ??
    validWallets.find((wallet) => wallet.status === 'ACTIVE') ??
    validWallets[0] ??
    null
  );
}

export type VaultCustodyBadge = {
  label: string;
  color: 'success' | 'info' | 'default';
};

export function resolveVaultCustodyBadge(wallet: StoredWallet | null): VaultCustodyBadge {
  if (!wallet) {
    return {
      label: 'Nenhuma Carteira Ativa',
      color: 'default',
    };
  }

  if (wallet.custody_type === 'CUSTODIAL_LOCAL') {
    return {
      label: 'Custodiada no Cofre Local',
      color: 'success',
    };
  }

  return {
    label: 'Observação (Watch-Only)',
    color: 'info',
  };
}

const UPCOMING_EXTERNAL_PROVIDERS = [
  {
    id: 'external-web3',
    title: 'Carteira Externa Web3 (EIP-712)',
    icon: 'logos:metamask-icon',
    iconSize: 28,
    statusText: 'Nenhum provedor externo vinculado',
    description:
      'Exigirá desafio e assinatura criptográfica EIP-712 verificada para comprovar posse real da chave.',
    buttonLabel: 'Vincular Carteira',
  },
  {
    id: 'google-oauth',
    title: 'Conta Google (SSO / OAuth2)',
    icon: 'logos:google-icon',
    iconSize: 24,
    statusText: 'Nenhuma conta Google vinculada',
    description:
      'Exigirá fluxo oficial OAuth2 / OIDC com validação de token emitida pelo provedor.',
    buttonLabel: 'Vincular Google',
  },
  {
    id: 'github-oauth',
    title: 'Conta GitHub (Operador)',
    icon: 'logos:github-icon',
    iconSize: 26,
    statusText: 'Nenhuma conta GitHub vinculada',
    description:
      'Exigirá autenticação OAuth2 real para operadores de infraestrutura e governança técnica.',
    buttonLabel: 'Vincular GitHub',
  },
] as const;

// ----------------------------------------------------------------------

export function AccountTwoFA() {
  const { storedWallets, loadStatus, isLoading, isVaultLocked } = useAccountFacade();

  const validWalletsCount = useMemo(
    () => storedWallets.filter((wallet) => isValidEvmAddress(wallet?.address)).length,
    [storedWallets]
  );

  const primaryWallet = useMemo(
    () => selectPrimaryVaultWallet(storedWallets),
    [storedWallets]
  );

  const custodyBadge = useMemo(
    () => resolveVaultCustodyBadge(primaryWallet),
    [primaryWallet]
  );

  const handleCopyAddress = async (address: string) => {
    const cleanAddress = address.trim();
    if (!cleanAddress) return;

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API indisponível');
      }
      await navigator.clipboard.writeText(cleanAddress);
      toast.success('Endereço da carteira copiado!');
    } catch {
      toast.error('Não foi possível copiar o endereço da carteira.');
    }
  };

  if (isLoading) {
    return (
      <Stack spacing={4} sx={{ width: 1 }}>
        <Skeleton variant="rounded" height={420} sx={{ borderRadius: 2 }} />
        <Skeleton variant="rounded" height={180} sx={{ borderRadius: 2 }} />
      </Stack>
    );
  }

  const walletMetadataText = isVaultLocked
    ? 'Inspeção suspensa enquanto a sessão criptográfica local estiver trancada.'
    : primaryWallet
      ? `${[primaryWallet.label, primaryWallet.network].filter(Boolean).join(' • ') || 'Rede EVM'}${
          validWalletsCount > 1
            ? ` • +${validWalletsCount - 1} carteira(s) adicional(is) no cofre`
            : ''
        }`
      : `Crie ou importe uma carteira no módulo ${WALLET_MODULE_LABEL} para exibi-la aqui.`;

  return (
    <Stack spacing={4} sx={{ width: 1 }}>
      {/* CARD 1: CONTAS E PROVEDORES DE AUTENTICAÇÃO */}
      <Card sx={{ p: 4, borderRadius: 2 }}>
        <Box sx={{ mb: 3 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
            <Iconify
              icon="solar:shield-check-bold-duotone"
              width={24}
              sx={{ color: 'success.main' }}
            />
            <Typography variant="h6" sx={{ fontWeight: 800 }}>
              Contas e Provedores de Autenticação ({EDITION_LABEL})
            </Typography>
          </Stack>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Inspecione a carteira vinculada diretamente à custódia do seu cofre local e o status dos
            provedores externos de identidade.
          </Typography>
        </Box>

        {isVaultLocked ? (
          <Alert severity="warning" sx={{ mb: 3 }}>
            O cofre criptográfico está bloqueado. Desbloqueie a sessão com sua senha mestre para
            inspecionar a carteira custodiada localmente.
          </Alert>
        ) : loadStatus === 'error' ? (
          <Alert severity="error" sx={{ mb: 3 }}>
            Não foi possível carregar o estado das carteiras do cofre local no momento.
          </Alert>
        ) : (
          <Alert severity="success" sx={{ mb: 3 }}>
            A custódia soberana atual deste dispositivo é protegida exclusivamente pela sua{' '}
            <strong>Senha Mestre (Argon2id + AES-256-GCM)</strong>. Provedores externos somente
            serão aceitos mediante assinatura criptográfica ou fluxo OAuth2 verificado.
          </Alert>
        )}

        <Stack spacing={2.5}>
          {/* BLOCO 1 (REAL — SOMENTE LEITURA): CARTEIRA PRINCIPAL DO COFRE LOCAL */}
          <Box
            sx={{
              p: 2.5,
              borderRadius: 2,
              border: (theme) => `solid 1px ${theme.vars.palette.divider}`,
              bgcolor: 'background.neutral',
              display: 'flex',
              flexDirection: { xs: 'column', md: 'row' },
              alignItems: { md: 'center' },
              justifyContent: 'space-between',
              gap: 2,
            }}
          >
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center', minWidth: 0 }}>
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: 'background.paper',
                  border: (theme) => `solid 1px ${theme.vars.palette.divider}`,
                  flexShrink: 0,
                }}
              >
                <Iconify
                  icon="solar:wallet-money-bold-duotone"
                  width={26}
                  sx={{
                    color: isVaultLocked
                      ? 'warning.main'
                      : primaryWallet
                        ? 'success.main'
                        : 'text.disabled',
                  }}
                />
              </Box>

              <Box sx={{ minWidth: 0 }}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}
                >
                  <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                    Carteira Principal do Cofre Local
                  </Typography>

                  {isVaultLocked ? (
                    <Chip
                      label="Cofre Bloqueado"
                      size="small"
                      color="warning"
                      sx={{ fontWeight: 700, height: 22 }}
                    />
                  ) : (
                    <Chip
                      label={custodyBadge.label}
                      size="small"
                      color={custodyBadge.color}
                      sx={{ fontWeight: 700, height: 22 }}
                    />
                  )}
                </Stack>

                <Typography
                  variant="body2"
                  sx={{
                    color: !isVaultLocked && primaryWallet ? 'text.primary' : 'text.disabled',
                    fontFamily: 'var(--font-monospace)',
                    fontWeight: 600,
                    mt: 0.25,
                    wordBreak: 'break-all',
                  }}
                >
                  {isVaultLocked
                    ? 'Endereço oculto enquanto o cofre estiver bloqueado'
                    : primaryWallet
                      ? primaryWallet.address.trim()
                      : 'Nenhuma carteira ativa cadastrada no cofre local'}
                </Typography>

                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {walletMetadataText}
                </Typography>
              </Box>
            </Stack>

            {!isVaultLocked && primaryWallet && (
              <Stack
                direction="row"
                spacing={1.5}
                sx={{ alignSelf: { xs: 'flex-start', md: 'center' }, flexShrink: 0 }}
              >
                <Button
                  type="button"
                  size="small"
                  variant="outlined"
                  color="primary"
                  onClick={() => {
                    void handleCopyAddress(primaryWallet.address);
                  }}
                  startIcon={<Iconify icon="solar:copy-bold-duotone" />}
                  sx={{ fontWeight: 700 }}
                >
                  Copiar Endereço
                </Button>
              </Stack>
            )}
          </Box>

          {/* BLOCOS 2, 3 E 4 (EM BREVE — SEM VÍNCULO SIMULADO) */}
          {UPCOMING_EXTERNAL_PROVIDERS.map((provider) => (
            <Box
              key={provider.id}
              sx={{
                p: 2.5,
                borderRadius: 2,
                border: (theme) => `solid 1px ${theme.vars.palette.divider}`,
                bgcolor: 'background.neutral',
                display: 'flex',
                flexDirection: { xs: 'column', md: 'row' },
                alignItems: { md: 'center' },
                justifyContent: 'space-between',
                gap: 2,
              }}
            >
              <Stack direction="row" spacing={2} sx={{ alignItems: 'center', minWidth: 0 }}>
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: 1.5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: 'background.paper',
                    border: (theme) => `solid 1px ${theme.vars.palette.divider}`,
                    flexShrink: 0,
                  }}
                >
                  <Iconify icon={provider.icon} width={provider.iconSize} />
                </Box>

                <Box sx={{ minWidth: 0 }}>
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}
                  >
                    <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                      {provider.title}
                    </Typography>

                    <Chip
                      label="Disponível em breve"
                      size="small"
                      color="info"
                      variant="outlined"
                      sx={{ fontWeight: 700, height: 22 }}
                    />
                  </Stack>

                  <Typography
                    variant="body2"
                    sx={{
                      color: 'text.disabled',
                      fontWeight: 600,
                      mt: 0.25,
                    }}
                  >
                    {provider.statusText}
                  </Typography>

                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {provider.description}
                  </Typography>
                </Box>
              </Stack>

              <Stack
                direction="row"
                spacing={1.5}
                sx={{ alignSelf: { xs: 'flex-start', md: 'center' }, flexShrink: 0 }}
              >
                <Button
                  type="button"
                  size="small"
                  variant="outlined"
                  color="inherit"
                  disabled
                  sx={{ fontWeight: 700 }}
                >
                  {provider.buttonLabel}
                </Button>
              </Stack>
            </Box>
          ))}
        </Stack>

        <Alert severity="info" sx={{ mt: 3 }}>
          <strong>Disponível em breve:</strong> a vinculação de carteiras externas via assinatura
          EIP-712 e provedores corporativos OAuth2 (Google / GitHub) será habilitada assim que a
          validação criptográfica ponta a ponta estiver ativa no backend.
        </Alert>
      </Card>

      {/* CARD 2: AUTENTICAÇÃO EM DOIS FATORES (TOTP) */}
      <Card sx={{ width: 1, p: 4, borderRadius: 2 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', mb: 2.5 }}
        >
          <Box>
            <Stack
              direction="row"
              spacing={1.25}
              sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 0.5 }}
            >
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                Autenticação em Dois Fatores (TOTP)
              </Typography>
              <Chip
                label="Disponível em breve"
                size="small"
                color="info"
                sx={{ fontWeight: 700, height: 22 }}
              />
            </Stack>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Segundo fator temporal local (RFC 6238) compatível com aplicativos autenticadores
              padrão de mercado.
            </Typography>
          </Box>

          <FormControlLabel
            control={
              <Switch
                checked={false}
                disabled
                color="success"
                slotProps={{
                  input: {
                    'aria-label': 'Autenticação em Dois Fatores TOTP disponível em breve',
                  },
                }}
              />
            }
            label="Indisponível"
            sx={{ fontWeight: 700, flexShrink: 0 }}
          />
        </Stack>

        <Alert severity="info">
          <strong>Disponível em breve:</strong> a geração de segredo TOTP exclusivo, provisionamento
          por QR Code dinâmico e verificação criptográfica RFC 6238 diretamente no cofre seguro do{' '}
          {EDITION_LABEL} estão em implementação nativa.
        </Alert>
      </Card>
    </Stack>
  );
}

export default AccountTwoFA;
