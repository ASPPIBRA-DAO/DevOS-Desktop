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

    let records: Vec<(String, String, u64, String, Option<String>)> =
        storage_db.with_writer(|conn| {
            StorageDatabase::run_three_pragmas_on_conn(conn)?;
            let mut st = conn
                .prepare(
                    "SELECT object_id, plaintext_sha256, plaintext_size_bytes, blob_rel_path, ciphertext_sha256
                     FROM content_objects
                     WHERE local_state = 'VERIFIED'",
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

    for (idx, (object_id, plain_sha, expected_size, rel_path, cipher_sha)) in
        records.into_iter().enumerate()
    {
        if session_cancel.is_cancelled() {
            return Err("STORAGE_SESSION_CANCELLED".to_string());
        }
        if job_cancel.is_cancelled() {
            return Err("STORAGE_JOB_CANCELLED".to_string());
        }

        let blob_path = store_root.join(&rel_path);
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
