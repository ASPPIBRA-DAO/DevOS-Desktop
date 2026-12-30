use std::fmt::Display;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::State;
use zeroize::Zeroizing;

use super::step_up::{MaintenanceLock, SecretString, StepUpLimiter};
use crate::modules::vault::access_control::{
    AccessControlError, VaultHeaderV2, VaultSession, VaultStatus,
};
use crate::modules::vault::encryption::{
    AadDomain, AeadEnvelope, Subkeys, VaultCrypto, WalletTargetTag, WrappedDekEnvelope,
};
use crate::modules::wallets::creation_session::GLOBAL_CREATION_STORE;
use crate::storage::local_database::{LocalDatabase, StorageError};

// ----------------------------------------------------------------------
// Tratamento centralizado de erros
// ----------------------------------------------------------------------

/// Registra o erro técnico internamente e retorna uma mensagem
/// controlada para a interface IPC.
///
/// Não registrar senhas, segredos decifrados ou outros dados sensíveis.
pub(crate) fn map_storage_error(
    operation: &'static str,
    error: impl Display,
    public_message: &'static str,
) -> String {
    log::error!("[Vault Security] {}: {}", operation, error);
    public_message.to_string()
}

// ----------------------------------------------------------------------
// Validação de entradas
// ----------------------------------------------------------------------

/// Valida o tamanho de uma senha mestre sem modificar seu conteúdo.
///
/// O limite de bytes é verificado antes de contar caracteres para evitar
/// percorrer uma string excessivamente grande.
pub(crate) fn validate_master_password_size(password: &str) -> Result<usize, String> {
    if password.is_empty() {
        return Err("A senha mestre é obrigatória.".to_string());
    }

    if password.len() > 512 {
        return Err(
            "VAULT_ERR_INVALID_LENGTH: A senha mestre não pode exceder 128 caracteres.".to_string(),
        );
    }

    let char_count = password.chars().count();
    if char_count > 128 {
        return Err(
            "VAULT_ERR_INVALID_LENGTH: A senha mestre não pode exceder 128 caracteres.".to_string(),
        );
    }

    Ok(char_count)
}

/// Rejeita espaços e caracteres invisíveis nas extremidades da senha.
fn is_marginal_whitespace_or_invisible(c: char) -> bool {
    c.is_whitespace() || c == '\u{FEFF}' || c == '\u{200B}' || c == '\u{00A0}'
}

/// Valida os requisitos da senha durante a inicialização ou rotação.
fn validate_setup_password(password: &str) -> Result<(), String> {
    let char_count = validate_master_password_size(password)?;

    if char_count < 12 {
        return Err(
            "VAULT_ERR_INVALID_LENGTH: A senha mestre deve possuir pelo menos 12 caracteres para garantir a segurança criptográfica institucional.".to_string(),
        );
    }

    let starts_with_whitespace = password
        .chars()
        .next()
        .map(is_marginal_whitespace_or_invisible)
        .unwrap_or(false);

    let ends_with_whitespace = password
        .chars()
        .last()
        .map(is_marginal_whitespace_or_invisible)
        .unwrap_or(false);

    if starts_with_whitespace || ends_with_whitespace {
        return Err(
            "VAULT_ERR_MARGINAL_WHITESPACE: A senha mestre não pode conter espaços, quebras de linha ou caracteres invisíveis no início ou no fim.".to_string(),
        );
    }

    Ok(())
}

/// Valida identificador de cofre (`vault_id`).
fn validate_vault_id(id: &str) -> Result<(), String> {
    let ok = !id.is_empty()
        && id.len() <= 128
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    ok.then_some(())
        .ok_or_else(|| "VAULT_ERR_INVALID_ID: Identificador de cofre inválido.".to_string())
}

/// Converte um caminho fornecido pelo chamador em PathBuf,
/// rejeitando entradas vazias ou contendo apenas espaços.
fn parse_non_empty_path(raw_path: String, purpose: &'static str) -> Result<PathBuf, String> {
    if raw_path.trim().is_empty() {
        return Err(format!(
            "VAULT_ERR_INVALID_PATH: O caminho de {} não foi informado.",
            purpose
        ));
    }

    Ok(PathBuf::from(raw_path))
}

/// Verifica a senha mestre contra o cabeçalho V2 (ou V1 legado).
pub(crate) fn verify_vault_password(
    db: &LocalDatabase,
    master_password: &str,
) -> Result<bool, String> {
    if let Some(h2) = db.get_header_v2().map_err(|e| {
        map_storage_error(
            "Falha ao ler cabeçalho V2 para verificação de senha",
            e,
            "VAULT_STORAGE_ERR: Falha ao consultar o cofre.",
        )
    })? {
        return Ok(h2.unlock(master_password, "devos-desktop").is_ok());
    }
    if let Some(h1) = db.get_header().map_err(|e| {
        map_storage_error(
            "Falha ao ler cabeçalho V1 para verificação de senha",
            e,
            "VAULT_STORAGE_ERR: Falha ao consultar o cofre.",
        )
    })? {
        return Ok(h1.verify_password(master_password));
    }
    Err("Cofre não inicializado.".to_string())
}

/// Valida o manifesto AEAD V2 e o cabeçalho V2 diretamente sobre a cópia privada `staged_db`,
/// sem nunca reabrir o arquivo original (anti-TOCTOU) e sem permitir downgrade silencioso V1.
/// Formato de arquivo de backup integralmente criptografado (V3 / AEAD).
///
/// O snapshot SQLite completo é cifrado com `Subkeys::derive_backup_key(dek)` e
/// `AadDomain::BackupPayload { timestamp }`, garantindo que nem metadados nem PII
/// existam em texto claro no arquivo exportado.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct EncryptedBackupArchive {
    version: u32,
    timestamp: i64,
    vault_scope: String,
    wrapped_dek: WrappedDekEnvelope,
    sqlite_sha256: String,
    sqlite_bytes_len: u64,
    encrypted_sqlite: AeadEnvelope,
}

fn compute_bytes_sha256(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

/// Valida o arquivo de backup criptografado V3 + manifesto AEAD obrigatório e retorna
/// `(decrypted_sqlite, source_dek)` autenticados.
fn verify_and_decrypt_staged_backup_v3_with_dek(
    staged_archive: &Path,
    manifest_path: &Path,
    backup_password: &str,
) -> Result<(Zeroizing<Vec<u8>>, Zeroizing<[u8; 32]>), String> {
    if !manifest_path.is_file() {
        return Err(
            "Restauração cancelada: manifesto criptográfico '.manifest.json' obrigatório não encontrado."
                .to_string(),
        );
    }

    let staged_archive_bytes = std::fs::read(staged_archive).map_err(|e| {
        map_storage_error(
            "Falha ao ler arquivo staged de backup",
            e,
            "VAULT_STORAGE_ERR: Arquivo de backup inválido ou inacessível.",
        )
    })?;
    let staged_file_len = staged_archive_bytes.len() as u64;
    let computed_archive_sha256 = compute_bytes_sha256(&staged_archive_bytes);

    let archive: EncryptedBackupArchive =
        serde_json::from_slice(&staged_archive_bytes).map_err(|_| {
            "Restauração cancelada: o arquivo de backup não está no formato criptografado V3."
                .to_string()
        })?;

    if archive.version != 3 || archive.vault_scope != "devos-desktop" {
        return Err(
            "Restauração cancelada: versão ou escopo do backup criptografado incompatível."
                .to_string(),
        );
    }

    let manifest_json = std::fs::read_to_string(manifest_path).map_err(|e| {
        map_storage_error(
            "Falha ao ler manifesto de backup",
            e,
            "VAULT_STORAGE_ERR: Falha ao ler manifesto de backup.",
        )
    })?;

    let wrapper: serde_json::Value = serde_json::from_str(&manifest_json)
        .map_err(|_| "Formato de manifesto corrompido ou ilegível.".to_string())?;

    let (manifest_ts, env) = if let (Some(ts), Some(env_val)) = (
        wrapper.get("timestamp").and_then(|v| v.as_i64()),
        wrapper.get("envelope"),
    ) {
        let env: AeadEnvelope = serde_json::from_value(env_val.clone())
            .map_err(|_| "Envelope criptográfico inválido no manifesto.".to_string())?;
        (ts, env)
    } else {
        return Err(
            "Manifesto inválido: campos 'timestamp' e 'envelope' obrigatórios.".to_string(),
        );
    };

    let h2 = VaultHeaderV2 {
        version: 2,
        wrapped_dek: archive.wrapped_dek,
        created_at: String::new(),
    };

    let source_dek = h2
        .unlock(backup_password, "devos-desktop")
        .map_err(|_| "Senha mestre incorreta para decifragem do backup.".to_string())?;

    let manifest_payload = VaultCrypto::unseal_backup_payload(&source_dek, manifest_ts, &env)
        .map_err(|_| "Falha na autenticação simétrica do manifesto AEAD.".to_string())?;

    let manifest_val: serde_json::Value = serde_json::from_slice(&manifest_payload)
        .map_err(|_| "Payload corrompido no manifesto de backup.".to_string())?;

    let expected_archive_sha256 = manifest_val
        .get("archive_sha256")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Manifesto inválido: campo 'archive_sha256' ausente.".to_string())?;

    if expected_archive_sha256 != computed_archive_sha256 {
        return Err(
            "Falha de integridade: o hash SHA-256 do arquivo de backup não confere com o manifesto autenticado."
                .to_string(),
        );
    }

    let expected_bytes = manifest_val
        .get("file_bytes")
        .and_then(|v| v.as_u64())
        .ok_or_else(|| "Manifesto inválido: campo 'file_bytes' ausente.".to_string())?;

    if expected_bytes != staged_file_len {
        return Err(
            "Falha de integridade: o tamanho do arquivo de backup não confere com o manifesto autenticado."
                .to_string(),
        );
    }

    let expected_sqlite_sha256 = manifest_val
        .get("sqlite_sha256")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Manifesto inválido: campo 'sqlite_sha256' ausente.".to_string())?;

    if expected_sqlite_sha256 != archive.sqlite_sha256 {
        return Err(
            "Falha de integridade: divergência de hash SQLite entre arquivo e manifesto."
                .to_string(),
        );
    }

    let decrypted_sqlite = VaultCrypto::unseal_backup_payload(
        &source_dek,
        archive.timestamp,
        &archive.encrypted_sqlite,
    )
    .map_err(|_| "Falha na decifragem AEAD do snapshot SQLite do backup.".to_string())?;

    if decrypted_sqlite.len() as u64 != archive.sqlite_bytes_len {
        return Err(
            "Falha de integridade: tamanho do snapshot SQLite decifrado não confere.".to_string(),
        );
    }

    if compute_bytes_sha256(&decrypted_sqlite) != archive.sqlite_sha256 {
        return Err(
            "Falha de integridade: hash SHA-256 do snapshot SQLite decifrado não confere."
                .to_string(),
        );
    }

    Ok((decrypted_sqlite, source_dek))
}

fn verify_sqlite_has_v2_header(staged_sqlite: &Path) -> Result<(), String> {
    let temp_conn = rusqlite::Connection::open_with_flags(
        staged_sqlite,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|e| {
        map_storage_error(
            "Falha ao abrir cópia staged do backup",
            e,
            "VAULT_STORAGE_ERR: Arquivo de backup inválido ou corrompido.",
        )
    })?;

    let has_v2_table: bool = temp_conn
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='vault_header_v2'",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map_err(|e| {
            map_storage_error(
                "Falha ao inspecionar tabela vault_header_v2 no backup",
                e,
                "VAULT_STORAGE_ERR: Arquivo de backup inválido ou corrompido.",
            )
        })?
        > 0;

    if !has_v2_table {
        return Err(
            "Restauração cancelada: o arquivo de backup não possui cabeçalho V2 autenticado (downgrade V1 bloqueado)."
                .to_string(),
        );
    }

    Ok(())
}

// ----------------------------------------------------------------------
// Consulta do estado do cofre
// ----------------------------------------------------------------------

#[tauri::command]
pub fn get_vault_status(
    db: State<'_, LocalDatabase>,
    session: State<'_, VaultSession>,
) -> Result<VaultStatus, String> {
    let is_unlocked = session.is_unlocked();

    db.get_status(is_unlocked).map_err(|error| {
        map_storage_error(
            "Falha ao consultar o estado do cofre",
            error,
            "VAULT_STORAGE_ERR: Falha de acesso ao armazenamento seguro local.",
        )
    })
}

// ----------------------------------------------------------------------
// Inicialização do cofre
// ----------------------------------------------------------------------

#[tauri::command]
pub async fn init_master_password(
    app: tauri::AppHandle,
    db: State<'_, LocalDatabase>,
    session: State<'_, VaultSession>,
    maintenance: State<'_, MaintenanceLock>,
    master_password: String,
) -> Result<bool, String> {
    use tauri::Manager;

    {
        let master_password = Zeroizing::new(master_password);
        validate_setup_password(&master_password)?;

        let _m = maintenance
            .0
            .lock()
            .map_err(|_| "VAULT_ERR_INTERNAL: Falha ao adquirir lock de manutenção.".to_string())?;

        let is_v2_init = db
            .get_header_v2()
            .map_err(|error| {
                map_storage_error(
                    "Falha ao consultar a inicialização do cofre",
                    error,
                    "VAULT_ERR_STORAGE: Não foi possível consultar o estado do cofre.",
                )
            })?
            .is_some();

        let is_v1_init = db
            .get_header()
            .map_err(|error| {
                map_storage_error(
                    "Falha ao consultar a inicialização do cofre",
                    error,
                    "VAULT_ERR_STORAGE: Não foi possível consultar o estado do cofre.",
                )
            })?
            .is_some();

        if is_v2_init || is_v1_init {
            return Err(
                "VAULT_ERR_ALREADY_INITIALIZED: O cofre já foi inicializado anteriormente."
                    .to_string(),
            );
        }

        let (header_v2, dek) =
            VaultHeaderV2::init(&master_password, "devos-desktop").map_err(|error| {
                map_storage_error(
                    "Falha ao construir o cabeçalho criptográfico V2",
                    error,
                    "VAULT_ERR_CRYPTO: Falha ao preparar os dados criptográficos do cofre.",
                )
            })?;

        db.save_header_v2(&header_v2).map_err(|error| match error {
            StorageError::AlreadyInitialized => {
                "VAULT_ERR_ALREADY_INITIALIZED: O cofre já foi inicializado anteriormente."
                    .to_string()
            }
            other => map_storage_error(
                "Falha ao persistir a inicialização do cofre",
                other,
                "VAULT_ERR_STORAGE: Não foi possível persistir o cofre no armazenamento seguro.",
            ),
        })?;

        let epoch = session.current_epoch();
        session
            .unlock_with_dek(epoch, zeroize::Zeroizing::new(*dek))
            .map_err(|e| e.to_string())?;
    }

    if let Some(storage_rt) = app.try_state::<crate::modules::storage_manager::StorageRuntime>() {
        storage_rt
            .unlock_from_vault_session(std::sync::Arc::new((*session).clone()))
            .await?;
    }

    Ok(true)
}

// ----------------------------------------------------------------------
// Desbloqueio do cofre
// ----------------------------------------------------------------------

#[tauri::command]
pub async fn unlock_vault(
    app: tauri::AppHandle,
    db: State<'_, LocalDatabase>,
    session: State<'_, VaultSession>,
    maintenance: State<'_, MaintenanceLock>,
    limiter: State<'_, StepUpLimiter>,
    master_password: String,
) -> Result<bool, String> {
    use tauri::Manager;

    {
        let master_password = Zeroizing::new(master_password);
        validate_master_password_size(&master_password)?;

        let _m = maintenance
            .0
            .lock()
            .map_err(|_| "VAULT_ERR_INTERNAL: Falha ao adquirir lock de manutenção.".to_string())?;

        let epoch_at_start = session.current_epoch();

        let header_v2 = db.get_header_v2().map_err(|error| {
            map_storage_error(
                "Falha ao ler cabeçalho V2",
                error,
                "VAULT_STORAGE_ERR: Falha ao ler o cabeçalho do cofre.",
            )
        })?;

        if let Some(h2) = header_v2 {
            let dek = limiter.verify_with("Senha mestre incorreta.", || {
                Ok(h2.unlock(&master_password, "devos-desktop").ok())
            })?;

            session
                .unlock_with_dek(epoch_at_start, dek)
                .map_err(|error| format!("Falha ao desbloquear sessão: {}", error))?;
        } else {
            let header_v1 = db
                .get_header()
                .map_err(|error| {
                    map_storage_error(
                        "Falha ao ler cabeçalho V1",
                        error,
                        "VAULT_STORAGE_ERR: Falha ao ler o cabeçalho do cofre.",
                    )
                })?
                .ok_or_else(|| {
                    "Cofre não inicializado. Crie a senha mestre primeiro.".to_string()
                })?;

            limiter.verify_bool("Senha mestre incorreta.", || {
                Ok(header_v1.verify_password(&master_password))
            })?;

            db.migrate_v1_to_v2(&master_password).map_err(|e| {
                map_storage_error(
                    "Falha na migração criptográfica V1 -> V2",
                    e,
                    "VAULT_STORAGE_ERR: Falha na migração criptográfica do cofre.",
                )
            })?;

            let new_h2 = db
                .get_header_v2()
                .map_err(|e| {
                    map_storage_error(
                        "Falha ao reler cabeçalho V2 após migração",
                        e,
                        "VAULT_STORAGE_ERR: Falha ao ler o cabeçalho do cofre.",
                    )
                })?
                .ok_or_else(|| {
                    "Falha ao recuperar o novo cabeçalho V2 após migração.".to_string()
                })?;

            let dek = new_h2
                .unlock(&master_password, "devos-desktop")
                .map_err(|_| "Senha mestre incorreta.".to_string())?;

            session
                .unlock_with_dek(epoch_at_start, dek)
                .map_err(|error| format!("Falha ao desbloquear sessão: {}", error))?;
        }
    }

    if let Some(storage_rt) = app.try_state::<crate::modules::storage_manager::StorageRuntime>() {
        storage_rt
            .unlock_from_vault_session(std::sync::Arc::new((*session).clone()))
            .await?;
    }

    Ok(true)
}

// ----------------------------------------------------------------------
// Bloqueio do cofre (Coordenador Único `lock_all_sessions`)
// ----------------------------------------------------------------------

#[tauri::command]
pub async fn lock_vault(
    app: tauri::AppHandle,
    session: State<'_, VaultSession>,
    maintenance: State<'_, MaintenanceLock>,
) -> Result<bool, String> {
    use crate::modules::storage_manager::models::{
        EVENT_STORAGE_VAULT_LOCKED, LockReason, VaultLockedEventPayload,
    };
    use tauri::{Emitter, Manager};

    if let Some(storage_rt) = app.try_state::<crate::modules::storage_manager::StorageRuntime>() {
        let _ = storage_rt
            .lock_all_sessions(&session, LockReason::Manual)
            .await;
        return Ok(true);
    }

    {
        let _m = maintenance
            .0
            .lock()
            .map_err(|_| "VAULT_ERR_INTERNAL: Falha ao adquirir lock de manutenção.".to_string())?;
        session.lock();
        GLOBAL_CREATION_STORE.purge_all();
    }

    let _ = app.emit(
        EVENT_STORAGE_VAULT_LOCKED,
        VaultLockedEventPayload {
            paused_jobs_count: 0,
            reason: LockReason::Manual,
        },
    );
    Ok(true)
}

// ----------------------------------------------------------------------
// Exportação de um segredo autorizado (Step-Up obrigatório)
// ----------------------------------------------------------------------

pub(crate) fn export_authorized_secret_inner(
    db: &LocalDatabase,
    session: &VaultSession,
    limiter: &StepUpLimiter,
    master_password: String,
    vault_id: String,
) -> Result<SecretString, String> {
    let master_password = Zeroizing::new(master_password);
    validate_master_password_size(&master_password)?;
    validate_vault_id(&vault_id)?;

    let op_guard = session
        .acquire_operation()
        .map_err(|_| "Acesso negado: o cofre precisa estar desbloqueado.".to_string())?;

    // Reautenticação efetiva (Step-Up) atômica com backoff exponencial antes de qualquer decifragem
    limiter.verify_bool("Senha mestre incorreta.", || {
        verify_vault_password(db, &master_password)
    })?;

    let stored = db
        .get_secret_v2_by_vault_id(&vault_id)
        .map_err(|e| {
            map_storage_error(
                "Falha ao ler segredo V2",
                e,
                "VAULT_STORAGE_ERR: Falha ao consultar o registro criptográfico.",
            )
        })?
        .ok_or_else(|| "Registro criptográfico não encontrado.".to_string())?;

    let tag = match stored.target.as_str() {
        "DAO" => WalletTargetTag::Dao,
        "CLIENT" => WalletTargetTag::Client,
        _ => return Err("VAULT_ERR_INCONSISTENT_RECORD".to_string()),
    };
    let aad = AadDomain::WalletMnemonic {
        vault_id: &vault_id,
        target: tag,
    }
    .try_to_canonical_bytes()
    .map_err(|_| "VAULT_ERR_AAD".to_string())?;

    let plaintext = op_guard
        .with_dek(|dek| {
            let subkey = Subkeys::derive_wallets_key(dek);
            VaultCrypto::decrypt_with_aead(&subkey, &stored.envelope, &aad)
                .map_err(AccessControlError::Crypto)
        })
        .map_err(|e| {
            map_storage_error(
                "Falha na decifragem do segredo V2",
                e,
                "VAULT_ERR_CRYPTO: Falha na decifragem do segredo.",
            )
        })?;

    let secret = std::str::from_utf8(&plaintext)
        .map(|s| Zeroizing::new(s.to_owned()))
        .map_err(|_| "O conteúdo decifrado não possui codificação UTF-8 válida.".to_string())?;

    Ok(SecretString::new(secret))
}

#[tauri::command(async)]
pub fn export_authorized_secret(
    db: State<'_, LocalDatabase>,
    session: State<'_, VaultSession>,
    limiter: State<'_, StepUpLimiter>,
    master_password: String,
    vault_id: String,
) -> Result<SecretString, String> {
    export_authorized_secret_inner(&db, &session, &limiter, master_password, vault_id)
}

// ----------------------------------------------------------------------
// Exportação de backup (Formato V3 Integralmente Criptografado com AEAD)
// ----------------------------------------------------------------------

pub(crate) fn export_vault_backup_inner(
    db: &LocalDatabase,
    session: &VaultSession,
    limiter: &StepUpLimiter,
    master_password: String,
    destination_path: String,
) -> Result<u64, String> {
    let destination = parse_non_empty_path(destination_path, "destino do backup")?;

    let op_guard = session
        .acquire_operation()
        .map_err(|_| "Acesso negado: o cofre precisa estar desbloqueado.".to_string())?;

    let master_password = Zeroizing::new(master_password);
    validate_master_password_size(&master_password)?;

    limiter.verify_bool(
        "Senha mestre incorreta. Exportação de backup cancelada.",
        || verify_vault_password(db, &master_password),
    )?;

    let header_v2 = db
        .get_header_v2()
        .map_err(|e| {
            map_storage_error(
                "Falha ao ler cabeçalho V2 para backup",
                e,
                "VAULT_STORAGE_ERR: Falha ao ler o cabeçalho do cofre.",
            )
        })?
        .ok_or_else(|| "Cofre V2 não inicializado ou migrado.".to_string())?;

    let sqlite_bytes = db.export_snapshot_bytes().map_err(|error| {
        map_storage_error(
            "Falha ao gerar snapshot do cofre para backup",
            error,
            "VAULT_STORAGE_ERR: Não foi possível exportar o backup do cofre.",
        )
    })?;

    let sqlite_sha256 = compute_bytes_sha256(&sqlite_bytes);
    let sqlite_bytes_len = sqlite_bytes.len() as u64;
    let now_ts = chrono::Utc::now().timestamp();

    let encrypted_sqlite = op_guard
        .with_dek(|dek| {
            VaultCrypto::seal_backup_payload(dek, now_ts, &sqlite_bytes)
                .map_err(AccessControlError::Crypto)
        })
        .map_err(|e| {
            map_storage_error(
                "Falha ao cifrar snapshot SQLite do backup",
                e,
                "VAULT_ERR_CRYPTO: Falha ao criptografar o backup do cofre.",
            )
        })?;

    let archive = EncryptedBackupArchive {
        version: 3,
        timestamp: now_ts,
        vault_scope: "devos-desktop".to_string(),
        wrapped_dek: header_v2.wrapped_dek,
        sqlite_sha256: sqlite_sha256.clone(),
        sqlite_bytes_len,
        encrypted_sqlite,
    };

    let archive_bytes = serde_json::to_vec(&archive).map_err(|e| {
        map_storage_error(
            "Falha ao serializar arquivo de backup criptografado",
            e,
            "VAULT_ERR_INTERNAL: Falha ao gerar arquivo de backup.",
        )
    })?;
    let archive_sha256 = compute_bytes_sha256(&archive_bytes);

    let file_len = db
        .write_private_file_atomic(&destination, &archive_bytes)
        .map_err(|error| {
            map_storage_error(
                "Falha ao gravar arquivo de backup criptografado",
                error,
                "VAULT_STORAGE_ERR: Não foi possível gravar o backup do cofre.",
            )
        })?;

    let manifest_bytes = serde_json::to_vec(&serde_json::json!({
        "version": 3,
        "vault_scope": "devos-desktop",
        "backup_destination": destination.to_string_lossy(),
        "timestamp": now_ts,
        "file_bytes": file_len,
        "archive_sha256": archive_sha256,
        "sqlite_sha256": sqlite_sha256,
        "sqlite_bytes_len": sqlite_bytes_len,
    }))
    .map_err(|e| {
        map_storage_error(
            "Falha ao serializar payload do manifesto",
            e,
            "VAULT_ERR_INTERNAL: Falha ao gerar manifesto de backup.",
        )
    })?;

    let manifest_envelope = op_guard
        .with_dek(|dek| {
            VaultCrypto::seal_backup_payload(dek, now_ts, &manifest_bytes)
                .map_err(AccessControlError::Crypto)
        })
        .map_err(|e| {
            map_storage_error(
                "Falha ao selar manifesto AEAD do backup",
                e,
                "VAULT_ERR_CRYPTO: Falha ao autenticar manifesto do backup.",
            )
        })?;

    let manifest_path = destination.with_extension("manifest.json");
    let manifest_file_content = serde_json::to_string_pretty(&serde_json::json!({
        "version": 3,
        "timestamp": now_ts,
        "envelope": manifest_envelope,
    }))
    .map_err(|e| {
        map_storage_error(
            "Falha ao serializar manifesto de backup",
            e,
            "VAULT_ERR_INTERNAL: Falha ao gerar manifesto de backup.",
        )
    })?;

    db.write_private_file_atomic(&manifest_path, manifest_file_content.as_bytes())
        .map_err(|e| {
            map_storage_error(
                "Falha ao gravar manifesto de backup",
                e,
                "VAULT_STORAGE_ERR: Falha ao gravar manifesto do backup.",
            )
        })?;

    Ok(file_len)
}

/// Resposta estruturada para exportação/restauração de backup do cofre via diálogo nativo.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultBackupNativeResponse {
    #[serde(default)]
    pub cancelled: bool,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bytes: Option<u64>,
}

fn normalize_and_validate_devosvault_export_path(selected: PathBuf) -> Result<PathBuf, String> {
    use crate::modules::ipfs::content::validate_user_file_path;

    let normalized = match selected.extension().and_then(|e| e.to_str()) {
        Some(ext) if ext.eq_ignore_ascii_case("devosvault") => selected,
        None => {
            let mut p = selected;
            p.set_extension("devosvault");
            p
        }
        Some(_) => {
            return Err(
                "Extensão inválida para backup do cofre: utilize exclusivamente '.devosvault'."
                    .to_string(),
            );
        }
    };

    validate_user_file_path(&normalized, false)?;
    let sidecar = normalized.with_extension("manifest.json");
    validate_user_file_path(&sidecar, false)?;
    Ok(normalized)
}

fn validate_devosvault_restore_source_and_sidecar(selected: &Path) -> Result<(), String> {
    use crate::modules::ipfs::content::validate_user_file_path;

    let is_devosvault = selected
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("devosvault"));
    if !is_devosvault {
        return Err(
            "Arquivo inválido: selecione um backup do cofre com extensão '.devosvault'."
                .to_string(),
        );
    }

    validate_user_file_path(selected, true)?;

    let sidecar = selected.with_extension("manifest.json");
    if !sidecar.exists() {
        return Err(
            "Restauração cancelada: manifesto criptográfico '.manifest.json' obrigatório não encontrado ao lado do backup."
                .to_string(),
        );
    }
    validate_user_file_path(&sidecar, true)?;
    Ok(())
}

pub(crate) async fn export_vault_backup_native_with_dialog<F>(
    is_session_unlocked: bool,
    dialog: &dyn crate::shared::dialog_port::DialogPort,
    master_password: String,
    run_blocking_export: F,
) -> Result<VaultBackupNativeResponse, String>
where
    F: FnOnce(String, String) -> Result<u64, String> + Send + 'static,
{
    use crate::shared::dialog_port::DialogFilter;

    if !is_session_unlocked {
        return Err("Acesso negado: o cofre precisa estar desbloqueado.".to_string());
    }
    validate_master_password_size(&master_password)?;

    let filters = [DialogFilter {
        name: "Backup do Cofre DevOS",
        extensions: &["devosvault"],
    }];

    let Some(chosen_path) = dialog
        .pick_save_file(
            "Exportar Backup Criptografado do Cofre DevOS",
            Some("devos-vault-backup.devosvault"),
            &filters,
        )
        .await?
    else {
        return Ok(VaultBackupNativeResponse {
            cancelled: true,
            ok: false,
            bytes: None,
        });
    };

    let written = tokio::task::spawn_blocking(move || -> Result<u64, String> {
        let validated_dest = normalize_and_validate_devosvault_export_path(chosen_path)?;
        let dest_str = validated_dest.to_string_lossy().into_owned();
        run_blocking_export(master_password, dest_str)
    })
    .await
    .map_err(|e| format!("Falha na tarefa bloqueante de exportação do backup do cofre: {e}"))??;

    Ok(VaultBackupNativeResponse {
        cancelled: false,
        ok: true,
        bytes: Some(written),
    })
}

#[tauri::command]
pub async fn export_vault_backup_native(
    app: tauri::AppHandle,
    master_password: String,
) -> Result<VaultBackupNativeResponse, String> {
    use crate::modules::ipfs::content::register_runtime_app_data_dir;
    use crate::shared::dialog_port::TauriNativeDialog;
    use tauri::Manager;

    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let is_unlocked = app.state::<VaultSession>().is_unlocked();
    let app_for_blocking = app.clone();
    let dialog = TauriNativeDialog::new(app);

    export_vault_backup_native_with_dialog(
        is_unlocked,
        &dialog,
        master_password,
        move |pw, dest_str| {
            let db = app_for_blocking.state::<LocalDatabase>();
            let session = app_for_blocking.state::<VaultSession>();
            let limiter = app_for_blocking.state::<StepUpLimiter>();
            export_vault_backup_inner(&db, &session, &limiter, pw, dest_str)
        },
    )
    .await
}

// ----------------------------------------------------------------------
// Restauração de backup (Anti-TOCTOU + Arquivo V3 Criptografado + Manifesto)
// ----------------------------------------------------------------------

#[cfg(test)]
pub(crate) fn restore_vault_backup_inner(
    db: &LocalDatabase,
    session: &VaultSession,
    maintenance: &MaintenanceLock,
    limiter: &StepUpLimiter,
    master_password: String,
    source_path: String,
) -> Result<bool, String> {
    restore_vault_backup_with_options_inner(
        db,
        session,
        None,
        maintenance,
        limiter,
        master_password,
        None,
        source_path,
    )
}

/// Protocolo normativo em 5 passos (`A-03` — Seção 5.5) de restauração do cofre com preservação
/// obrigatória da `SMK` ativa (mesmo quando o backup `.devosvault` é pré-Storage ou anterior a
/// uma rotação de senha mestre `rotate_vault_password`).
pub(crate) fn restore_vault_backup_with_options_inner(
    db: &LocalDatabase,
    session: &VaultSession,
    storage_runtime: Option<&crate::modules::storage_manager::StorageRuntime>,
    maintenance: &MaintenanceLock,
    limiter: &StepUpLimiter,
    master_password: String,
    backup_password: Option<String>,
    source_path: String,
) -> Result<bool, String> {
    use crate::modules::storage_manager::models::LockReason;
    use crate::storage::{MigrationManager, StorageVaultHeaderRecord};

    let master_password = Zeroizing::new(master_password);
    validate_master_password_size(&master_password)?;
    let backup_password_zeroized = match backup_password {
        Some(bp) if !bp.trim().is_empty() => {
            let z = Zeroizing::new(bp);
            validate_master_password_size(&z)?;
            Some(z)
        }
        _ => None,
    };
    let source = parse_non_empty_path(source_path, "origem do backup")?;

    // 1. Serializa mudanças estruturais do cofre
    let _m = maintenance
        .0
        .lock()
        .map_err(|_| "VAULT_ERR_INTERNAL: Falha ao adquirir lock de manutenção.".to_string())?;

    // 2. Autentica o operador contra o cofre atual ANTES de abrir arquivo externo e captura a SMK ativa se existir
    limiter.verify_bool(
        "Senha mestre incorreta. Restauração de backup cancelada.",
        || verify_vault_password(db, &master_password),
    )?;

    let preserved_active_smk: Option<(StorageVaultHeaderRecord, Zeroizing<[u8; 32]>)> =
        if let Some(current_h2) = db.get_header_v2().map_err(|e| {
            map_storage_error(
                "Falha ao ler cabeçalho V2 atual",
                e,
                "VAULT_STORAGE_ERR: Falha ao consultar o cofre atual.",
            )
        })? {
            let current_dek = current_h2
                .unlock(&master_password, "devos-desktop")
                .map_err(|_| "Senha mestre incorreta.".to_string())?;

            if let Some(active_hdr) = db.get_storage_vault_header().map_err(|e| {
                map_storage_error(
                    "Falha ao ler storage_vault_header ativo",
                    e,
                    "VAULT_STORAGE_ERR: Falha ao consultar cabeçalho do Storage.",
                )
            })? {
                let smk = VaultCrypto::unwrap_smk_with_dek(
                    &current_dek,
                    &active_hdr.vault_id,
                    &active_hdr.wrapped_smk_by_dek,
                )
                .map_err(|_| {
                    "STORAGE_ERR_CRYPTO: Falha ao desencapsular SMK ativa antes da restauração."
                        .to_string()
                })?;
                Some((active_hdr, smk))
            } else if db.storage_header_mirror_path().is_file() {
                let raw =
                    std::fs::read_to_string(db.storage_header_mirror_path()).map_err(|e| {
                        map_storage_error(
                            "Falha ao ler storage-header.bak.json",
                            e,
                            "VAULT_STORAGE_ERR: Falha ao ler espelho do Storage.",
                        )
                    })?;
                let mirrored: StorageVaultHeaderRecord = serde_json::from_str(&raw).map_err(|_| {
                    "STORAGE_ERR_CORRUPTED_HEADER_MIRROR: Espelho storage-header.bak.json inválido."
                        .to_string()
                })?;
                let smk = VaultCrypto::unwrap_smk_with_dek(
                    &current_dek,
                    &mirrored.vault_id,
                    &mirrored.wrapped_smk_by_dek,
                )
                .map_err(|_| {
                    "STORAGE_ERR_CRYPTO: Falha ao desencapsular espelho da SMK ativa.".to_string()
                })?;
                Some((mirrored, smk))
            } else {
                None
            }
        } else {
            None
        };

    // 3. Cópia privada temporária (0600, sem symlinks): todas as validações operam sobre `staged_archive`
    let staged_archive = db.stage_copy(&source).map_err(|error| {
        map_storage_error(
            "Falha ao preparar cópia staged do backup",
            error,
            "VAULT_STORAGE_ERR: Arquivo de backup inválido ou inacessível.",
        )
    })?;

    let result = (|| -> Result<bool, String> {
        // 4. Valida manifesto AEAD + decifra snapshot SQLite V3 + extrai `source_dek`
        let manifest_path = source.with_extension("manifest.json");
        let effective_backup_pw: &str = backup_password_zeroized
            .as_deref()
            .map(String::as_str)
            .unwrap_or(&master_password);
        let (decrypted_sqlite, source_dek) = verify_and_decrypt_staged_backup_v3_with_dek(
            &staged_archive,
            &manifest_path,
            effective_backup_pw,
        )?;

        // 5. Grava snapshot decifrado em temporário privado 0600 e valida cabeçalho V2
        let staged_sqlite = db
            .stage_decrypted_sqlite(&decrypted_sqlite)
            .map_err(|error| {
                map_storage_error(
                    "Falha ao preparar snapshot SQLite decifrado",
                    error,
                    "VAULT_STORAGE_ERR: Não foi possível preparar o backup decifrado.",
                )
            })?;

        let restore_res = (|| -> Result<bool, String> {
            verify_sqlite_has_v2_header(&staged_sqlite)?;

            // Aplica migrações pendentes (incluindo Migração 6 caso o backup seja pré-Storage)
            let staged_local_db = LocalDatabase::from_db_file(staged_sqlite.clone());
            MigrationManager::run_migrations(&staged_local_db).map_err(|e| {
                map_storage_error(
                    "Falha ao migrar cópia staged do cofre",
                    e,
                    "VAULT_STORAGE_ERR: Falha ao atualizar estrutura do backup restaurado.",
                )
            })?;

            // Re-embrulha a SMK ativa preservada com `storage_wrap_key_new = HKDF(source_dek, "DEVOS/STORAGE_WRAP/V2")`
            let mut header_to_mirror: Option<StorageVaultHeaderRecord> = None;
            if let Some((mut active_hdr, active_smk)) = preserved_active_smk {
                let backup_seq = staged_local_db
                    .get_storage_vault_header()
                    .ok()
                    .flatten()
                    .map(|h| h.last_manifest_seq)
                    .unwrap_or(0);
                let rewrapped = VaultCrypto::wrap_smk_with_dek(
                    &source_dek,
                    &active_hdr.vault_id,
                    &active_smk,
                )
                .map_err(|_| {
                    "STORAGE_ERR_CRYPTO: Falha ao re-embrulhar SMK ativa para a DEK restaurada."
                        .to_string()
                })?;
                active_hdr.wrapped_smk_by_dek = rewrapped;
                active_hdr.last_manifest_seq = active_hdr.last_manifest_seq.max(backup_seq);
                active_hdr.updated_utc =
                    chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

                staged_local_db
                    .upsert_storage_vault_header(&active_hdr)
                    .map_err(|e| {
                        map_storage_error(
                            "Falha ao gravar SMK preservada em staged_sqlite",
                            e,
                            "VAULT_STORAGE_ERR: Falha ao preservar cabeçalho do Storage.",
                        )
                    })?;
                header_to_mirror = Some(active_hdr);
            } else if let Some(backup_hdr) =
                staged_local_db.get_storage_vault_header().map_err(|e| {
                    map_storage_error(
                        "Falha ao inspecionar storage_vault_header do backup",
                        e,
                        "VAULT_STORAGE_ERR: Backup com cabeçalho de Storage inválido.",
                    )
                })?
            {
                let _ = VaultCrypto::unwrap_smk_with_dek(
                    &source_dek,
                    &backup_hdr.vault_id,
                    &backup_hdr.wrapped_smk_by_dek,
                )
                .map_err(|_| {
                    "STORAGE_ERR_CRYPTO: storage_vault_header do backup não pôde ser autenticado."
                        .to_string()
                })?;
                header_to_mirror = Some(backup_hdr);
            }

            // 6. Bloqueia todas as sessões via coordenador único (`lock_all_sessions`) antes do swap do SQLite
            if let Some(rt) = storage_runtime {
                let _ = rt.lock_all_sessions_blocking(session, LockReason::Maintenance);
            } else {
                session.lock();
                GLOBAL_CREATION_STORE.purge_all();
            }

            // 7. Executa integrity_check + checkpoint WAL + instalação atômica, mantendo cofre bloqueado
            db.restore_from_staged(&staged_sqlite).map_err(|error| {
                map_storage_error(
                    "Falha ao restaurar backup staged",
                    error,
                    "VAULT_STORAGE_ERR: Não foi possível restaurar o backup do cofre.",
                )
            })?;

            if let Some(ref hdr) = header_to_mirror {
                db.sync_storage_header_mirror(hdr).map_err(|e| {
                    map_storage_error(
                        "Falha ao sincronizar espelho storage-header.bak.json pós-restore",
                        e,
                        "VAULT_STORAGE_ERR: Falha ao sincronizar espelho de custódia.",
                    )
                })?;
            }

            Ok(true)
        })();

        let _ = std::fs::remove_file(&staged_sqlite);
        restore_res
    })();

    // 8. Limpa cópia temporária em qualquer caminho de erro ou sucesso
    let _ = std::fs::remove_file(&staged_archive);
    result
}

pub(crate) async fn restore_vault_backup_native_with_dialog<F>(
    dialog: &dyn crate::shared::dialog_port::DialogPort,
    master_password: String,
    _backup_password: Option<String>,
    run_blocking_restore: F,
) -> Result<VaultBackupNativeResponse, String>
where
    F: FnOnce(String, String) -> Result<bool, String> + Send + 'static,
{
    use crate::shared::dialog_port::DialogFilter;

    validate_master_password_size(&master_password)?;

    let filters = [DialogFilter {
        name: "Backup do Cofre DevOS",
        extensions: &["devosvault"],
    }];

    let Some(chosen_source) = dialog
        .pick_open_file("Selecionar Backup do Cofre DevOS (.devosvault)", &filters)
        .await?
    else {
        return Ok(VaultBackupNativeResponse {
            cancelled: true,
            ok: false,
            bytes: None,
        });
    };

    let source_for_check = chosen_source.clone();
    tokio::task::spawn_blocking(move || {
        validate_devosvault_restore_source_and_sidecar(&source_for_check)
    })
    .await
    .map_err(|e| format!("Falha ao validar origem do backup do cofre: {e}"))??;

    let confirmed = dialog
        .confirm_warning(
            "Confirmar Restauração do Cofre DevOS",
            "A restauração substituirá o banco atual do cofre pelo backup autenticado selecionado e bloqueará a sessão imediatamente. Deseja prosseguir?",
            "Restaurar Cofre",
            "Cancelar",
        )
        .await?;

    if !confirmed {
        return Ok(VaultBackupNativeResponse {
            cancelled: true,
            ok: false,
            bytes: None,
        });
    }

    let source_str = chosen_source.to_string_lossy().into_owned();
    let ok = tokio::task::spawn_blocking(move || run_blocking_restore(master_password, source_str))
        .await
        .map_err(|e| format!("Falha na tarefa bloqueante de restauração do cofre: {e}"))??;

    Ok(VaultBackupNativeResponse {
        cancelled: false,
        ok,
        bytes: None,
    })
}

#[tauri::command]
pub async fn restore_vault_backup_native(
    app: tauri::AppHandle,
    master_password: String,
    backup_password: Option<String>,
) -> Result<VaultBackupNativeResponse, String> {
    use crate::modules::ipfs::content::register_runtime_app_data_dir;
    use crate::shared::dialog_port::TauriNativeDialog;
    use tauri::Manager;

    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let app_for_blocking = app.clone();
    let dialog = TauriNativeDialog::new(app);
    let bp_clone = backup_password.clone();

    restore_vault_backup_native_with_dialog(
        &dialog,
        master_password,
        backup_password,
        move |pw, source_str| {
            let db = app_for_blocking.state::<LocalDatabase>();
            let session = app_for_blocking.state::<VaultSession>();
            let storage_rt =
                app_for_blocking.try_state::<crate::modules::storage_manager::StorageRuntime>();
            let maintenance = app_for_blocking.state::<MaintenanceLock>();
            let limiter = app_for_blocking.state::<StepUpLimiter>();
            restore_vault_backup_with_options_inner(
                &db,
                &session,
                storage_rt.as_deref(),
                &maintenance,
                &limiter,
                pw,
                bp_clone,
                source_str,
            )
        },
    )
    .await
}

// ----------------------------------------------------------------------
// Rotação de senha mestre do cofre
// ----------------------------------------------------------------------

#[tauri::command(async)]
pub fn rotate_vault_password(
    db: State<'_, LocalDatabase>,
    session: State<'_, VaultSession>,
    maintenance: State<'_, MaintenanceLock>,
    limiter: State<'_, StepUpLimiter>,
    current_password: String,
    new_password: String,
) -> Result<bool, String> {
    let current_password = Zeroizing::new(current_password);
    let new_password = Zeroizing::new(new_password);

    validate_master_password_size(&current_password)?;
    validate_setup_password(&new_password)?;

    let _m = maintenance
        .0
        .lock()
        .map_err(|_| "VAULT_ERR_INTERNAL: Falha ao adquirir lock de manutenção.".to_string())?;

    let _op_guard = session
        .acquire_operation()
        .map_err(|_| "Acesso negado: o cofre precisa estar desbloqueado.".to_string())?;

    let header_v2 = db
        .get_header_v2()
        .map_err(|e| {
            map_storage_error(
                "Falha ao ler cabeçalho V2",
                e,
                "VAULT_STORAGE_ERR: Falha ao ler o cabeçalho do cofre.",
            )
        })?
        .ok_or_else(|| "Cofre V2 não inicializado ou migrado.".to_string())?;

    let rotated_header = limiter.verify_with("Senha mestre atual incorreta.", || {
        Ok(header_v2
            .rotate_password(&current_password, &new_password, "devos-desktop")
            .ok())
    })?;

    db.rotate_vault_password_v2(&rotated_header).map_err(|e| {
        map_storage_error(
            "Falha ao persistir a rotação da senha mestre",
            e,
            "VAULT_STORAGE_ERR: Falha ao atualizar a senha mestre no armazenamento seguro.",
        )
    })?;

    Ok(true)
}

// ----------------------------------------------------------------------
// Storage Recovery Key (24 palavras — isolamento exclusivo na SMK, Node)
// ----------------------------------------------------------------------

fn require_node_storage_runtime<'a>(
    app: &'a tauri::AppHandle,
) -> Result<tauri::State<'a, crate::modules::storage_manager::StorageRuntime>, String> {
    use tauri::Manager;
    app.try_state::<crate::modules::storage_manager::StorageRuntime>()
        .ok_or_else(|| {
            "STORAGE_ERR_UNSUPPORTED_EDITION: Storage Recovery Key está disponível exclusivamente na edição DevOS Node."
                .to_string()
        })
}

#[tauri::command]
pub async fn vault_generate_storage_recovery_key(
    app: tauri::AppHandle,
    session: State<'_, VaultSession>,
    limiter: State<'_, StepUpLimiter>,
    master_password: String,
) -> Result<crate::modules::storage_manager::models::GenerateRecoveryKeyResponse, String> {
    use crate::modules::storage_manager::models::GenerateRecoveryKeyResponse;
    let pw = Zeroizing::new(master_password);
    validate_master_password_size(&pw)?;
    let rt = require_node_storage_runtime(&app)?;
    let (session_id, words, kit_metadata) = limiter.verify_with(
        "Senha mestre incorreta. Geração da Storage Recovery Key recusada.",
        || match rt.generate_storage_recovery_key(&session, &pw, false) {
            Ok(out) => Ok(Some(out)),
            Err(e) if e.contains("Senha mestre incorreta") => Ok(None),
            Err(e) => Err(e),
        },
    )?;
    Ok(GenerateRecoveryKeyResponse {
        session_id,
        words,
        kit_metadata,
    })
}

#[tauri::command]
pub async fn vault_confirm_storage_recovery_key(
    app: tauri::AppHandle,
    session: State<'_, VaultSession>,
    session_id: String,
    word_checks: Vec<crate::modules::storage_manager::recovery::RecoveryWordCheck>,
) -> Result<crate::modules::storage_manager::models::ConfirmRecoveryKeyResponse, String> {
    let rt = require_node_storage_runtime(&app)?;
    rt.confirm_storage_recovery_key(&session, &session_id, &word_checks, false)
}

#[tauri::command]
pub async fn vault_begin_recovery_key_rotation(
    app: tauri::AppHandle,
    session: State<'_, VaultSession>,
    limiter: State<'_, StepUpLimiter>,
    master_password: String,
) -> Result<crate::modules::storage_manager::models::BeginRecoveryRotationResponse, String> {
    let pw = Zeroizing::new(master_password);
    validate_master_password_size(&pw)?;
    let rt = require_node_storage_runtime(&app)?;
    limiter.verify_with(
        "Senha mestre incorreta. Rotação da Storage Recovery Key recusada.",
        || match rt.begin_recovery_key_rotation(&session, &pw) {
            Ok(out) => Ok(Some(out)),
            Err(e) if e.contains("Senha mestre incorreta") => Ok(None),
            Err(e) => Err(e),
        },
    )
}

#[tauri::command]
pub async fn vault_confirm_recovery_key_rotation(
    app: tauri::AppHandle,
    session: State<'_, VaultSession>,
    rotation_id: String,
    word_checks: Vec<crate::modules::storage_manager::recovery::RecoveryWordCheck>,
) -> Result<crate::modules::storage_manager::models::ConfirmRecoveryRotationResponse, String> {
    let rt = require_node_storage_runtime(&app)?;
    rt.confirm_recovery_key_rotation(&session, &rotation_id, &word_checks)
}

#[tauri::command]
pub async fn vault_cancel_recovery_key_rotation(
    app: tauri::AppHandle,
    rotation_id: String,
) -> Result<crate::modules::storage_manager::models::CancelRecoveryRotationResponse, String> {
    let rt = require_node_storage_runtime(&app)?;
    Ok(rt.cancel_recovery_rotation(&rotation_id))
}
