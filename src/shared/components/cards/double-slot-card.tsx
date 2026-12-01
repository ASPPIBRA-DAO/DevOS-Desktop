import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';
import type { CarbonVariant, DoubleSlotCardModel, DoubleSlotSurfaceScheme } from 'src/theme';

import React from 'react';

import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

import { getNativeCarbonStyle } from 'src/theme';

// ----------------------------------------------------------------------
// #01 — DoubleSlotCard (variant: 'double-slot')
// 100% Código Nativo HTML5 (<article>, <div>) + CSS Variables (Zero @mui/material):
// Geometria Concêntrica: 20px -> p: 10px -> 2 slots internos concêntricos (10px)
// ----------------------------------------------------------------------

export type { DoubleSlotSurfaceScheme };

export interface DoubleSlotCardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  icon: string;
  title: ReactNode;
  subtitle?: ReactNode;
  headerAction?: ReactNode;
  /** Esquema de superfície: `'carbon-frame'` (Casca Carbono + Slots Vidro) ou `'glass-frame'` (Casca Vidro + Slots Carbono). */
  surfaceScheme?: DoubleSlotSurfaceScheme;
  /** Alias para `surfaceScheme`: `'1'` / `'#1'` -> `'carbon-frame'`, `'2'` / `'#2'` -> `'glass-frame'`. */
  model?: DoubleSlotCardModel;
  carbonVariant?: CarbonVariant;
  /** Cor/fundo opcional para a moldura/canaleta intermediária (ex.: 'var(--palette-primary-light)'). */
  frameBackground?: string;
  headerStyle?: CSSProperties;
  bodyStyle?: CSSProperties;
  children: ReactNode;
}

export function DoubleSlotCard({
  icon,
  title,
  subtitle,
  headerAction,
  surfaceScheme,
  model,
  carbonVariant = 'twill-2x2',
  frameBackground,
  headerStyle,
  bodyStyle,
  children,
  style,
  className,
  ...other
}: DoubleSlotCardProps) {
  const resolvedScheme: DoubleSlotSurfaceScheme =
    surfaceScheme ??
    (model === '1' || model === '#1' || model === 1 ? 'carbon-frame' : 'glass-frame');
  const isCarbonFrame = resolvedScheme === 'carbon-frame';

  const carbonCss = getNativeCarbonStyle({
    variant: carbonVariant,
    weaveSize: 5,
    gloss: 0,
    scheme: 'dark',
  });

  const outerShellStyle: CSSProperties = isCarbonFrame
    ? {
        ...carbonCss,
        border: '1px solid var(--borders-institutional)',
        boxShadow:
          '0 16px 30px -12px rgba(var(--palette-common-blackChannel) / 0.65), inset 0 1px 0 rgba(var(--palette-primary-lightChannel) / 0.28), inset 0 -1px 0 rgba(var(--palette-common-whiteChannel) / 0.06)',
      }
    : {};

  const slotBaseClass = isCarbonFrame ? 'devos-liquid-glass' : 'devos-native-card';
  const slotBaseStyle: CSSProperties = isCarbonFrame
    ? {
        borderRadius: '10px',
        color: 'var(--palette-common-white)',
        ['--glass-radius' as string]: '10px',
        ['--glass-border-width' as string]: '1.25px',
      }
    : {
        ...carbonCss,
        borderRadius: '10px',
        border: '1px solid var(--borders-institutional)',
        boxShadow: 'inset 0 2px 8px rgba(var(--palette-common-blackChannel) / 0.55)',
        color: 'var(--palette-common-white)',
      };

  const outerClass = [
    'devos-native-card',
    !isCarbonFrame ? 'devos-liquid-glass' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article
      data-card-frame-id="01"
      data-card-frame-variant="double-slot"
      data-card-surface-scheme={resolvedScheme}
      className={outerClass}
      style={{
        ...outerShellStyle,
        ...(frameBackground ? { background: frameBackground } : {}),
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
      {/* Slot 1: Cabeçalho Concêntrico (R = 20px - 10px = 10px) */}
      <div
        className={slotBaseClass}
        style={{
          ...slotBaseStyle,
          padding: '12px 16px',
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

      {/* Slot 2: Corpo Concêntrico (R = 20px - 10px = 10px) */}
      <div
        className={slotBaseClass}
        style={{
          ...slotBaseStyle,
          padding: '16px',
          flex: 1,
          ...bodyStyle,
        }}
      >
        {children}
      </div>
    </article>
  );
}
