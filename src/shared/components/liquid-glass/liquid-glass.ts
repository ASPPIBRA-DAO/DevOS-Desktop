import type { CSSObject } from '@mui/material/styles';
import type {
  NativeGemAccentKind,
  NativeLiquidGlassOptions,
  ResolvedLiquidGlassValues,
} from 'src/theme/native/native-liquid-glass';

import { themeConfig } from 'src/theme/theme-config';
import {
  GEMSTONE_KEYS,
  LIQUID_GLASS_VARIANTS,
  resolveLiquidGlassValues,
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native/native-liquid-glass';

// ----------------------------------------------------------------------
// Preset oficial — Efeito Vidro Refrativo V1 (Liquid Glass + Gemas Brasileiras)
// Zero animações, zero @property, compatível com WebKitGTK (Tauri Linux)
// Fonte única de tokens: themeConfig.liquidGlass / themeConfig.gemstones e CSS Variables
// ----------------------------------------------------------------------

export type {
  NativeGemAccentKind,
  NativeLiquidGlassOptions,
  ResolvedLiquidGlassValues,
};

export type LiquidGlassOptions = NativeLiquidGlassOptions;

export {
  GEMSTONE_KEYS,
  LIQUID_GLASS_VARIANTS,
  resolveLiquidGlassValues,
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
};

export function getLiquidGlassSx(options: LiquidGlassOptions = {}): CSSObject {
  const {
    borderRadius = themeConfig.liquidGlass.defaults.borderRadius,
    borderWidth = themeConfig.liquidGlass.defaults.borderWidth,
    rimGap = themeConfig.liquidGlass.defaults.rimGap ?? 3,
    enableBlur = true,
    singleRim = false,
    disableRim = false,
  } = options;

  const resolved = resolveLiquidGlassValues({
    ...options,
    borderRadius,
    borderWidth,
    rimGap,
  });

  const innerRadiusValue =
    typeof borderRadius === 'number'
      ? `${Math.max(0, borderRadius - rimGap)}px`
      : `max(0px, calc(${borderRadius} - ${rimGap}px))`;

  return {
    position: 'relative',
    isolation: 'isolate',
    borderRadius: resolved.borderRadiusValue,
    border: 'none',
    background: resolved.background,
    boxShadow: resolved.boxShadow,
    ...(enableBlur && {
      backdropFilter: resolved.blur,
      WebkitBackdropFilter: resolved.blur,
    }),

    // Aro refrativo duplo V1 (::before = canaleta interna configurável via rimGap, ::after = anel cônico externo -65deg)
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
          '&::before': singleRim
            ? {
                display: 'none',
              }
            : {
                content: '""',
                position: 'absolute',
                inset: `${rimGap}px`,
                borderRadius: innerRadiusValue,
                padding: resolved.borderWidthValue,
                boxSizing: 'border-box',
                pointerEvents: 'none',
                background: resolved.innerRimBackground,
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
            padding: resolved.borderWidthValue,
            boxSizing: 'border-box',
            pointerEvents: 'none',
            background: resolved.rimBackground,
            WebkitMask:
              'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
            WebkitMaskComposite: 'xor',
            mask: 'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
            maskComposite: 'exclude',
            boxShadow: resolved.rimBoxShadow,
          },
        }),
  };
}
