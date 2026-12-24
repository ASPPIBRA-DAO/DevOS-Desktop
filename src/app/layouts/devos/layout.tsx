import type { Theme, Breakpoint } from '@mui/material/styles';
import type { NavSectionProps } from 'src/components/nav-section';
import type { RouteConfig, EditionNavigationGroup } from 'src/app/editions/types';

import { useEffect } from 'react';
import { Outlet } from 'react-router';
import { varAlpha } from 'minimal-shared/utils';
import { useBoolean } from 'minimal-shared/hooks';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';

import { paths } from 'src/app/router/paths';
import { useBootstrap } from 'src/app/bootstrap';
import { usePathname } from 'src/app/router/hooks';

import { WindowModeToggle } from 'src/shared/components/window-mode-toggle';

import { Iconify } from 'src/components/iconify';
import {
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

import { MenuButton } from '../components/menu-button';
import { AccountDrawer } from '../components/account-drawer';
import { SettingsButton } from '../components/settings-button';
import {
  DevOSFooter,
  MainSection,
  DevOSSidebar,
  layoutClasses,
  HeaderSection,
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
      icon: <Iconify icon={item.icon as any} />,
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
  const pathname = usePathname();
  const { lock } = useBootstrap();

  const isNavMini = useBoolean(false);
  const mobileNav = useBoolean(false);

  const layoutQuery: Breakpoint = 'md';

  useEffect(() => {
    document.title = productName;
  }, [productName]);

  useEffect(() => {
    if (mobileNav.value) {
      mobileNav.onFalse();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const currentSection = getSectionTitle(pathname, routes, productName);

  // --------------------------------------------------------------------
  // 1. CABEÇALHO SUPERIOR (GLASSMORPHIC FLOATING CARD)
  // --------------------------------------------------------------------
  const renderHeader = () => (
    <HeaderSection
      className={getNativeLiquidGlassClassName({
        variant: 'crystal',
        relief: 'elevated',
        polished: true,
        className: 'no-print',
      })}
      style={getNativeLiquidGlassStyle({
        variant: 'crystal',
        relief: 'elevated',
        polished: true,
        borderRadius: 14,
        borderWidth: 1.5,
        rimGap: 3,
      })}
      layoutQuery={layoutQuery}
      disableOffset
      disableElevation
      slots={{
        leftArea: (
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <MenuButton
              onClick={mobileNav.onTrue}
              sx={{ mr: 1, ml: -1, [theme.breakpoints.up(layoutQuery)]: { display: 'none' } }}
            />

            <Typography
              variant="subtitle1"
              sx={{
                fontWeight: 800,
                letterSpacing: -0.2,
                color: 'text.primary',
              }}
            >
              {currentSection}
            </Typography>
          </Stack>
        ),
        rightArea: (
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <IconButton
              size="small"
              onClick={() => void lock()}
              title="Trancar Cofre"
              className={getNativeGemAccentClassName('ouro', 'tag')}
              sx={{
                borderRadius: '10px',
              }}
            >
              <Iconify icon="solar:lock-keyhole-bold-duotone" width={18} />
            </IconButton>

            <SettingsButton />

            <WindowModeToggle />

            <Box
              sx={{
                width: '1px',
                height: 22,
                bgcolor: theme.vars.borders.subtle,
              }}
            />

            <AccountDrawer />
          </Stack>
        ),
      }}
      slotProps={{
        container: {
          maxWidth: false,
          sx: {
            height: { xs: 46, [layoutQuery]: 50 },
            px: { xs: 1.5, [layoutQuery]: 2 },
          },
        },
      }}
      sx={[
        {
          '--layout-header-desktop-height': '50px',
          '--layout-header-mobile-height': '46px',
          position: 'sticky',
          top: { xs: 6, [layoutQuery]: 10 },
          mt: 0,
          mb: { xs: 1, [layoutQuery]: 1.5 },
          left: 0,
          right: 0,
          mx: 'auto',
          width: { xs: 'calc(100% - 20px)', [layoutQuery]: 'calc(100% - 28px)' },
          borderRadius: { xs: '12px', [layoutQuery]: '14px' },
          overflow: 'hidden',
          isolation: 'isolate',
          zIndex: 'var(--layout-header-zIndex)',
        },
      ]}
    />
  );

  // --------------------------------------------------------------------
  // 2. ÁREA PRINCIPAL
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
      headerSection={renderHeader()}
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
        open={mobileNav.value}
        onClose={mobileNav.onFalse}
        navigation={navigation}
        productName={productName}
        pathname={pathname}
        brandHref={paths.dashboard.root}
      />
      {renderMain()}
    </LayoutSection>
  );
}
