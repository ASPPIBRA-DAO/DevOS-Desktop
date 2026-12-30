//! Primitivas compartilhadas de I/O atômico, permissões restritivas por SO (`0700`/`0600` no Unix e
//! DACL protegida no Windows) e abertura segura de origens externas com identidade física (`PhysicalFileId`).

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use uuid::Uuid;

use crate::modules::ipfs::content::{
    atomic_rename_noreplace, extract_physical_file_id_from_open_file, open_validated_upload_file,
};

/// Metadados extraídos diretamente do descritor aberto de um arquivo externo validado.
pub struct ValidatedExternalSource {
    pub file: File,
    pub display_name: String,
    pub extension: String,
    pub mime_type: String,
    pub category: &'static str,
    pub physical_file_id: String,
    pub size_bytes: u64,
    pub mtime_ms: i64,
}

/// Garante que `dir` exista e possua permissões estritamente restritas ao usuário proprietário:
/// - **Unix (Linux/macOS):** modo `0700`.
/// - **Windows (NTFS):** DACL protegida `D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;<CurrentUserSID>)`
///   com `PROTECTED_DACL_SECURITY_INFORMATION`, removendo herança de grupos amplos.
pub fn ensure_private_dir(dir: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, PermissionsExt};

        let meta_before = fs::symlink_metadata(dir);
        if let Ok(ref m) = meta_before
            && m.file_type().is_symlink()
        {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                format!(
                    "Diretório interno não pode ser link simbólico: '{}'",
                    dir.display()
                ),
            ));
        }

        let mut builder = fs::DirBuilder::new();
        builder.recursive(true).mode(0o700);
        builder.create(dir)?;

        let mut perms = fs::symlink_metadata(dir)?.permissions();
        perms.set_mode(0o700);
        fs::set_permissions(dir, perms)?;
        Ok(())
    }

    #[cfg(target_os = "windows")]
    {
        fs::create_dir_all(dir)?;
        win_dacl::apply_protected_owner_dacl(dir)?;
        Ok(())
    }
}

/// Aplica permissão privada `0600` a um arquivo regular no Unix (no Windows herda a DACL protegida do diretório pai).
pub fn set_private_file_permissions(path: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;

        let meta = fs::symlink_metadata(path)?;
        if meta.file_type().is_symlink() {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                format!(
                    "Arquivo interno sensível não pode ser link simbólico: '{}'",
                    path.display()
                ),
            ));
        }
        let mut perms = meta.permissions();
        perms.set_mode(0o600);
        fs::set_permissions(path, perms)?;
    }

    #[cfg(not(unix))]
    {
        let _ = path;
    }

    Ok(())
}

/// Sincroniza metadados do diretório pai em disco (`fsync` no `dirfd` em sistemas Unix).
pub fn sync_parent_directory(dir: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;

        let dir_file = OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_DIRECTORY | libc::O_CLOEXEC)
            .open(dir)?;
        match dir_file.sync_all() {
            Ok(()) => Ok(()),
            // Alguns filesystems virtuais/tmpfs específicos podem retornar EINVAL para fsync em dirfd
            Err(err) if err.raw_os_error() == Some(libc::EINVAL) => Ok(()),
            Err(err) => Err(err),
        }
    }

    #[cfg(not(unix))]
    {
        let _ = dir;
        Ok(())
    }
}

/// Abre um arquivo temporário exclusivo (`create_new(true)`) no mesmo diretório de `target` já com modo `0600`.
pub fn create_private_temp_sibling(target: &Path, tag: &str) -> io::Result<(File, PathBuf)> {
    let parent = target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    ensure_private_dir(parent)?;

    let base_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("artifact");
    let temp_path = parent.join(format!(".{base_name}.{tag}.{}.partial", Uuid::new_v4()));

    let mut opts = OpenOptions::new();
    opts.write(true).read(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600).custom_flags(libc::O_NOFOLLOW);
    }

    let file = opts.open(&temp_path)?;
    Ok((file, temp_path))
}

/// Substitui atomicamente `destination` por `temp_src` (ambos no mesmo diretório/volume) e sincroniza o diretório pai.
pub fn atomic_replace_file(temp_src: &Path, destination: &Path) -> io::Result<()> {
    if let Ok(dest_meta) = fs::symlink_metadata(destination)
        && dest_meta.file_type().is_symlink()
    {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            format!(
                "Destino interno não pode ser link simbólico: '{}'",
                destination.display()
            ),
        ));
    }

    let parent = destination
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));

    #[cfg(unix)]
    {
        fs::rename(temp_src, destination)?;
        sync_parent_directory(parent)?;
        Ok(())
    }

    #[cfg(target_os = "windows")]
    {
        win_dacl::atomic_move_replace_write_through(temp_src, destination)?;
        let _ = parent;
        Ok(())
    }
}

/// Instala atomicamente um blob imutável sem permitir sobrescrita (`RENAME_NOREPLACE` / `RENAME_EXCL` / `MoveFileExW`)
/// e sincroniza o diretório pai.
pub fn atomic_install_noreplace(temp_src: &Path, destination: &Path) -> io::Result<()> {
    let parent = destination
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    ensure_private_dir(parent)?;
    set_private_file_permissions(temp_src)?;
    atomic_rename_noreplace(temp_src, destination)?;
    sync_parent_directory(parent)?;
    Ok(())
}

/// Grava `bytes` de forma atômica e durável (`temp 0600` -> `write_all` -> `sync_all` -> `atomic_replace_file` + `fsync` pasta).
pub fn write_atomic_private_bytes(destination: &Path, bytes: &[u8]) -> io::Result<u64> {
    let (mut tmp_file, tmp_path) = create_private_temp_sibling(destination, "atomic")?;
    let res = (|| -> io::Result<u64> {
        tmp_file.write_all(bytes)?;
        tmp_file.sync_all()?;
        drop(tmp_file);
        set_private_file_permissions(&tmp_path)?;
        atomic_replace_file(&tmp_path, destination)?;
        Ok(bytes.len() as u64)
    })();

    if res.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }
    res
}

/// Classifica extensão em `(mime_type, category)` canônicos para `vault_files`.
pub fn classify_extension_and_category(ext_raw: &str) -> (String, &'static str) {
    let ext = ext_raw.trim().trim_start_matches('.').to_ascii_lowercase();
    match ext.as_str() {
        "png" => ("image/png".to_string(), "photos"),
        "jpg" | "jpeg" => ("image/jpeg".to_string(), "photos"),
        "webp" => ("image/webp".to_string(), "photos"),
        "gif" => ("image/gif".to_string(), "photos"),
        "bmp" => ("image/bmp".to_string(), "photos"),
        "heic" | "heif" => ("image/heic".to_string(), "photos"),
        "pdf" => ("application/pdf".to_string(), "documents"),
        "txt" | "md" | "csv" | "log" => ("text/plain".to_string(), "documents"),
        "json" => ("application/json".to_string(), "documents"),
        "doc" | "docx" => (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document".to_string(),
            "documents",
        ),
        "xls" | "xlsx" => (
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet".to_string(),
            "documents",
        ),
        "mp4" | "m4v" => ("video/mp4".to_string(), "videos"),
        "webm" => ("video/webm".to_string(), "videos"),
        "mov" => ("video/quicktime".to_string(), "videos"),
        "mkv" => ("video/x-matroska".to_string(), "videos"),
        "mp3" => ("audio/mpeg".to_string(), "audio"),
        "wav" => ("audio/wav".to_string(), "audio"),
        "ogg" | "opus" => ("audio/ogg".to_string(), "audio"),
        "flac" => ("audio/flac".to_string(), "audio"),
        _ => ("application/octet-stream".to_string(), "other"),
    }
}

/// Abre uma origem externa selecionada via `DialogPort` reaproveitando toda a proteção ancestral, denylist
/// e anti-hardlink de `open_validated_upload_file` (`content.rs`), extraindo `PhysicalFileId`, tamanho e `mtime_ms`
/// diretamente do descritor aberto (zero TOCTOU).
pub fn open_validated_external_source(path: &Path) -> Result<ValidatedExternalSource, String> {
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        let lower = ext.to_ascii_lowercase();
        if matches!(lower.as_str(), "devosvault" | "dvbackup" | "devosenc") {
            return Err(
                "STORAGE_ERR_VALIDATION: Artefatos criptográficos internos (.devosvault, .dvbackup, .devosenc) não podem ser reimportados como arquivo comum."
                    .to_string(),
            );
        }
    }

    let raw_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .map(str::trim)
        .filter(|n| !n.is_empty())
        .ok_or_else(|| "STORAGE_ERR_VALIDATION: Nome de arquivo inválido.".to_string())?;

    if raw_name.chars().count() > 255 || raw_name.chars().any(char::is_control) {
        return Err(
            "STORAGE_ERR_VALIDATION: Nome do arquivo excede 255 caracteres ou contém caracteres de controle."
                .to_string(),
        );
    }

    let file = open_validated_upload_file(path)
        .map_err(|e| format!("STORAGE_ERR_PERMISSION_DENIED: {e}"))?;

    let phys = extract_physical_file_id_from_open_file(&file)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler identidade física do arquivo: {e}"))?;
    let meta = file
        .metadata()
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler metadados do descritor aberto: {e}"))?;

    if !meta.is_file() {
        return Err(
            "STORAGE_ERR_VALIDATION: A origem selecionada não é um arquivo regular.".to_string(),
        );
    }

    let mtime_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .and_then(|d| i64::try_from(d.as_millis()).ok())
        .unwrap_or(0);

    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let (mime_type, category) = classify_extension_and_category(&extension);

    Ok(ValidatedExternalSource {
        file,
        display_name: raw_name.to_string(),
        extension,
        mime_type,
        category,
        physical_file_id: phys.to_canonical_string(),
        size_bytes: meta.len(),
        mtime_ms,
    })
}

/// Reconfirma no próprio descritor aberto que `(physical_file_id, size_bytes, mtime_ms)` não mudaram durante a leitura.
pub fn verify_open_source_unchanged(
    file: &File,
    expected_phys_id: &str,
    expected_size: u64,
    expected_mtime_ms: i64,
) -> Result<(), String> {
    let phys = extract_physical_file_id_from_open_file(file)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao revalidar identidade física: {e}"))?;
    let meta = file
        .metadata()
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao revalidar metadados: {e}"))?;
    let mtime_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .and_then(|d| i64::try_from(d.as_millis()).ok())
        .unwrap_or(0);

    if phys.to_canonical_string() != expected_phys_id
        || meta.len() != expected_size
        || mtime_ms != expected_mtime_ms
    {
        return Err(
            "STORAGE_ERR_SOURCE_MODIFIED_DURING_COPY: O arquivo de origem foi alterado durante a cópia; tente novamente."
                .to_string(),
        );
    }
    Ok(())
}

#[cfg(target_os = "windows")]
mod win_dacl {
    use std::ffi::{OsString, c_void};
    use std::io;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::os::windows::io::RawHandle;
    use std::path::Path;

    use crate::modules::ipfs::content::encode_wide_nul_checked;

    const TOKEN_QUERY: u32 = 0x0008;
    const TOKEN_USER_CLASS: u32 = 1;
    const SDDL_REVISION_1: u32 = 1;
    const SE_FILE_OBJECT: i32 = 1;
    const DACL_SECURITY_INFORMATION: u32 = 0x0000_0004;
    const PROTECTED_DACL_SECURITY_INFORMATION: u32 = 0x8000_0000;
    const MOVEFILE_REPLACE_EXISTING: u32 = 0x0000_0001;
    const MOVEFILE_WRITE_THROUGH: u32 = 0x0000_0008;

    #[repr(C)]
    struct TokenUserInfo {
        user_sid: *mut c_void,
        attributes: u32,
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetCurrentProcess() -> RawHandle;
        fn CloseHandle(hObject: RawHandle) -> i32;
        fn LocalFree(hMem: *mut c_void) -> *mut c_void;
        fn MoveFileExW(
            lpExistingFileName: *const u16,
            lpNewFileName: *const u16,
            dwFlags: u32,
        ) -> i32;
    }

    #[link(name = "advapi32")]
    unsafe extern "system" {
        fn OpenProcessToken(
            ProcessHandle: RawHandle,
            DesiredAccess: u32,
            TokenHandle: *mut RawHandle,
        ) -> i32;

        fn GetTokenInformation(
            TokenHandle: RawHandle,
            TokenInformationClass: u32,
            TokenInformation: *mut c_void,
            TokenInformationLength: u32,
            ReturnLength: *mut u32,
        ) -> i32;

        fn ConvertSidToStringSidW(Sid: *mut c_void, StringSid: *mut *mut u16) -> i32;

        fn ConvertStringSecurityDescriptorToSecurityDescriptorW(
            StringSecurityDescriptor: *const u16,
            StringSDRevision: u32,
            SecurityDescriptor: *mut *mut c_void,
            SecurityDescriptorSize: *mut u32,
        ) -> i32;

        fn GetSecurityDescriptorDacl(
            pSecurityDescriptor: *mut c_void,
            lpbDaclPresent: *mut i32,
            pDacl: *mut *mut c_void,
            lpbDaclDefaulted: *mut i32,
        ) -> i32;

        fn SetNamedSecurityInfoW(
            pObjectName: *const u16,
            ObjectType: i32,
            SecurityInfo: u32,
            psidOwner: *mut c_void,
            psidGroup: *mut c_void,
            pDacl: *mut c_void,
            pSacl: *mut c_void,
        ) -> u32;
    }

    struct LocalAllocGuard(*mut c_void);

    impl Drop for LocalAllocGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                // SAFETY: ponteiro alocado por API Win32 documentada para liberação com `LocalFree`.
                unsafe {
                    let _ = LocalFree(self.0);
                }
            }
        }
    }

    struct HandleCloseGuard(RawHandle);

    impl Drop for HandleCloseGuard {
        fn drop(&mut self) {
            if !self.0.is_null() && (self.0 as isize) != -1 {
                // SAFETY: handle aberto por `OpenProcessToken`.
                unsafe {
                    let _ = CloseHandle(self.0);
                }
            }
        }
    }

    fn current_user_sid_string() -> io::Result<String> {
        let mut token: RawHandle = std::ptr::null_mut();
        // SAFETY: `GetCurrentProcess` retorna pseudo-handle válido e `token` recebe o handle aberto.
        let ok = unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) };
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        let _token_guard = HandleCloseGuard(token);

        let mut needed: u32 = 0;
        // SAFETY: primeira chamada obtém o tamanho necessário para `TokenUser`.
        unsafe {
            let _ = GetTokenInformation(
                token,
                TOKEN_USER_CLASS,
                std::ptr::null_mut(),
                0,
                &mut needed,
            );
        }
        if needed == 0 {
            return Err(io::Error::last_os_error());
        }

        let mut buffer = vec![0u8; needed as usize];
        // SAFETY: `buffer` possui `needed` bytes alinhados para `TokenUserInfo`.
        let ok_info = unsafe {
            GetTokenInformation(
                token,
                TOKEN_USER_CLASS,
                buffer.as_mut_ptr().cast::<c_void>(),
                needed,
                &mut needed,
            )
        };
        if ok_info == 0 {
            return Err(io::Error::last_os_error());
        }

        let token_user = unsafe { &*(buffer.as_ptr().cast::<TokenUserInfo>()) };
        let mut wide_sid_ptr: *mut u16 = std::ptr::null_mut();
        // SAFETY: `token_user.user_sid` é válido enquanto `buffer` vive; `wide_sid_ptr` é liberado com `LocalFree`.
        let ok_sid = unsafe { ConvertSidToStringSidW(token_user.user_sid, &mut wide_sid_ptr) };
        if ok_sid == 0 || wide_sid_ptr.is_null() {
            return Err(io::Error::last_os_error());
        }
        let _sid_guard = LocalAllocGuard(wide_sid_ptr.cast::<c_void>());

        let mut len = 0usize;
        // SAFETY: string UTF-16 retornada por `ConvertSidToStringSidW` é terminada por NUL.
        unsafe {
            while *wide_sid_ptr.add(len) != 0 {
                len += 1;
            }
            let slice = std::slice::from_raw_parts(wide_sid_ptr, len);
            Ok(OsString::from_wide(slice).to_string_lossy().into_owned())
        }
    }

    pub(super) fn apply_protected_owner_dacl(dir: &Path) -> io::Result<()> {
        let user_sid = current_user_sid_string()?;
        let sddl = format!("D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;{user_sid})");
        let wide_sddl = encode_wide_nul_checked(std::ffi::OsStr::new(&sddl).encode_wide())?;
        let wide_dir = encode_wide_nul_checked(dir.as_os_str().encode_wide())?;

        let mut sd_ptr: *mut c_void = std::ptr::null_mut();
        // SAFETY: `wide_sddl` é UTF-16 NUL-terminada e `sd_ptr` é liberado por `LocalFree`.
        let ok_sd = unsafe {
            ConvertStringSecurityDescriptorToSecurityDescriptorW(
                wide_sddl.as_ptr(),
                SDDL_REVISION_1,
                &mut sd_ptr,
                std::ptr::null_mut(),
            )
        };
        if ok_sd == 0 || sd_ptr.is_null() {
            return Err(io::Error::last_os_error());
        }
        let _sd_guard = LocalAllocGuard(sd_ptr);

        let mut dacl_present: i32 = 0;
        let mut dacl_defaulted: i32 = 0;
        let mut dacl_ptr: *mut c_void = std::ptr::null_mut();
        // SAFETY: `sd_ptr` é descritor de segurança válido recém-construído.
        let ok_dacl = unsafe {
            GetSecurityDescriptorDacl(
                sd_ptr,
                &mut dacl_present,
                &mut dacl_ptr,
                &mut dacl_defaulted,
            )
        };
        if ok_dacl == 0 || dacl_present == 0 || dacl_ptr.is_null() {
            return Err(io::Error::last_os_error());
        }

        // SAFETY: `wide_dir` é NUL-terminado e `dacl_ptr` pertence a `sd_ptr` vivo neste escopo.
        let status = unsafe {
            SetNamedSecurityInfoW(
                wide_dir.as_ptr(),
                SE_FILE_OBJECT,
                DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                dacl_ptr,
                std::ptr::null_mut(),
            )
        };
        if status != 0 {
            return Err(io::Error::from_raw_os_error(status as i32));
        }
        Ok(())
    }

    pub(super) fn atomic_move_replace_write_through(
        temp_src: &Path,
        destination: &Path,
    ) -> io::Result<()> {
        let w_src = encode_wide_nul_checked(temp_src.as_os_str().encode_wide())?;
        let w_dst = encode_wide_nul_checked(destination.as_os_str().encode_wide())?;
        // SAFETY: buffers UTF-16 NUL-terminados válidos durante toda a chamada `MoveFileExW`.
        let ok = unsafe {
            MoveFileExW(
                w_src.as_ptr(),
                w_dst.as_ptr(),
                MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
            )
        };
        if ok != 0 {
            Ok(())
        } else {
            Err(io::Error::last_os_error())
        }
    }
}
