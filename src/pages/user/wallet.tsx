import type { CSSProperties } from 'react';

import React from 'react';

import { Iconify } from 'src/shared/components/iconify';

import { CONFIG } from 'src/global-config';
import {
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------
// Página Carteira (DevOS Node) — 100% Nativo HTML5 + CSS Variables + Tema V1
// Zero frameworks CSS-in-JS externos · Zero animações
// ----------------------------------------------------------------------

const metadata = { title: `Carteira - ${CONFIG.appName}` };

export function UserWalletPage() {
  const outerShellClass = getNativeLiquidGlassClassName({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
  });
  const outerShellStyle = getNativeLiquidGlassStyle({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
    borderRadius: 20,
    borderWidth: 1.5,
    rimGap: 3,
  }) as CSSProperties;

  const vaultSlotClass = getNativeLiquidGlassClassName({
    variant: 'obsidian-gold',
    relief: 'recessed',
    polished: true,
  });
  const vaultSlotStyle = getNativeLiquidGlassStyle({
    variant: 'obsidian-gold',
    relief: 'recessed',
    polished: true,
    borderRadius: 14,
    borderWidth: 1.25,
    rimGap: 3,
  }) as CSSProperties;

  const rewardsSlotClass = getNativeLiquidGlassClassName({
    variant: 'smoked-gold',
    relief: 'recessed',
    polished: true,
  });
  const rewardsSlotStyle = getNativeLiquidGlassStyle({
    variant: 'smoked-gold',
    relief: 'recessed',
    polished: true,
    borderRadius: 14,
    borderWidth: 1.25,
    rimGap: 3,
  }) as CSSProperties;

  return (
    <>
      <title>{metadata.title}</title>

      <div
        style={{
          padding: '24px',
          maxWidth: '1440px',
          margin: '0 auto',
          width: '100%',
          boxSizing: 'border-box',
        }}
      >
        <section
          aria-label="Carteira do Operador"
          className={outerShellClass}
          style={{
            ...outerShellStyle,
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
          }}
        >
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0 }}>
              <div
                className={getNativeGemAccentClassName('ouro', 'tag')}
                style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Iconify icon="solar:wallet-linear" width={26} />
              </div>

              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h1
                    className="devos-typography-h5"
                    style={{
                      margin: 0,
                      fontWeight: 800,
                      color: 'var(--palette-text-primary)',
                    }}
                  >
                    Carteira
                  </h1>
                  <span
                    className={getNativeGemAccentClassName('ouro', 'tag')}
                    style={{
                      padding: '2px 8px',
                      borderRadius: '6px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Custódia Local
                  </span>
                </div>
                <p
                  className="devos-typography-body2"
                  style={{
                    margin: '4px 0 0',
                    color: 'var(--palette-text-secondary)',
                  }}
                >
                  Espaço reservado para gestão de chaves, saldos, recompensas do nó e custódia pessoal do operador.
                </p>
              </div>
            </div>
          </header>

          <div className={getNativeGemAccentClassName('ouro', 'rule')} aria-hidden="true" />

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '16px',
            }}
          >
            <div
              className={vaultSlotClass}
              style={{
                ...vaultSlotStyle,
                padding: '18px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <span
                className="devos-gem-accent-text"
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                Cofre Soberano · Ed25519
              </span>
              <span
                className="devos-typography-subtitle1"
                style={{ fontWeight: 700, color: 'var(--palette-common-white)' }}
              >
                Chaves &amp; Assinaturas Locais
              </span>
              <span
                className="devos-typography-caption"
                style={{ color: 'rgba(var(--palette-common-whiteChannel) / 0.72)' }}
              >
                Proteção em hardware local sem exposição de segredos externos.
              </span>
            </div>

            <div
              className={rewardsSlotClass}
              style={{
                ...rewardsSlotStyle,
                padding: '18px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <span
                className={getNativeGemAccentClassName('ouro', 'text')}
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                Operação DePIN
              </span>
              <span
                className="devos-typography-subtitle1"
                style={{ fontWeight: 700, color: 'var(--palette-text-primary)' }}
              >
                Saldos &amp; Recompensas do Nó
              </span>
              <span
                className="devos-typography-caption"
                style={{ color: 'var(--palette-text-secondary)' }}
              >
                Acompanhamento auditável das liquidações e provas de custódia.
              </span>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

export default UserWalletPage;
