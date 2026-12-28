# Auditoria Técnica — Especificação v2.6 vs. Código-Fonte Real (`DevOS-Desktop`)

**Data da Auditoria:** 28/12/2026  
**Commit Auditado (`HEAD`):** `44eb9426ada6bcc51e30edbcde254a83a4bc83a8` (`main`, árvore limpa, **0 arquivos alterados**)  
**Veredito Geral:** **Arquitetura sólida e altamente aderente ao código real (~92% de precisão factual)**, mas com **1 divergência factual direta** (`.github/workflows/ci.yml` já existe) e **7 armadilhas técnicas/arquiteturais reais** descobertas no cruzamento linha a linha que causariam bloqueios de compilação, falhas de ACL em runtime, quebra da edição Cockpit ou falhas criptográficas acima de 16 MiB se não ajustadas antes da implementação.

---

## 1. Linha de Base Verificada Localmente (Preenchimento da Seção 13.1)

| Verificação | Comando / Fonte | Resultado Real Verificado |
| :--- | :--- | :--- |
| **Hash do commit base** | `git rev-parse HEAD` | `44eb9426ada6bcc51e30edbcde254a83a4bc83a8` |
| **Toolchain Rust & Perl** | `rustc --version` / `cargo --version` / `which perl` | `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` presente |
| **Testes Backend Rust** | `cargo test --manifest-path src-tauri/Cargo.toml` | **APROVADO: `367 passed; 0 failed; 7 ignored`** (`15.56s`) |
| **Inspeção de dados locais (`5b`)** | `~/.local/share/{devos,br.aspp.devos.node,br.aspp.devos.cockpit}` | Nenhum `managed-pins.json` ou banco ativo presente neste ambiente |
| **Falha Frontend citada no topo** | [PdfViewerLayout.tsx](../src/shared/components/pdf-viewer/PdfViewerLayout.tsx#L330) | **Confirmada no código:** `theme.vars.borders.subtle` sem `?.` na linha 330 (introduzida no commit `77238fb`) |

---

## 2. O Que Está 100% Confirmado Contra o Código-Fonte

1. **Vulnerabilidade Crítica de Exposição IPFS (Alerta do Topo / Etapa 0):**
   - [lib.rs](../src-tauri/src/lib.rs#L171-L233) resolve `devos_vault/devos_vault.sqlite` e `real_estate/real_estate.sqlite` dentro de `app_handle.path().app_data_dir()` (`br.aspp.devos.node` / `br.aspp.devos.cockpit`).
   - [content.rs](../src-tauri/src/modules/ipfs/content.rs#L337-L412) bloqueia **apenas** `dirs::data_dir().join("devos")`, deixando os diretórios das duas edições expostos a upload/download.
   - Nenhum dos 15 comandos em [ipfs_commands.rs](../src-tauri/src/commands/ipfs_commands.rs#L1-L274) exige `State<'_, VaultSession>`.
2. **Criptografia do Cofre, Rótulos HKDF, Tags AAD e Migrações SQLite:**
   - [encryption.rs](../src-tauri/src/modules/vault/encryption.rs#L194-L315) usa `MAGIC = *b"DEV0"`, `FORMAT_VERSION = 2u16`, tags `0x01..0x07` (logo `0x10`, `0x11`, `0x12` estão livres) e os exatos 4 rótulos `DEVOS/{WALLETS,IDENTITY,SSI,BACKUP}/V2`.
   - `KdfProfile::validate_and_decode` ([encryption.rs](../src-tauri/src/modules/vault/encryption.rs#L126-L157)) valida estritamente `Argon2idV2Profile1` (16B salt), confirmando que `SmkRecoveryEnvelope` precisa de tipo e validador próprios.
   - [migrations.rs](../src-tauri/src/storage/migrations.rs#L156-L165) termina exatamente na **Migração 5** (`pii_envelope`), tornando a **Migração 6** para `storage_vault_header` exata.
3. **Barreira de Drenagem em `VaultSession::lock()`:**
   - [access_control.rs](../src-tauri/src/modules/vault/access_control.rs#L300-L347) fecha `admission_closed = true` e aguarda em `drain_cvar` até `active_operations == 0`. Não reter `VaultOperationGuard` em workers de I/O longo é indispensável para não travar o logout.
4. **Configs CSP, Diálogo Linux-only, Catálogo de Pins e Telas/Mocks:**
   - As 3 configs ([tauri.conf.json](../src-tauri/tauri.conf.json#L28-L133), [tauri.node.conf.json](../src-tauri/tauri.node.conf.json#L27-L28), [tauri.cockpit.conf.json](../src-tauri/tauri.cockpit.conf.json#L28-L29)) definem `csp` e `devCsp` independentemente (objeto JSON na base e string inline nas edições).
   - [real_estate_commands.rs](../src-tauri/src/commands/real_estate_commands.rs#L101-L142) usa `zenity`/`kdialog` via `std::process::Command`.
   - [pinning.rs](../src-tauri/src/modules/ipfs/pinning.rs#L326-L367) chaveia por `(cid, repo_context)` e valida `confirm_shared_repo || force_external`.
   - Os mocks em [ipfs-file-manager-view.tsx](../src/modules/ipfs/presentation/views/ipfs-file-manager-view.tsx#L88-L111) *(onde `uploadFile` é desestruturado na linha 219 e chamado na linha 333)*, [ipfs-storage-providers.tsx](../src/modules/ipfs/presentation/components/ipfs-storage-providers.tsx#L178-L202), [ipfs-data-activity-card.tsx](../src/modules/ipfs/presentation/components/ipfs-data-activity-card.tsx#L47-L73), [ipfs-storage-overview-card.tsx](../src/modules/ipfs/presentation/components/ipfs-storage-overview-card.tsx#L58-L91) e os 6 componentes não montados (referenciados apenas em [ipfs/index.ts](../src/modules/ipfs/index.ts#L7-L13) e [ipfs-module.spec.tsx](../src/test/ipfs-module.spec.tsx#L17-L22)) batem integralmente com o inventário.

---

## 3. Achados da Auditoria (Divergências, Lacunas e Armadilhas Reais)

> [!CAUTION]
> Os itens **A1 a A4** abaixo causariam falha direta de runtime, quebra de build/testes ou perda de acesso em cenários reais se a implementação seguisse a v2.6 literalmente sem estes ajustes.

### A1. [CRÍTICO — Fase 1A / Tauri v2 ACL] Falta `core:event:allow-listen` e `core:event:allow-unlisten` em `desktop-vault.json`
- **Evidência no código:** As 3 configs Tauri ativam explicitamente `"capabilities": ["desktop-vault"]` (e `"cockpit-real-estate"` no Cockpit). O arquivo [default.json](../src-tauri/capabilities/default.json#L1-L9) é vazio e vigiado pelo teste `test_capabilities_zero_privilege_maintained` ([security_tests.rs](../src-tauri/src/tests/security_tests.rs#L176-L197)). Hoje [desktop-vault.json](../src-tauri/capabilities/desktop-vault.json#L8-L50) **não possui nenhuma permissão `core:event:*`**.
- **Consequência:** Na Fase 1A, qualquer chamada frontend a `listen('storage://job-progress', ...)` via `@tauri-apps/api/event` falhará em runtime por negação de ACL do Tauri v2.
- **Ajuste recomendado na v2.6 (§0.4, §3.2, Fase 1A):** Adicionar **apenas** `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em `desktop-vault.json` (**nunca** `"core:event:allow-emit"` nem `"core:event:default"`, impedindo que a WebView emita/falsifique eventos `storage://*`).

---

### A2. [CRÍTICO — Fase 0/1A/1B / Contradição entre Edições] `edition.cockpit.ts` monta `IpfsView` e `IpfsFileManagerView`
- **Evidência no código:** A Decisão #45 (§0.1 / §13.4) define que o **DevOS Cockpit fica fora do Storage na v1**. Porém:
  1. [edition.cockpit.ts](../src/app/editions/edition.cockpit.ts#L88-L131) monta hoje `IpfsView` (`/devos/ipfs`) e `IpfsFileManagerView` (`/devos/ipfs/:providerId`) — os mesmíssimos componentes de [edition.node.ts](../src/app/editions/edition.node.ts#L95-L106);
  2. [ci.yml](../.github/workflows/ci.yml#L61-L62) compila **ambas** as edições (`pnpm build:node` e `pnpm build:cockpit`);
  3. [lib.rs](../src-tauri/src/lib.rs#L48-L93) compartilha `app_invoke_handler!` e `desktop-vault.json` entre Node e Cockpit.
- **Consequência:** Quando `IpfsView` e `IpfsFileManagerView` passarem a invocar `storage_*` na Fase 1B, se o Cockpit não inicializar `storage.sqlite` nem registrar `storage_*`, abrir "Armazenamento IPFS" no menu do Cockpit quebrará em runtime (ou se `lib.rs` registrar `storage_*` globalmente, o Cockpit passará a ter Storage contra a Decisão #45).
- **Ajuste recomendado na v2.6 (§0.1, §3.1, §3.2):**
  1. Isolar permissões `allow-storage-*` / `allow-restore-*` em uma capability própria `src-tauri/capabilities/node-storage.json` referenciada apenas em `tauri.conf.json` e `tauri.node.conf.json` (com teste de exclusão para Cockpit em `security_tests.rs`, espelhando `test_node_edition_excludes_cockpit_real_estate_capability`), e registrar `storage_*` apenas no branch `!is_cockpit` de `lib.rs`.
  2. Definir explicitamente o destino da rota `/devos/ipfs` em [edition.cockpit.ts](../src/app/editions/edition.cockpit.ts#L88-L131) na Fase 1B: remover do menu do Cockpit (mantendo `InfrastructurePage` em `/devos/infrastructure`) ou manter uma view enxuta exclusiva de pins públicos Kubo.

---

### A3. [CRÍTICO — Fase 2 & 3 / Limite Criptográfico Oculto] `VaultCrypto::encrypt_with_aead` trava em `16 MiB` (`MAX_PLAINTEXT_BYTES`)
- **Evidência no código:** [encryption.rs](../src-tauri/src/modules/vault/encryption.rs#L33-L454) define `const MAX_PLAINTEXT_BYTES: usize = 16 * 1024 * 1024;` (16 MiB) tanto em `encrypt_with_aead` quanto em `decrypt_with_aead`.
- **Consequência:** A §6.2 especifica payloads de Snapshot v1 de até **128 MiB comprimido / 256 MiB descomprimido**, e a §6.3 especifica `manifest.enc` do `.dvbackup` de até **64 MiB**. Se o implementador reutilizar `VaultCrypto::encrypt_with_aead` / `decrypt_with_aead` para selar snapshots grandes ou manifestos `.dvbackup` com dezenas de milhares de objetos, a operação abortará ao passar de 16 MiB (`Plaintext exceeds size limit`).
- **Ajuste recomendado na v2.6 (§6.2 e §6.3):** Especificar função AEAD própria no `storage_manager` (com `Aes256Gcm` direto e tetos explícitos de `64 MiB` para `manifest.enc` e `128 MiB` para payload comprimido do snapshot), reservando `VaultCrypto::encrypt_with_aead` apenas para envelopes curtos (`wrapped_smk_by_dek`, `wrapped_fek_aead`, `config_json_encrypted`).

---

### A4. [ALTO — Saneamento & Fase 1A] Três Armadilhas na Restauração e Backup de `devos_vault.sqlite` (`vault_commands.rs`)
1. **Rotação de Senha Mestre quebra a preservação da `SMK` (§5.3 + §10.1):**
   - Hoje `restore_vault_backup_inner` ([vault_commands.rs](../src-tauri/src/commands/vault_commands.rs#L804-L825)) recebe uma única `master_password` e a usa tanto para autenticar contra o cofre local atual (`verify_vault_password(db, &master_password)`) quanto para abrir o `wrapped_dek` do backup antigo (`verify_and_decrypt_staged_backup_v3(..., &master_password)`).
   - Se o usuário fez backup do cofre com a senha $P_1$ e depois rotacionou a senha mestre para $P_2$ (`rotate_vault_password`), **uma única senha não consegue abrir simultaneamente a `DEK` atual (que guarda a `SMK` ativa sob $P_2$) e a `source_dek` do backup (sob $P_1$)**.
   - Além disso, `verify_and_decrypt_staged_backup_v3` ([vault_commands.rs](../src-tauri/src/commands/vault_commands.rs#L177-L320)) descarta `source_dek` antes de retornar `Ok(decrypted_sqlite)`.
   - **Correção:** `restore_vault_backup_native` deve aceitar `{ masterPassword: string, backupPassword?: string }` (usando `backupPassword ?? masterPassword` no backup) e `verify_and_decrypt_staged_backup_v3` deve retornar `(Zeroizing<Vec<u8>>, Zeroizing<[u8; 32]>)`.
2. **Formato em 2 arquivos acoplados (`<arquivo>` + `<arquivo>.manifest.json`) no diálogo nativo:**
   - [vault_commands.rs](../src-tauri/src/commands/vault_commands.rs#L750-L823) deriva o manifesto via `path.with_extension("manifest.json")`. Se no seletor nativo o usuário escolher `cofre.2026.bak.enc`, o manifesto vira `cofre.2026.bak.manifest.json`; se mover apenas o arquivo principal sem o sidecar `.manifest.json`, a restauração falha. O diálogo nativo em Saneamento deve impor extensão única padronizada (ex.: `.devosvault`) e orientar sobre o arquivo `.manifest.json` par (ou verificar sua presença imediatamente após o diálogo).
3. **Callers existentes no Frontend omitidos do mapa §3.1:**
   - A migração para `export_vault_backup_native` / `restore_vault_backup_native` e `select_spreadsheet_file` afeta diretamente [vault-bridge.ts](../src/platform/tauri/vault/vault-bridge.ts#L98-L128), o proxy em [wallet-bridge.ts](../src/platform/tauri/wallets/wallet-bridge.ts#L92-L98) e [real-estate-bridge.ts](../src/platform/tauri/real-estate/real-estate-bridge.ts#L571).

---

### A5. [ALTO — Divergência Factual no Saneamento] `.github/workflows/ci.yml` JÁ EXISTE no Repositório
- **Evidência no código:** Ao contrário do que dizem o cabeçalho, a §3.2 e o Anexo B.2 (*"CI (`.github/`): NÃO EXISTE hoje"*), o arquivo [ci.yml](../.github/workflows/ci.yml#L1-L110) **já existe** e executa etapas adicionais importantes que não foram listadas no Anexo B.2:
  - No job `frontend`: além de `check:arch`, `lint`, `ts:check`, `test` e `build:node`, roda também **`pnpm build:cockpit`**.
  - No job `backend`: além de `cargo check` e `cargo test --verbose`, roda também **`cargo fmt --check`** e **`cargo clippy`**.
- **Ajuste recomendado na v2.6:** Mudar `.github/workflows/ci.yml` de *"Não existe hoje"* para *"Existente (apenas `ubuntu-latest`)"* e instruir a **estender** o pipeline atual com `windows-latest` (e Perl para OpenSSL vendored do SQLCipher) **sem remover** `pnpm build:cockpit`, `cargo fmt --check` e `cargo clippy`.

---

### A6. [ALTO — Etapa 0 / Segurança IPFS & Testes] Bloqueio de `~/.ipfs` (`$IPFS_PATH`) e Padrão `_inner` para `VaultSession`
1. **Chave privada do nó Kubo externo (`~/.ipfs/config`):**
   - Como o Kubo é instalado pelo usuário (Decisão #44) e pode rodar em `~/.ipfs` ou `$IPFS_PATH`, o arquivo `~/.ipfs/config` contém `Identity.PrivKey` (chave privada Ed25519 do PeerID em texto claro) e `~/.ipfs/keystore/`.
   - **Recomendação:** Em `validate_user_file_path` ([content.rs](../src-tauri/src/modules/ipfs/content.rs#L319-L413)), bloquear também `dirs::home_dir().join(".ipfs")`, `std::env::var_os("IPFS_PATH")` e `dirs::config_dir().join("{devos,br.aspp.devos.node,br.aspp.devos.cockpit}")`, além de `data_dir()` e `data_local_dir()`.
2. **Quebra de compilação em `ipfs_integration_tests.rs` se não usar funções `_inner`:**
   - [ipfs_integration_tests.rs](../src-tauri/src/tests/ipfs_integration_tests.rs#L3196-L3310) chama `ipfs_upload_file`, `ipfs_download_file`, `ipfs_pin_cid`, `ipfs_verify_cid_custody` e `ipfs_unpin_cid` diretamente como funções Rust. Como `tauri::State<'_, VaultSession>` não pode ser construído diretamente em testes unitários sem `AppHandle`, `ipfs_commands.rs` deve extrair helpers `pub(crate) async fn ipfs_*_inner(session: &VaultSession, ...)` (exatamente como [vault_commands.rs](../src-tauri/src/commands/vault_commands.rs#L633-L800) faz).
3. **Controle de processo Kubo com cofre bloqueado:**
   - Avaliar incluir `ipfs_start_daemon`, `ipfs_stop_daemon` e `ipfs_restart_daemon` na exigência de `VaultSession` desbloqueado (verificado em [app-bootstrap-provider.tsx](../src/app/bootstrap/app-bootstrap-provider.tsx#L490-L530) que nenhum código pré-login chama comandos IPFS).

---

### A7. [MÉDIO-ALTO — Fase 2 / Protocolo `devos-preview://`] Cabeçalhos CORS e Handler Assíncrono para `pdfjs-dist`
- **Evidência:** O app usa `pdfjs-dist 6.5.438` ([package.json](../package.json#L58)), que busca PDFs via `fetch()` cross-scheme a partir da origem da WebView (`tauri://localhost` / `http://tauri.localhost` em produção, `http://localhost:8080` em dev) para `devos-preview://localhost/<token>` (Linux/macOS) ou `http://devos-preview.localhost/<token>` (Windows WebView2, onde `useHttpsScheme` não está ativado nas configs atuais).
- **Consequência:** Liberar `connect-src` nas 3 configs CSP é necessário, mas **não suficiente**: sem cabeçalhos CORS na resposta do `register_asynchronous_uri_scheme_protocol` (`Access-Control-Allow-Origin` restrito à origem da janela do app, `Access-Control-Allow-Headers: Range`, `Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges`), o `fetch` do `pdfjs-dist` falha por CORS no WebView!
- **Ajuste recomendado na v2.6 (§9 / Fase 2):** Documentar explicitamente em `preview_protocol.rs` o uso de `register_asynchronous_uri_scheme_protocol` (com decifragem em `spawn_blocking` para não travar a thread de UI do WebKitGTK/WebView2), resposta a `OPTIONS` preflight, headers CORS estritos à origem do app + `X-Content-Type-Options: nosniff` + `Content-Security-Policy: default-src 'none'; sandbox`.

---

### A8. [MÉDIO — Fase 1A / SQLCipher + `VACUUM INTO` & Geração de `vault_id`]
1. **`VACUUM INTO` em `LocalDatabase::export_snapshot_bytes` sob SQLCipher:**
   - [local_database.rs](../src-tauri/src/storage/local_database.rs#L1568-L1580) exporta backups do cofre via `VACUUM INTO ?1` sobre `devos_vault.sqlite` (sem `PRAGMA key`). No teste de não-regressão do SQLCipher na Etapa 1 (Anexo B.2 item 4), incluir explicitamente um round-trip `export_vault_backup_inner` + `restore_vault_backup_inner` para comprovar que `VACUUM INTO` em banco não-cifrado sob `bundled-sqlcipher-vendored-openssl` mantém compatibilidade binária total.
2. **Origem de `storage_vault_header.vault_id`:**
   - Em [migrations.rs](../src-tauri/src/storage/migrations.rs#L103-L108), `vault_header_v2` **não tem coluna `vault_id`** (`vault_id` hoje só existe por carteira em `vault_secrets`). Vale explicitar na §5.3 que `storage_vault_header.vault_id` é um `Uuid::new_v4()` exclusivo gerado na primeira inicialização do Storage daquele cofre.

---

## 4. Resumo Executivo de Prontidão por Etapa

| Fase / Etapa | Prontidão Técnica | Ajustes Pré-Implementação Recomendados |
| :--- | :--- | :--- |
| **Etapa 0 (Hotfix Segurança IPFS)** | **Pronta para execução imediata** | Usar helpers `_inner(&VaultSession, ...)` em `ipfs_commands.rs` (A6.2) e incluir `~/.ipfs` + `$IPFS_PATH` + `config_dir` no bloqueio de caminhos (A6.1). |
| **Saneamento (Etapas 1 e 2)** | **Pronta com 3 ajustes pontuais** | Estender [ci.yml](../.github/workflows/ci.yml) existente em vez de sobrescrever (A5); testar `VACUUM INTO` sob SQLCipher (A8.1); padronizar extensão `.manifest.json` e atualizar `vault-bridge.ts`/`wallet-bridge.ts`/`real-estate-bridge.ts` (A4.2, A4.3). |
| **Fase 1A & 1B (Motor Local & Telas)** | **Requer 3 definições na spec** | Adicionar `core:event:allow-listen` / `allow-unlisten` em `desktop-vault.json` (A1); definir destino de `/devos/ipfs` no Cockpit + capability `node-storage.json` (A2); suportar `backupPassword?: string` + retorno de `source_dek` em `restore_vault_backup_native` (A4.1). |
| **Fase 2 & 3 (Cripto, Preview & Sync)** | **Requer 2 cuidados técnicos** | Não usar `VaultCrypto::encrypt_with_aead` (teto 16 MiB) para snapshots/manifestos `.dvbackup` (A3); incluir headers CORS restritos + `register_asynchronous_uri_scheme_protocol` em `preview_protocol.rs` (A7). |
