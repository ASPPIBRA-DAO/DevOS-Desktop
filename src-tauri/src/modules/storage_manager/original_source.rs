//! Exclusão segura do arquivo original (`storage_remove_original_source`) e re-vínculo
//! (`storage_relink_original_source_native`).
//!
//! Especificação normativa: Seção 9.3 e `A-12` de `docs/architecture/storage-custody-architecture.md`.
//!
//! Garantias invioláveis:
//! - Exige item `ENCRYPTED`, `LINKED_VERIFIED` nesta máquina (`source_device_id == writer_device_id`),
//!   `recovery_confirmed == 1`, `>= 1` réplica remota confirmada e `confirmedCloudPropagation == true`
//!   quando o caminho reside em pasta sincronizada (OneDrive / Dropbox / iCloud).
//! - **Cópia (nunca move!)** para quarentena `<db_dir>/quarantine/<op_id>.tmp` verificando `SHA-256`
//!   e `fsync` antes de tocar no original. Divergência aborta sem mover nem excluir o original.
//! - **Unix (Linux/macOS):** `dirfd` aberto sem symlinks exige obrigatoriamente
//!   `st_uid == libc::geteuid()` **E** `(st_mode & 0o022) == 0` (recusando `0o775` / `0o777` com
//!   **`STORAGE_ERR_UNTRUSTED_PARENT_DIR`**).
//! - **Windows:** exclusão vinculada diretamente ao handle aberto (`FILE_FLAG_OPEN_REPARSE_POINT`,
//!   `FILE_ID_INFO` + `SetFileInformationByHandle(FileDispositionInfo)`).

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;
use std::time::UNIX_EPOCH;

use rusqlite::{OptionalExtension, params};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::shared::fs_atomic::{
    ensure_private_dir, open_validated_external_source, set_private_file_permissions,
};
use crate::storage::storage_database::StorageDatabase;

/// Heurística portátil para detectar raízes sincronizadas por clientes de nuvem.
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

#[derive(Debug, Clone)]
pub struct RemoveOriginalSourceOutcome {
    pub removed: bool,
    pub warning: Option<String>,
}

/// Remove com segurança máxima o arquivo original externo após confirmar todas as travas de custódia.
pub fn remove_original_source_blocking(
    storage_db: &StorageDatabase,
    local_writer_device_id: &str,
    recovery_confirmed: bool,
    file_id: &str,
    confirmed_cloud_propagation: bool,
) -> Result<RemoveOriginalSourceOutcome, String> {
    if !recovery_confirmed {
        return Err(
            "STORAGE_ERR_VALIDATION: Confirme a Storage Recovery Key antes de remover o arquivo original."
                .to_string(),
        );
    }

    // 1. Consulta e valida pré-condições de custódia no SQLCipher
    let (os_path_str, source_device_id, phys_id_expected, expected_sha, expected_size, expected_mtime, link_state, protection_state, local_state, remote_verified_count) =
        storage_db.with_writer(|conn| {
            let row = conn
                .query_row(
                    "SELECT lfs.os_path, lfs.source_device_id, lfs.physical_file_id,
                            co.plaintext_sha256, lfs.source_size_bytes, lfs.source_mtime_ms,
                            lfs.link_state, co.protection_state, co.local_state,
                            (SELECT COUNT(*) FROM sync_replicas sr
                             WHERE sr.object_id = co.object_id
                               AND sr.replica_state IN ('SYNCED', 'PINNED'))
                     FROM vault_files vf
                     JOIN local_file_sources lfs ON lfs.file_id = vf.file_id
                     JOIN file_versions fv
                       ON fv.file_id = vf.file_id
                      AND fv.version_number = (
                          SELECT MAX(fv2.version_number) FROM file_versions fv2 WHERE fv2.file_id = vf.file_id
                      )
                     JOIN content_objects co ON co.object_id = fv.object_id
                     WHERE vf.file_id = ?1 AND vf.catalog_state = 'ACTIVE'",
                    params![file_id],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                            r.get::<_, String>(3)?,
                            u64::try_from(r.get::<_, i64>(4)?).unwrap_or(0),
                            r.get::<_, i64>(5)?,
                            r.get::<_, String>(6)?,
                            r.get::<_, String>(7)?,
                            r.get::<_, String>(8)?,
                            r.get::<_, i64>(9)?,
                        ))
                    },
                )
                .optional()
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
                .ok_or_else(|| {
                    "STORAGE_ERR_NOT_FOUND: Arquivo ativo ou vínculo local não encontrado."
                        .to_string()
                })?;
            Ok(row)
        })?;

    if link_state != "LINKED_VERIFIED" {
        return Err(format!(
            "STORAGE_ERR_VALIDATION: Apenas arquivos em estado LINKED_VERIFIED podem ter o original removido (atual: '{link_state}')."
        ));
    }
    if source_device_id != local_writer_device_id {
        return Err(
            "STORAGE_ERR_VALIDATION: Este vínculo pertence a outro computador e não pode ser removido automaticamente."
                .to_string(),
        );
    }
    if protection_state != "ENCRYPTED" || local_state != "VERIFIED" {
        return Err(
            "STORAGE_ERR_VALIDATION: Apenas arquivos ENCRYPTED e VERIFIED localmente podem ter o original removido."
                .to_string(),
        );
    }
    if remote_verified_count < 1 {
        return Err(
            "STORAGE_ERR_VALIDATION: É necessário ao menos 1 réplica remota verificada antes de remover o arquivo original."
                .to_string(),
        );
    }

    let source_path = Path::new(&os_path_str);
    let cloud_vendor = detect_cloud_sync_vendor(source_path);
    if cloud_vendor != "none" && !confirmed_cloud_propagation {
        return Err(format!(
            "STORAGE_ERR_VALIDATION: Arquivo em pasta sincronizada ({cloud_vendor}); confirme explicitamente a propagação em nuvem antes de remover o original."
        ));
    }

    // 2. Prepara diretório de quarentena privado fora de pastas de nuvem
    let op_id = Uuid::new_v4().to_string();
    let quarantine_dir = storage_db.db_dir().join("quarantine");
    ensure_private_dir(&quarantine_dir)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao criar quarentena: {e}"))?;
    let quarantine_path = quarantine_dir.join(format!("{op_id}.tmp"));

    // 3. Executa exclusão vinculada ao descritor/handle com cópia + validação SHA-256 em quarentena
    let delete_res = {
        #[cfg(unix)]
        {
            unix_safe_remove_with_quarantine(
                source_path,
                &quarantine_path,
                &phys_id_expected,
                &expected_sha,
                expected_size,
                expected_mtime,
            )
        }
        #[cfg(target_os = "windows")]
        {
            win_safe_remove_with_quarantine(
                source_path,
                &quarantine_path,
                &phys_id_expected,
                &expected_sha,
                expected_size,
                expected_mtime,
            )
        }
    };

    if let Err(err) = delete_res {
        let _ = fs::remove_file(&quarantine_path);
        return Err(err);
    }

    // 4. COMMIT do estado REMOVED em `local_file_sources` e somente então apaga a quarentena
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    storage_db.with_writer(|conn| {
        conn.execute(
            "UPDATE local_file_sources SET link_state = 'REMOVED', updated_utc = ?1 WHERE file_id = ?2",
            params![&now_utc, file_id],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        Ok(())
    })?;
    let _ = fs::remove_file(&quarantine_path);

    let warning = if cloud_vendor != "none" {
        Some(format!(
            "Original removido de pasta sincronizada ({cloud_vendor}); a lixeira remota do provedor de sincronização pode reter cópias temporárias."
        ))
    } else {
        None
    };

    Ok(RemoveOriginalSourceOutcome {
        removed: true,
        warning,
    })
}

/// Copia do descritor aberto para quarentena, faz `fsync` e valida `SHA-256 == expected_sha`.
fn copy_fd_to_quarantine_and_verify(
    src_file: &mut File,
    quarantine_path: &Path,
    expected_sha: &str,
) -> Result<(u64, i64), String> {
    let mut out = fs::OpenOptions::new()
        .write(true)
        .read(true)
        .create_new(true)
        .open(quarantine_path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao abrir arquivo de quarentena: {e}"))?;
    set_private_file_permissions(quarantine_path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao proteger quarentena: {e}"))?;

    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = src_file
            .read(&mut buf)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler original para quarentena: {e}"))?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n])
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao gravar na quarentena: {e}"))?;
        hasher.update(&buf[..n]);
    }
    out.sync_all()
        .map_err(|e| format!("STORAGE_ERR_IO: Falha em fsync da quarentena: {e}"))?;
    let actual_sha = hex::encode(hasher.finalize());
    if actual_sha != expected_sha {
        return Err(
            "ORIGINAL_MODIFIED_SINCE_IMPORT: O hash do arquivo original diverge da cópia sob custódia; exclusão abortada."
                .to_string(),
        );
    }

    let meta = src_file
        .metadata()
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao reler metadata do original: {e}"))?;
    let mtime_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .and_then(|d| i64::try_from(d.as_millis()).ok())
        .unwrap_or(0);
    Ok((meta.len(), mtime_ms))
}

#[cfg(unix)]
fn unix_safe_remove_with_quarantine(
    source_path: &Path,
    quarantine_path: &Path,
    phys_id_expected: &str,
    expected_sha: &str,
    expected_size: u64,
    expected_mtime_ms: i64,
) -> Result<(), String> {
    use std::ffi::CString;
    use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
    use std::os::unix::ffi::OsStrExt;

    use crate::modules::ipfs::content::{
        extract_physical_file_id_from_open_file, open_unix_progressive_no_symlinks,
    };

    let parent = source_path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| "STORAGE_ERR_VALIDATION: Diretório pai inválido.".to_string())?;
    let file_name = source_path
        .file_name()
        .ok_or_else(|| "STORAGE_ERR_VALIDATION: Nome do arquivo ausente.".to_string())?;
    let c_name = CString::new(file_name.as_bytes())
        .map_err(|_| "STORAGE_ERR_VALIDATION: Nome do arquivo contém byte nulo.".to_string())?;

    // 1. Abre `dirfd` por travessia ancestral sem seguir symlinks
    let dir_fd = open_unix_progressive_no_symlinks(parent, true)?;

    // 2. Validação obrigatória de confiança do diretório pai (`st_uid == geteuid()` E `(st_mode & 0o022) == 0`)
    let mut dir_stat = std::mem::MaybeUninit::<libc::stat>::zeroed();
    // SAFETY: `dir_fd` é descritor válido e `dir_stat` é alinhado.
    let rc_dir = unsafe { libc::fstat(dir_fd.as_raw_fd(), dir_stat.as_mut_ptr()) };
    if rc_dir != 0 {
        return Err(format!(
            "STORAGE_ERR_IO: Falha em fstat(dirfd): {}",
            std::io::Error::last_os_error()
        ));
    }
    // SAFETY: `fstat` retornou 0 inicializando `dir_stat`.
    let dir_stat = unsafe { dir_stat.assume_init() };
    // SAFETY: `geteuid` não possui pré-condições inseguras.
    let euid = unsafe { libc::geteuid() };
    if dir_stat.st_uid != euid || (dir_stat.st_mode & 0o022) != 0 {
        return Err(
            "STORAGE_ERR_UNTRUSTED_PARENT_DIR: O diretório pai pertence a outro usuário ou é gravável por grupo/outros (modo inseguro); remova o arquivo manualmente."
                .to_string(),
        );
    }

    // 3. Abre a folha via `openat(dirfd, basename, O_RDONLY | O_NOFOLLOW | O_CLOEXEC)`
    // SAFETY: `dir_fd` válido e `c_name` NUL-terminada.
    let leaf_raw = unsafe {
        libc::openat(
            dir_fd.as_raw_fd(),
            c_name.as_ptr(),
            libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC,
        )
    };
    if leaf_raw < 0 {
        return Err(format!(
            "STORAGE_ERR_IO: Falha ao abrir arquivo original via openat: {}",
            std::io::Error::last_os_error()
        ));
    }
    // SAFETY: `leaf_raw >= 0` validado acima.
    let leaf_fd = unsafe { OwnedFd::from_raw_fd(leaf_raw) };
    let mut leaf_file = File::from(leaf_fd);

    let phys_actual = extract_physical_file_id_from_open_file(&leaf_file)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao extrair identidade física: {e}"))?;
    if phys_actual.to_canonical_string() != phys_id_expected {
        return Err(
            "ORIGINAL_MODIFIED_SINCE_IMPORT: Identidade física do arquivo original mudou desde a importação."
                .to_string(),
        );
    }

    // 4. Copia do descritor aberto para quarentena e confere SHA-256
    let (actual_size, actual_mtime) =
        copy_fd_to_quarantine_and_verify(&mut leaf_file, quarantine_path, expected_sha)?;
    if actual_size != expected_size || actual_mtime != expected_mtime_ms {
        return Err(
            "ORIGINAL_MODIFIED_SINCE_IMPORT: Tamanho ou mtime do arquivo original divergem do catálogo."
                .to_string(),
        );
    }

    // 5. Reconfirma `fstatat(dirfd, basename, AT_SYMLINK_NOFOLLOW)` antes de `unlinkat`
    let mut post_stat = std::mem::MaybeUninit::<libc::stat>::zeroed();
    // SAFETY: `dir_fd` aberto e `c_name` NUL-terminada.
    let rc_post = unsafe {
        libc::fstatat(
            dir_fd.as_raw_fd(),
            c_name.as_ptr(),
            post_stat.as_mut_ptr(),
            libc::AT_SYMLINK_NOFOLLOW,
        )
    };
    if rc_post != 0 {
        return Err(
            "ORIGINAL_MODIFIED_SINCE_IMPORT: Arquivo original desapareceu antes do unlinkat."
                .to_string(),
        );
    }
    // SAFETY: `fstatat` retornou 0.
    let post_stat = unsafe { post_stat.assume_init() };
    let mut open_stat = std::mem::MaybeUninit::<libc::stat>::zeroed();
    // SAFETY: `leaf_file` ainda está aberto e válido.
    let rc_open = unsafe { libc::fstat(leaf_file.as_raw_fd(), open_stat.as_mut_ptr()) };
    if rc_open != 0 {
        return Err("STORAGE_ERR_IO: Falha ao revalidar fstat do descritor aberto.".to_string());
    }
    // SAFETY: `fstat` retornou 0.
    let open_stat = unsafe { open_stat.assume_init() };
    if post_stat.st_dev != open_stat.st_dev
        || post_stat.st_ino != open_stat.st_ino
        || post_stat.st_size != open_stat.st_size
    {
        return Err(
            "ORIGINAL_MODIFIED_SINCE_IMPORT: Arquivo original substituído concorrentemente antes do unlinkat."
                .to_string(),
        );
    }

    drop(leaf_file);

    // 6. Remove via `unlinkat(dirfd, basename, 0)` + `fsync(dirfd)`
    // SAFETY: `dir_fd` confiável aberto e `c_name` NUL-terminada.
    let rc_unlink = unsafe { libc::unlinkat(dir_fd.as_raw_fd(), c_name.as_ptr(), 0) };
    if rc_unlink != 0 {
        return Err(format!(
            "STORAGE_ERR_IO: Falha em unlinkat: {}",
            std::io::Error::last_os_error()
        ));
    }
    // SAFETY: `fsync` sobre `dir_fd`.
    unsafe {
        let _ = libc::fsync(dir_fd.as_raw_fd());
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn win_safe_remove_with_quarantine(
    source_path: &Path,
    quarantine_path: &Path,
    phys_id_expected: &str,
    expected_sha: &str,
    expected_size: u64,
    expected_mtime_ms: i64,
) -> Result<(), String> {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle};

    use crate::modules::ipfs::content::{
        encode_wide_nul_checked, extract_physical_file_id_from_open_file,
    };

    const GENERIC_READ: u32 = 0x8000_0000;
    const DELETE_ACCESS: u32 = 0x0001_0000;
    const FILE_SHARE_READ: u32 = 0x0000_0001;
    const FILE_SHARE_WRITE: u32 = 0x0000_0002;
    const FILE_SHARE_DELETE: u32 = 0x0000_0004;
    const OPEN_EXISTING: u32 = 3;
    const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
    const FILE_DISPOSITION_INFO_CLASS: i32 = 4;

    #[repr(C)]
    struct FileDispositionInfo {
        delete_file: u8,
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn CreateFileW(
            lpFileName: *const u16,
            dwDesiredAccess: u32,
            dwShareMode: u32,
            lpSecurityAttributes: *mut c_void,
            dwCreationDisposition: u32,
            dwFlagsAndAttributes: u32,
            hTemplateFile: RawHandle,
        ) -> RawHandle;
        fn SetFileInformationByHandle(
            hFile: RawHandle,
            FileInformationClass: i32,
            lpFileInformation: *const c_void,
            dwBufferSize: u32,
        ) -> i32;
    }

    let wide = encode_wide_nul_checked(source_path.as_os_str().encode_wide())
        .map_err(|e| format!("STORAGE_ERR_VALIDATION: Caminho Windows inválido: {e}"))?;

    // SAFETY: `wide` é UTF-16 NUL-terminado.
    let raw_handle = unsafe {
        CreateFileW(
            wide.as_ptr(),
            GENERIC_READ | DELETE_ACCESS,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            std::ptr::null_mut(),
            OPEN_EXISTING,
            FILE_FLAG_OPEN_REPARSE_POINT,
            std::ptr::null_mut(),
        )
    };
    if raw_handle.is_null() || (raw_handle as isize) == -1 {
        return Err(format!(
            "STORAGE_ERR_IO: Falha ao abrir handle do original no Windows: {}",
            std::io::Error::last_os_error()
        ));
    }
    // SAFETY: handle válido retornado por `CreateFileW`.
    let owned = unsafe { OwnedHandle::from_raw_handle(raw_handle) };
    let mut file = File::from(owned);

    let phys_actual = extract_physical_file_id_from_open_file(&file)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler FILE_ID_INFO: {e}"))?;
    if phys_actual.to_canonical_string() != phys_id_expected {
        return Err(
            "ORIGINAL_MODIFIED_SINCE_IMPORT: FILE_ID_INFO do arquivo original mudou desde a importação."
                .to_string(),
        );
    }

    let (actual_size, actual_mtime) =
        copy_fd_to_quarantine_and_verify(&mut file, quarantine_path, expected_sha)?;
    if actual_size != expected_size || actual_mtime != expected_mtime_ms {
        return Err(
            "ORIGINAL_MODIFIED_SINCE_IMPORT: Tamanho ou mtime do original divergem do catálogo."
                .to_string(),
        );
    }

    // Exclusão vinculada diretamente ao handle aberto (anti-TOCTOU NTFS)!
    let disp = FileDispositionInfo { delete_file: 1 };
    // SAFETY: `file` é handle aberto válido com permissão `DELETE`.
    let ok = unsafe {
        SetFileInformationByHandle(
            file.as_raw_handle(),
            FILE_DISPOSITION_INFO_CLASS,
            (&disp as *const FileDispositionInfo).cast::<c_void>(),
            std::mem::size_of::<FileDispositionInfo>() as u32,
        )
    };
    if ok == 0 {
        return Err(format!(
            "STORAGE_ERR_IO: Falha em SetFileInformationByHandle(FileDispositionInfo): {}",
            std::io::Error::last_os_error()
        ));
    }
    Ok(())
}

/// Re-vincula um arquivo local selecionado via `DialogPort` após comprovar `SHA-256 == plaintext_sha256`.
pub fn relink_original_source_blocking(
    storage_db: &StorageDatabase,
    local_writer_device_id: &str,
    file_id: &str,
    chosen_path: &Path,
) -> Result<bool, String> {
    let expected_sha: String = storage_db.with_writer(|conn| {
        conn.query_row(
            "SELECT co.plaintext_sha256
             FROM vault_files vf
             JOIN file_versions fv
               ON fv.file_id = vf.file_id
              AND fv.version_number = (
                  SELECT MAX(fv2.version_number) FROM file_versions fv2 WHERE fv2.file_id = vf.file_id
              )
             JOIN content_objects co ON co.object_id = fv.object_id
             WHERE vf.file_id = ?1 AND vf.catalog_state = 'ACTIVE'",
            params![file_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        .ok_or_else(|| "STORAGE_ERR_NOT_FOUND: Arquivo ativo não encontrado.".to_string())
    })?;

    let mut validated = open_validated_external_source(chosen_path)?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = validated
            .file
            .read(&mut buf)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler arquivo selecionado: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let actual_sha = hex::encode(hasher.finalize());
    if actual_sha != expected_sha {
        return Err(
            "STORAGE_ERR_VALIDATION: O arquivo selecionado não possui o mesmo SHA-256 do item no catálogo."
                .to_string(),
        );
    }

    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let os_path_str = chosen_path.to_string_lossy().into_owned();
    let size_i64 = i64::try_from(validated.size_bytes).unwrap_or(0);

    storage_db.with_writer(|conn| {
        conn.execute(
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
                local_writer_device_id,
                &os_path_str,
                &validated.physical_file_id,
                size_i64,
                validated.mtime_ms,
                &expected_sha,
                &now_utc,
            ],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        Ok(())
    })?;

    Ok(true)
}
