# Registro Oficial de Fontes Locais Versionadas — ASPPIBRA-DAO DevOS Desktop

Este diretório contém as fontes tipográficas físicas empacotadas e versionadas localmente para operação **100% offline** do **ASPPIBRA-DAO DevOS Desktop** (WebView Tauri / WebKitGTK / WebView2 e motor documental Typst), garantindo reprodutibilidade determinística de build em qualquer sistema operacional ou pipeline de CI/CD sem depender de CDNs externos ou diretórios do sistema (`/usr/share/fonts`).

---

## 1. Inventário de Arquivos e Hashes de Integridade (SHA-256)

| Arquivo | Família Tipográfica (`font-family`) | Peso / Estilo | Origem Controlada | Licença | SHA-256 |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `orbitron-latin-800-normal.woff2` | `Orbitron` | `800` (Normal) | `@fontsource/orbitron` (v5.2.5) | SIL Open Font License 1.1 (OFL-1.1) | `e2591ec1ac280053b8dc647b0a7d074578a2769a96ff454fb28e4c63257436cc` |
| `LiberationMono-Regular.ttf` | `Liberation Mono` | `400` (Normal) | Liberation Fonts (v2.1.5) | SIL Open Font License 1.1 (OFL-1.1) | `d18235f1e874771f4eaec3ddd6ddb4db849d334bdc6930c5c2185d9344834e62` |
| `LiberationMono-Bold.ttf` | `Liberation Mono` | `700` (Bold) | Liberation Fonts (v2.1.5) | SIL Open Font License 1.1 (OFL-1.1) | `50464e64aaadea741fb9516748aee296d570439406be11d63df22294e77ba867` |

---

## 2. Alinhamento Arquitetural e Governança

1. **Splash Inicial e Títulos Display (`Orbitron`):**
   - Pré-carregada em `index.html` via `<link rel="preload" href="/fonts/orbitron-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin />` com `font-display: optional` e coordenada por `ensureSplashFontReady(150)` em `src/shared/components/settings/index.ts` para eliminar FOUT/FOUC.
2. **Tipografia Monoespaçada Institucional (`Liberation Mono`):**
   - Declarada via `@font-face` local em `index.html` (`weights: 400, 700`) e registrada em `src/theme/theme-config.ts` (`themeConfig.fontFamily.monospace` e `themeConfig.typography.fontFamilies.monospace`).
   - Alinhada diretamente com o motor de compilação documental Typst (`src-tauri/templates/core/typography.typ`) para exibição de hashes SHA-256, CIDs IPFS, chaves criptográficas e logs de telemetria.
3. **Conformidade CSP (`script-src 'self'` / `font-src 'self' data:`):**
   - Todas as fontes são servidas exclusivamente da origem local da aplicação.
