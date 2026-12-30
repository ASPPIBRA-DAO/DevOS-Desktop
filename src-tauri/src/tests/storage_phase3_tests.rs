//! Suíte completa de testes automatizados da **Fase 3 — Google Drive, `.dvss` v1 (*Single-Writer*),
//! Restauração Remota Pré-Cofre, Exclusão Segura de Original (`A-12`) e `ProviderEndpointValidator` (`A-13` base)**.
//!
//! 100% portátil em Linux e Windows (`std::env::temp_dir()`).

use std::fs;
use std::io::{ErrorKind, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use sha2::{Digest, Sha256};
use tokio::net::TcpListener;
use tokio_util::sync::CancellationToken;
use zeroize::Zeroizing;

use crate::commands::storage_commands::storage_create_folder_inner;
use crate::modules::storage_manager::StorageRuntime;
use crate::modules::storage_manager::catalog_sync::{
    ConflictDetectionOutcome, DVSS_MAX_DECOMPRESSED_BYTES, DvssPortablePayloadV1,
    PortableContentObjectRow, PortableFileRow, PortableFileVersionRow, PortableFolderRow,
    PortableSyncReplicaRow, apply_portable_payload_in_db, compress_dvss_zstd, decode_dvss_v1,
    decompress_dvss_zstd_bounded, detect_single_writer_conflict, encode_dvss_v1,
    expire_retained_snapshots_in_conn, export_portable_payload_from_conn,
    suspend_remote_deletions_for_provider,
};
use crate::modules::storage_manager::custody::{ImportTarget, import_external_file_blocking};
use crate::modules::storage_manager::local_backup::InMemoryMonotonicAnchor;
use crate::modules::storage_manager::models::{RecordingStorageEventSink, RestoreTargetPolicy};
use crate::modules::storage_manager::original_source::{
    detect_cloud_sync_vendor, relink_original_source_blocking, remove_original_source_blocking,
};
use crate::modules::storage_manager::providers::endpoint_validator::{
    GOOGLE_DRIVE_ALLOWED_HOSTS, PinnedPublicIpResolver, ProviderEndpointValidator, is_forbidden_ip,
    validate_resolved_addrs,
};
use crate::modules::storage_manager::providers::google_drive::{
    DriveApiEndpoints, GoogleDriveCredentials, GoogleDriveProvider, build_google_auth_url,
    generate_oauth_state, generate_pkce_pair, mask_email_hint,
    resolve_google_drive_client_id_from_env, seal_provider_credentials_0x13,
    unseal_provider_credentials_0x13, wait_for_oauth_loopback_code,
};
use crate::modules::storage_manager::recovery::{RecoveryWordCheck, SmkRecoveryEnvelope};
use crate::modules::storage_manager::restore_session::{
    PendingRemoteRestoreStore, RemoteRestoreSnapshotEntry,
};
use crate::modules::vault::VaultSession;
use crate::modules::vault::access_control::VaultHeaderV2;
use crate::storage::{LocalDatabase, MigrationManager};

struct TestTempDir {
    path: PathBuf,
}

impl TestTempDir {
    fn new(prefix: &str) -> Self {
        let base_dir = std::env::temp_dir();
        for _ in 0..16 {
            let candidate = base_dir.join(format!(
                "devos_p3_{}_{}_{}",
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

fn sha256_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    hex::encode(h.finalize())
}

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

async fn file_id_for_object(rt: &StorageRuntime, object_id: &str) -> String {
    let oid = object_id.to_string();
    rt.storage_db()
        .with_reader(move |conn| {
            conn.query_row(
                "SELECT file_id FROM file_versions WHERE object_id = ?1 LIMIT 1",
                rusqlite::params![&oid],
                |r| r.get::<_, String>(0),
            )
            .map_err(|e| format!("{e}"))
        })
        .await
        .unwrap()
}

// -----------------------------------------------------------------------------
// A-13 base: ProviderEndpointValidator Anti-SSRF, DNS Pinning e .no_proxy()
// -----------------------------------------------------------------------------

#[test]
fn test_a13_endpoint_validator_blocks_ssrf_ips_schemes_ports_and_non_allowlisted_hosts() {
    let forbidden_ips: Vec<IpAddr> = vec![
        IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1)),
        IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1)),
        IpAddr::V4(Ipv4Addr::new(172, 16, 5, 4)),
        IpAddr::V4(Ipv4Addr::new(192, 168, 1, 10)),
        IpAddr::V4(Ipv4Addr::new(169, 254, 169, 254)),
        IpAddr::V4(Ipv4Addr::new(100, 64, 0, 1)),
        IpAddr::V4(Ipv4Addr::new(0, 0, 0, 0)),
        IpAddr::V4(Ipv4Addr::new(224, 0, 0, 1)),
        IpAddr::V6(Ipv6Addr::LOCALHOST),
        IpAddr::V6(Ipv6Addr::UNSPECIFIED),
        IpAddr::V6("fc00::1".parse().unwrap()),
        IpAddr::V6("fd12:3456:789a::1".parse().unwrap()),
        IpAddr::V6("fe80::1".parse().unwrap()),
        IpAddr::V6("::ffff:127.0.0.1".parse().unwrap()),
        IpAddr::V6("::ffff:169.254.169.254".parse().unwrap()),
        IpAddr::V6("::ffff:10.0.0.5".parse().unwrap()),
    ];

    for ip in forbidden_ips {
        assert!(
            is_forbidden_ip(ip),
            "IP proibido deveria ser bloqueado: {ip}"
        );
        let addr = SocketAddr::new(ip, 443);
        assert!(validate_resolved_addrs("www.googleapis.com", &[addr]).is_err());
        assert!(
            PinnedPublicIpResolver::from_validated_addrs(
                "www.googleapis.com".to_string(),
                vec![addr]
            )
            .is_err()
        );
    }

    // IP público legítimo é aceito
    let public_ip = IpAddr::V4(Ipv4Addr::new(142, 250, 79, 234));
    assert!(!is_forbidden_ip(public_ip));
    assert!(
        PinnedPublicIpResolver::from_validated_addrs(
            "www.googleapis.com".to_string(),
            vec![SocketAddr::new(public_ip, 443)]
        )
        .is_ok()
    );

    // URLs inválidas: HTTP, porta != 443, IP literal, host fora da allowlist, credenciais, query
    for bad_url in [
        "http://www.googleapis.com/drive/v3/files",
        "https://www.googleapis.com:8443/drive/v3/files",
        "https://142.250.79.234/drive/v3/files",
        "https://evil.example.com/drive/v3/files",
        "https://user:pass@www.googleapis.com/drive/v3/files",
        "https://www.googleapis.com/drive/v3/files?foo=bar",
    ] {
        assert!(
            ProviderEndpointValidator::validate_https_endpoint(bad_url, GOOGLE_DRIVE_ALLOWED_HOSTS)
                .is_err(),
            "Endpoint inválido deveria ser recusado: {bad_url}"
        );
    }

    assert!(
        ProviderEndpointValidator::validate_https_endpoint(
            "https://www.googleapis.com/drive/v3/files",
            GOOGLE_DRIVE_ALLOWED_HOSTS
        )
        .is_ok()
    );
}

#[tokio::test]
async fn test_a13_no_proxy_ignores_proxy_env_and_blocks_302_redirect() {
    // Define proxy inválido no processo para provar que `.no_proxy()` o ignora completamente
    // SAFETY: executado de forma localizada para validar comportamento de `.no_proxy()`.
    unsafe {
        std::env::set_var("HTTP_PROXY", "http://127.0.0.1:1");
        std::env::set_var("HTTPS_PROXY", "http://127.0.0.1:1");
        std::env::set_var("ALL_PROXY", "http://127.0.0.1:1");
    }

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let server = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = tokio::io::AsyncReadExt::read(&mut sock, &mut buf).await;
            let resp = "HTTP/1.1 302 Found\r\nLocation: http://169.254.169.254/latest/meta-data/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
            let _ = tokio::io::AsyncWriteExt::write_all(&mut sock, resp.as_bytes()).await;
        }
    });

    let endpoints = DriveApiEndpoints {
        auth_url: format!("http://{addr}/auth"),
        token_url: format!("http://{addr}/token"),
        files_url: format!("http://{addr}/files"),
        upload_url: format!("http://{addr}/upload"),
        about_url: format!("http://{addr}/about"),
    };
    let drive =
        GoogleDriveProvider::new_with_mock_endpoints("test-client".to_string(), endpoints).unwrap();
    let err = drive
        .download_file_bytes("bearer-secret", "file-1", 1024)
        .await
        .unwrap_err();
    assert!(
        err.contains("STORAGE_ERR_SSRF_BLOCKED") || err.contains("Redirecionamento"),
        "Esperava bloqueio de redirect 302 via Policy::none, obtido: {err}"
    );
    server.abort();

    unsafe {
        std::env::remove_var("HTTP_PROXY");
        std::env::remove_var("HTTPS_PROXY");
        std::env::remove_var("ALL_PROXY");
    }
}

#[tokio::test]
async fn test_google_drive_oauth_pkce_state_and_domain_0x13_credentials() {
    // 1. Sem DEVOS_GOOGLE_DRIVE_CLIENT_ID retorna erro orientado limpo
    unsafe {
        std::env::remove_var("DEVOS_GOOGLE_DRIVE_CLIENT_ID");
    }
    let env_err = resolve_google_drive_client_id_from_env().unwrap_err();
    assert!(env_err.contains("STORAGE_ERR_PROVIDER_CONFIG"));

    // 2. PKCE S256 + URL com escopo mínimo drive.file + callback loopback validando state
    let pkce = generate_pkce_pair();
    let state = generate_oauth_state();
    let url = build_google_auth_url(
        "https://accounts.google.com/o/oauth2/v2/auth",
        "demo-client-id",
        "http://127.0.0.1:43210/oauth/callback",
        &state,
        &pkce.challenge,
    )
    .unwrap();
    assert!(url.contains("drive.file"));
    assert!(url.contains("code_challenge_method=S256"));

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let state_clone = state.clone();
    let client_task = tokio::spawn(async move {
        let mut s = tokio::net::TcpStream::connect(addr).await.unwrap();
        let req = format!(
            "GET /oauth/callback?code=auth123&state={state_clone} HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n"
        );
        let _ = tokio::io::AsyncWriteExt::write_all(&mut s, req.as_bytes()).await;
    });
    let code = wait_for_oauth_loopback_code(listener, &state, Duration::from_secs(3))
        .await
        .unwrap();
    assert_eq!(code, "auth123");
    let _ = client_task.await;

    // 3. Selagem AAD 0x13 rejeita adulteração ou troca de provider/vault_id
    let sk = [0x44u8; 32];
    let creds = GoogleDriveCredentials {
        access_token: "ya29.secret-access".to_string(),
        refresh_token: Some("1//secret-refresh".to_string()),
        expires_at_unix_secs: Some(1_900_000_000),
        account_hint: mask_email_hint("operador@asppibra.org"),
        app_folder_id: Some("folder-xyz".to_string()),
    };
    assert_eq!(creds.account_hint, "op***@asppibra.org");
    let sealed = seal_provider_credentials_0x13(&sk, "vault-1", "google_drive", &creds).unwrap();
    let unsealed =
        unseal_provider_credentials_0x13(&sk, "vault-1", "google_drive", &sealed).unwrap();
    assert_eq!(unsealed.access_token, "ya29.secret-access");
    assert!(unseal_provider_credentials_0x13(&sk, "vault-2", "google_drive", &sealed).is_err());
    assert!(unseal_provider_credentials_0x13(&sk, "vault-1", "ipfs_psa", &sealed).is_err());
}

// -----------------------------------------------------------------------------
// A-12: .dvss v1 (0x15), Single-Writer Conflict, Zip Bomb e Restore Multi-Provedor
// -----------------------------------------------------------------------------

#[test]
fn test_a12_dvss_roundtrip_zip_bomb_and_single_writer_conflict_detection() {
    let sk = [0x77u8; 32];
    let smk = Zeroizing::new([0x88u8; 32]);
    let vault_id = "550e8400-e29b-41d4-a716-446655440000";
    let (env, _words) = SmkRecoveryEnvelope::seal_smk_with_new_mnemonic(vault_id, &smk).unwrap();

    let payload = DvssPortablePayloadV1 {
        min_local_manifest_seq: 3,
        vault_folders: vec![PortableFolderRow {
            id: "fld-1".to_string(),
            parent_id: None,
            name: "Documentos".to_string(),
            system_category: Some("documents".to_string()),
            is_favorited: 0,
            created_utc: "2026-12-30T00:00:00Z".to_string(),
        }],
        vault_files: vec![],
        file_versions: vec![],
        content_objects: vec![],
        sync_replicas: vec![],
        public_publications: vec![],
        retained_object_ids: vec![],
    };

    let (hdr_a, wire_a) = encode_dvss_v1(
        &sk,
        vault_id,
        "snap-a",
        None,
        11,
        "device-a",
        1,
        env.clone(),
        &payload,
    )
    .unwrap();
    let (dec_hdr, dec_payload) = decode_dvss_v1(&sk, &wire_a).unwrap();
    assert_eq!(dec_hdr.snapshot_id, "snap-a");
    assert_eq!(dec_payload.min_local_manifest_seq, 3);

    // 1. Corrida simultânea de 2 escritores publicando `seq = 11` -> CONFLICT preservando ambos!
    let (hdr_b, _wire_b) = encode_dvss_v1(
        &sk,
        vault_id,
        "snap-b",
        None,
        11,
        "device-b",
        1,
        env.clone(),
        &payload,
    )
    .unwrap();
    match detect_single_writer_conflict(
        "device-a",
        1,
        10,
        Some("snap-10"),
        3,
        &[hdr_a.clone(), hdr_b],
        &[3, 3],
    ) {
        ConflictDetectionOutcome::Conflict {
            reason_code,
            conflicting_snapshot_ids,
            ..
        } => {
            assert_eq!(reason_code, "CONFLICT");
            assert_eq!(conflicting_snapshot_ids.len(), 2);
        }
        other => panic!("Esperava CONFLICT, obtido {other:?}"),
    }

    // 2. Fencing: `writer_lease_epoch` superior -> WRITER_LEASE_SUPERSEDED
    let (hdr_epoch2, _) = encode_dvss_v1(
        &sk,
        vault_id,
        "snap-ep2",
        Some("snap-a".to_string()),
        12,
        "device-b",
        2,
        env,
        &payload,
    )
    .unwrap();
    match detect_single_writer_conflict("device-a", 1, 11, Some("snap-a"), 3, &[hdr_epoch2], &[3]) {
        ConflictDetectionOutcome::Conflict { reason_code, .. } => {
            assert_eq!(reason_code, "WRITER_LEASE_SUPERSEDED");
        }
        other => panic!("Esperava WRITER_LEASE_SUPERSEDED, obtido {other:?}"),
    }

    // 3. Replay de snapshot antigo em máquina sincronizada -> ReplayDetected
    match detect_single_writer_conflict(
        "device-a",
        1,
        20,
        Some("snap-20"),
        3,
        std::slice::from_ref(&hdr_a),
        &[3],
    ) {
        ConflictDetectionOutcome::ReplayDetected { .. } => {}
        other => panic!("Esperava ReplayDetected, obtido {other:?}"),
    }

    // 4. Anti-rollback remoto (`min_local_manifest_seq > local_manifest_seq`)
    match detect_single_writer_conflict("device-a", 1, 10, Some("snap-10"), 2, &[hdr_a], &[5]) {
        ConflictDetectionOutcome::RollbackDetected { .. } => {}
        other => panic!("Esperava RollbackDetected, obtido {other:?}"),
    }

    // 5. Proteção anti-zip bomb zstd
    let compressible = vec![0u8; 2 * 1024 * 1024];
    let compressed = compress_dvss_zstd(&compressible).unwrap();
    assert!(
        decompress_dvss_zstd_bounded(&compressed, 512 * 1024).is_err(),
        "Descompressão acima do limite deve abortar"
    );
    const {
        assert!(DVSS_MAX_DECOMPRESSED_BYTES == 256 * 1024 * 1024);
    }
}

#[tokio::test]
async fn test_a12_remote_restore_multi_provider_replicas_and_suspend_deletions() {
    let dir_src = TestTempDir::new("a12_remote_src");
    let pw = "DevOS#Phase3!RemoteRestore2026";
    let (vault_db, session, rt, _sink) = setup_unlocked_node(dir_src.path(), pw).await;
    let (sid, words, _) = rt
        .generate_storage_recovery_key(&session, pw, false)
        .unwrap();
    rt.confirm_storage_recovery_key(
        &session,
        &sid,
        &[
            RecoveryWordCheck {
                index: 0,
                word: words[0].clone(),
            },
            RecoveryWordCheck {
                index: 11,
                word: words[11].clone(),
            },
            RecoveryWordCheck {
                index: 23,
                word: words[23].clone(),
            },
        ],
        false,
    )
    .unwrap();

    let hdr = vault_db.get_storage_vault_header().unwrap().unwrap();
    let rec_env: SmkRecoveryEnvelope =
        serde_json::from_str(hdr.smk_recovery_envelope.as_deref().unwrap()).unwrap();
    let lease = rt.session().acquire_key_lease(&session).unwrap();
    let sk = Zeroizing::new(*lease.storage_key());
    let vid = lease.vault_id().to_string();
    drop(lease);

    // Payload com réplicas tanto de `google_drive` quanto de `ipfs_psa` (não pode violar FKs!)
    let oid = uuid::Uuid::new_v4().to_string();
    let fid = uuid::Uuid::new_v4().to_string();
    let payload = DvssPortablePayloadV1 {
        min_local_manifest_seq: 1,
        vault_folders: vec![PortableFolderRow {
            id: "fld-docs".to_string(),
            parent_id: None,
            name: "Docs".to_string(),
            system_category: None,
            is_favorited: 0,
            created_utc: "2026-12-30T00:00:00Z".to_string(),
        }],
        vault_files: vec![PortableFileRow {
            file_id: fid.clone(),
            folder_id: "fld-docs".to_string(),
            display_name: "contrato.pdf".to_string(),
            extension: "pdf".to_string(),
            mime_type: "application/pdf".to_string(),
            category: "documents".to_string(),
            is_favorited: 0,
            catalog_state: "ACTIVE".to_string(),
            trashed_utc: None,
            created_utc: "2026-12-30T00:00:00Z".to_string(),
            updated_utc: "2026-12-30T00:00:00Z".to_string(),
        }],
        file_versions: vec![PortableFileVersionRow {
            file_id: fid,
            version_number: 1,
            object_id: oid.clone(),
            created_utc: "2026-12-30T00:00:00Z".to_string(),
        }],
        content_objects: vec![PortableContentObjectRow {
            object_id: oid.clone(),
            plaintext_sha256: "a".repeat(64),
            plaintext_size_bytes: 128,
            ciphertext_sha256: Some("b".repeat(64)),
            ciphertext_size_bytes: Some(180),
            format_version: Some(1),
            wrapped_fek_aead: Some("wrapped-fek-test".to_string()),
            volume_id: "external-usb-99".to_string(),
            blob_rel_path: format!("encrypted/{oid}.devosenc"),
            local_state: "VERIFIED".to_string(),
            protection_state: "ENCRYPTED".to_string(),
        }],
        sync_replicas: vec![
            PortableSyncReplicaRow {
                object_id: oid.clone(),
                provider: "google_drive".to_string(),
                remote_ref: Some("drv-file-1".to_string()),
                cid_canonical_v1: None,
                replica_state: "SYNCED".to_string(),
                verified_ciphertext_sha256: Some("b".repeat(64)),
                last_verified_utc: Some("2026-12-30T00:00:00Z".to_string()),
                last_error: None,
            },
            PortableSyncReplicaRow {
                object_id: oid,
                provider: "ipfs_psa".to_string(),
                remote_ref: Some("pin-ref-1".to_string()),
                cid_canonical_v1: Some(
                    "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi".to_string(),
                ),
                replica_state: "PINNED".to_string(),
                verified_ciphertext_sha256: Some("b".repeat(64)),
                last_verified_utc: Some("2026-12-30T00:00:00Z".to_string()),
                last_error: None,
            },
        ],
        public_publications: vec![],
        retained_object_ids: vec![],
    };

    let (dvss_hdr, wire) = encode_dvss_v1(
        &sk,
        &vid,
        "snap-multi",
        None,
        1,
        "origin-device-1",
        1,
        rec_env,
        &payload,
    )
    .unwrap();

    // Executa restauração em máquina limpa via PendingRemoteRestoreStore
    let dir_dst = TestTempDir::new("a12_remote_dst");
    let dst_vault = Arc::new(LocalDatabase::new(dir_dst.path().join("devos_vault")));
    let dst_storage = Arc::new(crate::storage::storage_database::StorageDatabase::new(
        dir_dst.path().join("storage_db"),
        dir_dst.path().join("storage_store"),
    ));
    let store = PendingRemoteRestoreStore::new();
    let creds = GoogleDriveCredentials {
        access_token: "tok".to_string(),
        refresh_token: None,
        expires_at_unix_secs: None,
        account_hint: "op***@asppibra.org".to_string(),
        app_folder_id: Some("fld".to_string()),
    };
    let (rsid, _) = store
        .create_session(
            "google_drive".to_string(),
            creds,
            vec![RemoteRestoreSnapshotEntry {
                remote_ref: "drv-snap-1".to_string(),
                header: dvss_hdr.clone(),
                wire_bytes: wire,
            }],
        )
        .unwrap();

    let insp = store.inspect_session(&rsid, &dst_vault).unwrap();
    assert_eq!(insp.snapshot_seq, 1);
    assert!(!insp.existing_local_wallets_or_dids);

    let z_words: Vec<Zeroizing<String>> = words.iter().map(|w| Zeroizing::new(w.clone())).collect();
    let exec = store
        .execute_restore(
            &rsid,
            &dst_vault,
            &dst_storage,
            None,
            &z_words,
            &RestoreTargetPolicy::Clean {
                new_master_password: "NewMasterPassword!2026".to_string(),
            },
            None,
        )
        .unwrap();
    assert_eq!(exec.restored_files_count, 1);
    assert!(exec.marked_unlinked_restored);

    // Verifica que suspensão de exclusões bloqueia expiração de snapshots
    let _ = apply_portable_payload_in_db(
        &dst_storage,
        &dvss_hdr,
        &payload,
        "google_drive",
        "drv-snap-1",
        true,
    );
    dst_storage
        .with_writer(|conn| {
            suspend_remote_deletions_for_provider(conn, "google_drive")?;
            let exp_res = expire_retained_snapshots_in_conn(conn, "google_drive", true);
            assert!(exp_res.unwrap_err().contains("REMOTE_DELETIONS_SUSPENDED"));
            let exported = export_portable_payload_from_conn(conn, 1)?;
            assert_eq!(exported.sync_replicas.len(), 2);
            Ok(())
        })
        .unwrap();
}

// -----------------------------------------------------------------------------
// A-12: Exclusão Segura de Original (dirfd 0o775/0o777, OneDrive hash fail, relink)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_a12_safe_original_removal_guards_and_untrusted_parent_dir() {
    let dir = TestTempDir::new("a12_orig");
    let pw = "DevOS#Phase3!OriginalRemoval2026";
    let (_vault_db, session, rt, _sink) = setup_unlocked_node(dir.path(), pw).await;
    let folder = storage_create_folder_inner(&rt, &session, "Orig".to_string(), None).unwrap();
    let writer_dev = rt
        .session()
        .acquire_key_lease(&session)
        .unwrap()
        .writer_device_id()
        .to_string();

    // Cria pasta segura 0o700 (Unix) e subpasta OneDrive simulada
    let safe_dir = dir.path().join("safe_dir");
    fs::create_dir(&safe_dir).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&safe_dir, fs::Permissions::from_mode(0o700)).unwrap();
    }

    let orig_file = safe_dir.join("documento.txt");
    let orig_bytes = b"Conteudo original importante";
    fs::write(&orig_file, orig_bytes).unwrap();

    let obj_id = import_external_file_blocking(
        rt.storage_db(),
        &writer_dev,
        &orig_file,
        &ImportTarget::NewFileInFolder {
            folder_id: folder.id.clone(),
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let file_id = file_id_for_object(&rt, &obj_id).await;

    // 1. Sem réplica remota / sem ENCRYPTED deve recusar
    assert!(
        remove_original_source_blocking(rt.storage_db(), &writer_dev, true, &file_id, true)
            .is_err()
    );

    // Marca como ENCRYPTED + SYNCED para testar as travas de filesystem
    rt.storage_db()
        .with_writer({
            let oid = obj_id.clone();
            move |conn| {
                conn.execute(
                    "UPDATE content_objects
                     SET protection_state = 'ENCRYPTED',
                         wrapped_fek_aead = 'wfek',
                         ciphertext_sha256 = ?1,
                         format_version = 1
                     WHERE object_id = ?2",
                    rusqlite::params!["c".repeat(64), &oid],
                )
                .map_err(|e| format!("{e}"))?;
                conn.execute(
                    "INSERT INTO sync_replicas (object_id, provider, remote_ref, replica_state, verified_ciphertext_sha256)
                     VALUES (?1, 'google_drive', 'drv-ok', 'SYNCED', ?2)",
                    rusqlite::params![&oid, "c".repeat(64)],
                )
                .map_err(|e| format!("{e}"))?;
                Ok(())
            }
        })
        .unwrap();

    // 2. Unix: recusa diretório pai 0o775 e 0o777 com STORAGE_ERR_UNTRUSTED_PARENT_DIR
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        for bad_mode in [0o775u32, 0o777u32] {
            fs::set_permissions(&safe_dir, fs::Permissions::from_mode(bad_mode)).unwrap();
            let err =
                remove_original_source_blocking(rt.storage_db(), &writer_dev, true, &file_id, true)
                    .unwrap_err();
            assert!(
                err.contains("STORAGE_ERR_UNTRUSTED_PARENT_DIR"),
                "Modo {bad_mode:o} deveria falhar com STORAGE_ERR_UNTRUSTED_PARENT_DIR, obtido: {err}"
            );
            assert!(orig_file.exists());
        }
        fs::set_permissions(&safe_dir, fs::Permissions::from_mode(0o700)).unwrap();
    }

    // 3. Pasta OneDrive com arquivo modificado desde importação aborta sem remover nem mover
    let onedrive_dir = dir.path().join("OneDrive");
    fs::create_dir(&onedrive_dir).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&onedrive_dir, fs::Permissions::from_mode(0o700)).unwrap();
    }
    assert_eq!(detect_cloud_sync_vendor(&onedrive_dir), "onedrive");
    let od_file = onedrive_dir.join("planilha.txt");
    fs::write(&od_file, b"versao original").unwrap();
    let od_obj = import_external_file_blocking(
        rt.storage_db(),
        &writer_dev,
        &od_file,
        &ImportTarget::NewFileInFolder {
            folder_id: folder.id,
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let od_fid = file_id_for_object(&rt, &od_obj).await;
    rt.storage_db()
        .with_writer({
            let oid = od_obj.clone();
            move |conn| {
                conn.execute(
                    "UPDATE content_objects
                     SET protection_state = 'ENCRYPTED', wrapped_fek_aead = 'wfek', ciphertext_sha256 = ?1, format_version = 1
                     WHERE object_id = ?2",
                    rusqlite::params!["d".repeat(64), &oid],
                )
                .map_err(|e| format!("{e}"))?;
                conn.execute(
                    "INSERT INTO sync_replicas (object_id, provider, remote_ref, replica_state, verified_ciphertext_sha256)
                     VALUES (?1, 'google_drive', 'drv-od', 'SYNCED', ?2)",
                    rusqlite::params![&oid, "d".repeat(64)],
                )
                .map_err(|e| format!("{e}"))?;
                Ok(())
            }
        })
        .unwrap();
    // Sem confirmedCloudPropagation -> recusa
    assert!(
        remove_original_source_blocking(rt.storage_db(), &writer_dev, true, &od_fid, false)
            .is_err()
    );
    // Modifica o arquivo -> falha de hash na quarentena preserva o original!
    let mut f = fs::OpenOptions::new()
        .write(true)
        .truncate(true)
        .open(&od_file)
        .unwrap();
    f.write_all(b"modificado externamente").unwrap();
    f.sync_all().unwrap();
    drop(f);
    let mod_err =
        remove_original_source_blocking(rt.storage_db(), &writer_dev, true, &od_fid, true)
            .unwrap_err();
    assert!(mod_err.contains("ORIGINAL_MODIFIED_SINCE_IMPORT"));
    assert!(od_file.exists());

    // 4. Em diretório confiável 0o700 com hash íntegro, remove com sucesso e permite relink
    let ok = remove_original_source_blocking(rt.storage_db(), &writer_dev, true, &file_id, true)
        .unwrap();
    assert!(ok.removed);
    assert!(!orig_file.exists());

    let copy_path = safe_dir.join("documento_copia.txt");
    fs::write(&copy_path, orig_bytes).unwrap();
    assert_eq!(
        sha256_hex(orig_bytes),
        sha256_hex(&fs::read(&copy_path).unwrap())
    );
    let relinked =
        relink_original_source_blocking(rt.storage_db(), &writer_dev, &file_id, &copy_path)
            .unwrap();
    assert!(relinked);
}
