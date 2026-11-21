use bip39::{Language, Mnemonic};
use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, Zeroizing};

/// Limite máximo defensivo de bytes para uma frase mnemônica BIP-39 (24 palavras + espaços).
const MAX_MNEMONIC_BYTES: usize = 512;

/// Limite máximo defensivo para passphrase BIP-39 contra DoS em PBKDF2.
const MAX_PASSPHRASE_BYTES: usize = 1024;

#[derive(Debug, thiserror::Error)]
pub enum MnemonicError {
    #[error("Invalid word count: {0}. Supported: 12 or 24")]
    InvalidWordCount(usize),
    #[error("Mnemonic parse error: {0}")]
    ParseError(String),
}

/// Geração e validação de frases mnemônicas BIP-39 com entropia criptograficamente segura.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MnemonicService;

impl MnemonicService {
    /// Faz o parse seguro da mnemônica priorizando `parse_in` (zero-copy na slice original)
    /// quando a frase já está em ASCII minúsculo canônico com espaços simples, evitando que
    /// `parse_in_normalized` aloque uma `String` não-zeroizada na heap desnecessariamente.
    fn parse_secure(phrase: &str) -> Result<Mnemonic, MnemonicError> {
        let trimmed = phrase.trim();
        if trimmed.is_empty() || trimmed.len() > MAX_MNEMONIC_BYTES {
            return Err(MnemonicError::ParseError(
                "Mnemonic length out of allowed bounds".to_string(),
            ));
        }

        let is_canonical_ascii = trimmed
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b == b' ')
            && !trimmed.as_bytes().windows(2).any(|w| w == b"  ");

        if is_canonical_ascii {
            Mnemonic::parse_in(Language::English, trimmed)
                .map_err(|e| MnemonicError::ParseError(e.to_string()))
        } else {
            Mnemonic::parse_in_normalized(Language::English, trimmed)
                .map_err(|e| MnemonicError::ParseError(e.to_string()))
        }
    }

    /// Gera uma nova mnemônica BIP-39 em inglês com 12 ou 24 palavras,
    /// zeroizando a estrutura interna de entropia antes de retornar.
    pub fn generate(word_count: usize) -> Result<String, MnemonicError> {
        if word_count != 12 && word_count != 24 {
            return Err(MnemonicError::InvalidWordCount(word_count));
        }

        let mut mnemonic = Mnemonic::generate_in(Language::English, word_count)
            .map_err(|e| MnemonicError::ParseError(e.to_string()))?;
        let phrase = mnemonic.to_string();
        mnemonic.zeroize();
        Ok(phrase)
    }

    /// Gera uma nova mnemônica BIP-39 encapsulada diretamente em `Zeroizing<String>`.
    pub fn generate_zeroizing(word_count: usize) -> Result<Zeroizing<String>, MnemonicError> {
        Self::generate(word_count).map(Zeroizing::new)
    }

    /// Valida uma frase mnemônica existente zeroizando a estrutura temporária de parse.
    pub fn validate(phrase: &str) -> bool {
        match Self::parse_secure(phrase) {
            Ok(mut mnemonic) => {
                mnemonic.zeroize();
                true
            }
            Err(_) => false,
        }
    }

    /// Deriva a seed binária de 64 bytes a partir da frase mnemônica e passphrase opcional,
    /// garantindo a limpeza segura da memória (tanto da struct `Mnemonic` quanto do buffer temporário).
    pub fn to_seed(phrase: &str, passphrase: &str) -> Result<Zeroizing<[u8; 64]>, MnemonicError> {
        if passphrase.len() > MAX_PASSPHRASE_BYTES {
            return Err(MnemonicError::ParseError(
                "Passphrase exceeds maximum allowed length".to_string(),
            ));
        }

        let mut mnemonic = Self::parse_secure(phrase)?;

        let mut raw_seed = mnemonic.to_seed(passphrase);
        mnemonic.zeroize();

        let mut seed_bytes = Zeroizing::new([0u8; 64]);
        seed_bytes.copy_from_slice(&raw_seed);
        raw_seed.zeroize();

        Ok(seed_bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generate_12_and_24_words() {
        let m12 = MnemonicService::generate(12).expect("deve gerar 12 palavras");
        assert_eq!(m12.split_whitespace().count(), 12);
        assert!(MnemonicService::validate(&m12));

        let m24 = MnemonicService::generate(24).expect("deve gerar 24 palavras");
        assert_eq!(m24.split_whitespace().count(), 24);
        assert!(MnemonicService::validate(&m24));
    }

    #[test]
    fn test_reject_invalid_word_count() {
        let err = MnemonicService::generate(15);
        assert!(err.is_err());
    }

    #[test]
    fn test_reject_invalid_mnemonic() {
        assert!(!MnemonicService::validate(
            "invalid word phrase that is not real bip39 checksum"
        ));
    }

    #[test]
    fn test_reject_oversized_mnemonic_and_passphrase_dos() {
        let huge_phrase = "abandon ".repeat(200);
        assert!(!MnemonicService::validate(&huge_phrase));
        assert!(MnemonicService::to_seed(&huge_phrase, "").is_err());

        let valid_phrase = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
        let huge_passphrase = "a".repeat(MAX_PASSPHRASE_BYTES + 1);
        assert!(MnemonicService::to_seed(valid_phrase, &huge_passphrase).is_err());
    }

    #[test]
    fn test_validate_and_to_seed_accept_non_canonical_whitespace() {
        let dirty = "  abandon   abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about \n";
        assert!(MnemonicService::validate(dirty));
        let seed_dirty = MnemonicService::to_seed(dirty, "").expect("deve derivar seed");
        let canonical = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
        let seed_clean = MnemonicService::to_seed(canonical, "").expect("deve derivar seed");
        assert_eq!(*seed_dirty, *seed_clean);
    }
}
