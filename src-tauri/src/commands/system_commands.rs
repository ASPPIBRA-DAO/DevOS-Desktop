use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Instant;

use serde::{Deserialize, Serialize};
use sysinfo::{
    CpuRefreshKind, DiskKind, Disks, IpNetwork, MemoryRefreshKind, Networks, Pid,
    ProcessRefreshKind, ProcessesToUpdate, RefreshKind, System, UpdateKind,
};

use crate::modules::ipfs::DaemonManager;

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct DeviceStatusResponse {
    pub enrolled: bool,
    pub status: String,
}

/// Snapshot nativo de telemetria de hardware, processo IPFS local e rede básica do SO.
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct HostTelemetrySnapshot {
    pub cpu_usage_percent: f32,
    pub cpu_cores: usize,
    pub memory_used_bytes: u64,
    pub memory_total_bytes: u64,
    pub memory_usage_percent: f32,
    pub disk_available_bytes: u64,
    pub disk_total_bytes: u64,
    pub disk_usage_percent: f32,
    pub disk_mount_point: String,
    pub disk_kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub node_pid: Option<u32>,
    pub node_cpu_percent: f32,
    pub node_memory_bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub node_uptime_secs: Option<u64>,
    pub net_rx_bytes_per_sec: f64,
    pub net_tx_bytes_per_sec: f64,
    pub net_total_rx_bytes: u64,
    pub net_total_tx_bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub net_interface_name: Option<String>,
    pub net_connected: bool,
    pub os_name: String,
    pub sampled_at_utc: String,
}

struct NetworkTracker {
    networks: Networks,
    last_sampled_at: Instant,
    initialized: bool,
}

fn telemetry_system() -> &'static Mutex<System> {
    static SYSTEM_INSTANCE: OnceLock<Mutex<System>> = OnceLock::new();
    SYSTEM_INSTANCE.get_or_init(|| {
        let mut sys = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
        );
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        Mutex::new(sys)
    })
}

fn telemetry_networks() -> &'static Mutex<NetworkTracker> {
    static NETWORKS_INSTANCE: OnceLock<Mutex<NetworkTracker>> = OnceLock::new();
    NETWORKS_INSTANCE.get_or_init(|| {
        Mutex::new(NetworkTracker {
            networks: Networks::new_with_refreshed_list(),
            last_sampled_at: Instant::now(),
            initialized: false,
        })
    })
}

fn format_disk_kind(kind: DiskKind) -> String {
    match kind {
        DiskKind::SSD => "SSD".to_string(),
        DiskKind::HDD => "HD".to_string(),
        _ => "Disco".to_string(),
    }
}

fn resolve_target_repo_path() -> PathBuf {
    DaemonManager::get_effective_repo_path()
        .or_else(DaemonManager::get_dedicated_devos_repo_dir)
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("/"))
}

fn resolve_existing_ancestor(target_path: &Path) -> PathBuf {
    for ancestor in target_path.ancestors() {
        if ancestor.exists() {
            return ancestor
                .canonicalize()
                .unwrap_or_else(|_| ancestor.to_path_buf());
        }
    }
    target_path.to_path_buf()
}

fn find_matching_disk(disks: &Disks, target_path: &Path) -> (u64, u64, String, String) {
    let resolved = resolve_existing_ancestor(target_path);

    let best = disks
        .list()
        .iter()
        .filter(|d| d.total_space() > 0 && resolved.starts_with(d.mount_point()))
        .max_by_key(|d| d.mount_point().as_os_str().len())
        .or_else(|| disks.list().iter().find(|d| d.total_space() > 0));

    match best {
        Some(disk) => (
            disk.available_space(),
            disk.total_space(),
            disk.mount_point().to_string_lossy().into_owned(),
            format_disk_kind(disk.kind()),
        ),
        None => (0, 0, "/".to_string(), "Disco".to_string()),
    }
}

fn is_ignored_local_interface(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    lower.is_empty()
        || lower == "lo"
        || lower == "lo0"
        || lower.starts_with("loopback")
        || lower.starts_with("docker")
        || lower.starts_with("veth")
        || lower.starts_with("br-")
        || lower.starts_with("virbr")
}

fn has_routable_ip(ip_networks: &[IpNetwork]) -> bool {
    ip_networks.iter().any(|net| match net.addr {
        IpAddr::V4(v4) => !v4.is_loopback() && !v4.is_link_local() && !v4.is_unspecified(),
        IpAddr::V6(v6) => {
            !v6.is_loopback() && !v6.is_unspecified() && (v6.segments()[0] & 0xffc0) != 0xfe80
        }
    })
}

fn sample_host_network() -> (f64, f64, u64, u64, Option<String>, bool) {
    let mut tracker = telemetry_networks()
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let now = Instant::now();
    let elapsed_secs = now.duration_since(tracker.last_sampled_at).as_secs_f64();
    let was_initialized = tracker.initialized;

    tracker.networks.refresh(true);
    tracker.last_sampled_at = now;
    tracker.initialized = true;

    let mut delta_rx: u64 = 0;
    let mut delta_tx: u64 = 0;
    let mut total_rx: u64 = 0;
    let mut total_tx: u64 = 0;
    let mut any_routable_ip = false;
    let mut best_iface: Option<(String, bool, u64, u64)> = None;

    for (iface_name, data) in &tracker.networks {
        if is_ignored_local_interface(iface_name) {
            continue;
        }

        let rx = data.received();
        let tx = data.transmitted();
        let tot_rx = data.total_received();
        let tot_tx = data.total_transmitted();
        let routable = has_routable_ip(data.ip_networks());

        delta_rx = delta_rx.saturating_add(rx);
        delta_tx = delta_tx.saturating_add(tx);
        total_rx = total_rx.saturating_add(tot_rx);
        total_tx = total_tx.saturating_add(tot_tx);
        if routable {
            any_routable_ip = true;
        }

        let iface_delta = rx.saturating_add(tx);
        let iface_total = tot_rx.saturating_add(tot_tx);
        let should_replace = match &best_iface {
            None => routable || iface_delta > 0 || iface_total > 0,
            Some((_, prev_routable, prev_delta, prev_total)) => {
                (routable, iface_delta, iface_total) > (*prev_routable, *prev_delta, *prev_total)
            }
        };
        if should_replace {
            best_iface = Some((iface_name.clone(), routable, iface_delta, iface_total));
        }
    }

    let (rx_rate, tx_rate) = if !was_initialized || elapsed_secs < 0.05 {
        (0.0, 0.0)
    } else {
        let denom = elapsed_secs.max(0.25);
        let raw_rx = delta_rx as f64 / denom;
        let raw_tx = delta_tx as f64 / denom;
        (
            if raw_rx.is_finite() && raw_rx >= 0.0 {
                raw_rx
            } else {
                0.0
            },
            if raw_tx.is_finite() && raw_tx >= 0.0 {
                raw_tx
            } else {
                0.0
            },
        )
    };

    let net_connected = any_routable_ip || delta_rx > 0 || delta_tx > 0;
    let selected_iface = best_iface.map(|(name, _, _, _)| name);

    (
        rx_rate,
        tx_rate,
        total_rx,
        total_tx,
        selected_iface,
        net_connected,
    )
}

fn is_kubo_daemon_process(proc_entry: &sysinfo::Process) -> bool {
    let name = proc_entry.name().to_string_lossy().to_ascii_lowercase();
    let matches_bin = name == "ipfs" || name == "ipfs.exe" || name == "kubo" || name == "kubo.exe";
    if !matches_bin {
        return false;
    }
    proc_entry
        .cmd()
        .iter()
        .any(|arg| arg.to_string_lossy().eq_ignore_ascii_case("daemon"))
}

fn collect_host_telemetry_blocking() -> HostTelemetrySnapshot {
    let spawned_pid = DaemonManager::get_live_spawned_pid();
    let spawned_uptime = DaemonManager::get_live_spawned_uptime_secs();

    let (
        cpu_usage_percent,
        cpu_cores,
        memory_used_bytes,
        memory_total_bytes,
        node_pid,
        node_cpu_percent,
        node_memory_bytes,
        node_uptime_secs,
    ) = {
        let mut sys = telemetry_system().lock().unwrap_or_else(|p| p.into_inner());
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        sys.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing()
                .with_cpu()
                .with_memory()
                .with_cmd(UpdateKind::OnlyIfNotSet),
        );

        let cores = sys.cpus().len().max(
            std::thread::available_parallelism()
                .map(|n| n.get())
                .unwrap_or(1),
        );
        let global_cpu = sys.global_cpu_usage();
        let cpu_pct = if global_cpu.is_finite() {
            global_cpu.clamp(0.0, 100.0)
        } else {
            0.0
        };

        let mem_used = sys.used_memory();
        let mem_total = sys.total_memory();

        let matched_proc = spawned_pid
            .and_then(|pid| sys.process(Pid::from_u32(pid)))
            .or_else(|| sys.processes().values().find(|p| is_kubo_daemon_process(p)));

        let (found_pid, found_cpu, found_mem, found_uptime) = match matched_proc {
            Some(proc_info) => {
                let raw_proc_cpu = proc_info.cpu_usage() / (cores.max(1) as f32);
                let norm_cpu = if raw_proc_cpu.is_finite() {
                    raw_proc_cpu.clamp(0.0, 100.0)
                } else {
                    0.0
                };
                let uptime = spawned_uptime.or_else(|| Some(proc_info.run_time()));
                (
                    Some(proc_info.pid().as_u32()),
                    norm_cpu,
                    proc_info.memory(),
                    uptime,
                )
            }
            None => (spawned_pid, 0.0, 0, spawned_uptime),
        };

        (
            cpu_pct,
            cores,
            mem_used,
            mem_total,
            found_pid,
            found_cpu,
            found_mem,
            found_uptime,
        )
    };

    let memory_usage_percent = if memory_total_bytes > 0 {
        ((memory_used_bytes as f64 / memory_total_bytes as f64) * 100.0).clamp(0.0, 100.0) as f32
    } else {
        0.0
    };

    let disks = Disks::new_with_refreshed_list();
    let target_repo = resolve_target_repo_path();
    let (disk_available_bytes, disk_total_bytes, disk_mount_point, disk_kind) =
        find_matching_disk(&disks, &target_repo);

    let disk_usage_percent = if disk_total_bytes > 0 {
        let used = disk_total_bytes.saturating_sub(disk_available_bytes);
        ((used as f64 / disk_total_bytes as f64) * 100.0).clamp(0.0, 100.0) as f32
    } else {
        0.0
    };

    let (
        net_rx_bytes_per_sec,
        net_tx_bytes_per_sec,
        net_total_rx_bytes,
        net_total_tx_bytes,
        net_interface_name,
        net_connected,
    ) = sample_host_network();

    let os_base = System::name().unwrap_or_else(|| std::env::consts::OS.to_string());
    let os_name = format!("{os_base} {}", std::env::consts::ARCH);

    HostTelemetrySnapshot {
        cpu_usage_percent,
        cpu_cores,
        memory_used_bytes,
        memory_total_bytes,
        memory_usage_percent,
        disk_available_bytes,
        disk_total_bytes,
        disk_usage_percent,
        disk_mount_point,
        disk_kind,
        node_pid,
        node_cpu_percent,
        node_memory_bytes,
        node_uptime_secs,
        net_rx_bytes_per_sec,
        net_tx_bytes_per_sec,
        net_total_rx_bytes,
        net_total_tx_bytes,
        net_interface_name,
        net_connected,
        os_name,
        sampled_at_utc: chrono::Utc::now().to_rfc3339(),
    }
}

/// Comando mínimo e não-privilegiado para consulta de status do dispositivo.
/// Restrito pelo manifesto de comandos do aplicativo (AppManifest) e governado pela ACL do Tauri v2.
#[tauri::command]
pub fn get_device_status() -> DeviceStatusResponse {
    DeviceStatusResponse {
        enrolled: false,
        status: "UNINITIALIZED".to_string(),
    }
}

/// Coleta telemetria nativa do host (CPU, RAM, Disco, Processo Kubo e Rede básica do SO).
#[tauri::command]
pub async fn get_host_telemetry() -> Result<HostTelemetrySnapshot, String> {
    tokio::task::spawn_blocking(collect_host_telemetry_blocking)
        .await
        .map_err(|err| format!("Falha ao coletar telemetria do host: {err}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::{Ipv4Addr, Ipv6Addr};

    #[test]
    fn test_format_disk_kind_maps_variants() {
        assert_eq!(format_disk_kind(DiskKind::SSD), "SSD");
        assert_eq!(format_disk_kind(DiskKind::HDD), "HD");
        assert_eq!(format_disk_kind(DiskKind::Unknown(-1)), "Disco");
    }

    #[test]
    fn test_is_ignored_local_interface_filters_virtual_and_loopback() {
        assert!(is_ignored_local_interface("lo"));
        assert!(is_ignored_local_interface("lo0"));
        assert!(is_ignored_local_interface("docker0"));
        assert!(is_ignored_local_interface("veth9a12bc"));
        assert!(is_ignored_local_interface("br-1234"));
        assert!(is_ignored_local_interface("virbr0"));
        assert!(!is_ignored_local_interface("eth0"));
        assert!(!is_ignored_local_interface("enp3s0"));
        assert!(!is_ignored_local_interface("wlan0"));
    }

    #[test]
    fn test_has_routable_ip_distinguishes_loopback_link_local_and_routable() {
        let lo_v4 = IpNetwork {
            addr: IpAddr::V4(Ipv4Addr::LOCALHOST),
            prefix: 8,
        };
        let ll_v4 = IpNetwork {
            addr: IpAddr::V4(Ipv4Addr::new(169, 254, 1, 10)),
            prefix: 16,
        };
        let ll_v6 = IpNetwork {
            addr: IpAddr::V6(Ipv6Addr::new(0xfe80, 0, 0, 0, 1, 2, 3, 4)),
            prefix: 64,
        };
        assert!(!has_routable_ip(&[lo_v4, ll_v4, ll_v6]));

        let lan_v4 = IpNetwork {
            addr: IpAddr::V4(Ipv4Addr::new(192, 168, 1, 50)),
            prefix: 24,
        };
        assert!(has_routable_ip(&[lo_v4, lan_v4]));
    }

    #[test]
    fn test_collect_host_telemetry_blocking_returns_valid_ranges() {
        let snap = collect_host_telemetry_blocking();
        assert!(snap.cpu_cores >= 1);
        assert!((0.0..=100.0).contains(&snap.cpu_usage_percent));
        assert!((0.0..=100.0).contains(&snap.memory_usage_percent));
        assert!((0.0..=100.0).contains(&snap.disk_usage_percent));
        assert!(matches!(snap.disk_kind.as_str(), "SSD" | "HD" | "Disco"));
        assert!(snap.net_rx_bytes_per_sec >= 0.0);
        assert!(snap.net_tx_bytes_per_sec >= 0.0);
        assert!(!snap.os_name.is_empty());
        assert!(!snap.sampled_at_utc.is_empty());
    }
}
