# Documentação Unificada do Módulo IPFS & Infraestrutura DePIN

**Projeto:** ASPPIBRA-DAO DevOS Desktop  
**Módulo:** Módulo 11 — IPFS, Custódia Descentralizada & Monitoramento de Rede  
**Edições suportadas:** `DevOS Node` (`edition.node.ts`) e `DevOS Admin / Cockpit` (`edition.cockpit.ts`)  
**Última atualização:** 22 de novembro de 2026  
**Documentos consolidados:**
- `audit/ipfs-kubo-homologation.md` (Homologação Operacional Fase A — 01/11/2026)
- `docs/devos-workspace-audit/IPFS_LOCAL_NODE_AUDIT.md` (Auditoria de Nó Local e Diretrizes — 05/11/2026)
- Estado atual do código em `src/modules/ipfs/`, `src/pages/devos/infrastructure-page.tsx`, `src/platform/tauri/ipfs/` e `src-tauri/src/modules/ipfs/`

---

## 1. Visão Geral

O módulo IPFS do DevOS Desktop fornece uma camada nativa de armazenamento descentralizado e operação de nó **Kubo (IPFS oficial em Go)** integrada diretamente ao backend Rust (Tauri v2), sem dependência de shell intermediário e com rastreabilidade criptográfica de integridade (SHA-256).

Na interface do aplicativo, o domínio é dividido em **duas rotas complementares**:

| Rota | Página | Responsabilidade Principal |
|---|---|---|
| `/devos/infrastructure` | `src/pages/devos/infrastructure-page.tsx` | **Centro de Controle e Observabilidade da Rede IPFS:** controle mestre de energia do nó (`PowerButton`), diagnóstico e largura de banda P2P (`IPFSBandwidthChart`), catálogo de serviços de pinning disponíveis (Nó Local + provedores remotos PSA/Pinata) e mapa global + tabela de pares P2P conectados. |
| `/devos/ipfs` | `src/modules/ipfs/presentation/views/ipfs-view.tsx` | **Operação de Armazenamento & Custódia Local:** gerenciamento do daemon Kubo, upload/download em streaming, gestão de pins (`managed-pins.json`), auditoria de custódia (3 indicadores) e prova de armazenamento DePIN (ADR-012). |

---

## 2. Arquitetura do Backend Nativo (Rust / Tauri)

### 2.1. Estrutura de Arquivos (`src-tauri/src/modules/ipfs/`)

| Arquivo | Responsabilidade |
|---|---|
| `mod.rs` | Fachada pública do módulo nativo IPFS. |
| `daemon.rs` | `DaemonManager`: controle de ciclo de vida do binário `ipfs` (iniciar, parar, reiniciar, consultar status), detecção de processos externos e resolução do diretório canônico do repositório. |
| `client.rs` | `KuboClient`: cliente HTTP RPC local contra `http://127.0.0.1:5001/api/v0/` (`/id`, `/version`, `/add` multipart streaming, `/cat`, `/pin/add`, `/pin/rm`, `/pin/ls`, `/pin/verify`, `/routing/findprovs`). |
| `content.rs` | Operações de alto nível de upload em streaming com cálculo incremental de SHA-256, download com gravação atômica e validação de checksum. |
| `integrity.rs` | Auditoria dos 3 pilares independentes de um CID (Integridade Criptográfica, Custódia Local e Disponibilidade P2P na DHT) e verificação global de todos os pins. |
| `pinning.rs` | Gestão do catálogo `managed-pins.json`, proteção `safe_unpin` contra remoção acidental de pins externos e suporte à IPFS Pinning Service API (PSA). |
| `models.rs` | DTOs serializados para IPC (`IpfsDaemonStatus`, `ManagedPinRecord`, `IpfsCidCustodyStatus`, `StorageProofChallenge`, etc.). |
| `commands/ipfs_commands.rs` | Endpoints `#[tauri::command]` expostos ao frontend. |

### 2.2. Políticas de Segurança e Isolamento do Nó Local

1. **Zero execução via shell:** o `DaemonManager` nunca invoca `sh -c` ou `bash -c`; executa o binário diretamente com argumentos estritos.
2. **Escuta estritamente local para controle:**
   - **API Administrativa RPC:** `/ip4/127.0.0.1/tcp/5001` (exclusivamente localhost).
   - **Gateway Local:** `/ip4/127.0.0.1/tcp/8080` (exclusivamente localhost).
   - **Swarm P2P:** `/ip4/0.0.0.0/tcp/4001` e `/ip4/0.0.0.0/udp/4001/quic-v1`.
3. **Preservação de processos externos:** se a porta `5001` já estiver ocupada por um daemon IPFS do sistema operacional (`DaemonOrigin::External`), o DevOS conecta-se apenas como cliente e bloqueia encerramento/reinício destrutivo.
4. **Repositório canônico dedicado:**
   - Caminho padrão: `$APP_DATA_DIR/devos/ipfs/` (ex.: `/home/<usuario>/.local/share/devos/ipfs/`).
   - Respeita `IPFS_PATH` caso definida explicitamente pelo usuário.
5. **Proteção de pins externos (`safe_unpin`):** desfixação de conteúdos não registrados em `managed-pins.json` é bloqueada por padrão, exigindo autorização explícita (`force_external_unpin: true`).

---

## 3. Contratos IPC e Bridge Frontend

A comunicação entre React e Rust passa exclusivamente por:
- **Contratos:** `src/platform/tauri/contracts/ipfs-contracts.ts`
- **Bridge:** `src/platform/tauri/ipfs/ipfs-bridge.ts` (`IpfsBridge`)

| Comando Tauri (Rust) | Método `IpfsBridge` | Exposto na UI? | Observação |
|---|---|---|---|
| `get_ipfs_daemon_status` | `getDaemonStatus()` | Sim | Polling a cada 5s via `useIpfsDaemon`. |
| `ipfs_start_daemon` | `startDaemon()` | Sim (`/devos/ipfs`) | Pendente conectar ao `PowerButton` em `/devos/infrastructure`. |
| `ipfs_stop_daemon` | `stopDaemon()` | Sim (`/devos/ipfs`) | Bloqueado automaticamente para nós externos. |
| `ipfs_restart_daemon` | `restartDaemon()` | Sim (`/devos/ipfs`) | Apenas para nós `DevOsSpawned`. |
| `ipfs_upload_file` | `uploadFile(options)` | Sim (`/devos/ipfs`) | Streaming nativo; atualmente recebe caminho manual por texto. |
| `ipfs_download_file` | `downloadFile(options)` | Sim (`/devos/ipfs`) | Gravação atômica; atualmente destino fixo em `/tmp/<arquivo>`. |
| `ipfs_list_managed_pins` | `listManagedPins()` | Sim (`/devos/ipfs`) | Lista registros de `managed-pins.json`. |
| `ipfs_unpin_cid` | `unpinCid(request)` | Sim (`/devos/ipfs`) | Com diálogo de confirmação na tabela. |
| `ipfs_verify_cid_custody` | `verifyCidCustody(cid, sha256?)` | Sim (`/devos/ipfs`) | Alimenta os 3 indicadores em `IpfsPinningStatus`. |
| `ipfs_pin_cid` | `pinCid(request)` | **Não** | Disponível no hook `useIpfsStorage`, sem formulário na UI. |
| `ipfs_verify_all_pins` | `verifyAllPins()` | **Não** | Disponível na bridge, ainda sem botão na UI. |
| `ipfs_query_providers` | `queryProviders(cid)` | **Não** | Disponível na bridge, ainda sem painel na UI. |
| `execute_storage_proof` | `executeStorageProof(challenge)` | **Não** | `StorageProofCard` hoje é apenas informativo. |

---

## 4. Arquitetura Frontend e Responsabilidades

### 4.1. Módulo IPFS (`src/modules/ipfs/`)

| Arquivo | Responsabilidade |
|---|---|
| `index.ts` | Fachada pública do módulo (exporta hooks, view e componentes). |
| `hooks/use-ipfs-daemon.ts` | Polling (5s) do status do daemon Kubo e ações `start`, `stop`, `restart`, `refresh`. |
| `hooks/use-ipfs-storage.ts` | Estado e operações de arquivos (`files`, `uploadFile`, `downloadFile`, `pinCid`, `unpinCid`, `verifyCustody`, `custodyMap`). |
| `presentation/views/ipfs-view.tsx` | Página `/devos/ipfs` que orquestra telemetria do daemon, upload, indicadores de custódia e tabela de pins. |
| `presentation/components/ipfs-bandwidth-chart.tsx` | Gráfico interativo de largura de banda em **SVG puro** (spline monotônica Fritsch–Carlson, gradientes DevOS, escala Y exata, linha de média, crosshair em gradiente, tooltip flutuante em vidro, alternância `Simples` vs `Técnico` e janelas `5m | 15m | 1h | 6h`). Controlado externamente via `isLive` e `isNodeOnline`. |
| `presentation/components/ipfs-node-status.tsx` | Telemetria detalhada do nó Kubo (`PeerID`, versão, origem, peers, tamanho do repositório, RPC local) + controles do daemon. |
| `presentation/components/storage-proof-card.tsx` | Card informativo do protocolo Pull de Prova de Armazenamento DePIN (ADR-012). |
| `presentation/components/ipfs-upload-panel.tsx` | Formulário de envio de arquivos com opção de pin recursivo e resumo do último upload. |
| `presentation/components/ipfs-pinning-status.tsx` | Exibe os 3 indicadores do CID selecionado: Integridade Criptográfica, Custódia Local e Disponibilidade P2P. |
| `presentation/components/ipfs-file-list.tsx` | Catálogo tabular dos arquivos em `managed-pins.json` com ações de Verificar, Baixar e Desfixar. |
| `presentation/components/ipfs-daemon-metric.tsx` | Widget KPI compacto (`MetricBox`) para dashboards. |

### 4.2. Página de Infraestrutura (`src/pages/devos/infrastructure-page.tsx`)

> **Guia de Orientação para Agentes de IA:** esta seção define o propósito, a composição visual e o contrato comportamental de cada bloco da página `/devos/infrastructure`. Qualquer implementação de frontend ou integração com backend Rust nesta rota deve respeitar a separação abaixo.

#### Objetivo Geral e Funções da Página (`/devos/infrastructure`)
- **Missão:** atuar como o **Centro de Controle e Observabilidade da Rede IPFS** para o usuário (`DevOS Node` e `DevOS Admin`), traduzindo a operação P2P em uma experiência visual limpa, transparente e acionável — sem misturar gestão de arquivos/uploads (que pertence a `/devos/ipfs`).
- **Jornada de leitura de cima para baixo:**
  1. **Operação & Tráfego (Seção 1):** ligar/desligar o nó via `PowerButton` mestre, confirmar conexão/identidade/contribuição e monitorar a largura de banda em tempo real e histórica (`IPFSBandwidthChart`).
  2. **Persistência & Redundância (Seção 2):** visualizar e conectar serviços de pinning disponíveis (Nó Local + provedores externos PSA como Pinata) que garantem disponibilidade 24/7, gateways dedicados com CDN e alívio de carga local.
  3. **Alcance Global & Conexões (Seção 3):** enxergar geograficamente os pares conectados no mundo (Mapa Global + escala de densidade) e inspecionar cada conexão P2P ativa na tabela detalhada (`LOCATION`, `LATENCY`, `PEER ID`, `CONNECTION`, `OPEN STREAMS`).
- **Matriz Resumida de Funções da Página:**

| Seção | Pergunta que Responde | Função Principal | Reage ao `PowerButton`? |
|---|---|---|---|
| **1. Status & Tráfego P2P** | *"Meu nó está online e como está o tráfego?"* | Ligar/desligar o nó e monitorar banda (`Simples` / `Técnico`) | Sim (ativa/pausa telemetria e daemon) |
| **2. Serviços de Pinning** | *"Onde meus arquivos ficam garantidos 24/7?"* | Apresentar nó local e provedores remotos PSA/Pinata (CDN/backup) | Parcial (nó local acompanha; nuvem segue ativa) |
| **3. Mapa & Tabela de Peers** | *"Com quem estou conectado na rede?"* | Exibir mapa global, escala de peers e tabela técnica de conexões | Sim (exibe peers ativos ou estado de espera) |

- **Regra Arquitetural de Fronteiras:** a página é exclusivamente uma **camada de composição**. Componentes visuais reutilizáveis ficam em `src/shared/components/` (`power-button/`, `ipfs-cube/`), componentes de domínio IPFS ficam em `src/modules/ipfs/presentation/components/`, e chamadas nativas passam somente por `useIpfsDaemon` / `IpfsBridge`.

#### Seção 1 — Painel de Status, Controle Mestre & Monitoramento de Tráfego P2P
- **Propósito Central:** atuar como o **painel central de diagnóstico, monitoramento e transparência do nó IPFS em tempo real** (equivalente ao painel *STATUS* do IPFS, adaptado à arquitetura limpa do DevOS Desktop), respondendo rapidamente a **4 perguntas essenciais** do operador:
  1. **O meu nó está funcionando e conectado?**
     - Confirmação imediata de conexão/atividade na rede distribuída, com controle mestre para ligar/desligar o nó (`PowerButton` + badge `Ao Vivo` / `Pausado` / `Offline`).
     - *Fonte de dados:* `useIpfsDaemon().isOnline` + `startDaemon()` / `stopDaemon()`.
  2. **Qual é a identidade e configuração técnica deste nó?**
     - Identificação única na rede (`PeerID`), versão do motor em execução (`Kubo / Agent`), origem do processo (`DevOsSpawned` vs `External`) e diagnóstico técnico/avançado.
     - *Fonte de dados:* `useIpfsDaemon().peerId`, `version`, `origin`.
  3. **Quanto estou contribuindo e com quem estou conectado?**
     - Resumo da contribuição local na rede: volume de dados hospedados localmente e alcance de descoberta de outros participantes (pares ativos).
     - *Fonte de dados:* `useIpfsDaemon().repoSizeBytes`, `peersCount`.
  4. **Como está o consumo de rede agora e ao longo do dia?**
     - Leitura instantânea do tráfego atual (`Incoming` / `Outgoing` ou `Sinalização` / `Conteúdo`) combinada com o histórico visual da largura de banda ao longo do tempo (`5m | 15m | 1h | 6h`), permitindo identificar picos de transferência ou verificar se o nó está ocioso.
     - *Fonte de dados:* `IPFSBandwidthChart` (curva real prevista via endpoint Rust `/api/v0/stats/bw`).
- **Componentes atuais da Seção 1:**
  - `PowerButton` (`src/shared/components/power-button/`) — botão mestre circular (*Dual Harmonic Halo*, `size="sm"`, `variant="emerald"`) acompanhado do rótulo `Nó Ativo` / `Nó Desligado`.
  - `IPFSBandwidthChart` (`src/modules/ipfs/presentation/components/ipfs-bandwidth-chart.tsx`) — card único em SVG puro (spline monotônica, gradientes DevOS, escala Y exata, linha de média, crosshair em gradiente, tooltip flutuante em vidro, modos `Simples` / `Técnico` e janelas `5m | 15m | 1h | 6h`).
- **Diretriz de Layout:** manter o gráfico de largura de banda limpo (sem excesso de cards internos ou textos longos); os metadados de identidade (`PeerID`, `Agent`), volume hospedado e pares descobertos devem ser distribuídos de forma limpa e equilibrada nos componentes da página sem poluir a área da curva.
- **Estado de Integração:**
  - `PowerButton`: atualmente controla o estado local `isNodeActive`; na fase de integração, será conectado a `startDaemon()` / `stopDaemon()` de `useIpfsDaemon`.
  - `IPFSBandwidthChart`: recebe `isLive={isNodeActive}` e `isNodeOnline={effectiveOnline}`; curva de `Kb/s` aguardando comando Rust `/api/v0/stats/bw`.

#### Seção 2 — Serviços de Pinning Disponíveis (Rede de Pinning & Provedores PSA)
- **Propósito Central:** demonstrar e gerenciar os **serviços de pinning (fixação) disponíveis** para o usuário (combinando o nó local com provedores externos compatíveis com *IPFS Pinning Service API — PSA*, como o **Pinata**), explicando e habilitando redundância real para que arquivos/CIDs não sejam removidos pela coleta de lixo (*garbage collection*) da rede.
- **Pilares Funcionais da Seção:**
  1. **Disponibilidade Contínua (24/7):** garante que conteúdos fixados em provedores remotos (ex.: Pinata) permaneçam acessíveis na rede IPFS mesmo quando o computador ou o aplicativo local do usuário estiver desligado.
  2. **Alívio de Carga Local:** reduz a dependência exclusiva de disco e banda de upload do nó local, distribuindo entrega e persistência.
  3. **Gateways Dedicados / CDN & Integração PSA:** exibe provedores configuráveis com suporte a fixação de arquivos/pastas/CIDs, entrega rápida via gateways dedicados e status de conexão/cota.
  4. **Transparência de Provedores:** cada card apresenta a identificação do serviço/nó de pinning, status de conexão/verificação, disponibilidade, volume/cota ou métricas operacionais e ação de configurar/conectar.
- **Comportamento esperado com o Controle Mestre (`PowerButton`):**
  - Diferenciar claramente o estado do **nó local** (que acompanha o `PowerButton`: `Ativo` ↔ `Nó em Espera (Desligado)`) dos **provedores remotos de pinning** (que continuam disponíveis na nuvem mesmo com o nó local desligado).
- **Estado de Integração:**
  - *UI atual:* exibe grid responsivo de 4 cards (`PINNING_NODES`, atualmente estático).
  - *Backend Rust existente:* `src-tauri/src/modules/ipfs/pinning.rs` já prevê suporte à especificação **IPFS Pinning Service API (PSA)**; pendente expor comandos IPC de listagem/configuração de provedores remotos (ex.: Pinata) na UI.

#### Seção 3 — Pares Conectados (Mapa Global & Tabela de Peers P2P)
- **Propósito Central:** apresentar a distribuição geográfica e os detalhes técnicos dos nós *peer-to-peer* conectados ao nó IPFS local, substituindo o bloco estático provisório `Armazenamento em Nuvem (Cluster)`.
- **Estrutura Visual Prevista (3 blocos):**
  1. **Mapa Global de Peers + Contador Central:** mapa-múndi pontilhado/clean com marcadores proporcionais de concentração de nós e contador centralizado do total de pares ativos (ex.: `1204 PEERS`), acompanhado de **legenda de escala alinhada à direita** logo abaixo do mapa (`Peers: 1-10 | 10-100 | 100+`) para interpretar a densidade sem poluir o topo.
  2. **Tabela Estruturada de Pares Conectados** (com rolagem vertical e ordenação por latência):
     - **LOCATION:** bandeira do país + país/cidade (quando resolvível por GeoIP).
     - **LATENCY (`ms`):** tempo de resposta entre o nó local e o par remoto (ex.: `17ms`, `24ms`).
     - **PEER ID:** identificador criptográfico único do nó remoto (ex.: `12D3...1pPo`, com ícone/avatar visual e cópia rápida).
     - **CONNECTION:** transporte/protocolo ativo (ex.: `ip4 • udp • quic-v1`) e/ou duração da conexão.
     - **OPEN STREAMS:** fluxos libp2p abertos com aquele par (ex.: `/ipfs/bitswap/1.2.0`, `/ipfs/kad/1.0.0`, `Identify`).
     - **AGENT VERSION** *(opcional/modo técnico)*: implementação e versão do software do par remoto (`kubo/...`, `go-ipfs/...`).
  3. **Feedback de Operações (Toast):** notificações discretas via sistema oficial `sonner` (`src/shared/components/snackbar`) confirmando ações de rede/pinning no nó local (ex.: confirmação de pin bem-sucedido).
- **Comportamento esperado com o Controle Mestre (`PowerButton`):** quando o nó estiver desligado, limpar/pausar a lista ativa e exibir estado de espera; quando ligado, atualizar o mapa, contador e tabela com os pares reais.
- **Estado de Integração:**
  - *UI atual:* ainda exibe o bloco provisório estático `CLUSTER_BUCKETS` (aguardando substituição pelo componente de Mapa + Tabela de Peers).
  - *Backend Rust previsto:* novo comando IPC `ipfs_list_swarm_peers` consumindo `/api/v0/swarm/peers?verbose=true&streams=true&latency=true` do Kubo.

### 4.3. Componentes Visuais Compartilhados Utilizados (`src/shared/components/`)

- **`src/shared/components/power-button/`** (`PowerButton`): botão circular reutilizável estilo *Dual Harmonic Halo* (MUI + Emotion `keyframes`, zero CSS global, tamanhos `sm | md | lg`, variantes `emerald | indigo`, suporte a tema claro/escuro).
- **`src/shared/components/ipfs-cube/`** (`IpfsCube`): cubo 3D animado usado nos cards de buckets do cluster.

---

## 5. Homologação Operacional Consolidada (Fase A)

Resumo dos resultados validados em ambiente Linux `x86_64` com Kubo oficial (`audit/ipfs-kubo-homologation.md`):

- **Binário homologado:** Kubo `v0.43.1` (`kubo_v0.43.1_linux-amd64.tar.gz`, checksums SHA-512 e SHA-256 validados).
- **Upload em streaming:** validado com arquivos texto, nomes com acentuação/espaços, binários e payloads de `270 KiB` e `2.5 MiB` com SHA-256 incremental.
- **Pinning & Auditoria:** `ipfs_pin_cid`, `ipfs_verify_all_pins` (`0` blocos corrompidos) e `ipfs_verify_cid_custody` (`IntegrityState::Confirmed`, `CustodyState::RecursivePin`) aprovados.
- **Download atômico:** validado com `overwrite = false`, `overwrite = true` e aborto seguro quando o checksum esperado diverge.
- **Desfixação segura (`safe_unpin`):** bloqueio de pins externos confirmado; liberação somente com `force_external_unpin = true`.
- **Transferência P2P entre 2 nós independentes:** conteúdo publicado no Nó 1 (porta `5001` / Swarm `4001`) recuperado fisicamente pelo Nó 2 (porta `5002` / Swarm `4002`) via libp2p com SHA-256 idêntico.

---

## 6. Categorização Conceitual de Conteúdos no Workspace

Conforme diretriz de `docs/devos-workspace-audit/IPFS_LOCAL_NODE_AUDIT.md`, os conteúdos manipulados pelo usuário são classificados em 4 categorias distintas:

1. **Arquivos Locais:** dados armazenados exclusivamente no disco do usuário, ainda não publicados na rede.
2. **Conteúdos Publicados:** arquivos indexados com `CID` distribuídos sob demanda pela rede IPFS.
3. **Conteúdos Pinados:** arquivos que o nó operador retém localmente com garantia contra coleta de lixo (GC).
4. **Conteúdos Privados Criptografados:** arquivos cifrados localmente antes de qualquer envio para a rede.

---

## 7. Pendências e Roadmap Técnico

### Backend Rust
- [ ] Expor comando IPC `ipfs_get_bandwidth_stats` consumindo `/api/v0/stats/bw` do Kubo para alimentar a curva de `Kb/s` (In/Out) do `IPFSBandwidthChart` com tráfego real.
- [ ] Expor comando IPC `ipfs_list_swarm_peers` consumindo `/api/v0/swarm/peers?verbose=true&streams=true&latency=true` do Kubo para alimentar o Mapa Global e a Tabela de Peers da Seção 3.
- [ ] Formalizar documento próprio do **ADR-012** (Protocolo Pull de Prova de Armazenamento DePIN).

### Frontend — `/devos/infrastructure`
- [ ] Conectar o `PowerButton` do topo aos métodos reais `startDaemon()` / `stopDaemon()` de `useIpfsDaemon` após conclusão da estilização da página.
- [ ] Refatorar a **Seção 2** para apresentar os **Serviços de Pinning Disponíveis** (Nó Local + provedores remotos compatíveis com PSA, como Pinata, com status, cota/disponibilidade e ação de configuração).
- [ ] Substituir o bloco provisório da **Seção 3** pelo componente de **Mapa Global de Peers + Legenda de Escala (`1-10 | 10-100 | 100+`) + Tabela Estruturada de Pares Conectados**.
- [ ] Distribuir os metadados reais de diagnóstico da Seção 1 (`PeerID`, versão Kubo, volume hospedado e total de peers) sem poluir o card do `IPFSBandwidthChart`.

### Frontend — `/devos/ipfs`
- [ ] Substituir campo de texto manual de caminho em `IpfsUploadPanel` por seletor nativo de arquivos.
- [ ] Substituir download fixo em `/tmp/<arquivo>` por diálogo nativo "Salvar como" + feedback via toast.
- [ ] Expor na UI os comandos já prontos no `IpfsBridge`: `pinCid`, `verifyAllPins`, `queryProviders` e `executeStorageProof`.
- [ ] Adicionar cópia rápida de CID e filtro/busca na tabela `IpfsFileList`.
