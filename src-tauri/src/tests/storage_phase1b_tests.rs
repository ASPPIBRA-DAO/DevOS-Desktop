//! Suíte completa de testes automatizados da **Fase 1B — Scanner Endurecido, Catálogo Local,
//! Migração de `managed-pins.json`, Caminho B (`PLAIN_MANAGED`) e Retomada Cooperativa**.
//!
//! 100% portátil em Linux e Windows (`std::env::temp_dir()`).

use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use tokio_util::sync::CancellationToken;
use zeroize::Zeroizing;

use crate::commands::ipfs_commands::{
    ipfs_list_managed_pins_with_storage_inner, ipfs_publish_public_with_dialog_and_storage_inner,
};
use crate::commands::storage_commands::{
    storage_create_folder_inner, storage_delete_old_versions_inner,
    storage_get_activity_series_inner, storage_get_overview_inner, storage_import_discovered_inner,
    storage_list_file_versions_inner, storage_list_public_publications_inner,
    storage_move_items_inner, storage_rename_item_inner, storage_scan_roots_inner,
    storage_toggle_favorite_inner,
};
use crate::modules::ipfs::client::KuboClient;
use crate::modules::ipfs::models::ManagedPinRecord;
use crate::modules::storage_manager::StorageRuntime;
use crate::modules::storage_manager::custody::{ImportTarget, import_external_file_blocking};
use crate::modules::storage_manager::local_backup::InMemoryMonotonicAnchor;
use crate::modules::storage_manager::models::{
    CustodyVisualBadge, ListFilesFilter, LockReason, RecordingStorageEventSink,
};
use crate::modules::storage_manager::scanner::{
    MAX_SCAN_DEPTH, auto_repair_catalog_preserving_referenced_blobs, is_windows_reserved_name,
    register_watched_roots_in_db, scan_roots_blocking,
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
                "devos_p1b_{}_{}_{}",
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

#[test]
fn test_phase1b_windows_reserved_names_detection() {
    for reserved in [
        "CON",
        "con",
        "PRN",
        "AUX",
        "NUL",
        "COM1",
        "com9",
        "LPT1",
        "lpt9",
        "NUL.txt",
        "CON.tar.gz",
        "AUX. ",
    ] {
        assert!(
            is_windows_reserved_name(reserved),
            "Nome reservado '{reserved}' deve ser rejeitado"
        );
    }
    for valid in ["contrato.pdf", "console.log", "auxiliar.docx", "COM10.txt"] {
        assert!(
            !is_windows_reserved_name(valid),
            "Nome legítimo '{valid}' não pode ser bloqueado"
        );
    }
}

#[tokio::test]
async fn test_phase1b_scanner_blocks_symlinks_reserved_names_and_max_depth() {
    let dir = TestTempDir::new("scanner_guards");
    let (_vdb, session, runtime, _sink) =
        setup_unlocked_node(dir.path(), "DevOS#Scanner!Phase1B2026").await;

    let scan_root = dir.path().join("user_docs");
    fs::create_dir_all(&scan_root).unwrap();

    // Arquivo legítimo
    let ok_file = scan_root.join("ata_2026.pdf");
    fs::write(&ok_file, b"conteudo legitimo").unwrap();

    // Arquivo com nome reservado Windows (quando o SO permitir criar — Unix)
    #[cfg(unix)]
    {
        fs::write(scan_root.join("NUL.txt"), b"reservado").unwrap();
        let outside = dir.path().join("fora.txt");
        fs::write(&outside, b"alvo-symlink").unwrap();
        let _ = std::os::unix::fs::symlink(&outside, scan_root.join("atalho_symlink.txt"));
    }

    // Cria subárvore mais profunda que MAX_SCAN_DEPTH (64)
    let mut deep = scan_root.clone();
    for i in 0..=(MAX_SCAN_DEPTH + 2) {
        deep = deep.join(format!("d{i}"));
    }
    fs::create_dir_all(&deep).unwrap();
    fs::write(deep.join("muito_fundo.txt"), b"acima do limite").unwrap();

    let roots = register_watched_roots_in_db(runtime.storage_db(), &[scan_root]).unwrap();
    assert_eq!(roots.len(), 1);

    let (report, cache) = scan_roots_blocking(
        runtime.storage_db(),
        &roots,
        MAX_SCAN_DEPTH,
        &CancellationToken::new(),
    )
    .unwrap();
    assert_eq!(report.roots_scanned, 1);
    assert!(
        report.skipped_max_depth >= 1,
        "Diretório além de MAX_SCAN_DEPTH (64) deve ser ignorado"
    );
    #[cfg(unix)]
    {
        assert!(report.skipped_reserved_names >= 1);
        assert!(report.skipped_symlinks >= 1);
    }
    assert_eq!(
        report.discovered_items.len(),
        1,
        "Apenas o arquivo legítimo deve aparecer em discovered_items"
    );
    assert_eq!(report.discovered_items[0].display_name, "ata_2026.pdf");
    assert_eq!(cache.len(), 1);

    // Também valida o fluxo IPC completo `storage_scan_roots` + `storage_import_discovered`
    let folder =
        storage_create_folder_inner(&runtime, &session, "Importados".to_string(), None).unwrap();
    let ipc_scan = storage_scan_roots_inner(&runtime, &session, Some(64))
        .await
        .unwrap();
    assert_eq!(ipc_scan.discovered_items.len(), 1);
    let ids = vec![ipc_scan.discovered_items[0].discovered_id.clone()];
    let import_resp =
        storage_import_discovered_inner(&runtime, &session, folder.id.clone(), ids).unwrap();
    assert!(!import_resp.cancelled && import_resp.job_id.is_some());

    // Aguarda importação concluir
    let deadline = tokio::time::Instant::now() + Duration::from_secs(10);
    while runtime.job_queue().active_workers_count() > 0 {
        assert!(tokio::time::Instant::now() < deadline);
        tokio::time::sleep(Duration::from_millis(15)).await;
    }

    let files = runtime
        .list_files(&session, ListFilesFilter::default())
        .await
        .unwrap();
    assert_eq!(files.total, 1);
    assert_eq!(
        files.items[0].visual_badge,
        CustodyVisualBadge::ImportedUnencrypted
    );
}

#[tokio::test]
async fn test_phase1b_catalog_ops_versions_favorites_move_overview_and_auto_repair() {
    let dir = TestTempDir::new("catalog_ops");
    let (_vdb, session, runtime, _sink) =
        setup_unlocked_node(dir.path(), "DevOS#CatalogOps!2026").await;

    let f_root =
        storage_create_folder_inner(&runtime, &session, "Contratos".to_string(), None).unwrap();
    let f_sub = storage_create_folder_inner(
        &runtime,
        &session,
        "2026".to_string(),
        Some(f_root.id.clone()),
    )
    .unwrap();
    let f_dest =
        storage_create_folder_inner(&runtime, &session, "Arquivo".to_string(), None).unwrap();

    // Não permite mover pasta para dentro de si mesma ou de seu descendente
    assert!(
        storage_move_items_inner(
            &runtime,
            &session,
            vec![],
            vec![f_root.id.clone()],
            f_sub.id.clone()
        )
        .is_err()
    );

    let lease = runtime.session().acquire_key_lease(&session).unwrap();
    let device_id = lease.writer_device_id().to_string();
    drop(lease);

    let v1_path = dir.path().join("estatuto_v1.pdf");
    let v2_path = dir.path().join("estatuto_v2.pdf");
    fs::write(&v1_path, b"PDF-ESTATUTO-V1").unwrap();
    fs::write(&v2_path, b"PDF-ESTATUTO-V2-MAIOR").unwrap();

    let obj_v1 = import_external_file_blocking(
        runtime.storage_db(),
        &device_id,
        &v1_path,
        &ImportTarget::NewFileInFolder {
            folder_id: f_sub.id.clone(),
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();

    let page = runtime
        .list_files(&session, ListFilesFilter::default())
        .await
        .unwrap();
    assert_eq!(page.total, 1);
    let file_id = page.items[0].file_id.clone();

    // Importa nova versão (v2)
    let _obj_v2 = import_external_file_blocking(
        runtime.storage_db(),
        &device_id,
        &v2_path,
        &ImportTarget::NewVersionOfFile {
            file_id: file_id.clone(),
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();

    // Favorito + Renomear + Mover
    let fav =
        storage_toggle_favorite_inner(&runtime, &session, "file".into(), file_id.clone(), true)
            .unwrap();
    assert!(fav.is_favorited);

    let ren = storage_rename_item_inner(
        &runtime,
        &session,
        "file".into(),
        file_id.clone(),
        "estatuto_oficial.pdf".into(),
    )
    .unwrap();
    assert_eq!(ren.new_name, "estatuto_oficial.pdf");

    let mv = storage_move_items_inner(
        &runtime,
        &session,
        vec![file_id.clone()],
        vec![],
        f_dest.id.clone(),
    )
    .unwrap();
    assert_eq!(mv.moved_files_count, 1);

    // Histórico de versões e poda mantendo apenas a v2
    let versions = storage_list_file_versions_inner(&runtime, &session, file_id.clone())
        .await
        .unwrap();
    assert_eq!(versions.len(), 2);
    assert_eq!(versions[0].version_number, 2);

    let pruned =
        storage_delete_old_versions_inner(&runtime, &session, file_id.clone(), Some(1)).unwrap();
    assert_eq!(pruned.deleted_versions_count, 1);
    assert_eq!(pruned.kept_version_number, 2);
    assert_eq!(pruned.tombstoned_objects_count, 1);

    // Auto-reparo preserva 100% dos blobs fisicamente referenciados (apenas v2 permanece referenciada após poda da v1)
    let repair = auto_repair_catalog_preserving_referenced_blobs(runtime.storage_db()).unwrap();
    assert_eq!(repair.preserved_referenced_blobs, 1);
    let obj_v1_blob = runtime
        .storage_db()
        .store_dir()
        .join("managed")
        .join(format!("{obj_v1}.bin"));
    assert!(obj_v1_blob.is_file());

    // Overview e série de atividade retornam valores reais (zero mocks)
    let ov = storage_get_overview_inner(&runtime, &session)
        .await
        .unwrap();
    assert_eq!(ov.total_files, 1);
    assert_eq!(ov.imported_unencrypted_count, 1);
    assert_eq!(ov.protected_local_count, 0);
    assert_eq!(ov.protected_synced_count, 0);

    let series = storage_get_activity_series_inner(&runtime, &session, "Anual".into())
        .await
        .unwrap();
    assert_eq!(series.period, "Anual");
    assert_eq!(series.buckets.len(), 1);
    assert_eq!(series.buckets[0].documents, 1);
}

#[tokio::test]
async fn test_phase1b_legacy_managed_pins_migration_and_path_b_guards() {
    let dir = TestTempDir::new("legacy_pins_path_b");
    let (_vdb, session, runtime, _sink) =
        setup_unlocked_node(dir.path(), "DevOS#LegacyPins!2026").await;

    // 1. Migração idempotente `managed-pins.json -> public_publications`
    let sample_pins = vec![ManagedPinRecord {
        cid: "QmPhase1BMigrationTest1234567890abcdef".to_string(),
        name: "ata_fundacao.pdf".to_string(),
        original_sha256: "0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
            .to_string(),
        size_bytes: 1024,
        pinned_at_utc: "2026-12-20T12:00:00Z".to_string(),
        pin_type: "recursive".to_string(),
        origin: "devos_upload".to_string(),
        repo_context: "devos_repo_dedicated".to_string(),
    }];

    let first_insert = runtime
        .migrate_legacy_managed_pins_now(&session, &sample_pins)
        .unwrap();
    let second_insert = runtime
        .migrate_legacy_managed_pins_now(&session, &sample_pins)
        .unwrap();
    assert_eq!(first_insert, 1);
    assert_eq!(
        second_insert, 0,
        "Migração deve ser estritamente idempotente"
    );

    let pubs = storage_list_public_publications_inner(&runtime, &session)
        .await
        .unwrap();
    assert_eq!(pubs.len(), 1);
    assert_eq!(pubs[0].origin, "legacy_managed_pins");

    // Node lê `public_publications` via `ipfs_list_managed_pins_with_storage_inner`
    let node_pins = ipfs_list_managed_pins_with_storage_inner(&session, Some(&runtime))
        .await
        .unwrap();
    assert!(
        node_pins
            .iter()
            .any(|p| p.cid == "QmPhase1BMigrationTest1234567890abcdef")
    );

    // 2. Fallback no Cockpit (`storage_runtime = None`) continua lendo managed-pins.json sem erro
    let legacy_dir = dir.path().join("legacy_ipfs");
    fs::create_dir_all(&legacy_dir).unwrap();
    crate::modules::ipfs::pinning::set_custom_catalog_dir(Some(legacy_dir));
    let cockpit_pins = ipfs_list_managed_pins_with_storage_inner(&session, None)
        .await
        .expect("Fallback Cockpit sem StorageRuntime deve funcionar");
    crate::modules::ipfs::pinning::set_custom_catalog_dir(None);
    let _ = cockpit_pins;

    // 3. Caminho B (`ipfs_publish_public(file_id)`) recusa no Cockpit, recusa `ENCRYPTED` e aceita cancelar no Node
    let folder =
        storage_create_folder_inner(&runtime, &session, "Publicar".to_string(), None).unwrap();
    let src = dir.path().join("edital_aberto.txt");
    fs::write(&src, b"edital publico").unwrap();
    let lease = runtime.session().acquire_key_lease(&session).unwrap();
    let device_id = lease.writer_device_id().to_string();
    drop(lease);
    import_external_file_blocking(
        runtime.storage_db(),
        &device_id,
        &src,
        &ImportTarget::NewFileInFolder {
            folder_id: folder.id.clone(),
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let files = runtime
        .list_files(&session, ListFilesFilter::default())
        .await
        .unwrap();
    let file_id = files.items[0].file_id.clone();

    let client = KuboClient::new().unwrap();
    let cancel_dlg = FakeDialogPort::new(None, None, false);

    // Sem StorageRuntime (Cockpit) -> recusa limpa
    let cockpit_err = ipfs_publish_public_with_dialog_and_storage_inner(
        &session,
        None,
        &cancel_dlg,
        &client,
        Some(file_id.clone()),
        true,
    )
    .await
    .expect_err("Cockpit não pode publicar por fileId do catálogo Node");
    assert!(cockpit_err.contains("DevOS Node"));

    // No Node com usuário recusando o modal irreversível -> cancelled: true
    let node_cancelled = ipfs_publish_public_with_dialog_and_storage_inner(
        &session,
        Some(&runtime),
        &cancel_dlg,
        &client,
        Some(file_id),
        true,
    )
    .await
    .unwrap();
    assert!(node_cancelled.cancelled && node_cancelled.publication.is_none());
}

#[tokio::test]
async fn test_phase1b_cooperative_worker_resume_after_lock_and_unlock() {
    let dir = TestTempDir::new("resume_unlock");
    let (vdb, session, runtime, _sink) =
        setup_unlocked_node(dir.path(), "DevOS#Resume!Unlock2026").await;

    let folder =
        storage_create_folder_inner(&runtime, &session, "Retomada".to_string(), None).unwrap();
    let f_path = dir.path().join("retomar_pos_lock.txt");
    fs::write(&f_path, b"conteudo para retomar").unwrap();

    // Pausa a fila, enfileira job e bloqueia a sessão via `lock_all_sessions`
    runtime.pause_queue(&session).unwrap();
    let _job_id = runtime
        .enqueue_import_files_paths(Arc::clone(&session), folder.id.clone(), vec![f_path])
        .unwrap();
    let _ = runtime
        .lock_all_sessions(&session, LockReason::Manual)
        .await;
    assert!(!session.is_unlocked());
    assert!(!runtime.storage_db().is_open());

    // Desbloqueia novamente e retoma fila
    let hdr = vdb.get_header_v2().unwrap().unwrap();
    let dek = hdr
        .unlock("DevOS#Resume!Unlock2026", "devos-desktop")
        .unwrap();
    let ep = session.current_epoch();
    session.unlock_with_dek(ep, Zeroizing::new(*dek)).unwrap();
    runtime
        .unlock_from_vault_session(Arc::clone(&session))
        .await
        .unwrap();
    runtime.resume_queue(Arc::clone(&session)).unwrap();

    let deadline = tokio::time::Instant::now() + Duration::from_secs(10);
    while runtime.job_queue().active_workers_count() > 0 {
        assert!(tokio::time::Instant::now() < deadline);
        tokio::time::sleep(Duration::from_millis(15)).await;
    }

    let files = runtime
        .list_files(&session, ListFilesFilter::default())
        .await
        .unwrap();
    assert_eq!(files.total, 1);
}
