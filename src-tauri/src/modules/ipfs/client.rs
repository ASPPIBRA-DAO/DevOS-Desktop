//! Cliente HTTP assíncrono para a API RPC local do Kubo (porta 5001).
//!
//! A comunicação é estritamente vinculada a interfaces de loopback (`127.0.0.1`, `::1`, `localhost`),
//! sem uso de proxies externos, sem seguimento de redirects HTTP e sem exposição de rotas administrativas à rede pública.

use reqwest::multipart::{Form, Part};
use reqwest::redirect::Policy;
use reqwest::{Body, Client, Response};
use sha2::Digest;
use std::time::Duration;

use super::models::{
    IpfsAllPinsVerifyResult, IpfsDaemonStatus, IpfsPinType, IpfsProviderPeer,
    KUBO_ROUTING_EVENT_FINAL_PEER, KUBO_ROUTING_EVENT_PEER_RESPONSE, KUBO_ROUTING_EVENT_PROVIDER,
    KUBO_ROUTING_EVENT_QUERY_ERROR, KuboAddResponse, KuboIdResponse, KuboPinAddResponse,
    KuboPinLsResponse, KuboPinRmResponse, KuboPinVerifyItem, KuboRefsItem, KuboRepoStatResponse,
    KuboRoutingFindprovsItem, KuboRpcError, KuboSwarmPeersResponse, KuboVersionResponse,
    PinVerifyEvaluation, RoutingFindProvsOutcome,
};

pub const DEFAULT_KUBO_RPC_BASE_URL: &str = "http://127.0.0.1:5001/api/v0";

const STATUS_TIMEOUT_SECS: u64 = 2;
const CONNECT_TIMEOUT_SECS: u64 = 10;
const STREAM_IDLE_TIMEOUT_SECS: u64 = 30;
const DEFAULT_FINDPROVS_TIMEOUT_SECS: u64 = 10;
const FINDPROVS_HTTP_SLACK_SECS: u64 = 5;

const CHUNK_STREAM_BUFFER_BYTES: usize = 65_536; // 64 KiB fixos por iteração de leitura
const MAX_HTTP_LINE_BYTES: usize = 8_192;
const MAX_HTTP_HEADERS_COUNT: usize = 128;
const MAX_ERROR_BODY_BYTES: usize = 16_384;
const MAX_SINGLE_CHUNK_BYTES: u64 = 1_073_741_824; // 1 GiB por frame chunked individual
const MAX_CID_LENGTH: usize = 256;

#[derive(Clone, Debug)]
pub struct KuboClient {
    base_url: String,
    client: Client,
    connect_timeout: Duration,
    stream_idle_timeout: Duration,
    max_transfer_timeout: Option<Duration>,
    routing_findprovs_timeout: Duration,
}

impl KuboClient {
    pub fn new() -> Result<Self, String> {
        Self::with_base_url(DEFAULT_KUBO_RPC_BASE_URL)
    }

    pub fn with_base_url(base_url: impl Into<String>) -> Result<Self, String> {
        let base_url_str = base_url.into();
        let _ = parse_http_target(&base_url_str)?;

        let connect_timeout = Duration::from_secs(CONNECT_TIMEOUT_SECS);
        let stream_idle_timeout = Duration::from_secs(STREAM_IDLE_TIMEOUT_SECS);

        let client = Self::build_http_client(connect_timeout, stream_idle_timeout)?;

        Ok(Self {
            base_url: base_url_str,
            client,
            connect_timeout,
            stream_idle_timeout,
            max_transfer_timeout: None,
            routing_findprovs_timeout: Duration::from_secs(DEFAULT_FINDPROVS_TIMEOUT_SECS),
        })
    }

    fn build_http_client(
        connect_timeout: Duration,
        read_idle_timeout: Duration,
    ) -> Result<Client, String> {
        Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .connect_timeout(connect_timeout)
            .read_timeout(read_idle_timeout)
            .build()
            .map_err(|e| {
                format!("Falha ao construir cliente HTTP Kubo (no_proxy + sem redirects): {e}")
            })
    }

    /// Configura timeouts customizados de conexão, inatividade e teto total opcional
    /// (utilizado em testes determinísticos de timeout).
    pub fn with_stream_timeouts(
        mut self,
        connect_timeout: Duration,
        stream_idle_timeout: Duration,
        transfer_timeout: Duration,
    ) -> Self {
        self.connect_timeout = connect_timeout;
        self.stream_idle_timeout = stream_idle_timeout;
        self.max_transfer_timeout = Some(transfer_timeout);
        if let Ok(rebuilt) = Self::build_http_client(connect_timeout, stream_idle_timeout) {
            self.client = rebuilt;
        }
        self
    }

    /// Configura o timeout de inatividade por chunk/leitura mantendo teto total desabilitado (`None`) ou opcional.
    pub fn with_idle_and_optional_max_timeout(
        mut self,
        connect_timeout: Duration,
        stream_idle_timeout: Duration,
        max_transfer_timeout: Option<Duration>,
    ) -> Self {
        self.connect_timeout = connect_timeout;
        self.stream_idle_timeout = stream_idle_timeout;
        self.max_transfer_timeout = max_transfer_timeout;
        if let Ok(rebuilt) = Self::build_http_client(connect_timeout, stream_idle_timeout) {
            self.client = rebuilt;
        }
        self
    }

    /// Configura o timeout da busca de provedores na DHT (`/api/v0/routing/findprovs`, padrão `10s`).
    pub fn with_routing_findprovs_timeout(mut self, timeout: Duration) -> Self {
        self.routing_findprovs_timeout = timeout;
        self
    }

    /// Constrói a URL completa de um endpoint RPC após validar estritamente a política de loopback.
    fn endpoint_url(&self, subpath: &str) -> Result<String, String> {
        let (host, port, base_path) = parse_http_target(&self.base_url)?;
        let host_authority = format_host_for_authority(&host);
        let clean_sub = subpath.trim_start_matches('/');
        if base_path.is_empty() {
            Ok(format!("http://{host_authority}:{port}/{clean_sub}"))
        } else {
            Ok(format!(
                "http://{host_authority}:{port}{base_path}/{clean_sub}"
            ))
        }
    }

    /// Verifica de forma não bloqueante se o daemon Kubo está respondendo na rota `/version`.
    pub async fn is_alive(&self) -> bool {
        let Ok(url) = self.endpoint_url("version") else {
            return false;
        };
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
        let url = self.endpoint_url("shutdown")?;
        let res = self
            .client
            .post(&url)
            .timeout(Duration::from_secs(STATUS_TIMEOUT_SECS))
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/shutdown): {e}"))?;

        let _ = ensure_success_status(res, "/shutdown").await?;
        Ok(())
    }

    /// Obtém a versão do Kubo (`/api/v0/version`).
    pub async fn get_version(&self) -> Result<KuboVersionResponse, String> {
        let url = self.endpoint_url("version")?;
        let res = self
            .client
            .post(&url)
            .timeout(Duration::from_secs(STATUS_TIMEOUT_SECS))
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/version): {e}"))?;

        let res = ensure_success_status(res, "/version").await?;

        res.json::<KuboVersionResponse>()
            .await
            .map_err(|e| format!("Falha ao decodificar versão do Kubo: {e}"))
    }

    /// Consulta a identificação do nó (`/api/v0/id`).
    pub async fn get_node_id(&self) -> Result<KuboIdResponse, String> {
        let url = self.endpoint_url("id")?;
        let res = self
            .client
            .post(&url)
            .timeout(Duration::from_secs(STATUS_TIMEOUT_SECS))
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/id): {e}"))?;

        let res = ensure_success_status(res, "/id").await?;

        res.json::<KuboIdResponse>()
            .await
            .map_err(|e| format!("Falha ao decodificar ID do nó: {e}"))
    }

    /// Consulta estatísticas completas do repositório local (`/api/v0/repo/stat`).
    pub async fn get_repo_stat(&self) -> Result<KuboRepoStatResponse, String> {
        self.fetch_repo_stat(false).await
    }

    /// Consulta apenas métricas rápidas de tamanho do repositório (`/api/v0/repo/stat?size-only=true`),
    /// evitando contagem completa de blocos durante o polling periódico de telemetria.
    pub async fn get_repo_stat_size_only(&self) -> Result<KuboRepoStatResponse, String> {
        self.fetch_repo_stat(true).await
    }

    async fn fetch_repo_stat(&self, size_only: bool) -> Result<KuboRepoStatResponse, String> {
        let url = self.endpoint_url("repo/stat")?;
        let mut req = self
            .client
            .post(&url)
            .timeout(Duration::from_secs(STATUS_TIMEOUT_SECS));
        if size_only {
            req = req.query(&[("size-only", "true")]);
        }

        let res = req
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/repo/stat): {e}"))?;

        let res = ensure_success_status(res, "/repo/stat").await?;

        res.json::<KuboRepoStatResponse>()
            .await
            .map_err(|e| format!("Falha ao decodificar status do repositório: {e}"))
    }

    /// Consulta os peers conectados na rede (`/api/v0/swarm/peers`).
    pub async fn get_swarm_peers(&self) -> Result<KuboSwarmPeersResponse, String> {
        self.fetch_swarm_peers(false).await
    }

    /// Consulta os peers conectados com telemetria completa de streams, latência, direção e Identify.
    pub async fn get_swarm_peers_detailed(&self) -> Result<KuboSwarmPeersResponse, String> {
        self.fetch_swarm_peers(true).await
    }

    async fn fetch_swarm_peers(&self, detailed: bool) -> Result<KuboSwarmPeersResponse, String> {
        let url = self.endpoint_url("swarm/peers")?;
        let mut req = self
            .client
            .post(&url)
            .timeout(Duration::from_secs(STATUS_TIMEOUT_SECS));
        if detailed {
            req = req.query(&[
                ("streams", "true"),
                ("latency", "true"),
                ("direction", "true"),
                ("identify", "true"),
            ]);
        }

        let res = req
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/swarm/peers): {e}"))?;

        let res = ensure_success_status(res, "/swarm/peers").await?;

        res.json::<KuboSwarmPeersResponse>()
            .await
            .map_err(|e| format!("Falha ao decodificar lista de peers: {e}"))
    }

    /// Conecta o nó local a um peer específico via multiaddr (`/api/v0/swarm/connect?arg=<multiaddr>`).
    pub async fn swarm_connect(&self, multiaddr: &str) -> Result<(), String> {
        let valid_multiaddr = validate_multiaddr(multiaddr)?;
        let url = self.endpoint_url("swarm/connect")?;

        let res = self
            .client
            .post(&url)
            .query(&[("arg", valid_multiaddr)])
            .timeout(self.connect_timeout)
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/swarm/connect): {e}"))?;

        let _ = ensure_success_status(res, "/swarm/connect").await?;
        Ok(())
    }

    /// Consolida o status operacional completo do nó local.
    ///
    /// Utiliza `/version` como sonda única de disponibilidade e executa `/id`,
    /// `/repo/stat?size-only=true` e `/swarm/peers` em paralelo via `tokio::join!`.
    pub async fn query_daemon_status(&self) -> IpfsDaemonStatus {
        let Ok(version_info) = self.get_version().await else {
            return IpfsDaemonStatus::default();
        };

        let (node_id_res, repo_stat_res, swarm_peers_res) = tokio::join!(
            self.get_node_id(),
            self.get_repo_stat_size_only(),
            self.get_swarm_peers()
        );

        let peers_count = swarm_peers_res
            .ok()
            .and_then(|s| s.peers)
            .map(|p| p.len() as u32);
        let repo_size = repo_stat_res.ok().and_then(|r| r.effective_repo_size());
        let peer_id = node_id_res.ok().and_then(|n| n.id);
        let version = version_info.version;

        IpfsDaemonStatus {
            running: true,
            peer_id,
            repo_size_bytes: repo_size,
            peers_count,
            version,
            origin: None,
        }
    }

    /// Envia um fluxo de arquivo para o Kubo via `/api/v0/add` sem teto fixo de 300 s (apenas timeout de inatividade
    /// e teto total opcional configurável).
    ///
    /// NOTA SOBRE TRAILERS HTTP:
    /// A biblioteca `reqwest` não expõe trailers HTTP (`X-Stream-Error`) ao final de respostas `chunked`
    /// (ao contrário de `cat_to_writer`, que opera diretamente sobre HTTP/1.1 TCP). Para mitigar essa limitação
    /// e impedir falsos sucessos em streams abortados pelo Kubo, esta função processa o NDJSON incrementalmente
    /// com limite por linha e exige que a **última** linha não vazia do stream seja um objeto completo contendo
    /// um `Hash` estruturalmente válido (`validate_cid`), tratando qualquer stream sem `Hash` terminal como truncado.
    pub async fn add_file_multipart(
        &self,
        file_name: &str,
        body: Body,
        pin: bool,
    ) -> Result<KuboAddResponse, String> {
        let url = self.endpoint_url("add")?;
        let pin_str = if pin { "true" } else { "false" };
        let part = Part::stream(body).file_name(file_name.to_string());
        let form = Form::new().part("file", part);
        let idle_timeout = self.stream_idle_timeout;

        let transfer_fut = async {
            let mut req = self
                .client
                .post(&url)
                .query(&[("pin", pin_str), ("quieter", "true")])
                .header("TE", "trailers")
                .header("Connection", "TE")
                .multipart(form);
            if let Some(max_t) = self.max_transfer_timeout {
                req = req.timeout(max_t);
            }

            let res = req
                .send()
                .await
                .map_err(|e| format!("Falha de conexão com Kubo RPC (/add): {e}"))?;

            let res = ensure_success_status(res, "/add").await?;

            let mut last_non_empty_obj: Option<KuboAddResponse> = None;

            consume_ndjson_stream(
                res,
                idle_timeout,
                MAX_HTTP_LINE_BYTES,
                "/add",
                |trimmed, _idx| {
                    let obj: KuboAddResponse = serde_json::from_str(trimmed).map_err(|e| {
                        format!("Falha ao decodificar linha JSON de /add ('{trimmed}'): {e}")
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
                    Ok(())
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
                    "Stream de Kubo /api/v0/add truncado antes da conclusão: última linha NDJSON não contém Hash final (possível falha reportada em trailer X-Stream-Error)."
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
    /// (ex.: buffers em memória), sem teto fixo de 300 s (apenas timeout de inatividade e teto opcional).
    pub async fn cat_to_writer<W: std::io::Write>(
        &self,
        cid: &str,
        offline: bool,
        writer: W,
        hasher: &mut sha2::Sha256,
    ) -> Result<u64, String> {
        self.cat_with_output(cid, offline, CatOutput::SyncWriter(writer), hasher)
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
        self.cat_with_output(
            cid,
            offline,
            CatOutput::<std::io::Sink>::BoundedChannel(tx),
            hasher,
        )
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
        self.cat_with_output(cid, offline, CatOutput::<std::io::Sink>::AsyncSink, hasher)
            .await
    }

    async fn cat_with_output<W: std::io::Write>(
        &self,
        cid: &str,
        offline: bool,
        output: CatOutput<W>,
        hasher: &mut sha2::Sha256,
    ) -> Result<u64, String> {
        let valid_cid = validate_cid(cid)?;
        let (host, port, base_path) = parse_http_target(&self.base_url)?;

        let idle_timeout = self.stream_idle_timeout;
        let connect_timeout = self.connect_timeout;

        let fut = self.cat_to_output_inner(
            valid_cid,
            offline,
            &host,
            port,
            &base_path,
            connect_timeout,
            idle_timeout,
            output,
            hasher,
        );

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

    #[allow(clippy::too_many_arguments)]
    async fn cat_to_output_inner<W: std::io::Write>(
        &self,
        valid_cid: &str,
        offline: bool,
        host: &str,
        port: u16,
        base_path: &str,
        connect_timeout: Duration,
        idle_timeout: Duration,
        mut output: CatOutput<W>,
        hasher: &mut sha2::Sha256,
    ) -> Result<u64, String> {
        use tokio::io::{AsyncReadExt, AsyncWriteExt, BufReader};

        let mut stream = tokio::time::timeout(
            connect_timeout,
            tokio::net::TcpStream::connect((host, port)),
        )
        .await
        .map_err(|_| "Timeout ao conectar ao daemon Kubo (/cat)".to_string())?
        .map_err(|e| format!("Falha de conexão com Kubo em {host}:{port}: {e}"))?;

        let encoded_query = build_cat_query(valid_cid, offline);

        let path_prefix = if base_path.is_empty() {
            String::new()
        } else {
            base_path.to_string()
        };
        let request_target = format!("{path_prefix}/cat?{encoded_query}");
        let host_header = format!("{}:{}", format_host_for_authority(host), port);

        // RFC 7230: TE: trailers e Connection: close, TE instruem o servidor Go a enviar trailers
        let req = format!(
            "POST {request_target} HTTP/1.1\r\n\
             Host: {host_header}\r\n\
             Connection: close, TE\r\n\
             TE: trailers\r\n\
             Content-Length: 0\r\n\
             \r\n"
        );

        tokio::time::timeout(idle_timeout, stream.write_all(req.as_bytes()))
            .await
            .map_err(|_| "Timeout ao enviar requisição /cat ao Kubo.".to_string())?
            .map_err(|e| format!("Falha ao enviar requisição /cat ao Kubo: {e}"))?;

        let mut buf_reader = BufReader::new(stream);

        // 1. Ler linha de status HTTP com limite estrito de bytes e timeout
        let status_line = read_line_bounded(
            &mut buf_reader,
            MAX_HTTP_LINE_BYTES,
            idle_timeout,
            "status HTTP de /cat",
        )
        .await?
        .ok_or_else(|| "Kubo encerrou a conexão sem enviar status HTTP em /cat.".to_string())?;

        let status_code = parse_http_status_code(&status_line)?;
        if status_code != 200 {
            let mut headers_seen = 0usize;
            while headers_seen < MAX_HTTP_HEADERS_COUNT {
                match read_line_bounded(
                    &mut buf_reader,
                    MAX_HTTP_LINE_BYTES,
                    idle_timeout,
                    "cabeçalho de erro HTTP de /cat",
                )
                .await
                {
                    Ok(Some(line)) if !line.trim().is_empty() => {
                        headers_seen += 1;
                    }
                    _ => break,
                }
            }

            let mut err_buf = Vec::with_capacity(1024);
            let mut limited_err = (&mut buf_reader).take(MAX_ERROR_BODY_BYTES as u64);
            let _ = tokio::time::timeout(idle_timeout, limited_err.read_to_end(&mut err_buf)).await;
            let raw_err = String::from_utf8_lossy(&err_buf);
            let extracted = extract_kubo_error_message(&raw_err);

            return Err(format!(
                "Kubo RPC (/cat) retornou erro ({}): {}",
                status_line.trim(),
                extracted
            ));
        }

        // 2. Consumir cabeçalhos HTTP com limite de quantidade e tamanho por linha
        let mut is_chunked = false;
        let mut content_length: Option<u64> = None;
        let mut header_count = 0usize;

        loop {
            let Some(header_line) = read_line_bounded(
                &mut buf_reader,
                MAX_HTTP_LINE_BYTES,
                idle_timeout,
                "cabeçalho HTTP de /cat",
            )
            .await?
            else {
                break;
            };

            if header_line.trim().is_empty() {
                break;
            }

            header_count += 1;
            if header_count > MAX_HTTP_HEADERS_COUNT {
                return Err(
                    "Resposta HTTP de /cat excedeu o número máximo permitido de cabeçalhos."
                        .to_string(),
                );
            }

            if let Some((name, val)) = header_line.split_once(':') {
                if name.trim().eq_ignore_ascii_case("transfer-encoding")
                    && val.to_ascii_lowercase().contains("chunked")
                {
                    is_chunked = true;
                } else if name.trim().eq_ignore_ascii_case("content-length") {
                    let parsed_len = val.trim().parse::<u64>().map_err(|e| {
                        format!(
                            "Cabeçalho Content-Length inválido em /cat ('{}'): {e}",
                            val.trim()
                        )
                    })?;
                    if let Some(prev_len) = content_length
                        && prev_len != parsed_len
                    {
                        return Err(format!(
                            "Protocolo HTTP violado em /cat: múltiplos cabeçalhos Content-Length conflitantes ({prev_len} vs {parsed_len})."
                        ));
                    }
                    content_length = Some(parsed_len);
                }
            }
        }

        // 3. Validar framing HTTP estrito (RFC 9112) e decodificar corpo com buffer fixo de 64 KiB
        if is_chunked && content_length.is_some() {
            return Err(
                "Protocolo HTTP violado em /cat: resposta ambígua combina Transfer-Encoding: chunked com Content-Length."
                    .to_string(),
            );
        }

        if is_chunked {
            decode_chunked_to_output_with_timeout(buf_reader, &mut output, hasher, idle_timeout)
                .await
        } else if let Some(len) = content_length {
            let mut remaining = len;
            let mut buf = vec![0u8; CHUNK_STREAM_BUFFER_BYTES];
            while remaining > 0 {
                let to_read = std::cmp::min(remaining, buf.len() as u64) as usize;
                tokio::time::timeout(idle_timeout, buf_reader.read_exact(&mut buf[..to_read]))
                    .await
                    .map_err(|_| {
                        "Timeout de inatividade ao ler corpo Content-Length de /cat.".to_string()
                    })?
                    .map_err(|e| format!("Falha de transporte ao ler stream de dados: {e}"))?;

                hasher.update(&buf[..to_read]);
                output.write_chunk(&buf[..to_read]).await?;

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

    /// Fixa um CID no repositório local via `/api/v0/pin/add` sem teto fixo de 300 s
    /// (mantendo timeout de inatividade por leitura e teto total opcional configurável).
    pub async fn pin_add(&self, cid: &str, recursive: bool) -> Result<Vec<String>, String> {
        let valid_cid = validate_cid(cid)?;
        let url = self.endpoint_url("pin/add")?;
        let recursive_str = if recursive { "true" } else { "false" };
        let idle_timeout = self.stream_idle_timeout;

        let pin_fut = async {
            let mut req = self
                .client
                .post(&url)
                .query(&[("arg", valid_cid), ("recursive", recursive_str)]);
            if let Some(max_t) = self.max_transfer_timeout {
                req = req.timeout(max_t);
            }

            let res = req
                .send()
                .await
                .map_err(|e| format!("Falha de conexão com Kubo RPC (/pin/add): {e}"))?;

            let mut res = ensure_success_status(res, "/pin/add").await?;
            let mut raw_body = Vec::with_capacity(256);
            loop {
                let chunk_opt = tokio::time::timeout(idle_timeout, res.chunk())
                    .await
                    .map_err(|_| "Timeout de inatividade ao aguardar /pin/add.".to_string())?
                    .map_err(|e| format!("Falha ao ler resposta de /pin/add: {e}"))?;
                let Some(chunk) = chunk_opt else {
                    break;
                };
                if raw_body.len().saturating_add(chunk.len()) > MAX_HTTP_LINE_BYTES * 8 {
                    return Err(
                        "Resposta de /pin/add excedeu o limite máximo esperado.".to_string()
                    );
                }
                raw_body.extend_from_slice(&chunk);
            }

            let body: KuboPinAddResponse = serde_json::from_slice(&raw_body)
                .map_err(|e| format!("Falha ao decodificar resposta de pin/add: {e}"))?;

            Ok(body.pins.unwrap_or_default())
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
        let url = self.endpoint_url("pin/rm")?;
        let recursive_str = if recursive { "true" } else { "false" };

        let res = self
            .client
            .post(&url)
            .query(&[("arg", valid_cid), ("recursive", recursive_str)])
            .timeout(Duration::from_secs(STATUS_TIMEOUT_SECS * 10))
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/pin/rm): {e}"))?;

        let res = ensure_success_status(res, "/pin/rm").await?;

        let body = res
            .json::<KuboPinRmResponse>()
            .await
            .map_err(|e| format!("Falha ao decodificar resposta de pin/rm: {e}"))?;

        Ok(body.pins.unwrap_or_default())
    }

    /// Consulta se um CID específico está fixado via `/api/v0/pin/ls?arg=<cid>&type=all`.
    /// Retorna `Ok(Some(pin_type))` se estiver fixado ou `Ok(None)` se não estiver fixado.
    pub async fn pin_ls(&self, cid: &str) -> Result<Option<IpfsPinType>, String> {
        let valid_cid = validate_cid(cid)?;
        let url = self.endpoint_url("pin/ls")?;

        let res = self
            .client
            .post(&url)
            .query(&[("arg", valid_cid), ("type", "all")])
            .timeout(Duration::from_secs(STATUS_TIMEOUT_SECS * 5))
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/pin/ls): {e}"))?;

        if !res.status().is_success() {
            let status = res.status();
            let err_text = res
                .text()
                .await
                .map_err(|e| format!("Falha ao ler corpo de erro de /pin/ls ({status}): {e}"))?;
            let extracted = extract_kubo_error_message(&err_text);
            let lower = extracted.to_ascii_lowercase();
            // Quando não está fixado, o Kubo retorna HTTP 500 com mensagem "path '...' is not pinned"
            if lower.contains("not pinned") {
                return Ok(None);
            }
            return Err(format!(
                "Kubo RPC (/pin/ls) retornou status {status}: {extracted}"
            ));
        }

        let body = res
            .json::<KuboPinLsResponse>()
            .await
            .map_err(|e| format!("Falha ao decodificar resposta de pin/ls: {e}"))?;

        let Some(keys) = body.keys else {
            return Ok(None);
        };

        let item_opt = keys.get(valid_cid).or_else(|| {
            if keys.len() == 1 {
                keys.values().next()
            } else {
                None
            }
        });

        let Some(item) = item_opt else {
            return Ok(None);
        };

        let raw_type = item.r#type.as_deref().map(str::trim).ok_or_else(|| {
            format!("Resposta de /pin/ls não informou o campo Type para o CID '{valid_cid}'.")
        })?;

        let pin_type = parse_kubo_pin_type(raw_type)?;
        Ok(Some(pin_type))
    }

    /// Executa a auditoria completa de todos os pins recursivos do repositório via `/api/v0/pin/verify`,
    /// processando o stream NDJSON incrementalmente chunk a chunk (sem `res.text()`) com limite por linha.
    pub async fn pin_verify(&self, _verbose: bool) -> Result<IpfsAllPinsVerifyResult, String> {
        let url = self.endpoint_url("pin/verify")?;

        let mut req = self
            .client
            .post(&url)
            .query(&[("verbose", "true"), ("quiet", "false")]);
        if let Some(max_t) = self.max_transfer_timeout {
            req = req.timeout(max_t);
        }

        let res = req
            .send()
            .await
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/pin/verify): {e}"))?;

        let res = ensure_success_status(res, "/pin/verify").await?;

        let mut acc = PinVerifyAccumulator::default();
        consume_ndjson_stream(
            res,
            self.stream_idle_timeout,
            MAX_HTTP_LINE_BYTES,
            "/pin/verify",
            |trimmed, line_no| acc.ingest_line(trimmed, line_no),
        )
        .await?;

        Ok(acc.finish())
    }

    /// Verifica a presença completa da DAG local em modo offline via `/api/v0/refs?arg=<cid>&recursive=true&offline=true`.
    ///
    /// Fonte: Kubo RPC API Reference (`/api/v0/refs` — `https://docs.ipfs.tech/reference/kubo/rpc/#api-v0-refs`)
    /// e `core/commands/refs.go` do Kubo v0.43.1 (`arg`, `recursive=true` e flag global `offline=true`).
    pub async fn verify_dag_refs_offline(&self, cid: &str) -> Result<bool, String> {
        let valid_cid = validate_cid(cid)?;
        let url = self.endpoint_url("refs")?;

        let mut req = self.client.post(&url).query(&[
            ("arg", valid_cid),
            ("recursive", "true"),
            ("offline", "true"),
        ]);
        if let Some(max_t) = self.max_transfer_timeout {
            req = req.timeout(max_t);
        }

        let res = tokio::time::timeout(self.connect_timeout, req.send())
            .await
            .map_err(|_| "Timeout ao conectar ao Kubo RPC (/refs).".to_string())?
            .map_err(|e| format!("Falha de conexão com Kubo RPC (/refs): {e}"))?;

        if !res.status().is_success() {
            let status = res.status();
            let err_text = res
                .text()
                .await
                .map_err(|e| format!("Falha ao ler corpo de erro de /refs ({status}): {e}"))?;
            let extracted = extract_kubo_error_message(&err_text);
            if is_missing_local_block_error(&extracted) {
                return Ok(false);
            }
            return Err(format!(
                "Kubo RPC (/refs) retornou status {status}: {extracted}"
            ));
        }

        read_refs_stream(res, self.stream_idle_timeout).await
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
    pub async fn routing_findprovs_detailed(
        &self,
        cid: &str,
        num_providers: u32,
    ) -> Result<RoutingFindProvsOutcome, String> {
        let valid_cid = validate_cid(cid)?;
        let url = self.endpoint_url("routing/findprovs")?;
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

        let res = ensure_success_status(res, "/routing/findprovs").await?;

        let mut acc = RoutingFindProvsAccumulator::default();
        consume_ndjson_stream(
            res,
            self.stream_idle_timeout,
            MAX_HTTP_LINE_BYTES,
            "/routing/findprovs",
            |trimmed, line_no| acc.ingest_line(trimmed, line_no),
        )
        .await?;

        Ok(acc.finish())
    }
}

enum CatOutput<W> {
    SyncWriter(W),
    BoundedChannel(tokio::sync::mpsc::Sender<Vec<u8>>),
    AsyncSink,
}

impl<W: std::io::Write> CatOutput<W> {
    async fn write_chunk(&mut self, bytes: &[u8]) -> Result<(), String> {
        match self {
            Self::SyncWriter(w) => w
                .write_all(bytes)
                .map_err(|e| format!("Falha ao gravar bytes recebidos: {e}")),
            Self::BoundedChannel(tx) => tx
                .send(bytes.to_vec())
                .await
                .map_err(|_| "Canal de escrita em disco encerrado por falha de I/O.".to_string()),
            Self::AsyncSink => Ok(()),
        }
    }
}

/// Consome incrementalmente o stream de `Bytes` de uma `reqwest::Response` (equivalente a `bytes_stream`
/// sobre `hyper::body::Incoming`, sem acumular o corpo inteiro via `res.text()`), aplicando timeout de
/// inatividade por chunk e limite estrito de bytes por linha NDJSON.
async fn consume_ndjson_stream<F>(
    mut res: Response,
    idle_timeout: Duration,
    max_line_bytes: usize,
    endpoint: &str,
    mut on_line: F,
) -> Result<(), String>
where
    F: FnMut(&str, usize) -> Result<(), String>,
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

        for &byte in chunk.as_ref() {
            if byte == b'\n' {
                line_no += 1;
                let line = String::from_utf8(std::mem::take(&mut pending)).map_err(|e| {
                    format!("Bytes UTF-8 inválidos na linha {line_no} de {endpoint}: {e}")
                })?;
                let trimmed = line.trim();
                if !trimmed.is_empty() {
                    on_line(trimmed, line_no)?;
                }
            } else {
                pending.push(byte);
                if pending.len() > max_line_bytes {
                    return Err(format!(
                        "Stream NDJSON de {endpoint} violou o limite máximo de {max_line_bytes} bytes por linha."
                    ));
                }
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
            on_line(trimmed, line_no)?;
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
    if cid.trim().is_empty() {
        return Err("CID de conteúdo ausente ou vazio.".to_string());
    }
    if cid != cid.trim() || cid.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(
            "CID inválido: não pode conter espaços em branco ou caracteres de controle."
                .to_string(),
        );
    }
    if cid.len() > MAX_CID_LENGTH {
        return Err(format!(
            "CID inválido: comprimento ({}) excede o limite máximo permitido ({MAX_CID_LENGTH} caracteres).",
            cid.len()
        ));
    }
    if !cid
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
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
    if !multiaddr.starts_with('/') {
        return Err(format!(
            "Multiaddr inválido ('{multiaddr}'): deve iniciar com '/'."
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
pub fn parse_kubo_pin_type(raw_type: &str) -> Result<IpfsPinType, String> {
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
                self.total_audited += 1;
                Ok(())
            }
            PinVerifyEvaluation::Compromised => {
                self.total_audited += 1;
                for bad in item.collect_bad_nodes() {
                    if !self.bad_nodes.contains(&bad) {
                        self.bad_nodes.push(bad);
                    }
                }
                Ok(())
            }
            PinVerifyEvaluation::Inconclusive => Err(format!(
                "Auditoria /pin/verify inconclusiva na linha {line_no}: resposta não confirma integridade nem especifica blocos corrompidos ('{trimmed}')."
            )),
        }
    }

    fn finish(self) -> IpfsAllPinsVerifyResult {
        let is_clean = self.bad_nodes.is_empty();
        IpfsAllPinsVerifyResult {
            total_pins_audited: self.total_audited,
            bad_nodes_count: self.bad_nodes.len() as u32,
            bad_nodes: self.bad_nodes,
            is_clean,
        }
    }
}

/// Interpreta o stream NDJSON de `/api/v0/pin/verify` garantindo ausência de falsos-positivos.
pub fn parse_pin_verify_ndjson(text: &str) -> Result<IpfsAllPinsVerifyResult, String> {
    let mut acc = PinVerifyAccumulator::default();
    for (idx, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.len() > MAX_HTTP_LINE_BYTES {
            return Err(format!(
                "Linha {} de /pin/verify excedeu o limite máximo de {MAX_HTTP_LINE_BYTES} bytes.",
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

async fn read_refs_stream(mut res: Response, idle_timeout: Duration) -> Result<bool, String> {
    let mut pending = Vec::<u8>::new();
    let mut line_idx = 0usize;

    loop {
        let chunk_opt = tokio::time::timeout(idle_timeout, res.chunk())
            .await
            .map_err(|_| "Timeout de inatividade ao ler stream de /refs.".to_string())?
            .map_err(|e| format!("Falha ao ler chunk de /refs: {e}"))?;

        let Some(chunk) = chunk_opt else {
            break;
        };

        for &byte in chunk.as_ref() {
            if byte == b'\n' {
                line_idx += 1;
                let line = String::from_utf8(std::mem::take(&mut pending))
                    .map_err(|e| format!("UTF-8 inválido na linha {line_idx} de /refs: {e}"))?;
                if !parse_refs_line(&line, line_idx)? {
                    return Ok(false);
                }
            } else {
                pending.push(byte);
                if pending.len() > MAX_HTTP_LINE_BYTES {
                    return Err(format!(
                        "Linha de /refs excedeu limite de {MAX_HTTP_LINE_BYTES} bytes."
                    ));
                }
            }
        }
    }

    if !pending.is_empty() {
        line_idx += 1;
        let line = String::from_utf8(pending)
            .map_err(|e| format!("UTF-8 inválido na linha final de /refs: {e}"))?;
        if !parse_refs_line(&line, line_idx)? {
            return Ok(false);
        }
    }

    Ok(true)
}

fn parse_refs_line(line: &str, idx: usize) -> Result<bool, String> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return Ok(true);
    }

    let item: KuboRefsItem = serde_json::from_str(trimmed).map_err(|e| {
        format!("Falha ao decodificar linha NDJSON {idx} de /refs ('{trimmed}'): {e}")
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
        return Ok(false);
    }

    Ok(true)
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

    fn ingest_line(&mut self, trimmed: &str, line_no: usize) -> Result<(), String> {
        let raw_val: serde_json::Value = serde_json::from_str(trimmed).map_err(|e| {
            format!(
                "Falha ao decodificar evento JSON de /routing/findprovs na linha {line_no}: {e}"
            )
        })?;

        if raw_val
            .get("Type")
            .and_then(|t| t.as_str())
            .is_some_and(|t| t.eq_ignore_ascii_case("error"))
            || (raw_val.get("Message").is_some()
                && raw_val.get("Type").and_then(|t| t.as_i64()).is_none())
        {
            let msg = raw_val
                .get("Message")
                .and_then(|m| m.as_str())
                .unwrap_or("erro RPC reportado em /routing/findprovs");
            return Err(format!(
                "Kubo RPC (/routing/findprovs) retornou erro: {msg}"
            ));
        }

        let item: KuboRoutingFindprovsItem = serde_json::from_value(raw_val).map_err(|e| {
            format!("Estrutura inválida em evento de /routing/findprovs na linha {line_no}: {e}")
        })?;

        match item.r#type {
            Some(KUBO_ROUTING_EVENT_PEER_RESPONSE | KUBO_ROUTING_EVENT_FINAL_PEER) => {
                self.peer_responses_count = self.peer_responses_count.saturating_add(1);
            }
            Some(KUBO_ROUTING_EVENT_QUERY_ERROR) => {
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
            Some(KUBO_ROUTING_EVENT_PROVIDER) => {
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

        Ok(())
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
pub fn parse_routing_findprovs_ndjson(text: &str) -> Result<Vec<IpfsProviderPeer>, String> {
    Ok(parse_routing_findprovs_outcome(text)?.providers)
}

/// Interpreta o stream NDJSON completo de `/api/v0/routing/findprovs`, contabilizando respostas de pares
/// (`PeerResponse = 1`, `FinalPeer = 2`), erros de consulta (`QueryError = 3`) e provedores (`Provider = 4`).
///
/// Fonte dos códigos de evento: `github.com/libp2p/go-libp2p/core/routing/query.go` (`QueryEventType`).
pub fn parse_routing_findprovs_outcome(text: &str) -> Result<RoutingFindProvsOutcome, String> {
    let mut acc = RoutingFindProvsAccumulator::default();
    for (idx, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.len() > MAX_HTTP_LINE_BYTES {
            return Err(format!(
                "Linha {} de /routing/findprovs excedeu o limite máximo de {MAX_HTTP_LINE_BYTES} bytes.",
                idx + 1
            ));
        }
        acc.ingest_line(trimmed, idx + 1)?;
    }
    Ok(acc.finish())
}

/// Parseia e valida uma URL local Kubo RPC, exigindo `http://` sem credenciais e host estritamente loopback.
pub fn parse_http_target(base_url: &str) -> Result<(String, u16, String), String> {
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

async fn ensure_success_status(res: Response, endpoint: &str) -> Result<Response, String> {
    if res.status().is_success() {
        return Ok(res);
    }
    let status = res.status();
    let err_text = res.text().await.unwrap_or_default();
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

    if buf.len() > max_bytes && !buf.ends_with(b"\n") {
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
pub async fn decode_chunked_response<R, W>(
    reader: R,
    writer: W,
    hasher: &mut sha2::Sha256,
) -> Result<u64, String>
where
    R: tokio::io::AsyncBufRead + Unpin,
    W: std::io::Write,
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
pub async fn decode_chunked_response_with_timeout<R, W>(
    reader: R,
    writer: W,
    hasher: &mut sha2::Sha256,
    idle_timeout: Duration,
) -> Result<u64, String>
where
    R: tokio::io::AsyncBufRead + Unpin,
    W: std::io::Write,
{
    let mut out = CatOutput::SyncWriter(writer);
    decode_chunked_to_output_with_timeout(reader, &mut out, hasher, idle_timeout).await
}

async fn decode_chunked_to_output_with_timeout<R, W>(
    mut reader: R,
    output: &mut CatOutput<W>,
    hasher: &mut sha2::Sha256,
    idle_timeout: Duration,
) -> Result<u64, String>
where
    R: tokio::io::AsyncBufRead + Unpin,
    W: std::io::Write,
{
    use tokio::io::AsyncReadExt;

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
            continue;
        }

        // Chunk header: <hex_size>[;extensions]
        let hex_part = trimmed.split(';').next().unwrap_or(trimmed).trim();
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
                    break;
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

                let lower = trailer_line.to_ascii_lowercase();
                if lower.starts_with("x-stream-error:") || lower.starts_with("x-ipfs-error:") {
                    let err_msg = trailer_line
                        .split_once(':')
                        .map(|(_, msg)| msg.trim())
                        .unwrap_or("erro desconhecido");
                    return Err(format!(
                        "Erro terminal do Kubo recebido via HTTP trailer (X-Stream-Error): {err_msg}"
                    ));
                }
            }
            break;
        }

        // Lê o corpo do chunk em fatias fixas de no máximo 64 KiB (zero alocação dinâmica proporcional ao chunk)
        let mut remaining = chunk_size;
        while remaining > 0 {
            let to_read = std::cmp::min(remaining, io_buf.len() as u64) as usize;
            tokio::time::timeout(idle_timeout, reader.read_exact(&mut io_buf[..to_read]))
                .await
                .map_err(|_| {
                    "Timeout de inatividade ao ler corpo de chunk HTTP do Kubo.".to_string()
                })?
                .map_err(|e| format!("Falha de transporte ao ler corpo do chunk HTTP: {e}"))?;

            hasher.update(&io_buf[..to_read]);
            output.write_chunk(&io_buf[..to_read]).await?;

            remaining -= to_read as u64;
            total_bytes = total_bytes
                .checked_add(to_read as u64)
                .ok_or_else(|| "Overflow na contagem total de bytes chunked.".to_string())?;
        }

        // Consome e valida estritamente o delimitador \r\n após o corpo do chunk
        let mut crlf = [0u8; 2];
        tokio::time::timeout(idle_timeout, reader.read_exact(&mut crlf))
            .await
            .map_err(|_| "Timeout ao ler delimitador CRLF de chunk HTTP.".to_string())?
            .map_err(|e| format!("Falha ao ler delimitador de chunk HTTP: {e}"))?;

        if crlf != *b"\r\n" {
            return Err(
                "Enquadramento HTTP chunked corrompido: delimitador CRLF ausente após bloco."
                    .to_string(),
            );
        }
    }

    Ok(total_bytes)
}
