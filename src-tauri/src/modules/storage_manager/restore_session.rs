//! Sessão efêmera 100% em RAM para restauração remota pré-cofre em máquina limpa
//! (Google Drive — Fase 3; extensível para ASPPIBRA Managed na Fase 4).
//!
//! Especificação normativa: Seções 9.6 e 10.1 de `docs/architecture/storage-custody-architecture.md`.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use uuid::Uuid;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::modules::storage_manager::catalog_sync::{
    DvssHeaderV1, apply_portable_payload_in_db, decode_dvss_header_untrusted, decode_dvss_v1,
    ensure_multi_provider_fk_seeds,
};
use crate::modules::storage_manager::models::RestoreTargetPolicy;
use crate::modules::storage_manager::providers::asppibra_provider::{
    AsppibraManagedProvider, AsppibraSessionCredentials,
};
use crate::modules::storage_manager::providers::google_drive::{
    GoogleDriveCredentials, GoogleDriveProvider,
};
use crate::modules::storage_manager::recovery::SmkRecoveryEnvelope;
use crate::modules::vault::encryption::SmkSubkeys;
use crate::storage::LocalDatabase;
use crate::storage::storage_database::StorageDatabase;

pub const REMOTE_RESTORE_SESSION_TTL: Duration = Duration::from_secs(10 * 60);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteSnapshotCandidateSummary {
    pub snapshot_id: String,
    pub remote_ref: String,
    pub vault_id: String,
    pub snapshot_seq: u64,
    pub writer_device_hint: String,
    pub writer_lease_epoch: u64,
    pub created_utc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteRestoreInspectionResult {
    pub vault_id: String,
    pub snapshot_id: String,
    pub snapshot_seq: u64,
    pub writer_device_hint: String,
    pub writer_lease_epoch: u64,
    pub created_utc: String,
    pub existing_local_wallets_or_dids: bool,
    pub candidates: Vec<RemoteSnapshotCandidateSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteRestoreExecuteResult {
    pub restored_vault_id: String,
    pub restored_files_count: usize,
    pub marked_unlinked_restored: bool,
    pub download_job_id: Option<String>,
}

pub struct RemoteRestoreSnapshotEntry {
    pub remote_ref: String,
    pub header: DvssHeaderV1,
    pub wire_bytes: Vec<u8>,
}

struct PendingRemoteRestoreSession {
    provider: String,
    creds: Option<GoogleDriveCredentials>,
    asppibra_creds: Option<AsppibraSessionCredentials>,
    account_hint: String,
    snapshots: Vec<RemoteRestoreSnapshotEntry>,
    created_at: Instant,
}

impl Drop for PendingRemoteRestoreSession {
    fn drop(&mut self) {
        self.creds = None;
        self.asppibra_creds = None;
        self.account_hint.zeroize();
        for s in &mut self.snapshots {
            s.wire_bytes.zeroize();
        }
        self.snapshots.clear();
    }
}

impl ZeroizeOnDrop for PendingRemoteRestoreSession {}

#[derive(Clone, Default)]
pub struct PendingRemoteRestoreStore {
    inner: Arc<Mutex<HashMap<String, PendingRemoteRestoreSession>>>,
}

impl PendingRemoteRestoreStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn purge_all(&self) {
        if let Ok(mut map) = self.inner.lock() {
            map.clear();
        }
    }

    fn purge_expired_locked(map: &mut HashMap<String, PendingRemoteRestoreSession>) {
        map.retain(|_, s| s.created_at.elapsed() < REMOTE_RESTORE_SESSION_TTL);
    }

    pub fn create_session(
        &self,
        provider: String,
        creds: GoogleDriveCredentials,
        snapshots: Vec<RemoteRestoreSnapshotEntry>,
    ) -> Result<(String, String), String> {
        let session_id = Uuid::new_v4().to_string();
        let hint = creds.account_hint.clone();
        let mut map = self.inner.lock().map_err(|_| {
            "STORAGE_ERR_INTERNAL: Store de restauração remota envenenado.".to_string()
        })?;
        Self::purge_expired_locked(&mut map);
        map.insert(
            session_id.clone(),
            PendingRemoteRestoreSession {
                provider,
                creds: Some(creds),
                asppibra_creds: None,
                account_hint: hint.clone(),
                snapshots,
                created_at: Instant::now(),
            },
        );
        Ok((session_id, hint))
    }

    pub fn create_asppibra_session(
        &self,
        creds: AsppibraSessionCredentials,
        snapshots: Vec<RemoteRestoreSnapshotEntry>,
    ) -> Result<(String, String), String> {
        let session_id = Uuid::new_v4().to_string();
        let hint = creds.account_hint.clone();
        let mut map = self.inner.lock().map_err(|_| {
            "STORAGE_ERR_INTERNAL: Store de restauração remota envenenado.".to_string()
        })?;
        Self::purge_expired_locked(&mut map);
        map.insert(
            session_id.clone(),
            PendingRemoteRestoreSession {
                provider: "asppibra_managed".to_string(),
                creds: None,
                asppibra_creds: Some(creds),
                account_hint: hint.clone(),
                snapshots,
                created_at: Instant::now(),
            },
        );
        Ok((session_id, hint))
    }

    pub fn cancel_session(&self, session_id: &str) -> bool {
        self.inner
            .lock()
            .map(|mut map| {
                Self::purge_expired_locked(&mut map);
                map.remove(session_id).is_some()
            })
            .unwrap_or(false)
    }

    pub fn inspect_session(
        &self,
        session_id: &str,
        vault_db: &LocalDatabase,
    ) -> Result<RemoteRestoreInspectionResult, String> {
        let mut map = self.inner.lock().map_err(|_| {
            "STORAGE_ERR_INTERNAL: Store de restauração remota envenenado.".to_string()
        })?;
        Self::purge_expired_locked(&mut map);
        let entry = map.get(session_id).ok_or_else(|| {
            "STORAGE_ERR_NOT_FOUND: Sessão de restauração remota inexistente ou expirada."
                .to_string()
        })?;
        if entry.snapshots.is_empty() {
            return Err(
                "STORAGE_ERR_NOT_FOUND: Nenhum snapshot .dvss encontrado neste provedor remoto."
                    .to_string(),
            );
        }

        let mut candidates: Vec<RemoteSnapshotCandidateSummary> = entry
            .snapshots
            .iter()
            .map(|s| RemoteSnapshotCandidateSummary {
                snapshot_id: s.header.snapshot_id.clone(),
                remote_ref: s.remote_ref.clone(),
                vault_id: s.header.vault_id.clone(),
                snapshot_seq: s.header.snapshot_seq,
                writer_device_hint: mask_device_hint(&s.header.writer_device_id),
                writer_lease_epoch: s.header.writer_lease_epoch,
                created_utc: s.header.created_utc.clone(),
            })
            .collect();
        candidates.sort_by(|a, b| {
            (b.writer_lease_epoch, b.snapshot_seq).cmp(&(a.writer_lease_epoch, a.snapshot_seq))
        });

        let primary = &candidates[0];
        let existing_local_wallets_or_dids = vault_db_has_existing_wallets_or_dids(vault_db);

        Ok(RemoteRestoreInspectionResult {
            vault_id: primary.vault_id.clone(),
            snapshot_id: primary.snapshot_id.clone(),
            snapshot_seq: primary.snapshot_seq,
            writer_device_hint: primary.writer_device_hint.clone(),
            writer_lease_epoch: primary.writer_lease_epoch,
            created_utc: primary.created_utc.clone(),
            existing_local_wallets_or_dids,
            candidates,
        })
    }

    pub fn execute_restore(
        &self,
        session_id: &str,
        vault_db: &LocalDatabase,
        storage_db: &StorageDatabase,
        active_dek_for_replace: Option<&[u8; 32]>,
        recovery_words: &[Zeroizing<String>],
        policy: &RestoreTargetPolicy,
        selected_snapshot_id: Option<&str>,
    ) -> Result<RemoteRestoreExecuteResult, String> {
        let session = {
            let mut map = self.inner.lock().map_err(|_| {
                "STORAGE_ERR_INTERNAL: Store de restauração remota envenenado.".to_string()
            })?;
            Self::purge_expired_locked(&mut map);
            map.remove(session_id).ok_or_else(|| {
                "STORAGE_ERR_NOT_FOUND: Sessão de restauração remota inexistente ou expirada."
                    .to_string()
            })?
        };

        // Valida pré-condições de RestoreTargetPolicy
        match policy {
            RestoreTargetPolicy::Clean {
                new_master_password,
            } => {
                if vault_db.db_path().exists() && vault_db.get_header_v2().ok().flatten().is_some()
                {
                    return Err(
                        "STORAGE_ERR_VALIDATION: Política 'clean' recusada porque já existe um cofre inicializado nesta máquina."
                            .to_string(),
                    );
                }
                if new_master_password.chars().count() < 12 {
                    return Err(
                        "STORAGE_ERR_VALIDATION: A nova senha mestre deve possuir ao menos 12 caracteres."
                            .to_string(),
                    );
                }
            }
            RestoreTargetPolicy::ReplaceStorageOnly => {
                if active_dek_for_replace.is_none() {
                    return Err(
                        "STORAGE_ERR_VAULT_LOCKED: Desbloqueie o cofre ativo para executar 'replace_storage_only'."
                            .to_string(),
                    );
                }
            }
        }

        let target_entry = if let Some(sel_id) = selected_snapshot_id {
            session
                .snapshots
                .iter()
                .find(|s| s.header.snapshot_id == sel_id)
                .ok_or_else(|| {
                    "STORAGE_ERR_NOT_FOUND: Snapshot selecionado não encontrado na sessão."
                        .to_string()
                })?
        } else {
            session
                .snapshots
                .iter()
                .max_by_key(|s| (s.header.writer_lease_epoch, s.header.snapshot_seq))
                .ok_or_else(|| {
                    "STORAGE_ERR_NOT_FOUND: Nenhum snapshot .dvss disponível na sessão.".to_string()
                })?
        };

        // 1. Recupera EXCLUSIVAMENTE a `SMK` via `SmkRecoveryEnvelope` (`0x10`)
        let (untrusted_hdr, _, _) = decode_dvss_header_untrusted(&target_entry.wire_bytes)?;
        let env_json = serde_json::to_string(&untrusted_hdr.smk_recovery_envelope)
            .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?;
        let smk = SmkRecoveryEnvelope::unseal_smk_with_words(
            &env_json,
            &untrusted_hdr.vault_id,
            recovery_words,
        )?;

        // 2. Autentica e descomprime `.dvss` v1 (AEAD `0x15` + anti-zip bomb)
        let storage_key = SmkSubkeys::derive_storage_key(&smk);
        let storage_db_key = SmkSubkeys::derive_storage_db_key(&smk);
        let (auth_hdr, payload) = decode_dvss_v1(&storage_key, &target_entry.wire_bytes)?;

        // 3. Re-embrulha a `SMK` restaurada sob a `DEK` (nova em `clean` ou ativa em `replace_storage_only`)
        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let target_dek: Zeroizing<[u8; 32]> = match policy {
            RestoreTargetPolicy::Clean {
                new_master_password,
            } => {
                crate::storage::MigrationManager::run_migrations(vault_db)
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                let (new_hdr_v2, new_dek) =
                    crate::modules::vault::access_control::VaultHeaderV2::init(
                        new_master_password,
                        "devos-desktop",
                    )
                    .map_err(|_| {
                        "STORAGE_ERR_CRYPTO: Falha ao inicializar novo cofre.".to_string()
                    })?;
                vault_db
                    .save_header_v2(&new_hdr_v2)
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                Zeroizing::new(*new_dek)
            }
            RestoreTargetPolicy::ReplaceStorageOnly => {
                Zeroizing::new(*active_dek_for_replace.expect("validado acima"))
            }
        };

        let existing_hdr = vault_db.get_storage_vault_header().ok().flatten();
        let local_writer_device_id = existing_hdr
            .as_ref()
            .map(|h| h.writer_device_id.clone())
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let is_different_machine = auth_hdr.writer_device_id != local_writer_device_id;

        let wrapped_smk_by_dek = crate::modules::vault::encryption::VaultCrypto::wrap_smk_with_dek(
            &target_dek,
            &auth_hdr.vault_id,
            &smk,
        )
        .map_err(|_| "STORAGE_ERR_CRYPTO: Falha ao re-embrulhar SMK restaurada.".to_string())?;
        let new_hdr = crate::storage::local_database::StorageVaultHeaderRecord {
            vault_id: auth_hdr.vault_id.clone(),
            writer_device_id: local_writer_device_id,
            writer_lease_epoch: auth_hdr.writer_lease_epoch.saturating_add(1),
            last_manifest_seq: 0,
            wrapped_smk_by_dek,
            smk_recovery_envelope: Some(env_json),
            pending_smk_recovery_envelope: None,
            recovery_confirmed: true,
            created_utc: auth_hdr.created_utc.clone(),
            updated_utc: now_utc.clone(),
        };
        vault_db
            .upsert_storage_vault_header(&new_hdr)
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let _ = vault_db.sync_storage_header_mirror(&new_hdr);

        // 4. Inicializa/reabre `storage.sqlite` SQLCipher, pré-semeia FKs multi-provedor e aplica payload
        storage_db.open_and_initialize(&storage_db_key, &auth_hdr.vault_id, 0, &now_utc)?;
        let store_dir_str = storage_db.store_dir().to_string_lossy().into_owned();
        storage_db.with_writer(|conn| ensure_multi_provider_fk_seeds(conn, &store_dir_str))?;

        let restored_files_count = apply_portable_payload_in_db(
            storage_db,
            &auth_hdr,
            &payload,
            &session.provider,
            &target_entry.remote_ref,
            false,
        )?;

        Ok(RemoteRestoreExecuteResult {
            restored_vault_id: auth_hdr.vault_id,
            restored_files_count,
            marked_unlinked_restored: is_different_machine,
            download_job_id: None,
        })
    }
}

fn mask_device_hint(device_id: &str) -> String {
    let prefix: String = device_id.chars().take(8).collect();
    format!("{prefix}...")
}

fn vault_db_has_existing_wallets_or_dids(vault_db: &LocalDatabase) -> bool {
    if !vault_db.db_path().exists() {
        return false;
    }
    let Ok(conn) = vault_db.get_connection() else {
        return false;
    };
    let wallets: i64 = conn
        .query_row("SELECT COUNT(*) FROM wallets", [], |r| r.get(0))
        .unwrap_or(0);
    let dids: i64 = conn
        .query_row("SELECT COUNT(*) FROM local_dids", [], |r| r.get(0))
        .unwrap_or(0);
    wallets > 0 || dids > 0
}

/// Baixa todos os snapshots `.dvss` do provedor gerenciado ASPPIBRA para a sessão efêmera de restauração.
pub async fn fetch_asppibra_snapshots_for_restore(
    provider: &AsppibraManagedProvider,
    creds: &AsppibraSessionCredentials,
    snapshot_label: Option<&str>,
) -> Result<Vec<RemoteRestoreSnapshotEntry>, String> {
    let listed = provider
        .list_remote_objects(&creds.session_token, snapshot_label)
        .await?;
    let mut entries = Vec::new();
    for (item, _cid) in listed {
        if crate::modules::storage_manager::catalog_sync::is_snapshot_filename(&item.name) {
            let bytes = provider
                .download_object_bytes(
                    &creds.session_token,
                    &item.remote_ref,
                    crate::modules::storage_manager::catalog_sync::DVSS_MAX_COMPRESSED_BYTES
                        + 64 * 1024
                        + 16,
                )
                .await?;
            let (hdr, _, _) = decode_dvss_header_untrusted(&bytes)?;
            entries.push(RemoteRestoreSnapshotEntry {
                remote_ref: item.remote_ref,
                header: hdr,
                wire_bytes: bytes,
            });
        }
    }
    Ok(entries)
}

/// Baixa todos os snapshots `.dvss` da pasta do app no Google Drive para a sessão efêmera de restauração.
pub async fn fetch_google_drive_snapshots_for_restore(
    provider: &GoogleDriveProvider,
    creds: &GoogleDriveCredentials,
) -> Result<Vec<RemoteRestoreSnapshotEntry>, String> {
    let folder_id = match creds.app_folder_id {
        Some(ref id) => id.clone(),
        None => provider.ensure_app_folder(&creds.access_token).await?,
    };
    let listed = provider
        .list_folder_files(&creds.access_token, &folder_id)
        .await?;
    let mut entries = Vec::new();
    for item in listed {
        if crate::modules::storage_manager::catalog_sync::is_snapshot_filename(&item.name) {
            let bytes = provider
                .download_file_bytes(
                    &creds.access_token,
                    &item.remote_ref,
                    crate::modules::storage_manager::catalog_sync::DVSS_MAX_COMPRESSED_BYTES
                        + 64 * 1024
                        + 16,
                )
                .await?;
            let (hdr, _, _) = decode_dvss_header_untrusted(&bytes)?;
            entries.push(RemoteRestoreSnapshotEntry {
                remote_ref: item.remote_ref,
                header: hdr,
                wire_bytes: bytes,
            });
        }
    }
    Ok(entries)
}
