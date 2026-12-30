//! Gestão de volumes externos dedicados exclusivamente a blobs (Fase 5 — final do Storage v1).
//!
//! Princípios invioláveis (Seções 3.2, 7.1 e 11.1 de `docs/architecture/storage-custody-architecture.md`):
//! 1. O banco `storage.sqlite`, `backup-manifest.json` e `swap-journal.json` permanecem **SEMPRE**
//!    no volume interno do cofre (`storage_db.db_dir()`). Volumes externos armazenam apenas blobs.
//! 2. **Princípio 3:** desconectar abruptamente um volume externo transiciona `volumes.state` para
//!    `OFFLINE_VOLUME`, emite `storage://provider-alert` (`code: 'OFFLINE_VOLUME'`, zero PII/paths)
//!    e **JAMAIS** corrompe `storage.sqlite` nem enfileira qualquer linha em `pending_deletions`.
//! 3. **Trava FAT32:** filesystems `fat32`/`vfat`/`msdos` impõem `max_file_bytes = Some(4_294_967_295)`
//!    (`4 GiB - 1`) e rejeitam antes da cópia qualquer blob excedente com `STORAGE_ERR_VOLUME_FILE_TOO_LARGE`.
//! 4. **Realocação retomável:** copia em streaming para `.partial` no destino, verifica SHA-256,
//!    executa `sync_all()` com `.read(true).write(true)` (compatível com Windows `FlushFileBuffers`),
//!    instala atomicamente via `noreplace` e atualiza `content_objects.volume_id` no SQLCipher
//!    **antes** de remover o blob do volume de origem.

use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, params};
use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::modules::ipfs::content::{atomic_rename_noreplace, validate_user_root_directory};
use crate::modules::storage_manager::models::{
    StorageEventSink, StorageProviderAlertEvent, VolumeInfo,
};
use crate::shared::fs_atomic::{
    ensure_private_dir, set_private_file_permissions, sync_parent_directory,
};
use crate::storage::storage_database::StorageDatabase;

pub const INTERNAL_VOLUME_ID: &str = "internal";
pub const VOLUME_STATE_ONLINE: &str = "ONLINE";
pub const VOLUME_STATE_OFFLINE: &str = "OFFLINE_VOLUME";

/// Teto estrito do sistema de arquivos FAT32 (`4 GiB - 1` bytes).
pub const FAT32_MAX_FILE_BYTES: u64 = 4_294_967_295;

const RELOCATE_CHUNK_BYTES: usize = 256 * 1024; // 256 KiB

/// Normaliza o nome de filesystem e retorna o teto por arquivo quando aplicável (ex.: FAT32).
pub fn normalize_fs_type_and_limit(raw_fs_type: &str) -> (String, Option<u64>) {
    let lower = raw_fs_type.trim().to_ascii_lowercase();
    match lower.as_str() {
        "fat32" | "vfat" | "msdos" | "fat" => (lower, Some(FAT32_MAX_FILE_BYTES)),
        "exfat" | "ntfs" | "ext4" | "ext3" | "btrfs" | "xfs" | "apfs" | "zfs" | "tmpfs"
        | "native" => (lower, None),
        "" => ("native".to_string(), None),
        other => (other.to_string(), None),
    }
}

/// Verifica se um tamanho de arquivo cabe no limite declarado pelo volume (`STORAGE_ERR_VOLUME_FILE_TOO_LARGE`).
pub fn check_volume_max_file_bytes(
    fs_type: &str,
    max_file_bytes: Option<u64>,
    file_size_bytes: u64,
) -> Result<(), String> {
    let effective_limit = max_file_bytes.or_else(|| normalize_fs_type_and_limit(fs_type).1);
    if let Some(limit) = effective_limit
        && file_size_bytes > limit
    {
        return Err(format!(
            "STORAGE_ERR_VOLUME_FILE_TOO_LARGE: O blob ({file_size_bytes} bytes) excede o limite máximo permitido pelo volume ({fs_type}: {limit} bytes)."
        ));
    }
    Ok(())
}

/// Detecta de forma portátil e sem shell o tipo de filesystem que hospeda `path`.
pub fn detect_filesystem_type(path: &Path) -> String {
    #[cfg(target_os = "linux")]
    {
        if let Ok(mounts) = fs::read_to_string("/proc/self/mounts") {
            let target = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
            let mut best_len = 0usize;
            let mut best_fs: Option<String> = None;
            for line in mounts.lines() {
                let mut parts = line.split_whitespace();
                let _dev = parts.next();
                let Some(mnt) = parts.next() else { continue };
                let Some(fstype) = parts.next() else { continue };
                let unescaped = mnt.replace("\\040", " ");
                let mnt_path = Path::new(&unescaped);
                if target.starts_with(mnt_path) && unescaped.len() >= best_len {
                    best_len = unescaped.len();
                    best_fs = Some(fstype.to_ascii_lowercase());
                }
            }
            if let Some(fs_name) = best_fs {
                return normalize_fs_type_and_limit(&fs_name).0;
            }
        }
        "native".to_string()
    }

    #[cfg(not(target_os = "linux"))]
    {
        let _ = path;
        "native".to_string()
    }
}

/// Avalia se o diretório raiz do volume está fisicamente acessível (sem tocar em `pending_deletions`).
pub fn probe_volume_online(root_path: &Path) -> bool {
    match fs::symlink_metadata(root_path) {
        Ok(meta) => meta.file_type().is_dir(),
        Err(_) => false,
    }
}

/// Valida que o volume do objeto está `ONLINE` e resolve o caminho seguro do blob sob `<root_path>/<blob_rel_path>`.
pub fn ensure_volume_online_and_resolve_blob(
    volume_id: &str,
    volume_root_path: &str,
    volume_state: &str,
    blob_rel_path: &str,
) -> Result<PathBuf, String> {
    if volume_state == VOLUME_STATE_OFFLINE {
        return Err(format!(
            "STORAGE_ERR_VOLUME_OFFLINE: O volume '{volume_id}' está desconectado (OFFLINE_VOLUME). Reconecte o disco e execute a rechecagem de volumes."
        ));
    }

    if blob_rel_path.is_empty()
        || blob_rel_path.contains("..")
        || blob_rel_path.starts_with('/')
        || blob_rel_path.starts_with('\\')
    {
        return Err(
            "STORAGE_ERR_SECURITY: Caminho relativo inválido para blob de volume.".to_string(),
        );
    }

    let root = Path::new(volume_root_path);
    if !probe_volume_online(root) {
        return Err(format!(
            "STORAGE_ERR_VOLUME_OFFLINE: O volume '{volume_id}' não está acessível no momento. Reconecte o disco e execute a rechecagem de volumes."
        ));
    }

    let full = root.join(blob_rel_path);
    if !full.starts_with(root) {
        return Err("STORAGE_ERR_SECURITY: Blob fora do diretório raiz do volume.".to_string());
    }
    Ok(full)
}

/// Lista todos os volumes cadastrados (`internal` + externos) com contagem de blobs e bytes ocupados.
pub fn list_volumes_in_conn(conn: &Connection) -> Result<Vec<VolumeInfo>, String> {
    let mut st = conn
        .prepare(
            "SELECT v.id, v.label, v.root_path, v.fs_type, v.max_file_bytes, v.state,
                    COUNT(co.object_id) AS blob_count,
                    COALESCE(SUM(COALESCE(co.ciphertext_size_bytes, co.plaintext_size_bytes)), 0) AS used_bytes
             FROM volumes v
             LEFT JOIN content_objects co ON co.volume_id = v.id
             GROUP BY v.id, v.label, v.root_path, v.fs_type, v.max_file_bytes, v.state
             ORDER BY CASE WHEN v.id = 'internal' THEN 0 ELSE 1 END, v.label ASC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let rows = st
        .query_map([], |r| {
            let max_i64: Option<i64> = r.get(4)?;
            let blob_cnt: i64 = r.get(6)?;
            let used_i64: i64 = r.get(7)?;
            Ok(VolumeInfo {
                id: r.get(0)?,
                label: r.get(1)?,
                root_path: r.get(2)?,
                fs_type: r.get(3)?,
                max_file_bytes: max_i64.and_then(|v| u64::try_from(v).ok()),
                state: r.get(5)?,
                blob_count: usize::try_from(blob_cnt).unwrap_or(0),
                used_bytes: u64::try_from(used_i64).unwrap_or(0),
                is_internal: r.get::<_, String>(0)? == INTERNAL_VOLUME_ID,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
    }
    Ok(out)
}

/// Registra ou reutiliza um volume externo dedicado a blobs (valida anti-symlink e denylist).
pub fn register_external_volume(
    storage_db: &StorageDatabase,
    target_dir: &Path,
    label_override: Option<&str>,
    fs_type_override: Option<&str>,
) -> Result<VolumeInfo, String> {
    let safe_root = validate_user_root_directory(target_dir)?;
    let root_str = safe_root.to_string_lossy().into_owned();
    let detected_fs = fs_type_override
        .map(str::to_string)
        .unwrap_or_else(|| detect_filesystem_type(&safe_root));
    let (fs_type, max_file_bytes) = normalize_fs_type_and_limit(&detected_fs);
    let max_i64 = max_file_bytes.and_then(|v| i64::try_from(v).ok());

    let default_label = safe_root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Volume Externo".to_string());
    let label = label_override
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&default_label)
        .chars()
        .take(80)
        .collect::<String>();

    storage_db.with_writer(|conn| {
        let existing_id: Option<String> = conn
            .query_row(
                "SELECT id FROM volumes WHERE root_path = ?1",
                params![&root_str],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        let vol_id = if let Some(eid) = existing_id {
            conn.execute(
                "UPDATE volumes SET state = 'ONLINE', fs_type = ?1, max_file_bytes = ?2 WHERE id = ?3",
                params![&fs_type, max_i64, &eid],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            eid
        } else {
            let new_id = format!("ext-{}", Uuid::new_v4().simple());
            conn.execute(
                "INSERT INTO volumes (id, label, root_path, fs_type, max_file_bytes, state)
                 VALUES (?1, ?2, ?3, ?4, ?5, 'ONLINE')",
                params![&new_id, &label, &root_str, &fs_type, max_i64],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            new_id
        };

        let all = list_volumes_in_conn(conn)?;
        all.into_iter()
            .find(|v| v.id == vol_id)
            .ok_or_else(|| "STORAGE_ERR_INTERNAL: Volume registrado não encontrado.".to_string())
    })
}

/// Reavalia presença física de todos os volumes (`ONLINE` ↔ `OFFLINE_VOLUME`)
/// sem jamais tocar em `pending_deletions` nem expor paths pessoais em alertas.
pub fn rescan_volumes(
    storage_db: &StorageDatabase,
    event_sink: &dyn StorageEventSink,
) -> Result<Vec<VolumeInfo>, String> {
    let mut newly_offline_count = 0usize;

    let volumes = storage_db.with_writer(|conn| {
        let current = list_volumes_in_conn(conn)?;
        for vol in current {
            let is_online = probe_volume_online(Path::new(&vol.root_path));
            let next_state = if is_online {
                VOLUME_STATE_ONLINE
            } else {
                VOLUME_STATE_OFFLINE
            };

            if next_state != vol.state {
                conn.execute(
                    "UPDATE volumes SET state = ?1 WHERE id = ?2",
                    params![next_state, &vol.id],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

                if next_state == VOLUME_STATE_OFFLINE {
                    newly_offline_count += 1;
                }
            }
        }
        list_volumes_in_conn(conn)
    })?;

    if newly_offline_count > 0 {
        event_sink.emit_provider_alert(StorageProviderAlertEvent {
            provider: "local".to_string(),
            code: "OFFLINE_VOLUME".to_string(),
            message: format!(
                "{newly_offline_count} volume(s) externo(s) de armazenamento ficaram indisponíveis. Nenhum arquivo foi removido da nuvem; reconecte o disco e reescaneie."
            ),
        });
    }

    Ok(volumes)
}

#[derive(Debug, Clone)]
pub struct RelocateCandidate {
    pub object_id: String,
    pub blob_rel_path: String,
    pub expected_sha256: String,
    pub expected_size_bytes: u64,
}

/// Coleta blobs a realocar e valida antecipadamente a trava FAT32 (`max_file_bytes`).
pub fn collect_and_validate_relocation_candidates(
    conn: &Connection,
    source_volume_id: &str,
    target_volume_id: &str,
) -> Result<(PathBuf, PathBuf, Vec<RelocateCandidate>), String> {
    if source_volume_id == target_volume_id {
        return Err(
            "STORAGE_ERR_VALIDATION: O volume de destino deve ser diferente do volume de origem."
                .to_string(),
        );
    }

    let (src_root, src_state): (String, String) = conn
        .query_row(
            "SELECT root_path, state FROM volumes WHERE id = ?1",
            params![source_volume_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        .ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Volume de origem não encontrado.".to_string())?;

    if src_state == VOLUME_STATE_OFFLINE || !probe_volume_online(Path::new(&src_root)) {
        return Err(format!(
            "STORAGE_ERR_VOLUME_OFFLINE: O volume de origem '{source_volume_id}' está desconectado."
        ));
    }

    let (dst_root, dst_fs, dst_max, dst_state): (String, String, Option<i64>, String) = conn
        .query_row(
            "SELECT root_path, fs_type, max_file_bytes, state FROM volumes WHERE id = ?1",
            params![target_volume_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        .ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Volume de destino não encontrado.".to_string())?;

    if dst_state == VOLUME_STATE_OFFLINE || !probe_volume_online(Path::new(&dst_root)) {
        return Err(format!(
            "STORAGE_ERR_VOLUME_OFFLINE: O volume de destino '{target_volume_id}' está desconectado."
        ));
    }

    let dst_max_u64 = dst_max.and_then(|v| u64::try_from(v).ok());
    let mut st = conn
        .prepare(
            "SELECT object_id, blob_rel_path,
                    COALESCE(ciphertext_sha256, plaintext_sha256),
                    COALESCE(ciphertext_size_bytes, plaintext_size_bytes)
             FROM content_objects
             WHERE volume_id = ?1 AND local_state = 'VERIFIED'",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let rows = st
        .query_map(params![source_volume_id], |r| {
            let sz: i64 = r.get(3)?;
            Ok(RelocateCandidate {
                object_id: r.get(0)?,
                blob_rel_path: r.get(1)?,
                expected_sha256: r.get(2)?,
                expected_size_bytes: u64::try_from(sz).unwrap_or(0),
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let mut items = Vec::new();
    for r in rows {
        let item = r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        // Trava FAT32 fail-fast ANTES de iniciar qualquer cópia!
        check_volume_max_file_bytes(&dst_fs, dst_max_u64, item.expected_size_bytes)?;
        items.push(item);
    }

    Ok((PathBuf::from(src_root), PathBuf::from(dst_root), items))
}

fn hash_file_sha256(path: &Path, buf: &mut [u8]) -> Result<(String, u64), String> {
    let mut f = fs::File::open(path).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
    let mut hasher = Sha256::new();
    let mut total = 0u64;
    loop {
        let n = f.read(buf).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        total = total.saturating_add(n as u64);
    }
    Ok((hex::encode(hasher.finalize()), total))
}

/// Realoca um único blob de `src_root` para `dst_root` de forma atômica e retomável:
/// 1. Se o destino já existir com SHA-256 idêntico, reutiliza-o (retomada pós-crash!).
/// 2. Caso contrário, copia em streaming para `.partial`, valida SHA-256, `sync_all()` (`.read(true).write(true)`),
///    instala com `atomic_rename_noreplace`.
/// 3. Atualiza `content_objects.volume_id = target_volume_id` no SQLCipher.
/// 4. **Somente após o COMMIT**, remove o arquivo antigo no volume de origem.
pub fn relocate_single_blob_blocking(
    storage_db: &StorageDatabase,
    source_volume_id: &str,
    target_volume_id: &str,
    src_root: &Path,
    dst_root: &Path,
    dst_fs_type: &str,
    dst_max_file_bytes: Option<u64>,
    candidate: &RelocateCandidate,
    session_cancel: &CancellationToken,
    job_cancel: &CancellationToken,
) -> Result<u64, String> {
    if session_cancel.is_cancelled() {
        return Err("STORAGE_SESSION_CANCELLED".to_string());
    }
    if job_cancel.is_cancelled() {
        return Err("STORAGE_JOB_CANCELLED".to_string());
    }

    if candidate.blob_rel_path.contains("..")
        || candidate.blob_rel_path.starts_with('/')
        || candidate.blob_rel_path.starts_with('\\')
    {
        return Err("STORAGE_ERR_SECURITY: blob_rel_path inválido para realocação.".to_string());
    }

    let src_path = src_root.join(&candidate.blob_rel_path);
    let dst_path = dst_root.join(&candidate.blob_rel_path);
    let mut buf = vec![0u8; RELOCATE_CHUNK_BYTES];

    let src_meta = fs::symlink_metadata(&src_path).map_err(|_| {
        format!(
            "STORAGE_ERR_VOLUME_OFFLINE: Blob de origem '{}' inacessível no volume '{source_volume_id}'.",
            candidate.object_id
        )
    })?;
    if !src_meta.file_type().is_file() {
        return Err("STORAGE_ERR_SECURITY: Blob de origem não é um arquivo regular.".to_string());
    }
    let actual_src_size = src_meta.len();
    check_volume_max_file_bytes(dst_fs_type, dst_max_file_bytes, actual_src_size)?;

    if let Some(parent) = dst_path.parent() {
        ensure_private_dir(parent)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao criar pasta no destino: {e}"))?;
    }

    // Retomada idempotente: se destino já existe e confere SHA-256, evita recopiar
    let already_verified = dst_path.is_file()
        && hash_file_sha256(&dst_path, &mut buf)
            .is_ok_and(|(h, sz)| h == candidate.expected_sha256 && sz == actual_src_size);

    if !already_verified {
        let partial_path = dst_path.with_extension("partial");
        let _ = fs::remove_file(&partial_path);

        let mut src_file = fs::File::open(&src_path)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao abrir blob de origem: {e}"))?;
        let mut partial_file = OpenOptions::new()
            .create_new(true)
            .read(true)
            .write(true)
            .open(&partial_path)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao criar .partial no destino: {e}"))?;
        let _ = set_private_file_permissions(&partial_path);

        let mut hasher = Sha256::new();
        let mut copied = 0u64;
        loop {
            if session_cancel.is_cancelled() {
                drop(partial_file);
                let _ = fs::remove_file(&partial_path);
                return Err("STORAGE_SESSION_CANCELLED".to_string());
            }
            if job_cancel.is_cancelled() {
                drop(partial_file);
                let _ = fs::remove_file(&partial_path);
                return Err("STORAGE_JOB_CANCELLED".to_string());
            }
            let n = src_file
                .read(&mut buf)
                .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler blob de origem: {e}"))?;
            if n == 0 {
                break;
            }
            partial_file
                .write_all(&buf[..n])
                .map_err(|e| format!("STORAGE_ERR_IO: Falha ao gravar blob no destino: {e}"))?;
            hasher.update(&buf[..n]);
            copied = copied.saturating_add(n as u64);
        }

        let got_sha = hex::encode(hasher.finalize());
        if got_sha != candidate.expected_sha256 || copied != actual_src_size {
            drop(partial_file);
            let _ = fs::remove_file(&partial_path);
            return Err(
                "STORAGE_ERR_INTEGRITY: Hash SHA-256 divergiu durante a realocação do blob; origem preservada intacta."
                    .to_string(),
            );
        }

        // Handle aberto com .read(true).write(true) -> seguro para Windows FlushFileBuffers!
        partial_file
            .sync_all()
            .map_err(|e| format!("STORAGE_ERR_IO: Falha no fsync do destino: {e}"))?;
        drop(partial_file);

        if let Err(e) = atomic_rename_noreplace(&partial_path, &dst_path) {
            let _ = fs::remove_file(&partial_path);
            return Err(format!(
                "STORAGE_ERR_IO: Falha ao instalar blob no volume destino: {e}"
            ));
        }
        if let Some(parent) = dst_path.parent() {
            let _ = sync_parent_directory(parent);
        }
    }

    // Atualiza transacionalmente `content_objects.volume_id` ANTES de remover o arquivo antigo!
    storage_db.with_writer(|conn| {
        let updated = conn
            .execute(
                "UPDATE content_objects
                 SET volume_id = ?1
                 WHERE object_id = ?2 AND volume_id = ?3",
                params![target_volume_id, &candidate.object_id, source_volume_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        if updated == 0 {
            return Err(
                "STORAGE_ERR_CONFLICT: O objeto mudou de volume concorrentemente durante a realocação."
                    .to_string(),
            );
        }
        Ok(())
    })?;

    // Somente agora remove a cópia antiga do volume de origem
    if src_path != dst_path
        && let Ok(meta) = fs::symlink_metadata(&src_path)
        && meta.file_type().is_file()
    {
        let _ = fs::remove_file(&src_path);
        if let Some(parent) = src_path.parent() {
            let _ = sync_parent_directory(parent);
        }
    }

    Ok(actual_src_size)
}
