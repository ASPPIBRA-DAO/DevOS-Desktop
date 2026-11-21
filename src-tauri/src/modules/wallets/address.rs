use k256::PublicKey;
use k256::elliptic_curve::sec1::ToEncodedPoint;
use tiny_keccak::{Hasher, Keccak};

/// Calcula o hash Keccak-256 de uma sequência de bytes
pub fn keccak256(data: &[u8]) -> [u8; 32] {
    let mut hasher = Keccak::v256();
    let mut output = [0u8; 32];
    hasher.update(data);
    hasher.finalize(&mut output);
    output
}

/// Constrói os 42 bytes ASCII (`0x` + 40 hex) com checksum EIP-55 diretamente na stack.
fn eip55_bytes_from_lowercase_hex(clean_hex: &[u8; 40]) -> [u8; 42] {
    let hash = keccak256(clean_hex);
    let mut out = [0u8; 42];
    out[0] = b'0';
    out[1] = b'x';

    for (i, &b) in clean_hex.iter().enumerate() {
        let byte_idx = i / 2;
        let nibble = if i % 2 == 0 {
            (hash[byte_idx] >> 4) & 0x0f
        } else {
            hash[byte_idx] & 0x0f
        };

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

/// Aplica a formatação de checksum EIP-55 a um endereço hexadecimal (sem ou com 0x/0X).
pub fn to_eip55_checksum(address_hex: &str) -> String {
    let trimmed = address_hex.trim();
    let stripped = trimmed
        .strip_prefix("0x")
        .or_else(|| trimmed.strip_prefix("0X"))
        .unwrap_or(trimmed);

    if stripped.len() != 40 || !stripped.bytes().all(|b| b.is_ascii_hexdigit()) {
        return format!("0x{}", stripped.to_ascii_lowercase());
    }

    let mut clean_hex = [0u8; 40];
    for (dst, src) in clean_hex.iter_mut().zip(stripped.bytes()) {
        *dst = src.to_ascii_lowercase();
    }

    eip55_from_lowercase_hex_bytes(&clean_hex)
}

/// Converte uma chave pública secp256k1 em um endereço EVM no padrão EIP-55
/// utilizando buffer na stack para evitar alocações heap intermediárias.
pub fn public_key_to_address(pubkey: &PublicKey) -> String {
    // Ponto não comprimido: 65 bytes (0x04 || X || Y)
    let encoded = pubkey.to_encoded_point(false);
    let bytes = encoded.as_bytes();

    // Keccak-256 dos 64 bytes (sem o prefixo 0x04)
    let hash = keccak256(&bytes[1..65]);

    // Os últimos 20 bytes compõem o endereço Ethereum (codificados na stack)
    let mut raw_address_hex = [0u8; 40];
    hex::encode_to_slice(&hash[12..32], &mut raw_address_hex)
        .expect("20 bytes sempre codificam em 40 bytes hex");

    eip55_from_lowercase_hex_bytes(&raw_address_hex)
}

/// Valida em O(1) e sem alocação no heap se uma string é um endereço EVM sintaticamente válido
/// (42 caracteres, prefixo 0x e 40 dígitos hexadecimais ASCII).
pub fn is_valid_evm_address(address: &str) -> bool {
    if !address.starts_with("0x") || address.len() != 42 {
        return false;
    }
    address.as_bytes()[2..]
        .iter()
        .all(|b| b.is_ascii_hexdigit())
}

/// Valida estritamente um endereço EVM incluindo verificação de checksum EIP-55 quando mixed-case,
/// operando 100% na stack (zero alocação no heap).
pub fn is_valid_eip55_address(address: &str) -> bool {
    if !address.starts_with("0x") || address.len() != 42 {
        return false;
    }

    let body = &address.as_bytes()[2..];
    let mut clean_hex = [0u8; 40];
    let mut has_upper = false;
    let mut has_lower = false;

    for (dst, &b) in clean_hex.iter_mut().zip(body.iter()) {
        if !b.is_ascii_hexdigit() {
            return false;
        }
        has_upper |= b.is_ascii_uppercase();
        has_lower |= b.is_ascii_lowercase();
        *dst = b.to_ascii_lowercase();
    }

    if !has_upper || !has_lower {
        return true;
    }

    let expected = eip55_bytes_from_lowercase_hex(&clean_hex);
    expected == address.as_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_eip55_checksum_known_vectors() {
        // Vetores de teste canônicos oficiais da especificação EIP-55
        let v1 = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
        let v2 = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";
        let v3 = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";
        let v4 = "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb";

        assert_eq!(to_eip55_checksum(&v1.to_lowercase()), v1);
        assert_eq!(to_eip55_checksum(&v2.to_lowercase()), v2);
        assert_eq!(to_eip55_checksum(&v3.to_lowercase()), v3);
        assert_eq!(to_eip55_checksum(&v4.to_lowercase()), v4);

        // Suporte a prefixo 0X maiúsculo sem duplicar prefixo
        let upper_prefix = format!("0X{}", &v1[2..].to_lowercase());
        assert_eq!(to_eip55_checksum(&upper_prefix), v1);
    }

    #[test]
    fn test_validate_evm_address() {
        assert!(is_valid_evm_address(
            "0x52908400098527886E0F7030069857D2E4169EE7"
        ));
        assert!(!is_valid_evm_address(
            "0x52908400098527886E0F7030069857D2E4169EE"
        )); // 41 chars
        assert!(!is_valid_evm_address(
            "52908400098527886E0F7030069857D2E4169EE7"
        )); // sem 0x
        assert!(!is_valid_evm_address(
            "0xZZ908400098527886E0F7030069857D2E4169EE7"
        )); // hex inválido

        // Validação estrita EIP-55 (detecta erro de checksum em endereço mixed-case)
        assert!(is_valid_eip55_address(
            "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed"
        ));
        assert!(!is_valid_eip55_address(
            "0x5aaeb6053F3E94C9b9A09f33669435E7Ef1BeAed"
        ));
    }
}
