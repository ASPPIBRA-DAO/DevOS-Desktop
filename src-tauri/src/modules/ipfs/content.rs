//! Gerenciador de conteúdo IPFS: Upload e Download em streaming com verificação de SHA-256 e proteção contra TOCTOU.
//!
//! Políticas de Integridade e Segurança:
//! 1. Fluxo de leitura único no upload: valida `metadata().is_file()` diretamente no descritor aberto e calcula o SHA-256 exatamente sobre os blocos transmitidos ao Kubo (zero TOCTOU).
//! 2. Processamento em chunks de 64 KiB: o arquivo nunca é carregado integralmente na memória nem convertido em Base64.
//! 3. Downloads gravados em arquivo temporário curto e fixo `.devos-dl-<uuid>.tmp` com `create_new(true)` e limpeza garantida por guard RAII (`TempFileCleanupGuard`) inclusive em cancelamento/drop da future.
//! 4. Controle explícito de sobrescrita (`overwrite: bool`, padrão `false`) com publicação atômica primária via `renameat2(RENAME_NOREPLACE)` / `renamex_np(RENAME_EXCL)` / `MoveFileExW` e fallback `hard_link` (fail-closed), seguida de `fsync` do diretório pai em Unix.
//! 5. Validação sintática estrita de SHA-256 (`0x`/`0X`/64 hex ASCII), caminhos e referência do catálogo antes de iniciar transferências de rede no download.

use chrono::Utc;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::ffi::OsString;
use std::fs::{self, File};
use std::path::{Component, Path, PathBuf};
use std::pin::Pin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::task::{Context, Poll};
use tokio::fs::File as TokioFile;
use tokio::io::{AsyncRead, ReadBuf};

use super::client::{KuboClient, validate_cid};
use super::daemon::DaemonManager;
use super::models::{
    IpfsDownloadOptions, IpfsDownloadResult, IpfsUploadOptions, IpfsUploadResult, ManagedPinRecord,
};
use super::pinning::{find_managed_pin_in_context_async, register_managed_pin_async};

const UPLOAD_STREAM_CHUNK_BYTES: usize = 65_536;
const DOWNLOAD_WRITE_CHANNEL_CAPACITY: usize = 8; // Backpressure limitado a 8 blocos (~512 KiB)

/// Guard RAII que garante remoção do arquivo temporário `.devos-dl-<uuid>.tmp` mesmo se a
/// future de `download_file` for cancelada/dropada no meio da transferência ou entrar em pânico.
struct TempFileCleanupGuard {
    path: Option<PathBuf>,
}

impl TempFileCleanupGuard {
    fn new(path: PathBuf) -> Self {
        Self { path: Some(path) }
    }

    fn path(&self) -> Option<&Path> {
        self.path.as_deref()
    }

    fn take(&mut self) -> Option<PathBuf> {
        self.path.take()
    }

    fn disarm(&mut self) {
        self.path = None;
    }
}

impl Drop for TempFileCleanupGuard {
    fn drop(&mut self) {
        if let Some(path) = self.path.take() {
            remove_temp_file_logged(&path);
        }
    }
}

/// Remove arquivo temporário registrando diagnóstico caso ocorra erro diferente de `NotFound`.
fn remove_temp_file_logged(path: &Path) {
    if let Err(err) = fs::remove_file(path)
        && err.kind() != std::io::ErrorKind::NotFound
    {
        log::warn!(
            "Falha ao remover arquivo temporário IPFS '{}': {err}",
            path.display()
        );
    }
}

/// Sincroniza o diretório pai no Unix (best-effort) após publicação atômica bem-sucedida,
/// garantindo persistência da entrada de diretório sem reverter nem reportar falso erro pós-rename.
#[cfg(unix)]
fn sync_parent_dir_best_effort(target_path: &Path) {
    if let Some(parent) = target_path.parent().filter(|p| !p.as_os_str().is_empty())
        && let Err(err) = File::open(parent).and_then(|dir| dir.sync_all())
    {
        log::warn!(
            "Não foi possível executar fsync no diretório pai '{}' após publicação atômica: {err}",
            parent.display()
        );
    }
}

#[cfg(not(unix))]
fn sync_parent_dir_best_effort(_target_path: &Path) {}

/// Reconcilia o resultado do stream HTTP (`/cat`) com o resultado da thread de escrita em disco,
/// priorizando sempre o erro raiz de escrita/sincronização sobre o erro secundário de fechamento do canal.
#[cfg(test)]
pub(crate) fn reconcile_stream_and_writer_results(
    stream_res: Result<u64, String>,
    writer_res: Result<(), String>,
) -> Result<u64, String> {
    match (stream_res, writer_res) {
        (Ok(bytes), Ok(())) => Ok(bytes),
        (_, Err(write_err)) => Err(write_err),
        (Err(stream_err), Ok(())) => Err(stream_err),
    }
}

/// Leitor assíncrono que intercepta cada bloco transmitido para calcular o SHA-256 e tamanho de forma concorrente.
pub(crate) struct HashingAsyncReader<R> {
    pub(crate) inner: R,
    pub(crate) hasher: Arc<Mutex<Sha256>>,
    pub(crate) total_bytes: Arc<AtomicU64>,
}

impl<R: AsyncRead + Unpin> AsyncRead for HashingAsyncReader<R> {
    fn poll_read(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<std::io::Result<()>> {
        let prev_len = buf.filled().len();
        match Pin::new(&mut self.inner).poll_read(cx, buf) {
            Poll::Ready(Ok(())) => {
                let new_len = buf.filled().len();
                let added = &buf.filled()[prev_len..new_len];
                if !added.is_empty() {
                    let mut guard = self.hasher.lock().unwrap_or_else(|p| p.into_inner());
                    guard.update(added);
                    let added_len = added.len() as u64;
                    let mut current = self.total_bytes.load(Ordering::Relaxed);
                    loop {
                        match self.total_bytes.compare_exchange_weak(
                            current,
                            current.saturating_add(added_len),
                            Ordering::Relaxed,
                            Ordering::Relaxed,
                        ) {
                            Ok(_) => break,
                            Err(observed) => current = observed,
                        }
                    }
                }
                Poll::Ready(Ok(()))
            }
            other => other,
        }
    }
}

/// Calcula o checksum linear SHA-256 de um arquivo em streaming (utilizado para validações estáticas e testes).
#[cfg(test)]
pub(crate) fn compute_file_sha256(path: &Path) -> Result<(String, u64), String> {
    use std::io::Read;

    let mut file = File::open(path)
        .map_err(|e| format!("Falha ao abrir arquivo '{}': {e}", path.display()))?;

    let mut hasher = Sha256::new();
    let mut buffer = [0u8; UPLOAD_STREAM_CHUNK_BYTES];
    let mut total_bytes = 0u64;

    loop {
        let n = file
            .read(&mut buffer)
            .map_err(|e| format!("Falha ao ler bloco do arquivo: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
        total_bytes = total_bytes.saturating_add(n as u64);
    }

    let digest = hasher.finalize();
    Ok((format!("0x{}", hex::encode(digest)), total_bytes))
}

/// Valida e normaliza estritamente um digest SHA-256 hexadecimal.
///
/// Aceita prefixo `0x`, `0X` ou nenhum prefixo, exige exatamente 64 dígitos hexadecimais ASCII
/// e retorna a representação canônica `0x<64-hex-minúsculas>`.
pub fn validate_and_normalize_sha256(hash: &str) -> Result<String, String> {
    let trimmed = hash.trim();
    let clean = trimmed
        .strip_prefix("0x")
        .or_else(|| trimmed.strip_prefix("0X"))
        .unwrap_or(trimmed);

    if clean.len() != 64 || !clean.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(format!(
            "Hash SHA-256 inválido ('{trimmed}'): esperado 64 dígitos hexadecimais ASCII (com ou sem prefixo 0x/0X)."
        ));
    }

    Ok(format!("0x{}", clean.to_ascii_lowercase()))
}

/// Renomeia atomicamente `src` para `dst` SEM substituir `dst` caso já exista (`RENAME_NOREPLACE` no Linux).
///
/// Requisito de ABI: utiliza o símbolo `renameat2` da libc do sistema (`glibc >= 2.28`, kernel Linux `>= 3.15`).
/// Se o sistema operacional ou o sistema de arquivos não suportar a flag (`ENOSYS`/`EINVAL`), retorna `Err`
/// para que o chamador acione o fallback seguro via `hard_link` ou falhe fechado (`fail-closed`).
#[cfg(target_os = "linux")]
pub(crate) fn atomic_rename_noreplace(src: &Path, dst: &Path) -> std::io::Result<()> {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;

    unsafe extern "C" {
        fn renameat2(
            olddirfd: std::ffi::c_int,
            oldpath: *const std::ffi::c_char,
            newdirfd: std::ffi::c_int,
            newpath: *const std::ffi::c_char,
            flags: std::ffi::c_uint,
        ) -> std::ffi::c_int;
    }

    const AT_FDCWD: std::ffi::c_int = -100;
    const RENAME_NOREPLACE: std::ffi::c_uint = 1;

    let c_src = CString::new(src.as_os_str().as_bytes()).map_err(|_| {
        std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "Caminho de origem contém byte nulo interno",
        )
    })?;
    let c_dst = CString::new(dst.as_os_str().as_bytes()).map_err(|_| {
        std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "Caminho de destino contém byte nulo interno",
        )
    })?;

    // SAFETY: `c_src` e `c_dst` são `CString` válidas, NUL-terminadas sem bytes nulos internos,
    // e seus buffers permanecem vivos e imutáveis durante toda a chamada síncrona `renameat2`.
    let rc = unsafe {
        renameat2(
            AT_FDCWD,
            c_src.as_ptr(),
            AT_FDCWD,
            c_dst.as_ptr(),
            RENAME_NOREPLACE,
        )
    };
    if rc == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

/// Renomeia atomicamente `src` para `dst` sem sobrescrita no macOS (`renamex_np` + `RENAME_EXCL`).
#[cfg(target_os = "macos")]
pub(crate) fn atomic_rename_noreplace(src: &Path, dst: &Path) -> std::io::Result<()> {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;

    unsafe extern "C" {
        fn renamex_np(
            from: *const std::ffi::c_char,
            to: *const std::ffi::c_char,
            flags: std::ffi::c_uint,
        ) -> std::ffi::c_int;
    }

    const RENAME_EXCL: std::ffi::c_uint = 0x0000_0004;

    let c_src = CString::new(src.as_os_str().as_bytes()).map_err(|_| {
        std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "Caminho de origem contém byte nulo interno",
        )
    })?;
    let c_dst = CString::new(dst.as_os_str().as_bytes()).map_err(|_| {
        std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "Caminho de destino contém byte nulo interno",
        )
    })?;

    // SAFETY: `c_src` e `c_dst` são `CString` válidas, NUL-terminadas sem bytes nulos internos,
    // e seus ponteiros permanecem vivos e imutáveis durante toda a chamada síncrona `renamex_np`.
    let rc = unsafe { renamex_np(c_src.as_ptr(), c_dst.as_ptr(), RENAME_EXCL) };
    if rc == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

/// Raiz adicional de `app_data_dir()` registrada em tempo de execução via `AppHandle`.
static RUNTIME_APP_DATA_DIR: RwLock<Option<PathBuf>> = RwLock::new(None);

/// Registra o diretório real de dados da edição ativa resolvido por `app.path().app_data_dir()`.
pub(crate) fn register_runtime_app_data_dir(dir: PathBuf) {
    if dir.as_os_str().is_empty() {
        return;
    }
    if let Ok(mut guard) = RUNTIME_APP_DATA_DIR.write() {
        *guard = Some(dir);
    }
}

#[cfg(test)]
pub(crate) fn clear_runtime_app_data_dir_for_test() {
    if let Ok(mut guard) = RUNTIME_APP_DATA_DIR.write() {
        *guard = None;
    }
}

#[cfg(test)]
static TEST_EXTRA_PROTECTED_ROOTS: RwLock<Vec<PathBuf>> = RwLock::new(Vec::new());

/// Guard RAII exclusivo para testes que injeta raízes protegidas temporárias sem tocar em `$HOME` real.
#[cfg(test)]
pub(crate) struct ExtraProtectedRootsTestGuard {
    added: Vec<PathBuf>,
}

#[cfg(test)]
impl ExtraProtectedRootsTestGuard {
    pub(crate) fn new(roots: Vec<PathBuf>) -> Self {
        if let Ok(mut guard) = TEST_EXTRA_PROTECTED_ROOTS.write() {
            for r in &roots {
                guard.push(r.clone());
            }
        }
        Self { added: roots }
    }
}

#[cfg(test)]
impl Drop for ExtraProtectedRootsTestGuard {
    fn drop(&mut self) {
        if let Ok(mut guard) = TEST_EXTRA_PROTECTED_ROOTS.write() {
            guard.retain(|existing| !self.added.contains(existing));
        }
    }
}

const PROTECTED_DEVOS_APP_IDS: [&str; 3] = ["devos", "br.aspp.devos.node", "br.aspp.devos.cockpit"];

/// Identidade física real de um arquivo aberto no sistema de arquivos (anti-hardlink / anti-TOCTOU).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(crate) enum PhysicalFileId {
    #[cfg(unix)]
    Unix { dev: u64, ino: u64 },
    #[cfg(target_os = "windows")]
    Windows {
        volume_serial: u64,
        file_id: [u8; 16],
    },
}

impl PhysicalFileId {
    /// Codifica a identidade física do descritor aberto em representação canônica estável para `local_file_sources`.
    pub(crate) fn to_canonical_string(self) -> String {
        match self {
            #[cfg(unix)]
            PhysicalFileId::Unix { dev, ino } => format!("unix:{dev:016x}:{ino:016x}"),
            #[cfg(target_os = "windows")]
            PhysicalFileId::Windows {
                volume_serial,
                file_id,
            } => format!("win:{volume_serial:016x}:{}", hex::encode(file_id)),
        }
    }
}

/// Extrai o `PhysicalFileId` diretamente de um `std::fs::File` aberto sem reabrir o caminho.
pub(crate) fn extract_physical_file_id_from_open_file(
    file: &File,
) -> std::io::Result<PhysicalFileId> {
    #[cfg(unix)]
    {
        physical_file_id_from_file(file)
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::io::AsRawHandle;
        win_fs_guard::physical_id_from_handle(file.as_raw_handle())
    }
}

/// Resolve um caminho possivelmente ainda inexistente canonicalizando o ancestral existente mais profundo
/// e anexando os componentes restantes (compatível com prefixo `\\?\` no Windows e diretórios futuros).
fn canonicalize_deepest_existing_ancestor(path: &Path) -> std::io::Result<PathBuf> {
    let mut existing = path;
    let mut suffix = Vec::<OsString>::new();
    while !existing.exists() {
        let Some(name) = existing.file_name() else {
            break;
        };
        suffix.push(name.to_os_string());
        match existing.parent() {
            Some(p) if !p.as_os_str().is_empty() => existing = p,
            _ => break,
        }
    }
    let mut base = existing.canonicalize()?;
    for comp in suffix.into_iter().rev() {
        base.push(comp);
    }
    Ok(base)
}

/// Normaliza segmentos de caminho removendo prefixos verbatim do Windows (`\\?\`, `\\?\UNC\`)
/// para permitir comparação componente a componente *case-exact* e *case-folded*.
fn normalized_comparable_segments(path: &Path) -> Vec<String> {
    let raw = path.to_string_lossy();
    let cleaned: String = if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        raw.into_owned()
    };

    let mut segments = Vec::new();
    for comp in Path::new(&cleaned).components() {
        match comp {
            Component::Prefix(p) => {
                segments.push(p.as_os_str().to_string_lossy().into_owned());
            }
            Component::RootDir => {
                segments.push("/".to_string());
            }
            Component::Normal(s) => {
                segments.push(s.to_string_lossy().into_owned());
            }
            Component::CurDir => {}
            Component::ParentDir => {
                segments.push("..".to_string());
            }
        }
    }
    segments
}

/// Verifica de forma *fail-closed* se `candidate` está contido em `root` por correspondência
/// exata de bytes/componentes OU por correspondência *case-folded* Unicode/ASCII.
fn path_starts_with_fail_closed(candidate: &Path, root: &Path) -> bool {
    if root.as_os_str().is_empty() {
        return false;
    }
    if candidate.starts_with(root) {
        return true;
    }
    let cand_segs = normalized_comparable_segments(candidate);
    let root_segs = normalized_comparable_segments(root);
    if root_segs.is_empty() || cand_segs.len() < root_segs.len() {
        return false;
    }
    root_segs
        .iter()
        .zip(cand_segs.iter())
        .all(|(r, c)| r == c || r.to_lowercase() == c.to_lowercase())
}

fn is_path_in_protected_roots(candidate: &Path, roots: &[PathBuf]) -> bool {
    roots
        .iter()
        .any(|root| path_starts_with_fail_closed(candidate, root))
}

fn push_root_with_canonical_variant(out: &mut Vec<PathBuf>, root: PathBuf) {
    if root.as_os_str().is_empty() {
        return;
    }
    if let Ok(canon) = canonicalize_deepest_existing_ancestor(&root)
        && !out.contains(&canon)
    {
        out.push(canon);
    }
    if !out.contains(&root) {
        out.push(root);
    }
}

/// Constrói a denylist completa de diretórios internos protegidos do DevOS (Node + Cockpit + legado)
/// e do Kubo/IPFS (`~/.ipfs` e `$IPFS_PATH`).
pub(crate) fn collect_protected_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();

    for base in [dirs::data_dir(), dirs::data_local_dir(), dirs::config_dir()]
        .into_iter()
        .flatten()
    {
        for app_id in PROTECTED_DEVOS_APP_IDS {
            push_root_with_canonical_variant(&mut roots, base.join(app_id));
        }
    }

    if let Ok(guard) = RUNTIME_APP_DATA_DIR.read()
        && let Some(ref runtime_dir) = *guard
    {
        push_root_with_canonical_variant(&mut roots, runtime_dir.clone());
    }

    if let Some(home) = dirs::home_dir() {
        push_root_with_canonical_variant(&mut roots, home.join(".ipfs"));
    }

    if let Some(ipfs_env) = std::env::var_os("IPFS_PATH")
        && !ipfs_env.is_empty()
    {
        let env_path = PathBuf::from(ipfs_env);
        let abs_env = if env_path.is_absolute() {
            env_path
        } else if let Ok(cwd) = std::env::current_dir() {
            cwd.join(env_path)
        } else {
            env_path
        };
        push_root_with_canonical_variant(&mut roots, abs_env);
    }

    #[cfg(test)]
    if let Ok(guard) = TEST_EXTRA_PROTECTED_ROOTS.read() {
        for extra in guard.iter() {
            push_root_with_canonical_variant(&mut roots, extra.clone());
        }
    }

    roots
}

fn is_sensitive_protected_filename(name_lower: &str) -> bool {
    name_lower.starts_with("devos_vault.sqlite")
        || name_lower.starts_with("real_estate.sqlite")
        || name_lower.starts_with("storage.sqlite")
        || (name_lower.starts_with("storage-header") && name_lower.contains(".json"))
        || name_lower.starts_with("backup-manifest.json")
        || name_lower.starts_with("swap-journal.json")
        || name_lower.starts_with("managed-pins.json")
        || name_lower == "config"
        || name_lower == "swarm.key"
        || name_lower == "api"
}

#[cfg(unix)]
fn physical_file_id_from_file(file: &File) -> std::io::Result<PhysicalFileId> {
    use std::os::unix::fs::MetadataExt;
    let meta = file.metadata()?;
    Ok(PhysicalFileId::Unix {
        dev: meta.dev(),
        ino: meta.ino(),
    })
}

#[cfg(unix)]
fn physical_file_id_from_existing_regular_no_follow(path: &Path) -> Option<PhysicalFileId> {
    use std::os::unix::fs::MetadataExt;
    let meta = fs::symlink_metadata(path).ok()?;
    if !meta.file_type().is_file() {
        return None;
    }
    Some(PhysicalFileId::Unix {
        dev: meta.dev(),
        ino: meta.ino(),
    })
}

#[cfg(target_os = "windows")]
mod win_fs_guard {
    use super::{File, Path, PathBuf, PhysicalFileId, encode_wide_nul_checked};
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle};

    const GENERIC_READ: u32 = 0x8000_0000;
    const FILE_SHARE_READ: u32 = 0x0000_0001;
    const FILE_SHARE_WRITE: u32 = 0x0000_0002;
    const FILE_SHARE_DELETE: u32 = 0x0000_0004;
    const OPEN_EXISTING: u32 = 3;
    const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
    const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
    const FILE_ATTRIBUTE_DIRECTORY: u32 = 0x0000_0010;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;
    const FILE_TYPE_DISK: u32 = 0x0001;
    const VOLUME_NAME_DOS: u32 = 0x0;
    const FILE_ID_INFO_CLASS: i32 = 18;

    #[repr(C)]
    #[allow(non_snake_case)]
    struct ByHandleFileInformation {
        dwFileAttributes: u32,
        ftCreationTimeLow: u32,
        ftCreationTimeHigh: u32,
        ftLastAccessTimeLow: u32,
        ftLastAccessTimeHigh: u32,
        ftLastWriteTimeLow: u32,
        ftLastWriteTimeHigh: u32,
        dwVolumeSerialNumber: u32,
        nFileSizeHigh: u32,
        nFileSizeLow: u32,
        nNumberOfLinks: u32,
        nFileIndexHigh: u32,
        nFileIndexLow: u32,
    }

    #[repr(C)]
    #[allow(non_snake_case)]
    struct WinFileIdInfo {
        VolumeSerialNumber: u64,
        FileId: [u8; 16],
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn CreateFileW(
            lpFileName: *const u16,
            dwDesiredAccess: u32,
            dwShareMode: u32,
            lpSecurityAttributes: *const std::ffi::c_void,
            dwCreationDisposition: u32,
            dwFlagsAndAttributes: u32,
            hTemplateFile: RawHandle,
        ) -> RawHandle;

        fn GetFileInformationByHandle(
            hFile: RawHandle,
            lpFileInformation: *mut ByHandleFileInformation,
        ) -> i32;

        fn GetFileInformationByHandleEx(
            hFile: RawHandle,
            FileInformationClass: i32,
            lpFileInformation: *mut std::ffi::c_void,
            dwBufferSize: u32,
        ) -> i32;

        fn GetFinalPathNameByHandleW(
            hFile: RawHandle,
            lpszFilePath: *mut u16,
            cchFilePath: u32,
            dwFlags: u32,
        ) -> u32;

        fn GetFileType(hFile: RawHandle) -> u32;
    }

    fn is_invalid_handle(h: RawHandle) -> bool {
        h.is_null() || (h as isize) == -1
    }

    fn open_raw_handle_no_reparse(
        path: &Path,
        desired_access: u32,
        backup_semantics: bool,
    ) -> std::io::Result<OwnedHandle> {
        let wide = encode_wide_nul_checked(path.as_os_str().encode_wide())?;
        let mut flags = FILE_FLAG_OPEN_REPARSE_POINT;
        if backup_semantics {
            flags |= FILE_FLAG_BACKUP_SEMANTICS;
        }
        // SAFETY: `wide` é UTF-16 NUL-terminado sem zeros internos.
        let raw = unsafe {
            CreateFileW(
                wide.as_ptr(),
                desired_access,
                FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                std::ptr::null(),
                OPEN_EXISTING,
                flags,
                std::ptr::null_mut(),
            )
        };
        if is_invalid_handle(raw) {
            return Err(std::io::Error::last_os_error());
        }
        // SAFETY: `raw` foi validado como handle aberto válido retornado por `CreateFileW`.
        Ok(unsafe { OwnedHandle::from_raw_handle(raw) })
    }

    fn query_basic_info(handle: RawHandle) -> std::io::Result<ByHandleFileInformation> {
        let mut info = std::mem::MaybeUninit::<ByHandleFileInformation>::zeroed();
        // SAFETY: `handle` é válido e `info` aponta para struct `ByHandleFileInformation` alinhada.
        let ok = unsafe { GetFileInformationByHandle(handle, info.as_mut_ptr()) };
        if ok == 0 {
            return Err(std::io::Error::last_os_error());
        }
        // SAFETY: `GetFileInformationByHandle` retornou sucesso != 0 inicializando `info`.
        Ok(unsafe { info.assume_init() })
    }

    pub(super) fn physical_id_from_handle(handle: RawHandle) -> std::io::Result<PhysicalFileId> {
        let mut id_info = WinFileIdInfo {
            VolumeSerialNumber: 0,
            FileId: [0u8; 16],
        };
        // SAFETY: `id_info` possui layout C compatível com `FILE_ID_INFO` (24 bytes).
        let ok_ex = unsafe {
            GetFileInformationByHandleEx(
                handle,
                FILE_ID_INFO_CLASS,
                (&mut id_info as *mut WinFileIdInfo).cast::<std::ffi::c_void>(),
                std::mem::size_of::<WinFileIdInfo>() as u32,
            )
        };
        if ok_ex != 0 {
            return Ok(PhysicalFileId::Windows {
                volume_serial: id_info.VolumeSerialNumber,
                file_id: id_info.FileId,
            });
        }

        let basic = query_basic_info(handle)?;
        let mut fallback_id = [0u8; 16];
        fallback_id[0..4].copy_from_slice(&basic.nFileIndexLow.to_le_bytes());
        fallback_id[4..8].copy_from_slice(&basic.nFileIndexHigh.to_le_bytes());
        Ok(PhysicalFileId::Windows {
            volume_serial: u64::from(basic.dwVolumeSerialNumber),
            file_id: fallback_id,
        })
    }

    pub(super) fn query_final_path_by_handle(handle: RawHandle) -> std::io::Result<PathBuf> {
        let mut buf = vec![0u16; 512];
        // SAFETY: `buf` possui capacidade `buf.len()` em `u16`.
        let len = unsafe {
            GetFinalPathNameByHandleW(handle, buf.as_mut_ptr(), buf.len() as u32, VOLUME_NAME_DOS)
        };
        if len == 0 {
            return Err(std::io::Error::last_os_error());
        }
        if (len as usize) >= buf.len() {
            buf.resize((len as usize) + 1, 0);
            // SAFETY: buffer redimensionado para comportar `len + 1` unidades UTF-16.
            let len2 = unsafe {
                GetFinalPathNameByHandleW(
                    handle,
                    buf.as_mut_ptr(),
                    buf.len() as u32,
                    VOLUME_NAME_DOS,
                )
            };
            if len2 == 0 || (len2 as usize) >= buf.len() {
                return Err(std::io::Error::last_os_error());
            }
            return Ok(PathBuf::from(std::ffi::OsString::from_wide(
                &buf[..len2 as usize],
            )));
        }
        Ok(PathBuf::from(std::ffi::OsString::from_wide(
            &buf[..len as usize],
        )))
    }

    pub(super) fn verify_ancestor_chain_no_reparse(dir_path: &Path) -> Result<PathBuf, String> {
        let mut chain = Vec::new();
        let mut cur = Some(dir_path);
        while let Some(p) = cur {
            if p.as_os_str().is_empty() {
                break;
            }
            chain.push(p.to_path_buf());
            cur = p.parent().filter(|parent| *parent != p);
        }
        chain.reverse();

        let mut deepest_final_path = None;
        for ancestor in chain {
            let handle = open_raw_handle_no_reparse(&ancestor, 0, true).map_err(|e| {
                if e.kind() == std::io::ErrorKind::NotFound {
                    format!(
                        "Diretório inválido ou inexistente ('{}'): {e}",
                        ancestor.display()
                    )
                } else {
                    format!(
                        "Falha ao validar ancestral '{}' no Windows: {e}",
                        ancestor.display()
                    )
                }
            })?;
            let info = query_basic_info(handle.as_raw_handle()).map_err(|e| {
                format!(
                    "Falha ao inspecionar atributos do diretório '{}': {e}",
                    ancestor.display()
                )
            })?;
            if (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
                return Err(format!(
                    "Acesso bloqueado: reparse point/symlink detectado no ancestral '{}'.",
                    ancestor.display()
                ));
            }
            if (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0 {
                return Err(format!(
                    "Caminho ancestral não é um diretório válido: '{}'.",
                    ancestor.display()
                ));
            }
            deepest_final_path = Some(query_final_path_by_handle(handle.as_raw_handle()).map_err(
                |e| {
                    format!(
                        "Falha ao resolver caminho final do handle '{}': {e}",
                        ancestor.display()
                    )
                },
            )?);
        }

        deepest_final_path.ok_or_else(|| "Caminho de diretório inválido.".to_string())
    }

    pub(super) fn open_validated_regular_file(
        abs_path: &Path,
    ) -> Result<(File, PathBuf, PhysicalFileId), String> {
        let parent = abs_path
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .ok_or_else(|| format!("Caminho de arquivo inválido: '{}'", abs_path.display()))?;
        let _ = verify_ancestor_chain_no_reparse(parent)?;

        let handle = open_raw_handle_no_reparse(abs_path, GENERIC_READ, false).map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                format!("Arquivo não encontrado: '{}'", abs_path.display())
            } else {
                format!(
                    "Falha ao abrir arquivo '{}' com proteção anti-reparse: {e}",
                    abs_path.display()
                )
            }
        })?;

        // SAFETY: `handle` é um handle aberto válido.
        let file_type = unsafe { GetFileType(handle.as_raw_handle()) };
        if file_type != FILE_TYPE_DISK {
            return Err(format!(
                "O caminho informado não é um arquivo regular em disco: '{}'",
                abs_path.display()
            ));
        }

        let info = query_basic_info(handle.as_raw_handle()).map_err(|e| {
            format!(
                "Falha ao consultar atributos do handle '{}': {e}",
                abs_path.display()
            )
        })?;
        if (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err(format!(
                "Upload bloqueado: links simbólicos / reparse points não são permitidos ('{}').",
                abs_path.display()
            ));
        }
        if (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0 {
            return Err(format!(
                "O caminho informado não é um arquivo regular: '{}'",
                abs_path.display()
            ));
        }

        let final_path = query_final_path_by_handle(handle.as_raw_handle()).map_err(|e| {
            format!(
                "Falha ao resolver caminho final do arquivo aberto '{}': {e}",
                abs_path.display()
            )
        })?;
        let phys_id = physical_id_from_handle(handle.as_raw_handle()).map_err(|e| {
            format!(
                "Falha ao obter FILE_ID_INFO do arquivo aberto '{}': {e}",
                abs_path.display()
            )
        })?;
        let std_file = File::from(handle);
        Ok((std_file, final_path, phys_id))
    }

    pub(super) fn inspect_existing_leaf_no_reparse(
        leaf_path: &Path,
    ) -> Result<Option<PhysicalFileId>, String> {
        let handle = match open_raw_handle_no_reparse(leaf_path, 0, true) {
            Ok(h) => h,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => {
                return Err(format!(
                    "Falha ao inspecionar destino existente '{}': {e}",
                    leaf_path.display()
                ));
            }
        };
        let info = query_basic_info(handle.as_raw_handle()).map_err(|e| {
            format!(
                "Falha ao ler metadados do destino existente '{}': {e}",
                leaf_path.display()
            )
        })?;
        if (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err(format!(
                "Download bloqueado: o destino é um link simbólico / reparse point ('{}').",
                leaf_path.display()
            ));
        }
        if (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0 {
            return Err(format!(
                "O caminho de destino é um diretório e não um arquivo: '{}'",
                leaf_path.display()
            ));
        }
        let phys_id = physical_id_from_handle(handle.as_raw_handle()).map_err(|e| {
            format!(
                "Falha ao consultar identidade física do destino '{}': {e}",
                leaf_path.display()
            )
        })?;
        Ok(Some(phys_id))
    }

    pub(super) fn physical_id_from_existing_regular_no_follow(
        path: &Path,
    ) -> Option<PhysicalFileId> {
        let handle = open_raw_handle_no_reparse(path, 0, false).ok()?;
        // SAFETY: `handle` válido.
        if unsafe { GetFileType(handle.as_raw_handle()) } != FILE_TYPE_DISK {
            return None;
        }
        let info = query_basic_info(handle.as_raw_handle()).ok()?;
        if (info.dwFileAttributes & (FILE_ATTRIBUTE_REPARSE_POINT | FILE_ATTRIBUTE_DIRECTORY)) != 0
        {
            return None;
        }
        physical_id_from_handle(handle.as_raw_handle()).ok()
    }
}

#[cfg(target_os = "windows")]
fn physical_file_id_from_existing_regular_no_follow(path: &Path) -> Option<PhysicalFileId> {
    win_fs_guard::physical_id_from_existing_regular_no_follow(path)
}

/// Coleta as identidades físicas (`(dev, ino)` no Unix; `FILE_ID_INFO` 128 bits no Windows)
/// de todos os arquivos internos sensíveis existentes do DevOS e do Kubo/IPFS para impedir
/// publicação ou sobrescrita via *hardlinks* externos.
pub(crate) fn collect_protected_physical_file_ids(roots: &[PathBuf]) -> HashSet<PhysicalFileId> {
    let mut ids = HashSet::new();
    let mut record_file = |candidate: &Path| {
        if let Some(id) = physical_file_id_from_existing_regular_no_follow(candidate) {
            ids.insert(id);
        }
    };

    let scan_dir = |dir: &Path, all_files: bool, record: &mut dyn FnMut(&Path)| {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let entry_path = entry.path();
            if all_files {
                record(&entry_path);
            } else if let Some(name) = entry_path.file_name() {
                let lower = name.to_string_lossy().to_lowercase();
                if is_sensitive_protected_filename(&lower) {
                    record(&entry_path);
                }
            }
        }
    };

    for root in roots {
        for exact in [
            "config",
            "swarm.key",
            "api",
            "storage-header.bak.json",
            "backup-manifest.json",
            "swap-journal.json",
            "managed-pins.json",
        ] {
            record_file(&root.join(exact));
        }

        scan_dir(root, false, &mut record_file);
        scan_dir(&root.join("devos_vault"), true, &mut record_file);
        scan_dir(&root.join("real_estate"), true, &mut record_file);
        scan_dir(&root.join("db"), true, &mut record_file);
        scan_dir(&root.join("db").join("backups"), true, &mut record_file);
        scan_dir(&root.join("ipfs"), false, &mut record_file);
        scan_dir(&root.join("keystore"), true, &mut record_file);
        scan_dir(&root.join("ipfs").join("keystore"), true, &mut record_file);
    }

    ids
}

/// Converte um caminho de entrada em caminho absoluto normalizado sem `..`, recusando
/// caminhos vazios, travessia `Component::ParentDir` e pseudo-filesystems do kernel.
fn prepare_clean_absolute_path(path: &Path) -> Result<PathBuf, String> {
    if path.as_os_str().is_empty() {
        return Err("Caminho de arquivo vazio não é permitido.".to_string());
    }
    if path.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err(format!(
            "Caminho inválido: travessia de diretório ('..') não é permitida ('{}').",
            path.display()
        ));
    }

    let joined = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir()
            .map_err(|e| format!("Falha ao resolver diretório de trabalho atual: {e}"))?
            .join(path)
    };

    let mut clean = PathBuf::new();
    for comp in joined.components() {
        match comp {
            Component::ParentDir => {
                return Err(format!(
                    "Caminho inválido: travessia de diretório ('..') não é permitida ('{}').",
                    path.display()
                ));
            }
            Component::CurDir => {}
            other => clean.push(other.as_os_str()),
        }
    }

    #[cfg(target_os = "linux")]
    {
        for forbidden_virtual in ["/proc", "/sys", "/dev"] {
            if clean.starts_with(forbidden_virtual) {
                return Err(format!(
                    "Acesso bloqueado a pseudo-filesystem do sistema ('{}').",
                    path.display()
                ));
            }
        }
    }

    Ok(clean)
}

#[cfg(unix)]
fn is_unix_symlink_open_errno(raw: Option<i32>) -> bool {
    match raw {
        Some(code) if code == libc::ELOOP => true,
        #[cfg(any(
            target_os = "macos",
            target_os = "freebsd",
            target_os = "netbsd",
            target_os = "openbsd",
            target_os = "dragonfly"
        ))]
        Some(code) if code == libc::EFTYPE => true,
        #[cfg(any(target_os = "freebsd", target_os = "dragonfly"))]
        Some(code) if code == libc::EMLINK => true,
        _ => false,
    }
}

#[cfg(unix)]
fn is_entry_symlink_at(dir_fd: std::os::fd::RawFd, c_name: &std::ffi::CStr) -> bool {
    let mut st = std::mem::MaybeUninit::<libc::stat>::zeroed();
    // SAFETY: `dir_fd` é descritor aberto válido, `c_name` é NUL-terminada e `st` é alinhada.
    let rc = unsafe {
        libc::fstatat(
            dir_fd,
            c_name.as_ptr(),
            st.as_mut_ptr(),
            libc::AT_SYMLINK_NOFOLLOW,
        )
    };
    if rc != 0 {
        return false;
    }
    // SAFETY: `fstatat` retornou 0 inicializando `st`.
    let st = unsafe { st.assume_init() };
    (st.st_mode & libc::S_IFMT) == libc::S_IFLNK
}

#[cfg(target_os = "macos")]
fn normalize_macos_root_system_alias(abs_path: &Path) -> PathBuf {
    use std::os::unix::fs::MetadataExt;
    for alias in ["tmp", "var", "etc"] {
        let prefix = Path::new("/").join(alias);
        if let Ok(rest) = abs_path.strip_prefix(&prefix)
            && let Ok(meta) = fs::symlink_metadata(&prefix)
            && meta.file_type().is_symlink()
            && meta.uid() == 0
        {
            let mut resolved = PathBuf::from("/private").join(alias);
            if !rest.as_os_str().is_empty() {
                resolved.push(rest);
            }
            return resolved;
        }
    }
    abs_path.to_path_buf()
}

/// Caminhada progressiva componente a componente via `openat(..., O_NOFOLLOW | O_CLOEXEC)` a partir de `/`.
/// Utilizada no macOS e como fallback em kernels Linux sem `SYS_openat2` (`ENOSYS`).
#[cfg(unix)]
pub(crate) fn open_unix_progressive_no_symlinks(
    abs_path: &Path,
    expect_directory: bool,
) -> Result<std::os::fd::OwnedFd, String> {
    use std::ffi::CString;
    use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
    use std::os::unix::ffi::OsStrExt;

    #[cfg(target_os = "macos")]
    let effective_abs = normalize_macos_root_system_alias(abs_path);
    #[cfg(not(target_os = "macos"))]
    let effective_abs = abs_path.to_path_buf();

    // SAFETY: literal NUL-terminado `"/"\0`.
    let raw_root = unsafe {
        libc::open(
            c"/".as_ptr(),
            libc::O_RDONLY | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    if raw_root < 0 {
        return Err(format!(
            "Falha ao abrir descritor raiz '/' para travessia segura: {}",
            std::io::Error::last_os_error()
        ));
    }
    // SAFETY: `raw_root >= 0` validado acima.
    let mut cur_fd = unsafe { OwnedFd::from_raw_fd(raw_root) };

    let mut normal_segments = Vec::new();
    for comp in effective_abs.components() {
        if let Component::Normal(seg) = comp {
            normal_segments.push(seg);
        }
    }

    if normal_segments.is_empty() {
        if expect_directory {
            return Ok(cur_fd);
        }
        return Err(format!(
            "O caminho informado não é um arquivo regular: '{}'",
            abs_path.display()
        ));
    }

    for seg in &normal_segments[..normal_segments.len() - 1] {
        let c_seg = CString::new(seg.as_bytes()).map_err(|_| {
            "Caminho contém byte nulo interno em componente de diretório.".to_string()
        })?;
        // SAFETY: `cur_fd` aberto e `c_seg` NUL-terminada.
        let next_raw = unsafe {
            libc::openat(
                cur_fd.as_raw_fd(),
                c_seg.as_ptr(),
                libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC,
            )
        };
        if next_raw < 0 {
            let err = std::io::Error::last_os_error();
            if is_unix_symlink_open_errno(err.raw_os_error())
                || is_entry_symlink_at(cur_fd.as_raw_fd(), &c_seg)
            {
                return Err(format!(
                    "Acesso bloqueado: link simbólico intermediário não é permitido ('{}').",
                    abs_path.display()
                ));
            }
            if err.kind() == std::io::ErrorKind::NotFound {
                return Err(if expect_directory {
                    format!(
                        "Diretório de destino inválido ou inexistente ('{}'): {err}",
                        abs_path.display()
                    )
                } else {
                    format!("Arquivo não encontrado: '{}'", abs_path.display())
                });
            }
            return Err(format!(
                "Falha na travessia segura de diretório em '{}': {err}",
                abs_path.display()
            ));
        }
        // SAFETY: `next_raw >= 0` validado acima.
        cur_fd = unsafe { OwnedFd::from_raw_fd(next_raw) };
    }

    let leaf = normal_segments[normal_segments.len() - 1];
    let c_leaf = CString::new(leaf.as_bytes())
        .map_err(|_| "Caminho contém byte nulo interno no nome do arquivo.".to_string())?;
    let leaf_flags = if expect_directory {
        libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC
    } else {
        libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC | libc::O_NONBLOCK
    };

    // SAFETY: `cur_fd` aberto e `c_leaf` NUL-terminada.
    let leaf_raw = unsafe { libc::openat(cur_fd.as_raw_fd(), c_leaf.as_ptr(), leaf_flags) };
    if leaf_raw < 0 {
        let err = std::io::Error::last_os_error();
        if is_unix_symlink_open_errno(err.raw_os_error())
            || is_entry_symlink_at(cur_fd.as_raw_fd(), &c_leaf)
        {
            return Err(format!(
                "Acesso bloqueado: links simbólicos não são permitidos ('{}').",
                abs_path.display()
            ));
        }
        if err.kind() == std::io::ErrorKind::NotFound {
            return Err(if expect_directory {
                format!(
                    "Diretório de destino inválido ou inexistente ('{}'): {err}",
                    abs_path.display()
                )
            } else {
                format!("Arquivo não encontrado: '{}'", abs_path.display())
            });
        }
        return Err(format!(
            "Falha ao abrir '{}' com proteção O_NOFOLLOW: {err}",
            abs_path.display()
        ));
    }

    // SAFETY: `leaf_raw >= 0` validado acima.
    let leaf_fd = unsafe { OwnedFd::from_raw_fd(leaf_raw) };
    finalize_unix_opened_fd(leaf_fd, abs_path, expect_directory)
}

#[cfg(unix)]
fn finalize_unix_opened_fd(
    fd: std::os::fd::OwnedFd,
    abs_path: &Path,
    expect_directory: bool,
) -> Result<std::os::fd::OwnedFd, String> {
    use std::os::fd::AsRawFd;

    let mut st = std::mem::MaybeUninit::<libc::stat>::zeroed();
    // SAFETY: `fd` válido e `st` alinhado.
    let rc = unsafe { libc::fstat(fd.as_raw_fd(), st.as_mut_ptr()) };
    if rc != 0 {
        return Err(format!(
            "Falha ao inspecionar metadados do descritor aberto '{}': {}",
            abs_path.display(),
            std::io::Error::last_os_error()
        ));
    }
    // SAFETY: `fstat` retornou 0 inicializando `st`.
    let st = unsafe { st.assume_init() };
    let mode_type = st.st_mode & libc::S_IFMT;

    if expect_directory {
        if mode_type != libc::S_IFDIR {
            return Err(format!(
                "O caminho informado não é um diretório válido: '{}'",
                abs_path.display()
            ));
        }
    } else {
        if mode_type != libc::S_IFREG {
            return Err(format!(
                "O caminho informado não é um arquivo regular: '{}'",
                abs_path.display()
            ));
        }
        // Limpa `O_NONBLOCK` após confirmar `S_IFREG` (evitou bloqueio indefinido caso fosse FIFO).
        // SAFETY: `fcntl(F_GETFL/F_SETFL)` em descritor regular válido.
        unsafe {
            let cur_flags = libc::fcntl(fd.as_raw_fd(), libc::F_GETFL);
            if cur_flags >= 0 && (cur_flags & libc::O_NONBLOCK) != 0 {
                let _ = libc::fcntl(fd.as_raw_fd(), libc::F_SETFL, cur_flags & !libc::O_NONBLOCK);
            }
        }
    }

    Ok(fd)
}

#[cfg(target_os = "linux")]
fn open_linux_no_symlinks(
    abs_path: &Path,
    expect_directory: bool,
) -> Result<std::os::fd::OwnedFd, String> {
    use std::ffi::CString;
    use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
    use std::os::unix::ffi::OsStrExt;

    #[repr(C)]
    struct OpenHow {
        flags: u64,
        mode: u64,
        resolve: u64,
    }

    const RESOLVE_NO_MAGICLINKS: u64 = 0x02;
    const RESOLVE_NO_SYMLINKS: u64 = 0x04;
    const RESOLVE_BENEATH: u64 = 0x08;

    let rel = abs_path.strip_prefix("/").unwrap_or(abs_path);
    if rel.as_os_str().is_empty() {
        return open_unix_progressive_no_symlinks(abs_path, expect_directory);
    }

    let c_rel = CString::new(rel.as_os_str().as_bytes())
        .map_err(|_| "Caminho contém byte nulo interno.".to_string())?;

    // SAFETY: literal NUL-terminado `"/"\0`.
    let raw_root = unsafe {
        libc::open(
            c"/".as_ptr(),
            libc::O_RDONLY | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    if raw_root < 0 {
        return Err(format!(
            "Falha ao abrir raiz '/' para openat2: {}",
            std::io::Error::last_os_error()
        ));
    }
    // SAFETY: `raw_root >= 0`.
    let root_fd = unsafe { OwnedFd::from_raw_fd(raw_root) };

    let leaf_flags = if expect_directory {
        libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC
    } else {
        libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC | libc::O_NONBLOCK
    };
    let how = OpenHow {
        flags: leaf_flags as u64,
        mode: 0,
        resolve: RESOLVE_NO_SYMLINKS | RESOLVE_NO_MAGICLINKS | RESOLVE_BENEATH,
    };

    // SAFETY: syscall `SYS_openat2` com `root_fd` válido, `c_rel` NUL-terminada e `OpenHow` `#[repr(C)]` de 24 bytes.
    let rc = unsafe {
        libc::syscall(
            libc::SYS_openat2,
            root_fd.as_raw_fd(),
            c_rel.as_ptr(),
            &how as *const OpenHow,
            std::mem::size_of::<OpenHow>(),
        )
    };

    if rc >= 0 {
        // SAFETY: `rc` é descritor recém-aberto válido.
        let owned = unsafe { OwnedFd::from_raw_fd(rc as std::os::fd::RawFd) };
        return finalize_unix_opened_fd(owned, abs_path, expect_directory);
    }

    let err = std::io::Error::last_os_error();
    match err.raw_os_error() {
        Some(code) if code == libc::ENOSYS || code == libc::EPERM => {
            open_unix_progressive_no_symlinks(abs_path, expect_directory)
        }
        Some(code) if code == libc::ELOOP || code == libc::EXDEV => Err(format!(
            "Acesso bloqueado: links simbólicos, magiclinks ou travessia fora da raiz não são permitidos ('{}').",
            abs_path.display()
        )),
        _ if err.kind() == std::io::ErrorKind::NotFound => Err(if expect_directory {
            format!(
                "Diretório de destino inválido ou inexistente ('{}'): {err}",
                abs_path.display()
            )
        } else {
            format!("Arquivo não encontrado: '{}'", abs_path.display())
        }),
        _ => Err(format!(
            "Falha ao abrir '{}' com proteção openat2: {err}",
            abs_path.display()
        )),
    }
}

#[cfg(target_os = "linux")]
fn query_unix_fd_kernel_path(fd: std::os::fd::RawFd) -> Result<PathBuf, String> {
    let proc_link = format!("/proc/self/fd/{fd}");
    fs::read_link(&proc_link)
        .map_err(|e| format!("Falha ao validar caminho real do descritor ({proc_link}): {e}"))
}

#[cfg(target_os = "macos")]
fn query_unix_fd_kernel_path(fd: std::os::fd::RawFd) -> Result<PathBuf, String> {
    use std::ffi::CStr;
    use std::os::unix::ffi::OsStrExt;

    let mut buf = vec![0u8; (libc::PATH_MAX as usize).max(1024)];
    // SAFETY: `fd` válido e `buf` com tamanho `PATH_MAX` para `F_GETPATH`.
    let rc = unsafe { libc::fcntl(fd, libc::F_GETPATH, buf.as_mut_ptr().cast::<libc::c_char>()) };
    if rc < 0 {
        return Err(format!(
            "Falha ao consultar F_GETPATH no descritor aberto: {}",
            std::io::Error::last_os_error()
        ));
    }
    let c_str = CStr::from_bytes_until_nul(&buf)
        .map_err(|_| "F_GETPATH retornou caminho sem terminador nulo.".to_string())?;
    Ok(PathBuf::from(std::ffi::OsStr::from_bytes(c_str.to_bytes())))
}

#[cfg(all(unix, not(any(target_os = "linux", target_os = "macos"))))]
fn query_unix_fd_kernel_path(_fd: std::os::fd::RawFd) -> Result<PathBuf, String> {
    Err(
        "Plataforma Unix sem suporte a validação de caminho por descritor (fail-closed)."
            .to_string(),
    )
}

/// Abre o arquivo de origem do upload uma única vez, protegendo toda a cadeia ancestral contra symlinks/reparse points,
/// revalidando o caminho resolvido pelo kernel contra a denylist (*case-exact* e *case-folded*) e recusando
/// *hardlinks* para arquivos internos sensíveis via `PhysicalFileId`.
pub(crate) fn open_validated_upload_file(path: &Path) -> Result<File, String> {
    let abs_path = prepare_clean_absolute_path(path)?;
    let protected_roots = collect_protected_roots();

    if is_path_in_protected_roots(&abs_path, &protected_roots) {
        return Err(format!(
            "Acesso bloqueado ao diretório interno protegido do DevOS/IPFS ('{}').",
            path.display()
        ));
    }

    #[cfg(unix)]
    let (std_file, kernel_path, phys_id) = {
        use std::os::fd::AsRawFd;

        #[cfg(target_os = "linux")]
        let owned_fd = open_linux_no_symlinks(&abs_path, false)?;
        #[cfg(not(target_os = "linux"))]
        let owned_fd = open_unix_progressive_no_symlinks(&abs_path, false)?;

        let kernel_path = query_unix_fd_kernel_path(owned_fd.as_raw_fd())?;
        let std_file = File::from(owned_fd);
        let phys_id = physical_file_id_from_file(&std_file).map_err(|e| {
            format!(
                "Falha ao extrair identidade física (dev, ino) de '{}': {e}",
                path.display()
            )
        })?;
        (std_file, kernel_path, phys_id)
    };

    #[cfg(target_os = "windows")]
    let (std_file, kernel_path, phys_id) = win_fs_guard::open_validated_regular_file(&abs_path)?;

    if is_path_in_protected_roots(&kernel_path, &protected_roots) {
        return Err(format!(
            "Acesso bloqueado ao diretório interno protegido do DevOS/IPFS ('{}').",
            path.display()
        ));
    }

    let protected_ids = collect_protected_physical_file_ids(&protected_roots);
    if protected_ids.contains(&phys_id) {
        return Err(format!(
            "Upload bloqueado: o arquivo aponta fisicamente (hardlink) para um arquivo interno sensível protegido ('{}').",
            path.display()
        ));
    }

    Ok(std_file)
}

/// Valida fronteira de segurança endurecida (Etapa 0) para caminhos de upload e download.
///
/// Regras:
/// - Rejeita caminhos vazios, `Component::ParentDir` (`..`) e pseudo-filesystems.
/// - Bloqueia (*case-exact* OU *case-folded*, *fail-closed*) `data_dir`, `data_local_dir`, `config_dir`
///   (`devos`, `br.aspp.devos.node`, `br.aspp.devos.cockpit`), `app_data_dir()`, `~/.ipfs` e `$IPFS_PATH`.
/// - Valida toda a cadeia ancestral sem seguir symlinks/reparse points (`openat2` / `openat` progressivo + `/proc/self/fd` ou `F_GETPATH` / `GetFinalPathNameByHandleW`).
/// - Bloqueia *hardlinks* externos para arquivos internos sensíveis via `PhysicalFileId` (`(dev, ino)` / `FILE_ID_INFO`).
pub(crate) fn validate_user_file_path(path: &Path, is_upload: bool) -> Result<(), String> {
    if is_upload {
        let _file = open_validated_upload_file(path)?;
        return Ok(());
    }

    let abs_target = prepare_clean_absolute_path(path)?;
    let protected_roots = collect_protected_roots();

    if is_path_in_protected_roots(&abs_target, &protected_roots) {
        return Err(format!(
            "Gravação bloqueada no diretório interno protegido do DevOS/IPFS ('{}').",
            path.display()
        ));
    }
    if let Ok(canon_approx) = canonicalize_deepest_existing_ancestor(&abs_target)
        && is_path_in_protected_roots(&canon_approx, &protected_roots)
    {
        return Err(format!(
            "Gravação bloqueada no diretório interno protegido do DevOS/IPFS ('{}').",
            path.display()
        ));
    }

    let parent = abs_target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| "Caminho de destino inválido.".to_string())?;
    let file_name = abs_target
        .file_name()
        .ok_or_else(|| "Caminho de destino inválido (nome de arquivo ausente).".to_string())?;

    let protected_ids = collect_protected_physical_file_ids(&protected_roots);

    #[cfg(unix)]
    {
        use std::ffi::CString;
        use std::os::fd::AsRawFd;
        use std::os::unix::ffi::OsStrExt;

        #[cfg(target_os = "linux")]
        let parent_fd = open_linux_no_symlinks(parent, true)?;
        #[cfg(not(target_os = "linux"))]
        let parent_fd = open_unix_progressive_no_symlinks(parent, true)?;

        let kernel_parent = query_unix_fd_kernel_path(parent_fd.as_raw_fd())?;
        let kernel_target = kernel_parent.join(file_name);
        if is_path_in_protected_roots(&kernel_target, &protected_roots) {
            return Err(format!(
                "Gravação bloqueada no diretório interno protegido do DevOS/IPFS ('{}').",
                path.display()
            ));
        }

        let c_leaf = CString::new(file_name.as_bytes())
            .map_err(|_| "Nome do arquivo de destino contém byte nulo interno.".to_string())?;
        let mut st = std::mem::MaybeUninit::<libc::stat>::zeroed();
        // SAFETY: `parent_fd` aberto, `c_leaf` NUL-terminada e `st` alinhado.
        let rc = unsafe {
            libc::fstatat(
                parent_fd.as_raw_fd(),
                c_leaf.as_ptr(),
                st.as_mut_ptr(),
                libc::AT_SYMLINK_NOFOLLOW,
            )
        };
        if rc == 0 {
            // SAFETY: `fstatat` retornou 0 inicializando `st`.
            let st = unsafe { st.assume_init() };
            let ftype = st.st_mode & libc::S_IFMT;
            if ftype == libc::S_IFLNK {
                return Err(format!(
                    "Download bloqueado: o destino é um link simbólico ('{}').",
                    path.display()
                ));
            }
            if ftype == libc::S_IFDIR {
                return Err(format!(
                    "O caminho de destino é um diretório e não um arquivo: '{}'",
                    path.display()
                ));
            }
            #[allow(clippy::unnecessary_cast)]
            let existing_id = PhysicalFileId::Unix {
                dev: st.st_dev as u64,
                ino: st.st_ino as u64,
            };
            if protected_ids.contains(&existing_id) {
                return Err(format!(
                    "Download bloqueado: o destino aponta fisicamente (hardlink) para um arquivo interno protegido ('{}').",
                    path.display()
                ));
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        let kernel_parent = win_fs_guard::verify_ancestor_chain_no_reparse(parent)?;
        let kernel_target = kernel_parent.join(file_name);
        if is_path_in_protected_roots(&kernel_target, &protected_roots) {
            return Err(format!(
                "Gravação bloqueada no diretório interno protegido do DevOS/IPFS ('{}').",
                path.display()
            ));
        }
        if let Some(existing_id) = win_fs_guard::inspect_existing_leaf_no_reparse(&abs_target)?
            && protected_ids.contains(&existing_id)
        {
            return Err(format!(
                "Download bloqueado: o destino aponta fisicamente (hardlink) para um arquivo interno protegido ('{}').",
                path.display()
            ));
        }
    }

    Ok(())
}

/// Valida um **diretório raiz** selecionado pelo usuário para o scanner (`watched_roots`):
/// - Rejeita diretórios internos protegidos (`devos`, `br.aspp.devos.node`, `br.aspp.devos.cockpit`,
///   `app_data_dir()`, `~/.ipfs` e `$IPFS_PATH`) em comparação *case-exact* e *case-folded*.
/// - Percorre toda a cadeia ancestral **incluindo o próprio diretório folha** sem seguir symlinks/reparse points.
/// - Retorna o caminho canônico resolvido pelo kernel.
pub(crate) fn validate_user_root_directory(path: &Path) -> Result<PathBuf, String> {
    let abs_dir = prepare_clean_absolute_path(path)?;
    let protected_roots = collect_protected_roots();

    if is_path_in_protected_roots(&abs_dir, &protected_roots) {
        return Err(
            "STORAGE_ERR_SECURITY: Diretório raiz protegido do DevOS/IPFS bloqueado para varredura."
                .to_string(),
        );
    }

    let meta = std::fs::symlink_metadata(&abs_dir).map_err(|e| {
        format!(
            "STORAGE_ERR_IO: Diretório raiz inacessível ('{}'): {e}",
            path.display()
        )
    })?;
    if meta.file_type().is_symlink() || !meta.file_type().is_dir() {
        return Err(
            "STORAGE_ERR_SECURITY: Diretório raiz não pode ser link simbólico ou arquivo."
                .to_string(),
        );
    }

    #[cfg(unix)]
    let kernel_dir = {
        use std::os::fd::AsRawFd;

        #[cfg(target_os = "linux")]
        let dir_fd = open_linux_no_symlinks(&abs_dir, true)?;
        #[cfg(not(target_os = "linux"))]
        let dir_fd = open_unix_progressive_no_symlinks(&abs_dir, true)?;

        query_unix_fd_kernel_path(dir_fd.as_raw_fd())?
    };

    #[cfg(target_os = "windows")]
    let kernel_dir = win_fs_guard::verify_ancestor_chain_no_reparse(&abs_dir)?;

    if is_path_in_protected_roots(&kernel_dir, &protected_roots) {
        return Err(
            "STORAGE_ERR_SECURITY: Diretório raiz resolvido pertence a área protegida do DevOS/IPFS."
                .to_string(),
        );
    }

    Ok(kernel_dir)
}

/// Codifica unidades UTF-16 com terminador nulo rejeitando `0u16` interno para FFI Windows (`MoveFileExW`).
#[cfg(any(target_os = "windows", test))]
pub(crate) fn encode_wide_nul_checked(
    units: impl IntoIterator<Item = u16>,
) -> std::io::Result<Vec<u16>> {
    let mut out = Vec::<u16>::new();
    for unit in units {
        if unit == 0 {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "Caminho contém unidade UTF-16 nula interna",
            ));
        }
        out.push(unit);
    }
    out.push(0);
    Ok(out)
}

/// Renomeia atomicamente `src` para `dst` sem sobrescrita no Windows (`MoveFileExW` sem `MOVEFILE_REPLACE_EXISTING`).
#[cfg(target_os = "windows")]
pub(crate) fn atomic_rename_noreplace(src: &Path, dst: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn MoveFileExW(
            lpExistingFileName: *const u16,
            lpNewFileName: *const u16,
            dwFlags: u32,
        ) -> i32;
    }

    let w_src = encode_wide_nul_checked(src.as_os_str().encode_wide())?;
    let w_dst = encode_wide_nul_checked(dst.as_os_str().encode_wide())?;

    // SAFETY: `w_src` e `w_dst` são buffers UTF-16 validados sem NUL interno, terminados por `0`,
    // e permanecem vivos durante toda a chamada síncrona `MoveFileExW`. `dwFlags = 0` omite
    // `MOVEFILE_REPLACE_EXISTING` e `MOVEFILE_COPY_ALLOWED`, garantindo atomicidade e fail-closed.
    let ok = unsafe { MoveFileExW(w_src.as_ptr(), w_dst.as_ptr(), 0) };
    if ok != 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
pub(crate) fn atomic_rename_noreplace(_src: &Path, _dst: &Path) -> std::io::Result<()> {
    Err(std::io::Error::new(
        std::io::ErrorKind::Unsupported,
        "Plataforma sem suporte a rename atômico sem sobrescrita (fail-closed)",
    ))
}

/// Publica `tmp_path` em `target_path` garantindo atomicamente ausência de sobrescrita (`overwrite = false`).
///
/// Prioriza `atomic_rename_noreplace` (1 syscall atômica sem janela de link duplicado) e recorre a
/// `fs::hard_link` + remoção do temporário apenas caso o filesystem não suporte a syscall primária.
fn publish_temp_without_overwrite(tmp_path: &Path, target_path: &Path) -> Result<(), String> {
    match atomic_rename_noreplace(tmp_path, target_path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
            remove_temp_file_logged(tmp_path);
            Err(format!(
                "O arquivo de destino já existe ou foi criado concorrentemente ('{}'). Sobrescrita rejeitada (overwrite = false).",
                target_path.display()
            ))
        }
        Err(rename_err) => match fs::hard_link(tmp_path, target_path) {
            Ok(()) => {
                remove_temp_file_logged(tmp_path);
                Ok(())
            }
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
                remove_temp_file_logged(tmp_path);
                Err(format!(
                    "O arquivo de destino já existe ou foi criado concorrentemente ('{}'). Sobrescrita rejeitada (overwrite = false).",
                    target_path.display()
                ))
            }
            Err(link_err) => {
                remove_temp_file_logged(tmp_path);
                Err(format!(
                    "Falha ao publicar arquivo final sem sobrescrita de forma atômica ('{}', fail-closed): rename={rename_err}; hard_link={link_err}",
                    target_path.display()
                ))
            }
        },
    }
}

/// Executa o upload de um arquivo para o nó IPFS em streaming com eliminação da janela TOCTOU.
///
/// Nota arquitetural sobre GC concorrente: quando `expected_sha256` é informado, o arquivo é enviado
/// com `pin=false` e fixado via `pin_add` somente após confirmar o digest SHA-256 dos bytes transmitidos
/// (evitando `pin_rm` destrutivo sobre pins pré-existentes). Em um daemon Kubo externo iniciado com
/// `--enable-gc`, uma coleta de lixo exatamente entre `/add?pin=false` e `/pin/add` fará `pin_add`
/// retornar erro explícito (fail-closed, sem corrupção silenciosa).
pub async fn upload_file(
    client: &KuboClient,
    options: IpfsUploadOptions,
) -> Result<IpfsUploadResult, String> {
    if options.file_path.trim().is_empty() {
        return Err("Caminho do arquivo para upload não pode ser vazio.".to_string());
    }

    // 0. Validar expected_sha256 antes de qualquer abertura de arquivo ou tráfego de rede
    let normalized_expected_opt = match options.expected_sha256 {
        Some(ref raw_sha) => Some(validate_and_normalize_sha256(raw_sha)?),
        None => None,
    };

    let path = PathBuf::from(&options.file_path);
    let file_name = match path.file_name() {
        Some(os_name) => {
            let lossy = os_name.to_string_lossy();
            if lossy.is_empty() || lossy.chars().any(|c| c.is_control()) {
                return Err(
                    "Nome do arquivo para upload é inválido ou contém caracteres de controle."
                        .to_string(),
                );
            }
            lossy.into_owned()
        }
        None => "unnamed_file".to_string(),
    };

    // 1. Abrir e validar descritor único com travessia segura da cadeia ancestral + PhysicalFileId,
    //    convertendo diretamente via `TokioFile::from_std` (zero reabertura por caminho / zero TOCTOU).
    let path_for_open = path.clone();
    let validated_std_file =
        tokio::task::spawn_blocking(move || open_validated_upload_file(&path_for_open))
            .await
            .map_err(|e| format!("Falha na validação e abertura segura do upload: {e}"))??;

    let tokio_file = TokioFile::from_std(validated_std_file);

    let hasher_arc = Arc::new(Mutex::new(Sha256::new()));
    let total_bytes_arc = Arc::new(AtomicU64::new(0));

    let hashing_reader = HashingAsyncReader {
        inner: tokio_file,
        hasher: hasher_arc.clone(),
        total_bytes: total_bytes_arc.clone(),
    };

    let stream =
        tokio_util::io::ReaderStream::with_capacity(hashing_reader, UPLOAD_STREAM_CHUNK_BYTES);
    let body = reqwest::Body::wrap_stream(stream);

    // 2. Transmitir para o Kubo via /api/v0/add.
    // Se expected_sha256 foi informado, envia com pin=false e só fixa após comprovar o SHA-256.
    let pin_during_add = options.pin && normalized_expected_opt.is_none();
    let add_response = client
        .add_file_multipart(&file_name, body, pin_during_add)
        .await?;

    let cid = add_response
        .hash
        .ok_or_else(|| "Kubo RPC não retornou o CID do arquivo adicionado.".to_string())?;

    // 3. Obter o SHA-256 exato dos bytes transmitidos
    let digest = hasher_arc
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .clone()
        .finalize();
    let sha256_checksum = format!("0x{}", hex::encode(digest));
    let file_size = total_bytes_arc.load(Ordering::Relaxed);

    // 4. Se um hash esperado foi especificado, validar contra os bytes transmitidos antes de fixar
    if let Some(ref normalized_expected) = normalized_expected_opt {
        if &sha256_checksum != normalized_expected {
            return Err(format!(
                "Integridade pós-transmissão violada: SHA-256 dos bytes transmitidos ('{sha256_checksum}') difere do esperado ('{normalized_expected}')."
            ));
        }
        if options.pin {
            let _ = client.pin_add(&cid, true).await?;
        }
    }

    // 5. Se pin=true, registrar no catálogo managed-pins.json associado ao contexto do repositório
    if options.pin {
        let repo_context = DaemonManager::get_repo_context_with_client(client).await;
        let record = ManagedPinRecord {
            cid: cid.clone(),
            name: file_name.clone(),
            original_sha256: sha256_checksum.clone(),
            size_bytes: file_size,
            pinned_at_utc: Utc::now().to_rfc3339(),
            pin_type: "recursive".to_string(),
            origin: "devos_upload".to_string(),
            repo_context,
        };
        register_managed_pin_async(record).await.map_err(|e| {
            format!(
                "O pin existe no Kubo (CID '{cid}'), mas não foi catalogado em managed-pins.json: {e}"
            )
        })?;
    }

    Ok(IpfsUploadResult {
        cid,
        name: file_name,
        size_bytes: file_size,
        sha256_checksum,
        pinned: options.pin,
    })
}

/// Publica um blob interno gerenciado (`PLAIN_MANAGED` — Caminho B da Fase 1B) já aberto e validado
/// pelo `Storage Core`, mantendo a denylist externa 100% intacta para todos os demais fluxos.
pub(crate) async fn upload_open_managed_plain_file(
    client: &KuboClient,
    opened_file: File,
    display_name: String,
    expected_sha256_hex: &str,
    pin: bool,
) -> Result<IpfsUploadResult, String> {
    let normalized_expected = validate_and_normalize_sha256(expected_sha256_hex)?;
    let safe_name = if display_name.trim().is_empty() || display_name.chars().any(char::is_control)
    {
        "arquivo".to_string()
    } else {
        display_name.clone()
    };

    let tokio_file = TokioFile::from_std(opened_file);
    let hasher_arc = Arc::new(Mutex::new(Sha256::new()));
    let total_bytes_arc = Arc::new(AtomicU64::new(0));

    let hashing_reader = HashingAsyncReader {
        inner: tokio_file,
        hasher: hasher_arc.clone(),
        total_bytes: total_bytes_arc.clone(),
    };

    let stream =
        tokio_util::io::ReaderStream::with_capacity(hashing_reader, UPLOAD_STREAM_CHUNK_BYTES);
    let body = reqwest::Body::wrap_stream(stream);

    // Envia com pin=false e somente fixa após comprovar que o SHA-256 transmitido coincide com o catálogo
    let add_response = client.add_file_multipart(&safe_name, body, false).await?;
    let cid = add_response
        .hash
        .ok_or_else(|| "Kubo RPC não retornou o CID do arquivo publicado.".to_string())?;

    let digest = hasher_arc
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .clone()
        .finalize();
    let sha256_checksum = format!("0x{}", hex::encode(digest));
    let file_size = total_bytes_arc.load(Ordering::Relaxed);

    if sha256_checksum != normalized_expected {
        return Err(
            "Integridade violada durante publicação pública: SHA-256 do blob diverge do catálogo."
                .to_string(),
        );
    }

    if pin {
        let _ = client.pin_add(&cid, true).await?;
    }

    Ok(IpfsUploadResult {
        cid,
        name: safe_name,
        size_bytes: file_size,
        sha256_checksum,
        pinned: pin,
    })
}

/// Publica um stream decifrado em RAM (Caminho B `ENCRYPTED` — Fase 2) diretamente ao Kubo
/// via `/api/v0/add?pin=false`, **zero arquivo temporário em claro no disco**, e só executa
/// `pin_add` após comprovar `SHA-256 == expected_sha256_hex`.
pub(crate) async fn upload_decrypted_async_reader_to_kubo<R>(
    client: &KuboClient,
    reader: R,
    display_name: String,
    expected_sha256_hex: &str,
    pin: bool,
) -> Result<IpfsUploadResult, String>
where
    R: AsyncRead + Unpin + Send + 'static,
{
    let normalized_expected = validate_and_normalize_sha256(expected_sha256_hex)?;
    let safe_name = if display_name.trim().is_empty() || display_name.chars().any(char::is_control)
    {
        "arquivo".to_string()
    } else {
        display_name
    };

    let hasher_arc = Arc::new(Mutex::new(Sha256::new()));
    let total_bytes_arc = Arc::new(AtomicU64::new(0));

    let hashing_reader = HashingAsyncReader {
        inner: reader,
        hasher: hasher_arc.clone(),
        total_bytes: total_bytes_arc.clone(),
    };

    let stream =
        tokio_util::io::ReaderStream::with_capacity(hashing_reader, UPLOAD_STREAM_CHUNK_BYTES);
    let body = reqwest::Body::wrap_stream(stream);

    // Envia com pin=false e somente fixa após comprovar que o SHA-256 transmitido coincide com o catálogo
    let add_response = client.add_file_multipart(&safe_name, body, false).await?;
    let cid = add_response
        .hash
        .ok_or_else(|| "Kubo RPC não retornou o CID do arquivo publicado.".to_string())?;

    let digest = hasher_arc
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .clone()
        .finalize();
    let sha256_checksum = format!("0x{}", hex::encode(digest));
    let file_size = total_bytes_arc.load(Ordering::Relaxed);

    if sha256_checksum != normalized_expected {
        return Err(
            "Integridade violada durante publicação pública decifrada: SHA-256 diverge do catálogo."
                .to_string(),
        );
    }

    if pin {
        let _ = client.pin_add(&cid, true).await?;
    }

    Ok(IpfsUploadResult {
        cid,
        name: safe_name,
        size_bytes: file_size,
        sha256_checksum,
        pinned: pin,
    })
}

/// Executa o download de um arquivo do nó IPFS por CID com streaming seguro, temporário curto exclusivo e prevenção atômica de sobrescrita.
pub async fn download_file(
    client: &KuboClient,
    options: IpfsDownloadOptions,
) -> Result<IpfsDownloadResult, String> {
    let valid_cid = validate_cid(&options.cid)?.to_string();

    // 0. Validar expected_sha256 explícito e sintaxe do caminho antes de tocar no disco ou na rede
    let explicit_expected_sha = match options.expected_sha256 {
        Some(ref raw_sha) => Some(validate_and_normalize_sha256(raw_sha)?),
        None => None,
    };

    if options.target_path.trim().is_empty() {
        return Err("Caminho de destino do download não pode ser vazio.".to_string());
    }
    if options.target_path.ends_with('/') || options.target_path.ends_with('\\') {
        return Err(format!(
            "O caminho de destino indica um diretório (termina com separador) e não um arquivo: '{}'",
            options.target_path
        ));
    }

    let target_path = PathBuf::from(&options.target_path);
    if target_path.file_name().is_none() {
        return Err(format!(
            "Caminho de destino inválido (nome de arquivo ausente): '{}'",
            target_path.display()
        ));
    }
    let overwrite = options.overwrite;

    // 1. Pré-validação de filesystem (fronteira v1, diretório pai, colisão com arquivo/symlink) antes da rede
    let target_for_check = target_path.clone();
    let parent_dir = tokio::task::spawn_blocking(move || -> Result<PathBuf, String> {
        validate_user_file_path(&target_for_check, false)?;

        if target_for_check.is_dir() {
            return Err(format!(
                "O caminho de destino é um diretório e não um arquivo: '{}'",
                target_for_check.display()
            ));
        }

        let parent = target_for_check
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .ok_or_else(|| "Caminho de destino inválido.".to_string())?
            .to_path_buf();

        if !parent.is_dir() {
            return Err(format!(
                "Diretório de destino não existe: '{}'",
                parent.display()
            ));
        }

        if !overwrite
            && (fs::symlink_metadata(&target_for_check).is_ok() || target_for_check.exists())
        {
            return Err(format!(
                "O arquivo de destino já existe e a opção de sobrescrita (overwrite) não foi habilitada: '{}'",
                target_for_check.display()
            ));
        }

        Ok(parent)
    })
    .await
    .map_err(|e| format!("Falha na tarefa de validação do destino do download: {e}"))??;

    // 2. Resolver referência SHA-256 (explícita ou catálogo do contexto ativo) ANTES de criar `.tmp` ou abrir `/cat`
    let normalized_reference = match explicit_expected_sha {
        Some(norm) => Some(norm),
        None => {
            let current_context = DaemonManager::get_repo_context_with_client(client).await;
            match find_managed_pin_in_context_async(&valid_cid, &current_context).await? {
                Some(rec) => Some(
                    validate_and_normalize_sha256(&rec.original_sha256).map_err(|e| {
                        format!(
                            "Registro de catálogo do CID '{valid_cid}' possui original_sha256 corrompido: {e}"
                        )
                    })?,
                ),
                None => None,
            }
        }
    };

    // 3. Abertura exclusiva do temporário curto protegida imediatamente por TempFileCleanupGuard (cancel-safe)
    let target_for_open = target_path.clone();
    let (mut temp_guard, mut tmp_file) =
        tokio::task::spawn_blocking(move || -> Result<(TempFileCleanupGuard, File), String> {
            if !overwrite
                && (fs::symlink_metadata(&target_for_open).is_ok() || target_for_open.exists())
            {
                return Err(format!(
                    "O arquivo de destino já existe e a opção de sobrescrita (overwrite) não foi habilitada: '{}'",
                    target_for_open.display()
                ));
            }

            // Temporário curto e de tamanho fixo no diretório de destino (imune a ENAMETOOLONG)
            let tmp = parent_dir.join(format!(".devos-dl-{}.tmp", uuid::Uuid::new_v4()));
            let file = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&tmp)
                .map_err(|e| format!("Falha ao criar arquivo temporário exclusivo: {e}"))?;

            Ok((TempFileCleanupGuard::new(tmp), file))
        })
        .await
        .map_err(|e| format!("Falha na tarefa de preparação do download: {e}"))??;

    // 4. Executar download em streaming alimentando writer dedicado em spawn_blocking via canal limitado
    let (tx, mut rx) = tokio::sync::mpsc::channel::<Vec<u8>>(DOWNLOAD_WRITE_CHANNEL_CAPACITY);
    let writer_handle = tokio::task::spawn_blocking(move || -> Result<File, String> {
        use std::io::Write;
        while let Some(chunk) = rx.blocking_recv() {
            tmp_file
                .write_all(&chunk)
                .map_err(|e| format!("Falha ao gravar bloco no arquivo temporário: {e}"))?;
        }
        Ok(tmp_file)
    });

    let mut hasher = Sha256::new();
    let stream_res = client
        .cat_to_channel(&valid_cid, false, tx, &mut hasher)
        .await;

    let writer_res = match writer_handle.await {
        Ok(res) => res,
        Err(e) => Err(format!(
            "Falha na thread de escrita em disco do download: {e}"
        )),
    };

    let (bytes_written, mut tmp_file) = match (stream_res, writer_res) {
        (Ok(bytes), Ok(file)) => (bytes, file),
        (_, Err(write_err)) => {
            cleanup_temp_file_async(&mut temp_guard).await;
            return Err(write_err);
        }
        (Err(stream_err), Ok(file)) => {
            drop(file);
            cleanup_temp_file_async(&mut temp_guard).await;
            return Err(stream_err);
        }
    };

    let digest = hasher.finalize();
    let recovered_sha256 = format!("0x{}", hex::encode(digest));

    // 5. Validação de integridade contra a referência resolvida antes de sync_all e publicação
    let mut integrity_matched = false;
    if let Some(ref normalized_ref) = normalized_reference {
        if &recovered_sha256 != normalized_ref {
            drop(tmp_file);
            cleanup_temp_file_async(&mut temp_guard).await;
            return Err(format!(
                "Falha de integridade: SHA-256 recuperado ('{recovered_sha256}') difere da referência esperada ('{normalized_ref}')."
            ));
        }
        integrity_matched = true;
    }

    // 6. Flush + sync_all + fechamento do handle + publicação atômica em um único spawn_blocking
    let target_for_pub = target_path.clone();
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        use std::io::Write;
        if let Err(e) = tmp_file.flush().and_then(|()| tmp_file.sync_all()) {
            drop(tmp_file);
            if let Some(p) = temp_guard.take() {
                remove_temp_file_logged(&p);
            }
            return Err(format!("Falha ao sincronizar arquivo temporário: {e}"));
        }
        drop(tmp_file);

        let tmp_path = temp_guard
            .path()
            .ok_or_else(|| "Estado interno inválido: caminho temporário ausente.".to_string())?
            .to_path_buf();

        if overwrite {
            // Revalida cadeia ancestral, denylist, ausência de symlink e PhysicalFileId imediatamente antes do rename.
            if let Err(guard_err) = validate_user_file_path(&target_for_pub, false) {
                if let Some(p) = temp_guard.take() {
                    remove_temp_file_logged(&p);
                }
                return Err(guard_err);
            }
            if let Err(e) = fs::rename(&tmp_path, &target_for_pub) {
                if let Some(p) = temp_guard.take() {
                    remove_temp_file_logged(&p);
                }
                return Err(format!(
                    "Falha ao publicar arquivo final com sobrescrita: {e}"
                ));
            }
            temp_guard.disarm();
        } else {
            let pub_res = publish_temp_without_overwrite(&tmp_path, &target_for_pub);
            temp_guard.disarm();
            pub_res?;
        }

        sync_parent_dir_best_effort(&target_for_pub);
        Ok(())
    })
    .await
    .map_err(|e| format!("Falha na tarefa de publicação atômica do download: {e}"))??;

    Ok(IpfsDownloadResult {
        cid: valid_cid,
        target_path: target_path.to_string_lossy().to_string(),
        bytes_written,
        recovered_sha256,
        integrity_matched,
    })
}

async fn cleanup_temp_file_async(temp_guard: &mut TempFileCleanupGuard) {
    if let Some(tmp_path) = temp_guard.take() {
        let _ = tokio::task::spawn_blocking(move || {
            remove_temp_file_logged(&tmp_path);
        })
        .await;
    }
}
