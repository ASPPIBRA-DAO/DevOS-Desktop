import type { CSSObject } from '@mui/material/styles';

// ----------------------------------------------------------------------
// Preset oficial estático — Efeito Vidro Refrativo (Liquid Glass)
// Zero animações, zero @property, compatível com WebKitGTK (Tauri Linux)
// ----------------------------------------------------------------------

export interface LiquidGlassOptions {
  isDark?: boolean;
  /** Raio da borda em px ou string CSS (ex.: 20 ou '999px') */
  borderRadius?: number | string;
  /** Espessura do aro refrativo em px (padrão: 1.5) */
  borderWidth?: number;
  /** Ativa backdrop-filter leve (2px). Desligar em listas longas com scroll. */
  enableBlur?: boolean;
}

export function getLiquidGlassSx({
  isDark = false,
  borderRadius = 20,
  borderWidth = 1.5,
  enableBlur = true,
}: LiquidGlassOptions = {}): CSSObject {
  const radiusValue = typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius;
  const bw = `${borderWidth}px`;

  return {
    position: 'relative',
    borderRadius: radiusValue,
    border: 'none',
    background: isDark
      ? 'linear-gradient(-75deg, rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.04))'
      : 'linear-gradient(-75deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.42), rgba(255, 255, 255, 0.16))',
    boxShadow: isDark
      ? [
          'inset 0 2px 2px rgba(0, 0, 0, 0.35)',
          'inset 0 -2px 2px rgba(255, 255, 255, 0.18)',
          '0 8px 20px -6px rgba(0, 0, 0, 0.55)',
          '0 0 2px 3px inset rgba(255, 255, 255, 0.08)',
        ].join(', ')
      : [
          'inset 0 2px 2px rgba(0, 0, 0, 0.05)',
          'inset 0 -2px 2px rgba(255, 255, 255, 0.65)',
          '0 6px 14px -4px rgba(0, 0, 0, 0.14)',
          '0 0 2px 3px inset rgba(255, 255, 255, 0.28)',
        ].join(', '),
    ...(enableBlur && {
      backdropFilter: 'blur(2px)',
      WebkitBackdropFilter: 'blur(2px)',
    }),

    // Aro refrativo estático (conic-gradient a -75deg vazado via mask-composite)
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      borderRadius: 'inherit',
      padding: bw,
      boxSizing: 'border-box',
      pointerEvents: 'none',
      background: isDark
        ? `conic-gradient(
            from -75deg at 50% 50%,
            rgba(255, 255, 255, 0.38),
            rgba(255, 255, 255, 0.04) 5% 40%,
            rgba(255, 255, 255, 0.38) 50%,
            rgba(255, 255, 255, 0.04) 60% 95%,
            rgba(255, 255, 255, 0.38)
          ),
          linear-gradient(180deg, rgba(255, 255, 255, 0.2), rgba(255, 255, 255, 0.12))`
        : `conic-gradient(
            from -75deg at 50% 50%,
            rgba(0, 0, 0, 0.42),
            rgba(0, 0, 0, 0) 5% 40%,
            rgba(0, 0, 0, 0.42) 50%,
            rgba(0, 0, 0, 0) 60% 95%,
            rgba(0, 0, 0, 0.42)
          ),
          linear-gradient(180deg, rgba(255, 255, 255, 0.65), rgba(255, 255, 255, 0.55))`,
      WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
      WebkitMaskComposite: 'xor',
      mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
      maskComposite: 'exclude',
      boxShadow: isDark
        ? 'inset 0 0 0 0.75px rgba(255, 255, 255, 0.22)'
        : 'inset 0 0 0 0.75px rgba(255, 255, 255, 0.55)',
    },
  };
}
