import type { CSSObject } from '@mui/material/styles';

import { themeConfig } from 'src/theme/theme-config';

// ----------------------------------------------------------------------
// Preset oficial estático — Efeito Vidro Refrativo (Liquid Glass)
// Zero animações, zero @property, compatível com WebKitGTK (Tauri Linux)
// Fonte única de tokens: themeConfig.liquidGlass (src/theme/theme-config.ts)
// ----------------------------------------------------------------------

export interface LiquidGlassOptions {
  isDark?: boolean;
  /** Raio da borda em px ou string CSS (ex.: 20 ou '999px') */
  borderRadius?: number | string;
  /** Espessura do aro refrativo em px (padrão: 1.5) */
  borderWidth?: number;
  /** Ativa backdrop-filter leve (2px). Desligar em listas longas com scroll. */
  enableBlur?: boolean;
  /** Desativa o aro refrativo em pseudo-elemento ::after quando necessário. */
  disableRim?: boolean;
}

export function getLiquidGlassSx({
  isDark = false,
  borderRadius = themeConfig.liquidGlass.defaults.borderRadius,
  borderWidth = themeConfig.liquidGlass.defaults.borderWidth,
  enableBlur = true,
  disableRim = false,
}: LiquidGlassOptions = {}): CSSObject {
  const radiusValue = typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius;
  const bw = `${borderWidth}px`;
  const schemeTokens = isDark ? themeConfig.liquidGlass.dark : themeConfig.liquidGlass.light;

  return {
    position: 'relative',
    borderRadius: radiusValue,
    border: 'none',
    background: schemeTokens.background,
    boxShadow: schemeTokens.boxShadow,
    ...(enableBlur && {
      backdropFilter: themeConfig.liquidGlass.blur,
      WebkitBackdropFilter: themeConfig.liquidGlass.blur,
    }),

    // Aro refrativo estático (conic-gradient a -75deg vazado via mask-composite)
    ...(disableRim
      ? {
          '&::after': {
            display: 'none',
          },
        }
      : {
          '&::after': {
            content: '""',
            position: 'absolute',
            inset: 0,
            borderRadius: 'inherit',
            padding: bw,
            boxSizing: 'border-box',
            pointerEvents: 'none',
            background: schemeTokens.rimBackground,
            WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
            WebkitMaskComposite: 'xor',
            mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
            maskComposite: 'exclude',
            boxShadow: schemeTokens.rimBoxShadow,
          },
        }),
  };
}
