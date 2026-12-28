# Arquitetura de Armazenamento e Custódia — DevOS Desktop (v3.1)

**Status:** Especificação Técnica Consolidada v3.1 — **Arquitetura Técnica Fechada** (consolidada contra o código-fonte real no commit `44eb9426ada6bcc51e30edbcde254a83a4bc83a8` e com 100% dos bloqueadores técnicos das 3 rodadas de auditoria externa resolvidos); **Homologação Operacional Condicionada ao Preenchimento da Seção 9** · **Fase Atual:** 0 → Etapa 0 (Hotfix Bloqueador) + Saneamento · **Data:** 28/12/2026  
**Finalidade deste documento:** servir como **especificação única, autocontida e reproduzível** para auditoria e implementação do módulo de Armazenamento e Custódia, preservando integralmente o desenho aprovado na v3.0 e incorporando as correções normativas pontuais da auditoria da v3.0:
1. **(a)** o inventário exato do repositório atual (`arquivo:linha`), incluindo o inventário completo dos **15 comandos IPFS** (`12` sob `VaultSession` obrigatória + `3` de telemetria passiva loopback justificados);
2. **(b)** a **Etapa 0 bloqueadora de segurança** com constantes simbólicas `libc::O_NOFOLLOW`, **abertura segura de toda a cadeia de diretórios ancestrais** (`openat2` com `RESOLVE_NO_SYMLINKS | RESOLVE_NO_MAGICLINKS | RESOLVE_BENEATH` no Linux + caminhada componente a componente via `openat` no fallback/macOS + validação vinculada a handles e `GetFinalPathNameByHandleW` no Windows), identidade física `PhysicalFileId` (`(dev, ino)` / `FILE_ID_128`) e streaming `TokioFile::from_std`;
3. **(c)** a **zeroização comprovada do estado interno expandido do AES-GCM** em `aes-gcm 0.10.3` (`ZeroizingAes256Gcm` sobre `Box<MaybeUninit<Aes256Gcm>>` com limpeza volátil `0x00` + `compiler_fence(SeqCst)` + features `zeroize` explícitas + prova de compilação e teste de bytes brutos), a **fórmula única normativa `aad_63b` (`63 bytes`) do `.devosenc` v1 acompanhada de vetor de teste AES-256-GCM completo**, separação estrita dos domínios AAD `0x10..0x16` e regeneração obrigatória de `(FEK, nonce_prefix)` em qualquer retomada;
4. **(d)** as garantias reais e honestas do modelo *Single-Writer* (snapshots imutáveis *append-only* e detecção otimista sem prometer CAS não comprovado), a distinção rigorosa entre **âncoras de detecção de rollback** e **salvaguarda não-destrutiva contra perda de dados (`gc_tombstones`)**, as pré-condições de confiança do diretório pai para `unlinkat` no Unix, a pré-validação integral antes de `/api/v0/add` em publicações públicas de itens cifrados e os **campos operacionais pendentes da Seção 9** (não preenchidos por suposição).

> **Linha de base verificada no repositório (`main`, árvore limpa):**
> - **Hash do commit (`git rev-parse HEAD`):** `44eb9426ada6bcc51e30edbcde254a83a4bc83a8`
> - **Toolchain & `Cargo.lock` verificados:** `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` presente · `libc 0.2.190`, `aes-gcm 0.10.3`, `aes 0.8.4`, `ghash 0.5.1`, `polyval 0.6.2` e `zeroize 1.8` já presentes em `src-tauri/Cargo.lock`
> - **Backend Rust (`cargo test --manifest-path src-tauri/Cargo.toml`):** **APROVADO — `367 passed; 0 failed; 7 ignored`** (`15.56s`)
> - **Frontend (`ts:check`, `lint`, `check:arch`, `build:node`, `build:cockpit`):** **APROVADOS** (669 módulos em `depcruise`, 0 violações; warning de chunk > 500 kB em `mount-*.js`).
> - **Frontend (`vitest run`):** **249/250 aprovados — 1 FALHA existente** em `src/test/documents-and-reports.spec.tsx` (`PdfViewerLayout.tsx:330`, commit `77238fb`) — corrigir no Saneamento.
> - **CI (`.github/workflows/ci.yml:1-110`):** **JÁ EXISTE** (`ubuntu-latest`, executando `check:arch`, `lint`, `ts:check`, `test`, `build:node`, `build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test --verbose` e `cargo clippy`) — estender no Saneamento conforme plataformas homologadas na Seção 9.2.

---

## ⚠️ ALERTA URGENTE — Correção de Segurança Imediata (Etapa 0 Bloqueadora)

Uma auditoria direta no código-fonte confirmou uma **falha crítica de exposição de dados já existente hoje** no módulo IPFS:

1. **Arquivos sensíveis expostos hoje:**
   - `$DATA_DIR/br.aspp.devos.node/devos_vault/devos_vault.sqlite` (`-wal`, `-shm`) (`src-tauri/src/lib.rs:167,178-179`)
   - `$DATA_DIR/br.aspp.devos.cockpit/devos_vault/devos_vault.sqlite` (`-wal`, `-shm`)
   - `$DATA_DIR/br.aspp.devos.cockpit/real_estate/real_estate.sqlite` (`lib.rs:229-231` — banco cadastral em texto claro)
   - `~/.ipfs/config` e `~/.ipfs/keystore/*` (ou `$IPFS_PATH` — guarda `Identity.PrivKey` Ed25519 do nó Kubo em texto claro Base64).
2. **Falhas no código atual:**
   - `src-tauri/src/modules/ipfs/content.rs:334-336` bloqueia apenas `dirs::data_dir().join("devos")` por caminho e reabre o arquivo em `TokioFile::open(&path)` (`content.rs:514`), deixando edições, `~/.ipfs`, symlinks intermediários, *hardlinks* externos e janela TOCTOU desprotegidos;
   - `src-tauri/src/storage/local_database.rs:1675-1684` usa constantes octais/numéricas manuais para `O_NOFOLLOW` e `ELOOP`;
   - Nenhum dos **15 comandos** em `src-tauri/src/commands/ipfs_commands.rs:1-274` recebe `State<'_, VaultSession>`.

### Escopo Normativo da Etapa 0 (Bloqueadora antes de qualquer nova funcionalidade)

1. **Constantes simbólicas `libc` + Travessia Segura de Toda a Cadeia Ancestral (`P0-03` da auditoria v3.0):**
   - Declarar `[target.'cfg(unix)'.dependencies] libc = "0.2"` em `src-tauri/Cargo.toml` (reutilizando `libc 0.2.190` já presente no `Cargo.lock`) e **eliminar todos os literais octais/numéricos manuais** em `content.rs`, `shared/fs_atomic.rs` e `local_database.rs:1674-1688`, usando exclusivamente `libc::O_NOFOLLOW`, `libc::O_DIRECTORY`, `libc::O_CLOEXEC`, `libc::ELOOP` (e `libc::EFTYPE` no macOS/BSD).
   - **Denylist de diretórios protegidos (upload e download):** `dirs::data_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}` (+ `dirs::data_local_dir()` no Windows e `app_handle.path().app_data_dir()`), `dirs::config_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}`, `dirs::home_dir().join(".ipfs")` e `std::env::var_os("IPFS_PATH")`.
     - **Regra *fail-closed* de caixa no macOS e Windows:** como volumes APFS no macOS (e diretórios NTFS específicos no Windows) podem ser *case-sensitive* ou *case-insensitive* por volume, **a denylist de segurança rejeita qualquer caminho que coincida por comparação exata de bytes OU por comparação *case-folded* Unicode/ASCII** (bloqueando `BR.ASPP.DEVOS.NODE` mesmo em APFS *case-sensitive*), enquanto operações internas consultam a capacidade real do volume (`pathconf(_PC_CASE_SENSITIVE)` no macOS).
   - **Resolução e abertura segura da cadeia inteira de ancestrais (sem proteger apenas o último componente):**
     - **Para subárvores internas do DevOS (`<app_data_dir>/...`):** manter um descritor raiz confiável `anchor_dirfd` aberto no boot/unlock (`0700` Unix / DACL protegida Windows). No **Linux (`kernel >= 5.6`)**, abrir via syscall **`openat2(anchor_dirfd, rel_path, &open_how)` com `RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS | RESOLVE_NO_MAGICLINKS`**. Em **Linux `< 5.6` (`ENOSYS`) e macOS**, executar **caminhada progressiva componente por componente** a partir de `anchor_dirfd`, abrindo cada subdiretório com `openat(cur_fd, seg, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)` e a folha com `openat(parent_fd, leaf, flags | O_NOFOLLOW | O_CLOEXEC)`, rejeitando `Component::ParentDir` (`..`) e qualquer symlink intermediário.
     - **Para arquivos externos selecionados pelo usuário (upload/import):**
       - **Linux:** identificar o ponto de montagem/raiz canônica confiável (ex.: `/` ou raiz de montagem do usuário já resolvida fora de `/proc`/`/sys`/`/dev`) e abrir a subárvore do usuário via **`openat2(..., RESOLVE_NO_SYMLINKS | RESOLVE_NO_MAGICLINKS)`** (ou fallback de caminhada progressiva componente a componente via `openat(..., O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)` a partir da raiz canônica do usuário/volume), bloqueando symlinks intermediários e magiclinks `/proc/self/fd/*`, e validar `/proc/self/fd/<fd>` + `(dev, ino)` no descritor final aberto.
       - **macOS:** caminhar componente a componente via `openat(..., O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)` a partir da raiz canônica do volume/home do usuário (preservando links de topo do próprio SO como `/tmp -> /private/tmp`, mas rejeitando qualquer symlink dentro da árvore caminhada), abrir a folha com `O_NOFOLLOW | O_CLOEXEC` e consultar **`fcntl(fd, F_GETPATH)` diretamente sobre o descritor aberto** para revalidar o caminho real do kernel contra toda a denylist.
       - **Windows:** caminhar os diretórios da subárvore do usuário abrindo handles com `FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT` (rejeitando `FILE_ATTRIBUTE_REPARSE_POINT` em cada nível), abrir o arquivo folha uma única vez com `FILE_FLAG_OPEN_REPARSE_POINT` (rejeitando `FILE_ATTRIBUTE_REPARSE_POINT` e objetos não regulares via `GetFileInformationByHandle`), **e** chamar **`GetFinalPathNameByHandleW(handle, ..., FILE_NAME_NORMALIZED | VOLUME_NAME_DOS)` diretamente sobre o handle aberto** para comprovar que o caminho resolvido pelo kernel NT não pertence a nenhuma raiz da denylist.
   - **Identidade Física Anti-Hardlink (`PhysicalFileId`) e Streaming `from_std` Zero-TOCTOU:**
     - Extrair `(meta.dev(), meta.ino())` no Unix e `(VolumeSerialNumber, FileId: [u8; 16])` (`FILE_ID_INFO` 128 bits via `GetFileInformationByHandleEx`) do **próprio descritor aberto**, recusar se coincidir com o `PhysicalFileId` de qualquer arquivo interno sensível existente (`devos_vault.sqlite*`, `real_estate.sqlite*`, `storage.sqlite*`, `storage-header*.json`, `backup-manifest.json`, `swap-journal.json`, `managed-pins.json*`, `db/backups/*`, `~/.ipfs/config`, `~/.ipfs/keystore/*`), e converter **esse exato `std::fs::File`** em `tokio::fs::File::from_std(file)` (zero reabertura por caminho).

2. **Inventário Completo dos 15 Comandos IPFS e Exigência de `VaultSession` (`build.rs:34-49`):**

| # | Comando Atual em `ipfs_commands.rs` | Exige `VaultSession` Desbloqueada? | Destino no Saneamento / Justificativa Técnica |
| :--- | :--- | :--- | :--- |
| 1 | `ipfs_upload_file` | **SIM** (`ipfs_upload_file_inner`) | Substituído na Etapa 2 por `ipfs_publish_public` (`VaultSession` obrigatória) |
| 2 | `ipfs_download_file` | **SIM** (`ipfs_download_file_inner`) | Substituído na Etapa 2 por `ipfs_download_public_native` (`VaultSession` obrigatória) |
| 3 | `ipfs_pin_cid` | **SIM** (`ipfs_pin_cid_inner`) | Muta estado de pinagem no Kubo local |
| 4 | `ipfs_unpin_cid` | **SIM** (`ipfs_unpin_cid_inner`) | Remove pinagem (confirmação nativa na Etapa 2 + trava *fail-closed* na F4) |
| 5 | `ipfs_verify_cid_custody` | **SIM** (`ipfs_verify_cid_custody_inner`) | Lê catálogo de custódia e blocos locais |
| 6 | `ipfs_verify_all_pins` | **SIM** (`ipfs_verify_all_pins_inner`) | Audita pins completos do repositório |
| 7 | `ipfs_list_managed_pins` | **SIM** (`ipfs_list_managed_pins_inner`) | Expõe nomes e hashes de arquivos publicados no catálogo local |
| 8 | `ipfs_query_providers` | **SIM** (`ipfs_query_providers_inner`) | Dispara tráfego ativo de busca de CID na DHT externa (`/routing/findprovs`) |
| 9 | `execute_storage_proof` | **SIM** (`execute_storage_proof_inner`) | Stub demonstrativo DePIN (`XF-05`); bloqueado com cofre fechado |
| 10 | `ipfs_start_daemon` | **SIM** (`ipfs_start_daemon_inner`) | Inicia processo filho `ipfs daemon` no sistema operacional |
| 11 | `ipfs_stop_daemon` | **SIM** (`ipfs_stop_daemon_inner`) | Encerra processo filho `ipfs daemon` gerenciado |
| 12 | `ipfs_restart_daemon` | **SIM** (`ipfs_restart_daemon_inner`) | Reinicia processo filho `ipfs daemon` gerenciado |
| 13 | `get_ipfs_daemon_status` | **Não** *(exceção justificada)* | Telemetria passiva somente-leitura via loopback (`running`, `version`, `repo_size_bytes`, `peers_count`); não aceita parâmetros, não lê banco/catálogo, não expõe CIDs nem nomes de arquivos, e evita falsos erros em `useIpfsDaemon` (`poll` 5s) durante a transição assíncrona de bloqueio |
| 14 | `ipfs_get_bandwidth_stats` | **Não** *(exceção justificada)* | Contadores agregados somente-leitura de bytes/s da interface P2P (`/stats/bw`), sem CIDs, caminhos ou mutação de estado |
| 15 | `ipfs_get_swarm_peers` | **Não** *(exceção justificada)* | Snapshot somente-leitura de conexões libp2p públicas do nó (`/swarm/peers`), sem acesso ao cofre, catálogo ou filesystem (retorna lista vazia se daemon offline) |

*(Nota de testes: migrar todas as chamadas diretas em `src-tauri/src/tests/ipfs_integration_tests.rs` — linhas `249`, `3196–3345`, `3448` e `5662`, incluindo `ipfs_query_providers` na linha `3343` — para os respectivos helpers `*_inner(&unlocked_session, ...)` e testar recusa com `VaultSession::new()` bloqueada para os 12 comandos protegidos.)*

---

## 0. Fronteira Arquitetural, Edições, Stack e Permissões de SO

### 0.1 Separação Estrita `Storage Core` vs. `Infraestrutura IPFS` e Isolamento de Edições
- **`Storage Core` (`modules/storage_manager/`):** único proprietário das regras de custódia, criptografia, catálogo SQLCipher, integridade, backups, preview e recuperação.
- **`Infraestrutura IPFS` (`modules/ipfs/`):** transporte descentralizado de blocos (Kubo RPC loopback `.no_proxy()`) e fluxo isolado de publicação pública explícita.
- **DevOS Node (`br.aspp.devos.node`):** edição comercial pública alvo do Storage (`devos_vault.sqlite` + `storage.sqlite` SQLCipher + capability `node-storage.json` crescendo fase a fase **sem comandos stub**).
- **DevOS Cockpit (`br.aspp.devos.cockpit`):** fora do Storage na v1 (`!is_cockpit` em `lib.rs`, sem `node-storage.json`; mantém `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em `desktop-vault.json` para o auto-lock de `AppBootstrapProvider`; fallback `app.try_state::<StorageDatabase>()` → `managed-pins.json` em `ipfs_list_managed_pins` para `InfrastructurePage`; desacopla `/devos/ipfs` em `edition.cockpit.ts` na Fase 1B).

### 0.2 Configuração Exata de Dependências Criptográficas e de Sistema (`Cargo.toml` — `P0-01`)

Para garantir **zeroização determinística de chaves e estado interno** sem depender de comportamento implícito:
- **Etapa 0:** `[target.'cfg(unix)'.dependencies] libc = "0.2"` (reusa `libc 0.2.190` já no `Cargo.lock`).
- **Saneamento:** `tauri-plugin-dialog = "2"` (só Rust), `tokio` com feature `"time"`, `rusqlite = { version = "0.32", features = ["bundled-sqlcipher-vendored-openssl", "backup"] }`.
- **Fase 2 (Fixação explícita de features `zeroize` em toda a pilha AES-GCM — `P0-01`):**
  Verificado diretamente no código-fonte de `aes-gcm 0.10.3`, `aes 0.8.4`, `ghash 0.5.1` e `polyval 0.6.2` do `Cargo.lock` atual:
  - `aes-gcm = "0.10"` sem features **não** habilita `aes-gcm/zeroize`, `ghash/zeroize` nem `polyval/zeroize`, e `polyval 0.6.2` (`backend/autodetect.rs`) armazena o subestado `H` em uma `union` de `ManuallyDrop` sem `impl Drop` externo!
  - Portanto, `src-tauri/Cargo.toml` **deve** declarar explicitamente (usando as mesmas versões já presentes no `Cargo.lock`):
    ```toml
    aes-gcm = { version = "=0.10.3", features = ["aes", "alloc", "getrandom", "zeroize"] }
    aes = { version = "=0.8.4", features = ["zeroize"] }
    ghash = { version = "=0.5.1", features = ["zeroize"] }
    polyval = { version = "=0.6.2", features = ["zeroize"] }
    ```
  - **E** todo uso de `Aes256Gcm` no `storage_manager` **deve** passar pelo wrapper **`ZeroizingAes256Gcm`** especificado na Seção 4.2 (que zera de forma volátil 100% dos `size_of::<Aes256Gcm>()` bytes na heap antes da desalocação, cobrindo inclusive a `union ManuallyDrop` de `Polyval`).
- **Fase 2 / 3 / 4:** `tar` (Fase 2), `zstd` (Fase 3), `cid` (Fase 4).

### 0.3 Permissões Restritivas de Arquivos por SO
- **Unix (Linux/macOS):** diretórios internos `0700` e arquivos sensíveis `0600`.
- **Windows (NTFS):** DACL protegida `D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;<CurrentUserSID>)` (`PROTECTED_DACL_SECURITY_INFORMATION`) aplicada a `<devos-data>/devos_vault`, `<devos-data>/db`, `<devos-data>/quarantine` e `<devos-data>/store`.

---

## 1. Princípios Invioláveis e Taxonomia Visual

1. **Nada é removido da máquina sem cópia recuperável e comprovada.**
2. **Toda sincronia sai cifrada com nomes opacos.** Publicação pública no IPFS é fluxo separado com pré-validação integral e confirmação nativa explícita.
3. **Ausência de arquivo ou volume nunca dispara exclusão remota.**
4. **Zero retenção de chaves entre blocos:** nenhum worker mantém `FEK`, `storage_key` ou estado `Aes256Gcm` vivo através de pontos de `.await`/cancelamento.
5. **Isolamento `DEK` vs. `SMK` e caminhos locais isolados (`local_file_sources`):** a Storage Recovery Key jamais acessa carteiras/DIDs, e `restore_vault_backup_native` preserva sempre a `SMK` ativa.
6. **Taxonomia visual obrigatória na UI (3 estados):** `Importado (Sem Criptografia)` (`PLAIN_MANAGED` — proibido usar "Protegido"), `Protegido (Criptografado Local)` (`ENCRYPTED` local) e `Protegido & Sincronizado` (`ENCRYPTED` + réplica remota verificada).

---

## 2. Mapa Consolidado de Arquivos do Módulo

*(Mantém integralmente a estrutura modular da v3.0: `PdfViewerLayout.tsx`, `app-bootstrap-provider.tsx`, `ipfs-view.tsx`, `ipfs-file-manager-view.tsx`, `edition.cockpit.ts`, bridges em `src/platform/tauri/`, `.github/workflows/ci.yml`, `Cargo.toml`, `build.rs`, `capabilities/{desktop-vault,node-storage}.json`, 3 configs Tauri, `shared/fs_atomic.rs`, `storage/{storage_database,storage_migrations}.rs` e `modules/storage_manager/{mod,session,models,journal,job_queue,custody,local_backup,scanner,stream_crypto,preview_protocol,catalog_sync,restore_session,volumes,providers/{mod,endpoint_validator,google_drive,ipfs_psa}}.rs`.)*

---

## 3. Modelo de Ameaças e Limites Residuais Declarados (Sem Garantias Excessivas)

| Ameaça | Mitigação Normativa na v3.1 | Limite Residual Declarado |
| :--- | :--- | :--- |
| Publicação de bancos internos ou `~/.ipfs/config` via caminho direto, symlink intermediário, *hardlink* ou TOCTOU (`P0-03`) | Denylist (*case-exact* **e** *case-folded*) + `openat2(RESOLVE_NO_SYMLINKS\|RESOLVE_NO_MAGICLINKS\|RESOLVE_BENEATH)` no Linux + caminhada progressiva `openat(..., O_NOFOLLOW)` + `fcntl(F_GETPATH)` no macOS + handles anti-reparse + `GetFinalPathNameByHandleW` no Windows + `PhysicalFileId` (`(dev,ino)` / `FILE_ID_128`) + `TokioFile::from_std` + bloqueio `.devosvault`/`.dvbackup`/`.devosenc` | Um backup exportado e renomeado manualmente pelo usuário fora das extensões protegidas depende da confirmação explícita do usuário no alerta nativo |
| Resíduo em RAM de chaves expandidas AES ou subchave GHASH/Polyval em `aes-gcm 0.10.3` (`P0-01`) | Features `zeroize` explícitas em `aes-gcm`, `aes`, `ghash` e `polyval` + wrapper **`ZeroizingAes256Gcm`** em `Box<MaybeUninit<Aes256Gcm>>` com escrita volátil `0x00` sobre `100%` dos bytes da struct + `compiler_fence(SeqCst)` no fim de cada bloco de 1 MiB + prova estática `ZeroizeOnDrop` e teste de inspeção de memória | Durante os microssegundos/milissegundos de cifragem de 1 bloco em CPU, valores transitórios transitam por registradores de hardware (AES-NI / ARMv8 Crypto) |
| Adulteração isolada vs. *rollback* coordenado de disco/imagem (`P1-05`) | `HMAC-SHA256` sobre serialização binária canônica `0x14` + **2 âncoras de detecção** (`MonotonicAnchorPort` no keyring do SO + `min_local_manifest_seq` em Snapshots remotos) + **1 salvaguarda não-destrutiva contra perda de dados** (GC restrito a `gc_tombstones`) | Ver Matriz Formal de 4 Cenários na Seção 5.3: restauração integral de imagem de disco reverte também o keyring local e só é detectada ao reconectar a um provedor remoto honesto; offline ou sob replay remoto coordenado, o rollback não é detectado, mas `gc_tombstones` evita exclusão de blobs `.devosenc` mais novos em `store/` |
| Corrida de escrita entre 2 computadores (*Single-Writer* — `P1-04`) | Snapshots remotos **estritamente imutáveis (*append-only*)** `snapshot-<seq>-<id>.dvss` + fencing monotônico `(writer_lease_epoch, snapshot_seq)` + detecção otimista de múltiplos heads nas listagens subsequentes, suspendendo `pending_deletions` e poda até reconciliação | **Sem exclusividade mútua distribuída:** nem Pinata PSA nem Google Drive (sem coordenação externa) impedem que dois escritores simultâneos concluam seus uploads individualmente antes da próxima sincronização; a garantia real é **ausência de sobrescrita silenciosa de snapshots anteriores** e suspensão de exclusões ao observar divergência |
| Corrida na exclusão do arquivo original (`P1-06`) | **Windows:** exclusão vinculada ao handle aberto (`SetFileInformationByHandle`). **Unix:** pré-checagem de confiança do diretório pai (`st_uid == geteuid()` e não *world-writable*) + `dirfd` + `openat` + cópia/hash + `fstatat(AT_SYMLINK_NOFOLLOW)` + `unlinkat` | **No Unix POSIX não há eliminação absoluta de TOCTOU** entre `fstatat` e `unlinkat`: outro processo rodando sob o **mesmo `uid`** do usuário poderia trocar a entrada `basename` dentro de `dirfd` nessa janela de microssegundos; diretórios pertencentes a outros usuários ou graváveis por terceiros são recusados (`STORAGE_ERR_UNTRUSTED_PARENT_DIR`) |
| Bypass anti-SSRF via proxy ambiental | `ProviderEndpointValidator` impõe `.no_proxy().redirect(Policy::none())` + `PinnedPublicIpResolver` + HTTPS:443 + allowlist PSA | Ambientes corporativos que exigem proxy HTTPS explícito não são suportados na v1 |
| Falha no meio de publicação pública de item `ENCRYPTED` (`ipfs_publish_public`) | Pré-validação integral de todas as tags GCM e `plaintext_sha256` do `.devosenc` **antes** de abrir `/api/v0/add?pin=false`; `pin_add` só após confirmação final; `/repo/gc` best-effort se falhar em repositório Kubo exclusivo | Se a conexão com um daemon Kubo **compartilhado/externo** cair no meio da transferência multipart `/add?pin=false`, os blocos UnixFS parciais já recebidos permanecem não-pinados no datastore local até o próximo GC do Kubo |
| Preview via `devos-preview://` e 24 palavras na WebView | Binários e textos servidos exclusivamente por capability tokens de 256b (`no-store`, revogados em `lock_all_sessions()`); palavras em sessão RAM 5 min `Zeroizing` | Risco residual de WebView comprometida durante exibição ativa das 24 palavras ou de um preview aberto |

---

## 4. Especificação Criptográfica Normativa, Zeroização Comprovada e Orçamento de Memória

### 4.1 Hierarquia `DEK` vs. `SMK` e Separação Completa dos 7 Domínios AAD/HMAC (`0x10..0x16`)

Todas as subchaves existentes da `DEK` (`DEVOS/{WALLETS,IDENTITY,SSI,BACKUP}/V2` em `encryption.rs:278-281`) permanecem intocadas. A `DEK` deriva apenas `DEVOS/STORAGE_WRAP/V2` (`storage_wrap_key`), e a `SMK` (256b CSPRNG) deriva `DEVOS/STORAGE_DATA/V2` (`storage_key`), `DEVOS/STORAGE_DB/V2` (`storage_db_key`) e `DEVOS/STORAGE_MANIFEST/V2` (`storage_manifest_key`).

**Nenhum uso de `storage_key` compartilha formato de AAD.** Cada contexto possui sua própria tag de domínio sob o prefixo canônico `b"DEV0" || 2u16 BE`:

| Tag | Contexto Exclusivo | Chave | Serialização Canônica Exata da AAD / Mensagem Autenticada |
| :--- | :--- | :--- | :--- |
| `0x10` | `SmkRecoveryEnvelope` | `KEK_rec` | `b"DEV0" \|\| 2u16 BE \|\| 0x10 \|\| len_u16_be(vault_id) \|\| vault_id_utf8 \|\| recovery_salt_32b` |
| `0x11` | `wrapped_fek_aead` | `storage_key` | `b"DEV0" \|\| 2u16 BE \|\| 0x11 \|\| len_u16_be(object_id) \|\| object_id_utf8` |
| `0x12` | `wrapped_smk_by_dek` | `storage_wrap_key` | `b"DEV0" \|\| 2u16 BE \|\| 0x12 \|\| len_u16_be(vault_id) \|\| vault_id_utf8` |
| `0x13` | `provider_credentials` | `storage_key` | `b"DEV0" \|\| 2u16 BE \|\| 0x13 \|\| len_u16_be(vault_id) \|\| vault_id_utf8 \|\| len_u16_be(provider) \|\| provider_utf8` |
| `0x14` | `backup_manifest_hmac` | `storage_manifest_key` | `encode_manifest_canonical_bytes_v1` (245 bytes no vetor da Seção 5.2, iniciado por `b"DEV0" \|\| 2u16 BE \|\| 0x14`) |
| `0x15` | `snapshot_payload_aead` | `storage_key` | `b"DEV0" \|\| 2u16 BE \|\| 0x15 \|\| len_u16_be(vault_id) \|\| vault_id_utf8 \|\| snapshot_id_16b \|\| snapshot_seq_u64_be \|\| SHA256(snapshot_header_bytes)` |
| `0x16` | `dvbackup_manifest_aead` | `storage_key` | `b"DEV0" \|\| 2u16 BE \|\| 0x16 \|\| len_u16_be(vault_id) \|\| vault_id_utf8 \|\| SHA256(dvbackup_header_json_bytes)` |

### 4.2 Zeroização Comprovada (`ZeroizingAes256Gcm` — `P0-01`) e Formato Normativo `.devosenc` v1 (`aad_63b` — `P0-02`)

#### A) Wrapper `ZeroizingAes256Gcm` com Prova de Compilação e Limpeza Volátil Integral (`P0-01`)
Como `Aes256Gcm` em `aes-gcm 0.10.3` contém internamente `Aes256` + `GHash(Polyval)` (onde `Polyval` usa uma `union` inline de `ManuallyDrop` sem `Drop` externo e sem ponteiros de heap), o módulo `stream_crypto.rs` **proíbe instanciar `Aes256Gcm` solto na stack** e encapsula toda operação em `ZeroizingAes256Gcm`:
1. **Alocação fixa em heap sem cópias de movimento na stack:** `inner: Box<MaybeUninit<Aes256Gcm>>`, inicializado no local a partir de `fek: &Zeroizing<[u8; 32]>` e operado exclusivamente via `AeadInPlace::encrypt_in_place_detached` / `decrypt_in_place_detached`.
2. **Destruição e zeroização volátil garantida no `Drop`:**
   - Executa `unsafe { core::ptr::drop_in_place(self.inner.as_mut_ptr()) }` (acionando os `Drop` internos de `aes`/`polyval` habilitados pelas features `zeroize` da Seção 0.2);
   - Em seguida, obtém o slice bruto `bytes: &mut [u8]` de comprimento `core::mem::size_of::<Aes256Gcm>()` sobre `self.inner.as_mut_ptr() as *mut u8` e executa **escrita volátil byte a byte `core::ptr::write_volatile(&mut bytes[k], 0u8)` seguida de `core::sync::atomic::compiler_fence(Ordering::SeqCst)`** (via `zeroize::Zeroize::zeroize(bytes)`) antes da liberação do `Box` — zerando comprovadamente tanto as *round keys* do `Aes256` quanto todos os campos da `union` `Polyval`/`GHash`!
3. **Verificação estática de compilação + teste unitário de memória:**
   - Implementar `zeroize::ZeroizeOnDrop` para `ZeroizingAes256Gcm` e exigir em tempo de compilação:
     ```rust
     const fn assert_zeroize_on_drop<T: zeroize::ZeroizeOnDrop>() {}
     const _: () = {
         assert_zeroize_on_drop::<zeroize::Zeroizing<[u8; 32]>>();
         assert_zeroize_on_drop::<ZeroizingAes256Gcm>();
     };
     ```
   - Teste unitário obrigatório (`test_zeroizing_aes256gcm_wipes_all_internal_state_bytes`): inicializa `Aes256Gcm` em um buffer `MaybeUninit<Aes256Gcm>` alinhado, confirma que os bytes internos são não-nulos após `KeyInit::new`, executa a rotina de wipe do `Drop` e verifica via `read_volatile` que **todos os `size_of::<Aes256Gcm>()` bytes retornaram exatamente a `0x00`**.

#### B) Formato Binário `.devosenc` v1 e Fórmula Única Normativa `aad_63b` (`63 bytes` exatos — `P0-02`)
1. **Cabeçalho fixo de `36 bytes`:**
   - `0..4`: `magic = *b"DVOS"` (`4B`)
   - `4..6`: `format_version = 1u16 BE` (`2B`, `[0x00, 0x01]`)
   - `6..7`: `cipher_id = 1u8` (`AES-256-GCM-CHUNKED-BE32-V1`, `1B`)
   - `7..8`: `flags = 0u8` (`1B`, rejeitar se `!= 0`)
   - `8..12`: `chunk_size = 1_048_576u32 BE` (`4B`, `[0x00, 0x10, 0x00, 0x00]`)
   - `12..28`: `object_id` (`16B`, UUID RFC 4122 em bytes big-endian)
   - `28..35`: `nonce_prefix` (`7B` CSPRNG `OsRng`)
   - `35..36`: `reserved = 0u8` (`1B`, rejeitar se `!= 0`)
2. **Nonce determinístico de `12 bytes` do bloco $i \in [0, N-1]$:**
   `nonce_12b = nonce_prefix (7B) || (i as u32).to_be_bytes() (4B) || last_flag (1B: 0x01u8 se último bloco, 0x00u8 caso contrário)`.
3. **Fórmula Única Normativa da AAD do bloco $i$ (`aad_63b` — exatamente `63 bytes`):**

   | Offset | Campo | Tamanho | Codificação Exata |
   | :--- | :--- | :--- | :--- |
   | `0..6` | `aad_prefix` | `6 bytes` | `*b"DVOS\x00\x01"` (`44 56 4f 53 00 01`) |
   | `6..38` | `header_sha256` | `32 bytes` | `SHA-256(header_36b)` |
   | `38..54` | `object_id` | `16 bytes` | Bytes RFC 4122 do `object_id` (iguais a `header[12..28]`) |
   | `54..58` | `chunk_index` | `4 bytes` | `(i as u32).to_be_bytes()` |
   | `58..62` | `plaintext_len` | `4 bytes` | `(plaintext_chunk.len() as u32).to_be_bytes()` (`0..=1_048_576`) |
   | `62..63` | `last_flag` | `1 byte` | `0x01u8` se último bloco; `0x00u8` se bloco intermediário |
   | **Total** | **`aad_63b`** | **`63 bytes`** | Concatenação exata sem padding |

4. **Vetor de Teste Criptográfico Normativo `.devosenc` v1 (Obrigatório em `stream_crypto.rs`):**
   - `FEK` (`32B`): `2222222222222222222222222222222222222222222222222222222222222222`
   - `object_id`: `f47ac10b-58cc-4372-a567-0e02b2c3d479`
   - `nonce_prefix` (`7B`): `a1b2c3d4e5f607`
   - `plaintext` (`18B`, ASCII `"DevOS Custody v3.1"`), bloco único (`chunk_index = 0`, `last_flag = 0x01`):
   - **`header_36b` (`36B` hex):** `44564f530001010000100000f47ac10b58cc4372a5670e02b2c3d479a1b2c3d4e5f60700`
   - **`SHA-256(header_36b)` (`32B` hex):** `b88d98c87eec1f820fd2ee85d39fccbb03ecc9525d8990839590f10848f8186f`
   - **`nonce_12b` (`12B` hex):** `a1b2c3d4e5f6070000000001`
   - **`aad_63b` (`63B` hex):** `44564f530001b88d98c87eec1f820fd2ee85d39fccbb03ecc9525d8990839590f10848f8186ff47ac10b58cc4372a5670e02b2c3d479000000000000001201`
   - **`ciphertext` (`18B` hex):** `5e77175cf2913449f474bee3ee7426dbbaa8`
   - **`gcm_tag` (`16B` hex):** `98f2a91cef6acb7d3148240ccd3680a2`

5. **Regra Inviolável de Retomada sem Reuso de Nonce:**
   - Um arquivo `.devosenc.partial` interrompido (por `lock_all_sessions`, queda de energia, erro de I/O ou cancelamento) **JAMAIS é retomado anexando blocos sob a mesma `(FEK, nonce_prefix)`**.
   - Toda nova tentativa ou retomada **descarta e remove `.devosenc.partial`** e inicia uma nova cifragem a partir de `store/managed/<blob>` gerando **uma nova `FEK` de 256 bits e um novo `nonce_prefix` de 7 bytes via `OsRng`**, garantindo matematicamente zero reuso de `(FEK, nonce_12b)` mesmo após falhas repetidas.

### 4.3 Escopo Exato do `GlobalMemoryBudget` (`64 MiB` de Buffers Controlados)
O `GlobalMemoryBudget` (`Semaphore` compartilhado de `1024 × 64 KiB = 64 MiB`: `<= 4 MiB` cripto + `<= 2 MiB` cópia disco + `<= 12 MiB` canais de rede + `<= 16 MiB` previews + `<= 30 MiB` streaming `zstd`) governa **estritamente os buffers de dados em trânsito alocados pelo `storage_manager`**. Ele **não** representa o RSS total do processo do sistema operacional (que inclui adicionalmente o runtime Tauri, o processo WebView2/WebKitGTK, o heap JS/React e o page cache do SQLCipher — este último limitado separadamente por conexão via **`PRAGMA cache_size = -8192`** = `8 MiB`).

---

## 5. Modelo SQLCipher, Vetor HMAC Confirmado e Modelo Formal Anti-Rollback

### 5.1 Esquema SQLCipher (16 Tabelas de Domínio + `db_generation_meta` + `gc_tombstones`)
Mantém integralmente as 16 tabelas com `CHECK`, `ON DELETE`/`ON UPDATE`, `idx_content_verified_sha256`, `local_file_sources` fora do Snapshot, pré-seed de `volumes('internal')` e `provider_configs('google_drive','ipfs_psa')`, `db_generation_meta` (validada em `COMMITTING_SWAP` contra `swap-journal.json`) e `gc_tombstones`.

### 5.2 Serialização Binária Canônica do `backup-manifest.json` (`0x14`)
Mantém inalterada a especificação `encode_manifest_canonical_bytes_v1` (`245 bytes`) e seu vetor de teste confirmado independentemente pela auditoria externa (`hmacSha256Hex = eed7c7779e100012fea96e862cdafea6acef50a75615727a9e9ed36baa9f92f4`).

### 5.3 Modelo Formal de Anti-Rollback vs. Proteção Não-Destrutiva (`P1-05`)

A arquitetura separa formalmente **mecanismos de detecção de rollback** de **salvaguarda contra perda de dados**:
1. **Âncora 1 — Keyring do Sistema Operacional (`MonotonicAnchorPort`):** armazena `(vault_id, last_manifest_seq, manifest_hmac_prefix)` fora de `$DATA_DIR` (Windows Credential Manager/DPAPI, macOS Keychain, Linux Secret Service). Detecta substituição manual de `$DATA_DIR`, mas **é revertida junto** se o sistema inteiro sofrer restauração de snapshot de VM ou imagem completa de disco.
2. **Âncora 2 — Checkpoint Remoto (`min_local_manifest_seq` dentro do Snapshot v1):** detecta restauração de imagem completa de disco assim que o aplicativo sincroniza com um provedor remoto íntegro; **não atua** enquanto offline nem se o provedor remoto também servir um snapshot antigo reproduzido (replay remoto).
3. **Salvaguarda 3 — Proteção Não-Destrutiva contra Perda de Dados (`gc_tombstones` — NÃO detecta rollback):** garante que a coleta de lixo local **jamais apague** blobs `.devosenc` válidos presentes em `store/` por mera ausência no banco revertido (apaga apenas `.partial` ou `object_id` presentes em `gc_tombstones` com `0` referências), preservando os blobs mais novos como `newerOrphanBlobs` para reconciliação.

| Cenário Adversarial / Operacional | Rollback é Detectado? | Proteção dos Blobs Locais Mais Novos (`store/`) |
| :--- | :--- | :--- |
| Reversão apenas de `$DATA_DIR` (com Keyring do SO ativo) | **SIM** (`MonotonicAnchorPort` → `LOCAL_STATE_ROLLBACK_DETECTED`) | GC suspenso (*fail-closed*) + blobs preservados |
| Reversão de `$DATA_DIR` offline em host sem Keyring do SO | **NÃO** enquanto offline | **Preservados** pela Salvaguarda 3 (`gc_tombstones` impede exclusão de órfãos `.devosenc`) |
| Restauração integral de imagem de disco/VM seguida de conexão a provedor honesto | **SIM** na pré-checagem (`remote.min_local_manifest_seq > local` → `LOCAL_STATE_ROLLBACK_DETECTED`) | Exclusões locais e remotas suspensas até reconciliação |
| Restauração integral de imagem offline (ou replay remoto coordenado do mesmo ponto) | **NÃO** (indistinguível do estado histórico daquela imagem) | Blobs anteriores à imagem intactos; quaisquer blobs extras em `store/` preservados por `gc_tombstones` |

---

## 6. Exclusão de Originais, *Single-Writer*, Anti-SSRF, Preview Unificado e Publicação Pública

### 6.1 Exclusão Segura do Arquivo Original e Pré-Condições de Confiança no Unix (`P1-06`)
1. Validar vínculo local `local_file_sources.link_state == 'LINKED_VERIFIED'` (`source_device_id == writer_device_id`) + custódia completa (`.devosenc` local íntegro + réplica remota verificada por `ciphertext_sha256` + snapshot confirmado + `recovery_confirmed == 1`).
2. **Windows:** abrir handle com `GENERIC_READ | DELETE` e `FILE_FLAG_OPEN_REPARSE_POINT` (validando ancestrais e `GetFinalPathNameByHandleW`), copiar para quarentena validando `SHA-256 == plaintext_sha256`, revalidar `FILE_ID_INFO`/`size`/`LastWriteTime` no handle e marcar exclusão **diretamente pelo handle** via `SetFileInformationByHandle(..., FileDispositionInfoEx)`.
3. **Unix (Linux/macOS):**
   - Abrir o diretório pai `dirfd` por travessia segura sem symlinks (`openat2` / `openat` progressivo) e **verificar condições obrigatórias de confiança em `fstat(dirfd)`**:
     - `dirfd.st_uid == libc::geteuid()` (o diretório pertence ao próprio usuário efetivo);
     - `(dirfd.st_mode & 0o022) == 0` ou grupo privado sem escrita pública `((dirfd.st_mode & 0o002) == 0)` (nenhum terceiro sem privilégio de root/mesmo `uid` tem permissão de escrita no diretório pai);
     - Se o diretório pai pertencer a outro `uid` ou for gravável por outros usuários (`world-writable`), **recusar a exclusão automática com `STORAGE_ERR_UNTRUSTED_PARENT_DIR`** orientando remoção manual pelo usuário.
   - Em diretório confiável: abrir via `openat(dirfd, basename, O_RDONLY | O_NOFOLLOW | O_CLOEXEC)`, copiar para quarentena validando `SHA-256`, reconfirmar `fstatat(dirfd, basename, ..., AT_SYMLINK_NOFOLLOW)` == `(dev, ino, size, mtime)` e executar `unlinkat(dirfd, basename, 0)` + `fsync(dirfd)` *(mantendo documentada na Seção 3 a micro-janela residual POSIX para outros processos do mesmo `uid`)*.

### 6.2 *Single-Writer* Realista com Snapshots Imutáveis e Fencing Monotônico (`P1-04`)
1. **Snapshots Imutáveis (*Append-Only*) como Fonte Autoritativa em Todos os Provedores:**
   - Tanto no Google Drive quanto no Pinata PSA, cada publicação cria um **novo objeto imutável** (`snapshot-<seq_zero_padded>-<snapshot_id>.dvss` via `files.create` no Drive; novo CID via `POST /pins` no Pinata), **sem jamais sobrescrever um snapshot anterior**.
   - No Google Drive, um arquivo auxiliar `catalog-head.json` pode utilizar precondição `If-Match` **apenas após validação empírica de concorrência no teste de integração da Fase 3**, mas a detecção de conflito **nunca depende exclusivamente do `If-Match`**: toda sincronização lista os objetos `snapshot-*.dvss` na pasta dedicada do Drive (e `GET /pins` no Pinata).
2. **Sem Promessa de Exclusividade Absoluta — Detecção Otimista e Bloqueio de Operações Destrutivas:**
   - Dois computadores que publiquem concorrentemente podem ambos concluir o upload de seus respectivos snapshots `seq = N + 1` sem bloqueio prévio.
   - Na sincronização/auditoria seguinte, ao observar múltiplos snapshots com `seq >= last_synced_snapshot_seq`, `snapshot_id` divergente ou `writer_lease_epoch` superior (`WRITER_LEASE_SUPERSEDED`), o cliente **suspende imediatamente `pending_deletions` e a expiração de snapshots retidos** e exige reconciliação explícita (`adopt_remote` preservando `LOCAL_ONLY`, ou `publish_local` com `max_seq + 1` e `max_lease_epoch + 1`).

### 6.3 Anti-SSRF com `.no_proxy()` e Preview Unificado (Binários + Textos)
- **`ProviderEndpointValidator`:** mantém `.no_proxy().redirect(Policy::none())` + `PinnedPublicIpResolver` + `https:443` + allowlist PSA (`api.pinata.cloud`), espelhando `KuboClient` (`client.rs:90-94`).
- **Preview Unificado (`devos-preview://<256b-token>`):** contrato `{ mode: 'protocol' | 'unsupported', previewUrl?, expiresUtc?, mimeType }` para imagens raster (com guarda `<= 16384×16384`), PDF (`pdfjs-dist` com `enableScripting: false` e `isEvalSupported: false`), áudio/vídeo (`Range 206` em $O(1)$) e texto puro (`<= 2 MiB`, `Cache-Control: no-store`), revogado instantaneamente em `lock_all_sessions()`.

### 6.4 Pré-Validação e Tratamento de Falha Parcial em `ipfs_publish_public` (`Caminho B` — `ENCRYPTED`)
Ao publicar publicamente um item `ENCRYPTED` sob custódia (`fileId: Some(id)`):
1. **Passo 1 (Pré-validação local 100% antes de abrir conexão com o Kubo):** percorrer todos os blocos de `1 MiB` do `.devosenc` sob `StorageKeyLease` (`ZeroizingAes256Gcm`), autenticando todas as tags GCM, o flag final `0x01` e `SHA-256 == content_objects.plaintext_sha256` em *dry-run* de memória (garantindo que nenhuma corrupção local aborte o upload no meio da transmissão!).
2. **Passo 2 (Confirmação nativa explícita):** exibir nome real `<display_name>`, tamanho em claro e aviso de irreversibilidade pública.
3. **Passo 3 (Streaming decifrado sem arquivo temporário em disco):** transmitir ao Kubo via `/api/v0/add?pin=false`, revalidando o hash dos bytes transmitidos; **somente após** retorno `200` com CID válido e hash idêntico, executar `pin_add` (se `pin == true`) e registrar em `public_publications`.
4. **Comportamento em falha de transporte no Passo 3:** nenhum `pin_add` nem registro em `public_publications` ocorre; se o Kubo for exclusivo do DevOS (`DaemonManager::is_exclusive_devos_repo() == true`), acionar limpeza *best-effort* `/api/v0/repo/gc` para expurgar blocos não-pinados parciais (nunca acionar `repo/gc` automático em repositório Kubo externo compartilhado).

---

## 7. Matriz de Fechamento dos Achados da Auditoria da v3.0

| Item da Auditoria v3.0 | Prio. | Correção Normativa Consolidada na v3.1 | Seção |
| :--- | :--- | :--- | :--- |
| **P0-01** — Zeroização do estado interno do `Aes256Gcm` em `0.10.3` | **P0** | Features `zeroize` fixadas em `aes-gcm =0.10.3`, `aes =0.8.4`, `ghash =0.5.1`, `polyval =0.6.2` + wrapper `ZeroizingAes256Gcm` (`Box<MaybeUninit>` + wipe volátil `0x00` + `compiler_fence(SeqCst)`) + `assert_zeroize_on_drop` + teste unitário de bytes | §0.2, §4.2.A |
| **P0-02** — Conflito `61`/`62`/`63` bytes na AAD de `.devosenc` | **P0** | Fórmula única normativa **`aad_63b` (`63 bytes`)** com tabela de offsets byte a byte + vetor de teste AES-256-GCM completo (`HEADER_36B`, `NONCE_12B`, `AAD_63B`, `CT_HEX`, `TAG_16B`) | §4.2.B |
| **P0-03** — Proteção de toda a cadeia de diretórios ancestrais | **P0** | `openat2(RESOLVE_NO_SYMLINKS\|RESOLVE_NO_MAGICLINKS\|RESOLVE_BENEATH)` no Linux + caminhada progressiva componente a componente via `openat(..., O_NOFOLLOW)` + `fcntl(F_GETPATH)` no macOS + handles anti-reparse e `GetFinalPathNameByHandleW` no Windows | Alerta Topo |
| **P1-04** — Garantias realistas de *Single-Writer* (Drive e Pinata) | **P1** | Removida promessa de 100% pré-conclusão e de CAS não testado: snapshots imutáveis *append-only* como fonte autoritativa + suspensão de exclusões na detecção otimista | §3, §6.2 |
| **P1-05** — Separar âncoras anti-rollback da salvaguarda `gc_tombstones` | **P1** | Renomeada Camada 3 para *Salvaguarda Não-Destrutiva contra Perda de Dados* e adicionada Matriz de 4 Cenários (incluindo imagem integral de disco e replay remoto) | §3, §5.3 |
| **P1-06** — Janela residual POSIX em `unlinkat` e confiança de `dirfd` | **P1** | Documentada janela residual para mesmo `uid` e exigida verificação `st_uid == geteuid()` + ausência de escrita por terceiros (`STORAGE_ERR_UNTRUSTED_PARENT_DIR`) | §3, §6.1 |
| **P1** — Escopo do `GlobalMemoryBudget` (`64 MiB`) | **P1** | Esclarecido que cobre os buffers gerenciados do `storage_manager` (com SQLCipher limitado à parte via `PRAGMA cache_size = -8192`), e não o RSS total do processo | §4.3 |
| **P1** — Inventário completo dos 15 comandos IPFS | **P1** | Tabela explícita dos 15 comandos: **12** exigindo `VaultSession` desbloqueada (incluindo `ipfs_query_providers` e `execute_storage_proof`) + **3** de telemetria passiva loopback justificados | Alerta Topo |
| **P1** — Regeneração de `(FEK, nonce_prefix)` após falha | **P1** | Proibida retomada *in-place* de `.devosenc.partial`: toda falha/retomada descarta `.partial` e gera nova `FEK` (256b) e novo `nonce_prefix` (7B) | §4.2.B |
| **P2** — Separar domínios AAD de Snapshot, `manifest.enc` e credenciais | **P2** | Domínios dedicados `0x13` (credenciais), `0x15` (`snapshot_payload_aead`) e `0x16` (`dvbackup_manifest_aead`) | §4.1 |
| **P2** — Comparação de caixa por volume no macOS | **P2** | Denylist de segurança bloqueia por *case-exact* **OU** *case-folded* (*fail-closed*), consultando `_PC_CASE_SENSITIVE` para capacidades reais do volume | Alerta Topo |
| **P2** — Falha parcial no envio público de item descriptografado | **P2** | Pré-validação 100% das tags GCM antes de `/add?pin=false`, `pin_add` só no fim e `repo/gc` best-effort em repositório exclusivo + limite documentado para Kubo compartilhado | §3, §6.4 |
| **P2** — Testes de replay de Snapshot, rollback de imagem e retomada | **P2** | Integrados à suíte obrigatória de aceitação das Fases 1A, 2 e 3 | §8 |

---

## 8. Plano de Execução e Testes Obrigatórios por Fase

*(Sequência de fases e contratos IPC mantidos idênticos à v3.0 — Etapa 0 → Saneamento → Fase 1A → Fase 1B → Fase 2 → Fase 3 → Fase 4 → Fase 5 — zero comandos stub entre fases:)*
- **Etapa 0 + Saneamento:** `libc::O_NOFOLLOW` + travessia ancestral (`openat2` / `openat` progressivo / `GetFinalPathNameByHandleW`) + `PhysicalFileId` + `TokioFile::from_std`; 12 comandos IPFS sob `VaultSession` (`*_inner`); correção de `PdfViewerLayout.tsx:330`; extensão do `.github/workflows/ci.yml`; `rusqlite` SQLCipher + `backup` + teste `VACUUM INTO`; `tauri-plugin-dialog = "2"` (`DialogPort`) e remoção de mocks/componentes sem rota.
- **Fase 1A:** `SMK` + domínios `0x11..0x14`; `storage_vault_header` (Migração 6) + preservação da `SMK` em `restore_vault_backup_native`; `StorageSession` + `StorageKeyLease` + `lock_all_sessions` + `GlobalMemoryBudget` (`64 MiB`) + `PRAGMA cache_size = -8192`; permissões `0700`/`0600` e DACL Windows; `storage.sqlite` + `db_generation_meta` + `gc_tombstones`; `backup-manifest.json` validado pelo **vetor `245B` (`eed7c777...9f92f4`)** + teste de simulação de rollback integral de imagem provando preservação de `store/` via `gc_tombstones`.
- **Fase 1B:** `scanner.rs` endurecido; migração `managed-pins.json → public_publications` (fallback Cockpit); 3 selos visuais honestos; desacoplamento de `/devos/ipfs` no Cockpit; testes de retomada de workers pós-logout.
- **Fase 2 (1ª Entrega Comercial):** `Cargo.toml` com features `zeroize` fixadas em `aes-gcm =0.10.3`/`aes`/`ghash`/`polyval` + **`ZeroizingAes256Gcm`** (com `assert_zeroize_on_drop` e teste de wipe volátil de todos os bytes internos); `.devosenc` v1 validado pelo **vetor `aad_63b` (`5e77175c...` / tag `98f2a91c...`)** + teste provando regeneração de `(FEK, nonce_prefix)` após interrupção; `SmkRecoveryEnvelope` (`0x10`) + 5 comandos `vault_*recovery*`; `.dvbackup` (`0x16`) + `restore_from_local_backup_native`; `preview_protocol.rs` (tokens 256b para binários e textos); `ipfs_publish_public` Caminho B com pré-validação GCM antes de `/add?pin=false`.
- **Fase 3, 4 e 5:** `ProviderEndpointValidator` (`.no_proxy()`, testes com `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`); Google Drive OAuth2 PKCE `S256` + snapshots imutáveis (`0x15`) + testes de replay de Snapshot antigo (máquina sincronizada vs. máquina limpa) e corrida simultânea de 2 escritores; exclusão de original por handle Windows / `dirfd` confiável Unix (`STORAGE_ERR_UNTRUSTED_PARENT_DIR` em pasta compartilhada); Pinata PSA + trava *fail-closed* de `ipfs_unpin_cid`; volumes externos na Fase 5.

---

## 9. Governança Operacional Pendente (Obrigatória antes da Homologação Operacional)

> **Aviso de Governança:** Os campos abaixo refletem decisões operacionais, de infraestrutura externa e jurídicas reais do projeto e **não devem ser preenchidos por suposição técnica**. A arquitetura técnica (Seções 0 a 8) está fechada para início da **Etapa 0 e Motor Local**, mas a **homologação operacional para distribuição** exige o preenchimento desta seção pelo responsável do produto.

### 9.1 Linha de Base Técnica Verificada no Repositório (28/12/2026)
- **Commit `HEAD`:** `44eb9426ada6bcc51e30edbcde254a83a4bc83a8` (`main`, árvore limpa)
- **Toolchain & Crates verificadas:** `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` presente · `libc 0.2.190`, `aes-gcm 0.10.3`, `aes 0.8.4`, `ghash 0.5.1`, `polyval 0.6.2` verificados no `Cargo.lock`
- **Testes Rust pré-Etapa 0:** `367 passed; 0 failed; 7 ignored` (`15.56s`)
- **Testes Rust pós-Etapa 0:** `[PENDENTE — preencher somente após aplicar a Etapa 0 e executar cargo test + clippy + fmt]`

### 9.2 Plataformas Oficiais, Produção e Legado (Definir pelo Operador)

| # | Decisão Operacional | Resposta Oficial do Projeto |
| :--- | :--- | :--- |
| **4** | Plataformas e arquiteturas oficiais de build, CI e distribuição (ex.: Linux `x86_64`, Linux `aarch64`, Windows 11 `x86_64`, macOS `aarch64`/`x86_64`) | `[PENDENTE — confirmação do operador]` |
| **5** | Existem usuários reais usando o DevOS em produção hoje? Em qual versão? | `[PENDENTE — confirmação do operador]` |
| **5b** | Se sim, resultado e data da auditoria `COR-08` sobre `managed-pins.json` nas máquinas reais | `[PENDENTE — não aplicável no ambiente local limpo]` |
| **38** | Existem cofres legados `vault_header` (v1) ativos em produção? | `[PENDENTE — confirmação do operador]` |

### 9.3 Infraestrutura OAuth e Compliance Jurídico LGPD

| # | Tema | Situação / Responsável |
| :--- | :--- | :--- |
| **30** | Projeto Google Cloud + Client ID OAuth 2.0 Desktop (`drive.file` + PKCE `S256`) | `[ ] Já existe (Client ID: __________)` · `[ ] Criar antes da Fase 3` |
| **35** | Revisão Jurídica LGPD (bloqueante para release da Fase 3: base legal, Drive/Pinata, transferência internacional, irreversibilidade pública IPFS, retenção, responsabilidade de terceiros e resposta a incidentes) | `[PENDENTE — responsável jurídico e data prevista]` |

### 9.4 Termo de Aprovação das Decisões de Produto Consolidadas (Itens 18–36 e 42–46)

| Grupo | Escopo Consolidado na v3.1 | Aprovação do Operador |
| :--- | :--- | :--- |
| **18–21** | 1ª entrega comercial na Fase 2 (`.devosenc` + `.dvbackup`); até 100k arquivos / 500 GB / 20 GB sob `GlobalMemoryBudget` `64 MiB`; *Single-Writer* com snapshots imutáveis e detecção otimista; implementação progressiva sem stubs | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **22–34** | Retenção 3 snapshots / 20 `auto` / 30d `pre_*` com manifesto HMAC `245B` + modelo anti-rollback de 3 níveis; 3 selos visuais honestos; exclusão de original por handle Windows / `dirfd` confiável Unix; Pinata PSA + `.no_proxy()`; publicação pública com pré-validação GCM; Recovery Key isolada na `SMK` (sessão RAM 5m `Zeroizing`); logs sem PII | `[ ] Aprovado` · `[ ] Ajuste: ___` |
| **36, 42–46** | Plano B AEAD por coluna se SQLCipher bloquear build; auto-lock 15 min via `lock_all_sessions`; `VaultSession` obrigatória nos 12 comandos IPFS ativos (3 passivos justificados); Kubo `>= 0.43.0` instalado pelo usuário; Cockpit fora do Storage (`node-storage.json` + remover `/devos/ipfs` no Cockpit na F1B); remover os 6 componentes IPFS sem rota no Saneamento | `[ ] Aprovado` · `[ ] Ajuste: ___` |
