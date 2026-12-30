//! Manifesto externo autenticado (`backup-manifest.json` — domínio binário canônico `0x14`, vetor `245B`),
//! Online Backup SQLCipher (`auto`, `pre_adopt`, `pre_restore`), âncora monotônica externa (`MonotonicAnchorPort`)
//! e coleta de lixo não-destrutiva governada por `gc_tombstones`.

use std::collections::{BTreeSet, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use hmac::{Hmac, Mac};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::shared::fs_atomic::{ensure_private_dir, write_atomic_private_bytes};
use crate::storage::LocalDatabase;
use crate::storage::storage_database::StorageDatabase;
use crate::storage::storage_migrations::STORAGE_SCHEMA_VERSION;

type HmacSha256 = Hmac<Sha256>;

pub const BACKUP_MANIFEST_FORMAT_VERSION: u16 = 1;
pub const MAX_AUTO_BACKUPS_RETAINED: usize = 20;
pub const MIN_AUTO_BACKUPS_RETAINED: usize = 3;
pub const PRE_OPERATION_RETENTION_DAYS: i64 = 30;

/// Tipos normativos de backup local do catálogo SQLCipher (`kind_tag: 1 = auto, 2 = pre_adopt, 3 = pre_restore`).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CatalogBackupKind {
    Auto,
    PreAdopt,
    PreRestore,
}

impl CatalogBackupKind {
    pub fn kind_tag(self) -> u8 {
        match self {
            CatalogBackupKind::Auto => 1u8,
            CatalogBackupKind::PreAdopt => 2u8,
            CatalogBackupKind::PreRestore => 3u8,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            CatalogBackupKind::Auto => "auto",
            CatalogBackupKind::PreAdopt => "pre_adopt",
            CatalogBackupKind::PreRestore => "pre_restore",
        }
    }
}

/// Entrada individual de backup em `backup-manifest.json` (`#[serde(deny_unknown_fields)]`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupManifestEntryV1 {
    pub backup_id: String,
    pub kind: CatalogBackupKind,
    pub file_name: String,
    pub db_sha256: String,
    pub db_size_bytes: u64,
    pub snapshot_id: Option<String>,
    pub created_utc: String,
    pub expires_utc: Option<String>,
    pub referenced_object_ids: Vec<String>,
}

/// Manifesto externo autenticado `<app_data_dir>/db/backups/backup-manifest.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupManifestV1 {
    pub format_version: u16,
    pub vault_id: String,
    pub manifest_generation_id: String,
    pub manifest_seq: u64,
    pub updated_utc: String,
    pub backups: Vec<BackupManifestEntryV1>,
    pub hmac_sha256_hex: String,
}

/// Estado persistido pela âncora monotônica independente (`MonotonicAnchorPort`, fora de `<app_data_dir>`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MonotonicAnchorRecord {
    pub vault_id: String,
    pub last_manifest_seq: u64,
    pub manifest_hmac_prefix: String,
}

/// Porta abstrata da Âncora 1 Anti-Rollback (Keyring do SO / armazenamento independente fora de `$DATA_DIR`).
pub trait MonotonicAnchorPort: Send + Sync {
    fn read_anchor(&self, vault_id: &str) -> Result<Option<MonotonicAnchorRecord>, String>;
    fn write_anchor(&self, record: &MonotonicAnchorRecord) -> Result<(), String>;
}

/// Âncora em memória / configurável (utilizada para testes determinísticos de rollback e hosts headless sem keyring).
#[derive(Default)]
pub struct InMemoryMonotonicAnchor {
    records: Mutex<std::collections::HashMap<String, MonotonicAnchorRecord>>,
    disabled: bool,
}

impl InMemoryMonotonicAnchor {
    pub fn new_enabled() -> Self {
        Self {
            records: Mutex::new(std::collections::HashMap::new()),
            disabled: false,
        }
    }

    /// Simula um host Linux headless onde nenhum serviço de keyring do SO está ativo.
    pub fn new_unavailable() -> Self {
        Self {
            records: Mutex::new(std::collections::HashMap::new()),
            disabled: true,
        }
    }
}

impl MonotonicAnchorPort for InMemoryMonotonicAnchor {
    fn read_anchor(&self, vault_id: &str) -> Result<Option<MonotonicAnchorRecord>, String> {
        if self.disabled {
            return Ok(None);
        }
        let g = self
            .records
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: MonotonicAnchor envenenada.".to_string())?;
        Ok(g.get(vault_id).cloned())
    }

    fn write_anchor(&self, record: &MonotonicAnchorRecord) -> Result<(), String> {
        if self.disabled {
            return Ok(());
        }
        let mut g = self
            .records
            .lock()
            .map_err(|_| "STORAGE_ERR_INTERNAL: MonotonicAnchor envenenada.".to_string())?;
        g.insert(record.vault_id.clone(), record.clone());
        Ok(())
    }
}

/// Âncora independente persistida fora de `$DATA_DIR` (em `dirs::config_dir()/br.aspp.devos.node/anchors/`).
pub struct ConfigDirMonotonicAnchor {
    anchor_dir: Option<PathBuf>,
}

impl ConfigDirMonotonicAnchor {
    pub fn new_default() -> Self {
        let anchor_dir = dirs::config_dir().map(|c| c.join("br.aspp.devos.node").join("anchors"));
        Self { anchor_dir }
    }

    pub fn with_custom_dir(dir: PathBuf) -> Self {
        Self {
            anchor_dir: Some(dir),
        }
    }

    fn file_for_vault(&self, vault_id: &str) -> Result<Option<PathBuf>, String> {
        let uuid = parse_uuid_16b(vault_id)?;
        let Some(ref base) = self.anchor_dir else {
            return Ok(None);
        };
        Ok(Some(
            base.join(format!("anchor-{}.json", hex::encode(uuid))),
        ))
    }
}

impl MonotonicAnchorPort for ConfigDirMonotonicAnchor {
    fn read_anchor(&self, vault_id: &str) -> Result<Option<MonotonicAnchorRecord>, String> {
        let Some(path) = self.file_for_vault(vault_id)? else {
            return Ok(None);
        };
        if !path.is_file() {
            return Ok(None);
        }
        let raw = fs::read_to_string(&path)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler âncora monotônica externa: {e}"))?;
        let parsed: MonotonicAnchorRecord = serde_json::from_str(&raw).map_err(|e| {
            format!("STORAGE_ERR_CRYPTO: Âncora monotônica externa corrompida: {e}")
        })?;
        Ok(Some(parsed))
    }

    fn write_anchor(&self, record: &MonotonicAnchorRecord) -> Result<(), String> {
        let Some(path) = self.file_for_vault(&record.vault_id)? else {
            return Ok(());
        };
        if let Some(parent) = path.parent() {
            ensure_private_dir(parent).map_err(|e| {
                format!("STORAGE_ERR_IO: Falha ao proteger diretório da âncora: {e}")
            })?;
        }
        let bytes =
            serde_json::to_vec_pretty(record).map_err(|e| format!("STORAGE_ERR_INTERNAL: {e}"))?;
        write_atomic_private_bytes(&path, &bytes)
            .map_err(|e| format!("STORAGE_ERR_IO: Falha ao gravar âncora monotônica: {e}"))?;
        Ok(())
    }
}

// ----------------------------------------------------------------------
// Validações estritas e Codificação Binária Canônica `0x14` (Seção 7.2)
// ----------------------------------------------------------------------

fn parse_uuid_16b(raw: &str) -> Result<[u8; 16], String> {
    let parsed = Uuid::parse_str(raw)
        .map_err(|_| format!("BACKUP_MANIFEST_CORRUPTED: UUID inválido ('{raw}')."))?;
    Ok(*parsed.as_bytes())
}

fn validate_canonical_rfc3339_utc(ts: &str) -> Result<(), String> {
    // Exige estritamente `YYYY-MM-DDTHH:MM:SSZ` (20 bytes ASCII)
    let b = ts.as_bytes();
    let valid_shape = b.len() == 20
        && b[4] == b'-'
        && b[7] == b'-'
        && b[10] == b'T'
        && b[13] == b':'
        && b[16] == b':'
        && b[19] == b'Z'
        && b[0..4].iter().all(u8::is_ascii_digit)
        && b[5..7].iter().all(u8::is_ascii_digit)
        && b[8..10].iter().all(u8::is_ascii_digit)
        && b[11..13].iter().all(u8::is_ascii_digit)
        && b[14..16].iter().all(u8::is_ascii_digit)
        && b[17..19].iter().all(u8::is_ascii_digit);
    if !valid_shape {
        return Err(
            "BACKUP_MANIFEST_CORRUPTED: Timestamp fora do formato canônico RFC3339 UTC (YYYY-MM-DDTHH:MM:SSZ)."
                .to_string(),
        );
    }
    Ok(())
}

fn decode_lowercase_hex_32b(hex_str: &str) -> Result<[u8; 32], String> {
    if hex_str.len() != 64
        || !hex_str
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return Err(
            "BACKUP_MANIFEST_CORRUPTED: Hash hexadecimal deve conter exatamente 64 caracteres [0-9a-f]."
                .to_string(),
        );
    }
    let mut out = [0u8; 32];
    hex::decode_to_slice(hex_str, &mut out)
        .map_err(|_| "BACKUP_MANIFEST_CORRUPTED: Falha ao decodificar hash hex.".to_string())?;
    Ok(out)
}

/// Valida estritamente `^storage-(auto|pre_adopt|pre_restore)-[0-9]{6}-[0-9a-f-]{36}\.sqlite\.bak$`
/// impedindo qualquer separador de diretório (`/`, `\`) ou travessia `..`.
pub fn validate_backup_file_name(
    file_name: &str,
    expected_kind: Option<CatalogBackupKind>,
) -> Result<(), String> {
    if file_name.contains('/') || file_name.contains('\\') || file_name.contains("..") {
        return Err(
            "BACKUP_MANIFEST_CORRUPTED: fileName contém separador de caminho proibido.".to_string(),
        );
    }
    let Some(rest) = file_name.strip_prefix("storage-") else {
        return Err("BACKUP_MANIFEST_CORRUPTED: fileName sem prefixo 'storage-'.".to_string());
    };
    let Some(without_ext) = rest.strip_suffix(".sqlite.bak") else {
        return Err("BACKUP_MANIFEST_CORRUPTED: fileName sem sufixo '.sqlite.bak'.".to_string());
    };

    let (parsed_kind, after_kind) = if let Some(s) = without_ext.strip_prefix("auto-") {
        (CatalogBackupKind::Auto, s)
    } else if let Some(s) = without_ext.strip_prefix("pre_adopt-") {
        (CatalogBackupKind::PreAdopt, s)
    } else if let Some(s) = without_ext.strip_prefix("pre_restore-") {
        (CatalogBackupKind::PreRestore, s)
    } else {
        return Err("BACKUP_MANIFEST_CORRUPTED: tipo inválido em fileName.".to_string());
    };

    if let Some(exp) = expected_kind
        && exp != parsed_kind
    {
        return Err("BACKUP_MANIFEST_CORRUPTED: kind diverge do fileName.".to_string());
    }

    if after_kind.len() != 6 + 1 + 36 {
        return Err(
            "BACKUP_MANIFEST_CORRUPTED: comprimento inválido de seq/UUID em fileName.".to_string(),
        );
    }
    let seq_part = &after_kind[0..6];
    let sep = after_kind.as_bytes()[6];
    let uuid_part = &after_kind[7..];

    if sep != b'-'
        || !seq_part.bytes().all(|b| b.is_ascii_digit())
        || !uuid_part
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b) || b == b'-')
    {
        return Err("BACKUP_MANIFEST_CORRUPTED: seq ou UUID malformado em fileName.".to_string());
    }
    let _ = parse_uuid_16b(uuid_part)?;
    Ok(())
}

fn push_len_u16_str(buf: &mut Vec<u8>, s: &str) -> Result<(), String> {
    let len = u16::try_from(s.len())
        .map_err(|_| "BACKUP_MANIFEST_CORRUPTED: String excede u16::MAX.".to_string())?;
    buf.extend_from_slice(&len.to_be_bytes());
    buf.extend_from_slice(s.as_bytes());
    Ok(())
}

/// Constrói a representação binária canônica determinística `encode_manifest_canonical_bytes_v1`
/// (Seção 7.2 — domínio `0x14`; produz exatamente `245 bytes` no vetor normativo).
pub fn encode_manifest_canonical_bytes_v1(manifest: &BackupManifestV1) -> Result<Vec<u8>, String> {
    if manifest.format_version != BACKUP_MANIFEST_FORMAT_VERSION {
        return Err(format!(
            "STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION: formatVersion {} não suportado em backup-manifest.json.",
            manifest.format_version
        ));
    }

    let vault_id_16b = parse_uuid_16b(&manifest.vault_id)?;
    let gen_id_16b = parse_uuid_16b(&manifest.manifest_generation_id)?;
    validate_canonical_rfc3339_utc(&manifest.updated_utc)?;

    struct CanonicalEntry<'a> {
        backup_id_16b: [u8; 16],
        entry: &'a BackupManifestEntryV1,
        db_sha256_32b: [u8; 32],
        snapshot_uuid_16b: Option<[u8; 16]>,
        sorted_refs: Vec<[u8; 16]>,
    }

    let mut prepared = Vec::with_capacity(manifest.backups.len());
    let mut seen_backup_ids = HashSet::with_capacity(manifest.backups.len());

    for item in &manifest.backups {
        let backup_id_16b = parse_uuid_16b(&item.backup_id)?;
        if !seen_backup_ids.insert(backup_id_16b) {
            return Err("BACKUP_MANIFEST_CORRUPTED: backupId duplicado no manifesto.".to_string());
        }
        validate_backup_file_name(&item.file_name, Some(item.kind))?;
        let db_sha256_32b = decode_lowercase_hex_32b(&item.db_sha256)?;
        validate_canonical_rfc3339_utc(&item.created_utc)?;
        if let Some(ref exp) = item.expires_utc {
            validate_canonical_rfc3339_utc(exp)?;
        }
        let snapshot_uuid_16b = match item.snapshot_id {
            Some(ref s) => Some(parse_uuid_16b(s)?),
            None => None,
        };

        let mut unique_refs = BTreeSet::new();
        for obj_id in &item.referenced_object_ids {
            unique_refs.insert(parse_uuid_16b(obj_id)?);
        }

        prepared.push(CanonicalEntry {
            backup_id_16b,
            entry: item,
            db_sha256_32b,
            snapshot_uuid_16b,
            sorted_refs: unique_refs.into_iter().collect(),
        });
    }

    prepared.sort_by_key(|e| e.backup_id_16b);

    let mut buf = Vec::with_capacity(256);
    // Prefixo canônico: b"DEV0" (4B) || 2u16 BE (2B) || 0x14u8 (1B)
    buf.extend_from_slice(b"DEV0");
    buf.extend_from_slice(&2u16.to_be_bytes());
    buf.push(0x14u8);

    buf.extend_from_slice(&manifest.format_version.to_be_bytes());
    buf.extend_from_slice(&vault_id_16b);
    buf.extend_from_slice(&gen_id_16b);
    buf.extend_from_slice(&manifest.manifest_seq.to_be_bytes());
    push_len_u16_str(&mut buf, &manifest.updated_utc)?;

    let backups_count = u32::try_from(prepared.len()).map_err(|_| {
        "BACKUP_MANIFEST_CORRUPTED: Quantidade de backups excede u32::MAX.".to_string()
    })?;
    buf.extend_from_slice(&backups_count.to_be_bytes());

    for item in prepared {
        buf.extend_from_slice(&item.backup_id_16b);
        buf.push(item.entry.kind.kind_tag());
        push_len_u16_str(&mut buf, &item.entry.file_name)?;
        buf.extend_from_slice(&item.db_sha256_32b);
        buf.extend_from_slice(&item.entry.db_size_bytes.to_be_bytes());
        match item.snapshot_uuid_16b {
            None => buf.push(0x00u8),
            Some(uuid_bytes) => {
                buf.push(0x01u8);
                buf.extend_from_slice(&uuid_bytes);
            }
        }
        push_len_u16_str(&mut buf, &item.entry.created_utc)?;
        match item.entry.expires_utc {
            None => buf.push(0x00u8),
            Some(ref exp) => {
                buf.push(0x01u8);
                push_len_u16_str(&mut buf, exp)?;
            }
        }
        let refs_count = u32::try_from(item.sorted_refs.len())
            .map_err(|_| "BACKUP_MANIFEST_CORRUPTED: refs_count excede u32::MAX.".to_string())?;
        buf.extend_from_slice(&refs_count.to_be_bytes());
        for ref_uuid in item.sorted_refs {
            buf.extend_from_slice(&ref_uuid);
        }
    }

    Ok(buf)
}

/// Calcula o `hmacSha256Hex` (64 hex minúsculos) sobre `encode_manifest_canonical_bytes_v1`.
pub fn compute_manifest_hmac_hex(
    storage_manifest_key: &[u8; 32],
    manifest: &BackupManifestV1,
) -> Result<String, String> {
    let canonical = encode_manifest_canonical_bytes_v1(manifest)?;
    let mut mac = <HmacSha256 as Mac>::new_from_slice(storage_manifest_key)
        .map_err(|_| "STORAGE_ERR_CRYPTO: Chave HMAC inválida.".to_string())?;
    mac.update(&canonical);
    Ok(hex::encode(mac.finalize().into_bytes()))
}

/// Verifica `hmacSha256Hex` em tempo constante (`Mac::verify_slice`).
pub fn verify_manifest_hmac_constant_time(
    storage_manifest_key: &[u8; 32],
    manifest: &BackupManifestV1,
) -> Result<(), String> {
    let expected_tag = decode_lowercase_hex_32b(&manifest.hmac_sha256_hex)?;
    let canonical = encode_manifest_canonical_bytes_v1(manifest)?;
    let mut mac = <HmacSha256 as Mac>::new_from_slice(storage_manifest_key)
        .map_err(|_| "STORAGE_ERR_CRYPTO: Chave HMAC inválida.".to_string())?;
    mac.update(&canonical);
    mac.verify_slice(&expected_tag).map_err(|_| {
        "BACKUP_MANIFEST_CORRUPTED: Falha de autenticação HMAC-SHA256 em backup-manifest.json."
            .to_string()
    })
}

pub fn manifest_file_path(db_dir: &Path) -> PathBuf {
    db_dir.join("backups").join("backup-manifest.json")
}

pub fn backups_dir_path(db_dir: &Path) -> PathBuf {
    db_dir.join("backups")
}

/// Carrega e autentica `backup-manifest.json` verificando:
/// 1. Parsing estrito `deny_unknown_fields` e `formatVersion == 1`;
/// 2. `HMAC-SHA256` em tempo constante (`storage_manifest_key`);
/// 3. `vaultId == expected_vault_id`;
/// 4. `manifestSeq >= header_last_manifest_seq` (anti-rollback local);
/// 5. `MonotonicAnchorPort` (Âncora 1 externa quando presente).
pub fn load_and_authenticate_manifest(
    db_dir: &Path,
    storage_manifest_key: &[u8; 32],
    expected_vault_id: &str,
    header_last_manifest_seq: u64,
    anchor: &dyn MonotonicAnchorPort,
) -> Result<Option<BackupManifestV1>, String> {
    let path = manifest_file_path(db_dir);
    let anchor_rec = anchor.read_anchor(expected_vault_id)?;

    if !path.exists() {
        if header_last_manifest_seq > 0
            || anchor_rec.as_ref().is_some_and(|a| a.last_manifest_seq > 0)
        {
            return Err(
                "BACKUP_MANIFEST_CORRUPTED: backup-manifest.json ausente embora last_manifest_seq > 0."
                    .to_string(),
            );
        }
        return Ok(None);
    }

    let meta = fs::symlink_metadata(&path)
        .map_err(|e| format!("BACKUP_MANIFEST_CORRUPTED: Falha ao inspecionar manifesto: {e}"))?;
    if !meta.file_type().is_file() {
        return Err(
            "BACKUP_MANIFEST_CORRUPTED: backup-manifest.json não é um arquivo regular.".to_string(),
        );
    }

    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("BACKUP_MANIFEST_CORRUPTED: Falha ao ler manifesto: {e}"))?;
    let parsed: serde_json::Value = serde_json::from_str(&raw)
        .map_err(|e| format!("BACKUP_MANIFEST_CORRUPTED: JSON inválido no manifesto: {e}"))?;

    if let Some(ver) = parsed.get("formatVersion").and_then(|v| v.as_u64())
        && ver != u64::from(BACKUP_MANIFEST_FORMAT_VERSION)
    {
        return Err(format!(
            "STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION: formatVersion {ver} não suportado."
        ));
    }

    let manifest: BackupManifestV1 = serde_json::from_value(parsed).map_err(|e| {
        format!("BACKUP_MANIFEST_CORRUPTED: Esquema inválido em backup-manifest.json: {e}")
    })?;

    verify_manifest_hmac_constant_time(storage_manifest_key, &manifest)?;

    if manifest.vault_id != expected_vault_id {
        return Err(
            "BACKUP_MANIFEST_CORRUPTED: vaultId do manifesto diverge de storage_vault_header."
                .to_string(),
        );
    }

    if manifest.manifest_seq < header_last_manifest_seq {
        return Err(format!(
            "LOCAL_STATE_ROLLBACK_DETECTED: manifestSeq ({}) menor que storage_vault_header.last_manifest_seq ({header_last_manifest_seq}).",
            manifest.manifest_seq
        ));
    }

    if let Some(anc) = anchor_rec {
        if manifest.manifest_seq < anc.last_manifest_seq {
            return Err(format!(
                "LOCAL_STATE_ROLLBACK_DETECTED: manifestSeq ({}) menor que a âncora externa do SO ({}).",
                manifest.manifest_seq, anc.last_manifest_seq
            ));
        }
        if manifest.manifest_seq == anc.last_manifest_seq
            && !manifest
                .hmac_sha256_hex
                .starts_with(&anc.manifest_hmac_prefix)
        {
            return Err(
                "BACKUP_MANIFEST_CORRUPTED: Prefixo HMAC diverge da âncora externa do SO."
                    .to_string(),
            );
        }
    }

    Ok(Some(manifest))
}

fn compute_file_sha256_and_size(path: &Path) -> Result<(String, u64), String> {
    let meta = fs::symlink_metadata(path).map_err(|e| {
        format!(
            "STORAGE_ERR_IO: Falha ao inspecionar '{}': {e}",
            path.display()
        )
    })?;
    if !meta.file_type().is_file() {
        return Err(
            "STORAGE_ERR_SECURITY: Arquivo de backup não pode ser link simbólico.".to_string(),
        );
    }
    let bytes = fs::read(path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao ler backup para hash: {e}"))?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    Ok((hex::encode(hasher.finalize()), bytes.len() as u64))
}

fn collect_referenced_object_ids(conn: &Connection) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT DISTINCT object_id FROM file_versions ORDER BY object_id ASC")
        .map_err(|e| format!("STORAGE_ERR_DB: Falha ao listar object_ids referenciados: {e}"))?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
    }
    Ok(out)
}

/// Gera um novo backup consistente do `storage.sqlite` (Online Backup API + validação dos 3 pragmas),
/// autentica e grava `backup-manifest.json` (`manifestSeq + 1`), sincroniza `storage_vault_header`,
/// `storage-header.bak.json` e `MonotonicAnchorPort`, e poda gerações `auto > 20` (mantendo mín. `3`).
pub fn create_authenticated_catalog_backup(
    vault_db: &LocalDatabase,
    storage_db: &StorageDatabase,
    storage_db_key: &[u8; 32],
    storage_manifest_key: &[u8; 32],
    vault_id: &str,
    kind: CatalogBackupKind,
    snapshot_id: Option<String>,
    anchor: &dyn MonotonicAnchorPort,
) -> Result<BackupManifestEntryV1, String> {
    let header = vault_db
        .get_storage_vault_header()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        .ok_or_else(|| "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string())?;

    let existing_manifest = load_and_authenticate_manifest(
        storage_db.db_dir(),
        storage_manifest_key,
        vault_id,
        header.last_manifest_seq,
        anchor,
    )?;

    let prev_seq = existing_manifest
        .as_ref()
        .map(|m| m.manifest_seq.max(header.last_manifest_seq))
        .unwrap_or(header.last_manifest_seq);
    let next_seq = prev_seq
        .checked_add(1)
        .ok_or_else(|| "STORAGE_ERR_INTERNAL: Overflow de manifestSeq.".to_string())?;

    let backups_dir = backups_dir_path(storage_db.db_dir());
    ensure_private_dir(&backups_dir)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao criar db/backups: {e}"))?;

    let now = chrono::Utc::now();
    let now_utc = now.format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let expires_utc = match kind {
        CatalogBackupKind::Auto => None,
        CatalogBackupKind::PreAdopt | CatalogBackupKind::PreRestore => Some(
            (now + chrono::Duration::days(PRE_OPERATION_RETENTION_DAYS))
                .format("%Y-%m-%dT%H:%M:%SZ")
                .to_string(),
        ),
    };

    let backup_id = Uuid::new_v4().to_string();
    let seq_padded = format!("{:06}", next_seq.min(999_999));
    let file_name = format!(
        "storage-{}-{seq_padded}-{backup_id}.sqlite.bak",
        kind.as_str()
    );
    validate_backup_file_name(&file_name, Some(kind))?;

    let final_bak_path = backups_dir.join(&file_name);
    let temp_bak_path = backups_dir.join(format!(".{file_name}.staging"));

    // Atualiza `db_generation_meta` no banco ativo antes de extrair a cópia Online Backup
    let referenced_object_ids = storage_db.with_writer(|conn| {
        let seq_i64 = i64::try_from(next_seq).unwrap_or(i64::MAX);
        conn.execute(
            "UPDATE db_generation_meta
             SET manifest_seq = ?1, schema_version = ?2, updated_utc = ?3
             WHERE id = 1",
            rusqlite::params![seq_i64, STORAGE_SCHEMA_VERSION, &now_utc],
        )
        .map_err(|e| format!("STORAGE_ERR_DB: Falha ao atualizar db_generation_meta: {e}"))?;
        collect_referenced_object_ids(conn)
    })?;

    storage_db.export_online_sqlcipher_backup(storage_db_key, &temp_bak_path)?;
    crate::shared::fs_atomic::atomic_replace_file(&temp_bak_path, &final_bak_path)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao instalar arquivo .sqlite.bak: {e}"))?;

    let (db_sha256, db_size_bytes) = compute_file_sha256_and_size(&final_bak_path)?;

    let new_entry = BackupManifestEntryV1 {
        backup_id: backup_id.clone(),
        kind,
        file_name,
        db_sha256,
        db_size_bytes,
        snapshot_id,
        created_utc: now_utc.clone(),
        expires_utc,
        referenced_object_ids,
    };

    let mut backups = existing_manifest
        .as_ref()
        .map(|m| m.backups.clone())
        .unwrap_or_default();
    backups.push(new_entry.clone());

    // Identifica gerações `auto` excedentes (> 20, preservando sempre >= 3) para poda APÓS persistir o novo manifesto
    let mut auto_indices: Vec<(usize, String, String)> = backups
        .iter()
        .enumerate()
        .filter(|(_, b)| b.kind == CatalogBackupKind::Auto)
        .map(|(idx, b)| (idx, b.created_utc.clone(), b.backup_id.clone()))
        .collect();
    auto_indices.sort_by(|a, b| a.1.cmp(&b.1).then_with(|| a.2.cmp(&b.2)));

    let mut pruned_files = Vec::new();
    if auto_indices.len() > MAX_AUTO_BACKUPS_RETAINED {
        let excess = auto_indices
            .len()
            .saturating_sub(MAX_AUTO_BACKUPS_RETAINED.max(MIN_AUTO_BACKUPS_RETAINED));
        let mut indices_to_remove: Vec<usize> =
            auto_indices.into_iter().take(excess).map(|t| t.0).collect();
        indices_to_remove.sort_unstable_by(|a, b| b.cmp(a));
        for idx in indices_to_remove {
            let removed = backups.remove(idx);
            pruned_files.push(removed.file_name);
        }
    }

    let generation_id = existing_manifest
        .map(|m| m.manifest_generation_id)
        .unwrap_or_else(|| Uuid::new_v4().to_string());

    let mut next_manifest = BackupManifestV1 {
        format_version: BACKUP_MANIFEST_FORMAT_VERSION,
        vault_id: vault_id.to_string(),
        manifest_generation_id: generation_id,
        manifest_seq: next_seq,
        updated_utc: now_utc.clone(),
        backups,
        hmac_sha256_hex: String::new(),
    };
    next_manifest.hmac_sha256_hex =
        compute_manifest_hmac_hex(storage_manifest_key, &next_manifest)?;

    persist_manifest_and_sync_anchors(vault_db, storage_db.db_dir(), &next_manifest, anchor)?;

    // Somente agora (após manifesto autenticado e âncoras persistidas) remove arquivos `auto` podados
    for old_file_name in pruned_files {
        if validate_backup_file_name(&old_file_name, Some(CatalogBackupKind::Auto)).is_ok() {
            let candidate = backups_dir.join(&old_file_name);
            if let Ok(meta) = fs::symlink_metadata(&candidate)
                && meta.file_type().is_file()
            {
                let _ = fs::remove_file(&candidate);
            }
        }
    }

    Ok(new_entry)
}

/// Persiste atomicamente `backup-manifest.json` e atualiza `storage_vault_header`, `storage-header.bak.json` e `MonotonicAnchorPort`.
pub fn persist_manifest_and_sync_anchors(
    vault_db: &LocalDatabase,
    db_dir: &Path,
    manifest: &BackupManifestV1,
    anchor: &dyn MonotonicAnchorPort,
) -> Result<(), String> {
    let manifest_path = manifest_file_path(db_dir);
    let json_bytes = serde_json::to_vec_pretty(manifest)
        .map_err(|e| format!("STORAGE_ERR_INTERNAL: Falha ao serializar manifesto: {e}"))?;
    write_atomic_private_bytes(&manifest_path, &json_bytes)
        .map_err(|e| format!("STORAGE_ERR_IO: Falha ao gravar backup-manifest.json: {e}"))?;

    vault_db
        .advance_storage_last_manifest_seq(manifest.manifest_seq, &manifest.updated_utc)
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

    let prefix = manifest.hmac_sha256_hex.chars().take(16).collect();
    anchor.write_anchor(&MonotonicAnchorRecord {
        vault_id: manifest.vault_id.clone(),
        last_manifest_seq: manifest.manifest_seq,
        manifest_hmac_prefix: prefix,
    })?;
    Ok(())
}

/// Resultado de uma execução segura de coleta de lixo local (`gc_tombstones`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalGcReport {
    pub removed_tombstoned_blobs: usize,
    pub removed_partial_temps: usize,
    pub preserved_unknown_orphan_blobs: usize,
}

/// Executa a Coleta de Lixo Não-Destrutiva (Salvaguarda 3 — `gc_tombstones`):
/// - *Fail-closed*: se `backup-manifest.json` falhar na autenticação HMAC ou anti-rollback, **nada é removido**.
/// - Jamais apaga arquivos válidos em `store/managed` ou `store/encrypted` por mera ausência no banco:
///   somente apaga `object_id` explicitamente listado em `gc_tombstones` com `0` referências em `file_versions`,
///   `0` referências em `backup-manifest.json`, `0` referências em `remote_snapshot_object_refs` (`ACTIVE`/`RETAINED`)
///   e `0` jobs/deleções dependentes.
pub fn run_safe_local_gc(
    vault_db: &LocalDatabase,
    storage_db: &StorageDatabase,
    storage_manifest_key: &[u8; 32],
    vault_id: &str,
    anchor: &dyn MonotonicAnchorPort,
    allow_partial_cleanup: bool,
) -> Result<LocalGcReport, String> {
    let header = vault_db
        .get_storage_vault_header()
        .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?
        .ok_or_else(|| "STORAGE_ERR_NOT_INITIALIZED: storage_vault_header ausente.".to_string())?;

    let manifest_opt = load_and_authenticate_manifest(
        storage_db.db_dir(),
        storage_manifest_key,
        vault_id,
        header.last_manifest_seq,
        anchor,
    )?;

    let mut manifest_refs = HashSet::<String>::new();
    if let Some(ref m) = manifest_opt {
        for b in &m.backups {
            for r in &b.referenced_object_ids {
                manifest_refs.insert(r.clone());
            }
        }
    }

    let (known_objects, eligible_tombstones) = storage_db.with_writer(|conn| {
        let mut known = HashSet::<String>::new();
        {
            let mut st = conn
                .prepare("SELECT object_id FROM content_objects")
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            let rows = st
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            for r in rows {
                known.insert(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
            }
        }

        let mut st = conn
            .prepare(
                "SELECT t.object_id
                 FROM gc_tombstones t
                 WHERE NOT EXISTS (SELECT 1 FROM file_versions fv WHERE fv.object_id = t.object_id)
                   AND NOT EXISTS (
                       SELECT 1 FROM remote_snapshot_object_refs sr
                       JOIN remote_snapshots rs
                         ON rs.snapshot_id = sr.snapshot_id AND rs.provider = sr.provider
                       WHERE sr.object_id = t.object_id
                         AND rs.retention_state IN ('ACTIVE', 'RETAINED')
                   )
                   AND NOT EXISTS (
                       SELECT 1 FROM pending_deletions pd
                       WHERE pd.object_id = t.object_id AND pd.state != 'DONE'
                   )
                   AND NOT EXISTS (
                       SELECT 1 FROM jobs j
                       WHERE j.target_id = t.object_id
                         AND j.state IN ('QUEUED', 'RUNNING', 'PAUSED', 'AWAITING_UNLOCK', 'RETRY_WAIT')
                   )",
            )
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;

        let rows = st
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let mut candidates = HashSet::<String>::new();
        for r in rows {
            let obj_id = r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
            if !manifest_refs.contains(&obj_id) {
                candidates.insert(obj_id);
            }
        }
        Ok((known, candidates))
    })?;

    let mut removed_tombstoned_blobs = 0usize;
    let mut removed_partial_temps = 0usize;
    let mut preserved_unknown_orphan_blobs = 0usize;

    for subdir in ["managed", "encrypted"] {
        let dir = storage_db.store_dir().join(subdir);
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(meta) = fs::symlink_metadata(&path) else {
                continue;
            };
            if !meta.file_type().is_file() {
                continue;
            }
            let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };

            if fname.ends_with(".partial") {
                if allow_partial_cleanup && fs::remove_file(&path).is_ok() {
                    removed_partial_temps += 1;
                }
                continue;
            }

            let stem = fname.split('.').next().unwrap_or("");
            if eligible_tombstones.contains(stem) {
                if fs::remove_file(&path).is_ok() {
                    removed_tombstoned_blobs += 1;
                    let _ = storage_db.with_writer(|conn| {
                        let _ = conn.execute(
                            "DELETE FROM sync_replicas WHERE object_id = ?1",
                            rusqlite::params![stem],
                        );
                        let _ = conn.execute(
                            "DELETE FROM content_objects WHERE object_id = ?1",
                            rusqlite::params![stem],
                        );
                        let _ = conn.execute(
                            "DELETE FROM gc_tombstones WHERE object_id = ?1",
                            rusqlite::params![stem],
                        );
                        Ok(())
                    });
                }
            } else if !known_objects.contains(stem) {
                // Salvaguarda 3: blob desconhecido (ex.: rollback integral de imagem) NUNCA é apagado!
                preserved_unknown_orphan_blobs += 1;
            }
        }
    }

    Ok(LocalGcReport {
        removed_tombstoned_blobs,
        removed_partial_temps,
        preserved_unknown_orphan_blobs,
    })
}

/// Conta quantos blobs regulares em `store/managed` e `store/encrypted` não constam no `storage.sqlite` ativo
/// (preservados após restauração de um catálogo anterior).
pub fn count_newer_orphan_blobs(storage_db: &StorageDatabase) -> Result<usize, String> {
    let known = storage_db.with_writer(|conn| {
        let mut st = conn
            .prepare("SELECT object_id FROM content_objects")
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let rows = st
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| format!("STORAGE_ERR_DB: {e}"))?;
        let mut set = HashSet::new();
        for r in rows {
            set.insert(r.map_err(|e| format!("STORAGE_ERR_DB: {e}"))?);
        }
        Ok(set)
    })?;

    let mut count = 0usize;
    for subdir in ["managed", "encrypted"] {
        let dir = storage_db.store_dir().join(subdir);
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if let Ok(meta) = fs::symlink_metadata(&path)
                && meta.file_type().is_file()
                && let Some(fname) = path.file_name().and_then(|n| n.to_str())
                && !fname.ends_with(".partial")
            {
                let stem = fname.split('.').next().unwrap_or("");
                if !stem.is_empty() && !known.contains(stem) {
                    count += 1;
                }
            }
        }
    }
    Ok(count)
}
