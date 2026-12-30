//! Pacote de backup local exportado `.dvbackup` (TAR PAX POSIX.1-2001 — Domínio `0x16`).
//!
//! Especificação normativa: Seções 6.3 e 9.6 de `docs/architecture/storage-custody-architecture.md`.
//!
//! Garantias de segurança:
//! - Contêiner TAR PAX não-comprimido contendo exclusivamente entradas regulares
//!   (`EntryType::Regular`, máx. `500_000` entradas).
//! - Rejeição imediata de symlinks, hardlinks, devices, FIFOs, duplicatas, `..` e paths absolutos.
//! - Regex estrita:
//!   `^(header\.json|manifest\.enc|storage\.sqlite|blobs/[0-9a-f-]{36}\.devosenc)$`
//! - `manifest.enc` suporta até **`64 MiB`** (superando o teto `16 MiB` de `VaultCrypto`).
//! - Restauração suporta `RestoreTargetPolicy::Clean` e `RestoreTargetPolicy::ReplaceStorageOnly`,
//!   rebaixando `local_file_sources` para `UNLINKED_RESTORED` quando `source_device_id != local_writer_device_id`.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;

use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tar::{Archive, Builder, EntryType, Header};
use uuid::Uuid;
use zeroize::Zeroizing;

use crate::modules::storage_manager::models::{
    ExportDvbackupResult, RestoreFromLocalBackupResult, RestoreTargetPolicy,
};
use crate::modules::storage_manager::recovery::SmkRecoveryEnvelope;
use crate::modules::storage_manager::stream_crypto::{
    MAX_LARGE_AEAD_PLAINTEXT_BYTES, decrypt_large_aead,
};
use crate::modules::vault::encryption::SmkSubkeys;
use crate::shared::fs_atomic::{
    atomic_replace_file, create_private_temp_sibling, ensure_private_dir,
    set_private_file_permissions, write_atomic_private_bytes,
};
use crate::storage::LocalDatabase;
use crate::storage::storage_database::StorageDatabase;

pub const DVBK_MAGIC: &str = "DVBK";
pub const DVBK_FORMAT_VERSION: u16 = 1;
pub const DVBK_MAX_HEADER_BYTES: usize = 64 * 1024;
pub const DVBK_MAX_ENTRIES: usize = 500_000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct DvbackupHeaderV1 {
    pub magic: String,
    pub format_version: u16,
    pub vault_id: String,
    pub source_device_id: String,
    pub created_utc: String,
    pub smk_recovery_envelope: SmkRecoveryEnvelope,
    pub manifest_nonce_hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct DvbackupManifestObject {
    pub object_id: String,
    pub ciphertext_sha256: String,
    pub ciphertext_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct DvbackupManifestV1 {
    pub db_sha256: String,
    pub db_size_bytes: u64,
    pub objects: Vec<DvbackupManifestObject>,
}

/// Constrói a AAD canônica do domínio `0x16`:
/// `b"DEV0" || 2u16 BE || 0x16u8 || len_u16_be(vault_id) || vault_id || SHA256(header_json_bytes)`.
pub fn build_dvbackup_manifest_aad_0x16(
    vault_id: &str,
    header_json_bytes: &[u8],
) -> Result<Vec<u8>, String> {
    let vid = vault_id.as_bytes();
    let len_u16 = u16::try_from(vid.len())
        .map_err(|_| "STORAGE_ERR_VALIDATION: vault_id excede u16::MAX.".to_string())?;
    let mut hasher = Sha256::new();
    hasher.update(header_json_bytes);
    let header_sha = hasher.finalize();

    let mut aad = Vec::with_capacity(4 + 2 + 1 + 2 + vid.len() + 32);
    aad.extend_from_slice(b"DEV0");
    aad.extend_from_slice(&2u16.to_be_bytes());
    aad.push(0x16u8);
    aad.extend_from_slice(&len_u16.to_be_bytes());
    aad.extend_from_slice(vid);
    aad.extend_from_slice(&header_sha);
    Ok(aad)
}

/// Valida estritamente os nomes de entrada permitidos dentro do TAR PAX `.dvbackup`.
pub fn is_valid_dvbackup_entry_name(name: &str) -> bool {
    if name.is_empty()
        || name.contains("..")
        || name.starts_with('/')
        || name.starts_with('\\')
        || name.contains('\\')
        || name.contains('\0')
    {
        return false;
    }
    if matches!(name, "header.json" | "manifest.enc" | "storage.sqlite") {
        return true;
    }
    if let Some(rest) = name.strip_prefix("blobs/")
        && let Some(uuid_str) = rest.strip_suffix(".devosenc")
    {
        return uuid_str.len() == 36
            && uuid_str
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b) || b == b'-')
            && Uuid::parse_str(uuid_str).is_ok();
    }
    false
}

fn sha256_file_hex_and_len(path: &Path) -> Result<(String, u64), String> {
    let mut f = File::open(path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao abrir '{}': {e}", path.display()))?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 64 * 1024];
    let mut total = 0u64;
    loop {
        let n = f
            .read(&mut buf)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler '{}': {e}", path.display()))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        total = total.saturating_add(n as u64);
    }
    Ok((hex::encode(hasher.finalize()), total))
}

fn append_bytes_entry<W: Write>(
    builder: &mut Builder<W>,
    name: &str,
    bytes: &[u8],
) -> Result<(), String> {
    let mut header = Header::new_gnu();
    header.set_entry_type(EntryType::Regular);
    header.set_mode(0o600);
    header.set_size(bytes.len() as u64);
    header.set_cksum();
    builder
        .append_data(&mut header, name, bytes)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao gravar entrada '{name}' no .dvbackup: {e}"))
}

fn append_file_entry<W: Write>(
    builder: &mut Builder<W>,
    name: &str,
    path: &Path,
) -> Result<(), String> {
    let mut f =
        File::open(path).map_err(|e| format!("STORAGE_ERR_IO: Falha ao abrir '{name}': {e}"))?;
    builder
        .append_file(name, &mut f)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao incluir '{name}' no .dvbackup: {e}"))
}

/// Exporta o pacote `.dvbackup` (TAR PAX POSIX.1-2001) contendo apenas objetos `ENCRYPTED`
/// (`VERIFIED`), `storage.sqlite` consistente e `manifest.enc` autenticado sob domínio `0x16`.
#[allow(clippy::too_many_arguments)]
pub fn export_dvbackup_blocking(
    storage_db: &StorageDatabase,
    vault_id: &str,
    source_device_id: &str,
    storage_key: &[u8; 32],
    storage_db_key: &[u8; 32],
    recovery_envelope_json: &str,
    destination_path: &Path,
) -> Result<ExportDvbackupResult, String> {
    let (recovery_env, _, _, _) = SmkRecoveryEnvelope::validate_and_decode(recovery_envelope_json)?;

    // Coleta blobs criptografados verificados e conta itens ainda sem criptografia
    let (encrypted_objects, skipped_plain_count) = storage_db.with_writer(|conn| {
        let skipped: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM content_objects
                 WHERE local_state = 'VERIFIED' AND protection_state != 'ENCRYPTED'",
                [],
                |r| r.get(0),
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        let mut st = conn
            .prepare(
                "SELECT object_id, blob_rel_path, ciphertext_sha256, ciphertext_size_bytes
                 FROM content_objects
                 WHERE local_state = 'VERIFIED' AND protection_state = 'ENCRYPTED'
                 ORDER BY object_id ASC",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    u64::try_from(r.get::<_, i64>(3)?).unwrap_or(0),
                ))
            })
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let mut list = Vec::new();
        for r in rows {
            list.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
        Ok((list, usize::try_from(skipped).unwrap_or(0)))
    })?;

    // Cria snapshot consistente do SQLCipher em arquivo temporário
    let db_bak_temp = storage_db
        .db_dir()
        .join(format!(".dvbackup-db-{}.sqlite.tmp", Uuid::new_v4()));
    storage_db.export_online_sqlcipher_backup(storage_db_key, &db_bak_temp)?;

    let export_res = (|| -> Result<ExportDvbackupResult, String> {
        let (db_sha256, db_size_bytes) = sha256_file_hex_and_len(&db_bak_temp)?;

        let mut manifest_objects = Vec::with_capacity(encrypted_objects.len());
        let mut blob_files = Vec::with_capacity(encrypted_objects.len());
        for (obj_id, rel_path, expected_ct_sha, expected_ct_size) in encrypted_objects {
            let full_path = storage_db.store_dir().join(&rel_path);
            let (actual_sha, actual_size) = sha256_file_hex_and_len(&full_path)?;
            if actual_sha != expected_ct_sha || actual_size != expected_ct_size {
                return Err(format!(
                    "STORAGE_ERR_CORRUPTED: Blob criptografado '{obj_id}' diverge do catálogo."
                ));
            }
            manifest_objects.push(DvbackupManifestObject {
                object_id: obj_id.clone(),
                ciphertext_sha256: actual_sha,
                ciphertext_size_bytes: actual_size,
            });
            blob_files.push((obj_id, full_path));
        }

        let manifest = DvbackupManifestV1 {
            db_sha256,
            db_size_bytes,
            objects: manifest_objects,
        };
        let manifest_json = Zeroizing::new(
            serde_json::to_vec(&manifest).map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?,
        );
        if manifest_json.len() > MAX_LARGE_AEAD_PLAINTEXT_BYTES {
            return Err(
                "STORAGE_ERR_VALIDATION: manifest.enc excede o limite máximo de 64 MiB."
                    .to_string(),
            );
        }

        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let mut header = DvbackupHeaderV1 {
            magic: DVBK_MAGIC.to_string(),
            format_version: DVBK_FORMAT_VERSION,
            vault_id: vault_id.to_string(),
            source_device_id: source_device_id.to_string(),
            created_utc: now_utc,
            smk_recovery_envelope: recovery_env,
            manifest_nonce_hex: "000000000000000000000000".to_string(),
        };

        let storage_key_z = Zeroizing::new(*storage_key);
        let mut nonce = [0u8; 12];
        rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut nonce);
        header.manifest_nonce_hex = hex::encode(nonce);
        let header_json_bytes =
            serde_json::to_vec_pretty(&header).map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?;
        if header_json_bytes.len() > DVBK_MAX_HEADER_BYTES {
            return Err("STORAGE_ERR_VALIDATION: header.json excede limite de 64 KiB.".to_string());
        }

        // Cifra `manifest.enc` usando exatamente o `nonce` registrado em `header.json` e `AAD 0x16`
        let aad = build_dvbackup_manifest_aad_0x16(vault_id, &header_json_bytes)?;
        let cipher =
            crate::modules::storage_manager::stream_crypto::ZeroizingAes256Gcm::new(&storage_key_z);
        let mut manifest_enc = manifest_json.to_vec();
        let tag = cipher
            .encrypt_in_place_detached(&nonce, &aad, &mut manifest_enc)
            .map_err(|e| e.to_string())?;
        drop(cipher);
        manifest_enc.extend_from_slice(&tag);

        let (tmp_file, tmp_path) = create_private_temp_sibling(destination_path, "dvbackup")
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao criar temporário .dvbackup: {e}"))?;

        let write_res = (|| -> Result<(), String> {
            let mut builder = Builder::new(tmp_file);
            builder.mode(tar::HeaderMode::Deterministic);
            // Garante compatibilidade PAX POSIX.1-2001
            append_bytes_entry(&mut builder, "header.json", &header_json_bytes)?;
            append_bytes_entry(&mut builder, "manifest.enc", &manifest_enc)?;
            append_file_entry(&mut builder, "storage.sqlite", &db_bak_temp)?;
            for (obj_id, blob_path) in &blob_files {
                let entry_name = format!("blobs/{obj_id}.devosenc");
                append_file_entry(&mut builder, &entry_name, blob_path)?;
            }
            let inner_file = builder
                .into_inner()
                .map_err(|e| format!("STORAGE_ERR_IO: Falha ao finalizar TAR PAX: {e}"))?;
            inner_file
                .sync_all()
                .map_err(|e| format!("STORAGE_ERR_IO: Falha em fsync do .dvbackup: {e}"))?;
            Ok(())
        })();

        if let Err(err) = write_res {
            let _ = fs::remove_file(&tmp_path);
            return Err(err);
        }

        atomic_replace_file(&tmp_path, destination_path)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao instalar .dvbackup: {e}"))?;

        Ok(ExportDvbackupResult {
            cancelled: false,
            exported: true,
            exported_objects_count: blob_files.len(),
            skipped_plain_count,
        })
    })();

    let _ = fs::remove_file(&db_bak_temp);
    export_res
}

/// Valida e extrai com segurança um pacote `.dvbackup` (rejeitando symlinks, hardlinks, FIFOs,
/// devices, `..`, paths absolutos, duplicatas e entradas fora da regex estrita).
pub fn extract_and_validate_dvbackup_to_staging(
    archive_path: &Path,
    recovery_words: &[Zeroizing<String>],
    staging_dir: &Path,
) -> Result<(DvbackupHeaderV1, DvbackupManifestV1, Zeroizing<[u8; 32]>), String> {
    let meta = fs::symlink_metadata(archive_path)
        .map_err(|e| format!("STORAGE_ERR_IO: Pacote .dvbackup inacessível: {e}"))?;
    if !meta.file_type().is_file() {
        return Err(
            "STORAGE_ERR_SECURITY: Pacote .dvbackup não pode ser symlink ou arquivo especial."
                .to_string(),
        );
    }

    ensure_private_dir(staging_dir)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao preparar staging: {e}"))?;
    let blobs_staging = staging_dir.join("blobs");
    ensure_private_dir(&blobs_staging)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao preparar staging/blobs: {e}"))?;

    let f = File::open(archive_path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao abrir .dvbackup: {e}"))?;
    let mut archive = Archive::new(f);
    let mut seen_entries = HashSet::<String>::new();
    let mut header_bytes: Option<Vec<u8>> = None;
    let mut manifest_enc_bytes: Option<Vec<u8>> = None;
    let mut sqlite_written = false;
    let mut blob_hashes = HashMap::<String, (String, u64)>::new();

    let entries = archive
        .entries()
        .map_err(|e| format!("STORAGE_ERR_CORRUPTED: TAR PAX .dvbackup inválido: {e}"))?;

    for (idx, entry_res) in entries.enumerate() {
        if idx >= DVBK_MAX_ENTRIES {
            return Err(
                "STORAGE_ERR_VALIDATION: .dvbackup excede limite máximo de 500.000 entradas."
                    .to_string(),
            );
        }
        let mut entry =
            entry_res.map_err(|e| format!("STORAGE_ERR_CORRUPTED: Entrada TAR inválida: {e}"))?;
        let entry_type = entry.header().entry_type();
        if entry_type != EntryType::Regular {
            return Err(
                "STORAGE_ERR_SECURITY: .dvbackup contém entrada não-regular (symlink/hardlink/device/FIFO proibido)."
                    .to_string(),
            );
        }

        let raw_path = entry
            .path()
            .map_err(|_| "STORAGE_ERR_SECURITY: Caminho inválido no TAR PAX.".to_string())?;
        let name = raw_path.to_string_lossy().into_owned();
        if !is_valid_dvbackup_entry_name(&name) {
            return Err(format!(
                "STORAGE_ERR_SECURITY: Entrada proibida em .dvbackup ('{name}')."
            ));
        }
        if !seen_entries.insert(name.clone()) {
            return Err(format!(
                "STORAGE_ERR_SECURITY: Entrada duplicada em .dvbackup ('{name}')."
            ));
        }

        let size = entry
            .header()
            .size()
            .map_err(|_| "STORAGE_ERR_CORRUPTED: Tamanho inválido na entrada TAR.".to_string())?;

        if name == "header.json" {
            if size as usize > DVBK_MAX_HEADER_BYTES {
                return Err("STORAGE_ERR_VALIDATION: header.json excede 64 KiB.".to_string());
            }
            let mut buf = Vec::with_capacity(size as usize);
            entry
                .take(DVBK_MAX_HEADER_BYTES as u64 + 1)
                .read_to_end(&mut buf)
                .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            if buf.len() > DVBK_MAX_HEADER_BYTES {
                return Err("STORAGE_ERR_VALIDATION: header.json excede 64 KiB.".to_string());
            }
            header_bytes = Some(buf);
        } else if name == "manifest.enc" {
            if size as usize > MAX_LARGE_AEAD_PLAINTEXT_BYTES + 16 {
                return Err(
                    "STORAGE_ERR_VALIDATION: manifest.enc excede limite máximo de 64 MiB."
                        .to_string(),
                );
            }
            let mut buf = Vec::with_capacity(size as usize);
            entry
                .take((MAX_LARGE_AEAD_PLAINTEXT_BYTES + 16) as u64 + 1)
                .read_to_end(&mut buf)
                .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            manifest_enc_bytes = Some(buf);
        } else if name == "storage.sqlite" {
            let dest = staging_dir.join("storage.sqlite");
            let mut out = File::create(&dest).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            std::io::copy(&mut entry, &mut out).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            out.sync_all().map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            set_private_file_permissions(&dest).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            sqlite_written = true;
        } else if let Some(rest) = name.strip_prefix("blobs/") {
            let obj_id = rest.strip_suffix(".devosenc").unwrap_or("").to_string();
            let dest = blobs_staging.join(rest);
            let mut out = File::create(&dest).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            let mut hasher = Sha256::new();
            let mut buf = vec![0u8; 64 * 1024];
            let mut written = 0u64;
            loop {
                let n = entry
                    .read(&mut buf)
                    .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
                if n == 0 {
                    break;
                }
                out.write_all(&buf[..n])
                    .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
                hasher.update(&buf[..n]);
                written = written.saturating_add(n as u64);
            }
            out.sync_all().map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            set_private_file_permissions(&dest).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            blob_hashes.insert(obj_id, (hex::encode(hasher.finalize()), written));
        }
    }

    let header_raw = header_bytes
        .ok_or_else(|| "STORAGE_ERR_CORRUPTED: header.json ausente no .dvbackup.".to_string())?;
    let manifest_enc = manifest_enc_bytes
        .ok_or_else(|| "STORAGE_ERR_CORRUPTED: manifest.enc ausente no .dvbackup.".to_string())?;
    if !sqlite_written {
        return Err("STORAGE_ERR_CORRUPTED: storage.sqlite ausente no .dvbackup.".to_string());
    }

    let header: DvbackupHeaderV1 = serde_json::from_slice(&header_raw)
        .map_err(|e| format!("STORAGE_ERR_CORRUPTED: header.json inválido: {e}"))?;
    if header.magic != DVBK_MAGIC || header.format_version != DVBK_FORMAT_VERSION {
        return Err(
            "STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION: Versão ou magic .dvbackup não suportado."
                .to_string(),
        );
    }

    // 1. Recupera EXCLUSIVAMENTE a `SMK` via `SmkRecoveryEnvelope` (`0x10`)
    let env_json = serde_json::to_string(&header.smk_recovery_envelope)
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?;
    let smk =
        SmkRecoveryEnvelope::unseal_smk_with_words(&env_json, &header.vault_id, recovery_words)?;

    // 2. Decifra e autentica `manifest.enc` (`AAD 0x16`) usando `storage_key` derivada da `SMK`
    let storage_key = SmkSubkeys::derive_storage_key(&smk);
    let mut manifest_nonce = [0u8; 12];
    hex::decode_to_slice(&header.manifest_nonce_hex, &mut manifest_nonce).map_err(|_| {
        "STORAGE_ERR_CORRUPTED: manifest_nonce_hex inválido em header.json.".to_string()
    })?;
    let aad = build_dvbackup_manifest_aad_0x16(&header.vault_id, &header_raw)?;
    let manifest_plain = decrypt_large_aead(&storage_key, &manifest_nonce, &aad, &manifest_enc)
        .map_err(|e| e.to_string())?;
    let manifest: DvbackupManifestV1 = serde_json::from_slice(&manifest_plain)
        .map_err(|e| format!("STORAGE_ERR_CORRUPTED: manifest.enc inválido: {e}"))?;

    // 3. Confere `storage.sqlite` (SHA-256 + tamanho + 3 pragmas SQLCipher)
    let staged_sqlite = staging_dir.join("storage.sqlite");
    let (actual_db_sha, actual_db_len) = sha256_file_hex_and_len(&staged_sqlite)?;
    if actual_db_sha != manifest.db_sha256 || actual_db_len != manifest.db_size_bytes {
        return Err(
            "STORAGE_ERR_CORRUPTED: storage.sqlite no .dvbackup diverge de manifest.enc."
                .to_string(),
        );
    }
    let storage_db_key = SmkSubkeys::derive_storage_db_key(&smk);
    let _ = StorageDatabase::validate_file_three_pragmas(&staged_sqlite, &storage_db_key)?;

    // 4. Confere todos os blobs `.devosenc` listados em `manifest.enc`
    for obj in &manifest.objects {
        let Some((actual_sha, actual_size)) = blob_hashes.get(&obj.object_id) else {
            return Err(format!(
                "STORAGE_ERR_CORRUPTED: Blob '{}' ausente no pacote .dvbackup.",
                obj.object_id
            ));
        };
        if actual_sha != &obj.ciphertext_sha256 || *actual_size != obj.ciphertext_size_bytes {
            return Err(format!(
                "STORAGE_ERR_CORRUPTED: Blob '{}' corrompido no pacote .dvbackup.",
                obj.object_id
            ));
        }
    }

    Ok((header, manifest, smk))
}

/// Restaura integralmente um pacote `.dvbackup` sob `RestoreTargetPolicy` (`clean` | `replace_storage_only`).
#[allow(clippy::too_many_arguments)]
pub fn restore_dvbackup_blocking(
    vault_db: &LocalDatabase,
    storage_db: &StorageDatabase,
    active_dek_for_replace: Option<&[u8; 32]>,
    archive_path: &Path,
    recovery_words: &[Zeroizing<String>],
    policy: &RestoreTargetPolicy,
) -> Result<RestoreFromLocalBackupResult, String> {
    let staging_dir = storage_db
        .db_dir()
        .join(format!(".dvbackup-restore-{}", Uuid::new_v4()));

    let res = (|| -> Result<RestoreFromLocalBackupResult, String> {
        // Verifica pré-condições de `RestoreTargetPolicy`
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

        let (header, manifest, smk) =
            extract_and_validate_dvbackup_to_staging(archive_path, recovery_words, &staging_dir)?;

        let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let storage_db_key = SmkSubkeys::derive_storage_db_key(&smk);
        let staged_sqlite = staging_dir.join("storage.sqlite");

        // Gera novo `writer_device_id` caso restaurado em máquina distinta e rebaixa `local_file_sources`
        let existing_hdr = vault_db.get_storage_vault_header().ok().flatten();
        let local_writer_device_id = existing_hdr
            .as_ref()
            .map(|h| h.writer_device_id.clone())
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let is_different_machine = header.source_device_id != local_writer_device_id;

        // Rebaixa `local_file_sources` -> `UNLINKED_RESTORED` e remapeia volumes externos -> `internal` no staged
        let restored_files_count = {
            let conn = rusqlite::Connection::open(&staged_sqlite)
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let hex_key = Zeroizing::new(hex::encode(&*storage_db_key));
            let pragma = Zeroizing::new(format!("PRAGMA key = \"x'{}'\";", *hex_key));
            conn.execute_batch(&pragma)
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

            if is_different_machine {
                let _ = conn.execute(
                    "UPDATE local_file_sources SET link_state = 'UNLINKED_RESTORED', updated_utc = ?1",
                    params![&now_utc],
                );
                let _ = conn.execute(
                    "UPDATE content_objects SET volume_id = 'internal' WHERE volume_id != 'internal'",
                    [],
                );
            }

            let cnt: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM vault_files WHERE catalog_state = 'ACTIVE'",
                    [],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            usize::try_from(cnt).unwrap_or(0)
        };

        // Instala blobs verificados em `store/encrypted/`
        let enc_dir = storage_db.store_dir().join("encrypted");
        ensure_private_dir(&enc_dir).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
        for obj in &manifest.objects {
            let src_blob = staging_dir
                .join("blobs")
                .join(format!("{}.devosenc", obj.object_id));
            let dst_blob = enc_dir.join(format!("{}.devosenc", obj.object_id));
            if !dst_blob.exists() {
                atomic_replace_file(&src_blob, &dst_blob)
                    .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
            }
        }

        // Arquiva cabeçalho anterior quando `replace_storage_only`
        if let RestoreTargetPolicy::ReplaceStorageOnly = policy
            && let Some(ref prev_hdr) = existing_hdr
        {
            let archived_path = storage_db.db_dir().join("storage-header-archived.json");
            let archived_bytes = serde_json::to_vec_pretty(prev_hdr)
                .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?;
            let _ = write_atomic_private_bytes(&archived_path, &archived_bytes);
        }

        // Instala novo `storage.sqlite` atomicamente
        storage_db.close_all();
        let _ = fs::remove_file(storage_db.db_path().with_extension("sqlite-wal"));
        let _ = fs::remove_file(storage_db.db_path().with_extension("sqlite-shm"));
        ensure_private_dir(storage_db.db_dir()).map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;
        atomic_replace_file(&staged_sqlite, storage_db.db_path())
            .map_err(|e| format!("STORAGE_ERR_IO: {e}"))?;

        // Re-embrulha a `SMK` restaurada sob a `DEK` (nova em `clean` ou ativa em `replace_storage_only`)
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

        let wrapped_smk_by_dek = crate::modules::vault::encryption::VaultCrypto::wrap_smk_with_dek(
            &target_dek,
            &header.vault_id,
            &smk,
        )
        .map_err(|_| "STORAGE_ERR_CRYPTO: Falha ao re-embrulhar SMK restaurada.".to_string())?;
        let env_json = serde_json::to_string(&header.smk_recovery_envelope)
            .map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?;

        let new_storage_hdr = crate::storage::local_database::StorageVaultHeaderRecord {
            vault_id: header.vault_id.clone(),
            writer_device_id: local_writer_device_id,
            writer_lease_epoch: 1,
            last_manifest_seq: 0,
            wrapped_smk_by_dek,
            smk_recovery_envelope: Some(env_json),
            pending_smk_recovery_envelope: None,
            recovery_confirmed: true,
            created_utc: header.created_utc.clone(),
            updated_utc: now_utc,
        };
        vault_db
            .upsert_storage_vault_header(&new_storage_hdr)
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let _ = vault_db.sync_storage_header_mirror(&new_storage_hdr);

        Ok(RestoreFromLocalBackupResult {
            cancelled: false,
            restored_vault_id: Some(header.vault_id),
            restored_files_count: Some(restored_files_count),
            marked_unlinked_restored: is_different_machine,
        })
    })();

    let _ = fs::remove_dir_all(&staging_dir);
    res
}
