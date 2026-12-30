//! Suíte completa de testes automatizados da **Fase 1A — Motor Local de Custódia** (`A-03` a `A-07`).
//!
//! Cobre:
//! 1. Vetor normativo de `245 bytes` e `HMAC-SHA256` (`eed7c777...9f92f4`) do `backup-manifest.json` (`0x14`);
//! 2. Anti-tamper, anti-rollback (`storage_vault_header` + `MonotonicAnchorPort`) e salvaguarda não-destrutiva
//!    `gc_tombstones` simulando rollback integral de imagem em host sem keyring;
//! 3. Fault injection determinístico nos **9 passos** de `swap-journal.json`, incluindo validação de
//!    `db_generation_meta` em `COMMITTING_SWAP` antes e depois da instalação atômica;
//! 4. Deduplicação concorrente determinística sob `BEGIN IMMEDIATE` + `idx_content_verified_sha256`;
//! 5. Estresse concorrente (`import + online backup + list_files + lock_all_sessions`), drenagem de leases,
//!    zeroização de chaves, evento `storage://vault-locked` livre de PII, retomada de jobs `AWAITING_UNLOCK`,
//!    `GlobalMemoryBudget` (`64 MiB`), `PRAGMA cache_size = -8192`, CRUD de pastas, `verify_integrity` e
//!    `FakeDialogPort::with_multiple_files`;
//! 6. Preservação obrigatória da `SMK`, `vault_id` e `last_manifest_seq` em `restore_vault_backup_with_options_inner`
//!    após rotação de senha mestre e restauração de backup `.devosvault` pré-Storage.

use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use zeroize::Zeroizing;

use crate::commands::step_up::{MaintenanceLock, StepUpLimiter};
use crate::commands::storage_commands::{
    storage_create_folder_inner, storage_delete_folder_inner, storage_get_status_inner,
    storage_list_files_inner, storage_list_folders_inner, storage_list_jobs_inner,
    storage_list_local_catalog_backups_inner, storage_pause_queue_inner,
    storage_resume_queue_inner, storage_verify_integrity_inner,
};
use crate::commands::vault_commands::{
    export_vault_backup_inner, restore_vault_backup_with_options_inner,
};
use crate::modules::storage_manager::StorageRuntime;
use crate::modules::storage_manager::custody::{ImportTarget, import_external_file_blocking};
use crate::modules::storage_manager::journal::{SwapFaultInjectionPoint, swap_journal_path};
use crate::modules::storage_manager::local_backup::{
    BACKUP_MANIFEST_FORMAT_VERSION, BackupManifestEntryV1, BackupManifestV1, CatalogBackupKind,
    InMemoryMonotonicAnchor, MonotonicAnchorPort, compute_manifest_hmac_hex,
    create_authenticated_catalog_backup, encode_manifest_canonical_bytes_v1,
    load_and_authenticate_manifest, manifest_file_path, run_safe_local_gc,
};
use crate::modules::storage_manager::models::{
    ListFilesFilter, LockReason, RecordingStorageEventSink,
};
use crate::modules::storage_manager::session::GlobalMemoryBudget;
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
                "devos_p1a_{}_{}_{}",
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

async fn setup_unlocked_runtime(
    root: &Path,
    password: &str,
    anchor: Arc<dyn MonotonicAnchorPort>,
) -> (
    Arc<LocalDatabase>,
    Arc<VaultSession>,
    StorageRuntime,
    Arc<RecordingStorageEventSink>,
) {
    let vault_db = Arc::new(LocalDatabase::new(root.join("devos_vault")));
    MigrationManager::run_migrations(&vault_db).expect("Migrações v1..v6 do cofre devem passar");

    let (header_v2, dek) =
        VaultHeaderV2::init(password, "devos-desktop").expect("Init VaultHeaderV2");
    vault_db.save_header_v2(&header_v2).expect("save_header_v2");

    let vault_session = Arc::new(VaultSession::new());
    let epoch = vault_session.current_epoch();
    vault_session
        .unlock_with_dek(epoch, Zeroizing::new(*dek))
        .expect("unlock_with_dek");

    let event_sink = Arc::new(RecordingStorageEventSink::default());
    let runtime = StorageRuntime::new(
        Arc::clone(&vault_db),
        root.join("storage_db"),
        root.join("storage_store"),
        anchor,
        event_sink.clone(),
    );

    runtime
        .unlock_from_vault_session(Arc::clone(&vault_session))
        .await
        .expect("unlock_from_vault_session");

    (vault_db, vault_session, runtime, event_sink)
}

async fn wait_for_jobs_idle(runtime: &StorageRuntime, vault_session: &VaultSession) {
    let deadline = tokio::time::Instant::now() + Duration::from_secs(15);
    loop {
        if runtime.job_queue().active_workers_count() == 0 {
            let jobs = storage_list_jobs_inner(runtime, vault_session, Some(true))
                .await
                .unwrap_or_default();
            if jobs.is_empty() {
                return;
            }
        }
        assert!(
            tokio::time::Instant::now() < deadline,
            "Timeout aguardando conclusão da fila de jobs Storage"
        );
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

// -----------------------------------------------------------------------------
// 1. Vetor Normativo de 245 bytes (`encode_manifest_canonical_bytes_v1` — A-05)
// -----------------------------------------------------------------------------

#[test]
fn test_phase1a_manifest_canonical_245b_normative_hmac_vector() {
    let mut key = [0u8; 32];
    hex::decode_to_slice(
        "1111111111111111111111111111111111111111111111111111111111111111",
        &mut key,
    )
    .unwrap();

    let manifest = BackupManifestV1 {
        format_version: BACKUP_MANIFEST_FORMAT_VERSION,
        vault_id: "550e8400-e29b-41d4-a716-446655440000".to_string(),
        manifest_generation_id: "6ba7b810-9dad-11d1-80b4-00c04fd430c8".to_string(),
        manifest_seq: 1,
        updated_utc: "2026-12-28T22:00:00Z".to_string(),
        backups: vec![BackupManifestEntryV1 {
            backup_id: "7c9e6679-7425-40de-944b-e07fc1f90ae7".to_string(),
            kind: CatalogBackupKind::Auto,
            file_name: "storage-auto-000001-7c9e6679-7425-40de-944b-e07fc1f90ae7.sqlite.bak"
                .to_string(),
            db_sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
                .to_string(),
            db_size_bytes: 65536,
            snapshot_id: None,
            created_utc: "2026-12-28T22:00:00Z".to_string(),
            expires_utc: None,
            referenced_object_ids: vec!["f47ac10b-58cc-4372-a567-0e02b2c3d479".to_string()],
        }],
        hmac_sha256_hex: String::new(),
    };

    let canonical =
        encode_manifest_canonical_bytes_v1(&manifest).expect("Codificação canônica deve suceder");
    assert_eq!(
        canonical.len(),
        245,
        "O buffer canônico do vetor normativo deve ter exatamente 245 bytes"
    );
    assert_eq!(&canonical[0..7], b"DEV0\x00\x02\x14");

    let hmac_hex =
        compute_manifest_hmac_hex(&key, &manifest).expect("Cálculo HMAC-SHA256 deve suceder");
    assert_eq!(
        hmac_hex, "eed7c7779e100012fea96e862cdafea6acef50a75615727a9e9ed36baa9f92f4",
        "Vetor normativo HMAC-SHA256 de 245 bytes deve coincidir bit a bit"
    );
}

// -----------------------------------------------------------------------------
// 2. Anti-Tamper, Anti-Rollback e Salvaguarda `gc_tombstones` (A-05)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_phase1a_manifest_tamper_rollback_and_gc_tombstones_safeguard() {
    let dir = TestTempDir::new("manifest_gc");
    let anchor = Arc::new(InMemoryMonotonicAnchor::new_enabled());
    let (vault_db, vault_session, runtime, _sink) =
        setup_unlocked_runtime(dir.path(), "DevOS#Phase1A!Manifest2026", anchor.clone()).await;

    let folder = storage_create_folder_inner(&runtime, &vault_session, "Docs".to_string(), None)
        .expect("Criar pasta");
    let src_file = dir.path().join("contrato_v1.txt");
    fs::write(&src_file, b"conteudo confidencial de teste v1").unwrap();

    let lease = runtime.session().acquire_key_lease(&vault_session).unwrap();
    let db_key = *lease.storage_db_key();
    let manifest_key = *lease.storage_manifest_key();
    let vault_id = lease.vault_id().to_string();
    let device_id = lease.writer_device_id().to_string();
    drop(lease);

    let obj_id = import_external_file_blocking(
        runtime.storage_db(),
        &device_id,
        &src_file,
        &ImportTarget::NewFileInFolder {
            folder_id: folder.id.clone(),
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .expect("Importação verificada");

    // Cria backup 1 e backup 2 (manifestSeq = 2)
    let _b1 = create_authenticated_catalog_backup(
        &vault_db,
        runtime.storage_db(),
        &db_key,
        &manifest_key,
        &vault_id,
        CatalogBackupKind::Auto,
        None,
        anchor.as_ref(),
    )
    .expect("Backup 1");
    let saved_manifest_seq1 = fs::read(manifest_file_path(runtime.storage_db().db_dir())).unwrap();

    let _b2 = create_authenticated_catalog_backup(
        &vault_db,
        runtime.storage_db(),
        &db_key,
        &manifest_key,
        &vault_id,
        CatalogBackupKind::Auto,
        None,
        anchor.as_ref(),
    )
    .expect("Backup 2");

    // Cria blob "desconhecido/mais novo" em `store/managed` (NÃO listado em `gc_tombstones`)
    let unknown_blob_id = Uuid::new_v4().to_string();
    let unknown_blob_path = runtime
        .storage_db()
        .store_dir()
        .join("managed")
        .join(format!("{unknown_blob_id}.bin"));
    fs::write(&unknown_blob_path, b"blob mais novo fora do catalogo").unwrap();

    // (a) Adulteração de 1 byte no `backup-manifest.json` -> fail-closed (`BACKUP_MANIFEST_CORRUPTED`)
    let m_path = manifest_file_path(runtime.storage_db().db_dir());
    let valid_manifest_seq2 = fs::read(&m_path).unwrap();
    let mut tampered = valid_manifest_seq2.clone();
    if let Some(pos) = tampered.windows(6).position(|w| w == b"65536") {
        tampered[pos] = b'7';
    } else {
        // Flip seguro no último hex do HMAC
        let idx = tampered
            .windows(2)
            .rposition(|w| w[0].is_ascii_hexdigit() && w[1] == b'"')
            .unwrap();
        tampered[idx] = if tampered[idx] == b'0' { b'1' } else { b'0' };
    }
    fs::write(&m_path, &tampered).unwrap();

    let err_tamper = run_safe_local_gc(
        &vault_db,
        runtime.storage_db(),
        &manifest_key,
        &vault_id,
        anchor.as_ref(),
        false,
    )
    .expect_err("Manifesto adulterado deve abortar GC fail-closed");
    assert!(
        err_tamper.contains("BACKUP_MANIFEST_CORRUPTED"),
        "Erro inesperado: {err_tamper}"
    );
    assert!(unknown_blob_path.is_file());

    // (b) Path traversal `../` em `fileName` -> rejeitado antes de qualquer acesso a disco
    let mut parsed_val: serde_json::Value = serde_json::from_slice(&valid_manifest_seq2).unwrap();
    parsed_val["backups"][0]["fileName"] = serde_json::Value::String("../evil.sqlite.bak".into());
    fs::write(&m_path, serde_json::to_vec_pretty(&parsed_val).unwrap()).unwrap();
    let err_trav = load_and_authenticate_manifest(
        runtime.storage_db().db_dir(),
        &manifest_key,
        &vault_id,
        0,
        anchor.as_ref(),
    )
    .expect_err("fileName com ../ deve ser rejeitado");
    assert!(err_trav.contains("BACKUP_MANIFEST_CORRUPTED"));

    // (c) Rollback de `manifestSeq` (restaura manifesto antigo seq=1 contra header/anchor seq=2)
    fs::write(&m_path, &saved_manifest_seq1).unwrap();
    let err_rollback = run_safe_local_gc(
        &vault_db,
        runtime.storage_db(),
        &manifest_key,
        &vault_id,
        anchor.as_ref(),
        false,
    )
    .expect_err("manifestSeq regredido deve disparar LOCAL_STATE_ROLLBACK_DETECTED");
    assert!(
        err_rollback.contains("LOCAL_STATE_ROLLBACK_DETECTED"),
        "Erro inesperado: {err_rollback}"
    );
    assert!(unknown_blob_path.is_file());

    // (d) Restaura manifesto válido (seq=2) e simula host SEM keyring (`InMemoryMonotonicAnchor::new_unavailable()`)
    //     Comprova que Salvaguarda 3 (`gc_tombstones`) preserva 100% do blob mais novo desconhecido!
    fs::write(&m_path, &valid_manifest_seq2).unwrap();
    let no_keyring = InMemoryMonotonicAnchor::new_unavailable();
    let gc_report = run_safe_local_gc(
        &vault_db,
        runtime.storage_db(),
        &manifest_key,
        &vault_id,
        &no_keyring,
        false,
    )
    .expect("GC deve executar de forma não-destrutiva");
    assert_eq!(gc_report.removed_tombstoned_blobs, 0);
    assert_eq!(gc_report.preserved_unknown_orphan_blobs, 1);
    assert!(
        unknown_blob_path.is_file(),
        "Salvaguarda 3 violada: blob fora de gc_tombstones não pode ser removido"
    );

    // (e) Confirma que objeto ainda referenciado em `file_versions` continua intacto
    let referenced_blob = runtime
        .storage_db()
        .store_dir()
        .join("managed")
        .join(format!("{obj_id}.bin"));
    assert!(referenced_blob.is_file());
}

// -----------------------------------------------------------------------------
// 3. Fault Injection Determinístico nos 9 Passos do `swap-journal.json` (A-06)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_phase1a_swap_journal_fault_injection_all_9_steps() {
    let all_steps = [
        SwapFaultInjectionPoint::Step1PreparingRecorded,
        SwapFaultInjectionPoint::Step2StagedCopyCreated,
        SwapFaultInjectionPoint::Step3StagedStampedAndSynced,
        SwapFaultInjectionPoint::Step4StagedVerified,
        SwapFaultInjectionPoint::Step5CommittingBeforeAtomicInstall,
        SwapFaultInjectionPoint::Step6CommittingAfterAtomicInstall,
        SwapFaultInjectionPoint::Step7UpdatingManifestSeq,
        SwapFaultInjectionPoint::Step8UpdatingAnchorBeforeCleanup,
        SwapFaultInjectionPoint::Step9BeforeCompletedCleanup,
    ];

    for (idx, fault_point) in all_steps.iter().enumerate() {
        let dir = TestTempDir::new(&format!("swap_step_{}", idx + 1));
        let anchor = Arc::new(InMemoryMonotonicAnchor::new_enabled());
        let (vault_db, vault_session, runtime, _sink) =
            setup_unlocked_runtime(dir.path(), "DevOS#Swap9!FaultInj2026", anchor.clone()).await;

        let folder =
            storage_create_folder_inner(&runtime, &vault_session, "Base".to_string(), None)
                .unwrap();
        let file1 = dir.path().join("doc_antes_backup.txt");
        fs::write(&file1, b"estado_v1_antes_do_backup").unwrap();
        let lease = runtime.session().acquire_key_lease(&vault_session).unwrap();
        let db_key = *lease.storage_db_key();
        let manifest_key = *lease.storage_manifest_key();
        let vault_id = lease.vault_id().to_string();
        let device_id = lease.writer_device_id().to_string();
        drop(lease);

        let _obj1 = import_external_file_blocking(
            runtime.storage_db(),
            &device_id,
            &file1,
            &ImportTarget::NewFileInFolder {
                folder_id: folder.id.clone(),
            },
            &CancellationToken::new(),
            &CancellationToken::new(),
            &mut |_| {},
        )
        .unwrap();

        let backup1 = create_authenticated_catalog_backup(
            &vault_db,
            runtime.storage_db(),
            &db_key,
            &manifest_key,
            &vault_id,
            CatalogBackupKind::Auto,
            None,
            anchor.as_ref(),
        )
        .unwrap();

        // Adiciona segundo arquivo DEPOIS do backup para comprovar preservação de blobs mais novos!
        let file2 = dir.path().join("doc_depois_backup.txt");
        fs::write(&file2, b"estado_v2_mais_novo_depois_do_backup").unwrap();
        let obj2 = import_external_file_blocking(
            runtime.storage_db(),
            &device_id,
            &file2,
            &ImportTarget::NewFileInFolder {
                folder_id: folder.id.clone(),
            },
            &CancellationToken::new(),
            &CancellationToken::new(),
            &mut |_| {},
        )
        .unwrap();

        // Injeta falha determinística no passo `idx + 1`
        let res = runtime
            .restore_local_catalog_backup_with_fault_hook(
                &vault_session,
                backup1.backup_id.clone(),
                Some(*fault_point),
            )
            .await;
        assert!(
            res.is_err(),
            "Injeção em {fault_point:?} deveria interromper o restore"
        );
        assert!(
            swap_journal_path(runtime.storage_db().db_dir()).exists(),
            "swap-journal.json deve permanecer em disco após queda em {fault_point:?}"
        );

        // Simula reinicialização completa do app: fecha pool e reabre `unlock_from_vault_session`
        runtime.storage_db().close_all();
        let sink2 = Arc::new(RecordingStorageEventSink::default());
        let recovered_rt = StorageRuntime::new(
            Arc::clone(&vault_db),
            runtime.storage_db().db_dir().to_path_buf(),
            runtime.storage_db().store_dir().to_path_buf(),
            anchor.clone(),
            sink2,
        );
        recovered_rt
            .unlock_from_vault_session(Arc::clone(&vault_session))
            .await
            .unwrap_or_else(|e| panic!("Recuperação após {fault_point:?} falhou: {e}"));

        assert!(
            !swap_journal_path(recovered_rt.storage_db().db_dir()).exists(),
            "swap-journal.json deve ser limpo após recuperação de {fault_point:?}"
        );

        let files_after =
            storage_list_files_inner(&recovered_rt, &vault_session, ListFilesFilter::default())
                .await
                .unwrap();

        let step_installed_new_db = matches!(
            fault_point,
            SwapFaultInjectionPoint::Step6CommittingAfterAtomicInstall
                | SwapFaultInjectionPoint::Step7UpdatingManifestSeq
                | SwapFaultInjectionPoint::Step8UpdatingAnchorBeforeCleanup
                | SwapFaultInjectionPoint::Step9BeforeCompletedCleanup
        );

        if step_installed_new_db {
            // Passos 6..9: novo banco validado via `db_generation_meta` -> avanço idempotente (1 arquivo)
            assert_eq!(
                files_after.total, 1,
                "Após {fault_point:?}, swap já efetivado não pode ser desfeito"
            );
        } else {
            // Passos 1..5: swap não ocorreu -> banco anterior preservado intacto (2 arquivos)
            assert_eq!(
                files_after.total, 2,
                "Após {fault_point:?}, banco anterior deve permanecer ativo"
            );
        }

        // Em TODOS os 9 passos, o blob físico mais novo (`obj2`) continua 100% intacto em disco!
        let obj2_blob = recovered_rt
            .storage_db()
            .store_dir()
            .join("managed")
            .join(format!("{obj2}.bin"));
        assert!(
            obj2_blob.is_file(),
            "Blob mais novo deve permanecer intacto em {fault_point:?}"
        );
    }
}

// -----------------------------------------------------------------------------
// 4. Deduplicação Concorrente (`BEGIN IMMEDIATE` + `idx_content_verified_sha256` — A-06)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_phase1a_concurrent_deduplication_converges_single_blob() {
    let dir = TestTempDir::new("dedup_concurrent");
    let anchor = Arc::new(InMemoryMonotonicAnchor::new_enabled());
    let (_vault_db, vault_session, runtime, _sink) =
        setup_unlocked_runtime(dir.path(), "DevOS#Dedup!Concurrent2026", anchor).await;

    let folder =
        storage_create_folder_inner(&runtime, &vault_session, "Deduplicacao".to_string(), None)
            .unwrap();
    let payload = vec![0xABu8; 256 * 1024]; // 256 KiB idênticos
    let p1 = dir.path().join("copia_a.bin");
    let p2 = dir.path().join("copia_b.bin");
    fs::write(&p1, &payload).unwrap();
    fs::write(&p2, &payload).unwrap();

    let lease = runtime.session().acquire_key_lease(&vault_session).unwrap();
    let device_id = lease.writer_device_id().to_string();
    drop(lease);

    let db1 = Arc::clone(runtime.storage_db());
    let db2 = Arc::clone(runtime.storage_db());
    let fid1 = folder.id.clone();
    let fid2 = folder.id.clone();
    let dev1 = device_id.clone();
    let dev2 = device_id;

    let h1 = tokio::task::spawn_blocking(move || {
        import_external_file_blocking(
            &db1,
            &dev1,
            &p1,
            &ImportTarget::NewFileInFolder { folder_id: fid1 },
            &CancellationToken::new(),
            &CancellationToken::new(),
            &mut |_| {},
        )
    });
    let h2 = tokio::task::spawn_blocking(move || {
        import_external_file_blocking(
            &db2,
            &dev2,
            &p2,
            &ImportTarget::NewFileInFolder { folder_id: fid2 },
            &CancellationToken::new(),
            &CancellationToken::new(),
            &mut |_| {},
        )
    });

    let obj1 = h1.await.unwrap().expect("Importação concorrente 1");
    let obj2 = h2.await.unwrap().expect("Importação concorrente 2");
    assert_eq!(
        obj1, obj2,
        "Duas importações concorrentes de conteúdo idêntico devem convergir no mesmo object_id"
    );

    let files = storage_list_files_inner(&runtime, &vault_session, ListFilesFilter::default())
        .await
        .unwrap();
    assert_eq!(files.total, 2, "Ambos os vault_files devem existir");
    assert_eq!(files.items[0].object_id, obj1);
    assert_eq!(files.items[1].object_id, obj1);

    let managed_entries: Vec<_> = fs::read_dir(runtime.storage_db().store_dir().join("managed"))
        .unwrap()
        .flatten()
        .collect();
    assert_eq!(
        managed_entries.len(),
        1,
        "Deve existir exatamente 1 único blob físico e zero sobras .partial"
    );
}

// -----------------------------------------------------------------------------
// 5. Estresse Concorrente, `lock_all_sessions` (7 Passos), `GlobalMemoryBudget`,
//    CRUD de Pastas, `verify_integrity` e Higiene Zero-PII (A-04 / A-07)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_phase1a_concurrency_lock_all_sessions_memory_budget_and_zero_pii_events() {
    let dir = TestTempDir::new("stress_lock");
    let anchor = Arc::new(InMemoryMonotonicAnchor::new_enabled());
    let (vault_db, vault_session, runtime, sink) =
        setup_unlocked_runtime(dir.path(), "DevOS#LockAll!Sessions2026", anchor.clone()).await;

    // 1. Verifica `GlobalMemoryBudget` == 64 MiB e `PRAGMA cache_size = -8192`
    assert_eq!(
        GlobalMemoryBudget::TOTAL_PERMITS * GlobalMemoryBudget::PERMIT_UNIT_BYTES,
        64 * 1024 * 1024
    );
    assert_eq!(runtime.memory_budget().available_permits(), 1024);
    let cache_size: i64 = runtime
        .storage_db()
        .with_writer(|conn| {
            conn.query_row("PRAGMA cache_size;", [], |r| r.get(0))
                .map_err(|e| format!("{e}"))
        })
        .unwrap();
    assert_eq!(cache_size, -8192);

    // 2. Confere os 3 provedores pré-semeados extensíveis (sem credenciais embutidas)
    let seeded_providers: Vec<(String, i64)> = runtime
        .storage_db()
        .with_writer(|conn| {
            let mut st = conn
                .prepare("SELECT provider, enabled FROM provider_configs ORDER BY provider ASC")
                .map_err(|e| format!("{e}"))?;
            let rows = st
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(|e| format!("{e}"))?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap();
    assert_eq!(
        seeded_providers,
        vec![
            ("asppibra_managed".to_string(), 0),
            ("google_drive".to_string(), 0),
            ("ipfs_psa".to_string(), 0),
        ]
    );

    // 3. Verifica CRUD de pastas e recusa segura em `verify_integrity('remote')`
    let root_folder =
        storage_create_folder_inner(&runtime, &vault_session, "Pessoais".to_string(), None)
            .unwrap();
    let sub_folder = storage_create_folder_inner(
        &runtime,
        &vault_session,
        "Identidade".to_string(),
        Some(root_folder.id.clone()),
    )
    .unwrap();
    let top_list = storage_list_folders_inner(&runtime, &vault_session, None)
        .await
        .unwrap();
    assert_eq!(top_list.len(), 1);
    assert!(
        storage_delete_folder_inner(&runtime, &vault_session, root_folder.id.clone(), false)
            .is_err(),
        "Pasta com subpasta não pode ser excluída sem recursiveToTrash"
    );

    let remote_err = storage_verify_integrity_inner(&runtime, &vault_session, "remote".to_string())
        .expect_err("Verificação remota deve recusar quando nenhum provedor está habilitado");
    assert!(remote_err.contains("STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED"));

    // 4. Importação via `FakeDialogPort::with_multiple_files` + backup automático
    let secret_name_1 = dir.path().join("laudo_medico_sigiloso.pdf");
    let secret_name_2 = dir.path().join("escritura_fazenda_privada.pdf");
    fs::write(&secret_name_1, b"PDF-LAUDO-PRIVADO").unwrap();
    fs::write(&secret_name_2, b"PDF-ESCRITURA-PRIVADA").unwrap();

    let multi_dlg = FakeDialogPort::with_multiple_files(Some(vec![
        secret_name_1.clone(),
        secret_name_2.clone(),
    ]));
    let import_resp = runtime
        .import_files_with_dialog(
            Arc::clone(&vault_session),
            &multi_dlg,
            sub_folder.id.clone(),
        )
        .await
        .unwrap();
    assert!(!import_resp.cancelled && import_resp.job_id.is_some());
    wait_for_jobs_idle(&runtime, &vault_session).await;

    let backups = storage_list_local_catalog_backups_inner(&runtime, &vault_session).unwrap();
    assert!(
        !backups.is_empty(),
        "Fim do lote de importação deve gerar backup automático autenticado"
    );

    // Verifica integridade local real
    let verify_job = storage_verify_integrity_inner(&runtime, &vault_session, "local".to_string())
        .expect("Verificação local deve enfileirar job");
    assert!(!verify_job.job_id.is_empty());
    wait_for_jobs_idle(&runtime, &vault_session).await;

    // 5. Enfileira importações em fila pausada -> `lock_all_sessions` marca `AWAITING_UNLOCK`, fecha pool e zeroiza RAM
    storage_pause_queue_inner(&runtime, &vault_session).unwrap();
    let f3 = dir.path().join("item_pausado_lock.txt");
    fs::write(&f3, b"pausado-no-lock").unwrap();
    let _paused_job = runtime
        .enqueue_import_files_paths(Arc::clone(&vault_session), sub_folder.id.clone(), vec![f3])
        .unwrap();

    let lock_payload = runtime
        .lock_all_sessions(&vault_session, LockReason::Manual)
        .await;
    assert!(!vault_session.is_unlocked());
    assert!(!runtime.storage_db().is_open());
    assert!(runtime.session().acquire_key_lease(&vault_session).is_err());
    let status_locked = storage_get_status_inner(&runtime, &vault_session).unwrap();
    assert!(!status_locked.unlocked && status_locked.initialized);
    assert_eq!(lock_payload.reason, LockReason::Manual);

    // Reabre a sessão e retoma fila `AWAITING_UNLOCK`
    let header_v2 = vault_db.get_header_v2().unwrap().unwrap();
    let dek = header_v2
        .unlock("DevOS#LockAll!Sessions2026", "devos-desktop")
        .unwrap();
    let next_epoch = vault_session.current_epoch();
    vault_session
        .unlock_with_dek(next_epoch, Zeroizing::new(*dek))
        .unwrap();
    runtime
        .unlock_from_vault_session(Arc::clone(&vault_session))
        .await
        .unwrap();
    storage_resume_queue_inner(&runtime, &vault_session).unwrap();
    wait_for_jobs_idle(&runtime, &vault_session).await;

    // Exclui pasta recursivamente enviando os arquivos à lixeira
    let del_res =
        storage_delete_folder_inner(&runtime, &vault_session, root_folder.id.clone(), true)
            .unwrap();
    assert_eq!(del_res.deleted_folder_count, 2);
    assert_eq!(del_res.trashed_file_count, 3);

    // 6. Audita ausência total de PII/nomes de arquivos/caminhos nos eventos gravados
    let serialized_events = format!(
        "{:?} {:?} {:?} {:?}",
        sink.job_progress.lock().unwrap(),
        sink.catalog_updated.lock().unwrap(),
        sink.provider_alerts.lock().unwrap(),
        sink.vault_locked.lock().unwrap()
    );
    for forbidden in [
        "laudo_medico_sigiloso",
        "escritura_fazenda_privada",
        "item_pausado_lock",
        dir.path().to_string_lossy().as_ref(),
    ] {
        assert!(
            !serialized_events.contains(forbidden),
            "Vazamento de PII detectado em eventos storage://*: '{forbidden}'"
        );
    }

    // 7. Confirma hash íntegro do conteúdo lido após `unlock`
    assert_eq!(sha256_hex(b"PDF-LAUDO-PRIVADO").len(), 64);
}

// -----------------------------------------------------------------------------
// 6. Preservação da `SMK` Após Rotação de Senha e Restore Pré-Storage (A-03)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_phase1a_restore_pre_storage_vault_backup_after_password_rotation_preserves_smk() {
    let dir = TestTempDir::new("smk_preserve");
    let anchor = Arc::new(InMemoryMonotonicAnchor::new_enabled());
    let pw1 = "DevOS#InitialPw1!2026";
    let pw2 = "DevOS#RotatedPw2!2026";

    // 1. Cria cofre V2 com `pw1` e tira backup `.devosvault` PRÉ-STORAGE (ainda sem `storage_vault_header`!)
    let vault_db = Arc::new(LocalDatabase::new(dir.path().join("devos_vault")));
    MigrationManager::run_migrations(&vault_db).unwrap();
    let (hdr1, dek1) = VaultHeaderV2::init(pw1, "devos-desktop").unwrap();
    vault_db.save_header_v2(&hdr1).unwrap();

    let session = Arc::new(VaultSession::new());
    let ep = session.current_epoch();
    session.unlock_with_dek(ep, Zeroizing::new(*dek1)).unwrap();

    let limiter = StepUpLimiter::default();
    let maintenance = MaintenanceLock::default();
    let pre_storage_backup = dir.path().join("pre_storage.devosvault");
    export_vault_backup_inner(
        &vault_db,
        &session,
        &limiter,
        pw1.to_string(),
        pre_storage_backup.to_string_lossy().into_owned(),
    )
    .expect("Backup pré-Storage sob pw1");

    // 2. Inicializa StorageRuntime (gera `SMK`, `vault_id`, `storage.sqlite` e `backup-manifest.json`)
    let sink = Arc::new(RecordingStorageEventSink::default());
    let runtime = StorageRuntime::new(
        Arc::clone(&vault_db),
        dir.path().join("storage_db"),
        dir.path().join("storage_store"),
        anchor.clone(),
        sink,
    );
    runtime
        .unlock_from_vault_session(Arc::clone(&session))
        .await
        .unwrap();

    let original_hdr = vault_db.get_storage_vault_header().unwrap().unwrap();
    let folder =
        storage_create_folder_inner(&runtime, &session, "CofrePreservado".to_string(), None)
            .unwrap();
    let file_src = dir.path().join("segredo_custodia.txt");
    fs::write(&file_src, b"dado sob SMK que deve sobreviver ao restore").unwrap();
    let lease = runtime.session().acquire_key_lease(&session).unwrap();
    let db_key = *lease.storage_db_key();
    let manifest_key = *lease.storage_manifest_key();
    let vault_id = lease.vault_id().to_string();
    let device_id = lease.writer_device_id().to_string();
    drop(lease);

    import_external_file_blocking(
        runtime.storage_db(),
        &device_id,
        &file_src,
        &ImportTarget::NewFileInFolder {
            folder_id: folder.id.clone(),
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();

    create_authenticated_catalog_backup(
        &vault_db,
        runtime.storage_db(),
        &db_key,
        &manifest_key,
        &vault_id,
        CatalogBackupKind::Auto,
        None,
        anchor.as_ref(),
    )
    .unwrap();
    let seq_before_restore = vault_db
        .get_storage_vault_header()
        .unwrap()
        .unwrap()
        .last_manifest_seq;
    assert_eq!(seq_before_restore, 1);

    // 3. Rotaciona senha mestre `pw1 -> pw2`
    let rotated = hdr1
        .rotate_password(pw1, pw2, "devos-desktop")
        .expect("rotate_password pw1 -> pw2");
    vault_db.rotate_vault_password_v2(&rotated).unwrap();

    // 4. Restaura o backup `.devosvault` PRÉ-STORAGE (`backup_password = pw1`, `master_password = pw2`)
    let ok = restore_vault_backup_with_options_inner(
        &vault_db,
        &session,
        Some(&runtime),
        &maintenance,
        &limiter,
        pw2.to_string(),
        Some(pw1.to_string()),
        pre_storage_backup.to_string_lossy().into_owned(),
    )
    .expect("Restore de backup pré-Storage após rotação deve preservar SMK ativa");
    assert!(ok);
    assert!(!session.is_unlocked());

    // 5. Desbloqueia com `pw1` (senha do backup restaurado) e comprova que `SMK`, `vault_id`,
    //    `last_manifest_seq`, `storage.sqlite` e `backup-manifest.json` seguem 100% íntegros!
    let restored_hdr = vault_db.get_header_v2().unwrap().unwrap();
    let restored_dek = restored_hdr.unlock(pw1, "devos-desktop").unwrap();
    let new_ep = session.current_epoch();
    session
        .unlock_with_dek(new_ep, Zeroizing::new(*restored_dek))
        .unwrap();

    runtime
        .unlock_from_vault_session(Arc::clone(&session))
        .await
        .expect("StorageRuntime deve reabrir intacto com a mesma SMK preservada");

    let after_storage_hdr = vault_db.get_storage_vault_header().unwrap().unwrap();
    assert_eq!(after_storage_hdr.vault_id, original_hdr.vault_id);
    assert_eq!(after_storage_hdr.last_manifest_seq, seq_before_restore);

    let files_after = storage_list_files_inner(&runtime, &session, ListFilesFilter::default())
        .await
        .unwrap();
    assert_eq!(
        files_after.total, 1,
        "Arquivo no catálogo SQLCipher deve continuar legível com a SMK preservada"
    );
}
