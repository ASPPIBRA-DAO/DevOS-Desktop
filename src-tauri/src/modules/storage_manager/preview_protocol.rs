//! Protocolo seguro unificado `devos-preview://<256b-token>` (Fase 2 — Seção 9.4).
//!
//! Garantias de segurança:
//! 1. **Zero conteúdo em claro no IPC**: retorna apenas URL efêmera com token aleatório de `256 bits`
//!    (`64` hex minúsculos), sem `fileId` nem `object_id` na URL.
//! 2. **TTL `10 minutos` e máx. `8` sessões simultâneas (LRU)**, com revogação instantânea no
//!    Passo 1 de `lock_all_sessions()` e no `RunEvent::Exit`.
//! 3. **`Range 206` em $O(1)$** direto sobre blocos `.devosenc` de `1 MiB` (sem decifrar arquivo inteiro).
//! 4. **Texto puro (`text/plain; charset=utf-8`)** limitado a janela `<= 2 MiB`, sem `textContent` em IPC.
//! 5. **Guarda contra *image bombs*** (`> 16_384 px` ou `> 100 MP`) e bloqueio estrito de formatos
//!    ativos (`.html`, `.xhtml`, `.svg`, `.xml`) por extensão **e** *magic bytes*.
//! 6. Cabeçalhos HTTP obrigatórios: `Cache-Control: no-store, no-cache, must-revalidate`,
//!    `Pragma: no-cache`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`
//!    e CORS restrito à origem exata da WebView.

use std::collections::{HashMap, VecDeque};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use rand::RngCore;
use rand::rngs::OsRng;
use zeroize::{ZeroizeOnDrop, Zeroizing};

use crate::modules::storage_manager::models::StoragePreviewDescriptor;
use crate::modules::storage_manager::stream_crypto::{
    DEVOSENC_CHUNK_SIZE, decrypt_devosenc_chunk_o1,
};

pub const PREVIEW_TOKEN_TTL: Duration = Duration::from_secs(10 * 60);
pub const PREVIEW_MAX_SESSIONS: usize = 8;
pub const PREVIEW_TEXT_MAX_BYTES: u64 = 2 * 1024 * 1024; // 2 MiB
pub const PREVIEW_MAX_IMAGE_DIM_PX: u32 = 16_384;
pub const PREVIEW_MAX_IMAGE_PIXELS: u64 = 100_000_000; // 100 megapixels

#[derive(Debug, Clone)]
pub struct PreviewResponse {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

struct PreviewSessionEntry {
    vault_epoch: u64,
    object_id: String,
    blob_path: PathBuf,
    is_encrypted: bool,
    fek: Option<Zeroizing<[u8; 32]>>,
    plaintext_size_bytes: u64,
    allowed_mime: String,
    created_instant: Instant,
    last_access_instant: Instant,
}

impl Drop for PreviewSessionEntry {
    fn drop(&mut self) {
        self.fek = None;
    }
}

impl ZeroizeOnDrop for PreviewSessionEntry {}

struct PreviewRegistryState {
    entries: HashMap<String, PreviewSessionEntry>,
    lru_order: VecDeque<String>,
}

#[derive(Clone)]
pub struct PreviewTokenRegistry {
    state: Arc<Mutex<PreviewRegistryState>>,
}

impl Default for PreviewTokenRegistry {
    fn default() -> Self {
        Self::new()
    }
}

impl PreviewTokenRegistry {
    pub fn new() -> Self {
        Self {
            state: Arc::new(Mutex::new(PreviewRegistryState {
                entries: HashMap::new(),
                lru_order: VecDeque::new(),
            })),
        }
    }

    pub fn revoke_all(&self) {
        if let Ok(mut g) = self.state.lock() {
            g.entries.clear();
            g.lru_order.clear();
        }
    }

    fn purge_expired_locked(g: &mut PreviewRegistryState) {
        let now = Instant::now();
        let expired: Vec<String> = g
            .entries
            .iter()
            .filter(|(_, e)| now.duration_since(e.created_instant) >= PREVIEW_TOKEN_TTL)
            .map(|(k, _)| k.clone())
            .collect();
        for tok in expired {
            g.entries.remove(&tok);
            g.lru_order.retain(|x| x != &tok);
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn issue_token(
        &self,
        vault_epoch: u64,
        object_id: String,
        blob_path: PathBuf,
        is_encrypted: bool,
        fek: Option<Zeroizing<[u8; 32]>>,
        plaintext_size_bytes: u64,
        allowed_mime: String,
    ) -> Result<(String, String), String> {
        let mut raw_token = [0u8; 32];
        OsRng.fill_bytes(&mut raw_token);
        let token_hex = hex::encode(raw_token);
        let now = Instant::now();

        let mut g = self
            .state
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: PreviewTokenRegistry envenenada.".to_string())?;
        Self::purge_expired_locked(&mut g);

        // Limite estrito LRU de 8 sessões simultâneas
        while g.entries.len() >= PREVIEW_MAX_SESSIONS {
            if let Some(oldest) = g.lru_order.pop_front() {
                g.entries.remove(&oldest);
            } else {
                break;
            }
        }

        g.entries.insert(
            token_hex.clone(),
            PreviewSessionEntry {
                vault_epoch,
                object_id,
                blob_path,
                is_encrypted,
                fek,
                plaintext_size_bytes,
                allowed_mime,
                created_instant: now,
                last_access_instant: now,
            },
        );
        g.lru_order.push_back(token_hex.clone());

        let expires_utc = (chrono::Utc::now()
            + chrono::Duration::seconds(PREVIEW_TOKEN_TTL.as_secs() as i64))
        .format("%Y-%m-%dT%H:%M:%SZ")
        .to_string();
        Ok((token_hex, expires_utc))
    }

    #[cfg(test)]
    pub fn active_count(&self) -> usize {
        self.state.lock().map(|g| g.entries.len()).unwrap_or(0)
    }

    /// Constrói a URL nativa correta por plataforma (`devos-preview://localhost/<hex>` Unix | `http://devos-preview.localhost/<hex>` Win).
    pub fn format_preview_url(token_hex: &str) -> String {
        #[cfg(target_os = "windows")]
        {
            format!("http://devos-preview.localhost/{token_hex}")
        }
        #[cfg(not(target_os = "windows"))]
        {
            format!("devos-preview://localhost/{token_hex}")
        }
    }

    /// Cria um `StoragePreviewDescriptor` aplicando todas as guardas de MIME, tamanho, *magic bytes* e *image bombs*.
    #[allow(clippy::too_many_arguments)]
    pub fn build_preview_descriptor(
        &self,
        vault_epoch: u64,
        object_id: String,
        blob_path: PathBuf,
        is_encrypted: bool,
        fek: Option<Zeroizing<[u8; 32]>>,
        plaintext_size_bytes: u64,
        extension: &str,
        declared_mime: &str,
    ) -> Result<StoragePreviewDescriptor, String> {
        let ext_lower = extension
            .trim()
            .trim_start_matches('.')
            .to_ascii_lowercase();
        if is_forbidden_active_extension(&ext_lower) {
            return Ok(StoragePreviewDescriptor {
                mode: "unsupported".to_string(),
                preview_url: None,
                expires_utc: None,
                mime_type: declared_mime.to_string(),
            });
        }

        // Lê os primeiros bytes (até 64 KiB) para inspeção de *magic bytes* e *image bombs*
        let probe_len = plaintext_size_bytes.min(65_536) as usize;
        let head = if probe_len == 0 {
            Zeroizing::new(Vec::new())
        } else {
            read_preview_slice(
                &blob_path,
                &object_id,
                is_encrypted,
                fek.as_ref(),
                plaintext_size_bytes,
                0,
                probe_len as u64,
            )?
        };

        if looks_like_forbidden_active_content(&head) {
            return Ok(StoragePreviewDescriptor {
                mode: "unsupported".to_string(),
                preview_url: None,
                expires_utc: None,
                mime_type: "application/octet-stream".to_string(),
            });
        }

        let Some(safe_mime) = classify_allowed_preview_mime(&ext_lower, declared_mime, &head)
        else {
            return Ok(StoragePreviewDescriptor {
                mode: "unsupported".to_string(),
                preview_url: None,
                expires_utc: None,
                mime_type: declared_mime.to_string(),
            });
        };

        // Texto puro limitado a janela <= 2 MiB
        if safe_mime.starts_with("text/plain") && plaintext_size_bytes > PREVIEW_TEXT_MAX_BYTES {
            return Ok(StoragePreviewDescriptor {
                mode: "unsupported".to_string(),
                preview_url: None,
                expires_utc: None,
                mime_type: safe_mime,
            });
        }

        // Guarda contra image bombs (`PNG` / `JPEG` / `GIF` / `BMP` / `WEBP`)
        if safe_mime.starts_with("image/") && is_image_bomb(&safe_mime, &head) {
            return Err(
                "STORAGE_ERR_PREVIEW_IMAGE_BOMB: Imagem excede os limites seguros de resolução (16384 px / 100 MP)."
                    .to_string(),
            );
        }

        let (token_hex, expires_utc) = self.issue_token(
            vault_epoch,
            object_id,
            blob_path,
            is_encrypted,
            fek,
            plaintext_size_bytes,
            safe_mime.clone(),
        )?;

        Ok(StoragePreviewDescriptor {
            mode: "protocol".to_string(),
            preview_url: Some(Self::format_preview_url(&token_hex)),
            expires_utc: Some(expires_utc),
            mime_type: safe_mime,
        })
    }

    /// Resolve uma requisição HTTP vinda do custom protocol `devos-preview://` ou testes diretos.
    pub fn serve_request(
        &self,
        current_vault_epoch: u64,
        raw_path: &str,
        range_header: Option<&str>,
        request_origin: Option<&str>,
    ) -> PreviewResponse {
        let allowed_origin = resolve_allowed_webview_origin(request_origin);
        let token = raw_path
            .trim()
            .trim_start_matches('/')
            .split(['?', '#'])
            .next()
            .unwrap_or("");

        if token.len() != 64
            || !token
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        {
            return error_response(404, &allowed_origin, "Token de preview inválido.");
        }

        let (object_id, blob_path, is_encrypted, fek, total_size, mime_type) = {
            let Ok(mut g) = self.state.lock() else {
                return error_response(500, &allowed_origin, "Erro interno de preview.");
            };
            Self::purge_expired_locked(&mut g);

            let Some(entry) = g.entries.get_mut(token) else {
                return error_response(404, &allowed_origin, "Preview expirado ou revogado.");
            };
            if entry.vault_epoch != current_vault_epoch {
                g.entries.remove(token);
                g.lru_order.retain(|x| x != token);
                return error_response(403, &allowed_origin, "Sessão de preview revogada.");
            }
            entry.last_access_instant = Instant::now();
            let cloned_tuple = (
                entry.object_id.clone(),
                entry.blob_path.clone(),
                entry.is_encrypted,
                entry.fek.as_ref().map(|k| Zeroizing::new(**k)),
                entry.plaintext_size_bytes,
                entry.allowed_mime.clone(),
            );
            g.lru_order.retain(|x| x != token);
            g.lru_order.push_back(token.to_string());
            cloned_tuple
        };

        let (status, start, len) = if let Some(raw_range) = range_header {
            match parse_http_single_range(raw_range, total_size) {
                Some((s, e)) => (206u16, s, e - s + 1),
                None => {
                    let mut headers = base_security_headers(&allowed_origin, &mime_type);
                    headers.push(("Content-Range".to_string(), format!("bytes */{total_size}")));
                    return PreviewResponse {
                        status: 416,
                        headers,
                        body: Vec::new(),
                    };
                }
            }
        } else {
            let max_full = if mime_type.starts_with("text/plain") {
                total_size.min(PREVIEW_TEXT_MAX_BYTES)
            } else {
                total_size.min(DEVOSENC_CHUNK_SIZE as u64 * 8) // 8 MiB por resposta sem Range
            };
            (200u16, 0u64, max_full)
        };

        let data = match read_preview_slice(
            &blob_path,
            &object_id,
            is_encrypted,
            fek.as_ref(),
            total_size,
            start,
            len,
        ) {
            Ok(bytes) => bytes,
            Err(_) => {
                return error_response(
                    500,
                    &allowed_origin,
                    "Falha ao decifrar conteúdo do preview.",
                );
            }
        };

        let mut headers = base_security_headers(&allowed_origin, &mime_type);
        headers.push(("Accept-Ranges".to_string(), "bytes".to_string()));
        headers.push(("Content-Length".to_string(), data.len().to_string()));
        if status == 206 {
            let end_inclusive = if data.is_empty() {
                start
            } else {
                start + data.len() as u64 - 1
            };
            headers.push((
                "Content-Range".to_string(),
                format!("bytes {start}-{end_inclusive}/{total_size}"),
            ));
        }

        PreviewResponse {
            status,
            headers,
            body: data.to_vec(),
        }
    }
}

fn resolve_allowed_webview_origin(request_origin: Option<&str>) -> String {
    match request_origin {
        Some(o)
            if o == "tauri://localhost"
                || o == "http://tauri.localhost"
                || o == "https://tauri.localhost"
                || o == "http://localhost:8080" =>
        {
            o.to_string()
        }
        _ => "tauri://localhost".to_string(),
    }
}

fn base_security_headers(origin: &str, mime_type: &str) -> Vec<(String, String)> {
    vec![
        ("Content-Type".to_string(), mime_type.to_string()),
        (
            "Cache-Control".to_string(),
            "no-store, no-cache, must-revalidate".to_string(),
        ),
        ("Pragma".to_string(), "no-cache".to_string()),
        ("X-Content-Type-Options".to_string(), "nosniff".to_string()),
        (
            "Content-Security-Policy".to_string(),
            "default-src 'none'; sandbox".to_string(),
        ),
        (
            "Access-Control-Allow-Origin".to_string(),
            origin.to_string(),
        ),
        (
            "Access-Control-Allow-Headers".to_string(),
            "Range".to_string(),
        ),
        (
            "Access-Control-Expose-Headers".to_string(),
            "Content-Range, Content-Length, Accept-Ranges".to_string(),
        ),
    ]
}

fn error_response(status: u16, origin: &str, msg: &str) -> PreviewResponse {
    PreviewResponse {
        status,
        headers: base_security_headers(origin, "text/plain; charset=utf-8"),
        body: msg.as_bytes().to_vec(),
    }
}

fn parse_http_single_range(header: &str, total_size: u64) -> Option<(u64, u64)> {
    if total_size == 0 {
        return None;
    }
    let spec = header.trim().strip_prefix("bytes=")?;
    if spec.contains(',') {
        return None;
    }
    let (start_s, end_s) = spec.split_once('-')?;
    let start_s = start_s.trim();
    let end_s = end_s.trim();

    if start_s.is_empty() {
        let suffix: u64 = end_s.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let s = total_size.saturating_sub(suffix);
        return Some((s, total_size - 1));
    }

    let start: u64 = start_s.parse().ok()?;
    if start >= total_size {
        return None;
    }
    let end = if end_s.is_empty() {
        // Limita resposta aberta a 1 janela de 1 MiB para streaming cooperativo
        (start + DEVOSENC_CHUNK_SIZE as u64 - 1).min(total_size - 1)
    } else {
        let e: u64 = end_s.parse().ok()?;
        if e < start {
            return None;
        }
        e.min(total_size - 1)
    };
    Some((start, end))
}

fn read_preview_slice(
    blob_path: &PathBuf,
    object_id: &str,
    is_encrypted: bool,
    fek: Option<&Zeroizing<[u8; 32]>>,
    total_size: u64,
    start: u64,
    len: u64,
) -> Result<Zeroizing<Vec<u8>>, String> {
    if len == 0 || start >= total_size {
        return Ok(Zeroizing::new(Vec::new()));
    }
    let actual_len = len.min(total_size - start);

    if !is_encrypted {
        let mut f = File::open(blob_path)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao abrir blob plain: {e}"))?;
        f.seek(SeekFrom::Start(start))
            .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
        let mut out = Zeroizing::new(vec![0u8; actual_len as usize]);
        f.read_exact(&mut out)
            .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
        return Ok(out);
    }

    let key =
        fek.ok_or_else(|| "STORAGE_ERR_CRYPTO: FEK ausente no preview cifrado.".to_string())?;
    let end_exclusive = start + actual_len;
    let first_chunk = (start / DEVOSENC_CHUNK_SIZE as u64) as u32;
    let last_chunk = ((end_exclusive - 1) / DEVOSENC_CHUNK_SIZE as u64) as u32;

    let mut out = Zeroizing::new(Vec::with_capacity(actual_len as usize));
    for chunk_idx in first_chunk..=last_chunk {
        let plain_chunk =
            decrypt_devosenc_chunk_o1(blob_path, object_id, total_size, key, chunk_idx)
                .map_err(|e| e.to_string())?;
        let chunk_base = u64::from(chunk_idx) * DEVOSENC_CHUNK_SIZE as u64;
        let slice_start = start.saturating_sub(chunk_base) as usize;
        let slice_end = (end_exclusive - chunk_base).min(plain_chunk.len() as u64) as usize;
        out.extend_from_slice(&plain_chunk[slice_start..slice_end]);
    }
    Ok(out)
}

fn is_forbidden_active_extension(ext_lower: &str) -> bool {
    matches!(
        ext_lower,
        "html" | "htm" | "xhtml" | "svg" | "svgz" | "xml" | "xsl" | "js" | "mjs" | "cjs"
    )
}

fn looks_like_forbidden_active_content(head: &[u8]) -> bool {
    let prefix = String::from_utf8_lossy(&head[..head.len().min(512)]).to_ascii_lowercase();
    let trimmed = prefix.trim_start();
    trimmed.starts_with("<!doctype html")
        || trimmed.starts_with("<html")
        || trimmed.starts_with("<svg")
        || trimmed.starts_with("<?xml")
        || trimmed.contains("<script")
        || trimmed.contains("<svg")
}

fn classify_allowed_preview_mime(
    ext_lower: &str,
    declared_mime: &str,
    head: &[u8],
) -> Option<String> {
    if head.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some("image/png".to_string());
    }
    if head.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg".to_string());
    }
    if head.starts_with(b"GIF87a") || head.starts_with(b"GIF89a") {
        return Some("image/gif".to_string());
    }
    if head.len() >= 12 && &head[0..4] == b"RIFF" && &head[8..12] == b"WEBP" {
        return Some("image/webp".to_string());
    }
    if head.starts_with(b"BM") && (ext_lower == "bmp" || declared_mime == "image/bmp") {
        return Some("image/bmp".to_string());
    }
    if head.starts_with(b"%PDF-") {
        return Some("application/pdf".to_string());
    }
    if head.starts_with(b"OggS") {
        return Some(
            if ext_lower == "ogv" {
                "video/ogg"
            } else {
                "audio/ogg"
            }
            .to_string(),
        );
    }
    if head.len() >= 12 && &head[0..4] == b"RIFF" && &head[8..12] == b"WAVE" {
        return Some("audio/wav".to_string());
    }
    if head.starts_with(b"ID3") || (head.len() >= 2 && head[0] == 0xFF && (head[1] & 0xE0) == 0xE0)
    {
        return Some("audio/mpeg".to_string());
    }
    if head.len() >= 8 && &head[4..8] == b"ftyp" {
        return Some("video/mp4".to_string());
    }
    if head.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
        return Some("video/webm".to_string());
    }

    // Fallback seguro apenas para extensões declaradamente de imagem/pdf/texto puro
    match ext_lower {
        "png" => Some("image/png".to_string()),
        "jpg" | "jpeg" => Some("image/jpeg".to_string()),
        "webp" => Some("image/webp".to_string()),
        "gif" => Some("image/gif".to_string()),
        "bmp" => Some("image/bmp".to_string()),
        "pdf" => Some("application/pdf".to_string()),
        "txt" | "md" | "log" | "csv" | "json" => Some("text/plain; charset=utf-8".to_string()),
        _ if declared_mime.starts_with("text/plain") => {
            Some("text/plain; charset=utf-8".to_string())
        }
        _ => None,
    }
}

/// Inspeciona dimensões nos cabeçalhos binários para bloquear *image bombs* (`> 16_384 px` ou `> 100 MP`).
pub fn is_image_bomb(mime: &str, head: &[u8]) -> bool {
    let dims: Option<(u32, u32)> = match mime {
        "image/png" => parse_png_dimensions(head),
        "image/gif" => parse_gif_dimensions(head),
        "image/bmp" => parse_bmp_dimensions(head),
        "image/jpeg" => parse_jpeg_dimensions(head),
        "image/webp" => parse_webp_dimensions(head),
        _ => None,
    };

    if let Some((w, h)) = dims {
        let pixels = u64::from(w) * u64::from(h);
        w > PREVIEW_MAX_IMAGE_DIM_PX
            || h > PREVIEW_MAX_IMAGE_DIM_PX
            || pixels > PREVIEW_MAX_IMAGE_PIXELS
    } else {
        false
    }
}

fn parse_png_dimensions(head: &[u8]) -> Option<(u32, u32)> {
    if head.len() < 24 || &head[12..16] != b"IHDR" {
        return None;
    }
    let w = u32::from_be_bytes([head[16], head[17], head[18], head[19]]);
    let h = u32::from_be_bytes([head[20], head[21], head[22], head[23]]);
    Some((w, h))
}

fn parse_gif_dimensions(head: &[u8]) -> Option<(u32, u32)> {
    if head.len() < 10 {
        return None;
    }
    let w = u32::from(u16::from_le_bytes([head[6], head[7]]));
    let h = u32::from(u16::from_le_bytes([head[8], head[9]]));
    Some((w, h))
}

fn parse_bmp_dimensions(head: &[u8]) -> Option<(u32, u32)> {
    if head.len() < 26 {
        return None;
    }
    let w = i32::from_le_bytes([head[18], head[19], head[20], head[21]]).unsigned_abs();
    let h = i32::from_le_bytes([head[22], head[23], head[24], head[25]]).unsigned_abs();
    Some((w, h))
}

fn parse_jpeg_dimensions(head: &[u8]) -> Option<(u32, u32)> {
    let mut i = 2usize;
    while i + 9 < head.len() {
        if head[i] != 0xFF {
            i += 1;
            continue;
        }
        let marker = head[i + 1];
        i += 2;
        if marker == 0xD8 || marker == 0xD9 {
            continue;
        }
        if i + 2 > head.len() {
            break;
        }
        let seg_len = u16::from_be_bytes([head[i], head[i + 1]]) as usize;
        if seg_len < 2 || i + seg_len > head.len() {
            break;
        }
        if matches!(marker, 0xC0..=0xC2) && i + 7 <= head.len() {
            let h = u32::from(u16::from_be_bytes([head[i + 3], head[i + 4]]));
            let w = u32::from(u16::from_be_bytes([head[i + 5], head[i + 6]]));
            return Some((w, h));
        }
        i += seg_len;
    }
    None
}

fn parse_webp_dimensions(head: &[u8]) -> Option<(u32, u32)> {
    if head.len() < 30 || &head[0..4] != b"RIFF" || &head[8..12] != b"WEBP" {
        return None;
    }
    match &head[12..16] {
        b"VP8X" => {
            let w = 1
                + (u32::from(head[24]) | (u32::from(head[25]) << 8) | (u32::from(head[26]) << 16));
            let h = 1
                + (u32::from(head[27]) | (u32::from(head[28]) << 8) | (u32::from(head[29]) << 16));
            Some((w, h))
        }
        b"VP8 " => {
            let w = u32::from(u16::from_le_bytes([head[26], head[27]]) & 0x3FFF);
            let h = u32::from(u16::from_le_bytes([head[28], head[29]]) & 0x3FFF);
            Some((w, h))
        }
        _ => None,
    }
}
