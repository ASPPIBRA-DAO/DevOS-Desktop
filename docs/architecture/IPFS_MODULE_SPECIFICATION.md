# Especificação Oficial Unificada — Módulo IPFS & Infraestrutura DePIN

**Projeto:** ASPPIBRA-DAO DevOS Desktop  
**Módulo:** Módulo 11 — IPFS, Custódia Descentralizada & Infraestrutura DePIN  
**Edições suportadas:** `DevOS Node` (`src/app/editions/edition.node.ts`) e `DevOS Admin / Cockpit` (`src/app/editions/edition.cockpit.ts`)  
**Status do Documento:** Fonte Única da Verdade (SSOT) — consolidando e substituindo `audit/ipfs-kubo-homologation.md` e `docs/devos-workspace-audit/IPFS_LOCAL_NODE_AUDIT.md`  
**Última atualização:** 12 de dezembro de 2026  

---

## 1. Visão Geral e Rotas Ativas

O módulo IPFS do DevOS Desktop integra um nó **Kubo (IPFS oficial em Go)** ao backend nativo em Rust (Tauri v2), sem execução via shell intermediário e com verificação de integridade por **SHA-256**.

Na interface React (registrada em `src/app/router/paths.ts`, `edition.node.ts` e `edition.cockpit.ts`), o domínio ocupa **três rotas ativas**:

| Rota | Componente / Página | Responsabilidade Atual |
|---|---|---|
| `/devos/ipfs` | `src/modules/ipfs/presentation/views/ipfs-view.tsx` (`IpfsView`) | **Dashboard de Armazenamento:** status do daemon, cards de provedores (`Armazenamento Local`, `Google Drive`, `IPFS`), gráfico de atividade de dados e resumo de uso por categoria. |
| `/devos/ipfs/:providerId` | `src/modules/ipfs/presentation/views/ipfs-file-manager-view.tsx` (`IpfsFileManagerView`) | **Gerenciador de Arquivos por Provedor:** busca, filtros de tipo/data, alternância grade/lista, pastas, upload para o IPFS (via caminho informado em modal) e listagem mista de pins reais + catálogo local. |
| `/devos/infrastructure` | `src/pages/devos/infrastructure-page.tsx` (`InfrastructurePage`) | **Centro de Controle e Observabilidade da Rede IPFS:** `PowerButton` mestre, gráfico de largura de banda (`IPFSBandwidthChart`), grade de nós da rede de pinning e bloco provisório de cluster. |

---

## 2. Arquitetura do Backend Nativo (Rust / Tauri)

### 2.1. Estrutura de Arquivos Reais

| Arquivo | Responsabilidade |
|---|---|
| `src-tauri/src/modules/mod.rs` | Declara `pub mod ipfs;`. |
| `src-tauri/src/modules/ipfs/mod.rs` | Fachada pública que reexporta os submódulos abaixo. |
| `src-tauri/src/modules/ipfs/daemon.rs` | `DaemonManager`: resolve o binário `ipfs`, detecta processo externo na porta `5001` (`DaemonOrigin`), inicia/encerra daemon próprio (`DevOsSpawned`), resolve o repositório canônico e identifica isolamento exclusivo. |
| `src-tauri/src/modules/ipfs/client.rs` | `KuboClient`: cliente HTTP RPC local para `http://127.0.0.1:5001/api/v0/` (`/version`, `/id`, `/repo/stat`, `/swarm/peers`, `/swarm/connect`, `/add`, `/cat`, `/pin/add`, `/pin/rm`, `/pin/ls`, `/pin/verify`, `/routing/findprovs`). |
| `src-tauri/src/modules/ipfs/content.rs` | `upload_file` (streaming multipart com cálculo incremental de SHA-256 e registro em `managed-pins.json`) e `download_file` (gravação atômica com verificação de checksum e controle de `overwrite`). |
| `src-tauri/src/modules/ipfs/integrity.rs` | `verify_cid_custody` (auditoria dos 3 indicadores independentes: Integridade SHA-256, Custódia Local via `pin/ls` + `cat?offline=true`, Disponibilidade via `routing/findprovs`) e `verify_all_pins`. |
| `src-tauri/src/modules/ipfs/pinning.rs` | Persistência atômica do catálogo `managed-pins.json` e proteção `safe_unpin`. **Nota:** gerencia apenas o catálogo local e o unpin seguro; não possui cliente para IPFS Pinning Service API (PSA) remota. |
| `src-tauri/src/modules/ipfs/models.rs` | DTOs serializados para IPC e respostas Kubo (`IpfsDaemonStatus`, `StorageProofChallenge`, `StorageProofResponse`, `ManagedPinRecord`, `IpfsCidCustodyStatus`, etc.). |
| `src-tauri/src/commands/ipfs_commands.rs` | Implementa os 13 endpoints `#[tauri::command]` expostos ao frontend. |
| `src-tauri/src/commands/mod.rs` | Reexporta `ipfs_commands::*`. |
| `src-tauri/src/lib.rs` | Registra os 13 comandos IPFS no `tauri::generate_handler!`. |
| `src-tauri/src/tests/ipfs_integration_tests.rs` | Suíte de testes de integração Rust do módulo IPFS. |

### 2.2. Políticas de Segurança, Portas e Repositório Canônico

1. **Zero execução via shell:** `DaemonManager` nunca invoca `sh -c` ou `bash -c`; executa o binário `ipfs` diretamente com argumentos estritos.
2. **Ordem de resolução do binário `ipfs`:** `PATH` do sistema e, em seguida, `~/.local/opt/kubo/v0.43.1/ipfs`, `~/.local/bin/ipfs`, `~/.bin/ipfs`, além de caminhos padrão de sistema.
3. **Escuta estritamente local para controle administrativo:**
   - **API RPC:** `http://127.0.0.1:5001/api/v0/` (`/ip4/127.0.0.1/tcp/5001`).
   - **Gateway Local:** `/ip4/127.0.0.1/tcp/8080`.
   - **Swarm P2P:** `/ip4/0.0.0.0/tcp/4001` e `/ip4/0.0.0.0/udp/4001/quic-v1`.
4. **Preservação de processos externos (`DaemonOrigin`):** se a porta `5001` já estiver respondendo a um daemon de terceiros (`DaemonOrigin::External`), o DevOS conecta-se apenas como cliente e bloqueia `shutdown_if_spawned_by_devos()`.
5. **Repositório canônico dedicado:**
   - Caminho padrão em `DaemonManager::get_dedicated_devos_repo_dir()` e `pinning::get_catalog_path()`: `$APP_DATA_DIR/devos/ipfs/` (ex.: `/home/sandro/.local/share/devos/ipfs/`).
   - Respeita `IPFS_PATH` quando definido no ambiente.
   - Catálogo de pins gerenciados: `$APP_DATA_DIR/devos/ipfs/managed-pins.json` (gravado atomicamente via `.json.tmp` + `sync_all` + `rename`).
6. **Proteção de desfixação (`safe_unpin`):**
   - Em repositório compartilhado (`!is_exclusive_devos_repo()`), qualquer remoção exige confirmação explícita (`confirm_shared_repo_unpin = true` ou `force_external_unpin = true`).
   - Em repositório exclusivo, CIDs fora do contexto ativo exigem confirmação explícita.
7. **Nota sobre `execute_storage_proof` (ADR-012):**
   - Em `src-tauri/src/commands/ipfs_commands.rs`, o comando calcula `SHA256(ServerNonce || ":" || CID)` e retorna `signature` derivada dos primeiros 16 bytes do digest com `node_operational_pubkey` fixa/demonstrativa.
   - O documento formal do **ADR-012** ainda não existe no repositório.

---

## 3. Contratos IPC e Estado Real de Exposição na UI

Comunicação exclusiva via:
- **Contratos:** `src/platform/tauri/contracts/ipfs-contracts.ts`
- **Bridge:** `src/platform/tauri/ipfs/ipfs-bridge.ts` (`IpfsBridge`)

| Comando Tauri (`ipfs_commands.rs`) | Método `IpfsBridge` | Status Atual na UI Ativa | Observação Técnica |
|---|---|---|---|
| `get_ipfs_daemon_status` | `getDaemonStatus()` | **Ativo** (`/devos/ipfs`, `/devos/infrastructure`) | Polling a cada 5s via `useIpfsDaemon`. |
| `ipfs_list_managed_pins` | `listManagedPins()` | **Ativo** (`/devos/ipfs`, `/devos/ipfs/:providerId`) | Carregado via `useIpfsStorage`. |
| `ipfs_upload_file` | `uploadFile(options)` | **Ativo** (`/devos/ipfs/:providerId`) | Modal de upload em `IpfsFileManagerView` com campo manual de caminho (`file_path`). |
| `ipfs_start_daemon` | `startDaemon()` | **Sem UI ativa** (somente hook) | `PowerButton` em `/devos/infrastructure` ainda usa estado local; `IpfsNodeStatus` está órfão. |
| `ipfs_stop_daemon` | `stopDaemon()` | **Sem UI ativa** (somente hook) | Disponível em `useIpfsDaemon`, sem botão montado nas rotas atuais. |
| `ipfs_restart_daemon` | `restartDaemon()` | **Sem UI ativa** (somente hook) | Disponível em `useIpfsDaemon`, sem botão montado nas rotas atuais. |
| `ipfs_download_file` | `downloadFile(options)` | **Sem UI ativa** (somente hook) | `useIpfsStorage.downloadFile` existe, mas `IpfsFileList` está órfão e `IpfsFileManagerView` não tem botão de download. |
| `ipfs_unpin_cid` | `unpinCid(request)` | **Sem UI ativa** (somente hook) | `useIpfsStorage.unpinCid` existe, mas `IpfsFileList` está órfão. |
| `ipfs_verify_cid_custody` | `verifyCidCustody(cid, sha256?)` | **Sem UI ativa** (somente hook) | `useIpfsStorage.verifyCustody` existe, mas `IpfsFileList` e `IpfsPinningStatus` estão órfãos. |
| `ipfs_pin_cid` | `pinCid(request)` | **Sem UI** | Disponível em `useIpfsStorage.pinCid`. |
| `ipfs_verify_all_pins` | `verifyAllPins()` | **Sem UI** | Disponível apenas em `IpfsBridge`. |
| `ipfs_query_providers` | `queryProviders(cid)` | **Sem UI** | Disponível apenas em `IpfsBridge`. |
| `execute_storage_proof` | `executeStorageProof(challenge)` | **Sem UI** | `StorageProofCard` está órfão e é apenas estático. |

> **Lacuna no IPC para Observabilidade:** `KuboClient::get_swarm_peers()` já está implementado em `src-tauri/src/modules/ipfs/client.rs`, mas ainda não possui comando `#[tauri::command]` nem método em `IpfsBridge`. O endpoint de banda `/api/v0/stats/bw` também ainda não existe no `KuboClient`.

---

## 4. Arquitetura Frontend e Matriz Real vs. Mock

### 4.1. Hooks e Fallbacks (`src/modules/ipfs/hooks/`)

- **`use-ipfs-daemon.ts` (`useIpfsDaemon`):** consulta `IpfsBridge.getDaemonStatus()` a cada `5000ms` quando `isTauriDesktop()` é verdadeiro. Fora do Tauri (preview web), retorna dados simulados (`running: true`, `peers_count: 12`, `repo_size_bytes: 1048576`, `version: '0.43.1'`, `origin: 'DevOsSpawned'`).
- **`use-ipfs-storage.ts` (`useIpfsStorage`):** carrega `IpfsBridge.listManagedPins()` no Tauri. Fora do Tauri, retorna 1 registro ilustrativo (`arquivo_texto.txt`). Expõe `uploadFile`, `downloadFile`, `pinCid`, `unpinCid`, `verifyCustody` e `custodyMap`.

### 4.2. Rotas `/devos/ipfs` e `/devos/ipfs/:providerId`

| Arquivo | Fonte de Dados Atual | Real vs. Mock |
|---|---|---|
| `ipfs-view.tsx` (`IpfsView`) | `useIpfsDaemon` + `useIpfsStorage` | Orquestra os 3 componentes abaixo e navega para `/devos/ipfs/:providerId`. |
| `ipfs-storage-providers.tsx` (`IpfsStorageProviders`) | `localRepoBytes` no card `IPFS` | **Híbrido:** card `IPFS` usa `repo_size_bytes` real (cota padrão `10 GB`); `Armazenamento Local` (`2.24 / 22.35 GB`) e `Google Drive` (`4.47 / 22.35 GB`) são estáticos. |
| `ipfs-data-activity-card.tsx` (`IpfsDataActivityCard`) | `PERIOD_SERIES` interno | **Mock:** barras empilhadas estáticas (`Semanal`, `Mensal`, `Anual`) em GB. |
| `ipfs-storage-overview-card.tsx` (`IpfsStorageOverviewCard`) | `files` + `DEFAULT_CATEGORIES` | **Condicional:** usa os pins reais apenas quando `files.length > 1`; com 0 ou 1 arquivo, exibe distribuição ilustrativa fixa (`76%`, cota `44.7 GB`). |
| `ipfs-file-manager-view.tsx` (`IpfsFileManagerView`) | `useIpfsStorage` + arrays locais | **Híbrido:** quando `providerId === 'ipfs'`, combina `realPins` com `INITIAL_FILES` e `INITIAL_FOLDERS` estáticos; cria pastas apenas em estado React e envia arquivos via `uploadFile(uploadPath, true)` em modal de texto. |

### 4.3. Rota `/devos/infrastructure` (`src/pages/devos/infrastructure-page.tsx`)

- **Estado atual do código:**
  - **Topo (`PowerButton` + `IPFSBandwidthChart`):** `PowerButton` (`src/shared/components/power-button/`) alterna apenas o estado local `isNodeActive`, combinado com `isOnline` (`effectiveOnline = isNodeActive && isOnline`). `IPFSBandwidthChart` (`ipfs-bandwidth-chart.tsx`) renderiza gráfico SVG puro (spline Fritsch–Carlson, modos `Simples` / `Técnico`, janelas `5m | 15m | 1h | 6h`), porém **toda a série de `Kb/s` ainda é gerada localmente** por `generateTelemetrySeries()`.
  - **Meio (`REDE DE PINNING`):** renderiza 4 cards estáticos (`PINNING_NODES`: `node-gru-01`, `node-gig-01`, `node-mia-01`, `node-iad-01`).
  - **Base (`Armazenamento em Nuvem (Cluster)`):** renderiza 3 buckets estáticos (`CLUSTER_BUCKETS`) com o componente animado `IpfsCube` (`src/shared/components/ipfs-cube/`).

- **Especificação-alvo aprovada para `/devos/infrastructure`:**
  1. **Fronteira arquitetural:** `InfrastructurePage` deve ser exclusivamente camada de composição, sem lógica de rede direta (tudo via `useIpfsDaemon` / `IpfsBridge`).
  2. **Seção 1 — Status & Tráfego P2P:** conectar `PowerButton` a `startDaemon()` / `stopDaemon()`; exibir identidade (`PeerID`, versão Kubo, `origin`), contribuição (`repoSizeBytes`, `peersCount`) sem poluir o card do gráfico; alimentar `IPFSBandwidthChart` com `/api/v0/stats/bw` real.
  3. **Seção 2 — Serviços de Pinning Disponíveis (Nó Local + Provedores PSA):** substituir os cards estáticos de APY/stake por catálogo real combinando Nó Local (acompanha `PowerButton`) e provedores remotos compatíveis com **IPFS Pinning Service API (PSA)** (ex.: Pinata), após implementação do suporte PSA no Rust (`pinning.rs` + comandos IPC).
  4. **Seção 3 — Pares Conectados (Mapa Global & Tabela de Peers):** substituir `CLUSTER_BUCKETS` por mapa global com legenda de escala (`Peers: 1-10 | 10-100 | 100+`), contador total de pares, tabela ordenável por latência (`LOCATION`, `LATENCY`, `PEER ID`, `CONNECTION`, `OPEN STREAMS`, `AGENT VERSION` opcional) alimentada por futuro comando `ipfs_list_swarm_peers` (`/api/v0/swarm/peers?verbose=true&streams=true&latency=true`) e notificações via `sonner` (`src/shared/components/snackbar`).

---

## 5. Inventário de Arquivos Órfãos ("Zumbis") e Dívidas de Testes

### 5.1. Componentes exportados em `src/modules/ipfs/index.ts` sem uso em rotas

Estes 6 componentes pertenciam ao layout anterior de `/devos/ipfs` e hoje são importados **apenas** pelo arquivo de teste `src/test/ipfs-module.spec.tsx`:

| Arquivo | Função Original | Situação / Observação |
|---|---|---|
| `src/modules/ipfs/presentation/components/ipfs-node-status.tsx` | Painel de telemetria e botões Start / Stop / Restart do daemon. | **Órfão** — única UI existente para `startDaemon`, `stopDaemon` e `restartDaemon`. |
| `src/modules/ipfs/presentation/components/ipfs-upload-panel.tsx` | Formulário de upload por caminho de texto com switch de pin e último resultado. | **Órfão** — substituído funcionalmente pelo modal de `IpfsFileManagerView`. |
| `src/modules/ipfs/presentation/components/ipfs-file-list.tsx` | Tabela de `managed-pins.json` com ações Verificar Custódia, Baixar (`/tmp/...`) e Desfixar. | **Órfão** — única UI existente para `downloadFile`, `unpinCid` e `verifyCidCustody`. |
| `src/modules/ipfs/presentation/components/ipfs-pinning-status.tsx` | Exibe os 3 indicadores de custódia de um CID (`Integrity`, `Custody`, `Availability`). | **Órfão** — sem consumidor ativo na UI. |
| `src/modules/ipfs/presentation/components/ipfs-daemon-metric.tsx` | KPI compacto (`MetricBox`) de peers/status do daemon. | **Órfão** — sem consumidor ativo na UI. |
| `src/modules/ipfs/presentation/components/storage-proof-card.tsx` | Card estático informativo do ADR-012. | **Órfão e desatualizado** — exibe fórmula `SHA256(ServerNonce \|\| RawBlockBytes)`, divergindo do Rust que computa `SHA256(ServerNonce \|\| ":" \|\| CID)`. |

### 5.2. Testes Desalinhados

| Arquivo de Teste | Situação Atual |
|---|---|
| `src/test/infrastructure-page.spec.tsx` | **Desatualizado:** testa seletores de uma versão antiga da página (`bchain-cube-viewport`, `bchain-cube-stage`, `DEPIN • PROOF-OF-STAKE • HOLDERS ATIVOS`, `BLOCO #1`, `MINERAR BLOCO`) que não existem mais em `src/pages/devos/infrastructure-page.tsx`. |
| `src/test/ipfs-module.spec.tsx` | Cobre os 13 métodos de `IpfsBridge` via mocks IPC e instancia `IpfsView` + os 6 componentes atualmente órfãos. |

---

## 6. Homologação Operacional (Kubo v0.43.1) e Diretrizes do Workspace

### 6.1. Resultados Homologados em Ambiente Controlado (01/11/2026)

Em teste operacional conduzido em Linux `x86_64` com binário oficial **Kubo `v0.43.1`**:
- **Distribuição validada:** `kubo_v0.43.1_linux-amd64.tar.gz` (checksum SHA-512 validado; SHA-256 `3f2bf974ab2a3ec6d997fac7d8cb46f59983a7cddd0b55ef998e6ce379155fb2`), instalado em `/home/sandro/.local/opt/kubo/v0.43.1/ipfs` com link em `/home/sandro/.local/bin/ipfs`.
- **Nó 1 (DevOS Principal):** repositório `/home/sandro/.local/share/devos/ipfs`, PeerID `12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK`, RPC `127.0.0.1:5001`, Gateway `127.0.0.1:8080`, Swarm `4001`, origem `DaemonOrigin::DevOsSpawned`, `is_exclusive_devos_repo() == true`.
- **Upload em streaming (`ipfs_upload_file`):** validado para texto (`51 B`, CID `QmbuBwD15hcuFFTJTAjcmNTpi6S7d8dEBSZZbGjqXd1Hc4`), nome com acentos/espaços (`63 B`, CID `QmPSpFeNNmAZyLnsDsShCnNfrMNPmwAV3bW9fi67yjSWwA`), binário (`5.000 B`) e payloads de `270 KiB` e `2.5 MiB` com SHA-256 incremental.
- **Pinning e Auditoria:** `ipfs_pin_cid`, `ipfs_verify_all_pins` (`0` blocos corrompidos) e `ipfs_verify_cid_custody` (`IntegrityState::Confirmed`, `CustodyState::RecursivePin`) validados.
- **Download atômico (`ipfs_download_file`):** validado com `overwrite = false`, `overwrite = true` e aborto seguro quando o SHA-256 esperado diverge.
- **Desfixação segura (`ipfs_unpin_cid`):** bloqueio de pin externo confirmado e liberação controlada via `force_external_unpin = true`.
- **Transferência P2P entre 2 nós:** conteúdo de `5.000 B` publicado no Nó 1 (porta `5001` / Swarm `4001`) recuperado fisicamente pelo Nó 2 (`/tmp/devos-ipfs-node2`, porta `5002` / Swarm `4002`, PeerID `12D3KooWANmR28qMA4k163BRHBdFNgVAYuWRGCnXPYJHqfLoYu23`) via libp2p com SHA-256 idêntico (`0x2e652bf1f349cfce1e7a57a0dfdca99b0c6dfec94cb4c489242d45ee0c961a86`).

### 6.2. Nota sobre Disponibilidade do Binário no Host & Diretrizes de Workspace

- Na auditoria de ambiente de 05/11/2026 (`DEVOS_WORKSPACE_AUDIT_UNIFICADO.md`), o binário `ipfs`/`kubo` não estava no `PATH` e `~/.local/share/devos/ipfs/` não estava inicializado (conforme diretriz de **não inicializar o daemon nem gerar PeerID fictício** na primeira apresentação do workspace; ver também pendência `DEV-004` de empacotamento sidecar no Tauri).
- **Categorização conceitual de conteúdos no workspace (`DevOS/04 - REDE IPFS/`):**
  1. **Arquivos Locais:** dados armazenados apenas no disco do usuário.
  2. **Conteúdos Publicados:** arquivos indexados com `CID` distribuídos sob demanda na rede IPFS.
  3. **Conteúdos Pinados:** arquivos retidos localmente pelo nó operador com proteção contra GC.
  4. **Conteúdos Privados Criptografados:** arquivos cifrados localmente antes do upload para a rede.

---

## 7. Roadmap Técnico Consolidado

### Higiene de Código e Testes (Curto Prazo)
- [ ] Decidir o destino dos 6 componentes órfãos em `src/modules/ipfs/presentation/components/`: reintegrar controles essenciais (`IpfsNodeStatus`, `IpfsFileList`, `IpfsPinningStatus`) em `/devos/ipfs` / `/devos/ipfs/:providerId` ou remover os realmente obsoletos (`IpfsDaemonMetric`, `StorageProofCard`, `IpfsUploadPanel`) e limpar `src/modules/ipfs/index.ts`.
- [ ] Atualizar `src/test/infrastructure-page.spec.tsx` para refletir a `InfrastructurePage` atual.
- [ ] Remover ou arquivar os documentos legados absorvidos (`audit/ipfs-kubo-homologation.md` e `docs/devos-workspace-audit/IPFS_LOCAL_NODE_AUDIT.md`) após confirmação de equipe.

### Backend Rust (`src-tauri/src/`)
- [ ] Expor `ipfs_list_swarm_peers` usando `KuboClient::get_swarm_peers()` (expandido com `verbose=true&streams=true&latency=true`).
- [ ] Implementar e expor `ipfs_get_bandwidth_stats` consumindo `/api/v0/stats/bw` do Kubo.
- [ ] Implementar cliente e comandos IPC para **IPFS Pinning Service API (PSA)** em `pinning.rs`.
- [ ] Empacotar binário Kubo como sidecar no bundle Tauri (`DEV-004`).
- [ ] Formalizar documento do **ADR-012** e alinhar assinatura real (sem chave hardcoded) e fórmula entre Rust e frontend.

### Frontend (`/devos/infrastructure` e `/devos/ipfs`)
- [ ] Conectar `PowerButton` de `/devos/infrastructure` a `startDaemon()` / `stopDaemon()` de `useIpfsDaemon` e alimentar `IPFSBandwidthChart` com `/api/v0/stats/bw`.
- [ ] Substituir `PINNING_NODES` (estático) pela visão de **Serviços de Pinning Disponíveis (Nó Local + PSA/Pinata)**.
- [ ] Substituir `CLUSTER_BUCKETS` (estático) pelo **Mapa Global de Peers + Legenda (`1-10 | 10-100 | 100+`) + Tabela de Pares Conectados**.
- [ ] Em `/devos/ipfs/:providerId` (`IpfsFileManagerView`), substituir o campo manual de caminho no modal de upload por seletor nativo de arquivos (`@tauri-apps/plugin-dialog`), remover dados fictícios (`INITIAL_FOLDERS` / `INITIAL_FILES`) e expor ações reais de download, unpin e auditoria de custódia.
- [ ] Substituir os dados estáticos de `IpfsDataActivityCard`, `IpfsStorageOverviewCard` (quando `files.length <= 1`) e cards locais/Drive de `IpfsStorageProviders` por métricas reais ou estados vazios explícitos.
