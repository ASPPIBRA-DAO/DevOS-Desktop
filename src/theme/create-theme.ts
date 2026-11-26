import type { Theme, Components } from '@mui/material/styles';
import type { ThemeOptions } from './types';
import type { SettingsState } from 'src/components/settings';

import { ptBR as materialPtBR } from '@mui/material/locale';
import { createTheme as createMuiTheme } from '@mui/material/styles';

import { mixins } from './core/mixins';
import { opacity } from './core/opacity';
import { shadows } from './core/shadows';
import { themeConfig } from './theme-config';
import { components } from './core/components';
import { typography } from './core/typography';
import { customShadows } from './core/custom-shadows';
import { borders, palette, surfaces, liquidGlass } from './core/palette';
import { applySettingsToTheme, applySettingsToComponents } from './with-settings';

// ----------------------------------------------------------------------

export const baseTheme: ThemeOptions = {
  colorSchemes: {
    light: {
      palette: palette.light,
      shadows: shadows.light,
      customShadows: customShadows.light,
      opacity,
      surfaces: surfaces.light,
      borders: borders.light,
      gradients: themeConfig.gradients.light,
      liquidGlass: liquidGlass.light,
    },
    dark: {
      palette: palette.dark,
      shadows: shadows.dark,
      customShadows: customShadows.dark,
      opacity,
      surfaces: surfaces.dark,
      borders: borders.dark,
      gradients: themeConfig.gradients.dark,
      liquidGlass: liquidGlass.dark,
    },
  },
  mixins,
  components,
  typography,
  shape: { borderRadius: 8 },
  direction: themeConfig.direction,
  cssVariables: themeConfig.cssVariables,
  defaultColorScheme: themeConfig.defaultMode,
};

// ----------------------------------------------------------------------

type CreateThemeProps = {
  settingsState?: SettingsState;
  themeOverrides?: ThemeOptions;
  localeComponents?: { components?: Components<Theme> };
};

export function createTheme({
  settingsState,
  themeOverrides = {},
  localeComponents = {},
}: CreateThemeProps = {}): Theme {
  // 1. Update core theme settings (direction, fontFamily, contrast, primaryColor, defaultColorScheme)
  const updatedCore = settingsState ? applySettingsToTheme(baseTheme, settingsState) : baseTheme;

  // 2. Update component settings with non-destructive merge over base components
  const updatedComponents: { components?: Components<Theme> } = settingsState
    ? applySettingsToComponents(settingsState, baseTheme.components)
    : {};

  // 3. Consolidate all options and pt-BR localization into a single ThemeOptions object
  const mergedComponents: Components<Theme> = {
    ...(materialPtBR.components as Components<Theme> | undefined),
    ...baseTheme.components,
    ...updatedComponents.components,
    ...localeComponents.components,
    ...themeOverrides.components,
  };

  const lightSchemeOverride =
    typeof themeOverrides.colorSchemes?.light === 'object'
      ? themeOverrides.colorSchemes.light
      : undefined;
  const darkSchemeOverride =
    typeof themeOverrides.colorSchemes?.dark === 'object'
      ? themeOverrides.colorSchemes.dark
      : undefined;

  const consolidatedThemeOptions: ThemeOptions = {
    ...updatedCore,
    ...themeOverrides,
    colorSchemes: {
      light: {
        ...(typeof updatedCore.colorSchemes?.light === 'object'
          ? updatedCore.colorSchemes.light
          : {}),
        ...lightSchemeOverride,
      },
      dark: {
        ...(typeof updatedCore.colorSchemes?.dark === 'object'
          ? updatedCore.colorSchemes.dark
          : {}),
        ...darkSchemeOverride,
      },
    },
    components: mergedComponents,
  };

  // 4. Invoke createMuiTheme with a single consolidated configuration object
  const theme = createMuiTheme(consolidatedThemeOptions);

  // Attach non-CSS-var visual infrastructure config directly on the theme instance
  theme.liquidGlass = themeOverrides.liquidGlass ?? themeConfig.liquidGlass;

  return theme;
}
