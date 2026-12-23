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
// Página Chat (DevOS Node) — 100% Nativo HTML5 + CSS Variables + Tema V1
// Zero frameworks CSS-in-JS externos · Zero animações
// ----------------------------------------------------------------------

const metadata = { title: `Chat - ${CONFIG.appName}` };

export function ChatPage() {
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

  const channelSlotClass = getNativeLiquidGlassClassName({
    variant: 'paraiba',
    relief: 'recessed',
    polished: true,
  });
  const channelSlotStyle = getNativeLiquidGlassStyle({
    variant: 'paraiba',
    relief: 'recessed',
    polished: true,
    borderRadius: 14,
    borderWidth: 1.25,
    rimGap: 3,
  }) as CSSProperties;

  const directSlotClass = getNativeLiquidGlassClassName({
    variant: 'skyblue',
    relief: 'recessed',
    polished: true,
  });
  const directSlotStyle = getNativeLiquidGlassStyle({
    variant: 'skyblue',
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
          aria-label="Comunicação da Rede"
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
                className={getNativeGemAccentClassName('paraiba', 'tag')}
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
                <Iconify icon="solar:chat-round-dots-linear" width={26} />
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
                    Chat
                  </h1>
                  <span
                    className={getNativeGemAccentClassName('paraiba', 'tag')}
                    style={{
                      padding: '2px 8px',
                      borderRadius: '6px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Canais P2P
                  </span>
                </div>
                <p
                  className="devos-typography-body2"
                  style={{
                    margin: '4px 0 0',
                    color: 'var(--palette-text-secondary)',
                  }}
                >
                  Espaço reservado para conversas e comunicação entre operadores e membros da rede.
                </p>
              </div>
            </div>
          </header>

          <div className={getNativeGemAccentClassName('paraiba', 'rule')} aria-hidden="true" />

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '16px',
            }}
          >
            <div
              className={channelSlotClass}
              style={{
                ...channelSlotStyle,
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
                Coordenação Operacional
              </span>
              <span
                className="devos-typography-subtitle1"
                style={{ fontWeight: 700, color: 'var(--palette-text-primary)' }}
              >
                Salas de Operadores de Nó
              </span>
              <span
                className="devos-typography-caption"
                style={{ color: 'var(--palette-text-secondary)' }}
              >
                Avisos técnicos, sincronização de peers e governança da malha.
              </span>
            </div>

            <div
              className={directSlotClass}
              style={{
                ...directSlotStyle,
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
                Mensageria Verificada
              </span>
              <span
                className="devos-typography-subtitle1"
                style={{ fontWeight: 700, color: 'var(--palette-text-primary)' }}
              >
                Identidade Assinada pelo Cofre
              </span>
              <span
                className="devos-typography-caption"
                style={{ color: 'var(--palette-text-secondary)' }}
              >
                Autenticação soberana vinculada à credencial local do operador.
              </span>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

export default ChatPage;
