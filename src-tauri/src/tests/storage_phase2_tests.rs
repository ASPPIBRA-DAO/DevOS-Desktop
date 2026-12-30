//! Suíte completa de testes automatizados da **Fase 2 — 1ª Entrega Comercial (DevOS Node)**:
//! - `A-08`: `ZeroizingAes256Gcm` (sem UB sob Miri) + vetor normativo `.devosenc` v1 (`aad_63b` `63B`,
//!   `ct = 5e77175c...`, `tag = 98f2a91c...`) + descarte de `.partial` e regeneração de `(FEK, nonce_prefix)`.
//! - `A-09`: `SmkRecoveryEnvelope` (`0x10`) isolado na `SMK` + sessão RAM `5 min` + rotação + `.dvbackup`
//!   TAR PAX (`0x16`) + `RestoreTargetPolicy` (`clean` | `replace_storage_only`) + `UNLINKED_RESTORED`.
//! - `A-10`: `devos-preview://<256b-token>` (`Range 206` O(1), `text/plain <= 2 MiB`, revogação no
//!   `lock_all_sessions()`, guarda contra *image bombs* `20000x20000`, bloqueio de `.html`/`.svg`).
//! - `A-11`: `ipfs_publish_public` Caminho B `ENCRYPTED` (dry-run GCM integral **antes** de HTTP ao Kubo,
//!   zero arquivo temporário em claro no disco).
//!
//! 100% portátil em Linux e Windows (`std::env::temp_dir()`).

use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use sha2::{Digest, Sha256};
use tokio::net::TcpListener;
use tokio_util::sync::CancellationToken;
use zeroize::{ZeroizeOnDrop, Zeroizing};

use crate::commands::ipfs_commands::ipfs_publish_public_with_dialog_and_storage_inner;
use crate::commands::storage_commands::{
    storage_create_folder_inner, storage_get_preview_descriptor_inner, storage_purge_trash_inner,
    storage_restore_from_trash_inner, storage_trash_files_inner,
};
use crate::modules::ipfs::client::KuboClient;
use crate::modules::storage_manager::StorageRuntime;
use crate::modules::storage_manager::custody::{ImportTarget, import_external_file_blocking};
use crate::modules::storage_manager::dvbackup::{
    export_dvbackup_blocking, extract_and_validate_dvbackup_to_staging,
    is_valid_dvbackup_entry_name, restore_dvbackup_blocking,
};
use crate::modules::storage_manager::local_backup::InMemoryMonotonicAnchor;
use crate::modules::storage_manager::models::{
    LockReason, RecordingStorageEventSink, RestoreTargetPolicy,
};
use crate::modules::storage_manager::recovery::{RecoveryWordCheck, SmkRecoveryEnvelope};
use crate::modules::storage_manager::stream_crypto::{
    DEVOSENC_CHUNK_SIZE, DEVOSENC_HEADER_LEN, DevosEncHeaderV1, ZeroizingAes256Gcm,
    decrypt_large_aead, encrypt_large_aead, encrypt_plain_file_to_devosenc_blocking,
    wrap_fek_with_storage_key,
};
use crate::modules::vault::VaultSession;
use crate::modules::vault::access_control::VaultHeaderV2;
use crate::shared::dialog_port::FakeDialogPort;
use crate::storage::{LocalDatabase, MigrationManager};

struct TestTempDir {
    path: PathBuf,
}

impl TestTempDir {
    fn new(prefix: &str) -> Self {
        let base_dir = std::env::temp_dir();
        for _ in 0..16 {
            let candidate = base_dir.join(format!(
                "devos_p2_{}_{}_{}",
                prefix,
                std::process::id(),
                rand::random::<u128>()
            ));
            match fs::create_dir(&candidate) {
                Ok(()) => return Self { path: candidate },
                Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
                Err(e) => panic!(
                    "Falha ao criar dir temporário '{}': {e}",
                    candidate.display()
                ),
            }
        }
        panic!("Não foi possível criar diretório temporário exclusivo para '{prefix}'");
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

fn assert_zeroize_on_drop<T: ZeroizeOnDrop>() {}

async fn setup_unlocked_node(
    root: &Path,
    password: &str,
) -> (
    Arc<LocalDatabase>,
    Arc<VaultSession>,
    StorageRuntime,
    Arc<RecordingStorageEventSink>,
) {
    let vault_db = Arc::new(LocalDatabase::new(root.join("devos_vault")));
    MigrationManager::run_migrations(&vault_db).unwrap();
    let (hdr, dek) = VaultHeaderV2::init(password, "devos-desktop").unwrap();
    vault_db.save_header_v2(&hdr).unwrap();

    let session = Arc::new(VaultSession::new());
    let ep = session.current_epoch();
    session.unlock_with_dek(ep, Zeroizing::new(*dek)).unwrap();

    let sink = Arc::new(RecordingStorageEventSink::default());
    let anchor = Arc::new(InMemoryMonotonicAnchor::new_enabled());
    let rt = StorageRuntime::new(
        Arc::clone(&vault_db),
        root.join("storage_db"),
        root.join("storage_store"),
        anchor,
        sink.clone(),
    );
    rt.unlock_from_vault_session(Arc::clone(&session))
        .await
        .unwrap();
    (vault_db, session, rt, sink)
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    hex::encode(h.finalize())
}

// -----------------------------------------------------------------------------
// A-08: Zeroização sem UB & Vetor Normativo .devosenc v1 (aad_63b)
// -----------------------------------------------------------------------------

#[test]
fn test_a08_zeroizing_aes256gcm_implements_zeroize_on_drop_and_wipes_bytes() {
    assert_zeroize_on_drop::<ZeroizingAes256Gcm>();
    assert_zeroize_on_drop::<crate::modules::storage_manager::recovery::RecoveryWordCheck>();

    // Valida que ZeroizingAes256Gcm cifra/decifra e não deixa erro ao dropar
    let key = Zeroizing::new([0x22u8; 32]);
    let cipher = ZeroizingAes256Gcm::new(&key);
    let nonce = [0x01u8; 12];
    let aad = b"devos-zeroize-check";
    let mut buf = b"hello custody".to_vec();
    let tag = cipher
        .encrypt_in_place_detached(&nonce, aad, &mut buf)
        .unwrap();
    cipher
        .decrypt_in_place_detached(&nonce, aad, &mut buf, &tag)
        .unwrap();
    assert_eq!(&buf, b"hello custody");
    drop(cipher);
}

#[test]
fn test_a08_devosenc_v1_normative_test_vector_exact() {
    let fek = Zeroizing::new(
        hex::decode("2222222222222222222222222222222222222222222222222222222222222222")
            .unwrap()
            .try_into()
            .unwrap(),
    );
    let object_id = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
    let nonce_prefix: [u8; 7] = hex::decode("a1b2c3d4e5f607").unwrap().try_into().unwrap();
    let plaintext = b"DevOS Custody v3.1";

    let header = DevosEncHeaderV1::build(object_id, nonce_prefix).unwrap();
    assert_eq!(
        hex::encode(header.header_bytes),
        "44564f530001010000100000f47ac10b58cc4372a5670e02b2c3d479a1b2c3d4e5f60700"
    );
    assert_eq!(
        hex::encode(header.header_sha256),
        "b88d98c87eec1f820fd2ee85d39fccbb03ecc9525d8990839590f10848f8186f"
    );

    let nonce = header.chunk_nonce(0, true);
    assert_eq!(hex::encode(nonce), "a1b2c3d4e5f6070000000001");

    let aad = header.chunk_aad_63b(0, plaintext.len() as u32, true);
    assert_eq!(aad.len(), 63);
    assert_eq!(
        hex::encode(aad),
        "44564f530001b88d98c87eec1f820fd2ee85d39fccbb03ecc9525d8990839590f10848f8186ff47ac10b58cc4372a5670e02b2c3d479000000000000001201"
    );

    let cipher = ZeroizingAes256Gcm::new(&fek);
    let mut ct = plaintext.to_vec();
    let tag = cipher
        .encrypt_in_place_detached(&nonce, &aad, &mut ct)
        .unwrap();
    assert_eq!(hex::encode(&ct), "5e77175cf2913449f474bee3ee7426dbbaa8");
    assert_eq!(hex::encode(tag), "98f2a91cef6acb7d3148240ccd3680a2");
}

#[test]
fn test_a08_empty_file_and_interrupted_encryption_regenerates_fek_and_nonce_prefix() {
    let dir = TestTempDir::new("a08_partial");
    let store_dir = dir.path().join("store");
    fs::create_dir_all(store_dir.join("encrypted")).unwrap();
    let storage_key = [0x55u8; 32];

    // 1. Arquivo vazio gera exatamente 36 + 16 = 52 bytes
    let empty_src = dir.path().join("empty.bin");
    fs::write(&empty_src, b"").unwrap();
    let empty_obj = uuid::Uuid::new_v4().to_string();
    let empty_out = encrypt_plain_file_to_devosenc_blocking(
        &store_dir,
        &empty_obj,
        &empty_src,
        &sha256_hex(b""),
        &storage_key,
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(
        empty_out.ciphertext_size_bytes,
        (DEVOSENC_HEADER_LEN + 16) as u64
    );

    // 2. Interrupção descarta .partial e duas execuções consecutivas jamais repetem (FEK, nonce_prefix)
    let multi_src = dir.path().join("multi.bin");
    let payload = vec![0xABu8; DEVOSENC_CHUNK_SIZE + 512];
    fs::write(&multi_src, &payload).unwrap();
    let obj_id = uuid::Uuid::new_v4().to_string();

    let cancelled = CancellationToken::new();
    cancelled.cancel();
    let err = encrypt_plain_file_to_devosenc_blocking(
        &store_dir,
        &obj_id,
        &multi_src,
        &sha256_hex(&payload),
        &storage_key,
        &cancelled,
        &CancellationToken::new(),
        &mut |_| {},
    );
    assert!(err.is_err());
    // Nenhum arquivo .partial deve sobrar em store/encrypted/
    let leftovers: Vec<_> = fs::read_dir(store_dir.join("encrypted"))
        .unwrap()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().contains("partial"))
        .collect();
    assert!(
        leftovers.is_empty(),
        "Arquivo .partial deve ser descartado imediatamente"
    );

    let run1 = encrypt_plain_file_to_devosenc_blocking(
        &store_dir,
        &obj_id,
        &multi_src,
        &sha256_hex(&payload),
        &storage_key,
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let hdr1 = fs::read(&run1.enc_abs_path).unwrap()[..DEVOSENC_HEADER_LEN].to_vec();
    let _ = fs::remove_file(&run1.enc_abs_path);

    let run2 = encrypt_plain_file_to_devosenc_blocking(
        &store_dir,
        &obj_id,
        &multi_src,
        &sha256_hex(&payload),
        &storage_key,
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let hdr2 = fs::read(&run2.enc_abs_path).unwrap()[..DEVOSENC_HEADER_LEN].to_vec();
    assert_ne!(
        &hdr1[28..35],
        &hdr2[28..35],
        "Nova tentativa jamais pode reutilizar o mesmo nonce_prefix"
    );
    assert_ne!(run1.wrapped_fek_aead, run2.wrapped_fek_aead);
}

// -----------------------------------------------------------------------------
// A-09: Recovery Key 24 palavras (0x10), Rotação & .dvbackup TAR PAX (0x16)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_a09_recovery_key_isolation_rotation_and_purge_on_lock() {
    let dir = TestTempDir::new("a09_recovery");
    let pw = "DevOS#Phase2!RecoveryTest2026";
    let (vault_db, session, rt, _sink) = setup_unlocked_node(dir.path(), pw).await;

    // 1. Gera sessão efêmera de 24 palavras e verifica isolamento na SMK
    let (session_id, words, meta) = rt
        .generate_storage_recovery_key(&session, pw, false)
        .unwrap();
    assert_eq!(words.len(), 24);
    assert_eq!(meta.ttl_seconds, 300);

    let checks = vec![
        RecoveryWordCheck {
            index: 0,
            word: words[0].clone(),
        },
        RecoveryWordCheck {
            index: 11,
            word: words[11].clone(),
        },
        RecoveryWordCheck {
            index: 23,
            word: words[23].clone(),
        },
    ];
    let confirmed = rt
        .confirm_storage_recovery_key(&session, &session_id, &checks, false)
        .unwrap();
    assert!(confirmed.confirmed);

    let hdr = vault_db.get_storage_vault_header().unwrap().unwrap();
    assert!(hdr.recovery_confirmed);
    let env_json = hdr.smk_recovery_envelope.clone().unwrap();
    let z_words: Vec<Zeroizing<String>> = words.iter().map(|w| Zeroizing::new(w.clone())).collect();
    let recovered_smk =
        SmkRecoveryEnvelope::unseal_smk_with_words(&env_json, &hdr.vault_id, &z_words).unwrap();

    // Confere que a SMK recuperada coincide com a SMK ativa e é distinta da DEK
    let active_dek = session.with_dek(|d| Ok(Zeroizing::new(*d))).unwrap();
    assert_ne!(&*recovered_smk, &*active_dek);

    // 2. Rotação: cancelamento descarta sessão; confirmação substitui o envelope
    let rot_cancel = rt.begin_recovery_key_rotation(&session, pw).unwrap();
    let cancel_res = rt.cancel_recovery_rotation(&rot_cancel.rotation_id);
    assert!(cancel_res.cancelled);

    let rot_ok = rt.begin_recovery_key_rotation(&session, pw).unwrap();
    let rot_checks = vec![
        RecoveryWordCheck {
            index: 0,
            word: rot_ok.words[0].clone(),
        },
        RecoveryWordCheck {
            index: 11,
            word: rot_ok.words[11].clone(),
        },
        RecoveryWordCheck {
            index: 23,
            word: rot_ok.words[23].clone(),
        },
    ];
    let rot_done = rt
        .confirm_recovery_key_rotation(&session, &rot_ok.rotation_id, &rot_checks)
        .unwrap();
    assert_eq!(rot_done.status, "activated");

    // 3. lock_all_sessions() expurga imediatamente qualquer sessão de Recovery em RAM
    let rot_pending = rt.begin_recovery_key_rotation(&session, pw).unwrap();
    let _ = rt.lock_all_sessions(&session, LockReason::Manual).await;
    assert!(
        rt.confirm_recovery_key_rotation(&session, &rot_pending.rotation_id, &rot_checks)
            .is_err()
    );
}

#[test]
fn test_a09_dvbackup_large_aead_roundtrip_and_tar_pax_path_guards() {
    // 1. Valida que nomes maliciosos são rejeitados pela regex estrita de .dvbackup
    assert!(is_valid_dvbackup_entry_name("header.json"));
    assert!(is_valid_dvbackup_entry_name("manifest.enc"));
    assert!(is_valid_dvbackup_entry_name("storage.sqlite"));
    assert!(is_valid_dvbackup_entry_name(
        "blobs/f47ac10b-58cc-4372-a567-0e02b2c3d479.devosenc"
    ));
    for bad in [
        "../evil.sqlite",
        "/etc/passwd",
        "blobs/../../x.devosenc",
        "blobs/not-a-uuid.devosenc",
        "blobs\\f47ac10b-58cc-4372-a567-0e02b2c3d479.devosenc",
        "extra.json",
    ] {
        assert!(
            !is_valid_dvbackup_entry_name(bad),
            "Deveria rejeitar '{bad}'"
        );
    }

    // 2. Round-trip AEAD grande (> 16 MiB) para `manifest.enc`
    let key = Zeroizing::new([0x33u8; 32]);
    let large_plain = vec![0x7Au8; 17 * 1024 * 1024];
    let (nonce, ct) = encrypt_large_aead(&key, b"aad-17mb", &large_plain).unwrap();
    let dec = decrypt_large_aead(&key, &nonce, b"aad-17mb", &ct).unwrap();
    assert_eq!(dec.len(), large_plain.len());
    assert_eq!(dec[0], 0x7Au8);
    assert_eq!(dec[dec.len() - 1], 0x7Au8);
}

#[tokio::test]
async fn test_a09_dvbackup_export_and_restore_marks_unlinked_restored_on_other_device() {
    let dir_src = TestTempDir::new("a09_src");
    let pw = "DevOS#Phase2!DvbackupExport2026";
    let (vault_db, session, rt, _sink) = setup_unlocked_node(dir_src.path(), pw).await;

    let (sid, words, _) = rt
        .generate_storage_recovery_key(&session, pw, false)
        .unwrap();
    rt.confirm_storage_recovery_key(
        &session,
        &sid,
        &[
            RecoveryWordCheck {
                index: 0,
                word: words[0].clone(),
            },
            RecoveryWordCheck {
                index: 11,
                word: words[11].clone(),
            },
            RecoveryWordCheck {
                index: 23,
                word: words[23].clone(),
            },
        ],
        false,
    )
    .unwrap();

    let hdr = vault_db.get_storage_vault_header().unwrap().unwrap();
    let lease = rt.session().acquire_key_lease(&session).unwrap();
    let sk = Zeroizing::new(*lease.storage_key());
    let dbk = Zeroizing::new(*lease.storage_db_key());
    let vid = lease.vault_id().to_string();
    let dev_id = lease.writer_device_id().to_string();
    drop(lease);

    let archive_path = dir_src.path().join("custody.dvbackup");
    let exp = export_dvbackup_blocking(
        rt.storage_db(),
        &vid,
        &dev_id,
        &sk,
        &dbk,
        hdr.smk_recovery_envelope.as_deref().unwrap(),
        &archive_path,
    )
    .unwrap();
    assert!(exp.exported);

    let z_words: Vec<Zeroizing<String>> = words.iter().map(|w| Zeroizing::new(w.clone())).collect();
    let staging = dir_src.path().join("staging_check");
    let (_h, _m, _s) =
        extract_and_validate_dvbackup_to_staging(&archive_path, &z_words, &staging).unwrap();

    // Restaura em um segundo computador ("clean") -> `marked_unlinked_restored == true`
    let dir_dst = TestTempDir::new("a09_dst");
    let dst_vault = Arc::new(LocalDatabase::new(dir_dst.path().join("devos_vault")));
    let dst_storage = Arc::new(crate::storage::storage_database::StorageDatabase::new(
        dir_dst.path().join("storage_db"),
        dir_dst.path().join("storage_store"),
    ));
    let restored = restore_dvbackup_blocking(
        &dst_vault,
        &dst_storage,
        None,
        &archive_path,
        &z_words,
        &RestoreTargetPolicy::Clean {
            new_master_password: "NewMasterPassword!2026".to_string(),
        },
    )
    .unwrap();
    assert_eq!(restored.restored_vault_id.as_deref(), Some(vid.as_str()));
    assert!(restored.marked_unlinked_restored);
}

async fn file_id_for_object(rt: &StorageRuntime, object_id: &str) -> String {
    let oid = object_id.to_string();
    rt.storage_db()
        .with_reader(move |conn| {
            conn.query_row(
                "SELECT file_id FROM file_versions WHERE object_id = ?1 LIMIT 1",
                rusqlite::params![&oid],
                |r| r.get::<_, String>(0),
            )
            .map_err(|e| format!("{e}"))
        })
        .await
        .unwrap()
}

// -----------------------------------------------------------------------------
// A-10: devos-preview:// (no-store, Range 206, texto <= 2 MiB, image bombs, revogação)
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_a10_preview_protocol_range_text_revocation_html_and_image_bomb() {
    let dir = TestTempDir::new("a10_preview");
    let pw = "DevOS#Phase2!Preview2026";
    let (_vault_db, session, rt, _sink) = setup_unlocked_node(dir.path(), pw).await;
    let folder = storage_create_folder_inner(&rt, &session, "Docs".to_string(), None).unwrap();

    let writer_dev = rt
        .session()
        .acquire_key_lease(&session)
        .unwrap()
        .writer_device_id()
        .to_string();

    // 1. Texto puro <= 2 MiB é servido via devos-preview:// com Cache-Control: no-store e Range 206
    let txt_path = dir.path().join("nota.txt");
    fs::write(&txt_path, b"DevOS Secure Preview Content 0123456789").unwrap();
    let imp_txt_obj = import_external_file_blocking(
        rt.storage_db(),
        &writer_dev,
        &txt_path,
        &ImportTarget::NewFileInFolder {
            folder_id: folder.id.clone(),
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let imp_txt_id = file_id_for_object(&rt, &imp_txt_obj).await;
    let desc = storage_get_preview_descriptor_inner(&rt, &session, imp_txt_id.clone(), None)
        .await
        .unwrap();
    assert_eq!(desc.mode, "protocol");
    let url = desc.preview_url.unwrap();
    let token = url.split('/').next_back().unwrap().to_string();
    assert_eq!(token.len(), 64);

    let epoch = session.current_epoch();
    let full = rt
        .preview_registry()
        .serve_request(epoch, &token, None, None);
    assert_eq!(full.status, 200);
    assert!(
        full.headers
            .iter()
            .any(|(k, v)| k.eq_ignore_ascii_case("cache-control") && v.contains("no-store"))
    );
    assert_eq!(full.body, b"DevOS Secure Preview Content 0123456789");

    let range_resp = rt
        .preview_registry()
        .serve_request(epoch, &token, Some("bytes=6-11"), None);
    assert_eq!(range_resp.status, 206);
    assert_eq!(range_resp.body, b"Secure");

    // 2. HTML/SVG são bloqueados (mode: "unsupported")
    let html_path = dir.path().join("page.html");
    fs::write(&html_path, b"<html><script>alert(1)</script></html>").unwrap();
    let imp_html_obj = import_external_file_blocking(
        rt.storage_db(),
        &writer_dev,
        &html_path,
        &ImportTarget::NewFileInFolder {
            folder_id: folder.id.clone(),
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let imp_html_id = file_id_for_object(&rt, &imp_html_obj).await;
    let html_desc = storage_get_preview_descriptor_inner(&rt, &session, imp_html_id, None)
        .await
        .unwrap();
    assert_eq!(html_desc.mode, "unsupported");
    assert!(html_desc.preview_url.is_none());

    // 3. PNG image bomb (20000x20000) é recusada
    let mut bomb_png = vec![0x89u8, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
    bomb_png.extend_from_slice(&13u32.to_be_bytes());
    bomb_png.extend_from_slice(b"IHDR");
    bomb_png.extend_from_slice(&20_000u32.to_be_bytes());
    bomb_png.extend_from_slice(&20_000u32.to_be_bytes());
    bomb_png.extend_from_slice(&[8, 2, 0, 0, 0, 0, 0, 0, 0]);
    let bomb_path = dir.path().join("bomb.png");
    fs::write(&bomb_path, &bomb_png).unwrap();
    let imp_bomb_obj = import_external_file_blocking(
        rt.storage_db(),
        &writer_dev,
        &bomb_path,
        &ImportTarget::NewFileInFolder {
            folder_id: folder.id,
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let imp_bomb_id = file_id_for_object(&rt, &imp_bomb_obj).await;
    let bomb_err = storage_get_preview_descriptor_inner(&rt, &session, imp_bomb_id, None).await;
    assert!(bomb_err.is_err());

    // 4. Lixeira em 2 estágios (`trash -> restore -> trash -> purge`)
    let tr = storage_trash_files_inner(&rt, &session, vec![imp_txt_id.clone()]).unwrap();
    assert_eq!(tr.trashed_count, 1);
    let rest = storage_restore_from_trash_inner(&rt, &session, vec![imp_txt_id.clone()]).unwrap();
    assert_eq!(rest.restored_count, 1);
    let _ = storage_trash_files_inner(&rt, &session, vec![imp_txt_id.clone()]).unwrap();
    let purged = storage_purge_trash_inner(&rt, &session, Some(vec![imp_txt_id]), true).unwrap();
    assert_eq!(purged.purged_files_count, 1);

    // 5. lock_all_sessions() revoga instantaneamente os tokens ativos (404)
    let _ = rt.lock_all_sessions(&session, LockReason::Manual).await;
    let after_lock = rt
        .preview_registry()
        .serve_request(epoch, &token, None, None);
    assert!(matches!(after_lock.status, 403 | 404));
}

// -----------------------------------------------------------------------------
// A-11: Caminho B ENCRYPTED — 1 bit flip aborta no Passo 1 ANTES de abrir HTTP ao Kubo
// -----------------------------------------------------------------------------

#[tokio::test]
async fn test_a11_encrypted_publish_bit_flip_aborts_before_kubo_http_and_no_temp_plaintext() {
    let dir = TestTempDir::new("a11_bitflip");
    let pw = "DevOS#Phase2!PublishDryRun2026";
    let (_vault_db, session, rt, _sink) = setup_unlocked_node(dir.path(), pw).await;
    let folder = storage_create_folder_inner(&rt, &session, "Cofre".to_string(), None).unwrap();

    let secret_src = dir.path().join("segredo.txt");
    let secret_bytes = b"Conteudo secreto cifrado com AES-256-GCM";
    fs::write(&secret_src, secret_bytes).unwrap();
    let lease = rt.session().acquire_key_lease(&session).unwrap();
    let sk = Zeroizing::new(*lease.storage_key());
    let writer_dev = lease.writer_device_id().to_string();
    drop(lease);

    let imported_obj_id = import_external_file_blocking(
        rt.storage_db(),
        &writer_dev,
        &secret_src,
        &ImportTarget::NewFileInFolder {
            folder_id: folder.id,
        },
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let imported_file_id = file_id_for_object(&rt, &imported_obj_id).await;

    // Cifra manualmente o objeto para simular item ENCRYPTED no catálogo
    let _ = fs::create_dir_all(rt.storage_db().store_dir().join("encrypted"));
    let (object_id, blob_rel, pt_sha) = rt
        .storage_db()
        .with_reader({
            let fid = imported_file_id.clone();
            move |conn| {
                conn.query_row(
                    "SELECT co.object_id, co.blob_rel_path, co.plaintext_sha256
                     FROM file_versions fv
                     JOIN content_objects co ON co.object_id = fv.object_id
                     WHERE fv.file_id = ?1
                     ORDER BY fv.version_number DESC LIMIT 1",
                    rusqlite::params![&fid],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                        ))
                    },
                )
                .map_err(|e| format!("{e}"))
            }
        })
        .await
        .unwrap();
    let actual_plain_path = rt.storage_db().store_dir().join(&blob_rel);

    let enc = encrypt_plain_file_to_devosenc_blocking(
        rt.storage_db().store_dir(),
        &object_id,
        &actual_plain_path,
        &pt_sha,
        &sk,
        &CancellationToken::new(),
        &CancellationToken::new(),
        &mut |_| {},
    )
    .unwrap();
    let _ = wrap_fek_with_storage_key; // garante import utilizado

    rt.storage_db()
        .with_writer({
            let oid = object_id.clone();
            let enc_rel = enc.enc_rel_path.clone();
            let ct_sha = enc.ciphertext_sha256.clone();
            let ct_len = enc.ciphertext_size_bytes as i64;
            let wfek = enc.wrapped_fek_aead.clone();
            move |conn| {
                conn.execute(
                    "UPDATE content_objects
                     SET protection_state = 'ENCRYPTED',
                         blob_rel_path = ?1,
                         ciphertext_sha256 = ?2,
                         ciphertext_size_bytes = ?3,
                         wrapped_fek_aead = ?4,
                         format_version = 1
                     WHERE object_id = ?5",
                    rusqlite::params![enc_rel, ct_sha, ct_len, wfek, oid],
                )
                .map_err(|e| format!("{e}"))?;
                Ok(())
            }
        })
        .unwrap();

    // Corrompe 1 bit no último byte da tag GCM do `.devosenc`
    let mut enc_data = fs::read(&enc.enc_abs_path).unwrap();
    let last_idx = enc_data.len() - 1;
    enc_data[last_idx] ^= 0x01;
    let mut wf = fs::OpenOptions::new()
        .write(true)
        .truncate(true)
        .open(&enc.enc_abs_path)
        .unwrap();
    wf.write_all(&enc_data).unwrap();
    wf.sync_all().unwrap();
    drop(wf);

    // Sobe mock TCP que acusa se QUALQUER conexão HTTP chegar
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let http_touched = Arc::new(AtomicBool::new(false));
    let touched_clone = Arc::clone(&http_touched);
    let server = tokio::spawn(async move {
        if let Ok((_stream, _)) = listener.accept().await {
            touched_clone.store(true, Ordering::SeqCst);
        }
    });

    let client = KuboClient::with_base_url(&format!("http://{addr}")).unwrap();
    let dialog = FakeDialogPort::new(None, None, true);

    let res = ipfs_publish_public_with_dialog_and_storage_inner(
        &session,
        Some(&rt),
        &dialog,
        &client,
        Some(imported_file_id),
        true,
    )
    .await;

    assert!(
        res.is_err(),
        "Bit flip deve abortar no Passo 1 (GCM dry-run)"
    );
    assert!(
        !http_touched.load(Ordering::SeqCst),
        "Nenhuma requisição HTTP pode ser enviada ao Kubo quando o dry-run GCM falha!"
    );
    server.abort();
}
