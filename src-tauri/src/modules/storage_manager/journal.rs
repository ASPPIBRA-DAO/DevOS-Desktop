//! Protocolo transacional multi-arquivo e recuperação pós-queda em 9 passos (`operation_journal` +
//! `swap-journal.json` validando `db_generation_meta` em `COMMITTING_SWAP` — Seção 8.2).

use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::modules::storage_manager::local_backup::{
    BackupManifestV1, CatalogBackupKind, MonotonicAnchorPort, backups_dir_path,
    count_newer_orphan_blobs, create_authenticated_catalog_backup, load_and_authenticate_manifest,
    validate_backup_file_name,
};
use crate::modules::storage_manager::models::RestoreLocalCatalogBackupResult;
use crate::shared::fs_atomic::{
    atomic_replace_file, set_private_file_permissions, write_atomic_private_bytes,
};
use crate::storage::LocalDatabase;
use crate::storage::storage_database::{DbGenerationMeta, StorageDatabase};
use crate::storage::storage_migrations::STORAGE_SCHEMA_VERSION;

/// Pontos de injeção determinística de falhas nos 9 passos do protocolo de swap de banco (para testes `A-06`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SwapFaultInjectionPoint {
    Step1PreparingRecorded,
    Step2StagedCopyCreated,
    Step3StagedStampedAndSynced,
    Step4StagedVerified,
    Step5CommittingBeforeAtomicInstall,
    Step6CommittingAfterAtomicInstall,
    Step7UpdatingManifestSeq,
    Step8UpdatingAnchorBeforeCleanup,
    Step9BeforeCompletedCleanup,
}

/// Sentinela externa `<app_data_dir>/db/swap-journal.json` usada quando o próprio `storage.sqlite` é substituído.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SwapJournalRecord {
    pub op_id: String,
    pub phase_state: String,
    pub step: u8,
    pub prev_db_archive_path: String,
    pub prev_db_sha256: String,
    pub staged_db_path: String,
    pub expected_new_db_sha256: Option<String>,
    pub expected_vault_id: String,
    pub expected_manifest_seq: u64,
    pub expected_schema_version: u32,
    pub pre_restore_backup_id: String,
    pub started_utc: String,
    pub updated_utc: String,
}

pub fn swap_journal_path(db_dir: &Path) -> PathBuf {
    db_dir.join("swap-journal.json")
}

fn sha256_file_hex(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| {
        format!(
            "STORAGE_ERR_IO: Falha ao calcular SHA-256 de '{}': {e}",
            path.display()
        )
    })?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    Ok(hex::encode(hasher.finalize()))
}

fn remove_sqlite_wal_sidecars(db_path: &Path) {
    let _ = fs::remove_file(db_path.with_extension("sqlite-wal"));
    let _ = fs::remove_file(db_path.with_extension("sqlite-shm"));
}

fn persist_swap_journal(db_dir: &Path, rec: &SwapJournalRecord) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(rec)
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: Falha ao serializar swap-journal.json: {e}"))?;
    write_atomic_private_bytes(&swap_journal_path(db_dir), &bytes)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao gravar swap-journal.json: {e}"))?;
    Ok(())
}

fn maybe_inject_fault(
    current: SwapFaultInjectionPoint,
    injected: Option<SwapFaultInjectionPoint>,
) -> Result<(), String> {
    if injected == Some(current) {
        return Err(format!("FAULT_INJECTED:{current:?}"));
    }
    Ok(())
}

/// Reconcilia de forma idempotente qualquer `swap-journal.json` pendente ANTES da abertura do pool `StorageDatabase`.
pub fn recover_swap_journal_before_open(
    vault_db: &LocalDatabase,
    db_dir: &Path,
    active_db_path: &Path,
    storage_db_key: &[u8; 32],
    anchor: &dyn MonotonicAnchorPort,
) -> Result<bool, String> {
    let j_path = swap_journal_path(db_dir);
    if !j_path.exists() {
        return Ok(false);
    }

    let raw = fs::read_to_string(&j_path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler swap-journal.json: {e}"))?;
    let journal: SwapJournalRecord = serde_json::from_str(&raw)
        .map_err(|e| format!("STORAGE_ERR_CORRUPTED_JOURNAL: swap-journal.json inválido: {e}"))?;

    let staged_path = PathBuf::from(&journal.staged_db_path);
    let prev_archive_path = PathBuf::from(&journal.prev_db_archive_path);
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    match journal.phase_state.as_str() {
        "PREPARING" | "STAGED_VERIFIED" => {
            // Antes do swap: descarta staged sem tocar no banco ativo
            let _ = fs::remove_file(&staged_path);
            remove_sqlite_wal_sidecars(&staged_path);
            let _ = fs::remove_file(&j_path);
            Ok(true)
        }
        "COMMITTING_SWAP" => {
            // Verifica se o novo banco já foi instalado: exige os 3 pragmas E identidade exata em db_generation_meta!
            let active_matches_new = if active_db_path.is_file() {
                match StorageDatabase::validate_file_three_pragmas(active_db_path, storage_db_key) {
                    Ok(meta) => {
                        let gen_matches = meta.vault_id == journal.expected_vault_id
                            && meta.last_op_id == journal.op_id
                            && meta.manifest_seq == journal.expected_manifest_seq
                            && meta.schema_version == journal.expected_schema_version;
                        if !gen_matches {
                            false
                        } else if let Some(ref exp_sha) = journal.expected_new_db_sha256 {
                            // Quando nenhum WAL novo foi aberto, o SHA-256 também coincide; se WAL já abriu, a geração assinada comprova o swap
                            let wal_exists = active_db_path.with_extension("sqlite-wal").exists();
                            wal_exists
                                || sha256_file_hex(active_db_path).as_deref()
                                    == Ok(exp_sha.as_str())
                        } else {
                            true
                        }
                    }
                    Err(_) => false,
                }
            } else {
                false
            };

            if active_matches_new {
                // Avanço idempotente para os passos 7–9 (jamais desfaz swap já efetivado!)
                sync_post_swap_metadata(vault_db, &journal, &now_utc, anchor)?;
                let _ = fs::remove_file(&staged_path);
                let _ = fs::remove_file(&prev_archive_path);
                let _ = fs::remove_file(&j_path);
                Ok(true)
            } else {
                // O novo banco não foi instalado: restaura `previous` caso necessário validando `prevDbSha256` + 3 pragmas
                if prev_archive_path.is_file() {
                    let prev_sha = sha256_file_hex(&prev_archive_path)?;
                    if prev_sha != journal.prev_db_sha256 {
                        return Err(
                            "STORAGE_ERR_CORRUPTED_JOURNAL: Hash de prev_db_archive_path diverge de prevDbSha256."
                                .to_string(),
                        );
                    }
                    let _ = StorageDatabase::validate_file_three_pragmas(
                        &prev_archive_path,
                        storage_db_key,
                    )?;
                    remove_sqlite_wal_sidecars(active_db_path);
                    atomic_replace_file(&prev_archive_path, active_db_path).map_err(|e| {
                        format!(
                            "STORAGE_ERR_IO: Falha ao restaurar banco anterior no rollback: {e}"
                        )
                    })?;
                }
                let _ = fs::remove_file(&staged_path);
                remove_sqlite_wal_sidecars(&staged_path);
                let _ = fs::remove_file(&j_path);
                Ok(true)
            }
        }
        "UPDATING_MANIFEST" | "COMPLETED" => {
            sync_post_swap_metadata(vault_db, &journal, &now_utc, anchor)?;
            let _ = fs::remove_file(&staged_path);
            let _ = fs::remove_file(&prev_archive_path);
            let _ = fs::remove_file(&j_path);
            Ok(true)
        }
        _ => Err(format!(
            "STORAGE_ERR_CORRUPTED_JOURNAL: phase_state desconhecido em swap-journal.json ('{}').",
            journal.phase_state
        )),
    }
}

fn sync_post_swap_metadata(
    vault_db: &LocalDatabase,
    journal: &SwapJournalRecord,
    now_utc: &str,
    anchor: &dyn MonotonicAnchorPort,
) -> Result<(), String> {
    if let Some(hdr) = vault_db
        .get_storage_vault_header()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        && journal.expected_manifest_seq >= hdr.last_manifest_seq
    {
        vault_db
            .advance_storage_last_manifest_seq(journal.expected_manifest_seq, now_utc)
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    }
    if let Ok(Some(anc)) = anchor.read_anchor(&journal.expected_vault_id)
        && journal.expected_manifest_seq > anc.last_manifest_seq
    {
        let _ = anchor.write_anchor(
            &crate::modules::storage_manager::local_backup::MonotonicAnchorRecord {
                vault_id: journal.expected_vault_id.clone(),
                last_manifest_seq: journal.expected_manifest_seq,
                manifest_hmac_prefix: anc.manifest_hmac_prefix,
            },
        );
    }
    Ok(())
}

/// Reconcilia entradas incompletas de `operation_journal` dentro do `storage.sqlite` já aberto
/// e reenfileira jobs `AWAITING_UNLOCK` / `RUNNING` interrompidos para `QUEUED`.
pub fn reconcile_in_db_journal_and_jobs_on_unlock(
    storage_db: &StorageDatabase,
) -> Result<Vec<String>, String> {
    storage_db.with_writer(|conn| {
        let tx = conn
            .transaction()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

        let mut pending_ops = Vec::<(String, String, Option<String>)>::new();
        {
            let mut st = tx
                .prepare(
                    "SELECT op_id, phase_state, temp_path
                     FROM operation_journal
                     WHERE phase_state NOT IN ('COMPLETED', 'ROLLED_BACK')",
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let rows = st
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            for r in rows {
                pending_ops.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
            }
        }

        for (op_id, phase_state, temp_path) in pending_ops {
            if let Some(ref tmp) = temp_path {
                let p = Path::new(tmp);
                if let Ok(meta) = fs::symlink_metadata(p)
                    && meta.file_type().is_file()
                {
                    let _ = fs::remove_file(p);
                }
            }
            let terminal = if phase_state == "UPDATING_MANIFEST" {
                "COMPLETED"
            } else {
                "ROLLED_BACK"
            };
            tx.execute(
                "UPDATE operation_journal
                 SET phase_state = ?1, step = 'RECOVERED_ON_UNLOCK', updated_utc = ?2
                 WHERE op_id = ?3",
                params![terminal, &now_utc, op_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }

        // Reenfileira jobs que haviam sido pausados por bloqueio da sessão (`AWAITING_UNLOCK` ou `RUNNING` órfão)
        let mut resumed_job_ids = Vec::new();
        {
            let mut st = tx
                .prepare(
                    "SELECT job_id FROM jobs
                     WHERE state IN ('AWAITING_UNLOCK', 'RUNNING')
                     ORDER BY created_utc ASC",
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let rows = st
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            for r in rows {
                resumed_job_ids.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
            }
        }

        if !resumed_job_ids.is_empty() {
            tx.execute(
                "UPDATE jobs SET state = 'QUEUED' WHERE state IN ('AWAITING_UNLOCK', 'RUNNING')",
                [],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }

        tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        Ok(resumed_job_ids)
    })
}

/// Restaura uma geração local do catálogo (`storage_restore_local_catalog_backup`) executando
/// rigorosamente os **9 passos** do protocolo transacional com `swap-journal.json` e preservando
/// 100% dos blobs mais recentes em `store/`.
pub fn execute_restore_local_catalog_backup_9_steps(
    vault_db: &LocalDatabase,
    storage_db: &StorageDatabase,
    storage_db_key: &[u8; 32],
    storage_manifest_key: &[u8; 32],
    vault_id: &str,
    backup_id: &str,
    anchor: &dyn MonotonicAnchorPort,
    fault_injection: Option<SwapFaultInjectionPoint>,
) -> Result<RestoreLocalCatalogBackupResult, String> {
    let header = vault_db
        .get_storage_vault_header()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        .ok_or_else(|| "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string())?;

    let manifest: BackupManifestV1 = load_and_authenticate_manifest(
        storage_db.db_dir(),
        storage_manifest_key,
        vault_id,
        header.last_manifest_seq,
        anchor,
    )?
    .ok_or_else(|| {
        "STORAGE_ERR_NOT_FOUND: Nenhum backup local do catálogo disponível.".to_string()
    })?;

    let target_entry = manifest
        .backups
        .iter()
        .find(|b| b.backup_id == backup_id)
        .cloned()
        .ok_or_else(|| {
            format!("STORAGE_ERR_NOT_FOUND: Backup '{backup_id}' não encontrado no manifesto.")
        })?;

    validate_backup_file_name(&target_entry.file_name, Some(target_entry.kind))?;
    let source_bak_file = backups_dir_path(storage_db.db_dir()).join(&target_entry.file_name);
    if !source_bak_file.is_file() {
        return Err("STORAGE_ERR_NOT_FOUND: Arquivo físico .sqlite.bak ausente.".to_string());
    }
    let actual_bak_sha = sha256_file_hex(&source_bak_file)?;
    if actual_bak_sha != target_entry.db_sha256 {
        return Err(
            "BACKUP_MANIFEST_CORRUPTED: SHA-256 do arquivo .sqlite.bak diverge do manifesto autenticado."
                .to_string(),
        );
    }
    let _ = StorageDatabase::validate_file_three_pragmas(&source_bak_file, storage_db_key)?;

    // Gera backup `pre_restore` obrigatório (retido 30 dias) do estado atual antes de iniciar o swap
    let pre_restore_entry = create_authenticated_catalog_backup(
        vault_db,
        storage_db,
        storage_db_key,
        storage_manifest_key,
        vault_id,
        CatalogBackupKind::PreRestore,
        None,
        anchor,
    )?;

    let updated_header = vault_db
        .get_storage_vault_header()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        .ok_or_else(|| "STORAGE_ERR_INTERNAL: storage_vault_header desapareceu.".to_string())?;
    let current_manifest_seq = updated_header.last_manifest_seq;

    let op_id = Uuid::new_v4().to_string();
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let db_dir = storage_db.db_dir();
    let active_db_path = storage_db.db_path().to_path_buf();
    let staged_db_path = db_dir.join(format!(".storage.restore.{op_id}.staged.sqlite"));
    let prev_archive_path = db_dir.join(format!(".storage.restore.{op_id}.previous.sqlite"));

    // Fecha conexões para obter hash consistente do banco anterior após checkpoint WAL
    storage_db.close_all();
    let prev_db_sha256 = sha256_file_hex(&active_db_path)?;

    let reopen_on_abort = || {
        let _ = storage_db.open_and_initialize(
            storage_db_key,
            vault_id,
            current_manifest_seq,
            &now_utc,
        );
    };

    // Passo 1: PREPARING — registra intenção em `swap-journal.json`
    let mut swap_rec = SwapJournalRecord {
        op_id: op_id.clone(),
        phase_state: "PREPARING".to_string(),
        step: 1,
        prev_db_archive_path: prev_archive_path.to_string_lossy().into_owned(),
        prev_db_sha256: prev_db_sha256.clone(),
        staged_db_path: staged_db_path.to_string_lossy().into_owned(),
        expected_new_db_sha256: None,
        expected_vault_id: vault_id.to_string(),
        expected_manifest_seq: current_manifest_seq,
        expected_schema_version: STORAGE_SCHEMA_VERSION,
        pre_restore_backup_id: pre_restore_entry.backup_id.clone(),
        started_utc: now_utc.clone(),
        updated_utc: now_utc.clone(),
    };
    persist_swap_journal(db_dir, &swap_rec)?;
    maybe_inject_fault(
        SwapFaultInjectionPoint::Step1PreparingRecorded,
        fault_injection,
    )?;

    // Passo 2: PREPARING — cria cópia `staged.sqlite` privada
    fs::copy(&source_bak_file, &staged_db_path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao copiar backup para staged: {e}"))?;
    set_private_file_permissions(&staged_db_path).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
    swap_rec.step = 2;
    persist_swap_journal(db_dir, &swap_rec)?;
    maybe_inject_fault(
        SwapFaultInjectionPoint::Step2StagedCopyCreated,
        fault_injection,
    )?;

    // Passo 3: carimba `db_generation_meta(last_op_id = op_id)` + `fsync` no `staged.sqlite`
    StorageDatabase::stamp_staged_generation_meta(
        &staged_db_path,
        storage_db_key,
        &DbGenerationMeta {
            vault_id: vault_id.to_string(),
            last_op_id: op_id.clone(),
            manifest_seq: current_manifest_seq,
            schema_version: STORAGE_SCHEMA_VERSION,
            updated_utc: now_utc.clone(),
        },
    )?;
    {
        let f = fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(&staged_db_path)
            .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
        f.sync_all().map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
    }
    maybe_inject_fault(
        SwapFaultInjectionPoint::Step3StagedStampedAndSynced,
        fault_injection,
    )?;

    // Passo 4: STAGED_VERIFIED — valida 3 pragmas + hash `expectedNewDbSha256`
    let verified_meta =
        match StorageDatabase::validate_file_three_pragmas(&staged_db_path, storage_db_key) {
            Ok(m) => m,
            Err(err) => {
                let _ = fs::remove_file(&staged_db_path);
                let _ = fs::remove_file(swap_journal_path(db_dir));
                reopen_on_abort();
                return Err(err);
            }
        };
    if verified_meta.last_op_id != op_id || verified_meta.vault_id != vault_id {
        let _ = fs::remove_file(&staged_db_path);
        let _ = fs::remove_file(swap_journal_path(db_dir));
        reopen_on_abort();
        return Err(
            "STORAGE_ERR_INTERNAL: Falha ao confirmar geração do staged.sqlite.".to_string(),
        );
    }
    let expected_new_sha = sha256_file_hex(&staged_db_path)?;
    swap_rec.phase_state = "STAGED_VERIFIED".to_string();
    swap_rec.step = 4;
    swap_rec.expected_new_db_sha256 = Some(expected_new_sha);
    persist_swap_journal(db_dir, &swap_rec)?;
    maybe_inject_fault(
        SwapFaultInjectionPoint::Step4StagedVerified,
        fault_injection,
    )?;

    // Passo 5: COMMITTING_SWAP — arquiva `storage.sqlite` atual em `previous` antes do swap atômico
    fs::copy(&active_db_path, &prev_archive_path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao arquivar banco anterior: {e}"))?;
    set_private_file_permissions(&prev_archive_path).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
    swap_rec.phase_state = "COMMITTING_SWAP".to_string();
    swap_rec.step = 5;
    persist_swap_journal(db_dir, &swap_rec)?;
    maybe_inject_fault(
        SwapFaultInjectionPoint::Step5CommittingBeforeAtomicInstall,
        fault_injection,
    )?;

    // Passo 6: COMMITTING_SWAP — instala `staged.sqlite` sobre `storage.sqlite` + `fsync` pasta
    remove_sqlite_wal_sidecars(&active_db_path);
    atomic_replace_file(&staged_db_path, &active_db_path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha no swap atômico do storage.sqlite: {e}"))?;
    swap_rec.step = 6;
    persist_swap_journal(db_dir, &swap_rec)?;
    maybe_inject_fault(
        SwapFaultInjectionPoint::Step6CommittingAfterAtomicInstall,
        fault_injection,
    )?;

    // Passo 7: UPDATING_MANIFEST — alinha `last_manifest_seq` e espelho externo
    swap_rec.phase_state = "UPDATING_MANIFEST".to_string();
    swap_rec.step = 7;
    persist_swap_journal(db_dir, &swap_rec)?;
    maybe_inject_fault(
        SwapFaultInjectionPoint::Step7UpdatingManifestSeq,
        fault_injection,
    )?;

    // Passo 8: UPDATING_MANIFEST — reabre pool SQLCipher sobre o banco restaurado e sincroniza âncoras
    sync_post_swap_metadata(vault_db, &swap_rec, &now_utc, anchor)?;
    storage_db.open_and_initialize(storage_db_key, vault_id, current_manifest_seq, &now_utc)?;
    swap_rec.step = 8;
    persist_swap_journal(db_dir, &swap_rec)?;
    maybe_inject_fault(
        SwapFaultInjectionPoint::Step8UpdatingAnchorBeforeCleanup,
        fault_injection,
    )?;

    // Passo 9: COMPLETED — remove `previous` e `swap-journal.json` preservando 100% dos blobs mais novos em `store/`
    maybe_inject_fault(
        SwapFaultInjectionPoint::Step9BeforeCompletedCleanup,
        fault_injection,
    )?;
    let _ = fs::remove_file(&prev_archive_path);
    let _ = fs::remove_file(&staged_db_path);
    let _ = fs::remove_file(swap_journal_path(db_dir));

    let newer_orphan_blobs_count = count_newer_orphan_blobs(storage_db)?;

    Ok(RestoreLocalCatalogBackupResult {
        restored: true,
        pre_restore_backup_id: pre_restore_entry.backup_id,
        newer_orphan_blobs_count,
    })
}
