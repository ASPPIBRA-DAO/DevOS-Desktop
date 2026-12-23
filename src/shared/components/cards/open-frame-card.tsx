import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';
import type { CarbonVariant } from 'src/theme/native';

import React from 'react';

import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

import { getNativeCarbonStyle } from 'src/theme/native';

// ----------------------------------------------------------------------
// #03 — OpenFrameCard (variant: 'open-frame')
// 100% Código Nativo HTML5 (<article>, <div>, <footer>) + CSS Variables (Zero frameworks externos):
// Geometria Nativa Pura: 20px -> p: 16px -> Header aberto + Field slots (12px) + Footer aberto
// ----------------------------------------------------------------------

export interface OpenFrameCardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  icon: string;
  title: ReactNode;
  subtitle?: ReactNode;
  headerAction?: ReactNode;
  footer?: ReactNode;
  carbonVariant?: CarbonVariant;
  headerStyle?: CSSProperties;
  bodyStyle?: CSSProperties;
  footerStyle?: CSSProperties;
  children: ReactNode;
}

export function OpenFrameCard({
  icon,
  title,
  subtitle,
  headerAction,
  footer,
  carbonVariant = 'twill-2x2',
  headerStyle,
  bodyStyle,
  footerStyle,
  children,
  style,
  className,
  ...other
}: OpenFrameCardProps) {
  const carbonCss = getNativeCarbonStyle({
    variant: carbonVariant,
    weaveSize: 5,
    gloss: 0,
    scheme: 'dark',
  });

  const outerClass = ['devos-native-card', className ?? ''].filter(Boolean).join(' ');

  return (
    <article
      data-card-frame-id="03"
      data-card-frame-variant="open-frame"
      className={outerClass}
      style={{
        ...carbonCss,
        position: 'relative',
        boxSizing: 'border-box',
        padding: '16px',
        borderRadius: '20px',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        overflow: 'hidden',
        border: '1px solid var(--borders-institutional)',
        boxShadow:
          '0 16px 30px -12px rgba(var(--palette-common-blackChannel) / 0.65), inset 0 1px 0 rgba(var(--palette-primary-lightChannel) / 0.28), inset 0 -1px 0 rgba(var(--palette-common-whiteChannel) / 0.06)',
        color: 'var(--palette-common-white)',
        ...style,
      }}
      {...other}
    >
      {/* Open Header Zone: Direto na casca externa (Sem slot caixa) */}
      <div style={{ padding: '0 4px', ...headerStyle }}>
        <SurfaceCardHeader
          slot
          icon={icon}
          title={title}
          subtitle={subtitle}
          action={headerAction}
        />
      </div>

      {/* Corpo com Slots Internos Empilhados (R = 12px) */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          flex: 1,
          justifyContent: 'center',
          ...bodyStyle,
        }}
      >
        {children}
      </div>

      {/* Open Footer Status Zone */}
      {footer && <footer style={{ padding: '0 4px', ...footerStyle }}>{footer}</footer>}
    </article>
  );
}
