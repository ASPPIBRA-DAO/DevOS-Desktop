use crate::modules::real_estate::{ImportExecutionReport, RealEstateImporter, XlsxPreviewReport};
use crate::storage::{
    AuditFindingSummary, ImportBatchSummary, PropertySummary, RealEstateDatabase, RealEstateStats,
};
use std::path::Path;
use tauri::{AppHandle, Manager};

/// Helper para obter o banco cadastral e garantir autorização de edição Cockpit
fn get_cockpit_re_db(app: &AppHandle) -> Result<tauri::State<'_, RealEstateDatabase>, String> {
    app.try_state::<RealEstateDatabase>().ok_or_else(|| {
        "Operação não autorizada: O módulo de Cadastro Imobiliário está disponível exclusivamente na edição DevOS Cockpit (br.aspp.devos.cockpit).".to_string()
    })
}

/// Consulta o estado e as métricas do banco de dados do Cadastro Imobiliário.
#[tauri::command]
pub fn get_real_estate_stats(app: AppHandle) -> Result<RealEstateStats, String> {
    let re_db = get_cockpit_re_db(&app)?;
    re_db
        .get_stats()
        .map_err(|e| format!("Falha ao consultar estatísticas cadastrais: {}", e))
}

/// Gera relatório de pré-visualização da planilha XLSX sem alterar dados cadastrais
#[tauri::command]
pub fn preview_real_estate_import(
    app: AppHandle,
    file_path: String,
    sheet_name: Option<String>,
) -> Result<XlsxPreviewReport, String> {
    let re_db = get_cockpit_re_db(&app)?;
    let path = Path::new(&file_path);
    if !path.exists() {
        return Err(format!(
            "Arquivo da planilha não encontrado no caminho: {}",
            file_path
        ));
    }

    RealEstateImporter::generate_preview(&re_db, path, sheet_name.as_deref())
}

/// Executa a importação controlada da planilha XLSX em lotes com proveniência e idempotência
#[tauri::command]
pub fn execute_real_estate_import(
    app: AppHandle,
    file_path: String,
    sheet_name: String,
    row_limit: Option<usize>,
) -> Result<ImportExecutionReport, String> {
    let re_db = get_cockpit_re_db(&app)?;
    let path = Path::new(&file_path);
    if !path.exists() {
        return Err(format!(
            "Arquivo da planilha não encontrado no caminho: {}",
            file_path
        ));
    }

    RealEstateImporter::execute_import(&re_db, path, &sheet_name, row_limit)
}

/// Lista os lotes de importação já processados
#[tauri::command]
pub fn list_import_batches(
    app: AppHandle,
    limit: Option<usize>,
) -> Result<Vec<ImportBatchSummary>, String> {
    let re_db = get_cockpit_re_db(&app)?;
    re_db
        .list_batches(limit.unwrap_or(20))
        .map_err(|e| e.to_string())
}

/// Lista inconsistências e apontamentos de auditoria cadastrais
#[tauri::command]
pub fn list_audit_findings(
    app: AppHandle,
    limit: Option<usize>,
) -> Result<Vec<AuditFindingSummary>, String> {
    let re_db = get_cockpit_re_db(&app)?;
    re_db
        .list_findings(limit.unwrap_or(50))
        .map_err(|e| e.to_string())
}

/// Lista amostra de imóveis cadastrados
#[tauri::command]
pub fn list_properties(
    app: AppHandle,
    limit: Option<usize>,
) -> Result<Vec<PropertySummary>, String> {
    let re_db = get_cockpit_re_db(&app)?;
    re_db
        .list_properties(limit.unwrap_or(50))
        .map_err(|e| e.to_string())
}

pub(crate) async fn select_spreadsheet_file_with_dialog(
    dialog: &dyn crate::shared::dialog_port::DialogPort,
) -> Result<Option<String>, String> {
    use crate::modules::ipfs::content::validate_user_file_path;
    use crate::shared::dialog_port::DialogFilter;

    let filters = [DialogFilter {
        name: "Planilhas Excel",
        extensions: &["xlsx", "xls"],
    }];

    let Some(selected) = dialog
        .pick_open_file("Selecionar Planilha Cadastral", &filters)
        .await?
    else {
        return Ok(None);
    };

    let ext_ok = selected
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("xlsx") || e.eq_ignore_ascii_case("xls"));
    if !ext_ok {
        return Err(
            "Arquivo inválido: selecione uma planilha com extensão '.xlsx' ou '.xls'.".to_string(),
        );
    }

    tokio::task::spawn_blocking({
        let path_check = selected.clone();
        move || validate_user_file_path(&path_check, true)
    })
    .await
    .map_err(|e| format!("Falha ao validar caminho da planilha selecionada: {e}"))??;

    Ok(Some(selected.to_string_lossy().into_owned()))
}

/// Abre o seletor nativo multiplataforma (`tauri-plugin-dialog` no Rust) para escolha de planilha XLSX/XLS.
#[tauri::command]
pub async fn select_spreadsheet_file(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use crate::modules::ipfs::content::register_runtime_app_data_dir;
    use crate::shared::dialog_port::TauriNativeDialog;
    use tauri::Manager;

    if let Ok(dir) = app.path().app_data_dir() {
        register_runtime_app_data_dir(dir);
    }
    let dialog = TauriNativeDialog::new(app);
    select_spreadsheet_file_with_dialog(&dialog).await
}
