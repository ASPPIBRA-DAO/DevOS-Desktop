//! Migrações versionadas e esquema normativo completo (18 tabelas) do catálogo SQLCipher (`storage.sqlite`).
//!
//! Inicializado exclusivamente na edição **DevOS Node** (`!is_cockpit`).

use std::path::Path;

use rusqlite::{Connection, params};

pub const STORAGE_SCHEMA_VERSION: u32 = 1;

/// Pré-sementes padrão da camada extensível de provedores remotos (sem acoplar tokens administrativos no desktop).
pub const DEFAULT_SEEDED_PROVIDERS: [&str; 3] = ["asppibra_managed", "google_drive", "ipfs_psa"];

pub struct StorageMigrationManager;

impl StorageMigrationManager {
    /// Aplica todas as migrações pendentes do `storage.sqlite` e garante a pré-semeação idempotente
    /// de `volumes('internal')`, `provider_configs` e `db_generation_meta(id = 1)`.
    pub fn run_migrations_and_seed(
        conn: &mut Connection,
        vault_id: &str,
        initial_manifest_seq: u64,
        internal_store_root: &Path,
        now_utc: &str,
    ) -> Result<(), String> {
        let tx = conn
            .transaction()
            .map_err(|e| format!("STORAGE_ERR_DB: Falha ao abrir transação de migração: {e}"))?;

        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS storage_schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_utc TEXT NOT NULL
            );",
        )
        .map_err(|e| {
            format!("STORAGE_ERR_DB: Falha ao criar controle de migrações SQLCipher: {e}")
        })?;

        let current_version: u32 = tx
            .query_row(
                "SELECT COALESCE(MAX(version), 0) FROM storage_schema_migrations",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);

        if current_version < 1 {
            tx.execute_batch(Self::SCHEMA_V1_DDL).map_err(|e| {
                format!("STORAGE_ERR_DB: Falha ao aplicar DDL v1 das 18 tabelas SQLCipher: {e}")
            })?;

            tx.execute(
                "INSERT INTO storage_schema_migrations (version, applied_utc) VALUES (1, ?1)",
                params![now_utc],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: Falha ao registrar migração v1: {e}"))?;
        }

        let store_root_str = internal_store_root.to_string_lossy().into_owned();
        tx.execute(
            "INSERT INTO volumes (id, label, root_path, fs_type, max_file_bytes, state)
             VALUES ('internal', 'Armazenamento Interno', ?1, 'native', NULL, 'ONLINE')
             ON CONFLICT(id) DO UPDATE SET
                root_path = excluded.root_path,
                state = 'ONLINE'",
            params![store_root_str],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: Falha ao semear volume interno: {e}"))?;

        for provider_id in DEFAULT_SEEDED_PROVIDERS {
            tx.execute(
                "INSERT OR IGNORE INTO provider_configs (
                    provider, enabled, remote_deletions_suspended, config_json_encrypted,
                    last_synced_snapshot_id, last_synced_snapshot_seq, account_hint
                 ) VALUES (?1, 0, 0, NULL, NULL, 0, NULL)",
                params![provider_id],
            )
            .map_err(|e| {
                format!("STORAGE_ERR_DB: Falha ao semear provider_configs('{provider_id}'): {e}")
            })?;
        }

        let seq_i64 = i64::try_from(initial_manifest_seq).map_err(|_| {
            "STORAGE_ERR_VALIDATION: initial_manifest_seq fora de faixa.".to_string()
        })?;
        tx.execute(
            "INSERT OR IGNORE INTO db_generation_meta (
                id, vault_id, last_op_id, manifest_seq, schema_version, updated_utc
             ) VALUES (1, ?1, 'bootstrap', ?2, ?3, ?4)",
            params![vault_id, seq_i64, STORAGE_SCHEMA_VERSION, now_utc],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: Falha ao semear db_generation_meta: {e}"))?;

        tx.commit()
            .map_err(|e| format!("STORAGE_ERR_DB: Falha no COMMIT das migrações SQLCipher: {e}"))?;
        Ok(())
    }

    const SCHEMA_V1_DDL: &'static str = "
        -- 1. volumes
        CREATE TABLE IF NOT EXISTS volumes (
            id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            root_path TEXT NOT NULL UNIQUE,
            fs_type TEXT NOT NULL,
            max_file_bytes INTEGER NULL CHECK (max_file_bytes IS NULL OR max_file_bytes > 0),
            state TEXT NOT NULL CHECK (state IN ('ONLINE', 'OFFLINE_VOLUME'))
        );

        -- 2. watched_roots
        CREATE TABLE IF NOT EXISTS watched_roots (
            id TEXT PRIMARY KEY,
            os_path TEXT NOT NULL UNIQUE,
            device_fs_id TEXT NOT NULL,
            cloud_sync_vendor TEXT NOT NULL CHECK (cloud_sync_vendor IN ('none', 'onedrive', 'dropbox', 'icloud', 'unknown')),
            last_scan_utc TEXT NULL
        );

        -- 3. vault_folders
        CREATE TABLE IF NOT EXISTS vault_folders (
            id TEXT PRIMARY KEY,
            parent_id TEXT NULL REFERENCES vault_folders(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
            name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 255),
            system_category TEXT NULL CHECK (system_category IN ('photos', 'documents', 'videos', 'audio', 'other')),
            is_favorited INTEGER NOT NULL DEFAULT 0 CHECK (is_favorited IN (0, 1)),
            created_utc TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_vault_folders_parent_name
            ON vault_folders(parent_id, name);

        -- 4. content_objects
        CREATE TABLE IF NOT EXISTS content_objects (
            object_id TEXT PRIMARY KEY,
            plaintext_sha256 TEXT NOT NULL CHECK (length(plaintext_sha256) = 64),
            plaintext_size_bytes INTEGER NOT NULL CHECK (plaintext_size_bytes >= 0),
            ciphertext_sha256 TEXT NULL CHECK (ciphertext_sha256 IS NULL OR length(ciphertext_sha256) = 64),
            ciphertext_size_bytes INTEGER NULL CHECK (ciphertext_size_bytes IS NULL OR ciphertext_size_bytes >= 0),
            format_version INTEGER NULL,
            wrapped_fek_aead TEXT NULL,
            volume_id TEXT NOT NULL REFERENCES volumes(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
            blob_rel_path TEXT NOT NULL,
            local_state TEXT NOT NULL CHECK (local_state IN (
                'DISCOVERED', 'COPYING', 'VERIFIED', 'LOCKED_RETRY',
                'CLOUD_PLACEHOLDER_SKIPPED', 'CORRUPTED', 'MISSING_BLOB', 'FAILED'
            )),
            protection_state TEXT NOT NULL CHECK (protection_state IN (
                'PLAIN_MANAGED', 'ENCRYPTING', 'ENCRYPTED', 'AWAITING_UNLOCK', 'FAILED'
            )),
            CHECK (
                protection_state != 'ENCRYPTED'
                OR (wrapped_fek_aead IS NOT NULL AND ciphertext_sha256 IS NOT NULL AND format_version IS NOT NULL)
            )
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_content_verified_sha256
            ON content_objects(plaintext_sha256) WHERE local_state = 'VERIFIED';

        -- 5. vault_files (100% portátil — zero caminhos físicos locais)
        CREATE TABLE IF NOT EXISTS vault_files (
            file_id TEXT PRIMARY KEY,
            folder_id TEXT NOT NULL REFERENCES vault_folders(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
            display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 255),
            extension TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            category TEXT NOT NULL CHECK (category IN ('photos', 'documents', 'videos', 'audio', 'other')),
            is_favorited INTEGER NOT NULL DEFAULT 0 CHECK (is_favorited IN (0, 1)),
            catalog_state TEXT NOT NULL CHECK (catalog_state IN ('ACTIVE', 'TRASHED')),
            trashed_utc TEXT NULL,
            created_utc TEXT NOT NULL,
            updated_utc TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_vault_files_folder_state
            ON vault_files(folder_id, catalog_state, updated_utc DESC);
        CREATE INDEX IF NOT EXISTS idx_vault_files_cat_state
            ON vault_files(category, catalog_state);

        -- 6. local_file_sources (exclusiva local — jamais entra em snapshots remotos)
        CREATE TABLE IF NOT EXISTS local_file_sources (
            file_id TEXT PRIMARY KEY REFERENCES vault_files(file_id) ON DELETE CASCADE ON UPDATE RESTRICT,
            source_device_id TEXT NOT NULL,
            os_path TEXT NOT NULL,
            physical_file_id TEXT NOT NULL,
            source_size_bytes INTEGER NOT NULL CHECK (source_size_bytes >= 0),
            source_mtime_ms INTEGER NOT NULL,
            expected_sha256 TEXT NOT NULL CHECK (length(expected_sha256) = 64),
            link_state TEXT NOT NULL CHECK (link_state IN ('LINKED_VERIFIED', 'UNLINKED_RESTORED', 'REMOVED')),
            updated_utc TEXT NOT NULL
        );

        -- 7. file_versions
        CREATE TABLE IF NOT EXISTS file_versions (
            file_id TEXT NOT NULL REFERENCES vault_files(file_id) ON DELETE CASCADE ON UPDATE RESTRICT,
            version_number INTEGER NOT NULL CHECK (version_number >= 1),
            object_id TEXT NOT NULL REFERENCES content_objects(object_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
            created_utc TEXT NOT NULL,
            PRIMARY KEY (file_id, version_number)
        );
        CREATE INDEX IF NOT EXISTS idx_file_versions_object
            ON file_versions(object_id);

        -- 12. provider_configs (criada antes das FKs dependentes; extensível para provedores gerenciados ASPPIBRA)
        CREATE TABLE IF NOT EXISTS provider_configs (
            provider TEXT PRIMARY KEY CHECK (
                length(trim(provider)) BETWEEN 1 AND 64
                AND provider NOT GLOB '*[^a-z0-9_]*'
            ),
            enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
            remote_deletions_suspended INTEGER NOT NULL DEFAULT 0 CHECK (remote_deletions_suspended IN (0, 1)),
            config_json_encrypted TEXT NULL,
            last_synced_snapshot_id TEXT NULL,
            last_synced_snapshot_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_synced_snapshot_seq >= 0),
            account_hint TEXT NULL
        );

        -- 8. sync_replicas
        CREATE TABLE IF NOT EXISTS sync_replicas (
            object_id TEXT NOT NULL REFERENCES content_objects(object_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
            provider TEXT NOT NULL REFERENCES provider_configs(provider) ON DELETE RESTRICT ON UPDATE RESTRICT,
            remote_ref TEXT NULL,
            cid_canonical_v1 TEXT NULL,
            replica_state TEXT NOT NULL CHECK (replica_state IN (
                'LOCAL_ONLY', 'QUEUED', 'UPLOADING', 'SYNCED', 'PINNING', 'PINNED',
                'STALE_REMOTE', 'CONFLICT', 'RETRY_WAIT', 'AWAITING_UNLOCK', 'FAILED'
            )),
            verified_ciphertext_sha256 TEXT NULL,
            last_verified_utc TEXT NULL,
            last_error TEXT NULL,
            PRIMARY KEY (object_id, provider)
        );
        CREATE INDEX IF NOT EXISTS idx_sync_replicas_cid
            ON sync_replicas(cid_canonical_v1) WHERE cid_canonical_v1 IS NOT NULL;

        -- 9. remote_snapshots
        CREATE TABLE IF NOT EXISTS remote_snapshots (
            snapshot_id TEXT NOT NULL,
            provider TEXT NOT NULL REFERENCES provider_configs(provider) ON DELETE RESTRICT ON UPDATE RESTRICT,
            parent_snapshot_id TEXT NULL,
            snapshot_seq INTEGER NOT NULL CHECK (snapshot_seq >= 1),
            writer_device_id TEXT NOT NULL,
            writer_lease_epoch INTEGER NOT NULL DEFAULT 1 CHECK (writer_lease_epoch >= 1),
            remote_ref TEXT NOT NULL,
            cid_canonical_v1 TEXT NULL,
            retention_state TEXT NOT NULL CHECK (retention_state IN (
                'ACTIVE', 'RETAINED', 'EXPIRED_PENDING_DELETE', 'DELETED'
            )),
            created_utc TEXT NOT NULL,
            PRIMARY KEY (snapshot_id, provider)
        );
        CREATE INDEX IF NOT EXISTS idx_remote_snapshots_seq
            ON remote_snapshots(provider, retention_state, snapshot_seq DESC);
        CREATE INDEX IF NOT EXISTS idx_remote_snapshots_cid
            ON remote_snapshots(cid_canonical_v1);

        -- 10. remote_snapshot_object_refs
        CREATE TABLE IF NOT EXISTS remote_snapshot_object_refs (
            snapshot_id TEXT NOT NULL,
            provider TEXT NOT NULL,
            object_id TEXT NOT NULL REFERENCES content_objects(object_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
            PRIMARY KEY (snapshot_id, provider, object_id),
            FOREIGN KEY (snapshot_id, provider)
                REFERENCES remote_snapshots(snapshot_id, provider) ON DELETE CASCADE ON UPDATE RESTRICT
        );
        CREATE INDEX IF NOT EXISTS idx_snapshot_refs_obj
            ON remote_snapshot_object_refs(object_id, provider);

        -- 11. public_publications
        CREATE TABLE IF NOT EXISTS public_publications (
            pub_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            cid TEXT NOT NULL,
            repo_context TEXT NOT NULL DEFAULT 'shared_or_external',
            pin_type TEXT NOT NULL DEFAULT 'recursive' CHECK (pin_type IN ('recursive', 'direct', 'indirect')),
            plaintext_sha256 TEXT NOT NULL CHECK (length(plaintext_sha256) = 64),
            size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
            origin TEXT NOT NULL CHECK (origin IN ('devos_upload', 'legacy_managed_pins', 'user_publish')),
            published_utc TEXT NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_public_pub_dedup
            ON public_publications(cid, repo_context);

        -- 13. key_rotation_state
        CREATE TABLE IF NOT EXISTS key_rotation_state (
            rotation_id TEXT NOT NULL,
            provider TEXT NOT NULL REFERENCES provider_configs(provider) ON DELETE CASCADE ON UPDATE RESTRICT,
            status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'FAILED')),
            new_snapshot_id TEXT NULL,
            updated_utc TEXT NOT NULL,
            PRIMARY KEY (rotation_id, provider)
        );

        -- 14. pending_deletions
        CREATE TABLE IF NOT EXISTS pending_deletions (
            del_id TEXT PRIMARY KEY,
            object_id TEXT NULL,
            snapshot_id_target TEXT NULL,
            provider TEXT NOT NULL REFERENCES provider_configs(provider) ON DELETE RESTRICT ON UPDATE RESTRICT,
            remote_ref TEXT NOT NULL,
            snapshot_id_required TEXT NULL,
            state TEXT NOT NULL CHECK (state IN (
                'WAITING_SNAPSHOT', 'WAITING_RETENTION_EXPIRY', 'READY',
                'IN_PROGRESS', 'RETRY_WAIT', 'DONE'
            )),
            attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
            last_error TEXT NULL,
            created_utc TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_pending_deletions_prov_state
            ON pending_deletions(provider, state);

        -- 15. jobs
        CREATE TABLE IF NOT EXISTS jobs (
            job_id TEXT PRIMARY KEY,
            job_type TEXT NOT NULL,
            target_id TEXT NULL,
            payload_json TEXT NOT NULL,
            state TEXT NOT NULL CHECK (state IN (
                'QUEUED', 'RUNNING', 'PAUSED', 'AWAITING_UNLOCK',
                'RETRY_WAIT', 'COMPLETED', 'CANCELLED', 'FAILED'
            )),
            progress_bytes INTEGER NOT NULL DEFAULT 0 CHECK (progress_bytes >= 0),
            total_bytes INTEGER NOT NULL DEFAULT 0 CHECK (total_bytes >= 0),
            attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
            last_error TEXT NULL,
            created_utc TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_jobs_state_created
            ON jobs(state, created_utc);

        -- 16. operation_journal
        CREATE TABLE IF NOT EXISTS operation_journal (
            op_id TEXT PRIMARY KEY,
            op_type TEXT NOT NULL,
            phase_state TEXT NOT NULL CHECK (phase_state IN (
                'PREPARING', 'STAGED_VERIFIED', 'COMMITTING_SWAP',
                'UPDATING_MANIFEST', 'COMPLETED', 'ROLLED_BACK'
            )),
            step TEXT NOT NULL,
            source_path TEXT NULL,
            temp_path TEXT NULL,
            target_path TEXT NULL,
            object_id TEXT NULL,
            pending_snapshot_id TEXT NULL,
            pending_snapshot_seq INTEGER NULL,
            provider TEXT NULL,
            expected_sha256 TEXT NULL,
            started_utc TEXT NOT NULL,
            updated_utc TEXT NOT NULL
        );

        -- 17. db_generation_meta
        CREATE TABLE IF NOT EXISTS db_generation_meta (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            vault_id TEXT NOT NULL,
            last_op_id TEXT NOT NULL,
            manifest_seq INTEGER NOT NULL CHECK (manifest_seq >= 0),
            schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
            updated_utc TEXT NOT NULL
        );

        -- 18. gc_tombstones
        CREATE TABLE IF NOT EXISTS gc_tombstones (
            object_id TEXT PRIMARY KEY,
            deleted_utc TEXT NOT NULL,
            reason TEXT NOT NULL CHECK (reason IN ('TRASH_PURGED', 'VERSION_PRUNED', 'REPLACED_CORRUPTED'))
        );
    ";
}
