//! Validador anti-SSRF obrigatório (`ProviderEndpointValidator` + `PinnedPublicIpResolver`)
//! com desativação determinística de proxies ambientais (`.no_proxy()`).
//!
//! Especificação normativa: Seção 6.4 e `A-13` base de `docs/architecture/storage-custody-architecture.md`.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;

use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::redirect::Policy;
use url::Url;

pub const DEFAULT_CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
pub const DEFAULT_READ_TIMEOUT: Duration = Duration::from_secs(30);
pub const MAX_PROVIDER_JSON_BYTES: usize = 16 * 1024 * 1024; // 16 MiB

/// Hosts oficiais permitidos para o conector Google Drive (Fase 3).
pub const GOOGLE_DRIVE_ALLOWED_HOSTS: &[&str] = &[
    "accounts.google.com",
    "oauth2.googleapis.com",
    "www.googleapis.com",
];

/// Allowlist preparada para a evolução institucional da ASPPIBRA (Fase 4).
pub const ASPPIBRA_MANAGED_ALLOWED_HOSTS: &[&str] = &["api.asppibra.com"];

/// Rejeita qualquer endereço IPv4/IPv6 não-público ou reservado (loopback, RFC1918,
/// link-local/metadata `169.254.0.0/16`, CGNAT `100.64.0.0/10`, ULA `fc00::/7`,
/// multicast, broadcast, unspecified e IPv4-mapped IPv6 `::ffff:0:0/96` sobre faixas proibidas).
pub fn is_forbidden_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_forbidden_ipv4(v4),
        IpAddr::V6(v6) => is_forbidden_ipv6(v6),
    }
}

pub fn is_forbidden_ipv4(v4: Ipv4Addr) -> bool {
    let octets = v4.octets();
    // 0.0.0.0/8 (unspecified / "this host")
    if octets[0] == 0 {
        return true;
    }
    // 10.0.0.0/8 (RFC1918)
    if octets[0] == 10 {
        return true;
    }
    // 100.64.0.0/10 (CGNAT RFC6598)
    if octets[0] == 100 && (64..=127).contains(&octets[1]) {
        return true;
    }
    // 127.0.0.0/8 (loopback)
    if octets[0] == 127 {
        return true;
    }
    // 169.254.0.0/16 (link-local + cloud metadata 169.254.169.254)
    if octets[0] == 169 && octets[1] == 254 {
        return true;
    }
    // 172.16.0.0/12 (RFC1918)
    if octets[0] == 172 && (16..=31).contains(&octets[1]) {
        return true;
    }
    // 192.0.0.0/24 (IETF protocol assignments) & 192.0.2.0/24 (TEST-NET-1)
    if octets[0] == 192 && octets[1] == 0 && (octets[2] == 0 || octets[2] == 2) {
        return true;
    }
    // 192.168.0.0/16 (RFC1918)
    if octets[0] == 192 && octets[1] == 168 {
        return true;
    }
    // 198.18.0.0/15 (benchmarking) & 198.51.100.0/24 (TEST-NET-2)
    if octets[0] == 198 && (octets[1] == 18 || octets[1] == 19) {
        return true;
    }
    if octets[0] == 198 && octets[1] == 51 && octets[2] == 100 {
        return true;
    }
    // 203.0.113.0/24 (TEST-NET-3)
    if octets[0] == 203 && octets[1] == 0 && octets[2] == 113 {
        return true;
    }
    // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved + 255.255.255.255 broadcast)
    if octets[0] >= 224 {
        return true;
    }
    false
}

pub fn is_forbidden_ipv6(v6: Ipv6Addr) -> bool {
    if v6.is_loopback() || v6.is_unspecified() || v6.is_multicast() {
        return true;
    }
    // Desempacota IPv4-mapped IPv6 (`::ffff:a.b.c.d`) e aplica exatamente as regras IPv4!
    if let Some(mapped_v4) = v6.to_ipv4_mapped() {
        return is_forbidden_ipv4(mapped_v4);
    }
    let segs = v6.segments();
    // fc00::/7 (Unique Local Address — ULA)
    if (segs[0] & 0xfe00) == 0xfc00 {
        return true;
    }
    // fe80::/10 (Link-local)
    if (segs[0] & 0xffc0) == 0xfe80 {
        return true;
    }
    // 2001:db8::/32 (documentation)
    if segs[0] == 0x2001 && segs[1] == 0x0db8 {
        return true;
    }
    // ::a.b.c.d (IPv4-compatible deprecated)
    if segs[0..6] == [0, 0, 0, 0, 0, 0] {
        return true;
    }
    false
}

/// Valida um conjunto de endereços `SocketAddr` resolvidos, recusando lista vazia ou qualquer IP proibido.
pub fn validate_resolved_addrs(
    host: &str,
    addrs: &[SocketAddr],
) -> Result<Vec<SocketAddr>, String> {
    if addrs.is_empty() {
        return Err(format!(
            "STORAGE_ERR_SSRF_BLOCKED: Resolução DNS vazia para '{host}'."
        ));
    }
    for addr in addrs {
        if is_forbidden_ip(addr.ip()) {
            return Err(format!(
                "STORAGE_ERR_SSRF_BLOCKED: Endereço IP proibido ({}) resolvido para '{host}'.",
                addr.ip()
            ));
        }
    }
    Ok(addrs.to_vec())
}

/// Resolvedor DNS com pinning contra DNS rebinding.
#[derive(Clone)]
pub struct PinnedPublicIpResolver {
    pinned_addrs: Vec<SocketAddr>,
    expected_host: String,
}

impl PinnedPublicIpResolver {
    pub fn from_validated_addrs(
        expected_host: String,
        addrs: Vec<SocketAddr>,
    ) -> Result<Self, String> {
        let valid = validate_resolved_addrs(&expected_host, &addrs)?;
        Ok(Self {
            pinned_addrs: valid,
            expected_host: expected_host.to_ascii_lowercase(),
        })
    }

    pub async fn resolve_and_pin(host: &str, port: u16) -> Result<Self, String> {
        let lookup = tokio::net::lookup_host((host, port))
            .await
            .map_err(|e| format!("STORAGE_ERR_NETWORK: Falha DNS para '{host}': {e}"))?;
        let addrs: Vec<SocketAddr> = lookup.collect();
        Self::from_validated_addrs(host.to_string(), addrs)
    }

    pub fn pinned_addrs(&self) -> &[SocketAddr] {
        &self.pinned_addrs
    }
}

impl Resolve for PinnedPublicIpResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host_lc = name.as_str().to_ascii_lowercase();
        if host_lc != self.expected_host {
            let err: Box<dyn std::error::Error + Send + Sync> = Box::new(std::io::Error::new(
                std::io::ErrorKind::PermissionDenied,
                format!("STORAGE_ERR_SSRF_BLOCKED: Host '{host_lc}' diverge do host fixado."),
            ));
            return Box::pin(async move { Err(err) });
        }
        let addrs = self.pinned_addrs.clone();
        Box::pin(async move {
            let iter: Addrs = Box::new(addrs.into_iter());
            Ok(iter)
        })
    }
}

/// Resolvedor DNS dinâmico que revalida todo IP público a cada consulta (para clientes com allowlist).
#[derive(Clone, Default)]
pub struct ValidatingPublicDnsResolver;

impl Resolve for ValidatingPublicDnsResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().to_string();
        Box::pin(async move {
            let lookup = tokio::net::lookup_host((host.as_str(), 443))
                .await
                .map_err(|e| -> Box<dyn std::error::Error + Send + Sync> { Box::new(e) })?;
            let addrs: Vec<SocketAddr> = lookup.collect();
            let valid = validate_resolved_addrs(&host, &addrs).map_err(
                |e| -> Box<dyn std::error::Error + Send + Sync> {
                    Box::new(std::io::Error::new(std::io::ErrorKind::PermissionDenied, e))
                },
            )?;
            let iter: Addrs = Box::new(valid.into_iter());
            Ok(iter)
        })
    }
}

/// Validador central de endpoints remotos (`.no_proxy()`, `Policy::none()`, HTTPS:443, allowlist).
pub struct ProviderEndpointValidator;

impl ProviderEndpointValidator {
    /// Valida estritamente uma URL de provedor: `https://`, porta `443`, sem credenciais/query/fragmento
    /// e hostname presente em `allowed_hosts`.
    pub fn validate_https_endpoint(raw_url: &str, allowed_hosts: &[&str]) -> Result<Url, String> {
        let trimmed = raw_url.trim();
        let parsed = Url::parse(trimmed)
            .map_err(|_| "STORAGE_ERR_SSRF_BLOCKED: URL de endpoint inválida.".to_string())?;

        if parsed.scheme() != "https" {
            return Err(
                "STORAGE_ERR_SSRF_BLOCKED: Apenas esquema HTTPS estrito é permitido em endpoints remotos."
                    .to_string(),
            );
        }

        if let Some(port) = parsed.port()
            && port != 443
        {
            return Err(
                "STORAGE_ERR_SSRF_BLOCKED: Apenas a porta HTTPS padrão 443 é permitida."
                    .to_string(),
            );
        }

        if !parsed.username().is_empty() || parsed.password().is_some() {
            return Err(
                "STORAGE_ERR_SSRF_BLOCKED: Credenciais embutidas na URL são proibidas.".to_string(),
            );
        }

        if parsed.query().is_some() || parsed.fragment().is_some() {
            return Err(
                "STORAGE_ERR_SSRF_BLOCKED: Query string ou fragmento não são permitidos na URL base."
                    .to_string(),
            );
        }

        let host = parsed
            .host_str()
            .ok_or_else(|| "STORAGE_ERR_SSRF_BLOCKED: Hostname ausente na URL.".to_string())?
            .to_ascii_lowercase();

        // Bloqueia IP literal diretamente (endpoints devem usar hostnames em allowlist).
        if host.parse::<IpAddr>().is_ok()
            || host
                .trim_start_matches('[')
                .trim_end_matches(']')
                .parse::<IpAddr>()
                .is_ok()
        {
            return Err(
                "STORAGE_ERR_SSRF_BLOCKED: Endereços IP literais são proibidos em endpoints remotos."
                    .to_string(),
            );
        }

        if !allowed_hosts
            .iter()
            .any(|allowed| allowed.eq_ignore_ascii_case(&host))
        {
            return Err(format!(
                "STORAGE_ERR_SSRF_BLOCKED: Host '{host}' fora da allowlist homologada."
            ));
        }

        Ok(parsed)
    }

    /// Constrói `reqwest::Client` endurecido com **`.no_proxy()`**, **`Policy::none()`**, timeouts
    /// rígidos e resolução DNS validada/fixada.
    pub fn build_hardened_client_with_resolver<R>(resolver: R) -> Result<reqwest::Client, String>
    where
        R: Resolve + 'static,
    {
        reqwest::Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .connect_timeout(DEFAULT_CONNECT_TIMEOUT)
            .read_timeout(DEFAULT_READ_TIMEOUT)
            .dns_resolver(Arc::new(resolver))
            .build()
            .map_err(|e| {
                format!("STORAGE_ERR_NETWORK: Falha ao construir cliente HTTP seguro: {e}")
            })
    }

    /// Constrói cliente padrão para hosts públicos em allowlist (revalida DNS público em toda chamada).
    pub fn build_hardened_public_client() -> Result<reqwest::Client, String> {
        Self::build_hardened_client_with_resolver(ValidatingPublicDnsResolver)
    }

    /// Valida um endpoint com DNS pinning imediato e retorna `(Url, reqwest::Client)`.
    pub async fn validate_and_build_pinned_client(
        raw_url: &str,
        allowed_hosts: &[&str],
    ) -> Result<(Url, reqwest::Client), String> {
        let url = Self::validate_https_endpoint(raw_url, allowed_hosts)?;
        let host = url.host_str().expect("validado acima").to_string();
        let resolver = PinnedPublicIpResolver::resolve_and_pin(&host, 443).await?;
        let client = Self::build_hardened_client_with_resolver(resolver)?;
        Ok((url, client))
    }

    /// Helper exclusivo de testes para mocks loopback locais — **mantém `.no_proxy()` e `Policy::none()`**
    /// para comprovar em testes que `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY` são sempre ignorados.
    #[cfg(test)]
    pub fn build_loopback_test_client() -> Result<reqwest::Client, String> {
        reqwest::Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(5))
            .read_timeout(Duration::from_secs(5))
            .build()
            .map_err(|e| {
                format!("STORAGE_ERR_NETWORK: Falha ao criar cliente loopback de teste: {e}")
            })
    }
}
