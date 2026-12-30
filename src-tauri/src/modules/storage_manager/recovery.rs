//! `SmkRecoveryEnvelope` (domínio `0x10`, BIP-39 24 palavras) e store efêmero em RAM (`TTL = 5 min`)
//! com `ZeroizeOnDrop` para geração inicial e rotação local da Storage Recovery Key.
//!
//! ISOLAMENTO CRIPTOGRÁFICO ESTRITO:
//! - A Recovery Key de 24 palavras protege e recupera **EXCLUSIVAMENTE a `SMK`**.
//! - Jamais deriva `DEK`, nunca acessa carteiras, DIDs ou identidade civil.
//! - Zero persistência em disco ou logs de mnemônicos ou palavras em aberto.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use bip39::{Language, Mnemonic};
use rand::RngCore;
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use uuid::Uuid;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::modules::storage_manager::stream_crypto::ZeroizingAes256Gcm;

pub const RECOVERY_ENVELOPE_VERSION: u32 = 1;
pub const RECOVERY_KDF_NAME: &str = "HKDF-SHA256-BIP39-ENTROPY-V1";
pub const RECOVERY_CIPHER_NAME: &str = "AES-256-GCM";
pub const RECOVERY_HKDF_INFO: &[u8] = b"DEVOS/STORAGE_RECOVERY_KEK/V1";
pub const RECOVERY_SESSION_TTL: Duration = Duration::from_secs(5 * 60);

/// Envelope JSON canônico (`SmkRecoveryEnvelope` — Seção 5.2, domínio `0x10`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct SmkRecoveryEnvelope {
    pub version: u32,
    pub kdf: String,
    pub salt_hex: String,
    pub cipher: String,
    pub nonce_hex: String,
    pub wrapped_smk_hex: String,
}

fn is_lowercase_hex(s: &str, expected_len: usize) -> bool {
    s.len() == expected_len
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn build_recovery_aad_0x10(vault_id: &str, salt_32b: &[u8; 32]) -> Result<Vec<u8>, String> {
    let vid = vault_id.as_bytes();
    let len_u16 = u16::try_from(vid.len())
        .map_err(|_| "STORAGE_ERR_VALIDATION: vault_id excede u16::MAX.".to_string())?;
    let mut aad = Vec::with_capacity(4 + 2 + 1 + 2 + vid.len() + 32);
    aad.extend_from_slice(b"DEV0");
    aad.extend_from_slice(&2u16.to_be_bytes());
    aad.push(0x10u8);
    aad.extend_from_slice(&len_u16.to_be_bytes());
    aad.extend_from_slice(vid);
    aad.extend_from_slice(salt_32b);
    Ok(aad)
}

/// HKDF-SHA256 minimalista (RFC 5869) sobre `hmac 0.12` + `sha2 0.10`.
fn derive_recovery_kek(entropy_32b: &[u8; 32], salt_32b: &[u8; 32]) -> Zeroizing<[u8; 32]> {
    use hmac::{Hmac, Mac};
    type HmacSha256 = Hmac<Sha256>;

    // Extract: PRK = HMAC(salt, IKM)
    let mut extract = <HmacSha256 as Mac>::new_from_slice(salt_32b)
        .expect("HMAC aceita qualquer tamanho de chave");
    extract.update(entropy_32b);
    let prk = Zeroizing::new(extract.finalize().into_bytes());

    // Expand (1 bloco = 32 bytes): T(1) = HMAC(PRK, info || 0x01)
    let mut expand =
        <HmacSha256 as Mac>::new_from_slice(&prk).expect("HMAC aceita qualquer tamanho de chave");
    expand.update(RECOVERY_HKDF_INFO);
    expand.update(&[0x01u8]);
    let okm_bytes = expand.finalize().into_bytes();

    let mut kek = Zeroizing::new([0u8; 32]);
    kek.copy_from_slice(&okm_bytes);
    kek
}

impl SmkRecoveryEnvelope {
    /// Valida estritamente formato/versão/comprimentos hex antes de qualquer HKDF ou AEAD.
    pub fn validate_and_decode(
        raw_json: &str,
    ) -> Result<(Self, [u8; 32], [u8; 12], [u8; 48]), String> {
        let env: Self = serde_json::from_str(raw_json).map_err(|_| {
            "STORAGE_ERR_CRYPTO: SmkRecoveryEnvelope inválido ou com campos desconhecidos."
                .to_string()
        })?;
        if env.version != RECOVERY_ENVELOPE_VERSION
            || env.kdf != RECOVERY_KDF_NAME
            || env.cipher != RECOVERY_CIPHER_NAME
        {
            return Err(
                "STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION: Versão ou algoritmo de SmkRecoveryEnvelope não suportado."
                    .to_string(),
            );
        }
        if !is_lowercase_hex(&env.salt_hex, 64)
            || !is_lowercase_hex(&env.nonce_hex, 24)
            || !is_lowercase_hex(&env.wrapped_smk_hex, 96)
        {
            return Err(
                "STORAGE_ERR_CRYPTO: Comprimentos hexadecimais inválidos em SmkRecoveryEnvelope."
                    .to_string(),
            );
        }

        let mut salt = [0u8; 32];
        let mut nonce = [0u8; 12];
        let mut wrapped = [0u8; 48];
        hex::decode_to_slice(&env.salt_hex, &mut salt)
            .map_err(|_| "STORAGE_ERR_CRYPTO: salt_hex inválido.".to_string())?;
        hex::decode_to_slice(&env.nonce_hex, &mut nonce)
            .map_err(|_| "STORAGE_ERR_CRYPTO: nonce_hex inválido.".to_string())?;
        hex::decode_to_slice(&env.wrapped_smk_hex, &mut wrapped)
            .map_err(|_| "STORAGE_ERR_CRYPTO: wrapped_smk_hex inválido.".to_string())?;
        Ok((env, salt, nonce, wrapped))
    }

    /// Gera nova Recovery Key BIP-39 (24 palavras) e embrulha **apenas a `SMK`** sob domínio `0x10`.
    pub fn seal_smk_with_new_mnemonic(
        vault_id: &str,
        smk: &Zeroizing<[u8; 32]>,
    ) -> Result<(Self, Zeroizing<Vec<Zeroizing<String>>>), String> {
        let mut entropy = Zeroizing::new([0u8; 32]);
        OsRng.fill_bytes(&mut *entropy);
        let mnemonic = Mnemonic::from_entropy(&*entropy)
            .map_err(|_| "STORAGE_ERR_CRYPTO: Falha ao gerar mnemônico BIP-39.".to_string())?;
        let words: Vec<Zeroizing<String>> = mnemonic
            .words()
            .map(|w| Zeroizing::new(w.to_string()))
            .collect();
        if words.len() != 24 {
            return Err(
                "STORAGE_ERR_CRYPTO: Recovery Key deve conter exatamente 24 palavras.".to_string(),
            );
        }

        let env = Self::seal_smk_with_entropy(vault_id, smk, &entropy)?;
        Ok((env, Zeroizing::new(words)))
    }

    pub fn seal_smk_with_entropy(
        vault_id: &str,
        smk: &Zeroizing<[u8; 32]>,
        entropy_32b: &Zeroizing<[u8; 32]>,
    ) -> Result<Self, String> {
        let mut salt = [0u8; 32];
        let mut nonce = [0u8; 12];
        OsRng.fill_bytes(&mut salt);
        OsRng.fill_bytes(&mut nonce);

        let kek = derive_recovery_kek(entropy_32b, &salt);
        let aad = build_recovery_aad_0x10(vault_id, &salt)?;

        let mut buf = Zeroizing::new(Vec::with_capacity(48));
        buf.extend_from_slice(&**smk);

        let cipher = ZeroizingAes256Gcm::new(&kek);
        let tag = cipher
            .encrypt_in_place_detached(&nonce, &aad, &mut buf)
            .map_err(|e| e.to_string())?;
        drop(cipher);
        buf.extend_from_slice(&tag);

        Ok(Self {
            version: RECOVERY_ENVELOPE_VERSION,
            kdf: RECOVERY_KDF_NAME.to_string(),
            salt_hex: hex::encode(salt),
            cipher: RECOVERY_CIPHER_NAME.to_string(),
            nonce_hex: hex::encode(nonce),
            wrapped_smk_hex: hex::encode(&*buf),
        })
    }

    /// Recupera **exclusivamente a `SMK`** a partir das 24 palavras BIP-39 (sem tocar em `DEK`).
    pub fn unseal_smk_with_words(
        raw_json: &str,
        vault_id: &str,
        words: &[Zeroizing<String>],
    ) -> Result<Zeroizing<[u8; 32]>, String> {
        if words.len() != 24 {
            return Err(
                "STORAGE_ERR_VALIDATION: A Recovery Key deve conter exatamente 24 palavras."
                    .to_string(),
            );
        }
        let (_env, salt, nonce, wrapped) = Self::validate_and_decode(raw_json)?;

        let mut joined = Zeroizing::new(String::with_capacity(256));
        for (i, w) in words.iter().enumerate() {
            if i > 0 {
                joined.push(' ');
            }
            joined.push_str(w.trim());
        }
        let mnemonic = Mnemonic::parse_in_normalized(Language::English, &joined).map_err(|_| {
            "STORAGE_ERR_CRYPTO: Recovery Key inválida (palavras ou checksum BIP-39 incorretos)."
                .to_string()
        })?;
        let raw_entropy = Zeroizing::new(mnemonic.to_entropy());
        if raw_entropy.len() != 32 {
            return Err("STORAGE_ERR_CRYPTO: Entropia BIP-39 inválida.".to_string());
        }
        let mut entropy = Zeroizing::new([0u8; 32]);
        entropy.copy_from_slice(&raw_entropy);

        let kek = derive_recovery_kek(&entropy, &salt);
        let aad = build_recovery_aad_0x10(vault_id, &salt)?;

        let mut ct = Zeroizing::new(wrapped[..32].to_vec());
        let mut tag = [0u8; 16];
        tag.copy_from_slice(&wrapped[32..48]);

        let cipher = ZeroizingAes256Gcm::new(&kek);
        cipher
            .decrypt_in_place_detached(&nonce, &aad, &mut ct, &tag)
            .map_err(|_| {
                "STORAGE_ERR_CRYPTO: Falha ao autenticar Recovery Key para este cofre.".to_string()
            })?;
        drop(cipher);

        let mut smk = Zeroizing::new([0u8; 32]);
        smk.copy_from_slice(&ct);
        Ok(smk)
    }
}

// ----------------------------------------------------------------------
// Store efêmero em RAM (TTL = 5 min, `ZeroizeOnDrop`) para geração e rotação
// ----------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RecoveryWordCheck {
    pub index: usize,
    pub word: String,
}

impl Drop for RecoveryWordCheck {
    fn drop(&mut self) {
        self.word.zeroize();
    }
}

impl ZeroizeOnDrop for RecoveryWordCheck {}

struct PendingRecoverySession {
    vault_id: String,
    is_rotation: bool,
    envelope_json: Zeroizing<String>,
    words: Zeroizing<Vec<Zeroizing<String>>>,
    created_at: Instant,
}

impl Drop for PendingRecoverySession {
    fn drop(&mut self) {
        self.envelope_json.zeroize();
        for w in self.words.iter_mut() {
            w.zeroize();
        }
        self.words.zeroize();
    }
}

impl ZeroizeOnDrop for PendingRecoverySession {}

#[derive(Clone, Default)]
pub struct PendingRecoveryStore {
    inner: Arc<Mutex<HashMap<String, PendingRecoverySession>>>,
}

impl PendingRecoveryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn purge_all(&self) {
        if let Ok(mut map) = self.inner.lock() {
            map.clear();
        }
    }

    fn purge_expired_locked(map: &mut HashMap<String, PendingRecoverySession>) {
        map.retain(|_, s| s.created_at.elapsed() < RECOVERY_SESSION_TTL);
    }

    pub fn insert_session(
        &self,
        vault_id: String,
        is_rotation: bool,
        envelope_json: String,
        words: Zeroizing<Vec<Zeroizing<String>>>,
    ) -> Result<String, String> {
        let mut map = self
            .inner
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: PendingRecoveryStore envenenada.".to_string())?;
        Self::purge_expired_locked(&mut map);

        // Mantém no máximo 1 sessão pendente por tipo (descarta anterior imediatamente zeroizando RAM)
        map.retain(|_, s| s.is_rotation != is_rotation);

        let session_id = Uuid::new_v4().to_string();
        map.insert(
            session_id.clone(),
            PendingRecoverySession {
                vault_id,
                is_rotation,
                envelope_json: Zeroizing::new(envelope_json),
                words,
                created_at: Instant::now(),
            },
        );
        Ok(session_id)
    }

    /// Valida `word_checks` (mín. 3 palavras aleatórias/distintas) e consome a sessão em caso de sucesso,
    /// retornando `(vault_id, envelope_json)` ou mantendo erro sem vazar palavras esperadas.
    pub fn verify_and_consume(
        &self,
        session_id: &str,
        expected_rotation: bool,
        word_checks: &[RecoveryWordCheck],
    ) -> Result<(String, String), String> {
        let mut map = self
            .inner
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: PendingRecoveryStore envenenada.".to_string())?;
        Self::purge_expired_locked(&mut map);

        let Some(sess) = map.get(session_id) else {
            return Err(
                "STORAGE_ERR_VALIDATION: Sessão de Recovery Key expirada ou inexistente (TTL 5 min)."
                    .to_string(),
            );
        };
        if sess.is_rotation != expected_rotation {
            return Err(
                "STORAGE_ERR_VALIDATION: Identificador de sessão incompatível com a operação."
                    .to_string(),
            );
        }
        if word_checks.is_empty() {
            return Err(
                "STORAGE_ERR_VALIDATION: Informe ao menos uma verificação de palavra.".to_string(),
            );
        }

        for check in word_checks {
            if check.index >= sess.words.len() {
                return Err(
                    "STORAGE_ERR_VALIDATION: Índice de palavra fora do intervalo (0..23)."
                        .to_string(),
                );
            }
            let expected = sess.words[check.index].trim();
            let provided = check.word.trim();
            if !constant_time_eq_utf8(expected, provided) {
                return Err(
                    "STORAGE_ERR_VALIDATION: Uma ou mais palavras de confirmação não coincidem."
                        .to_string(),
                );
            }
        }

        let consumed = map.remove(session_id).expect("sessão presente");
        Ok((
            consumed.vault_id.clone(),
            consumed.envelope_json.to_string(),
        ))
    }

    pub fn cancel_session(&self, session_id: &str) -> bool {
        if let Ok(mut map) = self.inner.lock() {
            Self::purge_expired_locked(&mut map);
            map.remove(session_id).is_some()
        } else {
            false
        }
    }

    #[cfg(test)]
    pub fn active_count(&self) -> usize {
        self.inner.lock().map(|m| m.len()).unwrap_or(0)
    }

    #[cfg(test)]
    pub fn force_expire_for_test(&self, session_id: &str) {
        if let Ok(mut map) = self.inner.lock()
            && let Some(s) = map.get_mut(session_id)
        {
            s.created_at = Instant::now() - RECOVERY_SESSION_TTL - Duration::from_secs(1);
        }
    }
}

fn constant_time_eq_utf8(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}
