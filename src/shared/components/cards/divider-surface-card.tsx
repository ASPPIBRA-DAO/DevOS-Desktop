import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';
import type { ThemeGemstoneKey, ThemeLiquidGlassVariant } from 'src/theme/native';

import React from 'react';

import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

import {
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------
// #04 — DividerSurfaceCard (variant: 'divider-surface')
// 100% Código Nativo HTML5 (<article>, <div>, <hr>) + CSS Variables (Zero frameworks externos):
// 1 Único Card (20px -> p: 16px -> gap: 14px): Superfície contínua segmentada por <hr> + Callout + Lista
// Hierarquia Tema V1: Camada 1 (elevated) na casca, Camada 2 (recessed) no callout, Camada 3 na régua gemológica
// ----------------------------------------------------------------------

export interface DividerSurfaceCardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  icon: string;
  title: ReactNode;
  subtitle?: ReactNode;
  headerAction?: ReactNode;
  callout?: ReactNode;
  glassVariant?: ThemeLiquidGlassVariant;
  calloutVariant?: ThemeLiquidGlassVariant;
  gem?: ThemeGemstoneKey;
  polished?: boolean;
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
  glassVariant = 'crystal',
  calloutVariant = 'smoked-gold',
  gem = 'ouro',
  polished = true,
  headerStyle,
  calloutStyle,
  bodyStyle,
  children,
  style,
  className,
  ...other
}: DividerSurfaceCardProps) {
  const outerClass = getNativeLiquidGlassClassName({
    variant: glassVariant,
    relief: 'elevated',
    polished,
    className: ['devos-native-card', className ?? ''].filter(Boolean).join(' '),
  });

  const outerGlassStyle = getNativeLiquidGlassStyle({
    variant: glassVariant,
    relief: 'elevated',
    polished,
    borderRadius: 20,
    borderWidth: 1.5,
    rimGap: 3,
  }) as CSSProperties;

  const calloutClass = getNativeLiquidGlassClassName({
    variant: calloutVariant,
    relief: 'recessed',
    polished,
  });

  const calloutGlassStyle = getNativeLiquidGlassStyle({
    variant: calloutVariant,
    relief: 'recessed',
    polished,
    borderRadius: 12,
    borderWidth: 1.25,
    rimGap: 3,
  }) as CSSProperties;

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
        ...outerGlassStyle,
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

      <div className={getNativeGemAccentClassName(gem, 'rule')} aria-hidden="true" />

      {/* Divisão 2: Callout / Bio Slot Rebaixado (Camada 2 · R = 12px) */}
      {callout && (
        <>
          <div
            className={calloutClass}
            style={{
              ...calloutGlassStyle,
              padding: '12px 14px',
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
