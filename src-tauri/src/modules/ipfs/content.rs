//! Gerenciador de conteúdo IPFS: Upload e Download em streaming com verificação de SHA-256 e proteção contra TOCTOU.
//!
//! Políticas de Integridade e Segurança:
//! 1. Fluxo de leitura único no upload: valida `metadata().is_file()` diretamente no descritor aberto e calcula o SHA-256 exatamente sobre os blocos transmitidos ao Kubo (zero TOCTOU).
//! 2. Processamento em chunks: o arquivo nunca é carregado integralmente na memória nem convertido em Base64.
//! 3. Downloads gravados em arquivo temporário curto e fixo `.devos-dl-<uuid>.tmp` com `create_new(true)` e limpeza garantida.
//! 4. Controle explícito de sobrescrita (`overwrite: bool`, padrão `false`) com publicação atômica via `hard_link` e fallback atômico `renameat2(RENAME_NOREPLACE)` / `renamex_np(RENAME_EXCL)` / `MoveFileExW` (fail-closed).
//! 5. Validação sintática estrita de SHA-256 (`0x`/`0X`/64 hex ASCII) antes de qualquer transferência ou escrita temporária.

use chrono::Utc;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::pin::Pin;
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

const CHUNK_SIZE_BYTES: usize = 65_536; // 64 KiB chunks para streaming
const DOWNLOAD_WRITE_CHANNEL_CAPACITY: usize = 8; // Backpressure limitado a 8 blocos (~512 KiB)

/// Leitor assíncrono que intercepta cada bloco transmitido para calcular o SHA-256 e tamanho de forma concorrente.
pub(crate) struct HashingAsyncReader<R> {
    pub(crate) inner: R,
    pub(crate) hasher: Arc<Mutex<Sha256>>,
    pub(crate) total_bytes: Arc<Mutex<u64>>,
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
                    let mut bytes_guard =
                        self.total_bytes.lock().unwrap_or_else(|p| p.into_inner());
                    *bytes_guard += added.len() as u64;
                }
                Poll::Ready(Ok(()))
            }
            other => other,
        }
    }
}

/// Calcula o checksum linear SHA-256 de um arquivo em streaming (utilizado para validações estáticas e testes).
pub fn compute_file_sha256(path: &Path) -> Result<(String, u64), String> {
    let mut file = File::open(path)
        .map_err(|e| format!("Falha ao abrir arquivo '{}': {e}", path.display()))?;

    let mut hasher = Sha256::new();
    let mut buffer = [0u8; CHUNK_SIZE_BYTES];
    let mut total_bytes = 0u64;

    loop {
        let n = file
            .read(&mut buffer)
            .map_err(|e| format!("Falha ao ler bloco do arquivo: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
        total_bytes += n as u64;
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
/// Se o sistema operacional ou o sistema de arquivos não suportar a operação atômica, retorna `Err` (fail-closed).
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

    // SAFETY: `c_src` e `c_dst` permanecem vivos e NUL-terminados durante toda a chamada `renameat2`.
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

    let rc = unsafe { renamex_np(c_src.as_ptr(), c_dst.as_ptr(), RENAME_EXCL) };
    if rc == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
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

    let mut w_src: Vec<u16> = src.as_os_str().encode_wide().collect();
    w_src.push(0);
    let mut w_dst: Vec<u16> = dst.as_os_str().encode_wide().collect();
    w_dst.push(0);

    // flags = 0 (sem MOVEFILE_REPLACE_EXISTING e sem MOVEFILE_COPY_ALLOWED): atômico e fail-closed.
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
fn publish_temp_without_overwrite(tmp_path: &Path, target_path: &Path) -> Result<(), String> {
    match fs::hard_link(tmp_path, target_path) {
        Ok(()) => {
            let _ = fs::remove_file(tmp_path);
            Ok(())
        }
        Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
            let _ = fs::remove_file(tmp_path);
            Err(format!(
                "O arquivo de destino já existe ou foi criado concorrentemente ('{}'). Sobrescrita rejeitada (overwrite = false).",
                target_path.display()
            ))
        }
        Err(_hard_link_err) => match atomic_rename_noreplace(tmp_path, target_path) {
            Ok(()) => Ok(()),
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
                let _ = fs::remove_file(tmp_path);
                Err(format!(
                    "O arquivo de destino já existe ou foi criado concorrentemente ('{}'). Sobrescrita rejeitada (overwrite = false).",
                    target_path.display()
                ))
            }
            Err(err) => {
                let _ = fs::remove_file(tmp_path);
                Err(format!(
                    "Falha ao publicar arquivo final sem sobrescrita de forma atômica ('{}', fail-closed): {err}",
                    target_path.display()
                ))
            }
        },
    }
}

/// Executa o upload de um arquivo para o nó IPFS em streaming com eliminação da janela TOCTOU.
pub async fn upload_file(
    client: &KuboClient,
    options: IpfsUploadOptions,
) -> Result<IpfsUploadResult, String> {
    // 0. Validar expected_sha256 antes de qualquer abertura de arquivo ou tráfego de rede
    let normalized_expected_opt = match options.expected_sha256 {
        Some(ref raw_sha) => Some(validate_and_normalize_sha256(raw_sha)?),
        None => None,
    };

    let path = PathBuf::from(&options.file_path);
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unnamed_file")
        .to_string();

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
    let total_bytes_arc = Arc::new(Mutex::new(0u64));

    let hashing_reader = HashingAsyncReader {
        inner: tokio_file,
        hasher: hasher_arc.clone(),
        total_bytes: total_bytes_arc.clone(),
    };

    let stream = tokio_util::io::ReaderStream::new(hashing_reader);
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
    let file_size = *total_bytes_arc.lock().unwrap_or_else(|p| p.into_inner());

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
        let repo_context = DaemonManager::get_repo_context().await;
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

    // Valida expected_sha256 explícito antes de tocar no disco ou na rede
    let explicit_expected_sha = match options.expected_sha256 {
        Some(ref raw_sha) => Some(validate_and_normalize_sha256(raw_sha)?),
        None => None,
    };

    let target_path = PathBuf::from(&options.target_path);
    let overwrite = options.overwrite;

    // 0. Validações de filesystem e abertura exclusiva do temporário curto em spawn_blocking
    let target_for_prep = target_path.clone();
    let (tmp_path, mut tmp_file) =
        tokio::task::spawn_blocking(move || -> Result<(PathBuf, File), String> {
            if target_for_prep.is_dir() {
                return Err(format!(
                    "O caminho de destino é um diretório e não um arquivo: '{}'",
                    target_for_prep.display()
                ));
            }

            let parent_dir = target_for_prep
                .parent()
                .filter(|p| !p.as_os_str().is_empty())
                .ok_or_else(|| "Caminho de destino inválido.".to_string())?;

            if !parent_dir.exists() {
                return Err(format!(
                    "Diretório de destino não existe: '{}'",
                    parent_dir.display()
                ));
            }

            if !overwrite && target_for_prep.exists() {
                return Err(format!(
                    "O arquivo de destino já existe e a opção de sobrescrita (overwrite) não foi habilitada: '{}'",
                    target_for_prep.display()
                ));
            }

            // Temporário curto e de tamanho fixo no diretório de destino (imune a ENAMETOOLONG)
            let tmp = parent_dir.join(format!(".devos-dl-{}.tmp", uuid::Uuid::new_v4()));
            let file = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&tmp)
                .map_err(|e| format!("Falha ao criar arquivo temporário exclusivo: {e}"))?;

            Ok((tmp, file))
        })
        .await
        .map_err(|e| format!("Falha na tarefa de preparação do download: {e}"))??;

    // 1. Executar download em streaming alimentando writer dedicado em spawn_blocking via canal limitado
    let (tx, mut rx) = tokio::sync::mpsc::channel::<Vec<u8>>(DOWNLOAD_WRITE_CHANNEL_CAPACITY);
    let writer_handle = tokio::task::spawn_blocking(move || -> Result<(), String> {
        use std::io::Write;
        while let Some(chunk) = rx.blocking_recv() {
            tmp_file
                .write_all(&chunk)
                .map_err(|e| format!("Falha ao gravar bloco no arquivo temporário: {e}"))?;
        }
        tmp_file
            .flush()
            .map_err(|e| format!("Falha ao descarregar buffer do arquivo temporário: {e}"))?;
        tmp_file
            .sync_all()
            .map_err(|e| format!("Falha ao sincronizar arquivo temporário: {e}"))?;
        Ok(())
    });

    let mut hasher = Sha256::new();
    let stream_res = client
        .cat_to_channel(&valid_cid, false, tx, &mut hasher)
        .await;

    let writer_res = writer_handle
        .await
        .map_err(|e| format!("Falha na thread de escrita em disco do download: {e}"))?;

    let bytes_written = match (stream_res, writer_res) {
        (Ok(b), Ok(())) => b,
        (Err(stream_err), _) => {
            cleanup_temp_file_async(tmp_path).await;
            return Err(stream_err);
        }
        (Ok(_), Err(write_err)) => {
            cleanup_temp_file_async(tmp_path).await;
            return Err(write_err);
        }
    };

    let digest = hasher.finalize();
    let recovered_sha256 = format!("0x{}", hex::encode(digest));

    // 2. Validação de integridade contra referência (informada ou buscada no catálogo do contexto ativo)
    let normalized_reference = match explicit_expected_sha {
        Some(norm) => Some(norm),
        None => {
            let current_context = DaemonManager::get_repo_context().await;
            match find_managed_pin_in_context_async(&valid_cid, &current_context).await {
                Ok(Some(rec)) => match validate_and_normalize_sha256(&rec.original_sha256) {
                    Ok(norm) => Some(norm),
                    Err(e) => {
                        cleanup_temp_file_async(tmp_path).await;
                        return Err(format!(
                            "Registro de catálogo do CID '{valid_cid}' possui original_sha256 corrompido: {e}"
                        ));
                    }
                },
                Ok(None) => None,
                Err(e) => {
                    cleanup_temp_file_async(tmp_path).await;
                    return Err(e);
                }
            }
        }
    };

    let mut integrity_matched = false;
    if let Some(ref normalized_ref) = normalized_reference {
        if &recovered_sha256 != normalized_ref {
            cleanup_temp_file_async(tmp_path).await;
            return Err(format!(
                "Falha de integridade: SHA-256 recuperado ('{recovered_sha256}') difere da referência esperada ('{normalized_ref}')."
            ));
        }
        integrity_matched = true;
    }

    // 3. Publicação atômica do arquivo em spawn_blocking com salvaguarda estrita contra sobrescrita concorrente
    let target_for_pub = target_path.clone();
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        if overwrite {
            if let Err(e) = fs::rename(&tmp_path, &target_for_pub) {
                let _ = fs::remove_file(&tmp_path);
                return Err(format!(
                    "Falha ao publicar arquivo final com sobrescrita: {e}"
                ));
            }
            Ok(())
        } else {
            publish_temp_without_overwrite(&tmp_path, &target_for_pub)
        }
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

async fn cleanup_temp_file_async(tmp_path: PathBuf) {
    let _ = tokio::task::spawn_blocking(move || {
        let _ = fs::remove_file(tmp_path);
    })
    .await;
}
