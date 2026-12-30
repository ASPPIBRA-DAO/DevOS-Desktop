//! Camada modular e agnóstica de abstração de provedores de armazenamento remoto (`StorageProviderPort`).
//!
//! Projetada conforme as diretrizes homologadas no Pacote `#7` (Blocos C e D):
//! - Suporta provedores comerciais gerenciados pela própria **ASPPIBRA** (`asppibra_managed`, onde as
//!   credenciais administrativas do Pinata residem exclusivamente no backend seguro da ASPPIBRA e jamais no
//!   cliente desktop, evoluindo de forma transparente para **Kubo + IPFS Cluster** próprios da ASPPIBRA);
//! - Suporta provedores pessoais de nuvem (`google_drive`) e conectores PSA compatíveis (`ipfs_psa`);
//! - Modela explicitamente controle individual de cliente, cotas, consumo e disponibilidade sem acoplar o
//!   motor local (`Storage Core`) a um fornecedor externo específico.

pub mod asppibra_provider;
pub mod endpoint_validator;
pub mod google_drive;

use serde::{Deserialize, Serialize};

/// Identificadores canônicos e extensíveis de provedores suportados em `provider_configs`.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StorageProviderKind {
    /// Serviço comercial gerenciado pela ASPPIBRA (backend institucional Pinata -> Kubo + IPFS Cluster).
    AsppibraManaged,
    /// Google Drive pessoal (`drive.file` com OAuth 2.0 Loopback + PKCE `S256`).
    GoogleDrive,
    /// Transporte compatível com IPFS Pinning Service API.
    IpfsPsa,
    /// Extensão futura homologada (`[a-z0-9_]{1,64}`).
    Custom(String),
}

impl StorageProviderKind {
    pub fn as_provider_id(&self) -> &str {
        match self {
            StorageProviderKind::AsppibraManaged => "asppibra_managed",
            StorageProviderKind::GoogleDrive => "google_drive",
            StorageProviderKind::IpfsPsa => "ipfs_psa",
            StorageProviderKind::Custom(id) => id.as_str(),
        }
    }

    pub fn parse_id(raw: &str) -> Result<Self, String> {
        let trimmed = raw.trim();
        if trimmed.is_empty()
            || trimmed.len() > 64
            || !trimmed
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
        {
            return Err(
                "STORAGE_ERR_VALIDATION: Identificador de provedor inválido (use apenas [a-z0-9_], máx. 64 chars)."
                    .to_string(),
            );
        }
        Ok(match trimmed {
            "asppibra_managed" => Self::AsppibraManaged,
            "google_drive" => Self::GoogleDrive,
            "ipfs_psa" => Self::IpfsPsa,
            other => Self::Custom(other.to_string()),
        })
    }
}

/// Telemetria individual de cota, consumo e disponibilidade por cliente em um provedor remoto.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProviderClientQuotaSummary {
    pub provider_id: String,
    pub client_account_hint: Option<String>,
    pub used_bytes: u64,
    pub quota_limit_bytes: Option<u64>,
    pub healthy: bool,
}

/// Contrato abstrato de provedor remoto (implementações concretas adicionadas nas Fases 3 e 4).
pub trait StorageProviderPort: Send + Sync {
    fn kind(&self) -> StorageProviderKind;
    fn requires_institutional_backend_session(&self) -> bool;
}
