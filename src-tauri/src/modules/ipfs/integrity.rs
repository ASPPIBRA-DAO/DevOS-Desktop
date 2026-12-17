//! Módulo de auditoria de integridade, custódia e disponibilidade de CIDs.
//!
//! Consolida a matriz dos três indicadores independentes do DevOS:
//! 1. Integridade: `PENDING` | `CONFIRMED` | `FAILED` (SHA-256 original == SHA-256 recuperado via `/cat?offline=true` sem teto total).
//! 2. Custódia Local: `NOT_PINNED` | `DIRECT_PIN` | `RECURSIVE_PIN` | `INDIRECT_PIN` | `INCOMPLETE_PIN`
//!    (tipo de pin em `/pin/ls` + completude da DAG local em `/refs?arg=<cid>&recursive=true&offline=true`).
//! 3. Disponibilidade Descentralizada: `UNVERIFIED` | `PROVIDERS_FOUND` | `RECOVERY_CONFIRMED` (reservada) | `UNAVAILABLE` | `LOOKUP_FAILED`.

use sha2::{Digest, Sha256};

use super::client::{KuboClient, validate_cid};
use super::content::validate_and_normalize_sha256;
use super::daemon::DaemonManager;
use super::models::{
    AvailabilityState, CustodyState, IntegrityState, IpfsAllPinsVerifyResult, IpfsCidCustodyStatus,
    IpfsPinType,
};
use super::pinning::find_managed_pin_in_context_async;

/// Executa a auditoria completa e independente de custódia, integridade e disponibilidade para um CID específico.
pub async fn verify_cid_custody(
    client: &KuboClient,
    cid: &str,
    expected_sha256: Option<String>,
) -> Result<IpfsCidCustodyStatus, String> {
    let valid_cid = validate_cid(cid)?;
    let normalized_explicit_sha = match expected_sha256 {
        Some(ref raw_sha) => Some(validate_and_normalize_sha256(raw_sha)?),
        None => None,
    };

    // 1. Identificar se o CID é gerenciado pelo DevOS no contexto ativo e buscar checksum original registrado
    let current_context = DaemonManager::get_repo_context_with_client(client).await;
    let managed_record = find_managed_pin_in_context_async(valid_cid, &current_context).await?;
    let is_managed = managed_record.is_some();
    let registered_sha256 = match managed_record {
        Some(r) => match validate_and_normalize_sha256(&r.original_sha256) {
            Ok(norm) => Some(norm),
            Err(e) => {
                if normalized_explicit_sha.is_some() {
                    log::warn!(
                        "[IPFS Integrity] Registro legado/corrompido de original_sha256 para '{valid_cid}' ignorado por haver expected_sha256 explícito: {e}"
                    );
                    None
                } else {
                    return Err(e);
                }
            }
        },
        None => None,
    };

    let target_expected_sha256 = normalized_explicit_sha.or(registered_sha256);

    // 2. Consulta de pin local (/api/v0/pin/ls?arg=<cid>&type=all).
    // Falhas de transporte ou RPC propagam Err (jamais mascaradas como NotPinned).
    let pin_type = client.pin_ls(valid_cid).await?;
    let mut custody = match pin_type {
        Some(IpfsPinType::Direct) => CustodyState::DirectPin,
        Some(IpfsPinType::Recursive) => CustodyState::RecursivePin,
        Some(IpfsPinType::Indirect) => CustodyState::IndirectPin,
        None => CustodyState::NotPinned,
    };

    // 3. Verificação de custódia física da DAG local (/api/v0/refs?arg=<cid>&recursive=true&offline=true).
    // Funciona uniformemente para arquivos vazios (0 bytes), arquivos multi-bloco e diretórios UnixFS.
    let dag_present_locally = client.verify_dag_refs_offline(valid_cid).await?;
    if !dag_present_locally
        && matches!(
            custody,
            CustodyState::DirectPin | CustodyState::RecursivePin | CustodyState::IndirectPin
        )
    {
        custody = CustodyState::IncompletePin;
    }

    // 4. Leitura offline opcional (/api/v0/cat?arg=<cid>&offline=true, sem teto total, apenas timeout de inatividade)
    // dedicada exclusivamente ao cálculo do SHA-256 de integridade quando os blocos locais estão presentes.
    let mut recovered_sha256 = None;
    let mut cat_non_dir_failed = false;
    if dag_present_locally {
        let mut hasher = Sha256::new();
        match client.cat_to_sink(valid_cid, true, &mut hasher).await {
            Ok(_bytes) => {
                // Inclui Ok(0) como recuperação válida de arquivo vazio (0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855)
                let digest = hasher.finalize();
                recovered_sha256 = Some(format!("0x{}", hex::encode(digest)));
            }
            Err(cat_err) => {
                let lower = cat_err.to_ascii_lowercase();
                if !lower.contains("is a directory") {
                    cat_non_dir_failed = true;
                    log::warn!(
                        "[IPFS Integrity] Leitura offline /cat falhou para {valid_cid} após /refs positivo: {cat_err}"
                    );
                }
            }
        }
    }

    // 5. Avaliação do Indicador 1: Integridade
    let integrity = match (&recovered_sha256, &target_expected_sha256) {
        (Some(rec), Some(exp)) => {
            if rec == exp {
                IntegrityState::Confirmed
            } else {
                IntegrityState::Failed
            }
        }
        (None, Some(_)) if cat_non_dir_failed => IntegrityState::Failed,
        _ => IntegrityState::Pending,
    };

    // 6. Consulta de disponibilidade na rede (/api/v0/routing/findprovs).
    // Unavailable só é emitido quando a busca concluiu sem timeout e recebeu respostas reais de pares da DHT sem nenhum provedor;
    // timeout, ausência de peers ou apenas QueryError resultam em Unverified; falha de transporte/RPC resulta em LookupFailed.
    let (availability, providers_count) = match client
        .routing_findprovs_detailed(valid_cid, 5)
        .await
    {
        Ok(outcome) => {
            let count = outcome.providers.len() as u32;
            if count > 0 {
                (AvailabilityState::ProvidersFound, count)
            } else if !outcome.timed_out
                && outcome.peer_responses_count > 0
                && outcome.query_errors_count == 0
            {
                (AvailabilityState::Unavailable, 0)
            } else {
                (AvailabilityState::Unverified, 0)
            }
        }
        Err(e) => {
            log::warn!(
                "[IPFS Integrity] Falha de transporte/RPC ao consultar provedores na DHT para {valid_cid}: {e}"
            );
            (AvailabilityState::LookupFailed, 0)
        }
    };

    Ok(IpfsCidCustodyStatus {
        cid: valid_cid.to_string(),
        integrity,
        custody,
        availability,
        original_sha256: target_expected_sha256,
        recovered_sha256,
        providers_count,
        is_managed_by_devos: is_managed,
    })
}

/// Executa a auditoria de integridade de todos os pins recursivos do repositório local.
pub async fn verify_all_pins(client: &KuboClient) -> Result<IpfsAllPinsVerifyResult, String> {
    client.pin_verify(true).await
}
