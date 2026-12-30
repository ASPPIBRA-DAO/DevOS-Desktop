//! Cliente HTTP assíncrono para a API RPC local do Kubo (porta 5001).
//!
//! A comunicação é estritamente vinculada a interfaces de loopback (`127.0.0.1`, `::1`, `localhost`),
//! sem uso de proxies externos, sem seguimento de redirects HTTP e sem exposição de rotas administrativas à rede pública.

use reqwest::multipart::{Form, Part};
use reqwest::redirect::Policy;
use reqwest::{Body, Client, Response};
use sha2::Digest;
use std::collections::HashSet;
use std::ops::ControlFlow;
use std::time::Duration;

use super::models::{
    IpfsAllPinsVerifyResult, IpfsBandwidthStats, IpfsDaemonStatus, IpfsPeerDirection, IpfsPinType,
    IpfsProviderPeer, IpfsSwarmPeer, IpfsSwarmPeersSnapshot, KUBO_ROUTING_EVENT_FINAL_PEER,
    KUBO_ROUTING_EVENT_PEER_RESPONSE, KUBO_ROUTING_EVENT_PROVIDER, KUBO_ROUTING_EVENT_QUERY_ERROR,
    KuboAddResponse, KuboConnectionDirection, KuboIdResponse, KuboPinAddResponse,
    KuboPinLsResponse, KuboPinRmResponse, KuboPinVerifyItem, KuboRefsItem, KuboRepoStatResponse,
    KuboRoutingEventType, KuboRoutingFindprovsItem, KuboRpcError, KuboStatsBwResponse,
    KuboSwarmPeersResponse, KuboVersionResponse, PinVerifyEvaluation, RoutingFindProvsOutcome,
};

pub const DEFAULT_KUBO_RPC_BASE_URL: &str = "http://127.0.0.1:5001/api/v0";

const STATUS_TIMEOUT_SECS: u64 = 2;
const SWARM_PEERS_DETAILED_TIMEOUT_SECS: u64 = 4;
const REPO_STAT_FULL_TIMEOUT_SECS: u64 = 30;
const CONNECT_TIMEOUT_SECS: u64 = 10;
const STREAM_IDLE_TIMEOUT_SECS: u64 = 30;
const RPC_OPERATION_TIMEOUT_SECS: u64 = 30;
const PIN_ADD_HEADERS_TIMEOUT_SECS: u64 = 300;
const PIN_VERIFY_TIMEOUT_SECS: u64 = 300;
const DEFAULT_FINDPROVS_TIMEOUT_SECS: u64 = 10;
const FINDPROVS_HTTP_SLACK_SECS: u64 = 5;

const CHUNK_STREAM_BUFFER_BYTES: usize = 65_536; // 64 KiB fixos por iteração de leitura
const MAX_HTTP_LINE_BYTES: usize = 8_192;
const MAX_NDJSON_AUDIT_LINE_BYTES: usize = 256 * 1024; // 256 KiB para linhas extensas de pin/verify e findprovs
const MAX_RPC_JSON_BODY_BYTES: usize = 4 * 1024 * 1024; // 4 MiB máximo para respostas JSON RPC
const MAX_HTTP_HEADERS_COUNT: usize = 128;
const MAX_ERROR_BODY_BYTES: usize = 16_384;
const MAX_ERROR_SNIPPET_BYTES: usize = 256;
const MAX_SINGLE_CHUNK_BYTES: u64 = 1_073_741_824; // 1 GiB por frame chunked individual
const MAX_CID_LENGTH: usize = 256;
const MAX_MULTIADDR_LENGTH: usize = 1_024;

#[derive(Clone, Debug)]
pub struct KuboClient {
    base_url: String,
    target_host: String,
    target_port: u16,
    target_base_path: String,
    client: Client,
    connect_timeout: Duration,
    stream_idle_timeout: Duration,
    max_transfer_timeout: Option<Duration>,
    routing_findprovs_timeout: Duration,
    pin_verify_timeout: Duration,
}

impl KuboClient {
    pub fn new() -> Result<Self, String> {
        Self::with_base_url(DEFAULT_KUBO_RPC_BASE_URL)
    }

    pub fn with_base_url(base_url: impl Into<String>) -> Result<Self, String> {
        let base_url_str = base_url.into();
        let (target_host, target_port, target_base_path) = parse_http_target(&base_url_str)?;

        let connect_timeout = Duration::from_secs(CONNECT_TIMEOUT_SECS);
        let stream_idle_timeout = Duration::from_secs(STREAM_IDLE_TIMEOUT_SECS);

        let client = Self::build_http_client(connect_timeout)?;

        Ok(Self {
            base_url: base_url_str,
            target_host,
            target_port,
            target_base_path,
            client,
            connect_timeout,
            stream_idle_timeout,
            max_transfer_timeout: None,
            routing_findprovs_timeout: Duration::from_secs(DEFAULT_FINDPROVS_TIMEOUT_SECS),
            pin_verify_timeout: Duration::from_secs(PIN_VERIFY_TIMEOUT_SECS),
        })
    }

    fn build_http_client(connect_timeout: Duration) -> Result<Client, String> {
        Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .connect_timeout(connect_timeout)
            .build()
            .map_err(|e| {
                format!("Falha ao construir cliente HTTP Kubo (no_proxy + sem redirects): {e}")
            })
    }

    /// Configura timeouts customizados de conexão, inatividade e teto total opcional
    /// (utilizado em testes determinísticos de timeout).
    pub fn with_stream_timeouts(
        self,
        connect_timeout: Duration,
        stream_idle_timeout: Duration,
        transfer_timeout: Duration,
    ) -> Result<Self, String> {
        self.with_idle_and_optional_max_timeout(
            connect_timeout,
            stream_idle_timeout,
            Some(transfer_timeout),
        )
    }

    /// Configura o timeout de inatividade por chunk/leitura mantendo teto total desabilitado (`None`) ou opcional.
    pub fn with_idle_and_optional_max_timeout(
        mut self,
        connect_timeout: Duration,
        stream_idle_timeout: Duration,
        max_transfer_timeout: Option<Duration>,
    ) -> Result<Self, String> {
        self.client = Self::build_http_client(connect_timeout)?;
        self.connect_timeout = connect_timeout;
        self.stream_idle_timeout = stream_idle_timeout;
        self.max_transfer_timeout = max_transfer_timeout;
        Ok(self)
    }

    /// Configura o timeout da busca de provedores na DHT (`/api/v0/routing/findprovs`, padrão `10s`).
    pub fn with_routing_findprovs_timeout(mut self, timeout: Duration) -> Self {
        self.routing_findprovs_timeout = timeout;
        self
    }

    #[cfg(test)]
    pub(crate) fn with_pin_verify_timeout(mut self, timeout: Duration) -> Self {
        self.pin_verify_timeout = timeout;
        self
    }

    /// Constrói a URL completa de um endpoint RPC usando o destino loopback já validado na inicialização.
    fn endpoint_url(&self, subpath: &str) -> String {
        let host_authority = format_host_for_authority(&self.target_host);
        let clean_sub = subpath.trim_start_matches('/');
        if self.target_base_path.is_empty() {
            format!("http://{host_authority}:{}/{clean_sub}", self.target_port)
        } else {
            format!(
                "http://{host_authority}:{}{}/{clean_sub}",
                self.target_port, self.target_base_path
            )
        }
    }

    /// Verifica de forma não bloqueante se o daemon Kubo está respondendo na rota `/version`.
    pub async fn is_alive(&self) -> bool {
        let url = self.endpoint_url("version");
        match self
            .client
            .post(&url)
            .timeout(Duration::from_secs(STATUS_TIMEOUT_SECS))
            .send()
            .await
        {
            Ok(res) => res.status().is_success(),
            Err(_) => false,
        }
    }

    /// Solicita encerramento gracioso ao daemon Kubo via `/api/v0/shutdown`.
    ///
    /// Fonte: Kubo RPC API Reference (`/api/v0/shutdown` — `https://docs.ipfs.tech/reference/kubo/rpc/#api-v0-shutdown`).
    pub async fn shutdown(&self) -> Result<(), String> {
        let url = self.endpoint_url("shutdown");
        let res = self
            .client
            .post(&url)
            .timeout(Duration::from_secs(STATUS_TIMEOUT_SECS))
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/shutdown): {e}"))?;

        let _ = ensure_success_status(res, "/shutdown", self.stream_idle_timeout).await?;
        Ok(())
    }

    async fn rpc_json<T: serde::de::DeserializeOwned>(
        &self,
        subpath: &str,
        query: &[(&str, &str)],
        op_timeout: Duration,
        max_body_bytes: usize,
        decode_err_label: &str,
    ) -> Result<T, String> {
        let url = self.endpoint_url(subpath);
        let endpoint = format!("/{subpath}");
        let mut req = self.client.post(&url).timeout(op_timeout);
        if !query.is_empty() {
            req = req.query(query);
        }

        let res = req
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC ({endpoint}): {e}"))?;

        let res = ensure_success_status(res, &endpoint, self.stream_idle_timeout).await?;
        let raw = read_bounded_json_body(res, self.stream_idle_timeout, max_body_bytes, &endpoint)
            .await?;

        serde_json::from_slice::<T>(&raw)
            .map_err(|e| format!("Falha ao decodificar {decode_err_label}: {e}"))
    }

    /// Obtém a versão do Kubo (`/api/v0/version`).
    pub(crate) async fn get_version(&self) -> Result<KuboVersionResponse, String> {
        self.rpc_json(
            "version",
            &[],
            Duration::from_secs(STATUS_TIMEOUT_SECS),
            MAX_RPC_JSON_BODY_BYTES,
            "versão do Kubo",
        )
        .await
    }

    /// Consulta a identificação do nó (`/api/v0/id`).
    pub(crate) async fn get_node_id(&self) -> Result<KuboIdResponse, String> {
        self.rpc_json(
            "id",
            &[],
            Duration::from_secs(STATUS_TIMEOUT_SECS),
            MAX_RPC_JSON_BODY_BYTES,
            "ID do nó",
        )
        .await
    }

    /// Consulta estatísticas completas do repositório local (`/api/v0/repo/stat`).
    pub(crate) async fn get_repo_stat(&self) -> Result<KuboRepoStatResponse, String> {
        self.fetch_repo_stat(false).await
    }

    /// Consulta apenas métricas rápidas de tamanho do repositório (`/api/v0/repo/stat?size-only=true`),
    /// evitando contagem completa de blocos durante o polling periódico de telemetria.
    pub(crate) async fn get_repo_stat_size_only(&self) -> Result<KuboRepoStatResponse, String> {
        self.fetch_repo_stat(true).await
    }

    async fn fetch_repo_stat(&self, size_only: bool) -> Result<KuboRepoStatResponse, String> {
        let timeout = if size_only {
            Duration::from_secs(STATUS_TIMEOUT_SECS)
        } else {
            Duration::from_secs(REPO_STAT_FULL_TIMEOUT_SECS)
        };
        let query: &[(&str, &str)] = if size_only {
            &[("size-only", "true")]
        } else {
            &[]
        };
        self.rpc_json(
            "repo/stat",
            query,
            timeout,
            MAX_RPC_JSON_BODY_BYTES,
            "status do repositório",
        )
        .await
    }

    /// Consulta os peers conectados na rede (`/api/v0/swarm/peers`).
    pub(crate) async fn get_swarm_peers(&self) -> Result<KuboSwarmPeersResponse, String> {
        self.rpc_json(
            "swarm/peers",
            &[],
            Duration::from_secs(STATUS_TIMEOUT_SECS),
            MAX_RPC_JSON_BODY_BYTES,
            "lista de peers",
        )
        .await
    }

    /// Consulta os peers conectados no enxame P2P com latência, direção e streams ativos.
    pub async fn get_swarm_peers_detailed(&self) -> Result<IpfsSwarmPeersSnapshot, String> {
        let resp: KuboSwarmPeersResponse = self
            .rpc_json(
                "swarm/peers",
                &[
                    ("latency", "true"),
                    ("streams", "true"),
                    ("direction", "true"),
                    ("verbose", "true"),
                ],
                Duration::from_secs(SWARM_PEERS_DETAILED_TIMEOUT_SECS),
                MAX_RPC_JSON_BODY_BYTES,
                "peers detalhados do enxame",
            )
            .await?;

        Ok(build_swarm_peers_snapshot(resp))
    }

    /// Consulta métricas de largura de banda no Kubo (`/api/v0/stats/bw`, opcionalmente filtrado por `?proto=`).
    pub(crate) async fn get_bandwidth_stats(
        &self,
        proto: Option<&str>,
    ) -> Result<KuboStatsBwResponse, String> {
        let query: Vec<(&str, &str)> = match proto {
            Some(p) => vec![("proto", p)],
            None => Vec::new(),
        };
        self.rpc_json(
            "stats/bw",
            &query,
            Duration::from_secs(STATUS_TIMEOUT_SECS),
            MAX_RPC_JSON_BODY_BYTES,
            "estatísticas de largura de banda",
        )
        .await
    }

    /// Consolida telemetria real de largura de banda P2P separando Bitswap (blocos) de sinalização/rotas.
    pub async fn query_bandwidth_stats(&self) -> Result<IpfsBandwidthStats, String> {
        let total = self.get_bandwidth_stats(None).await?;
        let total_in_bytes = sanitize_non_negative_u64(total.total_in);
        let total_out_bytes = sanitize_non_negative_u64(total.total_out);
        let rate_in = sanitize_non_negative_rate(total.rate_in);
        let rate_out = sanitize_non_negative_rate(total.rate_out);

        let (raw_bitswap_in, raw_bitswap_out) = if rate_in > 0.0 || rate_out > 0.0 {
            let (bs12, bs11, bs10) = tokio::join!(
                self.get_bandwidth_stats(Some("/ipfs/bitswap/1.2.0")),
                self.get_bandwidth_stats(Some("/ipfs/bitswap/1.1.0")),
                self.get_bandwidth_stats(Some("/ipfs/bitswap/1.0.0")),
            );
            let mut sum_in = 0.0;
            let mut sum_out = 0.0;
            for item in [bs12, bs11, bs10].into_iter().flatten() {
                sum_in += sanitize_non_negative_rate(item.rate_in);
                sum_out += sanitize_non_negative_rate(item.rate_out);
            }
            (sum_in, sum_out)
        } else {
            (0.0, 0.0)
        };

        let bitswap_in = raw_bitswap_in.min(rate_in);
        let bitswap_out = raw_bitswap_out.min(rate_out);
        let signaling_in = (rate_in - bitswap_in).max(0.0);
        let signaling_out = (rate_out - bitswap_out).max(0.0);

        Ok(IpfsBandwidthStats {
            total_in_bytes,
            total_out_bytes,
            rate_in_bytes_per_sec: rate_in,
            rate_out_bytes_per_sec: rate_out,
            bitswap_rate_in_bytes_per_sec: bitswap_in,
            bitswap_rate_out_bytes_per_sec: bitswap_out,
            signaling_rate_in_bytes_per_sec: signaling_in,
            signaling_rate_out_bytes_per_sec: signaling_out,
            sampled_at_utc: chrono::Utc::now().to_rfc3339(),
        })
    }

    /// Conecta o nó local a um peer específico via multiaddr (`/api/v0/swarm/connect?arg=<multiaddr>`).
    pub async fn swarm_connect(&self, multiaddr: &str) -> Result<(), String> {
        let valid_multiaddr = validate_multiaddr(multiaddr)?;
        let url = self.endpoint_url("swarm/connect");

        let res = self
            .client
            .post(&url)
            .query(&[("arg", valid_multiaddr)])
            .timeout(self.connect_timeout)
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/swarm/connect): {e}"))?;

        let _ = ensure_success_status(res, "/swarm/connect", self.stream_idle_timeout).await?;
        Ok(())
    }

    /// Consolida o status operacional completo do nó local.
    ///
    /// Utiliza `/version` como sonda única de disponibilidade e executa `/id`,
    /// `/repo/stat?size-only=true` e `/swarm/peers` em paralelo via `tokio::join!`.
    pub async fn query_daemon_status(&self) -> IpfsDaemonStatus {
        let version_info = match self.get_version().await {
            Ok(info) => info,
            Err(err) => {
                log::debug!(
                    "[IPFS Client] Sonda /version em '{}' indisponível: {err}",
                    self.base_url
                );
                return IpfsDaemonStatus::default();
            }
        };

        let (node_id_res, repo_stat_res, swarm_peers_res) = tokio::join!(
            self.get_node_id(),
            self.get_repo_stat_size_only(),
            self.get_swarm_peers()
        );

        let peers_count = match swarm_peers_res {
            Ok(s) => Some(
                s.peers
                    .map_or(0, |p| u32::try_from(p.len()).unwrap_or(u32::MAX)),
            ),
            Err(err) => {
                log::debug!("[IPFS Client] Falha parcial em /swarm/peers: {err}");
                None
            }
        };
        let (repo_size, storage_max_bytes) = match repo_stat_res {
            Ok(r) => (r.effective_repo_size(), r.effective_storage_max()),
            Err(err) => {
                log::debug!("[IPFS Client] Falha parcial em /repo/stat: {err}");
                (None, None)
            }
        };
        let (peer_id, addresses) = match node_id_res {
            Ok(n) => (n.id, n.addresses.filter(|list| !list.is_empty())),
            Err(err) => {
                log::debug!("[IPFS Client] Falha parcial em /id: {err}");
                (None, None)
            }
        };
        let version = version_info.version;

        IpfsDaemonStatus {
            running: true,
            peer_id,
            repo_size_bytes: repo_size,
            storage_max_bytes,
            peers_count,
            version,
            origin: None,
            addresses,
        }
    }

    /// Envia um fluxo de arquivo para o Kubo via `/api/v0/add` com timeout de inatividade
    /// e teto total opcional configurável.
    ///
    /// A leitura NDJSON incremental exige que a última linha não vazia contenha um `Hash` válido,
    /// mitigando streams truncados antes da conclusão.
    pub(crate) async fn add_file_multipart(
        &self,
        file_name: &str,
        body: Body,
        pin: bool,
    ) -> Result<KuboAddResponse, String> {
        let url = self.endpoint_url("add");
        let pin_str = if pin { "true" } else { "false" };
        let part = Part::stream(body).file_name(file_name.to_string());
        let form = Form::new().part("file", part);
        let idle_timeout = self.stream_idle_timeout;

        let transfer_fut = async {
            let req = self
                .client
                .post(&url)
                .query(&[("pin", pin_str), ("progress", "true")])
                .multipart(form);

            let res =
                tokio::time::timeout(Duration::from_secs(RPC_OPERATION_TIMEOUT_SECS), req.send())
                    .await
                    .map_err(|_| {
                        "Timeout ao aguardar resposta HTTP do Kubo RPC (/add).".to_string()
                    })?
                    .map_err(|e| format!("Falha de conexão com Kubo RPC (/add): {e}"))?;

            let res = ensure_success_status(res, "/add", idle_timeout).await?;

            let mut last_non_empty_obj: Option<KuboAddResponse> = None;

            consume_ndjson_stream_until(
                res,
                idle_timeout,
                MAX_HTTP_LINE_BYTES,
                "/add",
                |trimmed, _idx| {
                    let obj: KuboAddResponse = serde_json::from_str(trimmed).map_err(|e| {
                        let snippet = truncate_for_error(trimmed, MAX_ERROR_SNIPPET_BYTES);
                        format!("Falha ao decodificar linha JSON de /add ('{snippet}'): {e}")
                    })?;

                    if obj.r#type.as_deref() == Some("error")
                        || (obj.message.is_some() && obj.hash.is_none())
                    {
                        let msg = obj.message.unwrap_or_else(|| {
                            "Erro desconhecido informado pelo Kubo em /add".to_string()
                        });
                        return Err(format!(
                            "Kubo /api/v0/add encerrou com erro terminal: {msg}"
                        ));
                    }

                    last_non_empty_obj = Some(obj);
                    Ok(ControlFlow::Continue(()))
                },
            )
            .await?;

            let Some(terminal_obj) = last_non_empty_obj else {
                return Err(
                    "Stream de Kubo /api/v0/add encerrado vazio ou truncado sem emitir CID final."
                        .to_string(),
                );
            };

            let Some(ref cid_str) = terminal_obj.hash else {
                return Err(
                    "Stream de Kubo /api/v0/add truncado antes da conclusão: linha terminal não contém Hash final."
                        .to_string(),
                );
            };

            let _ = validate_cid(cid_str)?;
            Ok(terminal_obj)
        };

        if let Some(max_t) = self.max_transfer_timeout {
            tokio::time::timeout(max_t, transfer_fut)
                .await
                .map_err(|_| {
                    format!("Timeout total excedido ({max_t:?}) durante upload em /add.")
                })?
        } else {
            transfer_fut.await
        }
    }

    /// Executa a leitura de arquivo via `/api/v0/cat?arg=<cid>` gravando em `W: std::io::Write`
    /// apenas para buffers em memória não-bloqueantes (uso exclusivo em testes internos do crate;
    /// nunca utilizar com I/O síncrono de disco em runtime assíncrono).
    #[cfg(test)]
    pub(crate) async fn cat_to_writer<W: std::io::Write + Send>(
        &self,
        cid: &str,
        offline: bool,
        mut writer: W,
        hasher: &mut sha2::Sha256,
    ) -> Result<u64, String> {
        self.cat_with_output(cid, offline, CatOutput::SyncWriter(&mut writer), hasher)
            .await
    }

    /// Executa a leitura de `/api/v0/cat?arg=<cid>` enviando blocos de até 64 KiB por um canal limitado
    /// para uma tarefa `spawn_blocking` dedicada de escrita em disco, sem bloquear o runtime Tokio.
    pub(crate) async fn cat_to_channel(
        &self,
        cid: &str,
        offline: bool,
        tx: tokio::sync::mpsc::Sender<Vec<u8>>,
        hasher: &mut sha2::Sha256,
    ) -> Result<u64, String> {
        self.cat_with_output(cid, offline, CatOutput::BoundedChannel(tx), hasher)
            .await
    }

    /// Executa a leitura de `/api/v0/cat?arg=<cid>` descartando os bytes de forma 100% assíncrona
    /// e atualizando apenas o `Sha256` (utilizado pela auditoria offline de integridade).
    pub(crate) async fn cat_to_sink(
        &self,
        cid: &str,
        offline: bool,
        hasher: &mut sha2::Sha256,
    ) -> Result<u64, String> {
        self.cat_with_output(cid, offline, CatOutput::AsyncSink, hasher)
            .await
    }

    async fn cat_with_output<'a>(
        &self,
        cid: &str,
        offline: bool,
        output: CatOutput<'a>,
        hasher: &mut sha2::Sha256,
    ) -> Result<u64, String> {
        let valid_cid = validate_cid(cid)?;

        let fut = self.cat_to_output_inner(valid_cid, offline, output, hasher);

        if let Some(overall_timeout) = self.max_transfer_timeout {
            tokio::time::timeout(overall_timeout, fut)
                .await
                .map_err(|_| {
                    format!(
                        "Timeout total excedido ({overall_timeout:?}) durante leitura em streaming de /cat para o CID '{valid_cid}'."
                    )
                })?
        } else {
            fut.await
        }
    }

    async fn cat_to_output_inner<'a>(
        &self,
        valid_cid: &str,
        offline: bool,
        mut output: CatOutput<'a>,
        hasher: &mut sha2::Sha256,
    ) -> Result<u64, String> {
        let encoded_query = build_cat_query(valid_cid, offline);
        let request_target = format!("{}/cat?{encoded_query}", self.target_base_path);
        let header_timeout = Duration::from_secs(RPC_OPERATION_TIMEOUT_SECS);
        let idle_timeout = self.stream_idle_timeout;

        let (mut buf_reader, status_code, status_line, headers) = self
            .open_raw_http_post(&request_target, header_timeout, idle_timeout, "/cat")
            .await?;

        if status_code != 200 {
            let err_bytes = read_cat_error_body(
                &mut buf_reader,
                &headers,
                idle_timeout,
                MAX_ERROR_BODY_BYTES,
            )
            .await?;
            let raw_err = String::from_utf8_lossy(&err_bytes);
            let extracted = extract_kubo_error_message(&raw_err);

            return Err(format!(
                "Kubo RPC (/cat) retornou erro ({}): {}",
                status_line.trim(),
                truncate_for_error(&extracted, MAX_ERROR_SNIPPET_BYTES)
            ));
        }

        if let Some(err_msg) = headers.stream_error {
            return Err(format!(
                "Erro do Kubo recebido via cabeçalho HTTP (/cat): {err_msg}"
            ));
        }

        // 2. Decodificar corpo 200 conforme enquadramento validado (RFC 9112)
        if headers.is_chunked {
            decode_chunked_to_output_with_timeout(buf_reader, &mut output, hasher, idle_timeout)
                .await
        } else if let Some(len) = headers.content_length {
            let mut remaining = len;
            let mut buf = vec![0u8; CHUNK_STREAM_BUFFER_BYTES];
            while remaining > 0 {
                let to_read = std::cmp::min(remaining, buf.len() as u64) as usize;
                read_exact_with_idle_timeout(
                    &mut buf_reader,
                    &mut buf[..to_read],
                    idle_timeout,
                    "Timeout de inatividade ao ler corpo Content-Length de /cat.",
                    "Falha de transporte ao ler stream de dados",
                )
                .await?;

                hasher.update(&buf[..to_read]);
                output.write_chunk(&buf[..to_read], idle_timeout).await?;

                remaining -= to_read as u64;
            }
            Ok(len)
        } else {
            Err(
                "Protocolo HTTP violado em /cat: resposta 200 sem Transfer-Encoding: chunked e sem Content-Length."
                    .to_string(),
            )
        }
    }

    async fn open_raw_http_post(
        &self,
        request_target: &str,
        header_timeout: Duration,
        write_timeout: Duration,
        endpoint: &str,
    ) -> Result<
        (
            tokio::io::BufReader<tokio::net::TcpStream>,
            u16,
            String,
            HttpResponseHeaders,
        ),
        String,
    > {
        use tokio::io::{AsyncWriteExt, BufReader};

        let host = self.target_host.as_str();
        let port = self.target_port;

        let mut stream = tokio::time::timeout(
            self.connect_timeout,
            tokio::net::TcpStream::connect((host, port)),
        )
        .await
        .map_err(|_| format!("Timeout ao conectar ao daemon Kubo ({endpoint})"))?
        .map_err(|e| format!("Falha de conexão com Kubo em {host}:{port}: {e}"))?;

        let host_header = format!("{}:{}", format_host_for_authority(host), port);

        // RFC 7230/9112: TE: trailers e Connection: close, TE instruem o servidor Go a enviar trailers
        let req = format!(
            "POST {request_target} HTTP/1.1\r\n\
             Host: {host_header}\r\n\
             Connection: close, TE\r\n\
             TE: trailers\r\n\
             Accept-Encoding: identity\r\n\
             Content-Length: 0\r\n\
             \r\n"
        );

        tokio::time::timeout(write_timeout, stream.write_all(req.as_bytes()))
            .await
            .map_err(|_| format!("Timeout ao enviar requisição {endpoint} ao Kubo."))?
            .map_err(|e| format!("Falha ao enviar requisição {endpoint} ao Kubo: {e}"))?;

        let mut buf_reader = BufReader::new(stream);

        let status_line = read_line_bounded(
            &mut buf_reader,
            MAX_HTTP_LINE_BYTES,
            header_timeout,
            &format!("status HTTP de {endpoint}"),
        )
        .await?
        .ok_or_else(|| format!("Kubo encerrou a conexão sem enviar status HTTP em {endpoint}."))?;

        let status_code = parse_http_status_code(&status_line)?;
        let headers = read_http_response_headers(&mut buf_reader, header_timeout, endpoint).await?;

        Ok((buf_reader, status_code, status_line, headers))
    }

    /// Executa um POST HTTP/1.1 bruto com leitura NDJSON incremental, validando estritamente
    /// headers/trailers `X-Stream-Error`/`X-Ipfs-Error`, enquadramento RFC 9112 e EOF prematuro.
    async fn raw_post_ndjson_stream<F>(
        &self,
        request_target: &str,
        endpoint: &str,
        header_timeout: Duration,
        idle_timeout: Duration,
        max_line_bytes: usize,
        mut on_line: F,
    ) -> Result<(), RawStreamError>
    where
        F: FnMut(&str, usize) -> Result<ControlFlow<()>, String> + Send,
    {
        let (mut buf_reader, status_code, status_line, headers) = self
            .open_raw_http_post(request_target, header_timeout, idle_timeout, endpoint)
            .await
            .map_err(RawStreamError::TransportOrProtocol)?;

        if status_code != 200 {
            let err_bytes = read_cat_error_body(
                &mut buf_reader,
                &headers,
                idle_timeout,
                MAX_ERROR_BODY_BYTES,
            )
            .await
            .map_err(RawStreamError::TransportOrProtocol)?;
            let raw_err = String::from_utf8_lossy(&err_bytes);
            let extracted = extract_kubo_error_message(&raw_err);
            return Err(RawStreamError::HttpStatus {
                status_line: status_line.trim().to_string(),
                extracted,
            });
        }

        if let Some(err_msg) = headers.stream_error {
            return Err(RawStreamError::TransportOrProtocol(format!(
                "Erro do Kubo recebido via cabeçalho HTTP ({endpoint}): {err_msg}"
            )));
        }

        let mut writer = NdjsonLineWriter {
            pending: Vec::new(),
            max_line_bytes,
            endpoint,
            line_no: 0,
            stopped: false,
            error_msg: None,
            on_line: &mut on_line,
        };
        let mut dummy_hasher = sha2::Sha256::new();

        if headers.is_chunked {
            let decode_res = {
                let mut output = CatOutput::SyncWriter(&mut writer);
                decode_chunked_to_output_with_timeout(
                    buf_reader,
                    &mut output,
                    &mut dummy_hasher,
                    idle_timeout,
                )
                .await
            };
            if let Err(err) = decode_res {
                if let Some(cb_err) = writer.error_msg {
                    return Err(RawStreamError::TransportOrProtocol(cb_err));
                }
                if writer.stopped {
                    return Ok(());
                }
                return Err(RawStreamError::TransportOrProtocol(err));
            }
        } else if let Some(len) = headers.content_length {
            if len == 0 {
                return Ok(());
            }
            let mut remaining = len;
            let mut buf = vec![0u8; CHUNK_STREAM_BUFFER_BYTES];
            while remaining > 0 {
                let to_read = std::cmp::min(remaining, buf.len() as u64) as usize;
                read_exact_with_idle_timeout(
                    &mut buf_reader,
                    &mut buf[..to_read],
                    idle_timeout,
                    &format!("Timeout de inatividade ao ler corpo Content-Length de {endpoint}."),
                    &format!("Falha de transporte ao ler stream de {endpoint}"),
                )
                .await
                .map_err(RawStreamError::TransportOrProtocol)?;

                let write_res = {
                    let mut output = CatOutput::SyncWriter(&mut writer);
                    output.write_chunk(&buf[..to_read], idle_timeout).await
                };
                if let Err(err) = write_res {
                    if let Some(cb_err) = writer.error_msg {
                        return Err(RawStreamError::TransportOrProtocol(cb_err));
                    }
                    if writer.stopped {
                        return Ok(());
                    }
                    return Err(RawStreamError::TransportOrProtocol(err));
                }

                remaining -= to_read as u64;
            }
        } else {
            return Err(RawStreamError::TransportOrProtocol(format!(
                "Protocolo HTTP violado em {endpoint}: resposta 200 sem Transfer-Encoding: chunked e sem Content-Length."
            )));
        }

        writer.finish().map_err(RawStreamError::TransportOrProtocol)
    }

    /// Fixa um CID no repositório local via `/api/v0/pin/add` com `progress=true`,
    /// timeout de inatividade por leitura e teto total opcional configurável.
    pub async fn pin_add(&self, cid: &str, recursive: bool) -> Result<Vec<String>, String> {
        let valid_cid = validate_cid(cid)?;
        let url = self.endpoint_url("pin/add");
        let recursive_str = if recursive { "true" } else { "false" };
        let idle_timeout = self.stream_idle_timeout;
        let header_timeout = self
            .max_transfer_timeout
            .unwrap_or_else(|| Duration::from_secs(PIN_ADD_HEADERS_TIMEOUT_SECS));

        let pin_fut = async {
            let req = self.client.post(&url).query(&[
                ("arg", valid_cid),
                ("recursive", recursive_str),
                ("progress", "true"),
            ]);

            let res = tokio::time::timeout(header_timeout, req.send())
                .await
                .map_err(|_| {
                    "Timeout ao aguardar resposta HTTP do Kubo RPC (/pin/add).".to_string()
                })?
                .map_err(|e| format!("Falha de conexão com Kubo RPC (/pin/add): {e}"))?;

            let res = ensure_success_status(res, "/pin/add", idle_timeout).await?;

            #[derive(serde::Deserialize)]
            struct KuboPinAddStreamItem {
                #[serde(flatten)]
                base: KuboPinAddResponse,
                #[serde(rename = "Progress")]
                progress: Option<serde::de::IgnoredAny>,
                #[serde(rename = "Message")]
                message: Option<String>,
                #[serde(rename = "Code")]
                _code: Option<i64>,
                #[serde(rename = "Type")]
                r#type: Option<String>,
            }

            let mut final_pins: Option<Vec<String>> = None;
            consume_ndjson_stream_until(
                res,
                idle_timeout,
                MAX_HTTP_LINE_BYTES,
                "/pin/add",
                |trimmed, _line_no| {
                    let item: KuboPinAddStreamItem = serde_json::from_str(trimmed)
                        .map_err(|e| format!("Falha ao decodificar resposta de pin/add: {e}"))?;

                    if item
                        .r#type
                        .as_deref()
                        .is_some_and(|t| t.eq_ignore_ascii_case("error"))
                        || (item.message.is_some() && item.base.pins.is_none())
                    {
                        let msg = item.message.unwrap_or_else(|| {
                            "Erro desconhecido informado pelo Kubo em /pin/add".to_string()
                        });
                        return Err(format!("Kubo RPC (/pin/add) reportou erro: {msg}"));
                    }

                    if let Some(pins) = item.base.pins {
                        final_pins = Some(pins);
                    } else if item.progress.is_some() {
                        // Evento de progresso mantém o stream vivo sem alterar resultado terminal
                    }

                    Ok(ControlFlow::Continue(()))
                },
            )
            .await?;

            let pins = final_pins.filter(|p| !p.is_empty()).ok_or_else(|| {
                format!(
                    "Resposta de /pin/add sem lista 'Pins' confirmada para o CID '{valid_cid}'."
                )
            })?;

            Ok(pins)
        };

        if let Some(max_t) = self.max_transfer_timeout {
            tokio::time::timeout(max_t, pin_fut)
                .await
                .map_err(|_| format!("Timeout total excedido ({max_t:?}) em /pin/add."))?
        } else {
            pin_fut.await
        }
    }

    /// Remove a fixação de um CID via `/api/v0/pin/rm`.
    pub async fn pin_rm(&self, cid: &str, recursive: bool) -> Result<Vec<String>, String> {
        let valid_cid = validate_cid(cid)?;
        let recursive_str = if recursive { "true" } else { "false" };

        let body: KuboPinRmResponse = self
            .rpc_json(
                "pin/rm",
                &[("arg", valid_cid), ("recursive", recursive_str)],
                Duration::from_secs(RPC_OPERATION_TIMEOUT_SECS),
                MAX_RPC_JSON_BODY_BYTES,
                "resposta de pin/rm",
            )
            .await?;

        let pins = body.pins.filter(|p| !p.is_empty()).ok_or_else(|| {
            format!("Resposta de /pin/rm sem lista 'Pins' confirmada para o CID '{valid_cid}'.")
        })?;

        Ok(pins)
    }

    /// Dispara coleta de lixo local em best-effort via `/api/v0/repo/gc` (usado somente em repo exclusivo DevOS).
    pub async fn repo_gc(&self) -> Result<(), String> {
        let url = self.endpoint_url("repo/gc");
        let _ = self
            .client
            .post(&url)
            .timeout(Duration::from_secs(RPC_OPERATION_TIMEOUT_SECS))
            .send()
            .await
            .map_err(|e| format!("Falha ao acionar /repo/gc no Kubo: {e}"))?;
        Ok(())
    }

    /// Consulta se um CID específico está fixado via `/api/v0/pin/ls?arg=<cid>&type=all`.
    /// Retorna `Ok(Some(pin_type))` se estiver fixado ou `Ok(None)` se não estiver fixado.
    pub async fn pin_ls(&self, cid: &str) -> Result<Option<IpfsPinType>, String> {
        let valid_cid = validate_cid(cid)?;
        let url = self.endpoint_url("pin/ls");

        let res = self
            .client
            .post(&url)
            .query(&[("arg", valid_cid), ("type", "all")])
            .timeout(Duration::from_secs(RPC_OPERATION_TIMEOUT_SECS))
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/pin/ls): {e}"))?;

        if !res.status().is_success() {
            let status = res.status();
            let err_text =
                read_bounded_error_text(res, self.stream_idle_timeout, "/pin/ls").await?;
            let extracted = extract_kubo_error_message(&err_text);
            let lower = extracted.to_ascii_lowercase();
            // Quando não está fixado, o Kubo retorna HTTP 500 com mensagem "path '...' is not pinned"
            if lower.contains("is not pinned") {
                return Ok(None);
            }
            return Err(format!(
                "Kubo RPC (/pin/ls) retornou status {status}: {extracted}"
            ));
        }

        let raw_body = read_bounded_json_body(
            res,
            self.stream_idle_timeout,
            MAX_RPC_JSON_BODY_BYTES,
            "/pin/ls",
        )
        .await?;
        let body: KuboPinLsResponse = serde_json::from_slice(&raw_body)
            .map_err(|e| format!("Falha ao decodificar resposta de pin/ls: {e}"))?;

        let Some(keys) = body.keys else {
            return Err(format!(
                "Resposta de /pin/ls retornou HTTP 200 sem o campo obrigatório 'Keys' para '{valid_cid}'."
            ));
        };

        if keys.is_empty() {
            return Ok(None);
        }

        let item = keys
            .get(valid_cid)
            .or_else(|| {
                if keys.len() == 1 {
                    keys.values().next()
                } else {
                    None
                }
            })
            .ok_or_else(|| {
                format!(
                    "Resposta de /pin/ls com múltiplas chaves ({}) não contém o CID '{valid_cid}'.",
                    keys.len()
                )
            })?;

        let raw_type = item.r#type.as_deref().map(str::trim).ok_or_else(|| {
            format!("Resposta de /pin/ls não informou o campo Type para o CID '{valid_cid}'.")
        })?;

        let pin_type = parse_kubo_pin_type(raw_type)?;
        Ok(Some(pin_type))
    }

    /// Executa a auditoria completa de todos os pins recursivos do repositório via `/api/v0/pin/verify`,
    /// processando o stream NDJSON incrementalmente chunk a chunk (sem `res.text()`) com limite por linha.
    ///
    /// Nota: o parâmetro `_verbose` é mantido apenas por compatibilidade de assinatura; o cliente impõe sempre
    /// `verbose=true` e `quiet=false` para impedir falsos-positivos por omissão de `Ok` no JSON do Kubo.
    pub async fn pin_verify(&self, _verbose: bool) -> Result<IpfsAllPinsVerifyResult, String> {
        let request_target = format!(
            "{}/pin/verify?verbose=true&quiet=false",
            self.target_base_path
        );
        let verify_timeout = self.pin_verify_timeout;

        let verify_fut = async {
            let mut acc = PinVerifyAccumulator::default();
            self.raw_post_ndjson_stream(
                &request_target,
                "/pin/verify",
                verify_timeout,
                verify_timeout,
                MAX_NDJSON_AUDIT_LINE_BYTES,
                |trimmed, line_no| {
                    acc.ingest_line(trimmed, line_no)?;
                    Ok(ControlFlow::Continue(()))
                },
            )
            .await
            .map_err(RawStreamError::into_string)?;

            Ok(acc.finish())
        };

        if let Some(max_t) = self.max_transfer_timeout {
            tokio::time::timeout(max_t, verify_fut)
                .await
                .map_err(|_| format!("Timeout total excedido ({max_t:?}) em /pin/verify."))?
        } else {
            verify_fut.await
        }
    }

    /// Verifica a presença completa da DAG local em modo offline via `/api/v0/refs?arg=<cid>&recursive=true&offline=true`.
    ///
    /// Fonte: Kubo RPC API Reference (`/api/v0/refs` — `https://docs.ipfs.tech/reference/kubo/rpc/#api-v0-refs`)
    /// e `core/commands/refs.go` do Kubo v0.43.1 (`arg`, `recursive=true` e flag global `offline=true`).
    pub async fn verify_dag_refs_offline(&self, cid: &str) -> Result<bool, String> {
        let valid_cid = validate_cid(cid)?;
        let request_target = {
            let mut query_serializer = url::form_urlencoded::Serializer::new(String::new());
            query_serializer.append_pair("arg", valid_cid);
            query_serializer.append_pair("recursive", "true");
            query_serializer.append_pair("offline", "true");
            format!(
                "{}/refs?{}",
                self.target_base_path,
                query_serializer.finish()
            )
        };
        let header_timeout = Duration::from_secs(RPC_OPERATION_TIMEOUT_SECS);
        let idle_timeout = self.stream_idle_timeout;

        let refs_fut = async {
            let mut all_present = true;
            match self
                .raw_post_ndjson_stream(
                    &request_target,
                    "/refs",
                    header_timeout,
                    idle_timeout,
                    MAX_HTTP_LINE_BYTES,
                    |trimmed, line_no| {
                        if parse_refs_line(trimmed, line_no)? {
                            Ok(ControlFlow::Continue(()))
                        } else {
                            all_present = false;
                            Ok(ControlFlow::Break(()))
                        }
                    },
                )
                .await
            {
                Ok(()) => Ok(all_present),
                Err(RawStreamError::HttpStatus {
                    status_line,
                    extracted,
                }) => {
                    if is_missing_local_block_error(&extracted) {
                        return Ok(false);
                    }
                    Err(format!(
                        "Kubo RPC (/refs) retornou erro ({status_line}): {extracted}"
                    ))
                }
                Err(RawStreamError::TransportOrProtocol(err)) => Err(err),
            }
        };

        if let Some(max_t) = self.max_transfer_timeout {
            tokio::time::timeout(max_t, refs_fut)
                .await
                .map_err(|_| format!("Timeout total excedido ({max_t:?}) em /refs."))?
        } else {
            refs_fut.await
        }
    }

    /// Consulta provedores que anunciam determinado CID na DHT via `/api/v0/routing/findprovs`.
    pub async fn routing_findprovs(
        &self,
        cid: &str,
        num_providers: u32,
    ) -> Result<Vec<IpfsProviderPeer>, String> {
        Ok(self
            .routing_findprovs_detailed(cid, num_providers)
            .await?
            .providers)
    }

    /// Consulta provedores na DHT processando o stream NDJSON incrementalmente chunk a chunk (sem `res.text()`)
    /// com limite de tamanho por linha.
    pub(crate) async fn routing_findprovs_detailed(
        &self,
        cid: &str,
        num_providers: u32,
    ) -> Result<RoutingFindProvsOutcome, String> {
        let valid_cid = validate_cid(cid)?;
        let url = self.endpoint_url("routing/findprovs");
        let num_str = num_providers.max(1).to_string();
        let kubo_timeout_str = if self.routing_findprovs_timeout.subsec_nanos() == 0 {
            format!("{}s", self.routing_findprovs_timeout.as_secs().max(1))
        } else {
            format!("{}ms", self.routing_findprovs_timeout.as_millis().max(100))
        };
        let http_timeout =
            self.routing_findprovs_timeout + Duration::from_secs(FINDPROVS_HTTP_SLACK_SECS);

        let res = self
            .client
            .post(&url)
            .query(&[
                ("arg", valid_cid),
                ("num-providers", num_str.as_str()),
                ("timeout", kubo_timeout_str.as_str()),
            ])
            .timeout(http_timeout)
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/routing/findprovs): {e}"))?;

        let res =
            ensure_success_status(res, "/routing/findprovs", self.stream_idle_timeout).await?;

        let mut acc = RoutingFindProvsAccumulator::default();
        consume_ndjson_stream_until(
            res,
            self.stream_idle_timeout,
            MAX_NDJSON_AUDIT_LINE_BYTES,
            "/routing/findprovs",
            |trimmed, line_no| acc.ingest_line(trimmed, line_no),
        )
        .await?;

        Ok(acc.finish())
    }
}

enum CatOutput<'a> {
    SyncWriter(&'a mut (dyn std::io::Write + Send)),
    BoundedChannel(tokio::sync::mpsc::Sender<Vec<u8>>),
    AsyncSink,
}

impl CatOutput<'_> {
    async fn write_chunk(&mut self, bytes: &[u8], idle_timeout: Duration) -> Result<(), String> {
        match self {
            Self::SyncWriter(w) => w
                .write_all(bytes)
                .map_err(|e| format!("Falha ao gravar bytes recebidos: {e}")),
            Self::BoundedChannel(tx) => tokio::time::timeout(idle_timeout, tx.send(bytes.to_vec()))
                .await
                .map_err(|_| {
                    "Timeout de inatividade no canal de saída: escritor em disco travado."
                        .to_string()
                })?
                .map_err(|_| "Canal de escrita em disco encerrado por falha de I/O.".to_string()),
            Self::AsyncSink => Ok(()),
        }
    }
}

/// Consome incrementalmente o stream de `Bytes` de uma `reqwest::Response` (equivalente a `bytes_stream`
/// sobre `hyper::body::Incoming`, sem acumular o corpo inteiro via `res.text()`), aplicando timeout de
/// inatividade por chunk, limite estrito de bytes por linha NDJSON e parada antecipada opcional (`ControlFlow`).
async fn consume_ndjson_stream_until<F>(
    mut res: Response,
    idle_timeout: Duration,
    max_line_bytes: usize,
    endpoint: &str,
    mut on_line: F,
) -> Result<(), String>
where
    F: FnMut(&str, usize) -> Result<ControlFlow<()>, String>,
{
    let mut pending = Vec::<u8>::new();
    let mut line_no = 0usize;

    loop {
        let chunk_opt = tokio::time::timeout(idle_timeout, res.chunk())
            .await
            .map_err(|_| format!("Timeout de inatividade ao ler stream NDJSON de {endpoint}."))?
            .map_err(|e| format!("Falha de transporte ao ler stream NDJSON de {endpoint}: {e}"))?;

        let Some(chunk) = chunk_opt else {
            break;
        };

        let mut slice = chunk.as_ref();
        while !slice.is_empty() {
            if let Some(nl_pos) = slice.iter().position(|&b| b == b'\n') {
                let seg = &slice[..nl_pos];
                if pending.len().saturating_add(seg.len()) > max_line_bytes {
                    return Err(format!(
                        "Stream NDJSON de {endpoint} violou o limite máximo de {max_line_bytes} bytes por linha."
                    ));
                }
                pending.extend_from_slice(seg);
                line_no += 1;
                let line = String::from_utf8(std::mem::take(&mut pending)).map_err(|e| {
                    format!("Bytes UTF-8 inválidos na linha {line_no} de {endpoint}: {e}")
                })?;
                let trimmed = line.trim();
                if !trimmed.is_empty()
                    && matches!(on_line(trimmed, line_no)?, ControlFlow::Break(()))
                {
                    return Ok(());
                }
                slice = &slice[nl_pos + 1..];
            } else {
                if pending.len().saturating_add(slice.len()) > max_line_bytes {
                    return Err(format!(
                        "Stream NDJSON de {endpoint} violou o limite máximo de {max_line_bytes} bytes por linha."
                    ));
                }
                pending.extend_from_slice(slice);
                break;
            }
        }
    }

    if !pending.is_empty() {
        line_no += 1;
        let line = String::from_utf8(pending).map_err(|e| {
            format!("Bytes UTF-8 inválidos na linha final {line_no} de {endpoint}: {e}")
        })?;
        let trimmed = line.trim();
        if !trimmed.is_empty() {
            let _ = on_line(trimmed, line_no)?;
        }
    }

    Ok(())
}

fn read_uvarint(bytes: &[u8]) -> Result<(u64, usize), String> {
    let mut value: u64 = 0;
    let mut shift: u32 = 0;
    for (idx, &b) in bytes.iter().enumerate() {
        if idx >= 9 {
            return Err("Varint excedeu limite canônico em CIDv1.".to_string());
        }
        let low = (b & 0x7F) as u64;
        value |= low << shift;
        if (b & 0x80) == 0 {
            if idx > 0 && b == 0 {
                return Err("Varint não mínimo em CIDv1.".to_string());
            }
            return Ok((value, idx + 1));
        }
        shift += 7;
    }
    Err("Varint truncado em CIDv1.".to_string())
}

fn decode_rfc4648_base32_lower(input: &str) -> Result<Vec<u8>, String> {
    if input.is_empty() {
        return Err("Payload base32 vazio.".to_string());
    }
    let mut buffer: u32 = 0;
    let mut bits_left: u32 = 0;
    let mut out = Vec::with_capacity((input.len() * 5) / 8);

    for b in input.bytes() {
        let val: u32 = match b {
            b'a'..=b'z' => (b - b'a') as u32,
            b'2'..=b'7' => (b - b'2' + 26) as u32,
            _ => {
                return Err(format!(
                    "Caractere inválido em CIDv1 base32: '{}'",
                    b as char
                ));
            }
        };
        buffer = (buffer << 5) | val;
        bits_left += 5;
        if bits_left >= 8 {
            bits_left -= 8;
            out.push(((buffer >> bits_left) & 0xFF) as u8);
        }
    }

    if bits_left >= 5 || (bits_left > 0 && (buffer & ((1 << bits_left) - 1)) != 0) {
        return Err("Bits finais inválidos em CIDv1 base32.".to_string());
    }
    Ok(out)
}

fn decode_base36_lower(input: &str) -> Result<Vec<u8>, String> {
    if input.is_empty() {
        return Err("Payload base36 vazio.".to_string());
    }
    let mut leading_zeros = 0usize;
    for b in input.bytes() {
        if b == b'0' {
            leading_zeros += 1;
        } else {
            break;
        }
    }

    let mut bytes_le = Vec::<u8>::new();
    for b in input.bytes() {
        let digit: u32 = match b {
            b'0'..=b'9' => (b - b'0') as u32,
            b'a'..=b'z' => (b - b'a' + 10) as u32,
            _ => {
                return Err(format!(
                    "Caractere inválido em CIDv1 base36: '{}'",
                    b as char
                ));
            }
        };
        let mut carry = digit;
        for slot in &mut bytes_le {
            let acc = (*slot as u32) * 36 + carry;
            *slot = (acc & 0xFF) as u8;
            carry = acc >> 8;
        }
        while carry > 0 {
            bytes_le.push((carry & 0xFF) as u8);
            carry >>= 8;
        }
    }

    let mut out = vec![0u8; leading_zeros + bytes_le.len()];
    for (i, &b) in bytes_le.iter().rev().enumerate() {
        out[leading_zeros + i] = b;
    }
    Ok(out)
}

fn validate_cidv1_bytes(decoded: &[u8]) -> Result<(), String> {
    if decoded.len() < 4 {
        return Err("CIDv1 decodificado curto demais.".to_string());
    }
    let (version, n1) = read_uvarint(decoded)?;
    if version != 1 {
        return Err(format!(
            "Versão de CIDv1 inválida após decodificação multibase: {version}"
        ));
    }
    let rest1 = &decoded[n1..];
    let (_codec, n2) = read_uvarint(rest1)?;
    let rest2 = &rest1[n2..];
    let (_mh_code, n3) = read_uvarint(rest2)?;
    let rest3 = &rest2[n3..];
    let (mh_len, n4) = read_uvarint(rest3)?;
    let digest = &rest3[n4..];

    if mh_len > 128 || digest.len() != mh_len as usize {
        return Err(format!(
            "Comprimento de multihash inválido em CIDv1 (declarado={mh_len}, real={}).",
            digest.len()
        ));
    }
    Ok(())
}

/// Valida estritamente um CID recebido via IPC antes de enviá-lo à API RPC local do Kubo.
///
/// Previne HTTP Request Splitting, injeção de query parameters, DoS por strings gigantes (`<= 256` bytes)
/// e valida estruturalmente tanto CIDv0 (`Qm...`, 46 chars base58btc, multihash SHA2-256 de 34 bytes)
/// quanto CIDv1 multibase (`b`, `B`, `z`, `f`, `F`, `u`, `m`, `k`) com layout binário `<v1><codec><multihash>`.
pub fn validate_cid(cid: &str) -> Result<&str, String> {
    if cid.is_empty() {
        return Err("CID de conteúdo ausente ou vazio.".to_string());
    }
    if cid.len() > MAX_CID_LENGTH {
        return Err(format!(
            "CID inválido: comprimento ({}) excede o limite máximo permitido ({MAX_CID_LENGTH} caracteres).",
            cid.len()
        ));
    }
    if cid.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(
            "CID inválido: não pode conter espaços em branco ou caracteres de controle."
                .to_string(),
        );
    }
    let allowed_chars = if cid.starts_with('m') {
        cid.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '/')
    } else {
        cid.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    };
    if !allowed_chars {
        return Err(format!(
            "CID inválido ('{cid}'): contém caracteres não permitidos em identificadores CID."
        ));
    }

    // CIDv0: exatamente 46 caracteres base58btc iniciando em "Qm" -> 34 bytes [0x12, 0x20, <32-bytes>]
    if cid.starts_with("Qm") {
        if cid.len() != 46 {
            return Err(format!(
                "CIDv0 inválido ('{cid}'): esperado exatamente 46 caracteres base58btc."
            ));
        }
        let decoded = bs58::decode(cid)
            .into_vec()
            .map_err(|e| format!("CIDv0 inválido ('{cid}'): erro base58btc ({e})."))?;
        if decoded.len() != 34 || decoded[0] != 0x12 || decoded[1] != 0x20 {
            return Err(format!(
                "CIDv0 inválido ('{cid}'): cabeçalho multihash SHA2-256 ausente ou tamanho incorreto."
            ));
        }
        return Ok(cid);
    }

    // CIDv1: <multibase-prefix><binary-cidv1>
    if cid.len() < 8 {
        return Err(format!("CID inválido ('{cid}'): comprimento insuficiente."));
    }

    let prefix = cid.as_bytes()[0] as char;
    let payload = &cid[1..];
    let decoded = match prefix {
        'b' => decode_rfc4648_base32_lower(payload)?,
        'B' => {
            if !payload
                .bytes()
                .all(|b| b.is_ascii_uppercase() || (b'2'..=b'7').contains(&b))
            {
                return Err(format!(
                    "CIDv1 base32upper inválido ('{cid}'): caracteres fora do alfabeto A-Z2-7."
                ));
            }
            decode_rfc4648_base32_lower(&payload.to_ascii_lowercase())?
        }
        'z' => bs58::decode(payload)
            .into_vec()
            .map_err(|e| format!("CIDv1 base58btc inválido ('{cid}'): {e}"))?,
        'f' => {
            if !payload
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
            {
                return Err(format!(
                    "CIDv1 base16lower inválido ('{cid}'): esperado hex minúsculo."
                ));
            }
            hex::decode(payload).map_err(|e| format!("CIDv1 base16 inválido ('{cid}'): {e}"))?
        }
        'F' => {
            if !payload
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'A'..=b'F').contains(&b))
            {
                return Err(format!(
                    "CIDv1 base16upper inválido ('{cid}'): esperado hex maiúsculo."
                ));
            }
            hex::decode(payload).map_err(|e| format!("CIDv1 base16 inválido ('{cid}'): {e}"))?
        }
        'u' => {
            use base64::Engine;
            base64::engine::general_purpose::URL_SAFE_NO_PAD
                .decode(payload)
                .map_err(|e| format!("CIDv1 base64url inválido ('{cid}'): {e}"))?
        }
        'm' => {
            use base64::Engine;
            base64::engine::general_purpose::STANDARD_NO_PAD
                .decode(payload)
                .map_err(|e| format!("CIDv1 base64 inválido ('{cid}'): {e}"))?
        }
        'k' => decode_base36_lower(payload)?,
        _ => {
            return Err(format!(
                "CID inválido ('{cid}'): prefixo multibase '{prefix}' não reconhecido."
            ));
        }
    };

    validate_cidv1_bytes(&decoded)?;
    Ok(cid)
}

/// Valida um endereço multiaddr antes de enviá-lo a `/api/v0/swarm/connect`.
pub fn validate_multiaddr(multiaddr: &str) -> Result<&str, String> {
    if multiaddr.trim().is_empty() {
        return Err("Multiaddr ausente ou vazio.".to_string());
    }
    if multiaddr != multiaddr.trim()
        || multiaddr
            .chars()
            .any(|c| c.is_control() || c.is_whitespace())
    {
        return Err("Multiaddr inválido: contém espaços ou caracteres de controle.".to_string());
    }
    if multiaddr.len() > MAX_MULTIADDR_LENGTH {
        return Err(format!(
            "Multiaddr inválido: comprimento ({}) excede o limite máximo permitido ({MAX_MULTIADDR_LENGTH} caracteres).",
            multiaddr.len()
        ));
    }
    if !multiaddr.starts_with('/') || multiaddr[1..].trim_matches('/').is_empty() {
        return Err(format!(
            "Multiaddr inválido ('{multiaddr}'): deve iniciar com '/' e conter ao menos um segmento válido."
        ));
    }
    if multiaddr.contains('?') || multiaddr.contains('#') || multiaddr.contains('&') {
        return Err(format!(
            "Multiaddr inválido ('{multiaddr}'): contém delimitadores de query/fragmento HTTP."
        ));
    }
    Ok(multiaddr)
}

/// Classifica a string `Type` retornada por `/api/v0/pin/ls` do Kubo,
/// incluindo o formato real `"indirect through <Parent-CID>"` para pins indiretos.
pub(crate) fn parse_kubo_pin_type(raw_type: &str) -> Result<IpfsPinType, String> {
    let normalized = raw_type.trim();
    if normalized.eq_ignore_ascii_case("direct") {
        Ok(IpfsPinType::Direct)
    } else if normalized.eq_ignore_ascii_case("recursive") {
        Ok(IpfsPinType::Recursive)
    } else if normalized.eq_ignore_ascii_case("indirect")
        || normalized.to_ascii_lowercase().starts_with("indirect ")
    {
        Ok(IpfsPinType::Indirect)
    } else {
        Err(format!(
            "Tipo de pin desconhecido retornado pelo Kubo em /pin/ls: '{normalized}'"
        ))
    }
}

#[derive(Default)]
struct PinVerifyAccumulator {
    total_audited: u32,
    bad_nodes: Vec<String>,
    seen_bad_nodes: HashSet<String>,
}

impl PinVerifyAccumulator {
    fn ingest_line(&mut self, trimmed: &str, line_no: usize) -> Result<(), String> {
        let item = serde_json::from_str::<KuboPinVerifyItem>(trimmed).map_err(|e| {
            format!("Auditoria /pin/verify abortada: linha JSON inválida na posição {line_no}: {e}")
        })?;

        if let Some(rpc_err) = item.rpc_error_message() {
            return Err(format!(
                "Kubo RPC (/pin/verify) reportou erro durante a verificação: {rpc_err}"
            ));
        }

        match item.evaluate() {
            PinVerifyEvaluation::Confirmed => {
                self.total_audited = self.total_audited.saturating_add(1);
                Ok(())
            }
            PinVerifyEvaluation::Compromised => {
                self.total_audited = self.total_audited.saturating_add(1);
                for bad in item.collect_bad_nodes() {
                    if self.seen_bad_nodes.insert(bad.clone()) {
                        self.bad_nodes.push(bad);
                    }
                }
                Ok(())
            }
            PinVerifyEvaluation::Inconclusive => {
                let snippet = truncate_for_error(trimmed, MAX_ERROR_SNIPPET_BYTES);
                Err(format!(
                    "Auditoria /pin/verify inconclusiva na linha {line_no}: resposta não confirma integridade nem especifica blocos corrompidos ('{snippet}')."
                ))
            }
        }
    }

    fn finish(self) -> IpfsAllPinsVerifyResult {
        let is_clean = self.bad_nodes.is_empty();
        IpfsAllPinsVerifyResult {
            total_pins_audited: self.total_audited,
            bad_nodes_count: u32::try_from(self.bad_nodes.len()).unwrap_or(u32::MAX),
            bad_nodes: self.bad_nodes,
            is_clean,
        }
    }
}

/// Interpreta o stream NDJSON de `/api/v0/pin/verify` garantindo ausência de falsos-positivos.
#[cfg(test)]
pub(crate) fn parse_pin_verify_ndjson(text: &str) -> Result<IpfsAllPinsVerifyResult, String> {
    let mut acc = PinVerifyAccumulator::default();
    for (idx, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.len() > MAX_NDJSON_AUDIT_LINE_BYTES {
            return Err(format!(
                "Linha {} de /pin/verify excedeu o limite máximo de {MAX_NDJSON_AUDIT_LINE_BYTES} bytes.",
                idx + 1
            ));
        }
        acc.ingest_line(trimmed, idx + 1)?;
    }
    Ok(acc.finish())
}

fn is_missing_local_block_error(msg: &str) -> bool {
    let lower = msg.to_ascii_lowercase();
    lower.contains("not found locally")
        || lower.contains("block was not found")
        || lower.contains("ipld: could not find")
        || lower.contains("merkledag: not found")
        || lower.contains("no link named")
}

fn parse_refs_line(line: &str, idx: usize) -> Result<bool, String> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return Ok(true);
    }

    let item: KuboRefsItem = serde_json::from_str(trimmed).map_err(|e| {
        let snippet = truncate_for_error(trimmed, MAX_ERROR_SNIPPET_BYTES);
        format!("Falha ao decodificar linha NDJSON {idx} de /refs ('{snippet}'): {e}")
    })?;

    if item
        .r#type
        .as_deref()
        .is_some_and(|t| t.eq_ignore_ascii_case("error"))
        || (item.message.is_some() && item.r#ref.is_none() && item.err.is_none())
    {
        let msg = item
            .message
            .unwrap_or_else(|| "erro RPC reportado em /refs".to_string());
        if is_missing_local_block_error(&msg) {
            return Ok(false);
        }
        return Err(format!("Kubo RPC (/refs) reportou erro: {msg}"));
    }

    if let Some(ref err_msg) = item.err
        && !err_msg.trim().is_empty()
    {
        if is_missing_local_block_error(err_msg) {
            return Ok(false);
        }
        return Err(format!(
            "Kubo RPC (/refs) reportou erro inesperado no bloco/link: {}",
            truncate_for_error(err_msg.trim(), MAX_ERROR_SNIPPET_BYTES)
        ));
    }

    if item.r#ref.as_deref().is_some_and(|r| !r.trim().is_empty()) {
        Ok(true)
    } else {
        Err(format!(
            "Linha NDJSON {idx} de /refs ambígua ou sem campo 'Ref' válido."
        ))
    }
}

#[derive(Default)]
struct RoutingFindProvsAccumulator {
    providers: Vec<IpfsProviderPeer>,
    peer_responses_count: u32,
    query_errors_count: u32,
    timed_out: bool,
}

impl RoutingFindProvsAccumulator {
    fn upsert_provider(&mut self, peer_id: String, addrs: Vec<String>) {
        let trimmed_id = peer_id.trim();
        if trimmed_id.is_empty() {
            return;
        }
        if let Some(existing) = self.providers.iter_mut().find(|p| p.peer_id == trimmed_id) {
            for addr in addrs {
                let clean_addr = addr.trim();
                if !clean_addr.is_empty() && !existing.addresses.iter().any(|a| a == clean_addr) {
                    existing.addresses.push(clean_addr.to_string());
                }
            }
        } else {
            let mut clean_addrs = Vec::new();
            for addr in addrs {
                let clean_addr = addr.trim();
                if !clean_addr.is_empty() && !clean_addrs.iter().any(|a| a == clean_addr) {
                    clean_addrs.push(clean_addr.to_string());
                }
            }
            self.providers.push(IpfsProviderPeer {
                peer_id: trimmed_id.to_string(),
                addresses: clean_addrs,
            });
        }
    }

    fn ingest_line(&mut self, trimmed: &str, line_no: usize) -> Result<ControlFlow<()>, String> {
        let item: KuboRoutingFindprovsItem = serde_json::from_str(trimmed).map_err(|e| {
            format!(
                "Falha ao decodificar evento JSON de /routing/findprovs na linha {line_no}: {e}"
            )
        })?;

        let is_rpc_err = matches!(
            item.r#type,
            Some(KuboRoutingEventType::Text(ref t)) if t.eq_ignore_ascii_case("error")
        ) || (item.message.is_some()
            && !matches!(item.r#type, Some(KuboRoutingEventType::Code(_))));

        if is_rpc_err {
            if !self.providers.is_empty() {
                self.query_errors_count = self.query_errors_count.saturating_add(1);
                return Ok(ControlFlow::Break(()));
            }
            let msg = item
                .message
                .as_deref()
                .unwrap_or("erro RPC reportado em /routing/findprovs");
            return Err(format!(
                "Kubo RPC (/routing/findprovs) retornou erro: {msg}"
            ));
        }

        match item.r#type {
            Some(KuboRoutingEventType::Code(
                KUBO_ROUTING_EVENT_PEER_RESPONSE | KUBO_ROUTING_EVENT_FINAL_PEER,
            )) => {
                self.peer_responses_count = self.peer_responses_count.saturating_add(1);
            }
            Some(KuboRoutingEventType::Code(KUBO_ROUTING_EVENT_QUERY_ERROR)) => {
                self.query_errors_count = self.query_errors_count.saturating_add(1);
                if let Some(ref extra) = item.extra {
                    let lower = extra.to_ascii_lowercase();
                    if lower.contains("deadline exceeded")
                        || lower.contains("timeout")
                        || lower.contains("timed out")
                        || lower.contains("context canceled")
                    {
                        self.timed_out = true;
                    }
                }
            }
            Some(KuboRoutingEventType::Code(KUBO_ROUTING_EVENT_PROVIDER)) => {
                if let Some(responses) = item.responses {
                    if responses.is_empty() {
                        if let Some(peer_id) = item.id {
                            self.upsert_provider(peer_id, Vec::new());
                        }
                    } else {
                        for r in responses {
                            if let Some(peer_id) = r.id {
                                self.upsert_provider(peer_id, r.addrs.unwrap_or_default());
                            }
                        }
                    }
                } else if let Some(peer_id) = item.id {
                    self.upsert_provider(peer_id, Vec::new());
                }
            }
            _ => {}
        }

        Ok(ControlFlow::Continue(()))
    }

    fn finish(self) -> RoutingFindProvsOutcome {
        RoutingFindProvsOutcome {
            providers: self.providers,
            peer_responses_count: self.peer_responses_count,
            query_errors_count: self.query_errors_count,
            timed_out: self.timed_out,
        }
    }
}

/// Interpreta o stream NDJSON de `/api/v0/routing/findprovs`, filtrando apenas eventos `Provider` (`Type == 4`)
/// e deduplicando provedores por `peer_id`.
#[cfg(test)]
pub(crate) fn parse_routing_findprovs_ndjson(text: &str) -> Result<Vec<IpfsProviderPeer>, String> {
    Ok(parse_routing_findprovs_outcome(text)?.providers)
}

/// Interpreta o stream NDJSON completo de `/api/v0/routing/findprovs`, contabilizando respostas de pares
/// (`PeerResponse = 1`, `FinalPeer = 2`), erros de consulta (`QueryError = 3`) e provedores (`Provider = 4`).
///
/// Fonte dos códigos de evento: `github.com/libp2p/go-libp2p/core/routing/query.go` (`QueryEventType`).
#[cfg(test)]
pub(crate) fn parse_routing_findprovs_outcome(
    text: &str,
) -> Result<RoutingFindProvsOutcome, String> {
    let mut acc = RoutingFindProvsAccumulator::default();
    for (idx, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.len() > MAX_NDJSON_AUDIT_LINE_BYTES {
            return Err(format!(
                "Linha {} de /routing/findprovs excedeu o limite máximo de {MAX_NDJSON_AUDIT_LINE_BYTES} bytes.",
                idx + 1
            ));
        }
        if matches!(acc.ingest_line(trimmed, idx + 1)?, ControlFlow::Break(())) {
            break;
        }
    }
    Ok(acc.finish())
}

/// Parseia e valida uma URL local Kubo RPC, exigindo `http://` sem credenciais e host estritamente loopback.
pub(crate) fn parse_http_target(base_url: &str) -> Result<(String, u16, String), String> {
    let trimmed = base_url.trim();
    let parsed = url::Url::parse(trimmed)
        .map_err(|e| format!("URL Kubo RPC inválida ('{trimmed}'): {e}"))?;

    if parsed.scheme() != "http" {
        return Err(format!(
            "Esquema de URL Kubo não suportado (apenas 'http://' local é aceito): '{trimmed}'"
        ));
    }

    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("URL Kubo RPC não pode conter credenciais embutidas.".to_string());
    }

    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err("URL base do Kubo RPC não deve conter query string ou fragmento.".to_string());
    }

    let host = match parsed.host() {
        Some(url::Host::Ipv4(ip)) if ip.is_loopback() => ip.to_string(),
        Some(url::Host::Ipv6(ip)) if ip.is_loopback() => ip.to_string(),
        Some(url::Host::Domain(domain)) if domain.eq_ignore_ascii_case("localhost") => {
            "localhost".to_string()
        }
        Some(other) => {
            return Err(format!(
                "Host Kubo RPC bloqueado pela política de segurança (apenas loopback permitido): '{other}'"
            ));
        }
        None => return Err(format!("URL Kubo RPC sem host válido: '{trimmed}'")),
    };

    // Para esquema 'http://', port_or_known_default() retorna a porta explícita ou Some(80);
    // unwrap_or(5001) permanece apenas como fallback defensivo.
    let port = parsed.port_or_known_default().unwrap_or(5001);
    let base_path = parsed.path().trim_end_matches('/').to_string();

    Ok((host, port, base_path))
}

fn build_cat_query(valid_cid: &str, offline: bool) -> String {
    let mut query_serializer = url::form_urlencoded::Serializer::new(String::new());
    query_serializer.append_pair("arg", valid_cid);
    if offline {
        query_serializer.append_pair("offline", "true");
    }
    query_serializer.finish()
}

fn format_host_for_authority(host: &str) -> String {
    if host.contains(':') && !host.starts_with('[') {
        format!("[{host}]")
    } else {
        host.to_string()
    }
}

fn parse_http_status_code(status_line: &str) -> Result<u16, String> {
    let mut parts = status_line.split_whitespace();
    let proto = parts.next().unwrap_or_default();
    if !proto.starts_with("HTTP/1.") {
        return Err(format!(
            "Resposta HTTP inválida recebida do Kubo: '{}'",
            status_line.trim()
        ));
    }
    let code_str = parts.next().ok_or_else(|| {
        format!(
            "Linha de status HTTP sem código numérico: '{}'",
            status_line.trim()
        )
    })?;
    code_str.parse::<u16>().map_err(|e| {
        format!(
            "Código de status HTTP inválido ('{code_str}') em '{}': {e}",
            status_line.trim()
        )
    })
}

fn extract_kubo_error_message(raw_body: &str) -> String {
    let trimmed = raw_body.trim();
    if trimmed.is_empty() {
        return "sem detalhes no corpo da resposta".to_string();
    }
    if let Ok(rpc_err) = serde_json::from_str::<KuboRpcError>(trimmed)
        && let Some(msg) = rpc_err.message.filter(|m| !m.trim().is_empty())
    {
        return msg;
    }
    trimmed.to_string()
}

enum RawStreamError {
    HttpStatus {
        status_line: String,
        extracted: String,
    },
    TransportOrProtocol(String),
}

impl RawStreamError {
    fn into_string(self) -> String {
        match self {
            Self::HttpStatus {
                status_line,
                extracted,
            } => format!(
                "Kubo RPC retornou erro ({status_line}): {}",
                truncate_for_error(&extracted, MAX_ERROR_SNIPPET_BYTES)
            ),
            Self::TransportOrProtocol(msg) => msg,
        }
    }
}

struct NdjsonLineWriter<'a, F> {
    pending: Vec<u8>,
    max_line_bytes: usize,
    endpoint: &'a str,
    line_no: usize,
    stopped: bool,
    error_msg: Option<String>,
    on_line: &'a mut F,
}

impl<F> NdjsonLineWriter<'_, F>
where
    F: FnMut(&str, usize) -> Result<ControlFlow<()>, String> + Send,
{
    fn process_line(&mut self, bytes: Vec<u8>) -> std::io::Result<()> {
        self.line_no += 1;
        let line = String::from_utf8(bytes).map_err(|e| {
            let msg = format!(
                "Bytes UTF-8 inválidos na linha {} de {}: {e}",
                self.line_no, self.endpoint
            );
            self.error_msg = Some(msg.clone());
            std::io::Error::new(std::io::ErrorKind::InvalidData, msg)
        })?;
        let trimmed = line.trim();
        if !trimmed.is_empty() {
            match (self.on_line)(trimmed, self.line_no) {
                Ok(ControlFlow::Continue(())) => {}
                Ok(ControlFlow::Break(())) => {
                    self.stopped = true;
                    return Err(std::io::Error::other("NDJSON early stop"));
                }
                Err(msg) => {
                    self.error_msg = Some(msg.clone());
                    return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, msg));
                }
            }
        }
        Ok(())
    }

    fn finish(&mut self) -> Result<(), String> {
        if self.stopped || self.pending.is_empty() {
            return Ok(());
        }
        let rest = std::mem::take(&mut self.pending);
        if let Err(e) = self.process_line(rest) {
            if self.stopped {
                return Ok(());
            }
            return Err(self.error_msg.clone().unwrap_or_else(|| e.to_string()));
        }
        Ok(())
    }
}

impl<F> std::io::Write for NdjsonLineWriter<'_, F>
where
    F: FnMut(&str, usize) -> Result<ControlFlow<()>, String> + Send,
{
    fn write(&mut self, mut slice: &[u8]) -> std::io::Result<usize> {
        if self.stopped {
            return Err(std::io::Error::other("NDJSON early stop"));
        }
        let total = slice.len();
        while !slice.is_empty() {
            if let Some(nl_pos) = slice.iter().position(|&b| b == b'\n') {
                let seg = &slice[..nl_pos];
                if self.pending.len().saturating_add(seg.len()) > self.max_line_bytes {
                    let msg = format!(
                        "Stream NDJSON de {} violou o limite máximo de {} bytes por linha.",
                        self.endpoint, self.max_line_bytes
                    );
                    self.error_msg = Some(msg.clone());
                    return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, msg));
                }
                self.pending.extend_from_slice(seg);
                let line_bytes = std::mem::take(&mut self.pending);
                self.process_line(line_bytes)?;
                slice = &slice[nl_pos + 1..];
            } else {
                if self.pending.len().saturating_add(slice.len()) > self.max_line_bytes {
                    let msg = format!(
                        "Stream NDJSON de {} violou o limite máximo de {} bytes por linha.",
                        self.endpoint, self.max_line_bytes
                    );
                    self.error_msg = Some(msg.clone());
                    return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, msg));
                }
                self.pending.extend_from_slice(slice);
                break;
            }
        }
        Ok(total)
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

struct HttpResponseHeaders {
    is_chunked: bool,
    content_length: Option<u64>,
    stream_error: Option<String>,
}

async fn read_http_response_headers<R>(
    buf_reader: &mut R,
    header_timeout: Duration,
    endpoint: &str,
) -> Result<HttpResponseHeaders, String>
where
    R: tokio::io::AsyncBufRead + Unpin,
{
    let mut is_chunked = false;
    let mut content_length: Option<u64> = None;
    let mut stream_error: Option<String> = None;
    let mut header_count = 0usize;
    let deadline = tokio::time::Instant::now() + header_timeout;

    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            return Err(format!("Timeout ao ler cabeçalho HTTP de {endpoint}."));
        }

        let Some(header_line) = read_line_bounded(
            buf_reader,
            MAX_HTTP_LINE_BYTES,
            remaining,
            &format!("cabeçalho HTTP de {endpoint}"),
        )
        .await?
        else {
            return Err(format!(
                "Protocolo HTTP violado em {endpoint}: cabeçalhos HTTP truncados antes do fim da seção de headers."
            ));
        };

        if header_line.trim().is_empty() {
            break;
        }

        header_count += 1;
        if header_count > MAX_HTTP_HEADERS_COUNT {
            return Err(format!(
                "Resposta HTTP de {endpoint} excedeu o número máximo permitido de cabeçalhos."
            ));
        }

        if let Some((name, val)) = header_line.split_once(':') {
            let name_trimmed = name.trim();
            if name_trimmed.eq_ignore_ascii_case("transfer-encoding") {
                for encoding in val.split(',') {
                    let token = encoding.trim();
                    if token.is_empty() {
                        continue;
                    }
                    if token.eq_ignore_ascii_case("chunked") {
                        is_chunked = true;
                    } else {
                        return Err(format!(
                            "Protocolo HTTP violado em {endpoint}: Transfer-Encoding não suportado ('{token}')."
                        ));
                    }
                }
            } else if name_trimmed.eq_ignore_ascii_case("content-length") {
                let cl_str = val.trim();
                if cl_str.is_empty() || !cl_str.bytes().all(|b| b.is_ascii_digit()) {
                    return Err(format!(
                        "Cabeçalho Content-Length inválido em {endpoint} ('{cl_str}')."
                    ));
                }
                let parsed_len = cl_str.parse::<u64>().map_err(|e| {
                    format!("Cabeçalho Content-Length inválido em {endpoint} ('{cl_str}'): {e}")
                })?;
                if let Some(prev_len) = content_length
                    && prev_len != parsed_len
                {
                    return Err(format!(
                        "Protocolo HTTP violado em {endpoint}: múltiplos cabeçalhos Content-Length conflitantes ({prev_len} vs {parsed_len})."
                    ));
                }
                content_length = Some(parsed_len);
            } else if name_trimmed.eq_ignore_ascii_case("x-stream-error")
                || name_trimmed.eq_ignore_ascii_case("x-ipfs-error")
            {
                let msg = val.trim();
                if !msg.is_empty() && stream_error.is_none() {
                    stream_error = Some(msg.to_string());
                }
            }
        }
    }

    if is_chunked && content_length.is_some() {
        return Err(format!(
            "Protocolo HTTP violado em {endpoint}: resposta ambígua combina Transfer-Encoding: chunked com Content-Length."
        ));
    }

    Ok(HttpResponseHeaders {
        is_chunked,
        content_length,
        stream_error,
    })
}

struct LimitedBufferWriter {
    buf: Vec<u8>,
    limit: usize,
}

impl std::io::Write for LimitedBufferWriter {
    fn write(&mut self, data: &[u8]) -> std::io::Result<usize> {
        let remaining = self.limit.saturating_sub(self.buf.len());
        let to_copy = std::cmp::min(remaining, data.len());
        if to_copy > 0 {
            self.buf.extend_from_slice(&data[..to_copy]);
        }
        if data.len() > remaining {
            return Err(std::io::Error::new(
                std::io::ErrorKind::WriteZero,
                "error body limit reached",
            ));
        }
        Ok(data.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

async fn read_cat_error_body<R>(
    buf_reader: &mut R,
    headers: &HttpResponseHeaders,
    idle_timeout: Duration,
    max_bytes: usize,
) -> Result<Vec<u8>, String>
where
    R: tokio::io::AsyncBufRead + Unpin,
{
    use tokio::io::AsyncReadExt;

    if headers.is_chunked {
        let mut writer = LimitedBufferWriter {
            buf: Vec::with_capacity(1024),
            limit: max_bytes,
        };
        let mut dummy_hasher = sha2::Sha256::new();
        {
            let mut out = CatOutput::SyncWriter(&mut writer);
            let _ = decode_chunked_to_output_with_timeout(
                buf_reader,
                &mut out,
                &mut dummy_hasher,
                idle_timeout,
            )
            .await;
        }
        return Ok(writer.buf);
    }

    let cap = headers
        .content_length
        .map(|l| std::cmp::min(l, max_bytes as u64))
        .unwrap_or(max_bytes as u64);
    let mut err_buf = Vec::with_capacity(std::cmp::min(cap as usize, 1024));
    let mut limited_err = buf_reader.take(cap);
    let _ = tokio::time::timeout(idle_timeout, limited_err.read_to_end(&mut err_buf)).await;
    Ok(err_buf)
}

async fn read_bounded_error_text(
    mut res: Response,
    idle_timeout: Duration,
    endpoint: &str,
) -> Result<String, String> {
    let mut buf = Vec::<u8>::with_capacity(512);
    let mut truncated = false;

    loop {
        let chunk_opt = tokio::time::timeout(idle_timeout, res.chunk())
            .await
            .map_err(|_| format!("Timeout de inatividade ao ler corpo de erro de {endpoint}."))?
            .map_err(|e| format!("Falha ao ler corpo de erro de {endpoint}: {e}"))?;

        let Some(chunk) = chunk_opt else {
            break;
        };

        let remaining = MAX_ERROR_BODY_BYTES.saturating_sub(buf.len());
        if remaining == 0 {
            truncated = true;
            break;
        }
        let take = std::cmp::min(remaining, chunk.len());
        buf.extend_from_slice(&chunk[..take]);
        if take < chunk.len() {
            truncated = true;
            break;
        }
    }

    let mut text = String::from_utf8_lossy(&buf).into_owned();
    if truncated {
        text.push_str("... [truncado]");
    }
    Ok(text)
}

fn sanitize_non_negative_rate(v: Option<f64>) -> f64 {
    match v {
        Some(val) if val.is_finite() && val >= 0.0 => val,
        _ => 0.0,
    }
}

fn sanitize_non_negative_u64(v: Option<i64>) -> u64 {
    v.unwrap_or(0).max(0) as u64
}

fn truncate_for_error(input: &str, max_bytes: usize) -> String {
    if input.len() <= max_bytes {
        return input.to_string();
    }
    let mut end = max_bytes;
    while end > 0 && !input.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}...", &input[..end])
}

async fn read_bounded_json_body(
    mut res: Response,
    idle_timeout: Duration,
    max_bytes: usize,
    endpoint: &str,
) -> Result<Vec<u8>, String> {
    let mut buf = Vec::<u8>::with_capacity(512);
    loop {
        let chunk_opt = tokio::time::timeout(idle_timeout, res.chunk())
            .await
            .map_err(|_| format!("Timeout de inatividade ao ler resposta JSON de {endpoint}."))?
            .map_err(|e| format!("Falha ao ler resposta JSON de {endpoint}: {e}"))?;

        let Some(chunk) = chunk_opt else {
            break;
        };

        if buf.len().saturating_add(chunk.len()) > max_bytes {
            return Err(format!(
                "Resposta JSON de {endpoint} excedeu o limite máximo permitido ({max_bytes} bytes)."
            ));
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(buf)
}

async fn ensure_success_status(
    res: Response,
    endpoint: &str,
    idle_timeout: Duration,
) -> Result<Response, String> {
    if res.status().is_success() {
        return Ok(res);
    }
    let status = res.status();
    let err_text = read_bounded_error_text(res, idle_timeout, endpoint).await?;
    let extracted = extract_kubo_error_message(&err_text);
    Err(format!(
        "Kubo RPC ({endpoint}) retornou status {status}: {extracted}"
    ))
}

/// Lê uma linha terminada em `\n` de um stream assíncrono respeitando limite estrito de bytes e timeout.
async fn read_line_bounded<R>(
    reader: &mut R,
    max_bytes: usize,
    idle_timeout: Duration,
    context: &str,
) -> Result<Option<String>, String>
where
    R: tokio::io::AsyncBufRead + Unpin,
{
    use tokio::io::{AsyncBufReadExt, AsyncReadExt};

    let mut buf = Vec::with_capacity(128);
    let mut limited = reader.take((max_bytes + 1) as u64);

    let n = tokio::time::timeout(idle_timeout, limited.read_until(b'\n', &mut buf))
        .await
        .map_err(|_| format!("Timeout de inatividade ao ler {context}."))?
        .map_err(|e| format!("Falha de transporte ao ler {context}: {e}"))?;

    if n == 0 {
        return Ok(None);
    }

    if buf.len() > max_bytes {
        return Err(format!(
            "Protocolo HTTP violado: {context} excedeu o limite máximo de {max_bytes} bytes."
        ));
    }

    String::from_utf8(buf)
        .map(Some)
        .map_err(|e| format!("Bytes UTF-8 inválidos ao ler {context}: {e}"))
}

/// Decodifica um fluxo HTTP/1.1 `chunked` em streaming com buffer fixo de 64 KiB e timeout padrão,
/// gravando no `writer`, atualizando o `hasher` e interceptando trailers `X-Stream-Error` (RFC 7230).
#[cfg(test)]
pub(crate) async fn decode_chunked_response<R, W>(
    reader: R,
    writer: W,
    hasher: &mut sha2::Sha256,
) -> Result<u64, String>
where
    R: tokio::io::AsyncBufRead + Unpin,
    W: std::io::Write + Send,
{
    decode_chunked_response_with_timeout(
        reader,
        writer,
        hasher,
        Duration::from_secs(STREAM_IDLE_TIMEOUT_SECS),
    )
    .await
}

/// Variante de `decode_chunked_response` parametrizada com timeout de inatividade por operação.
#[cfg(test)]
pub(crate) async fn decode_chunked_response_with_timeout<R, W>(
    reader: R,
    mut writer: W,
    hasher: &mut sha2::Sha256,
    idle_timeout: Duration,
) -> Result<u64, String>
where
    R: tokio::io::AsyncBufRead + Unpin,
    W: std::io::Write + Send,
{
    let mut out = CatOutput::SyncWriter(&mut writer);
    decode_chunked_to_output_with_timeout(reader, &mut out, hasher, idle_timeout).await
}

async fn decode_chunked_to_output_with_timeout<R>(
    mut reader: R,
    output: &mut CatOutput<'_>,
    hasher: &mut sha2::Sha256,
    idle_timeout: Duration,
) -> Result<u64, String>
where
    R: tokio::io::AsyncBufRead + Unpin,
{
    let mut total_bytes = 0u64;
    let mut io_buf = vec![0u8; CHUNK_STREAM_BUFFER_BYTES];

    loop {
        let Some(line) = read_line_bounded(
            &mut reader,
            MAX_HTTP_LINE_BYTES,
            idle_timeout,
            "cabeçalho de tamanho de chunk HTTP",
        )
        .await?
        else {
            return Err(
                "Conexão com Kubo encerrada prematuramente antes do término do stream chunked."
                    .to_string(),
            );
        };

        let trimmed = line.trim();
        if trimmed.is_empty() {
            return Err(
                "Protocolo HTTP violado: linha em branco inesperada antes do tamanho do chunk."
                    .to_string(),
            );
        }

        // Chunk header: <hex_size>[;extensions]
        let hex_part = trimmed.split(';').next().unwrap_or(trimmed).trim();
        if hex_part.is_empty() || !hex_part.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(format!(
                "Tamanho de chunk HTTP hexadecimal inválido ('{hex_part}')."
            ));
        }
        let chunk_size = u64::from_str_radix(hex_part, 16).map_err(|e| {
            format!("Tamanho de chunk HTTP hexadecimal inválido ('{hex_part}'): {e}")
        })?;

        if chunk_size > MAX_SINGLE_CHUNK_BYTES {
            return Err(format!(
                "Tamanho de chunk HTTP ({chunk_size} bytes) excede o limite de segurança ({MAX_SINGLE_CHUNK_BYTES} bytes)."
            ));
        }

        if chunk_size == 0 {
            let mut trailer_count = 0usize;
            loop {
                let Some(trailer_line) = read_line_bounded(
                    &mut reader,
                    MAX_HTTP_LINE_BYTES,
                    idle_timeout,
                    "trailer HTTP do Kubo",
                )
                .await?
                else {
                    return Err(
                        "Protocolo HTTP violado: trailers HTTP truncados antes do terminador final."
                            .to_string(),
                    );
                };

                if trailer_line.trim().is_empty() {
                    break;
                }

                trailer_count += 1;
                if trailer_count > MAX_HTTP_HEADERS_COUNT {
                    return Err(
                        "Stream chunked excedeu o limite máximo de trailers HTTP.".to_string()
                    );
                }

                if let Some((name, val)) = trailer_line.split_once(':') {
                    let name_trimmed = name.trim();
                    if name_trimmed.eq_ignore_ascii_case("x-stream-error")
                        || name_trimmed.eq_ignore_ascii_case("x-ipfs-error")
                    {
                        let err_msg = val.trim();
                        if !err_msg.is_empty() {
                            return Err(format!(
                                "Erro terminal do Kubo recebido via HTTP trailer (X-Stream-Error): {err_msg}"
                            ));
                        }
                    }
                }
            }
            break;
        }

        // Lê o corpo do chunk em fatias fixas de no máximo 64 KiB com timeout de inatividade por leitura parcial
        let mut remaining = chunk_size;
        while remaining > 0 {
            let to_read = std::cmp::min(remaining, io_buf.len() as u64) as usize;
            read_exact_with_idle_timeout(
                &mut reader,
                &mut io_buf[..to_read],
                idle_timeout,
                "Timeout de inatividade ao ler corpo de chunk HTTP do Kubo.",
                "Falha de transporte ao ler corpo do chunk HTTP",
            )
            .await?;

            hasher.update(&io_buf[..to_read]);
            output.write_chunk(&io_buf[..to_read], idle_timeout).await?;

            remaining -= to_read as u64;
            total_bytes = total_bytes
                .checked_add(to_read as u64)
                .ok_or_else(|| "Overflow na contagem total de bytes chunked.".to_string())?;
        }

        // Consome e valida estritamente o delimitador \r\n após o corpo do chunk
        let mut crlf = [0u8; 2];
        read_exact_with_idle_timeout(
            &mut reader,
            &mut crlf,
            idle_timeout,
            "Timeout ao ler delimitador CRLF de chunk HTTP.",
            "Falha ao ler delimitador de chunk HTTP",
        )
        .await?;

        if crlf != *b"\r\n" {
            return Err(
                "Enquadramento HTTP chunked corrompido: delimitador CRLF ausente após bloco."
                    .to_string(),
            );
        }
    }

    Ok(total_bytes)
}

async fn read_exact_with_idle_timeout<R>(
    reader: &mut R,
    buf: &mut [u8],
    idle_timeout: Duration,
    timeout_msg: &str,
    io_err_prefix: &str,
) -> Result<(), String>
where
    R: tokio::io::AsyncRead + Unpin,
{
    use tokio::io::AsyncReadExt;

    let mut offset = 0usize;
    while offset < buf.len() {
        let n = tokio::time::timeout(idle_timeout, reader.read(&mut buf[offset..]))
            .await
            .map_err(|_| timeout_msg.to_string())?
            .map_err(|e| format!("{io_err_prefix}: {e}"))?;
        if n == 0 {
            return Err(format!(
                "{io_err_prefix}: conexão encerrada prematuramente (EOF)."
            ));
        }
        offset += n;
    }
    Ok(())
}

/// Converte uma duração textual retornada pelo Kubo (ex.: `"17.42ms"`, `"1.25s"`, `"840µs"`, `"n/a"`)
/// para milissegundos finitos não negativos.
pub(crate) fn parse_kubo_latency_ms(raw: Option<&str>) -> Option<f64> {
    let trimmed = raw?.trim();
    if trimmed.is_empty()
        || trimmed.eq_ignore_ascii_case("n/a")
        || trimmed.eq_ignore_ascii_case("na")
        || trimmed.starts_with('-')
    {
        return None;
    }

    let mut idx = 0;
    let bytes = trimmed.as_bytes();
    let mut total_ms = 0.0_f64;
    let mut parsed_any = false;

    while idx < trimmed.len() {
        let num_start = idx;
        while idx < bytes.len() && (bytes[idx].is_ascii_digit() || bytes[idx] == b'.') {
            idx += 1;
        }
        if idx == num_start {
            return None;
        }
        let value: f64 = trimmed[num_start..idx].parse().ok()?;
        if !value.is_finite() || value < 0.0 {
            return None;
        }

        let unit_start = idx;
        let rest = &trimmed[unit_start..];
        let mut unit_end = unit_start;
        for (byte_offset, ch) in rest.char_indices() {
            if ch.is_ascii_digit() || ch == '.' {
                break;
            }
            unit_end = unit_start + byte_offset + ch.len_utf8();
        }
        if unit_end == unit_start {
            return None;
        }

        let unit = &trimmed[unit_start..unit_end];
        let factor_ms = match unit {
            "ns" => 1e-6,
            "µs" | "μs" | "us" => 1e-3,
            "ms" => 1.0,
            "s" => 1_000.0,
            "m" => 60_000.0,
            "h" => 3_600_000.0,
            _ => return None,
        };
        total_ms += value * factor_ms;
        parsed_any = true;
        idx = unit_end;
    }

    if parsed_any && total_ms.is_finite() && total_ms >= 0.0 {
        Some(total_ms)
    } else {
        None
    }
}

fn map_kubo_direction(direction: Option<KuboConnectionDirection>) -> IpfsPeerDirection {
    match direction {
        Some(KuboConnectionDirection::Inbound) => IpfsPeerDirection::Inbound,
        Some(KuboConnectionDirection::Outbound) => IpfsPeerDirection::Outbound,
        Some(KuboConnectionDirection::Unknown) | None => IpfsPeerDirection::Unknown,
    }
}

#[cfg(test)]
pub(crate) fn parse_kubo_direction_value(raw: Option<&serde_json::Value>) -> IpfsPeerDirection {
    let Some(val) = raw else {
        return IpfsPeerDirection::Unknown;
    };
    let parsed: Option<KuboConnectionDirection> = serde_json::from_value(val.clone()).ok();
    map_kubo_direction(parsed)
}

fn normalize_peer_streams(streams: Option<Vec<super::models::KuboStreamInfo>>) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in streams.unwrap_or_default() {
        let Some(proto) = item.protocol else {
            continue;
        };
        let cleaned = proto.trim();
        if cleaned.is_empty() {
            continue;
        }
        if seen.insert(cleaned.to_string()) {
            out.push(cleaned.to_string());
        }
    }
    out.sort_by(|a, b| {
        let a_bitswap = a.to_ascii_lowercase().contains("bitswap");
        let b_bitswap = b.to_ascii_lowercase().contains("bitswap");
        b_bitswap.cmp(&a_bitswap).then_with(|| a.cmp(b))
    });
    out
}

fn build_swarm_peers_snapshot(resp: KuboSwarmPeersResponse) -> IpfsSwarmPeersSnapshot {
    let mut peers = Vec::new();
    let mut inbound_count = 0usize;
    let mut outbound_count = 0usize;
    let mut bitswap_count = 0usize;
    let mut relay_count = 0usize;

    for raw in resp.peers.unwrap_or_default() {
        let peer_id = raw.peer.unwrap_or_default().trim().to_string();
        if peer_id.is_empty() {
            continue;
        }
        let addr = raw.addr.unwrap_or_default().trim().to_string();
        let latency_ms = parse_kubo_latency_ms(raw.latency.as_deref());
        let direction = map_kubo_direction(raw.direction);
        let muxer = raw.muxer.unwrap_or_default().trim().to_string();
        let streams = normalize_peer_streams(raw.streams);

        match direction {
            IpfsPeerDirection::Inbound => inbound_count += 1,
            IpfsPeerDirection::Outbound => outbound_count += 1,
            IpfsPeerDirection::Unknown => {}
        }
        if streams
            .iter()
            .any(|s| s.to_ascii_lowercase().contains("bitswap"))
        {
            bitswap_count += 1;
        }
        if addr.contains("/p2p-circuit") {
            relay_count += 1;
        }

        peers.push(IpfsSwarmPeer {
            peer_id,
            addr,
            latency_ms,
            direction,
            muxer,
            streams,
        });
    }

    peers.sort_by(|a, b| match (a.latency_ms, b.latency_ms) {
        (Some(la), Some(lb)) => la.total_cmp(&lb).then_with(|| a.peer_id.cmp(&b.peer_id)),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => a.peer_id.cmp(&b.peer_id),
    });

    let total_count = peers.len();
    let collected_at_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    IpfsSwarmPeersSnapshot {
        peers,
        total_count,
        inbound_count,
        outbound_count,
        bitswap_count,
        relay_count,
        collected_at_ms,
    }
}

#[cfg(test)]
mod swarm_peers_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_parse_kubo_latency_ms_units_and_invalid_values() {
        assert!((parse_kubo_latency_ms(Some("17.42ms")).unwrap() - 17.42).abs() < 1e-6);
        assert!((parse_kubo_latency_ms(Some("1.25s")).unwrap() - 1250.0).abs() < 1e-6);
        assert!((parse_kubo_latency_ms(Some("840µs")).unwrap() - 0.84).abs() < 1e-6);
        assert!((parse_kubo_latency_ms(Some("850us")).unwrap() - 0.85).abs() < 1e-6);
        assert!((parse_kubo_latency_ms(Some("500ns")).unwrap() - 0.0005).abs() < 1e-8);
        assert!((parse_kubo_latency_ms(Some("1m2s")).unwrap() - 62_000.0).abs() < 1e-6);
        assert_eq!(parse_kubo_latency_ms(Some("n/a")), None);
        assert_eq!(parse_kubo_latency_ms(Some("")), None);
        assert_eq!(parse_kubo_latency_ms(Some("-5ms")), None);
        assert_eq!(parse_kubo_latency_ms(None), None);
    }

    #[test]
    fn test_parse_kubo_direction_variants() {
        assert_eq!(
            parse_kubo_direction_value(Some(&json!(1))),
            IpfsPeerDirection::Inbound
        );
        assert_eq!(
            parse_kubo_direction_value(Some(&json!("inbound"))),
            IpfsPeerDirection::Inbound
        );
        assert_eq!(
            parse_kubo_direction_value(Some(&json!(2))),
            IpfsPeerDirection::Outbound
        );
        assert_eq!(
            parse_kubo_direction_value(Some(&json!("outbound"))),
            IpfsPeerDirection::Outbound
        );
        assert_eq!(
            parse_kubo_direction_value(Some(&json!(0))),
            IpfsPeerDirection::Unknown
        );
        assert_eq!(
            parse_kubo_direction_value(Some(&json!("unknown"))),
            IpfsPeerDirection::Unknown
        );
        assert_eq!(parse_kubo_direction_value(None), IpfsPeerDirection::Unknown);
    }

    #[test]
    fn test_build_swarm_peers_snapshot_dedups_sorts_and_handles_null_peers() {
        let null_resp: KuboSwarmPeersResponse =
            serde_json::from_str(r#"{"Peers": null}"#).expect("JSON válido");
        let empty = build_swarm_peers_snapshot(null_resp);
        assert_eq!(empty.total_count, 0);
        assert!(empty.peers.is_empty());

        let resp: KuboSwarmPeersResponse = serde_json::from_value(json!({
            "Peers": [
                {
                    "Peer": "12D3KooWPeerSlow",
                    "Addr": "/ip4/1.2.3.4/tcp/4001/p2p-circuit",
                    "Latency": "n/a",
                    "Direction": 1,
                    "Muxer": "yamux",
                    "Streams": [
                        {"Protocol": "/ipfs/id/1.0.0"},
                        {"Protocol": "/ipfs/bitswap/1.2.0"},
                        {"Protocol": "/ipfs/bitswap/1.2.0"},
                        {"Protocol": ""}
                    ]
                },
                {
                    "Peer": "12D3KooWPeerFast",
                    "Addr": "/ip4/5.6.7.8/udp/4001/quic-v1",
                    "Latency": "12.5ms",
                    "Direction": "outbound",
                    "Muxer": "",
                    "Streams": [{"Protocol": "/ipfs/kad/1.0.0"}]
                }
            ]
        }))
        .expect("JSON válido");

        let snap = build_swarm_peers_snapshot(resp);
        assert_eq!(snap.total_count, 2);
        assert_eq!(snap.inbound_count, 1);
        assert_eq!(snap.outbound_count, 1);
        assert_eq!(snap.bitswap_count, 1);
        assert_eq!(snap.relay_count, 1);
        assert_eq!(snap.peers[0].peer_id, "12D3KooWPeerFast");
        assert_eq!(snap.peers[1].peer_id, "12D3KooWPeerSlow");
        assert_eq!(
            snap.peers[1].streams,
            vec![
                "/ipfs/bitswap/1.2.0".to_string(),
                "/ipfs/id/1.0.0".to_string()
            ]
        );
    }

    #[tokio::test]
    async fn test_query_daemon_status_populates_storage_max_and_addresses() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind loopback");
        let addr = listener.local_addr().expect("local addr");

        let server = tokio::spawn(async move {
            for _ in 0..4 {
                let Ok((mut socket, _)) = listener.accept().await else {
                    break;
                };
                tokio::spawn(async move {
                    let mut buf = [0u8; 2048];
                    let n = socket.read(&mut buf).await.unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let first_line = req.lines().next().unwrap_or("");
                    let body = if first_line.contains("/api/v0/version") {
                        r#"{"Version":"0.43.2"}"#
                    } else if first_line.contains("/api/v0/id") {
                        r#"{"ID":"12D3KooWTest","Addresses":["/ip4/127.0.0.1/tcp/4001/p2p/12D3KooWTest","/ip4/127.0.0.1/udp/4001/quic-v1/p2p/12D3KooWTest"]}"#
                    } else if first_line.contains("/api/v0/repo/stat") {
                        r#"{"RepoSize":2048,"StorageMax":10737418240,"NumObjects":4}"#
                    } else if first_line.contains("/api/v0/swarm/peers") {
                        r#"{"Peers":[]}"#
                    } else {
                        r#"{}"#
                    };
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    let _ = socket.write_all(resp.as_bytes()).await;
                });
            }
        });

        let client = KuboClient::with_base_url(&format!("http://{addr}/api/v0")).expect("client");
        let status = client.query_daemon_status().await;

        assert!(status.running);
        assert_eq!(status.version.as_deref(), Some("0.43.2"));
        assert_eq!(status.peer_id.as_deref(), Some("12D3KooWTest"));
        assert_eq!(status.repo_size_bytes, Some(2048));
        assert_eq!(status.storage_max_bytes, Some(10_737_418_240));
        assert_eq!(
            status.addresses.as_ref().map(|a| a.len()),
            Some(2),
            "addresses deve conter os multiaddrs retornados por /id"
        );
        assert_eq!(status.peers_count, Some(0));

        server.abort();
    }
}
