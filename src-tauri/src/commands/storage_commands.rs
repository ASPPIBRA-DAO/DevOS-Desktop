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
    DeleteFolderResult, DeleteOldVersionsResult, EnqueuedJobResponse, ExportDvbackupResult,
    FileVersionItem, JobMutationResponse, ListFilesFilter, LocalCatalogBackupItem, MoveItemsResult,
    NativeExportFileResponse, NativeImportJobResponse, PaginatedVaultFiles, PublicPublicationItem,
    PurgeTrashResult, QueuePauseResponse, RenameItemResult, RestoreFromLocalBackupResult,
    RestoreFromTrashResult, RestoreLocalCatalogBackupResult, RestoreTargetPolicy,
    RootSelectionResponse, ScanRootsResult, StorageActivitySeries, StorageJobItem, StorageOverview,
    StoragePreviewDescriptor, StorageRuntimeStatus, ToggleFavoriteResult, TrashFilesResult,
    VaultFolderSummary,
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

// ----------------------------------------------------------------------
// 16–26. Comandos IPC Reais da Fase 1B (Paridade 1:1 — Total 26 no Node)
// ----------------------------------------------------------------------

pub(crate) async fn storage_get_overview_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
) -> Result<StorageOverview, String> {
    runtime.get_overview(vault_session).await
}

#[tauri::command]
pub async fn storage_get_overview(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
) -> Result<StorageOverview, String> {
    storage_get_overview_inner(&runtime, &vault_session).await
}

pub(crate) async fn storage_get_activity_series_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    period: String,
) -> Result<StorageActivitySeries, String> {
    runtime.get_activity_series(vault_session, period).await
}

#[tauri::command]
pub async fn storage_get_activity_series(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    period: String,
) -> Result<StorageActivitySeries, String> {
    storage_get_activity_series_inner(&runtime, &vault_session, period).await
}

#[tauri::command]
pub async fn storage_pick_roots_native(
    app: AppHandle,
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
) -> Result<RootSelectionResponse, String> {
    use tauri::Manager;
    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let dialog = TauriNativeDialog::new(app);
    runtime
        .pick_roots_with_dialog(&vault_session, &dialog)
        .await
}

pub(crate) async fn storage_scan_roots_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    max_depth: Option<u32>,
) -> Result<ScanRootsResult, String> {
    runtime.scan_roots(vault_session, max_depth).await
}

#[tauri::command]
pub async fn storage_scan_roots(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    max_depth: Option<u32>,
) -> Result<ScanRootsResult, String> {
    storage_scan_roots_inner(&runtime, &vault_session, max_depth).await
}

pub(crate) fn storage_import_discovered_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    folder_id: String,
    discovered_ids: Vec<String>,
) -> Result<NativeImportJobResponse, String> {
    runtime.import_discovered(Arc::new(vault_session.clone()), folder_id, discovered_ids)
}

#[tauri::command]
pub async fn storage_import_discovered(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    folder_id: String,
    discovered_ids: Vec<String>,
) -> Result<NativeImportJobResponse, String> {
    storage_import_discovered_inner(&runtime, &vault_session, folder_id, discovered_ids)
}

pub(crate) fn storage_toggle_favorite_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    item_type: String,
    item_id: String,
    is_favorited: bool,
) -> Result<ToggleFavoriteResult, String> {
    runtime.toggle_favorite(vault_session, item_type, item_id, is_favorited)
}

#[tauri::command]
pub async fn storage_toggle_favorite(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    item_type: String,
    item_id: String,
    is_favorited: bool,
) -> Result<ToggleFavoriteResult, String> {
    storage_toggle_favorite_inner(&runtime, &vault_session, item_type, item_id, is_favorited)
}

pub(crate) fn storage_rename_item_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    item_type: String,
    item_id: String,
    new_name: String,
) -> Result<RenameItemResult, String> {
    runtime.rename_item(vault_session, item_type, item_id, new_name)
}

#[tauri::command]
pub async fn storage_rename_item(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    item_type: String,
    item_id: String,
    new_name: String,
) -> Result<RenameItemResult, String> {
    storage_rename_item_inner(&runtime, &vault_session, item_type, item_id, new_name)
}

pub(crate) fn storage_move_items_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    file_ids: Vec<String>,
    folder_ids: Vec<String>,
    target_folder_id: String,
) -> Result<MoveItemsResult, String> {
    runtime.move_items(vault_session, file_ids, folder_ids, target_folder_id)
}

#[tauri::command]
pub async fn storage_move_items(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_ids: Vec<String>,
    folder_ids: Vec<String>,
    target_folder_id: String,
) -> Result<MoveItemsResult, String> {
    storage_move_items_inner(
        &runtime,
        &vault_session,
        file_ids,
        folder_ids,
        target_folder_id,
    )
}

pub(crate) async fn storage_list_file_versions_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    file_id: String,
) -> Result<Vec<FileVersionItem>, String> {
    runtime.list_file_versions(vault_session, file_id).await
}

#[tauri::command]
pub async fn storage_list_file_versions(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_id: String,
) -> Result<Vec<FileVersionItem>, String> {
    storage_list_file_versions_inner(&runtime, &vault_session, file_id).await
}

pub(crate) fn storage_delete_old_versions_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    file_id: String,
    keep_latest_count: Option<u32>,
) -> Result<DeleteOldVersionsResult, String> {
    runtime.delete_old_versions(vault_session, file_id, keep_latest_count)
}

#[tauri::command]
pub async fn storage_delete_old_versions(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_id: String,
    keep_latest_count: Option<u32>,
) -> Result<DeleteOldVersionsResult, String> {
    storage_delete_old_versions_inner(&runtime, &vault_session, file_id, keep_latest_count)
}

pub(crate) async fn storage_list_public_publications_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
) -> Result<Vec<PublicPublicationItem>, String> {
    runtime.list_public_publications(vault_session).await
}

#[tauri::command]
pub async fn storage_list_public_publications(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
) -> Result<Vec<PublicPublicationItem>, String> {
    storage_list_public_publications_inner(&runtime, &vault_session).await
}

// ----------------------------------------------------------------------
// 27–34. Comandos IPC Reais da Fase 2 (1ª Entrega Comercial — Node)
// ----------------------------------------------------------------------

pub(crate) fn storage_encrypt_items_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    file_ids: Vec<String>,
    folder_ids: Vec<String>,
) -> Result<EnqueuedJobResponse, String> {
    runtime.encrypt_items(Arc::new(vault_session.clone()), file_ids, folder_ids)
}

#[tauri::command]
pub async fn storage_encrypt_items(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_ids: Vec<String>,
    folder_ids: Vec<String>,
) -> Result<EnqueuedJobResponse, String> {
    storage_encrypt_items_inner(&runtime, &vault_session, file_ids, folder_ids)
}

#[tauri::command]
pub async fn storage_export_file_native(
    app: AppHandle,
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_id: String,
    version: Option<u32>,
) -> Result<NativeExportFileResponse, String> {
    use tauri::Manager;
    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let dialog = TauriNativeDialog::new(app);
    runtime
        .export_file_with_dialog(&vault_session, &dialog, file_id, version)
        .await
}

pub(crate) async fn storage_get_preview_descriptor_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    file_id: String,
    version: Option<u32>,
) -> Result<StoragePreviewDescriptor, String> {
    runtime
        .get_preview_descriptor(vault_session, file_id, version)
        .await
}

#[tauri::command]
pub async fn storage_get_preview_descriptor(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_id: String,
    version: Option<u32>,
) -> Result<StoragePreviewDescriptor, String> {
    storage_get_preview_descriptor_inner(&runtime, &vault_session, file_id, version).await
}

pub(crate) fn storage_trash_files_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    file_ids: Vec<String>,
) -> Result<TrashFilesResult, String> {
    runtime.trash_files(vault_session, file_ids)
}

#[tauri::command]
pub async fn storage_trash_files(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_ids: Vec<String>,
) -> Result<TrashFilesResult, String> {
    storage_trash_files_inner(&runtime, &vault_session, file_ids)
}

pub(crate) fn storage_restore_from_trash_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    file_ids: Vec<String>,
) -> Result<RestoreFromTrashResult, String> {
    runtime.restore_from_trash(vault_session, file_ids)
}

#[tauri::command]
pub async fn storage_restore_from_trash(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_ids: Vec<String>,
) -> Result<RestoreFromTrashResult, String> {
    storage_restore_from_trash_inner(&runtime, &vault_session, file_ids)
}

pub(crate) fn storage_purge_trash_inner(
    runtime: &StorageRuntime,
    vault_session: &VaultSession,
    file_ids: Option<Vec<String>>,
    confirm_only_copy: bool,
) -> Result<PurgeTrashResult, String> {
    runtime.purge_trash(vault_session, file_ids, confirm_only_copy)
}

#[tauri::command]
pub async fn storage_purge_trash(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_ids: Option<Vec<String>>,
    confirm_only_copy: bool,
) -> Result<PurgeTrashResult, String> {
    storage_purge_trash_inner(&runtime, &vault_session, file_ids, confirm_only_copy)
}

#[tauri::command]
pub async fn storage_export_local_vault_backup_native(
    app: AppHandle,
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    include_encrypted_only_confirm: bool,
) -> Result<ExportDvbackupResult, String> {
    use tauri::Manager;
    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let dialog = TauriNativeDialog::new(app);
    runtime
        .export_local_vault_backup_with_dialog(
            &vault_session,
            &dialog,
            include_encrypted_only_confirm,
        )
        .await
}

#[tauri::command]
pub async fn restore_from_local_backup_native(
    app: AppHandle,
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    recovery_words: Vec<String>,
    target_vault_policy: String,
    new_master_password: Option<String>,
) -> Result<RestoreFromLocalBackupResult, String> {
    use tauri::Manager;
    use zeroize::Zeroizing;
    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let zeroized_words = Zeroizing::new(recovery_words.into_iter().map(Zeroizing::new).collect());
    let policy = match target_vault_policy.as_str() {
        "clean" => {
            let pw = new_master_password.ok_or_else(|| {
                "STORAGE_ERR_VALIDATION: Informe 'newMasterPassword' para restauração com política 'clean'."
                    .to_string()
            })?;
            RestoreTargetPolicy::Clean {
                new_master_password: pw,
            }
        }
        "replace_storage_only" => RestoreTargetPolicy::ReplaceStorageOnly,
        other => {
            return Err(format!(
                "STORAGE_ERR_VALIDATION: Política de restauração inválida ('{other}'). Use 'clean' ou 'replace_storage_only'."
            ));
        }
    };
    let dialog = TauriNativeDialog::new(app);
    runtime
        .restore_from_local_backup_with_dialog(&vault_session, &dialog, zeroized_words, policy)
        .await
}

// ----------------------------------------------------------------------
// 40–50. Comandos IPC Reais da Fase 3 (Google Drive, .dvss & Original — Node)
// ----------------------------------------------------------------------

#[tauri::command]
pub async fn storage_connect_google_drive(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    consent_accepted: bool,
) -> Result<crate::modules::storage_manager::models::ConnectProviderResponse, String> {
    runtime
        .connect_google_drive(&vault_session, consent_accepted)
        .await
}

#[tauri::command]
pub async fn storage_disconnect_provider(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    provider: String,
    purge_pending_queue: Option<bool>,
) -> Result<crate::modules::storage_manager::models::DisconnectProviderResponse, String> {
    runtime.disconnect_provider(
        &vault_session,
        &provider,
        purge_pending_queue.unwrap_or(false),
    )
}

#[tauri::command]
pub async fn storage_sync_items(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_ids: Option<Vec<String>>,
    folder_ids: Option<Vec<String>>,
    providers: Option<Vec<String>>,
) -> Result<crate::modules::storage_manager::models::SyncItemsResult, String> {
    runtime
        .sync_items_to_providers(
            &vault_session,
            file_ids.unwrap_or_default(),
            folder_ids.unwrap_or_default(),
            providers.unwrap_or_default(),
        )
        .await
}

#[tauri::command]
pub async fn storage_resolve_conflict(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    provider: String,
    resolution: String,
) -> Result<crate::modules::storage_manager::models::ResolveConflictResult, String> {
    runtime
        .resolve_conflict(&vault_session, &provider, &resolution)
        .await
}

#[tauri::command]
pub async fn storage_expire_retained_snapshots(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    provider: String,
    keep_latest_only: Option<bool>,
) -> Result<crate::modules::storage_manager::models::ExpireRetainedSnapshotsResult, String> {
    runtime.expire_retained_snapshots(&vault_session, &provider, keep_latest_only.unwrap_or(false))
}

#[tauri::command]
pub async fn storage_remove_original_source(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_id: String,
    confirmed_cloud_propagation: bool,
) -> Result<crate::modules::storage_manager::models::RemoveOriginalSourceResponse, String> {
    runtime
        .remove_original_source(&vault_session, file_id, confirmed_cloud_propagation)
        .await
}

#[tauri::command]
pub async fn storage_relink_original_source_native(
    app: AppHandle,
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    file_id: String,
) -> Result<crate::modules::storage_manager::models::RelinkOriginalSourceResponse, String> {
    use tauri::Manager;
    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let dialog = TauriNativeDialog::new(app);
    runtime
        .relink_original_source_with_dialog(&vault_session, &dialog, file_id)
        .await
}

#[tauri::command]
pub async fn restore_begin_google_drive(
    runtime: State<'_, StorageRuntime>,
    consent_accepted: bool,
) -> Result<crate::modules::storage_manager::models::RestoreBeginResponse, String> {
    runtime.restore_begin_google_drive(consent_accepted).await
}

#[tauri::command]
pub async fn restore_inspect_remote_snapshot(
    runtime: State<'_, StorageRuntime>,
    session_id: String,
) -> Result<crate::modules::storage_manager::restore_session::RemoteRestoreInspectionResult, String>
{
    runtime.restore_inspect_remote_snapshot(&session_id)
}

#[tauri::command]
pub async fn restore_execute_from_session(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    session_id: String,
    recovery_words: Vec<String>,
    target_vault_policy: String,
    new_master_password: Option<String>,
    selected_snapshot_id: Option<String>,
) -> Result<crate::modules::storage_manager::restore_session::RemoteRestoreExecuteResult, String> {
    use zeroize::Zeroizing;
    let zeroized_words = Zeroizing::new(recovery_words.into_iter().map(Zeroizing::new).collect());
    let policy = match target_vault_policy.as_str() {
        "clean" => {
            let pw = new_master_password.ok_or_else(|| {
                "STORAGE_ERR_VALIDATION: Informe 'newMasterPassword' para restauração com política 'clean'."
                    .to_string()
            })?;
            RestoreTargetPolicy::Clean {
                new_master_password: pw,
            }
        }
        "replace_storage_only" => RestoreTargetPolicy::ReplaceStorageOnly,
        other => {
            return Err(format!(
                "STORAGE_ERR_VALIDATION: Política de restauração inválida ('{other}'). Use 'clean' ou 'replace_storage_only'."
            ));
        }
    };
    runtime
        .restore_execute_from_session(
            &vault_session,
            session_id,
            zeroized_words,
            policy,
            selected_snapshot_id,
        )
        .await
}

#[tauri::command]
pub async fn restore_cancel_session(
    runtime: State<'_, StorageRuntime>,
    session_id: String,
) -> Result<crate::modules::storage_manager::models::RestoreCancelResponse, String> {
    Ok(runtime.restore_cancel_session(&session_id))
}

// ----------------------------------------------------------------------
// 51–52. Comandos IPC Reais da Fase 4 (`asppibra_managed` — Node)
// ----------------------------------------------------------------------

#[tauri::command]
pub async fn storage_connect_asppibra_provider(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    consent_accepted: bool,
) -> Result<crate::modules::storage_manager::models::ConnectAsppibraProviderResponse, String> {
    runtime
        .connect_asppibra_provider(&vault_session, consent_accepted)
        .await
}

#[tauri::command]
pub async fn restore_begin_asppibra_provider(
    runtime: State<'_, StorageRuntime>,
    snapshot_label: Option<String>,
    consent_accepted: bool,
) -> Result<crate::modules::storage_manager::models::RestoreBeginAsppibraResponse, String> {
    runtime
        .restore_begin_asppibra_provider(snapshot_label, consent_accepted)
        .await
}

// ----------------------------------------------------------------------
// 53–55. Comandos IPC Reais da Fase 5 (Volumes Externos — Node)
// ----------------------------------------------------------------------

#[tauri::command]
pub async fn storage_list_volumes(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
) -> Result<Vec<crate::modules::storage_manager::models::VolumeInfo>, String> {
    runtime.list_volumes(&vault_session)
}

#[tauri::command]
pub async fn storage_rescan_volumes(
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
) -> Result<Vec<crate::modules::storage_manager::models::VolumeInfo>, String> {
    runtime.rescan_volumes(&vault_session)
}

#[tauri::command]
pub async fn storage_relocate_blobs_native(
    app: AppHandle,
    runtime: State<'_, StorageRuntime>,
    vault_session: State<'_, VaultSession>,
    source_volume_id: String,
) -> Result<crate::modules::storage_manager::models::RelocateBlobsResponse, String> {
    use tauri::Manager;
    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let dialog = TauriNativeDialog::new(app);
    runtime
        .relocate_blobs_with_dialog(
            std::sync::Arc::new(vault_session.inner().clone()),
            &dialog,
            source_volume_id,
        )
        .await
}
