# Arquitetura de Armazenamento e Custódia — DevOS Desktop (v2.9)

**Status:** Especificação Normativa v2.9 — Consolidada contra o código-fonte real (`A1–A8`, `B1–B4`) e endurecida com **100% dos achados `P0`, `P1` e `P2` da auditoria técnica externa (`COR-01..08`, `ARQ-01..15`, `UX-01..07`, `GOV-01..04`)**, com **campos operacionais pendentes na Seção 13** · **Fase:** 0 → Correção de Segurança Imediata + Saneamento · **Data:** 28/12/2026  
**Finalidade deste documento:** servir como **especificação única, massiva e autocontida** para auditoria externa e para qualquer agente ou engenheiro que vá implementar o módulo, documentando com exatidão:
1. **(a)** o que **já existe** hoje no repositório (com `arquivo:linha` verificados);
2. **(b)** a **correção urgente de segurança** (exposição do cofre, do `real_estate.sqlite` e de `~/.ipfs` ao IPFS, incluindo **validação por identidade física do descritor aberto contra *hardlinks* e TOCTOU** — `P0-01`) e todas as entregas por fase sem comandos stub (`P1-07`);
3. **(c)** a arquitetura, hierarquia de chaves isolada (`DEK` vs. `SMK`), autenticação criptográfica HMAC-SHA256 + anti-rollback do `backup-manifest.json` (`P0-02`), protocolo único de sessão com `StorageKeyLease` RAII (`P0-03`), validador anti-SSRF/anti-rebinding (`P0-04`), higiene da Recovery Key na fronteira WebView/IPC (`P0-05`), mecanismo técnico *Single-Writer* (`P1-01`), separação entre metadados portáteis e caminhos locais (`local_file_sources`, `P1-02`), formatos binários, modelo de dados de 16 tabelas SQLCipher com constraints completas (`P1-06`, `P1-09`), protocolo transacional multi-arquivo (`P1-08`), orçamento de recursos (`P1-11`), preview isolado por capability tokens (`P1-12`), restauração e contratos IPC discriminados (`P1-05`);
4. **(d)** a stack, features de crates, capabilities/ACL Tauri v2, matriz de testes de *fault injection*/fuzzing/concorrência (`ARQ-14`, `ARQ-15`), diretrizes de UX/LGPD (`P2-01..13`) e **campos operacionais que exigem confirmação (Seção 13)**.

> **Linha de base verificada no repositório (`main`, árvore limpa):**
> - **Hash do commit (`git rev-parse HEAD`):** `44eb9426ada6bcc51e30edbcde254a83a4bc83a8`
> - **Toolchain local:** `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` presente
> - **Backend Rust (`cargo test --manifest-path src-tauri/Cargo.toml`):** **APROVADO — `367 passed; 0 failed; 7 ignored`** (`15.56s`)
> - **Frontend (`ts:check`, `lint`, `check:arch`, `build:node`, `build:cockpit`):** **APROVADOS** (669 módulos em `depcruise`, 0 violações; warning de chunk > 500 kB em `mount-*.js`).
> - **Frontend (`vitest run`):** **249/250 aprovados — 1 FALHA existente** em `src/test/documents-and-reports.spec.tsx` (`TypeError: Cannot read properties of undefined (reading 'borders')` em `src/shared/components/pdf-viewer/PdfViewerLayout.tsx:330`, introduzida no commit `77238fb`) — corrigir no Saneamento.
> - **CI (`.github/workflows/ci.yml:1-110`):** **JÁ EXISTE** (apenas `ubuntu-latest`, executando `check:arch`, `lint`, `ts:check`, `test`, `build:node`, `build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test --verbose` e `cargo clippy`) — **estender** com `windows-latest` + Perl no Saneamento (e `macos-latest` caso macOS seja confirmado na Seção 13.2 #4) sem remover nenhuma etapa atual.

---

## ⚠️ ALERTA URGENTE — Correção de Segurança Imediata (Pré-Fase / Etapa 0 Bloqueadora)

Uma auditoria direta no código-fonte confirmou uma **falha crítica de exposição de dados já existente hoje** no módulo IPFS:

1. **Onde o cofre, o cadastro e a chave do nó P2P realmente ficam:** `src-tauri/src/lib.rs:167,178-179,229-231` resolve os bancos via `app_handle.path().app_data_dir()?` — isto inclui o *identifier* da edição Tauri:
   - `$DATA_DIR/br.aspp.devos.node/devos_vault/devos_vault.sqlite` (`-wal`, `-shm`)
   - `$DATA_DIR/br.aspp.devos.cockpit/devos_vault/devos_vault.sqlite` (`-wal`, `-shm`)
   - `$DATA_DIR/br.aspp.devos.cockpit/real_estate/real_estate.sqlite` *(banco cadastral não cifrado da edição Admin)*
   - `~/.ipfs/config` e `~/.ipfs/keystore/*` (ou `$IPFS_PATH`), onde o Kubo instalado pelo usuário armazena `Identity.PrivKey` (chave privada Ed25519 do `PeerID` em texto claro Base64).
2. **O que `validate_user_file_path` bloqueia hoje:** `src-tauri/src/modules/ipfs/content.rs:334-336` bloqueia **apenas** `dirs::data_dir().join("devos")` por comparação de caminho antes de reabrir o arquivo em `TokioFile::open(&path)` (`content.rs:514`), deixando os diretórios das duas edições, `~/.ipfs`, *hardlinks* externos e uma janela TOCTOU desprotegidos.
3. **Sem checagem de cofre desbloqueado:** nenhum dos 15 comandos em `src-tauri/src/commands/ipfs_commands.rs:1-274` recebe `State<'_, VaultSession>`.
4. **Impacto:** hoje `ipfs_upload_file` pode publicar `devos_vault.sqlite` (permitindo ataque offline à senha mestre), `real_estate.sqlite` (expondo dados cadastrais em texto claro) e `~/.ipfs/config` (vazando a chave privada P2P) na rede pública IPFS.

### Escopo Obrigatório da Correção Imediata (Etapa 0 do Saneamento — Incorporando `P0-01` / `COR-01,02,08`)
1. **Bloqueio de diretórios protegidos + Validação por Identidade Física do Descritor Aberto (`src-tauri/src/modules/ipfs/content.rs`):**
   - **Fronteira de diretórios bloqueados (upload e download):**
     - `dirs::data_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}` *(e equivalentes em `dirs::data_local_dir()`, quando distintos no Windows, além de `app_handle.path().app_data_dir()`)*;
     - `dirs::config_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}`;
     - `dirs::home_dir().join(".ipfs")` e `std::env::var_os("IPFS_PATH")`.
     - Para destinos de download ainda inexistentes, resolver via `canonicalize_deepest_existing_ancestor` (`content.rs:300-317`), rejeitando `Component::ParentDir` (`..`), symlinks/reparse points no destino e aplicando comparação ***case-insensitive* no Windows e no macOS**.
   - **Abertura única sem seguir links + Identidade Física Anti-Hardlink e Zero-TOCTOU (`P0-01`):**
     - No upload/publicação, abrir o arquivo **uma única vez** como `std::fs::File` usando `O_NOFOLLOW` no Unix (`0o400000` Linux `x86_64`, `0o100000` Linux `aarch64`, `0x0100` macOS — padrão já validado em `local_database.rs:1674-1680`) e no Windows com `FILE_FLAG_OPEN_REPARSE_POINT`, rejeitando imediatamente se o handle aberto possuir `FILE_ATTRIBUTE_REPARSE_POINT` ou não for arquivo regular (`!metadata.is_file()`: bloqueia FIFOs, sockets e devices).
     - Extrair a **identidade física diretamente do descritor aberto (`File`)**:
       - **Linux e macOS:** `(meta.dev(), meta.ino())` via `std::os::unix::fs::MetadataExt`.
       - **Windows:** `(VolumeSerialNumber, FileId: [u8; 16])` (identificador de 128 bits `FILE_ID_INFO` via `GetFileInformationByHandleEx(..., FileIdInfo, ...)`, suportando NTFS e ReFS sem truncamento de 64 bits).
     - Coletar o conjunto de identidades físicas de todos os arquivos internos sensíveis existentes (`devos_vault.sqlite*`, `real_estate.sqlite*`, `storage.sqlite*`, `storage-header*.json`, `backup-manifest.json`, `managed-pins.json*`, `db/backups/*`, `~/.ipfs/config`, `~/.ipfs/keystore/*`) e **recusar a operação se a identidade física do descritor aberto coincidir com qualquer arquivo protegido** — bloqueando 100% dos *hardlinks* criados fora das pastas proibidas.
     - Converter **esse exato `std::fs::File` já validado** via `tokio::fs::File::from_std(file)` para o streaming ao Kubo — **proibido reabrir o arquivo pelo caminho após a validação (zero TOCTOU)**.
2. **Exigir `State<'_, VaultSession>` desbloqueado (via helpers `pub(crate) async fn ipfs_*_inner(session: &VaultSession, ...)`):**
   - Aplicar nos comandos IPFS de leitura/gravação/pin/unpin (`ipfs_upload_file` / `ipfs_publish_public`, `ipfs_download_file` / `ipfs_download_public_native`, `ipfs_pin_cid`, `ipfs_unpin_cid`, `ipfs_verify_cid_custody`, `ipfs_verify_all_pins`, `ipfs_list_managed_pins`) e no controle de processo do daemon (`ipfs_start_daemon`, `ipfs_stop_daemon`, `ipfs_restart_daemon`).
   - Preservar compilação direta dos testes migrando as 16 chamadas de `src-tauri/src/tests/ipfs_integration_tests.rs` (linhas `249`, `3196–3337`, `3448`, `5662`) para `ipfs_*_inner`.
3. **Testes obrigatórios de recusa (`P0-01`):** `devos_vault.sqlite`, `-wal`, `-shm`, `real_estate.sqlite`, `~/.ipfs/config`, `$IPFS_PATH`, **hardlink externo apontando para `devos_vault.sqlite` e `real_estate.sqlite`**, tentativa de troca atômica por symlink (TOCTOU), travessia `..`, caixa mista (Win/macOS), FIFO/pipe Unix e chamada com `VaultSession` bloqueada.
4. **Auditoria operacional (`COR-08`, se existirem instalações reais):** inspecionar `managed-pins.json` buscando nomes, tamanhos ou hashes SHA-256 compatíveis com `devos_vault.sqlite` / `real_estate.sqlite` / `config` *(registrando que ausência em `managed-pins.json` não prova ausência de publicação passada com `pin=false`, e `unpin` não apaga cópias já replicadas por terceiros na DHT/IPFS)*.

---

## 0. Inventário do Repositório Atual, Edições, Divergências Corrigidas e Tecnologias

### 0.1 Escopo de Edições e Fronteira Arquitetural Storage vs. IPFS

> **Decisão Arquitetural Fundamental:** O **`storage_manager`** é o único dono das regras de custódia, criptografia, catálogo SQLCipher, integridade, backups e recuperação. O módulo **`ipfs`** (Kubo local + cliente PSA) atua estritamente como infraestrutura de transporte/disponibilidade descentralizada e publicação pública separada, sem jamais assumir propriedade sobre o catálogo privado.

| Edição | Identificador / Config | Escopo Storage v1 | Bancos SQLite |
| :--- | :--- | :--- | :--- |
| **DevOS Node** *(alvo comercial público)* | `br.aspp.devos.node` · `tauri.node.conf.json` · `vite --mode node` | **Versão comercial pública** alvo deste módulo de Armazenamento e Custódia | `devos_vault.sqlite` (cofre singleton: carteiras/DIDs + `storage_vault_header`) + **`storage.sqlite`** (SQLCipher, 16 tabelas, Fase 1A) |
| **DevOS Cockpit** *(edição interna Admin)* | `br.aspp.devos.cockpit` · `tauri.cockpit.conf.json` · `vite --mode cockpit` | **Fora do Storage na v1** *(decisão #45)*; mantém Cadastro Imobiliário administrativo e `InfrastructurePage`. **Isolamento em 4 camadas:** **(1)** capability `node-storage.json` referenciada apenas em `tauri.conf.json` e `tauri.node.conf.json` (com teste de exclusão no Cockpit em `security_tests.rs`, espelhando `test_node_edition_excludes_cockpit_real_estate_capability:287-318`), enquanto `"core:event:allow-listen"` e `"core:event:allow-unlisten"` ficam em `desktop-vault.json` (`src/app/mount.tsx:1-36` monta `AppBootstrapProvider` nas duas edições); **(2)** `storage.sqlite` e comandos de Storage registrados apenas em `!is_cockpit` (`lib.rs:248-262`), adicionados **somente na fase em que são implementados (zero stubs — `P1-07`)**; **(3)** `ipfs_list_managed_pins` / `pinning.rs` usa `app.try_state::<StorageDatabase>()` com fallback para `managed-pins.json` no Cockpit; **(4)** desacoplar `/devos/ipfs` em `src/app/editions/edition.cockpit.ts:88-131` na Fase 1B *(decisão #45b)* | `devos_vault.sqlite` + `real_estate.sqlite` (inicializado exclusivamente quando `is_cockpit == true` em `src-tauri/src/lib.rs:229`). Bloqueio físico/caminhos, CSP, testes SQLCipher e `pnpm build:cockpit` cobrem ambas as edições |

### 0.2 Stack e Tecnologias (Existentes Verificadas vs. A Adicionar por Fase)

| Camada | Já Existe no Repositório (Verificado) | A Adicionar / Alterar por Fase |
| :--- | :--- | :--- |
| **Desktop Runtime** | **Tauri `2.12.1`** (`@tauri-apps/api ^2.2.0`, `@tauri-apps/cli ^2.12.1`), `tauri-build 2.7.1`, `tauri-plugin-log 2` (`lib.rs:141-150`: `Info` em debug, `Warn` em release). Sem eventos Tauri nem `core:event:*` hoje. | **Saneamento:** `tauri-plugin-dialog = "2"` (uso **exclusivo no Rust**, sem `dialog:*` nas capabilities)<br>**Fase 1A:** `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em `desktop-vault.json` (nunca `allow-emit` nem `default`; `capabilities/default.json` permanece vazio); criar `node-storage.json` (só Node, crescendo fase a fase sem stubs); eventos `storage://*` e fila Tokio com semáforos/orçamento<br>**Fase 2:** liberar `devos-preview:` e `http://devos-preview.localhost` na CSP (`img-src`, `media-src`, `connect-src`) nas **3** configs + CORS estrito, `Cache-Control: no-store` e capability tokens de 256 bits no `register_asynchronous_uri_scheme_protocol` |
| **Backend Rust** | Rust `edition = "2024"`, `rust-version = "1.92"` (`rustc 1.99.0`), `tokio 1` (`sync`, `macros`, `fs`, `io-util`, `net` — **SEM `time`**), `tokio-util 0.7`, `reqwest 0.12` (`rustls-tls`, `multipart`, `stream`), `serde 1.0`, `thiserror 2.0`, `chrono 0.4`, `uuid 1` (`v4`), `dirs 6`, `open 5`, `sysinfo 0.33`, `url 2.5` | **Saneamento / Fase 1A:** adicionar feature **`"time"`** em `tokio` (timeouts, backoff com jitter, timer de inatividade)<br>**Fase 2:** crate **`tar`** (TAR PAX POSIX.1-2001) para `.dvbackup`<br>**Fase 3:** **`zstd`** para compressão de snapshots + `ProviderEndpointValidator` anti-SSRF sobre `reqwest` + `url`<br>**Fase 4:** crate **`cid`** (normalização CIDv0↔v1) |
| **Criptografia** | `aes-gcm 0.10` *(sem `stream`)*, `argon2 0.5`, `bip39 2.1` (`rand`, `zeroize`), `zeroize 1.8`, `sha2 0.10`, `hmac 0.12`, `ring 0.17`, `rand 0.8`, `base64 0.22`, `hex 0.4`, `bs58 0.5`. **`VaultCrypto::encrypt_with_aead` (`encryption.rs:32`) impõe `MAX_PLAINTEXT_BYTES = 16 MiB`** | **Fase 1A:** `HMAC-SHA256` (`hmac 0.12` já existente) com `DEVOS/STORAGE_MANIFEST/V2` para autenticar `backup-manifest.json` (`P0-02`)<br>**Fase 2:** habilitar `features = ["stream"]` em `aes-gcm` (`EncryptorBE32`/`DecryptorBE32`) + helper `Aes256Gcm` dedicado para `manifest.enc` (`<= 64 MiB`) e Snapshot (`<= 128 MiB`) |
| **Banco de Dados** | `rusqlite = { version = "0.32", features = ["bundled"] }`; `local_database.rs:1568-1589` usa `VACUUM INTO ?1` em `devos_vault.sqlite` | **Saneamento:** trocar para **`["bundled-sqlcipher-vendored-openssl", "backup"]`** (substituindo `"bundled"`; validar Perl no CI Windows e testar round-trip `VACUUM INTO` em `devos_vault.sqlite`) |
| **IPFS / Kubo** | Instalado pelo usuário (`daemon.rs:367-433`); schemas Kubo `v0.43.1` | **v1:** manter Kubo instalado pelo usuário com verificação de versão mínima (`>= 0.43.0`) e orientação na UI *(decisão #44)* |
| **Frontend Web** | React `19.1.1`, TypeScript `6.0.2`, Vite `8.0.8`, React Router `7.9.3`, `zod 3.25.76`, `pdfjs-dist 6.5.438`, `@iconify/react 6.0.2`, `sonner 2.0.7`, `vitest 4.1.10`, `dependency-cruiser 16.10.3` | **Saneamento:** corrigir `PdfViewerLayout.tsx:330`, remover mocks/paths livres, atualizar bridges (`vault-bridge`, `wallet-bridge`, `real-estate-bridge`)<br>**Fase 2:** configurar `pdfjs-dist` com `enableScripting: false` e `isEvalSupported: false` (`P1-12`) e taxonomia visual de 3 estados (`P2-11`) |

### 0.3 Inventário Factual do Código Existente (Verificado por `arquivo:linha`)

| Área | Arquivos Reais no Repositório | O Que Existe Hoje (Fatos Confirmados) | Diretriz Obrigatória para o Agente |
| :--- | :--- | :--- | :--- |
| **Cofre, Chaves & Migração v1→v2** | `src-tauri/src/modules/vault/encryption.rs`, `access_control.rs`, `commands/vault_commands.rs`, `storage/local_database.rs`, `storage/migrations.rs` | `Argon2idV2Profile1` (64 MiB, t=3, p=1, v=0x13), `WrappedDekEnvelope`, `KdfProfile::validate_and_decode` (`encryption.rs:125-157`), `AadDomain` (`MAGIC = *b"DEV0"`, `FORMAT_VERSION = 2u16 BE`, tags `0x01..0x07` em `encryption.rs:194-269`). `Subkeys` (`encryption.rs:278-281`): `DEVOS/{WALLETS,IDENTITY,SSI,BACKUP}/V2`. `rotate_vault_password` (`vault_commands.rs:892-942`) e `migrate_v1_to_v2` (`local_database.rs:1239`) existem. `migrations.rs` para na **Migração 5** (`pii_envelope`, linhas `156-165`). `devos_vault.sqlite` é singleton (`LocalDatabase { db_path }` fixo em `local_database.rs:195-202`), e `vault_header_v2` (`migrations.rs:103-108`) não tem `vault_id`. | **JAMAIS** alterar os 4 rótulos HKDF existentes! Adicionar `DEVOS/STORAGE_WRAP/V2` (DEK→wrap) e derivar `DEVOS/STORAGE_{DATA,DB,MANIFEST}/V2` da `SMK`. Criar `SmkRecoveryEnvelope` próprio (Fase 2). Gerar `vault_id` e `writer_device_id` (`Uuid::new_v4()`) + `last_manifest_seq` em `storage_vault_header` (Migração 6, Fase 1A). Preservar `SMK` em `restore_vault_backup_native` (inclusive pós-rotação de senha). Restringir `targetVaultPolicy` v1 a união discriminada `'clean' \| 'replace_storage_only'`. |
| **Sessão de Cofre & Concorrência** | `src-tauri/src/modules/vault/access_control.rs:300-481` | `VaultSession::lock()` fecha `admission_closed = true`, **aguarda em `drain_cvar` até `active_operations == 0`**, zera `state.dek = None`, avança `epoch` monotônico. `lock_vault` purga `GLOBAL_CREATION_STORE`. | Implementar coordenador único **`lock_all_sessions(reason)`** + **`StorageKeyLease` RAII por bloco de 1 MiB** (`P0-03`): workers nunca seguram `VaultOperationGuard` nem mantêm cópias de chaves fora de um lease curto; zeroização só ocorre com `active_leases == 0` e conexões SQLCipher fechadas. |
| **Erros IPC & Logs** | `src/platform/tauri/contracts/ipc-errors.ts`, `core/tauri-errors.ts`, `src-tauri/src/lib.rs:141-150` | `IpcError` (8 categorias + sanitização regex de `words`/`recovery_phrase`/`password`/`token` em `ipc-errors.ts:62-71`) + `TauriErrorMapper`. Logs via `tauri-plugin-log`. | Mapear prefixos `STORAGE_ERR_*` para `IpcError`/`TauriErrorMapper`. **Nunca** logar nomes de arquivos, caminhos pessoais, tokens, senhas ou palavras de recuperação (LGPD). |
| **Primitivas Atômicas & `O_NOFOLLOW`** | `src-tauri/src/modules/ipfs/content.rs`, `storage/local_database.rs:1674-1680` | `TempFileCleanupGuard`, `HashingAsyncReader`, `atomic_rename_noreplace` (`renameat2` / `renamex_np` / `MoveFileExW`) + fallback `hard_link`, `canonicalize_deepest_existing_ancestor` (`content.rs:300-317`) e `O_NOFOLLOW` (`local_database.rs:1674-1680`). | Endurecer `content.rs` já na Etapa 0 com `O_NOFOLLOW`/reparse check + identidade física `(dev, ino)` / `FILE_ID_128` + `TokioFile::from_std` (`P0-01`); extrair para `src-tauri/src/shared/fs_atomic.rs` na Fase 1A propagando erro de `fsync` do diretório pai. |
| **Preview de Documentos (Typst)** | `src-tauri/src/modules/documents/preview_store.rs` | `DocumentPreviewStore` em RAM (16 entradas, 64 MiB, TTL 30 min com `MonotonicClock` injetável + `ExportReservation` RAII). | Reaproveitar **apenas** o padrão `MonotonicClock` e *guards* RAII em `preview_protocol.rs` (streaming por capability tokens de 256 bits, TTL 10 min, máx. 8 sessões, revogação instantânea em `lock_all_sessions` — `P1-12`). |
| **Motor IPFS / Kubo & Comandos** | `src-tauri/src/modules/ipfs/{client,daemon,pinning,integrity,models}.rs`, `commands/ipfs_commands.rs` | 15 comandos IPC. Catálogo `managed-pins.json` chaveado por `(cid, repo_context)` (`models.rs:455-466`). `safe_unpin` (`pinning.rs:326-367`) exige `confirm_shared_repo_unpin` e `force_external_unpin`. 105 testes em `ipfs_integration_tests.rs`. | Manter `KuboClient` e `DaemonManager` desacoplados do motor de custódia. Preservar `force_external_unpin` + `confirm_shared_repo_unpin`. Na Fase 1B, migrar `managed-pins.json` no Node e manter fallback via `app.try_state::<StorageDatabase>()` no Cockpit. |
| **Telas, Edições & Hooks Existentes** | `src/modules/ipfs/`, `src/pages/devos/infrastructure-page.tsx`, `src/app/editions/edition.{node,cockpit}.ts`, `src/app/router/app-router.tsx` | Montadas em ambas as edições (`edition.node.ts:95-106`, `edition.cockpit.ts:88-131`): `IpfsView`, `IpfsFileManagerView` (`uploadFile` em `219,333`) e `InfrastructurePage` (`useIpfsStorage` em `64,86-94`). 6 componentes não montados em nenhuma rota. | Limpar mocks/paths livres de `IpfsFileManagerView` e `IpfsView` no Saneamento; remover os 6 componentes sem rota; desacoplar `/devos/ipfs` do Cockpit na Fase 1B; manter `InfrastructurePage` verde nas duas edições. |
| **Diálogos Nativos & Sessões Efêmeras** | `real_estate_commands.rs:101-142`, `vault_commands.rs:750,822`, `wallet_commands.rs:94-120,712,782,802`, `src/platform/tauri/**` | `select_spreadsheet_file` usa `zenity`/`kdialog`. Backups do cofre acoplam sidecar `.manifest.json`. Carteiras já usam `CreationSessionStore` efêmero em RAM com `ZeroizeOnDrop`. | Migrar seletores para `tauri-plugin-dialog = "2"` no Rust (extensão `.devosvault` + validação do sidecar `.manifest.json`); reutilizar o padrão de sessão efêmera em RAM (`TTL 5 min` + purge no lock) para geração/rotação da Storage Recovery Key (`P0-05`). |

### 0.4 Metas Volumétricas, Escopo Operacional e Governança (v1)

- **Limites operacionais alvo da v1** *(decisão #19)*: até **100.000 arquivos**, **500 GB** totais sob custódia e **20 GB por arquivo individual**, sustentados pelo orçamento estrito de recursos da Seção 5.4 (`P1-11`).
- **Primeira entrega utilizável por cliente** *(decisão #18)*: importar, cifrar e fazer backup local (`.dvbackup` + restauração em máquina limpa) — homologada ao fim da **Fase 2**.
- **Provedores remotos v1:** Google Drive (`drive.file` com OAuth 2.0 + **PKCE `S256`**, Fase 3) e **Pinata** como primeiro provedor IPFS Pinning Service API com conta do próprio usuário e validação `ProviderEndpointValidator` anti-SSRF (Fase 4).
- **Governança de repositório:**
  - Branch única `main` — **nunca** criar novas branches e **nunca** executar `git push` automaticamente; seguir **1 arquivo criado/modificado = 1 commit atômico** usando **`pnpm`**.
  - **Sincronização obrigatória de IPC & ACL sem stubs (`P1-07`):** toda adição/remoção de comando atualiza `commands/*.rs`, `src-tauri/src/lib.rs` (`!is_cockpit` para comandos de Storage), `src-tauri/build.rs` (`TAURI_APP_COMMANDS`) e capabilities (`desktop-vault.json` para cofre/IPFS + apenas `core:event:allow-listen`/`allow-unlisten`; `node-storage.json` exclusiva do Node para comandos de Storage **já implementados naquela fase** — proibido registrar comandos futuros sem implementação real; manter `capabilities/default.json` vazio; nunca conceder `dialog:*`, `core:event:allow-emit`, `core:event:default` nem `fs` livre).
  - **Validação obrigatória por entrega:** `pnpm check:arch`, `pnpm lint`, `pnpm ts:check`, `pnpm test`, `pnpm build:node`, `pnpm build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test` e `cargo clippy` (em `src-tauri`).

---

## 1. Objetivo, Princípios Invioláveis e Taxonomia Visual de Custódia

Catalogar, proteger com criptografia local e sincronizar arquivos da máquina (via Google Drive e rede IPFS via PSA) sem perda de dados.

1. **Nada é removido da máquina sem cópia recuperável e comprovada.**
2. **Toda sincronia sai cifrada com nomes opacos.** Compartilhar em aberto é uma ação separada (**“Publicar (Público)”**) com consentimento explícito, confirmação nativa e aviso de irreversibilidade.
3. **Ausência de um arquivo ou volume nunca é interpretada como ordem de exclusão remota.**
4. **Toda operação longa é interrompível e retomável** após queda de energia, fechamento do app, bloqueio automático por inatividade ou logout — **sem jamais travar `VaultSession::lock()` nem acessar chaves após zeroização (`P0-03`)**.
5. **Isolamento criptográfico, separação de caminhos locais e *Single-Writer* v1:** este módulo opera com sua própria chave mestra (**`SMK`**), isola caminhos físicos locais na tabela não-sincronizada `local_file_sources` (`P1-02`) e enforceia escrita por 1 computador por vez com `writer_device_id` e objetos de snapshot imutáveis (`P1-01`). Carteiras e DIDs permanecem isolados sob a `DEK` em `devos_vault.sqlite`, e `restore_vault_backup_native` **preserva sempre a `SMK` atual**.
6. **Taxonomia visual obrigatória na UI (`P2-11` — proibição de falsa sensação de segurança):** arquivos em `PLAIN_MANAGED` **nunca** podem exibir o rótulo `"Protegido"`. Toda listagem e detalhe na interface deve usar exatamente os 3 estados visuais:
   - **`Importado (Sem Criptografia)`** → `PLAIN_MANAGED` *(aviso explícito: legível no disco local se o computador for acessado)*;
   - **`Protegido (Criptografado Local)`** → `ENCRYPTED` + `LOCAL_ONLY`;
   - **`Protegido & Sincronizado`** → `ENCRYPTED` + ` >= 1` réplica remota `SYNCED` / `PINNED` verificada.

---

## 2. Diagrama de Arquitetura do Módulo

### 2.1 Visão Estrutural em Camadas (Separando Motor Storage e Infraestrutura IPFS)

```text
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ CAMADA 1 — INTERFACE REACT (`src/modules/ipfs/presentation/` + `InfrastructurePage`)   │
│                                                                                        │
│  [Storage Overview — Node]    [Gerenciador de Arquivos — Node] [Fluxos Dedicados]      │
│   • Cards: Local/Drive/IPFS    • Selos: Importado / Protegido / • Onboarding & Scanner │
│   • Painel Integridade/Recup.    Protegido & Sincronizado       • Kit Recovery (efêmero│
│   • Gráfico Atividade Real     • Preview Seguro / Exportar        em RAM, zero store)  │
│   • Progresso Real da Fila     • Lixeira / Versões / Original   • Restaurar sem Cofre  │
│  [InfrastructurePage — Node & Cockpit: Telemetria Kubo, Bandwidth, Swarm Peers]        │
└──────────────────┬──────────────────────────────────────────────────┬──────────────────┘
                   │ Tauri IPC (IDs opacos + Eventos `storage://*`)   │ Protocolo Assíncrono
                   │ ACL: `desktop-vault` + `node-storage` (só Node)  │ `devos-preview://<256b-tok>`
                   │ (Diálogos nativos abrem DENTRO do Rust)          │ CORS estrito + no-store
                   ▼                                                  │ Revogado no lock!
┌─────────────────────────────────────────────────────────────────────┴──────────────────┐
│ CAMADA 2 — FRONTEND BRIDGE (`src/platform/tauri/`)                                     │
│   • `core/tauri-errors.ts` + `contracts/ipc-errors.ts` (`IpcError` / redação segredos) │
│   • `storage/storage-bridge.ts` (contratos discriminados RestoreTargetPolicy)          │
│   • `ipfs/ipfs-bridge.ts` (Kubo, telemetria, daemon, publicação pública separada)      │
└────────────────────────────────────────────┬───────────────────────────────────────────┘
                                             ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ CAMADA 3 — RUST CORE (`src-tauri/src/`)                                                │
│                                                                                        │
│  ┌────────────────────────────────────┐   ┌──────────────────────────────────────────┐ │
│  │ COMANDOS IPC (`commands/`)         │   │ SESSÃO PRÉ-COFRE (`restore_session.rs`)  │ │
│  │  • `storage_commands.rs` (!cockpit)│   │  • Roda SEM cofre aberto (!cockpit)      │ │
│  │  • `ipfs_commands.rs` (+VaultSess  │   │  • Credenciais pré-cofre 100% em RAM     │ │
│  │    `_inner` + fallback Cockpit)    │   │  • União discriminada: clean | replace   │ │
│  │  • `vault_commands.rs` (+SMK/Rec)  │   └────────────────────┬─────────────────────┘ │
│  └─────────────────┬──────────────────┘                        │                       │
│                    └──────────────────────┬────────────────────┘                       │
│                                           ▼                                            │
│  ┌──────────────────────────────────────────────────────────────────────────────────┐  │
│  │ STORAGE CORE & MANAGER (`modules/storage_manager/` — DONO DA CUSTÓDIA)           │  │
│  │  [session.rs]        [scanner.rs]       [custody.rs]        [stream_crypto.rs]   │  │
│  │  `lock_all_sessions` Mesma partição,    Cópia verificada,   `.devosenc` v1 +     │  │
│  │  `StorageKeyLease`   sem FIFO/device,   cópia→hash ANTES de helper AEAD >16 MiB  │  │
│  │  RAII por bloco 1MiB prof<=64, lote 500 unlink do original  (64/128 MiB)         │  │
│  │                                                                                  │  │
│  │  [job_queue.rs]      [catalog_sync.rs]  [local_backup.rs]   [preview_protocol.rs]│  │
│  │  Orçamento CPU/RAM/  Single-writer ID + Manifesto externo   Tokens 256b + TTL    │  │
│  │  I/O/SQLCipher WAL   Snapshot imutável  autenticado por     10m + max 8 + CORS + │  │
│  │  + journal 9 passos  + merge LOCAL_ONLY HMAC-SHA256 + seq   no-store + PDF sem JS│  │
│  │                                                                                  │  │
│  │  [providers/endpoint_validator.rs]  [providers/google_drive.rs]  [ipfs_psa.rs]   │  │
│  │  HTTPS:443, allowlist PSA, DNS pin  OAuth2 PKCE S256 + If-Match  Pinata PSA      │  │
│  │  anti-SSRF/rebinding, sem redirect  Access RAM / Refresh AEAD    Token AEAD      │  │
│  └─────────┬───────────────────────────────────┬──────────────────────────┬─────────┘  │
│            │                                   │                          │            │
│  ┌─────────┴───────────────────┐   ┌───────────┴──────────────┐  ┌────────┴─────────┐  │
│  │ `shared/fs_atomic.rs`       │   │ `modules/vault/`         │  │ `modules/ipfs/`  │  │
│  │  • `O_NOFOLLOW` + Reparse   │   │  • DEK (Wallets/ID/SSI)  │  │ (TRANSPORTE P2P) │  │
│  │  • `(dev,ino)`/`FILE_ID_128`│   │  • SMK (256b Storage)    │  │  • KuboClient    │  │
│  │  • `TokioFile::from_std`    │   │  • HKDF → data/db/manif. │  │  • DaemonManager │  │
│  │  • `fsync` propagando erro  │   │  • SmkRecoveryEnvelope   │  │  • Pinning/Integ │  │
│  └─────────────────────────────┘   └───────────┬──────────────┘  └──────────────────┘  │
└────────────────────────────────────────────────┼───────────────────────────────────────┘
                                                 ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ PERSISTÊNCIA LOCAL (`devos_vault.sqlite` singleton + `storage.sqlite` SQLCipher 16 tab │
│ + `backup-manifest.json` HMAC + `last_manifest_seq` + `store/managed` e `encrypted`)   │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

### 2.2 Diagrama Mermaid

```mermaid
flowchart TB
    subgraph UI["Camada 1 - Interface React"]
        OV["Storage Overview + Painel Integridade e Recuperacao (Node)"]
        FM["Gerenciador de Arquivos: Importado | Protegido | Sincronizado (Node)"]
        INF["Infraestrutura No Kubo (Node e Cockpit)"]
        RST_UI["Restaurar sem Cofre: clean | replace_storage_only"]
    end

    subgraph BRIDGE["Camada 2 - Tauri IPC, ACL e Protocolo"]
        IPC["StorageBridge e IpfsBridge (Contratos Discriminados, Zeroizando Palavras)"]
        PROTO["devos-preview://256b-token (Async, CORS estrito, no-store, Range 206)"]
    end

    subgraph CORE["Camada 3 - Storage Core vs Infra IPFS"]
        SESS["session.rs: lock_all_sessions + StorageKeyLease RAII por 1 MiB"]
        CMD["storage_commands.rs (!is_cockpit, sem stubs), ipfs_commands.rs (_inner), vault_commands.rs"]
        RSESS["restore_session.rs (pre-cofre, tokens 100% RAM)"]

        subgraph SM["modules/storage_manager/ (Dono da Custodia)"]
            SCAN["scanner.rs (mesmo volume, sem FIFO/device, prof 64)"]
            CUST["custody.rs (copia->hash->verifica replica->unlink original)"]
            CRYP["stream_crypto.rs (.devosenc v1 + AEAD 64/128 MiB)"]
            PREV["preview_protocol.rs (token 256b, TTL 10m, revogacao no lock)"]
            JOBS["job_queue.rs + journal.rs (orcamento RAM/IO + 9 passos crash-safe)"]
            CSYNC["catalog_sync.rs (writer_device_id + Snapshot imutavel + merge)"]
            LBAK["local_backup.rs (backup-manifest.json c/ HMAC-SHA256 + anti-rollback)"]
            EVAL["providers/endpoint_validator.rs (HTTPS:443, DNS pin anti-SSRF, no-redirect)"]
        end

        FS["shared/fs_atomic.rs (O_NOFOLLOW + dev/ino e FILE_ID_128 + from_std)"]
        VAULT["modules/vault/ (DEK isolada vs SMK + last_manifest_seq)"]
        IPFSMOD["modules/ipfs/ (Transporte Kubo RPC + Publicacao Publica Separada)"]
    end

    subgraph LOCAL["Camada 4A - Persistencia Local"]
        LDB[("devos_vault.sqlite (DEK + storage_vault_header)")]
        SDB[("storage.sqlite (SQLCipher: 16 tabelas c/ local_file_sources)")]
        BMAN[("db/backups/backup-manifest.json (HMAC-SHA256)")]
        BLOBS[("store/managed e store/encrypted (.devosenc v1)")]
    end

    subgraph REMOTE["Camada 4B - Provedores Remotos"]
        GDRIVE["Google Drive API (OAuth2 PKCE S256 + Snapshots Imutaveis)"]
        IPFS_PSA["IPFS PSA Pinata (HTTPS Allowlist + Kubo/Gateway validado)"]
    end

    OV & FM & INF --> IPC
    FM -.-> PROTO
    RST_UI --> IPC
    IPC --> CMD & RSESS
    CMD --> SESS
    PROTO --> PREV --> SESS
    SESS --> VAULT
    CMD --> SCAN & CUST & CRYP & PREV & JOBS & CSYNC & LBAK
    RSESS --> CSYNC & LBAK & EVAL & VAULT
    CSYNC --> EVAL --> GDRIVE & IPFS_PSA
    IPFS_PSA <--> IPFSMOD
    CUST & CRYP & LBAK & SCAN --> FS
    VAULT --> LDB
    SCAN & CUST & JOBS & CSYNC & LBAK --> SDB
    LBAK --> BMAN
    CUST & CRYP & LBAK --> BLOBS
```

---

## 3. Mapa Completo de Arquivos do Módulo (Alinhado Fase a Fase Sem Stubs — `P1-07`)

### 3.1 Frontend (`src/`)

| Caminho | Situação Real | Fase | Papel |
| :--- | :--- | :--- | :--- |
| `src/shared/components/pdf-viewer/PdfViewerLayout.tsx` | Existente *(falha linha 330)* | **Saneamento** | Corrigir `theme.vars?.borders.subtle ?? theme.palette.divider`; na Fase 2 garantir configuração `pdfjs-dist` com `enableScripting: false` e `isEvalSupported: false` (`P1-12`) |
| `src/app/bootstrap/app-bootstrap-provider.tsx` | Existente *(Node e Cockpit)* | **Fase 1A** | Timer configurável de **bloqueio automático por inatividade** (padrão 15 min) invocando `lock()` + escuta de `storage://vault-locked` |
| `src/modules/ipfs/presentation/views/ipfs-view.tsx` | Existente (`/devos/ipfs`) | Saneamento → 1B → 2 → 3 | Remove mocks no Saneamento; liga a `storage_get_overview`, `storage_get_activity_series`, painel de integridade/fila (`UX-01,03,05`) na Fase 1B, painel de recuperação (`UX-02`) na Fase 2 e diagnóstico de provedores (`UX-06`) nas Fases 3–4 |
| `src/modules/ipfs/presentation/views/ipfs-file-manager-view.tsx` | Existente (`/devos/ipfs/:providerId`, linhas 219 e 333) | Saneamento → 1B → 2 → 3 | **Saneamento:** remove `INITIAL_FOLDERS`/`INITIAL_FILES` e path livre; aciona `ipfs_publish_public`, `ipfs_download_public_native` e `ipfs_unpin_cid`. **1B→3:** catálogo, versões (`UX-04`), taxonomia visual de 3 selos (`Importado (Sem Criptografia)` / `Protegido (Criptografado Local)` / `Protegido & Sincronizado` — `P2-11`), preview, lixeira, `.dvbackup`, sync e remoção segura de original |
| `src/modules/ipfs/presentation/components/{ipfs-storage-providers,ipfs-data-activity-card,ipfs-storage-overview-card}.tsx` | Existentes | Saneamento → 1B → 4 | Remover cotas fictícias, `PERIOD_SERIES` e `DEFAULT_CATEGORIES`; estados vazios honestos no Saneamento e dados reais na Fase 1B+ |
| `src/pages/devos/infrastructure-page.tsx` + painéis de telemetria Kubo | Existentes *(Node e Cockpit)* | **Regressão em todas as fases** | Mantidas intactas e cobertas por `infrastructure-page.spec.tsx` nas duas edições |
| `src/modules/ipfs/presentation/components/{ipfs-upload-panel,ipfs-file-list,ipfs-node-status,ipfs-pinning-status,ipfs-daemon-metric,storage-proof-card}.tsx` | Existentes *(sem rota)* | **Saneamento** | Remover componentes não montados (incluindo `StorageProofCard`) e limpar `src/modules/ipfs/index.ts` |
| `src/modules/ipfs/hooks/use-ipfs-storage.ts` | Existente | Saneamento | Trocar `uploadFile`/`downloadFile` por `publishPublic`/`downloadPublicNative` e manter ambas as flags de `unpinCid` |
| `src/modules/ipfs/hooks/use-storage-{catalog,jobs,restore}.ts` | **Novos** | Fase 1B → 4 | Hooks reativos do catálogo, fila (`storage://*`) e restauração pré-cofre *(limpando `recoveryWords` do estado local imediatamente após submit/cancel/unmount/lock — `P0-05`)* |
| `src/app/editions/edition.cockpit.ts` | Existente *(linhas 88–131)* | **Fase 1B** | Desacoplar `/devos/ipfs` do Cockpit *(decisão #45b)* mantendo `InfrastructurePage` em `/devos/infrastructure` |
| `src/platform/tauri/vault/vault-bridge.ts`, `wallets/wallet-bridge.ts`, `real-estate/real-estate-bridge.ts` | Existentes | **Saneamento → 1A** | Migrar para `export_vault_backup_native`/`restore_vault_backup_native` (com `backupPassword?: string`) e `select_spreadsheet_file` via `tauri-plugin-dialog` |
| `src/platform/tauri/contracts/ipc-errors.ts` & `core/tauri-errors.ts` | Existentes | **Fase 1A** | Mapear `STORAGE_ERR_*` em `IpcError`/`TauriErrorMapper` preservando sanitização de segredos |
| `src/platform/tauri/ipfs/{ipfs-bridge,contracts/ipfs-contracts}.ts` | Existentes | Saneamento | Expor `publishPublic`, `downloadPublicNative` e `unpinCid` |
| `src/platform/tauri/storage/{storage-bridge,contracts/storage-contracts}.ts` | **Novos** | Fase 1A → 5 | Contratos e bridge crescendo fase a fase (sem stubs), com `RestoreTargetPolicy` discriminado (`P1-05`) |
| `src/test/{ipfs-module,ipfs-pinning-readiness-section,infrastructure-page,documents-and-reports}.spec.tsx` + **`storage-module.spec.tsx` (novo)** | Existentes + **Novo** | Saneamento → 4 | Testes de regressão + suíte de UI/hooks do Storage (incluindo higiene de memória das 24 palavras, 3 selos visuais e acessibilidade de foco/teclado `UX-07`) |

### 3.2 Backend Rust (`src-tauri/src/` & `.github/`)

| Caminho | Situação Real | Fase | Papel |
| :--- | :--- | :--- | :--- |
| `.github/workflows/ci.yml` | Existente (`ubuntu-latest`, linhas 1–110) | **Saneamento** | Estender com `windows-latest` + Perl para SQLCipher vendored (e `macos-latest` se confirmado na §13.2 #4 — `ARQ-14`), preservando `build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test --verbose` e `cargo clippy` |
| `src-tauri/Cargo.toml` | Existente | Saneamento → 4 | **Saneamento:** `tauri-plugin-dialog = "2"`, `tokio` feature `"time"`, `rusqlite` features `["bundled-sqlcipher-vendored-openssl", "backup"]`. **Fase 2:** `aes-gcm` feature `"stream"` + `tar`. **Fase 3:** `zstd`. **Fase 4:** `cid` |
| `src-tauri/build.rs`, `capabilities/desktop-vault.json`, **`capabilities/node-storage.json` (novo)** | Existentes + **Novo (F1A)** | Saneamento → 5 | `desktop-vault.json` recebe apenas `"core:event:allow-listen"` e `"core:event:allow-unlisten"` na Fase 1A; `node-storage.json` (só Node) recebe **apenas os comandos implementados em cada fase (`P1-07`)**: `allow-storage-*` locais na F1A/1B, `allow-vault-*recovery*` + `.dvbackup`/cripto/preview na F2, Drive na F3, IPFS PSA na F4, volumes na F5 |
| `src-tauri/tauri.conf.json`, `tauri.node.conf.json`, `tauri.cockpit.conf.json` | Existentes | Fase 1A → 2 | **Fase 1A:** incluir `"node-storage"` só em `tauri.conf.json` e `tauri.node.conf.json`. **Fase 2:** liberar `devos-preview:` e `http://devos-preview.localhost` em `img-src`, `media-src` e `connect-src` (`csp` e `devCsp`) nas **3** configs |
| `src-tauri/src/lib.rs` | Existente | Saneamento → 5 | Registrar `tauri_plugin_dialog::init()`, inicializar `StorageDatabase`/`StorageSession` só em `!is_cockpit` e conectar `RunEvent::Exit` / bloqueio ao coordenador `lock_all_sessions` |
| `src-tauri/src/modules/ipfs/content.rs` | Existente | **Etapa 0** → 1A | **Etapa 0:** bloqueio de diretórios (`devos`, `node`, `cockpit`, `config_dir`, `~/.ipfs`, `$IPFS_PATH`) + `O_NOFOLLOW`/reparse check + identidade física `(dev, ino)` / `FILE_ID_128` + `TokioFile::from_std` (`P0-01`). **Fase 1A:** extrair para `shared/fs_atomic.rs` |
| `src-tauri/src/shared/fs_atomic.rs` | **Novo** | Fase 1A | Primitivas atômicas de arquivo, abertura `O_NOFOLLOW`/anti-reparse, extrator multiplataforma `PhysicalFileId`, guarda de arquivos internos protegidos e `fsync` de diretório pai propagando erro |
| `src-tauri/src/commands/ipfs_commands.rs` | Existente | **Etapa 0** → Saneamento → 1B → 4 | **Etapa 0:** `ipfs_*_inner(&VaultSession, ...)`. **Saneamento:** `DialogPort`, `ipfs_publish_public`, `ipfs_download_public_native`, confirmação em `ipfs_unpin_cid`. **Fase 1B:** fallback `app.try_state::<StorageDatabase>()` no Cockpit. **Fase 4:** trava *fail-closed* completa em `ipfs_unpin_cid` |
| `src-tauri/src/commands/real_estate_commands.rs` | Existente | **Saneamento** | Migrar `select_spreadsheet_file` para `DialogPort` / `tauri-plugin-dialog` |
| `src-tauri/src/commands/vault_commands.rs` | Existente | Saneamento → 1A → 2 → 4 | **Saneamento:** `export_vault_backup_native`/`restore_vault_backup_native` (`.devosvault` + sidecar `.manifest.json`, preservando `_inner`). **Fase 1A:** `backupPassword?: string`, retorno `(decrypted_sqlite, source_dek)` e preservação da `SMK` + roteamento de `lock_vault` por `lock_all_sessions`. **Fase 2:** 5 comandos `vault_*recovery*` (com sessão efêmera 5 min em RAM e `Zeroizing` — `P0-05`, `P1-07`) |
| `src-tauri/src/commands/storage_commands.rs` | **Novo** | Fase 1A → 5 | Comandos `storage_*` e `restore_*` adicionados progressivamente sem stubs (`P1-07`) |
| `src-tauri/src/modules/vault/encryption.rs` & `access_control.rs` | Existentes | Fase 1A → 2 | **Fase 1A:** `DEVOS/STORAGE_WRAP/V2`, `SMK`, `DEVOS/STORAGE_{DATA,DB,MANIFEST}/V2`, tags AAD `0x10..0x14`. **Fase 2:** `SmkRecoveryEnvelope` próprio |
| `src-tauri/src/storage/storage_database.rs` & `storage_migrations.rs` | **Novos** | Fase 1A | Pool controlado SQLCipher (`1` writer serializado + `<= 2` leitores WAL — `P1-11`), pragmas de integridade e SQL completo das **16 tabelas** com `CHECK`, `ON DELETE`/`ON UPDATE`, índices compostos/parciais e pré-seed de `volumes('internal')` e `provider_configs('google_drive','ipfs_psa')` (`P1-06`, `P1-09`) |
| `src-tauri/src/modules/storage_manager/session.rs` | **Novo** | Fase 1A | `StorageSession`, `StorageKeyLease` RAII por bloco de 1 MiB, barreira de admissão e coordenador único `lock_all_sessions` (`P0-03`) |
| `src-tauri/src/modules/storage_manager/{mod,models,journal,job_queue,custody}.rs` | **Novos** | Fase 1A → 3 | Modelos, máquina transacional `operation_journal` de 9 passos (`P1-08`), fila Tokio com semáforos/backpressure (`P1-11`), cópia verificada, deduplicação atômica (`BEGIN IMMEDIATE`), auto-reparo, lixeira e remoção de original *copy-verify-before-unlink* (`P1-03`) |
| `src-tauri/src/modules/storage_manager/local_backup.rs` | **Novo** | Fase 1A → 2 | **Fase 1A:** backups `auto`/`pre_restore` + `backup-manifest.json` autenticado com `HMAC-SHA256(storage_manifest_key)` e anti-rollback `last_manifest_seq` (`P0-02`). **Fase 2:** `.dvbackup` (TAR PAX + AEAD dedicado `<= 64 MiB`) e `restore_from_local_backup_native` |
| `src-tauri/src/modules/storage_manager/scanner.rs` | **Novo** | Fase 1B | Scanner endurecido (`P1-10`): mesma partição por padrão, bloqueia FIFOs/sockets/devices/symlinks/reparse/placeholders, prof. `<= 64`, lotes de `500`, Unicode e nomes reservados Windows |
| `src-tauri/src/modules/storage_manager/stream_crypto.rs` | **Novo** | Fase 2 | `.devosenc` v1 (`aead::stream`) + helper `Aes256Gcm` dedicado para payloads grandes (`64 MiB` / `128 MiB`) |
| `src-tauri/src/modules/storage_manager/preview_protocol.rs` | **Novo** | Fase 2 | Protocolo assíncrono `devos-preview://` com capability tokens aleatórios de 256 bits, TTL 10 min, máx. 8 sessões, revogação no lock, `Cache-Control: no-store`, CORS estrito, `Range 206` e guarda contra *image bombs* (`P1-12`) |
| `src-tauri/src/modules/storage_manager/{catalog_sync,restore_session}.rs` | **Novos** | Fase 2 → 4 | *Single-Writer* (`writer_device_id` + snapshots imutáveis — `P1-01`), Snapshot v1 (6 tabelas portáteis sem paths locais, normalizando `volume_id = 'internal'` — `P1-02`, `P1-06`), merge `adopt_remote` e sessão pré-cofre 100% em RAM (`P1-04`, `P1-05`) |
| `src-tauri/src/modules/storage_manager/providers/{mod,endpoint_validator,google_drive,ipfs_psa}.rs` | **Novos** | Fase 3 → 4 | **`endpoint_validator.rs` (`P0-04`):** HTTPS:443, allowlist PSA, DNS pinning anti-SSRF/rebinding, `redirect::Policy::none()`. **`google_drive.rs`:** OAuth2 PKCE `S256` + `If-Match`. **`ipfs_psa.rs`:** Pinata PSA + download Kubo/gateway validado |
| `src-tauri/src/modules/storage_manager/volumes.rs` | **Novo** | Fase 5 | Volumes externos só para blobs (`ONLINE` ↔ `OFFLINE_VOLUME`, trava FAT32 4 GB, realocação retomável) |
| `src-tauri/src/tests/{storage_*_tests,security_tests,ipfs_integration_tests}.rs` | Existentes + **Novos** | Etapa 0 → 5 | Suítes de segurança, *fault injection* em todos os passos do journal, adulteração de HMAC do manifesto, *hardlinks*/TOCTOU, anti-SSRF, fuzzing de parsers (TAR/`.devosenc`/Snapshot/caminhos) e estresse concorrente (`ARQ-15`) |

---

## 4. Modelo de Ameaças e Limites Declarados

| Ameaça | Resposta Arquitetural Consolidada na v2.9 | Limite Residual Declarado |
| :--- | :--- | :--- |
| Publicação de arquivos internos (`devos_vault.sqlite`, `real_estate.sqlite`, `~/.ipfs/config`) via caminho direto, symlink, *hardlink* ou corrida TOCTOU (`P0-01`) | **Etapa 0:** bloqueio de diretórios (`devos`, `node`, `cockpit`, `config_dir`, `~/.ipfs`, `$IPFS_PATH`) + abertura única `O_NOFOLLOW`/anti-reparse + **verificação de identidade física `(dev, ino)` / `FILE_ID_128` contra o conjunto de arquivos internos sensíveis** + streaming via `TokioFile::from_std` sem reabrir por caminho + `VaultSession` obrigatória | Um backup externo `.devosvault` previamente exportado pelo próprio usuário para pasta comum (ex.: `Downloads`) tem novo inode e pode ser selecionado se o usuário confirmar todos os avisos; embora cifrado, expõe `wrapped_dek` a tentativa offline contra a senha mestre (mitigado por bloquear a extensão `.devosvault` e `.dvbackup` em `ipfs_publish_public`) |
| Adulteração offline ou *rollback* de `backup-manifest.json` para forçar GC de blobs ou injetar caminhos de exclusão (`P0-02`) | `HMAC-SHA256` com `storage_manifest_key` (`DEVOS/STORAGE_MANIFEST/V2`) + contador monotônico `manifestSeq` validado contra `storage_vault_header.last_manifest_seq` + `fileName` restrito a regex local sem separadores de pasta; falha bloqueia GC e poda (*fail-closed*) | Se o arquivo físico de backup `.sqlite.bak` e o `storage.sqlite` forem ambos apagados no disco externo/interno, o GC preserva blobs órfãos, mas os metadados apagados exigem `.dvbackup` ou snapshot remoto |
| Uso residual de chaves em workers durante logout/auto-lock ou deadlock com `VaultSession::lock()` (`P0-03`) | Coordenador único `lock_all_sessions` + `StorageKeyLease` RAII adquirido apenas por bloco de 1 MiB; zeroização só executa após `admission_closed = true`, `active_leases == 0` e fechamento do SQLCipher | Uma syscall `fsync` em andamento em disco lento/USB conclui antes de a thread `spawn_blocking` encerrar (sem bloquear o reator Tokio) |
| SSRF, DNS rebinding ou vazamento de Bearer token via redirecionamento em endpoints PSA/Gateways (`P0-04`) | `ProviderEndpointValidator`: exige `https://` porta `443`, allowlist de hosts PSA na v1 (`api.pinata.cloud`), resolvedor DNS com *IP pinning* bloqueando faixas privadas/loopback/link-local/metadata e `redirect::Policy::none()` | Gateways públicos HTTPS válidos veem o CID requisitado e o IP do cliente quando usados como fallback ao Kubo local |
| Exposição das 24 palavras da Storage Recovery Key na WebView e no IPC (`P0-05`) | Sessão efêmera de geração/rotação em RAM (`TTL 5 min`, expurgada no lock), `Zeroizing` imediato no Rust, estado local efêmero no React (proibido Context/stores/`localStorage`/`IndexedDB`/logs/telemetria) + CSP estrita | **Limite residual v1:** durante digitação/exibição, as 24 palavras transitam pela memória JS da WebView; assume-se WebView não comprometida nesse instante (entrada nativa isolada prevista para v2) |
| Corrida de escrita entre 2 computadores (*Single-Writer* violado — `P1-01`) | `writer_device_id` por instalação + `writer_lease_epoch` no cabeçalho autenticado + snapshots imutáveis `snapshot-<seq>-<id>.dvss` (Drive) / pré-checagem de pins (Pinata), abrindo `CONFLICT` sem sobrescrita silenciosa | Não há merge automático multi-writer em tempo real na v1; divergência exige escolha explícita (`adopt_remote` ou `publish_local`) |
| Exclusão acidental de arquivo homônimo em outro PC ou propagação prematura de exclusão no OneDrive/Dropbox (`P1-02`, `P1-03`) | Caminhos locais ficam apenas na tabela não-sincronizada `local_file_sources` (restaurados ficam desvinculados); remoção de original faz **cópia → hash → checagem remota → verificação de identidade física inalterada → só então `unlink`** | Se o usuário confirmar explicitamente a remoção em pasta sincronizada com OneDrive/Dropbox, o `unlink` final propagará a remoção naquela nuvem conforme avisado |
| Provedor lê arquivos / Recovery Key comprometer Carteiras / Ataque offline à Senha Mestre | Blobs `.devosenc` v1 com nomes opacos; `SmkRecoveryEnvelope` embrulha **apenas a `SMK`** (256b de entropia BIP-39), nunca a `DEK` nem envelope de senha mestre | Tamanho e horário dos blobs visíveis ao provedor; perda simultânea do PC e da Recovery Key impede recuperar backup remoto mesmo lembrando a Senha Mestre |
| Cabeçalho malicioso / *zip bomb* / *rollback* remoto | Limites pré-alocação (`header <= 64 KiB`, `comp <= 128 MiB`, `descomp <= 256 MiB`), `SmkRecoveryEnvelope::validate_and_decode` antes de HKDF; `last_synced_snapshot_seq` bloqueia *rollback* em máquina já sincronizada | Em máquina limpa sem histórico local, provedor malicioso pode servir snapshot antigo válido (mitigado exibindo `snapshot_seq`, `writer_device_id` curto e `created_utc`) |
| Acesso ao disco com cofre bloqueado (`PLAIN_MANAGED` vs. `ENCRYPTED`) | `storage.sqlite` (SQLCipher) + `.devosenc` + auto-lock 15 min + taxonomia visual obrigatória `Importado (Sem Criptografia)` (`P2-11`) | Arquivos mantidos pelo usuário em `PLAIN_MANAGED` (`store/managed/`) continuam legíveis no disco local |
| Rotação da Recovery Key após comprometimento (`P2-12`) e exclusão no IPFS | Rotação em 2 etapas re-embrulha a `SMK` atual; `FEK` nunca vai no blob | Rotacionar a Recovery Key na v1 **não revoga** quem já possua a chave antiga + um snapshot antigo (revogação total de `SMK` + re-wrap de `FEKs` é evolução v2); `unpin` no IPFS não apaga cópias de terceiros |
| Preview malicioso ou enumeração de URLs em `devos-preview://` (`P1-12`) | Capability tokens CSPRNG de 256 bits vinculados a `(vault_epoch, object_id, mime)`, TTL 10 min, máx. 8 sessões, revogação instantânea no lock, `Cache-Control: no-store`, `nosniff`, `CSP: default-src 'none'; sandbox`, guarda contra *image bombs* e PDF.js sem scripts | Tipos fora da allowlist só abrem via exportação explícita |
| Malware com o cofre aberto / Resíduo de células flash SSD | Fora do escopo de software | `DEK`/`SMK` durante leases ativos residem no espaço de endereçamento do processo; exclusão lógica não sanitiza wear-leveling de SSD |

---

## 5. Hierarquia de Chaves Isolada, Sessão com Leases RAII, Orçamento de Recursos e Tokens

### 5.1 Diagrama de Derivação (Preservando 100% dos Rótulos HKDF Existentes)

```text
Senha Mestre ──Argon2idV2Profile1──▶ KEK_pwd ──AES-256-GCM (WrappedDekEnvelope)──▶ DEK (256 bits, RAM)
                                                                                     │
   ┌── HKDF-SHA256(salt=0^32, info="DEVOS/WALLETS/V2")      ──▶ wallets_key           (JÁ EXISTE — ISOLADA)
   ├── HKDF-SHA256(salt=0^32, info="DEVOS/IDENTITY/V2")     ──▶ identity_key          (JÁ EXISTE — ISOLADA)
   ├── HKDF-SHA256(salt=0^32, info="DEVOS/SSI/V2")          ──▶ ssi_key               (JÁ EXISTE — ISOLADA)
   ├── HKDF-SHA256(salt=0^32, info="DEVOS/BACKUP/V2")       ──▶ backup_key            (JÁ EXISTE — ISOLADA)
   └── HKDF-SHA256(salt=0^32, info="DEVOS/STORAGE_WRAP/V2") ──▶ storage_wrap_key ──embrulha──▶ SMK (256b CSPRNG)
                                                                                                 ▲
Storage Recovery Key (24 palavras BIP-39 → entropia 256b)                                        │
   └── HKDF-SHA256(salt=recovery_salt_32b, info="DEVOS/STORAGE_RECOVERY_KEK/V1") ──▶ KEK_rec ────┘
                                                                                      (SmkRecoveryEnvelope)
                                                                                                 │
   ┌── HKDF-SHA256(salt=0^32, info="DEVOS/STORAGE_DATA/V2")     ──▶ storage_key          (FEKs, snapshot, tokens, .dvbackup)
   ├── HKDF-SHA256(salt=0^32, info="DEVOS/STORAGE_DB/V2")       ──▶ storage_db_key       (SQLCipher PRAGMA key)
   └── HKDF-SHA256(salt=0^32, info="DEVOS/STORAGE_MANIFEST/V2") ──▶ storage_manifest_key (HMAC-SHA256 backup-manifest.json)

storage_key ──AES-256-GCM + AAD(0x11 || object_id)──▶ FEK (256b CSPRNG, única por content_object)
```

### 5.2 Especificação Binária Exata dos Envelopes, Domínios AAD (`0x10..0x14`) e Higiene da Recovery Key (`P0-05`)

Todos os novos domínios estendem o prefixo canônico de `src-tauri/src/modules/vault/encryption.rs:194-269` (`MAGIC = *b"DEV0"` + `FORMAT_VERSION = 2u16 BE` + `domain_tag: u8` + campos `u16 BE` length-prefixed, sem colidir com `0x01..0x07`):

| Tag | Domínio | Chave | Serialização Canônica Exata |
| :--- | :--- | :--- | :--- |
| `0x10` | `SmkRecoveryEnvelope` | `KEK_rec` | `b"DEV0" \|\| 2u16 BE \|\| 0x10 \|\| len_u16_be(vault_id) \|\| vault_id_utf8 \|\| recovery_salt_32b` |
| `0x11` | `wrapped_fek_aead` | `storage_key` | `b"DEV0" \|\| 2u16 BE \|\| 0x11 \|\| len_u16_be(object_id) \|\| object_id_utf8` |
| `0x12` | `wrapped_smk_by_dek` | `storage_wrap_key` | `b"DEV0" \|\| 2u16 BE \|\| 0x12 \|\| len_u16_be(vault_id) \|\| vault_id_utf8` |
| `0x13` | `provider_credentials` | `storage_key` | `b"DEV0" \|\| 2u16 BE \|\| 0x13 \|\| len_u16_be(vault_id) \|\| vault_id_utf8 \|\| len_u16_be(provider) \|\| provider_utf8` |
| `0x14` | `backup_manifest_hmac` | `storage_manifest_key` | Prefixo `b"DEV0" \|\| 2u16 BE \|\| 0x14` concatenado aos bytes UTF-8 canônicos do payload do `backup-manifest.json` (sem o campo `hmacSha256Hex`) |

- **`SmkRecoveryEnvelope` (Fase 2 — tipo próprio, sem `KdfProfile::validate_and_decode`):**
  - Valida checksum BIP-39 via `bip39::Mnemonic::parse_in_normalized(Language::English, ...)`, extrai entropia de 32 bytes (`to_entropy()`) em `Zeroizing<[u8; 32]>` e deriva `KEK_rec` via HKDF-SHA256 (`salt = recovery_salt_32b`, `info = b"DEVOS/STORAGE_RECOVERY_KEK/V1"`).
  - JSON: `{ "version": 1, "kdf": "HKDF-SHA256-BIP39-ENTROPY-V1", "salt_hex": "<64 hex>", "cipher": "AES-256-GCM", "nonce_hex": "<24 hex>", "wrapped_smk_hex": "<96 hex>" }`.
  - **`SmkRecoveryEnvelope::validate_and_decode`:** valida `version == 1`, `kdf`, `cipher` e comprimentos hex exatos antes de qualquer HKDF.
- **Regras obrigatórias de higiene da Recovery Key (`P0-05`):**
  1. **Backend Rust:** contratos IPC que recebem `recoveryWords` desserializam diretamente em `Zeroizing<Vec<Zeroizing<String>>>`; sessões pendentes de geração/confirmação/rotação vivem apenas em store efêmero em RAM (`TTL = 5 min`, `ZeroizeOnDrop`, expurgado em `lock_all_sessions()`, análogo a `CreationSessionStore`).
  2. **Frontend React:** manter palavras exclusivamente em `useState` local do modal ativo, sobrescrevendo e limpando o array imediatamente após confirmação, cancelamento, `unmount` ou evento `storage://vault-locked`; **terminantemente proibido** armazenar em Context/Redux/Zustand, `localStorage`, `sessionStorage`, `IndexedDB`, URL/history, logs ou telemetria, ou copiar automaticamente para a área de transferência.

### 5.3 Esquema de `storage_vault_header` e Preservação da `SMK` em `restore_vault_backup_native` (Fase 1A)

- **Tabela `storage_vault_header` em `devos_vault.sqlite` (Migração 6 na Fase 1A, após Migração 5 `pii_envelope` em `migrations.rs:156-165`):**
  ```sql
  CREATE TABLE IF NOT EXISTS storage_vault_header (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      vault_id TEXT NOT NULL,
      writer_device_id TEXT NOT NULL,
      writer_lease_epoch INTEGER NOT NULL DEFAULT 1 CHECK (writer_lease_epoch >= 1),
      last_manifest_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_manifest_seq >= 0),
      wrapped_smk_by_dek TEXT NOT NULL,
      smk_recovery_envelope TEXT NULL,
      pending_smk_recovery_envelope TEXT NULL,
      recovery_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (recovery_confirmed IN (0, 1)),
      created_utc TEXT NOT NULL,
      updated_utc TEXT NOT NULL
  );
  ```
  - `vault_id` e `writer_device_id` são `Uuid::new_v4()` distintos gerados na inicialização local: `vault_id` identifica o cofre lógico de Storage nos backups/snapshots, enquanto **`writer_device_id` identifica exclusivamente esta instalação física de SO** (*Single-Writer* `P1-01` — ao restaurar em outra máquina, um novo `writer_device_id` local é gerado!).
  - **Espelho atômico externo:** `<devos-data>/db/storage-header.bak.json` replica os campos (exceto que `writer_device_id` é regenerado se restaurado em máquina limpa).
- **Preservação obrigatória da `SMK` em `restore_vault_backup_native` (Fase 1A):**
  1. Aceita `{ masterPassword: string, backupPassword?: string }` e valida imediatamente a presença do sidecar `.manifest.json` par do arquivo `.devosvault` selecionado no diálogo nativo.
  2. Autentica `masterPassword` contra o `devos_vault.sqlite` ativo antes de bloquear; se existir linha em `storage_vault_header`, desencapsula a `SMK` atual com `storage_wrap_key_old`.
  3. `verify_and_decrypt_staged_backup_v3` (`vault_commands.rs:177-320`) retorna `(Zeroizing<Vec<u8>>, Zeroizing<[u8; 32]>)` usando `backupPassword ?? masterPassword` para abrir `source_dek`.
  4. Re-embrulha a `SMK` atual com `storage_wrap_key_new = HKDF(source_dek, "DEVOS/STORAGE_WRAP/V2")` e grava/atualiza `storage_vault_header` na `staged_sqlite` (aplicando a Migração 6 se o backup for pré-Storage), preservando `vault_id`, `writer_device_id`, `writer_lease_epoch`, `last_manifest_seq`, `smk_recovery_envelope`, `pending_smk_recovery_envelope` e `recovery_confirmed`.
  5. Valida `PRAGMA integrity_check` na `staged_sqlite`, executa **`lock_all_sessions(LockReason::Maintenance)`** + `db.restore_from_staged(&staged_sqlite)` e atualiza `storage-header.bak.json` (*fail-closed*: qualquer erro nos passos 1–5 aborta e remove `staged_sqlite` sem tocar nos bancos ativos).

### 5.4 Coordenador Único `lock_all_sessions`, `StorageKeyLease` RAII (`P0-03`) e Orçamento de Recursos (`P1-11`)

- **Protocolo de Acesso a Chaves por Lease Curto (`session.rs`):**
  - `StorageSession` **nunca** expõe referências `&[u8; 32]` diretas nem permite clonar chaves livremente.
  - Todo acesso a `storage_key`, `storage_db_key` ou `storage_manifest_key` exige `StorageSession::acquire_key_lease(&vault_session) -> Result<StorageKeyLease, StorageError>`, que sob `Mutex` curto verifica `!admission_closed && unlocked && vault_session.current_epoch() == self.vault_epoch`, incrementa `active_leases` e entrega cópia `Zeroizing<[u8; 32]>` restrita **ao escopo de 1 único bloco de 1 MiB (ou 1 transação curta SQLite)**.
  - No `Drop` de `StorageKeyLease`, a cópia local é zeroizada antes de decrementar `active_leases` e acionar `drain_notify.notify_waiters()` quando `active_leases == 0`.
- **Sequência Única e Atômica de Encerramento (`lock_all_sessions(reason: 'manual' | 'inactivity' | 'maintenance')`):**
  1. Fecha `StorageSession.admission_closed = true` (bloqueia novos comandos `storage_*` e novos leases) e **revoga instantaneamente todos os capability tokens ativos de `devos-preview://`** (`P1-12`);
  2. Aciona `cancel_token.cancel()` para todos os workers da `job_queue`;
  3. Aguarda assincronamente em `drain_notify` até **`active_leases == 0`** e aguarda o término cooperativo das tasks dos workers ao fim do bloco de 1 MiB / `spawn_blocking` em voo;
  4. Marca jobs interrompidos como `AWAITING_UNLOCK` (`COMMIT`) e **fecha o ator writer e os leitores SQLCipher**;
  5. **Somente agora (`active_leases == 0` e conexões fechadas):** zeroiza `smk`, `storage_key`, `storage_db_key`, `storage_manifest_key` e `access_token` OAuth em RAM, e expurga sessões efêmeras de Recovery Key;
  6. Chama `VaultSession::lock()` + `GLOBAL_CREATION_STORE.purge_all()`;
  7. Emite `storage://vault-locked { pausedJobsCount, reason }`.

#### Orçamento Estrito de Recursos e Backpressure (`P1-11` — Sustentando 100k Arquivos e Blobs de 20 GB)

| Recurso | Limite Rigoroso na v1 | Mecanismo de Controle no Rust |
| :--- | :--- | :--- |
| **Streams de Criptografia (`.devosenc`)** | Máx. **`2`** tarefas concorrentes (`min(num_cpus, 2)`) | `tokio::sync::Semaphore(2)` + `spawn_blocking` por bloco de `1 MiB` |
| **Memória RAM de Buffers de I/O e Cripto** | Teto global **`<= 32 MiB`** para workers | Buffers reciclados de `1 MiB` (cripto) e `64 KiB`–`256 KiB` (cópia/hash); zero carregamento integral de arquivo em RAM |
| **Cópia / Hash de Disco Local** | Máx. **`2`** streams simultâneos | `Semaphore(2)` + leitura/escrita em `spawn_blocking` para nunca bloquear threads do reator Tokio |
| **Transferências de Rede (Drive / IPFS)** | Máx. **`3`** conexões simultâneas | `Semaphore(3)` + canais `mpsc` limitados (`capacidade = 8` blocos = backpressure de `<= 8 MiB`) |
| **Conexões SQLCipher (`storage.sqlite`)** | **`1` writer** serializado + máx. **`2` readers** WAL | Ator/fila dedicada de escrita com `BEGIN IMMEDIATE` em lote (`<= 500` itens/tx); queries de UI paginadas (`LIMIT <= 200`) |
| **Sessões Simultâneas de Preview** | Máx. **`8`** sessões ativas, buffers **`<= 4 MiB`/sessão** | Evicção LRU de sessões ociosas + TTL `10 min` + revogação total em `lock_all_sessions()` |
| **Política de Retry** | Máx. **`5`** tentativas automáticas por job | Backoff exponencial com jitter (`2s, 5s, 15s, 60s, 300s`) via `tokio::time::sleep` cancelável |

### 5.5 Ciclo de Vida Formal de Credenciais de Provedores (`P1-04`) e Rotação da Recovery Key

| Credencial | Onde Reside | Proteção, Expiração e Descarte |
| :--- | :--- | :--- |
| **Tokens de Restauração Pré-Cofre** (`restore_session.rs`) | **100% em RAM** (`Zeroizing`) | TTL de sessão `15 min`; zero bytes em disco antes da validação da Recovery Key. Limpos imediatamente em `restore_cancel_session`, falha ou conclusão |
| **Google OAuth 2.0 `access_token`** | **Somente em RAM** (`StorageSession`) | Obtido via fluxo Loopback + **PKCE (`S256`)** + `state` CSRF; expira em ~3600s; zeroizado em `lock_all_sessions()` e `storage_disconnect_provider` |
| **Google OAuth 2.0 `refresh_token`** | `provider_configs.config_json_encrypted` | Cifrado com `Aes256Gcm(storage_key, AAD = 0x13 \|\| vault_id \|\| "google_drive")`, contendo `{ issuedUtc, scopes, status: 'VALID'\|'REVOKED' }`; revogado via endpoint OAuth (best-effort) e apagado ao desconectar |
| **Pinata PSA API Token (JWT)** | `provider_configs.config_json_encrypted` | Cifrado com `Aes256Gcm(storage_key, AAD = 0x13 \|\| vault_id \|\| "ipfs_psa")`, contendo `{ endpointUrl, gatewayUrl?, issuedUtc, status }`; carregado em `Zeroizing` apenas sob `StorageKeyLease` para chamadas HTTPS ao host homologado |
| **Senha Mestre & Storage Recovery Key** | **Nunca persistidas** (nem cifradas) | Usadas apenas transitoriamente em `Zeroizing` para derivar `KEK_pwd` (Argon2id) ou `KEK_rec` (HKDF da entropia BIP-39) |

- **Rotação da Storage Recovery Key (Fase 2 — 2 Etapas por Provedor):** `vault_begin_recovery_key_rotation` gera 24 palavras em sessão efêmera RAM (5 min) e grava `pending_smk_recovery_envelope` + `key_rotation_state`; `vault_confirm_recovery_key_rotation` só substitui `smk_recovery_envelope` quando **todos** os provedores habilitados confirmarem novo snapshot *(exibindo aviso claro na UI sobre a não-revogação de snapshots antigos na v1 — `P2-12`)*.

---

## 6. Formatos Binários, Mecanismo *Single-Writer* e Validação Anti-SSRF

### 6.1 `.devosenc` v1
- **Dependência (Fase 2):** `aes-gcm = { version = "0.10", features = ["stream"] }`.
- **Cabeçalho binário:** `magic ("DVOS")` · `format_version (u16 = 1)` · `cipher_id (AES-256-GCM-STREAM-BE32)` · `chunk_size (1 MiB)` · `object_id (UUID 16B)` · `nonce_prefix (7B)`.
- **Cifragem:** `aead::stream::EncryptorBE32`/`DecryptorBE32` (protegendo criptograficamente contra truncamento e reordenação de blocos via tag final `encrypt_last`/`decrypt_last`), usando `SHA-256(cabeçalho)` como **AAD** em todos os blocos; `FEK` e `nonce_prefix` novos a cada tentativa.

### 6.2 Snapshot Cifrado do Catálogo (v1) e Mecanismo Técnico *Single-Writer* (`P1-01`, `P1-02`, `P1-06`)
- **Cabeçalho em claro (NÃO CONFIÁVEL até autenticação AEAD do payload):**
  - `magic ("DVSS")` · `snapshot_version (u16 = 1)` · `vault_id (UUID)` · `snapshot_id (UUID v4)` · `parent_snapshot_id (Option<UUID v4>)` · `snapshot_seq (u64 monotônico)` · **`writer_device_id (UUID v4 da máquina escritora)`** · **`writer_lease_epoch (u64)`** · `created_utc` · `smk_recovery_envelope` (`SmkRecoveryEnvelope`) · `payload_cipher (AES-256-GCM)` · `compression (zstd)` · `payload_nonce (12B)`.
  - **Limites anti-DoS:** cabeçalho `<= 64 KiB`, payload comprimido `<= 128 MiB`, payload descomprimido `<= 256 MiB` (anti-*zip bomb*), `SmkRecoveryEnvelope::validate_and_decode` antes de derivar chave.
- **Payload Portátil & Regra AEAD (`> 16 MiB`):**
  - Comprimido (`zstd`) e cifrado com `storage_key` + `payload_nonce` + `AAD = SHA-256(cabeçalho)` via **helper `Aes256Gcm` dedicado (`<= 128 MiB`)**, nunca por `VaultCrypto::encrypt_with_aead` (`16 MiB`).
  - **Separação estrita entre dados portáteis e locais (`P1-02`, `P1-06`):** contém as **6 tabelas portáteis sincronizadas** (`vault_folders`, `vault_files` — **sem caminhos de origem locais**, `file_versions`, `content_objects` — **normalizando `volume_id = 'internal'` e `blob_rel_path` canônico**, `sync_replicas`, `public_publications`), filtradas apenas aos itens sincronizados (`LOCAL_ONLY` e `local_file_sources` nunca entram no snapshot).
- **Enforcement Técnico de *Single-Writer* e Prevenção de Corrida (`P1-01`):**
  1. **Objetos de snapshot imutáveis:** nenhum provedor sobrescreve um arquivo de snapshot existente *in-place*. No Google Drive, cada snapshot é criado como novo objeto `snapshot-<seq_zero_padded>-<snapshot_id>.dvss` (e opcionalmente atualiza metadados de ponteiro com precondição `If-Match: <etag>`). No Pinata PSA, cada snapshot é um CID imutável pinado com `name = <snapshotLabel>` e `keyvalues = { seq, parent, writer }`.
  2. **Pré-checagem autenticada antes de publicar e pós-checagem de fencing:** antes de publicar `seq = N + 1`, o cliente lista todos os snapshots remotos, autentica seus cabeçalhos via AEAD e verifica:
     - Se existir qualquer snapshot remoto autenticado com `snapshot_id != last_synced_snapshot_id` (seja `remote_seq > local_seq`, empate `remote_seq == local_seq`, ou `writer_device_id` diferente do esperado) → aborta envio e entra em **`CONFLICT`**;
     - Após upload de `snapshot-<N+1>-<id>.dvss`, relista os snapshots de sequência `>= N + 1`: se outro escritor concorrente tiver publicado um segundo objeto `snapshot-<N+1>-<outro_id>.dvss` na mesma janela, **nenhum snapshot antigo é expirado/apagado** e o estado entra imediatamente em **`CONFLICT`** determinístico.
  3. **`adopt_remote`:** grava backup `pre_adopt` → executa *merge* determinístico preservando **100% dos itens `LOCAL_ONLY` e `local_file_sources` locais** → incrementa `writer_lease_epoch` ao assumir escrita futura.
  4. **`publish_local`:** grava `pending_snapshot_id` no `operation_journal` → publica com `new_snapshot_seq = max(local_seq, remote_seq) + 1` e `parent_snapshot_id = remote_snapshot_id` sem apagar blobs remotos desconhecidos.

### 6.3 Pacote de Backup Local Exportado (`.dvbackup` — Fase 2)
- **Contêiner:** **TAR PAX (POSIX.1-2001) não-comprimido**, entradas estritas:
  1. `header.json` (`<= 64 KiB`, não confiável até AEAD): `magic ("DVBK")`, `format_version (1)`, `vault_id`, `source_device_id`, `created_utc`, `smk_recovery_envelope`, `manifest_nonce (12B)`.
  2. `manifest.enc` (`<= 64 MiB`, cifrado via helper `Aes256Gcm` dedicado com `storage_key` + `AAD = SHA-256(header.json)`): `{ db_sha256, db_size_bytes, objects: [{ object_id, ciphertext_sha256, ciphertext_size_bytes }] }`.
  3. `storage.sqlite`: cópia consistente SQLCipher validada com os 3 pragmas *(na importação em outra máquina onde `source_device_id != local_writer_device_id`, todas as linhas de `local_file_sources` são marcadas como `UNLINKED_RESTORED` e `volumes` externos são remapeados para `'internal'` — `P1-02`, `P1-06`)*.
  4. `blobs/<object_id>.devosenc`: apenas entradas `EntryType::Regular` (+ PAX), máx. `500_000` entradas, sem duplicatas/symlinks/hardlinks/`..`, regex estrita `^(header\.json|manifest\.enc|storage\.sqlite|blobs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.devosenc)$`.

### 6.4 `ProviderEndpointValidator` Anti-SSRF e Anti-DNS-Rebinding (`P0-04`)
Todo endpoint configurado ou recebido em `storage_configure_ipfs_psa` e `restore_begin_ipfs_psa` passa obrigatoriamente por `providers/endpoint_validator.rs`:
1. **Esquema e Porta:** exige `https://` na porta `443` (rejeita `http://`, portas não-padrão, `username`/`password` na URL, fragmentos e query strings no endpoint base).
2. **Allowlist PSA na v1:** `endpointUrl` aceita apenas provedores PSA homologados (`https://api.pinata.cloud/psa` por padrão na v1; extensível por lista compilada auditada como `https://api.filebase.io/v1/ipfs`).
3. **Gateways IPFS Customizados (`gatewayUrl`) com Pinning de IP Resolvido:**
   - Resolve DNS via `reqwest::dns::Resolve` customizado e **rejeita** qualquer endereço IPv4/IPv6 loopback (`127.0.0.0/8`, `::1`), privado RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local / cloud metadata (`169.254.0.0/16`, `fe80::/10`), CGNAT (`100.64.0.0/10`), ULA (`fc00::/7`), multicast (`224.0.0.0/4`, `ff00::/8`), broadcast, não especificado (`0.0.0.0`, `::`) e IPv4-mapeado em IPv6 (`::ffff:0:0/96` sobre faixas proibidas).
   - Fixa (*pins*) o `SocketAddr` validado na conexão TCP/TLS do `reqwest::Client`, impedindo ataques de **DNS rebinding** entre a validação e o `connect()`.
4. **Sem Redirecionamento e Sem Vazamento de Credenciais:** `reqwest::redirect::Policy::none()` em todas as chamadas PSA; o token `Authorization: Bearer` **jamais** é anexado a requisições de `gatewayUrl` nem ao `KuboClient` loopback (`127.0.0.1:5001`). Timeouts rígidos (`connect = 10s`, `read_chunk = 30s`) e limite de corpo JSON (`<= 16 MiB` para listagens PSA).

---

## 7. Modelo de Dados (`storage.sqlite` — 16 Tabelas SQLCipher), Constraints e Manifesto Autenticado

- **Motor e Pragmas:** SQLCipher no disco interno (`!is_cockpit`), `PRAGMA key` via `storage_db_key`, `journal_mode = WAL`, `foreign_keys = ON`, `synchronous = FULL`, `busy_timeout = 5000`, `trusted_schema = OFF`, `cell_size_check = ON`, `secure_delete = ON`.
- **Semeação obrigatória na criação e antes de qualquer restauração (`P1-06`):**
  - `volumes` é sempre semeada com `id = 'internal'`;
  - `provider_configs` é **sempre semeada com ambas as linhas `'google_drive'` e `'ipfs_psa'`** (`enabled = 0, remote_deletions_suspended = 0, config_json_encrypted = NULL`), garantindo que restaurar um snapshot contendo `sync_replicas` de múltiplos provedores **jamais** viole `FK → provider_configs(provider)`.

### 7.1 As 16 Tabelas, Chaves, Restrições `CHECK`, `ON DELETE`/`ON UPDATE` e Índices (`P1-02`, `P1-09`)

| # | Tabela | PK | Colunas, FKs (`ON UPDATE RESTRICT`) e Constraints `CHECK` / Índices Obrigatórios |
| :--- | :--- | :--- | :--- |
| 1 | `volumes` | `id` | `label NOT NULL`, `root_path NOT NULL UNIQUE`, `fs_type NOT NULL`, `max_file_bytes INTEGER NULL CHECK(max_file_bytes IS NULL OR max_file_bytes > 0)`, `state NOT NULL CHECK(state IN ('ONLINE','OFFLINE_VOLUME'))` |
| 2 | `watched_roots` | `id` | `os_path NOT NULL UNIQUE`, `device_fs_id TEXT NOT NULL`, `cloud_sync_vendor NOT NULL CHECK(cloud_sync_vendor IN ('none','onedrive','dropbox','icloud','unknown'))`, `last_scan_utc TEXT NULL` |
| 3 | `vault_folders` | `id` | `parent_id NULL FK → vault_folders(id) ON DELETE RESTRICT`, `name NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 255)`, `system_category NULL CHECK(system_category IN ('photos','documents','videos','audio','other'))`, `is_favorited INTEGER NOT NULL DEFAULT 0 CHECK(is_favorited IN (0,1))`, `created_utc NOT NULL` · Índice `(parent_id, name)` |
| 4 | `content_objects` | `object_id` | `plaintext_sha256 NOT NULL CHECK(length(plaintext_sha256) = 64)`, `plaintext_size_bytes INTEGER NOT NULL CHECK(plaintext_size_bytes >= 0)`, `ciphertext_sha256 NULL CHECK(ciphertext_sha256 IS NULL OR length(ciphertext_sha256) = 64)`, `ciphertext_size_bytes NULL CHECK(ciphertext_size_bytes IS NULL OR ciphertext_size_bytes >= 0)`, `format_version INTEGER NULL`, `wrapped_fek_aead TEXT NULL`, `volume_id NOT NULL FK → volumes(id) ON DELETE RESTRICT`, `blob_rel_path NOT NULL`, `local_state NOT NULL CHECK(local_state IN ('DISCOVERED','COPYING','VERIFIED','LOCKED_RETRY','CLOUD_PLACEHOLDER_SKIPPED','CORRUPTED','MISSING_BLOB','FAILED'))`, `protection_state NOT NULL CHECK(protection_state IN ('PLAIN_MANAGED','ENCRYPTING','ENCRYPTED','AWAITING_UNLOCK','FAILED'))`, `CHECK(protection_state != 'ENCRYPTED' OR (wrapped_fek_aead IS NOT NULL AND ciphertext_sha256 IS NOT NULL))` · **Índice único parcial de deduplicação concorrente:** `CREATE UNIQUE INDEX idx_content_verified_sha256 ON content_objects(plaintext_sha256) WHERE local_state = 'VERIFIED'` |
| 5 | `vault_files` | `file_id` | `folder_id NOT NULL FK → vault_folders(id) ON DELETE RESTRICT`, `display_name NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 255)`, `extension NOT NULL`, `mime_type NOT NULL`, `category NOT NULL CHECK(category IN ('photos','documents','videos','audio','other'))`, `is_favorited INTEGER NOT NULL DEFAULT 0 CHECK(is_favorited IN (0,1))`, `catalog_state NOT NULL CHECK(catalog_state IN ('ACTIVE','TRASHED'))`, `trashed_utc TEXT NULL`, `created_utc NOT NULL`, `updated_utc NOT NULL` *(100% portátil: sem `original_source_path`!)* · Índices `(folder_id, catalog_state, updated_utc DESC)` e `(category, catalog_state)` |
| 6 | **`local_file_sources`** *(nova — só local, `P1-02`)* | `file_id` | `file_id FK → vault_files(file_id) ON DELETE CASCADE`, `source_device_id NOT NULL`, `os_path NOT NULL`, `physical_file_id NOT NULL`, `source_size_bytes INTEGER NOT NULL CHECK(source_size_bytes >= 0)`, `source_mtime_ms INTEGER NOT NULL`, `expected_sha256 NOT NULL CHECK(length(expected_sha256) = 64)`, `link_state NOT NULL CHECK(link_state IN ('LINKED_VERIFIED','UNLINKED_RESTORED','REMOVED'))`, `updated_utc NOT NULL` *(NUNCA incluída em Snapshot v1!)* |
| 7 | `file_versions` | `(file_id, version_number)` | `file_id FK → vault_files(file_id) ON DELETE CASCADE`, `version_number INTEGER NOT NULL CHECK(version_number >= 1)`, `object_id NOT NULL FK → content_objects(object_id) ON DELETE RESTRICT`, `created_utc NOT NULL` · Índice `(object_id)` |
| 8 | `sync_replicas` | `(object_id, provider)` | `object_id FK → content_objects(object_id) ON DELETE RESTRICT`, `provider FK → provider_configs(provider) ON DELETE RESTRICT`, `remote_ref TEXT NULL`, `cid_canonical_v1 TEXT NULL`, `replica_state NOT NULL CHECK(replica_state IN ('LOCAL_ONLY','QUEUED','UPLOADING','SYNCED','PINNING','PINNED','STALE_REMOTE','CONFLICT','RETRY_WAIT','AWAITING_UNLOCK','FAILED'))`, `verified_ciphertext_sha256 TEXT NULL`, `last_verified_utc TEXT NULL`, `last_error TEXT NULL` · Índice `(cid_canonical_v1) WHERE cid_canonical_v1 IS NOT NULL` |
| 9 | `remote_snapshots` | `(snapshot_id, provider)` | `parent_snapshot_id TEXT NULL`, `snapshot_seq INTEGER NOT NULL CHECK(snapshot_seq >= 1)`, `writer_device_id TEXT NOT NULL`, `provider FK → provider_configs(provider) ON DELETE RESTRICT`, `remote_ref NOT NULL`, `cid_canonical_v1 TEXT NULL`, `retention_state NOT NULL CHECK(retention_state IN ('ACTIVE','RETAINED','EXPIRED_PENDING_DELETE','DELETED'))`, `created_utc NOT NULL` · Índices `(provider, retention_state, snapshot_seq DESC)` e `(cid_canonical_v1)` |
| 10 | `remote_snapshot_object_refs` | `(snapshot_id, provider, object_id)` | `(snapshot_id, provider) FK → remote_snapshots(snapshot_id, provider) ON DELETE CASCADE`, `object_id FK → content_objects(object_id) ON DELETE RESTRICT` · Índice `(object_id, provider)` |
| 11 | `public_publications` | `pub_id` | `display_name NOT NULL`, `cid NOT NULL`, `repo_context NOT NULL DEFAULT 'shared_or_external'`, `pin_type NOT NULL DEFAULT 'recursive' CHECK(pin_type IN ('recursive','direct','indirect'))`, `plaintext_sha256 NOT NULL`, `size_bytes INTEGER NOT NULL CHECK(size_bytes >= 0)`, `origin NOT NULL CHECK(origin IN ('devos_upload','legacy_managed_pins','user_publish'))`, `published_utc NOT NULL` · `CREATE UNIQUE INDEX idx_public_pub_dedup ON public_publications(cid, repo_context)` |
| 12 | `provider_configs` | `provider` | `CHECK(provider IN ('google_drive','ipfs_psa'))`, `enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1))`, `remote_deletions_suspended INTEGER NOT NULL DEFAULT 0 CHECK(remote_deletions_suspended IN (0,1))`, `config_json_encrypted TEXT NULL`, `last_synced_snapshot_id TEXT NULL`, `last_synced_snapshot_seq INTEGER NOT NULL DEFAULT 0`, `account_hint TEXT NULL` |
| 13 | `key_rotation_state` | `(rotation_id, provider)` | `provider FK → provider_configs(provider) ON DELETE CASCADE`, `status NOT NULL CHECK(status IN ('PENDING','CONFIRMED','FAILED'))`, `new_snapshot_id TEXT NULL`, `updated_utc NOT NULL` |
| 14 | `pending_deletions` | `del_id` | `object_id TEXT NULL`, `snapshot_id_target TEXT NULL`, `provider NOT NULL FK → provider_configs(provider) ON DELETE RESTRICT`, `remote_ref NOT NULL`, `snapshot_id_required TEXT NULL`, `state NOT NULL CHECK(state IN ('WAITING_SNAPSHOT','WAITING_RETENTION_EXPIRY','READY','IN_PROGRESS','RETRY_WAIT','DONE'))`, `attempts INTEGER NOT NULL DEFAULT 0`, `last_error TEXT NULL`, `created_utc NOT NULL` · Índice `(provider, state)` |
| 15 | `jobs` | `job_id` | `job_type NOT NULL`, `target_id TEXT NULL`, `payload_json NOT NULL`, `state NOT NULL CHECK(state IN ('QUEUED','RUNNING','PAUSED','AWAITING_UNLOCK','RETRY_WAIT','COMPLETED','CANCELLED','FAILED'))`, `progress_bytes INTEGER NOT NULL DEFAULT 0`, `total_bytes INTEGER NOT NULL DEFAULT 0`, `attempts INTEGER NOT NULL DEFAULT 0`, `last_error TEXT NULL`, `created_utc NOT NULL` · Índice `(state, created_utc)` |
| 16 | `operation_journal` | `op_id` | `op_type NOT NULL`, `phase_state NOT NULL CHECK(phase_state IN ('PREPARING','STAGED_VERIFIED','COMMITTING_SWAP','UPDATING_MANIFEST','COMPLETED','ROLLED_BACK'))`, `step TEXT NOT NULL`, `source_path TEXT NULL`, `temp_path TEXT NULL`, `target_path TEXT NULL`, `object_id TEXT NULL`, `pending_snapshot_id TEXT NULL`, `pending_snapshot_seq INTEGER NULL`, `provider TEXT NULL`, `expected_sha256 TEXT NULL`, `started_utc NOT NULL`, `updated_utc NOT NULL` |

### 7.2 Manifesto Externo Autenticado (`backup-manifest.json` — `P0-02`), Gatilhos e Coleta de Lixo

- **Estrutura Autenticada por HMAC-SHA256 e Protegida contra Rollback (`P0-02`):**
  - Local: `<devos-data>/db/backups/backup-manifest.json` (permissão `0600` no Unix).
  - Esquema:
    ```json
    {
      "formatVersion": 1,
      "vaultId": "<UUID de storage_vault_header>",
      "manifestGenerationId": "<UUID v4>",
      "manifestSeq": 42,
      "updatedUtc": "2026-12-28T22:00:00Z",
      "backups": [
        {
          "backupId": "<UUID v4>",
          "kind": "auto",
          "fileName": "storage-auto-000042-<uuid>.sqlite.bak",
          "dbSha256": "<64 hex>",
          "dbSizeBytes": 1048576,
          "snapshotId": null,
          "createdUtc": "2026-12-28T22:00:00Z",
          "expiresUtc": null,
          "referencedObjectIds": ["<UUID>"]
        }
      ],
      "hmacSha256Hex": "<64 hex HMAC-SHA256 com storage_manifest_key sobre domínio 0x14>"
    }
    ```
  - **Regras obrigatórias de verificação antes de qualquer GC ou poda de backup:**
    1. Recalcular e validar `hmacSha256Hex` em tempo constante (`hmac::Mac::verify_slice`) usando `storage_manifest_key`;
    2. Validar `vaultId == storage_vault_header.vault_id` e **`manifestSeq >= storage_vault_header.last_manifest_seq`** (impede *rollback* offline para manifesto antigo);
    3. Validar que todo `fileName` obedece estritamente a `^storage-(auto|pre_adopt|pre_restore)-[0-9]{6}-[0-9a-f-]{36}\.sqlite\.bak$` (sem `/` ou `\` ou `..`) e que o arquivo resolvido em `<devos-data>/db/backups/<fileName>` não é symlink/reparse point (`O_NOFOLLOW`) antes de qualquer exclusão de rotação;
    4. Ao gravar nova revisão `manifestSeq = N + 1`: persistir o arquivo `.sqlite.bak` (`fsync`) → gravar `backup-manifest.json` (`temp` + `fsync` + `rename` + `fsync` pasta) → atualizar `last_manifest_seq = N + 1` em `storage_vault_header` + `storage-header.bak.json` → só então podar gerações `auto` excedentes (`> 20`).
- **Gatilhos obrigatórios de backup SQLCipher (Online Backup API + validação dos 3 pragmas):**
  1. **Fase 1A+:** após cada lote de importação verificada e após mutações relevantes de catálogo (`auto`, máx. 20 gerações, mín. 3);
  2. **Fase 2+:** ao final de cada lote de cifragem (`PLAIN_MANAGED → ENCRYPTED`), **após o `COMMIT` das novas FEKs e ANTES de apagar `store/managed/` do lote**;
  3. **Pré-restauração local (`storage_restore_local_catalog_backup`):** gera backup **`pre_restore`** retido por 30 dias;
  4. **Pré-`adopt_remote`:** gera backup **`pre_adopt`** retido por 30 dias.
- **Regra *Fail-Closed* da Coleta de Lixo:** se o `backup-manifest.json` estiver ausente, falhar no HMAC, divergir em `vaultId`/`manifestSeq` ou tiver JSON inválido → **nenhum blob local nem backup `.sqlite.bak` é apagado** e emite-se `BACKUP_MANIFEST_CORRUPTED`. Um blob local só é removido com `0` refs em `file_versions`, `0` refs em `backup-manifest.json` autenticado, `0` refs em `remote_snapshot_object_refs` (`ACTIVE`/`RETAINED`) e `0` jobs/deleções dependentes.

---

## 8. Máquina de Estados, Deduplicação Concorrente e Protocolo Multi-Arquivo de Crash-Recovery

### 8.1 Transições de Custódia e Deduplicação Concorrente (`P1-09`)
- **Deduplicação concorrente determinística:** quando dois workers importam simultaneamente arquivos distintos com o mesmo `plaintext_sha256`:
  1. Ambos copiam para `.partial` em `store/managed/`, executam `fsync` e releem conferindo `SHA-256` e que o arquivo de origem não mudou durante a cópia (`physical_file_id` + `size` + `mtime` — `P1-10`);
  2. Na promoção final, o worker abre transação **`BEGIN IMMEDIATE`** no writer SQLCipher e consulta `SELECT object_id, local_state, blob_rel_path FROM content_objects WHERE plaintext_sha256 = ?1`:
     - Se já existir linha `VERIFIED` (cujo arquivo em disco está presente e íntegro, garantido pelo índice `idx_content_verified_sha256`), vincula `file_versions` e `local_file_sources` ao `object_id` vencedor, faz `COMMIT` e descarta seu `.partial`;
     - Se existir linha `CORRUPTED` / `MISSING_BLOB` ainda referenciada em `backup-manifest.json` ou snapshots `RETAINED`, cria **novo `object_id`** preservando o antigo até expirar (auto-reparo sem invalidar backups);
     - Caso contrário, publica `.partial` via `atomic_rename_noreplace` + `fsync` da pasta e faz `COMMIT` como `VERIFIED`.

### 8.2 Protocolo Transacional Multi-Arquivo e Recuperação Pós-Queda em 9 Passos (`P1-08`)

Como operações críticas (`encrypt_batch`, `storage_restore_local_catalog_backup`, `replace_storage_only`, `adopt_remote`) tocam múltiplos artefatos fora de uma única transação SQLite (`devos_vault.sqlite`, `storage.sqlite`, `backup-manifest.json`, `storage-header.bak.json` e `store/`), todas seguem a máquina de estados idempotente em `operation_journal` (e arquivo sentinela `<devos-data>/db/swap-journal.json` quando o próprio `storage.sqlite` está sendo substituído):

| Passo / `phase_state` | Ação Executada antes de Avançar Estado | Comportamento Idempotente no Boot/Unlock se Houver Queda Aqui |
| :--- | :--- | :--- |
| **1–2 · `PREPARING`** | Grava intenção no journal + cria artefato temporário (`.partial` / `staged.sqlite`) | Remove `.partial` / `staged.sqlite` órfão; estado anterior permanece 100% ativo e intacto; marca `ROLLED_BACK` |
| **3–4 · `STAGED_VERIFIED`** | `fsync` no artefato novo + validação completa (decifragem 100% `.devosenc` ou 3 pragmas SQLCipher + HMAC preparado) | Se antes do swap: descarta staged sem perda (em `encrypt_batch`, `store/managed/` ainda está intacto e o job recomeça com nova FEK) |
| **5–6 · `COMMITTING_SWAP`** | Fecha conexões antigas → arquiva anterior (`previous` / `archived-storage-<ts>/`) → instala novo banco/blob atomicamente + `fsync` pasta | Se o destino final ainda não existe mas `previous` existe, restaura `previous`; se o destino final já existe e passa nos 3 pragmas, prossegue para o passo 7 (**avanço idempotente, nunca desfaz swap já concluído**) |
| **7–8 · `UPDATING_MANIFEST`** | Grava novo backup/manifesto `backup-manifest.json` (HMAC `manifestSeq + 1`) + atualiza `last_manifest_seq` e `storage-header.bak.json` | Reexecuta de forma idempotente a atualização do manifesto/espelho externo para alinhar `last_manifest_seq` antes de liberar a fila ou apagar `store/managed/` |
| **9 · `COMPLETED`** | Remove temporários/`store/managed/` do lote já coberto pelo backup autenticado e fecha o journal | Nada a fazer; operação consistente |

---

## 9. Scanner Endurecido, Remoção Segura de Originais, Preview por Capability Tokens e Restauração

### 9.1 Scanner Endurecido (`scanner.rs` — `P1-10`)
- **Regras obrigatórias de varredura:**
  1. Inspecionar sempre via `fs::symlink_metadata` (sem seguir symlinks nem junções/reparse points NTFS `FILE_ATTRIBUTE_REPARSE_POINT`).
  2. Aceitar **apenas arquivos regulares** (`file_type.is_file()`): ignorar explicitamente FIFOs/named pipes, Unix domain sockets, character/block devices e placeholders não hidratados de nuvem (`FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS` / `FILE_ATTRIBUTE_OFFLINE`).
  3. **Fronteira de dispositivo/mount point:** registrar `device_fs_id` (`dev` no Unix / `VolumeSerialNumber` no Windows) da raiz selecionada e **não atravessar para outros pontos de montagem** (`/proc`, `/sys`, `/dev`, compartilhamentos SMB/NFS montados dentro da árvore) a menos que selecionados explicitamente e permitidos.
  4. **Limites estruturais:** profundidade máxima de recursão `<= 64` níveis (impede loops lógicos/bind mounts cíclicos); persistência em lotes de `500` itens por transação; tratamento seguro de `OsString` Unicode (normalizando apenas para exibição sem corromper o caminho nativo) e rejeição/sanitização de nomes reservados do Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`) na exportação.

### 9.2 Remoção Segura do Arquivo Original (*Copy-Verify-Before-Unlink* — `P1-02`, `P1-03`)
Para eliminar tanto a exclusão de arquivo homônimo errado após restauração em outro PC (`P1-02`) quanto a propagação prematura de exclusão no OneDrive/Dropbox/iCloud antes da verificação final (`P1-03`), `storage_remove_original_source` exige todas as travas na ordem estrita:
1. **Vínculo local comprovado nesta máquina:** existir linha em `local_file_sources` com `link_state == 'LINKED_VERIFIED'` e `source_device_id == storage_vault_header.writer_device_id` *(arquivos restaurados em outra máquina possuem `UNLINKED_RESTORED` e são recusados até re-vinculação explícita)*.
2. **Pré-condições de custódia:** objeto `ENCRYPTED` íntegro localmente + ` >= 1` réplica remota verificada por leitura real (`ciphertext_sha256`) + snapshot remoto confirmado contendo o objeto + `recovery_confirmed == 1` + confirmação explícita `confirmedCloudPropagation` se a raiz for `onedrive`/`dropbox`/`icloud`/`unknown`.
3. **Cópia para quarentena ANTES de tocar no original (`P1-03`):**
   - Abrir o arquivo original com `O_NOFOLLOW`/anti-reparse e conferir que `PhysicalFileId` (`(dev, ino)` / `FILE_ID_128`) coincide com `local_file_sources.physical_file_id`;
   - **Copiar** (nunca mover!) os bytes a partir desse descritor aberto para `<devos-data>/quarantine/<op_id>.tmp` (fora de qualquer pasta sincronizada na nuvem), calculando `SHA-256` + `fsync`;
   - Se o `SHA-256` divergir de `content_objects.plaintext_sha256`, apagar apenas a cópia de quarentena e abortar com `ORIGINAL_MODIFIED_SINCE_IMPORT` — **o arquivo original jamais saiu do lugar nem disparou evento de exclusão na nuvem**;
   - Reconfirmar via `fstat`/`GetFileInformationByHandle` no descritor aberto que `size` e `mtime` não mudaram durante a cópia, registrar no `operation_journal`, executar `fs::remove_file` no original, atualizar `local_file_sources.link_state = 'REMOVED'` e só após `COMMIT` remover a cópia de quarentena.

### 9.3 Preview Seguro por Capability Tokens (`preview_protocol.rs` — `P1-12`)
- **Endereçamento não-enumerável:** `storage_get_preview_descriptor` gera um **capability token opaco de 256 bits** (`32 bytes` CSPRNG codificados em hex/base64url: `devos-preview://localhost/<token_64_hex>` no Linux/macOS e `http://devos-preview.localhost/<token_64_hex>` no Windows). **`fileId` e `object_id` nunca aparecem na URL**, impedindo enumeração de outros objetos.
- **Ciclo de vida e revogação:** cada token é vinculado em memória a `(vault_epoch, object_id, allowed_mime, created_instant, last_access_instant)` usando `MonotonicClock`, com **TTL de `10 minutos`**, máximo de **`8` sessões simultâneas** (evicção LRU) e **revogação total imediata dentro de `lock_all_sessions()`** (passo 1 do logout/auto-lock).
- **Defesa em profundidade no protocolo e nos renderizadores:**
  - Respostas HTTP `200`/`206` (streaming decifrado por chunk em `spawn_blocking` via `StorageKeyLease`) incluem obrigatoriamente:
    `Access-Control-Allow-Origin: <origem exata da janela: tauri://localhost | http://tauri.localhost | http://localhost:8080>`, `Access-Control-Allow-Headers: Range`, `Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges`, **`Cache-Control: no-store, no-cache, must-revalidate`**, `Pragma: no-cache`, `X-Content-Type-Options: nosniff` e `Content-Security-Policy: default-src 'none'; sandbox`.
  - **Guarda contra *image bombs*:** antes de servir imagens raster (`PNG`, `JPEG`, `WEBP`, `GIF`, `BMP`), inspecionar cabeçalho de dimensões nos primeiros bytes decifrados e recusar imagens com largura ou altura `> 16_384 px` ou área `> 100 megapixels` (orientando exportação externa).
  - **Endurecimento do PDF.js (`6.5.438`) e bloqueio de formatos ativos:** inicializar `pdfjs-dist` com `enableScripting: false`, `isEvalSupported: false` e renderização exclusiva em `<canvas>` sem execução de JavaScript/formulários XFA nem resolução de links externos; `.html`, `.xhtml`, `.svg` e `.xml` são bloqueados por *magic bytes* e extensão.

### 9.4 Restauração Multi-Provedor Sem Violação de FKs (`P1-05`, `P1-06`)
- **Política discriminada `RestoreTargetPolicy` (`P1-05`):**
  - `clean`: exige `{ targetVaultPolicy: 'clean', newMasterPassword: string }` (validada no backend por `validate_setup_password` >= 12 caracteres + campo de confirmação na UI); só aceita quando não há `devos_vault.sqlite` nem `storage.sqlite` ativos.
  - `replace_storage_only`: exige `{ targetVaultPolicy: 'replace_storage_only' }` (**rejeita** `newMasterPassword` se enviado); preserva 100% de `devos_vault.sqlite` (carteiras/DIDs), exige cofre desbloqueado caso existam carteiras/DIDs (`LOCAL_WALLETS_OR_DIDS_PRESENT`), arquiva o Storage anterior + `storage-header-archived.json`, gera novo `writer_device_id` local se vier de outra máquina e re-embrulha a `SMK` restaurada com a `DEK` local.
- **Compatibilidade total de FKs na restauração remota (Drive e IPFS PSA — `P1-06`):**
  1. Ao criar o novo `storage.sqlite`, a migração inicial já semeia **`volumes(id = 'internal')`** e **ambas as linhas de `provider_configs` (`'google_drive'` e `'ipfs_psa'`, com `enabled = 0, config_json_encrypted = NULL`)**;
  2. Atualiza apenas a linha do provedor autenticado na sessão de restauração (`enabled = 1`, gravando credencial renovável cifrada com `AAD 0x13` se autorizado pelo usuário, sem jamais importar credenciais de outros dispositivos);
  3. Insere as 6 tabelas portáteis do snapshot `ACTIVE` (com `volume_id = 'internal'` e `local_state = 'MISSING_BLOB'`, deixando `local_file_sources` vazia/desvinculada) e pré-insere em `content_objects` os objetos exclusivos dos até 2 snapshots `RETAINED` antes de popular `remote_snapshot_object_refs`.

---

## 10. Contratos IPC Completos (Sem Stubs por Fase e com União Discriminada)

**Regras globais:**
- Diálogos nativos abrem **exclusivamente dentro do Rust** (`tauri-plugin-dialog`); o frontend envia apenas IDs opacos.
- Nenhum comando é registrado em `build.rs`, `lib.rs` ou `node-storage.json` antes da fase em que possui implementação real (`P1-07`).
- Tipo discriminado compartilhado pelos fluxos de restauração (`P1-05`):
  ```ts
  export type RestoreTargetPolicy =
    | { targetVaultPolicy: 'clean'; newMasterPassword: string }
    | { targetVaultPolicy: 'replace_storage_only' };
  ```

### 10.1 Comandos Tauri por Fase de Registro (`Invoke`)

| Fase | Grupo | Comando IPC | Entrada | Retorno |
| :--- | :--- | :--- | :--- | :--- |
| **Saneam.** | **IPFS Público & Cofre** | `ipfs_publish_public` *(requer `VaultSession`; bloqueia `.devosvault`/`.dvbackup` e identidades físicas internas)* | `{ fileId?: string, pin: boolean }` *(diálogo + confirmação no Rust)* | `{ cancelled?: boolean, publication?: PublicPublicationRecord }` |
| **Saneam.** | | `ipfs_download_public_native` *(requer `VaultSession`)* | `{ cid: string, expectedSha256?: string }` *(diálogo salvar no Rust)* | `{ cancelled?: boolean, result?: IpfsDownloadResult }` |
| **Saneam.** | | `ipfs_unpin_cid` *(requer `VaultSession`; mantém `force_external_unpin` e `confirm_shared_repo_unpin` + confirmação nativa)* | `{ cid: string, recursive: boolean, forceExternalUnpin?: boolean, confirmSharedRepoUnpin?: boolean }` | `{ cancelled?: boolean, result?: IpfsUnpinResult }` |
| **Saneam.** | | `export_vault_backup_native` / `restore_vault_backup_native` *(Node & Cockpit; `.devosvault` + `.manifest.json`; F1A adiciona `backupPassword?` e preservação de `SMK`)* | export: `{ masterPassword: string }` · restore: `{ masterPassword: string, backupPassword?: string }` | `{ cancelled?: boolean, ok?: boolean, bytes?: number }` |
| **Fase 1A** | **Catálogo, Importação, Backups SQLCipher & Fila (Node)** | `storage_list_folders` / `storage_create_folder` / `storage_delete_folder` | `{ parentId?: string }` / `{ name, parentId? }` / `{ folderId, recursiveToTrash }` | `VaultFolderSummary[]` / `VaultFolderSummary` / `{ deletedFolderCount, trashedFileCount }` |
| **Fase 1A** | | `storage_list_files` *(paginado `limit <= 200`)* | `{ folderId?, category?, query?, dateRange?, includeTrashed?, limit?, offset? }` | `{ items: VaultFileItem[], total: number }` |
| **Fase 1A** | | `storage_import_files_native` / `storage_import_new_version_native` | `{ folderId: string }` / `{ fileId: string }` *(diálogo no Rust)* | `{ jobId: string }` |
| **Fase 1A** | | `storage_list_local_catalog_backups` / `storage_restore_local_catalog_backup` | `{}` *(valida HMAC de `backup-manifest.json`)* / `{ backupId: string }` *(gera `pre_restore`)* | `LocalCatalogBackupItem[]` / `{ restored: true, preRestoreBackupId: string, newerOrphanBlobsCount: number }` |
| **Fase 1A** | | `storage_list_jobs` / `storage_pause_queue` / `storage_resume_queue` / `storage_cancel_job` / `storage_retry_job` | `{ activeOnly?: boolean }` / `{}` / `{ jobId: string }` | `StorageJobItem[]` / `{ paused: boolean }` / `{ job: StorageJobItem }` |
| **Fase 1A** | | `storage_verify_integrity` | `{ scope: 'local' \| 'remote' \| 'all' }` | `{ jobId: string }` |
| **Fase 1B** | **Visão, Scanner & Versões (Node)** | `storage_get_overview` / `storage_get_activity_series` | `{}` / `{ period: 'weekly' \| 'monthly' \| 'annual' }` | `{ local, providers, categories, integritySummary }` / `ActivityBucket[]` |
| **Fase 1B** | | `storage_pick_roots_native` / `storage_scan_roots` / `storage_import_discovered` | `{}` / `{ rootIds: string[] }` / `{ rootIds: string[], categories?: FileCategory[] }` | `{ selectedRoots: DetectedRoot[] }` / `{ jobId: string }` |
| **Fase 1B** | | `storage_toggle_favorite` / `storage_rename_item` / `storage_move_items` | `{ targetType, targetId }` / `{ targetType, targetId, newName }` / `{ fileIds?, folderIds?, targetFolderId }` | `{ isFavorited }` / `{ updated: true }` / `{ movedCount }` |
| **Fase 1B** | | `storage_list_file_versions` / `storage_delete_old_versions` / `storage_list_public_publications` | `{ fileId }` / `{ fileId?, keepLatestCount }` / `{}` | `FileVersionItem[]` / `{ prunedVersionsCount }` / `PublicPublicationRecord[]` |
| **Fase 2** | **Cripto, Preview, Lixeira, Recovery Key & `.dvbackup` (Node)** | `storage_encrypt_items` / `storage_export_file_native` | `{ fileIds?: string[], folderIds?: string[] }` / `{ fileId: string, version?: number }` | `{ jobId: string }` |
| **Fase 2** | | `storage_get_preview_descriptor` *(gera capability token 256b)* | `{ fileId: string, version?: number }` | `{ mode: 'protocol' \| 'text' \| 'unsupported', previewUrl?: string, expiresUtc?: string, mimeType: string, textContent?: string }` |
| **Fase 2** | | `storage_trash_files` / `storage_restore_from_trash` / `storage_purge_trash` | `{ fileIds: string[] }` / `{ fileIds?: string[], confirmOnlyCopy: boolean }` | `{ trashedCount }` / `{ restoredCount }` / `{ jobId, deferredByRetention }` |
| **Fase 2** | | `vault_generate_storage_recovery_key` / `vault_confirm_storage_recovery_key` *(sessão efêmera 5 min em RAM — `P0-05`, `P1-07`)* | `{ masterPassword: string }` / `{ sessionId: string, wordChecks: { index: number, word: string }[] }` | `{ sessionId: string, words: string[24], kitMetadata: RecoveryKitInfo }` / `{ confirmed: boolean }` |
| **Fase 2** | | `vault_begin_recovery_key_rotation` / `vault_confirm_recovery_key_rotation` / `vault_cancel_recovery_key_rotation` | `{ masterPassword: string }` / `{ rotationId: string, wordChecks: { index: number, word: string }[] }` / `{ rotationId: string }` | `{ words: string[24], rotationId: string }` / `{ status: 'activated' \| 'pending_providers', providerStates }` / `{ cancelled: true }` |
| **Fase 2** | | `storage_export_local_vault_backup_native` / `restore_from_local_backup_native` *(pré-cofre)* | `{ includeEncryptedOnlyConfirm: boolean }` / `{ recoveryWords: string[24], policy: RestoreTargetPolicy }` | `{ exported: boolean, skippedPlainCount: number }` / `{ restoredVaultId: string, restoredFilesCount: number }` |
| **Fase 3** | **Google Drive, Sync, Conflito & Original (Node)** | `storage_connect_google_drive` / `storage_disconnect_provider` | `{ consentAccepted: boolean }` / `{ provider: 'google_drive' \| 'ipfs_psa', purgePendingQueue?: boolean }` | `{ connected: boolean, accountHint: string }` / `{ disconnected: true, softDisabled: boolean }` |
| **Fase 3** | | `storage_sync_items` / `storage_resolve_conflict` / `storage_expire_retained_snapshots` | `{ fileIds?, folderIds?, providers }` / `{ provider, resolution: 'adopt_remote' \| 'publish_local' }` / `{ provider, keepLatestOnly: boolean }` | `{ jobId }` / `{ jobId, backupId? }` / `{ expiredSnapshotsCount, queuedDeletionsCount }` |
| **Fase 3** | | `storage_remove_original_source` / `storage_relink_original_source_native` *(para re-vincular origem após restore se desejado — `P1-02`)* | `{ fileId: string, confirmedCloudPropagation: boolean }` / `{ fileId: string }` *(diálogo no Rust)* | `{ removed: boolean, warning?: string }` / `{ linked: boolean }` |
| **Fase 3** | | `restore_begin_google_drive` / `restore_inspect_remote_snapshot` / `restore_execute_from_session` / `restore_cancel_session` *(pré-cofre)* | `{ consentAccepted }` / `{ sessionId }` / `{ sessionId, recoveryWords: string[24], policy: RestoreTargetPolicy, selectedSnapshotId? }` / `{ sessionId }` | `{ sessionId, accountHint }` / `{ vaultId, snapshotId, snapshotSeq, writerDeviceHint, createdUtc, existingLocalWalletsOrDids, candidates? }` / `{ restoredVaultId, downloadJobId }` / `{ cleared: true }` |
| **Fase 4** | **IPFS PSA Resiliente (Node)** | `storage_configure_ipfs_psa` / `restore_begin_ipfs_psa` *(validados por `ProviderEndpointValidator` anti-SSRF — `P0-04`)* | `{ endpointUrl, apiToken, gatewayUrl?, consentAccepted }` / `{ endpointUrl, apiToken, snapshotLabel, gatewayUrl?, consentAccepted }` | `{ configured: boolean }` / `{ sessionId: string }` |
| **Fase 5** | **Volumes Externos (Node)** | `storage_list_volumes` / `storage_rescan_volumes` / `storage_relocate_blobs_native` | `{}` / `{}` *(diálogo no Rust + trava FAT32)* | `VolumeInfo[]` / `{ jobId: string }` |

### 10.2 Eventos Tauri (Rust → Frontend — Fase 1A+)
- **ACL Tauri v2 (`B1`):** `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em `src-tauri/capabilities/desktop-vault.json` (Node + Cockpit; **proibido** `core:event:allow-emit` e `core:event:default`).
- `storage://job-progress` → `{ jobId, jobType, processedBytes, totalBytes, processedItems, totalItems, state }`
- `storage://catalog-updated` → `{ reason: 'import' | 'encrypt' | 'trash' | 'sync' | 'conflict' | 'restore' | 'rename' | 'move' | 'delete_folder' | 'prune_versions' }`
- `storage://provider-alert` → `{ provider, code: 'QUOTA_EXCEEDED' | 'TOKEN_REVOKED' | 'CONFLICT' | 'OFFLINE_VOLUME' | 'STALE_REMOTE' | 'ROTATION_SYNC_PENDING' | 'SNAPSHOT_TOO_LARGE' | 'BACKUP_MANIFEST_CORRUPTED' | 'REMOTE_DELETIONS_SUSPENDED', message }` *(mensagens livres de PII/nomes/caminhos — `UX-07`/`P2-07`)*
- `storage://vault-locked` → `{ pausedJobsCount, reason: 'manual' | 'inactivity' | 'maintenance' }`

---

## 11. Plano em Fases, Estratégia de Testes (Fault Injection, Fuzzing & Concorrência) e Critérios de Aceite

### 11.1 Entregas e Critérios Objetivos por Fase

| Fase | Entregas Principais | Critério Objetivo de Aceite e Testes Obrigatórios |
| :--- | :--- | :--- |
| **0 — Arquitetura** | Especificação v2.9 consolidada (`A1–A8`, `B1–B4`, `P0-01..05`, `P1-01..12`, `P2-01..13`) + preenchimento operacional da Seção 13 | Campos da Seção 13 (13.2–13.4) confirmados; baseline `cargo test` (`367 passed`) registrado |
| **Saneamento** *(1º Segurança → 2º Teste & CI → 3º Diálogos & Limpeza)* | **1. Etapa 0 (`P0-01`, `COR-08`):** bloqueio de `data_dir`, `data_local_dir`, `config_dir` (`devos`, `node`, `cockpit`), `~/.ipfs` e `$IPFS_PATH` + abertura única `O_NOFOLLOW`/anti-reparse + **identidade física `(dev, ino)` / `FILE_ID_128`** + `TokioFile::from_std` em `content.rs`; helpers `ipfs_*_inner(&VaultSession, ...)` (16 chamadas migradas em `ipfs_integration_tests.rs`).<br>**2. Etapa 1 (`ARQ-14`):** corrigir `PdfViewerLayout.tsx:330`; estender `.github/workflows/ci.yml` com `windows-latest` + Perl (e `macos-latest` se aplicável) preservando `build:cockpit`, `fmt` e `clippy`; validar `rusqlite` `["bundled-sqlcipher-vendored-openssl", "backup"]` + `tokio/time` + round-trip `VACUUM INTO`.<br>**3. Etapa 2:** `tauri-plugin-dialog = "2"` (`DialogPort`); `ipfs_publish_public` (bloqueando também `.devosvault`/`.dvbackup`), `ipfs_download_public_native`, confirmação em `ipfs_unpin_cid`; migrar `select_spreadsheet_file` e `export_vault_backup_native`/`restore_vault_backup_native` (`.devosvault` + sidecar `.manifest.json`, mantendo `_inner`); limpar mocks/paths livres e os 6 componentes não montados. | (1) Recusa comprovada para `devos_vault.sqlite*`, `real_estate.sqlite*`, `~/.ipfs/config`, `$IPFS_PATH`, **hardlinks externos para os bancos**, tentativa de troca por symlink (TOCTOU), FIFOs, `..`, caixa mista e cofre bloqueado; (2) `documents-and-reports.spec.tsx` e `infrastructure-page.spec.tsx` 100% verdes; (3) CI Linux + Windows verde com SQLCipher + `backup` + `VACUUM INTO` + `build:cockpit` + `fmt`/`clippy`; (4) cancelamentos retornam `cancelled: true` sem efeitos colaterais; (5) `ipfs_upload_file`, `ipfs_download_file` e `dialog:*` ausentes de `lib.rs`/`build.rs`/capabilities. |
| **1A — Motor Local** | `SMK` + `DEVOS/STORAGE_{WRAP,DATA,DB,MANIFEST}/V2`; `storage_vault_header` (Migração 6 com `vault_id`, `writer_device_id`, `last_manifest_seq`) + preservação da `SMK` em `restore_vault_backup_native` (`backupPassword?`); **`StorageSession` + `StorageKeyLease` RAII por bloco 1 MiB + `lock_all_sessions` (`P0-03`)**; auto-lock 15 min; `core:event:allow-listen`/`allow-unlisten` em `desktop-vault.json`; `node-storage.json` (só comandos F1A, sem stubs — `P1-07`); `shared/fs_atomic.rs`; **`storage.sqlite` (16 tabelas com `local_file_sources`, constraints `CHECK`, `idx_content_verified_sha256`, pré-seed `volumes('internal')` e `provider_configs('google_drive','ipfs_psa')` — `P1-02,06,09`)**; **`backup-manifest.json` autenticado com `HMAC-SHA256` + anti-rollback `last_manifest_seq` (`P0-02`)**; `operation_journal` de 9 passos (`P1-08`) + `job_queue` com orçamento estrito (`P1-11`). | *Fault injection* em cada um dos 9 passos do journal recupera sem perda; **adulteração de 1 byte, *rollback* de `manifestSeq` ou path inválido em `backup-manifest.json` bloqueia GC com `BACKUP_MANIFEST_CORRUPTED`**; 2 imports concorrentes do mesmo arquivo convergem via `idx_content_verified_sha256`; estresse concorrente `import + backup + lock_all_sessions` não causa deadlock nem uso de chave pós-zeroize; `restore_vault_backup_native` pós-rotação de senha preserva `SMK`; `security_tests.rs` valida `node-storage.json` excluída do Cockpit, sem stubs e sem `allow-emit`. |
| **1B — Scanner & Telas** | **`scanner.rs` endurecido (`P1-10`:** mesma partição, sem FIFOs/sockets/devices/symlinks/reparse/placeholders, prof. `<= 64`, lotes `500`, Unicode/nomes reservados Win); auto-reparo sem invalidar backups; pastas/versões/favoritos; migração idempotente `managed-pins.json → public_publications` no Node + fallback `app.try_state::<StorageDatabase>()` no Cockpit; ligar `IpfsView`/`IpfsFileManagerView` ao banco real (com **3 selos visuais honestos `P2-11`**, indicadores reais de fila `UX-03`, painel de integridade `UX-01,05`, versões `UX-04` e acessibilidade `UX-07`); desacoplar `/devos/ipfs` em `edition.cockpit.ts` (`#45b`). | Scanner rejeita FIFOs/devices/loops/outros mounts e detecta arquivo modificado durante a cópia; auto-reparo preserva blobs referenciados no manifesto HMAC; migração repetida de `managed-pins.json` é idempotente; `PLAIN_MANAGED` exibe `Importado (Sem Criptografia)` (nunca `"Protegido"`); `pnpm build:node`, `pnpm build:cockpit` e `InfrastructurePage` 100% verdes. |
| **2 — Proteção & Uso** *(1ª entrega comercial)* | `aes-gcm/stream` + `tar`; `.devosenc` v1 + helper `Aes256Gcm` dedicado (`> 16 MiB`); decifragem 100% → backup `auto` HMAC do lote → só então apaga `managed/`; **`SmkRecoveryEnvelope` + 5 comandos `vault_*recovery*` com sessão efêmera 5 min em RAM e higiene `Zeroizing` (`P0-05`, `P1-07`)** + painel de recuperação e aviso de limitação de rotação (`UX-02`, `P2-12`); **`.dvbackup` (TAR PAX) + `restore_from_local_backup_native` com `RestoreTargetPolicy` discriminado (`P1-05`)** e desvinculação `UNLINKED_RESTORED` em outro PC (`P1-02`); **`preview_protocol.rs` com capability tokens de 256b, TTL 10m, máx. 8 sessões, revogação instantânea no lock, `no-store`, guarda de *image bombs* e PDF.js sem scripts (`P1-12`)**; CSP nas 3 configs; lixeira local. | `SmkRecoveryEnvelope` recupera `SMK` sem tocar na `DEK`; `manifest.enc` de 20 MiB funciona; `clean` sem `newMasterPassword` e `replace_storage_only` com `newMasterPassword` são rejeitados pelo contrato; `.dvbackup` restaurado em outro `writer_device_id` marca `local_file_sources` como `UNLINKED_RESTORED`; **logout revoga instantaneamente URLs `devos-preview://` abertas (`403/404`), `Cache-Control: no-store` presente, imagem `20000x20000` e `.html`/`.svg` bloqueados**; fuzzing de TAR/`.devosenc` aprovado. |
| **3 — Google Drive & Restauração** | Google Drive OAuth 2.0 Loopback + **PKCE `S256` + `state`** (`access_token` só RAM, `refresh_token` cifrado `AAD 0x13` — `P1-04`); **Snapshot v1 com *Single-Writer* (`writer_device_id` + arquivos imutáveis `snapshot-<seq>-<id>.dvss` + pós-checagem de corrida — `P1-01`)**; retenção 3 snapshots + `storage_expire_retained_snapshots`; `adopt_remote` preservando `LOCAL_ONLY` e `local_file_sources`; restauração pré-cofre em máquina limpa (com `provider_configs` pré-semeado para todos os provedores e `volume_id = 'internal'` — `P1-06`); **remoção de original *copy-verify-before-unlink* (`P1-02`, `P1-03`)**; diagnóstico de provedor (`UX-06`) e manual de recuperação (`GOV-02`). | Corrida simulada de 2 `writer_device_id` publicando `seq = 11` preserva ambos os snapshots e abre `CONFLICT` sem sobrescrita; **restaurar pelo Drive um snapshot que contém `sync_replicas` de `google_drive` + `ipfs_psa` e objetos vindos de volume externo não viola FK**; restaurado em outro PC bloqueia `storage_remove_original_source` (`UNLINKED_RESTORED`); falha de hash na remoção de original não move nem propaga exclusão no OneDrive; máquina limpa restaura 100% do Drive. |
| **4 — IPFS Resiliente** | **`ProviderEndpointValidator` anti-SSRF/anti-rebinding (`P0-04`)** + conector Pinata PSA + checagem de versão mínima do Kubo (`>= 0.43.0`); restauração pré-cofre via Pinata + Kubo/gateway validado; trava *fail-closed* completa em `ipfs_unpin_cid` (CIDv0↔v1 via `cid`, DAG `refs -r` com timeout, `sync_replicas`, `remote_snapshots`); conflito Drive vs IPFS; auditoria contínua; rotação multi-provedor; avisos LGPD revisados (`P2-13`/`GOV-01`). | `ProviderEndpointValidator` rejeita `http://`, `127.0.0.1`, `169.254.169.254`, RFC1918, IPv6 ULA/mapeado, DNS rebinding e redirecionamento `302` com Bearer token; restauração completa via Pinata com PC de origem desligado; `ipfs_unpin_cid` bloqueia todos os vetores de custódia; rotação parcial mantém Recovery Key antiga ativa. |
| **5 — Volumes Externos** | Volume/HD externo só para blobs (`ONLINE` ↔ `OFFLINE_VOLUME`, trava FAT32 4 GB, realocação retomável); edição externa segura; modo opcional de movimento automático com remoção verificada. | Queda de energia e desconexão abrupta de volume passam no Linux e no Windows (e macOS se suportado) sem perda de blobs nem exclusão remota. |

### 11.2 Matriz Obrigatória de *Fault Injection*, Fuzzing e Concorrência (`ARQ-15`)
1. **Injeção de Falhas (*Fault Injection*):** testes automatizados abortando em cada estado de `operation_journal` (`PREPARING`, `STAGED_VERIFIED`, `COMMITTING_SWAP`, `UPDATING_MANIFEST`), simulando `ENOSPC` (disco cheio), `EBUSY`/sharing violation Windows, banco corrompido, `backup-manifest.json` com HMAC inválido ou `manifestSeq` regredido, perda de rede no meio do upload resumível, `401` token revogado e corrida de 2 escritores remotos.
2. **Fuzzing / Property-Based Testing:** alvos dedicados para o parser TAR PAX de `.dvbackup`, parser binário de cabeçalho `.devosenc` v1, parser de cabeçalho/payload de Snapshot v1 (incluindo *zip bombs* `zstd`), `SmkRecoveryEnvelope::validate_and_decode`, validador de caminhos/`fileName` do manifesto e `ProviderEndpointValidator`.
3. **Estresse de Concorrência:** execução paralela de `import (dedup) + encrypt + backup auto + listagem paginada UI + lock_all_sessions()` validando ausência de deadlock, latência de leitura WAL e zero acesso a chaves após bloqueio.

---

## 12. Matriz de Evolução Consolidada (v2.4 → v2.9)

| Origem | Problemas Identificados | Resolução Consolidada na v2.9 | Seções |
| :--- | :--- | :--- | :--- |
| **Auditoria Externa `P0` (`COR-01..08`)** | `(P0-01)` Hardlinks e TOCTOU contornavam canonicalização de caminho; `(P0-02)` `backup-manifest.json` sem autenticação criptográfica nem anti-rollback; `(P0-03)` concorrência entre `StorageSession` e `VaultSession::lock()`; `(P0-04)` risco de SSRF/DNS rebinding/redirect leak em endpoints PSA e gateways; `(P0-05)` tráfego das 24 palavras na WebView/IPC; `(COR-08)` auditoria operacional de `managed-pins.json` | Abertura `O_NOFOLLOW`/anti-reparse + identidade física `(dev, ino)`/`FILE_ID_128` + `TokioFile::from_std`; `HMAC-SHA256` (`DEVOS/STORAGE_MANIFEST/V2`) + `last_manifest_seq` + regex `fileName`; `lock_all_sessions` + `StorageKeyLease` RAII por bloco 1 MiB; `ProviderEndpointValidator` (`https:443`, allowlist PSA, DNS IP pinning, `Policy::none()`); sessão efêmera 5 min + `Zeroizing` + proibição de stores/storage WebView; procedimento operacional `COR-08` | Alerta Topo, §2, §3, §4, §5, §6.4, §7.2, §10, §11, Anexo B |
| **Auditoria Externa `P1` (`ARQ-01..15`)** | `(P1-01)` *Single-Writer* sem enforcement técnico; `(P1-02)` `original_source_path` sincronizado entre máquinas; `(P1-03)` `rename` para quarentena disparando exclusão prematura na nuvem; `(P1-04)` ciclo de tokens ambíguo; `(P1-05)` `newMasterPassword?` não discriminado; `(P1-06)` FKs de `sync_replicas` multi-provedor e `volume_id` externo quebrando restauração; `(P1-07)` comandos de Recovery Key citados na F1A antes da F2; `(P1-08)` recovery multi-arquivo; `(P1-09)` constraints SQL e dedup concorrente; `(P1-10)` scanner contra FIFOs/mounts/loops; `(P1-11)` orçamento de workers; `(P1-12)` tokens/cache/PDF.js no preview; `(ARQ-14,15)` matriz CI + fault injection/fuzzing | `writer_device_id` + snapshots imutáveis; 16ª tabela local `local_file_sources` fora do snapshot; *copy-verify-before-unlink*; matriz formal de tokens + OAuth PKCE `S256`; `RestoreTargetPolicy` discriminado; pré-seed de todos os `provider_configs` + normalização `volume_id='internal'`; zero stubs IPC por fase; journal 9 passos; `CHECK` + `idx_content_verified_sha256` + `BEGIN IMMEDIATE`; scanner endurecido; orçamento explícito RAM/CPU/WAL; tokens 256b + `no-store` + revogação no lock + PDF sem JS; suíte `ARQ-15` | §§0.1–0.4, §§3–11, Anexo A |
| **Auditoria Externa `P2` (`UX-01..07`, `GOV-01..04`)** | `PLAIN_MANAGED` não pode parecer "Protegido"; painéis de integridade, recuperação, fila, versões, provedores, acessibilidade, limitação da rotação da Recovery Key, manual de recuperação e escopo jurídico LGPD completo | 3 selos visuais obrigatórios (`Importado (Sem Criptografia)`, `Protegido (Criptografado Local)`, `Protegido & Sincronizado`), requisitos UX integrados às Fases 1B–3 e checklist jurídico expandido na Seção 13.3 | §1, §3.1, §4, §5.5, §11, §13.3 |
| **Auditorias Internas v2.6–v2.8 (`A1–A8`, `B1–B4`)** | ACL `core:event:allow-listen` em `desktop-vault.json`, isolamento Cockpit (`node-storage.json`, `!is_cockpit`, fallback `try_state`), helper AEAD `>16 MiB`, preservação da `SMK` pós-rotação de senha, extensão do `ci.yml` existente, `~/.ipfs` bloqueado, CORS `devos-preview://`, `VACUUM INTO` SQLCipher e `targetVaultPolicy` v1 sem perfil órfão | Mantidos integralmente na v2.9 | Todo o documento |

---

## 13. Campos Pendentes de Resposta / Confirmação Operacional

> **Instrução:** a Seção 13.1 já está verificada contra o repositório local. Preencher as Seções 13.2 a 13.4 eleva a **Preparação Operacional** para 100% e encerra formalmente a Fase 0.

### 13.1 Linha de Base Local do Repositório (Verificada em 28/12/2026 — Item 41)

| Campo | Comando Local | Valor / Resultado |
| :--- | :--- | :--- |
| **Hash do commit base** | `git rev-parse HEAD` | `44eb9426ada6bcc51e30edbcde254a83a4bc83a8` (`main`, árvore limpa) |
| **Toolchain Rust & Perl** | `rustc --version` / `which perl` | `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` presente |
| **Baseline de testes Rust** | `cargo test --manifest-path src-tauri/Cargo.toml` | **APROVADO: `367 passed; 0 failed; 7 ignored`** (`15.56s`) |
| **Baseline Rust pós-hotfix (Etapa 0)** | `cargo test --manifest-path src-tauri/Cargo.toml` *(após Etapa 0)* | `[PENDENTE: executar após aplicar Etapa 0 — não distribuir nova versão até passar]` |

### 13.2 Ambiente, Matriz Oficial de SOs/CI e Usuários Reais (Itens 4, 5, 38, `COR-08`, `ARQ-14`)

| # | Pergunta Operacional | Resposta |
| :--- | :--- | :--- |
| **4** | Em quais sistemas operacionais o app será oficialmente compilado, testado no CI e distribuído? *(Define se `.github/workflows/ci.yml` incluirá apenas `ubuntu-latest` + `windows-latest` ou também `macos-latest` — `ARQ-14`)* | `[PENDENTE: ex. Linux (AppImage/deb) + Windows 11 (NSIS/MSI) / incluir ou não macOS (DMG)]` |
| **5** | Já existem usuários reais usando o DevOS em produção? Em qual versão? | `[PENDENTE: Não / Sim — versão X.Y.Z]` |
| **5b** | Se sim, foi executada a auditoria operacional `COR-08` em `managed-pins.json` buscando possível publicação passada de `devos_vault.sqlite`, `real_estate.sqlite` ou `~/.ipfs/config`? | `[PENDENTE para produção — no ambiente local de desenvolvimento não há managed-pins.json nem banco ativo]` |
| **38** | Ainda existem usuários reais com cofres em formato legado `vault_header` (v1)? | `[PENDENTE: Não / Sim / Não sei]` |

### 13.3 Infraestrutura Externa e Compliance Jurídico LGPD Completo (Itens 30, 35, `P2-13` / `GOV-01`)

| # | Tema | Situação / Decisão |
| :--- | :--- | :--- |
| **30** | **Projeto Google Cloud + OAuth 2.0 Desktop (`drive.file` + PKCE `S256`)** | `[ ] Já existe (Client ID / status verificação: __________)` · `[ ] Será criado antes da Fase 3` |
| **35** | **Revisão Jurídica LGPD Completa (`P2-13` / `GOV-01`):** deve cobrir obrigatoriamente (1) base legal e tratamento de metadados/dados pessoais; (2) compartilhamento cifrado com Google Drive e Pinata; (3) **transferência internacional de dados**; (4) **termo de consentimento e irreversibilidade de publicações públicas no IPFS** (impossibilidade técnica de exclusão em nós de terceiros); (5) política de retenção/expiração de snapshots e logs sem PII; (6) delimitação de responsabilidade de serviços externos; (7) plano de comunicação de incidentes | `[PENDENTE: Responsável jurídico / data prevista de aprovação antes do lançamento da Fase 3]` |

### 13.4 Confirmação Formal das Decisões de Produto e Arquitetura (Itens 18–36 e 42–46)

*(Marque `[x]` em **Aprovado** ou preencha **Ajuste** caso queira alterar a sugestão consolidada nesta v2.9.)*

| # | Tema | Sugestão Consolidada na v2.9 | Status |
| :--- | :--- | :--- | :--- |
| **18** | Primeira entrega utilizável por cliente | Importar, cifrar (`.devosenc`) e fazer backup local `.dvbackup` + restauração em máquina limpa (fim da Fase 2) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **19** | Volumes máximos v1 + orçamento de recursos | Até **100 mil arquivos**, **500 GB** totais e **20 GB/arquivo**, com teto `<= 32 MiB` RAM nos workers (`P1-11`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **20** | Modelo de concorrência v1 | *Single-writer* com enforcement por `writer_device_id` e snapshots imutáveis (`P1-01`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **21** | Prazo e executor | Agente implementa por fase (sem comandos stub — `P1-07`), operador revisa, sem data fixa rígida | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **22–28** | Custódia, retenção, lixeira, taxonomia visual e remoção de original | 3 snapshots retidos, 20 gerações `auto`, 30d `pre_adopt`/`pre_restore` com manifesto autenticado HMAC (`P0-02`), 3 selos visuais sem chamar `PLAIN_MANAGED` de "Protegido" (`P2-11`), remoção de original *copy-verify-before-unlink* (`P1-03`) e desvinculação em outro PC (`P1-02`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **29** | Primeiro provedor IPFS PSA + Anti-SSRF | **Pinata** primeiro (conta do usuário), validado por `ProviderEndpointValidator` (`https:443` + allowlist + DNS pinning — `P0-04`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **31** | Blobs públicos no IPFS | Somente via fluxo separado com consentimento explícito, confirmação nativa e bloqueio físico anti-hardlink (`P0-01`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **32** | Escopo da Storage Recovery Key | Recupera **apenas Storage (`SMK`)**, nunca Senha Mestre nem Carteiras/DIDs (`RestoreTargetPolicy` discriminado: `'clean' \| 'replace_storage_only'`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **33** | 24 palavras na WebView (`P0-05`) | Aceito na v1 com sessão efêmera 5 min em RAM, `Zeroizing`, zero persistência/stores no React e limite residual declarado na §4 | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **34** | Escopo de logs e diagnóstico | Sem nomes de arquivo, caminhos pessoais, tokens, senhas ou palavras nos logs e alertas | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **36** | Plano B do SQLCipher | Se build vendored bloquear em algum SO, usar colunas sensíveis cifradas com AEAD (`storage_key`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **42** | Tempo do bloqueio automático | **15 minutos** de inatividade, configurável, disparando `lock_all_sessions` (`P0-03`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **43** | Cofre desbloqueado no IPFS | **Sim** para todos os comandos de arquivos/pins e controle do daemon (`start`/`stop`/`restart`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **44** | Distribuição do Kubo (IPFS) | **Instalado pelo usuário** na v1, com verificação de versão mínima (`>= 0.43.0`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **45** | Storage no DevOS Cockpit | **Não na v1** (isolado em `node-storage.json` + `!is_cockpit`) | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **45b** | Destino de `/devos/ipfs` no Cockpit (Fase 1B) | **Remover** do menu/rotas do Cockpit (mantendo `InfrastructurePage` em `/devos/infrastructure`) · *(ou view enxuta Kubo)* | `[ ] Remover (Recomendado)` · `[ ] View Kubo` |
| **46** | Componentes IPFS não montados hoje | **Remover** no Saneamento (`StorageProofCard` e demais 5 componentes sem rota) | `[ ] Aprovado` · `[ ] Ajuste: ___` |

---

## Anexo A — Matriz de Rastreabilidade das Condições Obrigatórias (Etapa 0 a Fase 4)

| # | Condição Obrigatória | Fase Alvo | Seção | Teste Automatizado Obrigatório |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Identidade física do descritor aberto (`O_NOFOLLOW`/anti-reparse + `(dev,ino)`/`FILE_ID_128` + `TokioFile::from_std` — `P0-01`) | **Etapa 0** | Topo, §4, Anexo B.1 | Hardlink externo para `devos_vault.sqlite`/`real_estate.sqlite`, troca por symlink (TOCTOU) e FIFO são recusados |
| 2 | `backup-manifest.json` autenticado por `HMAC-SHA256` (`storage_manifest_key`) + anti-rollback `last_manifest_seq` + regex `fileName` (`P0-02`) | **Fase 1A** | §5.2, §7.2 | Adulterar 1 byte, regredir `manifestSeq` ou injetar `../` em `fileName` aborta GC/poda com `BACKUP_MANIFEST_CORRUPTED` |
| 3 | Coordenador único `lock_all_sessions` + `StorageKeyLease` RAII por bloco de 1 MiB (`P0-03`) | **Fase 1A** | §5.4 | Estresse concorrente `import + encrypt + lock_all_sessions` drena sem deadlock e impede qualquer acesso a chave após zeroize |
| 4 | Preservação da `SMK` ativa em `restore_vault_backup_native` (inclusive pós-rotação de senha) | **Fase 1A** | §5.3 | Restaurar backup pré-Storage ou tirado antes de `rotate_vault_password` mantém `SMK` e `storage.sqlite` legíveis |
| 5 | Separação `local_file_sources` fora de Snapshot v1 (`P1-02`) + pré-seed de todos os `provider_configs` e normalização `volume_id='internal'` (`P1-06`) | **Fase 1A / 3** | §6.2, §7.1, §9.4 | Snapshot não contém paths locais; restaurar snapshot com réplicas `google_drive` + `ipfs_psa` e volume externo não viola FK; arquivo restaurado em outro PC fica `UNLINKED_RESTORED` |
| 6 | Protocolo transacional multi-arquivo de 9 passos (`P1-08`) + deduplicação concorrente `idx_content_verified_sha256` (`P1-09`) | **Fase 1A / 2** | §7.1, §8 | *Fault injection* em cada passo recupera de forma idempotente; imports paralelos do mesmo conteúdo convergem sem duplicar blob |
| 7 | Zero comandos stub entre fases (`P1-07`) + contratos discriminados `RestoreTargetPolicy` (`P1-05`) + higiene `Zeroizing` da Recovery Key (`P0-05`) | **Fase 1A / 2** | §3.2, §5.2, §10.1 | `security_tests.rs` verifica ausência de stubs; `clean` sem senha e `replace_storage_only` com senha falham na desserialização; sessão RAM das 24 palavras expira/limpa no lock |
| 8 | Formato `.dvbackup` (TAR PAX + AEAD dedicado `<= 64 MiB`) + arquivamento `storage-header-archived.json` em `replace_storage_only` | **Fase 2** | §6.3, §9.4 | Round-trip `.dvbackup` (incluindo `manifest.enc > 16 MiB` e fuzzing TAR) + preservação de `devos_vault.sqlite` |
| 9 | Preview seguro com capability tokens de 256b, revogação instantânea no lock, `Cache-Control: no-store`, guarda de *image bombs* e PDF.js sem scripts (`P1-12`) | **Fase 2** | §9.3 | Token revogado imediatamente após `lock_all_sessions`; `no-store` e CORS estrito presentes; imagem `20000x20000` e `.html`/`.svg` recusados |
| 10 | Enforcement *Single-Writer* (`writer_device_id` + snapshots imutáveis — `P1-01`), `adopt_remote` preservando `LOCAL_ONLY` e remoção de original *copy-verify-before-unlink* (`P1-03`) | **Fase 3** | §6.2, §9.2 | Disputa simultânea de 2 escritores abre `CONFLICT` sem perder snapshot; falha de hash na remoção de original não move o arquivo da pasta sincronizada |
| 11 | `ProviderEndpointValidator` anti-SSRF, anti-DNS-rebinding e `redirect::Policy::none()` (`P0-04`) | **Fase 4** | §6.4 | Endpoints HTTP, IPs privados/loopback/link-local/metadata, DNS rebinding e redirects `302` com Bearer token são bloqueados |

---

## Anexo B — Guia de Execução do Saneamento (Ordem Estrita, Arquivos Exatos e Testes)

> **Ordem obrigatória de execução:** **(1) Etapa 0: Correção urgente de segurança + identidade física (`P0-01`)** → **(2) Etapa 1: Corrigir teste falhando + CI + SQLCipher** → **(3) Etapa 2: Diálogos nativos + limpeza das telas reais**.

### B.1 Etapa 0 — Correção Urgente de Segurança com Identidade Física (`P0-01`)
1. **`src-tauri/src/modules/ipfs/content.rs`:**
   - Bloquear origem de upload e destino de download dentro de `data_dir()/{devos,br.aspp.devos.node,br.aspp.devos.cockpit}` (+ `data_local_dir()` no Windows), `config_dir()/{devos,br.aspp.devos.node,br.aspp.devos.cockpit}`, `dirs::home_dir().join(".ipfs")` e `std::env::var_os("IPFS_PATH")`, usando `canonicalize_deepest_existing_ancestor` com comparação *case-insensitive* no Windows/macOS e rejeitando `..` e symlinks/reparse points.
   - No upload, abrir o arquivo uma única vez com `O_NOFOLLOW` (Unix) / verificação anti-reparse (`FILE_FLAG_OPEN_REPARSE_POINT` + `GetFileInformationByHandle` no Windows), exigir `is_file()` regular, extrair `PhysicalFileId` (`(dev, ino)` no Unix / `FILE_ID_INFO` 128 bits no Windows), recusar se coincidir com a identidade física de qualquer arquivo sensível existente nas pastas bloqueadas (bloqueando *hardlinks*) e transmitir diretamente via `tokio::fs::File::from_std(file)` (zero TOCTOU).
2. **`src-tauri/src/commands/ipfs_commands.rs`:** extrair helpers `pub(crate) async fn ipfs_*_inner(session: &VaultSession, ...)` exigindo `session.is_unlocked()` nos 7 comandos de arquivos/pins (`ipfs_upload_file`, `ipfs_download_file`, `ipfs_pin_cid`, `ipfs_unpin_cid`, `ipfs_verify_cid_custody`, `ipfs_verify_all_pins`, `ipfs_list_managed_pins`) e nos 3 comandos do daemon (`ipfs_start_daemon`, `ipfs_stop_daemon`, `ipfs_restart_daemon`).
3. **`src-tauri/src/tests/ipfs_integration_tests.rs`:** migrar as 16 chamadas diretas (`linhas 249, 3196–3337, 3448, 5662`) para `ipfs_*_inner(&unlocked_session, ...)` e adicionar testes de recusa para `devos_vault.sqlite`, `-wal`, `-shm`, `real_estate.sqlite`, `~/.ipfs/config`, `$IPFS_PATH`, **hardlink externo para `devos_vault.sqlite` e `real_estate.sqlite`**, tentativa de troca por symlink, FIFO Unix, `..`, caixa mista e `VaultSession` bloqueada.
4. **Validação local obrigatória:** `cargo test --manifest-path src-tauri/Cargo.toml` + `cargo clippy` + `cargo fmt --check`.

### B.2 Etapa 1 — Linha de Base Verde, CI e SQLCipher
1. **`src/shared/components/pdf-viewer/PdfViewerLayout.tsx:330`:** corrigir `theme.vars?.borders.subtle ?? theme.palette.divider` restaurando 250/250 testes frontend.
2. **`.github/workflows/ci.yml` (estender existente):** adicionar `windows-latest` + Perl para OpenSSL vendored do SQLCipher (e `macos-latest` se confirmado na §13.2 #4), mantendo `pnpm check:arch`, `lint`, `ts:check`, `test`, `build:node`, `build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test --verbose` e `cargo clippy`.
3. **`src-tauri/Cargo.toml`:** adicionar `tauri-plugin-dialog = "2"`, feature `"time"` em `tokio` e `rusqlite = { version = "0.32", features = ["bundled-sqlcipher-vendored-openssl", "backup"] }`.
4. **`src-tauri/src/tests/security_tests.rs`:** testar abertura WAL de `devos_vault.sqlite`, round-trip `export_vault_backup_inner` (`VACUUM INTO ?1`) + `restore_vault_backup_inner` sob SQLCipher, não-regressão de `real_estate.sqlite` e Online Backup API + `PRAGMA cipher_integrity_check` em banco SQLCipher cifrado.

### B.3 Etapa 2 — Diálogos Nativos e Limpeza das Telas Reais
1. **`src-tauri/build.rs` & `src-tauri/capabilities/desktop-vault.json`:** substituir `ipfs_upload_file`/`ipfs_download_file` por `ipfs_publish_public`/`ipfs_download_public_native`; substituir `export_vault_backup`/`restore_vault_backup` por versões `_native`; manter `capabilities/default.json` vazio e sem `dialog:*`.
2. **`src-tauri/src/lib.rs`:** registrar `.plugin(tauri_plugin_dialog::init())` e atualizar `app_invoke_handler!`.
3. **`src-tauri/src/commands/ipfs_commands.rs`, `real_estate_commands.rs` & `vault_commands.rs`:** introduzir `DialogPort` (real assíncrono + fake de teste); recusar extensões `.devosvault`/`.dvbackup` em `ipfs_publish_public`; exigir confirmação nativa em `ipfs_publish_public` e `ipfs_unpin_cid` (preservando `force_external_unpin` e `confirm_shared_repo_unpin`); impor extensão `.devosvault` + checagem do sidecar `.manifest.json` nos backups do cofre (mantendo `_inner` com path resolvido para os testes em `wallet_commands.rs:712,782,802`).
4. **Frontend (`src/`):** atualizar `vault-bridge.ts`, `wallet-bridge.ts`, `real-estate-bridge.ts`, `ipfs-contracts.ts`, `ipfs-bridge.ts` e `use-ipfs-storage.ts`; remover mocks/paths livres de `ipfs-file-manager-view.tsx`, `ipfs-storage-providers.tsx`, `ipfs-data-activity-card.tsx` e `ipfs-storage-overview-card.tsx`; remover os 6 componentes não montados e limpar `src/modules/ipfs/index.ts`; atualizar `ipfs-module.spec.tsx` mantendo `infrastructure-page.spec.tsx` e `documents-and-reports.spec.tsx` 100% verdes.

### B.4 Critérios de Aceite Obrigatórios do Saneamento (8 Verificações)
1. Recusa comprovada para `devos_vault.sqlite*`, `real_estate.sqlite*`, `~/.ipfs/config`, `$IPFS_PATH`, **hardlinks externos**, substituição por symlink (TOCTOU), FIFOs, `.devosvault`/`.dvbackup`, `..`, caixa mista e cofre bloqueado.
2. `src/test/documents-and-reports.spec.tsx` e `src/test/infrastructure-page.spec.tsx` passam 100%.
3. CI Linux + Windows verde compilando SQLCipher + `backup` e validando `VACUUM INTO` em `devos_vault.sqlite`, `real_estate.sqlite` e banco SQLCipher cifrado.
4. Cancelar diálogo ou confirmação em `ipfs_publish_public` retorna `cancelled: true` sem chamar Kubo nem alterar `managed-pins.json`.
5. Cancelar `ipfs_download_public_native` não cria arquivo nem `.partial`.
6. Cancelar `ipfs_unpin_cid` preserva o pin; confirmar despina respeitando `force_external_unpin` e `confirm_shared_repo_unpin`.
7. `ipfs_upload_file`, `ipfs_download_file` e `dialog:*` ausentes de `lib.rs`, `build.rs`, `capabilities/*.json` e `ipfs-bridge.ts`.
8. `pnpm check:arch`, `pnpm lint`, `pnpm ts:check`, `pnpm test`, `pnpm build:node`, `pnpm build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test` e `cargo clippy` passam 100%.
