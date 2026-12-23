import type {
  ThemeGemstoneKey,
  ThemeLiquidGlassRelief,
  ThemeLiquidGlassVariant,
} from './native-types';

import { themeConfig } from '../theme-config';

// ----------------------------------------------------------------------
// DEVOS DESKTOP — NATIVE LIQUID GLASS V1 ENGINE (100% HTML5 + CSS VARIABLES)
// Zero frameworks CSS-in-JS externos · Zero animações
// Catálogo Oficial: 11 Acabamentos (Aro Duplo 3px + Polimento Safira + Bisel 3D)
// ----------------------------------------------------------------------

export const GEMSTONE_KEYS: readonly ThemeGemstoneKey[] = [
  'ouro',
  'paraiba',
  'skyblue',
  'indicolita',
  'ametista',
] as const;

export const LIQUID_GLASS_VARIANTS: readonly ThemeLiquidGlassVariant[] = [
  'crystal',
  'smoked-gold',
  'obsidian',
  'obsidian-gold',
  'inner-gold',
  'bicolor',
  'paraiba',
  'skyblue',
  'indicolita',
  'ametista',
  'alexandrita',
] as const;

export type NativeGemAccentKind = 'scope' | 'text' | 'tag' | 'rule';

export type NativeLiquidGlassOptions = {
  /** Acabamento oficial do catálogo V1 (padrão: `'crystal'` adaptativo). */
  variant?: ThemeLiquidGlassVariant;
  /** Relevo estrutural: `'elevated'` (Camada 1) ou `'recessed'` (Camada 2). */
  relief?: ThemeLiquidGlassRelief;
  /** Polimento Safira + Bisel Chanfrado 3D na canaleta 3px (padrão: `true`). */
  polished?: boolean;
  /** Ativa `backdrop-filter` leve. Desligar em listas extensas com scroll. */
  enableBlur?: boolean;
  /** Exibe apenas o aro cônico externo (`::after`), ocultando o aro interno (`::before`). */
  singleRim?: boolean;
  /** Oculta ambos os aros refrativos (`::before` e `::after`). */
  disableRim?: boolean;
  /** Raio da borda externa em px ou string CSS (padrão: `20`). */
  borderRadius?: number | string;
  /** Espessura base do aro em px (padrão: `1.5`). */
  borderWidth?: number;
  /** Largura da canaleta entre os dois aros em px (padrão: `3`). */
  rimGap?: number;
  /** Polaridade estática opcional para pontes legadas; quando omitido, usa CSS Variables reativas. */
  isDark?: boolean;
  /** Classes CSS adicionais a concatenar. */
  className?: string;
};

export type ResolvedLiquidGlassValues = {
  variant: ThemeLiquidGlassVariant;
  relief: ThemeLiquidGlassRelief;
  polished: boolean;
  isDarkSurface: boolean;
  gemstone?: ThemeGemstoneKey;
  borderRadiusValue: string;
  innerRadiusValue: string;
  borderWidthValue: string;
  rimGapValue: string;
  background: string;
  boxShadow: string;
  blur: string;
  rimBackground: string;
  rimBoxShadow: string;
  innerRimBackground: string;
};

const VARIANT_MODIFIER_CLASSES: Record<ThemeLiquidGlassVariant, readonly string[]> = {
  crystal: ['devos-liquid-glass--crystal'],
  'smoked-gold': ['devos-liquid-glass--smoked-gold'],
  obsidian: ['devos-liquid-glass--obsidian', 'devos-liquid-glass--dark-surface'],
  'obsidian-gold': [
    'devos-liquid-glass--obsidian-gold',
    'devos-gem--ouro',
    'devos-liquid-glass--dark-surface',
  ],
  'inner-gold': ['devos-liquid-glass--inner-gold'],
  bicolor: ['devos-liquid-glass--bicolor'],
  paraiba: ['devos-liquid-glass--gem', 'devos-gem--paraiba'],
  skyblue: ['devos-liquid-glass--gem', 'devos-gem--skyblue'],
  indicolita: ['devos-liquid-glass--gem', 'devos-gem--indicolita'],
  ametista: ['devos-liquid-glass--gem', 'devos-gem--ametista'],
  alexandrita: ['devos-liquid-glass--alexandrita', 'devos-gem--paraiba'],
};

const VARIANT_GEMSTONE_MAP: Partial<Record<ThemeLiquidGlassVariant, ThemeGemstoneKey>> = {
  'smoked-gold': 'ouro',
  'obsidian-gold': 'ouro',
  'inner-gold': 'ouro',
  paraiba: 'paraiba',
  skyblue: 'skyblue',
  indicolita: 'indicolita',
  ametista: 'ametista',
  alexandrita: 'paraiba',
};

/**
 * Resolve metadados ópticos, geometria concêntrica e tokens CSS do acabamento V1 solicitado.
 */
export function resolveLiquidGlassValues({
  variant = 'crystal',
  relief = 'elevated',
  polished = true,
  borderRadius = themeConfig.liquidGlass.defaults.borderRadius,
  borderWidth = themeConfig.liquidGlass.defaults.borderWidth,
  rimGap = themeConfig.liquidGlass.defaults.rimGap ?? 3,
  isDark,
}: NativeLiquidGlassOptions = {}): ResolvedLiquidGlassValues {
  const borderRadiusValue = typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius;
  const innerRadiusValue =
    typeof borderRadius === 'number'
      ? `${Math.max(0, borderRadius - rimGap)}px`
      : `max(0px, calc(${borderRadius} - ${rimGap}px))`;
  const borderWidthValue = `${borderWidth}px`;
  const rimGapValue = `${rimGap}px`;

  const isDarkSurface = variant === 'obsidian' || variant === 'obsidian-gold';
  const useReactiveCssVars = typeof isDark !== 'boolean';
  const schemeTokens = isDark ? themeConfig.liquidGlass.dark : themeConfig.liquidGlass.light;
  const isGoldVariant = variant === 'smoked-gold';

  const background = useReactiveCssVars
    ? isGoldVariant
      ? 'var(--liquidGlass-goldBackground)'
      : 'var(--liquidGlass-background)'
    : isGoldVariant
      ? schemeTokens.goldBackground
      : schemeTokens.background;

  const boxShadow = useReactiveCssVars
    ? isGoldVariant
      ? 'var(--liquidGlass-goldBoxShadow)'
      : 'var(--liquidGlass-boxShadow)'
    : isGoldVariant
      ? schemeTokens.goldBoxShadow
      : schemeTokens.boxShadow;

  const blur = useReactiveCssVars ? 'var(--liquidGlass-blur)' : themeConfig.liquidGlass.blur;

  const rimBackground = useReactiveCssVars
    ? isGoldVariant
      ? 'var(--liquidGlass-goldRimBackground)'
      : 'var(--liquidGlass-rimBackground)'
    : isGoldVariant
      ? schemeTokens.goldRimBackground
      : schemeTokens.rimBackground;

  const rimBoxShadow = useReactiveCssVars
    ? isGoldVariant
      ? 'var(--liquidGlass-goldRimBoxShadow)'
      : 'var(--liquidGlass-rimBoxShadow)'
    : isGoldVariant
      ? schemeTokens.goldRimBoxShadow
      : schemeTokens.rimBoxShadow;

  const usesGoldInnerRim = variant === 'smoked-gold' || variant === 'inner-gold';
  const innerRimBackground = useReactiveCssVars
    ? usesGoldInnerRim
      ? 'var(--liquidGlass-goldInnerRimBackground)'
      : 'var(--liquidGlass-innerRimBackground)'
    : usesGoldInnerRim
      ? schemeTokens.goldInnerRimBackground
      : schemeTokens.innerRimBackground;

  return {
    variant,
    relief,
    polished,
    isDarkSurface,
    gemstone: VARIANT_GEMSTONE_MAP[variant],
    borderRadiusValue,
    innerRadiusValue,
    borderWidthValue,
    rimGapValue,
    background,
    boxShadow,
    blur,
    rimBackground,
    rimBoxShadow,
    innerRimBackground,
  };
}

/**
 * Constrói a lista canônica de classes CSS `.devos-liquid-glass*` para os 11 acabamentos V1.
 */
export function getNativeLiquidGlassClassName({
  variant = 'crystal',
  relief = 'elevated',
  polished = true,
  enableBlur = true,
  singleRim = false,
  disableRim = false,
  className,
}: NativeLiquidGlassOptions = {}): string {
  const classes: string[] = ['devos-liquid-glass', ...VARIANT_MODIFIER_CLASSES[variant]];

  if (polished) {
    classes.push('devos-liquid-glass--polished');
  }

  if (relief === 'recessed') {
    classes.push('devos-liquid-glass--recessed');
  }

  if (!enableBlur) {
    classes.push('devos-liquid-glass--no-blur');
  }

  if (disableRim) {
    classes.push('devos-liquid-glass--no-rim');
  } else if (singleRim) {
    classes.push('devos-liquid-glass--single-rim');
  }

  if (className && className.trim().length > 0) {
    classes.push(className.trim());
  }

  return classes.join(' ');
}

/**
 * Constrói as variáveis CSS geométricas (`--glass-radius`, `--glass-border-width`, `--glass-rim-gap`)
 * e propriedades estruturais nativas para uso em `style={...}` junto com `getNativeLiquidGlassClassName`.
 */
export function getNativeLiquidGlassStyle(
  options: NativeLiquidGlassOptions = {}
): Record<string, string> {
  const resolved = resolveLiquidGlassValues(options);
  const { isDark, enableBlur = true } = options;

  const style: Record<string, string> = {
    '--glass-radius': resolved.borderRadiusValue,
    '--glass-border-width': resolved.borderWidthValue,
    '--glass-rim-gap': resolved.rimGapValue,
    position: 'relative',
    isolation: 'isolate',
    borderRadius: resolved.borderRadiusValue,
    border: 'none',
  };

  if (!enableBlur) {
    style.backdropFilter = 'none';
    style.WebkitBackdropFilter = 'none';
  }

  if (typeof isDark === 'boolean') {
    style.background = resolved.background;
    style.boxShadow = resolved.boxShadow;
    if (enableBlur) {
      style.backdropFilter = resolved.blur;
      style.WebkitBackdropFilter = resolved.blur;
    }
  }

  return style;
}

/**
 * Constrói as classes utilitárias de Camada 3 para os 5 acentos gemológicos oficiais
 * (`ouro`, `paraiba`, `skyblue`, `indicolita`, `ametista`).
 */
export function getNativeGemAccentClassName(
  gem: ThemeGemstoneKey = 'ouro',
  kind: NativeGemAccentKind = 'scope',
  className?: string
): string {
  const classes: string[] = [`devos-gem--${gem}`];

  if (kind === 'text') {
    classes.push('devos-gem-accent-text');
  } else if (kind === 'tag') {
    classes.push('devos-gem-accent-tag');
  } else if (kind === 'rule') {
    classes.push('devos-gem-accent-rule');
  }

  if (className && className.trim().length > 0) {
    classes.push(className.trim());
  }

  return classes.join(' ');
}
