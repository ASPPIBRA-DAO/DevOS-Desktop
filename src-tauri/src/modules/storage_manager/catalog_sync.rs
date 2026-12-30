//! Snapshot cifrado portátil do catálogo (`.dvss` v1, domínio **`0x15`**) e *Single-Writer*
//! *append-only* realista com fencing monotônico `(writer_lease_epoch, snapshot_seq)`.
//!
//! Especificação normativa: Seções 6.2, 7.1, 7.3 e 9.6 de `docs/architecture/storage-custody-architecture.md`.

use std::collections::{BTreeMap, HashSet};
use std::io::{Cursor, Read, Write};

use rand::RngCore;
use rand::rngs::OsRng;
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;
use zeroize::Zeroizing;

use crate::modules::storage_manager::recovery::SmkRecoveryEnvelope;
use crate::modules::storage_manager::stream_crypto::{ZeroizingAes256Gcm, decrypt_large_aead};
use crate::storage::storage_database::StorageDatabase;

pub const DVSS_MAGIC: &str = "DVSS";
pub const DVSS_FORMAT_VERSION: u16 = 1;
pub const DVSS_MAX_HEADER_BYTES: usize = 64 * 1024; // 64 KiB
pub const DVSS_MAX_COMPRESSED_BYTES: usize = 128 * 1024 * 1024; // 128 MiB
pub const DVSS_MAX_DECOMPRESSED_BYTES: usize = 256 * 1024 * 1024; // 256 MiB (anti-zip bomb)
pub const DVSS_DEFAULT_RETAINED_COUNT: usize = 3; // 1 ACTIVE + 2 RETAINED

/// Cabeçalho em claro de `.dvss` v1 (não confiável até autenticação AEAD do payload sob `0x15`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DvssHeaderV1 {
    pub magic: String,
    pub snapshot_version: u16,
    pub vault_id: String,
    pub snapshot_id: String,
    pub parent_snapshot_id: Option<String>,
    pub snapshot_seq: u64,
    pub writer_device_id: String,
    pub writer_lease_epoch: u64,
    pub created_utc: String,
    pub smk_recovery_envelope: SmkRecoveryEnvelope,
    pub payload_cipher: String,
    pub compression: String,
    pub payload_nonce_hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PortableFolderRow {
    pub id: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub system_category: Option<String>,
    pub is_favorited: i64,
    pub created_utc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PortableContentObjectRow {
    pub object_id: String,
    pub plaintext_sha256: String,
    pub plaintext_size_bytes: i64,
    pub ciphertext_sha256: Option<String>,
    pub ciphertext_size_bytes: Option<i64>,
    pub format_version: Option<i64>,
    pub wrapped_fek_aead: Option<String>,
    pub volume_id: String,
    pub blob_rel_path: String,
    pub local_state: String,
    pub protection_state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PortableFileRow {
    pub file_id: String,
    pub folder_id: String,
    pub display_name: String,
    pub extension: String,
    pub mime_type: String,
    pub category: String,
    pub is_favorited: i64,
    pub catalog_state: String,
    pub trashed_utc: Option<String>,
    pub created_utc: String,
    pub updated_utc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PortableFileVersionRow {
    pub file_id: String,
    pub version_number: i64,
    pub object_id: String,
    pub created_utc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PortableSyncReplicaRow {
    pub object_id: String,
    pub provider: String,
    pub remote_ref: Option<String>,
    pub cid_canonical_v1: Option<String>,
    pub replica_state: String,
    pub verified_ciphertext_sha256: Option<String>,
    pub last_verified_utc: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PortablePublicPublicationRow {
    pub pub_id: String,
    pub display_name: String,
    pub cid: String,
    pub repo_context: String,
    pub pin_type: String,
    pub plaintext_sha256: String,
    pub size_bytes: i64,
    pub origin: String,
    pub published_utc: String,
}

/// Payload portátil cifrado (`AAD 0x15`) — **ZERO** `local_file_sources` e **ZERO** paths do SO.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DvssPortablePayloadV1 {
    pub min_local_manifest_seq: u64,
    pub vault_folders: Vec<PortableFolderRow>,
    pub vault_files: Vec<PortableFileRow>,
    pub file_versions: Vec<PortableFileVersionRow>,
    pub content_objects: Vec<PortableContentObjectRow>,
    pub sync_replicas: Vec<PortableSyncReplicaRow>,
    pub public_publications: Vec<PortablePublicPublicationRow>,
    /// Objetos referenciados por snapshots `RETAINED` ainda não presentes neste payload.
    #[serde(default)]
    pub retained_object_ids: Vec<String>,
}

/// Constrói a AAD canônica do domínio **`0x15`** (`.dvss` v1):
/// `b"DEV0" || 2u16 BE || 0x15u8 || len_u16_be(vault_id) || vault_id || SHA256(header_json_bytes)`.
pub fn build_dvss_aad_0x15(vault_id: &str, header_json_bytes: &[u8]) -> Result<Vec<u8>, String> {
    let vid = vault_id.as_bytes();
    let len_u16 = u16::try_from(vid.len())
        .map_err(|_| "STORAGE_ERR_VALIDATION: vault_id excede u16::MAX.".to_string())?;
    let mut hasher = Sha256::new();
    hasher.update(header_json_bytes);
    let hdr_sha = hasher.finalize();

    let mut aad = Vec::with_capacity(4 + 2 + 1 + 2 + vid.len() + 32);
    aad.extend_from_slice(b"DEV0");
    aad.extend_from_slice(&2u16.to_be_bytes());
    aad.push(0x15u8);
    aad.extend_from_slice(&len_u16.to_be_bytes());
    aad.extend_from_slice(vid);
    aad.extend_from_slice(&hdr_sha);
    Ok(aad)
}

pub fn format_snapshot_filename(snapshot_seq: u64, snapshot_id: &str) -> String {
    format!("snapshot-{snapshot_seq:010}-{snapshot_id}.dvss")
}

pub fn is_snapshot_filename(name: &str) -> bool {
    name.starts_with("snapshot-")
        && name.ends_with(".dvss")
        && !name.contains('/')
        && !name.contains('\\')
}

/// Comprime bytes JSON em streaming `zstd` validando o teto `DVSS_MAX_COMPRESSED_BYTES` (`128 MiB`).
pub fn compress_dvss_zstd(raw_json: &[u8]) -> Result<Vec<u8>, String> {
    if raw_json.len() > DVSS_MAX_DECOMPRESSED_BYTES {
        return Err(
            "SNAPSHOT_TOO_LARGE: Payload .dvss excede 256 MiB antes da compressão.".to_string(),
        );
    }
    let mut out = Vec::new();
    {
        let mut encoder = zstd::stream::Encoder::new(&mut out, 3)
            .map_err(|e| format!("STORAGE_ERR_INTERNAL: Falha ao inicializar zstd: {e}"))?;
        encoder
            .write_all(raw_json)
            .map_err(|e| format!("STORAGE_ERR_INTERNAL: Falha na compressão zstd: {e}"))?;
        encoder
            .finish()
            .map_err(|e| format!("STORAGE_ERR_INTERNAL: Falha ao finalizar zstd: {e}"))?;
    }
    if out.len() > DVSS_MAX_COMPRESSED_BYTES {
        return Err("SNAPSHOT_TOO_LARGE: Snapshot .dvss comprimido excede 128 MiB.".to_string());
    }
    Ok(out)
}

/// Descomprime `zstd` com proteção estrita anti-*zip bomb* (interrompe imediatamente ao exceder `256 MiB`).
pub fn decompress_dvss_zstd_bounded(
    compressed: &[u8],
    max_decompressed: usize,
) -> Result<Zeroizing<Vec<u8>>, String> {
    if compressed.len() > DVSS_MAX_COMPRESSED_BYTES {
        return Err("SNAPSHOT_TOO_LARGE: Payload comprimido excede 128 MiB.".to_string());
    }
    let mut decoder = zstd::stream::Decoder::new(Cursor::new(compressed))
        .map_err(|e| format!("STORAGE_ERR_CORRUPTED: Stream zstd inválido: {e}"))?;
    let mut out = Zeroizing::new(Vec::new());
    let mut chunk = [0u8; 64 * 1024];
    loop {
        let n = decoder
            .read(&mut chunk)
            .map_err(|e| format!("STORAGE_ERR_CORRUPTED: Erro ao descomprimir zstd: {e}"))?;
        if n == 0 {
            break;
        }
        if out.len().saturating_add(n) > max_decompressed {
            return Err(format!(
                "SNAPSHOT_TOO_LARGE: Descompressão zstd abortada (zip bomb acima de {max_decompressed} bytes)."
            ));
        }
        out.extend_from_slice(&chunk[..n]);
    }
    Ok(out)
}

/// Formato físico no fio: `u32_be(header_len) || header_json_bytes || ciphertext_and_tag`.
pub fn encode_dvss_v1(
    storage_key: &[u8; 32],
    vault_id: &str,
    snapshot_id: &str,
    parent_snapshot_id: Option<String>,
    snapshot_seq: u64,
    writer_device_id: &str,
    writer_lease_epoch: u64,
    recovery_envelope: SmkRecoveryEnvelope,
    payload: &DvssPortablePayloadV1,
) -> Result<(DvssHeaderV1, Vec<u8>), String> {
    if snapshot_seq == 0 || writer_lease_epoch == 0 {
        return Err(
            "STORAGE_ERR_VALIDATION: snapshot_seq e writer_lease_epoch devem ser >= 1.".to_string(),
        );
    }
    let raw_json = Zeroizing::new(
        serde_json::to_vec(payload).map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?,
    );
    let compressed = Zeroizing::new(compress_dvss_zstd(&raw_json)?);

    let mut nonce = [0u8; 12];
    OsRng.fill_bytes(&mut nonce);

    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let header = DvssHeaderV1 {
        magic: DVSS_MAGIC.to_string(),
        snapshot_version: DVSS_FORMAT_VERSION,
        vault_id: vault_id.to_string(),
        snapshot_id: snapshot_id.to_string(),
        parent_snapshot_id,
        snapshot_seq,
        writer_device_id: writer_device_id.to_string(),
        writer_lease_epoch,
        created_utc: now_utc,
        smk_recovery_envelope: recovery_envelope,
        payload_cipher: "AES-256-GCM".to_string(),
        compression: "zstd".to_string(),
        payload_nonce_hex: hex::encode(nonce),
    };
    let header_bytes =
        serde_json::to_vec(&header).map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?;
    if header_bytes.len() > DVSS_MAX_HEADER_BYTES {
        return Err("SNAPSHOT_TOO_LARGE: Cabeçalho .dvss excede 64 KiB.".to_string());
    }

    let aad = build_dvss_aad_0x15(vault_id, &header_bytes)?;
    let key_z = Zeroizing::new(*storage_key);
    let cipher = ZeroizingAes256Gcm::new(&key_z);
    let mut ct = compressed.to_vec();
    let tag = cipher
        .encrypt_in_place_detached(&nonce, &aad, &mut ct)
        .map_err(|e| e.to_string())?;
    drop(cipher);
    ct.extend_from_slice(&tag);

    let header_len = u32::try_from(header_bytes.len())
        .map_err(|_| "SNAPSHOT_TOO_LARGE: header_len overflow.".to_string())?;
    let mut wire = Vec::with_capacity(4 + header_bytes.len() + ct.len());
    wire.extend_from_slice(&header_len.to_be_bytes());
    wire.extend_from_slice(&header_bytes);
    wire.extend_from_slice(&ct);

    Ok((header, wire))
}

/// Decodifica apenas o cabeçalho não-confiável (para pré-inspeção ou seleção de `SmkRecoveryEnvelope`).
pub fn decode_dvss_header_untrusted(
    wire: &[u8],
) -> Result<(DvssHeaderV1, Vec<u8>, Vec<u8>), String> {
    if wire.len() < 4 + 16 {
        return Err("STORAGE_ERR_CORRUPTED: Snapshot .dvss truncado.".to_string());
    }
    let header_len = u32::from_be_bytes([wire[0], wire[1], wire[2], wire[3]]) as usize;
    if header_len == 0 || header_len > DVSS_MAX_HEADER_BYTES || 4 + header_len > wire.len() {
        return Err("STORAGE_ERR_CORRUPTED: Tamanho de cabeçalho .dvss inválido.".to_string());
    }
    let header_raw = wire[4..4 + header_len].to_vec();
    let ct_and_tag = wire[4 + header_len..].to_vec();
    if ct_and_tag.len() > DVSS_MAX_COMPRESSED_BYTES + 16 {
        return Err("SNAPSHOT_TOO_LARGE: Payload cifrado .dvss excede 128 MiB.".to_string());
    }
    let header: DvssHeaderV1 = serde_json::from_slice(&header_raw)
        .map_err(|_| "STORAGE_ERR_CORRUPTED: Cabeçalho JSON .dvss inválido.".to_string())?;
    if header.magic != DVSS_MAGIC
        || header.snapshot_version != DVSS_FORMAT_VERSION
        || header.payload_cipher != "AES-256-GCM"
        || header.compression != "zstd"
    {
        return Err(
            "STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION: Cabeçalho .dvss não suportado.".to_string(),
        );
    }
    if header.snapshot_seq == 0 || header.writer_lease_epoch == 0 {
        return Err("STORAGE_ERR_CORRUPTED: Fencing monotônico inválido no .dvss.".to_string());
    }
    Ok((header, header_raw, ct_and_tag))
}

/// Decodifica, autentica (AEAD `0x15`) e descomprime (com proteção anti-*zip bomb*) um `.dvss` v1.
pub fn decode_dvss_v1(
    storage_key: &[u8; 32],
    wire: &[u8],
) -> Result<(DvssHeaderV1, DvssPortablePayloadV1), String> {
    let (header, header_raw, ct_and_tag) = decode_dvss_header_untrusted(wire)?;
    let mut nonce = [0u8; 12];
    hex::decode_to_slice(&header.payload_nonce_hex, &mut nonce)
        .map_err(|_| "STORAGE_ERR_CORRUPTED: payload_nonce_hex inválido em .dvss.".to_string())?;
    let aad = build_dvss_aad_0x15(&header.vault_id, &header_raw)?;
    let key_z = Zeroizing::new(*storage_key);
    let compressed =
        decrypt_large_aead(&key_z, &nonce, &aad, &ct_and_tag).map_err(|e| e.to_string())?;
    let raw_json = decompress_dvss_zstd_bounded(&compressed, DVSS_MAX_DECOMPRESSED_BYTES)?;
    let payload: DvssPortablePayloadV1 = serde_json::from_slice(&raw_json)
        .map_err(|e| format!("STORAGE_ERR_CORRUPTED: Payload JSON .dvss inválido: {e}"))?;
    Ok((header, payload))
}

/// Exporta as 6 tabelas portáteis (filtradas apenas para objetos `ENCRYPTED` com réplica ou já sincronizados)
/// garantindo **zero** `local_file_sources` e **zero** paths do SO.
pub fn export_portable_payload_from_conn(
    conn: &Connection,
    min_local_manifest_seq: u64,
) -> Result<DvssPortablePayloadV1, String> {
    // Coleta apenas objetos ENCRYPTED que já foram enviados (ou em processo) para provedor remoto
    let mut synced_obj_ids = HashSet::<String>::new();
    let mut st_obj = conn
        .prepare(
            "SELECT DISTINCT co.object_id
             FROM content_objects co
             JOIN sync_replicas sr ON sr.object_id = co.object_id
             WHERE co.protection_state = 'ENCRYPTED'
               AND sr.replica_state IN ('SYNCED', 'PINNED')",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    for row in st_obj
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    {
        synced_obj_ids.insert(row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
    }

    let mut content_objects = Vec::new();
    let mut st = conn
        .prepare(
            "SELECT object_id, plaintext_sha256, plaintext_size_bytes, ciphertext_sha256,
                    ciphertext_size_bytes, format_version, wrapped_fek_aead, blob_rel_path,
                    local_state, protection_state
             FROM content_objects
             WHERE protection_state = 'ENCRYPTED'
             ORDER BY object_id ASC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    for row in st
        .query_map([], |r| {
            let oid: String = r.get(0)?;
            Ok(PortableContentObjectRow {
                object_id: oid.clone(),
                plaintext_sha256: r.get(1)?,
                plaintext_size_bytes: r.get(2)?,
                ciphertext_sha256: r.get(3)?,
                ciphertext_size_bytes: r.get(4)?,
                format_version: r.get(5)?,
                wrapped_fek_aead: r.get(6)?,
                // Normaliza volume externo para 'internal' (portabilidade total entre computadores)
                volume_id: "internal".to_string(),
                blob_rel_path: format!("encrypted/{oid}.devosenc"),
                local_state: r.get(8)?,
                protection_state: r.get(9)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    {
        let item = row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        if synced_obj_ids.contains(&item.object_id) {
            content_objects.push(item);
        }
    }

    let mut file_versions = Vec::new();
    let mut included_file_ids = HashSet::<String>::new();
    let mut st_fv = conn
        .prepare(
            "SELECT file_id, version_number, object_id, created_utc
             FROM file_versions
             ORDER BY file_id ASC, version_number ASC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    for row in st_fv
        .query_map([], |r| {
            Ok(PortableFileVersionRow {
                file_id: r.get(0)?,
                version_number: r.get(1)?,
                object_id: r.get(2)?,
                created_utc: r.get(3)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    {
        let fv = row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        if synced_obj_ids.contains(&fv.object_id) {
            included_file_ids.insert(fv.file_id.clone());
            file_versions.push(fv);
        }
    }

    let mut vault_files = Vec::new();
    let mut included_folder_ids = HashSet::<String>::new();
    let mut st_vf = conn
        .prepare(
            "SELECT file_id, folder_id, display_name, extension, mime_type, category,
                    is_favorited, catalog_state, trashed_utc, created_utc, updated_utc
             FROM vault_files
             ORDER BY file_id ASC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    for row in st_vf
        .query_map([], |r| {
            Ok(PortableFileRow {
                file_id: r.get(0)?,
                folder_id: r.get(1)?,
                display_name: r.get(2)?,
                extension: r.get(3)?,
                mime_type: r.get(4)?,
                category: r.get(5)?,
                is_favorited: r.get(6)?,
                catalog_state: r.get(7)?,
                trashed_utc: r.get(8)?,
                created_utc: r.get(9)?,
                updated_utc: r.get(10)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    {
        let f = row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        if included_file_ids.contains(&f.file_id) {
            included_folder_ids.insert(f.folder_id.clone());
            vault_files.push(f);
        }
    }

    // Inclui toda a cadeia ancestral das pastas referenciadas
    let mut all_folders = BTreeMap::<String, PortableFolderRow>::new();
    let mut st_fd = conn
        .prepare(
            "SELECT id, parent_id, name, system_category, is_favorited, created_utc
             FROM vault_folders
             ORDER BY id ASC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    for row in st_fd
        .query_map([], |r| {
            Ok(PortableFolderRow {
                id: r.get(0)?,
                parent_id: r.get(1)?,
                name: r.get(2)?,
                system_category: r.get(3)?,
                is_favorited: r.get(4)?,
                created_utc: r.get(5)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    {
        let f = row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        all_folders.insert(f.id.clone(), f);
    }
    let mut needed_folders = included_folder_ids.clone();
    let mut queue: Vec<String> = included_folder_ids.into_iter().collect();
    while let Some(fid) = queue.pop() {
        if let Some(folder) = all_folders.get(&fid)
            && let Some(ref pid) = folder.parent_id
            && needed_folders.insert(pid.clone())
        {
            queue.push(pid.clone());
        }
    }
    let vault_folders: Vec<PortableFolderRow> = all_folders
        .into_values()
        .filter(|f| needed_folders.contains(&f.id))
        .collect();

    let mut sync_replicas = Vec::new();
    let mut st_sr = conn
        .prepare(
            "SELECT object_id, provider, remote_ref, cid_canonical_v1, replica_state,
                    verified_ciphertext_sha256, last_verified_utc, last_error
             FROM sync_replicas
             ORDER BY object_id ASC, provider ASC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    for row in st_sr
        .query_map([], |r| {
            Ok(PortableSyncReplicaRow {
                object_id: r.get(0)?,
                provider: r.get(1)?,
                remote_ref: r.get(2)?,
                cid_canonical_v1: r.get(3)?,
                replica_state: r.get(4)?,
                verified_ciphertext_sha256: r.get(5)?,
                last_verified_utc: r.get(6)?,
                last_error: r.get(7)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    {
        let sr = row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        if synced_obj_ids.contains(&sr.object_id) {
            sync_replicas.push(sr);
        }
    }

    let mut public_publications = Vec::new();
    let mut st_pp = conn
        .prepare(
            "SELECT pub_id, display_name, cid, repo_context, pin_type, plaintext_sha256,
                    size_bytes, origin, published_utc
             FROM public_publications
             ORDER BY pub_id ASC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    for row in st_pp
        .query_map([], |r| {
            Ok(PortablePublicPublicationRow {
                pub_id: r.get(0)?,
                display_name: r.get(1)?,
                cid: r.get(2)?,
                repo_context: r.get(3)?,
                pin_type: r.get(4)?,
                plaintext_sha256: r.get(5)?,
                size_bytes: r.get(6)?,
                origin: r.get(7)?,
                published_utc: r.get(8)?,
            })
        })
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
    {
        public_publications.push(row.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
    }

    Ok(DvssPortablePayloadV1 {
        min_local_manifest_seq,
        vault_folders,
        vault_files,
        file_versions,
        content_objects,
        sync_replicas,
        public_publications,
        retained_object_ids: Vec::new(),
    })
}

/// Garante pré-semeação de `volumes('internal')` e `provider_configs` (`asppibra_managed`, `google_drive`, `ipfs_psa`)
/// antes de importar qualquer snapshot portátil multi-provedor, evitando erros de FK (§9.6).
pub fn ensure_multi_provider_fk_seeds(
    conn: &Connection,
    store_dir_str: &str,
) -> Result<(), String> {
    conn.execute(
        "INSERT OR IGNORE INTO volumes (id, label, root_path, fs_type, max_file_bytes, state)
         VALUES ('internal', 'Armazenamento Interno', ?1, 'native', NULL, 'ONLINE')",
        params![store_dir_str],
    )
    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    for prov in ["asppibra_managed", "google_drive", "ipfs_psa"] {
        conn.execute(
            "INSERT OR IGNORE INTO provider_configs (provider, enabled, remote_deletions_suspended)
             VALUES (?1, 0, 0)",
            params![prov],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    }
    Ok(())
}

/// Aplica um payload `.dvss` v1 de forma determinística e segura:
/// - `preserve_local_only == true` (`adopt_remote`): preserva **100%** dos itens locais `LOCAL_ONLY` e `local_file_sources`;
/// - `preserve_local_only == false` (restauração limpa): rebaixa `local_file_sources` existentes para `UNLINKED_RESTORED`.
pub fn apply_portable_payload_in_db(
    storage_db: &StorageDatabase,
    header: &DvssHeaderV1,
    payload: &DvssPortablePayloadV1,
    provider_id: &str,
    remote_ref: &str,
    preserve_local_only: bool,
) -> Result<usize, String> {
    let store_dir_str = storage_db.store_dir().to_string_lossy().into_owned();
    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    storage_db.with_writer(|conn| {
        ensure_multi_provider_fk_seeds(conn, &store_dir_str)?;
        // Garante que qualquer provedor customizado citado em sync_replicas exista antes das inserções
        for sr in &payload.sync_replicas {
            conn.execute(
                "INSERT OR IGNORE INTO provider_configs (provider, enabled, remote_deletions_suspended)
                 VALUES (?1, 0, 0)",
                params![&sr.provider],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }

        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        // 1. Pastas (ordenadas pais antes de filhos via tentativas iterativas)
        let mut pending_folders = payload.vault_folders.clone();
        let mut guard_rounds = 0usize;
        while !pending_folders.is_empty() && guard_rounds < 64 {
            let mut next = Vec::new();
            for folder in pending_folders {
                let can_insert = match folder.parent_id {
                    None => true,
                    Some(ref pid) => tx
                        .query_row(
                            "SELECT EXISTS(SELECT 1 FROM vault_folders WHERE id = ?1)",
                            params![pid],
                            |r| r.get::<_, bool>(0),
                        )
                        .unwrap_or(false),
                };
                if can_insert {
                    tx.execute(
                        "INSERT OR IGNORE INTO vault_folders (id, parent_id, name, system_category, is_favorited, created_utc)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                        params![
                            folder.id,
                            folder.parent_id,
                            folder.name,
                            folder.system_category,
                            folder.is_favorited,
                            folder.created_utc,
                        ],
                    )
                    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
                } else {
                    next.push(folder);
                }
            }
            pending_folders = next;
            guard_rounds += 1;
        }

        // 2. Objetos (força volume_id='internal' e preserva local_state existente se já estiver VERIFIED local)
        for obj in &payload.content_objects {
            let existing_local: Option<String> = tx
                .query_row(
                    "SELECT local_state FROM content_objects WHERE object_id = ?1",
                    params![&obj.object_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if existing_local.is_none() {
                let target_local_state = if storage_db.store_dir().join(&obj.blob_rel_path).is_file() {
                    "VERIFIED"
                } else {
                    "MISSING_BLOB"
                };
                tx.execute(
                    "INSERT INTO content_objects (
                        object_id, plaintext_sha256, plaintext_size_bytes, ciphertext_sha256,
                        ciphertext_size_bytes, format_version, wrapped_fek_aead, volume_id,
                        blob_rel_path, local_state, protection_state
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'internal', ?8, ?9, ?10)",
                    params![
                        obj.object_id,
                        obj.plaintext_sha256,
                        obj.plaintext_size_bytes,
                        obj.ciphertext_sha256,
                        obj.ciphertext_size_bytes,
                        obj.format_version,
                        obj.wrapped_fek_aead,
                        format!("encrypted/{}.devosenc", obj.object_id),
                        target_local_state,
                        obj.protection_state,
                    ],
                )
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            }
        }

        // 3. Pré-registra objetos retidos como MISSING_BLOB antes de popular remote_snapshot_object_refs
        for retained_oid in &payload.retained_object_ids {
            tx.execute(
                "INSERT OR IGNORE INTO content_objects (
                    object_id, plaintext_sha256, plaintext_size_bytes, volume_id,
                    blob_rel_path, local_state, protection_state
                 ) VALUES (?1, ?2, 0, 'internal', ?3, 'MISSING_BLOB', 'PLAIN_MANAGED')",
                params![
                    retained_oid,
                    "0".repeat(64),
                    format!("encrypted/{retained_oid}.devosenc"),
                ],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }

        // 4. Arquivos e versões (sem sobrescrever itens locais extras em `adopt_remote`)
        for f in &payload.vault_files {
            tx.execute(
                "INSERT OR IGNORE INTO vault_files (
                    file_id, folder_id, display_name, extension, mime_type, category,
                    is_favorited, catalog_state, trashed_utc, created_utc, updated_utc
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                params![
                    f.file_id,
                    f.folder_id,
                    f.display_name,
                    f.extension,
                    f.mime_type,
                    f.category,
                    f.is_favorited,
                    f.catalog_state,
                    f.trashed_utc,
                    f.created_utc,
                    f.updated_utc,
                ],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }

        for fv in &payload.file_versions {
            tx.execute(
                "INSERT OR IGNORE INTO file_versions (file_id, version_number, object_id, created_utc)
                 VALUES (?1, ?2, ?3, ?4)",
                params![fv.file_id, fv.version_number, fv.object_id, fv.created_utc],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }

        // 5. Réplicas multi-provedor (preserva `ipfs_psa`, `google_drive`, `asppibra_managed`)
        for sr in &payload.sync_replicas {
            tx.execute(
                "INSERT INTO sync_replicas (
                    object_id, provider, remote_ref, cid_canonical_v1, replica_state,
                    verified_ciphertext_sha256, last_verified_utc, last_error
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(object_id, provider) DO UPDATE SET
                    remote_ref = excluded.remote_ref,
                    cid_canonical_v1 = COALESCE(excluded.cid_canonical_v1, sync_replicas.cid_canonical_v1),
                    replica_state = excluded.replica_state,
                    verified_ciphertext_sha256 = excluded.verified_ciphertext_sha256,
                    last_verified_utc = excluded.last_verified_utc,
                    last_error = excluded.last_error",
                params![
                    sr.object_id,
                    sr.provider,
                    sr.remote_ref,
                    sr.cid_canonical_v1,
                    sr.replica_state,
                    sr.verified_ciphertext_sha256,
                    sr.last_verified_utc,
                    sr.last_error,
                ],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }

        // 6. Publicações públicas
        for pp in &payload.public_publications {
            tx.execute(
                "INSERT OR IGNORE INTO public_publications (
                    pub_id, display_name, cid, repo_context, pin_type, plaintext_sha256,
                    size_bytes, origin, published_utc
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    pp.pub_id,
                    pp.display_name,
                    pp.cid,
                    pp.repo_context,
                    pp.pin_type,
                    pp.plaintext_sha256,
                    pp.size_bytes,
                    pp.origin,
                    pp.published_utc,
                ],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }

        // 7. Registra snapshot remoto adotado e libera suspensão de exclusões após reconciliação
        tx.execute(
            "INSERT OR REPLACE INTO remote_snapshots (
                snapshot_id, parent_snapshot_id, snapshot_seq, writer_device_id,
                writer_lease_epoch, provider, remote_ref, cid_canonical_v1,
                retention_state, created_utc
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, 'ACTIVE', ?8)",
            params![
                header.snapshot_id,
                header.parent_snapshot_id,
                i64::try_from(header.snapshot_seq).unwrap_or(1),
                header.writer_device_id,
                i64::try_from(header.writer_lease_epoch).unwrap_or(1),
                provider_id,
                remote_ref,
                header.created_utc,
            ],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        for obj in &payload.content_objects {
            tx.execute(
                "INSERT OR IGNORE INTO remote_snapshot_object_refs (snapshot_id, provider, object_id)
                 VALUES (?1, ?2, ?3)",
                params![header.snapshot_id, provider_id, obj.object_id],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }
        for retained_oid in &payload.retained_object_ids {
            tx.execute(
                "INSERT OR IGNORE INTO remote_snapshot_object_refs (snapshot_id, provider, object_id)
                 VALUES (?1, ?2, ?3)",
                params![header.snapshot_id, provider_id, retained_oid],
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        }

        tx.execute(
            "UPDATE provider_configs
             SET last_synced_snapshot_id = ?1,
                 last_synced_snapshot_seq = ?2,
                 remote_deletions_suspended = 0
             WHERE provider = ?3",
            params![
                header.snapshot_id,
                i64::try_from(header.snapshot_seq).unwrap_or(0),
                provider_id,
            ],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        if !preserve_local_only {
            let _ = tx.execute(
                "UPDATE local_file_sources SET link_state = 'UNLINKED_RESTORED', updated_utc = ?1",
                params![&now_utc],
            );
        }

        tx.commit().map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        Ok(payload.vault_files.len())
    })
}

/// Diagnóstico retornado pelo detector otimista *Single-Writer* (*append-only*).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ConflictDetectionOutcome {
    Clean,
    Conflict {
        reason_code: &'static str,
        max_remote_seq: u64,
        max_remote_epoch: u64,
        conflicting_snapshot_ids: Vec<String>,
    },
    RollbackDetected {
        remote_min_manifest_seq: u64,
        local_manifest_seq: u64,
    },
    ReplayDetected {
        remote_max_seq: u64,
        local_synced_seq: u64,
    },
}

/// Avalia todos os cabeçalhos remotos listados contra o estado local:
/// - 2+ `snapshot_id` distintos com o mesmo `snapshot_seq` (ou `writer_device_id` concorrentes) -> `CONFLICT`
/// - `remote.writer_lease_epoch > local_epoch` -> `WRITER_LEASE_SUPERSEDED`
/// - `remote.min_local_manifest_seq > local_manifest_seq` -> `LOCAL_STATE_ROLLBACK_DETECTED`
/// - `max_remote_seq < local_synced_seq` -> `STALE_REMOTE` (replay de snapshot antigo)
pub fn detect_single_writer_conflict(
    local_writer_device_id: &str,
    local_writer_lease_epoch: u64,
    local_synced_seq: u64,
    local_synced_snapshot_id: Option<&str>,
    local_manifest_seq: u64,
    remote_headers: &[DvssHeaderV1],
    remote_min_manifest_seqs: &[u64],
) -> ConflictDetectionOutcome {
    if remote_headers.is_empty() {
        return ConflictDetectionOutcome::Clean;
    }

    for &rm in remote_min_manifest_seqs {
        if rm > local_manifest_seq {
            return ConflictDetectionOutcome::RollbackDetected {
                remote_min_manifest_seq: rm,
                local_manifest_seq,
            };
        }
    }

    let max_remote_seq = remote_headers
        .iter()
        .map(|h| h.snapshot_seq)
        .max()
        .unwrap_or(0);
    let max_remote_epoch = remote_headers
        .iter()
        .map(|h| h.writer_lease_epoch)
        .max()
        .unwrap_or(0);

    // Replay de snapshot antigo em máquina já sincronizada
    if local_synced_seq > 0 && max_remote_seq < local_synced_seq {
        return ConflictDetectionOutcome::ReplayDetected {
            remote_max_seq: max_remote_seq,
            local_synced_seq,
        };
    }

    // Múltiplos snapshots no mesmo `snapshot_seq` (corrida simultânea de 2 escritores!)
    let mut by_seq: BTreeMap<u64, Vec<&DvssHeaderV1>> = BTreeMap::new();
    for h in remote_headers {
        by_seq.entry(h.snapshot_seq).or_default().push(h);
    }
    for (_seq, list) in by_seq {
        let unique_ids: HashSet<&str> = list.iter().map(|h| h.snapshot_id.as_str()).collect();
        if unique_ids.len() > 1 {
            return ConflictDetectionOutcome::Conflict {
                reason_code: "CONFLICT",
                max_remote_seq,
                max_remote_epoch,
                conflicting_snapshot_ids: list.iter().map(|h| h.snapshot_id.clone()).collect(),
            };
        }
    }

    // Lease superado por outro computador
    if max_remote_epoch > local_writer_lease_epoch {
        return ConflictDetectionOutcome::Conflict {
            reason_code: "WRITER_LEASE_SUPERSEDED",
            max_remote_seq,
            max_remote_epoch,
            conflicting_snapshot_ids: remote_headers
                .iter()
                .filter(|h| h.writer_lease_epoch == max_remote_epoch)
                .map(|h| h.snapshot_id.clone())
                .collect(),
        };
    }

    // Snapshot remoto mais recente com ID diferente do último sincronizado de outro device
    if let Some(top) = remote_headers
        .iter()
        .max_by_key(|h| (h.writer_lease_epoch, h.snapshot_seq))
        && top.writer_device_id != local_writer_device_id
        && local_synced_snapshot_id != Some(top.snapshot_id.as_str())
        && top.snapshot_seq >= local_synced_seq
        && local_synced_seq > 0
    {
        return ConflictDetectionOutcome::Conflict {
            reason_code: "CONFLICT",
            max_remote_seq,
            max_remote_epoch,
            conflicting_snapshot_ids: vec![top.snapshot_id.clone()],
        };
    }

    ConflictDetectionOutcome::Clean
}

/// Suspende imediatamente `pending_deletions` e poda de snapshots quando há conflito ou rollback.
pub fn suspend_remote_deletions_for_provider(
    conn: &Connection,
    provider_id: &str,
) -> Result<(), String> {
    conn.execute(
        "UPDATE provider_configs SET remote_deletions_suspended = 1 WHERE provider = ?1",
        params![provider_id],
    )
    .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    Ok(())
}

/// Gera uma chave de retenção marcando snapshots excedentes além de `keep_count` (padrão `3`:
/// `1 ACTIVE + 2 RETAINED`) como `EXPIRED_PENDING_DELETE`, **somente** se `remote_deletions_suspended == 0`.
pub fn expire_retained_snapshots_in_conn(
    conn: &Connection,
    provider_id: &str,
    keep_latest_only: bool,
) -> Result<(usize, usize), String> {
    let suspended: i64 = conn
        .query_row(
            "SELECT COALESCE(remote_deletions_suspended, 0) FROM provider_configs WHERE provider = ?1",
            params![provider_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        .unwrap_or(0);
    if suspended != 0 {
        return Err(
            "REMOTE_DELETIONS_SUSPENDED: Exclusão de snapshots bloqueada enquanto houver conflito ou alerta de integridade pendente."
                .to_string(),
        );
    }

    let keep = if keep_latest_only {
        1usize
    } else {
        DVSS_DEFAULT_RETAINED_COUNT
    };

    let mut st = conn
        .prepare(
            "SELECT snapshot_id, remote_ref
             FROM remote_snapshots
             WHERE provider = ?1 AND retention_state IN ('ACTIVE', 'RETAINED')
             ORDER BY writer_lease_epoch DESC, snapshot_seq DESC",
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let rows: Vec<(String, String)> = st
        .query_map(params![provider_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    if rows.len() <= keep {
        return Ok((0, 0));
    }

    let now_utc = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let mut expired = 0usize;
    let mut queued = 0usize;
    for (snap_id, remote_ref) in rows.into_iter().skip(keep) {
        conn.execute(
            "UPDATE remote_snapshots SET retention_state = 'EXPIRED_PENDING_DELETE'
             WHERE snapshot_id = ?1 AND provider = ?2",
            params![&snap_id, provider_id],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let del_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO pending_deletions (
                del_id, object_id, snapshot_id_target, provider, remote_ref,
                snapshot_id_required, state, attempts, last_error, created_utc
             ) VALUES (?1, NULL, ?2, ?3, ?4, NULL, 'READY', 0, NULL, ?5)",
            params![del_id, &snap_id, provider_id, &remote_ref, &now_utc],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        expired += 1;
        queued += 1;
    }

    Ok((expired, queued))
}
