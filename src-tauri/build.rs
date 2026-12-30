//! Script de compilação do DevOS Desktop (Tauri v2).
//!
//! Declara todos os comandos nativos para os quais o Tauri deve gerar automaticamente
//! as permissões de controle de acesso (ACL).

/// Lista centralizada e canônica de comandos IPC expostos pela aplicação nativa.
const TAURI_APP_COMMANDS: &[&str] = &[
    // Sistema e cofre criptográfico
    "get_device_status",
    "get_host_telemetry",
    "get_vault_status",
    "init_master_password",
    "unlock_vault",
    "lock_vault",
    "rotate_vault_password",
    // Identidade Civil e Perfil do Usuário
    "get_user_profile",
    "save_user_profile",
    "import_legacy_profile",
    // Geração, gerenciamento e custódia de carteiras
    "generate_seed_and_preview",
    "reveal_pending_mnemonic",
    "cancel_pending_creation",
    "confirm_and_save_wallets",
    "list_stored_wallets",
    "export_authorized_secret",
    "export_vault_backup_native",
    "restore_vault_backup_native",
    // Monitoramento e consultas financeiras
    "fetch_wallet_balance",
    "batch_fetch_wallet_balances",
    // Geração de documentos e relatórios nativos (Typst)
    "generate_document",
    "preview_document",
    "export_previewed_document",
    // Armazenamento descentralizado e DePIN (IPFS / Kubo)
    "get_ipfs_daemon_status",
    "execute_storage_proof",
    "ipfs_publish_public",
    "ipfs_download_public_native",
    "ipfs_pin_cid",
    "ipfs_unpin_cid",
    "ipfs_verify_cid_custody",
    "ipfs_verify_all_pins",
    "ipfs_query_providers",
    "ipfs_list_managed_pins",
    "ipfs_start_daemon",
    "ipfs_stop_daemon",
    "ipfs_restart_daemon",
    "ipfs_get_bandwidth_stats",
    "ipfs_get_swarm_peers",
    // Módulo de Armazenamento & Custódia Local (DevOS Node — Fase 1A, zero stubs)
    "storage_get_status",
    "storage_list_folders",
    "storage_create_folder",
    "storage_delete_folder",
    "storage_list_files",
    "storage_import_files_native",
    "storage_import_new_version_native",
    "storage_list_local_catalog_backups",
    "storage_restore_local_catalog_backup",
    "storage_list_jobs",
    "storage_pause_queue",
    "storage_resume_queue",
    "storage_cancel_job",
    "storage_retry_job",
    "storage_verify_integrity",
    // Módulo de Armazenamento & Custódia Local (DevOS Node — Fase 1B, zero stubs)
    "storage_get_overview",
    "storage_get_activity_series",
    "storage_pick_roots_native",
    "storage_scan_roots",
    "storage_import_discovered",
    "storage_toggle_favorite",
    "storage_rename_item",
    "storage_move_items",
    "storage_list_file_versions",
    "storage_delete_old_versions",
    "storage_list_public_publications",
    // Módulo de Armazenamento & Custódia Local (DevOS Node — Fase 2, 1ª Entrega Comercial, zero stubs)
    "storage_encrypt_items",
    "storage_export_file_native",
    "storage_get_preview_descriptor",
    "storage_trash_files",
    "storage_restore_from_trash",
    "storage_purge_trash",
    "vault_generate_storage_recovery_key",
    "vault_confirm_storage_recovery_key",
    "vault_begin_recovery_key_rotation",
    "vault_confirm_recovery_key_rotation",
    "vault_cancel_recovery_key_rotation",
    "storage_export_local_vault_backup_native",
    "restore_from_local_backup_native",
    // Módulo de Armazenamento & Custódia Local (DevOS Node — Fase 3, Google Drive/.dvss/Original, zero stubs)
    "storage_connect_google_drive",
    "storage_disconnect_provider",
    "storage_sync_items",
    "storage_resolve_conflict",
    "storage_expire_retained_snapshots",
    "storage_remove_original_source",
    "storage_relink_original_source_native",
    "restore_begin_google_drive",
    "restore_inspect_remote_snapshot",
    "restore_execute_from_session",
    "restore_cancel_session",
    // Módulo de Armazenamento & Custódia Local (DevOS Node — Fase 4, ASPPIBRA Managed, zero stubs)
    "storage_connect_asppibra_provider",
    "restore_begin_asppibra_provider",
    // Módulo de Armazenamento & Custódia Local (DevOS Node — Fase 5, Volumes Externos, zero stubs)
    "storage_list_volumes",
    "storage_rescan_volumes",
    "storage_relocate_blobs_native",
    // Módulo imobiliário e importação de dados (Cockpit)
    "get_real_estate_stats",
    "preview_real_estate_import",
    "execute_real_estate_import",
    "list_import_batches",
    "list_audit_findings",
    "list_properties",
    "select_spreadsheet_file",
];

fn main() {
    let attributes = tauri_build::Attributes::new()
        .app_manifest(tauri_build::AppManifest::new().commands(TAURI_APP_COMMANDS));

    tauri_build::try_build(attributes)
        .expect("Falha ao executar tauri-build e gerar o manifesto de permissões da aplicação");
}
