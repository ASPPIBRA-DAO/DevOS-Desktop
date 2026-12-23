import type { CSSProperties } from 'react';
import type { ThemeGemstoneKey, ThemeLiquidGlassVariant } from 'src/theme/native';

import React from 'react';
import { useNavigate } from 'react-router';

import { paths } from 'src/app/router/paths';

import { Iconify } from 'src/shared/components/iconify';
import { SkeuoButton } from 'src/shared/components/buttons';

import {
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------
// Dashboard Institucional — DevOS Cockpit (100% Nativo HTML5 + Tema V1)
// Zero frameworks CSS-in-JS externos · Zero animações
// ----------------------------------------------------------------------

const COCKPIT_KPIS: ReadonlyArray<{
  label: string;
  value: string;
  subtext: string;
  gem: ThemeGemstoneKey;
  icon: string;
}> = [
  {
    label: 'Total de Nós Ativos',
    value: '128 Nós',
    subtext: 'Rede global de armazenamento',
    gem: 'ouro',
    icon: 'solar:server-square-bold-duotone',
  },
  {
    label: 'Capacidade Total Pinada',
    value: '512 TB',
    subtext: 'Replicação mínima 3x por CID',
    gem: 'paraiba',
    icon: 'solar:ssd-round-linear',
  },
  {
    label: 'SLA Médio da Rede',
    value: '99,98%',
    subtext: 'Desafios DePIN validados com sucesso',
    gem: 'skyblue',
    icon: 'solar:shield-check-bold-duotone',
  },
  {
    label: 'Tesouraria / Staking',
    value: '6.400.000 ASPPBR',
    subtext: 'Bloqueado em smart contract de nós',
    gem: 'ametista',
    icon: 'solar:wallet-money-bold-duotone',
  },
];

const COCKPIT_MODULES: ReadonlyArray<{
  id: string;
  title: string;
  badge: string;
  description: string;
  buttonLabel: string;
  href: string;
  icon: string;
  slotVariant: ThemeLiquidGlassVariant;
  gem: ThemeGemstoneKey;
}> = [
  {
    id: 'cadastre',
    title: 'Banco de Dados Imobiliário & Auditoria',
    badge: 'Pronto para Análise',
    description:
      'Motor de conciliação territorial com SQLite segregado em modo WAL, proveniência SHA-256 e emissão de laudos oficiais.',
    buttonLabel: 'Acessar Banco Imobiliário',
    href: paths.devos.cadastre,
    icon: 'solar:city-bold-duotone',
    slotVariant: 'smoked-gold',
    gem: 'ouro',
  },
  {
    id: 'ipfs',
    title: 'Armazenamento Descentralizado IPFS (Kubo)',
    badge: 'Módulo 11 Ativo',
    description:
      'Controle operacional do nó Kubo, upload/download em streaming com SHA-256 e resolução de desafios DePIN ADR-012.',
    buttonLabel: 'Acessar Armazenamento IPFS',
    href: paths.devos.ipfs,
    icon: 'solar:server-path-bold-duotone',
    slotVariant: 'paraiba',
    gem: 'paraiba',
  },
];

export function CockpitDashboardPage() {
  const navigate = useNavigate();

  const crystalShellClass = getNativeLiquidGlassClassName({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
  });
  const crystalShellStyle = getNativeLiquidGlassStyle({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
    borderRadius: 20,
    borderWidth: 1.5,
    rimGap: 3,
  }) as CSSProperties;

  return (
    <div
      style={{
        padding: '24px',
        maxWidth: '1400px',
        margin: '0 auto',
        width: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: '24px',
      }}
    >
      {/* Cabeçalho Institucional */}
      <header
        style={{
          paddingBottom: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <h1
            className="devos-typography-h3"
            style={{
              margin: 0,
              fontWeight: 800,
              color: 'var(--palette-text-primary)',
            }}
          >
            DevOS Admin
          </h1>
          <span
            className={getNativeGemAccentClassName('ouro', 'tag')}
            style={{
              padding: '3px 10px',
              borderRadius: '999px',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
            }}
          >
            Edição Administrador
          </span>
        </div>
        <p
          className="devos-typography-body2"
          style={{
            margin: 0,
            color: 'var(--palette-text-secondary)',
          }}
        >
          Painel Institucional de Administração de Cluster &amp; Governança ASPPIBRA DAO
        </p>
        <div className={getNativeGemAccentClassName('ouro', 'rule')} aria-hidden="true" />
      </header>

      {/* Grade de 4 KPIs Institucionais (Camada 1 Crystal + Camada 3 Gemas) */}
      <section
        aria-label="Indicadores do Cluster"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '20px',
        }}
      >
        {COCKPIT_KPIS.map((kpi) => (
          <article
            key={kpi.label}
            className={`${crystalShellClass} ${getNativeGemAccentClassName(kpi.gem)}`}
            style={{
              ...crystalShellStyle,
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
              }}
            >
              <span
                className="devos-typography-caption"
                style={{
                  color: 'var(--palette-text-secondary)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  fontWeight: 700,
                }}
              >
                {kpi.label}
              </span>
              <span className="devos-gem-accent-text" style={{ display: 'inline-flex' }}>
                <Iconify icon={kpi.icon} width={20} />
              </span>
            </div>

            <div
              className="devos-typography-h4"
              style={{
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
                color: 'var(--palette-text-primary)',
              }}
            >
              {kpi.value}
            </div>

            <div className="devos-gem-accent-rule" aria-hidden="true" />

            <span
              className="devos-typography-caption"
              style={{ color: 'var(--palette-text-secondary)' }}
            >
              {kpi.subtext}
            </span>
          </article>
        ))}
      </section>

      {/* Acesso Direto às Ferramentas Críticas (Camada 1 Crystal + Camada 2 Recessed Gem Slot) */}
      <section
        aria-label="Módulos Institucionais"
        style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
      >
        {COCKPIT_MODULES.map((mod) => {
          const innerSlotClass = getNativeLiquidGlassClassName({
            variant: mod.slotVariant,
            relief: 'recessed',
            polished: true,
          });
          const innerSlotStyle = getNativeLiquidGlassStyle({
            variant: mod.slotVariant,
            relief: 'recessed',
            polished: true,
            borderRadius: 14,
            borderWidth: 1.25,
            rimGap: 3,
          }) as CSSProperties;

          return (
            <article
              key={mod.id}
              className={crystalShellClass}
              style={{
                ...crystalShellStyle,
                padding: '16px',
              }}
            >
              <div
                className={innerSlotClass}
                style={{
                  ...innerSlotStyle,
                  padding: '20px 22px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '18px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '16px',
                    flex: '1 1 360px',
                    minWidth: 0,
                  }}
                >
                  <div
                    className={getNativeGemAccentClassName(mod.gem, 'tag')}
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Iconify icon={mod.icon} width={26} />
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        flexWrap: 'wrap',
                        marginBottom: '4px',
                      }}
                    >
                      <h2
                        className="devos-typography-h6"
                        style={{
                          margin: 0,
                          fontWeight: 800,
                          color: 'var(--palette-text-primary)',
                        }}
                      >
                        {mod.title}
                      </h2>
                      <span
                        className={getNativeGemAccentClassName(mod.gem, 'tag')}
                        style={{
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          letterSpacing: '0.04em',
                        }}
                      >
                        {mod.badge}
                      </span>
                    </div>
                    <p
                      className="devos-typography-body2"
                      style={{
                        margin: 0,
                        color: 'var(--palette-text-secondary)',
                      }}
                    >
                      {mod.description}
                    </p>
                  </div>
                </div>

                <SkeuoButton
                  variant="solid"
                  tone="gold"
                  size="md"
                  onClick={() => navigate(mod.href)}
                  endIcon={<Iconify icon="solar:double-alt-arrow-right-bold-duotone" width={18} />}
                >
                  {mod.buttonLabel}
                </SkeuoButton>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}

// Alias de compatibilidade com nomenclatura anterior
export const CockpitDashboardView = CockpitDashboardPage;
