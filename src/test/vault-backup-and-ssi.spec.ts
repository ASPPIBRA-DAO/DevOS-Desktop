import fs from 'node:fs';
import path from 'node:path';
import { it, expect, describe } from 'vitest';

import { IpcError } from 'src/platform/tauri/contracts/ipc-errors';
import { NativeIpcTimeoutError } from 'src/platform/tauri/core/invoke';

import {
  deriveLocalPkhDid,
  resolveEip155ChainId,
  resolveSsiIdentitySummary,
} from 'src/sections/account/identity-ssi-helpers';
import {
  formatBackupByteSize,
  BACKUP_FILE_EXTENSION,
  MAX_BACKUP_PATH_LENGTH,
  validateBackupFilePath,
  MANIFEST_FILE_EXTENSION,
  resolveVaultBackupError,
  deriveBackupManifestPath,
} from 'src/sections/account/vault-backup-helpers';

describe('Módulo 9 — Helpers de Backup e Restauração do Cofre (.devosvault + .manifest.json)', () => {
  it('deriveBackupManifestPath deve espelhar Path::with_extension("manifest.json") do Rust', () => {
    expect(BACKUP_FILE_EXTENSION).toBe('.devosvault');
    expect(MANIFEST_FILE_EXTENSION).toBe('.manifest.json');

    expect(deriveBackupManifestPath('/home/user/devos-backup.devosvault')).toBe(
      '/home/user/devos-backup.manifest.json'
    );
    expect(deriveBackupManifestPath('C:\\Backups\\vault.backup.devosvault')).toBe(
      'C:\\Backups\\vault.backup.manifest.json'
    );
    expect(deriveBackupManifestPath('/home/user/backup-sem-extensao')).toBe(
      '/home/user/backup-sem-extensao.manifest.json'
    );
    expect(deriveBackupManifestPath('/home/user/.devosvault')).toBe(
      '/home/user/.devosvault.manifest.json'
    );
    expect(deriveBackupManifestPath('   ')).toBe('');
  });

  it('validateBackupFilePath deve aceitar caminhos absolutos Unix/Windows e rejeitar inválidos, controles e traversal', () => {
    const unixValid = validateBackupFilePath('  /home/sandro/backups/cofre.devosvault  ');
    expect(unixValid).toEqual({
      ok: true,
      normalizedPath: '/home/sandro/backups/cofre.devosvault',
      manifestPath: '/home/sandro/backups/cofre.manifest.json',
    });

    const winValid = validateBackupFilePath('C:\\Users\\Sandro\\cofre.devosvault');
    expect(winValid).toEqual({
      ok: true,
      normalizedPath: 'C:\\Users\\Sandro\\cofre.devosvault',
      manifestPath: 'C:\\Users\\Sandro\\cofre.manifest.json',
    });

    expect(validateBackupFilePath('').ok).toBe(false);
    expect(validateBackupFilePath('relativo/backup.devosvault').ok).toBe(false);
    expect(validateBackupFilePath('/home/sandro/').ok).toBe(false);
    expect(validateBackupFilePath('C:\\backups\\').ok).toBe(false);
    expect(validateBackupFilePath('/home/sandro/../etc/passwd').ok).toBe(false);
    expect(validateBackupFilePath('/home/sandro/cofre\n.devosvault').ok).toBe(false);
    expect(
      validateBackupFilePath(`/${'a'.repeat(MAX_BACKUP_PATH_LENGTH)}.devosvault`).ok
    ).toBe(false);
  });

  it('formatBackupByteSize deve formatar B, KB e MB com proteção para negativos e não finitos', () => {
    expect(formatBackupByteSize(0)).toBe('0 B');
    expect(formatBackupByteSize(-512)).toBe('0 B');
    expect(formatBackupByteSize(Number.NaN)).toBe('0 B');
    expect(formatBackupByteSize(Number.POSITIVE_INFINITY)).toBe('0 B');
    expect(formatBackupByteSize(512)).toBe('512 B');
    expect(formatBackupByteSize(2048)).toBe('2.0 KB');
    expect(formatBackupByteSize(256 * 1024)).toBe('256 KB');
    expect(formatBackupByteSize(3 * 1024 * 1024)).toBe('3.00 MB');
  });

  it('resolveVaultBackupError deve classificar erros IPC, timeout, rate-limit (clamp 900s) e nunca vazar segredos', () => {
    const timeoutErr = resolveVaultBackupError(
      new NativeIpcTimeoutError('export_vault_backup_native', 30_000),
      'export'
    );
    expect(timeoutErr.kind).toBe('timeout');

    const rateLimited = resolveVaultBackupError(
      new Error('VAULT_ERR_RATE_LIMITED: aguarde 9999s antes de tentar novamente.'),
      'restore'
    );
    expect(rateLimited.kind).toBe('rate_limited');
    expect(rateLimited.retryAfterSeconds).toBe(900);

    const missingManifest = resolveVaultBackupError(
      new Error("Restauração cancelada: manifesto criptográfico '.manifest.json' não encontrado."),
      'restore'
    );
    expect(missingManifest.kind).toBe('missing_manifest');

    const invalidPath = resolveVaultBackupError(
      new Error('VAULT_ERR_INVALID_PATH: extensão inválida.'),
      'export'
    );
    expect(invalidPath.kind).toBe('invalid_path');

    const invalidCreds = resolveVaultBackupError(
      new Error('Senha mestre incorreta. Exportação de backup cancelada.'),
      'export'
    );
    expect(invalidCreds.kind).toBe('invalid_credentials');

    const lockedErr = resolveVaultBackupError(
      new IpcError(
        'Acesso negado: o cofre precisa estar desbloqueado.',
        'PERMISSION_DENIED_ERROR',
        'export_vault_backup_native'
      ),
      'export'
    );
    expect(lockedErr.kind).toBe('vault_locked');

    const uninitErr = resolveVaultBackupError(
      new Error('Cofre V2 não inicializado ou migrado.'),
      'export'
    );
    expect(uninitErr.kind).toBe('uninitialized');

    const runtimeErr = resolveVaultBackupError(
      new Error('Ambiente não suportado: exige Tauri v2.'),
      'restore'
    );
    expect(runtimeErr.kind).toBe('unsupported_runtime');

    const cryptoErr = resolveVaultBackupError(
      new IpcError('VAULT_ERR_CRYPTO: tag inválida', 'CRYPTO_ERROR', 'restore_vault_backup_native'),
      'restore'
    );
    expect(cryptoErr.kind).toBe('crypto');

    const storageErr = resolveVaultBackupError(
      new IpcError('VAULT_STORAGE_ERR: disco cheio', 'STORAGE_ERROR', 'export_vault_backup_native'),
      'export'
    );
    expect(storageErr.kind).toBe('storage');

    const secretLeak = resolveVaultBackupError(
      new Error('Crash interno contendo SegredoMuitoSensivel999!'),
      'export'
    );
    expect(secretLeak.kind).toBe('unknown');
    expect(secretLeak.message).not.toContain('SegredoMuitoSensivel999!');
  });
});

describe('Módulo 3 — Helpers de Identidade Digital Soberana (SSI / DID · ASP-ID · VCs)', () => {
  const sampleAddress = '0x71C8366420A0926793113693a740f11ee2273948';

  it('resolveEip155ChainId deve mapear redes EVM e usar Polygon PoS (137) como padrão', () => {
    expect(resolveEip155ChainId('Ethereum Mainnet')).toBe(1);
    expect(resolveEip155ChainId('BSC')).toBe(56);
    expect(resolveEip155ChainId('BNB Chain')).toBe(56);
    expect(resolveEip155ChainId('Arbitrum One')).toBe(42161);
    expect(resolveEip155ChainId('Optimism')).toBe(10);
    expect(resolveEip155ChainId('Base')).toBe(8453);
    expect(resolveEip155ChainId('Polygon Amoy')).toBe(80002);
    expect(resolveEip155ChainId('Polygon PoS')).toBe(137);
    expect(resolveEip155ChainId(undefined)).toBe(137);
  });

  it('deriveLocalPkhDid deve derivar did:pkh válido apenas para endereços EVM estritos', () => {
    expect(deriveLocalPkhDid(sampleAddress, 'Ethereum')).toBe(
      `did:pkh:eip155:1:${sampleAddress}`
    );
    expect(deriveLocalPkhDid(`  ${sampleAddress}  `, 'BNB Chain')).toBe(
      `did:pkh:eip155:56:${sampleAddress}`
    );
    expect(deriveLocalPkhDid(sampleAddress, undefined)).toBe(
      `did:pkh:eip155:137:${sampleAddress}`
    );

    expect(deriveLocalPkhDid('0x123', 'Ethereum')).toBeNull();
    expect(deriveLocalPkhDid('invalido', 'Polygon')).toBeNull();
    expect(deriveLocalPkhDid(null, 'Polygon')).toBeNull();
  });

  it('resolveSsiIdentitySummary deve respeitar lock do cofre e projetar elegibilidade PF/PJ honestamente', () => {
    // 1. Cofre trancado oculta ASP-ID e DID
    const locked = resolveSsiIdentitySummary({
      userNumber: 'BR-000042',
      personType: 'PF',
      publicWalletAddress: sampleAddress,
      publicWalletNetwork: 'Polygon',
      completenessScore: 100,
      isVaultLocked: true,
    });
    expect(locked.aspId).toBeNull();
    expect(locked.did).toBeNull();
    expect(locked.hasOfficialAspId).toBe(false);
    expect(locked.credentials).toHaveLength(3);
    expect(locked.credentials[0].status).toBe('locked');
    expect(locked.credentials[1].status).toBe('locked');
    expect(locked.credentials[2].status).toBe('upcoming');

    // 2. Cofre desbloqueado PJ completo e elegível
    const readyPj = resolveSsiIdentitySummary({
      userNumber: 'BR-000108',
      personType: 'PJ',
      publicWalletAddress: sampleAddress,
      publicWalletNetwork: 'Base',
      completenessScore: 85,
      isVaultLocked: false,
    });
    expect(readyPj.aspId).toBe('BR-000108');
    expect(readyPj.hasOfficialAspId).toBe(true);
    expect(readyPj.did).toBe(`did:pkh:eip155:8453:${sampleAddress}`);
    expect(readyPj.credentials[0].title).toContain('PJ');
    expect(readyPj.credentials[0].status).toBe('ready_for_issuance');
    expect(readyPj.credentials[1].status).toBe('ready_for_issuance');
    expect(readyPj.credentials[2].badgeLabel).toBe('Disponível em breve');

    // 3. Cofre desbloqueado PF sem ASP-ID oficial nem carteira
    const pendingPf = resolveSsiIdentitySummary({
      userNumber: '',
      personType: 'PF',
      publicWalletAddress: '',
      completenessScore: 40,
      isVaultLocked: false,
    });
    expect(pendingPf.aspId).toBeNull();
    expect(pendingPf.did).toBeNull();
    expect(pendingPf.credentials[0].title).toContain('PF');
    expect(pendingPf.credentials[0].status).toBe('pending_requirements');
    expect(pendingPf.credentials[1].status).toBe('pending_requirements');
  });
});

describe('Guarda Estática de Higiene Arquitetural e Tema (Módulos 3 e 9)', () => {
  it('deve garantir zero @edition, zero hexadecimais hardcoded e zero palette.mode === dark nos componentes de conta', () => {
    const files = [
      'src/sections/account/account-vault-backup.tsx',
      'src/sections/account/account-ssi-identity-card.tsx',
      'src/sections/account/account-change-password.tsx',
      'src/sections/account/account-general.tsx',
    ];

    for (const relPath of files) {
      const content = fs.readFileSync(path.join(process.cwd(), relPath), 'utf-8');
      expect(content, `@edition residual em ${relPath}`).not.toContain('@edition');
      expect(content, `Hex residual em ${relPath}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(content, `palette.mode === 'dark' residual em ${relPath}`).not.toMatch(
        /palette\.mode\s*===\s*['"]dark['"]/
      );
    }
  });
});
