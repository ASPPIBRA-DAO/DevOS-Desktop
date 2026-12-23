import type { CSSProperties } from 'react';
import type { EcosystemMetrics } from '../types/home';
import type { ThemeGemstoneKey } from 'src/theme/native';

import React from 'react';

import { Iconify } from 'src/shared/components/iconify';

import {
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------
// Números do Ecossistema & Crescimento da Comunidade (DevOS Node)
// 100% Nativo HTML5 + CSS Variables + Tema V1 (Crystal + Gemas Brasileiras)
// ----------------------------------------------------------------------

type Props = {
  metrics: EcosystemMetrics;
};

export function AppEcosystemNumbers({ metrics }: Props) {
  const items: ReadonlyArray<{
    title: string;
    total: string | number;
    icon: string;
    gem: ThemeGemstoneKey;
  }> = [
    {
      title: 'Membros Ativos',
      total: metrics.activeMembers.toLocaleString('pt-BR'),
      icon: 'solar:users-group-rounded-bold-duotone',
      gem: 'skyblue',
    },
    {
      title: 'Projetos',
      total: metrics.activeProjects,
      icon: 'solar:folder-with-files-bold-duotone',
      gem: 'ouro',
    },
    {
      title: 'Parceiros',
      total: metrics.strategicPartners,
      icon: 'solar:handshake-bold-duotone',
      gem: 'paraiba',
    },
    {
      title: 'Propostas DAO',
      total: metrics.openProposals,
      icon: 'solar:diploma-bold-duotone',
      gem: 'ametista',
    },
  ];

  const cardClass = getNativeLiquidGlassClassName({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
  });
  const cardStyle = getNativeLiquidGlassStyle({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
    borderRadius: 18,
    borderWidth: 1.5,
    rimGap: 3,
  }) as CSSProperties;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gap: '16px',
      }}
    >
      {items.map((item) => (
        <article
          key={item.title}
          className={`${cardClass} ${getNativeGemAccentClassName(item.gem)}`}
          style={{
            ...cardStyle,
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: '8px',
          }}
        >
          <div
            className="devos-gem-accent-tag"
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Iconify icon={item.icon} width={24} />
          </div>

          <div
            className="devos-typography-h5"
            style={{
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
              color: 'var(--palette-text-primary)',
            }}
          >
            {item.total}
          </div>

          <div className="devos-gem-accent-rule" style={{ width: '100%' }} aria-hidden="true" />

          <span
            className="devos-typography-caption"
            style={{ color: 'var(--palette-text-secondary)', fontWeight: 600 }}
          >
            {item.title}
          </span>
        </article>
      ))}
    </div>
  );
}

export function AppNetworkGrowth({ metrics }: Props) {
  const outerClass = getNativeLiquidGlassClassName({
    variant: 'obsidian-gold',
    relief: 'elevated',
    polished: true,
  });
  const outerStyle = getNativeLiquidGlassStyle({
    variant: 'obsidian-gold',
    relief: 'elevated',
    polished: true,
    borderRadius: 20,
    borderWidth: 1.5,
    rimGap: 3,
  }) as CSSProperties;

  const slotClass = getNativeLiquidGlassClassName({
    variant: 'obsidian',
    relief: 'recessed',
    polished: true,
  });
  const slotStyle = getNativeLiquidGlassStyle({
    variant: 'obsidian',
    relief: 'recessed',
    polished: true,
    borderRadius: 12,
    borderWidth: 1.25,
    rimGap: 3,
  }) as CSSProperties;

  const rows = [
    { label: 'Novos Membros', value: `+${metrics.periodGrowth.members}` },
    { label: 'Indicações', value: `+${metrics.periodGrowth.referrals}` },
    { label: 'Parceiros', value: `+${metrics.periodGrowth.partners}` },
  ];

  return (
    <article
      className={outerClass}
      style={{
        ...outerStyle,
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span
          className="devos-typography-subtitle2"
          style={{ fontWeight: 700, color: 'var(--palette-common-white)' }}
        >
          Crescimento da Comunidade
        </span>
        <span
          className="devos-gem-accent-tag"
          style={{
            padding: '2px 8px',
            borderRadius: '999px',
            fontSize: '0.66rem',
            fontWeight: 800,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
          }}
        >
          Ciclo Ativo
        </span>
      </div>

      <div className="devos-gem-accent-rule" aria-hidden="true" />

      <div
        className={slotClass}
        style={{
          ...slotStyle,
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        {rows.map((row) => (
          <div
            key={row.label}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span
              className="devos-typography-body2"
              style={{ color: 'rgba(var(--palette-common-whiteChannel) / 0.85)' }}
            >
              {row.label}
            </span>
            <span
              className="devos-typography-subtitle2 devos-gem-accent-text"
              style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </article>
  );
}
