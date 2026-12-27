import type { ReactNode } from 'react';
import type { RouteConfig, EditionNavigationGroup } from 'src/app/editions/types';

import { Outlet } from 'react-router';
import { useState, useEffect, useCallback } from 'react';

import { paths } from 'src/app/router/paths';
import { useBootstrap } from 'src/app/bootstrap';
import { usePathname } from 'src/app/router/hooks';

import { WindowModeToggle } from 'src/shared/components/window-mode-toggle';

import { useSettingsContext } from 'src/components/settings';

import { AccountDrawer } from '../components/account-drawer';
import {
  DevOSShell,
  DevOSFooter,
  DevOSHeader,
  DevOSSidebar,
  DevOSSidebarMobile,
} from '../core';

// ----------------------------------------------------------------------

type Props = {
  children?: ReactNode;
  navigation: EditionNavigationGroup[];
  productName: string;
  routes: RouteConfig[];
};

export type DevOSNavGroupData = {
  subheader: string;
  items: Array<{
    title: string;
    path: string;
    icon: string;
  }>;
};

export function toNavSectionData(groups: EditionNavigationGroup[]): DevOSNavGroupData[] {
  return groups.map((group) => ({
    subheader: group.subheader,
    items: group.items.map((item) => ({
      title: item.title,
      path: item.path,
      icon: item.icon,
    })),
  }));
}

export function getSectionTitle(
  pathname: string,
  routes: RouteConfig[] = [],
  fallbackTitle = 'DevOS'
): string {
  const exactMatch = routes.find((r) => r.path === pathname);
  if (exactMatch) {
    return exactMatch.label;
  }

  const prefixMatch = routes
    .filter((r) => r.path !== '/')
    .find((r) => pathname.startsWith(r.path));
  if (prefixMatch) {
    return prefixMatch.label;
  }

  return fallbackTitle;
}

// ----------------------------------------------------------------------

export function DevOSLayout({ children, navigation, productName, routes }: Props) {
  const { state: settingsState, onToggleColorScheme } = useSettingsContext();
  const pathname = usePathname();
  const { lock } = useBootstrap();

  const [isNavMini, setIsNavMini] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleToggleMini = useCallback(() => {
    setIsNavMini((prev) => !prev);
  }, []);

  const handleOpenMobile = useCallback(() => {
    setMobileOpen(true);
  }, []);

  const handleCloseMobile = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const activeColorScheme: 'light' | 'dark' =
    settingsState.colorScheme === 'dark' ? 'dark' : 'light';

  useEffect(() => {
    document.title = productName;
  }, [productName]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const sectionTitle = getSectionTitle(pathname, routes, productName);

  return (
    <DevOSShell
      isSidebarMini={isNavMini}
      headerSection={
        <DevOSHeader
          title={sectionTitle}
          colorScheme={activeColorScheme}
          onToggleColorScheme={onToggleColorScheme}
          onLockVault={() => void lock()}
          onOpenMobileMenu={handleOpenMobile}
          windowControlSlot={<WindowModeToggle />}
          accountSlot={<AccountDrawer />}
        />
      }
      sidebarSection={
        <DevOSSidebar
          navigation={navigation}
          productName={productName}
          pathname={pathname}
          isMini={isNavMini}
          onToggleMini={handleToggleMini}
          brandHref={paths.dashboard.root}
        />
      }
      mobileDrawerSection={
        <DevOSSidebarMobile
          open={mobileOpen}
          onClose={handleCloseMobile}
          navigation={navigation}
          productName={productName}
          pathname={pathname}
          brandHref={paths.dashboard.root}
        />
      }
      footerSection={<DevOSFooter productName={productName} version="1.0.0" />}
    >
      {children ?? <Outlet />}
    </DevOSShell>
  );
}
