import type {
  RecoveryWordCheck,
  ConfirmRecoveryKeyResponse,
  GenerateRecoveryKeyResponse,
  BeginRecoveryRotationResponse,
  CancelRecoveryRotationResponse,
  ConfirmRecoveryRotationResponse,
} from '../storage/contracts/storage-contracts';
import type {
  VaultStatus,
  UnlockVaultPayload,
  ExportVaultBackupPayload,
  InitMasterPasswordPayload,
  RestoreVaultBackupPayload,
  VaultBackupNativeResponse,
  RotateVaultPasswordPayload,
  ExportAuthorizedSecretPayload,
} from '../contracts/vault-contracts';

import { invokeNative } from '../core/invoke';

/**
 * Ponte de comunicação entre o frontend e os comandos nativos do cofre.
 *
 * A implementação delega as operações ao invokeNative, mantendo
 * a comunicação IPC centralizada e as responsabilidades de segurança,
 * persistência e criptografia no backend Rust.
 */
export const VaultBridge = {
  /**
   * Consulta o estado atual do cofre (se já foi inicializado,
   * se está desbloqueado e a contagem de carteiras).
   *
   * @returns Estado do cofre conforme o contrato VaultStatus.
   */
  async getStatus(): Promise<VaultStatus> {
    return invokeNative<VaultStatus>('get_vault_status');
  },

  /**
   * Inicializa a senha mestre do cofre DevOS.
   *
   * A validação definitiva da senha e a inicialização do cofre
   * são responsabilidades do comando nativo.
   *
   * @param masterPassword Senha mestre fornecida pelo usuário.
   * @returns true quando o cofre for inicializado com sucesso.
   */
  async initMasterPassword(masterPassword: string): Promise<boolean> {
    const payload: InitMasterPasswordPayload = {
      masterPassword,
    };
    return invokeNative<boolean>('init_master_password', { ...payload });
  },

  /**
   * Solicita ao backend a validação da senha mestre e o desbloqueio
   * da sessão do cofre.
   *
   * @param masterPassword Senha mestre fornecida pelo usuário.
   * @returns true se a senha for válida e a sessão for desbloqueada.
   */
  async unlock(masterPassword: string): Promise<boolean> {
    const payload: UnlockVaultPayload = {
      masterPassword,
    };
    return invokeNative<boolean>('unlock_vault', { ...payload });
  },

  /**
   * Solicita o bloqueio imediato da sessão do cofre no backend Rust.
   *
   * @returns true quando a sessão for descarregada da memória.
   */
  async lock(): Promise<boolean> {
    return invokeNative<boolean>('lock_vault');
  },

  /**
   * Solicita a exportação autorizada de um segredo do cofre.
   *
   * O backend valida a senha mestre e a autorização antes de descriptografar.
   * O consumidor deve evitar registrar ou reter desnecessariamente o segredo.
   *
   * @param masterPassword Senha mestre utilizada na autorização.
   * @param vaultId Identificador do cofre cujo segredo será exportado.
   * @returns Segredo autorizado em formato textual.
   */
  async exportAuthorizedSecret(
    masterPassword: string,
    vaultId: string
  ): Promise<string> {
    const payload: ExportAuthorizedSecretPayload = {
      masterPassword,
      vaultId,
    };
    return invokeNative<string>('export_authorized_secret', { ...payload });
  },

  /**
   * Solicita a exportação de um backup atômico e criptografado (`.devosvault` + `.manifest.json`)
   * selecionando o destino exclusivamente via diálogo nativo no backend Rust.
   *
   * @param masterPassword Senha mestre exigida pelo comando nativo.
   * @returns Resposta estruturada indicando sucesso/bytes ou cancelamento pelo usuário.
   */
  async exportBackup(masterPassword: string): Promise<VaultBackupNativeResponse> {
    const payload: ExportVaultBackupPayload = {
      masterPassword,
    };
    return invokeNative<VaultBackupNativeResponse>('export_vault_backup_native', { ...payload });
  },

  /**
   * Solicita a restauração do cofre a partir de um backup `.devosvault` selecionado
   * e confirmado via diálogo nativo no backend Rust.
   *
   * @param masterPassword Senha mestre exigida pelo comando nativo.
   * @param backupPassword Senha opcional do backup quando distinta (Fase 1A+).
   * @returns Resposta estruturada indicando sucesso ou cancelamento pelo usuário.
   */
  async restoreBackup(
    masterPassword: string,
    backupPassword?: string
  ): Promise<VaultBackupNativeResponse> {
    const payload: RestoreVaultBackupPayload = {
      masterPassword,
      ...(backupPassword !== undefined ? { backupPassword } : {}),
    };
    return invokeNative<VaultBackupNativeResponse>('restore_vault_backup_native', { ...payload });
  },

  /**
   * Solicita a rotação da senha mestre do cofre V2 reempacotando a DEK.
   *
   * @param currentPassword Senha mestre atual.
   * @param newPassword Nova senha mestre (mínimo de 12 caracteres no backend).
   * @returns true quando a senha mestre for rotacionada com sucesso.
   */
  async rotatePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<boolean> {
    const payload: RotateVaultPasswordPayload = {
      currentPassword,
      newPassword,
    };
    return invokeNative<boolean>('rotate_vault_password', { ...payload });
  },

  // --------------------------------------------------------------------
  // Fase 2 — Storage Recovery Key (24 palavras isoladas na SMK — Node)
  // --------------------------------------------------------------------

  async generateStorageRecoveryKey(
    masterPassword: string
  ): Promise<GenerateRecoveryKeyResponse> {
    return invokeNative<GenerateRecoveryKeyResponse>('vault_generate_storage_recovery_key', {
      masterPassword,
    });
  },

  async confirmStorageRecoveryKey(
    sessionId: string,
    wordChecks: RecoveryWordCheck[]
  ): Promise<ConfirmRecoveryKeyResponse> {
    return invokeNative<ConfirmRecoveryKeyResponse>('vault_confirm_storage_recovery_key', {
      sessionId,
      wordChecks,
    });
  },

  async beginRecoveryKeyRotation(
    masterPassword: string
  ): Promise<BeginRecoveryRotationResponse> {
    return invokeNative<BeginRecoveryRotationResponse>('vault_begin_recovery_key_rotation', {
      masterPassword,
    });
  },

  async confirmRecoveryKeyRotation(
    rotationId: string,
    wordChecks: RecoveryWordCheck[]
  ): Promise<ConfirmRecoveryRotationResponse> {
    return invokeNative<ConfirmRecoveryRotationResponse>('vault_confirm_recovery_key_rotation', {
      rotationId,
      wordChecks,
    });
  },

  async cancelRecoveryKeyRotation(
    rotationId: string
  ): Promise<CancelRecoveryRotationResponse> {
    return invokeNative<CancelRecoveryRotationResponse>('vault_cancel_recovery_key_rotation', {
      rotationId,
    });
  },
};
