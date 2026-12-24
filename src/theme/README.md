# ASPPIBRA-DAO DevOS Desktop — Módulo do Sistema de Estilização (`src/theme/`)
## Guia Oficial de Arquitetura Visual, Tema V1 (Vidro Cristal + Gemas Brasileiras), Catálogos Paramétricos e Motor 100% Nativo (Guia para Agentes de IA)

> **INSTRUÇÃO CRÍTICA PARA AGENTES DE IA:**
> Antes de criar, refatorar ou estilizar qualquer card, superfície, componente ou tela no **DevOS Desktop**, leia integralmente este documento. Este módulo (`src/theme/`) é a **Fonte Única da Verdade (SSOT)** de toda a identidade visual do sistema e governa o motor **100% Nativo (HTML5 Semântico + CSS Variables + Catálogos Puros)** com **zero dependência de `minimal-shared`** dentro de `src/theme/**`.

---

## 1. Visão Geral e Objetivo Estratégico

O **ASPPIBRA-DAO DevOS Desktop** adota o padrão oficial **Tema V1 (Vidro Cristal + Gemas Brasileiras + Ouro Institucional 24k)**, com suporte pontual a texturas vetoriais de **Fibra de Carbono** exclusivamente para casos específicos de contraste.

A arquitetura deste módulo foi projetada sobre **três diretrizes inegociáveis**:
1. **Vidro Cristal V1 como Superfície Estrutural Padrão (Aro Duplo `3px`):** O acabamento padrão do aplicativo é o `.devos-liquid-glass` V1 com **11 acabamentos oficiais** (6 bases minerais/ouro + 5 pedras preciosas brasileiras), Polimento Safira + Bisel 3D e relevos `elevated` (Camada 1) e `recessed` (Camada 2).
2. **Fibra de Carbono de Uso Pontual:** As 21 texturas vetoriais de Fibra de Carbono (`getNativeCarbonStyle` / `bgCarbon`) **não** são aplicadas globalmente a todos os cards; seu uso é **estritamente pontual** para peças/zonas específicas de contraste deliberado.
3. **Motor 100% Nativo (Zero `minimal-shared` em `src/theme/`):** O subdiretório `src/theme/native/` opera com zero imports de `@mui/*`, `@emotion/*` ou `minimal-shared`, injetando e sincronizando `<style id="devos-native-theme-vars">` diretamente no DOM.

---

## 2. Mapa Estrutural do Módulo `src/theme/` (Dono Único & SSOT)

```text
src/theme/
├── README.md                         # [ESTE DOCUMENTO] Guia Oficial do Módulo para Agentes de IA
├── index.ts                          # Barrel público oficial (100% retrocompatível)
├── types.ts                          # Contratos TypeScript de Tokens, Carbono, Liquid Glass e Card Frames
├── theme-config.ts                   # FONTE ÚNICA DA VERDADE (SSOT) — Único arquivo autorizado a declarar hex (#RRGGBB)
├── create-theme.ts                   # Fábrica central do tema e injeção de CSS Variables (--palette-*, --liquidGlass-*, etc.)
├── create-classes.ts                 # Prefixo institucional determinístico de classes CSS (devos__*)
├── theme-provider.tsx                # Provedor React sincronizado com data-color-scheme (sem rebuild em toggle Light/Dark) e #devos-native-theme-vars
├── extend-theme-types.d.ts           # Augmentations de tipos para coexistência legada MUI (@mui/x-date-pickers + themeCssVars)
├── native/                           # FUNDAÇÃO 100% NATIVA (ZERO @mui/*, ZERO @emotion/*, ZERO minimal-shared)
│   ├── index.ts                      # Barrel puro para componentes 100% nativos (importar de 'src/theme/native')
│   ├── native-types.ts               # Tipos canônicos (ThemeGemstoneKey, ThemeLiquidGlassVariant, Relief, Presets, Settings)
│   ├── native-color-presets.ts       # Catálogo nativo de presets cromáticos e PRESET_GEMSTONE_MAP derivados 100% do SSOT (zero hex)
│   ├── native-theme-utils.ts         # Primitivos nativos (nativeVarAlpha -> rgb(r g b / a), nativeHexToRgbChannel, nativeSetFont)
│   ├── native-theme-vars.ts          # Geração deduplicada (:root) e sincronização de #devos-native-theme-vars (--palette-*, --gem-*, --liquidGlass-*, --font-*)
│   ├── native-liquid-glass.ts        # Motor V1 dos 11 acabamentos de vidro, relevos elevated/recessed e 5 acentos gemológicos
│   └── native-carbon.ts              # Fábrica pura das 21 texturas SVG de Fibra de Carbono (uso pontual de contraste)
├── core/
│   ├── index.ts                      # Reexportação do núcleo
│   ├── palette.ts                    # Derivação nativa de canais RGB (*Channel), gemstones, surfaces, borders, gradients e liquidGlass
│   ├── typography.ts                 # Famílias locais (Public Sans, Barlow, Orbitron, Liberation Mono) e --font-*
│   ├── shadows.ts                    # 25 níveis de sombra baseados em canais RGB (nativeVarAlpha)
│   ├── custom-shadows.ts             # Sombras institucionais (z1..z24, primary, card, dialog, dropdown)
│   ├── opacity.ts                    # Tokens de opacidade
│   ├── components/
│   │   └── index.ts                  # Overrides transitórios para os 31 componentes MUI legados (100% via theme.vars + nativeVarAlpha)
│   └── mixins/
│       ├── index.ts                  # Exportação pública enxuta de mixins ativos e fábricas
│       ├── background.ts             # Ponte bgBlur / bgCarbon / getCarbonTextureSx + getCardFrameSx (ZERO hexadecimais)
│       └── mixins.ts                 # Registro enxuto em theme.mixins (hideScrollX, hideScrollY, scrollbarStyles, bgBlur, bgCarbon)
└── with-settings/
    ├── index.ts                      # Integração com persistência devos-settings-v1
    ├── color-presets.ts              # Reexportação retrocompatível do catálogo nativo native-color-presets.ts (zero hex)
    ├── right-to-left.tsx             # Suporte direcional LTR/RTL com inicialização lazy sob demanda do cache Emotion RTL (getRtlCache)
    ├── update-core.ts                # Aplicação de settings (preset, alto contraste Light/Dark e fonte)
    └── update-components.ts          # Merge não-destrutivo de MuiCssBaseline
```

---

## 3. Tema Matriz — Paletas de Cores e Gemas Brasileiras (`src/theme/theme-config.ts`)

> **REGRA DE AUDITORIA ESTÁTICA (`G.15` / `V1.4` / `V1.5`):**
> É **estritamente proibido** escrever literais hexadecimais (`#RRGGBB`) fora de `src/theme/theme-config.ts` (incluindo `color-presets.ts`). Todo o restante do código e CSS deve consumir exclusivamente CSS Variables (`var(--palette-*)`, `rgb(var(--palette-*-Channel) / alpha)` e `rgb(var(--gem-*) / alpha)`).

### 3.1. Paleta Semântica e Institucional (Ouro 24k & Grafite Obsidian)

| Grupo / Token | Valor no SSOT (`theme-config.ts`) | Variável CSS Nativa (`var(--*)`) | Canal RGB para `nativeVarAlpha()` | Uso Institucional |
|---|---|---|---|---|
| `primary.lighter` | `#FFF8D6` | `var(--palette-primary-lighter)` | `var(--palette-primary-lighterChannel)` | Fundos suaves de destaque em Light Mode |
| `primary.light` | `#FCD535` | `var(--palette-primary-light)` | `var(--palette-primary-lightChannel)` | Ouro 24k Radiante (Textos/Ícones em Dark Mode e Filetes) |
| `primary.main` | `#F0B90B` | `var(--palette-primary-main)` | `var(--palette-primary-mainChannel)` | Ouro Institucional Principal |
| `primary.dark` | `#C99400` | `var(--palette-primary-dark)` | `var(--palette-primary-darkChannel)` | Ouro Escuro (Hover e Acentos em Light Mode) |
| `primary.darker` | `#7A5900` | `var(--palette-primary-darker)` | `var(--palette-primary-darkerChannel)` | Ouro Profundo WCAG AA (>= 4.5:1 sobre fundos claros) |
| `primary.contrastText` | `#1E2329` | `var(--palette-primary-contrastText)` | — | Contraste AAA (8.77:1 sobre `#F0B90B`) |
| `secondary.main` | `#8E33FF` | `var(--palette-secondary-main)` | `var(--palette-secondary-mainChannel)` | Base Ametista Secundária |
| `success.main` | `#0ECB81` | `var(--palette-success-main)` | `var(--palette-success-mainChannel)` | Verde Esmeralda Criptográfico (Status Ativo / Operacional) |
| `info.main` | `#00B8D9` | `var(--palette-info-main)` | `var(--palette-info-mainChannel)` | Ciano Informativo |
| `warning.main` | `#F59E0B` | `var(--palette-warning-main)` | `var(--palette-warning-mainChannel)` | Âmbar Semântico de Alerta (distinto de `primary.main`) |
| `error.main` | `#F6465D` | `var(--palette-error-main)` | `var(--palette-error-mainChannel)` | Erro / Sobrecarga / Alerta Crítico |
| `common.black` | `#000000` | `var(--palette-common-black)` | `var(--palette-common-blackChannel)` | Preto Puro (Alto contraste Dark e cavidades `deep`) |
| `common.white` | `#FFFFFF` | `var(--palette-common-white)` | `var(--palette-common-whiteChannel)` | Branco Puro (Brilho especular e superfícies escuras) |
| `grey[900]` | `#0B0E11` | `var(--palette-grey-900)` | `var(--palette-grey-900Channel)` | Obsidian Black (Fundo Dark Mode) |
| `grey[800]` | `#1E2329` | `var(--palette-grey-800)` | `var(--palette-grey-800Channel)` | Carbon Surface (Superfície Dark Mode) |
| `grey[700]` | `#2B3139` | `var(--palette-grey-700)` | `var(--palette-grey-700Channel)` | Graphite Tow |
| `grey[600..50]` | `#474D57` .. `#FAFAFA` | `var(--palette-grey-*)` | `var(--palette-grey-*Channel)` | Escala neutra metálica (`grey[200]` `#EAECEF` em alto contraste Light) |

### 3.2. As 5 Gemas Brasileiras Oficiais (`themeConfig.gemstones` · Camada 3)

Emitidas automaticamente como canais RGB `--gem-<nome>-<lighter|light|main|dark|darker>` em `native-theme-vars.ts`:

| Chave (`ThemeGemstoneKey`) | Gema / Referência | `lighter` | `light` | `main` | `dark` | `darker` |
|---|---|---|---|---|---|---|
| `'ouro'` | Ouro 24k (Padrão Institucional) | `#FFF8D6` | `#FCD535` | `#F0B90B` | `#C99400` | `#7A5900` |
| `'paraiba'` | Turmalina Paraíba (PB/RN) | `#CCFFFA` | `#48F5E8` | `#00D4C6` | `#008482` | `#004A4E` |
| `'skyblue'` | Topázio Sky Blue (MG) | `#E0F6FF` | `#7AD4FF` | `#2EA8EE` | `#0E6CAC` | `#083E6C` |
| `'indicolita'` | Safira Indicolita (MG) | `#CCE0FF` | `#609AFF` | `#205EDA` | `#103898` | `#081C58` |
| `'ametista'` | Ametista do Sul (RS) | `#EFD6FF` | `#C684FF` | `#8E33FF` | `#5E22BA` | `#341070` |

- **Utilitários de Camada 3 (`getNativeGemAccentClassName(gem, kind)` em `src/global.css`):**
  - `.devos-gem--<ouro|paraiba|skyblue|indicolita|ametista>`: define o escopo `--gem-lighter..darker`.
  - `.devos-gem-accent-text`: contraste acessível automático (`color-mix` de `dark` + `darker` no Tema Claro; `rgb(var(--gem-light))` no Tema Escuro e em `.devos-liquid-glass--dark-surface`).
  - `.devos-gem-accent-tag`: badge/pílula translúcida com borda e tipografia de alto contraste.
  - `.devos-gem-accent-rule`: filete horizontal refrativo de `2px` (`90deg`).

### 3.3. Superfícies, Bordas e Gradientes Reativos (`Light` ⇄ `Dark`)

- **Superfícies (`var(--surfaces-*)`):** `--surfaces-primary`, `--surfaces-secondary`, `--surfaces-elevated`, `--surfaces-translucent`, `--surfaces-glassHeader`, `--surfaces-glassOverlay`.
- **Bordas (`var(--borders-*)`):** `--borders-subtle`, `--borders-institutional`, `--borders-institutionalStrong`, `--borders-focus`.
- **Gradientes (`var(--gradients-*)`):** `--gradients-primary`, `--gradients-primaryHover`, `--gradients-surfaceHeader`, `--gradients-carbonCapsule`, `--gradients-goldAccentLine`.

---

## 4. Catálogo 1 — Os 11 Acabamentos de Vidro V1 (`src/theme/native/native-liquid-glass.ts` + `src/global.css`)

Todos os 11 acabamentos oficiais operam com **Aro Duplo `3px` (`--glass-rim-gap: 3px`)**, anel cônico a **`-65deg`** (`::after` + `::before` com `-webkit-mask-composite: xor; mask-composite: exclude`), **Polimento Safira + Bisel 3D** (`.devos-liquid-glass--polished`, ativo por padrão) e suporte aos relevos **`elevated`** (Camada 1) e **`recessed`** (Camada 2 · `.devos-liquid-glass--recessed`).

| # | `ThemeLiquidGlassVariant` | Nome Oficial | Comportamento Óptico (Claro / Escuro) |
|---|---|---|---|
| 01 | `'crystal'` | Cristal de Rocha (Padrão) | **Adaptativo:** Claro translúcido luminoso com aro prata/grafite; Escuro com profundidade cristalina de obsidiana sem névoa leitosa + aro platina cirúrgico |
| 02 | `'smoked-gold'` | Ouro 24k (Smoked Gold) | Lâmina fumê aquecida + aro duplo Ouro 24k + halo dourado sutil |
| 03 | `'obsidian'` | Obsidiana / Ônix | Vidro fumê grafite denso **sempre escuro** (`.devos-liquid-glass--dark-surface`) + aro duplo prata |
| 04 | `'obsidian-gold'` | Obsidiana & Ouro | Lâmina grafite densa **sempre escura** + aro duplo e ponto focal Ouro 24k (`.devos-gem--ouro`) |
| 05 | `'inner-gold'` | Inner Gold | Aro externo Cristal neutro + aro interno `3px` e brilho em Ouro 24k |
| 06 | `'bicolor'` | Bicolor Prism | Miolo cristal adaptativo + aro cônico diagonal Prata/Paraíba × Ouro 24k |
| 07 | `'paraiba'` | Turmalina Paraíba | Motor gemológico (`.devos-liquid-glass--gem.devos-gem--paraiba`) |
| 08 | `'skyblue'` | Topázio Sky Blue | Motor gemológico (`.devos-liquid-glass--gem.devos-gem--skyblue`) |
| 09 | `'indicolita'` | Safira Indicolita | Motor gemológico (`.devos-liquid-glass--gem.devos-gem--indicolita`) |
| 10 | `'ametista'` | Ametista do Sul | Motor gemológico (`.devos-liquid-glass--gem.devos-gem--ametista`) |
| 11 | `'alexandrita'` | Alexandrita MG | Aro cônico dicróico Turmalina Paraíba × Ametista do Sul |

### API Nativa (`src/theme/native/native-liquid-glass.ts`)
- `getNativeLiquidGlassClassName({ variant = 'crystal', relief = 'elevated', polished = true, enableBlur = true, singleRim = false, disableRim = false, className })`
- `getNativeLiquidGlassStyle({ variant, borderRadius = 20, borderWidth = 1.5, rimGap = 3, enableBlur = true })`
- `resolveLiquidGlassValues(options)`
- `getNativeGemAccentClassName(gem = 'ouro', kind = 'scope', className)`

### Hierarquia Visual de 3 Camadas no App
- **Camada 1 (Barras de 50px, Header, Sidebar e Cascas Externas):** `relief: 'elevated'`, `variant: 'crystal'` (ou variação mineral aprovada), `polished: true`.
- **Camada 2 (Slots Internos, Sub-cards e Módulos Embutidos):** `relief: 'recessed'` com contraste limpo em relação à casca (`smoked-gold`, `obsidian-gold`, `paraiba`, `skyblue`, `indicolita`, `ametista`).
- **Camada 3 (Acentos, KPIs, Badges e Réguas):** um dos 5 acentos gemológicos oficiais (padrão institucional: `ouro`).

---

## 5. Catálogo 2 — As 21 Texturas Vetoriais de Fibra de Carbono (Uso Pontual de Contraste)

Localizado em `src/theme/native/native-carbon.ts` (`getNativeCarbonStyle`, `buildCarbonSvg`, `carbonTextureVariants`) com ponte legada em `src/theme/core/mixins/background.ts` (`bgCarbon`, `getCarbonTextureSx`).

> **DIRETRIZ DE USO PONTUAL:** A Fibra de Carbono **não** deve ser aplicada indiscriminadamente como fundo padrão de cards ou telas. Utilize-a apenas de forma pontual onde houver especificação explícita de contraste material (ex.: cápsulas de hardware ou chassis híbridos específicos).

### Lista Oficial das 21 Variantes (`ThemeCarbonVariant`)
`'twill-2x2'`, `'plain-1x1'`, `'twill-45-bias'`, `'honeycomb-3d'`, `'hybrid-i-pattern'`, `'gold-weave'`, `'satin-5hs'`, `'forged-carbon'`, `'spread-tow'`, `'chevron-v'`, `'unidirectional-ud'`, `'dry-carbon-matte'`, `'knurled-diamond-3d'`, `'triaxial-isogrid-3d'`, `'isometric-cube-3d'`, `'dragon-scale-armor-3d'`, `'perforated-acoustic-3d'`, `'micro-obsidian-3d'`, `'twill-epoxy-3d'`, `'carbon-gold-3d'`, `'hex-honeycomb-3d'`.

- Todas as cores do SVG e da camada `glossLayer` (`rgb(r g b / a)`) são resolvidas dinamicamente do SSOT `themeConfig.carbonTexture` via `nativeHexToRgbChannel`, com supressão completa em `@media print`.

---

## 6. Arquitetura de Geometrias Concêntricas de Cards (`src/shared/components/cards/`)

Um card nativo é **1 único chassi `<article>`** dividido em zonas concêntricas endereçáveis (`data-zone`), respeitando:

$$R_{\text{interno}} = R_{\text{externo}} - \text{padding}$$

1. **`#01` — `DoubleSlotCard` (`double-slot-card.tsx`):** Casca externa (`20px`, `p: 10px`) + 2 slots concêntricos (`10px`), suportando `glassVariant` (Camada 1 `elevated`) e `slotGlassVariant` (Camada 2 `recessed`).
2. **`#02` — `HeaderSlotCard` (`header-slot-card.tsx`):** Casca externa em vidro V1 (`glassVariant`, `elevated`) + 1 slot de cabeçalho concêntrico (`10px`) + corpo aberto.
3. **`#03` — `OpenFrameCard` (`open-frame-card.tsx`):** Chassi aberto (`20px`, `p: 16px`) para contraste pontual com slots internos (`12px`) e rodapé aberto.
4. **`#04` — `DividerSurfaceCard` (`divider-surface-card.tsx`):** Casca única em vidro V1 (`elevated`) segmentada por régua gemológica (`.devos-gem-accent-rule`), callout `recessed` (`12px`) e pilha de metadados.

---

## 7. Regras Obrigatórias para Novos Componentes Visuais (100% Nativo)

| Regra | ✅ Obrigatório (Padrão Nativo DevOS) | ❌ Proibido |
|---|---|---|
| **Imports de Tema** | `import { ... } from 'src/theme/native'` | Importar `@mui/*`, `@emotion/*`, `minimal-shared` ou barrel misto `src/theme` em componentes nativos |
| **Elementos DOM** | `<article>`, `<section>`, `<header>`, `<footer>`, `<nav>`, `<button type="button">`, `<div>`, `<span>` | `<Card>`, `<Box>`, `<Stack>`, `<Paper>`, `<Typography>` do `@mui/material` |
| **Vidro & Relevo** | `getNativeLiquidGlassClassName` + `getNativeLiquidGlassStyle` | Sombras/bordas/blurs ad-hoc hardcoded fora do motor `.devos-liquid-glass` |
| **Cores & Canais** | `var(--palette-*)`, `rgb(var(--palette-*-Channel) / 0.16)`, `rgb(var(--gem-*) / 0.14)` | Qualquer hex `#RRGGBB` fora de `src/theme/theme-config.ts` ou `rgba(255, ...)` literal |
| **Tipografia** | Classes `.devos-typography-*` e variáveis `var(--font-primary\|secondary\|display\|monospace)` | Fontes hardcoded ou dependência de CDN externo |
| **Validação** | `tsc --noEmit`, `eslint` (0 erros/warnings), `depcruise` (0 violações), `vitest` e `build:node` / `build:cockpit` | Commits monolíticos ou alterações com lint/testes quebrados |
