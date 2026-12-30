//! Pool controlado SQLCipher para `storage.sqlite` (`1` writer serializado + até `2` readers WAL)
//! com limite de page cache (`PRAGMA cache_size = -8192` = `8 MiB`), validação dos 3 pragmas de
//! integridade e fechamento determinístico durante `lock_all_sessions()`.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use rusqlite::{Connection, OpenFlags, backup::Backup, params};
use std::time::Duration;
use zeroize::Zeroizing;

use crate::shared::fs_atomic::{ensure_private_dir, set_private_file_permissions};
use crate::storage::storage_migrations::StorageMigrationManager;

/// Identidade de geração gravada em `db_generation_meta` (`id = 1`) e validada durante `COMMITTING_SWAP`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DbGenerationMeta {
    pub vault_id: String,
    pub last_op_id: String,
    pub manifest_seq: u64,
    pub schema_version: u32,
    pub updated_utc: String,
}

struct PoolState {
    is_open: bool,
    writer: Option<Connection>,
    readers: Vec<Connection>,
    active_readers_checked_out: usize,
}

/// Gerenciador concorrente controlado do banco SQLCipher `storage.sqlite` (exclusivo DevOS Node).
pub struct StorageDatabase {
    db_dir: PathBuf,
    db_path: PathBuf,
    store_dir: PathBuf,
    state: Mutex<PoolState>,
    reader_semaphore: Arc<tokio::sync::Semaphore>,
}

impl StorageDatabase {
    pub const MAX_WAL_READERS: usize = 2;

    pub fn new(db_dir: PathBuf, store_dir: PathBuf) -> Self {
        let db_path = db_dir.join("storage.sqlite");
        Self {
            db_dir,
            db_path,
            store_dir,
            state: Mutex::new(PoolState {
                is_open: false,
                writer: None,
                readers: Vec::with_capacity(Self::MAX_WAL_READERS),
                active_readers_checked_out: 0,
            }),
            reader_semaphore: Arc::new(tokio::sync::Semaphore::new(Self::MAX_WAL_READERS)),
        }
    }

    pub fn db_dir(&self) -> &Path {
        &self.db_dir
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    pub fn store_dir(&self) -> &Path {
        &self.store_dir
    }

    pub fn is_open(&self) -> bool {
        self.state
            .lock()
            .map(|g| g.is_open && g.writer.is_some())
            .unwrap_or(false)
    }

    fn build_key_pragma_sql(db_key: &[u8; 32]) -> Zeroizing<String> {
        let hex_key = Zeroizing::new(hex::encode(db_key));
        Zeroizing::new(format!("PRAGMA key = \"x'{}'\";", *hex_key))
    }

    /// Abre e configura uma conexão writer SQLCipher aplicando todos os pragmas normativos da Seção 7.
    pub fn open_configured_writer_connection(
        db_file: &Path,
        db_key: &[u8; 32],
    ) -> Result<Connection, String> {
        if let Some(parent) = db_file.parent().filter(|p| !p.as_os_str().is_empty()) {
            ensure_private_dir(parent).map_err(|e| {
                format!("STORAGE_ERR_IO: Falha ao proteger diretório do banco SQLCipher: {e}")
            })?;
        }

        let flags = OpenFlags::SQLITE_OPEN_READ_WRITE
            | OpenFlags::SQLITE_OPEN_CREATE
            | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let conn = Connection::open_with_flags(db_file, flags)
            .map_err(|e| format!("STORAGE_ERR_DB: Falha ao abrir storage.sqlite: {e}"))?;
        let _ = set_private_file_permissions(db_file);

        let key_sql = Self::build_key_pragma_sql(db_key);
        conn.execute_batch(&key_sql)
            .map_err(|e| format!("STORAGE_ERR_CRYPTO: Falha ao configurar chave SQLCipher: {e}"))?;
        drop(key_sql);

        conn.execute_batch(
            "PRAGMA cipher_memory_security = ON;
             PRAGMA cache_size = -8192;
             PRAGMA busy_timeout = 5000;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;
             PRAGMA foreign_keys = ON;
             PRAGMA trusted_schema = OFF;
             PRAGMA cell_size_check = ON;
             PRAGMA secure_delete = ON;",
        )
        .map_err(|e| {
            format!(
                "STORAGE_ERR_CRYPTO: Falha ao abrir ou autenticar banco SQLCipher (chave inválida ou banco corrompido): {e}"
            )
        })?;

        Ok(conn)
    }

    /// Abre uma conexão reader WAL somente-leitura com `PRAGMA cache_size = -8192` e `query_only = ON`.
    pub fn open_configured_reader_connection(
        db_file: &Path,
        db_key: &[u8; 32],
    ) -> Result<Connection, String> {
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let conn = Connection::open_with_flags(db_file, flags)
            .map_err(|e| format!("STORAGE_ERR_DB: Falha ao abrir leitor WAL SQLCipher: {e}"))?;

        let key_sql = Self::build_key_pragma_sql(db_key);
        conn.execute_batch(&key_sql).map_err(|e| {
            format!("STORAGE_ERR_CRYPTO: Falha ao autenticar leitor WAL SQLCipher: {e}")
        })?;
        drop(key_sql);

        conn.execute_batch(
            "PRAGMA cipher_memory_security = ON;
             PRAGMA cache_size = -8192;
             PRAGMA busy_timeout = 5000;
             PRAGMA foreign_keys = ON;
             PRAGMA trusted_schema = OFF;
             PRAGMA cell_size_check = ON;
             PRAGMA query_only = ON;",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: Falha ao aplicar pragmas no leitor WAL: {e}"))?;

        Ok(conn)
    }

    /// Valida um arquivo SQLCipher em disco executando os 3 pragmas obrigatórios:
    /// `PRAGMA cipher_integrity_check`, `PRAGMA integrity_check` e `PRAGMA foreign_key_check`.
    pub fn validate_file_three_pragmas(
        db_file: &Path,
        db_key: &[u8; 32],
    ) -> Result<DbGenerationMeta, String> {
        if !db_file.is_file() {
            return Err("STORAGE_ERR_NOT_FOUND: Arquivo SQLCipher não encontrado.".to_string());
        }
        let conn = Self::open_configured_reader_connection(db_file, db_key)?;
        Self::run_three_pragmas_on_conn(&conn)?;
        Self::read_generation_meta_from_conn(&conn)
    }

    pub fn run_three_pragmas_on_conn(conn: &Connection) -> Result<(), String> {
        let mut cipher_stmt = conn
            .prepare("PRAGMA cipher_integrity_check;")
            .map_err(|e| format!("STORAGE_ERR_CRYPTO: Falha em cipher_integrity_check: {e}"))?;
        let cipher_issues: Vec<String> = cipher_stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| format!("STORAGE_ERR_CRYPTO: Erro ao ler cipher_integrity_check: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("STORAGE_ERR_CRYPTO: Página SQLCipher adulterada: {e}"))?;
        if !cipher_issues.is_empty() {
            return Err(format!(
                "STORAGE_ERR_CRYPTO: Falha HMAC/página em cipher_integrity_check ({} ocorrências).",
                cipher_issues.len()
            ));
        }

        let integrity: String = conn
            .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
            .map_err(|e| format!("STORAGE_ERR_DB: Falha em integrity_check: {e}"))?;
        if !integrity.eq_ignore_ascii_case("ok") {
            return Err(format!(
                "STORAGE_ERR_DB: Corrupção estrutural detectada em integrity_check: {integrity}"
            ));
        }

        let mut fk_stmt = conn
            .prepare("PRAGMA foreign_key_check;")
            .map_err(|e| format!("STORAGE_ERR_DB: Falha em foreign_key_check: {e}"))?;
        let fk_violations = fk_stmt
            .query_map([], |_| Ok(()))
            .map_err(|e| format!("STORAGE_ERR_DB: Erro ao consultar foreign_key_check: {e}"))?
            .count();
        if fk_violations > 0 {
            return Err(format!(
                "STORAGE_ERR_DB: Violação de integridade referencial detectada ({fk_violations} linhas)."
            ));
        }
        Ok(())
    }

    pub fn read_generation_meta_from_conn(conn: &Connection) -> Result<DbGenerationMeta, String> {
        conn.query_row(
            "SELECT vault_id, last_op_id, manifest_seq, schema_version, updated_utc
             FROM db_generation_meta
             WHERE id = 1",
            [],
            |r| {
                let seq_i64: i64 = r.get(2)?;
                let ver_u32: u32 = r.get(3)?;
                Ok(DbGenerationMeta {
                    vault_id: r.get(0)?,
                    last_op_id: r.get(1)?,
                    manifest_seq: u64::try_from(seq_i64).unwrap_or(0),
                    schema_version: ver_u32,
                    updated_utc: r.get(4)?,
                })
            },
        )
        .map_err(|e| {
            format!("STORAGE_ERR_DB: Metadados db_generation_meta ausentes ou inválidos: {e}")
        })
    }

    /// Abre o pool (`1` writer + `2` readers WAL), aplica as migrações das 18 tabelas e valida os 3 pragmas.
    pub fn open_and_initialize(
        &self,
        db_key: &[u8; 32],
        vault_id: &str,
        initial_manifest_seq: u64,
        now_utc: &str,
    ) -> Result<(), String> {
        ensure_private_dir(&self.db_dir)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao proteger pasta db/: {e}"))?;
        ensure_private_dir(&self.store_dir)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao proteger pasta store/: {e}"))?;
        ensure_private_dir(&self.store_dir.join("managed"))
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao proteger pasta store/managed/: {e}"))?;
        ensure_private_dir(&self.store_dir.join("encrypted")).map_err(|e| {
            format!("STORAGE_ERR_IO: Falha ao proteger pasta store/encrypted/: {e}")
        })?;
        ensure_private_dir(&self.db_dir.join("backups"))
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao proteger pasta db/backups/: {e}"))?;

        let mut writer = Self::open_configured_writer_connection(&self.db_path, db_key)?;
        StorageMigrationManager::run_migrations_and_seed(
            &mut writer,
            vault_id,
            initial_manifest_seq,
            &self.store_dir,
            now_utc,
        )?;
        Self::run_three_pragmas_on_conn(&writer)?;

        let mut readers = Vec::with_capacity(Self::MAX_WAL_READERS);
        for _ in 0..Self::MAX_WAL_READERS {
            readers.push(Self::open_configured_reader_connection(
                &self.db_path,
                db_key,
            )?);
        }

        let mut guard = self
            .state
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: Pool SQLCipher envenenado.".to_string())?;
        guard.writer = Some(writer);
        guard.readers = readers;
        guard.active_readers_checked_out = 0;
        guard.is_open = true;
        Ok(())
    }

    /// Executa uma operação serializada de escrita (`BEGIN IMMEDIATE` recomendado no callback) no único writer.
    pub fn with_writer<F, R>(&self, f: F) -> Result<R, String>
    where
        F: FnOnce(&mut Connection) -> Result<R, String>,
    {
        let mut guard = self
            .state
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: Pool SQLCipher envenenado.".to_string())?;
        if !guard.is_open {
            return Err("STORAGE_ERR_LOCKED: O banco Storage está fechado.".to_string());
        }
        let writer = guard.writer.as_mut().ok_or_else(|| {
            "STORAGE_ERR_LOCKED: Conexão writer SQLCipher indisponível.".to_string()
        })?;
        f(writer)
    }

    /// Executa uma consulta somente-leitura usando um dos até `2` leitores WAL concorrentes.
    pub async fn with_reader<F, R>(&self, f: F) -> Result<R, String>
    where
        F: FnOnce(&Connection) -> Result<R, String> + Send + 'static,
        R: Send + 'static,
    {
        let _permit = self
            .reader_semaphore
            .clone()
            .acquire_owned()
            .await
            .map_err(|_| "STORAGE_ERR_LOCKED: Semáforo de leitura encerrado.".to_string())?;

        let conn = {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| "STORAGE_ERR_INTERNAL: Pool SQLCipher envenenado.".to_string())?;
            if !guard.is_open {
                return Err("STORAGE_ERR_LOCKED: O banco Storage está fechado.".to_string());
            }
            let c = guard.readers.pop().ok_or_else(|| {
                "STORAGE_ERR_INTERNAL: Nenhum leitor WAL disponível no pool.".to_string()
            })?;
            guard.active_readers_checked_out += 1;
            c
        };

        // Executa em `spawn_blocking` devolvendo a conexão ao pool ao concluir.
        let (res, returned_conn) =
            tokio::task::spawn_blocking(move || -> (Result<R, String>, Connection) {
                let out = f(&conn);
                (out, conn)
            })
            .await
            .map_err(|e| format!("STORAGE_ERR_INTERNAL: Task de leitura SQLCipher falhou: {e}"))?;

        if let Ok(mut guard) = self.state.lock() {
            guard.active_readers_checked_out = guard.active_readers_checked_out.saturating_sub(1);
            if guard.is_open {
                guard.readers.push(returned_conn);
            }
        }
        res
    }

    /// Cria um backup consistente cifrado de `storage.sqlite` em `dest_bak_file` usando a Online Backup API
    /// do SQLCipher (`rusqlite::backup::Backup`) sob a mesma chave `db_key`.
    pub fn export_online_sqlcipher_backup(
        &self,
        db_key: &[u8; 32],
        dest_bak_file: &Path,
    ) -> Result<(), String> {
        if dest_bak_file.exists() {
            let _ = std::fs::remove_file(dest_bak_file);
        }
        self.with_writer(|src_conn| {
            let mut dst_conn = Self::open_configured_writer_connection(dest_bak_file, db_key)?;
            // Em cópia de backup estática, usamos journal DELETE para produzir um único arquivo autocontido sem sidecar -wal.
            dst_conn
                .execute_batch("PRAGMA journal_mode = DELETE;")
                .map_err(|e| {
                    format!("STORAGE_ERR_DB: Falha ao configurar journal do backup SQLCipher: {e}")
                })?;
            {
                let backup = Backup::new(src_conn, &mut dst_conn).map_err(|e| {
                    format!("STORAGE_ERR_DB: Falha ao iniciar Online Backup SQLCipher: {e}")
                })?;
                backup
                    .run_to_completion(128, Duration::from_millis(5), None)
                    .map_err(|e| {
                        format!("STORAGE_ERR_DB: Falha durante cópia Online Backup SQLCipher: {e}")
                    })?;
            }
            dst_conn
                .execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
                .ok();
            drop(dst_conn);
            set_private_file_permissions(dest_bak_file).map_err(|e| {
                format!("STORAGE_ERR_IO: Falha ao restringir permissão 0600 do backup: {e}")
            })?;
            Ok(())
        })?;

        let _ = Self::validate_file_three_pragmas(dest_bak_file, db_key)?;
        Ok(())
    }

    /// Estampa `db_generation_meta(id = 1)` em um arquivo SQLCipher `staged` antes de `COMMITTING_SWAP`.
    pub fn stamp_staged_generation_meta(
        staged_file: &Path,
        db_key: &[u8; 32],
        meta: &DbGenerationMeta,
    ) -> Result<(), String> {
        let seq_i64 = i64::try_from(meta.manifest_seq)
            .map_err(|_| "STORAGE_ERR_VALIDATION: manifest_seq excede limite.".to_string())?;
        let conn = Self::open_configured_writer_connection(staged_file, db_key)?;
        conn.execute(
            "INSERT INTO db_generation_meta (id, vault_id, last_op_id, manifest_seq, schema_version, updated_utc)
             VALUES (1, ?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
                vault_id = excluded.vault_id,
                last_op_id = excluded.last_op_id,
                manifest_seq = excluded.manifest_seq,
                schema_version = excluded.schema_version,
                updated_utc = excluded.updated_utc",
            params![
                meta.vault_id,
                meta.last_op_id,
                seq_i64,
                meta.schema_version,
                meta.updated_utc
            ],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: Falha ao gravar db_generation_meta no staged: {e}"))?;
        let _ =
            conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;");
        drop(conn);
        set_private_file_permissions(staged_file)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha de permissão no staged SQLite: {e}"))?;
        Ok(())
    }

    /// Fecha explicitamente todas as conexões SQLCipher (leitores WAL e writer), realizando checkpoint limpo.
    pub fn close_all(&self) {
        if let Ok(mut guard) = self.state.lock() {
            guard.is_open = false;
            guard.readers.clear();
            if let Some(writer) = guard.writer.take() {
                let _ = writer.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
                drop(writer);
            }
        }
    }
}
