import type {
  ThemeGemstoneKey,
  ThemeColorPreset,
  PaletteColorNoChannels,
} from './native-types';

import { themeConfig } from '../theme-config';

// ----------------------------------------------------------------------
// DEVOS DESKTOP — NATIVE COLOR PRESETS (100% SSOT, ZERO LITERAL COLORS)
// ----------------------------------------------------------------------

export const PRESET_GEMSTONE_MAP: Partial<Record<ThemeColorPreset, ThemeGemstoneKey>> = {
  default: 'ouro',
  preset1: 'paraiba',
  preset2: 'ametista',
  preset3: 'skyblue',
  preset4: 'indicolita',
};

export const primaryColorPresets: Record<ThemeColorPreset, PaletteColorNoChannels> = {
  default: {
    ...themeConfig.gemstones.ouro,
    contrastText: themeConfig.palette.primary.contrastText,
  },
  preset1: {
    ...themeConfig.gemstones.paraiba,
    contrastText: themeConfig.palette.info.contrastText,
  },
  preset2: {
    ...themeConfig.gemstones.ametista,
    contrastText: themeConfig.palette.secondary.contrastText,
  },
  preset3: {
    ...themeConfig.gemstones.skyblue,
    contrastText: themeConfig.palette.info.contrastText,
  },
  preset4: {
    ...themeConfig.gemstones.indicolita,
    contrastText: themeConfig.palette.common.white,
  },
  preset5: {
    ...themeConfig.palette.error,
  },
};

export const PRIMARY_COLOR = primaryColorPresets;
