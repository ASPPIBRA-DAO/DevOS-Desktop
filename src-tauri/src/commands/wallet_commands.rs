use serde::{Deserialize, Serialize};
use tauri::State;
use zeroize::Zeroizing;

use super::step_up::{SecretString, StepUpLimiter};
use super::vault_commands::{
    map_storage_error, validate_master_password_size, verify_vault_password,
};
use crate::modules::vault::access_control::{AccessControlError, VaultSession};
use crate::modules::vault::encryption::{AadDomain, Subkeys, VaultCrypto, WalletTargetTag};
use crate::modules::wallets::creation_session::{CreationSessionStore, GLOBAL_CREATION_STORE};
use crate::modules::wallets::derivation::{DerivationService, DerivedWalletPreview};
use crate::modules::wallets::limits::sanitize_metadata;
use crate::modules::wallets::mnemonic::MnemonicService;
use crate::storage::local_database::{
    ENCRYPTED_PII_SENTINEL, LocalDatabase, NewWalletData, StoredSecretV2, StoredWallet,
    WalletCreationOp, compute_wallet_creation_intent_hash,
};

const MSG_LOCKED: &str = "Acesso negado: o cofre precisa estar desbloqueado.";

/// Destino fechado de custódia de carteira (elimina `String` livre e `eq_ignore_ascii_case`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum WalletTarget {
    Dao,
    Client,
}

impl WalletTarget {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Dao => "DAO",
            Self::Client => "CLIENT",
        }
    }

    fn from_stored(s: &str) -> Option<Self> {
        match s {
            "DAO" => Some(Self::Dao),
            "CLIENT" => Some(Self::Client),
            _ => None,
        }
    }

    fn tag(self) -> WalletTargetTag {
        match self {
            Self::Dao => WalletTargetTag::Dao,
            Self::Client => WalletTargetTag::Client,
        }
    }

    fn vault_prefix(self) -> &'static str {
        match self {
            Self::Dao => "dao_vault",
            Self::Client => "client_vault",
        }
    }
}

#[derive(Debug, Serialize)]
pub struct GeneratePreviewResponse {
    pub session_id: String,
    pub words_count: usize,
    pub previews: Vec<DerivedWalletPreview>,
}

/// Requisição Zero-Trust para confirmação e salvamento de carteiras no cofre.
///
/// - `#[serde(deny_unknown_fields)]` impede que payloads obsoletos contendo `master_password`,
///   `mnemonic` ou `previews` sejam aceitos silenciosamente.
/// - Todos os endereços são recalculados deterministicamente no backend antes da persistência.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SaveWalletsRequest {
    pub session_id: String,
    pub label: String,
    pub client_name: Option<String>,
    pub client_doc: Option<String>,
}

fn sanitize_client_doc(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let ok = !trimmed.is_empty()
        && trimmed.len() <= 18
        && trimmed
            .chars()
            .all(|c| c.is_ascii_digit() || matches!(c, '.' | '-' | '/'));
    ok.then(|| trimmed.to_owned())
        .ok_or_else(|| "WALLET_ERR_INVALID_DOC: Documento do cliente inválido.".to_string())
}

pub(crate) fn generate_seed_and_preview_inner(
    session: &VaultSession,
    store: &CreationSessionStore,
    word_count: usize,
    target: WalletTarget,
    account_branch: u32,
    count: u32,
    base_label: &str,
    network: &str,
) -> Result<GeneratePreviewResponse, String> {
    // Mantém VaultOperationGuard ativo durante toda a geração até o registro da sessão
    let _op_guard = session
        .acquire_operation()
        .map_err(|_| MSG_LOCKED.to_string())?;

    let mnemonic = MnemonicService::generate_zeroizing(word_count)
        .map_err(|e| format!("WALLET_ERR_MNEMONIC: {e}"))?;

    let seed =
        MnemonicService::to_seed(&mnemonic, "").map_err(|e| format!("WALLET_ERR_SEED: {e}"))?;

    let previews =
        DerivationService::derive_batch(&seed, account_branch, count, base_label, network)
            .map_err(|e| format!("WALLET_ERR_DERIVATION: {e}"))?;
    drop(seed);

    let (session_id, _creation_id) = store
        .create_session_with_metadata(mnemonic, target.as_str(), account_branch, count, network)
        .map_err(|e| format!("WALLET_ERR_SESSION: {e}"))?;

    Ok(GeneratePreviewResponse {
        session_id,
        words_count: word_count,
        previews,
    })
}

/// Gera uma nova mnemônica de forma segura, armazena na memória segura do Rust (com máquina de estados)
/// e retorna os previews dos endereços SEM transferir o texto em claro da mnemônica.
#[tauri::command(async)]
pub fn generate_seed_and_preview(
    session: State<'_, VaultSession>,
    word_count: usize,
    target: WalletTarget,
    account_branch: u32,
    count: u32,
    base_label: String,
    network: String,
) -> Result<GeneratePreviewResponse, String> {
    generate_seed_and_preview_inner(
        &session,
        &GLOBAL_CREATION_STORE,
        word_count,
        target,
        account_branch,
        count,
        &base_label,
        &network,
    )
}

pub(crate) fn reveal_pending_mnemonic_inner(
    db: &LocalDatabase,
    session: &VaultSession,
    limiter: &StepUpLimiter,
    store: &CreationSessionStore,
    session_id: &str,
    master_password: String,
) -> Result<SecretString, String> {
    let master_password = Zeroizing::new(master_password);
    validate_master_password_size(&master_password)?;

    let _op_guard = session
        .acquire_operation()
        .map_err(|_| MSG_LOCKED.to_string())?;

    limiter.verify_bool("Senha mestre incorreta.", || {
        verify_vault_password(db, &master_password)
    })?;

    let zeroizing_phrase = store
        .reveal_pending_mnemonic(session_id)
        .map_err(|e| format!("WALLET_ERR_SESSION: {e}"))?;

    Ok(SecretString::new(zeroizing_phrase))
}

/// Revela a mnemônica efêmera da sessão mediante cofre desbloqueado, reautenticação com
/// senha mestre (com backoff exponencial) e limite de revelações por sessão.
#[tauri::command(async)]
pub fn reveal_pending_mnemonic(
    db: State<'_, LocalDatabase>,
    session: State<'_, VaultSession>,
    limiter: State<'_, StepUpLimiter>,
    session_id: String,
    master_password: String,
) -> Result<SecretString, String> {
    reveal_pending_mnemonic_inner(
        &db,
        &session,
        &limiter,
        &GLOBAL_CREATION_STORE,
        &session_id,
        master_password,
    )
}

/// Cancela a criação pendente e destrói imediatamente o segredo da memória do Rust.
#[tauri::command]
pub fn cancel_pending_creation(session_id: String) -> Result<bool, String> {
    Ok(GLOBAL_CREATION_STORE.cancel_session(&session_id))
}

/// Guard RAII que devolve a sessão reservada para `Pending` em qualquer saída antecipada.
struct ReservationGuard<'a> {
    store: &'a CreationSessionStore,
    session_id: &'a str,
    creation_id: String,
    armed: bool,
}

impl Drop for ReservationGuard<'_> {
    fn drop(&mut self) {
        if self.armed {
            let _ = self
                .store
                .release_reserved_session(self.session_id, &self.creation_id);
        }
    }
}

pub(crate) fn confirm_and_save_wallets_inner(
    db: &LocalDatabase,
    session: &VaultSession,
    store: &CreationSessionStore,
    request: SaveWalletsRequest,
) -> Result<Vec<StoredWallet>, String> {
    let op_guard = session
        .acquire_operation()
        .map_err(|_| MSG_LOCKED.to_string())?;

    // 1. Sanitização de entrada textual antes de reservar a sessão
    let label = sanitize_metadata(&request.label, true)
        .ok_or_else(|| "WALLET_ERR_INVALID_LABEL: Rótulo inválido.".to_string())?;
    let client_name = request
        .client_name
        .as_deref()
        .map(|n| {
            sanitize_metadata(n, false)
                .map(str::to_owned)
                .ok_or_else(|| {
                    "WALLET_ERR_INVALID_CLIENT_NAME: Nome do cliente inválido.".to_string()
                })
        })
        .transpose()?;
    let client_doc = request
        .client_doc
        .as_deref()
        .map(sanitize_client_doc)
        .transpose()?;

    // 2. Reserva a sessão em memória (`Pending -> Reserved`) com rollback RAII garantido
    let reserved = store
        .reserve_session(&request.session_id)
        .map_err(|e| format!("WALLET_ERR_SESSION: {e}"))?;
    let mut reservation = ReservationGuard {
        store,
        session_id: &request.session_id,
        creation_id: reserved.creation_id.clone(),
        armed: true,
    };

    let target = WalletTarget::from_stored(&reserved.target)
        .ok_or_else(|| "WALLET_ERR_TARGET: Destino de custódia inválido.".to_string())?;

    // 3. Derivação determinística 100% no backend
    let seed = MnemonicService::to_seed(&reserved.mnemonic, "")
        .map_err(|e| format!("WALLET_ERR_SEED: {e}"))?;
    let derived_previews = DerivationService::derive_batch(
        &seed,
        reserved.account_branch,
        reserved.count,
        label,
        &reserved.network_id,
    )
    .map_err(|e| format!("WALLET_ERR_DERIVATION: {e}"))?;
    drop(seed);

    // 4. Identificador UUIDv4 (128 bits) sem colisão + timestamp RFC 3339
    let vault_id = format!(
        "{}_{}",
        target.vault_prefix(),
        uuid::Uuid::new_v4().simple()
    );
    let now_rfc3339 = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true);

    let aad = AadDomain::WalletMnemonic {
        vault_id: &vault_id,
        target: target.tag(),
    }
    .try_to_canonical_bytes()
    .map_err(|_| "WALLET_ERR_AAD".to_string())?;

    // 5. Cifra a mnemônica com a DEK vinculada à época do `op_guard`
    let envelope = op_guard
        .with_dek(|dek| {
            let wallets_subkey = Subkeys::derive_wallets_key(dek);
            VaultCrypto::encrypt_with_aead(&wallets_subkey, reserved.mnemonic.as_bytes(), &aad)
                .map_err(AccessControlError::Crypto)
        })
        .map_err(|e| {
            map_storage_error(
                "Falha ao cifrar a mnemônica no cofre",
                e,
                "WALLET_ERR_CRYPTO: Falha na custódia criptográfica do cofre.",
            )
        })?;

    let words_count = reserved.mnemonic.split_whitespace().count();
    let user_name = match target {
        WalletTarget::Dao => "ASPPIBRA DAO".to_string(),
        WalletTarget::Client => client_name.clone().unwrap_or_default(),
    };

    let secret_record = StoredSecretV2 {
        vault_id: vault_id.clone(),
        target: target.as_str().to_string(),
        envelope,
        created_at: now_rfc3339.clone(),
    };

    let intent_hash = compute_wallet_creation_intent_hash(
        target.as_str(),
        reserved.account_branch,
        reserved.count as usize,
        &reserved.network_id,
        label,
        None,
    );

    let op = WalletCreationOp {
        creation_id: reserved.creation_id.clone(),
        target: target.as_str().to_string(),
        account_branch: reserved.account_branch,
        wallet_count: reserved.count as usize,
        network_id: reserved.network_id.clone(),
        intent_hash,
        created_at: now_rfc3339,
    };

    let wallets_data: Vec<NewWalletData> = derived_previews
        .into_iter()
        .map(|preview| -> Result<NewWalletData, String> {
            let wallet_user = if user_name.is_empty() {
                preview.label.clone()
            } else {
                user_name.clone()
            };
            let pii_env = op_guard
                .with_dek(|dek| {
                    VaultCrypto::seal_wallet_pii(
                        dek,
                        &reserved.creation_id,
                        &preview.derivation_path,
                        &wallet_user,
                        client_doc.as_deref(),
                    )
                    .map_err(AccessControlError::Crypto)
                })
                .map_err(|e| {
                    map_storage_error(
                        "Falha ao cifrar PII da carteira",
                        e,
                        "WALLET_ERR_CRYPTO: Não foi possível cifrar os dados da carteira.",
                    )
                })?;
            let pii_json = serde_json::to_string(&pii_env)
                .map_err(|_| "WALLET_ERR_CRYPTO: Falha ao serializar envelope PII.".to_string())?;

            Ok(NewWalletData {
                target: target.as_str().to_string(),
                custody_type: "CUSTODIAL_LOCAL".to_string(),
                user_name: ENCRYPTED_PII_SENTINEL.to_string(),
                label: preview.label,
                derivation_path: preview.derivation_path,
                network: preview.network,
                address: preview.address,
                status: "ACTIVE".to_string(),
                kyc_status: "UNVERIFIED".to_string(),
                seed_words_count: words_count,
                vault_id: Some(vault_id.clone()),
                client_doc: None,
                pii_envelope: Some(pii_json),
            })
        })
        .collect::<Result<Vec<_>, _>>()?;

    // 6. Persistência atômica no SQLite (qualquer erro aciona `ReservationGuard::drop`)
    db.save_wallets_and_secret_atomic(secret_record, op, &wallets_data)
        .map_err(|e| {
            map_storage_error(
                "Falha ao persistir carteiras no SQLite",
                e,
                "WALLET_ERR_STORAGE: Não foi possível gravar as carteiras.",
            )
        })?;

    // 7. Commit concluído: desarma rollback e consome a sessão em memória
    reservation.armed = false;
    if let Err(e) = store.consume_reserved_session(&request.session_id, &reservation.creation_id) {
        log::warn!("[Wallets] Sessão não consumida após commit ({e}); será varrida por TTL.");
    }

    let all_wallets = op_guard
        .with_dek(|dek| Ok(db.list_wallets_decrypted(dek)))
        .map_err(|e| {
            map_storage_error(
                "Falha ao acessar DEK para listar carteiras",
                e,
                "WALLET_ERR_STORAGE: Carteiras gravadas, mas falha ao ler lista atualizada.",
            )
        })?
        .map_err(|e| {
            map_storage_error(
                "Falha ao decifrar lista de carteiras após persistência",
                e,
                "WALLET_ERR_STORAGE: Carteiras gravadas, mas falha ao ler lista atualizada.",
            )
        })?;

    Ok(all_wallets)
}

/// Confirma e sela no cofre local consumindo atomicamente a sessão em Rust.
#[tauri::command(async)]
pub fn confirm_and_save_wallets(
    db: State<'_, LocalDatabase>,
    session: State<'_, VaultSession>,
    request: SaveWalletsRequest,
) -> Result<Vec<StoredWallet>, String> {
    confirm_and_save_wallets_inner(&db, &session, &GLOBAL_CREATION_STORE, request)
}

pub(crate) fn list_stored_wallets_inner(
    db: &LocalDatabase,
    session: &VaultSession,
) -> Result<Vec<StoredWallet>, String> {
    let op_guard = session
        .acquire_operation()
        .map_err(|_| MSG_LOCKED.to_string())?;

    op_guard
        .with_dek(|dek| Ok(db.list_wallets_decrypted(dek)))
        .map_err(|e| {
            map_storage_error(
                "Falha ao acessar DEK para listar carteiras",
                e,
                "VAULT_STORAGE_ERR: Não foi possível consultar as carteiras.",
            )
        })?
        .map_err(|e| {
            map_storage_error(
                "Falha ao listar carteiras armazenadas",
                e,
                "VAULT_STORAGE_ERR: Não foi possível consultar as carteiras.",
            )
        })
}

/// Lista as carteiras armazenadas exigindo sessão de cofre desbloqueada.
#[tauri::command]
pub fn list_stored_wallets(
    db: State<'_, LocalDatabase>,
    session: State<'_, VaultSession>,
) -> Result<Vec<StoredWallet>, String> {
    list_stored_wallets_inner(&db, &session)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::step_up::MaintenanceLock;
    use crate::commands::vault_commands::{
        export_authorized_secret_inner, export_vault_backup_inner, restore_vault_backup_inner,
    };
    use crate::modules::vault::access_control::VaultHeaderV2;
    use std::fs;
    use std::sync::Arc;

    fn setup_unlocked_vault() -> (
        std::path::PathBuf,
        LocalDatabase,
        VaultSession,
        &'static str,
    ) {
        let test_dir =
            std::env::temp_dir().join(format!("devos_wallet_cmd_{}", uuid::Uuid::new_v4()));
        let db = LocalDatabase::new(test_dir.clone());
        crate::storage::migrations::MigrationManager::run_migrations(&db).unwrap();

        let master_pwd = "MasterPasswordSecure2026!";
        let (header_v2, dek) = VaultHeaderV2::init(master_pwd, "devos-desktop").unwrap();
        db.save_header_v2(&header_v2).unwrap();

        let session = VaultSession::new();
        let expected_epoch = session.current_epoch();
        session
            .unlock_with_dek(expected_epoch, Zeroizing::new(*dek))
            .unwrap();

        (test_dir, db, session, master_pwd)
    }

    #[test]
    fn test_save_wallets_request_rejects_unknown_fields() {
        let legacy_json = r#"{"session_id":"stag_1","label":"DAO","master_password":"leak"}"#;
        assert!(serde_json::from_str::<SaveWalletsRequest>(legacy_json).is_err());

        let valid_json = r#"{"session_id":"stag_1","label":"DAO"}"#;
        assert!(serde_json::from_str::<SaveWalletsRequest>(valid_json).is_ok());
    }

    #[test]
    fn test_full_custody_flow_reveal_step_up_export_and_lock_purge() {
        let (test_dir, db, session, master_pwd) = setup_unlocked_vault();
        let store = CreationSessionStore::new(60);
        let limiter = StepUpLimiter::default();

        // 1. Geração requer cofre desbloqueado e cria sessão
        let preview = generate_seed_and_preview_inner(
            &session,
            &store,
            12,
            WalletTarget::Dao,
            0,
            2,
            "Caixa Primário",
            "Arbitrum One",
        )
        .expect("Deve gerar preview");
        assert_eq!(preview.previews.len(), 2);

        // 2. Revelação com senha incorreta deve falhar
        assert!(
            reveal_pending_mnemonic_inner(
                &db,
                &session,
                &limiter,
                &store,
                &preview.session_id,
                "SenhaErrada123!".to_string(),
            )
            .is_err()
        );

        // 3. Revelação com senha correta funciona até o limite (2x) e depois falha
        let phrase = reveal_pending_mnemonic_inner(
            &db,
            &session,
            &limiter,
            &store,
            &preview.session_id,
            master_pwd.to_string(),
        )
        .expect("1ª revelação ok");
        assert_eq!(phrase.as_str().split_whitespace().count(), 12);

        assert!(
            reveal_pending_mnemonic_inner(
                &db,
                &session,
                &limiter,
                &store,
                &preview.session_id,
                master_pwd.to_string(),
            )
            .is_ok()
        );
        assert!(
            reveal_pending_mnemonic_inner(
                &db,
                &session,
                &limiter,
                &store,
                &preview.session_id,
                master_pwd.to_string(),
            )
            .is_err(),
            "3ª revelação deve ser bloqueada por RevealLimitReached"
        );

        // 4. Confirma e salva usando a função real do comando
        let saved = confirm_and_save_wallets_inner(
            &db,
            &session,
            &store,
            SaveWalletsRequest {
                session_id: preview.session_id.clone(),
                label: "Caixa Primário".to_string(),
                client_name: None,
                client_doc: None,
            },
        )
        .expect("Persistência atômica ok");
        assert_eq!(saved.len(), 2);
        assert_eq!(store.session_count(), 0);

        let vault_id = saved[0].vault_id.clone().expect("vault_id presente");
        assert!(vault_id.starts_with("dao_vault_"));

        // 5. Exportação V2 com senha incorreta DEVE falhar
        assert!(
            export_authorized_secret_inner(
                &db,
                &session,
                &limiter,
                "SenhaErrada123!".to_string(),
                vault_id.clone(),
            )
            .is_err()
        );

        // 6. Exportação V2 com senha correta retorna exatamente a mnemônica
        let exported = export_authorized_secret_inner(
            &db,
            &session,
            &limiter,
            master_pwd.to_string(),
            vault_id,
        )
        .expect("Exportação autorizada ok");
        assert_eq!(exported.as_str(), phrase.as_str());

        // 7. Bloqueio deve impedir list_stored_wallets e destruir sessões pendentes
        let _pending2 = generate_seed_and_preview_inner(
            &session,
            &store,
            12,
            WalletTarget::Dao,
            0,
            1,
            "Pendente",
            "Arbitrum One",
        )
        .unwrap();
        assert_eq!(store.session_count(), 1);

        session.lock();
        store.purge_all();
        assert_eq!(store.session_count(), 0);
        assert!(list_stored_wallets_inner(&db, &session).is_err());

        let _ = fs::remove_dir_all(test_dir);
    }

    #[test]
    fn test_concurrent_double_confirm_same_session_only_one_succeeds() {
        let (test_dir, db, session, _master_pwd) = setup_unlocked_vault();
        let db = Arc::new(db);
        let session = Arc::new(session);
        let store = Arc::new(CreationSessionStore::new(60));

        let preview = generate_seed_and_preview_inner(
            &session,
            &store,
            12,
            WalletTarget::Dao,
            0,
            1,
            "Concorrente",
            "Arbitrum One",
        )
        .unwrap();

        let barrier = Arc::new(std::sync::Barrier::new(2));
        let mut handles = Vec::new();
        for _ in 0..2 {
            let db_c = Arc::clone(&db);
            let sess_c = Arc::clone(&session);
            let store_c = Arc::clone(&store);
            let bar_c = Arc::clone(&barrier);
            let sid = preview.session_id.clone();

            handles.push(std::thread::spawn(move || {
                bar_c.wait();
                confirm_and_save_wallets_inner(
                    &db_c,
                    &sess_c,
                    &store_c,
                    SaveWalletsRequest {
                        session_id: sid,
                        label: "Concorrente".to_string(),
                        client_name: None,
                        client_doc: None,
                    },
                )
            }));
        }

        let results: Vec<_> = handles.into_iter().map(|h| h.join().unwrap()).collect();
        let ok_count = results.iter().filter(|r| r.is_ok()).count();
        assert_eq!(
            ok_count, 1,
            "Apenas uma confirmação concorrente pode vencer"
        );
        assert_eq!(store.session_count(), 0);

        let _ = fs::remove_dir_all(test_dir);
    }

    #[test]
    fn test_restore_without_manifest_fails() {
        let (test_dir, db, session, master_pwd) = setup_unlocked_vault();
        let maintenance = MaintenanceLock::default();
        let limiter = StepUpLimiter::default();

        let fake_backup = test_dir.join("backup_no_manifest.sqlite");
        db.export_backup(&fake_backup).unwrap();

        let res = restore_vault_backup_inner(
            &db,
            &session,
            &maintenance,
            &limiter,
            master_pwd.to_string(),
            fake_backup.to_string_lossy().to_string(),
        );
        assert!(res.is_err(), "Restauração sem manifesto V2 deve falhar");

        let _ = fs::remove_dir_all(test_dir);
    }

    #[test]
    fn test_wallet_pii_encrypted_at_rest_and_encrypted_backup_v3_roundtrip() {
        let (test_dir, db, session, master_pwd) = setup_unlocked_vault();
        let store = CreationSessionStore::new(60);
        let maintenance = MaintenanceLock::default();
        let limiter = StepUpLimiter::default();

        let pii_name = "Joao Carlos da Silva";
        let pii_doc = "123.456.789-00";

        let preview = generate_seed_and_preview_inner(
            &session,
            &store,
            12,
            WalletTarget::Client,
            0,
            1,
            "Cliente VIP",
            "Arbitrum One",
        )
        .expect("preview ok");

        let saved = confirm_and_save_wallets_inner(
            &db,
            &session,
            &store,
            SaveWalletsRequest {
                session_id: preview.session_id,
                label: "Cliente VIP".to_string(),
                client_name: Some(pii_name.to_string()),
                client_doc: Some(pii_doc.to_string()),
            },
        )
        .expect("save ok");

        // 1. Retorno IPC decifrado preserva user e client_doc
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].user, pii_name);
        assert_eq!(saved[0].client_doc.as_deref(), Some(pii_doc));

        // 2. No SQLite em repouso, user_name e client_doc NÃO estão em texto claro
        {
            let conn = db.get_connection().expect("conn");
            let (raw_user, raw_doc, raw_env): (String, Option<String>, Option<String>) = conn
                .query_row(
                    "SELECT user_name, client_doc, pii_envelope FROM wallets_v2 LIMIT 1",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .expect("query raw wallets_v2");
            assert_eq!(raw_user, ENCRYPTED_PII_SENTINEL);
            assert!(raw_doc.is_none());
            assert!(raw_env.is_some());
        }

        // 3. Exportação V3 gera arquivo integralmente cifrado (sem header SQLite nem PII)
        let backup_path = test_dir.join("vault_backup.devos");
        let backup_len = export_vault_backup_inner(
            &db,
            &session,
            &limiter,
            master_pwd.to_string(),
            backup_path.to_string_lossy().to_string(),
        )
        .expect("export V3 ok");
        assert!(backup_len > 0);

        let raw_backup_bytes = fs::read(&backup_path).expect("read backup");
        assert!(
            !raw_backup_bytes.starts_with(b"SQLite format 3"),
            "Backup V3 NÃO pode ser SQLite em texto claro"
        );
        let raw_backup_text = String::from_utf8_lossy(&raw_backup_bytes);
        assert!(!raw_backup_text.contains(pii_name));
        assert!(!raw_backup_text.contains(pii_doc));

        // 4. Restauração V3 decifra, valida integridade, restaura e bloqueia o cofre
        let restored = restore_vault_backup_inner(
            &db,
            &session,
            &maintenance,
            &limiter,
            master_pwd.to_string(),
            backup_path.to_string_lossy().to_string(),
        )
        .expect("restore V3 ok");
        assert!(restored);
        assert!(
            !session.is_unlocked(),
            "Cofre deve permanecer bloqueado após restauração"
        );

        // 5. Desbloqueia novamente e confirma que PII e carteiras voltaram intactas
        let h2 = db.get_header_v2().unwrap().unwrap();
        let dek = h2.unlock(master_pwd, "devos-desktop").unwrap();
        session
            .unlock_with_dek(session.current_epoch(), dek)
            .unwrap();

        let listed = list_stored_wallets_inner(&db, &session).expect("list after restore");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].user, pii_name);
        assert_eq!(listed[0].client_doc.as_deref(), Some(pii_doc));

        let _ = fs::remove_dir_all(test_dir);
    }
}
