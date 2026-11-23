import React from 'react';

import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';
import { alpha, useTheme, keyframes } from '@mui/material/styles';

// ----------------------------------------------------------------------
// Tipos públicos do PowerButton (Dual Harmonic Halo)
// ----------------------------------------------------------------------

export type PowerButtonSize = 'sm' | 'md' | 'lg';
export type PowerButtonVariant = 'emerald' | 'indigo';

export interface PowerButtonProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  size?: PowerButtonSize;
  variant?: PowerButtonVariant;
  disabled?: boolean;
  ariaLabel?: string;
  tooltip?: string;
}

// ----------------------------------------------------------------------
// Animações e tokens isolados
// ----------------------------------------------------------------------

const harmonicOut = keyframes`
  0% {
    transform: scale(1);
    opacity: 0.85;
  }
  100% {
    transform: scale(1.62);
    opacity: 0;
  }
`;

const SIZE_MAP: Record<
  PowerButtonSize,
  { outer: number; inner: number; wave: number; icon: number; ringPad: number }
> = {
  sm: { outer: 54, inner: 38, wave: 36, icon: 17, ringPad: 2.5 },
  md: { outer: 72, inner: 50, wave: 47, icon: 19, ringPad: 3 },
  lg: { outer: 96, inner: 62, wave: 58, icon: 21, ringPad: 3 },
};

const VARIANT_MAP: Record<
  PowerButtonVariant,
  {
    waveA: string;
    waveB: string;
    ringGrad: string;
    glow: string;
    discActiveDark: string;
    discActiveLight: string;
    iconActive: string;
  }
> = {
  emerald: {
    waveA: 'rgba(0, 167, 111, 0.72)',
    waveB: 'rgba(34, 211, 238, 0.72)',
    ringGrad: 'linear-gradient(135deg, #00A76F, #22D3EE)',
    glow: '0 0 20px rgba(0, 167, 111, 0.42)',
    discActiveDark: 'linear-gradient(145deg, #052e23, #083344)',
    discActiveLight: 'linear-gradient(145deg, #047857, #0e7490)',
    iconActive: '#ecfeff',
  },
  indigo: {
    waveA: 'rgba(129, 140, 248, 0.7)',
    waveB: 'rgba(34, 211, 238, 0.7)',
    ringGrad: 'linear-gradient(135deg, #6366f1, #22d3ee)',
    glow: '0 0 22px rgba(99, 102, 241, 0.45)',
    discActiveDark: 'linear-gradient(145deg, #1e1b4b, #082f49)',
    discActiveLight: 'linear-gradient(145deg, #312e81, #0c4a6e)',
    iconActive: '#e0f2fe',
  },
};

// ----------------------------------------------------------------------
// Componente Principal
// ----------------------------------------------------------------------

export function PowerButton({
  checked,
  onChange,
  size = 'sm',
  variant = 'emerald',
  disabled = false,
  ariaLabel = 'Alternar energia do nó',
  tooltip,
}: PowerButtonProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const dims = SIZE_MAP[size];
  const palette = VARIANT_MAP[variant];

  const discIdleBg = isDark
    ? '#0b101d'
    : 'linear-gradient(145deg, #ffffff, #e2e8f0)';
  const discIdleColor = isDark ? '#94a3b8' : '#64748b';
  const ringIdleBg = isDark
    ? 'rgba(148, 163, 184, 0.22)'
    : 'rgba(148, 163, 184, 0.34)';

  const control = (
    <Box
      component="label"
      aria-label={ariaLabel}
      sx={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: dims.outer,
        height: dims.outer,
        flexShrink: 0,
        opacity: disabled ? 0.5 : 1,
        userSelect: 'none',
        '&:active .power-btn-inner': {
          transform: disabled ? 'none' : 'scale(0.94)',
        },
        '&:has(input:focus-visible) .power-btn-inner': {
          outline: `2px solid ${alpha(theme.palette.primary.main, 0.75)}`,
          outlineOffset: 3,
        },
      }}
    >
      <Box
        component="input"
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.checked)}
        sx={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          m: 0,
          opacity: 0,
          zIndex: 6,
          borderRadius: '50%',
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}
      />

      {/* Onda harmônica A */}
      <Box
        component="span"
        sx={{
          position: 'absolute',
          width: dims.wave,
          height: dims.wave,
          borderRadius: '50%',
          border: `1.5px solid ${palette.waveA}`,
          opacity: 0,
          pointerEvents: 'none',
          animation: checked
            ? `${harmonicOut} 2.8s cubic-bezier(0.22, 1, 0.36, 1) infinite`
            : 'none',
        }}
      />

      {/* Onda harmônica B (defasada 1.4s) */}
      <Box
        component="span"
        sx={{
          position: 'absolute',
          width: dims.wave,
          height: dims.wave,
          borderRadius: '50%',
          border: `1.5px solid ${palette.waveB}`,
          opacity: 0,
          pointerEvents: 'none',
          animation: checked
            ? `${harmonicOut} 2.8s cubic-bezier(0.22, 1, 0.36, 1) 1.4s infinite`
            : 'none',
        }}
      />

      {/* Anel externo */}
      <Box
        className="power-btn-inner"
        sx={{
          position: 'relative',
          width: dims.inner,
          height: dims.inner,
          borderRadius: '50%',
          p: `${dims.ringPad}px`,
          background: checked ? palette.ringGrad : ringIdleBg,
          boxShadow: checked
            ? palette.glow
            : isDark
              ? 'none'
              : '0 2px 8px rgba(15, 23, 42, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background 220ms ease, box-shadow 220ms ease, transform 140ms ease',
        }}
      >
        {/* Disco interno + ícone Power SVG */}
        <Box
          sx={{
            width: '100%',
            height: '100%',
            borderRadius: '50%',
            background: checked
              ? isDark
                ? palette.discActiveDark
                : palette.discActiveLight
              : discIdleBg,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: checked ? palette.iconActive : discIdleColor,
            transition: 'background 220ms ease, color 220ms ease',
          }}
        >
          <svg
            width={dims.icon}
            height={dims.icon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 2v10" />
            <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
          </svg>
        </Box>
      </Box>
    </Box>
  );

  if (tooltip) {
    return (
      <Tooltip title={tooltip} arrow>
        {control}
      </Tooltip>
    );
  }

  return control;
}

export default PowerButton;
