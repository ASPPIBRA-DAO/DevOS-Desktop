/**
 * Contratos IPC do Domínio de Sistema e Dispositivo Host
 * Sincronizados com `src-tauri/src/commands/system_commands.rs`.
 */

export interface DeviceStatusResponse {
  enrolled: boolean;
  status: string;
}

export interface HostTelemetrySnapshot {
  cpu_usage_percent: number;
  cpu_cores: number;
  memory_used_bytes: number;
  memory_total_bytes: number;
  memory_usage_percent: number;
  disk_available_bytes: number;
  disk_total_bytes: number;
  disk_usage_percent: number;
  disk_mount_point: string;
  disk_kind?: 'SSD' | 'HD' | 'Disco' | string;
  node_pid?: number | null;
  node_cpu_percent: number;
  node_memory_bytes: number;
  node_uptime_secs?: number | null;
  net_rx_bytes_per_sec?: number;
  net_tx_bytes_per_sec?: number;
  net_total_rx_bytes?: number;
  net_total_tx_bytes?: number;
  net_interface_name?: string | null;
  net_connected?: boolean;
  os_name: string;
  sampled_at_utc: string;
}
