import type { CSSProperties } from 'react';
import type { GovernanceHighlight } from '../types/home';

import React from 'react';

import { RouterLink } from 'src/app/router/components/router-link';

import { Iconify } from 'src/shared/components/iconify';
import { SkeuoButton } from 'src/shared/components/buttons';

import {
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

import { fToNow } from '../utils/format-time';

// ----------------------------------------------------------------------
// Governança em Destaque (DevOS Node) — 100% Nativo HTML5 + Tema V1
// Camada 1: Crystal Elevated · Camada 2: Ametista Recessed · Camada 3: Ouro & Ametista
// ----------------------------------------------------------------------

type Props = {
  highlight: GovernanceHighlight;
};

export function AppGovernanceHighlight({ highlight }: Props) {
  const outerClass = getNativeLiquidGlassClassName({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
  });
  const outerStyle = getNativeLiquidGlassStyle({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
    borderRadius: 20,
    borderWidth: 1.5,
    rimGap: 3,
  }) as CSSProperties;

  const innerSlotClass = getNativeLiquidGlassClassName({
    variant: 'ametista',
    relief: 'recessed',
    polished: true,
  });
  const innerSlotStyle = getNativeLiquidGlassStyle({
    variant: 'ametista',
    relief: 'recessed',
    polished: true,
    borderRadius: 14,
    borderWidth: 1.25,
    rimGap: 3,
  }) as CSSProperties;

  return (
    <article
      className={outerClass}
      style={{
        ...outerStyle,
        padding: '18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <h3
          className="devos-typography-subtitle1"
          style={{
            margin: 0,
            fontWeight: 800,
            color: 'var(--palette-text-primary)',
          }}
        >
          Governança em Destaque
        </h3>

        <SkeuoButton component={RouterLink} href="/devos/infrastructure" variant="ghost" size="sm">
          Ver Todas
        </SkeuoButton>
      </header>

      <div className={getNativeGemAccentClassName('ametista', 'rule')} aria-hidden="true" />

      <div
        className={innerSlotClass}
        style={{
          ...innerSlotStyle,
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="devos-gem-accent-text" style={{ display: 'inline-flex' }}>
            <Iconify icon="solar:diploma-bold-duotone" width={20} />
          </span>
          <span
            className="devos-typography-subtitle2"
            style={{ fontWeight: 700, color: 'var(--palette-text-primary)' }}
          >
            Proposta Ativa #{highlight.proposalId}
          </span>
        </div>

        <p
          className="devos-typography-body2"
          style={{ margin: 0, color: 'var(--palette-text-secondary)' }}
        >
          {highlight.title}
        </p>

        <div
          style={{
            paddingTop: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span
            className="devos-typography-caption"
            style={{ color: 'var(--palette-text-disabled)' }}
          >
            Encerra {fToNow(highlight.votingDeadline)}
          </span>

          <SkeuoButton
            component={RouterLink}
            href="/devos/infrastructure"
            variant="solid"
            tone="gold"
            size="sm"
          >
            Votar Agora
          </SkeuoButton>
        </div>
      </div>
    </article>
  );
}
