//! Endpoints IPC Tauri do Módulo IPFS e Infraestrutura DePIN.
//!
//! Fornece comandos nativos expostos à camada de apresentação:
//! - `get_ipfs_daemon_status`: Diagnóstico em tempo real do daemon Kubo local.
//! - `execute_storage_proof`: Stub determinístico demonstrativo (v1) do desafio DePIN (ADR-012).
//! - Comandos `ipfs_*`: Upload/download em streaming com fronteira de caminho fail-closed,
//!   pinning/unpinning seguro, auditoria de integridade/custódia/disponibilidade e ciclo de vida do daemon.

use crate::modules::ipfs::client::validate_cid;
use crate::modules::ipfs::content::{
    register_runtime_app_data_dir, upload_open_managed_plain_file, validate_and_normalize_sha256,
    validate_user_file_path,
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
use crate::modules::storage_manager::StorageRuntime;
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

pub(crate) async fn ipfs_publish_public_with_dialog_and_storage_inner(
    session: &VaultSession,
    storage_runtime: Option<&StorageRuntime>,
    dialog: &dyn DialogPort,
    client: &KuboClient,
    file_id: Option<String>,
    pin: bool,
) -> Result<IpfsPublishPublicResponse, String> {
    require_unlocked_vault_session(session)?;

    // Caminho B (Fase 1B): publicação pública explícita de item `PLAIN_MANAGED` do catálogo SQLCipher
    if let Some(raw_id) = file_id
        && !raw_id.trim().is_empty()
    {
        let clean_file_id = raw_id.trim().to_string();
        let rt = storage_runtime.ok_or_else(|| {
            "Publicação pública por fileId está disponível exclusivamente na edição DevOS Node."
                .to_string()
        })?;
        let candidate = rt
            .resolve_catalog_publish_candidate(session, clean_file_id)
            .await?;

        if candidate.local_state != "VERIFIED" {
            return Err(format!(
                "STORAGE_ERR_VALIDATION: O objeto selecionado está em estado '{}' e não pode ser publicado.",
                candidate.local_state
            ));
        }

        if candidate.protection_state == "ENCRYPTED" {
            let wrapped_fek = candidate
                .wrapped_fek_aead
                .as_deref()
                .ok_or_else(|| {
                    "STORAGE_ERR_CRYPTO: wrapped_fek_aead ausente para publicação pública decifrada."
                        .to_string()
                })?
                .to_string();
            let enc_root = rt.storage_db().store_dir().join("encrypted");
            let rel_path = candidate.blob_rel_path.clone();
            if rel_path.contains("..") || rel_path.starts_with('/') || rel_path.starts_with('\\') {
                return Err(
                    "STORAGE_ERR_SECURITY: Caminho relativo inválido para blob criptografado."
                        .to_string(),
                );
            }
            let enc_path = rt.storage_db().store_dir().join(&rel_path);
            if !enc_path.starts_with(&enc_root) {
                return Err(
                    "STORAGE_ERR_SECURITY: Blob criptografado fora de store/encrypted/ recusado."
                        .to_string(),
                );
            }

            let lease = rt.session().acquire_key_lease(session)?;
            let storage_key = zeroize::Zeroizing::new(*lease.storage_key());
            drop(lease);
            let fek = crate::modules::storage_manager::stream_crypto::unwrap_fek_with_storage_key(
                &storage_key,
                &candidate.object_id,
                &wrapped_fek,
            )
            .map_err(|e| e.to_string())?;

            // PASSO 1 OBRIGATÓRIO: dry-run GCM integral sobre 100% dos blocos ANTES de abrir HTTP ao Kubo!
            let dry_run_path = enc_path.clone();
            let dry_run_obj_id = candidate.object_id.clone();
            let dry_run_size = candidate.plaintext_size_bytes;
            let dry_run_sha = candidate.plaintext_sha256.clone();
            let dry_run_fek = zeroize::Zeroizing::new(*fek);
            tokio::task::spawn_blocking(move || {
                crate::modules::storage_manager::stream_crypto::verify_full_devosenc_dry_run(
                    &dry_run_path,
                    &dry_run_obj_id,
                    dry_run_size,
                    &dry_run_sha,
                    &dry_run_fek,
                    None,
                )
                .map_err(|e| e.to_string())
            })
            .await
            .map_err(|e| format!("Falha na tarefa de verificação GCM dry-run: {e}"))??;

            let warning_msg = format!(
                "ATENÇÃO — PUBLICAÇÃO PÚBLICA E IRREVERSÍVEL DE ARQUIVO CRIPTOGRAFADO\n\nArquivo: {}\nTamanho em claro: {} bytes\n\nEste item está PROTEGIDO (.devosenc), mas será DECIFRADO EM MEMÓRIA e enviado SEM CRIPTOGRAFIA à rede pública IPFS. Qualquer nó com o CID poderá replicá-lo permanentemente, e desfixá-lo depois NÃO apaga cópias de terceiros. Confirma a publicação pública?",
                candidate.display_name, candidate.plaintext_size_bytes
            );
            let confirmed = dialog
                .confirm_warning(
                    "Confirmar Publicação Pública de Arquivo Criptografado",
                    &warning_msg,
                    "Decifrar e Publicar Publicamente",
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

            // Streaming decifrado em RAM via tokio::io::duplex (ZERO arquivo temporário em claro no disco!)
            let (duplex_writer, duplex_reader) = tokio::io::duplex(256 * 1024);
            let stream_path = enc_path;
            let stream_obj_id = candidate.object_id.clone();
            let stream_size = candidate.plaintext_size_bytes;
            let stream_sha = candidate.plaintext_sha256.clone();
            let stream_fek = zeroize::Zeroizing::new(*fek);

            let producer_handle = tokio::task::spawn_blocking(move || -> Result<(), String> {
                use tokio::io::AsyncWriteExt;
                let mut async_writer = duplex_writer;
                let rt_handle = tokio::runtime::Handle::current();
                crate::modules::storage_manager::stream_crypto::verify_full_devosenc_dry_run(
                    &stream_path,
                    &stream_obj_id,
                    stream_size,
                    &stream_sha,
                    &stream_fek,
                    Some(&mut |chunk| {
                        rt_handle
                            .block_on(async_writer.write_all(chunk))
                            .map_err(|e| {
                                crate::modules::storage_manager::stream_crypto::StorageCryptoError::Io(
                                    format!("Canal de streaming fechado durante envio ao Kubo: {e}"),
                                )
                            })
                    }),
                )
                .map_err(|e| e.to_string())?;
                rt_handle
                    .block_on(async_writer.shutdown())
                    .map_err(|e| format!("Falha ao encerrar canal de streaming decifrado: {e}"))?;
                Ok(())
            });

            let upload_res = crate::modules::ipfs::content::upload_decrypted_async_reader_to_kubo(
                client,
                duplex_reader,
                candidate.display_name.clone(),
                &candidate.plaintext_sha256,
                pin,
            )
            .await;

            let producer_res = producer_handle
                .await
                .map_err(|e| format!("Falha na tarefa produtora de decifragem: {e}"))?;

            let uploaded = match (upload_res, producer_res) {
                (Ok(up), Ok(())) => up,
                (Err(err), _) | (_, Err(err)) => {
                    if DaemonManager::is_exclusive_devos_repo().await {
                        let _ = client.repo_gc().await;
                    }
                    return Err(err);
                }
            };

            let now_utc = Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
            let repo_ctx = DaemonManager::get_repo_context_with_client(client).await;
            let pin_type = if uploaded.pinned {
                "recursive"
            } else {
                "direct"
            };
            let _ = rt.record_public_publication(
                session,
                &uploaded.name,
                &uploaded.cid,
                &repo_ctx,
                pin_type,
                &uploaded.sha256_checksum,
                uploaded.size_bytes,
                "user_publish",
                &now_utc,
            );

            return Ok(IpfsPublishPublicResponse {
                cancelled: false,
                publication: Some(PublicPublicationRecord {
                    cid: uploaded.cid,
                    name: uploaded.name,
                    size_bytes: uploaded.size_bytes,
                    sha256_checksum: uploaded.sha256_checksum,
                    pinned: uploaded.pinned,
                    published_at_utc: now_utc,
                }),
            });
        }

        if candidate.protection_state != "PLAIN_MANAGED" {
            return Err(format!(
                "STORAGE_ERR_VALIDATION: Estado de proteção '{}' incompatível com publicação pública na Fase 1B.",
                candidate.protection_state
            ));
        }

        let managed_root = rt.storage_db().store_dir().join("managed");
        let rel_path = candidate.blob_rel_path.clone();
        if rel_path.contains("..") || rel_path.starts_with('/') || rel_path.starts_with('\\') {
            return Err(
                "STORAGE_ERR_SECURITY: Caminho relativo inválido para blob gerenciado.".to_string(),
            );
        }
        let blob_path = rt.storage_db().store_dir().join(&rel_path);
        if !blob_path.starts_with(&managed_root) {
            return Err(
                "STORAGE_ERR_SECURITY: Blob gerenciado fora de store/managed/ recusado."
                    .to_string(),
            );
        }

        let warning_msg = format!(
            "ATENÇÃO — PUBLICAÇÃO PÚBLICA E IRREVERSÍVEL NO IPFS (CATÁLOGO LOCAL)\n\nArquivo: {}\nTamanho: {} bytes\n\nEste item está em estado PLAIN_MANAGED (sem criptografia) e será enviado à rede pública IPFS. Qualquer nó com o CID poderá replicá-lo permanentemente, e desfixá-lo depois NÃO apaga cópias de terceiros. Confirma a publicação pública?",
            candidate.display_name, candidate.plaintext_size_bytes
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

        let opened_file = tokio::task::spawn_blocking(move || -> Result<std::fs::File, String> {
            let meta = std::fs::symlink_metadata(&blob_path)
                .map_err(|e| format!("Falha ao inspecionar blob gerenciado: {e}"))?;
            if !meta.file_type().is_file() {
                return Err(
                    "STORAGE_ERR_SECURITY: Blob gerenciado não pode ser link simbólico ou arquivo especial."
                        .to_string(),
                );
            }
            let f = std::fs::OpenOptions::new()
                .read(true)
                .open(&blob_path)
                .map_err(|e| format!("Falha ao abrir blob gerenciado: {e}"))?;
            Ok(f)
        })
        .await
        .map_err(|e| format!("Falha ao validar blob gerenciado: {e}"))??;

        let uploaded = upload_open_managed_plain_file(
            client,
            opened_file,
            candidate.display_name,
            &candidate.plaintext_sha256,
            pin,
        )
        .await?;

        let now_utc = Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let repo_ctx = DaemonManager::get_repo_context_with_client(client).await;
        let pin_type = if uploaded.pinned {
            "recursive"
        } else {
            "direct"
        };
        let _ = rt.record_public_publication(
            session,
            &uploaded.name,
            &uploaded.cid,
            &repo_ctx,
            pin_type,
            &uploaded.sha256_checksum,
            uploaded.size_bytes,
            "user_publish",
            &now_utc,
        );

        return Ok(IpfsPublishPublicResponse {
            cancelled: false,
            publication: Some(PublicPublicationRecord {
                cid: uploaded.cid,
                name: uploaded.name,
                size_bytes: uploaded.size_bytes,
                sha256_checksum: uploaded.sha256_checksum,
                pinned: uploaded.pinned,
                published_at_utc: now_utc,
            }),
        });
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

/// Wrapper retrocompatível para testes existentes do Caminho A.
#[cfg(test)]
pub(crate) async fn ipfs_publish_public_with_dialog_inner(
    session: &VaultSession,
    dialog: &dyn DialogPort,
    client: &KuboClient,
    file_id: Option<String>,
    pin: bool,
) -> Result<IpfsPublishPublicResponse, String> {
    ipfs_publish_public_with_dialog_and_storage_inner(session, None, dialog, client, file_id, pin)
        .await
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
    let storage_rt = app.try_state::<StorageRuntime>();
    let dialog = TauriNativeDialog::new(app.clone());
    let client = KuboClient::new()?;
    ipfs_publish_public_with_dialog_and_storage_inner(
        &session,
        storage_rt.as_deref(),
        &dialog,
        &client,
        file_id,
        pin.unwrap_or(true),
    )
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

/// Normaliza um CID (v0 `Qm...` ou v1 `bafy...`) para sua forma canônica CIDv1 (multihash idêntico).
/// Permite bloquear em modo *fail-closed* tentativas de despinar um CIDv0 equivalente a um CIDv1 sob custódia.
pub(crate) fn canonicalize_cid_v1(raw_cid: &str) -> Result<String, String> {
    use std::str::FromStr;
    let parsed = cid::Cid::from_str(raw_cid.trim())
        .map_err(|_| "CID inválido para normalização canônica CIDv0↔v1.".to_string())?;
    if parsed.version() == cid::Version::V0 {
        let v1 = cid::Cid::new_v1(parsed.codec(), *parsed.hash());
        Ok(v1.to_string())
    } else {
        Ok(parsed.to_string())
    }
}

/// Verifica se `target_cid` (ou sua forma equivalente CIDv0 ↔ CIDv1) está protegido em
/// `sync_replicas` ou `remote_snapshots` do `StorageDatabase` (modo *fail-closed*).
pub(crate) fn ensure_cid_not_under_storage_custody(
    storage_runtime: &StorageRuntime,
    target_cid: &str,
) -> Result<(), String> {
    let target_v1 = canonicalize_cid_v1(target_cid)?;
    let target_raw = target_cid.trim().to_string();

    let protected_hit = storage_runtime.storage_db().with_writer(|conn| {
        let mut st_sr = conn
            .prepare(
                "SELECT cid_canonical_v1 FROM sync_replicas
                 WHERE cid_canonical_v1 IS NOT NULL
                   AND replica_state NOT IN ('LOCAL_ONLY', 'FAILED')",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let sr_rows = st_sr
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for row in sr_rows {
            let stored = row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let stored_norm = canonicalize_cid_v1(&stored).unwrap_or_else(|_| stored.clone());
            if stored == target_raw || stored_norm == target_v1 {
                return Ok(Some("sync_replicas"));
            }
        }

        let mut st_rs = conn
            .prepare(
                "SELECT cid_canonical_v1 FROM remote_snapshots
                 WHERE cid_canonical_v1 IS NOT NULL
                   AND retention_state IN ('ACTIVE', 'RETAINED', 'EXPIRED_PENDING_DELETE')",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rs_rows = st_rs
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        for row in rs_rows {
            let stored = row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let stored_norm = canonicalize_cid_v1(&stored).unwrap_or_else(|_| stored.clone());
            if stored == target_raw || stored_norm == target_v1 {
                return Ok(Some("remote_snapshots"));
            }
        }
        Ok(None)
    })?;

    if let Some(table) = protected_hit {
        return Err(format!(
            "STORAGE_ERR_CUSTODY_LOCKED: Desfixação bloqueada (fail-closed) — o CID (ou sua forma equivalente CIDv0↔v1) está sob custódia ativa/retida em '{table}'."
        ));
    }
    Ok(())
}

pub(crate) async fn ipfs_unpin_cid_with_dialog_and_storage_inner(
    session: &VaultSession,
    storage_runtime: Option<&StorageRuntime>,
    dialog: &dyn DialogPort,
    client: &KuboClient,
    request: IpfsUnpinRequest,
) -> Result<IpfsUnpinNativeResponse, String> {
    require_unlocked_vault_session(session)?;

    let valid_cid = validate_cid(request.cid.trim())?.to_string();

    // No DevOS Node (`StorageRuntime` presente), aplica trava fail-closed CIDv0↔v1 ANTES de abrir o modal!
    if let Some(rt) = storage_runtime {
        ensure_cid_not_under_storage_custody(rt, &valid_cid)?;
    }

    let prompt = format!(
        "Deseja remover a fixação local (unpin) do CID '{valid_cid}' no repositório Kubo?\n\nNota: desfixar libera a retenção local para o futuro Garbage Collector, mas não apaga cópias já replicadas em outros nós IPFS."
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
        &valid_cid,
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

#[cfg(test)]
pub(crate) async fn ipfs_unpin_cid_with_dialog_inner(
    session: &VaultSession,
    dialog: &dyn DialogPort,
    client: &KuboClient,
    request: IpfsUnpinRequest,
) -> Result<IpfsUnpinNativeResponse, String> {
    ipfs_unpin_cid_with_dialog_and_storage_inner(session, None, dialog, client, request).await
}

/// Remove a fixação de um CID após confirmação modal nativa com trava fail-closed CIDv0↔v1 no DevOS Node.
#[tauri::command]
pub async fn ipfs_unpin_cid(
    app: AppHandle,
    session: State<'_, VaultSession>,
    request: IpfsUnpinRequest,
) -> Result<IpfsUnpinNativeResponse, String> {
    let storage_rt = app.try_state::<StorageRuntime>();
    let dialog = TauriNativeDialog::new(app.clone());
    let client = KuboClient::new()?;
    ipfs_unpin_cid_with_dialog_and_storage_inner(
        &session,
        storage_rt.as_deref(),
        &dialog,
        &client,
        request,
    )
    .await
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

pub(crate) async fn ipfs_list_managed_pins_with_storage_inner(
    session: &VaultSession,
    storage_runtime: Option<&StorageRuntime>,
) -> Result<Vec<ManagedPinRecord>, String> {
    require_unlocked_vault_session(session)?;

    // No DevOS Node (`StorageRuntime` presente e desbloqueado), lê de `public_publications` (SQLCipher)
    // após migração idempotente de `managed-pins.json`. No DevOS Cockpit, fallback transparente.
    if let Some(rt) = storage_runtime
        && rt.session().is_unlocked(session)
        && rt.storage_db().is_open()
    {
        if let Ok(legacy) = list_managed_pins_async().await
            && !legacy.is_empty()
        {
            let _ = rt.migrate_legacy_managed_pins_now(session, &legacy);
        }
        if let Ok(pubs) = rt.list_public_publications(session).await {
            return Ok(pubs
                .into_iter()
                .map(|p| ManagedPinRecord {
                    cid: p.cid,
                    name: p.display_name,
                    original_sha256: format!("0x{}", p.plaintext_sha256),
                    size_bytes: p.size_bytes,
                    pinned_at_utc: p.published_utc,
                    pin_type: p.pin_type,
                    origin: p.origin,
                    repo_context: p.repo_context,
                })
                .collect());
        }
    }

    list_managed_pins_async().await
}

#[cfg(test)]
pub(crate) async fn ipfs_list_managed_pins_inner(
    session: &VaultSession,
) -> Result<Vec<ManagedPinRecord>, String> {
    ipfs_list_managed_pins_with_storage_inner(session, None).await
}

/// Retorna a lista de conteúdos gerenciados pelo DevOS:
/// - **DevOS Node:** lê `public_publications` em `storage.sqlite` (após migração idempotente de `managed-pins.json`);
/// - **DevOS Cockpit:** fallback transparente para `managed-pins.json` via `app.try_state::<StorageRuntime>()`.
#[tauri::command]
pub async fn ipfs_list_managed_pins(
    app: AppHandle,
    session: State<'_, VaultSession>,
) -> Result<Vec<ManagedPinRecord>, String> {
    let storage_rt = app.try_state::<StorageRuntime>();
    ipfs_list_managed_pins_with_storage_inner(&session, storage_rt.as_deref()).await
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
