import type { Theme, ThemeProviderProps as MuiThemeProviderProps } from '@mui/material/styles';
import type {} from './extend-theme-types';
import type { ThemeOptions } from './types';
import type { SettingsState } from 'src/components/settings';

import { useMemo, useState } from 'react';

import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider as ThemeVarsProvider } from '@mui/material/styles';

import { useTranslate } from 'src/locales';
import {
  omitColorScheme,
  useSettingsContext,
  SettingsThemeBridge,
  defaultSettingsState,
  readPersistedSettings,
} from 'src/components/settings';

import { themeConfig } from './theme-config';
import { createTheme } from './create-theme';
import { Rtl } from './with-settings/right-to-left';

// ----------------------------------------------------------------------

export type ThemeProviderProps = Partial<MuiThemeProviderProps<Theme>> & {
  themeOverrides?: ThemeOptions;
};

export function ThemeProvider({ themeOverrides, children, ...other }: ThemeProviderProps) {
  const outerSettings = useSettingsContext();
  const { currentLang } = useTranslate();

  const [structuralState, setStructuralState] = useState<Omit<SettingsState, 'colorScheme'>>(() => {
    const persisted = readPersistedSettings();
    return omitColorScheme({
      ...defaultSettingsState,
      ...persisted,
      ...outerSettings.state,
    });
  });

  const initialColorScheme =
    outerSettings.state.colorScheme === 'dark' || outerSettings.state.colorScheme === 'light'
      ? outerSettings.state.colorScheme
      : themeConfig.defaultMode;

  const theme = useMemo(
    () =>
      createTheme({
        settingsState: {
          ...structuralState,
          colorScheme: initialColorScheme,
        },
        localeComponents: currentLang?.systemValue,
        themeOverrides,
      }),
    [structuralState, initialColorScheme, currentLang?.systemValue, themeOverrides]
  );

  return (
    <ThemeVarsProvider
      disableTransitionOnChange
      theme={theme}
      defaultMode={initialColorScheme}
      modeStorageKey={themeConfig.modeStorageKey}
      {...other}
    >
      <CssBaseline />
      <SettingsThemeBridge
        structuralState={structuralState}
        onUpdateStructuralState={setStructuralState}
      >
        <Rtl direction={structuralState.direction || themeConfig.direction}>{children}</Rtl>
      </SettingsThemeBridge>
    </ThemeVarsProvider>
  );
}
