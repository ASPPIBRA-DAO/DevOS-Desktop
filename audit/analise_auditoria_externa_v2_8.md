# Análise Cruzada da Auditoria Externa (v2.8 → Plano Técnico v2.9)

**Base cruzada no repositório:** `DevOS-Desktop` (`HEAD = 44eb9426ada6bcc51e30edbcde254a83a4bc83a8`)  
**Avaliação geral da auditoria externa:** **Excelente qualidade técnica (100% dos 5 itens `P0` e dos 12 itens `P1` são tecnicamente procedentes e compatíveis com a stack atual sem adicionar dependências pesadas).** Três achados da auditoria externa (`P0-02`, `P1-02` e `P1-06`) evitam bugs reais de segurança e de integridade referencial que passariam despercebidos até testes de restauração multi-provedor/multi-máquina.

---

## 1. Avaliação Técnica dos 5 Bloqueadores `P0` contra o Código Real

### P0-01 (`COR-01`, `COR-02`) — Identidade Física do Descritor Aberto (Anti-Hardlink e Zero-TOCTOU)
- **Procedência:** **Total.** Comparar apenas caminhos canonicalizados deixa abertos (a) *hardlinks* criados fora das pastas bloqueadas apontando para `devos_vault.sqlite` / `real_estate.sqlite` / `~/.ipfs/config` e (b) a janela TOCTOU entre `validate_user_file_path` e `TokioFile::open(&path)` em [content.rs](../src-tauri/src/modules/ipfs/content.rs#L497-L533).
- **O que o repositório já tem para reaproveitar:**
  - [content.rs](../src-tauri/src/modules/ipfs/content.rs#L300-L317) **já possui** `canonicalize_deepest_existing_ancestor` para destinos de download ainda inexistentes.
  - [local_database.rs](../src-tauri/src/storage/local_database.rs#L1674-L1680) **já implementa** abertura com `O_NOFOLLOW` no Linux (`x86_64`/`aarch64`) e macOS.
- **Solução exata para incorporar já na Etapa 0 (v2.9):**
  1. Abrir o arquivo de origem **uma única vez** com `O_NOFOLLOW` (Unix) ou `FILE_FLAG_OPEN_REPARSE_POINT` + rejeição de `FILE_ATTRIBUTE_REPARSE_POINT` via `GetFileInformationByHandle` (Windows), e converter **esse mesmo descritor aberto** via `tokio::fs::File::from_std(std_file)` para o streaming (**zero reabertura por caminho = zero TOCTOU**).
  2. Extrair a identidade física diretamente do handle aberto: `(meta.dev(), meta.ino())` via `MetadataExt` no Linux/macOS e `(VolumeSerialNumber, FileId_128bit)` via `GetFileInformationByHandleEx(..., FileIdInfo, ...)` no Windows *(evitando colisões de 64 bits em ReFS)*.
  3. Comparar contra o conjunto de identidades físicas dos arquivos internos sensíveis existentes (`devos_vault.sqlite*`, `real_estate.sqlite*`, `storage.sqlite*`, `storage-header*.json`, `backup-manifest.json`, `managed-pins.json*`, `db/backups/*`, `~/.ipfs/config`, `~/.ipfs/keystore/*`) — custo $O(1)$ (~20 handles/stats), bloqueando qualquer *hardlink* externo para esses arquivos!

---

### P0-02 (`COR-03`) — Autenticação Criptográfica e Anti-Rollback de `backup-manifest.json`
- **Procedência:** **Total.** Um `SHA-256` sem chave não impede adulteração offline do `backup-manifest.json` enquanto o cofre está trancado (podendo induzir o GC a apagar blobs válidos no próximo login ou injetar caminhos maliciosos em `filePath` durante a poda de backups).
- **Solução exata (usando `hmac 0.12` e `sha2 0.10` já presentes em [Cargo.toml](../src-tauri/Cargo.toml#L40-L53)):**
  1. Derivar `storage_manifest_key = HKDF-SHA256(ikm = SMK, salt = 0^32, info = b"DEVOS/STORAGE_MANIFEST/V2")`.
  2. Incluir no manifesto: `formatVersion (1)`, `vaultId`, `manifestGenerationId (UUID)`, `manifestSeq (u64 monotônico)`, lista `backups` e tag `hmacSha256Hex` calculada sobre a serialização canônica.
  3. **Bônus anti-rollback offline:** persistir `last_manifest_seq INTEGER NOT NULL DEFAULT 0` em `storage_vault_header` (dentro de `devos_vault.sqlite`) e no `storage-header.bak.json`, impedindo que alguém substitua `backup-manifest.json` por uma versão antiga autenticamente assinada que omitia um `pre_restore` recente.
  4. **Validação estrita de caminho:** armazenar apenas `fileName` relativo validado por regex `^[a-zA-Z0-9._-]+\.sqlite\.bak$` resolvido exclusivamente dentro de `<devos-data>/db/backups/` (sem `..` nem separadores de diretório). Se o HMAC ou `manifestSeq` falhar → `BACKUP_MANIFEST_CORRUPTED` (*fail-closed*: zero GC e zero poda).

---

### P0-03 (`COR-04`, `COR-05`) — Coordenador Único de Bloqueio e `StorageKeyLease` RAII por Bloco
- **Procedência:** **Total.** Apenas comparar `epoch` não prova matematicamente que nenhuma thread worker ainda detém bytes de `storage_key` na stack no exato instante em que `StorageSession` executa `zeroize`.
- **Solução exata para a Fase 1A (v2.9):**
  1. **`StorageKeyLease` RAII de curta duração (por bloco de 1 MiB, nunca pelo arquivo inteiro):** `StorageSession` mantém `admission_closed: bool`, `active_leases: usize` e `drain_notify: tokio::sync::Notify`. Cada worker adquire um `StorageKeyLease` apenas para cifrar/decifrar **1 bloco de 1 MiB** (ou 1 transação curta SQLCipher), zeroiza buffers locais no `Drop` do lease e verifica `cancel_token` fora do lease.
  2. **Rotina única `lock_all_sessions(reason)`** (chamada tanto por `lock_vault` quanto pelo timer de inatividade):
     - Fecha `StorageSession.admission_closed = true` e aciona `cancel_token.cancel()`;
     - Aguarda assincronamente (`drain_notify`) até `active_leases == 0` e os workers pararem no fim do bloco em voo *(nota realista na spec: parada cooperativa após o bloco/syscall `fsync` em andamento, usando `spawn_blocking` e semáforos limitados para nunca bloquear o runtime Tokio)*;
     - Persiste `AWAITING_UNLOCK` + `COMMIT` e fecha o ator/conexões SQLCipher;
     - **Somente com `active_leases == 0` e conexões fechadas**, zeroiza `SMK`, `storage_key`, `storage_db_key`, `storage_manifest_key` e tokens OAuth/PSA em RAM, e revoga todos os tokens de `devos-preview://`;
     - Invoca `VaultSession::lock()` + `GLOBAL_CREATION_STORE.purge_all()` e emite `storage://vault-locked`.

---

### P0-04 (`COR-06`) — `ProviderEndpointValidator` Anti-SSRF e Anti-DNS-Rebinding
- **Procedência:** **Total.** Em `restore_begin_ipfs_psa` / `storage_configure_ipfs_psa`, o processo Rust nativo faz requisições fora do sandbox de rede do navegador.
- **Solução exata (com `url 2.5` + `reqwest 0.12` já existentes):**
  1. Exigir `https://` na porta `443`, sem credenciais embutidas na URL.
  2. **Allowlist estrita na v1 para PSA** (`api.pinata.cloud` por padrão, extensível a provedores PSA homologados como `api.filebase.io`).
  3. Para `gatewayUrl` HTTPS customizado: resolver DNS via `reqwest::dns::Resolve` customizado fixando o IP validado na conexão (impede **DNS rebinding**) e rejeitando IPs loopback (`127.0.0.0/8`, `::1`), RFC1918 (`10/8`, `172.16/12`, `192.168/16`), link-local / cloud metadata (`169.254.0.0/16`, `fe80::/10`), CGNAT (`100.64/10`), ULA (`fc00::/7`), multicast e não especificados. *(O Kubo local usa exclusivamente o `KuboClient` loopback separado em `127.0.0.1:5001`, sem jamais enviar tokens PSA.)*
  4. **`reqwest::redirect::Policy::none()`** nas chamadas autenticadas PSA (impede vazamento de `Authorization: Bearer` em redirecionamentos `301/302/307/308`), timeouts estritos e limite máximo de bytes de resposta.

---

### P0-05 (`COR-07`) — Endurecimento da Recovery Key na Fronteira WebView ↔ IPC
- **Procedência:** **Total.** Além da geração, `recoveryWords` cruza React → IPC na restauração.
- **Solução exata (alinhada ao padrão já existente de `CreationSessionStore` em [wallet_commands.rs](../src-tauri/src/commands/wallet_commands.rs#L94-L120)):**
  1. No Rust: desserializar `recoveryWords` diretamente em `Zeroizing<Vec<Zeroizing<String>>>`, manter sessões de geração/confirmação/rotação com TTL curto (5 min) expurgadas em `lock_all_sessions()`, sem logs nem persistência em claro.
  2. No React: estado efêmero local de componente limpado imediatamente após submit/cancel/unmount/`storage://vault-locked`; **proibição expressa** de Context/stores globais, `localStorage`, `sessionStorage`, `IndexedDB`, query strings, telemetria ou cópia automática para clipboard; manter o risco residual de WebView comprometida explicitamente declarado na §4 (e janela nativa isolada como evolução v2).

---

## 2. Avaliação Técnica das 12 Melhorias `P1` (Como Entram na v2.9)

| ID Auditoria | Achado Técnico | Solução Limpa para a v2.9 |
| :--- | :--- | :--- |
| **P1-01 (`ARQ-01`)** | *Single-Writer* precisa de mecanismo técnico contra corrida de publicação simultânea | Gerar `writer_device_id` (`Uuid::new_v4()` local por instalação, não sincronizado) + `writer_lease_epoch` no cabeçalho autenticado do Snapshot v1. No **Drive**: gravar snapshots como arquivos imutáveis `snapshot-<seq>-<id>.dvss` (ou ponteiro com `If-Match: <etag>`), nunca sobrescrevendo in-place. No **Pinata**: listar `GET /pins` antes de publicar/despinar e entrar em `CONFLICT` se surgir `writer_device_id` divergente ou `seq >= local_seq`. |
| **P1-02 (`ARQ-02/03`)** | `original_source_path` em `vault_files` sincronizaria caminhos locais entre PCs e permitiria apagar arquivo homônimo errado em outra máquina | **Excelente achado.** Extrair `original_source_path` de `vault_files` para uma tabela **exclusivamente local** `local_file_sources(file_id PK FK, source_device_id, os_path, physical_file_id, expected_sha256, link_state)` (**fora** das 6 tabelas sincronizadas no Snapshot v1!). Após restauração em outra máquina, `link_state` fica ausente/`UNLINKED_RESTORED` (sem expor username/paths locais na nuvem e exigindo re-vinculação verificada antes de qualquer remoção de original). |
| **P1-03 (`ARQ-04`)** | Mover (`rename`) original de pasta OneDrive/Dropbox/iCloud para quarentena já propaga exclusão na nuvem antes da checagem final | Inverter a ordem na §9: **(1)** abrir original com `O_NOFOLLOW`/reparse check, criar **cópia** verificada na quarentena (fora da nuvem) e confirmar `SHA-256 == plaintext_sha256` enquanto o original permanece intocado; **(2)** revalidar `.devosenc` local + réplica remota + snapshot + Recovery Key; **(3)** confirmar que `physical_file_id`/`size`/`mtime` do original não mudaram e executar `unlink` do original; **(4)** remover cópia de quarentena. |
| **P1-04 (`ARQ-05`)** | Formalizar ciclo de vida dos tokens (RAM vs. `config_json_encrypted`) | **Pré-cofre (`restore_session.rs`):** 100% RAM (`Zeroizing`), zero disco até sucesso. **Pós-cofre:** OAuth `access_token` **somente em RAM** (`StorageSession`, limpo no lock); OAuth `refresh_token` (OAuth 2.0 Loopback + **PKCE S256** + `state`) e Pinata API Token cifrados em `provider_configs.config_json_encrypted` com `Aes256Gcm(storage_key, AAD = 0x13 \|\| provider)`, metadados `issued_utc`/`expires_utc`/`status` e descarte imediato em `storage_disconnect_provider`. |
| **P1-05 (`ARQ-06`)** | `newMasterPassword?: string` frouxo em `targetVaultPolicy` | Contrato discriminado em TS e Rust (`#[serde(tag = "targetVaultPolicy")]`): `{ targetVaultPolicy: 'clean', newMasterPassword: string }` (exigindo validação `validate_setup_password` >= 12 chars) \| `{ targetVaultPolicy: 'replace_storage_only' }` (rejeitando `newMasterPassword`). |
| **P1-06 (`ARQ-07`)** | **Bug real de FK na restauração:** `sync_replicas` do snapshot pode ter linhas de `google_drive` **e** `ipfs_psa` (e `content_objects` da Fase 5 teria `volume_id` externo!), violando FK ao restaurar por um único provedor | **(1)** Semear `provider_configs` sempre com **ambos** `'google_drive'` e `'ipfs_psa'` (`enabled = 0, config_json_encrypted = NULL`) na criação/restauração do `storage.sqlite`, ativando (`enabled = 1`) apenas o provedor autenticado na sessão; **(2)** normalizar `volume_id = 'internal'` e `blob_rel_path` portátil ao serializar/restaurar snapshots remotos, eliminando qualquer violação de FK de `provider_configs` ou `volumes`! |
| **P1-07 (`ARQ-08`)** | Fase 1A mencionava registrar os 5 `vault_*recovery*` antes da implementação real na Fase 2 | **Regra estrita anti-stub:** cada fase registra em `build.rs`, `lib.rs` (`!is_cockpit`) e `node-storage.json` **exclusivamente** os comandos IPC já implementados naquela fase (Fase 1A = comandos locais de catálogo/fila/backup SQLCipher; Fase 2 = `SmkRecoveryEnvelope` + os 5 `vault_*recovery*` + `.devosenc` + `.dvbackup` + preview; Fase 3/4/5 = sync/restore remoto/volumes). |
| **P1-08 (`ARQ-09`)** | Transações multi-arquivo (`devos_vault.sqlite` + `storage.sqlite` + manifesto + `store/`) precisam de protocolo de crash-recovery passo a passo | Formalizar estados do `operation_journal` (`PREPARING` → `STAGED_VERIFIED` → `COMMITTING_SWAP` → `UPDATING_MANIFEST` → `COMPLETED` / `ROLLED_BACK`) com tabela determinística e idempotente de reconciliação no boot/unlock para cada ponto de queda de energia. |
| **P1-09 (`ARQ-10`)** | Constraints SQL completas e corrida de deduplicação simultânea do mesmo `plaintext_sha256` | Formalizar `CHECK(...)` em todos os enums/tamanhos, `ON DELETE`/`ON UPDATE` explícitos e índice único parcial `CREATE UNIQUE INDEX idx_content_verified_sha256 ON content_objects(plaintext_sha256) WHERE local_state = 'VERIFIED'` + transação `BEGIN IMMEDIATE` na promoção do `.partial`, garantindo convergência atômica de imports concorrentes idênticos. |
| **P1-10 (`ARQ-11`)** | Endurecer `scanner.rs` além de symlinks/placeholders | Rejeitar FIFOs/sockets/devices (`!ft.is_file()`), não cruzar fronteira de filesystem/mount point por padrão (`dev` Unix / volume Windows), limitar profundidade máxima (`64`) e lotes de descoberta (`500`/tx), detectar mutação durante cópia (`size` + `mtime` + hash) e validar Unicode + nomes reservados Windows (`CON`, `NUL`, `COM1..9`, `LPT1..9`). |
| **P1-11 (`ARQ-12`)** | Orçamento concreto de RAM/CPU/conexões para 100k arquivos e blobs de 20 GB | Pool cripto limitado (`<= 2` streams simultâneos × chunks de `1 MiB` → `< 16 MiB` RAM), cópia disco `<= 2` streams, rede `<= 3` transferências com canal limitado (backpressure), SQLCipher com `1` writer serializado (`BEGIN IMMEDIATE` em lote) + `<= 2` leitores WAL (queries paginadas `LIMIT <= 200`), backoff exponencial com jitter (`2s..300s`, máx. 5 tentativas). |
| **P1-12 (`ARQ-13`)** | Segurança de tokens, revogação, cache e PDF.js no `devos-preview://` | Capability tokens aleatórios de `256 bits` (nunca `fileId`/`object_id` na URL), vinculados a `(vault_epoch, object_id, mime)`, TTL curto (`10 min`), máx. `8` sessões simultâneas, **revogação instantânea em `lock_all_sessions()`**, `Cache-Control: no-store`, limite de dimensões de imagem raster (`<= 16384×16384`) e PDF.js com `enableScripting: false` e `isEvalSupported: false`. |

---

## 3. Melhorias `P2`, Testes e CI Incorporáveis Sem Atrito

1. **Taxonomia visual honesta de proteção (`P2-11`):** proibir chamar `PLAIN_MANAGED` de "Protegido" na UI — padronizar os 3 selos: **`Importado (Sem Criptografia)`**, **`Protegido (Criptografado Local)`** e **`Protegido & Sincronizado`**.
2. **Transparência na UI sobre rotação da Recovery Key (`P2-12`) e LGPD (`P2-13`):** exibir aviso claro na UI de rotação sobre snapshots retidos / não-revogação da `SMK` na v1, e detalhar no checklist jurídico da Seção 13.3 transferência internacional, retenção, publicação pública irreversível no IPFS e responsabilidade de provedores externos.
3. **Matriz de CI e Testes (`ARQ-14`, `ARQ-15`):** incluir `macos-latest` no CI caso macOS seja confirmado na Seção 13.2 (#4), além de testes de *fault injection* (queda simulada em cada passo do `operation_journal`, adulteração de HMAC do `backup-manifest.json`), testes de fuzzing/propriedade nos parsers de cabeçalho (`.devosenc`, Snapshot v1, TAR PAX `.dvbackup`, caminhos) e teste de estresse concorrente (`import + encrypt + backup + lock_vault`).
