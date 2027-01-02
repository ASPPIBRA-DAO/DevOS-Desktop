import type { SsiCredentialId } from './identity-ssi-helpers';

import React, { useMemo } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';

import { resolveSsiIdentitySummary } from './identity-ssi-helpers';

// ----------------------------------------------------------------------

const isCockpitEdition = import.meta.env.MODE === 'cockpit';
const EDITION_LABEL = isCockpitEdition ? 'DevOS Cockpit' : 'DevOS Node';

type Props = {
  userNumber?: string | null;
  personType: 'PF' | 'PJ';
  publicWalletAddress?: string | null;
  publicWalletNetwork?: string | null;
  completenessScore: number;
  isVaultLocked: boolean;
};

function getCredentialIcon(id: SsiCredentialId): string {
  switch (id) {
    case 'associate_vc':
      return 'solar:diploma-verified-bold-duotone';
    case 'siwe_eoa':
      return 'solar:wallet-money-bold-duotone';
    default:
      return 'solar:card-bold-duotone';
  }
}

async function copyIdentifier(value: string, label: string): Promise<void> {
  if (!value) return;

  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error('Clipboard API indisponível');
    }
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copiado!`);
  } catch {
    toast.error(`Não foi possível copiar o ${label.toLowerCase()}.`);
  }
}

export function AccountSsiIdentityCard({
  userNumber,
  personType,
  publicWalletAddress,
  publicWalletNetwork,
  completenessScore,
  isVaultLocked,
}: Props) {
  const summary = useMemo(
    () =>
      resolveSsiIdentitySummary({
        userNumber,
        personType,
        publicWalletAddress,
        publicWalletNetwork,
        completenessScore,
        isVaultLocked,
      }),
    [
      userNumber,
      personType,
      publicWalletAddress,
      publicWalletNetwork,
      completenessScore,
      isVaultLocked,
    ]
  );

  return (
    <Card sx={{ p: 3.5, mb: 4, borderRadius: 2 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', mb: 2.5 }}
      >
        <Box>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 0.5 }}>
            <Iconify
              icon="solar:shield-star-bold-duotone"
              width={24}
              sx={{ color: 'primary.main', flexShrink: 0 }}
            />
            <Typography variant="h6" sx={{ fontWeight: 800 }}>
              Identidade Digital Soberana (SSI / DID)
            </Typography>
          </Stack>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Projeção soberana do seu ASP-ID, identificador descentralizado{' '}
            <strong>did:pkh</strong> e prontidão de credenciais verificáveis no {EDITION_LABEL}.
          </Typography>
        </Box>

        <Chip
          label={summary.isVaultLocked ? 'Cofre Bloqueado' : `EIP-155 • ${summary.chainId}`}
          size="small"
          color={summary.isVaultLocked ? 'warning' : 'primary'}
          variant="outlined"
          sx={{
            fontWeight: 700,
            fontFamily: 'var(--font-monospace)',
            alignSelf: { xs: 'flex-start', sm: 'center' },
          }}
        />
      </Stack>

      {/* Identificadores Principais: ASP-ID & DID */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: 2,
          mb: 3,
        }}
      >
        {/* ASP-ID Oficial */}
        <Box
          sx={{
            p: 2,
            borderRadius: 1.5,
            border: (theme) => `solid 1px ${theme.vars.palette.divider}`,
            bgcolor: 'background.neutral',
          }}
        >
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Iconify
                icon="solar:hashtag-square-bold-duotone"
                width={18}
                sx={{ color: summary.hasOfficialAspId ? 'success.main' : 'text.disabled' }}
              />
              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                ASP-ID Oficial
              </Typography>
            </Stack>

            <Chip
              size="small"
              label={
                summary.isVaultLocked
                  ? 'Bloqueado'
                  : summary.hasOfficialAspId
                    ? 'Emitido'
                    : 'Aguardando'
              }
              color={
                summary.isVaultLocked
                  ? 'warning'
                  : summary.hasOfficialAspId
                    ? 'success'
                    : 'default'
              }
              sx={{ height: 22, fontWeight: 700 }}
            />
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography
              variant="body2"
              sx={{
                fontFamily: summary.aspId ? 'var(--font-monospace)' : 'inherit',
                fontWeight: summary.aspId ? 700 : 500,
                color: summary.aspId ? 'text.primary' : 'text.disabled',
                wordBreak: 'break-all',
              }}
            >
              {summary.isVaultLocked
                ? 'Oculto enquanto o cofre estiver trancado'
                : summary.aspId || 'Aguardando emissão automática pelo servidor (BR-XXXXXX)'}
            </Typography>

            {summary.aspId && (
              <Tooltip title="Copiar ASP-ID" arrow>
                <IconButton
                  size="small"
                  aria-label="Copiar ASP-ID"
                  onClick={() => {
                    void copyIdentifier(summary.aspId || '', 'ASP-ID');
                  }}
                >
                  <Iconify icon="solar:copy-bold-duotone" width={18} />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </Box>

        {/* DID Soberano (did:pkh) */}
        <Box
          sx={{
            p: 2,
            borderRadius: 1.5,
            border: (theme) => `solid 1px ${theme.vars.palette.divider}`,
            bgcolor: 'background.neutral',
          }}
        >
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Iconify
                icon="solar:verified-check-bold-duotone"
                width={18}
                sx={{ color: summary.did ? 'success.main' : 'text.disabled' }}
              />
              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                DID Soberano (did:pkh)
              </Typography>
            </Stack>

            <Chip
              size="small"
              label={summary.isVaultLocked ? 'Bloqueado' : summary.did ? 'Derivado' : 'Sem Carteira'}
              color={summary.isVaultLocked ? 'warning' : summary.did ? 'success' : 'default'}
              sx={{ height: 22, fontWeight: 700 }}
            />
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography
              variant="body2"
              sx={{
                fontFamily: summary.did ? 'var(--font-monospace)' : 'inherit',
                fontWeight: summary.did ? 700 : 500,
                color: summary.did ? 'text.primary' : 'text.disabled',
                wordBreak: 'break-all',
                fontSize: summary.did ? '0.78rem' : undefined,
              }}
            >
              {summary.isVaultLocked
                ? 'Oculto enquanto o cofre estiver trancado'
                : summary.did || 'Vincule ou crie uma carteira EVM no cofre local'}
            </Typography>

            {summary.did && (
              <Tooltip title="Copiar DID Soberano" arrow>
                <IconButton
                  size="small"
                  aria-label="Copiar DID Soberano"
                  onClick={() => {
                    void copyIdentifier(summary.did || '', 'DID');
                  }}
                >
                  <Iconify icon="solar:copy-bold-duotone" width={18} />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </Box>
      </Box>

      {/* Credenciais Verificáveis (W3C VC / SIWE / HPKE) */}
      <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1.5 }}>
        Credenciais Verificáveis (W3C VC / SIWE / HPKE)
      </Typography>

      <Stack spacing={1.5} sx={{ mb: 2.5 }}>
        {summary.credentials.map((credential) => (
          <Stack
            key={credential.id}
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{
              p: 2,
              borderRadius: 1.5,
              border: (theme) => `solid 1px ${theme.vars.palette.divider}`,
              bgcolor: 'background.paper',
              alignItems: { sm: 'center' },
              justifyContent: 'space-between',
            }}
          >
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
              <Iconify
                icon={getCredentialIcon(credential.id)}
                width={24}
                sx={{
                  color:
                    credential.badgeColor === 'success'
                      ? 'success.main'
                      : credential.badgeColor === 'warning'
                        ? 'warning.main'
                        : credential.badgeColor === 'info'
                          ? 'info.main'
                          : 'text.disabled',
                  flexShrink: 0,
                }}
              />

              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    {credential.title}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      color: 'text.disabled',
                      fontFamily: 'var(--font-monospace)',
                      fontWeight: 700,
                    }}
                  >
                    {credential.standard}
                  </Typography>
                </Stack>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {credential.description}
                </Typography>
              </Box>
            </Stack>

            <Chip
              size="small"
              label={credential.badgeLabel}
              color={credential.badgeColor}
              variant={credential.status === 'upcoming' ? 'outlined' : 'filled'}
              sx={{
                fontWeight: 700,
                height: 22,
                flexShrink: 0,
                alignSelf: { xs: 'flex-start', sm: 'center' },
              }}
            />
          </Stack>
        ))}
      </Stack>

      <Alert severity="info">
        A derivação do DID <strong>did:pkh</strong> e a validação de elegibilidade já operam
        localmente sobre os dados decifrados do seu cofre seguro. A emissão institucional assinada
        das credenciais e a verificação de revogação <em>fail-closed</em> serão habilitadas junto à
        sincronização institucional.
      </Alert>
    </Card>
  );
}

export default AccountSsiIdentityCard;
