// ----------------------------------------------------------------------
// ASPPIBRA DevOS — Contratos IPC do Módulo IPFS & DePIN
// ----------------------------------------------------------------------

export interface IpfsDaemonStatus {
  running: boolean;
  peer_id?: string;
  repo_size_bytes?: number;
  storage_max_bytes?: number;
  peers_count?: number;
  version?: string;
  origin?: 'DevOsSpawned' | 'External' | 'Offline' | string;
  addresses?: string[];
}

export interface StorageProofChallenge {
  challenge_id: string;
  cid: string;
  server_nonce: string;
  deadline_utc: string;
}

export interface StorageProofResponse {
  challenge_id: string;
  proof_hash: string;
  signature: string;
  node_operational_pubkey: string;
}

export interface PublicPublicationRecord {
  cid: string;
  name: string;
  sizeBytes: number;
  sha256Checksum: string;
  pinned: boolean;
  publishedAtUtc: string;
}

export interface IpfsPublishPublicRequest {
  fileId?: string;
  pin?: boolean;
}

export interface IpfsPublishPublicResponse {
  cancelled?: boolean;
  publication?: PublicPublicationRecord;
}

export interface IpfsDownloadPublicRequest {
  cid: string;
  expectedSha256?: string;
}

export interface IpfsDownloadResult {
  cid: string;
  target_path: string;
  bytes_written: number;
  recovered_sha256: string;
  integrity_matched: boolean;
}

export interface IpfsDownloadPublicResponse {
  cancelled?: boolean;
  result?: IpfsDownloadResult;
}

export type IpfsPinType = 'direct' | 'recursive' | 'indirect';

export interface IpfsPinRequest {
  cid: string;
  recursive?: boolean;
}

export interface IpfsPinResult {
  cid: string;
  pinned: boolean;
  pin_type: IpfsPinType;
}

export interface IpfsUnpinRequest {
  cid: string;
  recursive?: boolean;
  force_external_unpin?: boolean;
  confirm_shared_repo_unpin?: boolean;
  forceExternalUnpin?: boolean;
  confirmSharedRepoUnpin?: boolean;
}

export interface IpfsUnpinResult {
  cid: string;
  unpinned: boolean;
  was_managed_by_devos: boolean;
}

export interface IpfsUnpinNativeResponse {
  cancelled?: boolean;
  result?: IpfsUnpinResult;
}

export interface ManagedPinRecord {
  cid: string;
  name: string;
  original_sha256: string;
  size_bytes: number;
  pinned_at_utc: string;
  pin_type: string;
  origin: string;
  repo_context?: string;
}

export type IntegrityState = 'PENDING' | 'CONFIRMED' | 'FAILED';

export type CustodyState =
  | 'NOT_PINNED'
  | 'DIRECT_PIN'
  | 'RECURSIVE_PIN'
  | 'INDIRECT_PIN'
  | 'INCOMPLETE_PIN';

export type AvailabilityState =
  | 'UNVERIFIED'
  | 'PROVIDERS_FOUND'
  | 'RECOVERY_CONFIRMED'
  | 'UNAVAILABLE'
  | 'LOOKUP_FAILED';

export interface IpfsCidCustodyStatus {
  cid: string;
  integrity: IntegrityState;
  custody: CustodyState;
  availability: AvailabilityState;
  original_sha256?: string;
  recovered_sha256?: string;
  providers_count: number;
  is_managed_by_devos: boolean;
}

export interface IpfsAllPinsVerifyResult {
  total_pins_audited: number;
  bad_nodes_count: number;
  bad_nodes: string[];
  is_clean: boolean;
}

export interface IpfsProviderPeer {
  peer_id: string;
  addresses: string[];
}

export interface IpfsProvidersResult {
  cid: string;
  providers: IpfsProviderPeer[];
}

export interface IpfsBandwidthStats {
  total_in_bytes: number;
  total_out_bytes: number;
  rate_in_bytes_per_sec: number;
  rate_out_bytes_per_sec: number;
  bitswap_rate_in_bytes_per_sec: number;
  bitswap_rate_out_bytes_per_sec: number;
  signaling_rate_in_bytes_per_sec: number;
  signaling_rate_out_bytes_per_sec: number;
  sampled_at_utc: string;
}

export type IpfsPeerDirection = 'inbound' | 'outbound' | 'unknown';

export interface IpfsSwarmPeer {
  peer_id: string;
  addr: string;
  latency_ms: number | null;
  direction: IpfsPeerDirection;
  muxer: string;
  streams: string[];
}

export interface IpfsSwarmPeersSnapshot {
  peers: IpfsSwarmPeer[];
  total_count: number;
  inbound_count: number;
  outbound_count: number;
  bitswap_count: number;
  relay_count: number;
  collected_at_ms: number;
}

