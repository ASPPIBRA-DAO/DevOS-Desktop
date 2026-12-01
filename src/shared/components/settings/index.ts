import type { Direction } from '@mui/material/styles';
import type { ThemeColorScheme } from 'src/theme/types';

import React, { useMemo, useState, useEffect, useContext, useCallback, createContext } from 'react';

import { useColorScheme } from '@mui/material/styles';

import { themeConfig } from 'src/theme/theme-config';

// ----------------------------------------------------------------------

export const SETTINGS_STORAGE_KEY = 'devos-settings-v1';
export const SETTINGS_STORAGE_VERSION = 1;

export type SettingsState = {
  colorScheme?: ThemeColorScheme;
  direction?: Direction;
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

export type SettingsContextValue = {
  state: SettingsState;
  canReset: boolean;
  onReset: () => void;
  setState: (updateValue: Partial<SettingsState>) => void;
  setField: (name: keyof SettingsState | string, updateValue: any) => void;
  setColorScheme: (nextMode: ThemeColorScheme) => void;
  onToggleColorScheme: () => void;
  openDrawer: boolean;
  onCloseDrawer: () => void;
  onToggleDrawer: () => void;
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
 * - Limita `colorScheme` estritamente aos modos manuais `'light' | 'dark'` (sem `'system'`).
 * - Normaliza valores legados de `primaryColor` (`'preset1'..'preset5'`) para `'default'` (Binance Gold & Carbon).
 * - Normaliza o typo legado `'hight'` em `contrast` para `'high'`.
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
  const direction: Direction =
    rawDirection === 'rtl' || rawDirection === 'ltr' ? rawDirection : defaultSettingsState.direction!;

  const rawContrast = source.contrast;
  const contrast: 'default' | 'high' =
    rawContrast === 'high' || rawContrast === 'hight' ? 'high' : 'default';

  // Política institucional: normaliza qualquer preset legado para 'default' (Binance Gold & Carbon)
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
    typeof rawCompactLayout === 'boolean' ? rawCompactLayout : defaultSettingsState.compactLayout!;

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

      // Se já existir envelope v1 persistido, mantém seu colorScheme sincronizado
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
        // Sincroniza caso a chave espelho 'theme-mode' tenha sido atualizada diretamente
        const rawModeKey = globalThis.localStorage.getItem(themeConfig.modeStorageKey);
        const finalScheme: ThemeColorScheme =
          rawModeKey === 'dark' || rawModeKey === 'light' ? rawModeKey : validated.colorScheme!;

        const finalState: SettingsState = { ...validated, colorScheme: finalScheme };

        // Se havia preset legado ou versão antiga, persiste a versão higienizada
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
      // Recuperação resiliente contra JSON corrompido no localStorage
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
      ? (globalThis.document as Document & {
        fonts?: { load?: (font: string) => Promise<unknown[]> };
      }).fonts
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
  // Garante que o esquema de cor persistido esteja aplicado antes de qualquer transição do splash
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
  const splash = doc.getElementById('devos-initial-splash') as HTMLElement | null;
  const skipBtn = doc.getElementById('splash-skip-button') as HTMLElement | null;

  let progress = 0;
  let isDismissed = false;

  const setProgress = (val: number) => {
    progress = Math.min(Math.max(val, 0), 100);
    if (bar) bar.style.width = `${progress}%`;
    if (counter) counter.textContent = `${progress}%`;
  };

  const updateStage = (stageText: string, targetPercent?: number) => {
    if (isDismissed) return;
    if (label && stageText) label.textContent = stageText;
    if (typeof targetPercent === 'number' && targetPercent > progress) {
      setProgress(targetPercent);
    }
  };

  const stepTimer = setInterval(() => {
    if (!isDismissed && progress < 92) {
      progress += 3;
      setProgress(progress);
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
  }, 45);

  const dismiss = () => {
    if (isDismissed) return;
    isDismissed = true;
    clearInterval(stepTimer);

    // Garante novamente que data-color-scheme está presente antes de iniciar o fade-out
    if (!doc.documentElement.getAttribute('data-color-scheme')) {
      initializeThemeBeforeBoot();
    }

    if (label) label.textContent = 'SISTEMA PRONTO. LIBERANDO ACESSO À SESSÃO...';
    setProgress(100);

    if (splash) {
      splash.style.opacity = '0';
      splash.style.pointerEvents = 'none';
      setTimeout(() => {
        if (splash.parentNode) {
          splash.parentNode.removeChild(splash);
        }
      }, 420);
    }
  };

  if (typeof window !== 'undefined') {
    const win = window as Window & {
      __DEVOS_UPDATE_SPLASH_STAGE__?: (text: string, targetPercent?: number) => void;
      __DEVOS_FINISH_SPLASH__?: () => void;
    };
    win.__DEVOS_UPDATE_SPLASH_STAGE__ = updateStage;
    win.__DEVOS_FINISH_SPLASH__ = dismiss;

    window.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismiss();
      }
    });
  }

  if (skipBtn) {
    skipBtn.addEventListener('click', dismiss);
  }

  setTimeout(dismiss, 4500);

  return { dismiss, updateStage };
}

const fallbackContextValue: SettingsContextValue = {
  state: defaultSettingsState,
  canReset: false,
  onReset: () => {
    writePersistedSettings(defaultSettingsState);
  },
  setState: (updateValue: Partial<SettingsState>) => {
    if (updateValue.colorScheme === 'light' || updateValue.colorScheme === 'dark') {
      writePersistedMuiMode(updateValue.colorScheme);
    }
  },
  setField: (name: keyof SettingsState | string, updateValue: any) => {
    if (name === 'colorScheme' && (updateValue === 'light' || updateValue === 'dark')) {
      writePersistedMuiMode(updateValue);
    }
  },
  setColorScheme: (nextMode: ThemeColorScheme) => {
    if (nextMode === 'light' || nextMode === 'dark') {
      writePersistedMuiMode(nextMode);
    }
  },
  onToggleColorScheme: () => {
    const current = readPersistedMuiMode();
    writePersistedMuiMode(current === 'dark' ? 'light' : 'dark');
  },
  openDrawer: false,
  onCloseDrawer: () => { },
  onToggleDrawer: () => { },
};

export const SettingsContext = createContext<SettingsContextValue | null>(null);

// ----------------------------------------------------------------------

type SettingsThemeBridgeProps = {
  children: React.ReactNode;
  structuralState: Omit<SettingsState, 'colorScheme'>;
  onUpdateStructuralState: React.Dispatch<
    React.SetStateAction<Omit<SettingsState, 'colorScheme'>>
  >;
};

/**
 * Bridge interno montado estritamente DENTRO do `<ThemeVarsProvider>` do MUI.
 * Opera exclusivamente com os dois modos manuais (`'light' | 'dark'`), tendo `state.colorScheme`
 * como fonte única de verdade, `themeConfig.defaultMode` como fallback e `useColorScheme().setMode()`
 * como mecanismo de sincronização com o MUI v9.
 */
export function SettingsThemeBridge({
  children,
  structuralState,
  onUpdateStructuralState,
}: SettingsThemeBridgeProps) {
  const { mode, setMode } = useColorScheme();
  const [openDrawer, setOpenDrawer] = useState(false);
  const [manualColorScheme, setManualColorScheme] = useState<ThemeColorScheme>(() =>
    readPersistedMuiMode()
  );

  const resolvedMode: ThemeColorScheme = useMemo(
    () =>
      manualColorScheme === 'dark' || manualColorScheme === 'light'
        ? manualColorScheme
        : themeConfig.defaultMode,
    [manualColorScheme]
  );

  // Sincroniza o MUI e o atributo DOM na montagem e quando resolvedMode muda
  useEffect(() => {
    if (mode !== resolvedMode) {
      setMode(resolvedMode);
    }
    applyDomColorScheme(resolvedMode);
  }, [mode, resolvedMode, setMode]);

  const state: SettingsState = useMemo(
    () =>
      parseAndValidateSettings(
        {
          ...defaultSettingsState,
          ...structuralState,
          colorScheme: resolvedMode,
        },
        resolvedMode
      ),
    [structuralState, resolvedMode]
  );

  const setColorScheme = useCallback(
    (nextMode: ThemeColorScheme) => {
      const validMode: ThemeColorScheme =
        nextMode === 'dark' || nextMode === 'light' ? nextMode : themeConfig.defaultMode;
      setManualColorScheme(validMode);
      setMode(validMode);
      writePersistedMuiMode(validMode);
    },
    [setMode]
  );

  const onToggleColorScheme = useCallback(() => {
    const nextMode: ThemeColorScheme = resolvedMode === 'dark' ? 'light' : 'dark';
    setColorScheme(nextMode);
  }, [resolvedMode, setColorScheme]);

  const setState = useCallback(
    (updateValue: Partial<SettingsState>) => {
      if (updateValue.colorScheme === 'light' || updateValue.colorScheme === 'dark') {
        setColorScheme(updateValue.colorScheme);
      }

      const restStructural = omitColorScheme(updateValue);
      if (Object.keys(restStructural).length > 0) {
        onUpdateStructuralState((prev) => {
          const merged = parseAndValidateSettings(
            {
              ...defaultSettingsState,
              ...prev,
              ...restStructural,
              colorScheme: resolvedMode,
            },
            resolvedMode
          );
          writePersistedSettings(merged);
          return omitColorScheme(merged);
        });
      }
    },
    [onUpdateStructuralState, resolvedMode, setColorScheme]
  );

  const setField = useCallback(
    (name: keyof SettingsState | string, updateValue: any) => {
      setState({ [name]: updateValue } as Partial<SettingsState>);
    },
    [setState]
  );

  const onReset = useCallback(() => {
    setManualColorScheme(themeConfig.defaultMode);
    setMode(themeConfig.defaultMode);
    writePersistedSettings(defaultSettingsState);
    onUpdateStructuralState(omitColorScheme(defaultSettingsState));
  }, [onUpdateStructuralState, setMode]);

  const canReset = useMemo(
    () =>
      state.colorScheme !== defaultSettingsState.colorScheme ||
      state.direction !== defaultSettingsState.direction ||
      state.contrast !== defaultSettingsState.contrast ||
      state.primaryColor !== defaultSettingsState.primaryColor ||
      state.fontFamily !== defaultSettingsState.fontFamily ||
      state.fontSize !== defaultSettingsState.fontSize ||
      state.navColor !== defaultSettingsState.navColor ||
      state.navLayout !== defaultSettingsState.navLayout ||
      state.compactLayout !== defaultSettingsState.compactLayout,
    [state]
  );

  const onToggleDrawer = useCallback(() => {
    setOpenDrawer((prev) => !prev);
  }, []);

  const onCloseDrawer = useCallback(() => {
    setOpenDrawer(false);
  }, []);

  const contextValue = useMemo<SettingsContextValue>(
    () => ({
      state,
      canReset,
      onReset,
      setState,
      setField,
      setColorScheme,
      onToggleColorScheme,
      openDrawer,
      onCloseDrawer,
      onToggleDrawer,
    }),
    [
      state,
      canReset,
      onReset,
      setState,
      setField,
      setColorScheme,
      onToggleColorScheme,
      openDrawer,
      onCloseDrawer,
      onToggleDrawer,
    ]
  );

  return React.createElement(SettingsContext.Provider, { value: contextValue }, children);
}

// ----------------------------------------------------------------------

export function useSettingsContext(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (context) {
    return context;
  }

  return {
    ...fallbackContextValue,
    state: readPersistedSettings(),
  };
}
