import type {
  IpfsPinType,
  CustodyState,
  IpfsPinResult,
  IpfsSwarmPeer,
  IntegrityState,
  IpfsPinRequest,
  IpfsUnpinResult,
  IpfsDaemonStatus,
  IpfsProviderPeer,
  IpfsUnpinRequest,
  ManagedPinRecord,
  AvailabilityState,
  IpfsPeerDirection,
  IpfsBandwidthStats,
  IpfsDownloadResult,
  IpfsProvidersResult,
  IpfsCidCustodyStatus,
  StorageProofResponse,
  StorageProofChallenge,
  IpfsSwarmPeersSnapshot,
  IpfsAllPinsVerifyResult,
  IpfsUnpinNativeResponse,
  PublicPublicationRecord,
  IpfsPublishPublicRequest,
  IpfsPublishPublicResponse,
  IpfsDownloadPublicRequest,
  IpfsDownloadPublicResponse,
} from '../contracts/ipfs-contracts';

import { invokeNative } from '../core/invoke';

// Reexporta os tipos para garantir compatibilidade retroativa integral
export type {
  IpfsPinType,
  CustodyState,
  IpfsPinResult,
  IpfsSwarmPeer,
  IntegrityState,
  IpfsPinRequest,
  IpfsUnpinResult,
  IpfsDaemonStatus,
  IpfsProviderPeer,
  IpfsUnpinRequest,
  ManagedPinRecord,
  AvailabilityState,
  IpfsPeerDirection,
  IpfsBandwidthStats,
  IpfsDownloadResult,
  IpfsProvidersResult,
  IpfsCidCustodyStatus,
  StorageProofResponse,
  StorageProofChallenge,
  IpfsSwarmPeersSnapshot,
  IpfsAllPinsVerifyResult,
  IpfsUnpinNativeResponse,
  PublicPublicationRecord,
  IpfsPublishPublicRequest,
  IpfsPublishPublicResponse,
  IpfsDownloadPublicRequest,
  IpfsDownloadPublicResponse,
};

export const IpfsBridge = {
  /**
   * Consulta o estado do daemon Kubo local
   */
  async getDaemonStatus(): Promise<IpfsDaemonStatus> {
    try {
      return await invokeNative<IpfsDaemonStatus>('get_ipfs_daemon_status');
    } catch {
      // Fallback gracioso caso o daemon ainda esteja inicializando
      return { running: false, peers_count: 0 };
    }
  },

  /**
   * Executa a computação de prova criptográfica de armazenamento DePIN (ADR-012)
   */
  async executeStorageProof(challenge: StorageProofChallenge): Promise<StorageProofResponse> {
    return invokeNative<StorageProofResponse>('execute_storage_proof', { challenge });
  },

  /**
   * Publica explicitamente um arquivo público na rede IPFS após seleção e confirmação nativas no Rust
   */
  async publishPublic(request?: IpfsPublishPublicRequest): Promise<IpfsPublishPublicResponse> {
    return invokeNative<IpfsPublishPublicResponse>('ipfs_publish_public', {
      ...(request?.fileId !== undefined ? { fileId: request.fileId } : {}),
      pin: request?.pin ?? true,
    });
  },

  /**
   * Recupera um arquivo público do nó IPFS por CID selecionando o destino via diálogo nativo no Rust
   */
  async downloadPublicNative(
    request: IpfsDownloadPublicRequest
  ): Promise<IpfsDownloadPublicResponse> {
    return invokeNative<IpfsDownloadPublicResponse>('ipfs_download_public_native', {
      cid: request.cid,
      ...(request.expectedSha256 !== undefined ? { expectedSha256: request.expectedSha256 } : {}),
    });
  },

  /**
   * Fixa (pin) um CID no repositório local
   */
  async pinCid(request: IpfsPinRequest): Promise<IpfsPinResult> {
    return invokeNative<IpfsPinResult>('ipfs_pin_cid', { request });
  },

  /**
   * Remove a fixação (unpin) de um CID após confirmação modal nativa com proteção contra exclusão de pins externos
   */
  async unpinCid(request: IpfsUnpinRequest): Promise<IpfsUnpinNativeResponse> {
    return invokeNative<IpfsUnpinNativeResponse>('ipfs_unpin_cid', { request });
  },

  /**
   * Audita os três indicadores de armazenamento (Integridade, Custódia e Disponibilidade) para um CID específico
   */
  async verifyCidCustody(
    cid: string,
    expectedSha256?: string
  ): Promise<IpfsCidCustodyStatus> {
    return invokeNative<IpfsCidCustodyStatus>('ipfs_verify_cid_custody', {
      cid,
      expectedSha256,
    });
  },

  /**
   * Executa a auditoria de integridade de todos os pins recursivos do repositório
   */
  async verifyAllPins(): Promise<IpfsAllPinsVerifyResult> {
    return invokeNative<IpfsAllPinsVerifyResult>('ipfs_verify_all_pins');
  },

  /**
   * Consulta os provedores que anunciam determinado CID na DHT
   */
  async queryProviders(cid: string): Promise<IpfsProvidersResult> {
    return invokeNative<IpfsProvidersResult>('ipfs_query_providers', { cid });
  },

  /**
   * Consulta a lista real de conteúdos gerenciados pelo DevOS no catálogo local
   */
  async listManagedPins(): Promise<ManagedPinRecord[]> {
    return invokeNative<ManagedPinRecord[]>('ipfs_list_managed_pins');
  },

  /**
   * Inicia o daemon Kubo pelo DevOS
   */
  async startDaemon(): Promise<IpfsDaemonStatus> {
    return invokeNative<IpfsDaemonStatus>('ipfs_start_daemon');
  },

  /**
   * Encerra o daemon gerenciado pelo DevOS
   */
  async stopDaemon(): Promise<IpfsDaemonStatus> {
    return invokeNative<IpfsDaemonStatus>('ipfs_stop_daemon');
  },

  /**
   * Reinicia o daemon gerenciado pelo DevOS
   */
  async restartDaemon(): Promise<IpfsDaemonStatus> {
    return invokeNative<IpfsDaemonStatus>('ipfs_restart_daemon');
  },

  /**
   * Consulta estatísticas reais de largura de banda P2P do daemon Kubo (/api/v0/stats/bw)
   */
  async getBandwidthStats(): Promise<IpfsBandwidthStats> {
    return invokeNative<IpfsBandwidthStats>('ipfs_get_bandwidth_stats');
  },

  /**
   * Consulta peers conectados no enxame P2P com latência, direção e streams ativos
   */
  async getSwarmPeers(): Promise<IpfsSwarmPeersSnapshot> {
    return invokeNative<IpfsSwarmPeersSnapshot>('ipfs_get_swarm_peers');
  },
};

