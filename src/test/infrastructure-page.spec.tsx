import type { HostTelemetrySnapshot } from '../platform/tauri';

import React from 'react';
import { renderToString } from 'react-dom/server';
import { it, vi, expect, describe, afterEach } from 'vitest';

import { SystemBridge } from '../platform/tauri';
import { IPFSBandwidthChart } from '../modules/ipfs';
import { clearIpcMock, mockIpcResponse } from './test-utils';
import { InfrastructurePage } from '../pages/devos/infrastructure-page';

describe('DevOS Control Plane — InfrastructurePage & Padrão Infra (Hardware · Uplink · Swarm P2P)', () => {
  afterEach(() => {
    vi.clearAllMocks();
    clearIpcMock('get_host_telemetry');
  });

  it('deve renderizar as 3 seções na ordem canônica: Telemetria (1ª) -> Nó Local & Pinning (2ª) -> Enxame libp2p (3ª)', () => {
    const html = renderToString(<InfrastructurePage />);

    const idxTelemetry = html.indexOf('TELEMETRIA DO SISTEMA &amp; REDE');
    const idxPinning = html.indexOf('NÓ LOCAL &amp; REDE DE PINNING');
    const idxSwarm = html.indexOf('ENXAME LIBP2P &amp; CONEXÕES');

    expect(idxTelemetry).toBeGreaterThan(-1);
    expect(idxPinning).toBeGreaterThan(idxTelemetry);
    expect(idxSwarm).toBeGreaterThan(idxPinning);

    expect(html).toContain('Hardware');
    expect(html).toContain('Operacional');
    expect(html).toContain('>SSD<');
    expect(html).toContain('Tempo Ativo');
    expect(html).toContain('Seu Nó Local');
    expect(html).toContain('Rede de Pinning Dedicada');
    expect(html).toContain('Peers Conectados no Enxame');

    expect(html).not.toContain('Prévia Interativa');
    expect(html).not.toContain('Máquina Saudável');
    expect(html).not.toContain('node-gru-01');
    expect(html).not.toContain('+8.5% APY');
    expect(html).not.toContain('R$ 1.450,00');
  });

  it('deve validar Padrão Infra nas 3 abas (Hardware, Uplink com escala Y redonda 64/128/192/256 KB/s, Sem Link e Swarm P2P Offline)', () => {
    const hostSnapshot: HostTelemetrySnapshot = {
      cpu_usage_percent: 20.0,
      cpu_cores: 8,
      memory_used_bytes: 7.34 * 1024 * 1024 * 1024,
      memory_total_bytes: 16 * 1024 * 1024 * 1024,
      memory_usage_percent: 45.9,
      disk_available_bytes: 218 * 1024 * 1024 * 1024,
      disk_total_bytes: 512 * 1024 * 1024 * 1024,
      disk_usage_percent: 57.4,
      disk_mount_point: '/',
      disk_kind: 'SSD',
      node_pid: 4821,
      node_cpu_percent: 4.9,
      node_memory_bytes: 151.4 * 1024 * 1024,
      node_uptime_secs: 3720,
      net_rx_bytes_per_sec: 180 * 1024,
      net_tx_bytes_per_sec: 64 * 1024,
      net_total_rx_bytes: 256 * 1024 * 1024,
      net_total_tx_bytes: 96 * 1024 * 1024,
      net_interface_name: 'eth0',
      net_connected: true,
      os_name: 'Linux x86_64',
      sampled_at_utc: '2026-12-21T04:00:00Z',
    };

    const hostSamples = [
      {
        id: 'h-1',
        timestampMs: 1_700_000_000_000,
        timestamp: '10:00:00',
        cpuUsagePercent: 18.4,
        memoryUsagePercent: 45.5,
        memoryUsedBytes: hostSnapshot.memory_used_bytes,
        memoryTotalBytes: hostSnapshot.memory_total_bytes,
        diskUsagePercent: 57.4,
        diskAvailableBytes: hostSnapshot.disk_available_bytes,
        diskTotalBytes: hostSnapshot.disk_total_bytes,
        nodeCpuPercent: 4.6,
        nodeMemoryBytes: hostSnapshot.node_memory_bytes,
        netRxBytesPerSec: 150 * 1024,
        netTxBytesPerSec: 48 * 1024,
        netTotalRxBytes: 255 * 1024 * 1024,
        netTotalTxBytes: 95 * 1024 * 1024,
        netConnected: true,
      },
      {
        id: 'h-2',
        timestampMs: 1_700_000_003_000,
        timestamp: '10:00:03',
        cpuUsagePercent: 20.0,
        memoryUsagePercent: 45.9,
        memoryUsedBytes: hostSnapshot.memory_used_bytes,
        memoryTotalBytes: hostSnapshot.memory_total_bytes,
        diskUsagePercent: 57.4,
        diskAvailableBytes: hostSnapshot.disk_available_bytes,
        diskTotalBytes: hostSnapshot.disk_total_bytes,
        nodeCpuPercent: 4.9,
        nodeMemoryBytes: hostSnapshot.node_memory_bytes,
        netRxBytesPerSec: 180 * 1024,
        netTxBytesPerSec: 64 * 1024,
        netTotalRxBytes: 256 * 1024 * 1024,
        netTotalTxBytes: 96 * 1024 * 1024,
        netConnected: true,
      },
    ];

    const machineHtml = renderToString(
      <IPFSBandwidthChart
        isNodeOnline
        hostSamples={hostSamples}
        latestHost={hostSnapshot}
        initialMode="machine"
      />
    );
    expect(machineHtml).toContain('Hardware');
    expect(machineHtml).toContain('Operacional');
    expect(machineHtml).toContain('8 núcleos · Linux x86_64');
    expect(machineHtml).toContain('20,0% (Nó 4,9%)');
    expect(machineHtml).toContain('7,34 / 16 GB (Nó 151,4 MB)');
    expect(machineHtml).toContain('>SSD<');
    expect(machineHtml).toContain('218 / 512 GB · 43% livre');
    expect(machineHtml).toContain('Tempo Ativo');

    const uplinkHtml = renderToString(
      <IPFSBandwidthChart
        isNodeOnline={false}
        hostSamples={hostSamples}
        latestHost={hostSnapshot}
        initialMode="technical"
      />
    );
    expect(uplinkHtml).toContain('Uplink');
    expect(uplinkHtml).toContain('Operacional');
    expect(uplinkHtml).toContain('Download');
    expect(uplinkHtml).toContain('Upload');
    expect(uplinkHtml).toContain('eth0');
    expect(uplinkHtml).toContain('Sessão:');
    expect(uplinkHtml).toContain('64 KB/s');
    expect(uplinkHtml).toContain('128 KB/s');
    expect(uplinkHtml).toContain('192 KB/s');
    expect(uplinkHtml).toContain('256 KB/s');

    const noLinkHtml = renderToString(
      <IPFSBandwidthChart
        isNodeOnline={false}
        hostSamples={hostSamples.map((pt) => ({ ...pt, netConnected: false }))}
        latestHost={{ ...hostSnapshot, net_connected: false }}
        initialMode="technical"
      />
    );
    expect(noLinkHtml).toContain('Uplink');
    expect(noLinkHtml).toContain('Sem Link');

    const swarmOfflineHtml = renderToString(
      <IPFSBandwidthChart isNodeOnline={false} samples={[]} initialMode="simple" />
    );
    expect(swarmOfflineHtml).toContain('Swarm P2P');
    expect(swarmOfflineHtml).toContain('Offline');
    expect(swarmOfflineHtml).toContain('Rotas');
    expect(swarmOfflineHtml).toContain('Blocos');
  });

  it('deve consultar SystemBridge.getHostTelemetry() retornando disk_kind e métricas nativas de rede', async () => {
    const mockTelemetry: HostTelemetrySnapshot = {
      cpu_usage_percent: 16.5,
      cpu_cores: 8,
      memory_used_bytes: 8 * 1024 * 1024 * 1024,
      memory_total_bytes: 16 * 1024 * 1024 * 1024,
      memory_usage_percent: 50.0,
      disk_available_bytes: 218 * 1024 * 1024 * 1024,
      disk_total_bytes: 512 * 1024 * 1024 * 1024,
      disk_usage_percent: 57.4,
      disk_mount_point: '/',
      disk_kind: 'SSD',
      node_pid: 9120,
      node_cpu_percent: 3.2,
      node_memory_bytes: 140 * 1024 * 1024,
      node_uptime_secs: 1800,
      net_rx_bytes_per_sec: 131072,
      net_tx_bytes_per_sec: 32768,
      net_total_rx_bytes: 52428800,
      net_total_tx_bytes: 16777216,
      net_interface_name: 'eth0',
      net_connected: true,
      os_name: 'Linux x86_64',
      sampled_at_utc: '2026-12-21T04:05:00Z',
    };

    mockIpcResponse('get_host_telemetry', mockTelemetry);
    const snap = await SystemBridge.getHostTelemetry();

    expect(snap.disk_kind).toBe('SSD');
    expect(snap.net_interface_name).toBe('eth0');
    expect(snap.net_connected).toBe(true);
    expect(snap.net_rx_bytes_per_sec).toBe(131072);
    expect(snap.net_tx_bytes_per_sec).toBe(32768);
    expect(snap.net_total_rx_bytes).toBe(52428800);
    expect(snap.net_total_tx_bytes).toBe(16777216);
  });
});
