import './devos-layout-vars.css';

// ----------------------------------------------------------------------
// DEVOS DESKTOP — MÉTRICAS E Z-INDEX DO SHELL 100% NATIVOS (ZERO DEPENDÊNCIAS EXTERNAS)
// ----------------------------------------------------------------------

export const DEVOS_LAYOUT_Z_INDEX = {
  header: 1101,
  nav: 1201,
  mobileDrawer: 1211,
  accountDrawer: 1221,
} as const;

export const DEVOS_LAYOUT_METRICS = {
  headerBlur: '8px',
  headerMobileHeight: '46px',
  headerDesktopHeight: '50px',
  legacyHeaderMobileHeight: '64px',
  legacyHeaderDesktopHeight: '72px',
  navVerticalWidth: '244px',
  navMiniWidth: '72px',
  navMobileWidth: '288px',
  navInset: '10px',
  footerHeight: '34px',
  contentMaxWidth: '1680px',
} as const;

export type LayoutZIndexSource = {
  zIndex?: {
    drawer?: number;
    appBar?: number;
  };
};

/**
 * Retorna o mapa de variáveis CSS estruturais do layout sem acoplamento a frameworks externos.
 * Aceita opcionalmente um objeto `theme` compatível para preservar `LayoutSection` legado.
 */
export function layoutSectionVars(theme?: LayoutZIndexSource) {
  const navZIndex =
    typeof theme?.zIndex?.drawer === 'number'
      ? theme.zIndex.drawer + 1
      : DEVOS_LAYOUT_Z_INDEX.nav;

  const headerZIndex =
    typeof theme?.zIndex?.appBar === 'number'
      ? theme.zIndex.appBar + 1
      : DEVOS_LAYOUT_Z_INDEX.header;

  return {
    '--layout-nav-zIndex': navZIndex,
    '--layout-nav-mobile-width': DEVOS_LAYOUT_METRICS.navMobileWidth,
    '--layout-nav-vertical-width': DEVOS_LAYOUT_METRICS.navVerticalWidth,
    '--layout-nav-mini-width': DEVOS_LAYOUT_METRICS.navMiniWidth,
    '--layout-nav-inset': DEVOS_LAYOUT_METRICS.navInset,
    '--layout-header-blur': DEVOS_LAYOUT_METRICS.headerBlur,
    '--layout-header-zIndex': headerZIndex,
    '--layout-header-mobile-height': DEVOS_LAYOUT_METRICS.legacyHeaderMobileHeight,
    '--layout-header-desktop-height': DEVOS_LAYOUT_METRICS.legacyHeaderDesktopHeight,
    '--layout-footer-height': DEVOS_LAYOUT_METRICS.footerHeight,
    '--layout-content-max-width': DEVOS_LAYOUT_METRICS.contentMaxWidth,
  };
}
