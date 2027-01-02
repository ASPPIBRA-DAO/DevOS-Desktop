import type { StoredWallet } from 'src/platform/tauri/contracts/wallet-contracts';

import fs from 'node:fs';
import path from 'node:path';
import { it, expect, describe } from 'vitest';

import {
  isValidEvmAddress,
  resolveVaultCustodyBadge,
  selectPrimaryVaultWallet,
} from 'src/sections/account/account-2fa';

function buildWallet(overrides: Partial<StoredWallet> = {}): StoredWallet {
  return {
    id: 1,
    target: 'CLIENT',
    custody_type: 'CUSTODIAL_LOCAL',
    user: 'operator',
    label: 'Cofre Principal',
    derivation_path: "m/44'/60'/0'/0/0",
    network: 'Polygon',
    address: '0x71C8366420A0926793113693a740f11ee2273948',
    status: 'ACTIVE',
    kyc_status: 'VERIFIED',
    seed_words_count: 24,
    created_at: '2026-11-20T00:00:00Z',
    ...overrides,
  };
}

describe('AccountTwoFA — Custódia Real do Cofre, Honestidade Criptográfica e Conformidade de Tema', () => {
  it('isValidEvmAddress deve aceitar apenas endereços EVM hexadecimais de 20 bytes (0x + 40 hex)', () => {
    expect(isValidEvmAddress('0x71C8366420A0926793113693a740f11ee2273948')).toBe(true);
    expect(isValidEvmAddress('  0x1111111111111111111111111111111111111111  ')).toBe(true);

    expect(isValidEvmAddress('0x12345')).toBe(false);
    expect(isValidEvmAddress('71C8366420A0926793113693a740f11ee2273948')).toBe(false);
    expect(isValidEvmAddress('0xZZC8366420A0926793113693a740f11ee2273948')).toBe(false);
    expect(isValidEvmAddress('')).toBe(false);
    expect(isValidEvmAddress('   ')).toBe(false);
    expect(isValidEvmAddress(null)).toBe(false);
    expect(isValidEvmAddress(undefined)).toBe(false);
  });

  it('selectPrimaryVaultWallet deve priorizar ACTIVE + CUSTODIAL_LOCAL sobre WATCH_ONLY e ROTATED, ignorando endereços inválidos', () => {
    expect(selectPrimaryVaultWallet([])).toBeNull();

    const invalidWallet = buildWallet({ id: 1, address: 'endereco-invalido' });
    expect(selectPrimaryVaultWallet([invalidWallet])).toBeNull();

    const watchOnlyActive = buildWallet({
      id: 2,
      custody_type: 'WATCH_ONLY',
      status: 'ACTIVE',
      address: '0x2222222222222222222222222222222222222222',
    });
    const rotatedCustodial = buildWallet({
      id: 3,
      custody_type: 'CUSTODIAL_LOCAL',
      status: 'ROTATED',
      address: '0x3333333333333333333333333333333333333333',
    });
    const activeCustodial = buildWallet({
      id: 4,
      custody_type: 'CUSTODIAL_LOCAL',
      status: 'ACTIVE',
      address: '0x4444444444444444444444444444444444444444',
    });

    const selected = selectPrimaryVaultWallet([
      invalidWallet,
      watchOnlyActive,
      rotatedCustodial,
      activeCustodial,
    ]);
    expect(selected?.id).toBe(4);

    // Fallback para ACTIVE (WATCH_ONLY) quando não houver CUSTODIAL_LOCAL ativa
    const fallbackActive = selectPrimaryVaultWallet([rotatedCustodial, watchOnlyActive]);
    expect(fallbackActive?.id).toBe(2);
  });

  it('resolveVaultCustodyBadge deve distinguir CUSTODIAL_LOCAL, WATCH_ONLY e ausência de carteira', () => {
    expect(resolveVaultCustodyBadge(null)).toEqual({
      label: 'Nenhuma Carteira Ativa',
      color: 'default',
    });

    expect(resolveVaultCustodyBadge(buildWallet({ custody_type: 'CUSTODIAL_LOCAL' }))).toEqual({
      label: 'Custodiada no Cofre Local',
      color: 'success',
    });

    expect(resolveVaultCustodyBadge(buildWallet({ custody_type: 'WATCH_ONLY' }))).toEqual({
      label: 'Observação (Watch-Only)',
      color: 'info',
    });
  });

  it('regressão estática em account-2fa.tsx deve garantir ausência de mocks inseguros, @edition, hexadecimais e palette.mode === dark', () => {
    const filePath = path.join(process.cwd(), 'src/sections/account/account-2fa.tsx');
    const source = fs.readFileSync(filePath, 'utf-8');

    expect(source).not.toContain('JBSWY3DPEHPK3PXP');
    expect(source).not.toContain('sandro-asppibra');
    expect(source).not.toContain('Verificada (EIP-712)');
    expect(source).not.toContain('walletVerified: true');
    expect(source).not.toContain('googleVerified: true');
    expect(source).not.toContain('githubVerified: true');
    expect(source).not.toContain('@edition');
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/palette\.mode\s*===\s*['"]dark['"]/);
  });
});
