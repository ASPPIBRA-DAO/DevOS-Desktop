/**
 * ============================================================================
 * DEVOS DESKTOP — THEME SYSTEM (FONTE ÚNICA DA VERDADE)
 * ============================================================================
 * Mapa Oficial de Responsabilidades dos Tokens:
 * 1. Cores Primitivas e Semânticas (#RRGGBB): `src/theme/theme-config.ts` (themeConfig.palette)
 *    -> Derivado 100% nativamente em `src/theme/core/palette.ts` e injetado no DOM via `src/theme/native/native-theme-vars.ts`
 * 2. Superfícies e Bordas por Esquema: `src/theme/theme-config.ts` (themeConfig.surfaces / borders)
 *    -> Exposto nativamente como `--surfaces-*` e `--borders-*` (e em `theme.vars` para coexistência legada)
 * 3. Gradientes Institucionais: `src/theme/theme-config.ts` (themeConfig.gradients)
 *    -> Exposto nativamente como `--gradients-*`
 * 4. Infraestrutura Liquid Glass: `src/theme/theme-config.ts` (themeConfig.liquidGlass)
 *    -> Exposto nativamente como `--liquidGlass-*`
 * 5. Tipografia (Famílias, Pesos, Escalas): `src/theme/theme-config.ts` (themeConfig.typography)
 *    -> Derivado nativamente em `src/theme/core/typography.ts` e injetado em `:root` (`--font-*` + `.devos-typography-*`)
 * 6. Sombras Padrão (25 níveis): `src/theme/core/shadows.ts` -> `theme.vars.shadows`
 * 7. Sombras Customizadas: `src/theme/core/custom-shadows.ts` -> `theme.vars.customShadows`
 * 8. Opacidades: `src/theme/core/opacity.ts` -> `theme.vars.opacity`
 * 9. Shape (borderRadius), Spacing, Breakpoints e Transitions: `src/theme/create-theme.ts` (MUI Nativo)
 * 10. Z-Index e Métricas de Layout: `src/app/layouts/core/css-vars.ts` + `theme.zIndex`
 * 11. Texturas de Fibra de Carbono (Gold Carbon Glass): `src/theme/theme-config.ts` (themeConfig.carbonTexture)
 *    -> Fábrica pura em `src/theme/core/mixins/background.ts` (`bgCarbon`, `getCarbonTextureSx`,
 *       `buildCarbonSvg`, `carbonTextureVariants`) e `theme.mixins.bgCarbon`
 * ============================================================================
 */

export * from './core';
export * from './types';
export * from './native';
export * from './theme-config';
export * from './create-theme';
export * from './with-settings';
export * from './theme-provider';
export * from './create-classes';
