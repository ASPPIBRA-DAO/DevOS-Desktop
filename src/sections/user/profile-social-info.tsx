import './postfeed-native.css';

import type { UserProfileSocials } from './types';

import React from 'react';

import { PostfeedIcon, POSTFEED_SURFACE_VARS } from './postfeed-diamond';

// ----------------------------------------------------------------------

type Props = {
  socials: UserProfileSocials;
  onConfigure?: () => void;
};

function formatDisplayUrl(rawUrl: string): string {
  return rawUrl.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
}

export function ProfileSocialInfo({ socials, onConfigure }: Props) {
  const socialList = [
    {
      name: 'Facebook',
      shortLabel: 'f',
      url: socials.facebook,
    },
    {
      name: 'Instagram',
      shortLabel: 'ig',
      url: socials.instagram,
    },
    {
      name: 'LinkedIn',
      shortLabel: 'in',
      url: socials.linkedin,
    },
    {
      name: 'X',
      shortLabel: '𝕏',
      url: socials.twitter,
    },
  ];

  const activeSocials = socialList.filter((item) => Boolean(item.url && item.url.trim()));

  return (
    <article
      className="devos-native-card pf-card pf-card--social"
      data-component="social-channels"
      data-zone="outer-shell"
      style={POSTFEED_SURFACE_VARS}
    >
      <div className="pf-card__inlay" data-zone="inlay-frame">
        <div className="pf-card__diamond" aria-hidden="true" />

        <header className="pf-card__header" data-zone="header-slot">
          <div className="pf-component-identity">
            <div className="pf-identity-icon" aria-hidden="true">
              <PostfeedIcon name="network" />
            </div>
            <div className="pf-component-identity__copy">
              <h3 className="pf-component-identity__title">Redes Sociais</h3>
              <p className="pf-component-identity__subtitle">Canais Públicos</p>
            </div>
          </div>

          <span className="pf-card-badge">
            {activeSocials.length}/{socialList.length}
          </span>
        </header>

        <div className="pf-card__body pf-card__body--tight" data-zone="body-slot">
          <div className="pf-surface-slot pf-social-card__body" data-zone="field-slot">
            {activeSocials.length === 0 ? (
              <div className="pf-social-empty">
                <div className="pf-social-card__icons" aria-label="Redes disponíveis">
                  {socialList.map((social) => (
                    <span
                      key={social.name}
                      className="pf-social-icon"
                      aria-label={social.name}
                    >
                      {social.shortLabel}
                    </span>
                  ))}
                </div>

                <div>
                  <p className="pf-social-card__message">Nenhuma rede social configurada.</p>
                  <p className="pf-social-card__hint">
                    Vincule seus perfis públicos na aba Redes Sociais.
                  </p>
                </div>

                {onConfigure && (
                  <button className="pf-card-btn" type="button" onClick={onConfigure}>
                    Vincular redes
                  </button>
                )}
              </div>
            ) : (
              <div className="pf-social-list">
                {activeSocials.map((social) => (
                  <a
                    key={social.name}
                    className="pf-social-link"
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="pf-social-link__name">
                      {social.name} • {formatDisplayUrl(social.url || '')}
                    </span>
                    <span className="pf-social-link__arrow" aria-hidden="true">
                      ↗
                    </span>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
