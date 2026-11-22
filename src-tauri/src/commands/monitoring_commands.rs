use std::sync::Arc;

use serde::Deserialize;
use tokio::sync::Semaphore;

use crate::modules::monitoring::rpc_client::{EvmRpcClient, WalletBalanceReport};

/// Quantidade máxima de carteiras aceitas em um único lote de consulta RPC.
pub const MAX_BALANCE_BATCH: usize = 64;
/// Limite de consultas RPC simultâneas em voo para evitar exaustão de recursos.
const MAX_CONCURRENT_RPC: usize = 8;

#[derive(Debug, Deserialize)]
pub struct WalletBalanceQuery {
    pub address: String,
    pub network: String,
    pub token_symbol: Option<String>,
}

#[tauri::command]
pub async fn fetch_wallet_balance(
    address: String,
    network: String,
    token_symbol: Option<String>,
) -> Result<WalletBalanceReport, String> {
    Ok(EvmRpcClient::fetch_balance(&address, &network, token_symbol.as_deref()).await)
}

#[tauri::command]
pub async fn batch_fetch_wallet_balances(
    wallets: Vec<WalletBalanceQuery>,
) -> Result<Vec<WalletBalanceReport>, String> {
    if wallets.is_empty() {
        return Ok(Vec::new());
    }

    if wallets.len() > MAX_BALANCE_BATCH {
        return Err(format!(
            "MONITORING_ERR_BATCH_LIMIT: quantidade máxima de consultas por lote é {MAX_BALANCE_BATCH}."
        ));
    }

    let semaphore = Arc::new(Semaphore::new(MAX_CONCURRENT_RPC));
    let mut tasks = Vec::with_capacity(wallets.len());

    for q in wallets {
        let permit = Arc::clone(&semaphore)
            .acquire_owned()
            .await
            .map_err(|_| "MONITORING_ERR_SEMAPHORE: falha ao adquirir permissão de consulta RPC.".to_string())?;

        tasks.push(tokio::spawn(async move {
            let _permit = permit;
            EvmRpcClient::fetch_balance(&q.address, &q.network, q.token_symbol.as_deref()).await
        }));
    }

    let mut reports = Vec::with_capacity(tasks.len());
    for task in tasks {
        let report = task
            .await
            .map_err(|_| "MONITORING_ERR_TASK: falha interna durante consulta RPC em lote.".to_string())?;
        reports.push(report);
    }

    Ok(reports)
}
