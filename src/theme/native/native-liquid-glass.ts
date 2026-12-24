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

type VariantOpticalTokens = {
  background: string;
  boxShadow: string;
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

const RECESSED_BOX_SHADOW_LIGHT = [
  'inset 0 2.5px 6px rgb(var(--palette-common-blackChannel) / 0.14)',
  'inset 0 1px 2px rgb(var(--palette-common-blackChannel) / 0.1)',
  'inset 0 -1.5px 1px rgb(var(--palette-common-whiteChannel) / 0.9)',
  '0 1px 0 rgb(var(--palette-common-whiteChannel) / 0.8)',
].join(', ');

const RECESSED_BOX_SHADOW_DARK = [
  'inset 0 3.5px 8px rgb(var(--palette-common-blackChannel) / 0.68)',
  'inset 0 1px 2px rgb(var(--palette-common-blackChannel) / 0.54)',
  'inset 0 -1.5px 1px rgb(var(--palette-common-whiteChannel) / 0.24)',
  '0 1px 0 rgb(var(--palette-common-whiteChannel) / 0.1)',
].join(', ');

function buildGemVariantOptics(gem: ThemeGemstoneKey, darkMode: boolean): VariantOpticalTokens {
  if (darkMode) {
    return {
      background: `linear-gradient(180deg, rgb(var(--gem-${gem}-main) / 0.13) 0%, rgb(var(--palette-grey-900Channel) / 0.34) 52%, rgb(var(--gem-${gem}-main) / 0.08) 100%)`,
      boxShadow: [
        'inset 0 1.75px 2px rgb(var(--palette-common-blackChannel) / 0.46)',
        `inset 0 -2.25px 2.25px rgb(var(--gem-${gem}-light) / 0.22)`,
        `inset 0 0 2.25px 3px rgb(var(--gem-${gem}-main) / 0.09)`,
        `inset 0 1.5px 1px rgb(var(--gem-${gem}-light) / 0.5)`,
        '0 4.5px 3.5px -2px rgb(var(--palette-common-blackChannel) / 0.6)',
        `0 12px 22px -8px rgb(var(--gem-${gem}-main) / 0.24)`,
      ].join(', '),
      rimBackground: [
        `conic-gradient(from -65deg at 50% 50%, rgb(var(--gem-${gem}-light) / 0.78) 0%, rgb(var(--gem-${gem}-main) / 0.15) 14% 36%, rgb(var(--gem-${gem}-light) / 0.78) 50%, rgb(var(--gem-${gem}-main) / 0.15) 64% 86%, rgb(var(--gem-${gem}-light) / 0.78) 100%)`,
        `linear-gradient(180deg, rgb(var(--gem-${gem}-light) / 0.36), rgb(var(--gem-${gem}-main) / 0.13))`,
      ].join(', '),
      rimBoxShadow: `inset 0 0 0 0.75px rgb(var(--gem-${gem}-light) / 0.4)`,
      innerRimBackground: `linear-gradient(155deg, rgb(var(--gem-${gem}-light) / 0.54) 0%, rgb(var(--gem-${gem}-main) / 0.09) 38%, rgb(var(--palette-common-blackChannel) / 0.42) 68%, rgb(var(--gem-${gem}-light) / 0.36) 100%)`,
    };
  }

  return {
    background: `linear-gradient(180deg, rgb(var(--gem-${gem}-main) / 0.11) 0%, rgb(var(--palette-common-whiteChannel) / 0.22) 52%, rgb(var(--gem-${gem}-main) / 0.08) 100%)`,
    boxShadow: [
      'inset 0 1.75px 2px rgb(var(--palette-common-blackChannel) / 0.08)',
      `inset 0 -2.25px 2.25px rgb(var(--gem-${gem}-lighter) / 0.78)`,
      `inset 0 0 2.25px 3px rgb(var(--gem-${gem}-main) / 0.14)`,
      `inset 0 1.5px 1px rgb(var(--gem-${gem}-lighter) / 0.94)`,
      '0 4.5px 3.5px -2px rgb(var(--palette-common-blackChannel) / 0.2)',
      `0 10px 18px -6px rgb(var(--gem-${gem}-dark) / 0.22)`,
    ].join(', '),
    rimBackground: [
      `conic-gradient(from -65deg at 50% 50%, rgb(var(--gem-${gem}-dark) / 0.68) 0%, rgb(var(--gem-${gem}-main) / 0.19) 14% 36%, rgb(var(--gem-${gem}-dark) / 0.68) 50%, rgb(var(--gem-${gem}-main) / 0.19) 64% 86%, rgb(var(--gem-${gem}-dark) / 0.68) 100%)`,
      `linear-gradient(180deg, rgb(var(--gem-${gem}-lighter) / 0.95), rgb(var(--gem-${gem}-light) / 0.48))`,
    ].join(', '),
    rimBoxShadow: `inset 0 0 0 0.75px rgb(var(--gem-${gem}-lighter) / 0.88)`,
    innerRimBackground: `linear-gradient(155deg, rgb(var(--gem-${gem}-light) / 0.76) 0%, rgb(var(--gem-${gem}-main) / 0.14) 38%, rgb(var(--gem-${gem}-darker) / 0.18) 68%, rgb(var(--gem-${gem}-light) / 0.62) 100%)`,
  };
}

/**
 * Resolve metadados ópticos, geometria concêntrica e tokens CSS dos 11 acabamentos V1 + relevos.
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
  const darkMode = isDark === true;
  const schemeTokens = darkMode ? themeConfig.liquidGlass.dark : themeConfig.liquidGlass.light;
  const blur = useReactiveCssVars ? 'var(--liquidGlass-blur)' : themeConfig.liquidGlass.blur;

  let optics: VariantOpticalTokens;

  switch (variant) {
    case 'smoked-gold':
      optics = useReactiveCssVars
        ? {
            background: 'var(--liquidGlass-goldBackground)',
            boxShadow: 'var(--liquidGlass-goldBoxShadow)',
            rimBackground: 'var(--liquidGlass-goldRimBackground)',
            rimBoxShadow: 'var(--liquidGlass-goldRimBoxShadow)',
            innerRimBackground: 'var(--liquidGlass-goldInnerRimBackground)',
          }
        : {
            background: schemeTokens.goldBackground,
            boxShadow: schemeTokens.goldBoxShadow,
            rimBackground: schemeTokens.goldRimBackground,
            rimBoxShadow: schemeTokens.goldRimBoxShadow,
            innerRimBackground: schemeTokens.goldInnerRimBackground,
          };
      break;

    case 'obsidian':
      optics = {
        background: darkMode
          ? themeConfig.liquidGlass.dark.background
          : 'linear-gradient(180deg, rgb(var(--palette-grey-800Channel) / 0.72) 0%, rgb(var(--palette-grey-900Channel) / 0.8) 52%, rgb(var(--palette-grey-800Channel) / 0.74) 100%)',
        boxShadow: [
          'inset 0 1.75px 2.5px rgb(var(--palette-common-blackChannel) / 0.56)',
          'inset 0 -2.25px 2.25px rgb(var(--palette-common-whiteChannel) / 0.2)',
          'inset 0 0 2.5px 3px rgb(var(--palette-common-blackChannel) / 0.34)',
          'inset 0 1.5px 1px rgb(var(--palette-common-whiteChannel) / 0.32)',
          '0 5px 5px -2px rgb(var(--palette-common-blackChannel) / 0.42)',
          '0 12px 18px -5px rgb(var(--palette-common-blackChannel) / 0.32)',
        ].join(', '),
        rimBackground: themeConfig.liquidGlass.dark.rimBackground,
        rimBoxShadow: themeConfig.liquidGlass.dark.rimBoxShadow,
        innerRimBackground:
          'linear-gradient(155deg, rgb(var(--palette-common-whiteChannel) / 0.4) 0%, rgb(var(--palette-common-whiteChannel) / 0.05) 36%, rgb(var(--palette-common-blackChannel) / 0.64) 68%, rgb(var(--palette-common-whiteChannel) / 0.26) 100%)',
      };
      break;

    case 'obsidian-gold':
      optics = {
        background:
          'linear-gradient(180deg, rgb(var(--palette-grey-800Channel) / 0.74) 0%, rgb(var(--palette-grey-900Channel) / 0.85) 52%, rgb(var(--palette-grey-800Channel) / 0.76) 100%)',
        boxShadow: [
          'inset 0 1.75px 2.5px rgb(var(--palette-common-blackChannel) / 0.58)',
          'inset 0 -2.25px 2.25px rgb(var(--gem-ouro-light) / 0.24)',
          'inset 0 0 2.5px 3px rgb(var(--palette-common-blackChannel) / 0.36)',
          'inset 0 1.5px 1px rgb(var(--gem-ouro-light) / 0.52)',
          '0 5px 5px -2px rgb(var(--palette-common-blackChannel) / 0.44)',
          '0 14px 24px -7px rgb(var(--gem-ouro-main) / 0.26)',
        ].join(', '),
        rimBackground: [
          'conic-gradient(from -65deg at 50% 50%, rgb(var(--gem-ouro-light) / 0.8) 0%, rgb(var(--palette-grey-500Channel) / 0.14) 14% 36%, rgb(var(--gem-ouro-light) / 0.8) 50%, rgb(var(--palette-grey-500Channel) / 0.14) 64% 86%, rgb(var(--gem-ouro-light) / 0.8) 100%)',
          'linear-gradient(180deg, rgb(var(--gem-ouro-light) / 0.34), rgb(var(--palette-grey-800Channel) / 0.54))',
        ].join(', '),
        rimBoxShadow: 'inset 0 0 0 0.75px rgb(var(--gem-ouro-light) / 0.38)',
        innerRimBackground:
          'linear-gradient(155deg, rgb(var(--gem-ouro-light) / 0.64) 0%, rgb(var(--gem-ouro-main) / 0.1) 36%, rgb(var(--palette-common-blackChannel) / 0.64) 68%, rgb(var(--gem-ouro-light) / 0.42) 100%)',
      };
      break;

    case 'inner-gold':
      optics = {
        background: darkMode
          ? 'linear-gradient(180deg, rgb(var(--palette-grey-900Channel) / 0.58) 0%, rgb(var(--palette-common-blackChannel) / 0.68) 50%, rgb(var(--palette-primary-mainChannel) / 0.06) 100%)'
          : 'linear-gradient(180deg, rgb(var(--palette-common-whiteChannel) / 0.52) 0%, rgb(var(--palette-common-whiteChannel) / 0.24) 50%, rgb(var(--palette-primary-mainChannel) / 0.06) 100%)',
        boxShadow: darkMode
          ? [
              'inset 0 1.75px 2px rgb(var(--palette-common-blackChannel) / 0.52)',
              'inset 0 -2.25px 2.25px rgb(var(--palette-primary-lightChannel) / 0.22)',
              'inset 0 0 2.25px 3px rgb(var(--palette-common-blackChannel) / 0.28)',
              'inset 0 1.5px 1px rgb(var(--palette-primary-lightChannel) / 0.48)',
              '0 4.5px 3.5px -2px rgb(var(--palette-common-blackChannel) / 0.58)',
              '0 10px 14px -4px rgb(var(--palette-common-blackChannel) / 0.44)',
            ].join(', ')
          : [
              'inset 0 1.75px 2px rgb(var(--palette-common-blackChannel) / 0.08)',
              'inset 0 -2.25px 2.25px rgb(var(--palette-primary-lighterChannel) / 0.72)',
              'inset 0 0 2.25px 3px rgb(var(--palette-common-whiteChannel) / 0.3)',
              'inset 0 1.5px 1px rgb(var(--palette-primary-lighterChannel) / 0.94)',
              '0 4.5px 3.5px -2px rgb(var(--palette-common-blackChannel) / 0.2)',
              '0 9px 11px -3px rgb(var(--palette-common-blackChannel) / 0.12)',
            ].join(', '),
        rimBackground: useReactiveCssVars
          ? 'var(--liquidGlass-rimBackground)'
          : schemeTokens.rimBackground,
        rimBoxShadow: useReactiveCssVars
          ? 'var(--liquidGlass-rimBoxShadow)'
          : schemeTokens.rimBoxShadow,
        innerRimBackground: useReactiveCssVars
          ? 'var(--liquidGlass-goldInnerRimBackground)'
          : schemeTokens.goldInnerRimBackground,
      };
      break;

    case 'bicolor':
      optics = darkMode
        ? {
            background:
              'linear-gradient(180deg, rgb(var(--palette-grey-900Channel) / 0.58) 0%, rgb(var(--palette-common-blackChannel) / 0.68) 52%, rgb(var(--palette-grey-900Channel) / 0.6) 100%)',
            boxShadow: [
              'inset 0 1.75px 2px rgb(var(--palette-common-blackChannel) / 0.52)',
              'inset 0 -2.25px 2.25px rgb(var(--palette-primary-lightChannel) / 0.22)',
              'inset 0 0 2.25px 3px rgb(var(--palette-common-blackChannel) / 0.28)',
              'inset 0 1.5px 1px rgb(var(--palette-common-whiteChannel) / 0.36)',
              '0 4.5px 3.5px -2px rgb(var(--palette-common-blackChannel) / 0.58)',
              '0 11px 18px -6px rgb(var(--palette-primary-mainChannel) / 0.16)',
            ].join(', '),
            rimBackground: [
              'conic-gradient(from -65deg at 50% 50%, rgb(var(--palette-common-whiteChannel) / 0.54) 0%, rgb(var(--gem-paraiba-light) / 0.18) 14% 32%, rgb(var(--palette-primary-lightChannel) / 0.84) 50%, rgb(var(--palette-primary-mainChannel) / 0.14) 66% 84%, rgb(var(--palette-common-whiteChannel) / 0.54) 100%)',
              'linear-gradient(135deg, rgb(var(--palette-common-whiteChannel) / 0.3) 0%, rgb(var(--palette-common-whiteChannel) / 0.1) 48%, rgb(var(--palette-primary-lightChannel) / 0.36) 100%)',
            ].join(', '),
            rimBoxShadow: 'inset 0 0 0 0.75px rgb(var(--palette-common-whiteChannel) / 0.26)',
            innerRimBackground:
              'linear-gradient(155deg, rgb(var(--palette-common-whiteChannel) / 0.38) 0%, rgb(var(--palette-common-whiteChannel) / 0.05) 36%, rgb(var(--palette-common-blackChannel) / 0.38) 68%, rgb(var(--palette-primary-lightChannel) / 0.56) 100%)',
          }
        : {
            background:
              'linear-gradient(180deg, rgb(var(--palette-common-whiteChannel) / 0.52) 0%, rgb(var(--palette-common-whiteChannel) / 0.24) 52%, rgb(var(--palette-common-whiteChannel) / 0.44) 100%)',
            boxShadow: [
              'inset 0 1.75px 2px rgb(var(--palette-common-blackChannel) / 0.08)',
              'inset 0 -2.25px 2.25px rgb(var(--palette-primary-lighterChannel) / 0.68)',
              'inset 0 0 2.25px 3px rgb(var(--palette-common-whiteChannel) / 0.3)',
              'inset 0 1.5px 1px rgb(var(--palette-common-whiteChannel) / 0.94)',
              '0 4.5px 3.5px -2px rgb(var(--palette-common-blackChannel) / 0.2)',
              '0 10px 14px -4px rgb(var(--palette-primary-darkChannel) / 0.14)',
            ].join(', '),
            rimBackground: [
              'conic-gradient(from -65deg at 50% 50%, rgb(var(--palette-grey-900Channel) / 0.28) 0%, rgb(var(--gem-paraiba-dark) / 0.18) 14% 32%, rgb(var(--palette-primary-darkChannel) / 0.74) 50%, rgb(var(--palette-primary-mainChannel) / 0.18) 66% 84%, rgb(var(--palette-grey-900Channel) / 0.28) 100%)',
              'linear-gradient(135deg, rgb(var(--palette-common-whiteChannel) / 0.95) 0%, rgb(var(--palette-common-whiteChannel) / 0.62) 48%, rgb(var(--palette-primary-lightChannel) / 0.74) 100%)',
            ].join(', '),
            rimBoxShadow: 'inset 0 0 0 0.75px rgb(var(--palette-common-whiteChannel) / 0.86)',
            innerRimBackground:
              'linear-gradient(155deg, rgb(var(--palette-common-whiteChannel) / 0.92) 0%, rgb(var(--palette-common-whiteChannel) / 0.14) 36%, rgb(var(--palette-primary-darkerChannel) / 0.16) 68%, rgb(var(--palette-primary-lightChannel) / 0.8) 100%)',
          };
      break;

    case 'paraiba':
    case 'skyblue':
    case 'indicolita':
    case 'ametista':
      optics = buildGemVariantOptics(variant, darkMode);
      break;

    case 'alexandrita':
      optics = darkMode
        ? {
            background:
              'linear-gradient(135deg, rgb(var(--gem-paraiba-main) / 0.12) 0%, rgb(var(--palette-grey-900Channel) / 0.34) 50%, rgb(var(--gem-ametista-main) / 0.12) 100%)',
            boxShadow: [
              'inset 0 1.75px 2px rgb(var(--palette-common-blackChannel) / 0.46)',
              'inset 0 -2.25px 2.25px rgb(var(--gem-ametista-light) / 0.24)',
              'inset 0 0 2.25px 3px rgb(var(--palette-common-whiteChannel) / 0.08)',
              'inset 0 1.5px 1px rgb(var(--gem-paraiba-light) / 0.5)',
              '0 4.5px 3.5px -2px rgb(var(--palette-common-blackChannel) / 0.6)',
              '0 12px 22px -8px rgb(var(--gem-ametista-main) / 0.24)',
            ].join(', '),
            rimBackground: [
              'conic-gradient(from -65deg at 50% 50%, rgb(var(--gem-paraiba-light) / 0.8) 0%, rgb(var(--gem-paraiba-main) / 0.14) 14% 32%, rgb(var(--gem-ametista-light) / 0.82) 50%, rgb(var(--gem-ametista-main) / 0.14) 66% 84%, rgb(var(--gem-paraiba-light) / 0.8) 100%)',
              'linear-gradient(135deg, rgb(var(--gem-paraiba-light) / 0.34) 0%, rgb(var(--palette-common-whiteChannel) / 0.08) 48%, rgb(var(--gem-ametista-light) / 0.36) 100%)',
            ].join(', '),
            rimBoxShadow: 'inset 0 0 0 0.75px rgb(var(--palette-common-whiteChannel) / 0.28)',
            innerRimBackground:
              'linear-gradient(155deg, rgb(var(--gem-paraiba-light) / 0.56) 0%, rgb(var(--gem-paraiba-main) / 0.08) 36%, rgb(var(--palette-common-blackChannel) / 0.4) 68%, rgb(var(--gem-ametista-light) / 0.54) 100%)',
          }
        : {
            background:
              'linear-gradient(135deg, rgb(var(--gem-paraiba-main) / 0.1) 0%, rgb(var(--palette-common-whiteChannel) / 0.2) 50%, rgb(var(--gem-ametista-main) / 0.1) 100%)',
            boxShadow: [
              'inset 0 1.75px 2px rgb(var(--palette-common-blackChannel) / 0.08)',
              'inset 0 -2.25px 2.25px rgb(var(--gem-ametista-lighter) / 0.72)',
              'inset 0 0 2.25px 3px rgb(var(--palette-common-whiteChannel) / 0.3)',
              'inset 0 1.5px 1px rgb(var(--gem-paraiba-lighter) / 0.94)',
              '0 4.5px 3.5px -2px rgb(var(--palette-common-blackChannel) / 0.2)',
              '0 11px 18px -5px rgb(var(--gem-ametista-dark) / 0.18)',
            ].join(', '),
            rimBackground: [
              'conic-gradient(from -65deg at 50% 50%, rgb(var(--gem-paraiba-dark) / 0.72) 0%, rgb(var(--gem-paraiba-main) / 0.18) 14% 32%, rgb(var(--gem-ametista-dark) / 0.74) 50%, rgb(var(--gem-ametista-main) / 0.18) 66% 84%, rgb(var(--gem-paraiba-dark) / 0.72) 100%)',
              'linear-gradient(135deg, rgb(var(--gem-paraiba-lighter) / 0.94) 0%, rgb(var(--palette-common-whiteChannel) / 0.62) 48%, rgb(var(--gem-ametista-light) / 0.68) 100%)',
            ].join(', '),
            rimBoxShadow: 'inset 0 0 0 0.75px rgb(var(--palette-common-whiteChannel) / 0.86)',
            innerRimBackground:
              'linear-gradient(155deg, rgb(var(--gem-paraiba-light) / 0.88) 0%, rgb(var(--gem-paraiba-main) / 0.14) 36%, rgb(var(--gem-ametista-darker) / 0.18) 68%, rgb(var(--gem-ametista-light) / 0.78) 100%)',
          };
      break;

    case 'crystal':
    default:
      optics = useReactiveCssVars
        ? {
            background: 'var(--liquidGlass-background)',
            boxShadow: 'var(--liquidGlass-boxShadow)',
            rimBackground: 'var(--liquidGlass-rimBackground)',
            rimBoxShadow: 'var(--liquidGlass-rimBoxShadow)',
            innerRimBackground: 'var(--liquidGlass-innerRimBackground)',
          }
        : {
            background: schemeTokens.background,
            boxShadow: schemeTokens.boxShadow,
            rimBackground: schemeTokens.rimBackground,
            rimBoxShadow: schemeTokens.rimBoxShadow,
            innerRimBackground: schemeTokens.innerRimBackground,
          };
      break;
  }

  const resolvedBoxShadow =
    relief === 'recessed'
      ? darkMode || isDarkSurface
        ? RECESSED_BOX_SHADOW_DARK
        : RECESSED_BOX_SHADOW_LIGHT
      : optics.boxShadow;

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
    background: optics.background,
    boxShadow: resolvedBoxShadow,
    blur,
    rimBackground: optics.rimBackground,
    rimBoxShadow: optics.rimBoxShadow,
    innerRimBackground: optics.innerRimBackground,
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
