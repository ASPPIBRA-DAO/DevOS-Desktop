import './devos-account-drawer.css';

import type { CSSProperties, ComponentPropsWithoutRef } from 'react';

import { useEffect } from 'react';
import { Link } from 'react-router';
import { Icon } from '@iconify/react';
import { createPortal } from 'react-dom';

import { UserAvatar } from 'src/shared/components/user-avatar';
import { registerIcons } from 'src/shared/components/iconify/register-icons';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------

export type DevOSAccountMenuItem = {
  id: string;
  label: string;
  href: string;
  icon: string;
  active?: boolean;
  matchPath?: string;
  matchTab?: string;
};

export type DevOSAccountButtonProps = Omit<ComponentPropsWithoutRef<'button'>, 'children'> & {
  displayName: string;
  avatarUrl?: string;
  isConfigured?: boolean;
  open?: boolean;
};

export type DevOSAccountDrawerProps = {
  open: boolean;
  onClose: () => void;
  displayName: string;
  displayEmail: string;
  avatarUrl?: string;
  isVerified?: boolean;
  isCredentialActive?: boolean;
  userNumber?: string;
  walletAddress?: string;
  walletNetwork?: string;
  configureIdentityHref?: string;
  items: DevOSAccountMenuItem[];
  pathname?: string;
  activeTab?: string;
  onCopyUserNumber?: (value: string) => void;
  onCopyWalletAddress?: (value: string) => void;
  onLockVault: () => void;
  disablePortal?: boolean;
  className?: string;
  style?: CSSProperties;
};

function formatWalletShort(address: string): string {
  const clean = address.trim();
  if (clean.length <= 16) {
    return clean;
  }
  return `${clean.slice(0, 8)}...${clean.slice(-6)}`;
}

function resolveMenuItemActive(
  item: DevOSAccountMenuItem,
  pathname?: string,
  activeTab = 'profile'
): boolean {
  if (typeof item.active === 'boolean') {
    return item.active;
  }
  if (!pathname || !item.matchPath) {
    return false;
  }
  if (item.matchTab) {
    return pathname === item.matchPath && activeTab === item.matchTab;
  }
  return pathname === item.matchPath;
}

export function DevOSAccountButton({
  displayName,
  avatarUrl,
  isConfigured = false,
  open = false,
  className,
  ...other
}: DevOSAccountButtonProps) {
  const triggerClassName = ['devos-account-trigger', 'no-print', className ?? '']
    .filter(Boolean)
    .join(' ');

  const statusClassName = [
    'devos-account-trigger__status',
    isConfigured ? 'devos-account-trigger__status--active' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      aria-label="Abrir menu da conta"
      aria-haspopup="dialog"
      aria-expanded={open}
      title={`${displayName} • Abrir conta`}
      className={triggerClassName}
      {...other}
    >
      <span className="devos-account-trigger__avatar">
        <UserAvatar src={avatarUrl} name={displayName} size="100%" ring="none" decorative />
      </span>
      <span className={statusClassName} aria-hidden="true" />
    </button>
  );
}

export function DevOSAccountDrawer({
  open,
  onClose,
  displayName,
  displayEmail,
  avatarUrl,
  isVerified = false,
  isCredentialActive,
  userNumber,
  walletAddress,
  walletNetwork,
  configureIdentityHref = '/user/profile?tab=identity',
  items,
  pathname,
  activeTab = 'profile',
  onCopyUserNumber,
  onCopyWalletAddress,
  onLockVault,
  disablePortal = false,
  className,
  style,
}: DevOSAccountDrawerProps) {
  registerIcons();

  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const trimmedUserNumber = userNumber?.trim() || '';
  const trimmedWalletAddress = walletAddress?.trim() || '';
  const resolvedCredentialActive =
    isCredentialActive ?? Boolean(trimmedUserNumber || trimmedWalletAddress);

  const drawerGlassClassName = getNativeLiquidGlassClassName({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
    className: ['devos-account-drawer', 'no-print', className ?? ''].filter(Boolean).join(' '),
  });

  const drawerGlassStyle: CSSProperties = {
    ...(getNativeLiquidGlassStyle({
      variant: 'crystal',
      relief: 'elevated',
      polished: true,
      borderRadius: 16,
      borderWidth: 1.5,
      rimGap: 3,
    }) as CSSProperties),
    ...style,
  };

  const vaultGlassClassName = getNativeLiquidGlassClassName({
    variant: 'obsidian-gold',
    relief: 'recessed',
    polished: true,
    className: 'devos-account-vault',
  });

  const vaultGlassStyle = getNativeLiquidGlassStyle({
    variant: 'obsidian-gold',
    relief: 'recessed',
    polished: true,
    borderRadius: 12,
    borderWidth: 1.25,
    rimGap: 3,
  }) as CSSProperties;

  const verifiedTitle = isVerified
    ? 'Identidade Oficial Emitida (padrão ISO-2)'
    : 'Cadastro local — aguardando emissão institucional';

  const vaultStatusText = resolvedCredentialActive ? walletNetwork?.trim() || 'Ativo' : 'Pendente';

  const drawerNode = (
    <div
      className="devos-account-backdrop no-print"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Conta e Cofre"
        className={drawerGlassClassName}
        style={drawerGlassStyle}
        onClick={(event) => event.stopPropagation()}
      >
        {/* Cabeçalho 54px simétrico à DevOSSidebar */}
        <div className="devos-account-drawer__header">
          <div className="devos-account-drawer__header-title">
            <span
              aria-hidden="true"
              className={[
                'devos-account-drawer__status-dot',
                resolvedCredentialActive ? 'devos-account-drawer__status-dot--active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            />
            <span className="devos-account-drawer__title">Conta &amp; Cofre</span>
          </div>

          <button
            type="button"
            className="devos-account-drawer__close"
            aria-label="Fechar menu da conta"
            title="Fechar menu da conta"
            onClick={onClose}
          >
            <Icon ssr icon="solar:close-circle-bold-duotone" width={18} height={18} />
          </button>
        </div>

        <div className="devos-account-drawer__scroll">
          {/* Identidade Principal */}
          <div className="devos-account-identity">
            <div className="devos-account-identity__ring">
              <div className="devos-account-identity__avatar">
                <UserAvatar src={avatarUrl} name={displayName} size="100%" ring="none" />
              </div>
            </div>

            <div className="devos-account-identity__name-row">
              <span className="devos-account-identity__name">{displayName}</span>
              <span
                title={verifiedTitle}
                aria-label={verifiedTitle}
                className={[
                  'devos-account-identity__verified',
                  isVerified ? 'devos-account-identity__verified--active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <Icon ssr icon="solar:verified-check-bold" width={17} height={17} />
              </span>
            </div>

            <span className="devos-account-identity__email">{displayEmail}</span>
          </div>

          {/* Cofre Soberano (Obsidiana & Ouro Recessed) */}
          <div className="devos-account-vault-wrap">
            <div className={vaultGlassClassName} style={vaultGlassStyle}>
              <div className="devos-account-vault__header">
                <span className="devos-account-vault__brand">
                  <Icon ssr icon="solar:shield-check-bold-duotone" width={14} height={14} />
                  <span className="devos-account-vault__label">Cofre Soberano</span>
                </span>

                <span
                  className={[
                    'devos-account-vault__status',
                    resolvedCredentialActive ? 'devos-account-vault__status--active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {vaultStatusText}
                </span>
              </div>

              <div className="devos-account-vault__rows">
                {/* Número do Usuário */}
                <div className="devos-account-vault__row">
                  <span className="devos-account-vault__row-main">
                    <span
                      aria-hidden="true"
                      className={[
                        'devos-account-vault__row-icon',
                        trimmedUserNumber ? 'devos-account-vault__row-icon--gold' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <Icon ssr icon="solar:hashtag-square-bold-duotone" width={15} height={15} />
                    </span>

                    {trimmedUserNumber ? (
                      <span className="devos-account-vault__code">{trimmedUserNumber}</span>
                    ) : (
                      <span className="devos-account-vault__placeholder">
                        ID aguardando emissão (BR-...)
                      </span>
                    )}
                  </span>

                  {trimmedUserNumber && (
                    <button
                      type="button"
                      className="devos-account-vault__copy-btn"
                      aria-label="Copiar ID"
                      title="Copiar ID"
                      onClick={() => onCopyUserNumber?.(trimmedUserNumber)}
                    >
                      <Icon ssr icon="solar:copy-bold-duotone" width={14} height={14} />
                    </button>
                  )}
                </div>

                {/* Carteira Pública */}
                <div className="devos-account-vault__row">
                  <span className="devos-account-vault__row-main">
                    <span
                      aria-hidden="true"
                      className={[
                        'devos-account-vault__row-icon',
                        trimmedWalletAddress ? 'devos-account-vault__row-icon--emerald' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <Icon ssr icon="solar:wallet-money-bold-duotone" width={15} height={15} />
                    </span>

                    {trimmedWalletAddress ? (
                      <span className="devos-account-vault__code">
                        {formatWalletShort(trimmedWalletAddress)}
                      </span>
                    ) : (
                      <span className="devos-account-vault__placeholder">
                        Nenhuma carteira vinculada
                      </span>
                    )}
                  </span>

                  {trimmedWalletAddress && (
                    <button
                      type="button"
                      className="devos-account-vault__copy-btn"
                      aria-label="Copiar Carteira"
                      title="Copiar Carteira"
                      onClick={() => onCopyWalletAddress?.(trimmedWalletAddress)}
                    >
                      <Icon ssr icon="solar:copy-bold-duotone" width={14} height={14} />
                    </button>
                  )}
                </div>
              </div>

              {!resolvedCredentialActive && (
                <Link
                  to={configureIdentityHref}
                  className="devos-account-vault__cta"
                  onClick={onClose}
                >
                  <span>Configurar Identidade</span>
                  <Icon ssr icon="solar:alt-arrow-right-bold-duotone" width={14} height={14} />
                </Link>
              )}
            </div>
          </div>

          {/* Navegação Rápida da Conta */}
          <ul className="devos-account-nav">
            {items.map((item) => {
              const active = resolveMenuItemActive(item, pathname, activeTab);
              const itemClasses = [
                'devos-account-nav__item',
                active ? 'devos-account-nav__item--active' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <li key={item.id}>
                  <Link
                    to={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={itemClasses}
                    onClick={onClose}
                  >
                    <span className="devos-account-nav__icon" aria-hidden="true">
                      <Icon ssr icon={item.icon} width={16} height={16} />
                    </span>
                    <span className="devos-account-nav__label">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Rodapé: Trancar Cofre */}
        <div className="devos-account-drawer__footer">
          <button
            type="button"
            className="devos-account-drawer__lock-btn"
            onClick={onLockVault}
          >
            <Icon ssr icon="solar:lock-keyhole-bold-duotone" width={18} height={18} />
            <span>Trancar Cofre</span>
          </button>
        </div>
      </div>
    </div>
  );

  const canUseDomPortal =
    !disablePortal &&
    typeof document !== 'undefined' &&
    Boolean(document.body && typeof document.body.nodeType === 'number');

  return canUseDomPortal ? createPortal(drawerNode, document.body) : drawerNode;
}
