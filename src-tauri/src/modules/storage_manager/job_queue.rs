//! Fila assíncrona cooperativa de jobs (`job_queue.rs`) integrada ao `GlobalMemoryBudget`,
//! semáforos de I/O (`<= 2` workers de cópia/hash) e drenagem limpa em `lock_all_sessions()`.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use tokio::sync::{Notify, Semaphore};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::modules::storage_manager::custody::{
    ImportTarget, encrypt_single_object_blocking, import_external_file_blocking,
    verify_local_blobs_integrity_blocking,
};
use crate::modules::storage_manager::local_backup::{
    CatalogBackupKind, MonotonicAnchorPort, create_authenticated_catalog_backup,
    load_and_authenticate_manifest,
};
use crate::modules::storage_manager::models::{
    StorageCatalogUpdatedEvent, StorageEventSink, StorageJobItem, StorageJobProgressEvent,
    StorageProviderAlertEvent,
};
use crate::modules::storage_manager::session::{GlobalMemoryBudget, StorageSession};
use crate::modules::vault::VaultSession;
use crate::storage::LocalDatabase;
use crate::storage::storage_database::StorageDatabase;

pub const JOB_TYPE_IMPORT_FILES: &str = "IMPORT_FILES";
pub const JOB_TYPE_IMPORT_NEW_VERSION: &str = "IMPORT_NEW_VERSION";
pub const JOB_TYPE_VERIFY_INTEGRITY_LOCAL: &str = "VERIFY_INTEGRITY_LOCAL";
pub const JOB_TYPE_ENCRYPT_ITEMS: &str = "ENCRYPT_ITEMS";
pub const JOB_TYPE_RELOCATE_BLOBS: &str = "RELOCATE_BLOBS";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum JobPayload {
    ImportFiles {
        folder_id: String,
        source_paths: Vec<String>,
    },
    ImportNewVersion {
        file_id: String,
        source_path: String,
    },
    VerifyIntegrityLocal,
    EncryptObjects {
        items: Vec<(String, String, String, u64)>,
    },
    RelocateBlobs {
        source_volume_id: String,
        target_volume_id: String,
    },
}

pub struct StorageJobQueue {
    paused: AtomicBool,
    active_workers: AtomicUsize,
    workers_drained_notify: Notify,
    copy_semaphore: Arc<Semaphore>,
    job_cancel_tokens: Mutex<HashMap<String, CancellationToken>>,
}

impl Default for StorageJobQueue {
    fn default() -> Self {
        Self::new()
    }
}

impl StorageJobQueue {
    pub const MAX_CONCURRENT_LOCAL_STREAMS: usize = 2;

    pub fn new() -> Self {
        Self {
            paused: AtomicBool::new(false),
            active_workers: AtomicUsize::new(0),
            workers_drained_notify: Notify::new(),
            copy_semaphore: Arc::new(Semaphore::new(Self::MAX_CONCURRENT_LOCAL_STREAMS)),
            job_cancel_tokens: Mutex::new(HashMap::new()),
        }
    }

    pub fn is_paused(&self) -> bool {
        self.paused.load(Ordering::SeqCst)
    }

    pub fn set_paused(&self, paused: bool) {
        self.paused.store(paused, Ordering::SeqCst);
    }

    pub fn active_workers_count(&self) -> usize {
        self.active_workers.load(Ordering::SeqCst)
    }

    pub async fn wait_until_workers_drained(&self) {
        loop {
            let notified = self.workers_drained_notify.notified();
            if self.active_workers.load(Ordering::SeqCst) == 0 {
                return;
            }
            notified.await;
        }
    }

    fn register_job_cancel_token(&self, job_id: &str) -> CancellationToken {
        let tok = CancellationToken::new();
        if let Ok(mut map) = self.job_cancel_tokens.lock() {
            map.insert(job_id.to_string(), tok.clone());
        }
        tok
    }

    fn unregister_job_cancel_token(&self, job_id: &str) {
        if let Ok(mut map) = self.job_cancel_tokens.lock() {
            map.remove(job_id);
        }
    }

    pub fn trigger_job_cancel(&self, job_id: &str) {
        if let Ok(map) = self.job_cancel_tokens.lock()
            && let Some(tok) = map.get(job_id)
        {
            tok.cancel();
        }
    }
}

struct ActiveWorkerGuard {
    queue: Arc<StorageJobQueue>,
    job_id: String,
}

impl Drop for ActiveWorkerGuard {
    fn drop(&mut self) {
        self.queue.unregister_job_cancel_token(&self.job_id);
        let prev = self.queue.active_workers.fetch_sub(1, Ordering::SeqCst);
        if prev <= 1 {
            self.queue.workers_drained_notify.notify_waiters();
        }
    }
}

pub fn read_job_by_id(conn: &Connection, job_id: &str) -> Result<Option<StorageJobItem>, String> {
    conn.query_row(
        "SELECT job_id, job_type, target_id, state, progress_bytes, total_bytes, attempts, last_error, created_utc
         FROM jobs
         WHERE job_id = ?1",
        params![job_id],
        |r| {
            let prog: i64 = r.get(4)?;
            let tot: i64 = r.get(5)?;
            let att: i64 = r.get(6)?;
            Ok(StorageJobItem {
                job_id: r.get(0)?,
                job_type: r.get(1)?,
                target_id: r.get(2)?,
                state: r.get(3)?,
                progress_bytes: u64::try_from(prog).unwrap_or(0),
                total_bytes: u64::try_from(tot).unwrap_or(0),
                attempts: u32::try_from(att).unwrap_or(0),
                last_error: r.get(7)?,
                created_utc: r.get(8)?,
            })
        },
    )
    .optional()
    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))
}

pub fn list_jobs_in_conn(
    conn: &Connection,
    active_only: bool,
) -> Result<Vec<StorageJobItem>, String> {
    let sql = if active_only {
        "SELECT job_id, job_type, target_id, state, progress_bytes, total_bytes, attempts, last_error, created_utc
         FROM jobs
         WHERE state IN ('QUEUED', 'RUNNING', 'PAUSED', 'AWAITING_UNLOCK', 'RETRY_WAIT')
         ORDER BY created_utc DESC"
    } else {
        "SELECT job_id, job_type, target_id, state, progress_bytes, total_bytes, attempts, last_error, created_utc
         FROM jobs
         ORDER BY created_utc DESC
         LIMIT 200"
    };

    let mut st = conn
        .prepare(sql)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let rows = st
        .query_map([], |r| {
            let prog: i64 = r.get(4)?;
            let tot: i64 = r.get(5)?;
            let att: i64 = r.get(6)?;
            Ok(StorageJobItem {
                job_id: r.get(0)?,
                job_type: r.get(1)?,
                target_id: r.get(2)?,
                state: r.get(3)?,
                progress_bytes: u64::try_from(prog).unwrap_or(0),
                total_bytes: u64::try_from(tot).unwrap_or(0),
                attempts: u32::try_from(att).unwrap_or(0),
                last_error: r.get(7)?,
                created_utc: r.get(8)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
    }
    Ok(out)
}

pub fn insert_queued_job(
    storage_db: &StorageDatabase,
    job_type: &str,
    target_id: Option<&str>,
    payload: &JobPayload,
    total_bytes: u64,
    paused: bool,
) -> Result<String, String> {
    let job_id = Uuid::new_v4().to_string();
    let payload_json = serde_json::to_string(payload)
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: Falha ao serializar job: {e}"))?;
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let initial_state = if paused { "PAUSED" } else { "QUEUED" };
    let total_i64 = i64::try_from(total_bytes).unwrap_or(i64::MAX);

    storage_db.with_writer(|conn| {
        conn.execute(
            "INSERT INTO jobs (
                job_id, job_type, target_id, payload_json, state,
                progress_bytes, total_bytes, attempts, last_error, created_utc
             ) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, 0, NULL, ?7)",
            params![
                &job_id,
                job_type,
                target_id,
                &payload_json,
                initial_state,
                total_i64,
                &now_utc
            ],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: Falha ao persistir job: {e}"))?;
        Ok(())
    })?;

    Ok(job_id)
}

/// Sanitiza mensagens de erro antes de gravá-las em `jobs.last_error` (zero caminhos pessoais ou PII).
fn sanitize_job_error_code(raw_err: &str) -> String {
    let prefix = raw_err
        .split(':')
        .next()
        .map(str::trim)
        .filter(|s| {
            s.starts_with("STORAGE_ERR_")
                || s.starts_with("BACKUP_MANIFEST_")
                || s.starts_with("LOCAL_STATE_")
        })
        .unwrap_or("STORAGE_ERR_OPERATION_FAILED");
    prefix.to_string()
}

/// Dispara em background um worker cooperativo para o `job_id` enfileirado.
pub fn spawn_job_worker(
    job_id: String,
    queue: Arc<StorageJobQueue>,
    session: StorageSession,
    vault_session_epoch: u64,
    vault_db: Arc<LocalDatabase>,
    storage_db: Arc<StorageDatabase>,
    memory_budget: GlobalMemoryBudget,
    anchor: Arc<dyn MonotonicAnchorPort>,
    event_sink: Arc<dyn StorageEventSink>,
    vault_session_ref: Option<Arc<VaultSession>>,
) {
    if queue.is_paused() {
        return;
    }

    queue.active_workers.fetch_add(1, Ordering::SeqCst);
    let job_cancel = queue.register_job_cancel_token(&job_id);
    let session_cancel = session.current_cancel_token();

    tokio::spawn(async move {
        let _worker_guard = ActiveWorkerGuard {
            queue: Arc::clone(&queue),
            job_id: job_id.clone(),
        };

        if queue.is_paused() || session_cancel.is_cancelled() {
            return;
        }

        let Ok(_io_permit) = queue.copy_semaphore.clone().acquire_owned().await else {
            return;
        };
        let Ok(_mem_permit) = memory_budget
            .acquire_permits(GlobalMemoryBudget::LOCAL_COPY_PERMITS)
            .await
        else {
            return;
        };

        if queue.is_paused() || session_cancel.is_cancelled() || job_cancel.is_cancelled() {
            if job_cancel.is_cancelled() {
                let _ = storage_db.with_writer(|conn| {
                    let _ = conn.execute(
                        "UPDATE jobs SET state = 'CANCELLED' WHERE job_id = ?1",
                        params![&job_id],
                    );
                    Ok(())
                });
            }
            return;
        }

        // Lê payload do job e marca como RUNNING
        let loaded = storage_db.with_writer(|conn| {
            let row: Option<(String, String, i64)> = conn
                .query_row(
                    "SELECT job_type, payload_json, total_bytes
                     FROM jobs
                     WHERE job_id = ?1 AND state = 'QUEUED'",
                    params![&job_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

            let Some((jtype, pjson, tot)) = row else {
                return Ok(None);
            };

            conn.execute(
                "UPDATE jobs SET state = 'RUNNING', attempts = attempts + 1, last_error = NULL WHERE job_id = ?1",
                params![&job_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

            let parsed: JobPayload = serde_json::from_str(&pjson)
                .map_err(|e| format!("STORAGE_ERR_INTERNAL: Payload de job inválido: {e}"))?;
            Ok(Some((jtype, parsed, u64::try_from(tot).unwrap_or(0))))
        });

        let (job_type, payload, total_bytes) = match loaded {
            Ok(Some(tuple)) => tuple,
            _ => return,
        };

        let (_, writer_device_opt) = session.session_identifiers();
        let Some(writer_device_id) = writer_device_opt else {
            return;
        };

        match payload {
            JobPayload::ImportFiles {
                folder_id,
                source_paths,
            } => {
                let total_items = source_paths.len();
                event_sink.emit_job_progress(StorageJobProgressEvent {
                    job_id: job_id.clone(),
                    job_type: job_type.clone(),
                    processed_bytes: 0,
                    total_bytes,
                    processed_items: 0,
                    total_items,
                    state: "RUNNING".to_string(),
                });

                let db_for_block = Arc::clone(&storage_db);
                let sink_for_block = Arc::clone(&event_sink);
                let job_id_for_block = job_id.clone();
                let jtype_for_block = job_type.clone();
                let sess_cancel_clone = session_cancel.clone();
                let job_cancel_clone = job_cancel.clone();

                let import_outcome = tokio::task::spawn_blocking(move || -> Result<u64, String> {
                    let mut cumulative_bytes = 0u64;
                    let target = ImportTarget::NewFileInFolder { folder_id };
                    for (idx, spath) in source_paths.iter().enumerate() {
                        let mut progress_cb = |delta: u64| {
                            cumulative_bytes = cumulative_bytes.saturating_add(delta);
                        };
                        let _ = import_external_file_blocking(
                            &db_for_block,
                            &writer_device_id,
                            PathBuf::from(spath).as_path(),
                            &target,
                            &sess_cancel_clone,
                            &job_cancel_clone,
                            &mut progress_cb,
                        )?;

                        let prog_i64 = i64::try_from(cumulative_bytes).unwrap_or(i64::MAX);
                        let _ = db_for_block.with_writer(|conn| {
                            let _ = conn.execute(
                                "UPDATE jobs SET progress_bytes = ?1 WHERE job_id = ?2",
                                params![prog_i64, &job_id_for_block],
                            );
                            Ok(())
                        });

                        sink_for_block.emit_job_progress(StorageJobProgressEvent {
                            job_id: job_id_for_block.clone(),
                            job_type: jtype_for_block.clone(),
                            processed_bytes: cumulative_bytes,
                            total_bytes,
                            processed_items: idx + 1,
                            total_items,
                            state: "RUNNING".to_string(),
                        });
                    }
                    Ok(cumulative_bytes)
                })
                .await
                .unwrap_or_else(|e| Err(format!("STORAGE_ERR_INTERNAL: {e}")));

                finalize_job_and_trigger_backup(
                    &job_id,
                    &job_type,
                    total_bytes,
                    total_items,
                    import_outcome,
                    true,
                    &session,
                    vault_session_epoch,
                    vault_session_ref.as_deref(),
                    &vault_db,
                    &storage_db,
                    anchor.as_ref(),
                    event_sink.as_ref(),
                );
            }
            JobPayload::ImportNewVersion {
                file_id,
                source_path,
            } => {
                event_sink.emit_job_progress(StorageJobProgressEvent {
                    job_id: job_id.clone(),
                    job_type: job_type.clone(),
                    processed_bytes: 0,
                    total_bytes,
                    processed_items: 0,
                    total_items: 1,
                    state: "RUNNING".to_string(),
                });

                let db_for_block = Arc::clone(&storage_db);
                let sess_cancel_clone = session_cancel.clone();
                let job_cancel_clone = job_cancel.clone();

                let outcome = tokio::task::spawn_blocking(move || -> Result<u64, String> {
                    let mut cumulative_bytes = 0u64;
                    let target = ImportTarget::NewVersionOfFile { file_id };
                    let mut progress_cb = |delta: u64| {
                        cumulative_bytes = cumulative_bytes.saturating_add(delta);
                    };
                    let _ = import_external_file_blocking(
                        &db_for_block,
                        &writer_device_id,
                        PathBuf::from(source_path).as_path(),
                        &target,
                        &sess_cancel_clone,
                        &job_cancel_clone,
                        &mut progress_cb,
                    )?;
                    Ok(cumulative_bytes)
                })
                .await
                .unwrap_or_else(|e| Err(format!("STORAGE_ERR_INTERNAL: {e}")));

                finalize_job_and_trigger_backup(
                    &job_id,
                    &job_type,
                    total_bytes,
                    1,
                    outcome,
                    true,
                    &session,
                    vault_session_epoch,
                    vault_session_ref.as_deref(),
                    &vault_db,
                    &storage_db,
                    anchor.as_ref(),
                    event_sink.as_ref(),
                );
            }
            JobPayload::VerifyIntegrityLocal => {
                let db_for_block = Arc::clone(&storage_db);
                let sess_cancel_clone = session_cancel.clone();
                let job_cancel_clone = job_cancel.clone();

                let audit_res = tokio::task::spawn_blocking(move || {
                    let mut total_checked_bytes = 0u64;
                    let mut cb = |bytes: u64, _count: usize| {
                        total_checked_bytes = total_checked_bytes.saturating_add(bytes);
                    };
                    let report = verify_local_blobs_integrity_blocking(
                        &db_for_block,
                        &sess_cancel_clone,
                        &job_cancel_clone,
                        &mut cb,
                    )?;
                    Ok::<(u64, _), String>((total_checked_bytes, report))
                })
                .await
                .unwrap_or_else(|e| Err(format!("STORAGE_ERR_INTERNAL: {e}")));

                match audit_res {
                    Ok((checked_bytes, report)) => {
                        // Também autentica `backup-manifest.json` sob lease curto
                        let manifest_check = acquire_lease_for_worker(
                            &session,
                            vault_session_epoch,
                            vault_session_ref.as_deref(),
                        )
                        .and_then(|lease| {
                            let hdr = vault_db
                                .get_storage_vault_header()
                                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
                                .ok_or_else(|| {
                                    "STORAGE_ERR_NOT_INITIALIZED: cabeçalho ausente.".to_string()
                                })?;
                            load_and_authenticate_manifest(
                                storage_db.db_dir(),
                                lease.storage_manifest_key(),
                                lease.vault_id(),
                                hdr.last_manifest_seq,
                                anchor.as_ref(),
                            )
                        });

                        if let Err(ref m_err) = manifest_check {
                            let code = if m_err.contains("LOCAL_STATE_ROLLBACK_DETECTED") {
                                session.set_rollback_detected(true);
                                "LOCAL_STATE_ROLLBACK_DETECTED"
                            } else {
                                "BACKUP_MANIFEST_CORRUPTED"
                            };
                            event_sink.emit_provider_alert(StorageProviderAlertEvent {
                                provider: "local".to_string(),
                                code: code.to_string(),
                                message:
                                    "Inconsistência detectada no manifesto de backups locais; coleta de lixo suspensa preventivamente."
                                        .to_string(),
                            });
                        }

                        if report.corrupted_objects > 0 || report.missing_objects > 0 {
                            event_sink.emit_provider_alert(StorageProviderAlertEvent {
                                provider: "local".to_string(),
                                code: "STALE_REMOTE".to_string(),
                                message:
                                    "Foram identificados objetos locais ausentes ou corrompidos durante a verificação de integridade."
                                        .to_string(),
                            });
                        }

                        let outcome = manifest_check.map(|_| checked_bytes);
                        finalize_job_and_trigger_backup(
                            &job_id,
                            &job_type,
                            checked_bytes,
                            report.checked_objects,
                            outcome,
                            false,
                            &session,
                            vault_session_epoch,
                            vault_session_ref.as_deref(),
                            &vault_db,
                            &storage_db,
                            anchor.as_ref(),
                            event_sink.as_ref(),
                        );
                    }
                    Err(err) => {
                        finalize_job_and_trigger_backup(
                            &job_id,
                            &job_type,
                            total_bytes,
                            0,
                            Err(err),
                            false,
                            &session,
                            vault_session_epoch,
                            vault_session_ref.as_deref(),
                            &vault_db,
                            &storage_db,
                            anchor.as_ref(),
                            event_sink.as_ref(),
                        );
                    }
                }
            }
            JobPayload::EncryptObjects { items } => {
                let total_items = items.len();
                let mut processed_bytes = 0u64;
                let mut plain_paths_to_remove = Vec::<PathBuf>::new();
                let mut encrypt_err: Option<String> = None;

                for (idx, (object_id, rel_path, plain_sha, size_bytes)) in
                    items.into_iter().enumerate()
                {
                    if session_cancel.is_cancelled() {
                        encrypt_err = Some("STORAGE_SESSION_CANCELLED".to_string());
                        break;
                    }
                    if job_cancel.is_cancelled() {
                        encrypt_err = Some("STORAGE_JOB_CANCELLED".to_string());
                        break;
                    }

                    let storage_key_copy = match acquire_lease_for_worker(
                        &session,
                        vault_session_epoch,
                        vault_session_ref.as_deref(),
                    ) {
                        Ok(lease) => zeroize::Zeroizing::new(*lease.storage_key()),
                        Err(e) => {
                            encrypt_err = Some(e);
                            break;
                        }
                    };

                    let _mem_permit = match memory_budget
                        .acquire_permits(GlobalMemoryBudget::CRYPTO_STREAM_PERMITS)
                        .await
                    {
                        Ok(p) => p,
                        Err(e) => {
                            encrypt_err = Some(e);
                            break;
                        }
                    };

                    let db_clone = Arc::clone(&storage_db);
                    let sc = session_cancel.clone();
                    let jc = job_cancel.clone();
                    let step_res = tokio::task::spawn_blocking(move || {
                        encrypt_single_object_blocking(
                            &db_clone,
                            &object_id,
                            &rel_path,
                            &plain_sha,
                            &storage_key_copy,
                            &sc,
                            &jc,
                            &mut |_| {},
                        )
                    })
                    .await
                    .unwrap_or_else(|e| Err(format!("STORAGE_ERR_INTERNAL: {e}")));

                    match step_res {
                        Ok(plain_abs_path) => {
                            plain_paths_to_remove.push(plain_abs_path);
                            processed_bytes = processed_bytes.saturating_add(size_bytes);
                            let prog_i64 = i64::try_from(processed_bytes).unwrap_or(i64::MAX);
                            let _ = storage_db.with_writer(|conn| {
                                let _ = conn.execute(
                                    "UPDATE jobs SET progress_bytes = ?1 WHERE job_id = ?2",
                                    params![prog_i64, &job_id],
                                );
                                Ok(())
                            });
                            event_sink.emit_job_progress(StorageJobProgressEvent {
                                job_id: job_id.clone(),
                                job_type: job_type.clone(),
                                processed_bytes,
                                total_bytes,
                                processed_items: idx + 1,
                                total_items,
                                state: "RUNNING".to_string(),
                            });
                        }
                        Err(e) => {
                            encrypt_err = Some(e);
                            break;
                        }
                    }
                }

                // Regra obrigatória §7.2: gera backup `auto` SQLCipher **APÓS** COMMIT das FEKs
                // e **ANTES** de remover qualquer blob em claro de `store/managed/`.
                let backup_ok = if !plain_paths_to_remove.is_empty() {
                    if let Ok(lease) = acquire_lease_for_worker(
                        &session,
                        vault_session_epoch,
                        vault_session_ref.as_deref(),
                    ) {
                        let bres = create_authenticated_catalog_backup(
                            &vault_db,
                            &storage_db,
                            lease.storage_db_key(),
                            lease.storage_manifest_key(),
                            lease.vault_id(),
                            CatalogBackupKind::Auto,
                            None,
                            anchor.as_ref(),
                        );
                        drop(lease);
                        bres.is_ok()
                    } else {
                        false
                    }
                } else {
                    true
                };

                if backup_ok {
                    for old_plain in plain_paths_to_remove {
                        if let Ok(meta) = std::fs::symlink_metadata(&old_plain)
                            && meta.file_type().is_file()
                        {
                            let _ = std::fs::remove_file(&old_plain);
                        }
                    }
                }

                let final_outcome = match encrypt_err {
                    None => Ok(processed_bytes),
                    Some(e) => Err(e),
                };
                finalize_job_and_trigger_backup(
                    &job_id,
                    &job_type,
                    total_bytes,
                    total_items,
                    final_outcome,
                    false,
                    &session,
                    vault_session_epoch,
                    vault_session_ref.as_deref(),
                    &vault_db,
                    &storage_db,
                    anchor.as_ref(),
                    event_sink.as_ref(),
                );
            }
            JobPayload::RelocateBlobs {
                source_volume_id,
                target_volume_id,
            } => {
                use crate::modules::storage_manager::volumes::{
                    collect_and_validate_relocation_candidates, relocate_single_blob_blocking,
                };

                let prep = storage_db.with_writer(|conn| {
                    let (src_root, dst_root, items) = collect_and_validate_relocation_candidates(
                        conn,
                        &source_volume_id,
                        &target_volume_id,
                    )?;
                    let (dst_fs, dst_max): (String, Option<i64>) = conn
                        .query_row(
                            "SELECT fs_type, max_file_bytes FROM volumes WHERE id = ?1",
                            params![&target_volume_id],
                            |r| Ok((r.get(0)?, r.get(1)?)),
                        )
                        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                    Ok((
                        src_root,
                        dst_root,
                        dst_fs,
                        dst_max.and_then(|v| u64::try_from(v).ok()),
                        items,
                    ))
                });

                let (outcome, moved_count) = match prep {
                    Ok((src_root, dst_root, dst_fs, dst_max, items)) => {
                        let total_items = items.len();
                        let mut processed_bytes = 0u64;
                        let mut rel_err: Option<String> = None;

                        for (idx, item) in items.into_iter().enumerate() {
                            if session_cancel.is_cancelled() {
                                rel_err = Some("STORAGE_SESSION_CANCELLED".to_string());
                                break;
                            }
                            if job_cancel.is_cancelled() {
                                rel_err = Some("STORAGE_JOB_CANCELLED".to_string());
                                break;
                            }

                            let _mem_permit = match memory_budget
                                .acquire_permits(GlobalMemoryBudget::LOCAL_COPY_PERMITS)
                                .await
                            {
                                Ok(p) => p,
                                Err(e) => {
                                    rel_err = Some(e);
                                    break;
                                }
                            };

                            let db_clone = Arc::clone(&storage_db);
                            let src_vol = source_volume_id.clone();
                            let dst_vol = target_volume_id.clone();
                            let s_root = src_root.clone();
                            let d_root = dst_root.clone();
                            let fs_c = dst_fs.clone();
                            let sc = session_cancel.clone();
                            let jc = job_cancel.clone();

                            let res = tokio::task::spawn_blocking(move || {
                                relocate_single_blob_blocking(
                                    &db_clone, &src_vol, &dst_vol, &s_root, &d_root, &fs_c,
                                    dst_max, &item, &sc, &jc,
                                )
                            })
                            .await
                            .unwrap_or_else(|e| Err(format!("STORAGE_ERR_INTERNAL: {e}")));

                            match res {
                                Ok(bytes) => {
                                    processed_bytes = processed_bytes.saturating_add(bytes);
                                    let prog_i64 =
                                        i64::try_from(processed_bytes).unwrap_or(i64::MAX);
                                    let _ = storage_db.with_writer(|conn| {
                                        let _ = conn.execute(
                                            "UPDATE jobs SET progress_bytes = ?1 WHERE job_id = ?2",
                                            params![prog_i64, &job_id],
                                        );
                                        Ok(())
                                    });
                                    event_sink.emit_job_progress(StorageJobProgressEvent {
                                        job_id: job_id.clone(),
                                        job_type: job_type.clone(),
                                        processed_bytes,
                                        total_bytes: total_bytes.max(processed_bytes),
                                        processed_items: idx + 1,
                                        total_items,
                                        state: "RUNNING".to_string(),
                                    });
                                }
                                Err(e) => {
                                    rel_err = Some(e);
                                    break;
                                }
                            }
                        }

                        match rel_err {
                            None => (Ok(processed_bytes), total_items),
                            Some(e) => (Err(e), 0),
                        }
                    }
                    Err(e) => (Err(e), 0),
                };

                finalize_job_and_trigger_backup(
                    &job_id,
                    &job_type,
                    total_bytes,
                    moved_count,
                    outcome,
                    true,
                    &session,
                    vault_session_epoch,
                    vault_session_ref.as_deref(),
                    &vault_db,
                    &storage_db,
                    anchor.as_ref(),
                    event_sink.as_ref(),
                );
            }
        }
    });
}

fn acquire_lease_for_worker(
    session: &StorageSession,
    expected_epoch: u64,
    vault_session_ref: Option<&VaultSession>,
) -> Result<crate::modules::storage_manager::session::StorageKeyLease, String> {
    if let Some(vs) = vault_session_ref {
        let lease = session.acquire_key_lease(vs)?;
        if lease.vault_epoch() != expected_epoch {
            return Err("STORAGE_ERR_INVALID_EPOCH: Época alterada.".to_string());
        }
        Ok(lease)
    } else {
        Err("STORAGE_ERR_LOCKED: VaultSession indisponível.".to_string())
    }
}

fn finalize_job_and_trigger_backup(
    job_id: &str,
    job_type: &str,
    total_bytes: u64,
    total_items: usize,
    outcome: Result<u64, String>,
    trigger_auto_backup: bool,
    session: &StorageSession,
    expected_epoch: u64,
    vault_session_ref: Option<&VaultSession>,
    vault_db: &LocalDatabase,
    storage_db: &StorageDatabase,
    anchor: &dyn MonotonicAnchorPort,
    event_sink: &dyn StorageEventSink,
) {
    match outcome {
        Ok(done_bytes) => {
            let done_i64 = i64::try_from(done_bytes).unwrap_or(i64::MAX);
            let _ = storage_db.with_writer(|conn| {
                conn.execute(
                    "UPDATE jobs SET state = 'COMPLETED', progress_bytes = ?1, last_error = NULL WHERE job_id = ?2",
                    params![done_i64, job_id],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                Ok(())
            });

            if trigger_auto_backup
                && let Ok(lease) =
                    acquire_lease_for_worker(session, expected_epoch, vault_session_ref)
            {
                let backup_res = create_authenticated_catalog_backup(
                    vault_db,
                    storage_db,
                    lease.storage_db_key(),
                    lease.storage_manifest_key(),
                    lease.vault_id(),
                    CatalogBackupKind::Auto,
                    None,
                    anchor,
                );
                drop(lease);

                if let Err(err) = backup_res {
                    let code = if err.contains("LOCAL_STATE_ROLLBACK_DETECTED") {
                        session.set_rollback_detected(true);
                        "LOCAL_STATE_ROLLBACK_DETECTED"
                    } else {
                        "BACKUP_MANIFEST_CORRUPTED"
                    };
                    event_sink.emit_provider_alert(StorageProviderAlertEvent {
                        provider: "local".to_string(),
                        code: code.to_string(),
                        message:
                            "Falha ao atualizar o manifesto autenticado de backup local; coleta de lixo suspensa."
                                .to_string(),
                    });
                }
            }

            event_sink.emit_job_progress(StorageJobProgressEvent {
                job_id: job_id.to_string(),
                job_type: job_type.to_string(),
                processed_bytes: done_bytes,
                total_bytes: total_bytes.max(done_bytes),
                processed_items: total_items,
                total_items,
                state: "COMPLETED".to_string(),
            });

            if trigger_auto_backup {
                event_sink.emit_catalog_updated(StorageCatalogUpdatedEvent {
                    reason: "import".to_string(),
                });
            }
        }
        Err(err) if err == "STORAGE_SESSION_CANCELLED" => {
            // Deixa como RUNNING/QUEUED para o Passo 4 de `lock_all_sessions` marcar `AWAITING_UNLOCK`
        }
        Err(err) if err == "STORAGE_JOB_CANCELLED" => {
            let _ = storage_db.with_writer(|conn| {
                let _ = conn.execute(
                    "UPDATE jobs SET state = 'CANCELLED', last_error = NULL WHERE job_id = ?1",
                    params![job_id],
                );
                Ok(())
            });
            event_sink.emit_job_progress(StorageJobProgressEvent {
                job_id: job_id.to_string(),
                job_type: job_type.to_string(),
                processed_bytes: 0,
                total_bytes,
                processed_items: 0,
                total_items,
                state: "CANCELLED".to_string(),
            });
        }
        Err(err) => {
            let safe_code = sanitize_job_error_code(&err);
            let _ = storage_db.with_writer(|conn| {
                let _ = conn.execute(
                    "UPDATE jobs SET state = 'FAILED', last_error = ?1 WHERE job_id = ?2",
                    params![&safe_code, job_id],
                );
                Ok(())
            });
            event_sink.emit_job_progress(StorageJobProgressEvent {
                job_id: job_id.to_string(),
                job_type: job_type.to_string(),
                processed_bytes: 0,
                total_bytes,
                processed_items: 0,
                total_items,
                state: "FAILED".to_string(),
            });
        }
    }
}
