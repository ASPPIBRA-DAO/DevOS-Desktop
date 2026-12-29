import type {
  IpfsDaemonStatus,
  ManagedPinRecord,
  IpfsBandwidthStats,
  IpfsCidCustodyStatus,
  IpfsSwarmPeersSnapshot,
} from '../platform/tauri';

import React from 'react';
import { renderToString } from 'react-dom/server';
import { it, vi, expect, describe, afterEach } from 'vitest';

import { IpfsBridge } from '../platform/tauri';
import { clearIpcMock, mockIpcResponse } from './test-utils';
import {
  IpfsView,
  IPFSBandwidthChart,
  IpfsSwarmPeersPanel,
  IpfsDataActivityCard,
  IpfsStorageProviders,
  IpfsStorageOverviewCard,
} from '../modules/ipfs';

describe('Módulo 11 — IPFS & Armazenamento Descentralizado (Testes do Módulo Frontend Saneado)', () => {
  afterEach(() => {
    vi.clearAllMocks();
    clearIpcMock('get_ipfs_daemon_status');
    clearIpcMock('ipfs_list_managed_pins');
    clearIpcMock('ipfs_publish_public');
    clearIpcMock('ipfs_download_public_native');
    clearIpcMock('ipfs_pin_cid');
    clearIpcMock('ipfs_unpin_cid');
    clearIpcMock('ipfs_verify_cid_custody');
    clearIpcMock('ipfs_verify_all_pins');
    clearIpcMock('ipfs_query_providers');
    clearIpcMock('execute_storage_proof');
    clearIpcMock('ipfs_start_daemon');
    clearIpcMock('ipfs_stop_daemon');
    clearIpcMock('ipfs_restart_daemon');
    clearIpcMock('ipfs_get_bandwidth_stats');
  });

  describe('1. Contratos IPC Nativos & IpfsBridge (Etapa 2 do Saneamento)', () => {
    it('deve consultar o status do daemon via IpfsBridge.getDaemonStatus()', async () => {
      const mockStatus: IpfsDaemonStatus = {
        running: true,
        peer_id: '12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK',
        peers_count: 15,
        repo_size_bytes: 1048576,
        version: '0.43.1',
        origin: 'DevOsSpawned',
      };
      mockIpcResponse('get_ipfs_daemon_status', mockStatus);

      const status = await IpfsBridge.getDaemonStatus();
      expect(status.running).toBe(true);
      expect(status.peer_id).toBe('12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK');
      expect(status.peers_count).toBe(15);
      expect(status.version).toBe('0.43.1');
      expect(status.origin).toBe('DevOsSpawned');
    });

    it('deve iniciar, encerrar e reiniciar o daemon via IpfsBridge', async () => {
      mockIpcResponse('ipfs_start_daemon', {
        running: true,
        peer_id: '12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK',
        peers_count: 1,
        origin: 'DevOsSpawned',
      });
      const started = await IpfsBridge.startDaemon();
      expect(started.running).toBe(true);

      mockIpcResponse('ipfs_stop_daemon', { running: false, origin: 'Offline' });
      const stopped = await IpfsBridge.stopDaemon();
      expect(stopped.running).toBe(false);

      mockIpcResponse('ipfs_restart_daemon', { running: true, origin: 'DevOsSpawned' });
      const restarted = await IpfsBridge.restartDaemon();
      expect(restarted.running).toBe(true);
    });

    it('deve listar conteúdos gerenciados via IpfsBridge.listManagedPins()', async () => {
      const mockPins: ManagedPinRecord[] = [
        {
          cid: 'QmbuBwD15hcuFFTJTAjcmNTpi6S7d8dEBSZZbGjqXd1Hc4',
          name: 'relatorio.pdf',
          original_sha256: '0x869d57418e4eddc6dc38e3af397ae37e0a4215222febd0120ae81818cebf1d3f',
          size_bytes: 5120,
          pinned_at_utc: '2026-11-01T15:00:00Z',
          pin_type: 'recursive',
          origin: 'devos_upload',
          repo_context: 'devos_repo_dedicated',
        },
      ];
      mockIpcResponse('ipfs_list_managed_pins', mockPins);

      const pins = await IpfsBridge.listManagedPins();
      expect(pins.length).toBe(1);
      expect(pins[0].cid).toBe('QmbuBwD15hcuFFTJTAjcmNTpi6S7d8dEBSZZbGjqXd1Hc4');
      expect(pins[0].name).toBe('relatorio.pdf');
    });

    it('deve publicar conteúdo público via IpfsBridge.publishPublic() sem caminho livre e tratar cancelamento', async () => {
      mockIpcResponse('ipfs_publish_public', {
        cancelled: false,
        publication: {
          cid: 'QmPublishedCID123',
          name: 'edital_publico.pdf',
          sizeBytes: 4096,
          sha256Checksum: '0x1234567890abcdef',
          pinned: true,
          publishedAtUtc: '2026-12-29T12:00:00Z',
        },
      });

      const res = await IpfsBridge.publishPublic({ pin: true });
      expect(res.cancelled).toBe(false);
      expect(res.publication?.cid).toBe('QmPublishedCID123');
      expect(res.publication?.pinned).toBe(true);

      mockIpcResponse('ipfs_publish_public', { cancelled: true });
      const cancelled = await IpfsBridge.publishPublic({ pin: true });
      expect(cancelled.cancelled).toBe(true);
      expect(cancelled.publication).toBeUndefined();
    });

    it('deve baixar conteúdo público via IpfsBridge.downloadPublicNative() sem destino livre e tratar cancelamento', async () => {
      mockIpcResponse('ipfs_download_public_native', {
        cancelled: false,
        result: {
          cid: 'QmPublishedCID123',
          target_path: '/tmp/edital_publico.pdf',
          bytes_written: 4096,
          recovered_sha256: '0x1234567890abcdef',
          integrity_matched: true,
        },
      });

      const res = await IpfsBridge.downloadPublicNative({
        cid: 'QmPublishedCID123',
        expectedSha256: '0x1234567890abcdef',
      });
      expect(res.cancelled).toBe(false);
      expect(res.result?.integrity_matched).toBe(true);

      mockIpcResponse('ipfs_download_public_native', { cancelled: true });
      const cancelled = await IpfsBridge.downloadPublicNative({ cid: 'QmPublishedCID123' });
      expect(cancelled.cancelled).toBe(true);
    });

    it('deve auditar custódia via IpfsBridge.verifyCidCustody()', async () => {
      const mockCustody: IpfsCidCustodyStatus = {
        cid: 'QmPublishedCID123',
        integrity: 'CONFIRMED',
        custody: 'RECURSIVE_PIN',
        availability: 'RECOVERY_CONFIRMED',
        recovered_sha256: '0x1234567890abcdef',
        providers_count: 2,
        is_managed_by_devos: true,
      };
      mockIpcResponse('ipfs_verify_cid_custody', mockCustody);

      const custody = await IpfsBridge.verifyCidCustody('QmPublishedCID123', '0x1234567890abcdef');
      expect(custody.integrity).toBe('CONFIRMED');
      expect(custody.custody).toBe('RECURSIVE_PIN');
      expect(custody.availability).toBe('RECOVERY_CONFIRMED');
    });

    it('deve executar unpin com confirmação nativa via IpfsBridge.unpinCid() preservando flags de segurança', async () => {
      mockIpcResponse('ipfs_unpin_cid', {
        cancelled: false,
        result: {
          cid: 'QmPublishedCID123',
          unpinned: true,
          was_managed_by_devos: true,
        },
      });

      const res = await IpfsBridge.unpinCid({
        cid: 'QmPublishedCID123',
        recursive: true,
        force_external_unpin: false,
        confirm_shared_repo_unpin: true,
      });

      expect(res.cancelled).toBe(false);
      expect(res.result?.unpinned).toBe(true);
      expect(res.result?.was_managed_by_devos).toBe(true);
    });
  });

  describe('2. Estados Vazios Honestos (Zero Mocks) e Telemetria P2P', () => {
    it('deve instanciar IpfsView e renderizar cards sem cotas ou arquivos fictícios', () => {
      expect(React.isValidElement(<IpfsView />)).toBe(true);

      const providersHtml = renderToString(<IpfsStorageProviders localRepoBytes={0} />);
      expect(providersHtml).toContain('0 MB catalogados');
      expect(providersHtml).toContain('Não conectado');
      expect(providersHtml).not.toContain('22.35 GB');
      expect(providersHtml).not.toContain('4.47 GB');

      const activityHtml = renderToString(<IpfsDataActivityCard />);
      expect(activityHtml).toContain('Nenhuma atividade registrada');

      const overviewEmptyHtml = renderToString(<IpfsStorageOverviewCard files={[]} />);
      expect(overviewEmptyHtml).toContain('0%');
      expect(overviewEmptyHtml).toContain('0 arquivos');
      expect(overviewEmptyHtml).not.toContain('223 arquivos');
      expect(overviewEmptyHtml).not.toContain('76%');
    });

    it('deve contabilizar exatamente 1 arquivo real em IpfsStorageOverviewCard sem cair em mock', () => {
      const singlePin: ManagedPinRecord[] = [
        {
          cid: 'QmSingleRealPin',
          name: 'ata.pdf',
          original_sha256: '0xabc',
          size_bytes: 2 * 1024 * 1024,
          pinned_at_utc: '2026-12-29T10:00:00Z',
          pin_type: 'recursive',
          origin: 'devos_upload',
        },
      ];
      const html = renderToString(
        <IpfsStorageOverviewCard files={singlePin} totalQuotaBytes={10 * 1024 * 1024} />
      );
      expect(html).toContain('20%');
      expect(html).toContain('1 arquivo');
      expect(html).toContain('2.00 MB');
    });

    it('deve consultar largura de banda real via IpfsBridge.getBandwidthStats() e renderizar IPFSBandwidthChart', async () => {
      const mockBw: IpfsBandwidthStats = {
        total_in_bytes: 102400,
        total_out_bytes: 51200,
        rate_in_bytes_per_sec: 2048,
        rate_out_bytes_per_sec: 1024,
        bitswap_rate_in_bytes_per_sec: 1536,
        bitswap_rate_out_bytes_per_sec: 512,
        signaling_rate_in_bytes_per_sec: 512,
        signaling_rate_out_bytes_per_sec: 512,
        sampled_at_utc: '2026-12-17T16:00:00Z',
      };

      mockIpcResponse('ipfs_get_bandwidth_stats', mockBw);
      const res = await IpfsBridge.getBandwidthStats();
      expect(res.total_in_bytes).toBe(102400);
      expect(res.bitswap_rate_in_bytes_per_sec).toBe(1536);

      const offlineHtml = renderToString(
        <IPFSBandwidthChart isNodeOnline={false} samples={[]} initialMode="simple" />
      );
      expect(offlineHtml).toContain('Swarm P2P');
      expect(offlineHtml).toContain('Nó IPFS offline');
    });

    it('deve consultar IpfsBridge.getSwarmPeers() e renderizar IpfsSwarmPeersPanel', async () => {
      const mockSnapshot: IpfsSwarmPeersSnapshot = {
        peers: [
          {
            peer_id: '12D3KooWTestPeerFast1234567890',
            addr: '/ip4/198.51.100.10/udp/4001/quic-v1',
            latency_ms: 14.2,
            direction: 'outbound',
            muxer: '',
            streams: ['/ipfs/bitswap/1.2.0', '/ipfs/kad/1.0.0'],
          },
        ],
        total_count: 1,
        inbound_count: 0,
        outbound_count: 1,
        bitswap_count: 1,
        relay_count: 0,
        collected_at_ms: 1_700_000_000_000,
      };

      mockIpcResponse('ipfs_get_swarm_peers', mockSnapshot);
      const res = await IpfsBridge.getSwarmPeers();
      expect(res.total_count).toBe(1);
      clearIpcMock('ipfs_get_swarm_peers');

      const activeHtml = renderToString(
        <IpfsSwarmPeersPanel isNodeOnline snapshot={mockSnapshot} />
      );
      expect(activeHtml).toContain('Peers Conectados no Enxame');
      expect(activeHtml).toContain('12D3KooW…567890');
    });
  });
});
