use bip39::{Language, Mnemonic};
use zeroize::{Zeroize, Zeroizing};

/// Limite defensivo de bytes para uma frase mnemônica BIP-39 (24 palavras + espaços).
const MAX_MNEMONIC_BYTES: usize = 512;

/// Limite defensivo de entrada para a passphrase BIP-39.
const MAX_PASSPHRASE_BYTES: usize = 1024;

#[derive(Debug, thiserror::Error)]
pub enum MnemonicError {
    #[error("Invalid word count: {0}. Supported: 12 or 24")]
    InvalidWordCount(usize),
    #[error("Input length out of allowed bounds")]
    InputOutOfBounds,
    #[error("Mnemonic must contain ASCII characters only")]
    NonAscii,
    #[error("Invalid BIP-39 mnemonic")]
    Invalid,
    #[error("Entropy generation failed")]
    Generation,
}

/// Geração e validação de frases mnemônicas BIP-39 (inglês) com entropia criptograficamente segura.
pub struct MnemonicService;

impl MnemonicService {
    /// Normaliza a frase (trim, espaços simples e ASCII minúsculo) diretamente em um buffer
    /// `Zeroizing<String>` com capacidade pré-alocada, evitando realocações e cópias residuais
    /// não-zeroizadas na heap (como ocorre em `Mnemonic::parse_in_normalized`).
    fn normalize(phrase: &str) -> Result<Zeroizing<String>, MnemonicError> {
        let trimmed = phrase.trim();
        if trimmed.is_empty() || trimmed.len() > MAX_MNEMONIC_BYTES {
            return Err(MnemonicError::InputOutOfBounds);
        }

        // A saída normalizada nunca excede `trimmed.len()` bytes, logo não há realocação.
        let mut out = Zeroizing::new(String::with_capacity(trimmed.len()));
        for (i, word) in trimmed.split_whitespace().enumerate() {
            if !word.is_ascii() {
                return Err(MnemonicError::NonAscii);
            }
            if i > 0 {
                out.push(' ');
            }
            for b in word.bytes() {
                out.push(b.to_ascii_lowercase() as char);
            }
        }

        Ok(out)
    }

    fn parse(phrase: &str) -> Result<Mnemonic, MnemonicError> {
        let normalized = Self::normalize(phrase)?;
        Mnemonic::parse_in(Language::English, normalized.as_str())
            .map_err(|_| MnemonicError::Invalid)
    }

    /// Gera uma nova mnemônica BIP-39 em inglês com 12 ou 24 palavras já encapsulada em
    /// `Zeroizing<String>`, zeroizando a estrutura interna de entropia antes de retornar.
    pub fn generate_zeroizing(word_count: usize) -> Result<Zeroizing<String>, MnemonicError> {
        if !matches!(word_count, 12 | 24) {
            return Err(MnemonicError::InvalidWordCount(word_count));
        }

        let mut mnemonic = Mnemonic::generate_in(Language::English, word_count)
            .map_err(|_| MnemonicError::Generation)?;
        let phrase = Zeroizing::new(mnemonic.to_string());
        mnemonic.zeroize();
        Ok(phrase)
    }

    /// Valida uma frase mnemônica existente zeroizando a estrutura temporária de parse.
    pub fn validate(phrase: &str) -> bool {
        Self::parse(phrase).map(|mut m| m.zeroize()).is_ok()
    }

    /// Deriva a seed binária de 64 bytes (BIP-39) a partir da frase mnemônica e passphrase
    /// opcional, garantindo limpeza segura via `Zeroizing`.
    ///
    /// Nota: internamente a crate `bip39` ainda constrói buffers intermediários na derivação
    /// PBKDF2-HMAC-SHA512; este wrapper minimiza a exposição na fronteira do domínio.
    pub fn to_seed(phrase: &str, passphrase: &str) -> Result<Zeroizing<[u8; 64]>, MnemonicError> {
        if passphrase.len() > MAX_PASSPHRASE_BYTES {
            return Err(MnemonicError::InputOutOfBounds);
        }

        let mut mnemonic = Self::parse(phrase)?;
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

    const ABANDON: &str = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

    #[test]
    fn test_generate_12_and_24_words() {
        for n in [12, 24] {
            let m = MnemonicService::generate_zeroizing(n).expect("deve gerar mnemônica");
            assert_eq!(m.split_whitespace().count(), n);
            assert!(MnemonicService::validate(&m));
        }
    }

    #[test]
    fn test_reject_invalid_word_count() {
        assert!(matches!(
            MnemonicService::generate_zeroizing(15),
            Err(MnemonicError::InvalidWordCount(15))
        ));
    }

    #[test]
    fn test_reject_invalid_oversized_and_non_ascii() {
        assert!(!MnemonicService::validate(
            "invalid word phrase that is not real bip39 checksum"
        ));

        let huge_phrase = "abandon ".repeat(200);
        assert!(!MnemonicService::validate(&huge_phrase));
        assert!(matches!(
            MnemonicService::to_seed(&huge_phrase, ""),
            Err(MnemonicError::InputOutOfBounds)
        ));

        let huge_passphrase = "a".repeat(MAX_PASSPHRASE_BYTES + 1);
        assert!(matches!(
            MnemonicService::to_seed(ABANDON, &huge_passphrase),
            Err(MnemonicError::InputOutOfBounds)
        ));

        let non_ascii = ABANDON.replacen("about", "abóut", 1);
        assert!(matches!(
            MnemonicService::to_seed(&non_ascii, ""),
            Err(MnemonicError::NonAscii)
        ));
    }

    #[test]
    fn test_validate_and_to_seed_accept_non_canonical_whitespace_and_case() {
        let dirty = "  Abandon   ABANDON abandon abandon abandon abandon abandon abandon abandon abandon abandon About \n";
        assert!(MnemonicService::validate(dirty));
        let seed_dirty = MnemonicService::to_seed(dirty, "").expect("deve derivar seed");
        let seed_clean = MnemonicService::to_seed(ABANDON, "").expect("deve derivar seed");
        assert_eq!(*seed_dirty, *seed_clean);
    }
}
