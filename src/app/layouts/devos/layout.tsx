import type { Theme, Breakpoint } from '@mui/material/styles';
import type { NavSectionProps } from 'src/components/nav-section';
import type { RouteConfig, EditionNavigationGroup } from 'src/app/editions/types';

import { Outlet } from 'react-router';
import { useMemo, useEffect } from 'react';
import { useBoolean } from 'minimal-shared/hooks';
import { varAlpha, mergeClasses } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Drawer from '@mui/material/Drawer';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import { styled, useTheme } from '@mui/material/styles';

import { paths } from 'src/app/router/paths';
import { useBootstrap } from 'src/app/bootstrap';
import { usePathname } from 'src/app/router/hooks';

import { WindowModeToggle } from 'src/shared/components/window-mode-toggle';

import { Logo } from 'src/components/logo';
import { Iconify } from 'src/components/iconify';
import { NavSectionMini, NavSectionVertical } from 'src/components/nav-section';

import { MenuButton } from '../components/menu-button';
import { AccountDrawer } from '../components/account-drawer';
import { NavToggleButton } from '../components/nav-toggle-button';
import { MainSection, layoutClasses, HeaderSection, LayoutSection } from '../core';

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
    '--layout-nav-mini-width': '64px',
    '--layout-nav-vertical-width': '220px',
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

type NavRootProps = {
  isNavMini: boolean;
  layoutQuery?: Breakpoint;
};

const NavRoot = styled('div', {
  shouldForwardProp: (prop: string) => !['isNavMini', 'layoutQuery', 'sx'].includes(prop),
})<NavRootProps>(({ isNavMini, layoutQuery = 'md', theme }) => ({
  top: 10,
  left: 10,
  height: 'calc(100vh - 20px)',
  display: 'none',
  position: 'fixed',
  flexDirection: 'column',
  zIndex: 'var(--layout-nav-zIndex)',
  width: isNavMini ? 'var(--layout-nav-mini-width)' : 'var(--layout-nav-vertical-width)',
  borderRadius: 14,
  overflow: 'visible',

  // 💎 CRISTAL LÍQUIDO LAPIDADO — PADRÃO OFICIAL CARBONO & OURO BINANCE
  background:
    'linear-gradient(160deg, rgba(255, 255, 255, 0.88) 0%, rgba(248, 250, 252, 0.84) 55%, rgba(241, 245, 249, 0.9) 100%)',
  border: '1px solid rgba(240, 185, 11, 0.28)',
  boxShadow:
    '0 12px 30px -8px rgba(15, 23, 42, 0.12), 0 4px 14px -6px rgba(240, 185, 11, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
  contain: 'paint',

  // ✨ REFLEXO GLOSSY DIAGONAL 3D (WET GLASS SHEEN)
  '&::before': {
    content: '""',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '100%',
    borderRadius: 'inherit',
    background:
      'linear-gradient(135deg, rgba(255, 255, 255, 0.45) 0%, rgba(240, 185, 11, 0.04) 28%, transparent 58%)',
    pointerEvents: 'none',
    zIndex: 1,
  },

  // 🌑 MODO DARK (CARBONO BINANCE FLUTUANTE 60 FPS)
  ...theme.applyStyles('dark', {
    background: 'linear-gradient(160deg, rgba(24, 26, 32, 0.94) 0%, rgba(11, 14, 17, 0.96) 100%)',
    border: '1px solid rgba(240, 185, 11, 0.24)',
    boxShadow: '0 14px 36px -6px rgba(0, 0, 0, 0.68), inset 0 1px 0 rgba(252, 213, 53, 0.12)',
    '&::before': {
      background:
        'linear-gradient(135deg, rgba(252, 213, 53, 0.08) 0%, rgba(255, 255, 255, 0.02) 30%, transparent 60%)',
    },
  }),

  transition: theme.transitions.create(
    ['width', 'box-shadow', 'background-color', 'top', 'left', 'height'],
    {
      easing: 'var(--layout-transition-easing)',
      duration: 'var(--layout-transition-duration)',
    }
  ),
  [theme.breakpoints.up(layoutQuery)]: { display: 'flex' },
}));

// ----------------------------------------------------------------------

export function DevOSLayout({ children, navigation, productName, routes }: Props) {
  const theme = useTheme();
  const pathname = usePathname();
  const { lock } = useBootstrap();
  const navData = useMemo(() => toNavSectionData(navigation), [navigation]);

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
      className="no-print"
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
              sx={{
                color: theme.palette.mode === 'dark' ? '#FCD535' : '#C99400',
                border: '1px solid rgba(240, 185, 11, 0.32)',
                bgcolor: 'rgba(240, 185, 11, 0.1)',
                '&:hover': {
                  bgcolor: 'rgba(240, 185, 11, 0.18)',
                  borderColor: '#F0B90B',
                },
              }}
            >
              <Iconify icon="solar:lock-keyhole-bold-duotone" width={18} />
            </IconButton>

            <WindowModeToggle />

            <Box
              sx={{
                width: '1px',
                height: 22,
                bgcolor:
                  theme.palette.mode === 'dark'
                    ? 'rgba(255, 255, 255, 0.1)'
                    : 'rgba(30, 35, 41, 0.1)',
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
          borderRadius: { xs: 1.5, [layoutQuery]: '14px' },
          overflow: 'hidden',
          isolation: 'isolate',
          transform: 'translateZ(0)',
          WebkitTransform: 'translateZ(0)',
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
          willChange: 'transform',

          // 💎 CABEÇALHO CRISTAL LÍQUIDO — CARBONO & OURO BINANCE
          background:
            'linear-gradient(160deg, rgba(255, 255, 255, 0.88) 0%, rgba(248, 250, 252, 0.84) 55%, rgba(241, 245, 249, 0.9) 100%)',
          border: '1px solid rgba(240, 185, 11, 0.28)',
          boxShadow:
            '0 8px 24px -6px rgba(15, 23, 42, 0.1), 0 2px 10px -4px rgba(240, 185, 11, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
          zIndex: 'var(--layout-header-zIndex)',
          contain: 'paint',

          '&::before': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '100%',
            borderRadius: 'inherit',
            background:
              'linear-gradient(135deg, rgba(255, 255, 255, 0.45) 0%, rgba(240, 185, 11, 0.04) 28%, transparent 58%)',
            pointerEvents: 'none',
            zIndex: 1,
          },

          '&::after': {
            content: '""',
            position: 'absolute',
            bottom: 0,
            left: 0,
            width: '100%',
            height: '1.5px',
            background:
              'linear-gradient(90deg, rgba(240, 185, 11, 0.72) 0%, rgba(148, 163, 184, 0.24) 45%, rgba(240, 185, 11, 0.48) 100%)',
            pointerEvents: 'none',
            zIndex: 2,
          },

          ...theme.applyStyles('dark', {
            background:
              'linear-gradient(160deg, rgba(24, 26, 32, 0.94) 0%, rgba(11, 14, 17, 0.96) 100%)',
            border: '1px solid rgba(240, 185, 11, 0.24)',
            boxShadow:
              '0 10px 28px -4px rgba(0, 0, 0, 0.62), inset 0 1px 0 rgba(252, 213, 53, 0.12)',
            '&::before': {
              background:
                'linear-gradient(135deg, rgba(252, 213, 53, 0.08) 0%, rgba(255, 255, 255, 0.02) 30%, transparent 60%)',
            },
            '&::after': {
              background:
                'linear-gradient(90deg, rgba(252, 213, 53, 0.65) 0%, rgba(255, 255, 255, 0.1) 45%, rgba(240, 185, 11, 0.45) 100%)',
            },
          }),
        },
      ]}
    />
  );

  // --------------------------------------------------------------------
  // 2. BARRA LATERAL VERTICAL (DESKTOP) — AUTOCONTIDA
  // --------------------------------------------------------------------
  const renderSidebar = () => (
    <NavRoot
      isNavMini={isNavMini.value}
      layoutQuery={layoutQuery}
      className={mergeClasses([layoutClasses.nav.root, layoutClasses.nav.vertical, 'no-print'])}
      sx={{
        '@media print': {
          display: 'none !important',
        },
      }}
    >
      <NavToggleButton
        isNavMini={isNavMini.value}
        onClick={isNavMini.onToggle}
        sx={[
          {
            display: 'none',
            [theme.breakpoints.up(layoutQuery)]: { display: 'inline-flex' },
          },
        ]}
      />

      {isNavMini.value ? (
        <>
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2.5, flexShrink: 0 }}>
            <Logo href={paths.dashboard.root} />
          </Box>

          <NavSectionMini
            data={navData}
            sx={[
              {
                ...theme.mixins.hideScrollY,
                pb: 2,
                px: 0.5,
                flex: '1 1 auto',
                overflowY: 'auto',
                borderRadius: 'inherit',
              },
            ]}
          />
        </>
      ) : (
        <>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              pl: 2.25,
              pt: 2,
              pb: 1.25,
              flexShrink: 0,
            }}
          >
            <Logo href={paths.dashboard.root} sx={{ width: 34, height: 34 }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle2" noWrap sx={{ fontWeight: 800, fontSize: '0.85rem', lineHeight: 1.2 }}>
                ASPPIBRA - DAO
              </Typography>
            </Box>
          </Box>

          <Box
            sx={{
              minHeight: 0,
              flex: '1 1 0',
              display: 'flex',
              flexDirection: 'column',
              overflowY: 'scroll',
              overflowX: 'hidden',
              scrollBehavior: 'smooth',
              overscrollBehavior: 'contain',
              borderRadius: 'inherit',
              pr: '3px',

              // 🎚️ BARRA DE ROLAGEM NATIVA 3D OURO BINANCE
              scrollbarWidth: 'thin',
              scrollbarColor: 'rgba(240, 185, 11, 0.85) rgba(145, 158, 171, 0.1)',

              '&::-webkit-scrollbar': {
                width: '8px',
                display: 'block !important',
              },
              '&::-webkit-scrollbar-track': {
                background: 'rgba(0, 0, 0, 0.04)',
                borderRadius: '8px',
                margin: '8px 0',
                border: '1px solid rgba(255, 255, 255, 0.3)',
                boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.06)',
                ...theme.applyStyles('dark', {
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.4)',
                }),
              },
              '&::-webkit-scrollbar-thumb': {
                background:
                  'linear-gradient(180deg, rgba(252, 213, 53, 0.92) 0%, rgba(201, 148, 0, 0.88) 100%)',
                borderRadius: '8px',
                border: '1px solid rgba(255, 255, 255, 0.5)',
                boxShadow:
                  '0 2px 6px rgba(240, 185, 11, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.6)',
                minHeight: '40px',
                cursor: 'pointer',
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                ...theme.applyStyles('dark', {
                  background:
                    'linear-gradient(180deg, rgba(252, 213, 53, 0.9) 0%, rgba(240, 185, 11, 0.8) 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.22)',
                  boxShadow:
                    '0 2px 8px rgba(240, 185, 11, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
                }),
                '&:hover': {
                  background: 'linear-gradient(180deg, #FFE066 0%, #F0B90B 100%)',
                  boxShadow:
                    '0 0 12px rgba(240, 185, 11, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.8)',
                },
              },
            }}
          >
            <NavSectionVertical
              data={navData}
              sx={{ px: 1.25, pb: 1.5, flex: '1 0 auto' }}
            />
          </Box>
        </>
      )}
    </NavRoot>
  );

  // --------------------------------------------------------------------
  // 3. BARRA LATERAL MOBILE (DRAWER RESPONSIVO)
  // --------------------------------------------------------------------
  const renderMobileNav = () => (
    <Drawer
      open={mobileNav.value}
      onClose={mobileNav.onFalse}
      slotProps={{
        paper: {
          className: mergeClasses([layoutClasses.nav.root, layoutClasses.nav.vertical]),
          sx: {
            overflow: 'unset',
            bgcolor: 'var(--layout-nav-bg)',
            width: 'var(--layout-nav-vertical-width)',
            p: 2,
            display: 'flex',
            flexDirection: 'column',
          },
        },
      }}
    >
      <Box sx={{ pl: 1.5, pt: 1, pb: 2, display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Logo href={paths.dashboard.root} />
        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
            ASPPIBRA DevOS
          </Typography>
          <Typography variant="caption" sx={{ color: 'primary.main', fontWeight: 700 }}>
            {productName}
          </Typography>
        </Box>
      </Box>

      <Box
        sx={{
          minHeight: 0,
          flex: '1 1 0',
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'scroll',
          overflowX: 'hidden',
          scrollBehavior: 'smooth',
          overscrollBehavior: 'contain',
          my: 1,
          scrollbarWidth: 'thin',
          scrollbarColor: 'rgba(240, 185, 11, 0.85) rgba(145, 158, 171, 0.1)',
          '&::-webkit-scrollbar': {
            width: '8px',
            display: 'block !important',
          },
          '&::-webkit-scrollbar-track': {
            background: 'rgba(0, 0, 0, 0.04)',
            borderRadius: '4px',
            ...theme.applyStyles('dark', {
              background: 'rgba(255, 255, 255, 0.05)',
            }),
          },
          '&::-webkit-scrollbar-thumb': {
            background:
              'linear-gradient(180deg, rgba(252, 213, 53, 0.92) 0%, rgba(201, 148, 0, 0.88) 100%)',
            borderRadius: '4px',
            ...theme.applyStyles('dark', {
              background:
                'linear-gradient(180deg, rgba(252, 213, 53, 0.9) 0%, rgba(240, 185, 11, 0.8) 100%)',
            }),
          },
        }}
      >
        <NavSectionVertical
          data={navData}
          sx={{ px: 1, flex: '1 0 auto' }}
        />
      </Box>
    </Drawer>
  );

  // --------------------------------------------------------------------
  // 4. ÁREA PRINCIPAL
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

  // --------------------------------------------------------------------
  // 5. RODAPÉ DE STATUS
  // --------------------------------------------------------------------
  const renderFooter = () => (
    <Box
      className="no-print"
      sx={{
        px: 3,
        py: 1.5,
        mt: 'auto',
        borderTop: '1px solid',
        borderColor: 'divider',
        color: 'text.secondary',
        '@media print': {
          display: 'none !important',
        },
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
          ASPPIBRA DAO • {productName}
        </Typography>
      </Stack>
    </Box>
  );

  return (
    <LayoutSection
      headerSection={renderHeader()}
      sidebarSection={renderSidebar()}
      footerSection={renderFooter()}
      cssVars={devosLayoutVars(theme)}
      sx={[
        {
          minHeight: '100vh',
          bgcolor: 'background.default',
          backgroundImage:
            'radial-gradient(ellipse 58% 42% at 10% 6%, rgba(240, 185, 11, 0.11) 0%, transparent 60%), radial-gradient(ellipse 62% 46% at 88% 16%, rgba(100, 116, 139, 0.15) 0%, transparent 62%), radial-gradient(ellipse 52% 40% at 50% 94%, rgba(148, 163, 184, 0.12) 0%, transparent 64%)',
          ...theme.applyStyles('dark', {
            bgcolor: '#0B0E11',
            backgroundImage:
              'radial-gradient(ellipse 65% 42% at 14% 6%, rgba(240, 185, 11, 0.11) 0%, transparent 64%), radial-gradient(ellipse 54% 38% at 88% 22%, rgba(56, 189, 248, 0.065) 0%, transparent 62%), linear-gradient(180deg, #12151C 0%, #0B0E11 100%)',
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
                ? 'calc(var(--layout-nav-mini-width) + 14px)'
                : 'calc(var(--layout-nav-vertical-width) + 14px)',
              transition: theme.transitions.create(['padding-left'], {
                easing: 'var(--layout-transition-easing)',
                duration: 'var(--layout-transition-duration)',
              }),
            },
          },
        },
      ]}
    >
      {renderMobileNav()}
      {renderMain()}
    </LayoutSection>
  );
}
