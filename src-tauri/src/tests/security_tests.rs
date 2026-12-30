use crate::commands::get_device_status;
use crate::storage::{
    LocalDatabase, MigrationManager, RealEstateDatabase, RealEstateMigrationManager,
};

use serde_json::Value;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

// -----------------------------------------------------------------------------
// Helpers de teste
// -----------------------------------------------------------------------------

/// Diretório temporário exclusivo para um teste com garantia de limpeza RAII.
///
/// O diretório é removido automaticamente quando o valor sai de escopo,
/// inclusive quando uma asserção intermediária provoca um panic.
struct TestTempDir {
    path: PathBuf,
}

impl TestTempDir {
    fn new(prefix: &str) -> Self {
        let base_dir = std::env::temp_dir();

        for _ in 0..16 {
            let candidate = base_dir.join(format!(
                "devos_test_{}_{}_{}",
                prefix,
                std::process::id(),
                rand::random::<u128>()
            ));

            match fs::create_dir(&candidate) {
                Ok(()) => {
                    return Self { path: candidate };
                }
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                    // Tenta outro identificador em caso de colisão.
                }
                Err(error) => {
                    panic!(
                        "Não foi possível criar o diretório temporário '{}': {}",
                        candidate.display(),
                        error
                    );
                }
            }
        }

        panic!(
            "Não foi possível criar um diretório temporário exclusivo após várias tentativas para '{}'",
            prefix
        );
    }

    fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TestTempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

/// Resolve caminhos a partir da raiz do pacote Rust (src-tauri).
fn manifest_path(relative_path: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join(relative_path)
}

/// Lê e interpreta um arquivo JSON com mensagens contextuais de erro.
fn read_json(path: &Path) -> Value {
    let content = fs::read_to_string(path).unwrap_or_else(|error| {
        panic!(
            "Falha ao ler o arquivo JSON '{}': {}",
            path.display(),
            error
        )
    });

    serde_json::from_str(&content)
        .unwrap_or_else(|error| panic!("JSON inválido em '{}': {}", path.display(), error))
}

/// Conta objetos estruturais do esquema SQLite (tabelas, índices, triggers e views).
fn schema_object_count(conn: &rusqlite::Connection) -> rusqlite::Result<i64> {
    conn.query_row(
        "SELECT COUNT(*)
         FROM sqlite_master
         WHERE type IN ('table', 'index', 'trigger', 'view')
           AND name NOT LIKE 'sqlite_%'",
        [],
        |row| row.get(0),
    )
}

/// Valida explicitamente se a conexão SQLite está operando em modo WAL.
fn assert_wal_mode(conn: &rusqlite::Connection, database_name: &str) {
    let journal_mode: String = conn
        .query_row("PRAGMA journal_mode;", [], |row| row.get(0))
        .unwrap_or_else(|error| {
            panic!(
                "Falha ao consultar journal_mode do banco '{}': {}",
                database_name, error
            )
        });

    assert_eq!(
        journal_mode.to_ascii_lowercase(),
        "wal",
        "O banco '{}' deveria utilizar WAL, mas journal_mode retornou '{}'",
        database_name,
        journal_mode
    );
}

/// Confirma que uma tabela está ausente no banco especificado.
/// Apenas QueryReturnedNoRows é aceito como prova válida de ausência.
fn assert_table_absent(conn: &rusqlite::Connection, table_name: &str, database_name: &str) {
    let result: rusqlite::Result<i32> = conn.query_row(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1",
        [table_name],
        |row| row.get(0),
    );

    match result {
        Err(rusqlite::Error::QueryReturnedNoRows) => {
            // A tabela não existe, comprovando a segregação física.
        }
        Ok(_) => {
            panic!(
                "Violação de segregação: a tabela '{}' existe no banco '{}'",
                table_name, database_name
            );
        }
        Err(error) => {
            panic!(
                "Não foi possível verificar a ausência da tabela '{}' no banco '{}': {}",
                table_name, database_name, error
            );
        }
    }
}

/// Confirma que uma operação SQLite foi bloqueada especificamente por violação de restrição (Trigger).
fn assert_constraint_violation(result: rusqlite::Result<usize>, operation: &str) {
    match result {
        Err(rusqlite::Error::SqliteFailure(sqlite_error, _))
            if sqlite_error.code == rusqlite::ErrorCode::ConstraintViolation =>
        {
            // Bloqueio correto pelo trigger de imutabilidade.
        }
        Err(error) => {
            panic!(
                "{} falhou por motivo diferente da violação de restrição esperada: {}",
                operation, error
            );
        }
        Ok(rows_affected) => {
            panic!(
                "{} foi permitida (afetou {} linhas), mas deveria ter sido rejeitada pelo trigger",
                operation, rows_affected
            );
        }
    }
}

// -----------------------------------------------------------------------------
// Testes de status e permissões Tauri
// -----------------------------------------------------------------------------

#[test]
fn test_get_device_status_returns_uninitialized() {
    let status = get_device_status();
    assert!(!status.enrolled);
    assert_eq!(status.status, "UNINITIALIZED");
}

#[test]
fn test_capabilities_zero_privilege_maintained() {
    let capability_path = manifest_path("capabilities/default.json");
    let parsed = read_json(&capability_path);

    assert_eq!(
        parsed.get("identifier").and_then(Value::as_str),
        Some("default"),
        "A capability padrão deve possuir identifier = 'default'"
    );

    let permissions = parsed
        .get("permissions")
        .and_then(Value::as_array)
        .expect("O campo 'permissions' deve ser um array");

    assert!(
        permissions.is_empty(),
        "A capability padrão deve manter Zero Privilégio (permissions vazio), mas continha: {:?}",
        permissions
    );
}

#[test]
fn test_command_acl_manifest_autogenerated() {
    let autogen_path = manifest_path("permissions/autogenerated/get_device_status.toml");
    let content = fs::read_to_string(&autogen_path)
        .unwrap_or_else(|error| panic!("Falha ao ler '{}': {}", autogen_path.display(), error));

    assert!(
        content
            .lines()
            .any(|line| line.trim() == r#"identifier = "allow-get-device-status""#),
        "O TOML deve declarar a permissão allow-get-device-status"
    );

    assert!(
        content
            .lines()
            .any(|line| line.trim() == r#"commands.allow = ["get_device_status"]"#),
        "A permissão allow-get-device-status deve autorizar get_device_status"
    );

    assert!(
        content
            .lines()
            .any(|line| line.trim() == r#"identifier = "deny-get-device-status""#),
        "O TOML deve declarar a permissão deny-get-device-status"
    );

    assert!(
        content
            .lines()
            .any(|line| line.trim() == r#"commands.deny = ["get_device_status"]"#),
        "A permissão deny-get-device-status deve negar get_device_status"
    );

    let acl_manifest_path = manifest_path("gen/schemas/acl-manifests.json");
    let manifest_json = read_json(&acl_manifest_path);

    let app_acl = manifest_json
        .get("__app-acl__")
        .expect("__app-acl__ deve existir em acl-manifests.json");

    let default_permission = app_acl
        .get("default_permission")
        .expect("O campo default_permission deve existir");

    assert!(
        default_permission.is_null(),
        "default_permission deve ser nulo para evitar concessões implícitas"
    );

    let permissions = app_acl
        .get("permissions")
        .and_then(Value::as_object)
        .expect("O campo permissions deve ser um objeto na ACL gerada");

    assert!(
        permissions.contains_key("allow-get-device-status"),
        "allow-get-device-status deve estar registrado na ACL do aplicativo"
    );
}

#[test]
fn test_cockpit_real_estate_capability_file_exists() {
    let capability_path = manifest_path("capabilities/cockpit-real-estate.json");
    let parsed = read_json(&capability_path);

    assert_eq!(
        parsed.get("identifier").and_then(Value::as_str),
        Some("cockpit-real-estate"),
        "O identificador da capability deve ser cockpit-real-estate"
    );

    let windows = parsed
        .get("windows")
        .and_then(Value::as_array)
        .expect("O campo windows deve ser um array");

    assert!(
        windows.iter().any(|window| window.as_str() == Some("main")),
        "A capability do Cockpit deve estar associada à janela main"
    );

    let permissions = parsed
        .get("permissions")
        .and_then(Value::as_array)
        .expect("O campo permissions deve ser um array");

    for expected_permission in [
        "allow-get-real-estate-stats",
        "allow-preview-real-estate-import",
        "allow-execute-real-estate-import",
    ] {
        assert!(
            permissions
                .iter()
                .any(|permission| permission.as_str() == Some(expected_permission)),
            "A capability do Cockpit deve conter a permissão '{}'",
            expected_permission
        );
    }
}

#[test]
fn test_node_edition_excludes_cockpit_real_estate_capability() {
    let node_conf_path = manifest_path("tauri.node.conf.json");
    let parsed = read_json(&node_conf_path);

    let capabilities = parsed
        .get("app")
        .and_then(|app| app.get("security"))
        .and_then(|security| security.get("capabilities"))
        .and_then(Value::as_array)
        .expect("app.security.capabilities deve existir como array em tauri.node.conf.json");

    let has_cockpit_real_estate = capabilities
        .iter()
        .any(|capability| capability.as_str() == Some("cockpit-real-estate"));

    assert!(
        !has_cockpit_real_estate,
        "VIOLAÇÃO DE SEGURANÇA: A edição Node não deve conter a capability 'cockpit-real-estate'"
    );

    let has_desktop_vault = capabilities
        .iter()
        .any(|capability| capability.as_str() == Some("desktop-vault"));

    assert!(
        has_desktop_vault,
        "A edição Node deve conter a capability 'desktop-vault'"
    );
}

// -----------------------------------------------------------------------------
// Testes de persistência e ciclo de vida das migrações
// -----------------------------------------------------------------------------

#[test]
fn test_persistence_initialization_and_single_migration_lifecycle() {
    let temp_dir = TestTempDir::new("centralized_db");

    // 1. Inicializa o banco do cofre
    let vault_db = LocalDatabase::new(temp_dir.path().join("devos_vault"));

    MigrationManager::run_migrations(&vault_db)
        .expect("A migração inicial do cofre deve ser executada");

    let vault_schema_after_first = {
        let conn = vault_db
            .get_connection()
            .expect("Deve ser possível abrir o banco do cofre após a migração");
        schema_object_count(&conn).expect("Deve ser possível contar objetos do cofre")
    };

    MigrationManager::run_migrations(&vault_db)
        .expect("A repetição da migração do cofre deve ser aceita e idempotente");

    let vault_schema_after_second = {
        let conn = vault_db
            .get_connection()
            .expect("Deve ser possível reabrir o banco do cofre");
        schema_object_count(&conn)
            .expect("Deve ser possível contar objetos do cofre após repetição")
    };

    assert_eq!(
        vault_schema_after_first, vault_schema_after_second,
        "A repetição das migrações do cofre não deve alterar a contagem de objetos do esquema"
    );

    // 2. Inicializa o banco cadastral
    let real_estate_db = RealEstateDatabase::new(temp_dir.path().join("real_estate"));

    RealEstateMigrationManager::run_migrations(&real_estate_db)
        .expect("A migração inicial do cadastro deve ser executada");

    let re_schema_after_first = {
        let conn = real_estate_db
            .get_connection()
            .expect("Deve ser possível abrir o banco cadastral após a migração");
        schema_object_count(&conn).expect("Deve ser possível contar objetos do cadastro")
    };

    RealEstateMigrationManager::run_migrations(&real_estate_db)
        .expect("A repetição da migração cadastral deve ser aceita e idempotente");

    let re_schema_after_second = {
        let conn = real_estate_db
            .get_connection()
            .expect("Deve ser possível reabrir o banco cadastral");
        schema_object_count(&conn)
            .expect("Deve ser possível contar objetos do cadastro após repetição")
    };

    assert_eq!(
        re_schema_after_first, re_schema_after_second,
        "A repetição das migrações cadastrais não deve alterar o esquema"
    );

    // 3. Valida foreign_keys ativas e modo WAL em ambas as conexões
    let conn_vault = vault_db
        .get_connection()
        .expect("A conexão com o cofre deve abrir");

    let fk_vault: i32 = conn_vault
        .query_row("PRAGMA foreign_keys;", [], |row| row.get(0))
        .expect("Deve ser possível consultar foreign_keys no cofre");

    assert_eq!(fk_vault, 1, "Foreign keys devem estar ativas no cofre");
    assert_wal_mode(&conn_vault, "devos_vault.sqlite");

    let conn_real_estate = real_estate_db
        .get_connection()
        .expect("A conexão com o cadastro deve abrir");

    let fk_real_estate: i32 = conn_real_estate
        .query_row("PRAGMA foreign_keys;", [], |row| row.get(0))
        .expect("Deve ser possível consultar foreign_keys no cadastro");

    assert_eq!(
        fk_real_estate, 1,
        "Foreign keys devem estar ativas no cadastro"
    );
    assert_wal_mode(&conn_real_estate, "real_estate.sqlite");
}

// -----------------------------------------------------------------------------
// Testes de imutabilidade dos eventos de auditoria
// -----------------------------------------------------------------------------

#[test]
fn test_audit_events_immutability_trigger() {
    let temp_dir = TestTempDir::new("audit_trigger");
    let real_estate_db = RealEstateDatabase::new(temp_dir.path().to_path_buf());

    RealEstateMigrationManager::run_migrations(&real_estate_db)
        .expect("As migrações do banco cadastral devem ser executadas");

    let conn = real_estate_db
        .get_connection()
        .expect("Deve ser possível abrir a conexão do banco cadastral");

    // Insere um evento de auditoria
    conn.execute(
        "INSERT INTO audit_events
         (event_type, entity_type, entity_id, details_json, performed_by)
         VALUES ('TEST_EVENT', 'TEST_ENTITY', '1', '{}', 'TEST_USER');",
        [],
    )
    .expect("A inserção de um evento de auditoria deve ser permitida");

    // Utiliza o ID real da linha recém-inserida
    let event_id = conn.last_insert_rowid();

    // UPDATE deve ser rejeitado pelo trigger de imutabilidade com ConstraintViolation
    let update_result = conn.execute(
        "UPDATE audit_events SET performed_by = 'HACKER' WHERE id = ?1;",
        [event_id],
    );

    assert_constraint_violation(update_result, "UPDATE em audit_events");

    // DELETE também deve ser rejeitado pelo trigger
    let delete_result = conn.execute("DELETE FROM audit_events WHERE id = ?1;", [event_id]);

    assert_constraint_violation(delete_result, "DELETE em audit_events");
}

// -----------------------------------------------------------------------------
// Testes de segregação física dos bancos
// -----------------------------------------------------------------------------

#[test]
fn test_vault_and_real_estate_physical_segregation() {
    let temp_dir = TestTempDir::new("segregation");

    let vault_db = LocalDatabase::new(temp_dir.path().join("devos_vault"));
    let real_estate_db = RealEstateDatabase::new(temp_dir.path().join("real_estate"));

    MigrationManager::run_migrations(&vault_db)
        .expect("As migrações do cofre devem ser executadas");

    RealEstateMigrationManager::run_migrations(&real_estate_db)
        .expect("As migrações do cadastro devem ser executadas");

    // Confirma que os bancos utilizam arquivos físicos diferentes
    assert_ne!(
        vault_db.db_path(),
        real_estate_db.db_path(),
        "O cofre e o cadastro devem usar arquivos de banco separados"
    );

    assert!(
        vault_db.db_path().ends_with("devos_vault.sqlite"),
        "O caminho do banco do cofre deve terminar em devos_vault.sqlite"
    );

    assert!(
        real_estate_db.db_path().ends_with("real_estate.sqlite"),
        "O caminho do banco cadastral deve terminar em real_estate.sqlite"
    );

    assert!(
        vault_db.db_path().exists(),
        "O arquivo físico do banco do cofre deve existir"
    );

    assert!(
        real_estate_db.db_path().exists(),
        "O arquivo físico do banco cadastral deve existir"
    );

    // Verifica que tabelas específicas não vazaram entre os bancos
    let conn_vault = vault_db
        .get_connection()
        .expect("Deve ser possível abrir o banco do cofre");

    assert_table_absent(&conn_vault, "properties", "devos_vault.sqlite");

    let conn_real_estate = real_estate_db
        .get_connection()
        .expect("Deve ser possível abrir o banco cadastral");

    assert_table_absent(&conn_real_estate, "vault_header", "real_estate.sqlite");
}

// -----------------------------------------------------------------------------
// Etapa 1 do Saneamento — Regressão SQLCipher, VACUUM INTO, Backup Online e Cockpit
// -----------------------------------------------------------------------------

#[test]
fn test_stage1_sqlcipher_vacuum_into_vault_roundtrip_real_estate_and_online_backup() {
    use crate::commands::step_up::{MaintenanceLock, StepUpLimiter};
    use crate::commands::vault_commands::{export_vault_backup_inner, restore_vault_backup_inner};
    use crate::modules::vault::VaultSession;
    use crate::modules::vault::access_control::VaultHeaderV2;
    use zeroize::Zeroizing;

    let temp_dir = TestTempDir::new("stage1_sqlcipher");

    // 1. Abertura, migrações WAL e round-trip completo `export_vault_backup_inner` (`VACUUM INTO ?1`)
    //    + `restore_vault_backup_inner` em `devos_vault.sqlite` sob o motor SQLCipher.
    let vault_db = LocalDatabase::new(temp_dir.path().join("devos_vault"));
    MigrationManager::run_migrations(&vault_db)
        .expect("Migrações do devos_vault.sqlite devem executar sob SQLCipher");

    let master_pw = "DevOS#Stage1!SqlCipher2026";
    let (header_v2, dek) = VaultHeaderV2::init(master_pw, "devos-desktop")
        .expect("Inicialização criptográfica V2 deve suceder");
    vault_db
        .save_header_v2(&header_v2)
        .expect("Gravação de header_v2 deve suceder");

    let session = VaultSession::new();
    let epoch = session.current_epoch();
    session
        .unlock_with_dek(epoch, Zeroizing::new(*dek))
        .expect("Desbloqueio da sessão V2 deve suceder");

    {
        let conn = vault_db
            .get_connection()
            .expect("Conexão com devos_vault.sqlite deve abrir");
        assert_wal_mode(&conn, "devos_vault.sqlite");
        conn.execute(
            "INSERT INTO local_dids
             (did, method, public_key, derivation_scheme, derivation_path, key_version, is_primary, created_at)
             VALUES (?1, 'key', ?2, 'ed25519-slip0010', 'm/44''/0''/0''', 1, 1, 1735430400);",
            rusqlite::params!["did:key:zStage1BeforeBackup", vec![0x42u8; 32]],
        )
        .expect("Inserção de DID sentinela pré-backup deve suceder");
    }

    let limiter = StepUpLimiter::default();
    let maintenance = MaintenanceLock::default();
    let backup_file = temp_dir.path().join("vault_stage1_backup.devosvault");
    let exported_len = export_vault_backup_inner(
        &vault_db,
        &session,
        &limiter,
        master_pw.to_string(),
        backup_file.to_string_lossy().into_owned(),
    )
    .expect("export_vault_backup_inner (VACUUM INTO ?1) deve funcionar sob SQLCipher");
    assert!(
        exported_len > 0,
        "Arquivo de backup exportado não pode ser vazio"
    );
    assert!(
        backup_file.with_extension("manifest.json").is_file(),
        "Manifesto autenticado .manifest.json deve existir"
    );

    // Altera o banco após o backup para comprovar restauração efetiva do estado anterior
    {
        let conn = vault_db.get_connection().unwrap();
        conn.execute(
            "INSERT INTO local_dids
             (did, method, public_key, derivation_scheme, derivation_path, key_version, is_primary, created_at)
             VALUES (?1, 'key', ?2, 'ed25519-slip0010', 'm/44''/0''/1''', 1, 0, 1735430500);",
            rusqlite::params!["did:key:zStage1AfterBackup", vec![0x99u8; 32]],
        )
        .unwrap();
        let count_after_mut: i64 = conn
            .query_row("SELECT COUNT(*) FROM local_dids", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count_after_mut, 2);
    }

    let restored = restore_vault_backup_inner(
        &vault_db,
        &session,
        &maintenance,
        &limiter,
        master_pw.to_string(),
        backup_file.to_string_lossy().into_owned(),
    )
    .expect("restore_vault_backup_inner deve restaurar o snapshot VACUUM INTO sob SQLCipher");
    assert!(restored);
    assert!(
        !session.is_unlocked(),
        "A sessão deve ser bloqueada automaticamente após restore_vault_backup_inner"
    );

    {
        let conn = vault_db.get_connection().unwrap();
        assert_wal_mode(&conn, "devos_vault.sqlite pós-restore");
        let dids: Vec<String> = {
            let mut stmt = conn.prepare("SELECT did FROM local_dids").unwrap();
            stmt.query_map([], |r| r.get(0))
                .unwrap()
                .collect::<Result<Vec<_>, _>>()
                .unwrap()
        };
        assert_eq!(dids, vec!["did:key:zStage1BeforeBackup".to_string()]);
    }

    // 2. Não-regressão de `real_estate.sqlite` (Cockpit) sob o motor SQLCipher sem chave
    let real_estate_db = RealEstateDatabase::new(temp_dir.path().join("real_estate"));
    RealEstateMigrationManager::run_migrations(&real_estate_db).expect(
        "Migrações do real_estate.sqlite (Cockpit) não devem sofrer regressão sob SQLCipher",
    );
    {
        let re_conn = real_estate_db.get_connection().unwrap();
        assert_wal_mode(&re_conn, "real_estate.sqlite");
        re_conn
            .execute(
                "INSERT INTO audit_events
                 (event_type, entity_type, entity_id, details_json, performed_by)
                 VALUES ('STAGE1_CHECK', 'SYSTEM', 'cockpit-1', '{\"sqlcipher\":true}', 'CI');",
                [],
            )
            .expect("Escrita em real_estate.sqlite deve funcionar normalmente");
        let integrity: String = re_conn
            .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
            .unwrap();
        assert_eq!(integrity.to_ascii_lowercase(), "ok");
    }

    // 3. Banco SQLCipher cifrado (`PRAGMA key = "x'...'"`), Online Backup API e `PRAGMA cipher_integrity_check`
    let cipher_hex_key = "0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20";
    let pragma_key_sql = format!("PRAGMA key = \"x'{cipher_hex_key}'\";");
    let enc_db_path = temp_dir.path().join("encrypted_storage_probe.sqlite");
    let enc_backup_path = temp_dir.path().join("encrypted_storage_backup.sqlite");

    {
        let src_conn = rusqlite::Connection::open(&enc_db_path)
            .expect("Abertura inicial do banco SQLCipher deve suceder");
        src_conn
            .execute_batch(&pragma_key_sql)
            .expect("Aplicação de PRAGMA key raw-hex de 256 bits deve suceder");

        let cipher_version: String = src_conn
            .query_row("PRAGMA cipher_version;", [], |r| r.get(0))
            .expect("PRAGMA cipher_version deve estar disponível com bundled-sqlcipher");
        assert!(
            !cipher_version.trim().is_empty(),
            "cipher_version não pode ser vazio"
        );

        src_conn
            .execute_batch(
                "PRAGMA journal_mode = WAL;
                 CREATE TABLE custody_probe (id INTEGER PRIMARY KEY, label TEXT NOT NULL);
                 INSERT INTO custody_probe (label) VALUES ('bloco-cifrado-1'), ('bloco-cifrado-2');",
            )
            .expect("DDL/DML em banco SQLCipher WAL deve suceder");

        // Online Backup API (feature = "backup") entre dois bancos SQLCipher cifrados
        let mut dst_conn = rusqlite::Connection::open(&enc_backup_path)
            .expect("Abertura do destino de backup SQLCipher deve suceder");
        dst_conn
            .execute_batch(&pragma_key_sql)
            .expect("PRAGMA key no destino do Online Backup deve suceder");

        {
            let backup = rusqlite::backup::Backup::new(&src_conn, &mut dst_conn)
                .expect("Inicialização da Online Backup API no SQLCipher deve suceder");
            backup
                .run_to_completion(32, std::time::Duration::from_millis(0), None)
                .expect("Execução completa do Online Backup cifrado deve suceder");
        }

        // `PRAGMA cipher_integrity_check` retorna 0 linhas quando todas as páginas passam no HMAC
        let mut stmt = dst_conn
            .prepare("PRAGMA cipher_integrity_check;")
            .expect("PRAGMA cipher_integrity_check deve compilar");
        let corruption_rows: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert!(
            corruption_rows.is_empty(),
            "PRAGMA cipher_integrity_check não deve apontar corrupção em backup íntegro: {corruption_rows:?}"
        );

        let copied_count: i64 = dst_conn
            .query_row("SELECT COUNT(*) FROM custody_probe", [], |r| r.get(0))
            .expect("Consulta no banco copiado via Online Backup deve retornar linhas");
        assert_eq!(copied_count, 2);
    }

    // Verifica que os bytes em disco NÃO contêm cabeçalho SQLite em claro e que abrir sem chave falha
    for encrypted_file in [&enc_db_path, &enc_backup_path] {
        let raw_bytes = fs::read(encrypted_file).expect("Arquivo SQLCipher deve existir em disco");
        assert!(
            raw_bytes.len() >= 4096,
            "Banco SQLCipher deve ter ao menos 1 página gravada"
        );
        assert!(
            !raw_bytes.starts_with(b"SQLite format 3\0"),
            "Cabeçalho SQLite em texto claro NÃO pode aparecer em arquivo SQLCipher ('{}')",
            encrypted_file.display()
        );

        let unauth_conn = rusqlite::Connection::open(encrypted_file).unwrap();
        let unauth_read: rusqlite::Result<i64> =
            unauth_conn.query_row("SELECT COUNT(*) FROM sqlite_master", [], |r| r.get(0));
        assert!(
            unauth_read.is_err(),
            "Leitura sem PRAGMA key deve falhar em banco SQLCipher"
        );
    }

    // Corrompe 1 byte na página 2 do backup cifrado e comprova que `PRAGMA cipher_integrity_check` detecta adulteração HMAC
    let tampered_path = temp_dir.path().join("encrypted_storage_tampered.sqlite");
    let mut tampered_bytes = fs::read(&enc_backup_path).unwrap();
    let target_offset = tampered_bytes.len() - 64;
    tampered_bytes[target_offset] ^= 0xFF;
    fs::write(&tampered_path, &tampered_bytes).unwrap();

    let tampered_conn = rusqlite::Connection::open(&tampered_path).unwrap();
    tampered_conn.execute_batch(&pragma_key_sql).unwrap();
    let mut stmt = tampered_conn
        .prepare("PRAGMA cipher_integrity_check;")
        .unwrap();
    let detected_issues: Vec<String> = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap();
    assert!(
        !detected_issues.is_empty(),
        "PRAGMA cipher_integrity_check deve detectar adulteração de bytes no arquivo SQLCipher"
    );
}

// -----------------------------------------------------------------------------
// Etapa 2 do Saneamento — Ausência de Comandos Legados/dialog:* e Backups _native (.devosvault)
// -----------------------------------------------------------------------------

#[test]
fn test_stage2_legacy_free_path_commands_and_dialog_acl_absent_everywhere() {
    for rel in [
        "src/lib.rs",
        "build.rs",
        "capabilities/default.json",
        "capabilities/desktop-vault.json",
        "capabilities/cockpit-real-estate.json",
        "../src/platform/tauri/ipfs/ipfs-bridge.ts",
        "../src/platform/tauri/vault/vault-bridge.ts",
    ] {
        let full = manifest_path(rel);
        let content = fs::read_to_string(&full)
            .unwrap_or_else(|e| panic!("Falha ao ler '{}': {e}", full.display()));

        for forbidden in [
            "ipfs_upload_file",
            "ipfs_download_file",
            "allow-ipfs-upload-file",
            "allow-ipfs-download-file",
            "allow-export-vault-backup\"",
            "allow-restore-vault-backup\"",
        ] {
            assert!(
                !content.contains(forbidden),
                "Critério B.4 #7 violado: '{forbidden}' ainda aparece em '{}'",
                full.display()
            );
        }

        if rel.starts_with("capabilities/") {
            assert!(
                !content.contains("dialog:"),
                "Critério B.4 #7 violado: permissão WebView 'dialog:*' não pode existir em '{}'",
                full.display()
            );
        }
    }

    let desktop_vault = read_json(&manifest_path("capabilities/desktop-vault.json"));
    let perms = desktop_vault["permissions"]
        .as_array()
        .expect("permissions deve ser array");
    for required in [
        "allow-export-vault-backup-native",
        "allow-restore-vault-backup-native",
        "allow-ipfs-publish-public",
        "allow-ipfs-download-public-native",
    ] {
        assert!(
            perms.iter().any(|p| p.as_str() == Some(required)),
            "desktop-vault.json deve declarar '{required}'"
        );
    }
}

#[tokio::test]
async fn test_stage2_vault_backup_native_enforces_devosvault_extension_sidecar_and_cancellation() {
    use crate::commands::real_estate_commands::select_spreadsheet_file_with_dialog;
    use crate::commands::step_up::{MaintenanceLock, StepUpLimiter};
    use crate::commands::vault_commands::{
        export_vault_backup_inner, export_vault_backup_native_with_dialog,
        restore_vault_backup_inner, restore_vault_backup_native_with_dialog,
    };
    use crate::modules::ipfs::content::{
        clear_runtime_app_data_dir_for_test, register_runtime_app_data_dir, validate_user_file_path,
    };
    use crate::modules::vault::VaultSession;
    use crate::modules::vault::access_control::VaultHeaderV2;
    use crate::shared::dialog_port::FakeDialogPort;
    use std::sync::Arc;
    use zeroize::Zeroizing;

    let temp_dir = TestTempDir::new("stage2_vault_native");

    // 0. Verifica que o `setup()` do `lib.rs` registra `app_data_dir` no boot e que `register_runtime_app_data_dir` bloqueia upload/download
    let lib_rs = fs::read_to_string(manifest_path("src/lib.rs")).unwrap();
    assert!(
        lib_rs.contains("register_runtime_app_data_dir(app_data_dir.clone())"),
        "setup() de src/lib.rs deve registrar app_data_dir na denylist logo no boot"
    );
    let boot_app_data = temp_dir.path().join("custom_boot_app_data");
    fs::create_dir_all(&boot_app_data).unwrap();
    let boot_secret = boot_app_data.join("boot_secret.sqlite");
    fs::write(&boot_secret, b"boot-protected").unwrap();
    register_runtime_app_data_dir(boot_app_data.clone());
    let boot_up_blocked = validate_user_file_path(&boot_secret, true).is_err();
    let boot_dl_blocked = validate_user_file_path(&boot_app_data.join("out.bin"), false).is_err();
    clear_runtime_app_data_dir_for_test();
    assert!(boot_up_blocked && boot_dl_blocked);

    let vault_db = Arc::new(LocalDatabase::new(temp_dir.path().join("devos_vault")));
    MigrationManager::run_migrations(&vault_db).unwrap();

    let pw = "DevOS#Stage2!NativeDialog2026";
    let (header_v2, dek) = VaultHeaderV2::init(pw, "devos-desktop").unwrap();
    vault_db.save_header_v2(&header_v2).unwrap();

    let session = Arc::new(VaultSession::new());
    let epoch = session.current_epoch();
    session
        .unlock_with_dek(epoch, Zeroizing::new(*dek))
        .unwrap();

    let limiter = Arc::new(StepUpLimiter::default());
    let maintenance = Arc::new(MaintenanceLock::default());

    // 1. Cancelar diálogo de exportação retorna `cancelled: true, ok: false`
    let cancel_export = FakeDialogPort::new(None, None, false);
    let r_cancel = export_vault_backup_native_with_dialog(
        session.is_unlocked(),
        &cancel_export,
        pw.to_string(),
        {
            let db = Arc::clone(&vault_db);
            let sess = Arc::clone(&session);
            let lim = Arc::clone(&limiter);
            move |p, dest| export_vault_backup_inner(&db, &sess, &lim, p, dest)
        },
    )
    .await
    .unwrap();
    assert!(r_cancel.cancelled && !r_cancel.ok && r_cancel.bytes.is_none());

    // 2. Extensão inválida (.bak) é rejeitada no export_vault_backup_native
    let bad_ext_dlg = FakeDialogPort::new(None, Some(temp_dir.path().join("wrong.bak")), true);
    assert!(
        export_vault_backup_native_with_dialog(
            session.is_unlocked(),
            &bad_ext_dlg,
            pw.to_string(),
            {
                let db = Arc::clone(&vault_db);
                let sess = Arc::clone(&session);
                let lim = Arc::clone(&limiter);
                move |p, dest| export_vault_backup_inner(&db, &sess, &lim, p, dest)
            },
        )
        .await
        .is_err()
    );

    // 3. Exportação válida com `.devosvault` executa em `spawn_blocking` e gera arquivo + sidecar `.manifest.json`
    let valid_backup = temp_dir.path().join("cofre_stage2.devosvault");
    let ok_export_dlg = FakeDialogPort::new(None, Some(valid_backup.clone()), true);
    let exported = export_vault_backup_native_with_dialog(
        session.is_unlocked(),
        &ok_export_dlg,
        pw.to_string(),
        {
            let db = Arc::clone(&vault_db);
            let sess = Arc::clone(&session);
            let lim = Arc::clone(&limiter);
            move |p, dest| export_vault_backup_inner(&db, &sess, &lim, p, dest)
        },
    )
    .await
    .unwrap();
    assert!(!exported.cancelled && exported.ok && exported.bytes.unwrap_or(0) > 0);
    let sidecar = valid_backup.with_extension("manifest.json");
    assert!(valid_backup.is_file() && sidecar.is_file());

    // 4. Restauração nativa concluída em `spawn_blocking` quando `.devosvault` + `.manifest.json` presentes e confirmada
    let confirm_restore_dlg = FakeDialogPort::new(Some(valid_backup.clone()), None, true);
    let restored =
        restore_vault_backup_native_with_dialog(&confirm_restore_dlg, pw.to_string(), None, {
            let db = Arc::clone(&vault_db);
            let sess = Arc::clone(&session);
            let maint = Arc::clone(&maintenance);
            let lim = Arc::clone(&limiter);
            move |p, src| restore_vault_backup_inner(&db, &sess, &maint, &lim, p, src)
        })
        .await
        .unwrap();
    assert!(!restored.cancelled && restored.ok);

    // 5. Se o sidecar `.manifest.json` for removido, `restore_vault_backup_native` recusa antes mesmo de pedir confirmação
    fs::remove_file(&sidecar).unwrap();
    let missing_sidecar_dlg = FakeDialogPort::new(Some(valid_backup.clone()), None, true);
    assert!(
        restore_vault_backup_native_with_dialog(&missing_sidecar_dlg, pw.to_string(), None, {
            let db = Arc::clone(&vault_db);
            let sess = Arc::clone(&session);
            let maint = Arc::clone(&maintenance);
            let lim = Arc::clone(&limiter);
            move |p, src| restore_vault_backup_inner(&db, &sess, &maint, &lim, p, src)
        },)
        .await
        .is_err()
    );

    // 6. `select_spreadsheet_file_with_dialog` aceita `.xlsx` legítimo e recusa extensão inválida
    let valid_xlsx = temp_dir.path().join("loteamento.xlsx");
    fs::write(&valid_xlsx, b"xlsx-placeholder").unwrap();
    let xlsx_dlg = FakeDialogPort::new(Some(valid_xlsx.clone()), None, true);
    let picked = select_spreadsheet_file_with_dialog(&xlsx_dlg)
        .await
        .unwrap();
    assert_eq!(picked, Some(valid_xlsx.to_string_lossy().into_owned()));

    let bad_sheet = temp_dir.path().join("nao_planilha.csv");
    fs::write(&bad_sheet, b"a,b").unwrap();
    let bad_sheet_dlg = FakeDialogPort::new(Some(bad_sheet), None, true);
    assert!(
        select_spreadsheet_file_with_dialog(&bad_sheet_dlg)
            .await
            .is_err()
    );
}

// -----------------------------------------------------------------------------
// Fase 1A — Isolamento Node vs Cockpit (`node-storage.json`), ACL de Eventos e Paridade 1:1
// -----------------------------------------------------------------------------

#[test]
fn test_phase1a_node_storage_capability_isolated_and_event_acl_least_privilege() {
    use std::collections::BTreeSet;

    // 1. `node-storage.json` deve existir e declarar exatamente os 15 comandos reais da Fase 1A
    let node_storage = read_json(&manifest_path("capabilities/node-storage.json"));
    assert_eq!(
        node_storage.get("identifier").and_then(Value::as_str),
        Some("node-storage")
    );
    let node_storage_perms: BTreeSet<String> = node_storage["permissions"]
        .as_array()
        .expect("permissions deve ser array")
        .iter()
        .filter_map(Value::as_str)
        .map(ToOwned::to_owned)
        .collect();

    let expected_storage_cmds = [
        // Fase 1A (15 comandos)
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
        // Fase 1B (11 comandos)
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
        // Fase 2 (13 comandos — 1ª Entrega Comercial)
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
        // Fase 3 (11 comandos — Google Drive, .dvss, Exclusão Segura de Original)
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
        // Fase 4 (2 comandos — Armazenamento Gerenciado ASPPIBRA & Restore Remoto)
        "storage_connect_asppibra_provider",
        "restore_begin_asppibra_provider",
    ];
    let expected_perms: BTreeSet<String> = expected_storage_cmds
        .iter()
        .map(|c| format!("allow-{}", c.replace('_', "-")))
        .collect();
    assert_eq!(
        node_storage_perms, expected_perms,
        "node-storage.json deve conter exatamente as 52 permissões reais (15 F1A + 11 F1B + 13 F2 + 11 F3 + 2 F4, zero stubs)"
    );

    // 2. Inclusão de `node-storage` apenas em `tauri.conf.json` e `tauri.node.conf.json`;
    //    EXCLUSÃO ESTRITA em `tauri.cockpit.conf.json`
    for node_conf in ["tauri.conf.json", "tauri.node.conf.json"] {
        let parsed = read_json(&manifest_path(node_conf));
        let caps = parsed["app"]["security"]["capabilities"]
            .as_array()
            .unwrap_or_else(|| panic!("capabilities ausente em {node_conf}"));
        assert!(
            caps.iter().any(|c| c.as_str() == Some("node-storage")),
            "{node_conf} deve referenciar 'node-storage'"
        );
    }

    let cockpit_conf = read_json(&manifest_path("tauri.cockpit.conf.json"));
    let cockpit_caps = cockpit_conf["app"]["security"]["capabilities"]
        .as_array()
        .expect("capabilities deve existir em tauri.cockpit.conf.json");
    assert!(
        !cockpit_caps
            .iter()
            .any(|c| c.as_str() == Some("node-storage")),
        "VIOLAÇÃO DE SEGURANÇA: tauri.cockpit.conf.json NÃO pode incluir 'node-storage'"
    );

    // 3. `desktop-vault.json` permite apenas `core:event:allow-listen` e `core:event:allow-unlisten`;
    //    nenhuma capability pode conter `core:event:allow-emit`, `core:event:default` ou `dialog:*`
    let desktop_vault = read_json(&manifest_path("capabilities/desktop-vault.json"));
    let dv_perms = desktop_vault["permissions"].as_array().unwrap();
    for required_evt in ["core:event:allow-listen", "core:event:allow-unlisten"] {
        assert!(
            dv_perms.iter().any(|p| p.as_str() == Some(required_evt)),
            "desktop-vault.json deve conter '{required_evt}'"
        );
    }
    for cap_file in [
        "capabilities/default.json",
        "capabilities/desktop-vault.json",
        "capabilities/cockpit-real-estate.json",
        "capabilities/node-storage.json",
    ] {
        let raw = fs::read_to_string(manifest_path(cap_file)).unwrap();
        for forbidden in ["core:event:allow-emit", "core:event:default", "dialog:"] {
            assert!(
                !raw.contains(forbidden),
                "VIOLAÇÃO DE ACL: '{forbidden}' proibido em {cap_file}"
            );
        }
    }

    // 4. Paridade estrita 1:1 dos 39 comandos (15 F1A + 11 F1B + 13 F2) entre `build.rs`, handlers e `lib.rs`
    let build_rs = fs::read_to_string(manifest_path("build.rs")).unwrap();
    let storage_cmds_rs =
        fs::read_to_string(manifest_path("src/commands/storage_commands.rs")).unwrap();
    let vault_cmds_rs =
        fs::read_to_string(manifest_path("src/commands/vault_commands.rs")).unwrap();
    let lib_rs = fs::read_to_string(manifest_path("src/lib.rs")).unwrap();
    let (_, node_invoke_section) = lib_rs
        .split_once("let builder = if is_cockpit {")
        .and_then(|(_, rest)| rest.split_once("} else {"))
        .expect("lib.rs deve separar invoke_handler entre Cockpit e Node");
    let (cockpit_invoke_section, _) = lib_rs
        .split_once("let builder = if is_cockpit {")
        .and_then(|(_, rest)| rest.split_once("} else {"))
        .expect("lib.rs deve separar invoke_handler entre Cockpit e Node");

    for cmd in expected_storage_cmds {
        assert!(
            build_rs.contains(&format!("\"{cmd}\"")),
            "build.rs deve listar '{cmd}'"
        );
        let impl_source = if cmd.starts_with("vault_") {
            &vault_cmds_rs
        } else {
            &storage_cmds_rs
        };
        assert!(
            impl_source.contains(&format!("pub async fn {cmd}(")),
            "Handler real deve implementar '{cmd}'"
        );
        assert!(
            node_invoke_section.contains(&format!("commands::{cmd}")),
            "lib.rs deve registrar '{cmd}' no branch Node (!is_cockpit)"
        );
        assert!(
            !cockpit_invoke_section.contains(&format!("commands::{cmd}")),
            "lib.rs NÃO pode registrar '{cmd}' no branch Cockpit"
        );
    }

    // Confirma CSP contendo `devos-preview:` nas três configs Tauri
    for conf_name in [
        "tauri.conf.json",
        "tauri.node.conf.json",
        "tauri.cockpit.conf.json",
    ] {
        let raw_conf = fs::read_to_string(manifest_path(conf_name)).unwrap();
        assert!(
            raw_conf.contains("devos-preview:"),
            "{conf_name} deve autorizar o protocolo devos-preview: na CSP"
        );
    }
    assert!(
        lib_rs.contains("if is_cockpit {") && lib_rs.contains("StorageRuntime::new_default_anchor"),
        "StorageRuntime deve ser inicializado exclusivamente no branch Node (else de if is_cockpit) em lib.rs"
    );

    // 5. Nenhum comando stub nem permissão extra de fases futuras em `build.rs`
    for future_stub in ["storage_list_volumes", "storage_rescan_volumes"] {
        assert!(
            !build_rs.contains(future_stub),
            "Proibido registrar comando stub/futuro '{future_stub}' em build.rs na Fase 4"
        );
    }

    // 6. Diretriz inviolável Bloco C #29: ZERO credenciais/tokens administrativos do Pinata no cliente
    for source_root in [manifest_path("src"), manifest_path("../src")] {
        let mut stack = vec![source_root];
        while let Some(dir) = stack.pop() {
            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                    continue;
                }
                if path.file_name().and_then(|n| n.to_str()) == Some("security_tests.rs") {
                    continue;
                }
                let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
                if !matches!(ext, "rs" | "ts" | "tsx" | "js" | "json") {
                    continue;
                }
                let Ok(text) = fs::read_to_string(&path) else {
                    continue;
                };
                for forbidden in [
                    "PINATA_JWT",
                    "PINATA_API_KEY",
                    "PINATA_SECRET",
                    "pinata_api_key",
                    "pinata_secret_api_key",
                ] {
                    assert!(
                        !text.contains(forbidden),
                        "VIOLAÇÃO BLOCO C #29: '{forbidden}' encontrado em '{}'",
                        path.display()
                    );
                }
            }
        }
    }
}
