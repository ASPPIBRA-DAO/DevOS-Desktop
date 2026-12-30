//! Operações locais de custódia da Fase 1A: CRUD de pastas, listagem paginada (`limit <= 200`),
//! importação verificada por descritor aberto, deduplicação concorrente determinística
//! (`BEGIN IMMEDIATE` + `idx_content_verified_sha256`) e auditoria local de integridade.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params, types::Value};
use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::modules::storage_manager::models::{
    CustodyVisualBadge, DeleteFolderResult, ListFilesFilter, PaginatedVaultFiles, VaultFileItem,
    VaultFolderSummary,
};
use crate::shared::fs_atomic::{
    atomic_install_noreplace, create_private_temp_sibling, open_validated_external_source,
    verify_open_source_unchanged,
};
use crate::storage::storage_database::StorageDatabase;

pub const SYSTEM_TRASH_HOLDING_FOLDER_ID: &str = "00000000-0000-4000-8000-000000000001";
const COPY_CHUNK_BYTES: usize = 64 * 1024; // 64 KiB por iteração cooperativa

fn validate_folder_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let char_count = trimmed.chars().count();
    if trimmed.is_empty()
        || char_count > 255
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed == "."
        || trimmed == ".."
        || trimmed.chars().any(char::is_control)
    {
        return Err(
            "STORAGE_ERR_VALIDATION: Nome de pasta inválido (1..=255 caracteres, sem '/', '\\' ou caracteres de controle)."
                .to_string(),
        );
    }
    Ok(trimmed.to_string())
}

pub fn list_folders_in_conn(
    conn: &Connection,
    parent_id: Option<&str>,
) -> Result<Vec<VaultFolderSummary>, String> {
    let mut out = Vec::new();
    if let Some(pid) = parent_id {
        let mut stmt = conn
            .prepare(
                "SELECT id, parent_id, name, system_category, is_favorited, created_utc
                 FROM vault_folders
                 WHERE parent_id = ?1 AND id != ?2
                 ORDER BY name COLLATE NOCASE ASC",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = stmt
            .query_map(params![pid, SYSTEM_TRASH_HOLDING_FOLDER_ID], |r| {
                let fav: i64 = r.get(4)?;
                Ok(VaultFolderSummary {
                    id: r.get(0)?,
                    parent_id: r.get(1)?,
                    name: r.get(2)?,
                    system_category: r.get(3)?,
                    is_favorited: fav != 0,
                    created_utc: r.get(5)?,
                })
            })
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for r in rows {
            out.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT id, parent_id, name, system_category, is_favorited, created_utc
                 FROM vault_folders
                 WHERE parent_id IS NULL AND id != ?1
                 ORDER BY name COLLATE NOCASE ASC",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = stmt
            .query_map(params![SYSTEM_TRASH_HOLDING_FOLDER_ID], |r| {
                let fav: i64 = r.get(4)?;
                Ok(VaultFolderSummary {
                    id: r.get(0)?,
                    parent_id: r.get(1)?,
                    name: r.get(2)?,
                    system_category: r.get(3)?,
                    is_favorited: fav != 0,
                    created_utc: r.get(5)?,
                })
            })
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for r in rows {
            out.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
    }
    Ok(out)
}

pub fn create_folder_in_conn(
    conn: &mut Connection,
    name: &str,
    parent_id: Option<&str>,
) -> Result<VaultFolderSummary, String> {
    let clean_name = validate_folder_name(name)?;
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    if let Some(pid) = parent_id {
        if pid == SYSTEM_TRASH_HOLDING_FOLDER_ID {
            return Err("STORAGE_ERR_VALIDATION: Pasta pai reservada.".to_string());
        }
        let exists: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM vault_folders WHERE id = ?1)",
                params![pid],
                |r| r.get(0),
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        if !exists {
            return Err("STORAGE_ERR_NOT_FOUND: Pasta pai não encontrada.".to_string());
        }

        let dup: bool = tx
            .query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM vault_folders
                    WHERE parent_id = ?1 AND lower(name) = lower(?2) AND id != ?3
                )",
                params![pid, &clean_name, SYSTEM_TRASH_HOLDING_FOLDER_ID],
                |r| r.get(0),
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        if dup {
            return Err(
                "STORAGE_ERR_CONFLICT: Já existe uma pasta com este nome neste nível.".to_string(),
            );
        }
    } else {
        let dup: bool = tx
            .query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM vault_folders
                    WHERE parent_id IS NULL AND lower(name) = lower(?1) AND id != ?2
                )",
                params![&clean_name, SYSTEM_TRASH_HOLDING_FOLDER_ID],
                |r| r.get(0),
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        if dup {
            return Err(
                "STORAGE_ERR_CONFLICT: Já existe uma pasta raiz com este nome.".to_string(),
            );
        }
    }

    let id = Uuid::new_v4().to_string();
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    tx.execute(
        "INSERT INTO vault_folders (id, parent_id, name, system_category, is_favorited, created_utc)
         VALUES (?1, ?2, ?3, NULL, 0, ?4)",
        params![&id, parent_id, &clean_name, &now_utc],
    )
    .map_err(|e| format!("STORAGE_ERR_DB: Falha ao criar pasta: {e}"))?;

    tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    Ok(VaultFolderSummary {
        id,
        parent_id: parent_id.map(ToOwned::to_owned),
        name: clean_name,
        system_category: None,
        is_favorited: false,
        created_utc: now_utc,
    })
}

pub fn delete_folder_in_conn(
    conn: &mut Connection,
    folder_id: &str,
    recursive_to_trash: bool,
) -> Result<DeleteFolderResult, String> {
    if folder_id.trim().is_empty() || folder_id == SYSTEM_TRASH_HOLDING_FOLDER_ID {
        return Err("STORAGE_ERR_VALIDATION: Pasta inválida para exclusão.".to_string());
    }

    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let exists: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM vault_folders WHERE id = ?1)",
            params![folder_id],
            |r| r.get(0),
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    if !exists {
        return Err("STORAGE_ERR_NOT_FOUND: Pasta não encontrada.".to_string());
    }

    // Coleta subárvore em ordem de profundidade (folhas por último, invertendo para deletar filhos antes dos pais)
    let mut subtree_ids = Vec::<String>::new();
    {
        let mut st = tx
            .prepare(
                "WITH RECURSIVE subtree(id, depth) AS (
                    SELECT id, 0 FROM vault_folders WHERE id = ?1
                    UNION ALL
                    SELECT vf.id, s.depth + 1
                    FROM vault_folders vf
                    JOIN subtree s ON vf.parent_id = s.id
                 )
                 SELECT id FROM subtree ORDER BY depth DESC",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map(params![folder_id], |r| r.get::<_, String>(0))
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for r in rows {
            subtree_ids.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
    }

    let has_subfolders = subtree_ids.len() > 1;
    let mut total_files_in_subtree = 0usize;
    for fid in &subtree_ids {
        let cnt: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM vault_files WHERE folder_id = ?1",
                params![fid],
                |r| r.get(0),
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        total_files_in_subtree += usize::try_from(cnt).unwrap_or(0);
    }

    if !recursive_to_trash && (has_subfolders || total_files_in_subtree > 0) {
        return Err(
            "STORAGE_ERR_FOLDER_NOT_EMPTY: A pasta contém subpastas ou arquivos; habilite recursiveToTrash."
                .to_string(),
        );
    }

    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let mut trashed_file_count = 0usize;

    if total_files_in_subtree > 0 {
        tx.execute(
            "INSERT OR IGNORE INTO vault_folders (id, parent_id, name, system_category, is_favorited, created_utc)
             VALUES (?1, NULL, '__system_trash_holding__', NULL, 0, ?2)",
            params![SYSTEM_TRASH_HOLDING_FOLDER_ID, &now_utc],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        for fid in &subtree_ids {
            let active_moved = tx
                .execute(
                    "UPDATE vault_files
                     SET folder_id = ?1, catalog_state = 'TRASHED', trashed_utc = COALESCE(trashed_utc, ?2), updated_utc = ?2
                     WHERE folder_id = ?3 AND catalog_state = 'ACTIVE'",
                    params![SYSTEM_TRASH_HOLDING_FOLDER_ID, &now_utc, fid],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            trashed_file_count += active_moved;

            tx.execute(
                "UPDATE vault_files
                 SET folder_id = ?1, updated_utc = ?2
                 WHERE folder_id = ?3 AND catalog_state = 'TRASHED'",
                params![SYSTEM_TRASH_HOLDING_FOLDER_ID, &now_utc, fid],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }
    }

    let mut deleted_folder_count = 0usize;
    for fid in &subtree_ids {
        deleted_folder_count += tx
            .execute("DELETE FROM vault_folders WHERE id = ?1", params![fid])
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    }

    tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    Ok(DeleteFolderResult {
        deleted_folder_count,
        trashed_file_count,
    })
}

pub fn list_files_in_conn(
    conn: &Connection,
    filter: &ListFilesFilter,
) -> Result<PaginatedVaultFiles, String> {
    let limit = filter.limit.unwrap_or(50).clamp(1, 200);
    let offset = filter.offset.unwrap_or(0);
    let include_trashed = filter.include_trashed.unwrap_or(false);

    let mut where_clauses = Vec::<String>::new();
    let mut bind_values = Vec::<Value>::new();

    if !include_trashed {
        where_clauses.push("vf.catalog_state = 'ACTIVE'".to_string());
    }
    if let Some(ref fid) = filter.folder_id {
        bind_values.push(Value::Text(fid.clone()));
        where_clauses.push(format!("vf.folder_id = ?{}", bind_values.len()));
    }
    if let Some(ref cat) = filter.category {
        bind_values.push(Value::Text(cat.clone()));
        where_clauses.push(format!("vf.category = ?{}", bind_values.len()));
    }
    if let Some(ref q) = filter.query {
        let trimmed = q.trim();
        if !trimmed.is_empty() {
            let escaped = trimmed
                .replace('\\', "\\\\")
                .replace('%', "\\%")
                .replace('_', "\\_");
            bind_values.push(Value::Text(format!("%{escaped}%")));
            where_clauses.push(format!(
                "lower(vf.display_name) LIKE lower(?{}) ESCAPE '\\'",
                bind_values.len()
            ));
        }
    }
    if let Some(ref from_utc) = filter.date_from_utc {
        bind_values.push(Value::Text(from_utc.clone()));
        where_clauses.push(format!("vf.updated_utc >= ?{}", bind_values.len()));
    }
    if let Some(ref to_utc) = filter.date_to_utc {
        bind_values.push(Value::Text(to_utc.clone()));
        where_clauses.push(format!("vf.updated_utc <= ?{}", bind_values.len()));
    }

    let where_sql = if where_clauses.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", where_clauses.join(" AND "))
    };

    let count_sql = format!("SELECT COUNT(*) FROM vault_files vf {where_sql}");
    let total_i64: i64 = conn
        .query_row(
            &count_sql,
            rusqlite::params_from_iter(bind_values.iter()),
            |r| r.get(0),
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let total = usize::try_from(total_i64).unwrap_or(0);

    let mut page_values = bind_values;
    page_values.push(Value::Integer(i64::from(limit)));
    let limit_idx = page_values.len();
    page_values.push(Value::Integer(i64::from(offset)));
    let offset_idx = page_values.len();

    let select_sql = format!(
        "SELECT
            vf.file_id,
            vf.folder_id,
            vf.display_name,
            vf.extension,
            vf.mime_type,
            vf.category,
            vf.is_favorited,
            vf.catalog_state,
            fv.version_number,
            co.object_id,
            co.plaintext_size_bytes,
            co.local_state,
            co.protection_state,
            EXISTS(
                SELECT 1 FROM sync_replicas sr
                WHERE sr.object_id = co.object_id
                  AND sr.replica_state IN ('SYNCED', 'PINNED')
            ) AS has_verified_remote,
            vf.trashed_utc,
            vf.created_utc,
            vf.updated_utc
         FROM vault_files vf
         JOIN file_versions fv
           ON fv.file_id = vf.file_id
          AND fv.version_number = (
              SELECT MAX(fv2.version_number) FROM file_versions fv2 WHERE fv2.file_id = vf.file_id
          )
         JOIN content_objects co ON co.object_id = fv.object_id
         {where_sql}
         ORDER BY vf.updated_utc DESC, vf.file_id ASC
         LIMIT ?{limit_idx} OFFSET ?{offset_idx}"
    );

    let mut stmt = conn
        .prepare(&select_sql)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let rows = stmt
        .query_map(rusqlite::params_from_iter(page_values.iter()), |r| {
            let fav: i64 = r.get(6)?;
            let ver_i64: i64 = r.get(8)?;
            let size_i64: i64 = r.get(10)?;
            let protection_state: String = r.get(12)?;
            let has_remote: bool = r.get(13)?;
            let badge = CustodyVisualBadge::from_states(&protection_state, has_remote);
            Ok(VaultFileItem {
                file_id: r.get(0)?,
                folder_id: r.get(1)?,
                display_name: r.get(2)?,
                extension: r.get(3)?,
                mime_type: r.get(4)?,
                category: r.get(5)?,
                is_favorited: fav != 0,
                catalog_state: r.get(7)?,
                latest_version: u32::try_from(ver_i64).unwrap_or(1),
                object_id: r.get(9)?,
                size_bytes: u64::try_from(size_i64).unwrap_or(0),
                local_state: r.get(11)?,
                protection_state,
                visual_badge: badge,
                trashed_utc: r.get(14)?,
                created_utc: r.get(15)?,
                updated_utc: r.get(16)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let mut items = Vec::new();
    for r in rows {
        items.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
    }

    Ok(PaginatedVaultFiles { items, total })
}

/// Alvo de uma importação individual: novo arquivo em `folder_id` ou nova versão de `file_id`.
pub enum ImportTarget {
    NewFileInFolder { folder_id: String },
    NewVersionOfFile { file_id: String },
}

/// Copia um arquivo externo validado para `store/managed/`, confere `SHA-256` em releitura + imutabilidade
/// do descritor aberto e promove sob `BEGIN IMMEDIATE` com deduplicação concorrente determinística
/// (`idx_content_verified_sha256`).
pub fn import_external_file_blocking(
    storage_db: &StorageDatabase,
    writer_device_id: &str,
    source_path: &Path,
    target: &ImportTarget,
    session_cancel: &CancellationToken,
    job_cancel: &CancellationToken,
    on_bytes_copied: &mut dyn FnMut(u64),
) -> Result<String, String> {
    if session_cancel.is_cancelled() {
        return Err("STORAGE_SESSION_CANCELLED".to_string());
    }
    if job_cancel.is_cancelled() {
        return Err("STORAGE_JOB_CANCELLED".to_string());
    }

    // Confirma que o destino lógico (`folder_id` ou `file_id`) existe antes de copiar bytes
    storage_db.with_writer(|conn| match target {
        ImportTarget::NewFileInFolder { folder_id } => {
            let exists: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM vault_folders WHERE id = ?1 AND id != ?2)",
                    params![folder_id, SYSTEM_TRASH_HOLDING_FOLDER_ID],
                    |r| r.get(0),
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if !exists {
                return Err("STORAGE_ERR_NOT_FOUND: Pasta de destino não encontrada.".to_string());
            }
            Ok(())
        }
        ImportTarget::NewVersionOfFile { file_id } => {
            let exists: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM vault_files WHERE file_id = ?1 AND catalog_state = 'ACTIVE')",
                    params![file_id],
                    |r| r.get(0),
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if !exists {
                return Err(
                    "STORAGE_ERR_NOT_FOUND: Arquivo ativo não encontrado para nova versão."
                        .to_string(),
                );
            }
            Ok(())
        }
    })?;

    let mut validated_src = open_validated_external_source(source_path)?;
    let managed_dir = storage_db.store_dir().join("managed");
    let anchor_target = managed_dir.join("import_anchor.bin");
    let (mut partial_file, partial_path) = create_private_temp_sibling(&anchor_target, "import")
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao criar temporário .partial: {e}"))?;

    let op_id = Uuid::new_v4().to_string();
    let started_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let partial_str = partial_path.to_string_lossy().into_owned();

    storage_db.with_writer(|conn| {
        conn.execute(
            "INSERT INTO operation_journal (
                op_id, op_type, phase_state, step, source_path, temp_path, target_path,
                object_id, pending_snapshot_id, pending_snapshot_seq, provider, expected_sha256,
                started_utc, updated_utc
             ) VALUES (?1, 'IMPORT_MANAGED', 'PREPARING', 'COPYING_PARTIAL', NULL, ?2, NULL, NULL, NULL, NULL, NULL, NULL, ?3, ?3)",
            params![&op_id, &partial_str, &started_utc],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        Ok(())
    })?;

    let copy_and_verify_res = (|| -> Result<(String, u64), String> {
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; COPY_CHUNK_BYTES];
        let mut copied: u64 = 0;

        loop {
            if session_cancel.is_cancelled() {
                return Err("STORAGE_SESSION_CANCELLED".to_string());
            }
            if job_cancel.is_cancelled() {
                return Err("STORAGE_JOB_CANCELLED".to_string());
            }
            let n = validated_src
                .file
                .read(&mut buf)
                .map_err(|e| format!("STORAGE_ERR_IO: Erro de leitura na origem: {e}"))?;
            if n == 0 {
                break;
            }
            std::io::Write::write_all(&mut partial_file, &buf[..n])
                .map_err(|e| format!("STORAGE_ERR_IO: Erro de gravação em .partial: {e}"))?;
            hasher.update(&buf[..n]);
            copied = copied.saturating_add(n as u64);
            on_bytes_copied(n as u64);
        }

        partial_file
            .sync_all()
            .map_err(|e| format!("STORAGE_ERR_IO: Falha em fsync do .partial: {e}"))?;
        drop(partial_file);

        // Revalida que o arquivo original não sofreu mutação concorrente durante a leitura
        verify_open_source_unchanged(
            &validated_src.file,
            &validated_src.physical_file_id,
            validated_src.size_bytes,
            validated_src.mtime_ms,
        )?;
        if copied != validated_src.size_bytes {
            return Err(
                "STORAGE_ERR_SOURCE_MODIFIED_DURING_COPY: Tamanho lido diverge dos metadados iniciais."
                    .to_string(),
            );
        }

        let computed_sha256 = hex::encode(hasher.finalize());

        // Releitura física de `.partial` em disco para comprovar integridade pós-fsync antes da promoção
        let mut reread_file = fs::File::open(&partial_path).map_err(|e| {
            format!("STORAGE_ERR_IO: Falha ao reabrir .partial para verificação: {e}")
        })?;
        let mut verify_hasher = Sha256::new();
        let mut verified_len: u64 = 0;
        loop {
            if session_cancel.is_cancelled() {
                return Err("STORAGE_SESSION_CANCELLED".to_string());
            }
            let n = reread_file
                .read(&mut buf)
                .map_err(|e| format!("STORAGE_ERR_IO: Falha na releitura de verificação: {e}"))?;
            if n == 0 {
                break;
            }
            verify_hasher.update(&buf[..n]);
            verified_len = verified_len.saturating_add(n as u64);
        }
        let disk_sha256 = hex::encode(verify_hasher.finalize());
        if verified_len != copied || disk_sha256 != computed_sha256 {
            return Err(
                "STORAGE_ERR_IO: Corrupção detectada na releitura física do arquivo .partial."
                    .to_string(),
            );
        }

        Ok((computed_sha256, copied))
    })();

    let (plaintext_sha256, plaintext_size_bytes) = match copy_and_verify_res {
        Ok(pair) => pair,
        Err(err) => {
            let _ = fs::remove_file(&partial_path);
            let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
            let _ = storage_db.with_writer(|conn| {
                let _ = conn.execute(
                    "UPDATE operation_journal SET phase_state = 'ROLLED_BACK', step = 'ABORTED_BEFORE_COMMIT', updated_utc = ?1 WHERE op_id = ?2",
                    params![&now_utc, &op_id],
                );
                Ok(())
            });
            return Err(err);
        }
    };

    // Promoção atômica sob `BEGIN IMMEDIATE` com deduplicação concorrente via `idx_content_verified_sha256`
    let store_root = storage_db.store_dir().to_path_buf();
    let source_os_path = source_path.to_string_lossy().into_owned();
    let size_i64 = i64::try_from(plaintext_size_bytes)
        .map_err(|_| "STORAGE_ERR_VALIDATION: Arquivo excede limite i64.".to_string())?;

    let promote_res = storage_db.with_writer(|conn| {
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|e| format!("STORAGE_ERR_DB: Falha em BEGIN IMMEDIATE: {e}"))?;
        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

        tx.execute(
            "UPDATE operation_journal
             SET phase_state = 'STAGED_VERIFIED', step = 'PROMOTING_DEDUP', expected_sha256 = ?1, updated_utc = ?2
             WHERE op_id = ?3",
            params![&plaintext_sha256, &now_utc, &op_id],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        let existing_verified: Option<(String, String)> = tx
            .query_row(
                "SELECT object_id, blob_rel_path
                 FROM content_objects
                 WHERE plaintext_sha256 = ?1 AND local_state = 'VERIFIED'",
                params![&plaintext_sha256],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        let mut discard_partial_after_commit = false;
        let winning_object_id = if let Some((existing_obj_id, rel_path)) = existing_verified {
            let existing_blob_path = store_root.join(&rel_path);
            let blob_intact = fs::symlink_metadata(&existing_blob_path)
                .map(|m| m.file_type().is_file() && m.len() == plaintext_size_bytes)
                .unwrap_or(false);

            if blob_intact {
                // Deduplicação concorrente: reutiliza o `object_id` vencedor já VERIFIED!
                discard_partial_after_commit = true;
                existing_obj_id
            } else {
                // O blob anterior desapareceu ou corrompeu: marca MISSING_BLOB + tombstone sem invalidar backups antigos
                tx.execute(
                    "UPDATE content_objects SET local_state = 'MISSING_BLOB' WHERE object_id = ?1",
                    params![&existing_obj_id],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                tx.execute(
                    "INSERT OR IGNORE INTO gc_tombstones (object_id, deleted_utc, reason)
                     VALUES (?1, ?2, 'REPLACED_CORRUPTED')",
                    params![&existing_obj_id, &now_utc],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

                let fresh_id = Uuid::new_v4().to_string();
                let rel = format!("managed/{fresh_id}.bin");
                let final_blob_path = store_root.join(&rel);
                atomic_install_noreplace(&partial_path, &final_blob_path)
                    .map_err(|e| format!("STORAGE_ERR_IO: Falha ao instalar blob reparado: {e}"))?;
                tx.execute(
                    "INSERT INTO content_objects (
                        object_id, plaintext_sha256, plaintext_size_bytes, ciphertext_sha256,
                        ciphertext_size_bytes, format_version, wrapped_fek_aead, volume_id,
                        blob_rel_path, local_state, protection_state
                     ) VALUES (?1, ?2, ?3, NULL, NULL, NULL, NULL, 'internal', ?4, 'VERIFIED', 'PLAIN_MANAGED')",
                    params![&fresh_id, &plaintext_sha256, size_i64, &rel],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                fresh_id
            }
        } else {
            // Verifica se existem objetos antigos CORRUPTED/MISSING_BLOB com esse hash para registrar em gc_tombstones
            let mut damaged_ids = Vec::<String>::new();
            {
                let mut st = tx
                    .prepare(
                        "SELECT object_id FROM content_objects
                         WHERE plaintext_sha256 = ?1 AND local_state IN ('CORRUPTED', 'MISSING_BLOB')",
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                let rows = st
                    .query_map(params![&plaintext_sha256], |r| r.get::<_, String>(0))
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                for r in rows {
                    damaged_ids.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
                }
            }
            for old_damaged in damaged_ids {
                tx.execute(
                    "INSERT OR IGNORE INTO gc_tombstones (object_id, deleted_utc, reason)
                     VALUES (?1, ?2, 'REPLACED_CORRUPTED')",
                    params![old_damaged, &now_utc],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            }

            let fresh_id = Uuid::new_v4().to_string();
            let rel = format!("managed/{fresh_id}.bin");
            let final_blob_path = store_root.join(&rel);
            atomic_install_noreplace(&partial_path, &final_blob_path)
                .map_err(|e| format!("STORAGE_ERR_IO: Falha na instalação atômica do blob: {e}"))?;
            tx.execute(
                "INSERT INTO content_objects (
                    object_id, plaintext_sha256, plaintext_size_bytes, ciphertext_sha256,
                    ciphertext_size_bytes, format_version, wrapped_fek_aead, volume_id,
                    blob_rel_path, local_state, protection_state
                 ) VALUES (?1, ?2, ?3, NULL, NULL, NULL, NULL, 'internal', ?4, 'VERIFIED', 'PLAIN_MANAGED')",
                params![&fresh_id, &plaintext_sha256, size_i64, &rel],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            fresh_id
        };

        match target {
            ImportTarget::NewFileInFolder { folder_id } => {
                let file_id = Uuid::new_v4().to_string();
                tx.execute(
                    "INSERT INTO vault_files (
                        file_id, folder_id, display_name, extension, mime_type, category,
                        is_favorited, catalog_state, trashed_utc, created_utc, updated_utc
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, 'ACTIVE', NULL, ?7, ?7)",
                    params![
                        &file_id,
                        folder_id,
                        &validated_src.display_name,
                        &validated_src.extension,
                        &validated_src.mime_type,
                        validated_src.category,
                        &now_utc,
                    ],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

                tx.execute(
                    "INSERT INTO file_versions (file_id, version_number, object_id, created_utc)
                     VALUES (?1, 1, ?2, ?3)",
                    params![&file_id, &winning_object_id, &now_utc],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

                tx.execute(
                    "INSERT INTO local_file_sources (
                        file_id, source_device_id, os_path, physical_file_id,
                        source_size_bytes, source_mtime_ms, expected_sha256, link_state, updated_utc
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'LINKED_VERIFIED', ?8)",
                    params![
                        &file_id,
                        writer_device_id,
                        &source_os_path,
                        &validated_src.physical_file_id,
                        size_i64,
                        validated_src.mtime_ms,
                        &plaintext_sha256,
                        &now_utc,
                    ],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            }
            ImportTarget::NewVersionOfFile { file_id } => {
                let max_ver: i64 = tx
                    .query_row(
                        "SELECT COALESCE(MAX(version_number), 0) FROM file_versions WHERE file_id = ?1",
                        params![file_id],
                        |r| r.get(0),
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                let next_ver = max_ver + 1;

                tx.execute(
                    "INSERT INTO file_versions (file_id, version_number, object_id, created_utc)
                     VALUES (?1, ?2, ?3, ?4)",
                    params![file_id, next_ver, &winning_object_id, &now_utc],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

                tx.execute(
                    "UPDATE vault_files
                     SET extension = ?1, mime_type = ?2, category = ?3, updated_utc = ?4
                     WHERE file_id = ?5",
                    params![
                        &validated_src.extension,
                        &validated_src.mime_type,
                        validated_src.category,
                        &now_utc,
                        file_id,
                    ],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

                tx.execute(
                    "INSERT INTO local_file_sources (
                        file_id, source_device_id, os_path, physical_file_id,
                        source_size_bytes, source_mtime_ms, expected_sha256, link_state, updated_utc
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'LINKED_VERIFIED', ?8)
                     ON CONFLICT(file_id) DO UPDATE SET
                        source_device_id = excluded.source_device_id,
                        os_path = excluded.os_path,
                        physical_file_id = excluded.physical_file_id,
                        source_size_bytes = excluded.source_size_bytes,
                        source_mtime_ms = excluded.source_mtime_ms,
                        expected_sha256 = excluded.expected_sha256,
                        link_state = 'LINKED_VERIFIED',
                        updated_utc = excluded.updated_utc",
                    params![
                        file_id,
                        writer_device_id,
                        &source_os_path,
                        &validated_src.physical_file_id,
                        size_i64,
                        validated_src.mtime_ms,
                        &plaintext_sha256,
                        &now_utc,
                    ],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            }
        }

        tx.execute(
            "UPDATE operation_journal
             SET phase_state = 'COMPLETED', step = 'DONE', object_id = ?1, updated_utc = ?2
             WHERE op_id = ?3",
            params![&winning_object_id, &now_utc, &op_id],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        Ok((winning_object_id, discard_partial_after_commit))
    });

    match promote_res {
        Ok((obj_id, discard_partial)) => {
            if discard_partial {
                let _ = fs::remove_file(&partial_path);
            }
            Ok(obj_id)
        }
        Err(err) => {
            let _ = fs::remove_file(&partial_path);
            Err(err)
        }
    }
}

/// Resultado consolidado da auditoria local de integridade (`VERIFY_INTEGRITY_LOCAL`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalIntegrityAuditReport {
    pub checked_objects: usize,
    pub corrupted_objects: usize,
    pub missing_objects: usize,
}

pub fn verify_local_blobs_integrity_blocking(
    storage_db: &StorageDatabase,
    session_cancel: &CancellationToken,
    job_cancel: &CancellationToken,
    on_object_checked: &mut dyn FnMut(u64, usize),
) -> Result<LocalIntegrityAuditReport, String> {
    let store_root: PathBuf = storage_db.store_dir().to_path_buf();

    let records: Vec<(
        String,
        String,
        u64,
        String,
        Option<String>,
        String,
        String,
        String,
    )> = storage_db.with_writer(|conn| {
        StorageDatabase::run_three_pragmas_on_conn(conn)?;
        let mut st = conn
            .prepare(
                "SELECT co.object_id, co.plaintext_sha256, co.plaintext_size_bytes,
                            co.blob_rel_path, co.ciphertext_sha256,
                            v.id, v.root_path, v.state
                     FROM content_objects co
                     JOIN volumes v ON v.id = co.volume_id
                     WHERE co.local_state = 'VERIFIED'",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map([], |r| {
                let sz: i64 = r.get(2)?;
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    u64::try_from(sz).unwrap_or(0),
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                ))
            })
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let mut list = Vec::new();
        for r in rows {
            list.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
        Ok(list)
    })?;

    let mut checked_objects = 0usize;
    let mut corrupted_objects = 0usize;
    let mut missing_objects = 0usize;
    let mut buf = vec![0u8; COPY_CHUNK_BYTES];

    for (
        idx,
        (object_id, plain_sha, expected_size, rel_path, cipher_sha, vol_id, vol_root, vol_state),
    ) in records.into_iter().enumerate()
    {
        if session_cancel.is_cancelled() {
            return Err("STORAGE_SESSION_CANCELLED".to_string());
        }
        if job_cancel.is_cancelled() {
            return Err("STORAGE_JOB_CANCELLED".to_string());
        }

        // Princípio 3: volume externo desconectado JAMAIS marca blobs como MISSING_BLOB/corrompidos!
        if vol_state == crate::modules::storage_manager::volumes::VOLUME_STATE_OFFLINE
            || !crate::modules::storage_manager::volumes::probe_volume_online(Path::new(&vol_root))
        {
            let _ = vol_id;
            continue;
        }

        let blob_path = PathBuf::from(&vol_root).join(&rel_path);
        let blob_path = if blob_path.exists() {
            blob_path
        } else {
            store_root.join(&rel_path)
        };
        let Ok(meta) = fs::symlink_metadata(&blob_path) else {
            missing_objects += 1;
            let _ = storage_db.with_writer(|conn| {
                conn.execute(
                    "UPDATE content_objects SET local_state = 'MISSING_BLOB' WHERE object_id = ?1",
                    params![&object_id],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                Ok(())
            });
            continue;
        };

        if !meta.file_type().is_file() {
            corrupted_objects += 1;
            let _ = storage_db.with_writer(|conn| {
                conn.execute(
                    "UPDATE content_objects SET local_state = 'CORRUPTED' WHERE object_id = ?1",
                    params![&object_id],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                Ok(())
            });
            continue;
        }

        let mut f = fs::File::open(&blob_path)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao abrir blob sob custódia: {e}"))?;
        let mut hasher = Sha256::new();
        let mut read_bytes = 0u64;
        loop {
            if session_cancel.is_cancelled() {
                return Err("STORAGE_SESSION_CANCELLED".to_string());
            }
            let n = f
                .read(&mut buf)
                .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler blob sob custódia: {e}"))?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
            read_bytes = read_bytes.saturating_add(n as u64);
        }
        let actual_hash = hex::encode(hasher.finalize());
        let expected_hash = cipher_sha.as_deref().unwrap_or(plain_sha.as_str());

        if actual_hash != expected_hash || (cipher_sha.is_none() && read_bytes != expected_size) {
            corrupted_objects += 1;
            let _ = storage_db.with_writer(|conn| {
                conn.execute(
                    "UPDATE content_objects SET local_state = 'CORRUPTED' WHERE object_id = ?1",
                    params![&object_id],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                Ok(())
            });
        }

        checked_objects += 1;
        on_object_checked(read_bytes, idx + 1);
    }

    Ok(LocalIntegrityAuditReport {
        checked_objects,
        corrupted_objects,
        missing_objects,
    })
}

// ----------------------------------------------------------------------
// Operações de Catálogo da Fase 1B: Favoritos, Renomear, Mover, Versões,
// Overview, Séries de Atividade e Publicações Públicas (`managed-pins.json`)
// ----------------------------------------------------------------------

use crate::modules::ipfs::models::ManagedPinRecord;
use crate::modules::storage_manager::models::{
    DeleteOldVersionsResult, FileVersionItem, MoveItemsResult, PublicPublicationItem,
    RenameItemResult, StorageActivityBucket, StorageActivitySeries, StorageCategoryStat,
    StorageOverview, ToggleFavoriteResult,
};

fn validate_item_display_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let count = trimmed.chars().count();
    if trimmed.is_empty()
        || count > 255
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed == "."
        || trimmed == ".."
        || trimmed.chars().any(char::is_control)
    {
        return Err(
            "STORAGE_ERR_VALIDATION: Nome inválido (1..=255 caracteres, sem '/', '\\' ou caracteres de controle)."
                .to_string(),
        );
    }
    Ok(trimmed.to_string())
}

pub fn toggle_favorite_in_conn(
    conn: &mut Connection,
    item_type: &str,
    item_id: &str,
    is_favorited: bool,
) -> Result<ToggleFavoriteResult, String> {
    let fav_val = if is_favorited { 1i64 } else { 0i64 };
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    let rows = match item_type {
        "file" => conn
            .execute(
                "UPDATE vault_files SET is_favorited = ?1, updated_utc = ?2 WHERE file_id = ?3",
                params![fav_val, &now_utc, item_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?,
        "folder" => {
            if item_id == SYSTEM_TRASH_HOLDING_FOLDER_ID {
                return Err("STORAGE_ERR_SYSTEM_FOLDER: Pasta reservada.".to_string());
            }
            conn.execute(
                "UPDATE vault_folders SET is_favorited = ?1 WHERE id = ?2",
                params![fav_val, item_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        }
        _ => {
            return Err(
                "STORAGE_ERR_VALIDATION: item_type inválido (use 'file' ou 'folder').".to_string(),
            );
        }
    };

    if rows == 0 {
        return Err("STORAGE_ERR_NOT_FOUND: Item não encontrado no catálogo.".to_string());
    }

    Ok(ToggleFavoriteResult {
        item_type: item_type.to_string(),
        item_id: item_id.to_string(),
        is_favorited,
    })
}

pub fn rename_item_in_conn(
    conn: &mut Connection,
    item_type: &str,
    item_id: &str,
    new_name: &str,
) -> Result<RenameItemResult, String> {
    let clean_name = validate_item_display_name(new_name)?;
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    match item_type {
        "file" => {
            let ext = Path::new(&clean_name)
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_ascii_lowercase())
                .unwrap_or_default();
            let updated = tx
                .execute(
                    "UPDATE vault_files
                     SET display_name = ?1, extension = ?2, updated_utc = ?3
                     WHERE file_id = ?4",
                    params![&clean_name, &ext, &now_utc, item_id],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if updated == 0 {
                return Err("STORAGE_ERR_NOT_FOUND: Arquivo não encontrado.".to_string());
            }
        }
        "folder" => {
            if item_id == SYSTEM_TRASH_HOLDING_FOLDER_ID {
                return Err("STORAGE_ERR_SYSTEM_FOLDER: Pasta reservada.".to_string());
            }
            let parent_id: Option<String> = tx
                .query_row(
                    "SELECT parent_id FROM vault_folders WHERE id = ?1",
                    params![item_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
                .ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Pasta não encontrada.".to_string())?;

            let dup: bool = match parent_id {
                Some(ref pid) => tx
                    .query_row(
                        "SELECT EXISTS(
                            SELECT 1 FROM vault_folders
                            WHERE parent_id = ?1 AND lower(name) = lower(?2) AND id != ?3
                        )",
                        params![pid, &clean_name, item_id],
                        |r| r.get(0),
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?,
                None => tx
                    .query_row(
                        "SELECT EXISTS(
                            SELECT 1 FROM vault_folders
                            WHERE parent_id IS NULL AND lower(name) = lower(?1) AND id != ?2 AND id != ?3
                        )",
                        params![&clean_name, item_id, SYSTEM_TRASH_HOLDING_FOLDER_ID],
                        |r| r.get(0),
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?,
            };
            if dup {
                return Err(
                    "STORAGE_ERR_CONFLICT: Já existe uma pasta com este nome neste nível."
                        .to_string(),
                );
            }

            tx.execute(
                "UPDATE vault_folders SET name = ?1 WHERE id = ?2",
                params![&clean_name, item_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }
        _ => {
            return Err(
                "STORAGE_ERR_VALIDATION: item_type inválido (use 'file' ou 'folder').".to_string(),
            );
        }
    }

    tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    Ok(RenameItemResult {
        item_type: item_type.to_string(),
        item_id: item_id.to_string(),
        new_name: clean_name,
    })
}

pub fn move_items_in_conn(
    conn: &mut Connection,
    file_ids: &[String],
    folder_ids: &[String],
    target_folder_id: &str,
) -> Result<MoveItemsResult, String> {
    if target_folder_id == SYSTEM_TRASH_HOLDING_FOLDER_ID {
        return Err("STORAGE_ERR_SYSTEM_FOLDER: Destino reservado.".to_string());
    }
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let target_exists: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM vault_folders WHERE id = ?1)",
            params![target_folder_id],
            |r| r.get(0),
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    if !target_exists {
        return Err("STORAGE_ERR_NOT_FOUND: Pasta de destino não encontrada.".to_string());
    }

    // Impede mover pasta para si mesma ou para dentro de sua própria subárvore
    for fid in folder_ids {
        if fid == SYSTEM_TRASH_HOLDING_FOLDER_ID {
            return Err("STORAGE_ERR_SYSTEM_FOLDER: Pasta reservada.".to_string());
        }
        if fid == target_folder_id {
            return Err(
                "STORAGE_ERR_VALIDATION: Não é possível mover uma pasta para dentro de si mesma."
                    .to_string(),
            );
        }
        let is_descendant: bool = tx
            .query_row(
                "WITH RECURSIVE anc(id, parent_id) AS (
                    SELECT id, parent_id FROM vault_folders WHERE id = ?1
                    UNION ALL
                    SELECT vf.id, vf.parent_id
                    FROM vault_folders vf
                    JOIN anc a ON vf.id = a.parent_id
                 )
                 SELECT EXISTS(SELECT 1 FROM anc WHERE id = ?2)",
                params![target_folder_id, fid],
                |r| r.get(0),
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        if is_descendant {
            return Err(
                "STORAGE_ERR_VALIDATION: Não é possível mover uma pasta para dentro de um descendente."
                    .to_string(),
            );
        }
    }

    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let mut moved_files_count = 0usize;
    for file_id in file_ids {
        moved_files_count += tx
            .execute(
                "UPDATE vault_files SET folder_id = ?1, updated_utc = ?2 WHERE file_id = ?3",
                params![target_folder_id, &now_utc, file_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    }

    let mut moved_folders_count = 0usize;
    for fid in folder_ids {
        moved_folders_count += tx
            .execute(
                "UPDATE vault_folders SET parent_id = ?1 WHERE id = ?2",
                params![target_folder_id, fid],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    }

    tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    Ok(MoveItemsResult {
        moved_files_count,
        moved_folders_count,
        target_folder_id: target_folder_id.to_string(),
    })
}

pub fn list_file_versions_in_conn(
    conn: &Connection,
    file_id: &str,
) -> Result<Vec<FileVersionItem>, String> {
    let exists: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM vault_files WHERE file_id = ?1)",
            params![file_id],
            |r| r.get(0),
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    if !exists {
        return Err("STORAGE_ERR_NOT_FOUND: Arquivo não encontrado.".to_string());
    }

    let mut stmt = conn
        .prepare(
            "SELECT fv.file_id, fv.version_number, fv.object_id,
                    co.plaintext_size_bytes, co.plaintext_sha256,
                    co.local_state, co.protection_state, fv.created_utc
             FROM file_versions fv
             JOIN content_objects co ON co.object_id = fv.object_id
             WHERE fv.file_id = ?1
             ORDER BY fv.version_number DESC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let rows = stmt
        .query_map(params![file_id], |r| {
            Ok(FileVersionItem {
                file_id: r.get(0)?,
                version_number: u32::try_from(r.get::<_, i64>(1)?).unwrap_or(1),
                object_id: r.get(2)?,
                size_bytes: u64::try_from(r.get::<_, i64>(3)?).unwrap_or(0),
                plaintext_sha256: r.get(4)?,
                local_state: r.get(5)?,
                protection_state: r.get(6)?,
                created_utc: r.get(7)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
    }
    Ok(out)
}

pub fn delete_old_versions_in_conn(
    conn: &mut Connection,
    file_id: &str,
    keep_latest_count: u32,
) -> Result<DeleteOldVersionsResult, String> {
    let keep = keep_latest_count.max(1);
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let mut versions = Vec::<(i64, String)>::new();
    {
        let mut st = tx
            .prepare(
                "SELECT version_number, object_id
                 FROM file_versions
                 WHERE file_id = ?1
                 ORDER BY version_number DESC",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map(params![file_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for r in rows {
            versions.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
    }

    if versions.is_empty() {
        return Err("STORAGE_ERR_NOT_FOUND: Arquivo sem versões no catálogo.".to_string());
    }

    let kept_version_number = u32::try_from(versions[0].0).unwrap_or(1);
    let to_delete = if versions.len() > keep as usize {
        versions[keep as usize..].to_vec()
    } else {
        Vec::new()
    };

    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let mut tombstoned_objects_count = 0usize;
    for (ver_num, obj_id) in &to_delete {
        tx.execute(
            "DELETE FROM file_versions WHERE file_id = ?1 AND version_number = ?2",
            params![file_id, ver_num],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        let still_referenced: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM file_versions WHERE object_id = ?1)",
                params![obj_id],
                |r| r.get(0),
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        if !still_referenced {
            let inserted = tx
                .execute(
                    "INSERT OR IGNORE INTO gc_tombstones (object_id, deleted_utc, reason)
                     VALUES (?1, ?2, 'VERSION_PRUNED')",
                    params![obj_id, &now_utc],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if inserted > 0 {
                tombstoned_objects_count += 1;
            }
        }
    }

    tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    Ok(DeleteOldVersionsResult {
        file_id: file_id.to_string(),
        deleted_versions_count: to_delete.len(),
        tombstoned_objects_count,
        kept_version_number,
    })
}

pub fn get_overview_in_conn(conn: &Connection) -> Result<StorageOverview, String> {
    let total_files: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM vault_files WHERE catalog_state = 'ACTIVE'",
            [],
            |r| r.get(0),
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let trashed_files_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM vault_files WHERE catalog_state = 'TRASHED'",
            [],
            |r| r.get(0),
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let total_versions: i64 = conn
        .query_row("SELECT COUNT(*) FROM file_versions", [], |r| r.get(0))
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let total_managed_bytes: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(plaintext_size_bytes), 0)
             FROM content_objects
             WHERE local_state = 'VERIFIED'",
            [],
            |r| r.get(0),
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let active_jobs_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM jobs WHERE state IN ('QUEUED', 'RUNNING')",
            [],
            |r| r.get(0),
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let public_publications_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM public_publications", [], |r| r.get(0))
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let mut imported_unencrypted_count = 0usize;
    let mut protected_local_count = 0usize;
    let mut protected_synced_count = 0usize;
    {
        let mut st = conn
            .prepare(
                "SELECT co.protection_state,
                        EXISTS(
                            SELECT 1 FROM sync_replicas sr
                            WHERE sr.object_id = co.object_id
                              AND sr.replica_state IN ('SYNCED', 'PINNED')
                        ) AS has_remote
                 FROM vault_files vf
                 JOIN file_versions fv
                   ON fv.file_id = vf.file_id
                  AND fv.version_number = (
                      SELECT MAX(fv2.version_number) FROM file_versions fv2 WHERE fv2.file_id = vf.file_id
                  )
                 JOIN content_objects co ON co.object_id = fv.object_id
                 WHERE vf.catalog_state = 'ACTIVE'",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? != 0))
            })
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for r in rows {
            let (prot, synced) = r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            match CustodyVisualBadge::from_states(&prot, synced) {
                CustodyVisualBadge::ImportedUnencrypted => imported_unencrypted_count += 1,
                CustodyVisualBadge::ProtectedLocal => protected_local_count += 1,
                CustodyVisualBadge::ProtectedSynced => protected_synced_count += 1,
            }
        }
    }

    let mut categories = Vec::<StorageCategoryStat>::new();
    {
        let mut st = conn
            .prepare(
                "SELECT vf.category, COUNT(*), COALESCE(SUM(co.plaintext_size_bytes), 0)
                 FROM vault_files vf
                 JOIN file_versions fv
                   ON fv.file_id = vf.file_id
                  AND fv.version_number = (
                      SELECT MAX(fv2.version_number) FROM file_versions fv2 WHERE fv2.file_id = vf.file_id
                  )
                 JOIN content_objects co ON co.object_id = fv.object_id
                 WHERE vf.catalog_state = 'ACTIVE'
                 GROUP BY vf.category
                 ORDER BY vf.category ASC",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map([], |r| {
                Ok(StorageCategoryStat {
                    category: r.get(0)?,
                    files_count: usize::try_from(r.get::<_, i64>(1)?).unwrap_or(0),
                    total_bytes: u64::try_from(r.get::<_, i64>(2)?).unwrap_or(0),
                })
            })
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for r in rows {
            categories.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
    }

    Ok(StorageOverview {
        total_files: usize::try_from(total_files).unwrap_or(0),
        total_versions: usize::try_from(total_versions).unwrap_or(0),
        total_managed_bytes: u64::try_from(total_managed_bytes).unwrap_or(0),
        imported_unencrypted_count,
        protected_local_count,
        protected_synced_count,
        trashed_files_count: usize::try_from(trashed_files_count).unwrap_or(0),
        active_jobs_count: usize::try_from(active_jobs_count).unwrap_or(0),
        public_publications_count: usize::try_from(public_publications_count).unwrap_or(0),
        categories,
    })
}

pub fn get_activity_series_in_conn(
    conn: &Connection,
    period: &str,
) -> Result<StorageActivitySeries, String> {
    let (normalized_period, key_expr) = match period {
        "Semanal" | "weekly" => ("Semanal", "substr(created_utc, 1, 10)"),
        "Mensal" | "monthly" => ("Mensal", "substr(created_utc, 1, 7)"),
        "Anual" | "yearly" => ("Anual", "substr(created_utc, 1, 4)"),
        _ => {
            return Err(
                "STORAGE_ERR_VALIDATION: Período inválido (use 'Semanal', 'Mensal' ou 'Anual')."
                    .to_string(),
            );
        }
    };

    let sql = format!(
        "SELECT {key_expr} AS bucket,
                SUM(CASE WHEN category = 'photos' THEN 1 ELSE 0 END) AS images,
                SUM(CASE WHEN category IN ('videos', 'audio') THEN 1 ELSE 0 END) AS media,
                SUM(CASE WHEN category = 'documents' THEN 1 ELSE 0 END) AS documents,
                SUM(CASE WHEN category = 'other' THEN 1 ELSE 0 END) AS other
         FROM vault_files
         WHERE catalog_state = 'ACTIVE'
         GROUP BY bucket
         ORDER BY bucket ASC
         LIMIT 24"
    );

    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let rows = stmt
        .query_map([], |r| {
            Ok(StorageActivityBucket {
                label: r.get(0)?,
                images: usize::try_from(r.get::<_, i64>(1)?).unwrap_or(0),
                media: usize::try_from(r.get::<_, i64>(2)?).unwrap_or(0),
                documents: usize::try_from(r.get::<_, i64>(3)?).unwrap_or(0),
                other: usize::try_from(r.get::<_, i64>(4)?).unwrap_or(0),
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let mut buckets = Vec::new();
    for r in rows {
        buckets.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
    }

    Ok(StorageActivitySeries {
        period: normalized_period.to_string(),
        buckets,
    })
}

fn normalize_sha256_64hex(raw: &str) -> String {
    let stripped = raw
        .trim()
        .strip_prefix("0x")
        .or_else(|| raw.trim().strip_prefix("0X"))
        .unwrap_or(raw.trim())
        .to_ascii_lowercase();
    if stripped.len() == 64 && stripped.bytes().all(|b| b.is_ascii_hexdigit()) {
        stripped
    } else {
        let mut h = Sha256::new();
        h.update(raw.as_bytes());
        hex::encode(h.finalize())
    }
}

/// Migração idempotente `managed-pins.json -> public_publications` (somente DevOS Node).
pub fn migrate_legacy_managed_pins_in_conn(
    conn: &mut Connection,
    records: &[ManagedPinRecord],
) -> Result<usize, String> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let mut inserted = 0usize;

    for rec in records {
        let pub_id = Uuid::new_v4().to_string();
        let sha = normalize_sha256_64hex(&rec.original_sha256);
        let size_i64 = i64::try_from(rec.size_bytes).unwrap_or(0).max(0);
        let pin_type = match rec.pin_type.as_str() {
            "recursive" | "direct" | "indirect" => rec.pin_type.as_str(),
            _ => "recursive",
        };
        let repo_ctx = if rec.repo_context.trim().is_empty() {
            "shared_or_external"
        } else {
            rec.repo_context.as_str()
        };
        let display_name = if rec.name.trim().is_empty() {
            rec.cid.as_str()
        } else {
            rec.name.as_str()
        };

        let n = tx
            .execute(
                "INSERT OR IGNORE INTO public_publications (
                    pub_id, display_name, cid, repo_context, pin_type,
                    plaintext_sha256, size_bytes, origin, published_utc
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'legacy_managed_pins', ?8)",
                params![
                    &pub_id,
                    display_name,
                    &rec.cid,
                    repo_ctx,
                    pin_type,
                    &sha,
                    size_i64,
                    &rec.pinned_at_utc,
                ],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        inserted += n;
    }

    tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    Ok(inserted)
}

pub fn record_public_publication_in_conn(
    conn: &Connection,
    display_name: &str,
    cid: &str,
    repo_context: &str,
    pin_type: &str,
    plaintext_sha256: &str,
    size_bytes: u64,
    origin: &str,
    published_utc: &str,
) -> Result<PublicPublicationItem, String> {
    let pub_id = Uuid::new_v4().to_string();
    let sha = normalize_sha256_64hex(plaintext_sha256);
    let safe_pin_type = match pin_type {
        "recursive" | "direct" | "indirect" => pin_type,
        _ => "recursive",
    };
    let safe_origin = match origin {
        "devos_upload" | "legacy_managed_pins" | "user_publish" => origin,
        _ => "user_publish",
    };
    let size_i64 = i64::try_from(size_bytes).unwrap_or(0).max(0);
    let repo_ctx = if repo_context.trim().is_empty() {
        "shared_or_external"
    } else {
        repo_context
    };

    conn.execute(
        "INSERT OR IGNORE INTO public_publications (
            pub_id, display_name, cid, repo_context, pin_type,
            plaintext_sha256, size_bytes, origin, published_utc
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            &pub_id,
            display_name,
            cid,
            repo_ctx,
            safe_pin_type,
            &sha,
            size_i64,
            safe_origin,
            published_utc,
        ],
    )
    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    Ok(PublicPublicationItem {
        pub_id,
        display_name: display_name.to_string(),
        cid: cid.to_string(),
        repo_context: repo_ctx.to_string(),
        pin_type: safe_pin_type.to_string(),
        plaintext_sha256: sha,
        size_bytes,
        origin: safe_origin.to_string(),
        published_utc: published_utc.to_string(),
    })
}

pub fn list_public_publications_in_conn(
    conn: &Connection,
) -> Result<Vec<PublicPublicationItem>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT pub_id, display_name, cid, repo_context, pin_type,
                    plaintext_sha256, size_bytes, origin, published_utc
             FROM public_publications
             ORDER BY published_utc DESC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let rows = stmt
        .query_map([], |r| {
            Ok(PublicPublicationItem {
                pub_id: r.get(0)?,
                display_name: r.get(1)?,
                cid: r.get(2)?,
                repo_context: r.get(3)?,
                pin_type: r.get(4)?,
                plaintext_sha256: r.get(5)?,
                size_bytes: u64::try_from(r.get::<_, i64>(6)?).unwrap_or(0),
                origin: r.get(7)?,
                published_utc: r.get(8)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
    }
    Ok(out)
}

/// Metadados necessários para publicação pública Caminho B (`ipfs_publish_public(file_id)`).
#[derive(Debug, Clone)]
pub struct CatalogPublishCandidate {
    pub file_id: String,
    pub display_name: String,
    pub object_id: String,
    pub blob_rel_path: String,
    pub plaintext_sha256: String,
    pub plaintext_size_bytes: u64,
    pub protection_state: String,
    pub local_state: String,
    pub wrapped_fek_aead: Option<String>,
    pub volume_id: String,
    pub volume_root_path: String,
    pub volume_state: String,
}

pub fn resolve_catalog_publish_candidate_in_conn(
    conn: &Connection,
    file_id: &str,
) -> Result<CatalogPublishCandidate, String> {
    conn.query_row(
        "SELECT vf.file_id, vf.display_name, co.object_id, co.blob_rel_path,
                co.plaintext_sha256, co.plaintext_size_bytes, co.protection_state, co.local_state,
                co.wrapped_fek_aead, v.id, v.root_path, v.state
         FROM vault_files vf
         JOIN file_versions fv
           ON fv.file_id = vf.file_id
          AND fv.version_number = (
              SELECT MAX(fv2.version_number) FROM file_versions fv2 WHERE fv2.file_id = vf.file_id
          )
         JOIN content_objects co ON co.object_id = fv.object_id
         JOIN volumes v ON v.id = co.volume_id
         WHERE vf.file_id = ?1 AND vf.catalog_state = 'ACTIVE'",
        params![file_id],
        |r| {
            Ok(CatalogPublishCandidate {
                file_id: r.get(0)?,
                display_name: r.get(1)?,
                object_id: r.get(2)?,
                blob_rel_path: r.get(3)?,
                plaintext_sha256: r.get(4)?,
                plaintext_size_bytes: u64::try_from(r.get::<_, i64>(5)?).unwrap_or(0),
                protection_state: r.get(6)?,
                local_state: r.get(7)?,
                wrapped_fek_aead: r.get(8)?,
                volume_id: r.get(9)?,
                volume_root_path: r.get(10)?,
                volume_state: r.get(11)?,
            })
        },
    )
    .optional()
    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    .ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Arquivo ativo não encontrado no catálogo.".to_string())
}

// ----------------------------------------------------------------------
// Operações da Fase 2: Lixeira em 2 Estágios, Cifragem em Lote e Resolução
// de Objetos para Preview (`devos-preview://`) / Exportação / Publicação
// ----------------------------------------------------------------------

use crate::modules::storage_manager::models::{
    PurgeTrashResult, RestoreFromTrashResult, TrashFilesResult,
};
use crate::modules::storage_manager::stream_crypto::encrypt_plain_file_to_devosenc_blocking;

#[derive(Debug, Clone)]
pub struct ResolvedVersionObject {
    pub file_id: String,
    pub display_name: String,
    pub extension: String,
    pub mime_type: String,
    pub object_id: String,
    pub blob_rel_path: String,
    pub plaintext_sha256: String,
    pub plaintext_size_bytes: u64,
    pub wrapped_fek_aead: Option<String>,
    pub protection_state: String,
    pub local_state: String,
    pub volume_id: String,
    pub volume_root_path: String,
    pub volume_state: String,
}

pub fn resolve_version_object_in_conn(
    conn: &Connection,
    file_id: &str,
    version: Option<u32>,
) -> Result<ResolvedVersionObject, String> {
    let row_opt = if let Some(ver) = version {
        conn.query_row(
            "SELECT vf.file_id, vf.display_name, vf.extension, vf.mime_type,
                    co.object_id, co.blob_rel_path, co.plaintext_sha256,
                    co.plaintext_size_bytes, co.wrapped_fek_aead,
                    co.protection_state, co.local_state,
                    v.id, v.root_path, v.state
             FROM vault_files vf
             JOIN file_versions fv ON fv.file_id = vf.file_id AND fv.version_number = ?2
             JOIN content_objects co ON co.object_id = fv.object_id
             JOIN volumes v ON v.id = co.volume_id
             WHERE vf.file_id = ?1",
            params![file_id, i64::from(ver)],
            |r| {
                Ok(ResolvedVersionObject {
                    file_id: r.get(0)?,
                    display_name: r.get(1)?,
                    extension: r.get(2)?,
                    mime_type: r.get(3)?,
                    object_id: r.get(4)?,
                    blob_rel_path: r.get(5)?,
                    plaintext_sha256: r.get(6)?,
                    plaintext_size_bytes: u64::try_from(r.get::<_, i64>(7)?).unwrap_or(0),
                    wrapped_fek_aead: r.get(8)?,
                    protection_state: r.get(9)?,
                    local_state: r.get(10)?,
                    volume_id: r.get(11)?,
                    volume_root_path: r.get(12)?,
                    volume_state: r.get(13)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    } else {
        conn.query_row(
            "SELECT vf.file_id, vf.display_name, vf.extension, vf.mime_type,
                    co.object_id, co.blob_rel_path, co.plaintext_sha256,
                    co.plaintext_size_bytes, co.wrapped_fek_aead,
                    co.protection_state, co.local_state,
                    v.id, v.root_path, v.state
             FROM vault_files vf
             JOIN file_versions fv
               ON fv.file_id = vf.file_id
              AND fv.version_number = (
                  SELECT MAX(fv2.version_number) FROM file_versions fv2 WHERE fv2.file_id = vf.file_id
              )
             JOIN content_objects co ON co.object_id = fv.object_id
             JOIN volumes v ON v.id = co.volume_id
             WHERE vf.file_id = ?1",
            params![file_id],
            |r| {
                Ok(ResolvedVersionObject {
                    file_id: r.get(0)?,
                    display_name: r.get(1)?,
                    extension: r.get(2)?,
                    mime_type: r.get(3)?,
                    object_id: r.get(4)?,
                    blob_rel_path: r.get(5)?,
                    plaintext_sha256: r.get(6)?,
                    plaintext_size_bytes: u64::try_from(r.get::<_, i64>(7)?).unwrap_or(0),
                    wrapped_fek_aead: r.get(8)?,
                    protection_state: r.get(9)?,
                    local_state: r.get(10)?,
                    volume_id: r.get(11)?,
                    volume_root_path: r.get(12)?,
                    volume_state: r.get(13)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    };

    row_opt.ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Arquivo ou versão não encontrados.".to_string())
}

pub fn trash_files_in_conn(
    conn: &mut Connection,
    file_ids: &[String],
) -> Result<TrashFilesResult, String> {
    if file_ids.is_empty() {
        return Ok(TrashFilesResult { trashed_count: 0 });
    }
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let mut trashed_count = 0usize;

    for fid in file_ids {
        trashed_count += tx
            .execute(
                "UPDATE vault_files
                 SET catalog_state = 'TRASHED', trashed_utc = ?1, updated_utc = ?1
                 WHERE file_id = ?2 AND catalog_state = 'ACTIVE'",
                params![&now_utc, fid],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    }
    tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    Ok(TrashFilesResult { trashed_count })
}

pub fn restore_from_trash_in_conn(
    conn: &mut Connection,
    file_ids: &[String],
) -> Result<RestoreFromTrashResult, String> {
    if file_ids.is_empty() {
        return Ok(RestoreFromTrashResult { restored_count: 0 });
    }
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let mut restored_count = 0usize;

    // Garante uma pasta de recuperação caso a pasta original tenha sido removida
    let mut fallback_folder_id: Option<String> = None;

    for fid in file_ids {
        let current_folder: Option<String> = tx
            .query_row(
                "SELECT folder_id FROM vault_files WHERE file_id = ?1 AND catalog_state = 'TRASHED'",
                params![fid],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let Some(folder_id) = current_folder else {
            continue;
        };

        let target_folder = if folder_id == SYSTEM_TRASH_HOLDING_FOLDER_ID {
            if let Some(ref existing) = fallback_folder_id {
                existing.clone()
            } else {
                let rec_id = Uuid::new_v4().to_string();
                let rec_name = "Restaurados da Lixeira";
                let found: Option<String> = tx
                    .query_row(
                        "SELECT id FROM vault_folders WHERE parent_id IS NULL AND name = ?1 LIMIT 1",
                        params![rec_name],
                        |r| r.get(0),
                    )
                    .optional()
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                let chosen = if let Some(id) = found {
                    id
                } else {
                    tx.execute(
                        "INSERT INTO vault_folders (id, parent_id, name, system_category, is_favorited, created_utc)
                         VALUES (?1, NULL, ?2, NULL, 0, ?3)",
                        params![&rec_id, rec_name, &now_utc],
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                    rec_id
                };
                fallback_folder_id = Some(chosen.clone());
                chosen
            }
        } else {
            folder_id
        };

        restored_count += tx
            .execute(
                "UPDATE vault_files
                 SET folder_id = ?1, catalog_state = 'ACTIVE', trashed_utc = NULL, updated_utc = ?2
                 WHERE file_id = ?3",
                params![&target_folder, &now_utc, fid],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    }

    tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    Ok(RestoreFromTrashResult { restored_count })
}

pub fn purge_trash_in_conn(
    conn: &mut Connection,
    file_ids: Option<&[String]>,
    confirm_only_copy: bool,
) -> Result<PurgeTrashResult, String> {
    if !confirm_only_copy {
        return Err(
            "STORAGE_ERR_VALIDATION: Esvaziar a lixeira exige confirmação explícita (confirmOnlyCopy = true)."
                .to_string(),
        );
    }

    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    let targets: Vec<String> = if let Some(ids) = file_ids
        && !ids.is_empty()
    {
        let mut out = Vec::new();
        for fid in ids {
            let is_trashed: bool = tx
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM vault_files WHERE file_id = ?1 AND catalog_state = 'TRASHED')",
                    params![fid],
                    |r| r.get(0),
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if is_trashed {
                out.push(fid.clone());
            }
        }
        out
    } else {
        let mut st = tx
            .prepare("SELECT file_id FROM vault_files WHERE catalog_state = 'TRASHED'")
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
        out
    };

    let mut purged_files_count = 0usize;
    let mut tombstoned_objects_count = 0usize;
    let mut deferred_by_retention = 0usize;

    for fid in targets {
        let mut obj_ids = Vec::<String>::new();
        {
            let mut st = tx
                .prepare("SELECT DISTINCT object_id FROM file_versions WHERE file_id = ?1")
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let rows = st
                .query_map(params![&fid], |r| r.get::<_, String>(0))
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            for r in rows {
                obj_ids.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
            }
        }

        // Verifica se algum objeto está retido em snapshot remoto ativo/retido
        let mut retained = false;
        for oid in &obj_ids {
            let is_ret: bool = tx
                .query_row(
                    "SELECT EXISTS(
                        SELECT 1 FROM remote_snapshot_object_refs sr
                        JOIN remote_snapshots rs
                          ON rs.snapshot_id = sr.snapshot_id AND rs.provider = sr.provider
                        WHERE sr.object_id = ?1 AND rs.retention_state IN ('ACTIVE', 'RETAINED')
                     )",
                    params![oid],
                    |r| r.get(0),
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if is_ret {
                retained = true;
                break;
            }
        }
        if retained {
            deferred_by_retention += 1;
            continue;
        }

        purged_files_count += tx
            .execute("DELETE FROM vault_files WHERE file_id = ?1", params![&fid])
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        for oid in obj_ids {
            let still_ref: bool = tx
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM file_versions WHERE object_id = ?1)",
                    params![&oid],
                    |r| r.get(0),
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if !still_ref {
                let ins = tx
                    .execute(
                        "INSERT OR IGNORE INTO gc_tombstones (object_id, deleted_utc, reason)
                         VALUES (?1, ?2, 'TRASH_PURGED')",
                        params![&oid, &now_utc],
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                if ins > 0 {
                    tombstoned_objects_count += 1;
                }
            }
        }
    }

    tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    Ok(PurgeTrashResult {
        purged_files_count,
        tombstoned_objects_count,
        deferred_by_retention,
    })
}

/// Coleta todos os `object_id`s elegíveis (`PLAIN_MANAGED` e `VERIFIED`) a partir de `file_ids`/`folder_ids`.
pub fn collect_plain_object_ids_for_encryption(
    conn: &Connection,
    file_ids: &[String],
    folder_ids: &[String],
) -> Result<Vec<(String, String, String, u64)>, String> {
    let mut seen = std::collections::HashSet::<String>::new();
    let mut out = Vec::new();

    for fid in file_ids {
        let mut st = conn
            .prepare(
                "SELECT co.object_id, co.blob_rel_path, co.plaintext_sha256, co.plaintext_size_bytes
                 FROM file_versions fv
                 JOIN content_objects co ON co.object_id = fv.object_id
                 WHERE fv.file_id = ?1
                   AND co.local_state = 'VERIFIED'
                   AND co.protection_state = 'PLAIN_MANAGED'",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map(params![fid], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    u64::try_from(r.get::<_, i64>(3)?).unwrap_or(0),
                ))
            })
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for r in rows {
            let t = r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if seen.insert(t.0.clone()) {
                out.push(t);
            }
        }
    }

    for folder_id in folder_ids {
        let mut st = conn
            .prepare(
                "WITH RECURSIVE sub(id) AS (
                    SELECT id FROM vault_folders WHERE id = ?1
                    UNION ALL
                    SELECT vf.id FROM vault_folders vf JOIN sub s ON vf.parent_id = s.id
                 )
                 SELECT co.object_id, co.blob_rel_path, co.plaintext_sha256, co.plaintext_size_bytes
                 FROM vault_files f
                 JOIN sub s ON s.id = f.folder_id
                 JOIN file_versions fv ON fv.file_id = f.file_id
                 JOIN content_objects co ON co.object_id = fv.object_id
                 WHERE co.local_state = 'VERIFIED'
                   AND co.protection_state = 'PLAIN_MANAGED'",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map(params![folder_id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    u64::try_from(r.get::<_, i64>(3)?).unwrap_or(0),
                ))
            })
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for r in rows {
            let t = r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if seen.insert(t.0.clone()) {
                out.push(t);
            }
        }
    }

    Ok(out)
}

/// Cifra um único objeto `PLAIN_MANAGED` para `.devosenc` v1 sob `storage_key`,
/// faz `COMMIT` no catálogo SQLCipher e **somente após o COMMIT** (e posterior backup `auto`
/// disparado pelo caller) devolve o caminho em claro antigo para remoção segura.
pub fn encrypt_single_object_blocking(
    storage_db: &StorageDatabase,
    object_id: &str,
    plain_rel_path: &str,
    expected_plaintext_sha256: &str,
    storage_key: &[u8; 32],
    session_cancel: &CancellationToken,
    job_cancel: &CancellationToken,
    on_chunk_done: &mut dyn FnMut(u64),
) -> Result<PathBuf, String> {
    let plain_abs = storage_db.store_dir().join(plain_rel_path);
    if !plain_abs.is_file() {
        return Err("STORAGE_ERR_NOT_FOUND: Blob em claro ausente para cifragem.".to_string());
    }

    let _ = storage_db.with_writer(|conn| {
        let _ = conn.execute(
            "UPDATE content_objects SET protection_state = 'ENCRYPTING' WHERE object_id = ?1",
            params![object_id],
        );
        Ok(())
    });

    let outcome = match encrypt_plain_file_to_devosenc_blocking(
        storage_db.store_dir(),
        object_id,
        &plain_abs,
        expected_plaintext_sha256,
        storage_key,
        session_cancel,
        job_cancel,
        on_chunk_done,
    ) {
        Ok(o) => o,
        Err(err) => {
            let next_prot = if matches!(
                err,
                crate::modules::storage_manager::stream_crypto::StorageCryptoError::SessionCancelled
                    | crate::modules::storage_manager::stream_crypto::StorageCryptoError::JobCancelled
            ) {
                "PLAIN_MANAGED"
            } else {
                "FAILED"
            };
            let _ = storage_db.with_writer(|conn| {
                let _ = conn.execute(
                    "UPDATE content_objects SET protection_state = ?1 WHERE object_id = ?2",
                    params![next_prot, object_id],
                );
                Ok(())
            });
            return Err(err.to_string());
        }
    };

    let ct_size_i64 = i64::try_from(outcome.ciphertext_size_bytes).unwrap_or(i64::MAX);
    storage_db.with_writer(|conn| {
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        tx.execute(
            "UPDATE content_objects
             SET ciphertext_sha256 = ?1,
                 ciphertext_size_bytes = ?2,
                 format_version = 1,
                 wrapped_fek_aead = ?3,
                 blob_rel_path = ?4,
                 protection_state = 'ENCRYPTED'
             WHERE object_id = ?5",
            params![
                &outcome.ciphertext_sha256,
                ct_size_i64,
                &outcome.wrapped_fek_aead,
                &outcome.enc_rel_path,
                object_id,
            ],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        Ok(())
    })?;

    Ok(plain_abs)
}
