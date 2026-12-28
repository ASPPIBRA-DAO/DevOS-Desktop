# Arquitetura de Armazenamento e Custódia — DevOS Desktop (v2.8)

**Status:** Especificação v2.8 — Consolidada após 2ª auditoria técnica linha a linha contra o código-fonte real (`A1–A8` e `B1–B4` incorporados), pronta para Etapa 0 e Saneamento, com **campos operacionais pendentes na Seção 13** · **Fase:** 0 → Correção de Segurança Imediata + Saneamento · **Data:** 28/12/2026  
**Finalidade deste documento:** servir como **especificação única, massiva e autocontida** para auditoria externa e para qualquer agente ou engenheiro que vá implementar o módulo, documentando com exatidão:
1. **(a)** o que **já existe** hoje no repositório (com `arquivo:linha` verificados);
2. **(b)** a **correção urgente de segurança** (exposição do cofre, do `real_estate.sqlite` e de `~/.ipfs` ao IPFS) e todas as entregas por fase;
3. **(c)** a arquitetura, hierarquia de chaves isolada (`DEK` vs. `SMK`), derivação criptográfica exata, formatos binários, modelo de dados, máquina de estados, restauração e contratos IPC/eventos;
4. **(d)** a stack, features de crates, capabilities/ACL Tauri v2, governança e **campos operacionais que exigem confirmação (Seção 13)**.

> **Linha de base verificada no repositório (`main`, árvore limpa):**
> - **Hash do commit (`git rev-parse HEAD`):** `44eb9426ada6bcc51e30edbcde254a83a4bc83a8`
> - **Toolchain local:** `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` presente
> - **Backend Rust (`cargo test --manifest-path src-tauri/Cargo.toml`):** **APROVADO — `367 passed; 0 failed; 7 ignored`** (`15.56s`)
> - **Frontend (`ts:check`, `lint`, `check:arch`, `build:node`, `build:cockpit`):** **APROVADOS** (669 módulos em `depcruise`, 0 violações; warning de chunk > 500 kB em `mount-*.js`).
> - **Frontend (`vitest run`):** **249/250 aprovados — 1 FALHA existente** em `src/test/documents-and-reports.spec.tsx` (`TypeError: Cannot read properties of undefined (reading 'borders')` em `src/shared/components/pdf-viewer/PdfViewerLayout.tsx:330`, introduzida no commit `77238fb`) — corrigir no Saneamento.
> - **CI (`.github/workflows/ci.yml:1-110`):** **JÁ EXISTE** (apenas `ubuntu-latest`, executando `check:arch`, `lint`, `ts:check`, `test`, `build:node`, `build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test --verbose` e `cargo clippy`) — **estender** com `windows-latest` + Perl no Saneamento sem remover nenhuma etapa atual.

---

## ⚠️ ALERTA URGENTE — Correção de Segurança Imediata (Pré-Fase / Início do Saneamento)

Uma auditoria direta no código-fonte confirmou uma **falha crítica de exposição de dados já existente hoje** no módulo IPFS:

1. **Onde o cofre e o cadastro realmente ficam:** `src-tauri/src/lib.rs:167,178-179,229-231` resolve os bancos via `app_handle.path().app_data_dir()?` — isto inclui o *identifier* da edição Tauri:
   - `$DATA_DIR/br.aspp.devos.node/devos_vault/devos_vault.sqlite` (`-wal`, `-shm`)
   - `$DATA_DIR/br.aspp.devos.cockpit/devos_vault/devos_vault.sqlite` (`-wal`, `-shm`)
   - `$DATA_DIR/br.aspp.devos.cockpit/real_estate/real_estate.sqlite` *(banco cadastral não cifrado da edição Admin)*
   - Além disso, o repositório padrão do Kubo instalado pelo usuário (`~/.ipfs` ou `$IPFS_PATH`) guarda `~/.ipfs/config` (contendo `Identity.PrivKey`, chave privada Ed25519 do `PeerID` em texto claro Base64) e `~/.ipfs/keystore/`.
2. **O que `validate_user_file_path` bloqueia hoje:** `src-tauri/src/modules/ipfs/content.rs:334-336` bloqueia **apenas** `dirs::data_dir().join("devos")` (catálogo `managed-pins.json` e repo Kubo dedicado), **deixando os diretórios das duas edições e `~/.ipfs` desprotegidos**.
3. **Sem checagem de cofre desbloqueado:** nenhum dos 15 comandos em `src-tauri/src/commands/ipfs_commands.rs:1-274` recebe `State<'_, VaultSession>`.
4. **Impacto:** hoje `ipfs_upload_file` pode publicar `devos_vault.sqlite` (permitindo ataque offline à senha mestre), `real_estate.sqlite` (expondo dados cadastrais em texto claro) e `~/.ipfs/config` (vazando a chave privada do nó P2P) na rede pública IPFS.

### Escopo Obrigatório da Correção Imediata (Etapa 0 do Saneamento)
1. **Bloqueio de diretórios em `src-tauri/src/modules/ipfs/content.rs` (e reutilizado pelo futuro seletor nativo):** recusar origem de upload e destino de download dentro de:
   - `dirs::data_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}` *(e equivalentes em `dirs::data_local_dir()`, quando distintos no Windows, além de `app_handle.path().app_data_dir()`)*;
   - `dirs::config_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}`;
   - `dirs::home_dir().join(".ipfs")` e `std::env::var_os("IPFS_PATH")` *(protege `Identity.PrivKey` e `keystore/`)*.
   - Comparar **caminhos canonicalizados**, bloqueando links simbólicos e travessia `..`, e aplicar comparação ***case-insensitive* no Windows e no macOS**.
2. **Exigir `State<'_, VaultSession>` desbloqueado (via helpers `pub(crate) async fn ipfs_*_inner(session: &VaultSession, ...)`):**
   - Aplicar nos comandos IPFS que leem, gravam, fixam ou removem arquivos/pins (`ipfs_upload_file` / `ipfs_publish_public`, `ipfs_download_file` / `ipfs_download_public_native`, `ipfs_pin_cid`, `ipfs_unpin_cid`, `ipfs_verify_cid_custody`, `ipfs_verify_all_pins`, `ipfs_list_managed_pins`) e também no controle de processo do daemon (`ipfs_start_daemon`, `ipfs_stop_daemon`, `ipfs_restart_daemon` — verificado em `src/app/bootstrap/app-bootstrap-provider.tsx` que nenhum fluxo pré-login chama comandos IPFS).
   - **Padrão `_inner` obrigatório para não quebrar testes:** `src-tauri/src/tests/ipfs_integration_tests.rs` (16 chamadas diretas nas linhas `249`, `3196–3337`, `3448` e `5662`) invoca os handlers diretamente em Rust sem `AppHandle`; extrair `pub(crate) async fn ipfs_*_inner(session: &VaultSession, ...)` (mesmo padrão de `vault_commands.rs:633-800`) mantém a suíte compilando e permite testar diretamente a recusa com `VaultSession` bloqueada.
3. **Testes obrigatórios de recusa:** `devos_vault.sqlite`, `devos_vault.sqlite-wal`, `devos_vault.sqlite-shm`, `real_estate.sqlite`, `~/.ipfs/config`, `$IPFS_PATH`, caminhos indiretos (`..`, symlinks, variação de maiúsculas/minúsculas em Windows/macOS) e chamada com cofre bloqueado.
4. **Verificação operacional (se existirem usuários reais):** inspecionar `managed-pins.json` buscando nomes/hashes compatíveis com esses bancos *(lembrando que não encontrar registro não prova ausência de publicação passada, e despinar não apaga cópias de terceiros na rede IPFS)*.

---

## 0. Inventário do Repositório Atual, Edições, Divergências Corrigidas e Tecnologias

Esta seção informa ao agente e ao auditor **exatamente o que já existe hoje no projeto**, o que deve ser **reaproveitado**, o que **não** faz parte da versão comercial pública e quais **tecnologias/dependências** compõem a stack.

### 0.1 Escopo de Edições (Comercial Pública vs. Administrativa)

| Edição | Identificador / Config | Escopo Storage v1 | Bancos SQLite |
| :--- | :--- | :--- | :--- |
| **DevOS Node** *(alvo comercial público)* | `br.aspp.devos.node` · `tauri.node.conf.json` · `vite --mode node` | **Versão comercial pública** alvo deste módulo de Armazenamento e Custódia | `devos_vault.sqlite` (cofre: carteiras/DIDs + `storage_vault_header`) + **`storage.sqlite`** (SQLCipher, Fase 1A) |
| **DevOS Cockpit** *(edição interna Admin)* | `br.aspp.devos.cockpit` · `tauri.cockpit.conf.json` · `vite --mode cockpit` | **Fora do Storage na v1** *(decisão #45 — confirmar na Seção 13)*; mantém Cadastro Imobiliário administrativo e `InfrastructurePage`. **Isolamento obrigatório (`A2 + B1 + B2`):** hoje `src/app/editions/edition.cockpit.ts:88-131` ainda monta `IpfsView` (`/devos/ipfs`) e `IpfsFileManagerView` (`/devos/ipfs/:providerId`). Na Fase 1A/1B: **(1)** isolar `allow-storage-*`, `allow-restore-*` e os 5 comandos `allow-vault-*recovery*` na capability `node-storage.json` (referenciada apenas em `tauri.conf.json` e `tauri.node.conf.json`, com teste de exclusão no Cockpit em `security_tests.rs`, espelhando `test_node_edition_excludes_cockpit_real_estate_capability:287-318`), mantendo `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em `desktop-vault.json` (pois `src/app/mount.tsx:1-36` monta `AppBootstrapProvider` nas duas edições); **(2)** registrar comandos `storage_*`, `restore_*` e `vault_*recovery*` e inicializar `storage.sqlite` somente no branch `!is_cockpit` de `lib.rs:248-262`; **(3)** em `ipfs_list_managed_pins` / `pinning.rs`, usar `app.try_state::<StorageDatabase>()` com fallback para `managed-pins.json` quando ausente (preservando `InfrastructurePage` no Cockpit); **(4)** remover `/devos/ipfs` do menu/rotas do Cockpit (mantendo `/devos/infrastructure`) ou substituí-lo por view enxuta de pins públicos Kubo *(decisão #45b na Seção 13.4)* | `devos_vault.sqlite` + `real_estate.sqlite` (inicializado **exclusivamente** quando `is_cockpit == true` em `src-tauri/src/lib.rs:229`). Por compartilhar `Cargo.toml`, `content.rs` e CSP, o bloqueio de caminhos, a CSP e os testes de não-regressão SQLCipher + `pnpm build:cockpit` cobrem ambas as edições |

### 0.2 Stack e Tecnologias (Existentes Verificadas vs. A Adicionar por Fase)

| Camada | Já Existe no Repositório (Verificado) | A Adicionar / Alterar por Fase |
| :--- | :--- | :--- |
| **Desktop Runtime** | **Tauri `2.12.1`** (`@tauri-apps/api ^2.2.0`, `@tauri-apps/cli ^2.12.1`), `tauri-build 2.7.1`, `tauri-plugin-log 2` (`lib.rs:141-150`: `Info` em debug, `Warn` em release). **Eventos Tauri (`app.emit` / `@tauri-apps/api/event`) NÃO existem hoje** e `desktop-vault.json` não tem permissões `core:event:*`. | **Saneamento:** `tauri-plugin-dialog = "2"` (uso **exclusivo no Rust**, sem expor `dialog:*` nas capabilities do WebView; substitui também `select_spreadsheet_file` Linux-only em `real_estate_commands.rs:101-142` e os caminhos livres de `export_vault_backup`/`restore_vault_backup`)<br>**Fase 1A:** adicionar **apenas** `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em `desktop-vault.json` (ativa em Node e Cockpit, pois `mount.tsx` monta `AppBootstrapProvider` em ambas; **nunca** `allow-emit` nem `default`; manter `capabilities/default.json` vazio); criar capability `node-storage.json` (só Node, excluída do Cockpit) com `allow-storage-*`, `allow-restore-*` e os 5 `allow-vault-*recovery*`; introduzir eventos `storage://*` e fila Tokio<br>**Fase 2:** liberar `devos-preview:` e `http://devos-preview.localhost` na CSP (`img-src`, `media-src`, **`connect-src`**) nas **3** configs (`tauri.conf.json`, `tauri.node.conf.json`, `tauri.cockpit.conf.json`) + CORS estrito à origem da WebView no `register_asynchronous_uri_scheme_protocol` |
| **Backend Rust** | Rust `edition = "2024"`, `rust-version = "1.92"` (verificado em `rustc 1.99.0`), `tokio 1` (`sync`, `macros`, `fs`, `io-util`, `net` — **SEM `time`**), `tokio-util 0.7`, `reqwest 0.12` (`rustls-tls`, `multipart`, `stream`), `serde 1.0`, `thiserror 2.0`, `chrono 0.4`, `uuid 1` (`v4`), `dirs 6`, `open 5`, `sysinfo 0.33`, `url 2.5` | **Saneamento / Fase 1A:** adicionar feature **`"time"`** em `tokio` (timeouts, backoff, timer de inatividade)<br>**Fase 2:** crate **`tar`** (TAR PAX POSIX.1-2001) para `.dvbackup`<br>**Fase 3:** **`zstd`** para compressão de snapshots<br>**Fase 4:** crate de normalização CIDv0↔v1 (ex.: **`cid`**) |
| **Criptografia** | `aes-gcm 0.10` *(sem `stream`)*, `argon2 0.5`, `bip39 2.1` (`rand`, `zeroize`), `zeroize 1.8`, `sha2 0.10`, `hmac 0.12`, `ring 0.17`, `rand 0.8`, `base64 0.22`, `hex 0.4`, `bs58 0.5`. **Nota crítica:** `VaultCrypto::encrypt_with_aead` (`encryption.rs:32`) impõe teto `MAX_PLAINTEXT_BYTES = 16 MiB` | **Fase 2:** habilitar `features = ["stream"]` em `aes-gcm` (`aead::stream::EncryptorBE32`/`DecryptorBE32`); usar helper `Aes256Gcm` dedicado em `storage_manager` (com tetos de `64 MiB` para `manifest.enc` e `128 MiB` para snapshot comprimido) **sem** passar payloads > 16 MiB por `VaultCrypto::encrypt_with_aead` |
| **Banco de Dados** | `rusqlite = { version = "0.32", features = ["bundled"] }` *(sem `backup` nem SQLCipher)*; `local_database.rs:1568-1589` usa `VACUUM INTO ?1` em `devos_vault.sqlite` | **Saneamento:** trocar feature para **`["bundled-sqlcipher-vendored-openssl", "backup"]`** (substituindo `"bundled"`, nunca ambos juntos; feature `"backup"` é obrigatória para Online Backup API do SQLCipher; validar Perl no CI Windows e testar round-trip `VACUUM INTO` em `devos_vault.sqlite`) |
| **IPFS / Kubo** | **Instalado pelo usuário** (não embutido); `daemon.rs:367-433` procura no `PATH` e diretórios padrão; schemas alinhados ao Kubo `v0.43.1` | **v1:** manter Kubo instalado pelo usuário com **verificação de versão mínima** (`>= 0.43.0` ou versão homologada) e orientação clara na UI caso ausente *(decisão #44)* |
| **Frontend Web** | **React `19.1.1`**, **TypeScript `6.0.2`**, **Vite `8.0.8`**, **React Router `7.9.3`**, `zod 3.25.76`, `pdfjs-dist 6.5.438`, `@iconify/react 6.0.2`, `sonner 2.0.7`, `vitest 4.1.10`, `dependency-cruiser 16.10.3` | **Saneamento:** corrigir teste falhando em `PdfViewerLayout.tsx:330`, remover mocks/paths livres das telas reais (`IpfsView`, `IpfsFileManagerView`), atualizar callers de backup/planilha (`vault-bridge.ts`, `wallet-bridge.ts`, `real-estate-bridge.ts`), decidir destino dos componentes não montados, integrar erros ao `IpcError`/`TauriErrorMapper`<br>**Trilha paralela de UI:** migração gradual de `@mui/material` para UI 100% Nativa |

### 0.3 Inventário Factual do Código Existente (Verificado por `arquivo:linha`)

| Área | Arquivos Reais no Repositório | O Que Existe Hoje (Fatos Confirmados) | Diretriz Obrigatória para o Agente |
| :--- | :--- | :--- | :--- |
| **Cofre, Chaves & Migração v1→v2** | `src-tauri/src/modules/vault/encryption.rs`, `access_control.rs`, `commands/vault_commands.rs`, `storage/local_database.rs`, `storage/migrations.rs` | `Argon2idV2Profile1` (64 MiB, t=3, p=1, v=0x13), `WrappedDekEnvelope`, `KdfProfile::validate_and_decode` (`encryption.rs:125-157`), `AadDomain` (`MAGIC = *b"DEV0"`, `FORMAT_VERSION = 2u16 BE`, tags `0x01..0x07` em `encryption.rs:194-269`). **`Subkeys`** (`encryption.rs:278-281`) usa exatamente: **`DEVOS/WALLETS/V2`**, **`DEVOS/IDENTITY/V2`**, **`DEVOS/SSI/V2`** e **`DEVOS/BACKUP/V2`**. Troca de senha (`rotate_vault_password`, `vault_commands.rs:892-942`) e migração automática v1→v2 (`local_database.rs:1239`) existem. `migrations.rs` para na **Migração 5** (`pii_envelope`, linhas `156-165`). **`devos_vault.sqlite`** é singleton (`CHECK(id=1)` e `LocalDatabase { db_path }` fixo no boot em `local_database.rs:195-202`), e `vault_header_v2` (`migrations.rs:103-108`) **não tem coluna `vault_id`**. **Não existe** Recovery Key, **não existe** auto-lock por inatividade, **não existe** múltiplos cofres. | **JAMAIS** alterar os 4 rótulos HKDF existentes! Adicionar `DEVOS/STORAGE_WRAP/V2` (DEK→wrap) e derivar `DEVOS/STORAGE_DATA/V2` / `DEVOS/STORAGE_DB/V2` da `SMK`. Criar tipo próprio `SmkRecoveryEnvelope` (sem reutilizar `KdfProfile::validate_and_decode`). Gerar `storage_vault_header.vault_id` via `Uuid::new_v4()` na Migração 6. Preservar a `SMK` ativa durante `restore_vault_backup_native` (inclusive pós-rotação de senha). Restringir `targetVaultPolicy` na v1 a `'clean' \| 'replace_storage_only'`. Implementar auto-lock por inatividade na Fase 1A. |
| **Sessão de Cofre & Concorrência** | `src-tauri/src/modules/vault/access_control.rs:300-481` | `VaultSession::lock()` fecha `admission_closed = true`, **aguarda em `drain_cvar` até `active_operations == 0`**, zera `state.dek = None` (`Zeroizing<[u8; 32]>`), avança `epoch` monotônico. `lock_vault` também chama `GLOBAL_CREATION_STORE.purge_all()`. | **CRÍTICO:** Um job longo dentro de `with_dek_for_epoch` **travaria o logout**! A fila de tarefas **nunca** deve reter `VaultOperationGuard` durante I/O longo; deve consultar `epoch` + `CancellationToken` entre blocos de 1 MiB. |
| **Erros IPC & Logs** | `src/platform/tauri/contracts/ipc-errors.ts`, `core/tauri-errors.ts`, `src-tauri/src/lib.rs:141-150` | `IpcError` (`VALIDATION_ERROR`, `BUSINESS_ERROR`, `STORAGE_ERROR`, `CRYPTO_ERROR`, `NOT_FOUND_ERROR`, `IPC_TRANSPORT_ERROR`, `PERMISSION_DENIED_ERROR`, `UNKNOWN_ERROR`) com redação automática de segredos + `TauriErrorMapper`. Logs Rust via `tauri-plugin-log`. | Todos os erros do Storage devem mapear para `IpcError` / `TauriErrorMapper` com prefixos estruturados `STORAGE_ERR_*`. **Nunca** logar nomes de arquivos do usuário, caminhos pessoais, tokens, senhas ou palavras de recuperação (LGPD). |
| **Primitivas Atômicas de Arquivo** | `src-tauri/src/modules/ipfs/content.rs` | `TempFileCleanupGuard`, `HashingAsyncReader`, `atomic_rename_noreplace` (`renameat2` Linux, `renamex_np` macOS, `MoveFileExW` Windows) + fallback `hard_link`, `sync_parent_dir_best_effort`, `validate_user_file_path` (com falha urgente descrita no topo). | Corrigir `validate_user_file_path` imediatamente (Etapa 0 do Saneamento); extrair primitivas para `src-tauri/src/shared/fs_atomic.rs` na Fase 1A endurecendo `fsync` do diretório pai para **propagar erro**. |
| **Preview de Documentos (Typst)** | `src-tauri/src/modules/documents/preview_store.rs` | `DocumentPreviewStore` em memória (16 entradas, 64 MiB total, TTL 30 min com `MonotonicClock` injetável, validação `%PDF-`/`%%EOF`, `ExportReservation` RAII). | **Não reaproveitar diretamente** no Storage (acoplado a PDF/Typst e carrega tudo em RAM). Reaproveitar **apenas** o padrão `MonotonicClock` e *guards* RAII em um gerenciador próprio de streaming/tokens (`preview_protocol.rs`). |
| **Motor IPFS / Kubo & Comandos** | `src-tauri/src/modules/ipfs/{client,daemon,pinning,integrity,models}.rs`, `commands/ipfs_commands.rs` | 15 comandos IPC (14 reais + stub `execute_storage_proof`). Catálogo `$APP_DATA_DIR/devos/ipfs/managed-pins.json` chaveado por **`(cid, repo_context)`** (`ManagedPinRecord` em `models.rs:455-466`). `safe_unpin` (`pinning.rs:326-367`) exige `confirm_shared_repo_unpin` e `force_external_unpin`. 105 testes em `ipfs_integration_tests.rs`. `RunEvent::Exit` em `lib.rs:270-276` encerra daemon gerenciado (timeout 4s). | Manter `KuboClient` e `DaemonManager`. Preservar **ambas** as proteções de `safe_unpin` (`force_external_unpin` + `confirm_shared_repo_unpin`). Na Fase 1B, migrar `managed-pins.json` preservando **`(cid, repo_context)`**, `pin_type`, `name` e `origin` no Node e manter fallback via `app.try_state::<StorageDatabase>()` no Cockpit. |
| **Telas, Edições & Hooks Existentes** | `src/modules/ipfs/`, `src/pages/devos/infrastructure-page.tsx`, `src/app/editions/edition.{node,cockpit}.ts`, `src/app/router/app-router.tsx` | `AppRouter` bloqueia rotas atrás de `READY_UNLOCKED` (UI apenas). **Telas montadas em AMBAS as edições** (`edition.node.ts:95-106` e `edition.cockpit.ts:88-131`): `IpfsView` (`/devos/ipfs`), `IpfsFileManagerView` (`/devos/ipfs/:providerId` — onde `uploadFile` é desestruturado na linha `219` e chamado na linha `333`) e **`InfrastructurePage`** (usa `useIpfsDaemon`, `useIpfsStorage` em `infrastructure-page.tsx:64,86-94`, `useIpfsBandwidth`, `useIpfsSwarmPeers`). **Mocks existentes:** `IpfsStorageProviders` (Local/Drive fixos), `IpfsDataActivityCard` (`PERIOD_SERIES`), `IpfsStorageOverviewCard` (`DEFAULT_CATEGORIES`), `IpfsFileManagerView` (`INITIAL_FOLDERS`/`INITIAL_FILES`). **Componentes NÃO montados em nenhuma rota:** `IpfsUploadPanel`, `IpfsFileList`, `IpfsNodeStatus`, `IpfsPinningStatus`, `IpfsDaemonMetric`, `StorageProofCard` (referenciados apenas em `ipfs/index.ts` e `ipfs-module.spec.tsx`). | Tratar `IpfsFileManagerView` (e não `IpfsUploadPanel`) como ponto real de publicação/upload no Saneamento; isolar `/devos/ipfs` no Cockpit na Fase 1B (para não quebrar a edição Admin sem `storage_*`); incluir `InfrastructurePage` em toda matriz de testes de regressão; remover componentes não montados que não entrarem na próxima fase *(decisão #46)*. |
| **Diálogos Nativos & Callers Atuais** | `src-tauri/src/commands/real_estate_commands.rs:101-142`, `document_commands.rs`, `vault_commands.rs`, `src/platform/tauri/{vault/vault-bridge,wallets/wallet-bridge,real-estate/real-estate-bridge}.ts` | `select_spreadsheet_file` usa `zenity`/`kdialog` via `Command` (só Linux!). `export_vault_backup`/`restore_vault_backup` recebem paths do WebView e acoplam sidecar `path.with_extension("manifest.json")` (`vault_commands.rs:750,822`), consumidos via `vault-bridge.ts:98-128` e proxy `wallet-bridge.ts:92-98` (e testados em `wallet_commands.rs:712,782,802`). **Não há `tauri-plugin-dialog` instalado.** | Introduzir `tauri-plugin-dialog = "2"` no Saneamento (uso só no Rust), padronizar extensão única de backup do cofre (`.devosvault` + checagem imediata do par `.manifest.json`), suportar `backupPassword?: string` em `restore_vault_backup_native`, preservar `_inner` para testes unitários e atualizar `vault-bridge.ts`, `wallet-bridge.ts` e `real-estate-bridge.ts:571`. |

### 0.4 Metas Volumétricas, Escopo Operacional e Governança (v1)

- **Limites operacionais alvo da v1** *(decisão #19 — confirmar na Seção 13)*: até **100.000 arquivos**, **500 GB** totais sob custódia e **20 GB por arquivo individual**.
- **Primeira entrega utilizável por cliente** *(decisão #18)*: importar, cifrar e fazer backup local (`.dvbackup` + restauração em máquina limpa) — concluída ao fim da **Fase 2**.
- **Provedores remotos v1:** Google Drive (`drive.file`, Fase 3) e **Pinata** como primeiro provedor IPFS Pinning Service API com conta do próprio usuário (Fase 4, extensível a Filebase/outros PSA).
- **Governança de repositório:**
  - Branch única `main` — **nunca** criar novas branches e **nunca** executar `git push` automaticamente; seguir **1 arquivo criado/modificado = 1 commit atômico** usando **`pnpm`**.
  - **Sincronização obrigatória de IPC & ACL (4 pontos):** toda adição/remoção de comando exige atualizar `commands/*.rs`, `src-tauri/src/lib.rs` (`app_invoke_handler!` — respeitando `!is_cockpit` para `storage_*`, `restore_*` e os 5 `vault_*recovery*`), `src-tauri/build.rs` (`TAURI_APP_COMMANDS`) e capabilities (`desktop-vault.json` para cofre/IPFS + **apenas** `"core:event:allow-listen"` / `"core:event:allow-unlisten"`, ou `node-storage.json` exclusiva do DevOS Node para `allow-storage-*`, `allow-restore-*` e os 5 `allow-vault-*recovery*`; **nunca** conceder `dialog:*`, `core:event:allow-emit`, `core:event:default` nem `fs` livre ao WebView; manter `capabilities/default.json` vazio).
  - **Validação obrigatória por entrega (alinhada ao `.github/workflows/ci.yml`):** `pnpm check:arch`, `pnpm lint`, `pnpm ts:check`, `pnpm test`, `pnpm build:node`, `pnpm build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test` e `cargo clippy` (em `src-tauri`).

---

## 1. Objetivo e Princípios Invioláveis

Catalogar, proteger com criptografia local e sincronizar arquivos da máquina (via Google Drive e rede IPFS via PSA) sem perda de dados.

1. **Nada é removido da máquina sem cópia recuperável e comprovada.**
2. **Toda sincronia sai cifrada com nomes opacos.** Compartilhar em aberto é uma ação separada (**“Publicar (Público)”**) com consentimento explícito e aviso de irreversibilidade.
3. **Ausência de um arquivo ou volume nunca é interpretada como ordem de exclusão remota.**
4. **Toda operação longa é interrompível e retomável** após queda de energia, fechamento do app, bloqueio automático por inatividade ou logout — **sem jamais travar `VaultSession::lock()`**.
5. **Isolamento criptográfico e escopo v1:** este módulo opera com sua própria chave mestra (**`SMK`**) e cobre apenas **arquivos e pastas do Storage** em modelo **single-writer** (1 computador escrevendo por vez). Carteiras e DIDs permanecem isolados sob a `DEK` em `devos_vault.sqlite`, nunca acessíveis pela Recovery Key do Storage nem sobrescritos pela restauração do Storage — e a restauração do próprio `devos_vault.sqlite` **preserva sempre a `SMK` atual** (mesmo quando tirada antes de uma rotação da Senha Mestre).

---

## 2. Diagrama de Arquitetura do Módulo

### 2.1 Visão Estrutural em Camadas

```text
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ CAMADA 1 — INTERFACE REACT (`src/modules/ipfs/presentation/` + `InfrastructurePage`)   │
│                                                                                        │
│  [Storage Overview — Node]    [Gerenciador de Arquivos — Node] [Fluxos Dedicados]      │
│   • Cards: Local/Drive/IPFS    • Pastas, Busca, Filtros         • Onboarding & Scanner │
│   • Gráfico Atividade Real     • Proteger / Criptografar        • Kit Recovery (24 p.) │
│   • Donut por Categoria        • Preview Seguro / Exportar      • Restaurar sem Cofre  │
│   • Progresso da Fila (BG)     • Lixeira / Remover Original       (Drive/IPFS/dvbackup)│
│                                • Versões / Limpar Antigas       • Publicar (Público)   │
│  [InfrastructurePage — Node & Cockpit: useIpfsDaemon/Storage/Bandwidth/SwarmPeers]     │
└──────────────────┬──────────────────────────────────────────────────┬──────────────────┘
                   │ Tauri IPC (IDs opacos + Eventos `storage://*`)   │ Protocolo Assíncrono
                   │ ACL: `desktop-vault` + `node-storage` (só Node)  │ `devos-preview://`
                   │ (Diálogos nativos abrem DENTRO do Rust)          │ `http://devos-preview.localhost`
                   ▼                                                  │ (CORS estrito + Range 206)
┌─────────────────────────────────────────────────────────────────────┴──────────────────┐
│ CAMADA 2 — FRONTEND BRIDGE (`src/platform/tauri/`)                                     │
│   • `core/tauri-errors.ts` + `contracts/ipc-errors.ts` (`IpcError` / `TauriErrorMapper`)│
│   • `ipfs/ipfs-bridge.ts` (Kubo, telemetria, daemon, publicação pública saneada)       │
│   • `storage/storage-bridge.ts` (catálogo, custódia, cripto, sync, restore pré-cofre)  │
└────────────────────────────────────────────┬───────────────────────────────────────────┘
                                             ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ CAMADA 3 — RUST CORE (`src-tauri/src/`)                                                │
│                                                                                        │
│  ┌────────────────────────────────────┐   ┌──────────────────────────────────────────┐ │
│  │ COMANDOS IPC (`commands/`)         │   │ SESSÃO PRÉ-COFRE (`restore_session.rs`)  │ │
│  │  • `storage_commands.rs` (!cockpit)│   │  • Roda SEM cofre aberto (!cockpit)      │ │
│  │  • `ipfs_commands.rs` (+VaultSess  │   │  • Tokens Drive/PSA SOMENTE em RAM       │ │
│  │    via `_inner` + fallback Cockpit)│   │  • Políticas v1: clean | replace_storage │ │
│  │  • `vault_commands.rs` (+SMK/Rec   │   └────────────────────┬─────────────────────┘ │
│  │    + backupPassword? no restore)   │                        │                       │
│  │  • `real_estate_commands.rs` (dlg) │                        │                       │
│  └─────────────────┬──────────────────┘                        │                       │
│                    └──────────────────────┬────────────────────┘                       │
│                                           ▼                                            │
│  ┌──────────────────────────────────────────────────────────────────────────────────┐  │
│  │ MOTOR DE ARMAZENAMENTO (`modules/storage_manager/`)                              │  │
│  │  [scanner.rs]     [custody.rs]      [stream_crypto.rs]   [preview_protocol.rs]   │  │
│  │  Descoberta SO    Cópia verificada  `.devosenc` v1       Async URI protocol      │  │
│  │  (dirs, bloqueia  Journal, Dedup +  `aead::stream` +     (`spawn_blocking`,      │  │
│  │  DevOS e ~/.ipfs) Auto-reparo,      helper AEAD >16 MiB  CORS estrito, Range 206,│  │
│  │                   Lixeira, Quarent. (64/128 MiB)         allowlist magic bytes)  │  │
│  │                                                                                  │  │
│  │  [job_queue.rs]   [catalog_sync.rs] [local_backup.rs]    [providers/]            │  │
│  │  Fila Tokio       Snapshot v1       Manifesto externo +   • google_drive.rs      │  │
│  │  epoch + cancel   Retenção 3 + refs Backups auto/pre_*    • ipfs_psa.rs (Pinata) │  │
│  │  sem travar lock  Merge adopt_rem.  Pacote `.dvbackup`   [volumes.rs (F5)]       │  │
│  └─────────┬───────────────────────────────────┬────────────────────────────────────┘  │
│            │                                   │                                       │
│  ┌─────────┴───────────────────┐   ┌───────────┴──────────────┐  ┌──────────────────┐  │
│  │ `shared/fs_atomic.rs`       │   │ `modules/vault/`         │  │ `modules/ipfs/`  │  │
│  │ (extraído de content.rs)    │   │  • DEK (Wallets/ID/SSI)  │  │  • KuboClient    │  │
│  │  • TempFileCleanupGuard     │   │  • SMK (256b Storage)    │  │  • DaemonManager │  │
│  │  • HashingAsyncReader       │   │  • SmkRecoveryEnvelope   │  │  • content.rs*   │  │
│  │  • renameat2 / MoveFileExW  │   │  • HKDF(SMK) → storage_* │  │  • pinning.rs*   │  │
│  │  • fsync propagando erro    │   │  • Auto-lock inatividade │  │  • integrity.rs* │  │
│  │  • Guard dirs + ~/.ipfs     │   │  • zeroize pós-join      │  │ (*saneado/F1B/4) │  │
│  └─────────────────────────────┘   └───────────┬──────────────┘  └────────┬─────────┘  │
└────────────────────────────────────────────────┼──────────────────────────┼────────────┘
                                                 │                          │
                      ┌──────────────────────────┴────┐        ┌────────────┴────────────┐
                      ▼                               ▼        ▼                         ▼
┌────────────────────────────────────────┐  ┌─────────────────────────────────────────────┐
│ CAMADA 4A — PERSISTÊNCIA LOCAL         │  │ CAMADA 4B — PROVEDORES REMOTOS (Zero-Know.) │
│                                        │  │                                             │
│ `devos_vault.sqlite` (Singleton)       │  │ [Centralizado — API]                        │
│  • `vault_header_v2` (DEK)             │  │  • Google Drive (`drive.file` não sensível) │
│  • `storage_vault_header` (SMK —       │  │  • Blobs `.devosenc` + Snapshot cifrado     │
│     preservada no restore do cofre!)   │  │    (somente `SmkRecoveryEnvelope`; ret. 3)  │
│  • Espelho `storage-header.bak.json`   │  │                                             │
│                                        │  │ [Descentralizado — IPFS Resiliente]         │
│ `storage.sqlite` (SQLCipher · !cockpit)│  │  • Daemon Kubo local (versão mín. checada)  │
│  • WAL + FK ON + synchronous=FULL      │  │  • IPFS Pinning Service API (Pinata 1º,     │
│  • 15 tabelas com PK/FK + índices      │  │    conta do usuário; extensível a Filebase) │
│                                        │  │  • Blobs `.devosenc` + Snapshot (rótulo     │
│ `db/backups/` (FORA do storage.sqlite) │  │    opaco, só `SmkRecoveryEnvelope`; ret. 3) │
│  • `backup-manifest.json` (refs GC)    │  │  • Publicações abertas (fluxo separado)     │
│  • `auto/`, `pre-adopt/`, `pre-restore/`│  └─────────────────────────────────────────────┘
│                                        │
│ `store/` (interno ou volume na F5)     │
│  • managed/   (PLAIN_MANAGED)          │
│  • encrypted/ (`.devosenc` v1)         │
└────────────────────────────────────────┘
```

### 2.2 Diagrama Mermaid

```mermaid
flowchart TB
    subgraph UI["Camada 1 - Interface React"]
        OV["Storage Overview (ipfs-view.tsx - Node)"]
        FM["Gerenciador de Arquivos + Publicar (ipfs-file-manager-view.tsx - Node)"]
        INF["Infraestrutura No Kubo (infrastructure-page.tsx - Node e Cockpit)"]
        RST_UI["Restaurar sem Cofre (Drive, IPFS, .dvbackup)"]
    end

    subgraph BRIDGE["Camada 2 - Tauri IPC, ACL e Protocolo"]
        IPC["StorageBridge e IpfsBridge (IpcError, IDs opacos, dialogos no Rust)"]
        PROTO["devos-preview:// e http://devos-preview.localhost (Async, CORS estrito, Range 206, magic bytes)"]
    end

    subgraph CORE["Camada 3 - Rust Core"]
        CMD["storage_commands.rs (!is_cockpit), ipfs_commands.rs (+VaultSession _inner), vault_commands.rs (+SMK preserve)"]
        RSESS["restore_session.rs (pre-cofre, tokens so em RAM, clean ou replace_storage_only)"]

        subgraph SM["modules/storage_manager/"]
            SCAN["scanner.rs"]
            CUST["custody.rs (copia, auto-reparo, lixeira, quarentena)"]
            CRYP["stream_crypto.rs (.devosenc v1 + helper AEAD 64/128 MiB)"]
            PREV["preview_protocol.rs (async protocol, spawn_blocking, Clock+RAII)"]
            JOBS["job_queue.rs (Tokio, epoch+cancel, pending_deletions)"]
            CSYNC["catalog_sync.rs (Snapshot v1 + refs + merge adopt_remote)"]
            LBAK["local_backup.rs (backup-manifest.json + pre_restore + .dvbackup)"]
            VOL["volumes.rs (Fase 5)"]
        end

        FS["shared/fs_atomic.rs (fsync estrito + rename + guard dirs e ~/.ipfs)"]
        VAULT["modules/vault/ (DEK isolada, SMK, SmkRecoveryEnvelope, auto-lock)"]
        IPFSMOD["modules/ipfs/ (KuboClient, Daemon, Pinning c/ fallback Cockpit, Integrity)"]
    end

    subgraph LOCAL["Camada 4A - Persistencia Local"]
        LDB[("devos_vault.sqlite (Singleton: DEK + storage_vault_header)")]
        SDB[("storage.sqlite (SQLCipher - Disco Interno - !is_cockpit)")]
        BMAN[("db/backups/ (backup-manifest.json + auto/pre_adopt/pre_restore)")]
        BLOBS[("store/managed e encrypted (.devosenc v1)")]
    end

    subgraph REMOTE["Camada 4B - Sincronia Zero-Knowledge"]
        GDRIVE["Google Drive API (drive.file nao sensivel)"]
        IPFS_PSA["IPFS Pinning Service API (Pinata 1o - conta usuario)"]
    end

    OV & FM & INF --> IPC
    FM -.-> PROTO
    RST_UI --> IPC
    IPC --> CMD
    IPC --> RSESS
    PROTO --> PREV --> CRYP
    CMD --> SCAN & CUST & CRYP & PREV & JOBS & CSYNC & LBAK & VOL
    RSESS --> CSYNC & LBAK & VAULT
    CUST & CRYP & LBAK --> FS
    CRYP & CSYNC & LBAK & SDB --> VAULT
    VAULT --> LDB
    SCAN & CUST & JOBS & CSYNC & LBAK --> SDB
    LBAK --> BMAN
    CUST & CRYP & LBAK --> BLOBS
    CSYNC --> GDRIVE & IPFS_PSA
    IPFS_PSA <--> IPFSMOD
    RSESS -.-> GDRIVE & IPFS_PSA & IPFSMOD
```

---

## 3. Mapa Completo de Arquivos do Módulo (Existente Real vs. Novo por Fase)

### 3.1 Frontend (`src/`)

| Caminho | Situação Real | Fase | Papel |
| :--- | :--- | :--- | :--- |
| `src/shared/components/pdf-viewer/PdfViewerLayout.tsx` | Existente *(falha em teste: linha 330)* | **Saneamento** | Corrigir acesso seguro `theme.vars?.borders.subtle ?? theme.palette.divider` restaurando `pnpm test` para 100% verde |
| `src/app/bootstrap/app-bootstrap-provider.tsx` | Existente *(montado por `mount.tsx` em Node e Cockpit)* | **Fase 1A** | Adicionar timer configurável de **bloqueio automático por inatividade** (padrão 15 min) invocando `lock()` + escuta de `storage://vault-locked` |
| `src/modules/ipfs/presentation/views/ipfs-view.tsx` | Existente *(montada em `/devos/ipfs`)* | Saneamento → 1B | Remove mocks no Saneamento; liga a `storage_get_overview` e `storage_get_activity_series` na Fase 1B (no DevOS Node) |
| `src/modules/ipfs/presentation/views/ipfs-file-manager-view.tsx` | Existente *(montada em `/devos/ipfs/:providerId` — **onde o upload real vive hoje**, linhas 219 e 333)* | Saneamento → 1B → 2 → 3 | **Saneamento:** remove `INITIAL_FOLDERS`/`INITIAL_FILES` demo e input de path livre; aciona `ipfs_publish_public`, `ipfs_download_public_native` e `ipfs_unpin_cid` com confirmação nativa. **1B→3:** catálogo, pastas, versões, cripto, preview, lixeira, backup local, sync e remoção de original |
| `src/modules/ipfs/presentation/components/ipfs-storage-providers.tsx` | Existente *(montada em `IpfsView`)* | Saneamento → 1B → 3 → 4 | Remove cotas fictícias (Local `2.24 GB`, Drive `4.47 GB`); exibe "Não conectado" no Saneamento e cotas reais nas Fases 1B/3/4 |
| `src/modules/ipfs/presentation/components/ipfs-data-activity-card.tsx` | Existente *(montada em `IpfsView`)* | Saneamento → 1B | Remove `PERIOD_SERIES` hardcoded; estado vazio honesto no Saneamento e séries reais na Fase 1B |
| `src/modules/ipfs/presentation/components/ipfs-storage-overview-card.tsx` | Existente *(montada em `IpfsView`)* | Saneamento → 1B | Remove `DEFAULT_CATEGORIES` fixos; agrega apenas dados reais ou estado zerado |
| `src/pages/devos/infrastructure-page.tsx` + `ipfs-pinning-readiness-section.tsx`, `ipfs-bandwidth-chart.tsx`, `ipfs-swarm-peers-panel.tsx` | Existentes *(montadas em Infraestrutura em Node e Cockpit — **compartilham hooks IPFS**)* | **Regressão em todas as fases** | Mantidas intactas e cobertas em todos os testes de regressão (`infrastructure-page.spec.tsx`) ao modificar `useIpfsStorage`/`useIpfsDaemon` |
| `src/modules/ipfs/presentation/components/{ipfs-upload-panel,ipfs-file-list,ipfs-node-status,ipfs-pinning-status,ipfs-daemon-metric,storage-proof-card}.tsx` | Existentes *(**NÃO montados em nenhuma rota**)* | **Saneamento** | Remover os que não entrarem na Fase 1B *(decisão #46)*; em especial remover reexportação de `StorageProofCard` (stub v1) em `src/modules/ipfs/index.ts` |
| `src/modules/ipfs/hooks/use-{ipfs-daemon,ipfs-storage,ipfs-bandwidth,ipfs-swarm-peers,host-telemetry}.ts` | Existentes | Saneamento / Mantidos | Atualizar `use-ipfs-storage.ts` para `publishPublic`, `downloadPublicNative` e `unpinCid` preservando `confirmSharedRepo` e `forceExternalUnpin` |
| `src/modules/ipfs/hooks/use-storage-{catalog,jobs,restore}.ts` | **Novos** | Fase 1B → 4 | Estado reativo do catálogo, fila via eventos `@tauri-apps/api/event` (`storage://*`) e sessão de restauração pré-cofre *(respeitando `.dependency-cruiser.cjs`: hooks podem importar `src/platform/tauri`, camadas `domain`/`application` não)* |
| `src/app/editions/edition.cockpit.ts` | Existente *(monta `IpfsView`/`IpfsFileManagerView` nas linhas 88–131)* | **Fase 1B** | Desacoplar do módulo Storage comercial (remover `/devos/ipfs` do Cockpit mantendo `InfrastructurePage` em `/devos/infrastructure`, ou apontar para view enxuta somente de pins públicos Kubo — decisão `#45b`) para que o Cockpit não invoque `storage_*` inexistentes |
| `src/platform/tauri/vault/vault-bridge.ts`, `wallets/wallet-bridge.ts`, `real-estate/real-estate-bridge.ts` | Existentes | **Saneamento → 1A** | Migrar `exportBackup`/`restoreBackup` (`vault-bridge.ts:98-128` e proxy `wallet-bridge.ts:92-98`) para `export_vault_backup_native`/`restore_vault_backup_native` (com `backupPassword?: string`) e alinhar `select_spreadsheet_file` (`real-estate-bridge.ts:571`) com `tauri-plugin-dialog` |
| `src/platform/tauri/contracts/ipc-errors.ts` & `core/tauri-errors.ts` | Existentes | **Fase 1A** | Integrar prefixos/códigos `STORAGE_ERR_*` ao `IpcError` e `TauriErrorMapper` (sem duplicar sistema de erro) |
| `src/platform/tauri/ipfs/{ipfs-bridge,contracts/ipfs-contracts}.ts` | Existentes | Saneamento | Remover `uploadFile`/`downloadFile` com path livre; expor `publishPublic`, `downloadPublicNative` e `unpinCid` com ambas as flags de proteção |
| `src/platform/tauri/storage/{storage-bridge,contracts/storage-contracts}.ts` | **Novos** | Fase 1A | Bridge tipada para `storage_*`, `restore_*` e `vault_*recovery*` |
| `src/test/{ipfs-module,ipfs-pinning-readiness-section,infrastructure-page,documents-and-reports}.spec.tsx` | Existentes | Saneamento → 1B | Corrigir `documents-and-reports.spec.tsx`; atualizar testes IPFS e garantir regressão da `InfrastructurePage` |
| `src/test/storage-module.spec.tsx` | **Novo** | Fase 1B → 4 | Testes de UI/hooks para catálogo, fila, preview isolado, lixeira, conflito e restauração |

*(Trilha paralela independente: migração dos componentes restantes de `src/modules/ipfs/presentation/` de MUI para UI 100% Nativa.)*

### 3.2 Backend Rust (`src-tauri/src/` & `.github/`)

| Caminho | Situação Real | Fase | Papel |
| :--- | :--- | :--- | :--- |
| `.github/workflows/ci.yml` | **Existente** *(apenas `ubuntu-latest`, linhas 1–110)* | **Saneamento** | **Estender** (não sobrescrever) o pipeline existente com `windows-latest` + Perl para SQLCipher vendored, preservando integralmente `pnpm build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test --verbose` e `cargo clippy` |
| `src-tauri/Cargo.toml` | Existente | Saneamento → 4 | **Saneamento:** adicionar `tauri-plugin-dialog = "2"`, adicionar `"time"` em `tokio`, trocar `rusqlite` para `features = ["bundled-sqlcipher-vendored-openssl", "backup"]`. **Fase 2:** `aes-gcm` feature `"stream"` + `tar`. **Fase 3:** `zstd`. **Fase 4:** `cid` |
| `src-tauri/build.rs`, `capabilities/desktop-vault.json`, **`capabilities/node-storage.json` (novo)** | Existentes + **Novo (F1A)** | Saneamento → 5 | Sincronizar `TAURI_APP_COMMANDS`; declarar **apenas** `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em **`desktop-vault.json`** (ativa em Node e Cockpit, pois `mount.tsx` monta `AppBootstrapProvider` em ambas); isolar `allow-storage-*`, `allow-restore-*` e os 5 `allow-vault-*recovery*` em **`node-storage.json`** (referenciada só em `tauri.conf.json` e `tauri.node.conf.json`, nunca no Cockpit); manter `capabilities/default.json` vazio (`test_capabilities_zero_privilege_maintained`) e **nunca** conceder `dialog:*`, `core:event:allow-emit` nem `fs` livre |
| `src-tauri/tauri.conf.json`, **`tauri.node.conf.json`**, **`tauri.cockpit.conf.json`** | Existentes *(Node e Cockpit sobrescrevem CSP!)* | **Fase 1A → 2** | **Fase 1A:** adicionar `"node-storage"` em `capabilities` de `tauri.conf.json` e `tauri.node.conf.json` (excluindo Cockpit). **Fase 2:** atualizar **`csp` e `devCsp` nas 3 configs** liberando `devos-preview:` e `http://devos-preview.localhost` exclusivamente em **`img-src`**, **`media-src`** e **`connect-src`** |
| `src-tauri/src/lib.rs` | Existente | Saneamento → 1A | Registrar `.plugin(tauri_plugin_dialog::init())`, atualizar comandos IPFS saneados e, na Fase 1A+, inicializar `storage.sqlite` e registrar `storage_*`, `restore_*` e os 5 `vault_*recovery*` exclusivamente no branch `!is_cockpit` |
| `src-tauri/src/modules/ipfs/content.rs` | Existente | **Etapa 0 (Urgente)** → 1A | **Urgente:** corrigir `validate_user_file_path` bloqueando `data_dir()/{devos,br.aspp.devos.node,br.aspp.devos.cockpit}` (+ `data_local_dir()` Win), `config_dir()/{devos,br.aspp.devos.node,br.aspp.devos.cockpit}`, `~/.ipfs` e `$IPFS_PATH`, canonicalizados + *case-insensitive* em Win/macOS + sem symlinks/`..`. **Fase 1A:** extrair primitivas para `shared/fs_atomic.rs` |
| `src-tauri/src/commands/ipfs_commands.rs` | Existente | **Etapa 0 (Urgente)** → Saneamento → 1B → 4 | **Urgente:** extrair helpers `pub(crate) async fn ipfs_*_inner(session: &VaultSession, ...)` (migrando as 16 chamadas diretas de `ipfs_integration_tests.rs`) exigindo cofre desbloqueado em comandos IPFS de leitura/gravação/pin/unpin e controle do daemon (`start`/`stop`/`restart`). **Saneamento:** trocar `ipfs_upload_file`/`ipfs_download_file` por `ipfs_publish_public`/`ipfs_download_public_native` (diálogo + confirmação no Rust); manter `force_external_unpin` **e** `confirm_shared_repo_unpin` + confirmação nativa em `ipfs_unpin_cid`. **Fase 1B:** em `ipfs_list_managed_pins`, usar `app.try_state::<StorageDatabase>()` com fallback para `managed-pins.json` no Cockpit (preservando `InfrastructurePage`). **Fase 4:** trava *fail-closed* completa em `ipfs_unpin_cid` |
| `src-tauri/src/commands/real_estate_commands.rs` | Existente | **Saneamento** | Substituir `zenity`/`kdialog` em `select_spreadsheet_file` (`linhas 101-142`) por `tauri-plugin-dialog` multiplataforma (Linux/Windows/macOS) |
| `src-tauri/src/commands/vault_commands.rs` | Existente | **Saneamento → Fase 1A → 2 → 4** | **Saneamento:** migrar `export_vault_backup`/`restore_vault_backup` para diálogo nativo no Rust com extensão única padronizada (`.devosvault`) + validação imediata do sidecar `.manifest.json` (mantendo `_inner` com path resolvido para preservar testes em `wallet_commands.rs:712,782,802`). **Fase 1A:** aceitar `backupPassword?: string`, retornar `(decrypted_sqlite, source_dek)` de `verify_and_decrypt_staged_backup_v3` e implementar **preservação obrigatória da `SMK` ativa** em `restore_vault_backup_native`. **Fase 2–4:** Storage Recovery Key (`SmkRecoveryEnvelope`) e rotação em 2 etapas por provedor |
| `src-tauri/src/commands/storage_commands.rs` | **Novo** | Fase 1A → 5 | Todos os endpoints IPC `storage_*` e `restore_*` (diálogos abertos dentro do Rust) |
| `src-tauri/src/shared/fs_atomic.rs` | **Novo** | Fase 1A | Extraído de `content.rs`: `TempFileCleanupGuard`, `HashingAsyncReader`, `renameat2`/`renamex_np`/`MoveFileExW`, guarda de diretórios protegidos e `fsync` da pasta pai **propagando erro** |
| `src-tauri/src/modules/vault/encryption.rs` & `access_control.rs` | Existentes | Fase 1A → 2 | **Preservar os 4 rótulos HKDF atuais** (`DEVOS/{WALLETS,IDENTITY,SSI,BACKUP}/V2`); adicionar `DEVOS/STORAGE_WRAP/V2`, `SMK`, `DEVOS/STORAGE_DATA/V2`, `DEVOS/STORAGE_DB/V2`, **`SmkRecoveryEnvelope`** próprio (Fase 2), espelho `storage-header.bak.json` e suporte de consulta de `epoch` sem bloquear `lock()` |
| `src-tauri/src/storage/storage_database.rs` & `storage_migrations.rs` | **Novos** | Fase 1A | Conexão SQLCipher (`WAL`, `FK ON`, `synchronous=FULL`, `busy_timeout=5000`), validação 3 pragmas (`integrity_check`, `cipher_integrity_check`, `foreign_key_check`) e migrações das 15 tabelas + índices |
| `src-tauri/src/modules/storage_manager/{mod,models,journal,job_queue,custody}.rs` | **Novos** | Fase 1A → 3 | Modelos, journal, fila Tokio (`epoch` + `CancellationToken` verificado entre blocos de 1 MiB, nunca segurando `VaultOperationGuard`), `pending_deletions`, cópia verificada, auto-reparo, lixeira e quarentena |
| `src-tauri/src/modules/storage_manager/local_backup.rs` | **Novo** | Fase 1A → 2 | Backups rotativos `auto` (após importação, mutações relevantes e cifragem em lote), `pre_adopt`, **`pre_restore`**, manifesto externo `db/backups/backup-manifest.json`, `.dvbackup` (usando AEAD dedicado `<= 64 MiB`, não `VaultCrypto::encrypt_with_aead`) e `restore_from_local_backup_native` |
| `src-tauri/src/modules/storage_manager/scanner.rs` | **Novo** | Fase 1B | Descoberta via `dirs`, blocklist SO + diretórios internos do DevOS/`~/.ipfs`, detecção OneDrive/Dropbox/iCloud, ignora symlinks/junções NTFS e placeholders OneDrive |
| `src-tauri/src/modules/storage_manager/stream_crypto.rs` | **Novo** | Fase 2 | `.devosenc` v1 (`aead::stream`), helper AEAD direto para payloads grandes (`64 MiB` `.dvbackup` / `128 MiB` snapshot, sem passar pelo teto de 16 MiB de `VaultCrypto`), validação 100% por decifragem + `plaintext_sha256` → **backup `auto` do lote + manifesto externo** → só então apaga `managed/` |
| `src-tauri/src/modules/storage_manager/preview_protocol.rs` | **Novo** | Fase 2 | Gerenciador próprio de preview em streaming via `register_asynchronous_uri_scheme_protocol` (`spawn_blocking` por chunk) para `devos-preview://` / `http://devos-preview.localhost` com HTTP `Range` (`206`), `OPTIONS` preflight, headers CORS estritos à origem da WebView (`pdfjs-dist` `fetch`), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` e allowlist por *magic bytes* |
| `src-tauri/src/modules/storage_manager/{catalog_sync,restore_session}.rs` | **Novos** | Fase 2 → 4 | Snapshot v1 (`zstd`, AEAD dedicado `<= 128 MiB` comp. / `<= 256 MiB` descomp.), `remote_snapshot_object_refs`, retenção de 3 snapshots, merge seguro em `adopt_remote` (preservando `LOCAL_ONLY`), limites anti-DoS, reconciliação autenticada, rotação por provedor e sessão pré-cofre em RAM |
| `src-tauri/src/modules/storage_manager/providers/{mod,google_drive,ipfs_psa}.rs` | **Novos** | Fase 3 → 4 | Trait `StorageProvider`; Google Drive (`drive.file`); IPFS Pinning Service API (Pinata primeiro, conta do usuário) + download via Kubo/gateway |
| `src-tauri/src/modules/storage_manager/volumes.rs` | **Novo** | Fase 5 | Volume/HD externo só para blobs (`ONLINE` ↔ `OFFLINE_VOLUME`, trava FAT32 4 GB, realocação retomável) |
| `src-tauri/src/tests/storage_*_tests.rs`, `security_tests.rs` & `ipfs_integration_tests.rs` | Existentes + **Novos** | Etapa 0 → 5 | Testes da correção urgente (cofre/`-wal`/`-shm`/`real_estate.sqlite`/`~/.ipfs`/caminhos indiretos/cofre bloqueado), round-trip `VACUUM INTO` sob SQLCipher, exclusão de `node-storage` no Cockpit, preservação da `SMK` em `restore_vault_backup_native` (inclusive pós-rotação de senha), `adopt_remote` preservando `LOCAL_ONLY`, `pre_restore`, `.dvbackup`, `devos-preview://` (CORS + Range 206) e todos os aceites de fase |

---

## 4. Modelo de Ameaças e Limites Declarados

| Ameaça | Resposta Arquitetural | Limite Declarado |
| :--- | :--- | :--- |
| Publicação acidental do cofre, cadastro ou chave privada do Kubo via IPFS | **Etapa 0:** bloqueio canonicalizado (*case-insensitive* Win/macOS) de `devos`, `br.aspp.devos.node`, `br.aspp.devos.cockpit` (em `data_dir`, `data_local_dir` e `config_dir`), `~/.ipfs` e `$IPFS_PATH` + exigência de `VaultSession` desbloqueado + seletor nativo + confirmação explícita | **Dois limites residuais declarados:** (1) um backup do cofre (`.devosvault`) exportado para outra pasta (ex.: `Downloads`) ainda pode ser escolhido pelo usuário — embora cifrado, carrega `wrapped_dek` permitindo ataque offline à senha mestre; (2) um *hardlink* criado fora das pastas bloqueadas aponta para o mesmo arquivo e pode contornar comparação de caminhos |
| Provedor (Drive/IPFS) lê arquivos | Cifragem local (`.devosenc` v1) e nomes opacos | Tamanho dos blobs e horários de envio continuam visíveis |
| Recovery Key do Storage comprometer Carteiras ou DIDs | Snapshots e `.dvbackup` embrulham **apenas a `SMK`** via `SmkRecoveryEnvelope` — nunca a `DEK` | Carteiras e DIDs permanecem isolados sob a `DEK` em `devos_vault.sqlite` |
| Ataque offline à Senha Mestre via IPFS | Snapshots remotos **nunca** incluem envelope da Senha Mestre nem `DEK` (somente `SmkRecoveryEnvelope` de 256 bits de entropia) | Se o PC morrer e a Recovery Key for perdida, lembrar a Senha Mestre **não** recupera o backup remoto |
| Cabeçalho de snapshot malicioso / *zip bomb* | Tratar cabeçalho como **não confiável** até autenticação AEAD; limites rígidos: cabeçalho `<= 64 KiB`, payload comprimido `<= 128 MiB`, **payload descomprimido `<= 256 MiB`** e `SmkRecoveryEnvelope::validate_and_decode` antes de derivar chave | Detecta e rejeita; não repara snapshot corrompido |
| Ataque de *rollback* pelo provedor | Em máquina já sincronizada, `last_synced_snapshot_seq` bloqueia versão antiga | **Limite declarado:** em máquina limpa sem histórico local, um provedor malicioso pode servir snapshot antigo válido; mitigado exibindo `snapshot_seq` e `created_utc` ao usuário |
| Adulteração, truncamento ou reordenação | AEAD modo STREAM (`EncryptorBE32`/`DecryptorBE32`) + `SHA-256(cabeçalho)` como AAD | Detecta e rejeita; não repara dados corrompidos |
| Acesso ao disco com cofre bloqueado (cifrados + catálogo) | `storage.sqlite` cifrado com **SQLCipher** (`storage_db_key` derivada da `SMK`) + blobs `.devosenc` + bloqueio automático por inatividade (15 min) + chaves zeradas pós-join | Painel, scanner, fila, IPFS e reconciliação só operam com cofre desbloqueado |
| Acesso ao disco para arquivos **`PLAIN_MANAGED`** | Sem proteção em disco até o usuário acionar "Proteger/Criptografar" | **Limite declarado:** arquivos em `PLAIN_MANAGED` (`store/managed/`) continuam **legíveis no disco mesmo com o cofre bloqueado** |
| Exposição das 24 palavras na WebView | Fluxo de exibição única durante geração/confirmação *(decisão #33)* | **Limite declarado na v1:** as 24 palavras trafegam pela WebView durante exibição/confirmação; assume-se WebView não comprometida nesse momento |
| Falsificação de eventos `storage://*` pela WebView | ACL Tauri v2 concede **apenas** `core:event:allow-listen` e `core:event:allow-unlisten` (nunca `allow-emit` nem `default`) | WebView só pode escutar eventos emitidos pelo backend Rust |
| Vazamento de PII em logs (LGPD) | Logs técnicos nunca gravam nomes de arquivo, caminhos pessoais, tokens, senhas ou palavras *(decisão #35)* | Depende de revisão jurídica externa dos termos/avisos de nuvem e IPFS (ver Seção 13.3) |
| Vazamento da Recovery Key antiga + snapshot antigo | Na v1, rotação da Recovery Key re-embrulha a mesma `SMK` sem re-cifrar blobs | **Limite declarado:** rotacionar a Recovery Key protege contra perda do kit antigo, **mas NÃO revoga quem já possua a Recovery Key antiga + um snapshot antigo** (snapshots `RETAINED` também abrem com ela até expirarem). Revogação real exige rotacionar a própria `SMK` e re-embrulhar `FEKs` (evolução v2) |
| Revogação após exclusão no IPFS | `FEK` nunca vai no blob; `DELETE` (Drive) / `UNPIN` (IPFS) após expiração de snapshots retidos | **Sem garantia no IPFS:** despinar não apaga cópias feitas por terceiros |
| Corrupção do `storage.sqlite` ou manifesto externo | Backups locais `auto`/`pre_adopt`/`pre_restore` validados com 3 pragmas + `storage-header.bak.json` + `.dvbackup`; se `backup-manifest.json` faltar ou corromper, GC opera *fail-closed* | Falha física do disco interno sem `.dvbackup` externo ou provedor remoto causa perda dos dados locais |
| Preview malicioso atingir IPC Tauri | Allowlist por *magic bytes*, protocolo assíncrono `devos-preview://` (`http://devos-preview.localhost` no Windows) sem scripts (`img-src`/`media-src`/`connect-src` nas 3 configs + CORS restrito à origem da WebView + `CSP: default-src 'none'; sandbox`), bloqueio de HTML/SVG ativos + `frame-src: 'none'` / `object-src: 'none'` | Tipos fora da allowlist só abrem via exportação explícita |
| Queda de energia / processo morto | `operation_journal` + `.partial` + `fsync` + reconciliação no primeiro login | Depende de o disco/SO honrar `fsync` |
| Malware com o cofre aberto / Resíduo SSD | Fora do escopo | `DEK`/`SMK` em RAM ficam expostos ao processo do usuário; remoção lógica não apaga células flash |

---

## 5. Hierarquia de Chaves Isolada (`DEK` vs. `SMK`), Derivação Exata, Logout e Restauração do Cofre

### 5.1 Diagrama de Derivação (Preservando 100% dos Rótulos HKDF Existentes)

```text
Senha Mestre ──Argon2idV2Profile1──▶ KEK_pwd ──AES-256-GCM (WrappedDekEnvelope)──▶ DEK (256 bits, RAM)
                                                                                     │
   ┌── HKDF-SHA256(salt=0^32, info="DEVOS/WALLETS/V2")      ──▶ wallets_key        (JÁ EXISTE — ISOLADA)
   ├── HKDF-SHA256(salt=0^32, info="DEVOS/IDENTITY/V2")     ──▶ identity_key       (JÁ EXISTE — ISOLADA)
   ├── HKDF-SHA256(salt=0^32, info="DEVOS/SSI/V2")          ──▶ ssi_key            (JÁ EXISTE — ISOLADA)
   ├── HKDF-SHA256(salt=0^32, info="DEVOS/BACKUP/V2")       ──▶ backup_key         (JÁ EXISTE — ISOLADA)
   └── HKDF-SHA256(salt=0^32, info="DEVOS/STORAGE_WRAP/V2") ──▶ storage_wrap_key ──embrulha──▶ SMK (256b CSPRNG)
                                                                                                 ▲
Storage Recovery Key (24 palavras BIP-39 → entropia 256b)                                        │
   └── HKDF-SHA256(salt=recovery_salt_32b, info="DEVOS/STORAGE_RECOVERY_KEK/V1") ──▶ KEK_rec ────┘
                                                                                      (SmkRecoveryEnvelope)
                                                                                                 │
   ┌── HKDF-SHA256(salt=0^32, info="DEVOS/STORAGE_DATA/V2") ──▶ storage_key    (FEKs, snapshot, tokens, .dvbackup)
   └── HKDF-SHA256(salt=0^32, info="DEVOS/STORAGE_DB/V2")   ──▶ storage_db_key (SQLCipher PRAGMA key)

storage_key ──AES-256-GCM + AAD(0x11 || object_id)──▶ FEK (256b CSPRNG, única por content_object)
```

### 5.2 Especificação Binária Exata dos Envelopes e AADs (Anti-Ambiguidade)

Todos os novos AADs estendem o prefixo canônico existente em `src-tauri/src/modules/vault/encryption.rs:194-269` (`MAGIC = *b"DEV0"` + `FORMAT_VERSION = 2u16 BE` + `domain_tag: u8` + campos com prefixo de comprimento `u16 BE`, usando tags novas `0x10`, `0x11`, `0x12` sem colidir com `0x01..0x07`):

1. **`SmkRecoveryEnvelope` (tipo próprio — NÃO usa `KdfProfile::validate_and_decode`):**
   - **Derivação a partir das 24 palavras BIP-39:** validar checksum BIP-39 via `bip39::Mnemonic::parse_in_normalized(Language::English, ...)` e extrair a **entropia bruta de 32 bytes (`to_entropy()`)** em `Zeroizing<[u8; 32]>` (256 bits de entropia criptográfica, sem depender de passphrase BIP-39 nem Argon2id). Derivar `KEK_rec = HKDF-SHA256(ikm = entropy_32b, salt = recovery_salt_32b, info = b"DEVOS/STORAGE_RECOVERY_KEK/V1")`.
   - **Estrutura JSON:**
     ```json
     {
       "version": 1,
       "kdf": "HKDF-SHA256-BIP39-ENTROPY-V1",
       "salt_hex": "<64 hex / 32 bytes aleatórios CSPRNG>",
       "cipher": "AES-256-GCM",
       "nonce_hex": "<24 hex / 12 bytes aleatórios CSPRNG>",
       "wrapped_smk_hex": "<96 hex / 48 bytes = 32B SMK + 16B tag GCM>"
     }
     ```
   - **AAD canônico:** `b"DEV0" || 2u16 BE || 0x10 || len_u16_be(vault_id) || vault_id_utf8 || recovery_salt_32b`.
   - **Validador dedicado `SmkRecoveryEnvelope::validate_and_decode`:** valida `version == 1`, `kdf`, `cipher`, comprimentos hex exatos e decodifica `salt`, `nonce` e `wrapped_smk` **antes** de derivar qualquer chave.
2. **`wrapped_smk_by_dek` (em `storage_vault_header`):**
   - Usa `AeadEnvelope` (`AES-256-GCM`, chave `storage_wrap_key`, nonce 12B CSPRNG, payload 32B `SMK`).
   - **AAD canônico:** `b"DEV0" || 2u16 BE || 0x12 || len_u16_be(vault_id) || vault_id_utf8`.
3. **`wrapped_fek_aead` (em `content_objects`):**
   - Usa `AeadEnvelope` (`AES-256-GCM`, chave `storage_key`, nonce 12B CSPRNG, payload 32B `FEK`).
   - **AAD canônico:** `b"DEV0" || 2u16 BE || 0x11 || len_u16_be(object_id) || object_id_utf8`.

### 5.3 Esquema de `storage_vault_header` e Preservação da `SMK` em `restore_vault_backup_native` (Fase 1A)

- **Tabela `storage_vault_header` em `devos_vault.sqlite` (migração v6 na Fase 1A — logo após a Migração 5 `pii_envelope` em `migrations.rs:156-165`):**
  `id INTEGER PRIMARY KEY CHECK(id = 1)`, `vault_id TEXT NOT NULL`, `wrapped_smk_by_dek TEXT NOT NULL`, `smk_recovery_envelope TEXT NULL`, `pending_smk_recovery_envelope TEXT NULL`, `recovery_confirmed INTEGER NOT NULL DEFAULT 0`, `created_utc TEXT NOT NULL`, `updated_utc TEXT NOT NULL`.
- **Origem de `vault_id`:** como `vault_header_v2` (`migrations.rs:103-108`) **não possui coluna `vault_id`**, `storage_vault_header.vault_id` é um **`Uuid::new_v4()` exclusivo** gerado na primeira inicialização do Storage daquele cofre (e preservado em espelhos, backups e snapshots).
- **Espelho atômico externo:** `<devos-data>/db/storage-header.bak.json` replica exatamente os mesmos campos envelopados.
- **REGRA CRÍTICA — Preservação da `SMK` em `restore_vault_backup_native` (Fase 1A, com teste obrigatório inclusive pós-rotação de senha):**
  Como `restore_vault_backup_inner` (`src-tauri/src/commands/vault_commands.rs:791-867`) substitui o `devos_vault.sqlite` inteiro (podendo restaurar um backup anterior ao Storage, com outra `DEK`/`SMK`, ou tirado com uma senha mestre anterior antes de `rotate_vault_password`):
  1. `restore_vault_backup_native` aceita `{ masterPassword: string, backupPassword?: string }` (usando `backupPassword ?? masterPassword` ao decifrar o backup) e valida imediatamente a presença do sidecar `.manifest.json` par do arquivo escolhido (extensão padronizada `.devosvault` no diálogo nativo).
  2. Antes de chamar `session.lock()`, autenticar `masterPassword` contra o `devos_vault.sqlite` ativo e consultar se há linha em `storage_vault_header`.
  3. Se existir: abrir a `SMK` atual usando a `DEK` atual (derivando `storage_wrap_key_old` a partir de `masterPassword`).
  4. Modificar `verify_and_decrypt_staged_backup_v3` (`vault_commands.rs:177-320`) para retornar `(Zeroizing<Vec<u8>>, Zeroizing<[u8; 32]>)` (bytes decifrados do SQLite e `source_dek` aberta com `backupPassword ?? masterPassword`).
  5. Re-embrulhar a `SMK` atual com `storage_wrap_key_new = HKDF(source_dek, "DEVOS/STORAGE_WRAP/V2")` e gravar/atualizar `storage_vault_header` (garantindo a migração v6 na cópia `staged_sqlite` se o backup for pré-Storage) preservando `vault_id`, `smk_recovery_envelope`, `pending_smk_recovery_envelope` e `recovery_confirmed`.
  6. Executar `integrity_check` na `staged_sqlite` e só então realizar `session.lock()` + `db.restore_from_staged(&staged_sqlite)` e atualizar `storage-header.bak.json`.
  7. **Falha fechada:** se qualquer passo 1–5 falhar (incluindo senha do backup incorreta ou sidecar `.manifest.json` ausente), abortar e remover `staged_sqlite`, mantendo o `devos_vault.sqlite` e o Storage atuais 100% intactos.

### 5.4 Logout, Bloqueio Automático por Inatividade e Compatibilidade com `VaultSession::lock()`

- **Bloqueio automático por inatividade (novo — entrega obrigatória da Fase 1A):** padrão **15 minutos**, configurável pelo usuário *(decisão #42)*; dispara a mesma rotina única de bloqueio que o logout manual.
- **Prevenção de deadlock em `VaultSession::lock()`:** como `VaultSession::lock()` (`access_control.rs:300-347`) bloqueia em `drain_cvar` esperando `active_operations == 0`, os workers de `job_queue.rs` **jamais podem segurar `VaultOperationGuard` ou executar I/O dentro de `with_dek_for_epoch`**. Em vez disso:
  - Ao desbloquear, a `StorageSession` (estrutura dedicada gerenciada pelo Tauri) guarda `smk: Zeroizing<[u8; 32]>`, `storage_key: Zeroizing<[u8; 32]>`, `storage_db_key: Zeroizing<[u8; 32]>`, o `vault_epoch: u64` da sessão e um `CancellationToken`.
  - Cada worker da fila verifica `cancel_token.is_cancelled()` e `session.current_epoch() == job_epoch` **entre cada bloco de 1 MiB** (latência de parada < 50 ms).
- **Ordem obrigatória no Logout e no Bloqueio Automático:**
  1. Cancelar `CancellationToken` da fila e **aguardar (`await`/join) que todos os workers parem entre blocos**, gravando jobs ativos/enfileirados como `AWAITING_UNLOCK`;
  2. Confirmar (`COMMIT`) `jobs`, `pending_deletions` e `operation_journal` no `storage.sqlite`;
  3. Fechar a conexão SQLCipher do `storage.sqlite` de forma limpa;
  4. Zerar (`zeroize`) `SMK`, `storage_key`, `storage_db_key` e tokens em RAM na `StorageSession`;
  5. Chamar `VaultSession::lock()` (que drena operações curtas, zera `DEK`, avança `epoch` e purga `GLOBAL_CREATION_STORE`) e emitir `storage://vault-locked`.

### 5.5 Rotação da Storage Recovery Key (2 Etapas por Provedor)
1. `vault_begin_recovery_key_rotation` gera frase candidata (24 palavras BIP-39) e persiste `pending_smk_recovery_envelope` + linhas em `key_rotation_state` (**sem substituir** a ativa).
2. `vault_confirm_recovery_key_rotation` valida palavras escolhidas e acompanha estado por provedor habilitado (`PENDING` | `CONFIRMED` | `FAILED`):
   - Sem provedor conectado → promove imediatamente e atualiza `storage-header.bak.json`.
   - Com 1+ provedores conectados → publica novo snapshot com o novo `SmkRecoveryEnvelope` em cada provedor. **A Recovery Key antiga permanece ativa até TODOS os provedores habilitados confirmarem.**
   - Interrompida por queda/logout/sem rede → retomada no próximo login via `key_rotation_state`.
   - Sucesso parcial → `ROTATION_SYNC_PENDING` oferecendo *Repetir* ou *Desconectar provedor indisponível*.
   - `vault_cancel_recovery_key_rotation` descarta a candidata preservando a ativa.

---

## 6. Formatos Binários: `.devosenc` v1, Snapshot v1 e Pacote `.dvbackup`

### 6.1 `.devosenc` v1
- **Dependência (Fase 2):** `aes-gcm = { version = "0.10", features = ["stream"] }`.
- **Cabeçalho binário:** `magic ("DVOS")` · `format_version (u16 = 1)` · `cipher_id (AES-256-GCM-STREAM-BE32)` · `chunk_size (1 MiB)` · `object_id (UUID 16B)` · `nonce_prefix (7B)`.
- **Cifragem:** `aead::stream::EncryptorBE32`/`DecryptorBE32`, usando `SHA-256(cabeçalho)` como **AAD** em todos os blocos.
- **Regras:** `FEK` e `nonce_prefix` novos a cada cifragem (inclusive retomadas); `FEK` nunca vai no cabeçalho; cabeçalhos fora de limites rejeitados antes de alocar memória; exportação grava `.partial`, valida até o último bloco e renomeia depois.

### 6.2 Snapshot Cifrado do Catálogo (v1)
- **Cabeçalho em claro (NÃO CONFIÁVEL até autenticação AEAD do payload):**
  - `magic ("DVSS")` · `snapshot_version (u16 = 1)` · `vault_id (UUID)` · **`snapshot_id (UUID v4)`** · **`parent_snapshot_id (Option<UUID v4>)`** · `snapshot_seq (u64 monotônico)` · `created_utc` · **`smk_recovery_envelope` (`SmkRecoveryEnvelope` — apenas Recovery Key → SMK)** · `payload_cipher (AES-256-GCM)` · `compression (zstd)` · **`payload_nonce (12 bytes)`**.
  - **Limites anti-DoS:** cabeçalho `<= 64 KiB`, payload comprimido `<= 128 MiB`, **payload descomprimido `<= 256 MiB` (anti-*zip bomb*)**, `snapshot_version == 1`, allowlist de `payload_cipher` e **`SmkRecoveryEnvelope::validate_and_decode`** antes de derivar chave. Acima do limite → `SNAPSHOT_TOO_LARGE` orientando `storage_delete_old_versions`.
- **Escopo exato do Payload & Regra AEAD (evitando teto de 16 MiB):**
  - Comprimido (`zstd`) e cifrado com `storage_key` + `payload_nonce` + `AAD = SHA-256(cabeçalho)` **usando helper AEAD dedicado em `storage_manager/stream_crypto.rs` (`Aes256Gcm` direto com teto explícito de `128 MiB` comprimido)**. **NUNCA** passar o payload do snapshot por `VaultCrypto::encrypt_with_aead` / `decrypt_with_aead`, pois `encryption.rs:32` impõe `MAX_PLAINTEXT_BYTES = 16 MiB` (reservado a envelopes curtos como `wrapped_smk_by_dek`, `wrapped_fek_aead` e `config_json_encrypted`).
  - Contém exatamente **6 tabelas sincronizadas** (`vault_folders`, `vault_files`, `file_versions`, `content_objects`, `sync_replicas`, `public_publications`), **filtradas apenas aos itens sincronizados ou em fila de sincronia** (`LOCAL_ONLY` nunca entra no snapshot remoto).
- **Checagem pré-envio, Conflito, Merge em `adopt_remote` e Reconciliação Autenticada (Fase 3):**
  1. Antes de cada envio, baixar e **autenticar via AEAD** os snapshots presentes no provedor antes de escolher o atual (`maior snapshot_seq`; empate de `snapshot_seq` com `snapshot_id` distintos dispara `CONFLICT`).
  2. Em **`adopt_remote`**: **NUNCA substituir cegamente as tabelas inteiras** — fazer ***merge* determinístico que preserva todas as linhas `LOCAL_ONLY`** (suas `vault_folders`, `vault_files`, `file_versions` e `content_objects` exclusivamente locais), aplicando as atualizações remotas apenas aos itens sincronizados e gravando antes um backup `pre_adopt` no `backup-manifest.json`.
  3. Em **`publish_local`**: novo snapshot usa **`new_snapshot_seq = max(local_seq, remote_seq) + 1`** com `parent_snapshot_id = remote_snapshot_id`, sem apagar blobs remotos desconhecidos.
  4. Se Google Drive e IPFS divergirem entre si em `snapshot_id` (Fase 4), sinalizar `CONFLICT` por provedor apresentando ambos os candidatos.
  5. Antes de subir o novo snapshot, gravar `pending_snapshot_id`, `pending_snapshot_seq` e `provider` em `operation_journal`. No login após queda, autenticar via AEAD: se `remote.snapshot_id == journal.pending_snapshot_id`, promove sem falso conflito.
- **Política de Retenção:** manter os **3 snapshots confirmados mais recentes** (`1 ACTIVE` + `2 RETAINED`) em `remote_snapshots` + `remote_snapshot_object_refs`. Ao confirmar o 4º, o mais antigo passa a `EXPIRED_PENDING_DELETE` → `pending_deletions`.

### 6.3 Pacote de Backup Local Exportado (`.dvbackup` — Fase 2)
Gerado por `storage_export_local_vault_backup_native` (diálogo salvar no Rust) e restaurado em máquina limpa por `restore_from_local_backup_native`:
- **Contêiner:** arquivo **TAR PAX (POSIX.1-2001) não-comprimido** (suporta arquivos até 20 GB+, acima do limite de 8 GiB do `ustar`) com entradas na ordem estrita:
  1. **`header.json` (em claro, NÃO CONFIÁVEL até autenticar `manifest.enc`):** `magic ("DVBK")`, `format_version (u16 = 1)`, `vault_id`, `created_utc`, **`smk_recovery_envelope` (`SmkRecoveryEnvelope`, legível antes do manifesto)** e **`manifest_nonce` (12 bytes)**.
  2. **`manifest.enc` (cifrado com `storage_key` + `manifest_nonce` + `AAD = SHA-256(header.json)` via helper `Aes256Gcm` dedicado com teto de `64 MiB` — sem usar `VaultCrypto::encrypt_with_aead` de `16 MiB`):** JSON autenticado contendo `db_sha256`, `db_size_bytes` e lista `{ object_id, ciphertext_sha256, ciphertext_size_bytes }`.
  3. **`storage.sqlite`:** cópia consistente SQLCipher validada com `integrity_check`, `cipher_integrity_check` e `foreign_key_check`.
  4. **`blobs/<object_id>.devosenc`:** todos os objetos `ENCRYPTED` sob custódia. Itens `PLAIN_MANAGED` não são exportados em texto claro (aviso oferecendo cifrar antes ou exportar apenas os cifrados).
- **Limites anti-DoS e validação na importação:**
  - `header.json <= 64 KiB`, `manifest.enc <= 64 MiB`, máx. `500_000` entradas no TAR; verificar espaço livre (`total_bytes_manifesto + 512 MiB`) antes de extrair e `SmkRecoveryEnvelope::validate_and_decode` antes de derivar chave.
  - Permitir apenas `EntryType::Regular` (+ cabeçalhos PAX); **rejeitar** symlinks, hardlinks, entradas duplicadas, caminhos absolutos, `..` e qualquer nome fora de `^(header\.json|manifest\.enc|storage\.sqlite|blobs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.devosenc)$`.
- **Consistência na exportação:** pausar e drenar `job_queue` antes de gerar `.dvbackup.partial` + `fsync` + `rename`.

---

## 7. Modelo de Dados (`storage.sqlite`), Manifesto Externo de Backups e Coleta de Lixo

- **Localização e motor:** sempre no **disco interno** (inicializado apenas quando `!is_cockpit`), cifrado via **SQLCipher** (`rusqlite` com `features = ["bundled-sqlcipher-vendored-openssl", "backup"]`) com `storage_db_key = HKDF(SMK, "DEVOS/STORAGE_DB/V2")` (Fase 1A). Pragmas: `WAL`, `foreign_keys = ON`, `synchronous = FULL`, `busy_timeout = 5000`.
- **Validação no Saneamento:** compilar e testar SQLCipher no CI Linux e Windows (checando Perl) confirmando que `devos_vault.sqlite` (Node — **incluindo round-trip `export_vault_backup_inner` / `VACUUM INTO ?1` + `restore_vault_backup_inner`**) e `real_estate.sqlite` (Cockpit) abrem e funcionam sem regressão binária. *Plano B formal:* colunas sensíveis cifradas com AEAD (`storage_key`).

### 7.1 Tabelas, Chaves Primárias, Estrangeiras e Índices

| Tabela | Chave Primária (PK) | Colunas Principais e Chaves Estrangeiras (FK) / Restrições |
| :--- | :--- | :--- |
| `volumes` | `id` | `label`, `root_path` (`UNIQUE`), `fs_type`, `max_file_bytes`, `state` (`ONLINE`/`OFFLINE_VOLUME`) *(sempre semeado com volume `'internal'` na inicialização e antes de qualquer restauração remota)* |
| `watched_roots` | `id` | `os_path` (`UNIQUE`), `cloud_sync_vendor` (`none`/`onedrive`/`dropbox`/`icloud`/`unknown`), `last_scan_utc` |
| `vault_folders` | `id` | `parent_id` (`FK → vault_folders(id) ON DELETE RESTRICT`), `name`, `system_category`, `is_favorited`, `created_utc` |
| `content_objects` | `object_id` | `plaintext_sha256`, `plaintext_size_bytes`, `ciphertext_sha256`, `ciphertext_size_bytes`, `format_version`, `wrapped_fek_aead`, `volume_id` (`FK → volumes(id) ON DELETE RESTRICT`), `blob_rel_path`, `local_state`, `protection_state` |
| `vault_files` | `file_id` | `folder_id` (`FK → vault_folders(id) ON DELETE RESTRICT`), `display_name`, `extension`, `mime_type`, `category`, `original_source_path`, `is_favorited`, `catalog_state` (`ACTIVE`/`TRASHED`), `trashed_utc`, `created_utc`, `updated_utc` |
| `file_versions` | `(file_id, version_number)` | `file_id` (`FK → vault_files(file_id) ON DELETE CASCADE`), `object_id` (`FK → content_objects(object_id) ON DELETE RESTRICT`), `created_utc` |
| `sync_replicas` | `(object_id, provider)` | `object_id` (`FK → content_objects(object_id) ON DELETE RESTRICT`), `provider` (`FK → provider_configs(provider) ON DELETE RESTRICT`), `remote_ref`, `cid_canonical_v1` (indexado), `replica_state`, `verified_ciphertext_sha256`, `last_verified_utc`, `last_error` |
| `remote_snapshots` | `(snapshot_id, provider)` | `parent_snapshot_id`, `snapshot_seq`, `provider` (`FK → provider_configs(provider) ON DELETE RESTRICT`), `remote_ref`, `cid_canonical_v1` (indexado), `retention_state` (`ACTIVE`/`RETAINED`/`EXPIRED_PENDING_DELETE`/`DELETED`), `created_utc` |
| `remote_snapshot_object_refs` | `(snapshot_id, provider, object_id)` | `(snapshot_id, provider)` (`FK → remote_snapshots ON DELETE CASCADE`), `object_id` (`FK → content_objects(object_id) ON DELETE RESTRICT`) |
| `public_publications` | `pub_id` | `display_name` (`name`), `cid`, `repo_context` (`NOT NULL DEFAULT 'shared_or_external'`), `pin_type` (`NOT NULL DEFAULT 'recursive'`), `plaintext_sha256`, `size_bytes`, `origin` (`devos_upload`/`legacy_managed_pins`/`user_publish`), `published_utc` *(preserva integralmente a chave real de `managed-pins.json`: `CREATE UNIQUE INDEX idx_public_pub_dedup ON public_publications(cid, repo_context)`)* |
| `provider_configs` | `provider` | `CHECK(provider IN ('google_drive', 'ipfs_psa'))`, `enabled` (`0`/`1` — *soft-disable* compatível com `RESTRICT`), `remote_deletions_suspended` (`0`/`1`), `config_json_encrypted`, `last_synced_snapshot_id`, `last_synced_snapshot_seq`, `account_hint` |
| `key_rotation_state` | `(rotation_id, provider)` | `provider` (`FK → provider_configs(provider) ON DELETE CASCADE`), `status` (`PENDING`/`CONFIRMED`/`FAILED`), `new_snapshot_id`, `updated_utc` |
| `pending_deletions` | `del_id` | `object_id`, `snapshot_id_target`, `provider` (`FK → provider_configs(provider) ON DELETE RESTRICT`), `remote_ref`, `snapshot_id_required`, `state` (`WAITING_SNAPSHOT`/`WAITING_RETENTION_EXPIRY`/`READY`/`IN_PROGRESS`/`RETRY_WAIT`/`DONE`), `attempts`, `last_error`, `created_utc` |
| `jobs` | `job_id` | `job_type`, `target_id`, `payload_json`, `state`, `progress_bytes`, `total_bytes`, `attempts`, `last_error`, `created_utc` (índice `(state, created_utc)`) |
| `operation_journal` | `op_id` | `op_type`, `step`, `source_path`, `temp_path`, `target_path`, `object_id`, `pending_snapshot_id`, `pending_snapshot_seq`, `provider`, `expected_sha256`, `started_utc` |

### 7.2 Manifesto Externo de Backups Locais (`backup-manifest.json`), Gatilhos de Backup e Coleta de Lixo

- **Arquivo externo autoritativo:** `<devos-data>/db/backups/backup-manifest.json`, gravado atomicamente (`temp` + `fsync` + `rename` + `fsync` pasta) contendo, para **TODOS** os backups locais (`kind: "auto" | "pre_adopt" | "pre_restore"`):
  `{ backupId, kind, filePath, sha256, snapshotId?, createdUtc, expiresUtc, referencedObjectIds: string[] }` (apenas UUIDs opacos, sem nomes de arquivo).
- **Gatilhos obrigatórios de backup automático SQLCipher (via Online Backup API da feature `rusqlite/backup` + validação dos 3 pragmas):**
  1. **Fase 1A+ — Após cada lote de importação verificada e após mutações relevantes de catálogo** (exclusão permanente, poda de versões, migração `managed-pins.json`), garantindo proteção real para arquivos `PLAIN_MANAGED` já na Fase 1A;
  2. **Fase 2+ — Ao final de cada lote de cifragem (`PLAIN_MANAGED → ENCRYPTED`)**, imediatamente após o `COMMIT` das novas FEKs do lote e **ANTES** de apagar os respectivos arquivos em `managed/`;
  3. **Antes de restaurar um backup local antigo (`storage_restore_local_catalog_backup`):** cria obrigatoriamente um backup **`pre_restore`** retido (mínimo 30 dias), garantindo que arquivos importados após o backup restaurado não tenham seus blobs apagados pela rotação de 20 gerações de `auto` e permitindo reconciliação/recuperação posterior dos blobs órfãos em `store/`.
  4. **Antes de `adopt_remote`:** cria backup **`pre_adopt`** retido (mínimo 30 dias).
- **Limites de retenção de backups locais:**
  - `auto`: mínimo **3** e máximo **20** gerações mais recentes (poda excedentes > 20 após atualizar o manifesto).
  - `pre_adopt` e `pre_restore`: mínimo **30 dias** (ou até expiração manual explícita pelo usuário).
- **Suspensão de exclusões remotas pós-restauração local:** ao restaurar qualquer backup local (`storage_restore_local_catalog_backup` ou `.dvbackup`), define `provider_configs.remote_deletions_suspended = 1` para todos os provedores conectados até reconciliação autenticada com os snapshots mais recentes de cada provedor.
- **Regra inviolável da Coleta de Lixo (local e remota):**
  - **Fail-closed:** se `backup-manifest.json` estiver ausente ou corrompido → **GC recusa apagar qualquer blob local** e emite `BACKUP_MANIFEST_CORRUPTED`.
  - **Blob local** só é apagado quando confirmar simultaneamente:
    1. `0` referências em `file_versions` (incluindo `TRASHED`) no `storage.sqlite` ativo; **E**
    2. `0` referências em **todos** os `referencedObjectIds` de `backup-manifest.json` (`auto`, `pre_adopt`, `pre_restore`); **E**
    3. `0` referências em `remote_snapshot_object_refs` com `retention_state IN ('ACTIVE', 'RETAINED')`; **E**
    4. Nenhuma tarefa ativa em `jobs` ou `pending_deletions` que dependa do blob local.
  - **Blob remoto (`pending_deletions`)** só passa de `WAITING_RETENTION_EXPIRY` para **`READY`** quando `remote_deletions_suspended == 0` **E** `remote_snapshot_object_refs` retornar **`0` referências** para `(object_id, provider)` em snapshots `ACTIVE`/`RETAINED`. O usuário pode antecipar via `storage_expire_retained_snapshots`.
- **Migração idempotente de `managed-pins.json` (Fase 1B) & Fallback do Cockpit (`B2`):** no **DevOS Node** (`app.try_state::<StorageDatabase>().is_some()`), backup datado `managed-pins.json.bak-<timestamp>` → quarentena *fail-closed* se JSON corrompido → `INSERT OR IGNORE` preservando `(cid, repo_context)`, `pin_type`, `name` e `origin` via `idx_public_pub_dedup` → aviso de texto claro → `storage.sqlite` (`public_publications`) passa a ser a fonte única no Node. No **DevOS Cockpit** (`StorageDatabase` ausente), `ipfs_list_managed_pins` / `pinning.rs` mantêm leitura/gravação em `managed-pins.json` para não quebrar `InfrastructurePage` (`infrastructure-page.tsx:64,86-94`).

---

## 8. Estados e Transições Completas

### 8.1 Dimensões
- **`local_state`:** `DISCOVERED`, `COPYING`, `VERIFIED`, `LOCKED_RETRY`, `CLOUD_PLACEHOLDER_SKIPPED`, `CORRUPTED`, `MISSING_BLOB`, `FAILED`.
- **`protection_state`:** `PLAIN_MANAGED`, `ENCRYPTING`, `ENCRYPTED`, `AWAITING_UNLOCK`, `FAILED`.
- **`replica_state`:** `LOCAL_ONLY`, `QUEUED`, `UPLOADING`, `SYNCED`, `PINNING`, `PINNED`, `STALE_REMOTE`, `CONFLICT`, `RETRY_WAIT`, `AWAITING_UNLOCK`, `FAILED`.
- **`catalog_state`:** `ACTIVE`, `TRASHED`.
- **`volumes.state`:** `ONLINE`, `OFFLINE_VOLUME`.

### 8.2 Transições e Recuperação

```text
1) IMPORTAÇÃO VERIFICADA EM LOTE (deduplicação + auto-reparo + backup do lote na Fase 1A+)
   DISCOVERED ──(espaço OK)──▶ COPYING (.partial, checa cancel/epoch entre blocos)
      ├─(placeholder OneDrive)──▶ CLOUD_PLACEHOLDER_SKIPPED
      ├─(arquivo travado)───────▶ LOCKED_RETRY ──(backoff / retry)──▶ COPYING  |  (excedeu / cancelar)──▶ FAILED
      ├─(erro I/O / hash)───────▶ FAILED ──(retry)──▶ COPYING  |  (descartar)──▶ removido
      └─(fsync + releitura SHA-256):
           ├─[hash existe E blob VERIFIED, ativo e íntegro]──▶ vincula ao object_id, COMMIT e DESCARTA .partial ──▶ VERIFIED
           ├─[hash existe MAS blob CORRUPTED / MISSING_BLOB]──▶ AUTO-REPARO SEM INVALIDAR BACKUPS:
           │                                                    • se object_id ainda é referenciado em backup-manifest.json ou snapshots RETAINED:
           │                                                      cria NOVO object_id (nova FEK se ENCRYPTED), atualiza file_versions atomicamente
           │                                                      e preserva blob anterior até expirar;
           │                                                    • marca sync_replicas antigas como STALE_REMOTE ──▶ VERIFIED
           ├─[hash existe MAS em pending_deletions]───────────▶ cancela exclusão pendente (ou novo object_id) ──▶ VERIFIED
           └─[hash novo]──────────────────────────────────────▶ rename + fsync pasta + COMMIT ──▶ VERIFIED [PLAIN_MANAGED]
      └─[ao concluir o lote]──▶ 1 BACKUP AUTO SQLCipher (3 pragmas, máx. 20 gerações) + atualizar backup-manifest.json

2) CRIPTOGRAFIA EM LOTE (Fase 2 — 1 backup do lote ANTES de apagar managed/ do lote!)
   PLAIN_MANAGED ──▶ ENCRYPTING (.devosenc.partial, checa cancel/epoch entre blocos de 1 MiB)
      ├─(logout / bloqueio auto)──▶ AWAITING_UNLOCK ──(login)──▶ ENCRYPTING (nova FEK e novo nonce_prefix)
      ├─(erro / sem espaço)───────▶ FAILED (mantém managed/ intacto) ──(retry)──▶ ENCRYPTING
      └─(fsync + decifrar 100% conferindo plaintext_sha256 + rename + COMMIT nova FEK do lote
         + 1 BACKUP AUTO SQLCipher DO LOTE [3 pragmas, máx. 20 gerações] + ATUALIZAR backup-manifest.json
         + SÓ ENTÃO apagar cópias em managed/ daquele lote)──▶ ENCRYPTED

3) SINCRONIA POR PROVEDOR (Fases 3 e 4)
   [se PLAIN_MANAGED] ──▶ executa Transição 2 ──▶ ENCRYPTED
   [ENCRYPTED] LOCAL_ONLY ──(Recovery Key confirmada)──▶ QUEUED ──▶ UPLOADING
      ├─(logout / bloqueio auto)─────────▶ AWAITING_UNLOCK ──(login)──▶ QUEUED
      ├─(sem rede / erro transiente)─────▶ RETRY_WAIT ──(backoff / rede OK)──▶ QUEUED
      ├─(cota cheia / token revogado)────▶ FAILED ──(corrigir + retry)──▶ QUEUED
      ├─(Drive: ciphertext_sha256 OK)────▶ SYNCED
      └─(IPFS: Kubo + POST PSA Pinata)───▶ PINNING ──(PSA confirma pin)──▶ PINNED

4) CONFLITO, INTEGRIDADE E VOLUME EXTERNO
   SYNCED/PINNED ──(checagem pré-envio autenticada detecta divergência ou empate seq)──▶ CONFLICT (leitura)
      ├─(adotar nuvem)────▶ grava backup pre_adopt SQLCipher [3 pragmas] + atualiza backup-manifest.json
      │                     → MERGE do snapshot remoto PRESERVANDO 100% dos itens LOCAL_ONLY ──▶ SYNCED/PINNED
      └─(publicar local)──▶ grava pending_snapshot_id → envia novo snapshot com
                            new_snapshot_seq = max(local, remote) + 1 (parent=remoto)
                            SEM apagar blobs remotos desconhecidos ──▶ SYNCED/PINNED

   SYNCED/PINNED ──(auditoria remota falha)──▶ STALE_REMOTE ──(sync / retry)──▶ QUEUED ──▶ SYNCED/PINNED
   VERIFIED ──(auditoria local: hash inválido / ausente)──▶ CORRUPTED / MISSING_BLOB (restaura de réplica se existir)
   ONLINE ──(volume desconectado)──▶ OFFLINE_VOLUME (nunca apaga réplicas!) ──(reconectado + verify)──▶ ONLINE

5) LIXEIRA E EXCLUSÃO PERMANENTE (DELETE remoto só após expiração de snapshots retidos!)
   ACTIVE ──▶ TRASHED ──(restaurar)──▶ ACTIVE
   TRASHED ──(esvaziar lixeira; confirmOnlyCopy=true se única cópia; aviso de liberação adiada)──▶
      • [CASO A — há 1+ provedores remotos conectados]:
          1. Remover referências em vault_files / file_versions, gravar pending_deletions (WAITING_SNAPSHOT) + backup auto do lote
          2. Gravar pending_snapshot_id no journal e publicar NOVO snapshot (com remote_snapshot_object_refs)
          3. Por provedor que confirmar: linhas em pending_deletions passam para WAITING_RETENTION_EXPIRY
          4. Quando `remote_deletions_suspended == 0` E 0 refs em remote_snapshot_object_refs para snapshots ACTIVE/RETAINED
             (expiração natural ou `storage_expire_retained_snapshots`):
             pending_deletions passa a READY → executa DELETE (Drive) / UNPIN (Kubo+PSA)
          5. Blob local só é apagado quando coleta de lixo (Seção 7.2 + backup-manifest.json) retornar 0 referências
      • [CASO B — NENHUM provedor remoto conectado (modo local)]:
          1. Exigir confirmOnlyCopy=true
          2. Remover referências no SQLite (COMMIT) → coleta de lixo (Seção 7.2) apaga blob local quando 0 referências
```

---

## 9. Sequências Seguras e Restauração em Máquina Limpa (Drive, IPFS e Backup Local)

- **Importar:** espaço livre (`tamanho + margem ≥ 512 MiB`) → journal → `.partial` calculando `SHA-256` → `fsync` → reler conferindo hash + origem inalterada → deduplicação com auto-reparo (Seção 8.2) ou rename + `fsync` pasta + `COMMIT` → **backup `auto` SQLCipher ao fim do lote + `backup-manifest.json`** → fecha journal.
- **Cifrar (`PLAIN_MANAGED → ENCRYPTED`):** espaço livre → journal → `.devosenc.partial` (`aead::stream`, nova FEK/nonce) → `fsync` → **decifrar 100% em stream validando `plaintext_sha256`** → rename + `fsync` pasta → `COMMIT` das novas FEKs do lote → **1 backup `auto` SQLCipher do lote (3 pragmas, máx. 20 gerações) + `backup-manifest.json`** → **SÓ ENTÃO apagar `managed/` daquele lote** → fecha journal.
- **Restaurar Backup Local Antigo (`storage_restore_local_catalog_backup`):** pausar fila → criar obrigatoriamente backup **`pre_restore`** (retido 30 dias em `backup-manifest.json`, protegendo todos os blobs de arquivos importados depois) → restaurar SQLCipher validado → ativar `remote_deletions_suspended = 1` → relatar blobs mais novos existentes em `store/` (protegidos pelo `pre_restore`) oferecendo reconciliação/recuperação.
- **Remover o Original (Fase 3 — ação explícita):** exige `ENCRYPTED` + réplica remota **verificada por download/leitura real conferindo `ciphertext_sha256`** + snapshot confirmado contendo o item + Recovery Key confirmada. Em pasta sincronizada (`OneDrive`, `Dropbox`, `iCloud` ou incerta): **avisar antes de mover** que retirar o arquivo pode propagar exclusão na nuvem antes da checagem final. Quarentena na mesma partição **e sempre FORA de pastas sincronizadas na nuvem** → recalcular `SHA-256` → se divergir, devolver sem sobrescrever; se coincidir, apagar.
- **Preview Seguro (`devos-preview://` / `http://devos-preview.localhost`):** gerenciador próprio em `preview_protocol.rs` registrado via **`register_asynchronous_uri_scheme_protocol`** (com decifragem de chunks em `spawn_blocking` para nunca travar a thread de UI do WebKitGTK/WebView2, sem carregar o arquivo inteiro na RAM, reaproveitando apenas `MonotonicClock` e *guards* RAII). Allowlist por *magic bytes* (imagens raster, PDF `<canvas>` via `pdfjs-dist` sem JS, texto puro `textContent`, áudio/vídeo). **`.html` e `.svg` nunca executam no WebView.**
  - **CSP + CORS obrigatórios para `pdfjs-dist` (`fetch` cross-scheme):** liberar `devos-preview:` e `http://devos-preview.localhost` nas **3 configs** (`tauri.conf.json`, `tauri.node.conf.json`, `tauri.cockpit.conf.json`, em `csp` e `devCsp`) exclusivamente em **`img-src`**, **`media-src`** e **`connect-src`**; **E** responder no handler assíncrono a `OPTIONS` preflight e `GET` (com HTTP `Range` `206`) enviando `Access-Control-Allow-Origin` restrito exatamente à origem da janela do app (`tauri://localhost` / `http://tauri.localhost` em produção ou `http://localhost:8080` em dev — nunca `*`), `Access-Control-Allow-Headers: Range`, `Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges`, `X-Content-Type-Options: nosniff` e `Content-Security-Policy: default-src 'none'; sandbox`.

### Políticas de Conflito de Cofre na Restauração (`targetVaultPolicy` v1 — Preservando Carteiras e DIDs)
- **Coerência com Cofre Singleton (`B3`, v1):** como `devos_vault.sqlite` é singleton e `lib.rs:178-194` + `local_database.rs:195-202` fixam `app_data_dir.join("devos_vault/devos_vault.sqlite")` no boot sem seletor de perfis, `targetVaultPolicy` na v1 é restrito a **`'clean' | 'replace_storage_only'`** *(adiando `'new_profile'` para uma futura v2 multi-perfil, evitando restaurações órfãs inacessíveis pelo app)*.
- **`clean`:** máquina sem `devos_vault.sqlite` nem `storage.sqlite` anterior. Cria nova `DEK` (com `newMasterPassword`) e embrulha a `SMK` restaurada em `storage_vault_header`.
- **`replace_storage_only`:** **NUNCA move nem sobrescreve `devos_vault.sqlite` (carteiras e DIDs permanecem intactos).**
  - *Com cofre local desbloqueado:* salva primeiro o `storage_vault_header` antigo em `<devos-data>/archived-storage-<timestamp>/storage-header-archived.json`, arquiva apenas o Storage (`storage.sqlite`, `db/backups/`, `store/` → `<devos-data>/archived-storage-<timestamp>/`) e re-embrulha a `SMK` restaurada com a `DEK` local existente (atualizando só `storage_vault_header`).
  - *Sem cofre desbloqueado, existindo carteiras ou DIDs em `devos_vault.sqlite`:* **recusa com erro `LOCAL_WALLETS_OR_DIDS_PRESENT`**, orientando o usuário a desbloquear o cofre primeiro e executar `replace_storage_only` (que preserva 100% de `devos_vault.sqlite` e arquiva o Storage anterior).

### Restauração Passo a Passo em Máquina Limpa (Sem Cofre Local)

#### A) Via Backup Local Exportado (`.dvbackup` — Fase 2)
1. Usuário aciona `restore_from_local_backup_native` (diálogo nativo no Rust).
2. Rust valida TAR PAX regular, sem duplicatas, regex estrita e limites anti-DoS em `header.json` (`<= 64 KiB`, não confiável), e aplica `targetVaultPolicy` (`'clean' | 'replace_storage_only'`).
3. Valida **`SmkRecoveryEnvelope::validate_and_decode`** em `header.json` → com as 24 palavras BIP-39 deriva `KEK_rec` (HKDF-SHA256 da entropia) → abre **`SMK`** → deriva `storage_key` e `storage_db_key` → **autentica e decifra `manifest.enc` via helper AEAD dedicado (`AAD = SHA-256(header.json)`)**.
4. Verifica `db_sha256` e `db_size_bytes`, extrai e valida `storage.sqlite` com os 3 pragmas (`integrity_check`, `cipher_integrity_check`, `foreign_key_check`).
5. Extrai `blobs/*.devosenc` (`.partial` + `fsync` + `rename`) conferindo `ciphertext_sha256` e `ciphertext_size_bytes` contra `manifest.enc`; ativa `provider_configs.remote_deletions_suspended = 1` para todos os provedores conectados.
6. Grava `storage_vault_header` + `storage-header.bak.json` e inicializa `backup-manifest.json`.

#### B) Via Google Drive (Fase 3)
1. `restore_begin_google_drive({ consentAccepted: true })` → OAuth `drive.file` (não sensível; tokens **apenas em RAM `Zeroizing`**).
2. `restore_inspect_remote_snapshot({ sessionId })` → lista snapshots no Drive, aplica limites anti-DoS no cabeçalho em claro, seleciona maior `snapshot_seq` (ou candidatos em empate), exibe `vault_id`, `snapshot_seq` e `created_utc` e checa carteiras/DIDs locais.
3. Usuário informa Storage Recovery Key (24 palavras), `newMasterPassword` (se `clean`) e `targetVaultPolicy` (`'clean' | 'replace_storage_only'`), chamando `restore_execute_from_session(...)`:
   - `SmkRecoveryEnvelope::validate_and_decode` → abre **`SMK`** → deriva `storage_key` e `storage_db_key`;
   - Decifra (via helper AEAD dedicado `<= 128 MiB`) e descomprime (`zstd`, `<= 256 MiB`) o payload do snapshot `ACTIVE` com `AAD = SHA-256(cabeçalho)`;
   - Cria/atualiza `storage_vault_header` (arquivando `storage-header-archived.json` se `replace_storage_only`) e cria `storage.sqlite` (SQLCipher);
   - **Pré-popula tabelas pai obrigatórias ANTES das 6 tabelas do snapshot (evitando violação de FK):** insere o volume interno padrão em `volumes` (`id = 'internal'`) e a configuração do provedor (`google_drive`, com token OAuth cifrado por `storage_key`) em `provider_configs`;
   - Popula as **6 tabelas sincronizadas** do snapshot `ACTIVE` com `local_state = MISSING_BLOB`; **baixa e autentica também os até 2 snapshots `RETAINED`, inserindo previamente em `content_objects` (com `local_state = MISSING_BLOB` e `volume_id = 'internal'`) os objetos exclusivos desses snapshots retidos ANTES de inserir linhas em `remote_snapshot_object_refs`**;
   - Zera sessão em RAM e enfileira download + validação (`ciphertext_sha256`) dos blobs `.devosenc`.

#### C) Via IPFS (Pinning Service API + Kubo / Gateway — Fase 4)
1. `restore_begin_ipfs_psa({ endpointUrl, apiToken, snapshotLabel, gatewayUrl?, consentAccepted: true })` → mantém `apiToken` **apenas em RAM `Zeroizing`** (Pinata primeiro, conta do usuário).
2. `restore_inspect_remote_snapshot({ sessionId })` consulta `GET /pins?name=<snapshotLabel>&status=pinned` na PSA e **baixa os bytes via daemon Kubo local (versão mínima verificada) ou gateway IPFS configurado** (CID e AEAD validados localmente).
3. `restore_execute_from_session(...)` executa o mesmo pipeline do passo 3B (pré-populando `volumes` e `provider_configs` para `ipfs_psa`, e inserindo objetos exclusivos de `RETAINED` antes de `remote_snapshot_object_refs`) e enfileira recuperação dos blobs `.devosenc` pelos CIDs com o computador de origem desligado.

---

## 10. Contratos IPC Completos (`storage_commands.rs` / `ipfs_commands.rs` / `vault_commands.rs`)

**Regras globais:**
- Diálogos nativos abrem **exclusivamente dentro do Rust** (`tauri-plugin-dialog`); o frontend envia apenas IDs opacos.
- Comandos `storage_*`, os 5 `vault_*recovery*` e os comandos IPFS de leitura/gravação/pin/unpin e controle do daemon (`start`/`stop`/`restart`) exigem **`VaultSession` desbloqueado** (`STORAGE_ERR_VAULT_LOCKED` / `VAULT_LOCKED` se bloqueado); apenas `restore_*` operam sem cofre *(sem reset de Senha Mestre pela Recovery Key do Storage)*.
- **Isolamento de edição:** `storage_*`, `restore_*` e os 5 `vault_*recovery*` são registrados exclusivamente em `!is_cockpit` (`lib.rs`) e autorizados apenas em `capabilities/node-storage.json` (ausente do Cockpit).
- **Integração de erros:** todos os comandos retornam erros estruturados com prefixo `STORAGE_ERR_<CODE>:` mapeados pelo **`TauriErrorMapper`** existente (`src/platform/tauri/core/tauri-errors.ts`) para instâncias de **`IpcError`** (`src/platform/tauri/contracts/ipc-errors.ts`), preservando redação automática de segredos.

### 10.1 Comandos Tauri (Invoke)

| Grupo | Comando IPC | Entrada | Retorno |
| :--- | :--- | :--- | :--- |
| **Restauração (Pré-Cofre · Node)** | `restore_from_local_backup_native` | `{ recoveryWords: string[24], newMasterPassword?: string, targetVaultPolicy: 'clean' \| 'replace_storage_only' }` *(diálogo nativo no Rust; `'new_profile'` adiado para v2)* | `{ restoredVaultId: string, restoredFilesCount: number }` |
| | `restore_begin_google_drive` | `{ consentAccepted: boolean }` | `{ sessionId: string, accountHint: string }` |
| | `restore_begin_ipfs_psa` | `{ endpointUrl: string, apiToken: string, snapshotLabel: string, gatewayUrl?: string, consentAccepted: boolean }` | `{ sessionId: string }` |
| | `restore_inspect_remote_snapshot` | `{ sessionId: string }` | `{ vaultId, snapshotId, snapshotSeq, createdUtc, existingLocalWalletsOrDids: boolean, candidates?: SnapshotSummary[] }` |
| | `restore_execute_from_session` | `{ sessionId: string, recoveryWords: string[24], newMasterPassword?: string, targetVaultPolicy: 'clean' \| 'replace_storage_only', selectedSnapshotId?: string }` | `{ restoredVaultId: string, downloadJobId: string }` |
| | `restore_cancel_session` | `{ sessionId: string }` | `{ cleared: true }` |
| **Visão & Catálogo (Node)** | `storage_get_overview` | `{}` | `{ local: QuotaStats, providers: ProviderQuota[], categories: CategorySummary[] }` |
| | `storage_get_activity_series` | `{ period: 'weekly' \| 'monthly' \| 'annual' }` | `ActivityBucket[]` |
| | `storage_list_folders` | `{ parentId?: string }` | `VaultFolderSummary[]` |
| | `storage_create_folder` | `{ name: string, parentId?: string }` | `VaultFolderSummary` |
| | `storage_delete_folder` | `{ folderId: string, recursiveToTrash: boolean }` | `{ deletedFolderCount: number, trashedFileCount: number }` |
| | `storage_list_files` | `{ folderId?: string, category?: FileCategory, query?: string, dateRange?: DateRange, includeTrashed?: boolean, limit?: number, offset?: number }` | `{ items: VaultFileItem[], total: number }` |
| | `storage_toggle_favorite` | `{ targetType: 'file' \| 'folder', targetId: string }` | `{ isFavorited: boolean }` |
| | `storage_rename_item` | `{ targetType: 'file' \| 'folder', targetId: string, newName: string }` | `{ updated: true }` |
| | `storage_move_items` | `{ fileIds?: string[], folderIds?: string[], targetFolderId: string }` | `{ movedCount: number }` |
| | `storage_list_file_versions` | `{ fileId: string }` | `FileVersionItem[]` |
| | `storage_delete_old_versions` | `{ fileId?: string, keepLatestCount: number }` | `{ prunedVersionsCount: number }` |
| | `storage_import_new_version_native` | `{ fileId: string }` *(diálogo nativo no Rust)* | `{ jobId: string }` |
| **Backups Locais (Node)** | `storage_list_local_catalog_backups` | `{}` *(lê `backup-manifest.json`)* | `LocalCatalogBackupItem[]` |
| | `storage_restore_local_catalog_backup` | `{ backupId: string }` *(gera `pre_restore` antes)* | `{ restored: true, preRestoreBackupId: string, newerOrphanBlobsCount: number }` |
| | `storage_export_local_vault_backup_native` | `{ includeEncryptedOnlyConfirm: boolean }` *(diálogo salvar no Rust → `.dvbackup`)* | `{ exported: boolean, skippedPlainCount: number }` |
| **Scanner & Importação (Node)** | `storage_pick_roots_native` | `{}` *(diálogo nativo no Rust)* | `{ selectedRoots: DetectedRoot[] }` |
| | `storage_scan_roots` | `{ rootIds: string[] }` | `{ jobId: string }` |
| | `storage_import_files_native` | `{ folderId: string }` *(diálogo nativo no Rust)* | `{ jobId: string }` |
| | `storage_import_discovered` | `{ rootIds: string[], categories?: FileCategory[] }` | `{ jobId: string }` |
| **Criptografia & Uso (Node)** | `storage_encrypt_items` | `{ fileIds?: string[], folderIds?: string[] }` | `{ jobId: string }` |
| | `storage_get_preview_descriptor` | `{ fileId: string, version?: number }` | `{ mode: 'protocol' \| 'text' \| 'unsupported', previewUrl?: string, mimeType: string, textContent?: string }` |
| | `storage_export_file_native` | `{ fileId: string, version?: number }` *(diálogo salvar no Rust)* | `{ jobId: string }` |
| **Lixeira & Remoção (Node)** | `storage_trash_files` | `{ fileIds: string[] }` | `{ trashedCount: number }` |
| | `storage_restore_from_trash` | `{ fileIds: string[] }` | `{ restoredCount: number }` |
| | `storage_purge_trash` | `{ fileIds?: string[], confirmOnlyCopy: boolean }` | `{ jobId: string, deferredByRetention: boolean }` |
| | `storage_remove_original_source` | `{ fileId: string, confirmedCloudPropagation: boolean }` | `{ removed: boolean, warning?: string }` |
| **Storage Recovery Key (`SMK` · Node) & Cofre (Ambas)** | `vault_generate_storage_recovery_key` *(Node; aviso: recupera apenas Storage/`SMK`, nunca Senha Mestre nem Carteiras/DIDs)* | `{ masterPassword: string }` | `{ words: string[24], kitMetadata: RecoveryKitInfo }` |
| | `vault_confirm_storage_recovery_key` *(Node)* | `{ wordChecks: { index: number, word: string }[] }` | `{ confirmed: boolean }` |
| | `vault_begin_recovery_key_rotation` *(Node)* | `{ masterPassword: string }` | `{ words: string[24], rotationId: string }` |
| | `vault_confirm_recovery_key_rotation` *(Node)* | `{ rotationId: string, wordChecks: { index: number, word: string }[] }` | `{ status: 'activated' \| 'pending_providers', providerStates: ProviderRotationState[] }` |
| | `vault_cancel_recovery_key_rotation` *(Node)* | `{ rotationId: string }` | `{ cancelled: true }` |
| | `export_vault_backup_native` / `restore_vault_backup_native` *(Node & Cockpit; extensão `.devosvault` + checagem do sidecar `.manifest.json`; `restore` preserva `SMK` mesmo pós-rotação de senha)* | export: `{ masterPassword: string }` · restore: `{ masterPassword: string, backupPassword?: string }` *(diálogo nativo no Rust)* | `{ cancelled?: boolean, ok?: boolean, bytes?: number }` |
| **Provedores & Sync (Node)** | `storage_connect_google_drive` | `{ consentAccepted: boolean }` | `{ connected: boolean, accountHint: string }` |
| | `storage_configure_ipfs_psa` | `{ endpointUrl: string, apiToken: string, gatewayUrl?: string, consentAccepted: boolean }` | `{ configured: boolean }` |
| | `storage_disconnect_provider` | `{ provider: 'google_drive' \| 'ipfs_psa', purgePendingQueue?: boolean }` | `{ disconnected: true, softDisabled: boolean }` |
| | `storage_sync_items` | `{ fileIds?: string[], folderIds?: string[], providers: ProviderId[] }` | `{ jobId: string }` |
| | `storage_resolve_conflict` | `{ provider: ProviderId, resolution: 'adopt_remote' \| 'publish_local' }` | `{ jobId: string, backupId?: string }` |
| | `storage_expire_retained_snapshots` | `{ provider: ProviderId, keepLatestOnly: boolean }` | `{ expiredSnapshotsCount: number, queuedDeletionsCount: number }` |
| **Publicação Pública & IPFS** | `ipfs_publish_public` *(requer `VaultSession`; Saneamento → `managed-pins.json`; F1B Node → `public_publications`)* | `{ fileId?: string, pin: boolean }` *(diálogo nativo + confirmação explícita no Rust)* | `{ cancelled?: boolean, publication?: PublicPublicationRecord }` |
| | `ipfs_download_public_native` *(requer `VaultSession`; substitui `ipfs_download_file`)* | `{ cid: string, expectedSha256?: string }` *(diálogo salvar no Rust)* | `{ cancelled?: boolean, result?: IpfsDownloadResult }` |
| | `ipfs_unpin_cid` *(requer `VaultSession`; preserva `force_external_unpin` **e** `confirm_shared_repo_unpin`; Saneamento: confirmação nativa; F4: fail-closed total)* | `{ cid: string, recursive: boolean, forceExternalUnpin?: boolean, confirmSharedRepoUnpin?: boolean }` | `{ cancelled?: boolean, result?: IpfsUnpinResult }` |
| | `storage_list_public_publications` *(Node)* | `{}` | `PublicPublicationRecord[]` |
| **Fila & Auditoria (Node)** | `storage_list_jobs` | `{ activeOnly?: boolean }` | `StorageJobItem[]` |
| | `storage_pause_queue` / `storage_resume_queue` | `{}` | `{ paused: boolean }` |
| | `storage_cancel_job` / `storage_retry_job` | `{ jobId: string }` | `{ job: StorageJobItem }` |
| | `storage_verify_integrity` | `{ scope: 'local' \| 'remote' \| 'all' }` | `{ jobId: string }` |
| **Volumes (Fase 5 · Node)** | `storage_list_volumes` / `storage_rescan_volumes` | `{}` | `VolumeInfo[]` |
| | `storage_relocate_blobs_native` | `{}` *(diálogo nativo no Rust + trava FAT32)* | `{ jobId: string }` |

### 10.2 Eventos Tauri (Rust → Frontend — Novos a construir na Fase 1A)
- **ACL obrigatória no Tauri v2 (`B1`):** declarar **apenas** `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em `src-tauri/capabilities/desktop-vault.json` (ativa em Node e Cockpit, pois `mount.tsx` monta `AppBootstrapProvider` com listener de `storage://vault-locked` e auto-lock nas duas edições; **nunca** conceder `"core:event:allow-emit"` nem `"core:event:default"`), mantendo `allow-storage-*`, `allow-restore-*` e os 5 `allow-vault-*recovery*` isolados em `node-storage.json`.
- `storage://job-progress` → `{ jobId, jobType, processedBytes, totalBytes, processedItems, totalItems, state }`
- `storage://catalog-updated` → `{ reason: 'import' | 'encrypt' | 'trash' | 'sync' | 'conflict' | 'restore' | 'rename' | 'move' | 'delete_folder' | 'prune_versions' }`
- `storage://provider-alert` → `{ provider, code: 'QUOTA_EXCEEDED' | 'TOKEN_REVOKED' | 'CONFLICT' | 'OFFLINE_VOLUME' | 'STALE_REMOTE' | 'ROTATION_SYNC_PENDING' | 'SNAPSHOT_TOO_LARGE' | 'BACKUP_MANIFEST_CORRUPTED' | 'REMOTE_DELETIONS_SUSPENDED', message }`
- `storage://vault-locked` → `{ pausedJobsCount, reason: 'manual' | 'inactivity' }`

---

## 11. Plano em Fases e Critérios Objetivos de Aceite

| Fase | Entregas | Critério Objetivo de Aceite e Testes Obrigatórios |
| :--- | :--- | :--- |
| **0 — Arquitetura** | Especificação v2.8 consolidada após 2ª auditoria técnica no commit `44eb9426` (`A1–A8` + `B1–B4`) + preenchimento da Seção 13 | Campos operacionais da Seção 13 (13.2–13.4) confirmados; linha de base `cargo test` (`367 passed`) já registrada |
| **Saneamento** *(ordem estrita: 1º Segurança → 2º Teste & CI → 3º Diálogos & Limpeza)* | **1. Correção de segurança imediata:** bloquear `data_dir()/{devos,br.aspp.devos.node,br.aspp.devos.cockpit}` (+ `data_local_dir()` Win), `config_dir()/{devos,node,cockpit}`, `~/.ipfs` e `$IPFS_PATH` (canonicalizado + *case-insensitive* Win/macOS) em `content.rs`; extrair helpers `ipfs_*_inner(&VaultSession, ...)` (migrando as 16 chamadas diretas de `ipfs_integration_tests.rs`) exigindo cofre desbloqueado nos comandos IPFS (arquivos/pins + daemon `start`/`stop`/`restart`).<br>**2. Linha de base & CI:** corrigir falha de `PdfViewerLayout.tsx:330` (`documents-and-reports.spec.tsx`); estender `.github/workflows/ci.yml` existente com `windows-latest` + Perl preservando `pnpm build:cockpit`, `cargo fmt --check` e `cargo clippy`; validar `rusqlite` com `["bundled-sqlcipher-vendored-openssl", "backup"]` + `tokio/time` abrindo `devos_vault.sqlite` (incluindo round-trip `VACUUM INTO`) e `real_estate.sqlite`.<br>**3. Diálogos & Limpeza:** adicionar `tauri-plugin-dialog = "2"` (só Rust); remover `ipfs_upload_file`/`ipfs_download_file`; criar `ipfs_publish_public`/`ipfs_download_public_native`; manter `force_external_unpin` **e** `confirm_shared_repo_unpin` + confirmação nativa em `ipfs_unpin_cid`; migrar `select_spreadsheet_file` e `export_vault_backup`/`restore_vault_backup` (extensão `.devosvault` + sidecar `.manifest.json`, mantendo `_inner` com caminho resolvido para preservar os testes em `wallet_commands.rs:712,782,802`) atualizando `vault-bridge.ts`, `wallet-bridge.ts` e `real-estate-bridge.ts`; atualizar `IpfsFileManagerView` e `IpfsView` (sem mocks/paths livres); remover componentes não montados não usados (incluindo `StorageProofCard`); validar regressão de `InfrastructurePage`. | (1) Testes de recusa passam para `devos_vault.sqlite`, `-wal`, `-shm`, `real_estate.sqlite`, `~/.ipfs/config`, `$IPFS_PATH`, symlinks/`..`, caixa mista e cofre bloqueado; (2) `documents-and-reports.spec.tsx` e `infrastructure-page.spec.tsx` passam 100%; (3) CI verde em Linux e Windows com SQLCipher + `backup` + round-trip `VACUUM INTO` + `build:cockpit` + `fmt`/`clippy`; (4) cancelamento em `ipfs_publish_public`, `ipfs_download_public_native` e `ipfs_unpin_cid` não gera efeitos colaterais; (5) `ipfs_upload_file`/`ipfs_download_file` e `dialog:*` ausentes de `build.rs`/capabilities; (6) UI sem números/pastas demo. |
| **1A — Motor Local** | **`SMK` (256b) + `DEVOS/STORAGE_WRAP/V2` + `DEVOS/STORAGE_DATA/V2` + `DEVOS/STORAGE_DB/V2`** (preservando os 4 rótulos HKDF atuais); `storage_vault_header` (migração v6, `vault_id = Uuid::new_v4()` próprio) + **preservação obrigatória da `SMK` em `restore_vault_backup_native`** (com `backupPassword?: string` e retorno `(decrypted_sqlite, source_dek)`); adicionar **apenas** `core:event:allow-listen`/`allow-unlisten` em `desktop-vault.json` (Node + Cockpit); criar capability `node-storage.json` (só Node, excluída do Cockpit, com `allow-storage-*`, `allow-restore-*` e os 5 `allow-vault-*recovery*`) e registrar esses comandos só em `!is_cockpit`; extrair `shared/fs_atomic.rs` (`fsync` propagando erro); `storage.sqlite` (SQLCipher, 15 tabelas com PK/FK, `volumes` semeado com `'internal'`, `idx_public_pub_dedup(cid, repo_context)`); **backups `auto` após lotes de importação/mutação (limite 20) + `pre_restore` (30 dias) + `backup-manifest.json` externo**; `operation_journal`, `job_queue.rs` (usando `epoch` + `CancellationToken` entre blocos sem travar `VaultSession::lock()`), **eventos `storage://*`**, integração com `IpcError`/`TauriErrorMapper` e **bloqueio automático por inatividade (15 min configurável)**. | Matar o processo durante importação e relogar não perde dados; **`restore_vault_backup_native` com backup pré-Storage ou tirado antes de `rotate_vault_password` preserva `SMK` e mantém `storage.sqlite` legível (e aborta sem corromper em erro)**; teste em `security_tests.rs` comprova exclusão de `node-storage` (incluindo `allow-vault-*recovery*`) no Cockpit, `default.json` vazio, `core:event:allow-listen`/`allow-unlisten` em `desktop-vault.json` e ausência de `core:event:allow-emit`; logout e auto-lock drenam fila sem travar `VaultSession::lock()`; backup `auto` roda já na importação (`PLAIN_MANAGED`); `storage_restore_local_catalog_backup` gera `pre_restore`, ativa `remote_deletions_suspended = 1` e GC protege blobs do manifesto externo (*fail-closed* se corrompido). |
| **1B — Scanner & Telas** | `scanner.rs` (bloqueia dirs SO + DevOS + `~/.ipfs`, ignora symlinks/junções NTFS/placeholders OneDrive); deduplicação com auto-reparo sem invalidar backups antigos; renomear, mover, `storage_delete_folder`, versões, `storage_delete_old_versions`, reimportar versão; **migração idempotente `managed-pins.json → public_publications`** preservando `(cid, repo_context)`, `pin_type`, `name` e `origin`; adaptar `pinning.rs` e `ipfs_list_managed_pins` com `app.try_state::<StorageDatabase>()` (usando `public_publications` no Node e mantendo fallback em `managed-pins.json` no Cockpit), ligar `IpfsView`/`IpfsFileManagerView` ao banco real no DevOS Node e desacoplar `/devos/ipfs` em `edition.cockpit.ts` (decisão `#45b`), mantendo `InfrastructurePage` 100% íntegra nas duas edições. | Scanner seguro em edge-cases; auto-reparo cria novo `object_id` preservando blobs listados no manifesto; repetir migração de `managed-pins.json` não duplica nem perde `repo_context`/`pin_type`/`origin`; `ipfs_list_managed_pins` funciona sem `StorageDatabase` no Cockpit; `pnpm build:node` e `pnpm build:cockpit` verdes sem tela quebrada; `InfrastructurePage` verde nas duas edições. |
| **2 — Proteção & Uso** *(1ª entrega comercial)* | Habilitar `aes-gcm/stream` + `tar`; `.devosenc` v1 (`stream_crypto.rs`) + helper AEAD dedicado para payloads > 16 MiB (sem usar `VaultCrypto::encrypt_with_aead`); decifragem 100% + `plaintext_sha256` → backup `auto` do lote + `backup-manifest.json` → só então apaga `managed/` do lote; **`SmkRecoveryEnvelope`** próprio (HKDF-SHA256 da entropia de 24 palavras BIP-39 → `SMK`, nunca `DEK`) + `storage-header.bak.json` + rotação 2 etapas; **`.dvbackup` (TAR PAX) + `restore_from_local_backup_native` com `targetVaultPolicy: 'clean' \| 'replace_storage_only'`** (arquivando `storage-header-archived.json`); **`preview_protocol.rs` próprio** via `register_asynchronous_uri_scheme_protocol` (`spawn_blocking`, `OPTIONS` preflight, headers CORS estritos à origem da WebView, `nosniff`, `CSP: default-src 'none'; sandbox`, `Range 206`) com `devos-preview://` e `http://devos-preview.localhost` em `img-src`/`media-src`/`connect-src` nas **3 configs CSP**; exportação `.partial`; lixeira local. | Abrir `SmkRecoveryEnvelope` recupera `SMK` e não deriva `wallets_key`/`identity_key`; `manifest.enc > 16 MiB` (ex.: 20 MiB) cifra/decifra sem atingir limite de `VaultCrypto`; `replace_storage_only` bloqueado recusa (`LOCAL_WALLETS_OR_DIDS_PRESENT`) e desbloqueado preserva `devos_vault.sqlite` + grava `storage-header-archived.json`; matar antes do backup do lote preserva `managed/`; round-trip `.dvbackup` em máquina limpa + rejeição de adulteração/duplicata/symlink/traversal; preview PDF (`pdfjs-dist` via `fetch` + CORS) e vídeo grande (`Range 206`) funcionam em Linux e Windows sem estourar RAM; `.html`/`.svg` bloqueados. |
| **3 — Drive & Restauração** | Google Drive (`drive.file` não sensível, projeto OAuth criado antes da fase, upload resumível, `QUOTA_EXCEEDED`/`TOKEN_REVOKED`); Snapshot v1 (`zstd`, helper AEAD dedicado `<= 128 MiB` comp. / `<= 256 MiB` descomp., só `SmkRecoveryEnvelope`, 6 tabelas sem `LOCAL_ONLY`) + retenção 3 snapshots + `remote_snapshot_object_refs` + `storage_expire_retained_snapshots`; **`adopt_remote` com *merge* preservando 100% dos itens `LOCAL_ONLY`** + backup `pre_adopt`; `publish_local` com `max(local, remote) + 1`; `pending_deletions` bloqueado enquanto `remote_deletions_suspended = 1`; restauração pré-cofre pré-populando `volumes`/`provider_configs` e objetos exclusivos de `RETAINED` antes das FKs; "Remover original" (4 travas + aviso nuvem + quarentena fora da nuvem). | Exclusão na lixeira aguarda expiração de snapshots `RETAINED` (ou `storage_expire_retained_snapshots`) antes do `DELETE`; snapshot > 16 MiB comprimido funciona sem erro de limite; `adopt_remote` nunca apaga itens `LOCAL_ONLY`; restauração remota com `RETAINED` contendo objetos exclusivos não viola FK; restauração local suspende `pending_deletions` até reconciliação; máquina limpa restaura do Drive com Recovery Key; *zip bomb* rejeitado. |
| **4 — IPFS Resiliente** | Conector **IPFS Pinning Service API (Pinata primeiro, conta do usuário)** + verificação de versão mínima do Kubo local; restauração pré-cofre via IPFS PSA + Kubo/gateway; **trava *fail-closed* completa em `ipfs_unpin_cid`** (cofre bloqueado, `sync_replicas`, `remote_snapshots`, CIDv0↔v1, DAG `refs -r` com timeout, `force_external_unpin` e `confirm_shared_repo_unpin` ignorados para custódia, erro de consulta); conflito Drive vs IPFS; adaptar `integrity.rs` + auditoria contínua; rotação com estado por provedor; consentimento + aviso LGPD. | Restauração completa via Pinata + Kubo/gateway com origem desligada; `ipfs_unpin_cid` recusa todos os vetores (incluindo timeout de `refs -r`); rotação parcial mantém chave antiga ativa; divergência Drive vs IPFS abre conflito explícito. |
| **5 — Avançado** | Volume/HD externo só para blobs (`ONLINE` ↔ `OFFLINE_VOLUME`, trava FAT32 4 GB, realocação retomável); edição externa segura; modo opcional de movimento automático com remoção. | Testes de queda e desconexão de volume passam no Linux e no Windows. |

---

## 12. Matriz de Evolução (Bloqueios v2.4, Condições v2.5, Divergências v2.6 e Auditorias v2.7–v2.8)

| Origem | Problema Identificado | Resolução Consolidada na v2.8 | Seção |
| :--- | :--- | :--- | :--- |
| **Ajustes Finos v2.8 (`B1–B4`)** | `(B1)` `mount.tsx` monta `AppBootstrapProvider` no Node e no Cockpit (exigindo `core:event:allow-listen`/`allow-unlisten` em `desktop-vault.json`) e os 5 `allow-vault-*recovery*` pertencem a `node-storage.json`; `(B2)` `InfrastructurePage` no Cockpit chama `ipfs_list_managed_pins` sem `StorageDatabase`; `(B3)` `targetVaultPolicy: 'new_profile'` ficaria órfão sob cofre singleton `devos_vault.sqlite`; `(B4)` pontos exatos dos testes Rust existentes (`ipfs_integration_tests.rs` 16 chamadas e `wallet_commands.rs:712,782,802`) | `core:event:allow-listen`/`allow-unlisten` movidos para `desktop-vault.json`; `allow-vault-*recovery*` isolados em `node-storage.json` + `!is_cockpit`; fallback `app.try_state::<StorageDatabase>()` em `ipfs_list_managed_pins`/`pinning.rs`; `targetVaultPolicy` v1 restrito a `'clean' \| 'replace_storage_only'`; linhas exatas de testes documentadas no Anexo B | §0.1–0.4, §3.2, §7.2, §9, §10.1–10.2, §11, Anexo B |
| **Auditoria Técnica v2.7 (`A1–A8`)** | `(A1)` Falta `core:event:allow-listen`/`allow-unlisten` em ACL Tauri v2; `(A2)` `edition.cockpit.ts` monta `IpfsView`/`IpfsFileManagerView` e compartilha `desktop-vault.json`; `(A3)` `VaultCrypto::encrypt_with_aead` trava em 16 MiB; `(A4)` `restore_vault_backup` pós-rotação de senha precisa de `backupPassword?` + retorno de `source_dek` + sidecar `.manifest.json` + callers `vault-bridge`/`wallet-bridge`/`real-estate-bridge`; `(A5)` `.github/workflows/ci.yml` já existe (com `build:cockpit`, `fmt`, `clippy`); `(A6)` `~/.ipfs`/`$IPFS_PATH` (`Identity.PrivKey`) + padrão `ipfs_*_inner` para testes + daemon sob `VaultSession`; `(A7)` `pdfjs-dist` exige CORS estrito + `register_asynchronous_uri_scheme_protocol`; `(A8)` testar `VACUUM INTO` sob SQLCipher e explicitar origem `Uuid::new_v4()` de `vault_id` | Todos os 8 achados (`A1–A8`) incorporados + linha de base local (`44eb9426`, 367 testes Rust) preenchida | Topo, §0.1–0.4, §3, §5.3, §6.2–6.3, §7, §9, §10, §11, §13, Anexo B |
| **Urgente (Código)** | `validate_user_file_path` só bloqueava `devos` (expondo `br.aspp.devos.node/devos_vault`, `cockpit/real_estate.sqlite` e `~/.ipfs`) e IPFS não exigia cofre aberto | Bloqueio canonicalizado (*case-insensitive* Win/macOS) de `devos`, ambas as edições, `config_dir` e `~/.ipfs`/`$IPFS_PATH` + `VaultSession` obrigatório (via `ipfs_*_inner`) + testes de recusa + 2 riscos residuais declarados | Alerta Topo, §4, §11, Anexo B |
| **Grave v2.6** | `restore_vault_backup` substituía `devos_vault.sqlite` apagando ou trocando a `SMK` em `storage_vault_header` | `restore_vault_backup_native` abre `SMK` atual com `DEK` atual, re-embrulha com `source_dek` restaurada (suportando `backupPassword?`) e grava no candidato antes da troca atômica (Fase 1A) | §5.3, §10.1, §11 |
| **Código vs v2.5** | Rótulos HKDF, CSP em 3 configs + `http://devos-preview.localhost` + `connect-src`, `KdfProfile` incompatível com Recovery Key, sem auto-lock/eventos/fila, `lock()` travando com job longo, `rusqlite/backup` + `tokio/time`, `managed-pins.json` chave `(cid, repo_context)`, `confirm_shared_repo_unpin`, `IpfsFileManagerView` + `InfrastructurePage`, `zenity`/`kdialog` Linux-only, `preview_store.rs` em RAM | Todos os desvios e consequências corrigidos e alinhados exatamente ao código-fonte real | §0.2, §0.3, §5, §7, §9, §10, §11, Anexo B |
| **Auditoria 7.5/10** | `adopt_remote` apagando `LOCAL_ONLY`; restaurar backup local perdendo arquivos recentes; Fase 1A sem gatilho de backup; restauração remota violando FKs de `volumes`/`provider_configs`; derivação das 24 palavras sem formato binário | *Merge* em `adopt_remote`; backup `pre_restore` (30d); backup `auto` pós-lote de importação/mutação na Fase 1A; pré-população de `volumes`/`provider_configs`; `SmkRecoveryEnvelope` + AADs canônicos `0x10`/`0x11`/`0x12` | §5.2, §6.2, §7.2, §9 |
| **v2.4 & v2.5** | 5 bloqueios da v2.4 (SMK, `replace_storage_only`, `remote_snapshot_object_refs`, ordem de backup + manifesto externo, `.dvbackup`) + 9 condições da v2.5 (`storage-header-archived.json`, `remote_deletions_suspended`, auto-reparo sem invalidar backups, backup por lote máx. 20, objetos de `RETAINED` antes da FK, `storage_expire_retained_snapshots`, TAR PAX) | Todos mantidos integralmente e integrados às fases correspondentes (ver Anexo A) | §§5–11, Anexo A |

---

## 13. Campos Pendentes de Resposta / Confirmação Operacional

> **Instrução:** a Seção 13.1 já teve a linha de base pré-hotfix verificada localmente em 28/12/2026. Preencha ou marque `[x]` nos campos restantes das Seções 13.2 a 13.4 para encerrar a Fase 0 com 100% de rastreabilidade.

### 13.1 Linha de Base Local do Repositório (Verificada em 28/12/2026 — Item 41)

| Campo | Comando Local | Valor / Resultado |
| :--- | :--- | :--- |
| **Hash do commit base** | `git rev-parse HEAD` | `44eb9426ada6bcc51e30edbcde254a83a4bc83a8` (`main`, árvore limpa) |
| **Toolchain Rust & Perl** | `rustc --version` / `which perl` | `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` presente |
| **Baseline de testes Rust** | `cargo test --manifest-path src-tauri/Cargo.toml` | **APROVADO: `367 passed; 0 failed; 7 ignored`** (`15.56s`) |
| **Baseline Rust pós-hotfix de segurança** | `cargo test --manifest-path src-tauri/Cargo.toml` *(após Etapa 0)* | `[PENDENTE: executar após aplicar Etapa 0 — não distribuir nova versão até passar]` |

### 13.2 Ambiente, Distribuição e Usuários Reais (Itens 4, 5 e 38)

| # | Pergunta | Resposta |
| :--- | :--- | :--- |
| **4** | Em quais sistemas operacionais o app será oficialmente compilado, testado e distribuído? | `[PENDENTE: ex. Linux (AppImage/deb), Windows 11 (NSIS/MSI), macOS (DMG)]` |
| **5** | Já existem usuários reais usando o DevOS em produção? Em qual versão? | `[PENDENTE: Não / Sim — versão X.Y.Z]` |
| **5b** | Se sim, foi feita a checagem de `managed-pins.json` buscando possível exposição de `devos_vault.sqlite` / `real_estate.sqlite`? | `[PENDENTE para produção — no ambiente local de desenvolvimento não há managed-pins.json nem banco ativo]` |
| **38** | Ainda existem usuários reais com cofres em formato legado `vault_header` (v1)? | `[PENDENTE: Não / Sim / Não sei]` |

### 13.3 Infraestrutura Externa e Compliance Jurídico (Itens 30 e 35)

| # | Tema | Situação / Decisão |
| :--- | :--- | :--- |
| **30** | **Projeto Google Cloud + OAuth (`drive.file`)** | `[ ] Já existe (ID/status verificação: __________)` · `[ ] Será criado antes da Fase 3` |
| **35** | **Validação jurídica LGPD** (avisos de nuvem/IPFS, política de logs sem nomes/caminhos/tokens/palavras) | `[PENDENTE: Responsável / data prevista da revisão jurídica antes do lançamento da Fase 3]` |

### 13.4 Confirmação Formal das Decisões de Produto e Arquitetura (Itens 18–36 e 42–46)

*(Marque `[x]` em **Aprovado** ou preencha **Ajuste** caso queira alterar a sugestão consolidada nesta v2.8.)*

| # | Tema | Sugestão Consolidada na v2.8 | Status |
| :--- | :--- | :--- | :--- |
| **18** | Primeira entrega utilizável por cliente | Importar, cifrar e fazer backup local `.dvbackup` + restauração (fim da Fase 2) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **19** | Volumes máximos v1 | Até **100 mil arquivos**, **500 GB** totais e **20 GB por arquivo** | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **20** | Modelo de concorrência v1 | *Single-writer* (1 computador escrevendo por vez; divergência abre `CONFLICT`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **21** | Prazo e executor | Agente implementa por fase, operador revisa, sem data fixa rígida | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **22–28** | Políticas de custódia, retenção, lixeira e backup | Retenção de 3 snapshots, 20 gerações `auto`, 30 dias `pre_adopt`/`pre_restore`, exclusão remota só após expiração de retidos, `PLAIN_MANAGED` opt-in com aviso claro, remoção de original apenas explícita com 4 travas | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **29** | Primeiro provedor IPFS PSA | **Pinata** primeiro, usando conta/token do próprio usuário (extensível a Filebase) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **31** | Blobs públicos no IPFS | Permitido **somente** via fluxo separado com consentimento explícito e confirmação nativa | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **32** | Escopo de recuperação da Recovery Key | Recupera **apenas Storage (`SMK`)**, nunca Senha Mestre nem Carteiras/DIDs (`targetVaultPolicy` v1: `'clean' \| 'replace_storage_only'`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **33** | 24 palavras na WebView | Aceito na v1 com limite declarado na §4 | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **34** | Escopo de logs e diagnóstico | Sem nomes de arquivo, caminhos pessoais, tokens, senhas ou palavras nos logs | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **36** | Plano B do SQLCipher | Se build vendored bloquear em algum SO, usar colunas sensíveis cifradas com AEAD (`storage_key`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **42** | Tempo do bloqueio automático | **15 minutos** de inatividade, configurável pelo usuário | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **43** | Exigência de cofre desbloqueado no IPFS | **Sim** para comandos que leem, gravam, fixam, removem arquivos/pins e controle do daemon (`start`/`stop`/`restart`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **44** | Distribuição do Kubo (IPFS) | **Instalado pelo usuário** na v1, com verificação de versão mínima | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **45** | Storage no DevOS Cockpit | **Não na v1** (foco exclusivo na versão comercial DevOS Node; capability isolada `node-storage.json`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **45b** | Destino de `/devos/ipfs` em `edition.cockpit.ts` na Fase 1B | **Remover** do menu/rotas do Cockpit (mantendo `InfrastructurePage` em `/devos/infrastructure`) · *(alternativa: manter view enxuta somente de pins públicos Kubo)* | `[ ] Remover (Recomendado)` · `[ ] View Kubo` |
| **46** | Componentes IPFS não montados hoje | **Remover** os que não entrarem na próxima fase (`StorageProofCard` e demais sem rota) | `[ ] Aprovado` · `[ ] Ajuste: ___` |

---

## Anexo A — Matriz de Rastreabilidade das Condições Obrigatórias (Fases 1A, 2 e 3)

| # | Condição Obrigatória | Fase Alvo | Seção | Teste Automatizado Obrigatório |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Backup automático por lote (importação, mutações relevantes e cifragem) com limite de 20 gerações `auto` + `pre_restore` (30d) | **Fase 1A / 2** | §7.2, §8.2, §9 | Lote gera 1 backup `auto`, respeita limite de 20; restauração local gera `pre_restore`; morte antes do backup preserva `managed/` |
| 2 | Suspensão de exclusões remotas após restaurar banco local (`remote_deletions_suspended = 1` até reconciliação) | **Fase 1A** | §7.1, §7.2, §9 | Restaurar backup antigo com `pending_deletions` não dispara `DELETE`/`UNPIN` até reconciliação autenticada |
| 3 | Auto-reparo sem invalidar backups antigos (novo `object_id` preservando blob listado no manifesto/snapshots) | **Fase 1A/1B** | §8.2 | Auto-reparo de objeto no `backup-manifest.json` cria novo `object_id` e mantém backup antigo legível |
| 4 | Preservação da `SMK` ativa em `restore_vault_backup_native` (inclusive pós-rotação de senha) | **Fase 1A** | §5.3, §11 | Restaurar backup pré-Storage, com outra DEK ou tirado antes de `rotate_vault_password` mantém `SMK` e `storage.sqlite` legíveis; falha mantém cofre atual intacto |
| 5 | Preservar `storage_vault_header` antigo em `archived-storage-<timestamp>/storage-header-archived.json` | **Fase 2** | §9 | `replace_storage_only` desbloqueado arquiva cabeçalho antigo e permite reabrir Storage arquivado |
| 6 | Formato `.dvbackup` (TAR PAX, `header.json` com `SmkRecoveryEnvelope` + `manifest.enc` via AEAD dedicado `<= 64 MiB`, anti-DoS, pausa da fila) | **Fase 2** | §6.3, §9 | Round-trip `.dvbackup` (inclusive `manifest.enc > 16 MiB`) em máquina limpa + rejeição de adulterado, duplicata, symlink, traversal ou acima dos limites |
| 7 | Sem reset de Senha Mestre pela Storage Recovery Key + aviso explícito na UI | **Fase 2** | §5.2, §10 | IPC não expõe reset de senha pela chave do Storage; UI exibe aviso explícito |
| 8 | Testar `replace_storage_only` já na Fase 2 (`targetVaultPolicy` v1: `'clean' \| 'replace_storage_only'`) | **Fase 2** | §9, §11 | `.dvbackup` com `replace_storage_only` bloqueado recusa `LOCAL_WALLETS_OR_DIDS_PRESENT`; desbloqueado preserva `devos_vault.sqlite` |
| 9 | `adopt_remote` com *merge* preservando `LOCAL_ONLY` + pré-população de `volumes`/`provider_configs` + objetos exclusivos de `RETAINED` antes das FKs | **Fase 3** | §6.2, §9 | `adopt_remote` preserva 100% dos arquivos `LOCAL_ONLY`; restauração remota com `RETAINED` exclusivo não viola FK |
| 10 | Comando explícito de expiração manual (`storage_expire_retained_snapshots`) | **Fase 3** | §7.2, §10 | Acionar comando move `pending_deletions` retidos de `WAITING_RETENTION_EXPIRY` para `READY` |

---

## Anexo B — Guia de Execução do Saneamento (Ordem Estrita, Arquivos Exatos e Testes)

> **Ordem obrigatória de execução:** **(1) Correção urgente de segurança** → **(2) Corrigir teste falhando + CI + SQLCipher** → **(3) Diálogos nativos + limpeza das telas reais**.

### B.1 Etapa 0 — Correção Urgente de Segurança (Aplicar Primeiro)
1. **`src-tauri/src/modules/ipfs/content.rs`:** endurecer `validate_user_file_path` para recusar origem de upload e destino de download dentro de `data_dir()/{devos,br.aspp.devos.node,br.aspp.devos.cockpit}` (e equivalentes em `data_local_dir()` no Windows), `config_dir()/{devos,br.aspp.devos.node,br.aspp.devos.cockpit}`, `dirs::home_dir().join(".ipfs")` e `std::env::var_os("IPFS_PATH")` (`Identity.PrivKey` / `keystore`), comparando caminhos canonicalizados com normalização *case-insensitive* no Windows e no macOS, rejeitando symlinks e `..`.
2. **`src-tauri/src/commands/ipfs_commands.rs`:** extrair helpers `pub(crate) async fn ipfs_*_inner(session: &VaultSession, ...)` e exigir `State<'_, VaultSession>` desbloqueado (rejeitando se `!session.is_unlocked()`) nos comandos IPFS de leitura/gravação/pin/unpin (`ipfs_upload_file`, `ipfs_download_file`, `ipfs_pin_cid`, `ipfs_unpin_cid`, `ipfs_verify_cid_custody`, `ipfs_verify_all_pins`, `ipfs_list_managed_pins`) e controle do daemon (`ipfs_start_daemon`, `ipfs_stop_daemon`, `ipfs_restart_daemon`).
3. **`src-tauri/src/tests/ipfs_integration_tests.rs`:** migrar exatamente as **16 chamadas diretas** a handlers de comando nas linhas `249` (`ipfs_list_managed_pins`), `3196–3337` (`ipfs_upload_file`, `ipfs_pin_cid`, `ipfs_verify_cid_custody`, `ipfs_download_file`, `ipfs_unpin_cid`, `ipfs_verify_all_pins`), `3448` (`crate::commands::ipfs_stop_daemon`) e `5662` (`ipfs_list_managed_pins`) para `ipfs_*_inner(&unlocked_session, ...)`, e adicionar testes de recusa com `VaultSession::new()` (bloqueada) e caminhos proibidos (`devos_vault.sqlite`, `-wal`, `-shm`, `real_estate.sqlite`, `~/.ipfs/config`, `$IPFS_PATH`, `..`, symlinks e caixa mista Win/macOS).
4. **Validação obrigatória local:** rodar `cargo test --manifest-path src-tauri/Cargo.toml` — até passar, considerar a correção **não validada** e não distribuir nova versão.

### B.2 Etapa 1 — Linha de Base Verde, CI e SQLCipher
1. **`src/shared/components/pdf-viewer/PdfViewerLayout.tsx:330`:** corrigir `theme.vars?.borders.subtle ?? theme.palette.divider` para que `src/test/documents-and-reports.spec.tsx` volte a passar (250/250 testes frontend).
2. **`.github/workflows/ci.yml` (estender existente — NÃO sobrescrever):** adicionar `windows-latest` (com Perl instalado para OpenSSL vendored do SQLCipher) mantendo integralmente todas as etapas já existentes (`pnpm check:arch`, `pnpm lint`, `pnpm ts:check`, `pnpm test`, `pnpm build:node`, `pnpm build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test --verbose` e `cargo clippy`).
3. **`src-tauri/Cargo.toml`:** adicionar `tauri-plugin-dialog = "2"`, adicionar `"time"` em `tokio` e substituir `rusqlite = { version = "0.32", features = ["bundled"] }` por `rusqlite = { version = "0.32", features = ["bundled-sqlcipher-vendored-openssl", "backup"] }`.
4. **`src-tauri/src/tests/security_tests.rs`:** adicionar teste confirmando abertura/migração WAL de `devos_vault.sqlite` (Node), round-trip completo `export_vault_backup_inner` (`VACUUM INTO ?1`) + `restore_vault_backup_inner` sob SQLCipher, não-regressão de `real_estate.sqlite` (Cockpit) e cifragem/backup online + `PRAGMA cipher_integrity_check` em banco SQLCipher de teste.

### B.3 Etapa 2 — Diálogos Nativos e Limpeza das Telas Reais
1. **`src-tauri/build.rs` & `src-tauri/capabilities/desktop-vault.json` & `src-tauri/permissions/autogenerated/`:** substituir `ipfs_upload_file` / `ipfs_download_file` por `ipfs_publish_public` / `ipfs_download_public_native`; registrar `export_vault_backup_native` / `restore_vault_backup_native`; **nunca** adicionar `dialog:*` e manter `capabilities/default.json` vazio.
2. **`src-tauri/src/lib.rs`:** registrar `.plugin(tauri_plugin_dialog::init())` e atualizar `app_invoke_handler!`.
3. **`src-tauri/src/commands/ipfs_commands.rs`:** criar trait `DialogPort` (real via `tauri_plugin_dialog::DialogExt` sem bloquear Tokio + *fake* para testes); implementar `ipfs_publish_public` (diálogo + confirmação de irreversibilidade pública + `VaultSession` + `managed-pins.json`), `ipfs_download_public_native` (diálogo salvar + `VaultSession`) e exigir confirmação nativa em `ipfs_unpin_cid` **mantendo `force_external_unpin` e `confirm_shared_repo_unpin`**.
4. **`src-tauri/src/commands/real_estate_commands.rs` & `vault_commands.rs`:** migrar `select_spreadsheet_file` (substituindo `zenity`/`kdialog`) e `export_vault_backup`/`restore_vault_backup` para `DialogPort` / `tauri-plugin-dialog` multiplataforma, impondo extensão única padronizada (`.devosvault`) e checando imediatamente a presença do sidecar `.manifest.json` após o diálogo; **manter `export_vault_backup_inner` e `restore_vault_backup_inner` recebendo o caminho já resolvido pelo `DialogPort`** para preservar os testes unitários criptográficos existentes em `src-tauri/src/commands/wallet_commands.rs` (linhas `712`, `782` e `802`) sem exigir mock de janela Tauri.
5. **Frontend (`src/`):**
   - `src/platform/tauri/vault/vault-bridge.ts`, `src/platform/tauri/wallets/wallet-bridge.ts` (proxy) e `src/platform/tauri/real-estate/real-estate-bridge.ts`: atualizar chamadas para `export_vault_backup_native`, `restore_vault_backup_native` e `select_spreadsheet_file` com tratamento de `cancelled: true`.
   - `src/platform/tauri/contracts/ipfs-contracts.ts`, `ipfs/ipfs-bridge.ts`, `src/modules/ipfs/hooks/use-ipfs-storage.ts`: trocar `uploadFile`/`downloadFile` por `publishPublic`/`downloadPublicNative`, preservando ambas as flags de `unpinCid` e tratando `cancelled: true`.
   - `src/modules/ipfs/presentation/views/ipfs-file-manager-view.tsx` *(onde o upload real está montado)*: remover `INITIAL_FOLDERS`/`INITIAL_FILES`, itens demo e input de path livre; ligar publicação a `publishPublic`, download a `downloadPublicNative` e remoção a `unpinCid`.
   - `src/modules/ipfs/presentation/components/{ipfs-storage-providers,ipfs-data-activity-card,ipfs-storage-overview-card}.tsx`: remover cotas fictícias, `PERIOD_SERIES` e `DEFAULT_CATEGORIES`; exibir estado vazio / "Não conectado".
   - Remover componentes não montados que não entram na Fase 1B (`storage-proof-card.tsx` e demais listados na §3.1) e limpar `src/modules/ipfs/index.ts`.
   - Atualizar `src/test/ipfs-module.spec.tsx` e garantir 100% de aprovação em `src/test/infrastructure-page.spec.tsx` e `src/test/documents-and-reports.spec.tsx`.

### B.4 Critérios de Aceite Obrigatórios do Saneamento (8 Verificações)
1. Testes de recusa de caminho bloqueiam `devos_vault.sqlite`, `-wal`, `-shm`, `real_estate.sqlite`, `~/.ipfs/config`, `$IPFS_PATH`, symlinks, `..`, caixa mista e chamadas IPFS com cofre bloqueado.
2. `src/test/documents-and-reports.spec.tsx` e `src/test/infrastructure-page.spec.tsx` passam 100%.
3. CI Linux + Windows verde compilando `rusqlite` com `["bundled-sqlcipher-vendored-openssl", "backup"]` e `tokio/time`, abrindo `devos_vault.sqlite` (com round-trip `VACUUM INTO`), `real_estate.sqlite` e banco SQLCipher cifrado.
4. Cancelar diálogo ou confirmação em `ipfs_publish_public` retorna `cancelled: true` sem chamar Kubo nem alterar `managed-pins.json`.
5. Cancelar `ipfs_download_public_native` não cria arquivo nem `.partial`.
6. Cancelar `ipfs_unpin_cid` preserva o pin; confirmar despina gerenciados respeitando `force_external_unpin` e `confirm_shared_repo_unpin`.
7. `ipfs_upload_file`, `ipfs_download_file` e `dialog:*` ausentes de `lib.rs`, `build.rs`, `capabilities/*.json` e `ipfs-bridge.ts`; `select_spreadsheet_file` e backups do cofre usam diálogo nativo.
8. `pnpm check:arch`, `pnpm lint`, `pnpm ts:check`, `pnpm test`, `pnpm build:node`, `pnpm build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test` e `cargo clippy` passam 100%.
