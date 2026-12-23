import type { ColorSystem } from '@mui/material/styles';
import type { SettingsState } from 'src/components/settings';
import type { ThemeOptions, ThemeColorScheme } from '../types';

import { themeConfig } from '../theme-config';
import { primaryColorPresets } from './color-presets';
import { createShadowColor } from '../core/custom-shadows';
import {
  nativeSetFont,
  nativeHexToRgbChannel,
  createNativePaletteChannel,
} from '../native/native-theme-utils';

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

  const isHighContrast = contrast === 'high';
  const safePresetKey = primaryColor in primaryColorPresets ? primaryColor : 'default';
  const isDefaultPrimaryColor = safePresetKey === 'default';

  const lightPalette = theme.colorSchemes?.light?.palette as ColorSystem['palette'] | undefined;
  const darkPalette = theme.colorSchemes?.dark?.palette as ColorSystem['palette'] | undefined;
  const lightHighContrastBg = lightPalette?.grey?.[200] ?? themeConfig.palette.grey['200'];
  const darkHighContrastBg = themeConfig.palette.common.black;
  const primaryColorPalette = createNativePaletteChannel(primaryColorPresets[safePresetKey]);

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
            default: lightHighContrastBg,
            defaultChannel: nativeHexToRgbChannel(lightHighContrastBg),
          }),
        },
      }),
      ...(schemeName === 'dark' && {
        background: {
          ...(darkPalette?.background || {}),
          ...(isHighContrast && {
            default: darkHighContrastBg,
            defaultChannel: nativeHexToRgbChannel(darkHighContrastBg),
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
      ...(fontFamily && { fontFamily: nativeSetFont(fontFamily) }),
    },
  };
}

export const updateCoreWithSettings = applySettingsToTheme;
