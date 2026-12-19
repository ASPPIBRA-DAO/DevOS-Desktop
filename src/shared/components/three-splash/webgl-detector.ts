// ----------------------------------------------------------------------
// Utilitários de Diagnóstico de Ambiente Gráfico e Preferências de Acessibilidade
// ----------------------------------------------------------------------

const webglSupportCache = new WeakMap<object, boolean>();
const softwareWebglCache = new WeakMap<object, boolean>();

const SOFTWARE_RENDERER_PATTERN =
  /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Microsoft Basic|Mesa OffScreen/i;

function createProbeContext(): WebGLRenderingContext | WebGL2RenderingContext | null {
  const canvas = document.createElement('canvas');
  return ((window.WebGL2RenderingContext && canvas.getContext('webgl2')) ||
    (window.WebGLRenderingContext &&
      (canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))) ||
    null) as WebGLRenderingContext | WebGL2RenderingContext | null;
}

/**
 * Verifica de forma segura e resiliente se o motor WebGL (ou WebGL2) está
 * disponível e operacional no WebView nativo (WebKitGTK no Linux, WebView2 no Windows).
 * Libera imediatamente o contexto de teste e armazena o resultado em cache por `document`.
 */
export function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  const cached = webglSupportCache.get(document);
  if (cached !== undefined) {
    return cached;
  }

  try {
    const gl = createProbeContext();
    if (!gl) {
      webglSupportCache.set(document, false);
      return false;
    }

    gl.getExtension?.('WEBGL_lose_context')?.loseContext();
    webglSupportCache.set(document, true);
    return true;
  } catch {
    webglSupportCache.set(document, false);
    return false;
  }
}

/**
 * Detecta se o driver WebGL ativo é renderizado por software (SwiftShader, llvmpipe, etc.)
 * para aplicar cadência adaptativa e evitar sobrecarga de CPU.
 */
export function isSoftwareWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  const cached = softwareWebglCache.get(document);
  if (cached !== undefined) {
    return cached;
  }

  try {
    const gl = createProbeContext();
    if (!gl) {
      softwareWebglCache.set(document, false);
      return false;
    }

    const debugInfo = gl.getExtension?.('WEBGL_debug_renderer_info');
    const rendererRaw = debugInfo
      ? gl.getParameter?.(debugInfo.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter?.(gl.RENDERER);

    gl.getExtension?.('WEBGL_lose_context')?.loseContext();

    const isSoftware =
      typeof rendererRaw === 'string' && SOFTWARE_RENDERER_PATTERN.test(rendererRaw);
    softwareWebglCache.set(document, isSoftware);
    return isSoftware;
  } catch {
    softwareWebglCache.set(document, false);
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
