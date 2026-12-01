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

export function getNativeLiquidGlassStyle({
  isDark,
  borderRadius = themeConfig.liquidGlass.defaults.borderRadius,
  enableBlur = true,
}: LiquidGlassOptions = {}): Record<string, string> {
  const radiusValue = typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius;
  const useReactiveCssVars = typeof isDark !== 'boolean';
  const schemeTokens = isDark ? themeConfig.liquidGlass.dark : themeConfig.liquidGlass.light;

  const backgroundValue = useReactiveCssVars
    ? 'var(--liquidGlass-background)'
    : schemeTokens.background;
  const boxShadowValue = useReactiveCssVars
    ? 'var(--liquidGlass-boxShadow)'
    : schemeTokens.boxShadow;
  const blurValue = useReactiveCssVars ? 'var(--liquidGlass-blur)' : themeConfig.liquidGlass.blur;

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
  };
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
  const innerRimBackgroundValue = useReactiveCssVars
    ? 'var(--liquidGlass-innerRimBackground)'
    : schemeTokens.innerRimBackground;

  const innerRadiusValue =
    typeof borderRadius === 'number'
      ? `${Math.max(0, borderRadius - 3)}px`
      : `calc(${borderRadius} - 3px)`;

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

    // Aro refrativo duplo (::before = segunda borda interna 3D, ::after = anel cônico externo -75deg)
    ...(disableRim
      ? {
          '&::before': {
            display: 'none',
          },
          '&::after': {
            display: 'none',
          },
        }
      : {
          '&::before': {
            content: '""',
            position: 'absolute',
            inset: '3px',
            borderRadius: innerRadiusValue,
            padding: bw,
            boxSizing: 'border-box',
            pointerEvents: 'none',
            background: innerRimBackgroundValue,
            WebkitMask:
              'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
            WebkitMaskComposite: 'xor',
            mask: 'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
            maskComposite: 'exclude',
          },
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
