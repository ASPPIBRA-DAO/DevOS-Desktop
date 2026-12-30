//! Controlador de ciclo de vida e diagnóstico do processo Kubo (IPFS Daemon).
//!
//! Políticas de Segurança:
//! 1. Nunca utiliza comandos de shell (`sh -c` ou `bash -c`).
//! 2. Verifica a porta `127.0.0.1:5001` antes de qualquer tentativa de inicialização.
//! 3. Serializa a partida com `tokio::sync::Mutex` sem manter `std::sync::MutexGuard` através de `.await`.
//! 4. Colhe processos filhos encerrados via `try_wait()` (`reap_dead_child_locked`) antes de qualquer decisão de origem/exclusividade.
//! 5. Nunca encerra processos externos iniciados fora do ciclo do DevOS.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStderr, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use super::client::KuboClient;
use super::models::IpfsDaemonStatus;

const LOOPBACK_API_MULTIADDR: &str = "/ip4/127.0.0.1/tcp/5001";
const LOOPBACK_GATEWAY_MULTIADDR: &str = "/ip4/127.0.0.1/tcp/18080";
const MAX_CAPTURED_STDERR_BYTES: usize = 8_192;
const STARTUP_WATCH_STEPS: usize = 8;
const STARTUP_WATCH_STEP_MS: u64 = 50;
const RPC_READY_WAIT_STEPS: usize = 10;
const RPC_READY_WAIT_STEP_MS: u64 = 150;
const GRACEFUL_SHUTDOWN_STEPS: usize = 30;
const GRACEFUL_SHUTDOWN_STEP_MS: u64 = 100;

static START_DAEMON_MUTEX: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static SPAWNED_DAEMON_CHILD: Mutex<Option<Child>> = Mutex::new(None);
static STARTING_DAEMON_CHILD: Mutex<Option<Child>> = Mutex::new(None);
static SPAWNED_REPO_PATH: Mutex<Option<PathBuf>> = Mutex::new(None);
static SPAWNED_SESSION_ID: AtomicU64 = AtomicU64::new(0);
static SPAWNED_STARTED_AT_MS: AtomicU64 = AtomicU64::new(0);
static VERIFIED_REPO_CACHE: Mutex<Option<(u64, PathBuf)>> = Mutex::new(None);
static VERIFIED_PEER_ID_CACHE: Mutex<Option<(u64, String, String)>> = Mutex::new(None);
static APP_SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);

#[cfg(test)]
static EXCLUSIVE_REPO_OVERRIDE: Mutex<Option<bool>> = Mutex::new(None);

#[cfg(test)]
pub(crate) fn set_exclusive_repo_override_for_test(val: Option<bool>) {
    let mut g = EXCLUSIVE_REPO_OVERRIDE
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    *g = val;
    *VERIFIED_PEER_ID_CACHE
        .lock()
        .unwrap_or_else(|p| p.into_inner()) = None;
}

#[cfg(test)]
#[allow(dead_code)]
pub(crate) fn reset_app_shutting_down_for_test() {
    APP_SHUTTING_DOWN.store(false, Ordering::SeqCst);
}

#[cfg(test)]
pub(crate) fn set_spawned_repo_path_for_test(val: Option<PathBuf>) {
    let mut g = SPAWNED_REPO_PATH.lock().unwrap_or_else(|p| p.into_inner());
    *g = val;
    *VERIFIED_REPO_CACHE
        .lock()
        .unwrap_or_else(|p| p.into_inner()) = None;
}

#[cfg(test)]
pub(crate) fn set_spawned_child_for_test(val: Option<Child>) {
    let mut g = SPAWNED_DAEMON_CHILD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    if let Some(mut prev) = g.take() {
        let _ = prev.kill();
        let _ = prev.wait();
    }
    clear_session_metadata_locked();
    if val.is_some() {
        SPAWNED_STARTED_AT_MS.store(now_epoch_ms(), Ordering::SeqCst);
    }
    *g = val;
}

#[cfg(test)]
pub(crate) fn set_starting_child_for_test(val: Option<Child>) {
    let mut g = STARTING_DAEMON_CHILD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    if let Some(mut prev) = g.take() {
        let _ = prev.kill();
        let _ = prev.wait();
    }
    *g = val;
}

#[cfg(test)]
pub(crate) async fn hold_start_daemon_mutex_for_test() -> tokio::sync::MutexGuard<'static, ()> {
    START_DAEMON_MUTEX.lock().await
}

fn now_epoch_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn clear_session_metadata_locked() {
    *SPAWNED_REPO_PATH.lock().unwrap_or_else(|p| p.into_inner()) = None;
    *VERIFIED_REPO_CACHE
        .lock()
        .unwrap_or_else(|p| p.into_inner()) = None;
    *VERIFIED_PEER_ID_CACHE
        .lock()
        .unwrap_or_else(|p| p.into_inner()) = None;
    SPAWNED_STARTED_AT_MS.store(0, Ordering::SeqCst);
    SPAWNED_SESSION_ID.fetch_add(1, Ordering::SeqCst);
}

/// Guard RAII que mantém a posse do `Child` em `STARTING_DAEMON_CHILD` durante o startup
/// e garante `kill()` + `wait()` se a future for cancelada/dropada ou falhar antes da promoção.
struct StartingChildGuard {
    armed: bool,
}

impl StartingChildGuard {
    fn new(child: Child) -> Self {
        let mut g = STARTING_DAEMON_CHILD
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        if let Some(mut prev) = g.take() {
            let _ = prev.kill();
            let _ = prev.wait();
        }
        *g = Some(child);
        Self { armed: true }
    }

    fn disarm(&mut self) {
        self.armed = false;
    }

    fn take_for_promotion(&mut self) -> Option<Child> {
        self.armed = false;
        STARTING_DAEMON_CHILD
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .take()
    }
}

impl Drop for StartingChildGuard {
    fn drop(&mut self) {
        if self.armed
            && let Some(mut child) = STARTING_DAEMON_CHILD
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .take()
        {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// Colhe o `Child` guardado caso já tenha encerrado ou retornado erro em `try_wait()`,
/// limpando `SPAWNED_DAEMON_CHILD`, `SPAWNED_REPO_PATH` e os caches da sessão.
fn reap_dead_child_locked(child_guard: &mut Option<Child>) -> bool {
    if let Some(child) = child_guard.as_mut() {
        match child.try_wait() {
            Ok(None) => return true,
            Ok(Some(status)) => {
                log::warn!(
                    "[IPFS Daemon] Processo filho Kubo encerrou (status: {status}); limpando estado de sessão."
                );
            }
            Err(e) => {
                log::warn!(
                    "[IPFS Daemon] Falha em try_wait() do processo filho Kubo ({e}); limpando estado de sessão."
                );
            }
        }
        *child_guard = None;
        clear_session_metadata_locked();
    }
    false
}

/// Drena continuamente a `stderr` do daemon em thread dedicada para evitar bloqueio de pipe
/// em execuções longas, retendo até `MAX_CAPTURED_STDERR_BYTES` para diagnóstico de falha na partida.
fn spawn_bounded_stderr_drain(mut stderr: ChildStderr) -> Arc<Mutex<Vec<u8>>> {
    let captured = Arc::new(Mutex::new(Vec::with_capacity(1024)));
    let captured_clone = captured.clone();
    std::thread::spawn(move || {
        let mut chunk = [0u8; 1024];
        while let Ok(n) = stderr.read(&mut chunk) {
            if n == 0 {
                break;
            }
            let mut buf = captured_clone.lock().unwrap_or_else(|p| p.into_inner());
            if buf.len() < MAX_CAPTURED_STDERR_BYTES {
                let remaining = MAX_CAPTURED_STDERR_BYTES - buf.len();
                let take = remaining.min(n);
                buf.extend_from_slice(&chunk[..take]);
            }
        }
    });
    captured
}

/// Interpreta erros de inicialização capturados na `stderr` do Kubo, destacando conflitos de porta
/// (API 5001, Gateway 18080/8080, Swarm 4001) ou bloqueio concorrente de repositório (`repo.lock`).
pub(crate) fn format_daemon_startup_error(exit_context: &str, raw_stderr: &str) -> String {
    let trimmed = raw_stderr.trim();
    let lower = trimmed.to_ascii_lowercase();

    if lower.contains("address already in use") || lower.contains("bind:") {
        let port_hint = if lower.contains("18080") {
            "conflito na porta do Gateway HTTP (18080)"
        } else if lower.contains("8080") {
            "conflito na porta do Gateway HTTP (8080)"
        } else if lower.contains("4001") {
            "conflito na porta Swarm P2P (4001)"
        } else if lower.contains("5001") {
            "conflito na porta da API RPC (127.0.0.1:5001)"
        } else {
            "conflito de porta de rede (API/Gateway/Swarm já em uso)"
        };
        return format!(
            "Falha ao iniciar 'ipfs daemon --init' ({port_hint}; {exit_context}): {trimmed}"
        );
    }

    if lower.contains("repo.lock") || lower.contains("someone else has the lock") {
        return format!(
            "Falha ao iniciar 'ipfs daemon --init' (repositório bloqueado por outro processo Kubo; {exit_context}): {trimmed}"
        );
    }

    if trimmed.is_empty() {
        format!("Processo 'ipfs daemon --init' encerrou prematuramente ({exit_context}).")
    } else {
        format!("Processo 'ipfs daemon --init' encerrou prematuramente ({exit_context}): {trimmed}")
    }
}

#[cfg(unix)]
fn send_sigterm_unix(pid: u32) {
    unsafe extern "C" {
        fn kill(pid: i32, sig: i32) -> i32;
    }
    const SIGTERM: i32 = 15;
    if let Ok(pid_i32) = i32::try_from(pid)
        && pid_i32 > 0
    {
        // SAFETY: `pid_i32` pertence ao `std::process::Child` ativo ainda não aguardado (`wait`),
        // portanto o descritor de processo permanece válido na tabela do kernel até o reap.
        unsafe {
            let _ = kill(pid_i32, SIGTERM);
        }
    }
}

fn ipfs_executable_name() -> String {
    let ext = std::env::consts::EXE_EXTENSION;
    if ext.is_empty() {
        "ipfs".to_string()
    } else {
        format!("ipfs.{ext}")
    }
}

fn parse_kubo_version_key(dir_name: &str) -> (u64, u64, u64, String) {
    let stripped = dir_name
        .trim()
        .strip_prefix("kubo_")
        .unwrap_or(dir_name.trim());
    let ver = stripped
        .strip_prefix('v')
        .or_else(|| stripped.strip_prefix('V'))
        .unwrap_or(stripped);
    let core = ver.split(['-', '+']).next().unwrap_or(ver);
    let mut parts = core.split('.');
    let major = parts
        .next()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    let minor = parts
        .next()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    let patch = parts
        .next()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    (major, minor, patch, dir_name.to_string())
}

fn probe_ipfs_binary(candidate: &Path) -> bool {
    Command::new(candidate)
        .arg("version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DaemonOrigin {
    External,
    DevOsSpawned,
    Offline,
}

/// Versão semântica mínima exigida do Kubo (Diretriz Bloco D `#44` / Fase 4).
pub const MIN_KUBO_VERSION: (u64, u64, u64) = (0, 43, 0);

/// Valida se uma string de versão Kubo (ex.: `"0.43.1"`, `"v0.43.0-rc1"`, `"kubo 0.42.9"`)
/// atende ao requisito mínimo `>= 0.43.0`.
pub fn parse_and_validate_kubo_semver(raw: &str) -> Result<(u64, u64, u64), String> {
    let token = raw
        .split_whitespace()
        .find(|part| {
            let trimmed = part.trim_start_matches(['v', 'V']);
            trimmed.chars().next().is_some_and(|c| c.is_ascii_digit()) && trimmed.contains('.')
        })
        .unwrap_or(raw.trim());
    let (major, minor, patch, _) = parse_kubo_version_key(token);
    if (major, minor, patch) == (0, 0, 0) {
        return Err(format!(
            "STORAGE_ERR_KUBO_VERSION: Não foi possível interpretar a versão do Kubo ('{raw}')."
        ));
    }
    if (major, minor, patch) < MIN_KUBO_VERSION {
        return Err(format!(
            "STORAGE_ERR_KUBO_VERSION: Versão do Kubo ({major}.{minor}.{patch}) abaixo do mínimo exigido (>= {}.{}.{}). Atualize o binário Kubo.",
            MIN_KUBO_VERSION.0, MIN_KUBO_VERSION.1, MIN_KUBO_VERSION.2
        ));
    }
    Ok((major, minor, patch))
}

fn validate_kubo_binary_min_version(bin_path: &Path) -> Result<(u64, u64, u64), String> {
    let output = Command::new(bin_path)
        .arg("version")
        .stdin(Stdio::null())
        .stderr(Stdio::piped())
        .stdout(Stdio::piped())
        .output()
        .map_err(|e| format!("STORAGE_ERR_KUBO_VERSION: Falha ao consultar versão do Kubo: {e}"))?;
    if !output.status.success() {
        return Err(
            "STORAGE_ERR_KUBO_VERSION: Comando 'ipfs version' retornou código de erro.".to_string(),
        );
    }
    let raw = String::from_utf8_lossy(&output.stdout);
    parse_and_validate_kubo_semver(&raw)
}

/// Diretório canônico onde o instalador DevOS poderá distribuir futuramente o sidecar Kubo
/// (e, em fase posterior, componentes do IPFS Cluster respeitando papéis trusted/follower).
pub fn get_managed_kubo_binary_candidate() -> Option<PathBuf> {
    let exe_name = ipfs_executable_name();
    if let Ok(exe_path) = std::env::current_exe()
        && let Some(exe_dir) = exe_path.parent()
    {
        for rel in ["kubo", "resources/kubo", "binaries/kubo"] {
            let cand = exe_dir.join(rel).join(&exe_name);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    dirs::data_dir().map(|d| d.join("devos").join("bin").join("kubo").join(&exe_name))
}

pub struct DaemonManager;

impl DaemonManager {
    /// Obtém o diretório de dados canônico dedicado para o repositório IPFS do DevOS (`$APP_DATA_DIR/devos/ipfs`).
    pub fn get_dedicated_devos_repo_dir() -> Option<PathBuf> {
        dirs::data_dir().map(|d| d.join("devos").join("ipfs"))
    }

    /// Verifica sincronamente se há um `Child` iniciado pelo DevOS ainda vivo, colhendo-o caso tenha saído.
    fn has_live_spawned_child() -> bool {
        let mut guard = SPAWNED_DAEMON_CHILD
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        reap_dead_child_locked(&mut guard)
    }

    /// Retorna o PID do processo `ipfs daemon` iniciado pelo DevOS caso ainda esteja vivo.
    pub fn get_live_spawned_pid() -> Option<u32> {
        let mut guard = SPAWNED_DAEMON_CHILD
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        if reap_dead_child_locked(&mut guard) {
            guard.as_ref().map(Child::id)
        } else {
            None
        }
    }

    /// Retorna o tempo ativo (em segundos) do processo `ipfs daemon` iniciado pelo DevOS caso esteja vivo.
    pub fn get_live_spawned_uptime_secs() -> Option<u64> {
        if !Self::has_live_spawned_child() {
            return None;
        }
        let started_ms = SPAWNED_STARTED_AT_MS.load(Ordering::SeqCst);
        if started_ms == 0 {
            return None;
        }
        Some(now_epoch_ms().saturating_sub(started_ms) / 1000)
    }

    /// Obtém o caminho efetivo do repositório Kubo.
    /// Prioriza o caminho explicitamente mantido no estado do processo filho vivo iniciado pelo DevOS.
    /// Caso não tenha sido iniciado pelo DevOS, recorre ao `IPFS_PATH` do processo atual se definido.
    pub fn get_effective_repo_path() -> Option<PathBuf> {
        {
            let mut child_guard = SPAWNED_DAEMON_CHILD
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            let _ = reap_dead_child_locked(&mut child_guard);
        }
        if let Some(ref path) = *SPAWNED_REPO_PATH.lock().unwrap_or_else(|p| p.into_inner()) {
            return Some(path.clone());
        }
        if let Ok(ipfs_path_val) = std::env::var("IPFS_PATH") {
            return Some(PathBuf::from(ipfs_path_val));
        }
        None
    }

    /// Resolve o caminho executável do binário `ipfs` (Kubo) sem versão fixa embutida.
    ///
    /// Ordem de busca (respeitando `std::env::consts::EXE_EXTENSION`):
    /// 1. `ipfs` diretamente no `PATH` atual do processo;
    /// 2. `~/.local/opt/kubo/*/ipfs` ordenado da versão semântica mais recente para a mais antiga;
    /// 3. `~/.local/bin/ipfs` e `~/.bin/ipfs`;
    /// 4. Caminhos padrão de sistema (`/usr/local/bin`, `/usr/bin`, `/opt/kubo`, `/opt/kubo/bin`).
    pub fn resolve_ipfs_binary() -> Option<PathBuf> {
        let exe_name = ipfs_executable_name();

        // 0. Prioriza binário Kubo gerenciado/empacotado pelo instalador DevOS quando presente
        if let Some(managed) = get_managed_kubo_binary_candidate()
            && managed.is_file()
            && probe_ipfs_binary(&managed)
        {
            return Some(managed);
        }

        // 1. Tentar diretamente no PATH
        let path_cmd = PathBuf::from(&exe_name);
        if probe_ipfs_binary(&path_cmd) {
            return Some(path_cmd);
        }

        // 2. Diretórios do usuário (~/.local/opt/kubo/*, ~/.local/bin, ~/.bin)
        let home_opt = std::env::var_os("HOME")
            .map(PathBuf::from)
            .or_else(dirs::home_dir);
        if let Some(ref home_dir) = home_opt
            && let Some(found) = Self::resolve_ipfs_binary_in_home(home_dir)
        {
            return Some(found);
        }

        // 3. Diretórios de sistema
        let system_dirs = [
            Path::new("/usr/local/bin"),
            Path::new("/usr/bin"),
            Path::new("/opt/kubo"),
            Path::new("/opt/kubo/bin"),
        ];
        for sys_dir in system_dirs {
            let candidate = sys_dir.join(&exe_name);
            if candidate.is_file() && probe_ipfs_binary(&candidate) {
                return Some(candidate);
            }
        }

        // 4. Caminhos padrão do Windows (%LOCALAPPDATA%\Programs\kubo, Program Files\kubo, %USERPROFILE%\.kubo)
        #[cfg(target_os = "windows")]
        {
            let mut win_candidates = Vec::<PathBuf>::new();
            if let Some(local_app) = std::env::var_os("LOCALAPPDATA") {
                win_candidates.push(
                    PathBuf::from(local_app)
                        .join("Programs")
                        .join("kubo")
                        .join(&exe_name),
                );
            }
            if let Some(prog_files) = std::env::var_os("ProgramFiles") {
                win_candidates.push(PathBuf::from(prog_files).join("kubo").join(&exe_name));
            }
            if let Some(user_profile) = std::env::var_os("USERPROFILE") {
                win_candidates.push(PathBuf::from(user_profile).join(".kubo").join(&exe_name));
            }
            for candidate in win_candidates {
                if candidate.is_file() && probe_ipfs_binary(&candidate) {
                    return Some(candidate);
                }
            }
        }

        None
    }

    pub(crate) fn resolve_ipfs_binary_in_home(home_path: &Path) -> Option<PathBuf> {
        let exe_name = ipfs_executable_name();
        let mut candidates = Vec::<PathBuf>::new();

        let kubo_opt_dir = home_path.join(".local").join("opt").join("kubo");
        if let Ok(entries) = std::fs::read_dir(&kubo_opt_dir) {
            let mut versioned_dirs: Vec<((u64, u64, u64, String), PathBuf)> = entries
                .flatten()
                .filter_map(|entry| {
                    let path = entry.path();
                    if path.is_dir() {
                        let name = entry.file_name().to_string_lossy().to_string();
                        Some((parse_kubo_version_key(&name), path))
                    } else {
                        None
                    }
                })
                .collect();

            // Ordenação decrescente: versão mais recente primeiro (ex.: v0.100.1 > v0.44.2 > v0.43.1 > v0.9.0)
            versioned_dirs.sort_by(|(key_a, _), (key_b, _)| key_b.cmp(key_a));

            for (_, ver_dir) in versioned_dirs {
                candidates.push(ver_dir.join(&exe_name));
                candidates.push(ver_dir.join("kubo").join(&exe_name));
            }
        }

        candidates.push(home_path.join(".local").join("bin").join(&exe_name));
        candidates.push(home_path.join(".bin").join(&exe_name));

        candidates
            .into_iter()
            .find(|candidate| candidate.is_file() && probe_ipfs_binary(candidate))
    }

    /// Verifica se o binário `ipfs` (Kubo) está instalado e acessível no sistema.
    pub fn is_binary_installed() -> bool {
        Self::resolve_ipfs_binary().is_some()
    }

    /// Identifica a origem do daemon: externo, gerido pelo DevOS ou inativo.
    pub async fn check_daemon_origin() -> DaemonOrigin {
        let Ok(client) = KuboClient::new() else {
            return DaemonOrigin::Offline;
        };
        Self::check_daemon_origin_with_client(&client).await
    }

    pub(crate) async fn check_daemon_origin_with_client(client: &KuboClient) -> DaemonOrigin {
        if client.is_alive().await {
            if Self::has_live_spawned_child() {
                DaemonOrigin::DevOsSpawned
            } else {
                DaemonOrigin::External
            }
        } else {
            DaemonOrigin::Offline
        }
    }

    /// Consulta o status completo do daemon local via cliente HTTP RPC, derivando `origin`
    /// diretamente do estado do processo filho sem disparar um segundo `POST /version`.
    pub async fn get_status() -> IpfsDaemonStatus {
        let Ok(client) = KuboClient::new() else {
            return IpfsDaemonStatus::default();
        };
        Self::get_status_with_client(&client).await
    }

    pub(crate) async fn get_status_with_client(client: &KuboClient) -> IpfsDaemonStatus {
        let mut status = client.query_daemon_status().await;
        if status.running {
            let origin_label = if Self::has_live_spawned_child() {
                "DevOsSpawned"
            } else {
                "External"
            };
            status.origin = Some(origin_label.to_string());
        }
        status
    }

    /// Garante que o repositório dedicado esteja inicializado e restrinja `Addresses.API`
    /// e `Addresses.Gateway` exclusivamente a loopback (sem abrir CORS).
    fn enforce_loopback_api_config(bin_path: &Path, repo_dir: &Path) -> Result<(), String> {
        let config_file = repo_dir.join("config");
        if !config_file.exists() {
            let output = Command::new(bin_path)
                .env("IPFS_PATH", repo_dir)
                .arg("init")
                .output()
                .map_err(|e| format!("Falha ao executar 'ipfs init': {e}"))?;
            if !output.status.success() {
                let stderr = String::from_utf8_lossy(&output.stderr);
                return Err(format!(
                    "Comando 'ipfs init' falhou com status {}: {}",
                    output.status,
                    stderr.trim()
                ));
            }
        }

        for (key, value) in [
            ("Addresses.API", LOOPBACK_API_MULTIADDR),
            ("Addresses.Gateway", LOOPBACK_GATEWAY_MULTIADDR),
        ] {
            let output = Command::new(bin_path)
                .env("IPFS_PATH", repo_dir)
                .args(["config", key, value])
                .output()
                .map_err(|e| format!("Falha ao executar 'ipfs config {key} {value}': {e}"))?;

            if !output.status.success() {
                let stderr = String::from_utf8_lossy(&output.stderr);
                return Err(format!(
                    "Comando 'ipfs config {key} {value}' falhou com status {}: {}",
                    output.status,
                    stderr.trim()
                ));
            }
        }
        Ok(())
    }

    /// Tenta iniciar o `ipfs daemon --init` de forma serializada e segura caso ele não esteja ativo.
    ///
    /// Fonte da flag `--init`: Kubo CLI Reference (`ipfs daemon --init` —
    /// `https://docs.ipfs.tech/reference/kubo/cli/#ipfs-daemon`:
    /// *"Initialize ipfs with default settings if not already initialized."*).
    pub async fn start_daemon_if_needed() -> Result<DaemonOrigin, String> {
        let start_lock = START_DAEMON_MUTEX.lock().await;
        Self::start_daemon_if_needed_locked(&start_lock).await
    }

    async fn start_daemon_if_needed_locked(
        _start_lock: &tokio::sync::MutexGuard<'_, ()>,
    ) -> Result<DaemonOrigin, String> {
        if APP_SHUTTING_DOWN.load(Ordering::SeqCst) {
            return Err(
                "Encerramento do aplicativo em andamento; inicialização do daemon cancelada."
                    .to_string(),
            );
        }

        let client = KuboClient::new()?;
        if client.is_alive().await {
            return if Self::has_live_spawned_child() {
                Ok(DaemonOrigin::DevOsSpawned)
            } else {
                Ok(DaemonOrigin::External)
            };
        }

        if Self::has_live_spawned_child() {
            for _ in 0..RPC_READY_WAIT_STEPS {
                tokio::time::sleep(Duration::from_millis(RPC_READY_WAIT_STEP_MS)).await;
                if APP_SHUTTING_DOWN.load(Ordering::SeqCst) {
                    return Err(
                        "Encerramento do aplicativo em andamento; inicialização do daemon cancelada."
                            .to_string(),
                    );
                }
                if !Self::has_live_spawned_child() {
                    break;
                }
                if client.is_alive().await {
                    return Ok(DaemonOrigin::DevOsSpawned);
                }
            }
            if Self::has_live_spawned_child() {
                return Err(
                    "Processo filho Kubo gerenciado pelo DevOS está vivo, mas a API RPC não respondeu dentro do tempo esperado."
                        .to_string(),
                );
            }
        }

        // Resolução do binário, criação do diretório dedicado e aplicação de config loopback
        // executam em spawn_blocking para jamais bloquear workers assíncronos do Tokio.
        let (bin_path, dedicated_dir) = tokio::task::spawn_blocking(|| -> Result<(PathBuf, PathBuf), String> {
            let bin = Self::resolve_ipfs_binary().ok_or_else(|| {
                "Binário 'ipfs' (Kubo) não encontrado no PATH do sistema nem nos caminhos canônicos (~/.local/opt/kubo, ~/.local/bin, /usr/local/bin).".to_string()
            })?;

            validate_kubo_binary_min_version(&bin)?;

            let dir = Self::get_dedicated_devos_repo_dir().ok_or_else(|| {
                "Não foi possível resolver o diretório de dados dedicado do DevOS para o repositório IPFS.".to_string()
            })?;

            std::fs::create_dir_all(&dir).map_err(|e| {
                format!(
                    "Falha ao criar diretório dedicado do repositório IPFS ('{}'): {e}",
                    dir.display()
                )
            })?;

            Self::enforce_loopback_api_config(&bin, &dir)?;
            Ok((bin, dir))
        })
        .await
        .map_err(|e| format!("Falha interna em tarefa de preparação do daemon IPFS: {e}"))??;

        let mut cmd = Command::new(&bin_path);
        cmd.args(["daemon", "--init"])
            .env("IPFS_PATH", &dedicated_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Falha ao iniciar processo 'ipfs daemon --init': {e}"))?;

        let stderr_buf = child.stderr.take().map(spawn_bounded_stderr_drain);
        let mut starting_guard = StartingChildGuard::new(child);

        // Janela curta pós-spawn para detectar morte prematura (ex.: conflito nas portas 5001/8080/4001 ou repo.lock)
        for _ in 0..STARTUP_WATCH_STEPS {
            tokio::time::sleep(Duration::from_millis(STARTUP_WATCH_STEP_MS)).await;
            let watch_res = {
                let mut g = STARTING_DAEMON_CHILD
                    .lock()
                    .unwrap_or_else(|p| p.into_inner());
                match g.as_mut() {
                    Some(c) => match c.try_wait() {
                        Ok(None) => Ok(None),
                        Ok(Some(s)) => {
                            *g = None;
                            starting_guard.disarm();
                            Ok(Some(format!("status {s}")))
                        }
                        Err(e) => Err(e),
                    },
                    None => {
                        starting_guard.disarm();
                        Ok(Some("processo encerrado externamente".to_string()))
                    }
                }
            };
            match watch_res {
                Ok(None) => {}
                Ok(Some(exit_context)) => {
                    tokio::time::sleep(Duration::from_millis(20)).await;
                    let stderr_text = stderr_buf
                        .as_ref()
                        .map(|b| {
                            let guard = b.lock().unwrap_or_else(|p| p.into_inner());
                            String::from_utf8_lossy(&guard).to_string()
                        })
                        .unwrap_or_default();
                    return Err(format_daemon_startup_error(&exit_context, &stderr_text));
                }
                Err(e) => {
                    return Err(format!(
                        "Falha ao monitorar processo recém-iniciado 'ipfs daemon --init': {e}"
                    ));
                }
            }
        }

        // Promoção atômica na ordem fixa SPAWNED_DAEMON_CHILD -> STARTING_DAEMON_CHILD
        // sem deixar o `Child` fora de ambos os mutexes globais.
        let aborted_child = {
            let mut child_guard = SPAWNED_DAEMON_CHILD
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            let promoted_child = starting_guard.take_for_promotion();
            match promoted_child {
                None => {
                    return Err(
                        "Processo 'ipfs daemon --init' foi interrompido durante a inicialização."
                            .to_string(),
                    );
                }
                Some(child) if APP_SHUTTING_DOWN.load(Ordering::SeqCst) => Some(child),
                Some(child) => {
                    let mut repo_guard =
                        SPAWNED_REPO_PATH.lock().unwrap_or_else(|p| p.into_inner());
                    let mut cache_guard = VERIFIED_REPO_CACHE
                        .lock()
                        .unwrap_or_else(|p| p.into_inner());
                    let mut peer_cache = VERIFIED_PEER_ID_CACHE
                        .lock()
                        .unwrap_or_else(|p| p.into_inner());
                    SPAWNED_SESSION_ID.fetch_add(1, Ordering::SeqCst);
                    SPAWNED_STARTED_AT_MS.store(now_epoch_ms(), Ordering::SeqCst);
                    *cache_guard = None;
                    *peer_cache = None;
                    *repo_guard = Some(dedicated_dir);
                    *child_guard = Some(child);
                    None
                }
            }
        };

        if let Some(mut child) = aborted_child {
            let _ = child.kill();
            let _ = child.wait();
            return Err(
                "Encerramento do aplicativo em andamento; inicialização do daemon cancelada."
                    .to_string(),
            );
        }

        Ok(DaemonOrigin::DevOsSpawned)
    }

    /// Verifica se o daemon atual opera comprovadamente sobre um repositório exclusivo do DevOS.
    ///
    /// Exige simultaneamente:
    /// (a) `Child` iniciado pelo DevOS comprovadamente vivo (`reap_dead_child_locked`);
    /// (b) `SPAWNED_REPO_PATH` canonicalizado contido dentro do diretório dedicado do DevOS;
    /// (c) `RepoPath` retornado por `/api/v0/repo/stat` (`size-only=false`) do daemon vivo
    ///     coincidindo (canonicalizado) com `SPAWNED_REPO_PATH`.
    ///
    /// Nota sobre `size-only`: conforme a documentação oficial do Kubo RPC
    /// (`https://docs.ipfs.tech/reference/kubo/rpc/#api-v0-repo-stat`), `size-only=true`
    /// documenta *"Only report RepoSize and StorageMax"*, podendo omitir `RepoPath`;
    /// por isso esta verificação utiliza `get_repo_stat()` completo e faz cache de `RepoPath`
    /// por sessão do `Child` (invalidado automaticamente quando o `Child` muda ou encerra).
    pub async fn is_exclusive_devos_repo() -> bool {
        let Ok(client) = KuboClient::new() else {
            return false;
        };
        Self::is_exclusive_devos_repo_with_client(&client, Self::get_dedicated_devos_repo_dir())
            .await
    }

    pub(crate) async fn is_exclusive_devos_repo_with_client(
        client: &KuboClient,
        dedicated_dir: Option<PathBuf>,
    ) -> bool {
        #[cfg(test)]
        {
            if let Some(val) = *EXCLUSIVE_REPO_OVERRIDE
                .lock()
                .unwrap_or_else(|p| p.into_inner())
            {
                return val;
            }
        }

        // (a) Exigir Child vivo e extrair session_id + SPAWNED_REPO_PATH atomicamente
        let (session_id, spawned_repo) = {
            let mut child_guard = SPAWNED_DAEMON_CHILD
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            if !reap_dead_child_locked(&mut child_guard) {
                return false;
            }
            let sid = SPAWNED_SESSION_ID.load(Ordering::SeqCst);
            let repo_opt = SPAWNED_REPO_PATH
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .clone();
            match repo_opt {
                Some(p) => (sid, p),
                None => return false,
            }
        };

        // (b) Exigir que SPAWNED_REPO_PATH canonicalizado esteja dentro do diretório dedicado do DevOS
        let Some(devos_dedicated_dir) = dedicated_dir else {
            return false;
        };
        let Ok(Ok((canon_spawned, canon_dedicated))) = tokio::task::spawn_blocking(move || {
            spawned_repo
                .canonicalize()
                .and_then(|cs| devos_dedicated_dir.canonicalize().map(|cd| (cs, cd)))
        })
        .await
        else {
            return false;
        };
        if !canon_spawned.starts_with(&canon_dedicated) {
            return false;
        }

        // (c) Consultar cache de sessão ou validar via /api/v0/repo/stat (size-only=false)
        let cached_daemon_repo = {
            let cache_guard = VERIFIED_REPO_CACHE
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            cache_guard
                .as_ref()
                .filter(|(cached_sid, _)| *cached_sid == session_id)
                .map(|(_, path)| path.clone())
        };

        let canon_daemon_repo = if let Some(cached) = cached_daemon_repo {
            cached
        } else {
            let Ok(stat) = client.get_repo_stat().await else {
                return false;
            };
            let Some(raw_repo_path) = stat.repo_path.filter(|s| !s.trim().is_empty()) else {
                return false;
            };
            let Ok(Ok(canon_live)) =
                tokio::task::spawn_blocking(move || PathBuf::from(raw_repo_path).canonicalize())
                    .await
            else {
                return false;
            };

            // Revalida que o mesmo Child continua vivo antes de gravar o cache da sessão
            let mut child_guard = SPAWNED_DAEMON_CHILD
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            if !reap_dead_child_locked(&mut child_guard)
                || SPAWNED_SESSION_ID.load(Ordering::SeqCst) != session_id
            {
                return false;
            }
            *VERIFIED_REPO_CACHE
                .lock()
                .unwrap_or_else(|p| p.into_inner()) = Some((session_id, canon_live.clone()));
            canon_live
        };

        canon_daemon_repo == canon_spawned
    }

    /// Obtém o identificador estável de contexto do repositório ativo.
    /// Combina o identificador canônico dedicado da instalação e o PeerID do nó.
    /// Em nós externos ou repositórios compartilhados, retorna `'shared_or_external'`.
    pub async fn get_repo_context() -> String {
        let Ok(client) = KuboClient::new() else {
            return "shared_or_external".to_string();
        };
        Self::get_repo_context_with_client(&client).await
    }

    pub(crate) async fn get_repo_context_with_client(client: &KuboClient) -> String {
        let is_exclusive =
            Self::is_exclusive_devos_repo_with_client(client, Self::get_dedicated_devos_repo_dir())
                .await;
        if is_exclusive {
            let session_id = SPAWNED_SESSION_ID.load(Ordering::SeqCst);
            let effective_opt = Self::get_effective_repo_path();
            let path_fingerprint = if let Some(p) = effective_opt {
                tokio::task::spawn_blocking(move || {
                    use sha2::{Digest, Sha256};
                    let canon = p.canonicalize().unwrap_or(p);
                    let hash = Sha256::digest(canon.to_string_lossy().as_bytes());
                    hex::encode(&hash[0..6])
                })
                .await
                .unwrap_or_else(|_| "devos_dedicated".to_string())
            } else {
                "devos_dedicated".to_string()
            };

            if let Ok(node_id) = client.get_node_id().await
                && let Some(id) = node_id.id.filter(|s| !s.trim().is_empty())
            {
                let can_cache_peer = {
                    #[cfg(test)]
                    let override_active = matches!(
                        *EXCLUSIVE_REPO_OVERRIDE
                            .lock()
                            .unwrap_or_else(|p| p.into_inner()),
                        Some(true)
                    );
                    #[cfg(not(test))]
                    let override_active = false;
                    (Self::has_live_spawned_child() || override_active)
                        && SPAWNED_SESSION_ID.load(Ordering::SeqCst) == session_id
                };
                if can_cache_peer {
                    *VERIFIED_PEER_ID_CACHE
                        .lock()
                        .unwrap_or_else(|p| p.into_inner()) =
                        Some((session_id, path_fingerprint.clone(), id.clone()));
                }
                return format!("devos_repo_{path_fingerprint}_peer_{id}");
            }

            if let Some((_, _, cached_id)) = VERIFIED_PEER_ID_CACHE
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .as_ref()
                .filter(|(sid, fp, _)| *sid == session_id && *fp == path_fingerprint)
            {
                return format!("devos_repo_{path_fingerprint}_peer_{cached_id}");
            }

            format!("devos_repo_{path_fingerprint}")
        } else {
            "shared_or_external".to_string()
        }
    }

    /// Reinicia o daemon gerenciado de forma atômica sob uma única aquisição de `START_DAEMON_MUTEX`,
    /// eliminando janelas concorrentes entre shutdown e startup.
    pub async fn restart_daemon() -> Result<DaemonOrigin, String> {
        let start_lock = START_DAEMON_MUTEX.lock().await;
        let client = KuboClient::new()?;
        let _ = Self::shutdown_spawned_child_locked(&client, &start_lock).await;
        if APP_SHUTTING_DOWN.load(Ordering::SeqCst) {
            return Err(
                "Encerramento do aplicativo em andamento; reinicialização do daemon cancelada."
                    .to_string(),
            );
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
        Self::start_daemon_if_needed_locked(&start_lock).await
    }

    /// Encerramento seguro do daemon ao fechar o aplicativo com limite de tempo e fallback síncrono
    /// (drena `SPAWNED_DAEMON_CHILD` e `STARTING_DAEMON_CHILD` sem deadlock caso `START_DAEMON_MUTEX` esteja ocupado).
    pub async fn shutdown_for_app_exit(timeout: Duration) {
        APP_SHUTTING_DOWN.store(true, Ordering::SeqCst);
        let attempt = tokio::time::timeout(timeout, async {
            let start_lock = START_DAEMON_MUTEX.lock().await;
            match KuboClient::new() {
                Ok(client) => {
                    let _ = Self::shutdown_spawned_child_locked(&client, &start_lock).await;
                }
                Err(_) => {
                    Self::force_kill_all_children_sync();
                }
            }
        })
        .await;

        if attempt.is_err() {
            log::warn!(
                "[IPFS Daemon] Timeout ({timeout:?}) no shutdown de encerramento do app; executando fallback síncrono imediato."
            );
            Self::force_kill_all_children_sync();
        }
    }

    fn force_kill_all_children_sync() {
        let spawned = {
            let mut g = SPAWNED_DAEMON_CHILD
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            let taken = g.take();
            clear_session_metadata_locked();
            taken
        };
        let starting = STARTING_DAEMON_CHILD
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .take();

        for mut child in [spawned, starting].into_iter().flatten() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    /// Encerra controladamente o daemon SOMENTE se ele tiver sido iniciado pelo DevOS e ainda estiver vivo.
    ///
    /// Tenta encerramento gracioso via `/api/v0/shutdown` (somente se o endpoint pertencer comprovadamente
    /// ao repositório exclusivo do DevOS) e `SIGTERM` (Unix), aguardando até ~3 s com `try_wait()`
    /// antes de recorrer a `kill()` forçado.
    pub async fn shutdown_if_spawned_by_devos() -> Result<bool, String> {
        let client = KuboClient::new()?;
        Self::shutdown_if_spawned_by_devos_with_client(&client).await
    }

    pub(crate) async fn shutdown_if_spawned_by_devos_with_client(
        client: &KuboClient,
    ) -> Result<bool, String> {
        let start_lock = START_DAEMON_MUTEX.lock().await;
        Self::shutdown_spawned_child_locked(client, &start_lock).await
    }

    async fn shutdown_spawned_child_locked(
        client: &KuboClient,
        _start_lock: &tokio::sync::MutexGuard<'_, ()>,
    ) -> Result<bool, String> {
        let pid = {
            let mut child_guard = SPAWNED_DAEMON_CHILD
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            if !reap_dead_child_locked(&mut child_guard) {
                return Ok(false);
            }
            let Some(child) = child_guard.as_ref() else {
                return Ok(false);
            };
            child.id()
        };

        log::info!(
            "[IPFS Daemon] Encerrando graciosamente daemon iniciado pelo DevOS (PID: {pid})"
        );

        // DMN-05a: nunca enviar /api/v0/shutdown a um nó externo que assumiu a porta RPC
        if Self::is_exclusive_devos_repo_with_client(client, Self::get_dedicated_devos_repo_dir())
            .await
        {
            let _ = client.shutdown().await;
        }

        #[cfg(unix)]
        {
            let still_running = {
                let mut child_guard = SPAWNED_DAEMON_CHILD
                    .lock()
                    .unwrap_or_else(|p| p.into_inner());
                reap_dead_child_locked(&mut child_guard)
            };
            if still_running {
                send_sigterm_unix(pid);
            }
        }

        // Aguardar até ~3 s com try_wait() preservando a posse em SPAWNED_DAEMON_CHILD
        for _ in 0..GRACEFUL_SHUTDOWN_STEPS {
            let state = {
                let mut child_guard = SPAWNED_DAEMON_CHILD
                    .lock()
                    .unwrap_or_else(|p| p.into_inner());
                match child_guard.as_mut() {
                    None => Some(Ok(true)),
                    Some(child) => match child.try_wait() {
                        Ok(Some(_)) => {
                            *child_guard = None;
                            clear_session_metadata_locked();
                            Some(Ok(true))
                        }
                        Ok(None) => None,
                        Err(e) => Some(Err(e)),
                    },
                }
            };

            match state {
                Some(Ok(done)) => return Ok(done),
                Some(Err(e)) => {
                    log::warn!("[IPFS Daemon] Erro em try_wait durante shutdown (PID {pid}): {e}");
                    break;
                }
                None => {
                    tokio::time::sleep(Duration::from_millis(GRACEFUL_SHUTDOWN_STEP_MS)).await;
                }
            }
        }

        // Fallback para kill() forçado caso o processo não tenha encerrado após ~3 s
        let child_to_kill = {
            let mut child_guard = SPAWNED_DAEMON_CHILD
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            let taken = match child_guard.as_mut() {
                Some(child) => {
                    if matches!(child.try_wait(), Ok(Some(_))) {
                        *child_guard = None;
                        None
                    } else {
                        child_guard.take()
                    }
                }
                None => None,
            };
            clear_session_metadata_locked();
            taken
        };

        if let Some(mut child) = child_to_kill {
            log::warn!(
                "[IPFS Daemon] Daemon (PID: {pid}) não encerrou em 3 s; enviando kill() forçado."
            );
            let _ = child.kill();
            let _ = tokio::task::spawn_blocking(move || child.wait()).await;
        }

        Ok(true)
    }
}
