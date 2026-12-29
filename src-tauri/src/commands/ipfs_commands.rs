//! Endpoints IPC Tauri do Módulo IPFS e Infraestrutura DePIN.
//!
//! Fornece comandos nativos expostos à camada de apresentação:
//! - `get_ipfs_daemon_status`: Diagnóstico em tempo real do daemon Kubo local.
//! - `execute_storage_proof`: Stub determinístico demonstrativo (v1) do desafio DePIN (ADR-012).
//! - Comandos `ipfs_*`: Upload/download em streaming com fronteira de caminho fail-closed,
//!   pinning/unpinning seguro, auditoria de integridade/custódia/disponibilidade e ciclo de vida do daemon.

use crate::modules::ipfs::client::validate_cid;
use crate::modules::ipfs::content::{
    register_runtime_app_data_dir, validate_and_normalize_sha256, validate_user_file_path,
};
use crate::modules::ipfs::{
    DaemonManager, IpfsAllPinsVerifyResult, IpfsBandwidthStats, IpfsCidCustodyStatus,
    IpfsDaemonStatus, IpfsDownloadOptions, IpfsDownloadPublicResponse, IpfsPinRequest,
    IpfsPinResult, IpfsPinType, IpfsProvidersResult, IpfsPublishPublicResponse,
    IpfsSwarmPeersSnapshot, IpfsUnpinNativeResponse, IpfsUnpinRequest, IpfsUploadOptions,
    KuboClient, ManagedPinRecord, PublicPublicationRecord, StorageProofChallenge,
    StorageProofResponse, download_file, list_managed_pins_async, safe_unpin, upload_file,
    verify_all_pins, verify_cid_custody,
};
#[cfg(test)]
use crate::modules::ipfs::{IpfsDownloadResult, IpfsUnpinResult, IpfsUploadResult};
use crate::modules::vault::VaultSession;
use crate::shared::dialog_port::{DialogPort, TauriNativeDialog};
use chrono::Utc;
use sha2::{Digest, Sha256};
use std::path::Path;
use tauri::{AppHandle, Manager, State};

/// Exige que a `VaultSession` esteja efetivamente desbloqueada antes de permitir operações
/// ativas de armazenamento, catálogo, roteamento DHT ou controle de processo do daemon IPFS.
fn require_unlocked_vault_session(session: &VaultSession) -> Result<(), String> {
    if !session.is_unlocked() {
        return Err(
            "Acesso negado: o cofre precisa estar desbloqueado para executar operações IPFS."
                .to_string(),
        );
    }
    Ok(())
}

/// Sincroniza a raiz real `app_data_dir()` resolvida pelo Tauri com a denylist do módulo IPFS.
fn sync_app_data_dir_with_denylist(app: &AppHandle) {
    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
}

/// Consulta o estado operacional do daemon Kubo local (telemetria passiva somente-leitura via loopback).
///
/// Não bloqueia a interface: se o daemon estiver desligado, retorna
/// imediatamente `IpfsDaemonStatus { running: false, ... }`.
#[tauri::command]
pub async fn get_ipfs_daemon_status() -> Result<IpfsDaemonStatus, String> {
    Ok(DaemonManager::get_status().await)
}

pub(crate) async fn execute_storage_proof_inner(
    session: &VaultSession,
    challenge: StorageProofChallenge,
) -> Result<StorageProofResponse, String> {
    require_unlocked_vault_session(session)?;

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
///   econômicos em produção.
#[tauri::command]
pub async fn execute_storage_proof(
    session: State<'_, VaultSession>,
    challenge: StorageProofChallenge,
) -> Result<StorageProofResponse, String> {
    execute_storage_proof_inner(&session, challenge).await
}

/// Verifica e bloqueia extensões de pacotes cifrados/backups do cofre em publicações públicas no IPFS.
pub(crate) fn ensure_not_protected_archive_extension(path: &Path) -> Result<(), String> {
    let file_name_lower = path
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    for forbidden_suffix in [".devosvault", ".dvbackup", ".devosenc", ".manifest.json"] {
        if file_name_lower.ends_with(forbidden_suffix) {
            return Err(format!(
                "Publicação pública bloqueada: arquivos de backup ou custódia cifrada ('{forbidden_suffix}') não podem ser publicados na rede pública IPFS."
            ));
        }
    }
    Ok(())
}

#[cfg(test)]
pub(crate) async fn ipfs_upload_file_inner(
    session: &VaultSession,
    options: IpfsUploadOptions,
) -> Result<IpfsUploadResult, String> {
    require_unlocked_vault_session(session)?;

    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) não está em execução. Inicie o daemon antes de realizar uploads."
                .to_string(),
        );
    }
    upload_file(&client, options).await
}

#[cfg(test)]
pub(crate) async fn ipfs_download_file_inner(
    session: &VaultSession,
    options: IpfsDownloadOptions,
) -> Result<IpfsDownloadResult, String> {
    require_unlocked_vault_session(session)?;

    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) não está em execução. Inicie o daemon antes de recuperar arquivos."
                .to_string(),
        );
    }
    download_file(&client, options).await
}

pub(crate) async fn ipfs_publish_public_with_dialog_inner(
    session: &VaultSession,
    dialog: &dyn DialogPort,
    client: &KuboClient,
    file_id: Option<String>,
    pin: bool,
) -> Result<IpfsPublishPublicResponse, String> {
    require_unlocked_vault_session(session)?;

    if let Some(ref raw_id) = file_id
        && !raw_id.trim().is_empty()
    {
        return Err(
            "Publicação pública por fileId do catálogo local estará disponível a partir da Fase 1B."
                .to_string(),
        );
    }

    let Some(selected_path) = dialog
        .pick_open_file("Selecionar Arquivo para Publicação Pública no IPFS", &[])
        .await?
    else {
        return Ok(IpfsPublishPublicResponse {
            cancelled: true,
            publication: None,
        });
    };

    ensure_not_protected_archive_extension(&selected_path)?;

    let (display_name, file_size_bytes) = tokio::task::spawn_blocking({
        let check_path = selected_path.clone();
        move || -> Result<(String, u64), String> {
            validate_user_file_path(&check_path, true)?;
            let meta = std::fs::symlink_metadata(&check_path)
                .map_err(|e| format!("Falha ao inspecionar arquivo selecionado: {e}"))?;
            let name = check_path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| "arquivo".to_string());
            Ok((name, meta.len()))
        }
    })
    .await
    .map_err(|e| format!("Falha na tarefa de validação do arquivo selecionado: {e}"))??;

    let warning_msg = format!(
        "ATENÇÃO — PUBLICAÇÃO PÚBLICA E IRREVERSÍVEL NO IPFS\n\nArquivo: {display_name}\nTamanho: {file_size_bytes} bytes\n\nEste arquivo será enviado SEM CRIPTOGRAFIA à rede pública IPFS. Qualquer nó que obtenha o CID poderá replicá-lo permanentemente, e desfixá-lo depois NÃO apaga cópias de terceiros. Confirma a publicação pública?"
    );
    let confirmed = dialog
        .confirm_warning(
            "Confirmar Publicação Pública no IPFS",
            &warning_msg,
            "Publicar Publicamente",
            "Cancelar",
        )
        .await?;

    if !confirmed {
        return Ok(IpfsPublishPublicResponse {
            cancelled: true,
            publication: None,
        });
    }

    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) não está em execução. Inicie o daemon antes de publicar arquivos."
                .to_string(),
        );
    }

    let uploaded = upload_file(
        client,
        IpfsUploadOptions {
            file_path: selected_path.to_string_lossy().into_owned(),
            pin,
            expected_sha256: None,
        },
    )
    .await?;

    Ok(IpfsPublishPublicResponse {
        cancelled: false,
        publication: Some(PublicPublicationRecord {
            cid: uploaded.cid,
            name: uploaded.name,
            size_bytes: uploaded.size_bytes,
            sha256_checksum: uploaded.sha256_checksum,
            pinned: uploaded.pinned,
            published_at_utc: Utc::now().to_rfc3339(),
        }),
    })
}

/// Publica explicitamente um arquivo público na rede IPFS após seleção e confirmação modal nativas no Rust.
#[tauri::command]
pub async fn ipfs_publish_public(
    app: AppHandle,
    session: State<'_, VaultSession>,
    file_id: Option<String>,
    pin: Option<bool>,
) -> Result<IpfsPublishPublicResponse, String> {
    sync_app_data_dir_with_denylist(&app);
    let dialog = TauriNativeDialog::new(app);
    let client = KuboClient::new()?;
    ipfs_publish_public_with_dialog_inner(&session, &dialog, &client, file_id, pin.unwrap_or(true))
        .await
}

pub(crate) async fn ipfs_download_public_native_with_dialog_inner(
    session: &VaultSession,
    dialog: &dyn DialogPort,
    client: &KuboClient,
    cid: String,
    expected_sha256: Option<String>,
) -> Result<IpfsDownloadPublicResponse, String> {
    require_unlocked_vault_session(session)?;

    let valid_cid = validate_cid(&cid)?.to_string();
    let normalized_sha = match expected_sha256 {
        Some(ref raw) => Some(validate_and_normalize_sha256(raw)?),
        None => None,
    };

    let suggested_name = format!("{valid_cid}.bin");
    let Some(target_path) = dialog
        .pick_save_file(
            "Salvar Conteúdo Público do IPFS",
            Some(&suggested_name),
            &[],
        )
        .await?
    else {
        return Ok(IpfsDownloadPublicResponse {
            cancelled: true,
            result: None,
        });
    };

    let check_target = target_path.clone();
    tokio::task::spawn_blocking(move || validate_user_file_path(&check_target, false))
        .await
        .map_err(|e| format!("Falha ao validar destino selecionado para download: {e}"))??;

    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) não está em execução. Inicie o daemon antes de recuperar arquivos."
                .to_string(),
        );
    }

    let result = download_file(
        client,
        IpfsDownloadOptions {
            cid: valid_cid,
            target_path: target_path.to_string_lossy().into_owned(),
            expected_sha256: normalized_sha,
            overwrite: true,
        },
    )
    .await?;

    Ok(IpfsDownloadPublicResponse {
        cancelled: false,
        result: Some(result),
    })
}

/// Baixa um conteúdo público do IPFS por CID selecionando o destino via diálogo nativo no Rust.
#[tauri::command]
pub async fn ipfs_download_public_native(
    app: AppHandle,
    session: State<'_, VaultSession>,
    cid: String,
    expected_sha256: Option<String>,
) -> Result<IpfsDownloadPublicResponse, String> {
    sync_app_data_dir_with_denylist(&app);
    let dialog = TauriNativeDialog::new(app);
    let client = KuboClient::new()?;
    ipfs_download_public_native_with_dialog_inner(&session, &dialog, &client, cid, expected_sha256)
        .await
}

pub(crate) async fn ipfs_pin_cid_inner(
    session: &VaultSession,
    request: IpfsPinRequest,
) -> Result<IpfsPinResult, String> {
    require_unlocked_vault_session(session)?;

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

/// Fixa um CID no repositório local do nó IPFS.
#[tauri::command]
pub async fn ipfs_pin_cid(
    session: State<'_, VaultSession>,
    request: IpfsPinRequest,
) -> Result<IpfsPinResult, String> {
    ipfs_pin_cid_inner(&session, request).await
}

#[cfg(test)]
pub(crate) async fn ipfs_unpin_cid_inner(
    session: &VaultSession,
    request: IpfsUnpinRequest,
) -> Result<IpfsUnpinResult, String> {
    require_unlocked_vault_session(session)?;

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

pub(crate) async fn ipfs_unpin_cid_with_dialog_inner(
    session: &VaultSession,
    dialog: &dyn DialogPort,
    client: &KuboClient,
    request: IpfsUnpinRequest,
) -> Result<IpfsUnpinNativeResponse, String> {
    require_unlocked_vault_session(session)?;

    let trimmed_cid = request.cid.trim();
    if trimmed_cid.is_empty() {
        return Err("CID ausente ou vazio.".to_string());
    }

    let prompt = format!(
        "Deseja remover a fixação local (unpin) do CID '{trimmed_cid}' no repositório Kubo?\n\nNota: desfixar libera a retenção local para o futuro Garbage Collector, mas não apaga cópias já replicadas em outros nós IPFS."
    );
    let confirmed = dialog
        .confirm_warning(
            "Confirmar Desfixação de CID (Unpin)",
            &prompt,
            "Desfixar CID",
            "Cancelar",
        )
        .await?;

    if !confirmed {
        return Ok(IpfsUnpinNativeResponse {
            cancelled: true,
            result: None,
        });
    }

    if !client.is_alive().await {
        return Err("Nó IPFS (Kubo) inativo. Não foi possível desfixar o conteúdo.".to_string());
    }
    let res = safe_unpin(
        client,
        trimmed_cid,
        request.recursive,
        request.force_external_unpin,
        request.confirm_shared_repo_unpin,
    )
    .await?;

    Ok(IpfsUnpinNativeResponse {
        cancelled: false,
        result: Some(res),
    })
}

/// Remove a fixação de um CID após confirmação modal nativa com proteção contra exclusão de pins externos.
#[tauri::command]
pub async fn ipfs_unpin_cid(
    app: AppHandle,
    session: State<'_, VaultSession>,
    request: IpfsUnpinRequest,
) -> Result<IpfsUnpinNativeResponse, String> {
    let dialog = TauriNativeDialog::new(app);
    let client = KuboClient::new()?;
    ipfs_unpin_cid_with_dialog_inner(&session, &dialog, &client, request).await
}

pub(crate) async fn ipfs_verify_cid_custody_inner(
    session: &VaultSession,
    cid: String,
    expected_sha256: Option<String>,
) -> Result<IpfsCidCustodyStatus, String> {
    require_unlocked_vault_session(session)?;

    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) inativo. Não foi possível auditar a custódia do conteúdo.".to_string(),
        );
    }
    verify_cid_custody(&client, &cid, expected_sha256).await
}

/// Audita os três indicadores de armazenamento (Integridade, Custódia e Disponibilidade) para um CID específico.
#[tauri::command]
pub async fn ipfs_verify_cid_custody(
    session: State<'_, VaultSession>,
    cid: String,
    expected_sha256: Option<String>,
) -> Result<IpfsCidCustodyStatus, String> {
    ipfs_verify_cid_custody_inner(&session, cid, expected_sha256).await
}

pub(crate) async fn ipfs_verify_all_pins_inner(
    session: &VaultSession,
) -> Result<IpfsAllPinsVerifyResult, String> {
    require_unlocked_vault_session(session)?;

    let client = KuboClient::new()?;
    if !client.is_alive().await {
        return Err(
            "Nó IPFS (Kubo) inativo. Não foi possível auditar os pins do repositório.".to_string(),
        );
    }
    verify_all_pins(&client).await
}

/// Executa a auditoria completa de todos os pins recursivos do repositório Kubo.
#[tauri::command]
pub async fn ipfs_verify_all_pins(
    session: State<'_, VaultSession>,
) -> Result<IpfsAllPinsVerifyResult, String> {
    ipfs_verify_all_pins_inner(&session).await
}

pub(crate) async fn ipfs_query_providers_inner(
    session: &VaultSession,
    cid: String,
) -> Result<IpfsProvidersResult, String> {
    require_unlocked_vault_session(session)?;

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

/// Consulta os peers que anunciam determinado CID na DHT.
#[tauri::command]
pub async fn ipfs_query_providers(
    session: State<'_, VaultSession>,
    cid: String,
) -> Result<IpfsProvidersResult, String> {
    ipfs_query_providers_inner(&session, cid).await
}

pub(crate) async fn ipfs_list_managed_pins_inner(
    session: &VaultSession,
) -> Result<Vec<ManagedPinRecord>, String> {
    require_unlocked_vault_session(session)?;
    list_managed_pins_async().await
}

/// Retorna a lista de conteúdos gerenciados pelo DevOS registrados no catálogo local `managed-pins.json`
/// sem bloquear worker threads do runtime Tokio (`spawn_blocking`).
#[tauri::command]
pub async fn ipfs_list_managed_pins(
    session: State<'_, VaultSession>,
) -> Result<Vec<ManagedPinRecord>, String> {
    ipfs_list_managed_pins_inner(&session).await
}

pub(crate) async fn ipfs_start_daemon_inner(
    session: &VaultSession,
) -> Result<IpfsDaemonStatus, String> {
    require_unlocked_vault_session(session)?;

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

/// Inicia o daemon Kubo pelo DevOS caso não esteja em execução.
/// Aguarda a inicialização do nó e retorna o status atualizado.
#[tauri::command]
pub async fn ipfs_start_daemon(
    session: State<'_, VaultSession>,
) -> Result<IpfsDaemonStatus, String> {
    ipfs_start_daemon_inner(&session).await
}

pub(crate) async fn ipfs_stop_daemon_inner(
    session: &VaultSession,
) -> Result<IpfsDaemonStatus, String> {
    require_unlocked_vault_session(session)?;

    let _ = DaemonManager::shutdown_if_spawned_by_devos().await;
    tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
    Ok(DaemonManager::get_status().await)
}

/// Encerra controladamente o daemon iniciado pelo DevOS.
/// Daemons externos de terceiros são protegidos contra encerramento.
#[tauri::command]
pub async fn ipfs_stop_daemon(
    session: State<'_, VaultSession>,
) -> Result<IpfsDaemonStatus, String> {
    ipfs_stop_daemon_inner(&session).await
}

pub(crate) async fn ipfs_restart_daemon_inner(
    session: &VaultSession,
) -> Result<IpfsDaemonStatus, String> {
    require_unlocked_vault_session(session)?;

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

/// Reinicia o daemon DevOS gerenciado de forma atômica sob `START_DAEMON_MUTEX`.
#[tauri::command]
pub async fn ipfs_restart_daemon(
    session: State<'_, VaultSession>,
) -> Result<IpfsDaemonStatus, String> {
    ipfs_restart_daemon_inner(&session).await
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
