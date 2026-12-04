import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';

import React from 'react';

import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

// ----------------------------------------------------------------------
// #04 — DividerSurfaceCard (variant: 'divider-surface')
// 100% Código Nativo HTML5 (<article>, <div>, <hr>) + CSS Variables (Zero @mui/material):
// 1 Único Card (20px -> p: 16px -> gap: 14px): Superfície contínua segmentada por <hr> + Callout + Lista
// ----------------------------------------------------------------------

export interface DividerSurfaceCardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  icon: string;
  title: ReactNode;
  subtitle?: ReactNode;
  headerAction?: ReactNode;
  callout?: ReactNode;
  headerStyle?: CSSProperties;
  calloutStyle?: CSSProperties;
  bodyStyle?: CSSProperties;
  children: ReactNode;
}

export function DividerSurfaceCard({
  icon,
  title,
  subtitle,
  headerAction,
  callout,
  headerStyle,
  calloutStyle,
  bodyStyle,
  children,
  style,
  className,
  ...other
}: DividerSurfaceCardProps) {
  const outerClass = ['devos-native-card', 'devos-liquid-glass', className ?? '']
    .filter(Boolean)
    .join(' ');

  const dividerStyle: CSSProperties = {
    border: 'none',
    borderTop: '1px solid var(--borders-subtle)',
    margin: 0,
    width: '100%',
  };

  return (
    <article
      data-card-frame-id="04"
      data-card-frame-variant="divider-surface"
      className={outerClass}
      style={{
        ['--glass-radius' as string]: '20px',
        padding: '16px',
        borderRadius: '20px',
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        overflow: 'hidden',
        ...style,
      }}
      {...other}
    >
      {/* Divisão 1: Open Top Zone (Direto no card único, sem slot caixa) */}
      <div style={{ padding: '0 4px', ...headerStyle }}>
        <SurfaceCardHeader
          slot
          icon={icon}
          title={title}
          subtitle={subtitle}
          action={headerAction}
        />
      </div>

      <hr style={dividerStyle} />

      {/* Divisão 2: Callout / Bio Slot (R = 12px) */}
      {callout && (
        <>
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '12px',
              backgroundColor: 'var(--surfaces-glassOverlay)',
              border: '1px solid var(--borders-subtle)',
              borderLeft: '4px solid var(--palette-primary-main)',
              ...calloutStyle,
            }}
          >
            {callout}
          </div>

          <hr style={dividerStyle} />
        </>
      )}

      {/* Divisão 3: Metadata Rows Stack */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          flex: 1,
          ...bodyStyle,
        }}
      >
        {children}
      </div>
    </article>
  );
}
