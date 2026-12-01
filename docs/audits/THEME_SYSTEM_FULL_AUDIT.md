# AUDITORIA FORENSE, MAPEAMENTO ARQUITETURAL E DIAGNÓSTICO COMPLETO DO THEME SYSTEM
## ASPPIBRA-DAO DevOS Desktop — Infraestrutura Visual, Arquitetura de Estilização e Preparação para Produção

- **Data da Auditoria:** 2026-11-25
- **Modo de Execução:** `AUDIT MODE / READ-ONLY` (Zero mutações em código-fonte, configurações, tokens, testes ou histórico Git)
- **Raiz Real do Projeto:** `/home/sandro/Área de trabalho/App Desktop/DevOS-Desktop`
- **Branch Auditada:** `feat/phase1-theme-system-consolidation`
- **Commit HEAD:** `fd71f711de0797e1c78def174e536b98aeda42f4`
- **Única Escrita Realizada:** `docs/audits/THEME_SYSTEM_FULL_AUDIT.md`

---

# PARTE I — GOVERNANÇA, METODOLOGIA E INVENTÁRIO GLOBAL

## 1. Sumário Executivo

### 1.1. Diagnóstico Geral da Arquitetura Visual
O **ASPPIBRA-DAO DevOS Desktop** encontra-se em um estágio de **transição arquitetural avançada (Fase 1 de Consolidação do Theme System concluída no núcleo, porém com adoção parcial nos módulos e seções periféricas)**.

O núcleo de estilização (`src/theme/`) foi modernizado sobre o **MUI v9 (`@mui/material: ^9.0.0`)** com suporte nativo a **CSS Variables** (`cssVariables: { cssVarPrefix: '', colorSchemeSelector: 'data-color-scheme' }`), consolidando a identidade institucional **Binance Gold & Carbon** (`#F0B90B` / `#FCD535` / `#1E2329` / `#0B0E11`) em uma fonte única de verdade (`src/theme/theme-config.ts`). Além da paleta padrão do MUI, o sistema estende o contrato tipado do tema (`src/theme/types.ts` e `src/theme/extend-theme-types.d.ts`) com quatro namespaces institucionais proprietários expostos simultaneamente em runtime e como variáveis CSS nativas (`theme.vars.*`):
1. **`surfaces`** (`--surfaces-primary`, `--surfaces-secondary`, `--surfaces-elevated`, `--surfaces-translucent`, `--surfaces-glass`, `--surfaces-glassHeader`, `--surfaces-glassOverlay`);
2. **`borders`** (`--borders-subtle`, `--borders-institutional`, `--borders-institutionalStrong`, `--borders-focus`, `--borders-lightHighlight`, `--borders-opacity-*`);
3. **`gradients`** (`--gradients-primary`, `--gradients-primaryHover`, `--gradients-carbonHeaderLight`, `--gradients-carbonHeaderDark`, `--gradients-carbonCapsule`, `--gradients-goldAccentLine`, `--gradients-heroRadial`, `--gradients-surfaceElevated`, `--gradients-cardRim`);
4. **`liquidGlass`** (`--liquidGlass-blur`, `--liquidGlass-background`, `--liquidGlass-boxShadow`, `--liquidGlass-rimBackground`, `--liquidGlass-rimBoxShadow`).

### 1.2. Principais Descobertas Forenses (Sinais Críticos)
Apesar da solidez do núcleo `src/theme/`, a auditoria forense em todo o repositório (783 arquivos próprios) revelou **14 gargalos arquiteturais e operacionais** que impedem a classificação atual como 100% pronta para produção sem ressalvas:

1. **[P0] Ausência Total de Controle Visual de Alternância Light/Dark na Interface (UI Toggle Inexistente):**
   - `src/app/layouts/components/settings-button.tsx` é um stub que retorna `null` (`export function SettingsButton() { return null; }`).
   - O cabeçalho principal do `DevOSLayout` (`src/app/layouts/devos/layout.tsx`, linhas 279–317) renderiza apenas o botão de bloqueio do cofre (`lock`), o `WindowModeToggle` e o `AccountDrawer`. Não há botão de alternância Light/Dark nem gaveta de configurações (`SettingsDrawer`). O usuário final fica preso no modo padrão (`defaultMode: 'light'`) a menos que manipule `localStorage.setItem('theme-mode', 'dark')` manualmente.
2. **[P0] FOUC / Divergência de Identidade e Modo no Boot Nativo (`index.html` e `tauri.*.conf.json` vs `defaultMode: 'light'`):**
   - `src-tauri/tauri.conf.json` (linha 23), `tauri.node.conf.json` (linha 23), `tauri.cockpit.conf.json` (linha 23) e `index.html` (linhas 13–84) inicializam a janela nativa e o `#devos-initial-splash` em **modo escuro legado Navy/Cyan** (`backgroundColor: "#0b0f19"`, `color: "#f9fafb"`, gradiente ciano/azul `#00b8d9` → `#0c68e9`), enquanto o `themeConfig.defaultMode` do React (`src/theme/theme-config.ts`, linha 27) inicializa em **Light Mode (`#E9EDF3`) com identidade Binance Gold (`#F0B90B`)**. Isso causa uma ruptura cromática abrupta (flash escuro azulado → tela clara dourada) na transição do boot.
3. **[P0] FOUT na Fonte Institucional `Orbitron` Durante o Splash Nativo (`index.html`):**
   - `index.html` (linha 58) estiliza `.splash-title` com `font-family: 'Orbitron', ...`, mas os arquivos `@fontsource/orbitron/*.css` só são importados dentro do bundle JavaScript em `src/main.tsx` (linhas 4–7). Sem `<link rel="preload">` ou `@font-face` inline no `index.html`, o título `ASPPIBRA-DAO` renderiza com fonte fallback do sistema até o carregamento completo do JS.
4. **[P1] Acoplamento Estático `theme.palette.mode === 'dark'` em 40 Arquivos (148 Ocorrências) vs CSS Variables (`theme.vars`):**
   - Embora o tema utilize CSS Variables com seletor `[data-color-scheme="dark"]`, **40 arquivos** (incluindo `getLiquidGlassSx({ isDark: theme.palette.mode === 'dark' })` em 10 páginas/componentes, além de `src/sections/user/*` e `src/app/layouts/components/account-drawer.tsx`) calculam estilos via ternários JavaScript baseados em `theme.palette.mode === 'dark'` em vez de `theme.vars.*` ou `theme.applyStyles('dark', ...)`.
5. **[P1] Colisão de `MuiCssBaseline` entre `core/components/index.ts` e `with-settings/update-components.ts`:**
   - `src/theme/core/components/index.ts` (linhas 29–39) define `MuiCssBaseline.styleOverrides: { ':root': typographyCssVars }`. Contudo, `src/theme/with-settings/update-components.ts` (linhas 16–39) sobrescreve `MuiCssBaseline.styleOverrides` inteiramente como função `(theme) => ({ ':root': typographyCssVars, html: { fontSize }, body: { ... } })`. Qualquer evolução feita apenas em `core/components/index.ts` em `MuiCssBaseline` é silenciosamente descartada quando `settingsState` está presente (o que ocorre sempre no `ThemeProvider`).
6. **[P1] Telas de Autenticação (`AuthCenteredLayout` e `Jwt*View`) Forçam Fundo Carbono Escuro (`grey.900`) Sem Escopo `data-color-scheme="dark"`:**
   - Quando a aplicação está no modo padrão (`light`), as views de login/cadastro forçam `bgcolor: 'grey.900'` (`#0B0E11`) via `sx`, mas a árvore DOM permanece sob `data-color-scheme="light"`. Componentes filhos que dependem de tokens semânticos globais (`Alert`, `FormHead`, popovers, autofill) herdam variáveis CSS do modo claro sobre fundo escuro, ou exigem overrides manuais frágeis.
7. **[P1] Violações de Contraste WCAG 2.2 AA no Modo Claro (`Light Mode`):**
   - `LabelRoot` (`src/shared/components/label/styles.tsx`, linha 28) usa `paletteColor?.light ?? paletteColor?.main` para a variante `soft` em ambos os modos: em Light Mode, texto `#FCD535` sobre fundo creme claro resulta em contraste **~1.45:1** (ilegível).
   - `primary.main` (`#F0B90B`) como cor de texto sobre `background.paper` (`#F5F7FA`) possui contraste **1.68:1** (reprovado para texto normal 4.5:1 e texto grande 3.0:1).
   - `info.contrastText` (`#FFFFFF`) sobre `info.main` (`#00B8D9`) possui contraste **2.37:1** e `success.contrastText` (`#FFFFFF`) sobre `success.main` (`#0ECB81`) possui contraste **2.12:1**.
8. **[P1] Coexistência de 4 Identidades Cromáticas Distintas no Repositório:**
   - **Identidade 1 (Oficial — Binance Gold & Carbon):** `src/theme/theme-config.ts`, `DevOSLayout`, `NodeDashboardPage`, `CockpitDashboardPage`, `Ledger`, `Wallets`, `RealEstate`.
   - **Identidade 2 (Legada — Navy & Cyan Cyberpunk `#0b0f19` / `#00b8d9` / `#0c68e9`):** `index.html`, `tauri.*.conf.json`, `ThreeSplashView`, `Web3GlobeScene`, `GamerIntroScene`, `WindowModeToggle`, `FormHead`, `FormReturnLink`, `FormResendCode`, `FormSocials`, `CyberButton`, `CyberCard`.
   - **Identidade 3 (Minimal UI Template Residual — `#00A76F` / `#FFAB00` / `#919EAB`):** `src/theme/with-settings/color-presets.ts` (presets `preset1`..`preset5`), `src/shared/components/nav-section/styles/css-vars.ts` (`#edeff2`), `src/shared/components/illustrations/*` (`#FFAB00`, `#FF4842`, `#1890FF`, `#00e5ff`).
   - **Identidade 4 (Documental ABNT / Typst — Ouro Clássico `#D4AF37`, Verde FFC `#0A3B18`, Azul Marinho `#002776`, Tailwind Emerald `#10B981`):** `src/shared/components/abnt-document/*`, `src/sections/cessao-de-posse/CessaoPosseContent.tsx`, `src/shared/components/pdf-viewer/*` e `src-tauri/templates/core/branding.typ`.

---

## 2. Escopo e Regras de Execução Aplicadas

### 2.1. Conformidade com `AUDIT MODE / READ-ONLY`
Durante toda a execução desta auditoria:
- **Nenhuma linha de código-fonte, configuração, estilo, token ou teste foi alterada** (`E1`).
- **Nenhum comando destrutivo ou mutante do Git** (`git commit`, `git add`, `git reset`, `git clean`, `git checkout`, `git restore`) foi executado (`E1`).
- **Nenhum pacote ou ferramenta externa foi instalado** e nenhum arquivo temporário ou auxiliar foi gravado no repositório (`E1`).
- Verificou-se previamente a não existência de `docs/audits/THEME_SYSTEM_FULL_AUDIT.md`, sendo este o único arquivo criado em toda a missão (`E1`).

---

## 3. Estado Inicial e Final do Repositório

| Atributo Forense | Estado Inicial (Pré-Auditoria) | Estado Final (Pós-Auditoria) | Evidência |
| :--- | :--- | :--- | :--- |
| **Raiz do Repositório** | `/home/sandro/Área de trabalho/App Desktop/DevOS-Desktop` | `/home/sandro/Área de trabalho/App Desktop/DevOS-Desktop` | `E1` (`git rev-parse --show-toplevel`) |
| **Branch Atual** | `feat/phase1-theme-system-consolidation` | `feat/phase1-theme-system-consolidation` | `E1` (`git branch --show-current`) |
| **Commit HEAD** | `fd71f711de0797e1c78def174e536b98aeda42f4` | `fd71f711de0797e1c78def174e536b98aeda42f4` | `E1` (`git rev-parse HEAD`) |
| **Arquivos Rastreados Modificados** | `0` | `0` | `E1` (`git status --short --branch`) |
| **Arquivos Não Rastreados Pré-existentes** | `?? audit_bundle_wallets.md` (preservado intacto) | `?? audit_bundle_wallets.md` (preservado intacto) | `E1` (`git status --short --branch`) |
| **Novo Arquivo Autorizado** | *(inexistente)* | `?? docs/audits/THEME_SYSTEM_FULL_AUDIT.md` | `E1` |

---

## 4. Metodologia Utilizada

A auditoria combinou quatro camadas complementares de investigação forense:
1. **Inventário Estrutural Completo (`E1`):** Mapeamento integral da árvore de diretórios do projeto (excluindo artefatos de build e dependências de terceiros) com contagem exata por subsistema.
2. **Inspeção Direta de Código-Fonte (`E1`):** Leitura integral de 100% dos 25 arquivos de `src/theme/`, 100% dos layouts (`src/app/layouts/`), 100% das páginas e edições (`src/app/editions/`, `src/app/pages/`, `src/pages/`), 100% dos componentes visuais e views de `src/modules/` e `src/sections/`, 100% dos componentes visuais especiais em `src/shared/components/`, arquivos de entrada (`index.html`, `src/main.tsx`, `src/global.css`), configurações Tauri (`src-tauri/tauri*.conf.json`), templates Typst (`src-tauri/templates/core/*.typ`) e suítes de teste visual (`src/test/`).
3. **Varredura Analítica em Memória via Python (`E1`):** Execução de script read-only em memória (`python3 -c`) sobre todos os 490 arquivos de `src/` para contabilizar ocorrências exatas de `useTheme`, `useColorScheme`, `useSettingsContext`, `styled(`, `sx=`, `style=`, `getLiquidGlassSx`, `SurfaceCardHeader`, `theme.vars`, `theme.palette`, `theme.palette.mode`, `applyStyles`, `varAlpha`, `alpha(`, cores hexadecimais `#...`, `rgba(`, gradientes, `backdropFilter`, `@keyframes`, `prefers-reduced-motion` e famílias tipográficas.
4. **Cálculo Matemático de Contraste WCAG 2.2 AA (`E1`):** Cálculo algorítmico da luminância relativa sRGB ($L = 0.2126 R + 0.7152 G + 0.0722 B$) e razão de contraste $(L_1 + 0.05) / (L_2 + 0.05)$ para 28 pares críticos de texto/superfície nos modos Light e Dark.

---

## 5. Inventário Global do Repositório

### 5.1. Exclusões Aplicadas e Justificativa
Foram excluídos da contagem de código próprio da aplicação:
- `node_modules/` e `node_modules/.tmp/` (dependências de terceiros e cache TypeScript);
- `.git/` (metadados de controle de versão);
- `dist-node/` e `dist-cockpit/` (bundles gerados pelo Vite para as edições Node e Cockpit);
- `src-tauri/target/` e `src-tauri/gen/` (artefatos compilados do Cargo/Rust e schemas gerados pelo Tauri CLI).

### 5.2. Contagem Global de Arquivos Próprios do Repositório

| Diretório / Área | Total de Arquivos Próprios | Arquivos Relacionados à Apresentação Visual | Arquivos Efetivamente Inspecionados | Evidência |
| :--- | :---: | :---: | :---: | :---: |
| `src/theme/` | 25 | 25 (100%) | 25 (100%) | `E1` |
| `src/app/` (`bootstrap`, `editions`, `layouts`, `pages`, `providers`, `router`) | 61 | 52 | 56 | `E1` |
| `src/modules/` (`authentication`, `documents`, `identity`, `ipfs`, `ledger`, `real-estate`, `reports`, `wallets`) | 71 | 44 | 48 | `E1` |
| `src/sections/` (`account`, `cessao-de-posse`, `user`) | 29 | 26 | 29 (100%) | `E1` |
| `src/pages/` (`devos`, `user`) | 8 | 8 (100%) | 8 (100%) | `E1` |
| `src/shared/` (`components`, `hooks`, `utils`, `locales`) | 237 | 164 | 152 (todos os visuais + barrel/styles) | `E1` |
| `src/platform/` (`tauri`, `http`, `security`) | 27 | 2 (`window-bridge.ts`, `document-contracts.ts`) | 6 | `E1` |
| `src/test/` | 23 | 12 | 12 | `E1` |
| `src/` (raiz + `actions`, `assets`, `lib`, `locales`) | 9 | 5 (`main.tsx`, `global.css`, `global-config.ts`, `locales/index.ts`, `assets/icons/index.tsx`) | 9 (100%) | `E1` |
| **Subtotal `src/`** | **490** | **338** | **345** | `E1` |
| `src-tauri/` (configs, capabilities, templates Typst, código Rust, ícones nativos) | 161 | 31 (`tauri*.conf.json`, `icons/*`, `templates/*.typ`) | 18 | `E1` |
| `public/` (logos, ícones SVG, ilustrações `.webp`, avatares, banner) | 35 | 35 (100%) | 35 (100%) | `E1` |
| `docs/` e `audit/` (documentação arquitetural e auditorias anteriores) | 82 | 6 | 10 | `E1` |
| Raiz do Projeto (`index.html`, `package.json`, `vite.config.ts`, `tsconfig*.json`, `eslint.config.mjs`, `AGENTS.md`, etc.) | 15 | 6 (`index.html`, `package.json`, `vite.config.ts`, `tsconfig.json`, `AGENTS.md`) | 15 (100%) | `E1` |
| **TOTAL GLOBAL DO REPOSITÓRIO** | **783** | **416** | **423** | `E1` |

### 5.3. Métricas Quantitativas Globais de Estilização em `src/` (490 arquivos)

| Mecanismo / Padrão | Arquivos em `src/` | Total de Ocorrências | Observação Forense | Evidência |
| :--- | :---: | :---: | :--- | :---: |
| Propriedade `sx=` (MUI System) | 173 | 1.981 | Principal mecanismo de estilização nos módulos e páginas | `E1` |
| Acesso a `theme.palette.*` | 91 | 610 | Consumo via JS runtime (inclui `theme.palette.mode`) | `E1` |
| Cores Hexadecimais (`#[0-9a-fA-F]{3,8}`) | 65 | 736 | 144 em `src/theme/`; **592 hardcoded fora de `src/theme/`** | `E1` |
| Hook `useTheme()` | 53 | 106 | Importado de `@mui/material/styles` | `E1` |
| Utilitário `alpha()` (`@mui/material/styles`) | 50 | 262 | Opera sobre cores hex/rgb estáticas (incompatível com `var(--*)`) | `E1` |
| Gradientes CSS (`linear`/`radial`/`conic-gradient`) | 45 | 173 | Presente no tema, layouts, cards e componentes 3D | `E1` |
| Cores `rgba(...)` literais | 42 | 591 | Alta concentração em `src/sections/user/*`, `account-drawer`, `blockchain-cube` | `E1` |
| Expressões `var(--*)` diretas | 41 | 396 | Layout vars, nav-section vars, cubos 3D, charts, progress-bar | `E1` |
| Condicional `theme.palette.mode` | 40 | 148 | Acoplamento estático JS ao modo do tema | `E1` |
| API `styled(...)` (`@mui/material/styles`) | 39 | 109 | Concentrada em `src/shared/components/*` e `src/app/layouts/core/*` | `E1` |
| Acesso a `theme.vars.*` (CSS Vars nativas MUI) | 39 | 314 | Padrão moderno adotado em `src/theme/`, `nav-section` e `editions/node` | `E1` |
| Utilitário `varAlpha()` (`minimal-shared/utils`) | 27 | 142 | Compatível com canais RGB CSS (`*Channel`) | `E1` |
| Propriedade `backdropFilter` / `backdrop-filter` | 17 | 25 | 1 centralizada em `liquid-glass.ts` + 16 avulsas em componentes | `E1` |
| Fonte `Orbitron` referenciada | 16 | 70 | Identidade Web3/DePIN e cabeçalhos institucionais | `E1` |
| Helper `getLiquidGlassSx()` | 13 | 32 | 1 definição + 11 consumidores + 1 suíte de teste | `E1` |
| Propriedade `style=` (inline React/HTML) | 11 | 16 | Canvas PDF, SVGs, Framer Motion, Three.js | `E1` |
| Helper `theme.applyStyles('dark', ...)` | 8 | 21 | Seletor CSS `[data-color-scheme="dark"]` sem re-render JS | `E1` |
| Componente `SurfaceCardHeader` | 6 | 13 | Usado apenas em `src/sections/user/*` (4 arquivos) + definição + teste | `E1` |
| Definições `@keyframes` / `keyframes` | 6 | 49 | 38 em `ipfs-cube/styles.css`, 5 em `blockchain-cube/styles.css` | `E1` |
| Hook `useSettingsContext()` | 3 | 6 | `settings/index.ts`, `theme/theme-provider.tsx`, `theme-system-phase1.spec.tsx` | `E1` |
| Hook `useColorScheme()` | 2 | 5 | `settings/index.ts` e `chart/use-chart.ts` | `E1` |
| Media query `prefers-reduced-motion` | 2 | 4 | Apenas em `three-splash/webgl-detector.ts` e seu teste | `E1` |

---

# PARTE II — ARQUITETURA CENTRAL DO THEME SYSTEM

## 6. Arquitetura Geral do Sistema de Estilização

O sistema de estilização do **ASPPIBRA-DAO DevOS Desktop** é estruturado em **5 camadas concêntricas**:

1. **Camada 0 — Pré-Boot HTML & Janela Nativa Tauri (`index.html`, `src-tauri/tauri*.conf.json`):**
   - Define o `backgroundColor` da janela nativa WebKitGTK / WebView2 (`#0b0f19`) e o estilo inline do `#devos-initial-splash` antes do carregamento do bundle React.
2. **Camada 1 — Reset Global & Fontes Empacotadas (`src/main.tsx`, `src/global.css`):**
   - `src/main.tsx` importa os pacotes locais `@fontsource-variable/public-sans`, `@fontsource/barlow` (400..800), `@fontsource/orbitron` (500..900) e `src/global.css`.
   - `src/global.css` aplica `box-sizing: border-box`, `height: 100%`, bloqueio de seleção/arraste nativo (`user-select: none`, `-webkit-user-drag: none`) com exceção explícita para `input, textarea, [contenteditable="true"], .allow-select, pre, code`, e regras de autofill (`-webkit-autofill`) sensíveis a `[data-color-scheme='dark']` e `[data-color-scheme='light']`.
3. **Camada 2 — Fonte Única de Verdade & Fábrica do Tema (`src/theme/theme-config.ts`, `src/theme/core/*`, `src/theme/with-settings/*`, `src/theme/create-theme.ts`):**
   - `themeConfig` centraliza todos os valores brutos (hex, rgba, gradientes, blur, raios, fontes).
   - `src/theme/core/palette.ts` transforma a paleta em canais RGB (`*Channel`) via `createPaletteChannel` (`minimal-shared/utils`) e resolve os objetos `surfaces`, `borders`, `gradients` e `liquidGlass` para `light` e `dark`.
   - `src/theme/create-theme.ts` invoca `createMuiTheme` (`@mui/material/styles`) com `colorSchemes: { light: true, dark: true }` e `cssVariables: { cssVarPrefix: '', colorSchemeSelector: 'data-color-scheme' }`, aplicando em seguida `updateCoreWithSettings` e `updateComponentsWithSettings`.
4. **Camada 3 — Provedores React & Ponte de Configurações (`src/app/providers/app-providers.tsx`, `src/theme/theme-provider.tsx`, `src/shared/components/settings/index.ts`):**
   - `AppProviders` monta `ThemeProvider` (`src/app/providers/theme-provider.tsx`), que reexporta `src/theme/theme-provider.tsx`.
   - `src/theme/theme-provider.tsx` mantém um `useState<SettingsState>` local, constrói o tema via `useMemo(() => createTheme({ settingsState, themeOverrides }), [settingsState, themeOverrides])`, envolve a árvore em `<ThemeVarsProvider disableTransitionOnChange theme={theme}>`, injeta `<CssBaseline />`, `<Rtl>` e a ponte `<SettingsThemeBridge>`.
5. **Camada 4 — Utilitários Visuais Compartilhados e Componentes Consumidores (`src/shared/components/liquid-glass/liquid-glass.ts`, `src/shared/components/surface-card-header/surface-card-header.tsx`, `src/app/layouts/*`, `src/modules/*`, `src/sections/*`):**
   - Consomem os tokens via `theme.vars.*` (CSS Variables reativas), `theme.palette.*`, `getLiquidGlassSx()`, `SurfaceCardHeader` ou `styled()`/`sx`.

---

## 7. Tecnologias e Mecanismos de Estilização Identificados

| Tecnologia / Biblioteca | Versão (`package.json`) | Papel na Arquitetura Visual | Status de Uso Real | Evidência |
| :--- | :--- | :--- | :--- | :---: |
| `@mui/material` | `^9.0.0` | Motor principal de Design System, `createTheme`, `CssBaseline`, `sx`, `styled`, `useColorScheme` e CSS Variables nativas | Ativo em toda a aplicação | `E1` |
| `@emotion/react` & `@emotion/styled` | `^11.14.0` | Motor CSS-in-JS subjacente ao MUI (`styled()`, `sx`, `@keyframes`) | Ativo em 173 arquivos (`sx`) e 39 arquivos (`styled`) | `E1` |
| `minimal-shared` | `^1.0.3` | Utilitários de tema e estilização: `varAlpha`, `createPaletteChannel`, `pxToRem`, ` setFont`, `mergeClasses`, `noRtlFlip` | Ativo em 27+ arquivos | `E1` |
| `stylis` & `stylis-plugin-rtl` | `4.2.0` / `^2.1.1` | Cache Emotion customizado para inversão de layout Right-to-Left (`src/theme/with-settings/right-to-left.tsx`) | Ativo apenas quando `direction === 'rtl'` | `E1` |
| `framer-motion` | `^12.34.2` | Animações declarativas (`LazyMotion` + `domMax`, `m.*`, `AnimateLogoRotate`, `AnimateBorder`, `AnimateText`, `ScrollProgress`) | Ativo no `App` (`MotionLazy`), `SplashScreen` e `animate/*` | `E1` |
| `three` | `^0.183.2` | Renderização WebGL 3D em `<canvas>` (`Web3GlobeScene`, `GamerIntroScene`) | Ativo em `ThreeSplashView` e `GlobeBackground` | `E1` |
| `apexcharts` & `react-apexcharts` | `5.3.6` / `^1.7.0` | Gráficos vetoriais SVG (Donut, Area, Bar) encapsulados por `Chart` e `useChart` | Ativo em `CockpitDashboardPage`, `Ledger`, `IPFS` | `E1` |
| `sonner` | `^2.0.7` | Sistema de toasts estilizado via `SnackbarRoot = styled(Toaster)` | Ativo globalmente em `App` (`<Snackbar />`) | `E1` |
| `nprogress` | `^0.2.0` | Barra de progresso de navegação estilizada via `src/shared/components/progress-bar/styles.css` (`--palette-primary-main`) | Ativo globalmente em `App` (`<ProgressBar />`) | `E1` |
| `simplebar-react` | `^3.3.2` | Barras de rolagem customizadas estilizadas via `src/shared/components/scrollbar/styles.css` (`--palette-text-disabled`) | Ativo em `AccountDrawer`, `NavSection`, tabelas | `E1` |
| `@iconify/react` | `^6.0.2` | Renderização de ícones SVG com coleção offline registrada em `src/shared/components/iconify/icon-sets.ts` | Ativo em toda a UI | `E1` |
| `@fontsource-variable/public-sans`, `@fontsource/barlow`, `@fontsource/orbitron` | `^5.2.10` / `^5.2.8` | Fontes `.woff2` empacotadas localmente via Vite para operação 100% offline | Ativo em `src/main.tsx` | `E1` |
| `pdfjs-dist` | `^5.5.207` | Renderização de páginas PDF em `<canvas>` HiDPI (`PdfPageCanvas.tsx`) | Ativo em `PdfViewerLayout` e `TemplatePreviewDialog` | `E1` |
| **Typst** (Rust crate no backend Tauri) | Nativo (`src-tauri`) | Motor de composição tipográfica de documentos PDF oficiais (`src-tauri/templates/core/*.typ`) | Ativo via IPC para geração de PDFs ABNT | `E1` |
| **CSS Puro (`.css`)** | Nativo (Vite) | 6 arquivos `.css`: `src/global.css`, `blockchain-cube/styles.css`, `ipfs-cube/styles.css`, `chart/styles.css`, `progress-bar/styles.css`, `scrollbar/styles.css` | Ativo | `E1` |
| **Tailwind CSS / PostCSS** | **Não instalado** | Não existem `tailwind.config.*` nem `postcss.config.*` no projeto | Ausente (comentário residual em `animate-text.tsx` apenas cita doc de `.sr-only`) | `E1` |

---

## 8. Auditoria Profunda de `src/theme/`

### 8.1. Mapa Completo dos 25 Arquivos de `src/theme/`

| # | Caminho do Arquivo | Linhas | Papel Arquitetural | Exportações Principais | Consumidores Diretos | Status | Evidência |
| :---: | :--- | :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | `src/theme/index.ts` | 15 | Barrel file oficial do Theme System | `* from './core'`, `* from './types'`, `* from './theme-config'`, `* from './create-theme'`, `* from './create-classes'`, `* from './theme-provider'`, `* from './with-settings'`, `getLiquidGlassSx`, `SurfaceCardHeader` | `src/app/providers/theme-provider.tsx`, `src/test/theme-system-phase1.spec.tsx` | **Ativo (Oficial)** | `E1` |
| 2 | `src/theme/theme-config.ts` | 296 | **Fonte Única de Verdade (SSOT)** de tokens visuais | `themeConfig`, `ThemeConfig` | `create-theme.ts`, `theme-provider.tsx`, `core/palette.ts`, `core/typography.ts`, `core/shadows.ts`, `core/custom-shadows.ts`, `core/components/index.ts`, `with-settings/color-presets.ts`, `liquid-glass.ts`, `surface-card-header.tsx`, `settings/index.ts` | **Ativo (SSOT)** | `E1` |
| 3 | `src/theme/create-theme.ts` | 64 | Fábrica central do tema MUI v9 com CSS Variables | `createTheme`, `baseTheme` | `src/theme/theme-provider.tsx`, `src/test/devos-layout.spec.tsx`, `src/test/theme-system-phase1.spec.tsx` | **Ativo (Oficial)** | `E1` |
| 4 | `src/theme/theme-provider.tsx` | 61 | Provedor React (`ThemeVarsProvider` + `CssBaseline` + `Rtl` + `SettingsThemeBridge`) | `ThemeProvider`, `ThemeProviderProps` | `src/app/providers/theme-provider.tsx` | **Ativo (Oficial)** | `E1` |
| 5 | `src/theme/types.ts` | 145 | Contratos TypeScript do Theme System e `SettingsState` | `ThemeColorScheme`, `ThemeConfigPalette`, `ThemeSurfaces`, `ThemeBorders`, `ThemeGradients`, `ThemeLiquidGlass`, `PaletteColorNoChannels`, `PaletteColorWithChannels`, `CustomShadows`, `SettingsState`, `ThemeOptions`, `Theme` | Toda a árvore `src/theme/*` e consumidores TS | **Ativo (Oficial)** | `E1` |
| 6 | `src/theme/extend-theme-types.d.ts` | 141 | Module augmentation para `@mui/material/styles` | Estende `Palette`, `PaletteOptions`, `Theme`, `ThemeOptions`, `ThemeVars`, `TypeBackground`, `TypeText`, `TypographyVariants` | Compilador TypeScript global | **Ativo (Oficial)** | `E1` |
| 7 | `src/theme/create-classes.ts` | 9 | Gerador de nomes de classes CSS prefixadas com `devos__` | `createClasses` | 15 componentes em `src/app/layouts/core/classes.ts` e `src/shared/components/*` | **Ativo (Oficial)** | `E1` |
| 8 | `src/theme/core/index.ts` | 8 | Barrel file dos módulos `core` | Reexporta `mixins`, `opacity`, `palette`, `shadows`, `typography`, `components`, `custom-shadows` | `src/theme/index.ts`, `src/theme/create-theme.ts` | **Ativo (Oficial)** | `E1` |
| 9 | `src/theme/core/palette.ts` | 146 | Derivação de canais RGB (`*Channel`), `palette`, `surfaces`, `borders`, `gradients`, `liquidGlass` por esquema | `palette`, `surfaces`, `borders`, `gradients`, `liquidGlass`, `primary`, `secondary`, `info`, `success`, `warning`, `error`, `common`, `grey`, `text`, `background`, `action`, `baseAction` | `create-theme.ts`, `shadows.ts`, `custom-shadows.ts`, `update-core.ts` | **Ativo (Oficial)** | `E1` |
| 10 | `src/theme/core/typography.ts` | 111 | Escala tipográfica responsiva (`pxToRem`, `setFont`, `h1`..`h6`, `fontSecondaryFamily`, `fontMonoFamily`) | `typography` | `create-theme.ts`, `core/index.ts` | **Ativo (Oficial)** | `E1` |
| 11 | `src/theme/core/shadows.ts` | 46 | Array de 25 elevações (`shadows[0..24]`) para `light` e `dark` | `shadows` | `create-theme.ts`, `core/index.ts` | **Ativo (Oficial)** | `E1` |
| 12 | `src/theme/core/custom-shadows.ts` | 68 | Sombras institucionais (`z1`..`z24`, `card`, `dialog`, `dropdown`, `primary`..`error`) | `customShadows`, `createColorShadow` | `create-theme.ts`, `update-core.ts` | **Ativo (Oficial)** | `E1` |
| 13 | `src/theme/core/opacity.ts` | 30 | Tokens numéricos de opacidade para estados e superfícies | `opacity` | `core/index.ts` (não injetado em `baseTheme` em `create-theme.ts`) | **Parcialmente Órfão** | `E1` |
| 14 | `src/theme/core/components/index.ts` | 212 | Overrides globais de componentes MUI (`MuiCssBaseline`, `MuiCard`, `MuiButton`, `MuiChip`, `MuiFab`, `MuiBadge`, `MuiAlert`) | `components` | `create-theme.ts` | **Ativo (com colisão em `MuiCssBaseline`)** | `E1` |
| 15 | `src/theme/core/mixins/index.ts` | 6 | Barrel file de mixins CSS | `* from './text'`, `* from './border'`, `* from './mixins'`, `* from './background'`, `* from './global-styles-components'` | `core/index.ts` | **Ativo** | `E1` |
| 16 | `src/theme/core/mixins/mixins.ts` | 18 | Objeto `mixins` injetado no tema (`bgGradient`, `bgBlur`, `maxLine`, `textGradient`, `borderGradient`, ` hideScrollY`, `hideScrollX`) | `mixins` | `create-theme.ts` | **Ativo (Pouco consumido)** | `E1` |
| 17 | `src/theme/core/mixins/background.ts` | 29 | Helpers `bgGradient` e `bgBlur` (`backdropFilter: blur(6px)`) | `bgGradient`, `bgBlur`, `BgGradientProps`, `BgBlurProps` | `mixins.ts` | **Ativo (Substituído na prática por `getLiquidGlassSx`)** | `E1` |
| 18 | `src/theme/core/mixins/border.ts` | 26 | Helper `borderGradient` com máscara CSS `xor`/`exclude` e fallback `#F0B90B`/`#1E2329` | `borderGradient`, `BorderGradientProps` | `mixins.ts` (`animate-border.tsx` duplica sua própria função `borderGradient` local!) | **Duplicado em `animate-border.tsx`** | `E1` |
| 19 | `src/theme/core/mixins/text.ts` | 26 | Helpers `maxLine` (`-webkit-line-clamp`) e `textGradient` (`-webkit-background-clip: text`) | `maxLine`, `textGradient`, `MaxLineProps` | `mixins.ts` | **Ativo (Pouco consumido)** | `E1` |
| 20 | `src/theme/core/mixins/global-styles-components.ts` | 17 | Helpers de estilo compartilhado (`menuItemStyles`, `paperStyles`, `filledStyles`, `softStyles`) | `menuItemStyles`, `paperStyles`, `filledStyles`, `softStyles` | **Nenhum consumidor real** — todas as 4 funções retornam `{}` (stubs vazios!) | **Stub Incompleto / Código Morto** | `E1` |
| 21 | `src/theme/with-settings/index.ts` | 5 | Barrel file de `with-settings` | `Rtl`, `primaryColorPresets`, `secondaryColorPresets`, `updateCoreWithSettings`, `updateComponentsWithSettings` | `create-theme.ts`, `theme-provider.tsx` | **Ativo** | `E1` |
| 22 | `src/theme/with-settings/color-presets.ts` | 57 | Presets alternativos de cores (`default` = Binance Gold, `preset1` = Emerald `#00A76F`, `preset2` = Cyan `#078DEE`, `preset3` = Purple `#7635DC`, `preset4` = Blue `#2065D1`, `preset5` = Orange `#FDA92D`) | `primaryColorPresets`, `secondaryColorPresets`, `ThemeColorPreset` | `update-core.ts` | **Ativo no código, mas sem UI seletora** | `E1` |
| 23 | `src/theme/with-settings/right-to-left.tsx` | 27 | Provedor Emotion `<CacheProvider>` com `stylis-plugin-rtl` e sincronização `document.dir` | `Rtl` | `src/theme/theme-provider.tsx` | **Ativo** | `E1` |
| 24 | `src/theme/with-settings/update-components.ts` | 48 | Sobrescreve `MuiCssBaseline` com `:root` typography vars, `html.fontSize` e `.MuiCard-root` shadow em `hight` contrast | `updateComponentsWithSettings` | `create-theme.ts` | **Ativo (Colide com `core/components/index.ts`)** | `E1` |
| 25 | `src/theme/with-settings/update-core.ts` | 66 | Aplica `direction`, `fontFamily`, `contrast: 'hight'` (`background.default = grey[200]`/`grey[900]`) e `primaryColor` preset ao `theme` | `updateCoreWithSettings` | `create-theme.ts` | **Ativo** | `E1` |

### 8.2. Fichas Técnicas Detalhadas dos Arquivos Críticos do Núcleo

#### Ficha Técnica 1 — `src/theme/theme-config.ts`
- **Responsabilidade:** Fonte única de verdade (SSOT) para todos os tokens visuais estáticos do DevOS Desktop.
- **Símbolos Exportados:** `themeConfig` (constante imutável) e `ThemeConfig` (tipo inferido).
- **Dependências:** `@mui/material/styles` (`CommonColors`).
- **Consumidores:** 11 arquivos diretos e toda a aplicação indiretamente via `createTheme()`.
- **Tokens Definidos:**
  - `classesPrefix: 'devos'`, `modeStorageKey: 'theme-mode'`, `defaultMode: 'light'`, `cssVariables: { cssVarPrefix: '', colorSchemeSelector: 'data-color-scheme' }`.
  - `direction: 'ltr'`, `compactLayout: false`, `contrast: 'default'`, `navLayout: 'vertical'`, `primaryColor: 'default'`, `fontSize: 16`.
  - `fontFamily`: `primary: 'Public Sans Variable'`, `secondary: 'Barlow'`, `display: 'Orbitron'`, `mono: 'JetBrains Mono, Fira Code, monospace'`.
  - `palette`: `primary` (Binance Gold `#FEF6D8` / `#FCD535` / `#F0B90B` / `#C99400` / `#8A6100`, `contrastText: '#1E2329'`), `secondary` (`#8E33FF`), `info` (`#00B8D9`), `success` (`#0ECB81`), `warning` (`#F0B90B`), `error` (`#F6465D`), `common` (`black: '#0B0E11'`, `white: '#FFFFFF'`), `grey` (`50: '#F9FAFB'` .. `800: '#1E2329'`, `900: '#0B0E11'`), `text` (`light` / `dark`), `background` (`light` / `dark`).
  - `surfaces` (`light` / `dark`), `borders` (`light` / `dark` + `opacity`), `gradients` (6 globais + 3 por esquema), `liquidGlass` (`blur: 'blur(2px)'`, `defaults: { borderRadius: 20, borderWidth: 1.5 }`, `light` / `dark`).
- **Riscos/Observações:** Nota-se o typo legado `'hight'` no tipo `SettingsState['contrast']` em `src/theme/types.ts` (linha 115: `contrast?: 'default' | 'hight'`).

#### Ficha Técnica 2 — `src/theme/create-theme.ts`
- **Responsabilidade:** Construir a instância `Theme` do MUI v9 combinando `baseTheme`, configurações dinâmicas (`settingsState`) e `themeOverrides`.
- **Fluxo Interno:**
  1. Define `baseTheme: ThemeOptions` com `colorSchemes: { light: { palette, shadows, customShadows, surfaces, borders, gradients, liquidGlass }, dark: { ... } }`, `mixins`, `components`, `typography`, `shape: { borderRadius: 8 }`, `direction`, `cssVariables`.
  2. Se `settingsState` for fornecido (o que **sempre ocorre** no `ThemeProvider` de produção), executa `updateCoreWithSettings(initialTheme, settingsState)` e `updateComponentsWithSettings(components, settingsState)`.
  3. Invoca `createMuiTheme(updatedCore, updatedComponents, localeComponents, themeOverrides)`.
- **Achado Forense (`E1`):** `src/theme/core/opacity.ts` é exportado em `src/theme/core/index.ts`, mas **não é incluído** em `baseTheme.colorSchemes` nem em `baseTheme` dentro de `create-theme.ts`. Consequentemente, os tokens de `opacity` (`filled`, `outlined`, `soft`, `glass`, `hover`, `selected`, `focus`) não são gerados como variáveis CSS `--opacity-*` pelo MUI.

#### Ficha Técnica 3 — `src/theme/core/components/index.ts` vs `src/theme/with-settings/update-components.ts`
- **Responsabilidade:** Definir `styleOverrides` e `defaultProps` globais para componentes MUI.
- **Componentes Cobertos (apenas 7 de ~50 componentes MUI usados no app):**
  1. `MuiCssBaseline`: injeta `--font-primary`, `--font-secondary`, `--font-display`, `--font-mono` em `:root`.
  2. `MuiCard`: aplica `borderRadius: 20`, `getLiquidGlassSx({ isDark: false })` no modo base e `...theme.applyStyles('dark', getLiquidGlassSx({ isDark: true }))` no modo escuro.
  3. `MuiButton`: `borderRadius: 8`, `fontWeight: 700`, `textTransform: 'none'`; variante `containedPrimary` recebe gradiente institucional (`theme.vars.gradients.primary`), texto `#1E2329`, sombra dourada e hover `translateY(-1px)`; variante `outlinedPrimary` recebe borda `institutionalStrong`.
  4. `MuiChip`: `fontWeight: 600`, `borderRadius: 8`, e variante customizada `soft` (com cores `primary`, `success`, `warning`, `error`, `info` adaptadas via `theme.applyStyles('dark', ...)`).
  5. `MuiFab`: `color: 'primary'` por padrão, gradiente `theme.vars.gradients.primary`, `color: '#1E2329'`.
  6. `MuiBadge`: classe `.MuiBadge-dot` com `boxShadow: '0 0 0 2px var(--palette-background-paper)'`.
  7. `MuiAlert`: `borderRadius: 12`, `border: '1px solid'`, com cores semânticas para `standardSuccess`, `standardWarning`, `standardError`, `standardInfo`.
- **Lacuna Crítica de Cobertura (`E1`):** Componentes amplamente usados na aplicação **não possuem override global no Theme System**: `MuiPaper`, `MuiDialog`, `MuiDrawer`, `MuiPopover`, `MuiMenu`, `MuiMenuItem`, `MuiTable`, `MuiTableHead`, `MuiTableRow`, `MuiTableCell`, `MuiTextField`, `MuiOutlinedInput`, `MuiSelect`, `MuiTabs`, `MuiTab`, `MuiTooltip`, `MuiSwitch`, `MuiCheckbox`, `MuiLinearProgress`, `MuiSkeleton`, `MuiAvatar`, `MuiIconButton`. Por isso, dezenas de telas precisam reestilizar `TableCell`, `TextField`, `Dialog`, `Drawer` e `Paper` manualmente via `sx`!

---

## 9. Fonte Real da Configuração Visual (Single Source of Truth vs Fragmentação)

A auditoria confirma que **`src/theme/theme-config.ts` é a Fonte Única de Verdade (SSOT) pretendida e formalizada na Fase 1**, mas na prática **coexiste com 5 fontes paralelas de configuração visual**:

| Fonte de Configuração | Localização | Escopo de Controle | Relação com `theme-config.ts` | Evidência |
| :--- | :--- | :--- | :--- | :---: |
| **1. SSOT Oficial** | `src/theme/theme-config.ts` | Paleta Binance Gold & Carbon, superfícies, bordas, gradientes, Liquid Glass, tipografia | Fonte canônica primária | `E1` |
| **2. Presets Minimal UI** | `src/theme/with-settings/color-presets.ts` | `default` importa de `themeConfig`, mas `preset1`..`preset5` contêm hexadecimais hardcoded (`#00A76F`, `#078DEE`, `#7635DC`, `#2065D1`, `#FDA92D`) | Parcialmente integrado (`default` usa `themeConfig`) | `E1` |
| **3. Tokens Edger Lights** | `src/shared/components/edger-lights/edger-tokens.ts` | Define `EDGER_COLORS` e `EDGER_GRADIENTS` mapeando `var(--palette-*)` com fallbacks hexadecimais Binance Gold | Integrado via CSS Variables do `themeConfig` | `E1` |
| **4. Tokens CSS 3D Isolados** | `src/shared/components/blockchain-cube/styles.css` e `src/shared/components/ipfs-cube/styles.css` | Define variáveis CSS próprias (`--bchain-*`, `--primary: #10b981`) desconectadas de `--palette-*` | **Independente / Desconectado** | `E1` |
| **5. Tokens Documentais ABNT / Typst** | `src-tauri/templates/core/branding.typ`, `typography.typ`, `src/shared/components/abnt-document/*`, `CessaoPosseContent.tsx` | Paleta institucional de impressão/PDF (`#111827`, `#D4AF37`, `#0A3B18`, `#002776`, `#10B981`, fontes `Roboto`/`Arial`) | **Independente** (Justificado para fidelidade de impressão A4, porém sem contrato compartilhado TS/Typst) | `E1` |
| **6. Paleta Legada de Boot / Splash / Auth** | `index.html`, `src-tauri/tauri*.conf.json`, `src/shared/components/three-splash/*`, `src/modules/authentication/presentation/components/*` | Paleta Navy/Cyan (`#0b0f19`, `#00b8d9`, `#0c68e9`, `#60a5fa`, `#020617`) | **Conflitante / Legado Não Migrado** | `E1` |

---

## 10. Inventário Completo de Design Tokens

### 10.1. Tokens de Cores Semânticas e Neutras (`themeConfig.palette` & `src/theme/core/palette.ts`)

| Token (JS / TS) | Variável CSS Gerada (`theme.vars.*`) | Valor Light Mode | Valor Dark Mode | Canal RGB (`*Channel`) | Consumidores Principais | Evidência |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| `palette.primary.lighter` | `--palette-primary-lighter` | `#FEF6D8` | `#FEF6D8` | `254 246 216` | `MuiChip`, `NavItem`, `AccountLayout`, `NodeDashboard` | `E1` |
| `palette.primary.light` | `--palette-primary-light` | `#FCD535` | `#FCD535` | `252 213 53` | `SurfaceCardHeader`, `NavItem`, `EdgerLights`, `MuiChip` | `E1` |
| `palette.primary.main` | `--palette-primary-main` | `#F0B90B` | `#F0B90B` | `240 185 11` | Global (`MuiButton`, `NProgress`, `ApexCharts`, `DevOSLayout`) | `E1` |
| `palette.primary.dark` | `--palette-primary-dark` | `#C99400` | `#C99400` | `201 148 0` | `AnimateLogo`, `Illustrations`, `NavSection` | `E1` |
| `palette.primary.darker` | `--palette-primary-darker` | `#8A6100` | `#8A6100` | `138 97 0` | `MuiChip` (Light Mode), `EdgerLights` | `E1` |
| `palette.primary.contrastText` | `--palette-primary-contrastText` | `#1E2329` | `#1E2329` | `30 35 41` | `MuiButton`, `MuiFab`, `Label` | `E1` |
| `palette.secondary.lighter`..`darker` | `--palette-secondary-*` | `#EFD6FF` / `#C684FF` / `#8E33FF` / `#5119B7` / `#27097A` | Idem (`contrastText: #FFFFFF`) | `142 51 255` (main) | `ApexCharts`, `EdgerLights` | `E1` |
| `palette.info.lighter`..`darker` | `--palette-info-*` | `#CAFDF5` / `#61F3F3` / `#00B8D9` / `#006C9C` / `#003768` | Idem (`contrastText: #FFFFFF`) | `0 184 217` (main) | `MuiAlert`, `MuiChip`, `StatusBadge`, `EdgerLights` | `E1` |
| `palette.success.lighter`..`darker` | `--palette-success-*` | `#E6FAF0` / `#5BE49B` / `#0ECB81` / `#059669` / `#03543F` | Idem (`contrastText: #FFFFFF`) | `14 203 129` (main) | `MuiAlert`, `MuiChip`, `Ledger`, `NodeDashboard`, `Wallets` | `E1` |
| `palette.warning.lighter`..`darker` | `--palette-warning-*` | `#FEF6D8` / `#FCD535` / `#F0B90B` / `#C99400` / `#8A6100` | Idem (`contrastText: #1E2329`) | `240 185 11` (main) | `MuiAlert`, `MuiChip`, `StatusBadge`, `VaultStatusMetric` | `E1` |
| `palette.error.lighter`..`darker` | `--palette-error-*` | `#FFE9EC` / `#FF8F9C` / `#F6465D` / `#C81E3A` / `#7A091D` | Idem (`contrastText: #FFFFFF`) | `246 70 93` (main) | `MuiAlert`, `MuiChip`, `PowerButton`, `BlockMiningCard` | `E1` |
| `palette.common.black` / `white` | `--palette-common-black` / `white` | `#0B0E11` / `#FFFFFF` | `#0B0E11` / `#FFFFFF` | `11 14 17` / `255 255 255` | Sombras, overlays, `NavItem`, `DevOSLayout` | `E1` |
| `palette.grey[50..900]` | `--palette-grey-50`..`900` | `50:#F9FAFB`, `100:#F3F4F6`, `200:#EAECEF`, `300:#DCE0E5`, `400:#B7BDC6`, `500:#848E9C`, `600:#5E6673`, `700:#2B3139`, `800:#1E2329`, `900:#0B0E11` | Idem | Gerados para todos os níveis (`50Channel`..`900Channel`) | Superfícies, bordas, cabeçalhos carbono, textos | `E1` |
| `palette.text.primary` | `--palette-text-primary` | `#1E2329` | `#EAECEF` | `30 35 41` (L) / `234 236 239` (D) | Tipografia global, `CssBaseline` | `E1` |
| `palette.text.secondary` | `--palette-text-secondary` | `#474D57` | `#848E9C` | `71 77 87` (L) / `132 142 156` (D) | Subtítulos, labels, `NavSection` | `E1` |
| `palette.text.disabled` | `--palette-text-disabled` | `#929AA5` | `#5E6673` | `146 154 165` (L) / `94 102 115` (D) | Controles desabilitados, `SimpleBar` scrollbar | `E1` |
| `palette.background.paper` | `--palette-background-paper` | `#F5F7FA` | `#181A20` | `245 247 250` (L) / `24 26 32` (D) | Cards, Drawers, Popovers, Tabelas | `E1` |
| `palette.background.default` | `--palette-background-default` | `#E9EDF3` | `#0B0E11` | `233 237 243` (L) / `11 14 17` (D) | `body` background global | `E1` |
| `palette.background.subtle` | `--palette-background-subtle` | `#DFE5EE` | `#14181D` | `223 229 238` (L) / `20 24 29` (D) | `NavItem`, superfícies secundárias | `E1` |
| `palette.background.neutral` | `--palette-background-neutral` | `#E2E7F0` | `#1E2329` | `226 231 240` (L) / `30 35 41` (D) | `ApexCharts` radar/track, skeletons, inputs | `E1` |
| `palette.background.elevated` | `--palette-background-elevated` | `#EEF2F7` | `#232830` | `238 242 247` (L) / `35 40 48` (D) | Modais, popovers destacados | `E1` |
| `palette.divider` | `--palette-divider` | `rgba(30, 35, 41, 0.12)` | `rgba(255, 255, 255, 0.08)` | *(sem canal)* | Divisores de listas, tabelas e cabeçalhos | `E1` |

### 10.2. Tokens de Superfícies, Bordas, Gradientes e Liquid Glass

| Categoria | Token (`theme.vars.*`) | Variável CSS | Valor Light Mode | Valor Dark Mode | Evidência |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Surfaces** | `surfaces.primary` | `--surfaces-primary` | `#F5F7FA` | `#181A20` | `E1` |
| **Surfaces** | `surfaces.secondary` | `--surfaces-secondary` | `#DFE5EE` | `#14181D` | `E1` |
| **Surfaces** | `surfaces.elevated` | `--surfaces-elevated` | `#EEF2F7` | `#232830` | `E1` |
| **Surfaces** | `surfaces.translucent` | `--surfaces-translucent` | `rgba(245, 247, 250, 0.85)` | `rgba(24, 26, 32, 0.85)` | `E1` |
| **Surfaces** | `surfaces.glass` | `--surfaces-glass` | `linear-gradient(135deg, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.14) 100%)` | `linear-gradient(135deg, rgba(30, 35, 41, 0.45) 0%, rgba(11, 14, 17, 0.25) 100%)` | `E1` |
| **Surfaces** | `surfaces.glassHeader` | `--surfaces-glassHeader` | `linear-gradient(180deg, rgba(245, 247, 250, 0.90) 0%, rgba(233, 237, 243, 0.78) 100%)` | `linear-gradient(180deg, rgba(24, 26, 32, 0.85) 0%, rgba(11, 14, 17, 0.72) 100%)` | `E1` |
| **Surfaces** | `surfaces.glassOverlay` | `--surfaces-glassOverlay` | `rgba(233, 237, 243, 0.72)` | `rgba(11, 14, 17, 0.72)` | `E1` |
| **Borders** | `borders.subtle` | `--borders-subtle` | `rgba(30, 35, 41, 0.11)` | `rgba(255, 255, 255, 0.08)` | `E1` |
| **Borders** | `borders.institutional` | `--borders-institutional` | `rgba(240, 185, 11, 0.24)` | `rgba(240, 185, 11, 0.24)` | `E1` |
| **Borders** | `borders.institutionalStrong` | `--borders-institutionalStrong` | `rgba(240, 185, 11, 0.48)` | `rgba(240, 185, 11, 0.45)` | `E1` |
| **Borders** | `borders.focus` | `--borders-focus` | `#F0B90B` | `#FCD535` | `E1` |
| **Borders** | `borders.lightHighlight` | `--borders-lightHighlight` | `rgba(255, 255, 255, 0.72)` | `rgba(255, 255, 255, 0.06)` | `E1` |
| **Gradients** | `gradients.primary` | `--gradients-primary` | `linear-gradient(135deg, #FCD535 0%, #F0B90B 100%)` | Idem | `E1` |
| **Gradients** | `gradients.primaryHover` | `--gradients-primaryHover` | `linear-gradient(135deg, #FFE252 0%, #FCD535 100%)` | Idem | `E1` |
| **Gradients** | `gradients.carbonHeaderLight` | `--gradients-carbonHeaderLight` | `linear-gradient(135deg, #1E2329 0%, #2B3139 55%, #1E2329 100%)` | Idem | `E1` |
| **Gradients** | `gradients.carbonHeaderDark` | `--gradients-carbonHeaderDark` | `linear-gradient(135deg, #14181D 0%, #1E2329 55%, #181A20 100%)` | Idem | `E1` |
| **Gradients** | `gradients.carbonCapsule` | `--gradients-carbonCapsule` | `linear-gradient(145deg, #1E2329 0%, #2B3139 100%)` | Idem | `E1` |
| **Gradients** | `gradients.goldAccentLine` | `--gradients-goldAccentLine` | `linear-gradient(90deg, rgba(240,185,11,0.55) 0%, rgba(252,213,53,0.18) 50%, transparent 100%)` | Idem | `E1` |
| **Gradients** | `gradients.heroRadial` | `--gradients-heroRadial` | `radial-gradient(circle at 20% 0%, rgba(240, 185, 11, 0.14) 0%, transparent 60%)` | `radial-gradient(circle at 20% 0%, rgba(240, 185, 11, 0.16) 0%, transparent 65%)` | `E1` |
| **Gradients** | `gradients.surfaceElevated` | `--gradients-surfaceElevated` | `linear-gradient(180deg, #F8FAFC 0%, #EEF2F7 100%)` | `linear-gradient(180deg, #1E2329 0%, #181A20 100%)` | `E1` |
| **Gradients** | `gradients.cardRim` | `--gradients-cardRim` | `conic-gradient(from 45deg, ...)` (branco + ouro `0.45`) | `conic-gradient(from 45deg, ...)` (branco + ouro `0.35`) | `E1` |
| **LiquidGlass** | `liquidGlass.blur` | `--liquidGlass-blur` | `blur(2px)` | `blur(2px)` | `E1` |
| **LiquidGlass** | `liquidGlass.background` | `--liquidGlass-background` | `linear-gradient(135deg, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.14) 100%)` | `linear-gradient(135deg, rgba(30, 35, 41, 0.45) 0%, rgba(11, 14, 17, 0.25) 100%)` | `E1` |
| **LiquidGlass** | `liquidGlass.boxShadow` | `--liquidGlass-boxShadow` | Sombra externa `0 8px 32px rgba(145,158,171,0.12)` + 4 `inset` (vidro claro) | Sombra externa `0 12px 36px rgba(0,0,0,0.55)` + 3 `inset` (ouro/carbono) | `E1` |
| **LiquidGlass** | `liquidGlass.rimBackground` | `--liquidGlass-rimBackground` | `conic-gradient(...)` specular light | `conic-gradient(...)` specular dark | `E1` |
| **LiquidGlass** | `liquidGlass.rimBoxShadow` | `--liquidGlass-rimBoxShadow` | `0 0 10px rgba(255, 255, 255, 0.35)` | `0 0 12px rgba(240, 185, 11, 0.12)` | `E1` |

---

## 11. Grafo de Dependência dos Tokens

O fluxo de transformação de um token desde a definição até o DOM segue a cadeia abaixo (`E1`):

1. **Definição Primária (`src/theme/theme-config.ts`):**
   - Valores literais estáticos em `themeConfig.palette`, `themeConfig.surfaces`, `themeConfig.borders`, `themeConfig.gradients`, `themeConfig.liquidGlass`, `themeConfig.fontFamily`.
2. **Derivação de Canais e Esquemas (`src/theme/core/palette.ts`, `shadows.ts`, `custom-shadows.ts`, `typography.ts`):**
   - `createPaletteChannel()` adiciona propriedades `*Channel` (ex.: `primary.main` `#F0B90B` → `primary.mainChannel` `'240 185 11'`).
   - `varAlpha(channel, opacity)` constrói `rgba(240 185 11 / <opacity>)` ou `rgba(var(--palette-primary-mainChannel) / <opacity>)`.
3. **Compilação de Variáveis CSS pelo MUI v9 (`src/theme/create-theme.ts`):**
   - `createMuiTheme` gera seletores CSS para `:root, [data-color-scheme="light"]` e `[data-color-scheme="dark"]` expondo `theme.vars.palette.*`, `theme.vars.shadows.*`, `theme.vars.customShadows.*`, `theme.vars.surfaces.*`, `theme.vars.borders.*`, `theme.vars.gradients.*`, `theme.vars.liquidGlass.*`.
4. **Injeção Global no DOM (`src/theme/theme-provider.tsx`):**
   - `ThemeVarsProvider` + `CssBaseline` injetam as `<style>` tags no `<head>` do WebView.
5. **Ponte de Tokens Derivados de Layout e Navegação:**
   - `src/app/layouts/core/css-vars.ts` (`layoutSectionCssVars`) deriva `--layout-nav-bg`, `--layout-nav-border-color`, `--layout-header-blur`, `--layout-header-zIndex`, `--layout-header-mobile-height`, `--layout-header-desktop-height`.
   - `src/app/layouts/devos/layout.tsx` (`devosLayoutCssVars`) deriva `--layout-nav-vertical-width: 280px`, `--layout-nav-mini-width: 88px`, `--layout-nav-horizontal-height: 64px`.
   - `src/shared/components/nav-section/styles/css-vars.ts` (`navSectionCssVars`) deriva 27 variáveis `--nav-*` a partir de `theme.vars.palette.*`.
   - `src/shared/components/edger-lights/edger-tokens.ts` deriva `EDGER_COLORS` e `EDGER_GRADIENTS` a partir de `var(--palette-*)`.

---

## 12. Tipografia e Fontes

### 12.1. Famílias Tipográficas Configuradas e Empacotadas

| Papel Tipográfico | Família (`themeConfig.fontFamily`) | Variável CSS (`:root`) | Pacote Local (`src/main.tsx`) | Pesos Importados | Uso Real na Aplicação | Evidência |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **Primária (UI / Corpo)** | `'Public Sans Variable'` | `--font-primary` | `@fontsource-variable/public-sans` | Variável (`100..900`) | Corpo de texto, tabelas, inputs, botões, labels (`body1`, `body2`, `subtitle1`, `subtitle2`, `caption`, `overline`) | `E1` |
| **Secundária (Headings)** | `'Barlow'` | `--font-secondary` | `@fontsource/barlow` | `400`, `500`, `600`, `700`, `800` | Headings `h1`..`h6` em `src/theme/core/typography.ts` | `E1` |
| **Display (Institucional / Web3)** | `'Orbitron'` | `--font-display` | `@fontsource/orbitron` | `500`, `600`, `700`, `800`, `900` | `DevOSLayout` brand header, `ThreeSplashView`, `FormHead`, `BlockMiningCard`, `BlockchainCube`, `PowerButton`, `NodeDashboard` | `E1` |
| **Monoespaçada (Hashes / Código)** | `'JetBrains Mono, Fira Code, monospace'` | `--font-mono` | **Nenhum pacote `@fontsource` instalado!** | Fallback do SO (`monospace`) | Hashes SHA-256, CIDs IPFS, endereços de carteira, nonces, logs | `E1` |
| **Documental ABNT (Tela/Print)** | `'Arial', 'Helvetica', sans-serif` | *(inline `sx`)* | Fontes do SO | `400`, `700`, `800` | `src/shared/components/abnt-document/*` (7 arquivos, 20 ocorrências) e `CessaoPosseContent.tsx` | `E1` |
| **Documental PDF Nativo (Typst)** | `("Roboto", "Liberation Sans", "Arial")` e `("Roboto Mono", "Liberation Mono", "DejaVu Sans Mono", "monospace")` | *(Typst `typography.typ`)* | Fontes do SO / Typst runtime | Regular, Bold | `src-tauri/templates/core/typography.typ` | `E1` |

### 12.2. Escala Tipográfica (`src/theme/core/typography.ts`)
- **`h1`**: `40/64` (`2.5rem` base → `3.25rem` sm → `3.625rem` md → `4rem` lg), `fontWeight: 800`, `lineHeight: 1.25`, `fontFamily: Barlow`.
- **`h2`**: `32/48` (`2rem` → `2.5rem` → `2.75rem` → `3rem`), `fontWeight: 800`, `lineHeight: 1.33`, `fontFamily: Barlow`.
- **`h3`**: `24/32` (`1.5rem` → `1.625rem` → `1.875rem` → `2rem`), `fontWeight: 700`, `lineHeight: 1.5`, `fontFamily: Barlow`.
- **`h4`**: `20/24` (`1.25rem` → `1.25rem` → `1.5rem`), `fontWeight: 700`, `lineHeight: 1.5`, `fontFamily: Barlow`.
- **`h5`**: `18/20` (`1.125rem` → `1.1875rem` → `1.25rem`), `fontWeight: 700`, `lineHeight: 1.5`, `fontFamily: Barlow`.
- **`h6`**: `17/18` (`1.0625rem` → `1.125rem`), `fontWeight: 600`, `lineHeight: 1.55`, `fontFamily: Barlow`.
- **`subtitle1`**: `16px` (`1rem`), `fontWeight: 600`, `lineHeight: 1.5`.
- **`subtitle2`**: `14px` (`0.875rem`), `fontWeight: 600`, `lineHeight: 1.57`.
- **`body1`**: `16px` (`1rem`), `fontWeight: 400`, `lineHeight: 1.5`.
- **`body2`**: `14px` (`0.875rem`), `fontWeight: 400`, `lineHeight: 1.57`.
- **`caption`**: `12px` (`0.75rem`), `fontWeight: 400`, `lineHeight: 1.5`.
- **`overline`**: `12px` (`0.75rem`), `fontWeight: 700`, `lineHeight: 1.5`, `textTransform: 'uppercase'`.
- **`button`**: `14px` (`0.875rem`), `fontWeight: 700`, `lineHeight: 1.71`, `textTransform: 'unset'`.

### 12.3. Achados Forenses de Tipografia
1. **Fontes Monoespaçadas Não Empacotadas (`JetBrains Mono` / `Fira Code`):** `themeConfig.fontFamily.mono` declara `'JetBrains Mono, Fira Code, monospace'`, mas nenhum pacote `@fontsource/jetbrains-mono` ou `@fontsource/fira-code` consta no `package.json`. Em máquinas de usuários finais que não possuem fontes de desenvolvedor instaladas no sistema operacional, todos os hashes, CIDs e chaves criptográficas caem para a fonte `monospace` genérica do sistema (`Courier New` ou `DejaVu Sans Mono`).
2. **FOUT de `Orbitron` no `index.html`:** O splash nativo HTML usa `Orbitron` antes que `src/main.tsx` carregue os arquivos CSS do `@fontsource/orbitron`.
3. **Bypass de `--font-display` e `--font-mono`:** Em 16 arquivos (como `BlockMiningCard`, `PowerButton`, `NodeIdentityHeader`, `FormHead`), a fonte é declarada manualmente como `fontFamily: '"Orbitron", "Public Sans Variable", sans-serif'` ou `fontFamily: 'monospace'` em vez de usar `theme.typography.fontDisplayFamily` / `var(--font-display)` ou `theme.typography.fontMonoFamily` / `var(--font-mono)`.

---

## 13. Superfícies, Liquid Glass, Bordas, Gradientes e Sombras

### 13.1. Arquitetura do `getLiquidGlassSx` (`src/shared/components/liquid-glass/liquid-glass.ts`)
O utilitário `getLiquidGlassSx(options: LiquidGlassOptions)` implementa o efeito **Apple-style Liquid Glass + Binance Gold & Carbon**:
- **Propriedades base:** `position: 'relative'`, `borderRadius: 20` (ou customizado), `background: cfg.background`, `backdropFilter: themeConfig.liquidGlass.blur` (`blur(2px)`), `WebkitBackdropFilter: 'blur(2px)'`, `boxShadow: cfg.boxShadow`, `border: 'none'`, `overflow: 'hidden'`.
- **Anel Especular (`&::before`):** Pseudo-elemento com `padding: '1.5px'`, `background: cfg.rimBackground` (`conic-gradient` com reflexos brancos e ouro `#F0B90B`), máscara CSS `WebkitMaskComposite: 'xor'` / `maskComposite: 'exclude'` e `boxShadow: cfg.rimBoxShadow`.
- **Limitação Arquitetural Identificada (`E1`):**
  - `getLiquidGlassSx` recebe um booleano estático `{ isDark?: boolean }` (default `false`) e lê diretamente o objeto estático `themeConfig.liquidGlass.dark` ou `themeConfig.liquidGlass.light`, **em vez de referenciar as variáveis CSS reativas `theme.vars.liquidGlass.*`**!
  - Em `MuiCard` (`src/theme/core/components/index.ts`, linhas 46–51), isso é contornado aplicando `getLiquidGlassSx({ isDark: false })` na base e `...theme.applyStyles('dark', getLiquidGlassSx({ isDark: true }))` para o seletor escuro (o que duplica todo o bloco CSS, inclusive `position`, `borderRadius`, `backdropFilter` e `&::before`).
  - Porém, nos **10 componentes/páginas** que chamam `getLiquidGlassSx({ isDark: theme.palette.mode === 'dark' })` diretamente em `sx`, o estilo depende de `theme.palette.mode` em runtime JS! Se `getLiquidGlassSx` simplesmente usasse `var(--liquidGlass-background)`, `var(--liquidGlass-boxShadow)`, `var(--liquidGlass-rimBackground)` e `var(--liquidGlass-rimBoxShadow)`, o parâmetro `isDark` nem precisaria existir e a troca Light/Dark seria 100% instantânea via CSS Variables sem duplicar regras CSS.

### 13.2. Arquitetura do `SurfaceCardHeader` (`src/shared/components/surface-card-header/surface-card-header.tsx`)
- Renderiza um `CardHeader` com fundo de carbono escuro (`themeConfig.gradients.carbonHeaderDark` em Dark e `themeConfig.gradients.carbonHeaderLight` em Light), título sempre em **Ouro Institucional (`#FCD535`)**, subtítulo em `#B7BDC6`, e linha divisória inferior com `themeConfig.gradients.goldAccentLine`.
- **Subutilização Crítica (`E1`):** Apesar de ter sido criado como componente canônico do Theme System (exportado em `src/theme/index.ts`), `SurfaceCardHeader` é utilizado **apenas em 4 arquivos** de `src/sections/user/` (`profile-about.tsx`, `profile-home.tsx`, `profile-post-input.tsx`, `profile-social-info.tsx`). Dezenas de outros cards em `src/app/editions/node/components/*`, `src/modules/ipfs/*`, `src/modules/ledger/*`, `src/modules/real-estate/*` e `src/sections/account/*` constroem cabeçalhos de card manualmente com `Box`/`Stack`/`CardHeader`.

---

## 14. Layout, Grid, Espaçamento e Responsividade

### 14.1. Sistema de Espaçamento e Breakpoints
- O tema utiliza a escala padrão do MUI v9: `theme.spacing(1) = 8px` (`0.5rem`), `shape.borderRadius = 8px` (cards usam `20px` via override de `MuiCard` / `getLiquidGlassSx`).
- Breakpoints padrão MUI (`xs: 0`, `sm: 600`, `md: 900`, `lg: 1200`, `xl: 1536`), com `layoutQuery: Breakpoint = 'lg'` (1200px) como ponto de corte entre menu lateral fixo desktop (`NavVertical`) e gaveta móvel (`NavMobile`), o que casa exatamente com a largura padrão da janela Tauri (`width: 1200, height: 680`, `minWidth: 1024, minHeight: 600` em `src-tauri/tauri.conf.json`).

### 14.2. Arquitetura de Layouts (`src/app/layouts/`)
1. **`DevOSLayout` (`src/app/layouts/devos/layout.tsx`):**
   - Baseado em `LayoutSection`, `HeaderSection` e `MainSection` (`src/app/layouts/core/*`).
   - **Sidebar (`NavVertical`):** Largura `280px` expandida (`--layout-nav-vertical-width`) e `88px` recolhida (`--layout-nav-mini-width`), com estado de colapso persistido em `localStorage` sob a chave `'devos_sidebar_collapsed'`. Estilizada com `getLiquidGlassSx({ isDark: false, borderRadius: 0, omitRim: true })` + `theme.applyStyles('dark', ...)`.
   - **Brand Header da Sidebar:** Exibe `<GisGlobeO size={36} />` dentro de cápsula carbono com borda `borders.institutionalStrong`, título `'ASPPIBRA'` em `Orbitron` (`fontWeight: 800`) e chip `'DAO'` com gradiente `theme.vars.gradients.primary`.
   - **Header Superior (`HeaderSection`):** Altura `64px` (mobile) / `72px` (desktop), com efeito sticky e vidro translúcido ao rolar (`isOffset` via `useScrollOffSetTop`).
   - **Main Content (`MainSection`):** Flex column com `px: { xs: 2, sm: 3, md: 4 }`, `pt: { xs: 2, md: 3 }`, `pb: { xs: 4, md: 6 }`.
2. **`AuthCenteredLayout` (`src/app/layouts/authentication/auth-centered/layout.tsx`):**
   - Tela cheia (`minHeight: '100vh'`, `bgcolor: 'grey.900'`) com `GlobeBackground` (cena Three.js `Web3GlobeScene` + partículas + vinheta radial) ao fundo e `AuthCenteredContent` centralizado (`maxWidth: 420`).
3. **Componentes de Layout Órfãos/Mortos em `src/app/layouts/components/` (`E1`):**
   - `language-popover.tsx`: Não importado em nenhum layout.
   - `notifications-drawer.tsx`: Não importado em nenhum layout.
   - `searchbar.tsx`: Não importado em nenhum layout.
   - `settings-button.tsx`: Importado apenas em `AuthCenteredLayout`, mas retorna `null`.

---

# PARTE III — COMPONENTES, PÁGINAS E MÓDULOS

## 15. Matriz de Uso Real por Módulo, Layout e Página

| Módulo / Diretório | Páginas / Views Principais | Mecanismo Predominante | Nível de Integração ao Theme System | Desvios Principais Identificados | Evidência |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **`src/app/layouts/devos/`** | `DevOSLayout` | `theme.vars.*`, `getLiquidGlassSx`, `applyStyles`, CSS Vars | **Alta (Canônica)** | Ausência de botão de alternância Light/Dark no `headerSlots.rightArea` | `E1` |
| **`src/app/layouts/authentication/`** | `AuthCenteredLayout`, `AuthCenteredContent`, `GlobeBackground` | `sx`, Three.js, hex hardcoded | **Parcial / Conflitante** | Força `bgcolor: 'grey.900'` sem `data-color-scheme="dark"`; `GlobeBackground` usa paleta legada Cyan/Blue (`#00b8d9`, `#0c68e9`, `#0b0f19`) | `E1` |
| **`src/app/editions/node/`** | `NodeDashboardPage` + 12 componentes em `components/*` | `theme.vars.*`, `varAlpha`, `Card`, `Chip`, `Orbitron` | **Alta (Canônica)** | `PowerButton` usa `theme.palette.mode === 'dark'` e `@keyframes` locais | `E1` |
| **`src/app/editions/cockpit/`** | `CockpitDashboardPage` | `theme.vars.*`, `varAlpha`, `Chart` (ApexCharts) | **Alta (Canônica)** | Usa `const isDark = theme.palette.mode === 'dark'` (1 ocorrência) | `E1` |
| **`src/pages/devos/`** | `InfrastructurePage` | `getLiquidGlassSx`, `BlockchainCube`, `BlockMiningCard`, `IpfsCube` | **Parcial** | Passa `isDark = theme.palette.mode === 'dark'` para `getLiquidGlassSx`; `IpfsCube` usa CSS isolado com verde Tailwind `#10b981` | `E1` |
| **`src/modules/authentication/`** | `JwtSignInView`, `JwtSignUpView`, `JwtResetPasswordView`, `JwtUpdatePasswordView`, `JwtVerifyView`, `FormHead`, `IdentityAvatar` | `sx`, `alpha()`, hex hardcoded | **Baixa / Conflitante** | Views forçam card carbono escuro (`grey.900`) sem escopo dark; `FormHead`, `FormReturnLink`, `FormResendCode`, `FormSocials` usam paleta legada Cyan/Slate (`#00b8d9`, `#60a5fa`, `#020617`, `#0f172a`) | `E1` |
| **`src/modules/wallets/`** | `WalletsLandingView`, `VaultStatusMetric` | `theme.vars.*`, `varAlpha`, `Card` | **Alta** | 1 uso de `theme.palette.mode` em `WalletsLandingView` | `E1` |
| **`src/modules/ipfs/`** | `IpfsView`, `IpfsFileManagerView` + 10 componentes | `getLiquidGlassSx`, `theme.palette.*`, `Chart` | **Média** | `IpfsStorageOverviewCard` usa roxo hardcoded `#B86BFF`/`#7C3AED` e track `#F1F4F7`; `IpfsBandwidthChart` e `IpfsStorageProviders` têm cores hex fixas e `isDark = theme.palette.mode === 'dark'` | `E1` |
| **`src/modules/ledger/`** | `LedgerView`, `CitizenLedgerView` + 4 componentes | `theme.vars.*`, `varAlpha`, `Chart`, `Card` | **Alta** | 2 usos pontuais de `theme.palette.mode` (`DoubleEntryChartCard`, `FinancialSummaryHeader`) | `E1` |
| **`src/modules/real-estate/`** | `RealEstateView` + 4 componentes | `theme.vars.*`, `varAlpha`, `Card`, `Table` | **Alta** | 2 usos pontuais de `theme.palette.mode` (`RealEstateSpreadsheetTable`, `TerritorialHubSelector`) | `E1` |
| **`src/modules/documents/`** | `DocumentTemplatesGalleryView`, `BlankSheetCard`, `TemplateCard`, `TemplatePreviewDialog` | `sx`, `theme.palette.*`, `PdfViewerLayout` | **Média** | `BlankSheetCard` usa 6 cores hex hardcoded para simular folha A4 | `E1` |
| **`src/modules/identity/`** | `HostIntegrityCard` | `theme.palette.*`, `Card`, `Chip` | **Alta** | 1 uso de `theme.palette.mode` | `E1` |
| **`src/modules/reports/`** | `ReconciliationReportButton` | `Button`, `Dialog`, `PdfViewerLayout` | **Alta** | 1 uso de `theme.palette.mode` | `E1` |
| **`src/sections/account/`** | `AccountLayout`, `AccountGeneral`, `AccountNotifications`, `AccountSocials`, `AccountChangePassword`, `Account2fa` | `theme.vars.*`, `varAlpha`, `Field.*`, hex pontuais | **Média-Alta** | `AccountGeneral`, `AccountSocials` e `AccountChangePassword` possuem 9 hex hardcoded (`#C99400`, `#F0B90B`, etc.) | `E1` |
| **`src/sections/user/`** | `UserProfileView`, `ProfileCover`, `ProfileAbout`, `ProfileHome`, `ProfilePostInput`, `ProfilePostItem`, `ProfileSocialInfo`, `ProfileFollowInfo` | `SurfaceCardHeader`, ternários `isDark ? '#...' : '#...'` | **Baixa (Alto Hardcoding)** | **120 ocorrências de hex hardcoded** e **94 ternários `theme.palette.mode === 'dark'`** que duplicam manualmente os tokens de `themeConfig`! | `E1` |
| **`src/sections/cessao-de-posse/`** | `CessaoPosseView`, `CessaoPosseContent` | `PdfViewerLayout`, `A4Page`, estilos ABNT inline | **Independente (Domínio Documental)** | **128 cores hexadecimais hardcoded** em `CessaoPosseContent.tsx` (`#111827`, `#0A3B18`, `#D4AF37`, `#002776`, etc.) | `E1` |

---

## 16. Componentes Alinhados vs Componentes Desalinhados

### 16.1. Componentes Exemplares (Alinhados ao Padrão Canônico MUI v9 + CSS Variables)
1. **`src/app/editions/node/components/*.tsx` (12 componentes do Node Dashboard):** Utilizam consistentemente `theme.vars.palette.*`, `varAlpha(theme.vars.palette.*.mainChannel, ...)`, `theme.vars.borders.*`, `theme.vars.gradients.*` e herdam o Liquid Glass automaticamente do override global de `MuiCard` (`E1`).
2. **`src/shared/components/nav-section/vertical/nav-item.tsx`:** Utiliza `theme.vars.borders.institutionalStrong`, `theme.vars.gradients.carbonCapsule`, `varAlpha(theme.vars.palette.primary.mainChannel, ...)` e `...theme.applyStyles('dark', ...)` sem depender de re-render JavaScript (`E1`).
3. **`src/sections/account/account-layout.tsx`:** Implementa navegação por abas com cápsulas institucionais usando `theme.vars.gradients.primary`, `theme.vars.borders.institutionalStrong` e `theme.applyStyles('dark', ...)` (`E1`).
4. **`src/shared/components/progress-bar/styles.css` e `src/shared/components/scrollbar/styles.css`:** Consomem diretamente `var(--palette-primary-main)` e `var(--palette-text-disabled)` (`E1`).

### 16.2. Componentes Desalinhados ou com Estilização Paralela
1. **`src/sections/user/profile-{about,cover,home,post-input,post-item,social-info}.tsx`:** Em vez de consumir `theme.vars.*`, declaram dezenas de ternários `isDark ? '#181A20' : '#FFFFFF'`, `isDark ? '#FCD535' : '#B88600'`, `isDark ? '#EAECEF' : '#1E2329'`, `isDark ? 'rgba(24, 26, 32, 0.82)' : 'rgba(255, 255, 255, 0.9)'`, recriando manualmente a paleta Binance Gold & Carbon dentro de cada arquivo (`E1`).
2. **`src/app/layouts/components/account-button.tsx` e `account-drawer.tsx`:** Possuem **43 ocorrências de hexadecimais hardcoded** (`#FCD535`, `#F0B90B`, `#C99400`, `#1E2329`, `#0ECB81`, `#F6465D`, `#EAECEF`, `#848E9C`) e 15 ternários `isDark` (`E1`).
3. **`src/modules/authentication/presentation/components/{form-head,form-return-link,form-resend-code,form-socials}.tsx`:** Usam a paleta legada Cyan/Navy (`#00b8d9`, `#60a5fa`, `#020617`, `#0f172a`, `rgba(15, 23, 42, 0.6)`) que destoa da identidade Binance Gold & Carbon (`E1`).
4. **`src/shared/components/window-mode-toggle/window-mode-toggle.tsx`:** Botão presente no cabeçalho de **todas** as páginas autenticadas (`DevOSLayout`), mas estilizado com cores legadas Cyan/Blue (`#00b8d9`, `#0c68e9`, `rgba(15, 23, 42, 0.65)`, `rgba(0, 184, 217, 0.28)`) em vez de ouro/carbono institucional (`E1`).
5. **`src/shared/components/pdf-viewer/PdfViewerLayout.tsx`:** Possui **28 cores hexadecimais hardcoded** (`#2b2e31`, `#323639`, `#8ab4f8`, `#10B981`, `#059669`, `#F59E0B`, `#f8fafc`, `#d1d5db`) modeladas no visualizador de PDF do Chrome, ignorando os tokens `theme.vars.palette.success.*` e `theme.vars.palette.grey.*` (`E1`).
6. **`src/modules/ipfs/presentation/components/ipfs-storage-overview-card.tsx`:** O gráfico radial ApexCharts usa gradiente roxo hardcoded (`#B86BFF` → `#7C3AED`) e track `#F1F4F7` (que fica claro mesmo em Dark Mode!) (`E1`).

---

## 17. Auditoria de Componentes Especiais e Domínios Visuais Críticos

| Componente Especial | Arquivos | Mecanismo Visual | Integração com `src/theme` | Problemas / Riscos Identificados | Evidência |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **`BlockchainCube`** | `src/shared/components/blockchain-cube/{blockchain-cube.tsx,styles.css}` | CSS 3D (`preserve-3d`, `rotateX/Y/Z`) + 4 temas CSS (`.bchain-theme-emerald`, `gold`, `teal`, `quartz`) + `@keyframes` | **Isolado** (variáveis `--bchain-*` próprias em `styles.css`, 19 hex e 68 `rgba`) | Não reage a `prefers-reduced-motion`; `themeVariant` default é `'emerald'` (embora `InfrastructurePage` passe `'gold'`) | `E1` |
| **`IpfsCube`** | `src/shared/components/ipfs-cube/{ipfs-cube.tsx,styles.css}` | CSS 3D + **38 blocos `@keyframes`** em `styles.css` | **Desconectado** (`--primary: #10b981; --primary-light: #34d399;` em `:root`) | Injeta `--primary` e `--primary-light` no seletor global `:root`! Não respeita `prefers-reduced-motion` | `E1` |
| **`BlockMiningCard`** | `src/shared/components/block-mining-card/block-mining-card.tsx` | `Card` (herda Liquid Glass) + `theme.vars.palette.success/error` + `Orbitron` | **Alta** (usa `theme.vars.palette.*` e `varAlpha`) | Hardcodes pontuais de fonte `'Orbitron'` e `'JetBrains Mono'` | `E1` |
| **`EdgerLights`** | `src/shared/components/edger-lights/{edger-tokens.ts,edger-card.tsx,edger-button.tsx,edger-badge.tsx,edger-inline-notification.tsx}` | `EDGER_COLORS` mapeado para `var(--palette-*)` + feixes luminosos nas bordas | **Média-Alta** | **0 consumidores em páginas de produção!** Os componentes `EdgerCard`, `EdgerButton`, `EdgerBadge` e `EdgerInlineNotification` não são importados por nenhuma rota ativa | `E1` |
| **`CyberButton` & `CyberCard`** | `src/shared/components/cyber-button/cyber-button.tsx`, `cyber-card/cyber-card.tsx` | `clip-path: polygon(...)` cyberpunk + neon `#00f0ff`, `#7000ff`, `#00ff66`, `#ffcc00` | **Desconectado (Legado Cyberpunk)** | **0 consumidores em toda a aplicação!** Componentes órfãos da identidade visual anterior | `E1` |
| **`DataDisplay` (`Card`, `MetricBox`, `StatusBadge`)** | `src/shared/components/data-display/{card.tsx,metric-box.tsx,status-badge.tsx}` | `getLiquidGlassSx`, `theme.palette.*`, `@keyframes pulse` | **Média** | **0 consumidores externos em rotas de produção!** (Apenas exportados no barrel `data-display/index.ts`) | `E1` |
| **`PowerButton`** | `src/shared/components/power-button/power-button.tsx` | Anéis concêntricos, `keyframes` Emotion (`pulseRing`, `spinRing`), `theme.palette.*` | **Alta** | Usa `theme.palette.mode === 'dark'` | `E1` |
| **`ThreeSplashView` & `GamerIntroScene` & `Web3GlobeScene`** | `src/shared/components/three-splash/{three-splash-view.tsx,web3-globe-scene.tsx,gamer-intro-scene.ts,webgl-detector.ts}` | WebGL / Three.js (`THREE.Scene`, `PointsMaterial`, `IcosahedronGeometry`) + HUD React | **Desconectado (Identidade Legada)** | Usa paleta Navy/Cyan (`0x0b0f19`, `0x00b8d9`, `0x0c68e9`, `0x7928ca`). Nota: `gamer-intro-scene.ts` é **órfão** (`ThreeSplashView` usa `Web3GlobeScene`, não `createGamerIntroScene`!) | `E1` |
| **`GisGlobeO` / `GlobeWireIcon`** | `src/shared/components/globe-wire/globe-wire-icon.tsx` | SVG inline `viewBox="0 0 100 100"` com `fill="currentColor"` | **Alta (Canônico)** | Totalmente integrado ao `currentColor` e registrado offline no Iconify (`gis:globe-o`) | `E1` |
| **`ABNTDocument` (`A4Page`, `DefaultHeader`, `DefaultFooter`, `DigitalSignature`, `DataTag`)** | `src/shared/components/abnt-document/*.tsx` | `Paper` A4 (`210mm x 297mm`), `@media print`, cores físicas de impressão (`#FFFFFF`, `#000000`, `#111827`, `#D4AF37`, `#0A3B18`, `#002776`) | **Independente (Domínio de Impressão)** | Usado apenas pelo componente legado `CessaoPosseContent.tsx` (que não é a via primária Typst PDF) | `E1` |

---

# PARTE IV — MECANISMOS TRANSVERSAIS E INTEGRAÇÕES

## 18. Gráficos, Visualizações e Canvas

### 18.1. ApexCharts (`src/shared/components/chart/`)
- **Arquitetura:** O componente `<Chart>` (`chart.tsx`) encapsula `react-apexcharts` e importa `src/shared/components/chart/styles.css`. O hook `useChart` (`use-chart.ts`) constrói a configuração base do ApexCharts lendo `useTheme()` e `useColorScheme()`.
- **Integração com Tokens (`use-chart.ts`):**
  - `colors`: `[theme.palette.primary.main, theme.palette.warning.main, theme.palette.info.main, theme.palette.error.main, theme.palette.success.main, ...]` (Binance Gold `#F0B90B` como cor primária de série).
  - `chart.foreColor`: `theme.vars.palette.text.disabled`.
  - `chart.fontFamily`: `theme.typography.fontFamily`.
  - `grid.borderColor`: `theme.vars.palette.divider`.
  - `plotOptions.radialBar.track.background`: `theme.vars.palette.background.neutral`.
- **Conflito Crítico em `use-chart.ts` (Linhas 20–24 e 53):**
  - `useChart` resolve `const currentMode = (mode === 'system' ? systemMode : mode) ?? theme.palette.mode ?? 'light'` via `useColorScheme()` e passa `theme: { mode: currentMode }` para o ApexCharts.
  - Entretanto, na linha 53, para ` states.active.filter`, executa `color: theme.palette.mode === 'dark' ? theme.palette.grey[700] : theme.palette.grey[300]` usando `theme.palette.mode` (que permanece fixo em `'light'` quando o modo é trocado via `useColorScheme().setMode('dark')`) em vez de `currentMode === 'dark'`!
- **Desvios nos Gráficos Consumidores (`E1`):**
  1. `src/modules/ipfs/presentation/components/ipfs-bandwidth-chart.tsx`: Passa `colors: ['#00A76F', '#FFAB00']` como `defaultProps` (linhas 38), que são as cores antigas do template Minimal UI (`#00A76F` verde Minimal e `#FFAB00` âmbar Minimal) em vez de `#0ECB81` (`success.main`) e `#F0B90B` (`primary.main`)!
  2. `src/modules/ipfs/presentation/components/ipfs-storage-overview-card.tsx`: Hardcoda `colors: ['#B86BFF']`, `gradientToColors: ['#7C3AED']` e `track: { background: '#F1F4F7' }` (linhas 54–71), quebrando o modo escuro com um anel de fundo branco-acinzentado `#F1F4F7`.
  3. `src/modules/ledger/presentation/components/double-entry-chart-card.tsx` e `src/app/editions/cockpit/cockpit-dashboard-page.tsx`: Usam corretamente `[theme.palette.success.main, theme.palette.warning.main, theme.palette.info.main, theme.palette.primary.main]`.

---

## 19. Animações, Transições e Microinterações

### 19.1. Inventário de Mecanismos de Animação
1. **Framer Motion (`MotionLazy` com `domMax` em `src/app/app.tsx`):**
   - `src/shared/components/animate/variants/*.ts` define 11 famílias de variantes (`fade`, `scale`, `slide`, `zoom`, `bounce`, `flip`, `rotate`, `actions`, `background`, `container`, `transition`).
   - `AnimateLogoRotate` e `AnimateLogoZoom` (`animate-logo.tsx`): rotação contínua (`repeat: Infinity`) usada no fallback 2D do `SplashScreen`.
   - `AnimateBorder` (`animate-border.tsx`): animação perimetral por frame (`useAnimationFrame`) sobre `<rect>` SVG.
2. **CSS `@keyframes` Puros e Emotion `keyframes`:**
   - `src/shared/components/ipfs-cube/styles.css`: **38 blocos `@keyframes`** independentes (`floatCube`, `pulseGlow`, `orbit1..3`, `scanline`, etc.) rodando infinitamente.
   - `src/shared/components/blockchain-cube/styles.css`: **5 blocos `@keyframes`** (`bchainFloatRotate`, `bchainShadowBreath`, `bchainWaveExpand`, `bchainOrbitSpin1`, `bchainOrbitSpin2`) rodando infinitamente.
   - `src/shared/components/power-button/power-button.tsx`: 2 `keyframes` Emotion (`pulseRing`, `spinRing`).
   - `src/modules/ipfs/presentation/components/ipfs-bandwidth-chart.tsx`: 2 `@keyframes` inline (`pulseWave`, `liveDot`).
   - `src/shared/components/data-display/status-badge.tsx`: 1 `@keyframes pulse`.
   - `src/shared/components/snackbar/styles.tsx`: 1 `@keyframes rotate`.
3. **WebGL `requestAnimationFrame` (`Three.js`):**
   - `Web3GlobeScene` (`web3-globe-scene.tsx`): loop `requestAnimationFrame` contínuo (usado no `ThreeSplashView` por 3.5s e **continuamente sem término** no `GlobeBackground` de todas as telas de autenticação `AuthCenteredLayout`!).

### 19.2. Falha de Acessibilidade e GPU em Animações (`prefers-reduced-motion`)
- **Descoberta (`E1`):** Apenas `ThreeSplashView` verifica `isReducedMotionPreferred()` (`window.matchMedia('(prefers-reduced-motion: reduce)').matches`) para pular a intro 3D.
- **`GlobeBackground` (`src/app/layouts/authentication/auth-centered/globe-background.tsx`) NÃO verifica `prefers-reduced-motion` nem `isWebGLAvailable()`** antes de montar `<Web3GlobeScene />` em loop infinito na tela de login!
- Nenhum dos 43 `@keyframes` em `ipfs-cube/styles.css` e `blockchain-cube/styles.css` possui media query `@media (prefers-reduced-motion: reduce) { animation: none !important; }`.

---

## 20. Alternância Light/Dark e Persistência

### 20.1. Como Funciona Internamente o Mecanismo Atual
1. **Inicialização (`src/theme/theme-provider.tsx` + `src/theme/create-theme.ts`):**
   - `ThemeVarsProvider` do MUI é inicializado com `defaultMode: 'light'`, `modeStorageKey: 'theme-mode'` e `colorSchemeSelector: 'data-color-scheme'`.
2. **Ponte de Sincronização (`src/shared/components/settings/index.ts` — `SettingsThemeBridge`):**
   - `SettingsThemeBridge` lê `const { mode, setMode } = useColorScheme()`.
   - Na montagem (`useEffect`), lê `window.localStorage.getItem('theme-mode')`. Se encontrar `'light'` ou `'dark'`, sincroniza `onUpdateField('colorScheme', storedMode)`, `setMode(storedMode)` e `document.documentElement.setAttribute('data-color-scheme', storedMode)`. Se não houver valor salvo, aplica `themeConfig.defaultMode` (`'light'`).
   - Expõe `useSettingsContext()` com `setColorScheme(nextMode)` e `onToggleColorScheme()`.

### 20.2. Três Falhas Críticas Descobertas no Ciclo Light/Dark (`E1`)

#### Falha 1 — Bug de Dessincronização entre `theme.palette.mode` e `data-color-scheme`
- Em `src/theme/theme-provider.tsx` (linhas 33–38), `theme` é criado via `useMemo(() => createTheme({ settingsState, themeOverrides }), [settingsState, themeOverrides])`.
- Porém, `updateCoreWithSettings` (`src/theme/with-settings/update-core.ts`) **NÃO passa `colorScheme` de `settingsState` para `theme.defaultColorScheme` ou `theme.palette.mode`**!
- Quando `setMode('dark')` do `useColorScheme()` é chamado, o MUI altera o atributo DOM `data-color-scheme="dark"` (atualizando todas as variáveis CSS `--palette-*`, `--surfaces-*`, `--borders-*`, `--liquidGlass-*`).
- Contudo, **todos os 40 arquivos (148 ocorrências)** que avaliam `theme.palette.mode === 'dark'` em JavaScript dependem de o objeto `theme.palette.mode` do contexto React atualizar, ou falham quando `createTheme()` é instanciado sem vincular `defaultColorScheme: settingsState.colorScheme`!

#### Falha 2 — Ausência Completa de Botão ou Drawer de Alternância na UI
- `SettingsButton` (`src/app/layouts/components/settings-button.tsx`) retorna `null`.
- Nenhum componente em `src/app/layouts/devos/layout.tsx` ou `src/app/layouts/components/account-drawer.tsx` chama `onToggleColorScheme()` ou `setColorScheme()`.
- `openDrawer`, `onOpenDrawer` e `onCloseDrawer` existem no `SettingsThemeBridge`, mas **não existe componente `SettingsDrawer` no repositório**.

#### Falha 3 — Não Persistência das Demais Configurações Visuais (`SettingsState`)
- Enquanto `colorScheme` é salvo em `localStorage.getItem('theme-mode')` e `sidebarCollapsed` em `localStorage.getItem('devos_sidebar_collapsed')`, as propriedades `contrast`, `primaryColor`, `fontFamily`, `fontSize`, `direction`, `navLayout` e `compactLayout` de `SettingsState` residem apenas em `useState` em memória (`src/theme/theme-provider.tsx`, linha 23) e são perdidas a cada reload.

---

## 21. Integração entre CSS, MUI, React e Tauri

### 21.1. Janela Nativa Tauri (`src-tauri/tauri*.conf.json` e `WindowBridge`)
- **Configuração das 3 Edições (`tauri.conf.json`, `tauri.node.conf.json`, `tauri.cockpit.conf.json`):**
  - `width: 1200`, `height: 680`, `minWidth: 1024`, `minHeight: 600`, `resizable: true`, `fullscreen: true`, **`backgroundColor: "#0b0f19"`**.
  - Decorações de janela: usa as decorações nativas do sistema operacional (`decorations` não foi desabilitado, logo é `true` por padrão).
  - Ciclo de Fullscreen → Janela (`WindowBridge.restoreWindowAfterBoot()` em `src/platform/tauri/window/window-bridge.ts`): O app inicia em `fullscreen: true` durante o `SplashScreen` (`INITIALIZING`) e, assim que o Portão Duplo (`Dual-Gate`) em `AppBootstrapProvider` transiciona para `READY_LOCKED` ou `READY_UNLOCKED`, chama `WindowBridge.restoreWindowAfterBoot()`, saindo do fullscreen e centralizando a janela em `1200x680`. O usuário pode alternar fullscreen a qualquer momento pelo `<WindowModeToggle />` no cabeçalho ou tecla `F11`.
- **Content Security Policy (CSP) e Estilização (`src-tauri/tauri.conf.json`, linhas 30–79):**
  - `style-src: ["'self'", "'unsafe-inline'"]` — permite a injeção de tags `<style>` pelo Emotion/MUI e atributos `style` inline.
  - `font-src: ["'self'", "data:"]` — bloqueia carregamento de fontes externas (Google Fonts CDN) e exige que todas as fontes sejam locais (`'self'`) ou base64 (`data:`).
  - `img-src: ["'self'", "data:", "blob:"]` — bloqueia imagens remotas HTTP/HTTPS externas!

---

## 22. Recursos Estáticos, Fontes, Ícones e Ativos Visuais

### 22.1. Inventário de Ativos em `public/` (35 arquivos) e `src/assets/`
1. **Logos Institucionais (`public/logo/`):**
   - `public/logo/GisGlobeO.svg` e `public/logo/logo-single.svg`: ambos contêm o mesmo SVG vetorial do Globo GIS (`viewBox="0 0 100 100"`).
   - **Nota sobre `logo-single.svg` (`E1`):** Possui `fill="#000000"` hardcoded no `<path>`, sendo usado em `DefaultHeader` (`abnt-document/default-header.tsx`). Já o componente `<Logo />` (`src/shared/components/logo/logo.tsx`) renderiza `<GisGlobeO />` com `fill="currentColor"`, adaptando-se perfeitamente ao tema.
2. **Ícones de Tipos de Arquivo (`public/assets/icons/files/`):**
   - 15 arquivos SVG (`ic-ai.svg`, `ic-audio.svg`, `ic-document.svg`, `ic-excel.svg`, `ic-file.svg`, `ic-folder.svg`, `ic-img.svg`, `ic-js.svg`, `ic-pdf.svg`, `ic-power-point.svg`, `ic-pts.svg`, `ic-txt.svg`, `ic-video.svg`, `ic-word.svg`, `ic-zip.svg`), consumidos por `src/shared/components/file-thumbnail/`.
3. **Ilustrações (`public/assets/illustrations/`):**
   - 8 personagens `.webp` (`character-fly.webp` .. `character-study.webp`) e 6 ilustrações `.webp` (`illustration-dashboard.webp` .. `illustration-upgrade.webp`).
4. **Avatares e Banners Fallback (`public/`):**
   - `public/default-avatar.png` e `public/banner-falback.jpeg` (nota: grafia com um `'l'` no nome do arquivo `banner-falback.jpeg`, referenciado igualmente como `/banner-falback.jpeg` em `src/sections/user/profile-cover.tsx`).
5. **Coleção Offline do Iconify (`src/shared/components/iconify/icon-sets.ts`):**
   - Bundle offline de **176 KB** contendo centenas de ícones pré-registrados (`solar:*`, `eva:*`, `carbon:*`, `gis:globe-o`, `custom:globe-wire`).
   - **Risco Offline / CSP (`E1`):** Em `src/shared/components/iconify/iconify.tsx` (linhas 23–31), se um componente solicitar um ícone que **não** esteja em `icon-sets.ts` (por exemplo, `mdi:qrcode` usado como default em `src/shared/components/abnt-document/default-footer.tsx`, linha 18, ou `solar: copy-bold-duotone` com espaço acidental em `src/sections/user/profile-about.tsx`, linha 268!), o `@iconify/react` tenta buscá-lo online na API do Iconify (`https://api.iconify.design`), o que é **bloqueado pelo CSP do Tauri (`connect-src`)** e falha silenciosamente em ambiente offline!
   - Verificação forense confirmou dois ícones problemáticos no código:
     - `icon="solar: copy-bold-duotone"` (com espaço após os dois-pontos!) em `src/sections/user/profile-about.tsx` (linha 268).
     - `qrCodeIcon = 'mdi:qrcode'` em `src/shared/components/abnt-document/default-footer.tsx` (linha 18).
---

# PARTE V — DIAGNÓSTICO TÉCNICO E QUALIDADE

## 23. Conflitos, Duplicações, Código Legado e Riscos

### 23.1. Matriz de Conflitos e Sobrescritas entre Mecanismos de Estilização

| ID | Conflito / Duplicação | Arquivos Envolvidos | Mecanismo do Conflito | Impacto Real | Evidência |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **C-01** | **Sobrescrita de `MuiCssBaseline`** | `src/theme/core/components/index.ts` (L29–39) vs `src/theme/with-settings/update-components.ts` (L16–39) | `applySettingsToComponents` redefine `MuiCssBaseline.styleOverrides` inteiramente quando `settingsState` é passado a `createTheme()`. Embora `update-components.ts` replique `':root': typographyCssVars`, qualquer regra adicionada em `core/components/index.ts` em `MuiCssBaseline` é perdida. | Manutenção frágil e duplicação da definição de `--font-*` em dois arquivos do núcleo. | `E1` |
| **C-02** | **Paleta de Boot/Splash Navy & Cyan vs Tema Binance Gold Light** | `src-tauri/tauri*.conf.json` (L23), `index.html` (L13–84), `src/shared/components/three-splash/*` vs `src/theme/theme-config.ts` (L27) | A janela Tauri e o splash HTML/Three.js renderizam em `#0b0f19` com ciano `#00b8d9` e azul `#0c68e9`, enquanto o app React monta em Light Mode (`#E9EDF3`) com Ouro Binance (`#F0B90B`). | Ruptura visual severa (flash de tema escuro ciano para tema claro dourado) na transição para o dashboard. | `E1` |
| **C-03** | **Views de Autenticação Forçam Carbono Escuro (`grey.900`) sob `data-color-scheme="light"`** | `src/app/layouts/authentication/auth-centered/layout.tsx` (L51), `src/modules/authentication/presentation/views/jwt-*.tsx` | As views de login/cadastro fixam `bgcolor: 'grey.900'` (`#0B0E11`) via `sx`, mas não envolvem a subárvore em `data-color-scheme="dark"`. | Componentes filhos que usam `theme.vars.palette.text.primary` ou `background.paper` (como `Alert`, autofill CSS em `global.css`, `FormHead`) resolvem tokens de Light Mode sobre fundo escuro. | `E1` |
| **C-04** | **`getLiquidGlassSx({ isDark })` Estático vs CSS Variables** | `src/shared/components/liquid-glass/liquid-glass.ts` (L33–86) vs 10 consumidores (`InfrastructurePage`, `Ipfs*`, `AccountDrawer`) | `getLiquidGlassSx` seleciona `themeConfig.liquidGlass.dark` ou `.light` via booleano JS `isDark` em vez de apontar para `var(--liquidGlass-*)`. | Exige `theme.applyStyles('dark', ...)` (duplicando regras CSS) ou `theme.palette.mode === 'dark'` (acoplamento JS). | `E1` |
| **C-05** | **Poluição de `:root` por `ipfs-cube/styles.css`** | `src/shared/components/ipfs-cube/styles.css` (L4–11) vs `src/theme/theme-config.ts` | `ipfs-cube/styles.css` declara `:root { --primary: #10b981; --primary-light: #34d399; --bg-dark: #090d16; --text-main: #f8fafc; }` no escopo global `:root`. | Vazamento de variáveis CSS genéricas (`--primary`, `--bg-dark`) com cores Tailwind Emerald (`#10b981`) para todo o documento quando `InfrastructurePage` é carregada. | `E1` |
| **C-06** | **Duplicação da Função `borderGradient`** | `src/theme/core/mixins/border.ts` (L12–26) vs `src/shared/components/animate/animate-border.tsx` (L21–40) | Ambos implementam a mesma técnica de máscara CSS (`linear-gradient(#FFF 0 0) content-box`, `maskComposite: 'exclude'`, `WebkitMaskComposite: 'xor'`), além de `getLiquidGlassSx` reimplementá-la inline no `&::before`. | 3 implementações distintas da mesma máscara de borda especular no código. | `E1` |
| **C-07** | **`useChart` Mistura `useColorScheme()` com `theme.palette.mode`** | `src/shared/components/chart/use-chart.ts` (L20–24 vs L53) | Na linha 24 calcula `currentMode` via `useColorScheme()`, mas na linha 53 usa `theme.palette.mode === 'dark'` para `states.active.filter`. | Comportamento inconsistente de estados ativos de gráficos ApexCharts ao alternar o esquema de cores. | `E1` |
| **C-08** | **Duplicação Manual de Tokens Binance em `src/sections/user/*` e `account-drawer.tsx`** | `src/sections/user/profile-*.tsx` (6 arquivos, 120 hex) e `src/app/layouts/components/account-{button,drawer}.tsx` (43 hex) | Reimplementam localmente `#181A20`, `#FCD535`, `#F0B90B`, `#C99400`, `#1E2329`, `#EAECEF`, `#848E9C`, `#0ECB81`, `#F6465D` via ternários `isDark ? ... : ...`. | Qualquer ajuste futuro em `theme-config.ts` não se propaga para a página de Perfil do Usuário nem para o `AccountDrawer`. | `E1` |

### 23.2. Inventário de Arquivos e Componentes Visuais Órfãos / Legados (`E1`)

| Arquivo / Componente | Situação Forense | Consumidores Atuais | Classificação | Evidência |
| :--- | :--- | :--- | :--- | :---: |
| `src/app/layouts/components/settings-button.tsx` | Retorna `null` (`export function SettingsButton() { return null; }`) | `AuthCenteredLayout` (renderiza nada) | **Stub Desativado (Crítico)** | `E1` |
| `src/theme/core/mixins/global-styles-components.ts` | 4 funções (`menuItemStyles`, `paperStyles`, `filledStyles`, `softStyles`) retornam `{}` | Nenhum consumidor real | **Stub Vazio / Código Morto** | `E1` |
| `src/theme/core/opacity.ts` | Define `opacity`, mas não é injetado em `create-theme.ts` | Apenas reexportado em `core/index.ts` | **Token Órfão** | `E1` |
| `src/shared/components/cyber-button/cyber-button.tsx` | Botão cyberpunk com `clip-path` e cores neon (`#00f0ff`, `#7000ff`) | **0 consumidores** | **Legado Órfão** | `E1` |
| `src/shared/components/cyber-card/cyber-card.tsx` | Card cyberpunk com cantos chanfrados e neon (`#00f0ff`) | **0 consumidores** | **Legado Órfão** | `E1` |
| `src/shared/components/three-splash/gamer-intro-scene.ts` | Cena Three.js `createGamerIntroScene` (icosaedro/octaedro ciano/roxo) | **0 consumidores** (`ThreeSplashView` usa `Web3GlobeScene`) | **Cena 3D Órfã** | `E1` |
| `src/shared/components/edger-lights/*` (5 arquivos) | Sistema `EdgerCard`, `EdgerButton`, `EdgerBadge`, `EdgerInlineNotification`, `edger-tokens.ts` | **0 consumidores em páginas/rotas** | **Biblioteca Interna Não Adotada** | `E1` |
| `src/shared/components/data-display/*` (4 arquivos) | `Card`, `MetricBox`, `StatusBadge` customizados | **0 consumidores externos** | **Biblioteca Interna Não Adotada** | `E1` |
| `src/app/layouts/components/{language-popover,notifications-drawer,searchbar}.tsx` | Componentes de cabeçalho herdados do template Minimal UI | **0 consumidores nos layouts ativos** | **Componentes de Layout Órfãos** | `E1` |

---

## 24. Acessibilidade Visual e Ergonomia

### 24.1. Auditoria Matemática de Contraste WCAG 2.2 AA (`E1`)

Critérios WCAG 2.2 Nível AA:
- **Texto Normal (< 18pt ou < 14pt bold):** Razão mínima **4.5:1**.
- **Texto Grande (≥ 18pt ou ≥ 14pt bold) e Componentes de UI / Ícones (WCAG 1.4.11):** Razão mínima **3.0:1**.

| Contexto / Modo | Par Analisado (Foreground sobre Background) | Hex FG | Hex BG | Razão Calculada | WCAG AA Normal (4.5:1) | WCAG AA Grande/UI (3.0:1) | Diagnóstico Forense |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Light Mode** | `text.primary` sobre `background.default` | `#1E2329` | `#E9EDF3` | **13.46:1** | APROVADO | APROVADO | Excelente legibilidade |
| **Light Mode** | `text.primary` sobre `background.paper` | `#1E2329` | `#F5F7FA` | **14.74:1** | APROVADO | APROVADO | Excelente legibilidade |
| **Light Mode** | `text.secondary` sobre `background.default` | `#474D57` | `#E9EDF3` | **7.24:1** | APROVADO | APROVADO | Confortável (nível AAA) |
| **Light Mode** | `text.secondary` sobre `background.paper` | `#474D57` | `#F5F7FA` | **7.93:1** | APROVADO | APROVADO | Confortável (nível AAA) |
| **Light Mode** | `text.disabled` sobre `background.paper` | `#929AA5` | `#F5F7FA` | **2.65:1** | *(Isento se disabled)* | **REPROVADO (se usado em placeholder/caption ativo)** | Usado em legendas de gráficos (`use-chart.ts` L37: `foreColor: text.disabled`)! |
| **Light Mode** | `primary.main` (texto/ícone) sobre `background.paper` | `#F0B90B` | `#F5F7FA` | **1.68:1** | **REPROVADO** | **REPROVADO** | **Crítico:** Ouro puro `#F0B90B` sobre fundo claro `#F5F7FA` é ilegível para texto e ícones finos (`TableSelectedAction`, links, badges) |
| **Light Mode** | `primary.dark` (texto/ícone) sobre `background.paper` | `#C99400` | `#F5F7FA` | **2.53:1** | **REPROVADO** | **REPROVADO** | Usado em `AccountGeneral` e `ProfileAbout` para textos dourados no modo claro; ainda abaixo de 3.0:1 |
| **Light Mode** | `primary.darker` sobre `primary.lighter` (`MuiChip` soft) | `#8A6100` | `#FEF6D8` | **5.11:1** | APROVADO | APROVADO | Padrão correto usado pelo override de `MuiChip` em `core/components/index.ts` |
| **Light Mode** | `primary.light` sobre `alpha(primary.main, 0.16)` (`Label` soft) | `#FCD535` | `~#F7EDD6` | **~1.45:1** | **REPROVADO** | **REPROVADO** | **Bug em `src/shared/components/label/styles.tsx` (L28):** usa `paletteColor.light` no modo claro! |
| **Light Mode** | `primary.contrastText` sobre `primary.main` (`MuiButton`) | `#1E2329` | `#F0B90B` | **8.77:1** | APROVADO | APROVADO | Botão primário institucional possui excelente contraste |
| **Light Mode** | `success.main` (texto) sobre `background.paper` | `#0ECB81` | `#F5F7FA` | **1.98:1** | **REPROVADO** | **REPROVADO** | Verde `#0ECB81` não deve ser usado como cor de texto sobre `#F5F7FA` (usar `success.darker` `#03543F`, que atinge **8.23:1**) |
| **Light Mode** | `info.contrastText` sobre `info.main` (Botão/Badge filled) | `#FFFFFF` | `#00B8D9` | **2.37:1** | **REPROVADO** | **REPROVADO** | `info.contrastText` deveria ser `#1E2329` (contraste **7.94:1**) ou `info.main` mais escuro |
| **Light Mode** | `error.contrastText` sobre `error.main` | `#FFFFFF` | `#F6465D` | **3.53:1** | **REPROVADO** | APROVADO | Aprovado apenas para texto bold ≥ 14pt / botões grandes |
| **Dark Mode** | `text.primary` sobre `background.default` | `#EAECEF` | `#0B0E11` | **16.35:1** | APROVADO | APROVADO | Excelente legibilidade |
| **Dark Mode** | `text.primary` sobre `background.paper` | `#EAECEF` | `#181A20` | **14.69:1** | APROVADO | APROVADO | Excelente legibilidade |
| **Dark Mode** | `text.secondary` sobre `background.paper` | `#848E9C` | `#181A20` | **5.24:1** | APROVADO | APROVADO | Aprovado WCAG AA |
| **Dark Mode** | `primary.main` sobre `background.paper` | `#F0B90B` | `#181A20` | **9.65:1** | APROVADO | APROVADO | Excelente contraste no modo escuro |
| **Dark Mode** | `primary.light` sobre `background.paper` | `#FCD535` | `#181A20` | **12.18:1** | APROVADO | APROVADO | Excelente contraste no modo escuro |
| **Dark Mode** | `success.main` sobre `background.paper` | `#0ECB81` | `#181A20` | **8.18:1** | APROVADO | APROVADO | Excelente contraste no modo escuro |
| **Dark Mode** | `error.main` sobre `background.paper` | `#F6465D` | `#181A20` | **4.93:1** | APROVADO | APROVADO | Aprovado WCAG AA |
| **Ambos Modos** | `SurfaceCardHeader` título (`#FCD535`) sobre `#14181D` | `#FCD535` | `#14181D` | **12.48:1** | APROVADO | APROVADO | Cabeçalho institucional carbono garante contraste AAA em ambos os modos |

### 24.2. Foco de Teclado, Seleção de Texto e Redução de Movimento
1. **Anel de Foco (`focus-visible`):** Embora `themeConfig.borders.light.focus` (`#F0B90B`) e `dark.focus` (`#FCD535`) estejam definidos em `src/theme/theme-config.ts`, **não há regra global `*:focus-visible` em `MuiCssBaseline` nem em `src/global.css`** que aplique `outline: 2px solid var(--borders-focus)`. Além disso, `UploadArea` (`src/shared/components/upload/default/styles.tsx`, linha 15) define `outline: 'none'` sem estilo `:focus-visible` substituto.
2. **Bloqueio Global de Seleção de Texto (`src/global.css`, linhas 27–45):** `html, body, #root` aplicam `user-select: none`, liberando apenas `input, textarea, [contenteditable="true"], .allow-select, pre, code`. Componentes que exibem hashes, CIDs, endereços de carteira ou códigos de erro usando `<Typography>` (que renderiza `<p>` ou `<span>` sem a classe `.allow-select` e sem `<code>`) **impedem que o usuário selecione o texto com o mouse**, dependendo exclusivamente de botões de cópia quando existentes.
3. **`prefers-reduced-motion`:** Respeitado apenas em `ThreeSplashView`. Ausente em `GlobeBackground` (`AuthCenteredLayout`), `BlockchainCube`, `IpfsCube`, `PowerButton` e `AnimateLogo*`.

---

## 25. Performance Visual e Custo de Renderização

1. **Custo de GPU em `AuthCenteredLayout` (`GlobeBackground` + `Web3GlobeScene`):**
   - Enquanto o usuário permanece na tela de login/desbloqueio (`JwtSignInView` etc.), `Web3GlobeScene` executa um loop `requestAnimationFrame` a 60 FPS renderizando esfera aramada, pontos Fibonacci, anel equatorial e estrelas em WebGL (`powerPreference: 'high-performance'`), sem pausar quando a janela perde o foco (`document.hidden` / `visibilitychange` não é monitorado!).
2. **Custo de Composição CSS 3D + `backdrop-filter` em `InfrastructurePage`:**
   - `InfrastructurePage` monta simultaneamente `<BlockchainCube />` (5 `@keyframes` 3D contínuos com `filter: blur(...)`) e `<IpfsCube />` (38 `@keyframes` 3D contínuos) dentro de cards com `backdropFilter: blur(2px)` (`getLiquidGlassSx`). Em WebKitGTK (Linux) sob GPUs integradas, a combinação de `preserve-3d` + `backdrop-filter` + dezenas de animações infinitas cria múltiplas camadas de composição (`RenderLayers`).
   - **Mitigação Positiva Já Presente (`E1`):** O raio de blur do `liquidGlass` foi sabiamente calibrado em `blur(2px)` em `theme-config.ts` (linha 217), reduzindo drasticamente o custo de amostragem gaussiana em comparação a `blur(16px)` ou `blur(20px)`. Contudo, `AccountDrawer` (`backdropFilter: 'blur(20px)'`, linha 145), `AuthCenteredContent` (`backdropFilter: 'blur(16px)'`, linha 33) e `ThreeSplashView` (`backdropFilter: 'blur(16px)'`) ainda utilizam raios elevados fora do token central.
3. **Recriação do Objeto `Theme` (`src/theme/theme-provider.tsx`):**
   - `createTheme` é memorizado corretamente com `useMemo(() => createTheme({ settingsState, themeOverrides }), [settingsState, themeOverrides])`, evitando recriações em re-renders normais.

---

## 26. Cobertura de Testes Visuais e de Tema

### 26.1. Suítes Existentes Relacionadas à Infraestrutura Visual (`src/test/`)
1. **`src/test/theme-system-phase1.spec.tsx` (171 linhas):**
   - Testa a configuração `themeConfig` (`defaultMode: 'light'`, paleta Binance Gold & Carbon `#F0B90B`, `#0ECB81`, `#F6465D`, `#0B0E11`, `#1E2329`).
   - Testa a geração do tema via `createTheme()` (`colorSchemes.light` e `colorSchemes.dark`, `surfaces`, `borders`, `gradients`, `liquidGlass`, `customShadows`, `MuiCard`, `MuiButton`, `MuiChip`, `MuiAlert`).
   - Testa `getLiquidGlassSx({ isDark: false })` e `getLiquidGlassSx({ isDark: true })`, `borderRadius`, `omitRim`.
   - Testa a renderização SSR (`renderToString`) de `SurfaceCardHeader` em Light e Dark Mode e do `SettingsThemeBridge` + `useSettingsContext`.
2. **`src/test/devos-layout.spec.tsx` (126 linhas):**
   - Testa `toNavSectionData`, `getSectionTitle` e a renderização SSR de `DevOSLayout` para as edições `Node` e `Cockpit`.
3. **`src/test/blockchain-cube.spec.tsx` (114 linhas):**
   - Testa a renderização SSR de `BlockchainCube`, suas 6 faces e as variantes `emerald`, `gold`, `teal`, `quartz`.
4. **`src/test/block-mining-card.spec.tsx` (59 linhas):**
   - Testa a renderização SSR de `BlockMiningCard` nos estados válido e inválido.
5. **`src/test/globe-wire-icon.spec.tsx` (52 linhas):**
   - Testa `GisGlobeO`, `GlobeWireIcon` e o registro offline de `gis:globe-o` e `custom:globe-wire` em `icon-sets.ts`.
6. **`src/test/three-splash-dual-gate.spec.tsx` (211 linhas):**
   - Testa `isWebGLAvailable()`, `isReducedMotionPreferred()`, a máquina de estados do Portão Duplo (`Dual-Gate`) e a instanciação de `SplashScreen` e `ThreeSplashView`.

### 26.2. Lacunas na Cobertura de Testes Visuais (`E1`)
- **Nenhuma suíte testa a presença de um botão de alternância Light/Dark na UI** (motivo pelo qual `SettingsButton` retornando `null` passou despercebido).
- **Nenhuma suíte testa a atualização real de `theme.palette.mode` e `[data-color-scheme="dark"]` em componentes que usam `theme.palette.mode === 'dark'`** ao acionar `onToggleColorScheme()`.
- **Nenhuma suíte verifica contrastes mínimos WCAG 2.2 AA** (como o bug de `LabelRoot` `variant="soft"` em Light Mode).
- **Nenhuma suíte valida se todos os ícones `<Iconify icon="..." />` usados no código existem no dicionário offline `icon-sets.ts`** (o que teria detectado `solar: copy-bold-duotone` com espaço e `mdi:qrcode`).

---

# PARTE VI — MAPAS VISUAIS E MATRIZES DE AUDITORIA

## 27. Diagramas Arquiteturais (Mermaid)

### Diagrama A — Arquitetura Geral do Theme System

```mermaid
flowchart TD
  subgraph Boot["Camada 0 & 1: Boot Nativo & Reset Global"]
    TauriConf["src-tauri/tauri*.conf.json\n(backgroundColor: #0b0f19)"]
    IndexHtml["index.html\n(#devos-initial-splash)"]
    MainTsx["src/main.tsx\n(@fontsource Public Sans, Barlow, Orbitron)"]
    GlobalCss["src/global.css\n(Reset, user-select, autofill light/dark)"]
  end

  subgraph CoreTheme["Camada 2: Núcleo src/theme/ (MUI v9 + CSS Variables)"]
    SSOT["src/theme/theme-config.ts\n(SSOT: Binance Gold & Carbon)"]
    CorePalette["src/theme/core/palette.ts\n(Canais RGB *Channel, surfaces, borders, gradients, liquidGlass)"]
    CoreTypo["src/theme/core/typography.ts\n(Escala responsiva + fontDisplay/fontMono)"]
    CoreShadows["src/theme/core/shadows.ts & custom-shadows.ts"]
    CoreComp["src/theme/core/components/index.ts\n(Overrides: CssBaseline, Card, Button, Chip, Fab, Badge, Alert)"]
    WithSettings["src/theme/with-settings/\n(update-core, update-components, color-presets, Rtl)"]
    CreateTheme["src/theme/create-theme.ts\n(createMuiTheme com colorSchemes light/dark)"]
  end

  subgraph Providers["Camada 3: Provedores React & Ponte de Estado"]
    AppProv["src/app/providers/app-providers.tsx"]
    ThemeProv["src/theme/theme-provider.tsx\n(ThemeVarsProvider + CssBaseline + Rtl)"]
    SettingsBridge["src/shared/components/settings/index.ts\n(SettingsThemeBridge <-> localStorage 'theme-mode')"]
  end

  subgraph SharedVisual["Camada 4: Utilitários & Componentes Visuais"]
    LiquidGlass["src/shared/components/liquid-glass/liquid-glass.ts\n(getLiquidGlassSx)"]
    SurfaceHeader["src/shared/components/surface-card-header/\n(SurfaceCardHeader)"]
    ChartHook["src/shared/components/chart/use-chart.ts\n(ApexCharts Theme Adapter)"]
    LayoutVars["src/app/layouts/core/css-vars.ts &\nnav-section/styles/css-vars.ts"]
  end

  TauriConf --> IndexHtml --> MainTsx --> GlobalCss --> AppProv
  SSOT --> CorePalette & CoreTypo & CoreShadows & CoreComp & WithSettings
  SSOT --> LiquidGlass & SurfaceHeader & SettingsBridge
  CorePalette & CoreTypo & CoreShadows & CoreComp & WithSettings --> CreateTheme
  AppProv --> ThemeProv
  CreateTheme --> ThemeProv
  ThemeProv --> SettingsBridge
  ThemeProv --> SharedVisual
```

### Diagrama B — Fluxo de Tokens até os Componentes

```mermaid
flowchart LR
  TC["themeConfig\n(src/theme/theme-config.ts)"]
  CP["createPaletteChannel()\n(src/theme/core/palette.ts)"]
  CT["createMuiTheme()\n(cssVariables: data-color-scheme)"]
  DOM["DOM :root / [data-color-scheme]\n(--palette-*, --surfaces-*, --borders-*,\n--gradients-*, --liquidGlass-*)"]

  subgraph Consumidores["Padrões de Consumo nos Componentes"]
    ViaVars["1. Via theme.vars.* + varAlpha()\n(NodeDashboard, NavItem, MuiCard, MuiButton)\n[REATIVO PURO CSS - RECOMENDADO]"]
    ViaCss["2. Via CSS var(--palette-*)\n(progress-bar, scrollbar, edger-tokens)\n[REATIVO PURO CSS]"]
    ViaMode["3. Via theme.palette.mode === 'dark'\n(40 arquivos: Profile*, AccountDrawer, getLiquidGlassSx)\n[ACOPLADO A JS RUNTIME - RISCO]"]
    ViaHardcode["4. Hardcoded Hex / RGBA\n(61 arquivos fora de src/theme: Auth, Splash, PDF, Profile)\n[BYPASS DO THEME SYSTEM]"]
  end

  TC --> CP --> CT --> DOM
  DOM --> ViaVars & ViaCss
  CT -.-> ViaMode
  TC -. "Ignorado por" .-> ViaHardcode
```

### Diagrama C — Ciclo Light/Dark e Persistência

```mermaid
sequenceDiagram
  autonumber
  participant LS as localStorage ('theme-mode')
  participant HTML as document.documentElement
  participant TP as ThemeProvider (useState settingsState)
  participant Bridge as SettingsThemeBridge (useColorScheme)
  participant UI as Interface do Usuário (DevOSLayout / SettingsButton)

  Note over HTML,TP: Boot Inicial: index.html carrega com body #0b0f19 (Escuro Legado)
  TP->>Bridge: Monta SettingsThemeBridge com defaultMode = 'light'
  Bridge->>LS: getItem('theme-mode')
  alt Valor 'light' ou 'dark' encontrado no localStorage
    LS-->>Bridge: storedMode ('light' | 'dark')
    Bridge->>TP: onUpdateField('colorScheme', storedMode)
    Bridge->>Bridge: setMode(storedMode)
    Bridge->>HTML: setAttribute('data-color-scheme', storedMode)
  else Sem valor prévio no localStorage
    Bridge->>Bridge: setMode('light')
    Bridge->>HTML: setAttribute('data-color-scheme', 'light')
  end
  Note over UI,Bridge: LACUNA P0: SettingsButton retorna null e DevOSLayout não possui botão de toggle!
  UI--xBridge: onToggleColorScheme() nunca é chamado pela UI em produção
```

### Diagrama D — Relação entre `src/theme`, `src/shared/components`, `src/app/layouts`, `src/modules` e `src/sections`

```mermaid
flowchart TD
  Theme["src/theme/\n(25 arquivos - Núcleo Oficial)"]

  subgraph Shared["src/shared/components/"]
    LG["liquid-glass/"]
    SCH["surface-card-header/"]
    NavSec["nav-section/"]
    Chart["chart/ (ApexCharts)"]
    Cubes["blockchain-cube/ & ipfs-cube/\n(CSS 3D Isolado)"]
    Splash3D["three-splash/\n(Three.js Navy/Cyan Legado)"]
    ABNT["abnt-document/ & pdf-viewer/\n(Domínio Documental A4)"]
    Orphans["cyber-button/, cyber-card/,\nedger-lights/, data-display/\n(0 consumidores em rotas)"]
  end

  subgraph Layouts["src/app/layouts/"]
    DevOSLay["devos/layout.tsx\n(Canônico Liquid Glass)"]
    AuthLay["authentication/auth-centered/\n(Força grey.900 + GlobeBackground)"]
    AccDrawer["components/account-drawer.tsx\n(33 hex hardcoded + getLiquidGlassSx)"]
  end

  subgraph Editions["src/app/editions/ & src/pages/"]
    NodeEd["editions/node/ (13 arquivos)\n[100% Alinhado a theme.vars]"]
    CockpitEd["editions/cockpit/ (1 arquivo)\n[Alinhado a theme.vars + Chart]"]
    InfraPage["pages/devos/infrastructure-page.tsx\n[Consome Cubes + BlockMiningCard]"]
  end

  subgraph Modules["src/modules/"]
    ModAligned["ledger/, wallets/, real-estate/, identity/, reports/\n[Alta conformidade com Theme System]"]
    ModPartial["ipfs/, documents/\n[Conformidade média - cores hex em charts/cards]"]
    ModAuth["authentication/\n[Baixa conformidade - cores Cyan/Slate e grey.900 forçado]"]
  end

  subgraph Sections["src/sections/"]
    SecAcc["sections/account/\n[Média-Alta conformidade]"]
    SecUser["sections/user/\n[Usa SurfaceCardHeader, mas 120 hex hardcoded]"]
    SecCessao["sections/cessao-de-posse/\n[128 hex hardcoded ABNT]"]
  end

  Theme --> LG & SCH & NavSec & Chart
  LG --> DevOSLay & AccDrawer & InfraPage & ModPartial
  SCH --> SecUser
  NavSec --> DevOSLay
  Chart --> CockpitEd & ModAligned & ModPartial
  Cubes --> InfraPage
  Splash3D --> AuthLay
  ABNT --> SecCessao & ModPartial
  DevOSLay --> NodeEd & CockpitEd & InfraPage & ModAligned & ModPartial & SecAcc & SecUser
  AuthLay --> ModAuth
```

### Diagrama E — Coexistência e Conflitos entre Mecanismos de Estilização

```mermaid
flowchart TB
  subgraph Oficial["Camada Oficial (MUI v9 CSS Variables)"]
    M1["theme.vars.* + varAlpha()\n(39 arquivos / 314 ocorrências)"]
    M2["theme.applyStyles('dark', ...)\n(8 arquivos / 21 ocorrências)"]
  end

  subgraph Transicao["Camada de Transição (MUI Runtime JS)"]
    M3["theme.palette.* + alpha()\n(91 arquivos / 610 ocorrências)"]
    M4["Ternários theme.palette.mode === 'dark'\n(40 arquivos / 148 ocorrências)"]
  end

  subgraph Paralela["Camadas Paralelas / Desconectadas"]
    M5["Hardcoded Binance Hex/RGBA nos Componentes\n(Profile*, AccountDrawer, AccountButton - 163 hex)"]
    M6["Hardcoded Legacy Navy/Cyan (#0b0f19, #00b8d9)\n(index.html, tauri.conf, ThreeSplash, Auth Forms, WindowModeToggle)"]
    M7["CSS 3D Global/Isolado\n(ipfs-cube/styles.css polui :root com --primary: #10b981;\nblockchain-cube/styles.css usa --bchain-*)"]
    M8["Domínio Documental Impressão/PDF\n(abnt-document/*, CessaoPosseContent, PdfViewerLayout, Typst *.typ)"]
  end

  M1 -- "Coexiste com" --> M3
  M4 -- "Impede reação puramente CSS de" --> M1
  M5 -- "Duplica valores de" --> M1
  M6 -- "Conflita visualmente no Boot/Auth com" --> M1
  M7 -- "Injeta variáveis globais concorrentes em :root" --> M1
```

### Diagrama F — Arquitetura Alvo Recomendada para Produção

```mermaid
flowchart TD
  SSOT["1. SSOT Unificada: src/theme/theme-config.ts\n(Binance Gold & Carbon + Tokens Semânticos Light/Dark)"]
  BootSync["2. Sincronização de Boot Nativo:\nindex.html inline script lê localStorage('theme-mode'),\naplica data-color-scheme e preload de Orbitron.woff2"]
  CSSVars["3. Compilação 100% CSS Variables (MUI v9):\n--palette-*, --surfaces-*, --borders-*, --gradients-*, --liquidGlass-*"]
  LGReactive["4. getLiquidGlassSx() Puramente Reativo:\nConsome var(--liquidGlass-*) sem parâmetro booleano isDark"]
  GlobalComp["5. Cobertura Expandida em core/components/index.ts:\nCard, Paper, Dialog, Drawer, Table, TextField, Tabs, Tooltip, Label, CssBaseline único"]
  UIToggle["6. Controle Visível no DevOSLayout Header:\nBotão Light/Dark Toggle + Persistência Completa do SettingsState"]
  ScopedDark["7. Escopo Declarativo data-color-scheme='dark':\nAplicado em AuthCenteredLayout e PdfViewerToolbar sem hardcodes"]
  DocTokens["8. Contrato Compartilhado de Tokens Documentais:\nPaleta ABNT/Typst isolada em namespace documental explícito"]

  SSOT --> BootSync & CSSVars & DocTokens
  CSSVars --> LGReactive & GlobalComp & UIToggle & ScopedDark
```

---

## 28. Matriz Completa de Cobertura dos Arquivos Relevantes

| Área / Subsistema | Arquivos Relevantes | Mecanismo de Estilização | Integração ao Theme System | Status Arquitetural | Evidência |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Núcleo do Tema (`src/theme/`)** | `index.ts`, `theme-config.ts`, `create-theme.ts`, `theme-provider.tsx`, `types.ts`, `extend-theme-types.d.ts`, `create-classes.ts` | MUI v9 `createTheme` + `cssVariables` (`data-color-scheme`) | **100% (Núcleo Canônico)** | **Maduro** (requer apenas vínculo de `defaultColorScheme` e remoção do typo `'hight'`) | `E1` |
| **Core Palette & Tokens (`src/theme/core/`)** | `palette.ts`, `typography.ts`, `shadows.ts`, `custom-shadows.ts`, `opacity.ts` | `createPaletteChannel`, `pxToRem`, `setFont`, `varAlpha` | **95%** (`opacity.ts` não injetado em `create-theme.ts`) | **Maduro** | `E1` |
| **Core Component Overrides (`src/theme/core/components/`)** | `src/theme/core/components/index.ts` | `styleOverrides` com `theme.vars.*` e `theme.applyStyles('dark', ...)` | **Parcial** (cobre 7 componentes; colide em `MuiCssBaseline` com `update-components.ts`) | **Em Transição** (expandir para `Table`, `TextField`, `Dialog`, `Drawer`, `Popover`, `Tabs`) | `E1` |
| **Core Mixins (`src/theme/core/mixins/`)** | `mixins.ts`, `background.ts`, `border.ts`, `text.ts`, `global-styles-components.ts` | Helpers `CSSObject` | **Baixa** (`global-styles-components.ts` contém 4 stubs vazios `{}`) | **Incompleto / Residual** | `E1` |
| **With-Settings (`src/theme/with-settings/`)** | `color-presets.ts`, `right-to-left.tsx`, `update-core.ts`, `update-components.ts` | Mutação imutável de `ThemeOptions` + Emotion RTL Cache | **Parcial** (presets `preset1..5` usam cores Minimal UI; `update-components` sobrescreve `MuiCssBaseline`) | **Em Transição** | `E1` |
| **Ponte de Settings (`src/shared/components/settings/`)** | `src/shared/components/settings/index.ts` | `useColorScheme()`, `localStorage('theme-mode')`, atributo `data-color-scheme` | **Parcial** (sincroniza `colorScheme`, mas não persiste demais campos de `SettingsState` e não tem UI consumidora) | **Incompleto (Sem UI Toggle)** | `E1` |
| **Utilitários Liquid Glass & Header (`src/shared/components/`)** | `liquid-glass/liquid-glass.ts`, `surface-card-header/surface-card-header.tsx` | `themeConfig.liquidGlass`, `themeConfig.gradients` | **Alta na definição**, mas `getLiquidGlassSx` depende de booleano `isDark` e `SurfaceCardHeader` só é usado em 4 arquivos | **Em Transição** | `E1` |
| **Entrada, HTML & CSS Global** | `index.html`, `src/main.tsx`, `src/global.css`, `src-tauri/tauri*.conf.json` | CSS nativo, `@fontsource/*` | **Conflitante no Boot** (`index.html` e `tauri.conf.json` usam `#0b0f19` / `#00b8d9` vs `defaultMode: 'light'` `#E9EDF3` / `#F0B90B`; FOUT em `Orbitron`) | **Crítico (Requer Alinhamento)** | `E1` |
| **Layout Principal (`src/app/layouts/devos/`)** | `devos/layout.tsx`, `core/{css-vars.ts,classes.ts,layout-section.tsx,header-section.tsx,main-section.tsx}` | `theme.vars.*`, `getLiquidGlassSx`, `applyStyles`, `--layout-*` | **Alta (Canônico)**, porém sem botão Light/Dark no header | **Maduro (Falta Toggle UI)** | `E1` |
| **Layout de Autenticação (`src/app/layouts/authentication/`)** | `auth-centered/{layout.tsx,content.tsx,globe-background.tsx}` | `sx`, `Web3GlobeScene` (Three.js) | **Baixa** (força `grey.900` sem `data-color-scheme="dark"`; `GlobeBackground` usa paleta Cyan/Blue e roda a 60 FPS sem `prefers-reduced-motion`) | **Desalinhado** | `E1` |
| **Componentes de Layout (`src/app/layouts/components/`)** | `account-button.tsx`, `account-drawer.tsx`, `menu-button.tsx`, `nav-toggle-button.tsx`, `settings-button.tsx`, `language-popover.tsx`, `notifications-drawer.tsx`, `searchbar.tsx` | `sx`, `getLiquidGlassSx`, hex hardcoded | **Baixa/Mista** (`settings-button` retorna `null`; 3 componentes órfãos; `account-drawer` e `account-button` têm 43 hex hardcoded) | **Desalinhado / Parcialmente Órfão** | `E1` |
| **Edição Node (`src/app/editions/node/`)** | `node-dashboard-page.tsx` + 12 arquivos em `components/*.tsx` | `theme.vars.*`, `varAlpha`, `Card`, `Chip`, `Orbitron` | **Excelente (Referência Canônica do Projeto)** | **Maduro / Pronto para Produção** | `E1` |
| **Edição Cockpit (`src/app/editions/cockpit/`)** | `cockpit-dashboard-page.tsx` | `theme.vars.*`, `varAlpha`, `Chart` | **Excelente** (apenas 1 uso de `theme.palette.mode`) | **Maduro / Pronto para Produção** | `E1` |
| **Página de Infraestrutura (`src/pages/devos/`)** | `infrastructure-page.tsx` | `getLiquidGlassSx({ isDark })`, `BlockchainCube`, `BlockMiningCard`, `IpfsCube` | **Parcial** (`IpfsCube` injeta `:root { --primary: #10b981 }`) | **Em Transição** | `E1` |
| **Módulo Authentication (`src/modules/authentication/`)** | 5 views `jwt-*.tsx` + 6 `components/*.tsx` | `sx`, hex hardcoded (`#00b8d9`, `#60a5fa`, `#020617`, `#0f172a`) | **Baixa** (mistura carbono escuro forçado com paleta legada Cyan/Slate) | **Desalinhado** | `E1` |
| **Módulo IPFS (`src/modules/ipfs/`)** | 2 views + 10 componentes | `getLiquidGlassSx({ isDark })`, `Chart`, hex hardcoded | **Média** (`IpfsBandwidthChart` usa `#00A76F`/`#FFAB00`; `IpfsStorageOverviewCard` usa `#B86BFF`/`#F1F4F7`; `IpfsStorageProviders` usa 16 hex) | **Em Transição** | `E1` |
| **Módulos Ledger, Wallets, Real Estate, Identity, Reports** | 15 componentes/views em `src/modules/{ledger,wallets,real-estate,identity,reports}/` | `theme.vars.*`, `varAlpha`, `Card`, `Table`, `Chart` | **Alta** (apenas 6 usos pontuais de `theme.palette.mode`) | **Maduro** | `E1` |
| **Módulo Documents & PDF Viewer** | `src/modules/documents/*`, `src/shared/components/pdf-viewer/*` | `sx`, `canvas`, hex hardcoded (`#2b2e31`, `#323639`, `#10B981`, `#8ab4f8`) | **Média / Isolada** (toolbar do PDF Viewer usa 28 cores hex fixas estilo Chrome PDF) | **Funcional (Estilização Isolada)** | `E1` |
| **Seção Account (`src/sections/account/`)** | `account-layout.tsx` + 5 abas + 5 views | `theme.vars.*`, `varAlpha`, 9 hex pontuais | **Média-Alta** (`AccountLayout` é canônico; abas têm 9 hex hardcoded e contraste baixo em `#C99400` no Light Mode) | **Quase Maduro** | `E1` |
| **Seção User Profile (`src/sections/user/`)** | `user-profile-view.tsx` + 7 componentes `profile-*.tsx` | `SurfaceCardHeader` + 120 hex hardcoded + 94 ternários `isDark` | **Baixa** (apesar de usar `SurfaceCardHeader`, hardcoda toda a paleta Binance manualmente via ternários JS) | **Requer Refatoração para `theme.vars`** | `E1` |
| **Domínio ABNT / Cessão de Posse / Typst** | `src/shared/components/abnt-document/*`, `src/sections/cessao-de-posse/*`, `src-tauri/templates/core/*.typ` | Estilos de impressão A4 (`#FFFFFF`, `#000000`, `#111827`, `#D4AF37`, `#0A3B18`, `#002776`) | **Independente por Domínio** (documento físico/jurídico A4 não deve mudar de cor com Dark Mode da UI) | **Isolamento Justificado** (corrigir apenas ícone `mdi:qrcode` não registrado offline) | `E1` |
| **Componentes Shared UI (`src/shared/components/`)** | `label`, `snackbar`, `scrollbar`, `progress-bar`, `iconify`, `image`, `svg-color`, `table`, `upload`, `custom-popover`, `custom-breadcrumbs`, `empty-content`, `number-input`, `illustrations`, `animate` | `styled()`, `sx`, `alpha()`, CSS vars | **Média-Alta** (`Label` tem bug crítico de contraste no Light Mode; `NumberInput` referencia `var(--border-color)` e `var(--input-background)` não definidos globalmente!) | **Requer Correções Pontuais** | `E1` |

---

# PARTE VII — PROBLEMAS PRIORIZADOS E ROADMAP

## 29. Lista Priorizada de Problemas (P0, P1, P2, P3)

### 29.1. Prioridade P0 — Bloqueadores Críticos de Experiência e Produção

| ID | Título do Problema | Evidência (Arquivo e Linhas) | Causa Raiz | Impacto Funcional / Visual | Diretriz de Correção (Pós-Aprovação) |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **P0-01** | **Inexistência de Controle Visual Light/Dark na UI (`SettingsButton` retorna `null`)** | `src/app/layouts/components/settings-button.tsx` (L1–5); `src/app/layouts/devos/layout.tsx` (L279–317) | `SettingsButton` foi substituído por um stub `return null;` e removido do `headerSlots.rightArea` do `DevOSLayout`. | O usuário não consegue alternar entre Light Mode e Dark Mode pela interface gráfica em nenhuma tela do aplicativo. | Implementar botão de alternância rápida Light/Dark (`useSettingsContext().onToggleColorScheme`) no `headerSlots.rightArea` do `DevOSLayout` e no `AuthCenteredLayout`. |
| **P0-02** | **FOUC e Ruptura Cromática no Boot Nativo (`#0b0f19` Cyan/Navy vs Light Mode `#E9EDF3` Binance Gold)** | `src-tauri/tauri*.conf.json` (L23); `index.html` (L13–84); `src/theme/theme-config.ts` (L27) | `index.html` e Tauri iniciam com fundo escuro legado `#0b0f19` e splash ciano/azul (`#00b8d9`/`#0c68e9`), mas o React inicializa com `defaultMode: 'light'` (`#E9EDF3`) e identidade Binance Gold (`#F0B90B`). | Flash abrupto de cor e quebra da identidade institucional logo nos primeiros segundos de execução do aplicativo desktop. | Unificar a paleta do `index.html`, `tauri*.conf.json` e `ThreeSplashView` para **Binance Gold & Carbon** (`#0B0E11` / `#1E2329` / `#F0B90B` / `#FCD535`) e injetar script síncrono no `<head>` do `index.html` que lê `localStorage.getItem('theme-mode')` e define `data-color-scheme` antes do primeiro paint. |
| **P0-03** | **FOUT da Fonte Institucional `Orbitron` no Splash Inicial (`index.html`)** | `index.html` (L58) vs `src/main.tsx` (L4–7) | `index.html` usa `font-family: 'Orbitron'` no `#devos-initial-splash` antes de `src/main.tsx` carregar `@fontsource/orbitron`. | O título `ASPPIBRA-DAO` no splash nativo renderiza com fonte fallback genérica e sofre salto tipográfico (FOUT) quando o JS termina de carregar. | Declarar `@font-face` / preload para `Orbitron` diretamente no `index.html` ou alinhar a inicialização tipográfica do splash. |
| **P0-04** | **Ilegibilidade de `<Label variant="soft">` no Light Mode (Contraste ~1.45:1)** | `src/shared/components/label/styles.tsx` (L26–30) | `LabelRoot` define `color: isDefault ? theme.palette.text.secondary : paletteColor?.light ?? paletteColor?.main` para a variante `soft` sem distinguir Light e Dark Mode. | Em Light Mode (modo padrão do app!), qualquer `<Label variant="soft" color="primary" | "warning" | "success">` renderiza texto amarelo/verde claro (`#FCD535` / `#5BE49B`) sobre fundo claro (`~1.45:1`), tornando o texto quase invisível. | Alinhar `LabelRoot` ao padrão de `MuiChip` (`src/theme/core/components/index.ts`, L86–155): usar `paletteColor.darker` no Light Mode e `paletteColor.light` via `theme.applyStyles('dark', ...)` no Dark Mode. |

### 29.2. Prioridade P1 — Desvios Arquiteturais Altos, Conflitos de Tema e Acessibilidade

| ID | Título do Problema | Evidência (Arquivo e Linhas) | Causa Raiz | Impacto Funcional / Visual | Diretriz de Correção (Pós-Aprovação) |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **P1-01** | **Telas de Autenticação Forçam Fundo Escuro (`grey.900`) sem Escopo `data-color-scheme="dark"`** | `src/app/layouts/authentication/auth-centered/layout.tsx` (L51); `src/modules/authentication/presentation/views/jwt-*.tsx` | As views de login/cadastro fixam `bgcolor: 'grey.900'` em modo claro sem aplicar `data-color-scheme="dark"` ao container do layout de autenticação. | Componentes filhos baseados em tokens semânticos (`Alert`, autofill, inputs, links) resolvem variáveis CSS de Light Mode sobre fundo carbono escuro `#0B0E11`. | Aplicar atributo `data-color-scheme="dark"` na raiz do `AuthCenteredLayout` (ou torná-lo responsivo ao esquema ativo com tokens `theme.vars.*`). |
| **P1-02** | **Poluição do Escopo Global `:root` por `ipfs-cube/styles.css`** | `src/shared/components/ipfs-cube/styles.css` (L4–11) | Declara `:root { --primary: #10b981; --primary-light: #34d399; --bg-dark: #090d16; --text-main: #f8fafc; }`. | Sobrescreve variáveis CSS globais em `:root` com cores Tailwind Emerald desconectadas do Theme System. | Escopar todas as variáveis de `ipfs-cube/styles.css` sob `.scene-wrapper` (assim como `blockchain-cube` escopa sob `.bchain-cube-viewport`) e mapear para os tokens institucionais. |
| **P1-03** | **Colisão e Sobrescrita de `MuiCssBaseline` entre `core/components` e `with-settings/update-components`** | `src/theme/core/components/index.ts` (L29–39) vs `src/theme/with-settings/update-components.ts` (L16–39) | `updateComponentsWithSettings` substitui `MuiCssBaseline.styleOverrides` por completo em vez de fazer merge com as regras base de `core/components/index.ts`. | Duplicação de `typographyCssVars` e risco de perda silenciosa de estilos globais adicionados a `MuiCssBaseline`. | Unificar a definição de `MuiCssBaseline.styleOverrides` fazendo merge seguro entre o base e os ajustes dinâmicos de `settingsState`. |
| **P1-04** | **Acoplamento Estático `getLiquidGlassSx({ isDark: theme.palette.mode === 'dark' })`** | `src/shared/components/liquid-glass/liquid-glass.ts` (L33–86) e 10 arquivos consumidores | `getLiquidGlassSx` lê `themeConfig.liquidGlass.dark/light` via booleano JS em vez de usar `var(--liquidGlass-*)`. | Obriga os consumidores a ler `theme.palette.mode` em JS ou duplicar estilos com `theme.applyStyles('dark', ...)`. | Refatorar `getLiquidGlassSx` para consumir diretamente `var(--liquidGlass-background)`, `var(--liquidGlass-boxShadow)`, `var(--liquidGlass-rimBackground)` e `var(--liquidGlass-rimBoxShadow)`, mantendo `isDark` apenas como override opcional. |
| **P1-05** | **Dessincronização Potencial de `theme.palette.mode` em `createTheme` + `useColorScheme`** | `src/theme/theme-provider.tsx` (L33–38); `src/theme/with-settings/update-core.ts` (L23–65); `src/shared/components/chart/use-chart.ts` (L53) | `updateCoreWithSettings` não sincroniza `defaultColorScheme: settingsState.colorScheme`, enquanto 40 arquivos (148 ocorrências) dependem de `theme.palette.mode === 'dark'`. | Componentes que dependem de `theme.palette.mode` em JS podem ficar dessincronizados do atributo DOM `data-color-scheme`. | Sincronizar `defaultColorScheme` com `settingsState.colorScheme` em `update-core.ts` e migrar gradualmente os 40 arquivos de `theme.palette.mode === 'dark'` para `theme.vars.*` / `theme.applyStyles('dark', ...)`. |
| **P1-06** | **Paleta Legada Cyan/Navy em Componentes Ativos (`WindowModeToggle`, `ThreeSplashView`, `GlobeBackground`, `FormHead`, `FormReturnLink`, `FormResendCode`)** | `src/shared/components/window-mode-toggle/window-mode-toggle.tsx` (L68–104); `src/shared/components/three-splash/*`; `src/modules/authentication/presentation/components/*` | Componentes criados antes da Fase 1 mantiveram cores hexadecimais `#00b8d9`, `#0c68e9`, `#60a5fa`, `#0b0f19`, `#020617`. | Inconsistência visual evidente no cabeçalho global (`WindowModeToggle` azul/ciano ao lado de elementos Binance Gold) e no fluxo de login/boot. | Migrar `WindowModeToggle`, `ThreeSplashView`, `Web3GlobeScene` e `Form*` para os tokens `theme.vars.palette.primary.*`, `theme.vars.surfaces.*` e `theme.vars.borders.*`. |
| **P1-07** | **Contraste Insuficiente WCAG 2.2 AA em Textos Dourados/Verdes/Ciano no Light Mode** | `src/theme/theme-config.ts` (L50–96); `src/sections/account/account-general.tsx`; `src/shared/components/table/table-selected-action.tsx` (L70) | Uso de `primary.main` (`#F0B90B`, contraste **1.68:1**), `primary.dark` (`#C99400`, **2.53:1**), `success.main` (`#0ECB81`, **1.98:1**) como cor de texto sobre `#F5F7FA`, e `info.contrastText: '#FFFFFF'` sobre `#00B8D9` (**2.37:1**). | Baixa legibilidade em ambiente claro para textos de destaque, links, contadores de linhas selecionadas e badges `info`/`success`. | Usar `primary.darker` (`#8A6100`, **5.11:1**) e `success.darker` (`#03543F`, **8.23:1**) para textos semânticos sobre superfícies claras, e ajustar `info.contrastText` / `success.contrastText` para `#1E2329`. |
| **P1-08** | **Ícones Não Registrados no Bundle Offline do Iconify (`solar: copy-bold-duotone` com espaço e `mdi:qrcode`)** | `src/sections/user/profile-about.tsx` (L268); `src/shared/components/abnt-document/default-footer.tsx` (L18) | Typo `"solar: copy-bold-duotone"` e uso do prefixo `mdi:qrcode` ausente de `src/shared/components/iconify/icon-sets.ts`. | Em ambiente desktop Tauri (offline e sob CSP restrito `connect-src`), o Iconify não consegue baixar o ícone da internet e o ícone não renderiza. | Corrigir `"solar: copy-bold-duotone"` para `"solar:copy-bold-duotone"` e substituir/registrar `mdi:qrcode` (`solar:qr-code-bold-duotone`) em `icon-sets.ts`. |

### 29.3. Prioridade P2 — Padronização de Módulos, Hardcodes, Fontes e Performance

| ID | Título do Problema | Evidência (Arquivo e Linhas) | Causa Raiz | Impacto Funcional / Visual | Diretriz de Correção (Pós-Aprovação) |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **P2-01** | **Hardcoding Massivo da Paleta Binance em `src/sections/user/*` (120 hex) e `account-{button,drawer}.tsx` (43 hex)** | `src/sections/user/profile-{about,cover,home,post-input,post-item,social-info}.tsx`; `src/app/layouts/components/account-{button,drawer}.tsx` | Os componentes declaram constantes hexadecimais locais (`#181A20`, `#FCD535`, `#F0B90B`, `#1E2329`, `#EAECEF`) com ternários `isDark` em vez de usar `theme.vars.*`. | Duplicação de ~163 literais de cor; dificuldade de manutenção e acoplamento a re-render JS. | Substituir os literais hex/rgba e ternários `isDark` por `theme.vars.palette.*`, `theme.vars.surfaces.*` e `theme.vars.borders.*`. |
| **P2-02** | **Cores Hardcoded e Incompatíveis com Dark Mode nos Gráficos e Cards do Módulo IPFS** | `src/modules/ipfs/presentation/components/{ipfs-bandwidth-chart,ipfs-storage-overview-card,ipfs-storage-providers}.tsx` | `IpfsBandwidthChart` usa `#00A76F`/`#FFAB00` (Minimal UI); `IpfsStorageOverviewCard` usa roxo `#B86BFF`/`#7C3AED` e track `#F1F4F7`; `IpfsStorageProviders` usa 16 cores hex fixas. | Desalinhamento cromático com o restante do dashboard e anel de fundo claro `#F1F4F7` quebrando o Dark Mode. | Consumir `theme.palette.success.main`, `theme.palette.primary.main`, `theme.palette.secondary.main` e `theme.vars.palette.background.neutral` via `useChart`. |
| **P2-03** | **Fonte Monoespaçada (`JetBrains Mono` / `Fira Code`) Declarada no Tema mas Não Empacotada** | `src/theme/theme-config.ts` (L46); `package.json`; `src/main.tsx` | `themeConfig.fontFamily.mono` especifica `'JetBrains Mono, Fira Code, monospace'`, mas apenas `public-sans`, `barlow` e `orbitron` estão instalados via `@fontsource`. | Hashes SHA-256, CIDs IPFS, nonces e chaves públicas renderizam com fonte monoespaçada genérica do SO, variando entre Linux, Windows e macOS. | Empacotar `@fontsource-variable/jetbrains-mono` (ou `@fontsource/jetbrains-mono`) localmente em `src/main.tsx`. |
| **P2-04** | **Loop WebGL Infinito em `GlobeBackground` (`AuthCenteredLayout`) Sem Respeitar `prefers-reduced-motion` ou `document.hidden`** | `src/app/layouts/authentication/auth-centered/globe-background.tsx` (L19–80); `src/shared/components/three-splash/web3-globe-scene.tsx` | `GlobeBackground` monta `<Web3GlobeScene />` sem checar `isReducedMotionPreferred()` nem pausar o `requestAnimationFrame` quando a janela está minimizada/oculta. | Consumo contínuo de GPU/bateria na tela de login/bloqueio e violação da preferência de redução de movimento do SO. | Verificar `isReducedMotionPreferred()` e `isWebGLAvailable()` em `GlobeBackground`, exibir fallback estático quando aplicável e pausar o loop em `visibilitychange`. |
| **P2-05** | **Variáveis CSS Inexistentes em `NumberInput` (`--border-color`, `--input-background`, `--divider-vertical-color`)** | `src/shared/components/number-input/styles.tsx` (L12, L20–22) | `NumberInputRoot` e `InputContainer` referenciam `var(--border-color)`, `var(--input-background)` e `var(--divider-vertical-color)`, mas `number-input.tsx` nunca injeta essas variáveis CSS! | As bordas e o fundo do container central do `NumberInput` ficam transparentes/sem borda visível. | Substituir por `theme.vars.borders.subtle` e `theme.vars.palette.background.neutral` (ou injetar as variáveis no `NumberInputRoot`). |
| **P2-06** | **Ausência de Cobertura Global para `Table`, `TextField`, `Dialog`, `Drawer`, `Popover` e `Tabs` em `core/components/index.ts`** | `src/theme/core/components/index.ts` | Apenas 7 componentes MUI possuem override global no Theme System. | Cada módulo estiliza tabelas, inputs e modais manualmente via `sx`, gerando pequenas diferenças de borda, raio e padding entre telas. | Expandir `src/theme/core/components/index.ts` com overrides canônicos para `MuiPaper`, `MuiDialog`, `MuiDrawer`, `MuiTableHead`, `MuiTableCell`, `MuiOutlinedInput`, `MuiTabs` e `MuiTooltip`. |

### 29.4. Prioridade P3 — Limpeza Arquitetural, Ergonomia e Refinamentos

| ID | Título do Problema | Evidência (Arquivo e Linhas) | Causa Raiz | Impacto Funcional / Visual | Diretriz de Correção (Pós-Aprovação) |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **P3-01** | **Componentes e Arquivos Visuais Órfãos (`CyberButton`, `CyberCard`, `gamer-intro-scene.ts`, `global-styles-components.ts`, `opacity.ts`)** | `src/shared/components/cyber-*`; `src/shared/components/three-splash/gamer-intro-scene.ts`; `src/theme/core/mixins/global-styles-components.ts` | Resíduos de fases visuais anteriores (Cyberpunk / Minimal template) mantidos sem consumidores. | Ruído arquitetural e risco de desenvolvedores futuros importarem componentes obsoletos (`CyberCard` / `CyberButton`). | Arquivar ou remover componentes legados órfãos e decidir sobre a adoção ou remoção de `edger-lights/*` e `data-display/*`. |
| **P3-02** | **Subutilização de `SurfaceCardHeader` nos Módulos Principais** | `src/shared/components/surface-card-header/surface-card-header.tsx` (usado apenas em 4 arquivos de `src/sections/user/`) | Os módulos `node`, `ipfs`, `ledger`, `real-estate` e `account` criam cabeçalhos de card ad-hoc. | Oportunidade perdida de padronizar o cabeçalho institucional Carbon & Gold em todos os cards de domínio. | Adotar `SurfaceCardHeader` nos cards principais dos módulos de domínio ou documentar quando usar o cabeçalho carbono vs cabeçalho transparente. |
| **P3-03** | **Bloqueio de Seleção de Texto (`user-select: none`) em Hashes/CIDs Renderizados com `<Typography>`** | `src/global.css` (L27–45) | `user-select: none` global só libera `input, textarea, pre, code, .allow-select`, mas muitos hashes/endereços usam `<Typography sx={{ fontFamily: 'monospace' }}>` sem `component="code"` ou `.allow-select`. | Dificulta a seleção manual de identificadores técnicos quando não há botão de cópia adjacente. | Adicionar regra ou classe utilitária automática (ou `component="code"`) nos textos monoespaçados de telemetria/hashes. |
| **P3-04** | **Typo `'hight'` no Contrato `SettingsState['contrast']`** | `src/theme/types.ts` (L115); `src/theme/with-settings/update-core.ts` (L51); `src/theme/with-settings/update-components.ts` (L28) | Typo herdado do template original (`'default' | 'hight'`). | Inconsistência semântica na API TypeScript do tema. | Normalizar para `'default' | 'high'` (mantendo alias temporário se necessário). |

---

## 30. Roadmap Técnico de Correção e Consolidação (Etapas A a G)

> [!IMPORTANT]
> Este roadmap é estritamente propositivo e **somente deverá ser executado após a revisão e aprovação formal deste diagnóstico**.

### Etapa A — Sincronização de Boot Nativo, FOUC/FOUT e Controle Light/Dark (Resolução dos P0)
- **Objetivo:** Eliminar o salto visual escuro-ciano → claro-dourado na inicialização, corrigir o carregamento de `Orbitron` no splash HTML, restaurar o controle de alternância Light/Dark no cabeçalho do `DevOSLayout` e corrigir o contraste de `LabelRoot`.
- **Arquivos Afetados:** `index.html`, `src-tauri/tauri.conf.json`, `src-tauri/tauri.node.conf.json`, `src-tauri/tauri.cockpit.conf.json`, `src/app/layouts/components/settings-button.tsx`, `src/app/layouts/devos/layout.tsx`, `src/shared/components/label/styles.tsx`.
- **Dependências:** Nenhuma (pode ser executada imediatamente após aprovação).
- **Riscos:** Baixo.
- **Critérios Objetivos de Aceite:**
  1. `index.html` lê `localStorage.getItem('theme-mode')` sincronamente no `<head>`, define `data-color-scheme` e aplica fundo `#E9EDF3` (Light) ou `#0B0E11` (Dark) com detalhes em Ouro Binance (`#F0B90B`).
  2. `Orbitron` renderiza sem FOUT no `#devos-initial-splash`.
  3. O usuário visualiza e aciona o botão de alternância Light/Dark no cabeçalho do `DevOSLayout` e do `AuthCenteredLayout`, com persistência imediata em `localStorage('theme-mode')`.
  4. `<Label variant="soft">` apresenta contraste ≥ 4.5:1 em Light Mode e Dark Mode.

### Etapa B — Saneamento do Núcleo `src/theme/` e Reatividade CSS Pura do `getLiquidGlassSx`
- **Objetivo:** Resolver a colisão de `MuiCssBaseline`, tornar `getLiquidGlassSx` 100% baseado em CSS Variables (`var(--liquidGlass-*)`), sincronizar `defaultColorScheme` com `settingsState.colorScheme` e corrigir contrastes WCAG 2.2 AA da paleta em Light Mode.
- **Arquivos Afetados:** `src/theme/theme-config.ts`, `src/theme/core/components/index.ts`, `src/theme/with-settings/update-components.ts`, `src/theme/with-settings/update-core.ts`, `src/shared/components/liquid-glass/liquid-glass.ts`, `src/shared/components/chart/use-chart.ts`.
- **Dependências:** Etapa A.
- **Riscos:** Médio (afeta todos os cards e botões; exige validação visual nos dois esquemas de cor).
- **Critérios Objetivos de Aceite:**
  1. `MuiCssBaseline` possui definição única e sem sobrescrita destrutiva, incluindo regra global `*:focus-visible` com `var(--borders-focus)`.
  2. `getLiquidGlassSx()` funciona reativamente via CSS Variables sem exigir `isDark: theme.palette.mode === 'dark'`.
  3. Todos os pares de texto/superfície semânticos passam no critério WCAG 2.2 AA (≥ 4.5:1 para texto normal, ≥ 3.0:1 para UI/texto grande).

### Etapa C — Unificação da Identidade Binance Gold & Carbon no Splash 3D, Auth e Header Global
- **Objetivo:** Erradicar a paleta legada Navy/Cyan (`#0b0f19`, `#00b8d9`, `#0c68e9`, `#60a5fa`) dos componentes ativos e aplicar escopo `data-color-scheme="dark"` (ou tokens reativos) ao `AuthCenteredLayout`.
- **Arquivos Afetados:** `src/shared/components/three-splash/{three-splash-view.tsx,web3-globe-scene.tsx}`, `src/shared/components/window-mode-toggle/window-mode-toggle.tsx`, `src/app/layouts/authentication/auth-centered/{layout.tsx,content.tsx,globe-background.tsx}`, `src/modules/authentication/presentation/components/{form-head,form-return-link,form-resend-code,form-socials}.tsx`, `src/modules/authentication/presentation/views/jwt-*.tsx`.
- **Dependências:** Etapas A e B.
- **Riscos:** Baixo-Médio.
- **Critérios Objetivos de Aceite:**
  1. `ThreeSplashView`, `Web3GlobeScene`, `WindowModeToggle` e todo o fluxo de autenticação utilizam exclusivamente a paleta institucional **Binance Gold & Carbon**.
  2. `GlobeBackground` respeita `isReducedMotionPreferred()` e pausa o loop WebGL quando `document.hidden === true`.

### Etapa D — Isolamento de Escopo CSS 3D, Empacotamento de Fonte Mono e Correção de Ícones Offline
- **Objetivo:** Remover a poluição `:root` de `ipfs-cube/styles.css`, adicionar suporte a `prefers-reduced-motion` nos cubos 3D, empacotar `@fontsource/jetbrains-mono` e corrigir os ícones ausentes do bundle offline.
- **Arquivos Afetados:** `src/shared/components/ipfs-cube/styles.css`, `src/shared/components/blockchain-cube/styles.css`, `src/sections/user/profile-about.tsx`, `src/shared/components/abnt-document/default-footer.tsx`, `src/shared/components/iconify/icon-sets.ts`, `src/shared/components/number-input/styles.tsx`.
- **Dependências:** Etapa B.
- **Riscos:** Baixo.
- **Critérios Objetivos de Aceite:**
  1. Nenhum arquivo `.css` de componente declara variáveis genéricas em `:root`.
  2. 100% dos ícones `<Iconify />` do repositório estão presentes no registro offline `icon-sets.ts`.

### Etapa E — Migração de Hardcodes em `src/sections/user/*`, `account-drawer.tsx` e `src/modules/ipfs/*`
- **Objetivo:** Substituir as ~180 cores hexadecimais hardcoded e os ternários `isDark` por tokens `theme.vars.*` e `theme.applyStyles('dark', ...)`.
- **Arquivos Afetados:** `src/sections/user/profile-*.tsx` (6 arquivos), `src/app/layouts/components/account-{button,drawer}.tsx`, `src/modules/ipfs/presentation/components/{ipfs-bandwidth-chart,ipfs-storage-overview-card,ipfs-storage-providers}.tsx`, `src/sections/account/account-{general,socials,change-password}.tsx`.
- **Dependências:** Etapa B.
- **Riscos:** Baixo (mudança puramente interna de tokens mantendo a mesma aparência visual).
- **Critérios Objetivos de Aceite:**
  1. Zero hexadecimais hardcoded da paleta Binance fora de `src/theme/theme-config.ts`.
  2. Gráficos do módulo IPFS adaptam-se perfeitamente a Light e Dark Mode.

### Etapa F — Expansão de Overrides Globais MUI e Limpeza de Componentes Órfãos
- **Objetivo:** Adicionar overrides canônicos para `Table`, `TextField`, `Dialog`, `Drawer`, `Popover` e `Tabs` em `src/theme/core/components/index.ts`, e remover/arquivar componentes legados sem consumidores (`CyberButton`, `CyberCard`, `gamer-intro-scene.ts`, stubs vazios em `global-styles-components.ts`).
- **Arquivos Afetados:** `src/theme/core/components/index.ts`, `src/theme/core/mixins/global-styles-components.ts`, `src/shared/components/cyber-*`, `src/shared/components/three-splash/gamer-intro-scene.ts`.
- **Dependências:** Etapas B e E.
- **Riscos:** Médio.
- **Critérios Objetivos de Aceite:**
  1. Componentes nativos do MUI herdam bordas, superfícies e estados de foco institucionais sem necessidade de `sx` repetitivo.
  2. Zero componentes legados cyberpunk órfãos na árvore `src/shared/components/`.

### Etapa G — Blindagem com Testes Automatizados de Tema, Contraste WCAG e Ícones Offline
- **Objetivo:** Expandir `src/test/theme-system-phase1.spec.tsx` para garantir que regressões visuais nunca voltem a ocorrer.
- **Arquivos Afetados:** `src/test/theme-system-phase1.spec.tsx`, `src/test/devos-layout.spec.tsx`.
- **Dependências:** Etapas A a F.
- **Riscos:** Nenhum.
- **Critérios Objetivos de Aceite:**
  1. Testes automatizados validam: (a) presença e funcionamento do botão de alternância Light/Dark no `DevOSLayout`; (b) razão de contraste WCAG 2.2 AA ≥ 4.5:1 para todos os pares de cores semânticas em Light e Dark Mode; (c) existência de 100% dos ícones utilizados em `src/` dentro do dicionário offline `icon-sets.ts`; (d) ausência de variáveis CSS não prefixadas em `:root` nos arquivos `.css` de componentes.

---

# PARTE VIII — APÊNDICES TÉCNICOS E DETALHAMENTO GRANULAR (SEÇÕES 31 A 52)

## 31. Catálogo Completo de Variáveis CSS Customizadas (`--*`) no Repositório

Abaixo estão documentadas todas as famílias de variáveis CSS injetadas ou consumidas pela aplicação (`E1`):

| Família / Prefixo | Local de Injeção | Quantidade de Variáveis | Escopo DOM | Status / Risco |
| :--- | :--- | :---: | :--- | :--- |
| `--palette-*` e `--palette-*Channel` | `ThemeVarsProvider` (`src/theme/create-theme.ts`) | 118 | `:root, [data-color-scheme="light"]` e `[data-color-scheme="dark"]` | **Canônico (Ativo)** |
| `--surfaces-*` | `ThemeVarsProvider` (`src/theme/create-theme.ts`) | 7 | `:root, [data-color-scheme="light"]` e `[data-color-scheme="dark"]` | **Canônico (Ativo)** |
| `--borders-*` e `--borders-opacity-*` | `ThemeVarsProvider` (`src/theme/create-theme.ts`) | 9 | `:root, [data-color-scheme="light"]` e `[data-color-scheme="dark"]` | **Canônico (Ativo)** |
| `--gradients-*` | `ThemeVarsProvider` (`src/theme/create-theme.ts`) | 9 | `:root, [data-color-scheme="light"]` e `[data-color-scheme="dark"]` | **Canônico (Ativo)** |
| `--liquidGlass-*` | `ThemeVarsProvider` (`src/theme/create-theme.ts`) | 5 | `:root, [data-color-scheme="light"]` e `[data-color-scheme="dark"]` | **Definido no DOM, mas subutilizado por `getLiquidGlassSx`!** |
| `--shadows-0`..`24` e `--customShadows-*` | `ThemeVarsProvider` (`src/theme/create-theme.ts`) | 40 | `:root, [data-color-scheme="light"]` e `[data-color-scheme="dark"]` | **Canônico (Ativo)** |
| `--font-primary`, `--font-secondary`, `--font-display`, `--font-mono` | `MuiCssBaseline` (`core/components/index.ts` & `update-components.ts`) | 4 | `:root` | **Duplicado em 2 arquivos do núcleo** |
| `--layout-nav-*`, `--layout-header-*` | `LayoutSection` (`src/app/layouts/core/css-vars.ts` & `devos/layout.tsx`) | 9 | `.devos__layout__root` | **Canônico (Ativo)** |
| `--nav-*` | `NavSectionVertical/Mini/Horizontal` (`src/shared/components/nav-section/styles/css-vars.ts`) | 27 | `.devos__nav__section__*` | **Ativo** (nota: `--nav-bullet-light-color: '#edeff2'` usa hex estático) |
| `--bchain-*` | `src/shared/components/blockchain-cube/styles.css` | 16 | `.bchain-cube-viewport` (`.bchain-theme-emerald/gold/teal/quartz`) | **Isolado no Componente** |
| `--primary`, `--primary-light`, `--primary-glow`, `--bg-dark`, `--text-main`, `--cube-size`, `--half-size` | `src/shared/components/ipfs-cube/styles.css` | 7 | **`:root` (Global!)** | **Risco P1-02:** Polui `:root` com `--primary: #10b981` |
| `--primary-lighter`, `--primary-light`, `--primary-main`, `--primary-dark`, `--primary-darker` | `src/shared/components/illustrations/*.tsx` | 5 | Escopo inline do `<SvgIcon>` | **Ativo** (fallback `#00e5ff` em `background-shape.tsx`) |
| `--aspect-ratio` | `src/shared/components/image/image.tsx` | 1 | `.devos__image__root` | **Ativo** |
| `--border-color`, `--input-background`, `--divider-vertical-color` | `src/shared/components/number-input/styles.tsx` | 3 | **Nenhum! (Nunca definidas)** | **Bug P2-05:** Variáveis órfãs consumidas sem definição |

---

## 32. Mapa Completo de Prefixos de Classes CSS (`createClasses`)

Todos os componentes que utilizam `createClasses` (`src/theme/create-classes.ts`) recebem o prefixo institucional `devos__` configurado em `themeConfig.classesPrefix` (`E1`):

1. `src/app/layouts/core/classes.ts`: `devos__layout__root`, `devos__layout__main`, `devos__layout__header`, `devos__layout__nav__*`, `devos__layout__main__content`.
2. `src/shared/components/animate/animate-border.tsx`: `devos__border__animation__root`, `devos__border__animation__primary`, `devos__border__animation__secondary`, `devos__border__animation__svg__wrapper`, `devos__border__animation__moving__shape`.
3. `src/shared/components/animate/animate-text.tsx`: `devos__animate__text__root`, `devos__animate__text__lines`, `devos__animate__text__line`, `devos__animate__text__word`, `devos__animate__text__char`, `devos__animate__text__space`.
4. `src/shared/components/animate/scroll-progress/scroll-progress.tsx`: `devos__scroll__progress__circular`, `devos__scroll__progress__linear`.
5. `src/shared/components/chart/classes.ts`: `devos__chart__root`, `devos__chart__loading`, `devos__chart__legends__*`.
6. `src/shared/components/custom-popover/classes.ts`: `devos__popover__root`, `devos__popover__arrow`.
7. `src/shared/components/file-thumbnail/classes.ts`: `devos__file__thumbnail__*`.
8. `src/shared/components/iconify/classes.ts`: `devos__iconify__root`.
9. `src/shared/components/image/classes.ts`: `devos__image__root`, `devos__image__img`, `devos__image__overlay`, `devos__image__placeholder`, `devos__state__loaded`.
10. `src/shared/components/label/classes.ts`: `devos__label__root`, `devos__label__icon`.
11. `src/shared/components/nav-section/styles/classes.ts`: `devos__nav__section__*`, `devos__nav__item__*`, `devos__nav__ul`, `devos__nav__li`, `devos__nav__subheader`, `devos__state__*`.
12. `src/shared/components/number-input/classes.ts`: `devos__number__input__*`.
13. `src/shared/components/scrollbar/classes.ts`: `devos__scrollbar__root`.
14. `src/shared/components/snackbar/classes.ts`: `devos__snackbar__*` (exceção: `sonner` classes `[data-sonner-toast]` combinadas sem prefixo).
15. `src/shared/components/svg-color/classes.ts`: `devos__svg__color__root`.
16. `src/shared/components/upload/classes.ts`: `devos__upload__*`.

---

## 33. Análise Forense de `src/global.css` e `index.html`

- **`index.html` (89 linhas):**
  - Define `<meta name="viewport" content="width=device-width, initial-scale=1.0" />` e `<title>ASPPIBRA-DAO</title>`.
  - Contém bloco `<style>` inline (linhas 12–73) com:
    - `html, body { background-color: #0b0f19; color: #f9fafb; font-family: 'Public Sans', ...; overflow: hidden; }`
    - `#devos-initial-splash`: tela cheia `position: fixed; inset: 0; z-index: 999999; background: radial-gradient(circle at 50% 40%, #111827 0%, #0b0f19 75%);`
    - `.splash-ring`: spinner com `border-top-color: #00b8d9; border-right-color: #0c68e9;`
    - `.splash-title`: texto `'ASPPIBRA-DAO'` com `font-family: 'Orbitron', ...` e `background: linear-gradient(90deg, #ffffff, #00b8d9);`
  - **Diagnóstico (`E1`):** Em `src/main.tsx` (linhas 34–38), o `#devos-initial-splash` é removido com fade-out `opacity: '0'` após `250ms` da montagem do React. Porém, como `index.html` define `body { overflow: hidden; background-color: #0b0f19; }`, a transição para o `CssBaseline` do React (`background-color: var(--palette-background-default)` = `#E9EDF3` em Light Mode) produz um flash cromático perceptível.
- **`src/global.css` (84 linhas):**
  - Linhas 5–21: Reset `*, *::before, *::after { box-sizing: border-box; }` e `html, body, #root { height: 100%; margin: 0; padding: 0; }`.
  - Linhas 27–45: Blindagem desktop (`user-select: none`, `-webkit-user-drag: none`) e exceções para campos editáveis e `.allow-select`.
  - Linhas 51–83: Correção de `-webkit-autofill` separada por `[data-color-scheme='dark']` (`-webkit-text-fill-color: #EAECEF; box-shadow: 0 0 0px 1000px #1E2329 inset`) e `:root, [data-color-scheme='light']` (`-webkit-text-fill-color: #1E2329; box-shadow: 0 0 0px 1000px #F5F7FA inset`). **Nota Importante (`E1`):** Nas telas de login (`JwtSignInView`), quando o app está em `data-color-scheme="light"`, o card de login tem fundo escuro `grey.900` (`#0B0E11`), mas o autofill do navegador aplica a regra `[data-color-scheme='light']` (`box-shadow: 0 0 0px 1000px #F5F7FA inset` — fundo branco sobre input escuro!), comprovando o impacto real do problema **P1-01**.

---

## 34. Auditoria da Árvore de Provedores (`AppProviders` e `ThemeProvider`)

Ordem exata de encapsulamento em `src/main.tsx` → `src/app/app.tsx` → `src/app/providers/app-providers.tsx` (`E1`):
1. `<StrictMode>` (`src/main.tsx`, linha 26)
2. `<ErrorBoundary>` (`src/app/providers/error-boundary.tsx` — nota: caso dispare erro fatal antes do `ThemeProvider`, renderiza `ErrorView`, que usa componentes MUI `Container`, `Typography`, `Button`, `ServerErrorIllustration` fora do `ThemeProvider`, caindo no tema default do MUI!).
3. `<I18nProvider>` (`src/locales/index.ts`)
4. `<ThemeProvider>` (`src/theme/theme-provider.tsx`):
   - `<ThemeVarsProvider disableTransitionOnChange theme={theme}>`
   - `<CssBaseline />`
   - `<Rtl direction={settingsState.direction}>`
   - `<SettingsThemeBridge>`
5. `<MotionLazy>` (`LazyMotion strict features={domMax}`)
6. `<Snackbar />` (`Portal` + `SnackbarRoot` Sonner)
7. `<AppBootstrapProvider>` (gerencia estados `INITIALIZING` → `<SplashScreen />`, `TIMEOUT_WARNING`, `FATAL_ERROR`, `READY_LOCKED`, `READY_UNLOCKED`)
8. `<RouterProvider router={router} />` (com `<ProgressBar />` no `RootLayout`)

---

## 35. Auditoria de Edições Desktop (`Node` vs `Cockpit`)

| Característica Visual | Edição `DevOS Node` (`edition.node.ts`) | Edição `DevOS Cockpit` (`edition.cockpit.ts`) | Evidência |
| :--- | :--- | :--- | :---: |
| **Identificador Tauri** | `br.aspp.devos.node` (`tauri.node.conf.json`) | `br.aspp.devos.cockpit` (`tauri.cockpit.conf.json`) | `E1` |
| **Título da Janela** | `DevOS — Node Operator` | `DevOS — DAO Admin Master` | `E1` |
| **Theme System Base** | Compartilha 100% o mesmo `src/theme/` (Binance Gold & Carbon) | Compartilha 100% o mesmo `src/theme/` (Binance Gold & Carbon) | `E1` |
| **Layout Principal** | `DevOSLayout` (`productName: "DevOS Node"`) | `DevOSLayout` (`productName: "DevOS Cockpit"`) | `E1` |
| **Dashboard Raiz (`/`)** | `NodeDashboardPage` (12 widgets DePIN: `NodeIdentityHeader`, `TokenPriceCard`, `GenesisCertificateCard`, `NodeResourceMetrics`, `LedgerSummaryWidget`, `WalletPortfolioWidget`, `TerritorialRegistrySummary`, etc.) | `CockpitDashboardPage` (KPIs institucionais, gráficos ApexCharts Donut/Bar de tesouraria e governança territorial) | `E1` |
| **Diferenciação Visual por Edição** | Não há paleta distinta entre Node e Cockpit; a distinção ocorre exclusivamente pelo título `productName` na sidebar e pelos grupos de navegação (`VISÃO GERAL`, `USUÁRIO`, `INFRAESTRUTURA` no Node vs adição de `FINANCEIRO` e `OPERAÇÕES` no Cockpit). | Idem | `E1` |

---

## 36. Auditoria Detalhada dos Componentes de Navegação (`NavSection`)

O subsistema `src/shared/components/nav-section/` suporta três layouts (`vertical`, `mini`, `horizontal`), todos alimentados por `navSectionCssVars` (`src/shared/components/nav-section/styles/css-vars.ts`):
- **Destaques Positivos (`E1`):**
  - `src/shared/components/nav-section/vertical/nav-item.tsx` foi cuidadosamente customizado para a identidade **Binance Gold & Carbon**: o item ativo exibe borda esquerda `4px solid ${theme.vars.palette.primary.main}` (Light) / `primary.light` (Dark), borda perimetral `theme.vars.borders.institutionalStrong`, gradiente dourado translúcido e cápsula de ícone `32x32` com `theme.vars.gradients.carbonCapsule` e brilho dourado.
  - O comportamento de acordeão (`accordion = true` em `NavSectionVertical`) mantém apenas o grupo da rota ativa expandido, reduzindo a poluição visual na sidebar de `280px`.
- **Inconsistência entre `vertical/nav-item.tsx` e `mini/nav-item.tsx` (`E1`):**
  - Enquanto `vertical/nav-item.tsx` usa `theme.vars.*` e `varAlpha()`, `mini/nav-item.tsx` (usado quando o usuário recolhe a sidebar para `88px`!) usa `alpha(theme.palette.primary.main, 0.2)` na linha 160 e literal `rgba(240, 185, 11, 0.28)` na linha 167, além de não aplicar a cápsula de carbono `carbonCapsule` nem a borda `institutionalStrong` presentes no modo expandido.

---

## 37. Auditoria Detalhada de Formulários e Inputs (`hook-form` e `number-input`)

1. **`src/shared/components/hook-form/` (15 arquivos):**
   - `RHFTextField`, `RHFSelect`, `RHFAutocomplete`, `RHFCheckbox`, `RHFSwitch`, `RHFRadioGroup`, `RHFSlider`, `RHFRating`, `RHFCode`, `RHFNumberInput`, `RHFDatePicker` são wrappers finos sobre os componentes do `@mui/material` e `@mui/x-date-pickers`.
   - Como `src/theme/core/components/index.ts` **não define `styleOverrides` para `MuiTextField`, `MuiOutlinedInput`, `MuiInputLabel` ou `MuiSelect`**, todos os formulários do sistema (exceto onde estilizados manualmente via `sx`, como nas views de autenticação e `AccountGeneral`) utilizam a aparência padrão de fábrica do MUI v9.
2. **`src/shared/components/number-input/`:**
   - Conforme registrado no problema **P2-05**, `src/shared/components/number-input/styles.tsx` referencia três variáveis CSS órfãs (`var(--border-color)`, `var(--input-background)`, `var(--divider-vertical-color)`) que não são injetadas por nenhum arquivo do projeto, além de usar cores hex hardcoded (`#0d1117`) em `number-input.tsx`.

---

## 38. Auditoria Detalhada de Tabelas e Listagens de Dados

- **Componentes Base (`src/shared/components/table/`):**
  - `TableHeadCustom`, `TableNoData`, `TablePaginationCustom`, `TableSelectedAction`, `TableEmptyRows`, `TableSkeleton`.
  - **Achados Visuais (`E1`):**
    1. `TableSelectedAction` (linha 44 e 70) usa `bgcolor: 'primary.lighter'` (`#FEF6D8`) com texto `color: 'primary.main'` (`#F0B90B`), cujo contraste é de apenas **1.54:1** (ilegível!). Deveria usar `color: 'primary.darker'` (`#8A6100`, contraste **5.11:1**).
    2. Textos não traduzidos em inglês hardcoded nos componentes de tabela: `'Dense'` (`table-pagination-custom.tsx`, linha 35), `'selected'` (`table-selected-action.tsx`, linha 74), `'sorted descending'` / `'sorted ascending'` (`table-head-custom.tsx`, linha 97), e `'results found'` / `'Clear'` em `filters-result.tsx` (linhas 30 e 41), além de `'Cancel'` em `confirm-dialog.tsx` (linha 29).
- **Tabelas nos Módulos (`RealEstateSpreadsheetTable`, `FinancialTransactionsTable`, `IpfsFileList`):**
  - Estilizam cabeçalhos e linhas individualmente via `sx` com `theme.palette.mode === 'dark'` por falta de override global em `MuiTableHead` e `MuiTableCell`.

---

## 39. Auditoria Detalhada de Feedback, Modais, Drawers e Overlays

1. **`Snackbar` / Sonner (`src/shared/components/snackbar/styles.tsx`):**
   - `SnackbarRoot` estiliza os toasts com `backgroundColor: theme.palette.background.paper`, `borderRadius: 12`, `boxShadow: '0 8px 16px 0 rgba(0, 0, 0, 0.4)'` e ícones coloridos com `info.main`, `success.main`, `warning.main`, `error.main`.
   - **Desvio (`E1`):** Na linha 23, `loadingIconStyles` usa `background: theme.palette.grey?.[900] ?? '#111827'` (forçando fundo preto mesmo em Light Mode quando um toast está em estado loading) e usa `alpha(theme.palette.text.primary, ...)` estático em vez de `theme.vars.*`.
2. **`CustomPopover` (`src/shared/components/custom-popover/styles.tsx`):**
   - Renderiza uma seta (`Arrow`) com reflexos ciano (`alpha(palette.info.main, 0.08)`) e vermelho (`alpha(palette.error.main, 0.08)`) herdados do Minimal UI (`getArrowColor`), desconectados do efeito Liquid Glass e do Ouro Binance.
3. **`AccountDrawer` (`src/app/layouts/components/account-drawer.tsx`):**
   - Gaveta lateral direita (`width: 340`) que aplica `getLiquidGlassSx({ isDark, borderRadius: 0, omitRim: true })`, mas sobrescreve `backdropFilter: 'blur(20px)'` e declara 33 cores hexadecimais hardcoded.

---

## 40. Auditoria do Subsistema Documental (ABNT, PDF Viewer e Typst)

O DevOS Desktop possui uma arquitetura documental dupla (`E1`):
1. **Via Canônica de Produção (Typst Nativo Rust → Buffer PDF Binário → `PdfViewerLayout` + `PdfPageCanvas`):**
   - Os templates Typst em `src-tauri/templates/core/{branding.typ,typography.typ,page_abnt.typ,header_footer.typ,data_tags.typ}` definem uma paleta institucional específica para documentos jurídicos e contábeis impressos em papel branco A4:
     - `color_primary = rgb("#111827")`, `color_gold = rgb("#D4AF37")`, `color_emerald = rgb("#10B981")`, `color_sky = rgb("#0284C7")`.
   - O PDF gerado é validado por SHA-256 no cliente e renderizado em `<canvas>` HiDPI (`window.devicePixelRatio`) por `PdfPageCanvas.tsx` dentro do `PdfViewerLayout.tsx`.
   - **Estilização do `PdfViewerLayout.tsx` (`E1`):** Possui dois modos: `variant="dialog"` (que usa corretamente `bgcolor: 'background.paper'`, `color: 'text.primary'`, `borderColor: 'divider'` no `DialogTitle`) e `variant="default"` (que usa cores escuras fixas `#2b2e31` para o palco do leitor e `#323639` para a barra flutuante superior, com botão Exportar em `#10B981` e ícone em `#8ab4f8`).
2. **Via HTML/React de Pré-visualização ABNT (`src/shared/components/abnt-document/*` e `src/sections/cessao-de-posse/CessaoPosseContent.tsx`):**
   - Simula folhas A4 em HTML/CSS (`width: '210mm'`, `minHeight: '297mm'`, `bgcolor: '#FFFFFF'`, `color: '#000000'`, fonte `'Arial'`).
   - **Veredito Arquitetural:** As cores fixas de papel branco (`#FFFFFF`) e tinta preta/institucional (`#000000`, `#111827`, `#D4AF37`, `#0A3B18`) nos componentes `abnt-document/*` e `branding.typ` **não são bugs de tema**, pois representam o meio físico de impressão A4. Já a barra de ferramentas de UI do `PdfViewerLayout` (`variant="default"`) deve ser alinhada aos tokens de carbono e ouro/esmeralda do `themeConfig`.

---

## 41. Auditoria de Ilustrações SVG e Componentes 3D

1. **Ilustrações SVG (`src/shared/components/illustrations/*.tsx`):**
   - `ForbiddenIllustration`, `PageNotFoundIllustration`, `ServerErrorIllustration` e `UploadIllustration` injetam `--primary-light`, `--primary-main`, `--primary-dark` via `sx` lendo `theme.palette.primary.*`, adaptando automaticamente os elementos principais das ilustrações ao **Ouro Binance (`#F0B90B`)**!
   - Pequenos detalhes secundários mantêm cores fixas do SVG original (`#FFAB00`, `#FFD666`, `#FF4842`, `#1890FF`), e `BackgroundShape` (`background-shape.tsx`, linhas 12–13) possui fallback `var(--primary-main, #00e5ff)`.
2. **Componentes CSS 3D (`BlockchainCube` e `IpfsCube`):**
   - `BlockchainCube` suporta 4 variantes via classe CSS (`emerald`, `gold`, `teal`, `quartz`). Na `InfrastructurePage`, é instanciado com `themeVariant="gold"`, alinhando-se visualmente ao Ouro Binance.
   - `IpfsCube` possui apenas o tema verde esmeralda (`#10b981`) e injeta variáveis em `:root` (ver **P1-02**).

---

## 42. Auditoria de Responsividade e Geometria Desktop (1024x600 a 4K)

- **Limites Físicos da Janela Tauri (`src-tauri/tauri*.conf.json`):**
  - Janela mínima permitida: `1024 x 600` pixels.
  - Janela padrão após boot: `1200 x 680` pixels (`WindowBridge.DEFAULT_WINDOW_SIZE`).
- **Comportamento nos Breakpoints MUI (`xs: 0`, `sm: 600`, `md: 900`, `lg: 1200`, `xl: 1536`):**
  - Em `1200x680` (`lg`), o `DevOSLayout` exibe a sidebar vertical fixa (`280px` ou `88px` mini), deixando `920px` (ou `1112px` mini) para a área útil `<MainSection>`.
  - Se o usuário redimensionar a janela para entre `1024px` e `1199px` (abaixo de `lg: 1200px`), o `DevOSLayout` (`layoutQuery = 'lg'`) **oculta automaticamente a sidebar fixa e ativa o botão hambúrguer (`MenuButton`) com `NavMobile` (`Drawer`)**, garantindo que os grids de cards (`Grid size={{ xs: 12, md: 6, lg: 4 }}`) nunca sofram esmagamento horizontal!
  - **Ponto de Atenção em `680px` de Altura Vertical (`E1`):** Em telas `1366x768` (janela `1200x680`), o cabeçalho fixo consome `72px` (`--layout-header-desktop-height`), restando `608px` verticais. Componentes com alturas mínimas grandes (como `UploadArea` `minHeight: 280` ou cards com paddings generosos `p: 3`) beneficiam-se do modo compacto da sidebar (`88px`).

---

## 43. Segurança Visual, CSP e Compatibilidade Offline no Tauri

| Vetor de Segurança / Offline | Configuração Atual | Status de Conformidade | Observação Forense | Evidência |
| :--- | :--- | :--- | :--- | :---: |
| **Fontes Externas (Google Fonts CDN)** | `font-src 'self' data:` | **100% Seguro / Offline** | Nenhuma requisição externa a `fonts.googleapis.com`; usa `@fontsource` local (falta apenas empacotar `JetBrains Mono`). | `E1` |
| **Ícones Vetoriais (`@iconify/react`)** | `connect-src` bloqueia `api.iconify.design` | **99% Offline (2 falhas pontuais)** | `icon-sets.ts` registra os ícones localmente, exceto `solar: copy-bold-duotone` (typo com espaço) e `mdi:qrcode` (**P1-08**). | `E1` |
| **Imagens e Ilustrações (`public/`)** | `img-src 'self' data: blob:` | **100% Seguro / Offline** | Todas as ilustrações `.webp`, ícones `.svg`, `default-avatar.png` e `banner-falback.jpeg` são servidos localmente de `public/`. | `E1` |
| **Injeção de Estilos Emotion / MUI** | `style-src 'self' 'unsafe-inline'` | **Compatível** | Necessário para CSS-in-JS (Emotion/MUI) e CSS Variables dinâmicas. | `E1` |
| **Workers PDF.js (`pdf-engine.ts`)** | `worker-src 'self' blob:` | **100% Seguro / Offline** | O worker do `pdfjs-dist` roda localmente sem CDN externo. | `E1` |

---

## 44. Análise de Uso de `alpha()` vs `varAlpha()`

- **`varAlpha()` (`minimal-shared/utils` — 27 arquivos, 142 ocorrências):**
  - Constrói `rgba(var(--palette-primary-mainChannel) / 0.16)`, permitindo que a cor mude instantaneamente via CSS quando `data-color-scheme` alterna entre `light` e `dark`, sem reexecutar JavaScript.
- **`alpha()` (`@mui/material/styles` — 50 arquivos, 262 ocorrências):**
  - Exige uma string de cor hexadecimal ou `rgb(...)` resolvida em tempo de execução JavaScript (ex.: `alpha(theme.palette.primary.main, 0.16)`). Se receber uma variável CSS `var(--palette-primary-main)`, **lança erro em runtime no MUI** (`MUI: Unsupported 'var(--...)' color`).
  - Por isso, `src/shared/components/empty-content/empty-content.tsx` (linha 107) contém `const greyColor = (theme.vars?.palette ?? theme.palette).grey[500]` seguido de `alpha(greyColor, 0.04)` na linha 118 — **Risco Latente de Runtime (`E1`):** Em `EmptyContent`, se `theme.vars.palette.grey[500]` retornar `'var(--palette-grey-500)'` e `filled={true}` for passado (como ocorre em `TableNoData`!), `alpha('var(--palette-grey-500)', 0.04)` pode falhar ao tentar fazer parse da string CSS `var(--...)`! Deve usar `varAlpha(theme.vars.palette.grey['500Channel'], 0.04)`.

---

## 45. Análise de `theme.palette.mode` vs `theme.applyStyles('dark', ...)`

| Abordagem | Arquivos em `src/` | Ocorrências | Como Funciona | Veredito Arquitetural |
| :--- | :---: | :---: | :--- | :--- |
| `theme.applyStyles('dark', { ... })` | 8 | 21 | Gera seletor CSS `[data-color-scheme="dark"] & { ... }` estático na folha de estilo Emotion. Zero re-render React ao trocar de tema. | **Padrão Canônico Recomendado (MUI v9 CSS Variables)** |
| `theme.palette.mode === 'dark'` | 40 | 148 | Avalia booleano JS durante a renderização React. Exige que o componente re-renderize e que `theme.palette.mode` seja recriado. | **Legado em Transição (Substituir por `theme.vars.*` e `theme.applyStyles`)** |

---

## 46. Auditoria de Sombras (`shadows.ts` e `custom-shadows.ts`)

1. **`src/theme/core/shadows.ts`:**
   - Gera os 25 níveis padrão do MUI (`shadows[0]` a `shadows[24]`) usando 3 camadas de sombra (`0.2`, `0.14`, `0.12` de opacidade) baseadas em `grey['500Channel']` no Light Mode e `common.blackChannel` (`#0B0E11`) no Dark Mode.
2. **`src/theme/core/custom-shadows.ts`:**
   - Gera `z1`, `z4`, `z8`, `z12`, `z16`, `z20`, `z24`, `card`, `dialog`, `dropdown` e sombras coloridas semânticas (`primary`, `secondary`, `info`, `success`, `warning`, `error` com `varAlpha(colorChannel, 0.24)`).
   - **Nota:** No Dark Mode (`custom-shadows.ts`, linhas 46–56), `card`, `dropdown` e `dialog` recebem sombras mais densas (`0.48`, `0.36`, `0.64`) combinadas com o efeito `liquidGlass.boxShadow` aplicado globalmente em `MuiCard`.

---

## 47. Auditoria de Estados Interativos (`hover`, `active`, `focus`, `disabled`, `selected`)

- **Configuração Base (`src/theme/core/palette.ts`, linhas 99–118):**
  - `action.hover`: `varAlpha(grey['500Channel'], 0.08)` (`hoverOpacity: 0.08`)
  - `action.selected`: `varAlpha(grey['500Channel'], 0.16)` (`selectedOpacity: 0.16`)
  - `action.focus`: `varAlpha(grey['500Channel'], 0.24)` (`focusOpacity: 0.24`)
  - `action.disabled`: `varAlpha(grey['500Channel'], 0.8)` (`disabledOpacity: 0.48`)
  - `action.disabledBackground`: `varAlpha(grey['500Channel'], 0.24)`
  - `action.active`: `grey[600]` (Light) / `grey[500]` (Dark)
- **Consistência nos Componentes:**
  - `MuiButton` (`core/components/index.ts`, linhas 61–70) define hover institucional com `background: theme.vars.gradients.primaryHover` (`#FFE252` → `#FCD535`), elevação `translateY(-1px)` e sombra dourada expandida (`0 8px 20px 0 rgba(240, 185, 11, 0.38)`).
  - `NavItem` (`nav-section/vertical/nav-item.tsx`, linhas 155–165) define hover com micro-deslocamento `translateY(-1px) translateX(2px)` e gradiente especular.
  - **Lacuna:** Falta padronizar `:focus-visible` global com `theme.vars.borders.focus` (`#F0B90B` / `#FCD535`) para navegação por teclado.

---

## 48. Auditoria de Internacionalização Visual e RTL (`right-to-left.tsx`)

- **Suporte RTL (`src/theme/with-settings/right-to-left.tsx`):**
  - Sincroniza `document.dir = direction` e ativa `stylis-plugin-rtl` quando `direction === 'rtl'`.
  - Componentes como `NavItem`, `CustomPopover`, `ScrollProgress` e `AnimateBorder` possuem lógica explícita para `theme.direction === 'rtl'`.
- **Locale do MUI (`src/locales/index.ts`):**
  - O `ThemeProvider` aceita `localeComponents` (`createMuiTheme(..., localeComponents)`), mas `src/theme/theme-provider.tsx` não injeta `ptBR` do `@mui/material/locale` por padrão, razão pela qual componentes nativos como `TablePagination` exibem `"Rows per page:"` em inglês a menos que configurados manualmente, além dos textos hardcoded em inglês em `table/*`, `filters-result/*` e `confirm-dialog.tsx`.

---

## 49. Governança de Design Tokens para Futuras Evoluções

Para garantir que a arquitetura visual do **ASPPIBRA-DAO DevOS Desktop** permaneça coesa e escalável em produção, recomenda-se instituir as seguintes **5 Regras Canônicas de Governança Visual**:

1. **Proibição de Hexadecimais e `rgba()` Literais em Componentes de UI:** Todo valor cromático em `src/app/`, `src/modules/`, `src/sections/`, `src/pages/` e `src/shared/components/` (exceto `src/theme/theme-config.ts` e o domínio físico de impressão A4 `abnt-document/`) deve vir de `theme.vars.*` ou `varAlpha(theme.vars.palette.*Channel, opacity)`.
2. **Preferência Estrita por `theme.vars.*` + `theme.applyStyles('dark', ...)` sobre `theme.palette.mode === 'dark'`:** Condicionais de modo de cor devem ser resolvidas via seletores CSS (`[data-color-scheme="dark"]`) gerados por `theme.applyStyles('dark', ...)`, eliminando re-renders JavaScript e bugs de hidratação/sincronização.
3. **Preferência Estrita por `varAlpha()` sobre `alpha()`:** Em qualquer contexto onde `theme.vars` esteja presente, usar exclusivamente `varAlpha(channel, opacity)` de `minimal-shared/utils`, prevenindo crashes do `alpha()` do MUI ao encontrar strings `var(--*)`.
4. **Proibição de Seletores `:root` em Arquivos `.css` de Componentes:** Variáveis CSS locais de componentes 3D ou widgets (`blockchain-cube`, `ipfs-cube`, `chart`) devem ser estritamente escopadas na classe raiz do próprio componente.
5. **Registro Offline Obrigatório de Ícones e Fontes:** Nenhum ícone `<Iconify />` ou família tipográfica pode ser referenciado sem estar registrado em `src/shared/components/iconify/icon-sets.ts` ou empacotado via `@fontsource` em `src/main.tsx`.

---

## 50. Checklist Objetivo de Prontidão para Produção (Theme System Readiness)

| # | Critério de Prontidão Visual para Produção | Status Atual | Bloqueador Associado |
| :---: | :--- | :---: | :---: |
| 1 | Fonte única de verdade (`src/theme/theme-config.ts`) com identidade Binance Gold & Carbon | **CONCLUÍDO** | — |
| 2 | Suporte nativo a CSS Variables (`theme.vars.*`) e canais RGB (`*Channel`) no MUI v9 | **CONCLUÍDO** | — |
| 3 | Efeito Liquid Glass institucional centralizado e aplicado a `MuiCard` e `DevOSLayout` | **CONCLUÍDO (Requer refino CSS Vars)** | `P1-04` |
| 4 | Dashboards principais (`NodeDashboardPage` e `CockpitDashboardPage`) integrados a `theme.vars` | **CONCLUÍDO** | — |
| 5 | Controle visível de alternância Light/Dark na interface (`DevOSLayout` / `AuthCenteredLayout`) | **PENDENTE (BLOQUEADOR)** | `P0-01` |
| 6 | Boot nativo (`tauri.conf.json` + `index.html` + `ThreeSplashView`) sem FOUC/FOUT e alinhado à paleta oficial | **PENDENTE (BLOQUEADOR)** | `P0-02`, `P0-03`, `P1-06` |
| 7 | Conformidade 100% WCAG 2.2 AA de contraste em Light Mode e Dark Mode (`Label` soft, textos dourados/verdes) | **PENDENTE (BLOQUEADOR)** | `P0-04`, `P1-07`, `P2-05` |
| 8 | Escopo de tema correto nas telas de autenticação (`AuthCenteredLayout` e `Jwt*View`) | **PENDENTE** | `P1-01`, `P1-06` |
| 9 | Isolamento de variáveis CSS 3D (`ipfs-cube/styles.css` sem poluir `:root`) | **PENDENTE** | `P1-02` |
| 10 | Eliminação de colisão em `MuiCssBaseline` e expansão de overrides globais MUI (`Table`, `TextField`, `Dialog`) | **PENDENTE** | `P1-03`, `P2-06` |
| 11 | 100% dos ícones e fontes monoespaçadas disponíveis offline sob CSP do Tauri | **PENDENTE (2 ícones + 1 fonte)** | `P1-08`, `P2-03` |
| 12 | Respeito a `prefers-reduced-motion` em animações WebGL e CSS 3D contínuas | **PENDENTE** | `P2-04` |

---

## 51. Tabela Consolidada de Métricas Finais da Auditoria

| Indicador Auditado | Valor Verificado | Nível de Evidência |
| :--- | :---: | :---: |
| **Total de arquivos próprios do repositório** (excluindo `node_modules`, `dist-*`, `target`, `.git`, `gen`) | **783** | `E1` |
| **Total de arquivos em `src/`** | **490** | `E1` |
| **Total de arquivos em `src/theme/`** | **25** (100% inspecionados linha a linha) | `E1` |
| **Total de arquivos potencialmente relacionados à apresentação visual** | **416** | `E1` |
| **Total de arquivos efetivamente inspecionados nesta auditoria** | **423** | `E1` |
| **Arquivos utilizando `sx=` / Total de ocorrências `sx=`** | **173 arquivos / 1.981 ocorrências** | `E1` |
| **Arquivos utilizando `styled()` / Total de ocorrências `styled()`** | **39 arquivos / 109 ocorrências** | `E1` |
| **Arquivos utilizando `theme.vars.*` / Total de ocorrências** | **39 arquivos / 314 ocorrências** | `E1` |
| **Arquivos utilizando `theme.palette.*` / Total de ocorrências** | **91 arquivos / 610 ocorrências** | `E1` |
| **Arquivos acoplados a `theme.palette.mode` / Total de ocorrências** | **40 arquivos / 148 ocorrências** | `E1` |
| **Arquivos com cores hexadecimais (`#...`) fora de `src/theme/`** | **61 arquivos / 592 ocorrências** | `E1` |
| **Problemas priorizados identificados (`P0` / `P1` / `P2` / `P3`)** | **22 problemas** (`4 P0`, `8 P1`, `6 P2`, `4 P3`) | `E1` |
| **Mutações em código-fonte ou histórico Git durante a auditoria** | **0 (Zero)** | `E1` |

---

## 52. Veredito Final de Prontidão para Produção

### **VEREDITO: PARCIALMENTE PRONTO — APTO PARA PRODUÇÃO APÓS RESOLUÇÃO DOS 4 BLOQUEADORES P0 E 8 DESVIOS P1**

**Fundamentação Técnica:**
1. **O que já está pronto e em nível de excelência:** A fundação arquitetural construída na Fase 1 (`src/theme/theme-config.ts`, `src/theme/core/palette.ts`, `src/theme/create-theme.ts`, `DevOSLayout`, `NodeDashboardPage`, `CockpitDashboardPage`, `Ledger`, `Wallets` e `RealEstate`) é moderna, bem tipada, baseada em **MUI v9 com CSS Variables nativas** e expressa com precisão a identidade **Binance Gold & Carbon + Liquid Glass**.
2. **O que impede a aprovação imediata sem correções:**
   - O usuário final **não possui botão na UI para alternar entre Light Mode e Dark Mode** (`SettingsButton` retorna `null` — **P0-01**);
   - O boot nativo Tauri + `index.html` + `ThreeSplashView` inicia em **modo escuro legado Navy/Cyan (`#0b0f19` / `#00b8d9`)** com FOUT na fonte `Orbitron`, colidindo com o **Light Mode Binance Gold (`#E9EDF3` / `#F0B90B`)** do aplicativo React (**P0-02**, **P0-03**);
   - O componente `<Label variant="soft">` é ilegível no Light Mode (**~1.45:1** de contraste — **P0-04**), e há colisões de escopo em `:root` (`ipfs-cube/styles.css` — **P1-02**) e nas telas de autenticação (`grey.900` forçado sob `data-color-scheme="light"` — **P1-01**).
3. **Próximo Passo Recomendado:** Aprovar o **Roadmap Técnico (Etapas A a G)** detalhado na Seção 30 e autorizar a execução da **Etapa A + Etapa B** para sanear os bloqueadores `P0` e `P1` de forma cirúrgica e verificada por testes.

