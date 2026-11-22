use bip32::{ChildNumber, DerivationPath, XPrv};
use k256::PublicKey;
use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::address::public_key_to_address;
use super::limits::sanitize_metadata;

/// Limite máximo de carteiras derivadas em um único lote (alinhado ao `CHECK (wallet_count <= 100)` do SQLite).
pub const MAX_DERIVATION_BATCH_COUNT: u32 = 100;

/// Profundidade máxima permitida para caminhos de derivação BIP-32 contra DoS de CPU.
pub const MAX_DERIVATION_PATH_DEPTH: usize = 10;

/// Comprimento máximo permitido para a representação textual de um caminho BIP-32.
pub const MAX_DERIVATION_PATH_LEN: usize = 128;

/// Rótulo padrão quando `base_label` é vazio.
const DEFAULT_LABEL: &str = "Conta";

#[derive(Debug, thiserror::Error)]
pub enum DerivationError {
    #[error("Invalid derivation path: {0}")]
    InvalidPath(String),
    #[error("Invalid parameter: {0}")]
    InvalidParameter(&'static str),
    #[error("BIP32 derivation error: {0}")]
    Bip32(String),
}

fn bip32_err(e: bip32::Error) -> DerivationError {
    DerivationError::Bip32(e.to_string())
}

/// Representa o preview público de uma carteira derivada.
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
                "Path length out of allowed bounds (1..={MAX_DERIVATION_PATH_LEN})"
            )));
        }

        let path = DerivationPath::from_str(trimmed)
            .map_err(|e| DerivationError::InvalidPath(format!("{trimmed}: {e}")))?;

        if path.len() > MAX_DERIVATION_PATH_DEPTH {
            return Err(DerivationError::InvalidPath(format!(
                "Derivation path depth {} exceeds maximum allowed ({MAX_DERIVATION_PATH_DEPTH})",
                path.len()
            )));
        }

        XPrv::derive_from_path(seed, &path).map_err(bip32_err)
    }

    /// Deriva o nó pai `m/44'/60'/{account_branch}'/0` diretamente na stack sem alocação/parsing de string.
    fn derive_bip44_eth_parent_xprv(
        seed: &[u8; 64],
        account_branch: u32,
    ) -> Result<XPrv, DerivationError> {
        let path_err = |e: bip32::Error| DerivationError::InvalidPath(e.to_string());
        let components = [
            ChildNumber::new(44, true).map_err(path_err)?,
            ChildNumber::new(60, true).map_err(path_err)?,
            ChildNumber::new(account_branch, true).map_err(path_err)?,
            ChildNumber::new(0, false).map_err(path_err)?,
        ];

        let mut xprv = XPrv::new(seed).map_err(bip32_err)?;
        for child in components {
            xprv = xprv.derive_child(child).map_err(bip32_err)?;
        }
        Ok(xprv)
    }

    /// Deriva a chave pública e endereço EVM para um caminho específico.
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
    /// - Impõe limite `1..=MAX_DERIVATION_BATCH_COUNT`, valida `account_branch` hardened e sanitiza metadados.
    /// - Converte o nó pai `m/44'/60'/{account_branch}'/0` para `XPub` e descarta imediatamente
    ///   o `XPrv` pai antes do laço, derivando os filhos públicos sem manter chaves privadas em memória.
    pub fn derive_batch(
        seed: &[u8; 64],
        account_branch: u32,
        count: u32,
        base_label: &str,
        network: &str,
    ) -> Result<Vec<DerivedWalletPreview>, DerivationError> {
        if count == 0 || count > MAX_DERIVATION_BATCH_COUNT {
            return Err(DerivationError::InvalidParameter("count out of bounds"));
        }
        if account_branch >= ChildNumber::HARDENED_FLAG {
            return Err(DerivationError::InvalidParameter(
                "account_branch exceeds hardened range",
            ));
        }

        let label = sanitize_metadata(base_label, true)
            .ok_or(DerivationError::InvalidParameter("label"))?;
        let network = sanitize_metadata(network, false)
            .ok_or(DerivationError::InvalidParameter("network"))?;
        let label = if label.is_empty() {
            DEFAULT_LABEL
        } else {
            label
        };

        let parent_xprv = Self::derive_bip44_eth_parent_xprv(seed, account_branch)?;
        let parent_xpub = parent_xprv.public_key();
        drop(parent_xprv);

        let parent_path_str = format!("m/44'/60'/{account_branch}'/0");
        let mut previews = Vec::with_capacity(count as usize);

        for i in 0..count {
            let child_number = ChildNumber::new(i, false).map_err(bip32_err)?;
            let child_xpub = parent_xpub.derive_child(child_number).map_err(bip32_err)?;

            let public_key = PublicKey::from(child_xpub.public_key());
            let address = public_key_to_address(&public_key);

            previews.push(DerivedWalletPreview {
                index: i,
                derivation_path: format!("{parent_path_str}/{i}"),
                address,
                label: format!("{label} #{}", i + 1),
                network: network.to_owned(),
            });
        }

        Ok(previews)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::wallets::mnemonic::MnemonicService;

    const ABANDON: &str = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
    const ADDR0: &str = "0x9858EfFD232B4033E47d90003D41EC34EcaEda94";
    const ADDR1: &str = "0x6Fac4D18c912343BF86fa7049364Dd4E424Ab9C0";

    #[test]
    fn test_derivation_standard_test_vector() {
        let seed = MnemonicService::to_seed(ABANDON, "").expect("seed valida");

        let addr = DerivationService::derive_address(&seed, "m/44'/60'/0'/0/0").expect("ok");
        assert_eq!(addr, ADDR0);

        let addr1 = DerivationService::derive_address(&seed, "m/44'/60'/0'/0/1").expect("ok");
        assert_eq!(addr1, ADDR1);
    }

    #[test]
    fn test_derivation_batch_consistency() {
        let seed = MnemonicService::to_seed(ABANDON, "").expect("seed valida");

        let batch = DerivationService::derive_batch(&seed, 0, 3, "DAO Tesouraria", "Arbitrum One")
            .expect("batch ok");

        assert_eq!(batch.len(), 3);
        assert_eq!(batch[0].derivation_path, "m/44'/60'/0'/0/0");
        assert_eq!(batch[0].address, ADDR0);
        assert_eq!(batch[1].derivation_path, "m/44'/60'/0'/0/1");
        assert_eq!(batch[1].address, ADDR1);
        assert_eq!(batch[0].label, "DAO Tesouraria #1");
        assert_eq!(batch[0].network, "Arbitrum One");
    }

    #[test]
    fn test_derive_batch_rejects_bad_parameters_and_bidi_metadata() {
        let seed = [0x11u8; 64];
        assert!(matches!(
            DerivationService::derive_batch(&seed, 0, 0, "Test", "Ethereum"),
            Err(DerivationError::InvalidParameter(_))
        ));
        assert!(matches!(
            DerivationService::derive_batch(
                &seed,
                0,
                MAX_DERIVATION_BATCH_COUNT + 1,
                "Test",
                "Ethereum"
            ),
            Err(DerivationError::InvalidParameter(_))
        ));
        assert!(matches!(
            DerivationService::derive_batch(
                &seed,
                ChildNumber::HARDENED_FLAG,
                1,
                "Test",
                "Ethereum"
            ),
            Err(DerivationError::InvalidParameter(_))
        ));
        assert!(matches!(
            DerivationService::derive_batch(&seed, 0, 1, "Test", "   "),
            Err(DerivationError::InvalidParameter(_))
        ));
        assert!(matches!(
            DerivationService::derive_batch(&seed, 0, 1, "Test\u{202E}spoof", "Ethereum"),
            Err(DerivationError::InvalidParameter(_))
        ));
    }

    #[test]
    fn test_derive_address_rejects_excessive_path_depth_dos() {
        let seed = [0x22u8; 64];
        let deep_path = "m/0/0/0/0/0/0/0/0/0/0/0";
        assert!(matches!(
            DerivationService::derive_address(&seed, deep_path),
            Err(DerivationError::InvalidPath(_))
        ));
    }
}
