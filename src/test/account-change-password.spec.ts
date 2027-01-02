import { it, expect, describe } from 'vitest';

import { IpcError } from 'src/platform/tauri/contracts/ipc-errors';
import { NativeIpcTimeoutError } from 'src/platform/tauri/core/invoke';

import {
  countUtf8Bytes,
  countCharacters,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  ChangePasswordSchema,
  MAX_PASSWORD_UTF8_BYTES,
  evaluatePasswordStrength,
  hasAsciiControlCharacters,
  resolvePasswordRotationError,
  hasMarginalWhitespaceOrInvisible,
} from 'src/sections/account/account-change-password';

describe('AccountChangePassword — Validação, Entropia NIST SP 800-63B e Blindagem IPC', () => {
  it('deve calcular corretamente a quantidade de caracteres escalares Unicode e bytes UTF-8', () => {
    expect(countCharacters('senhaSimples123')).toBe(15);
    expect(countUtf8Bytes('senhaSimples123')).toBe(15);

    expect(countCharacters('frase com espaço')).toBe(16);
    expect(countUtf8Bytes('frase com espaço')).toBe(17); // 'ç' ocupa 2 bytes UTF-8

    // Emoji surrogate pair = 1 code point Unicode e 4 bytes UTF-8
    expect(countCharacters('segurança🔐2026!')).toBe(15);
    expect(countUtf8Bytes('🔐')).toBe(4);
    expect(countUtf8Bytes('🔐'.repeat(128))).toBe(MAX_PASSWORD_UTF8_BYTES);
  });

  it('deve rejeitar currentPassword vazia ou acima de 128 caracteres', () => {
    const emptyCurrent = ChangePasswordSchema.safeParse({
      currentPassword: '',
      newPassword: 'MinhaSenhaSeguraCom15Chars!',
      confirmNewPassword: 'MinhaSenhaSeguraCom15Chars!',
    });
    expect(emptyCurrent.success).toBe(false);
    if (!emptyCurrent.success) {
      expect(emptyCurrent.error.issues.some((i) => i.path[0] === 'currentPassword')).toBe(true);
    }

    const oversizedCurrent = ChangePasswordSchema.safeParse({
      currentPassword: 'x'.repeat(MAX_PASSWORD_LENGTH + 1),
      newPassword: 'MinhaSenhaSeguraCom15Chars!',
      confirmNewPassword: 'MinhaSenhaSeguraCom15Chars!',
    });
    expect(oversizedCurrent.success).toBe(false);
    if (!oversizedCurrent.success) {
      expect(oversizedCurrent.error.issues.some((i) => i.path[0] === 'currentPassword')).toBe(true);
    }
  });

  it('deve rejeitar nova senha com menos de 15 caracteres', () => {
    const result = ChangePasswordSchema.safeParse({
      currentPassword: 'SenhaAtualValida123!',
      newPassword: 'Curta12345678', // 13 chars
      confirmNewPassword: 'Curta12345678',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const pwdIssue = result.error.issues.find((i) => i.path[0] === 'newPassword');
      expect(pwdIssue).toBeDefined();
      expect(pwdIssue?.message).toContain(`pelo menos ${MIN_PASSWORD_LENGTH} caracteres`);
    }
  });

  it('deve rejeitar nova senha acima de 128 caracteres e aceitar até 512 bytes UTF-8 exatos', () => {
    const oversized = 'a'.repeat(MAX_PASSWORD_LENGTH + 1);
    const rejected = ChangePasswordSchema.safeParse({
      currentPassword: 'SenhaAtualValida123!',
      newPassword: oversized,
      confirmNewPassword: oversized,
    });

    expect(rejected.success).toBe(false);
    if (!rejected.success) {
      const pwdIssue = rejected.error.issues.find((i) => i.path[0] === 'newPassword');
      expect(pwdIssue).toBeDefined();
      expect(pwdIssue?.message).toContain(`não pode ultrapassar ${MAX_PASSWORD_LENGTH} caracteres`);
    }

    // 128 emojis = 128 code points e exatamente 512 bytes UTF-8
    const maxUtf8EmojiPwd = '🔐'.repeat(128);
    const acceptedMaxBytes = ChangePasswordSchema.safeParse({
      currentPassword: 'SenhaAtualValida123!',
      newPassword: maxUtf8EmojiPwd,
      confirmNewPassword: maxUtf8EmojiPwd,
    });
    expect(acceptedMaxBytes.success).toBe(true);

    const exceededEmojiPwd = '🔐'.repeat(129);
    const rejectedMaxBytes = ChangePasswordSchema.safeParse({
      currentPassword: 'SenhaAtualValida123!',
      newPassword: exceededEmojiPwd,
      confirmNewPassword: exceededEmojiPwd,
    });
    expect(rejectedMaxBytes.success).toBe(false);
  });

  it('deve rejeitar espaços e caracteres invisíveis nas extremidades preservando espaços internos', () => {
    const marginalSamples = [
      ' FraseSenhaSeguraCom15Chars!',
      'FraseSenhaSeguraCom15Chars! ',
      '\u00A0FraseSenhaSeguraCom15Chars!',
      'FraseSenhaSeguraCom15Chars!\u200B',
      '\uFEFFFraseSenhaSeguraCom15Chars!',
      'FraseSenhaSeguraCom15Chars!\u200C',
      '\u200DFraseSenhaSeguraCom15Chars!',
      'FraseSenhaSeguraCom15Chars!\u2060',
    ];

    for (const sample of marginalSamples) {
      expect(hasMarginalWhitespaceOrInvisible(sample)).toBe(true);
      const parsed = ChangePasswordSchema.safeParse({
        currentPassword: 'SenhaAtualValida123!',
        newPassword: sample,
        confirmNewPassword: sample,
      });
      expect(parsed.success).toBe(false);
    }

    expect(hasMarginalWhitespaceOrInvisible('Frase Interna Limpa 2026!')).toBe(false);
  });

  it('deve rejeitar caracteres de controle ASCII (ex.: quebra de linha e NUL)', () => {
    const controlSamples = [
      'FraseSenhaSegura\nComQuebra15!',
      'FraseSenhaSegura\rComRetorno15!',
      'FraseSenhaSegura\tComTabulacao!',
      'FraseSenhaSegura\u0000ComNulo15!',
      'FraseSenhaSegura\u007FComDel15!',
    ];

    for (const sample of controlSamples) {
      expect(hasAsciiControlCharacters(sample)).toBe(true);
      const parsed = ChangePasswordSchema.safeParse({
        currentPassword: 'SenhaAtualValida123!',
        newPassword: sample,
        confirmNewPassword: sample,
      });
      expect(parsed.success).toBe(false);
    }

    expect(hasAsciiControlCharacters('Frase de Acesso Institucional 🛡️ 2026')).toBe(false);
  });

  it('deve aceitar frases-senha longas com espaços internos e Unicode (15, 64 e 128 caracteres)', () => {
    const validSamples = [
      'NovaFraseSenhaCom15!',
      'Esta e uma frase-senha extremamente segura recomendada pelo NIST64!',
      'Frase de Acesso Institucional com Proteção 🛡️ 2026',
      'a'.repeat(128),
    ];

    for (const pwd of validSamples) {
      const result = ChangePasswordSchema.safeParse({
        currentPassword: 'SenhaAtualValida123!',
        newPassword: pwd,
        confirmNewPassword: pwd,
      });
      expect(result.success).toBe(true);
    }
  });

  it('deve rejeitar senha idêntica à atual e confirmação divergente', () => {
    const samePwd = 'MesmaSenhaUtilizadaAnteriormente123!';
    const sameResult = ChangePasswordSchema.safeParse({
      currentPassword: samePwd,
      newPassword: samePwd,
      confirmNewPassword: samePwd,
    });

    expect(sameResult.success).toBe(false);
    if (!sameResult.success) {
      const issue = sameResult.error.issues.find((i) => i.path[0] === 'newPassword');
      expect(issue?.message).toContain('deve ser diferente da senha atual');
    }

    const mismatchResult = ChangePasswordSchema.safeParse({
      currentPassword: 'SenhaAtualValida123!',
      newPassword: 'NovaSenhaUltraSegura15!',
      confirmNewPassword: 'OutraSenhaNaoCoincidente15!',
    });

    expect(mismatchResult.success).toBe(false);
    if (!mismatchResult.success) {
      const issue = mismatchResult.error.issues.find((i) => i.path[0] === 'confirmNewPassword');
      expect(issue?.message).toContain('não coincidem');
    }
  });

  it('evaluatePasswordStrength deve classificar faixas de comprimento NIST SP 800-63B e anomalias', () => {
    expect(evaluatePasswordStrength('').level).toBe('empty');
    expect(evaluatePasswordStrength('Curta123').level).toBe('weak');

    const marginal = evaluatePasswordStrength(' FraseComEspacoNoInicio123 ');
    expect(marginal.level).toBe('weak');
    expect(marginal.hasMarginalWhitespace).toBe(true);

    const control = evaluatePasswordStrength('FraseComControle\nInterno123');
    expect(control.level).toBe('weak');
    expect(control.hasControlChars).toBe(true);

    const exceeded = evaluatePasswordStrength('x'.repeat(129));
    expect(exceeded.level).toBe('weak');
    expect(exceeded.exceedsLimit).toBe(true);

    expect(evaluatePasswordStrength('a'.repeat(15)).level).toBe('adequate');
    expect(evaluatePasswordStrength('a'.repeat(22)).level).toBe('strong');
    expect(evaluatePasswordStrength('a'.repeat(32)).level).toBe('institutional');
  });

  it('resolvePasswordRotationError deve mapear erros nativos com precisão, aplicar clamp de rate-limit e jamais vazar segredos', () => {
    // 1. Rate-limit com extração de segundos
    const rateLimited = resolvePasswordRotationError(
      new Error('VAULT_ERR_RATE_LIMITED: aguarde 45s antes de tentar novamente.')
    );
    expect(rateLimited.kind).toBe('rate_limited');
    expect(rateLimited.retryAfterSeconds).toBe(45);
    expect(rateLimited.message).toContain('45s');

    // Clamp máximo de 900s
    const clampedRateLimit = resolvePasswordRotationError(
      'VAULT_ERR_RATE_LIMITED: aguarde 99999s antes de tentar novamente.'
    );
    expect(clampedRateLimit.kind).toBe('rate_limited');
    expect(clampedRateLimit.retryAfterSeconds).toBe(900);

    // 2. Credenciais inválidas
    const invalidCreds = resolvePasswordRotationError(new Error('Senha mestre atual incorreta.'));
    expect(invalidCreds.kind).toBe('invalid_credentials');

    // 3. Whitespace marginal / tamanho inválido
    const marginalErr = resolvePasswordRotationError(
      new Error('VAULT_ERR_MARGINAL_WHITESPACE: espaços no início ou no fim.')
    );
    expect(marginalErr.kind).toBe('validation');

    // 4. Cofre bloqueado (IpcError e texto)
    const lockedErr = resolvePasswordRotationError(
      new IpcError(
        'Acesso negado: o cofre precisa estar desbloqueado.',
        'PERMISSION_DENIED_ERROR',
        'rotate_vault_password'
      )
    );
    expect(lockedErr.kind).toBe('vault_locked');

    // 5. Timeout IPC nativo
    const timeoutErr = resolvePasswordRotationError(
      new NativeIpcTimeoutError('rotate_vault_password', 30_000)
    );
    expect(timeoutErr.kind).toBe('timeout');

    // 6. Falha de armazenamento SQLite
    const storageErr = resolvePasswordRotationError(
      new IpcError('VAULT_STORAGE_ERR: Falha ao atualizar cabeçalho.', 'STORAGE_ERROR')
    );
    expect(storageErr.kind).toBe('storage');

    // 7. Erro inesperado contendo material sensível jamais vaza na mensagem final
    const rawSecretLeak = new Error('Unexpected crash with SuperSensitivePassphrase999!');
    const unknownErr = resolvePasswordRotationError(rawSecretLeak);
    expect(unknownErr.kind).toBe('unknown');
    expect(unknownErr.message).not.toContain('SuperSensitivePassphrase999!');
  });
});
