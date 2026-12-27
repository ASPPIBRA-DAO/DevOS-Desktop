# DevOS Desktop — ASPPIBRA DAO

> **Aplicação Desktop Nativa Institucional com IPFS & Rede de Pinning Descentralizada (Tauri v2 + Rust Core)**

---

## 🏛️ Visão Geral

O **DevOS Desktop** é o cliente nativo oficial do ecossistema **ASPPIBRA DAO**, projetado para oferecer operação de nós soberanos, gerenciamento de cofres criptográficos locais (BIP-44), telemetria em tempo real e integração com a rede descentralizada IPFS (Kubo Sidecar).

Construído sob os princípios de **Clean Architecture**, o projeto garante estrita separação entre regras de domínio puras, orquestração de aplicação, bridges de plataforma nativa e interfaces visuais responsivas.

---

## ⚡ Arquitetura Multi-Edição

O sistema utiliza compilação condicional no Rust Core e *physical tree-shaking* no bundler Vite para gerar dois executáveis desktop totalmente isolados:

* 🌐 **DevOS Node (`br.aspp.devos.node`)**: Edição pública para membros da rede e operadores de nó IPFS, com foco em telemetria, recompensas de pinning e sincronização de dados distribuídos.
* 🎛️ **DevOS Cockpit (`br.aspp.devos.cockpit`)**: Edição operacional para gestão de infraestrutura, supervisão de nós e administração da DAO.

---

## 🧭 Arquitetura do Sistema

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/devos-architecture-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/devos-architecture-light.svg" />
    <img alt="Arquitetura do Sistema DevOS Desktop — ASPPIBRA DAO" src="./docs/assets/devos-architecture-light.svg" width="100%" />
  </picture>
</p>

<details>
  <summary>🔎 <strong>Abrir diagrama interativo (Mermaid clicável — navegue direto para o código-fonte)</strong></summary>

```mermaid
flowchart TD
  node_user(("Membro ou Operador<br/>[Node · Cockpit]"))

  subgraph group_frontend["Interface da Aplicação · React 19"]
    node_app["Aplicação React<br/>[src/app/app.tsx]"]
    node_shell["Casca Nativa Zero MUI<br/>[DevOSLayout · devos-shell.tsx]"]
    node_routing["Roteamento Multi-Edição<br/>[app-router.tsx]"]
    node_modules["Módulos de Domínio (8)<br/>[ipfs · wallets · identity · docs · +4]"]
    node_node_dashboard["DevOS Node<br/>[node-dashboard-page.tsx]"]
    node_cockpit_dashboard["DevOS Cockpit<br/>[cockpit-dashboard-page.tsx]"]
  end

  subgraph group_ipc["Fronteira Tauri IPC · Tipada"]
    node_bridge["Tauri Bridge API · 9 Bridges<br/>[platform/tauri/index.ts]"]
    node_invoke["Invocação IPC<br/>[core/invoke.ts]"]
    node_commands["Comandos Nativos & Step-Up<br/>[commands/mod.rs · step_up.rs]"]
  end

  subgraph group_domains["Serviços de Domínio · Rust Core"]
    node_reports["Motor de Relatórios<br/>[reports/engine.rs]"]
    node_documents["Geração de Documentos<br/>[documents/service.rs]"]
    node_typst["Renderização Typst (PDF)<br/>[platform/typst_engine.rs]"]
    node_real_estate["Importação Imobiliária<br/>[real_estate/importer.rs]"]
    node_ipfs_core["Cliente IPFS (Kubo)<br/>[ipfs/client.rs]"]
    node_monitoring["Monitoramento RPC<br/>[monitoring/rpc_client.rs]"]
  end

  subgraph group_security["Identidade & Segurança · Zero-Trust"]
    node_identity["Serviço de Identidade<br/>[identity/service.rs]"]
    node_ssi["Identidade SSI / DID<br/>[ssi/mod.rs]"]
    node_wallets["Derivação BIP-44<br/>[wallets/derivation.rs]"]
    node_vault["Cofre Criptográfico<br/>[vault/encryption.rs]"]
  end

  subgraph group_persistence["Persistência Local & Rede"]
    node_database[("SQLite Local Criptografado<br/>[local_database.rs]")]
    node_network(("Rede IPFS Kubo & Nós RPC"))
  end

  node_user -->|"usa"| node_app
  node_app -->|"aplica layout"| node_shell
  node_app -->|"renderiza"| node_routing
  node_app -->|"orquestra"| node_modules
  node_routing -.->|"ed. node"| node_node_dashboard
  node_routing -.->|"ed. cockpit"| node_cockpit_dashboard

  node_shell -->|"window & vault IPC"| node_bridge
  node_node_dashboard -->|"IPC tipado"| node_bridge
  node_cockpit_dashboard -->|"IPC tipado"| node_bridge
  node_modules -->|"9 bridges"| node_bridge

  node_bridge -->|"exporta"| node_invoke
  node_invoke -->|"invoke()"| node_commands

  node_commands -->|"despacha"| node_reports
  node_commands -->|"despacha"| node_documents
  node_commands -->|"despacha"| node_real_estate
  node_commands -->|"despacha"| node_ipfs_core
  node_commands -->|"despacha"| node_monitoring
  node_commands -->|"autoriza & step-up"| node_identity
  node_commands -->|"autoriza & step-up"| node_wallets

  node_reports -->|"delega"| node_documents
  node_documents -->|"renderiza PDF"| node_typst

  node_identity -->|"DID & chaves"| node_ssi
  node_ssi -->|"integra cofre"| node_vault
  node_wallets -->|"cifra seeds"| node_vault

  node_ipfs_core -.->|"pinning P2P"| node_network
  node_monitoring -.->|"telemetria"| node_network
  node_real_estate -.->|"persiste lotes"| node_database
  node_identity -->|"persiste perfis"| node_database
  node_ssi -->|"persiste DIDs"| node_database
  node_vault -->|"armazena cofre"| node_database
  node_wallets -.->|"armazena carteiras"| node_database

  click node_app "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src/app/app.tsx"
  click node_shell "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src/app/layouts/core/devos-shell.tsx"
  click node_routing "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src/app/router/app-router.tsx"
  click node_modules "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/tree/main/src/modules"
  click node_node_dashboard "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src/app/editions/node/node-dashboard-page.tsx"
  click node_cockpit_dashboard "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src/app/editions/cockpit/cockpit-dashboard-page.tsx"
  click node_bridge "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src/platform/tauri/index.ts"
  click node_invoke "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src/platform/tauri/core/invoke.ts"
  click node_commands "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/commands/mod.rs"
  click node_reports "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/modules/reports/engine.rs"
  click node_documents "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/modules/documents/service.rs"
  click node_typst "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/platform/typst_engine.rs"
  click node_real_estate "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/modules/real_estate/importer.rs"
  click node_ipfs_core "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/modules/ipfs/client.rs"
  click node_monitoring "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/modules/monitoring/rpc_client.rs"
  click node_identity "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/modules/identity/service.rs"
  click node_ssi "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/modules/ssi/mod.rs"
  click node_wallets "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/modules/wallets/derivation.rs"
  click node_vault "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/modules/vault/encryption.rs"
  click node_database "https://github.com/ASPPIBRA-DAO/DevOS-Desktop/blob/main/src-tauri/src/storage/local_database.rs"

  classDef toneBlue fill:#dbeafe,stroke:#2563eb,stroke-width:1.5px,color:#172554
  classDef toneAmber fill:#fef3c7,stroke:#d97706,stroke-width:1.5px,color:#78350f
  classDef toneMint fill:#dcfce7,stroke:#16a34a,stroke-width:1.5px,color:#14532d
  classDef toneRose fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#881337
  classDef toneIndigo fill:#e0e7ff,stroke:#4f46e5,stroke-width:1.5px,color:#312e81
  class node_app,node_shell,node_routing,node_modules,node_node_dashboard,node_cockpit_dashboard toneBlue
  class node_bridge,node_invoke,node_commands toneAmber
  class node_reports,node_documents,node_typst,node_real_estate,node_ipfs_core,node_monitoring toneMint
  class node_identity,node_ssi,node_wallets,node_vault toneRose
  class node_database,node_network,node_user toneIndigo
```

</details>

---

## 🛠️ Stack Tecnológico

| Camada | Tecnologia | Propósito |
| :--- | :--- | :--- |
| **Native Core** | **Rust 2021 + Tauri v2** | Execução de alta performance, cofre local AEAD com derivação BIP-44 e persistência SQLite |
| **Frontend Framework** | **React 19 + TypeScript** | Renderização reativa de última geração com tipagem estrita de ponta a ponta |
| **Design System** | **Material-UI v9 (Dark Theme)** | Interface institucional dark com estética cibernética (`cyber-card`, `cyber-button`, `edger-lights`) |
| **Tooling & Bundler** | **Vite 8 + PNPM 10** | HMR ultra-rápido, tree-shaking multi-alvo e build determinístico |
| **Enforcement Arquitetural** | **Dependency-Cruiser** | Validação estática de pureza modular com barreira contra ciclos circulares |

---

## 🚀 Como Executar

### Pré-requisitos
* **Node.js**: `>= 20.0.0`
* **PNPM**: `>= 10.0.0`
* **Rust**: Toolchain estável atualizada (`rustc`, `cargo`)
* Dependências nativas do Tauri v2 para sua distribuição Linux/Desktop.

### Instalação
```bash
# Instalar dependências do workspace
pnpm install
```

### Desenvolvimento Frontend (Navegador)
```bash
# Iniciar frontend na edição Node
pnpm run dev:node

# Iniciar frontend na edição Cockpit
pnpm run dev:cockpit
```

### Desenvolvimento Desktop Nativo (Tauri v2)
```bash
# Executar a janela nativa na edição Node
pnpm run tauri:node:dev

# Executar a janela nativa na edição Cockpit
pnpm run tauri:cockpit:dev
```

---

## 🧪 Validação & Garantia de Qualidade

O projeto adota padrões rigorosos de integridade antes de qualquer commit:

```bash
# 1. Verificação estática de tipos TypeScript
pnpm run ts:check

# 2. Verificação de pureza e arquitetura limpa (Clean Architecture)
pnpm run check:arch

# 3. Testes unitários do núcleo Rust (Cofre e Armazenamento)
cd src-tauri && cargo test
```

---

## 🛡️ Segurança & Blindagem

* **Zero-Trust**: Nenhuma chave privada ou segredo trafega desprotegido na camada de visualização.
* **Cofre Criptográfico**: Derivação de chaves via Argon2id / AES-256-GCM no nível do sistema operacional.
* **Isolamento de IPC**: Comandos expostos ao frontend passam por listas de permissões explícitas no Tauri v2.

---

## 📄 Licença

Propriedade do ecossistema **ASPPIBRA DAO**. Todos os direitos reservados.
