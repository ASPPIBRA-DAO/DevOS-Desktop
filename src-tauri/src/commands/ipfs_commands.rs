//! Endpoints IPC Tauri do Módulo IPFS e Infraestrutura DePIN.
//!
//! Fornece comandos nativos expostos à camada de apresentação:
//! - `get_ipfs_daemon_status`: Diagnóstico em tempo real do daemon Kubo local.
//! - `execute_storage_proof`: Stub determinístico demonstrativo (v1) do desafio DePIN (ADR-012).
//! - Comandos `ipfs_*`: Upload/download em streaming com fronteira de caminho fail-closed,
//!   pinning/unpinning seguro, auditoria de integridade/custódia/disponibilidade e ciclo de vida do daemon.

use crate::modules::ipfs::{
    DaemonManager, IpfsAllPinsVerifyResult, IpfsBandwidthStats, IpfsCidCustodyStatus,
    IpfsDaemonStatus, IpfsDownloadOptions, IpfsDownloadResult, IpfsPinRequest, IpfsPinResult,
    IpfsPinType, IpfsProvidersResult, IpfsSwarmPeersSnapshot, IpfsUnpinRequest, IpfsUnpinResult,
    IpfsUploadOptions, IpfsUploadResult, KuboClient, ManagedPinRecord, StorageProofChallenge,
    StorageProofResponse, download_file, list_managed_pins_async, safe_unpin, upload_file,
    verify_all_pins, verify_cid_custody,
};
use sha2::{Digest, Sha256};

/// Consulta o estado operacional do daemon Kubo local.
///
/// Não bloqueia a interface: se o daemon estiver desligado, retorna
/// imediatamente `IpfsDaemonStatus { running: false, ... }`.
#[tauri::command]
pub async fn get_ipfs_daemon_status() -> Result<IpfsDaemonStatus, String> {
    Ok(DaemonManager::get_status().await)
}

/// Executa o stub determinístico demonstrativo (v1) do desafio de armazenamento DePIN (ADR-012).
///
/// AVISO DE SEGURANÇA (XF-05 — STUB v1):
/// - Esta implementação computa apenas `proof_hash = SHA256(ServerNonce || ":" || CID)`.
/// - `signature` é um valor demonstrativo derivado dos 16 primeiros bytes do próprio `proof_hash`
///   (NÃO é assinatura criptográfica Ed25519/ECDSA).
/// - `node_operational_pubkey` é uma constante fixa de placeholder (NÃO representa chave privada
///   gerenciada por Vault/HSM nem identidade autenticada do nó).
/// - Este endpoint NÃO comprova posse real dos blocos no repositório IPFS local, NÃO autentica o
///   nó e NÃO deve ser usado para decisões de segurança, auditoria criptográfica ou incentivos
///   econômicos em produção. A implementação criptográfica real com assinatura via Vault e
///   verificação de blocos locais está planejada para a Fase 2.
#[tauri::command]
pub async fn execute_storage_proof(
    challenge: StorageProofChallenge,
) -> Result<StorageProofResponse, String> {
    if challenge.challenge_id.trim().is_empty() {
        return Err("Identificador de desafio inválido ou vazio.".to_string());
    }
    if challenge.cid.trim().is_empty() {
        return Err("CID de conteúdo ausente ou vazio.".to_string());
    }
    if challenge.server_nonce.trim().is_empty() {
        return Err("Nonce do servidor ausente ou vazio.".to_string());
    }

    // Computação determinística do hash de prova do desafio (stub v1 — não verifica blocos locais)
    let mut hasher = Sha256::new();
    hasher.update(challenge.server_nonce.as_bytes());
    hasher.update(b":");
    hasher.update(challenge.cid.as_bytes());
    let digest = hasher.finalize();

    let proof_hash = format!("0x{}", hex::encode(digest));

    // STUB DEMONSTRATIVO v1 (XF-05):
    // `signature` trunca `digest[0..16]` e `node_operational_pubkey` é placeholder fixo.
    // Mantidos inalterados na v1 apenas para compatibilidade de contrato IPC; não oferecem garantia criptográfica.
    let signature = format!("0x{}", hex::encode(&digest[0..16]));
    let node_operational_pubkey =
        "0x02a1633cafcc01ebfb6d78e39c652588f239453bc26f61247b13d16c401aa0d10b".to_string();

    Ok(StorageProofResponse {
        challenge_id: challenge.challenge_id,
        proof_hash,
        signature,
        node_operational_pubkey,
    })
}

/// Envia um arquivo para o nó IPFS local em streaming.
///
/// A validação de fronteira de caminho fail-closed (`XF-02` Fase 1) é executada em `upload_file`
/// antes de qualquer abertura de arquivo ou envio ao Kubo.
#[tauri::command]
pub async fn ipfs_upload_file(options: IpfsUploadOptions) -> Result<IpfsUploadResult, String> {
    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) não está em execução. Inicie o daemon antes de realizar uploads."
                .to_string(),
        );
    }
    upload_file(&client, options).await
}

/// Recupera um arquivo do nó IPFS por CID em streaming, gravando atomicamente no destino.
///
/// A validação de fronteira de caminho fail-closed (`XF-02` Fase 1) é executada em `download_file`
/// antes de qualquer operação de rede ou escrita em disco.
#[tauri::command]
pub async fn ipfs_download_file(
    options: IpfsDownloadOptions,
) -> Result<IpfsDownloadResult, String> {
    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) não está em execução. Inicie o daemon antes de recuperar arquivos."
                .to_string(),
        );
    }
    download_file(&client, options).await
}

/// Fixa um CID no repositório local do nó IPFS.
#[tauri::command]
pub async fn ipfs_pin_cid(request: IpfsPinRequest) -> Result<IpfsPinResult, String> {
    if request.cid.trim().is_empty() {
        return Err("CID ausente ou vazio.".to_string());
    }
    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err("Nó IPFS (Kubo) inativo. Não foi possível fixar o conteúdo.".to_string());
    }
    let _ = client.pin_add(&request.cid, request.recursive).await?;
    let pin_type = if request.recursive {
        IpfsPinType::Recursive
    } else {
        IpfsPinType::Direct
    };
    Ok(IpfsPinResult {
        cid: request.cid,
        pinned: true,
        pin_type,
    })
}

/// Remove a fixação de um CID com proteção contra exclusão de pins externos de terceiros.
#[tauri::command]
pub async fn ipfs_unpin_cid(request: IpfsUnpinRequest) -> Result<IpfsUnpinResult, String> {
    if request.cid.trim().is_empty() {
        return Err("CID ausente ou vazio.".to_string());
    }
    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err("Nó IPFS (Kubo) inativo. Não foi possível desfixar o conteúdo.".to_string());
    }
    safe_unpin(
        &client,
        &request.cid,
        request.recursive,
        request.force_external_unpin,
        request.confirm_shared_repo_unpin,
    )
    .await
}

/// Audita os três indicadores de armazenamento (Integridade, Custódia e Disponibilidade) para um CID específico.
#[tauri::command]
pub async fn ipfs_verify_cid_custody(
    cid: String,
    expected_sha256: Option<String>,
) -> Result<IpfsCidCustodyStatus, String> {
    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) inativo. Não foi possível auditar a custódia do conteúdo.".to_string(),
        );
    }
    verify_cid_custody(&client, &cid, expected_sha256).await
}

/// Executa a auditoria completa de todos os pins recursivos do repositório Kubo.
#[tauri::command]
pub async fn ipfs_verify_all_pins() -> Result<IpfsAllPinsVerifyResult, String> {
    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) inativo. Não foi possível auditar os pins do repositório.".to_string(),
        );
    }
    verify_all_pins(&client).await
}

/// Consulta os peers que anunciam determinado CID na DHT.
#[tauri::command]
pub async fn ipfs_query_providers(cid: String) -> Result<IpfsProvidersResult, String> {
    if cid.trim().is_empty() {
        return Err("CID ausente ou vazio.".to_string());
    }
    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err("Nó IPFS (Kubo) inativo. Não foi possível consultar provedores.".to_string());
    }
    let providers = client.routing_findprovs(&cid, 10).await?;
    Ok(IpfsProvidersResult { cid, providers })
}

/// Retorna a lista de conteúdos gerenciados pelo DevOS registrados no catálogo local `managed-pins.json`
/// sem bloquear worker threads do runtime Tokio (`spawn_blocking`).
#[tauri::command]
pub async fn ipfs_list_managed_pins() -> Result<Vec<ManagedPinRecord>, String> {
    list_managed_pins_async().await
}

/// Inicia o daemon Kubo pelo DevOS caso não esteja em execução.
/// Aguarda a inicialização do nó e retorna o status atualizado.
#[tauri::command]
pub async fn ipfs_start_daemon() -> Result<IpfsDaemonStatus, String> {
    let client = KuboClient::new()?;
    if client.is_alive().await {
        return Ok(DaemonManager::get_status().await);
    }

    DaemonManager::start_daemon_if_needed().await?;

    for _ in 0..15 {
        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
        if client.is_alive().await {
            break;
        }
    }

    Ok(DaemonManager::get_status().await)
}

/// Encerra controladamente o daemon iniciado pelo DevOS.
/// Daemons externos de terceiros são protegidos contra encerramento.
#[tauri::command]
pub async fn ipfs_stop_daemon() -> Result<IpfsDaemonStatus, String> {
    let _ = DaemonManager::shutdown_if_spawned_by_devos().await;
    tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
    Ok(DaemonManager::get_status().await)
}

/// Reinicia o daemon DevOS gerenciado de forma atômica sob `START_DAEMON_MUTEX`.
#[tauri::command]
pub async fn ipfs_restart_daemon() -> Result<IpfsDaemonStatus, String> {
    DaemonManager::restart_daemon().await?;

    let client = KuboClient::new()?;
    for _ in 0..15 {
        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
        if client.is_alive().await {
            break;
        }
    }

    Ok(DaemonManager::get_status().await)
}

/// Consulta estatísticas reais de largura de banda P2P do daemon Kubo (`/api/v0/stats/bw`).
#[tauri::command]
pub async fn ipfs_get_bandwidth_stats() -> Result<IpfsBandwidthStats, String> {
    KuboClient::new()?.query_bandwidth_stats().await
}

/// Consulta os peers conectados no enxame P2P com latência, direção e streams ativos.
#[tauri::command]
pub async fn ipfs_get_swarm_peers() -> Result<IpfsSwarmPeersSnapshot, String> {
    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Ok(IpfsSwarmPeersSnapshot {
            peers: Vec::new(),
            total_count: 0,
            inbound_count: 0,
            outbound_count: 0,
            bitswap_count: 0,
            relay_count: 0,
            collected_at_ms: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0),
        });
    }
    client.get_swarm_peers_detailed().await
}
