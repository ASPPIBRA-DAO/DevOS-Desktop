//! Suíte completa de testes automatizados da **Fase 5 (final do Storage v1) — Volumes Externos
//! dedicados a blobs (`ONLINE` ↔ `OFFLINE_VOLUME`, trava FAT32 `4 GB` e realocação retomável)**.
//!
//! 100% portátil em Linux e Windows (`std::env::temp_dir()`).

use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;
use zeroize::Zeroizing;

use crate::modules::storage_manager::StorageRuntime;
use crate::modules::storage_manager::custody::verify_local_blobs_integrity_blocking;
use crate::modules::storage_manager::local_backup::InMemoryMonotonicAnchor;
use crate::modules::storage_manager::models::RecordingStorageEventSink;
use crate::modules::storage_manager::volumes::{
    FAT32_MAX_FILE_BYTES, VOLUME_STATE_OFFLINE, VOLUME_STATE_ONLINE, check_volume_max_file_bytes,
    collect_and_validate_relocation_candidates, ensure_volume_online_and_resolve_blob,
    normalize_fs_type_and_limit, register_external_volume, relocate_single_blob_blocking,
    rescan_volumes,
};
use crate::modules::vault::VaultSession;
use crate::modules::vault::access_control::VaultHeaderV2;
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
                "devos_p5_{}_{}_{}",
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

fn insert_verified_blob(
    rt: &StorageRuntime,
    volume_id: &str,
    volume_root: &Path,
    object_id: &str,
    rel_path: &str,
    payload: &[u8],
) -> String {
    let full = volume_root.join(rel_path);
    if let Some(parent) = full.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(&full, payload).unwrap();
    let sha = sha256_hex(payload);
    let sz = i64::try_from(payload.len()).unwrap();

    rt.storage_db()
        .with_writer(|conn| {
            conn.execute(
                "INSERT INTO content_objects (
                    object_id, plaintext_sha256, plaintext_size_bytes, ciphertext_sha256,
                    ciphertext_size_bytes, format_version, wrapped_fek_aead, volume_id,
                    blob_rel_path, local_state, protection_state
                 ) VALUES (?1, ?2, ?3, NULL, NULL, NULL, NULL, ?4, ?5, 'VERIFIED', 'PLAIN_MANAGED')",
                rusqlite::params![object_id, &sha, sz, volume_id, rel_path],
            )
            .map_err(|e| format!("{e}"))?;
            Ok(())
        })
        .unwrap();
    sha
}

// -----------------------------------------------------------------------------
// 1. Princípio 3: Desconexão abrupta -> OFFLINE_VOLUME, 0 exclusões remotas, reconexão -> ONLINE
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_phase5_abrupt_volume_disconnect_marks_offline_without_remote_deletions() {
    let temp = TestTempDir::new("offline_vol");
    let (_, session, rt, sink) = setup_unlocked_node(temp.path(), "DevOS#Phase5!Offline").await;

    let ext_dir = temp.path().join("external_hdd_mount");
    fs::create_dir_all(&ext_dir).unwrap();
    let ext_vol = register_external_volume(
        rt.storage_db(),
        &ext_dir,
        Some("HD Externo Teste"),
        Some("ext4"),
    )
    .unwrap();
    assert_eq!(ext_vol.state, VOLUME_STATE_ONLINE);
    assert!(!ext_vol.is_internal);

    insert_verified_blob(
        &rt,
        &ext_vol.id,
        &ext_dir,
        "obj-ext-offline-1",
        "managed/obj-ext-offline-1.bin",
        b"conteudo-no-hd-externo",
    );

    // Simula remoção abrupta do HD externo (renomeia ponto de montagem)
    let unplugged_dir = temp.path().join("external_hdd_unplugged");
    fs::rename(&ext_dir, &unplugged_dir).unwrap();

    // Reescanear transiciona para OFFLINE_VOLUME e emite alerta sem PII
    let after_disconnect = rt.rescan_volumes(&session).unwrap();
    let ext_after = after_disconnect
        .iter()
        .find(|v| v.id == ext_vol.id)
        .unwrap();
    assert_eq!(ext_after.state, VOLUME_STATE_OFFLINE);
    assert_eq!(ext_after.blob_count, 1);

    {
        let alerts = sink.provider_alerts.lock().unwrap();
        let offline_alert = alerts
            .iter()
            .find(|a| a.code == "OFFLINE_VOLUME")
            .expect("Deve emitir alerta OFFLINE_VOLUME");
        assert!(
            !offline_alert
                .message
                .contains(&ext_dir.to_string_lossy().into_owned()),
            "Alerta OFFLINE_VOLUME não pode vazar caminhos pessoais"
        );
    }

    // Garante ZERO exclusões enfileiradas em `pending_deletions` e integridade do SQLCipher!
    let (pending_del_count, integrity_ok): (i64, String) = rt
        .storage_db()
        .with_writer(|conn| {
            let del_cnt: i64 = conn
                .query_row("SELECT COUNT(*) FROM pending_deletions", [], |r| r.get(0))
                .map_err(|e| format!("{e}"))?;
            let integ: String = conn
                .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
                .map_err(|e| format!("{e}"))?;
            Ok((del_cnt, integ))
        })
        .unwrap();
    assert_eq!(
        pending_del_count, 0,
        "Princípio 3 violado: volume offline jamais pode enfileirar exclusões remotas!"
    );
    assert_eq!(integrity_ok.to_ascii_lowercase(), "ok");

    // Verificação local NÃO marca blob de volume offline como MISSING_BLOB nem CORRUPTED
    let report = verify_local_blobs_integrity_blocking(
        rt.storage_db(),
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_, _| {},
    )
    .unwrap();
    assert_eq!(report.missing_objects, 0);
    assert_eq!(report.corrupted_objects, 0);

    // Tentativa de resolver blob no volume offline retorna STORAGE_ERR_VOLUME_OFFLINE
    let err = ensure_volume_online_and_resolve_blob(
        &ext_vol.id,
        &ext_vol.root_path,
        VOLUME_STATE_OFFLINE,
        "managed/obj-ext-offline-1.bin",
    )
    .unwrap_err();
    assert!(err.contains("STORAGE_ERR_VOLUME_OFFLINE"));

    // Reconexão do HD externo -> rescan restaura ONLINE!
    fs::rename(&unplugged_dir, &ext_dir).unwrap();
    let after_reconnect = rescan_volumes(rt.storage_db(), sink.as_ref()).unwrap();
    let ext_online = after_reconnect.iter().find(|v| v.id == ext_vol.id).unwrap();
    assert_eq!(ext_online.state, VOLUME_STATE_ONLINE);
}

// -----------------------------------------------------------------------------
// 2. Trava FAT32 (`4 GiB - 1` = `4_294_967_295` bytes)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_phase5_fat32_enforces_4gib_minus_1_limit_before_copy() {
    let temp = TestTempDir::new("fat32_guard");
    let (_, _, rt, _) = setup_unlocked_node(temp.path(), "DevOS#Phase5!Fat32").await;

    for fs_name in ["fat32", "vfat", "msdos", "FAT32"] {
        let (norm, lim) = normalize_fs_type_and_limit(fs_name);
        assert_eq!(lim, Some(FAT32_MAX_FILE_BYTES), "fs={norm}");
    }
    assert_eq!(normalize_fs_type_and_limit("ext4").1, None);
    assert_eq!(normalize_fs_type_and_limit("ntfs").1, None);
    assert_eq!(normalize_fs_type_and_limit("exfat").1, None);

    assert!(
        check_volume_max_file_bytes("fat32", Some(FAT32_MAX_FILE_BYTES), FAT32_MAX_FILE_BYTES)
            .is_ok()
    );
    let over_err = check_volume_max_file_bytes(
        "fat32",
        Some(FAT32_MAX_FILE_BYTES),
        FAT32_MAX_FILE_BYTES + 1,
    )
    .unwrap_err();
    assert!(over_err.contains("STORAGE_ERR_VOLUME_FILE_TOO_LARGE"));

    // Cadastra volume vfat e um objeto com tamanho declarado > 4 GiB - 1 no volume interno
    let fat_dir = temp.path().join("usb_fat32");
    fs::create_dir_all(&fat_dir).unwrap();
    let fat_vol = register_external_volume(
        rt.storage_db(),
        &fat_dir,
        Some("Pendrive FAT32"),
        Some("vfat"),
    )
    .unwrap();
    assert_eq!(fat_vol.max_file_bytes, Some(FAT32_MAX_FILE_BYTES));

    rt.storage_db()
        .with_writer(|conn| {
            conn.execute(
                "INSERT INTO content_objects (
                    object_id, plaintext_sha256, plaintext_size_bytes,
                    volume_id, blob_rel_path, local_state, protection_state
                 ) VALUES ('obj-huge-5gb', ?1, ?2, 'internal', 'managed/obj-huge.bin', 'VERIFIED', 'PLAIN_MANAGED')",
                rusqlite::params!["aa".repeat(32), i64::try_from(FAT32_MAX_FILE_BYTES + 1024).unwrap()],
            )
            .map_err(|e| format!("{e}"))?;
            Ok(())
        })
        .unwrap();

    let rel_err = rt
        .storage_db()
        .with_writer(|conn| {
            collect_and_validate_relocation_candidates(conn, "internal", &fat_vol.id)
        })
        .unwrap_err();
    assert!(
        rel_err.contains("STORAGE_ERR_VOLUME_FILE_TOO_LARGE"),
        "Esperado STORAGE_ERR_VOLUME_FILE_TOO_LARGE, obteve: {rel_err}"
    );
}

// -----------------------------------------------------------------------------
// 3. Realocação retomável (SHA-256 + atualização atômica + retomada pós-interrupção)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_phase5_resumable_relocation_and_native_dialog_command() {
    let temp = TestTempDir::new("relocate");
    let (_, session, rt, _) = setup_unlocked_node(temp.path(), "DevOS#Phase5!Relocate").await;

    let internal_root = rt.storage_db().store_dir().to_path_buf();
    let payload = b"dados-criticos-custodia-fase5-verificacao-sha256".repeat(64);
    let expected_sha = insert_verified_blob(
        &rt,
        "internal",
        &internal_root,
        "obj-rel-1",
        "managed/obj-rel-1.bin",
        &payload,
    );

    let ext_dir = temp.path().join("ssd_externo_destino");
    fs::create_dir_all(&ext_dir).unwrap();
    let ext_vol =
        register_external_volume(rt.storage_db(), &ext_dir, Some("SSD Externo"), Some("ext4"))
            .unwrap();

    // 3a. Simula retomada após interrupção prévia: arquivo destino já instalado, volume_id ainda 'internal'
    let partial_stale = ext_dir.join("managed/obj-rel-1.partial");
    fs::create_dir_all(partial_stale.parent().unwrap()).unwrap();
    fs::write(&partial_stale, b"lixo-parcial-interrompido").unwrap();

    let (src_root, dst_root, items) = rt
        .storage_db()
        .with_writer(|conn| {
            collect_and_validate_relocation_candidates(conn, "internal", &ext_vol.id)
        })
        .unwrap();
    assert_eq!(items.len(), 1);

    // Simula cancelamento durante realocação: origem permanece 100% intacta!
    let pre_cancel = CancellationToken::new();
    pre_cancel.cancel();
    let cancel_res = relocate_single_blob_blocking(
        rt.storage_db(),
        "internal",
        &ext_vol.id,
        &src_root,
        &dst_root,
        &ext_vol.fs_type,
        ext_vol.max_file_bytes,
        &items[0],
        &CancellationToken::new(),
        &pre_cancel,
    );
    assert_eq!(cancel_res.unwrap_err(), "STORAGE_JOB_CANCELLED");
    assert!(internal_root.join("managed/obj-rel-1.bin").is_file());

    // 3b. Retomada completa move, valida SHA-256, atualiza volume_id e limpa origem
    let moved_bytes = relocate_single_blob_blocking(
        rt.storage_db(),
        "internal",
        &ext_vol.id,
        &src_root,
        &dst_root,
        &ext_vol.fs_type,
        ext_vol.max_file_bytes,
        &items[0],
        &CancellationToken::new(),
        &CancellationToken::new(),
    )
    .unwrap();
    assert_eq!(moved_bytes, payload.len() as u64);
    assert!(!internal_root.join("managed/obj-rel-1.bin").exists());
    let dst_file = ext_dir.join("managed/obj-rel-1.bin");
    assert_eq!(sha256_hex(&fs::read(&dst_file).unwrap()), expected_sha);

    let new_vol_id: String = rt
        .storage_db()
        .with_writer(|conn| {
            conn.query_row(
                "SELECT volume_id FROM content_objects WHERE object_id = 'obj-rel-1'",
                [],
                |r| r.get(0),
            )
            .map_err(|e| format!("{e}"))
        })
        .unwrap();
    assert_eq!(new_vol_id, ext_vol.id);

    // 3c. Integridade local verifica o blob agora no volume externo com 0 falhas!
    let report = verify_local_blobs_integrity_blocking(
        rt.storage_db(),
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_, _| {},
    )
    .unwrap();
    assert_eq!(report.checked_objects, 1);
    assert_eq!(report.corrupted_objects, 0);
    assert_eq!(report.missing_objects, 0);

    // 3d. Via DialogPort nativo: cancelar retorna cancelled = true; selecionar pasta realoca de volta para `internal`
    let cancel_dlg = FakeDialogPort::new(None, None, false);
    let r_cancel = rt
        .relocate_blobs_with_dialog(Arc::clone(&session), &cancel_dlg, ext_vol.id.clone())
        .await
        .unwrap();
    assert!(r_cancel.cancelled && r_cancel.job_id.is_none());

    let return_dir = temp.path().join("ssd_retorno");
    fs::create_dir_all(&return_dir).unwrap();
    let ok_dlg = FakeDialogPort::new(Some(return_dir.clone()), None, true);
    let r_ok = rt
        .relocate_blobs_with_dialog(Arc::clone(&session), &ok_dlg, ext_vol.id.clone())
        .await
        .unwrap();
    assert!(!r_ok.cancelled && r_ok.job_id.is_some());

    // Aguarda conclusão do worker cooperativo
    for _ in 0..50 {
        let state = rt
            .storage_db()
            .with_writer(|conn| {
                conn.query_row(
                    "SELECT state FROM jobs WHERE job_id = ?1",
                    rusqlite::params![r_ok.job_id.as_deref().unwrap()],
                    |r| r.get::<_, String>(0),
                )
                .map_err(|e| format!("{e}"))
            })
            .unwrap();
        if state == "COMPLETED" {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }

    assert!(return_dir.join("managed/obj-rel-1.bin").is_file());
    assert!(!ext_dir.join("managed/obj-rel-1.bin").exists());
}
