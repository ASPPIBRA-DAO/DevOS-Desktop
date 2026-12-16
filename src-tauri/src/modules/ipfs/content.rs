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
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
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

/// Resolve um caminho possivelmente ainda inexistente canonicalizando o ancestral existente mais profundo
/// e anexando os componentes restantes (compatível com prefixo `\\?\` no Windows e diretórios futuros).
fn canonicalize_deepest_existing_ancestor(path: &Path) -> std::io::Result<PathBuf> {
    let mut existing = path;
    let mut suffix = Vec::<std::ffi::OsString>::new();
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

/// Valida fronteira de segurança v1 para caminhos de arquivo informados via IPC (`upload_file` / `download_file`).
///
/// Regras:
/// - Rejeita `Component::ParentDir` (`..`).
/// - Bloqueia acesso a `$APP_DATA_DIR/devos` (cofre, catálogo `managed-pins.json`, chaves e repositório dedicado).
/// - Em upload (`is_upload == true`): exige arquivo regular e rejeita symlink direto no alvo (`symlink_metadata`).
/// - Em download (`is_upload == false`): rejeita symlink direto no destino (mesmo com `overwrite = true`),
///   sem bloquear symlinks legítimos em diretórios ancestrais do SO (ex.: `/tmp -> /private/tmp` no macOS).
///
/// **Limitação TOCTOU conhecida (fronteira v1):** esta guarda atende ao modelo de ameaça v1 (WebView comprometida
/// tentando acessar caminhos arbitrários, symlinks ou dados internos sem atacante local simultâneo correndo
/// contra o filesystem), mas mantém janela TOCTOU residual entre a validação e o `open()`/`rename`. A eliminação
/// completa dessa janela pertence à Fase 2 (`XF-02 F2`: picker nativo + handles/tokens efêmeros).
pub(crate) fn validate_user_file_path(path: &Path, is_upload: bool) -> Result<(), String> {
    if path.as_os_str().is_empty() {
        return Err("Caminho de arquivo vazio não é permitido.".to_string());
    }
    if path
        .components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err(format!(
            "Caminho inválido: travessia de diretório ('..') não é permitida ('{}').",
            path.display()
        ));
    }

    let devos_dir_canon = dirs::data_dir()
        .map(|d| d.join("devos"))
        .and_then(|d| canonicalize_deepest_existing_ancestor(&d).ok());

    if is_upload {
        let meta = fs::symlink_metadata(path).map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                format!("Arquivo não encontrado: '{}'", path.display())
            } else {
                format!(
                    "Falha ao inspecionar arquivo '{}' para upload: {e}",
                    path.display()
                )
            }
        })?;
        if meta.file_type().is_symlink() {
            return Err(format!(
                "Upload bloqueado: links simbólicos não são permitidos ('{}').",
                path.display()
            ));
        }
        if !meta.file_type().is_file() {
            return Err(format!(
                "O caminho informado não é um arquivo regular: '{}'",
                path.display()
            ));
        }
        let canon_path = path.canonicalize().map_err(|e| {
            format!(
                "Falha ao resolver caminho canônico de '{}': {e}",
                path.display()
            )
        })?;
        if let Some(ref devos_dir) = devos_dir_canon
            && canon_path.starts_with(devos_dir)
        {
            return Err(format!(
                "Acesso bloqueado ao diretório interno protegido do DevOS ('{}').",
                path.display()
            ));
        }
    } else {
        if let Ok(meta) = fs::symlink_metadata(path)
            && meta.file_type().is_symlink()
        {
            return Err(format!(
                "Download bloqueado: o destino é um link simbólico ('{}').",
                path.display()
            ));
        }
        let parent = path
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .ok_or_else(|| "Caminho de destino inválido.".to_string())?;
        let file_name = path
            .file_name()
            .ok_or_else(|| "Caminho de destino inválido (nome de arquivo ausente).".to_string())?;
        let canon_parent = parent.canonicalize().map_err(|e| {
            format!(
                "Diretório de destino inválido ou inexistente ('{}'): {e}",
                parent.display()
            )
        })?;
        let canon_target = canon_parent.join(file_name);
        if let Some(ref devos_dir) = devos_dir_canon
            && canon_target.starts_with(devos_dir)
        {
            return Err(format!(
                "Gravação bloqueada no diretório interno protegido do DevOS ('{}').",
                path.display()
            ));
        }
    }

    Ok(())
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
    let path_for_guard = path.clone();
    tokio::task::spawn_blocking(move || validate_user_file_path(&path_for_guard, true))
        .await
        .map_err(|e| format!("Falha na validação de caminho do upload: {e}"))??;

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

    // 1. Abrir arquivo com Tokio e validar metadata().is_file() diretamente no handle aberto (sem TOCTOU)
    let tokio_file = TokioFile::open(&path).await.map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            format!("Arquivo não encontrado: '{}'", path.display())
        } else {
            format!(
                "Falha ao abrir arquivo '{}' para streaming assíncrono: {e}",
                path.display()
            )
        }
    })?;

    let metadata = tokio_file.metadata().await.map_err(|e| {
        format!(
            "Falha ao consultar metadados do arquivo aberto '{}': {e}",
            path.display()
        )
    })?;
    if !metadata.is_file() {
        return Err(format!(
            "O caminho informado não é um arquivo regular: '{}'",
            path.display()
        ));
    }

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
