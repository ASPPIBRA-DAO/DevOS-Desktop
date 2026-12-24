import type { Theme, Breakpoint } from '@mui/material/styles';
import type { NavSectionProps } from 'src/components/nav-section';
import type { RouteConfig, EditionNavigationGroup } from 'src/app/editions/types';

import { useEffect } from 'react';
import { Outlet } from 'react-router';
import { varAlpha } from 'minimal-shared/utils';
import { useBoolean } from 'minimal-shared/hooks';

import Container from '@mui/material/Container';
import { useTheme, useColorScheme } from '@mui/material/styles';

import { paths } from 'src/app/router/paths';
import { useBootstrap } from 'src/app/bootstrap';
import { usePathname } from 'src/app/router/hooks';

import { WindowModeToggle } from 'src/shared/components/window-mode-toggle';

import { useSettingsContext } from 'src/components/settings';

import { AccountDrawer } from '../components/account-drawer';
import {
  DevOSFooter,
  DevOSHeader,
  MainSection,
  DevOSSidebar,
  layoutClasses,
  LayoutSection,
  DevOSSidebarMobile,
} from '../core';

// ----------------------------------------------------------------------

type Props = {
  children?: React.ReactNode;
  navigation: EditionNavigationGroup[];
  productName: string;
  routes: RouteConfig[];
};

export function toNavSectionData(groups: EditionNavigationGroup[]): NavSectionProps['data'] {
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

function devosLayoutVars(theme: Theme) {
  const {
    vars: { palette },
  } = theme;

  return {
    '--layout-transition-easing': 'linear',
    '--layout-transition-duration': '120ms',
    '--layout-nav-zIndex': theme.zIndex.drawer + 1,
    '--layout-header-zIndex': theme.zIndex.appBar + 1,
    '--layout-nav-mini-width': '72px',
    '--layout-nav-vertical-width': '244px',
    '--layout-nav-horizontal-height': '64px',
    '--layout-dashboard-content-pt': theme.spacing(1),
    '--layout-dashboard-content-pb': theme.spacing(8),
    '--layout-dashboard-content-px': theme.spacing(5),
    '--layout-nav-bg': palette.background.default,
    '--layout-nav-horizontal-bg': varAlpha(palette.background.defaultChannel, 0.8),
    '--layout-nav-border-color': varAlpha(palette.grey['500Channel'], 0.12),
    '--layout-nav-text-primary-color': palette.text.primary,
    '--layout-nav-text-secondary-color': palette.text.secondary,
    '--layout-nav-text-disabled-color': palette.text.disabled,
    ...theme.applyStyles('dark', {
      '--layout-nav-border-color': varAlpha(palette.grey['500Channel'], 0.08),
      '--layout-nav-horizontal-bg': varAlpha(palette.background.defaultChannel, 0.96),
    }),
  };
}

// ----------------------------------------------------------------------

export function DevOSLayout({ children, navigation, productName, routes }: Props) {
  const theme = useTheme();
  const { mode } = useColorScheme();
  const { state: settingsState, onToggleColorScheme } = useSettingsContext();
  const pathname = usePathname();
  const { lock } = useBootstrap();

  const isNavMini = useBoolean(false);
  const { value: mobileOpen, onTrue: onOpen, onFalse: onClose } = useBoolean(false);

  const layoutQuery: Breakpoint = 'md';

  const activeColorScheme: 'light' | 'dark' =
    (mode === 'dark' || mode === 'light' ? mode : settingsState.colorScheme) === 'dark'
      ? 'dark'
      : 'light';

  useEffect(() => {
    document.title = productName;
  }, [productName]);

  useEffect(() => {
    if (mobileOpen) {
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const sectionTitle = getSectionTitle(pathname, routes, productName);

  // --------------------------------------------------------------------
  // ÁREA PRINCIPAL
  // --------------------------------------------------------------------
  const renderMain = () => (
    <MainSection
      sx={{
        minWidth: 0,
        width: '100%',
        maxWidth: '100%',
        overflowX: 'clip',
        '@media print': {
          p: '0 !important',
          m: '0 !important',
          width: '100% !important',
          maxWidth: '100% !important',
          display: 'block !important',
        },
      }}
    >
      <Container
        maxWidth={false}
        sx={{
          maxWidth: 1680,
          px: { xs: 1.5, sm: 2, md: 3 },
          py: { xs: 2, md: 3 },
          flex: '1 1 auto',
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          width: '100%',
          overflowX: 'clip',
          '@media print': {
            p: '0 !important',
            m: '0 !important',
            width: '100% !important',
            maxWidth: '100% !important',
            display: 'block !important',
          },
        }}
      >
        {children ?? <Outlet />}
      </Container>
    </MainSection>
  );

  return (
    <LayoutSection
      headerSection={
        <DevOSHeader
          title={sectionTitle}
          colorScheme={activeColorScheme}
          onToggleColorScheme={onToggleColorScheme}
          onLockVault={() => void lock()}
          onOpenMobileMenu={onOpen}
          windowControlSlot={<WindowModeToggle />}
          accountSlot={<AccountDrawer />}
        />
      }
      sidebarSection={
        <DevOSSidebar
          navigation={navigation}
          productName={productName}
          pathname={pathname}
          isMini={isNavMini.value}
          onToggleMini={isNavMini.onToggle}
          brandHref={paths.dashboard.root}
        />
      }
      footerSection={<DevOSFooter productName={productName} version="1.0.0" />}
      cssVars={devosLayoutVars(theme)}
      sx={[
        {
          minHeight: '100vh',
          bgcolor: 'background.default',
          backgroundImage: `radial-gradient(ellipse 58% 42% at 10% 6%, ${varAlpha(theme.vars.palette.primary.mainChannel, 0.11)} 0%, transparent 60%), radial-gradient(ellipse 62% 46% at 88% 16%, ${varAlpha(theme.vars.palette.grey['500Channel'], 0.15)} 0%, transparent 62%), radial-gradient(ellipse 52% 40% at 50% 94%, ${varAlpha(theme.vars.palette.grey['500Channel'], 0.12)} 0%, transparent 64%)`,
          ...theme.applyStyles('dark', {
            bgcolor: 'background.default',
            backgroundImage: `radial-gradient(ellipse 65% 42% at 14% 6%, ${varAlpha(theme.vars.palette.primary.mainChannel, 0.11)} 0%, transparent 64%), radial-gradient(ellipse 54% 38% at 88% 22%, ${varAlpha(theme.vars.palette.grey['500Channel'], 0.08)} 0%, transparent 62%), linear-gradient(180deg, ${theme.vars.palette.background.subtle} 0%, ${theme.vars.palette.background.default} 100%)`,
          }),
          [`& .${layoutClasses.sidebarContainer}`]: {
            minHeight: '100vh',
            minWidth: 0,
            width: '100%',
            maxWidth: '100%',
            '@media print': {
              pl: '0 !important',
              minHeight: 'auto !important',
            },
            [theme.breakpoints.up(layoutQuery)]: {
              pl: isNavMini.value
                ? 'calc(var(--layout-nav-mini-width) + 20px)'
                : 'calc(var(--layout-nav-vertical-width) + 20px)',
            },
          },
        },
      ]}
    >
      <DevOSSidebarMobile
        open={mobileOpen}
        onClose={onClose}
        navigation={navigation}
        productName={productName}
        pathname={pathname}
        brandHref={paths.dashboard.root}
      />
      {renderMain()}
    </LayoutSection>
  );
}
