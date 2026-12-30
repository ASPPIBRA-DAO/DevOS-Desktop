//! Motor criptográfico `.devosenc` v1 (`AES-256-GCM-CHUNKED-BE32-V1`), wrapper
//! `ZeroizingAes256Gcm` sem UB sob Rust/Miri (`ptr::write_volatile` sobre `*mut u8`)
//! e helpers AEAD para envelopes grandes (`manifest.enc` até `64 MiB`, superando
//! o teto `16 MiB` de `VaultCrypto::encrypt_with_aead`).
//!
//! Especificação normativa: Seções 5.3, 5.4 e 6.1 de `docs/architecture/storage-custody-architecture.md`.

use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::mem::{MaybeUninit, size_of};
use std::path::{Path, PathBuf};
use std::ptr;
use std::sync::atomic::{Ordering, compiler_fence};

use aes_gcm::{
    Aes256Gcm, Key, Nonce, Tag,
    aead::{AeadInPlace, KeyInit},
};
use rand::RngCore;
use rand::rngs::OsRng;
use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::shared::fs_atomic::{atomic_install_noreplace, create_private_temp_sibling};

pub const DEVOSENC_MAGIC: [u8; 4] = *b"DVOS";
pub const DEVOSENC_FORMAT_VERSION: u16 = 1;
pub const DEVOSENC_CIPHER_ID_AES256GCM_CHUNKED: u8 = 0x01;
pub const DEVOSENC_CHUNK_SIZE: usize = 1_048_576; // 1 MiB exato
pub const DEVOSENC_HEADER_LEN: usize = 36;
pub const DEVOSENC_TAG_LEN: usize = 16;
pub const DEVOSENC_PHYSICAL_CHUNK_LEN: u64 = (DEVOSENC_CHUNK_SIZE + DEVOSENC_TAG_LEN) as u64;
pub const DEVOSENC_AAD_LEN: usize = 63;
pub const DEVOSENC_NONCE_PREFIX_LEN: usize = 7;

/// Limite máximo de payload para envelopes grandes (`manifest.enc` em `.dvbackup` até `64 MiB`).
pub const MAX_LARGE_AEAD_PLAINTEXT_BYTES: usize = 64 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum StorageCryptoError {
    #[error("STORAGE_ERR_CRYPTO: Falha na cifragem AEAD.")]
    AeadEncryptFailed,

    #[error(
        "STORAGE_ERR_CRYPTO: Falha de autenticação AEAD (dados corrompidos ou chave inválida)."
    )]
    AeadAuthenticationFailed,

    #[error("STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION: Versão ou cifra .devosenc não suportada.")]
    UnsupportedFormatVersion,

    #[error("STORAGE_ERR_CRYPTO: Cabeçalho ou estrutura .devosenc inválida: {0}")]
    InvalidFormat(&'static str),

    #[error("STORAGE_ERR_VALIDATION: Payload excede o limite de segurança ({0} bytes).")]
    PayloadTooLarge(usize),

    #[error("STORAGE_ERR_IO: {0}")]
    Io(String),

    #[error("STORAGE_SESSION_CANCELLED")]
    SessionCancelled,

    #[error("STORAGE_JOB_CANCELLED")]
    JobCancelled,
}

impl From<StorageCryptoError> for String {
    fn from(err: StorageCryptoError) -> Self {
        err.to_string()
    }
}

/// Wrapper endurecido sobre `Box<MaybeUninit<Aes256Gcm>>` que garante zeroização integral
/// das *round keys* expandidas do `Aes256` e do estado interno `GHash`/`Polyval` sem criar
/// `&mut [u8]` sobre bytes de padding não inicializados (zero UB sob Rust/Miri).
pub struct ZeroizingAes256Gcm {
    inner: Box<MaybeUninit<Aes256Gcm>>,
}

impl ZeroizingAes256Gcm {
    pub fn new(key_bytes: &Zeroizing<[u8; 32]>) -> Self {
        let mut boxed: Box<MaybeUninit<Aes256Gcm>> = Box::new(MaybeUninit::zeroed());
        let key = Key::<Aes256Gcm>::from_slice(&**key_bytes);
        // SAFETY: `boxed.as_mut_ptr()` aponta para memória válida, alinhada e pré-zerada na heap.
        unsafe {
            ptr::write(boxed.as_mut_ptr(), Aes256Gcm::new(key));
        }
        Self { inner: boxed }
    }

    #[inline]
    fn cipher(&self) -> &Aes256Gcm {
        // SAFETY: `self.inner` foi inicializado em `Self::new` e permanece válido até `Drop::drop`.
        unsafe { self.inner.assume_init_ref() }
    }

    pub fn encrypt_in_place_detached(
        &self,
        nonce_12b: &[u8; 12],
        aad: &[u8],
        buffer: &mut [u8],
    ) -> Result<[u8; 16], StorageCryptoError> {
        let tag = self
            .cipher()
            .encrypt_in_place_detached(Nonce::from_slice(nonce_12b), aad, buffer)
            .map_err(|_| StorageCryptoError::AeadEncryptFailed)?;
        let mut out = [0u8; 16];
        out.copy_from_slice(tag.as_slice());
        Ok(out)
    }

    pub fn decrypt_in_place_detached(
        &self,
        nonce_12b: &[u8; 12],
        aad: &[u8],
        buffer: &mut [u8],
        tag_16b: &[u8; 16],
    ) -> Result<(), StorageCryptoError> {
        self.cipher()
            .decrypt_in_place_detached(
                Nonce::from_slice(nonce_12b),
                aad,
                buffer,
                Tag::from_slice(tag_16b),
            )
            .map_err(|_| StorageCryptoError::AeadAuthenticationFailed)
    }
}

impl Drop for ZeroizingAes256Gcm {
    fn drop(&mut self) {
        let ptr: *mut Aes256Gcm = self.inner.as_mut_ptr();
        // SAFETY:
        // 1. `drop_in_place` executa os destrutores `zeroize` internos de `Aes256` e `GHash/Polyval`.
        // 2. NÃO criamos `&mut [u8]` sobre `MaybeUninit<Aes256Gcm>` (evitando UB em bytes de padding).
        //    Varremos 100% da representação na heap via `ptr::write_volatile` sobre `*mut u8`.
        unsafe {
            ptr::drop_in_place(ptr);
            let raw_bytes = ptr as *mut u8;
            for offset in 0..size_of::<Aes256Gcm>() {
                ptr::write_volatile(raw_bytes.add(offset), 0u8);
            }
        }
        compiler_fence(Ordering::SeqCst);
    }
}

impl ZeroizeOnDrop for ZeroizingAes256Gcm {}

const fn assert_zeroize_on_drop<T: ZeroizeOnDrop>() {}
const _: () = {
    assert_zeroize_on_drop::<Zeroizing<[u8; 32]>>();
    assert_zeroize_on_drop::<ZeroizingAes256Gcm>();
};

// ----------------------------------------------------------------------
// Envelopes AEAD grandes (`<= 64 MiB`) e embrulho de `FEK` (domínio `0x11`)
// ----------------------------------------------------------------------

/// Cifra `plaintext` (até `64 MiB`) usando `ZeroizingAes256Gcm`, retornando `(nonce_12b, ciphertext_with_tag)`.
pub fn encrypt_large_aead(
    key: &Zeroizing<[u8; 32]>,
    aad: &[u8],
    plaintext: &[u8],
) -> Result<([u8; 12], Vec<u8>), StorageCryptoError> {
    if plaintext.len() > MAX_LARGE_AEAD_PLAINTEXT_BYTES {
        return Err(StorageCryptoError::PayloadTooLarge(
            MAX_LARGE_AEAD_PLAINTEXT_BYTES,
        ));
    }
    let mut nonce = [0u8; 12];
    OsRng.fill_bytes(&mut nonce);

    let mut buffer = Vec::with_capacity(plaintext.len() + DEVOSENC_TAG_LEN);
    buffer.extend_from_slice(plaintext);

    let cipher = ZeroizingAes256Gcm::new(key);
    let tag = cipher.encrypt_in_place_detached(&nonce, aad, &mut buffer)?;
    drop(cipher);

    buffer.extend_from_slice(&tag);
    Ok((nonce, buffer))
}

/// Decifra `ciphertext_with_tag` (até `64 MiB + 16B`) usando `ZeroizingAes256Gcm`.
pub fn decrypt_large_aead(
    key: &Zeroizing<[u8; 32]>,
    nonce_12b: &[u8; 12],
    aad: &[u8],
    ciphertext_with_tag: &[u8],
) -> Result<Zeroizing<Vec<u8>>, StorageCryptoError> {
    if ciphertext_with_tag.len() < DEVOSENC_TAG_LEN {
        return Err(StorageCryptoError::AeadAuthenticationFailed);
    }
    let ct_len = ciphertext_with_tag.len() - DEVOSENC_TAG_LEN;
    if ct_len > MAX_LARGE_AEAD_PLAINTEXT_BYTES {
        return Err(StorageCryptoError::PayloadTooLarge(
            MAX_LARGE_AEAD_PLAINTEXT_BYTES,
        ));
    }

    let mut buffer = Zeroizing::new(ciphertext_with_tag[..ct_len].to_vec());
    let mut tag = [0u8; 16];
    tag.copy_from_slice(&ciphertext_with_tag[ct_len..]);

    let cipher = ZeroizingAes256Gcm::new(key);
    cipher.decrypt_in_place_detached(nonce_12b, aad, &mut buffer, &tag)?;
    drop(cipher);

    Ok(buffer)
}

/// Constrói AAD canônica `0x11` para embrulho de `FEK`:
/// `b"DEV0" || 2u16 BE || 0x11u8 || len_u16_be(object_id) || object_id`.
pub fn build_wrapped_fek_aad(object_id: &str) -> Result<Vec<u8>, StorageCryptoError> {
    let bytes = object_id.as_bytes();
    let len_u16 = u16::try_from(bytes.len())
        .map_err(|_| StorageCryptoError::InvalidFormat("object_id excede u16::MAX"))?;
    let mut aad = Vec::with_capacity(9 + bytes.len());
    aad.extend_from_slice(b"DEV0");
    aad.extend_from_slice(&2u16.to_be_bytes());
    aad.push(0x11u8);
    aad.extend_from_slice(&len_u16.to_be_bytes());
    aad.extend_from_slice(bytes);
    Ok(aad)
}

/// Embrulha uma `FEK` de `32 bytes` sob `storage_key` (domínio `0x11`), retornando hex (`nonce_12b || ct_32b || tag_16b` = `60 bytes` = `120 hex`).
pub fn wrap_fek_with_storage_key(
    storage_key: &[u8; 32],
    object_id: &str,
    fek: &Zeroizing<[u8; 32]>,
) -> Result<String, StorageCryptoError> {
    let aad = build_wrapped_fek_aad(object_id)?;
    let key_z = Zeroizing::new(*storage_key);
    let (nonce, ct_and_tag) = encrypt_large_aead(&key_z, &aad, &**fek)?;
    let mut packed = Zeroizing::new(Vec::with_capacity(12 + ct_and_tag.len()));
    packed.extend_from_slice(&nonce);
    packed.extend_from_slice(&ct_and_tag);
    Ok(hex::encode(&*packed))
}

/// Desembrulha uma `FEK` de `32 bytes` sob `storage_key` (domínio `0x11`).
pub fn unwrap_fek_with_storage_key(
    storage_key: &[u8; 32],
    object_id: &str,
    wrapped_hex: &str,
) -> Result<Zeroizing<[u8; 32]>, StorageCryptoError> {
    if wrapped_hex.len() != 120 {
        return Err(StorageCryptoError::InvalidFormat(
            "wrapped_fek_aead deve conter exatamente 120 caracteres hex (60 bytes)",
        ));
    }
    let raw = Zeroizing::new(
        hex::decode(wrapped_hex).map_err(|_| StorageCryptoError::AeadAuthenticationFailed)?,
    );
    let mut nonce = [0u8; 12];
    nonce.copy_from_slice(&raw[..12]);
    let aad = build_wrapped_fek_aad(object_id)?;
    let key_z = Zeroizing::new(*storage_key);
    let plain = decrypt_large_aead(&key_z, &nonce, &aad, &raw[12..])?;
    if plain.len() != 32 {
        return Err(StorageCryptoError::AeadAuthenticationFailed);
    }
    let mut fek = Zeroizing::new([0u8; 32]);
    fek.copy_from_slice(&plain);
    Ok(fek)
}

// ----------------------------------------------------------------------
// Formato Binário `.devosenc` v1 (`header_36b`, `nonce_12b`, `aad_63b`)
// ----------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DevosEncHeaderV1 {
    pub object_id: [u8; 16],
    pub nonce_prefix: [u8; 7],
    pub header_bytes: [u8; DEVOSENC_HEADER_LEN],
    pub header_sha256: [u8; 32],
}

impl DevosEncHeaderV1 {
    pub fn build(object_id_uuid: &str, nonce_prefix: [u8; 7]) -> Result<Self, StorageCryptoError> {
        let parsed = Uuid::parse_str(object_id_uuid)
            .map_err(|_| StorageCryptoError::InvalidFormat("object_id UUID inválido"))?;
        let object_id = *parsed.as_bytes();

        let mut header = [0u8; DEVOSENC_HEADER_LEN];
        header[0..4].copy_from_slice(&DEVOSENC_MAGIC);
        header[4..6].copy_from_slice(&DEVOSENC_FORMAT_VERSION.to_be_bytes());
        header[6] = DEVOSENC_CIPHER_ID_AES256GCM_CHUNKED;
        header[7] = 0x00u8; // flags
        header[8..12].copy_from_slice(&(DEVOSENC_CHUNK_SIZE as u32).to_be_bytes());
        header[12..28].copy_from_slice(&object_id);
        header[28..35].copy_from_slice(&nonce_prefix);
        header[35] = 0x00u8; // reserved

        let header_sha256 = sha256_bytes(&header);
        Ok(Self {
            object_id,
            nonce_prefix,
            header_bytes: header,
            header_sha256,
        })
    }

    pub fn parse_and_validate(
        header: &[u8; DEVOSENC_HEADER_LEN],
        expected_object_id_uuid: Option<&str>,
    ) -> Result<Self, StorageCryptoError> {
        if header[0..4] != DEVOSENC_MAGIC {
            return Err(StorageCryptoError::InvalidFormat(
                "magic .devosenc inválido",
            ));
        }
        let version = u16::from_be_bytes([header[4], header[5]]);
        let cipher_id = header[6];
        if version != DEVOSENC_FORMAT_VERSION || cipher_id != DEVOSENC_CIPHER_ID_AES256GCM_CHUNKED {
            return Err(StorageCryptoError::UnsupportedFormatVersion);
        }
        if header[7] != 0x00u8 || header[35] != 0x00u8 {
            return Err(StorageCryptoError::InvalidFormat(
                "flags/reserved .devosenc devem ser 0x00",
            ));
        }
        let chunk_size = u32::from_be_bytes([header[8], header[9], header[10], header[11]]);
        if chunk_size != DEVOSENC_CHUNK_SIZE as u32 {
            return Err(StorageCryptoError::InvalidFormat(
                "chunk_size .devosenc deve ser exatamente 1 MiB (1048576)",
            ));
        }

        let mut object_id = [0u8; 16];
        object_id.copy_from_slice(&header[12..28]);
        if let Some(expected) = expected_object_id_uuid {
            let parsed = Uuid::parse_str(expected)
                .map_err(|_| StorageCryptoError::InvalidFormat("object_id esperado inválido"))?;
            if object_id != *parsed.as_bytes() {
                return Err(StorageCryptoError::InvalidFormat(
                    "object_id do cabeçalho diverge do catálogo",
                ));
            }
        }

        let mut nonce_prefix = [0u8; 7];
        nonce_prefix.copy_from_slice(&header[28..35]);
        let header_sha256 = sha256_bytes(header);

        Ok(Self {
            object_id,
            nonce_prefix,
            header_bytes: *header,
            header_sha256,
        })
    }

    /// Constrói `nonce_12b = nonce_prefix (7B) || chunk_index_u32_be (4B) || last_flag_u8 (1B)`.
    pub fn chunk_nonce(&self, chunk_index: u32, is_last: bool) -> [u8; 12] {
        let mut nonce = [0u8; 12];
        nonce[0..7].copy_from_slice(&self.nonce_prefix);
        nonce[7..11].copy_from_slice(&chunk_index.to_be_bytes());
        nonce[11] = if is_last { 0x01u8 } else { 0x00u8 };
        nonce
    }

    /// Fórmula única normativa `aad_63b` (`63 bytes` exatos — Seção 6.1):
    /// `b"DVOS\x00\x01" (6B) || SHA-256(header_36b) (32B) || object_id (16B) || chunk_index (4B BE) || plaintext_len (4B BE) || last_flag (1B)`.
    pub fn chunk_aad_63b(
        &self,
        chunk_index: u32,
        plaintext_len: u32,
        is_last: bool,
    ) -> [u8; DEVOSENC_AAD_LEN] {
        let mut aad = [0u8; DEVOSENC_AAD_LEN];
        aad[0..6].copy_from_slice(b"DVOS\x00\x01");
        aad[6..38].copy_from_slice(&self.header_sha256);
        aad[38..54].copy_from_slice(&self.object_id);
        aad[54..58].copy_from_slice(&chunk_index.to_be_bytes());
        aad[58..62].copy_from_slice(&plaintext_len.to_be_bytes());
        aad[62] = if is_last { 0x01u8 } else { 0x00u8 };
        aad
    }
}

fn sha256_bytes(data: &[u8]) -> [u8; 32] {
    let mut h = Sha256::new();
    h.update(data);
    let out = h.finalize();
    let mut arr = [0u8; 32];
    arr.copy_from_slice(&out);
    arr
}

/// Resultado de cifragem completa de um blob `PLAIN_MANAGED` para `.devosenc` v1.
pub struct EncryptedBlobOutcome {
    pub enc_rel_path: String,
    pub enc_abs_path: PathBuf,
    pub ciphertext_sha256: String,
    pub ciphertext_size_bytes: u64,
    pub plaintext_sha256: String,
    pub plaintext_size_bytes: u64,
    pub wrapped_fek_aead: String,
}

/// Cifra um arquivo em claro para `store/encrypted/<object_id>.devosenc` sob `ZeroizingAes256Gcm`.
///
/// Regra inviolável de unicidade de nonce:
/// - **SEMPRE** gera nova `FEK` (`32B` `OsRng`) e novo `nonce_prefix` (`7B` `OsRng`).
/// - Em qualquer erro ou cancelamento, remove imediatamente o arquivo `.partial` (jamais
///   retoma anexando blocos sob o mesmo par `(FEK, nonce_prefix)`).
pub fn encrypt_plain_file_to_devosenc_blocking(
    store_dir: &Path,
    object_id: &str,
    plain_src_path: &Path,
    expected_plaintext_sha256: &str,
    storage_key: &[u8; 32],
    session_cancel: &CancellationToken,
    job_cancel: &CancellationToken,
    on_chunk_done: &mut dyn FnMut(u64),
) -> Result<EncryptedBlobOutcome, StorageCryptoError> {
    let enc_rel_path = format!("encrypted/{object_id}.devosenc");
    let enc_final_path = store_dir.join(&enc_rel_path);
    let (mut partial_file, partial_path) = create_private_temp_sibling(&enc_final_path, "devosenc")
        .map_err(|e| StorageCryptoError::Io(format!("Falha ao criar .partial: {e}")))?;

    let mut fek = Zeroizing::new([0u8; 32]);
    OsRng.fill_bytes(&mut *fek);
    let mut nonce_prefix = [0u8; 7];
    OsRng.fill_bytes(&mut nonce_prefix);

    let header = DevosEncHeaderV1::build(object_id, nonce_prefix)?;

    let res = (|| -> Result<(String, u64, String, u64), StorageCryptoError> {
        let mut src = File::open(plain_src_path).map_err(|e| {
            StorageCryptoError::Io(format!("Falha ao abrir origem PLAIN_MANAGED: {e}"))
        })?;
        let src_meta = src
            .metadata()
            .map_err(|e| StorageCryptoError::Io(format!("Falha ao ler metadata da origem: {e}")))?;
        let total_plain_size = src_meta.len();

        partial_file.write_all(&header.header_bytes).map_err(|e| {
            StorageCryptoError::Io(format!("Falha ao gravar cabeçalho .devosenc: {e}"))
        })?;

        let mut ct_hasher = Sha256::new();
        ct_hasher.update(header.header_bytes);
        let mut pt_hasher = Sha256::new();
        let mut total_written = DEVOSENC_HEADER_LEN as u64;
        let mut total_read = 0u64;

        let mut chunk_buf = Zeroizing::new(vec![0u8; DEVOSENC_CHUNK_SIZE]);
        let mut chunk_index: u32 = 0;

        // Arquivo vazio: exatamente 1 bloco final com plaintext_len = 0 (`36 + 16 = 52 bytes`)
        if total_plain_size == 0 {
            let aad = header.chunk_aad_63b(0, 0, true);
            let nonce = header.chunk_nonce(0, true);
            let cipher = ZeroizingAes256Gcm::new(&fek);
            let tag = cipher.encrypt_in_place_detached(&nonce, &aad, &mut [])?;
            drop(cipher);

            partial_file.write_all(&tag).map_err(|e| {
                StorageCryptoError::Io(format!("Falha ao gravar tag GCM vazia: {e}"))
            })?;
            ct_hasher.update(tag);
            total_written += DEVOSENC_TAG_LEN as u64;
        } else {
            loop {
                if session_cancel.is_cancelled() {
                    return Err(StorageCryptoError::SessionCancelled);
                }
                if job_cancel.is_cancelled() {
                    return Err(StorageCryptoError::JobCancelled);
                }

                // Lê até 1 MiB completo
                let mut filled = 0usize;
                while filled < DEVOSENC_CHUNK_SIZE {
                    let n = src.read(&mut chunk_buf[filled..]).map_err(|e| {
                        StorageCryptoError::Io(format!("Erro de leitura na origem: {e}"))
                    })?;
                    if n == 0 {
                        break;
                    }
                    filled += n;
                }

                if filled == 0 {
                    break;
                }

                total_read = total_read.saturating_add(filled as u64);
                let is_last = filled < DEVOSENC_CHUNK_SIZE || total_read == total_plain_size;

                pt_hasher.update(&chunk_buf[..filled]);

                let aad = header.chunk_aad_63b(chunk_index, filled as u32, is_last);
                let nonce = header.chunk_nonce(chunk_index, is_last);

                let cipher = ZeroizingAes256Gcm::new(&fek);
                let tag =
                    cipher.encrypt_in_place_detached(&nonce, &aad, &mut chunk_buf[..filled])?;
                drop(cipher);

                partial_file.write_all(&chunk_buf[..filled]).map_err(|e| {
                    StorageCryptoError::Io(format!("Falha ao gravar bloco cifrado: {e}"))
                })?;
                partial_file
                    .write_all(&tag)
                    .map_err(|e| StorageCryptoError::Io(format!("Falha ao gravar tag GCM: {e}")))?;

                ct_hasher.update(&chunk_buf[..filled]);
                ct_hasher.update(tag);
                total_written = total_written
                    .saturating_add(filled as u64)
                    .saturating_add(DEVOSENC_TAG_LEN as u64);

                chunk_buf[..filled].zeroize();
                on_chunk_done(filled as u64);

                if is_last {
                    break;
                }
                chunk_index = chunk_index
                    .checked_add(1)
                    .ok_or(StorageCryptoError::InvalidFormat("chunk_index overflow"))?;
            }
        }

        let pt_sha = hex::encode(pt_hasher.finalize());
        if pt_sha != expected_plaintext_sha256 {
            return Err(StorageCryptoError::InvalidFormat(
                "SHA-256 em claro diverge do catálogo durante cifragem",
            ));
        }

        partial_file.sync_all().map_err(|e| {
            StorageCryptoError::Io(format!("Falha em fsync de .devosenc.partial: {e}"))
        })?;
        drop(partial_file);

        let ct_sha = hex::encode(ct_hasher.finalize());
        Ok((ct_sha, total_written, pt_sha, total_read))
    })();

    let (ct_sha, ct_size, pt_sha, pt_size) = match res {
        Ok(tuple) => tuple,
        Err(err) => {
            // Descarte obrigatório do `.partial` em qualquer falha/cancelamento (jamais reusar FEK/nonce_prefix!)
            let _ = fs::remove_file(&partial_path);
            return Err(err);
        }
    };

    let wrapped_fek_aead = wrap_fek_with_storage_key(storage_key, object_id, &fek)?;
    if let Err(err) = atomic_install_noreplace(&partial_path, &enc_final_path) {
        let _ = fs::remove_file(&partial_path);
        return Err(StorageCryptoError::Io(format!(
            "Falha ao instalar .devosenc atômico: {err}"
        )));
    }

    Ok(EncryptedBlobOutcome {
        enc_rel_path,
        enc_abs_path: enc_final_path,
        ciphertext_sha256: ct_sha,
        ciphertext_size_bytes: ct_size,
        plaintext_sha256: pt_sha,
        plaintext_size_bytes: pt_size,
        wrapped_fek_aead,
    })
}

/// Decifra um único bloco `chunk_index` de um arquivo `.devosenc` v1 em $O(1)$
/// (usado por `devos-preview://` para HTTP `Range 206` sem decifrar o arquivo inteiro em RAM).
pub fn decrypt_devosenc_chunk_o1(
    enc_path: &Path,
    expected_object_id: &str,
    plaintext_size_bytes: u64,
    fek: &Zeroizing<[u8; 32]>,
    chunk_index: u32,
) -> Result<Zeroizing<Vec<u8>>, StorageCryptoError> {
    let mut f = File::open(enc_path)
        .map_err(|e| StorageCryptoError::Io(format!("Falha ao abrir .devosenc: {e}")))?;
    let mut raw_header = [0u8; DEVOSENC_HEADER_LEN];
    f.read_exact(&mut raw_header)
        .map_err(|_| StorageCryptoError::InvalidFormat("cabeçalho .devosenc truncado"))?;
    let header = DevosEncHeaderV1::parse_and_validate(&raw_header, Some(expected_object_id))?;

    let total_chunks = if plaintext_size_bytes == 0 {
        1u64
    } else {
        plaintext_size_bytes.div_ceil(DEVOSENC_CHUNK_SIZE as u64)
    };
    if u64::from(chunk_index) >= total_chunks {
        return Err(StorageCryptoError::InvalidFormat(
            "chunk_index fora de faixa",
        ));
    }

    let is_last = u64::from(chunk_index) + 1 == total_chunks;
    let expected_plain_len = if plaintext_size_bytes == 0 {
        0usize
    } else if is_last {
        let rem = (plaintext_size_bytes % DEVOSENC_CHUNK_SIZE as u64) as usize;
        if rem == 0 { DEVOSENC_CHUNK_SIZE } else { rem }
    } else {
        DEVOSENC_CHUNK_SIZE
    };

    let phys_offset =
        DEVOSENC_HEADER_LEN as u64 + u64::from(chunk_index) * DEVOSENC_PHYSICAL_CHUNK_LEN;
    f.seek(SeekFrom::Start(phys_offset))
        .map_err(|e| StorageCryptoError::Io(format!("Seek O(1) falhou em .devosenc: {e}")))?;

    let mut plain_buf = Zeroizing::new(vec![0u8; expected_plain_len]);
    if expected_plain_len > 0 {
        f.read_exact(&mut plain_buf)
            .map_err(|_| StorageCryptoError::InvalidFormat("bloco .devosenc truncado"))?;
    }
    let mut tag = [0u8; DEVOSENC_TAG_LEN];
    f.read_exact(&mut tag)
        .map_err(|_| StorageCryptoError::InvalidFormat("tag GCM .devosenc truncada"))?;

    let aad = header.chunk_aad_63b(chunk_index, expected_plain_len as u32, is_last);
    let nonce = header.chunk_nonce(chunk_index, is_last);

    let cipher = ZeroizingAes256Gcm::new(fek);
    cipher.decrypt_in_place_detached(&nonce, &aad, &mut plain_buf, &tag)?;
    drop(cipher);

    Ok(plain_buf)
}

/// Decifra e autentica **100% dos blocos** de um `.devosenc` v1 em memória (*dry-run* GCM
/// obrigatório no Caminho B `ENCRYPTED` de `ipfs_publish_public` antes de abrir conexão ao Kubo).
///
/// Jamais cria arquivo temporário em claro no disco.
pub fn verify_full_devosenc_dry_run(
    enc_path: &Path,
    expected_object_id: &str,
    expected_plaintext_size: u64,
    expected_plaintext_sha256: &str,
    fek: &Zeroizing<[u8; 32]>,
    on_chunk: Option<&mut dyn FnMut(&[u8]) -> Result<(), StorageCryptoError>>,
) -> Result<(), StorageCryptoError> {
    let mut on_chunk_opt = on_chunk;
    let mut f = File::open(enc_path)
        .map_err(|e| StorageCryptoError::Io(format!("Falha ao abrir .devosenc: {e}")))?;
    let file_len = f
        .metadata()
        .map_err(|e| StorageCryptoError::Io(format!("Falha ao ler metadata .devosenc: {e}")))?
        .len();

    let mut raw_header = [0u8; DEVOSENC_HEADER_LEN];
    f.read_exact(&mut raw_header)
        .map_err(|_| StorageCryptoError::InvalidFormat("cabeçalho .devosenc truncado"))?;
    let header = DevosEncHeaderV1::parse_and_validate(&raw_header, Some(expected_object_id))?;

    let total_chunks = if expected_plaintext_size == 0 {
        1u64
    } else {
        expected_plaintext_size.div_ceil(DEVOSENC_CHUNK_SIZE as u64)
    };
    let expected_total_file_len = DEVOSENC_HEADER_LEN as u64
        + expected_plaintext_size
        + total_chunks * DEVOSENC_TAG_LEN as u64;
    if file_len != expected_total_file_len {
        return Err(StorageCryptoError::InvalidFormat(
            "tamanho físico de .devosenc diverge do esperado (possível truncamento ou apêndice)",
        ));
    }

    let mut pt_hasher = Sha256::new();
    let mut chunk_index: u32 = 0;

    for i in 0..total_chunks {
        let is_last = i + 1 == total_chunks;
        let plain_len = if expected_plaintext_size == 0 {
            0usize
        } else if is_last {
            let rem = (expected_plaintext_size % DEVOSENC_CHUNK_SIZE as u64) as usize;
            if rem == 0 { DEVOSENC_CHUNK_SIZE } else { rem }
        } else {
            DEVOSENC_CHUNK_SIZE
        };

        let mut buf = Zeroizing::new(vec![0u8; plain_len]);
        if plain_len > 0 {
            f.read_exact(&mut buf)
                .map_err(|_| StorageCryptoError::InvalidFormat("bloco .devosenc truncado"))?;
        }
        let mut tag = [0u8; DEVOSENC_TAG_LEN];
        f.read_exact(&mut tag)
            .map_err(|_| StorageCryptoError::InvalidFormat("tag GCM .devosenc truncada"))?;

        let aad = header.chunk_aad_63b(chunk_index, plain_len as u32, is_last);
        let nonce = header.chunk_nonce(chunk_index, is_last);

        let cipher = ZeroizingAes256Gcm::new(fek);
        cipher.decrypt_in_place_detached(&nonce, &aad, &mut buf, &tag)?;
        drop(cipher);

        pt_hasher.update(&*buf);
        if let Some(cb) = on_chunk_opt.as_deref_mut() {
            cb(&buf)?;
        }

        chunk_index = chunk_index
            .checked_add(1)
            .ok_or(StorageCryptoError::InvalidFormat("chunk_index overflow"))?;
    }

    let computed_pt_sha = hex::encode(pt_hasher.finalize());
    if computed_pt_sha != expected_plaintext_sha256 {
        return Err(StorageCryptoError::AeadAuthenticationFailed);
    }

    Ok(())
}

/// Decifra um `.devosenc` v1 para um arquivo de destino (exportação nativa `storage_export_file_native`).
pub fn decrypt_devosenc_to_writer(
    enc_path: &Path,
    expected_object_id: &str,
    expected_plaintext_size: u64,
    expected_plaintext_sha256: &str,
    fek: &Zeroizing<[u8; 32]>,
    writer: &mut impl Write,
) -> Result<(), StorageCryptoError> {
    verify_full_devosenc_dry_run(
        enc_path,
        expected_object_id,
        expected_plaintext_size,
        expected_plaintext_sha256,
        fek,
        Some(&mut |chunk| {
            writer.write_all(chunk).map_err(|e| {
                StorageCryptoError::Io(format!("Erro ao gravar destino exportado: {e}"))
            })
        }),
    )
}
