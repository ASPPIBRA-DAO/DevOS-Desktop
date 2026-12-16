//! Gerenciador de catálogo de pins e proteção de custódia do DevOS.
//!
//! Controla os CIDs gerenciados pelo aplicativo em `$APP_DATA_DIR/devos/ipfs/managed-pins.json`.
//! Regras de Segurança:
//! 1. Nunca remove pins externos compartilhados sem autorização expressa (`force_external_unpin = true`).
//! 2. Gravação atômica via arquivo temporário com UUID exclusivo, `sync_all` do arquivo e do diretório pai.
//! 3. Fail-closed contra corrupção: nunca sobrescreve catálogo inválido ou ilegível; preserva quarentena única.
//! 4. Escopo composto `(cid, repo_context)` e sincronização concorrente via Mutex em memória.

use chrono::Utc;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use super::client::{KuboClient, validate_cid};
use super::daemon::DaemonManager;
use super::models::{IpfsUnpinResult, ManagedPinRecord};

static CATALOG_MUTEX: Mutex<()> = Mutex::new(());

#[cfg(test)]
static CUSTOM_CATALOG_DIR: Mutex<Option<PathBuf>> = Mutex::new(None);

/// Define um diretório customizado para o catálogo (restrito exclusivamente a testes).
#[cfg(test)]
pub(crate) fn set_custom_catalog_dir(dir: Option<PathBuf>) {
    let mut guard = CUSTOM_CATALOG_DIR.lock().unwrap_or_else(|p| p.into_inner());
    *guard = dir;
}

/// Retorna o caminho do arquivo `managed-pins.json`, propagando falhas de criação do diretório.
pub(crate) fn get_catalog_path() -> Result<PathBuf, String> {
    #[cfg(test)]
    let custom_opt = CUSTOM_CATALOG_DIR
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .clone();

    #[cfg(not(test))]
    let custom_opt: Option<PathBuf> = None;

    let base_dir = if let Some(custom) = custom_opt {
        custom
    } else if let Some(mut base) = dirs::data_dir() {
        base.push("devos");
        base.push("ipfs");
        base
    } else {
        return Err(
            "Não foi possível resolver o diretório de dados do usuário ($APP_DATA_DIR) para o catálogo de pins (fail-closed)."
                .to_string(),
        );
    };

    fs::create_dir_all(&base_dir).map_err(|e| {
        format!(
            "Falha ao criar diretório do catálogo de pins ('{}'): {e}",
            base_dir.display()
        )
    })?;

    Ok(base_dir.join("managed-pins.json"))
}

/// Preserva uma cópia única `managed-pins.json.corrupt-<timestamp>-<uuid>` gravando os
/// `corrupt_bytes` já lidos em memória com `create_new(true)` (evita colisão no mesmo segundo e `fs::copy`).
pub(crate) fn quarantine_corrupt_catalog_once(catalog_path: &Path, corrupt_bytes: &[u8]) {
    let Some(parent) = catalog_path.parent() else {
        return;
    };

    if let Ok(entries) = fs::read_dir(parent) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            if name
                .to_string_lossy()
                .starts_with("managed-pins.json.corrupt-")
                && let Ok(existing_bytes) = fs::read(entry.path())
                && existing_bytes == corrupt_bytes
            {
                return;
            }
        }
    }

    let ts = Utc::now().format("%Y%m%dT%H%M%SZ");
    let suffix = &uuid::Uuid::new_v4().simple().to_string()[..8];
    let backup_path = parent.join(format!("managed-pins.json.corrupt-{ts}-{suffix}"));
    let write_res = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&backup_path)
        .and_then(|mut file| {
            file.write_all(corrupt_bytes)?;
            file.sync_all()
        });
    if let Err(e) = write_res {
        log::error!(
            "[IPFS Pinning] Falha ao criar cópia de quarentena '{}': {e}",
            backup_path.display()
        );
    }
}

fn load_records_internal() -> Result<Vec<ManagedPinRecord>, String> {
    let path = get_catalog_path()?;

    let raw_bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => {
            return Err(format!(
                "Falha ao ler catálogo '{}' (operação bloqueada para evitar perda de dados): {e}",
                path.display()
            ));
        }
    };

    match serde_json::from_slice::<Vec<ManagedPinRecord>>(&raw_bytes) {
        Ok(records) => Ok(records),
        Err(e) => {
            quarantine_corrupt_catalog_once(&path, &raw_bytes);
            Err(format!(
                "Catálogo '{}' corrompido ou com JSON inválido (arquivo original preservado): {e}",
                path.display()
            ))
        }
    }
}

fn sync_parent_dir(parent: &Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        let dir_file = File::open(parent).map_err(|e| {
            format!(
                "Falha ao abrir diretório pai do catálogo ('{}') para fsync: {e}",
                parent.display()
            )
        })?;
        dir_file.sync_all().map_err(|e| {
            format!(
                "Falha ao sincronizar diretório pai do catálogo ('{}'): {e}",
                parent.display()
            )
        })?;
    }
    #[cfg(not(unix))]
    {
        let _ = parent;
    }
    Ok(())
}

fn save_records_internal(records: &[ManagedPinRecord]) -> Result<(), String> {
    let path = get_catalog_path()?;
    let parent = path
        .parent()
        .ok_or_else(|| "Caminho de catálogo sem diretório pai válido.".to_string())?;

    let tmp_path = parent.join(format!(".managed-pins.{}.tmp", uuid::Uuid::new_v4()));

    let json_bytes = serde_json::to_vec_pretty(records)
        .map_err(|e| format!("Falha ao serializar catálogo de pins: {e}"))?;

    let mut tmp_file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp_path)
        .map_err(|e| format!("Falha ao criar arquivo temporário exclusivo de catálogo: {e}"))?;

    let write_and_sync = (|| -> Result<(), String> {
        tmp_file
            .write_all(&json_bytes)
            .map_err(|e| format!("Falha ao gravar arquivo temporário de catálogo: {e}"))?;

        tmp_file
            .flush()
            .map_err(|e| format!("Falha ao descarregar buffer do catálogo: {e}"))?;

        tmp_file
            .sync_all()
            .map_err(|e| format!("Falha ao sincronizar catálogo no disco: {e}"))?;

        Ok(())
    })();

    drop(tmp_file);

    if let Err(e) = write_and_sync {
        let _ = fs::remove_file(&tmp_path);
        return Err(e);
    }

    if let Err(e) = fs::rename(&tmp_path, &path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Falha ao substituir catálogo atômico: {e}"));
    }

    sync_parent_dir(parent)?;
    Ok(())
}

/// Carrega a lista de pins gerenciados do disco (fail-closed em caso de corrupção ou erro de leitura).
pub fn list_managed_pins() -> Result<Vec<ManagedPinRecord>, String> {
    let _lock = CATALOG_MUTEX.lock().unwrap_or_else(|p| p.into_inner());
    load_records_internal()
}

/// Variante assíncrona não bloqueante (`spawn_blocking`) de `list_managed_pins`.
pub async fn list_managed_pins_async() -> Result<Vec<ManagedPinRecord>, String> {
    tokio::task::spawn_blocking(list_managed_pins)
        .await
        .map_err(|e| format!("Falha na tarefa de leitura do catálogo de pins: {e}"))?
}

/// Busca um registro gerenciado para o par `(cid, repo_context)`.
pub fn find_managed_pin_in_context(
    cid: &str,
    repo_context: &str,
) -> Result<Option<ManagedPinRecord>, String> {
    let _lock = CATALOG_MUTEX.lock().unwrap_or_else(|p| p.into_inner());
    let records = load_records_internal()?;
    Ok(records
        .into_iter()
        .find(|r| r.cid == cid && r.repo_context == repo_context))
}

/// Variante assíncrona não bloqueante (`spawn_blocking`) de `find_managed_pin_in_context`.
pub async fn find_managed_pin_in_context_async(
    cid: &str,
    repo_context: &str,
) -> Result<Option<ManagedPinRecord>, String> {
    let cid_owned = cid.to_string();
    let ctx_owned = repo_context.to_string();
    tokio::task::spawn_blocking(move || find_managed_pin_in_context(&cid_owned, &ctx_owned))
        .await
        .map_err(|e| format!("Falha na tarefa de consulta do catálogo de pins: {e}"))?
}

/// Verifica se um CID está registrado sob um contexto de repositório específico.
pub fn is_managed_pin_in_context(cid: &str, repo_context: &str) -> Result<bool, String> {
    Ok(find_managed_pin_in_context(cid, repo_context)?.is_some())
}

/// Variante assíncrona não bloqueante (`spawn_blocking`) de `is_managed_pin_in_context`.
pub async fn is_managed_pin_in_context_async(
    cid: &str,
    repo_context: &str,
) -> Result<bool, String> {
    Ok(find_managed_pin_in_context_async(cid, repo_context)
        .await?
        .is_some())
}

/// Verifica se um CID está registrado como conteúdo gerenciado pelo DevOS no contexto do repositório ativo.
pub async fn is_managed_pin(cid: &str) -> Result<bool, String> {
    let current_context = DaemonManager::get_repo_context().await;
    is_managed_pin_in_context_async(cid, &current_context).await
}

/// Registra um novo pin no catálogo gerenciado, indexado por `(cid, repo_context)`.
pub fn register_managed_pin(record: ManagedPinRecord) -> Result<(), String> {
    let _lock = CATALOG_MUTEX.lock().unwrap_or_else(|p| p.into_inner());
    let mut records = load_records_internal()?;

    records.retain(|r| !(r.cid == record.cid && r.repo_context == record.repo_context));
    records.push(record);

    save_records_internal(&records)
}

/// Variante assíncrona não bloqueante (`spawn_blocking`, incluindo `sync_all`) de `register_managed_pin`.
pub async fn register_managed_pin_async(record: ManagedPinRecord) -> Result<(), String> {
    tokio::task::spawn_blocking(move || register_managed_pin(record))
        .await
        .map_err(|e| format!("Falha na tarefa de gravação do catálogo de pins: {e}"))?
}

/// Remove o registro de um pin do catálogo gerenciado restrito ao `repo_context` informado.
pub fn unregister_managed_pin_in_context(cid: &str, repo_context: &str) -> Result<bool, String> {
    let _lock = CATALOG_MUTEX.lock().unwrap_or_else(|p| p.into_inner());
    let mut records = load_records_internal()?;
    let initial_len = records.len();

    records.retain(|r| !(r.cid == cid && r.repo_context == repo_context));
    let removed = records.len() < initial_len;

    if removed {
        save_records_internal(&records)?;
    }

    Ok(removed)
}

/// Variante assíncrona não bloqueante (`spawn_blocking`, incluindo `sync_all`) de `unregister_managed_pin_in_context`.
pub async fn unregister_managed_pin_in_context_async(
    cid: &str,
    repo_context: &str,
) -> Result<bool, String> {
    let cid_owned = cid.to_string();
    let ctx_owned = repo_context.to_string();
    tokio::task::spawn_blocking(move || unregister_managed_pin_in_context(&cid_owned, &ctx_owned))
        .await
        .map_err(|e| format!("Falha na tarefa de remoção no catálogo de pins: {e}"))?
}

/// Remove o registro de um pin no contexto padrão `shared_or_external`.
pub fn unregister_managed_pin(cid: &str) -> Result<bool, String> {
    unregister_managed_pin_in_context(cid, "shared_or_external")
}

/// Executa a desfixação segura de um CID com verificação estrita de compartilhamento e contexto do repositório.
pub async fn safe_unpin(
    client: &KuboClient,
    cid: &str,
    recursive: bool,
    force_external: bool,
    confirm_shared_repo: bool,
) -> Result<IpfsUnpinResult, String> {
    let valid_cid = validate_cid(cid)?;
    let is_exclusive = DaemonManager::is_exclusive_devos_repo_with_client(
        client,
        DaemonManager::get_dedicated_devos_repo_dir(),
    )
    .await;
    let current_context = DaemonManager::get_repo_context_with_client(client).await;
    let was_managed_in_context =
        is_managed_pin_in_context_async(valid_cid, &current_context).await?;
    let confirmed = confirm_shared_repo || force_external;

    if !is_exclusive {
        if !confirmed {
            if was_managed_in_context {
                return Err(format!(
                    "O nó IPFS opera em repositório compartilhado. O CID '{valid_cid}' é gerenciado pelo DevOS, mas a desfixação em nó compartilhado exige confirmação explícita (confirm_shared_repo_unpin = true) para proteger aplicações concorrentes."
                ));
            } else {
                return Err(format!(
                    "O CID '{valid_cid}' não é gerenciado pelo DevOS e o nó opera em repositório compartilhado. Remoção bloqueada sem confirmação explícita (confirm_shared_repo_unpin = true)."
                ));
            }
        }
    } else if !was_managed_in_context && !confirmed {
        return Err(format!(
            "O CID '{valid_cid}' não pertence ao contexto do repositório ativo ('{current_context}'). Remoção em repositório exclusivo requer confirmação explícita."
        ));
    }

    let _ = client.pin_rm(valid_cid, recursive).await?;

    if was_managed_in_context {
        let _ = unregister_managed_pin_in_context_async(valid_cid, &current_context)
            .await
            .map_err(|e| {
                format!(
                    "O pin '{valid_cid}' foi removido no Kubo, mas houve falha ao atualizar managed-pins.json: {e}"
                )
            })?;
    }

    Ok(IpfsUnpinResult {
        cid: valid_cid.to_string(),
        unpinned: true,
        was_managed_by_devos: was_managed_in_context,
    })
}
