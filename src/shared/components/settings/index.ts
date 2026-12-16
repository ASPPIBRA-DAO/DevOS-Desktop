import type { ThemeColorScheme } from 'src/theme/types';
import type { SettingsState } from './native-boot-splash';

import React, { useMemo, useState, useEffect, useContext, useCallback, createContext } from 'react';

import { useColorScheme } from '@mui/material/styles';

import { themeConfig } from 'src/theme/theme-config';

import {
  omitColorScheme,
  applyDomColorScheme,
  readPersistedMuiMode,
  defaultSettingsState,
  readPersistedSettings,
  writePersistedMuiMode,
  writePersistedSettings,
  parseAndValidateSettings,
} from './native-boot-splash';

export * from './native-boot-splash';

// ----------------------------------------------------------------------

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
