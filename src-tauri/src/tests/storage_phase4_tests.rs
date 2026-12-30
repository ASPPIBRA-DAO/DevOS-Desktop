//! Suíte completa de testes automatizados da **Fase 4 — Armazenamento Gerenciado ASPPIBRA
//! (`asppibra_managed`), Trava *Fail-Closed* CIDv0↔v1 em `ipfs_unpin_cid`, Validação Kubo
//! `>= 0.43.0` e Rotação Multi-Provedor da Recovery Key (`A-13` completo)**.
//!
//! 100% portátil em Linux e Windows (`std::env::temp_dir()`).

use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::{Arc, Mutex};

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use zeroize::Zeroizing;

use crate::commands::ipfs_commands::{
    canonicalize_cid_v1, ipfs_unpin_cid_with_dialog_and_storage_inner,
};
use crate::modules::ipfs::daemon::parse_and_validate_kubo_semver;
use crate::modules::ipfs::{IpfsUnpinRequest, KuboClient};
use crate::modules::storage_manager::StorageRuntime;
use crate::modules::storage_manager::catalog_sync::{
    DvssPortablePayloadV1, PortableContentObjectRow, PortableFileRow, PortableFileVersionRow,
    PortableFolderRow, encode_dvss_v1,
};
use crate::modules::storage_manager::local_backup::InMemoryMonotonicAnchor;
use crate::modules::storage_manager::models::{RecordingStorageEventSink, RestoreTargetPolicy};
use crate::modules::storage_manager::providers::asppibra_provider::{
    ASPPIBRA_STORAGE_API_ENV, AsppibraManagedProvider, AsppibraSessionCredentials,
    resolve_asppibra_api_base_url_from_env, seal_asppibra_credentials_0x13,
    unseal_asppibra_credentials_0x13,
};
use crate::modules::storage_manager::recovery::{RecoveryWordCheck, SmkRecoveryEnvelope};
use crate::modules::storage_manager::restore_session::{
    PendingRemoteRestoreStore, RemoteRestoreSnapshotEntry,
};
use crate::modules::vault::VaultSession;
use crate::modules::vault::access_control::VaultHeaderV2;
use crate::modules::vault::encryption::SmkSubkeys;
use crate::shared::dialog_port::FakeDialogPort;
use crate::storage::{LocalDatabase, MigrationManager};

struct TestTempDir {
    path: PathBuf,
}

impl TestTempDir {
    fn new(prefix: &str) -> Self {
        let base_dir = std::env::temp_dir();
        for _ in 0..16 {
            let candidate = base_dir.join(format!(
                "devos_p4_{}_{}_{}",
                prefix,
                std::process::id(),
                rand::random::<u128>()
            ));
            match fs::create_dir(&candidate) {
                Ok(()) => return Self { path: candidate },
                Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
                Err(e) => panic!(
                    "Falha ao criar dir temporário '{}': {e}",
                    candidate.display()
                ),
            }
        }
        panic!("Não foi possível criar diretório temporário exclusivo para '{prefix}'");
    }

    fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TestTempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

/// Serializa testes que alteram variáveis de ambiente de processo (`DEVOS_ASPPIBRA_STORAGE_API_URL`, `*_PROXY`).
static ENV_MUTEX: Mutex<()> = Mutex::new(());

async fn setup_unlocked_node(
    root: &Path,
    password: &str,
) -> (
    Arc<LocalDatabase>,
    Arc<VaultSession>,
    StorageRuntime,
    Arc<RecordingStorageEventSink>,
) {
    let vault_db = Arc::new(LocalDatabase::new(root.join("devos_vault")));
    MigrationManager::run_migrations(&vault_db).unwrap();
    let (hdr, dek) = VaultHeaderV2::init(password, "devos-desktop").unwrap();
    vault_db.save_header_v2(&hdr).unwrap();

    let session = Arc::new(VaultSession::new());
    let ep = session.current_epoch();
    session.unlock_with_dek(ep, Zeroizing::new(*dek)).unwrap();

    let sink = Arc::new(RecordingStorageEventSink::default());
    let anchor = Arc::new(InMemoryMonotonicAnchor::new_enabled());
    let rt = StorageRuntime::new(
        Arc::clone(&vault_db),
        root.join("storage_db"),
        root.join("storage_store"),
        anchor,
        sink.clone(),
    );
    rt.unlock_from_vault_session(Arc::clone(&session))
        .await
        .unwrap();
    (vault_db, session, rt, sink)
}

async fn spawn_single_response_http_server(
    status_line: &'static str,
    content_type: &'static str,
    body: Vec<u8>,
) -> (String, tokio::task::JoinHandle<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let handle = tokio::spawn(async move {
        let (mut sock, _) = listener.accept().await.unwrap();
        let mut req_buf = vec![0u8; 8192];
        let n = sock.read(&mut req_buf).await.unwrap_or(0);
        let raw_req = String::from_utf8_lossy(&req_buf[..n]).into_owned();
        let header = format!(
            "HTTP/1.1 {status_line}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        );
        let _ = sock.write_all(header.as_bytes()).await;
        let _ = sock.write_all(&body).await;
        let _ = sock.shutdown().await;
        raw_req
    });
    (format!("http://{addr}"), handle)
}

// -----------------------------------------------------------------------------
// 1. A-13: ASPPIBRA Managed Provider, .no_proxy(), 302 block, AAD 0x13 e NO Bearer leak ao gateway
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_a13_asppibra_provider_endpoint_validator_and_no_bearer_leak_to_gateway() {
    // 1a. Validação estrita da variável `DEVOS_ASPPIBRA_STORAGE_API_URL`
    {
        let _g = ENV_MUTEX.lock().unwrap_or_else(|p| p.into_inner());
        let prev = std::env::var_os(ASPPIBRA_STORAGE_API_ENV);

        // SAFETY: protegido por `ENV_MUTEX` contra execução concorrente entre testes.
        unsafe {
            std::env::remove_var(ASPPIBRA_STORAGE_API_ENV);
        }
        assert!(
            resolve_asppibra_api_base_url_from_env()
                .unwrap_err()
                .contains("STORAGE_ERR_PROVIDER_CONFIG")
        );

        unsafe {
            std::env::set_var(
                ASPPIBRA_STORAGE_API_ENV,
                "http://api.asppibra.com/v1/storage",
            );
        }
        assert!(resolve_asppibra_api_base_url_from_env().is_err());

        unsafe {
            std::env::set_var(
                ASPPIBRA_STORAGE_API_ENV,
                "https://api.asppibra.com:8443/v1/storage",
            );
        }
        assert!(resolve_asppibra_api_base_url_from_env().is_err());

        unsafe {
            std::env::set_var(
                ASPPIBRA_STORAGE_API_ENV,
                "https://evil.example.com/v1/storage",
            );
        }
        assert!(resolve_asppibra_api_base_url_from_env().is_err());

        unsafe {
            std::env::set_var(
                ASPPIBRA_STORAGE_API_ENV,
                "https://api.asppibra.com/v1/storage/",
            );
        }
        assert_eq!(
            resolve_asppibra_api_base_url_from_env().unwrap(),
            "https://api.asppibra.com/v1/storage"
        );

        unsafe {
            match prev {
                Some(v) => std::env::set_var(ASPPIBRA_STORAGE_API_ENV, v),
                None => std::env::remove_var(ASPPIBRA_STORAGE_API_ENV),
            }
        }
    }

    // 1b. Selagem e abertura da sessão individual sob AAD `0x13` (falha se `vault_id` divergir)
    let storage_key = [0x5Au8; 32];
    let creds = AsppibraSessionCredentials {
        session_token: "sess_tok_client_only_xyz".to_string(),
        account_hint: "op***@asppibra.org".to_string(),
        quota_bytes: Some(50 * 1024 * 1024 * 1024),
        used_bytes: 1024,
        gateway_base_url: None,
    };
    let sealed = seal_asppibra_credentials_0x13(&storage_key, "vault-A", &creds).unwrap();
    assert!(!sealed.contains("sess_tok_client_only_xyz"));
    let reopened = unseal_asppibra_credentials_0x13(&storage_key, "vault-A", &sealed).unwrap();
    assert_eq!(reopened.session_token, "sess_tok_client_only_xyz");
    assert!(unseal_asppibra_credentials_0x13(&storage_key, "vault-B", &sealed).is_err());

    // 1c. `.no_proxy()`: ignora HTTP_PROXY/HTTPS_PROXY/ALL_PROXY e rejeita 302
    let (pins_url, pins_srv) = spawn_single_response_http_server(
        "200 OK",
        "application/json",
        br#"{"results":[{"requestid":"req-1","pin":{"name":"blob.devosenc","cid":"bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"},"sizeBytes":42}]}"#.to_vec(),
    )
    .await;
    let provider = AsppibraManagedProvider::new_with_mock_base_url(pins_url).unwrap();
    let list = provider
        .list_remote_objects("tok_secret_backend_only", None)
        .await
        .unwrap();
    let pins_req = pins_srv.await.unwrap();
    assert_eq!(list.len(), 1);
    assert!(
        pins_req
            .to_ascii_lowercase()
            .contains("authorization: bearer tok_secret_backend_only"),
        "Backend ASPPIBRA deve receber Authorization: Bearer individual da sessão"
    );

    // 1d. Download autenticado do backend envia Bearer; download de gateway JAMAIS envia Bearer!
    let (obj_url, obj_srv) = spawn_single_response_http_server(
        "200 OK",
        "application/octet-stream",
        b"encrypted-blob-bytes".to_vec(),
    )
    .await;
    let obj_provider = AsppibraManagedProvider::new_with_mock_base_url(obj_url).unwrap();
    let got_obj = obj_provider
        .download_object_bytes("tok_secret_backend_only", "req-1", 1024)
        .await
        .unwrap();
    let obj_req = obj_srv.await.unwrap();
    assert_eq!(got_obj, b"encrypted-blob-bytes");
    assert!(
        obj_req
            .to_ascii_lowercase()
            .contains("authorization: bearer tok_secret_backend_only")
    );

    let (gw_url, gw_srv) = spawn_single_response_http_server(
        "200 OK",
        "application/octet-stream",
        b"public-gateway-cipher-bytes".to_vec(),
    )
    .await;
    let got_gw = obj_provider
        .download_from_gateway_without_bearer(
            &gw_url,
            "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
            1024,
        )
        .await
        .unwrap();
    let gw_req = gw_srv.await.unwrap();
    assert_eq!(got_gw, b"public-gateway-cipher-bytes");
    assert!(
        !gw_req.to_ascii_lowercase().contains("authorization:"),
        "VIOLAÇÃO DE SEGURANÇA: Authorization: Bearer JAMAIS pode ser enviado ao gateway!"
    );

    // 1e. Redirect 302 bloqueado (`Policy::none()`)
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let redir_addr = listener.local_addr().unwrap();
    let redir_srv = tokio::spawn(async move {
        let (mut sock, _) = listener.accept().await.unwrap();
        let mut buf = [0u8; 2048];
        let _ = sock.read(&mut buf).await;
        let _ = sock
            .write_all(
                b"HTTP/1.1 302 Found\r\nLocation: http://169.254.169.254/latest/meta-data\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            )
            .await;
    });
    let redir_provider =
        AsppibraManagedProvider::new_with_mock_base_url(format!("http://{redir_addr}")).unwrap();
    let redir_err = redir_provider
        .list_remote_objects("tok_x", None)
        .await
        .unwrap_err();
    let _ = redir_srv.await;
    assert!(redir_err.contains("STORAGE_ERR_SSRF_BLOCKED"));

    // 1f. Consentimento obrigatório
    assert!(
        redir_provider
            .create_client_session(false)
            .await
            .unwrap_err()
            .contains("STORAGE_ERR_VALIDATION")
    );
}

// -----------------------------------------------------------------------------
// 2. A-13: Restauração Remota Pré-Cofre via ASPPIBRA (PC original desligado)
// -----------------------------------------------------------------------------

#[test]
fn test_a13_asppibra_remote_restore_off_host_simulation() {
    let temp = TestTempDir::new("asppibra_restore");

    // Origem remota: gera SMK + Recovery Key de 24 palavras + snapshot .dvss v1 portátil
    let origin_vault_id = "vault-asppibra-origin-001";
    let origin_smk = Zeroizing::new([0x33u8; 32]);
    let origin_storage_key = SmkSubkeys::derive_storage_key(&origin_smk);
    let (rec_env, words) =
        SmkRecoveryEnvelope::seal_smk_with_new_mnemonic(origin_vault_id, &origin_smk).unwrap();

    let payload = DvssPortablePayloadV1 {
        min_local_manifest_seq: 0,
        vault_folders: vec![PortableFolderRow {
            id: "f-root".to_string(),
            parent_id: None,
            name: "Custodia ASPPIBRA".to_string(),
            system_category: None,
            is_favorited: 0,
            created_utc: "2026-12-30T00:00:00Z".to_string(),
        }],
        vault_files: vec![PortableFileRow {
            file_id: "file-asp-1".to_string(),
            folder_id: "f-root".to_string(),
            display_name: "escritura.pdf".to_string(),
            extension: "pdf".to_string(),
            mime_type: "application/pdf".to_string(),
            category: "documents".to_string(),
            is_favorited: 1,
            catalog_state: "ACTIVE".to_string(),
            trashed_utc: None,
            created_utc: "2026-12-30T00:00:00Z".to_string(),
            updated_utc: "2026-12-30T00:00:00Z".to_string(),
        }],
        file_versions: vec![PortableFileVersionRow {
            file_id: "file-asp-1".to_string(),
            version_number: 1,
            object_id: "obj-asp-1".to_string(),
            created_utc: "2026-12-30T00:00:00Z".to_string(),
        }],
        content_objects: vec![PortableContentObjectRow {
            object_id: "obj-asp-1".to_string(),
            plaintext_sha256: "aa".repeat(32),
            plaintext_size_bytes: 512,
            ciphertext_sha256: Some("bb".repeat(32)),
            ciphertext_size_bytes: Some(580),
            format_version: Some(1),
            wrapped_fek_aead: Some("cc".repeat(48)),
            volume_id: "internal".to_string(),
            blob_rel_path: "blobs/obj-asp-1.devosenc".to_string(),
            local_state: "VERIFIED".to_string(),
            protection_state: "ENCRYPTED".to_string(),
        }],
        sync_replicas: vec![],
        public_publications: vec![],
        retained_object_ids: vec![],
    };

    let (hdr, wire) = encode_dvss_v1(
        &origin_storage_key,
        origin_vault_id,
        "snap-asppibra-1",
        None,
        1,
        "device-origin-offline",
        1,
        rec_env,
        &payload,
    )
    .unwrap();

    // Máquina limpa (PC original desligado!)
    let clean_vault_db = LocalDatabase::new(temp.path().join("clean_vault"));
    let clean_storage_db = crate::storage::storage_database::StorageDatabase::new(
        temp.path().join("clean_storage_db"),
        temp.path().join("clean_storage_store"),
    );

    let store = PendingRemoteRestoreStore::new();
    let creds = AsppibraSessionCredentials {
        session_token: "restore_tok".to_string(),
        account_hint: "cl***@asppibra.org".to_string(),
        quota_bytes: Some(10_000_000),
        used_bytes: 580,
        gateway_base_url: None,
    };
    let (session_id, _) = store
        .create_asppibra_session(
            creds,
            vec![RemoteRestoreSnapshotEntry {
                remote_ref: "req-snap-1".to_string(),
                header: hdr,
                wire_bytes: wire,
            }],
        )
        .unwrap();

    let inspect = store.inspect_session(&session_id, &clean_vault_db).unwrap();
    assert_eq!(inspect.vault_id, origin_vault_id);
    assert_eq!(inspect.snapshot_id, "snap-asppibra-1");
    assert!(!inspect.existing_local_wallets_or_dids);

    let res = store
        .execute_restore(
            &session_id,
            &clean_vault_db,
            &clean_storage_db,
            None,
            &words,
            &RestoreTargetPolicy::Clean {
                new_master_password: "CleanMachine#Password2026".to_string(),
            },
            None,
        )
        .unwrap();

    assert_eq!(res.restored_vault_id, origin_vault_id);
    assert_eq!(res.restored_files_count, 1);
    assert!(res.marked_unlinked_restored);

    // Sessão foi consumida e limpa da RAM
    assert!(store.inspect_session(&session_id, &clean_vault_db).is_err());

    // Confirma catálogo restaurado em SQLCipher sob a SMK recuperada
    let files_count = clean_storage_db
        .with_writer(|conn| {
            conn.query_row(
                "SELECT COUNT(*) FROM vault_files WHERE display_name = 'escritura.pdf'",
                [],
                |r| r.get::<_, i64>(0),
            )
            .map_err(|e| format!("{e}"))
        })
        .unwrap();
    assert_eq!(files_count, 1);
}

// -----------------------------------------------------------------------------
// 3. A-13: Trava Fail-Closed CIDv0 <-> CIDv1 em `ipfs_unpin_cid`
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_a13_ipfs_unpin_cid_blocks_equivalent_cidv0_and_cidv1_fail_closed() {
    let temp = TestTempDir::new("cid_lock");
    let (_, session, rt, _) = setup_unlocked_node(temp.path(), "DevOS#Phase4!CidLock").await;

    // Par real matematicamente equivalente (CIDv0 <-> CIDv1 dag-pb sha2-256)
    let cid_v0 = "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG";
    let cid_v1 = canonicalize_cid_v1(cid_v0).unwrap();
    assert_ne!(cid_v0, cid_v1);
    assert!(cid_v1.starts_with('b'));
    assert_eq!(cid_v1, cid::Cid::from_str(&cid_v1).unwrap().to_string());

    // Segundo par para `remote_snapshots`
    let cid2_v0 = "QmPZ9gcCEpqKTo6aq61g2nXGUhM4iCL3ewB6LDXZCtioEB";
    let cid2_v1 = canonicalize_cid_v1(cid2_v0).unwrap();

    // Registra CIDv1 em `sync_replicas` (PINNED) e CIDv0 em `remote_snapshots` (RETAINED)
    rt.storage_db()
        .with_writer(|conn| {
            conn.execute(
                "INSERT INTO content_objects (
                    object_id, plaintext_sha256, plaintext_size_bytes, ciphertext_sha256,
                    ciphertext_size_bytes, format_version, wrapped_fek_aead, volume_id,
                    blob_rel_path, local_state, protection_state
                 ) VALUES (
                    'obj-cid-1', ?1, 100, ?2, 160, 1, ?3, 'internal',
                    'blobs/obj-cid-1.devosenc', 'VERIFIED', 'ENCRYPTED'
                 )",
                rusqlite::params!["11".repeat(32), "22".repeat(32), "33".repeat(48)],
            )
            .map_err(|e| format!("{e}"))?;
            conn.execute(
                "INSERT OR IGNORE INTO provider_configs (provider, enabled, remote_deletions_suspended)
                 VALUES ('asppibra_managed', 1, 0)",
                [],
            )
            .map_err(|e| format!("{e}"))?;
            conn.execute(
                "INSERT INTO sync_replicas (object_id, provider, remote_ref, cid_canonical_v1, replica_state)
                 VALUES ('obj-cid-1', 'asppibra_managed', 'req-1', ?1, 'PINNED')",
                rusqlite::params![&cid_v1],
            )
            .map_err(|e| format!("{e}"))?;
            conn.execute(
                "INSERT INTO remote_snapshots (
                    snapshot_id, provider, snapshot_seq, writer_device_id, writer_lease_epoch,
                    remote_ref, cid_canonical_v1, retention_state, created_utc
                 ) VALUES ('snap-cid-1', 'asppibra_managed', 1, 'dev-1', 1, 'req-snap', ?1, 'RETAINED', '2026-12-30T00:00:00Z')",
                rusqlite::params![cid2_v0],
            )
            .map_err(|e| format!("{e}"))?;
            Ok(())
        })
        .unwrap();

    let client = KuboClient::new().unwrap();
    let dialog = FakeDialogPort::new(None, None, true);

    // Tenta despinar o CIDv0 quando o catálogo guarda CIDv1 -> BLOQUEADO fail-closed ANTES do modal!
    let err1 = ipfs_unpin_cid_with_dialog_and_storage_inner(
        &session,
        Some(&rt),
        &dialog,
        &client,
        IpfsUnpinRequest {
            cid: cid_v0.to_string(),
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: false,
        },
    )
    .await
    .unwrap_err();
    assert!(
        err1.contains("STORAGE_ERR_CUSTODY_LOCKED") && err1.contains("sync_replicas"),
        "Erro inesperado ao bloquear CIDv0↔v1 em sync_replicas: {err1}"
    );

    // Tenta despinar o CIDv1 quando `remote_snapshots` guarda CIDv0 -> BLOQUEADO fail-closed!
    let err2 = ipfs_unpin_cid_with_dialog_and_storage_inner(
        &session,
        Some(&rt),
        &dialog,
        &client,
        IpfsUnpinRequest {
            cid: cid2_v1,
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: false,
        },
    )
    .await
    .unwrap_err();
    assert!(
        err2.contains("STORAGE_ERR_CUSTODY_LOCKED") && err2.contains("remote_snapshots"),
        "Erro inesperado ao bloquear CIDv1↔v0 em remote_snapshots: {err2}"
    );

    // CID completamente alheio passa pela trava de custódia (usuário cancela modal de forma limpa)
    let cancel_dlg = FakeDialogPort::new(None, None, false);
    let unrelated = ipfs_unpin_cid_with_dialog_and_storage_inner(
        &session,
        Some(&rt),
        &cancel_dlg,
        &client,
        IpfsUnpinRequest {
            cid: "QmUNLLsPACCz1vLxQVkXqqLX5R1X345qqfHbsf67hvA3Nn".to_string(),
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: false,
        },
    )
    .await
    .unwrap();
    assert!(unrelated.cancelled);
}

// -----------------------------------------------------------------------------
// 4. Rotação Multi-Provedor da Recovery Key (1/N falha preserva chave antiga)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_phase4_multi_provider_rotation_preserves_old_key_on_partial_failure() {
    let temp = TestTempDir::new("rotation_multi");
    let (vault_db, session, rt, sink) =
        setup_unlocked_node(temp.path(), "DevOS#Phase4!Rotation").await;

    // 1. Confirma Recovery Key inicial
    let (init_session_id, init_words, _meta) = rt
        .generate_storage_recovery_key(&session, "DevOS#Phase4!Rotation", false)
        .unwrap();
    let old_words: Vec<Zeroizing<String>> = init_words
        .iter()
        .map(|w| Zeroizing::new(w.clone()))
        .collect();
    let old_checks = vec![RecoveryWordCheck {
        index: 0,
        word: init_words[0].clone(),
    }];
    let confirmed = rt
        .confirm_storage_recovery_key(&session, &init_session_id, &old_checks, false)
        .unwrap();
    assert!(confirmed.confirmed);

    // Garante seed dos dois provedores em `provider_configs` (FK de `key_rotation_state`)
    rt.storage_db()
        .with_writer(|conn| {
            for p in ["google_drive", "asppibra_managed"] {
                conn.execute(
                    "INSERT OR IGNORE INTO provider_configs (provider, enabled, remote_deletions_suspended)
                     VALUES (?1, 1, 0)",
                    rusqlite::params![p],
                )
                .map_err(|e| format!("{e}"))?;
            }
            Ok(())
        })
        .unwrap();

    // Prepara novo envelope para simular rotação
    let hdr_before = vault_db.get_storage_vault_header().unwrap().unwrap();
    let old_smk = SmkRecoveryEnvelope::unseal_smk_with_words(
        hdr_before.smk_recovery_envelope.as_deref().unwrap(),
        &hdr_before.vault_id,
        &old_words,
    )
    .unwrap();
    let (new_env, new_words) =
        SmkRecoveryEnvelope::seal_smk_with_new_mnemonic(&hdr_before.vault_id, &old_smk).unwrap();
    let new_env_json = serde_json::to_string(&new_env).unwrap();

    // 2. Falha parcial (google_drive OK, asppibra_managed ERR) -> preserva chave ANTERIOR ativa!
    let partial = rt
        .apply_multi_provider_rotation_results(
            &session,
            "rot-1",
            &new_env_json,
            &[
                ("google_drive".to_string(), Ok("snap-gd-rot1".to_string())),
                (
                    "asppibra_managed".to_string(),
                    Err("network timeout".to_string()),
                ),
            ],
        )
        .unwrap();
    assert_eq!(partial.status, "pending_providers");

    {
        let alerts = sink.provider_alerts.lock().unwrap();
        assert!(
            alerts.iter().any(|a| a.code == "ROTATION_SYNC_PENDING"),
            "Deve emitir alerta ROTATION_SYNC_PENDING em falha parcial"
        );
    }

    // Chave antiga ainda abre a SMK ativa!
    let hdr_mid = vault_db.get_storage_vault_header().unwrap().unwrap();
    assert!(hdr_mid.pending_smk_recovery_envelope.is_some());
    assert!(
        SmkRecoveryEnvelope::unseal_smk_with_words(
            hdr_mid.smk_recovery_envelope.as_deref().unwrap(),
            &hdr_mid.vault_id,
            &old_words,
        )
        .is_ok()
    );

    // 3. Confirmação integral (ambos OK) -> promove nova Recovery Key e limpa pendência
    let complete = rt
        .apply_multi_provider_rotation_results(
            &session,
            "rot-1",
            &new_env_json,
            &[
                ("google_drive".to_string(), Ok("snap-gd-rot1".to_string())),
                (
                    "asppibra_managed".to_string(),
                    Ok("snap-asp-rot1".to_string()),
                ),
            ],
        )
        .unwrap();
    assert_eq!(complete.status, "activated");
    assert!(complete.recovery_confirmed);

    let hdr_after = vault_db.get_storage_vault_header().unwrap().unwrap();
    assert!(hdr_after.pending_smk_recovery_envelope.is_none());
    assert!(
        SmkRecoveryEnvelope::unseal_smk_with_words(
            hdr_after.smk_recovery_envelope.as_deref().unwrap(),
            &hdr_after.vault_id,
            &new_words,
        )
        .is_ok()
    );

    // Confirma linhas de auditoria em `key_rotation_state`
    let confirmed_rows: i64 = rt
        .storage_db()
        .with_writer(|conn| {
            conn.query_row(
                "SELECT COUNT(*) FROM key_rotation_state WHERE rotation_id = 'rot-1' AND status = 'CONFIRMED'",
                [],
                |r| r.get(0),
            )
            .map_err(|e| format!("{e}"))
        })
        .unwrap();
    assert_eq!(confirmed_rows, 2);
}

// -----------------------------------------------------------------------------
// 5. Bloco D #44: Validação de Versão Mínima do Kubo (>= 0.43.0)
// -----------------------------------------------------------------------------

#[test]
fn test_phase4_kubo_minimum_semver_0_43_0() {
    assert!(
        parse_and_validate_kubo_semver("kubo version 0.42.9")
            .unwrap_err()
            .contains("STORAGE_ERR_KUBO_VERSION")
    );
    assert!(parse_and_validate_kubo_semver("0.42.0").is_err());
    assert!(parse_and_validate_kubo_semver("invalid").is_err());
    assert_eq!(
        parse_and_validate_kubo_semver("kubo 0.43.0").unwrap(),
        (0, 43, 0)
    );
    assert_eq!(
        parse_and_validate_kubo_semver("v0.43.1-rc1").unwrap(),
        (0, 43, 1)
    );
    assert_eq!(
        parse_and_validate_kubo_semver("kubo version 1.0.0").unwrap(),
        (1, 0, 0)
    );
}
