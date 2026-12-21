import type {
  DeviceStatusResponse,
  HostTelemetrySnapshot,
} from '../contracts/system-contracts';

import { invokeNative } from '../core/invoke';

export type { DeviceStatusResponse, HostTelemetrySnapshot };

export const SystemBridge = {
  /**
   * Consulta o status de registro e integridade do dispositivo host no Rust Core
   */
  async getDeviceStatus(): Promise<DeviceStatusResponse> {
    return invokeNative<DeviceStatusResponse>('get_device_status');
  },

  /**
   * Coleta telemetria nativa do host (CPU, RAM, Disco, Processo Kubo e Rede básica do SO)
   */
  async getHostTelemetry(): Promise<HostTelemetrySnapshot> {
    return invokeNative<HostTelemetrySnapshot>('get_host_telemetry');
  },
};
