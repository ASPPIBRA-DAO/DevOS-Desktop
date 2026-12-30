//! Scanner Endurecido de Pastas Raiz (Fase 1B — Seção 9.1).
//!
//! Garantias de segurança:
//! 1. Restrito à mesma partição/filesystem (`same-device`: `st_dev` Unix / volume serial Windows);
//! 2. Bloqueia symlinks, reparse points/junctions, FIFOs, devices, sockets e placeholders cloud-only;
//! 3. Profundidade máxima `<= 64` e processamento em lotes de `500` itens;
//! 4. Rejeita nomes reservados do Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`);
//! 5. Reaproveita integralmente a denylist e `PhysicalFileId` de `modules::ipfs::content`;
//! 6. Auto-reparo seguro que preserva 100% dos blobs fisicamente referenciados por backups ativos.

use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::params;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::modules::ipfs::content::{
    extract_physical_file_id_from_open_file, validate_user_root_directory,
};
use crate::modules::storage_manager::models::{DiscoveredFileItem, ScanRootsResult};
use crate::shared::fs_atomic::open_validated_external_source;
use crate::storage::storage_database::StorageDatabase;

pub const MAX_SCAN_DEPTH: usize = 64;
pub const SCAN_BATCH_SIZE: usize = 500;

/// Entrada validada e retida em memória de sessão após `storage_scan_roots`,
/// impedindo que a WebView envie caminhos arbitrários para `storage_import_discovered`.
#[derive(Debug, Clone)]
pub struct DiscoveredSourceEntry {
    pub discovered_id: String,
    pub path: PathBuf,
    pub display_name: String,
    pub size_bytes: u64,
    pub mtime_ms: i64,
    pub physical_file_id: String,
}

/// Verifica se um componente de nome de arquivo é reservado no Windows
/// (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`, inclusive com extensão como `NUL.txt` ou ponto final).
pub fn is_windows_reserved_name(name: &str) -> bool {
    let trimmed = name.trim_end_matches([' ', '.']);
    if trimmed.is_empty() {
        return false;
    }
    let stem = trimmed
        .split('.')
        .next()
        .unwrap_or(trimmed)
        .to_ascii_uppercase();
    matches!(
        stem.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

/// Detecta heurísticas de pastas sincronizadas na nuvem (OneDrive/Dropbox/iCloud) apenas para metadado.
pub fn detect_cloud_sync_vendor(path: &Path) -> &'static str {
    let lower = path.to_string_lossy().to_ascii_lowercase();
    if lower.contains("onedrive") {
        "onedrive"
    } else if lower.contains("dropbox") {
        "dropbox"
    } else if lower.contains("icloud") || lower.contains("mobile documents") {
        "icloud"
    } else {
        "none"
    }
}

#[cfg(unix)]
fn metadata_device_id(meta: &fs::Metadata) -> u64 {
    use std::os::unix::fs::MetadataExt;
    meta.dev()
}

#[cfg(target_os = "windows")]
fn metadata_device_id(meta: &fs::Metadata) -> u64 {
    use std::os::windows::fs::MetadataExt;
    // Fallback estável quando sem handle; a checagem exata usa `PhysicalFileId` por volume serial.
    u64::from(meta.file_attributes() & 0x0000_0000)
}

#[cfg(unix)]
fn is_special_or_symlink(meta: &fs::Metadata) -> bool {
    let ft = meta.file_type();
    ft.is_symlink() || (!ft.is_file() && !ft.is_dir())
}

#[cfg(target_os = "windows")]
fn is_special_or_symlink(meta: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;
    const FILE_ATTRIBUTE_DEVICE: u32 = 0x0000_0040;
    let attrs = meta.file_attributes();
    meta.file_type().is_symlink()
        || (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0
        || (attrs & FILE_ATTRIBUTE_DEVICE) != 0
}

#[cfg(unix)]
fn is_cloud_only_placeholder(_meta: &fs::Metadata) -> bool {
    false
}

#[cfg(target_os = "windows")]
fn is_cloud_only_placeholder(meta: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_OFFLINE: u32 = 0x0000_1000;
    const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x0004_0000;
    const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;
    let attrs = meta.file_attributes();
    (attrs
        & (FILE_ATTRIBUTE_OFFLINE
            | FILE_ATTRIBUTE_RECALL_ON_OPEN
            | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS))
        != 0
}

fn classify_extension_category(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "avif" | "tiff" | "heic" => "photos",
        "mp4" | "mov" | "mkv" | "webm" | "avi" | "m4v" => "videos",
        "mp3" | "wav" | "ogg" | "flac" | "m4a" | "aac" | "opus" => "audio",
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "csv"
        | "json" | "odt" | "ods" | "rtf" => "documents",
        _ => "other",
    }
}

fn mtime_ms_from_meta(meta: &fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX))
        .unwrap_or(0)
}

#[cfg(unix)]
fn root_volume_fingerprint(root_dir: &Path) -> Result<(u64, String), String> {
    let meta = fs::symlink_metadata(root_dir).map_err(|e| {
        format!(
            "STORAGE_ERR_IO: Falha ao inspecionar raiz '{}': {e}",
            root_dir.display()
        )
    })?;
    if meta.file_type().is_symlink() || !meta.file_type().is_dir() {
        return Err(
            "STORAGE_ERR_SECURITY: Pasta raiz não pode ser symlink ou arquivo.".to_string(),
        );
    }
    let dev = metadata_device_id(&meta);
    Ok((dev, format!("unix-dev:{dev:016x}")))
}

#[cfg(target_os = "windows")]
fn root_volume_fingerprint(root_dir: &Path) -> Result<(u64, String), String> {
    use std::os::windows::fs::OpenOptionsExt;
    const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
    const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;

    let meta = fs::symlink_metadata(root_dir).map_err(|e| {
        format!(
            "STORAGE_ERR_IO: Falha ao inspecionar raiz '{}': {e}",
            root_dir.display()
        )
    })?;
    if is_special_or_symlink(&meta) || !meta.file_type().is_dir() {
        return Err(
            "STORAGE_ERR_SECURITY: Pasta raiz não pode ser reparse point ou arquivo.".to_string(),
        );
    }
    let dir_file = fs::OpenOptions::new()
        .read(true)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(root_dir)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao abrir handle da raiz: {e}"))?;
    let pid = extract_physical_file_id_from_open_file(&dir_file)
        .map_err(|e| format!("STORAGE_ERR_SECURITY: Falha ao ler ID físico da raiz: {e}"))?;
    let serial = match pid {
        crate::modules::ipfs::content::PhysicalFileId::Windows { volume_serial, .. } => {
            volume_serial
        }
    };
    Ok((serial, format!("win-vol:{serial:016x}")))
}

fn check_same_volume_for_open_file(
    file: &fs::File,
    expected_root_volume: u64,
) -> Result<String, String> {
    let pid = extract_physical_file_id_from_open_file(file)
        .map_err(|e| format!("STORAGE_ERR_SECURITY: Falha ao ler identidade física: {e}"))?;
    #[cfg(unix)]
    let actual_vol = match pid {
        crate::modules::ipfs::content::PhysicalFileId::Unix { dev, .. } => dev,
    };
    #[cfg(target_os = "windows")]
    let actual_vol = match pid {
        crate::modules::ipfs::content::PhysicalFileId::Windows { volume_serial, .. } => {
            volume_serial
        }
    };
    if actual_vol != expected_root_volume {
        return Err("CROSS_DEVICE".to_string());
    }
    Ok(pid.to_canonical_string())
}

/// Registra (upsert) raízes selecionadas pelo `DialogPort` em `watched_roots` (sem caminhos livres da WebView).
pub fn register_watched_roots_in_db(
    storage_db: &StorageDatabase,
    roots: &[PathBuf],
) -> Result<Vec<PathBuf>, String> {
    let mut accepted = Vec::new();
    for root in roots {
        // Recusa qualquer raiz que pertença aos diretórios internos protegidos ou contenha symlinks/reparse points
        let safe_root = validate_user_root_directory(root)?;
        let (_, fs_id) = root_volume_fingerprint(&safe_root)?;
        let vendor = detect_cloud_sync_vendor(&safe_root);
        let root_str = safe_root.to_string_lossy().into_owned();
        let root_id = Uuid::new_v4().to_string();

        storage_db.with_writer(|conn| {
            conn.execute(
                "INSERT INTO watched_roots (id, os_path, device_fs_id, cloud_sync_vendor, last_scan_utc)
                 VALUES (?1, ?2, ?3, ?4, NULL)
                 ON CONFLICT(os_path) DO UPDATE SET
                    device_fs_id = excluded.device_fs_id,
                    cloud_sync_vendor = excluded.cloud_sync_vendor",
                params![&root_id, &root_str, &fs_id, vendor],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: Falha ao registrar raiz em watched_roots: {e}"))?;
            Ok(())
        })?;
        accepted.push(safe_root);
    }
    Ok(accepted)
}

/// Executa varredura endurecida sobre uma lista de raízes previamente registradas (ou fornecidas em testes).
pub fn scan_roots_blocking(
    storage_db: &StorageDatabase,
    roots: &[PathBuf],
    max_depth: usize,
    cancel: &CancellationToken,
) -> Result<(ScanRootsResult, HashMap<String, DiscoveredSourceEntry>), String> {
    let effective_max_depth = max_depth.min(MAX_SCAN_DEPTH);
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    let mut report = ScanRootsResult {
        roots_scanned: 0,
        discovered_items: Vec::new(),
        skipped_symlinks: 0,
        skipped_reserved_names: 0,
        skipped_cross_device: 0,
        skipped_cloud_placeholders: 0,
        skipped_protected_paths: 0,
        skipped_max_depth: 0,
        skipped_special_files: 0,
    };
    let mut cache = HashMap::<String, DiscoveredSourceEntry>::new();
    let mut seen_physical_ids = HashSet::<String>::new();

    for root in roots {
        if cancel.is_cancelled() {
            return Err("STORAGE_SESSION_CANCELLED".to_string());
        }
        let Ok(safe_root) = validate_user_root_directory(root) else {
            report.skipped_protected_paths += 1;
            continue;
        };
        let Ok((root_vol_id, fs_id)) = root_volume_fingerprint(&safe_root) else {
            report.skipped_symlinks += 1;
            continue;
        };

        report.roots_scanned += 1;
        let root_str = safe_root.to_string_lossy().into_owned();
        let vendor = detect_cloud_sync_vendor(&safe_root);
        let root_id = Uuid::new_v4().to_string();
        let _ = storage_db.with_writer(|conn| {
            conn.execute(
                "INSERT INTO watched_roots (id, os_path, device_fs_id, cloud_sync_vendor, last_scan_utc)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(os_path) DO UPDATE SET
                    device_fs_id = excluded.device_fs_id,
                    cloud_sync_vendor = excluded.cloud_sync_vendor,
                    last_scan_utc = excluded.last_scan_utc",
                params![&root_id, &root_str, &fs_id, vendor, &now_utc],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            Ok(())
        });

        let mut queue = VecDeque::<(PathBuf, usize)>::new();
        queue.push_back((safe_root, 0));
        let mut batch_count = 0usize;

        while let Some((dir_path, depth)) = queue.pop_front() {
            if cancel.is_cancelled() {
                return Err("STORAGE_SESSION_CANCELLED".to_string());
            }
            if depth > effective_max_depth {
                report.skipped_max_depth += 1;
                continue;
            }
            let Ok(read_dir) = fs::read_dir(&dir_path) else {
                continue;
            };

            for entry in read_dir.flatten() {
                if cancel.is_cancelled() {
                    return Err("STORAGE_SESSION_CANCELLED".to_string());
                }
                let entry_path = entry.path();
                let file_name = entry.file_name().to_string_lossy().into_owned();

                if is_windows_reserved_name(&file_name) {
                    report.skipped_reserved_names += 1;
                    continue;
                }

                let Ok(meta) = fs::symlink_metadata(&entry_path) else {
                    report.skipped_special_files += 1;
                    continue;
                };

                if meta.file_type().is_symlink() {
                    report.skipped_symlinks += 1;
                    continue;
                }
                if is_special_or_symlink(&meta) {
                    report.skipped_special_files += 1;
                    continue;
                }
                if is_cloud_only_placeholder(&meta) {
                    report.skipped_cloud_placeholders += 1;
                    continue;
                }

                if meta.file_type().is_dir() {
                    #[cfg(unix)]
                    if metadata_device_id(&meta) != root_vol_id {
                        report.skipped_cross_device += 1;
                        continue;
                    }
                    if depth + 1 > effective_max_depth {
                        report.skipped_max_depth += 1;
                    } else {
                        queue.push_back((entry_path, depth + 1));
                    }
                    continue;
                }

                if !meta.file_type().is_file() {
                    report.skipped_special_files += 1;
                    continue;
                }

                // Reaproveita validação completa (denylist + anti-symlink ancestral + PhysicalFileId)
                let validated = match open_validated_external_source(&entry_path) {
                    Ok(v) => v,
                    Err(_) => {
                        report.skipped_protected_paths += 1;
                        continue;
                    }
                };

                let canonical_phys_id =
                    match check_same_volume_for_open_file(&validated.file, root_vol_id) {
                        Ok(id) => id,
                        Err(_) => {
                            report.skipped_cross_device += 1;
                            continue;
                        }
                    };
                drop(validated.file);

                if !seen_physical_ids.insert(canonical_phys_id.clone()) {
                    continue;
                }

                let ext = entry_path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.to_ascii_lowercase())
                    .unwrap_or_default();
                let category = classify_extension_category(&ext).to_string();
                let discovered_id = Uuid::new_v4().to_string();
                let mtime_ms = mtime_ms_from_meta(&meta);

                report.discovered_items.push(DiscoveredFileItem {
                    discovered_id: discovered_id.clone(),
                    display_name: validated.display_name.clone(),
                    extension: ext,
                    category,
                    size_bytes: validated.size_bytes,
                    mtime_ms,
                });
                cache.insert(
                    discovered_id.clone(),
                    DiscoveredSourceEntry {
                        discovered_id,
                        path: entry_path,
                        display_name: validated.display_name,
                        size_bytes: validated.size_bytes,
                        mtime_ms,
                        physical_file_id: canonical_phys_id,
                    },
                );

                batch_count += 1;
                if batch_count.is_multiple_of(SCAN_BATCH_SIZE) {
                    std::thread::yield_now();
                }
            }
        }
    }

    Ok((report, cache))
}

/// Relatório do auto-reparo seguro sobre `content_objects` sem invalidar backups nem apagar blobs referenciados.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AutoRepairReport {
    pub repaired_to_missing: usize,
    pub repaired_to_corrupted: usize,
    pub preserved_referenced_blobs: usize,
    pub tombstones_created: usize,
}

/// Auto-reparo seguro: verifica existência/integridade básica dos blobs registrados em `content_objects`,
/// marca `MISSING_BLOB`/`CORRUPTED` quando necessário e cria `gc_tombstones` somente quando o objeto
/// não é referenciado por nenhuma `file_versions` ativa (preservando 100% dos blobs válidos/referenciados).
pub fn auto_repair_catalog_preserving_referenced_blobs(
    storage_db: &StorageDatabase,
) -> Result<AutoRepairReport, String> {
    let store_root = storage_db.store_dir().to_path_buf();
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    let rows = storage_db.with_writer(|conn| {
        let mut st = conn
            .prepare(
                "SELECT co.object_id, co.blob_rel_path, co.plaintext_size_bytes, co.local_state,
                        EXISTS(SELECT 1 FROM file_versions fv WHERE fv.object_id = co.object_id) AS has_ref
                 FROM content_objects co
                 WHERE co.local_state = 'VERIFIED'",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let iter = st
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    u64::try_from(r.get::<_, i64>(2)?).unwrap_or(0),
                    r.get::<_, String>(3)?,
                    r.get::<_, i64>(4)? != 0,
                ))
            })
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let mut out = Vec::new();
        for item in iter {
            out.push(item.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
        Ok(out)
    })?;

    let mut report = AutoRepairReport {
        repaired_to_missing: 0,
        repaired_to_corrupted: 0,
        preserved_referenced_blobs: 0,
        tombstones_created: 0,
    };

    for (object_id, rel_path, expected_size, _state, has_ref) in rows {
        let blob_path = store_root.join(&rel_path);
        match fs::symlink_metadata(&blob_path) {
            Ok(meta) if meta.file_type().is_file() && meta.len() == expected_size => {
                if has_ref {
                    report.preserved_referenced_blobs += 1;
                }
            }
            Ok(_) => {
                report.repaired_to_corrupted += 1;
                let _ = storage_db.with_writer(|conn| {
                    conn.execute(
                        "UPDATE content_objects SET local_state = 'CORRUPTED' WHERE object_id = ?1",
                        params![&object_id],
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                    if !has_ref {
                        let inserted = conn
                            .execute(
                                "INSERT OR IGNORE INTO gc_tombstones (object_id, deleted_utc, reason)
                                 VALUES (?1, ?2, 'REPLACED_CORRUPTED')",
                                params![&object_id, &now_utc],
                            )
                            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                        if inserted > 0 {
                            report.tombstones_created += 1;
                        }
                    }
                    Ok(())
                });
            }
            Err(_) => {
                report.repaired_to_missing += 1;
                let _ = storage_db.with_writer(|conn| {
                    conn.execute(
                        "UPDATE content_objects SET local_state = 'MISSING_BLOB' WHERE object_id = ?1",
                        params![&object_id],
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                    if !has_ref {
                        let inserted = conn
                            .execute(
                                "INSERT OR IGNORE INTO gc_tombstones (object_id, deleted_utc, reason)
                                 VALUES (?1, ?2, 'REPLACED_CORRUPTED')",
                                params![&object_id, &now_utc],
                            )
                            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                        if inserted > 0 {
                            report.tombstones_created += 1;
                        }
                    }
                    Ok(())
                });
            }
        }
    }

    Ok(report)
}
