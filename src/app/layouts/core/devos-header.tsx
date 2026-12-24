import './devos-header.css';

import type { ReactNode, CSSProperties, ComponentPropsWithoutRef } from 'react';

import { Icon } from '@iconify/react';

import { registerIcons } from 'src/shared/components/iconify/register-icons';

import {
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

import { layoutClasses } from './classes';

// ----------------------------------------------------------------------

export type DevOSHeaderProps = Omit<ComponentPropsWithoutRef<'header'>, 'title' | 'children'> & {
  title: string;
  colorScheme: 'light' | 'dark';
  onToggleColorScheme: () => void;
  onLockVault: () => void;
  onOpenMobileMenu?: () => void;
  windowControlSlot?: ReactNode;
  accountSlot?: ReactNode;
  className?: string;
  style?: CSSProperties;
};

export function DevOSHeader({
  title,
  colorScheme,
  onToggleColorScheme,
  onLockVault,
  onOpenMobileMenu,
  windowControlSlot,
  accountSlot,
  className,
  style,
  ...other
}: DevOSHeaderProps) {
  registerIcons();

  const isDark = colorScheme === 'dark';
  const themeToggleLabel = isDark ? 'Ativar modo claro' : 'Ativar modo escuro';

  const baseClasses = ['devos-header', layoutClasses.header, 'no-print', className ?? '']
    .filter(Boolean)
    .join(' ');

  const glassClassName = getNativeLiquidGlassClassName({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
    className: baseClasses,
  });

  const glassStyle: CSSProperties = {
    ...(getNativeLiquidGlassStyle({
      variant: 'crystal',
      relief: 'elevated',
      polished: true,
      borderRadius: 14,
      borderWidth: 1.5,
      rimGap: 3,
    }) as CSSProperties),
    ...style,
  };

  return (
    <header
      role="banner"
      aria-label={`Cabeçalho ${title}`}
      className={glassClassName}
      style={glassStyle}
      {...other}
    >
      <div className="devos-header__inner">
        <div className="devos-header__left">
          {onOpenMobileMenu && (
            <button
              type="button"
              className="devos-header__menu-btn"
              aria-label="Abrir menu de navegação"
              title="Abrir menu de navegação"
              onClick={onOpenMobileMenu}
            >
              <Icon ssr icon="custom:menu-duotone" width={22} height={22} />
            </button>
          )}

          <span className="devos-header__title">{title}</span>
        </div>

        <div className="devos-header__actions">
          <button
            type="button"
            className={getNativeGemAccentClassName('ouro', 'tag', 'devos-header__icon-btn')}
            aria-label="Trancar Cofre"
            title="Trancar Cofre"
            onClick={onLockVault}
          >
            <Icon ssr icon="solar:lock-keyhole-bold-duotone" width={18} height={18} />
          </button>

          <button
            type="button"
            className="devos-header__icon-btn"
            aria-label={themeToggleLabel}
            title={themeToggleLabel}
            data-testid="theme-mode-toggle"
            data-current-mode={colorScheme}
            onClick={onToggleColorScheme}
          >
            <Icon
              ssr
              icon={isDark ? 'solar:palette-bold-duotone' : 'solar:cloudy-moon-bold-duotone'}
              width={18}
              height={18}
            />
          </button>

          {windowControlSlot}

          {accountSlot && (
            <>
              <span className="devos-header__divider" aria-hidden="true" />
              <div className="devos-header__account-slot">{accountSlot}</div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
