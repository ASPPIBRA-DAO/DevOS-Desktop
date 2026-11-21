use bip32::{ChildNumber, DerivationPath, XPrv};
use k256::PublicKey;
use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::address::public_key_to_address;

/// Limite máximo de carteiras derivadas em um único lote para proteção contra DoS (CPU/RAM).
pub const MAX_DERIVATION_BATCH_COUNT: u32 = 256;

/// Profundidade máxima permitida para caminhos de derivação BIP-32 contra DoS de CPU.
pub const MAX_DERIVATION_PATH_DEPTH: usize = 10;

/// Comprimento máximo permitido para a representação textual de um caminho BIP-32.
pub const MAX_DERIVATION_PATH_LEN: usize = 128;

/// Comprimento máximo permitido para rótulos e identificadores de rede.
const MAX_METADATA_LEN: usize = 128;

#[derive(Debug, thiserror::Error)]
pub enum DerivationError {
    #[error("Invalid derivation path: {0}")]
    InvalidPath(String),
    #[error("BIP32 derivation error: {0}")]
    Bip32Error(String),
    #[error("Public key parse error: {0}")]
    KeyError(String),
}

/// Representa o preview público de uma carteira derivada
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DerivedWalletPreview {
    pub index: u32,
    pub derivation_path: String,
    pub address: String,
    pub label: String,
    pub network: String,
}

pub struct DerivationService;

impl DerivationService {
    /// Deriva a chave estendida privada a partir da seed de 64 bytes e do caminho BIP-44.
    /// Encapsulado como `pub(crate)` para não vazar material criptográfico além da fronteira do módulo.
    pub(crate) fn derive_xprv(seed: &[u8; 64], path_str: &str) -> Result<XPrv, DerivationError> {
        let trimmed = path_str.trim();
        if trimmed.is_empty() || trimmed.len() > MAX_DERIVATION_PATH_LEN {
            return Err(DerivationError::InvalidPath(format!(
                "Path length out of allowed bounds (1..={})",
                MAX_DERIVATION_PATH_LEN
            )));
        }

        let path = DerivationPath::from_str(trimmed)
            .map_err(|e| DerivationError::InvalidPath(format!("{}: {}", trimmed, e)))?;

        if path.len() > MAX_DERIVATION_PATH_DEPTH {
            return Err(DerivationError::InvalidPath(format!(
                "Derivation path depth {} exceeds maximum allowed ({})",
                path.len(),
                MAX_DERIVATION_PATH_DEPTH
            )));
        }

        XPrv::derive_from_path(seed, &path).map_err(|e| DerivationError::Bip32Error(e.to_string()))
    }

    /// Deriva o nó pai `m/44'/60'/{account_branch}'/0` diretamente na stack sem alocação/parsing de string.
    fn derive_bip44_eth_parent_xprv(
        seed: &[u8; 64],
        account_branch: u32,
    ) -> Result<XPrv, DerivationError> {
        let components = [
            ChildNumber::new(44, true).map_err(|e| DerivationError::InvalidPath(e.to_string()))?,
            ChildNumber::new(60, true).map_err(|e| DerivationError::InvalidPath(e.to_string()))?,
            ChildNumber::new(account_branch, true)
                .map_err(|e| DerivationError::InvalidPath(e.to_string()))?,
            ChildNumber::new(0, false).map_err(|e| DerivationError::InvalidPath(e.to_string()))?,
        ];

        let mut xprv =
            XPrv::new(seed).map_err(|e| DerivationError::Bip32Error(e.to_string()))?;
        for child in components {
            xprv = xprv
                .derive_child(child)
                .map_err(|e| DerivationError::Bip32Error(e.to_string()))?;
        }
        Ok(xprv)
    }

    /// Deriva a chave pública e endereço EVM para um caminho específico
    pub fn derive_address(seed: &[u8; 64], path_str: &str) -> Result<String, DerivationError> {
        let xprv = Self::derive_xprv(seed, path_str)?;
        let xpub = xprv.public_key();
        drop(xprv);

        let public_key = PublicKey::from(xpub.public_key());
        Ok(public_key_to_address(&public_key))
    }

    /// Deriva um lote de carteiras EVM para um ramo de conta e índices especificados.
    /// Exemplo: `m/44'/60'/{account_branch}'/0/{index}`.
    ///
    /// Segurança e Otimização:
    /// - Impõe limite `1..=MAX_DERIVATION_BATCH_COUNT` e valida `account_branch` hardened.
    /// - Converte o nó pai `m/44'/60'/{account_branch}'/0` para `XPub` e descarta imediatamente
    ///   o `XPrv` pai antes do laço, derivando os filhos públicos sem manter chaves privadas em memória
    ///   e sem recomprimir/descomprimir pontos secp256k1.
    pub fn derive_batch(
        seed: &[u8; 64],
        account_branch: u32,
        count: u32,
        base_label: &str,
        network: &str,
    ) -> Result<Vec<DerivedWalletPreview>, DerivationError> {
        if count == 0 || count > MAX_DERIVATION_BATCH_COUNT {
            return Err(DerivationError::Bip32Error(format!(
                "Batch count {} out of allowed bounds (1..={})",
                count, MAX_DERIVATION_BATCH_COUNT
            )));
        }
        if account_branch >= ChildNumber::HARDENED_FLAG {
            return Err(DerivationError::InvalidPath(format!(
                "Account branch {} exceeds maximum hardened index",
                account_branch
            )));
        }

        let trimmed_label = base_label.trim();
        let trimmed_network = network.trim();
        if trimmed_network.is_empty()
            || trimmed_network.len() > MAX_METADATA_LEN
            || trimmed_label.len() > MAX_METADATA_LEN
        {
            return Err(DerivationError::InvalidPath(
                "Invalid or oversized label/network metadata".to_string(),
            ));
        }

        let parent_path_str = format!("m/44'/60'/{}'/0", account_branch);
        let parent_xprv = Self::derive_bip44_eth_parent_xprv(seed, account_branch)?;
        let parent_xpub = parent_xprv.public_key();
        drop(parent_xprv);

        let mut previews = Vec::with_capacity(count as usize);

        for i in 0..count {
            let child_number = ChildNumber::new(i, false)
                .map_err(|e| DerivationError::Bip32Error(e.to_string()))?;
            let child_xpub = parent_xpub
                .derive_child(child_number)
                .map_err(|e| DerivationError::Bip32Error(e.to_string()))?;

            let public_key = PublicKey::from(child_xpub.public_key());
            let address = public_key_to_address(&public_key);

            let path_str = format!("{}/{}", parent_path_str, i);
            let display_idx = u64::from(i) + 1;
            let label = if trimmed_label.is_empty() {
                format!("Conta #{}", display_idx)
            } else {
                format!("{} #{}", trimmed_label, display_idx)
            };

            previews.push(DerivedWalletPreview {
                index: i,
                derivation_path: path_str,
                address,
                label,
                network: trimmed_network.to_string(),
            });
        }

        Ok(previews)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::wallets::mnemonic::MnemonicService;

    #[test]
    fn test_derivation_standard_test_vector() {
        // Mnemônica de teste canônica BIP-39 (12 palavras "abandon ... about")
        let phrase = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
        let seed = MnemonicService::to_seed(phrase, "").expect("seed valida");

        // Caminho padrao Ethereum: m/44'/60'/0'/0/0
        let path = "m/44'/60'/0'/0/0";
        let addr = DerivationService::derive_address(&seed, path).expect("derivação ok");

        // Endereço conhecido e auditado para essa seed e caminho
        assert_eq!(addr, "0x9858EfFD232B4033E47d90003D41EC34EcaEda94");

        // Caminho índice 1: m/44'/60'/0'/0/1
        let path1 = "m/44'/60'/0'/0/1";
        let addr1 = DerivationService::derive_address(&seed, path1).expect("derivação ok");
        assert_eq!(addr1, "0x6Fac4D18c912343BF86fa7049364Dd4E424Ab9C0");
    }

    #[test]
    fn test_derivation_batch_consistency() {
        let phrase = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
        let seed = MnemonicService::to_seed(phrase, "").expect("seed valida");

        let batch = DerivationService::derive_batch(&seed, 0, 3, "DAO Tesouraria", "Arbitrum One")
            .expect("batch ok");

        assert_eq!(batch.len(), 3);
        assert_eq!(batch[0].derivation_path, "m/44'/60'/0'/0/0");
        assert_eq!(
            batch[0].address,
            "0x9858EfFD232B4033E47d90003D41EC34EcaEda94"
        );
        assert_eq!(batch[1].derivation_path, "m/44'/60'/0'/0/1");
        assert_eq!(
            batch[1].address,
            "0x6Fac4D18c912343BF86fa7049364Dd4E424Ab9C0"
        );
        assert_eq!(batch[0].label, "DAO Tesouraria #1");
        assert_eq!(batch[0].network, "Arbitrum One");
    }

    #[test]
    fn test_derive_batch_rejects_zero_or_excessive_count_and_invalid_branch() {
        let seed = [0x11u8; 64];
        assert!(DerivationService::derive_batch(&seed, 0, 0, "Test", "Ethereum").is_err());
        assert!(
            DerivationService::derive_batch(
                &seed,
                0,
                MAX_DERIVATION_BATCH_COUNT + 1,
                "Test",
                "Ethereum"
            )
            .is_err()
        );
        assert!(
            DerivationService::derive_batch(
                &seed,
                ChildNumber::HARDENED_FLAG,
                1,
                "Test",
                "Ethereum"
            )
            .is_err()
        );
        assert!(DerivationService::derive_batch(&seed, 0, 1, "Test", "   ").is_err());
    }

    #[test]
    fn test_derive_address_rejects_excessive_path_depth_dos() {
        let seed = [0x22u8; 64];
        let deep_path = "m/0/0/0/0/0/0/0/0/0/0/0"; // depth 11 (> MAX_DERIVATION_PATH_DEPTH)
        assert!(matches!(
            DerivationService::derive_address(&seed, deep_path),
            Err(DerivationError::InvalidPath(_))
        ));
    }
}
