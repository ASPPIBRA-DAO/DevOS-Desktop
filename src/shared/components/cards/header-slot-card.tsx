import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';
import type { CarbonVariant } from 'src/theme';

import React from 'react';

import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

import { getNativeCarbonStyle } from 'src/theme';

// ----------------------------------------------------------------------
// #02 — HeaderSlotCard (variant: 'header-slot')
// 100% Código Nativo HTML5 (<article>, <div>) + CSS Variables (Zero @mui/material):
// Geometria Concêntrica: 20px -> p: 10px -> 1 slot de cabeçalho (10px) + corpo aberto
// ----------------------------------------------------------------------

export interface HeaderSlotCardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  icon: string;
  title: ReactNode;
  subtitle?: ReactNode;
  headerAction?: ReactNode;
  carbonVariant?: CarbonVariant;
  headerStyle?: CSSProperties;
  bodyStyle?: CSSProperties;
  children: ReactNode;
}

export function HeaderSlotCard({
  icon,
  title,
  subtitle,
  headerAction,
  carbonVariant = 'twill-2x2',
  headerStyle,
  bodyStyle,
  children,
  style,
  className,
  ...other
}: HeaderSlotCardProps) {
  const carbonCss = getNativeCarbonStyle({
    variant: carbonVariant,
    weaveSize: 5,
    gloss: 0,
    scheme: 'dark',
  });

  const outerClass = ['devos-native-card', 'devos-liquid-glass', className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <article
      data-card-frame-id="02"
      data-card-frame-variant="header-slot"
      className={outerClass}
      style={{
        ['--glass-radius' as string]: '20px',
        padding: '10px',
        borderRadius: '20px',
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        overflow: 'hidden',
        ...style,
      }}
      {...other}
    >
      {/* Único Slot Encapsulado: Cabeçalho Concêntrico (R = 20px - 10px = 10px) */}
      <div
        className="devos-native-card"
        style={{
          ...carbonCss,
          padding: '12px 16px',
          borderRadius: '10px',
          border: '1px solid var(--borders-institutional)',
          color: 'var(--palette-common-white)',
          ...headerStyle,
        }}
      >
        <SurfaceCardHeader
          slot
          icon={icon}
          title={title}
          subtitle={subtitle}
          action={headerAction}
        />
      </div>

      {/* Corpo Aberto Direto na Base do Card (Sem 2ª divisão/caixa) */}
      <div
        style={{
          padding: '8px',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          ...bodyStyle,
        }}
      >
        {children}
      </div>
    </article>
  );
}
