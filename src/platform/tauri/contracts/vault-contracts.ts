/**
 * Contratos IPC do domínio do cofre criptográfico DevOS.
 *
 * Os formatos definidos neste arquivo devem permanecer sincronizados
 * com os comandos e as estruturas serializadas em:
 *
 * src-tauri/src/commands/vault_commands.rs
 *
 * Observação:
 * As interfaces TypeScript fornecem verificação estática, mas não
 * validam automaticamente os dados recebidos em tempo de execução.
 */

/**
 * Estado atual do cofre criptográfico.
 *
 * Os nomes das propriedades correspondem exatamente ao formato
 * serializado pelo backend Rust (snake_case por padrão do Serde).
 */
export interface VaultStatus {
  /** Indica se o cofre já foi inicializado. */
  is_initialized: boolean;

  /** Indica se o cofre está atualmente desbloqueado. */
  is_unlocked: boolean;

  /** Quantidade de carteiras associadas à DAO. */
  dao_wallets_count: number;

  /** Quantidade de carteiras associadas aos clientes. */
  client_wallets_count: number;
}

/**
 * Dados necessários para inicializar a senha mestre do cofre.
 *
 * A senha é um dado sensível e não deve ser incluída em logs,
 * mensagens de diagnóstico ou armazenamento desnecessário.
 */
export interface InitMasterPasswordPayload {
  /** Senha mestre fornecida pelo usuário. */
  masterPassword: string;
}

/**
 * Dados necessários para solicitar o desbloqueio do cofre.
 */
export interface UnlockVaultPayload {
  /** Senha mestre fornecida pelo usuário. */
  masterPassword: string;
}

/**
 * Dados necessários para solicitar a exportação autorizada
 * de um segredo pertencente a um cofre específico.
 */
export interface ExportAuthorizedSecretPayload {
  /** Senha mestre utilizada na autorização da operação. */
  masterPassword: string;

  /** Identificador do cofre cujo segredo será exportado. */
  vaultId: string;
}

/**
 * Dados necessários para solicitar a exportação de um backup
 * criptografado (`.devosvault` + `.manifest.json`) via diálogo nativo no Rust.
 */
export interface ExportVaultBackupPayload {
  /** Senha mestre exigida pela operação nativa. */
  masterPassword: string;
}

/**
 * Dados necessários para solicitar a restauração do cofre
 * a partir de um backup selecionado via diálogo nativo no Rust.
 */
export interface RestoreVaultBackupPayload {
  /** Senha mestre do cofre atual exigida pela operação nativa. */
  masterPassword: string;

  /** Senha opcional do backup quando distinta da senha atual (Fase 1A+). */
  backupPassword?: string;
}

/**
 * Resposta estruturada dos comandos `export_vault_backup_native` e `restore_vault_backup_native`.
 */
export interface VaultBackupNativeResponse {
  /** Verdadeiro quando o usuário cancelou o diálogo nativo de arquivo ou confirmação. */
  cancelled?: boolean;

  /** Indica conclusão bem-sucedida da exportação ou restauração. */
  ok?: boolean;

  /** Tamanho total em bytes do arquivo `.devosvault` exportado. */
  bytes?: number;
}

/**
 * Dados necessários para rotacionar a senha mestre do cofre local.
 */
export interface RotateVaultPasswordPayload {
  /** Senha mestre atual do cofre. */
  currentPassword: string;

  /** Nova senha mestre a ser configurada. */
  newPassword: string;
}
