# Análise Técnica — Especificação v2.7 vs. Código-Fonte Real (`DevOS-Desktop`)

**Data:** 28/12/2026 · **Base verificada:** `44eb9426ada6bcc51e30edbcde254a83a4bc83a8` (`main`, 367/367 testes Rust aprovados)  
**Veredito Geral:** **A v2.7 incorporou com precisão todos os 8 achados (`A1–A8`) da auditoria anterior** e atingiu nível de especificação pronto para implementação da **Etapa 0 e do Saneamento**, restando apenas **3 ajustes finos de interação entre edições/perfis (`B1–B3`) e 1 nota prática de testes (`B4`)** para evitar regressões nas Fases 1A, 1B e 2.

---

## 1. Validação dos 8 Ajustes Incorporados na v2.7 (`A1–A8`)

| ID | Tema Auditado na v2.6 | Status na v2.7 |
| :--- | :--- | :--- |
| **A1** | ACL Tauri v2 `core:event:allow-listen` / `allow-unlisten` (sem `allow-emit`) | **Incorporado** *(ver ajuste fino **B1** abaixo sobre Node vs. Cockpit)* |
| **A2** | Isolamento do Cockpit (`edition.cockpit.ts`, `!is_cockpit` em `lib.rs`, `node-storage.json`, decisão `#45b`) | **Incorporado** *(ver ajustes finos **B1** e **B2** abaixo)* |
| **A3** | Helper `Aes256Gcm` dedicado contornando o teto de `16 MiB` de `VaultCrypto::encrypt_with_aead` | **100% Resolvido** (§0.2, §3.2, §6.2, §6.3, §11) |
| **A4** | `restore_vault_backup_native` com `backupPassword?: string`, `(decrypted_sqlite, source_dek)`, extensão `.devosvault` + sidecar `.manifest.json` e bridges frontend | **100% Resolvido** (§0.3, §3.1, §3.2, §5.3, §10.1, Anexo B.3) |
| **A5** | Estender [ci.yml](../.github/workflows/ci.yml) existente com `windows-latest` + Perl preservando `build:cockpit`, `fmt` e `clippy` | **100% Resolvido** (Topo, §0.4, §3.2, §11, Anexo B.2) |
| **A6** | Bloqueio de `~/.ipfs`, `$IPFS_PATH` e `config_dir` + padrão `ipfs_*_inner(&VaultSession)` + daemon sob `VaultSession` | **100% Resolvido** (Alerta Topo, §3.2, §11, Anexo B.1) |
| **A7** | `register_asynchronous_uri_scheme_protocol` (`spawn_blocking`) + `OPTIONS` + headers CORS restritos à origem da WebView para `pdfjs-dist` | **100% Resolvido** (§3.2, §9, §11) |
| **A8** | Teste round-trip `VACUUM INTO` sob SQLCipher + origem `Uuid::new_v4()` de `storage_vault_header.vault_id` | **100% Resolvido** (§5.3, §7, §11, Anexo B.2) |

---

## 2. Quatro Ajustes Finos Residuais Identificados na v2.7 (`B1–B4`)

> [!IMPORTANT]
> Nenhum dos itens abaixo bloqueia o início imediato da **Etapa 0 / Saneamento**, mas **`B1` e `B2` devem ser observados na Fase 1A/1B** para não quebrar o boot ou a tela de Infraestrutura do **DevOS Cockpit**, e **`B3` simplifica a Fase 2**.

### B1. [CRÍTICO na Fase 1A — Interação `A1 × A2`] Mover `core:event:allow-listen` / `allow-unlisten` de `node-storage.json` para `desktop-vault.json` (e incluir `allow-vault-*recovery*` em `node-storage.json`)
- **Onde aparece na v2.7:**
  - A §3.1 determina que [app-bootstrap-provider.tsx](../src/app/bootstrap/app-bootstrap-provider.tsx) implemente o auto-lock por inatividade de 15 min e **escute `storage://vault-locked`** via `@tauri-apps/api/event`.
  - Porém as §§0.2, 3.2 e 10.2 colocam `"core:event:allow-listen"` e `"core:event:allow-unlisten"` apenas em **`node-storage.json`**, que é **excluída** de [tauri.cockpit.conf.json](../src-tauri/tauri.cockpit.conf.json#L24-L27).
- **Por que quebra no código real:** [mount.tsx](../src/app/mount.tsx#L1-L36) monta `<App />` → `<AppBootstrapProvider />` **incondicionalmente nas duas edições** (Node e Cockpit). Sem `core:event:allow-listen` no Cockpit, o listener em `AppBootstrapProvider` falhará por ACL no boot do Cockpit (e o Cockpit também ganha segurança com o auto-lock de 15 min do cofre).
- **Correção simples:**
  1. Declarar `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em **[desktop-vault.json](../src-tauri/capabilities/desktop-vault.json)** (ativa em Node e Cockpit, continuando sem `allow-emit`).
  2. Manter em `node-storage.json` (e no branch `!is_cockpit` de [lib.rs](../src-tauri/src/lib.rs#L248-L262)) todos os comandos exclusivos do módulo Storage: `allow-storage-*`, `allow-restore-*` **e também os 5 comandos `allow-vault-*recovery*`** (`vault_generate_storage_recovery_key`, `vault_confirm_storage_recovery_key`, `vault_begin_recovery_key_rotation`, `vault_confirm_recovery_key_rotation`, `vault_cancel_recovery_key_rotation`).

---

### B2. [ALTO na Fase 1B — Regressão no Cockpit] Fallback de `ipfs_list_managed_pins` quando `StorageDatabase` não existir (`is_cockpit == true`)
- **Onde aparece na v2.7:** A §7.2 define que na Fase 1B `storage.sqlite` (`public_publications`) passa a ser a *"fonte única"* de `pinning.rs`, enquanto a §3.2 define que `lib.rs` inicializa `storage.sqlite` **exclusivamente em `!is_cockpit`**.
- **Por que quebra no código real:** [infrastructure-page.tsx](../src/pages/devos/infrastructure-page.tsx#L64-L94) continua montada no **DevOS Cockpit** e invoca `useIpfsStorage()` → `IpfsBridge.listManagedPins()` → `ipfs_list_managed_pins` para exibir `managedPinsCount` e `managedPinsSizeBytes`. Se `ipfs_list_managed_pins` exigir `State<'_, StorageDatabase>`, a tela de Infraestrutura falhará no Cockpit.
- **Correção simples:** Em `ipfs_list_managed_pins` / `pinning.rs` na Fase 1B, verificar `app.try_state::<StorageDatabase>()`: quando presente (**DevOS Node**), usar `public_publications` no `storage.sqlite`; quando ausente (**DevOS Cockpit**), manter leitura/gravação em `managed-pins.json`.

---

### B3. [MÉDIO-ALTO na Fase 2 — Coerência com Cofre Singleton] Política `targetVaultPolicy: 'new_profile'` vs. `LocalDatabase` Imutável
- **Onde aparece na v2.7:** A §9 e a §10.1 incluem `'new_profile'` em `targetVaultPolicy`, criando `<devos-data>/profiles/<restored_vault_id>/`.
- **Por que fica órfão no código real:** Conforme a própria §0.3 documenta, `devos_vault.sqlite` é singleton e [lib.rs](../src-tauri/src/lib.rs#L179-L195) + [local_database.rs](../src-tauri/src/storage/local_database.rs#L195-L202) fixam `db_path = app_data_dir.join("devos_vault/devos_vault.sqlite")` no boot sem seletor/troca de perfis. Qualquer restauração gravada em `profiles/<restored_vault_id>/` ficaria inacessível pelo aplicativo após concluir.
- **Correção recomendada para a v1:** Restringir `targetVaultPolicy` na v1 a **`'clean' | 'replace_storage_only'`** (deixando `'new_profile'` para uma futura v2 multi-perfil). Se houver carteiras/DIDs locais com cofre trancado (`LOCAL_WALLETS_OR_DIDS_PRESENT`), o fluxo orienta o usuário a desbloquear o cofre primeiro e executar `'replace_storage_only'` (que já arquiva o Storage anterior em `archived-storage-<timestamp>/` sem tocar em `devos_vault.sqlite`).

---

### B4. [NOTA DE IMPLEMENTAÇÃO — Etapa 0 & Etapa 2] Pontos Exatos de Teste nos Arquivos Rust Existentes
- **Etapa 0 ([ipfs_integration_tests.rs](../src-tauri/src/tests/ipfs_integration_tests.rs)):** há exatamente **16 chamadas diretas** a handlers de comando nas linhas `249` (`ipfs_list_managed_pins`), `3196–3337` (`ipfs_upload_file`, `ipfs_pin_cid`, `ipfs_verify_cid_custody`, `ipfs_download_file`, `ipfs_unpin_cid`, `ipfs_verify_all_pins`), `3448` (`crate::commands::ipfs_stop_daemon`) e `5662` (`ipfs_list_managed_pins`) que devem migrar para `ipfs_*_inner(&unlocked_session, ...)` junto com os novos testes usando `VaultSession::new()` (bloqueada).
- **Etapa 2 ([wallet_commands.rs](../src-tauri/src/commands/wallet_commands.rs#L712-L810)):** manter `export_vault_backup_inner` e `restore_vault_backup_inner` aceitando o caminho já resolvido pelo `DialogPort`, preservando os testes unitários criptográficos existentes nas linhas `712`, `782` e `802` sem exigir mock de janela Tauri.
