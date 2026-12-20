import type { IntroPhase } from './console-intro-canvas';
import type { ThemeDirection, ThemeColorScheme } from 'src/theme/native';

import { themeConfig } from 'src/theme/theme-config';

import { CometRibbon } from '../comet-ribbon';
import { ConsoleIntroAudio } from './console-intro-audio';
import { createConsoleIntroEngine } from './console-intro-canvas';

// ----------------------------------------------------------------------
// Controlador Nativo Pré-React de Tema e Splash Inicial (Zero React / Zero MUI)
// ----------------------------------------------------------------------

export const SETTINGS_STORAGE_KEY = 'devos-settings-v1';
export const SETTINGS_STORAGE_VERSION = 1;

export type SettingsState = {
  colorScheme?: ThemeColorScheme;
  direction?: ThemeDirection;
  fontFamily?: string;
  contrast?: 'default' | 'high';
  primaryColor?: 'default' | 'preset1' | 'preset2' | 'preset3' | 'preset4' | 'preset5';
  fontSize?: number;
  navColor?: 'integrate' | 'apparent';
  navLayout?: 'vertical' | 'horizontal' | 'mini';
  compactLayout?: boolean;
};

export type PersistedSettingsEnvelope = {
  version: number;
  state: SettingsState;
};

export const defaultSettingsState: SettingsState = {
  colorScheme: themeConfig.defaultMode,
  direction: themeConfig.direction,
  fontFamily: themeConfig.typography.fontFamilies.primary,
  contrast: 'default',
  primaryColor: 'default',
  fontSize: 16,
  navColor: 'integrate',
  navLayout: 'vertical',
  compactLayout: false,
};

export function omitColorScheme(
  settings: Partial<SettingsState>
): Omit<SettingsState, 'colorScheme'> {
  const copy: Partial<SettingsState> = { ...settings };
  delete copy.colorScheme;
  return copy;
}

function hasLocalStorage(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    'localStorage' in globalThis &&
    Boolean(globalThis.localStorage)
  );
}

export function applyDomColorScheme(mode: ThemeColorScheme): void {
  if (
    typeof globalThis !== 'undefined' &&
    'document' in globalThis &&
    globalThis.document?.documentElement
  ) {
    globalThis.document.documentElement.setAttribute('data-color-scheme', mode);
  }
}

export function readPersistedMuiMode(): ThemeColorScheme {
  if (hasLocalStorage()) {
    try {
      const stored = globalThis.localStorage.getItem(themeConfig.modeStorageKey);
      if (stored === 'dark' || stored === 'light') {
        return stored;
      }
      const rawEnvelope = globalThis.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (rawEnvelope) {
        const parsed = JSON.parse(rawEnvelope) as Partial<PersistedSettingsEnvelope> &
          Partial<SettingsState>;
        const candidate = parsed?.state?.colorScheme ?? parsed?.colorScheme;
        if (candidate === 'dark' || candidate === 'light') {
          return candidate;
        }
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }
  return themeConfig.defaultMode;
}

/**
 * Valida, higieniza e migra configurações provenientes do localStorage ou de atualizações parciais.
 */
export function parseAndValidateSettings(
  raw: unknown,
  fallbackColorScheme: ThemeColorScheme = themeConfig.defaultMode
): SettingsState {
  const source =
    raw && typeof raw === 'object'
      ? ('state' in (raw as Record<string, unknown>) &&
        typeof (raw as Record<string, unknown>).state === 'object' &&
        (raw as Record<string, unknown>).state !== null
        ? ((raw as PersistedSettingsEnvelope).state as Record<string, unknown>)
        : (raw as Record<string, unknown>))
      : {};

  const rawScheme = source.colorScheme;
  const colorScheme: ThemeColorScheme =
    rawScheme === 'dark' || rawScheme === 'light' ? rawScheme : fallbackColorScheme;

  const rawDirection = source.direction;
  const direction: ThemeDirection =
    rawDirection === 'rtl' || rawDirection === 'ltr'
      ? rawDirection
      : defaultSettingsState.direction!;

  const rawContrast = source.contrast;
  const contrast: 'default' | 'high' =
    rawContrast === 'high' || rawContrast === 'hight' ? 'high' : 'default';

  const primaryColor = 'default' as const;

  const rawFontFamily = source.fontFamily;
  const fontFamily: string =
    typeof rawFontFamily === 'string' && rawFontFamily.trim().length > 0
      ? rawFontFamily.trim()
      : defaultSettingsState.fontFamily!;

  const rawFontSize = source.fontSize;
  const fontSize: number =
    typeof rawFontSize === 'number' &&
      Number.isFinite(rawFontSize) &&
      rawFontSize >= 12 &&
      rawFontSize <= 24
      ? rawFontSize
      : defaultSettingsState.fontSize!;

  const rawNavColor = source.navColor;
  const navColor: 'integrate' | 'apparent' =
    rawNavColor === 'apparent' || rawNavColor === 'integrate'
      ? rawNavColor
      : defaultSettingsState.navColor!;

  const rawNavLayout = source.navLayout;
  const navLayout: 'vertical' | 'horizontal' | 'mini' =
    rawNavLayout === 'horizontal' || rawNavLayout === 'mini' || rawNavLayout === 'vertical'
      ? rawNavLayout
      : defaultSettingsState.navLayout!;

  const rawCompactLayout = source.compactLayout;
  const compactLayout: boolean =
    typeof rawCompactLayout === 'boolean'
      ? rawCompactLayout
      : defaultSettingsState.compactLayout!;

  return {
    colorScheme,
    direction,
    fontFamily,
    contrast,
    primaryColor,
    fontSize,
    navColor,
    navLayout,
    compactLayout,
  };
}

export function writePersistedMuiMode(nextMode: ThemeColorScheme): void {
  const validMode: ThemeColorScheme =
    nextMode === 'dark' || nextMode === 'light' ? nextMode : themeConfig.defaultMode;

  if (hasLocalStorage()) {
    try {
      const currentMode = globalThis.localStorage.getItem(themeConfig.modeStorageKey);
      if (currentMode !== validMode) {
        globalThis.localStorage.setItem(themeConfig.modeStorageKey, validMode);
      }

      const existingRaw = globalThis.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (existingRaw) {
        const validated = parseAndValidateSettings(JSON.parse(existingRaw), validMode);
        const updatedEnvelope: PersistedSettingsEnvelope = {
          version: SETTINGS_STORAGE_VERSION,
          state: { ...validated, colorScheme: validMode },
        };
        const serialized = JSON.stringify(updatedEnvelope);
        if (existingRaw !== serialized) {
          globalThis.localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  applyDomColorScheme(validMode);
}

export function writePersistedSettings(nextState: Partial<SettingsState>): SettingsState {
  const fallbackScheme = readPersistedMuiMode();
  const validated = parseAndValidateSettings(
    { ...defaultSettingsState, ...nextState },
    nextState.colorScheme === 'dark' || nextState.colorScheme === 'light'
      ? nextState.colorScheme
      : fallbackScheme
  );

  if (hasLocalStorage()) {
    try {
      const currentMode = globalThis.localStorage.getItem(themeConfig.modeStorageKey);
      if (currentMode !== validated.colorScheme) {
        globalThis.localStorage.setItem(themeConfig.modeStorageKey, validated.colorScheme!);
      }

      const envelope: PersistedSettingsEnvelope = {
        version: SETTINGS_STORAGE_VERSION,
        state: validated,
      };
      const serialized = JSON.stringify(envelope);
      const existingRaw = globalThis.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (existingRaw !== serialized) {
        globalThis.localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
      }
    } catch {
      // Ignore storage errors
    }
  }

  applyDomColorScheme(validated.colorScheme!);
  return validated;
}

export function readPersistedSettings(): SettingsState {
  const modeFromKey = readPersistedMuiMode();

  if (hasLocalStorage()) {
    try {
      const rawEnvelope = globalThis.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (rawEnvelope !== null) {
        const parsed = JSON.parse(rawEnvelope);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Formato inválido em devos-settings-v1');
        }
        const validated = parseAndValidateSettings(parsed, modeFromKey);
        const rawModeKey = globalThis.localStorage.getItem(themeConfig.modeStorageKey);
        const finalScheme: ThemeColorScheme =
          rawModeKey === 'dark' || rawModeKey === 'light' ? rawModeKey : validated.colorScheme!;

        const finalState: SettingsState = { ...validated, colorScheme: finalScheme };

        const normalizedEnvelope: PersistedSettingsEnvelope = {
          version: SETTINGS_STORAGE_VERSION,
          state: finalState,
        };
        const serialized = JSON.stringify(normalizedEnvelope);
        if (rawEnvelope !== serialized) {
          globalThis.localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
        }
        if (rawModeKey !== finalScheme) {
          globalThis.localStorage.setItem(themeConfig.modeStorageKey, finalScheme);
        }
        return finalState;
      }
    } catch {
      const recovered: SettingsState = {
        ...defaultSettingsState,
        colorScheme: modeFromKey,
      };
      try {
        globalThis.localStorage.setItem(
          SETTINGS_STORAGE_KEY,
          JSON.stringify({ version: SETTINGS_STORAGE_VERSION, state: recovered })
        );
        globalThis.localStorage.setItem(themeConfig.modeStorageKey, modeFromKey);
      } catch {
        // Ignore storage errors
      }
      return recovered;
    }
  }

  return {
    ...defaultSettingsState,
    colorScheme: modeFromKey,
  };
}

/**
 * Sincroniza o atributo `data-color-scheme` no `documentElement` antes da montagem do React
 * ou remoção do `#devos-initial-splash`, prevenindo FOUC sem violar `script-src 'self'`.
 */
export function initializeThemeBeforeBoot(): ThemeColorScheme {
  const persisted = readPersistedSettings();
  const initialMode: ThemeColorScheme =
    persisted.colorScheme === 'dark' || persisted.colorScheme === 'light'
      ? persisted.colorScheme
      : themeConfig.defaultMode;
  applyDomColorScheme(initialMode);
  return initialMode;
}

export type SplashFontReadyStatus = 'loaded' | 'timeout' | 'fallback';

/**
 * Coordena o carregamento determinístico da fonte Orbitron no splash inicial com timeout máximo
 * (default 150ms), garantindo que o aplicativo nunca fique bloqueado e marcando o estado no DOM.
 */
export async function ensureSplashFontReady(
  timeoutMs = 150
): Promise<SplashFontReadyStatus> {
  const splashEl =
    typeof globalThis !== 'undefined' && 'document' in globalThis
      ? globalThis.document?.getElementById?.('devos-initial-splash')
      : null;

  const fontSet =
    typeof globalThis !== 'undefined' &&
      'document' in globalThis &&
      globalThis.document &&
      'fonts' in globalThis.document
      ? (
        globalThis.document as Document & {
          fonts?: { load?: (font: string) => Promise<unknown[]> };
        }
      ).fonts
      : undefined;

  if (!fontSet || typeof fontSet.load !== 'function') {
    splashEl?.setAttribute('data-splash-font-state', 'fallback');
    return 'fallback';
  }

  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

  try {
    const loadPromise = fontSet
      .load('800 13px "Orbitron"')
      .then(() => 'loaded' as const)
      .catch(() => 'fallback' as const);

    const timeoutPromise = new Promise<'timeout'>((resolve) => {
      timeoutHandle = setTimeout(() => resolve('timeout'), Math.max(1, timeoutMs));
    });

    const result = await Promise.race([loadPromise, timeoutPromise]);
    const finalAttr = result === 'loaded' ? 'loaded' : 'fallback';
    splashEl?.setAttribute('data-splash-font-state', finalAttr);
    return result;
  } finally {
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
    }
  }
}

/**
 * Inicializa o controlador do `#devos-initial-splash` de forma 100% compatível com CSP `script-src 'self'`,
 * garantindo que `data-color-scheme` já esteja aplicado ao `document.documentElement` antes do fade-out.
 */
export function initNativeSplashController(): {
  dismiss: () => void;
  updateStage: (stageText: string, targetPercent?: number) => void;
} {
  initializeThemeBeforeBoot();

  if (typeof globalThis === 'undefined' || !('document' in globalThis) || !globalThis.document) {
    return {
      dismiss: () => { },
      updateStage: () => { },
    };
  }

  const doc = globalThis.document;
  const bar = doc.getElementById('splash-progress-bar') as HTMLElement | null;
  const counter = doc.getElementById('splash-progress-counter') as HTMLElement | null;
  const label = doc.getElementById('splash-stage-label') as HTMLElement | null;
  const cometRoot = doc.getElementById('devos-comet-loader') as HTMLElement | null;
  const splash = doc.getElementById('devos-initial-splash') as HTMLElement | null;
  const skipBtn = doc.getElementById('splash-skip-button') as HTMLElement | null;
  const audioBtn = doc.getElementById('splash-audio-button') as HTMLElement | null;
  const splashCanvas = doc.getElementById('devos-splash-canvas') as HTMLCanvasElement | null;

  const ribbon =
    cometRoot && typeof cometRoot.querySelector === 'function'
      ? new CometRibbon(cometRoot)
      : null;

  const introEngine =
    splashCanvas && typeof splashCanvas.getContext === 'function'
      ? createConsoleIntroEngine(splashCanvas, { progress: 0, phase: 'gold', exiting: false })
      : null;

  const introAudio = splash ? new ConsoleIntroAudio(false) : null;
  const MODULE_THRESHOLDS = [18, 36, 54, 72, 88, 100];

  let progress = 0;
  let completedAudioModules = 0;
  let isDismissed = false;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  let dismissCleanupTimer: ReturnType<typeof setTimeout> | null = null;

  const syncAudioButtonLabel = () => {
    if (!audioBtn || !introAudio) return;
    const isMuted = introAudio.isMuted();
    audioBtn.textContent = isMuted ? 'Som Mudo' : 'Som ON';
    audioBtn.setAttribute?.('aria-pressed', String(!isMuted));
  };

  syncAudioButtonLabel();
  introAudio?.playBootChord();

  const syncSplashPhase = () => {
    const phase = cometRoot?.dataset?.phase ?? cometRoot?.getAttribute?.('data-phase') ?? 'gold';
    const complete =
      cometRoot?.dataset?.complete ??
      cometRoot?.getAttribute?.('data-complete') ??
      (progress >= 100 ? 'true' : 'false');
    const error = cometRoot?.dataset?.error ?? cometRoot?.getAttribute?.('data-error') ?? 'false';

    if (splash && typeof splash.setAttribute === 'function') {
      splash.setAttribute('data-phase', phase);
      splash.setAttribute('data-complete', complete);
      splash.setAttribute('data-error', error);
    }

    if (introEngine) {
      let enginePhase: IntroPhase = 'gold';
      if (error === 'true') enginePhase = 'error';
      else if (complete === 'true' || progress >= 100) enginePhase = 'complete';
      else if (phase === 'ssi') enginePhase = 'ssi';
      introEngine.update({ progress, phase: enginePhase });
    }

    if (introAudio && error !== 'true') {
      const doneCount = MODULE_THRESHOLDS.filter((t) => progress >= t).length;
      if (doneCount > completedAudioModules) {
        completedAudioModules = doneCount;
        if (progress >= 100) {
          introAudio.playReadyChime();
        } else {
          introAudio.playModuleTick(doneCount - 1);
        }
      }
    }
  };

  const setProgress = (val: number) => {
    if (!Number.isFinite(val)) return;
    progress = Math.min(Math.max(val, 0), 100);
    if (ribbon) {
      ribbon.setProgress(progress);
      syncSplashPhase();
      return;
    }
    if (bar) bar.style.width = `${progress}%`;
    if (counter) counter.textContent = `${progress}%`;
    syncSplashPhase();
  };

  const updateStage = (stageText: string, targetPercent?: number) => {
    if (isDismissed) return;
    if (typeof targetPercent === 'number' && Number.isFinite(targetPercent) && targetPercent > progress) {
      setProgress(targetPercent);
    }
    if (!ribbon && label && stageText) {
      label.textContent = stageText;
    }
  };

  // Ritmo cerimonial (~3.0s até 92%) para que os 6 módulos e a transição SSI sejam apreciados
  const stepTimer = setInterval(() => {
    if (!isDismissed && progress < 92) {
      progress = Math.min(92, progress + 2);
      setProgress(progress);
      if (!ribbon) {
        if (progress < 25) {
          if (label) label.textContent = 'VALIDANDO AMBIENTE DE SEGURANÇA...';
        } else if (progress < 55) {
          if (label) label.textContent = 'VERIFICANDO DISPONIBILIDADE DO COFRE LOCAL...';
        } else if (progress < 80) {
          if (label) label.textContent = 'VERIFICANDO CONECTIVIDADE COM A REDE IPFS...';
        } else if (label) {
          label.textContent = 'PREPARANDO AMBIENTE DE OPERAÇÃO...';
        }
      }
    }
  }, 65);

  const handleToggleAudio = () => {
    if (!introAudio || isDismissed) return;
    const nextMuted = !introAudio.isMuted();
    introAudio.setMuted(nextMuted);
    syncAudioButtonLabel();
    if (!nextMuted) {
      introAudio.playModuleTick(3);
    }
  };

  const handleEscapeKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      dismiss();
    }
  };

  const releaseWindowHooks = () => {
    if (typeof window === 'undefined') return;
    const win = window as Window & {
      __DEVOS_UPDATE_SPLASH_STAGE__?: (text: string, targetPercent?: number) => void;
      __DEVOS_FINISH_SPLASH__?: () => void;
    };
    win.__DEVOS_UPDATE_SPLASH_STAGE__ = () => { };
    win.__DEVOS_FINISH_SPLASH__ = () => { };
  };

  const dismiss = () => {
    if (isDismissed) return;
    isDismissed = true;
    clearInterval(stepTimer);
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    if (dismissCleanupTimer !== null) {
      clearTimeout(dismissCleanupTimer);
      dismissCleanupTimer = null;
    }

    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('keydown', handleEscapeKey);
    }
    if (skipBtn && typeof skipBtn.removeEventListener === 'function') {
      skipBtn.removeEventListener('click', dismiss);
    }
    if (audioBtn && typeof audioBtn.removeEventListener === 'function') {
      audioBtn.removeEventListener('click', handleToggleAudio);
    }

    if (!doc.documentElement.getAttribute('data-color-scheme')) {
      initializeThemeBeforeBoot();
    }

    if (!ribbon && label) {
      label.textContent = 'SISTEMA PRONTO. LIBERANDO ACESSO À SESSÃO...';
    }
    setProgress(100);
    releaseWindowHooks();

    if (splash) {
      splash.setAttribute?.('data-complete', 'true');
      splash.setAttribute?.('data-exiting', 'true');
      introEngine?.update({ progress: 100, phase: 'complete', exiting: true });
      splash.style.opacity = '0';
      splash.style.pointerEvents = 'none';
      dismissCleanupTimer = setTimeout(() => {
        dismissCleanupTimer = null;
        introEngine?.destroy();
        introAudio?.destroy();
        ribbon?.destroy();
        if (splash.parentNode) {
          splash.parentNode.removeChild(splash);
        }
      }, 480);
    } else {
      introEngine?.destroy();
      introAudio?.destroy();
      ribbon?.destroy();
    }

    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent === 'function'
    ) {
      window.dispatchEvent(new CustomEvent('devos:splash-dismissed'));
    }
  };

  if (typeof window !== 'undefined') {
    const win = window as Window & {
      __DEVOS_UPDATE_SPLASH_STAGE__?: (text: string, targetPercent?: number) => void;
      __DEVOS_FINISH_SPLASH__?: () => void;
    };
    win.__DEVOS_UPDATE_SPLASH_STAGE__ = updateStage;
    win.__DEVOS_FINISH_SPLASH__ = dismiss;

    if (typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', handleEscapeKey);
    }
  }

  if (skipBtn && typeof skipBtn.addEventListener === 'function') {
    skipBtn.addEventListener('click', dismiss);
  }
  if (audioBtn && typeof audioBtn.addEventListener === 'function') {
    audioBtn.addEventListener('click', handleToggleAudio);
  }

  safetyTimer = setTimeout(dismiss, 15000);

  return { dismiss, updateStage };
}
