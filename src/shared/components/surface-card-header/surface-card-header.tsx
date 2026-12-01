import React from 'react';

import { Iconify } from '../iconify';

// ----------------------------------------------------------------------

export type SurfaceCardHeaderProps = {
  icon: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  /**
   * Quando `true`, remove o padding externo (`24px 16px`), o fundo e o `borderBottom`,
   * permitindo uso sanitizado dentro de slots de Cards Nativos (herda `color: 'inherit'`).
   */
  slot?: boolean;
  style?: React.CSSProperties;
  className?: string;
};

/**
 * Cabeçalho oficial de card em Vidro Lapidado com cápsula carbono-ouro cravejada.
 * 100% Código Nativo HTML5 + CSS Variables (Zero dependência de `@mui/material`).
 */
export function SurfaceCardHeader({
  icon,
  title,
  subtitle,
  action,
  slot = false,
  style,
  className,
}: SurfaceCardHeaderProps) {
  return (
    <header
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        ...(slot
          ? {
              padding: 0,
              background: 'transparent',
              borderBottom: 'none',
            }
          : {
              padding: '16px 24px',
              background: 'var(--gradients-surfaceHeader)',
              borderBottom: '1px solid var(--borders-subtle)',
            }),
        ...style,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          gap: '12px',
          minWidth: 0,
        }}
      >
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            background: 'var(--gradients-carbonCapsule)',
            color: 'var(--palette-primary-light)',
            border: '1px solid var(--borders-institutional)',
            boxShadow:
              '0 0 0 3px rgba(240, 185, 11, 0.11), 0 8px 18px -6px rgba(11, 14, 17, 0.42), inset 0 1px 0 rgba(252, 213, 53, 0.32)',
          }}
        >
          <Iconify icon={icon} width={19} />
        </div>

        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontFamily: 'var(--font-primary)',
              fontWeight: 800,
              fontSize: '0.92rem',
              letterSpacing: '-0.015em',
              lineHeight: 1.2,
              color: slot ? 'inherit' : 'var(--palette-text-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {title}
          </div>

          {subtitle && (
            <div
              style={{
                fontFamily: 'var(--font-primary)',
                color: slot ? 'inherit' : 'var(--palette-text-secondary)',
                opacity: slot ? 0.72 : 1,
                fontSize: '0.65rem',
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                display: 'block',
                marginTop: '2px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
      </div>

      {action && <div style={{ flexShrink: 0 }}>{action}</div>}
    </header>
  );
}
