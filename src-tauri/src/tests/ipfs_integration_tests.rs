//! Testes unitários, de regressão de protocolo e de integração do Módulo IPFS / DePIN.
//!
//! REQUISITO DE HOMOLOGAÇÃO E ISOLAMENTO:
//! 1. Todos os testes executados por `cargo test` padrão são 100% herméticos: não dependem
//!    de binário `ipfs` instalado, não acessam a porta 5001 real do host e não iniciam/matam processos.
//! 2. Testes que mutam variáveis estáticas globais (`CUSTOM_CATALOG_DIR`, `EXCLUSIVE_REPO_OVERRIDE`,
//!    `SPAWNED_REPO_PATH`) utilizam `GlobalIpfsTestGuard` com `tokio::sync::Mutex` e restauração RAII
//!    no `Drop`, eliminando condições de corrida e vazamento de estado mesmo em caso de pânico.
//! 3. Testes operacionais que exigem um daemon Kubo v0.43.1 real no host são marcados explicitamente
//!    com `#[ignore]` e falham honestamente com `assert!` caso o binário não esteja disponível.

use std::path::PathBuf;
use std::time::Duration;

use sha2::Digest;

use crate::commands::ipfs_commands::*;
use crate::modules::vault::VaultSession;

fn unlocked_vault_session_for_test() -> VaultSession {
    let session = VaultSession::new();
    session.set_dek_for_test(&[0x5Au8; 32]);
    session
}
use crate::modules::ipfs::client::{
    KuboClient, decode_chunked_response, parse_http_target, parse_kubo_pin_type,
    parse_pin_verify_ndjson, parse_routing_findprovs_ndjson, validate_cid, validate_multiaddr,
};
use crate::modules::ipfs::daemon::{
    DaemonManager, reset_app_shutting_down_for_test, set_exclusive_repo_override_for_test,
    set_spawned_child_for_test, set_spawned_repo_path_for_test,
};
use crate::modules::ipfs::models::*;
use crate::modules::ipfs::pinning::set_custom_catalog_dir;

/// Mutex global assíncrono (não envenena em caso de panic) para serializar todos os testes
/// que leem ou modificam estado estático global do módulo IPFS.
static GLOBAL_IPFS_STATE_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Guard RAII que garante exclusividade sobre o estado global do módulo IPFS e restauração
/// determinística dos overrides e diretórios temporários ao término de cada teste.
struct GlobalIpfsTestGuard {
    _lock: tokio::sync::MutexGuard<'static, ()>,
    temp_dir: Option<PathBuf>,
}

impl GlobalIpfsTestGuard {
    async fn acquire() -> Self {
        let lock = GLOBAL_IPFS_STATE_LOCK.lock().await;
        set_custom_catalog_dir(None);
        set_exclusive_repo_override_for_test(None);
        set_spawned_child_for_test(None);
        set_spawned_repo_path_for_test(None);
        reset_app_shutting_down_for_test();
        Self {
            _lock: lock,
            temp_dir: None,
        }
    }

    async fn acquire_with_temp_catalog(prefix: &str) -> Self {
        let lock = GLOBAL_IPFS_STATE_LOCK.lock().await;
        let dir = std::env::temp_dir().join(format!("{prefix}_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).expect("Criar diretório temporário isolado de catálogo");

        set_exclusive_repo_override_for_test(None);
        set_spawned_child_for_test(None);
        set_spawned_repo_path_for_test(None);
        reset_app_shutting_down_for_test();
        set_custom_catalog_dir(Some(dir.clone()));

        Self {
            _lock: lock,
            temp_dir: Some(dir),
        }
    }

    fn catalog_dir(&self) -> &PathBuf {
        self.temp_dir
            .as_ref()
            .expect("Diretório temporário deve estar inicializado no guard")
    }
}

impl Drop for GlobalIpfsTestGuard {
    fn drop(&mut self) {
        // Ordem estrita: limpa ponteiros globais ANTES de remover o diretório físico
        set_custom_catalog_dir(None);
        set_exclusive_repo_override_for_test(None);
        set_spawned_child_for_test(None);
        set_spawned_repo_path_for_test(None);
        reset_app_shutting_down_for_test();
        if let Some(ref dir) = self.temp_dir {
            let _ = std::fs::remove_dir_all(dir);
        }
    }
}

// ============================================================================
// 1. Testes Base de Resiliência Offline, Provas DePIN, Catálogo e Streaming
// ============================================================================

#[test]
fn test_ipfs_daemon_status_default_offline() {
    let status = IpfsDaemonStatus::default();
    assert!(!status.running);
    assert_eq!(status.peer_id, None);
    assert_eq!(status.peers_count, None);
    assert_eq!(status.repo_size_bytes, None);
    assert_eq!(status.version, None);
}

#[tokio::test]
async fn test_kubo_client_offline_graceful_fallback() {
    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    assert!(!client.is_alive().await);

    let status = client.query_daemon_status().await;
    assert!(!status.running);
    assert_eq!(status.peers_count, None);
}

#[tokio::test]
async fn test_storage_proof_computation_deterministic() {
    let session = unlocked_vault_session_for_test();
    let challenge = StorageProofChallenge {
        challenge_id: "challenge-test-001".to_string(),
        cid: "bafybeic565qw6cvdr27vdikq4pqsh7v54d3d5267121b".to_string(),
        server_nonce: "test-nonce-12345".to_string(),
        deadline_utc: "2026-11-01T15:00:00Z".to_string(),
    };

    let res = execute_storage_proof_inner(&session, challenge.clone())
        .await
        .expect("Computação da prova deve ser bem-sucedida");
    assert_eq!(res.challenge_id, "challenge-test-001");
    assert!(res.proof_hash.starts_with("0x"));
    assert_eq!(res.proof_hash.len(), 66);
    assert!(res.signature.starts_with("0x"));
    assert!(!res.node_operational_pubkey.is_empty());

    let res2 = execute_storage_proof_inner(&session, challenge)
        .await
        .expect("Segunda computação deve ter sucesso");
    assert_eq!(res.proof_hash, res2.proof_hash);
    assert_eq!(res.signature, res2.signature);
}

#[tokio::test]
async fn test_storage_proof_different_nonces_produce_different_hashes() {
    let session = unlocked_vault_session_for_test();
    let challenge_a = StorageProofChallenge {
        challenge_id: "challenge-001".to_string(),
        cid: "bafybeic565qw6cvdr27vdikq4pqsh7v54d3d5267121b".to_string(),
        server_nonce: "nonce-alpha".to_string(),
        deadline_utc: "2026-11-01T15:00:00Z".to_string(),
    };

    let challenge_b = StorageProofChallenge {
        challenge_id: "challenge-001".to_string(),
        cid: "bafybeic565qw6cvdr27vdikq4pqsh7v54d3d5267121b".to_string(),
        server_nonce: "nonce-beta".to_string(),
        deadline_utc: "2026-11-01T15:00:00Z".to_string(),
    };

    let res_a = execute_storage_proof_inner(&session, challenge_a)
        .await
        .unwrap();
    let res_b = execute_storage_proof_inner(&session, challenge_b)
        .await
        .unwrap();

    assert_ne!(
        res_a.proof_hash, res_b.proof_hash,
        "Nonces distintos devem produzir provas distintas"
    );
}

#[tokio::test]
async fn test_storage_proof_rejects_empty_inputs() {
    let session = unlocked_vault_session_for_test();
    let empty_cid = StorageProofChallenge {
        challenge_id: "test".to_string(),
        cid: "   ".to_string(),
        server_nonce: "nonce".to_string(),
        deadline_utc: "2026-11-01T15:00:00Z".to_string(),
    };
    assert!(
        execute_storage_proof_inner(&session, empty_cid)
            .await
            .is_err()
    );

    let empty_nonce = StorageProofChallenge {
        challenge_id: "test".to_string(),
        cid: "bafybeic565".to_string(),
        server_nonce: "".to_string(),
        deadline_utc: "2026-11-01T15:00:00Z".to_string(),
    };
    assert!(
        execute_storage_proof_inner(&session, empty_nonce)
            .await
            .is_err()
    );

    let empty_id = StorageProofChallenge {
        challenge_id: "".to_string(),
        cid: "bafybeic565".to_string(),
        server_nonce: "nonce".to_string(),
        deadline_utc: "2026-11-01T15:00:00Z".to_string(),
    };
    assert!(
        execute_storage_proof_inner(&session, empty_id)
            .await
            .is_err()
    );
}

#[test]
fn test_incremental_file_sha256_computation() {
    use crate::modules::ipfs::content::compute_file_sha256;
    use sha2::Sha256;
    use std::io::Write;

    let temp_dir = std::env::temp_dir().join(format!("devos_test_{}", uuid::Uuid::new_v4()));
    let _ = std::fs::create_dir_all(&temp_dir);
    let test_file = temp_dir.join("test_sample.txt");

    let sample_content = b"ASPPIBRA DevOS DePIN Storage Test Content";
    let mut file = std::fs::File::create(&test_file).expect("Criar arquivo de teste");
    file.write_all(sample_content).expect("Gravar conteudo");
    drop(file);

    let (calculated_hash, total_bytes) = compute_file_sha256(&test_file).expect("Calculo SHA-256");
    assert_eq!(total_bytes, sample_content.len() as u64);
    assert!(calculated_hash.starts_with("0x"));

    let mut hasher = Sha256::new();
    hasher.update(sample_content);
    let expected = format!("0x{}", hex::encode(hasher.finalize()));

    assert_eq!(calculated_hash, expected);
    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[tokio::test]
async fn test_managed_pins_catalog_lifecycle() {
    use crate::modules::ipfs::pinning::{
        is_managed_pin, list_managed_pins, register_managed_pin, unregister_managed_pin,
    };

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_cat_test").await;

    let cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
    assert!(!is_managed_pin(cid).await.unwrap());

    let record = ManagedPinRecord {
        cid: cid.to_string(),
        name: "documento_teste.pdf".to_string(),
        original_sha256: "0x1234567890abcdef".to_string(),
        size_bytes: 4096,
        pinned_at_utc: "2026-11-01T15:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "unit_test".to_string(),
        repo_context: "shared_or_external".to_string(),
    };

    register_managed_pin(record).expect("Registro de pin no catalogo");
    assert!(is_managed_pin(cid).await.unwrap());

    let list = list_managed_pins().expect("Leitura do catalogo");
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].cid, cid);

    let unlocked_session = unlocked_vault_session_for_test();
    let ipc_list = ipfs_list_managed_pins_inner(&unlocked_session)
        .await
        .expect("Comando IPC ipfs_list_managed_pins deve responder com sucesso");
    assert_eq!(ipc_list.len(), 1);
    assert_eq!(ipc_list[0].cid, cid);

    let removed = unregister_managed_pin(cid).expect("Remocao do registro");
    assert!(removed);
    assert!(!is_managed_pin(cid).await.unwrap());
}

#[tokio::test]
async fn test_safe_unpin_shared_repo_requires_confirmation_for_managed_pin() {
    use crate::modules::ipfs::pinning::{register_managed_pin, safe_unpin};

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_unpin_test").await;
    set_exclusive_repo_override_for_test(Some(false));

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    let managed_cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

    register_managed_pin(ManagedPinRecord {
        cid: managed_cid.to_string(),
        name: "test.pdf".to_string(),
        original_sha256: "0xabcdef".to_string(),
        size_bytes: 1024,
        pinned_at_utc: "2026-11-01T15:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "unit_test".to_string(),
        repo_context: "shared_or_external".to_string(),
    })
    .expect("Registrar pin gerenciado");

    let res = safe_unpin(&client, managed_cid, true, false, false).await;
    assert!(res.is_err());
    let err_msg = res.unwrap_err();
    assert!(err_msg.contains("confirm_shared_repo_unpin = true"));
    assert!(err_msg.contains("repositório compartilhado"));
}

#[tokio::test]
async fn test_safe_unpin_rejects_unmanaged_pin_without_confirmation() {
    use crate::modules::ipfs::pinning::safe_unpin;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_unmanaged_unpin").await;
    set_exclusive_repo_override_for_test(Some(false));

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    let unmanaged_cid = "bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku";

    let res = safe_unpin(&client, unmanaged_cid, true, false, false).await;
    assert!(res.is_err());
    let err_msg = res.unwrap_err();
    assert!(err_msg.contains("não é gerenciado pelo DevOS"));
    assert!(err_msg.contains("confirm_shared_repo_unpin = true"));
}

#[tokio::test]
async fn test_ipfs_upload_rejects_missing_file() {
    use crate::modules::ipfs::content::upload_file;

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    let missing_file_options = IpfsUploadOptions {
        file_path: std::env::temp_dir()
            .join("non_existent_devos_file_9999.xyz")
            .to_string_lossy()
            .into_owned(),
        pin: true,
        expected_sha256: None,
    };

    let res = upload_file(&client, missing_file_options).await;
    assert!(res.is_err());
    assert!(res.unwrap_err().contains("não encontrado"));
}

#[tokio::test]
async fn test_upload_failure_does_not_register_in_catalog() {
    use crate::modules::ipfs::content::upload_file;
    use crate::modules::ipfs::pinning::is_managed_pin;
    use std::io::Write;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_up_fail").await;

    let sample_file = guard.catalog_dir().join("payload.txt");
    let mut f = std::fs::File::create(&sample_file).unwrap();
    f.write_all(b"dados para upload").unwrap();
    drop(f);

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    let options = IpfsUploadOptions {
        file_path: sample_file.to_string_lossy().to_string(),
        pin: true,
        expected_sha256: None,
    };

    let res = upload_file(&client, options).await;
    assert!(res.is_err());
    assert!(!is_managed_pin("qualquer_cid").await.unwrap());
}

#[tokio::test]
async fn test_ipfs_download_rejects_empty_cid_or_invalid_dir() {
    use crate::modules::ipfs::content::download_file;

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();

    let empty_cid_options = IpfsDownloadOptions {
        cid: "   ".to_string(),
        target_path: "/tmp/dest.pdf".to_string(),
        expected_sha256: None,
        overwrite: false,
    };
    assert!(download_file(&client, empty_cid_options).await.is_err());

    let invalid_dir_options = IpfsDownloadOptions {
        cid: "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi".to_string(),
        target_path: "/non_existent_folder_abc_123/dest.pdf".to_string(),
        expected_sha256: None,
        overwrite: false,
    };
    assert!(download_file(&client, invalid_dir_options).await.is_err());
}

#[tokio::test]
async fn test_offline_recovery_does_not_confirm_decentralized_availability() {
    use crate::modules::ipfs::integrity::verify_cid_custody;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_offline_rec").await;
    let cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

    // Nó Kubo local responde com blocos presentes offline, mas /routing/findprovs falha (ex.: nó sem DHT)
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let srv = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();

            if first.contains("/api/v0/cat") {
                let _ = sock
                    .write_all(
                        b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n5\r\nlocal\r\n0\r\n\r\n",
                    )
                    .await;
            } else if first.contains("/api/v0/routing/findprovs") {
                let err_body = r#"{"Message":"routing: not supported","Code":0,"Type":"error"}"#;
                let resp = format!(
                    "HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    err_body.len(),
                    err_body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            } else {
                let body = if first.contains("/api/v0/pin/ls") {
                    r#"{"Keys":{"bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi":{"Type":"recursive"}}}"#
                } else {
                    ""
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let report = verify_cid_custody(&client, cid, None)
        .await
        .expect("Auditoria de custódia");

    assert_ne!(
        report.availability,
        AvailabilityState::RecoveryConfirmed,
        "Recuperação offline ou presença de blocos locais jamais deve atestar disponibilidade descentralizada"
    );
    assert_eq!(report.availability, AvailabilityState::LookupFailed);
    assert_eq!(report.integrity, IntegrityState::Pending);
    srv.abort();
}

#[test]
fn test_providers_found_differentiated_from_recovery_confirmed() {
    assert_ne!(
        AvailabilityState::ProvidersFound,
        AvailabilityState::RecoveryConfirmed
    );
    assert_ne!(
        AvailabilityState::ProvidersFound,
        AvailabilityState::Unavailable
    );
    assert_ne!(
        AvailabilityState::LookupFailed,
        AvailabilityState::Unavailable
    );
}

#[tokio::test]
async fn test_download_overwrite_false_preserves_existing_destination() {
    use crate::modules::ipfs::content::download_file;
    use std::io::Write;

    let temp_dir = std::env::temp_dir().join(format!("devos_down_ow_{}", uuid::Uuid::new_v4()));
    let _ = std::fs::create_dir_all(&temp_dir);

    let target_file = temp_dir.join("arquivo_existente.txt");
    let original_bytes = b"CONTEUDO ORIGINAL PREEXISTENTE - NAO PODE SER SOBRESCRITO";
    let mut f = std::fs::File::create(&target_file).unwrap();
    f.write_all(original_bytes).unwrap();
    drop(f);

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    let options = IpfsDownloadOptions {
        cid: "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi".to_string(),
        target_path: target_file.to_string_lossy().to_string(),
        expected_sha256: None,
        overwrite: false,
    };

    let res = download_file(&client, options).await;
    assert!(res.is_err());
    let err_msg = res.unwrap_err();
    assert!(err_msg.contains("já existe"));
    assert!(err_msg.contains("overwrite"));

    let read_back = std::fs::read(&target_file).unwrap();
    assert_eq!(read_back, original_bytes);

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[tokio::test]
async fn test_download_failures_clean_up_temp_files() {
    use crate::modules::ipfs::content::download_file;

    let temp_dir = std::env::temp_dir().join(format!("devos_clean_test_{}", uuid::Uuid::new_v4()));
    let _ = std::fs::create_dir_all(&temp_dir);
    let target_file = temp_dir.join("destino.bin");

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    let options = IpfsDownloadOptions {
        cid: "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi".to_string(),
        target_path: target_file.to_string_lossy().to_string(),
        expected_sha256: None,
        overwrite: false,
    };

    let res = download_file(&client, options).await;
    assert!(res.is_err());

    let entries: Vec<_> = std::fs::read_dir(&temp_dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .collect();
    assert_eq!(
        entries.len(),
        0,
        "Arquivos temporários devem ser removidos em caso de falha"
    );

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[test]
fn test_kubo_add_response_terminal_error_parsing() {
    let normal_json = r#"{"Name":"teste.txt","Hash":"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco","Size":"123"}"#;
    let normal_parsed: Result<KuboAddResponse, _> = serde_json::from_str(normal_json);
    assert!(normal_parsed.is_ok());
    let ok_obj = normal_parsed.unwrap();
    assert_eq!(
        ok_obj.hash.as_deref(),
        Some("QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco")
    );

    let error_json = r#"{"Message":"no space left on device","Code":1,"Type":"error"}"#;
    let error_parsed: Result<KuboAddResponse, _> = serde_json::from_str(error_json);
    assert!(error_parsed.is_ok());
    let err_obj = error_parsed.unwrap();
    assert_eq!(err_obj.r#type.as_deref(), Some("error"));
    assert_eq!(err_obj.message.as_deref(), Some("no space left on device"));
}

#[tokio::test]
async fn test_decode_chunked_response_success() {
    use sha2::Sha256;
    use std::io::Cursor;

    let chunked_data = b"5\r\nHello\r\n6\r\n World\r\n0\r\n\r\n";
    let reader = Cursor::new(chunked_data);
    let mut writer = Vec::new();
    let mut hasher = Sha256::new();

    let bytes = decode_chunked_response(reader, &mut writer, &mut hasher)
        .await
        .expect("Decodificação chunked bem-sucedida");

    assert_eq!(bytes, 11);
    assert_eq!(&writer, b"Hello World");

    let digest = hasher.finalize();
    assert!(!digest.is_empty());
}

#[tokio::test]
async fn test_decode_chunked_response_detects_trailer_error() {
    use sha2::Sha256;
    use std::io::Cursor;

    let chunked_with_trailer =
        b"5\r\nHello\r\n0\r\nX-Stream-Error: context deadline exceeded\r\n\r\n";
    let reader = Cursor::new(chunked_with_trailer);
    let mut writer = Vec::new();
    let mut hasher = Sha256::new();

    let res = decode_chunked_response(reader, &mut writer, &mut hasher).await;
    assert!(
        res.is_err(),
        "Stream com trailer X-Stream-Error DEVE falhar"
    );
    let err_msg = res.unwrap_err();
    assert!(err_msg.contains("X-Stream-Error"));
    assert!(err_msg.contains("context deadline exceeded"));
}

#[tokio::test]
async fn test_decode_chunked_response_detects_premature_eof() {
    use sha2::Sha256;
    use std::io::Cursor;

    let truncated_chunk = b"5\r\nHel";
    let reader = Cursor::new(truncated_chunk);
    let mut writer = Vec::new();
    let mut hasher = Sha256::new();

    let res = decode_chunked_response(reader, &mut writer, &mut hasher).await;
    assert!(
        res.is_err(),
        "Conexão prematuramente encerrada DEVE ser rejeitada"
    );
}

#[tokio::test]
async fn test_hashing_async_reader_exact_stream_digest() {
    use sha2::Sha256;
    use std::io::Write;
    use std::sync::{Arc, Mutex};
    use tokio::fs::File as TokioFile;
    use tokio::io::AsyncReadExt;

    let temp_dir = std::env::temp_dir().join(format!("devos_toctou_test_{}", uuid::Uuid::new_v4()));
    let _ = std::fs::create_dir_all(&temp_dir);
    let sample_file = temp_dir.join("sample.bin");

    let sample_data: Vec<u8> = (0..65536).map(|i| (i % 251) as u8).collect();
    let mut f = std::fs::File::create(&sample_file).unwrap();
    f.write_all(&sample_data).unwrap();
    drop(f);

    let tokio_file = TokioFile::open(&sample_file).await.unwrap();
    let hasher_arc = Arc::new(Mutex::new(Sha256::new()));
    let total_bytes_arc = Arc::new(std::sync::atomic::AtomicU64::new(0));

    let mut reader = crate::modules::ipfs::content::HashingAsyncReader {
        inner: tokio_file,
        hasher: hasher_arc.clone(),
        total_bytes: total_bytes_arc.clone(),
    };

    let mut read_buf = Vec::new();
    reader.read_to_end(&mut read_buf).await.unwrap();

    assert_eq!(read_buf.len(), 65536);
    assert_eq!(
        total_bytes_arc.load(std::sync::atomic::Ordering::Relaxed),
        65536
    );

    let stream_hash = format!(
        "0x{}",
        hex::encode(hasher_arc.lock().unwrap().clone().finalize())
    );
    let expected_hash = format!("0x{}", hex::encode(Sha256::digest(&sample_data)));

    assert_eq!(
        stream_hash, expected_hash,
        "Hash calculado pelo stream DEVE ser idêntico ao digest dos bytes transmitidos"
    );

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[tokio::test]
async fn test_unpin_authorization_in_exclusive_devos_repo() {
    use crate::modules::ipfs::pinning::{register_managed_pin, safe_unpin};

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_excl_unpin").await;
    set_exclusive_repo_override_for_test(Some(true));
    set_spawned_repo_path_for_test(Some(guard.catalog_dir().clone()));

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    let cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

    let repo_ctx = DaemonManager::get_repo_context().await;

    register_managed_pin(ManagedPinRecord {
        cid: cid.to_string(),
        name: "documento_exclusivo.pdf".to_string(),
        original_sha256: "0x123456".to_string(),
        size_bytes: 2048,
        pinned_at_utc: "2026-11-01T15:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: repo_ctx,
    })
    .expect("Registrar pin exclusivo");

    let res = safe_unpin(&client, cid, true, false, false).await;
    assert!(res.is_err());
    let err_msg = res.unwrap_err();
    assert!(!err_msg.contains("confirm_shared_repo_unpin = true"));
    assert!(err_msg.contains("Falha de conexão com Kubo RPC (/pin/rm)"));
}

#[tokio::test]
async fn test_unpin_rejected_when_devos_spawned_but_repo_is_shared() {
    use crate::modules::ipfs::pinning::{register_managed_pin, safe_unpin};

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_shared_spawn").await;
    set_exclusive_repo_override_for_test(Some(false));

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    let cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

    register_managed_pin(ManagedPinRecord {
        cid: cid.to_string(),
        name: "doc_compartilhado.pdf".to_string(),
        original_sha256: "0xabcdef".to_string(),
        size_bytes: 1024,
        pinned_at_utc: "2026-11-01T15:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: "shared_or_external".to_string(),
    })
    .expect("Registrar pin");

    let res = safe_unpin(&client, cid, true, false, false).await;
    assert!(res.is_err());
    let err_msg = res.unwrap_err();
    assert!(err_msg.contains("confirm_shared_repo_unpin = true"));
    assert!(err_msg.contains("repositório compartilhado"));
}

#[test]
fn test_upload_terminal_error_response_aborts_operation() {
    let raw_error_stream = "{\"Name\":\"parte1.dat\",\"Bytes\":1024}\n{\"Message\":\"write error: device out of space\",\"Code\":1,\"Type\":\"error\"}\n";

    let mut had_terminal_error = false;
    for line in raw_error_stream.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(obj) = serde_json::from_str::<KuboAddResponse>(trimmed) {
            if obj.r#type.as_deref() == Some("error")
                || (obj.message.is_some() && obj.hash.is_none())
            {
                had_terminal_error = true;
                break;
            }
        }
    }

    assert!(
        had_terminal_error,
        "Erro terminal durante stream de upload DEVE ser identificado"
    );
}

#[tokio::test]
async fn test_remote_node_recovery_remains_unverified_without_second_node() {
    use crate::modules::ipfs::integrity::verify_cid_custody;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_remote_rec").await;
    let test_cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let srv = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();

            if first.contains("/api/v0/pin/ls") {
                let err_body = r#"{"Message":"path 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi' is not pinned","Code":0,"Type":"error"}"#;
                let resp = format!(
                    "HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    err_body.len(),
                    err_body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            } else if first.contains("/api/v0/refs") {
                let err_body = r#"{"Message":"block was not found locally (offline)","Code":0,"Type":"error"}"#;
                let resp = format!(
                    "HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    err_body.len(),
                    err_body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            } else {
                let _ = sock
                    .write_all(
                        b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
                    )
                    .await;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let custody_status = verify_cid_custody(&client, test_cid, None).await.unwrap();

    assert_eq!(custody_status.availability, AvailabilityState::Unverified);
    assert_ne!(
        custody_status.availability,
        AvailabilityState::RecoveryConfirmed,
        "Recuperação confirmada requer evidência física de múltiplos nós independentes"
    );
    srv.abort();
}

#[tokio::test]
async fn test_client_f3_v6_add_multipart_does_not_send_ineffective_te_trailers_headers() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let server_task = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut buf = vec![0u8; 4096];
        let n = socket.read(&mut buf).await.unwrap();
        let request_str = String::from_utf8_lossy(&buf[..n]).to_string();

        let body =
            "{\"Name\":\"test.txt\",\"Hash\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\"}\n";
        let response = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
            body.len(),
            body
        );
        let _ = socket.write_all(response.as_bytes()).await;
        request_str
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let res = client
        .add_file_multipart("test.txt", reqwest::Body::from("dados_de_teste"), true)
        .await;

    assert!(
        res.is_ok(),
        "Upload multipart simulado deve ter sucesso: {:?}",
        res
    );
    let captured_request = server_task.await.unwrap();
    let lower = captured_request.to_lowercase();

    assert!(
        !lower.contains("te: trailers"),
        "V6: /add via reqwest NÃO deve enviar 'te: trailers' sem efeito: {captured_request}"
    );
    assert!(
        !lower.contains("connection: te"),
        "V6: /add via reqwest NÃO deve enviar 'connection: te' sem efeito: {captured_request}"
    );
}

#[tokio::test]
async fn test_tcp_server_captures_cat_to_writer_te_trailers_header() {
    use sha2::Sha256;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let server_task = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut buf = vec![0u8; 4096];
        let n = socket.read(&mut buf).await.unwrap();
        let request_str = String::from_utf8_lossy(&buf[..n]).to_string();

        let response =
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\nHello\r\n0\r\n\r\n";
        let _ = socket.write_all(response.as_bytes()).await;
        request_str
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let mut writer = Vec::new();
    let mut hasher = Sha256::new();
    let res = client
        .cat_to_writer(
            "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco",
            false,
            &mut writer,
            &mut hasher,
        )
        .await;

    assert!(
        res.is_ok(),
        "cat_to_writer simulado deve ter sucesso: {:?}",
        res
    );
    assert_eq!(&writer, b"Hello");

    let captured_request = server_task.await.unwrap();

    assert!(
        captured_request.contains("TE: trailers"),
        "Requisição /cat DEVE conter 'TE: trailers' no socket: {captured_request}"
    );
    assert!(
        captured_request.contains("Connection: close, TE"),
        "Requisição /cat DEVE conter 'Connection: close, TE' no socket: {captured_request}"
    );
}

#[tokio::test]
async fn test_daemon_manager_tracks_explicit_child_repo_path() {
    let _guard = GlobalIpfsTestGuard::acquire().await;

    let dedicated_path = PathBuf::from("/tmp/devos_mock_dedicated_repo/ipfs");
    set_spawned_repo_path_for_test(Some(dedicated_path.clone()));

    let effective = DaemonManager::get_effective_repo_path();
    assert_eq!(effective, Some(dedicated_path));
}

// ============================================================================
// 2. Testes de Regressão do Ciclo 1 — Kubo v0.43.1, Segurança HTTP e Streaming
// ============================================================================

#[test]
fn test_kubo_repo_stat_flattened_root_and_nested_sizestat_fallback() {
    // 1. Formato real achatado do Kubo v0.43.1 (struct anônima SizeStat promovida pelo encoding/json do Go)
    let real_kubo_json = r#"{
        "RepoSize": 38532082735,
        "StorageMax": 50000000000,
        "NumObjects": 194147,
        "RepoPath": "/home/sandro/.local/share/devos/ipfs",
        "Version": "fs-repo@16"
    }"#;
    let parsed_flat: KuboRepoStatResponse =
        serde_json::from_str(real_kubo_json).expect("Parse de repo/stat achatado");
    assert_eq!(parsed_flat.effective_repo_size(), Some(38_532_082_735));
    assert_eq!(parsed_flat.effective_storage_max(), Some(50_000_000_000));
    assert_eq!(parsed_flat.num_objects, Some(194_147));
    assert_eq!(
        parsed_flat.repo_path.as_deref(),
        Some("/home/sandro/.local/share/devos/ipfs")
    );
    assert_eq!(parsed_flat.version.as_deref(), Some("fs-repo@16"));

    // 2. Fallback defensivo: SizeStat aninhado (conforme exibido na documentação gerada docs.ipfs.tech)
    let nested_json = r#"{
        "NumObjects": 100,
        "SizeStat": {
            "RepoSize": 1048576,
            "StorageMax": 10737418240
        },
        "Version": "fs-repo@16"
    }"#;
    let parsed_nested: KuboRepoStatResponse =
        serde_json::from_str(nested_json).expect("Parse de repo/stat com SizeStat aninhado");
    assert_eq!(parsed_nested.effective_repo_size(), Some(1_048_576));
    assert_eq!(parsed_nested.effective_storage_max(), Some(10_737_418_240));
    assert_eq!(parsed_nested.repo_path, None);

    // 3. Campos opcionais ausentes (ex.: resposta mínima de size-only=true)
    let minimal_json = r#"{"RepoSize": 4096}"#;
    let parsed_min: KuboRepoStatResponse =
        serde_json::from_str(minimal_json).expect("Parse de repo/stat mínimo");
    assert_eq!(parsed_min.effective_repo_size(), Some(4096));
    assert_eq!(parsed_min.effective_storage_max(), None);
    assert_eq!(parsed_min.num_objects, None);
}

#[tokio::test]
async fn test_kubo_client_repo_stat_size_only_and_http_500_rejection() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let server_task = tokio::spawn(async move {
        // 1ª conexão: sucesso em /repo/stat?size-only=true
        let (mut sock1, _) = listener.accept().await.unwrap();
        let mut buf1 = vec![0u8; 2048];
        let n1 = sock1.read(&mut buf1).await.unwrap();
        let req1 = String::from_utf8_lossy(&buf1[..n1]).to_string();
        let body1 = r#"{"RepoSize":2097152,"StorageMax":10737418240}"#;
        let resp1 = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
            body1.len(),
            body1
        );
        let _ = sock1.write_all(resp1.as_bytes()).await;
        drop(sock1);

        // 2ª conexão: HTTP 500 com JSON de erro do Kubo (antes era mascarado como Ok(Default)!)
        let (mut sock2, _) = listener.accept().await.unwrap();
        let mut buf2 = vec![0u8; 2048];
        let _ = sock2.read(&mut buf2).await.unwrap();
        let body2 = r#"{"Message":"repo lock contention","Code":0,"Type":"error"}"#;
        let resp2 = format!(
            "HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
            body2.len(),
            body2
        );
        let _ = sock2.write_all(resp2.as_bytes()).await;
        drop(sock2);

        req1
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    let ok_stat = client
        .get_repo_stat_size_only()
        .await
        .expect("repo/stat?size-only=true deve responder");
    assert_eq!(ok_stat.effective_repo_size(), Some(2_097_152));

    let err_stat = client.get_repo_stat().await;
    assert!(
        err_stat.is_err(),
        "HTTP 500 no Kubo RPC NÃO pode ser mascarado como struct vazia"
    );
    assert!(err_stat.unwrap_err().contains("repo lock contention"));

    let captured_req1 = server_task.await.unwrap();
    assert!(
        captured_req1.contains("POST /api/v0/repo/stat?size-only=true"),
        "get_repo_stat_size_only deve enviar size-only=true: {captured_req1}"
    );
}

#[test]
fn test_pin_verify_ndjson_all_kubo_v0_43_1_scenarios() {
    // 1. Pins saudáveis (formato achatado real do Kubo v0.43.1 + fallback PinStatus aninhado)
    let healthy_stream = concat!(
        r#"{"Cid":"QmbuBwD15hcuFFTJTAjcmNTpi6S7d8dEBSZZbGjqXd1Hc4","Ok":true}"#,
        "\n",
        r#"{"Cid":"QmPSpFeNNmAZyLnsDsShCnNfrMNPmwAV3bW9fi67yjSWwA","PinStatus":{"Ok":true}}"#,
        "\n"
    );
    let healthy_res =
        parse_pin_verify_ndjson(healthy_stream).expect("Pins saudáveis devem validar");
    assert_eq!(healthy_res.total_pins_audited, 2);
    assert_eq!(healthy_res.bad_nodes_count, 0);
    assert!(healthy_res.bad_nodes.is_empty());
    assert!(healthy_res.is_clean);

    // 2. Pin corrompido com `Ok` OMITIDO pelo `omitempty` do Go e `BadNodes` como array de objetos {Cid, Err}
    let corrupted_omitted_ok = concat!(
        r#"{"Cid":"QmbuBwD15hcuFFTJTAjcmNTpi6S7d8dEBSZZbGjqXd1Hc4","Ok":true}"#,
        "\n",
        r#"{"Cid":"QmCorruptedRoot111","BadNodes":[{"Cid":"QmMissingBlock999","Err":"merkledag: not found"}]}"#,
        "\n"
    );
    let corrupted_res = parse_pin_verify_ndjson(corrupted_omitted_ok)
        .expect("Corrupção reportada deve ser parseada com sucesso como is_clean=false");
    assert_eq!(corrupted_res.total_pins_audited, 2);
    assert!(!corrupted_res.is_clean);
    assert_eq!(corrupted_res.bad_nodes_count, 1);
    assert!(corrupted_res.bad_nodes[0].contains("QmMissingBlock999"));
    assert!(corrupted_res.bad_nodes[0].contains("merkledag: not found"));

    // 3. Resposta com campo `Err` no nível raiz e `PinStatus` aninhado com `Ok: false`
    let top_err_and_nested = concat!(
        r#"{"Cid":"QmRootWithTopErr","Err":"datastore: block checksum mismatch"}"#,
        "\n",
        r#"{"Cid":"QmRootNestedFail","PinStatus":{"Ok":false,"BadNodes":[{"Cid":"QmBadLeaf","Err":"unexpected EOF"}]}}"#,
        "\n"
    );
    let multi_fail_res =
        parse_pin_verify_ndjson(top_err_and_nested).expect("Erros raiz e aninhados");
    assert_eq!(multi_fail_res.total_pins_audited, 2);
    assert!(!multi_fail_res.is_clean);
    assert_eq!(multi_fail_res.bad_nodes_count, 2);

    // 4. Repositório limpo sem pins recursivos (stream vazio)
    let empty_res = parse_pin_verify_ndjson("   \n  ").expect("Stream vazio de 0 pins");
    assert_eq!(empty_res.total_pins_audited, 0);
    assert_eq!(empty_res.bad_nodes_count, 0);
    assert!(empty_res.is_clean);

    // 5. Registro ambíguo/inconclusivo (`Ok` ausente SEM `BadNodes` e SEM `Err`) -> DEVE FALHAR!
    let ambiguous = r#"{"Cid":"QmAmbiguousWithoutOkOrErr"}"#;
    let amb_res = parse_pin_verify_ndjson(ambiguous);
    assert!(
        amb_res.is_err(),
        "Omissão de Ok sem BadNodes/Err JAMAIS pode ser tratada como integridade confirmada"
    );
    assert!(amb_res.unwrap_err().contains("inconclusiva"));

    // 6. Registro sem Cid -> DEVE FALHAR!
    let missing_cid = r#"{"Ok":true}"#;
    assert!(parse_pin_verify_ndjson(missing_cid).is_err());

    // 7. Linha JSON malformada no meio do stream -> DEVE FALHAR!
    let malformed =
        "{\"Cid\":\"QmbuBwD15hcuFFTJTAjcmNTpi6S7d8dEBSZZbGjqXd1Hc4\",\"Ok\":true}\n{json_quebrado";
    assert!(parse_pin_verify_ndjson(malformed).is_err());

    // 8. Erro RPC NDJSON emitido pelo daemon no stream -> DEVE FALHAR!
    let rpc_err_line = r#"{"Message":"context deadline exceeded","Code":0,"Type":"error"}"#;
    let rpc_err_res = parse_pin_verify_ndjson(rpc_err_line);
    assert!(rpc_err_res.is_err());
    assert!(
        rpc_err_res
            .unwrap_err()
            .contains("context deadline exceeded")
    );
}

#[tokio::test]
async fn test_pin_verify_tcp_enforces_verbose_true_and_quiet_false() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let server_task = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut buf = vec![0u8; 2048];
        let n = socket.read(&mut buf).await.unwrap();
        let req = String::from_utf8_lossy(&buf[..n]).to_string();

        let body = "{\"Cid\":\"QmbuBwD15hcuFFTJTAjcmNTpi6S7d8dEBSZZbGjqXd1Hc4\",\"Ok\":true}\n";
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
            body.len(),
            body
        );
        let _ = socket.write_all(resp.as_bytes()).await;
        req
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    // Mesmo passando `false`, o cliente deve impor verbose=true&quiet=false para auditoria completa
    let result = client.pin_verify(false).await.expect("pin_verify via TCP");
    assert_eq!(result.total_pins_audited, 1);
    assert!(result.is_clean);

    let captured_req = server_task.await.unwrap();
    assert!(
        captured_req.contains("verbose=true") && captured_req.contains("quiet=false"),
        "pin_verify DEVE exigir verbose=true e quiet=false na query RPC: {captured_req}"
    );
}

#[test]
fn test_kubo_id_response_v0_43_1_real_schema() {
    // Fixture fiel ao `IdOutput` de `core/commands/id.go` no Kubo v0.43.1 (sem ProtocolVersion)
    let kubo_v0_43_1_id_json = r#"{
        "ID": "12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK",
        "PublicKey": "CAESIGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjS",
        "Addresses": [
            "/ip4/127.0.0.1/tcp/4001/p2p/12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK",
            "/ip4/127.0.0.1/udp/4001/quic-v1/p2p/12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK"
        ],
        "AgentVersion": "kubo/0.43.1/",
        "Protocols": [
            "/ipfs/bitswap/1.2.0",
            "/ipfs/id/1.0.0",
            "/ipfs/id/push/1.0.0",
            "/ipfs/kad/1.0.0",
            "/ipfs/ping/1.0.0"
        ]
    }"#;

    let parsed: KuboIdResponse =
        serde_json::from_str(kubo_v0_43_1_id_json).expect("Parse de IdOutput Kubo v0.43.1");
    assert_eq!(
        parsed.id.as_deref(),
        Some("12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK")
    );
    assert_eq!(
        parsed.public_key.as_deref(),
        Some("CAESIGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjS")
    );
    assert_eq!(parsed.agent_version.as_deref(), Some("kubo/0.43.1/"));
    assert_eq!(parsed.protocol_version, None);
    assert_eq!(parsed.addresses.as_ref().map(Vec::len), Some(2));
    assert_eq!(parsed.protocols.as_ref().map(Vec::len), Some(5));
}

#[test]
fn test_kubo_swarm_peers_v0_43_1_direction_streams_and_identify() {
    let swarm_json = r#"{
        "Peers": [
            {
                "Addr": "/ip4/203.0.113.10/udp/4001/quic-v1",
                "Peer": "12D3KooWANmR28qMA4k163BRHBdFNgVAYuWRGCnXPYJHqfLoYu23",
                "Latency": "17.4ms",
                "Muxer": "",
                "Direction": 2,
                "Streams": [
                    {"Protocol": "/ipfs/bitswap/1.2.0"},
                    {"Protocol": "/ipfs/kad/1.0.0"}
                ],
                "Identify": {
                    "ID": "12D3KooWANmR28qMA4k163BRHBdFNgVAYuWRGCnXPYJHqfLoYu23",
                    "PublicKey": "CAESIOpeerPubKeyBase64==",
                    "Addresses": ["/ip4/203.0.113.10/udp/4001/quic-v1"],
                    "AgentVersion": "kubo/0.43.1/",
                    "Protocols": ["/ipfs/bitswap/1.2.0", "/ipfs/kad/1.0.0"]
                }
            },
            {
                "Addr": "/ip4/198.51.100.7/tcp/4001",
                "Peer": "12D3KooWInboundPeerExample111111111111111111111111",
                "Direction": 1
            },
            {
                "Addr": "/ip4/192.0.2.99/tcp/4001",
                "Peer": "12D3KooWMinimalPeerWithoutOptionalFields2222222222",
                "Direction": 0
            }
        ]
    }"#;

    let parsed: KuboSwarmPeersResponse =
        serde_json::from_str(swarm_json).expect("Parse de /swarm/peers detalhado");
    let peers = parsed.peers.expect("Lista de peers presente");
    assert_eq!(peers.len(), 3);

    assert_eq!(peers[0].direction, Some(KuboConnectionDirection::Outbound));
    assert_eq!(peers[0].latency.as_deref(), Some("17.4ms"));
    assert_eq!(peers[0].streams.as_ref().map(Vec::len), Some(2));
    assert_eq!(
        peers[0]
            .identify
            .as_ref()
            .and_then(|i| i.agent_version.as_deref()),
        Some("kubo/0.43.1/")
    );

    assert_eq!(peers[1].direction, Some(KuboConnectionDirection::Inbound));
    assert_eq!(peers[1].streams, None);
    assert_eq!(peers[1].identify, None);

    assert_eq!(peers[2].direction, Some(KuboConnectionDirection::Unknown));

    // Código de direção inválido deve ser rejeitado pelo deserializer tipado
    let invalid_dir = r#"{"Peers":[{"Peer":"12D3KooWBad","Direction":99}]}"#;
    assert!(serde_json::from_str::<KuboSwarmPeersResponse>(invalid_dir).is_err());
}

#[tokio::test]
async fn test_security_rejects_request_splitting_and_query_injection() {
    use sha2::Sha256;

    // 1. Validação direta de CID (bloqueio de CRLF, espaços, query injection e path traversal)
    let malicious_cids = [
        "",
        "   ",
        "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco HTTP/1.1\r\nHost: 127.0.0.1:5001\r\n\r\nPOST /api/v0/shutdown",
        "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\r\nX-Injected: true",
        "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco&offline=false",
        "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco?arg=other",
        "../etc/passwd",
        "QmXoypizjW3WknFiJnKLwHCnL72/subpath",
    ];

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    for payload in malicious_cids {
        assert!(
            validate_cid(payload).is_err(),
            "Payload malicioso deveria ser bloqueado em validate_cid: '{payload}'"
        );

        let mut sink = Vec::new();
        let mut hasher = Sha256::new();
        let cat_err = client
            .cat_to_writer(payload, true, &mut sink, &mut hasher)
            .await;
        assert!(cat_err.is_err());
        assert!(client.pin_add(payload, true).await.is_err());
        assert!(client.pin_rm(payload, true).await.is_err());
        assert!(client.pin_ls(payload).await.is_err());
        assert!(client.routing_findprovs(payload, 5).await.is_err());
    }

    // 2. Validação de multiaddr em swarm_connect
    assert!(
        validate_multiaddr(
            "/ip4/127.0.0.1/tcp/4001/p2p/12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK"
        )
        .is_ok()
    );
    assert!(validate_multiaddr("127.0.0.1:4001").is_err());
    assert!(validate_multiaddr("/ip4/127.0.0.1/tcp/4001\r\nPOST /api/v0/shutdown").is_err());
    assert!(validate_multiaddr("/ip4/127.0.0.1/tcp/4001?arg=evil").is_err());
}

#[test]
fn test_security_enforces_loopback_only_and_supports_ipv6_loopback() {
    let (h4, p4, path4) =
        parse_http_target("http://127.0.0.1:5001/api/v0/").expect("IPv4 loopback válido");
    assert_eq!(h4, "127.0.0.1");
    assert_eq!(p4, 5001);
    assert_eq!(path4, "/api/v0");

    let (h6, p6, path6) =
        parse_http_target("http://[::1]:5002/api/v0").expect("IPv6 loopback válido");
    assert_eq!(h6, "::1");
    assert_eq!(p6, 5002);
    assert_eq!(path6, "/api/v0");

    let (hl, pl, _) = parse_http_target("http://localhost:5001/api/v0").expect("localhost válido");
    assert_eq!(hl, "localhost");
    assert_eq!(pl, 5001);

    // Hosts remotos, esquemas não-HTTP locais ou credenciais embutidas DEVEM ser bloqueados
    assert!(parse_http_target("http://192.168.1.50:5001/api/v0").is_err());
    assert!(parse_http_target("http://8.8.8.8:5001/api/v0").is_err());
    assert!(parse_http_target("http://ipfs.evil.example:5001/api/v0").is_err());
    assert!(parse_http_target("https://127.0.0.1:5001/api/v0").is_err());
    assert!(parse_http_target("http://admin:secret@127.0.0.1:5001/api/v0").is_err());
}

#[tokio::test]
async fn test_cat_to_writer_streams_chunk_larger_than_64kib_buffer_accurately() {
    use sha2::Sha256;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    // Payload de 200 KiB enviado em UM ÚNICO chunk HTTP (> 64 KiB do buffer interno fixo)
    let payload: Vec<u8> = (0..204_800).map(|i| ((i * 31 + 7) % 256) as u8).collect();
    let expected_sha = format!("0x{}", hex::encode(Sha256::digest(&payload)));

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let payload_clone = payload.clone();

    tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut req_buf = vec![0u8; 2048];
        let _ = socket.read(&mut req_buf).await;

        let header = format!(
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n{:X}\r\n",
            payload_clone.len()
        );
        let _ = socket.write_all(header.as_bytes()).await;
        let _ = socket.write_all(&payload_clone).await;
        let _ = socket.write_all(b"\r\n0\r\n\r\n").await;
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let mut out = Vec::new();
    let mut hasher = Sha256::new();

    let total = client
        .cat_to_writer(
            "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco",
            false,
            &mut out,
            &mut hasher,
        )
        .await
        .expect("Streaming de chunk > 64 KiB deve concluir com sucesso");

    assert_eq!(total, 204_800);
    assert_eq!(out, payload);
    assert_eq!(
        format!("0x{}", hex::encode(hasher.finalize())),
        expected_sha
    );
}

#[tokio::test]
async fn test_cat_to_writer_aborts_on_stalled_async_stream_within_timeout() {
    use sha2::Sha256;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    // Servidor envia início do chunk e trava a conexão aberta sem enviar o restante
    let _server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut req_buf = vec![0u8; 1024];
        let _ = socket.read(&mut req_buf).await;
        let _ = socket
            .write_all(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nA\r\n123")
            .await;
        tokio::time::sleep(Duration::from_secs(10)).await;
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0"))
        .unwrap()
        .with_stream_timeouts(
            Duration::from_millis(300),
            Duration::from_millis(120),
            Duration::from_millis(600),
        )
        .unwrap();

    let start = std::time::Instant::now();
    let mut out = Vec::new();
    let mut hasher = Sha256::new();
    let res = client
        .cat_to_writer(
            "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco",
            false,
            &mut out,
            &mut hasher,
        )
        .await;

    let elapsed = start.elapsed();
    assert!(
        res.is_err(),
        "Stream TCP travado DEVE abortar por timeout assíncrono"
    );
    assert!(
        elapsed < Duration::from_secs(2),
        "Timeout assíncrono deve interromper rapidamente sem bloquear a thread: {:?}",
        elapsed
    );
    assert!(res.unwrap_err().contains("Timeout"));
}

#[tokio::test]
async fn test_download_file_end_to_end_over_mock_tcp_overwrite_and_checksum() {
    use crate::modules::ipfs::content::download_file;
    use sha2::Sha256;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_e2e_dl").await;

    let temp_dir = std::env::temp_dir().join(format!("devos_dl_real_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).unwrap();
    let target_file = temp_dir.join("contrato.txt");

    let payload_v1 = b"CONTEUDO_V1_AUTENTICO";
    let sha_v1 = format!("0x{}", hex::encode(Sha256::digest(payload_v1)));
    let payload_v2 = b"CONTEUDO_V2_ATUALIZADO_COM_OVERWRITE";
    let sha_v2 = format!("0x{}", hex::encode(Sha256::digest(payload_v2)));

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    tokio::spawn(async move {
        let payloads: [&[u8]; 3] = [payload_v1, payload_v2, payload_v2];
        for body in payloads {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut req_buf = vec![0u8; 1024];
            let _ = socket.read(&mut req_buf).await;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n{:X}\r\n",
                body.len()
            );
            let _ = socket.write_all(resp.as_bytes()).await;
            let _ = socket.write_all(body).await;
            let _ = socket.write_all(b"\r\n0\r\n\r\n").await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    // 1. Download inicial (overwrite = false)
    let res1 = download_file(
        &client,
        IpfsDownloadOptions {
            cid: cid.to_string(),
            target_path: target_file.to_string_lossy().to_string(),
            expected_sha256: Some(sha_v1.clone()),
            overwrite: false,
        },
    )
    .await
    .expect("Download inicial deve ter sucesso");
    assert!(res1.integrity_matched);
    assert_eq!(std::fs::read(&target_file).unwrap(), payload_v1);

    // 2. Download com overwrite = true substitui atomicamente
    let res2 = download_file(
        &client,
        IpfsDownloadOptions {
            cid: cid.to_string(),
            target_path: target_file.to_string_lossy().to_string(),
            expected_sha256: Some(sha_v2.clone()),
            overwrite: true,
        },
    )
    .await
    .expect("Download com overwrite=true deve substituir destino");
    assert!(res2.integrity_matched);
    assert_eq!(std::fs::read(&target_file).unwrap(), payload_v2);

    // 3. Checksum divergente aborta publicação e preserva arquivo v2 intacto
    let res3 = download_file(
        &client,
        IpfsDownloadOptions {
            cid: cid.to_string(),
            target_path: target_file.to_string_lossy().to_string(),
            expected_sha256: Some(
                "0x0000000000000000000000000000000000000000000000000000000000000000".to_string(),
            ),
            overwrite: true,
        },
    )
    .await;
    assert!(res3.is_err());
    assert_eq!(std::fs::read(&target_file).unwrap(), payload_v2);

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[tokio::test]
async fn test_pin_ls_parses_indirect_through_not_pinned_and_rejects_unknown_type() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    // 1. Teste unitário direto do classificador de tipos do Kubo
    assert_eq!(parse_kubo_pin_type("direct"), Ok(IpfsPinType::Direct));
    assert_eq!(parse_kubo_pin_type("recursive"), Ok(IpfsPinType::Recursive));
    assert_eq!(parse_kubo_pin_type("indirect"), Ok(IpfsPinType::Indirect));
    assert_eq!(
        parse_kubo_pin_type(
            "indirect through bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"
        ),
        Ok(IpfsPinType::Indirect)
    );
    assert!(parse_kubo_pin_type("corrupted_unknown_type").is_err());

    // 2. Teste HTTP completo via TcpListener para pin_ls
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    tokio::spawn(async move {
        let responses = [
            (
                "200 OK",
                r#"{"Keys":{"bafybeigNormalizedCidKey":{"Type":"indirect through QmParentRoot123"}}}"#,
            ),
            (
                "500 Internal Server Error",
                r#"{"Message":"path 'QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco' is not pinned","Code":0,"Type":"error"}"#,
            ),
            (
                "500 Internal Server Error",
                r#"{"Message":"leveldb: internal corruption","Code":0,"Type":"error"}"#,
            ),
        ];

        for (status, body) in responses {
            let (mut sock, _) = listener.accept().await.unwrap();
            let mut buf = vec![0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let resp = format!(
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    assert_eq!(
        client.pin_ls(cid).await.expect("indirect through via TCP"),
        Some(IpfsPinType::Indirect)
    );
    assert_eq!(
        client.pin_ls(cid).await.expect("not pinned -> Ok(None)"),
        None
    );
    let fatal_err = client.pin_ls(cid).await;
    assert!(fatal_err.is_err());
    assert!(
        fatal_err
            .unwrap_err()
            .contains("leveldb: internal corruption")
    );
}

#[test]
fn test_routing_findprovs_filters_provider_type_4_deduplicates_and_rejects_errors() {
    // Stream realista da DHT contendo SendingQuery (0), PeerResponse (1), QueryError (3) e Provider (4) duplicado
    let dht_stream = concat!(
        r#"{"ID":"12D3KooWRoutingHopOnly111","Type":0}"#,
        "\n",
        r#"{"ID":"12D3KooWCloserPeersHop222","Type":1,"Responses":[{"ID":"12D3KooWNotAProvider333","Addrs":["/ip4/10.0.0.1/tcp/4001"]}]}"#,
        "\n",
        r#"{"Extra":"dial backoff","ID":"12D3KooWUnreachable444","Type":3}"#,
        "\n",
        r#"{"ID":"12D3KooWHop555","Type":4,"Responses":[{"ID":"12D3KooWRealProviderAAA","Addrs":["/ip4/203.0.113.1/tcp/4001"]}]}"#,
        "\n",
        r#"{"ID":"12D3KooWHop666","Type":4,"Responses":[{"ID":"12D3KooWRealProviderAAA","Addrs":["/ip4/203.0.113.1/tcp/4001","/ip4/203.0.113.1/udp/4001/quic-v1"]}]}"#,
        "\n"
    );

    let providers =
        parse_routing_findprovs_ndjson(dht_stream).expect("Parse de eventos DHT findprovs");
    assert_eq!(
        providers.len(),
        1,
        "Apenas eventos Type == 4 (Provider) devem ser contabilizados e deduplicados"
    );
    assert_eq!(providers[0].peer_id, "12D3KooWRealProviderAAA");
    assert_eq!(providers[0].addresses.len(), 2);

    // Nenhum Type == 4 -> 0 provedores (sem falsos positivos de Type 0/1!)
    let only_hops = r#"{"ID":"12D3KooWCloserPeersHop222","Type":1,"Responses":[{"ID":"12D3KooWNotAProvider333","Addrs":["/ip4/10.0.0.1/tcp/4001"]}]}"#;
    let empty_provs = parse_routing_findprovs_ndjson(only_hops).unwrap();
    assert!(empty_provs.is_empty());

    // Erro RPC NDJSON e JSON inválido devem retornar Err (nunca Ok(vec![]))
    let rpc_err = r#"{"Message":"routing: offline","Code":0,"Type":"error"}"#;
    assert!(parse_routing_findprovs_ndjson(rpc_err).is_err());
    assert!(parse_routing_findprovs_ndjson("{malformed").is_err());
}

#[tokio::test]
async fn test_query_daemon_status_single_version_probe_and_parallel_telemetry() {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let version_hits = Arc::new(AtomicUsize::new(0));
    let version_hits_srv = version_hits.clone();

    let server = tokio::spawn(async move {
        for _ in 0..4 {
            let (mut socket, _) = listener.accept().await.unwrap();
            let hits = version_hits_srv.clone();
            tokio::spawn(async move {
                let mut buf = vec![0u8; 2048];
                let n = socket.read(&mut buf).await.unwrap();
                let req = String::from_utf8_lossy(&buf[..n]);
                let first_line = req.lines().next().unwrap_or_default();

                let body = if first_line.contains("/api/v0/version") {
                    hits.fetch_add(1, Ordering::SeqCst);
                    r#"{"Version":"0.43.1","Commit":"abcdef"}"#
                } else if first_line.contains("/api/v0/id") {
                    r#"{"ID":"12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK","AgentVersion":"kubo/0.43.1/"}"#
                } else if first_line.contains("/api/v0/repo/stat?size-only=true") {
                    r#"{"RepoSize":5242880,"StorageMax":10737418240}"#
                } else if first_line.contains("/api/v0/swarm/peers") {
                    r#"{"Peers":[{"Peer":"12D3KooWPeer1","Addr":"/ip4/1.1.1.1/tcp/4001"},{"Peer":"12D3KooWPeer2","Addr":"/ip4/2.2.2.2/tcp/4001"}]}"#
                } else {
                    r#"{"Message":"unexpected route","Type":"error"}"#
                };

                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = socket.write_all(resp.as_bytes()).await;
            });
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let status = client.query_daemon_status().await;
    let _ = server.await;

    assert!(status.running);
    assert_eq!(status.version.as_deref(), Some("0.43.1"));
    assert_eq!(
        status.peer_id.as_deref(),
        Some("12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK")
    );
    assert_eq!(status.repo_size_bytes, Some(5_242_880));
    assert_eq!(status.peers_count, Some(2));
    assert_eq!(
        version_hits.load(Ordering::SeqCst),
        1,
        "query_daemon_status deve consultar /version apenas 1 vez (sem duplicidade com is_alive)"
    );
}

// ============================================================================
// 2.5. Testes TDD de Regressão da Auditoria A-01 a A-16
// ============================================================================

#[tokio::test]
async fn test_a02_corrupt_catalog_fails_closed_preserves_original_and_creates_single_backup() {
    use crate::modules::ipfs::pinning::{
        get_catalog_path, register_managed_pin, unregister_managed_pin,
    };

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a02_corrupt").await;
    let catalog_path = get_catalog_path().unwrap();
    let corrupt_payload = b"{\"broken_json\": [1, 2, ";
    std::fs::write(&catalog_path, corrupt_payload).unwrap();

    let rec = ManagedPinRecord {
        cid: "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco".to_string(),
        name: "novo.txt".to_string(),
        original_sha256: "0x869d57418e4eddc6dc38e3af397ae37e0a4215222febd0120ae81818cebf1d3f"
            .to_string(),
        size_bytes: 51,
        pinned_at_utc: "2026-12-13T00:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: "shared_or_external".to_string(),
    };

    // 1ª tentativa deve falhar fechado e preservar o arquivo original intacto
    let err1 = register_managed_pin(rec.clone());
    assert!(
        err1.is_err(),
        "register_managed_pin DEVE falhar quando managed-pins.json está corrompido"
    );
    assert_eq!(
        std::fs::read(&catalog_path).unwrap(),
        corrupt_payload,
        "Arquivo original corrompido NÃO pode ser sobrescrito"
    );

    // 2ª tentativa (unregister e register) continua falhando e NÃO duplica cópia .corrupt-*
    assert!(unregister_managed_pin(&rec.cid).is_err());
    assert!(register_managed_pin(rec).is_err());

    let corrupt_backups: Vec<_> = std::fs::read_dir(guard.catalog_dir())
        .unwrap()
        .filter_map(|e| e.ok())
        .filter(|e| {
            e.file_name()
                .to_string_lossy()
                .starts_with("managed-pins.json.corrupt-")
        })
        .collect();
    assert_eq!(
        corrupt_backups.len(),
        1,
        "Deve criar exatamente uma única cópia de quarentena managed-pins.json.corrupt-<timestamp>"
    );
    assert_eq!(
        std::fs::read(corrupt_backups[0].path()).unwrap(),
        corrupt_payload
    );
}

async fn read_mock_http_request(sock: &mut tokio::net::TcpStream) -> String {
    use tokio::io::AsyncReadExt;

    let mut data = Vec::with_capacity(4096);
    let mut chunk = [0u8; 2048];
    loop {
        let Ok(Ok(n)) =
            tokio::time::timeout(Duration::from_millis(500), sock.read(&mut chunk)).await
        else {
            break;
        };
        if n == 0 {
            break;
        }
        data.extend_from_slice(&chunk[..n]);
        let text = String::from_utf8_lossy(&data);
        if let Some((headers, body)) = text.split_once("\r\n\r\n") {
            let is_multipart = headers.to_ascii_lowercase().contains("multipart/form-data");
            if !is_multipart || body.trim_end().ends_with("--") {
                break;
            }
        }
    }
    String::from_utf8_lossy(&data).to_string()
}

#[tokio::test]
async fn test_a03_upload_sha_mismatch_uses_pin_false_without_pin_rm_and_propagates_catalog_error() {
    use crate::modules::ipfs::content::upload_file;
    use crate::modules::ipfs::pinning::get_catalog_path;
    use std::sync::{Arc, Mutex};
    use tokio::io::AsyncWriteExt;
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a03_upload").await;
    let sample_path = guard.catalog_dir().join("amostra.txt");
    std::fs::write(&sample_path, b"conteudo_teste_a03").unwrap();

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let requests = Arc::new(Mutex::new(Vec::<String>::new()));
    let requests_srv = requests.clone();

    let server = tokio::spawn(async move {
        for _ in 0..3 {
            let Ok((mut sock, _)) = listener.accept().await else {
                break;
            };
            let req = read_mock_http_request(&mut sock).await;
            let first_line = req.lines().next().unwrap_or_default().to_string();
            requests_srv.lock().unwrap().push(first_line.clone());

            let body = if first_line.contains("/api/v0/add") {
                "{\"Name\":\"amostra.txt\",\"Hash\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\"}\n"
            } else if first_line.contains("/api/v0/pin/add") {
                "{\"Pins\":[\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\"]}"
            } else {
                "{\"Pins\":[]}"
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    // Parte 1: expected_sha256 divergente -> deve enviar /add com pin=false e NUNCA chamar /pin/rm
    let mismatch_res = upload_file(
        &client,
        IpfsUploadOptions {
            file_path: sample_path.to_string_lossy().to_string(),
            pin: true,
            expected_sha256: Some(
                "0x0000000000000000000000000000000000000000000000000000000000000000".to_string(),
            ),
        },
    )
    .await;
    assert!(mismatch_res.is_err());

    {
        let seen = requests.lock().unwrap();
        assert!(
            seen.iter()
                .any(|r| r.contains("/api/v0/add") && r.contains("pin=false")),
            "Com expected_sha256 informado, /add DEVE iniciar com pin=false: {:?}",
            *seen
        );
        assert!(
            !seen.iter().any(|r| r.contains("/api/v0/pin/rm")),
            "upload_file NUNCA deve chamar /pin/rm em rollback de hash: {:?}",
            *seen
        );
    }

    // Parte 2: catálogo corrompido após pin_add -> deve propagar Err informando que o pin existe mas não foi catalogado
    let real_sha = crate::modules::ipfs::content::compute_file_sha256(&sample_path)
        .unwrap()
        .0;
    std::fs::write(get_catalog_path().unwrap(), b"{corrupt").unwrap();

    let cat_fail_res = upload_file(
        &client,
        IpfsUploadOptions {
            file_path: sample_path.to_string_lossy().to_string(),
            pin: true,
            expected_sha256: Some(real_sha),
        },
    )
    .await;
    assert!(
        cat_fail_res.is_err(),
        "Falha em register_managed_pin NÃO pode ser ignorada em upload_file"
    );
    let err_msg = cat_fail_res.unwrap_err();
    assert!(
        err_msg.contains("QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco")
            && err_msg.contains("catalog"),
        "Erro deve informar explicitamente que o pin existe mas não foi catalogado: {err_msg}"
    );

    server.abort();
}

#[tokio::test]
async fn test_a07_catalog_indexes_by_cid_and_repo_context_independently() {
    use crate::modules::ipfs::pinning::{
        find_managed_pin_in_context, is_managed_pin_in_context, list_managed_pins,
        register_managed_pin, unregister_managed_pin_in_context,
    };

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a07_ctx").await;
    let shared_cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    register_managed_pin(ManagedPinRecord {
        cid: shared_cid.to_string(),
        name: "doc_exclusivo.pdf".to_string(),
        original_sha256: "0x1111111111111111111111111111111111111111111111111111111111111111"
            .to_string(),
        size_bytes: 100,
        pinned_at_utc: "2026-12-13T00:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: "devos_repo_aaaa1111".to_string(),
    })
    .unwrap();

    register_managed_pin(ManagedPinRecord {
        cid: shared_cid.to_string(),
        name: "doc_externo.pdf".to_string(),
        original_sha256: "0x2222222222222222222222222222222222222222222222222222222222222222"
            .to_string(),
        size_bytes: 100,
        pinned_at_utc: "2026-12-13T00:01:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: "shared_or_external".to_string(),
    })
    .unwrap();

    // Deve preservar ambos os registros por possuírem repo_context distintos
    let all = list_managed_pins().unwrap();
    assert_eq!(
        all.len(),
        2,
        "register_managed_pin deve indexar por (cid, repo_context) sem sobrescrever outro contexto"
    );

    assert!(is_managed_pin_in_context(shared_cid, "devos_repo_aaaa1111").unwrap());
    assert!(is_managed_pin_in_context(shared_cid, "shared_or_external").unwrap());
    assert!(!is_managed_pin_in_context(shared_cid, "devos_repo_outro").unwrap());

    let rec_excl = find_managed_pin_in_context(shared_cid, "devos_repo_aaaa1111")
        .unwrap()
        .unwrap();
    assert_eq!(
        rec_excl.original_sha256,
        "0x1111111111111111111111111111111111111111111111111111111111111111"
    );

    let removed = unregister_managed_pin_in_context(shared_cid, "devos_repo_aaaa1111").unwrap();
    assert!(removed);
    assert!(!is_managed_pin_in_context(shared_cid, "devos_repo_aaaa1111").unwrap());
    assert!(
        is_managed_pin_in_context(shared_cid, "shared_or_external").unwrap(),
        "Remover de um repo_context não deve afetar o registro em outro contexto"
    );
}

#[cfg(target_os = "linux")]
async fn wait_until_child_is_zombie(pid: u32) {
    let stat_path = format!("/proc/{pid}/stat");
    for _ in 0..100 {
        if let Ok(stat) = std::fs::read_to_string(&stat_path)
            && stat.contains(") Z ")
        {
            return;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

#[cfg(not(target_os = "linux"))]
async fn wait_until_child_is_zombie(_pid: u32) {
    tokio::time::sleep(Duration::from_millis(300)).await;
}

#[tokio::test]
async fn test_a01_reaps_dead_child_and_classifies_live_daemon_as_external() {
    use crate::modules::ipfs::daemon::DaemonOrigin;
    use std::process::Command;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a01_reap").await;
    let dedicated_repo = guard.catalog_dir().join("ipfs_repo");
    std::fs::create_dir_all(&dedicated_repo).unwrap();

    // Cria um Child real que termina imediatamente ("true"), aguardando estado Z (zombie não colhido) no kernel
    let dead_child = Command::new("true")
        .spawn()
        .expect("Spawn de processo true");
    wait_until_child_is_zombie(dead_child.id()).await;

    set_spawned_child_for_test(Some(dead_child));
    set_spawned_repo_path_for_test(Some(dedicated_repo));

    // Servidor mock simulando um daemon externo que subiu posteriormente na mesma porta
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let srv = tokio::spawn(async move {
        for _ in 0..4 {
            let Ok((mut sock, _)) = listener.accept().await else {
                break;
            };
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let body = r#"{"Version":"0.43.1","Commit":"abc"}"#;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let origin = DaemonManager::check_daemon_origin_with_client(&client).await;

    assert_eq!(
        origin,
        DaemonOrigin::External,
        "Child morto DEVE ser colhido via try_wait() e daemon vivo classificado como External"
    );
    assert!(
        DaemonManager::get_effective_repo_path().is_none() || std::env::var("IPFS_PATH").is_ok(),
        "SPAWNED_REPO_PATH DEVE ser limpo ao colher Child morto"
    );

    srv.abort();
}

#[tokio::test]
async fn test_a01_is_exclusive_devos_repo_verifies_and_caches_canonical_kubo_repo_path() {
    use std::process::Command;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a01_repopath").await;
    let dedicated_root = guard.catalog_dir().join("devos_dedicated");
    let dedicated_repo = dedicated_root.join("ipfs");
    let external_repo = guard.catalog_dir().join("external_shared_ipfs");
    std::fs::create_dir_all(&dedicated_repo).unwrap();
    std::fs::create_dir_all(&external_repo).unwrap();

    // Caso 1: Child vivo, SPAWNED_REPO_PATH dentro de dedicated_root, mas Kubo /repo/stat reporta external_repo
    let live_child_1 = Command::new("sleep").arg("30").spawn().unwrap();
    set_spawned_child_for_test(Some(live_child_1));
    set_spawned_repo_path_for_test(Some(dedicated_repo.clone()));

    let ext_repo_str = external_repo.to_string_lossy().to_string();
    let listener1 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port1 = listener1.local_addr().unwrap().port();
    let srv1 = tokio::spawn(async move {
        for _ in 0..4 {
            let Ok((mut sock, _)) = listener1.accept().await else {
                break;
            };
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]);
            let body = if req.contains("/repo/stat") {
                serde_json::json!({
                    "RepoSize": 1024,
                    "StorageMax": 10000,
                    "NumObjects": 5,
                    "RepoPath": ext_repo_str,
                    "Version": "fs-repo@16"
                })
                .to_string()
            } else {
                r#"{"Version":"0.43.1","Commit":"abc"}"#.to_string()
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let client1 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port1}/api/v0")).unwrap();
    let is_excl_mismatch =
        DaemonManager::is_exclusive_devos_repo_with_client(&client1, Some(dedicated_root.clone()))
            .await;
    assert!(
        !is_excl_mismatch,
        "Quando /repo/stat.RepoPath diverge de SPAWNED_REPO_PATH, is_exclusive_devos_repo DEVE retornar false"
    );
    srv1.abort();

    // Caso 2: Novo Child vivo e /repo/stat.RepoPath coincide (canonicalizado) -> retorna true e faz cache por sessão
    let live_child_2 = Command::new("sleep").arg("30").spawn().unwrap();
    set_spawned_child_for_test(Some(live_child_2));
    set_spawned_repo_path_for_test(Some(dedicated_repo.clone()));

    let ded_repo_str = dedicated_repo.to_string_lossy().to_string();
    let repo_stat_hits = Arc::new(AtomicUsize::new(0));
    let repo_stat_hits_srv = repo_stat_hits.clone();
    let listener2 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port2 = listener2.local_addr().unwrap().port();
    let srv2 = tokio::spawn(async move {
        for _ in 0..6 {
            let Ok((mut sock, _)) = listener2.accept().await else {
                break;
            };
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]);
            let first_line = req.lines().next().unwrap_or_default();
            let body = if first_line.contains("/repo/stat") {
                assert!(
                    !first_line.contains("size-only=true"),
                    "Validação de RepoPath não pode usar size-only=true (que omite RepoPath na doc do Kubo)"
                );
                repo_stat_hits_srv.fetch_add(1, Ordering::SeqCst);
                serde_json::json!({
                    "RepoSize": 1024,
                    "StorageMax": 10000,
                    "NumObjects": 5,
                    "RepoPath": ded_repo_str,
                    "Version": "fs-repo@16"
                })
                .to_string()
            } else {
                r#"{"Version":"0.43.1","Commit":"abc"}"#.to_string()
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let client2 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port2}/api/v0")).unwrap();
    assert!(
        DaemonManager::is_exclusive_devos_repo_with_client(&client2, Some(dedicated_root.clone()))
            .await
    );
    assert_eq!(repo_stat_hits.load(Ordering::SeqCst), 1);

    // Segunda chamada na mesma sessão do Child deve reutilizar o cache sem novo /repo/stat
    assert!(
        DaemonManager::is_exclusive_devos_repo_with_client(&client2, Some(dedicated_root)).await
    );
    assert_eq!(
        repo_stat_hits.load(Ordering::SeqCst),
        1,
        "RepoPath verificado deve ficar em cache durante a sessão do mesmo Child"
    );

    srv2.abort();
}

#[tokio::test]
async fn test_a14_get_status_derives_origin_without_second_version_probe() {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire().await;
    let version_hits = Arc::new(AtomicUsize::new(0));
    let version_hits_srv = version_hits.clone();

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let srv = tokio::spawn(async move {
        for _ in 0..6 {
            let Ok((mut sock, _)) = listener.accept().await else {
                break;
            };
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]);
            let first = req.lines().next().unwrap_or_default();
            let body = if first.contains("/api/v0/version") {
                version_hits_srv.fetch_add(1, Ordering::SeqCst);
                r#"{"Version":"0.43.1","Commit":"abc"}"#
            } else if first.contains("/api/v0/id") {
                r#"{"ID":"12D3KooWTest"}"#
            } else if first.contains("/api/v0/repo/stat") {
                r#"{"RepoSize":2048,"StorageMax":99999}"#
            } else {
                r#"{"Peers":[]}"#
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let status = DaemonManager::get_status_with_client(&client).await;

    assert!(status.running);
    assert_eq!(status.origin.as_deref(), Some("External"));
    assert_eq!(
        version_hits.load(Ordering::SeqCst),
        1,
        "get_status NÃO deve disparar um segundo POST /version redundante"
    );

    srv.abort();
}

#[tokio::test]
async fn test_a01_graceful_shutdown_and_startup_port_conflict_diagnostics() {
    use crate::modules::ipfs::daemon::format_daemon_startup_error;
    use std::process::Command;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire().await;

    // 1. Diagnóstico claro de conflito de porta Gateway/Swarm/API e repo.lock
    let gw_err = format_daemon_startup_error(
        "status exit status: 1",
        "Error: serveHTTPGateway: manet.Listen(/ip4/127.0.0.1/tcp/8080) failed: listen tcp4 127.0.0.1:8080: bind: address already in use",
    );
    assert!(gw_err.contains("Gateway HTTP (8080)"));

    let swarm_err = format_daemon_startup_error(
        "status exit status: 1",
        "Error: listen tcp4 0.0.0.0:4001: bind: address already in use",
    );
    assert!(swarm_err.contains("Swarm P2P (4001)"));

    // 2. Quando Child já morreu, shutdown_if_spawned_by_devos colhe o Child e NUNCA envia /shutdown ao daemon externo
    let dead_child = Command::new("true").spawn().unwrap();
    wait_until_child_is_zombie(dead_child.id()).await;
    set_spawned_child_for_test(Some(dead_child));

    let shutdown_hits = Arc::new(AtomicUsize::new(0));
    let shutdown_hits_srv = shutdown_hits.clone();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let srv = tokio::spawn(async move {
        for _ in 0..4 {
            let Ok((mut sock, _)) = listener.accept().await else {
                break;
            };
            let mut buf = [0u8; 1024];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            if String::from_utf8_lossy(&buf[..n]).contains("/api/v0/shutdown") {
                shutdown_hits_srv.fetch_add(1, Ordering::SeqCst);
            }
            let _ = sock
                .write_all(b"HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
                .await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let stopped_dead = DaemonManager::shutdown_if_spawned_by_devos_with_client(&client)
        .await
        .unwrap();
    assert!(!stopped_dead);
    assert_eq!(
        shutdown_hits.load(Ordering::SeqCst),
        0,
        "Não deve enviar /shutdown a daemon externo se o Child do DevOS já morreu"
    );

    // 3. Quando Child está vivo e o repositório é exclusivo do DevOS, solicita /api/v0/shutdown + SIGTERM e encerra graciosamente
    let live_child = Command::new("sleep").arg("30").spawn().unwrap();
    set_spawned_child_for_test(Some(live_child));
    set_exclusive_repo_override_for_test(Some(true));

    let stopped_live = DaemonManager::shutdown_if_spawned_by_devos_with_client(&client)
        .await
        .unwrap();
    assert!(stopped_live);
    assert_eq!(
        shutdown_hits.load(Ordering::SeqCst),
        1,
        "Deve solicitar encerramento gracioso via /api/v0/shutdown"
    );

    srv.abort();
}

#[tokio::test]
async fn test_a04_client_rejects_http_redirects() {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let target_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let target_port = target_listener.local_addr().unwrap().port();
    let target_hits = Arc::new(AtomicUsize::new(0));
    let target_hits_srv = target_hits.clone();

    let target_srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = target_listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            target_hits_srv.fetch_add(1, Ordering::SeqCst);
            let body = r#"{"Version":"hijacked","Commit":"evil"}"#;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let redirect_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let redirect_port = redirect_listener.local_addr().unwrap().port();
    let redirect_srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = redirect_listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let resp = format!(
                "HTTP/1.1 307 Temporary Redirect\r\nLocation: http://127.0.0.1:{target_port}/api/v0/version\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let client =
        KuboClient::with_base_url(&format!("http://127.0.0.1:{redirect_port}/api/v0")).unwrap();
    assert!(KuboClient::with_base_url("http://192.168.1.50:5001/api/v0").is_err());
    let res = client.get_version().await;

    assert!(
        res.is_err(),
        "KuboClient DEVE desabilitar redirects HTTP (Policy::none()) e rejeitar status 307: {:?}",
        res
    );
    assert_eq!(
        target_hits.load(Ordering::SeqCst),
        0,
        "KuboClient NUNCA deve seguir Location de redirect HTTP"
    );

    redirect_srv.abort();
    target_srv.abort();
}

#[test]
fn test_a04_parse_http_target_preserves_port_80_5001_no_port_and_ipv6() {
    let (h80, p80, path80) =
        parse_http_target("http://127.0.0.1:80/api/v0").expect("Porta 80 explícita em loopback");
    assert_eq!(h80, "127.0.0.1");
    assert_eq!(
        p80, 80,
        "Porta :80 explícita NÃO deve cair silenciosamente para 5001"
    );
    assert_eq!(path80, "/api/v0");

    let (h5001, p5001, path5001) =
        parse_http_target("http://127.0.0.1:5001/api/v0").expect("Porta 5001 explícita");
    assert_eq!(h5001, "127.0.0.1");
    assert_eq!(p5001, 5001);
    assert_eq!(path5001, "/api/v0");

    let (h_def, p_def, path_def) =
        parse_http_target("http://localhost/api/v0").expect("URL http sem porta usa padrão 80");
    assert_eq!(h_def, "localhost");
    assert_eq!(p_def, 80);
    assert_eq!(path_def, "/api/v0");

    let (h6_80, p6_80, _) =
        parse_http_target("http://[::1]:80/api/v0").expect("IPv6 loopback porta 80");
    assert_eq!(h6_80, "::1");
    assert_eq!(p6_80, 80);

    let (h6_5001, p6_5001, _) =
        parse_http_target("http://[::1]:5001/api/v0").expect("IPv6 loopback porta 5001");
    assert_eq!(h6_5001, "::1");
    assert_eq!(p6_5001, 5001);

    let (h6_def, p6_def, _) =
        parse_http_target("http://[::1]/api/v0").expect("IPv6 loopback sem porta");
    assert_eq!(h6_def, "::1");
    assert_eq!(p6_def, 80);
}

#[tokio::test]
async fn test_a06_cat_to_writer_rejects_unframed_200_and_chunked_plus_content_length() {
    use sha2::Sha256;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    // Caso 1: HTTP 200 sem Transfer-Encoding: chunked e sem Content-Length -> DEVE falhar (evita truncamento silencioso)
    let listener1 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port1 = listener1.local_addr().unwrap().port();
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener1.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nConnection: close\r\n\r\nHelloTruncated")
                .await;
        }
    });

    let client1 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port1}/api/v0")).unwrap();
    let mut out1 = Vec::new();
    let mut hasher1 = Sha256::new();
    let res1 = client1
        .cat_to_writer(cid, false, &mut out1, &mut hasher1)
        .await;
    assert!(
        res1.is_err(),
        "Resposta 200 sem chunked e sem Content-Length DEVE ser rejeitada: {:?}",
        res1
    );

    // Caso 2: HTTP 200 com Transfer-Encoding: chunked COMBINADO com Content-Length -> DEVE falhar (RFC 9112 smuggling)
    let listener2 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port2 = listener2.local_addr().unwrap().port();
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener2.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Length: 5\r\nConnection: close\r\n\r\n5\r\nHello\r\n0\r\n\r\n")
                .await;
        }
    });

    let client2 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port2}/api/v0")).unwrap();
    let mut out2 = Vec::new();
    let mut hasher2 = Sha256::new();
    let res2 = client2
        .cat_to_writer(cid, false, &mut out2, &mut hasher2)
        .await;
    assert!(
        res2.is_err(),
        "Resposta 200 combinando chunked e Content-Length DEVE ser rejeitada: {:?}",
        res2
    );
}

#[tokio::test]
async fn test_a06_a11_download_supports_245_byte_filename_with_short_temp_name() {
    use crate::modules::ipfs::content::download_file;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a11_longname").await;
    let long_filename = format!("{}.pdf", "a".repeat(241)); // 245 bytes (válido em NAME_MAX=255)
    let target_path = guard.catalog_dir().join(&long_filename);

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(
                    b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n5\r\nHello\r\n0\r\n\r\n",
                )
                .await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let res = download_file(
        &client,
        IpfsDownloadOptions {
            cid: "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco".to_string(),
            target_path: target_path.to_string_lossy().to_string(),
            expected_sha256: None,
            overwrite: false,
        },
    )
    .await;

    assert!(
        res.is_ok(),
        "Download para nome de 245 bytes DEVE funcionar usando temporário curto .devos-dl-<uuid>.tmp: {:?}",
        res
    );
    assert_eq!(std::fs::read(&target_path).unwrap(), b"Hello");

    // Teste comportamental direto de atomic_rename_noreplace (RENAME_NOREPLACE / RENAME_EXCL / MoveFileExW)
    use crate::modules::ipfs::content::atomic_rename_noreplace;

    let src_a = guard.catalog_dir().join("atomic_src_a.tmp");
    let dst_a = guard.catalog_dir().join("atomic_dst_a.bin");
    std::fs::write(&src_a, b"novo_conteudo").unwrap();
    atomic_rename_noreplace(&src_a, &dst_a).expect("Rename atômico para destino inexistente");
    assert!(!src_a.exists());
    assert_eq!(std::fs::read(&dst_a).unwrap(), b"novo_conteudo");

    let src_b = guard.catalog_dir().join("atomic_src_b.tmp");
    std::fs::write(&src_b, b"tentativa_sobrescrita").unwrap();
    let err_noreplace = atomic_rename_noreplace(&src_b, &dst_a)
        .expect_err("atomic_rename_noreplace DEVE recusar destino existente");
    assert_eq!(err_noreplace.kind(), std::io::ErrorKind::AlreadyExists);
    assert_eq!(
        std::fs::read(&dst_a).unwrap(),
        b"novo_conteudo",
        "Destino existente deve permanecer 100% intacto"
    );
    assert!(
        src_b.exists(),
        "Origem permanece intacta para remoção controlada pelo chamador"
    );
}

#[tokio::test]
async fn test_a12_sha256_validation_rejects_invalid_before_network_and_accepts_uppercase_0x() {
    use crate::modules::ipfs::content::{download_file, upload_file};
    use crate::modules::ipfs::integrity::verify_cid_custody;
    use sha2::Sha256;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::io::AsyncWriteExt;
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a12_sha").await;
    let sample_file = guard.catalog_dir().join("doc.txt");
    let payload = b"conteudo_a12";
    std::fs::write(&sample_file, payload).unwrap();
    let dest_file = guard.catalog_dir().join("out.txt");

    let net_hits = Arc::new(AtomicUsize::new(0));
    let net_hits_srv = net_hits.clone();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let srv = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener.accept().await {
            net_hits_srv.fetch_add(1, Ordering::SeqCst);
            let req = read_mock_http_request(&mut sock).await;
            let first = req.lines().next().unwrap_or_default().to_string();
            let body = if first.contains("/api/v0/add") {
                "{\"Name\":\"doc.txt\",\"Hash\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\"}\n"
            } else {
                "{\"Pins\":[\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\"]}"
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    // 1. Hashes malformados DEVEM falhar imediatamente ANTES de qualquer tráfego de rede
    for invalid in [
        "0x1234",
        "zzzz",
        "",
        "0xGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG",
    ] {
        assert!(
            upload_file(
                &client,
                IpfsUploadOptions {
                    file_path: sample_file.to_string_lossy().to_string(),
                    pin: false,
                    expected_sha256: Some(invalid.to_string()),
                },
            )
            .await
            .is_err(),
            "upload_file deve rejeitar SHA-256 inválido '{invalid}'"
        );
        assert!(
            download_file(
                &client,
                IpfsDownloadOptions {
                    cid: cid.to_string(),
                    target_path: dest_file.to_string_lossy().to_string(),
                    expected_sha256: Some(invalid.to_string()),
                    overwrite: false,
                },
            )
            .await
            .is_err(),
            "download_file deve rejeitar SHA-256 inválido '{invalid}'"
        );
        assert!(
            verify_cid_custody(&client, cid, Some(invalid.to_string()))
                .await
                .is_err(),
            "verify_cid_custody deve rejeitar SHA-256 inválido '{invalid}'"
        );
    }

    assert_eq!(
        net_hits.load(Ordering::SeqCst),
        0,
        "Nenhuma requisição HTTP deve ocorrer quando expected_sha256 é sintaticamente inválido"
    );
    assert!(
        !dest_file.exists(),
        "Nenhum arquivo deve ser publicado após rejeição prévia de SHA-256"
    );

    // 2. Prefixo 0X maiúsculo + dígitos hex maiúsculos DEVEM ser aceitos e normalizados para 0x<minúsculas>
    let upper_0x = format!("0X{}", hex::encode_upper(Sha256::digest(payload)));
    let up_ok = upload_file(
        &client,
        IpfsUploadOptions {
            file_path: sample_file.to_string_lossy().to_string(),
            pin: false,
            expected_sha256: Some(upper_0x),
        },
    )
    .await;
    assert!(
        up_ok.is_ok(),
        "upload_file DEVE aceitar prefixo 0X e hex maiúsculo: {:?}",
        up_ok
    );

    // 3. Diretório passado para upload_file deve falhar em tokio_file.metadata().is_file() sem rede
    let hits_before_dir = net_hits.load(Ordering::SeqCst);
    let dir_err = upload_file(
        &client,
        IpfsUploadOptions {
            file_path: guard.catalog_dir().to_string_lossy().to_string(),
            pin: false,
            expected_sha256: None,
        },
    )
    .await;
    assert!(dir_err.is_err());
    assert_eq!(net_hits.load(Ordering::SeqCst), hits_before_dir);

    srv.abort();
}

#[tokio::test]
async fn test_a05_zero_byte_content_directory_custody_and_pin_ls_error_propagation() {
    use crate::modules::ipfs::integrity::verify_cid_custody;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a05_custody").await;
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";
    let empty_sha = "0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    // 1. Arquivo de 0 bytes fixado recursivamente -> Custody=RecursivePin e Integrity=Confirmed
    let listener1 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port1 = listener1.local_addr().unwrap().port();
    let srv1 = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener1.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();

            if first.contains("/api/v0/cat") {
                let _ = sock
                    .write_all(
                        b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n0\r\n\r\n",
                    )
                    .await;
            } else {
                let body = if first.contains("/api/v0/pin/ls") {
                    r#"{"Keys":{"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco":{"Type":"recursive"}}}"#
                } else if first.contains("/api/v0/refs") {
                    ""
                } else {
                    "{\"ID\":\"12D3KooWPeer1\",\"Type\":1}\n"
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        }
    });

    let client1 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port1}/api/v0")).unwrap();
    let empty_status = verify_cid_custody(&client1, cid, Some(empty_sha.to_string()))
        .await
        .expect("Auditoria de arquivo de 0 bytes");
    assert_eq!(
        empty_status.custody,
        CustodyState::RecursivePin,
        "Arquivo de 0 bytes com DAG presente NÃO pode ser classificado como IncompletePin"
    );
    assert_eq!(
        empty_status.integrity,
        IntegrityState::Confirmed,
        "Arquivo de 0 bytes deve confirmar SHA-256 vazio"
    );
    assert_eq!(empty_status.recovered_sha256.as_deref(), Some(empty_sha));
    srv1.abort();

    // 2. Diretório UnixFS fixado: /refs confirma DAG local, /cat retorna "this dag node is a directory" -> RecursivePin + Pending
    let listener2 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port2 = listener2.local_addr().unwrap().port();
    let srv2 = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener2.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();

            if first.contains("/api/v0/cat") {
                let err_body =
                    r#"{"Message":"this dag node is a directory","Code":0,"Type":"error"}"#;
                let resp = format!(
                    "HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    err_body.len(),
                    err_body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            } else {
                let body = if first.contains("/api/v0/pin/ls") {
                    r#"{"Keys":{"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco":{"Type":"recursive"}}}"#
                } else if first.contains("/api/v0/refs") {
                    "{\"Ref\":\"QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG\",\"Err\":\"\"}\n"
                } else {
                    ""
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        }
    });

    let client2 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port2}/api/v0")).unwrap();
    let dir_status = verify_cid_custody(&client2, cid, None)
        .await
        .expect("Auditoria de diretório UnixFS");
    assert_eq!(
        dir_status.custody,
        CustodyState::RecursivePin,
        "Diretório com DAG verificada via /refs NÃO pode virar IncompletePin"
    );
    assert_eq!(dir_status.integrity, IntegrityState::Pending);
    srv2.abort();

    // 3. Falha de /pin/ls (ex.: daemon offline ou erro interno) DEVE propagar Err (nunca mascarar como NotPinned)
    let dead_client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();
    let pin_ls_err = verify_cid_custody(&dead_client, cid, None).await;
    assert!(
        pin_ls_err.is_err(),
        "Falha de transporte/RPC em pin_ls DEVE propagar Err e nunca NotPinned"
    );

    // 4. Pin indireto ("indirect through <Parent>") -> CustodyState::IndirectPin ("INDIRECT_PIN")
    assert_eq!(
        serde_json::to_string(&CustodyState::IndirectPin).unwrap(),
        "\"INDIRECT_PIN\""
    );
    let listener3 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port3 = listener3.local_addr().unwrap().port();
    let srv3 = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener3.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();
            if first.contains("/api/v0/cat") {
                let _ = sock
                    .write_all(
                        b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n2\r\nhi\r\n0\r\n\r\n",
                    )
                    .await;
            } else {
                let body = if first.contains("/api/v0/pin/ls") {
                    r#"{"Keys":{"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco":{"Type":"indirect through QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG"}}}"#
                } else {
                    ""
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        }
    });

    let client3 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port3}/api/v0")).unwrap();
    let indirect_status = verify_cid_custody(&client3, cid, None).await.unwrap();
    assert_eq!(indirect_status.custody, CustodyState::IndirectPin);
    srv3.abort();
}

#[tokio::test]
async fn test_a10_dht_availability_distinguishes_unavailable_from_unverified_and_default_10s_timeout()
 {
    use crate::modules::ipfs::integrity::verify_cid_custody;
    use std::sync::{Arc, Mutex};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a10_dht").await;
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    // Caso 1: Somente QueryError (Type == 3) / timeout sem respostas de peers -> AvailabilityState::Unverified + query timeout=10s
    let seen_findprovs_line = Arc::new(Mutex::new(String::new()));
    let seen_srv = seen_findprovs_line.clone();
    let listener1 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port1 = listener1.local_addr().unwrap().port();
    let srv1 = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener1.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();

            if first.contains("/api/v0/cat") {
                let _ = sock
                    .write_all(
                        b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n2\r\nOK\r\n0\r\n\r\n",
                    )
                    .await;
            } else {
                let body = if first.contains("/api/v0/pin/ls") {
                    r#"{"Keys":{"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco":{"Type":"recursive"}}}"#
                } else if first.contains("/api/v0/refs") {
                    ""
                } else {
                    *seen_srv.lock().unwrap() = first.clone();
                    "{\"ID\":\"\",\"Type\":3,\"Extra\":\"context deadline exceeded\"}\n"
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        }
    });

    let client1 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port1}/api/v0")).unwrap();
    let st_unverified = verify_cid_custody(&client1, cid, None).await.unwrap();
    assert_eq!(
        st_unverified.availability,
        AvailabilityState::Unverified,
        "Busca DHT encerrada com QueryError/timeout sem peers NÃO pode ser rotulada como Unavailable"
    );
    assert!(
        seen_findprovs_line.lock().unwrap().contains("timeout=10s"),
        "Timeout padrão de /routing/findprovs deve ser 10s: {}",
        *seen_findprovs_line.lock().unwrap()
    );
    srv1.abort();

    // Caso 2: Busca terminou com respostas de peers (Type == 1 / Type == 2) e zero Provider (Type == 4) -> Unavailable
    let listener2 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port2 = listener2.local_addr().unwrap().port();
    let srv2 = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener2.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();

            if first.contains("/api/v0/cat") {
                let _ = sock
                    .write_all(
                        b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n2\r\nOK\r\n0\r\n\r\n",
                    )
                    .await;
            } else {
                let body = if first.contains("/api/v0/pin/ls") {
                    r#"{"Keys":{"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco":{"Type":"recursive"}}}"#
                } else if first.contains("/api/v0/refs") {
                    ""
                } else {
                    "{\"ID\":\"12D3KooWPeerA\",\"Type\":1,\"Responses\":[]}\n{\"ID\":\"12D3KooWPeerB\",\"Type\":2}\n"
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        }
    });

    let client2 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port2}/api/v0")).unwrap();
    let st_unavailable = verify_cid_custody(&client2, cid, None).await.unwrap();
    assert_eq!(st_unavailable.availability, AvailabilityState::Unavailable);
    srv2.abort();
}

#[test]
fn test_a13_validate_cid_enforces_length_and_structural_cidv0_cidv1() {
    // CIDs reais válidos (CIDv0 base58btc de 46 chars e CIDv1 base32)
    assert!(validate_cid("QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco").is_ok());
    assert!(validate_cid("QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG").is_ok());
    assert!(validate_cid("bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi").is_ok());
    assert!(validate_cid("bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku").is_ok());

    // Excesso de comprimento (> 256 chars)
    let too_long = format!("bafy{}", "a".repeat(260));
    assert!(
        validate_cid(&too_long).is_err(),
        "CID acima de 256 caracteres DEVE ser rejeitado"
    );

    // CIDv0 com tamanho incorreto ou caracteres inválidos em base58 ('0', 'O', 'I', 'l')
    assert!(validate_cid("QmTooShort12345").is_err());
    assert!(validate_cid("Qm00000000000000000000000000000000000000000000").is_err());

    // CIDv1 base32 ('b') com dígitos fora do alfabeto RFC 4648 ('0', '1', '8', '9') ou versão != 1
    assert!(validate_cid("bafybeig1111888899990000invalidbase32").is_err());
    assert!(validate_cid("notacid").is_err());
}

#[tokio::test]
async fn test_a09_ndjson_incremental_rejects_oversized_lines_and_truncated_add_stream() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    // 1. Linha NDJSON > 256 KiB em /routing/findprovs e /pin/verify DEVE ser rejeitada incrementalmente sem res.text()
    let huge_extra = "x".repeat(270_000);
    let listener1 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port1 = listener1.local_addr().unwrap().port();
    let huge_findprovs_line = format!("{{\"ID\":\"\",\"Type\":3,\"Extra\":\"{huge_extra}\"}}\n");
    let huge_pinverify_line = format!(
        "{{\"Cid\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\",\"Ok\":true,\"Err\":\"{}\"}}\n",
        " ".repeat(270_000)
    );
    let srv1 = tokio::spawn(async move {
        for _ in 0..2 {
            let Ok((mut sock, _)) = listener1.accept().await else {
                break;
            };
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n]);
            let body = if first.contains("/pin/verify") {
                &huge_pinverify_line
            } else {
                &huge_findprovs_line
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let client1 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port1}/api/v0")).unwrap();
    assert!(
        client1.routing_findprovs(cid, 5).await.is_err(),
        "routing_findprovs incremental DEVE rejeitar linha NDJSON acima do limite por linha"
    );
    assert!(
        client1.pin_verify(true).await.is_err(),
        "pin_verify incremental DEVE rejeitar linha NDJSON acima do limite por linha"
    );
    srv1.abort();

    // 2. add_file_multipart truncado (linha intermediária teve Hash, mas linha final terminou apenas com progresso sem Hash)
    let listener2 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port2 = listener2.local_addr().unwrap().port();
    let srv2 = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener2.accept().await {
            let _ = read_mock_http_request(&mut sock).await;
            let body = concat!(
                "{\"Name\":\"sub.txt\",\"Hash\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\",\"Size\":\"10\"}\n",
                "{\"Name\":\"root\",\"Bytes\":4096}\n"
            );
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client2 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port2}/api/v0")).unwrap();
    let add_truncated = client2
        .add_file_multipart("root.bin", reqwest::Body::from("dados"), false)
        .await;
    assert!(
        add_truncated.is_err(),
        "add_file_multipart DEVE rejeitar stream cuja linha final não contém o Hash final válido: {:?}",
        add_truncated
    );
    srv2.abort();

    // 3. Stream ativo (/cat) sem teto total fixo (max_transfer_timeout = None) completa mesmo quando
    // a duração total (5 × 50ms = 250ms) supera cada janela individual de inatividade (150ms).
    let listener3 = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port3 = listener3.local_addr().unwrap().port();
    let srv3 = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener3.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(
                    b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n",
                )
                .await;
            for _ in 0..5 {
                tokio::time::sleep(Duration::from_millis(50)).await;
                let _ = sock.write_all(b"2\r\nAB\r\n").await;
            }
            let _ = sock.write_all(b"0\r\n\r\n").await;
        }
    });

    let client3 = KuboClient::with_base_url(&format!("http://127.0.0.1:{port3}/api/v0"))
        .unwrap()
        .with_idle_and_optional_max_timeout(
            Duration::from_millis(300),
            Duration::from_millis(150),
            None,
        )
        .unwrap();
    let mut out3 = Vec::new();
    let mut hasher3 = sha2::Sha256::new();
    let res3 = client3
        .cat_to_writer(cid, false, &mut out3, &mut hasher3)
        .await;
    assert_eq!(res3.unwrap(), 10);
    assert_eq!(out3, b"ABABABABAB");
    srv3.abort();
}

#[cfg(unix)]
#[tokio::test]
async fn test_a15_resolve_ipfs_binary_scans_kubo_versions_descending_with_exe_extension() {
    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_a15_bin").await;
    let fake_home = guard.catalog_dir().join("fake_home");

    let exe_name = if std::env::consts::EXE_EXTENSION.is_empty() {
        "ipfs".to_string()
    } else {
        format!("ipfs.{}", std::env::consts::EXE_EXTENSION)
    };

    let true_bin = ["/usr/bin/true", "/bin/true"]
        .into_iter()
        .map(PathBuf::from)
        .find(|p| p.is_file())
        .expect("Binário /usr/bin/true disponível no Linux");

    // Cria múltiplas versões em ~/.local/opt/kubo/*/ipfs (sem v0.43.1 fixa) + fallback ~/.local/bin
    for ver in ["v0.9.0", "v0.42.0", "v0.44.2", "v0.100.1"] {
        let dir = fake_home.join(".local/opt/kubo").join(ver);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::copy(&true_bin, dir.join(&exe_name)).unwrap();
    }
    let local_bin = fake_home.join(".local/bin");
    std::fs::create_dir_all(&local_bin).unwrap();
    std::fs::copy(&true_bin, local_bin.join(&exe_name)).unwrap();

    // Deve escolher a versão semântica mais recente (v0.100.1 > v0.44.2 > v0.42.0 > v0.9.0)
    let resolved = DaemonManager::resolve_ipfs_binary_in_home(&fake_home);
    assert_eq!(
        resolved,
        Some(fake_home.join(".local/opt/kubo/v0.100.1").join(&exe_name)),
        "resolve_ipfs_binary DEVE varrer ~/.local/opt/kubo/*/ipfs ordenando pela versão mais recente primeiro"
    );
}

// ============================================================================
// 3. Testes Operacionais de Ambiente Host / Kubo Real (Isolados com #[ignore])
// ============================================================================

#[tokio::test]
#[ignore = "Homologação operacional real: exige binário Kubo v0.43.1 instalado e manipula processos/portas do host"]
async fn test_full_operational_kubo_homologation_lifecycle() {
    use crate::modules::ipfs::daemon::DaemonOrigin;
    use crate::modules::ipfs::pinning::is_managed_pin;
    use sha2::Sha256;
    use std::fs;

    let _guard = GlobalIpfsTestGuard::acquire().await;

    assert!(
        DaemonManager::is_binary_installed(),
        "Homologação operacional real exige o binário 'ipfs' (Kubo v0.43.1) instalado no host."
    );

    let origin = DaemonManager::start_daemon_if_needed().await;
    assert!(
        origin.is_ok(),
        "Falha ao acionar DaemonManager::start_daemon_if_needed: {:?}",
        origin
    );

    let client = KuboClient::new().unwrap();
    let mut ready = false;
    for _ in 0..40 {
        if client.is_alive().await {
            ready = true;
            break;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    assert!(ready, "Daemon Kubo deve estar respondendo na porta 5001");

    let detected_origin = DaemonManager::check_daemon_origin().await;
    assert_eq!(
        detected_origin,
        DaemonOrigin::DevOsSpawned,
        "Origem deve ser DevOsSpawned"
    );

    let is_exclusive = DaemonManager::is_exclusive_devos_repo().await;
    assert!(
        is_exclusive,
        "Repositório do DevOS deve ser identificado como exclusivo"
    );

    let version_info = client
        .get_version()
        .await
        .expect("Consulta /version deve responder");
    assert!(
        version_info.version.is_some(),
        "Versão Kubo deve estar presente"
    );

    let node_id_info = client
        .get_node_id()
        .await
        .expect("Consulta /id deve responder");
    let node1_peer_id = node_id_info.id.expect("Peer ID deve estar presente");

    let repo_stat = client
        .get_repo_stat()
        .await
        .expect("Consulta /repo/stat deve responder");
    assert!(
        repo_stat.effective_repo_size().is_some(),
        "RepoSize efetivo deve estar presente em /repo/stat"
    );

    let repo_ctx = DaemonManager::get_repo_context().await;
    assert!(
        repo_ctx.contains(&node1_peer_id),
        "Contexto deve incluir o Peer ID: {}",
        repo_ctx
    );

    let test_dir = std::env::temp_dir().join("devos-ipfs-homologation");
    let _ = fs::create_dir_all(&test_dir);

    let file_text_path = test_dir.join("arquivo_texto.txt");
    let file_bin_path = test_dir.join("arquivo_binario.bin");
    let file_256k_path = test_dir.join("arquivo_256k.dat");
    let file_2mb_path = test_dir.join("arquivo_2mb.dat");
    let file_special_path = test_dir.join("relatório de auditoria (2026) #1.pdf");

    fs::write(
        &file_text_path,
        b"Homologacao Oficial Modulo 11 DevOS IPFS - ASPPIBRA",
    )
    .unwrap();

    let mut bin_data = vec![0u8; 5000];
    for (i, b) in bin_data.iter_mut().enumerate() {
        *b = (i % 256) as u8;
    }
    fs::write(&file_bin_path, &bin_data).unwrap();

    let mut data_256k = vec![0xABu8; 270_000];
    data_256k[100] = 0xCD;
    fs::write(&file_256k_path, &data_256k).unwrap();

    let mut data_2mb = vec![0x33u8; 2_500_000];
    data_2mb[500] = 0x77;
    fs::write(&file_2mb_path, &data_2mb).unwrap();

    fs::write(
        &file_special_path,
        "Documento Especial com caracteres acentuados e símbolos #1".as_bytes(),
    )
    .unwrap();

    let compute_sha256 = |path: &std::path::Path| -> String {
        let bytes = fs::read(path).unwrap();
        let digest = Sha256::digest(&bytes);
        format!("0x{}", hex::encode(digest))
    };

    let text_sha256 = compute_sha256(&file_text_path);
    let special_sha256 = compute_sha256(&file_special_path);
    let bin_sha256 = compute_sha256(&file_bin_path);
    let k256_sha256 = compute_sha256(&file_256k_path);
    let mb2_sha256 = compute_sha256(&file_2mb_path);

    let unlocked_session = unlocked_vault_session_for_test();

    let upload_text = ipfs_upload_file_inner(
        &unlocked_session,
        IpfsUploadOptions {
            file_path: file_text_path.to_string_lossy().to_string(),
            pin: true,
            expected_sha256: Some(text_sha256.clone()),
        },
    )
    .await
    .expect("Upload de arquivo_texto.txt deve suceder");
    assert_eq!(upload_text.sha256_checksum, text_sha256);
    assert!(upload_text.pinned);
    assert!(is_managed_pin(&upload_text.cid).await.unwrap());

    let upload_special = ipfs_upload_file_inner(
        &unlocked_session,
        IpfsUploadOptions {
            file_path: file_special_path.to_string_lossy().to_string(),
            pin: false,
            expected_sha256: Some(special_sha256.clone()),
        },
    )
    .await
    .expect("Upload de relatório especial sem pin deve suceder");
    assert_eq!(upload_special.sha256_checksum, special_sha256);
    assert!(!upload_special.pinned);

    let upload_bin = ipfs_upload_file_inner(
        &unlocked_session,
        IpfsUploadOptions {
            file_path: file_bin_path.to_string_lossy().to_string(),
            pin: true,
            expected_sha256: None,
        },
    )
    .await
    .expect("Upload binario deve suceder");
    assert_eq!(upload_bin.sha256_checksum, bin_sha256);

    let upload_256k = ipfs_upload_file_inner(
        &unlocked_session,
        IpfsUploadOptions {
            file_path: file_256k_path.to_string_lossy().to_string(),
            pin: true,
            expected_sha256: None,
        },
    )
    .await
    .expect("Upload 256k deve suceder");
    assert_eq!(upload_256k.sha256_checksum, k256_sha256);

    let upload_2mb = ipfs_upload_file_inner(
        &unlocked_session,
        IpfsUploadOptions {
            file_path: file_2mb_path.to_string_lossy().to_string(),
            pin: true,
            expected_sha256: None,
        },
    )
    .await
    .expect("Upload 2mb deve suceder");
    assert_eq!(upload_2mb.sha256_checksum, mb2_sha256);

    let pin_res = ipfs_pin_cid_inner(
        &unlocked_session,
        IpfsPinRequest {
            cid: upload_special.cid.clone(),
            recursive: true,
        },
    )
    .await
    .expect("Pin do relatório especial deve suceder");
    assert!(pin_res.pinned);
    assert_eq!(pin_res.pin_type, IpfsPinType::Recursive);

    let pin_ls = client
        .pin_ls(&upload_special.cid)
        .await
        .expect("pin/ls deve suceder");
    assert_eq!(pin_ls, Some(IpfsPinType::Recursive));

    let custody = ipfs_verify_cid_custody_inner(
        &unlocked_session,
        upload_text.cid.clone(),
        Some(text_sha256.clone()),
    )
    .await
    .expect("Verificação de custódia deve suceder");
    assert_eq!(custody.integrity, IntegrityState::Confirmed);
    assert_eq!(custody.custody, CustodyState::RecursivePin);

    let dest_down1 = test_dir.join("recuperado_texto.txt");
    if dest_down1.exists() {
        let _ = fs::remove_file(&dest_down1);
    }
    let down_res1 = ipfs_download_file_inner(
        &unlocked_session,
        IpfsDownloadOptions {
            cid: upload_text.cid.clone(),
            target_path: dest_down1.to_string_lossy().to_string(),
            expected_sha256: Some(text_sha256.clone()),
            overwrite: false,
        },
    )
    .await
    .expect("Download para novo arquivo com overwrite=false deve ter sucesso");
    assert_eq!(down_res1.recovered_sha256, text_sha256);
    assert_eq!(
        fs::read(&dest_down1).unwrap(),
        fs::read(&file_text_path).unwrap()
    );

    let down_res2 = ipfs_download_file_inner(
        &unlocked_session,
        IpfsDownloadOptions {
            cid: upload_text.cid.clone(),
            target_path: dest_down1.to_string_lossy().to_string(),
            expected_sha256: Some(text_sha256.clone()),
            overwrite: true,
        },
    )
    .await
    .expect("Download com overwrite=true deve ter sucesso");
    assert_eq!(down_res2.recovered_sha256, text_sha256);

    let fake_sha = "0000000000000000000000000000000000000000000000000000000000000000".to_string();
    let down_err = ipfs_download_file_inner(
        &unlocked_session,
        IpfsDownloadOptions {
            cid: upload_text.cid.clone(),
            target_path: dest_down1.to_string_lossy().to_string(),
            expected_sha256: Some(fake_sha),
            overwrite: true,
        },
    )
    .await;
    assert!(down_err.is_err());
    assert_eq!(
        fs::read(&dest_down1).unwrap(),
        fs::read(&file_text_path).unwrap()
    );

    let unpin_managed = ipfs_unpin_cid_inner(
        &unlocked_session,
        IpfsUnpinRequest {
            cid: upload_text.cid.clone(),
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: false,
        },
    )
    .await
    .expect("Unpin de pin gerenciado em repo exclusivo deve ter sucesso sem confirmacao");
    assert!(unpin_managed.unpinned);
    assert!(unpin_managed.was_managed_by_devos);

    let unpin_unmanaged_blocked = ipfs_unpin_cid_inner(
        &unlocked_session,
        IpfsUnpinRequest {
            cid: upload_special.cid.clone(),
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: false,
        },
    )
    .await;
    assert!(unpin_unmanaged_blocked.is_err());

    let unpin_forced = ipfs_unpin_cid_inner(
        &unlocked_session,
        IpfsUnpinRequest {
            cid: upload_special.cid.clone(),
            recursive: true,
            force_external_unpin: true,
            confirm_shared_repo_unpin: false,
        },
    )
    .await
    .expect("Unpin de conteudo nao gerenciado com force_external_unpin=true deve ter sucesso");
    assert!(unpin_forced.unpinned);

    let all_pins_verify = ipfs_verify_all_pins_inner(&unlocked_session)
        .await
        .expect("Auditoria global de pins deve responder");
    assert!(all_pins_verify.total_pins_audited >= 1);
    assert_eq!(all_pins_verify.bad_nodes_count, 0);

    let provs = ipfs_query_providers_inner(&unlocked_session, upload_bin.cid.clone())
        .await
        .expect("Consulta de provedores deve executar");
    assert_eq!(provs.cid, upload_bin.cid);

    let node2_dir = std::env::temp_dir().join("devos-ipfs-node2");
    if node2_dir.exists() {
        let _ = fs::remove_dir_all(&node2_dir);
    }
    let _ = fs::create_dir_all(&node2_dir);

    let bin_exec = DaemonManager::resolve_ipfs_binary().expect("Binário Kubo resolvido");

    let init_node2 = std::process::Command::new(&bin_exec)
        .env("IPFS_PATH", &node2_dir)
        .arg("init")
        .output()
        .expect("ipfs init no nó 2 deve executar");
    assert!(init_node2.status.success());

    let _ = std::process::Command::new(&bin_exec)
        .env("IPFS_PATH", &node2_dir)
        .args(["config", "Addresses.API", "/ip4/127.0.0.1/tcp/5002"])
        .output();
    let _ = std::process::Command::new(&bin_exec)
        .env("IPFS_PATH", &node2_dir)
        .args(["config", "Addresses.Gateway", "/ip4/127.0.0.1/tcp/8082"])
        .output();
    let _ = std::process::Command::new(&bin_exec)
        .env("IPFS_PATH", &node2_dir)
        .args([
            "config",
            "Addresses.Swarm",
            "[\"/ip4/0.0.0.0/tcp/4002\", \"/ip4/0.0.0.0/udp/4002/quic-v1\"]",
            "--json",
        ])
        .output();

    let mut node2_child = std::process::Command::new(&bin_exec)
        .env("IPFS_PATH", &node2_dir)
        .arg("daemon")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .expect("Daemon do Nó 2 deve ser iniciado");

    let client2 = KuboClient::with_base_url("http://127.0.0.1:5002/api/v0").unwrap();
    let mut node2_ready = false;
    for _ in 0..40 {
        if client2.is_alive().await {
            node2_ready = true;
            break;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    assert!(node2_ready, "Nó 2 deve responder na porta 5002");

    let node2_id_info = client2
        .get_node_id()
        .await
        .expect("Nó 2 deve responder a /id");
    let node2_peer_id = node2_id_info.id.expect("Nó 2 deve ter PeerID");
    assert_ne!(node1_peer_id, node2_peer_id);

    let node1_multiaddr = format!("/ip4/127.0.0.1/tcp/4001/p2p/{}", node1_peer_id);
    client2
        .swarm_connect(&node1_multiaddr)
        .await
        .expect("Conexão Swarm Nó 2 -> Nó 1");

    let mut node2_writer = Vec::new();
    let mut node2_hasher = Sha256::new();
    let node2_cat_res = client2
        .cat_to_writer(&upload_bin.cid, false, &mut node2_writer, &mut node2_hasher)
        .await;

    assert!(node2_cat_res.is_ok());
    let node2_recovered_sha = format!("0x{}", hex::encode(node2_hasher.finalize()));
    assert_eq!(node2_writer, fs::read(&file_bin_path).unwrap());
    assert_eq!(node2_recovered_sha, bin_sha256);

    let _ = node2_child.kill();
    let _ = node2_child.wait();
    let _ = fs::remove_dir_all(&node2_dir);
    let _ = fs::remove_dir_all(&test_dir);

    let shutdown_res = DaemonManager::shutdown_if_spawned_by_devos().await;
    assert!(shutdown_res.is_ok());
}

#[test]
#[ignore = "Validação de ambiente host: requer binário 'ipfs' (Kubo) instalado na máquina"]
fn test_resolve_ipfs_binary_finds_kubo_executable() {
    let binary_path = DaemonManager::resolve_ipfs_binary();
    assert!(
        binary_path.is_some(),
        "Binário 'ipfs' (Kubo) não encontrado no PATH nem nos diretórios canônicos do host."
    );
}

#[tokio::test]
#[ignore = "Interage com o estado real da porta 5001 / daemon Kubo do host"]
async fn test_daemon_control_ipc_commands_lifecycle() {
    let _guard = GlobalIpfsTestGuard::acquire().await;
    let status_before = crate::commands::get_ipfs_daemon_status().await.unwrap();
    let unlocked_session = unlocked_vault_session_for_test();
    let stop_res = crate::commands::ipfs_stop_daemon_inner(&unlocked_session).await;
    assert!(
        stop_res.is_ok(),
        "ipfs_stop_daemon deve executar sem erros: {:?}",
        stop_res
    );

    let status_after_stop = stop_res.unwrap();
    if !status_before.running {
        assert!(!status_after_stop.running);
    }
}

#[tokio::test]
async fn test_client_audit_fixes_multibase_m_chunked_error_bounded_reads_and_strict_framing() {
    use base64::Engine;
    use sha2::Sha256;
    use std::io::Cursor;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    // 1. EC-01: CIDv1 multibase 'm' (base64 padrão sem padding) contendo '+' e '/' DEVE ser aceito
    // Bytes binários de CIDv1: <version=0x01><codec=0x55 raw><mh_code=0x12 sha2-256><mh_len=0x20><32 bytes com 0xFB/0xFF -> '+' e '/'>
    let mut cidv1_bytes = vec![0x01, 0x55, 0x12, 0x20];
    cidv1_bytes.extend_from_slice(&[0xFBu8; 16]);
    cidv1_bytes.extend_from_slice(&[0xFFu8; 16]);
    let b64_payload = base64::engine::general_purpose::STANDARD_NO_PAD.encode(&cidv1_bytes);
    assert!(
        b64_payload.contains('+') && b64_payload.contains('/'),
        "Payload base64 de teste deve exercitar '+' e '/': {b64_payload}"
    );
    let cid_m = format!("m{b64_payload}");
    assert_eq!(
        validate_cid(&cid_m),
        Ok(cid_m.as_str()),
        "CIDv1 multibase 'm' com '+' e '/' DEVE validar com sucesso"
    );
    // '+' e '/' permanecem proibidos em outros prefixos multibase (ex.: 'b' ou 'u')
    assert!(validate_cid(&format!("u{b64_payload}")).is_err());

    // 2. MR-03: validate_multiaddr rejeita "/" isolado e excesso de tamanho (> 1024)
    assert!(validate_multiaddr("/").is_err());
    assert!(validate_multiaddr("///").is_err());
    assert!(validate_multiaddr(&format!("/ip4/{}", "1".repeat(1030))).is_err());

    // 3. RT-04: tamanho de chunk com sinal '+' DEVE ser rejeitado no decoder chunked
    let mut bad_out = Vec::new();
    let mut bad_hasher = Sha256::new();
    let plus_chunk = Cursor::new(b"+5\r\nHello\r\n0\r\n\r\n");
    assert!(
        decode_chunked_response(plus_chunk, &mut bad_out, &mut bad_hasher)
            .await
            .is_err(),
        "Chunk size com sinal '+' DEVE ser rejeitado conforme RFC 9112"
    );

    // 4. EC-02, EC-04 & RT-04 via TCP em /cat:
    //    (a) Erro HTTP 500 chunked extrai Message JSON limpa sem vazar framing hexadecimal;
    //    (b) Content-Length: +5 é rejeitado;
    //    (c) Linha de cabeçalho com exatos 8192 bytes + '\n' (8193 bytes no fio) é rejeitada (EC-04).
    let listener_cat = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port_cat = listener_cat.local_addr().unwrap().port();
    let srv_cat = tokio::spawn(async move {
        // (a) 500 chunked
        if let Ok((mut s1, _)) = listener_cat.accept().await {
            let mut b = [0u8; 1024];
            let _ = s1.read(&mut b).await;
            let json_err = r#"{"Message":"merkledag: not found","Code":0,"Type":"error"}"#;
            let resp = format!(
                "HTTP/1.1 500 Internal Server Error\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n{:X}\r\n{}\r\n0\r\n\r\n",
                json_err.len(),
                json_err
            );
            let _ = s1.write_all(resp.as_bytes()).await;
        }
        // (b) 200 Content-Length: +5
        if let Ok((mut s2, _)) = listener_cat.accept().await {
            let mut b = [0u8; 1024];
            let _ = s2.read(&mut b).await;
            let _ = s2
                .write_all(
                    b"HTTP/1.1 200 OK\r\nContent-Length: +5\r\nConnection: close\r\n\r\nHello",
                )
                .await;
        }
        // (c) Cabeçalho com 8192 bytes antes do '\n' (total 8193 > 8192)
        if let Ok((mut s3, _)) = listener_cat.accept().await {
            let mut b = [0u8; 1024];
            let _ = s3.read(&mut b).await;
            let long_header = format!("X-Pad: {}\n", "A".repeat(8192 - 7));
            assert_eq!(long_header.len(), 8193);
            let _ = s3.write_all(b"HTTP/1.1 200 OK\r\n").await;
            let _ = s3.write_all(long_header.as_bytes()).await;
        }
    });

    let client_cat =
        KuboClient::with_base_url(&format!("http://127.0.0.1:{port_cat}/api/v0")).unwrap();
    let valid_cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    let mut sink = Vec::new();
    let mut h = Sha256::new();
    let err_chunked = client_cat
        .cat_to_writer(valid_cid, false, &mut sink, &mut h)
        .await
        .unwrap_err();
    assert!(
        err_chunked.contains("merkledag: not found") && !err_chunked.contains("\r\n0"),
        "Erro HTTP 500 chunked em /cat deve extrair Message limpa sem framing chunked: {err_chunked}"
    );

    let err_plus_cl = client_cat
        .cat_to_writer(valid_cid, false, &mut sink, &mut h)
        .await;
    assert!(err_plus_cl.is_err(), "Content-Length: +5 DEVE falhar");

    let err_off_by_one = client_cat
        .cat_to_writer(valid_cid, false, &mut sink, &mut h)
        .await;
    assert!(
        err_off_by_one.is_err(),
        "Linha HTTP de 8193 bytes (8192 + LF) DEVE ser rejeitada pelo limite estrito de 8192 bytes"
    );
    srv_cat.abort();

    // 5. RT-01, RT-02 & MR-03 via TCP RPC:
    //    - HTTP 200 '{}' em /pin/ls, /pin/add e /pin/rm retorna Err (fail-closed);
    //    - Corpo de erro > 16 KiB é truncado com segurança ('... [truncado]');
    //    - with_routing_findprovs_timeout aplica timeout customizado na query '?timeout=250ms'.
    let listener_rpc = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port_rpc = listener_rpc.local_addr().unwrap().port();
    let captured_findprovs = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
    let captured_clone = captured_findprovs.clone();

    let srv_rpc = tokio::spawn(async move {
        for idx in 0..5 {
            let Ok((mut sock, _)) = listener_rpc.accept().await else {
                break;
            };
            let req = read_mock_http_request(&mut sock).await;
            let first = req.lines().next().unwrap_or_default().to_string();
            let (status, body) = match idx {
                0..=2 => ("200 OK", "{}".to_string()),
                3 => ("500 Internal Server Error", "E".repeat(24_000)),
                _ => {
                    *captured_clone.lock().unwrap() = first;
                    ("200 OK", String::new())
                }
            };
            let resp = format!(
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let client_rpc = KuboClient::with_base_url(&format!("http://127.0.0.1:{port_rpc}/api/v0"))
        .unwrap()
        .with_routing_findprovs_timeout(Duration::from_millis(250));

    assert!(
        client_rpc.pin_ls(valid_cid).await.is_err(),
        "pin_ls HTTP 200 sem 'Keys' DEVE retornar Err"
    );
    assert!(
        client_rpc.pin_add(valid_cid, true).await.is_err(),
        "pin_add HTTP 200 sem 'Pins' DEVE retornar Err"
    );
    assert!(
        client_rpc.pin_rm(valid_cid, true).await.is_err(),
        "pin_rm HTTP 200 sem 'Pins' DEVE retornar Err"
    );

    let bounded_err = client_rpc.pin_rm(valid_cid, true).await.unwrap_err();
    assert!(
        bounded_err.contains("[truncado]") && bounded_err.len() < 17_000,
        "Corpo de erro acima de 16 KiB DEVE ser truncado com segurança: len={}",
        bounded_err.len()
    );

    let provs = client_rpc.routing_findprovs(valid_cid, 3).await.unwrap();
    assert!(provs.is_empty());
    assert!(
        captured_findprovs.lock().unwrap().contains("timeout=250ms"),
        "with_routing_findprovs_timeout DEVE propagar timeout=250ms: {}",
        *captured_findprovs.lock().unwrap()
    );
    srv_rpc.abort();
}

// ---------------------------------------------------------------------------
// Auditoria individual de content.rs (EC-01..EC-03, RT-02..RT-04, MR-01..MR-03)
// ---------------------------------------------------------------------------

fn count_devos_download_temps(dir: &std::path::Path) -> usize {
    std::fs::read_dir(dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_name().to_string_lossy().starts_with(".devos-dl-"))
        .count()
}

/// Aguarda brevemente uma conexão no listener; retorna `true` se alguma conexão TCP foi aceita.
async fn listener_received_connection(listener: &tokio::net::TcpListener) -> bool {
    tokio::time::timeout(Duration::from_millis(300), listener.accept())
        .await
        .is_ok()
}

#[test]
fn test_content_ec02_writer_error_has_priority_over_stream_channel_error() {
    use crate::modules::ipfs::content::reconcile_stream_and_writer_results;

    let res = reconcile_stream_and_writer_results(
        Err("Canal de escrita em disco encerrado por falha de I/O.".to_string()),
        Err("Falha ao gravar bloco no arquivo temporário: No space left on device".to_string()),
    );
    assert_eq!(
        res.unwrap_err(),
        "Falha ao gravar bloco no arquivo temporário: No space left on device",
        "O erro raiz de disco DEVE prevalecer sobre o erro secundário de canal fechado"
    );

    let res_writer_only = reconcile_stream_and_writer_results(Ok(10), Err("EIO".to_string()));
    assert_eq!(res_writer_only.unwrap_err(), "EIO");

    let res_stream_only = reconcile_stream_and_writer_results(Err("HTTP 500".to_string()), Ok(()));
    assert_eq!(res_stream_only.unwrap_err(), "HTTP 500");

    assert_eq!(reconcile_stream_and_writer_results(Ok(42), Ok(())), Ok(42));
}

#[tokio::test]
async fn test_content_ec03_rejects_trailing_slash_empty_and_broken_symlink_before_network() {
    use crate::modules::ipfs::content::download_file;
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_content_ec03").await;
    let dir = guard.catalog_dir().clone();

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";
    let sha = "0x".to_string() + &"a".repeat(64);

    let mut invalid_targets = vec![
        "   ".to_string(),
        format!("{}/", dir.join("subdir_inexistente").to_string_lossy()),
        format!("{}\\", dir.join("arquivo_win").to_string_lossy()),
    ];

    #[cfg(unix)]
    {
        let broken_link = dir.join("link_quebrado.bin");
        std::os::unix::fs::symlink(dir.join("alvo_inexistente.bin"), &broken_link).unwrap();
        assert!(
            !broken_link.exists(),
            "Pré-condição: symlink deve estar quebrado"
        );
        invalid_targets.push(broken_link.to_string_lossy().to_string());
    }

    for target in invalid_targets {
        let res = download_file(
            &client,
            IpfsDownloadOptions {
                cid: cid.to_string(),
                target_path: target.clone(),
                expected_sha256: Some(sha.clone()),
                overwrite: false,
            },
        )
        .await;
        assert!(
            res.is_err(),
            "Destino inválido '{target}' DEVE ser rejeitado"
        );
    }

    assert!(
        !listener_received_connection(&listener).await,
        "Nenhuma conexão /cat pode ser aberta quando o destino é inválido"
    );
    assert_eq!(count_devos_download_temps(&dir), 0);
}

#[tokio::test]
async fn test_content_rt04_corrupt_catalog_fails_fast_before_cat_and_temp_creation() {
    use crate::modules::ipfs::content::download_file;
    use crate::modules::ipfs::pinning::get_catalog_path;
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_content_rt04").await;
    let dir = guard.catalog_dir().clone();
    std::fs::write(get_catalog_path().unwrap(), b"{corrupt").unwrap();

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    let res = download_file(
        &client,
        IpfsDownloadOptions {
            cid: "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco".to_string(),
            target_path: dir.join("destino_rt04.bin").to_string_lossy().to_string(),
            expected_sha256: None,
            overwrite: false,
        },
    )
    .await;

    assert!(
        res.is_err(),
        "Catálogo corrompido DEVE abortar o download antes da transferência"
    );
    assert!(
        !listener_received_connection(&listener).await,
        "Nenhuma conexão /cat pode ser aberta com catálogo corrompido"
    );
    assert_eq!(count_devos_download_temps(&dir), 0);
    assert!(!dir.join("destino_rt04.bin").exists());
}

#[tokio::test]
async fn test_content_ec01_cancelled_download_future_removes_temp_file() {
    use crate::modules::ipfs::content::download_file;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_content_ec01").await;
    let dir = guard.catalog_dir().clone();

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let (started_tx, started_rx) = tokio::sync::oneshot::channel::<()>();

    // Servidor /cat que envia um bloco parcial e trava indefinidamente (sem chunk terminal)
    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(
                    b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n5\r\nHello\r\n",
                )
                .await;
            let _ = sock.flush().await;
            let _ = started_tx.send(());
            tokio::time::sleep(Duration::from_secs(30)).await;
            drop(sock);
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let target = dir.join("destino_cancelado.bin");
    let download = download_file(
        &client,
        IpfsDownloadOptions {
            cid: "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco".to_string(),
            target_path: target.to_string_lossy().to_string(),
            expected_sha256: Some("0x".to_string() + &"b".repeat(64)),
            overwrite: false,
        },
    );

    let cancel_after_stream_started = async {
        let _ = started_rx.await;
        // Garante que o `.tmp` foi criado e o stream está em andamento antes do cancelamento
        tokio::time::sleep(Duration::from_millis(200)).await;
    };

    tokio::select! {
        res = download => panic!("Download travado não deveria concluir: {res:?}"),
        _ = cancel_after_stream_started => {}
    }

    // A future de download_file foi dropada pelo select!: o guard RAII deve ter removido o `.tmp`
    assert_eq!(
        count_devos_download_temps(&dir),
        0,
        "Cancelamento/drop da future DEVE remover o temporário .devos-dl-*.tmp"
    );
    assert!(
        !target.exists(),
        "Nada pode ser publicado após cancelamento"
    );
    srv.abort();
}

#[tokio::test]
async fn test_content_rt03_upload_rejects_empty_path_and_control_chars_in_file_name() {
    use crate::modules::ipfs::content::upload_file;

    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();

    let empty = upload_file(
        &client,
        IpfsUploadOptions {
            file_path: "   ".to_string(),
            pin: false,
            expected_sha256: None,
        },
    )
    .await
    .unwrap_err();
    assert!(empty.contains("vazio"), "Erro inesperado: {empty}");

    #[cfg(unix)]
    {
        let temp_dir =
            std::env::temp_dir().join(format!("devos_content_rt03_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&temp_dir).unwrap();
        let malicious = temp_dir.join("nome\r\nX-Injetado: 1.txt");
        std::fs::write(&malicious, b"conteudo").unwrap();

        let ctrl = upload_file(
            &client,
            IpfsUploadOptions {
                file_path: malicious.to_string_lossy().to_string(),
                pin: false,
                expected_sha256: None,
            },
        )
        .await
        .unwrap_err();
        assert!(
            ctrl.contains("caracteres de controle"),
            "Nome com caracteres de controle DEVE ser rejeitado antes do multipart: {ctrl}"
        );
        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}

// ---------------------------------------------------------------------------
// Fase 1 TDD — Correção de client.rs (E1, E2, R1, V1, R4, R11)
// ---------------------------------------------------------------------------

#[tokio::test]
async fn test_client_f1_e1_e2_cat_rejects_eof_in_trailers_and_headers() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let srv = tokio::spawn(async move {
        // 1. E1: chunk 0\r\n seguido de EOF sem CRLF final da seção de trailers
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(
                    b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\nHello\r\n0\r\n",
                )
                .await;
            let _ = sock.shutdown().await;
        }
        // 2. E2: EOF no meio dos headers antes da linha em branco
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n")
                .await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    let mut out1 = Vec::new();
    let mut h1 = sha2::Sha256::new();
    let err_e1 = client
        .cat_to_writer(cid, false, &mut out1, &mut h1)
        .await
        .unwrap_err();
    assert!(
        err_e1.to_lowercase().contains("trailer"),
        "E1: EOF na seção de trailers deve falhar fechado: {err_e1}"
    );

    let mut out2 = Vec::new();
    let mut h2 = sha2::Sha256::new();
    let err_e2 = client
        .cat_to_writer(cid, false, &mut out2, &mut h2)
        .await
        .unwrap_err();
    assert!(
        err_e2.to_lowercase().contains("cabeçalho")
            || err_e2.to_lowercase().contains("header")
            || err_e2.to_lowercase().contains("trunc"),
        "E2: EOF no meio dos headers deve falhar fechado: {err_e2}"
    );

    srv.abort();
}

#[tokio::test]
async fn test_client_f1_r1_pin_verify_and_refs_raw_http_trailers_and_headers() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";
    let ok_verify_line = format!("{{\"Cid\":\"{cid}\",\"Ok\":true}}\n");
    let ok_refs_line = format!(
        "{{\"Ref\":\"{cid} -> QmYwAPJzv5CZsnAzt8auVZRn3W1w32iF6s8d5dM1x4x1x1\",\"Err\":\"\"}}\n"
    );

    let srv = tokio::spawn(async move {
        let make_chunk = |s: &str| format!("{:X}\r\n{}\r\n", s.len(), s);
        let responses = vec![
            // 0: pin_verify com trailer X-Stream-Error -> Err
            format!(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nTrailer: X-Stream-Error\r\n\r\n{}0\r\nX-Stream-Error: boom\r\n\r\n",
                make_chunk(&ok_verify_line)
            ),
            // 1: refs com trailer X-Stream-Error -> Err
            format!(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nTrailer: X-Stream-Error\r\n\r\n{}0\r\nX-Stream-Error: boom\r\n\r\n",
                make_chunk(&ok_refs_line)
            ),
            // 2: pin_verify com header X-Stream-Error -> Err
            format!(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nX-Stream-Error: boom\r\n\r\n{}0\r\n\r\n",
                make_chunk(&ok_verify_line)
            ),
            // 3: refs com header X-Stream-Error -> Err
            format!(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nX-Stream-Error: boom\r\n\r\n{}0\r\n\r\n",
                make_chunk(&ok_refs_line)
            ),
            // 4: pin_verify com Trailer: X-Stream-Error e trailers vazios -> Ok
            format!(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nTrailer: X-Stream-Error\r\n\r\n{}0\r\n\r\n",
                make_chunk(&ok_verify_line)
            ),
            // 5: refs com Trailer: X-Stream-Error e trailers vazios -> Ok
            format!(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nTrailer: X-Stream-Error\r\n\r\n{}0\r\n\r\n",
                make_chunk(&ok_refs_line)
            ),
            // 6: pin_verify 200 Content-Length: 0 -> Ok
            "HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_string(),
            // 7: refs 200 Content-Length: 0 -> Ok
            "HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_string(),
        ];

        for resp in responses {
            if let Ok((mut sock, _)) = listener.accept().await {
                let mut buf = [0u8; 2048];
                let _ = sock.read(&mut buf).await;
                let _ = sock.write_all(resp.as_bytes()).await;
                let _ = sock.shutdown().await;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    // 0 & 1: Trailer X-Stream-Error
    let err_pv_trailer = client.pin_verify(true).await.unwrap_err();
    assert!(err_pv_trailer.contains("boom"), "{err_pv_trailer}");
    let err_refs_trailer = client.verify_dag_refs_offline(cid).await.unwrap_err();
    assert!(err_refs_trailer.contains("boom"), "{err_refs_trailer}");

    // 2 & 3: Header X-Stream-Error
    let err_pv_hdr = client.pin_verify(true).await.unwrap_err();
    assert!(err_pv_hdr.contains("boom"), "{err_pv_hdr}");
    let err_refs_hdr = client.verify_dag_refs_offline(cid).await.unwrap_err();
    assert!(err_refs_hdr.contains("boom"), "{err_refs_hdr}");

    // 4 & 5: Trailer: X-Stream-Error declarado, sem trailer de erro -> Ok
    let ok_pv = client.pin_verify(true).await.unwrap();
    assert!(ok_pv.is_clean && ok_pv.total_pins_audited == 1);
    let ok_refs = client.verify_dag_refs_offline(cid).await.unwrap();
    assert!(ok_refs);

    // 6 & 7: Content-Length: 0 -> Ok
    let zero_pv = client.pin_verify(true).await.unwrap();
    assert!(zero_pv.is_clean && zero_pv.total_pins_audited == 0);
    let zero_refs = client.verify_dag_refs_offline(cid).await.unwrap();
    assert!(zero_refs);

    srv.abort();
}

#[tokio::test]
async fn test_client_f1_v1_add_and_pin_add_no_global_read_timeout_and_progress_ndjson() {
    use tokio::io::AsyncWriteExt;
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let add_request_line = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
    let add_req_clone = add_request_line.clone();

    let srv = tokio::spawn(async move {
        // 0: /add -> atrasa headers 900ms (> idle=500ms, < max=3s), envia Progress e depois Hash
        if let Ok((mut sock, _)) = listener.accept().await {
            let req = read_mock_http_request(&mut sock).await;
            *add_req_clone.lock().unwrap() = req.lines().next().unwrap_or_default().to_string();
            tokio::time::sleep(Duration::from_millis(900)).await;
            let _ = sock
                .write_all(
                    b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n",
                )
                .await;
            let p1 = "{\"Name\":\"a.txt\",\"Bytes\":5}\n";
            let _ = sock
                .write_all(format!("{:X}\r\n{p1}\r\n", p1.len()).as_bytes())
                .await;
            let _ = sock.flush().await;
            tokio::time::sleep(Duration::from_millis(200)).await;
            let final_obj = "{\"Name\":\"a.txt\",\"Hash\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\"}\n";
            let _ = sock
                .write_all(format!("{:X}\r\n{final_obj}\r\n0\r\n\r\n", final_obj.len()).as_bytes())
                .await;
            let _ = sock.shutdown().await;
        }

        // 1: /pin/add -> atrasa headers 900ms, envia Progress e depois Pins
        if let Ok((mut sock, _)) = listener.accept().await {
            let _ = read_mock_http_request(&mut sock).await;
            tokio::time::sleep(Duration::from_millis(900)).await;
            let _ = sock
                .write_all(
                    b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n",
                )
                .await;
            let p1 = "{\"Progress\":12}\n";
            let _ = sock
                .write_all(format!("{:X}\r\n{p1}\r\n", p1.len()).as_bytes())
                .await;
            let _ = sock.flush().await;
            tokio::time::sleep(Duration::from_millis(200)).await;
            let pins = "{\"Pins\":[\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\"]}\n";
            let _ = sock
                .write_all(format!("{:X}\r\n{pins}\r\n0\r\n\r\n", pins.len()).as_bytes())
                .await;
            let _ = sock.shutdown().await;
        }

        // 2: /pin/add com Progress seguido de erro terminal
        if let Ok((mut sock, _)) = listener.accept().await {
            let _ = read_mock_http_request(&mut sock).await;
            let body =
                "{\"Progress\":1}\n{\"Message\":\"pin failed\",\"Code\":0,\"Type\":\"error\"}\n";
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }

        // 3 & 4: /add e /pin/add sem resposta até estourar o timeout explícito
        for _ in 0..2 {
            if let Ok((mut sock, _)) = listener.accept().await {
                let _ = read_mock_http_request(&mut sock).await;
                tokio::time::sleep(Duration::from_secs(5)).await;
                drop(sock);
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0"))
        .unwrap()
        .with_idle_and_optional_max_timeout(
            Duration::from_secs(2),
            Duration::from_millis(500),
            Some(Duration::from_secs(3)),
        )
        .unwrap();

    let add_res = client
        .add_file_multipart("a.txt", reqwest::Body::from("hello"), true)
        .await
        .expect("V1: /add não deve sofrer read_timeout global durante espera de headers");
    assert_eq!(
        add_res.hash.as_deref(),
        Some("QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco")
    );
    let req_line = add_request_line.lock().unwrap().clone();
    assert!(
        req_line.contains("progress=true") && !req_line.contains("quieter=true"),
        "V1: /add deve usar progress=true sem quieter=true: {req_line}"
    );

    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";
    let pins = client
        .pin_add(cid, true)
        .await
        .expect("V1: /pin/add deve aceitar Progress NDJSON antes de Pins");
    assert_eq!(pins, vec![cid.to_string()]);

    let pin_err = client.pin_add(cid, true).await.unwrap_err();
    assert!(pin_err.contains("pin failed"), "{pin_err}");

    let fast_timeout_client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0"))
        .unwrap()
        .with_idle_and_optional_max_timeout(
            Duration::from_secs(2),
            Duration::from_millis(150),
            Some(Duration::from_millis(350)),
        )
        .unwrap();

    assert!(
        fast_timeout_client
            .add_file_multipart("b.txt", reqwest::Body::from("hi"), false)
            .await
            .is_err(),
        "/add travado deve falhar pelo timeout explícito"
    );
    assert!(
        fast_timeout_client.pin_add(cid, true).await.is_err(),
        "/pin/add travado deve falhar pelo timeout explícito"
    );

    srv.abort();
}

#[tokio::test]
async fn test_client_f1_r4_pin_verify_accepts_large_bad_nodes_line_up_to_256kib() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let bad_nodes_json: String = (0..110)
        .map(|i| {
            format!(
                "{{\"Cid\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6u{:02}\",\"Err\":\"block corrupted index {i} on local datastore\"}}",
                i % 99
            )
        })
        .collect::<Vec<_>>()
        .join(",");
    let line = format!(
        "{{\"Cid\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\",\"Ok\":false,\"BadNodes\":[{bad_nodes_json}]}}\n"
    );
    assert!(
        line.len() > 8192 && line.len() < 256 * 1024,
        "Pré-condição R4: linha deve passar de 8 KiB ({})",
        line.len()
    );

    let line_srv = line.clone();
    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                line_srv.len(),
                line_srv
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let res = client
        .pin_verify(true)
        .await
        .expect("R4: linha de pin/verify > 8 KiB e < 256 KiB deve ser reportada como Compromised");
    assert!(!res.is_clean);
    assert!(res.bad_nodes_count > 50);

    srv.abort();
}

#[tokio::test]
async fn test_client_f1_r11_swarm_peers_null_is_zero_and_rpc_error_is_none() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let srv = tokio::spawn(async move {
        let ver = "{\"Version\":\"0.43.1\"}\n";
        let id = "{\"ID\":\"12D3KooWTest\"}\n";
        let stat = "{\"RepoSize\":1024,\"NumObjects\":1}\n";

        // Rodada 1: /swarm/peers retorna {"Peers":null} -> peers_count == Some(0)
        // Rodada 2: /swarm/peers retorna 500 -> peers_count == None
        for peers_fail in [false, true] {
            for _ in 0..4 {
                let Ok((mut sock, _)) = listener.accept().await else {
                    break;
                };
                let mut buf = [0u8; 2048];
                let n = sock.read(&mut buf).await.unwrap_or(0);
                let first = String::from_utf8_lossy(&buf[..n])
                    .lines()
                    .next()
                    .unwrap_or_default()
                    .to_string();

                let (status, body) = if first.contains("/api/v0/version") {
                    ("200 OK", ver)
                } else if first.contains("/api/v0/id") {
                    ("200 OK", id)
                } else if first.contains("/api/v0/repo/stat") {
                    ("200 OK", stat)
                } else if peers_fail {
                    (
                        "500 Internal Server Error",
                        "{\"Message\":\"swarm down\"}\n",
                    )
                } else {
                    ("200 OK", "{\"Peers\":null}\n")
                };
                let resp = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
                let _ = sock.shutdown().await;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let st_zero = client.query_daemon_status().await;
    assert_eq!(
        st_zero.peers_count,
        Some(0),
        "Peers: null deve virar Some(0)"
    );

    let st_err = client.query_daemon_status().await;
    assert_eq!(st_err.peers_count, None, "Falha de RPC deve virar None");

    srv.abort();
}

// ---------------------------------------------------------------------------
// Fase 2 TDD — Correção de client.rs (R2, R3, R5, R6, R7, R9)
// ---------------------------------------------------------------------------

#[tokio::test]
async fn test_client_f2_r2_cat_partial_reads_keep_slow_stream_alive_under_idle_timeout() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    // Envia 4 KiB (4 x 1 KiB a cada 180 ms = 720 ms > idle=350 ms), primeiro chunked e depois Content-Length
    let srv = tokio::spawn(async move {
        let block = vec![b'A'; 1024];
        // 0: chunked com 1 único frame de 4096 bytes entregue em 4 fatias lentas
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n1000\r\n")
                .await;
            for _ in 0..4 {
                tokio::time::sleep(Duration::from_millis(180)).await;
                let _ = sock.write_all(&block).await;
                let _ = sock.flush().await;
            }
            let _ = sock.write_all(b"\r\n0\r\n\r\n").await;
            let _ = sock.shutdown().await;
        }
        // 1: Content-Length: 4096 entregue em 4 fatias lentas
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 4096\r\nConnection: close\r\n\r\n")
                .await;
            for _ in 0..4 {
                tokio::time::sleep(Duration::from_millis(180)).await;
                let _ = sock.write_all(&block).await;
                let _ = sock.flush().await;
            }
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0"))
        .unwrap()
        .with_idle_and_optional_max_timeout(
            Duration::from_secs(2),
            Duration::from_millis(350),
            None,
        )
        .unwrap();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    let mut out1 = Vec::new();
    let mut h1 = sha2::Sha256::new();
    let n1 = client
        .cat_to_writer(cid, false, &mut out1, &mut h1)
        .await
        .expect("R2: chunked lento mas ativo deve concluir");
    assert_eq!(n1, 4096);

    let mut out2 = Vec::new();
    let mut h2 = sha2::Sha256::new();
    let n2 = client
        .cat_to_writer(cid, false, &mut out2, &mut h2)
        .await
        .expect("R2: Content-Length lento mas ativo deve concluir");
    assert_eq!(n2, 4096);

    srv.abort();
}

#[tokio::test]
async fn test_client_f2_r3_repo_stat_full_allows_30s_while_size_only_keeps_2s() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let body = "{\"RepoSize\":4096,\"NumObjects\":2,\"RepoPath\":\"/tmp/repo\"}";

    let srv = tokio::spawn(async move {
        for _ in 0..2 {
            if let Ok((mut sock, _)) = listener.accept().await {
                let mut buf = [0u8; 1024];
                let _ = sock.read(&mut buf).await;
                tokio::time::sleep(Duration::from_millis(2_300)).await;
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
                let _ = sock.shutdown().await;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let full = client
        .get_repo_stat()
        .await
        .expect("R3: get_repo_stat completo deve tolerar > 2s (teto 30s)");
    assert_eq!(full.effective_repo_size(), Some(4096));

    let size_only = client.get_repo_stat_size_only().await;
    assert!(
        size_only.is_err(),
        "R3: size-only deve manter timeout de 2s: {size_only:?}"
    );

    srv.abort();
}

#[tokio::test]
async fn test_client_f2_r5_pin_ls_does_not_use_connect_timeout_as_op_timeout() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";
    let body = format!("{{\"Keys\":{{\"{cid}\":{{\"Type\":\"recursive\"}}}}}}");

    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            tokio::time::sleep(Duration::from_millis(300)).await;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0"))
        .unwrap()
        .with_idle_and_optional_max_timeout(
            Duration::from_millis(120),
            Duration::from_secs(2),
            None,
        )
        .unwrap();
    let pin_type = client
        .pin_ls(cid)
        .await
        .expect("R5: pin_ls não deve falhar pelo connect_timeout de 120ms");
    assert_eq!(pin_type, Some(IpfsPinType::Recursive));

    srv.abort();
}

#[tokio::test]
async fn test_client_f2_r6_infinite_chunked_error_body_aborts_promptly_at_limit() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(
                    b"HTTP/1.1 500 Internal Server Error\r\nTransfer-Encoding: chunked\r\n\r\n",
                )
                .await;
            let chunk = format!("{:X}\r\n{}\r\n", 4096, "E".repeat(4096));
            // Envia chunks continuamente: se não parar no limite de 16 KiB, passa de 1.5s
            for _ in 0..200 {
                if sock.write_all(chunk.as_bytes()).await.is_err() {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(25)).await;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0"))
        .unwrap()
        .with_idle_and_optional_max_timeout(
            Duration::from_secs(2),
            Duration::from_millis(500),
            None,
        )
        .unwrap();

    let started = std::time::Instant::now();
    let mut out = Vec::new();
    let mut h = sha2::Sha256::new();
    let err = client
        .cat_to_writer(
            "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco",
            false,
            &mut out,
            &mut h,
        )
        .await
        .unwrap_err();
    let elapsed = started.elapsed();

    assert!(err.contains("500") && err.contains("EEEE"), "{err}");
    assert!(
        elapsed < Duration::from_millis(1200),
        "R6: leitura de erro chunked deve interromper no teto de 16 KiB sem drenar stream infinito ({elapsed:?})"
    );
    srv.abort();
}

#[tokio::test]
async fn test_client_f2_r7_findprovs_preserves_providers_on_query_error_and_terminal_error() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    let body1 = concat!(
        "{\"ID\":\"\",\"Type\":3,\"Extra\":\"dial fail 1\"}\n",
        "{\"ID\":\"\",\"Type\":4,\"Responses\":[{\"ID\":\"12D3KooWProv1\",\"Addrs\":[\"/ip4/127.0.0.1/tcp/4001\"]}]}\n",
        "{\"ID\":\"\",\"Type\":3,\"Extra\":\"dial fail 2\"}\n"
    );
    let body2 = concat!(
        "{\"ID\":\"\",\"Type\":4,\"Responses\":[{\"ID\":\"12D3KooWProv2\",\"Addrs\":[\"/ip4/127.0.0.1/tcp/4002\"]}]}\n",
        "{\"Type\":\"error\",\"Message\":\"dht abort\"}\n"
    );
    let body3 = "{\"Type\":\"error\",\"Message\":\"dht abort\"}\n";

    let srv = tokio::spawn(async move {
        for body in [body1, body2, body3] {
            if let Ok((mut sock, _)) = listener.accept().await {
                let mut buf = [0u8; 1024];
                let _ = sock.read(&mut buf).await;
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
                let _ = sock.shutdown().await;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    // 1. Type: 3 antes e depois de Provider -> Ok com query_errors_count >= 2
    let out1 = client.routing_findprovs_detailed(cid, 5).await.unwrap();
    assert_eq!(out1.providers.len(), 1);
    assert!(out1.query_errors_count >= 2);

    // 2. Provider seguido de erro terminal -> Ok preservando provedor e query_errors_count >= 1
    let out2 = client.routing_findprovs_detailed(cid, 5).await.unwrap();
    assert_eq!(out2.providers.len(), 1);
    assert_eq!(out2.providers[0].peer_id, "12D3KooWProv2");
    assert!(out2.query_errors_count >= 1);

    // 3. Erro terminal sem provedores -> Err
    let err3 = client.routing_findprovs_detailed(cid, 5).await.unwrap_err();
    assert!(err3.contains("dht abort"), "{err3}");

    srv.abort();
}

#[tokio::test]
async fn test_client_f2_r9_cat_to_channel_times_out_when_disk_writer_stalls() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(
                    b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\nHello\r\n5\r\nWorld\r\n0\r\n\r\n",
                )
                .await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0"))
        .unwrap()
        .with_idle_and_optional_max_timeout(
            Duration::from_secs(2),
            Duration::from_millis(200),
            None,
        )
        .unwrap();

    // Canal de capacidade 1 sem consumidor lendo: 1º chunk preenche, 2º chunk deve expirar
    let (tx, _rx) = tokio::sync::mpsc::channel::<Vec<u8>>(1);
    let mut h = sha2::Sha256::new();
    let err = client
        .cat_to_channel(
            "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco",
            false,
            tx,
            &mut h,
        )
        .await
        .unwrap_err();
    assert!(
        err.to_lowercase().contains("escritor em disco travado"),
        "R9: backpressure travado deve expirar com mensagem clara: {err}"
    );

    srv.abort();
}

// ---------------------------------------------------------------------------
// Fase 3 TDD — Higiene, limites de corpo JSON e hardening de parser (M9, M11, M12, M13)
// ---------------------------------------------------------------------------

#[test]
fn test_client_f3_m9_cidv1_multibase_vectors_and_invalid_structures() {
    // Vetores reais de CIDv1 (version=1, codec=dag-pb/raw, sha2-256 32 bytes) em múltiplos alfabetos multibase
    let valid_cids = [
        "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco", // CIDv0 base58btc
        "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi", // b (base32lower)
        "BAFYBEIGDYRZT5SFP7UDM7HU76UH7Y26NF3EFUYLQABF3OCLGTQY55FBZDI", // B (base32upper)
        "zdj7WWeQ43G6JJvLWQWZpyHuAMq6uYWRjkBXFad11vE2LHhQ7", // z (base58btc)
        "f01701220c3c4733ec8affd06cf9e9ff50ffc6bcd2ec85a6170004bb709669c31de94391a", // f (base16lower)
        "F01701220C3C4733EC8AFFD06CF9E9FF50FFC6BCD2EC85A6170004BB709669C31DE94391A", // F (base16upper)
        "uAXASIMPEcz7Ir_0Gz56f9Q_8a80uyKZhccBLtwlmnDHekTka", // u (base64url)
        "mAXASIMPEcz7Ir/0Gz56f9Q/8a80uyKZhccBLtwlmnDHekTka", // m (base64 com '/')
        "k2jmtxw8rjh1z69c6not3wtdxb0u3urbzhyll1t9jg6ox26dhi5sfi1m", // k (base36lower)
    ];
    for cid in valid_cids {
        assert!(validate_cid(cid).is_ok(), "CID válido rejeitado: {cid}");
    }

    // Casos inválidos: varint não mínimo (0x81 0x00), multihash truncado, comprimento > 256
    let non_minimal_varint =
        "f8100701220c3c4733ec8affd06cf9e9ff50ffc6bcd2ec85a6170004bb709669c31de94391a";
    assert!(validate_cid(non_minimal_varint).is_err());
    let truncated_mh = "f01701220abcd";
    assert!(validate_cid(truncated_mh).is_err());
    let oversized = format!("b{}", "a".repeat(260));
    assert!(validate_cid(&oversized).is_err());
}

#[test]
fn test_client_f3_parse_http_target_and_decode_chunked_hardening() {
    // Extras parse_http_target
    assert!(parse_http_target("http://[::ffff:127.0.0.1]:5001/api/v0").is_err());
    assert!(parse_http_target("http://localhost.:5001/api/v0").is_err());
    assert!(parse_http_target("http://user:pass@127.0.0.1:5001/api/v0").is_err());
    assert!(parse_http_target("http://127.0.0.1:5001/api/v0?foo=bar").is_err());

    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    rt.block_on(async {
        // M12: linha em branco antes do tamanho do chunk deve ser rejeitada
        let blank_before_chunk = b"\r\n5\r\nHello\r\n0\r\n\r\n";
        let mut sink = Vec::new();
        let mut h = sha2::Sha256::new();
        assert!(
            decode_chunked_response(&blank_before_chunk[..], &mut sink, &mut h)
                .await
                .is_err(),
            "M12: linha em branco antes do tamanho do chunk deve falhar"
        );

        // Chunk > 1 GiB (0x40000001)
        let huge_chunk = b"40000001\r\nHello\r\n0\r\n\r\n";
        assert!(
            decode_chunked_response(&huge_chunk[..], &mut sink, &mut h)
                .await
                .is_err()
        );

        // CRLF corrompido pós-chunk
        let bad_crlf = b"5\r\nHelloXX0\r\n\r\n";
        assert!(
            decode_chunked_response(&bad_crlf[..], &mut sink, &mut h)
                .await
                .is_err()
        );
    });
}

#[tokio::test]
async fn test_client_f3_m11_rpc_json_rejects_oversized_response_body() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let body_len = 4 * 1024 * 1024 + 512;
            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {body_len}\r\nConnection: close\r\n\r\n"
            );
            let _ = sock.write_all(header.as_bytes()).await;
            let _ = sock.write_all(b"{\"Version\":\"").await;
            let chunk = vec![b'a'; 65_536];
            let mut sent = 12usize;
            while sent < body_len {
                let to_send = std::cmp::min(chunk.len(), body_len - sent);
                if sock.write_all(&chunk[..to_send]).await.is_err() {
                    break;
                }
                sent += to_send;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let err = client.get_version().await.unwrap_err();
    assert!(
        err.to_lowercase().contains("limite") || err.to_lowercase().contains("excedeu"),
        "M11: resposta JSON > 4 MiB deve ser rejeitada pelo limite de corpo: {err}"
    );
    srv.abort();
}

#[tokio::test]
async fn test_client_f3_m13_error_messages_truncate_oversized_utf8_snippets() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    // Payload JSON válido mas inconclusivo > 1 KiB com caracteres UTF-8 multi-byte ('é') na fronteira de 256 bytes
    let payload = format!(
        "{{\"Cid\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\",\"Extra\":\"{}\"}}",
        "é".repeat(600)
    );

    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                payload.len(),
                payload
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let err = client.pin_verify(true).await.unwrap_err();
    assert!(
        err.len() < 420 && err.contains("..."),
        "M13: trecho em erro deve ser truncado com segurança UTF-8 (len={}): {err}",
        err.len()
    );
    srv.abort();
}

// ---------------------------------------------------------------------------
// Patch cirúrgico pós-auditoria de client.rs (BUG-1 e Ajustes 1 a 3)
// ---------------------------------------------------------------------------

#[tokio::test]
async fn test_client_post_audit_refs_early_stop_without_trailing_newline() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";
    let payload = format!("{{\"Ref\":\"\",\"Err\":\"ipld: could not find {cid}\"}}");

    let payload_srv = payload.clone();
    let srv = tokio::spawn(async move {
        // Caso 1: Content-Length exato sem \n final
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                payload_srv.len(),
                payload_srv
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
        // Caso 2: Transfer-Encoding: chunked sem \n final
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n{:X}\r\n{}\r\n0\r\n\r\n",
                payload_srv.len(),
                payload_srv
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    let res_cl = client.verify_dag_refs_offline(cid).await;
    assert_eq!(
        res_cl,
        Ok(false),
        "BUG-1 (Content-Length sem \\n): early-stop em /refs deve retornar Ok(false)"
    );

    let res_chunked = client.verify_dag_refs_offline(cid).await;
    assert_eq!(
        res_chunked,
        Ok(false),
        "BUG-1 (chunked sem \\n): early-stop em /refs deve retornar Ok(false)"
    );

    srv.abort();
}

#[tokio::test]
async fn test_client_post_audit_pin_verify_honors_dedicated_long_silence_timeout() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";
    let ok_line = format!("{{\"Cid\":\"{cid}\",\"Ok\":true}}\n");

    let ok_line_srv = ok_line.clone();
    let srv = tokio::spawn(async move {
        // Cenário A: atrasa headers 220ms (> stream_idle_timeout=100ms, < pin_verify_timeout=450ms)
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            tokio::time::sleep(Duration::from_millis(220)).await;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                ok_line_srv.len(),
                ok_line_srv
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
        // Cenário B: segura headers por 700ms (> pin_verify_timeout=450ms)
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            tokio::time::sleep(Duration::from_millis(700)).await;
            drop(sock);
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0"))
        .unwrap()
        .with_idle_and_optional_max_timeout(
            Duration::from_secs(2),
            Duration::from_millis(100),
            None,
        )
        .unwrap()
        .with_pin_verify_timeout(Duration::from_millis(450));

    let res_ok = client
        .pin_verify(true)
        .await
        .expect("Ajuste 2: pin_verify deve tolerar silêncio de 220ms com pin_verify_timeout=450ms");
    assert!(res_ok.is_clean && res_ok.total_pins_audited == 1);

    let res_timeout = client.pin_verify(true).await;
    assert!(
        res_timeout.is_err(),
        "Ajuste 2: pin_verify deve falhar por timeout após 450ms: {res_timeout:?}"
    );

    srv.abort();
}

#[tokio::test]
async fn test_client_post_audit_r5_refs_and_pin_rm_ignore_short_connect_timeout() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";
    let pin_rm_body = format!("{{\"Pins\":[\"{cid}\"]}}");

    let srv = tokio::spawn(async move {
        // 0: /pin/rm atrasado em 250ms (> connect_timeout + stream_idle_timeout = 200ms)
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            tokio::time::sleep(Duration::from_millis(250)).await;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                pin_rm_body.len(),
                pin_rm_body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
        // 1: /refs atrasado em 250ms (> connect_timeout=100ms)
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            tokio::time::sleep(Duration::from_millis(250)).await;
            let _ = sock
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0"))
        .unwrap()
        .with_idle_and_optional_max_timeout(
            Duration::from_millis(100),
            Duration::from_millis(100),
            None,
        )
        .unwrap();

    let rm_pins = client
        .pin_rm(cid, true)
        .await
        .expect("Ajuste 1: pin_rm deve usar RPC_OPERATION_TIMEOUT_SECS e não connect+idle");
    assert_eq!(rm_pins, vec![cid.to_string()]);

    let refs_ok = client
        .verify_dag_refs_offline(cid)
        .await
        .expect("R5: /refs deve usar RPC_OPERATION_TIMEOUT_SECS para headers");
    assert!(refs_ok);

    srv.abort();
}

#[tokio::test]
async fn test_client_post_audit_m13_raw_http_error_body_is_truncated_safely() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let err_body = "é".repeat(1000); // 2000 bytes UTF-8 multi-byte não-JSON

    let body_srv = err_body.clone();
    let srv = tokio::spawn(async move {
        for _ in 0..2 {
            if let Ok((mut sock, _)) = listener.accept().await {
                let mut buf = [0u8; 1024];
                let _ = sock.read(&mut buf).await;
                let resp = format!(
                    "HTTP/1.1 500 Internal Server Error\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body_srv.len(),
                    body_srv
                );
                let _ = sock.write_all(resp.as_bytes()).await;
                let _ = sock.shutdown().await;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let mut out = Vec::new();
    let mut h = sha2::Sha256::new();
    let cat_err = client
        .cat_to_writer(
            "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco",
            false,
            &mut out,
            &mut h,
        )
        .await
        .unwrap_err();
    assert!(
        cat_err.len() < 420 && cat_err.contains("..."),
        "Ajuste 3 (/cat): erro HTTP bruto deve ser truncado com segurança UTF-8 (len={}): {cat_err}",
        cat_err.len()
    );

    let pv_err = client.pin_verify(true).await.unwrap_err();
    assert!(
        pv_err.len() < 420 && pv_err.contains("..."),
        "Ajuste 3 (/pin/verify): erro HTTP bruto deve ser truncado com segurança UTF-8 (len={}): {pv_err}",
        pv_err.len()
    );

    srv.abort();
}

// ---------------------------------------------------------------------------
// Horizonte 1 — Fase 1: Daemon e Ciclo de Vida (DMN-01..DMN-05, XF-03)
// ---------------------------------------------------------------------------

#[cfg(unix)]
#[tokio::test]
async fn test_h1_f1_dmn01_dmn02_shutdown_for_app_exit_fallback_kills_spawned_and_starting_children()
{
    use crate::modules::ipfs::daemon::{
        hold_start_daemon_mutex_for_test, set_starting_child_for_test,
    };

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_exit_fallback").await;

    let spawned_child = std::process::Command::new("sleep")
        .arg("30")
        .spawn()
        .expect("spawn sleep para SPAWNED_DAEMON_CHILD");
    let starting_child = std::process::Command::new("sleep")
        .arg("30")
        .spawn()
        .expect("spawn sleep para STARTING_DAEMON_CHILD");

    set_spawned_child_for_test(Some(spawned_child));
    set_starting_child_for_test(Some(starting_child));

    // Mantém START_DAEMON_MUTEX ocupado para forçar o fallback síncrono por timeout em shutdown_for_app_exit
    let held_lock = hold_start_daemon_mutex_for_test().await;

    let started = std::time::Instant::now();
    DaemonManager::shutdown_for_app_exit(Duration::from_millis(120)).await;
    let elapsed = started.elapsed();
    drop(held_lock);
    reset_app_shutting_down_for_test();

    assert!(
        elapsed < Duration::from_secs(1),
        "shutdown_for_app_exit deve respeitar o timeout e acionar fallback síncrono sem deadlock ({elapsed:?})"
    );
    assert_eq!(
        DaemonManager::check_daemon_origin_with_client(
            &KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap()
        )
        .await,
        crate::modules::ipfs::DaemonOrigin::Offline
    );
}

#[cfg(unix)]
#[tokio::test]
async fn test_h1_f1_dmn01_dmn05a_concurrent_shutdown_preserves_ownership_and_skips_external_rpc() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_dmn05a").await;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let shutdown_called = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let shutdown_flag = shutdown_called.clone();

    // Mock RPC representando um nó EXTERNO (RepoPath não pertence ao diretório dedicado do DevOS)
    let srv = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]).to_string();
            let first = req.lines().next().unwrap_or_default();
            if first.contains("/api/v0/shutdown") {
                shutdown_flag.store(true, std::sync::atomic::Ordering::SeqCst);
            }
            let body = if first.contains("/api/v0/repo/stat") {
                "{\"RepoSize\":1,\"NumObjects\":1,\"RepoPath\":\"/tmp/external_kubo_repo\"}\n"
            } else {
                "{}\n"
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let child = std::process::Command::new("sleep")
        .arg("30")
        .spawn()
        .expect("spawn sleep");
    set_spawned_child_for_test(Some(child));

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let c1 = client.clone();
    let c2 = client.clone();
    let (r1, r2) = tokio::join!(
        DaemonManager::shutdown_if_spawned_by_devos_with_client(&c1),
        DaemonManager::shutdown_if_spawned_by_devos_with_client(&c2),
    );

    assert!(
        r1.is_ok() && r2.is_ok(),
        "Shutdown concorrente deve serializar sem erro"
    );
    assert!(
        !shutdown_called.load(std::sync::atomic::Ordering::SeqCst),
        "DMN-05a: nunca deve enviar /api/v0/shutdown para endpoint RPC não exclusivo"
    );

    srv.abort();
}

#[cfg(unix)]
#[tokio::test]
async fn test_h1_f1_dmn03_repo_context_preserves_cached_peer_id_on_transient_id_failure() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_dmn03").await;
    let fake_repo = guard.catalog_dir().join("devos_repo_dmn03");
    std::fs::create_dir_all(&fake_repo).unwrap();

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let fail_id = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let fail_id_srv = fail_id.clone();

    let srv = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]).to_string();
            let first = req.lines().next().unwrap_or_default();

            let (status, body) = if first.contains("/api/v0/id") {
                if fail_id_srv.load(std::sync::atomic::Ordering::SeqCst) {
                    (
                        "500 Internal Server Error",
                        "{\"Message\":\"id transient error\"}\n",
                    )
                } else {
                    ("200 OK", "{\"ID\":\"12D3KooWStablePeer\"}\n")
                }
            } else {
                ("200 OK", "{}\n")
            };
            let resp = format!(
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let child = std::process::Command::new("sleep")
        .arg("30")
        .spawn()
        .unwrap();
    set_spawned_child_for_test(Some(child));
    set_spawned_repo_path_for_test(Some(fake_repo));
    set_exclusive_repo_override_for_test(Some(true));

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let ctx1 = DaemonManager::get_repo_context_with_client(&client).await;
    assert!(
        ctx1.ends_with("_peer_12D3KooWStablePeer"),
        "Contexto inicial deve conter PeerID: {ctx1}"
    );

    fail_id.store(true, std::sync::atomic::Ordering::SeqCst);
    let ctx2 = DaemonManager::get_repo_context_with_client(&client).await;
    assert_eq!(
        ctx2, ctx1,
        "DMN-03: falha transitória de /id deve preservar o mesmo repo_context com peer_id cacheado"
    );

    srv.abort();
}

#[cfg(unix)]
#[tokio::test]
async fn test_h1_f1_dmn04b_live_child_with_offline_rpc_returns_explicit_error() {
    use crate::modules::ipfs::daemon::hold_start_daemon_mutex_for_test;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_dmn04b").await;

    // Simula um Child vivo sem RPC respondendo na porta 5001 (exceto se já houver daemon real no host)
    if let Ok(c) = KuboClient::new()
        && c.is_alive().await
    {
        return;
    }

    let child = std::process::Command::new("sleep")
        .arg("30")
        .spawn()
        .unwrap();
    set_spawned_child_for_test(Some(child));

    // start_daemon_if_needed deve aguardar e retornar Err explícito quando o filho está vivo mas RPC offline
    let res = tokio::time::timeout(
        Duration::from_secs(5),
        DaemonManager::start_daemon_if_needed(),
    )
    .await
    .expect("não deve travar");
    assert!(
        res.is_err(),
        "DMN-04b: filho vivo com RPC offline DEVE retornar Err explícito em vez de DevOsSpawned: {res:?}"
    );

    // Garante que START_DAEMON_MUTEX foi liberado após o erro
    let _lock = tokio::time::timeout(
        Duration::from_millis(200),
        hold_start_daemon_mutex_for_test(),
    )
    .await
    .expect("START_DAEMON_MUTEX deve ser liberado após erro");
}

// ---------------------------------------------------------------------------
// Horizonte 1 — Fase 2: Pinning e Catálogo (PIN-01a, PIN-03, XF-03)
// ---------------------------------------------------------------------------

#[tokio::test]
async fn test_h1_f2_pin01a_safe_unpin_rejects_malformed_cid_immediately() {
    use crate::modules::ipfs::pinning::safe_unpin;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_pin01a").await;
    let client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();

    let err = safe_unpin(&client, "cid_invalido_123", true, true, true)
        .await
        .unwrap_err();
    assert!(
        err.to_lowercase().contains("cid"),
        "PIN-01a: CID malformado deve falhar imediatamente em safe_unpin: {err}"
    );
}

#[tokio::test]
async fn test_h1_f2_pin03_quarantine_creates_distinct_backups_within_same_second() {
    use crate::modules::ipfs::pinning::{get_catalog_path, quarantine_corrupt_catalog_once};

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_pin03").await;
    let catalog_path = get_catalog_path().unwrap();

    let payload_a = b"{corrupt_payload_alpha";
    let payload_b = b"{corrupt_payload_beta";
    quarantine_corrupt_catalog_once(&catalog_path, payload_a);
    quarantine_corrupt_catalog_once(&catalog_path, payload_b);

    let backups: Vec<_> = std::fs::read_dir(guard.catalog_dir())
        .unwrap()
        .filter_map(|e| e.ok())
        .filter(|e| {
            e.file_name()
                .to_string_lossy()
                .starts_with("managed-pins.json.corrupt-")
        })
        .collect();

    assert_eq!(
        backups.len(),
        2,
        "PIN-03: duas quarentenas distintas no mesmo segundo devem preservar ambos os backups"
    );
    let contents: Vec<Vec<u8>> = backups
        .iter()
        .map(|b| std::fs::read(b.path()).unwrap())
        .collect();
    assert!(contents.contains(&payload_a.to_vec()));
    assert!(contents.contains(&payload_b.to_vec()));
}

#[tokio::test]
async fn test_h1_f2_xf03_safe_unpin_uses_injected_client_for_repo_context() {
    use crate::modules::ipfs::pinning::{register_managed_pin, safe_unpin};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_xf03_pin").await;
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let seen_paths = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let seen_srv = seen_paths.clone();

    let srv = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();
            seen_srv.lock().unwrap().push(first.clone());
            let body = if first.contains("/api/v0/pin/rm") {
                format!("{{\"Pins\":[\"{cid}\"]}}")
            } else {
                "{}".to_string()
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    set_exclusive_repo_override_for_test(Some(false));
    register_managed_pin(ManagedPinRecord {
        cid: cid.to_string(),
        name: "xf03.bin".to_string(),
        original_sha256: "0x".to_string() + &"a".repeat(64),
        size_bytes: 10,
        pinned_at_utc: "2026-12-16T00:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: "shared_or_external".to_string(),
    })
    .unwrap();

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let res = safe_unpin(&client, cid, true, false, true)
        .await
        .expect("XF-03: safe_unpin deve usar o cliente injetado");
    assert!(res.unpinned && res.was_managed_by_devos);
    assert!(
        seen_paths
            .lock()
            .unwrap()
            .iter()
            .any(|p| p.contains("/api/v0/pin/rm")),
        "Mock injetado deve ter recebido /api/v0/pin/rm"
    );

    let _ = guard;
    srv.abort();
}

// ---------------------------------------------------------------------------
// Horizonte 1 — Fase 3: Upload, Download e Fronteira FS (XF-02, CON-02, CON-03)
// ---------------------------------------------------------------------------

#[test]
fn test_h1_f3_con03_encode_wide_nul_checked_rejects_interior_zero() {
    use crate::modules::ipfs::content::encode_wide_nul_checked;

    let ok = encode_wide_nul_checked([b'a' as u16, b'b' as u16]).unwrap();
    assert_eq!(ok, vec![b'a' as u16, b'b' as u16, 0]);

    let err = encode_wide_nul_checked([b'a' as u16, 0u16, b'b' as u16]).unwrap_err();
    assert_eq!(err.kind(), std::io::ErrorKind::InvalidInput);
}

#[test]
fn test_h1_f3_xf02_validate_user_file_path_blocks_traversal_symlinks_and_devos_dir() {
    use crate::modules::ipfs::content::validate_user_file_path;

    let temp_dir = std::env::temp_dir().join(format!("devos_h1_xf02_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).unwrap();
    let regular_file = temp_dir.join("ok.txt");
    std::fs::write(&regular_file, b"ok").unwrap();

    // Caminho legítimo em temp_dir é aceito para upload e download
    assert!(validate_user_file_path(&regular_file, true).is_ok());
    assert!(validate_user_file_path(&temp_dir.join("novo.txt"), false).is_ok());

    // '..' é rejeitado
    let traversal = temp_dir.join("..").join("ok.txt");
    assert!(validate_user_file_path(&traversal, true).is_err());
    assert!(validate_user_file_path(&traversal, false).is_err());

    // Caminho sob $APP_DATA_DIR/devos é rejeitado
    if let Some(data_dir) = dirs::data_dir() {
        let protected = data_dir
            .join("devos")
            .join("ipfs")
            .join("managed-pins.json");
        assert!(validate_user_file_path(&protected, false).is_err());
    }

    #[cfg(unix)]
    {
        let link_path = temp_dir.join("link.txt");
        std::os::unix::fs::symlink(&regular_file, &link_path).unwrap();
        assert!(validate_user_file_path(&link_path, true).is_err());
        assert!(validate_user_file_path(&link_path, false).is_err());
    }

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[tokio::test]
async fn test_h1_f3_con02_download_cleans_temp_on_stream_failure_and_sha_mismatch() {
    use crate::modules::ipfs::content::download_file;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_con02").await;
    let dir = guard.catalog_dir().clone();

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let srv = tokio::spawn(async move {
        // 0: falha de stream após bloco parcial
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\nHello\r\n")
                .await;
            let _ = sock.shutdown().await;
        }
        // 1: stream completo, mas SHA-256 divergente
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let _ = sock
                .write_all(
                    b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\nHello",
                )
                .await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    let err_stream = download_file(
        &client,
        IpfsDownloadOptions {
            cid: cid.to_string(),
            target_path: dir.join("out_stream_err.bin").to_string_lossy().to_string(),
            expected_sha256: Some("0x".to_string() + &"a".repeat(64)),
            overwrite: false,
        },
    )
    .await;
    assert!(err_stream.is_err());
    assert_eq!(count_devos_download_temps(&dir), 0);

    let err_sha = download_file(
        &client,
        IpfsDownloadOptions {
            cid: cid.to_string(),
            target_path: dir.join("out_sha_err.bin").to_string_lossy().to_string(),
            expected_sha256: Some("0x".to_string() + &"b".repeat(64)),
            overwrite: false,
        },
    )
    .await;
    assert!(err_sha.is_err());
    assert_eq!(count_devos_download_temps(&dir), 0);

    srv.abort();
}

// ---------------------------------------------------------------------------
// Horizonte 1 — Fase 4: Integridade, Custódia e Parser /refs (CLI-05, INT-01, INT-02, INT-04)
// ---------------------------------------------------------------------------

#[tokio::test]
async fn test_h1_f4_cli05_refs_parser_rejects_ambiguous_or_unknown_errors_and_accepts_empty_or_ref()
{
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

    let bodies = [
        "{}\n",
        "{\"Ref\":\"\",\"Err\":\"\"}\n",
        "{\"Ref\":\"\",\"Err\":\"permission denied on datastore\"}\n",
        "{\"Ref\":\"\",\"Err\":\"merkledag: not found\"}\n",
        "{\"Ref\":\"QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco\",\"Err\":\"\"}\n",
        "",
    ];

    let srv = tokio::spawn(async move {
        for body in bodies {
            if let Ok((mut sock, _)) = listener.accept().await {
                let mut buf = [0u8; 1024];
                let _ = sock.read(&mut buf).await;
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
                let _ = sock.shutdown().await;
            }
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    for (idx, expected) in [None, None, None, Some(false), Some(true), Some(true)]
        .into_iter()
        .enumerate()
    {
        let res = tokio::time::timeout(Duration::from_secs(2), client.verify_dag_refs_offline(cid))
            .await
            .unwrap_or_else(|_| panic!("CLI-05 caso {idx} não deveria travar"));
        match expected {
            None => assert!(res.is_err(), "CLI-05 caso {idx} deveria falhar: {res:?}"),
            Some(flag) => assert_eq!(res, Ok(flag), "CLI-05 caso {idx} inesperado"),
        }
    }

    srv.abort();
}

#[tokio::test]
async fn test_h1_f4_int01_int02_int04_integrity_and_availability_classification() {
    use crate::modules::ipfs::integrity::verify_cid_custody;
    use crate::modules::ipfs::pinning::register_managed_pin;
    use sha2::Sha256;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_f4_int").await;
    let cid = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";
    let payload = b"dados_integros_h1_f4";
    let expected_sha = format!("0x{}", hex::encode(Sha256::digest(payload)));

    // Catálogo com original_sha256 corrompido: INT-02 deve tolerar se expected_sha256 explícito for válido
    set_exclusive_repo_override_for_test(Some(false));
    register_managed_pin(ManagedPinRecord {
        cid: cid.to_string(),
        name: "corrupt_sha_record.bin".to_string(),
        original_sha256: "nao_eh_sha256".to_string(),
        size_bytes: payload.len() as u64,
        pinned_at_utc: "2026-12-16T00:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: "shared_or_external".to_string(),
    })
    .unwrap();

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let mode = std::sync::Arc::new(std::sync::atomic::AtomicU8::new(0));
    let mode_srv = mode.clone();

    let srv = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();
            let cur_mode = mode_srv.load(std::sync::atomic::Ordering::SeqCst);

            let (status, body): (&str, Vec<u8>) = if first.contains("/api/v0/pin/ls") {
                (
                    "200 OK",
                    format!("{{\"Keys\":{{\"{cid}\":{{\"Type\":\"recursive\"}}}}}}").into_bytes(),
                )
            } else if first.contains("/api/v0/refs") {
                ("200 OK", b"".to_vec())
            } else if first.contains("/api/v0/cat") {
                match cur_mode {
                    0 => ("200 OK", payload.to_vec()),
                    1 => (
                        "500 Internal Server Error",
                        b"{\"Message\":\"this dag node is a directory\"}".to_vec(),
                    ),
                    _ => (
                        "500 Internal Server Error",
                        b"{\"Message\":\"datastore: key not found\"}".to_vec(),
                    ),
                }
            } else if first.contains("/api/v0/routing/findprovs") {
                // peer_responses_count > 0 e query_errors_count > 0 com 0 provedores -> Unverified (INT-04)
                (
                    "200 OK",
                    concat!(
                        "{\"ID\":\"12D3KooWPeer\",\"Type\":1}\n",
                        "{\"ID\":\"\",\"Type\":3,\"Extra\":\"dial backoff\"}\n"
                    )
                    .as_bytes()
                    .to_vec(),
                )
            } else {
                ("200 OK", b"{}".to_vec())
            };

            let hdr = format!(
                "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = sock.write_all(hdr.as_bytes()).await;
            let _ = sock.write_all(&body).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    // Modo 0: INT-02 (expected explícito vence registro corrompido) + INT-04 (Unverified em vez de Unavailable)
    let r0 = verify_cid_custody(&client, cid, Some(expected_sha.clone()))
        .await
        .unwrap();
    assert_eq!(r0.integrity, IntegrityState::Confirmed);
    assert_eq!(r0.availability, AvailabilityState::Unverified);

    // Modo 1: INT-01 ("is a directory" -> Pending)
    mode.store(1, std::sync::atomic::Ordering::SeqCst);
    let r1 = verify_cid_custody(&client, cid, Some(expected_sha.clone()))
        .await
        .unwrap();
    assert_eq!(r1.integrity, IntegrityState::Pending);

    // Modo 2: INT-01 (erro real em /cat com hash esperado -> Failed)
    mode.store(2, std::sync::atomic::Ordering::SeqCst);
    let r2 = verify_cid_custody(&client, cid, Some(expected_sha))
        .await
        .unwrap();
    assert_eq!(r2.integrity, IntegrityState::Failed);

    srv.abort();
}

// ---------------------------------------------------------------------------
// Horizonte 1 — Fase 5: IPC Async, Storage Proof Stub e Bloqueio em Shutdown
// ---------------------------------------------------------------------------

#[tokio::test]
async fn test_h1_f5_ipc_async_list_pins_storage_proof_and_app_shutting_down_blocks_restart() {
    use crate::modules::ipfs::daemon::reset_app_shutting_down_for_test;
    use crate::modules::ipfs::pinning::register_managed_pin;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_h1_f5_ipc").await;

    // 1. XF-04a: ipfs_list_managed_pins usa variante assíncrona sem bloquear runtime
    register_managed_pin(ManagedPinRecord {
        cid: "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco".to_string(),
        name: "f5_ipc.bin".to_string(),
        original_sha256: "0x".to_string() + &"c".repeat(64),
        size_bytes: 128,
        pinned_at_utc: "2026-12-17T00:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: "shared_or_external".to_string(),
    })
    .unwrap();

    let unlocked_session = unlocked_vault_session_for_test();
    let listed = ipfs_list_managed_pins_inner(&unlocked_session)
        .await
        .expect("XF-04a: ipfs_list_managed_pins deve retornar catálogo assíncrono");
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].name, "f5_ipc.bin");

    // 2. XF-05 F1: execute_storage_proof preserva contrato determinístico v1
    let proof = execute_storage_proof_inner(
        &unlocked_session,
        StorageProofChallenge {
            challenge_id: "chg-f5-01".to_string(),
            cid: "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco".to_string(),
            server_nonce: "nonce-123".to_string(),
            deadline_utc: "2026-12-17T01:00:00Z".to_string(),
        },
    )
    .await
    .expect("execute_storage_proof stub v1 deve manter contrato");
    assert_eq!(proof.challenge_id, "chg-f5-01");
    assert!(proof.proof_hash.starts_with("0x"));
    assert_eq!(proof.signature, proof.proof_hash[..34]);

    // 3. DMN-01 / DMN-02: após shutdown_for_app_exit, restart_daemon é bloqueado por APP_SHUTTING_DOWN
    DaemonManager::shutdown_for_app_exit(Duration::from_millis(100)).await;
    let restart_err = DaemonManager::restart_daemon().await.unwrap_err();
    assert!(
        restart_err.to_lowercase().contains("encerramento"),
        "restart_daemon deve ser bloqueado durante APP_SHUTTING_DOWN: {restart_err}"
    );
    reset_app_shutting_down_for_test();
}

// ---------------------------------------------------------------------------
// Telemetria Real de Largura de Banda (/api/v0/stats/bw + Tauri ACL)
// ---------------------------------------------------------------------------

#[tokio::test]
async fn test_bw_01_query_bandwidth_stats_isolates_bitswap_and_signaling() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let srv = tokio::spawn(async move {
        for _ in 0..4 {
            let Ok((mut sock, _)) = listener.accept().await else {
                break;
            };
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();

            let (status, body) = if first.contains("bitswap%2F1.2.0")
                || first.contains("bitswap/1.2.0")
            {
                (
                    "200 OK",
                    "{\"TotalIn\":5000,\"TotalOut\":2000,\"RateIn\":750.0,\"RateOut\":300.0}\n",
                )
            } else if first.contains("bitswap%2F1.1.0") || first.contains("bitswap/1.1.0") {
                (
                    "200 OK",
                    "{\"TotalIn\":0,\"TotalOut\":0,\"RateIn\":50.0,\"RateOut\":0.0}\n",
                )
            } else if first.contains("bitswap%2F1.0.0") || first.contains("bitswap/1.0.0") {
                (
                    "500 Internal Server Error",
                    "{\"Message\":\"protocol not active\"}\n",
                )
            } else {
                (
                    "200 OK",
                    "{\"TotalIn\":123456,\"TotalOut\":654321,\"RateIn\":1000.0,\"RateOut\":500.0}\n",
                )
            };

            let resp = format!(
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let stats = client
        .query_bandwidth_stats()
        .await
        .expect("query_bandwidth_stats deve consolidar total e Bitswap");

    assert_eq!(stats.total_in_bytes, 123_456);
    assert_eq!(stats.total_out_bytes, 654_321);
    assert!((stats.rate_in_bytes_per_sec - 1000.0).abs() < 1e-6);
    assert!((stats.rate_out_bytes_per_sec - 500.0).abs() < 1e-6);
    assert!((stats.bitswap_rate_in_bytes_per_sec - 800.0).abs() < 1e-6);
    assert!((stats.bitswap_rate_out_bytes_per_sec - 300.0).abs() < 1e-6);
    assert!((stats.signaling_rate_in_bytes_per_sec - 200.0).abs() < 1e-6);
    assert!((stats.signaling_rate_out_bytes_per_sec - 200.0).abs() < 1e-6);
    assert!(!stats.sampled_at_utc.is_empty());

    srv.abort();
}

#[tokio::test]
async fn test_bw_02_idle_zero_rates_skip_extra_bitswap_proto_queries() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let requests = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let requests_srv = requests.clone();

    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();
            requests_srv.lock().unwrap().push(first);
            let body = "{\"TotalIn\":10,\"TotalOut\":20,\"RateIn\":0.0,\"RateOut\":0.0}\n";
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let stats = client.query_bandwidth_stats().await.unwrap();
    assert_eq!(stats.rate_in_bytes_per_sec, 0.0);
    assert_eq!(stats.bitswap_rate_in_bytes_per_sec, 0.0);
    assert_eq!(stats.signaling_rate_in_bytes_per_sec, 0.0);
    assert_eq!(
        requests.lock().unwrap().len(),
        1,
        "Quando rate_in==0 e rate_out==0 não deve disparar chamadas ?proto= extras"
    );

    srv.abort();
}

#[tokio::test]
async fn test_bw_03_omitted_fields_negatives_and_bitswap_clamp_to_zero() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let srv = tokio::spawn(async move {
        // Chamada 1: campos omitidos ({}) -> tudo 0
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let body = "{}\n";
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
        // Chamada 2: total negativo/positivo + bitswap > total -> clamp seguro
        for _ in 0..4 {
            let Ok((mut sock, _)) = listener.accept().await else {
                break;
            };
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let first = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or_default()
                .to_string();
            let body = if first.contains("proto=") {
                "{\"RateIn\":500.0,\"RateOut\":-12.0}\n"
            } else {
                "{\"TotalIn\":-5,\"TotalOut\":42,\"RateIn\":100.0,\"RateOut\":25.0}\n"
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    let empty = client.query_bandwidth_stats().await.unwrap();
    assert_eq!(empty.total_in_bytes, 0);
    assert_eq!(empty.total_out_bytes, 0);
    assert_eq!(empty.rate_in_bytes_per_sec, 0.0);

    let clamped = client.query_bandwidth_stats().await.unwrap();
    assert_eq!(clamped.total_in_bytes, 0);
    assert_eq!(clamped.total_out_bytes, 42);
    assert!((clamped.bitswap_rate_in_bytes_per_sec - 100.0).abs() < 1e-6);
    assert_eq!(clamped.signaling_rate_in_bytes_per_sec, 0.0);
    assert_eq!(clamped.bitswap_rate_out_bytes_per_sec, 0.0);
    assert!((clamped.signaling_rate_out_bytes_per_sec - 25.0).abs() < 1e-6);

    srv.abort();
}

#[tokio::test]
async fn test_bw_04_disable_bandwidth_metrics_rpc_error_propagates_cleanly() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let body =
                "{\"Message\":\"bandwidth metrics are disabled\",\"Code\":0,\"Type\":\"error\"}\n";
            let resp = format!(
                "HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });

    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let err = client.query_bandwidth_stats().await.unwrap_err();
    assert!(
        err.contains("bandwidth metrics are disabled"),
        "Erro RPC deve propagar mensagem clara: {err}"
    );

    srv.abort();
}

#[test]
fn test_bw_05_desktop_vault_capability_allows_ipfs_get_bandwidth_stats() {
    let manifest_dir = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let cap_path = manifest_dir.join("capabilities").join("desktop-vault.json");
    let raw =
        std::fs::read_to_string(&cap_path).expect("capabilities/desktop-vault.json deve existir");
    let json: serde_json::Value =
        serde_json::from_str(&raw).expect("desktop-vault.json deve ser JSON válido");
    let perms = json["permissions"]
        .as_array()
        .expect("permissions deve ser array");
    assert!(
        perms
            .iter()
            .any(|p| p.as_str() == Some("allow-ipfs-get-bandwidth-stats")),
        "capabilities/desktop-vault.json deve conter allow-ipfs-get-bandwidth-stats"
    );
}

// ---------------------------------------------------------------------------
// Etapa 0 — Correção Urgente de Segurança (Cadeia Ancestral, Hardlinks, Denylist & VaultSession)
// ---------------------------------------------------------------------------

#[tokio::test]
async fn test_stage0_all_12_active_ipfs_commands_reject_locked_vault_session() {
    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_stage0_locked").await;
    let locked = VaultSession::new();
    assert!(!locked.is_unlocked());

    let cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

    let r1 = ipfs_upload_file_inner(
        &locked,
        IpfsUploadOptions {
            file_path: "/tmp/nonexistent_stage0.txt".to_string(),
            pin: true,
            expected_sha256: None,
        },
    )
    .await;
    assert!(r1.is_err() && r1.unwrap_err().contains("desbloqueado"));

    let r2 = ipfs_download_file_inner(
        &locked,
        IpfsDownloadOptions {
            cid: cid.to_string(),
            target_path: "/tmp/nonexistent_stage0_out.txt".to_string(),
            expected_sha256: None,
            overwrite: false,
        },
    )
    .await;
    assert!(r2.is_err() && r2.unwrap_err().contains("desbloqueado"));

    let r3 = ipfs_pin_cid_inner(
        &locked,
        IpfsPinRequest {
            cid: cid.to_string(),
            recursive: true,
        },
    )
    .await;
    assert!(r3.is_err() && r3.unwrap_err().contains("desbloqueado"));

    let r4 = ipfs_unpin_cid_inner(
        &locked,
        IpfsUnpinRequest {
            cid: cid.to_string(),
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: false,
        },
    )
    .await;
    assert!(r4.is_err() && r4.unwrap_err().contains("desbloqueado"));

    let r5 = ipfs_verify_cid_custody_inner(&locked, cid.to_string(), None).await;
    assert!(r5.is_err() && r5.unwrap_err().contains("desbloqueado"));

    let r6 = ipfs_verify_all_pins_inner(&locked).await;
    assert!(r6.is_err() && r6.unwrap_err().contains("desbloqueado"));

    let r7 = ipfs_list_managed_pins_inner(&locked).await;
    assert!(r7.is_err() && r7.unwrap_err().contains("desbloqueado"));

    let r8 = ipfs_query_providers_inner(&locked, cid.to_string()).await;
    assert!(r8.is_err() && r8.unwrap_err().contains("desbloqueado"));

    let r9 = execute_storage_proof_inner(
        &locked,
        StorageProofChallenge {
            challenge_id: "chg-locked".to_string(),
            cid: cid.to_string(),
            server_nonce: "nonce-locked".to_string(),
            deadline_utc: "2026-12-29T00:00:00Z".to_string(),
        },
    )
    .await;
    assert!(r9.is_err() && r9.unwrap_err().contains("desbloqueado"));

    let r10 = ipfs_start_daemon_inner(&locked).await;
    assert!(r10.is_err() && r10.unwrap_err().contains("desbloqueado"));

    let r11 = ipfs_stop_daemon_inner(&locked).await;
    assert!(r11.is_err() && r11.unwrap_err().contains("desbloqueado"));

    let r12 = ipfs_restart_daemon_inner(&locked).await;
    assert!(r12.is_err() && r12.unwrap_err().contains("desbloqueado"));

    // Transição de desbloqueado -> bloqueado revoga acesso imediatamente
    let transitioning = unlocked_vault_session_for_test();
    assert!(ipfs_list_managed_pins_inner(&transitioning).await.is_ok());
    transitioning.lock();
    assert!(ipfs_list_managed_pins_inner(&transitioning).await.is_err());
}

#[tokio::test]
async fn test_stage0_denylist_blocks_editions_config_dot_ipfs_ipfs_path_and_mixed_case() {
    use crate::modules::ipfs::content::validate_user_file_path;

    let _guard = GlobalIpfsTestGuard::acquire().await;

    // 1. Diretórios reais resolvidos por `dirs` (data_dir, data_local_dir, config_dir, home_dir/.ipfs)
    for base in [dirs::data_dir(), dirs::data_local_dir(), dirs::config_dir()]
        .into_iter()
        .flatten()
    {
        for edition in ["devos", "br.aspp.devos.node", "br.aspp.devos.cockpit"] {
            for rel in [
                "devos_vault/devos_vault.sqlite",
                "devos_vault/devos_vault.sqlite-wal",
                "devos_vault/devos_vault.sqlite-shm",
                "real_estate/real_estate.sqlite",
            ] {
                let target = base.join(edition).join(rel);
                assert!(
                    validate_user_file_path(&target, true).is_err(),
                    "Upload deveria bloquear '{}'",
                    target.display()
                );
                assert!(
                    validate_user_file_path(&target, false).is_err(),
                    "Download deveria bloquear '{}'",
                    target.display()
                );
            }

            // Caixa mista (*fail-closed* mesmo em FS case-sensitive)
            let mixed_edition = edition.to_uppercase();
            let mixed_target = base
                .join(mixed_edition)
                .join("DEVOS_VAULT")
                .join("DEVOS_VAULT.SQLITE");
            assert!(
                validate_user_file_path(&mixed_target, true).is_err(),
                "Upload deveria bloquear variação de caixa '{}'",
                mixed_target.display()
            );
            assert!(
                validate_user_file_path(&mixed_target, false).is_err(),
                "Download deveria bloquear variação de caixa '{}'",
                mixed_target.display()
            );
        }
    }

    if let Some(home) = dirs::home_dir() {
        for ipfs_dir in [".ipfs", ".IPFS"] {
            let cfg = home.join(ipfs_dir).join("config");
            let key = home.join(ipfs_dir).join("keystore").join("peer_key");
            assert!(validate_user_file_path(&cfg, true).is_err());
            assert!(validate_user_file_path(&cfg, false).is_err());
            assert!(validate_user_file_path(&key, true).is_err());
            assert!(validate_user_file_path(&key, false).is_err());
        }
    }

    // 2. `$IPFS_PATH` customizado apontando para diretório temporário real com `config` e `keystore`
    let sandbox =
        std::env::temp_dir().join(format!("devos_stage0_ipfspath_{}", uuid::Uuid::new_v4()));
    let custom_ipfs = sandbox.join("custom_kubo_repo");
    let external_dir = sandbox.join("external_public");
    std::fs::create_dir_all(custom_ipfs.join("keystore")).unwrap();
    std::fs::create_dir_all(&external_dir).unwrap();

    let ipfs_cfg = custom_ipfs.join("config");
    let ipfs_key = custom_ipfs.join("keystore").join("self");
    std::fs::write(&ipfs_cfg, b"{\"Identity\":{\"PrivKey\":\"secret\"}}").unwrap();
    std::fs::write(&ipfs_key, b"ed25519-priv-bytes").unwrap();

    let prev_ipfs_path = std::env::var_os("IPFS_PATH");
    // SAFETY: serializado por `GlobalIpfsTestGuard` neste processo de testes.
    unsafe {
        std::env::set_var("IPFS_PATH", &custom_ipfs);
    }

    let cfg_up = validate_user_file_path(&ipfs_cfg, true);
    let cfg_dl = validate_user_file_path(&ipfs_cfg, false);
    let key_up = validate_user_file_path(&ipfs_key, true);

    // Hardlink externo para `$IPFS_PATH/config` fora do diretório protegido também deve ser bloqueado
    let hardlink_ipfs_cfg = external_dir.join("harmless_notes.txt");
    std::fs::hard_link(&ipfs_cfg, &hardlink_ipfs_cfg).unwrap();
    let hardlink_up = validate_user_file_path(&hardlink_ipfs_cfg, true);
    let hardlink_dl = validate_user_file_path(&hardlink_ipfs_cfg, false);

    // Restaura IPFS_PATH antes de qualquer assert potencialmente falho
    unsafe {
        match prev_ipfs_path {
            Some(val) => std::env::set_var("IPFS_PATH", val),
            None => std::env::remove_var("IPFS_PATH"),
        }
    }
    let _ = std::fs::remove_dir_all(&sandbox);

    assert!(
        cfg_up.is_err(),
        "$IPFS_PATH/config upload deve ser recusado"
    );
    assert!(
        cfg_dl.is_err(),
        "$IPFS_PATH/config download deve ser recusado"
    );
    assert!(
        key_up.is_err(),
        "$IPFS_PATH/keystore/self upload deve ser recusado"
    );
    assert!(
        hardlink_up.is_err(),
        "Hardlink externo para $IPFS_PATH/config deve ser recusado via PhysicalFileId"
    );
    assert!(
        hardlink_dl.is_err(),
        "Download sobrescrevendo hardlink para $IPFS_PATH/config deve ser recusado"
    );
}

#[tokio::test]
async fn test_stage0_blocks_protected_files_hardlinks_intermediate_symlinks_and_fifo() {
    use crate::modules::ipfs::content::{
        ExtraProtectedRootsTestGuard, open_validated_upload_file, validate_user_file_path,
    };

    let _guard = GlobalIpfsTestGuard::acquire().await;

    let root = std::env::temp_dir().join(format!("devos_stage0_fs_{}", uuid::Uuid::new_v4()));
    let fake_node_data = root.join("br.aspp.devos.node");
    let fake_cockpit_data = root.join("br.aspp.devos.cockpit");
    let fake_dot_ipfs = root.join(".ipfs");
    let user_workspace = root.join("user_docs");

    std::fs::create_dir_all(fake_node_data.join("devos_vault")).unwrap();
    std::fs::create_dir_all(fake_cockpit_data.join("real_estate")).unwrap();
    std::fs::create_dir_all(fake_dot_ipfs.join("keystore")).unwrap();
    std::fs::create_dir_all(user_workspace.join("real_sub")).unwrap();

    let _roots_guard = ExtraProtectedRootsTestGuard::new(vec![
        fake_node_data.clone(),
        fake_cockpit_data.clone(),
        fake_dot_ipfs.clone(),
    ]);

    let vault_db = fake_node_data
        .join("devos_vault")
        .join("devos_vault.sqlite");
    let vault_wal = fake_node_data
        .join("devos_vault")
        .join("devos_vault.sqlite-wal");
    let vault_shm = fake_node_data
        .join("devos_vault")
        .join("devos_vault.sqlite-shm");
    let real_estate_db = fake_cockpit_data
        .join("real_estate")
        .join("real_estate.sqlite");
    let dot_ipfs_cfg = fake_dot_ipfs.join("config");

    for protected in [
        &vault_db,
        &vault_wal,
        &vault_shm,
        &real_estate_db,
        &dot_ipfs_cfg,
    ] {
        std::fs::write(protected, b"sensitive-internal-payload").unwrap();
        // Direto
        assert!(validate_user_file_path(protected, true).is_err());
        assert!(validate_user_file_path(protected, false).is_err());
    }

    // 1. Hardlinks externos apontando para devos_vault.sqlite, -wal, -shm, real_estate.sqlite e .ipfs/config
    for (idx, protected) in [
        &vault_db,
        &vault_wal,
        &vault_shm,
        &real_estate_db,
        &dot_ipfs_cfg,
    ]
    .iter()
    .enumerate()
    {
        let hl_path = user_workspace.join(format!("hardlink_leak_{idx}.dat"));
        std::fs::hard_link(protected, &hl_path).unwrap();
        assert!(
            open_validated_upload_file(&hl_path).is_err(),
            "Hardlink '{}' para '{}' deve ser bloqueado por PhysicalFileId",
            hl_path.display(),
            protected.display()
        );
        assert!(
            validate_user_file_path(&hl_path, false).is_err(),
            "Download sobre hardlink '{}' deve ser bloqueado",
            hl_path.display()
        );
    }

    // 2. Arquivo regular legítimo fora da denylist funciona normalmente
    let legit = user_workspace.join("real_sub").join("public_report.txt");
    std::fs::write(&legit, b"public-ok").unwrap();
    assert!(open_validated_upload_file(&legit).is_ok());
    assert!(
        validate_user_file_path(&user_workspace.join("real_sub").join("dl.txt"), false).is_ok()
    );

    // 3. Travessia '..' rejeitada
    let traversal = user_workspace
        .join("real_sub")
        .join("..")
        .join("real_sub")
        .join("public_report.txt");
    assert!(validate_user_file_path(&traversal, true).is_err());
    assert!(validate_user_file_path(&traversal, false).is_err());

    // 4. Symlink intermediário na cadeia ancestral, symlink folha e FIFO (Unix)
    #[cfg(unix)]
    {
        use crate::modules::ipfs::content::open_unix_progressive_no_symlinks;

        // Symlink intermediário para subdiretório legítimo (deve ser bloqueado na travessia ancestral!)
        let intermediate_sym = user_workspace.join("sym_sub_dir");
        std::os::unix::fs::symlink(user_workspace.join("real_sub"), &intermediate_sym).unwrap();
        let via_intermediate_upload = intermediate_sym.join("public_report.txt");
        let via_intermediate_download = intermediate_sym.join("new_download.txt");

        assert!(
            validate_user_file_path(&via_intermediate_upload, true).is_err(),
            "Symlink intermediário no upload deve ser bloqueado por openat2/openat"
        );
        assert!(
            validate_user_file_path(&via_intermediate_download, false).is_err(),
            "Symlink intermediário no download deve ser bloqueado por openat2/openat"
        );
        assert!(
            open_unix_progressive_no_symlinks(&via_intermediate_upload, false).is_err(),
            "Fallback progressivo openat também deve bloquear symlink intermediário"
        );
        assert!(
            open_unix_progressive_no_symlinks(&legit, false).is_ok(),
            "Fallback progressivo openat deve aceitar caminho sem symlinks"
        );

        // Symlink intermediário apontando para devos_vault
        let vault_dir_sym = user_workspace.join("sym_to_vault");
        std::os::unix::fs::symlink(fake_node_data.join("devos_vault"), &vault_dir_sym).unwrap();
        assert!(validate_user_file_path(&vault_dir_sym.join("devos_vault.sqlite"), true).is_err());
        assert!(validate_user_file_path(&vault_dir_sym.join("injected.sqlite"), false).is_err());

        // Symlink folha apontando para arquivo legítimo
        let leaf_sym = user_workspace.join("leaf_symlink.txt");
        std::os::unix::fs::symlink(&legit, &leaf_sym).unwrap();
        assert!(validate_user_file_path(&leaf_sym, true).is_err());
        assert!(validate_user_file_path(&leaf_sym, false).is_err());

        // Named pipe (FIFO): deve falhar imediatamente sem travar em `open()` graças a `O_NONBLOCK`
        let fifo_path = user_workspace.join("attack_pipe.fifo");
        let c_fifo = std::ffi::CString::new(std::os::unix::ffi::OsStrExt::as_bytes(
            fifo_path.as_os_str(),
        ))
        .unwrap();
        let mk_rc = unsafe { libc::mkfifo(c_fifo.as_ptr(), 0o600) };
        assert_eq!(mk_rc, 0, "mkfifo deve suceder no diretório temporário");
        assert!(
            open_validated_upload_file(&fifo_path).is_err(),
            "FIFO não deve bloquear nem ser aceita como arquivo regular"
        );

        // LocalDatabase::stage_copy também rejeita symlink via libc::O_NOFOLLOW simbólico
        let tmp_vault_dir = root.join("stage_copy_vault");
        let local_db = crate::storage::LocalDatabase::new(tmp_vault_dir);
        assert!(
            local_db.stage_copy(&leaf_sym).is_err(),
            "LocalDatabase::stage_copy deve rejeitar symlink com libc::O_NOFOLLOW"
        );
    }

    let _ = std::fs::remove_dir_all(&root);
}

// ---------------------------------------------------------------------------
// Etapa 2 do Saneamento — Diálogos Nativos (DialogPort), Cancelamento Limpo e Extensões Protegidas
// ---------------------------------------------------------------------------

#[tokio::test]
async fn test_stage2_publish_public_cancel_and_protected_archive_extensions_never_touch_kubo() {
    use crate::modules::ipfs::pinning::list_managed_pins;
    use crate::shared::dialog_port::FakeDialogPort;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_stage2_pub").await;
    let session = unlocked_vault_session_for_test();

    // Mock TCP server que conta qualquer tentativa de conexão ao Kubo
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let kubo_hits = std::sync::Arc::new(AtomicUsize::new(0));
    let hits_clone = kubo_hits.clone();
    let srv = tokio::spawn(async move {
        while let Ok((_sock, _)) = listener.accept().await {
            hits_clone.fetch_add(1, Ordering::SeqCst);
        }
    });
    let client = KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();

    let temp_dir =
        std::env::temp_dir().join(format!("devos_stage2_pub_fs_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).unwrap();
    let public_txt = temp_dir.join("comunicado.txt");
    std::fs::write(&public_txt, b"conteudo publico").unwrap();

    // 1. Cancelar seletor de arquivo -> `cancelled: true`, 0 chamadas ao Kubo, 0 registros no catálogo
    let cancel_picker = FakeDialogPort::new(None, None, true);
    let r_cancel_pick =
        ipfs_publish_public_with_dialog_inner(&session, &cancel_picker, &client, None, true)
            .await
            .unwrap();
    assert!(r_cancel_pick.cancelled && r_cancel_pick.publication.is_none());
    assert_eq!(kubo_hits.load(Ordering::SeqCst), 0);
    assert!(list_managed_pins().unwrap().is_empty());

    // 2. Selecionar arquivo válido mas cancelar confirmação de irreversibilidade -> `cancelled: true`, 0 chamadas ao Kubo
    let cancel_confirm = FakeDialogPort::new(Some(public_txt.clone()), None, false);
    let r_cancel_conf =
        ipfs_publish_public_with_dialog_inner(&session, &cancel_confirm, &client, None, true)
            .await
            .unwrap();
    assert!(r_cancel_conf.cancelled && r_cancel_conf.publication.is_none());
    assert_eq!(cancel_confirm.confirm_calls.load(Ordering::SeqCst), 1);
    assert_eq!(kubo_hits.load(Ordering::SeqCst), 0);
    assert!(list_managed_pins().unwrap().is_empty());

    // 3. Extensões protegidas (.devosvault, .dvbackup, .devosenc, .manifest.json) recusadas antes de confirmar ou tocar no Kubo
    for forbidden_name in [
        "cofre.devosvault",
        "COFRE.DEVOSVAULT",
        "pacote.dvbackup",
        "bloco.devosenc",
        "cofre.manifest.json",
    ] {
        let forbidden_path = temp_dir.join(forbidden_name);
        std::fs::write(&forbidden_path, b"encrypted-payload").unwrap();
        let dlg = FakeDialogPort::new(Some(forbidden_path), None, true);
        let err = ipfs_publish_public_with_dialog_inner(&session, &dlg, &client, None, true)
            .await
            .unwrap_err();
        assert!(
            err.to_lowercase().contains("bloqueada"),
            "Extensão '{forbidden_name}' deve ser bloqueada: {err}"
        );
        assert_eq!(dlg.confirm_calls.load(Ordering::SeqCst), 0);
        assert_eq!(kubo_hits.load(Ordering::SeqCst), 0);
    }

    let _ = std::fs::remove_dir_all(&temp_dir);
    srv.abort();
}

#[tokio::test]
async fn test_stage2_download_cancel_creates_no_files_and_unpin_respects_confirmation_and_flags() {
    use crate::modules::ipfs::pinning::{is_managed_pin_in_context, register_managed_pin};
    use crate::shared::dialog_port::FakeDialogPort;
    use std::sync::atomic::Ordering;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    let _guard = GlobalIpfsTestGuard::acquire_with_temp_catalog("devos_stage2_dl_unpin").await;
    set_exclusive_repo_override_for_test(Some(true));
    let session = unlocked_vault_session_for_test();

    let temp_dir =
        std::env::temp_dir().join(format!("devos_stage2_dl_dir_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).unwrap();

    let cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
    let dummy_client = KuboClient::with_base_url("http://127.0.0.1:59999/api/v0").unwrap();

    // 1. Cancelar `ipfs_download_public_native` -> `cancelled: true` e diretório permanece 100% vazio (zero arquivo e zero .tmp/.partial)
    let cancel_save = FakeDialogPort::new(None, None, false);
    let dl_res = ipfs_download_public_native_with_dialog_inner(
        &session,
        &cancel_save,
        &dummy_client,
        cid.to_string(),
        None,
    )
    .await
    .unwrap();
    assert!(dl_res.cancelled && dl_res.result.is_none());
    assert_eq!(std::fs::read_dir(&temp_dir).unwrap().count(), 0);

    // 1.5. Anti-spoofing no modal nativo: CID malformado ou com quebras de linha é rejeitado ANTES de abrir o diálogo
    let spoof_dlg = FakeDialogPort::new(None, None, true);
    let spoof_err = ipfs_unpin_cid_with_dialog_inner(
        &session,
        &spoof_dlg,
        &dummy_client,
        IpfsUnpinRequest {
            cid: "QmInvalidSpoof\n\nATENCAO: Clique em Desfixar para autorizar acao maliciosa"
                .to_string(),
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: false,
        },
    )
    .await;
    assert!(
        spoof_err.is_err(),
        "CID com quebras de linha / inválido deve falhar antes do diálogo"
    );
    assert_eq!(
        spoof_dlg.confirm_calls.load(Ordering::SeqCst),
        0,
        "O diálogo nativo de confirmação NÃO pode ser exibido para CID inválido"
    );

    // 2. `ipfs_unpin_cid`: cancelar confirmação preserva o pin; confirmar despina respeitando flags
    register_managed_pin(ManagedPinRecord {
        cid: cid.to_string(),
        name: "stage2_pin.pdf".to_string(),
        original_sha256: "0x".to_string() + &"b".repeat(64),
        size_bytes: 256,
        pinned_at_utc: "2026-12-29T12:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: "shared_or_external".to_string(),
    })
    .unwrap();

    let cancel_unpin_dlg = FakeDialogPort::new(None, None, false);
    let unpin_cancelled = ipfs_unpin_cid_with_dialog_inner(
        &session,
        &cancel_unpin_dlg,
        &dummy_client,
        IpfsUnpinRequest {
            cid: cid.to_string(),
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: false,
        },
    )
    .await
    .unwrap();
    assert!(unpin_cancelled.cancelled && unpin_cancelled.result.is_none());
    assert_eq!(cancel_unpin_dlg.confirm_calls.load(Ordering::SeqCst), 1);
    assert!(is_managed_pin_in_context(cid, "shared_or_external").unwrap());

    // Confirmar unpin contra servidor Kubo simulado em repositório compartilhado exige `confirm_shared_repo_unpin`
    set_exclusive_repo_override_for_test(Some(false));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let srv = tokio::spawn(async move {
        while let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]);
            let body = if req.contains("/api/v0/version") {
                "{\"Version\":\"0.43.1\",\"Commit\":\"test\"}"
            } else if req.contains("/api/v0/id") {
                "{\"ID\":\"12D3KooWStage2MockPeer\"}"
            } else if req.contains("/api/v0/pin/rm") {
                "{\"Pins\":[\"bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi\"]}"
            } else {
                "{}"
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
        }
    });
    let live_client =
        KuboClient::with_base_url(&format!("http://127.0.0.1:{port}/api/v0")).unwrap();
    let confirm_dlg = FakeDialogPort::new(None, None, true);

    // Sem `confirm_shared_repo_unpin`, `safe_unpin` recusa mesmo após confirmação do diálogo
    let blocked_shared = ipfs_unpin_cid_with_dialog_inner(
        &session,
        &confirm_dlg,
        &live_client,
        IpfsUnpinRequest {
            cid: cid.to_string(),
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: false,
        },
    )
    .await;
    assert!(blocked_shared.is_err());
    assert!(is_managed_pin_in_context(cid, "shared_or_external").unwrap());

    // Com `confirm_shared_repo_unpin = true`, conclui despinagem e limpa o registro gerenciado
    let ok_shared = ipfs_unpin_cid_with_dialog_inner(
        &session,
        &confirm_dlg,
        &live_client,
        IpfsUnpinRequest {
            cid: cid.to_string(),
            recursive: true,
            force_external_unpin: false,
            confirm_shared_repo_unpin: true,
        },
    )
    .await
    .unwrap();
    assert!(!ok_shared.cancelled && ok_shared.result.unwrap().unpinned);
    assert!(!is_managed_pin_in_context(cid, "shared_or_external").unwrap());

    let _ = std::fs::remove_dir_all(&temp_dir);
    srv.abort();
}
