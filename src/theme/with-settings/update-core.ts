import type { ColorSystem } from '@mui/material/styles';
import type { SettingsState } from 'src/components/settings';
import type { ThemeOptions, ThemeColorScheme } from '../types';

import { setFont, hexToRgbChannel, createPaletteChannel } from 'minimal-shared/utils';

import { primaryColorPresets } from './color-presets';
import { createShadowColor } from '../core/custom-shadows';

// ----------------------------------------------------------------------

export function applySettingsToTheme(
  theme: ThemeOptions,
  settingsState?: SettingsState
): ThemeOptions {
  const {
    direction,
    fontFamily,
    colorScheme,
    contrast = 'default',
    primaryColor = 'default',
  } = settingsState ?? {};

  const isHighContrast = contrast === 'high' || (contrast as string) === 'hight';
  const safePresetKey = primaryColor in primaryColorPresets ? primaryColor : 'default';
  const isDefaultPrimaryColor = safePresetKey === 'default';

  const lightPalette = theme.colorSchemes?.light?.palette as ColorSystem['palette'];
  const primaryColorPalette = createPaletteChannel(primaryColorPresets[safePresetKey]);

  const updateColorScheme = (schemeName: ThemeColorScheme) => {
    const currentScheme = theme.colorSchemes?.[schemeName];

    if (!currentScheme) {
      return undefined;
    }

    const updatedPalette = {
      ...(currentScheme.palette || {}),
      ...(!isDefaultPrimaryColor && {
        primary: primaryColorPalette,
      }),
      ...(schemeName === 'light' && {
        background: {
          ...(lightPalette?.background || {}),
          ...(isHighContrast && {
            default: lightPalette.grey[200],
            defaultChannel: hexToRgbChannel(lightPalette.grey[200]),
          }),
        },
      }),
    };

    const updatedCustomShadows = {
      ...(currentScheme.customShadows || {}),
      ...(!isDefaultPrimaryColor && {
        primary: createShadowColor(primaryColorPalette.mainChannel),
      }),
    };

    return {
      ...Object(currentScheme),
      palette: updatedPalette,
      customShadows: updatedCustomShadows,
    };
  };

  const resolvedDefaultScheme: ThemeColorScheme =
    colorScheme === 'dark' || colorScheme === 'light'
      ? colorScheme
      : (theme.defaultColorScheme ?? 'light');

  return {
    ...theme,
    ...(direction && { direction }),
    defaultColorScheme: resolvedDefaultScheme,
    colorSchemes: {
      light: updateColorScheme('light'),
      dark: updateColorScheme('dark'),
    },
    typography: {
      ...(theme.typography || {}),
      ...(fontFamily && { fontFamily: setFont(fontFamily) }),
    },
  };
}

export const updateCoreWithSettings = applySettingsToTheme;

