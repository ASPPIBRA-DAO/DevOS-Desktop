// ----------------------------------------------------------------------
// Utilitários de Diagnóstico de Ambiente Gráfico e Preferências de Acessibilidade
// ----------------------------------------------------------------------

let cachedWebGLSupport: boolean | null = null;

/**
 * Verifica de forma segura e resiliente se o motor WebGL (ou WebGL2) está
 * disponível e operacional no WebView nativo (WebKitGTK no Linux, WebView2 no Windows).
 * Libera imediatamente o contexto de teste e armazena o resultado em cache.
 */
export function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  if (cachedWebGLSupport !== null) {
    return cachedWebGLSupport;
  }

  try {
    const canvas = document.createElement('canvas');
    const gl =
      (window.WebGL2RenderingContext && canvas.getContext('webgl2')) ||
      (window.WebGLRenderingContext &&
        (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')));

    if (!gl) {
      cachedWebGLSupport = false;
      return false;
    }

    // Libera imediatamente o contexto temporário no driver gráfico (WebKitGTK / WebView2)
    (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context')?.loseContext();

    cachedWebGLSupport = true;
    return true;
  } catch {
    cachedWebGLSupport = false;
    return false;
  }
}

/**
 * Detecta se o usuário configurou no sistema operacional a preferência
 * por redução de movimento (prefers-reduced-motion).
 */
export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}