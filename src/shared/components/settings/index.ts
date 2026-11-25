import type { Direction } from '@mui/material/styles';
import type { ThemeColorScheme } from 'src/theme/types';

import React, { useMemo, useState, useContext, useCallback, createContext } from 'react';

import { useColorScheme } from '@mui/material/styles';

import { themeConfig } from 'src/theme/theme-config';

// ----------------------------------------------------------------------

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

export type SettingsContextValue = {
  state: SettingsState;
  canReset: boolean;
  onReset: () => void;
  setState: (updateValue: Partial<SettingsState>) => void;
  setField: (name: keyof SettingsState | string, updateValue: any) => void;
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

export function readPersistedMuiMode(): ThemeColorScheme {
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
    try {
      const stored = globalThis.localStorage.getItem(themeConfig.modeStorageKey);
      if (stored === 'dark' || stored === 'light') {
        return stored;
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }
  return themeConfig.defaultMode;
}

export function writePersistedMuiMode(nextMode: ThemeColorScheme): void {
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
    try {
      globalThis.localStorage.setItem(themeConfig.modeStorageKey, nextMode);
    } catch {
      // Ignore storage errors
    }
  }
  if (
    typeof globalThis !== 'undefined' &&
    'document' in globalThis &&
    globalThis.document?.documentElement
  ) {
    globalThis.document.documentElement.setAttribute('data-color-scheme', nextMode);
  }
}

const fallbackContextValue: SettingsContextValue = {
  state: defaultSettingsState,
  canReset: false,
  onReset: () => {
    writePersistedMuiMode(themeConfig.defaultMode);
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
  openDrawer: false,
  onCloseDrawer: () => {},
  onToggleDrawer: () => {},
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
 * Garante que `useColorScheme()` do MUI seja a única fonte de verdade e persistência
 * (`modeStorageKey: 'theme-mode'`) para `light | dark`, eliminando duplicação de estado.
 */
export function SettingsThemeBridge({
  children,
  structuralState,
  onUpdateStructuralState,
}: SettingsThemeBridgeProps) {
  const { mode, systemMode, setMode } = useColorScheme();
  const [openDrawer, setOpenDrawer] = useState(false);

  const resolvedMode: ThemeColorScheme = useMemo(() => {
    const active = mode === 'system' ? systemMode : mode;
    if (active === 'dark' || active === 'light') {
      return active;
    }
    return readPersistedMuiMode();
  }, [mode, systemMode]);

  const state: SettingsState = useMemo(
    () => ({
      ...defaultSettingsState,
      ...structuralState,
      colorScheme: resolvedMode,
    }),
    [structuralState, resolvedMode]
  );

  const setState = useCallback(
    (updateValue: Partial<SettingsState>) => {
      if (updateValue.colorScheme === 'light' || updateValue.colorScheme === 'dark') {
        setMode(updateValue.colorScheme);
        writePersistedMuiMode(updateValue.colorScheme);
      }

      const restStructural = omitColorScheme(updateValue);
      if (Object.keys(restStructural).length > 0) {
        onUpdateStructuralState((prev) => ({
          ...prev,
          ...restStructural,
        }));
      }
    },
    [onUpdateStructuralState, setMode]
  );

  const setField = useCallback(
    (name: keyof SettingsState | string, updateValue: any) => {
      setState({ [name]: updateValue } as Partial<SettingsState>);
    },
    [setState]
  );

  const onReset = useCallback(() => {
    setMode(themeConfig.defaultMode);
    writePersistedMuiMode(themeConfig.defaultMode);
    onUpdateStructuralState(omitColorScheme(defaultSettingsState));
  }, [onUpdateStructuralState, setMode]);

  const canReset = useMemo(
    () =>
      state.colorScheme !== defaultSettingsState.colorScheme ||
      state.direction !== defaultSettingsState.direction ||
      state.contrast !== defaultSettingsState.contrast ||
      state.primaryColor !== defaultSettingsState.primaryColor ||
      state.fontFamily !== defaultSettingsState.fontFamily ||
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
      openDrawer,
      onCloseDrawer,
      onToggleDrawer,
    }),
    [state, canReset, onReset, setState, setField, openDrawer, onCloseDrawer, onToggleDrawer]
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
    state: {
      ...defaultSettingsState,
      colorScheme: readPersistedMuiMode(),
    },
  };
}
