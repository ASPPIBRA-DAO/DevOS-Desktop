import type {
  ThemeGemstoneKey,
  ThemeColorScheme,
  ThemeColorPreset,
  ThemeGemstoneScale,
  NativeThemeSettingsInput,
} from './native-types';

import { opacity } from '../core/opacity';
import { shadows } from '../core/shadows';
import { themeConfig } from '../theme-config';
import { typographyCssVars } from '../core/typography';
import { primaryColorPresets } from '../with-settings/color-presets';
import { customShadows, createShadowColor } from '../core/custom-shadows';
import { borders, palette, surfaces, gradients, liquidGlass } from '../core/palette';
import {
  nativeSetFont,
  nativePxToRem,
  nativeBreakpointUp,
  nativeHexToRgbChannel,
  createNativePaletteChannel,
} from './native-theme-utils';

// ----------------------------------------------------------------------
// DEVOS DESKTOP — 100% NATIVE CSS VARIABLES & TYPOGRAPHY ENGINE (ZERO EXTERNAL DEPS)
// ----------------------------------------------------------------------

export const NATIVE_THEME_STYLE_ID = 'devos-native-theme-vars';

function flattenTokenRecord(
  prefix: string,
  source: Record<string, unknown>,
  target: Record<string, string>
): void {
  Object.entries(source).forEach(([key, value]) => {
    if (value === undefined || value === null || typeof value === 'function') {
      return;
    }

    const nextKey = `${prefix}-${key}`;

    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (item !== undefined && item !== null) {
          target[`${nextKey}-${index}`] = String(item);
        }
      });
      return;
    }

    if (typeof value === 'object') {
      flattenTokenRecord(nextKey, value as Record<string, unknown>, target);
      return;
    }

    target[nextKey] = String(value);
  });
}

const GEMSTONE_SHADES: ReadonlyArray<keyof ThemeGemstoneScale> = [
  'lighter',
  'light',
  'main',
  'dark',
  'darker',
];

/**
 * Emite os canais RGB gemológicos V1 (`--gem-<nome>-<tom>`) e o padrão institucional (`ouro`)
 * para `--gem-lighter..darker`, derivados 100% do SSOT `themeConfig.gemstones`.
 */
export function buildNativeGemstoneCssVars(): Record<string, string> {
  const gemVars: Record<string, string> = {};
  const entries = Object.entries(themeConfig.gemstones) as Array<
    [ThemeGemstoneKey, ThemeGemstoneScale]
  >;

  entries.forEach(([gemKey, scale]) => {
    GEMSTONE_SHADES.forEach((shade) => {
      gemVars[`--gem-${gemKey}-${shade}`] = nativeHexToRgbChannel(scale[shade]);
    });
  });

  // Padrão institucional: Ouro 24k quando nenhum escopo .devos-gem--* explícito for aplicado
  GEMSTONE_SHADES.forEach((shade) => {
    gemVars[`--gem-${shade}`] = gemVars[`--gem-ouro-${shade}`];
  });

  return gemVars;
}

/**
 * Constrói o mapa completo de CSS Custom Properties canônicas para um esquema ('light' | 'dark'),
 * sincronizado opcionalmente com `settingsState` (`primaryColor`, `contrast === 'high'`).
 */
export function buildNativeSchemeCssVars(
  scheme: ThemeColorScheme,
  settingsState?: NativeThemeSettingsInput
): Record<string, string> {
  const vars: Record<string, string> = {};
  const schemePalette = palette[scheme];
  const schemeShadows = shadows[scheme];
  const schemeCustomShadows = customShadows[scheme];

  if (schemePalette) {
    flattenTokenRecord('--palette', schemePalette as Record<string, unknown>, vars);
  }

  flattenTokenRecord('--surfaces', surfaces[scheme], vars);
  flattenTokenRecord('--borders', borders[scheme], vars);
  flattenTokenRecord('--gradients', gradients[scheme], vars);
  flattenTokenRecord('--liquidGlass', liquidGlass[scheme], vars);
  Object.assign(vars, buildNativeGemstoneCssVars());

  if (schemeShadows) {
    schemeShadows.forEach((shadowValue, index) => {
      vars[`--shadows-${index}`] = shadowValue;
    });
  }

  if (schemeCustomShadows) {
    flattenTokenRecord('--customShadows', schemeCustomShadows, vars);
  }

  flattenTokenRecord('--opacity', opacity as unknown as Record<string, unknown>, vars);

  if (settingsState) {
    const rawPreset = settingsState.primaryColor;
    const safePresetKey: ThemeColorPreset =
      rawPreset && rawPreset in primaryColorPresets
        ? (rawPreset as ThemeColorPreset)
        : 'default';

    if (safePresetKey !== 'default') {
      const presetPalette = createNativePaletteChannel(primaryColorPresets[safePresetKey]);
      flattenTokenRecord('--palette-primary', presetPalette as Record<string, unknown>, vars);
      vars['--customShadows-primary'] = createShadowColor(presetPalette.mainChannel);
    }

    if (settingsState.contrast === 'high') {
      const highContrastBg =
        scheme === 'light' ? themeConfig.palette.grey['200'] : themeConfig.palette.common.black;
      vars['--palette-background-default'] = highContrastBg;
      vars['--palette-background-defaultChannel'] = nativeHexToRgbChannel(highContrastBg);
    }
  }

  return vars;
}

function serializeCssVarsBlock(selector: string, vars: Record<string, string>): string {
  const declarations = Object.entries(vars)
    .map(([name, val]) => `  ${name}: ${val};`)
    .join('\n');

  return `${selector} {\n${declarations}\n}`;
}

/**
 * Gera as regras CSS nativas do Sistema Tipográfico (variáveis `--font-*` em `:root`,
 * fonte padrão do `body` e classes responsivas `.devos-typography-*` via `@media` nativas).
 */
export function buildNativeTypographyCss(settingsState?: NativeThemeSettingsInput): string {
  const { fontWeights, lineHeights, letterSpacing, responsiveScales } = themeConfig.typography;
  const resolvedFontVars: Record<string, string> = {
    ...typographyCssVars,
    ...(settingsState?.fontFamily && {
      '--font-primary': nativeSetFont(settingsState.fontFamily),
    }),
  };
  const rootFontVars = serializeCssVarsBlock(':root', resolvedFontVars);

  const scaleEntries: Array<{
    name: keyof typeof responsiveScales;
    familyVar: string;
    weight: number;
    extra?: string;
  }> = [
    { name: 'h1', familyVar: 'var(--font-secondary)', weight: fontWeights.extraBold },
    { name: 'h2', familyVar: 'var(--font-secondary)', weight: fontWeights.extraBold },
    { name: 'h3', familyVar: 'var(--font-secondary)', weight: fontWeights.bold },
    { name: 'h4', familyVar: 'var(--font-primary)', weight: fontWeights.bold },
    { name: 'h5', familyVar: 'var(--font-primary)', weight: fontWeights.bold },
    { name: 'h6', familyVar: 'var(--font-primary)', weight: fontWeights.semiBold },
    { name: 'subtitle1', familyVar: 'var(--font-primary)', weight: fontWeights.semiBold },
    { name: 'subtitle2', familyVar: 'var(--font-primary)', weight: fontWeights.semiBold },
    { name: 'body1', familyVar: 'var(--font-primary)', weight: fontWeights.regular },
    { name: 'body2', familyVar: 'var(--font-primary)', weight: fontWeights.regular },
    { name: 'caption', familyVar: 'var(--font-primary)', weight: fontWeights.regular },
    {
      name: 'overline',
      familyVar: 'var(--font-primary)',
      weight: fontWeights.bold,
      extra: `  text-transform: uppercase;\n  letter-spacing: ${letterSpacing.institutional};`,
    },
    {
      name: 'button',
      familyVar: 'var(--font-primary)',
      weight: fontWeights.bold,
      extra: '  text-transform: unset;',
    },
  ];

  const blocks: string[] = [
    rootFontVars,
    `body {\n  font-family: var(--font-primary);\n}`,
    `.devos-typography-display {\n  font-family: var(--font-display);\n  letter-spacing: ${letterSpacing.wide};\n}`,
    `.devos-typography-mono {\n  font-family: var(--font-monospace);\n  font-variant-numeric: tabular-nums;\n}`,
  ];

  scaleEntries.forEach(({ name, familyVar, weight, extra }) => {
    const scale = responsiveScales[name];
    const lh = lineHeights[name];
    const baseLines = [
      `  font-family: ${familyVar};`,
      `  font-weight: ${weight};`,
      `  line-height: ${lh};`,
      `  font-size: ${nativePxToRem(scale.basePx)};`,
    ];
    if (extra) {
      baseLines.push(extra);
    }

    blocks.push(`.devos-typography-${name} {\n${baseLines.join('\n')}\n}`);

    (['sm', 'md', 'lg'] as const).forEach((bp) => {
      const bpSize = scale[bp];
      if (bpSize !== undefined) {
        blocks.push(
          `${nativeBreakpointUp(bp)} {\n  .devos-typography-${name} {\n    font-size: ${nativePxToRem(bpSize)};\n  }\n}`
        );
      }
    });
  });

  return blocks.join('\n\n');
}

/**
 * Gera a folha de estilo completa e autossuficiente da Fundação Nativa (Light + Dark + Tipografia),
 * opcionalmente sincronizada com `settingsState`.
 */
export function buildNativeThemeStyleSheet(settingsState?: NativeThemeSettingsInput): string {
  const selectorAttr = themeConfig.cssVariables.colorSchemeSelector || 'data-color-scheme';
  const lightVars = buildNativeSchemeCssVars('light', settingsState);
  const darkVars = buildNativeSchemeCssVars('dark', settingsState);

  return [
    buildNativeTypographyCss(settingsState),
    serializeCssVarsBlock(`:root, [${selectorAttr}="light"]`, lightVars),
    serializeCssVarsBlock(`[${selectorAttr}="dark"]`, darkVars),
  ].join('\n\n');
}

/**
 * Injeta ou re-sincroniza de forma idempotente `<style id="devos-native-theme-vars">` no `<head>` do documento,
 * garantindo que todas as variáveis `--palette-*`, `--surfaces-*`, `--borders-*`, `--gradients-*`,
 * `--liquidGlass-*`, `--gem-*`, `--shadows-*`, `--customShadows-*` e `--font-*` reflitam o estado atual.
 */
export function injectNativeThemeStyleSheet(
  targetDoc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
  settingsState?: NativeThemeSettingsInput
): HTMLStyleElement | null {
  if (
    !targetDoc ||
    typeof targetDoc.createElement !== 'function' ||
    !targetDoc.head ||
    typeof targetDoc.head.appendChild !== 'function'
  ) {
    return null;
  }

  const cssText = buildNativeThemeStyleSheet(settingsState);
  const existing =
    typeof targetDoc.getElementById === 'function'
      ? (targetDoc.getElementById(NATIVE_THEME_STYLE_ID) as HTMLStyleElement | null)
      : null;

  if (existing) {
    if (existing.textContent !== cssText) {
      existing.textContent = cssText;
    }
    return existing;
  }

  const styleEl = targetDoc.createElement('style');
  styleEl.id = NATIVE_THEME_STYLE_ID;
  styleEl.setAttribute('data-devos-theme-foundation', 'native');
  styleEl.textContent = cssText;

  if (typeof targetDoc.head.prepend === 'function') {
    targetDoc.head.prepend(styleEl);
  } else {
    targetDoc.head.appendChild(styleEl);
  }

  return styleEl;
}
