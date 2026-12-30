//! Conector Google Drive pessoal (`drive.file` + OAuth 2.0 Loopback + PKCE `S256`).
//!
//! Especificação normativa: Seções 6.2, 6.4, 7.1 e 10.1 de `docs/architecture/storage-custody-architecture.md`.
//!
//! Garantias de segurança:
//! - ZERO segredos ou Client IDs hardcoded: lê `DEVOS_GOOGLE_DRIVE_CLIENT_ID` do ambiente (ou config de teste).
//! - Cliente HTTP construído exclusivamente via `ProviderEndpointValidator` (`.no_proxy()`, `Policy::none()`).
//! - Tokens OAuth armazenados em `provider_configs.config_json_encrypted` sob domínio AAD **`0x13`**.
//! - Operações *append-only* (`files.create`, sem sobrescrever snapshots `.dvss` existentes).

use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use rand::RngCore;
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use url::Url;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::modules::storage_manager::providers::endpoint_validator::{
    GOOGLE_DRIVE_ALLOWED_HOSTS, MAX_PROVIDER_JSON_BYTES, ProviderEndpointValidator,
};
use crate::modules::storage_manager::providers::{StorageProviderKind, StorageProviderPort};
use crate::modules::storage_manager::stream_crypto::ZeroizingAes256Gcm;

pub const GOOGLE_DRIVE_SCOPE: &str = "https://www.googleapis.com/auth/drive.file";
pub const GOOGLE_DRIVE_CLIENT_ID_ENV: &str = "DEVOS_GOOGLE_DRIVE_CLIENT_ID";
pub const GOOGLE_AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";
pub const GOOGLE_TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
pub const GOOGLE_DRIVE_FILES_ENDPOINT: &str = "https://www.googleapis.com/drive/v3/files";
pub const GOOGLE_DRIVE_UPLOAD_ENDPOINT: &str = "https://www.googleapis.com/upload/drive/v3/files";
pub const GOOGLE_DRIVE_ABOUT_ENDPOINT: &str = "https://www.googleapis.com/drive/v3/about";
pub const DEVOS_DRIVE_APP_FOLDER_NAME: &str = "DevOS-Storage-Vault";

/// Conjunto de endpoints do Google Drive (produção HTTPS:443 em allowlist ou mock loopback em testes).
#[derive(Debug, Clone)]
pub struct DriveApiEndpoints {
    pub auth_url: String,
    pub token_url: String,
    pub files_url: String,
    pub upload_url: String,
    pub about_url: String,
}

impl Default for DriveApiEndpoints {
    fn default() -> Self {
        Self {
            auth_url: GOOGLE_AUTH_ENDPOINT.to_string(),
            token_url: GOOGLE_TOKEN_ENDPOINT.to_string(),
            files_url: GOOGLE_DRIVE_FILES_ENDPOINT.to_string(),
            upload_url: GOOGLE_DRIVE_UPLOAD_ENDPOINT.to_string(),
            about_url: GOOGLE_DRIVE_ABOUT_ENDPOINT.to_string(),
        }
    }
}

/// Par PKCE `S256` efêmero (`verifier` zeroizado ao sair de escopo).
pub struct PkcePair {
    pub verifier: Zeroizing<String>,
    pub challenge: String,
}

pub fn generate_pkce_pair() -> PkcePair {
    let mut raw = Zeroizing::new([0u8; 32]);
    OsRng.fill_bytes(&mut *raw);
    let verifier = Zeroizing::new(URL_SAFE_NO_PAD.encode(*raw));
    let mut hasher = Sha256::new();
    hasher.update(verifier.as_bytes());
    let challenge = URL_SAFE_NO_PAD.encode(hasher.finalize());
    PkcePair {
        verifier,
        challenge,
    }
}

pub fn generate_oauth_state() -> String {
    let mut raw = [0u8; 32];
    OsRng.fill_bytes(&mut raw);
    hex::encode(raw)
}

/// Lê o `DEVOS_GOOGLE_DRIVE_CLIENT_ID` da configuração de ambiente (ZERO Client ID hardcoded).
pub fn resolve_google_drive_client_id_from_env() -> Result<String, String> {
    match std::env::var(GOOGLE_DRIVE_CLIENT_ID_ENV) {
        Ok(v) if !v.trim().is_empty() => Ok(v.trim().to_string()),
        _ => Err(format!(
            "STORAGE_ERR_PROVIDER_CONFIG: Variável de ambiente '{GOOGLE_DRIVE_CLIENT_ID_ENV}' não configurada. Defina o Client ID OAuth 2.0 Desktop (escopo drive.file) para conectar o Google Drive."
        )),
    }
}

/// Constrói a AAD canônica do domínio **`0x13`** (`StorageProviderCredentials`):
/// `b"DEV0" || 2u16 BE || 0x13u8 || len_u16_be(vault_id) || vault_id || len_u16_be(provider) || provider`.
pub fn build_provider_credentials_aad_0x13(
    vault_id: &str,
    provider: &str,
) -> Result<Vec<u8>, String> {
    let vid = vault_id.as_bytes();
    let prov = provider.as_bytes();
    let vid_len = u16::try_from(vid.len())
        .map_err(|_| "STORAGE_ERR_VALIDATION: vault_id excede u16::MAX.".to_string())?;
    let prov_len = u16::try_from(prov.len())
        .map_err(|_| "STORAGE_ERR_VALIDATION: provider excede u16::MAX.".to_string())?;

    let mut aad = Vec::with_capacity(4 + 2 + 1 + 2 + vid.len() + 2 + prov.len());
    aad.extend_from_slice(b"DEV0");
    aad.extend_from_slice(&2u16.to_be_bytes());
    aad.push(0x13u8);
    aad.extend_from_slice(&vid_len.to_be_bytes());
    aad.extend_from_slice(vid);
    aad.extend_from_slice(&prov_len.to_be_bytes());
    aad.extend_from_slice(prov);
    Ok(aad)
}

/// Credenciais OAuth do Google Drive armazenadas cifradas em `provider_configs.config_json_encrypted`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GoogleDriveCredentials {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at_unix_secs: Option<i64>,
    pub account_hint: String,
    pub app_folder_id: Option<String>,
}

impl Drop for GoogleDriveCredentials {
    fn drop(&mut self) {
        self.access_token.zeroize();
        if let Some(ref mut rt) = self.refresh_token {
            rt.zeroize();
        }
    }
}

impl ZeroizeOnDrop for GoogleDriveCredentials {}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SealedCredentialsEnvelope {
    domain: u8,
    nonce_hex: String,
    ct_tag_hex: String,
}

/// Cifra credenciais do provedor sob domínio AAD **`0x13`** com `ZeroizingAes256Gcm`.
pub fn seal_provider_credentials_0x13(
    storage_key: &[u8; 32],
    vault_id: &str,
    provider: &str,
    creds: &GoogleDriveCredentials,
) -> Result<String, String> {
    let aad = build_provider_credentials_aad_0x13(vault_id, provider)?;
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

    let env = SealedCredentialsEnvelope {
        domain: 0x13,
        nonce_hex: hex::encode(nonce),
        ct_tag_hex: hex::encode(ct),
    };
    serde_json::to_string(&env).map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))
}

/// Decifra e autentica credenciais do provedor sob domínio AAD **`0x13`**.
pub fn unseal_provider_credentials_0x13(
    storage_key: &[u8; 32],
    vault_id: &str,
    provider: &str,
    sealed_json: &str,
) -> Result<GoogleDriveCredentials, String> {
    let env: SealedCredentialsEnvelope = serde_json::from_str(sealed_json)
        .map_err(|_| "STORAGE_ERR_CRYPTO: Envelope de credenciais inválido.".to_string())?;
    if env.domain != 0x13 {
        return Err("STORAGE_ERR_CRYPTO: Domínio de credenciais inválido.".to_string());
    }
    let mut nonce = [0u8; 12];
    hex::decode_to_slice(&env.nonce_hex, &mut nonce)
        .map_err(|_| "STORAGE_ERR_CRYPTO: Nonce inválido em credenciais.".to_string())?;
    let raw = hex::decode(&env.ct_tag_hex)
        .map_err(|_| "STORAGE_ERR_CRYPTO: Ciphertext inválido em credenciais.".to_string())?;
    if raw.len() < 16 {
        return Err("STORAGE_ERR_CRYPTO: Ciphertext truncado em credenciais.".to_string());
    }
    let (ct_slice, tag_slice) = raw.split_at(raw.len() - 16);
    let mut tag = [0u8; 16];
    tag.copy_from_slice(tag_slice);
    let mut buf = Zeroizing::new(ct_slice.to_vec());

    let aad = build_provider_credentials_aad_0x13(vault_id, provider)?;
    let key_z = Zeroizing::new(*storage_key);
    let cipher = ZeroizingAes256Gcm::new(&key_z);
    cipher
        .decrypt_in_place_detached(&nonce, &aad, &mut buf, &tag)
        .map_err(|e| e.to_string())?;
    drop(cipher);

    serde_json::from_slice(&buf)
        .map_err(|_| "STORAGE_ERR_CRYPTO: JSON de credenciais decifrado inválido.".to_string())
}

/// Constrói URL de autorização OAuth 2.0 Desktop (`drive.file` + PKCE `S256`).
pub fn build_google_auth_url(
    auth_endpoint: &str,
    client_id: &str,
    redirect_uri: &str,
    state: &str,
    pkce_challenge: &str,
) -> Result<String, String> {
    let mut url = Url::parse(auth_endpoint)
        .map_err(|_| "STORAGE_ERR_PROVIDER_CONFIG: URL OAuth inválida.".to_string())?;
    url.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", GOOGLE_DRIVE_SCOPE)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent")
        .append_pair("state", state)
        .append_pair("code_challenge", pkce_challenge)
        .append_pair("code_challenge_method", "S256");
    Ok(url.to_string())
}

/// Comparação em tempo constante para parâmetro `state` OAuth.
fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Aguarda callback loopback único em `127.0.0.1:<porta>` validando `state` e extraindo `code`.
pub async fn wait_for_oauth_loopback_code(
    listener: TcpListener,
    expected_state: &str,
    timeout: Duration,
) -> Result<String, String> {
    let accept_fut = async {
        let (mut stream, _) = listener
            .accept()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha no listener OAuth loopback: {e}"))?;
        let mut buf = vec![0u8; 8192];
        let n = stream
            .read(&mut buf)
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha ao ler callback OAuth: {e}"))?;
        let req_text = String::from_utf8_lossy(&buf[..n]);
        let first_line = req_text.lines().next().unwrap_or("");
        let target = first_line.split_whitespace().nth(1).unwrap_or("/");
        let fake_url = format!("http://127.0.0.1{target}");
        let parsed = Url::parse(&fake_url)
            .map_err(|_| "STORAGE_ERR_VALIDATION: Callback OAuth malformado.".to_string())?;

        let mut code_opt = None;
        let mut state_opt = None;
        let mut err_opt = None;
        for (k, v) in parsed.query_pairs() {
            match k.as_ref() {
                "code" => code_opt = Some(v.into_owned()),
                "state" => state_opt = Some(v.into_owned()),
                "error" => err_opt = Some(v.into_owned()),
                _ => {}
            }
        }

        let html = "<!doctype html><html><body><h2>DevOS Desktop</h2><p>Autorizacao processada. Voce pode fechar esta janela.</p></body></html>";
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{html}",
            html.len()
        );
        let _ = stream.write_all(resp.as_bytes()).await;
        let _ = stream.shutdown().await;

        if let Some(err) = err_opt {
            return Err(format!(
                "STORAGE_ERR_PERMISSION_DENIED: Autorização OAuth recusada ({err})."
            ));
        }
        let received_state = state_opt.ok_or_else(|| {
            "STORAGE_ERR_SECURITY: Parâmetro 'state' ausente no callback OAuth.".to_string()
        })?;
        if !constant_time_eq(&received_state, expected_state) {
            return Err(
                "STORAGE_ERR_SECURITY: Parâmetro 'state' OAuth inválido (CSRF bloqueado)."
                    .to_string(),
            );
        }
        code_opt.ok_or_else(|| {
            "STORAGE_ERR_VALIDATION: Código de autorização OAuth ausente.".to_string()
        })
    };

    tokio::time::timeout(timeout, accept_fut)
        .await
        .map_err(|_| {
            "STORAGE_ERR_NETWORK: Tempo limite excedido aguardando autorização OAuth no navegador."
                .to_string()
        })?
}

/// Metadados de arquivo remoto listados de forma agnóstica de provedor.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteFileMeta {
    pub remote_ref: String,
    pub name: String,
    pub size_bytes: u64,
}

/// Implementação concreta do conector Google Drive sobre `StorageProviderPort`.
#[derive(Clone)]
pub struct GoogleDriveProvider {
    client: reqwest::Client,
    endpoints: DriveApiEndpoints,
    client_id: String,
}

impl StorageProviderPort for GoogleDriveProvider {
    fn kind(&self) -> StorageProviderKind {
        StorageProviderKind::GoogleDrive
    }

    fn requires_institutional_backend_session(&self) -> bool {
        false
    }
}

impl GoogleDriveProvider {
    /// Cria o conector de produção validando obrigatoriamente os endpoints HTTPS:443 na allowlist
    /// e construindo cliente `reqwest` com `.no_proxy()` e `Policy::none()`.
    pub fn new_production(client_id: String) -> Result<Self, String> {
        let endpoints = DriveApiEndpoints::default();
        let _ = ProviderEndpointValidator::validate_https_endpoint(
            &endpoints.auth_url,
            GOOGLE_DRIVE_ALLOWED_HOSTS,
        )?;
        let _ = ProviderEndpointValidator::validate_https_endpoint(
            &endpoints.token_url,
            GOOGLE_DRIVE_ALLOWED_HOSTS,
        )?;
        let _ = ProviderEndpointValidator::validate_https_endpoint(
            &endpoints.files_url,
            GOOGLE_DRIVE_ALLOWED_HOSTS,
        )?;
        let _ = ProviderEndpointValidator::validate_https_endpoint(
            &endpoints.upload_url,
            GOOGLE_DRIVE_ALLOWED_HOSTS,
        )?;
        let _ = ProviderEndpointValidator::validate_https_endpoint(
            &endpoints.about_url,
            GOOGLE_DRIVE_ALLOWED_HOSTS,
        )?;
        let client = ProviderEndpointValidator::build_hardened_public_client()?;
        Ok(Self {
            client,
            endpoints,
            client_id,
        })
    }

    #[cfg(test)]
    pub fn new_with_mock_endpoints(
        client_id: String,
        endpoints: DriveApiEndpoints,
    ) -> Result<Self, String> {
        let client = ProviderEndpointValidator::build_loopback_test_client()?;
        Ok(Self {
            client,
            endpoints,
            client_id,
        })
    }

    pub fn endpoints(&self) -> &DriveApiEndpoints {
        &self.endpoints
    }

    pub fn client_id(&self) -> &str {
        &self.client_id
    }

    fn map_drive_http_error(status: reqwest::StatusCode, body: &str) -> String {
        if status == reqwest::StatusCode::UNAUTHORIZED {
            return "TOKEN_REVOKED: Sessão do Google Drive expirada ou revogada.".to_string();
        }
        let lower = body.to_ascii_lowercase();
        if status == reqwest::StatusCode::INSUFFICIENT_STORAGE
            || (status == reqwest::StatusCode::FORBIDDEN
                && (lower.contains("quotaexceeded") || lower.contains("storagequotaexceeded")))
        {
            return "QUOTA_EXCEEDED: Cota de armazenamento do Google Drive esgotada.".to_string();
        }
        if status.is_redirection() {
            return "STORAGE_ERR_SSRF_BLOCKED: Redirecionamento HTTP bloqueado (Policy::none)."
                .to_string();
        }
        format!("STORAGE_ERR_NETWORK: Google Drive retornou HTTP {status}.")
    }

    /// Executa o fluxo completo OAuth 2.0 Loopback + PKCE `S256` abrindo o navegador do sistema.
    pub async fn run_interactive_oauth_flow(
        &self,
        consent_accepted: bool,
        timeout: Duration,
    ) -> Result<GoogleDriveCredentials, String> {
        if !consent_accepted {
            return Err(
                "STORAGE_ERR_VALIDATION: É necessário aceitar explicitamente o consentimento de acesso mínimo 'drive.file'."
                    .to_string(),
            );
        }
        let listener = TcpListener::bind("127.0.0.1:0").await.map_err(|e| {
            format!("STORAGE_ERR_NETWORK: Falha ao abrir porta loopback OAuth: {e}")
        })?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?
            .port();
        let redirect_uri = format!("http://127.0.0.1:{port}/oauth/callback");
        let pkce = generate_pkce_pair();
        let state = generate_oauth_state();
        let auth_url = build_google_auth_url(
            &self.endpoints.auth_url,
            &self.client_id,
            &redirect_uri,
            &state,
            &pkce.challenge,
        )?;

        open::that(&auth_url).map_err(|e| {
            format!(
                "STORAGE_ERR_IO: Não foi possível abrir o navegador para autorização OAuth: {e}"
            )
        })?;

        let code = wait_for_oauth_loopback_code(listener, &state, timeout).await?;
        let mut creds = self
            .exchange_code_for_tokens(&code, &redirect_uri, &pkce.verifier)
            .await?;
        let folder_id = self.ensure_app_folder(&creds.access_token).await?;
        creds.app_folder_id = Some(folder_id);
        Ok(creds)
    }

    pub async fn exchange_code_for_tokens(
        &self,
        code: &str,
        redirect_uri: &str,
        code_verifier: &str,
    ) -> Result<GoogleDriveCredentials, String> {
        #[derive(Deserialize)]
        struct TokenResp {
            access_token: String,
            refresh_token: Option<String>,
            expires_in: Option<i64>,
        }

        let resp = self
            .client
            .post(&self.endpoints.token_url)
            .form(&[
                ("grant_type", "authorization_code"),
                ("client_id", self.client_id.as_str()),
                ("code", code),
                ("redirect_uri", redirect_uri),
                ("code_verifier", code_verifier),
            ])
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha ao trocar código OAuth: {e}"))?;

        let status = resp.status();
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if bytes.len() > MAX_PROVIDER_JSON_BYTES {
            return Err("STORAGE_ERR_VALIDATION: Resposta OAuth excedeu 16 MiB.".to_string());
        }
        if !status.is_success() {
            return Err(Self::map_drive_http_error(
                status,
                &String::from_utf8_lossy(&bytes),
            ));
        }

        let parsed: TokenResp = serde_json::from_slice(&bytes)
            .map_err(|_| "STORAGE_ERR_NETWORK: Resposta JSON de token inválida.".to_string())?;
        let expires_at = parsed
            .expires_in
            .map(|secs| chrono::Utc::now().timestamp().saturating_add(secs));

        let account_hint = self
            .fetch_account_hint(&parsed.access_token)
            .await
            .unwrap_or_else(|_| "google-drive-account".to_string());

        Ok(GoogleDriveCredentials {
            access_token: parsed.access_token,
            refresh_token: parsed.refresh_token,
            expires_at_unix_secs: expires_at,
            account_hint,
            app_folder_id: None,
        })
    }

    pub async fn refresh_access_token(
        &self,
        creds: &mut GoogleDriveCredentials,
    ) -> Result<(), String> {
        let Some(ref refresh) = creds.refresh_token else {
            return Err(
                "TOKEN_REVOKED: refresh_token ausente; reconecte o Google Drive.".to_string(),
            );
        };
        #[derive(Deserialize)]
        struct RefreshResp {
            access_token: String,
            expires_in: Option<i64>,
        }
        let resp = self
            .client
            .post(&self.endpoints.token_url)
            .form(&[
                ("grant_type", "refresh_token"),
                ("client_id", self.client_id.as_str()),
                ("refresh_token", refresh.as_str()),
            ])
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha ao renovar token OAuth: {e}"))?;
        let status = resp.status();
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if !status.is_success() {
            return Err(Self::map_drive_http_error(
                status,
                &String::from_utf8_lossy(&bytes),
            ));
        }
        let parsed: RefreshResp = serde_json::from_slice(&bytes)
            .map_err(|_| "STORAGE_ERR_NETWORK: Resposta JSON de refresh inválida.".to_string())?;
        creds.access_token.zeroize();
        creds.access_token = parsed.access_token;
        creds.expires_at_unix_secs = parsed
            .expires_in
            .map(|secs| chrono::Utc::now().timestamp().saturating_add(secs));
        Ok(())
    }

    async fn fetch_account_hint(&self, access_token: &str) -> Result<String, String> {
        let url = format!("{}?fields=user(emailAddress)", self.endpoints.about_url);
        let resp = self
            .client
            .get(&url)
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if !resp.status().is_success() {
            return Err("about failed".to_string());
        }
        let val: serde_json::Value = resp.json().await.map_err(|_| "invalid json".to_string())?;
        let email = val
            .get("user")
            .and_then(|u| u.get("emailAddress"))
            .and_then(|v| v.as_str())
            .unwrap_or("google-drive-account");
        Ok(mask_email_hint(email))
    }

    pub async fn ensure_app_folder(&self, access_token: &str) -> Result<String, String> {
        let query = format!(
            "name = '{DEVOS_DRIVE_APP_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
        );
        let resp = self
            .client
            .get(&self.endpoints.files_url)
            .query(&[("q", query.as_str()), ("fields", "files(id,name)")])
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        let status = resp.status();
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if !status.is_success() {
            return Err(Self::map_drive_http_error(
                status,
                &String::from_utf8_lossy(&bytes),
            ));
        }
        let val: serde_json::Value = serde_json::from_slice(&bytes)
            .map_err(|_| "STORAGE_ERR_NETWORK: JSON inválido em files.list.".to_string())?;
        if let Some(id) = val
            .get("files")
            .and_then(|f| f.as_array())
            .and_then(|arr| arr.first())
            .and_then(|item| item.get("id"))
            .and_then(|v| v.as_str())
        {
            return Ok(id.to_string());
        }

        // Cria pasta exclusiva do app (`drive.file`)
        let body = serde_json::json!({
            "name": DEVOS_DRIVE_APP_FOLDER_NAME,
            "mimeType": "application/vnd.google-apps.folder",
        });
        let create_resp = self
            .client
            .post(&self.endpoints.files_url)
            .bearer_auth(access_token)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        let c_status = create_resp.status();
        let c_bytes = create_resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if !c_status.is_success() {
            return Err(Self::map_drive_http_error(
                c_status,
                &String::from_utf8_lossy(&c_bytes),
            ));
        }
        let created: serde_json::Value = serde_json::from_slice(&c_bytes)
            .map_err(|_| "STORAGE_ERR_NETWORK: JSON inválido ao criar pasta Drive.".to_string())?;
        created
            .get("id")
            .and_then(|v| v.as_str())
            .map(ToOwned::to_owned)
            .ok_or_else(|| "STORAGE_ERR_NETWORK: ID da pasta ausente no Google Drive.".to_string())
    }

    pub async fn list_folder_files(
        &self,
        access_token: &str,
        folder_id: &str,
    ) -> Result<Vec<RemoteFileMeta>, String> {
        let q = format!("'{folder_id}' in parents and trashed = false");
        let resp = self
            .client
            .get(&self.endpoints.files_url)
            .query(&[
                ("q", q.as_str()),
                ("fields", "files(id,name,size)"),
                ("pageSize", "1000"),
            ])
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        let status = resp.status();
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if bytes.len() > MAX_PROVIDER_JSON_BYTES {
            return Err("STORAGE_ERR_VALIDATION: Listagem do Drive excedeu 16 MiB.".to_string());
        }
        if !status.is_success() {
            return Err(Self::map_drive_http_error(
                status,
                &String::from_utf8_lossy(&bytes),
            ));
        }
        let val: serde_json::Value = serde_json::from_slice(&bytes)
            .map_err(|_| "STORAGE_ERR_NETWORK: Resposta inválida de listagem Drive.".to_string())?;
        let mut out = Vec::new();
        if let Some(arr) = val.get("files").and_then(|f| f.as_array()) {
            for item in arr {
                if let (Some(id), Some(name)) = (
                    item.get("id").and_then(|v| v.as_str()),
                    item.get("name").and_then(|v| v.as_str()),
                ) {
                    let size = item
                        .get("size")
                        .and_then(|v| {
                            v.as_str()
                                .and_then(|s| s.parse::<u64>().ok())
                                .or_else(|| v.as_u64())
                        })
                        .unwrap_or(0);
                    out.push(RemoteFileMeta {
                        remote_ref: id.to_string(),
                        name: name.to_string(),
                        size_bytes: size,
                    });
                }
            }
        }
        Ok(out)
    }

    /// Publica um arquivo estritamente **imutável** (*append-only* `files.create` multipart).
    pub async fn upload_immutable_file(
        &self,
        access_token: &str,
        folder_id: &str,
        file_name: &str,
        bytes: Vec<u8>,
    ) -> Result<String, String> {
        let meta_json = serde_json::json!({
            "name": file_name,
            "parents": [folder_id],
        });
        let boundary = format!("devos_{}", uuid::Uuid::new_v4().simple());
        let mut body = Vec::with_capacity(bytes.len() + 512);
        body.extend_from_slice(
            format!(
                "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{}\r\n--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n",
                meta_json
            )
            .as_bytes(),
        );
        body.extend_from_slice(&bytes);
        body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

        let resp = self
            .client
            .post(format!(
                "{}?uploadType=multipart",
                self.endpoints.upload_url
            ))
            .bearer_auth(access_token)
            .header(
                reqwest::header::CONTENT_TYPE,
                format!("multipart/related; boundary={boundary}"),
            )
            .body(body)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha no upload Google Drive: {e}"))?;
        let status = resp.status();
        let resp_bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if !status.is_success() {
            return Err(Self::map_drive_http_error(
                status,
                &String::from_utf8_lossy(&resp_bytes),
            ));
        }
        let val: serde_json::Value = serde_json::from_slice(&resp_bytes)
            .map_err(|_| "STORAGE_ERR_NETWORK: JSON inválido no upload Drive.".to_string())?;
        val.get("id")
            .and_then(|v| v.as_str())
            .map(ToOwned::to_owned)
            .ok_or_else(|| "STORAGE_ERR_NETWORK: file_id ausente na resposta do Drive.".to_string())
    }

    pub async fn download_file_bytes(
        &self,
        access_token: &str,
        file_id: &str,
        max_bytes: usize,
    ) -> Result<Vec<u8>, String> {
        let url = format!("{}/{}?alt=media", self.endpoints.files_url, file_id);
        let resp = self
            .client
            .get(&url)
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha no download Google Drive: {e}"))?;
        let status = resp.status();
        if !status.is_success() {
            let err_bytes = resp.bytes().await.unwrap_or_default();
            return Err(Self::map_drive_http_error(
                status,
                &String::from_utf8_lossy(&err_bytes),
            ));
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        if bytes.len() > max_bytes {
            return Err(format!(
                "STORAGE_ERR_VALIDATION: Arquivo remoto excede limite seguro de {max_bytes} bytes."
            ));
        }
        Ok(bytes.to_vec())
    }

    pub async fn delete_remote_file(
        &self,
        access_token: &str,
        file_id: &str,
    ) -> Result<(), String> {
        let url = format!("{}/{}", self.endpoints.files_url, file_id);
        let resp = self
            .client
            .delete(&url)
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: {e}"))?;
        let status = resp.status();
        if !status.is_success() && status != reqwest::StatusCode::NOT_FOUND {
            let err_bytes = resp.bytes().await.unwrap_or_default();
            return Err(Self::map_drive_http_error(
                status,
                &String::from_utf8_lossy(&err_bytes),
            ));
        }
        Ok(())
    }
}

/// Mascara e-mail para evitar PII completa em `account_hint` e logs.
pub fn mask_email_hint(email: &str) -> String {
    let trimmed = email.trim();
    let Some((local, domain)) = trimmed.split_once('@') else {
        return "google-account".to_string();
    };
    let prefix: String = local.chars().take(2).collect();
    format!("{prefix}***@{domain}")
}

/// Repositório remoto em memória thread-safe (exclusivo para testes automatizados locais).
#[cfg(test)]
#[derive(Clone, Default)]
pub struct InMemoryRemoteStore {
    files: std::sync::Arc<std::sync::Mutex<std::collections::HashMap<String, (String, Vec<u8>)>>>,
}

#[cfg(test)]
impl InMemoryRemoteStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn insert(&self, name: String, bytes: Vec<u8>) -> String {
        let id = uuid::Uuid::new_v4().to_string();
        if let Ok(mut g) = self.files.lock() {
            g.insert(id.clone(), (name, bytes));
        }
        id
    }

    pub fn list(&self) -> Vec<RemoteFileMeta> {
        self.files
            .lock()
            .map(|g| {
                g.iter()
                    .map(|(id, (name, bytes))| RemoteFileMeta {
                        remote_ref: id.clone(),
                        name: name.clone(),
                        size_bytes: bytes.len() as u64,
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn get(&self, id: &str) -> Option<Vec<u8>> {
        self.files
            .lock()
            .ok()
            .and_then(|g| g.get(id).map(|(_, b)| b.clone()))
    }

    pub fn remove(&self, id: &str) -> bool {
        self.files
            .lock()
            .map(|mut g| g.remove(id).is_some())
            .unwrap_or(false)
    }
}
