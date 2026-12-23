import type { ThemeColorPreset, PaletteColorNoChannels } from '../native/native-types';

import { themeConfig } from '../theme-config';

// ----------------------------------------------------------------------
// Presets cromáticos derivados 100% do SSOT (themeConfig.palette & themeConfig.gemstones)
// Zero literais hexadecimais fora de src/theme/theme-config.ts
// ----------------------------------------------------------------------

export type { ThemeColorPreset };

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
