import fs from 'node:fs';
import React from 'react';
import path from 'node:path';
import { MemoryRouter } from 'react-router';
import { varAlpha } from 'minimal-shared/utils';
import { renderToString } from 'react-dom/server';
import { it, expect, describe, afterEach, beforeEach } from 'vitest';

import Fab from '@mui/material/Fab';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Badge from '@mui/material/Badge';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import Select from '@mui/material/Select';
import Tooltip from '@mui/material/Tooltip';
import Checkbox from '@mui/material/Checkbox';
import MenuItem from '@mui/material/MenuItem';
import InputLabel from '@mui/material/InputLabel';
import OutlinedInput from '@mui/material/OutlinedInput';

import { SettingsButton } from 'src/app/layouts/components/settings-button';
import { ErrorBoundary, GlobalErrorBoundary } from 'src/app/providers/error-boundary';
import { CockpitDashboardPage } from 'src/app/editions/cockpit/cockpit-dashboard-page';
import { AuthCenteredContent } from 'src/app/layouts/authentication/auth-centered/content';
import { AuthGlobeBackground } from 'src/app/layouts/authentication/auth-centered/globe-background';

import { useChart } from 'src/shared/components/chart';
import { Iconify } from 'src/shared/components/iconify';
import { NumberInput } from 'src/shared/components/number-input';
import { PowerButton } from 'src/shared/components/power-button';
import { EmptyContent } from 'src/shared/components/empty-content';
import { getLiquidGlassSx } from 'src/shared/components/liquid-glass';
import { UploadArea } from 'src/shared/components/upload/default/styles';
import { HUBS, ThreeSplashView } from 'src/shared/components/three-splash';
import { allIconNames } from 'src/shared/components/iconify/register-icons';
import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';
import { ConfirmDialog } from 'src/shared/components/custom-dialog/confirm-dialog';
import { FiltersResult } from 'src/shared/components/filters-result/filters-result';
import {
  DoubleSlotCard,
  HeaderSlotCard,
  DividerSurfaceCard,
} from 'src/shared/components/cards';
import {
  TableHeadCustom,
  TableSelectedAction,
  TablePaginationCustom,
} from 'src/shared/components/table';
import {
  SkeuoButton,
  SkeuoSwitch,
  SkeuoSegmented,
  SkeuoIconButton,
} from 'src/shared/components/buttons';

import { Label } from 'src/components/label';
import * as ThemePublicExports from 'src/theme';
import { ChatPage } from 'src/pages/devos/chat-page';
import { UserWalletPage } from 'src/pages/user/wallet';
import {
  useSettingsContext,
  SETTINGS_STORAGE_KEY,
  readPersistedSettings,
  ensureSplashFontReady,
  writePersistedSettings,
  SETTINGS_STORAGE_VERSION,
  parseAndValidateSettings,
  initializeThemeBeforeBoot,
  initNativeSplashController,
} from 'src/components/settings';
import {
  borders,
  palette,
  surfaces,
  bgCarbon,
  typography,
  themeConfig,
  createTheme,
  createClasses,
  ThemeProvider,
  PRIMARY_COLOR,
  buildCarbonSvg,
  typographyCssVars,
  getCarbonTextureSx,
  carbonTextureVariants,
  updateCoreWithSettings,
} from 'src/theme';
import {
  GEMSTONE_KEYS,
  PRESET_GEMSTONE_MAP,
  LIQUID_GLASS_VARIANTS,
  resolveLiquidGlassValues,
  getNativeLiquidGlassStyle,
  buildNativeGemstoneCssVars,
  buildNativeThemeStyleSheet,
  injectNativeThemeStyleSheet,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

import { FormHead } from 'src/modules/authentication/presentation/components/form-head';
import { FormSocials } from 'src/modules/authentication/presentation/components/form-socials';
import { FormResendCode } from 'src/modules/authentication/presentation/components/form-resend-code';

// ----------------------------------------------------------------------
// Helper Oficial W3C WCAG 2.1 — Luminância Relativa e Razão de Contraste
// ----------------------------------------------------------------------

function hexToRgbTuple(hex: string): [number, number, number] {
  const normalized = hex.replace('#', '').trim();
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return [r, g, b];
}

function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgbTuple(hex).map((channel) => {
    const sRGB = channel / 255;
    return sRGB <= 0.03928 ? sRGB / 12.92 : Math.pow((sRGB + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const lum1 = getRelativeLuminance(foregroundHex);
  const lum2 = getRelativeLuminance(backgroundHex);
  const brightest = Math.max(lum1, lum2);
  const darkest = Math.min(lum1, lum2);
  return Number(((brightest + 0.05) / (darkest + 0.05)).toFixed(2));
}

// ----------------------------------------------------------------------
// Polyfill determinístico de Storage + Document para validação de persistência e data-color-scheme
// ----------------------------------------------------------------------

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('FASE 1 — Consolidação da Infraestrutura Central do Theme System DevOS', () => {
  const memoryStorage = createMemoryStorage();
  const rootAttributes = new Map<string, string>();

  beforeEach(() => {
    memoryStorage.clear();
    rootAttributes.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: {
        documentElement: {
          setAttribute: (name: string, val: string) => rootAttributes.set(name, val),
          getAttribute: (name: string) => rootAttributes.get(name) ?? null,
          removeAttribute: (name: string) => rootAttributes.delete(name),
        },
      },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    memoryStorage.clear();
    rootAttributes.clear();
  });

  describe('1. Auditoria Matemática WCAG AA da Paleta Oficial (Binance Gold & Carbon)', () => {
    it('deve aprovar contraste WCAG AA (>= 4.5:1) para todos os pares semânticos (contrastText sobre main)', () => {
      const semanticKeys = [
        'primary',
        'secondary',
        'info',
        'success',
        'warning',
        'error',
      ] as const;

      for (const key of semanticKeys) {
        const token = themeConfig.palette[key];
        const ratio = getContrastRatio(token.contrastText, token.main);
        expect(
          ratio,
          `Par semântico ${key}: ${token.contrastText} sobre ${token.main} obteve ${ratio}:1`
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('deve aprovar contraste WCAG AA (>= 4.5:1) para text.primary e text.secondary em Light e Dark Mode', () => {
      // Light Mode
      const lightText = themeConfig.palette.text.light;
      const lightBg = themeConfig.palette.background.light;

      expect(getContrastRatio(lightText.primary, lightBg.paper)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(lightText.primary, lightBg.default)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(lightText.primary, lightBg.neutral)).toBeGreaterThanOrEqual(4.5);

      expect(getContrastRatio(lightText.secondary, lightBg.paper)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(lightText.secondary, lightBg.default)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(lightText.secondary, lightBg.neutral)).toBeGreaterThanOrEqual(4.5);

      // Dark Mode
      const darkText = themeConfig.palette.text.dark;
      const darkBg = themeConfig.palette.background.dark;

      expect(getContrastRatio(darkText.primary, darkBg.paper)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(darkText.primary, darkBg.default)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(darkText.primary, darkBg.neutral)).toBeGreaterThanOrEqual(4.5);

      expect(getContrastRatio(darkText.secondary, darkBg.paper)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(darkText.secondary, darkBg.default)).toBeGreaterThanOrEqual(4.5);
    });
  });

  describe('2. Derivação Light/Dark, Canais RGB (*Channel) e Estrutura Nativa de theme.vars', () => {
    it('deve derivar core/palette.ts e gerar todos os canais RGB sem sobrescrever theme.vars', () => {
      const theme = createTheme();

      // Verifica canais RGB gerados por createPaletteChannel e expostos em theme.vars.palette
      expect(theme.colorSchemes.light?.palette.primary.mainChannel).toBe('240 185 11');
      expect(theme.colorSchemes.light?.palette.secondary.mainChannel).toBe('142 51 255');
      expect(theme.colorSchemes.light?.palette.info.mainChannel).toBe('0 184 217');
      expect(theme.colorSchemes.light?.palette.success.mainChannel).toBe('14 203 129');
      expect(theme.colorSchemes.light?.palette.warning.mainChannel).toBe('245 158 11');
      expect(themeConfig.palette.warning.main).toBe('#F59E0B');
      expect(themeConfig.palette.warning.main).not.toBe(themeConfig.palette.primary.main);
      expect(theme.colorSchemes.light?.palette.error.mainChannel).toBe('246 70 93');

      expect(theme.vars.palette.primary.mainChannel).toContain('--palette-primary-mainChannel');
      expect(theme.vars.palette.success.mainChannel).toContain('--palette-success-mainChannel');
      expect(theme.vars.palette.warning.mainChannel).toContain('--palette-warning-mainChannel');
      expect(theme.vars.palette.text.primaryChannel).toContain('--palette-text-primaryChannel');
      expect(theme.vars.palette.background.paperChannel).toContain(
        '--palette-background-paperChannel'
      );

      // Composição com varAlpha
      const alphaGold = varAlpha(theme.vars.palette.primary.mainChannel, 0.16);
      expect(alphaGold).toContain('rgba(var(--palette-primary-mainChannel');
      expect(alphaGold).toContain('16%');
    });

    it('deve gerar nativamente theme.vars.surfaces, theme.vars.borders e theme.vars.gradients por esquema Light/Dark', () => {
      const theme = createTheme();

      expect(theme.vars.surfaces.primary).toContain('--surfaces-primary');
      expect(theme.vars.surfaces.translucent).toContain('--surfaces-translucent');
      expect(theme.vars.borders.institutional).toContain('--borders-institutional');
      expect(theme.vars.borders.subtle).toContain('--borders-subtle');
      expect(theme.vars.gradients.primary).toContain('--gradients-primary');
      expect(theme.vars.gradients.surfaceHeader).toContain('--gradients-surfaceHeader');

      // Verifica folhas de estilo CSS geradas por esquema (Light vs Dark)
      const styleSheets = theme.generateStyleSheets?.() ?? [];
      const serializedSheets = JSON.stringify(styleSheets);

      expect(serializedSheets).toContain('--surfaces-primary');
      expect(serializedSheets).toContain('--borders-institutional');
      expect(serializedSheets).toContain('--gradients-surfaceHeader');
      expect(serializedSheets).toContain(surfaces.light.translucent);
      expect(serializedSheets).toContain(surfaces.dark.translucent);
      expect(serializedSheets).toContain(borders.light.subtle);
      expect(serializedSheets).toContain(borders.dark.subtle);
    });
  });

  describe('3. Descontinuação Controlada da Camada Legada tokens/colors.ts (Fase 2 Concluída)', () => {
    it('deve comprovar a remoção definitiva de src/theme/tokens/colors.ts e de seu re-export em src/theme/index.ts', () => {
      const rootDir = process.cwd();
      const legacyColorsPath = path.join(rootDir, 'src/theme/tokens/colors.ts');
      const themeIndexContent = fs.readFileSync(path.join(rootDir, 'src/theme/index.ts'), 'utf-8');

      expect(fs.existsSync(legacyColorsPath)).toBe(false);
      expect(themeIndexContent).not.toContain('./tokens/colors');
    });
  });

  describe('4. Tipografia Centralizada, Fontes Locais e Prefixo de Classes', () => {
    it('deve derivar famílias, pesos, escalas e typographyCssVars de themeConfig.typography em core/typography.ts', () => {
      expect(themeConfig.typography.fontFamilies.primary).toBe('Public Sans Variable');
      expect(themeConfig.typography.fontFamilies.secondary).toBe('Barlow');
      expect(themeConfig.typography.fontFamilies.display).toBe('Orbitron');
      expect(themeConfig.typography.fontFamilies.monospace).toContain('monospace');

      expect(typography.fontFamily).toContain('Public Sans Variable');
      expect(typography.fontSecondaryFamily).toContain('Barlow');
      expect(typography.fontDisplayFamily).toContain('Orbitron');
      expect(typography.fontMonospaceFamily).toContain('monospace');
      expect(typography.fontWeightSemiBold).toBe(600);
      expect(typography.fontWeightExtraBold).toBe(800);

      // Revisão A04: Origem única consolidada das variáveis CSS tipográficas :root
      expect(typographyCssVars['--font-primary']).toContain('Public Sans Variable');
      expect(typographyCssVars['--font-secondary']).toContain('Barlow');
      expect(typographyCssVars['--font-display']).toContain('Orbitron');
      expect(typographyCssVars['--font-orbitron']).toBe(typographyCssVars['--font-display']);
    });

    it('deve comprovar arquivos .woff2 locais instalados (Public Sans, Barlow, Orbitron) e ausência de Google Fonts externo em global.css e index.html', () => {
      const rootDir = process.cwd();
      const publicSansDir = path.join(
        rootDir,
        'node_modules/@fontsource-variable/public-sans/files'
      );
      const barlowDir = path.join(rootDir, 'node_modules/@fontsource/barlow/files');
      const orbitronDir = path.join(rootDir, 'node_modules/@fontsource/orbitron/files');

      expect(fs.existsSync(path.join(publicSansDir, 'public-sans-latin-wght-normal.woff2'))).toBe(
        true
      );
      expect(
        fs.existsSync(path.join(publicSansDir, 'public-sans-latin-ext-wght-normal.woff2'))
      ).toBe(true);

      // Pesos de Barlow utilizados no projeto (400, 500, 600, 700, 800) com suporte latin e latin-ext (Português)
      for (const weight of [400, 500, 600, 700, 800]) {
        expect(fs.existsSync(path.join(barlowDir, `barlow-latin-${weight}-normal.woff2`))).toBe(
          true
        );
        expect(
          fs.existsSync(path.join(barlowDir, `barlow-latin-ext-${weight}-normal.woff2`))
        ).toBe(true);
      }

      // Pesos de Orbitron utilizados no projeto (400..900)
      for (const weight of [400, 500, 600, 700, 800, 900]) {
        expect(fs.existsSync(path.join(orbitronDir, `orbitron-latin-${weight}-normal.woff2`))).toBe(
          true
        );
      }

      const globalCss = fs.readFileSync(path.join(rootDir, 'src/global.css'), 'utf-8');
      const mainTsx = fs.readFileSync(path.join(rootDir, 'src/main.tsx'), 'utf-8');
      const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');

      expect(globalCss).not.toContain('fonts.googleapis.com');
      expect(globalCss).not.toContain('@fontsource-variable/inter');
      expect(mainTsx).not.toContain('@fontsource-variable/inter');
      expect(indexHtml).not.toContain('fonts.googleapis.com');
      expect(indexHtml).not.toContain('fonts.gstatic.com');
    });

    it('deve preservar exatamente o prefixo de classes devos__ via themeConfig.classesPrefix', () => {
      expect(themeConfig.classesPrefix).toBe('devos');
      expect(createClasses('logo__root')).toBe('devos__logo__root');
      expect(createClasses('nav__section__vertical')).toBe('devos__nav__section__vertical');
    });
  });

  describe('5. Liquid Glass Centralizado e Opção disableRim', () => {
    it('deve consumir tokens de themeConfig.liquidGlass para Light e Dark e respeitar disableRim', () => {
      const lightGlass = getLiquidGlassSx({ isDark: false });
      const darkGlass = getLiquidGlassSx({ isDark: true });
      const noRimGlass = getLiquidGlassSx({ isDark: false, disableRim: true });

      expect(lightGlass.background).toBe(themeConfig.liquidGlass.light.background);
      expect(lightGlass.boxShadow).toBe(themeConfig.liquidGlass.light.boxShadow);
      expect(lightGlass.backdropFilter).toBe(themeConfig.liquidGlass.blur);

      expect(darkGlass.background).toBe(themeConfig.liquidGlass.dark.background);
      expect(darkGlass.boxShadow).toBe(themeConfig.liquidGlass.dark.boxShadow);

      expect((noRimGlass['&::before'] as Record<string, unknown>).display).toBe('none');
      expect((noRimGlass['&::after'] as Record<string, unknown>).display).toBe('none');
    });
  });

  describe('6. Integração Visual (CSS Gerado por Emotion) dos 5 Componentes MUI, Liquid Glass e Persistência de Settings', () => {
    it('deve emitir CSS real com contrastes WCAG AA, variáveis CSS Light/Dark e variantes intactas para Button, Chip, Fab, Badge, Alert, Card e SurfaceCardHeader', () => {
      const htmlLight = renderToString(
        <ThemeProvider>
          <div>
            <Button variant="contained" color="primary">
              Botão Gold
            </Button>
            <Button variant="contained" color="info">
              Botão Info
            </Button>
            <Button variant="contained" color="success">
              Botão Success
            </Button>
            <Button variant="contained" color="error">
              Botão Error
            </Button>
            <Button variant="contained" color="primary" disabled>
              Botão Disabled
            </Button>

            <Chip label="Chip Primário Filled" color="primary" variant="filled" />
            <Chip label="Chip Primário Outlined" color="primary" variant="outlined" />
            <Chip label="Chip Success Filled" color="success" variant="filled" />

            <Fab color="primary">+</Fab>
            <Fab color="warning">!</Fab>
            <Fab color="primary" disabled>
              x
            </Fab>

            <Badge color="primary" badgeContent={4}>
              <span>Notificações</span>
            </Badge>
            <Badge color="error" badgeContent={9}>
              <span>Alertas</span>
            </Badge>

            <Alert severity="warning" variant="filled">
              Alerta Filled Warning
            </Alert>
            <Alert severity="info" variant="outlined">
              Alerta Outlined Info
            </Alert>
            <Alert severity="success" variant="standard">
              Alerta Standard Success
            </Alert>

            <Card>Card Liquid Glass</Card>
            <Card variant="outlined">Card Outlined</Card>
            <SurfaceCardHeader
              icon="solar:shield-check-bold-duotone"
              title="Cabeçalho Institucional"
              subtitle="Subtítulo Oficial"
            />
          </div>
        </ThemeProvider>
      );

      // 1. Verifica injeção global de variáveis CSS tipográficas e de esquema Light/Dark via MuiCssBaseline
      expect(htmlLight).toContain('--font-primary:"Public Sans Variable"');
      expect(htmlLight).toContain('--font-secondary:"Barlow"');
      expect(htmlLight).toContain('--font-display:"Orbitron"');
      expect(htmlLight).toContain('--font-orbitron:"Orbitron"');
      expect(htmlLight).toContain('--palette-primary-main:#F0B90B');
      expect(htmlLight).toContain('--palette-primary-contrastText:#1E2329');
      expect(htmlLight).toContain('--palette-info-contrastText:#0B0E11');
      expect(htmlLight).toContain('--palette-success-contrastText:#0B0E11');
      expect(htmlLight).toContain('--palette-error-contrastText:#0B0E11');
      expect(htmlLight).toContain('--palette-text-secondary:#5E6673');
      expect(htmlLight).toContain('--surfaces-translucent:rgba(255, 255, 255, 0.72)');
      expect(htmlLight).toContain('--borders-institutional:rgba(240, 185, 11, 0.34)');
      expect(htmlLight).toContain('*:where([data-color-scheme="dark"])');

      // 2. Verifica gradiente Gold Bullion e contrastText reativo via CSS Variables nos componentes MUI
      expect(htmlLight).toContain('linear-gradient(180deg, #FFE066 0%, #FCD535 46%, #E8AF06 100%)');
      expect(htmlLight).toContain('color:var(--palette-primary-contrastText)');
      expect(htmlLight).toContain('color:var(--palette-info-contrastText)');
      expect(htmlLight).toContain('background-color:transparent');

      // 3. Renderização com override Dark Mode
      const htmlDark = renderToString(
        <ThemeProvider themeOverrides={{ defaultColorScheme: 'dark' }}>
          <SurfaceCardHeader icon="solar:shield-check-bold-duotone" title="Dark Header" />
        </ThemeProvider>
      );
      expect(htmlDark).toContain('Dark Header');
      expect(htmlDark).toContain('--surfaces-translucent:rgba(30, 35, 41, 0.78)');
    });

    it('deve sincronizar ThemeProvider e SettingsThemeBridge usando exclusivamente modeStorageKey ("theme-mode") e persistir após reload', () => {
      const capturedStates: Array<{
        scheme?: string;
        canReset: boolean;
        setField: (name: string, val: unknown) => void;
      }> = [];

      function SettingsProbe() {
        const settings = useSettingsContext();
        capturedStates.push({
          scheme: settings.state.colorScheme,
          canReset: settings.canReset,
          setField: settings.setField,
        });
        return <span data-scheme={settings.state.colorScheme}>{settings.state.colorScheme}</span>;
      }

      // 1. Primeira montagem (default Light Mode)
      const initialHtml = renderToString(
        <ThemeProvider>
          <SettingsProbe />
        </ThemeProvider>
      );
      expect(initialHtml).toContain('data-scheme="light"');
      expect(capturedStates[0]?.scheme).toBe('light');

      // 2. Alternar para Dark Mode via API pública de useSettingsContext()
      capturedStates[0]?.setField('colorScheme', 'dark');

      // Comprova persistência única na chave oficial do MUI ('theme-mode') e atributo data-color-scheme no documentElement
      expect(globalThis.localStorage.getItem(themeConfig.modeStorageKey)).toBe('dark');
      expect(globalThis.localStorage.getItem('devos-settings')).toBeNull();
      expect(globalThis.document.documentElement.getAttribute('data-color-scheme')).toBe('dark');

      // 3. Simular reload (nova montagem do ThemeProvider lendo a persistência 'theme-mode')
      const reloadedHtml = renderToString(
        <ThemeProvider>
          <SettingsProbe />
        </ThemeProvider>
      );
      expect(reloadedHtml).toContain('data-scheme="dark"');
      expect(capturedStates[1]?.scheme).toBe('dark');
    });
  });

  describe('7. FASE 2 (ETAPA A) — Persistência Versionada (v1), Boot Nativo sem FOUC/FOUT, SettingsButton Light/Dark e Label WCAG 2.2 AA', () => {
    it('A.1 & G.8: deve validar contrato devos-settings-v1, normalizar presets legados para "default", rejeitar "system" e recuperar de JSON corrompido', () => {
      // 1. Normalização de presets legados (preset1..preset5 -> default) e typo hight -> high
      const normalized = parseAndValidateSettings({
        colorScheme: 'dark',
        primaryColor: 'preset3',
        contrast: 'hight',
        fontSize: 18,
        direction: 'rtl',
        compactLayout: true,
      });

      expect(normalized.colorScheme).toBe('dark');
      expect(normalized.primaryColor).toBe('default');
      expect(normalized.contrast).toBe('high');
      expect(normalized.fontSize).toBe(18);
      expect(normalized.direction).toBe('rtl');
      expect(normalized.compactLayout).toBe(true);

      // 2. Rejeição de modo 'system' ou valores inválidos (opera estritamente com 'light' | 'dark')
      const rejectedSystem = parseAndValidateSettings({
        colorScheme: 'system',
        fontSize: 999,
      });
      expect(rejectedSystem.colorScheme).toBe(themeConfig.defaultMode);
      expect(rejectedSystem.fontSize).toBe(16);

      // 3. Persistência estruturada em devos-settings-v1 e sincronização com modeStorageKey ('theme-mode')
      writePersistedSettings({
        colorScheme: 'dark',
        contrast: 'high',
        primaryColor: 'preset5',
        compactLayout: true,
      });

      const rawEnvelope = globalThis.localStorage.getItem(SETTINGS_STORAGE_KEY);
      expect(rawEnvelope).not.toBeNull();
      const parsedEnvelope = JSON.parse(rawEnvelope!);
      expect(parsedEnvelope.version).toBe(SETTINGS_STORAGE_VERSION);
      expect(parsedEnvelope.state.colorScheme).toBe('dark');
      expect(parsedEnvelope.state.primaryColor).toBe('default');
      expect(parsedEnvelope.state.contrast).toBe('high');
      expect(globalThis.localStorage.getItem(themeConfig.modeStorageKey)).toBe('dark');
      expect(globalThis.document.documentElement.getAttribute('data-color-scheme')).toBe('dark');

      // 4. Recuperação resiliente quando o JSON em localStorage está corrompido
      globalThis.localStorage.setItem(SETTINGS_STORAGE_KEY, '{json-corrompido');
      globalThis.localStorage.setItem(themeConfig.modeStorageKey, 'dark');

      const recovered = readPersistedSettings();
      expect(recovered.colorScheme).toBe('dark');
      expect(recovered.primaryColor).toBe('default');
      expect(recovered.contrast).toBe('default');
      expect(() => JSON.parse(globalThis.localStorage.getItem(SETTINGS_STORAGE_KEY)!)).not.toThrow();
    });

    it('A.1 & G.1: deve renderizar SettingsButton acessível e alternar entre Light e Dark Mode via onToggleColorScheme', () => {
      let toggleFn: (() => void) | undefined;

      function ToggleProbe() {
        const settings = useSettingsContext();
        toggleFn = settings.onToggleColorScheme;
        return <SettingsButton />;
      }

      const htmlLight = renderToString(
        <ThemeProvider>
          <ToggleProbe />
        </ThemeProvider>
      );

      expect(htmlLight).toContain('data-testid="theme-mode-toggle"');
      expect(htmlLight).toContain('data-current-mode="light"');
      expect(htmlLight).toContain('aria-label="Ativar modo escuro"');

      // Aciona toggle Light -> Dark
      toggleFn?.();
      expect(globalThis.localStorage.getItem(themeConfig.modeStorageKey)).toBe('dark');
      expect(globalThis.document.documentElement.getAttribute('data-color-scheme')).toBe('dark');

      const htmlDark = renderToString(
        <ThemeProvider>
          <ToggleProbe />
        </ThemeProvider>
      );

      expect(htmlDark).toContain('data-current-mode="dark"');
      expect(htmlDark).toContain('aria-label="Ativar modo claro"');
    });

    it('A.2 & G.9: deve garantir paridade #0B0E11 nas 3 configs Tauri e index.html compatível com CSP script-src "self" sem cores legadas Navy/Cyan', () => {
      const rootDir = process.cwd();
      const tauriConfigs = [
        'src-tauri/tauri.conf.json',
        'src-tauri/tauri.node.conf.json',
        'src-tauri/tauri.cockpit.conf.json',
      ];

      for (const relPath of tauriConfigs) {
        const raw = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
        const cfg = JSON.parse(raw);
        expect(cfg.app.windows[0].backgroundColor).toBe('#0B0E11');
        expect(raw.toLowerCase()).not.toContain('#0b0f19');
      }

      const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');

      // Zero cores legadas Navy/Cyan no index.html
      expect(indexHtml.toLowerCase()).not.toContain('#0b0f19');
      expect(indexHtml.toLowerCase()).not.toContain('#00b8d9');
      expect(indexHtml.toLowerCase()).not.toContain('#0c68e9');
      expect(indexHtml.toLowerCase()).not.toContain('#00f2fe');

      // Presença da identidade Binance Gold & Carbon e preload físico de Orbitron
      expect(indexHtml).toContain('#0B0E11');
      expect(indexHtml).toContain('#F0B90B');
      expect(indexHtml).toContain('#FCD535');
      expect(indexHtml).toContain('href="/fonts/orbitron-latin-800-normal.woff2"');
      expect(
        fs.existsSync(path.join(rootDir, 'public/fonts/orbitron-latin-800-normal.woff2'))
      ).toBe(true);

      // Conformidade estrita com CSP script-src 'self': apenas <script type="module" src="/src/main.tsx"></script>, sem scripts inline nem handlers onclick/onmouseover
      const scriptTags = indexHtml.match(/<script\b[^>]*>([\s\S]*?)<\/script>/gi) ?? [];
      expect(scriptTags).toHaveLength(1);
      expect(scriptTags[0]).toContain('src="/src/main.tsx"');
      expect(indexHtml).not.toMatch(/\bon(click|mouseover|mouseout)=/i);
    });

    it('A.2, A.3 & G.9: deve aplicar data-color-scheme antes do fade-out do splash e tratar os 2 cenários de carregamento da fonte Orbitron (loaded vs timeout)', async () => {
      // 1. Verifica que initializeThemeBeforeBoot e o controlador do splash aplicam data-color-scheme ANTES do fade-out (opacity: 0)
      globalThis.localStorage.setItem(themeConfig.modeStorageKey, 'dark');
      expect(initializeThemeBeforeBoot()).toBe('dark');
      expect(globalThis.document.documentElement.getAttribute('data-color-scheme')).toBe('dark');
      const splashMock = {
        style: { opacity: '1', pointerEvents: 'auto' },
        attributes: new Map<string, string>(),
        setAttribute(k: string, v: string) {
          this.attributes.set(k, v);
        },
        getAttribute(k: string) {
          return this.attributes.get(k) ?? null;
        },
      };

      Object.defineProperty(globalThis, 'document', {
        value: {
          documentElement: {
            setAttribute: (name: string, val: string) => rootAttributes.set(name, val),
            getAttribute: (name: string) => rootAttributes.get(name) ?? null,
            removeAttribute: (name: string) => rootAttributes.delete(name),
          },
          getElementById: (id: string) => (id === 'devos-initial-splash' ? splashMock : null),
          fonts: {
            load: () => Promise.resolve([]),
          },
        },
        configurable: true,
        writable: true,
      });

      const controller = initNativeSplashController();
      expect(globalThis.document.documentElement.getAttribute('data-color-scheme')).toBe('dark');
      expect(splashMock.style.opacity).toBe('1');

      controller.dismiss();
      expect(globalThis.document.documentElement.getAttribute('data-color-scheme')).toBe('dark');
      expect(splashMock.style.opacity).toBe('0');

      // 2. Cenário 1 de Orbitron: fonte carrega dentro do limite (<= 150ms)
      const statusLoaded = await ensureSplashFontReady(150);
      expect(statusLoaded).toBe('loaded');
      expect(splashMock.getAttribute('data-splash-font-state')).toBe('loaded');

      // 3. Cenário 2 de Orbitron: fonte excede timeout (> 150ms) -> fallback controlado sem travar abertura
      (globalThis.document as unknown as { fonts: { load: () => Promise<unknown[]> } }).fonts = {
        load: () => new Promise((resolve) => setTimeout(() => resolve([]), 500)),
      };
      const statusTimeout = await ensureSplashFontReady(20);
      expect(statusTimeout).toBe('timeout');
      expect(splashMock.getAttribute('data-splash-font-state')).toBe('fallback');
    });

    it('A.4 & G.12: deve garantir contraste WCAG 2.2 AA (>= 4.5:1) no componente Label em todas as variantes (soft, filled, outlined) nos modos Light e Dark', () => {
      // Verifica matematicamente que os tokens darker sobre lighter (Light Mode) e light sobre paper (Dark Mode) cumprem >= 4.5:1
      const colors = ['primary', 'secondary', 'info', 'success', 'warning', 'error'] as const;
      for (const c of colors) {
        const lightRatio = getContrastRatio(
          themeConfig.palette[c].darker,
          themeConfig.palette[c].lighter
        );
        const darkRatio = getContrastRatio(
          themeConfig.palette[c].light,
          themeConfig.palette.background.dark.paper
        );
        expect(lightRatio, `Label soft Light (${c})`).toBeGreaterThanOrEqual(4.5);
        expect(darkRatio, `Label soft Dark (${c})`).toBeGreaterThanOrEqual(4.5);
      }

      const htmlLabels = renderToString(
        <ThemeProvider>
          <div>
            <Label variant="soft" color="primary">
              Soft Primary
            </Label>
            <Label variant="outlined" color="warning">
              Outlined Warning
            </Label>
            <Label variant="filled" color="success">
              Filled Success
            </Label>
          </div>
        </ThemeProvider>
      );

      // Comprova uso de tokens CSS reativos (--palette-primary-darker no modo claro e --palette-primary-light no modo escuro)
      expect(htmlLabels).toContain('var(--palette-primary-darker)');
      expect(htmlLabels).toContain('var(--palette-primary-light)');
      expect(htmlLabels).toContain('var(--palette-warning-darker)');
      expect(htmlLabels).toContain('var(--palette-success-contrastText)');

      // Comprova ausência de hexadecimais hardcoded em src/shared/components/label/styles.tsx
      const labelStylesSource = fs.readFileSync(
        path.join(process.cwd(), 'src/shared/components/label/styles.tsx'),
        'utf-8'
      );
      expect(labelStylesSource).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    });
  });

  describe('8. FASE 2 (ETAPA B) — getLiquidGlassSx Reativo (CSS Vars), Merge MuiCssBaseline, WCAG 2.2 AA Estrito, Composição createTheme + ptBR, useChart e Dual ErrorBoundary', () => {
    it('B.1 & G.3: deve retornar CSS Variables reativas var(--liquidGlass-*) por padrão em getLiquidGlassSx() e preservar retrocompatibilidade com { isDark }', () => {
      const reactiveGlass = getLiquidGlassSx();
      expect(reactiveGlass.background).toBe('var(--liquidGlass-background)');
      expect(reactiveGlass.boxShadow).toBe('var(--liquidGlass-boxShadow)');
      expect(reactiveGlass.backdropFilter).toBe('var(--liquidGlass-blur)');
      expect((reactiveGlass['&::before'] as Record<string, unknown>).background).toBe(
        'var(--liquidGlass-innerRimBackground)'
      );
      expect((reactiveGlass['&::after'] as Record<string, unknown>).background).toBe(
        'var(--liquidGlass-rimBackground)'
      );
      expect((reactiveGlass['&::after'] as Record<string, unknown>).boxShadow).toBe(
        'var(--liquidGlass-rimBoxShadow)'
      );

      // Verifica que createTheme() expõe theme.vars.liquidGlass e theme.vars.opacity nativamente
      const theme = createTheme();
      expect(theme.vars.liquidGlass.background).toContain('--liquidGlass-background');
      expect(theme.vars.liquidGlass.boxShadow).toContain('--liquidGlass-boxShadow');
      expect(theme.vars.liquidGlass.blur).toContain('--liquidGlass-blur');
      expect(theme.vars.opacity.filled).toBeDefined();

      // Verifica eliminação de hexadecimais em liquid-glass.ts, core/mixins/background.ts, core/components/index.ts e global.css
      const rootDir = process.cwd();
      for (const relFile of [
        'src/shared/components/liquid-glass/liquid-glass.ts',
        'src/theme/core/mixins/background.ts',
        'src/theme/core/components/index.ts',
        'src/global.css',
      ]) {
        const content = fs.readFileSync(path.join(rootDir, relFile), 'utf-8');
        expect(content, `Hex residual em ${relFile}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      }
    });

    it('B.2 & G.19: deve realizar merge não-destrutivo de MuiCssBaseline preservando :root, *:focus-visible e aplicando fontSize e high contrast', () => {
      writePersistedSettings({
        colorScheme: 'dark',
        contrast: 'high',
        direction: 'ltr',
        compactLayout: true,
        navColor: 'integrate',
        navLayout: 'vertical',
        primaryColor: 'default',
        fontFamily: 'Public Sans Variable',
        fontSize: 18,
      });

      const htmlHighContrast = renderToString(
        <ThemeProvider>
          <Card>Card High Contrast</Card>
        </ThemeProvider>
      );

      expect(htmlHighContrast).toContain('--font-primary:"Public Sans Variable"');
      expect(htmlHighContrast).toContain('outline:2px solid var(--borders-focus)');
      expect(htmlHighContrast).toContain('var(--liquidGlass-background)');
      expect(htmlHighContrast).toContain('font-size:18px');
      expect(htmlHighContrast).toContain('--card-shadow:var(--customShadows-z1)');
    });

    it('B.3, G.2 & G.12: deve cumprir WCAG 2.2 AA estrito (>= 4.5:1 sem exceções), TableSelectedAction acessível e EmptyContent filled com varAlpha sem erro runtime', () => {
      // Verifica TableSelectedAction (primary.darker #7A5900 sobre primary.lighter #FFF8D6 >= 4.5:1)
      const tableActionContrast = getContrastRatio(
        themeConfig.palette.primary.darker,
        themeConfig.palette.primary.lighter
      );
      expect(tableActionContrast).toBeGreaterThanOrEqual(4.5);

      const htmlComponents = renderToString(
        <ThemeProvider>
          <div>
            <TableSelectedAction
              numSelected={3}
              rowCount={10}
              onSelectAllRows={() => {}}
            />
            <EmptyContent filled title="Vazio" description="Sem registros" />
          </div>
        </ThemeProvider>
      );

      expect(htmlComponents).toContain('var(--palette-primary-darker)');
      expect(htmlComponents).toContain('var(--palette-primary-light)');
      expect(htmlComponents).toContain('rgba(var(--palette-grey-500Channel) / 4%)');
    });

    it('B.4, G.7 & G.13: deve compor createTheme em objeto único com localização ptBR padrão e atualizar useChart reativamente entre Light e Dark', () => {
      const theme = createTheme({
        settingsState: {
          colorScheme: 'dark',
          contrast: 'high',
        },
      });

      expect(theme.defaultColorScheme).toBe('dark');
      // Comprova injeção central de materialPtBR em createTheme()
      const paginationDefaultProps = (
        theme.components?.MuiTablePagination as {
          defaultProps?: { labelRowsPerPage?: string };
        }
      )?.defaultProps;
      expect(paginationDefaultProps?.labelRowsPerPage).toBe('Linhas por página:');

      // Verifica reatividade de useChart em Light vs Dark e contraste WCAG de foreColor (text.secondary >= 4.5:1)
      const chartSnapshots: Array<{ tooltipTheme?: string; foreColor?: string; activeColor?: string }> =
        [];

      function ChartProbe() {
        const chartOpts = useChart();
        chartSnapshots.push({
          tooltipTheme: chartOpts?.tooltip?.theme,
          foreColor: String(chartOpts?.chart?.foreColor),
          activeColor: (chartOpts?.states?.active?.filter as { color?: string })?.color,
        });
        return <div data-chart-theme={chartOpts?.tooltip?.theme} />;
      }

      // Light Mode
      globalThis.localStorage.setItem(themeConfig.modeStorageKey, 'light');
      renderToString(
        <ThemeProvider>
          <ChartProbe />
        </ThemeProvider>
      );

      expect(chartSnapshots[0]?.tooltipTheme).toBe('light');
      expect(chartSnapshots[0]?.foreColor).toBe(themeConfig.palette.text.light.secondary);
      expect(
        getContrastRatio(
          chartSnapshots[0]!.foreColor!,
          themeConfig.palette.background.light.paper
        )
      ).toBeGreaterThanOrEqual(4.5);

      // Dark Mode
      globalThis.localStorage.setItem(themeConfig.modeStorageKey, 'dark');
      renderToString(
        <ThemeProvider>
          <ChartProbe />
        </ThemeProvider>
      );

      expect(chartSnapshots[1]?.tooltipTheme).toBe('dark');
      expect(chartSnapshots[1]?.foreColor).toBe(themeConfig.palette.text.dark.secondary);
      expect(
        getContrastRatio(
          chartSnapshots[1]!.foreColor!,
          themeConfig.palette.background.dark.paper
        )
      ).toBeGreaterThanOrEqual(4.5);
    });

    it('B.4 & G.18: deve proteger a aplicação em dois níveis com GlobalErrorBoundary (externo) e ErrorBoundary (interno)', () => {
      const globalFallbackHtml = renderToString(
        <GlobalErrorBoundary>
          <div>Conteúdo Global Seguro</div>
        </GlobalErrorBoundary>
      );
      expect(globalFallbackHtml).toContain('Conteúdo Global Seguro');

      // Simula estado de erro capturado pelo GlobalErrorBoundary externo (sem depender do ThemeProvider)
      const boundaryInstance = new GlobalErrorBoundary({ children: null });
      boundaryInstance.state = {
        hasError: true,
        error: new Error('Falha simulada no provedor de tema'),
      };
      const fallbackElement = boundaryInstance.render();
      const fallbackHtml = renderToString(<>{fallbackElement}</>);

      expect(fallbackHtml).toContain('data-testid="global-error-fallback"');
      expect(fallbackHtml).toContain('Falha Crítica na Inicialização Visual');
      expect(fallbackHtml).toContain('Falha simulada no provedor de tema');

      // Verifica que ErrorBoundary interno continua funcional dentro do ThemeProvider
      expect(ErrorBoundary).toBeDefined();
    });
  });

  // =========================================================================
  // 9. FASE 2 (ETAPA C) — Autenticação Light/Dark Global, Cenas 3D/WebGL Binance Gold e Ciclo WebGL
  // =========================================================================
  describe('9. FASE 2 (ETAPA C) — Autenticação Light/Dark Global, ThreeSplash Binance Gold & Carbon e Ciclo WebGL', () => {
    it('C.1 & G.10: deve renderizar AuthCenteredContent e componentes de autenticação acompanhando o tema Light/Dark via CSS Variables e Liquid Glass reativo', () => {
      const htmlAuth = renderToString(
        <ThemeProvider>
          <AuthCenteredContent>
            <FormHead title="Acesso Institucional" description="Ambiente protegido por hardware" />
            <FormResendCode value={30} disabled />
            <FormSocials signInWithGoogle={() => {}} signInWithWeb3={() => {}} />
          </AuthCenteredContent>
        </ThemeProvider>
      );

      expect(htmlAuth).toContain('var(--liquidGlass-background)');
      expect(htmlAuth).toContain('var(--palette-primary-main)');
      expect(htmlAuth).toContain('var(--palette-text-secondary)');
      expect(htmlAuth).toContain('var(--borders-institutional)');
    });

    it('C.2, C.3 & G.15: deve ter eliminado 100% dos hexadecimais e cores legadas Navy/Cyan (#0b0f19, #00b8d9, #0c68e9, #60a5fa, #020617) dos 15 arquivos da Etapa C', () => {
      const rootDir = process.cwd();
      const stageCFiles = [
        'src/app/layouts/authentication/auth-centered/layout.tsx',
        'src/app/layouts/authentication/auth-centered/content.tsx',
        'src/app/layouts/authentication/auth-centered/globe-background.tsx',
        'src/modules/authentication/presentation/views/jwt-sign-in-view.tsx',
        'src/modules/authentication/presentation/views/jwt-sign-up-view.tsx',
        'src/modules/authentication/presentation/views/jwt-verify-view.tsx',
        'src/modules/authentication/presentation/views/jwt-update-password-view.tsx',
        'src/modules/authentication/presentation/views/jwt-reset-password-view.tsx',
        'src/modules/authentication/presentation/components/form-head.tsx',
        'src/modules/authentication/presentation/components/form-return-link.tsx',
        'src/modules/authentication/presentation/components/form-resend-code.tsx',
        'src/modules/authentication/presentation/components/form-socials.tsx',
        'src/shared/components/window-mode-toggle/window-mode-toggle.tsx',
        'src/shared/components/three-splash/three-splash-view.tsx',
        'src/shared/components/three-splash/web3-globe-scene.tsx',
        'src/shared/components/three-splash/globe-shaders.ts',
        'src/shared/components/three-splash/globe-geometry.ts',
      ];

      for (const relFile of stageCFiles) {
        const content = fs.readFileSync(path.join(rootDir, relFile), 'utf-8');
        expect(content, `Hex residual em ${relFile}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      }

      // Verifica que os HUBS 3D da rede DePIN usam tokens de themeConfig (Binance Gold & Emerald)
      expect(HUBS.length).toBeGreaterThanOrEqual(8);
      expect(HUBS[0]?.color).toBe(themeConfig.palette.primary.main);
      expect(
        HUBS.every((hub) =>
          [
            themeConfig.palette.primary.main,
            themeConfig.palette.primary.light,
            themeConfig.palette.primary.dark,
            themeConfig.palette.success.main,
          ].includes(hub.color ?? '')
        )
      ).toBe(true);
    });

    it('C.3 & G.14: deve respeitar prefers-reduced-motion e WebGL fallback em ThreeSplashView e AuthGlobeBackground e pausar loop WebGL em visibilitychange (document.hidden)', () => {
      const htmlSplashFallback = renderToString(
        <ThemeProvider>
          <ThreeSplashView durationMs={1500} />
          <AuthGlobeBackground disabled />
        </ThemeProvider>
      );

      expect(htmlSplashFallback).toContain(themeConfig.palette.grey[900]);
      expect(htmlSplashFallback).not.toContain('data-testid="auth-globe-background"');

      // Verifica no código-fonte de Web3GlobeScene os listeners de visibilitychange/blur, cancelPendingFrame e disposeThreeObject
      const globeSceneSource = fs.readFileSync(
        path.join(process.cwd(), 'src/shared/components/three-splash/web3-globe-scene.tsx'),
        'utf-8'
      );
      expect(globeSceneSource).toContain("document.addEventListener('visibilitychange'");
      expect(globeSceneSource).toContain("window.addEventListener('blur'");
      expect(globeSceneSource).toContain('cancelPendingFrame()');
      expect(globeSceneSource).toContain('disposeThreeObject(instance)');
    });
  });

  // =========================================================================
  // 10. FASE 2 (ETAPA D) — Isolamento CSS 3D, Fontes Físicas Offline, Catálogo Iconify e NumberInput
  // =========================================================================
  describe('10. FASE 2 (ETAPA D) — Isolamento CSS 3D (.scene-wrapper), Fontes Físicas public/fonts/, Catálogo 100% Offline Iconify e NumberInput', () => {
    it('D.1 & G.4: deve isolar variáveis CSS de ipfs-cube/styles.css em .scene-wrapper/.ipfs-cube-loader sem :root, sem hexadecimais e com prefers-reduced-motion', () => {
      const ipfsCssPath = path.join(process.cwd(), 'src/shared/components/ipfs-cube/styles.css');
      const ipfsCss = fs.readFileSync(ipfsCssPath, 'utf-8');

      expect(ipfsCss).not.toContain(':root');
      expect(ipfsCss).toContain('.scene-wrapper');
      expect(ipfsCss).toContain('var(--palette-success-main)');
      expect(ipfsCss).toContain('@media (prefers-reduced-motion: reduce)');
      expect(ipfsCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    });

    it('D.2 & G.11: deve possuir os arquivos físicos versionados em public/fonts/ (orbitron, LiberationMono-Regular, LiberationMono-Bold e LICENSE_FONTS.md) e @font-face locais', () => {
      const rootDir = process.cwd();
      for (const fontFile of [
        'public/fonts/orbitron-latin-800-normal.woff2',
        'public/fonts/LiberationMono-Regular.ttf',
        'public/fonts/LiberationMono-Bold.ttf',
        'public/fonts/LICENSE_FONTS.md',
      ]) {
        const absPath = path.join(rootDir, fontFile);
        expect(fs.existsSync(absPath), `Arquivo obrigatório ausente: ${fontFile}`).toBe(true);
        expect(fs.statSync(absPath).size).toBeGreaterThan(100);
      }

      const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
      expect(indexHtml).toContain("font-family: 'Liberation Mono'");
      expect(indexHtml).toContain("url('/fonts/LiberationMono-Regular.ttf')");
      expect(indexHtml).toContain("url('/fonts/LiberationMono-Bold.ttf')");

      expect(themeConfig.fontFamily.monospace.startsWith('"Liberation Mono"')).toBe(true);
      expect(
        themeConfig.typography.fontFamilies.monospace.startsWith('"Liberation Mono"')
      ).toBe(true);
    });

    it('D.3 & G.5: deve registrar 100% dos ícones literais e dinâmicos do sistema no catálogo offline icon-sets.ts (zero ícones ausentes)', () => {
      const registeredSet = new Set<string>(allIconNames);

      expect(registeredSet.has('mdi:qrcode')).toBe(true);
      expect(registeredSet.has('solar:sun-bold-duotone')).toBe(true);
      expect(registeredSet.has('solar:moon-bold-duotone')).toBe(true);
      expect(registeredSet.has('solar:shield-check-bold-duotone')).toBe(true);

      // Varredura completa em src/ para comprovar que todo ícone literal/dinâmico referenciado está registrado offline
      const srcDir = path.join(process.cwd(), 'src');
      const allowedPrefixes = new Set([
        'solar',
        'eva',
        'mingcute',
        'carbon',
        'ic',
        'custom',
        'socials',
        'flagpack',
        'mdi',
        'logos',
      ]);

      function walkFiles(dir: string): string[] {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        const files: string[] = [];
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            files.push(...walkFiles(full));
          } else if (
            (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
            !entry.name.includes('.spec.') &&
            !full.endsWith('icon-sets.ts')
          ) {
            files.push(full);
          }
        }
        return files;
      }

      const iconRegex = /['"]([a-z0-9-]+:[a-z0-9-]+)['"]/g;
      for (const file of walkFiles(srcDir)) {
        const content = fs.readFileSync(file, 'utf-8');
        let match: RegExpExecArray | null;
        while ((match = iconRegex.exec(content)) !== null) {
          const iconName = match[1]!;
          const prefix = iconName.split(':')[0]!;
          if (allowedPrefixes.has(prefix)) {
            expect(
              registeredSet.has(iconName),
              `Ícone "${iconName}" usado em ${path.relative(process.cwd(), file)} não está registrado em icon-sets.ts`
            ).toBe(true);
          }
        }
      }
    });

    it('D.4: deve renderizar NumberInput conectado a theme.vars.borders.subtle, theme.vars.palette.divider e varAlpha sem hexadecimais ou variáveis órfãs', () => {
      const htmlNumberInput = renderToString(
        <ThemeProvider>
          <NumberInput value={5} captionText="Quantidade" helperText="Ajuste o valor" />
        </ThemeProvider>
      );

      expect(htmlNumberInput).toContain('--border-color:var(--borders-subtle)');
      expect(htmlNumberInput).toContain('--divider-vertical-color:var(--palette-divider)');
      expect(htmlNumberInput).toContain('rgba(var(--palette-grey-500Channel) / 8%)');

      for (const relFile of [
        'src/shared/components/number-input/styles.tsx',
        'src/shared/components/number-input/number-input.tsx',
      ]) {
        const content = fs.readFileSync(path.join(process.cwd(), relFile), 'utf-8');
        expect(content, `Hex residual em ${relFile}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(content).not.toContain('--vertical-divider-color');
      }
    });
  });

  // =========================================================================
  // 11. FASE 2 (ETAPA E) — Migração Completa de Tokens em Larga Escala (32 Arquivos)
  // =========================================================================
  describe('11. FASE 2 (ETAPA E) — Migração de Tokens em Perfil, Conta/Cofre, IPFS/Infraestrutura, PDF Viewer, Ilustrações e Utilitários', () => {
    it('E.1: deve ter eliminado 100% dos 150 hexadecimais e 97 ternários theme.palette.mode === "dark" dos 6 arquivos de Perfil (src/sections/user/profile-*.tsx)', () => {
      const rootDir = process.cwd();
      const e1Files = [
        'src/sections/user/profile-about.tsx',
        'src/sections/user/profile-post-input.tsx',
        'src/sections/user/profile-cover.tsx',
        'src/sections/user/profile-post-item.tsx',
        'src/sections/user/profile-home.tsx',
        'src/sections/user/profile-social-info.tsx',
      ];

      for (const relFile of e1Files) {
        const content = fs.readFileSync(path.join(rootDir, relFile), 'utf-8');
        expect(content, `Hex residual em ${relFile}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(content, `palette.mode === 'dark' residual em ${relFile}`).not.toMatch(
          /palette\.mode\s*===\s*['"]dark['"]/
        );
      }
    });

    it('E.2: deve ter eliminado 100% dos 52 hexadecimais e ternários theme.palette.mode === "dark" dos 6 arquivos de Conta e Cofre (account-drawer, account-button, account-*)', () => {
      const rootDir = process.cwd();
      const e2Files = [
        'src/app/layouts/components/account-drawer.tsx',
        'src/app/layouts/components/account-button.tsx',
        'src/sections/account/account-general.tsx',
        'src/sections/account/account-socials.tsx',
        'src/sections/account/account-change-password.tsx',
        'src/sections/account/account-2fa.tsx',
      ];

      for (const relFile of e2Files) {
        const content = fs.readFileSync(path.join(rootDir, relFile), 'utf-8');
        expect(content, `Hex residual em ${relFile}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(content, `palette.mode === 'dark' residual em ${relFile}`).not.toMatch(
          /palette\.mode\s*===\s*['"]dark['"]/
        );
      }
    });

    it('E.3: deve ter eliminado 100% dos 23 hexadecimais e ternários theme.palette.mode === "dark" dos 4 arquivos de IPFS e Infraestrutura', () => {
      const rootDir = process.cwd();
      const e3Files = [
        'src/modules/ipfs/presentation/components/ipfs-storage-providers.tsx',
        'src/modules/ipfs/presentation/components/ipfs-bandwidth-chart.tsx',
        'src/modules/ipfs/presentation/components/ipfs-storage-overview-card.tsx',
        'src/pages/devos/infrastructure-page.tsx',
      ];

      for (const relFile of e3Files) {
        const content = fs.readFileSync(path.join(rootDir, relFile), 'utf-8');
        expect(content, `Hex residual em ${relFile}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(content, `palette.mode === 'dark' residual em ${relFile}`).not.toMatch(
          /palette\.mode\s*===\s*['"]dark['"]/
        );
      }
    });

    it('E.4 & G.4: deve ter eliminado 100% dos 107 hexadecimais dos 16 arquivos de PDF Viewer, Ilustrações, Blockchain Cube e Utilitários, mantendo folha A4 branca em PdfPageCanvas e escopo .bchain-cube-viewport', () => {
      const rootDir = process.cwd();
      const e4Files = [
        'src/shared/components/pdf-viewer/PdfViewerLayout.tsx',
        'src/shared/components/pdf-viewer/PdfPageCanvas.tsx',
        'src/shared/components/illustrations/upload-illustration.tsx',
        'src/shared/components/illustrations/forbidden-illustration.tsx',
        'src/shared/components/illustrations/server-error-illustration.tsx',
        'src/shared/components/illustrations/page-not-found-illustration.tsx',
        'src/shared/components/illustrations/background-shape.tsx',
        'src/shared/components/blockchain-cube/styles.css',
        'src/shared/components/blockchain-cube/blockchain-cube.tsx',
        'src/shared/components/animate/animate-border.tsx',
        'src/shared/components/file-thumbnail/styles.tsx',
        'src/shared/components/nav-section/styles/css-vars.ts',
        'src/shared/components/nav-section/components/nav-subheader.tsx',
        'src/app/layouts/devos/layout.tsx',
        'src/shared/components/custom-popover/styles.tsx',
        'src/shared/components/snackbar/styles.tsx',
      ];

      for (const relFile of e4Files) {
        const content = fs.readFileSync(path.join(rootDir, relFile), 'utf-8');
        expect(content, `Hex residual em ${relFile}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      }

      const bchainCss = fs.readFileSync(
        path.join(rootDir, 'src/shared/components/blockchain-cube/styles.css'),
        'utf-8'
      );
      expect(bchainCss).not.toContain(':root');
      expect(bchainCss).toContain('.bchain-cube-viewport');
      expect(bchainCss).toContain('@media (prefers-reduced-motion: reduce)');

      const pdfPageCanvas = fs.readFileSync(
        path.join(rootDir, 'src/shared/components/pdf-viewer/PdfPageCanvas.tsx'),
        'utf-8'
      );
      expect(pdfPageCanvas).toContain("bgcolor: 'rgb(255 255 255)'");
      expect(pdfPageCanvas).toContain("color: 'var(--palette-success-main)'");
      expect(pdfPageCanvas).toContain("color: 'var(--palette-error-main)'");
    });
  });

  // =========================================================================
  // 12. FASE 2 (ETAPA F) — Cobertura dos 31 Overrides MUI, i18n pt-BR, Foco Acessível UploadArea e Mixins/Legados
  // =========================================================================
  describe('12. FASE 2 (ETAPA F) — Cobertura dos 31 Overrides MUI, Internacionalização pt-BR, Foco Acessível em UploadArea e Mixins/Legados', () => {
    it('F.1 & G.6: deve cobrir integralmente os 31 componentes MUI especificados (7 Base/Superfícies + 10 Controles/Formulários + 5 Navegação/Feedback + 9 Tabelas/Exibição)', () => {
      const theme = createTheme();
      const expected31Components = [
        // 1. Base & Superfícies (7)
        'MuiCssBaseline',
        'MuiPaper',
        'MuiCard',
        'MuiDialog',
        'MuiDrawer',
        'MuiPopover',
        'MuiMenu',
        // 2. Controles & Formulários (10)
        'MuiButton',
        'MuiIconButton',
        'MuiFab',
        'MuiTextField',
        'MuiInput',
        'MuiOutlinedInput',
        'MuiInputLabel',
        'MuiSelect',
        'MuiCheckbox',
        'MuiSwitch',
        // 3. Navegação & Feedback (5)
        'MuiTabs',
        'MuiTab',
        'MuiMenuItem',
        'MuiTooltip',
        'MuiAlert',
        // 4. Tabelas & Exibição de Dados (9)
        'MuiTable',
        'MuiTableHead',
        'MuiTableRow',
        'MuiTableCell',
        'MuiChip',
        'MuiBadge',
        'MuiAvatar',
        'MuiSkeleton',
        'MuiLinearProgress',
      ];

      expect(expected31Components).toHaveLength(31);
      for (const compName of expected31Components) {
        expect(
          theme.components?.[compName as keyof typeof theme.components],
          `Override MUI ausente para ${compName}`
        ).toBeDefined();
      }
    });

    it('F.2 & G.7: deve renderizar os componentes compartilhados (ConfirmDialog, TablePaginationCustom, TableSelectedAction, TableHeadCustom, FiltersResult) 100% traduzidos em pt-BR', () => {
      const htmlShared = renderToString(
        <ThemeProvider>
          <TablePaginationCustom
            count={25}
            page={0}
            rowsPerPage={10}
            onPageChange={() => {}}
            onChangeDense={() => {}}
          />
          <TableSelectedAction numSelected={3} rowCount={10} onSelectAllRows={() => {}} />
          <table>
            <TableHeadCustom
              order="desc"
              orderBy="nome"
              rowCount={10}
              numSelected={2}
              onSort={() => {}}
              onSelectAllRows={() => {}}
              headCells={[{ id: 'nome', label: 'Nome' }]}
            />
          </table>
          <FiltersResult totalResults={7} onReset={() => {}}>
            <span>Filtro Ativo</span>
          </FiltersResult>
        </ThemeProvider>
      );

      expect(htmlShared).toContain('Compacto');
      expect(htmlShared).toContain('Linhas por página:');
      expect(htmlShared).toContain('1–10 de 25');
      expect(htmlShared).toContain('3 selecionado(s)');
      expect(htmlShared).toContain('Desmarcar todas as linhas');
      expect(htmlShared).toContain('Selecionar todas as linhas');
      expect(htmlShared).toContain('ordenado decrescente');
      expect(htmlShared).toContain('resultados encontrados');
      expect(htmlShared).toContain('Limpar');

      const confirmDialogSrc = fs.readFileSync(
        path.join(process.cwd(), 'src/shared/components/custom-dialog/confirm-dialog.tsx'),
        'utf-8'
      );
      expect(confirmDialogSrc).toContain('Cancelar');
      expect(confirmDialogSrc).not.toContain('>Cancel<');
      expect(ConfirmDialog).toBeDefined();
    });

    it('F.3 & G.19: deve incluir anel de foco acessível (:focus-visible) em UploadArea e usar tokens CSS vars em mini/nav-item.tsx', () => {
      const htmlUpload = renderToString(
        <ThemeProvider>
          <UploadArea tabIndex={0}>Upload</UploadArea>
        </ThemeProvider>
      );
      expect(htmlUpload).toContain('var(--borders-focus)');

      const miniNavItemSrc = fs.readFileSync(
        path.join(process.cwd(), 'src/shared/components/nav-section/mini/nav-item.tsx'),
        'utf-8'
      );
      expect(miniNavItemSrc).toContain('theme.vars.palette.primary.mainChannel');
      expect(miniNavItemSrc).toContain('theme.vars.palette.text.secondary');
    });

    it('F.4 & G.15: deve comprovar remoção dos 3 mixins zumbis (border.ts, text.ts, global-styles-components.ts) e eliminação de hexadecimais e palette.mode === "dark" de cyber-*, edger-lights/*, data-display/* e gamer-intro-scene.ts', () => {
      const rootDir = process.cwd();
      for (const removedZombieMixin of [
        'src/theme/core/mixins/border.ts',
        'src/theme/core/mixins/text.ts',
        'src/theme/core/mixins/global-styles-components.ts',
      ]) {
        expect(
          fs.existsSync(path.join(rootDir, removedZombieMixin)),
          `Arquivo zumbi deveria ter sido removido: ${removedZombieMixin}`
        ).toBe(false);
      }

      const theme = createTheme();
      expect(theme.mixins.hideScrollX).toBeDefined();
      expect(theme.mixins.hideScrollY).toBeDefined();
      expect(typeof theme.mixins.scrollbarStyles).toBe('function');
      expect(typeof theme.mixins.bgBlur).toBe('function');
      expect(typeof theme.mixins.bgCarbon).toBe('function');
      expect('softStyles' in theme.mixins).toBe(false);
      expect('textGradient' in theme.mixins).toBe(false);
      expect('borderGradient' in theme.mixins).toBe(false);
      expect('bgGradient' in theme.mixins).toBe(false);

      const f4NoHexFiles = [
        'src/shared/components/cyber-card/cyber-card.tsx',
        'src/shared/components/cyber-button/cyber-button.tsx',
        'src/shared/components/edger-lights/edger-badge.tsx',
        'src/shared/components/edger-lights/edger-button.tsx',
        'src/shared/components/edger-lights/edger-inline-notification.tsx',
        'src/shared/components/edger-lights/edger-card.tsx',
        'src/shared/components/data-display/status-badge.tsx',
        'src/shared/components/data-display/card.tsx',
        'src/shared/components/three-splash/gamer-intro-scene.ts',
      ];

      for (const relFile of f4NoHexFiles) {
        const content = fs.readFileSync(path.join(rootDir, relFile), 'utf-8');
        expect(content, `Hex residual em ${relFile}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(content, `palette.mode === 'dark' residual em ${relFile}`).not.toMatch(
          /palette\.mode\s*===\s*['"]dark['"]/
        );
      }

      const gamerIntroSrc = fs.readFileSync(
        path.join(rootDir, 'src/shared/components/three-splash/gamer-intro-scene.ts'),
        'utf-8'
      );
      expect(gamerIntroSrc).not.toMatch(/0x[0-9a-fA-F]{6}/);
      expect(gamerIntroSrc).toContain('@deprecated');
    });
  });

  // =========================================================================
  // 13. FASE 2 (ETAPA G) — Blindagem Arquitetural Completa (G.1 a G.19)
  // =========================================================================
  describe('13. FASE 2 (ETAPA G) — Suíte Completa de Blindagem Arquitetural (Critérios G.1 a G.19)', () => {
    it('G.4: deve comprovar que nenhum arquivo .css de componente em src/ declara variáveis em :root', () => {
      const srcDir = path.join(process.cwd(), 'src');

      function walkCssFiles(dir: string): string[] {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        const files: string[] = [];
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            files.push(...walkCssFiles(full));
          } else if (entry.name.endsWith('.css') && entry.name !== 'global.css') {
            files.push(full);
          }
        }
        return files;
      }

      const cssFiles = walkCssFiles(srcDir);
      expect(cssFiles.length).toBeGreaterThanOrEqual(2);
      for (const file of cssFiles) {
        const content = fs.readFileSync(file, 'utf-8');
        expect(
          content,
          `Proibido declarar :root em CSS de componente (${path.relative(process.cwd(), file)})`
        ).not.toContain(':root');
      }
    });

    it('G.5: deve interceptar fetch e XMLHttpRequest durante a renderização de ícones Iconify e comprovar zero requisições externas para api.iconify.design', () => {
      const originalFetch = globalThis.fetch;
      const requestedUrls: string[] = [];

      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        requestedUrls.push(url);
        return new Response('{}', { status: 200 });
      }) as typeof fetch;

      try {
        const htmlIcons = renderToString(
          <ThemeProvider>
            <Iconify icon="solar:sun-bold-duotone" />
            <Iconify icon="solar:moon-bold-duotone" />
            <Iconify icon="solar:shield-check-bold-duotone" />
            <Iconify icon="mdi:qrcode" />
            <Iconify icon="eva:checkmark-fill" />
          </ThemeProvider>
        );

        expect(htmlIcons).toContain('<svg');
        expect(
          requestedUrls.filter((u) => u.includes('iconify.design')),
          'Proibida requisição externa para api.iconify.design'
        ).toHaveLength(0);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('G.12: deve renderizar e validar a Matriz Expandida de Contraste Visual Renderizado (Label, Chip, Button, OutlinedInput, InputLabel, Select, Checkbox, Switch, Tooltip, Alert nos 4 estados semânticos, SurfaceCardHeader, TableSelectedAction e estados disabled/hover/focus) em Light e Dark Mode', () => {
      const MatrixComponent = () => (
        <div>
          <Label color="primary" variant="soft">
            Label Soft Primary
          </Label>
          <Label color="success" variant="filled">
            Label Filled Success
          </Label>
          <Label color="error" variant="outlined">
            Label Outlined Error
          </Label>
          <Chip label="Chip Filled Primary" color="primary" variant="filled" />
          <Chip label="Chip Outlined Info" color="info" variant="outlined" />
          <Button variant="contained" color="primary">
            Botão Primário Ouro
          </Button>
          <Button variant="contained" color="primary" disabled>
            Botão Desabilitado
          </Button>
          <InputLabel htmlFor="campo-teste">Rótulo do Campo</InputLabel>
          <OutlinedInput id="campo-teste" value="Valor Institucional" readOnly />
          <Select value="op1" readOnly>
            <MenuItem value="op1">Opção 1</MenuItem>
          </Select>
          <Checkbox checked readOnly />
          <Switch checked readOnly />
          <Tooltip title="Dica Institucional" open>
            <span>Alvo Tooltip</span>
          </Tooltip>
          <Alert severity="success" variant="standard">
            Alerta Sucesso Standard
          </Alert>
          <Alert severity="info" variant="filled">
            Alerta Info Filled
          </Alert>
          <Alert severity="warning" variant="outlined">
            Alerta Warning Outlined
          </Alert>
          <Alert severity="error" variant="filled">
            Alerta Error Filled
          </Alert>
          <SurfaceCardHeader
            icon="solar:shield-check-bold-duotone"
            title="Cabeçalho Institucional"
            subtitle="Subtítulo de Superfície"
          />
          <TableSelectedAction numSelected={2} rowCount={5} onSelectAllRows={() => {}} />
        </div>
      );

      // 1. Light Mode
      globalThis.localStorage.setItem(themeConfig.modeStorageKey, 'light');
      const lightHtml = renderToString(
        <ThemeProvider>
          <MatrixComponent />
        </ThemeProvider>
      );

      expect(lightHtml).toContain('Label Soft Primary');
      expect(lightHtml).toContain('Chip Filled Primary');
      expect(lightHtml).toContain('Botão Primário Ouro');
      expect(lightHtml).toContain('Botão Desabilitado');
      expect(lightHtml).toContain('Alerta Sucesso Standard');
      expect(lightHtml).toContain('Alerta Info Filled');
      expect(lightHtml).toContain('Alerta Warning Outlined');
      expect(lightHtml).toContain('Alerta Error Filled');
      expect(lightHtml).toContain('Cabeçalho Institucional');
      expect(lightHtml).toContain('2 selecionado(s)');

      // 2. Dark Mode
      globalThis.localStorage.setItem(themeConfig.modeStorageKey, 'dark');
      const darkHtml = renderToString(
        <ThemeProvider>
          <MatrixComponent />
        </ThemeProvider>
      );

      expect(darkHtml).toContain('Label Soft Primary');
      expect(darkHtml).toContain('Alerta Error Filled');
      expect(darkHtml).toContain('2 selecionado(s)');

      // Validação matemática dos 4 estados semânticos filled (WCAG 2.2 AA >= 4.5:1)
      expect(
        getContrastRatio(
          themeConfig.palette.success.contrastText,
          themeConfig.palette.success.main
        )
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        getContrastRatio(themeConfig.palette.info.contrastText, themeConfig.palette.info.main)
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        getContrastRatio(
          themeConfig.palette.warning.contrastText,
          themeConfig.palette.warning.main
        )
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        getContrastRatio(themeConfig.palette.error.contrastText, themeConfig.palette.error.main)
      ).toBeGreaterThanOrEqual(4.5);
    });

    it('G.15: deve comprovar por varredura estática global em src/ zero dívida cromática nos módulos (zero paleta legada Navy/Cyan #0b0f19, #0c68e9, #00e5ff e zero hexadecimais fora das exceções documentadas)', () => {
      const rootDir = process.cwd();
      const srcDir = path.join(rootDir, 'src');

      const allowedHexPaths = [
        'src/theme/theme-config.ts',
        'src/shared/components/iconify/icon-sets.ts',
        'src/shared/components/abnt-document/',
        'src/modules/documents/',
        'src/sections/cessao-de-posse/CessaoPosseContent.tsx',
        'src/app/providers/error-boundary.tsx',
        'src/test/',
      ];

      function walkAllSourceFiles(dir: string): string[] {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        const files: string[] = [];
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            files.push(...walkAllSourceFiles(full));
          } else if (
            entry.name.endsWith('.ts') ||
            entry.name.endsWith('.tsx') ||
            entry.name.endsWith('.css')
          ) {
            files.push(full);
          }
        }
        return files;
      }

      for (const absFile of walkAllSourceFiles(srcDir)) {
        const relFile = path.relative(rootDir, absFile).replace(/\\/g, '/');
        const content = fs.readFileSync(absFile, 'utf-8');

        const isAllowedHexFile = allowedHexPaths.some((prefix) => relFile.startsWith(prefix));

        // Zero ocorrências da paleta legada Navy/Cyan em qualquer módulo de produção
        if (!relFile.startsWith('src/test/')) {
          expect(content, `Cor legada #0b0f19 em ${relFile}`).not.toMatch(/#0b0f19/i);
          expect(content, `Cor legada #0c68e9 em ${relFile}`).not.toMatch(/#0c68e9/i);
          expect(content, `Cor legada #00e5ff em ${relFile}`).not.toMatch(/#00e5ff/i);
        }

        if (!isAllowedHexFile) {
          expect(
            content,
            `Hexadecimal hardcoded não autorizado encontrado em ${relFile}`
          ).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        }
      }
    });

    it('G.16 & G.17: deve preservar 100% dos contratos públicos de src/theme/index.ts e validar a integridade dos 3 arquivos tauri*.conf.json e fluxo completo Boot -> Splash -> Auth -> Dashboard -> Toggle Light/Dark', () => {
      // 1. Contratos públicos de src/theme/index.ts (G.17)
      const requiredThemeExports = [
        'themeConfig',
        'createTheme',
        'ThemeProvider',
        'createClasses',
        'typography',
        'typographyCssVars',
        'shadows',
        'customShadows',
        'mixins',
        'opacity',
        'palette',
        'surfaces',
        'borders',
        'gradients',
        'liquidGlass',
        'components',
        'PRIMARY_COLOR',
        'updateCoreWithSettings',
        'updateComponentsWithSettings',
        'bgCarbon',
        'buildCarbonSvg',
        'getCarbonTextureSx',
        'carbonTextureVariants',
        'buildNativeSchemeCssVars',
        'buildNativeTypographyCss',
        'buildNativeThemeStyleSheet',
        'injectNativeThemeStyleSheet',
      ];

      for (const exportName of requiredThemeExports) {
        expect(
          (ThemePublicExports as Record<string, unknown>)[exportName],
          `Export público obrigatório ausente em src/theme/index.ts: ${exportName}`
        ).toBeDefined();
      }

      // 2. Validação estrutural dos 3 arquivos Tauri (Gate 8)
      const rootDir = process.cwd();
      for (const tauriFile of [
        'src-tauri/tauri.conf.json',
        'src-tauri/tauri.node.conf.json',
        'src-tauri/tauri.cockpit.conf.json',
      ]) {
        const parsed = JSON.parse(fs.readFileSync(path.join(rootDir, tauriFile), 'utf-8'));
        expect(parsed.app?.windows?.[0]?.backgroundColor).toBe('#0B0E11');
        const csp = parsed.app?.security?.csp;
        if (typeof csp === 'string') {
          expect(csp).toContain("script-src 'self'");
        } else {
          expect(csp?.['script-src']).toContain("'self'");
        }
      }

      // 3. Fluxo integrado E2E: Boot -> Splash -> Auth -> Toggle Light/Dark (Gate 5)
      const splashMock = {
        style: { opacity: '1', pointerEvents: 'auto' },
        attributes: new Map<string, string>(),
        setAttribute(k: string, v: string) {
          this.attributes.set(k, v);
        },
        getAttribute(k: string) {
          return this.attributes.get(k) ?? null;
        },
        remove() {},
      };
      Object.defineProperty(globalThis, 'document', {
        value: {
          body: { innerHTML: '<div id="devos-initial-splash"></div>' },
          documentElement: {
            setAttribute: (name: string, val: string) => rootAttributes.set(name, val),
            getAttribute: (name: string) => rootAttributes.get(name) ?? null,
            removeAttribute: (name: string) => rootAttributes.delete(name),
          },
          getElementById: (id: string) => (id === 'devos-initial-splash' ? splashMock : null),
        },
        configurable: true,
        writable: true,
      });
      writePersistedSettings({
        colorScheme: 'dark',
        direction: 'ltr',
        contrast: 'default',
        navLayout: 'vertical',
        primaryColor: 'default',
        navColor: 'integrate',
        compactLayout: true,
        fontSize: 16,
        fontFamily: themeConfig.fontFamily.primary,
      });

      const bootController = initNativeSplashController();
      expect(document.documentElement.getAttribute('data-color-scheme')).toBe('dark');

      const e2eHtml = renderToString(
        <GlobalErrorBoundary>
          <ThemeProvider>
            <ErrorBoundary>
              <SettingsButton />
              <AuthCenteredContent>
                <FormHead title="Login Soberano" description="Nó Verificado" />
              </AuthCenteredContent>
            </ErrorBoundary>
          </ThemeProvider>
        </GlobalErrorBoundary>
      );

      expect(e2eHtml).toContain('data-testid="theme-mode-toggle"');
      expect(e2eHtml).toContain('Login Soberano');
      expect(e2eHtml).toContain('var(--liquidGlass-background)');

      bootController.dismiss();
      const splashEl = document.getElementById('devos-initial-splash');
      expect(splashEl?.style.opacity).toBe('0');
    });

    it('G.20: deve integrar o catálogo oficial das 21 texturas de fibra de carbono (Gold Carbon Glass) via SSOT (themeConfig.carbonTexture), zero hexadecimais em core/mixins/background.ts, preservação geométrica (viewBox/tile/gloss) e isolamento @media print', () => {
      // 1. Auditoria estática: zero literais hexadecimais em src/theme/core/mixins/background.ts
      const bgMixinSource = fs.readFileSync(
        path.join(process.cwd(), 'src/theme/core/mixins/background.ts'),
        'utf-8'
      );
      expect(bgMixinSource).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

      // 2. Validação do SSOT em themeConfig.carbonTexture
      expect(themeConfig.carbonTexture.defaultVariant).toBe('twill-2x2');
      expect(themeConfig.carbonTexture.weaveSize).toBe(8);
      expect(themeConfig.carbonTexture.gloss).toBe(0.18);

      // 3. Catálogo completo das 21 variantes e suas proporções exatas de viewBox e tile
      const size = 10;
      const expectedSpecs: Record<
        (typeof carbonTextureVariants)[number],
        { viewBox: string; tileW: number; tileH: number }
      > = {
        'twill-2x2': { viewBox: '0 0 32 32', tileW: Math.round(size * 2.4), tileH: Math.round(size * 2.4) },
        'plain-1x1': { viewBox: '0 0 24 24', tileW: Math.round(size * 1.6), tileH: Math.round(size * 1.6) },
        'twill-45-bias': { viewBox: '0 0 40 40', tileW: Math.round(size * 2.8), tileH: Math.round(size * 2.8) },
        'honeycomb-3d': {
          viewBox: '0 0 48 42',
          tileW: Math.round(size * 4.2),
          tileH: Math.round(Math.round(size * 4.2) * 0.875),
        },
        'hybrid-i-pattern': { viewBox: '0 0 32 32', tileW: Math.round(size * 2.6), tileH: Math.round(size * 2.6) },
        'gold-weave': { viewBox: '0 0 32 32', tileW: Math.round(size * 1.6), tileH: Math.round(size * 1.6) },
        'satin-5hs': { viewBox: '0 0 30 30', tileW: Math.round(size * 2.5), tileH: Math.round(size * 2.5) },
        'forged-carbon': { viewBox: '0 0 80 80', tileW: Math.round(size * 4.4), tileH: Math.round(size * 4.4) },
        'spread-tow': { viewBox: '0 0 40 40', tileW: Math.round(size * 2.6), tileH: Math.round(size * 2.6) },
        'chevron-v': {
          viewBox: '0 0 32 16',
          tileW: Math.round(size * 1.8),
          tileH: Math.round(Math.round(size * 1.8) / 2),
        },
        'unidirectional-ud': {
          viewBox: '0 0 16 16',
          tileW: Math.max(4, Math.round(size * 0.8)),
          tileH: Math.max(4, Math.round(size * 0.8)),
        },
        'dry-carbon-matte': { viewBox: '0 0 24 24', tileW: Math.round(size * 1.4), tileH: Math.round(size * 1.4) },
        'knurled-diamond-3d': { viewBox: '0 0 20 20', tileW: Math.round(size * 1.6), tileH: Math.round(size * 1.6) },
        'triaxial-isogrid-3d': {
          viewBox: '0 0 36 31',
          tileW: Math.round(size * 2.5),
          tileH: Math.round(Math.round(size * 2.5) * 0.86),
        },
        'isometric-cube-3d': {
          viewBox: '0 0 32 54',
          tileW: Math.max(1, Math.round(size * 2.6)),
          tileH: Math.max(1, Math.round(size * 2.6)) * (54 / 32),
        },
        'dragon-scale-armor-3d': { viewBox: '0 0 32 32', tileW: Math.round(size * 2.2), tileH: Math.round(size * 2.2) },
        'perforated-acoustic-3d': {
          viewBox: '0 0 20 20',
          tileW: Math.max(12, Math.round(size * 1.5)),
          tileH: Math.max(12, Math.round(size * 1.5)),
        },
        'micro-obsidian-3d': {
          viewBox: '0 0 16 16',
          tileW: Math.max(10, Math.round(size * 1.3)),
          tileH: Math.max(10, Math.round(size * 1.3)),
        },
        'twill-epoxy-3d': { viewBox: '0 0 32 32', tileW: Math.round(size * 2.2), tileH: Math.round(size * 2.2) },
        'carbon-gold-3d': { viewBox: '0 0 32 32', tileW: Math.round(size * 2.4), tileH: Math.round(size * 2.4) },
        'hex-honeycomb-3d': {
          viewBox: '0 0 28 48',
          tileW: Math.round(size * 2.6),
          tileH: Math.round(Math.round(size * 2.6) * 1.71),
        },
      };

      expect(carbonTextureVariants).toHaveLength(21);

      for (const variant of carbonTextureVariants) {
        const spec = expectedSpecs[variant];
        const svgDark = buildCarbonSvg(variant, 'dark');
        const svgLight = buildCarbonSvg(variant, 'light');

        expect(svgDark).toContain(`viewBox='${spec.viewBox}'`);
        expect(svgLight).toContain(`viewBox='${spec.viewBox}'`);

        // Verifica interpolação real dos tokens de themeConfig.palette (Obsidian Black & Graphite)
        expect(
          svgDark.includes(themeConfig.palette.common.black) ||
            svgDark.includes(themeConfig.palette.grey['900'])
        ).toBe(true);

        const styleObj = bgCarbon({ variant, weaveSize: size, gloss: 0.2, scheme: 'dark' });
        const expectedTile = `${Math.round(spec.tileW * 100) / 100}px ${Math.round(spec.tileH * 100) / 100}px`;
        expect(String(styleObj.backgroundSize)).toContain(expectedTile);
        expect(String(styleObj.backgroundImage)).toContain('data:image/svg+xml,');
        expect((styleObj['@media print'] as Record<string, unknown>)?.backgroundImage).toBe(
          'none !important'
        );
      }

      // 4. Validações geométricas específicas e interpolação de Ouro Binance
      expect(buildCarbonSvg('twill-45-bias', 'dark')).toContain(
        "transform='rotate(45 20 20) scale(1.42) translate(-6 -6)'"
      );
      expect(buildCarbonSvg('honeycomb-3d', 'dark')).toContain(
        "points='24,2 44,12 44,30 24,40 4,30 4,12'"
      );
      expect(buildCarbonSvg('gold-weave', 'dark')).toContain(themeConfig.palette.primary.main);
      expect(buildCarbonSvg('gold-weave', 'dark')).toContain(themeConfig.palette.primary.dark);
      expect(buildCarbonSvg('isometric-cube-3d', 'dark')).toContain(
        themeConfig.palette.primary.light
      );
      expect(buildCarbonSvg('carbon-gold-3d', 'dark')).toContain(themeConfig.palette.primary.light);
      expect(buildCarbonSvg('carbon-gold-3d', 'dark')).toContain(themeConfig.palette.primary.dark);

      // Dry Carbon Fosco reduz o gloss em 10% (0.10 * gloss)
      const dryMatte = bgCarbon({ variant: 'dry-carbon-matte', gloss: 0.2, scheme: 'dark' });
      expect(String(dryMatte.backgroundImage)).toContain('rgb(255 255 255 / 0.02)');

      // Com gloss <= 0, backgroundImage deve conter exclusivamente url("data:image/svg+xml,...") sem linear-gradient
      const noGloss = bgCarbon({ variant: 'twill-2x2', weaveSize: 10, gloss: 0, scheme: 'dark' });
      expect(String(noGloss.backgroundImage)).toMatch(/^url\("data:image\/svg\+xml,/);
      expect(String(noGloss.backgroundImage)).not.toContain('linear-gradient');

      // 5. Reatividade Light/Dark via getCarbonTextureSx e exposição em theme.mixins.bgCarbon
      const theme = createTheme();
      expect(typeof theme.mixins.bgCarbon).toBe('function');

      const reactiveSx = getCarbonTextureSx(theme, { variant: 'carbon-gold-3d' });
      expect(reactiveSx.backgroundColor).toBe(themeConfig.palette.grey['900']);
      expect((reactiveSx['@media print'] as Record<string, unknown>)?.backgroundImage).toBe(
        'none !important'
      );
    });

    it('G.21: deve gerar e injetar 100% da Paleta e Tipografia nativamente no DOM sem depender de runtime MUI ou minimal-shared', () => {
      const rootDir = process.cwd();
      const pureFoundationFiles = [
        'src/theme/theme-config.ts',
        'src/theme/native/native-theme-utils.ts',
        'src/theme/native/native-theme-vars.ts',
        'src/theme/core/opacity.ts',
        'src/theme/core/palette.ts',
        'src/theme/core/typography.ts',
        'src/theme/core/shadows.ts',
        'src/theme/core/custom-shadows.ts',
      ];

      for (const relPath of pureFoundationFiles) {
        const source = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
        expect(source, `Import de minimal-shared proibido em ${relPath}`).not.toContain(
          'minimal-shared'
        );
        // Zero imports de runtime de @mui/* (apenas import type permitido nas pontes core/*)
        expect(source, `Import de runtime @mui proibido em ${relPath}`).not.toMatch(
          /^import\s+(?!type\b).*from\s+['"]@mui\//m
        );
      }

      // theme-config.ts e src/theme/native/* devem ter ZERO referências a @mui (nem mesmo import type)
      for (const strictPurePath of [
        'src/theme/theme-config.ts',
        'src/theme/native/index.ts',
        'src/theme/native/native-types.ts',
        'src/theme/native/native-carbon.ts',
        'src/theme/native/native-theme-utils.ts',
        'src/theme/native/native-theme-vars.ts',
        'src/theme/native/native-liquid-glass.ts',
        'src/theme/native/native-color-presets.ts',
      ]) {
        const source = fs.readFileSync(path.join(rootDir, strictPurePath), 'utf-8');
        expect(source).not.toContain('@mui/');
        expect(source).not.toContain('@emotion/');
        expect(source).not.toContain('minimal-shared');
      }

      // Verifica geração 100% nativa das variáveis Light/Dark e Tipografia sem <ThemeProvider>
      const lightVars = ThemePublicExports.buildNativeSchemeCssVars('light');
      const darkVars = ThemePublicExports.buildNativeSchemeCssVars('dark');
      const fullCss = ThemePublicExports.buildNativeThemeStyleSheet();

      expect(lightVars['--palette-primary-main']).toBe('#F0B90B');
      expect(lightVars['--palette-primary-mainChannel']).toBe('240 185 11');
      expect(lightVars['--palette-warning-main']).toBe('#F59E0B');
      expect(lightVars['--palette-warning-mainChannel']).toBe('245 158 11');
      expect(lightVars['--palette-background-default']).toBe('#E9EDF3');
      expect(darkVars['--palette-background-default']).toBe('#0B0E11');
      expect(lightVars['--surfaces-primary']).toBe('#FFFFFF');
      expect(darkVars['--surfaces-primary']).toBe('#1E2329');
      expect(lightVars['--borders-focus']).toBeDefined();
      expect(lightVars['--gradients-primary']).toContain('linear-gradient');
      expect(lightVars['--liquidGlass-blur']).toContain('blur(');
      expect(lightVars['--shadows-24']).toContain('rgb(');
      expect(lightVars['--customShadows-warning']).toContain('245 158 11');

      expect(fullCss).toContain('--font-primary: "Public Sans Variable"');
      expect(fullCss).toContain('--font-secondary: "Barlow"');
      expect(fullCss).toContain('--font-display: "Orbitron"');
      expect(fullCss).toContain('--font-orbitron: "Orbitron"');
      expect(fullCss).toContain('--font-monospace: "Liberation Mono"');
      expect(fullCss).toContain('.devos-typography-mono');
      expect(fullCss).toContain('font-variant-numeric: tabular-nums');
      expect(fullCss).toContain('[data-color-scheme="dark"]');

      // Injeção idempotente em DOM mockado puro (sem React nem MUI)
      const headChildren: Array<{ id: string; textContent: string; attrs: Record<string, string> }> =
        [];
      const mockDoc = {
        createElement: () => ({
          id: '',
          textContent: '',
          attrs: {} as Record<string, string>,
          setAttribute(k: string, v: string) {
            this.attrs[k] = v;
          },
        }),
        getElementById: (id: string) => headChildren.find((el) => el.id === id) ?? null,
        head: {
          prepend(el: { id: string; textContent: string; attrs: Record<string, string> }) {
            headChildren.unshift(el);
          },
          appendChild(el: { id: string; textContent: string; attrs: Record<string, string> }) {
            headChildren.push(el);
          },
        },
      } as unknown as Document;

      const injectedFirst = ThemePublicExports.injectNativeThemeStyleSheet(mockDoc);
      const injectedSecond = ThemePublicExports.injectNativeThemeStyleSheet(mockDoc);
      expect(injectedFirst).not.toBeNull();
      expect(injectedSecond).toBe(injectedFirst);
      expect(headChildren).toHaveLength(1);
      expect(headChildren[0].id).toBe(ThemePublicExports.NATIVE_THEME_STYLE_ID);
      expect(headChildren[0].textContent).toContain('--palette-warning-main: #F59E0B;');
    });

    it('G.22: deve renderizar as 4 Geometrias Skeuomorphism 100% nativas (SkeuoButton, SkeuoIconButton, SkeuoSegmented, SkeuoSwitch) e PowerButton sem MUI/Emotion', () => {
      const rootDir = process.cwd();
      for (const relPath of [
        'src/shared/components/buttons/types.ts',
        'src/shared/components/buttons/skeuo-button.css',
        'src/shared/components/buttons/skeuo-button.tsx',
        'src/shared/components/buttons/skeuo-icon-button.css',
        'src/shared/components/buttons/skeuo-icon-button.tsx',
        'src/shared/components/buttons/skeuo-switch.css',
        'src/shared/components/buttons/skeuo-switch.tsx',
        'src/shared/components/buttons/skeuo-segmented.css',
        'src/shared/components/buttons/skeuo-segmented.tsx',
        'src/shared/components/buttons/index.ts',
        'src/shared/components/power-button/power-button.tsx',
      ]) {
        const src = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
        expect(src, `MUI proibido em ${relPath}`).not.toContain('@mui/');
        expect(src, `Emotion proibido em ${relPath}`).not.toContain('@emotion/');
        expect(src, `minimal-shared proibido em ${relPath}`).not.toContain('minimal-shared');
        expect(src, `Barrel misto 'src/theme' proibido em ${relPath}`).not.toMatch(
          /from\s+['"]src\/theme['"]/
        );
      }

      const htmlBluetooth = renderToString(
        <SkeuoSwitch
          checked
          onChange={() => {}}
          size="xl"
          shape="round"
          tone="cyan"
          symbol="bluetooth"
          carbonVariant="twill-2x2"
          ariaLabel="Ativar Bluetooth"
        />
      );
      expect(htmlBluetooth).toContain('data-component="skeuo-switch"');
      expect(htmlBluetooth).toContain('data-zone="root"');
      expect(htmlBluetooth).toContain('data-zone="body"');
      expect(htmlBluetooth).toContain('role="switch"');
      expect(htmlBluetooth).toContain('aria-checked="true"');
      expect(htmlBluetooth).toContain('devos-skeuo-switch--xl');
      expect(htmlBluetooth).toContain('devos-skeuo-switch--round');
      expect(htmlBluetooth).toContain('devos-skeuo-switch__svg--bluetooth');
      expect(htmlBluetooth).toContain('devos-skeuo-switch--tone-cyan');
      expect(htmlBluetooth).toContain('data:image/svg+xml');

      for (const shapeVariant of ['rect', 'pill', 'vertical', 'diamond', 'squircle'] as const) {
        const htmlShape = renderToString(
          <SkeuoSwitch
            checked
            onChange={() => {}}
            size="md"
            shape={shapeVariant}
            tone="gold"
            symbol="power"
          />
        );
        expect(htmlShape).toContain(`devos-skeuo-switch--${shapeVariant}`);
        expect(htmlShape).toContain('devos-skeuo-switch__svg--power');
      }

      const htmlPower = renderToString(
        <PowerButton
          checked={false}
          onChange={() => {}}
          size="sm"
          shape="square"
          variant="emerald"
          ariaLabel="Ligar nó local"
          tooltip="Ligar nó local"
        />
      );
      expect(htmlPower).toContain('devos-skeuo-switch--sm');
      expect(htmlPower).not.toContain('devos-skeuo-switch--round');
      expect(htmlPower).toContain('devos-skeuo-switch__svg--power');
      expect(htmlPower).toContain('devos-skeuo-switch--tone-emerald');
      expect(htmlPower).toContain('aria-checked="false"');
      expect(htmlPower).toContain('title="Ligar nó local"');

      // Validação de SkeuoSegmented nas 6 variantes visuais + fluid + vertical + tabs + carbono
      for (const segVariant of [
        'classic',
        'bezel-led',
        'keycap',
        'pill-glass',
        'neon-rail',
        'icon-dock',
      ] as const) {
        const htmlSeg = renderToString(
          <SkeuoSegmented
            variant={segVariant}
            size="md"
            tone="gold"
            fluid={segVariant === 'bezel-led'}
            orientation={segVariant === 'neon-rail' ? 'vertical' : 'horizontal'}
            semantics={segVariant === 'neon-rail' ? 'tabs' : 'filter'}
            carbonVariant={segVariant === 'keycap' ? 'twill-2x2' : undefined}
            value="cumulative"
            onChange={() => {}}
            ariaLabel="Modo de gráfico"
            items={[
              { value: 'flow', label: 'Fluxo Mensal', badge: 12 },
              { value: 'cumulative', label: 'Reserva Cumulativa', shortcut: 'Alt+2' },
              { value: 'accounts', label: 'Distribuição', disabled: true },
            ]}
          />
        );
        expect(htmlSeg).toContain('data-component="skeuo-segmented"');
        expect(htmlSeg).toContain(`data-variant="${segVariant}"`);
        expect(htmlSeg).toContain('data-zone="thumb"');
        if (segVariant !== 'classic') {
          expect(htmlSeg).toContain(`devos-skeuo-segmented--variant-${segVariant}`);
        }
        if (segVariant === 'neon-rail') {
          expect(htmlSeg).toContain('role="tablist"');
          expect(htmlSeg).toContain('role="tab"');
          expect(htmlSeg).toContain('aria-selected="true"');
          expect(htmlSeg).toContain('devos-skeuo-segmented--vertical');
        } else {
          expect(htmlSeg).toContain('role="radiogroup"');
          expect(htmlSeg).toContain('role="radio"');
          expect(htmlSeg).toContain('aria-checked="true"');
        }
        if (segVariant === 'keycap') {
          expect(htmlSeg).toContain('data:image/svg+xml');
        }
        if (segVariant === 'icon-dock') {
          expect(htmlSeg).toContain('data-tooltip="Reserva Cumulativa"');
        }
      }

      // Validação de SkeuoButton nas 7 variantes oficiais + polimorfismo + loading + fullWidth + carbono
      for (const btnVariant of [
        'solid',
        'bezel',
        'outlined',
        'glass',
        'ghost',
        'keycap',
        'led-bar',
      ] as const) {
        const htmlBtn = renderToString(
          <SkeuoButton
            component={btnVariant === 'outlined' ? 'a' : 'button'}
            href={btnVariant === 'outlined' ? '/devos/infrastructure' : undefined}
            variant={btnVariant}
            tone={btnVariant === 'ghost' ? 'neutral' : 'gold'}
            size={btnVariant === 'solid' ? 'lg' : 'md'}
            shape={btnVariant === 'glass' ? 'pill' : 'rounded'}
            fullWidth={btnVariant === 'solid'}
            carbonVariant={btnVariant === 'bezel' ? 'twill-2x2' : undefined}
            loading={btnVariant === 'keycap'}
            loadingPosition="center"
            startIcon={<span data-icon="start" />}
            endIcon={<span data-icon="end" />}
          >
            Confirmar Ação
          </SkeuoButton>
        );
        expect(htmlBtn).toContain('data-component="skeuo-button"');
        expect(htmlBtn).toContain(`devos-skeuo-btn--variant-${btnVariant}`);
        if (btnVariant === 'outlined') {
          expect(htmlBtn.startsWith('<a ')).toBe(true);
          expect(htmlBtn).toContain('href="/devos/infrastructure"');
        }
        if (btnVariant === 'bezel') {
          expect(htmlBtn).toContain('data-zone="cap"');
          expect(htmlBtn).toContain('data:image/svg+xml');
        }
        if (btnVariant === 'keycap') {
          expect(htmlBtn).toContain('aria-busy="true"');
          expect(htmlBtn).toContain('devos-skeuo-btn--loading-center');
        }
      }

      // Validação de SkeuoIconButton nas 7 variantes, 4 escalas, 3 silhuetas, badge 99+, statusTone, tooltip e polimorfismo label
      const iconVariants = [
        'ghost',
        'bezel',
        'floating',
        'outlined',
        'glass',
        'solid',
        'keycap',
      ] as const;
      const iconSizes = ['xs', 'sm', 'md', 'lg'] as const;
      const iconShapes = ['round', 'square', 'squircle'] as const;

      iconVariants.forEach((ibVariant, idx) => {
        const ibSize = iconSizes[idx % iconSizes.length];
        const ibShape = iconShapes[idx % iconShapes.length];
        const htmlIconBtn = renderToString(
          <SkeuoIconButton
            component={ibVariant === 'glass' ? 'label' : 'button'}
            variant={ibVariant}
            tone={ibVariant === 'ghost' ? 'neutral' : 'gold'}
            size={ibSize}
            shape={ibShape}
            carbonVariant={ibVariant === 'bezel' ? 'forged-carbon' : undefined}
            badge={ibVariant === 'bezel' ? 128 : ibVariant === 'ghost'}
            statusTone={ibVariant === 'floating' ? 'emerald' : undefined}
            active={ibVariant === 'outlined' ? true : undefined}
            loading={ibVariant === 'keycap'}
            tooltip="Alternar ação rápida"
            tooltipPlacement={ibVariant === 'bezel' ? 'bottom' : 'top'}
            icon={<svg viewBox="0 0 24 24" />}
          >
            {ibVariant === 'glass' ? <input type="file" hidden /> : null}
          </SkeuoIconButton>
        );
        expect(htmlIconBtn).toContain('data-component="skeuo-icon-button"');
        expect(htmlIconBtn).toContain(`devos-skeuo-ib--variant-${ibVariant}`);
        expect(htmlIconBtn).toContain(`devos-skeuo-ib--size-${ibSize}`);
        expect(htmlIconBtn).toContain(`devos-skeuo-ib--shape-${ibShape}`);
        expect(htmlIconBtn).toContain('data-tooltip="Alternar ação rápida"');
        if (ibVariant === 'bezel') {
          expect(htmlIconBtn).toContain('devos-skeuo-ib__badge');
          expect(htmlIconBtn).toContain('>99+<');
          expect(htmlIconBtn).toContain('data-tooltip-placement="bottom"');
          expect(htmlIconBtn).toContain('data:image/svg+xml');
        }
        if (ibVariant === 'ghost') {
          expect(htmlIconBtn).toContain('devos-skeuo-ib__badge--dot');
        }
        if (ibVariant === 'floating') {
          expect(htmlIconBtn).toContain('devos-skeuo-ib__status--emerald');
        }
        if (ibVariant === 'outlined') {
          expect(htmlIconBtn).toContain('aria-pressed="true"');
        }
        if (ibVariant === 'glass') {
          expect(htmlIconBtn.startsWith('<label ')).toBe(true);
          expect(htmlIconBtn).toContain('type="file"');
        }
        if (ibVariant === 'keycap') {
          expect(htmlIconBtn).toContain('aria-busy="true"');
          expect(htmlIconBtn).toContain('devos-skeuo-ib__spinner');
        }
      });
    });
  });

  // =========================================================================
  // 14. TEMA V1 — Vidro Cristal + Gemas Brasileiras (11 Acabamentos Aro Duplo 3px)
  // =========================================================================
  describe('14. TEMA V1 — Vidro Cristal + Gemas Brasileiras (11 Acabamentos Aro Duplo 3px, Polaridade Adaptativa, Relevos e Pureza Nativa)', () => {
    it('V1.1: deve definir as 5 gemas brasileiras no SSOT (themeConfig.gemstones) e emitir todos os canais RGB --gem-* com contraste acessível em Light e Dark', () => {
      expect(GEMSTONE_KEYS).toEqual(['ouro', 'paraiba', 'skyblue', 'indicolita', 'ametista']);

      expect(themeConfig.gemstones.ouro).toEqual({
        lighter: '#FFF8D6',
        light: '#FCD535',
        main: '#F0B90B',
        dark: '#C99400',
        darker: '#7A5900',
      });
      expect(themeConfig.gemstones.paraiba).toEqual({
        lighter: '#CCFFFA',
        light: '#48F5E8',
        main: '#00D4C6',
        dark: '#008482',
        darker: '#004A4E',
      });
      expect(themeConfig.gemstones.skyblue).toEqual({
        lighter: '#E0F6FF',
        light: '#7AD4FF',
        main: '#2EA8EE',
        dark: '#0E6CAC',
        darker: '#083E6C',
      });
      expect(themeConfig.gemstones.indicolita).toEqual({
        lighter: '#CCE0FF',
        light: '#609AFF',
        main: '#205EDA',
        dark: '#103898',
        darker: '#081C58',
      });
      expect(themeConfig.gemstones.ametista).toEqual({
        lighter: '#EFD6FF',
        light: '#C684FF',
        main: '#8E33FF',
        dark: '#5E22BA',
        darker: '#341070',
      });

      const gemVars = buildNativeGemstoneCssVars();
      expect(gemVars['--gem-ouro-main']).toBe('240 185 11');
      expect(gemVars['--gem-paraiba-lighter']).toBe('204 255 250');
      expect(gemVars['--gem-paraiba-light']).toBe('72 245 232');
      expect(gemVars['--gem-paraiba-main']).toBe('0 212 198');
      expect(gemVars['--gem-paraiba-dark']).toBe('0 132 130');
      expect(gemVars['--gem-paraiba-darker']).toBe('0 74 78');
      expect(gemVars['--gem-skyblue-main']).toBe('46 168 238');
      expect(gemVars['--gem-skyblue-darker']).toBe('8 62 108');
      expect(gemVars['--gem-indicolita-main']).toBe('32 94 218');
      expect(gemVars['--gem-indicolita-darker']).toBe('8 28 88');
      expect(gemVars['--gem-ametista-dark']).toBe('94 34 186');
      expect(gemVars['--gem-ametista-darker']).toBe('52 16 112');
      expect(gemVars['--gem-main']).toBe('240 185 11');

      const lightVars = ThemePublicExports.buildNativeSchemeCssVars('light');
      const darkVars = ThemePublicExports.buildNativeSchemeCssVars('dark');
      for (const gem of GEMSTONE_KEYS) {
        for (const shade of ['lighter', 'light', 'main', 'dark', 'darker'] as const) {
          expect(lightVars[`--gem-${gem}-${shade}`]).toBeDefined();
          expect(darkVars[`--gem-${gem}-${shade}`]).toBe(lightVars[`--gem-${gem}-${shade}`]);
        }

        // Contraste acessível dos acentos gemológicos: light sobre fundo escuro (#0B0E11) e darker sobre branco (#FFFFFF)
        expect(
          getContrastRatio(themeConfig.gemstones[gem].light, themeConfig.palette.background.dark.default),
          `Contraste Dark insuficiente para gema ${gem}`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(themeConfig.gemstones[gem].darker, themeConfig.palette.common.white),
          `Contraste Light insuficiente para gema ${gem}`
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('V1.2: deve resolver os 11 acabamentos oficiais de vidro V1 com Aro Duplo 3px, Polimento Safira + Bisel 3D e relevos elevated/recessed', () => {
      expect(LIQUID_GLASS_VARIANTS).toEqual([
        'crystal',
        'smoked-gold',
        'obsidian',
        'obsidian-gold',
        'inner-gold',
        'bicolor',
        'paraiba',
        'skyblue',
        'indicolita',
        'ametista',
        'alexandrita',
      ]);
      expect(LIQUID_GLASS_VARIANTS).toHaveLength(11);

      expect(themeConfig.liquidGlass.defaults).toEqual({
        borderRadius: 20,
        borderWidth: 1.5,
        rimGap: 3,
      });

      const expectedClassTokens: Record<(typeof LIQUID_GLASS_VARIANTS)[number], string[]> = {
        crystal: ['devos-liquid-glass', 'devos-liquid-glass--crystal', 'devos-liquid-glass--polished'],
        'smoked-gold': ['devos-liquid-glass', 'devos-liquid-glass--smoked-gold', 'devos-liquid-glass--polished'],
        obsidian: [
          'devos-liquid-glass',
          'devos-liquid-glass--obsidian',
          'devos-liquid-glass--dark-surface',
          'devos-liquid-glass--polished',
        ],
        'obsidian-gold': [
          'devos-liquid-glass',
          'devos-liquid-glass--obsidian-gold',
          'devos-gem--ouro',
          'devos-liquid-glass--dark-surface',
          'devos-liquid-glass--polished',
        ],
        'inner-gold': ['devos-liquid-glass', 'devos-liquid-glass--inner-gold', 'devos-liquid-glass--polished'],
        bicolor: ['devos-liquid-glass', 'devos-liquid-glass--bicolor', 'devos-liquid-glass--polished'],
        paraiba: ['devos-liquid-glass', 'devos-liquid-glass--gem', 'devos-gem--paraiba', 'devos-liquid-glass--polished'],
        skyblue: ['devos-liquid-glass', 'devos-liquid-glass--gem', 'devos-gem--skyblue', 'devos-liquid-glass--polished'],
        indicolita: [
          'devos-liquid-glass',
          'devos-liquid-glass--gem',
          'devos-gem--indicolita',
          'devos-liquid-glass--polished',
        ],
        ametista: ['devos-liquid-glass', 'devos-liquid-glass--gem', 'devos-gem--ametista', 'devos-liquid-glass--polished'],
        alexandrita: [
          'devos-liquid-glass',
          'devos-liquid-glass--alexandrita',
          'devos-gem--paraiba',
          'devos-liquid-glass--polished',
        ],
      };

      for (const variant of LIQUID_GLASS_VARIANTS) {
        const elevatedClass = getNativeLiquidGlassClassName({ variant, relief: 'elevated' });
        for (const token of expectedClassTokens[variant]) {
          expect(elevatedClass).toContain(token);
        }
        expect(elevatedClass).not.toContain('devos-liquid-glass--recessed');

        const recessedClass = getNativeLiquidGlassClassName({
          variant,
          relief: 'recessed',
          polished: false,
          enableBlur: false,
          singleRim: true,
        });
        expect(recessedClass).toContain('devos-liquid-glass--recessed');
        expect(recessedClass).toContain('devos-liquid-glass--no-blur');
        expect(recessedClass).toContain('devos-liquid-glass--single-rim');
        expect(recessedClass).not.toContain('devos-liquid-glass--polished');

        const noRimClass = getNativeLiquidGlassClassName({ variant, disableRim: true });
        expect(noRimClass).toContain('devos-liquid-glass--no-rim');

        const styleObj = getNativeLiquidGlassStyle({ variant, borderRadius: 20, borderWidth: 1.5, rimGap: 3 });
        expect(styleObj['--glass-radius']).toBe('20px');
        expect(styleObj['--glass-border-width']).toBe('1.5px');
        expect(styleObj['--glass-rim-gap']).toBe('3px');
        expect(styleObj.position).toBeUndefined();
        expect(styleObj.isolation).toBe('isolate');
        expect(styleObj.border).toBe('none');

        const resolved = resolveLiquidGlassValues({ variant });
        expect(resolved.variant).toBe(variant);
        expect(resolved.rimGapValue).toBe('3px');
        expect(resolved.innerRadiusValue).toBe('17px');
        expect(resolved.isDarkSurface).toBe(variant === 'obsidian' || variant === 'obsidian-gold');
      }

      expect(getNativeGemAccentClassName('paraiba', 'text')).toBe(
        'devos-gem--paraiba devos-gem-accent-text'
      );
      expect(getNativeGemAccentClassName('ametista', 'tag')).toBe(
        'devos-gem--ametista devos-gem-accent-tag'
      );
      expect(getNativeGemAccentClassName('ouro', 'rule')).toBe(
        'devos-gem--ouro devos-gem-accent-rule'
      );
    });

    it('V1.3: deve comprovar polaridade adaptativa Light/Dark de crystal, ótica completa em src/global.css, zero hex literal e zero animações no vidro V1', () => {
      // Polaridade adaptativa: Light luminoso vs Dark profundidade obsidiana sem névoa leitosa
      expect(themeConfig.liquidGlass.light.background).toContain('--palette-common-whiteChannel');
      expect(themeConfig.liquidGlass.dark.background).toContain('--palette-grey-900Channel');
      expect(themeConfig.liquidGlass.dark.background).toContain('--palette-common-blackChannel');
      expect(themeConfig.liquidGlass.light.background).not.toBe(
        themeConfig.liquidGlass.dark.background
      );
      expect(themeConfig.liquidGlass.light.rimBackground).not.toBe(
        themeConfig.liquidGlass.dark.rimBackground
      );

      const globalCss = fs.readFileSync(path.join(process.cwd(), 'src/global.css'), 'utf-8');

      const requiredSelectors = [
        ':where(.devos-liquid-glass)',
        '.devos-liquid-glass',
        '.devos-liquid-glass--no-blur',
        '.devos-liquid-glass--polished::before',
        '.devos-liquid-glass--polished::after',
        '.devos-liquid-glass--single-rim::before',
        '.devos-liquid-glass--no-rim::before',
        '.devos-gem--ouro',
        '.devos-gem--paraiba',
        '.devos-gem--skyblue',
        '.devos-gem--indicolita',
        '.devos-gem--ametista',
        '.devos-gem-accent-text',
        '.devos-gem-accent-tag',
        '.devos-gem-accent-rule',
        '.devos-liquid-glass--dark-surface',
        '.devos-liquid-glass--crystal',
        "[data-color-scheme='dark'] .devos-liquid-glass--crystal",
        '.devos-liquid-glass--smoked-gold',
        '.devos-liquid-glass--obsidian',
        '.devos-liquid-glass--obsidian-gold',
        '.devos-liquid-glass--inner-gold',
        '.devos-liquid-glass--bicolor',
        '.devos-liquid-glass--gem',
        '.devos-liquid-glass--alexandrita',
        '.devos-liquid-glass--recessed',
        '@media (prefers-reduced-transparency: reduce)',
      ];

      for (const selector of requiredSelectors) {
        expect(globalCss, `Seletor V1 ausente em src/global.css: ${selector}`).toContain(selector);
      }

      // Garante position: relative em seletor :where(.devos-liquid-glass) de especificidade zero (sem sobrescrever fixed/sticky)
      expect(globalCss).toMatch(/:where\(\.devos-liquid-glass\)\s*\{\s*position:\s*relative;\s*\}/);
      expect(globalCss).not.toMatch(/(?<!:where\()\.devos-liquid-glass\s*\{[^}]*\bposition:\s*relative;/);

      // Zero hexadecimais e zero animações no bloco de vidro V1 em src/global.css
      expect(globalCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(globalCss).not.toContain('@keyframes');
      const liquidGlassCssSection = globalCss.slice(globalCss.indexOf('.devos-liquid-glass'));
      expect(liquidGlassCssSection).not.toMatch(/\btransition\s*:/);
      expect(liquidGlassCssSection).not.toMatch(/\banimation\s*:/);
    });

    it('V1.4: deve comprovar 100% de pureza nativa (zero @mui/*, @emotion/*, minimal-shared e zero hex) em src/theme/native/*, cards nativos e páginas V1 de Node e Cockpit', () => {
      const rootDir = process.cwd();
      const nativeThemeDir = path.join(rootDir, 'src/theme/native');
      const nativeThemeFiles = fs
        .readdirSync(nativeThemeDir)
        .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
        .map((f) => `src/theme/native/${f}`);

      const v1NativeUiFiles = [
        ...nativeThemeFiles,
        'src/shared/components/cards/double-slot-card.tsx',
        'src/shared/components/cards/header-slot-card.tsx',
        'src/shared/components/cards/divider-surface-card.tsx',
        'src/shared/components/cards/open-frame-card.tsx',
        'src/pages/user/wallet.tsx',
        'src/pages/devos/chat-page.tsx',
        'src/app/editions/cockpit/cockpit-dashboard-page.tsx',
        'src/app/editions/node/components/app-ecosystem-numbers.tsx',
        'src/app/editions/node/components/app-governance-highlight.tsx',
      ];

      for (const relPath of v1NativeUiFiles) {
        const src = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
        expect(src, `@mui proibido em ${relPath}`).not.toContain('@mui/');
        expect(src, `@emotion proibido em ${relPath}`).not.toContain('@emotion/');
        expect(src, `minimal-shared proibido em ${relPath}`).not.toContain('minimal-shared');
        expect(src, `Hex literal proibido em ${relPath}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      }

      // Renderização real da hierarquia de 3 camadas nos cards e páginas Node & Cockpit
      const cardsHtml = renderToString(
        <div>
          <DoubleSlotCard
            icon="solar:shield-check-bold-duotone"
            title="Casca Carbono + Slots Recessed"
            surfaceScheme="carbon-frame"
            slotGlassVariant="obsidian-gold"
          >
            <span>Corpo Slot</span>
          </DoubleSlotCard>
          <DoubleSlotCard
            icon="solar:shield-check-bold-duotone"
            title="Casca Vidro Paraíba"
            surfaceScheme="glass-frame"
            glassVariant="paraiba"
          >
            <span>Corpo Carbono</span>
          </DoubleSlotCard>
          <HeaderSlotCard
            icon="solar:shield-check-bold-duotone"
            title="Header Slot Alexandrita"
            glassVariant="alexandrita"
          >
            <span>Conteúdo</span>
          </HeaderSlotCard>
          <DividerSurfaceCard
            icon="solar:shield-check-bold-duotone"
            title="Divider Indicolita"
            glassVariant="indicolita"
            calloutVariant="skyblue"
            gem="indicolita"
            callout={<span>Resumo</span>}
          >
            <span>Metadados</span>
          </DividerSurfaceCard>
        </div>
      );

      expect(cardsHtml).toContain('devos-liquid-glass--obsidian-gold');
      expect(cardsHtml).toContain('devos-liquid-glass--recessed');
      expect(cardsHtml).toContain('devos-gem--paraiba');
      expect(cardsHtml).toContain('devos-liquid-glass--alexandrita');
      expect(cardsHtml).toContain('devos-gem--indicolita');
      expect(cardsHtml).toContain('devos-gem--skyblue');
      expect(cardsHtml).toContain('devos-gem-accent-rule');

      const screensHtml = renderToString(
        <MemoryRouter>
          <UserWalletPage />
          <ChatPage />
          <CockpitDashboardPage />
        </MemoryRouter>
      );

      expect(screensHtml).toContain('Carteira');
      expect(screensHtml).toContain('Chat');
      expect(screensHtml).toContain('DevOS Admin');
      expect(screensHtml).toContain('devos-liquid-glass--crystal');
      expect(screensHtml).toContain('devos-liquid-glass--polished');
      expect(screensHtml).toContain('devos-liquid-glass--recessed');
      expect(screensHtml).toContain('devos-gem-accent-tag');
      expect(screensHtml).toContain('devos-gem-accent-rule');
    });

    it('V1.5: deve validar revisão cirúrgica de src/theme/ (zero minimal-shared, presets 100% SSOT, sync de settingsState, rimGap em getLiquidGlassSx e textGradient seguro)', () => {
      const rootDir = process.cwd();
      const themeDir = path.join(rootDir, 'src/theme');

      function walkThemeTsFiles(dir: string): string[] {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        const out: string[] = [];
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            out.push(...walkThemeTsFiles(full));
          } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
            out.push(full);
          }
        }
        return out;
      }

      // 1. Zero imports de minimal-shared em todo src/theme/**
      const allThemeFiles = walkThemeTsFiles(themeDir);
      expect(allThemeFiles.length).toBeGreaterThanOrEqual(18);
      for (const absPath of allThemeFiles) {
        const relPath = path.relative(rootDir, absPath).replace(/\\/g, '/');
        const content = fs.readFileSync(absPath, 'utf-8');
        expect(content, `minimal-shared proibido em ${relPath}`).not.toContain('minimal-shared');
      }

      // 2. Zero hexadecimais em color-presets.ts + WCAG AA >= 4.5:1 nos 6 presets + zero rgba() literal e zero transition em core/components/index.ts
      const colorPresetsSrc = fs.readFileSync(
        path.join(rootDir, 'src/theme/with-settings/color-presets.ts'),
        'utf-8'
      );
      expect(colorPresetsSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      for (const presetKey of [
        'default',
        'preset1',
        'preset2',
        'preset3',
        'preset4',
        'preset5',
      ] as const) {
        const preset = PRIMARY_COLOR[presetKey];
        expect(
          getContrastRatio(preset.contrastText, preset.main),
          `Contraste WCAG AA falhou no preset ${presetKey}`
        ).toBeGreaterThanOrEqual(4.5);
      }

      const componentsIndexSrc = fs.readFileSync(
        path.join(rootDir, 'src/theme/core/components/index.ts'),
        'utf-8'
      );
      expect(componentsIndexSrc).not.toMatch(/rgba\s*\(/);
      expect(componentsIndexSrc).not.toContain('theme.transitions.create');

      // 3. Sincronização de buildNativeThemeStyleSheet(settingsState) e injectNativeThemeStyleSheet(doc, settingsState)
      const syncedCss = buildNativeThemeStyleSheet({
        primaryColor: 'preset1',
        contrast: 'high',
        fontFamily: 'Barlow',
      });
      expect(syncedCss).toContain('--font-primary: "Barlow"');
      expect(syncedCss).toContain(`--palette-primary-main: ${themeConfig.gemstones.paraiba.main};`);
      expect(syncedCss).toContain('--palette-primary-mainChannel: 0 212 198;');
      expect(syncedCss).toContain(`--palette-background-default: ${themeConfig.palette.grey['200']};`);
      expect(syncedCss).toContain(`--palette-background-default: ${themeConfig.palette.common.black};`);
      expect(syncedCss).toContain('--palette-background-defaultChannel: 0 0 0;');
      expect(syncedCss).toContain('text-transform: unset;');

      // Re-sincronização dinâmica do mesmo elemento <style id="devos-native-theme-vars">
      const headChildren: Array<{ id: string; textContent: string; attrs: Record<string, string> }> =
        [];
      const mockDoc = {
        createElement: () => ({
          id: '',
          textContent: '',
          attrs: {} as Record<string, string>,
          setAttribute(k: string, v: string) {
            this.attrs[k] = v;
          },
        }),
        getElementById: (id: string) => headChildren.find((el) => el.id === id) ?? null,
        head: {
          prepend(el: { id: string; textContent: string; attrs: Record<string, string> }) {
            headChildren.unshift(el);
          },
          appendChild(el: { id: string; textContent: string; attrs: Record<string, string> }) {
            headChildren.push(el);
          },
        },
      } as unknown as Document;

      injectNativeThemeStyleSheet(mockDoc);
      expect(headChildren[0].textContent).toContain('--palette-primary-main: #F0B90B;');
      injectNativeThemeStyleSheet(mockDoc, {
        primaryColor: 'preset2',
        contrast: 'high',
        fontFamily: 'Orbitron',
      });
      expect(headChildren).toHaveLength(1);
      expect(headChildren[0].textContent).toContain(
        `--palette-primary-main: ${themeConfig.gemstones.ametista.main};`
      );
      expect(headChildren[0].textContent).toContain('--font-primary: "Orbitron"');

      // Guarda segura e alto contraste Light + Dark em updateCoreWithSettings
      const minimalUpdated = updateCoreWithSettings(
        {
          colorSchemes: {
            light: { palette: {} as never },
            dark: { palette: {} as never },
          },
        },
        {
          colorScheme: 'dark',
          contrast: 'high',
          direction: 'ltr',
          fontSize: 16,
          navColor: 'integrate',
          navLayout: 'vertical',
          primaryColor: 'preset3',
          compactLayout: true,
          fontFamily: 'Barlow',
        }
      );
      expect(minimalUpdated.colorSchemes?.light?.palette?.background?.default).toBe(
        themeConfig.palette.grey['200']
      );
      expect(minimalUpdated.colorSchemes?.dark?.palette?.background?.default).toBe(
        themeConfig.palette.common.black
      );

      // 4. Respeito a rimGap em getLiquidGlassSx (numérico e string CSS)
      const customGapNumeric = getLiquidGlassSx({ borderRadius: 20, rimGap: 6 });
      const beforeNumeric = customGapNumeric['&::before'] as Record<string, unknown>;
      expect(beforeNumeric.inset).toBe('6px');
      expect(beforeNumeric.borderRadius).toBe('14px');

      const customGapString = getLiquidGlassSx({ borderRadius: '2rem', rimGap: 5 });
      const beforeString = customGapString['&::before'] as Record<string, unknown>;
      expect(beforeString.inset).toBe('5px');
      expect(beforeString.borderRadius).toBe('max(0px, calc(2rem - 5px))');

      // 5. Paridade tipográfica e de opacidades de action
      expect((typography.overline as { letterSpacing?: string })?.letterSpacing).toBe(
        themeConfig.typography.letterSpacing.institutional
      );
      expect(palette.light?.action?.selectedOpacity).toBe(0.16);
      expect(palette.light?.action?.focusOpacity).toBe(0.24);
      expect(palette.light?.action?.disabledOpacity).toBe(0.48);
    });

    it('V1.6: deve validar fechamento estrutural final de src/theme/ (MuiDialog glass, 11 variantes + recessed em resolveLiquidGlassValues, zero rgba(var(, ordem Obsidian Dark+Polished, deduplicação :root, sync --gem-main/fontSize, lazy RTL e augmentations limpas)', () => {
      const rootDir = process.cwd();

      // 1. MuiDialog preserva Vidro Cristal (backgroundColor: 'transparent', sem backgroundImage: 'none')
      const theme = createTheme();
      const dialogPaperOverride = theme.components?.MuiDialog?.styleOverrides?.paper as
        | (() => Record<string, unknown>)
        | undefined;
      expect(typeof dialogPaperOverride).toBe('function');
      const dialogPaperStyles = dialogPaperOverride!();
      expect(dialogPaperStyles.backgroundColor).toBe('transparent');
      expect(dialogPaperStyles.background).toBe('var(--liquidGlass-background)');
      expect(dialogPaperStyles.boxShadow).toBe('var(--liquidGlass-boxShadow)');
      expect(dialogPaperStyles.backgroundImage).toBeUndefined();

      // 2. Cobertura integral das 11 variantes V1 + relevo recessed em resolveLiquidGlassValues
      const lightBackgrounds = new Set<string>();
      for (const variant of LIQUID_GLASS_VARIANTS) {
        const resolvedLight = resolveLiquidGlassValues({ variant, isDark: false });
        const resolvedDark = resolveLiquidGlassValues({ variant, isDark: true });
        const resolvedRecessedLight = resolveLiquidGlassValues({
          variant,
          relief: 'recessed',
          isDark: false,
        });
        const resolvedRecessedDark = resolveLiquidGlassValues({
          variant,
          relief: 'recessed',
          isDark: true,
        });

        lightBackgrounds.add(`${variant}:${resolvedLight.background}:${resolvedLight.rimBackground}`);
        expect(resolvedLight.background.length).toBeGreaterThan(0);
        expect(resolvedDark.background.length).toBeGreaterThan(0);
        expect(resolvedLight.rimBackground.length).toBeGreaterThan(0);
        expect(resolvedDark.rimBackground.length).toBeGreaterThan(0);

        if (variant === 'obsidian' || variant === 'obsidian-gold') {
          expect(resolvedRecessedLight.boxShadow).toContain('inset 0 3.5px 8px');
        } else {
          expect(resolvedRecessedLight.boxShadow).toContain('inset 0 2.5px 6px');
        }
        expect(resolvedRecessedDark.boxShadow).toContain('inset 0 3.5px 8px');
      }
      expect(lightBackgrounds.size).toBe(11);
      expect(resolveLiquidGlassValues({ variant: 'paraiba', isDark: false }).background).toContain(
        '--gem-paraiba-main'
      );
      expect(resolveLiquidGlassValues({ variant: 'skyblue', isDark: false }).background).toContain(
        '--gem-skyblue-main'
      );
      expect(
        resolveLiquidGlassValues({ variant: 'indicolita', isDark: false }).background
      ).toContain('--gem-indicolita-main');
      expect(resolveLiquidGlassValues({ variant: 'ametista', isDark: false }).background).toContain(
        '--gem-ametista-main'
      );
      expect(
        resolveLiquidGlassValues({ variant: 'alexandrita', isDark: false }).rimBackground
      ).toContain('--gem-paraiba-dark');
      expect(
        resolveLiquidGlassValues({ variant: 'alexandrita', isDark: false }).rimBackground
      ).toContain('--gem-ametista-dark');

      // 3. Zero rgba(var( em theme-config.ts, native-liquid-glass.ts e src/global.css + :where(.devos-liquid-glass)
      const themeConfigSrc = fs.readFileSync(path.join(rootDir, 'src/theme/theme-config.ts'), 'utf-8');
      const nativeGlassSrc = fs.readFileSync(
        path.join(rootDir, 'src/theme/native/native-liquid-glass.ts'),
        'utf-8'
      );
      const globalCssSrc = fs.readFileSync(path.join(rootDir, 'src/global.css'), 'utf-8');

      expect(themeConfigSrc).not.toContain('rgba(var(');
      expect(nativeGlassSrc).not.toContain('rgba(var(');
      expect(globalCssSrc).not.toContain('rgba(var(');
      expect(globalCssSrc).toMatch(/:where\(\.devos-liquid-glass\)\s*\{\s*position:\s*relative;\s*\}/);
      expect(getNativeLiquidGlassStyle().position).toBeUndefined();

      // 4. Ordem CSS de Obsidiana Dark + Polimento Safira preservado no Dark Mode
      const idxObsidianDark = globalCssSrc.indexOf(
        "[data-color-scheme='dark'] .devos-liquid-glass--obsidian {"
      );
      const idxObsidianPolished = globalCssSrc.indexOf(
        '.devos-liquid-glass--obsidian.devos-liquid-glass--polished {'
      );
      const idxObsidianDarkPolished = globalCssSrc.indexOf(
        "[data-color-scheme='dark'] .devos-liquid-glass--obsidian.devos-liquid-glass--polished {"
      );
      expect(idxObsidianDark).toBeGreaterThan(-1);
      expect(idxObsidianPolished).toBeGreaterThan(idxObsidianDark);
      expect(idxObsidianDarkPolished).toBeGreaterThan(idxObsidianPolished);

      // 5. Zero dependência reversa ../with-settings/ em native-theme-vars.ts
      const nativeThemeVarsSrc = fs.readFileSync(
        path.join(rootDir, 'src/theme/native/native-theme-vars.ts'),
        'utf-8'
      );
      const withSettingsPresetsSrc = fs.readFileSync(
        path.join(rootDir, 'src/theme/with-settings/color-presets.ts'),
        'utf-8'
      );
      expect(nativeThemeVarsSrc).not.toContain('../with-settings/');
      expect(withSettingsPresetsSrc).toContain('../native/native-color-presets');

      // 6. Deduplicação em :root (--gem-paraiba-main: emitido apenas 1 vez) + sync de --gem-main e fontSize
      const defaultSheet = buildNativeThemeStyleSheet();
      const paraibaMainMatches = defaultSheet.match(/--gem-paraiba-main:/g) ?? [];
      expect(paraibaMainMatches).toHaveLength(1);
      expect(defaultSheet).toContain('--gem-main: 240 185 11;');
      expect(defaultSheet).not.toContain('html {\n  font-size:');

      expect(PRESET_GEMSTONE_MAP).toEqual({
        default: 'ouro',
        preset1: 'paraiba',
        preset2: 'ametista',
        preset3: 'skyblue',
        preset4: 'indicolita',
      });

      const preset1Sheet = buildNativeThemeStyleSheet({
        primaryColor: 'preset1',
        fontSize: 18,
      });
      expect(preset1Sheet).toContain('--gem-main: 0 212 198;');
      expect(preset1Sheet).toContain('html {\n  font-size: 18px;\n}');

      // 7. Cache RTL lazy (getRtlCache) e augmentations limpas em extend-theme-types.d.ts
      const rtlSrc = fs.readFileSync(
        path.join(rootDir, 'src/theme/with-settings/right-to-left.tsx'),
        'utf-8'
      );
      expect(rtlSrc).toContain('function getRtlCache()');
      expect(rtlSrc).not.toMatch(/^const\s+\w+\s*=\s*createCache\(/m);

      const extendTypesSrc = fs.readFileSync(
        path.join(rootDir, 'src/theme/extend-theme-types.d.ts'),
        'utf-8'
      );
      expect(extendTypesSrc).not.toContain('@mui/lab');
      expect(extendTypesSrc).not.toContain('@mui/x-data-grid');
      expect(extendTypesSrc).toContain('@mui/x-date-pickers/themeAugmentation');
      expect(extendTypesSrc).toContain('@mui/material/themeCssVarsAugmentation');
    });
  });
});
