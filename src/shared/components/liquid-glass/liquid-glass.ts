import type { CSSObject } from '@mui/material/styles';

import { themeConfig } from 'src/theme/theme-config';

// ----------------------------------------------------------------------
// Preset oficial — Efeito Vidro Refrativo (Liquid Glass)
// Zero animações, zero @property, compatível com WebKitGTK (Tauri Linux)
// Fonte única de tokens: themeConfig.liquidGlass e CSS Variables (--liquidGlass-*)
// ----------------------------------------------------------------------

export interface LiquidGlassOptions {
  /**
   * Quando omitido (`undefined`), utiliza CSS Variables reativas (`var(--liquidGlass-*)`)
   * que respondem automaticamente a `[data-color-scheme="light" | "dark"]`.
   * Quando booleano explícito (`true | false`), retorna os valores estáticos do esquema solicitado.
   */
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
  isDark,
  borderRadius = themeConfig.liquidGlass.defaults.borderRadius,
  borderWidth = themeConfig.liquidGlass.defaults.borderWidth,
  enableBlur = true,
  disableRim = false,
}: LiquidGlassOptions = {}): CSSObject {
  const radiusValue = typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius;
  const bw = `${borderWidth}px`;
  const useReactiveCssVars = typeof isDark !== 'boolean';
  const schemeTokens = isDark ? themeConfig.liquidGlass.dark : themeConfig.liquidGlass.light;

  const backgroundValue = useReactiveCssVars
    ? 'var(--liquidGlass-background)'
    : schemeTokens.background;
  const boxShadowValue = useReactiveCssVars
    ? 'var(--liquidGlass-boxShadow)'
    : schemeTokens.boxShadow;
  const blurValue = useReactiveCssVars ? 'var(--liquidGlass-blur)' : themeConfig.liquidGlass.blur;
  const rimBackgroundValue = useReactiveCssVars
    ? 'var(--liquidGlass-rimBackground)'
    : schemeTokens.rimBackground;
  const rimBoxShadowValue = useReactiveCssVars
    ? 'var(--liquidGlass-rimBoxShadow)'
    : schemeTokens.rimBoxShadow;

  return {
    position: 'relative',
    borderRadius: radiusValue,
    border: 'none',
    background: backgroundValue,
    boxShadow: boxShadowValue,
    ...(enableBlur && {
      backdropFilter: blurValue,
      WebkitBackdropFilter: blurValue,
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
            background: rimBackgroundValue,
            WebkitMask:
              'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
            WebkitMaskComposite: 'xor',
            mask: 'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
            maskComposite: 'exclude',
            boxShadow: rimBoxShadowValue,
          },
        }),
  };
}
