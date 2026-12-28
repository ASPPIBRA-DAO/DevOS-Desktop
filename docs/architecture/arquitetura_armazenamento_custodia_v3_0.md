# Arquitetura de Armazenamento e Custódia — DevOS Desktop (v3.0)

**Status:** Especificação Normativa Final v3.0 — Consolidada contra o código-fonte real (`A1–A8`, `B1–B4`) e fechada com **100% dos achados das duas rodadas de auditoria técnica externa (`COR-01..08`, `ARQ-01..15` e `V29-001..020`)**, restando apenas os **campos operacionais/jurídicos da Seção 13** · **Fase:** 0 → Correção de Segurança Imediata + Saneamento · **Data:** 28/12/2026  
**Finalidade deste documento:** servir como **especificação normativa única, autocontida e reproduzível** para homologação arquitetural e implementação do módulo de Armazenamento e Custódia, documentando com exatidão:
1. **(a)** o que **já existe** hoje no repositório (com `arquivo:linha` verificados);
2. **(b)** a **correção urgente de segurança** (bloqueio de diretórios internos e `~/.ipfs`, abertura simbólica `libc::O_NOFOLLOW` / anti-reparse, validação de identidade física `(dev, ino)` / `FILE_ID_128` contra *hardlinks*, descritores `dirfd` e streaming `TokioFile::from_std` zero-TOCTOU — `V29-001`, `V29-011`);
3. **(c)** a arquitetura desacoplada (`Storage Core` vs. `Infraestrutura IPFS`), hierarquia isolada `DEK` vs. `SMK`, **AEAD independente por bloco de 1 MiB (`AES-256-GCM-CHUNKED-BE32-V1`) 100% compatível com `StorageKeyLease` RAII e busca `Range 206` em $O(1)$ (`V29-004`)**, matriz formal de unicidade de nonces e evolução criptográfica (`V29-014`, `V29-015`), serialização binária canônica determinística com vetor de teste HMAC-SHA256 e âncora anti-rollback em 3 camadas (`V29-003`, `V29-012`), cliente anti-SSRF com `.no_proxy()` determinístico (`V29-002`, `V29-013`), *Single-Writer* com `If-Match` / fencing monotônico e recuperação de lease (`V29-006`), orçamento global unificado `GlobalMemoryBudget` de `64 MiB` (`V29-008`), modelo SQLCipher com `db_generation_meta` (`V29-009`), preview unificado (incluindo texto) sob capability tokens (`V29-007`), exclusão segura de originais vinculada a handle/`dirfd` (`V29-005`) e os dois fluxos formais de `ipfs_publish_public` (`V29-010`);
4. **(d)** permissões por SO (incluindo DACL restritiva no Windows — `V29-016`), stack, capabilities/ACL Tauri v2 sem comandos stub, matriz de *fault injection*/fuzzing/concorrência e **campos operacionais de governança/LGPD (Seção 13)**.

> **Linha de base verificada no repositório (`main`, árvore limpa):**
> - **Hash do commit (`git rev-parse HEAD`):** `44eb9426ada6bcc51e30edbcde254a83a4bc83a8`
> - **Toolchain local:** `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` presente · `libc 0.2.190` já presente em `src-tauri/Cargo.lock`
> - **Backend Rust (`cargo test --manifest-path src-tauri/Cargo.toml`):** **APROVADO — `367 passed; 0 failed; 7 ignored`** (`15.56s`)
> - **Frontend (`ts:check`, `lint`, `check:arch`, `build:node`, `build:cockpit`):** **APROVADOS** (669 módulos em `depcruise`, 0 violações; warning de chunk > 500 kB em `mount-*.js`).
> - **Frontend (`vitest run`):** **249/250 aprovados — 1 FALHA existente** em `src/test/documents-and-reports.spec.tsx` (`TypeError: Cannot read properties of undefined (reading 'borders')` em `src/shared/components/pdf-viewer/PdfViewerLayout.tsx:330`, introduzida no commit `77238fb`) — corrigir no Saneamento.
> - **CI (`.github/workflows/ci.yml:1-110`):** **JÁ EXISTE** (apenas `ubuntu-latest`, executando `check:arch`, `lint`, `ts:check`, `test`, `build:node`, `build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test --verbose` e `cargo clippy`) — **estender** com `windows-latest` + Perl no Saneamento (e `macos-latest` caso macOS seja confirmado na Seção 13.2 #4) sem remover nenhuma etapa atual.

---

## ⚠️ ALERTA URGENTE — Correção de Segurança Imediata (Pré-Fase / Etapa 0 Bloqueadora)

Uma auditoria direta no código-fonte confirmou uma **falha crítica de exposição de dados já existente hoje** no módulo IPFS:

1. **Onde os bancos internos e as chaves do nó P2P ficam:** `src-tauri/src/lib.rs:167,178-179,229-231` resolve os bancos via `app_handle.path().app_data_dir()?`:
   - `$DATA_DIR/br.aspp.devos.node/devos_vault/devos_vault.sqlite` (`-wal`, `-shm`)
   - `$DATA_DIR/br.aspp.devos.cockpit/devos_vault/devos_vault.sqlite` (`-wal`, `-shm`)
   - `$DATA_DIR/br.aspp.devos.cockpit/real_estate/real_estate.sqlite` *(banco cadastral em texto claro da edição Admin)*
   - `~/.ipfs/config` e `~/.ipfs/keystore/*` (ou `$IPFS_PATH`), contendo `Identity.PrivKey` (chave privada Ed25519 do `PeerID` em texto claro Base64).
2. **O que `validate_user_file_path` bloqueia hoje:** `src-tauri/src/modules/ipfs/content.rs:334-336` bloqueia **apenas** `dirs::data_dir().join("devos")` por caminho antes de reabrir em `TokioFile::open(&path)` (`content.rs:514`), deixando os diretórios das duas edições, `~/.ipfs`, *hardlinks* externos e uma janela TOCTOU expostos. Além disso, `src-tauri/src/storage/local_database.rs:1675-1684` usa literais octais/numéricos manuais para `O_NOFOLLOW` e `ELOOP` em vez de constantes simbólicas da `libc`.
3. **Sem checagem de cofre desbloqueado:** nenhum dos 15 comandos em `src-tauri/src/commands/ipfs_commands.rs:1-274` recebe `State<'_, VaultSession>`.

### Escopo Obrigatório da Correção Imediata (Etapa 0 — Incorporando `V29-001` e `V29-011`)
1. **Constantes simbólicas `libc::O_NOFOLLOW` + Validação da Cadeia de Diretórios + Identidade Física (`content.rs` & `local_database.rs`):**
   - **Proibição de literais octais manuais (`V29-001`):** declarar `[target.'cfg(unix)'.dependencies] libc = "0.2"` em `src-tauri/Cargo.toml` (reutilizando `libc 0.2.190` já travada no `Cargo.lock`, zero novas dependências externas) e usar **exclusivamente** `libc::O_NOFOLLOW`, `libc::O_DIRECTORY`, `libc::O_CLOEXEC` e `libc::ELOOP` (mais `libc::EFTYPE` no macOS/BSD) tanto em `content.rs` / `shared/fs_atomic.rs` quanto na refatoração de `local_database.rs:1674-1688` (garantindo o valor correto de ABI do kernel tanto em `linux/x86_64` quanto em `linux/aarch64` e `macos`).
   - **Fronteira de diretórios bloqueados (upload e download):**
     - `dirs::data_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}` *(e equivalentes em `dirs::data_local_dir()` no Windows + `app_handle.path().app_data_dir()`)*;
     - `dirs::config_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}`;
     - `dirs::home_dir().join(".ipfs")` e `std::env::var_os("IPFS_PATH")`.
     - Comparação canonicalizada (`canonicalize_deepest_existing_ancestor` para destinos novos), rejeitando `..` e aplicando normalização ***case-insensitive* no Windows e no macOS**.
   - **Validação da cadeia de diretórios pais e abertura única sem TOCTOU (`V29-011`):**
     - **Unix (Linux/macOS):** abrir o diretório pai com `libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC` (validando `fstat` do `dirfd` e sua posição canônica fora das raízes proibidas) e abrir o arquivo alvo relativo ao `dirfd` via `libc::openat(dirfd, file_name, libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC)`.
     - **Windows:** validar que nenhum ancestral existente na cadeia até a raiz do volume é reparse point não confiável dentro das raízes protegidas e abrir o arquivo uma única vez com `FILE_FLAG_OPEN_REPARSE_POINT`, rejeitando `FILE_ATTRIBUTE_REPARSE_POINT` via `GetFileInformationByHandle` e qualquer objeto não regular (`!metadata.is_file()`: FIFOs, pipes, sockets, devices).
   - **Identidade física anti-hardlink diretamente no descritor aberto (`PhysicalFileId`):**
     - Extrair `(meta.dev(), meta.ino())` no Unix (`MetadataExt`) e `(VolumeSerialNumber, FileId: [u8; 16])` de 128 bits no Windows (`GetFileInformationByHandleEx(..., FileIdInfo, ...)` para NTFS/ReFS) sobre o **próprio `std::fs::File` aberto**;
     - Comparar contra o conjunto de `PhysicalFileId` de todos os arquivos internos sensíveis existentes (`devos_vault.sqlite*`, `real_estate.sqlite*`, `storage.sqlite*`, `storage-header*.json`, `backup-manifest.json`, `swap-journal.json`, `managed-pins.json*`, `db/backups/*`, `~/.ipfs/config`, `~/.ipfs/keystore/*`), recusando qualquer coincidência (100% imune a *hardlinks* externos);
     - Converter **esse mesmo `std::fs::File`** em `tokio::fs::File::from_std(file)` para o streaming ao Kubo (**zero reabertura por caminho**).
2. **Exigir `State<'_, VaultSession>` desbloqueado via helpers `pub(crate) async fn ipfs_*_inner(session: &VaultSession, ...)`:**
   - Aplicar nos 7 comandos de arquivos/pins e nos 3 comandos do daemon (`start`/`stop`/`restart`), migrando as 16 chamadas diretas de `src-tauri/src/tests/ipfs_integration_tests.rs` (`linhas 249, 3196–3337, 3448, 5662`).
3. **Testes obrigatórios (`V29-001`):** asserção unitária de `libc::O_NOFOLLOW != 0` e rejeição real de symlink em Linux `x86_64` e `aarch64`, *hardlink* externo para `devos_vault.sqlite` e `real_estate.sqlite`, tentativa de substituição de diretório pai/arquivo por symlink, FIFO, `..`, caixa mista e cofre bloqueado.
4. **Auditoria operacional (`COR-08`):** se houver instalações reais, inspecionar `managed-pins.json` buscando nomes/tamanhos/hashes dos bancos e de `config`.

---

## 0. Inventário do Repositório, Edições, Fronteira de Domínio e Stack

### 0.1 Fronteira Storage Core vs. IPFS e Escopo de Edições

```text
DEVOS DESKTOP
  └── STORAGE CORE (Dono exclusivo da custódia, criptografia, catálogo, integridade e recuperação)
        ├── Cryptographic Engine (.devosenc chunked AEAD, SmkRecoveryEnvelope, HMAC manifesto)
        ├── Storage Session Manager (lock_all_sessions, StorageKeyLease RAII, GlobalMemoryBudget 64 MiB)
        ├── SQLCipher Database (16 tabelas de domínio + db_generation_meta, WAL 1W/2R)
        ├── File Custody & Scanner (O_NOFOLLOW/openat, PhysicalFileId, copy-verify-before-delete)
        ├── Backup & Recovery (.dvbackup TAR PAX, backup-manifest.json HMAC + âncora 3 camadas)
        ├── Job Queue & Transactional Journal (9 passos idempotentes com verificação de geração/hash)
        ├── Preview Protocol (devos-preview:// capability tokens 256b para binários E textos)
        └── Provider Manager (ProviderEndpointValidator .no_proxy() + DNS IP pinning)
              ├── Google Drive (OAuth2 PKCE S256 + catalog-head.json If-Match ETag)
              └── IPFS PSA (Pinata + KuboClient .no_proxy() apenas como transporte de blocos)
```

| Edição | Identificador / Config | Escopo Storage v1 | Bancos SQLite |
| :--- | :--- | :--- | :--- |
| **DevOS Node** *(comercial público)* | `br.aspp.devos.node` · `tauri.node.conf.json` · `vite --mode node` | **Alvo comercial público** do módulo de Armazenamento e Custódia | `devos_vault.sqlite` (singleton: DEK + `storage_vault_header`) + **`storage.sqlite`** (SQLCipher, Fase 1A) |
| **DevOS Cockpit** *(interna Admin)* | `br.aspp.devos.cockpit` · `tauri.cockpit.conf.json` · `vite --mode cockpit` | **Fora do Storage na v1** *(decisão #45)*; mantém Cadastro Imobiliário e `InfrastructurePage`. Isolado por: **(1)** `capabilities/node-storage.json` ausente do Cockpit (com `core:event:allow-listen`/`allow-unlisten` em `desktop-vault.json` para `AppBootstrapProvider`); **(2)** inicialização e comandos de Storage restritos a `!is_cockpit` em `lib.rs` (adicionados fase a fase sem stubs); **(3)** fallback `app.try_state::<StorageDatabase>()` → `managed-pins.json` em `ipfs_list_managed_pins`; **(4)** remoção/desacoplamento de `/devos/ipfs` em `edition.cockpit.ts:88-131` na Fase 1B *(decisão #45b)* | `devos_vault.sqlite` + `real_estate.sqlite` (`is_cockpit == true` em `lib.rs:229`) |

### 0.2 Stack e Dependências por Fase

| Camada | Já Existe no Repositório (Verificado) | A Adicionar / Alterar por Fase |
| :--- | :--- | :--- |
| **Desktop & ACL** | Tauri `2.12.1`, `tauri-build 2.7.1`, `tauri-plugin-log 2` (`lib.rs:141-150`). Sem `core:event:*` nem `tauri-plugin-dialog`. | **Saneamento:** `tauri-plugin-dialog = "2"` (só Rust, zero `dialog:*` na WebView)<br>**Fase 1A:** `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em `desktop-vault.json`; `node-storage.json` só no Node (sem stubs)<br>**Fase 2:** `devos-preview:` e `http://devos-preview.localhost` em `img-src`, `media-src`, `connect-src` nas **3** configs + CORS estrito e `Cache-Control: no-store` |
| **Backend & Syscalls** | Rust `2024` (`1.92` / `rustc 1.99.0`), `tokio 1` (sem `time`), `tokio-util 0.7`, `reqwest 0.12` (`KuboClient` já usa `.no_proxy().redirect(Policy::none())` em `client.rs:90-94`), `serde 1.0`, `thiserror 2.0`, `chrono 0.4`, `uuid 1`, `dirs 6`, `open 5`, `sysinfo 0.33`, `url 2.5`; `libc 0.2.190` já no `Cargo.lock` | **Etapa 0:** `[target.'cfg(unix)'.dependencies] libc = "0.2"` (`libc::O_NOFOLLOW`, `openat`, `unlinkat` — `V29-001`, `V29-005`)<br>**Saneamento / Fase 1A:** feature `"time"` em `tokio`; âncora opcional de SO (Credential Manager / Keychain / Secret Service) ou interface abstrata `MonotonicAnchorPort` (`V29-003`)<br>**Fase 2:** crate `tar` (TAR PAX)<br>**Fase 3:** crate `zstd`<br>**Fase 4:** crate `cid` |
| **Criptografia** | `aes-gcm 0.10`, `argon2 0.5`, `bip39 2.1` (`rand`, `zeroize`), `zeroize 1.8`, `sha2 0.10`, `hmac 0.12`, `ring 0.17`, `rand 0.8`, `base64 0.22`, `hex 0.4`, `bs58 0.5`. *(Teto de `16 MiB` em `VaultCrypto::encrypt_with_aead` em `encryption.rs:32`)* | **Zero novas crates criptográficas!**<br>**Fase 1A:** `HMAC-SHA256` (`hmac 0.12`) sobre serialização binária canônica do `backup-manifest.json`<br>**Fase 2:** `.devosenc` v1 usa `aes_gcm::Aes256Gcm` independente por bloco de 1 MiB (`AES-256-GCM-CHUNKED-BE32-V1` — `V29-004`, dispensando estado contínuo `aead::stream`) + helper `Aes256Gcm` dedicado para `manifest.enc` (`<= 64 MiB`) e Snapshot (`<= 128 MiB`) |
| **Banco de Dados** | `rusqlite = { version = "0.32", features = ["bundled"] }`; `VACUUM INTO ?1` em `local_database.rs:1568-1589` | **Saneamento:** `rusqlite` com `features = ["bundled-sqlcipher-vendored-openssl", "backup"]` (testando Perl no CI Windows e round-trip `VACUUM INTO` em `devos_vault.sqlite`) |
| **Frontend Web** | React `19.1.1`, TS `6.0.2`, Vite `8.0.8`, React Router `7.9.3`, `zod 3.25.76`, `pdfjs-dist 6.5.438`, `vitest 4.1.10`, `dependency-cruiser 16.10.3` | **Saneamento:** corrigir `PdfViewerLayout.tsx:330` e limpar mocks<br>**Fase 2:** unificar preview textual sob `devos-preview://` (`V29-007`), PDF.js sem scripts e 3 selos visuais honestos |

### 0.3 Permissões Restritivas de Arquivos por Sistema Operacional (`V29-016`)

Todos os arquivos e diretórios sensíveis do DevOS (`<devos-data>/devos_vault/`, `<devos-data>/db/`, `storage.sqlite*`, `backup-manifest.json`, `storage-header.bak.json`, `swap-journal.json`, `<devos-data>/quarantine/` e `<devos-data>/store/`) devem aplicar controle de acesso explícito do SO na criação:
- **Linux e macOS (Unix):** diretórios criados com modo `0700` e arquivos sensíveis com modo `0600` (já existente para `devos_vault.sqlite` em `local_database.rs:212-228` e estendido a todo o `storage_manager`).
- **Windows (NTFS):** aplicar DACL explícita (`SetNamedSecurityInfoW` / SDDL `D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;<CurrentUserSID>)`) nos diretórios `<devos-data>/devos_vault`, `<devos-data>/db`, `<devos-data>/quarantine` e `<devos-data>/store`, habilitando `PROTECTED_DACL_SECURITY_INFORMATION` para **remover herança de grupos amplos (`Users`, `Authenticated Users`, `Everyone`)** e restringir leitura/escrita exclusivamente ao SID do usuário proprietário e `SYSTEM`.

### 0.4 Governança de Repositório e Sincronização IPC
- Branch única `main` — nunca criar branches e nunca executar `git push` automático; **1 arquivo criado/modificado = 1 commit atômico**; gerenciador **`pnpm`**.
- **Regra anti-stub (`P1-07`):** nenhum comando IPC é adicionado em `commands/*.rs`, `lib.rs`, `build.rs` ou `node-storage.json` antes da fase em que seu comportamento real e seus testes existem.
- **Validação obrigatória por entrega:** `pnpm check:arch`, `pnpm lint`, `pnpm ts:check`, `pnpm test`, `pnpm build:node`, `pnpm build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test` e `cargo clippy`.

---

## 1. Princípios Invioláveis e Taxonomia Visual

1. **Nada é removido da máquina sem cópia recuperável e comprovada.**
2. **Toda sincronia sai cifrada com nomes opacos.** Publicar em aberto no IPFS é fluxo separado com confirmação nativa explícita do conteúdo exato que sairá em texto claro (`V29-010`).
3. **Ausência de arquivo ou volume nunca dispara exclusão remota.**
4. **Operações longas são retomáveis e cooperativas:** nenhum material de chave permanece vivo fora de um `StorageKeyLease` curto de 1 bloco (`1 MiB`), garantindo zero uso pós-bloqueio e zero deadlock com `VaultSession::lock()` (`V29-004`).
5. **Isolamento criptográfico (`DEK` vs. `SMK`) e caminhos locais não sincronizados (`local_file_sources`):** a Recovery Key do Storage jamais acessa carteiras/DIDs, e `restore_vault_backup_native` preserva sempre a `SMK` ativa.
6. **Taxonomia visual obrigatória de 3 estados (`P2-11`):**
   - `Importado (Sem Criptografia)` → `PLAIN_MANAGED` *(nunca usar a palavra "Protegido")*;
   - `Protegido (Criptografado Local)` → `ENCRYPTED` + `LOCAL_ONLY`;
   - `Protegido & Sincronizado` → `ENCRYPTED` + réplica remota verificada (`SYNCED` / `PINNED`).

---

## 2. Mapa Consolidado de Arquivos do Módulo

*(Mantém integralmente o mapa verificado da v2.9 nas Seções 3.1 e 3.2: `PdfViewerLayout.tsx`, `app-bootstrap-provider.tsx`, `ipfs-view.tsx`, `ipfs-file-manager-view.tsx`, `edition.cockpit.ts`, bridges em `src/platform/tauri/`, `.github/workflows/ci.yml`, `Cargo.toml` com `libc = "0.2"` em Unix, `build.rs`, `capabilities/{desktop-vault,node-storage}.json`, 3 configs Tauri, `shared/fs_atomic.rs`, `storage/{storage_database,storage_migrations}.rs` e `modules/storage_manager/{mod,session,models,journal,job_queue,custody,local_backup,scanner,stream_crypto,preview_protocol,catalog_sync,restore_session,volumes,providers/{mod,endpoint_validator,google_drive,ipfs_psa}}.rs`.)*

---

## 3. Modelo de Ameaças e Limites Residuais Declarados

| Ameaça | Mitigação Normativa na v3.0 | Limite Residual Declarado |
| :--- | :--- | :--- |
| Publicação de bancos internos ou `~/.ipfs/config` via caminho direto, symlink, *hardlink* ou corrida em diretório pai (`V29-001`, `V29-011`) | Bloqueio de diretórios + `libc::O_NOFOLLOW` simbólico / anti-reparse + abertura via `dirfd`/`openat` no Unix + verificação de `PhysicalFileId` (`(dev,ino)` / `FILE_ID_128`) no descritor aberto + `TokioFile::from_std` + bloqueio de extensões `.devosvault`/`.dvbackup`/`.devosenc` + `VaultSession` obrigatória | Cópias externas exportadas e renomeadas manualmente pelo próprio usuário fora das extensões protegidas dependem da confirmação explícita do usuário no diálogo de irreversibilidade |
| Adulteração isolada ou *rollback* coordenado de `backup-manifest.json` + `devos_vault.sqlite` (`V29-003`, `V29-012`) | `HMAC-SHA256` sobre serialização binária canônica `0x14` + `last_manifest_seq` em `storage_vault_header` + **3 camadas anti-rollback:** **(1)** âncora remota `min_local_manifest_seq` no Snapshot v1; **(2)** âncora local independente no cofre de credenciais do SO (DPAPI/Credential Manager, Keychain, Secret Service quando disponível); **(3)** **GC baseado exclusivamente em tombstones explícitas (`gc_tombstones`)**, que nunca apaga blobs `.devosenc` válidos desconhecidos do catálogo (coloca-os em reconciliação `newerOrphanBlobs`) | Em máquina totalmente *offline* e sem serviço de keyring do SO ativo (ex.: Linux headless sem Secret Service/TPM), uma restauração integral de imagem de disco reverte o estado ao ponto da imagem, mas **sem destruir blobs mais novos** presentes em `store/` graças ao GC por tombstones |
| Exposição de chaves em contexto STREAM durante logout ou incompatibilidade com leases curtos (`V29-004`) | `.devosenc` v1 adota **AEAD independente por bloco de 1 MiB (`AES-256-GCM-CHUNKED-BE32-V1`)**: cada bloco adquire `StorageKeyLease`, cifra/decifra e zeroiza `FEK` + instância `Aes256Gcm` imediatamente no `Drop` do lease antes de qualquer ponto de `.await`/cancelamento | Durante os poucos milissegundos de execução de 1 bloco de 1 MiB em CPU, a chave daquele bloco está em registradores/RAM do processo |
| Bypass de DNS pinning anti-SSRF via variáveis `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` ou proxies do sistema (`V29-002`, `V29-013`) | `ProviderEndpointValidator` constrói todos os clientes `reqwest` com **`.no_proxy()`** + `.redirect(Policy::none())` + `PinnedPublicIpResolver` (espelhando `KuboClient` em `client.rs:90-94`) | Redes corporativas que bloqueiam saída HTTPS direta (`443`) e exigem proxy MITM explícito não são suportadas na v1 sem política dedicada |
| Vazamento de preview textual via IPC ou cache pós-bloqueio (`V29-007`) | Modo `textContent` via IPC eliminado: **textos também são servidos exclusivamente por `devos-preview://<256b-token>`** com `Cache-Control: no-store`, revogados no `lock_all_sessions()` e descartados na UI via chave vinculada a `vaultEpoch` | Enquanto o cofre está aberto e o usuário visualiza o arquivo na tela, o trecho renderizado existe no DOM |
| Corrida de escrita entre 2 computadores (*Single-Writer* — `V29-006`) | **Google Drive:** atualização condicional atômica com **`If-Match: <etag>`** em `catalog-head.json` + snapshots imutáveis. **Pinata PSA:** *Single-Writer com Detecção Otimista de Conflito e Fencing Monotônico (`writer_lease_epoch`)*, bloqueando instalações antigas com `WRITER_LEASE_SUPERSEDED` | No Pinata PSA (que não possui primitiva CAS atômica no servidor), escritas simultâneas não são impedidas antes do upload, mas são 100% detectadas sem sobrescrita silenciosa |
| Janela TOCTOU na exclusão do arquivo original (`V29-005`) | **Windows:** exclusão vinculada diretamente ao handle aberto validado (`SetFileInformationByHandle` com `FileDispositionInfoEx`). **Unix:** `dirfd` aberto com `O_DIRECTORY\|O_NOFOLLOW`, `openat`, cópia+hash, rechecagem `fstatat(AT_SYMLINK_NOFOLLOW)` de `(dev,ino,size,mtime)` e `unlinkat(dirfd, basename, 0)` | No Unix POSIX, o kernel não oferece `funlink(fd)` por descritor de arquivo; `dirfd + fstatat + unlinkat` elimina troca de diretórios pais e reduz a janela residual ao mínimo suportado pelo POSIX |
| Exposição de metadados remotos (`P2-02`), 24 palavras na WebView (`P0-05`), arquivos `PLAIN_MANAGED` e rotação de Recovery Key (`P2-12`) | Nomes opacos `.devosenc`, sessão RAM 5 min `Zeroizing` para palavras, selo obrigatório `Importado (Sem Criptografia)` e DACL Windows / `0600` Unix | Provedores remotos ainda observam tamanho aproximado (múltiplos + tags de 16B/bloco), quantidade de blobs e timestamps HTTP de upload; rotação de Recovery Key na v1 não revoga `SMK` comprometida (evolução v2) |

---

## 4. Arquitetura Criptográfica, Leases RAII, Unicidade de Nonces e Evolução de Formatos

### 4.1 Hierarquia `DEK` vs. `SMK` e Domínios Canônicos (`0x10..0x14`)
- **Subchaves da `DEK` (inalteradas em `encryption.rs:278-281`):** `DEVOS/WALLETS/V2`, `DEVOS/IDENTITY/V2`, `DEVOS/SSI/V2`, `DEVOS/BACKUP/V2` + nova **`DEVOS/STORAGE_WRAP/V2`** (`storage_wrap_key`, usada exclusivamente para embrulhar a `SMK` em `storage_vault_header.wrapped_smk_by_dek`).
- **Subchaves da `SMK` (`256 bits` CSPRNG):**
  - `DEVOS/STORAGE_DATA/V2` → `storage_key` (embrulha `FEKs`, cifra Snapshot v1, `manifest.enc` do `.dvbackup` e `provider_configs.config_json_encrypted`);
  - `DEVOS/STORAGE_DB/V2` → `storage_db_key` (`PRAGMA key` do SQLCipher `storage.sqlite`);
  - `DEVOS/STORAGE_MANIFEST/V2` → `storage_manifest_key` (`HMAC-SHA256` do `backup-manifest.json`).
- **Storage Recovery Key (24 palavras BIP-39 → entropia bruta de 32 bytes):** `KEK_rec = HKDF-SHA256(ikm = entropy_32b, salt = recovery_salt_32b, info = b"DEVOS/STORAGE_RECOVERY_KEK/V1")` embrulha **apenas a `SMK`** em `SmkRecoveryEnvelope` (domínio `0x10`). Testes unitários obrigatórios comprovam que `SmkRecoveryEnvelope` jamais permite derivar `DEK`, `wallets_key`, `identity_key` ou `ssi_key`.
- **Domínios AAD/HMAC (`MAGIC = *b"DEV0"`, `FORMAT_VERSION = 2u16 BE`):** `0x10` (`SmkRecoveryEnvelope`), `0x11` (`wrapped_fek_aead`), `0x12` (`wrapped_smk_by_dek`), `0x13` (`provider_credentials`), `0x14` (`backup_manifest_hmac`).

### 4.2 Formato Binário `.devosenc` v1 Compatível com `StorageKeyLease` e `Range 206` (`V29-004`)

Para resolver de forma definitiva a tensão entre **leases curtos de 1 MiB com zeroização imediata** e **criptografia autenticada em streaming com acesso aleatório `Range 206`**, o formato `.devosenc` v1 adota **AEAD Independente por Bloco com Construção de Nonce BE32 (`AES-256-GCM-CHUNKED-BE32-V1`)**:

1. **Cabeçalho fixo de `36 bytes`:**
   - `0..4`: `magic = *b"DVOS"` (`4B`)
   - `4..6`: `format_version = 1u16.to_be_bytes()` (`2B`)
   - `6..7`: `cipher_id = 0x01u8` (`AES-256-GCM-CHUNKED-BE32-V1`) (`1B`)
   - `7..8`: `flags = 0x00u8` (`1B`, reservado; rejeitar se `!= 0` na v1)
   - `8..12`: `chunk_size = 1_048_576u32.to_be_bytes()` (`4B`, exatamente `1 MiB`)
   - `12..28`: `object_id` (`16B`, bytes brutos do UUID v4)
   - `28..35`: `nonce_prefix` (`7B` gerados por CSPRNG `OsRng` junto com uma nova `FEK` a cada cifragem)
   - `35..36`: `reserved = 0x00u8` (`1B`, deve ser `0`)
2. **Cifragem e Autenticação Independente de cada Bloco $i \in [0, N-1]$:**
   - Um arquivo vazio (`0 bytes`) possui exatamente `1` bloco final (`i = 0`, `plaintext_len = 0`, `last_flag = 0x01`, gerando `16 bytes` de tag GCM → arquivo `.devosenc` total de `52 bytes`).
   - Limite máximo de blocos por objeto: `chunk_index <= u32::MAX - 1` (para `20 GB`, $N \le 20.480 \ll 2^{32}$). Todo bloco não-final ($i < N - 1$) **deve** ter `plaintext_len == 1_048_576`; apenas o bloco final (`last_flag == 0x01`) pode ter `0 <= plaintext_len <= 1_048_576`.
   - **Nonce determinístico de 12 bytes do bloco $i$:**
     `nonce_12b = nonce_prefix (7B) || (i as u32).to_be_bytes() (4B) || last_flag (1B: 0x01 se último bloco, 0x00 caso contrário)`.
   - **AAD canônica de 61 bytes do bloco $i$:**
     `aad_61b = b"DVOS\x00\x01" (6B) || SHA256(header_36b) (32B) || object_id (16B) || (i as u32).to_be_bytes() (4B) || (plaintext_chunk.len() as u32).to_be_bytes() (4B)` *(nota: `6 + 32 + 16 + 4 + 4 + 1(last_flag) = 63 bytes`: `b"DVOS\x00\x01" || header_sha256_32b || object_id_16b || chunk_index_u32_be || plaintext_len_u32_be || last_flag_u8`)*.
   - **Layout físico no disco:** após o cabeçalho de `36 bytes`, cada bloco $i$ ocupa `plaintext_len + 16` bytes (`ciphertext || gcm_tag_16b`). O offset físico de qualquer bloco $i$ é calculado em **$O(1)$**: `offset(i) = 36 + (i as u64) * (1_048_576 + 16)`.
3. **Execução sob `StorageKeyLease` RAII (Zero Estado Criptográfico Persistente entre Blocos):**
   - Para processar o bloco $i$, o worker adquire `lease = storage_session.acquire_key_lease(&vault_session)?`, desencapsula `FEK` em `Zeroizing<[u8; 32]>` usando `lease.storage_key()`, instancia `Aes256Gcm::new_from_slice(&*fek)`, cifra/decifra o bloco $i$ de `<= 1 MiB` e descarta imediatamente a instância do cifrador, `fek` (`ZeroizeOnDrop`) e `lease` **antes** de verificar `cancel_token.is_cancelled()` ou fazer `.await` de I/O.
   - **Consequência direta:** quando `lock_all_sessions()` aguarda `active_leases == 0`, **nenhuma chave expandida AES nem `FEK` nem `storage_key` permanece viva em nenhum worker pausado ou em `preview_protocol.rs`**, e o protocolo de preview realiza *seek* HTTP `Range 206` direto em qualquer ponto de um vídeo/PDF de 20 GB decifrando apenas os blocos de 1 MiB requisitados!

### 4.3 Matriz Formal de Unicidade de Nonces (`V29-014`) e Evolução de Formatos (`V29-015`)

| Chave Simétrica (256b) | Onde é Usada | Geração do Nonce (96 bits / 12B) | Prova Formal de Unicidade |
| :--- | :--- | :--- | :--- |
| `KEK_pwd` (Argon2id) | `WrappedDekEnvelope` | `12B` CSPRNG + `16B` salt novo a cada `init`/`rotate_password` | Chave `KEK_pwd` é usada **1 única vez** por salt (`N = 1`, colisão = `0`) |
| `KEK_rec` (HKDF BIP-39) | `SmkRecoveryEnvelope` | `12B` CSPRNG + `32B` `recovery_salt` novo a cada envelope | Chave `KEK_rec` derivada com salt novo por geração/snapshot (`N = 1`, colisão = `0`) |
| `FEK` (por objeto) | Blocos `.devosenc` v1 | `nonce_prefix_7b` CSPRNG + `chunk_index_u32_be` + `last_flag_u8` | Nova `FEK` de 256b gerada a cada cifragem/retomada; contador `(i, last_flag)` estritamente injetivo por `FEK` (**colisão matematicamente `0`**) |
| `storage_wrap_key` | `wrapped_smk_by_dek` | `12B` CSPRNG (`OsRng`) | Re-embrulhada apenas na inicialização, restore do cofre ou `replace_storage_only` ($N \ll 10^3$, $P < 2^{-77}$) |
| `storage_key` | `wrapped_fek_aead`, Snapshot v1, `manifest.enc`, `config_json_encrypted` | `12B` CSPRNG (`OsRng`) | Para até $10^6$ operações ao longo da vida do cofre ($N \le 2^{20}$), probabilidade de aniversário em nonces aleatórios de 96 bits é $\approx N^2 / 2^{97} \le 2^{-57}$ (muito abaixo do limiar NIST SP 800-38D de $2^{-32}$) |

- **Política de Evolução e Agilidade Criptográfica (`V29-015`):**
  1. Todos os artefatos possuem versão e identificador explícitos antes da decifragem: `.devosenc` (`format_version: u16`, `cipher_id: u8`), Snapshot (`snapshot_version: u16`, `payload_cipher`), `.dvbackup` (`format_version: u16`), `SmkRecoveryEnvelope` (`version`, `kdf`, `cipher`) e `backup-manifest.json` (`formatVersion`).
  2. **Proibição de downgrade silencioso:** o decodificador despacha por `(format_version, cipher_id)` estritos em allowlist; versões desconhecidas retornam `STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION` orientando atualização do app, e uma futura `v2` (ex.: `XChaCha20-Poly1305` ou rotação completa de `SMK`) poderá coexistir lendo blobs `v1` e gravando novos blobs em `v2` via coluna `content_objects.format_version`.

### 4.4 `GlobalMemoryBudget` Unificado de `64 MiB` (`V29-008`)

Em vez de tetos isolados por subsistema que somados excederiam o orçamento, `storage_manager` instancia um único **`GlobalMemoryBudget`** compartilhado (`Arc<tokio::sync::Semaphore>` com **`1024` permissões de `64 KiB` = teto global rígido de `64 MiB`**):

| Consumidor | Concorrência Máx. | Reserva Obrigatória no `GlobalMemoryBudget` | Subtotal Máximo Simultâneo |
| :--- | :--- | :--- | :--- |
| Workers de Criptografia `.devosenc` | `<= 2` streams | `32` permits (`2 MiB`) por stream ativo | `<= 4 MiB` |
| Workers de Cópia / Hash Local | `<= 2` streams | `16` permits (`1 MiB`) por stream ativo | `<= 2 MiB` |
| Streams de Rede (Drive / IPFS) | `<= 3` conexões | `64` permits (`4 MiB` backpressure) por conexão | `<= 12 MiB` |
| Sessões de Preview (`devos-preview://`) | `<= 8` sessões | `32` permits (`2 MiB` janela) por requisição ativa | `<= 16 MiB` |
| Compressão/Descompressão `zstd` Snapshot | `1` operação | Streaming em chunks com reserva `<= 480` permits (`30 MiB`) | `<= 30 MiB` |
| **TOTAL GLOBAL SIMULTÂNEO GARANTIDO** | — | **`Semaphore(1024 × 64 KiB)`** | **`<= 64 MiB` (exato)** |

*(Nota: para snapshots cujo payload descomprimido ultrapasse `30 MiB` até o limite anti-DoS de `256 MiB`, o `zstd::Encoder`/`Decoder` opera em streaming direto sobre um arquivo temporário SQLCipher/NDJSON cifrado em disco `0600`/DACL, nunca alocando `256 MiB` contíguos em RAM.)*

---

## 5. Modelo SQLCipher, Serialização Canônica do Manifesto, Âncora Anti-Rollback e Journal

### 5.1 Tabelas do `storage.sqlite` e Identidade de Geração (`V29-009`)
Além das **16 tabelas de domínio** especificadas na v2.9 (`volumes`, `watched_roots`, `vault_folders`, `content_objects` com `idx_content_verified_sha256`, `vault_files` portátil sem caminhos locais, `local_file_sources` exclusiva local, `file_versions`, `sync_replicas`, `remote_snapshots`, `remote_snapshot_object_refs`, `public_publications`, `provider_configs` pré-semeada com `'google_drive'` e `'ipfs_psa'`, `key_rotation_state`, `pending_deletions`, `jobs`, `operation_journal`), o esquema inclui duas tabelas leves de integridade interna:
- **`db_generation_meta`** (`id INTEGER PRIMARY KEY CHECK(id = 1)`, `vault_id TEXT NOT NULL`, `last_op_id TEXT NOT NULL`, `manifest_seq INTEGER NOT NULL`, `schema_version INTEGER NOT NULL`, `updated_utc TEXT NOT NULL`) — usada pelo recovery do journal em `COMMITTING_SWAP` (`V29-009`);
- **`gc_tombstones`** (`object_id TEXT PRIMARY KEY`, `deleted_utc TEXT NOT NULL`, `reason TEXT NOT NULL`) — garante que a coleta de lixo local só remova de `store/` objetos explicitamente excluídos pelo catálogo cuja contagem de referências (em `file_versions`, `backup-manifest.json` e `remote_snapshot_object_refs`) chegou a `0`, **jamais apagando blobs `.devosenc` desconhecidos em caso de rollback total offline (`V29-003`)**.

### 5.2 Serialização Binária Canônica Determinística do `backup-manifest.json` e Vetor de Teste (`V29-012`)

1. **Regras de Parsing JSON:** `backup-manifest.json` é desserializado com **`#[serde(deny_unknown_fields)]`** em structs tipadas; `formatVersion` desconhecido retorna `STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION`; strings `UTC` exigem ISO-8601 RFC3339 canônico (`YYYY-MM-DDTHH:MM:SSZ`); hashes hexadecimais exigem exatamente `64` caracteres ASCII minúsculos (`[0-9a-f]{64}`); UUIDs são validados e convertidos para seus `16 bytes` binários.
2. **Codificação Binária Canônica `encode_manifest_canonical_bytes_v1` (Big-Endian, Determinística, Independente de Formatação JSON):**
   Antes de calcular ou verificar `hmacSha256Hex`, o Rust ordena `backups` por `backup_id` (`16 bytes` crescente) e cada `referencedObjectIds` por UUID (`16 bytes` crescente, sem duplicatas), construindo o buffer exato:
   - `b"DEV0"` (`4B`) || `2u16 BE` (`2B`) || `0x14u8` (`1B`, tag `backup_manifest_hmac`)
   - `format_version: u16 BE` (`= 1`, `2B`)
   - `vault_id: [u8; 16]` (`16B`)
   - `manifest_generation_id: [u8; 16]` (`16B`)
   - `manifest_seq: u64 BE` (`8B`)
   - `len_u16_be(updated_utc)` + `updated_utc_utf8`
   - `backups_count: u32 BE` (`4B`), seguido para cada item de:
     - `backup_id: [u8; 16]` (`16B`)
     - `kind_tag: u8` (`1 = auto`, `2 = pre_adopt`, `3 = pre_restore`)
     - `len_u16_be(file_name)` + `file_name_utf8`
     - `db_sha256: [u8; 32]` (`32B` decodificados do hex)
     - `db_size_bytes: u64 BE` (`8B`)
     - `opt_uuid(snapshot_id)`: `0x00u8` se `null`, ou `0x01u8 || [u8; 16]` se preenchido
     - `len_u16_be(created_utc)` + `created_utc_utf8`
     - `opt_str(expires_utc)`: `0x00u8` se `null`, ou `0x01u8 || len_u16_be(s) || s_utf8` se preenchido
     - `refs_count: u32 BE` (`4B`) + `refs_count × [u8; 16]` (UUIDs ordenados)
3. **Vetor de Teste Criptográfico Normativo (Obrigatório na Suíte Unitária de `local_backup.rs`):**
   - `storage_manifest_key`: `32 bytes` `0x11` (`1111111111111111111111111111111111111111111111111111111111111111`)
   - `formatVersion = 1`, `vaultId = "550e8400-e29b-41d4-a716-446655440000"`, `manifestGenerationId = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"`, `manifestSeq = 1`, `updatedUtc = "2026-12-28T22:00:00Z"`
   - `backups`: 1 entrada com `backupId = "7c9e6679-7425-40de-944b-e07fc1f90ae7"`, `kind = "auto"` (`1`), `fileName = "storage-auto-000001-7c9e6679-7425-40de-944b-e07fc1f90ae7.sqlite.bak"`, `dbSha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"`, `dbSizeBytes = 65536`, `snapshotId = null`, `createdUtc = "2026-12-28T22:00:00Z"`, `expiresUtc = null`, `referencedObjectIds = ["f47ac10b-58cc-4372-a567-0e02b2c3d479"]`
   - **Comprimento canônico esperado:** `245 bytes`
   - **`hmacSha256Hex` esperado:** `eed7c7779e100012fea96e862cdafea6acef50a75615727a9e9ed36baa9f92f4`

### 5.3 Âncora Independente Anti-Rollback em 3 Camadas (`V29-003`)
1. **Camada 1 — Âncora no Cofre do Sistema Operacional (`MonotonicAnchorPort`, fora de `$DATA_DIR`):** grava `(vault_id, last_manifest_seq, manifest_hmac_prefix)` no Windows Credential Manager (DPAPI), macOS Keychain ou Linux Secret Service quando disponível no host. Se na abertura do Storage a âncora do SO existir e indicar `anchor_seq > manifest.manifestSeq`, o GC e as exclusões são imediatamente suspensos com `LOCAL_STATE_ROLLBACK_DETECTED`.
2. **Camada 2 — Âncora Remota Autenticada (Fases 3–4):** o payload cifrado de todo Snapshot v1 registra `min_local_manifest_seq`. Na reconciliação com Google Drive ou Pinata, se `remote.min_local_manifest_seq > local.last_manifest_seq`, o sistema detecta *rollback* completo de disco local e suspende exclusões (`remote_deletions_suspended = 1` + `LOCAL_STATE_ROLLBACK_DETECTED`).
3. **Camada 3 — Coleta de Lixo Não-Destrutiva por `gc_tombstones`:** mesmo quando offline e sem keyring do SO, o GC local **só** remove arquivos `.partial` ou `object_id` registrados em `gc_tombstones` sem referências; qualquer `.devosenc` íntegro em `store/` ausente do banco revertido é preservado e listado para recuperação (`newerOrphanBlobsCount`).

### 5.4 Identidade Forte na Recuperação de `COMMITTING_SWAP` do Journal (`V29-009`)
Em operações de substituição de banco (`storage_restore_local_catalog_backup`, `replace_storage_only`, `adopt_remote`), antes de entrar em `COMMITTING_SWAP`, o Rust grava na cópia `staged.sqlite` a linha `db_generation_meta(last_op_id = op_id, vault_id, manifest_seq, schema_version)`, executa `VACUUM`/checkpoint limpo, calcula `expected_db_sha256` e persiste em `<devos-data>/db/swap-journal.json` (`0600`/DACL + `fsync`): `{ opId, prevDbSha256, expectedNewDbSha256, expectedVaultId, expectedManifestSeq, expectedSchemaVersion }`.
- Se ocorrer queda de energia durante `COMMITTING_SWAP`:
  - O arquivo instalado em `storage.sqlite` **só** é reconhecido como o banco **novo** se passar nos 3 pragmas (`integrity_check`, `cipher_integrity_check`, `foreign_key_check`) **E** `db_generation_meta` coincidir exatamente com `(opId, expectedVaultId, expectedManifestSeq, expectedSchemaVersion)` (e com `expectedNewDbSha256` caso nenhum WAL novo tenha sido aberto);
  - Se `storage.sqlite` ausente ou ainda contiver `prevDbSha256` / geração anterior, restaura atomicamente `previous` (validando `prevDbSha256`) sem jamais confundir o banco antigo com o novo.

---

## 6. Exclusão Segura de Originais, *Single-Writer*, Anti-SSRF sem Proxy, Preview Unificado e Publicação Pública

### 6.1 Exclusão Segura do Arquivo Original Vinculada a Handle / `dirfd` (`V29-005`, `V29-011`)
1. Validar vínculo local ativo em `local_file_sources` (`link_state == 'LINKED_VERIFIED'` e `source_device_id == writer_device_id`) + todas as pré-condições remotas (`.devosenc` local OK, réplica remota verificada por `ciphertext_sha256`, snapshot confirmado e `recovery_confirmed == 1`).
2. **No Windows (Zero-TOCTOU vinculada ao Handle):**
   - Abrir o arquivo original com `CreateFileW` solicitando `GENERIC_READ | DELETE`, compartilhamento `FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE` e `FILE_FLAG_OPEN_REPARSE_POINT`;
   - Rejeitar reparse point, conferir `FILE_ID_INFO` (128 bits) == `local_file_sources.physical_file_id`, copiar a partir desse handle para `<devos-data>/quarantine/<op_id>.tmp` calculando `SHA-256 == plaintext_sha256` + `fsync`;
   - Reconfirmar `size` e `LastWriteTime` no mesmo handle aberto e marcar exclusão **diretamente sobre esse handle** via `SetFileInformationByHandle(..., FileDispositionInfoEx, FILE_DISPOSITION_FLAG_DELETE | FILE_DISPOSITION_FLAG_POSIX_SEMANTICS)` (com fallback `FileDispositionInfo` em builds antigos do Windows) antes de fechar o handle — **nenhuma chamada `remove_file(path)` por caminho é executada**.
3. **No Linux e macOS (Unix — `dirfd` + `openat` + `fstatat` + `unlinkat`):**
   - Abrir o diretório pai como descritor `dirfd` (`libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC`);
   - Abrir o arquivo via `libc::openat(dirfd, basename, libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC)`, conferir `(dev, ino)` == `local_file_sources.physical_file_id`, copiar a partir do `fd` para quarentena verificando `SHA-256 == plaintext_sha256` + `fsync`;
   - Executar `libc::fstatat(dirfd, basename, ..., libc::AT_SYMLINK_NOFOLLOW)` confirmando que a entrada `basename` dentro de `dirfd` continua apontando para o **mesmo `(dev, ino, size, mtime)`** do `fd` aberto, e chamar `libc::unlinkat(dirfd, basename, 0)` seguido de `fsync(dirfd)`.

### 6.2 *Single-Writer* com `If-Match`, Detecção Otimista e Recuperação de Lease Expirado (`V29-006`)
1. **Google Drive (`google_drive.rs` — Exclusividade Condicional Atômica com ETag):**
   - Mantém snapshots imutáveis `snapshot-<seq>-<snapshot_id>.dvss` **mais** um ponteiro leve `catalog-head.json` cifrado (`AAD 0x13`).
   - Ao publicar `seq = N + 1`: faz upload do novo arquivo imutável `snapshot-<N+1>-<id>.dvss` e atualiza `catalog-head.json` enviando **`If-Match: "<etag_lido_na_pre_checagem>"`**. Se outro computador atualizou o ponteiro nesse intervalo, a API Drive retorna `412 Precondition Failed` atomicamente → o cliente não apaga nada e transiciona para `CONFLICT`.
2. **Pinata / IPFS PSA (`ipfs_psa.rs` — Classificação Formal):**
   - Como a especificação IPFS Pinning Service API não possui *compare-and-swap* atômico, opera formalmente como ***Single-Writer com Detecção Otimista de Conflito e Fencing Monotônico***: lista pins antes e depois de `POST /pins`, entrando em `CONFLICT` sem despinar snapshots anteriores caso surja outro pin com `seq >= local_seq` ou `writer_device_id` distinto.
3. **Recuperação de Lease quando o Computador Anterior Morre/Desliga (Independente de Relógio):**
   - O fencing usa exclusivamente inteiros monotônicos `(writer_lease_epoch, snapshot_seq)` — **jamais depende de `created_utc` ou sincronia NTP entre relógios**.
   - Quando o usuário restaura em um novo Computador B ou aciona *"Assumir Escrita Neste Computador"* após perda/desligamento do Computador A, o Computador B gera seu `writer_device_id_B` e publica com **`new_writer_lease_epoch = max_remote_lease_epoch + 1`** e `new_snapshot_seq = max_remote_seq + 1`.
   - Se o Computador A antigo voltar a ser ligado semanas depois, sua pré-checagem lê `remote.writer_lease_epoch > local.writer_lease_epoch`, **suspende imediatamente a fila remota de A (`WRITER_LEASE_SUPERSEDED` → `CONFLICT`)** e impede que A publique ou execute `pending_deletions` sem reconciliação explícita (`adopt_remote` ou `publish_local`).

### 6.3 `ProviderEndpointValidator` com `.no_proxy()` Determinístico (`V29-002`, `V29-013`)
Alinhado ao padrão já estabelecido em `KuboClient::build_http_client` (`src-tauri/src/modules/ipfs/client.rs:90-94`), todo cliente HTTP de provedores externos (`google_drive.rs`, `ipfs_psa.rs` e `gatewayUrl`) **deve** ser construído com:
- **`.no_proxy()` obrigatório:** ignora `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY` e proxies automáticos do SO, garantindo que 100% das conexões passem diretamente pelo `PinnedPublicIpResolver` local (sem bypass de DNS rebinding por proxy).
- **`.redirect(reqwest::redirect::Policy::none())`**, `https://` estrito na porta `443`, allowlist de hosts PSA na v1 (`api.pinata.cloud`), bloqueio de todas as faixas privadas/loopback/link-local/CGNAT/ULA/metadata/IPv4-mapped e timeouts estritos (`10s` connect / `30s` chunk idle).

### 6.4 Unificação do Preview Textual sob Capability Tokens (`V29-007`)
- O contrato `storage_get_preview_descriptor` **não retorna `textContent` via IPC**:
  ```ts
  // Retorno normativo v3.0 (Fase 2):
  { mode: 'protocol' | 'unsupported'; previewUrl?: string; expiresUtc?: string; mimeType: string }
  ```
- Arquivos de texto puro (`text/plain; charset=utf-8`, truncados em janela segura `<= 2 MiB` com aviso caso maiores) são servidos **exclusivamente pelo protocolo `devos-preview://<256b-token>`** com `Cache-Control: no-store, no-cache, must-revalidate` e `X-Content-Type-Options: nosniff`, lidos via `fetch` autenticado pela origem da janela e renderizados como nó textual React (`<pre>{text}</pre>`, nunca `innerHTML`).
- Ao receber `storage://vault-locked` (ou mudança de `vaultEpoch`), o componente de preview limpa imediatamente o estado em memória, aborta `AbortController` pendente e descarta respostas cujo `epoch` seja anterior ao desbloqueio atual.

### 6.5 Os Dois Caminhos Formais de `ipfs_publish_public` (`V29-010`)
`ipfs_publish_public({ fileId?: string, pin: boolean })` opera em dois caminhos mutuamente exclusivos e explícitos:
1. **Caminho A — Arquivo Externo (`fileId == None`, disponível desde o Saneamento):**
   - Abre seletor nativo no Rust (`DialogPort`); recusa extensões `.devosvault`, `.dvbackup` e `.devosenc`;
   - Abre o arquivo via `dirfd`/`openat` + `libc::O_NOFOLLOW` (Unix) ou anti-reparse (Windows), valida `PhysicalFileId` contra todos os arquivos internos protegidos;
   - Exibe diálogo nativo de confirmação mostrando **nome exato do arquivo, tamanho e aviso de publicação pública permanente e irreversível no IPFS**; se confirmado, faz streaming via `TokioFile::from_std` ao Kubo.
2. **Caminho B — Arquivo sob Custódia (`fileId == Some(id)`, Fase 1B+ no DevOS Node):**
   - Consulta `vault_files` + última `file_versions` + `content_objects` no `storage.sqlite`;
   - **Proibição absoluta de publicar ciphertext `.devosenc` por engano:**
     - Se `PLAIN_MANAGED`: abre `store/managed/<blob>` com `libc::O_NOFOLLOW`, valida `plaintext_sha256` durante o envio;
     - Se `ENCRYPTED`: exibe aviso reforçado no diálogo nativo (*"O arquivo `<display_name>` está criptografado no cofre. Confirmar irá DECIFRAR uma cópia em trânsito e publicá-la EM TEXTO CLARO permanentemente na rede pública IPFS"*) e, após confirmação, **decifra em streaming em RAM bloco a bloco (`1 MiB`) sob `StorageKeyLease` e `GlobalMemoryBudget`** diretamente para o stream multipart do Kubo (`pin=false` durante o upload, executando `pin_add` e gravando em `public_publications` **somente após** autenticar a tag GCM do último bloco `last_flag == 0x01` e confirmar `SHA-256 == content_objects.plaintext_sha256`, **sem jamais criar arquivo temporário em texto claro no disco!**).

---

## 7. Matriz de Rastreabilidade dos 20 Itens Finais (`V29-001` a `V29-020`)

| ID | Correção Exigida pela Auditoria da v2.9 | Prio. | Resolução Normativa na v3.0 | Seção / Fase |
| :--- | :--- | :--- | :--- | :--- |
| **V29-001** | Constante `O_NOFOLLOW` simbólica para ARM64/Unix | **P0** | `libc = "0.2"` (`libc::O_NOFOLLOW`, `libc::ELOOP`) em `content.rs`, `fs_atomic.rs` e `local_database.rs:1674`; zero octais manuais + testes `x86_64` e `aarch64` | Topo, §0.2, Anexo B.1 (Etapa 0) |
| **V29-002** | Desabilitar proxies automáticos no `ProviderEndpointValidator` | **P0** | `.no_proxy().redirect(Policy::none())` obrigatório em todos os clientes `reqwest` de provedores/gateways (espelhando `client.rs:90-94`) | §3, §6.3 (Fase 3/4) |
| **V29-003** | Âncora independente anti-rollback do manifesto | **P0** | 3 camadas: (1) `MonotonicAnchorPort` no keyring do SO; (2) `min_local_manifest_seq` no Snapshot remoto; (3) GC não-destrutivo restrito a `gc_tombstones` + limite offline documentado | §3, §5.1, §5.3 (Fase 1A/3) |
| **V29-004** | Compatibilidade `StorageKeyLease` × criptografia STREAM | **P0** | `.devosenc` v1 formalizado como `AES-256-GCM-CHUNKED-BE32-V1` (AEAD independente por bloco de 1 MiB + `StorageKeyLease` curto + seek `Range 206` em $O(1)$) | §4.2 (Fase 2) |
| **V29-005** | Exclusão segura do arquivo original vinculada a handle/`dirfd` | **P1** | Windows: `SetFileInformationByHandle(FileDispositionInfoEx)` no handle aberto; Unix: `dirfd` + `openat` + `fstatat(AT_SYMLINK_NOFOLLOW)` + `unlinkat` | §6.1 (Fase 3) |
| **V29-006** | Exclusividade e recuperação de lease no *Single-Writer* | **P1** | Drive com `catalog-head.json` + `If-Match: <etag>` (`412`); Pinata classificado como detecção otimista + fencing monotônico `writer_lease_epoch` (`WRITER_LEASE_SUPERSEDED`) | §6.2 (Fase 3/4) |
| **V29-007** | Proteger preview textual via capability tokens | **P1** | Removido `textContent` do IPC; textos servidos por `devos-preview://<256b-token>` (`no-store`) e limpos no lock / troca de `vaultEpoch` | §3, §6.4 (Fase 2) |
| **V29-008** | Unificar orçamento global de memória | **P1** | `GlobalMemoryBudget` único (`Semaphore` de `1024 × 64 KiB = 64 MiB` exatos compartilhado entre cripto, disco, rede, preview e zstd) | §4.4 (Fase 1A+) |
| **V29-009** | Validar hash e identidade do banco no `COMMITTING_SWAP` | **P1** | Tabela `db_generation_meta` + `swap-journal.json` validando `(opId, expectedVaultId, expectedManifestSeq, expectedSchemaVersion, expectedDbSha256)` | §5.1, §5.4 (Fase 1A) |
| **V29-010** | Formalizar publicação pública por `fileId` vs. arquivo externo | **P1** | Caminho A (externo) e Caminho B (`fileId`, decifrando `ENCRYPTED` em RAM por chunk sem temp em disco e sem jamais subir `.devosenc` bruto) | §6.5 (Saneam. / F1B / F2) |
| **V29-011** | Endurecer cadeia de diretórios pais | **P1** | Descritores `dirfd` com `O_DIRECTORY\|O_NOFOLLOW` + `openat` no Unix e verificação anti-reparse da cadeia no Windows | Topo, §6.1 (Etapa 0 / F1A) |
| **V29-012** | Serialização canônica determinística + vetor HMAC do manifesto | **P1** | `#[serde(deny_unknown_fields)]` + `encode_manifest_canonical_bytes_v1` (245B) + vetor real `eed7c777...f92f4` | §5.2 (Fase 1A) |
| **V29-013** | Testes de variáveis `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`/`NO_PROXY` | **P1** | Testes de integração injetando proxies de ambiente e comprovando conexão direta determinística + DNS pinning | §6.3, §8 (Fase 3/4) |
| **V29-014** | Formalizar unicidade dos nonces por chave | **P1** | Matriz completa de unicidade para `KEK_pwd`, `KEK_rec`, `FEK`, `storage_wrap_key` e `storage_key` ($P \le 2^{-57}$ ou `0`) | §4.3 (Fase 1A/2) |
| **V29-015** | Política de evolução dos formatos criptográficos | **P2** | Despacho estrito por `(format_version, cipher_id)` sem downgrade silencioso e coexistência de leitura `v1`/`v2` | §4.3 (Fase 2+) |
| **V29-016** | Permissões restritivas de arquivos por SO (Windows DACL) | **P2** | Unix `0700`/`0600` + Windows DACL protegida `D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;<UserSID>)` removendo grupos herdados | §0.3 (Fase 1A) |
| **V29-017** | Relatórios de integridade e diagnóstico de inconsistências | **P2** | Relatório consolidado em `storage_verify_integrity` e `storage_get_overview.integritySummary` | §6, Fase 1B–4 |
| **V29-018** | Manual de recuperação para perda do computador | **P2** | Guia passo a passo (`.dvbackup`, Google Drive e Pinata) entregue junto com o Kit Recovery na Fase 2/3 | Fase 2/3 |
| **V29-019** | Finalizar revisão jurídica LGPD antes da distribuição remota | **P2** | Escopo jurídico de 7 itens obrigatórios bloqueante antes do release público da Fase 3 | §9.3 (Seção 13.3) |
| **V29-020** | Homologar matriz completa de SOs suportados no CI | **P2** | `ubuntu-latest` + `windows-latest` (+ `linux-arm64` / `macos-latest` conforme definição oficial na Seção 13.2 #4) | §8, §9.2 |

---

## 8. Plano Consolidado de Execução e Testes Reproduzíveis por Fase

*(Preserva integralmente a sequência de fases e a regra zero-stubs da v2.9 — Etapa 0 → Saneamento → Fase 1A → Fase 1B → Fase 2 → Fase 3 → Fase 4 → Fase 5 — acrescentando os testes obrigatórios de `V29-001` a `V29-020`:)*

1. **Etapa 0 + Saneamento:**
   - Refatorar `local_database.rs:1674-1688` e `content.rs` para `libc::O_NOFOLLOW` simbólico + `dirfd`/`openat` (Unix) e anti-reparse + `FILE_ID_INFO` 128b (Windows) + `TokioFile::from_std`;
   - Exigir `VaultSession` via `ipfs_*_inner` (migrando as 16 chamadas de `ipfs_integration_tests.rs`);
   - Corrigir `PdfViewerLayout.tsx:330`; estender `.github/workflows/ci.yml` com `windows-latest` + Perl (e plataformas adicionais confirmadas na §9.2); ativar `rusqlite` `["bundled-sqlcipher-vendored-openssl", "backup"]` + `tokio/time` + teste `VACUUM INTO`;
   - Introduzir `tauri-plugin-dialog = "2"` (`DialogPort`), `ipfs_publish_public` (Caminho A bloqueando `.devosvault`/`.dvbackup`/`.devosenc`), `ipfs_download_public_native`, backups `.devosvault` + `.manifest.json` e limpeza de mocks/componentes sem rota.
2. **Fase 1A (Motor Local):**
   - `SMK` + subchaves `DATA`/`DB`/`MANIFEST`; `storage_vault_header` (Migração 6 com `vault_id`, `writer_device_id`, `writer_lease_epoch`, `last_manifest_seq`) + preservação da `SMK` em `restore_vault_backup_native` (`backupPassword?`);
   - `StorageSession` + `StorageKeyLease` RAII + `lock_all_sessions` + auto-lock 15 min + `GlobalMemoryBudget` (`64 MiB` — `V29-008`);
   - Permissões `0700`/`0600` Unix e **DACL protegida Windows (`V29-016`)**;
   - `storage.sqlite` (16 tabelas + `db_generation_meta` + `gc_tombstones`), `swap-journal.json` (`V29-009`) e `backup-manifest.json` com `encode_manifest_canonical_bytes_v1` validado contra o **vetor `eed7c777...f92f4` (`V29-012`)** + `MonotonicAnchorPort` (`V29-003`).
3. **Fase 1B (Scanner & UI Local):**
   - `scanner.rs` endurecido; migração idempotente `managed-pins.json → public_publications` (com fallback Cockpit); Caminho B de `ipfs_publish_public` para `PLAIN_MANAGED`; 3 selos visuais honestos; desacoplamento de `/devos/ipfs` no Cockpit; testes de retomada de workers pós-logout (`P2-07`).
4. **Fase 2 (Proteção & 1ª Entrega Comercial):**
   - `.devosenc` v1 (`AES-256-GCM-CHUNKED-BE32-V1` independente por bloco sob `StorageKeyLease` — `V29-004`) + Caminho B de `ipfs_publish_public` para `ENCRYPTED` (decifrando em RAM sem temp em disco — `V29-010`);
   - `SmkRecoveryEnvelope` + 5 comandos `vault_*recovery*` (sessão RAM 5 min `Zeroizing`) + teste provando isolamento total da `DEK`;
   - `.dvbackup` (TAR PAX + AEAD `<= 64 MiB`) + `restore_from_local_backup_native` (`RestoreTargetPolicy` discriminado);
   - `preview_protocol.rs` servindo **binários e textos** por capability tokens de 256b (`no-store`, `Range 206` em $O(1)$, revogação instantânea no lock, guarda de *image bombs*, PDF.js sem scripts — `V29-007`) + manual de recuperação (`V29-018`).
5. **Fase 3 (Google Drive) & Fase 4 (IPFS PSA Resiliente) & Fase 5 (Volumes):**
   - `ProviderEndpointValidator` com **`.no_proxy()` + `Policy::none()` + `PinnedPublicIpResolver`** e testes injetando `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`/`NO_PROXY` (`V29-002`, `V29-013`);
   - Google Drive OAuth2 PKCE `S256` + `catalog-head.json` com **`If-Match: <etag>`** (`V29-006`) + âncora remota `min_local_manifest_seq` (`V29-003`);
   - Exclusão segura de original vinculada a handle Windows / `dirfd` Unix (`V29-005`);
   - Pinata PSA com fencing monotônico `writer_lease_epoch`, trava *fail-closed* de `ipfs_unpin_cid` e volumes externos na Fase 5.

---

## 9. Campos Pendentes de Resposta / Confirmação Operacional (Equivalente à Seção 13)

> **Instrução:** a linha de base técnica (§9.1) está 100% verificada no repositório. Preencher §§9.2–9.4 encerra a governança operacional da Fase 0.

### 9.1 Linha de Base Local Verificada (28/12/2026)
- **Commit `HEAD`:** `44eb9426ada6bcc51e30edbcde254a83a4bc83a8` (`main`, árvore limpa)
- **Toolchain & `libc`:** `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` presente · `libc 0.2.190` no `Cargo.lock`
- **Testes Rust:** `367 passed; 0 failed; 7 ignored` (`15.56s`)
- **Pós-Etapa 0:** `[PENDENTE: executar cargo test + clippy + fmt imediatamente após aplicar a Etapa 0]`

### 9.2 Matriz Oficial de Plataformas/CI e Produção (`V29-001`, `V29-020`, `COR-08`)

| # | Pergunta Operacional | Resposta |
| :--- | :--- | :--- |
| **4** | Quais plataformas/arquiteturas serão oficialmente distribuídas e exigidas no CI? *(Ex.: Linux `x86_64` + Linux `aarch64` + Windows 11 `x86_64` + opcional macOS `aarch64`/`x86_64`)* | `[PENDENTE]` |
| **5** | Já existem usuários reais usando o DevOS em produção? Em qual versão? | `[PENDENTE: Não / Sim — versão X.Y.Z]` |
| **5b** | Se sim, foi executada a auditoria `COR-08` em `managed-pins.json` nas instalações reais? | `[PENDENTE para produção — ambiente local limpo]` |
| **38** | Existem cofres legados `vault_header` (v1) em uso? | `[PENDENTE: Não / Sim / Não sei]` |

### 9.3 Infraestrutura Externa e Revisão Jurídica LGPD (`V29-019`)

| # | Tema | Situação / Decisão |
| :--- | :--- | :--- |
| **30** | **Projeto Google Cloud + OAuth 2.0 Desktop (`drive.file` + PKCE `S256`)** | `[ ] Já existe (Client ID: __________)` · `[ ] Criar antes da Fase 3` |
| **35** | **Revisão Jurídica LGPD (`V29-019` — bloqueante para release da Fase 3):** base legal, compartilhamento cifrado Drive/Pinata, transferência internacional, consentimento de irreversibilidade pública IPFS, retenção/expiração, responsabilidade de terceiros e resposta a incidentes | `[PENDENTE: Responsável jurídico / data prevista]` |

### 9.4 Confirmação das Decisões Consolidadas na v3.0 (Itens 18–36 e 42–46)

| # | Decisão Consolidada na v3.0 | Status |
| :--- | :--- | :--- |
| **18–21** | 1ª entrega comercial no fim da Fase 2 (`.devosenc` + `.dvbackup`); até 100k arquivos / 500 GB / 20 GB por arquivo sob `GlobalMemoryBudget` de `64 MiB`; *Single-Writer* com `If-Match` (Drive) e detecção otimista + fencing `writer_lease_epoch` (Pinata); implementação fase a fase sem stubs | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **22–34** | Retenção 3 snapshots / 20 `auto` / 30d `pre_*` com manifesto binário canônico HMAC + âncora 3 camadas; 3 selos visuais honestos; exclusão de original por handle/`dirfd`; Pinata PSA + `.no_proxy()` anti-SSRF; publicação pública separada (Caminhos A e B); Recovery Key isolada na `SMK` (sessão RAM 5m `Zeroizing`); logs sem PII | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **36, 42–46** | Plano B AEAD por coluna caso SQLCipher bloqueie build; auto-lock 15 min via `lock_all_sessions`; `VaultSession` obrigatória no IPFS/daemon; Kubo `>= 0.43.0` instalado pelo usuário; Cockpit fora do Storage (`node-storage.json` + remover `/devos/ipfs` no Cockpit na F1B); remover os 6 componentes IPFS sem rota no Saneamento | `[ ] Aprovado` · `[ ] Ajuste: ___` |
