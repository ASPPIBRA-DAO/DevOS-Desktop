import './devos-sidebar.css';

import type { CSSProperties } from 'react';
import type { EditionNavigationGroup } from 'src/app/editions/types';

import { Link } from 'react-router';
import { Icon } from '@iconify/react';
import { useState, useEffect } from 'react';

import { GisGlobeO } from 'src/shared/components/globe-wire';
import { registerIcons } from 'src/shared/components/iconify/register-icons';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

import { layoutClasses } from './classes';

// ----------------------------------------------------------------------

export type DevOSSidebarProps = {
  navigation: EditionNavigationGroup[];
  productName: string;
  pathname: string;
  isMini: boolean;
  onToggleMini: () => void;
  brandHref?: string;
  className?: string;
  style?: CSSProperties;
};

export type DevOSSidebarMobileProps = {
  open: boolean;
  onClose: () => void;
  navigation: EditionNavigationGroup[];
  productName: string;
  pathname: string;
  brandHref?: string;
};

function isNavItemActive(pathname: string, itemPath: string): boolean {
  if (itemPath === '/') {
    return pathname === '/';
  }

  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

type SidebarNavContentProps = {
  navigation: EditionNavigationGroup[];
  pathname: string;
  isMini: boolean;
  collapsedGroups: Record<string, boolean>;
  onToggleGroup: (groupKey: string) => void;
  onSelectItem?: () => void;
};

function SidebarNavContent({
  navigation,
  pathname,
  isMini,
  collapsedGroups,
  onToggleGroup,
  onSelectItem,
}: SidebarNavContentProps) {
  return (
    <div className="devos-sidebar__scroll">
      <nav className="devos-sidebar__nav" aria-label="Navegação principal">
        {navigation.map((group, groupIndex) => {
          const groupKey = group.id || group.subheader;
          const isGroupOpen = !collapsedGroups[groupKey];

          return (
            <div key={groupKey} className="devos-sidebar__group">
              {isMini ? (
                groupIndex > 0 ? (
                  <div className="devos-sidebar__mini-divider" aria-hidden="true" />
                ) : null
              ) : (
                <button
                  type="button"
                  className="devos-sidebar__group-toggle"
                  aria-expanded={isGroupOpen}
                  onClick={() => onToggleGroup(groupKey)}
                >
                  <span>{group.subheader}</span>
                  <Icon
                    ssr
                    icon="eva:arrow-ios-downward-fill"
                    width={14}
                    height={14}
                    className="devos-sidebar__chevron"
                  />
                </button>
              )}

              {(isMini || isGroupOpen) && (
                <ul className="devos-sidebar__list">
                  {group.items.map((item) => {
                    const active = isNavItemActive(pathname, item.path);
                    const itemClasses = [
                      'devos-sidebar__item',
                      isMini ? 'devos-sidebar__item--mini' : '',
                      active ? 'devos-sidebar__item--active' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');

                    return (
                      <li key={item.path}>
                        <Link
                          to={item.path}
                          aria-label={isMini ? item.title : undefined}
                          aria-current={active ? 'page' : undefined}
                          data-tooltip={isMini ? item.title : undefined}
                          className={itemClasses}
                          onClick={onSelectItem}
                        >
                          <span className="devos-sidebar__item-icon" aria-hidden="true">
                            <Icon ssr icon={item.icon} width={19} height={19} />
                          </span>
                          {!isMini && (
                            <span className="devos-sidebar__item-label">{item.title}</span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );
}

export function DevOSSidebar({
  navigation,
  productName,
  pathname,
  isMini,
  onToggleMini,
  brandHref = '/',
  className,
  style,
}: DevOSSidebarProps) {
  registerIcons();

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const handleToggleGroup = (groupKey: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const toggleLabel = isMini ? 'Expandir barra lateral' : 'Recolher barra lateral';

  const baseClasses = [
    'devos-sidebar',
    isMini ? 'devos-sidebar--mini' : '',
    layoutClasses.nav.root,
    layoutClasses.nav.vertical,
    'no-print',
    className ?? '',
  ]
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
    <aside className={glassClassName} style={glassStyle} aria-label={productName}>
      <button
        type="button"
        className="devos-sidebar__toggle"
        aria-label={toggleLabel}
        title={toggleLabel}
        onClick={onToggleMini}
      >
        <Icon
          ssr
          icon={isMini ? 'eva:arrow-ios-forward-fill' : 'eva:arrow-ios-back-fill'}
          width={15}
          height={15}
        />
      </button>

      <div className="devos-sidebar__brand">
        <Link to={brandHref} className="devos-sidebar__brand-link" aria-label="ASPPIBRA - DAO">
          <GisGlobeO size={isMini ? 30 : 32} className="devos-sidebar__globe" />
          {!isMini && (
            <span className="devos-sidebar__brand-texts">
              <span className="devos-sidebar__brand-title">ASPPIBRA - DAO</span>
              <span className="devos-sidebar__brand-subtitle">{productName}</span>
            </span>
          )}
        </Link>
      </div>

      <SidebarNavContent
        navigation={navigation}
        pathname={pathname}
        isMini={isMini}
        collapsedGroups={collapsedGroups}
        onToggleGroup={handleToggleGroup}
      />
    </aside>
  );
}

export function DevOSSidebarMobile({
  open,
  onClose,
  navigation,
  productName,
  pathname,
  brandHref = '/',
}: DevOSSidebarMobileProps) {
  registerIcons();

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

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

  const handleToggleGroup = (groupKey: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const panelClassName = getNativeLiquidGlassClassName({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
    className: [
      'devos-sidebar-mobile',
      layoutClasses.nav.root,
      layoutClasses.nav.mobile,
      'no-print',
    ].join(' '),
  });

  const panelStyle = getNativeLiquidGlassStyle({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
    borderRadius: 14,
    borderWidth: 1.5,
    rimGap: 3,
  }) as CSSProperties;

  return (
    <div
      className="devos-sidebar-mobile-backdrop no-print"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={productName}
        className={panelClassName}
        style={panelStyle}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="devos-sidebar__brand">
          <Link
            to={brandHref}
            className="devos-sidebar__brand-link"
            aria-label="ASPPIBRA - DAO"
            onClick={onClose}
          >
            <GisGlobeO size={32} className="devos-sidebar__globe" />
            <span className="devos-sidebar__brand-texts">
              <span className="devos-sidebar__brand-title">ASPPIBRA - DAO</span>
              <span className="devos-sidebar__brand-subtitle">{productName}</span>
            </span>
          </Link>

          <button
            type="button"
            className="devos-sidebar-mobile__close"
            aria-label="Fechar menu de navegação"
            onClick={onClose}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path
                d="M1.5 1.5L12.5 12.5M12.5 1.5L1.5 12.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <SidebarNavContent
          navigation={navigation}
          pathname={pathname}
          isMini={false}
          collapsedGroups={collapsedGroups}
          onToggleGroup={handleToggleGroup}
          onSelectItem={onClose}
        />
      </div>
    </div>
  );
}
