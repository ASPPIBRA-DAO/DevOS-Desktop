import './postfeed-native.css';

import type { UserProfileAbout } from './types';

import React from 'react';

import { toast } from 'src/shared/components/snackbar';

import { isStrictValidWebsite } from '../account/account-general';
import { PostfeedIcon, POSTFEED_SURFACE_VARS } from './postfeed-diamond';

// ----------------------------------------------------------------------

type Props = {
  about: UserProfileAbout;
  onConfigure?: () => void;
};

export function ProfileAbout({ about, onConfigure }: Props) {
  const locationParts = [about.city, about.state, about.country].filter(Boolean);
  const locationLabel = locationParts.length > 0 ? locationParts.join(', ') : 'Não configurado';

  const roleParts = [about.role, about.company].filter(Boolean);
  const roleAndCompany = roleParts.length > 0 ? roleParts.join(' • ') : 'Não configurado';

  const hasUserNumber = Boolean(about.userNumber && about.userNumber.trim().length > 0);
  const hasQuote = Boolean(about.quote && about.quote.trim().length > 0);
  const hasEmail = Boolean(about.email && about.email.trim().length > 0);
  const hasWebsite = Boolean(about.website && about.website.trim().length > 0);

  const handleCopy = async (value: string, label: string) => {
    if (!value) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API indisponível');
      }
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copiado!`);
    } catch {
      toast.error(`Não foi possível copiar ${label.toLowerCase()}.`);
    }
  };

  const isCredentialConfigured = Boolean(hasUserNumber || about.walletAddress);

  const infoItems = [
    {
      key: 'location',
      tag: 'LOC',
      label: 'LOCALIZAÇÃO',
      value: locationLabel,
      configured: locationParts.length > 0,
    },
    {
      key: 'email',
      tag: 'MAIL',
      label: 'E-MAIL',
      value: hasEmail ? about.email : 'Não configurado',
      configured: hasEmail,
    },
    {
      key: 'role',
      tag: 'ROLE',
      label: 'OCUPAÇÃO',
      value: roleAndCompany,
      configured: roleParts.length > 0,
    },
    {
      key: 'website',
      tag: 'WEB',
      label: 'WEBSITE',
      value: hasWebsite ? about.website : 'Não configurado',
      configured: hasWebsite,
      href: hasWebsite && isStrictValidWebsite(about.website) ? about.website : undefined,
    },
  ];

  const configuredInfoCount =
    infoItems.filter((item) => item.configured).length +
    (hasQuote ? 1 : 0) +
    (about.school ? 1 : 0);
  const totalInfoCount = infoItems.length + 1 + (about.school ? 1 : 0);

  return (
    <>
      {/* 1º CARD — Credencial do Cofre */}
      <article
        className="devos-native-card pf-card pf-card--vault"
        data-component="vault-credential"
        data-zone="outer-shell"
        style={POSTFEED_SURFACE_VARS}
      >
        <div className="pf-card__inlay" data-zone="inlay-frame">
          <div className="pf-card__diamond" aria-hidden="true" />

          <header className="pf-card__header" data-zone="header-slot">
            <div className="pf-component-identity">
              <div className="pf-identity-icon" aria-hidden="true">
                <PostfeedIcon name="shield" />
              </div>
              <div className="pf-component-identity__copy">
                <h3 className="pf-component-identity__title">Credencial do Cofre</h3>
                <p className="pf-component-identity__subtitle">Dossiê Soberano</p>
              </div>
            </div>

            {about.walletNetwork ? (
              <span className="pf-card-badge">{about.walletNetwork}</span>
            ) : !isCredentialConfigured && onConfigure ? (
              <button
                type="button"
                className="pf-card-badge pf-card-badge--action"
                onClick={onConfigure}
              >
                Configurar
              </button>
            ) : (
              <span
                className={`pf-card-badge${
                  isCredentialConfigured ? ' pf-card-badge--success' : ''
                }`}
              >
                {isCredentialConfigured ? 'Ativo' : 'Configurar'}
              </span>
            )}
          </header>

          <div className="pf-card__body pf-card__body--tight" data-zone="body-slot">
            <div className="pf-vault__slots">
              <div className="pf-surface-slot pf-surface-slot--compact" data-zone="field-slot">
                <p className="pf-slot-label">Número do Usuário (Perfil Único)</p>
                <div className="pf-data-row">
                  <div className="pf-data-row__main">
                    <span className="pf-data-row__icon">ID</span>
                    <span className="pf-slot-value pf-mono">
                      {hasUserNumber ? about.userNumber : 'Aguardando emissão (BR-...)'}
                    </span>
                  </div>

                  {hasUserNumber && (
                    <button
                      type="button"
                      className="pf-copy-btn"
                      title="Copiar Número do Usuário"
                      aria-label="Copiar Número do Usuário"
                      onClick={() => {
                        void handleCopy(about.userNumber || '', 'Número do usuário');
                      }}
                    >
                      COPIAR
                    </button>
                  )}
                </div>
              </div>

              <div className="pf-surface-slot pf-surface-slot--compact" data-zone="field-slot">
                <p className="pf-slot-label">Endereço Público da Carteira (Cofre)</p>
                <div className="pf-data-row">
                  <div className="pf-data-row__main">
                    <span className="pf-data-row__icon">KEY</span>
                    <span className="pf-slot-value pf-mono">
                      {about.walletAddress || 'Nenhuma carteira vinculada'}
                    </span>
                  </div>

                  {about.walletAddress && (
                    <button
                      type="button"
                      className="pf-copy-btn"
                      title="Copiar Endereço Público da Carteira"
                      aria-label="Copiar Endereço Público da Carteira"
                      onClick={() => {
                        void handleCopy(
                          about.walletAddress || '',
                          'Endereço público da carteira'
                        );
                      }}
                    >
                      COPIAR
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <footer className="pf-vault__footer" data-zone="footer-slot">
            <span>COFRE LOCAL • AES-256-GCM</span>
            <span>SOBERANIA DIGITAL</span>
          </footer>
        </div>
      </article>

      {/* 2º CARD — Identificação & Sobre */}
      <article
        className="devos-native-card pf-card pf-card--identity"
        data-component="identity-profile"
        data-zone="outer-shell"
        style={POSTFEED_SURFACE_VARS}
      >
        <div className="pf-card__inlay" data-zone="inlay-frame">
          <div className="pf-card__diamond" aria-hidden="true" />

          <header className="pf-card__header" data-zone="header-slot">
            <div className="pf-component-identity">
              <div className="pf-identity-icon" aria-hidden="true">
                <PostfeedIcon name="user" />
              </div>
              <div className="pf-component-identity__copy">
                <h3 className="pf-component-identity__title">Identificação &amp; Sobre</h3>
                <p className="pf-component-identity__subtitle">Identidade Civil</p>
              </div>
            </div>

            <span className="pf-card-badge">
              {configuredInfoCount}/{totalInfoCount}
            </span>
          </header>

          <div className="pf-card__body pf-card__body--tight" data-zone="body-slot">
            <div className="pf-surface-slot pf-surface-slot--summary" data-zone="callout-slot">
              <p className="pf-slot-label">Resumo do Perfil</p>
              <p className="pf-identity__summary">
                {hasQuote
                  ? about.quote
                  : 'Nenhuma descrição configurada. Preencha seus dados na aba Identidade Civil.'}
              </p>
            </div>

            <div className="pf-identity__fields">
              {infoItems.map((item) => (
                <div
                  key={item.key}
                  className="pf-surface-slot pf-surface-slot--compact pf-data-row"
                  data-zone="field-slot"
                >
                  <div className="pf-data-row__main">
                    <span className="pf-data-row__icon">{item.tag}</span>
                    <div className="pf-data-row__copy">
                      <span className="pf-data-row__label">{item.label}</span>
                      {item.href ? (
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="pf-data-row__link"
                        >
                          {item.value}
                        </a>
                      ) : (
                        <span className="pf-data-row__value">{item.value}</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {about.school && (
                <div
                  className="pf-surface-slot pf-surface-slot--compact pf-data-row"
                  data-zone="field-slot"
                >
                  <div className="pf-data-row__main">
                    <span className="pf-data-row__icon">EDU</span>
                    <div className="pf-data-row__copy">
                      <span className="pf-data-row__label">FORMAÇÃO</span>
                      <span className="pf-data-row__value">{about.school}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </article>
    </>
  );
}
