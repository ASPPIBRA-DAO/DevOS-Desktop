use k256::PublicKey;
use k256::elliptic_curve::sec1::ToEncodedPoint;
use tiny_keccak::{Hasher, Keccak};

/// Calcula o hash Keccak-256 de uma sequência de bytes.
pub fn keccak256(data: &[u8]) -> [u8; 32] {
    let mut hasher = Keccak::v256();
    let mut output = [0u8; 32];
    hasher.update(data);
    hasher.finalize(&mut output);
    output
}

/// Resultado explícito da validação de endereço EVM, permitindo à UI diferenciar
/// endereços sem checksum de endereços com checksum EIP-55 verificado.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AddressValidation {
    Invalid,
    /// Sintaticamente válido, mas todo em minúsculas ou maiúsculas (sem proteção de checksum).
    NoChecksum,
    ValidChecksum,
}

fn strip_0x(s: &str) -> Option<&str> {
    s.strip_prefix("0x").or_else(|| s.strip_prefix("0X"))
}

/// Retorna `(hex_minúsculo, tem_maiúscula, tem_minúscula)` se `body` tiver exatamente 40 hex ASCII.
fn lowercase_hex40(body: &str) -> Option<([u8; 40], bool, bool)> {
    if body.len() != 40 {
        return None;
    }
    let mut out = [0u8; 40];
    let (mut has_upper, mut has_lower) = (false, false);

    for (dst, b) in out.iter_mut().zip(body.bytes()) {
        if !b.is_ascii_hexdigit() {
            return None;
        }
        has_upper |= b.is_ascii_uppercase();
        has_lower |= b.is_ascii_lowercase();
        *dst = b.to_ascii_lowercase();
    }

    Some((out, has_upper, has_lower))
}

/// Constrói os 42 bytes ASCII (`0x` + 40 hex) com checksum EIP-55 diretamente na stack.
fn eip55_bytes_from_lowercase_hex(clean_hex: &[u8; 40]) -> [u8; 42] {
    let hash = keccak256(clean_hex);
    let mut out = [0u8; 42];
    out[..2].copy_from_slice(b"0x");

    for (i, &b) in clean_hex.iter().enumerate() {
        let byte = hash[i / 2];
        let nibble = if i % 2 == 0 { byte >> 4 } else { byte & 0x0f };
        out[2 + i] = if nibble >= 8 {
            b.to_ascii_uppercase()
        } else {
            b
        };
    }

    out
}

/// Formata 40 bytes ASCII hexadecimais minúsculos com checksum EIP-55 em uma única alocação.
fn eip55_from_lowercase_hex_bytes(clean_hex: &[u8; 40]) -> String {
    let out = eip55_bytes_from_lowercase_hex(clean_hex);
    String::from_utf8(out.to_vec()).expect("valid ASCII EIP-55 address")
}

/// Aplica a formatação de checksum EIP-55 a um endereço hexadecimal (prefixo `0x`/`0X` opcional).
/// Retorna `None` para qualquer entrada que não represente exatamente 20 bytes hexadecimais.
pub fn to_eip55_checksum(address_hex: &str) -> Option<String> {
    let trimmed = address_hex.trim();
    let body = strip_0x(trimmed).unwrap_or(trimmed);
    let (clean_hex, _, _) = lowercase_hex40(body)?;
    Some(eip55_from_lowercase_hex_bytes(&clean_hex))
}

/// Converte uma chave pública secp256k1 em um endereço EVM no padrão EIP-55
/// utilizando buffer na stack para evitar alocações heap intermediárias.
pub fn public_key_to_address(pubkey: &PublicKey) -> String {
    // Ponto não comprimido: 65 bytes (0x04 || X || Y)
    let encoded = pubkey.to_encoded_point(false);
    let bytes = encoded.as_bytes();
    debug_assert_eq!(bytes.len(), 65);

    // Keccak-256 dos 64 bytes (sem o prefixo 0x04)
    let hash = keccak256(&bytes[1..65]);

    // Os últimos 20 bytes compõem o endereço Ethereum (codificados na stack)
    let mut raw_address_hex = [0u8; 40];
    hex::encode_to_slice(&hash[12..32], &mut raw_address_hex)
        .expect("20 bytes sempre codificam em 40 bytes hex");

    eip55_from_lowercase_hex_bytes(&raw_address_hex)
}

/// Valida em O(1) e sem alocação no heap se uma string é um endereço EVM sintaticamente válido
/// (prefixo `0x`/`0X` e 40 dígitos hexadecimais ASCII).
pub fn is_valid_evm_address(address: &str) -> bool {
    strip_0x(address).and_then(lowercase_hex40).is_some()
}

/// Valida um endereço EVM distinguindo explicitamente entre inválido, sem checksum e
/// checksum EIP-55 válido (operando 100% na stack, zero alocação no heap).
pub fn validate_evm_address(address: &str) -> AddressValidation {
    let Some(body) = strip_0x(address) else {
        return AddressValidation::Invalid;
    };
    let Some((clean_hex, has_upper, has_lower)) = lowercase_hex40(body) else {
        return AddressValidation::Invalid;
    };

    if !(has_upper && has_lower) {
        return AddressValidation::NoChecksum;
    }

    let expected = eip55_bytes_from_lowercase_hex(&clean_hex);
    if &expected[2..] == body.as_bytes() {
        AddressValidation::ValidChecksum
    } else {
        AddressValidation::Invalid
    }
}

/// Retorna `true` se o endereço é válido conforme EIP-55 (checksum válido ou sem checksum).
/// Prefira `validate_evm_address` quando quiser distinguir endereços sem checksum.
pub fn is_valid_eip55_address(address: &str) -> bool {
    validate_evm_address(address) != AddressValidation::Invalid
}

#[cfg(test)]
mod tests {
    use super::*;

    const VECTORS: [&str; 4] = [
        "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
        "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
        "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
        "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb",
    ];

    #[test]
    fn test_eip55_checksum_known_vectors() {
        for v in VECTORS {
            assert_eq!(to_eip55_checksum(&v.to_lowercase()).as_deref(), Some(v));
            assert_eq!(validate_evm_address(v), AddressValidation::ValidChecksum);
        }

        // Suporte a prefixo 0X maiúsculo sem duplicar prefixo
        let upper_prefix = format!("0X{}", VECTORS[0][2..].to_lowercase());
        assert_eq!(
            to_eip55_checksum(&upper_prefix).as_deref(),
            Some(VECTORS[0])
        );
        assert!(is_valid_evm_address(&upper_prefix));
    }

    #[test]
    fn test_validate_evm_address_and_reject_garbage() {
        assert_eq!(to_eip55_checksum("0x1234"), None);
        assert_eq!(
            to_eip55_checksum("0xZZ908400098527886E0F7030069857D2E4169EE7"),
            None
        );

        assert!(is_valid_evm_address(
            "0x52908400098527886E0F7030069857D2E4169EE7"
        ));
        assert!(!is_valid_evm_address(
            "0x52908400098527886E0F7030069857D2E4169EE"
        ));
        assert!(!is_valid_evm_address(
            "52908400098527886E0F7030069857D2E4169EE7"
        ));
        assert!(!is_valid_evm_address(
            "0xZZ908400098527886E0F7030069857D2E4169EE7"
        ));

        assert_eq!(
            validate_evm_address(VECTORS[0]),
            AddressValidation::ValidChecksum
        );
        assert_eq!(
            validate_evm_address(&VECTORS[0].to_lowercase()),
            AddressValidation::NoChecksum
        );
        assert_eq!(
            validate_evm_address("0x5aaeb6053F3E94C9b9A09f33669435E7Ef1BeAed"),
            AddressValidation::Invalid
        );
        assert!(!is_valid_eip55_address(
            "0x5aaeb6053F3E94C9b9A09f33669435E7Ef1BeAed"
        ));
    }

    #[test]
    fn test_public_key_to_address_known_vector() {
        let mut sk = [0u8; 32];
        sk[31] = 1;
        let secret = k256::SecretKey::from_slice(&sk).unwrap();
        assert_eq!(
            public_key_to_address(&secret.public_key()),
            "0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf"
        );
    }
}
