use aes_gcm::aead::{Aead, AeadInPlace, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce, Tag};
use argon2::{Algorithm, Argon2, Params, Version};
use hmac::{Hmac, Mac};
use rand::RngCore;
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zeroize::{Zeroize, Zeroizing};

type HmacSha256 = Hmac<Sha256>;

// ----------------------------------------------------------------------
// Parâmetros criptográficos legados (V1) e normativos (V2)
// ----------------------------------------------------------------------

const ENVELOPE_VERSION_V1: u32 = 1;
pub const ENVELOPE_VERSION_V2: u32 = 2;

const KDF_NAME: &str = "Argon2id";
const CIPHER_NAME: &str = "AES-256-GCM";

const SALT_BYTES: usize = 16;
const NONCE_BYTES: usize = 12;
const KEY_BYTES: usize = 32;
const GCM_TAG_BYTES: usize = 16;

const MAX_PASSWORD_CHARS: usize = 128;
const MAX_PASSWORD_BYTES: usize = 512;

// Limite defensivo para envelopes que armazenam segredos de custódia e carteiras.
const MAX_PLAINTEXT_BYTES: usize = 16 * 1024 * 1024;
const MAX_CIPHERTEXT_BYTES: usize = MAX_PLAINTEXT_BYTES + GCM_TAG_BYTES;
const MAX_CIPHERTEXT_HEX_CHARS: usize = MAX_CIPHERTEXT_BYTES * 2;
const MAX_AAD_BYTES: usize = 256 * 1024;

// ----------------------------------------------------------------------
// Erros públicos
// ----------------------------------------------------------------------

#[derive(Debug, thiserror::Error)]
pub enum VaultCryptoError {
    #[error("Encryption failed: {0}")]
    EncryptionFailed(String),

    #[error("Decryption failed / Invalid password or corrupted payload")]
    DecryptionFailed,

    #[error("Corrupted or unsupported cryptographic parameters")]
    CorruptedOrUnsupportedParameters,

    #[error("Entropy generation failed: {0}")]
    EntropyFailed(String),

    // Mantido para compatibilidade com consumidores existentes.
    #[error("Hex decode error: {0}")]
    HexError(String),

    // Mantido para compatibilidade com consumidores existentes.
    #[error("Serialization error: {0}")]
    SerializationError(String),
}

// ----------------------------------------------------------------------
// Envelopes Criptográficos (V1 e V2)
// ----------------------------------------------------------------------

/// Envelope criptográfico V1 legado com proteção AEAD e derivação direta de senha.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct EncryptedEnvelope {
    pub version: u32,
    pub kdf: String,
    pub cipher: String,
    pub salt_hex: String,
    pub nonce_hex: String,
    pub ciphertext_hex: String,
}

/// Envelope de dados V2 cifrados com a DEK em memória (AES-256-GCM + AAD).
/// Não possui salt de KDF porque a chave é simétrica e derivada internamente via HKDF.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AeadEnvelope {
    pub version: u32,
    pub cipher: String,
    pub nonce_hex: String,
    pub ciphertext_hex: String,
}

/// Envelope de custódia da DEK protegida pela KEK derivada da senha mestre (Argon2id + AES-256-GCM).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WrappedDekEnvelope {
    pub version: u32,
    pub kdf_profile: String,
    pub kdf_algorithm: String,
    pub kdf_version: u32,
    pub kdf_salt_hex: String,
    pub memory_kib: u32,
    pub iterations: u32,
    pub parallelism: u32,
    pub cipher: String,
    pub nonce_hex: String,
    pub wrapped_dek_hex: String,
}

// ----------------------------------------------------------------------
// Perfil Homologado de KDF (Anti-DoS e Anti-Exaustão)
// ----------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KdfProfile {
    Argon2idV2Profile1,
}

impl KdfProfile {
    pub const PROFILE_NAME: &'static str = "Argon2idV2Profile1";
    pub const ALGORITHM: &'static str = KDF_NAME;
    pub const VERSION: u32 = 0x13;
    pub const MEMORY_KIB: u32 = 65536; // 64 MiB
    pub const ITERATIONS: u32 = 3;
    pub const PARALLELISM: u32 = 1;
    pub const SALT_LEN: usize = SALT_BYTES;
    pub const NONCE_LEN: usize = NONCE_BYTES;
    pub const WRAPPED_DEK_LEN: usize = KEY_BYTES + GCM_TAG_BYTES; // 48 bytes (32 chave + 16 tag GCM)

    /// Valida estritamente os parâmetros do envelope ANTES de qualquer alocação ou cálculo Argon2id.
    pub fn validate_and_decode(
        env: &WrappedDekEnvelope,
    ) -> Result<([u8; 16], [u8; 12], Vec<u8>), VaultCryptoError> {
        if env.version != ENVELOPE_VERSION_V2
            || env.kdf_profile != Self::PROFILE_NAME
            || env.kdf_algorithm != Self::ALGORITHM
            || env.kdf_version != Self::VERSION
            || env.memory_kib != Self::MEMORY_KIB
            || env.iterations != Self::ITERATIONS
            || env.parallelism != Self::PARALLELISM
            || env.cipher != CIPHER_NAME
            || env.kdf_salt_hex.len() != Self::SALT_LEN * 2
            || env.nonce_hex.len() != Self::NONCE_LEN * 2
            || env.wrapped_dek_hex.len() != Self::WRAPPED_DEK_LEN * 2
        {
            return Err(VaultCryptoError::CorruptedOrUnsupportedParameters);
        }

        let mut salt = [0u8; Self::SALT_LEN];
        hex::decode_to_slice(&env.kdf_salt_hex, &mut salt)
            .map_err(|_| VaultCryptoError::CorruptedOrUnsupportedParameters)?;

        let mut nonce = [0u8; Self::NONCE_LEN];
        hex::decode_to_slice(&env.nonce_hex, &mut nonce)
            .map_err(|_| VaultCryptoError::CorruptedOrUnsupportedParameters)?;

        let mut wrapped_dek = vec![0u8; Self::WRAPPED_DEK_LEN];
        hex::decode_to_slice(&env.wrapped_dek_hex, &mut wrapped_dek)
            .map_err(|_| VaultCryptoError::CorruptedOrUnsupportedParameters)?;

        Ok((salt, nonce, wrapped_dek))
    }
}

// ----------------------------------------------------------------------
// Codificação Binária Canônica de AAD (Anti-Ambiguity)
// ----------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum WalletTargetTag {
    Dao = 1,
    Client = 2,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AadDomain<'a> {
    DekWrap {
        app_id: &'a str,
        kdf_metadata_hash: [u8; 32],
    },
    WalletMnemonic {
        vault_id: &'a str,
        target: WalletTargetTag,
    },
    UserProfile {
        profile_id: u32,
        vault_instance_id: &'a str,
    },
    SsiRootSecret {
        ssi_vault_id: &'a str,
    },
    SsiCredential {
        credential_id: &'a str,
    },
    BackupPayload {
        timestamp: i64,
    },
    WalletPii {
        creation_id: &'a str,
        derivation_path: &'a str,
    },
    StorageWrappedFek {
        object_id: &'a str,
    },
    StorageWrappedSmkByDek {
        vault_id: &'a str,
    },
    StorageProviderCredentials {
        vault_id: &'a str,
        provider: &'a str,
    },
}

impl<'a> AadDomain<'a> {
    pub const MAGIC: [u8; 4] = *b"DEV0";
    pub const FORMAT_VERSION: u16 = 2;

    fn push_length_prefixed_str(buf: &mut Vec<u8>, s: &str) -> Result<(), VaultCryptoError> {
        let bytes = s.as_bytes();
        let len_u16 = u16::try_from(bytes.len())
            .map_err(|_| VaultCryptoError::CorruptedOrUnsupportedParameters)?;
        buf.extend_from_slice(&len_u16.to_be_bytes());
        buf.extend_from_slice(bytes);
        Ok(())
    }

    /// Serializa o domínio de AAD validando estritamente que nenhum campo textual exceda `u16::MAX`.
    pub fn try_to_canonical_bytes(&self) -> Result<Vec<u8>, VaultCryptoError> {
        let mut buf = Vec::with_capacity(64);
        buf.extend_from_slice(&Self::MAGIC);
        buf.extend_from_slice(&Self::FORMAT_VERSION.to_be_bytes());

        match self {
            AadDomain::DekWrap {
                app_id,
                kdf_metadata_hash,
            } => {
                buf.push(0x01);
                Self::push_length_prefixed_str(&mut buf, app_id)?;
                buf.extend_from_slice(kdf_metadata_hash);
            }
            AadDomain::WalletMnemonic { vault_id, target } => {
                buf.push(0x02);
                Self::push_length_prefixed_str(&mut buf, vault_id)?;
                buf.push(*target as u8);
            }
            AadDomain::UserProfile {
                profile_id,
                vault_instance_id,
            } => {
                buf.push(0x03);
                buf.extend_from_slice(&profile_id.to_be_bytes());
                Self::push_length_prefixed_str(&mut buf, vault_instance_id)?;
            }
            AadDomain::SsiRootSecret { ssi_vault_id } => {
                buf.push(0x04);
                Self::push_length_prefixed_str(&mut buf, ssi_vault_id)?;
            }
            AadDomain::SsiCredential { credential_id } => {
                buf.push(0x05);
                Self::push_length_prefixed_str(&mut buf, credential_id)?;
            }
            AadDomain::BackupPayload { timestamp } => {
                buf.push(0x06);
                buf.extend_from_slice(&timestamp.to_be_bytes());
            }
            AadDomain::WalletPii {
                creation_id,
                derivation_path,
            } => {
                buf.push(0x07);
                Self::push_length_prefixed_str(&mut buf, creation_id)?;
                Self::push_length_prefixed_str(&mut buf, derivation_path)?;
            }
            AadDomain::StorageWrappedFek { object_id } => {
                buf.push(0x11);
                Self::push_length_prefixed_str(&mut buf, object_id)?;
            }
            AadDomain::StorageWrappedSmkByDek { vault_id } => {
                buf.push(0x12);
                Self::push_length_prefixed_str(&mut buf, vault_id)?;
            }
            AadDomain::StorageProviderCredentials { vault_id, provider } => {
                buf.push(0x13);
                Self::push_length_prefixed_str(&mut buf, vault_id)?;
                Self::push_length_prefixed_str(&mut buf, provider)?;
            }
        }
        Ok(buf)
    }

    pub fn to_canonical_bytes(&self) -> Vec<u8> {
        self.try_to_canonical_bytes()
            .expect("AAD domain identifier length exceeds u16::MAX (65535 bytes)")
    }
}

// ----------------------------------------------------------------------
// Subchaves por Domínio via HKDF-SHA256 (RFC 5869)
// ----------------------------------------------------------------------

pub struct Subkeys;

impl Subkeys {
    pub const WALLETS_INFO: &'static [u8] = b"DEVOS/WALLETS/V2";
    pub const IDENTITY_INFO: &'static [u8] = b"DEVOS/IDENTITY/V2";
    pub const SSI_INFO: &'static [u8] = b"DEVOS/SSI/V2";
    pub const BACKUP_INFO: &'static [u8] = b"DEVOS/BACKUP/V2";
    pub const STORAGE_WRAP_INFO: &'static [u8] = b"DEVOS/STORAGE_WRAP/V2";

    /// Deriva uma subchave de 256 bits a partir da Master DEK utilizando HKDF-SHA256.
    /// Protege o PRK e o OKM intermediários com `Zeroizing` contra unwind/vazamento na stack.
    pub fn derive_subkey(master_dek: &[u8; 32], info: &[u8]) -> Zeroizing<[u8; 32]> {
        let salt = [0u8; 32]; // RFC 5869 §2.2 default zero salt
        let mut extractor =
            <HmacSha256 as hmac::Mac>::new_from_slice(&salt).expect("Valid HMAC key");
        extractor.update(master_dek);
        let prk = Zeroizing::new(extractor.finalize().into_bytes());

        let mut expander = <HmacSha256 as hmac::Mac>::new_from_slice(&prk).expect("Valid PRK");
        drop(prk);
        expander.update(info);
        expander.update(&[0x01]);
        let okm = Zeroizing::new(expander.finalize().into_bytes());

        let mut subkey = Zeroizing::new([0u8; 32]);
        subkey.copy_from_slice(&okm[0..32]);
        drop(okm);
        subkey
    }

    pub fn derive_wallets_key(master_dek: &[u8; 32]) -> Zeroizing<[u8; 32]> {
        Self::derive_subkey(master_dek, Self::WALLETS_INFO)
    }

    pub fn derive_identity_key(master_dek: &[u8; 32]) -> Zeroizing<[u8; 32]> {
        Self::derive_subkey(master_dek, Self::IDENTITY_INFO)
    }

    pub fn derive_ssi_key(master_dek: &[u8; 32]) -> Zeroizing<[u8; 32]> {
        Self::derive_subkey(master_dek, Self::SSI_INFO)
    }

    pub fn derive_backup_key(master_dek: &[u8; 32]) -> Zeroizing<[u8; 32]> {
        Self::derive_subkey(master_dek, Self::BACKUP_INFO)
    }

    /// Deriva a chave `storage_wrap_key` (exclusiva para embrulhar localmente a `SMK` sob domínio AAD `0x12`).
    pub fn derive_storage_wrap_key(master_dek: &[u8; 32]) -> Zeroizing<[u8; 32]> {
        Self::derive_subkey(master_dek, Self::STORAGE_WRAP_INFO)
    }
}

/// Hierarquia criptográfica isolada da Storage Master Key (`SMK`, 256 bits CSPRNG).
///
/// A `SMK` é 100% independente da `DEK` de carteiras/DIDs: nenhuma subchave derivada da `SMK`
/// permite acessar `wallets_key`, `identity_key`, `ssi_key` ou `backup_key`.
pub struct SmkSubkeys;

impl SmkSubkeys {
    pub const STORAGE_DATA_INFO: &'static [u8] = b"DEVOS/STORAGE_DATA/V2";
    pub const STORAGE_DB_INFO: &'static [u8] = b"DEVOS/STORAGE_DB/V2";
    pub const STORAGE_MANIFEST_INFO: &'static [u8] = b"DEVOS/STORAGE_MANIFEST/V2";

    /// Gera uma nova `SMK` criptograficamente segura de 256 bits via `OsRng`.
    pub fn generate_smk() -> Result<Zeroizing<[u8; 32]>, VaultCryptoError> {
        VaultCrypto::generate_dek()
    }

    pub fn derive_storage_key(smk: &[u8; 32]) -> Zeroizing<[u8; 32]> {
        Subkeys::derive_subkey(smk, Self::STORAGE_DATA_INFO)
    }

    pub fn derive_storage_db_key(smk: &[u8; 32]) -> Zeroizing<[u8; 32]> {
        Subkeys::derive_subkey(smk, Self::STORAGE_DB_INFO)
    }

    pub fn derive_storage_manifest_key(smk: &[u8; 32]) -> Zeroizing<[u8; 32]> {
        Subkeys::derive_subkey(smk, Self::STORAGE_MANIFEST_INFO)
    }
}

// ----------------------------------------------------------------------
// Implementação Criptográfica Central
// ----------------------------------------------------------------------

pub struct VaultCrypto;

impl VaultCrypto {
    // --------------------------------------------------------------
    // Validação de entradas
    // --------------------------------------------------------------

    pub(crate) fn validate_password_size(password: &str) -> Result<(), VaultCryptoError> {
        if password.trim().is_empty()
            || password.len() > MAX_PASSWORD_BYTES
            || password.chars().count() > MAX_PASSWORD_CHARS
        {
            return Err(VaultCryptoError::EncryptionFailed(
                "Password is empty or exceeds the supported size limit.".to_string(),
            ));
        }
        Ok(())
    }

    pub(crate) fn validate_app_id(app_id: &str) -> Result<(), VaultCryptoError> {
        if app_id.trim().is_empty() || app_id.len() > u16::MAX as usize {
            return Err(VaultCryptoError::CorruptedOrUnsupportedParameters);
        }
        Ok(())
    }

    fn validate_ciphertext_hex_length(hex_length: usize) -> Result<(), VaultCryptoError> {
        let minimum_hex_length = GCM_TAG_BYTES * 2;
        if hex_length < minimum_hex_length
            || hex_length > MAX_CIPHERTEXT_HEX_CHARS
            || !hex_length.is_multiple_of(2)
        {
            return Err(VaultCryptoError::DecryptionFailed);
        }
        Ok(())
    }

    fn validate_envelope_metadata(envelope: &EncryptedEnvelope) -> Result<(), VaultCryptoError> {
        if envelope.version != ENVELOPE_VERSION_V1
            || envelope.kdf != KDF_NAME
            || envelope.cipher != CIPHER_NAME
        {
            return Err(VaultCryptoError::DecryptionFailed);
        }
        Ok(())
    }

    // --------------------------------------------------------------
    // Métodos Normativos V2 (KEK / DEK / AAD)
    // --------------------------------------------------------------

    /// Gera uma DEK criptograficamente segura de 256 bits usando CSPRNG do sistema operacional (OsRng).
    pub fn generate_dek() -> Result<Zeroizing<[u8; 32]>, VaultCryptoError> {
        let mut dek = Zeroizing::new([0u8; KEY_BYTES]);
        OsRng.try_fill_bytes(&mut *dek).map_err(|e| {
            VaultCryptoError::EntropyFailed(format!("Falha no CSPRNG do SO: {}", e))
        })?;
        Ok(dek)
    }

    /// Deriva a KEK de 256 bits a partir da senha mestre utilizando Argon2id com o perfil homologado.
    pub fn derive_kek(
        password: &str,
        salt: &[u8; 16],
    ) -> Result<Zeroizing<[u8; 32]>, VaultCryptoError> {
        Self::validate_password_size(password)?;
        let params = Params::new(
            KdfProfile::MEMORY_KIB,
            KdfProfile::ITERATIONS,
            KdfProfile::PARALLELISM,
            Some(KEY_BYTES),
        )
        .map_err(|_| VaultCryptoError::CorruptedOrUnsupportedParameters)?;

        let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
        let mut kek = Zeroizing::new([0u8; KEY_BYTES]);
        argon2
            .hash_password_into(password.as_bytes(), salt, &mut *kek)
            .map_err(|_| {
                VaultCryptoError::EncryptionFailed("Argon2id key derivation failed.".to_string())
            })?;
        Ok(kek)
    }

    /// Calcula o hash SHA-256 canônico (com prefixo de comprimento nos campos variáveis)
    /// dos metadados da KDF para injeção no AAD do Wrapped DEK.
    pub fn compute_kdf_metadata_hash(
        profile: &str,
        algorithm: &str,
        version: u32,
        salt: &[u8; 16],
        memory_kib: u32,
        iterations: u32,
        parallelism: u32,
        cipher: &str,
        envelope_version: u32,
    ) -> [u8; 32] {
        let mut hasher = Sha256::new();
        hasher.update((profile.len() as u32).to_be_bytes());
        hasher.update(profile.as_bytes());
        hasher.update((algorithm.len() as u32).to_be_bytes());
        hasher.update(algorithm.as_bytes());
        hasher.update(version.to_be_bytes());
        hasher.update(salt);
        hasher.update(memory_kib.to_be_bytes());
        hasher.update(iterations.to_be_bytes());
        hasher.update(parallelism.to_be_bytes());
        hasher.update((cipher.len() as u32).to_be_bytes());
        hasher.update(cipher.as_bytes());
        hasher.update(envelope_version.to_be_bytes());
        let result = hasher.finalize();
        let mut hash = [0u8; 32];
        hash.copy_from_slice(&result);
        hash
    }

    /// Envolve a DEK com a KEK utilizando AES-256-GCM + AAD Canônico com hash dos parâmetros da KDF.
    pub fn wrap_dek(
        kek: &[u8; 32],
        dek: &[u8; 32],
        salt: &[u8; 16],
        app_id: &str,
    ) -> Result<WrappedDekEnvelope, VaultCryptoError> {
        Self::validate_app_id(app_id)?;

        let mut nonce = [0u8; NONCE_BYTES];
        OsRng.try_fill_bytes(&mut nonce).map_err(|e| {
            VaultCryptoError::EntropyFailed(format!("Falha no CSPRNG ao gerar nonce: {}", e))
        })?;

        let kdf_hash = Self::compute_kdf_metadata_hash(
            KdfProfile::PROFILE_NAME,
            KdfProfile::ALGORITHM,
            KdfProfile::VERSION,
            salt,
            KdfProfile::MEMORY_KIB,
            KdfProfile::ITERATIONS,
            KdfProfile::PARALLELISM,
            CIPHER_NAME,
            ENVELOPE_VERSION_V2,
        );

        let aad = AadDomain::DekWrap {
            app_id,
            kdf_metadata_hash: kdf_hash,
        }
        .try_to_canonical_bytes()?;

        let cipher = Aes256Gcm::new_from_slice(kek).map_err(|_| {
            VaultCryptoError::EncryptionFailed("AES-256-GCM init failed".to_string())
        })?;

        let ciphertext = cipher
            .encrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: dek,
                    aad: &aad,
                },
            )
            .map_err(|_| {
                VaultCryptoError::EncryptionFailed("AES-256-GCM wrap failed".to_string())
            })?;

        Ok(WrappedDekEnvelope {
            version: ENVELOPE_VERSION_V2,
            kdf_profile: KdfProfile::PROFILE_NAME.to_string(),
            kdf_algorithm: KdfProfile::ALGORITHM.to_string(),
            kdf_version: KdfProfile::VERSION,
            kdf_salt_hex: hex::encode(salt),
            memory_kib: KdfProfile::MEMORY_KIB,
            iterations: KdfProfile::ITERATIONS,
            parallelism: KdfProfile::PARALLELISM,
            cipher: CIPHER_NAME.to_string(),
            nonce_hex: hex::encode(nonce),
            wrapped_dek_hex: hex::encode(ciphertext),
        })
    }

    /// Desenvolve a DEK validando estritamente os parâmetros do envelope ANTES de qualquer cálculo.
    pub fn unwrap_dek(
        kek: &[u8; 32],
        env: &WrappedDekEnvelope,
        app_id: &str,
    ) -> Result<Zeroizing<[u8; 32]>, VaultCryptoError> {
        Self::validate_app_id(app_id)?;
        let (salt, nonce, ciphertext) = KdfProfile::validate_and_decode(env)?;
        Self::unwrap_dek_prevalidated(kek, env, &salt, &nonce, &ciphertext, app_id)
    }

    /// Desenvolve a DEK in-place sobre `Zeroizing<[u8; 32]>` na stack (sem alocar plaintext no heap)
    /// reutilizando parâmetros já decodificados por `KdfProfile::validate_and_decode`.
    pub(crate) fn unwrap_dek_prevalidated(
        kek: &[u8; 32],
        env: &WrappedDekEnvelope,
        salt: &[u8; 16],
        nonce: &[u8; 12],
        ciphertext: &[u8],
        app_id: &str,
    ) -> Result<Zeroizing<[u8; 32]>, VaultCryptoError> {
        if ciphertext.len() != KdfProfile::WRAPPED_DEK_LEN {
            return Err(VaultCryptoError::CorruptedOrUnsupportedParameters);
        }

        let kdf_hash = Self::compute_kdf_metadata_hash(
            &env.kdf_profile,
            &env.kdf_algorithm,
            env.kdf_version,
            salt,
            env.memory_kib,
            env.iterations,
            env.parallelism,
            &env.cipher,
            env.version,
        );

        let aad = AadDomain::DekWrap {
            app_id,
            kdf_metadata_hash: kdf_hash,
        }
        .try_to_canonical_bytes()?;

        let cipher =
            Aes256Gcm::new_from_slice(kek).map_err(|_| VaultCryptoError::DecryptionFailed)?;

        let (encrypted_key, tag_bytes) = ciphertext.split_at(KEY_BYTES);
        let mut dek = Zeroizing::new([0u8; KEY_BYTES]);
        dek.copy_from_slice(encrypted_key);

        cipher
            .decrypt_in_place_detached(
                Nonce::from_slice(nonce),
                &aad,
                &mut *dek,
                Tag::from_slice(tag_bytes),
            )
            .map_err(|_| {
                dek.zeroize();
                VaultCryptoError::DecryptionFailed
            })?;

        Ok(dek)
    }

    /// Cifra dados locais usando uma subchave simétrica de 256 bits e AAD canônico.
    pub fn encrypt_with_aead(
        key: &[u8; 32],
        plaintext: &[u8],
        aad: &[u8],
    ) -> Result<AeadEnvelope, VaultCryptoError> {
        if plaintext.len() > MAX_PLAINTEXT_BYTES {
            return Err(VaultCryptoError::EncryptionFailed(
                "Plaintext exceeds size limit".to_string(),
            ));
        }
        if aad.len() > MAX_AAD_BYTES {
            return Err(VaultCryptoError::EncryptionFailed(
                "AAD exceeds size limit".to_string(),
            ));
        }

        let mut nonce = [0u8; NONCE_BYTES];
        OsRng
            .try_fill_bytes(&mut nonce)
            .map_err(|e| VaultCryptoError::EntropyFailed(format!("Falha no CSPRNG: {}", e)))?;

        let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| {
            VaultCryptoError::EncryptionFailed("AES-256-GCM init failed".to_string())
        })?;

        let ciphertext = cipher
            .encrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: plaintext,
                    aad,
                },
            )
            .map_err(|_| {
                VaultCryptoError::EncryptionFailed("AES-256-GCM encryption failed".to_string())
            })?;

        Ok(AeadEnvelope {
            version: ENVELOPE_VERSION_V2,
            cipher: CIPHER_NAME.to_string(),
            nonce_hex: hex::encode(nonce),
            ciphertext_hex: hex::encode(ciphertext),
        })
    }

    /// Decifra dados locais in-place autenticando estritamente contra o AAD canônico.
    pub fn decrypt_with_aead(
        key: &[u8; 32],
        env: &AeadEnvelope,
        aad: &[u8],
    ) -> Result<Zeroizing<Vec<u8>>, VaultCryptoError> {
        if env.version != ENVELOPE_VERSION_V2
            || env.cipher != CIPHER_NAME
            || aad.len() > MAX_AAD_BYTES
        {
            return Err(VaultCryptoError::DecryptionFailed);
        }

        if env.nonce_hex.len() != NONCE_BYTES * 2 {
            return Err(VaultCryptoError::DecryptionFailed);
        }

        Self::validate_ciphertext_hex_length(env.ciphertext_hex.len())?;

        let mut nonce_bytes = [0u8; NONCE_BYTES];
        hex::decode_to_slice(&env.nonce_hex, &mut nonce_bytes)
            .map_err(|_| VaultCryptoError::DecryptionFailed)?;

        let mut buffer = Zeroizing::new(
            hex::decode(&env.ciphertext_hex).map_err(|_| VaultCryptoError::DecryptionFailed)?,
        );

        let cipher =
            Aes256Gcm::new_from_slice(key).map_err(|_| VaultCryptoError::DecryptionFailed)?;

        cipher
            .decrypt_in_place(Nonce::from_slice(&nonce_bytes), aad, &mut *buffer)
            .map_err(|_| VaultCryptoError::DecryptionFailed)?;

        Ok(buffer)
    }

    /// Cifra um payload de backup institucional utilizando a subchave de domínio DEVOS/BACKUP/V2 e AAD canônico.
    pub fn seal_backup_payload(
        dek: &[u8; 32],
        timestamp: i64,
        payload: &[u8],
    ) -> Result<AeadEnvelope, VaultCryptoError> {
        let subkey = Subkeys::derive_backup_key(dek);
        let aad = AadDomain::BackupPayload { timestamp }.to_canonical_bytes();
        Self::encrypt_with_aead(&subkey, payload, &aad)
    }

    /// Decifra um payload de backup institucional utilizando a subchave de domínio DEVOS/BACKUP/V2 e AAD canônico.
    pub fn unseal_backup_payload(
        dek: &[u8; 32],
        timestamp: i64,
        envelope: &AeadEnvelope,
    ) -> Result<Zeroizing<Vec<u8>>, VaultCryptoError> {
        let subkey = Subkeys::derive_backup_key(dek);
        let aad = AadDomain::BackupPayload { timestamp }.to_canonical_bytes();
        Self::decrypt_with_aead(&subkey, envelope, &aad)
    }

    /// Cifra metadados PII (`user_name`, `client_doc`) de uma carteira usando a subchave
    /// `DEVOS/WALLETS/V2` e AAD vinculado à chave lógica `(creation_id, derivation_path)`.
    pub fn seal_wallet_pii(
        dek: &[u8; 32],
        creation_id: &str,
        derivation_path: &str,
        user_name: &str,
        client_doc: Option<&str>,
    ) -> Result<AeadEnvelope, VaultCryptoError> {
        #[derive(Serialize)]
        struct WalletPiiPayload<'a> {
            user_name: &'a str,
            client_doc: Option<&'a str>,
        }

        let subkey = Subkeys::derive_wallets_key(dek);
        let aad = AadDomain::WalletPii {
            creation_id,
            derivation_path,
        }
        .try_to_canonical_bytes()?;
        let payload = Zeroizing::new(
            serde_json::to_vec(&WalletPiiPayload {
                user_name,
                client_doc,
            })
            .map_err(|e| VaultCryptoError::EncryptionFailed(e.to_string()))?,
        );
        Self::encrypt_with_aead(&subkey, &payload, &aad)
    }

    /// Decifra metadados PII (`user_name`, `client_doc`) de uma carteira validando estritamente
    /// o AAD vinculado a `(creation_id, derivation_path)`.
    pub fn unseal_wallet_pii(
        dek: &[u8; 32],
        creation_id: &str,
        derivation_path: &str,
        envelope: &AeadEnvelope,
    ) -> Result<(String, Option<String>), VaultCryptoError> {
        #[derive(Deserialize)]
        struct WalletPiiPayload {
            user_name: String,
            client_doc: Option<String>,
        }

        let subkey = Subkeys::derive_wallets_key(dek);
        let aad = AadDomain::WalletPii {
            creation_id,
            derivation_path,
        }
        .try_to_canonical_bytes()?;
        let plaintext = Self::decrypt_with_aead(&subkey, envelope, &aad)?;
        let parsed: WalletPiiPayload =
            serde_json::from_slice(&plaintext).map_err(|_| VaultCryptoError::DecryptionFailed)?;
        Ok((parsed.user_name, parsed.client_doc))
    }

    /// Embrulha a `SMK` (32 bytes) utilizando `storage_wrap_key = HKDF(dek, "DEVOS/STORAGE_WRAP/V2")`
    /// e domínio AAD canônico `0x12` vinculado a `vault_id`.
    pub fn wrap_smk_with_dek(
        dek: &[u8; 32],
        vault_id: &str,
        smk: &[u8; 32],
    ) -> Result<String, VaultCryptoError> {
        if vault_id.trim().is_empty() {
            return Err(VaultCryptoError::CorruptedOrUnsupportedParameters);
        }
        let wrap_key = Subkeys::derive_storage_wrap_key(dek);
        let aad = AadDomain::StorageWrappedSmkByDek { vault_id }.try_to_canonical_bytes()?;
        let envelope = Self::encrypt_with_aead(&wrap_key, smk, &aad)?;
        serde_json::to_string(&envelope)
            .map_err(|e| VaultCryptoError::SerializationError(e.to_string()))
    }

    /// Desencapsula a `SMK` (32 bytes) protegida por `storage_wrap_key` sob domínio AAD `0x12`.
    pub fn unwrap_smk_with_dek(
        dek: &[u8; 32],
        vault_id: &str,
        wrapped_smk_json: &str,
    ) -> Result<Zeroizing<[u8; 32]>, VaultCryptoError> {
        if vault_id.trim().is_empty() {
            return Err(VaultCryptoError::CorruptedOrUnsupportedParameters);
        }
        let envelope: AeadEnvelope = serde_json::from_str(wrapped_smk_json)
            .map_err(|_| VaultCryptoError::CorruptedOrUnsupportedParameters)?;
        let wrap_key = Subkeys::derive_storage_wrap_key(dek);
        let aad = AadDomain::StorageWrappedSmkByDek { vault_id }.try_to_canonical_bytes()?;
        let raw = Self::decrypt_with_aead(&wrap_key, &envelope, &aad)?;
        if raw.len() != KEY_BYTES {
            return Err(VaultCryptoError::DecryptionFailed);
        }
        let mut smk = Zeroizing::new([0u8; KEY_BYTES]);
        smk.copy_from_slice(&raw);
        Ok(smk)
    }

    // --------------------------------------------------------------
    // Métodos Legados V1 (Mantidos para Migração e Compatibilidade)
    // --------------------------------------------------------------

    pub fn encrypt(
        password: &str,
        plaintext: &[u8],
    ) -> Result<EncryptedEnvelope, VaultCryptoError> {
        Self::validate_password_size(password)?;

        if plaintext.len() > MAX_PLAINTEXT_BYTES {
            return Err(VaultCryptoError::EncryptionFailed(
                "Plaintext exceeds the supported size limit.".to_string(),
            ));
        }

        let mut salt = [0u8; SALT_BYTES];
        OsRng
            .try_fill_bytes(&mut salt)
            .map_err(|e| VaultCryptoError::EntropyFailed(format!("CSPRNG error: {}", e)))?;

        let mut nonce_bytes = [0u8; NONCE_BYTES];
        OsRng
            .try_fill_bytes(&mut nonce_bytes)
            .map_err(|e| VaultCryptoError::EntropyFailed(format!("CSPRNG error: {}", e)))?;

        let derived_key = Self::derive_kek(password, &salt)?;
        let cipher = Aes256Gcm::new_from_slice(&*derived_key).map_err(|_| {
            VaultCryptoError::EncryptionFailed("AES-256-GCM initialization failed.".to_string())
        })?;

        let nonce = Nonce::from_slice(&nonce_bytes);
        let ciphertext = cipher.encrypt(nonce, plaintext).map_err(|_| {
            VaultCryptoError::EncryptionFailed("AES-256-GCM encryption failed.".to_string())
        })?;

        Ok(EncryptedEnvelope {
            version: ENVELOPE_VERSION_V1,
            kdf: KDF_NAME.to_string(),
            cipher: CIPHER_NAME.to_string(),
            salt_hex: hex::encode(salt),
            nonce_hex: hex::encode(nonce_bytes),
            ciphertext_hex: hex::encode(ciphertext),
        })
    }

    pub fn decrypt(
        password: &str,
        envelope: &EncryptedEnvelope,
    ) -> Result<Zeroizing<Vec<u8>>, VaultCryptoError> {
        Self::validate_envelope_metadata(envelope)?;
        Self::validate_password_size(password).map_err(|_| VaultCryptoError::DecryptionFailed)?;

        if envelope.salt_hex.len() != SALT_BYTES * 2 || envelope.nonce_hex.len() != NONCE_BYTES * 2
        {
            return Err(VaultCryptoError::DecryptionFailed);
        }

        Self::validate_ciphertext_hex_length(envelope.ciphertext_hex.len())?;

        let mut salt = [0u8; SALT_BYTES];
        hex::decode_to_slice(&envelope.salt_hex, &mut salt)
            .map_err(|_| VaultCryptoError::DecryptionFailed)?;

        let mut nonce_bytes = [0u8; NONCE_BYTES];
        hex::decode_to_slice(&envelope.nonce_hex, &mut nonce_bytes)
            .map_err(|_| VaultCryptoError::DecryptionFailed)?;

        let mut buffer = Zeroizing::new(
            hex::decode(&envelope.ciphertext_hex)
                .map_err(|_| VaultCryptoError::DecryptionFailed)?,
        );

        if buffer.len() < GCM_TAG_BYTES || buffer.len() > MAX_CIPHERTEXT_BYTES {
            return Err(VaultCryptoError::DecryptionFailed);
        }

        let derived_key =
            Self::derive_kek(password, &salt).map_err(|_| VaultCryptoError::DecryptionFailed)?;

        let cipher = Aes256Gcm::new_from_slice(&*derived_key)
            .map_err(|_| VaultCryptoError::DecryptionFailed)?;

        let nonce = Nonce::from_slice(&nonce_bytes);
        cipher
            .decrypt_in_place(nonce, b"", &mut *buffer)
            .map_err(|_| VaultCryptoError::DecryptionFailed)?;

        Ok(buffer)
    }
}

// ----------------------------------------------------------------------
// Testes unitários (Fase 0 + Regressão de Auditoria)
// ----------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_kek_dek_lifecycle_and_aead_with_aad() {
        let password = "SuperMasterPasswordDevOS#2026";
        let app_id = "br.aspp.devos";
        let salt = [0x42u8; 16];

        // 1. Gera DEK aleatória e deriva KEK
        let dek = VaultCrypto::generate_dek().expect("DEK generation");
        let kek = VaultCrypto::derive_kek(password, &salt).expect("KEK derivation");

        // 2. Wrap da DEK com KEK + AAD
        let wrapped_env = VaultCrypto::wrap_dek(&kek, &dek, &salt, app_id).expect("Wrap DEK");
        assert_eq!(wrapped_env.version, 2);
        assert_eq!(wrapped_env.kdf_profile, KdfProfile::PROFILE_NAME);

        // 3. Unwrap da DEK e verificação de igualdade dos bytes
        let unwrapped_dek =
            VaultCrypto::unwrap_dek(&kek, &wrapped_env, app_id).expect("Unwrap DEK");
        assert_eq!(*dek, *unwrapped_dek);

        // 4. Derivação de subchaves HKDF
        let wallet_sub = Subkeys::derive_wallets_key(&unwrapped_dek);
        let identity_sub = Subkeys::derive_identity_key(&unwrapped_dek);
        assert_ne!(*wallet_sub, *identity_sub);

        // 5. Cifragem de mnemônica com subchave Wallets + AAD Canônico
        let mnemonic_payload = b"abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
        let aad = AadDomain::WalletMnemonic {
            vault_id: "dao_vault_123",
            target: WalletTargetTag::Dao,
        }
        .to_canonical_bytes();

        let aead_env = VaultCrypto::encrypt_with_aead(&wallet_sub, mnemonic_payload, &aad)
            .expect("AEAD encrypt");
        assert_eq!(aead_env.version, 2);

        // 6. Decifragem com AAD correto
        let decrypted =
            VaultCrypto::decrypt_with_aead(&wallet_sub, &aead_env, &aad).expect("AEAD decrypt");
        assert_eq!(decrypted.as_slice(), mnemonic_payload);

        // 7. Rejeição com AAD adulterado (ex: trocando de DAO para CLIENT)
        let tampered_aad = AadDomain::WalletMnemonic {
            vault_id: "dao_vault_123",
            target: WalletTargetTag::Client,
        }
        .to_canonical_bytes();
        let fail_result = VaultCrypto::decrypt_with_aead(&wallet_sub, &aead_env, &tampered_aad);
        assert!(fail_result.is_err(), "AAD adulterado DEVE falhar");
    }

    #[test]
    fn test_kdf_profile_rejects_zeroed_or_corrupted_parameters_before_argon2() {
        let mut env = WrappedDekEnvelope {
            version: 2,
            kdf_profile: KdfProfile::PROFILE_NAME.to_string(),
            kdf_algorithm: KdfProfile::ALGORITHM.to_string(),
            kdf_version: KdfProfile::VERSION,
            kdf_salt_hex: "00".repeat(16),
            memory_kib: 65536,
            iterations: 3,
            parallelism: 1,
            cipher: "AES-256-GCM".to_string(),
            nonce_hex: "00".repeat(12),
            wrapped_dek_hex: "00".repeat(48),
        };

        // Base válida decodifica
        assert!(KdfProfile::validate_and_decode(&env).is_ok());

        // Rejeita memória zerada
        env.memory_kib = 0;
        assert!(matches!(
            KdfProfile::validate_and_decode(&env),
            Err(VaultCryptoError::CorruptedOrUnsupportedParameters)
        ));

        // Rejeita iterações zeradas
        env.memory_kib = 65536;
        env.iterations = 0;
        assert!(matches!(
            KdfProfile::validate_and_decode(&env),
            Err(VaultCryptoError::CorruptedOrUnsupportedParameters)
        ));

        // Rejeita paralelismo zerado
        env.iterations = 3;
        env.parallelism = 0;
        assert!(matches!(
            KdfProfile::validate_and_decode(&env),
            Err(VaultCryptoError::CorruptedOrUnsupportedParameters)
        ));

        // Rejeita hex inválido (caracteres não-hex)
        env.parallelism = 1;
        env.kdf_salt_hex = "ZZ".repeat(16);
        assert!(matches!(
            KdfProfile::validate_and_decode(&env),
            Err(VaultCryptoError::CorruptedOrUnsupportedParameters)
        ));
    }

    #[test]
    fn test_unwrap_dek_rejects_wrong_kek_or_tampered_aad() {
        let app_id = "br.aspp.devos";
        let salt = [0x55u8; 16];
        let dek = VaultCrypto::generate_dek().unwrap();
        let kek = VaultCrypto::derive_kek("Password123", &salt).unwrap();
        let wrong_kek = VaultCrypto::derive_kek("WrongPassword456", &salt).unwrap();

        let wrapped = VaultCrypto::wrap_dek(&kek, &dek, &salt, app_id).unwrap();

        // KEK errada falha
        assert!(VaultCrypto::unwrap_dek(&wrong_kek, &wrapped, app_id).is_err());

        // App ID adulterado falha
        assert!(VaultCrypto::unwrap_dek(&kek, &wrapped, "br.aspp.attacker").is_err());
    }

    // --------------------------------------------------------------
    // Testes de regressão V1 legados
    // --------------------------------------------------------------

    fn make_invalid_envelope_v1() -> EncryptedEnvelope {
        EncryptedEnvelope {
            version: ENVELOPE_VERSION_V1,
            kdf: KDF_NAME.to_string(),
            cipher: CIPHER_NAME.to_string(),
            salt_hex: "00".repeat(SALT_BYTES),
            nonce_hex: "00".repeat(NONCE_BYTES),
            ciphertext_hex: "00".repeat(GCM_TAG_BYTES),
        }
    }

    #[test]
    fn test_vault_v1_encrypt_decrypt_success() {
        let secret = b"sensitive_wallet_seed";
        let password = "SuperMasterPasswordDevOS#2026";
        let envelope = VaultCrypto::encrypt(password, secret).expect("Encryption V1");
        assert_eq!(envelope.version, ENVELOPE_VERSION_V1);
        let decrypted = VaultCrypto::decrypt(password, &envelope).expect("Decryption V1");
        assert_eq!(decrypted.as_slice(), secret);
    }

    #[test]
    fn test_vault_v1_rejects_incorrect_password() {
        let secret = b"sensitive_wallet_seed";
        let password = "CorrectPassword123";
        let wrong_password = "WrongPassword456";
        let envelope = VaultCrypto::encrypt(password, secret).expect("Encryption V1");
        let result = VaultCrypto::decrypt(wrong_password, &envelope);
        assert!(result.is_err());
    }

    #[test]
    fn test_vault_v1_rejects_tampered_ciphertext() {
        let secret = b"sensitive_wallet_seed";
        let password = "CorrectPassword123";
        let mut envelope = VaultCrypto::encrypt(password, secret).expect("Encryption V1");
        let mut tampered = hex::decode(&envelope.ciphertext_hex).unwrap();
        let last = tampered.len() - 1;
        tampered[last] ^= 0xFF;
        envelope.ciphertext_hex = hex::encode(tampered);
        let result = VaultCrypto::decrypt(password, &envelope);
        assert!(result.is_err());
    }

    #[test]
    fn test_vault_v1_rejects_unsupported_version() {
        let mut envelope = make_invalid_envelope_v1();
        envelope.version = ENVELOPE_VERSION_V1 + 99;
        let result = VaultCrypto::decrypt("CorrectPassword123", &envelope);
        assert!(matches!(result, Err(VaultCryptoError::DecryptionFailed)));
    }

    #[test]
    fn test_argon2id_v2_profile1_benchmark_and_spec_conformance() {
        use std::time::Instant;

        assert_eq!(KdfProfile::PROFILE_NAME, "Argon2idV2Profile1");
        assert_eq!(KdfProfile::ALGORITHM, "Argon2id");
        assert_eq!(KdfProfile::VERSION, 0x13);
        assert_eq!(KdfProfile::MEMORY_KIB, 65536); // 64 MiB
        assert_eq!(KdfProfile::ITERATIONS, 3);
        assert_eq!(KdfProfile::PARALLELISM, 1);
        assert_eq!(KdfProfile::SALT_LEN, 16);
        assert_eq!(KdfProfile::NONCE_LEN, 12);
        assert_eq!(KdfProfile::WRAPPED_DEK_LEN, 48);

        let password = "CorrectMasterPassword123!";
        let salt = [0x5au8; 16];

        let start = Instant::now();
        let kek = VaultCrypto::derive_kek(password, &salt).expect("Argon2id derivation");
        let elapsed = start.elapsed();

        assert_eq!(kek.len(), 32);
        println!(
            "Argon2idV2Profile1 Benchmark: m={} KiB, t={}, p={} -> Elapsed: {:?}",
            KdfProfile::MEMORY_KIB,
            KdfProfile::ITERATIONS,
            KdfProfile::PARALLELISM,
            elapsed
        );
        // Garante que o tempo de execução é institucionalmente razoável (< 15s em debug não-otimizado, ~150-250ms em release)
        assert!(
            elapsed.as_secs() < 15,
            "Argon2id derivation took too long: {:?}",
            elapsed
        );
    }

    #[test]
    fn test_cross_domain_hkdf_cryptographic_isolation() {
        let master_dek = [0x77u8; 32];
        let wallets_key = Subkeys::derive_wallets_key(&master_dek);
        let identity_key = Subkeys::derive_identity_key(&master_dek);
        let ssi_key = Subkeys::derive_ssi_key(&master_dek);
        let backup_key = Subkeys::derive_backup_key(&master_dek);

        // Todas as subchaves devem ser mutuamente exclusivas e distintas de 256 bits
        assert_ne!(*wallets_key, *identity_key);
        assert_ne!(*wallets_key, *ssi_key);
        assert_ne!(*wallets_key, *backup_key);
        assert_ne!(*identity_key, *ssi_key);
        assert_ne!(*identity_key, *backup_key);
        assert_ne!(*ssi_key, *backup_key);
        assert_ne!(*wallets_key, master_dek);

        // Um envelope cifrado sob DEVOS/BACKUP/V2 não pode ser decifrado sob nenhuma outra subchave
        let payload = b"devos-institutional-backup-manifest-payload";
        let timestamp = 1732100000i64;
        let backup_env = VaultCrypto::seal_backup_payload(&master_dek, timestamp, payload).unwrap();

        // 1. Decifra com a subchave correta DEVOS/BACKUP/V2
        let decrypted =
            VaultCrypto::unseal_backup_payload(&master_dek, timestamp, &backup_env).unwrap();
        assert_eq!(decrypted.as_slice(), payload);

        // 2. Falha com AAD divergente (timestamp divergente)
        let aad_fail = VaultCrypto::unseal_backup_payload(&master_dek, timestamp + 1, &backup_env);
        assert!(
            aad_fail.is_err(),
            "Decifragem com AAD divergente deve ser rejeitada"
        );

        // 3. Falha se tentado decifrar com subchave de outro domínio (ex: Wallets, SSI, Identity)
        let aad = AadDomain::BackupPayload { timestamp }.to_canonical_bytes();
        let fail_wallets = VaultCrypto::decrypt_with_aead(&wallets_key, &backup_env, &aad);
        assert!(
            fail_wallets.is_err(),
            "Subchave DEVOS/WALLETS/V2 não pode decifrar backup"
        );

        let fail_ssi = VaultCrypto::decrypt_with_aead(&ssi_key, &backup_env, &aad);
        assert!(
            fail_ssi.is_err(),
            "Subchave DEVOS/SSI/V2 não pode decifrar backup"
        );

        let fail_identity = VaultCrypto::decrypt_with_aead(&identity_key, &backup_env, &aad);
        assert!(
            fail_identity.is_err(),
            "Subchave DEVOS/IDENTITY/V2 não pode decifrar backup"
        );
    }

    #[test]
    fn test_rejects_empty_password_empty_app_id_and_invalid_kdf_hex_lengths() {
        let salt = [0x11u8; 16];
        assert!(VaultCrypto::derive_kek("", &salt).is_err());
        assert!(VaultCrypto::encrypt("", b"secret").is_err());

        let valid_env = VaultCrypto::encrypt("ValidPassword123!", b"secret").unwrap();
        assert!(VaultCrypto::decrypt("", &valid_env).is_err());

        let dek = VaultCrypto::generate_dek().unwrap();
        let kek = VaultCrypto::derive_kek("ValidPassword123!", &salt).unwrap();
        assert!(VaultCrypto::wrap_dek(&kek, &dek, &salt, "").is_err());
        assert!(VaultCrypto::wrap_dek(&kek, &dek, &salt, "   ").is_err());

        let wrapped = VaultCrypto::wrap_dek(&kek, &dek, &salt, "br.aspp.devos").unwrap();
        assert!(VaultCrypto::unwrap_dek(&kek, &wrapped, "").is_err());

        let mut bad_hex_len = wrapped.clone();
        bad_hex_len.kdf_salt_hex = "00".repeat(17);
        assert!(matches!(
            KdfProfile::validate_and_decode(&bad_hex_len),
            Err(VaultCryptoError::CorruptedOrUnsupportedParameters)
        ));
    }

    // --------------------------------------------------------------
    // Testes de Regressão da Auditoria AppSec
    // --------------------------------------------------------------

    #[test]
    fn test_aad_domain_rejects_identifier_exceeding_u16_max_without_silent_truncation() {
        let oversized_id = "a".repeat((u16::MAX as usize) + 1);
        let domain = AadDomain::SsiCredential {
            credential_id: &oversized_id,
        };

        assert!(matches!(
            domain.try_to_canonical_bytes(),
            Err(VaultCryptoError::CorruptedOrUnsupportedParameters)
        ));
    }

    #[test]
    fn test_aead_rejects_oversized_aad_payload() {
        let key = [0x11u8; 32];
        let oversized_aad = vec![0xAAu8; (256 * 1024) + 1];

        assert!(matches!(
            VaultCrypto::encrypt_with_aead(&key, b"secret", &oversized_aad),
            Err(VaultCryptoError::EncryptionFailed(_))
        ));
    }

    #[test]
    fn test_kdf_metadata_hash_prevents_boundary_collision_between_variable_fields() {
        let salt = [0x33u8; 16];
        let h1 = VaultCrypto::compute_kdf_metadata_hash(
            "Argon2idV2Profile1",
            "Argon2id",
            0x13,
            &salt,
            65536,
            3,
            1,
            "AES-256-GCM",
            2,
        );
        let h2 = VaultCrypto::compute_kdf_metadata_hash(
            "Argon2idV2",
            "Profile1Argon2id",
            0x13,
            &salt,
            65536,
            3,
            1,
            "AES-256-GCM",
            2,
        );
        assert_ne!(
            h1, h2,
            "Campos de tamanho variável com fronteiras deslocadas NÃO podem colidir no hash de metadados"
        );
    }
}
