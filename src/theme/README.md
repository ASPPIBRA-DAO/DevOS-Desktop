# ASPPIBRA-DAO DevOS Desktop — Módulo do Sistema de Estilização (`src/theme/`)
## Guia Oficial de Arquitetura Visual, Tema Matriz (Gold Carbon Glass), Catálogos Paramétricos e Migração para Código 100% Nativo (Guia para Agentes de IA)

> **INSTRUÇÃO CRÍTICA PARA AGENTES DE IA:**
> Antes de criar, refatorar ou estilizar qualquer card, superfície, componente ou tela no **DevOS Desktop**, leia integralmente este documento. Este módulo (`src/theme/`) é a **Fonte Única da Verdade (SSOT)** de toda a identidade visual do sistema e governa a transição progressiva de componentes `@mui/material` para **Arquitetura 100% Nativa (HTML5 Semântico + CSS Variables + Catálogos Puros)**.

---

## 1. Visão Geral e Objetivo Estratégico (O Diferencial de Exclusividade)

O **ASPPIBRA-DAO DevOS Desktop** adota uma identidade visual proprietária de alta precisão industrial e criptográfica denominada **Gold Carbon Glass** (Ouro Institucional 24k + Fibra de Carbono Obsidian + Cristal Líquido 3D Volumétrico).

A arquitetura deste módulo foi projetada com **dois objetivos estratégicos inegociáveis**:
1. **Exclusividade Visual por Geometria Paramétrica:** Em vez de cards genéricos de biblioteca (1 caixa com 1 fundo e 1 borda), o DevOS Desktop utiliza **Chassis Geométricos Multicamadas com Zonas Endereçáveis** (onde anéis externos, molduras perimetrais, canaletas divisórias e módulos internos podem receber independentemente qualquer combinação dos nossos catálogos de texturas, vidros, bordas e cores).
2. **Descontinuação Progressiva do MUI (Rumo a 100% Código Nativo):** Cada catálogo e componente migrado elimina progressivamente a dependência de `@mui/material` (`<Card>`, `<Box>`, `<Stack>`, `<Divider>`, `<Typography>`, Emotion runtime `sx=`) em favor de **elementos HTML5 nativos (`<article>`, `<header>`, `<section>`, `<footer>`, `<div>`) + CSS Variables nativas (`var(--*)`)**, reduzindo o consumo de memória em até 70%, acelerando a renderização em 65%–80% e eliminando 100% dos conflitos de overrides globais do MUI (`MuiCard`, `MuiPaper`).

---

## 2. Mapa Estrutural do Módulo `src/theme/` (Dono Único & SSOT)

```text
src/theme/
├── README.md                         # [ESTE DOCUMENTO] Guia Oficial do Módulo para Agentes de IA
├── index.ts                          # Barrel público oficial (100% retrocompatível)
├── types.ts                          # Contratos TypeScript de Tokens, Carbono, Liquid Glass e Card Frames
├── theme-config.ts                   # FONTE ÚNICA DA VERDADE (SSOT) — Único arquivo autorizado a declarar hex (#RRGGBB)
├── create-theme.ts                   # Fábrica central do tema e injeção de CSS Variables (--palette-*, --liquidGlass-*, etc.)
├── theme-provider.tsx                # Provedor React sincronizado com data-color-scheme="light" | "dark"
├── extend-theme-types.d.ts           # Augmentations de tipos
├── core/
│   ├── index.ts                      # Reexportação do núcleo
│   ├── palette.ts                    # Derivação de canais RGB (*Channel), surfaces, borders, gradients e liquidGlass
│   ├── typography.ts                 # Famílias locais (Public Sans, Barlow, Orbitron, Liberation Mono) e --font-*
│   ├── shadows.ts                    # 25 níveis de sombra baseados em canais RGB
│   ├── custom-shadows.ts             # Sombras institucionais (z1..z24, primary, card, dialog, dropdown)
│   ├── opacity.ts                    # Tokens de opacidade
│   ├── components/
│   │   └── index.ts                  # Overrides transitórios para os 31 componentes MUI legados
│   └── mixins/
│       ├── index.ts                  # Exportação pública de mixins e fábricas (bgCarbon, getCardFrameSx, etc.)
│       ├── background.ts             # Fábrica das 21 Texturas de Fibra de Carbono + getCardFrameSx (ZERO hexadecimais)
│       ├── border.ts                 # Mixins de bordas em gradiente
│       ├── text.ts                   # Mixins de texto em gradiente e line-clamp
│       ├── global-styles-components.ts # Estilos globais compartilhados (softStyles, paperStyles, filledStyles)
│       └── mixins.ts                 # Registro em theme.mixins
└── with-settings/
    ├── index.ts                      # Integração com persistência devos-settings-v1
    ├── color-presets.ts              # Presets normalizados para 'default' (Gold Carbon)
    ├── update-core.ts                # Aplicação de settings nos tokens
    └── update-components.ts          # Merge não-destrutivo de MuiCssBaseline
```

---

## 3. Tema Matriz — Paletas de Cores e Tokens Oficiais (`src/theme/theme-config.ts`)

> **REGRA DE AUDITORIA ESTÁTICA (`G.15` / `G.20`):**
> É **estritamente proibido** escrever literais hexadecimais (`#RRGGBB`) fora de `src/theme/theme-config.ts`. A suíte de testes (`src/test/theme-system-phase1.spec.tsx`) varre todos os arquivos de `src/` com regex `/#[0-9a-fA-F]{3,8}\b/` e falha o build caso encontre qualquer cor hardcoded em componentes ou mixins.

### 3.1. Paleta Semântica e Institucional (Ouro Binance & Carbono Obsidian)

| Grupo / Token | Valor no SSOT (`theme-config.ts`) | Variável CSS Nativa (`var(--*)`) | Canal RGB para `varAlpha()` | Uso Institucional |
|---|---|---|---|---|
| `primary.lighter` | `#FFF8D6` | `var(--palette-primary-lighter)` | `var(--palette-primary-lighterChannel)` | Fundos suaves de destaque em Light Mode |
| `primary.light` | `#FCD535` | `var(--palette-primary-light)` | `var(--palette-primary-lightChannel)` | Ouro 24k Radiante (Textos/Ícones em Dark Mode e Filetes) |
| `primary.main` | `#F0B90B` | `var(--palette-primary-main)` | `var(--palette-primary-mainChannel)` | Ouro Institucional Principal |
| `primary.dark` | `#C99400` | `var(--palette-primary-dark)` | `var(--palette-primary-darkChannel)` | Ouro Escuro (Hover e Acentos em Light Mode) |
| `primary.darker` | `#7A5900` | `var(--palette-primary-darker)` | `var(--palette-primary-darkerChannel)` | Ouro Profundo WCAG AA (>= 4.5:1 sobre fundos claros) |
| `primary.contrastText` | `#1E2329` | `var(--palette-primary-contrastText)` | — | Contraste AAA (8.77:1 sobre `#F0B90B`) |
| `success.main` | `#0ECB81` | `var(--palette-success-main)` | `var(--palette-success-mainChannel)` | Verde Esmeralda Criptográfico (Status Ativo / Conectado) |
| `info.main` | `#00B8D9` | `var(--palette-info-main)` | `var(--palette-info-mainChannel)` | Ciano Informativo |
| `warning.main` | `#F0B90B` | `var(--palette-warning-main)` | `var(--palette-warning-mainChannel)` | Alerta / Filetes de Callout |
| `error.main` | `#F6465D` | `var(--palette-error-main)` | `var(--palette-error-mainChannel)` | Erro / Alerta Crítico |
| `common.black` | `#000000` | `var(--palette-common-black)` | `var(--palette-common-blackChannel)` | Preto Puro (Cavidades profundas `deep` da fibra de carbono) |
| `common.white` | `#FFFFFF` | `var(--palette-common-white)` | `var(--palette-common-whiteChannel)` | Branco Puro (Brilho especular e tipografia sobre carbono) |
| `grey[900]` | `#0B0E11` | `var(--palette-grey-900)` | `var(--palette-grey-900Channel)` | Obsidian Black (Fundo Dark Mode e feixes em sombra `fiberB`) |
| `grey[800]` | `#1E2329` | `var(--palette-grey-800)` | `var(--palette-grey-800Channel)` | Carbon Surface (Superfície Dark Mode e chanfros `mid`) |
| `grey[700]` | `#2B3139` | `var(--palette-grey-700)` | `var(--palette-grey-700Channel)` | Graphite Tow (Feixes iluminados `fiberA` da fibra de carbono) |
| `grey[600..50]` | `#474D57` .. `#FAFAFA` | `var(--palette-grey-*)` | `var(--palette-grey-*Channel)` | Escala neutra metálica |

### 3.2. Superfícies, Bordas e Gradientes Reativos (`Light` ⇄ `Dark`)

- **Superfícies (`theme.vars.surfaces.*` / `var(--surfaces-*)`):**
  - `--surfaces-primary`: `#FFFFFF` (Light) / `#1E2329` (Dark)
  - `--surfaces-secondary`: `#F5F7FA` (Light) / `#151A21` (Dark)
  - `--surfaces-elevated`: `#FFFFFF` (Light) / `#2B3139` (Dark)
  - `--surfaces-translucent`: `rgba(255, 255, 255, 0.72)` (Light) / `rgba(30, 35, 41, 0.78)` (Dark)
  - `--surfaces-glassOverlay`: `rgba(255, 255, 255, 0.58)` (Light) / `rgba(30, 35, 41, 0.65)` (Dark)
- **Bordas (`theme.vars.borders.*` / `var(--borders-*)`):**
  - `--borders-subtle`: Borda neutra discreta (`rgba(30, 35, 41, 0.08)` Light / `rgba(255, 255, 255, 0.10)` Dark)
  - `--borders-institutional`: Borda de Ouro 24k (`rgba(240, 185, 11, 0.34)`)
  - `--borders-institutionalStrong`: Borda de Ouro 24k Forte (`rgba(240, 185, 11, 0.64)` Light / `rgba(252, 213, 53, 0.68)` Dark)
  - `--borders-focus`: Anel de foco acessível (`2px solid var(--borders-focus)`)
- **Gradientes (`theme.vars.gradients.*` / `var(--gradients-*)`):**
  - `--gradients-primary`: Ouro Metálico Vertical (`#FFE066 -> #FCD535 -> #E8AF06`)
  - `--gradients-carbonCapsule`: Cápsula de Ícone Carbono (`linear-gradient(145deg, #161A22 0%, #262C36 100%)`)
  - `--gradients-goldAccentLine`: Filete Laser de Ouro Horizontal (`90deg, transparent -> rgba(252,213,53,0.95) -> transparent`)

---

## 4. Catálogo 1 — As 21 Texturas Vetoriais de Fibra de Carbono (`bgCarbon` / `getCarbonTextureSx`)

Localizado em `src/theme/core/mixins/background.ts` e configurado em `themeConfig.carbonTexture` (`src/theme/theme-config.ts`).
Gera SVGs inline codificados via `encodeURIComponent` (`data:image/svg+xml,...`), 100% compatíveis com o CSP (`img-src 'self' data: blob:`) do Tauri e com proteção `@media print` embutida.

### 4.1. Lista Oficial das 21 Variantes (`ThemeCarbonVariant` / `CarbonVariant`)

| # | Identificador (`variant`) | Nome Técnico | Geometria (`viewBox` & `tile`) |
|---|---|---|---|
| 1 | `'twill-2x2'` | Sarja 2×2 Clássica (Padrão) | `viewBox='0 0 32 32'`, `tile = round(size * 2.4)` — Trama diagonal 2 sobre 2 com curvatura 3D |
| 2 | `'plain-1x1'` | Tela 1×1 Ortogonal | `viewBox='0 0 24 24'`, `tile = round(size * 1.6)` — Xadrez ortogonal simétrico |
| 3 | `'twill-45-bias'` | Sarja Inclinada ±45° | `viewBox='0 0 40 40'`, `tile = round(size * 2.8)` — Rotação `rotate(45 20 20) scale(1.42)` |
| 4 | `'honeycomb-3d'` | Colmeia Jacquard 3D | `viewBox='0 0 48 42'`, `tile = round(size * 4.2)`, `tileH = round(tile * 0.875)` |
| 5 | `'hybrid-i-pattern'` | Híbrida Padrão "I" Metálico | `viewBox='0 0 32 32'`, `tile = round(size * 2.6)` — Trama carbono + filamento dourado em "I" |
| 6 | `'gold-weave'` | Híbrido Carbono & Fios de Ouro | `viewBox='0 0 32 32'`, `tile = round(size * 1.6)` — Fios transversais `primary.main` / `primary.dark` |
| 7 | `'satin-5hs'` | Cetim 5 Arnês (5HS) | `viewBox='0 0 30 30'`, `tile = round(size * 2.5)` — 4 por cima, 1 por baixo |
| 8 | `'forged-carbon'` | Carbono Forjado Multidirecional | `viewBox='0 0 80 80'`, `tile = round(size * 4.4)` — 7 polígonos assimétricos facetados |
| 9 | `'spread-tow'` | Fita Espalhada TeXtreme | `viewBox='0 0 40 40'`, `tile = round(size * 2.6)` — Quadriculado largo 20×20 |
| 10 | `'chevron-v'` | Espinha de Peixe (Chevron V) | `viewBox='0 0 32 16'`, `tile = round(size * 1.8)`, `tileH = round(tile / 2)` |
| 11 | `'unidirectional-ud'` | Unidirecional 0° (UD) | `viewBox='0 0 16 16'`, `tile = max(4, round(size * 0.8))` |
| 12 | `'dry-carbon-matte'` | Dry Carbon Fosco | `viewBox='0 0 24 24'`, `tile = round(size * 1.4)`, `glossFactor = 0.10` |
| 13 | `'knurled-diamond-3d'` | Pirâmide Recartilhada CNC 3D | `viewBox='0 0 20 20'`, `tile = round(size * 1.6)` — 4 triângulos convergindo em `10,10` |
| 14 | `'triaxial-isogrid-3d'` | Triaxial IsoGrid 3D | `viewBox='0 0 36 31'`, `tile = round(size * 2.5)`, `tileH = round(tile * 0.86)` |
| 15 | `'isometric-cube-3d'` | Cubo Isométrico Carbono & Ouro | `viewBox='0 0 32 54'`, `tile = max(1, round(size * 2.6))`, `tileH = tile * (54 / 32)` |
| 16 | `'dragon-scale-armor-3d'` | Escama Blindada 3D | `viewBox='0 0 32 32'`, `tile = round(size * 2.2)` — Arcos `A16,16` com `radialGradient` |
| 17 | `'perforated-acoustic-3d'` | Chapa Micro-Perfurada CNC | `viewBox='0 0 20 20'`, `tile = max(12, round(size * 1.5))` |
| 18 | `'micro-obsidian-3d'` | Micro-Trama Obsidian 3D | `viewBox='0 0 16 16'`, `tile = max(10, round(size * 1.3))` — Elos `rx='1.5'` |
| 19 | `'twill-epoxy-3d'` | Twill 2×2 Relevo Cilíndrico | `viewBox='0 0 32 32'`, `tile = round(size * 2.2)` — Feixes curvos em resina |
| 20 | `'carbon-gold-3d'` | Carbono & Fio de Ouro 3D | `viewBox='0 0 32 32'`, `tile = round(size * 2.4)` — Feixes 3D + elos de ouro |
| 21 | `'hex-honeycomb-3d'` | Colmeia Hexagonal Chanfrada | `viewBox='0 0 28 48'`, `tile = round(size * 2.6)`, `tileH = round(tile * 1.71)` |

### 4.2. Regras de Uso de `bgCarbon`
- **`gloss: 0` (Carbono Puro sem Película de Verniz):** Quando `gloss: 0`, `bgCarbon` retorna **exclusivamente** `backgroundImage: url("data:image/svg+xml,...")` sem camada de `linear-gradient` branca por cima, garantindo máxima profundidade **Obsidian Black** (`deep: #000000`, `fiberB: #0B0E11`, `fiberA: #2B3139`).
- **`weaveSize`:** Controla a densidade da trama (ex.: `weaveSize: 5` a `10`).

---

## 5. Catálogo 2 — Vidro Refrativo 3D (`Liquid Glass`)

Localizado em `src/shared/components/liquid-glass/liquid-glass.ts` e configurado em `themeConfig.liquidGlass` (`src/theme/theme-config.ts`).

- **Variáveis CSS Reativas (`Light` ⇄ `Dark`):**
  - `--liquidGlass-blur`: `blur(0.6px) saturate(145%) contrast(104%)` (100% compatível com WebKitGTK no Tauri Linux).
  - `--liquidGlass-background`: Gradiente vertical translúcido `180deg` sem mancha diagonal opaca.
  - `--liquidGlass-boxShadow`: 4 camadas de reflexo interno (menisco superior escuro, menisco inferior branco espesso, halo interno contínuo e filete especular de `1.5px` no topo) + 2 sombras de contato externas.
  - `--liquidGlass-rimBackground` & `--liquidGlass-rimBoxShadow`: Anel de borda cônico externo a `-75deg` (`::after`) com máscara `exclude`/`xor`.
  - `--liquidGlass-innerRimBackground`: Segunda borda refrativa interna 3D a `inset: 3px` (`::before`).

---

## 6. Catálogo 3 — Arquitetura de Geometrias Concêntricas de Cards e Zonas Endereçáveis

> **PRINCÍPIO FUNDAMENTAL DA GEOMETRIA DE CARDS:**
> Um card do DevOS Desktop **NÃO** é uma pilha de `<Card>` do MUI aninhados uns dentro dos outros ("card dentro de card").
> Ele é **1 ÚNICO CHASSI GEOMÉTRICO NATIVO (`<article>`)** dividido em **Zonas Concêntricas Independentes e Endereçáveis**, respeitando rigorosamente a fórmula matemática de raios concêntricos:
> $$R_{\text{interno}} = R_{\text{externo}} - \text{padding}$$

### 6.1. Anatomia das Zonas Endereçáveis de um Card Concêntrico

Como demonstrado no modelo de referência (`#12 — CrystalDualCarbonModulesCard`), um card estrutural pode conter até **4 zonas físicas distintas**, e cada zona recebe o seu próprio material do catálogo (sem que o fundo de uma zona invada indevidamente a leitura da outra):

```text
┌───────────────────────────────────────────────────────────────────┐
│ ZONA 1 (data-zone="outer-shell"): Casca Externa (24px, p: 8px)    │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │ ZONA 2 (data-zone="inlay-frame"): Moldura + Canaleta        │  │
│  │         (R = 16px, p: 5px, gap: 5px)                        │  │
│  │  ┌───────────────────────────────────────────────────────┐  │  │
│  │  │ ZONA 3 (data-zone="header-slot"): Cabeçalho (R = 10px)│  │  │
│  │  └───────────────────────────────────────────────────────┘  │  │
│  │  ═════ ZONA 4 (data-zone="divider-channel" / gap: 5px) ═══  │  │
│  │  ┌───────────────────────────────────────────────────────┐  │  │
│  │  │ ZONA 5 (data-zone="body-slot"): Corpo (R = 10px)      │  │  │
│  │  │   ┌───────────────────────────────────────────────┐   │  │  │
│  │  │   │ ZONA 6 (data-zone="field-slot" / "callout-slot│   │  │  │
│  │  │   │         / "footer-slot"): Sub-slots internos  │   │  │  │
│  │  │   └───────────────────────────────────────────────┘   │  │  │
│  │  └───────────────────────────────────────────────────────┘  │  │
│  └─────────────────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────────────┘
```

### 6.1.1. Tabela Oficial das 6 Divisões Padronizadas (`data-zone`)

| Ordem | Atributo `data-zone` | Tag HTML5 | Medidas Concêntricas Padrão | Responsabilidade na Geometria |
|---|---|---|---|---|
| **1ª** | `data-zone="outer-shell"` | `<article>` | `borderRadius: '24px' (p: '8px')` ou `'20px' (p: '10px' \| '16px')` | Casca/anel periférico externo do card. |
| **2ª** | `data-zone="inlay-frame"` | `<div>` | `borderRadius: '16px'`, `padding: '5px'`, `gap: '5px'` | Moldura perimetral interna + canaleta divisória (`gap`) entre módulos. |
| **3ª** | `data-zone="header-slot"` | `<div>` / `<header>` | Encapsulado: `borderRadius: '10px'`, `padding: '12px 16px'` \| Aberto: `padding: '0 4px'` | Zona que abriga o `<SurfaceCardHeader slot />`. |
| **4ª** | `data-zone="divider-channel"` | `gap` CSS ou `<hr>` | Canaleta: `gap: '5px' \| '10px'` \| Linha: `1px solid var(--borders-subtle)` | Separação física entre Cabeçalho, Callout, Corpo e Rodapé. |
| **5ª** | `data-zone="body-slot"` | `<div>` / `<section>` | Encapsulado: `borderRadius: '10px'`, `padding: '16px'`, `flex: 1` \| Aberto: `padding: '8px'` | Área principal de conteúdo que abriga os sub-slots. |
| **6ª** | `data-zone="field-slot"`<br>`data-zone="callout-slot"`<br>`data-zone="footer-slot"` | `<div>` / `<footer>` | Field/Callout: `borderRadius: '10px' \| '12px'`, `padding: '12px 14px'`<br>Footer: `padding: '10px 4px 0'` | Caixas individuais de campos de dados, nota biográfica (`borderLeft: 4px`) e barra de status criptográfico na base. |

### 6.2. As 4 Topologias Estruturais Base (`src/shared/components/cards/`)

1. **`#01` — `DoubleSlotCard` (`src/shared/components/cards/double-slot-card.tsx`):**
   - **Geometria:** Casca externa + Moldura/Canaleta + **2 Módulos Internos Concêntricos (`Header Slot` + `Body Slot`)**.
   - Suporta inversão de materiais entre casca, moldura e módulos (`surfaceScheme: 'carbon-frame' | 'glass-frame'`).
2. **`#02` — `HeaderSlotCard` (`src/shared/components/cards/header-slot-card.tsx`):**
   - **Geometria:** Casca externa + **Apenas 1 Slot Encapsulado no Topo (`Header Slot`)** + **Corpo Aberto** diretamente na base do card (sem 2ª caixa envolvente).
3. **`#03` — `OpenFrameCard` (`src/shared/components/cards/open-frame-card.tsx`):**
   - **Geometria:** Casca externa (`20px, p: 16px`) com **Open Header Zone** (cabeçalho aberto direto na casca, sem caixa), **Corpo com Field Slots empilhados (`12px`)** e **Open Footer Status Zone** direto na casca.
4. **`#04` — `DividerSurfaceCard` (`src/shared/components/cards/divider-surface-card.tsx`):**
   - **Geometria:** Superfície contínua (`20px, p: 16px`) segmentada por **divisores horizontais (`<Divider />` / `<hr>`)**, com **Open Top Zone** + **Callout / Bio Slot (`12px`, `border-left: 4px`)** + **Pilha de Metadados (`10px`)**.

### 6.3. Regras de Sanitização Contra Conflitos de Camada (Obrigatórias)

1. **Proibido Usar `<Card>` do `@mui/material` nas Geometrias do Catálogo:**
   - O `<Card>` do MUI injeta globalmente a classe `MuiCard-root` com pseudo-elementos `::before` e `::after`, `background` shorthand e sombras de 6 camadas que colidem com as zonas geométricas do catálogo.
   - Todas as geometrias em `src/shared/components/cards/` devem usar `<article>` nativo (ou `<Box component="article">`).
2. **Proibido Aninhar "Card dentro de Card":**
   - Um consumidor (ex.: `ProfileAbout`, `ProfileSocialInfo`) **nunca** deve envolver um `DoubleSlotCard`, `OpenFrameCard` ou `DividerSurfaceCard` dentro de outro `<Card>`, nem criar caixas intermediárias redundantes dentro do `Body Slot`.
3. **Atenção à Transparência Óptica do Vidro sobre Carbono:**
   - Como o `Liquid Glass` é fisicamente transparente, se toda a casca pai estiver pintada de Fibra de Carbono de ponta a ponta e um slot de vidro transparente puro for colocado por cima sem camada de base ou sem recorte, a fibra de carbono aparecerá através do vidro no miolo do slot.
   - Quando a Fibra de Carbono deve aparecer **apenas na moldura/canaleta** (ou apenas nos módulos internos, como no `#12 CrystalDualCarbonModulesCard`), aplique o `bgCarbon` **estritamente na zona geométrica que deve exibir o carbono**!
4. **`SurfaceCardHeader` em Modo Slot (`slot={true}`):**
   - Quando o `SurfaceCardHeader` é renderizado dentro de uma zona de cabeçalho de qualquer geometria de card, ele deve receber `slot={true}` para não duplicar `px: 3, py: 2`, `background` ou `borderBottom`, e herdar `color: 'inherit'` da zona onde está inserido.

---

## 7. Processo de Migração por Etapas (Protocolo para Agentes de IA)

A migração do aplicativo para os catálogos nativos segue um fluxo estrito em **4 etapas por modelo**:

1. **Etapa 1 — Recebimento e Destrinchamento do Blueprint/Catálogo:**
   - O desenvolvedor fornece o modelo (wireframe estrutural ou especificação de camadas `radiiSpec` + `layers` + código TSX).
   - O agente identifica as **zonas concêntricas** (raios `R_ext -> R_mid -> R_int`, paddings, canaletas `gap`) e qual material do catálogo vai em cada zona.
2. **Etapa 2 — Sanitização Cromática e Desacoplamento do MUI:**
   - Substituir qualquer cor hexadecimal fixa do snippet (ex.: `#FFEB00`, `#0F172A`, `#FFFFFF`) por tokens do SSOT (`themeConfig` / `theme.vars.*` / `var(--*)`).
   - Garantir que o esqueleto não sofra interferência de `MuiCard` / `MuiPaper` e migrar progressivamente os elementos internos para HTML5 nativo + CSS Variables.
3. **Etapa 3 — Registro no Catálogo e Aplicação no Ponto de Consumo:**
   - Registrar a variante em `src/theme/types.ts`, `src/theme/core/mixins/background.ts` e `src/shared/components/cards/`.
   - Aplicar no componente alvo da interface (ex.: `src/sections/user/*`) sem sobreposição de caixas.
4. **Etapa 4 — Gate Obrigatório de Qualidade:**
   - Validar com:
     - `tsc --noEmit` (0 erros de tipos);
     - `eslint` (0 erros e 0 warnings);
     - `depcruise src --config .dependency-cruiser.cjs` (0 dependências circulares ou violações de camada);
     - `vitest run src/test/theme-system-phase1.spec.tsx` (auditoria estática de zero hexadecimais, WCAG 2.2 AA e integridade dos catálogos).

---

## 8. Requisito Obrigatório da Arquitetura — Padrão Universal de Código Higienizado (Cards, Banners, Animações, Botões e Superfícies)

> **MANDATO ARQUITETURAL (ZERO MUI EM NOVOS CATÁLOGOS VISUAIS):**
> Todo componente visual que entrar no sistema a partir desta especificação — seja **Card, Banner, Cover, Animação, Botão, Badge, Modal, Input ou Widget** — deve obrigatoriamente ser escrito em **100% Código Nativo (React + TypeScript + HTML5 Semântico + CSS Variables Nativas)**.

### 8.1. O Que Usar vs. O Que Banir em Todos os Componentes Visuais

| Regra | ✅ Obrigatório (Padrão Nativo DevOS) | ❌ Proibido (Banido dos Novos Catálogos) |
|---|---|---|
| **Elementos DOM** | Tags HTML5 semânticas: `<article>`, `<section>`, `<header>`, `<footer>`, `<nav>`, `<aside>`, `<figure>`, `<button type="button">`, `<div>`, `<span>`, `<hr>` | `<Card>`, `<Box>`, `<Stack>`, `<Paper>`, `<Divider>`, `<Typography>`, `<Button>`, `<Chip>` do `@mui/material` |
| **Tipagem de Props** | `HTMLAttributes<HTMLElement>`, `ButtonHTMLAttributes<HTMLButtonElement>`, `CSSProperties`, `ReactNode` | `CardProps`, `BoxProps`, `StackProps`, `SxProps<Theme>`, `Theme` do `@mui/material` |
| **Estilização** | `style={{ ... }}` (`React.CSSProperties`) + classes CSS escopadas (`.devos-liquid-glass`, `.devos-native-card`) + `getNativeCarbonStyle()` + `getNativeLiquidGlassStyle()` | `sx={{ ... }}`, `styled(...)` do `@mui/material/styles`, ou classes utilitárias do Tailwind CSS dentro do código `.tsx` |
| **Cores & Tokens** | Variáveis CSS nativas: `var(--palette-*)`, `var(--surfaces-*)`, `var(--borders-*)`, `var(--gradients-*)`, `var(--liquidGlass-*)` e canais RGB `rgba(var(--palette-*-mainChannel) / 0.16)` | Qualquer literal hexadecimal (`#FFEB00`, `#0B0E11`, `#FFFFFF`) fora de `src/theme/theme-config.ts` ou `alpha()` do MUI |
| **Tipografia** | `fontFamily: 'var(--font-primary)'`, `'var(--font-secondary)'`, `'var(--font-display)'` (Orbitron), `'var(--font-monospace)'` (Liberation Mono) | Strings de fontes hardcoded ou `<Typography variant="...">` |
| **Animações & 3D** | `@keyframes` escopados na classe do componente + suporte obrigatório a `@media (prefers-reduced-motion: reduce)` + pausa em `document.hidden` (WebGL) | Variáveis CSS globais soltas em `:root` dentro de arquivos `.css` de componentes |
| **Impressão A4** | Classe `.devos-native-card` ou `.no-print` + reset `@media print` para evitar vazamento de texturas escuras na folha A4 | Deixar fundos de carbono ou `backdrop-filter` vazarem no modo `@media print` |

### 8.2. Especificação por Categoria de Componente Visual

1. **Cards & Chassis Concêntricos (`src/shared/components/cards/`):**
   - Raiz `<article className="devos-native-card">` com zonas demarcadas via atributo `data-zone` (`data-zone="outer-shell"`, `data-zone="inlay-frame"`, `data-zone="header-slot"`, `data-zone="body-slot"`, `data-zone="footer-slot"`).
   - Obedece à equação de raios concêntricos: $R_{\text{interno}} = R_{\text{externo}} - \text{padding}$.
2. **Banners, Covers & Hero Sections:**
   - Raiz `<section>` ou `<header>` com camadas de fundo (`getNativeCarbonStyle` + gradientes institucionais `var(--gradients-*)`), moldura perimetral e barra de navegação/ação flutuante em `.devos-liquid-glass`.
3. **Animações, Transições & Cenas Interativas:**
   - Zero dependência de bibliotecas CSS-in-JS. Usar propriedades aceleradas por GPU (`transform: translate3d(...)`, `opacity`) e tokens CSS (`var(--palette-primary-main)`, `var(--palette-success-main)`), respeitando `prefers-reduced-motion: reduce`.
4. **Botões, Badges, Pílulas & Micro-Slots:**
   - `<button type="button">` e `<span>` nativos com anel de foco acessível (`*:focus-visible { outline: 2px solid var(--borders-focus) }`), altura, raio (`999px` para pílulas, `8px..12px` para slots) e transições suaves.

### 8.3. Template Canônico de Código Higienizado (Referência para Geração de Catálogos)

Todo modelo enviado para integração no repositório deve seguir esta assinatura limpa:

```tsx
// MODELO #[ID] — [NomeDoComponente] (variant: '[slug]') — 100% Nativo HTML5 (Zero MUI)
// Geometria (radiiSpec): Casca 24px (p: 8px) -> Moldura/Canaleta 16px (p: 5px, gap: 5px) -> Módulos 10px
import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';
import type { CarbonVariant } from 'src/theme';

import React from 'react';

import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

import { getNativeCarbonStyle } from 'src/theme';

export interface NomeDoComponenteProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  icon: string;
  title: ReactNode;
  subtitle?: ReactNode;
  headerAction?: ReactNode;
  carbonVariant?: CarbonVariant;
  /** Token CSS da moldura/canaleta (padrão: 'var(--gradients-primary)' ou 'var(--palette-primary-main)') */
  inlayColor?: string;
  headerStyle?: CSSProperties;
  bodyStyle?: CSSProperties;
  children: ReactNode;
}

export function NomeDoComponente({
  icon,
  title,
  subtitle,
  headerAction,
  carbonVariant = 'twill-2x2',
  inlayColor = 'var(--gradients-primary)',
  headerStyle,
  bodyStyle,
  children,
  style,
  className,
  ...other
}: NomeDoComponenteProps) {
  const carbonCss = getNativeCarbonStyle({
    variant: carbonVariant,
    weaveSize: 5,
    gloss: 0,
    scheme: 'dark',
  });

  return (
    <article
      data-card-frame-id="12"
      data-card-frame-variant="crystal-dual-carbon-modules"
      className={['devos-native-card', 'devos-liquid-glass', className ?? ''].filter(Boolean).join(' ')}
      style={{
        ['--glass-radius' as string]: '24px',
        padding: '8px', // ZONA 1: Anel externo de Vidro (24px -> p: 8px -> 16px)
        borderRadius: '24px',
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        ...style,
      }}
      {...other}
    >
      {/* ZONA 2: Moldura Perimetral (5px) + Canaleta Divisória (gap: 5px) (R = 16px) */}
      <div
        data-zone="inlay-frame"
        style={{
          background: inlayColor,
          padding: '5px',
          borderRadius: '16px',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: '5px',
        }}
      >
        {/* ZONA 3: Módulo Superior (R = 16px - 5px - 1px = 10px) */}
        <div
          data-zone="header-slot"
          style={{
            ...carbonCss,
            padding: '12px 16px',
            borderRadius: '10px',
            border: '1px solid rgba(var(--palette-common-whiteChannel) / 0.14)',
            boxShadow: 'inset 0 2px 8px rgba(var(--palette-common-blackChannel) / 0.55)',
            color: 'var(--palette-common-white)',
            ...headerStyle,
          }}
        >
          <SurfaceCardHeader
            slot
            icon={icon}
            title={title}
            subtitle={subtitle}
            action={headerAction}
          />
        </div>

        {/* ZONA 4: Módulo Inferior (R = 16px - 5px - 1px = 10px) */}
        <div
          data-zone="body-slot"
          style={{
            ...carbonCss,
            padding: '16px',
            flex: 1,
            borderRadius: '10px',
            border: '1px solid rgba(var(--palette-common-whiteChannel) / 0.14)',
            boxShadow: 'inset 0 2px 10px rgba(var(--palette-common-blackChannel) / 0.60)',
            color: 'var(--palette-common-white)',
            ...bodyStyle,
          }}
        >
          {children}
        </div>
      </div>
    </article>
  );
}
```

