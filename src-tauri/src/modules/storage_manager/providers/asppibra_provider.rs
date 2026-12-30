//! Conector comercial gerenciado pela **ASPPIBRA** (`asppibra_managed`).
//!
//! Diretrizes invioláveis do Pacote `#7` (Bloco C `#29`):
//! - O provedor IPFS remoto é operado comercialmente pela própria ASPPIBRA: inicialmente o
//!   backend institucional seguro da ASPPIBRA media a conta institucional do Pinata e evoluirá
//!   de forma transparente para **Kubo + IPFS Cluster** próprios.
//! - **PROIBIDO** solicitar conta/token do Pinata ao usuário final e **PROIBIDO** embutir
//!   qualquer credencial administrativa do Pinata no binário, código ou configuração do cliente.
//! - O cliente autentica exclusivamente a sessão individual do cliente junto ao endpoint
//!   institucional homologado (`DEVOS_ASPPIBRA_STORAGE_API_URL`, allowlist `ASPPIBRA_MANAGED_ALLOWED_HOSTS`).
//! - Todas as chamadas passam por `ProviderEndpointValidator` (`.no_proxy()`, `Policy::none()`, `https:443`).
//! - O cabeçalho `Authorization: Bearer` **JAMAIS** é enviado ao `gatewayUrl` nem ao `KuboClient`.

use rand::RngCore;
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::modules::storage_manager::providers::endpoint_validator::{
    ASPPIBRA_MANAGED_ALLOWED_HOSTS, MAX_PROVIDER_JSON_BYTES, ProviderEndpointValidator,
};
use crate::modules::storage_manager::providers::google_drive::{
    RemoteFileMeta, build_provider_credentials_aad_0x13, mask_email_hint,
};
use crate::modules::storage_manager::providers::{StorageProviderKind, StorageProviderPort};
use crate::modules::storage_manager::stream_crypto::ZeroizingAes256Gcm;

pub const ASPPIBRA_STORAGE_API_ENV: &str = "DEVOS_ASPPIBRA_STORAGE_API_URL";
pub const DEFAULT_ASPPIBRA_STORAGE_API_URL: &str = "https://api.asppibra.com/v1/storage";

/// Credenciais individuais da sessão do cliente junto ao backend ASPPIBRA (ZERO token Pinata!).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AsppibraSessionCredentials {
    pub session_token: String,
    pub account_hint: String,
    pub quota_bytes: Option<u64>,
    pub used_bytes: u64,
    pub gateway_base_url: Option<String>,
}

impl Drop for AsppibraSessionCredentials {
    fn drop(&mut self) {
        self.session_token.zeroize();
    }
}

impl ZeroizeOnDrop for AsppibraSessionCredentials {}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SealedAsppibraEnvelope {
    domain: u8,
    nonce_hex: String,
    ct_tag_hex: String,
}

/// Resolve a URL base do backend institucional ASPPIBRA e valida contra `ASPPIBRA_MANAGED_ALLOWED_HOSTS`.
pub fn resolve_asppibra_api_base_url_from_env() -> Result<String, String> {
    let raw = match std::env::var(ASPPIBRA_STORAGE_API_ENV) {
        Ok(v) if !v.trim().is_empty() => v.trim().trim_end_matches('/').to_string(),
        _ => {
            return Err(format!(
                "STORAGE_ERR_PROVIDER_CONFIG: Variável de ambiente '{ASPPIBRA_STORAGE_API_ENV}' não configurada. O Armazenamento Gerenciado ASPPIBRA requer o endpoint institucional homologado."
            ));
        }
    };
    let _ =
        ProviderEndpointValidator::validate_https_endpoint(&raw, ASPPIBRA_MANAGED_ALLOWED_HOSTS)?;
    Ok(raw)
}

/// Cifra a sessão individual do cliente ASPPIBRA em `provider_configs.config_json_encrypted` (AAD `0x13`).
pub fn seal_asppibra_credentials_0x13(
    storage_key: &[u8; 32],
    vault_id: &str,
    creds: &AsppibraSessionCredentials,
) -> Result<String, String> {
    let aad = build_provider_credentials_aad_0x13(vault_id, "asppibra_managed")?;
    let plain = Zeroizing::new(
        serde_json::to_vec(creds).map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?,
    );
    let mut nonce = [0u8; 12];
    OsRng.fill_bytes(&mut nonce);

    let key_z = Zeroizing::new(*storage_key);
    let cipher = ZeroizingAes256Gcm::new(&key_z);
    let mut ct = plain.to_vec();
    let tag = cipher
        .encrypt_in_place_detached(&nonce, &aad, &mut ct)
        .map_err(|e| e.to_string())?;
    drop(cipher);
    ct.extend_from_slice(&tag);

    let env = SealedAsppibraEnvelope {
        domain: 0x13,
        nonce_hex: hex::encode(nonce),
        ct_tag_hex: hex::encode(ct),
    };
    serde_json::to_string(&env).map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))
}

/// Decifra e autentica a sessão individual do cliente ASPPIBRA (AAD `0x13`).
pub fn unseal_asppibra_credentials_0x13(
    storage_key: &[u8; 32],
    vault_id: &str,
    sealed_json: &str,
) -> Result<AsppibraSessionCredentials, String> {
    let env: SealedAsppibraEnvelope = serde_json::from_str(sealed_json)
        .map_err(|_| "STORAGE_ERR_CRYPTO: Envelope de sessão ASPPIBRA inválido.".to_string())?;
    if env.domain != 0x13 {
        return Err("STORAGE_ERR_CRYPTO: Domínio de sessão ASPPIBRA inválido.".to_string());
    }
    let mut nonce = [0u8; 12];
    hex::decode_to_slice(&env.nonce_hex, &mut nonce)
        .map_err(|_| "STORAGE_ERR_CRYPTO: Nonce inválido na sessão ASPPIBRA.".to_string())?;
    let raw = hex::decode(&env.ct_tag_hex)
        .map_err(|_| "STORAGE_ERR_CRYPTO: Ciphertext inválido na sessão ASPPIBRA.".to_string())?;
    if raw.len() < 16 {
        return Err("STORAGE_ERR_CRYPTO: Ciphertext truncado na sessão ASPPIBRA.".to_string());
    }
    let (ct_slice, tag_slice) = raw.split_at(raw.len() - 16);
    let mut tag = [0u8; 16];
    tag.copy_from_slice(tag_slice);
    let mut buf = Zeroizing::new(ct_slice.to_vec());

    let aad = build_provider_credentials_aad_0x13(vault_id, "asppibra_managed")?;
    let key_z = Zeroizing::new(*storage_key);
    let cipher = ZeroizingAes256Gcm::new(&key_z);
    cipher
        .decrypt_in_place_detached(&nonce, &aad, &mut buf, &tag)
        .map_err(|e| e.to_string())?;
    drop(cipher);

    serde_json::from_slice(&buf)
        .map_err(|_| "STORAGE_ERR_CRYPTO: JSON de sessão ASPPIBRA inválido.".to_string())
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AsppibraSessionResponse {
    pub session_token: String,
    pub account_hint: Option<String>,
    pub quota_bytes: Option<u64>,
    #[serde(default)]
    pub used_bytes: u64,
    pub gateway_base_url: Option<String>,
}

/// Conector `asppibra_managed` compatível com PSA sobre `StorageProviderPort`.
#[derive(Clone)]
pub struct AsppibraManagedProvider {
    client: reqwest::Client,
    gateway_client: reqwest::Client,
    api_base_url: String,
}

impl StorageProviderPort for AsppibraManagedProvider {
    fn kind(&self) -> StorageProviderKind {
        StorageProviderKind::AsppibraManaged
    }

    fn requires_institutional_backend_session(&self) -> bool {
        true
    }
}

impl AsppibraManagedProvider {
    /// Constrói o conector de produção validando obrigatoriamente HTTPS:443 + allowlist institucional
    /// e desativando proxies ambientais (`.no_proxy()`, `Policy::none()`).
    pub fn new_production(api_base_url: String) -> Result<Self, String> {
        let trimmed = api_base_url.trim().trim_end_matches('/').to_string();
        let _ = ProviderEndpointValidator::validate_https_endpoint(
            &trimmed,
            ASPPIBRA_MANAGED_ALLOWED_HOSTS,
        )?;
        let client = ProviderEndpointValidator::build_hardened_public_client()?;
        let gateway_client = ProviderEndpointValidator::build_hardened_public_client()?;
        Ok(Self {
            client,
            gateway_client,
            api_base_url: trimmed,
        })
    }

    #[cfg(test)]
    pub fn new_with_mock_base_url(api_base_url: String) -> Result<Self, String> {
        let client = ProviderEndpointValidator::build_loopback_test_client()?;
        let gateway_client = ProviderEndpointValidator::build_loopback_test_client()?;
        Ok(Self {
            client,
            gateway_client,
            api_base_url: api_base_url.trim_end_matches('/').to_string(),
        })
    }

    fn map_http_error(status: reqwest::StatusCode) -> String {
        if status == reqwest::StatusCode::UNAUTHORIZED {
            return "TOKEN_REVOKED: Sessão ASPPIBRA expirada ou revogada.".to_string();
        }
        if status == reqwest::StatusCode::INSUFFICIENT_STORAGE
            || status == reqwest::StatusCode::PAYLOAD_TOO_LARGE
        {
            return "QUOTA_EXCEEDED: Cota contratada no Armazenamento Gerenciado ASPPIBRA atingida."
                .to_string();
        }
        if status.is_redirection() {
            return "STORAGE_ERR_SSRF_BLOCKED: Redirecionamento HTTP bloqueado (Policy::none)."
                .to_string();
        }
        format!("STORAGE_ERR_NETWORK: Backend ASPPIBRA retornou HTTP {status}.")
    }

    /// Inicia sessão individual do cliente junto ao backend institucional da ASPPIBRA (sem token Pinata!).
    pub async fn create_client_session(
        &self,
        consent_accepted: bool,
    ) -> Result<AsppibraSessionCredentials, String> {
        if !consent_accepted {
            return Err(
                "STORAGE_ERR_VALIDATION: É necessário aceitar o consentimento explícito e termos LGPD antes de conectar o Armazenamento Gerenciado ASPPIBRA."
                    .to_string(),
            );
        }
        let url = format!("{}/session", self.api_base_url);
        let resp = self
            .client
            .post(&url)
            .json(&serde_json::json!({ "consentAccepted": true }))
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha ao contatar backend ASPPIBRA: {e}"))?;
        let status = resp.status();
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if bytes.len() > MAX_PROVIDER_JSON_BYTES {
            return Err("STORAGE_ERR_VALIDATION: Resposta de sessão excedeu 16 MiB.".to_string());
        }
        if !status.is_success() {
            return Err(Self::map_http_error(status));
        }
        let parsed: AsppibraSessionResponse = serde_json::from_slice(&bytes).map_err(|_| {
            "STORAGE_ERR_NETWORK: Resposta JSON de sessão ASPPIBRA inválida.".to_string()
        })?;
        let hint = parsed
            .account_hint
            .as_deref()
            .map(mask_email_hint)
            .unwrap_or_else(|| "asppibra-client".to_string());

        Ok(AsppibraSessionCredentials {
            session_token: parsed.session_token,
            account_hint: hint,
            quota_bytes: parsed.quota_bytes,
            used_bytes: parsed.used_bytes,
            gateway_base_url: parsed.gateway_base_url,
        })
    }

    /// Lista pins/objetos do cliente (compatível com contrato PSA `{ results: [...] }`).
    pub async fn list_remote_objects(
        &self,
        session_token: &str,
        name_filter: Option<&str>,
    ) -> Result<Vec<(RemoteFileMeta, Option<String>)>, String> {
        let url = format!("{}/pins", self.api_base_url);
        let mut req = self.client.get(&url).bearer_auth(session_token);
        if let Some(name) = name_filter {
            req = req.query(&[("name", name)]);
        }
        let resp = req
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        let status = resp.status();
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if bytes.len() > MAX_PROVIDER_JSON_BYTES {
            return Err("STORAGE_ERR_VALIDATION: Listagem ASPPIBRA excedeu 16 MiB.".to_string());
        }
        if !status.is_success() {
            return Err(Self::map_http_error(status));
        }
        let val: serde_json::Value = serde_json::from_slice(&bytes)
            .map_err(|_| "STORAGE_ERR_NETWORK: Resposta JSON inválida de /pins.".to_string())?;
        let mut out = Vec::new();
        if let Some(arr) = val
            .get("results")
            .or_else(|| val.get("files"))
            .and_then(|v| v.as_array())
        {
            for item in arr {
                let id = item
                    .get("requestid")
                    .or_else(|| item.get("id"))
                    .and_then(|v| v.as_str());
                let name = item
                    .get("pin")
                    .and_then(|p| p.get("name"))
                    .or_else(|| item.get("name"))
                    .and_then(|v| v.as_str());
                let cid = item
                    .get("pin")
                    .and_then(|p| p.get("cid"))
                    .or_else(|| item.get("cid"))
                    .and_then(|v| v.as_str())
                    .map(ToOwned::to_owned);
                let size = item
                    .get("sizeBytes")
                    .or_else(|| item.get("size"))
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
                if let (Some(id), Some(name)) = (id, name) {
                    out.push((
                        RemoteFileMeta {
                            remote_ref: id.to_string(),
                            name: name.to_string(),
                            size_bytes: size,
                        },
                        cid,
                    ));
                }
            }
        }
        Ok(out)
    }

    /// Publica um blob `.devosenc` ou snapshot `.dvss` v1 imutável no backend ASPPIBRA (`POST /pins`).
    /// Retorna `(request_id, cid_canonical_v1_opcional)`.
    pub async fn upload_immutable_object(
        &self,
        session_token: &str,
        object_name: &str,
        bytes: Vec<u8>,
    ) -> Result<(String, Option<String>), String> {
        let url = format!("{}/pins", self.api_base_url);
        let resp = self
            .client
            .post(&url)
            .bearer_auth(session_token)
            .header("X-DevOS-Object-Name", object_name)
            .header(reqwest::header::CONTENT_TYPE, "application/octet-stream")
            .body(bytes)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha no upload ASPPIBRA: {e}"))?;
        let status = resp.status();
        let resp_bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if !status.is_success() {
            return Err(Self::map_http_error(status));
        }
        let val: serde_json::Value = serde_json::from_slice(&resp_bytes)
            .map_err(|_| "STORAGE_ERR_NETWORK: JSON inválido no upload ASPPIBRA.".to_string())?;
        let req_id = val
            .get("requestid")
            .or_else(|| val.get("id"))
            .and_then(|v| v.as_str())
            .ok_or_else(|| {
                "STORAGE_ERR_NETWORK: requestid ausente na resposta ASPPIBRA.".to_string()
            })?
            .to_string();
        let cid = val
            .get("pin")
            .and_then(|p| p.get("cid"))
            .or_else(|| val.get("cid"))
            .and_then(|v| v.as_str())
            .map(ToOwned::to_owned);
        Ok((req_id, cid))
    }

    /// Baixa objeto cifrado autenticado diretamente do backend ASPPIBRA (`Bearer` enviado SOMENTE aqui).
    pub async fn download_object_bytes(
        &self,
        session_token: &str,
        remote_ref: &str,
        max_bytes: usize,
    ) -> Result<Vec<u8>, String> {
        let url = format!("{}/objects/{remote_ref}", self.api_base_url);
        let resp = self
            .client
            .get(&url)
            .bearer_auth(session_token)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha no download ASPPIBRA: {e}"))?;
        let status = resp.status();
        if !status.is_success() {
            return Err(Self::map_http_error(status));
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if bytes.len() > max_bytes {
            return Err(format!(
                "STORAGE_ERR_VALIDATION: Objeto remoto excede limite seguro de {max_bytes} bytes."
            ));
        }
        Ok(bytes.to_vec())
    }

    /// Baixa conteúdo de um gateway público/institucional **SEM enviar `Authorization: Bearer`**!
    pub async fn download_from_gateway_without_bearer(
        &self,
        gateway_base_url: &str,
        cid: &str,
        max_bytes: usize,
    ) -> Result<Vec<u8>, String> {
        let url = format!("{}/ipfs/{cid}", gateway_base_url.trim_end_matches('/'));
        // `self.gateway_client` nunca recebe `bearer_auth` nem `Authorization` header!
        let resp = self
            .gateway_client
            .get(&url)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha no download via gateway: {e}"))?;
        let status = resp.status();
        if !status.is_success() {
            return Err(Self::map_http_error(status));
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if bytes.len() > max_bytes {
            return Err(format!(
                "STORAGE_ERR_VALIDATION: Objeto do gateway excede limite seguro de {max_bytes} bytes."
            ));
        }
        Ok(bytes.to_vec())
    }
}
