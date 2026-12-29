//! Modelos de dados e DTOs para o módulo IPFS e desafios DePIN.
//!
//! Alinhados com os contratos tipados definidos em `ipfs-contracts.ts`
//! e com as estruturas reais da API HTTP RPC do Kubo v0.43.1.

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

/// Estado operacional do nó Kubo/IPFS local.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IpfsDaemonStatus {
    pub running: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub peer_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo_size_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub storage_max_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub peers_count: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub addresses: Option<Vec<String>>,
}

impl Default for IpfsDaemonStatus {
    fn default() -> Self {
        Self {
            running: false,
            peer_id: None,
            repo_size_bytes: None,
            storage_max_bytes: None,
            peers_count: None,
            version: None,
            origin: None,
            addresses: None,
        }
    }
}

/// Desafio criptográfico de armazenamento DePIN (ADR-012).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct StorageProofChallenge {
    pub challenge_id: String,
    pub cid: String,
    pub server_nonce: String,
    pub deadline_utc: String,
}

/// Resposta comprovatória de desafio de disponibilidade e integridade local (stub v1).
///
/// AVISO DE INTEGRIDADE ARQUITETURAL (`XF-05` — STUB v1):
/// Na v1, `execute_storage_proof` apenas computa `SHA256(ServerNonce || ":" || CID)`,
/// preenche `signature` com os primeiros 16 bytes do próprio digest e usa uma chave pública
/// placeholder fixa. Esta resposta NÃO comprova posse de blocos locais nem possui assinatura
/// criptográfica via Vault/HSM. Assinatura real pelo cofre e prova local estão planejadas para a Fase 2.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct StorageProofResponse {
    pub challenge_id: String,
    pub proof_hash: String,
    pub signature: String,
    pub node_operational_pubkey: String,
}

/// Envelope de erro padrão retornado pela API HTTP RPC do Kubo (HTTP 4xx/5xx ou linhas NDJSON).
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboRpcError {
    pub message: Option<String>,
    pub code: Option<i32>,
    pub r#type: Option<String>,
}

/// Resposta bruta da rota `/api/v0/id` do Kubo (`IdOutput` em `core/commands/id.go`).
///
/// No Kubo v0.43.1, `IdOutput` fornece `ID`, `PublicKey`, `Addresses`, `AgentVersion` e `Protocols`.
/// O campo `protocol_version` é mantido apenas como `Option` para retrocompatibilidade com daemons antigos.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboIdResponse {
    #[serde(rename = "ID")]
    pub id: Option<String>,
    pub public_key: Option<String>,
    pub addresses: Option<Vec<String>>,
    pub agent_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub protocol_version: Option<String>,
    pub protocols: Option<Vec<String>>,
}

/// Resposta bruta da rota `/api/v0/version` do Kubo.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboVersionResponse {
    pub version: Option<String>,
    pub commit: Option<String>,
}

/// Estrutura auxiliar `SizeStat` de estatísticas de tamanho do repositório Kubo.
///
/// No Go do Kubo (`corerepo.Stat`), `SizeStat` é embutida anonimamente e seus campos são
/// promovidos para a raiz do JSON; esta struct é mantida como fallback defensivo caso
/// algum proxy ou versão futura serialize `SizeStat` de forma aninhada.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboRepoSizeStat {
    pub repo_size: Option<u64>,
    pub storage_max: Option<u64>,
}

/// Resposta da rota `/api/v0/repo/stat` do Kubo.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboRepoStatResponse {
    pub repo_size: Option<u64>,
    pub storage_max: Option<u64>,
    pub num_objects: Option<u64>,
    pub repo_path: Option<String>,
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size_stat: Option<KuboRepoSizeStat>,
}

impl KuboRepoStatResponse {
    /// Retorna `RepoSize` priorizando o campo achatado na raiz (formato real do Kubo)
    /// com fallback defensivo para `SizeStat.RepoSize`.
    pub fn effective_repo_size(&self) -> Option<u64> {
        self.repo_size
            .or_else(|| self.size_stat.as_ref().and_then(|s| s.repo_size))
    }

    /// Retorna `StorageMax` priorizando o campo achatado na raiz com fallback para `SizeStat.StorageMax`.
    pub fn effective_storage_max(&self) -> Option<u64> {
        self.storage_max
            .or_else(|| self.size_stat.as_ref().and_then(|s| s.storage_max))
    }
}

/// Direção da conexão P2P conforme `github.com/libp2p/go-libp2p/core/network.Direction`.
///
/// No Go `network.Direction`, o `iota` define:
/// - `0` = `DirUnknown`
/// - `1` = `DirInbound`
/// - `2` = `DirOutbound`
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub(crate) enum KuboConnectionDirection {
    #[default]
    Unknown,
    Inbound,
    Outbound,
}

impl Serialize for KuboConnectionDirection {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        match self {
            Self::Unknown => serializer.serialize_u8(0),
            Self::Inbound => serializer.serialize_u8(1),
            Self::Outbound => serializer.serialize_u8(2),
        }
    }
}

impl<'de> Deserialize<'de> for KuboConnectionDirection {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        struct DirectionVisitor;

        impl<'de> de::Visitor<'de> for DirectionVisitor {
            type Value = KuboConnectionDirection;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str(
                    "inteiro de direção go-libp2p (0=Unknown, 1=Inbound, 2=Outbound) ou string ('unknown', 'inbound', 'outbound')",
                )
            }

            fn visit_u64<E>(self, v: u64) -> Result<Self::Value, E>
            where
                E: de::Error,
            {
                match v {
                    0 => Ok(KuboConnectionDirection::Unknown),
                    1 => Ok(KuboConnectionDirection::Inbound),
                    2 => Ok(KuboConnectionDirection::Outbound),
                    other => Err(E::custom(format!(
                        "código numérico de direção libp2p desconhecido: {other}"
                    ))),
                }
            }

            fn visit_i64<E>(self, v: i64) -> Result<Self::Value, E>
            where
                E: de::Error,
            {
                if v < 0 {
                    return Err(E::custom(format!(
                        "código numérico negativo inválido para direção libp2p: {v}"
                    )));
                }
                self.visit_u64(v as u64)
            }

            fn visit_str<E>(self, v: &str) -> Result<Self::Value, E>
            where
                E: de::Error,
            {
                match v.trim().to_ascii_lowercase().as_str() {
                    "unknown" | "0" => Ok(KuboConnectionDirection::Unknown),
                    "inbound" | "in" | "1" => Ok(KuboConnectionDirection::Inbound),
                    "outbound" | "out" | "2" => Ok(KuboConnectionDirection::Outbound),
                    other => Err(E::custom(format!(
                        "string de direção libp2p inválida: '{other}'"
                    ))),
                }
            }
        }

        deserializer.deserialize_any(DirectionVisitor)
    }
}

/// Fluxo multiplexado aberto em uma conexão P2P (`/api/v0/swarm/peers?streams=true`).
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase", default)]
pub(crate) struct KuboStreamInfo {
    pub protocol: Option<String>,
}

/// Resposta da rota `/api/v0/swarm/peers` do Kubo.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase", default)]
pub(crate) struct KuboSwarmPeersResponse {
    pub peers: Option<Vec<KuboPeerInfo>>,
}

/// Informações de conexão com um par no enxame (`/api/v0/swarm/peers` em `core/commands/swarm.go`).
///
/// O campo `identify` reutiliza `KuboIdResponse`, refletindo `Identify *IdOutput` do Kubo v0.43.1.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase", default)]
pub(crate) struct KuboPeerInfo {
    pub peer: Option<String>,
    pub addr: Option<String>,
    pub latency: Option<String>,
    pub muxer: Option<String>,
    pub direction: Option<KuboConnectionDirection>,
    pub streams: Option<Vec<KuboStreamInfo>>,
    pub identify: Option<KuboIdResponse>,
}

/// Direção de conexão de um peer conectado no enxame P2P.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum IpfsPeerDirection {
    Inbound,
    Outbound,
    #[default]
    Unknown,
}

/// Representação normalizada de um peer conectado ao nó Kubo local.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct IpfsSwarmPeer {
    pub peer_id: String,
    pub addr: String,
    pub latency_ms: Option<f64>,
    pub direction: IpfsPeerDirection,
    pub muxer: String,
    pub streams: Vec<String>,
}

/// Snapshot consolidado dos peers conectados no enxame (`/api/v0/swarm/peers`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct IpfsSwarmPeersSnapshot {
    pub peers: Vec<IpfsSwarmPeer>,
    pub total_count: usize,
    pub inbound_count: usize,
    pub outbound_count: usize,
    pub bitswap_count: usize,
    pub relay_count: usize,
    pub collected_at_ms: u64,
}

fn default_true() -> bool {
    true
}

/// Opções de envio de arquivo para o nó IPFS.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IpfsUploadOptions {
    pub file_path: String,
    #[serde(default = "default_true")]
    pub pin: bool,
    pub expected_sha256: Option<String>,
}

/// Resultado do envio de arquivo para o nó IPFS.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IpfsUploadResult {
    pub cid: String,
    pub name: String,
    pub size_bytes: u64,
    pub sha256_checksum: String,
    pub pinned: bool,
}

/// Opções de download e recuperação de conteúdo via IPFS.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IpfsDownloadOptions {
    pub cid: String,
    pub target_path: String,
    pub expected_sha256: Option<String>,
    #[serde(default)]
    pub overwrite: bool,
}

/// Resultado do download e recuperação com validação de checksum.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IpfsDownloadResult {
    pub cid: String,
    pub target_path: String,
    pub bytes_written: u64,
    pub recovered_sha256: String,
    pub integrity_matched: bool,
}

/// Tipos de pinagem suportados pelo Kubo.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum IpfsPinType {
    Direct,
    Recursive,
    Indirect,
}

/// Requisição para fixar (pin) um CID.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IpfsPinRequest {
    pub cid: String,
    #[serde(default = "default_true")]
    pub recursive: bool,
}

/// Resultado da operação de pinagem.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IpfsPinResult {
    pub cid: String,
    pub pinned: bool,
    pub pin_type: IpfsPinType,
}

/// Requisição para remover (unpin) a fixação de um CID.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IpfsUnpinRequest {
    pub cid: String,
    #[serde(default = "default_true")]
    pub recursive: bool,
    #[serde(default, alias = "forceExternalUnpin")]
    pub force_external_unpin: bool,
    #[serde(default, alias = "confirmSharedRepoUnpin")]
    pub confirm_shared_repo_unpin: bool,
}

/// Resultado da operação de desfixação.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IpfsUnpinResult {
    pub cid: String,
    pub unpinned: bool,
    pub was_managed_by_devos: bool,
}

/// Resposta do comando `ipfs_unpin_cid` com confirmação modal nativa.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct IpfsUnpinNativeResponse {
    #[serde(default)]
    pub cancelled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<IpfsUnpinResult>,
}

/// Registro retornado por `ipfs_publish_public` após publicação pública explícita no IPFS.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PublicPublicationRecord {
    pub cid: String,
    pub name: String,
    pub size_bytes: u64,
    pub sha256_checksum: String,
    pub pinned: bool,
    pub published_at_utc: String,
}

/// Resposta do comando `ipfs_publish_public` com seletor nativo e confirmação explícita.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct IpfsPublishPublicResponse {
    #[serde(default)]
    pub cancelled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub publication: Option<PublicPublicationRecord>,
}

/// Resposta do comando `ipfs_download_public_native` com seletor nativo de destino.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct IpfsDownloadPublicResponse {
    #[serde(default)]
    pub cancelled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<IpfsDownloadResult>,
}

/// Estado da integridade de conteúdo do DevOS.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum IntegrityState {
    Pending,
    Confirmed,
    Failed,
}

/// Estado da custódia local de conteúdo do DevOS.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CustodyState {
    NotPinned,
    DirectPin,
    RecursivePin,
    IndirectPin,
    IncompletePin,
}

/// Estado da disponibilidade descentralizada do DevOS.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AvailabilityState {
    Unverified,
    ProvidersFound,
    /// Reservada para comprovação física/criptográfica de recuperação a partir de múltiplos nós P2P independentes.
    /// Nunca é emitida por auditorias locais ou consultas passivas de metadados na DHT.
    RecoveryConfirmed,
    Unavailable,
    LookupFailed,
}

/// Relatório consolidado dos três indicadores de armazenamento para um CID específico.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IpfsCidCustodyStatus {
    pub cid: String,
    pub integrity: IntegrityState,
    pub custody: CustodyState,
    pub availability: AvailabilityState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub original_sha256: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recovered_sha256: Option<String>,
    pub providers_count: u32,
    pub is_managed_by_devos: bool,
}

/// Resultado da auditoria global de todos os pins recursivos do repositório Kubo.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IpfsAllPinsVerifyResult {
    pub total_pins_audited: u32,
    pub bad_nodes_count: u32,
    pub bad_nodes: Vec<String>,
    pub is_clean: bool,
}

/// Informações de um peer fornecedor de determinado CID.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IpfsProviderPeer {
    pub peer_id: String,
    pub addresses: Vec<String>,
}

/// Resposta de consulta de provedores para um CID.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IpfsProvidersResult {
    pub cid: String,
    pub providers: Vec<IpfsProviderPeer>,
}

fn default_repo_context() -> String {
    "shared_or_external".to_string()
}

/// Registro de catálogo local de pins gerenciados pelo DevOS ($APP_DATA_DIR/devos/ipfs/managed-pins.json).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ManagedPinRecord {
    pub cid: String,
    pub name: String,
    pub original_sha256: String,
    pub size_bytes: u64,
    pub pinned_at_utc: String,
    pub pin_type: String,
    pub origin: String,
    #[serde(default = "default_repo_context")]
    pub repo_context: String,
}

/// Resposta bruta da rota `/api/v0/add` do Kubo.
#[derive(Debug, Clone, Deserialize, Serialize, Default)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboAddResponse {
    pub name: Option<String>,
    pub hash: Option<String>,
    pub size: Option<String>,
    pub bytes: Option<u64>,
    pub message: Option<String>,
    pub code: Option<i32>,
    pub r#type: Option<String>,
}

/// Resposta bruta da rota `/api/v0/pin/add` do Kubo.
#[derive(Debug, Clone, Deserialize, Serialize, Default)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboPinAddResponse {
    pub pins: Option<Vec<String>>,
}

/// Resposta bruta da rota `/api/v0/pin/rm` do Kubo.
#[derive(Debug, Clone, Deserialize, Serialize, Default)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboPinRmResponse {
    pub pins: Option<Vec<String>>,
}

/// Item de pin na rota `/api/v0/pin/ls` do Kubo.
#[derive(Debug, Clone, Deserialize, Serialize, Default)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboPinLsItem {
    pub r#type: Option<String>,
}

/// Resposta bruta da rota `/api/v0/pin/ls` do Kubo.
#[derive(Debug, Clone, Deserialize, Serialize, Default)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboPinLsResponse {
    pub keys: Option<std::collections::HashMap<String, KuboPinLsItem>>,
}

/// Resposta bruta da rota `/api/v0/stats/bw` do Kubo v0.43.1.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq)]
#[serde(rename_all = "PascalCase", default)]
pub(crate) struct KuboStatsBwResponse {
    pub total_in: Option<i64>,
    pub total_out: Option<i64>,
    pub rate_in: Option<f64>,
    pub rate_out: Option<f64>,
}

/// Amostra consolidada de largura de banda P2P do nó Kubo (`/api/v0/stats/bw`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct IpfsBandwidthStats {
    pub total_in_bytes: u64,
    pub total_out_bytes: u64,
    pub rate_in_bytes_per_sec: f64,
    pub rate_out_bytes_per_sec: f64,
    pub bitswap_rate_in_bytes_per_sec: f64,
    pub bitswap_rate_out_bytes_per_sec: f64,
    pub signaling_rate_in_bytes_per_sec: f64,
    pub signaling_rate_out_bytes_per_sec: f64,
    pub sampled_at_utc: String,
}

/// Nó problemático individual retornado em `BadNodes` na rota `/api/v0/pin/verify` (`BadNode` no Kubo).
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboPinBadNode {
    pub cid: Option<String>,
    pub err: Option<String>,
}

/// Status aninhado de integridade de pin na rota `/api/v0/pin/verify` (fallback defensivo).
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboPinVerifyStatus {
    pub ok: Option<bool>,
    pub bad_nodes: Option<Vec<KuboPinBadNode>>,
}

/// Classificação tri-estado estrita de um item retornado por `/api/v0/pin/verify`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PinVerifyEvaluation {
    /// Integridade explicitamente comprovada (`Cid` presente, `Ok == true`, sem `Err` e sem `BadNodes`).
    Confirmed,
    /// Corrupção ou bloco ausente comprovado (`Err` preenchido, `BadNodes` não vazio ou `Ok == false`).
    Compromised,
    /// Resposta ambígua, erro RPC ou ausência de confirmação explícita (`Ok` omitido sem detalhes de falha).
    Inconclusive,
}

/// Item da rota `/api/v0/pin/verify` do Kubo (`PinVerifyRes` em `core/commands/pin/pin.go`).
///
/// No Go do Kubo v0.43.1, `PinStatus` (`Ok` com `omitempty` e `BadNodes` com `omitempty`)
/// é embutido anonimamente na raiz do JSON. Quando `Ok == false`, o Go omite o campo `"Ok"`,
/// exigindo detecção explícita via `BadNodes`/`Err` e proibição de assumir integridade na ausência de `Ok`.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboPinVerifyItem {
    pub cid: Option<String>,
    pub err: Option<String>,
    pub ok: Option<bool>,
    pub bad_nodes: Option<Vec<KuboPinBadNode>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pin_status: Option<KuboPinVerifyStatus>,
    /// Campos opcionais para detectar objetos de erro RPC emitidos em stream NDJSON.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub r#type: Option<String>,
}

impl KuboPinVerifyItem {
    /// Retorna `Some(mensagem)` caso a linha NDJSON represente um erro administrativo/RPC do Kubo.
    pub fn rpc_error_message(&self) -> Option<String> {
        let is_error_type = self
            .r#type
            .as_deref()
            .is_some_and(|t| t.eq_ignore_ascii_case("error"));
        let has_message = self.message.as_ref().is_some_and(|m| !m.trim().is_empty());

        if is_error_type || has_message {
            Some(
                self.message
                    .clone()
                    .unwrap_or_else(|| "Erro RPC reportado pelo Kubo em /pin/verify".to_string()),
            )
        } else {
            None
        }
    }

    /// Avalia o estado de integridade do registro sem jamais tratar omissão de `Ok` como sucesso.
    pub fn evaluate(&self) -> PinVerifyEvaluation {
        if self.rpc_error_message().is_some() {
            return PinVerifyEvaluation::Inconclusive;
        }

        let has_cid = self.cid.as_ref().is_some_and(|c| !c.trim().is_empty());
        let has_top_err = self.err.as_ref().is_some_and(|e| !e.trim().is_empty());

        let root_bad_non_empty = self
            .bad_nodes
            .as_ref()
            .is_some_and(|nodes| !nodes.is_empty());
        let nested_bad_non_empty = self
            .pin_status
            .as_ref()
            .and_then(|s| s.bad_nodes.as_ref())
            .is_some_and(|nodes| !nodes.is_empty());

        let explicit_false =
            self.ok == Some(false) || self.pin_status.as_ref().and_then(|s| s.ok) == Some(false);

        if has_top_err || root_bad_non_empty || nested_bad_non_empty || explicit_false {
            return PinVerifyEvaluation::Compromised;
        }

        if !has_cid {
            return PinVerifyEvaluation::Inconclusive;
        }

        let explicit_true =
            self.ok == Some(true) || self.pin_status.as_ref().and_then(|s| s.ok) == Some(true);

        if explicit_true {
            PinVerifyEvaluation::Confirmed
        } else {
            PinVerifyEvaluation::Inconclusive
        }
    }

    /// Extrai descrições determinísticas de todos os nós corrompidos para o contrato `IpfsAllPinsVerifyResult`.
    pub fn collect_bad_nodes(&self) -> Vec<String> {
        let mut out = Vec::new();
        let root_cid = self
            .cid
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("<cid-desconhecido>");

        let mut push_bad_node = |node: &KuboPinBadNode| {
            let bad_cid = node.cid.as_deref().map(str::trim).filter(|s| !s.is_empty());
            let bad_err = node.err.as_deref().map(str::trim).filter(|s| !s.is_empty());
            let entry = match (bad_cid, bad_err) {
                (Some(c), Some(e)) => format!("{c} ({e})"),
                (Some(c), None) => c.to_string(),
                (None, Some(e)) => format!("{root_cid} ({e})"),
                (None, None) => root_cid.to_string(),
            };
            if !out.contains(&entry) {
                out.push(entry);
            }
        };

        if let Some(ref nodes) = self.bad_nodes {
            for node in nodes {
                push_bad_node(node);
            }
        }
        if let Some(ref status) = self.pin_status {
            if let Some(ref nodes) = status.bad_nodes {
                for node in nodes {
                    push_bad_node(node);
                }
            }
        }

        if let Some(top_err) = self.err.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let entry = format!("{root_cid} ({top_err})");
            if !out.contains(&entry) {
                out.push(entry);
            }
        }

        if out.is_empty() {
            out.push(root_cid.to_string());
        }

        out
    }
}

/// Item retornado em stream NDJSON pela rota `/api/v0/refs` do Kubo (`RefWrapper` em `core/commands/refs.go`).
///
/// Fonte: Kubo RPC API Reference (`https://docs.ipfs.tech/reference/kubo/rpc/#api-v0-refs`).
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboRefsItem {
    pub r#ref: Option<String>,
    pub err: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub r#type: Option<String>,
}

/// Código do evento `PeerResponse` em `go-libp2p/core/routing.QueryEventType` (`PeerResponse = 1`).
pub(crate) const KUBO_ROUTING_EVENT_PEER_RESPONSE: i32 = 1;

/// Código do evento `FinalPeer` em `go-libp2p/core/routing.QueryEventType` (`FinalPeer = 2`).
pub(crate) const KUBO_ROUTING_EVENT_FINAL_PEER: i32 = 2;

/// Código do evento `QueryError` em `go-libp2p/core/routing.QueryEventType` (`QueryError = 3`).
pub(crate) const KUBO_ROUTING_EVENT_QUERY_ERROR: i32 = 3;

/// Código do evento `Provider` em `go-libp2p/core/routing.QueryEventType` (`Provider = 4`).
pub(crate) const KUBO_ROUTING_EVENT_PROVIDER: i32 = 4;

/// Resultado detalhado da busca de provedores na DHT (`/api/v0/routing/findprovs`).
///
/// Permite diferenciar `Unavailable` (busca concluída com respostas de pares da DHT e zero provedores)
/// de `Unverified` (timeout, nó isolado sem respostas de pares ou apenas eventos `QueryError`).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct RoutingFindProvsOutcome {
    pub providers: Vec<IpfsProviderPeer>,
    pub peer_responses_count: u32,
    pub query_errors_count: u32,
    pub timed_out: bool,
}

/// Campo `Type` polimórfico em eventos NDJSON de `/api/v0/routing/findprovs` (`i32` em `QueryEvent` ou `"error"` em erro RPC).
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(untagged)]
pub(crate) enum KuboRoutingEventType {
    Code(i32),
    Text(String),
}

/// Item da rota `/api/v0/routing/findprovs` do Kubo (`routing.QueryEvent` ou objeto de erro RPC).
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboRoutingFindprovsItem {
    pub extra: Option<String>,
    #[serde(rename = "ID")]
    pub id: Option<String>,
    pub r#type: Option<KuboRoutingEventType>,
    pub responses: Option<Vec<KuboRoutingProviderResponse>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<i32>,
}

/// Informações de resposta de provedor na rota `routing/findprovs`.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct KuboRoutingProviderResponse {
    #[serde(rename = "ID")]
    pub id: Option<String>,
    pub addrs: Option<Vec<String>>,
}
