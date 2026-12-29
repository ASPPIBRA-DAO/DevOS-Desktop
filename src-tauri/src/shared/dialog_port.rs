//! Porta nativa de diálogos do sistema operacional (`DialogPort`).
//!
//! Uso estritamente interno ao backend Rust (`tauri-plugin-dialog`), sem expor
//! permissões `dialog:*` nas capabilities da WebView. Permite injeção de `FakeDialogPort`
//! em testes automatizados sem abrir janelas gráficas no CI.

use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
#[cfg(test)]
use std::sync::atomic::{AtomicUsize, Ordering};

use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

/// Filtro de extensões para diálogos nativos de abertura ou salvamento de arquivo.
#[derive(Debug, Clone)]
pub struct DialogFilter<'a> {
    pub name: &'a str,
    pub extensions: &'a [&'a str],
}

/// Abstração assíncrona de diálogos nativos para comandos IPC e testes herméticos.
pub trait DialogPort: Send + Sync {
    /// Abre seletor nativo para escolha de um único arquivo existente.
    fn pick_open_file<'a>(
        &'a self,
        title: &'a str,
        filters: &'a [DialogFilter<'a>],
    ) -> Pin<Box<dyn Future<Output = Result<Option<PathBuf>, String>> + Send + 'a>>;

    /// Abre seletor nativo para escolha do destino de salvamento de um arquivo.
    fn pick_save_file<'a>(
        &'a self,
        title: &'a str,
        default_file_name: Option<&'a str>,
        filters: &'a [DialogFilter<'a>],
    ) -> Pin<Box<dyn Future<Output = Result<Option<PathBuf>, String>> + Send + 'a>>;

    /// Exibe diálogo modal nativo de confirmação com nível de alerta (`Warning`).
    fn confirm_warning<'a>(
        &'a self,
        title: &'a str,
        message: &'a str,
        confirm_label: &'a str,
        cancel_label: &'a str,
    ) -> Pin<Box<dyn Future<Output = Result<bool, String>> + Send + 'a>>;
}

/// Implementação real apoiada em `tauri-plugin-dialog` sem bloquear o runtime Tokio nem o loop principal.
pub struct TauriNativeDialog {
    app: AppHandle,
}

impl TauriNativeDialog {
    pub fn new(app: AppHandle) -> Self {
        Self { app }
    }
}

impl DialogPort for TauriNativeDialog {
    fn pick_open_file<'a>(
        &'a self,
        title: &'a str,
        filters: &'a [DialogFilter<'a>],
    ) -> Pin<Box<dyn Future<Output = Result<Option<PathBuf>, String>> + Send + 'a>> {
        Box::pin(async move {
            let mut builder = self.app.dialog().file().set_title(title);
            for filter in filters {
                builder = builder.add_filter(filter.name, filter.extensions);
            }

            let (tx, rx) = tokio::sync::oneshot::channel();
            builder.pick_file(move |selected| {
                let resolved = match selected {
                    Some(fp) => fp.into_path().map(Some).map_err(|e| {
                        format!("Caminho inválido retornado pelo diálogo nativo: {e}")
                    }),
                    None => Ok(None),
                };
                let _ = tx.send(resolved);
            });

            rx.await.map_err(|_| {
                "O diálogo nativo de seleção de arquivo foi interrompido.".to_string()
            })?
        })
    }

    fn pick_save_file<'a>(
        &'a self,
        title: &'a str,
        default_file_name: Option<&'a str>,
        filters: &'a [DialogFilter<'a>],
    ) -> Pin<Box<dyn Future<Output = Result<Option<PathBuf>, String>> + Send + 'a>> {
        Box::pin(async move {
            let mut builder = self.app.dialog().file().set_title(title);
            if let Some(name) = default_file_name {
                builder = builder.set_file_name(name);
            }
            for filter in filters {
                builder = builder.add_filter(filter.name, filter.extensions);
            }

            let (tx, rx) = tokio::sync::oneshot::channel();
            builder.save_file(move |selected| {
                let resolved = match selected {
                    Some(fp) => fp.into_path().map(Some).map_err(|e| {
                        format!("Destino inválido retornado pelo diálogo nativo: {e}")
                    }),
                    None => Ok(None),
                };
                let _ = tx.send(resolved);
            });

            rx.await.map_err(|_| {
                "O diálogo nativo de salvamento de arquivo foi interrompido.".to_string()
            })?
        })
    }

    fn confirm_warning<'a>(
        &'a self,
        title: &'a str,
        message: &'a str,
        confirm_label: &'a str,
        cancel_label: &'a str,
    ) -> Pin<Box<dyn Future<Output = Result<bool, String>> + Send + 'a>> {
        Box::pin(async move {
            let (tx, rx) = tokio::sync::oneshot::channel();
            self.app
                .dialog()
                .message(message)
                .title(title)
                .kind(MessageDialogKind::Warning)
                .buttons(MessageDialogButtons::OkCancelCustom(
                    confirm_label.to_string(),
                    cancel_label.to_string(),
                ))
                .show(move |confirmed| {
                    let _ = tx.send(confirmed);
                });

            rx.await
                .map_err(|_| "O diálogo nativo de confirmação foi interrompido.".to_string())
        })
    }
}

/// Dublê determinístico de `DialogPort` para testes unitários e de integração sem GUI.
#[cfg(test)]
pub(crate) struct FakeDialogPort {
    pub open_result: Option<PathBuf>,
    pub save_result: Option<PathBuf>,
    pub confirm_result: bool,
    pub open_calls: AtomicUsize,
    pub save_calls: AtomicUsize,
    pub confirm_calls: AtomicUsize,
}

#[cfg(test)]
impl FakeDialogPort {
    pub(crate) fn new(
        open_result: Option<PathBuf>,
        save_result: Option<PathBuf>,
        confirm_result: bool,
    ) -> Self {
        Self {
            open_result,
            save_result,
            confirm_result,
            open_calls: AtomicUsize::new(0),
            save_calls: AtomicUsize::new(0),
            confirm_calls: AtomicUsize::new(0),
        }
    }
}

#[cfg(test)]
impl DialogPort for FakeDialogPort {
    fn pick_open_file<'a>(
        &'a self,
        _title: &'a str,
        _filters: &'a [DialogFilter<'a>],
    ) -> Pin<Box<dyn Future<Output = Result<Option<PathBuf>, String>> + Send + 'a>> {
        self.open_calls.fetch_add(1, Ordering::SeqCst);
        let out = self.open_result.clone();
        Box::pin(async move { Ok(out) })
    }

    fn pick_save_file<'a>(
        &'a self,
        _title: &'a str,
        _default_file_name: Option<&'a str>,
        _filters: &'a [DialogFilter<'a>],
    ) -> Pin<Box<dyn Future<Output = Result<Option<PathBuf>, String>> + Send + 'a>> {
        self.save_calls.fetch_add(1, Ordering::SeqCst);
        let out = self.save_result.clone();
        Box::pin(async move { Ok(out) })
    }

    fn confirm_warning<'a>(
        &'a self,
        _title: &'a str,
        _message: &'a str,
        _confirm_label: &'a str,
        _cancel_label: &'a str,
    ) -> Pin<Box<dyn Future<Output = Result<bool, String>> + Send + 'a>> {
        self.confirm_calls.fetch_add(1, Ordering::SeqCst);
        let confirmed = self.confirm_result;
        Box::pin(async move { Ok(confirmed) })
    }
}
