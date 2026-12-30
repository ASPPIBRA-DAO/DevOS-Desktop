//! Comandos IPC da Fase 1A do Módulo de Armazenamento & Custódia (`Storage Core`).
//!
//! Registrados exclusivamente na edição **DevOS Node** (`!is_cockpit` em `lib.rs` e capability
//! `capabilities/node-storage.json`). Zero comandos stub: todos os 15 comandos abaixo executam
//! operações reais sobre `StorageRuntime` + `StorageDatabase` (SQLCipher).

use std::sync::Arc;

use tauri::{AppHandle, State};

use crate::modules::ipfs::content::register_runtime_app_data_dir;
use crate::modules::storage_manager::StorageRuntime;
use crate::modules::storage_manager::models::{
    DeleteFolderResult, EnqueuedJobResponse, JobMutationResponse, ListFilesFilter,
    LocalCatalogBackupItem, NativeImportJobResponse, PaginatedVaultFiles, QueuePauseResponse,
    RestoreLocalCatalogBackupResult, StorageJobItem, StorageRuntimeStatus, VaultFolderSummary,
};
use crate::modules::vault::VaultSession;
use crate::shared::dialog_port::TauriNativeDialog;

// ----------------------------------------------------------------------
// 1. Status do Motor Local de Custódia
// ----------------------------------------------------------------------

pub(crate) fn storage_get_status_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
) -> Result<StorageRuntimeStatus, String> {
    runtime.get_status(vault_session)
}

#[tauri::command]
pub async fn storage_get_status(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
) -> Result<StorageRuntimeStatus, String> {
    storage_get_status_inner(&runtime, &vault_session)
}

// ----------------------------------------------------------------------
// 2–4. Pastas do Catálogo (`list`, `create`, `delete`)
// ----------------------------------------------------------------------

pub(crate) async fn storage_list_folders_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    parent_id: Option<String>,
) -> Result<Vec<VaultFolderSummary>, String> {
    runtime.list_folders(vault_session, parent_id).await
}

#[tauri::command]
pub async fn storage_list_folders(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    parent_id: Option<String>,
) -> Result<Vec<VaultFolderSummary>, String> {
    storage_list_folders_inner(&runtime, &vault_session, parent_id).await
}

pub(crate) fn storage_create_folder_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    name: String,
    parent_id: Option<String>,
) -> Result<VaultFolderSummary, String> {
    runtime.create_folder(vault_session, name, parent_id)
}

#[tauri::command]
pub async fn storage_create_folder(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    name: String,
    parent_id: Option<String>,
) -> Result<VaultFolderSummary, String> {
    storage_create_folder_inner(&runtime, &vault_session, name, parent_id)
}

pub(crate) fn storage_delete_folder_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    folder_id: String,
    recursive_to_trash: bool,
) -> Result<DeleteFolderResult, String> {
    runtime.delete_folder(vault_session, folder_id, recursive_to_trash)
}

#[tauri::command]
pub async fn storage_delete_folder(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    folder_id: String,
    recursive_to_trash: bool,
) -> Result<DeleteFolderResult, String> {
    storage_delete_folder_inner(&runtime, &vault_session, folder_id, recursive_to_trash)
}

// ----------------------------------------------------------------------
// 5. Listagem Paginada de Arquivos (`limit <= 200`)
// ----------------------------------------------------------------------

pub(crate) async fn storage_list_files_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    filter: ListFilesFilter,
) -> Result<PaginatedVaultFiles, String> {
    runtime.list_files(vault_session, filter).await
}

#[tauri::command]
pub async fn storage_list_files(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    folder_id: Option<String>,
    category: Option<String>,
    query: Option<String>,
    date_from_utc: Option<String>,
    date_to_utc: Option<String>,
    include_trashed: Option<bool>,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<PaginatedVaultFiles, String> {
    let filter = ListFilesFilter {
        folder_id,
        category,
        query,
        date_from_utc,
        date_to_utc,
        include_trashed,
        limit,
        offset,
    };
    storage_list_files_inner(&runtime, &vault_session, filter).await
}

// ----------------------------------------------------------------------
// 6–7. Importação Nativa (via `DialogPort`, zero paths livres vindos da WebView)
// ----------------------------------------------------------------------

#[tauri::command]
pub async fn storage_import_files_native(
    app: AppHandle,
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    folder_id: String,
) -> Result<NativeImportJobResponse, String> {
    use tauri::Manager;
    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let dialog = TauriNativeDialog::new(app);
    runtime
        .import_files_with_dialog(Arc::new((*vault_session).clone()), &dialog, folder_id)
        .await
}

#[tauri::command]
pub async fn storage_import_new_version_native(
    app: AppHandle,
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_id: String,
) -> Result<NativeImportJobResponse, String> {
    use tauri::Manager;
    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let dialog = TauriNativeDialog::new(app);
    runtime
        .import_new_version_with_dialog(Arc::new((*vault_session).clone()), &dialog, file_id)
        .await
}

// ----------------------------------------------------------------------
// 8–9. Backups Locais Autenticados do Catálogo SQLCipher (`list` & `restore`)
// ----------------------------------------------------------------------

pub(crate) fn storage_list_local_catalog_backups_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
) -> Result<Vec<LocalCatalogBackupItem>, String> {
    runtime.list_local_catalog_backups(vault_session)
}

#[tauri::command]
pub async fn storage_list_local_catalog_backups(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
) -> Result<Vec<LocalCatalogBackupItem>, String> {
    storage_list_local_catalog_backups_inner(&runtime, &vault_session)
}

pub(crate) async fn storage_restore_local_catalog_backup_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    backup_id: String,
) -> Result<RestoreLocalCatalogBackupResult, String> {
    runtime
        .restore_local_catalog_backup(vault_session, backup_id)
        .await
}

#[tauri::command]
pub async fn storage_restore_local_catalog_backup(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    backup_id: String,
) -> Result<RestoreLocalCatalogBackupResult, String> {
    storage_restore_local_catalog_backup_inner(&runtime, &vault_session, backup_id).await
}

// ----------------------------------------------------------------------
// 10–14. Controle da Fila Cooperativa de Jobs
// ----------------------------------------------------------------------

pub(crate) async fn storage_list_jobs_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    active_only: Option<bool>,
) -> Result<Vec<StorageJobItem>, String> {
    runtime
        .list_jobs(vault_session, active_only.unwrap_or(false))
        .await
}

#[tauri::command]
pub async fn storage_list_jobs(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    active_only: Option<bool>,
) -> Result<Vec<StorageJobItem>, String> {
    storage_list_jobs_inner(&runtime, &vault_session, active_only).await
}

pub(crate) fn storage_pause_queue_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
) -> Result<QueuePauseResponse, String> {
    runtime.pause_queue(vault_session)
}

#[tauri::command]
pub async fn storage_pause_queue(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
) -> Result<QueuePauseResponse, String> {
    storage_pause_queue_inner(&runtime, &vault_session)
}

pub(crate) fn storage_resume_queue_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
) -> Result<QueuePauseResponse, String> {
    runtime.resume_queue(Arc::new(vault_session.clone()))
}

#[tauri::command]
pub async fn storage_resume_queue(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
) -> Result<QueuePauseResponse, String> {
    storage_resume_queue_inner(&runtime, &vault_session)
}

pub(crate) fn storage_cancel_job_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    job_id: String,
) -> Result<JobMutationResponse, String> {
    runtime.cancel_job(vault_session, job_id)
}

#[tauri::command]
pub async fn storage_cancel_job(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    job_id: String,
) -> Result<JobMutationResponse, String> {
    storage_cancel_job_inner(&runtime, &vault_session, job_id)
}

pub(crate) fn storage_retry_job_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    job_id: String,
) -> Result<JobMutationResponse, String> {
    runtime.retry_job(Arc::new(vault_session.clone()), job_id)
}

#[tauri::command]
pub async fn storage_retry_job(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    job_id: String,
) -> Result<JobMutationResponse, String> {
    storage_retry_job_inner(&runtime, &vault_session, job_id)
}

// ----------------------------------------------------------------------
// 15. Verificação de Integridade Local (`local` funcional; `remote`/`all` recusa limpa se não configurado)
// ----------------------------------------------------------------------

pub(crate) fn storage_verify_integrity_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    scope: String,
) -> Result<EnqueuedJobResponse, String> {
    runtime.verify_integrity(Arc::new(vault_session.clone()), scope)
}

#[tauri::command]
pub async fn storage_verify_integrity(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    scope: String,
) -> Result<EnqueuedJobResponse, String> {
    storage_verify_integrity_inner(&runtime, &vault_session, scope)
}
