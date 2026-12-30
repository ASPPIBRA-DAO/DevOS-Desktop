#![allow(
    clippy::collapsible_if,
    clippy::derivable_impls,
    clippy::implicit_saturating_sub,
    clippy::too_many_arguments,
    clippy::type_complexity,
    clippy::needless_borrows_for_generic_args,
    clippy::bool_assert_comparison,
    clippy::field_reassign_with_default,
    clippy::redundant_closure,
    clippy::identity_op
)]

use std::error::Error;
use std::fmt::Display;
use std::io;
use tauri::Manager;

// ----------------------------------------------------------------------
// Módulos
// ----------------------------------------------------------------------

pub mod commands;
pub mod modules;
pub mod platform;
pub mod shared;
pub mod storage;

#[cfg(test)]
mod tests;

// ----------------------------------------------------------------------
// Configuração das edições
// ----------------------------------------------------------------------

const COCKPIT_IDENTIFIER: &str = "br.aspp.devos.cockpit";

// ----------------------------------------------------------------------
// Tratamento de erros de inicialização
// ----------------------------------------------------------------------

fn startup_error(context: &str, error: impl Display) -> io::Error {
    io::Error::other(format!("{context}: {error}"))
}

// ----------------------------------------------------------------------
// Registro dos comandos
// ----------------------------------------------------------------------

/// Mantém os comandos comuns em um único lugar.
///
/// Os comandos específicos da edição são adicionados pelo chamador.
macro_rules! app_invoke_handler {
    ($($edition_command:path),* $(,)?) => {
        tauri::generate_handler![
            commands::get_device_status,
            commands::get_host_telemetry,
            commands::get_vault_status,
            commands::init_master_password,
            commands::unlock_vault,
            commands::lock_vault,
            commands::rotate_vault_password,
            commands::get_user_profile,
            commands::save_user_profile,
            commands::import_legacy_profile,
            commands::generate_seed_and_preview,
            commands::reveal_pending_mnemonic,
            commands::cancel_pending_creation,
            commands::confirm_and_save_wallets,
            commands::list_stored_wallets,
            commands::export_authorized_secret,
            commands::export_vault_backup_native,
            commands::restore_vault_backup_native,
            commands::fetch_wallet_balance,
            commands::batch_fetch_wallet_balances,
            commands::generate_document,
            commands::preview_document,
            commands::export_previewed_document,
            commands::get_ipfs_daemon_status,
            commands::execute_storage_proof,
            commands::ipfs_publish_public,
            commands::ipfs_download_public_native,
            commands::ipfs_pin_cid,
            commands::ipfs_unpin_cid,
            commands::ipfs_verify_cid_custody,
            commands::ipfs_verify_all_pins,
            commands::ipfs_query_providers,
            commands::ipfs_list_managed_pins,
            commands::ipfs_start_daemon,
            commands::ipfs_stop_daemon,
            commands::ipfs_restart_daemon,
            commands::ipfs_get_bandwidth_stats,
            commands::ipfs_get_swarm_peers
            $(, $edition_command)*
        ]
    };
}

// ----------------------------------------------------------------------
// Compatibilidade gráfica Linux
// ----------------------------------------------------------------------

/// Define os padrões gráficos necessários apenas quando o ambiente
/// ainda não tiver fornecido valores.
///
/// IMPORTANTE:
/// Esta função deve ser chamada pelo ponto de entrada do processo,
/// antes da criação de threads e da inicialização do runtime Tauri.
#[cfg(target_os = "linux")]
fn configure_linux_environment() {
    let set_gdk_default = std::env::var_os("GDK_BACKEND").is_none();

    // SAFETY:
    // run() chama esta função antes de criar o Builder Tauri.
    // O ponto de entrada do aplicativo deve invocar run() antes de
    // iniciar qualquer thread que possa acessar o ambiente do processo.
    unsafe {
        if set_gdk_default {
            std::env::set_var("GDK_BACKEND", "x11");
        }
    }
}

// ----------------------------------------------------------------------
// Entrada principal do aplicativo
// ----------------------------------------------------------------------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    configure_linux_environment();

    let context = tauri::generate_context!();
    let is_cockpit = context.config().identifier == COCKPIT_IDENTIFIER;
    let edition = match modules::documents::ApplicationEdition::try_from_bundle_identifier(
        &context.config().identifier,
    ) {
        Ok(ed) => ed,
        Err(err) => {
            log::error!("[Startup] Falha crítica de segurança: {err}");
            panic!("[Startup] Falha crítica de segurança: {err}");
        }
    };

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let log_level = if cfg!(debug_assertions) {
                log::LevelFilter::Info
            } else {
                log::LevelFilter::Warn
            };
            app.handle().plugin(
                tauri_plugin_log::Builder::default()
                    .level(log_level)
                    .build(),
            )?;

            // 0. Inicializar imutavelmente a edição do módulo de documentos no boot
            modules::documents::initialize_application_edition(edition).map_err(|error| {
            log::error!(
                "[Startup] Falha crítica ao inicializar a edição de documentos da aplicação: {}",
                error
            );
            startup_error(
                "Falha crítica ao inicializar a edição de documentos da aplicação",
                error,
            )
        })?;

            // 1. Resolver diretórios de dados nativos e ativar denylist do módulo IPFS desde o boot
            let app_handle = app.handle();
            let app_data_dir = app_handle.path().app_data_dir().map_err(|error| {
                log::error!(
                    "[Startup] Falha ao resolver o diretório de dados: {}",
                    error
                );
                startup_error("Falha ao resolver o diretório de dados", error)
            })?;
            modules::ipfs::content::register_runtime_app_data_dir(app_data_dir.clone());

            // 2. Inicializar banco do cofre (devos_vault.sqlite) com migrações centralizadas
            let vault_dir = app_data_dir.join("devos_vault");
            let vault_db = storage::LocalDatabase::new(vault_dir);
            storage::MigrationManager::run_migrations(&vault_db).map_err(|error| {
                log::error!("[Startup] Falha nas migrações do cofre: {}", error);
                startup_error("Falha nas migrações do cofre", error)
            })?;

            let vault_db_for_storage = vault_db.clone();
            if !app.manage(vault_db) {
                let error = startup_error(
                    "Falha ao registrar o banco do cofre",
                    "o estado LocalDatabase já estava registrado",
                );
                log::error!("[Startup] {}", error);
                return Err(Box::new(error) as Box<dyn Error>);
            }

            let vault_session = modules::vault::VaultSession::new();
            let vault_session_for_storage = vault_session.clone();
            if !app.manage(vault_session) {
                let error = startup_error(
                    "Falha ao registrar a sessão do cofre",
                    "o estado VaultSession já estava registrado",
                );
                log::error!("[Startup] {}", error);
                return Err(Box::new(error) as Box<dyn Error>);
            }

            if !app.manage(commands::step_up::StepUpLimiter::default()) {
                let error = startup_error(
                    "Falha ao registrar o limitador de step-up",
                    "o estado StepUpLimiter já estava registrado",
                );
                log::error!("[Startup] {}", error);
                return Err(Box::new(error) as Box<dyn Error>);
            }

            if !app.manage(commands::step_up::MaintenanceLock::default()) {
                let error = startup_error(
                    "Falha ao registrar o lock de manutenção do cofre",
                    "o estado MaintenanceLock já estava registrado",
                );
                log::error!("[Startup] {}", error);
                return Err(Box::new(error) as Box<dyn Error>);
            }

            // Inicia varredura periódica de sessões efêmeras de criação expiradas na RAM
            modules::wallets::CreationSessionStore::spawn_sweeper(
                &modules::wallets::GLOBAL_CREATION_STORE,
                std::time::Duration::from_secs(15),
            );

            // 3. Inicialização específica por edição:
            //    - Cockpit: inicializa `real_estate.sqlite` e JAMAIS cria nem inicializa `storage.sqlite`.
            //    - Node (!is_cockpit): registra `StorageRuntime` (o banco SQLCipher `storage.sqlite` abre sob `SMK` no unlock)
            //      e inicia o watchdog de bloqueio automático por inatividade (padrão 15 min).
            if is_cockpit {
                let real_estate_dir = app_data_dir.join("real_estate");
                let real_estate_db = storage::RealEstateDatabase::new(real_estate_dir);
                storage::RealEstateMigrationManager::run_migrations(&real_estate_db).map_err(
                    |error| {
                        log::error!("[Startup] Falha nas migrações imobiliárias: {}", error);
                        startup_error("Falha nas migrações do cadastro imobiliário", error)
                    },
                )?;

                if !app.manage(real_estate_db) {
                    let error = startup_error(
                        "Falha ao registrar o banco imobiliário",
                        "o estado RealEstateDatabase já estava registrado",
                    );
                    log::error!("[Startup] {}", error);
                    return Err(Box::new(error) as Box<dyn Error>);
                }
            } else {
                let storage_db_dir = app_data_dir.join("db");
                let storage_store_dir = app_data_dir.join("store");
                let event_sink = std::sync::Arc::new(
                    modules::storage_manager::models::TauriStorageEventSink::new(
                        app.handle().clone(),
                    ),
                );
                let storage_runtime = modules::storage_manager::StorageRuntime::new_default_anchor(
                    std::sync::Arc::new(vault_db_for_storage),
                    storage_db_dir,
                    storage_store_dir,
                    event_sink,
                );
                storage_runtime.spawn_inactivity_watchdog(
                    std::sync::Arc::new(vault_session_for_storage),
                    std::time::Duration::from_secs(5),
                );

                if !app.manage(storage_runtime) {
                    let error = startup_error(
                        "Falha ao registrar o runtime de armazenamento",
                        "o estado StorageRuntime já estava registrado",
                    );
                    log::error!("[Startup] {}", error);
                    return Err(Box::new(error) as Box<dyn Error>);
                }
            }

            Ok(())
        });

    let builder = if is_cockpit {
        builder.invoke_handler(app_invoke_handler!(
            commands::get_real_estate_stats,
            commands::preview_real_estate_import,
            commands::execute_real_estate_import,
            commands::list_import_batches,
            commands::list_audit_findings,
            commands::list_properties,
            commands::select_spreadsheet_file,
        ))
    } else {
        builder.invoke_handler(app_invoke_handler!(
            commands::storage_get_status,
            commands::storage_list_folders,
            commands::storage_create_folder,
            commands::storage_delete_folder,
            commands::storage_list_files,
            commands::storage_import_files_native,
            commands::storage_import_new_version_native,
            commands::storage_list_local_catalog_backups,
            commands::storage_restore_local_catalog_backup,
            commands::storage_list_jobs,
            commands::storage_pause_queue,
            commands::storage_resume_queue,
            commands::storage_cancel_job,
            commands::storage_retry_job,
            commands::storage_verify_integrity,
            commands::storage_get_overview,
            commands::storage_get_activity_series,
            commands::storage_pick_roots_native,
            commands::storage_scan_roots,
            commands::storage_import_discovered,
            commands::storage_toggle_favorite,
            commands::storage_rename_item,
            commands::storage_move_items,
            commands::storage_list_file_versions,
            commands::storage_delete_old_versions,
            commands::storage_list_public_publications,
        ))
    };

    let app = builder
        .build(context)
        .expect("Falha ao construir o aplicativo Tauri do DevOS Desktop");

    app.run(|app_handle, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            if let (Some(storage_rt), Some(vault_sess)) = (
                app_handle.try_state::<modules::storage_manager::StorageRuntime>(),
                app_handle.try_state::<modules::vault::VaultSession>(),
            ) {
                let _ = tauri::async_runtime::block_on(storage_rt.lock_all_sessions(
                    &vault_sess,
                    modules::storage_manager::models::LockReason::Maintenance,
                ));
            }
            tauri::async_runtime::block_on(modules::ipfs::DaemonManager::shutdown_for_app_exit(
                std::time::Duration::from_secs(4),
            ));
        }
    });
}
