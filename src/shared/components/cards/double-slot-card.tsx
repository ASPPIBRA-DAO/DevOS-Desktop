import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';
import type {
  CarbonVariant,
  DoubleSlotCardModel,
  DoubleSlotSurfaceScheme,
  ThemeLiquidGlassVariant,
} from 'src/theme/native';

import React from 'react';

import { SurfaceCardHeader } from 'src/shared/components/surface-card-header';

import {
  getNativeCarbonStyle,
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------
// #01 — DoubleSlotCard (variant: 'double-slot')
// 100% Código Nativo HTML5 (<article>, <div>) + CSS Variables (Zero frameworks externos):
// Geometria Concêntrica: 20px -> p: 10px -> 2 slots internos concêntricos (10px)
// Hierarquia Tema V1: Camada 1 (elevated) na casca de vidro e Camada 2 (recessed) nos slots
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
  /** Acabamento V1 da casca externa quando `surfaceScheme === 'glass-frame'` (padrão: `'crystal'`). */
  glassVariant?: ThemeLiquidGlassVariant;
  /** Acabamento V1 dos slots internos rebaixados quando `surfaceScheme === 'carbon-frame'` (padrão: `'obsidian-gold'`). */
  slotGlassVariant?: ThemeLiquidGlassVariant;
  /** Polimento Safira + Bisel 3D (padrão: `true`). */
  polished?: boolean;
  /** Cor/fundo opcional para a moldura/canaleta intermediária. */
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
  glassVariant = 'crystal',
  slotGlassVariant = 'obsidian-gold',
  polished = true,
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
        position: 'relative',
        border: '1px solid var(--borders-institutional)',
        boxShadow:
          '0 16px 30px -12px rgba(var(--palette-common-blackChannel) / 0.65), inset 0 1px 0 rgba(var(--palette-primary-lightChannel) / 0.28), inset 0 -1px 0 rgba(var(--palette-common-whiteChannel) / 0.06)',
      }
    : (getNativeLiquidGlassStyle({
        variant: glassVariant,
        relief: 'elevated',
        polished,
        borderRadius: 20,
        borderWidth: 1.5,
        rimGap: 3,
      }) as CSSProperties);

  const slotBaseClass = isCarbonFrame
    ? getNativeLiquidGlassClassName({
        variant: slotGlassVariant,
        relief: 'recessed',
        polished,
      })
    : 'devos-native-card';

  const slotBaseStyle: CSSProperties = isCarbonFrame
    ? {
        ...(getNativeLiquidGlassStyle({
          variant: slotGlassVariant,
          relief: 'recessed',
          polished,
          borderRadius: 10,
          borderWidth: 1.25,
          rimGap: 3,
        }) as CSSProperties),
        color: 'var(--palette-common-white)',
      }
    : {
        ...carbonCss,
        borderRadius: '10px',
        border: '1px solid var(--borders-institutional)',
        boxShadow: 'inset 0 2px 8px rgba(var(--palette-common-blackChannel) / 0.55)',
        color: 'var(--palette-common-white)',
      };

  const outerClass = isCarbonFrame
    ? ['devos-native-card', className ?? ''].filter(Boolean).join(' ')
    : getNativeLiquidGlassClassName({
        variant: glassVariant,
        relief: 'elevated',
        polished,
        className: ['devos-native-card', className ?? ''].filter(Boolean).join(' '),
      });

  return (
    <article
      data-card-frame-id="01"
      data-card-frame-variant="double-slot"
      data-card-surface-scheme={resolvedScheme}
      className={outerClass}
      style={{
        ...outerShellStyle,
        ...(frameBackground ? { background: frameBackground } : {}),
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
