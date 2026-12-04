# DOSSIÊ MESTRE UNIFICADO — CONTRATOS OFICIAIS DO SISTEMA VISUAL DO DEVOS DESKTOP (FASE 2/3)

**Repositório Auditado (100% Intacto / Somente Leitura):** `/home/sandro/Área de trabalho/App Desktop/DevOS-Desktop`
**Escopo:** Consolidação completa e integral de todas as decisões arquiteturais (`DEC-01` a `DEC-08`), dos 9 domínios do motor de identidade visual, da matriz de compatibilidade, das regras de governança para futuros agentes e das pendências formais de homologação humana.

> **Garantia de Integridade:** Este documento mestre contém **100% do conteúdo integral** de todos os 13 entregáveis modulares de `DEVOS_VISUAL_CONTRACTS/`, compilados sem cortes ou omissões, além do Checklist de Conclusão (Seção 15) e da Síntese Executiva de 10 Pontos (Seção 16).

---

## SUMÁRIO EXECUTIVO DE NAVEGAÇÃO

1. **PARTE I — VISÃO GERAL DA ARQUITETURA VISUAL DE DESTINO** *(origem: `ARCHITECTURE_OVERVIEW.md`)*
2. **PARTE II — DELIBERAÇÃO FORMAL DAS DECISÕES ARQUITETURAIS (DEC-01 A DEC-08)** *(origem: `ARCHITECTURAL_DECISIONS.md`)*
3. **PARTE III — CONTRATO 01: THEME FOUNDATION (VISUAL FOUNDATION)** *(origem: `CONTRATO_THEME_FOUNDATION.md`)*
4. **PARTE IV — CONTRATO 02: GEOMETRY ENGINE** *(origem: `CONTRATO_GEOMETRY_ENGINE.md`)*
5. **PARTE V — CONTRATO 03: SURFACE SYSTEM** *(origem: `CONTRATO_SURFACE_SYSTEM.md`)*
6. **PARTE VI — CONTRATO 04: MATERIAL & TEXTURE ENGINE** *(origem: `CONTRATO_MATERIAL_TEXTURE_ENGINE.md`)*
7. **PARTE VII — CONTRATO 05: OPTICAL & EFFECTS ENGINE** *(origem: `CONTRATO_OPTICAL_EFFECTS.md`)*
8. **PARTE VIII — CONTRATO 06: VISUAL PRESETS & VISUAL RESOLVER** *(origem: `CONTRATO_VISUAL_PRESETS_RESOLVER.md`)*
9. **PARTE IX — CONTRATO 07: NATIVE COMPONENT SYSTEM** *(origem: `CONTRATO_NATIVE_COMPONENT_SYSTEM.md`)*
10. **PARTE X — CONTRATO 08: VISUAL LAB** *(origem: `CONTRATO_VISUAL_LAB.md`)*
11. **PARTE XI — CONTRATO 09: GOVERNANÇA ARQUITETURAL E REGRAS PARA AGENTES** *(origem: `CONTRATO_GOVERNANCE.md`)*
12. **PARTE XII — MATRIZ DE COMPATIBILIDADE DE CONTRATOS (INTEGRAL)** *(origem: `CONTRACT_COMPATIBILITY_MATRIX.csv`)*
13. **PARTE XIII — DECISÕES ABERTAS E PROPOSTA DE INTEGRAÇÃO DOCUMENTAL (OD-01 A OD-06)** *(origem: `OPEN_DECISIONS.md`)*
14. **PARTE XIV — PLANO MESTRE DE APLICAÇÃO E ATUALIZAÇÃO (ETAPAS A A H)** *(origem: `PLANO_MESTRE_APLICACAO_E_ATUALIZACAO.md`)*
15. **PARTE XV — CHECKLIST DE CONCLUSÃO (SEÇÃO 15) E RESULTADO EXECUTIVO FINAL (SEÇÃO 16)**


---

# PARTE I — VISÃO GERAL DA ARQUITETURA VISUAL DE DESTINO

> *Arquivo modular correspondente: `ARCHITECTURE_OVERVIEW.md`*

# ARCHITECTURE OVERVIEW — SISTEMA VISUAL SOBERANO DO DevOS DESKTOP

**Fase:** Fase 2/3 — Deliberação Arquitetural e Consolidação dos Contratos Oficiais
**Data:** `2026-12-01`
**Escopo:** Arquitetura de referência e contratos formais do Sistema Visual do `@asppibra/devos-desktop`
**Status:** **DOCUMENTAÇÃO ARQUITETURAL PARA HOMOLOGAÇÃO (Zero modificações executadas no código-fonte de produção)**

---

## 1. Propósito desta Arquitetura

O DevOS Desktop evolui de uma coleção de estilizações acopladas ao `@mui/material` / Emotion para um **Motor de Identidade Visual Soberano, Modular e Componível** (**Gold Carbon Glass**).

Em vez de permitir que cada tela ou cada agente de IA reinvente raios de borda, variáveis CSS, tramas de fibra de carbono, aros de vidro líquido ou regras de contraste em Light/Dark e impressão, **toda aparência visual passa a ser governada por contratos formais entre 9 domínios especializados**.

---

## 2. Topologia Oficial dos 9 Domínios de Referência

```text
                        IDENTIDADE INSTITUCIONAL DevOS
                            (Gold Carbon Glass)
                                     │
                                     ▼
                  ┌──────────────────────────────────────┐
                  │     1. VISUAL / THEME FOUNDATION     │
                  │  SSOT cromático, tipografia, canais, │
                  │   sombras, motion, print, CSS Vars   │
                  └──────────────────┬───────────────────┘
                                     │
          ┌──────────────────────────┼──────────────────────────┐
          ▼                          ▼                          ▼
┌───────────────────┐      ┌───────────────────┐      ┌───────────────────┐
│ 2. GEOMETRY       │      │ 3. SURFACE        │      │ 4. MATERIAL &     │
│    ENGINE         │      │    SYSTEM         │      │    TEXTURE ENGINE │
│ • 4 Topologias    │      │ • --surface-bg    │      │ • Carbon (21 IDs) │
│ • Presets A–E     │      │ • --surface-fg    │      │ • Liquid Glass    │
│ • Chassi Triplo   │      │ • --surface-muted │      │ • Hardware Finish │
│ • 7 data-zone     │      │ • --surface-border│      │ • Papel ABNT      │
└─────────┬─────────┘      └─────────┬─────────┘      └─────────┬─────────┘
          │                          │                          │
          └──────────────────────────┼──────────────────────────┘
                                     │
                                     ▼
                  ┌──────────────────────────────────────┐
                  │    5. OPTICAL & EFFECTS ENGINE       │
                  │  Crystal Deck (20 facetas), bevels,  │
                  │  glints, iluminação, compatibilidade │
                  └──────────────────┬───────────────────┘
                                     │
                                     ▼
                  ┌──────────────────────────────────────┐
                  │       6. VISUAL PRESETS &            │
                  │       7. VISUAL RESOLVER             │
                  │  Receitas declarativas homologadas,  │
                  │  validação de combinações e fallback │
                  └──────────────────┬───────────────────┘
                                     │
                                     ▼
                  ┌──────────────────────────────────────┐
                  │    8. NATIVE COMPONENT SYSTEM        │
                  │  Card, Button, Badge, Notification,  │
                  │  Divider, Text, Key, Switch, LED     │
                  └───────────┬──────────────┬───────────┘
                              │              │
                              ▼              ▼
                   ┌────────────────┐  ┌─────────────────┐
                   │ FUNCIONALIDADES│  │ 9. VISUAL LAB   │
                   │ Node & Cockpit │  │ Homologação DEV │
                   └────────────────┘  └─────────────────┘
```

---

## 3. Fronteira Estrita de Responsabilidades ("O Que Controla" vs "O Que NÃO Controla")

| # | Domínio | O que CONTROLA (Dono Único) | O que NÃO CONTROLA (Proibido Invadir) | Estado Atual no Repositório (`CONFIRMADO NO CÓDIGO`) |
|---:|---|---|---|---|
| **1** | **Theme Foundation** | Valores hexadecimais (`#RRGGBB`), canais RGB (`*Channel`), escalas tipográficas, sombras, gradientes, bordas base, persistência `light`/`dark` e geração de CSS Variables globais. | Geometria de slots, estrutura HTML de componentes, SVG de texturas ou regras de negócio. | **Existe parcialmente** em `src/theme/theme-config.ts` e `src/theme/core/*`, porém a injeção de CSS Variables depende hoje de `createMuiTheme` + `MuiCssBaseline`. |
| **2** | **Geometry Engine** | Forma estrutural, raios concêntricos (`calc()`), `padding`, `gap`, espessura estrutural de borda, hierarquia máxima de slots (nível $\le 2$) e vocabulário oficial de `data-zone` (7 zonas). | Cores, texturas de carbono, blur de vidro ou tipografia. | **Parcial/Manual:** 4 cards em `src/shared/components/cards/` aplicam pixels hardcoded (`20px`/`10px`) sem `calc()` e com `0` ocorrências de `data-zone`. |
| **3** | **Surface System** | Contrato semântico de legibilidade de cada região (`--surface-bg`, `--surface-fg`, `--surface-muted-fg`, `--surface-border`, `--surface-shadow`, `--surface-overlay`), adaptação Light/Dark por zona e neutralização segura em `@media print`. | Formato geométrico do card ou desenho interno de tramas SVG. | **Fragmentado:** tokens `--surfaces-*` existem em `theme-config.ts`, mas os cards nativos forçam `color: var(--palette-common-white)` pela casca sem `--surface-fg` por zona. |
| **4** | **Material & Texture Engine** | Renderização física simulada de materiais: **Carbon Fiber** (21 variantes SVG Data URI), **Liquid Glass** (blur + rims refrativos), **Hardware Finishes** (presets de teclas/switches) e **Papel ABNT**. | Hierarquia DOM dos componentes ou rotas da aplicação. | **Avançado no Carbono** (`background.ts` com 21 variantes reais) e **Triplicado no Liquid Glass** (`global.css`, `liquid-glass.ts`, `background.ts`). Hardware Finishes ainda apenas em mostruário externo. |
| **5** | **Optical & Effects Engine** | Tratamentos ópticos sobrepostos a um material compatível: facetas de cristal (**Crystal Deck**), refração visual/chanfros, brilho especular (`glint`), halos harmônicos e matriz de compatibilidade óptica. | Substituir o material de base ou definir cores primárias fora do SSOT. | **Não implementado como domínio** (existem apenas halos pontuais em `PowerButton` e cubos 3D; Crystal Deck aguarda recepção dos 20 IDs literais). |
| **6** | **Visual Presets** | Catálogo fechado de receitas nomeadas que combinam Geometria + Superfícies por Zona + Material/Variante + Efeito Óptico. | Lógica imperativa de renderização React. | **Embrionário** (`DoubleSlotSurfaceScheme`: `'carbon-frame' \| 'glass-frame'` e `color-presets.ts`). |
| **7** | **Visual Resolver** | Função pura e determinística que recebe um Preset ou combinação de props visuais, valida compatibilidade, aplica defaults, bloqueia combinações proibidas e devolve `{ className, style, dataAttributes }`. | Estado de negócio, chamadas IPC Tauri ou eventos de formulário. | **Inexistente (`NÃO LOCALIZADO`)** — cada card monta objetos `style` manualmente hoje. |
| **8** | **Native Component System** | Semântica HTML5 (`<article>`, `<button>`, `<header>`, `<aside>`, `<hr>`), acessibilidade WCAG 2.2 AA, ARIA, navegação por teclado, foco e integração limpa com o `VisualResolver`. | Declarar hexadecimais, `rgba()` numéricos, `sx=` do MUI ou recalcular SVG de materiais. | **Iniciado (6 componentes sem import direto de MUI)**, mas `SurfaceCardHeader` ainda carrega Emotion transitivamente via `Iconify`. |
| **9** | **Visual Lab** | Ambiente isolado (`DEV` e futuramente `Cockpit` sob guarda) para inspecionar e homologar geometrias, 21 carbonos, Liquid Glass, facetas, Light/Dark, teclado e `@media print`. | Funcionalidades operacionais do usuário final na edição `DevOS Node`. | **Inexistente (`NÃO LOCALIZADO`)** — hoje apenas testes SSR `renderToString` em Vitest. |

---

## 4. Estratégia de Integração Documental com o Repositório Atual

A inspeção de `DevOS-Desktop/docs/` (`CONFIRMADO NO CÓDIGO`) revelou a seguinte organização oficial:
- `docs/architecture/`: contém os ADRs e especificações mestras (`ADR_001_UNIFIED_VAULT_KEK_DEK_CUSTODY.md`, `DEVOS_DESKTOP_ARCHITECTURE_AND_ROADMAP.md`, `IPFS_MODULE_SPECIFICATION.md`, etc.).
- `docs/audits/`: contém relatórios forenses e diagnósticos pontuais (`AUDITORIA_SISTEMICA_UNIFICADA_COMPLETA.md`, `21_VALIDACAO_DO_BASELINE.md`, `THEME_SYSTEM_FULL_AUDIT.md`, etc.).
- `src/theme/README.md`: guia local do módulo `src/theme/` (atualmente com divergências documentadas em `OPEN_DECISIONS.md`).

### Proposta de Destino Documental (Aguardando Aprovação)
1. **Não sobrescrever silenciosamente `src/theme/README.md` nem os ADRs existentes** nesta etapa.
2. Após aprovação humana desta suíte de contratos, promovê-la para **`docs/architecture/visual-system/`** como a especificação normativa única do Sistema Visual, convertendo futuramente `src/theme/README.md` em um *Quickstart* enxuto que aponta para `docs/architecture/visual-system/` (eliminando risco de dupla documentação divergente).

---

## 5. Índice dos Documentos desta Consolidação

1. `ARCHITECTURE_OVERVIEW.md` *(este documento)*
2. `ARCHITECTURAL_DECISIONS.md` *(Deliberação formal completa de `DEC-01` a `DEC-08`)*
3. `CONTRATO_THEME_FOUNDATION.md`
4. `CONTRATO_GEOMETRY_ENGINE.md`
5. `CONTRATO_SURFACE_SYSTEM.md`
6. `CONTRATO_MATERIAL_TEXTURE_ENGINE.md`
7. `CONTRATO_OPTICAL_EFFECTS.md`
8. `CONTRATO_VISUAL_PRESETS_RESOLVER.md`
9. `CONTRATO_NATIVE_COMPONENT_SYSTEM.md`
10. `CONTRATO_VISUAL_LAB.md`
11. `CONTRATO_GOVERNANCE.md`
12. `CONTRACT_COMPATIBILITY_MATRIX.csv`
13. `OPEN_DECISIONS.md`
14. `DOSSIE_UNIFICADO_CONTRATOS_VISUAIS.md` *(versão integral consolidada em arquivo único)*



---

# PARTE II — DELIBERAÇÃO FORMAL DAS DECISÕES ARQUITETURAIS (DEC-01 A DEC-08)

> *Arquivo modular correspondente: `ARCHITECTURAL_DECISIONS.md`*

# ARCHITECTURAL DECISIONS — DELIBERAÇÃO FORMAL (`DEC-01` A `DEC-08`)

**Data:** `2026-12-01`
**Regra de Rigor Epistemológico:** Cada afirmação distingue explicitamente o que está **Confirmado no código**, **Confirmado em teste**, **Definido documentalmente**, **Inferência técnica**, **Divergência não resolvida** ou **Decisão arquitetural proposta** (nenhuma recomendação preliminar foi convertida em alteração de código).

---

## `DEC-01` — Contrato de Identificadores de Fibra de Carbono (`CarbonVariant`)

1. **Problema que precisa resolver:** Evitar quebra de compilação TypeScript e falha em runtime (`CARBON_RECIPES[variant] === undefined`) causada pela divergência entre os 21 identificadores implementados no repositório e listas alternativas de nomes em documentos/mostruários externos.
2. **Estado atual comprovado:**
   - **Confirmado no código:** Existem exatamente **21 identificadores** declarados em `ThemeCarbonVariant` (`twill-2x2`, `plain-1x1`, `twill-45-bias`, `honeycomb-3d`, `hybrid-i-pattern`, `gold-weave`, `satin-5hs`, `forged-carbon`, `spread-tow`, `chevron-v`, `unidirectional-ud`, `dry-carbon-matte`, `knurled-diamond-3d`, `triaxial-isogrid-3d`, `isometric-cube-3d`, `dragon-scale-armor-3d`, `perforated-acoustic-3d`, `micro-obsidian-3d`, `twill-epoxy-3d`, `carbon-gold-3d`, `hex-honeycomb-3d`), todos com receitas SVG paramétricas completas e zero hexadecimais literais.
   - **Confirmado no código (consumo em runtime):** Apenas `'twill-2x2'` é instanciada hoje fora dos testes (em `double-slot-card.tsx`, `header-slot-card.tsx`, `open-frame-card.tsx`, `profile-about.tsx` e `profile-social-info.tsx`). As outras **20 variantes** estão prontas para produção, porém ainda sem consumidores em views.
   - **Confirmado em teste:** A suíte `G.20` em `src/test/theme-system-phase1.spec.tsx` (L1713–1845) executou e **aprovou (`42/42`)** na Fase 1, validando geração SVG, `viewBox`, `tile`, `gloss` e guarda `@media print` das 21 variantes.
3. **Referências no código:** `src/theme/types.ts` (L173–194, L242), `src/theme/theme-config.ts` (L396–422), `src/theme/core/mixins/background.ts` (L286–656), `src/test/theme-system-phase1.spec.tsx` (L1713–1845).
4. **Situação documental:**
   - `src/theme/README.md` (L110–130): **100% alinhado** aos 21 IDs do código.
   - Artefato externo anterior (`padrao-componentes-nativos-devos.md` Seção 7.1): **Divergência não resolvida** — listou 18 identificadores inexistentes no código (`twill-1x1`, `twill-4x4`, `twill-spread`, `twill-reverse`, `plain-basket`, `plain-pinpoint`, `satin-5h`, `satin-8h`, `satin-crowfoot`, `hex-honeycomb`, `hex-micro`, `hex-nano`, `forged-random`, `forged-marble`, `forged-chopped`, `unidirectional`, `fish-scale`, `diamond-twill`). Nenhuma equivalência implícita é assumida (ex.: `'satin-5h'` $\neq$ `'satin-5hs'`).
5. **Proposta de contrato:** Congelar os **21 identificadores de `src/theme/types.ts`** como o **Catálogo Canônico V1 (`CARBON_VARIANT_IDS_V1`)**. Qualquer nova trama vinda de futuros mostruários deverá ser adicionada de forma aditiva (sem renomear as 21 atuais) mediante cadastro simultâneo em `types.ts`, receita em `CARBON_RECIPES` e teste em `G.20`.
6. **Benefícios:** Zero quebra nos componentes e testes existentes; previsibilidade total para agentes que criarem catálogos.
7. **Impactos:** Exige corrigir qualquer material documental externo que mencione os 18 nomes divergentes antes de gerar catálogos.
8. **Riscos:** Na variante `'twill-45-bias'` (`background.ts` L307), a rotação `rotate(45 20 20) scale(1.42)` merece inspeção visual de subpixel em telas de diferentes DPIs no futuro `Visual Lab`.
9. **Compatibilidade:** **100% retrocompatível** (`CarbonVariant = ThemeCarbonVariant`).
10. **Critérios de homologação:** `tsc --noEmit` verde, `G.20` (`theme-system-phase1.spec.tsx`) verde e inspeção visual das 21 amostras em Light/Dark no futuro `Visual Lab`.
11. **Decisão recomendada:** Congelar os 21 IDs atuais como contrato oficial de compatibilidade e evolução aditiva.
12. **Status:** **Decisão arquitetural proposta (com posição preliminar favorável — aguardando homologação final).**

---

## `DEC-02` — Separação Semântica entre `palette.warning` e `palette.primary`

1. **Problema que precisa resolver:** Atualmente `palette.warning.main` (`#F0B90B`) e `palette.warning.light` (`#FCD535`) são idênticos ao ouro institucional `palette.primary`, eliminando a distinção semântica entre "identidade/destaque da marca" e "estado de atenção/risco moderado", além de apresentar contraste insuficiente (`2.90:1`–`3.41:1`) em `warning.dark` (`#B78103`) sobre fundos claros no Light Mode.
2. **Estado atual comprovado:**
   - **Confirmado no código:** `theme-config.ts` declara `primary: { lighter: '#FFF8D6', light: '#FCD535', main: '#F0B90B', dark: '#C99400', darker: '#7A5900', contrastText: '#1E2329' }` (L156–163) e `warning: { lighter: '#FFF5CC', light: '#FCD535', main: '#F0B90B', dark: '#B78103', darker: '#7A4F01', contrastText: '#1E2329' }` (L188–195).
   - **Confirmado no código (consumidores reais de `warning`):** Usado em **24 arquivos**, incluindo alertas de segurança de conta e login (`account-2fa.tsx`, `account-change-password.tsx`, `account-general.tsx`, `jwt-sign-in-view.tsx`), badges operacionais (`StatusBadge` `PENDING`/`UNINITIALIZED` em `status-badge.tsx:29–30`, `VaultStatusMetric` cofre trancado em `vault-status-metric.tsx:26`, `PdfViewerLayout.tsx:700` checksum não verificado, `ipfs-node-status.tsx`), callout de `DividerSurfaceCard` (`divider-surface-card.tsx:91`) e `Snackbar` (`snackbar/styles.tsx:141`).
   - **Cálculo exato de contraste do `warning.dark` atual (`#B78103`):** Sobre `#FFFFFF` atinge apenas **`3.41:1`** e sobre `#E9EDF3` (`background.light.default`) cai para **`2.90:1`** (abaixo do mínimo WCAG AA `4.5:1` para textos pequenos como o `0.6875rem` do `StatusBadge`!).
3. **Referências no código:** `src/theme/theme-config.ts` (L156–195), `src/shared/components/data-display/status-badge.tsx` (L29–30, L66), `src/modules/wallets/presentation/components/vault-status-metric.tsx` (L26), `src/shared/components/cards/divider-surface-card.tsx` (L91).
4. **Situação documental:** `src/theme/README.md` reproduz `#F0B90B` para ambos sem alertar sobre a sobreposição semântica.
5. **Proposta de contrato (3 Alternativas Cromáticas Calculadas para Homologação Visual):**
   Preservar `primary` intocado no Ouro Institucional (`#F0B90B`) e escolher **uma** das três escalas dedicadas para `palette.warning` (todas projetadas com 6 dígitos `#RRGGBB` para `createPaletteChannel` e testadas matematicamente contra as superfícies reais do DevOS):

   | Escala Proposta | `lighter` | `light` | `main` | `dark` | `darker` | `contrastText` | `main` vs `#0B0E11` | `light` vs `#1E2329` (Dark Card) | `dark` vs `#FFFFFF` (Light Card) | `dark` vs `#E9EDF3` (Light Bg) | `darker` vs `lighter` (Alert Soft) |
   |---|---|---|---|---|---|---|---|---|---|---|---|
   | **Atual (Colisão Ouro)** | `#FFF5CC` | `#FCD535` | `#F0B90B` | `#B78103` | `#7A4F01` | `#1E2329` | `10.74:1` | `11.08:1` | ❌ `3.41:1` | ❌ `2.90:1` | `6.51:1` |
   | **Alternativa A — Âmbar Institucional Rico (Equilíbrio Ouro/Âmbar)** | `#FEF3C7` | `#FBBF24` | `#F59E0B` | `#92400E` | `#5C2808` | `#0B0E11` | **`9.01:1` (AAA)** | **`9.48:1` (AAA)** | **`7.09:1` (AAA)** | **`6.03:1` (AA)** | **`10.42:1` (AAA)** |
   | **Alternativa B — Âmbar Sinalização Quente (Máxima Distinção do Ouro, $\Delta H \approx 14^\circ$)** | `#FFEBD6` | `#FFB04D` | `#FF8A00` | `#9A3412` | `#692308` | `#0B0E11` | **`8.19:1` (AAA)** | **`8.71:1` (AAA)** | **`6.73:1` (AA)** | **`5.73:1` (AA)** | **`9.52:1` (AAA)** |
   | **Alternativa C — Cobre Soberano (Tom Sóbrio Industrial)** | `#FEF3C7` | `#F59E0B` | `#D97706` | `#92400E` | `#5C2808` | `#0B0E11` | **`6.07:1` (AA)** | **`7.37:1` (AAA)** | **`7.09:1` (AAA)** | **`6.03:1` (AA)** | **`10.42:1` (AAA)** |

6. **Benefícios:** Desambiguação imediata entre botões/selos da marca (`primary`) e avisos de risco/pendência (`warning`), além de elevar `warning.dark` de `2.90:1` (reprovado) para **`> 5.7:1` (aprovado WCAG AA/AAA)** em Light Mode!
7. **Impactos:** Altera apenas os 6 tokens de `themeConfig.palette.warning` (propagando-se automaticamente para `--palette-warning-*`, `*Channel`, `StatusBadge`, `MuiAlert`, `Snackbar` e gráficos). Verificar em `DividerSurfaceCard` (L91) se a borda lateral do callout biográfico deve usar `--palette-primary-main` (institucional) ou `--palette-warning-main` (alerta).
8. **Riscos:** Em `theme-system-phase1.spec.tsx`, verificar se algum asserção testa literal `#F0B90B` especificamente em `warning` antes da troca.
9. **Compatibilidade:** 100% compatível com todas as assinaturas e nomes de tokens existentes.
10. **Critérios de homologação:** Escolha visual humana entre **Alternativa A (`#F59E0B`)** e **Alternativa B (`#FF8A00`)** no `Visual Lab` / amostras + aprovação WCAG AA (`>= 4.5:1`) em todas as combinações Light/Dark.
11. **Decisão homologada:** Adotar a **Alternativa A (`#F59E0B` — Âmbar Institucional Rico)** (`lighter: #FEF3C7`, `light: #FBBF24`, `main: #F59E0B`, `dark: #92400E`, `darker: #5C2808`, `contrastText: #0B0E11`), preservando `#F0B90B` exclusivo para o ouro institucional `primary` (regra estrita: **ouro representa identidade institucional; âmbar representa atenção/alerta**).
12. **Status:** **APROVADA E HOMOLOGADA (Especificação Paleta & Tipografia V1.0 `1-A..15-A` — implementação no código pendente para a Etapa A).**

---

## `DEC-03` — Preservação Governada de `color-presets.ts` Sem Dupla Fonte da Verdade

1. **Problema que precisa resolver:** Conciliar a compatibilidade do mecanismo de presets (`primaryColorPresets` / `PRIMARY_COLOR` consumido por `applySettingsToTheme`) com o princípio inegociável de que `src/theme/theme-config.ts` é a única fonte de valores hexadecimais cromáticos do sistema.
2. **Estado atual comprovado:**
   - **Confirmado no código:** `src/theme/with-settings/color-presets.ts` (L15–66) exporta `primaryColorPresets` e `PRIMARY_COLOR` contendo `'default'` (referenciando `primary` derivado de `themeConfig.palette.primary`) e `'preset1'..'preset5'` (com 25 hexadecimais próprios).
   - **Confirmado no código (normalização ativa em runtime):** Em `src/shared/components/settings/index.ts` (L109, L138), `parseAndValidateSettings` **força estaticamente `const primaryColor = 'default' as const;`**, impedindo que valores persistidos no `localStorage` ativem `preset1..preset5` na UI atual. Contudo, `src/theme/with-settings/update-core.ts` (L25–41) consome `primaryColorPresets[safePresetKey]` quando `createTheme({ settingsState })` é chamado programaticamente.
3. **Referências no código:** `src/theme/with-settings/color-presets.ts` (L1–67), `src/theme/with-settings/update-core.ts` (L7, L21–58), `src/shared/components/settings/index.ts` (L20, L50, L109, L138, L628).
4. **Situação documental:** `src/theme/README.md` (L48) descreve `color-presets.ts` como *"Presets normalizados para 'default'"*, omitindo que os 25 hexadecimais de `preset1..preset5` permanecem no arquivo (exceção na varredura de hex de `theme-system-phase1.spec.tsx`).
5. **Proposta de contrato:**
   - **Preservar** o arquivo `src/theme/with-settings/color-presets.ts` e todas as suas exportações (`ThemeColorPreset`, `primaryColorPresets`, `PRIMARY_COLOR`) e contrato em `SettingsState`.
   - **Regra de Governança SSOT:** `color-presets.ts` é classificado formalmente como **Agregador de Identidades Derivadas**, proibido de receber novos hexadecimais avulsos. Quando a futura refatoração for autorizada, `preset1..preset5` passarão a apontar para escalas ou tokens primitivos previamente declarados dentro de `themeConfig` (ou permanecerão mapeados a referências de `themeConfig.palette`), extinguindo qualquer hexadecimal fora de `theme-config.ts` sem quebrar a API `ThemeColorPreset`.
6. **Benefícios:** Preserva 100% da retrocompatibilidade e a possibilidade futura de personalização cromática pelo usuário sem violar o SSOT.
7. **Impactos:** Nenhuma alteração de runtime agora; apenas documentação clara da relação subordinada `theme-config.ts (SSOT) -> color-presets.ts (Seletor de Identidades)`.
8. **Riscos:** Zero risco técnico.
9. **Compatibilidade:** Total (`100%`).
10. **Critérios de homologação:** Zero novos hexadecimais adicionados em `color-presets.ts`; testes de contrato `G.15` / `G.16` preservados.
11. **Decisão recomendada:** Preservar `color-presets.ts` subordinado ao SSOT `theme-config.ts`.
12. **Status:** **Decisão arquitetural proposta (alinhada à posição preliminar — aguardando aprovação formal).**

---

## `DEC-04` — Vocabulário Único de Zonas (`data-zone`), Presets A–E e Chassi Triplo

1. **Problema que precisa resolver:** Eliminar a fragmentação geométrica (17 valores avulsos de `borderRadius` no código, `0` atributos `data-zone` implementados, vocabulários conflitantes entre documentos, ausência de raio interno explícito no Preset C e confusão entre Presets simples A–E e composições de 3 camadas `24px → 16px → 10px`).
2. **Estado atual comprovado:**
   - **Confirmado no código:** Os 4 cards em `src/shared/components/cards/*.tsx` usam `data-card-frame-id="01".."04"` e `data-card-frame-variant`, mas possuem **`0` ocorrências de `data-zone`** e declaram raios fixos em pixels (`20px`/`10px` em `DoubleSlotCard` e `HeaderSlotCard`; `20px`/`16px` + filhos `12px` em `OpenFrameCard` e `DividerSurfaceCard`).
   - **Investigação comprovada do Preset C (`20px`, `padding: 16px`, `border: 0px`):** Nos cards reais que usam `20px` com `padding: 16px` (`OpenFrameCard` e `DividerSurfaceCard`), o cabeçalho é **aberto** (direto sobre a superfície da casca, sem slot encaixado nas quinas superiores), e os blocos internos (field-boxes e callout) ficam no meio do corpo com `borderRadius: 12px` (atuando como **sub-superfícies/ilhas internas**, não como encaixe perimetral colado à curva externa). Se houvesse um slot perimetral colado às quinas com `padding: 16px`, a matemática concêntrica exigiria $20 - 16 - 0 = \mathbf{4\text{px}}$ (`3px` com borda de `1px`).
   - **Investigação comprovada do Chassi Triplo (`24px → 16px → 10px`):** Representa uma hierarquia de **3 camadas concêntricas** (`root` `24px, p:8px, b:0px` $\to$ `inlay` $24 - 8 = \mathbf{16\text{px}}, p:5\text{px}, b_{\text{slot}}:1\text{px}$ $\to$ `slot` $16 - 5 - 1 = \mathbf{10\text{px}}$), distinta dos Presets A–E (que descrevem 1 único salto `root` $\to$ `slot`).
3. **Referências no código:** `src/shared/components/cards/{double-slot,header-slot,open-frame,divider-surface}-card.tsx`, `src/global.css` (L80–91), `src/shared/components/liquid-glass/liquid-glass.ts` (L87–91).
4. **Situação documental:** Divergência entre `src/theme/README.md` (`outer-shell`, `inlay-frame`, `header-slot`, `body-slot`, `footer-slot`) e o documento de padrão (`root`, `header`, `divider`, `body`, `footer`, `callout`).
5. **Proposta de contrato:**
   - **Vocabulário único e fechado de `data-zone` (7 valores):** `root`, `inlay`, `header`, `divider`, `callout`, `body`, `footer`.
   - **Cálculo exclusivamente por CSS Custom Properties numéricas explícitas** (`--card-outer-radius`, `--card-outer-padding`, `--card-outer-border`), **proibindo terminantemente expressões inválidas como `calc(inherit ...)`**:
     `--card-inner-radius: max(0px, calc(var(--card-outer-radius) - var(--card-outer-padding) - var(--card-outer-border)));`
   - **Separação formal em dois contratos distintos em `CONTRATO_GEOMETRY_ENGINE.md`:**
     1. **Tabela de Presets de Salto Único (`A` a `E`):** No `Preset C` (`20px / 16px / 0px`), formalizar $R_{\text{concentric}} = 4\text{px}$ para encaixes perimetrais e documentar explicitamente que elementos internos destacados das quinas (como `callout` ou `field-island`) não usam $R_{\text{concentric}}$, mas sim o `Preset E` (`12px`) ou `D` (`16px`).
     2. **Contrato de Composição Aninhada (`TripleChassisSpec`):** Contrato próprio para `root` (`24px`) $\to$ `inlay` (`16px`) $\to$ `slots` (`10px`), respeitando a profundidade máxima de 2 níveis abaixo do `root`.
6. **Benefícios:** Matemática geométrica infalível imposta pelo próprio motor CSS; seletores `[data-zone]` universais para testes, temas e impressão.
7. **Impactos:** Padronizará os 4 cards existentes e todos os catálogos futuros quando a implementação for autorizada.
8. **Riscos:** Mudança sutil de `10px` para `9px` no `DoubleSlotCard` (`carbon-frame`, onde $20 - 10 - 1 = 9\text{px}$), eliminando a sobreposição óptica de `1px` nos cantos.
9. **Compatibilidade:** Aditiva (preserva `data-card-frame-id` e `data-card-frame-variant`).
10. **Critérios de homologação:** Validação matemática unitária dos presets + inspeção visual de concentricidade em zoom 200% no `Visual Lab`.
11. **Decisão recomendada:** Aprovar os 7 `data-zone`, a separação entre Presets A–E e `TripleChassisSpec`, e o cálculo via CSS Custom Properties numéricas.
12. **Status:** **Decisão arquitetural proposta (alinhada à posição preliminar — aguardando aprovação formal sobre o detalhamento do Preset C).**

---

## `DEC-05` — Adoção Estrita das CSS Variables Existentes no Código

1. **Problema que precisa resolver:** Impedir que agentes de IA ou catálogos utilizem nomes de variáveis CSS inexistentes no runtime real (como `--surfaces-card`, `--surfaces-tooltip`, `--gradients-goldBullion` ou `--gradients-goldRadial`, que causam falha silenciosa em CSS retornando `initial`/`transparent`).
2. **Estado atual comprovado:**
   - **Confirmado no código e em teste:** `src/theme/core/palette.ts`, `typography.ts`, `shadows.ts`, `custom-shadows.ts` e `opacity.ts` injetam um conjunto bem definido de variáveis CSS sem prefixo (`cssVarPrefix: ''`) sob `:root` / `[data-color-scheme="light"|"dark"]`.
   - **Inventário completo das variáveis verificadas:** Documentado integralmente na Tabela Canônica de `CONTRATO_THEME_FOUNDATION.md` (incluindo os 7 tokens `--surfaces-*`, 5 `--borders-*`, 5 `--gradients-*`, 6 `--liquidGlass-*`, 5 `--font-*`, `--palette-*` + `*Channel`, `--shadows-*` e `--customShadows-*`).
3. **Referências no código:** `src/theme/theme-config.ts` (L85–390), `src/theme/core/palette.ts` (L110–206), `src/theme/core/typography.ts` (L18–35), `src/theme/core/components/index.ts` (L38).
4. **Situação documental:** `padrao-componentes-nativos-devos.md` (Seções 7.3 e 7.5) continha 4 nomes inexistentes (`DIV-02`); `src/theme/README.md` está majoritariamente alinhado aos nomes reais, mas referencia `--gradients-primary` ora como gradiente de moldura ora sem listar todos os tokens de `liquidGlass`.
5. **Proposta de contrato:** Congelar **exatamente os nomes hoje emitidos pelo código** como o vocabulário canônico de CSS Variables (`CONTRATO_THEME_FOUNDATION.md`), sem renomear variáveis de produção e corrigindo apenas a documentação. (Novas variáveis locais de contrato de superfície `--surface-*` da `DEC-07` atuarão na camada de componente/zona consumindo as variáveis globais `--surfaces-*` e `--palette-*` existentes!).
6. **Benefícios:** Zero risco de regressão nos 61+ arquivos que já consomem `var(--*)` em produção.
7. **Impactos:** Atualização documental controlada na Fase 3/4 + inclusão de teste estático que valide que toda `var(--*)` usada em componentes nativos pertence ao dicionário oficial ou foi declarada localmente no escopo CSS.
8. **Riscos:** Nenhum risco de runtime.
9. **Compatibilidade:** **100% compatível** com todo o código existente.
10. **Critérios de homologação:** Tabela completa auditada + verificação estática automatizada de variáveis CSS órfãs.
11. **Decisão recomendada:** Adotar integralmente os nomes existentes no código como referência oficial de compatibilidade.
12. **Status:** **Decisão arquitetural proposta (com posição preliminar favorável — aguardando homologação final).**

---

## `DEC-06` — Regime de Proteção dos Arquivos Sem Consumidores Estáticos

1. **Problema que precisa resolver:** Evitar dois erros opostos: (a) excluir precipitadamente ~50 arquivos que podem representar investimentos visuais/funcionais reservados para próximas ondas do produto, ou (b) desperdiçar semanas de engenharia migrando para HTML5 nativo componentes que não estão conectados a nenhuma tela ativa.
2. **Estado atual comprovado:**
   - **Confirmado por referência estática e dupla checagem (lazy/rotas/plugins/registros):** Não há `React.lazy`, `import()` dinâmico de componentes UI, `import.meta.glob` nem auto-discovery Vite apontando para os 50 arquivos listados em `01_INVENTARIO_GERAL.md` (`edger-lights/*`, `cyber-card/*`, `cyber-button/*`, `HostIntegrityCard`, `upload/*`, `file-thumbnail/*`, `filters-result/*`, `progress-bar/*`, `search-not-found/*`, `svg-color/*`, `language-popover.tsx`, `notifications-drawer.tsx`, `searchbar.tsx`, `actions/*`) nem para os 11 arquivos restritos a testes (`BlockchainCube`, `BlockMiningCard`, `ConfirmDialog`, etc.).
   - **Confirmado em execução (Vitest):** `edger-lights.spec.ts` (4/4), `blockchain-cube.spec.tsx` (5/5) e `block-mining-card.spec.tsx` (3/3) possuem suítes próprias passando 100%, demonstrando que foram construídos intencionalmente como ativos de design system / mostruários anteriores.
3. **Referências no código:** `src/shared/components/index.ts`, `src/shared/components/edger-lights/*`, `src/shared/components/blockchain-cube/*`, `src/shared/components/block-mining-card/*`, `src/modules/identity/index.ts`.
4. **Situação documental:** `README.md` raiz ainda cita `cyber-card`, `cyber-button` e `edger-lights`; auditorias em `docs/` confirmam que módulos como notificações e busca no header foram adiados de escopo no MVP atual.
5. **Proposta de contrato (Regime `PROTECTED_DORMANT`):**
   - **Proibição estrita** de excluir, mover, renomear ou refatorar qualquer um desses arquivos sem deliberação explícita de produto.
   - **Isenção de migração automática:** Nenhum agente deverá incluí-los nas ondas de migração MUI $\to$ Nativo até que uma funcionalidade real solicite sua ativação em rota (momento em que o ativo será avaliado para adoção do contrato nativo ou substituição por equivalente do catálogo).
6. **Benefícios:** Protege 100% do patrimônio intelectual do repositório enquanto reduz drasticamente o escopo e o risco da futura migração.
7. **Impactos:** Mantém os arquivos intactos onde estão e preserva suas suítes de teste verdes.
8. **Riscos:** Manutenção temporária das dependências npm associadas (`react-dropzone`, `nprogress`) até decisão futura da Etapa G — custo praticamente nulo.
9. **Compatibilidade:** 100% preservada.
10. **Critérios de homologação:** Registro formal da lista protegida em `CONTRATO_GOVERNANCE.md`.
11. **Decisão recomendada:** Aprovar preservação integral sob classificação `PROTECTED_DORMANT`.
12. **Status:** **Decisão arquitetural proposta (com posição preliminar favorável — aguardando homologação final).**

---

## `DEC-07` — Contrato Explícito de Foreground por Superfície Real de Cada Zona

1. **Problema que precisa resolver:** Quando um Card possui casca externa escura (ex.: Fibra de Carbono Obsidian) e um slot interno em vidro translúcido (`.devos-liquid-glass`) ou vice-versa, herdar cegamente `color: var(--palette-common-white)` da casca externa destrói o contraste no Light Mode (texto branco sobre vidro claro) e gera texto branco invisível sobre papel branco em `@media print` (`global.css:160`).
2. **Estado atual comprovado:**
   - **Confirmado no código:** Em `src/shared/components/cards/double-slot-card.tsx` (L74–79), quando `surfaceScheme === 'carbon-frame'`, os slots internos recebem `className="devos-liquid-glass"` **e simultaneamente** `color: 'var(--palette-common-white)'`! Em `open-frame-card.tsx` (L74) e `header-slot-card.tsx` (L68), `color: 'var(--palette-common-white)'` também é aplicado inline via `style={{}}`.
   - **Confirmado no código (`@media print`):** Em `src/global.css` (L160–168), `.devos-native-card, .devos-liquid-glass` redefine `background-color: rgb(255 255 255) !important`, mas **não redefine `color`**, mantendo o `style={{ color: 'var(--palette-common-white)' }}` inline ativo (branco no branco!).
   - **Nota sobre tokens existentes:** `--palette-text-inverse` **não existe** hoje em `theme-config.ts`; os tokens reais disponíveis são `--palette-common-white` (`#FFFFFF`), `--palette-grey-200` (`#EAECEF` — que é o `text.dark.primary`!), `--palette-grey-400` (`#848E9C` — `text.dark.secondary`), `--palette-text-primary` e `--palette-text-secondary` (reativos ao Light/Dark!).
3. **Referências no código:** `src/shared/components/cards/double-slot-card.tsx` (L62–87), `src/shared/components/surface-card-header/surface-card-header.tsx` (L95, L107), `src/global.css` (L160–174), `src/theme/theme-config.ts` (L220–230).
4. **Situação documental:** `src/theme/README.md` (L360, L380) repete o anti-padrão `color: 'var(--palette-common-white)'` inline em cada slot.
5. **Proposta de contrato:**
   Toda superfície aplicada a uma zona (`root`, `inlay`, `header`, `body`, `callout`, `footer`) DEVE expor um escopo CSS local com **quatro variáveis semânticas de superfície** alimentadas pelos tokens reais do `theme-config.ts`:
   - `--surface-bg`
   - `--surface-fg` *(cor principal do texto/ícones naquela zona)*
   - `--surface-muted-fg` *(cor secundária/legendas naquela zona — sem depender de `opacity: 0.72` arbitrário)*
   - `--surface-border`
   Exemplos de mapeamento com tokens **reais existentes**:
   - **Superfície Opaca Escura (`surface-carbon-dark` / `carbonCapsule`):** `--surface-fg: var(--palette-grey-200)` (`#EAECEF`); `--surface-muted-fg: var(--palette-grey-400)` (`#848E9C`), independentemente de o tema global ser Light ou Dark!
   - **Superfície Translúcida sobre Fundo do Tema (`surface-glass` quando a casca pai NÃO é carbono escuro):** `--surface-fg: var(--palette-text-primary)`; `--surface-muted-fg: var(--palette-text-secondary)` (reage automaticamente a Light/Dark!).
   - **Superfície Translúcida SOBRE Casca de Carbono Escuro (`surface-glass-on-dark`):** como o vidro está fisicamente sobreposto à placa escura do chassi de carbono (`#000000`/`#0B0E11`), o fundo efetivo atrás do vidro permanece escuro mesmo em Light Mode — logo usa `--surface-fg: var(--palette-grey-200)` com `--surface-bg` escuro controlado, **exceto em `@media print`**, onde todas as superfícies forçam `--surface-bg: rgb(255 255 255); --surface-fg: rgb(0 0 0); --surface-muted-fg: rgb(55 65 81); color: var(--surface-fg) !important;`!
6. **Benefícios:** Resolve de forma definitiva e matematicamente elegante tanto o contraste em Light/Dark quanto a legibilidade de 100% dos componentes em impressão!
7. **Impactos:** `SurfaceCardHeader` e qualquer componente filho passam apenas a ler `color: var(--surface-fg, var(--palette-text-primary))` e `color: var(--surface-muted-fg, var(--palette-text-secondary))` via classes CSS (jamais `color: white` hardcoded inline!).
8. **Riscos:** Exige disciplina estrita para nunca sobrescrever `color` com literal inline nos slots sem usar `var(--surface-fg)`.
9. **Compatibilidade:** Fallback `var(--surface-fg, var(--palette-text-primary))` garante 100% de funcionamento mesmo quando um componente nativo for montado dentro de um container legado MUI que ainda não defina `--surface-*`!
10. **Critérios de homologação:** Contraste $\ge 4.5:1$ validado em todas as permutações (Casca Carbono + Slot Glass, Casca Glass + Slot Carbono, Casca Glass Pura) em Light Mode, Dark Mode e `@media print`.
11. **Decisão recomendada:** Aprovar o contrato explícito `--surface-bg / --surface-fg / --surface-muted-fg / --surface-border` em `CONTRATO_SURFACE_SYSTEM.md`.
12. **Status:** **Decisão arquitetural proposta (com posição preliminar favorável — aguardando homologação final).**

---

## `DEC-08` — Contrato e Isolamento do Ambiente `Visual Lab`

1. **Problema que precisa resolver:** Criar um ambiente controlado para inspecionar e homologar ao vivo as 21 texturas de carbono, Liquid Glass, facetas do Crystal Deck, acabamentos de HardwareKey, Presets A–E, Chassi Triplo, estados de foco/teclado, alternância Light/Dark e simulação de impressão **sem poluir o executável público `DevOS Node` nem inflar o bundle de produção**.
2. **Estado atual comprovado:**
   - **Confirmado no código:** `vite.config.ts` (L18–25, L46–49) isola fisicamente as duas edições resolvendo o alias `@edition` para `src/app/editions/edition.node.ts` (`dist-node`) ou `src/app/editions/edition.cockpit.ts` (`dist-cockpit`).
   - **Confirmado em teste:** `src/test/edition-navigation.spec.ts` (`5/5` aprovados) e `src/app/editions/validate-edition.ts` impõem regras estritas sobre `navigation` e `routes` de cada edição (qualquer rota administrativa ou indevida adicionada ao menu de `edition.node.ts` quebra imediatamente a suíte de segurança de edições!).
3. **Referências no código:** `vite.config.ts` (L18–50), `src/app/router/app-router.tsx` (L83–97), `src/app/editions/edition.node.ts`, `src/app/editions/edition.cockpit.ts`, `src/app/editions/validate-edition.ts`, `src/test/edition-navigation.spec.ts`.
4. **Situação documental:** Previsto como Domínio #9 da arquitetura de destino; inexistente no código atual.
5. **Avaliação Comparativa das Alternativas:**

   | Critério | Alternativa A — Exclusivo em `import.meta.env.DEV` (Lazy Route) | Alternativa B — `import.meta.env.DEV` + Edição `Cockpit` em Produção |
   |---|---|---|
   | **Impacto no Bundle `dist-node` (`DevOS Node`)** | **Zero bytes (`0 KB`)** — eliminado por dead-code elimination estática do Vite/Rollup em `import.meta.env.DEV`. | **Zero bytes (`0 KB`)** no `dist-node` (desde que registrado apenas em `edition.cockpit.ts`). |
   | **Impacto no Bundle `dist-cockpit` (`DevOS Admin`)** | **Zero bytes (`0 KB`)** no binário de produção distribuído a operadores administrativos. | Aumenta o bundle `dist-cockpit` com todas as cenas de demonstração, fixtures e controles de debug visual, além de exigir revisão de `edition-navigation.spec.ts`. |
   | **Segurança e Superfície de Exposição** | **Máxima:** inacessível em qualquer binário `.deb`/`.AppImage`/`.exe` compilado em release. | Expõe ferramentas internas de engenharia de UI para administradores da DAO em produção. |
   | **Utilidade para Engenharia e Agentes de IA** | Total durante `pnpm run dev:node`, `pnpm run dev:cockpit` e `tauri:*:dev`. | Útil apenas se fundadores precisarem homologar temas dentro de um binário release compilado. |

6. **Benefícios (adotando Faseamento A $\to$ B):** Iniciar exclusivamente sob guarda `import.meta.env.DEV` com `React.lazy()` garante impacto zero em ambos os binários de produção e zero atrito com `edition-navigation.spec.ts`, mantendo a porta aberta para exposição futura no `Cockpit` atrás de flag explícita se necessário.
7. **Impactos:** Quando autorizado na implementação, adicionará apenas uma rota condicional dev-only `/devos/visual-lab` sem alterar os itens dos menus homologados das edições.
8. **Riscos:** Se importado estaticamente no topo de `app-router.tsx` sem `React.lazy`, poderia ser incluído no grafo caso o bundler não elimine o ramo — por isso o contrato exige `import.meta.env.DEV` combinado com `lazy(() => import(...))`.
9. **Compatibilidade:** 100% compatível com `validateEdition` e `edition-navigation.spec.ts`.
10. **Critérios de homologação:** Verificação pós-build comprovando `0` referências a `visual-lab` nos arquivos gerados em `dist-node/` e `dist-cockpit/` quando em modo release.
11. **Decisão recomendada:** Aprovar inicialmente **Alternativa A (restrito estritamente a `import.meta.env.DEV` com `React.lazy`)**, reavaliando eventual habilitação no `Cockpit` apenas após validação de separação de bundles.
12. **Status:** **Decisão arquitetural proposta (alinhada à posição preliminar — aguardando homologação final).**



---

# PARTE III — CONTRATO 01: THEME FOUNDATION (VISUAL FOUNDATION)

> *Arquivo modular correspondente: `CONTRATO_THEME_FOUNDATION.md`*

# CONTRATO OFICIAL 01 — THEME FOUNDATION (`Visual Foundation`)

**Domínio:** `1. Visual / Theme Foundation`
**Decisões Vinculadas:** `DEC-02` (**HOMOLOGADA V1.0**), `DEC-03`, `DEC-05`
**Status:** **PALETA CROMÁTICA E SISTEMA TIPOGRÁFICO HOMOLOGADOS — ESPECIFICAÇÃO V1.0 (`1-A` a `15-A`, `2026-12-03`; implementação no código pendente para a Etapa A)**

---

## 1. Identidade, Responsabilidade e Limites

- **Responsabilidade exclusiva:** Declarar a **Fonte Única da Verdade (SSOT)** de todos os tokens primitivos e semânticos da identidade **Gold Carbon Glass** (cores hexadecimais, canais RGB, tipografia, sombras, opacidades, superfícies base, bordas base, gradientes, parâmetros base de Liquid Glass e referências de paleta do Carbono), gerenciar a alternância global `light` / `dark` e expor esses tokens no DOM sob a forma de **CSS Custom Properties canônicas**.
- **Restrições absolutas:**
  1. **Nenhum outro arquivo de produção** fora de `src/theme/theme-config.ts` está autorizado a declarar cores hexadecimais `#RRGGBB` de tema (salvo exceções estritamente documentadas de bootstrap pré-CSS em `index.html`, `GlobalErrorBoundary`, compatibilidade transitória em `color-presets.ts`, SVGs de marcas externas em `icon-sets.ts` e simulação física de papel branco ABNT em `abnt-document/*` / `CessaoPosseContent.tsx`).
  2. Nenhum componente pode calcular transparência com `rgba(R, G, B, A)` numérico fixo para cores do tema; deve obrigatoriamente consumir os canais RGB `rgba(var(--palette-*-*Channel) / <alpha>)`.

---

## 2. Estrutura Atual vs Arquitetura de Destino (Independência do MUI)

| Aspecto | Estado Atual Comprovado (`CONFIRMADO NO CÓDIGO`) | Estado de Destino Homologável (Pós-Migração) |
|---|---|---|
| **Declaração SSOT** | `src/theme/theme-config.ts` (`themeConfig`) — **já independente de runtime MUI** (importa apenas o tipo `CommonColors`). | **Preservado integralmente** como SSOT central (removendo até o `import type` de `@mui/material/styles`). |
| **Derivação de Canais RGB** | `src/theme/core/palette.ts` usa `createPaletteChannel` de `minimal-shared/utils` (`"#F0B90B"` $\to$ `"240 185 11"`). | Função pura nativa `toRgbChannel(hex)` (3 linhas de TypeScript puro, zero dependências externas) mantendo o formato idêntico `"R G B"`. |
| **Injeção de CSS Variables no DOM** | **Acoplada ao MUI:** feita por `createMuiTheme` + `<ThemeVarsProvider>` (`--palette-*`, `--surfaces-*`, `--borders-*`, `--gradients-*`, `--liquidGlass-*`, `--shadows-*`, `--customShadows-*`) e por `MuiCssBaseline` (`--font-*` em `:root`). | **Gerador Nativo Soberano (`ThemeStyleSheetInjector` / CSS estático gerado):** emite folha `<style id="devos-theme-vars">` com `:root, [data-color-scheme="light"] { ... }` e `[data-color-scheme="dark"] { ... }` **antes e independentemente do MUI**! |
| **Estratégia de Coexistência (Strangler Fig)** | Remover `ThemeProvider` hoje quebraria 100% da UI (inclusive `PdfViewerLayout.tsx:330` quando sem `theme.vars`). | **Dupla Alimentação Sincronizada:** 1º construir o injetor nativo de CSS Variables a partir de `themeConfig`; 2º manter `ThemeVarsProvider` ativo apenas para alimentar `theme.vars` dos componentes MUI restantes; 3º desligar `ThemeVarsProvider` somente na Etapa G quando restarem `0` consumidores de `useTheme`/`sx`. |

---

## 3. Dicionário Canônico Completo de CSS Variables (`DEC-05`)

> **Regra de Contrato:** Apenas os nomes abaixo existem no runtime atual e constituem a **Referência Oficial de Compatibilidade**. Nomes inexistentes citados em rascunhos anteriores (`--surfaces-card`, `--surfaces-tooltip`, `--gradients-goldBullion`, `--gradients-goldRadial`, `--palette-text-inverse`) são **PROIBIDOS**.

### 3.1. Superfícies (`--surfaces-*`), Bordas (`--borders-*`), Gradientes (`--gradients-*`) e Liquid Glass (`--liquidGlass-*`)

| Variável CSS Oficial | Origem no Código | Valor / Natureza (`light` vs `dark`) | Consumidores Atuais em `src/` | Conflitos Documentais Resolvidos |
|---|---|---|---|---|
| `--surfaces-primary` | `theme-config.ts` L254/265 $\to$ `palette.ts` | `#FFFFFF` (Light) \| `#1E2329` (Dark) | `error-boundary.tsx` + `theme.vars.surfaces.primary` (MUI) | Substitui o nome inexistente `--surfaces-card`! |
| `--surfaces-secondary` | `theme-config.ts` L255/266 $\to$ `palette.ts` | `#F5F7FA` (Light) \| `#151A21` (Dark) | Disponível via CSS e `theme.vars` | Nenhum |
| `--surfaces-elevated` | `theme-config.ts` L256/267 $\to$ `palette.ts` | `#FFFFFF` (Light) \| `#2B3139` (Dark) | Disponível via CSS e `theme.vars` | Substitui `--surfaces-tooltip` para caixas elevadas |
| `--surfaces-translucent` | `theme-config.ts` L257/268 $\to$ `palette.ts` | `rgba(255,255,255,0.72)` \| `rgba(30,35,41,0.78)` | `paperStyles`, `TemplateCard` (`theme.vars`) | Nenhum |
| `--surfaces-glass` | `theme-config.ts` L258/269 $\to$ `palette.ts` | `linear-gradient(160deg, ...)` translúcido por esquema | Disponível globalmente | Nenhum |
| `--surfaces-glassHeader` | `theme-config.ts` L260/271 $\to$ `palette.ts` | `linear-gradient(180deg, ...)` especular superior | Disponível globalmente | Nenhum |
| `--surfaces-glassOverlay` | `theme-config.ts` L262/273 $\to$ `palette.ts` | `rgba(255,255,255,0.58)` \| `rgba(30,35,41,0.65)` | `divider-surface-card.tsx` (L89), `profile-post-item.tsx` | Nenhum |
| `--borders-subtle` | `theme-config.ts` L281/288 $\to$ `palette.ts` | `rgba(30,35,41,0.08)` \| `rgba(234,236,239,0.10)` | `divider-surface-card.tsx`, `surface-card-header.tsx` + 15 arq. via `theme.vars` | Nenhum |
| `--borders-institutional` | `theme-config.ts` L282/289 $\to$ `palette.ts` | `rgba(240, 185, 11, 0.34)` (Light & Dark) | `double-slot-card.tsx`, `header-slot-card.tsx`, `open-frame-card.tsx`, `surface-card-header.tsx`, `error-boundary.tsx` | Nenhum |
| `--borders-institutionalStrong` | `theme-config.ts` L283/290 $\to$ `palette.ts` | `rgba(240,185,11,0.64)` \| `rgba(252,213,53,0.68)` | Overrides de inputs/botões focados | Nenhum |
| `--borders-focus` | `theme-config.ts` L284/291 $\to$ `palette.ts` | `rgba(240,185,11,0.80)` \| `rgba(252,213,53,0.85)` | `global.css`, `components/index.ts` (`*:focus-visible`), `upload/default/styles.tsx` | Nenhum |
| `--borders-lightHighlight` | `theme-config.ts` L285/292 $\to$ `palette.ts` | `rgba(255,255,255,0.95)` \| `rgba(255,255,255,0.16)` | Chanfros superiores internos | Nenhum |
| `--gradients-primary` | `theme-config.ts` L315/324 $\to$ `palette.ts` | `linear-gradient(180deg, #FFE066 0%, #FCD535 46%, #E8AF06 100%)` | `profile-cover.tsx`, `MuiButton` Gold Bullion | **Substitui o nome inexistente `--gradients-goldBullion`!** |
| `--gradients-primaryHover` | `theme-config.ts` L316/325 $\to$ `palette.ts` | `linear-gradient(180deg, #FFE98A 0%, #FDE047 48%, #F0B90B 100%)` | Hover de `MuiButton` primário | Nenhum |
| `--gradients-surfaceHeader` | `theme-config.ts` L317/326 $\to$ `palette.ts` | `linear-gradient(180deg, ...)` reativo Light/Dark | `surface-card-header.tsx` (L56) | Nenhum |
| `--gradients-carbonCapsule` | `theme-config.ts` L318/328 $\to$ `palette.ts` | `linear-gradient(145deg, #161A22 0%, #262C36 100%)` | `surface-card-header.tsx` (L76) | Nenhum |
| `--gradients-goldAccentLine` | `theme-config.ts` L320/329 $\to$ `palette.ts` | Filete horizontal dourado `90deg` | Filetes decorativos institucionais | Nenhum |
| `--liquidGlass-blur` | `theme-config.ts` L337 $\to$ `palette.ts` | `blur(0.6px) saturate(145%) contrast(104%)` | `global.css`, `liquid-glass.ts`, `background.ts`, `paperStyles` | Nenhum |
| `--liquidGlass-background` | `theme-config.ts` L343/367 $\to$ `palette.ts` | Lâmina translúcida `180deg` Light/Dark | `global.css`, `liquid-glass.ts`, `background.ts` | Nenhum |
| `--liquidGlass-boxShadow` | `theme-config.ts` L345/369 $\to$ `palette.ts` | 6 sombras internas/externas combinadas | `global.css`, `liquid-glass.ts`, `background.ts` | Nenhum |
| `--liquidGlass-rimBackground` | `theme-config.ts` L353/377 $\to$ `palette.ts` | `conic-gradient(from -75deg ...)` + `linear-gradient` | `global.css` (`::after`), `liquid-glass.ts` | Nenhum |
| `--liquidGlass-rimBoxShadow` | `theme-config.ts` L362/386 $\to$ `palette.ts` | `inset 0 0 0 0.75px ...` | `global.css` (`::after`), `liquid-glass.ts` | Nenhum |
| `--liquidGlass-innerRimBackground` | `theme-config.ts` L363/387 $\to$ `palette.ts` | `linear-gradient(155deg, ...)` | `global.css` (`::before`), `liquid-glass.ts` | Nenhum |

### 3.2. Paleta Semântica, Neutros, Textos, Fundos, Tipografia e Sombras

| Família de Variáveis | Padrão Exato de Nomes no DOM | Origem | Observações de Contrato |
|---|---|---|---|
| **Cores Semânticas (6 grupos)** | `--palette-{primary\|secondary\|info\|success\|warning\|error}-{lighter\|light\|main\|dark\|darker\|contrastText}` + respectivos `*Channel` (`lighterChannel`, `lightChannel`, `mainChannel`, `darkChannel`, `darkerChannel`, `contrastTextChannel`) | `theme-config.ts` L156–203 $\to$ `core/palette.ts` | Canais no formato espaço-separado `"R G B"`. Usar sempre `rgba(var(--palette-primary-mainChannel) / 0.14)`. |
| **Comuns e Escala Cinza Obsidian** | `--palette-common-{black\|white}` (+ `*Channel`)<br>`--palette-grey-{50\|100\|200\|300\|400\|500\|600\|700\|800\|900}` (+ `*Channel`) | `theme-config.ts` L204–219 | `grey-900 = #0B0E11`, `grey-800 = #1E2329`, `grey-700 = #2B3139`, `grey-200 = #EAECEF`. |
| **Texto Reativo por Esquema** | `--palette-text-{primary\|secondary\|disabled}` (+ `*Channel`) | `theme-config.ts` L220–230 | Light: `#1E2329` / `#5E6673` / `#929AA5`. Dark: `#EAECEF` / `#848E9C` / `#5E6673`. |
| **Background Reativo por Esquema** | `--palette-background-{paper\|default\|subtle\|neutral\|elevated}` (+ `*Channel`) | `theme-config.ts` L232–247 | Light `default`: `#E9EDF3`; Dark `default`: `#0B0E11`. |
| **Tipografia (`--font-*`)** | `--font-primary` (`Public Sans Variable`), `--font-secondary` (`Barlow`), `--font-display` (`Orbitron`), `--font-orbitron` (`Orbitron`), `--font-monospace` (`Liberation Mono, ...`) | `core/typography.ts` $\to$ `MuiCssBaseline` (`:root`) | **Atenção:** `--font-mono` não existe; o nome oficial é `--font-monospace`. Na futura independência do MUI, essas 5 variáveis DEVEM migrar para `:root` em `src/global.css` ou no `ThemeStyleSheetInjector`. |
| **Sombras Institucionais** | `--shadows-0`..`--shadows-24` e `--customShadows-{z1\|z4\|z8\|z12\|z16\|z20\|z24\|card\|dialog\|dropdown\|primary\|secondary\|info\|success\|warning\|error}` | `core/shadows.ts` e `core/custom-shadows.ts` | Baseadas em `grey-500Channel` (Light) e `common-blackChannel` (Dark). |

---

## 4. Contrato de Alternância Light/Dark, Motion, Acessibilidade e Impressão

1. **Mecanismo Global de Alternância Light/Dark:**
   - Governado pelo atributo **`data-color-scheme="light" | "dark"`** no elemento `<html>` (`document.documentElement`), sincronizado com `document.documentElement.style.colorScheme` e persistido em `localStorage['devos-settings-v1']` (`src/shared/components/settings/index.ts`).
   - **Proibição de Condicionais React de Tema em Componentes Nativos:** Componentes nativos **não** devem ler `isDark` via JS para trocar cores de texto/borda/superfície; devem referenciar CSS Variables que mutam automaticamente sob `html[data-color-scheme]`.
   - **Prevenção de FOUC no Boot Desktop (Tauri CSP):** Como a CSP nos 3 `tauri*.conf.json` impõe `script-src 'self'` (bloqueando `<script>` inline sem hash), o pré-boot síncrono em `index.html` deverá carregar um script local dedicado (`<script src="/theme-init.js"></script>` síncrono antes do `<body>`) na fase autorizada de implementação.
2. **Tokens de Motion e `prefers-reduced-motion`:**
   - Curva padrão institucional: `--motion-ease-standard: cubic-bezier(0.4, 0, 0.2, 1)`; durações: `--motion-fast: 120ms`, `--motion-base: 180ms`, `--motion-enter: 280ms`.
   - Sob `@media (prefers-reduced-motion: reduce)`, animações contínuas/decorativas (`pulse`, `harmonicOut`, rotações 3D e WebGL) DEVEM ser pausadas ou desativadas, e transições reduzidas a estado instantâneo.
3. **Requisitos Mínimos de Contraste (WCAG 2.2 AA):**
   - Texto normal ($< 18\text{pt}$ regular ou $< 14\text{pt}$ bold): mínimo **`4.5:1`**.
   - Texto grande e ícones informativos / bordas de controles ativos: mínimo **`3.0:1`**.
   - Indicador de foco (`:focus-visible`): anel visível em ambos os temas; quando aplicado sobre botão primário dourado (`--gradients-primary`), deve incluir halo interno/externo escuro (`box-shadow: 0 0 0 2px var(--palette-common-black), 0 0 0 4px var(--borders-focus)`) para não se fundir ao fundo dourado.
4. **Invariante Global de Impressão (`@media print`):**
   - A raiz da página força fundo branco (`rgb(255 255 255)`) e texto preto (`rgb(0 0 0)`), ocultando elementos `.no-print`, enquanto documentos jurídicos paginados (`A4Page` / Typst) preservam diagramação ABNT exata em centímetros.

---

## 5. Baseline Homologado V1.0 — Paleta Cromática Nativa e Sistema Tipográfico (`Decisões 1-A a 15-A`)

Em `2026-12-03`, a **Especificação V1.0 de Paleta e Tipografia Nativas** foi formalmente fechada como referência imutável para os próximos trabalhos no Theme System (sem alteração imediata nos arquivos de produção até autorização da Etapa A):

1. **Ouro Institucional (`palette.primary` — Imutável):** `lighter: #FFF8D6`, `light: #FCD535`, `main: #F0B90B`, `dark: #C99400`, `darker: #7A5900`, `contrastText: #1E2329` (`8.77:1` AAA).
2. **Atenção e Alertas (`palette.warning` — Escala Âmbar Independente Homologada `DEC-02`):** `lighter: #FEF3C7`, `light: #FBBF24`, `main: #F59E0B`, `dark: #92400E` (`7.09:1` AAA em `#FFFFFF` / `6.03:1` AA em `#E9EDF3`), `darker: #5C2808`, `contrastText: #0B0E11` (`9.01:1` AAA).
   - **Regra Semântica Inviolável:** **Ouro (`primary`) representa identidade institucional; Âmbar (`warning`) representa atenção e alerta.** Elementos decorativos institucionais (como filetes de cards ou callouts biográficos) são proibidos de utilizar tokens `warning`.
3. **Demais Escalas Semânticas (Preservadas em 6 dígitos `#RRGGBB`):** `secondary` (`#8E33FF`), `info` (`#00B8D9`), `success` (`#0ECB81`) e `error` (`#F6465D`).
4. **Rampa Obsidian, Fundos e Textos Light/Dark (Preservados Integralmente):** `common.black` (`#000000`), `common.white` (`#FFFFFF`), `grey.50..900` (`#FAFAFA`..`#0B0E11`), `background.light` (`#E9EDF3` / `#FFFFFF` / `#F5F7FA`), `background.dark` (`#0B0E11` / `#1E2329` / `#151A21` / `#2B3139`) e pares `palette.text.{light,dark}`.
5. **Sistema Tipográfico Local e Offline (4 Famílias Homologadas):**
   - `--font-primary`: `Public Sans Variable` (textos gerais, corpo, formulários, botões, menus).
   - `--font-secondary`: `Barlow` pesos `400..800` (títulos secundários, cabeçalhos de seção, destaques).
   - `--font-display` / `--font-orbitron`: `Orbitron` pesos `400..900` (identidade tecnológica, impacto, splash, indicadores Web3/DePIN).
   - `--font-monospace`: `Liberation Mono` Regular/Bold (hashes, chaves, endereços, portas e métricas com `font-variant-numeric: tabular-nums` — o nome `--font-mono` é proibido).
   - **Distribuição:** 100% local e offline (`@fontsource` empacotado + `public/fonts/`), preservando as escalas atuais e migrando os breakpoints dependentes de `createTheme()` do MUI para media queries CSS nativas na **Etapa B**.



---

# PARTE IV — CONTRATO 02: GEOMETRY ENGINE

> *Arquivo modular correspondente: `CONTRATO_GEOMETRY_ENGINE.md`*

# CONTRATO OFICIAL 02 — GEOMETRY ENGINE (`Geometry Engine`)

**Domínio:** `2. Geometry Engine`
**Decisões Vinculadas:** `DEC-04`, `DEC-05`
**Status:** **ESPECIFICAÇÃO DE CONTRATO OFICIAL (Sem alteração em arquivos de produção nesta fase)**

---

## 1. Identidade, Responsabilidade e Limites

- **Identidade Oficial:** `GeometryEngine` (`Domínio 02`).
- **Responsabilidade exclusiva:** Governar a estrutura espacial, a topologia de encaixe entre camadas, os presets de raios concêntricos, o espaçamento estrutural (`padding`, `gap`), a espessura de borda estrutural, a profundidade máxima de aninhamento e a marcação semântica de zonas (`data-zone`) de todos os containers e cartões do DevOS.
- **Restrições absolutas (O que o `Geometry Engine` NÃO pode fazer):**
  1. **Não define cores, gradientes, texturas de carbono, blur ou opacidade** (responsabilidade de `Surface System` e `Material & Texture Engine`).
  2. **Não define semântica HTML interativa, ARIA ou eventos de teclado** (responsabilidade de `Native Component System`).
  3. **É terminantemente proibido** utilizar `inherit` dentro de expressões matemáticas CSS (`calc(inherit - ...)` é CSS inválido e falha silenciosamente no navegador). Todo cálculo concêntrico deve operar exclusivamente sobre **CSS Custom Properties numéricas explícitas com unidade (`px`)**.
  4. **É proibido** declarar raios arbitrários avulsos fora da Tabela Oficial de Presets (`A`–`E`), da Composição de Chassi Triplo (`TripleChassisSpec`) ou de `pill` (`9999px` para badges/cápsulas).

---

## 2. Estado Atual Comprovado vs Contrato de Destino

| Aspecto | Estado Atual Comprovado (`CONFIRMADO NO CÓDIGO`) | Estado de Destino Homologável (`PROPOSTA DE CONTRATO`) |
|---|---|---|
| **Implementações em `src/shared/components/cards/`** | 4 componentes (`DoubleSlotCard`, `HeaderSlotCard`, `OpenFrameCard`, `DividerSurfaceCard`) com `data-card-frame-id="01".."04"` e `data-card-frame-variant`, porém com geometria inline (`style={{ borderRadius: 20, padding: 10 }}`). | Os 4 contratos topológicos são preservados (100% compatíveis com `data-card-frame-id`), migrando o cálculo geométrico para classes CSS e Custom Properties numéricas do `Geometry Engine`. |
| **Fragmentação de `borderRadius` no Repositório** | Auditoria identificou **17 valores distintos** espalhados em `src/` e **12 implementações paralelas de Cards** (`SurfaceCard`, `TemplateCard`, `CyberCard`, `ProtocolCard`, etc.). | Convergência obrigatória para os **5 Presets Oficiais (`A`–`E`)** ou **`TripleChassisSpec`**. |
| **Identificação de Zonas (`data-zone`)** | **`0` ocorrências** em `src/`. Documentos divergiam entre `outer-shell`/`header-slot` (`src/theme/README.md`) e `root`/`header`/`callout` (`padrao-componentes-nativos-devos.md`). | Vocabulário único e fechado de **7 valores** no atributo `data-zone`: `root`, `inlay`, `header`, `divider`, `callout`, `body`, `footer`. |
| **Precisão Concêntrica nos Slots** | `DoubleSlotCard` (`double-slot-card.tsx` L47, L76) usa `outer: 20px`, `padding: 10px`, `border: 1px` e `inner: 10px` hardcoded (desvio óptico de `1px` nos cantos quando há borda de `1px`). | Matemática concêntrica exata via `calc()`: `max(0px, calc(var(--card-outer-radius) - var(--card-outer-padding) - var(--card-outer-border)))` (`20px - 10px - 1px = 9px`; sem borda: `10px`). |

---

## 3. Vocabulário Oficial e Fechado de Zonas (`data-zone` — `DEC-04`)

Todo container estruturado do DevOS deve identificar suas regiões anatômicas exclusivamente com o atributo `data-zone`, restrito aos **7 identificadores canônicos** abaixo:

| Identificador `data-zone` | Papel Estrutural | Obrigatório? | Regras de Composição e Posicionamento | Equivalente Anterior Substituído |
|---|---|---|---|---|
| `root` | Casca estrutural externa (chassi principal do componente) | **Sim** (em todo container/card) | Define `--card-outer-radius`, `--card-outer-padding` e `--card-outer-border`. Recebe também `data-component` e, nos cards, preserva `data-card-frame-id`. | `outer-shell` |
| `inlay` | Moldura intermediária rebaixada (exclusiva da composição `TripleChassisSpec`) | Opcional | Filha imediata de `root`. Calcula seu próprio raio a partir de `root` e expõe `--inlay-padding` e `--inlay-border` para os slots internos. | `inlay-frame` |
| `header` | Região ou slot superior de identificação (título, subtítulo, ícone, badge ou ações) | Opcional | Pode ser um **Slot Perimetral** (com caixa própria concêntrica encaixada nas quinas superiores) ou **Header Aberto** (direto sobre a superfície da casca/inlay). | `header-slot` |
| `divider` | Separador estrutural horizontal entre `header` e `body` ou entre `body` e `footer` | Opcional | Altura de `1px`, largura `100%`, sem margem lateral invasiva sobre a borda da casca. Nunca contém filhos interativos. | — |
| `callout` | Destaque contextual interno (citação, aviso institucional, resumo em relevo ou ilha de metadados) | Opcional | Sempre contido dentro de `body` (ou entre `header` e `body` em frame aberto). Atua como **Ilha Interna Destacada** (não colada às quinas da casca). | — |
| `body` | Região principal de conteúdo ou slot central/inferior de dados | **Sim** (em todo card de conteúdo) | Pode ser um **Slot Perimetral** concêntrico ou **Corpo Aberto** sobre a superfície de `root`/`inlay`. | `body-slot` |
| `footer` | Região ou slot inferior de ações secundárias, telemetria ou metadados de rodapé | Opcional | Se encaixado nas quinas inferiores da casca, obedece à fórmula concêntrica perimetral; se separado por `divider`, compartilha o fundo da casca e arredonda apenas pelo `overflow: hidden` ou raio inferior concêntrico. | `footer-slot` |

> **Proibição de Invenção:** É proibido criar valores ad-hoc como `data-zone="content"`, `data-zone="top"`, `data-zone="wrapper"` ou `data-zone="inner"`. Sub-elementos internos específicos de domínio (ex.: lista de campos chave-valor) residem dentro de `data-zone="body"` sem corromper o vocabulário estrutural.

---

## 4. As 4 Topologias Oficiais de Geometria de Card

As quatro arquiteturas já presentes em `src/shared/components/cards/` são consolidadas como as **4 Topologias Canônicas de Card** do `Geometry Engine`:

### 4.1. `double-slot` (`data-card-frame-id="01"`)
- **Anatomia:** Casca externa (`root`) abrigando dois (ou três, quando há `footer`) **Slots Perimetrais independentes** (`header` e `body`), separados por um `gap` estrutural onde o material da casca (`root`) permanece visível como filete físico entre os slots.
- **Referência no código atual:** `src/shared/components/cards/double-slot-card.tsx`.
- **Casos de uso:** Cards de métricas principais de Dashboard, painéis executivos do Cockpit, cofres (`Wallets`) e status de nós com forte separação visual entre cabeçalho e área de dados.

```text
+--------------------------------------------------+ <-- data-zone="root" (R_out = 20px, padding = 10px)
|  +--------------------------------------------+  |
|  | data-zone="header" (Slot Perimetral)       |  | <-- R_in = 20 - 10 - B_root (10px ou 9px)
|  +--------------------------------------------+  |
|  ================== gap: 8px ==================  | <-- Material de "root" visível no vão
|  +--------------------------------------------+  |
|  | data-zone="body"   (Slot Perimetral)       |  | <-- R_in = 20 - 10 - B_root (10px ou 9px)
|  |                                            |  |
|  +--------------------------------------------+  |
+--------------------------------------------------+
```

### 4.2. `header-slot` (`data-card-frame-id="02"`)
- **Anatomia:** Apenas o `header` é um **Slot Perimetral** encapsulado no topo; o `body` repousa diretamente sobre a superfície interna de `root` (sem segunda caixa), maximizando a área útil de leitura.
- **Referência no código atual:** `src/shared/components/cards/header-slot-card.tsx`.
- **Casos de uso:** Cards informativos, listagens de propriedades (`profile-about.tsx`, `profile-social-info.tsx`), formulários compactos e painéis laterais.

```text
+--------------------------------------------------+ <-- data-zone="root" (R_out = 20px, padding = 10px)
|  +--------------------------------------------+  |
|  | data-zone="header" (Slot Perimetral)       |  | <-- R_in = 20 - 10 - B_root (10px ou 9px)
|  +--------------------------------------------+  |
|                                                  |
|    data-zone="body" (Aberto sobre "root")        | <-- Padding lateral adicional de leitura (+6px)
|    Sem caixa perimetral própria                  |
+--------------------------------------------------+
```

### 4.3. `open-frame` (`data-card-frame-id="03"`)
- **Anatomia:** Nem `header` nem `body` possuem slot perimetral colado às quinas; ambos respiram sobre a superfície contínua de `root` (`padding: 16px`). Sub-blocos internos dentro de `body` (como caixas de indicadores ou `callout`) atuam como **Ilhas Internas Destacadas**.
- **Referência no código atual:** `src/shared/components/cards/open-frame-card.tsx`.
- **Casos de uso:** Cards de visão rápida, grades de KPIs compactos, cards de redes/conexões e estados vazios.

```text
+--------------------------------------------------+ <-- data-zone="root" (Preset C: R_out = 20px, p = 16px)
|  data-zone="header" (Aberto, sem slot próprio)   |
|                                                  |
|  data-zone="body"                                |
|  +--------------------+  +--------------------+  |
|  | Ilha Interna 12px  |  | Ilha Interna 12px  |  | <-- Destacadas das quinas externas (Preset E: 12px)
|  +--------------------+  +--------------------+  |
+--------------------------------------------------+
```

### 4.4. `divider-surface` (`data-card-frame-id="04"`)
- **Anatomia:** Superfície unificada (`root`, `padding: 16px`) dividida horizontalmente por `data-zone="divider"` (`1px solid var(--surface-border)`), podendo conter `data-zone="callout"` (com filete lateral semântico de `3px`) e `data-zone="footer"`.
- **Referência no código atual:** `src/shared/components/cards/divider-surface-card.tsx`.
- **Casos de uso:** Cards editoriais, biografias/perfis, resumos contratuais, logs estruturados e cards densos em formulários administrativos.

```text
+--------------------------------------------------+ <-- data-zone="root" (Preset C: R_out = 20px, p = 16px)
|  data-zone="header" (Aberto)                     |
|  ----------------------------------------------  | <-- data-zone="divider" (1px)
|  data-zone="body"                                |
|  +--------------------------------------------+  |
|  || data-zone="callout" (Ilha Interna 12px)   |  | <-- Borda esquerda institucional/semântica (3px)
|  +--------------------------------------------+  |
|  ----------------------------------------------  | <-- data-zone="divider" (1px opcional)
|  data-zone="footer"                              |
+--------------------------------------------------+
```

---

## 5. Matemática de Concentricidade e Presets Oficiais `A`–`E` (`DEC-04`)

### 5.1. Fórmula Canônica por CSS Custom Properties Numéricas

Todo encaixe perimetral de salto simples (`root -> slot`) obedece à equação geométrica:

$$R_{\text{inner}} = \max(0\text{px},\; R_{\text{outer}} - P_{\text{outer}} - B_{\text{outer}})$$

Onde todas as variáveis CSS são declaradas com **unidades numéricas explícitas (`px`)**:

```css
/* Escopo canônico no elemento [data-zone="root"] */
[data-zone="root"] {
  --card-outer-radius: 20px;
  --card-outer-padding: 10px;
  --card-outer-border: 1px;
  --card-slot-gap: 8px;

  /* Derivação determinística (NUNCA usar inherit dentro de calc!) */
  --card-inner-radius: max(
    0px,
    calc(var(--card-outer-radius) - var(--card-outer-padding) - var(--card-outer-border))
  );

  border-radius: var(--card-outer-radius);
  padding: var(--card-outer-padding);
}

/* Qualquer Slot Perimetral filho imediato consome --card-inner-radius */
[data-zone="root"] > [data-slot-perimeter="true"] {
  border-radius: var(--card-inner-radius);
}
```

### 5.2. Tabela Oficial dos Presets de Salto Único (`A` a `E`)

| Preset | Escala / Aplicação Típica | `--card-outer-radius` ($R_{\text{out}}$) | `--card-outer-padding` ($P_{\text{out}}$) | `--card-outer-border` ($B_{\text{out}}$) | `--card-inner-radius` Perimetral ($B=0\text{px}$ / $B=1\text{px}$) | Regra para Ilhas Internas Destacadas (`callout`, sub-boxes) |
|---|---|---:|---:|---:|---:|---|
| **Preset A** | Hero Containers, Modais Grandes, Painéis Master | `24px` | `12px` | `0px` ou `1px` | **`12px` / `11px`** | `12px` (Preset E) |
| **Preset B** | **Padrão Oficial de Cards Slotados** (`double-slot`, `header-slot`) | `20px` | `10px` | `0px` ou `1px` | **`10px` / `9px`** | `8px` |
| **Preset C** | **Padrão Oficial de Cards Abertos** (`open-frame`, `divider-surface`) | `20px` | `16px` | `0px` ou `1px` | **`4px` / `3px`** *(apenas se houver slot colado às quinas)* | **`12px` (Preset E)** *(quando o bloco é ilha interna afastada das quinas)* |
| **Preset D** | Sub-cards, Popovers, Drawers Compactos, Painéis Secundários | `16px` | `8px` | `0px` ou `1px` | **`8px` / `7px`** | `6px` |
| **Preset E** | Micro-cards, Callouts, Field-boxes, Toasts, Alertas, Inputs Grandes | `12px` | `6px` | `0px` ou `1px` | **`6px` / `5px`** | `4px` |

### 5.3. Resolução Formal do `Preset C` (`20px / padding 16px`)

A auditoria (`DEC-04`) identificou por que a tabela original deixava o raio interno do `Preset C` ambíguo:
1. **Regra Perimetral Estrita (`data-slot-perimeter="true"`):** Se um container `Preset C` (`20px`, `padding: 16px`) contiver um slot encostado diretamente no perímetro das quinas internas, o centro de curvatura exige matematicamente $20 - 16 = \mathbf{4\text{px}}$ (`3px` com borda externa de `1px`). Usar `12px` encostado num canto com `padding: 16px` cria "orelhas" ópticas desencontradas e **é proibido**.
2. **Regra de Ilha Interna Destacada (`data-slot-perimeter="false"` / `data-zone="callout"`):** Em `OpenFrameCard` e `DividerSurfaceCard`, o `header` é aberto no topo, de modo que os blocos internos em `body` (`callout` ou caixas de campos) **não tocam os cantos curvos superiores/inferiores de `20px`** — estão cercados por elementos retangulares planos (`header`, `divider` ou `gap`). Portanto, não são arcos concêntricos da casca e utilizam legitimamente o **`Preset E` (`12px`)**.

---

## 6. Contrato Separado: Composição de Chassi Triplo (`TripleChassisSpec`)

> **Regra de Não-Confusão (`DEC-04`):** A progressão **`24px -> 16px -> 10px`** **NÃO** é um preset simples `A`–`E`; é uma topologia hierárquica de **3 camadas concêntricas** (`root -> inlay -> slot`), utilizada em componentes de alta engenharia visual (painéis de comando físico, cofres principais ou mostruários de chassi composto).

```text
+--------------------------------------------------------+ <-- Nivel 0: data-zone="root"
|  R_root = 24px | P_root = 8px | B_root = 0px           |
|  +--------------------------------------------------+  | <-- Nivel 1: data-zone="inlay"
|  | R_inlay = 24 - 8 - 0 = 16px                      |  |     (Moldura intermediaria rebaixada)
|  | P_inlay = 5px | B_inlay = 1px | gap = 5px        |  |
|  |  +--------------------------------------------+  |  | <-- Nivel 2: data-zone="header" (Slot)
|  |  | R_slot = 16 - 5 - 1 = 10px                 |  |  |
|  |  +--------------------------------------------+  |  |
|  |  +--------------------------------------------+  |  | <-- Nivel 2: data-zone="body"   (Slot)
|  |  | R_slot = 16 - 5 - 1 = 10px                 |  |  |
|  |  +--------------------------------------------+  |  |
|  +--------------------------------------------------+  |
+--------------------------------------------------------+
```

**Variáveis CSS exclusivas do `TripleChassisSpec`:**
- Nível 0 (`root`): `--chassis-root-radius: 24px; --chassis-root-padding: 8px; --chassis-root-border: 0px;`
- Nível 1 (`inlay`): `--chassis-inlay-radius: max(0px, calc(var(--chassis-root-radius) - var(--chassis-root-padding) - var(--chassis-root-border)));` (`16px`), `--chassis-inlay-padding: 5px; --chassis-inlay-border: 1px; --chassis-slot-gap: 5px;`
- Nível 2 (`header` / `body` / `footer` slots): `--chassis-slot-radius: max(0px, calc(var(--chassis-inlay-radius) - var(--chassis-inlay-padding) - var(--chassis-inlay-border)));` (`10px`).

---

## 7. Regras de Profundidade Máxima, Dividers, Callouts e Overflow

1. **Profundidade Máxima de Slots = `2` níveis abaixo de `root`:**
   - Em Presets `A`–`E`: `root` (Nível 0) $\to$ `slot` (`header`/`body`/`footer`, Nível 1) $\to$ opcionalmente uma `Ilha Interna / Callout` (Nível 2).
   - Em `TripleChassisSpec`: `root` (Nível 0) $\to$ `inlay` (Nível 1) $\to$ `slot` (Nível 2).
   - **Proibição absoluta:** É proibido aninhar um Card completo com chassi/slots dentro do `body` de outro Card slotado (Nível 3+), evitando claustrofobia visual, raios negativos e degradação de composição GPU. Para agrupar dados dentro de um `body`, utilizar `divider`, `callout` ou grades de campos planos.
2. **Contrato de `data-zone="divider"`:**
   - Espessura fixa de `1px`, cor governada por `var(--surface-border, var(--borders-subtle))` (ou `--gradients-goldAccentLine` quando explicitamente institucional), `margin-block: 12px` (compacto) ou `16px` (padrão).
3. **Contrato de `data-zone="callout"`:**
   - Raio interno `12px` (`Preset E`) ou `8px` em cards compactos (`Preset D`), `padding: 12px 14px`, filete de acento lateral esquerdo opcional (`border-inline-start: 3px solid var(--callout-accent, var(--palette-primary-main))`).
   - **Atenção Semântica (`DEC-02`):** Callouts informativos/biográficos institucionais devem usar `--palette-primary-main` (Ouro Institucional) no filete esquerdo, reservando `--palette-warning-main` exclusivamente para avisos reais de atenção/risco!
4. **Recorte de Quinas (`overflow`):**
   - `root` e slots com texturas ou pseudo-elementos devem aplicar `position: relative; overflow: hidden;` (exceto quando o container precisar exibir badges flutuantes externos ou tooltips não-portalizados, caso em que a textura/borda deve residir numa camada absoluta interna com `border-radius: inherit`).



---

# PARTE V — CONTRATO 03: SURFACE SYSTEM

> *Arquivo modular correspondente: `CONTRATO_SURFACE_SYSTEM.md`*

# CONTRATO OFICIAL 03 — SURFACE SYSTEM (`Surface System`)

**Domínio:** `3. Surface System`
**Decisões Vinculadas:** `DEC-02`, `DEC-05`, `DEC-07`
**Status:** **ESPECIFICAÇÃO DE CONTRATO OFICIAL (Sem alteração em arquivos de produção nesta fase)**

---

## 1. Identidade, Responsabilidade e Separação Conceitual

- **Identidade Oficial:** `SurfaceSystem` (`Domínio 03`).
- **Responsabilidade exclusiva:** Definir o **contrato semântico de ocupação visual de cada zona**, garantindo que qualquer conteúdo renderizado sobre uma superfície receba automaticamente cores legíveis de primeiro plano (`foreground`), texto secundário (`muted-foreground`), borda local (`border`), sombra (`shadow`), comportamento Light/Dark, fallback de transparência reduzida e reset determinístico em impressão (`@media print`).
- **Distinção Arquitetural Obrigatória (Por que Superfície $\neq$ Geometria $\neq$ Material):**
  - **Geometria (`Domínio 02`):** Define *forma, encaixe, raios e zonas* (`double-slot`, `Preset B`, `data-zone="header"`).
  - **Material & Textura (`Domínio 04`):** Define o *acabamento físico renderizado* (trama SVG `twill-2x2`, refração `Liquid Glass`, anodização `Hardware Finish`).
  - **Superfície (`Domínio 03`):** Define o *ambiente óptico-semântico resultante para quem habita aquela zona* — qual é a polaridade luminosa real do fundo efetivo sob o texto e quais variáveis locais governam a leitura e o contraste.

---

## 2. Diagnóstico do Problema Real no Código Atual (`DEC-07`)

1. **Acoplamento Indevido Casca-Conteúdo (`CONFIRMADO NO CÓDIGO`):**
   - Em `src/shared/components/cards/double-slot-card.tsx` (L74–79), quando `surfaceScheme === 'carbon-frame'`, os slots `header` e `body` recebem `className="devos-liquid-glass"` **e ao mesmo tempo** `style={{ color: 'var(--palette-common-white)' }}` inline.
   - Em `header-slot-card.tsx` (L68) e `open-frame-card.tsx` (L74), `color: 'var(--palette-common-white)'` também é injetado inline via atributo `style`.
   - Em `surface-card-header.tsx` (L107), o subtítulo tenta compensar a ausência de token secundário local usando `opacity: 0.88` sobre a cor herdada.
2. **Bug Crítico de Impressão Branco-no-Branco (`CONFIRMADO NO CÓDIGO`):**
   - Em `src/global.css` (L160–168), a regra `@media print` força `.devos-native-card, .devos-liquid-glass { background-color: rgb(255 255 255) !important; background-image: none !important; }`, mas **não redefine `color`**. Como os cards possuem `style={{ color: 'var(--palette-common-white)' }}` inline, o texto permanece branco `#FFFFFF` sobre fundo branco `#FFFFFF` na folha impressa!
3. **Inexistência de `--palette-text-inverse` (`CONFIRMADO NO CÓDIGO`):**
   - O token `--palette-text-inverse` citado em rascunhos anteriores **não existe** em `src/theme/theme-config.ts`. Os tokens reais existentes e aprovados pela `DEC-05` são `--palette-grey-200` (`#EAECEF`, idêntico ao `text.dark.primary`), `--palette-grey-400` (`#848E9C`, idêntico ao `text.dark.secondary`), `--palette-common-white` (`#FFFFFF`), `--palette-text-primary` e `--palette-text-secondary`.

---

## 3. Contrato Canônico de Variáveis Locais de Superfície (`DEC-07`)

Toda classe ou receita de superfície aplicada a uma zona (`[data-zone]`) **DEVE** declarar o conjunto padronizado de **6 CSS Custom Properties locais de superfície**, sempre mapeadas exclusivamente para tokens globais reais do `CONTRATO_THEME_FOUNDATION`:

| Variável Local da Zona | Papel Semântico | Regra de Consumo pelos Componentes Filhos | Fallback Universal Obrigatório |
|---|---|---|---|
| `--surface-bg` | Cor ou camada base de fundo da zona | Aplicada em `background` / `background-color` da própria zona | `var(--surfaces-primary)` |
| `--surface-fg` | Cor primária de títulos, textos principais e ícones ativos naquela zona | `color: var(--surface-fg, var(--palette-text-primary))` | `var(--palette-text-primary)` |
| `--surface-muted-fg` | Cor de subtítulos, legendas, metadados e ícones secundários naquela zona | `color: var(--surface-muted-fg, var(--palette-text-secondary))` | `var(--palette-text-secondary)` |
| `--surface-border` | Cor da borda estrutural ou `divider` interno daquela zona | `border-color: var(--surface-border, var(--borders-subtle))` | `var(--borders-subtle)` |
| `--surface-shadow` | Elevação/sombra projetada ou interna da superfície | `box-shadow: var(--surface-shadow, none)` | `none` |
| `--surface-overlay` | Camada intermediária opcional de matiz/véu sobre texturas | Aplicada em pseudo-elemento ou `background-image` composta | `transparent` |

> **Regra de Ouro da Independência por Zona (`DEC-07`):** Se um Card possui `root` em Carbono Escuro (`surface-carbon-dark`) e um slot `body` com superfície clara institucional (`surface-primary` em Light Mode), o slot `body` **redefine localmente** `--surface-fg: var(--palette-text-primary)` (`#1E2329`), impedindo que o texto claro da casca vaze para dentro do slot claro!

---

## 4. Catálogo Canônico de Superfícies Semânticas e Mapeamento Light/Dark

| Identificador de Superfície | Polaridade Efetiva (Light \| Dark) | `--surface-bg` | `--surface-fg` | `--surface-muted-fg` | `--surface-border` | Contraste Mínimo Garantido (`--surface-fg`) |
|---|---|---|---|---|---|---|
| `surface-canvas` | Clara \| Escura | `var(--palette-background-default)` (`#E9EDF3` \| `#0B0E11`) | `var(--palette-text-primary)` (`#1E2329` \| `#EAECEF`) | `var(--palette-text-secondary)` (`#5E6673` \| `#848E9C`) | `var(--borders-subtle)` | `12.6:1` (Light) \| `16.4:1` (Dark) — **AAA** |
| `surface-primary` | Clara \| Escura | `var(--surfaces-primary)` (`#FFFFFF` \| `#1E2329`) | `var(--palette-text-primary)` (`#1E2329` \| `#EAECEF`) | `var(--palette-text-secondary)` (`#5E6673` \| `#848E9C`) | `var(--borders-subtle)` | `15.8:1` (Light) \| `12.1:1` (Dark) — **AAA** |
| `surface-secondary` | Clara \| Escura | `var(--surfaces-secondary)` (`#F5F7FA` \| `#151A21`) | `var(--palette-text-primary)` | `var(--palette-text-secondary)` | `var(--borders-subtle)` | `14.6:1` (Light) \| `14.5:1` (Dark) — **AAA** |
| `surface-elevated` | Clara \| Escura | `var(--surfaces-elevated)` (`#FFFFFF` \| `#2B3139`) | `var(--palette-text-primary)` | `var(--palette-text-secondary)` | `var(--borders-subtle)` | `15.8:1` (Light) \| `9.7:1` (Dark) — **AAA** |
| `surface-header-gradient` | Clara \| Escura | `var(--gradients-surfaceHeader)` | `var(--palette-text-primary)` | `var(--palette-text-secondary)` | `var(--borders-subtle)` | $\ge 9.5:1$ — **AAA** |
| `surface-carbon-dark` | **Sempre Escura** (Obsidian `#000000`..`#161A22`) | `var(--palette-grey-900)` + Textura SVG Carbono | **`var(--palette-grey-200)` (`#EAECEF`)** | **`var(--palette-grey-400)` (`#848E9C`)** | `var(--borders-institutional)` | **`16.4:1` (`fg`) / `5.8:1` (`muted`)** em ambos os modos! |
| `surface-carbon-capsule` | **Sempre Escura** (`#161A22` $\to$ `#262C36`) | `var(--gradients-carbonCapsule)` | **`var(--palette-grey-200)` (`#EAECEF`)** | **`var(--palette-grey-400)` (`#848E9C`)** | `var(--borders-institutional)` | **`11.2:1` (`fg`) / `4.6:1` (`muted`)** — **AA/AAA** |
| `surface-glass` *(sobre fundo do tema)* | Translúcida Clara \| Translúcida Escura | `var(--liquidGlass-background)` | `var(--palette-text-primary)` | `var(--palette-text-secondary)` | `transparent` (usa rim `::before`/`::after`) | $\ge 7.0:1$ sobre `background.default` — **AAA** |
| `surface-glass-on-dark` *(slot de vidro sobre casca `surface-carbon-dark`)* | **Sempre Escura** (pois o substrato sob o vidro é o carbono escuro da casca!) | `linear-gradient(180deg, rgba(var(--palette-grey-800Channel) / 0.72), rgba(var(--palette-grey-900Channel) / 0.84))` | **`var(--palette-grey-200)` (`#EAECEF`)** | **`var(--palette-grey-400)` (`#848E9C`)** | `var(--borders-institutional)` | **$\ge 11.5:1$ (`fg`) / $\ge 4.8:1$ (`muted`)** mesmo com tema global em Light Mode! |
| `surface-glass-overlay` *(sub-ilha translúcida leve)* | Translúcida Clara \| Translúcida Escura | `var(--surfaces-glassOverlay)` | `var(--palette-text-primary)` | `var(--palette-text-secondary)` | `var(--borders-subtle)` | $\ge 8.5:1$ — **AAA** |
| `surface-abnt-paper` *(Exceção Documental Isolada)* | **Sempre Clara Física** (Folha A4 `#FFFFFF`) | `var(--palette-common-white)` | `#000000` (`rgb(0 0 0)`) | `#333333` | `#000000` | `21:1` (restrita exclusivamente a `abnt-document/*` e visualizadores normativos) |

> **Solução Arquitetural Chave (`surface-glass` vs `surface-glass-on-dark`):**
> Esta distinção resolve definitivamente o paradoxo descoberto na auditoria do `DoubleSlotCard`:
> - Quando um card usa **Liquid Glass puro sobre o canvas da página** (`surface-glass`), em Light Mode o fundo atrás dele é `#E9EDF3` (claro), logo seu texto **deve ser escuro** (`--palette-text-primary` = `#1E2329`).
> - Quando um slot de vidro está **dentro de uma casca `surface-carbon-dark`** (`surface-glass-on-dark`), o substrato atrás do slot é a própria placa preta de carbono (`#000000`/`#0B0E11`), mesmo no Light Mode! Com `surface-glass-on-dark`, o slot usa um véu vítreo fumê controlado e `--surface-fg: var(--palette-grey-200)`, mantendo leitura impecável nos dois temas sem jamais usar `style={{ color: 'white' }}` inline!

---

## 5. Requisitos de Contraste, Transparência, Blur e Fallbacks

1. **Requisitos Mínimos de Contraste (WCAG 2.2 AA):**
   - Texto normal (`< 18px` regular ou `< 14px` bold) e badges/telemetria: **mínimo `4.5:1`** entre `--surface-fg` e a luminância efetiva composta de `--surface-bg` sobre seu substrato.
   - Texto secundário (`--surface-muted-fg`): **mínimo `4.5:1`** para legendas informativas de leitura obrigatória e **mínimo `3.0:1`** apenas para metadados auxiliares não-essenciais ou placeholders.
   - Bordas de componentes interativos, inputs e indicadores de status: **mínimo `3.0:1`** ou reforço por ícone/rótulo textual.
   - **Proibição de `opacity` para hierarquia tipográfica:** Componentes nativos não devem reduzir a opacidade de textos (`opacity: 0.6` / `0.72`) para simular texto secundário sobre superfícies translúcidas, pois a opacidade mistura o glifo com ruídos de textura e derruba o contraste abaixo de `3.0:1`. Devem consumir `var(--surface-muted-fg)`.
2. **Fallback para Transparência Reduzida (`@media (prefers-reduced-transparency: reduce)`):**
   - `surface-glass` e `surface-glass-overlay` convertem automaticamente `--surface-bg` para `var(--surfaces-elevated)` (opaco) e desativam `backdrop-filter: none`.
   - `surface-glass-on-dark` converte `--surface-bg` para `var(--palette-grey-800)` (`#1E2329` opaco), preservando `--surface-fg: var(--palette-grey-200)`.
3. **Fallback para Ausência de `backdrop-filter` (`@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))`):**
   - Eleva a opacidade alfa de `--surface-bg` para $\ge 0.92$ (`rgba(var(--palette-common-whiteChannel) / 0.92)` em Light, `rgba(var(--palette-grey-800Channel) / 0.92)` em Dark) para garantir legibilidade sem desfoque Gaussiano.
4. **Modo de Alto Contraste do Sistema (`@media (forced-colors: active)`):**
   - Todas as superfícies cedem a `Canvas`, `CanvasText`, `GrayText` e `ButtonBorder`, desativando texturas SVG (`background-image: none`) e sombras decorativas.

---

## 6. Comportamento Determinístico de Impressão (`@media print` — Correção Estrutural `DEC-07`)

Em `@media print`, toda superfície do `Surface System` (incluindo `surface-carbon-dark`, `surface-carbon-capsule`, `surface-glass` e `surface-glass-on-dark`) deve obedecer ao **Reset Universal de Superfície para Papel**:

```css
@media print {
  [data-zone],
  [data-surface] {
    --surface-bg: rgb(255 255 255) !important;
    --surface-fg: rgb(0 0 0) !important;
    --surface-muted-fg: rgb(55 65 81) !important;
    --surface-border: rgb(180 186 196) !important;
    --surface-shadow: none !important;
    --surface-overlay: none !important;

    background: var(--surface-bg) !important;
    background-image: none !important;
    color: var(--surface-fg) !important;
    box-shadow: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }

  [data-zone="root"] {
    border: 1px solid var(--surface-border) !important;
    break-inside: avoid;
  }
}
```

**Por que isso resolve 100% do problema de impressão:** Como nenhum componente nativo terá `style={{ color: 'var(--palette-common-white)' }}` inline (consumindo apenas `color: var(--surface-fg)` via CSS), a redefinição das 4 variáveis `--surface-*` sob `@media print` converte instantaneamente qualquer combinação de Carbono + Liquid Glass em um documento preto-no-branco nítido, econômico em tinta e com bordas finas delimitadoras.



---

# PARTE VI — CONTRATO 04: MATERIAL & TEXTURE ENGINE

> *Arquivo modular correspondente: `CONTRATO_MATERIAL_TEXTURE_ENGINE.md`*

# CONTRATO OFICIAL 04 — MATERIAL & TEXTURE ENGINE (`Material & Texture Engine`)

**Domínio:** `4. Material & Texture Engine`
**Decisões Vinculadas:** `DEC-01`, `DEC-05`, `DEC-07`
**Status:** **ESPECIFICAÇÃO DE CONTRATO OFICIAL (Sem alteração em arquivos de produção nesta fase)**

---

## 1. Identidade, Responsabilidade e Limites

- **Identidade Oficial:** `MaterialTextureEngine` (`Domínio 04`).
- **Responsabilidade exclusiva:** Especificar, parametrizar, cachear e fornecer as camadas físicas de acabamento de materiais do DevOS:
  1. **Motor de Fibra de Carbono (`Carbon Fiber Engine`)** — 21 variantes vetoriais paramétricas oficiais.
  2. **Motor de Vidro Líquido (`Liquid Glass Engine`)** — refração translúcida multi-camada com anel especular duplo.
  3. **Acabamentos Físicos de Hardware (`Hardware Finishes`)** — especificações de superfície tátil para teclas, switches e chassis metálicos/poliméricos (preparado para receber o catálogo `3D Keycap Deck`).
  4. **Superfícies Especializadas Isoladas (`Specialized Surfaces`)** — papel documental normativo ABNT.
- **Restrições absolutas:**
  - Materiais **não** decidem raios de borda nem `padding` (consomem `--card-outer-radius` / `--card-inner-radius` / `--glass-radius` vindos do `Geometry Engine`).
  - Materiais **não** forçam `color` inline no DOM (delegam polaridade e contraste ao `Surface System`).

---

## 2. Subdomínio A — Carbon Fiber Engine (`DEC-01`)

### 2.1. Catálogo Canônico Congelado V1 (`21` Identificadores Oficiais)

Conforme deliberado em `DEC-01` e confirmado em código (`src/theme/types.ts` L173–194, `src/theme/core/mixins/background.ts` L286–562) e em teste (`theme-system-phase1.spec.tsx` suíte `G.20`, `42/42` aprovados), os **21 identificadores abaixo são congelados como contrato imutável de compatibilidade**:

| # | Identificador Oficial (`CarbonVariant`) | Família Estrutural | `viewBox` Nativo (`background.ts`) | Geometria SVG Real no Renderer (`background.ts`) | Consumo Atual em Runtime |
|---:|---|---|---|---|---|
| 1 | `twill-2x2` | Trama Clássica Aeroespacial | `0 0 32 32` | Sarja diagonal 2x2 com feixes cilíndricos `kh`/`kv` | **Ativo** (`DoubleSlotCard`, `HeaderSlotCard`, `OpenFrameCard`, `profile-about`, `profile-social-info`) |
| 2 | `plain-1x1` | Trama Clássica Xadrez | `0 0 24 24` | Trama ortogonal 1x1 alternada (urdume/trama simples) | Disponível e testado (`G.20`) |
| 3 | `twill-45-bias` | Trama Clássica em Viés 45° | `0 0 40 40` | Grupo rotacionado `rotate(45 20 20) scale(1.42)` | Disponível e testado (`G.20`) — *inspecionar subpixel no Visual Lab* |
| 4 | `honeycomb-3d` | Colmeia Estrutural | `0 0 48 42` | Malha hexagonal orgânica com chanfro superior iluminado | Disponível e testado (`G.20`) |
| 5 | `hybrid-i-pattern` | Engenharia Híbrida | `0 0 32 32` | Feixes verticais/horizontais em perfil `I` técnico | Disponível e testado (`G.20`) |
| 6 | `gold-weave` | Institucional Gold-Carbon | `0 0 32 32` | Sarja carbono entrelaçada com filamentos dourados (`gold`/`goldLight`/`goldDark`) | Disponível e testado (`G.20`) |
| 7 | `satin-5hs` | Cetim Aeronáutico (5-Harness) | `0 0 30 30` | Flutuação longa 4x1 de toque acetinado contínuo | Disponível e testado (`G.20`) — **Nota:** nunca abreviar para `satin-5h`! |
| 8 | `forged-carbon` | Compósito Forjado | `0 0 80 80` | Lâminas poligonais multidirecionais prensadas (`polygon` facetados) | Disponível e testado (`G.20`) — **Nota:** nunca usar `forged-random`! |
| 9 | `spread-tow` | Fita Larga Ultraleve | `0 0 40 40` | Fitas largas planas de baixa ondulação (estilo automobilismo F1) | Disponível e testado (`G.20`) |
| 10 | `chevron-v` | Espinha de Peixe (`Herringbone`) | `0 0 32 16` | Simetria direcional em `V` contínuo | Disponível e testado (`G.20`) |
| 11 | `unidirectional-ud` | Fibra Unidirecional | `0 0 16 16` | Feixes paralelos longitudinais de alta tração | Disponível e testado (`G.20`) — **Nota:** nunca abreviar para `unidirectional`! |
| 12 | `dry-carbon-matte` | Carbono Seco Pré-Preg | `0 0 24 24` | Acabamento fosco autoclave com `glossFactor` reduzido | Disponível e testado (`G.20`) |
| 13 | `knurled-diamond-3d` | Recartilhado Diamantado 3D | `0 0 20 20` | Losangos usinados com relevo piramidal 3D | Disponível e testado (`G.20`) |
| 14 | `triaxial-isogrid-3d` | Isogrid Aeroespacial 60° | `0 0 36 31` | Nervuras triangulares estruturais de satélite/foguete | Disponível e testado (`G.20`) |
| 15 | `isometric-cube-3d` | Cubo Isométrico Óptico | `0 0 32 54` | Três faces isométricas (`isoCube`) com filete dourado `goldLight` | Disponível e testado (`G.20`) |
| 16 | `dragon-scale-armor-3d` | Escama Balística Sobreposição | `0 0 32 32` | Arcos imbricados (`dragonScale`) com borda especular curva | Disponível e testado (`G.20`) |
| 17 | `perforated-acoustic-3d` | Chapa Acústica Microperfurada | `0 0 20 20` | Cavidades circulares com anel interno chanfrado (`circle`) | Disponível e testado (`G.20`) |
| 18 | `micro-obsidian-3d` | Micro-Textura Densa | `0 0 16 16` | Granulação técnica ultrafina para áreas pequenas/cápsulas | Disponível e testado (`G.20`) |
| 19 | `twill-epoxy-3d` | Carbono com Verniz Epóxi Profundo | `0 0 32 32` | Sarja 3D sob camada extra de gradiente especular vítreo | Disponível e testado (`G.20`) |
| 20 | `carbon-gold-3d` | Relevo 3D Ouro Soberano | `0 0 32 32` | Malha tridimensional com inserções metálicas douradas em alto-relevo | Disponível e testado (`G.20`) |
| 21 | `hex-honeycomb-3d` | Colmeia Hexagonal Usinada 3D | `0 0 28 48` | Alvéolos hexagonais profundos (`hexCell`) com parede dupla iluminada | Disponível e testado (`G.20`) — **Nota:** nunca abreviar para `hex-honeycomb`! |

### 2.2. Parâmetros Permitidos, Resolução Cromática e Restrição Técnica de SVG Data URI

1. **Interface Real Homologada (`CarbonTextureOptions` — `background.ts` L604–610 & `theme-config.ts` L396–422):**
   - `variant?: ThemeCarbonVariant` — padrão `themeConfig.carbonTexture.defaultVariant` (`'twill-2x2'`), com fallback seguro caso receba valor inválido em JS não tipado.
   - `weaveSize?: number` — fator base de escala passado a `recipe.tile(weaveSize)` (`default: 8` em `themeConfig.carbonTexture.weaveSize`, ex.: `twill-2x2` produz tile `Math.round(size * 2.4)` = `19px`; intervalo operacional homologado: `4` a `24`).
   - `gloss?: number` — opacidade escalar contínua do verniz especular superior no intervalo `[0, 1]` (`default: 0.18` em `themeConfig.carbonTexture.gloss`, modulada internamente por `gloss * (recipe.glossFactor ?? 1)` — `0` desativa o verniz).
   - `scheme?: CarbonColorScheme` (`'dark' | 'light'`, default `'dark'`) — seleciona as referências semânticas declaradas em `themeConfig.carbonTexture.dark` ou `themeConfig.carbonTexture.light` (nunca aceita hexadecimais avulsos por prop!).
2. **Por que o Renderer usa Strings Resolvidas de `themeConfig.carbonTexture` e Cache em Memória (Fato Técnico Importante):**
   - Um SVG injetado via `background-image: url("data:image/svg+xml,...")` é renderizado pelo navegador em um **documento de imagem isolado** que **NÃO herda CSS Custom Properties (`var(--*)`) do DOM da página**!
   - Por isso, o renderer puro (`getNativeCarbonStyle` / `buildCarbonSvg` em `src/theme/core/mixins/background.ts`) resolve os **9 papéis cromáticos** de `themeConfig.carbonTexture.{dark|light}` (`deep`, `base`, `fiberA`, `fiberB`, `mid`, `highlight`, `gold`, `goldLight`, `goldDark`), monta o SVG URL-encoded e armazena o Data URI em **cache determinístico (`dataUriCache = new Map<string, string>()`)** indexado por `${variant}:${scheme}`.
3. **Performance e Fallback:**
   - **Custo de GPU:** Zero filtros dinâmicos por quadro — o navegador apenas repete (`background-repeat: repeat`) um bitmap rasterizado único do tile (`12px` a `48px`), permitindo 60 FPS mesmo em dezenas de cards simultâneos.
   - **Fallback `@media print` e `forced-colors`:** `background-image: none !important`, caindo para o reset branco/Canvas do `Surface System`.

---

## 3. Subdomínio B — Liquid Glass Engine (`DEC-05`, `DEC-07`)

### 3.1. Consolidação das Três Implementações Atuais em um Único Contrato

A auditoria comprovou a existência de **3 implementações sobrepostas** de Liquid Glass no repositório:
1. `src/global.css` (L69–144): classe CSS `.devos-liquid-glass` com pseudo-elementos `::before` e `::after`.
2. `src/shared/components/liquid-glass/liquid-glass.ts` (L68–194): helpers `liquidGlassSurface()` e `liquidGlassPresetStyles()` (este último ainda acoplado a `SxProps<Theme>` do MUI).
3. `src/theme/core/mixins/background.ts` (L145–218): mixin MUI `bgLiquidGlass()`.

**Decisão de Contrato:** A implementação baseada em **classes CSS nativas + CSS Variables (`--liquidGlass-*`)** (evolução direta de `.devos-liquid-glass` em folha CSS dedicada do motor) torna-se a **Única Implementação Oficial** para todos os componentes nativos. Os mixins `SxProps` permanecem apenas como ponte legada até a extinção do MUI.

### 3.2. Arquitetura Óptica de 3 Camadas e Variantes de Borda (`Rim`)

| Camada | Elemento CSS | Tokens Consumidos (`DEC-05`) | Papel Físico Simulado |
|---|---|---|---|
| **1. Lâmina Translúcida + Refração Base** | Elemento host (`.devos-liquid-glass`) | `--liquidGlass-background`, `--liquidGlass-blur` (`backdrop-filter` + `-webkit-backdrop-filter`), `--liquidGlass-boxShadow` | Corpo vítreo com saturação `145%`, contraste `104%` e micro-blur `0.6px` |
| **2. Chanfro Interno (`Inner Rim`)** | `::before` (`inset: var(--glass-border-width, 1px)`) | `--liquidGlass-innerRimBackground` com máscara `exclude` (`-webkit-mask-composite: xor`) | Reflexo interno sutil na aresta cortada do vidro |
| **3. Anel Especular Cônico (`Outer Rim`)** | `::after` (`inset: 0`) | `--liquidGlass-rimBackground` (`conic-gradient`), `--liquidGlass-rimBoxShadow` com máscara `exclude` | Brilho direcional nas quinas curvas (`pointer-events: none`) |

### 3.3. Variantes e Parâmetros Homologados do Liquid Glass

| Variante (`GlassVariant`) | `::after` (Outer Rim) | `::before` (Inner Rim) | Uso Recomendado |
|---|---|---|---|
| `default` (`double-rim`) | Ativo | Ativo | Cards principais, barras flutuantes de destaque, painéis Hero |
| `single-rim` | Ativo | Desativado (`content: none`) | Slots médios (`header`/`body`), botões de vidro, badges grandes |
| `no-rim` (`flat-glass`) | Desativado | Desativado (usa `border: 1px solid var(--surface-border)`) | Sub-superfícies compactas, overlays densos ou fallback de máscara |

**Parâmetros CSS Custom Properties permitidos no host:**
- `--glass-radius`: herdado automaticamente de `--card-outer-radius` ou `--card-inner-radius` (default `16px`).
- `--glass-border-width`: `1px` (default) ou `1.5px` (destaque Hero).

### 3.4. Regras Estritas de Performance e Limitações WebKitGTK (Linux Tauri)

1. **Limite de Empilhamento de `backdrop-filter`:** É **proibido** aninhar mais de **2 camadas ativas de `backdrop-filter`** na mesma coordenada de tela (ex.: um popover `Liquid Glass` sobre um slot `Liquid Glass` dentro de uma casca que também tenha `backdrop-filter`). Quando a casca `root` for `Liquid Glass`, os slots internos devem usar `surface-glass-overlay` (sem segundo `backdrop-filter`) ou `surface-carbon-capsule` opaco!
2. **Listas Roláveis Densas (`> 12` itens visíveis em scroll contínuo):** É proibido aplicar `backdrop-filter` individual em cada linha/célula de tabela ou feed longo, pois força recomposição de textura da árvore inteira no `WebKit2GTK 4.1` a cada frame de scroll. Aplicar o `Liquid Glass` apenas no container estacionário externo.
3. **Isolamento de Stacking Context:** `.devos-liquid-glass` aplica `position: relative; isolation: isolate;`, garantindo que `::before`/`::after` nunca bloqueiem cliques (`pointer-events: none`) nem vazem `z-index` sobre modais.

---

## 4. Subdomínio C — Hardware Finishes (`3D Keycap Deck` — Contrato de Integração)

> **Rigor Epistemológico:** Conforme verificado na auditoria, os arquivos-fonte do mostruário externo **`3D Keycap Deck` (20 variações)** ainda não foram incorporados ao repositório `DevOS-Desktop`. Este contrato estabelece as regras estruturais para sua integração futura **sem inventar identificadores fictícios** (os 20 IDs literais serão registrados aditivamente assim que o código do mostruário for entregue — ver `OPEN_DECISIONS.md`).

1. **Desacoplamento Obrigatório Acabamento $\times$ Componente:**
   - As 20 variações do `3D Keycap Deck` **NÃO** devem ser implementadas como 20 componentes React isolados de botão.
   - Devem ser catalogadas como **Receitas de Material Tátil (`HardwareFinishId`)** dentro do `Material & Texture Engine`, podendo vestir `NativeHardwareKey` (botão momentâneo), `NativeHardwareSwitch` (chave seletora biestável) ou molduras de painéis táteis.
2. **Anatomia Óptica Padronizada de um `HardwareFinish`:**
   - **Base Skirt / Well (`Cavidade/Saia`):** Sombra de alojamento no painel (`inset` escuro + chanfro perimetral).
   - **Side Walls (`Paredes chanfradas 3D`):** Gradiente ou sombra sólida inferior (`--hw-depth: 3px` em repouso $\to$ `1px` em `:active` com `translateY(2px)`).
   - **Top Dish (`Topo côncavo ou cilíndrico da tecla`):** Textura superficial (PBT fosco micro-granulado, alumínio anodizado escovado, cerâmica polida, policarbonato fumê translúcido, ouro PVD ou fibra de carbono usinada) + legenda com `--surface-fg` de contraste $\ge 4.5:1$.
3. **Regras de Homologação para Recebimento das 20 Variações:**
   - Preservar os **20 identificadores exatos** do mostruário na entrada do catálogo.
   - Converter cores estruturais de tema para referências da SSOT `themeConfig` onde aplicável, mantendo gradientes físicos metálicos/cerâmicos encapsulados exclusivamente no registro de receitas do `Material & Texture Engine` (nunca espalhados em componentes de negócio).
   - Desativar deslocamento físico `translateY` apenas se causar tontura? **Não:** micro-deslocamento tátil instantâneo de `1px–2px` em `:active` (`transition-duration: 60ms`) é seguro, mas animações contínuas de brilho/pulso devem obedecer `@media (prefers-reduced-motion: reduce)`.

---

## 5. Subdomínio D — Superfícies Especializadas (`abnt-paper`)

- **Identificador:** `abnt-paper` (restrito ao módulo de documentos normativos `src/shared/components/abnt-document/*` e `CessaoPosseContent.tsx`).
- **Regra de Isolamento:** Simula fisicamente uma folha sulfite A4 branca (`210mm x 297mm`, `#FFFFFF`, texto `#000000`, margens ABNT NBR 14724). É **incompatível e bloqueada pelo `VisualResolver`** para combinação com `Carbon Fiber`, `Liquid Glass`, `Hardware Finishes` ou `Optical Facets`.



---

# PARTE VII — CONTRATO 05: OPTICAL & EFFECTS ENGINE

> *Arquivo modular correspondente: `CONTRATO_OPTICAL_EFFECTS.md`*

# CONTRATO OFICIAL 05 — OPTICAL & EFFECTS ENGINE (`Optical & Effects Engine`)

**Domínio:** `5. Optical & Effects Engine`
**Decisões Vinculadas:** `DEC-04`, `DEC-05`, `DEC-07`, `DEC-08`
**Status:** **ESPECIFICAÇÃO DE CONTRATO OFICIAL (Sem alteração em arquivos de produção nesta fase)**

---

## 1. Identidade, Responsabilidade e Rigor Físico vs Artístico

- **Identidade Oficial:** `OpticalEffectsEngine` (`Domínio 05`).
- **Responsabilidade exclusiva:** Fornecer modificadores ópticos opcionais e parametrizados — **Geometria de Facetas (`Facet Geometry`)**, **Deslocamento Refrativo SVG (`Displacement`)**, **Iluminação Especular (`Lighting`)**, **Reflexo Direcional (`Glint`)** e **Chanfro Óptico (`Bevel`)** — aplicáveis como camadas aditivas não-destrutivas sobre superfícies e materiais compatíveis.
- **Declaração de Rigor Técnico sobre `IOR` (Índice de Refração):**
  > **Regra Epistemológica Obrigatória:** No ambiente CSS/SVG/DOM de um navegador (`Blink` / `WebKit2GTK`), **NÃO existe ray-tracing físico nem cálculo real da Lei de Snell ($n_1 \sin\theta_1 = n_2 \sin\theta_2$) sobre o fundo da página**. Parâmetros nomeados como `ior` em mostruários (ex.: `1.45` quartzo, `1.77` safira, `2.42` diamante) são **escalares artísticos normalizados** que modulam `scale` em `<feDisplacementMap>`, paradas de `conic-gradient`/`linear-gradient`, intensidade de aberração cromática simulada e contraste de chanfros. A documentação e os tipos TypeScript do DevOS devem tratá-los explicitamente como **`opticalIntensity` / `artisticIorHint`**, jamais afirmando simulação óptica física real sem um shader WebGL dedicado!

---

## 2. Contrato de Integração do Catálogo `Crystal Deck` (`20` Identificadores)

1. **Estado Atual Comprovado:** O mostruário **`Crystal Deck` (20 variações de facetas/cristais)** ainda não possui arquivos-fonte dentro de `/home/sandro/Área de trabalho/App Desktop/DevOS-Desktop` (`0` ocorrências na varredura forense).
2. **Regra de Preservação Integral e Não-Invenção:**
   - Nenhum identificador provisório ou fictício é inventado neste documento.
   - Assim que o código-fonte do `Crystal Deck` for disponibilizado na etapa autorizada de catalogação (`OPEN_DECISIONS.md`), **todos os 20 identificadores originais apresentados pelo mostruário deverão ser preservados literalmente (`CrystalFacetId`)**, sem renomeações arbitrárias nem fusões presumidas.
3. **Separação Estrutural na Incorporação:**
   - Os padrões geométricos de lapidação (`Facet Geometry` — polígonos SVG, `clip-path` ou máscaras de facetas) serão extraídos para o `Optical & Effects Engine` como camadas puramente decorativas (`pointer-events: none; aria-hidden="true"`), **nunca** envolvendo ou deformando o texto legível do componente!

---

## 3. Sub-mecanismos Ópticos Especificados

| Mecanismo Óptico | Técnica de Renderização Permitida | Onde Pode Atuar | Restrição de Legibilidade Crítica |
|---|---|---|---|
| **1. `Facet Geometry`** (Lapidação Cristalina — `Crystal Deck`) | Overlay SVG vetorial (`<polygon>`, `<linearGradient>`) ou `background-image` multi-angular em camada `::before` / `<svg aria-hidden="true">` | Casca `root` (moldura), cabeçalhos Hero, badges especiais, teclas translúcidas, cards de destaque | **Nunca** aplicar facetas de alto contraste diretamente atrás de parágrafos longos sem uma sub-superfície calmante (`surface-glass-on-dark` ou `surface-elevated`) sob o texto. |
| **2. `Displacement`** (Distorção Refrativa) | SVG `<filter>` com `<feTurbulence>` / mapa vetorial + `<feDisplacementMap>` aplicado **somente** à camada de fundo/borda decorativa | Bordas líquidas Hero, insígnias especiais, Visual Lab | **PROIBIDO** aplicar `filter: url(#displacement)` no container pai que contém texto ou inputs, pois distorce glifos, quebra subpixel antialiasing e desloca áreas clicáveis (`hit-testing`)! |
| **3. `Specular Lighting`** (Iluminação Especular) | Gradientes radiais/cônicos estáticos em CSS ou `<feSpecularLighting>` restrito a assets estáticos pré-compostos | `root` rim, `HardwareKey` top dish, cápsulas metálicas | Em WebKitGTK, preferir gradientes CSS puros a `<feSpecularLighting>` em tempo real para evitar rasterização na CPU. |
| **4. `Glint`** (Feixe Luminoso Diagonal) | `linear-gradient(115deg, transparent 35%, rgba(...) 50%, transparent 65%)` estático ou transicionado apenas em `:hover` / `:focus-visible` | Botões primários/institucionais, badges raros, cards selecionáveis | **PROIBIDO** loop infinito automático (`@keyframes` contínuo) em telas operacionais; respeitar `@media (prefers-reduced-motion: reduce)` (`transition: none`). |
| **5. `Bevel`** (Chanfro Estrutural 3D) | Pares `box-shadow: inset 0 1px 0 <highlight>, inset 0 -1px 0 <shadow>` + borda composta | Slots, `HardwareKey`, `HardwareSwitch`, `TripleChassisSpec` (`inlay`) | Espessura máxima de `1px`–`2px` em cards e até `3px`–`4px` em `HardwareKey` para não invadir a área de `padding` do conteúdo. |

---

## 4. Limitações Reais de Plataforma (`WebKit2GTK 4.1` no Linux Tauri vs Chromium) e Fallbacks

Como o DevOS Desktop roda sobre **Tauri v2**, no Windows ele utiliza `WebView2` (Chromium/Blink) e no **Linux utiliza `WebKit2GTK 4.1`** (`libwebkit2gtk-4.1`). Os contratos ópticos devem respeitar as limitações comprovadas do motor WebKitGTK:

| Recurso CSS / SVG | Comportamento no `WebKit2GTK 4.1` (Linux) | Regra de Contrato e Fallback Obrigatório |
|---|---|---|
| `backdrop-filter` + `url(#svg-filter)` | Suporte a `backdrop-filter: url(#svgFilter)` é **inconsistente/ausente** no WebKitGTK (enquanto `blur()`, `saturate()`, `contrast()` funcionam com `-webkit-backdrop-filter`). | **Proibido** depender de `backdrop-filter: url(#...)` para refração essencial. Usar sempre `-webkit-backdrop-filter: var(--liquidGlass-blur)` + `backdrop-filter: var(--liquidGlass-blur)` (funções CSS nativas) combinado com gradientes especulares! |
| `mask-composite: exclude` | Exige prefixo **`-webkit-mask-composite: xor`** antes de `mask-composite: exclude` (já presente em `src/global.css` L99–100 e L120–121). | Manter **sempre** a dupla declaração `-webkit-mask-composite: xor; mask-composite: exclude;` em todo chanfro/rim vazado. Caso `@supports not ((-webkit-mask-composite: xor) or (mask-composite: exclude))`, cair para `border: 1px solid var(--surface-border)`. |
| Filtros SVG pesados (`feDisplacementMap` + `feGaussianBlur`) em elementos grandes | Executados frequentemente via software fallback na CPU em sessões Wayland/X11 sem aceleração completa de filtros SVG, causando queda brusca de FPS no resize/scroll. | Limitar filtros SVG `<filter>` a elementos isolados de tamanho contido (ícones, selos, teclas ou no máximo 1 card Hero estacionário por view) e desligá-los automaticamente sob `prefers-reduced-motion: reduce` ou modo de economia. |
| `@media print` | Filtros SVG e `backdrop-filter` geram artefatos de rasterização cinza ou caixas opacas na exportação PDF/impressão. | Todo efeito do `Optical & Effects Engine` é **100% suprimido em `@media print`** (`filter: none !important; display: none !important;` nas camadas `data-optical-layer`). |

---

## 5. Matriz de Compatibilidade Material $\times$ Efeito Óptico

| Material Base (`Domínio 04`) | `Facet Geometry` (`Crystal Deck`) | `Displacement` (SVG) | `Specular Lighting` | `Glint` (Hover/Focus) | `Bevel` (Inset 3D) |
|---|---|---|---|---|---|
| **Carbon Fiber (`21` variantes)** | ⚠️ **Restrito** *(permitido apenas em moldura externa híbrida ou variante translúcida; proibido misturar polígonos cristalinos densos sobre trama 3D como `isometric-cube-3d`)* | ❌ **Proibido** *(borra a nitidez vetorial da trama)* | ✅ **Permitido** *(verniz epóxi / gloss)* | ✅ **Permitido** *(sutil no hover)* | ✅ **Permitido** *(chanfro de usinagem)* |
| **Liquid Glass (`default` / `single-rim`)** | ✅ **Totalmente Compatível** *(combinação primária para vidro lapidado)* | ⚠️ **Permitido apenas em Hero estacionário** *(camada decorativa isolada)* | ✅ **Nativo** *(rim cônico)* | ✅ **Permitido** | ✅ **Nativo** (`innerRim`) |
| **Hardware Finishes (`3D Keycap Deck`)** | ⚠️ **Apenas em variantes policarbonato/cristal/artesanal** | ❌ **Proibido** | ✅ **Nativo** *(top dish)* | ✅ **Permitido** | ✅ **Obrigatório** *(paredes 3D)* |
| **Superfícies Sólidas (`surface-primary` / `elevated`)** | ❌ **Não recomendado** *(usar `Bevel` sutil ou `Glint` discreto)* | ❌ **Proibido** | ⚠️ **Sutil** | ✅ **Permitido** | ✅ **Permitido** |
| **Papel Documental (`abnt-paper`)** | ❌ **Bloqueado** | ❌ **Bloqueado** | ❌ **Bloqueado** | ❌ **Bloqueado** | ❌ **Bloqueado** |



---

# PARTE VIII — CONTRATO 06: VISUAL PRESETS & VISUAL RESOLVER

> *Arquivo modular correspondente: `CONTRATO_VISUAL_PRESETS_RESOLVER.md`*

# CONTRATO OFICIAL 06 — VISUAL PRESETS & VISUAL RESOLVER (`Visual Presets` + `Visual Resolver`)

**Domínios:** `6. Visual Presets` e `7. Visual Resolver`
**Decisões Vinculadas:** `DEC-01`, `DEC-03`, `DEC-04`, `DEC-05`, `DEC-07`
**Status:** **ESPECIFICAÇÃO DE CONTRATO OFICIAL (Sem código executável e sem alteração em arquivos de produção nesta fase)**

---

## 1. Identidade, Responsabilidade e Papel na Arquitetura

Até o momento no código atual (`CONFIRMADO NO CÓDIGO`), cada componente combina manualmente estilos nos seus próprios arquivos (ex.: `double-slot-card.tsx` decide por conta própria `if (surfaceScheme === 'carbon-frame')` como montar o SVG de carbono, a borda dourada e a classe `.devos-liquid-glass`). Isso impede escalar o sistema para dezenas de combinações sem duplicar lógica.

Para eliminar essa duplicação, a arquitetura de destino introduz dois domínios complementares:
1. **`Visual Presets` (`Domínio 06` — Catálogo Declarativo de Receitas):** Dicionário imutável e serializável de **Receitas Visuais Homologadas** (`VisualPresetId`), onde cada receita declara como combinar Geometria + Superfície + Material + Textura + Efeitos Ópticos + Estados Interativos por zona (`data-zone`).
2. **`Visual Resolver` (`Domínio 07` — Árbitro Determinístico de Composição):** Motor puro de resolução que recebe uma receita (ou overrides parciais permitidos), valida compatibilidade entre os catálogos, detecta e bloqueia conflitos proibidos, injeta valores padrão seguros, adapta a polaridade de superfície (`surface-glass` vs `surface-glass-on-dark`) e devolve os descritores declarativos prontos para cada zona do componente nativo.

---

## 2. Estrutura Conceitual de uma Receita Visual (`VisualPreset`)

> **Nota:** A estrutura abaixo é uma **especificação formal de dados (contrato conceitual)**, não código executável de produção.

Uma Receita Visual (`VisualPreset`) associa metadados de catálogo a um mapa declarativo por zona estrutural:

| Campo da Receita | Domínio de Origem | Valores Permitidos pelo Contrato | Obrigatório? |
|---|---|---|---|
| `presetId` | `6. Visual Presets` | Identificador canônico kebab-case (ex.: `'carbon-obsidian-glass'`, `'institutional-elevated'`, `'liquid-glass-pure'`, `'gold-weave-executive'`) | **Sim** |
| `targetFamily` | `8. Native Component System` | `'card' \| 'button' \| 'badge' \| 'notification' \| 'divider' \| 'hardware-key' \| 'hardware-switch' \| 'led'` | **Sim** |
| `geometryTopology` | `2. Geometry Engine` | Para Cards: `'double-slot' \| 'header-slot' \| 'open-frame' \| 'divider-surface'` | **Sim** (em Cards) |
| `scaleSpec` | `2. Geometry Engine` | `'preset-a' \| 'preset-b' \| 'preset-c' \| 'preset-d' \| 'preset-e' \| 'triple-chassis'` | **Sim** |
| `zones` | Mapa indexado por `data-zone` (`root`, `inlay`, `header`, `divider`, `callout`, `body`, `footer`) | Cada zona define: `surface` (`Domínio 03`), `material` (`Domínio 04`), `materialVariant` (ex.: um dos 21 `CarbonVariant` ou `GlassVariant`), `opticalEffects` (`Domínio 05`) | **Sim** (`root` mínimo) |
| `interactiveStates` | Estados visuais | Modificadores declarativos para `hover`, `active`, `focusVisible`, `selected`, `disabled` | Opcional |

### Exemplos de Receitas Canônicas Equivalentes ao Código Atual (Retrocompatibilidade 100%)

| Receita Oficial (`VisualPresetId`) | Equivalente Atual em `src/shared/components/cards/` | Zona `root` | Zona `header` (quando slot) | Zona `body` (quando slot) |
|---|---|---|---|---|
| `carbon-frame-glass-slots` | `surfaceScheme="carbon-frame"` em `DoubleSlotCard` | `surface-carbon-dark` + Carbono (`twill-2x2` default, parametrizável entre os 21 IDs) + borda `--borders-institutional` | `surface-glass-on-dark` + `Liquid Glass (single-rim)` | `surface-glass-on-dark` + `Liquid Glass (single-rim)` |
| `carbon-shell-header-capsule` | `HeaderSlotCard` atual | `surface-carbon-dark` + Carbono (`twill-2x2`..21 IDs) | `surface-carbon-capsule` (`--gradients-carbonCapsule`) | Aberto sobre `root` (herda `surface-carbon-dark` $\to$ `--surface-fg: var(--palette-grey-200)`) |
| `glass-frame-pure` | `surfaceScheme="glass"` em `DoubleSlotCard` e `DividerSurfaceCard` | `surface-glass` + `Liquid Glass (default)` | `surface-glass-overlay` *(sem segundo blur aninhado!)* | `surface-glass-overlay` *(sem segundo blur aninhado!)* |
| `institutional-solid` | `SurfaceCard` institucional | `surface-primary` + borda `--borders-subtle` + `--customShadows-card` | `surface-header-gradient` | `surface-primary` |

---

## 3. As 8 Regras Determinísticas do `Visual Resolver`

O `Visual Resolver` opera como uma função pura determinística sem efeitos colaterais no DOM, aplicando em ordem estrita as seguintes **8 regras de governança**:

### Regra R-01 — Validação Estrita de Identificadores de Catálogo
- Se um parâmetro `carbonVariant` não pertencer aos **21 identificadores homologados em `DEC-01`**, o Resolver **não falha silenciosamente nem quebra a árvore React**: emite um aviso diagnóstico em `import.meta.env.DEV` e aplica fallback imediato para `'twill-2x2'`.
- Mesma regra para `scaleSpec` desconhecido (fallback: `'preset-b'` em cards slotados, `'preset-c'` em cards abertos).

### Regra R-02 — Resolução Automática de Substrato (`surface-glass` vs `surface-glass-on-dark`)
- **Detecção inteligente de contraste (`DEC-07`):** Sempre que uma zona filha (`inlay`, `header`, `body`, `callout`, `footer`) solicitar acabamento translúcido (`Liquid Glass` ou `glass-overlay`) **e** sua zona ancestral imediata (`root` ou `inlay`) possuir polaridade escura fixa (`surface-carbon-dark` ou `surface-carbon-capsule`), o Resolver **promove automaticamente** a superfície da zona filha de `surface-glass` para **`surface-glass-on-dark`**.
- **Resultado:** Impede 100% dos bugs de texto ilegível (`#1E2329` escuro sobre fundo de carbono preto no Light Mode, ou `#FFFFFF` branco sobre vidro claro).

### Regra R-03 — Bloqueio de Duplo/Triplo `backdrop-filter` Aninhado
- Se `root` já ativa `Liquid Glass` com `backdrop-filter`, o Resolver **rebaixa automaticamente** qualquer `Liquid Glass` solicitado em `inlay`, `header`, `body` ou `footer` para `surface-glass-overlay` (`no-rim` ou `single-rim` sem `backdrop-filter` redundante), respeitando o limite máximo de performance do `WebKit2GTK 4.1`.

### Regra R-04 — Bloqueio de Combinações Material $\times$ Efeito Inválidas
- **`abnt-paper`:** Se `surface === 'surface-abnt-paper'`, o Resolver rejeita e descarta qualquer `Carbon Fiber`, `Liquid Glass`, `Hardware Finish` ou `Optical Effect`.
- **`Carbon Fiber` + `Displacement`:** Se o material da zona for `Carbon Fiber`, o efeito `Displacement` é bloqueado (preservando a nitidez dos filamentos vetoriais).
- **`Carbon Fiber 3D` + `Crystal Facets` densas:** Se a variante de carbono for tridimensional (`*-3d`, ex.: `isometric-cube-3d`, `hex-honeycomb-3d`), o Resolver bloqueia sobreposição de `Facet Geometry` na mesma zona para evitar interferência Moiré.

### Regra R-05 — Imposição de Concentricidade e Limite de Profundidade (`DEC-04`)
- Se `scaleSpec === 'triple-chassis'`, habilita a zona `inlay` (`24px -> 16px -> 10px`).
- Se `scaleSpec` for `'preset-a'`..`'preset-e'`, ignora/desativa `inlay` e injeta os tokens `--card-outer-radius`, `--card-outer-padding` e `--card-outer-border` exatos da tabela oficial do `Geometry Engine`.
- No `Preset C` (`20px / 16px`), diferencia automaticamente `slot perimetral` (`4px`/`3px`) de `ilha interna / callout` (`12px`).

### Regra R-06 — Respeito Incondicional ao Esquema Global (`Light` / `Dark`)
- O Resolver privilegia **classes CSS estáticas e CSS Custom Properties** que respondem nativamente a `html[data-color-scheme="light"|"dark"]` no CSS, recorrendo ao esquema em JS **exclusivamente** quando indispensável para selecionar o Data URI cacheado de `themeConfig.carbonTexture.{dark|light}`.

### Regra R-07 — Preservação de Acessibilidade nos Estados Visuais (`interactiveStates`)
- Nenhuma receita pode remover ou ocultar o anel `:focus-visible` (`--borders-focus`).
- Em `disabled`, reduz interatividade (`pointer-events: none` ou `aria-disabled="true"`), desativa `Glint` e deslocamento 3D (`:active`), e ajusta contraste para tokens `disabled` sem apagar a estrutura geométrica.

### Regra R-08 — Saída Padronizada por Zona (Desacoplada de Framework CSS-in-JS)
Para cada zona solicitada pelo componente nativo, o contrato de saída do Resolver limita-se exclusivamente a atributos nativos do DOM:
- `className`: lista determinística de classes CSS dos motores (`Geometry`, `Surface`, `Material`, `Optical`).
- `style`: **apenas** CSS Custom Properties escopadas (ex.: `--card-outer-radius`, `--carbon-pattern-image`) — **jamais propriedades literais de cor como `color: '#fff'`**.
- `dataAttributes`: `{ 'data-zone': zoneId, 'data-surface': surfaceId, 'data-material': materialId }`.



---

# PARTE IX — CONTRATO 07: NATIVE COMPONENT SYSTEM

> *Arquivo modular correspondente: `CONTRATO_NATIVE_COMPONENT_SYSTEM.md`*

# CONTRATO OFICIAL 07 — NATIVE COMPONENT SYSTEM (`Native Component System`)

**Domínio:** `8. Native Component System`
**Decisões Vinculadas:** `DEC-01`, `DEC-02`, `DEC-04`, `DEC-05`, `DEC-07`
**Status:** **ESPECIFICAÇÃO DE CONTRATO OFICIAL (Sem alteração em arquivos de produção nesta fase)**

---

## 1. Identidade, Responsabilidade e Regra de Pureza 100% Nativa

- **Identidade Oficial:** `NativeComponentSystem` (`Domínio 08`).
- **Responsabilidade exclusiva:** Encapsular **semântica HTML5 nativa, tipagem TypeScript estrita, acessibilidade WAI-ARIA, gerenciamento de foco, navegação por teclado e repasse de atributos DOM (`...other`)**, consumindo sua aparência exclusivamente através dos contratos do `Visual Resolver` (`Domínio 07`), `Geometry Engine` (`Domínio 02`) e `Surface System` (`Domínio 03`).
- **Critério Inegociável de "Componente 100% Nativo" (Zero Dependência Oculta):**
  1. **Zero imports diretos ou transitivos** de `@mui/*`, `@emotion/*` ou `minimal-shared/*` acoplados ao MUI.
     > **Alerta Crítico Comprovado na Auditoria:** Atualmente, `DoubleSlotCard`, `HeaderSlotCard`, `OpenFrameCard` e `DividerSurfaceCard` parecem nativos na superfície, mas importam `SurfaceCardHeader` $\to$ `Iconify` (`src/shared/components/iconify/iconify.tsx`), que usa `styled(Icon)` de `@mui/material/styles` (Emotion)! Para que um componente receba o selo `100% Nativo`, ele deverá usar um renderizador SVG nativo puro (`NativeIcon`) sem Emotion.
  2. **Separação estrita Aparência $\times$ Comportamento:** Um componente nativo nunca calcula hexadecimais, nunca embute strings SVG de carbono por conta própria e nunca aplica `style={{ color: 'white' }}`.

---

## 2. Regras Universais Obrigatórias para Todas as 9 Famílias Nativas

| Requisito Arquitetural | Regra de Contrato Obrigatória |
|---|---|
| **1. Identificação DOM (`data-*`)** | Todo elemento raiz deve emitir `data-component="<family>"` (ex.: `data-component="card"`, `data-component="hardware-key"`) e `data-zone="root"`. Sub-regiões estruturais emitem `data-zone` conforme o vocabulário fechado de 7 valores (`DEC-04`). |
| **2. Encaminhamento de `ref` e Pass-through (`...other`)** | No React 19 (versão atual do projeto: `19.2.4`), aceitar `ref` diretamente nas props tipadas com o elemento HTML exato (`HTMLDivElement`, `HTMLButtonElement`, etc.), concatenar `className` externo sem sobrescrever classes internas, mesclar `style` preservando Custom Properties e espalhar `...other` (`id`, `data-testid`, `aria-*`, handlers nativos) no elemento semântico raiz. |
| **3. Focus Management (`:focus-visible`)** | Todo elemento interativo deve exibir anel de foco nítido usando `--borders-focus` (`outline: 2px solid var(--borders-focus); outline-offset: 2px;`) acionado exclusivamente por `:focus-visible` (teclado/tecnologia assistiva), nunca removendo `outline` sem substituto visível de contraste $\ge 3:1$. |
| **4. Consumo de Cor de Conteúdo (`DEC-07`)** | Textos e ícones consomem `color: var(--surface-fg, var(--palette-text-primary))` e `color: var(--surface-muted-fg, var(--palette-text-secondary))`. |
| **5. Tipografia (`DEC-05`)** | Títulos institucionais/display usam `--font-display` (`Orbitron`) ou `--font-secondary` (`Barlow`); corpo e controles usam `--font-primary` (`Public Sans Variable`); hashes, chaves públicas, portas, endereços e contadores numéricos usam `--font-monospace` com `font-variant-numeric: tabular-nums`. |

---

## 3. Contratos Específicos das 9 Famílias Oficiais de Componentes

### 3.1. `Card` (`NativeCard`)
- **Elemento HTML Semântico:** `<section>`, `<article>` ou `<div>` (configurável via prop `as?: 'div' | 'section' | 'article'`, default `'div'`; se clicável como unidade única de navegação/seleção, usa `<button type="button">` interno ou `<a>` estendido via pseudo-elemento, evitando transformar um container complexo com múltiplos botões internos num `<button>` inválido segundo a especificação HTML5!).
- **Geometria e Zonas:** Consome as 4 topologias (`double-slot`, `header-slot`, `open-frame`, `divider-surface`), Presets `A`–`E` ou `TripleChassisSpec`, expondo `root`, `inlay`, `header`, `divider`, `callout`, `body`, `footer`. Preserva `data-card-frame-id="01".."04"` para compatibilidade total com os testes existentes.
- **Acessibilidade:** Quando `as="section"` ou `as="article"` e houver título em `header`, vincular automaticamente `aria-labelledby={headerTitleId}`.

### 3.2. `Button` (`NativeButton`)
- **Elemento HTML Semântico:** `<button type="button">` por padrão explícito (**obrigatório definir `type="button"`** quando não especificado para evitar submissão acidental de `<form>`!). Suporta renderização como `<a href={...}>` quando semântica de link for exigida.
- **Variantes Semânticas:** `primary` (Ouro Institucional `--gradients-primary` com texto `--palette-primary-contrastText`), `secondary` (Obsidian), `glass` (`Liquid Glass single-rim`), `carbon` (`surface-carbon-capsule`), `ghost` / `outlined`, `danger` (`--palette-error-*`) e `warning` (`--palette-warning-*`, distinto de `primary` conforme `DEC-02`).
- **Estados e Teclado:** Nativo em `Enter` e `Space`. Em estado `loading`, aplica `disabled` (ou `aria-disabled="true"` + `aria-busy="true"`), preserva largura para evitar layout shift e exibe indicador acessível sem perder foco.

### 3.3. `Badge` (`NativeBadge`)
- **Elemento HTML Semântico:** `<span>` inline-flex não-interativo (`data-component="badge"`).
- **Geometria:** `pill` (`9999px`) ou `Preset E` compacto (`6px`), tipografia `0.6875rem` / `700` com `tabular-nums`.
- **Semântica e Contraste (`DEC-02`):** Suporta `neutral`, `institutional` (`primary` ouro), `success`, `warning` (âmbar homologado com contraste $\ge 4.5:1$ em Light e Dark, corrigindo o déficit de `2.90:1` do `StatusBadge` atual), `error` e `info`. Nunca depende apenas da cor: permite dot/ícone semântico + rótulo textual explícito.

### 3.4. `Notification` (`NativeNotification` — Alert Banner & Toast)
- **Elemento HTML Semântico:** `<div role="status" aria-live="polite">` para avisos informativos/sucesso/atenção (`info`, `success`, `warning`), e **`<div role="alert" aria-live="assertive">`** exclusivamente para falhas críticas ou alertas imediatos de segurança (`error`).
- **Zonas:** `root` (`Preset E: 12px` ou `Preset D: 16px`), ícone semântico, `body` (título + descrição com `--surface-fg` / `--surface-muted-fg`) e ação opcional de fechamento (`<button type="button" aria-label="Fechar notificação">`) navegável por `Tab` e fechável por `Escape` quando em toast focado.

### 3.5. `Divider` (`NativeDivider`)
- **Elemento HTML Semântico:** `<hr>` para separação temática horizontal de fluxo, ou `<div role="separator" aria-orientation="horizontal | vertical">` quando usado em layouts flexíveis verticais ou com rótulo central.
- **Variantes Visuais:** `subtle` (`--surface-border` / `--borders-subtle`), `institutional` (`--borders-institutional`) e `gold-accent` (`--gradients-goldAccentLine`).

### 3.6. `Text` (`NativeText`)
- **Elemento HTML Semântico:** Polimórfico estrito (`<h1>`..`<h6>`, `<p>`, `<span>`, `<code>`, `<kbd>`, `<label>`), desacoplando **nível semântico do título** (`as="h2"`) da **escala visual tipográfica** (`variant="h4" | "title" | "body" | "caption" | "mono"`).
- **Contrato de Cor:** Consome por padrão `var(--surface-fg)` (`tone="primary"`) ou `var(--surface-muted-fg)` (`tone="muted"`), suportando truncamento controlado (`lineClamp`) e números tabulares (`tabular?: boolean`).

---

## 4. Distinção Arquitetural Crítica: Componentes Físicos de Hardware (`HardwareKey` vs `HardwareSwitch` vs `LED`)

> Esta seção responde diretamente à **Pergunta Concreta de Verificação #4**: embora os três componentes possam compartilhar acabamentos visuais industriais do catálogo `Hardware Finishes` (`3D Keycap Deck`), eles possuem **naturezas funcionais, semânticas HTML, estados e contratos de acessibilidade completamente distintos e inconfundíveis**:

| Critério | `3.7. HardwareKey` (`Botão de Ação Momentânea`) | `3.8. HardwareSwitch` (`Chave Comutadora Biestável`) | `3.9. LED` (`Indicador Luminoso de Telemetria`) |
|---|---|---|---|
| **Natureza Funcional** | Dispara um **comando/evento pontual** ao ser pressionado (ex.: "Sincronizar Nó", "Assinar Transação", tecla de atalho). Retorna à posição de repouso assim que solto. | Alterna e **mantém um estado booleano persistente** (`ligado` / `desligado`, ex.: "Modo Offline", "Trava de Segurança", "Auto- Miner"). | **Exibe passivamente** um estado de telemetria/saúde do sistema (ex.: nó online, sincronizando, erro de paridade, cofre trancado). **NÃO é clicável!** |
| **Elemento HTML Obrigatório** | `<button type="button">` | `<button type="button" role="switch" aria-checked={checked}>` *(ou `<label>` envolvendo `<input type="checkbox" role="switch">`)* | `<span role="status">` (quando dinâmico/autônomo com `aria-label`) ou `<span aria-hidden="true">` (quando acompanhado de rótulo textual visível adjacente, evitando leitura duplicada!). |
| **Interação por Teclado** | Recebe foco (`tabIndex={0}`); aciona `onClick` em `Enter` ou `Space`; deslocamento tátil `:active` enquanto a tecla estiver mantida pressionada. | Recebe foco (`tabIndex={0}`); inverte `checked` (`true <-> false`) em `Space` ou `Enter`, anunciando *"ativado"* / *"desativado"* ao leitor de tela. | **`tabIndex` ausente (não focável por Tab!)** e sem handlers `onClick`/`onKeyDown`. Se o usuário precisar clicar para ver detalhes, o alvo deve ser um `Button` ou `Card` pai, nunca o `LED` isolado. |
| **Estados Visuais Homologados** | `idle` (altura 3D total), `hover`, `active/pressed` (`translateY(2px)`, parede lateral reduzida), `focus-visible`, `loading`, `disabled`. | Posição física `off` vs posição física `on` (ex.: báscula inclinada/travada + indicador luminoso embutido opcional), `hover`, `focus-visible`, `disabled`. | `off` (lente apagada escura), `on` (`online`/`success`), `warning` (âmbar), `critical` (`error`), `syncing` (`info`). Pulso suave permitido apenas quando `pulse={true}` e **desativado automaticamente sob `prefers-reduced-motion: reduce`**. |
| **Acabamento Material (`Domínio 04`)** | Recebe `HardwareFinishId` (`3D Keycap Deck`: PBT, alumínio anodizado, carbono, ouro PVD, policarbonato). | Recebe `HardwareFinishId` compatível com atuador mecânico + alojamento (`well`) rebaixado. | Lente óptica encapsulada (`3px` a `10px`) com chanfro metálico (`bevel`) e halo controlado (`box-shadow` sem borrar texto vizinho). |



---

# PARTE X — CONTRATO 08: VISUAL LAB

> *Arquivo modular correspondente: `CONTRATO_VISUAL_LAB.md`*

# CONTRATO OFICIAL 08 — VISUAL LAB (`Visual Lab`)

**Domínio:** `9. Visual Lab`
**Decisões Vinculadas:** `DEC-01`, `DEC-02`, `DEC-04`, `DEC-07`, `DEC-08`
**Status:** **ESPECIFICAÇÃO DE CONTRATO OFICIAL (Rota NÃO implementada nesta fase)**

---

## 1. Identidade, Propósito e Regra de Isolamento de Edições (`DEC-08`)

- **Identidade Oficial:** `VisualLab` (`Domínio 09`).
- **Propósito:** Fornecer uma bancada de engenharia visual controlada dentro do ecossistema DevOS para **inspecionar, comparar lado a lado, estressar acessibilidade/contraste/impressão e homologar receitas oficiais** antes que qualquer catálogo ou componente seja aplicado às telas operacionais de negócio.
- **Arquitetura Real de Edições Comprovada no Repositório (`CONFIRMADO NO CÓDIGO E EM TESTE`):**
  1. `vite.config.ts` (L18–25, L46–49) compila dois artefatos distintos via alias `@edition`:
     - **`DevOS Node` (`dist-node`):** binário enxuto de nó soberano público (`src/app/editions/edition.node.ts`).
     - **`DevOS Admin / Cockpit` (`dist-cockpit`):** binário administrativo da DAO (`src/app/editions/edition.cockpit.ts`).
  2. `src/test/edition-navigation.spec.ts` (`5/5` aprovados no baseline) e `src/app/editions/validate-edition.ts` auditam rigorosamente os menus e rotas permitidos em cada edição.

---

## 2. Contrato de Isolamento de Bundle e Acesso (`DEC-08`)

1. **Fase Inicial Homologada (`Alternativa A` — Exclusivo em `import.meta.env.DEV`):**
   - Na implementação futura autorizada, o `Visual Lab` será montado **exclusivamente sob guarda estática `import.meta.env.DEV`** combinada com **`React.lazy(() => import(...))`** em rota dedicada (`/devos/visual-lab`), sem adicionar entradas permanentes nos arrays de navegação pública auditados por `edition-navigation.spec.ts`.
   - **Garantia Matemática de Bundle (`0 bytes` em Produção):** Como o Vite substitui `import.meta.env.DEV` pelo literal booleano `false` durante `vite build`, o Rollup elimina todo o ramo condicional e jamais gera o chunk assíncrono do `Visual Lab` nem em `dist-node/` nem em `dist-cockpit/`.
2. **Evolução Futura Opcional (`Alternativa B` — Edição `Cockpit` sob Flag Explícita):**
   - Caso a governança deseje futuramente habilitar o `Visual Lab` dentro de builds compilados do `Cockpit` para inspeção executiva, isso exigirá:
     - Variável de ambiente explícita de build (`VITE_ENABLE_VISUAL_LAB === 'true'`) restrita exclusivamente ao pipeline `cockpit`, permanecendo **terminantemente proibida** em `edition.node.ts`.
     - Atualização formal prévia de `edition-navigation.spec.ts`.

---

## 3. Bancadas Obrigatórias de Inspeção e Homologação no `Visual Lab`

Quando sua implementação for autorizada, o `Visual Lab` deverá estruturar **8 bancadas de verificação interativa**:

| Bancada | O que Inspeciona e Homologa | Critérios Objetivos Verificáveis na Tela |
|---|---|---|
| **1. Paleta & Semântica (`DEC-02`)** | Amostras lado a lado de `primary` (`#F0B90B`) vs candidatos de `warning` (`Alternativa A #F59E0B` vs `Alternativa B #FF8A00`) aplicadas sobre `StatusBadge`, `Alert`, `VaultStatusMetric` e `DividerSurfaceCard`. | Leitura instantânea da diferença Ouro $\times$ Âmbar e medidor automático de razão de contraste WCAG ($\ge 4.5:1$) em Light e Dark. |
| **2. Geometry & Concentricity Inspector (`DEC-04`)** | As 4 topologias de Card (`double-slot`, `header-slot`, `open-frame`, `divider-surface`), Presets `A`–`E` (incluindo `Preset C` perimetral `4px` vs ilha `12px`) e `TripleChassisSpec` (`24 -> 16 -> 10`). | Overlay opcional de linhas-guia de raio/centro de curvatura com zoom `200%` e visualização de `[data-zone]` colorido. |
| **3. Carbon Deck Matrix (`DEC-01`)** | Grade completa das **21 variantes oficiais de `CarbonVariant`**, com controles de `weaveSize` (`4`–`24`, default `8`), `gloss` (`0.00`–`1.00`, default `0.18`) e `scheme` (`dark`/`light`). | Inspeção de nitidez de tile e verificação de subpixel (especialmente `twill-45-bias` em diferentes escalas de DPI). |
| **4. Liquid Glass & Surface Polarity (`DEC-07`)** | Permutações `Casca Carbono + Slot Glass` (`surface-glass-on-dark`), `Casca Glass Pura` (`surface-glass`), `Casca Glass + Slot Carbono` e `Institutional Solid`. | Comprovação de que nenhum texto fica escuro sobre preto nem branco sobre fundo claro ao alternar `Light <-> Dark`. |
| **5. Crystal Deck Bench (`20 Facetas`)** | Mostruário das 20 lapidações ópticas após incorporação dos IDs oficiais, com teste de legibilidade tipográfica e performance de frame time no WebKitGTK. | Verificação de zero distorção de glifos e fallback gracioso sem SVG displacement em listas. |
| **6. Hardware Deck Bench (`Key`, `Switch`, `LED`)** | As 20 variações de `Hardware Finishes` aplicadas separadamente a `NativeHardwareKey`, `NativeHardwareSwitch` e `NativeLED`. | Teste real de navegação por `Tab`, acionamento por `Space`/`Enter`, `aria-checked` e não-focabilidade do `LED`. |
| **7. Acessibilidade & Preferências do SO** | Simuladores instantâneos de `Light / Dark`, `:focus-visible` forçado, `prefers-reduced-motion: reduce`, `prefers-reduced-transparency: reduce` e `forced-colors`. | Todos os estados permanecem operáveis e legíveis sem animações contínuas nem perda de bordas. |
| **8. Print Homologation Preview (`@media print`)** | Pré-visualização de folha impressa simulando o reset de `CONTRATO_SURFACE_SYSTEM` sobre todos os cards e badges. | Zero ocorrências de texto branco sobre fundo branco ou manchas pretas de textura de carbono. |

---

## 4. Regra de Promoção de Receitas (`Lab -> Presets Oficiais`)

Nenhuma combinação experimental ajustada nos controles do `Visual Lab` vai automaticamente para as telas de negócio. O fluxo obrigatório é:
1. Experimentar parâmetros nas bancadas do `Visual Lab`.
2. Validar os 4 gates visuais: **Light Mode**, **Dark Mode**, **Teclado/Foco + Contraste WCAG AA** e **`@media print`**.
3. Registrar a combinação aprovada como um `VisualPresetId` estático dentro de `CONTRATO_VISUAL_PRESETS_RESOLVER.md` para consumo pelos módulos do DevOS.



---

# PARTE XI — CONTRATO 09: GOVERNANÇA ARQUITETURAL E REGRAS PARA AGENTES

> *Arquivo modular correspondente: `CONTRATO_GOVERNANCE.md`*

# CONTRATO OFICIAL 09 — GOVERNANÇA ARQUITETURAL E REGRAS PARA AGENTES (`Governance`)

**Domínio Transversal:** Governança, Coexistência MUI $\to$ Nativo, Proteção de Ativos e Verificação Concreta
**Decisões Vinculadas:** `DEC-01` a `DEC-08`
**Status:** **ESPECIFICAÇÃO DE CONTRATO OFICIAL (Sem alteração em arquivos de produção nesta fase)**

---

## 1. Protocolo Obrigatório de 9 Itens para Qualquer Tarefa Futura de Implementação

A partir da homologação desta suíte de contratos, **nenhum agente de IA ou desenvolvedor está autorizado a iniciar uma tarefa de código no sistema visual ou nos componentes do DevOS** sem declarar explicitamente, antes da primeira edição, o **Manifesto de Tarefa de 9 Pontos**:

| # | Campo Obrigatório da Declaração | O que o Agente Deve Informar e Comprovar |
|---:|---|---|
| **1** | **Contrato(s) Utilizado(s)** | Quais documentos oficiais regem a mudança (ex.: `CONTRATO_GEOMETRY_ENGINE` Seção 5 + `CONTRATO_SURFACE_SYSTEM` Seção 4). |
| **2** | **Arquivos Alvo de Alteração** | Lista exata e fechada dos caminhos de arquivos que serão criados ou editados (respeitando `1 arquivo = 1 commit` do `AGENTS.md` quando houver commit). |
| **3** | **Dependências Afetadas** | Módulos internos importados, pacotes `package.json` envolvidos e comprovação de zero novas dependências acopladas a `@mui/*` ou `@emotion/*`. |
| **4** | **Consumidores Mapeados** | Todos os arquivos do repositório que importam direta ou indiretamente os símbolos alterados (verificado estaticamente via `depcruise` / busca AST). |
| **5** | **Garantia de Compatibilidade** | Como props legadas, atributos `data-testid` / `data-card-frame-id`, Light/Dark e `@media print` permanecem compatíveis. |
| **6** | **Plano de Testes** | Quais testes existentes (`vitest`, `tsc`, `eslint`, `depcruise`) serão executados e quais novos testes contratuais serão adicionados. |
| **7** | **Critério Objetivo de Conclusão** | Condições binárias mensuráveis que comprovam que a entrega cumpre 100% do contrato. |
| **8** | **Análise de Risco** | Efeitos colaterais potenciais (layout, contraste, WebKitGTK, bundle size, CSP Tauri) e como foram mitigados. |
| **9** | **Estratégia de Rollback** | Como reverter cirurgicamente a alteração caso qualquer verificador falhe, sem afetar arquivos vizinhos. |

### Proibições Invioláveis para Futuros Agentes
1. **Proibido inventar identificadores:** Nenhum agente pode criar um novo `CarbonVariant`, `data-zone`, `--surfaces-*`, `--gradients-*`, preset de raio ou variante de componente fora destes contratos sem primeiro propor adendo contratual e obter aprovação humana expressa.
2. **Proibido hexadecimais fora da SSOT:** Nenhum `#RRGGBB` de tema pode ser adicionado fora de `src/theme/theme-config.ts`.
3. **Proibido `calc(inherit ...)` e `style={{ color: 'white' }}`:** Raios concêntricos usam apenas CSS Custom Properties numéricas; cores de texto usam apenas `var(--surface-fg)` / `var(--surface-muted-fg)`.
4. **Proibido remover MUI antes de cumprir os Pré-requisitos de Fundação (Seção 2 abaixo).**

---

## 2. Pré-Requisitos Técnicos Obrigatórios Antes de Desligar Infraestrutura MUI

A auditoria sistêmica revelou **três armadilhas críticas de acoplamento oculto** no código atual. Qualquer agente que vá remover MUI de um componente ou da árvore raiz DEVE respeitar esta ordem estrita:

| Serviço Visual Atual Dependente do MUI | Onde Está no Código Hoje | Alternativa Nativa Homologada (A Construir ANTES da Remoção) |
|---|---|---|
| **1. Injeção Global de CSS Variables (`--palette-*`, `--surfaces-*`, `--borders-*`, `--gradients-*`, `--liquidGlass-*`, `--shadows-*`, `--customShadows-*`)** | `<ThemeVarsProvider>` de `@mui/material/styles` em `src/theme/theme-provider.tsx` | **`ThemeStyleSheetInjector` Nativo:** Gerador TS puro que lê `themeConfig` (`src/theme/theme-config.ts`), calcula `*Channel` com helper nativo de 3 linhas e injeta `<style id="devos-theme-vars">` com `:root, [data-color-scheme="light"]` e `[data-color-scheme="dark"]`. Durante a transição (*Strangler Fig*), ambos coexistem; `<ThemeVarsProvider>` só sai na última etapa quando houver `0` consumidores de `useTheme`/`sx`. |
| **2. Injeção das Variáveis de Fonte (`--font-primary`, `--font-secondary`, `--font-display`, `--font-orbitron`, `--font-monospace`)** | `MuiCssBaseline` em `src/theme/core/components/index.ts` (L38) | Declarar as 5 variáveis `--font-*` diretamente em `:root` no `src/global.css` (ou no `ThemeStyleSheetInjector`) **antes** de remover `<CssBaseline />`. |
| **3. Renderização de Ícones (`Iconify` — 87 arquivos consumidores, inclusive os 4 Cards "nativos" via `SurfaceCardHeader`!)** | `src/shared/components/iconify/iconify.tsx` usa `styled(Icon)` de `@mui/material/styles` + `sx` | Criar/desacoplar um **`NativeIcon` SVG puro** (consumindo o catálogo offline `icon-sets.ts` com `<svg>` HTML nativo, `width`/`height` via CSS e `color: currentColor`), zero Emotion/MUI! |
| **4. Acesso Direto Inseguro a `theme.vars.*` em Componentes Híbridos** | Ex.: `src/shared/components/abnt-document/PdfViewerLayout.tsx:330` (`theme.vars.borders.subtle` — causa uma das 6 falhas atuais do Vitest quando montado sem `ThemeVarsProvider`) | Migrar referências JS `theme.vars.X.Y` para strings CSS puras `'var(--X-Y)'`, que funcionam com ou sem `ThemeVarsProvider`! |

---

## 3. Regime `PROTECTED_DORMANT` (`DEC-06` — Arquivos Sem Consumidores Estáticos Ativos)

Os ~50 arquivos de código sem importadores estáticos de rota ativa e os 11 arquivos exercitados exclusivamente por suítes de teste (inventariados em `01_INVENTARIO_GERAL.md` da auditoria sistêmica) ficam sob proteção formal **`PROTECTED_DORMANT`**:

- **Famílias incluídas no regime `PROTECTED_DORMANT`:**
  - `src/shared/components/edger-lights/*` *(suíte `edger-lights.spec.ts` ativa — 4/4 verdes)*
  - `src/shared/components/blockchain-cube/*` *(suíte `blockchain-cube.spec.tsx` ativa — 5/5 verdes)*
  - `src/shared/components/block-mining-card/*` *(suíte `block-mining-card.spec.tsx` ativa — 3/3 verdes)*
  - `src/shared/components/cyber-card/*` e `src/shared/components/cyber-button/*`
  - `src/modules/identity/presentation/components/host-integrity-card.tsx`
  - Utilitários de UI reservados para ondas futuras: `upload/*`, `file-thumbnail/*`, `filters-result/*`, `progress-bar/*`, `search-not-found/*`, `svg-color/*`, `custom-dialog/confirm-dialog.tsx`, `actions/*`, `language-popover.tsx`, `notifications-drawer.tsx`, `searchbar.tsx`.
- **Regras de Governança:**
  1. **Proibido excluir, mover ou renomear** qualquer arquivo `PROTECTED_DORMANT` sem decisão explícita do responsável pelo produto.
  2. **Proibido gastar esforço de migração MUI $\to$ Nativo** nesses arquivos enquanto permanecerem desconectados das rotas ativas.
  3. **Gatilho de Revisão:** Quando uma feature futura solicitar o uso de um ativo `PROTECTED_DORMANT`, ele passará por triagem arquitetural para ser (a) promovido ao `Native Component System` sob os contratos oficiais ou (b) substituído por uma receita do `Visual Resolver`.

---

## 4. Teste de Fogo da Documentação: Respostas Rastreáveis às 5 Perguntas Concretas de Verificação

Para comprovar que esta suíte contratual elimina ambiguidades operacionais para qualquer futuro agente de IA, seguem as respostas diretas e auditáveis às **5 Perguntas de Verificação da Especificação**:

### Pergunta 1: *"Um novo agente vai criar um Card de dashboard. Ele sabe qual geometria usar, quais raios são permitidos, qual superfície utilizar e como determinar a cor do texto?"*
- **Resposta Documentada:** **SIM.**
  1. **Geometria (`CONTRATO_GEOMETRY_ENGINE` Seção 4):** Escolhe uma das 4 topologias oficiais — para card principal de dashboard com cabeçalho e corpo destacados, usa `double-slot` (`data-card-frame-id="01"`); para card compacto de indicadores abertos, usa `open-frame` (`data-card-frame-id="03"`).
  2. **Raios Permitidos (`CONTRATO_GEOMETRY_ENGINE` Seção 5.2):** Em `double-slot`, usa obrigatoriamente o **`Preset B`** (`--card-outer-radius: 20px`, `--card-outer-padding: 10px`, `--card-outer-border: 1px` $\to$ `--card-inner-radius: 9px`, ou `10px` se `border: 0px`) calculado via `calc()` com CSS Custom Properties numéricas. Em `open-frame`, usa o **`Preset C`** (`20px / 16px`, com ilhas internas em `Preset E: 12px`).
  3. **Superfície e Receita (`CONTRATO_VISUAL_PRESETS_RESOLVER` Seção 2):** Seleciona uma receita oficial como `carbon-frame-glass-slots` (`root` em `surface-carbon-dark` + slots em `surface-glass-on-dark`) ou `institutional-solid` (`surface-primary`).
  4. **Cor do Texto (`CONTRATO_SURFACE_SYSTEM` Seções 3 e 4):** Nunca define cor literal nem lê `isDark`; aplica `color: var(--surface-fg, var(--palette-text-primary))` para textos/títulos e `color: var(--surface-muted-fg, var(--palette-text-secondary))` para subtítulos, garantindo contraste AAA tanto em Light/Dark quanto preto-no-branco em `@media print`.

### Pergunta 2: *"Um novo agente vai adicionar uma textura de carbono. Ele sabe como cadastrar o identificador, qual renderer utilizar, quais parâmetros são permitidos e como evitar quebrar as 21 variantes existentes?"*
- **Resposta Documentada:** **SIM.**
  1. **Proteção das 21 Variantes (`DEC-01` + `CONTRATO_MATERIAL_TEXTURE_ENGINE` Seção 2.1):** Os 21 IDs existentes em `src/theme/types.ts` são imutáveis e jamais podem ser renomeados ou removidos.
  2. **Cadastro Aditivo Governado (`CONTRATO_GOVERNANCE` Seção 1 + `DEC-01`):** Exige aprovação prévia de contrato, seguida de adição simultânea em: (a) união `ThemeCarbonVariant` (`types.ts`), (b) mapa `CARBON_RECIPES` do renderer paramétrico (`Material & Texture Engine`, evoluído de `src/theme/core/mixins/background.ts`) usando exclusivamente os 9 papéis cromáticos de `themeConfig.carbonTexture.{dark|light}` (`deep`, `base`, `fiberA`, `fiberB`, `mid`, `highlight`, `gold`, `goldLight`, `goldDark` — zero hexadecimais no SVG!) e (c) suíte contratual `G.20` (`theme-system-phase1.spec.tsx`) + inspeção na Bancada 3 do `Visual Lab`.
  3. **Parâmetros Permitidos (`CONTRATO_MATERIAL_TEXTURE_ENGINE` Seção 2.2):** Apenas `variant`, `weaveSize` (`4`–`24`, default `8`), `gloss` (`number` `0..1`, default `0.18`) e `scheme` (`'dark' | 'light'`), servidos via cache determinístico de Data URI (`${variant}:${scheme}`).

### Pergunta 3: *"Um agente vai implementar Liquid Glass. Ele sabe quais variáveis já existem, como funciona a transparência, quais fallbacks são necessários e como o efeito deve reagir ao Light/Dark?"*
- **Resposta Documentada:** **SIM.**
  1. **Variáveis Canônicas Existentes (`CONTRATO_THEME_FOUNDATION` Seção 3.1):** Consome exclusivamente `--liquidGlass-blur`, `--liquidGlass-background`, `--liquidGlass-boxShadow`, `--liquidGlass-rimBackground`, `--liquidGlass-rimBoxShadow` e `--liquidGlass-innerRimBackground` (além de `--surfaces-glassOverlay` para sub-camadas sem segundo blur).
  2. **Transparência, Camadas e Limite de Blur (`CONTRATO_MATERIAL_TEXTURE_ENGINE` Seção 3):** Estrutura de 3 camadas (host translúcido + `::before` inner rim + `::after` conic rim com `-webkit-mask-composite: xor; mask-composite: exclude;`), respeitando o limite máximo de `2` `backdrop-filter` aninhados e proibindo `backdrop-filter` por linha em listas roláveis longas no WebKitGTK.
  3. **Reação ao Light/Dark (`CONTRATO_SURFACE_SYSTEM` Seção 4 + `Resolver` R-02):** Sobre o fundo da página usa `surface-glass` (`--surface-fg: var(--palette-text-primary)` escuro no Light, claro no Dark); sobre chassi de carbono escuro usa `surface-glass-on-dark` (`--surface-fg: var(--palette-grey-200)`).
  4. **Fallbacks Obrigatórios (`CONTRATO_SURFACE_SYSTEM` Seções 5 e 6):** Opacidade elevada ($\ge 0.92$) se `@supports not (backdrop-filter: blur(1px))`, conversão para `--surfaces-elevated` opaco sob `prefers-reduced-transparency: reduce`, e fundo branco puro com texto `rgb(0 0 0)` sob `@media print`.

### Pergunta 4: *"Um agente vai construir um botão físico estilizado. Ele sabe a diferença entre botão de ação, switch e indicador LED?"*
- **Resposta Documentada:** **SIM (`CONTRATO_NATIVE_COMPONENT_SYSTEM` Seção 4).**
  1. **`NativeHardwareKey` (Botão de Ação Momentânea):** `<button type="button">`, dispara comando pontual em clique/`Enter`/`Space` e retorna ao repouso ao soltar.
  2. **`NativeHardwareSwitch` (Chave Comutadora Biestável):** `<button type="button" role="switch" aria-checked={checked}>`, alterna e retém estado booleano persistente (`on`/`off`) anunciado ao leitor de tela.
  3. **`NativeLED` (Indicador de Telemetria):** `<span>` puramente informativo (`role="status"` ou `aria-hidden="true"` quando rotulado ao lado), **não-interativo, sem `onClick` e não-focável por `Tab`**, respeitando `prefers-reduced-motion` em pulsos. Os três podem compartilhar acabamentos `Hardware Finishes`, mas nunca misturam semântica HTML ou comportamento!

### Pergunta 5: *"Um agente vai retirar MUI de um componente. Ele sabe quais serviços visuais ainda dependem dessa infraestrutura e qual é a alternativa homologada?"*
- **Resposta Documentada:** **SIM (`CONTRATO_GOVERNANCE` Seção 2 + `CONTRATO_THEME_FOUNDATION` Seção 2).**
  - O agente sabe que **não pode desligar `<ThemeVarsProvider>` nem `<CssBaseline />`** antes que estejam ativos: (1) o `ThemeStyleSheetInjector` nativo emitindo todas as CSS Variables de `themeConfig`, (2) as 5 variáveis `--font-*` em `:root` no CSS global, (3) o componente `NativeIcon` substituindo `Iconify` (que hoje acopla Emotion/MUI até nos cards nativos) e (4) a troca de acessos JS `theme.vars.*` (como em `PdfViewerLayout.tsx:330`) por strings CSS `'var(--*)'`. Enquanto migra um componente individual, ele substitui `Box`/`Stack`/`Typography`/`sx` por HTML5 semântico + classes/variáveis canônicas do `CONTRATO_THEME_FOUNDATION` e `CONTRATO_SURFACE_SYSTEM`.



---

# PARTE XII — MATRIZ DE COMPATIBILIDADE DE CONTRATOS (INTEGRAL)

> *Arquivo modular correspondente: `CONTRACT_COMPATIBILITY_MATRIX.csv`*

# MATRIZ DE COMPATIBILIDADE COMPLETA (`CONTRACT_COMPATIBILITY_MATRIX.csv`)

| Identificador | Contrato | Código atual | Situação | Decisão | Compatibilidade |
|---|---|---|---|---|---|
| twill-2x2 | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L174 + background.ts L288 | CONFIRMADO_NO_CODIGO_E_TESTE (ativo em 5 arquivos + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| plain-1x1 | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L175 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| twill-45-bias | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L176 + background.ts L307 | CONFIRMADO_NO_CODIGO_E_TESTE (inspecionar subpixel no Lab) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| honeycomb-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L177 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| hybrid-i-pattern | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L178 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| gold-weave | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L179 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| satin-5hs | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L180 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar; não confundir com satin-5h) | 100% Retrocompatível |
| forged-carbon | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L181 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar; não confundir com forged-random) | 100% Retrocompatível |
| spread-tow | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L182 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| chevron-v | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L183 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| unidirectional-ud | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L184 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar; não abreviar para unidirectional) | 100% Retrocompatível |
| dry-carbon-matte | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L185 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| knurled-diamond-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L186 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| triaxial-isogrid-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L187 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| isometric-cube-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L188 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| dragon-scale-armor-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L189 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| perforated-acoustic-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L190 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| micro-obsidian-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L191 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| twill-epoxy-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L192 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| carbon-gold-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L193 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar no catálogo V1) | 100% Retrocompatível |
| hex-honeycomb-3d | CONTRATO_MATERIAL_TEXTURE_ENGINE | src/theme/types.ts L194 + background.ts | CONFIRMADO_NO_CODIGO_E_TESTE (disponível + G.20) | DEC-01 (Congelar; não abreviar para hex-honeycomb) | 100% Retrocompatível |
| 18 IDs divergentes (satin-5h; forged-random; hex-honeycomb; twill-1x1; etc.) | CONTRATO_MATERIAL_TEXTURE_ENGINE | Inexistentes no repositório | DIVERGENCIA_DOCUMENTAL_RESOLVIDA | DEC-01 (Proibidos sem cadastro formal aditivo; zero equivalência presumida) | Rejeitados como aliases implícitos |
| palette.primary (#F0B90B Gold) | CONTRATO_THEME_FOUNDATION | src/theme/theme-config.ts L156-163 | CONFIRMADO_NO_CODIGO | DEC-02 (Preservar Ouro Institucional intacto em primary) | 100% Retrocompatível |
| palette.warning (separação semântica #F59E0B) | CONTRATO_THEME_FOUNDATION | src/theme/theme-config.ts L188-195 (ainda #F0B90B no código até Etapa A) | HOMOLOGADA_V1.0_AGUARDANDO_IMPLEMENTACAO | DEC-02 APROVADA (Alternativa A #F59E0B; ouro=identidade e âmbar=atenção) | 100% Compatível com tokens --palette-warning-* |
| primaryColorPresets / PRIMARY_COLOR | CONTRATO_THEME_FOUNDATION | src/theme/with-settings/color-presets.ts + settings/index.ts L138 | CONFIRMADO_NO_CODIGO (normalizado para default em runtime) | DEC-03 (Preservar subordinado ao SSOT theme-config.ts) | 100% Retrocompatível |
| data-zone=root | CONTRATO_GEOMETRY_ENGINE | Ausente em src/ (README usava outer-shell) | PROPOSTA_DE_CONTRATO | DEC-04 (Vocabulário oficial fechado de 7 zonas) | Aditivo (preserva data-card-frame-id) |
| data-zone=inlay | CONTRATO_GEOMETRY_ENGINE | Ausente em src/ (README usava inlay-frame) | PROPOSTA_DE_CONTRATO | DEC-04 (Exclusivo para TripleChassisSpec) | Aditivo |
| data-zone=header | CONTRATO_GEOMETRY_ENGINE | Ausente em src/ (README usava header-slot) | PROPOSTA_DE_CONTRATO | DEC-04 (Vocabulário oficial fechado de 7 zonas) | Aditivo |
| data-zone=divider | CONTRATO_GEOMETRY_ENGINE | Ausente em src/ | PROPOSTA_DE_CONTRATO | DEC-04 (Vocabulário oficial fechado de 7 zonas) | Aditivo |
| data-zone=callout | CONTRATO_GEOMETRY_ENGINE | Ausente em src/ (usado sem data-zone em divider-surface-card.tsx) | PROPOSTA_DE_CONTRATO | DEC-04 (Ilha interna destacada) | Aditivo |
| data-zone=body | CONTRATO_GEOMETRY_ENGINE | Ausente em src/ (README usava body-slot) | PROPOSTA_DE_CONTRATO | DEC-04 (Vocabulário oficial fechado de 7 zonas) | Aditivo |
| data-zone=footer | CONTRATO_GEOMETRY_ENGINE | Ausente em src/ (README usava footer-slot) | PROPOSTA_DE_CONTRATO | DEC-04 (Vocabulário oficial fechado de 7 zonas) | Aditivo |
| double-slot (card-frame-id 01) | CONTRATO_GEOMETRY_ENGINE | src/shared/components/cards/double-slot-card.tsx | CONFIRMADO_NO_CODIGO | DEC-04 (Topologia oficial #01 + Preset B) | 100% Retrocompatível (ajuste concêntrico 10px->9px com borda 1px) |
| header-slot (card-frame-id 02) | CONTRATO_GEOMETRY_ENGINE | src/shared/components/cards/header-slot-card.tsx | CONFIRMADO_NO_CODIGO | DEC-04 (Topologia oficial #02 + Preset B) | 100% Retrocompatível |
| open-frame (card-frame-id 03) | CONTRATO_GEOMETRY_ENGINE | src/shared/components/cards/open-frame-card.tsx | CONFIRMADO_NO_CODIGO | DEC-04 (Topologia oficial #03 + Preset C) | 100% Retrocompatível |
| divider-surface (card-frame-id 04) | CONTRATO_GEOMETRY_ENGINE | src/shared/components/cards/divider-surface-card.tsx | CONFIRMADO_NO_CODIGO | DEC-04 (Topologia oficial #04 + Preset C) | 100% Retrocompatível |
| preset-a (24px / p:12px / in:12px\|11px) | CONTRATO_GEOMETRY_ENGINE | Definido documentalmente | PROPOSTA_DE_CONTRATO | DEC-04 (Escala Hero/Modal via Custom Properties numéricas) | Compatível |
| preset-b (20px / p:10px / in:10px\|9px) | CONTRATO_GEOMETRY_ENGINE | Usado hardcoded em DoubleSlotCard e HeaderSlotCard | CONFIRMADO_NO_CODIGO | DEC-04 (Padrão oficial de Cards Slotados) | 100% Compatível |
| preset-c (20px / p:16px / perimetral:4px\|3px / ilha:12px) | CONTRATO_GEOMETRY_ENGINE | Usado em OpenFrameCard e DividerSurfaceCard | DIVERGENCIA_RESOLVIDA | DEC-04 (Diferencia slot perimetral 4px de ilha interna 12px; pendente homologação) | 100% Compatível com layout atual |
| preset-d (16px / p:8px / in:8px\|7px) | CONTRATO_GEOMETRY_ENGINE | Usado parcialmente em popovers/sub-cards | PROPOSTA_DE_CONTRATO | DEC-04 (Escala secundária oficial) | Compatível |
| preset-e (12px / p:6px / in:6px\|5px) | CONTRATO_GEOMETRY_ENGINE | Usado em ilhas internas de OpenFrameCard/DividerSurfaceCard | CONFIRMADO_NO_CODIGO | DEC-04 (Escala micro-card/callout oficial) | 100% Compatível |
| triple-chassis (24px -> 16px -> 10px) | CONTRATO_GEOMETRY_ENGINE | Documentado em src/theme/README.md L278 | PROPOSTA_DE_CONTRATO | DEC-04 (Contrato TripleChassisSpec separado dos Presets A-E) | Compatível |
| --surfaces-primary..glassOverlay (7 vars) | CONTRATO_THEME_FOUNDATION | src/theme/theme-config.ts L254-273 + palette.ts | CONFIRMADO_NO_CODIGO_E_TESTE | DEC-05 (Congelar nomes reais existentes) | 100% Retrocompatível |
| --borders-subtle..lightHighlight (5 vars) | CONTRATO_THEME_FOUNDATION | src/theme/theme-config.ts L281-292 + palette.ts | CONFIRMADO_NO_CODIGO_E_TESTE | DEC-05 (Congelar nomes reais existentes) | 100% Retrocompatível |
| --gradients-primary..goldAccentLine (5 vars) | CONTRATO_THEME_FOUNDATION | src/theme/theme-config.ts L315-329 + palette.ts | CONFIRMADO_NO_CODIGO_E_TESTE | DEC-05 (Congelar nomes reais existentes) | 100% Retrocompatível |
| --liquidGlass-blur..innerRimBackground (6 vars) | CONTRATO_THEME_FOUNDATION | src/theme/theme-config.ts L337-387 + global.css | CONFIRMADO_NO_CODIGO_E_TESTE | DEC-05 (Congelar nomes reais existentes) | 100% Retrocompatível |
| --font-primary..monospace (5 vars) | CONTRATO_THEME_FOUNDATION | src/theme/core/typography.ts + MuiCssBaseline | CONFIRMADO_NO_CODIGO (acoplado a MuiCssBaseline) | DEC-05 (Preservar nomes; migrar injeção para CSS nativo antes de remover MUI) | 100% Retrocompatível |
| --surfaces-card; --surfaces-tooltip; --gradients-goldBullion; --gradients-goldRadial; --palette-text-inverse; --font-mono | CONTRATO_THEME_FOUNDATION | Inexistentes no código | DIVERGENCIA_DOCUMENTAL_RESOLVIDA | DEC-05 (Nomes fantasmas proibidos; usar equivalentes reais da tabela canônica) | Proibidos |
| --surface-bg; --surface-fg; --surface-muted-fg; --surface-border; --surface-shadow; --surface-overlay | CONTRATO_SURFACE_SYSTEM | Inexistentes hoje (cards usam color white inline) | PROPOSTA_DE_CONTRATO | DEC-07 (Escopo CSS local por zona alimentado por tokens reais + reset @media print) | 100% Compatível via fallback var(--surface-fg |  var(--palette-text-primary)) |
| surface-glass vs surface-glass-on-dark | CONTRATO_SURFACE_SYSTEM | Misturados em double-slot-card.tsx L74-79 | PROPOSTA_DE_CONTRATO | DEC-07 + Resolver R-02 (Separa vidro sobre canvas Light/Dark de vidro sobre carbono escuro) | Corrige contraste Light Mode e bug @media print |
| Arquivos sem consumidores estáticos (~50 arq. + 11 só em testes) | CONTRATO_GOVERNANCE | src/shared/components/{edger-lights;cyber-card;blockchain-cube;upload;...} | CONFIRMADO_NO_CODIGO_E_TESTE | DEC-06 (Regime PROTECTED_DORMANT: proibido excluir ou migrar sem demanda) | 100% Preservado |
| Crystal Deck (20 identificadores de facetas) | CONTRATO_OPTICAL_EFFECTS | Arquivos-fonte ainda não entregues no repositório | PENDENTE_RECEBIMENTO_CATALOGO | Preservar literalmente os 20 IDs na entrega; tratar IOR como escalar artístico | Aditivo futuro |
| 3D Keycap Deck (20 variações de hardware) | CONTRATO_MATERIAL_TEXTURE_ENGINE | Arquivos-fonte ainda não entregues no repositório | PENDENTE_RECEBIMENTO_CATALOGO | Catalogar os 20 IDs como HardwareFinishId desacoplados da semântica HTML | Aditivo futuro |
| NativeCard; NativeButton; NativeBadge; NativeNotification; NativeDivider; NativeText | CONTRATO_NATIVE_COMPONENT_SYSTEM | Parcialmente iniciados (4 cards com acoplamento transitivo a Iconify/Emotion) | PROPOSTA_DE_CONTRATO | Contratos HTML5 + ARIA + teclado + zero MUI/Emotion (exige NativeIcon) | Evolução compatível |
| NativeHardwareKey vs NativeHardwareSwitch vs NativeLED | CONTRATO_NATIVE_COMPONENT_SYSTEM | Inexistentes no repositório | PROPOSTA_DE_CONTRATO | Separação estrita: <button> ação vs role=switch persistente vs <span> telemetria não-focável | Aditivo futuro |
| Iconify -> NativeIcon | CONTRATO_GOVERNANCE | src/shared/components/iconify/iconify.tsx (usa MUI styled/Emotion em 87 arq.) | BLOQUEADOR_DE_INDEPENDENCIA_MUI | Pré-requisito obrigatório antes de declarar componentes 100% nativos ou remover Emotion | Transição controlada |
| ThemeStyleSheetInjector | CONTRATO_THEME_FOUNDATION | Hoje acoplado a <ThemeVarsProvider> do MUI | BLOQUEADOR_DE_INDEPENDENCIA_MUI | Construir emissor nativo de CSS Variables a partir de themeConfig antes de remover MUI | Coexistência Strangler Fig |
| Visual Lab (/devos/visual-lab) | CONTRATO_VISUAL_LAB | Inexistente no repositório | PROPOSTA_DE_CONTRATO | DEC-08 (Alternativa A inicial: exclusivo em import.meta.env.DEV com React.lazy; 0 bytes em release) | 100% Compatível com edition-navigation.spec.ts |



---

# PARTE XIII — DECISÕES ABERTAS E PROPOSTA DE INTEGRAÇÃO DOCUMENTAL (OD-01 A OD-06)

> *Arquivo modular correspondente: `OPEN_DECISIONS.md`*

# OPEN DECISIONS & DOCUMENT INTEGRATION PROPOSAL (`OPEN_DECISIONS.md`)

**Propósito:** Registrar com transparência absoluta todas as deliberações humanas pendentes, recebimentos de catálogos externos necessários e propostas formais de atualização documental **antes que qualquer arquivo de produção do repositório `DevOS-Desktop` seja modificado**.

---

## 1. Decisões Abertas que Aguardam Homologação Humana Expressa

| ID | Tema Vinculado | O que Já Está Resolvido Tecnicamente | O que Depende de Decisão / Entrega Humana | Recomendação Arquitetural |
|---|---|---|---|---|
| **`OD-01`** | **`DEC-02` + Paleta & Tipografia V1.0 (`1-A` a `15-A`)** | **HOMOLOGADA EM `2026-12-03`:** Escala Âmbar **Alternativa A (`#F59E0B`)** fechada para `warning`, `#F0B90B` exclusivo em `primary` (*ouro = identidade; âmbar = atenção*), rampa Obsidian, fundos Light/Dark e as 4 famílias tipográficas locais (`Public Sans Variable`, `Barlow`, `Orbitron`, `Liberation Mono`) consolidadas como Especificação V1.0. | **Concluída em nível de especificação** (implementação no código aguarda autorização de início da **Etapa A**). | **FECHADA (`V1.0`).** |
| **`OD-02`** | **`DEC-04` — Homologação do Detalhamento do `Preset C` e `TripleChassisSpec`** | Equação concêntrica via CSS Custom Properties numéricas definida; vocabulário fechado de 7 `data-zone` especificado. | Confirmar formalmente a regra dupla do `Preset C` (`20px / padding 16px`): `4px`/`3px` caso exista slot perimetral colado às quinas vs `12px` (`Preset E`) para ilhas internas destacadas (`callout` / field-boxes), mantendo `TripleChassisSpec` (`24 -> 16 -> 10`) como contrato separado. | **Aprovar integralmente** conforme especificado em `CONTRATO_GEOMETRY_ENGINE.md` Seções 5.3 e 6. |
| **`OD-03`** | **Catálogo Externo `Crystal Deck` (`20` Facetas Ópticas)** | Contrato estrutural de camadas decorativas, restrições WebKit2GTK e tratamento de `IOR` como escalar artístico já definidos em `CONTRATO_OPTICAL_EFFECTS.md`. | **Entrega dos arquivos-fonte do mostruário `Crystal Deck`** para extração e congelamento literal dos seus **20 identificadores originais** (evitando qualquer invenção de nomes provisórios). | Aguardar disponibilização do mostruário antes de tipar `CrystalFacetId`. |
| **`OD-04`** | **Catálogo Externo `3D Keycap Deck` (`20` Acabamentos de Hardware)** | Separação semântica `HardwareKey` vs `HardwareSwitch` vs `LED` e anatomia óptica `HardwareFinish` já definidas em `CONTRATO_MATERIAL_TEXTURE_ENGINE.md` e `CONTRATO_NATIVE_COMPONENT_SYSTEM.md`. | **Entrega dos arquivos-fonte do mostruário `3D Keycap Deck`** para extração literal dos seus **20 identificadores de acabamento (`HardwareFinishId`)**. | Aguardar disponibilização do mostruário antes de tipar `HardwareFinishId`. |
| **`OD-05`** | **Homologação Final do Pacote `DEC-01` a `DEC-08`** | Todas as 8 decisões foram investigadas no código real, documentadas com os 12 campos exigidos em `ARCHITECTURAL_DECISIONS.md` e convergentes com a revisão arquitetural externa. | Chancelar formalmente a transição de status das decisões (`DEC-01` a `DEC-08`) de *"Proposta convergente"* para **"APROVADA"**. | Aprovar o pacote completo adotando a **Alternativa A (`#F59E0B`)** em `DEC-02` e mantendo `OD-03`/`OD-04` aguardando os mostruários. |
| **`OD-06`** | **Integração Documental em `docs/architecture/visual-system/` e Revisão Cirúrgica de `src/theme/README.md`** | Mapeadas todas as 5 divergências pontuais em `src/theme/README.md` e verificado que não há colisão com os 6 arquivos atuais de `docs/architecture/`. | Autorizar a cópia dos contratos homologados para `docs/architecture/visual-system/` e a aplicação das **5 correções cirúrgicas** listadas na Seção 2.2 em `src/theme/README.md`. | Aprovar promoção documental na abertura da **Etapa A**, eliminando imediatamente a divergência documental (`P0-03`). |

---

## 2. Estratégia Proposta de Integração Documental no Repositório (Sem Duplicação)

### 2.1. Avaliação da Documentação Existente no Repositório (`CONFIRMADO NO CÓDIGO`)
A inspeção de `/home/sandro/Área de trabalho/App Desktop/DevOS-Desktop/docs/architecture/` encontrou 6 arquivos voltados exclusivamente à arquitetura limpa de módulos e IPC Tauri (`ADR-001-clean-architecture-boundaries.md`, `FRONTEND_CLEAN_ARCHITECTURE.md`, `LAYER_OWNERSHIP_MATRIX.md`, `MIGRATION_PLAN.md`, `PHASE6_FINAL_SUMMARY.md`, `SNAPSHOT_METRICS.md`). **Não existe hoje nenhum diretório `docs/architecture/visual-system/`**, logo não há colisão com ADRs existentes.

Já em `src/theme/README.md` (396 linhas), existe uma documentação operacional da Fase 1 que está **alinhada aos 21 IDs de carbono**, mas contém **5 divergências importantes** em relação aos novos contratos oficiais.

### 2.2. Plano de Promoção Documental (Sujeito a Autorização Expressa)
1. **Promoção dos Contratos Oficiais:** Após aprovação humana desta Fase 2/3, copiar os arquivos canônicos de `DEVOS_VISUAL_CONTRACTS/` para **`docs/architecture/visual-system/`** dentro do repositório, servindo como referência normativa permanente para humanos e agentes.
2. **Enxugamento e Alinhamento Cirúrgico de `src/theme/README.md` (Não Sobrescrito Silenciosamente):** Em vez de duplicar contratos inteiros dentro de `src/theme/README.md`, manter `src/theme/README.md` como guia rápido do diretório `src/theme/` apontando para `docs/architecture/visual-system/`, aplicando apenas as **5 correções pontuais propostas abaixo**:

| Trecho Atual em `src/theme/README.md` | Problema / Divergência Comprovada | Alteração Proposta para Aprovação |
|---|---|---|
| **Linha 48** (`color-presets.ts — Presets normalizados para 'default'`) | Omite que `preset1..preset5` ainda contêm 25 hexadecimais legados e podem ser lidos por `applySettingsToTheme`. | Atualizar descrição conforme `DEC-03`: documentar que o runtime normaliza `'default'`, mas o arquivo é preservado como seletor subordinado ao SSOT `theme-config.ts` (proibido receber novos hexadecimais). |
| **Seção de Paleta (`warning` = `#F0B90B`)** | Reproduz a colisão `warning === primary` sem registrar a separação semântica nem o ajuste WCAG AA. | Atualizar após homologação de `OD-01` (`DEC-02`) com a escala Âmbar aprovada. |
| **Linhas 263, 342, 355, 376** (`data-zone="outer-shell"`, `"inlay-frame"`, `"header-slot"`, `"body-slot"`, `"footer-slot"`) | Vocabulário antigo incompatível com `DEC-04`. | Substituir pelo vocabulário oficial fechado de **7 zonas**: `root`, `inlay`, `header`, `divider`, `callout`, `body`, `footer`. |
| **Linhas 264, 329–360** (Raios fixos hardcoded `'24px'`, `'16px'`, `'10px'` inline) | Não demonstra o contrato de CSS Custom Properties numéricas explícitas (`--chassis-*` / `--card-outer-*`) com `calc()`. | Atualizar o exemplo da Seção 8.3 para usar o contrato `TripleChassisSpec` / `Preset B` via variáveis numéricas explícitas. |
| **Linhas 277, 284, 362, 385** (`SurfaceCardHeader` rotulado como `"Zero MUI"` + `color: 'var(--palette-common-white)'` inline) | (a) `SurfaceCardHeader` importa `Iconify` (Emotion/MUI); (b) `color: white` inline causa o bug de impressão branco-no-branco (`DEC-07`). | Substituir `color: 'var(--palette-common-white)'` pelo contrato `var(--surface-fg)` (`DEC-07`) e adicionar nota explícita sobre o pré-requisito `NativeIcon` antes de atestar pureza Zero-MUI. |

---

## 3. Referência ao Plano Mestre Unificado de Aplicação e Atualização (`Etapas A` a `H`)

A sequência operacional completa — reconciliando os **3 Movimentos Imediatos**, a correção dos **4 problemas `P0`** (`P0-01` a `P0-04`), a mitigação dos **5 riscos `P1`**, o saneamento das **6 falhas preexistentes do Vitest** e as **8 Etapas (`A` a `H`)** sob a estratégia *Strangler Fig* — encontra-se consolidada integralmente em `PLANO_MESTRE_APLICACAO_E_ATUALIZACAO.md` (e incluída na Parte XIV do dossiê unificado).



---

# PARTE XIV — PLANO MESTRE DE APLICAÇÃO E ATUALIZAÇÃO (ETAPAS A A H)

> *Arquivo modular correspondente: `PLANO_MESTRE_APLICACAO_E_ATUALIZACAO.md`*

# PLANO MESTRE DE APLICAÇÃO E ATUALIZAÇÃO (`Etapas A` a `H`)

**Status:** **PLANO OPERACIONAL CONSOLIDADO PÓS-ANÁLISE EXTERNA (Aguardando homologação de `DEC-01..08` / `OD-01..06` para início da execução)**
**Estratégia de Engenharia:** *Strangler Fig* (Coexistência controlada Nativo + MUI até `0` consumidores legados, seguida de desligamento seguro)
**Governança de Commits (`AGENTS.md`):** `1 arquivo = 1 commit atômico` + registro em `audit/git-change-log.csv`

---

## 1. Esclarecimento Técnico do Estado Atual do Repositório Git (Pós-1º de Dezembro)

A análise externa observou corretamente que o relatório `21_VALIDACAO_DO_BASELINE.md` foi registrado em **1º de dezembro** com 23 arquivos modificados e 10 não rastreados, recomendando conferir o estado do Git antes de qualquer nova alteração.

**Situação Real Verificada em `2026-12-03` (`CONFIRMADO NO GIT`):**
- Logo após a validação SHA-256 de 1º de dezembro, mediante autorização expressa do usuário e seguindo estritamente o `AGENTS.md` (`1 arquivo = 1 commit`), aqueles **33 arquivos pendentes** mais os relatórios de auditoria e o `audit/git-change-log.csv` foram consolidados em **36 commits atômicos (`76fe0c0`..`f1985d4`)** e enviados (`git push`) para `origin/feat/phase1-theme-system-consolidation`.
- **Estado atual da árvore (`git status -sb`):** **100% limpa** (`HEAD === origin/feat/phase1-theme-system-consolidation === f1985d493265c91fa5d197937d9bf375e69af4f3`). Nenhum byte de código-fonte foi alterado desde os testes de `21_VALIDACAO_DO_BASELINE.md`.
- **Ação Preventiva Obrigatória no Movimento 2 (Pré-Etapa A):** Antes de editar o primeiro arquivo na Etapa A, reexecutar a bateria rápida de verificação (`git status`, `depcruise`, `eslint`, `tsc --noEmit` e `vitest run --no-cache`) sobre `f1985d4` para carimbar o ponto de partida exato.

---

## 2. Os Três Movimentos Imediatos de Transição (Homologação $\to$ Preparação $\to$ Onda 1)

| Movimento | Objetivo | Escopo Exato | Condição de Passagem |
|---|---|---|---|
| **Movimento 1 — Homologação Arquitetural** *(estágio atual)* | Fechar as decisões humanas pendentes (`DEC-01` a `DEC-08` e `OD-01` a `OD-06`). | Confirmar **Alternativa A (`#F59E0B`)** para `DEC-02` (`warning`), ratificar `DEC-01..08` e `Preset C` (`OD-02`), manter `OD-03`/`OD-04` abertos aguardando os arquivos de `Crystal Deck` e `3D Keycap Deck`, e autorizar `OD-06` (promoção documental). | Chancela expressa do usuário no chat. |
| **Movimento 2 — Preparação e Saneamento Crítico (`Etapa A`)** | Estabilizar 100% do baseline técnico, promover os contratos oficiais e eliminar os 4 problemas `P0` e os bugs reais apontados pelo Vitest sem tocar nos arquivos `PROTECTED_DORMANT`. | Revalidar baseline em `f1985d4`, publicar `docs/architecture/visual-system/`, alinhar `src/theme/README.md` (`P0-03`), corrigir `P0-01`, `P0-02`, `P0-04` e sanear as falhas do Vitest (`PdfViewerLayout.tsx:330`, `webgl-detector.ts` e suítes defasadas). | `depcruise`, `eslint`, `tsc` e `vitest` **100% verdes (`0` falhas)**. |
| **Movimento 3 — Independência da Fundação Visual (`Etapa B` / Onda 1)** | Tornar a geração de CSS Variables, tipografia, ícones e camada `src/theme` 100% autônoma do MUI/Emotion, mantendo coexistência transparente para os módulos legados. | Construir `ThemeStyleSheetInjector` nativo, mover `--font-*` para `:root` nativo, criar `NativeIcon` (desacoplando `SurfaceCardHeader` do Emotion) e remover dependências invertidas de `src/theme` para `src/shared` / `src/components/settings`. | Componentes nativos renderizam idênticos com ou sem `<ThemeVarsProvider>`; zero violações em `depcruise`. |

---

## 3. Mapa Rastreável de Correção dos Problemas `P0`, Riscos `P1` e Falhas do Vitest

### 3.1. Os 4 Problemas `P0` (Resolução Imediata na `Etapa A`)

| ID | Problema Comprovado | Localização Exata | Solução Técnica Homologada | Etapa |
|---|---|---|---|---|
| **`P0-01`** | Shorthand `{ background: frameBackground }` sobrescreve e apaga o `backgroundImage` (SVG Data URI) da textura de carbono quando `frameBackground` é informado. | `src/shared/components/cards/double-slot-card.tsx` (L104) | Quando `isCarbonFrame` estiver ativo, jamais aplicar shorthand `background` sobre `carbonCss`; usar `backgroundColor` apenas como fallback de substrato ou restringir `frameBackground` à moldura/canaleta sem destruir `backgroundImage`. | **Etapa A** |
| **`P0-02`** | Texto branco invisível sobre papel branco durante impressão (`@media print` zera o fundo para `#FFF`, mas mantém `style={{ color: 'var(--palette-common-white)' }}` inline). | `src/global.css` (L160–168) e os 4 cards em `src/shared/components/cards/*.tsx` | Remover `color: 'var(--palette-common-white)'` inline dos cards, migrar para `color: var(--surface-fg)` via classe de superfície (`DEC-07`) e adicionar reset `--surface-fg: rgb(0 0 0) !important; color: rgb(0 0 0) !important;` em `@media print`. | **Etapa A** |
| **`P0-03`** | Divergência entre identificadores/zonas na documentação interna (`outer-shell`, `color: white` inline, omissão sobre `Iconify`). | `src/theme/README.md` (L48, L263, L277–395) | Promover os contratos homologados para `docs/architecture/visual-system/` e aplicar as 5 correções cirúrgicas de `OD-06` em `src/theme/README.md`. | **Etapa A** |
| **`P0-04`** | Colisão semântica `palette.warning === palette.primary` (`#F0B90B`) + reprovação WCAG AA (`2.90:1`) de `warning.dark` (`#B78103`) em Light Mode. | `src/theme/theme-config.ts` (L188–195) + `divider-surface-card.tsx` (L91) | Aplicar a escala homologada da `DEC-02` (**Alternativa A recomendável:** `lighter: #FEF3C7`, `light: #FBBF24`, `main: #F59E0B`, `dark: #92400E` `7.09:1`, `darker: #5C2808`, `contrastText: #0B0E11`) e ajustar o filete institucional do `callout` biográfico para `--palette-primary-main`. | **Etapa A** |

### 3.2. Os 5 Riscos Estruturais `P1` (Ordem de Resolução `Etapas A` $\to$ `C`)

| Risco `P1` | Causa Raiz no Código | Mitigação Arquitetural Programada | Etapa |
|---|---|---|---|
| **P1-01 — Dependência das CSS Variables em relação ao MUI** | `<ThemeVarsProvider>` injeta `--palette-*`, `--surfaces-*`, etc.; `MuiCssBaseline` injeta `--font-*`. | Criar `ThemeStyleSheetInjector` TS puro lendo `themeConfig` + helper nativo `toRgbChannel` (3 linhas, sem `minimal-shared`) + declarar `--font-*` nativamente. Manter `<ThemeVarsProvider>` em paralelo até a Etapa G. | **Etapa B** |
| **P1-02 — Acoplamento transitivo do `Iconify` ao Emotion** | `SurfaceCardHeader` importa `Iconify` (`styled(Icon)` de `@mui/material/styles`). | Criar `NativeIcon` (`<svg>` HTML5 puro lendo o catálogo offline `icon-sets.ts`, `color: currentColor`) e migrar `SurfaceCardHeader` e componentes nativos para `NativeIcon`. | **Etapa B** |
| **P1-03 — Triplicação e divergência geométrica do Liquid Glass** | Coexistem `global.css`, `liquid-glass.ts` e `background.ts` com raios e máscaras duplicados. | Consolidar o motor CSS nativo único (`.devos-liquid-glass` + variantes `default`, `single-rim`, `no-rim` consumindo `--glass-radius` do `Geometry Engine`), mantendo wrappers `sx` apenas como ponte legada. | **Etapa C** |
| **P1-04 — Dependências invertidas de `src/theme` para camadas superiores** | `src/theme/core/components/index.ts:6` importa `src/shared/components/liquid-glass`; `src/theme/theme-provider.tsx` importa `src/components/settings` e `src/locales`. | Mover a definição primitiva de `liquidGlass` para dentro do domínio visual base (`src/theme`) — fazendo `src/shared` depender de `src/theme`, nunca o inverso — e inverter o acoplamento do `ThemeProvider` via props/adapter na camada `app`. | **Etapa B** |
| **P1-05 — Acesso direto inseguro a `theme.vars.*` fora de `ThemeVarsProvider`** | `PdfViewerLayout.tsx:330` acessa `theme.vars.borders.subtle` diretamente via JS, quebrando testes isolados e futura remoção do MUI. | Substituir acessos `theme.vars.X.Y` em componentes por strings CSS puras `'var(--X-Y)'` (ou optional chaining seguro nos overrides MUI internos). | **Etapa A** |

### 3.3. Saneamento Diferenciado das 6 Falhas do Vitest (`Etapa A`)

Conforme destacado na análise externa, **não trataremos as 6 falhas como meros testes desatualizados**:
1. **Falha #1 — Bug Real de Runtime (`documents-and-reports.spec.tsx` $\to$ `PdfViewerLayout.tsx:330`):** Corrigir o componente substituindo `theme.vars.borders.subtle` por `'var(--borders-subtle)'`.
2. **Falha #2 — Bug Real de Isolamento de Estado (`three-splash-dual-gate.spec.tsx` $\to$ `webgl-detector.ts`):** Expor função explícita `resetWebGLSupportCache()` no módulo `webgl-detector.ts` para garantir determinismo entre execuções e testes.
3. **Falhas #3 a #6 — Expectativas Defasadas de Rotas/Labels (`devos-layout.spec.tsx` [3] e `infrastructure-page.spec.tsx` [1]):** Inspecionar o histórico Git dos commits que alteraram os rótulos de `edition.node.ts` (`'INÍCIO'` / `'Visão Geral'`) e removeram `'bchain-cube-viewport'` da `InfrastructurePage`, alinhando as asserções de teste ao contrato real vigente das edições.

---

## 4. Cronograma Completo Reconciliado: As 8 Etapas (`A` a `H`)

| Etapa | Nome Oficial | Entregas Principais | Critério Objetivo de Saída (Gate) |
|---|---|---|---|
| **Etapa A** | **Homologação, Pré-requisitos e Correção de `P0` + Baseline 100% Verde** | Promoção documental (`docs/architecture/visual-system/` + revisão de `src/theme/README.md`), aplicação de `DEC-02` (`warning`), correção de `P0-01` (`double-slot-card.tsx`), `P0-02` (`@media print` + `--surface-fg` inicial nos 4 cards), `P1-05` (`PdfViewerLayout.tsx:330`) e saneamento das 6 falhas do Vitest. | `depcruise` (0), `eslint` (0), `tsc` (0) e **`vitest` (`211/211` aprovados, `0` falhas)**. |
| **Etapa B** | **Fundação Visual Independente do MUI (`Onda 1`)** | `ThemeStyleSheetInjector` nativo (`<style id="devos-theme-vars">`), `--font-*` em `:root` nativo, script local síncrono anti-FOUC compatível com CSP Tauri (`script-src 'self'`), componente `NativeIcon` (zero Emotion) e eliminação das dependências invertidas `src/theme -> src/shared`. | Suite de testes comprovando que tokens CSS, fontes e ícones funcionam 100% sem `<ThemeVarsProvider>` nem Emotion. |
| **Etapa C** | **Motores de Superfície, Materiais, Texturas e Efeitos Ópticos (`Onda 2A`)** | Implementação das classes/contratos de `Surface System` (`--surface-bg/fg/muted-fg/border`, `surface-glass` vs `surface-glass-on-dark`), extração limpa do renderer das 21 variantes de `Carbon Fiber`, consolidação única de `Liquid Glass` e infraestrutura de `Optical & Effects` com fallbacks WebKit2GTK. | `G.20` (`42/42`) verde + validação WCAG AA ($\ge 4.5:1$) automatizada em todas as superfícies Light/Dark/Print. |
| **Etapa D** | **Geometry Engine, Visual Presets, Visual Resolver e Visual Lab (`Onda 2B`)** | Implementação CSS/TS dos Presets `A`–`E`, `TripleChassisSpec`, marcação `data-zone` (7 zonas), motor puro `VisualResolver` (Regras `R-01`..`R-08`) e abertura do **`Visual Lab`** sob `import.meta.env.DEV` + `React.lazy`. | `Visual Lab` operacional em `dev` + build de verificação comprovando `0 bytes` de `visual-lab` em `dist-node` e `dist-cockpit`. |
| **Etapa E** | **Native Component System e Incorporação de Catálogos (`Onda 3`)** | Padronização 100% nativa das 9 famílias (`Card`, `Button`, `Badge`, `Notification`, `Divider`, `Text`, `HardwareKey`, `HardwareSwitch`, `LED`) + catalogação literal dos 20 IDs do **`Crystal Deck`** e dos 20 IDs do **`3D Keycap Deck`** (assim que recebidos). | Testes de acessibilidade (teclado, `:focus-visible`, ARIA `role="switch"` vs `<button>` vs `LED` não-focável) 100% aprovados e homologados no `Visual Lab`. |
| **Etapa F** | **Migração Progressiva dos Módulos Ativos (`Onda 4A — Strangler Fig`)** | Substituição gradual módulo a módulo (`dashboard`, `identity`, `social`, `wallets`, `infrastructure`, `documents`, `cockpit`, `auth`) dos 234 arquivos acoplados ao MUI e `1.964` usos de `sx=` pelos componentes e receitas nativas, respeitando a isenção de `PROTECTED_DORMANT` (`DEC-06`). | Cada módulo migrado zera imports de `@mui/*` e `@emotion/*`, mantendo regressão funcional zero. |
| **Etapa G** | **Desligamento Controlado do MUI e Limpeza de Dependências (`Onda 4B`)** | Revisão final deliberada do inventário `PROTECTED_DORMANT`, remoção de `<ThemeVarsProvider>`, `<CssBaseline />`, overrides MUI (`src/theme/core/components/*`) e desinstalação limpa de `@mui/*`, `@emotion/*` e `minimal-shared` em `package.json`. | Grafo completo do repositório com `0` referências a MUI/Emotion + redução drástica do bundle JS. |
| **Etapa H** | **Homologação Final Dual-Edition (`DevOS Node` & `DevOS Cockpit`)** | Bateria completa de build, empacotamento Tauri (`build:node`, `build:cockpit`), auditoria de contraste Light/Dark, navegação por teclado, performance WebKit2GTK (Linux) e impressão normativa ABNT/cards. | Aprovação final de release nas duas edições sem avisos ou violações arquiteturais. |


---

# PARTE XV — CHECKLIST DE CONCLUSÃO (SEÇÃO 15) E RESULTADO EXECUTIVO FINAL (SEÇÃO 16)

## Checklist Oficial dos 14 Critérios de Conclusão da Fase 2/3

- [x] `DEC-01` a `DEC-08` estão formalmente deliberadas (com todos os 12 campos exigidos por decisão em `ARCHITECTURAL_DECISIONS.md`).
- [x] As divergências entre código e documentação estão registradas e reconciliadas (`DIV-01` a `DIV-06` + `CONTRACT_COMPATIBILITY_MATRIX.csv`).
- [x] O contrato do tema está definido (`CONTRATO_THEME_FOUNDATION.md`).
- [x] O contrato de geometria está definido (`CONTRATO_GEOMETRY_ENGINE.md`).
- [x] O contrato de superfícies está definido (`CONTRATO_SURFACE_SYSTEM.md`).
- [x] O contrato de materiais e texturas está definido (`CONTRATO_MATERIAL_TEXTURE_ENGINE.md`).
- [x] O contrato de efeitos ópticos está definido (`CONTRATO_OPTICAL_EFFECTS.md`).
- [x] O contrato dos presets está definido (`CONTRATO_VISUAL_PRESETS_RESOLVER.md`).
- [x] O contrato do resolver está definido (`CONTRATO_VISUAL_PRESETS_RESOLVER.md`).
- [x] O contrato dos componentes nativos está definido (`CONTRATO_NATIVE_COMPONENT_SYSTEM.md`).
- [x] As regras de compatibilidade estão documentadas (`CONTRACT_COMPATIBILITY_MATRIX.csv` + `CONTRATO_GOVERNANCE.md`).
- [x] As restrições para futuros agentes estão documentadas (`CONTRATO_GOVERNANCE.md` — Manifesto obrigatório de 9 itens + respostas às 5 Perguntas Concretas).
- [x] As dúvidas e deliberações humanas ainda não resolvidas estão explícitas (`OPEN_DECISIONS.md`).
- [x] **Nenhum arquivo-fonte do repositório `DevOS-Desktop` foi alterado** (`git status --short` = limpo).

---

## Síntese Executiva de 10 Pontos (Seção 16)

1. **Resumo das Oito Decisões (`DEC-01` a `DEC-08`):**
   - `DEC-01`: Congela os **21 identificadores reais de `CarbonVariant`** presentes em `src/theme/types.ts` e testados em `G.20` (`42/42`).
   - `DEC-02`: Preserva `#F0B90B` em `primary` e separa semanticamente `warning` com escalas Âmbar pré-calculadas que elevam o contraste de `warning.dark` em Light Mode de `2.90:1` (reprovado) para `> 5.7:1` (WCAG AA/AAA).
   - `DEC-03`: Preserva `color-presets.ts` para retrocompatibilidade de `applySettingsToTheme`, subordinado ao SSOT `theme-config.ts`.
   - `DEC-04`: Fixa o vocabulário fechado de **7 `data-zone`** (`root`, `inlay`, `header`, `divider`, `callout`, `body`, `footer`), cálculo concêntrico via CSS Custom Properties numéricas em `calc()`, resolução formal do `Preset C` (`4px` perimetral vs `12px` ilha interna) e separação do `TripleChassisSpec` (`24px -> 16px -> 10px`).
   - `DEC-05`: Adota integralmente os nomes de CSS Variables já existentes no código (`--surfaces-*`, `--borders-*`, `--gradients-*`, `--liquidGlass-*`, `--font-*`), banindo os nomes fantasmas de rascunhos anteriores.
   - `DEC-06`: Institui o regime `PROTECTED_DORMANT` para os ~50 arquivos sem consumidores estáticos e 11 restritos a testes (proibido excluir ou migrar sem demanda funcional).
   - `DEC-07`: Institui o contrato local por zona (`--surface-bg`, `--surface-fg`, `--surface-muted-fg`, `--surface-border`), diferenciando `surface-glass` de `surface-glass-on-dark` e corrigindo o bug de impressão branco-no-branco.
   - `DEC-08`: Especifica o `Visual Lab` isolado inicialmente sob `import.meta.env.DEV` + `React.lazy` (`0 bytes` em `dist-node` e `dist-cockpit`).
2. **Contratos Consolidados:** 9 contratos cobrindo todos os 9 domínios da arquitetura de referência + Governança (`CONTRATO_THEME_FOUNDATION`, `CONTRATO_GEOMETRY_ENGINE`, `CONTRATO_SURFACE_SYSTEM`, `CONTRATO_MATERIAL_TEXTURE_ENGINE`, `CONTRATO_OPTICAL_EFFECTS`, `CONTRATO_VISUAL_PRESETS_RESOLVER`, `CONTRATO_NATIVE_COMPONENT_SYSTEM`, `CONTRATO_VISUAL_LAB`, `CONTRATO_GOVERNANCE`).
3. **Decisões Já Homologadas vs Em Deliberação:** **Paleta Cromática Nativa + Sistema Tipográfico V1.0 (`1-A` a `15-A`, incluindo `DEC-02` / `OD-01` com `warning = #F59E0B`) estão formalmente HOMOLOGADOS** como baseline de referência (sem mutação de código ainda). `DEC-01`, `DEC-03`, `DEC-04`, `DEC-05`, `DEC-06`, `DEC-07` e `DEC-08` permanecem alinhadas aguardando chancela formal em `OD-02` e `OD-05`.
4. **Decisões Pendentes Restantes (`OPEN_DECISIONS.md`):** Ratificação da geometria e detalhamento do `Preset C` (`OD-02`), recebimento dos arquivos-fonte dos mostruários `Crystal Deck` (20 IDs, `OD-03`) e `3D Keycap Deck` (20 IDs, `OD-04`), chancela formal do restante do pacote `DEC` (`OD-05`), e autorização para promover os contratos para `docs/architecture/visual-system/` e revisar `src/theme/README.md` (`OD-06`).
5. **Divergências Identificadas e Resolvidas Contratualmente:** 18 IDs de carbono fantasmas em artefato anterior (`DEC-01`); 5 nomes inexistentes de CSS Variables (`--surfaces-card`, `--gradients-goldBullion`, `--palette-text-inverse`, `--font-mono`, etc. — `DEC-05`); conflito de nomes `data-zone` em `src/theme/README.md` (`DEC-04`); `color: white` inline causando falha de `@media print` (`DEC-07`); acoplamento oculto a Emotion via `Iconify` nos 4 cards nativos; reprovação WCAG AA (`2.90:1`) de `warning.dark` (`#B78103`).
6. **Riscos Arquiteturais Mapeados:** Remoção prematura de `<ThemeVarsProvider>` ou `<CssBaseline />` antes do injetor nativo apagaria todas as variáveis CSS; aninhamento excessivo de `backdrop-filter` ou filtros SVG `feDisplacementMap` em listas degradaria FPS no `WebKit2GTK 4.1` (Linux); CSP Tauri (`script-src 'self'`) exige script local externo síncrono para anti-FOUC.
7. **Compatibilidade com a Implementação Atual:** **100% retrocompatível** — preserva os 21 IDs de carbono, todos os nomes reais de CSS Variables, `data-card-frame-id="01".."04"`, `color-presets.ts` e fallback universal `var(--surface-fg, var(--palette-text-primary))`.
8. **Pré-Requisitos Obrigatórios para Migração:** (1) `ThemeStyleSheetInjector` nativo a partir de `themeConfig`; (2) migração de `--font-*` para `:root` nativo; (3) criação de `NativeIcon` sem Emotion/MUI; (4) troca de `theme.vars.*` inseguros (como `PdfViewerLayout.tsx:330`) por strings `'var(--*)'`.
9. **Sequência Recomendada de Implementação (Pós-Autorização):** Onda 1 (Independência silenciosa da fundação + `NativeIcon` + `DEC-02`) -> Onda 2 (Motores CSS/TS puros + `Visual Resolver` + `Visual Lab` dev-only) -> Onda 3 (`Native Component System` + incorporação de `Crystal Deck` e `3D Keycap Deck`) -> Onda 4 (Migração *Strangler Fig* por módulo e remoção final do MUI).
10. **Autorizações Ainda Necessárias:** Aprovação formal de `OD-01`..`OD-06` e autorização explícita para iniciar a **Onda 1** (ou promoção documental em `docs/architecture/visual-system/`).
