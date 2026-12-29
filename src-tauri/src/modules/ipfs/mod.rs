//! Módulo IPFS & Infraestrutura DePIN do DevOS Desktop.
//!
//! Fornece comunicação com a API RPC do Kubo, controle seguro do ciclo de vida
//! do daemon local e resolução de desafios criptográficos de armazenamento.

pub(crate) mod client;
pub(crate) mod content;
pub(crate) mod daemon;
pub(crate) mod integrity;
pub(crate) mod models;
pub(crate) mod pinning;

pub use client::{DEFAULT_KUBO_RPC_BASE_URL, KuboClient, validate_cid, validate_multiaddr};
pub use content::{download_file, upload_file, validate_and_normalize_sha256};
pub use daemon::{DaemonManager, DaemonOrigin};
pub use integrity::{verify_all_pins, verify_cid_custody};
pub use models::{
    AvailabilityState, CustodyState, IntegrityState, IpfsAllPinsVerifyResult, IpfsBandwidthStats,
    IpfsCidCustodyStatus, IpfsDaemonStatus, IpfsDownloadOptions, IpfsDownloadPublicResponse,
    IpfsDownloadResult, IpfsPeerDirection, IpfsPinRequest, IpfsPinResult, IpfsPinType,
    IpfsProviderPeer, IpfsProvidersResult, IpfsPublishPublicResponse, IpfsSwarmPeer,
    IpfsSwarmPeersSnapshot, IpfsUnpinNativeResponse, IpfsUnpinRequest, IpfsUnpinResult,
    IpfsUploadOptions, IpfsUploadResult, ManagedPinRecord, PublicPublicationRecord,
    StorageProofChallenge, StorageProofResponse,
};
pub use pinning::{
    find_managed_pin_in_context, find_managed_pin_in_context_async, is_managed_pin,
    is_managed_pin_in_context, is_managed_pin_in_context_async, list_managed_pins,
    list_managed_pins_async, register_managed_pin, register_managed_pin_async, safe_unpin,
    unregister_managed_pin, unregister_managed_pin_in_context,
    unregister_managed_pin_in_context_async,
};
