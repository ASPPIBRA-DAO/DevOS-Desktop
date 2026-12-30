# Arquitetura de Armazenamento e Custódia — DevOS Desktop (v4.0)

**Status:** Especificação Normativa Oficial e Didática **v4.0** — **Storage v1 100% Concluído** (Etapa 0 + Saneamento + Fases 1A, 1B, 2, 3, 4 e 5) e **CI Multiplataforma `4/4` Verde** (`419787f`, Run `#125`)  
**Caminho Oficial Único:** `docs/architecture/storage-custody-architecture.md`  
**Branch / Repositório:** `main` (`https://github.com/ASPPIBRA-DAO/DevOS-Desktop.git`)  
**Data de Consolidação:** 30/12/2026  

**Finalidade deste documento:** servir como **fonte única, didática, completa e 100% fiel ao código-fonte real** para qualquer desenvolvedor, operador, auditor externo ou agente de IA entender, operar, manter e evoluir o módulo de **Armazenamento e Custódia Digital do DevOS Desktop**. Preserva integralmente todas as fórmulas binárias, vetores criptográficos normativos, regras de segurança, modelo de ameaças e decisões homologadas do Pacote `#7`, agora acompanhados de explicações claras em linguagem simples.

---

## Guia Rápido de Retomada, Resumo em 1 Minuto e Glossário

### Resumo Executivo em Linguagem Simples (1 Minuto)

O **Storage & Custódia do DevOS Desktop** é um **cofre digital local e sincronizável** pensado para que ninguém perca arquivos nem vaze dados privados por acidente:

- **No DevOS Node** *(edição comercial para usuários e associados)*: você importa arquivos e pastas do computador, deduplica cópias idênticas automaticamente, protege arquivos com criptografia forte (`.devosenc`), visualiza PDFs/imagens/vídeos/textos sem salvar cópias temporárias abertas no disco, faz backups portáteis (`.dvbackup`), sincroniza com **Google Drive** ou com o **Armazenamento Gerenciado ASPPIBRA** e move arquivos pesados para HDs externos sem risco de apagar nada na nuvem.
- **No DevOS Cockpit** *(edição administrativa interna)*: o cofre pessoal `storage.sqlite` **não existe** e os 55 comandos `node-storage` **não são registrados**. O Cockpit mantém `/devos/infrastructure` e `/devos/ipfs` (`CockpitIpfsView`) 100% isolados, prontos para evoluir na trilha v2 para o **Painel Administrativo da infraestrutura ASPPIBRA** (IPFS Cluster, métricas e clientes).

### Estado Final Verificado do Storage v1 (`HEAD = 419787f`)

- **Commit `HEAD` do Storage v1 (`main`):** `419787f4af55767d6597a946fa1c67bc6a27c8fe` (Run **`#125`**, **CI `4/4` jobs verdes** em `ubuntu-latest` e `windows-latest`).
- **Comandos IPC Reais (zero stubs):** **`55`** exclusivos do DevOS Node (`node-storage.json`) + **`15`** comandos IPFS compartilhados (`desktop-vault.json`).
- **Backend Rust (`cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`):** **`409 passed; 0 failed; 7 ignored`** (`0` warnings).
- **Frontend (`pnpm check:arch`, `pnpm lint`, `pnpm ts:check`, `pnpm test`, `pnpm build:node`, `pnpm build:cockpit`):** **`675` módulos `depcruise` (`0` violações)** · **`27/27` arquivos Vitest (`259/259` testes)** · builds `node` e `cockpit` verdes.
- **Regras permanentes (`AGENTS.md`):** trabalhar na `main` (zero branches extras), **1 arquivo = 1 commit atômico**, usar apenas **`pnpm`**, e **jamais executar `git push`** sem solicitação explícita.

### Glossário Rápido em Linguagem Acessível

| Termo | Explicação Simples |
| :--- | :--- |
| **`DEK`** | *Data Encryption Key*: chave mestra do cofre que protege **carteiras cripto, identidade civil e DIDs**. Destrancada pela senha mestre. |
| **`SMK`** | *Storage Master Key*: chave mestra **exclusiva e isolada** do módulo de Armazenamento & Custódia. Mesmo com a Recovery Key do Storage, ninguém acessa as carteiras da `DEK`. |
| **`FEK`** | *File Encryption Key*: chave aleatória única criada para **cada arquivo** criptografado. Se uma `FEK` fosse exposta, só aquele arquivo seria afetado. |
| **`.devosenc`** | Formato binário cifrado do DevOS v1: corta o arquivo em blocos de `1 MiB` com AES-256-GCM e `aad_63b`, permitindo abrir vídeos (`Range 206`) sem decifrar o arquivo inteiro. |
| **`.dvbackup`** | Pacote de backup portátil (formato TAR PAX) que você guarda em pendrive/HD para restaurar seu catálogo e arquivos criptografados em outro computador. |
| **`.dvss`** | *DevOS Storage Snapshot*: foto cifrada e imutável do seu catálogo enviada para Google Drive ou ASPPIBRA Managed (sem caminhos locais do Windows/Linux). |
| **`SQLCipher`** | Versão criptografada do banco SQLite usada em `storage.sqlite` (18 tabelas protegidas com chave de 256 bits e verificação HMAC por página). |
| **`Single-Writer`** | Regra que evita dois computadores sobrescreverem o catálogo na nuvem ao mesmo tempo; se detectar escrita em outro PC, suspende exclusões remotas até você escolher qual manter. |
| **`Recovery Key`** | Conjunto de **24 palavras BIP-39** que recupera **exclusivamente a `SMK`** (nunca a `DEK` nem carteiras) caso você perca o PC original. |
| **`CIDv0 / CIDv1`** | Endereços matemáticos usados pelo IPFS (`Qm...` = v0, `bafy...` = v1). Um mesmo arquivo pode ter os dois formatos; a trava do DevOS converte ambos para evitar `unpin` acidental. |
| **`Kubo`** | Software oficial do nó IPFS que roda localmente em `127.0.0.1` para publicar/baixar arquivos públicos e inspecionar a rede P2P. |
| **`IPFS Cluster`** | Serviço separado que coordena vários daemons Kubo em rede (`trusted` da ASPPIBRA vs. `follower` colaborador), sem substituir o Kubo. |
| **`DialogPort`** | Camada interna do Rust que abre janelas nativas de abrir/salvar arquivos do SO sem dar permissão `dialog:*` para a WebView. |
| **`OFFLINE_VOLUME`** | Estado honesto atribuído a um HD/SSD externo desconectado. **Nunca** apaga arquivos na nuvem nem corrompe o catálogo local. |

### Painel Vivo de Progresso do Storage v1 (Concluído)

| Etapa / Fase | Status Atual | Intervalo de Commits (`main`) | Resumo Factual Verificado |
| :--- | :--- | :--- | :--- |
| **Etapa 0 — Correção Urgente de Segurança** | **CONCLUÍDO** | `dc554e9..22bd018` + `dafd44b..e56bb50` | `libc` simbólico; denylist *case-exact* + *case-folded* no boot; travessia ancestral (`SYS_openat2`/`openat`/`F_GETPATH`/Win32 handles); `PhysicalFileId` anti-hardlink; `TokioFile::from_std`; `VaultSession` nos 12 comandos IPFS ativos. |
| **Saneamento — Etapa 1 (Baseline, CI & SQLCipher)** | **CONCLUÍDO** | `5e8224f..6f012dd` + CI `fa0a244..88d7ca5` | `PdfViewerLayout.tsx:330` corrigido; CI `ubuntu-latest` + `windows-latest` verde (Node 22, pnpm 10, Perl + NASM); `rusqlite` com SQLCipher + `backup`; `tauri-plugin-dialog` no Rust. |
| **Saneamento — Etapa 2 (Diálogos Nativos & Limpeza UI)** | **CONCLUÍDO** | `d15b97f..7602e5d` (+ `af0174c..5531b05`) | `DialogPort` sem `dialog:*`; `ipfs_publish_public` (Caminho A), `ipfs_download_public_native`, `validate_cid` pré-modal em `ipfs_unpin_cid`; backups `.devosvault` em `spawn_blocking`; mocks e 6 componentes IPFS órfãos removidos. |
| **Fase 1A — Motor Local de Custódia** | **CONCLUÍDO** *(CI `4/4`)* | `9c08655..fe79491` | `SMK` (`0x11..0x14`), Migração 6 (`storage_vault_header`) + preservação da `SMK` no restore; `lock_all_sessions()` (7 passos) + auto-lock `15 min` + `GlobalMemoryBudget` `64 MiB`; `storage.sqlite` SQLCipher (`18` tabelas); manifesto `245B` HMAC `0x14`; journal `9` passos (`FlushFileBuffers` Windows); `15` comandos reais. |
| **Fase 1B — Scanner, Pins & UI Local** | **CONCLUÍDO** *(CI `4/4`)* | `ef10f86..226bb98` | `scanner.rs` endurecido; auto-reparo; migração idempotente `managed-pins.json → public_publications` com fallback no Cockpit; Caminho B `PLAIN_MANAGED`; `11` comandos novos (`26` total); 3 selos honestos; `CockpitIpfsView` isolada em `/devos/ipfs`. |
| **Fase 2 — `.devosenc`, Recovery Key, `.dvbackup` & Preview** | **CONCLUÍDO** *(1ª Entrega Comercial, CI `4/4`)* | `61acdbe..fb10bbb` | Features `zeroize` + `ZeroizingAes256Gcm` sem UB; `.devosenc` v1 (`aad_63b`); `SmkRecoveryEnvelope` (`0x10`, RAM `5 min`); `.dvbackup` TAR PAX (`0x16`); `devos-preview://` (`Range 206`, texto `<= 2 MiB`); Caminho B `ENCRYPTED` com dry-run GCM pré-HTTP; lixeira 2 estágios; `13` comandos novos (`39` total). |
| **Fase 3 — Google Drive, *Single-Writer* & Original** | **CONCLUÍDO** *(CI `4/4`)* | `7c6dbe5..15be4e2` | `ProviderEndpointValidator` (`.no_proxy()`, `Policy::none()`, `PinnedPublicIpResolver`); Google Drive OAuth2 Loopback + PKCE `S256` (`0x13`); `.dvss` v1 (`0x15`) *append-only* + fencing; restore pré-cofre em RAM (`10 min`); exclusão segura de original (`dirfd` Unix / handle Win); `11` comandos novos (`50` total). |
| **Fase 4 — ASPPIBRA Managed, CIDv0↔v1 & Kubo `>= 0.43.0`** | **CONCLUÍDO** *(CI `4/4`)* | `8968b28..4280554` | Conector `asppibra_managed` sem segredos Pinata e gateway sem `Authorization: Bearer`; restore off-host ASPPIBRA; trava *fail-closed* CIDv0↔v1 em `ipfs_unpin_cid`; `MIN_KUBO_VERSION = (0, 43, 0)` em runtime; rotação multi-provedor preservando chave antiga em falha parcial; `2` comandos novos (`52` total). |
| **Fase 5 — Volumes Externos** | **CONCLUÍDO** *(Final Storage v1, CI `4/4`)* | `43517f0..419787f` | `volumes.rs` exclusivo para blobs; `ONLINE` ↔ `OFFLINE_VOLUME` sem `pending_deletions`; trava FAT32 (`4_294_967_295` B); realocação cooperativa retomável `RELOCATE_BLOBS`; `StorageVolumesPanel` + banner `OFFLINE_VOLUME`; `3` comandos novos (**`55` total**). |

---

## Guia Funcional Completo — Como Cada Capacidade Funciona de Ponta a Ponta

Esta seção explica **em linguagem clara e passo a passo** o caminho real percorrido por cada uma das **12 grandes funcionalidades** do Storage v1: da **Tela React** → **`StorageBridge` (TS)** → **Comando Rust** → **Disco / SQLCipher / Rede** → **Eventos `storage://*` e feedback visual**.

### 1. Abertura, Sessão Segura e Auto-Lock (15 min)
- **O que faz na prática:** protege tudo quando você não está usando o computador, trancando chaves, previews e banco de dados automaticamente.
- **Caminho ponta a ponta:** `AppBootstrapProvider` inicia o timer de inatividade (`15 min`) e escuta `storage://vault-locked`. Ao desbloquear o cofre (`unlock_vault`), o Rust desencapsula a `SMK` via `DEVOS/STORAGE_WRAP/V2`, deriva `storage_key`/`storage_db_key`/`storage_manifest_key`, recupera eventual `swap-journal.json`, abre `storage.sqlite` (SQLCipher com `PRAGMA cache_size = -8192`) e retoma jobs pausados. Quando você clica em bloquear, fecha o app (`RunEvent::Exit`) ou atinge 15 minutos inativo, **`lock_all_sessions()`** executa os **7 passos**: revoga previews, cancela workers, aguarda leases de `1 MiB` zerarem, marca jobs como `AWAITING_UNLOCK`, fecha conexões SQLCipher, zeroiza `SMK`/tokens em RAM e tranca o `VaultSession`.
- **Limite de memória:** o `GlobalMemoryBudget` mantém os buffers de trânsito limitados a **`64 MiB` (`1024 × 64 KiB`)** mesmo com múltiplas tarefas em paralelo.

### 2. Importação, Deduplicação e Scanner Endurecido
- **O que faz na prática:** permite escolher arquivos ou monitorar pastas inteiras do seu PC trazendo cópias verificadas para o cofre sem duplicar espaço para arquivos iguais.
- **Caminho ponta a ponta:** na tela (`IpfsFileManagerView`), o botão de importar chama `StorageBridge.importFilesNative` → `storage_import_files_native` → **`DialogPort`** (a janela nativa abre dentro do Rust, nunca na WebView). Cada arquivo é aberto com travessia ancestral segura (`SYS_openat2` / `openat` / Win32 handles), bloqueando symlinks, hardlinks externos (`PhysicalFileId`), FIFOs, placeholders OneDrive/iCloud não baixados e diretórios sensíveis (`devos_vault.sqlite`, `real_estate.sqlite`, `~/.ipfs`, `$IPFS_PATH`). O scanner (`scanner.rs`, via `storage_pick_roots_native` + `storage_scan_roots`) respeita a mesma partição, profundidade `<= 64`, lotes de `500` e bloqueio de nomes reservados do Windows (`CON`, `NUL`, `COM1..9`, etc.). Cópias são gravadas em `.partial`, conferidas por `SHA-256` e deduplicadas dentro de `BEGIN IMMEDIATE` (`idx_content_verified_sha256`).

### 3. Catálogo Local, Pastas, Favoritos, Versões e 3 Selos Honestos
- **O que faz na prática:** organiza arquivos em pastas, guarda versões anteriores, permite favoritar/renomear/mover e mostra com honestidade o nível real de proteção de cada item.
- **Caminho ponta a ponta:** `useStorageCatalog` consulta `storage_get_overview`, `storage_get_activity_series`, `storage_list_folders`, `storage_list_files` (paginado) e `storage_list_file_versions`; ações de usuário chamam `storage_create_folder`, `storage_delete_folder`, `storage_toggle_favorite`, `storage_rename_item`, `storage_move_items` e `storage_delete_old_versions`. O componente **`CustodyStatusBadge`** exibe sempre um de **3 selos exatos**:
  1. **`Importado (Sem Criptografia)`** — arquivo está em `store/managed/` ainda legível no disco local;
  2. **`Protegido (Criptografado Local)`** — cifrado em `.devosenc` com `FEK` única, mas ainda apenas neste PC;
  3. **`Protegido & Sincronizado`** — cifrado em `.devosenc` **e** com réplica remota verificada por `ciphertext_sha256`.

### 4. Cifragem `.devosenc` v1 e Exportação Segura
- **O que faz na prática:** transforma arquivos importados (`PLAIN_MANAGED`) em cofres binários individuais cifrados (`.devosenc`) e permite exportar cópias decifradas quando você precisar.
- **Caminho ponta a ponta:** `StorageBridge.encryptItems` → `storage_encrypt_items` enfileira job `ENCRYPT_ITEMS` no `job_queue.rs`. Para cada arquivo, o worker gera `FEK` (`32B`) + `nonce_prefix` (`7B`), cifra em blocos de `1 MiB` com **`ZeroizingAes256Gcm`** (que apaga o estado expandido do AES-GCM por ponteiro bruto `*mut u8` com `ptr::write_volatile` no `Drop`), autentica com `aad_63b` (`63 bytes`), faz `fsync`, valida todas as tags, gera **backup `auto` SQLCipher após o `COMMIT` das novas `FEKs`** e só então apaga o arquivo em claro de `store/managed/`. Se algo interromper o processo, o `.partial` é **descartado** e uma nova `(FEK, nonce_prefix)` é gerada na próxima tentativa. Na exportação (`storage_export_file_native`), o destino é escolhido via `DialogPort`, decifrado em streaming para temporário irmão e instalado atomicamente.

### 5. Storage Recovery Key (24 Palavras) e Rotação Multi-Provedor
- **O que faz na prática:** cria um código de emergência de 24 palavras para recuperar seus arquivos se o PC estragar — **sem** dar acesso às suas carteiras cripto nem à sua senha mestre.
- **Caminho ponta a ponta:** `vault_generate_storage_recovery_key` valida a senha mestre, gera 24 palavras BIP-39 em memória (`PendingRecoveryStore`, **TTL `5 min`**, `ZeroizeOnDrop`), embrulha **somente a `SMK`** no `SmkRecoveryEnvelope` (domínio `0x10`) e nunca grava as palavras em disco, logs ou `localStorage`. `vault_confirm_storage_recovery_key` verifica palavras sorteadas e promove o envelope. Na rotação (`vault_begin_recovery_key_rotation` / `confirm` / `cancel`), `apply_multi_provider_rotation_results` grava `CONFIRMED`/`FAILED` em `key_rotation_state`; **se 1 de N provedores falhar**, emite alerta `ROTATION_SYNC_PENDING` e **mantém a Recovery Key anterior ativa** até todos confirmarem.

### 6. Visualização Segura (`devos-preview://` e PDF sem Scripts)
- **O que faz na prática:** deixa você abrir fotos, PDFs, vídeos, áudios e textos `.txt`/`.md` direto do cofre criptografado, sem gravar cópias abertas no disco e sem trafegar texto/bytes pelo IPC.
- **Caminho ponta a ponta:** `StorageBridge.getPreviewDescriptor` → `storage_get_preview_descriptor` devolve apenas um `previewUrl` efêmero (`devos-preview://localhost/<64_hex>` no Unix ou `http://devos-preview.localhost/<64_hex>` no Windows) com token aleatório de 256 bits, TTL de `10 min` e limite LRU de `8` sessões. O handler do protocolo em `lib.rs` / `preview_protocol.rs` responde com `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Range 206` em $O(1)$ (decifrando só o bloco de `1 MiB` pedido), limite de `2 MiB` para texto puro, bloqueio de `.html`/`.xhtml`/`.svg`/`.xml` e proteção contra *image bombs* (`> 16.384 px` ou `> 100 MP`). O `PdfViewerLayout` roda `pdfjs-dist` `6.5.438` com `enableXfa: false` e `maxImageSize: 100_000_000`. Ao trancar o cofre, todos os tokens são revogados imediatamente (`403/404`).

### 7. Lixeira em 2 Estágios, Backups Locais Automáticos e Crash-Recovery (9 Passos)
- **O que faz na prática:** protege contra exclusões acidentais e contra queda de energia no meio de uma operação crítica.
- **Caminho ponta a ponta:** excluir um arquivo (`storage_trash_files`) apenas move `catalog_state` para `'TRASHED'`, permitindo restaurar com `storage_restore_from_trash`. A exclusão definitiva (`storage_purge_trash`) exige confirmação explícita (`confirmOnlyCopy`) e só libera blobs presentes em `gc_tombstones` sem referências em backups ou snapshots retidos. Cada lote gera backup SQLCipher `auto` (até `20` gerações; `pre_adopt`/`pre_restore` retidos por `30 dias`) listado no `backup-manifest.json` assinado via **HMAC-SHA256 (`245 bytes` canônicos, domínio `0x14`)** e checado contra o `MonotonicAnchorPort` do keyring do SO. Trocas críticas de `storage.sqlite` usam o journal em **9 passos** com `swap-journal.json` e `db_generation_meta`: após crash, o boot decide deterministicamente entre concluir ou reverter o swap sem perder dados.

### 8. Backup Portátil `.dvbackup` e Restauração Pré-Cofre
- **O que faz na prática:** permite salvar um pacote único `.dvbackup` em pendrive/HD externo e recuperar seus arquivos mesmo em um computador recém-formatado.
- **Caminho ponta a ponta:** `storage_export_local_vault_backup_native` gera um arquivo TAR PAX contendo `header.json`, `manifest.enc` (até `64 MiB`, domínio `0x16`), `storage.sqlite` validado e os blobs `blobs/<object_id>.devosenc`. Na restauração (`restore_from_local_backup_native`, via `StorageRecoveryDialog` + `useStorageRestore`), o Rust rejeita symlinks, hardlinks, `..` e duplicatas dentro do TAR, valida as 24 palavras contra o `SmkRecoveryEnvelope`, e aplica `RestoreTargetPolicy`: **`clean`** (cria novo cofre do zero com nova senha mestre) ou **`replace_storage_only`** (mantém carteiras/DIDs do PC atual e substitui só o Storage). Itens vindos de outro computador têm `local_file_sources` rebaixado para `UNLINKED_RESTORED`.

### 9. Sincronização na Nuvem (*Single-Writer* `.dvss`): Google Drive e ASPPIBRA Managed
- **O que faz na prática:** envia **somente blobs cifrados `.devosenc`** e fotos cifradas do catálogo (`.dvss`, comprimidas em `zstd`, domínio `0x15`) para a nuvem, impedindo que dois PCs corrompam o histórico um do outro.
- **Caminho ponta a ponta:**
  - **Google Drive** (`storage_connect_google_drive`): fluxo OAuth 2.0 Desktop em loopback (`127.0.0.1`) com PKCE `S256`, escopo mínimo `drive.file` e `DEVOS_GOOGLE_DRIVE_CLIENT_ID` (zero segredos no código).
  - **ASPPIBRA Managed** (`storage_connect_asppibra_provider`): conecta apenas a sessão individual do cliente no backend institucional (`DEVOS_ASPPIBRA_STORAGE_API_URL`, allowlist `api.asppibra.com`) — **zero conta/token do Pinata no desktop** e **zero `Authorization: Bearer` enviado a gateways públicos ou ao `KuboClient`**.
  - **Segurança de rede:** todo cliente passa por `ProviderEndpointValidator` (`.no_proxy()`, `Policy::none()`, `HTTPS:443`, `PinnedPublicIpResolver` anti-SSRF/DNS rebinding).
  - **Conflitos e restauração remota:** `storage_sync_items` publica snapshots imutáveis *append-only* com fencing `(writer_lease_epoch, snapshot_seq)`. Em corrida ou outro PC mais novo, marca `CONFLICT` / `WRITER_LEASE_SUPERSEDED` e suspende exclusões remotas até você escolher `adopt_remote` (cria backup `pre_adopt`) ou `publish_local` (`storage_resolve_conflict`). Em máquina nova, `restore_begin_google_drive` / `restore_begin_asppibra_provider` → `restore_inspect_remote_snapshot` → `restore_execute_from_session` operam 100% em RAM (`TTL 10 min`) antes mesmo de abrir o cofre.

### 10. Remoção Segura do Arquivo Original e Re-vínculo
- **O que faz na prática:** depois que o arquivo já está protegido no cofre **e** comprovado na nuvem, permite liberar espaço apagando a cópia original solta no computador com segurança máxima.
- **Caminho ponta a ponta:** `storage_remove_original_source` só libera o `unlink` se **todas as 4 travas** passarem: (1) arquivo vinculado localmente nesta máquina (`LINKED_VERIFIED`), (2) blob `.devosenc` local verificado + réplica remota verificada + Recovery Key confirmada, (3) cópia prévia e conferência `SHA-256` em quarentena (falha se o original mudou → `ORIGINAL_MODIFIED_SINCE_IMPORT`), e (4) confirmação de propagação caso a pasta seja OneDrive/Dropbox/iCloud. No Windows, a exclusão é vinculada ao handle aberto (`FileDispositionInfoEx`); no Unix, exige `dirfd` confiável (`st_uid == geteuid()` **e** `(st_mode & 0o022) == 0`), abortando com `STORAGE_ERR_UNTRUSTED_PARENT_DIR` em pastas compartilhadas (`0o775`/`0o777`). Se você moveu o original manualmente, `storage_relink_original_source_native` refaz o vínculo via `DialogPort`.

### 11. Publicação Pública no IPFS (Caminhos A e B) e Trava *Fail-Closed* CIDv0↔v1
- **O que faz na prática:** separa de forma rígida o que é **privado** (cifrado) do que é **público e irreversível** na rede IPFS, e impede desfixar (`unpin`) acidentalmente blocos que estão sob custódia.
- **Caminho ponta a ponta:** `ipfs_publish_public` possui 2 caminhos: **Caminho A** (`fileId` vazio: arquivo externo via `DialogPort`, bloqueando `.devosvault`/`.dvbackup`/`.devosenc`) e **Caminho B** (`fileId` preenchido: para `PLAIN_MANAGED` publica de `store/managed/`; para `ENCRYPTED` roda primeiro **dry-run 100% GCM** em todos os blocos antes de abrir HTTP, exibe aviso reforçado e transmite decifrado em RAM via `tokio::io::duplex` sem arquivo temporário aberto no disco). Ao tentar desfixar (`ipfs_unpin_cid`), o Rust converte o CID usando a crate `cid` (normalização **CIDv0 ↔ CIDv1**) e bloqueia com `STORAGE_ERR_CUSTODY_LOCKED` **antes de abrir o modal** se o conteúdo estiver protegido em `sync_replicas` ou `remote_snapshots`. O `DaemonManager` valida `MIN_KUBO_VERSION = (0, 43, 0)` antes de iniciar o Kubo e prioriza o binário gerenciado quando empacotado.

### 12. Volumes Externos (`ONLINE` ↔ `OFFLINE_VOLUME`, FAT32 e Realocação) + Isolamento do DevOS Cockpit
- **O que faz na prática:** permite guardar arquivos pesados (`.devosenc` ou blobs gerenciados) em HDs/SSDs externos mantendo o catálogo `storage.sqlite` sempre seguro no disco interno.
- **Caminho ponta a ponta:** `StorageVolumesPanel` (em `IpfsView`, exclusivo do Node) chama `storage_list_volumes`, `storage_rescan_volumes` e `storage_relocate_blobs_native`. Se um HD externo for desconectado abruptamente, `rescan_volumes` marca `OFFLINE_VOLUME`, emite alerta `OFFLINE_VOLUME` (sem PII/paths pessoais), **não** marca blobs como corrompidos na auditoria local e **mantém `0` registros em `pending_deletions`** (Princípio 3). Volumes `fat32`/`vfat`/`msdos` têm teto automático de `4.294.967.295` bytes (`STORAGE_ERR_VOLUME_FILE_TOO_LARGE`). A realocação (`JOB_TYPE_RELOCATE_BLOBS`) copia para `.partial`, valida `SHA-256`, faz `sync_all()` com `.read(true).write(true)`, renomeia com `noreplace` e atualiza `content_objects.volume_id` antes de apagar a origem — 100% retomável após queda. No **DevOS Cockpit**, `CockpitIpfsView` (`/devos/ipfs`) e `InfrastructurePage` (`/devos/infrastructure`) não importam `storage-bridge.ts` e ficam isolados e prontos para o futuro Painel Admin ASPPIBRA (v2).

---

## 0. Fronteira Arquitetural, Escopo de Edições, Inventário Factual e Stack

### 0.1 Fronteira Estrita `Storage Core` vs. `Infraestrutura IPFS` e Escopo das Duas Edições

> **Regra Estrutural de Domínio:** O módulo **`Storage Core` (`src-tauri/src/modules/storage_manager/`)** é o único proprietário das regras de custódia, criptografia, catálogo SQLCipher (`storage.sqlite`), integridade, backups locais/remotos, protocolo de preview e recuperação de desastres. O módulo **`Infraestrutura IPFS` (`src-tauri/src/modules/ipfs/`)** opera estritamente como camada de transporte/disponibilidade descentralizada de blocos (Kubo RPC loopback `.no_proxy()`) e como executor do fluxo separado e explícito de publicação pública em texto claro, sem jamais deter autoridade sobre o catálogo privado.

```text
DEVOS DESKTOP
  ├── STORAGE CORE (`modules/storage_manager/` — Exclusivo do DevOS Node na v1)
  │     ├── Cryptographic Engine (`ZeroizingAes256Gcm`, `.devosenc` v1 `aad_63b`, `SmkRecoveryEnvelope`, HMAC `0x14`)
  │     ├── Session & Memory Coordinator (`lock_all_sessions`, `StorageKeyLease` RAII, `GlobalMemoryBudget` 64 MiB)
  │     ├── SQLCipher Catalog (`storage.sqlite`: 18 tabelas, WAL `1` writer + `<= 2` readers, `PRAGMA cache_size = -8192`)
  │     ├── File Custody & Hardened Scanner (`SYS_openat2`/`openat`, `PhysicalFileId`, copy-verify-before-unlink)
  │     ├── Backup & Anti-Rollback (`backup-manifest.json` 245B HMAC, `MonotonicAnchorPort`, `.dvbackup` TAR PAX)
  │     ├── Job Queue & Crash-Recovery Journal (9 passos idempotentes + `swap-journal.json` + `db_generation_meta`)
  │     ├── Unified Preview Protocol (`devos-preview://<256b-token>` para binários e textos, zero `textContent` em IPC)
  │     └── Remote Sync & Providers (`StorageProviderPort` + `ProviderEndpointValidator` `.no_proxy()`)
  │           ├── Google Drive (`drive.file`, OAuth2 Loopback + PKCE `S256`, snapshots `.dvss` imutáveis)
  │           └── ASPPIBRA Managed Storage (Backend institucional ASPPIBRA: Pinata inicial → Kubo + IPFS Cluster)
  │
  └── INFRAESTRUTURA IPFS (`modules/ipfs/` — Compartilhada com isolamento por edição)
        ├── `KuboClient` (`.no_proxy()`, loopback RPC) + `DaemonManager` (`start`/`stop`/`restart` sob `VaultSession`)
        ├── `content.rs` (travessia ancestral anti-symlink, denylist *case-exact*/*case-folded*, `PhysicalFileId`, `from_std`)
        └── Telemetria Passiva Loopback (`get_ipfs_daemon_status`, `ipfs_get_bandwidth_stats`, `ipfs_get_swarm_peers`)
```

| Edição | Identificador / Config | Escopo Storage v1 | Bancos SQLite e Isolamento Obrigatório |
| :--- | :--- | :--- | :--- |
| **DevOS Node** *(alvo comercial público)* | `br.aspp.devos.node` · `tauri.node.conf.json` · `vite --mode node` | **Versão comercial pública** alvo integral do módulo de Armazenamento e Custódia | `devos_vault.sqlite` (cofre singleton: carteiras/DIDs sob `DEK` + `storage_vault_header`) + **`storage.sqlite`** (SQLCipher sob `SMK`, 18 tabelas, Fase 1A). Recebe a capability `capabilities/node-storage.json` crescendo fase a fase sem stubs. |
| **DevOS Cockpit** *(edição administrativa interna)* | `br.aspp.devos.cockpit` · `tauri.cockpit.conf.json` · `vite --mode cockpit` | **Sem `storage.sqlite` pessoal nem `node-storage.json`** *(decisões `#45` e `#45b`)*; mantém Cadastro Imobiliário administrativo e evolui como **Painel Administrativo da Infraestrutura ASPPIBRA** | `devos_vault.sqlite` + `real_estate.sqlite` (`is_cockpit == true` em `src-tauri/src/lib.rs:233`). **Isolamento obrigatório em 4 camadas:** **(1)** `node-storage.json` referenciada apenas em `tauri.conf.json` e `tauri.node.conf.json` (com teste estático de exclusão no Cockpit em `security_tests.rs`), enquanto `"core:event:allow-listen"` e `"core:event:allow-unlisten"` ficam em `desktop-vault.json` (pois `src/app/mount.tsx` monta `AppBootstrapProvider` em ambas as edições); **(2)** `storage.sqlite` e comandos `storage_*`, `restore_*` e `vault_*recovery*` registrados somente no branch `!is_cockpit` de `lib.rs:256`; **(3)** `ipfs_list_managed_pins` usa `app.try_state::<StorageDatabase>()` com fallback transparente para `managed-pins.json` no Cockpit; **(4)** na Fase 1B, **manter `/devos/ipfs` no Cockpit** (`src/app/editions/edition.cockpit.ts:88-131`) apontando para **`CockpitIpfsView`** (100% isolada de `StorageDatabase`), base para evolução futura do **Painel Administrativo da infraestrutura ASPPIBRA** (autenticação, autorização, revogação, métricas do IPFS Cluster, capacidade, conectividade, disponibilidade e estado das pinagens). |

### 0.2 Stack, Crates e Configuração Criptográfica Exata (`Cargo.toml`)

| Camada | Base Estrutural do Storage v1 | Entregas Concluídas nas Fases 1A a 5 |
| :--- | :--- | :--- |
| **Desktop Runtime & ACL** | **Tauri `2.12.1`** (`@tauri-apps/api ^2.2.0`, `@tauri-apps/cli ^2.12.1`), `tauri-build 2.7.1`, `tauri-plugin-log 2` (`Info` em debug, `Warn` em release), **`tauri-plugin-dialog = "2"`** registrado exclusivamente no Rust (`lib.rs:146`, `DialogPort` em `shared/dialog_port.rs`, zero `dialog:*` nas capabilities, `capabilities/default.json` vazio). | **Fase 1A:** adicionar apenas `"core:event:allow-listen"` e `"core:event:allow-unlisten"` em `capabilities/desktop-vault.json` (nunca `allow-emit` nem `default`); criada `capabilities/node-storage.json` (só Node, sem comandos stub).<br>**Concluído F2:** liberado `devos-preview:` e `http://devos-preview.localhost` em `img-src`, `media-src` e `connect-src` (`csp` e `devCsp`) nas **3** configs (`tauri.conf.json`, `tauri.node.conf.json`, `tauri.cockpit.conf.json`) + CORS estrito à origem da WebView e `Cache-Control: no-store`. |
| **Backend Rust & Syscalls** | Rust `edition = "2024"`, `rust-version = "1.92"` (`rustc 1.99.0`), `tokio 1` (**com `"time"`**, `sync`, `macros`, `fs`, `io-util`, `net`), `tokio-util 0.7`, `reqwest 0.12` (`rustls-tls`, `multipart`, `stream`), `serde 1.0`, `thiserror 2.0`, `chrono 0.4`, `uuid 1` (`v4`), `dirs 6`, `open 5`, `sysinfo 0.33`, `url 2.5`, **`[target.'cfg(unix)'.dependencies] libc = "0.2"`** (`libc 0.2.190`). | **Concluído F1A:** `MonotonicAnchorPort` (integração com keyring do SO: Windows Credential Manager/DPAPI, macOS Keychain, Linux Secret Service + fallback testável).<br>**Concluído F2:** crate **`tar = "0.4"`** (TAR PAX POSIX.1-2001) para `.dvbackup`.<br>**Concluído F3:** crate **`zstd = "0.13"`** (streaming em chunks sob `GlobalMemoryBudget`) para `.dvss`.<br>**Concluído F4:** crate **`cid = "0.11"`** (normalização canônica CIDv0↔v1). |
| **Criptografia & Zeroização** | `aes-gcm 0.10.3`, `argon2 0.5`, `bip39 2.1` (`rand`, `zeroize`), `zeroize 1.8`, `sha2 0.10`, `hmac 0.12`, `ring 0.17`, `rand 0.8`, `base64 0.22`, `hex 0.4`, `bs58 0.5`. *(Nota: `VaultCrypto::encrypt_with_aead` em `encryption.rs:32` impõe teto `MAX_PLAINTEXT_BYTES = 16 MiB`.)* | **Zero novas crates criptográficas externas!**<br>**Concluído F1A:** `HMAC-SHA256` (`hmac 0.12`) sobre serialização binária canônica `0x14`.<br>**Concluído F2:** `zeroize` fixado explicitamente em toda a cadeia AES-GCM do `Cargo.toml` (ver bloco normativo abaixo) + wrapper **`ZeroizingAes256Gcm`** para `.devosenc` v1 (`AES-256-GCM-CHUNKED-BE32-V1`) e helper AEAD dedicado para `manifest.enc` (`<= 64 MiB`) e Snapshot (`<= 128 MiB`). |
| **Banco de Dados** | **`rusqlite = { version = "0.32", features = ["bundled-sqlcipher-vendored-openssl", "backup"] }`** — validado com `VACUUM INTO ?1` em `devos_vault.sqlite`, Online Backup API, `PRAGMA cipher_integrity_check` e não-regressão de `real_estate.sqlite` em `security_tests.rs`. | **Concluído F1A:** `StorageDatabase` instanciado (`storage.sqlite` SQLCipher com 18 tabelas, `1` writer serializado + `<= 2` readers WAL e `PRAGMA cache_size = -8192`). |
| **IPFS / Kubo & Evolução IPFS Cluster** | `KuboClient` loopback com `.no_proxy().redirect(Policy::none())` (`client.rs:90-94`); `DaemonManager` (`daemon.rs:367-433`); schemas Kubo `v0.43.1`. | **Empacotamento / Fase 4 (`#44`):** o **Kubo** será distribuído, instalado, configurado e atualizado automaticamente pelo instalador e pelo próprio DevOS (sem exigir instalação manual pelo usuário). **Nota arquitetural obrigatória:** na evolução da rede, o **IPFS Cluster NÃO substitui o Kubo** — é um serviço independente que coordena daemons Kubo e distingue **nós institucionais (`trusted`, administrados pela ASPPIBRA)** de **nós colaboradores dos usuários** (participação voluntária/autorizada em modo `follower` ou agente controlado pela ASPPIBRA, sem permissões administrativas sobre o Cluster). |
| **Frontend Web** | React `19.1.1`, TypeScript `6.0.2`, Vite `8.0.8`, React Router `7.9.3`, `zod 3.25.76`, `pdfjs-dist 6.5.438`, `@iconify/react 6.0.2`, `sonner 2.0.7`, `vitest 4.1.10`, `dependency-cruiser 16.10.3`. Falha de `PdfViewerLayout.tsx:330` corrigida; mocks e 6 componentes IPFS órfãos removidos. | **Concluído F1B:** taxonomia visual obrigatória de 3 selos honestos + `CockpitIpfsView` isolada em `/devos/ipfs` no Cockpit.<br>**Concluído F2:** preview unificado via `devos-preview://` (binários + textos) e `pdfjs-dist` `6.5.438` endurecido (`enableXfa: false`, `maxImageSize: 100_000_000`). |

#### Fixação Obrigatória de Features `zeroize` na Pilha AES-GCM (Fase 2)

A inspeção direta das versões presentes em `src-tauri/Cargo.lock` (`aes-gcm 0.10.3`, `aes 0.8.4`, `ghash 0.5.1`, `polyval 0.6.2`) comprova que `aes-gcm = "0.10"` com features padrão **não** ativa `aes-gcm/zeroize`, `ghash/zeroize` nem `polyval/zeroize`, e `polyval 0.6.2` (`backend/autodetect.rs`) mantém o subestado `H` em uma `union` de `ManuallyDrop` sem `impl Drop` externo. Portanto, na Fase 2, `src-tauri/Cargo.toml` **deve** fixar explicitamente:

```toml
aes-gcm = { version = "=0.10.3", features = ["aes", "alloc", "getrandom", "zeroize"] }
aes = { version = "=0.8.4", features = ["zeroize"] }
ghash = { version = "=0.5.1", features = ["zeroize"] }
polyval = { version = "=0.6.2", features = ["zeroize"] }
```

E toda cifragem/decifragem em `storage_manager` **deve** utilizar exclusivamente o wrapper **`ZeroizingAes256Gcm`** especificado na Seção 5.3.

### 0.3 Inventário Factual da Base do Storage v1 (`HEAD = 419787f`)

| Área | Arquivos Reais Verificados | Estado Factual no Código-Fonte (`419787f`) | Diretriz Normativa para as Fases 1A–5 |
| :--- | :--- | :--- | :--- |
| **Cofre, Subchaves HKDF & Backups Nativos** | `src-tauri/src/modules/vault/encryption.rs`, `commands/vault_commands.rs`, `storage/local_database.rs`, `storage/migrations.rs` | `Argon2idV2Profile1` (64 MiB, `t=3`, `p=1`, `v=0x13`), `WrappedDekEnvelope`, `KdfProfile::validate_and_decode` (`encryption.rs:125-157`), `AadDomain` (`MAGIC = *b"DEV0"`, `FORMAT_VERSION = 2u16 BE`, tags `0x01..0x07` em `encryption.rs:194-269`). `Subkeys` (`encryption.rs:278-281`): `DEVOS/{WALLETS,IDENTITY,SSI,BACKUP}/V2`. `migrations.rs` vai até a **Migração 5** (`pii_envelope`). `export_vault_backup_native` e `restore_vault_backup_native` (`vault_commands.rs:879,1043`) já operam via `DialogPort` + `tokio::task::spawn_blocking` exigindo `.devosvault` e sidecar `.manifest.json`. `local_database.rs:1674-1688` já usa `libc::O_NOFOLLOW` e `libc::ELOOP` simbólicos. | **JAMAIS** alterar os 4 rótulos HKDF existentes! Na Fase 1A: adicionar `DEVOS/STORAGE_WRAP/V2` na `DEK`, derivar `DEVOS/STORAGE_{DATA,DB,MANIFEST}/V2` da `SMK`, criar a **Migração 6 (`storage_vault_header`)** e estender `restore_vault_backup_native` com `backupPassword?: string` preservando a `SMK` ativa. Na Fase 2: adicionar `SmkRecoveryEnvelope` próprio (`0x10`). |
| **Sessão do Cofre & Concorrência** | `src-tauri/src/modules/vault/access_control.rs:300-481` | `VaultSession::lock()` fecha `admission_closed = true`, aguarda em `drain_cvar` até `active_operations == 0`, zera `state.dek = None` (`Zeroizing<[u8; 32]>`) e avança `epoch` monotônico. `lock_vault` purga `GLOBAL_CREATION_STORE`. Timer de auto-lock por inatividade de `15 min` integrado em `AppBootstrapProvider` (F1A). | Na Fase 1A: criar `StorageSession`, `StorageKeyLease` RAII por bloco de `1 MiB` e o coordenador único **`lock_all_sessions(reason)`** em 7 passos, roteando `lock_vault`, `RunEvent::Exit` e o auto-lock de 15 min de `AppBootstrapProvider` por ele. |
| **Travessia Ancestral Anti-Symlink & Anti-Hardlink** | `src-tauri/src/modules/ipfs/content.rs:344-1960`, `src-tauri/src/lib.rs:180` | **Já implementado e testado!** `register_runtime_app_data_dir` registrado no boot (`lib.rs:180`); denylist cobre `data_dir`, `data_local_dir`, `config_dir` (`devos`, `br.aspp.devos.node`, `br.aspp.devos.cockpit`), `~/.ipfs` e `$IPFS_PATH` (*case-exact* **e** *case-folded*); Linux usa `libc::syscall(libc::SYS_openat2, ...)` com `#[repr(C)] struct OpenHow` (`content.rs:1255-1308`) + fallback `openat` progressivo e `/proc/self/fd/<fd>`; macOS usa `openat` progressivo + `fcntl(F_GETPATH)`; Windows usa handles anti-reparse + `GetFinalPathNameByHandleW` + `FILE_ID_INFO` 128b; `PhysicalFileId` (`content.rs:344`) bloqueia hardlinks externos e `TokioFile::from_std` (`content.rs:1693`) elimina reabertura por caminho. | Na Fase 1A: extrair/compartilhar essas primitivas endurecidas em `src-tauri/src/shared/fs_atomic.rs` para reuso direto por `custody.rs`, `scanner.rs`, `local_backup.rs` e `stream_crypto.rs`, garantindo propagação de erro em `fsync` do diretório pai. |
| **Diálogos Nativos & Abstração de Teste** | `src-tauri/src/shared/dialog_port.rs`, `commands/{ipfs,vault,real_estate}_commands.rs` | **Já implementado e testado!** `DialogPort` (`TauriNativeDialog` em produção + `FakeDialogPort` em testes) centraliza seletores de abertura/salvamento e confirmações nativas sem expor `dialog:*` à WebView. | Reutilizar `DialogPort` em todos os comandos `*_native` das Fases 1A a 5 (`storage_import_files_native`, `storage_pick_roots_native`, `storage_export_file_native`, `storage_export_local_vault_backup_native`, `restore_from_local_backup_native`, `storage_relink_original_source_native`, `storage_relocate_blobs_native`). |
| **Comandos IPFS, `VaultSession` & UI Limpa** | `src-tauri/src/commands/ipfs_commands.rs:55-650`, `src-tauri/build.rs:37-51`, `src/modules/ipfs/**` | **Já implementado e testado!** 15 comandos registrados em `build.rs` (com `ipfs_publish_public` e `ipfs_download_public_native` substituindo `ipfs_upload_file`/`ipfs_download_file`; `validate_cid` executado antes de `dialog.confirm_warning` em `ipfs_unpin_cid_with_dialog_inner:412-460`). Mocks e os 6 componentes IPFS sem rota já removidos. | Na Fase 1B: migrar `managed-pins.json → public_publications` no Node mantendo fallback `app.try_state::<StorageDatabase>()` no Cockpit; habilitar Caminho B (`fileId`) em `ipfs_publish_public` (F1B para `PLAIN_MANAGED`, F2 para `ENCRYPTED` com dry-run GCM); adicionar trava *fail-closed* completa em `ipfs_unpin_cid` na Fase 4. |
| **Erros IPC, Logs & Preview Typst** | `src/platform/tauri/contracts/ipc-errors.ts`, `core/tauri-errors.ts`, `src-tauri/src/modules/documents/preview_store.rs` | `IpcError` sanitiza segredos (`words`, `recovery_phrase`, `password`, `token` em `ipc-errors.ts:62-71`). `DocumentPreviewStore` já possui `MonotonicClock` injetável e guards RAII. | Na Fase 1A: mapear prefixos `STORAGE_ERR_*` em `IpcError`/`TauriErrorMapper` (zero PII nos logs). Na Fase 2: reutilizar o padrão `MonotonicClock` + guards RAII em `preview_protocol.rs`. |

#### Inventário Completo e Normativo dos 15 Comandos IPFS Atuais (`src-tauri/build.rs:37-51`)

| # | Comando Registrado em `build.rs` | Exige `VaultSession` Desbloqueada? | Helper Interno / Comportamento Verificado em `419787f` |
| :--- | :--- | :--- | :--- |
| 1 | `ipfs_publish_public` | **SIM** | `ipfs_publish_public_with_dialog_inner`: Caminho A ativo (diálogo nativo + recusa `.devosvault`/`.dvbackup`/`.devosenc` + travessia ancestral + `PhysicalFileId` + confirmação de irreversibilidade + `TokioFile::from_std`). Recebe Caminho B (`fileId`) nas Fases 1B/2. |
| 2 | `ipfs_download_public_native` | **SIM** | `ipfs_download_public_native_with_dialog_inner`: diálogo salvar nativo + validação ancestral/denylist + escrita `.partial` + hash + rename atômico sem sobrescrever arquivos protegidos. |
| 3 | `ipfs_pin_cid` | **SIM** | `ipfs_pin_cid_inner`: fixa CID no Kubo local com cofre aberto. |
| 4 | `ipfs_unpin_cid` | **SIM** | `ipfs_unpin_cid_with_dialog_inner`: valida `validate_cid(trimmed_cid)?` antes do diálogo nativo, preserva `force_external_unpin` e `confirm_shared_repo_unpin`; trava *fail-closed* CIDv0↔v1 ativa contra `sync_replicas` e `remote_snapshots` (F4). |
| 5 | `ipfs_verify_cid_custody` | **SIM** | `ipfs_verify_cid_custody_inner`: verifica integridade de blocos locais do CID no Kubo. |
| 6 | `ipfs_verify_all_pins` | **SIM** | `ipfs_verify_all_pins_inner`: audita todos os pins gerenciados do repositório local. |
| 7 | `ipfs_list_managed_pins` | **SIM** | `ipfs_list_managed_pins_inner`: lista catálogo local de pins; lê `public_publications` no Node com fallback transparente para `managed-pins.json` no Cockpit (`app.try_state::<StorageRuntime>()`). |
| 8 | `ipfs_query_providers` | **SIM** | `ipfs_query_providers_inner`: dispara busca ativa de provedores de um CID na DHT externa (`/routing/findprovs`). |
| 9 | `execute_storage_proof` | **SIM** | `execute_storage_proof_inner`: comando demonstrativo legado DePIN bloqueado quando o cofre está trancado. |
| 10 | `ipfs_start_daemon` | **SIM** | `ipfs_start_daemon_inner`: inicia processo filho `ipfs daemon` gerenciado pelo DevOS. |
| 11 | `ipfs_stop_daemon` | **SIM** | `ipfs_stop_daemon_inner`: encerra processo filho `ipfs daemon` gerenciado. |
| 12 | `ipfs_restart_daemon` | **SIM** | `ipfs_restart_daemon_inner`: reinicia processo filho `ipfs daemon` gerenciado. |
| 13 | `get_ipfs_daemon_status` | **Não** *(exceção justificada)* | Telemetria passiva somente-leitura via loopback (`running`, `version`, `repo_size_bytes`, `peers_count`); não recebe parâmetros, não lê bancos/catálogo, não expõe CIDs nem nomes de arquivos e evita falsos erros no poll de 5s (`useIpfsDaemon`) durante transições assíncronas de bloqueio em `InfrastructurePage` (Node e Cockpit). |
| 14 | `ipfs_get_bandwidth_stats` | **Não** *(exceção justificada)* | Contadores agregados somente-leitura de bytes/s da interface P2P (`/stats/bw`) em loopback, sem CIDs, caminhos ou mutação de estado. |
| 15 | `ipfs_get_swarm_peers` | **Não** *(exceção justificada)* | Snapshot somente-leitura das conexões libp2p públicas do daemon (`/swarm/peers`), sem acesso ao cofre, catálogo ou filesystem (retorna lista vazia se daemon offline). |

### 0.4 Permissões Restritivas de Arquivos por Sistema Operacional

Todos os diretórios e arquivos internos de custódia (`<devos-data>/devos_vault/`, `<devos-data>/db/`, `storage.sqlite*`, `db/backups/*`, `backup-manifest.json`, `storage-header.bak.json`, `swap-journal.json`, `<devos-data>/quarantine/` e `<devos-data>/store/`) devem aplicar controle de acesso explícito do SO no momento da criação:
- **Linux e macOS (Unix):** diretórios criados com modo `0700` e arquivos sensíveis criados com `OpenOptionsExt::mode(0o600)` (estendendo o padrão já presente em `local_database.rs:212-228` a todo o `storage_manager`).
- **Windows (NTFS):** aplicar DACL explícita via Win32 (`SetNamedSecurityInfoW` / SDDL `D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;<CurrentUserSID>)`) nos diretórios `<devos-data>/devos_vault`, `<devos-data>/db`, `<devos-data>/quarantine` e `<devos-data>/store` com `PROTECTED_DACL_SECURITY_INFORMATION`, **removendo herança de grupos amplos (`Users`, `Authenticated Users`, `Everyone`)** e restringindo leitura/escrita exclusivamente ao SID do usuário proprietário e `SYSTEM`.

### 0.5 Metas Volumétricas e Governança de Qualidade (v1)

- **Escala operacional alvo da v1:** até **100.000 arquivos**, **500 GB** totais sob custódia e **20 GB por arquivo individual**, operando dentro do `GlobalMemoryBudget` rígido de `64 MiB` para buffers em trânsito (Seção 5.7).
- **Primeira entrega comercial utilizável por cliente:** fim da **Fase 2** (importar, cifrar em `.devosenc` v1, gerar Storage Recovery Key, visualizar via `devos-preview://`, exportar pacote `.dvbackup` e restaurar em máquina limpa).
- **Provedores remotos homologados na v1:** **Google Drive** (`drive.file` com OAuth 2.0 Loopback + PKCE `S256`, Fase 3) e **Armazenamento Comercial Gerenciado ASPPIBRA** (`asppibra_managed` / `ipfs_psa`, Fase 4: operado comercialmente pela ASPPIBRA usando inicialmente conta institucional Pinata **exclusivamente no backend seguro da ASPPIBRA** — clientes jamais criam conta ou inserem token do Pinata — com controle individual de clientes, cotas, consumo e disponibilidade, e camada de abstração pronta para substituir ou complementar o Pinata por **Kubo + IPFS Cluster** próprios da ASPPIBRA).
- **Checklist obrigatório de validação a cada entrega de código:**
  `pnpm check:arch` · `pnpm lint` · `pnpm ts:check` · `pnpm test` · `pnpm build:node` · `pnpm build:cockpit` · `cargo fmt --check` · `cargo check` · `cargo test` · `cargo clippy --all-targets -- -D warnings`.

---

## 1. Objetivo, Princípios Invioláveis e Taxonomia Visual Obrigatória

O objetivo do módulo é **catalogar, custodiar com criptografia autenticada local e sincronizar arquivos pessoais ou institucionais** (localmente, em volumes externos, no Google Drive e em provedores IPFS PSA) **com garantia formal contra perda silenciosa de dados**.

1. **Princípio 1 — Nada é removido da máquina sem cópia recuperável e comprovada:** toda transição destrutiva exige cópia prévia, verificação criptográfica de hash `SHA-256`, registro em journal/manifesto autenticado e confirmação de réplica antes de qualquer `unlink`.
2. **Princípio 2 — Toda sincronia remota sai cifrada com nomes opacos:** provedores de sincronia recebem apenas blobs `.devosenc` (`<object_id>.devosenc`) e snapshots `.dvss` cifrados. Publicar conteúdo aberto na rede pública IPFS é uma ação completamente separada (**"Publicar (Público)"**) com pré-validação integral, confirmação nativa explícita e aviso de irreversibilidade.
3. **Princípio 3 — Ausência de arquivo ou volume nunca dispara exclusão remota:** desconectar um HD externo (`OFFLINE_VOLUME`) ou mover/apagar um arquivo original fora do DevOS jamais gera ordem de exclusão nos provedores remotos.
4. **Princípio 4 — Zero retenção de chaves entre blocos e operações 100% cooperativas:** nenhum worker mantém `FEK`, `storage_key` ou estado `Aes256Gcm` vivo através de pontos de `.await` ou cancelamento; todo processamento ocorre em janelas de `1 MiB` sob `StorageKeyLease` RAII, garantindo drenagem limpa em `lock_all_sessions()` sem deadlock com `VaultSession::lock()`.
5. **Princípio 5 — Isolamento criptográfico `DEK` vs. `SMK` e caminhos locais não sincronizados:** a Storage Recovery Key (24 palavras BIP-39) recupera exclusivamente a `SMK` (jamais acessa carteiras ou DIDs protegidos pela `DEK`), `restore_vault_backup_native` preserva sempre a `SMK` ativa, e caminhos físicos do SO residem apenas na tabela local `local_file_sources` (jamais enviados em snapshots remotos).
6. **Princípio 6 — Taxonomia visual honesta de 3 estados na UI (proibição de falsa sensação de segurança):** arquivos em estado `PLAIN_MANAGED` **nunca** podem receber o selo `"Protegido"`. Toda listagem, card e painel de detalhes no DevOS Node deve exibir exatamente um dos 3 estados visuais canônicos:
   - **`Importado (Sem Criptografia)`** → `protection_state == 'PLAIN_MANAGED'` *(com indicação clara de que a cópia sob custódia em `store/managed/` permanece legível no disco local caso o computador seja acessado fora do app)*;
   - **`Protegido (Criptografado Local)`** → `protection_state == 'ENCRYPTED'` sem réplica remota verificada (`LOCAL_ONLY`);
   - **`Protegido & Sincronizado`** → `protection_state == 'ENCRYPTED'` com `>= 1` réplica remota `SYNCED` ou `PINNED` verificada por `ciphertext_sha256`.

---

## 2. Diagramas Completos de Arquitetura do Módulo

### 2.1 Visão Estrutural em Camadas (ASCII)

```text
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ CAMADA 1 — INTERFACE REACT (`src/modules/ipfs/presentation/` + `InfrastructurePage`)     │
│                                                                                          │
│  [DevOS Node — Storage & Custódia]                         [DevOS Cockpit — Admin]       │
│   • `IpfsView`: Cards Local/Drive/IPFS, Gráfico Real,       • `CockpitIpfsView` (F1B):   │
│     Painel Integridade, Fila de Jobs e Kit Recovery           Kubo & Pins Administrativos│
│   • `IpfsFileManagerView`: 3 Selos Honestos (Importado /      100% isolada do StorageDB  │
│     Protegido / Protegido & Sincronizado), Versões,                                      │
│     Preview `devos-preview://`, Lixeira, `.dvbackup`       [Ambas as Edições]            │
│   • Fluxo Pré-Cofre: Restaurar (`clean` | `replace_only`)   • `InfrastructurePage`       │
└───────────────────┬───────────────────────────────────────────────────┬──────────────────┘
                    │ Tauri IPC (IDs opacos + Eventos `storage://*`)    │ Protocolo Async
                    │ ACL: `desktop-vault` + `node-storage` (só Node)   │ `devos-preview://`
                    │ Diálogos nativos abrem DENTRO do Rust (`DialogPort`)│ Token 256b + no-store
                    ▼                                                   │ ( Binários + Textos )
┌───────────────────────────────────────────────────────────────────────┴──────────────────┐
│ CAMADA 2 — FRONTEND BRIDGE (`src/platform/tauri/`)                                       │
│   • `contracts/ipc-errors.ts` + `core/tauri-errors.ts` (`IpcError` + redação de segredos)│
│   • `storage/storage-bridge.ts` + `storage-contracts.ts` (`RestoreTargetPolicy`)         │
│   • `ipfs/ipfs-bridge.ts` (`publishPublic`, `downloadPublicNative`, telemetria Kubo)     │
└─────────────────────────────────────────────┬────────────────────────────────────────────┘
                                              ▼
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ CAMADA 3 — RUST CORE (`src-tauri/src/`)                                                  │
│                                                                                          │
│  ┌──────────────────────────────────────┐   ┌──────────────────────────────────────────┐ │
│  │ COMANDOS IPC (`commands/`)           │   │ SESSÃO PRÉ-COFRE (`restore_session.rs`)  │ │
│  │  • `storage_commands.rs` (!cockpit)  │   │  • Opera SEM cofre aberto (!is_cockpit)  │ │
│  │  • `ipfs_commands.rs` (12 c/ Vault   │   │  • Tokens OAuth/PSA 100% em RAM (TTL 10m)│ │
│  │    Session + 3 passivos + fallback)  │   │  • `RestoreTargetPolicy`: clean | replace│ │
│  │  • `vault_commands.rs` (+SMK/RecKey) │   └────────────────────┬─────────────────────┘ │
│  └──────────────────┬───────────────────┘                        │                       │
│                     └───────────────────────┬────────────────────┘                       │
│                                             ▼                                            │
│  ┌────────────────────────────────────────────────────────────────────────────────────┐  │
│  │ STORAGE CORE (`modules/storage_manager/` — DONO EXCLUSIVO DA CUSTÓDIA)             │  │
│  │                                                                                    │  │
│  │  [session.rs]          [scanner.rs]         [custody.rs]        [stream_crypto.rs] │  │
│  │  `lock_all_sessions`   Mesmo volume/dev,    Cópia verificada,   `ZeroizingAes256Gcm`│ │
│  │  `StorageKeyLease`     sem FIFO/symlink,    handle Win / dirfd  `.devosenc` `aad_63b`│ │
│  │  `GlobalMemoryBudget`  prof<=64, lote 500   confiável Unix      + AEAD 64/128 MiB  │  │
│  │                                                                                    │  │
│  │  [job_queue.rs + journal.rs]  [catalog_sync.rs]  [local_backup.rs]  [preview_proto]│  │
│  │  9 passos + `swap-journal`    Snapshots `.dvss`  `backup-manifest`  Tokens 256b    │  │
│  │  + `db_generation_meta`       append-only +      245B HMAC `0x14` + TTL 10m, max 8 │  │
│  │  + backoff cancelável         fencing monotônico `MonotonicAnchor`  Range 206 O(1) │  │
│  │                                                                                    │  │
│  │  [providers/endpoint_validator.rs]   [providers/google_drive.rs]   [ipfs_psa.rs]   │  │
│  │  `.no_proxy()` + `Policy::none()`    OAuth2 PKCE S256, `0x13`      Pinata PSA      │  │
│  │  HTTPS:443 + `PinnedPublicIpResolver` Access RAM / Refresh AEAD    Token AEAD `0x13`│ │
│  └──────────┬─────────────────────────────────────┬─────────────────────────┬─────────┘  │
│             │                                     │                         │            │
│  ┌──────────┴────────────────────┐   ┌────────────┴─────────────┐  ┌────────┴─────────┐  │
│  │ `shared/fs_atomic.rs` +       │   │ `modules/vault/`         │  │ `modules/ipfs/`  │  │
│  │ `shared/dialog_port.rs`       │   │  • `DEK` (Wallets/ID/SSI)│  │ (TRANSPORTE P2P) │  │
│  │  • `SYS_openat2` / `openat`   │   │  • `SMK` (256b Storage)  │  │  • `KuboClient`  │  │
│  │  • `PhysicalFileId` 128b/ino  │   │  • Domínios `0x10..0x16` │  │  • `DaemonMgr`   │  │
│  │  • `0700`/`0600` + Win DACL   │   │  • `SmkRecoveryEnvelope` │  │  • `content.rs`  │  │
│  └───────────────────────────────┘   └────────────┬─────────────┘  └──────────────────┘  │
└───────────────────────────────────────────────────┼──────────────────────────────────────┘
                                                    ▼
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ PERSISTÊNCIA LOCAL (`devos_vault.sqlite` + `storage.sqlite` SQLCipher 18 tabelas +       │
│ `backup-manifest.json` HMAC + Keyring SO `MonotonicAnchorPort` + `store/managed|enc`)    │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

### 2.2 Diagrama de Fluxos e Fronteiras (Mermaid)

```mermaid
flowchart TB
    subgraph UI["Camada 1 - Interface React"]
        OV["IpfsView: Overview + Integridade + Fila + Kit Recovery (Node)"]
        FM["IpfsFileManagerView: 3 Selos Honestos + Preview + Versoes (Node)"]
        CK_IPFS["CockpitIpfsView: Kubo Administrativo Isolado (Cockpit - Fase 1B)"]
        INF["InfrastructurePage: Telemetria Kubo (Node e Cockpit)"]
        RST_UI["Fluxo Pre-Cofre: clean | replace_storage_only (Node)"]
    end

    subgraph BRIDGE["Camada 2 - Tauri IPC, ACL e Protocolo Customizado"]
        IPC["StorageBridge e IpfsBridge (IDs Opacos + Zeroizacao de Segredos)"]
        PROTO["devos-preview://256b-token (Binarios e Textos, no-store, Range 206)"]
    end

    subgraph CORE["Camada 3 - Rust Core (Storage Core vs Infraestrutura IPFS)"]
        SESS["session.rs: lock_all_sessions (7 passos) + StorageKeyLease + GlobalMemoryBudget 64 MiB"]
        CMD["storage_commands.rs (!is_cockpit), ipfs_commands.rs (12 _inner + 3 passivos), vault_commands.rs"]
        RSESS["restore_session.rs (pre-cofre, credenciais 100% em RAM)"]

        subgraph SM["modules/storage_manager/ (Dono Exclusivo da Custodia)"]
            SCAN["scanner.rs (mesmo volume, sem FIFO/symlink, prof <= 64)"]
            CUST["custody.rs (dedup BEGIN IMMEDIATE + handle Win / dirfd confiavel Unix)"]
            CRYP["stream_crypto.rs (ZeroizingAes256Gcm + .devosenc v1 aad_63b)"]
            PREV["preview_protocol.rs (tokens 256b, TTL 10m, max 8, revogacao no lock)"]
            JOBS["job_queue.rs + journal.rs (9 passos + swap-journal.json)"]
            CSYNC["catalog_sync.rs (Snapshots .dvss append-only + fencing monotonico)"]
            LBAK["local_backup.rs (backup-manifest.json 245B HMAC 0x14 + MonotonicAnchorPort)"]
            EVAL["providers/endpoint_validator.rs (.no_proxy + HTTPS:443 + PinnedPublicIpResolver)"]
        end

        FS["shared/fs_atomic.rs + dialog_port.rs (SYS_openat2, PhysicalFileId, DACL/0600)"]
        VAULT["modules/vault/ (DEK isolada vs SMK + storage_vault_header)"]
        IPFSMOD["modules/ipfs/ (KuboClient .no_proxy + DaemonManager + Publicacao Publica)"]
    end

    subgraph LOCAL["Camada 4A - Persistencia Local e Ancora SO"]
        LDB[("devos_vault.sqlite (DEK + storage_vault_header)")]
        SDB[("storage.sqlite (SQLCipher: 18 tabelas c/ db_generation_meta e gc_tombstones)")]
        BMAN[("db/backups/backup-manifest.json (HMAC-SHA256)")]
        KEYR[("Keyring do SO (MonotonicAnchorPort)")]
        BLOBS[("store/managed e store/encrypted (.devosenc v1)")]
    end

    subgraph REMOTE["Camada 4B - Provedores Remotos Cifrados"]
        GDRIVE["Google Drive API (OAuth2 PKCE S256 + snapshot-seq-id.dvss)"]
        IPFS_PSA["IPFS PSA Pinata (HTTPS Allowlist + Kubo/Gateway validado)"]
    end

    OV & FM & CK_IPFS & INF --> IPC
    FM -.-> PROTO
    RST_UI --> IPC
    IPC --> CMD & RSESS
    CMD --> SESS
    PROTO --> PREV --> SESS
    SESS --> VAULT
    CMD --> SCAN & CUST & CRYP & PREV & JOBS & CSYNC & LBAK & IPFSMOD
    RSESS --> CSYNC & LBAK & EVAL & VAULT
    CSYNC --> EVAL --> GDRIVE & IPFS_PSA
    IPFS_PSA <--> IPFSMOD
    CUST & CRYP & LBAK & SCAN & IPFSMOD --> FS
    VAULT --> LDB
    SCAN & CUST & JOBS & CSYNC & LBAK --> SDB
    LBAK --> BMAN & KEYR
    CUST & CRYP & LBAK --> BLOBS
```

---

## 3. Mapa Real e Completo de Arquivos do Módulo (`HEAD = 419787f`)

Todos os arquivos abaixo existem hoje no repositório e estão cobertos por testes automatizados e CI (`ubuntu-latest` + `windows-latest`).

### 3.1 Frontend (`src/`)

| Caminho do Arquivo | Responsabilidade Real |
| :--- | :--- |
| `src/app/bootstrap/app-bootstrap-provider.tsx` | Coordena inicialização do app (Node e Cockpit), timer de auto-lock por inatividade (`15 min`) e escuta de `storage://vault-locked`. |
| `src/app/editions/edition.cockpit.ts` | Define rotas exclusivas do Cockpit: mantém `/devos/infrastructure` (`InfrastructurePage`) e mapeia `/devos/ipfs` para `CockpitIpfsView` (sem `StorageDatabase`). |
| `src/pages/devos/infrastructure-page.tsx` | Página de infraestrutura e telemetria Kubo compartilhada entre Node e Cockpit (100% independente do `Storage Core`). |
| `src/shared/components/pdf-viewer/PdfViewerLayout.tsx` | Visualizador PDF endurecido (`pdfjs-dist` `6.5.438`, `enableXfa: false`, `maxImageSize: 100_000_000`). |
| `src/platform/tauri/contracts/ipc-errors.ts` | Tipos `IpcError`/`IpcErrorCode` com redação automática de segredos (`words`, `password`, `token`, `recovery_phrase`). |
| `src/platform/tauri/core/tauri-errors.ts` | `TauriErrorMapper`: classifica e traduz todos os códigos `STORAGE_ERR_*`, `OFFLINE_VOLUME`, `ROTATION_SYNC_PENDING` etc. em mensagens claras sem PII. |
| `src/platform/tauri/vault/vault-bridge.ts` | Bridge nativa do cofre; inclui `backupPassword?: string` em `restoreVaultBackupNative` e os 5 comandos `vault_*recovery*` da Recovery Key. |
| `src/platform/tauri/ipfs/ipfs-bridge.ts` & `contracts/ipfs-contracts.ts` | Bridge e contratos dos 15 comandos IPFS (`publishPublic`, `downloadPublicNative`, `unpinCid`, telemetria loopback). |
| `src/platform/tauri/storage/contracts/storage-contracts.ts` | Contratos TypeScript de todos os tipos do Storage v1 (`RestoreTargetPolicy`, `VolumeInfo`, `StoragePreviewDescriptor` sem `textContent`, eventos `storage://*`). |
| `src/platform/tauri/storage/storage-bridge.ts` | Bridge IPC tipada expondo os **55 comandos reais** do Storage v1 e os 4 assinantes de eventos `storage://*` (zero stubs). |
| `src/modules/ipfs/index.ts` | Barrel público do módulo `ipfs` (reexporta views, hooks e componentes ativos). |
| `src/modules/ipfs/hooks/use-ipfs-daemon.ts` | Polling e controle do daemon Kubo local (telemetria passiva `get_ipfs_daemon_status`). |
| `src/modules/ipfs/hooks/use-ipfs-bandwidth.ts` | Coleta estatísticas reais de largura de banda P2P (`ipfs_get_bandwidth_stats`). |
| `src/modules/ipfs/hooks/use-ipfs-swarm-peers.ts` | Coleta snapshot real de peers libp2p conectados (`ipfs_get_swarm_peers`). |
| `src/modules/ipfs/hooks/use-ipfs-storage.ts` | Operações públicas no IPFS (`publishPublic`, `downloadPublicNative`, `unpinCid` preservando travas de segurança). |
| `src/modules/ipfs/hooks/use-host-telemetry.ts` | Telemetria de host (`get_host_telemetry`) usada em painéis de infraestrutura. |
| `src/modules/ipfs/hooks/use-storage-catalog.ts` | Hook reativo do catálogo local SQLCipher (overview, série de atividade, pastas, arquivos paginados, versões, publicações). |
| `src/modules/ipfs/hooks/use-storage-jobs.ts` | Hook reativo da fila cooperativa de jobs, pausa/retomada, alertas `storage://provider-alert` e verificação de integridade. |
| `src/modules/ipfs/hooks/use-storage-restore.ts` | Fluxo efêmero de restauração local (`.dvbackup`) e remota (Google Drive / ASPPIBRA) com `wipeWordsArray` imediato e limpeza em `onVaultLocked`. |
| `src/modules/ipfs/presentation/components/custody-status-badge.tsx` | Taxonomia visual obrigatória dos **3 selos honestos** (`Importado (Sem Criptografia)`, `Protegido (Criptografado Local)`, `Protegido & Sincronizado`). |
| `src/modules/ipfs/presentation/components/ipfs-storage-providers.tsx` | Cards de Armazenamento Local, Google Drive e `ASPPIBRA Gerenciado / IPFS` exibindo status real + cota (zero campo de token Pinata). |
| `src/modules/ipfs/presentation/components/ipfs-data-activity-card.tsx` | Gráfico de atividade baseado nas séries reais de `storage_get_activity_series`. |
| `src/modules/ipfs/presentation/components/ipfs-storage-overview-card.tsx` | Card de resumo real por categoria, bytes catalogados e contagem sem criptografia. |
| `src/modules/ipfs/presentation/components/ipfs-bandwidth-chart.tsx` | Gráfico de banda P2P do Kubo (dados reais de `ipfs_get_bandwidth_stats`). |
| `src/modules/ipfs/presentation/components/ipfs-swarm-peers-panel.tsx` | Painel de peers libp2p reais do enxame IPFS. |
| `src/modules/ipfs/presentation/components/ipfs-pinning-readiness-section.tsx` | Painel honesto de prontidão de pinning/rede Kubo. |
| `src/modules/ipfs/presentation/components/local-storage-catalog-panel.tsx` | Painel de gerenciamento do catálogo SQLCipher (pastas, arquivos, versões, cifragem, preview `devos-preview://`, lixeira, exportação, remoção de original). |
| `src/modules/ipfs/presentation/components/storage-recovery-dialog.tsx` | Diálogo do Kit Recovery (24 palavras), exportação/restore `.dvbackup` e restauração remota Google Drive / ASPPIBRA. |
| `src/modules/ipfs/presentation/components/storage-volumes-panel.tsx` | Painel de volumes internos/externos (`Online` / `Volume Offline`, `Limite FAT32 (4 GB)`, botões **Reescanear volumes** e **Realocar blobs...**). |
| `src/modules/ipfs/presentation/views/ipfs-view.tsx` | View principal de **Armazenamento & Custódia** no DevOS Node (cards, banners de conflito/rotação/`OFFLINE_VOLUME`, `StorageVolumesPanel` e fila de jobs). |
| `src/modules/ipfs/presentation/views/ipfs-file-manager-view.tsx` | Gerenciador completo de arquivos do DevOS Node integrado ao catálogo real e publicações públicas IPFS. |
| `src/modules/ipfs/presentation/views/cockpit-ipfs-view.tsx` | View administrativa **100% isolada** do DevOS Cockpit em `/devos/ipfs` (sem `storage-bridge.ts`, sem `StorageDatabase`). |
| `src/test/storage-phase1a.spec.tsx` | Testes frontend da Fase 1A (`StorageBridge` 15 comandos, eventos `storage://*`, `TauriErrorMapper`). |
| `src/test/storage-module.spec.tsx` | Testes frontend consolidados Fases 1B–5 (3 selos, 55 comandos, `use-storage-restore` sem `localStorage`, ASPPIBRA sem Pinata, `StorageVolumesPanel`, isolamento `CockpitIpfsView`). |

### 3.2 Backend Rust (`src-tauri/`), Capabilities e CI (`.github/`)

| Caminho do Arquivo | Responsabilidade Real |
| :--- | :--- |
| `.github/workflows/ci.yml` | Pipeline CI `[ubuntu-latest, windows-latest]` (Node 22, pnpm 10, Strawberry Perl + NASM): `check:arch`, `lint`, `ts:check`, `test`, `build:node`, `build:cockpit`, `cargo fmt --check`, `cargo check`, `cargo test --verbose` e `cargo clippy --all-targets -- -D warnings`. |
| `src-tauri/Cargo.toml` | Dependências fixadas: `libc = "0.2"` (Unix), `tauri-plugin-dialog = "2"`, `rusqlite = "0.32"` (`bundled-sqlcipher-vendored-openssl`, `backup`), `aes-gcm = "=0.10.3"`/`aes = "=0.8.4"`/`ghash = "=0.5.1"`/`polyval = "=0.6.2"` com `zeroize`, `tar = "0.4"`, `zstd = "0.13"`, `cid = "0.11"`. |
| `src-tauri/build.rs` | Declaração canônica de todos os comandos IPC para geração automática das permissões TOML em `src-tauri/permissions/autogenerated/`. |
| `src-tauri/capabilities/default.json` | Capability vazia (Zero Privilégio — sem `dialog:*` nem `core:event:allow-emit`). |
| `src-tauri/capabilities/desktop-vault.json` | Comandos do cofre/carteiras/documentos + 15 comandos IPFS + `core:event:allow-listen`/`allow-unlisten` (Node e Cockpit). |
| `src-tauri/capabilities/cockpit-real-estate.json` | Comandos imobiliários exclusivos do DevOS Cockpit (incluindo `select_spreadsheet_file`). |
| `src-tauri/capabilities/node-storage.json` | Capability exclusiva do **DevOS Node** listando exatamente as **55 permissões reais** do Storage v1 (excluída de `tauri.cockpit.conf.json`). |
| `src-tauri/permissions/autogenerated/*.toml` | Permissões `allow-*`/`deny-*` geradas automaticamente pelo `tauri-build` em paridade 1:1 com `build.rs` (incluindo os 55 arquivos do Storage v1). |
| `src-tauri/tauri.conf.json`, `tauri.node.conf.json`, `tauri.cockpit.conf.json` | Configs Tauri das edições: `node-storage` apenas em `tauri.conf.json` e `tauri.node.conf.json`; CSP liberando `devos-preview:` nas 3 configs. |
| `src-tauri/src/lib.rs` | Bootstrap Tauri: registra `tauri_plugin_dialog`, `register_runtime_app_data_dir` no boot, protocolo `devos-preview://` e `StorageRuntime` exclusivamente no branch `!is_cockpit`, e `lock_all_sessions()` no `RunEvent::Exit`. |
| `src-tauri/src/shared/mod.rs` | Exporta os módulos utilitários compartilhados (`dialog_port`, `fs_atomic`). |
| `src-tauri/src/shared/dialog_port.rs` | `DialogPort`, `TauriNativeDialog` (seletores/confirmações nativos sem `dialog:*` na WebView) e `FakeDialogPort` para testes herméticos. |
| `src-tauri/src/shared/fs_atomic.rs` | Primitivas de escrita atômica (`temp` + `fsync` + `atomic_rename_noreplace` + `sync_parent_directory`), permissões `0700`/`0600` Unix e DACL protegida Windows. |
| `src-tauri/src/storage/mod.rs` | Exporta os gerenciadores de banco de dados do aplicativo. |
| `src-tauri/src/storage/local_database.rs` | Banco `devos_vault.sqlite` (carteiras/DIDs sob `DEK`, `storage_vault_header`, espelho `storage-header.bak.json`, `libc::O_NOFOLLOW` simbólico). |
| `src-tauri/src/storage/migrations.rs` | Migrações 1 a 6 de `devos_vault.sqlite` (incluindo Migração 6: `storage_vault_header`). |
| `src-tauri/src/storage/real_estate_database.rs` & `real_estate_migrations.rs` | Banco `real_estate.sqlite` não cifrado exclusivo do DevOS Cockpit (verificado sem regressão sob SQLCipher). |
| `src-tauri/src/storage/storage_database.rs` | Pool controlado SQLCipher para `storage.sqlite` (`1` writer + `<= 2` readers WAL, `PRAGMA cache_size = -8192`, 3 pragmas de integridade). |
| `src-tauri/src/storage/storage_migrations.rs` | DDL completo das **18 tabelas** SQLCipher (`16` domínio + `db_generation_meta` + `gc_tombstones`) + pré-seed `volumes('internal')` e `provider_configs`. |
| `src-tauri/src/commands/vault_commands.rs` | Comandos do cofre, backups `.devosvault` em `spawn_blocking` (preservação da `SMK` + `backupPassword?`), roteamento `lock_vault → lock_all_sessions` e os 5 comandos `vault_*recovery*`. |
| `src-tauri/src/commands/ipfs_commands.rs` | 15 comandos IPFS (12 sob `VaultSession`, 3 passivos), Caminho B `PLAIN_MANAGED`/`ENCRYPTED` e trava *fail-closed* CIDv0↔v1 em `ipfs_unpin_cid`. |
| `src-tauri/src/commands/real_estate_commands.rs` | Comandos do cadastro imobiliário Cockpit (incluindo `select_spreadsheet_file` via `DialogPort`). |
| `src-tauri/src/commands/storage_commands.rs` | Handlers IPC reais dos comandos `storage_*` e `restore_*` (registrados somente no branch Node `!is_cockpit`). |
| `src-tauri/src/modules/ipfs/content.rs` | Travessia ancestral segura (`SYS_openat2` / `openat` / `F_GETPATH` / Win32 handles), denylist *case-exact*/*case-folded*, `PhysicalFileId` e `TokioFile::from_std`. |
| `src-tauri/src/modules/ipfs/daemon.rs` | Ciclo de vida do Kubo, prioridade de binário gerenciado e validação em runtime `MIN_KUBO_VERSION = (0, 43, 0)`. |
| `src-tauri/src/modules/storage_manager/mod.rs` | `StorageRuntime`: orquestrador central de sessão, catálogo, backups, cifragem, recovery, sincronia multi-provedor, conflitos, rotação e volumes. |
| `src-tauri/src/modules/storage_manager/models.rs` | Todos os DTOs IPC serializados em `camelCase`, `StorageEventSink` (`TauriStorageEventSink` / `RecordingStorageEventSink`) e constantes de eventos. |
| `src-tauri/src/modules/storage_manager/session.rs` | `StorageSession`, `StorageKeyLease` RAII, `lock_all_sessions()` em 7 passos e `GlobalMemoryBudget` (`1024 × 64 KiB = 64 MiB`). |
| `src-tauri/src/modules/storage_manager/custody.rs` | Importação verificada, deduplicação `BEGIN IMMEDIATE`, CRUD de pastas/arquivos/favoritos/versões, lixeira 2 estágios e auditoria local ignorando volumes offline. |
| `src-tauri/src/modules/storage_manager/scanner.rs` | Scanner endurecido (`same-device`, anti-symlink/reparse/FIFO/placeholder, profundidade `<= 64`, lotes `500`, nomes reservados Windows) e auto-reparo. |
| `src-tauri/src/modules/storage_manager/stream_crypto.rs` | `ZeroizingAes256Gcm` (limpeza volátil `*mut u8` sem UB), formato `.devosenc` v1 (`aad_63b`), dry-run GCM e AEAD para payloads grandes (`64/128 MiB`). |
| `src-tauri/src/modules/storage_manager/recovery.rs` | `SmkRecoveryEnvelope` (domínio `0x10`, BIP-39 24 palavras) e `PendingRecoveryStore` efêmero em RAM (`TTL = 5 min`, `ZeroizeOnDrop`). |
| `src-tauri/src/modules/storage_manager/local_backup.rs` | Online Backup SQLCipher (`auto`/`pre_adopt`/`pre_restore`), `backup-manifest.json` (`245B` HMAC `0x14`) e `MonotonicAnchorPort`. |
| `src-tauri/src/modules/storage_manager/dvbackup.rs` | Exportação e restauração de pacote portátil `.dvbackup` (TAR PAX, domínio `0x16`, validação estrita de paths/tipos, `UNLINKED_RESTORED`). |
| `src-tauri/src/modules/storage_manager/journal.rs` | Protocolo transacional de 9 passos (`operation_journal` + `swap-journal.json` + validação de `db_generation_meta` em `COMMITTING_SWAP`). |
| `src-tauri/src/modules/storage_manager/job_queue.rs` | Fila cooperativa Tokio (`IMPORT_FILES`, `IMPORT_NEW_VERSION`, `VERIFY_INTEGRITY_LOCAL`, `ENCRYPT_ITEMS`, `RELOCATE_BLOBS`) com backoff e cancelamento limpo. |
| `src-tauri/src/modules/storage_manager/preview_protocol.rs` | Servidor assíncrono `devos-preview://` (tokens 256b, `TTL 10m`, LRU `8`, `Range 206` $O(1)$, texto `<= 2 MiB`, guarda *image bombs*, bloqueio `.html`/`.svg`). |
| `src-tauri/src/modules/storage_manager/catalog_sync.rs` | Snapshots `.dvss` v1 (`0x15`) em streaming `zstd` (anti-*zip bomb* `256 MiB`), *Single-Writer* fencing `(writer_lease_epoch, snapshot_seq)` e reconciliação. |
| `src-tauri/src/modules/storage_manager/restore_session.rs` | Sessões pré-cofre 100% em RAM (`TTL 10m`, `ZeroizeOnDrop`) para restauração remota via Google Drive ou ASPPIBRA Managed. |
| `src-tauri/src/modules/storage_manager/original_source.rs` | Remoção segura de arquivo original (handle Windows / `dirfd` Unix `st_uid == geteuid() && (st_mode & 0o022) == 0`), quarentena com hash e re-vínculo. |
| `src-tauri/src/modules/storage_manager/volumes.rs` | Volumes externos apenas para blobs (`ONLINE` ↔ `OFFLINE_VOLUME`, `0` exclusões em `pending_deletions`, trava FAT32 `4_294_967_295` B, realocação retomável). |
| `src-tauri/src/modules/storage_manager/providers/mod.rs` | Trait `StorageProviderPort` e enum `StorageProviderKind` (`GoogleDrive`, `AsppibraManaged`, `IpfsPsa`). |
| `src-tauri/src/modules/storage_manager/providers/endpoint_validator.rs` | `ProviderEndpointValidator` anti-SSRF (`.no_proxy()`, `Policy::none()`, `HTTPS:443`, `PinnedPublicIpResolver`, allowlists compiladas). |
| `src-tauri/src/modules/storage_manager/providers/google_drive.rs` | Conector Google Drive (`drive.file`, OAuth2 Loopback + PKCE `S256`, `DEVOS_GOOGLE_DRIVE_CLIENT_ID`, selagem `0x13`). |
| `src-tauri/src/modules/storage_manager/providers/asppibra_provider.rs` | Conector comercial gerenciado ASPPIBRA (`DEVOS_ASPPIBRA_STORAGE_API_URL`, selagem `0x13`, zero segredos Pinata, gateway sem `Authorization: Bearer`). |
| `src-tauri/src/tests/security_tests.rs` | Regressão SQLCipher, ausência de `dialog:*`/comandos legados, paridade 1:1 dos **55 comandos**, isolamento Cockpit e varredura anti-segredos Pinata. |
| `src-tauri/src/tests/ipfs_integration_tests.rs` | Suíte completa de segurança/protocolo IPFS (`SYS_openat2`, `PhysicalFileId`, denylist, `VaultSession` nos 12 comandos, schemas Kubo `v0.43.1`). |
| `src-tauri/src/tests/storage_phase1a_tests.rs` | Testes da Fase 1A (vetor HMAC `245B`, swap 9 passos, dedup concorrente, `lock_all_sessions`, `GlobalMemoryBudget`, preservação da `SMK`). |
| `src-tauri/src/tests/storage_phase1b_tests.rs` | Testes da Fase 1B (scanner endurecido, nomes reservados Windows, auto-reparo, migração `managed-pins.json`, Caminho B `PLAIN_MANAGED`). |
| `src-tauri/src/tests/storage_phase2_tests.rs` | Testes da Fase 2 (`ZeroizingAes256Gcm`, vetor `.devosenc` `aad_63b`, `SmkRecoveryEnvelope`, `.dvbackup`, `devos-preview://`, dry-run GCM pré-HTTP). |
| `src-tauri/src/tests/storage_phase3_tests.rs` | Testes da Fase 3 (`ProviderEndpointValidator`, `.no_proxy()`, Google Drive PKCE `0x13`, `.dvss` *zip bomb*, conflito *Single-Writer*, `dirfd` Unix `0o775`/`0o777`). |
| `src-tauri/src/tests/storage_phase4_tests.rs` | Testes da Fase 4 (`asppibra_managed`, gateway sem `Authorization`, restore off-host, trava CIDv0↔v1, rotação parcial `pending_providers`, semver Kubo `>= 0.43.0`). |
| `src-tauri/src/tests/storage_phase5_tests.rs` | Testes da Fase 5 (desconexão abrupta `OFFLINE_VOLUME` sem `pending_deletions`, trava FAT32 `4 GiB - 1`, realocação retomável via `FakeDialogPort`). |

---

## 4. Modelo de Ameaças Completo e Limites Residuais Honestos

A especificação proíbe declarar garantias absolutas onde o sistema operacional, o protocolo POSIX ou APIs de terceiros impõem limites físicos. A tabela abaixo define exatamente o que é mitigado por engenharia e qual é o limite residual real:

| Ameaça | Mitigação Normativa na Arquitetura v3.2 | Limite Residual Honesto Declarado |
| :--- | :--- | :--- |
| **1. Publicação acidental ou maliciosa de bancos internos (`devos_vault.sqlite*`, `real_estate.sqlite*`, `storage.sqlite*`) ou chaves P2P (`~/.ipfs/config`) via caminho direto, symlink intermediário, *hardlink* ou TOCTOU** | *(Já ativo desde a Etapa 0/Saneamento)* Denylist (*case-exact* **OU** *case-folded*, *fail-closed*) registrada no boot (`lib.rs:180`); travessia de toda a cadeia ancestral via `libc::syscall(libc::SYS_openat2, ...)` (`RESOLVE_NO_SYMLINKS \| RESOLVE_NO_MAGICLINKS`) + fallback `openat` progressivo no Linux, `openat` + `fcntl(F_GETPATH)` no macOS e handles anti-reparse + `GetFinalPathNameByHandleW` no Windows; checagem de `PhysicalFileId` (`(dev, ino)` / `FILE_ID_INFO` 128b) no descritor aberto; `TokioFile::from_std` sem reabrir por caminho; bloqueio de `.devosvault`, `.dvbackup` e `.devosenc`; `VaultSession` nos 12 comandos ativos. | Se o próprio usuário exportar um backup externo para uma pasta comum, renomear manualmente sua extensão para fora de `.devosvault`/`.dvbackup`/`.devosenc` e confirmar explicitamente o modal nativo de publicação irreversível, o novo arquivo possui outro inode e será publicado (embora seu conteúdo interno continue cifrado). |
| **2. Resíduo em RAM de *round keys* AES ou subestado `H` de `Polyval`/`GHash` em `aes-gcm 0.10.3`** | Fixação explícita da feature `zeroize` em `aes-gcm = "=0.10.3"`, `aes = "=0.8.4"`, `ghash = "=0.5.1"` e `polyval = "=0.6.2"` + wrapper obrigatório **`ZeroizingAes256Gcm`** em `Box<MaybeUninit<Aes256Gcm>>`, que no `Drop` executa `drop_in_place` seguido de loop direto de `core::ptr::write_volatile` byte a byte sobre o ponteiro bruto `*mut u8` (`size_of::<Aes256Gcm>()`) + `compiler_fence(SeqCst)` ao fim de cada bloco de `1 MiB`, validado por `assert_zeroize_on_drop` e teste de leitura volátil. | Durante os microssegundos/milissegundos de execução de `1` bloco de `1 MiB` na CPU, valores intermediários transitam pelos registradores de hardware (AES-NI / ARMv8 Crypto); malware ativo com privilégio de leitura de memória do mesmo usuário enquanto o cofre está aberto está fora do escopo de proteção puramente em software. |
| **3. Uso de material criptográfico após logout/auto-lock ou deadlock entre workers e `VaultSession::lock()`** | Coordenador único `lock_all_sessions(reason)` em 7 passos + `StorageKeyLease` RAII adquirido apenas durante `1` bloco de `1 MiB` (sem segurar lease através de `.await`); zeroização de chaves em `StorageSession` só ocorre após `admission_closed = true`, `active_leases == 0` e fechamento das conexões SQLCipher. | Uma syscall `fsync` já despachada em disco lento/USB termina no kernel antes de a thread `spawn_blocking` encerrar (sem bloquear o reator Tokio nem permitir aquisição de novos leases). |
| **4. Adulteração local do `backup-manifest.json` vs. *rollback* coordenado de `$DATA_DIR` ou de imagem completa de disco/VM** | `HMAC-SHA256` (`storage_manifest_key`) sobre serialização binária canônica `0x14` (`245 bytes` no vetor base) + regex estrita em `fileName` + **2 âncoras independentes de detecção** (`MonotonicAnchorPort` no keyring do SO + `min_local_manifest_seq` nos Snapshots remotos) + **1 salvaguarda não-destrutiva contra perda de dados** (`gc_tombstones`, que impede apagar blobs `.devosenc` desconhecidos de `store/`). | Ver Matriz Formal de 4 Cenários na Seção 7.3: uma restauração integral de imagem de disco/VM reverte também o keyring local do SO e só é **detectada** ao conectar a um provedor remoto íntegro; enquanto offline (ou sob replay remoto coordenado do mesmo ponto), o rollback não é detectado, mas `gc_tombstones` preserva os blobs extras em `store/`. |
| **5. Corrida de escrita concorrente entre 2 computadores (*Single-Writer*)** | Snapshots remotos **estritamente imutáveis (*append-only*)** (`snapshot-<seq>-<id>.dvss` no Google Drive; novo CID pinado no Pinata) + fencing monotônico independente de relógio `(writer_lease_epoch, snapshot_seq)` + detecção otimista de múltiplos heads nas sincronizações seguintes, suspendendo imediatamente `pending_deletions` e poda de snapshots até reconciliação explícita (`adopt_remote` ou `publish_local`). | **Não existe exclusividade mútua distribuída (lock global prévio):** nem Pinata PSA nem Google Drive (sem serviço coordenador externo) impedem que dois computadores online publiquem simultaneamente seus respectivos objetos `seq = N + 1`; a garantia real é **ausência total de sobrescrita silenciosa de snapshots anteriores** e suspensão automática de exclusões ao observar divergência. |
| **6. Corrida TOCTOU na exclusão do arquivo original (`storage_remove_original_source`) e exclusão de homônimo em outro PC** | Caminhos locais isolados em `local_file_sources` (não sincronizada; itens restaurados em outra máquina ficam `UNLINKED_RESTORED`). **Windows:** exclusão vinculada diretamente ao handle aberto (`SetFileInformationByHandle` com `FileDispositionInfoEx`). **Unix:** pré-validação estrita de confiança do diretório pai (`st_uid == geteuid()` **E** `(st_mode & 0o022) == 0`, recusando diretórios graváveis por grupo ou outros com `STORAGE_ERR_UNTRUSTED_PARENT_DIR`) + `openat` + cópia para quarentena fora de pastas de nuvem + hash + `fstatat(AT_SYMLINK_NOFOLLOW)` + `unlinkat`. | **No Unix POSIX não existe syscall `funlink(fd)`:** permanece uma micro-janela residual entre `fstatat` e `unlinkat` exclusivamente contra outro processo rodando sob o **mesmo `uid`** do próprio usuário na máquina local. Se o usuário confirmar remoção em pasta sincronizada com OneDrive/Dropbox, o `unlink` final propagará a exclusão naquela nuvem conforme alertado. |
| **7. SSRF, DNS rebinding ou desvio por proxy ambiental (`HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`) em provedores/gateways** | `ProviderEndpointValidator` constrói todos os clientes `reqwest` com **`.no_proxy()`** + `.redirect(Policy::none())` + `https://` porta `443` + allowlist PSA (`api.pinata.cloud` na v1) + `PinnedPublicIpResolver` bloqueando todas as faixas privadas/loopback/link-local/CGNAT/ULA/metadata/IPv4-mapped e fixando o IP validado no socket. | Ambientes corporativos que bloqueiam saída HTTPS direta na porta `443` e exigem proxy HTTPS explícito não são suportados na v1. Gateways IPFS públicos HTTPS válidos observam o CID buscado e o IP do cliente quando usados como fallback ao Kubo local. |
| **8. Falha parcial de rede durante `ipfs_publish_public` de arquivo `ENCRYPTED` (Caminho B)** | **Pré-validação local 100% (*dry-run* GCM)** de todos os blocos e `plaintext_sha256` **antes** de abrir conexão com o Kubo; envio a `/api/v0/add?pin=false` decifrando em RAM sem arquivo temporário em disco; `pin_add` e gravação em `public_publications` só após confirmação final; `/api/v0/repo/gc` *best-effort* se falhar em repositório Kubo exclusivo do DevOS. | Em um daemon Kubo **externo/compartilhado** instalado pelo usuário, se a conexão cair no meio do envio multipart `/add?pin=false`, os blocos UnixFS parciais já recebidos permanecem não-pinados no datastore local até o próximo GC periódico do próprio Kubo. |
| **9. Exposição das 24 palavras da Storage Recovery Key ou de previews na WebView, metadados remotos e rotação v1** | Binários e textos servidos exclusivamente por `devos-preview://<256b-token>` (`no-store`, revogados no lock, zero `textContent` em IPC); 24 palavras em sessão RAM de `5 min` (`Zeroizing`, zero Context/`localStorage`/logs); selo obrigatório `Importado (Sem Criptografia)` para `PLAIN_MANAGED`. | Durante exibição ativa das 24 palavras ou de um preview aberto, o conteúdo visível transita pelo DOM/memória da WebView; provedores remotos observam tamanho aproximado dos blobs e timestamps HTTP; rotacionar a Recovery Key na v1 re-embrulha a `SMK` atual nos novos snapshots mas **não revoga** quem já possua a chave antiga + cópia de um snapshot antigo (rotação completa de `SMK` + re-wrap de `FEKs` é evolução v2); `unpin` no IPFS não apaga cópias já replicadas por terceiros; exclusão lógica não sanitiza wear-leveling físico de SSD. |

---

## 5. Especificação Criptográfica Completa, Sessões RAII e Orçamento de Memória

### 5.1 Hierarquia de Chaves Isolada (`DEK` vs. `SMK`)

Os 4 rótulos HKDF já existentes da `DEK` em `src-tauri/src/modules/vault/encryption.rs:278-281` permanecem **100% inalterados**. A `DEK` ganha apenas uma 5ª subchave dedicada a embrulhar localmente a `SMK`, enquanto todo o módulo de Armazenamento deriva suas chaves exclusivamente da `SMK`:

```text
Senha Mestre ──Argon2idV2Profile1 (64 MiB, t=3, p=1)──▶ KEK_pwd ──AES-256-GCM (WrappedDekEnvelope)──▶ DEK (256 bits, RAM)
                                                                                                        │
   ┌── HKDF-SHA256(salt = 0^32, info = "DEVOS/WALLETS/V2")      ──▶ wallets_key           (EXISTENTE — INALTERADA)
   ├── HKDF-SHA256(salt = 0^32, info = "DEVOS/IDENTITY/V2")     ──▶ identity_key          (EXISTENTE — INALTERADA)
   ├── HKDF-SHA256(salt = 0^32, info = "DEVOS/SSI/V2")          ──▶ ssi_key               (EXISTENTE — INALTERADA)
   ├── HKDF-SHA256(salt = 0^32, info = "DEVOS/BACKUP/V2")       ──▶ backup_key            (EXISTENTE — INALTERADA)
   └── HKDF-SHA256(salt = 0^32, info = "DEVOS/STORAGE_WRAP/V2") ──▶ storage_wrap_key ──AES-256-GCM (AAD 0x12)──▶ SMK (256b CSPRNG)
                                                                                                                   ▲
Storage Recovery Key (24 palavras BIP-39 Inglês → entropia bruta 32B)                                              │
   └── HKDF-SHA256(salt = recovery_salt_32b, info = "DEVOS/STORAGE_RECOVERY_KEK/V1") ──▶ KEK_rec ──(AAD 0x10)──────┘
                                                                                         (SmkRecoveryEnvelope)
                                                                                                                   │
   ┌── HKDF-SHA256(salt = 0^32, info = "DEVOS/STORAGE_DATA/V2")     ──▶ storage_key          (FEKs 0x11, Creds 0x13, .dvss 0x15, .dvbackup 0x16)
   ├── HKDF-SHA256(salt = 0^32, info = "DEVOS/STORAGE_DB/V2")       ──▶ storage_db_key       (SQLCipher PRAGMA key de storage.sqlite)
   └── HKDF-SHA256(salt = 0^32, info = "DEVOS/STORAGE_MANIFEST/V2") ──▶ storage_manifest_key (HMAC-SHA256 0x14 de backup-manifest.json)

storage_key ──AES-256-GCM (AAD 0x11 || object_id)──▶ FEK (256b CSPRNG exclusiva por content_object) ──▶ Blocos .devosenc v1 (aad_63b)
```

### 5.2 Tabela Completa dos 7 Domínios Canônicos AAD / HMAC (`0x10..0x16`)

Estendendo a convenção de `src-tauri/src/modules/vault/encryption.rs:194-269` (`MAGIC = *b"DEV0"`, `FORMAT_VERSION = 2u16 BE`, onde `0x01..0x07` pertencem ao cofre principal), **nenhum uso de chave no Storage compartilha formato de AAD**. Campos variáveis `len_u16_be(x) || x` codificam o comprimento em bytes big-endian (`u16::to_be_bytes()`):

| Tag | Nome do Domínio | Chave Utilizada | Primitiva | Serialização Binária Canônica Exata da AAD / Mensagem Autenticada |
| :--- | :--- | :--- | :--- | :--- |
| `0x10` | `SmkRecoveryEnvelope` | `KEK_rec` | `AES-256-GCM` | `b"DEV0" \|\| 2u16 BE \|\| 0x10u8 \|\| len_u16_be(vault_id_utf8) \|\| vault_id_utf8 \|\| recovery_salt_32b` |
| `0x11` | `wrapped_fek_aead` | `storage_key` | `AES-256-GCM` | `b"DEV0" \|\| 2u16 BE \|\| 0x11u8 \|\| len_u16_be(object_id_utf8) \|\| object_id_utf8` |
| `0x12` | `wrapped_smk_by_dek` | `storage_wrap_key` | `AES-256-GCM` | `b"DEV0" \|\| 2u16 BE \|\| 0x12u8 \|\| len_u16_be(vault_id_utf8) \|\| vault_id_utf8` |
| `0x13` | `provider_credentials` | `storage_key` | `AES-256-GCM` | `b"DEV0" \|\| 2u16 BE \|\| 0x13u8 \|\| len_u16_be(vault_id_utf8) \|\| vault_id_utf8 \|\| len_u16_be(provider_utf8) \|\| provider_utf8` |
| `0x14` | `backup_manifest_hmac` | `storage_manifest_key` | `HMAC-SHA256` | `encode_manifest_canonical_bytes_v1` (iniciado por `b"DEV0" \|\| 2u16 BE \|\| 0x14u8`; especificação byte a byte e vetor de `245 bytes` na Seção 7.2) |
| `0x15` | `snapshot_payload_aead` | `storage_key` | `AES-256-GCM` | `b"DEV0" \|\| 2u16 BE \|\| 0x15u8 \|\| len_u16_be(vault_id_utf8) \|\| vault_id_utf8 \|\| snapshot_id_16b \|\| snapshot_seq_u64_be \|\| SHA256(snapshot_header_bytes)` |
| `0x16` | `dvbackup_manifest_aead` | `storage_key` | `AES-256-GCM` | `b"DEV0" \|\| 2u16 BE \|\| 0x16u8 \|\| len_u16_be(vault_id_utf8) \|\| vault_id_utf8 \|\| SHA256(dvbackup_header_json_bytes)` |

#### Especificação do `SmkRecoveryEnvelope` (`0x10`) e Higiene da Recovery Key (24 Palavras BIP-39)
1. **Derivação e Estrutura JSON Própria (Fase 2 — sem reutilizar `KdfProfile::validate_and_decode`):**
   - Gera `32 bytes` de entropia via `OsRng` em `Zeroizing<[u8; 32]>` e codifica em mnemônico BIP-39 Inglês de **24 palavras** (`bip39::Mnemonic::from_entropy`). Na restauração, valida checksum via `Mnemonic::parse_in_normalized(Language::English, ...)` e extrai `to_entropy()` (`32 bytes`) em `Zeroizing<[u8; 32]>`.
   - Gera `recovery_salt_32b` (`32 bytes` `OsRng`) novo a cada criação/rotação e deriva `KEK_rec = HKDF-SHA256(ikm = entropy_32b, salt = recovery_salt_32b, info = b"DEVOS/STORAGE_RECOVERY_KEK/V1")`.
   - Embrulha **apenas os `32 bytes` da `SMK`** sob `AES-256-GCM` com `nonce_12b` (`OsRng`) e AAD `0x10` acima (`ciphertext + tag = 48 bytes = 96 hex`):
     ```json
     {
       "version": 1,
       "kdf": "HKDF-SHA256-BIP39-ENTROPY-V1",
       "salt_hex": "<64 caracteres hex minúsculos>",
       "cipher": "AES-256-GCM",
       "nonce_hex": "<24 caracteres hex minúsculos>",
       "wrapped_smk_hex": "<96 caracteres hex minúsculos>"
     }
     ```
   - `SmkRecoveryEnvelope::validate_and_decode` usa `#[serde(deny_unknown_fields)]` e valida `version == 1`, `kdf == "HKDF-SHA256-BIP39-ENTROPY-V1"`, `cipher == "AES-256-GCM"` e comprimentos hex exatos (`64`, `24`, `96`) **antes** de executar qualquer operação HKDF ou AEAD.
2. **Higiene Obrigatória na Fronteira WebView / IPC:**
   - **Backend Rust:** entradas `recoveryWords` desserializam diretamente em `Zeroizing<Vec<Zeroizing<String>>>`; sessões pendentes de geração e rotação residem exclusivamente em store efêmero em RAM (`TTL = 5 minutos`, `ZeroizeOnDrop`, expurgado em `lock_all_sessions()`).
   - **Frontend React:** manter as 24 palavras apenas em `useState` local do componente modal ativo, limpando/sobrescrevendo o estado imediatamente em confirmação, cancelamento, `unmount` ou recepção de `storage://vault-locked`. É **proibido** gravar palavras em Context/Redux/Zustand, `localStorage`, `sessionStorage`, `IndexedDB`, query params, logs, erros IPC ou área de transferência automática.

### 5.3 Wrapper `ZeroizingAes256Gcm` sem UB sob Rust/Miri (Fase 2)

Para garantir a eliminação determinística tanto das *round keys* expandidas do `Aes256` quanto de todos os campos da `union ManuallyDrop` interna de `Polyval`/`GHash` em `aes-gcm =0.10.3`, **sem jamais incorrer em Undefined Behavior (UB) por criação de `&mut [u8]` sobre bytes de padding não inicializados em `MaybeUninit<Aes256Gcm>`**, `stream_crypto.rs` proíbe instanciar `Aes256Gcm` solto na stack e define o wrapper normativo abaixo:

```rust
use aes_gcm::{
    aead::{AeadInPlace, KeyInit},
    Aes256Gcm, Key, Nonce, Tag,
};
use core::{
    mem::{size_of, MaybeUninit},
    ptr,
    sync::atomic::{compiler_fence, Ordering},
};
use zeroize::{ZeroizeOnDrop, Zeroizing};

pub struct ZeroizingAes256Gcm {
    inner: Box<MaybeUninit<Aes256Gcm>>,
}

impl ZeroizingAes256Gcm {
    pub fn new(key_bytes: &Zeroizing<[u8; 32]>) -> Self {
        let mut boxed: Box<MaybeUninit<Aes256Gcm>> = Box::new(MaybeUninit::zeroed());
        let key = Key::<Aes256Gcm>::from_slice(&**key_bytes);
        // SAFETY: `boxed.as_mut_ptr()` aponta para memória válida, alinhada e pré-zerada na heap.
        unsafe {
            ptr::write(boxed.as_mut_ptr(), Aes256Gcm::new(key));
        }
        Self { inner: boxed }
    }

    #[inline]
    fn cipher(&self) -> &Aes256Gcm {
        // SAFETY: `self.inner` foi inicializado em `Self::new` e permanece válido até `Drop::drop`.
        unsafe { self.inner.assume_init_ref() }
    }

    pub fn encrypt_in_place_detached(
        &self,
        nonce_12b: &[u8; 12],
        aad: &[u8],
        buffer: &mut [u8],
    ) -> Result<[u8; 16], StorageCryptoError> {
        let tag = self
            .cipher()
            .encrypt_in_place_detached(Nonce::from_slice(nonce_12b), aad, buffer)
            .map_err(|_| StorageCryptoError::AeadEncryptFailed)?;
        let mut out = [0u8; 16];
        out.copy_from_slice(tag.as_slice());
        Ok(out)
    }

    pub fn decrypt_in_place_detached(
        &self,
        nonce_12b: &[u8; 12],
        aad: &[u8],
        buffer: &mut [u8],
        tag_16b: &[u8; 16],
    ) -> Result<(), StorageCryptoError> {
        self.cipher()
            .decrypt_in_place_detached(
                Nonce::from_slice(nonce_12b),
                aad,
                buffer,
                Tag::from_slice(tag_16b),
            )
            .map_err(|_| StorageCryptoError::AeadAuthenticationFailed)
    }
}

impl Drop for ZeroizingAes256Gcm {
    fn drop(&mut self) {
        let ptr: *mut Aes256Gcm = self.inner.as_mut_ptr();
        // SAFETY:
        // 1. `drop_in_place` executa os destrutores `zeroize` internos de `Aes256` e `GHash/Polyval`.
        // 2. NÃO criamos `&mut [u8]` sobre `MaybeUninit<Aes256Gcm>` (evitando UB em bytes de padding sob Rust/Miri).
        //    Em vez disso, varremos 100% da representação na heap via `ptr::write_volatile` sobre `*mut u8`.
        unsafe {
            ptr::drop_in_place(ptr);
            let raw_bytes = ptr as *mut u8;
            for offset in 0..size_of::<Aes256Gcm>() {
                ptr::write_volatile(raw_bytes.add(offset), 0u8);
            }
        }
        compiler_fence(Ordering::SeqCst);
    }
}

impl ZeroizeOnDrop for ZeroizingAes256Gcm {}

const fn assert_zeroize_on_drop<T: ZeroizeOnDrop>() {}
const _: () = {
    assert_zeroize_on_drop::<Zeroizing<[u8; 32]>>();
    assert_zeroize_on_drop::<ZeroizingAes256Gcm>();
};
```

- **Teste Unitário Obrigatório (`test_zeroizing_aes256gcm_wipes_all_internal_state_bytes`):**
  1. Aloca um `let mut slot = MaybeUninit::<Aes256Gcm>::zeroed();` (garantindo que até eventuais bytes de padding comecem inicializados com `0x00` antes do `ptr::write`);
  2. Inicializa `unsafe { ptr::write(slot.as_mut_ptr(), Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&[0x5Au8; 32]))); }` e comprova via `ptr::read_volatile((slot.as_ptr() as *const u8).add(offset))` que múltiplos bytes internos da estrutura tornaram-se `!= 0x00`;
  3. Executa exatamente a rotina de limpeza do `Drop` (`drop_in_place` + loop `ptr::write_volatile` sobre `*mut u8` + `compiler_fence(Ordering::SeqCst)`);
  4. Inspeciona todos os `0..size_of::<Aes256Gcm>()` bytes via `ptr::read_volatile((slot.as_ptr() as *const u8).add(offset))` e comprova que **100% dos bytes retornaram exatamente a `0x00`**.

### 5.4 Matriz Formal de Unicidade de Nonces e Política de Agilidade Criptográfica

| Chave Simétrica (256 bits) | Artefato / Contexto Protegido | Construção do Nonce (`96 bits` / `12 bytes`) | Garantia Formal de Unicidade `(Key, Nonce)` |
| :--- | :--- | :--- | :--- |
| `KEK_pwd` (Argon2id) | `WrappedDekEnvelope` (`devos_vault.sqlite`) | `12B` `OsRng` + `16B` salt novo a cada `init` / `rotate_vault_password` | Chave `KEK_pwd` usada `1` única vez por salt (`N = 1`, probabilidade de colisão = `0`). |
| `KEK_rec` (HKDF BIP-39) | `SmkRecoveryEnvelope` (`0x10`) | `12B` `OsRng` + `32B` `recovery_salt` novo a cada envelope gerado | Chave `KEK_rec` derivada com salt exclusivo por geração (`N = 1`, probabilidade de colisão = `0`). |
| `FEK` (por `content_object`) | Blocos `.devosenc` v1 (`aad_63b`) | `nonce_prefix_7b` (`OsRng`) `\|\|` `chunk_index_u32_be` (`4B`) `\|\|` `last_flag_u8` (`1B`) | Nova `FEK` de 256b + novo `nonce_prefix_7b` gerados a cada cifragem ou retomada (descartando `.partial`); tupla `(chunk_index, last_flag)` estritamente injetiva por `FEK` (**colisão matematicamente `0`**). |
| `storage_wrap_key` | `wrapped_smk_by_dek` (`0x12`) | `12B` `OsRng` | Re-embrulhada apenas no setup inicial, restore do cofre ou `replace_storage_only` ($N \ll 10^3 \implies P_{\text{colisão}} < 2^{-77}$). |
| `storage_key` | `wrapped_fek_aead` (`0x11`), `provider_credentials` (`0x13`), `.dvss` (`0x15`), `.dvbackup` (`0x16`) | `12B` `OsRng` independente a cada gravação | Para até $10^6$ cifragens ao longo da vida do cofre ($N \le 2^{20}$), o limite de aniversário em nonces aleatórios de 96 bits é $\approx N^2 / 2^{97} \le 2^{-57}$, mais de $3 \times 10^7$ vezes abaixo do limiar NIST SP 800-38D ($2^{-32}$), com separação estrita de domínios AAD `0x11`/`0x13`/`0x15`/`0x16`. |

- **Política de Evolução e Proibição de Downgrade Silencioso:**
  - Todo artefato persistido expõe explicitamente sua versão e algoritmo antes da decifragem: `.devosenc` (`format_version: u16`, `cipher_id: u8`), `.dvss` (`snapshot_version: u16`, `payload_cipher`), `.dvbackup` (`format_version: u16`), `SmkRecoveryEnvelope` (`version`, `kdf`, `cipher`) e `backup-manifest.json` (`formatVersion`).
  - Os leitores despacham estritamente por allowlist de `(version, cipher)`. Qualquer versão desconhecida ou futura falha imediatamente de forma determinística com `STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION` (jamais tentando fallback ou downgrade silencioso), permitindo que uma futura `v2` (ex.: `XChaCha20-Poly1305` ou rotação completa de `SMK`) coexista lendo objetos `v1` via `content_objects.format_version`.

### 5.5 Esquema de `storage_vault_header` (Migração 6) e Preservação da `SMK` no Restore do Cofre

1. **DDL da Migração 6 em `src-tauri/src/storage/migrations.rs` (após a Migração 5 `pii_envelope`):**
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
   - `vault_id` (`Uuid::new_v4()`) identifica logicamente o cofre de Storage através de backups e snapshots; **`writer_device_id`** (`Uuid::new_v4()` distinto) identifica exclusivamente a instalação física atual do SO (regenerado sempre que um backup ou snapshot é restaurado em outra máquina).
   - **Espelho atômico externo:** `<devos-data>/db/storage-header.bak.json` (`0600` Unix / DACL protegida Windows) replica `storage_vault_header` a cada atualização.

2. **Protocolo Obrigatório em 5 Passos de Preservação da `SMK` em `restore_vault_backup_native` (Fase 1A):**
   Restaurar um backup `.devosvault` de carteiras/DIDs (mesmo tirado antes da existência do Storage ou antes de uma troca de senha mestre `rotate_vault_password`) **jamais pode destruir ou substituir a `SMK` ativa** da máquina:
   - **Passo 1:** Recebe `{ masterPassword: string, backupPassword?: string }`, seleciona o `.devosvault` via `DialogPort` e valida a existência e integridade estrutural do sidecar `.manifest.json` correspondente.
   - **Passo 2:** Autentica `masterPassword` contra o `devos_vault.sqlite` atualmente ativo; se já existir linha `id = 1` em `storage_vault_header` (ou em `storage-header.bak.json`), desencapsula e retém em `Zeroizing<[u8; 32]>` a **`SMK` atual** e seus metadados (`vault_id`, `writer_device_id`, `writer_lease_epoch`, `last_manifest_seq`, `smk_recovery_envelope`, `pending_smk_recovery_envelope`, `recovery_confirmed`) usando `storage_wrap_key_old`.
   - **Passo 3:** Executa `verify_and_decrypt_staged_backup_v3` dentro de `tokio::task::spawn_blocking` usando `backupPassword.as_deref().unwrap_or(&masterPassword)`, retornando `(decrypted_sqlite_bytes, source_dek: Zeroizing<[u8; 32]>)`.
   - **Passo 4:** Abre `staged_sqlite`, aplica migrações pendentes (incluindo a Migração 6 caso o backup seja pré-Storage), deriva `storage_wrap_key_new = HKDF(source_dek, "DEVOS/STORAGE_WRAP/V2")`, re-embrulha a **`SMK` atual preservada** sob `AAD 0x12` e grava/atualiza `storage_vault_header` em `staged_sqlite` mantendo `last_manifest_seq = max(current, backup)` e todos os metadados da `SMK` ativa.
   - **Passo 5:** Valida `PRAGMA integrity_check` em `staged_sqlite`, aciona **`lock_all_sessions(LockReason::Maintenance)`**, executa `db.restore_from_staged(&staged_sqlite)` e atualiza atomicamente `storage-header.bak.json` (*fail-closed*: qualquer falha nos passos 1–5 descarta `staged_sqlite` sem tocar nos bancos ativos).

### 5.6 Coordenador Único `lock_all_sessions()` em 7 Passos e `StorageKeyLease` RAII

1. **`StorageKeyLease` RAII (`session.rs`):**
   - `StorageSession` armazena `smk`, `storage_key`, `storage_db_key` e `storage_manifest_key` encapsuladas em `Zeroizing<[u8; 32]>` privadas e **jamais** entrega referências `&[u8; 32]` diretas nem clones soltos.
   - Workers e handlers chamam `storage_session.acquire_key_lease(&vault_session) -> Result<StorageKeyLease, StorageError>`. Sob `Mutex` curto (sem `.await`), `StorageSession` verifica `!admission_closed && unlocked && vault_session.current_epoch() == self.vault_epoch`, incrementa `active_leases: usize` e entrega o `StorageKeyLease` contendo cópia `Zeroizing<[u8; 32]>` da subchave necessária **estritamente para processar 1 bloco de `1 MiB` ou 1 transação curta SQLCipher**.
   - É **proibido** manter `StorageKeyLease` vivo através de `.await` de rede ou sleeps de retry. No `Drop` de `StorageKeyLease`, os bytes da chave são zeroizados antes de decrementar `active_leases` e notificar `drain_notify.notify_waiters()` quando `active_leases == 0`.

2. **Sequência Normativa de `lock_all_sessions(reason: 'manual' | 'inactivity' | 'maintenance')` (7 Passos):**
   1. Marca `StorageSession.admission_closed = true` (recusando instantaneamente novos comandos `storage_*` e novos `StorageKeyLease`) e **revoga todos os capability tokens ativos em `preview_protocol.rs`**;
   2. Dispara `cancel_token.cancel()` para todas as tasks ativas da `job_queue`;
   3. Aguarda assincronamente em `drain_notify` até **`active_leases == 0`** e aguarda a conclusão cooperativa das tasks/blocos de `1 MiB` em voo;
   4. Persiste os jobs interrompidos como `state = 'AWAITING_UNLOCK'` (`COMMIT` no writer) e **fecha explicitamente o writer e os readers do pool SQLCipher (`storage.sqlite`)**;
   5. **Somente com `active_leases == 0` e conexões SQLCipher fechadas:** zeroiza `smk`, `storage_key`, `storage_db_key`, `storage_manifest_key` e `access_token` OAuth em RAM, e expurga qualquer sessão efêmera de Recovery Key;
   6. Invoca `VaultSession::lock()` + `GLOBAL_CREATION_STORE.purge_all()`;
   7. Emite o evento Tauri `storage://vault-locked { pausedJobsCount, reason }`.

### 5.7 `GlobalMemoryBudget` Unificado (`64 MiB`) e Ciclo de Vida de Credenciais

#### A) Orçamento Global de Buffers em Trânsito (`GlobalMemoryBudget` = `64 MiB` Exatos)
`storage_manager` instancia um único `GlobalMemoryBudget` compartilhado (`Arc<tokio::sync::Semaphore>` com **`1024` permissões de `64 KiB` = `64 MiB`**). Esse orçamento governa **estritamente os buffers de dados em trânsito alocados pelo `storage_manager`** (não representa o RSS total do processo do SO, que inclui runtime Tauri e WebView2/WebKitGTK; o page cache do SQLCipher é limitado separadamente em **toda conexão aberta** via **`PRAGMA cache_size = -8192`** = `8 MiB`):

| Subsistema Consumidor | Concorrência Máxima | Reserva por Operação no `GlobalMemoryBudget` | Subtotal Máximo Simultâneo |
| :--- | :--- | :--- | :--- |
| Workers de Criptografia `.devosenc` | `<= 2` streams (`Semaphore(2)`) | `32` permits (`2 MiB`) por stream ativo | **`<= 4 MiB`** |
| Workers de Cópia e Hash Local | `<= 2` streams (`Semaphore(2)`) | `16` permits (`1 MiB`) por stream ativo | **`<= 2 MiB`** |
| Canais de Rede (Google Drive / IPFS PSA) | `<= 3` conexões (`Semaphore(3)`) | `64` permits (`4 MiB` de backpressure) por conexão | **`<= 12 MiB`** |
| Sessões Ativas de Preview (`devos-preview://`) | `<= 8` sessões (LRU, TTL `10m`) | `32` permits (`2 MiB` de janela) por requisição em voo | **`<= 16 MiB`** |
| Streaming `zstd` de Snapshot `.dvss` | `1` operação (`Semaphore(1)`) | Streaming em chunks com reserva `<= 480` permits (`30 MiB`) | **`<= 30 MiB`** |
| **SOMA DAS RESERVAS SIMULTÂNEAS** | — | **`1024 × 64 KiB` (`4 + 2 + 12 + 16 + 30`)** | **`64 MiB` (exatos)** |

*(Para snapshots cujo payload descomprimido exceda `30 MiB` até o teto anti-DoS de `256 MiB`, o `zstd::Encoder`/`Decoder` opera em streaming direto sobre arquivo temporário cifrado/protegido `0600`/DACL em disco, nunca alocando `256 MiB` contíguos em RAM. Política de retry de jobs: máx. `5` tentativas com backoff exponencial + jitter `2s, 5s, 15s, 60s, 300s` via `tokio::time::sleep` cancelável; conexões SQLCipher: `1` writer serializado com `BEGIN IMMEDIATE` em lotes `<= 500` + `<= 2` readers WAL paginados `LIMIT <= 200`.)*

#### B) Ciclo de Vida de Credenciais e Rotação em 2 Etapas da Storage Recovery Key

| Credencial / Segredo | Local de Armazenamento | Proteção Criptográfica, TTL e Descarte |
| :--- | :--- | :--- |
| **Sessão de Restauração Pré-Cofre** (`restore_session.rs`) | **100% em RAM** (`Zeroizing`) | TTL `10 minutos`; zero bytes escritos em disco antes da autenticação da Recovery Key; destruída em `restore_cancel_session`, erro ou conclusão. |
| **Google OAuth 2.0 `access_token`** | **Somente em RAM** (`StorageSession`) | Obtido via Loopback + **PKCE (`S256`)** + `state` CSRF; TTL ~`3600s`; zeroizado em `lock_all_sessions()` e `storage_disconnect_provider`. |
| **Google OAuth 2.0 `refresh_token`** | `provider_configs.config_json_encrypted` | Cifrado com `ZeroizingAes256Gcm(storage_key, AAD = 0x13 \|\| vault_id \|\| "google_drive")`, contendo `{ refreshToken, issuedUtc, scopes, status: 'VALID' \| 'REVOKED' }`; revogado no endpoint OAuth (best-effort) e apagado ao desconectar. |
| **Credencial de Cliente ASPPIBRA Managed Storage** *(jamais token admin Pinata!)* | `provider_configs.config_json_encrypted` | Cifrado com `ZeroizingAes256Gcm(storage_key, AAD = 0x13 \|\| vault_id \|\| provider)`, contendo apenas token/entitlement individual emitido pelo backend ASPPIBRA (`{ endpointUrl, clientSessionOrEntitlement, quotaBytes?, issuedUtc, status }`); **credenciais administrativas do Pinata residem exclusivamente no backend seguro da ASPPIBRA e nunca no cliente desktop**. |
| **Senha Mestre & 24 Palavras BIP-39** | **Jamais persistidas** (nem cifradas) | Usadas apenas transitoriamente em `Zeroizing` para derivar `KEK_pwd` ou `KEK_rec` e descartadas imediatamente. |

- **Rotação da Storage Recovery Key em 2 Etapas (`key_rotation_state`):** `vault_begin_recovery_key_rotation` gera 24 novas palavras em sessão RAM de `5 min` e grava `pending_smk_recovery_envelope` + uma linha `PENDING` por provedor habilitado em `key_rotation_state`; `vault_confirm_recovery_key_rotation` só promove `pending_smk_recovery_envelope → smk_recovery_envelope` quando **todos** os provedores habilitados confirmarem upload de um novo snapshot contendo o novo envelope (mantendo o envelope anterior ativo se houver falha parcial e exibindo aviso explícito sobre não-revogação de snapshots antigos na v1).

---

## 6. Formatos Binários Normativos, *Single-Writer* Realista e `ProviderEndpointValidator`

### 6.1 Formato Binário `.devosenc` v1 (`AES-256-GCM-CHUNKED-BE32-V1` e Fórmula Única `aad_63b`)

Para conciliar matematicamente **leases curtos de `1 MiB` com zeroização imediata (`ZeroizingAes256Gcm`)**, **proteção contra reordenação/truncamento de blocos** e **busca HTTP `Range 206` em tempo constante $O(1)$**, todo blob cifrado sob custódia usa o formato binário normativo `.devosenc` v1:

1. **Cabeçalho Fixo de `36 bytes` (Offsets `0..36`):**

   | Offset | Campo | Tamanho | Valor / Codificação Exata |
   | :--- | :--- | :--- | :--- |
   | `0..4` | `magic` | `4 bytes` | `*b"DVOS"` (`44 56 4f 53`) |
   | `4..6` | `format_version` | `2 bytes` | `1u16.to_be_bytes()` (`00 01`) |
   | `6..7` | `cipher_id` | `1 byte` | `0x01u8` (`AES-256-GCM-CHUNKED-BE32-V1`) |
   | `7..8` | `flags` | `1 byte` | `0x00u8` (reservado; **rejeitar** se `!= 0`) |
   | `8..12` | `chunk_size` | `4 bytes` | `1_048_576u32.to_be_bytes()` (`00 10 00 00`, exatamente `1 MiB`) |
   | `12..28` | `object_id` | `16 bytes` | Bytes binários RFC 4122 (big-endian) do UUID v4 do `content_object` |
   | `28..35` | `nonce_prefix` | `7 bytes` | `7 bytes` aleatórios gerados via `OsRng` junto com a `FEK` |
   | `35..36` | `reserved` | `1 byte` | `0x00u8` (reservado; **rejeitar** se `!= 0`) |

2. **Regras de Fragmentação, Nonce de `12 bytes` e Offset Físico $O(1)$:**
   - Um arquivo vazio (`0 bytes` em claro) possui exatamente **`1` bloco final** (`chunk_index = 0`, `plaintext_len = 0`, `last_flag = 0x01u8`), resultando em cabeçalho (`36B`) + tag GCM (`16B`) = **`52 bytes`** totais em disco.
   - Limite estrutural: `chunk_index <= u32::MAX - 1` (para `20 GB`, $N \le 20.480 \ll 2^{32}$). Todo bloco intermediário ($i < N - 1$) **deve** ter `plaintext_len == 1_048_576` e `last_flag == 0x00u8`; somente o último bloco ($i = N - 1$) tem `last_flag == 0x01u8` e `0 <= plaintext_len <= 1_048_576`. Um fluxo que encerre no EOF sem encontrar `last_flag == 0x01u8` falha com erro de truncamento autenticado.
   - **Nonce determinístico de `12 bytes` do bloco $i \in [0, N-1]$:**
     `nonce_12b = nonce_prefix (7B) || (i as u32).to_be_bytes() (4B) || last_flag (1B: 0x01u8 se último bloco, 0x00u8 caso contrário)`.
   - **Offset físico em disco do bloco $i$ em $O(1)$:**
     `physical_offset(i) = 36 + (i as u64) * (1_048_576 + 16)`, onde cada bloco grava `ciphertext (plaintext_len bytes) || gcm_tag (16 bytes)`.

3. **Fórmula Única Normativa da AAD de `63 bytes` (`aad_63b`):**

   | Offset | Campo | Tamanho | Codificação Exata |
   | :--- | :--- | :--- | :--- |
   | `0..6` | `aad_prefix` | `6 bytes` | `*b"DVOS\x00\x01"` (`44 56 4f 53 00 01`) |
   | `6..38` | `header_sha256` | `32 bytes` | `SHA-256(header_36b)` |
   | `38..54` | `object_id` | `16 bytes` | Bytes RFC 4122 do `object_id` (idênticos a `header_36b[12..28]`) |
   | `54..58` | `chunk_index` | `4 bytes` | `(i as u32).to_be_bytes()` |
   | `58..62` | `plaintext_len` | `4 bytes` | `(plaintext_chunk.len() as u32).to_be_bytes()` (`0..=1_048_576`) |
   | `62..63` | `last_flag` | `1 byte` | `0x01u8` se último bloco; `0x00u8` se bloco intermediário |
   | **Total** | **`aad_63b`** | **`63 bytes`** | Concatenação binária exata sem padding |

4. **Vetor de Teste Criptográfico Normativo `.devosenc` v1 (Obrigatório na Suíte de `stream_crypto.rs`):**
   - `FEK` (`32B` hex): `2222222222222222222222222222222222222222222222222222222222222222`
   - `object_id`: `f47ac10b-58cc-4372-a567-0e02b2c3d479`
   - `nonce_prefix` (`7B` hex): `a1b2c3d4e5f607`
   - `plaintext` (`18B` ASCII): `"DevOS Custody v3.1"` (`chunk_index = 0`, `plaintext_len = 18`, `last_flag = 0x01`)
   - **`header_36b` (`36B` hex):** `44564f530001010000100000f47ac10b58cc4372a5670e02b2c3d479a1b2c3d4e5f60700`
   - **`SHA-256(header_36b)` (`32B` hex):** `b88d98c87eec1f820fd2ee85d39fccbb03ecc9525d8990839590f10848f8186f`
   - **`nonce_12b` (`12B` hex):** `a1b2c3d4e5f6070000000001`
   - **`aad_63b` (`63B` hex):** `44564f530001b88d98c87eec1f820fd2ee85d39fccbb03ecc9525d8990839590f10848f8186ff47ac10b58cc4372a5670e02b2c3d479000000000000001201`
   - **`ciphertext` (`18B` hex):** `5e77175cf2913449f474bee3ee7426dbbaa8`
   - **`gcm_tag` (`16B` hex):** `98f2a91cef6acb7d3148240ccd3680a2`

5. **Execução sob `StorageKeyLease` e Proibição Inviolável de Retomar `.devosenc.partial`:**
   - Para cada bloco $i$, o worker adquire `StorageKeyLease`, desencapsula `FEK` em `Zeroizing<[u8; 32]>`, instancia `ZeroizingAes256Gcm`, processa o bloco de `<= 1 MiB` e descarta imediatamente `ZeroizingAes256Gcm`, `FEK` e `StorageKeyLease` **antes** de checar `cancel_token.is_cancelled()` ou aguardar I/O assíncrono.
   - **Proibição absoluta de reuso de `(FEK, nonce_prefix)` em retomadas:** um arquivo `.devosenc.partial` interrompido por logout, queda de energia, cancelamento ou falha de disco **jamais é retomado anexando blocos sob a mesma `(FEK, nonce_prefix)`**. Toda nova tentativa remove `.devosenc.partial` e reinicia a partir de `store/managed/<blob>` gerando **uma nova `FEK` de 256 bits e um novo `nonce_prefix` de 7 bytes via `OsRng`**.

### 6.2 Snapshot Cifrado do Catálogo (`.dvss` v1, Domínio `0x15`) e *Single-Writer* Realista

1. **Cabeçalho em Claro (NÃO CONFIÁVEL até autenticação AEAD do payload; teto `<= 64 KiB`):**
   - `magic = "DVSS"`, `snapshot_version = 1u16`, `vault_id (UUID)`, `snapshot_id (UUID v4)`, `parent_snapshot_id (Option<UUID v4>)`, `snapshot_seq (u64 >= 1)`, `writer_device_id (UUID v4)`, `writer_lease_epoch (u64 >= 1)`, `created_utc (RFC3339)`, `smk_recovery_envelope (SmkRecoveryEnvelope)`, `payload_cipher = "AES-256-GCM"`, `compression = "zstd"`, `payload_nonce_hex (24 hex)`.
   - **Limites anti-DoS pré-alocação:** cabeçalho `<= 64 KiB`, payload comprimido `<= 128 MiB`, payload descomprimido `<= 256 MiB` (anti-*zip bomb*), `SmkRecoveryEnvelope::validate_and_decode` validado antes de qualquer HKDF.
2. **Payload Cifrado Portátil (`AAD 0x15`, sem caminhos locais):**
   - Comprimido em streaming `zstd` (sob `GlobalMemoryBudget`) e cifrado via `ZeroizingAes256Gcm` dedicado (`<= 128 MiB`, nunca passando por `VaultCrypto::encrypt_with_aead` que trava em `16 MiB`) usando `storage_key`, `payload_nonce` e `AAD 0x15`.
   - Contém `min_local_manifest_seq: u64` (Âncora 2 anti-rollback) + as **6 tabelas portáteis sincronizadas**: `vault_folders`, `vault_files` (100% livre de paths do SO), `file_versions`, `content_objects` (normalizando `volume_id = 'internal'` e `blob_rel_path` canônico), `sync_replicas` e `public_publications`, filtradas exclusivamente aos objetos sincronizados (`LOCAL_ONLY` e `local_file_sources` jamais saem da máquina).
3. **Modelo *Single-Writer* Realista (*Append-Only* + Detecção Otimista + Fencing Independente de Relógio):**
   - **Snapshots estritamente imutáveis (*append-only*) em todos os provedores:** cada publicação cria um **novo objeto imutável** (`snapshot-<seq_zero_padded>-<snapshot_id>.dvss` via `files.create` no Google Drive; novo CID pinado via `POST /pins` no Pinata com `keyvalues = { seq, parent, writer, epoch }`), **sem jamais sobrescrever um snapshot anterior**. No Google Drive, um ponteiro auxiliar `catalog-head.json` pode empregar `If-Match: <etag>` na implementação da Fase 3, mas a detecção de conflitos **sempre** lista os arquivos `snapshot-*.dvss` na pasta do app (e `GET /pins` no Pinata).
   - **Sem falsa promessa de exclusividade prévia — suspensão imediata de exclusões em conflito:** dois computadores online simultaneamente podem concluir uploads concorrentes de `seq = N + 1`. Na pré-checagem ou pós-checagem/sincronização seguinte, ao observar qualquer snapshot autenticado com `snapshot_id != last_synced_snapshot_id`, múltiplos objetos com `seq >= last_synced_snapshot_seq` ou `writer_lease_epoch` superior, o cliente marca `remote_deletions_suspended = 1`, **suspende imediatamente `pending_deletions` e a poda de snapshots retidos** e transiciona para `CONFLICT`.
   - **Recuperação de lease quando o computador anterior morre ou fica desligado:** o fencing usa exclusivamente inteiros monotônicos `(writer_lease_epoch, snapshot_seq)` (jamais timestamps de relógio local). Ao restaurar ou clicar em *"Assumir Escrita Neste Computador"* no Computador B, este gera seu `writer_device_id_B` e publica com `new_writer_lease_epoch = max_remote_lease_epoch + 1` e `new_snapshot_seq = max_remote_seq + 1`. Se o Computador A antigo voltar online depois, sua pré-checagem detecta `remote.writer_lease_epoch > local.writer_lease_epoch` (`WRITER_LEASE_SUPERSEDED`), trava sua fila remota e exige reconciliação explícita:
     - **`adopt_remote`:** gera backup SQLCipher `pre_adopt` (retido por 30 dias) e faz *merge* determinístico preservando **100% dos itens `LOCAL_ONLY` e `local_file_sources` locais**;
     - **`publish_local`:** registra intenção no `operation_journal` e publica `new_snapshot_seq = max(local_seq, remote_seq) + 1` e `new_writer_lease_epoch = max_epoch + 1` encadeando `parent_snapshot_id` sem apagar blobs remotos desconhecidos.

### 6.3 Pacote de Backup Local Exportado (`.dvbackup` — TAR PAX POSIX.1-2001, Domínio `0x16`)

Contêiner **TAR PAX (POSIX.1-2001) não-comprimido** contendo exclusivamente entradas regulares (`EntryType::Regular` + cabeçalhos estendidos PAX; máx. `500_000` entradas; rejeição imediata de symlinks, hardlinks, devices, FIFOs, entradas duplicadas ou `..`), validadas contra a regex estrita `^(header\.json|manifest\.enc|storage\.sqlite|blobs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.devosenc)$`:
1. `header.json` (`<= 64 KiB`, não confiável até AEAD): `{ magic: "DVBK", format_version: 1, vault_id, source_device_id, created_utc, smk_recovery_envelope, manifest_nonce_hex }`.
2. `manifest.enc` (`<= 64 MiB`, cifrado via `ZeroizingAes256Gcm` com `storage_key` e `AAD 0x16`): `{ db_sha256, db_size_bytes, objects: [{ object_id, ciphertext_sha256, ciphertext_size_bytes }] }`.
3. `storage.sqlite`: cópia consistente SQLCipher validada com `PRAGMA cipher_integrity_check`, `PRAGMA integrity_check` e `PRAGMA foreign_key_check`. Ao restaurar em máquina onde `source_device_id != local_writer_device_id`, todas as linhas de `local_file_sources` são rebaixadas para `link_state = 'UNLINKED_RESTORED'` e referências a volumes externos são remapeadas para `volume_id = 'internal'`.
4. `blobs/<object_id>.devosenc`: cada blob conferido byte a byte contra `ciphertext_size_bytes` e `ciphertext_sha256` listados em `manifest.enc` antes da ativação.

### 6.4 `ProviderEndpointValidator` Anti-SSRF com `.no_proxy()` Determinístico

Alinhado ao padrão de `KuboClient::build_http_client` (`src-tauri/src/modules/ipfs/client.rs:90-94`), todo cliente HTTP externo (`google_drive.rs`, `asppibra_provider.rs` e `gatewayUrl`) passa obrigatoriamente por `providers/endpoint_validator.rs`:
1. **Desativação Obrigatória de Proxies Ambientais (`.no_proxy()`):** todo `reqwest::Client::builder()` chama **`.no_proxy()`** e **`.redirect(reqwest::redirect::Policy::none())`**, ignorando `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY` e proxies automáticos do SO para impedir que um proxy desvie a conexão para fora do IP validado localmente.
2. **Esquema, Porta e Allowlist de Endpoints Homologados:** exige `https://` estrito na porta `443` (sem credenciais na URL, query string ou fragmento no endpoint base). Na v1, `endpointUrl` aceita apenas endpoints institucionais homologados da **ASPPIBRA** (ex.: `https://api.asppibra.com/...` que media o Pinata institucional / IPFS Cluster no backend seguro, mantendo compatibilidade de transporte PSA em allowlist compilada sem jamais expor tokens administrativos do Pinata ao cliente desktop).
3. **DNS Pinning Anti-Rebinding (`PinnedPublicIpResolver`):** resolve o hostname e **rejeita** qualquer IPv4/IPv6 loopback (`127.0.0.0/8`, `::1`), privado RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local / metadata (`169.254.0.0/16`, `fe80::/10`), CGNAT (`100.64.0.0/10`), ULA (`fc00::/7`), multicast (`224.0.0.0/4`, `ff00::/8`), broadcast, não especificado (`0.0.0.0`, `::`) e IPv4-mapeado em IPv6 (`::ffff:0:0/96` sobre faixas proibidas), fixando o `SocketAddr` público validado diretamente no dialer TLS/TCP.
4. **Isolamento de Tokens e Limites de Resposta:** o cabeçalho `Authorization: Bearer` **jamais** é enviado a `gatewayUrl` nem ao `KuboClient`; timeouts rígidos de `10s` (connect) e `30s` (idle por chunk) e teto de `<= 16 MiB` para respostas JSON de listagem PSA.

---

## 7. Modelo de Dados SQLCipher Completo (18 Tabelas), Manifesto `245B` e Anti-Rollback

- **Configuração Obrigatória de Toda Conexão SQLCipher (`storage.sqlite`, exclusivo `!is_cockpit`):**
  `PRAGMA key = "x'<64_hex_storage_db_key>'"` · `PRAGMA cipher_memory_security = ON` · **`PRAGMA cache_size = -8192`** (`8 MiB` máx. por conexão) · `PRAGMA journal_mode = WAL` · `PRAGMA synchronous = FULL` · `PRAGMA foreign_keys = ON` · `PRAGMA busy_timeout = 5000` · `PRAGMA trusted_schema = OFF` · `PRAGMA cell_size_check = ON` · `PRAGMA secure_delete = ON`.
- **Pré-semeação obrigatória na criação do banco e antes de qualquer restauração (abstração extensível de provedores):**
  - `INSERT OR IGNORE INTO volumes (id, label, root_path, fs_type, max_file_bytes, state) VALUES ('internal', 'Armazenamento Interno', '<store_dir>', 'native', NULL, 'ONLINE');`
  - `INSERT OR IGNORE INTO provider_configs (provider, enabled, remote_deletions_suspended) VALUES ('asppibra_managed', 0, 0), ('google_drive', 0, 0), ('ipfs_psa', 0, 0);` *(mantém o schema desacoplado e extensível para provedores gerenciados pela ASPPIBRA — backend Pinata institucional e futuro Kubo + IPFS Cluster — sem acoplar tokens administrativos no cliente e sem violar `FK → provider_configs(provider)` em restaurações multi-provedor).*

### 7.1 Esquema Completo das 18 Tabelas SQLCipher (`16` de Domínio + `2` de Integridade/GC)

| # | Tabela | Chave Primária (PK) | Colunas, Chaves Estrangeiras (`ON UPDATE RESTRICT`) e Constraints `CHECK` / Índices Obrigatórios |
| :--- | :--- | :--- | :--- |
| **1** | `volumes` | `id TEXT PRIMARY KEY` | `label TEXT NOT NULL`, `root_path TEXT NOT NULL UNIQUE`, `fs_type TEXT NOT NULL`, `max_file_bytes INTEGER NULL CHECK(max_file_bytes IS NULL OR max_file_bytes > 0)`, `state TEXT NOT NULL CHECK(state IN ('ONLINE','OFFLINE_VOLUME'))` |
| **2** | `watched_roots` | `id TEXT PRIMARY KEY` | `os_path TEXT NOT NULL UNIQUE`, `device_fs_id TEXT NOT NULL`, `cloud_sync_vendor TEXT NOT NULL CHECK(cloud_sync_vendor IN ('none','onedrive','dropbox','icloud','unknown'))`, `last_scan_utc TEXT NULL` |
| **3** | `vault_folders` | `id TEXT PRIMARY KEY` | `parent_id TEXT NULL REFERENCES vault_folders(id) ON DELETE RESTRICT ON UPDATE RESTRICT`, `name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 255)`, `system_category TEXT NULL CHECK(system_category IN ('photos','documents','videos','audio','other'))`, `is_favorited INTEGER NOT NULL DEFAULT 0 CHECK(is_favorited IN (0,1))`, `created_utc TEXT NOT NULL` · Índice `idx_vault_folders_parent_name(parent_id, name)` |
| **4** | `content_objects` | `object_id TEXT PRIMARY KEY` | `plaintext_sha256 TEXT NOT NULL CHECK(length(plaintext_sha256) = 64)`, `plaintext_size_bytes INTEGER NOT NULL CHECK(plaintext_size_bytes >= 0)`, `ciphertext_sha256 TEXT NULL CHECK(ciphertext_sha256 IS NULL OR length(ciphertext_sha256) = 64)`, `ciphertext_size_bytes INTEGER NULL CHECK(ciphertext_size_bytes IS NULL OR ciphertext_size_bytes >= 0)`, `format_version INTEGER NULL`, `wrapped_fek_aead TEXT NULL`, `volume_id TEXT NOT NULL REFERENCES volumes(id) ON DELETE RESTRICT ON UPDATE RESTRICT`, `blob_rel_path TEXT NOT NULL`, `local_state TEXT NOT NULL CHECK(local_state IN ('DISCOVERED','COPYING','VERIFIED','LOCKED_RETRY','CLOUD_PLACEHOLDER_SKIPPED','CORRUPTED','MISSING_BLOB','FAILED'))`, `protection_state TEXT NOT NULL CHECK(protection_state IN ('PLAIN_MANAGED','ENCRYPTING','ENCRYPTED','AWAITING_UNLOCK','FAILED'))`, `CHECK(protection_state != 'ENCRYPTED' OR (wrapped_fek_aead IS NOT NULL AND ciphertext_sha256 IS NOT NULL AND format_version IS NOT NULL))` · **Índice único parcial:** `CREATE UNIQUE INDEX idx_content_verified_sha256 ON content_objects(plaintext_sha256) WHERE local_state = 'VERIFIED'` |
| **5** | `vault_files` | `file_id TEXT PRIMARY KEY` | `folder_id TEXT NOT NULL REFERENCES vault_folders(id) ON DELETE RESTRICT ON UPDATE RESTRICT`, `display_name TEXT NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 255)`, `extension TEXT NOT NULL`, `mime_type TEXT NOT NULL`, `category TEXT NOT NULL CHECK(category IN ('photos','documents','videos','audio','other'))`, `is_favorited INTEGER NOT NULL DEFAULT 0 CHECK(is_favorited IN (0,1))`, `catalog_state TEXT NOT NULL CHECK(catalog_state IN ('ACTIVE','TRASHED'))`, `trashed_utc TEXT NULL`, `created_utc TEXT NOT NULL`, `updated_utc TEXT NOT NULL` *(100% portátil: sem paths locais)* · Índices `idx_vault_files_folder_state(folder_id, catalog_state, updated_utc DESC)` e `idx_vault_files_cat_state(category, catalog_state)` |
| **6** | `local_file_sources` | `file_id TEXT PRIMARY KEY` | `file_id TEXT NOT NULL REFERENCES vault_files(file_id) ON DELETE CASCADE ON UPDATE RESTRICT`, `source_device_id TEXT NOT NULL`, `os_path TEXT NOT NULL`, `physical_file_id TEXT NOT NULL`, `source_size_bytes INTEGER NOT NULL CHECK(source_size_bytes >= 0)`, `source_mtime_ms INTEGER NOT NULL`, `expected_sha256 TEXT NOT NULL CHECK(length(expected_sha256) = 64)`, `link_state TEXT NOT NULL CHECK(link_state IN ('LINKED_VERIFIED','UNLINKED_RESTORED','REMOVED'))`, `updated_utc TEXT NOT NULL` *(Exclusiva local — JAMAIS incluída em `.dvss`)* |
| **7** | `file_versions` | `PRIMARY KEY (file_id, version_number)` | `file_id TEXT NOT NULL REFERENCES vault_files(file_id) ON DELETE CASCADE ON UPDATE RESTRICT`, `version_number INTEGER NOT NULL CHECK(version_number >= 1)`, `object_id TEXT NOT NULL REFERENCES content_objects(object_id) ON DELETE RESTRICT ON UPDATE RESTRICT`, `created_utc TEXT NOT NULL` · Índice `idx_file_versions_object(object_id)` |
| **8** | `sync_replicas` | `PRIMARY KEY (object_id, provider)` | `object_id TEXT NOT NULL REFERENCES content_objects(object_id) ON DELETE RESTRICT ON UPDATE RESTRICT`, `provider TEXT NOT NULL REFERENCES provider_configs(provider) ON DELETE RESTRICT ON UPDATE RESTRICT`, `remote_ref TEXT NULL`, `cid_canonical_v1 TEXT NULL`, `replica_state TEXT NOT NULL CHECK(replica_state IN ('LOCAL_ONLY','QUEUED','UPLOADING','SYNCED','PINNING','PINNED','STALE_REMOTE','CONFLICT','RETRY_WAIT','AWAITING_UNLOCK','FAILED'))`, `verified_ciphertext_sha256 TEXT NULL`, `last_verified_utc TEXT NULL`, `last_error TEXT NULL` · Índice parcial `idx_sync_replicas_cid(cid_canonical_v1) WHERE cid_canonical_v1 IS NOT NULL` |
| **9** | `remote_snapshots` | `PRIMARY KEY (snapshot_id, provider)` | `parent_snapshot_id TEXT NULL`, `snapshot_seq INTEGER NOT NULL CHECK(snapshot_seq >= 1)`, `writer_device_id TEXT NOT NULL`, `writer_lease_epoch INTEGER NOT NULL DEFAULT 1 CHECK(writer_lease_epoch >= 1)`, `provider TEXT NOT NULL REFERENCES provider_configs(provider) ON DELETE RESTRICT ON UPDATE RESTRICT`, `remote_ref TEXT NOT NULL`, `cid_canonical_v1 TEXT NULL`, `retention_state TEXT NOT NULL CHECK(retention_state IN ('ACTIVE','RETAINED','EXPIRED_PENDING_DELETE','DELETED'))`, `created_utc TEXT NOT NULL` · Índices `idx_remote_snapshots_seq(provider, retention_state, snapshot_seq DESC)` e `idx_remote_snapshots_cid(cid_canonical_v1)` |
| **10** | `remote_snapshot_object_refs` | `PRIMARY KEY (snapshot_id, provider, object_id)` | `FOREIGN KEY (snapshot_id, provider) REFERENCES remote_snapshots(snapshot_id, provider) ON DELETE CASCADE ON UPDATE RESTRICT`, `object_id TEXT NOT NULL REFERENCES content_objects(object_id) ON DELETE RESTRICT ON UPDATE RESTRICT` · Índice `idx_snapshot_refs_obj(object_id, provider)` |
| **11** | `public_publications` | `pub_id TEXT PRIMARY KEY` | `display_name TEXT NOT NULL`, `cid TEXT NOT NULL`, `repo_context TEXT NOT NULL DEFAULT 'shared_or_external'`, `pin_type TEXT NOT NULL DEFAULT 'recursive' CHECK(pin_type IN ('recursive','direct','indirect'))`, `plaintext_sha256 TEXT NOT NULL CHECK(length(plaintext_sha256) = 64)`, `size_bytes INTEGER NOT NULL CHECK(size_bytes >= 0)`, `origin TEXT NOT NULL CHECK(origin IN ('devos_upload','legacy_managed_pins','user_publish'))`, `published_utc TEXT NOT NULL` · `CREATE UNIQUE INDEX idx_public_pub_dedup ON public_publications(cid, repo_context)` |
| **12** | `provider_configs` | `provider TEXT PRIMARY KEY` | `CHECK(length(trim(provider)) BETWEEN 1 AND 64 AND provider GLOB '[a-z0-9_]*')` *(pré-semeado com `'asppibra_managed'`, `'google_drive'` e `'ipfs_psa'`, extensível sem migração destrutiva)*, `enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1))`, `remote_deletions_suspended INTEGER NOT NULL DEFAULT 0 CHECK(remote_deletions_suspended IN (0,1))`, `config_json_encrypted TEXT NULL`, `last_synced_snapshot_id TEXT NULL`, `last_synced_snapshot_seq INTEGER NOT NULL DEFAULT 0 CHECK(last_synced_snapshot_seq >= 0)`, `account_hint TEXT NULL` |
| **13** | `key_rotation_state` | `PRIMARY KEY (rotation_id, provider)` | `provider TEXT NOT NULL REFERENCES provider_configs(provider) ON DELETE CASCADE ON UPDATE RESTRICT`, `status TEXT NOT NULL CHECK(status IN ('PENDING','CONFIRMED','FAILED'))`, `new_snapshot_id TEXT NULL`, `updated_utc TEXT NOT NULL` |
| **14** | `pending_deletions` | `del_id TEXT PRIMARY KEY` | `object_id TEXT NULL`, `snapshot_id_target TEXT NULL`, `provider TEXT NOT NULL REFERENCES provider_configs(provider) ON DELETE RESTRICT ON UPDATE RESTRICT`, `remote_ref TEXT NOT NULL`, `snapshot_id_required TEXT NULL`, `state TEXT NOT NULL CHECK(state IN ('WAITING_SNAPSHOT','WAITING_RETENTION_EXPIRY','READY','IN_PROGRESS','RETRY_WAIT','DONE'))`, `attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0)`, `last_error TEXT NULL`, `created_utc TEXT NOT NULL` · Índice `idx_pending_deletions_prov_state(provider, state)` |
| **15** | `jobs` | `job_id TEXT PRIMARY KEY` | `job_type TEXT NOT NULL`, `target_id TEXT NULL`, `payload_json TEXT NOT NULL`, `state TEXT NOT NULL CHECK(state IN ('QUEUED','RUNNING','PAUSED','AWAITING_UNLOCK','RETRY_WAIT','COMPLETED','CANCELLED','FAILED'))`, `progress_bytes INTEGER NOT NULL DEFAULT 0 CHECK(progress_bytes >= 0)`, `total_bytes INTEGER NOT NULL DEFAULT 0 CHECK(total_bytes >= 0)`, `attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0)`, `last_error TEXT NULL`, `created_utc TEXT NOT NULL` · Índice `idx_jobs_state_created(state, created_utc)` |
| **16** | `operation_journal` | `op_id TEXT PRIMARY KEY` | `op_type TEXT NOT NULL`, `phase_state TEXT NOT NULL CHECK(phase_state IN ('PREPARING','STAGED_VERIFIED','COMMITTING_SWAP','UPDATING_MANIFEST','COMPLETED','ROLLED_BACK'))`, `step TEXT NOT NULL`, `source_path TEXT NULL`, `temp_path TEXT NULL`, `target_path TEXT NULL`, `object_id TEXT NULL`, `pending_snapshot_id TEXT NULL`, `pending_snapshot_seq INTEGER NULL`, `provider TEXT NULL`, `expected_sha256 TEXT NULL`, `started_utc TEXT NOT NULL`, `updated_utc TEXT NOT NULL` |
| **17** | `db_generation_meta` | `id INTEGER PRIMARY KEY CHECK(id = 1)` | `vault_id TEXT NOT NULL`, `last_op_id TEXT NOT NULL`, `manifest_seq INTEGER NOT NULL CHECK(manifest_seq >= 0)`, `schema_version INTEGER NOT NULL CHECK(schema_version >= 1)`, `updated_utc TEXT NOT NULL` *(Comprova identidade exata do banco em `COMMITTING_SWAP` contra `swap-journal.json`)* |
| **18** | `gc_tombstones` | `object_id TEXT PRIMARY KEY` | `deleted_utc TEXT NOT NULL`, `reason TEXT NOT NULL CHECK(reason IN ('TRASH_PURGED','VERSION_PRUNED','REPLACED_CORRUPTED'))` *(Salvaguarda não-destrutiva: o GC local só apaga blobs `.devosenc` presentes aqui e com `0` referências ativas/retidas)* |

### 7.2 Serialização Binária Canônica do `backup-manifest.json` (`0x14`) e Vetor Normativo de `245 bytes`

1. **Parsing Estrito e Validação de Campos:**
   - Local: `<devos-data>/db/backups/backup-manifest.json` (`0600` Unix / DACL protegida Windows).
   - Desserializado com **`#[serde(deny_unknown_fields)]`**; `formatVersion != 1` falha com `STORAGE_ERR_UNSUPPORTED_FORMAT_VERSION`; timestamps exigem formato RFC3339 UTC exato (`YYYY-MM-DDTHH:MM:SSZ`); hashes SHA-256/HMAC exigem `64` hex ASCII minúsculos (`[0-9a-f]{64}`); todo `fileName` deve casar estritamente com `^storage-(auto|pre_adopt|pre_restore)-[0-9]{6}-[0-9a-f-]{36}\.sqlite\.bak$` (sem `/`, `\` ou `..`) e não pode ser symlink/reparse point.
2. **Regra Byte a Byte `encode_manifest_canonical_bytes_v1` (Independente de Formatação JSON):**
   Ordenar `backups` por `backup_id` (`16 bytes` binários do UUID em ordem crescente) e cada lista `referencedObjectIds` por UUID (`16 bytes` crescente, sem duplicatas), concatenando em big-endian:
   - `b"DEV0"` (`4B`) `||` `2u16.to_be_bytes()` (`2B`) `||` `0x14u8` (`1B`, domínio `backup_manifest_hmac`)
   - `format_version: u16 BE` (`= 1`, `2B`)
   - `vault_id: [u8; 16]` (`16B`)
   - `manifest_generation_id: [u8; 16]` (`16B`)
   - `manifest_seq: u64 BE` (`8B`)
   - `(updated_utc.len() as u16).to_be_bytes()` (`2B`) `||` `updated_utc.as_bytes()`
   - `(backups.len() as u32).to_be_bytes()` (`4B`), seguido para cada backup ordenado de:
     - `backup_id: [u8; 16]` (`16B`)
     - `kind_tag: u8` (`1u8 = "auto"`, `2u8 = "pre_adopt"`, `3u8 = "pre_restore"`)
     - `(file_name.len() as u16).to_be_bytes()` (`2B`) `||` `file_name.as_bytes()`
     - `db_sha256: [u8; 32]` (`32B` decodificados do hex)
     - `db_size_bytes: u64 BE` (`8B`)
     - `opt_uuid(snapshot_id)`: `0x00u8` se `null`, ou `0x01u8 || [u8; 16]` se presente
     - `(created_utc.len() as u16).to_be_bytes()` (`2B`) `||` `created_utc.as_bytes()`
     - `opt_str(expires_utc)`: `0x00u8` se `null`, ou `0x01u8 || len_u16_be(s) || s.as_bytes()` se presente
     - `(refs.len() as u32).to_be_bytes()` (`4B`) `||` `refs_count × [u8; 16]` (UUIDs ordenados)
3. **Vetor de Teste Normativo de `245 bytes` (Verificado Independentemente — Obrigatório em `local_backup.rs`):**
   - `storage_manifest_key` (`32B` hex): `1111111111111111111111111111111111111111111111111111111111111111`
   - `formatVersion = 1`, `vaultId = "550e8400-e29b-41d4-a716-446655440000"`, `manifestGenerationId = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"`, `manifestSeq = 1`, `updatedUtc = "2026-12-28T22:00:00Z"`
   - `backups`: `1` entrada com `backupId = "7c9e6679-7425-40de-944b-e07fc1f90ae7"`, `kind = "auto"` (`kind_tag = 1`), `fileName = "storage-auto-000001-7c9e6679-7425-40de-944b-e07fc1f90ae7.sqlite.bak"`, `dbSha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"`, `dbSizeBytes = 65536`, `snapshotId = null`, `createdUtc = "2026-12-28T22:00:00Z"`, `expiresUtc = null`, `referencedObjectIds = ["f47ac10b-58cc-4372-a567-0e02b2c3d479"]`
   - **Comprimento exato do buffer canônico:** **`245 bytes`**
   - **`hmacSha256Hex` esperado (`HMAC-SHA256`):** **`eed7c7779e100012fea96e862cdafea6acef50a75615727a9e9ed36baa9f92f4`**
4. **Gatilhos de Online Backup SQLCipher e Regra *Fail-Closed* de Coleta de Lixo:**
   - Gatilhos automáticos (todos validados com `cipher_integrity_check`, `integrity_check` e `foreign_key_check` antes de atualizar o manifesto): **(a)** fim de cada lote de importação verificada (`auto`, máx. `20` gerações, mín. `3`); **(b)** fim de cada lote de cifragem `PLAIN_MANAGED → ENCRYPTED` (**após** `COMMIT` das novas `FEKs` e **antes** de remover `store/managed/` do lote); **(c)** antes de restaurar catálogo local (`pre_restore`, retido `30 dias`); **(d)** antes de `adopt_remote` (`pre_adopt`, retido `30 dias`).
   - Ordem de escrita: `.sqlite.bak` (`fsync`) → `backup-manifest.json` (`temp` + `fsync` + `rename` + `fsync` pasta) → atualizar `last_manifest_seq` em `storage_vault_header`, `storage-header.bak.json` e `MonotonicAnchorPort` → só então podar gerações `auto > 20`.
   - Se a verificação em tempo constante (`hmac::Mac::verify_slice`), `vaultId` ou monotonicidade falhar, **nenhum blob local nem backup `.sqlite.bak` é removido** (`BACKUP_MANIFEST_CORRUPTED`).

### 7.3 Modelo Formal Anti-Rollback vs. Salvaguarda Não-Destrutiva (`gc_tombstones`)

A arquitetura distingue rigorosamente **âncoras de detecção de rollback** de **salvaguarda contra perda de dados**:
- **Âncora 1 — Keyring do SO (`MonotonicAnchorPort`, fora de `$DATA_DIR`):** persiste `(vault_id, last_manifest_seq, manifest_hmac_prefix)` no Windows Credential Manager/DPAPI, macOS Keychain ou Linux Secret Service. Detecta reversão isolada de `$DATA_DIR`, porém é revertida junto caso a máquina inteira sofra restauração de imagem completa de disco/VM.
- **Âncora 2 — Checkpoint Remoto (`min_local_manifest_seq` em `.dvss`):** detecta restauração integral de imagem de disco assim que o cliente sincroniza com um provedor remoto honesto (`remote.min_local_manifest_seq > local`).
- **Salvaguarda 3 — Proteção Não-Destrutiva por `gc_tombstones` *(não detecta rollback)*:** proíbe o GC local de apagar qualquer arquivo `.devosenc` válido em `store/` que não esteja explicitamente registrado em `gc_tombstones` com `0` referências em `file_versions`, `backup-manifest.json` e `remote_snapshot_object_refs` (`ACTIVE`/`RETAINED`), catalogando órfãos desconhecidos como `newerOrphanBlobs` para recuperação.

| Cenário Operacional / Adversarial | Rollback é Detectado? | Destino dos Blobs `.devosenc` Mais Novos em `store/` |
| :--- | :--- | :--- |
| **1.** Reversão manual/maliciosa de `$DATA_DIR` com Keyring do SO ativo | **SIM** (`MonotonicAnchorPort` dispara `LOCAL_STATE_ROLLBACK_DETECTED`) | GC e poda suspensos (*fail-closed*) + blobs 100% preservados |
| **2.** Reversão de `$DATA_DIR` offline em host sem Keyring do SO ativo | **NÃO** enquanto permanecer offline | **100% preservados** pela Salvaguarda 3 (`gc_tombstones` bloqueia exclusão de `.devosenc` fora de tombstones) |
| **3.** Restauração integral de imagem de disco/VM seguida de conexão a provedor remoto íntegro | **SIM** na pré-checagem (`remote.min_local_manifest_seq > local` → `LOCAL_STATE_ROLLBACK_DETECTED`) | Exclusões locais e remotas (`remote_deletions_suspended = 1`) suspensas até reconciliação |
| **4.** Restauração integral de imagem de disco/VM totalmente offline (ou com replay remoto do mesmo ponto) | **NÃO** (estado indistinguível do instante histórico da imagem) | Blobs anteriores à imagem intactos; quaisquer blobs extras em `store/` (ex.: em volume separado) preservados por `gc_tombstones` |

---

## 8. Deduplicação Concorrente e Protocolo Transacional Multi-Arquivo em 9 Passos

### 8.1 Deduplicação Concorrente Determinística (`BEGIN IMMEDIATE` + `idx_content_verified_sha256`)

Quando dois workers importam em paralelo arquivos com o mesmo `plaintext_sha256`:
1. Cada worker copia seu arquivo aberto (`PhysicalFileId` fixado) para um temporário exclusivo `.partial` em `store/managed/`, executa `fsync`, relê conferindo `SHA-256` e confirma no descritor aberto que `(physical_file_id, size, mtime)` da origem não mudaram durante a leitura.
2. Na promoção, adquire transação **`BEGIN IMMEDIATE`** no writer SQLCipher e consulta `content_objects WHERE plaintext_sha256 = ?1`:
   - Se já existir registro `local_state = 'VERIFIED'` (unicidade garantida por `idx_content_verified_sha256`) com blob físico íntegro em disco: aponta `file_versions` e `local_file_sources` para o `object_id` existente, faz `COMMIT` e remove seu `.partial`;
   - Se existir registro `CORRUPTED` ou `MISSING_BLOB` ainda referenciado em `backup-manifest.json` ou snapshots `RETAINED`: cria **novo `object_id`** (registrando o antigo em `gc_tombstones` com razão `'REPLACED_CORRUPTED'` para limpeza somente após expirarem todas as referências históricas, sem quebrar backups antigos);
   - Caso contrário: promove `.partial` via `atomic_rename_noreplace` + `fsync` do diretório pai e faz `COMMIT` como `VERIFIED`.

### 8.2 Protocolo Transacional Multi-Arquivo em 9 Passos (`operation_journal` + `swap-journal.json`)

Operações que coordenam múltiplos artefatos em disco (`encrypt_batch`, `storage_restore_local_catalog_backup`, `replace_storage_only`, `adopt_remote`) seguem os 9 passos idempotentes abaixo. Quando o próprio `storage.sqlite` será substituído, antes de entrar em `COMMITTING_SWAP` o Rust grava em `staged.sqlite` a linha `db_generation_meta(id = 1, vault_id, last_op_id = op_id, manifest_seq, schema_version)`, calcula `expectedNewDbSha256` e grava `<devos-data>/db/swap-journal.json` (`0600`/DACL + `fsync`) contendo `{ opId, prevDbSha256, expectedNewDbSha256, expectedVaultId, expectedManifestSeq, expectedSchemaVersion }`:

| Passo / `phase_state` | Operação Persistida antes da Transição | Recuperação Idempotente no Boot / Desbloqueio após Queda |
| :--- | :--- | :--- |
| **Passos 1–2 · `PREPARING`** | Registra `op_id` no journal e cria artefatos temporários (`.partial` / `staged.sqlite`). | Remove `.partial` / `staged.sqlite` órfãos; estado ativo anterior permanece intacto; marca `ROLLED_BACK`. |
| **Passos 3–4 · `STAGED_VERIFIED`** | Executa `fsync` no novo artefato e valida 100% (dry-run de tags GCM em `.devosenc` ou os 3 pragmas SQLCipher + `db_generation_meta` + `swap-journal.json`). | Antes do swap: remove artefato staged sem perda de dados (em `encrypt_batch`, `store/managed/` segue intacto e a próxima execução gera nova `(FEK, nonce_prefix)`). |
| **Passos 5–6 · `COMMITTING_SWAP`** | Fecha conexões SQLCipher ativas → move banco/artefato anterior para `previous` (`archived-storage-<ts>/`) → instala novo artefato atomicamente + `fsync` da pasta. | Verifica `storage.sqlite` contra os 3 pragmas **E** contra `db_generation_meta == (opId, expectedVaultId, expectedManifestSeq, expectedSchemaVersion)` do `swap-journal.json`: se ambos baterem, **avança** para o Passo 7 (jamais desfaz swap já efetivado); se ausente ou ainda contiver `prevDbSha256`/geração anterior, restaura `previous` validando `prevDbSha256`. |
| **Passos 7–8 · `UPDATING_MANIFEST`** | Gera backup SQLCipher + grava `backup-manifest.json` (`manifestSeq + 1`, HMAC `0x14`) + atualiza `last_manifest_seq` em `storage_vault_header`, `storage-header.bak.json` e `MonotonicAnchorPort`. | Reexecuta de modo idempotente a gravação do manifesto e sincronização de `last_manifest_seq` antes de liberar workers ou qualquer remoção pós-lote. |
| **Passo 9 · `COMPLETED`** | Remove temporários, `swap-journal.json` e cópias `store/managed/` do lote já cobertas pelo backup autenticado, marcando `COMPLETED`. | Estado consistente; nenhuma ação pendente. |

---

## 9. Operações Seguras de Arquivo, Preview Unificado, Publicação Pública e Restauração

### 9.1 Travessia Ancestral Segura (`SYS_openat2` / `openat` / Win32 Handles) e Anti-Hardlink

Implementada em `src-tauri/src/modules/ipfs/content.rs` na Etapa 0 e compartilhada com `src-tauri/src/shared/fs_atomic.rs` na Fase 1A, toda abertura de arquivo externo ou destino de exportação/download obedece às 4 regras normativas:
1. **Denylist *Fail-Closed* (Comparação *Case-Exact* OU *Case-Folded*):** bloqueia qualquer origem ou destino dentro de `dirs::data_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}` (+ `dirs::data_local_dir()` no Windows e `app_handle.path().app_data_dir()` registrado via `register_runtime_app_data_dir` no boot em `lib.rs:180`), `dirs::config_dir()/{devos, br.aspp.devos.node, br.aspp.devos.cockpit}`, `dirs::home_dir().join(".ipfs")` e `std::env::var_os("IPFS_PATH")`. Rejeita se casar por bytes exatos **ou** por *case-folding* Unicode/ASCII (protegendo volumes APFS e NTFS independentemente de configuração *case-sensitive* por volume).
2. **Proteção de Toda a Cadeia de Diretórios Ancestrais (Não Apenas o Componente Folha):**
   - **Linux:** invoca diretamente `libc::syscall(libc::SYS_openat2, root_fd, rel_cstr, &how as *const OpenHow, core::mem::size_of::<OpenHow>())` com struct local `#[repr(C)] struct OpenHow { flags: u64, mode: u64, resolve: u64 }` usando `RESOLVE_NO_SYMLINKS | RESOLVE_NO_MAGICLINKS` (e `RESOLVE_BENEATH` para subárvores internas ancoradas em `anchor_dirfd`). Caso o kernel retorne `ENOSYS`, executa fallback de caminhada progressiva componente a componente via `libc::openat(cur_fd, seg, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)`, finalizando a folha sem `O_NONBLOCK` residual, exigindo `S_IFREG` e validando `/proc/self/fd/<fd>` contra toda a denylist.
   - **macOS:** caminhada progressiva componente a componente via `libc::openat(..., O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)`, abertura da folha com `O_NOFOLLOW | O_CLOEXEC` e revalidação do caminho real do kernel diretamente sobre o `fd` aberto via `libc::fcntl(fd, libc::F_GETPATH, ...)`.
   - **Windows:** caminhada dos ancestrais abrindo handles com `FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT` (rejeitando `FILE_ATTRIBUTE_REPARSE_POINT` em cada nível), abertura única da folha com `FILE_FLAG_OPEN_REPARSE_POINT` (rejeitando reparse points e objetos não regulares via `GetFileInformationByHandle`) e chamada obrigatória a `GetFinalPathNameByHandleW(handle, ..., FILE_NAME_NORMALIZED | VOLUME_NAME_DOS)` sobre o handle aberto para validar contra toda a denylist.
3. **Identidade Física Anti-Hardlink (`PhysicalFileId`) sobre o Descritor Aberto:** extrai `PhysicalFileId::Unix { dev, ino }` ou `PhysicalFileId::Windows { volume_serial_number, file_id_128 }` (`GetFileInformationByHandleEx(..., FileIdInfo, ...)`) do próprio descritor aberto e recusa qualquer coincidência com o conjunto de arquivos internos sensíveis (`devos_vault.sqlite*`, `real_estate.sqlite*`, `storage.sqlite*`, `storage-header*.json`, `backup-manifest.json`, `swap-journal.json`, `managed-pins.json*`, `db/backups/*`, `~/.ipfs/config`, `~/.ipfs/keystore/*`).
4. **Conversão Zero-TOCTOU:** o exato `std::fs::File` validado é consumido diretamente (ex.: `tokio::fs::File::from_std(file)`), sendo **terminantemente proibido** reabrir o caminho após a validação.

### 9.2 Scanner Endurecido (`scanner.rs` — Fase 1B)

1. Usa exclusivamente `symlink_metadata` / travessia sem seguir symlinks nem junções/reparse points NTFS (`FILE_ATTRIBUTE_REPARSE_POINT`).
2. Aceita apenas arquivos regulares (`is_file()`): ignora FIFOs/named pipes, sockets Unix, block/character devices e placeholders de nuvem não hidratados (`FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS` / `FILE_ATTRIBUTE_OFFLINE`, marcando `CLOUD_PLACEHOLDER_SKIPPED`).
3. Registra `device_fs_id` (`st_dev` / `VolumeSerialNumber`) da raiz monitorada e **não cruza fronteiras de ponto de montagem** (`/proc`, `/sys`, `/dev`, montagens SMB/NFS aninhadas).
4. Impõe profundidade máxima `<= 64` níveis, gravação em lotes de `500` itens por transação, preservação do `OsString` nativo e sanitização de nomes reservados do Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`) na exportação.

### 9.3 Exclusão Segura do Arquivo Original (`storage_remove_original_source` — Fase 3)

Exige simultaneamente: **(a)** vínculo local ativo `local_file_sources.link_state == 'LINKED_VERIFIED'` com `source_device_id == storage_vault_header.writer_device_id` (bloqueando arquivos restaurados `UNLINKED_RESTORED`); **(b)** blob `.devosenc` local íntegro + `>= 1` réplica remota verificada por `ciphertext_sha256` + snapshot remoto confirmado + `recovery_confirmed == 1` + `confirmedCloudPropagation` caso a raiz pertença a OneDrive/Dropbox/iCloud:
1. **Windows (Exclusão Vinculada Diretamente ao Handle):**
   - Abre o arquivo original com `CreateFileW` (`GENERIC_READ | DELETE`, `FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE`, `FILE_FLAG_OPEN_REPARSE_POINT`), valida cadeia ancestral, `GetFinalPathNameByHandleW` e `FILE_ID_INFO == local_file_sources.physical_file_id`;
   - **Copia** (nunca move!) os bytes a partir desse handle para `<devos-data>/quarantine/<op_id>.tmp` (fora de pastas sincronizadas em nuvem) conferindo `SHA-256 == content_objects.plaintext_sha256` + `fsync` (se divergir, apaga apenas o `.tmp` de quarentena e aborta com `ORIGINAL_MODIFIED_SINCE_IMPORT` sem tocar no original);
   - Reconfirma `size` e `LastWriteTime` no handle aberto, registra no `operation_journal` e marca a exclusão **diretamente sobre o handle aberto** via `SetFileInformationByHandle(..., FileDispositionInfoEx, FILE_DISPOSITION_FLAG_DELETE | FILE_DISPOSITION_FLAG_POSIX_SEMANTICS)` (com fallback `FileDispositionInfo`), atualizando `link_state = 'REMOVED'` e só após `COMMIT` removendo a quarentena.
2. **Unix — Linux e macOS (`dirfd` Confiável Estrito + `openat` + `fstatat` + `unlinkat`):**
   - Abre o diretório pai `dirfd` por travessia ancestral segura sem symlinks (`SYS_openat2` / `openat` progressivo) e **valida obrigatoriamente as condições de confiança em `libc::fstat(dirfd)`**:
     - `dir_stat.st_uid == unsafe { libc::geteuid() }` (o diretório pai pertence ao próprio usuário efetivo); **E**
     - **`(dir_stat.st_mode & 0o022) == 0`** (rejeitando **tanto** diretórios graváveis por grupo `0o020` **quanto** diretórios graváveis por outros `0o002`!).
     - Se qualquer uma dessas duas condições falhar, **aborta imediatamente com `STORAGE_ERR_UNTRUSTED_PARENT_DIR`** orientando o usuário a remover o arquivo manualmente.
   - Em diretório pai confiável: abre a folha via `libc::openat(dirfd, basename, libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC)`, confirma `(dev, ino) == local_file_sources.physical_file_id`, copia a partir do `fd` para `<devos-data>/quarantine/<op_id>.tmp` validando `SHA-256 == plaintext_sha256` + `fsync`, revalida `libc::fstatat(dirfd, basename, ..., libc::AT_SYMLINK_NOFOLLOW)` == `(dev, ino, size, mtime)`, executa `libc::unlinkat(dirfd, basename, 0)` + `libc::fsync(dirfd)`, faz `COMMIT` de `link_state = 'REMOVED'` e apaga a quarentena *(mantendo declarada na Seção 4 a micro-janela POSIX residual apenas para processos do mesmo `uid`)*.

### 9.4 Preview Unificado por Capability Tokens (`devos-preview://<256b-token>` — Fase 2)

- **Zero Conteúdo em Claro no IPC:** `storage_get_preview_descriptor` **jamais** retorna `textContent` ou bytes de arquivo pelo canal IPC; seu contrato único é:
  ```ts
  export interface StoragePreviewDescriptor {
    mode: 'protocol' | 'unsupported';
    previewUrl?: string; // devos-preview://localhost/<64_hex> (Unix) | http://devos-preview.localhost/<64_hex> (Win)
    expiresUtc?: string;
    mimeType: string;
  }
  ```
- **Capability Tokens Não-Enumeráveis e Ciclo de Vida:** gera `32 bytes` (`256 bits`) via `OsRng` (`64` caracteres hex), sem `fileId` nem `object_id` na URL; vinculado em RAM (`MonotonicClock`) a `(vault_epoch, object_id, allowed_mime, created_instant, last_access_instant)`, com **TTL `10 minutos`**, máx. **`8` sessões simultâneas** (LRU) e **revogação total instantânea no Passo 1 de `lock_all_sessions()`** (além de limpeza imediata na UI ao mudar `vaultEpoch` ou receber `storage://vault-locked`).
- **Formatos Suportados, `Range 206` em $O(1)$ e Guardas Anti-Exploit:**
  - Serve imagens raster (`PNG`, `JPEG`, `WEBP`, `GIF`, `BMP`), documentos `PDF`, mídia (`MP4`, `WEBM`, `MP3`, `WAV`, `OGG` com suporte a HTTP `Range 206` calculando o bloco de `1 MiB` em $O(1)$ sob `StorageKeyLease` e `GlobalMemoryBudget`) e **texto puro** (`text/plain; charset=utf-8`, limitado a janela segura `<= 2 MiB`, renderizado via `<pre>{text}</pre>` sem `innerHTML`).
  - **Cabeçalhos HTTP obrigatórios:** `Access-Control-Allow-Origin: <origem exata da WebView>`, `Access-Control-Allow-Headers: Range`, `Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges`, **`Cache-Control: no-store, no-cache, must-revalidate`**, `Pragma: no-cache`, `X-Content-Type-Options: nosniff` e `Content-Security-Policy: default-src 'none'; sandbox`.
  - **Guarda contra *image bombs*:** inspeciona o cabeçalho de dimensões nos primeiros bytes decifrados e bloqueia imagens com largura ou altura `> 16_384 px` ou área `> 100 megapixels`.
  - **Bloqueio de formatos ativos e endurecimento PDF.js:** `.html`, `.xhtml`, `.svg` e `.xml` são recusados por *magic bytes* e extensão (`mode: 'unsupported'`); `pdfjs-dist` (`6.5.438`) roda obrigatoriamente com `enableXfa: false` e `maxImageSize: 100_000_000` (`100 MP`), pois `enableScripting`/`isEvalSupported` foram removidos nessa versão da biblioteca.

### 9.5 Os Dois Caminhos Formais de `ipfs_publish_public`

`ipfs_publish_public({ fileId?: string, pin: boolean })` separa rigorosamente arquivos externos e arquivos sob custódia:
1. **Caminho A — Arquivo Externo (`fileId == None`, CONCLUÍDO no Saneamento):**
   - Seleciona o arquivo via `DialogPort`; rejeita extensões `.devosvault`, `.dvbackup` e `.devosenc`; executa travessia ancestral anti-symlink + denylist + `PhysicalFileId`; exibe modal nativo com nome real, tamanho e aviso de publicação pública irreversível; faz streaming via `TokioFile::from_std` ao Kubo.
2. **Caminho B — Item sob Custódia (`fileId == Some(id)`, Fase 1B para `PLAIN_MANAGED` e Fase 2 para `ENCRYPTED`, exclusivo DevOS Node):**
   - **Proibição absoluta de publicar ciphertext `.devosenc` bruto.**
   - Se `PLAIN_MANAGED`: abre `store/managed/<blob>` via `fs_atomic`, exibe confirmação nativa com `<display_name>` e transmite ao Kubo conferindo `plaintext_sha256`.
   - Se `ENCRYPTED` (protocolo em 4 regras contra falha parcial):
     1. **Pré-validação local 100% (*dry-run* GCM) antes de abrir conexão com o Kubo:** percorre todos os blocos de `1 MiB` do `.devosenc` sob `StorageKeyLease` (`ZeroizingAes256Gcm`), autenticando todas as tags GCM, o último bloco `last_flag == 0x01` e `SHA-256 == content_objects.plaintext_sha256` em memória (garantindo que nenhuma corrupção local interrompa um upload já iniciado).
     2. **Confirmação nativa reforçada:** alerta explicitamente que `<display_name>` está criptografado no cofre e que confirmar irá **decifrar uma cópia em trânsito e publicá-la EM TEXTO CLARO permanentemente na rede pública IPFS**.
     3. **Streaming em RAM sem arquivo temporário em disco:** decifra bloco a bloco (`1 MiB`) sob `StorageKeyLease` e `GlobalMemoryBudget` diretamente para `/api/v0/add?pin=false`, revalidando o `SHA-256` dos bytes enviados; **somente após** resposta HTTP `200` com CID válido e hash idêntico, executa `pin_add` (se `pin == true`) e insere registro em `public_publications`.
     4. **Limpeza em falha de rede no Passo 3:** nenhum `pin_add` nem gravação em `public_publications` ocorre; se `DaemonManager::is_exclusive_devos_repo() == true`, dispara `/api/v0/repo/gc` *best-effort* para remover blocos UnixFS parciais não-pinados (jamais acionando `repo/gc` automático em repositório Kubo externo compartilhado do usuário).

### 9.6 Restauração Multi-Provedor e União Discriminada `RestoreTargetPolicy`

```ts
export type RestoreTargetPolicy =
  | { targetVaultPolicy: 'clean'; newMasterPassword: string }
  | { targetVaultPolicy: 'replace_storage_only' };
```

- **`clean`:** exige `newMasterPassword` validada por `validate_setup_password` (`>= 12` caracteres) e recusa execução se já existir `devos_vault.sqlite` ou `storage.sqlite` na máquina.
- **`replace_storage_only`:** **rejeita** `newMasterPassword` no contrato (`#[serde(deny_unknown_fields)]`); preserva 100% de `devos_vault.sqlite` (carteiras e DIDs), exige cofre aberto caso existam carteiras/DIDs locais (`LOCAL_WALLETS_OR_DIDS_PRESENT`), arquiva o Storage anterior + `storage-header-archived.json`, regenera `writer_device_id` local se restaurado de outra máquina e re-embrulha a `SMK` restaurada com a `DEK` ativa.
- **Integridade referencial multi-provedor garantida:** como `volumes('internal')` e ambos `provider_configs('google_drive', 'ipfs_psa')` são pré-semeados antes da importação das 6 tabelas portáteis, restaurar pelo Google Drive um snapshot que também referencia réplicas `ipfs_psa` (ou objetos originalmente salvos em volume externo na outra máquina) nunca viola FKs; objetos exclusivos de snapshots `RETAINED` são pré-registrados como `MISSING_BLOB` antes de popular `remote_snapshot_object_refs`.

---

## 10. Referência Completa de Contratos IPC, Eventos, Códigos de Erro e Variáveis de Ambiente

### 10.1 Todos os 55 Comandos do Storage v1 (`node-storage.json`) + Comandos Base/IPFS (`desktop-vault.json`)

*(Todos os comandos abaixo estão **`[CONCLUÍDO]`** e em paridade 1:1 estrita entre `build.rs`, `lib.rs`, `capabilities/*.json`, handlers Rust e bridges TypeScript — **zero comandos stub**.)*

#### A) Comandos IPFS & Cofre Compartilhados (`desktop-vault.json` — Node & Cockpit)

| Status | Comando IPC | Payload de Entrada | Payload de Retorno |
| :--- | :--- | :--- | :--- |
| **`[CONCLUÍDO]`** | `ipfs_publish_public` *(Caminho A em ambas; Caminho B `fileId` exclusivo Node)* | `{ fileId?: string, pin: boolean }` | `{ cancelled?: boolean, publication?: PublicPublicationRecord }` |
| **`[CONCLUÍDO]`** | `ipfs_download_public_native` *(VaultSession obrigatória)* | `{ cid: string, expectedSha256?: string }` | `{ cancelled?: boolean, result?: IpfsDownloadResult }` |
| **`[CONCLUÍDO]`** | `ipfs_pin_cid` *(VaultSession obrigatória)* | `{ cid: string, recursive: boolean }` | `IpfsPinResult` |
| **`[CONCLUÍDO]`** | `ipfs_unpin_cid` *(VaultSession + `validate_cid` pré-modal + trava CIDv0↔v1 no Node)* | `{ cid: string, recursive: boolean, forceExternalUnpin?: boolean, confirmSharedRepoUnpin?: boolean }` | `{ cancelled?: boolean, result?: IpfsUnpinResult }` |
| **`[CONCLUÍDO]`** | `ipfs_verify_cid_custody` / `ipfs_verify_all_pins` *(VaultSession)* | `{ cid: string, expectedSha256?: string }` / `{}` | `IpfsCidCustodyStatus` / `IpfsAllPinsVerifyResult` |
| **`[CONCLUÍDO]`** | `ipfs_list_managed_pins` *(VaultSession; fallback `managed-pins.json` no Cockpit)* | `{}` | `ManagedPinRecord[]` |
| **`[CONCLUÍDO]`** | `ipfs_query_providers` / `execute_storage_proof` *(VaultSession)* | `{ cid: string }` / `StorageProofChallenge` | `IpfsProvidersResult` / `StorageProofResponse` |
| **`[CONCLUÍDO]`** | `ipfs_start_daemon` / `ipfs_stop_daemon` / `ipfs_restart_daemon` *(VaultSession + semver `>= 0.43.0`)* | `{}` | `IpfsDaemonStatus` |
| **`[CONCLUÍDO]`** | `get_ipfs_daemon_status` / `ipfs_get_bandwidth_stats` / `ipfs_get_swarm_peers` *(telemetria passiva loopback)* | `{}` | `IpfsDaemonStatus` / `IpfsBandwidthStats` / `IpfsSwarmPeersSnapshot` |
| **`[CONCLUÍDO]`** | `export_vault_backup_native` / `restore_vault_backup_native` *(`spawn_blocking`, preserva `SMK`)* | `{ masterPassword: string }` / `{ masterPassword: string, backupPassword?: string }` | `{ cancelled?: boolean, ok?: boolean, bytes?: number }` |
| **`[CONCLUÍDO]`** | `select_spreadsheet_file` *(exclusivo `cockpit-real-estate`)* | `{}` | `string \| null` |

#### B) Todos os 55 Comandos Exclusivos do DevOS Node (`node-storage.json`)

| Status / Origem | Comando IPC | Payload de Entrada | Payload de Retorno |
| :--- | :--- | :--- | :--- |
| **`[CONCLUÍDO — F1A]`** | `storage_get_status` | `{}` | `StorageRuntimeStatus` |
| **`[CONCLUÍDO — F1A]`** | `storage_list_folders` / `storage_create_folder` / `storage_delete_folder` | `{ parentId?: string }` / `{ name: string, parentId?: string }` / `{ folderId: string, recursiveToTrash: boolean }` | `VaultFolderSummary[]` / `VaultFolderSummary` / `DeleteFolderResult` |
| **`[CONCLUÍDO — F1A]`** | `storage_list_files` *(paginado `limit <= 200`)* | `ListFilesFilter` | `PaginatedVaultFiles` |
| **`[CONCLUÍDO — F1A]`** | `storage_import_files_native` / `storage_import_new_version_native` | `{ folderId: string }` / `{ fileId: string }` | `NativeImportJobResponse` |
| **`[CONCLUÍDO — F1A]`** | `storage_list_local_catalog_backups` / `storage_restore_local_catalog_backup` | `{}` / `{ backupId: string }` | `LocalCatalogBackupItem[]` / `RestoreLocalCatalogBackupResult` |
| **`[CONCLUÍDO — F1A]`** | `storage_list_jobs` / `storage_pause_queue` / `storage_resume_queue` | `{ activeOnly?: boolean }` / `{}` / `{}` | `StorageJobItem[]` / `QueuePauseResponse` / `QueuePauseResponse` |
| **`[CONCLUÍDO — F1A]`** | `storage_cancel_job` / `storage_retry_job` / `storage_verify_integrity` | `{ jobId: string }` / `{ jobId: string }` / `{ scope: IntegrityVerifyScope }` | `JobMutationResponse` / `JobMutationResponse` / `EnqueuedJobResponse` |
| **`[CONCLUÍDO — F1B]`** | `storage_get_overview` / `storage_get_activity_series` | `{}` / `{ period: StorageActivityPeriod }` | `StorageOverview` / `StorageActivitySeries` |
| **`[CONCLUÍDO — F1B]`** | `storage_pick_roots_native` / `storage_scan_roots` / `storage_import_discovered` | `{}` / `{ maxDepth?: number }` / `{ folderId: string, discoveredIds: string[] }` | `RootSelectionResponse` / `ScanRootsResult` / `NativeImportJobResponse` |
| **`[CONCLUÍDO — F1B]`** | `storage_toggle_favorite` / `storage_rename_item` / `storage_move_items` | `{ itemType, itemId, isFavorited }` / `{ itemType, itemId, newName }` / `{ fileIds, folderIds, targetFolderId }` | `ToggleFavoriteResult` / `RenameItemResult` / `MoveItemsResult` |
| **`[CONCLUÍDO — F1B]`** | `storage_list_file_versions` / `storage_delete_old_versions` / `storage_list_public_publications` | `{ fileId: string }` / `{ fileId: string, keepLatestCount: number }` / `{}` | `FileVersionItem[]` / `DeleteOldVersionsResult` / `PublicPublicationItem[]` |
| **`[CONCLUÍDO — F2]`** | `storage_encrypt_items` / `storage_export_file_native` | `{ fileIds?: string[], folderIds?: string[] }` / `{ fileId: string, version?: number }` | `EnqueuedJobResponse` / `NativeExportFileResponse` |
| **`[CONCLUÍDO — F2]`** | `storage_get_preview_descriptor` *(zero `textContent` em IPC)* | `{ fileId: string, version?: number }` | `StoragePreviewDescriptor` |
| **`[CONCLUÍDO — F2]`** | `storage_trash_files` / `storage_restore_from_trash` / `storage_purge_trash` | `{ fileIds }` / `{ fileIds }` / `{ fileIds?, confirmOnlyCopy }` | `TrashFilesResult` / `RestoreFromTrashResult` / `PurgeTrashResult` |
| **`[CONCLUÍDO — F2]`** | `vault_generate_storage_recovery_key` / `vault_confirm_storage_recovery_key` | `{ masterPassword }` / `{ sessionId, wordChecks }` | `GenerateRecoveryKeyResponse` / `ConfirmRecoveryKeyResponse` |
| **`[CONCLUÍDO — F2]`** | `vault_begin_recovery_key_rotation` / `vault_confirm_recovery_key_rotation` / `vault_cancel_recovery_key_rotation` | `{ masterPassword }` / `{ rotationId, wordChecks }` / `{ rotationId }` | `BeginRecoveryRotationResponse` / `ConfirmRecoveryRotationResponse` / `CancelRecoveryRotationResponse` |
| **`[CONCLUÍDO — F2]`** | `storage_export_local_vault_backup_native` / `restore_from_local_backup_native` | `{ includeEncryptedOnlyConfirm }` / `{ recoveryWords, targetVaultPolicy, newMasterPassword? }` | `ExportDvbackupResult` / `RestoreFromLocalBackupResult` |
| **`[CONCLUÍDO — F3]`** | `storage_connect_google_drive` / `storage_disconnect_provider` | `{ consentAccepted }` / `{ provider, purgePendingQueue? }` | `ConnectProviderResponse` / `DisconnectProviderResponse` |
| **`[CONCLUÍDO — F3]`** | `storage_sync_items` / `storage_resolve_conflict` / `storage_expire_retained_snapshots` | `{ fileIds?, folderIds?, providers? }` / `{ provider, resolution }` / `{ provider, keepLatestOnly? }` | `SyncItemsResult` / `ResolveConflictResult` / `ExpireRetainedSnapshotsResult` |
| **`[CONCLUÍDO — F3]`** | `storage_remove_original_source` / `storage_relink_original_source_native` | `{ fileId, confirmedCloudPropagation }` / `{ fileId }` | `RemoveOriginalSourceResponse` / `RelinkOriginalSourceResponse` |
| **`[CONCLUÍDO — F3]`** | `restore_begin_google_drive` / `restore_inspect_remote_snapshot` / `restore_execute_from_session` / `restore_cancel_session` | `{ consentAccepted }` / `{ sessionId }` / `{ sessionId, recoveryWords, targetVaultPolicy, newMasterPassword?, selectedSnapshotId? }` / `{ sessionId }` | `RestoreBeginResponse` / `RemoteRestoreInspectionResult` / `RemoteRestoreExecuteResult` / `RestoreCancelResponse` |
| **`[CONCLUÍDO — F4]`** | `storage_connect_asppibra_provider` / `restore_begin_asppibra_provider` | `{ consentAccepted: boolean }` / `{ snapshotLabel?: string, consentAccepted: boolean }` | `ConnectAsppibraProviderResponse` / `RestoreBeginAsppibraResponse` |
| **`[CONCLUÍDO — F5]`** | `storage_list_volumes` / `storage_rescan_volumes` / `storage_relocate_blobs_native` | `{}` / `{}` / `{ sourceVolumeId: string }` | `VolumeInfo[]` / `VolumeInfo[]` / `RelocateBlobsResponse` |

### 10.2 Eventos Assíncronos Tauri (Rust → Frontend)

- **Permissões ACL (`capabilities/desktop-vault.json`):** exclusivamente `"core:event:allow-listen"` e `"core:event:allow-unlisten"` (**proibido** `core:event:allow-emit` ou `core:event:default`).
- **`storage://job-progress`** → `{ jobId, jobType, processedBytes, totalBytes, processedItems, totalItems, state }`
- **`storage://catalog-updated`** → `{ reason: 'import' | 'encrypt' | 'trash' | 'sync' | 'conflict' | 'restore' | 'rename' | 'move' | 'delete_folder' | 'prune_versions' }`
- **`storage://provider-alert`** → `{ provider, code: 'QUOTA_EXCEEDED' | 'TOKEN_REVOKED' | 'CONFLICT' | 'WRITER_LEASE_SUPERSEDED' | 'LOCAL_STATE_ROLLBACK_DETECTED' | 'OFFLINE_VOLUME' | 'STALE_REMOTE' | 'ROTATION_SYNC_PENDING' | 'SNAPSHOT_TOO_LARGE' | 'BACKUP_MANIFEST_CORRUPTED' | 'REMOTE_DELETIONS_SUSPENDED', message }` *(zero PII, nomes de arquivos ou caminhos locais)*
- **`storage://vault-locked`** → `{ pausedJobsCount: number, reason: 'manual' | 'inactivity' | 'maintenance' }`

### 10.3 Tabela Consolidada de Códigos de Erro (`src/platform/tauri/core/tauri-errors.ts`)

| Código / Prefixo | Categoria `IpcErrorCode` | O que Significa em Linguagem Simples | Ação Recomendada ao Usuário / Operador |
| :--- | :--- | :--- | :--- |
| `STORAGE_ERR_VAULT_LOCKED` | `PERMISSION_DENIED_ERROR` | O cofre está trancado. | Desbloquear a sessão com a senha mestre. |
| `STORAGE_ERR_UNTRUSTED_PARENT_DIR` | `PERMISSION_DENIED_ERROR` | A pasta do arquivo original pertence a outro usuário ou é gravável por grupo/outros (`0o775`/`0o777`). | Remover o arquivo original manualmente pelo sistema operacional. |
| `STORAGE_ERR_SSRF_BLOCKED` | `PERMISSION_DENIED_ERROR` | Tentativa de conexão HTTP bloqueada pela política anti-SSRF/proxy/redirect `302`. | Verificar endpoint institucional homologado (nunca usar HTTP ou IP privado). |
| `TOKEN_REVOKED` | `PERMISSION_DENIED_ERROR` | Autorização OAuth ou sessão do provedor expirou/foi revogada (`401`). | Reconectar o provedor pela tela de Armazenamento. |
| `STORAGE_ERR_CRYPTO` | `CRYPTO_ERROR` | Falha de autenticação AEAD, senha mestre incorreta ou envelope inválido. | Conferir senha mestre / 24 palavras ou restaurar de backup íntegro. |
| `BACKUP_MANIFEST_CORRUPTED` | `CRYPTO_ERROR` | O HMAC do `backup-manifest.json` não conferiu; GC bloqueado preventivamente. | Não apagar arquivos; executar diagnóstico ou restaurar `.dvbackup`. |
| `LOCAL_STATE_ROLLBACK_DETECTED` | `CRYPTO_ERROR` | Regressão detectada no `manifestSeq` em relação ao keyring ou snapshot remoto. | Revisar estado da máquina/imagem de disco antes de liberar exclusões. |
| `STORAGE_ERR_NOT_FOUND` | `NOT_FOUND_ERROR` | Arquivo, pasta, volume, versão ou sessão temporária não encontrados/expirados. | Atualizar a lista ou reiniciar a sessão efêmera. |
| `STORAGE_ERR_VALIDATION` | `VALIDATION_ERROR` | Entrada inválida (nome, política de restore, consentimento não marcado, etc.). | Corrigir os campos e tentar novamente. |
| `STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED` | `BUSINESS_ERROR` | Nenhum provedor remoto está habilitado para esta verificação. | Conectar Google Drive ou ASPPIBRA Managed. |
| `STORAGE_ERR_FOLDER_NOT_EMPTY` | `BUSINESS_ERROR` | A pasta ainda possui arquivos/subpastas. | Confirmar envio recursivo para a lixeira. |
| `STORAGE_ERR_SYSTEM_FOLDER` | `BUSINESS_ERROR` | Tentativa de remover uma pasta reservada do sistema. | Operação recusada automaticamente. |
| `STORAGE_ERR_JOB_STATE` | `BUSINESS_ERROR` | Transição inválida de estado da tarefa (ex.: tentar cancelar job já concluído). | Atualizar a fila de tarefas. |
| `STORAGE_ERR_PROVIDER_CONFIG` | `BUSINESS_ERROR` | Variável de ambiente obrigatória do provedor não configurada. | Configurar `DEVOS_GOOGLE_DRIVE_CLIENT_ID` ou `DEVOS_ASPPIBRA_STORAGE_API_URL`. |
| `STORAGE_ERR_CUSTODY_LOCKED` | `BUSINESS_ERROR` | Tentativa de desfixar (`unpin`) CID protegido (incluindo equivalente CIDv0↔v1) em `sync_replicas` ou `remote_snapshots`. | Manter o pin enquanto estiver sob custódia ativa ou retida. |
| `STORAGE_ERR_KUBO_VERSION` | `BUSINESS_ERROR` | Binário Kubo instalado está abaixo do mínimo exigido (`>= 0.43.0`). | Atualizar o Kubo para versão `0.43.0` ou superior. |
| `STORAGE_ERR_VOLUME_OFFLINE` | `BUSINESS_ERROR` | O volume externo que guarda o blob está desconectado (`OFFLINE_VOLUME`). | Reconectar o HD/SSD e clicar em **Reescanear volumes**. |
| `STORAGE_ERR_VOLUME_FILE_TOO_LARGE` | `BUSINESS_ERROR` | O blob ultrapassa o teto do filesystem destino (ex.: `4 GiB - 1` do FAT32). | Selecionar volume `exFAT`, `NTFS`, `ext4`, `btrfs`, `xfs` ou `APFS`. |
| `REMOTE_DELETIONS_SUSPENDED` | `BUSINESS_ERROR` | Exclusões remotas travadas por conflito *Single-Writer* ou alerta de integridade. | Resolver o conflito (`Adotar Remoto` ou `Publicar Local`). |
| `ORIGINAL_MODIFIED_SINCE_IMPORT` | `BUSINESS_ERROR` | O arquivo original mudou no disco após ter sido importado. | Reimportar nova versão ou remover manualmente. |
| `QUOTA_EXCEEDED` | `BUSINESS_ERROR` | Cota de espaço do provedor remoto atingida. | Liberar espaço ou expandir o plano de armazenamento. |
| `SNAPSHOT_TOO_LARGE` | `BUSINESS_ERROR` | Snapshot `.dvss` excede os limites anti-DoS (`64 KiB` header / `128 MiB` compr. / `256 MiB` descompr.). | Reduzir volume de metadados ou verificar integridade do snapshot remoto. |
| `ROTATION_SYNC_PENDING` | *(alerta `storage://provider-alert`)* | Falha parcial ao propagar nova Recovery Key para todos os provedores. | A Recovery Key anterior permanece ativa; reconectar o provedor e concluir a rotação. |
| `STORAGE_ERR_MEMORY_BUDGET` | `STORAGE_ERROR` | Limite global de `64 MiB` em trânsito temporariamente esgotado. | Aguardar conclusão das tarefas ativas e tentar novamente. |

### 10.4 Variáveis de Ambiente Reais do Módulo

| Variável de Ambiente | Onde é Lida | Obrigatória? | Propósito e Regra de Segurança |
| :--- | :--- | :--- | :--- |
| `DEVOS_GOOGLE_DRIVE_CLIENT_ID` | `providers/google_drive.rs` | Para conectar Google Drive | Client ID OAuth 2.0 Desktop (escopo mínimo `drive.file` + PKCE `S256`). Zero valores hardcoded no repositório. |
| `DEVOS_ASPPIBRA_STORAGE_API_URL` | `providers/asppibra_provider.rs` | Para conectar ASPPIBRA Managed | URL HTTPS:443 institucional homologada (ex.: `https://api.asppibra.com/v1/storage`), validada contra `ASPPIBRA_MANAGED_ALLOWED_HOSTS`. |
| `IPFS_PATH` | `modules/ipfs/content.rs` / `daemon.rs` | Opcional (definida pelo usuário) | Automaticamente adicionada à **denylist** *case-exact* e *case-folded* para proteger `config` e `keystore/` do Kubo contra upload/download. |

---

## 11. Plano Executado Fase a Fase e Matriz de *Fault Injection*, Fuzzing e Concorrência

### 11.1 Histórico Verificado de Entregas por Fase (Storage v1 — 100% Concluído)

| Fase | Status | Escopo Real Entregue | Resultado Verificado |
| :--- | :--- | :--- | :--- |
| **Etapa 0 + Saneamento (1 e 2)** | **CONCLUÍDO** (`dc554e9..88d7ca5`) | `libc` simbólico; denylist no boot; travessia ancestral (`SYS_openat2`/`openat`/`F_GETPATH`/Win32 handles) + `PhysicalFileId` + `TokioFile::from_std`; 12 comandos IPFS sob `VaultSession`; `PdfViewerLayout.tsx:330`; CI `ubuntu-latest` + `windows-latest` (Node 22, pnpm 10, Perl + NASM); SQLCipher + `backup`; `DialogPort` sem `dialog:*`; limpeza de mocks e 6 componentes órfãos. | **CI `4/4` VERDE (`88d7ca5`)** · `375 passed; 7 ignored` Rust · `25/25` Vitest (`243`) · `662` `depcruise` (`0` violações). |
| **Fase 1A — Motor Local** | **CONCLUÍDO** (`9c08655..fe79491`) | `SMK` (`0x11..0x14`); Migração 6 + preservação da `SMK` no restore; `StorageSession` + `StorageKeyLease` + `lock_all_sessions()` (7 passos) + auto-lock `15 min` + `GlobalMemoryBudget` `64 MiB`; `fs_atomic.rs`; `storage.sqlite` (`18` tabelas); `backup-manifest.json` (`245B` HMAC `0x14`); `swap-journal.json` (9 passos, fix `FlushFileBuffers` Windows); `15` comandos reais. | **CI `4/4` VERDE (`fe79491`)** · `382 passed; 7 ignored` Rust · `26/26` Vitest (`247`) · `666` `depcruise` (`0` violações). |
| **Fase 1B — Scanner & UI Local** | **CONCLUÍDO** (`ef10f86..226bb98`) | `scanner.rs` endurecido; auto-reparo; CRUD pastas/versões/favoritos/mover; migração idempotente `managed-pins.json → public_publications` + fallback Cockpit; Caminho B `PLAIN_MANAGED`; `11` comandos novos (`26` total); 3 selos honestos; `CockpitIpfsView` isolada em `/devos/ipfs`. | **CI `4/4` VERDE (`226bb98`)** · `387 passed; 7 ignored` Rust · `27/27` Vitest (`251`) · `672` `depcruise` (`0` violações). |
| **Fase 2 — Proteção, Recovery Key, `.dvbackup` & Preview** | **CONCLUÍDO** *(1ª Entrega Comercial)* (`61acdbe..fb10bbb`) | Features `zeroize` fixadas + `ZeroizingAes256Gcm` sem UB; `.devosenc` v1 (`aad_63b`); `SmkRecoveryEnvelope` (`0x10`, RAM `5 min`); `.dvbackup` TAR PAX (`0x16`); `devos-preview://` (`Range 206`, texto `<= 2 MiB`, `enableXfa: false`, `maxImageSize: 100 MP`); Caminho B `ENCRYPTED` com dry-run GCM pré-HTTP; lixeira 2 estágios; `13` comandos novos (`39` total). | **CI `4/4` VERDE (`fb10bbb`)** · `395 passed; 7 ignored` Rust · `27/27` Vitest (`253`) · `674` `depcruise` (`0` violações). |
| **Fase 3 — Google Drive, *Single-Writer* & Original** | **CONCLUÍDO** (`7c6dbe5..15be4e2`) | `zstd = "0.13"`; `ProviderEndpointValidator` (`.no_proxy()`, `Policy::none()`, `PinnedPublicIpResolver`); Google Drive OAuth2 Loopback + PKCE `S256` (`0x13`); `.dvss` v1 (`0x15`) *append-only* + fencing; restore remoto pré-cofre em RAM (`10 min`); exclusão segura de original (handle Win / `dirfd` Unix); `11` comandos novos (`50` total). | **CI `4/4` VERDE (`15be4e2`)** · `401 passed; 7 ignored` Rust · `27/27` Vitest (`255`) · `674` `depcruise` (`0` violações). |
| **Fase 4 — ASPPIBRA Managed & CIDv0↔v1** | **CONCLUÍDO** (`8968b28..4280554`) | `cid = "0.11"`; `asppibra_provider.rs` (zero token Pinata no cliente, gateway sem `Authorization: Bearer`); restore pré-cofre ASPPIBRA; trava *fail-closed* CIDv0↔v1 em `ipfs_unpin_cid`; `MIN_KUBO_VERSION = (0, 43, 0)`; rotação multi-provedor preservando chave antiga em falha parcial; `2` comandos novos (`52` total). | **CI `4/4` VERDE (`4280554`)** · `406 passed; 7 ignored` Rust · `27/27` Vitest (`257`) · `674` `depcruise` (`0` violações). |
| **Fase 5 — Volumes Externos** *(Final do Storage v1)* | **CONCLUÍDO** (`43517f0..419787f`) | `volumes.rs` exclusivo para blobs; `ONLINE` ↔ `OFFLINE_VOLUME` sem `pending_deletions`; trava FAT32 `4_294_967_295` B; `RELOCATE_BLOBS` cooperativo retomável via `DialogPort`; guarda de volume em preview/export/Caminho B e auditoria local; `StorageVolumesPanel` + banner `OFFLINE_VOLUME`; `3` comandos novos (**`55` total**). | **CI `4/4` VERDE (`419787f`, Run `#125`)** · `409 passed; 7 ignored` Rust · `27/27` Vitest (`259`) · `675` `depcruise` (`0` violações). |

### 11.2 Matriz Obrigatória de *Fault Injection*, Fuzzing e Concorrência

1. **Fault Injection Determinístico:** abortar programaticamente em cada um dos estados de `operation_journal` (`PREPARING`, `STAGED_VERIFIED`, `COMMITTING_SWAP` antes e depois do rename com `swap-journal.json`, `UPDATING_MANIFEST`), simular `ENOSPC` (disco cheio), `EBUSY`/sharing violation Windows, corrupção de 1 bit em `.devosenc`, `storage.sqlite` e `backup-manifest.json`, regressão de `manifestSeq` vs. `MonotonicAnchorPort`, queda de conexão no meio de `/api/v0/add?pin=false`, `401` OAuth revogado, replay de `.dvss` antigo e disputa concorrente de 2 `writer_device_id`.
2. **Fuzzing / Property-Based Testing:** alvos dedicados para o leitor TAR PAX de `.dvbackup`, parser binário de cabeçalho/blocos `.devosenc` v1 (`aad_63b`), decodificador `.dvss` (incluindo *zip bombs* `zstd` acima de `256 MiB`), `SmkRecoveryEnvelope::validate_and_decode`, `encode_manifest_canonical_bytes_v1` e `ProviderEndpointValidator` (incluindo variantes de IPv6 mapeado e variáveis `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`).
3. **Estresse de Concorrência e Memória:** execução simultânea de `importação duplicada + cifragem .devosenc + Online Backup auto + preview Range 206 + listagem UI paginada + lock_all_sessions()`, comprovando ausência de deadlock, zero uso de chave após `VaultSession::lock()`, regeneração limpa de `(FEK, nonce_prefix)` na retomada e respeito estrito às `1024` permissões (`64 MiB`) do `GlobalMemoryBudget`.

---


---

## 12. Registro Consolidado de Fechamento das Auditorias Técnicas (Internas e Externas)

Todas as vulnerabilidades, ambiguidades normativas e ajustes finos levantados nas auditorias internas de código-fonte e externas foram integralmente implementados e validados no Storage v1 (`HEAD = 419787f`):

| Categoria Auditada | Resolução Normativa Implementada e Validada | Seções |
| :--- | :--- | :--- |
| **Filesystem, Ancestrais, `O_NOFOLLOW`, Hardlinks e Exclusão de Original** | `libc::O_NOFOLLOW` simbólico (zero octais manuais, seguro em `x86_64` e `aarch64`); travessia ancestral via `SYS_openat2` / `openat` / `F_GETPATH` / handles Win32 anti-reparse + `GetFinalPathNameByHandleW`; denylist *case-exact* **e** *case-folded* no boot; `PhysicalFileId` + `TokioFile::from_std`; exclusão de original via handle Win ou `dirfd` Unix (`st_uid == geteuid()` **E** `(st_mode & 0o022) == 0`, `STORAGE_ERR_UNTRUSTED_PARENT_DIR`). | Guia Topo, §0.3, §4, §9.1, §9.3 |
| **Zeroização AES-GCM sem UB, `.devosenc` `aad_63b`, Domínios `0x10..0x16` e Nonces** | Features `zeroize` fixadas em `aes-gcm =0.10.3`/`aes =0.8.4`/`ghash =0.5.1`/`polyval =0.6.2`; `ZeroizingAes256Gcm` limpando `size_of::<Aes256Gcm>()` por `ptr::write_volatile` sobre `*mut u8` + `compiler_fence(SeqCst)`; fórmula `aad_63b` (`63B`) com vetor `5e77175c...`/`98f2a91c...`; 7 domínios exclusivos `0x10..0x16`; descarte de `.partial` regenerando `(FEK, nonce_prefix)`. | §0.2, §§5.1–5.4, §6.1 |
| **Manifesto Binário Canônico `245B`, Anti-Rollback e Crash-Recovery** | `encode_manifest_canonical_bytes_v1` (`245B`, HMAC `eed7c777...9f92f4`); âncoras `MonotonicAnchorPort` + `min_local_manifest_seq` + salvaguarda não-destrutiva `gc_tombstones`; protocolo de 9 passos validando `db_generation_meta` contra `swap-journal.json` em `COMMITTING_SWAP` (com `.read(true).write(true)` para Windows `FlushFileBuffers`). | §§7.1–7.3, §8.2 |
| **Sessões, Memória, Anti-SSRF, Provedor ASPPIBRA, Volumes e Isolamento de Edições** | `lock_all_sessions()` (7 passos) + `StorageKeyLease` RAII; `GlobalMemoryBudget` `64 MiB` + `PRAGMA cache_size = -8192`; `ProviderEndpointValidator` `.no_proxy()` + `Policy::none()` + `PinnedPublicIpResolver`; `asppibra_managed` sem segredos Pinata e gateway sem `Authorization: Bearer`; trava CIDv0↔v1 em `ipfs_unpin_cid`; `MIN_KUBO_VERSION = (0, 43, 0)`; volumes externos `ONLINE` ↔ `OFFLINE_VOLUME` sem `pending_deletions` + trava FAT32; `55` comandos reais sem stubs e `CockpitIpfsView` isolada. | §§0.1–0.4, §§5.6–5.7, §§6.2–6.4, §§9.4–9.6, §10 |

---

## 13. Governança, Decisões Oficiais Confirmadas e Pacote `#7` Homologado

### 13.1 Linha de Base Final Verificada do Storage v1 (`419787f` — CI Run `#125`)

| Item de Verificação | Resultado Factual Confirmado |
| :--- | :--- |
| **Hash do commit `HEAD` (encerramento Storage v1, `main`)** | **`419787f4af55767d6597a946fa1c67bc6a27c8fe`** (árvore limpa; Etapa 0 + Saneamento + Fases 1A, 1B, 2, 3, 4 e 5 concluídas) |
| **Comandos IPC Reais (zero stubs)** | **`55`** exclusivos do DevOS Node (`node-storage.json`) + **`15`** IPFS compartilhados (`desktop-vault.json`) |
| **Toolchain & Dependências Principais** | `rustc 1.99.0` · `cargo 1.99.0` · `/usr/bin/perl` · Node `v22.21.1` · `pnpm` v10 · `libc 0.2.190` · `tauri-plugin-dialog 2` · `rusqlite 0.32` (`bundled-sqlcipher-vendored-openssl`, `backup`) · `tar 0.4` · `zstd 0.13` · `cid 0.11.4` |
| **Suíte Backend Rust (`cargo test` + `clippy` + `fmt`)** | **APROVADO:** **`409 passed; 0 failed; 7 ignored`** · `0` warnings `clippy --all-targets -- -D warnings` · `cargo fmt --check` limpo |
| **Suíte Frontend (`check:arch`, `lint`, `ts:check`, `test`, `build:node`, `build:cockpit`)** | **APROVADO:** **`675` módulos `depcruise` (`0` violações)** · **`27/27` arquivos Vitest (`259/259` testes)** · builds `node` e `cockpit` verdes |
| **Pipeline GitHub Actions (`ubuntu-latest` + `windows-latest`)** | **CONCLUÍDO — 100% VERDE (`4/4` jobs aprovados no Run `#125` em `419787f`)** |

### 13.2 Ambiente, Plataformas Oficiais, Produção e Legado (CONFIRMADOS PELO OPERADOR)

| # | Decisão Operacional | Decisão Oficial Confirmada pelo Operador |
| :--- | :--- | :--- |
| **`#4`** | Matriz oficial de plataformas/arquiteturas de build, CI e release na v1 | **CONFIRMADO:** `Linux x86_64` (`ubuntu-latest`) + `Windows 11 x86_64` (`windows-latest`). *(Configurado em `.github/workflows/ci.yml`.)* |
| **`#5` / `#5b`** | Existência de usuários reais em produção e auditoria operacional `COR-08` em `managed-pins.json` | **CONFIRMADO:** Ainda **não há usuários em produção** (projeto em pré-lançamento; auditoria `COR-08` em máquinas de produção **não aplicável**). |
| **`#38`** | Existência de cofres legados `vault_header` (v1) em produção | **CONFIRMADO:** **Nenhum em produção** (apenas ambiente local de desenvolvimento/teste). |
| **`#45b`** | Destino da rota `/devos/ipfs` na edição administrativa **DevOS Cockpit** | **CONFIRMADO:** **MANTER `/devos/ipfs` no DevOS Cockpit**, apontando na Fase 1B para `CockpitIpfsView` (100% isolada do `StorageDatabase` pessoal dos clientes e de `node-storage.json`), que evoluirá junto com `/devos/infrastructure` para o **Painel Administrativo da infraestrutura ASPPIBRA** (autenticação, validação, autorização, revogação, métricas do IPFS Cluster, capacidade, conectividade, disponibilidade e estado das pinagens). |
| **`#46`** | Destino dos 6 componentes IPFS antigos sem rota montada | **CONCLUÍDO NO SANEAMENTO:** Removidos nos commits `af0174c..5531b05` e `src/modules/ipfs/index.ts` limpo. |

### 13.3 Infraestrutura Externa OAuth e Compliance Jurídico LGPD (DEFINIDOS PELO OPERADOR)

| # | Tema de Governança Externa | Decisão Oficial e Responsável |
| :--- | :--- | :--- |
| **`#30`** | Projeto Google Cloud + Client ID OAuth 2.0 Desktop (`drive.file` + PKCE `S256`) | **PENDENTE (Ação Externa Pré-Lançamento):** O código cliente OAuth2 Loopback + PKCE `S256` está 100% pronto e testado via mock loopback; falta apenas criar o projeto Google Cloud / Client ID real (`drive.file`) e definir `DEVOS_GOOGLE_DRIVE_CLIENT_ID` para validação ao vivo. |
| **`#35`** | Revisão Jurídica LGPD Completa (base legal, compartilhamento cifrado Google Drive/Pinata, transferência internacional, termo de consentimento e irreversibilidade pública no IPFS, retenção/expiração, responsabilidade de provedores externos e resposta a incidentes) | **DEFINIDO:** Responsabilidade institucional da **ASPPIBRA-DAO**, a ser concluída e homologada **antes do lançamento comercial público** (não bloqueou a implementação técnica do Storage v1). |

### 13.4 Pacote `#7` — Decisões de Produto e Arquitetura Homologadas pelo Operador (`#18–36`, `#42–45`)

> **Homologação Concluída (29/12/2026):** Todos os 4 blocos do Pacote `#7` foram formalmente aprovados pelo operador com as diretrizes arquiteturais abaixo, autorizando a execução imediata da **Fase 1A**.

| Bloco | Itens Cobertos | Decisão Oficial Homologada pelo Operador | Status do Operador |
| :--- | :--- | :--- | :--- |
| **Bloco A — Escopo Comercial, Escala e Concorrência** | **`#18`, `#19`, `#20`, `#21`** | **(`#18`)** 1ª entrega comercial utilizável no fim da **Fase 2** (importar, cifrar `.devosenc`, Kit Recovery, preview e backup `.dvbackup` + restore local); **(`#19`)** metas v1 de até `100.000` arquivos, `500 GB` totais e `20 GB`/arquivo sob `GlobalMemoryBudget` rígido de `64 MiB` (`PRAGMA cache_size = -8192`); **(`#20`)** modelo *Single-Writer* com snapshots `.dvss` imutáveis *append-only*, fencing `(writer_lease_epoch, snapshot_seq)` e suspensão automática de exclusões em conflito; **(`#21`)** implementação incremental por fase pelo agente (zero comandos stub), com revisão do operador a cada entrega. | **`[x] Aprovado`** |
| **Bloco B — Custódia, Retenção, Taxonomia Visual e Remoção de Original** | **`#22` a `#28`** | Retenção de `3` snapshots remotos (`1 ACTIVE` + `2 RETAINED`), `20` gerações `auto` (mín. `3`) e `30 dias` para `pre_adopt`/`pre_restore` governados por `backup-manifest.json` (`245B` HMAC `0x14`) + `MonotonicAnchorPort` + `gc_tombstones`; taxonomia visual obrigatória de 3 selos (`Importado (Sem Criptografia)`, `Protegido (Criptografado Local)`, `Protegido & Sincronizado`); lixeira em 2 estágios; exclusão segura do arquivo original apenas quando `LINKED_VERIFIED` nesta máquina, após cópia verificada em quarentena e confirmação de réplica remota (handle no Windows / `dirfd` confiável `st_uid == geteuid() && (st_mode & 0o022) == 0` no Unix). | **`[x] Aprovado`** |
| **Bloco C — Modelo Comercial de Provedor ASPPIBRA, Publicação Pública, Recovery Key e Logs** | **`#29`, `#31`, `#32`, `#33`, `#34`** | **(`#29` — Modelo Comercial ASPPIBRA):** o armazenamento externo será oferecido comercialmente pela própria **ASPPIBRA** através do DevOS. A integração inicial com o **Pinata** (Fase 4) usará a **conta institucional da ASPPIBRA** (clientes **NÃO** criarão contas nem fornecerão tokens do Pinata), mantendo as credenciais administrativas do Pinata **EXCLUSIVAMENTE na infraestrutura segura/backend da ASPPIBRA** (nunca no cliente desktop). A arquitetura proverá controle individual de clientes, identificação de conteúdos, cotas, consumo e disponibilidade, sob uma camada de abstração de provedores (`asppibra_managed` / `ipfs_psa` / `google_drive`) pronta para substituir ou complementar o Pinata pela infraestrutura própria **Kubo + IPFS Cluster** da ASPPIBRA. **(`#31–#34` mantidos integralmente):** separação absoluta entre armazenamento privado cifrado e publicação pública no IPFS; Storage Recovery Key de 24 palavras vinculada exclusivamente à `SMK` (`RestoreTargetPolicy`: `'clean' \| 'replace_storage_only'`); sessão RAM `5 min` `Zeroizing` na WebView v1; logs e alertas 100% livres de PII/credenciais. | **`[x] Aprovado com ajustes arquiteturais`** |
| **Bloco D — SQLCipher, Auto-Lock, Kubo Distribuído/IPFS Cluster e Painel Admin no Cockpit** | **`#36`, `#42`, `#43`, `#44`, `#45`** | **(`#36`, `#42`, `#43` mantidos):** SQLCipher obrigatório no Storage; auto-lock configurável padrão **`15 minutos`** disparando `lock_all_sessions()`; `VaultSession` desbloqueada obrigatória nos `12` comandos IPFS ativos. **(`#44` — Kubo Distribuído e IPFS Cluster):** o **Kubo** será distribuído, instalado, configurado e atualizado automaticamente pelo instalador e pelo próprio DevOS (sem instalação manual pelo usuário), prevendo na evolução da rede a distribuição dos componentes necessários para participação no **IPFS Cluster** respeitando os papéis de cada nó. **Nota arquitetural obrigatória:** o **IPFS Cluster NÃO substitui o Kubo** — é um serviço independente que coordena daemons Kubo e distingue **nós institucionais (`trusted`, administrados pela ASPPIBRA)** de **nós colaboradores dos usuários** (participação voluntária/autorizada, modo `follower` ou agente controlado pela ASPPIBRA, sem permissões administrativas sobre o Cluster). **(`#45` / `#45b` — Cockpit):** o **DevOS Cockpit** continua **SEM** inicializar o banco pessoal `storage.sqlite` dos clientes nem carregar `node-storage.json`, mas evoluirá (a partir de `/devos/ipfs` e `/devos/infrastructure`) para o **Painel Administrativo da infraestrutura ASPPIBRA** (autenticação, validação, autorização, revogação, métricas do IPFS Cluster, capacidade, conectividade, disponibilidade e estado das pinagens). | **`[x] Aprovado com ajustes arquiteturais`** |

---

## Anexo A — Matriz Completa de Rastreabilidade de Requisitos e Testes Automatizados (`A-01` a `A-14`)

| # | Requisito Normativo Inviolável | Status / Fase | Seção | Verificação Automatizada Confirmada |
| :--- | :--- | :--- | :--- | :--- |
| **A-01** | `libc::O_NOFOLLOW` simbólico, denylist no boot (*case-exact*/*case-folded*), travessia ancestral (`SYS_openat2` / `openat` / `F_GETPATH` / Win32 handles), `PhysicalFileId` anti-hardlink e `TokioFile::from_std` | **CONCLUÍDO** (Etapa 0) | Guia Topo, §9.1 | `ipfs_integration_tests.rs`: recusa de `devos_vault.sqlite*`, `real_estate.sqlite*`, `~/.ipfs/config`, `$IPFS_PATH`, symlinks, hardlink externo, `..` e caixa mista. |
| **A-02** | `VaultSession` nos 12 comandos IPFS ativos + `DialogPort` sem `dialog:*` + `validate_cid` pré-modal + backups `.devosvault` em `spawn_blocking` + SQLCipher `VACUUM INTO` | **CONCLUÍDO** (Etapas 0, 1, 2) | §0.2, §0.3, §10.1 | `ipfs_integration_tests.rs` e `security_tests.rs`: recusa dos 12 comandos com cofre trancado, `validate_cid` pré-modal, zero `dialog:*` e round-trip SQLCipher. |
| **A-03** | Preservação da `SMK` ativa em `restore_vault_backup_native` (inclusive com backup pré-Storage ou pós-rotação de senha mestre) | **CONCLUÍDO** (Fase 1A — `9c08655..fe79491`) | §5.5 | `storage_phase1a_tests.rs`: restauração de `.devosvault` pré-Storage após `rotate_vault_password` preserva `SMK`, `vault_id` e `last_manifest_seq`. |
| **A-04** | Coordenador único `lock_all_sessions()` em 7 passos + `StorageKeyLease` RAII por `1 MiB` + `GlobalMemoryBudget` (`64 MiB`) + `PRAGMA cache_size = -8192` | **CONCLUÍDO** (Fase 1A — `9c08655..fe79491`) | §§5.6–5.7 | `storage_phase1a_tests.rs`: drenagem sem deadlock, fechamento SQLCipher, zero uso de chave após lock e `cache_size = -8192`. |
| **A-05** | `backup-manifest.json` com `encode_manifest_canonical_bytes_v1` (`245B` HMAC `0x14`) + `MonotonicAnchorPort` + salvaguarda `gc_tombstones` | **CONCLUÍDO** (Fase 1A — `9c08655..fe79491`) | §§7.2–7.3 | `storage_phase1a_tests.rs`: vetor `245B` (`eed7c777...9f92f4`) exato; adulteração/rollback aborta GC preservando blobs fora de `gc_tombstones`. |
| **A-06** | Deduplicação concorrente (`BEGIN IMMEDIATE` + `idx_content_verified_sha256`) e crash-recovery em 9 passos (`swap-journal.json` + `db_generation_meta`) | **CONCLUÍDO** (Fase 1A — `9c08655..fe79491`) | §§8.1–8.2 | `storage_phase1a_tests.rs`: *fault injection* nos 9 passos recupera validando `db_generation_meta`; imports paralelos idênticos convergem em 1 blob. |
| **A-07** | Isolamento estrito entre DevOS Node (`node-storage.json`, `!is_cockpit`) e DevOS Cockpit (`CockpitIpfsView` em `/devos/ipfs` + fallback `managed-pins.json`), zero stubs | **CONCLUÍDO** (Fases 1A–5) | §0.1, §3.1, §10.1 | `security_tests.rs` e `storage-module.spec.tsx`: paridade 1:1 dos **55** comandos reais, `node-storage.json` ausente do Cockpit, zero `allow-emit`/`default`/`dialog:*` e `CockpitIpfsView` isolada. |
| **A-08** | Zeroização comprovada sem UB (`ZeroizingAes256Gcm` via `ptr::write_volatile` em `*mut u8`) + formato `.devosenc` v1 (`aad_63b` `63B`) + descarte de `.partial` regenerando `(FEK, nonce_prefix)` | **CONCLUÍDO** (Fase 2 — `61acdbe..fb10bbb`) | §0.2, §5.3, §6.1 | `storage_phase2_tests.rs`: `assert_zeroize_on_drop`, vetor `5e77175c...`/`98f2a91c...` exato, arquivo vazio `52B` e regeneração de `(FEK, nonce_prefix)`. |
| **A-09** | Isolamento criptográfico `SmkRecoveryEnvelope` (`0x10`) + higiene `Zeroizing` das 24 palavras + `.dvbackup` TAR PAX (`0x16`) + `RestoreTargetPolicy` discriminado | **CONCLUÍDO** (Fase 2 — `61acdbe..fb10bbb`) | §5.2, §6.3, §9.6 | `storage_phase2_tests.rs`: sessão RAM `5m` expurga no lock, rotação `begin`/`confirm`/`cancel`, `manifest.enc` `17 MiB`, guards TAR PAX e `UNLINKED_RESTORED`. |
| **A-10** | Preview unificado `devos-preview://<256b-token>` (binários e textos, zero `textContent` em IPC, `no-store`, `Range 206` $O(1)$, guarda *image bombs* e PDF.js endurecido) | **CONCLUÍDO** (Fase 2 — `61acdbe..fb10bbb`) | §9.4 | `storage_phase2_tests.rs` + `storage-module.spec.tsx`: revogação `403/404`, `no-store`, `Range 206`, texto `<= 2 MiB` sem `textContent`, `20000x20000` PNG e `.html` bloqueados, `enableXfa: false` e `maxImageSize: 100 MP`. |
| **A-11** | Publicação pública de item `ENCRYPTED` (`ipfs_publish_public` Caminho B) com dry-run 100% GCM antes de `/add?pin=false` e sem temporário em claro no disco | **CONCLUÍDO** (Fase 2 — `61acdbe..fb10bbb`) | §9.5 | `storage_phase2_tests.rs`: bit flip na tag GCM aborta antes de HTTP ao Kubo e streaming usa `tokio::io::duplex` sem temporário em claro. |
| **A-12** | *Single-Writer* *append-only* (`.dvss` `0x15`), fencing `(writer_lease_epoch, snapshot_seq)`, restauração multi-provedor sem erro de FK e exclusão segura de original (handle Win / `dirfd` Unix) | **CONCLUÍDO** (Fase 3 — `7c6dbe5..15be4e2`) | §6.2, §7.1, §9.3, §9.6 | `storage_phase3_tests.rs`: `CONFLICT`/`WRITER_LEASE_SUPERSEDED`, *zip bomb* `zstd`, restore multi-provedor, Unix `0o775`/`0o777` -> `STORAGE_ERR_UNTRUSTED_PARENT_DIR` e falha de hash OneDrive preservando original. |
| **A-13** | `ProviderEndpointValidator` (`.no_proxy()`, `Policy::none()`, `https:443`, `PinnedPublicIpResolver`), `asppibra_managed` sem segredos Pinata, trava CIDv0↔v1 em `ipfs_unpin_cid`, Kubo `>= 0.43.0` e rotação multi-provedor | **CONCLUÍDO** (Fases 3 e 4 — `8968b28..4280554`) | §6.4, §11.1 | `storage_phase3_tests.rs`, `storage_phase4_tests.rs` e `security_tests.rs`: zero `Authorization` em gateway, zero segredos Pinata no cliente, restore off-host, trava CIDv0↔v1, rotação parcial `pending_providers` e semver Kubo `>= 0.43.0`. |
| **A-14** | Volumes externos exclusivos para blobs (`ONLINE` ↔ `OFFLINE_VOLUME`, `0` exclusões em `pending_deletions`, trava FAT32 `4 GiB - 1` = `4_294_967_295` B e realocação retomável `RELOCATE_BLOBS`) | **CONCLUÍDO** (Fase 5 — `43517f0..419787f`) | §3.2, §7.1, §10.1 | `storage_phase5_tests.rs` + `storage-module.spec.tsx`: desconexão abrupta mantém `0` linhas em `pending_deletions`, `PRAGMA integrity_check == ok`, reconexão restaura `ONLINE`, FAT32 rejeita `> 4_294_967_295` B e realocação via `FakeDialogPort` sobrevive a cancelamento/retomada. |

---

## Próximos Passos — Produção & Trilha v2 (Itens Externos / Futuros)

Com **100% do Storage v1 entregue e verde no CI (`419787f`, Run `#125`)**, restam apenas os marcos externos de produção e evolução v2:

1. **Google Cloud OAuth (`#30`):** criar o projeto e o Client ID Desktop OAuth (`drive.file` + PKCE `S256`) e configurar `DEVOS_GOOGLE_DRIVE_CLIENT_ID` para validação ao vivo com conta Google real.
2. **Revisão Jurídica LGPD (`#35`):** conclusão da revisão legal dos termos de consentimento, compartilhamento cifrado em nuvem, irreversibilidade da publicação pública IPFS e retenção pela **ASPPIBRA-DAO** antes do lançamento comercial.
3. **Backend Institucional ASPPIBRA:** deploy em produção do serviço seguro em `https://api.asppibra.com/v1/storage` (mediando inicialmente a conta institucional do Pinata, com cotas, consumo e disponibilidade por cliente, zero segredos no desktop).
4. **Empacotamento Automático do Kubo Sidecar (`#44`):** distribuir, instalar e atualizar automaticamente o binário Kubo `>= 0.43.0` no instalador DevOS (detectado com prioridade por `get_managed_kubo_binary_candidate()`).
5. **IPFS Cluster (`trusted` vs. `follower`):** implantar coordenação independente de daemons Kubo diferenciando nós institucionais ASPPIBRA (`trusted`) de nós colaboradores voluntários (`follower`, sem privilégios administrativos).
6. **Evolução do Painel Admin no DevOS Cockpit:** expandir `/devos/ipfs` (`CockpitIpfsView`) e `/devos/infrastructure` com autenticação, autorização, revogação, métricas do Cluster, capacidade e estado global das pinagens (mantendo zero acesso ao `storage.sqlite` local dos clientes).
