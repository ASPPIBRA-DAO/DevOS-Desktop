import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';
import type { CarbonVariant, ThemeLiquidGlassVariant } from 'src/theme/native';

import React from 'react';

import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

import {
  getNativeCarbonStyle,
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------
// #02 — HeaderSlotCard (variant: 'header-slot')
// 100% Código Nativo HTML5 (<article>, <div>) + CSS Variables (Zero frameworks externos):
// Geometria Concêntrica: 20px -> p: 10px -> 1 slot de cabeçalho (10px) + corpo aberto
// ----------------------------------------------------------------------

export interface HeaderSlotCardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  icon: string;
  title: ReactNode;
  subtitle?: ReactNode;
  headerAction?: ReactNode;
  carbonVariant?: CarbonVariant;
  glassVariant?: ThemeLiquidGlassVariant;
  polished?: boolean;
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
  glassVariant = 'crystal',
  polished = true,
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

  return (
    <article
      data-card-frame-id="02"
      data-card-frame-variant="header-slot"
      className={outerClass}
      style={{
        ...outerGlassStyle,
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
          boxShadow: 'inset 0 2px 8px rgba(var(--palette-common-blackChannel) / 0.55)',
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
