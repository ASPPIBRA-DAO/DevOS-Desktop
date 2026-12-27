import React from 'react';
import { MemoryRouter } from 'react-router';
import { renderToString } from 'react-dom/server';
import { it, vi, expect, describe } from 'vitest';

import { ThemeProvider } from '@mui/material/styles';

import { createTheme } from 'src/theme/create-theme';

import { currentEdition as nodeEdition } from '../app/editions/edition.node';
import { currentEdition as cockpitEdition } from '../app/editions/edition.cockpit';
import {
  DevOSLayout,
  getSectionTitle,
  toNavSectionData,
} from '../app/layouts/devos/layout';
import {
  DevOSShell,
  DevOSHeader,
  DevOSSidebar,
  layoutClasses,
  layoutSectionVars,
  DevOSAccountButton,
  DevOSAccountDrawer,
  DevOSSidebarMobile,
  DEVOS_LAYOUT_Z_INDEX,
  DEVOS_LAYOUT_METRICS,
} from '../app/layouts/core';

// Mock do bootstrap para isolamento de renderização
vi.mock('src/app/bootstrap', () => ({
  useBootstrap: () => ({
    lock: vi.fn(),
  }),
}));

const theme = createTheme();

describe('DevOSLayout & Navigation Adapter', () => {
  describe('toNavSectionData (adaptador visual)', () => {
    it('deve converter corretamente grupos e itens preservando títulos, caminhos e subheaders', () => {
      const navData = toNavSectionData(nodeEdition.navigation);

      expect(navData).toHaveLength(4);
      expect(navData[0].subheader).toBe('INÍCIO');
      expect(navData[0].items).toHaveLength(1);
      expect(navData[0].items[0].title).toBe('Visão Geral');
      expect(navData[0].items[0].path).toBe('/');

      expect(navData[1].subheader).toBe('USUÁRIO');
      expect(navData[1].items).toHaveLength(2);
      expect(navData[1].items[0].title).toBe('Perfil');
      expect(navData[1].items[0].path).toBe('/user/profile');
      expect(navData[1].items[1].title).toBe('Carteira');
      expect(navData[1].items[1].path).toBe('/user/wallet');

      expect(navData[2].subheader).toBe('SERVIÇOS');
      expect(navData[2].items).toHaveLength(2);
      expect(navData[2].items[0].title).toBe('Storage');
      expect(navData[2].items[0].path).toBe('/devos/ipfs');
      expect(navData[2].items[1].title).toBe('Chat');
      expect(navData[2].items[1].path).toBe('/chat');

      expect(navData[3].subheader).toBe('INFRAESTRUTURA');
      expect(navData[3].items).toHaveLength(1);
      expect(navData[3].items[0].title).toBe('Telemetria');
      expect(navData[3].items[0].path).toBe('/devos/infrastructure');
    });
  });

  describe('getSectionTitle (resolução dinâmica de títulos)', () => {
    it('deve resolver título exato para a rota raiz "/" com base nas rotas da edição', () => {
      const nodeTitle = getSectionTitle('/', nodeEdition.routes, nodeEdition.name);
      expect(nodeTitle).toBe('Visão Geral');

      const cockpitTitle = getSectionTitle('/', cockpitEdition.routes, cockpitEdition.name);
      expect(cockpitTitle).toBe('Visão Geral');
    });

    it('deve resolver título para rotas secundárias com precisão', () => {
      expect(getSectionTitle('/user/wallet', nodeEdition.routes, nodeEdition.name)).toBe('Carteira');
      expect(getSectionTitle('/chat', nodeEdition.routes, nodeEdition.name)).toBe('Chat');
      expect(getSectionTitle('/devos/ipfs', nodeEdition.routes, nodeEdition.name)).toBe('Storage');
      expect(getSectionTitle('/devos/infrastructure', nodeEdition.routes, nodeEdition.name)).toBe(
        'Telemetria'
      );
    });

    it('deve utilizar o nome do produto como fallback quando a rota não for reconhecida', () => {
      const fallbackTitle = getSectionTitle('/rota-desconhecida', nodeEdition.routes, nodeEdition.name);
      expect(fallbackTitle).toBe(nodeEdition.name);
    });
  });

  describe('Renderização com DevOSLayout', () => {
    it('deve renderizar o layout do DevOS Node sem exibir menus administrativos nem termos de mock', () => {
      const html = renderToString(
        <ThemeProvider theme={theme}>
          <MemoryRouter initialEntries={['/']}>
            <DevOSLayout
              navigation={nodeEdition.navigation}
              productName={nodeEdition.name}
              routes={nodeEdition.routes}
            >
              <div>Conteúdo do Nó</div>
            </DevOSLayout>
          </MemoryRouter>
        </ThemeProvider>
      );

      // Conteúdo esperado
      expect(html).toContain('INÍCIO');
      expect(html).toContain('USUÁRIO');
      expect(html).toContain('SERVIÇOS');
      expect(html).toContain('INFRAESTRUTURA');
      expect(html).toContain('Visão Geral');
      expect(html).toContain('Perfil');
      expect(html).toContain('Carteira');
      expect(html).toContain('Storage');
      expect(html).toContain('Chat');
      expect(html).toContain('Telemetria');
      expect(html).toContain('Conteúdo do Nó');
      expect(html).toContain(nodeEdition.name);
      expect(html).toContain('devos-shell');
      expect(html).toContain('devos-shell__main');
      expect(html).toContain('devos-shell__container');
      expect(html).toContain('role="banner"');
      expect(html).toContain('devos-header');
      expect(html).toContain('Trancar Cofre');
      expect(html).toContain('data-testid="theme-mode-toggle"');
      expect(html).toContain('devos-account-trigger');
      expect(html).toContain('devos-sidebar');
      expect(html).toContain('devos-sidebar__toggle');
      expect(html).toContain('aria-current="page"');
      expect(html).toContain('aria-expanded="true"');
      expect(html).toContain('ASPPIBRA - DAO');
      expect(html).toContain('role="contentinfo"');
      expect(html).toContain('devos-footer');
      expect(html).toContain('ASPPIBRA-DAO');
      expect(html).toContain('v1.0.0');
      expect(html).not.toContain('Voltar ao topo');

      // Termos que NUNCA devem aparecer no Node
      expect(html).not.toContain('FINANCEIRO');
      expect(html).not.toContain('OPERAÇÕES');
      expect(html).not.toContain('Banco Imobiliário');
      expect(html).not.toContain('mock-node-alpha');
      expect(html).not.toContain('Control Plane Sandbox');
      expect(html).not.toContain('Mocks Ativos');
      expect(html).not.toContain('In-Memory Mocks Active');
      expect(html).not.toContain('DevOS Cockpit');
    });

    it('deve renderizar o layout do DevOS Cockpit exibindo Operações e Cadastro Imobiliário', () => {
      const html = renderToString(
        <ThemeProvider theme={theme}>
          <MemoryRouter initialEntries={['/']}>
            <DevOSLayout
              navigation={cockpitEdition.navigation}
              productName={cockpitEdition.name}
              routes={cockpitEdition.routes}
            >
              <div>Conteúdo do Cockpit</div>
            </DevOSLayout>
          </MemoryRouter>
        </ThemeProvider>
      );

      // Conteúdo esperado no Cockpit
      expect(html).toContain('OPERAÇÕES');
      expect(html).toContain('Banco Imobiliário');
      expect(html).toContain('Tesouraria &amp; Livro-Razão');
      expect(html).toContain(cockpitEdition.name);
      expect(html).toContain('devos-shell');
      expect(html).toContain('devos-shell__main');
      expect(html).toContain('devos-shell__container');
      expect(html).toContain('role="banner"');
      expect(html).toContain('devos-header');
      expect(html).toContain('Trancar Cofre');
      expect(html).toContain('data-testid="theme-mode-toggle"');
      expect(html).toContain('devos-account-trigger');
      expect(html).toContain('devos-sidebar');
      expect(html).toContain('devos-sidebar__toggle');
      expect(html).toContain('aria-current="page"');
      expect(html).toContain('aria-expanded="true"');
      expect(html).toContain('ASPPIBRA - DAO');
      expect(html).toContain('role="contentinfo"');
      expect(html).toContain('devos-footer');
      expect(html).toContain('ASPPIBRA-DAO');
      expect(html).toContain('v1.0.0');
      expect(html).not.toContain('Voltar ao topo');

      // Termos de mock eliminados
      expect(html).not.toContain('mock-node-alpha');
      expect(html).not.toContain('Control Plane Sandbox');
      expect(html).not.toContain('Mocks Ativos');
      expect(html).not.toContain('In-Memory Mocks Active');
    });

    it('deve renderizar DevOSSidebar em modo mini com data-tooltip e DevOSSidebarMobile com role="dialog" e aria-modal="true"', () => {
      const miniHtml = renderToString(
        <MemoryRouter initialEntries={['/user/wallet']}>
          <DevOSSidebar
            navigation={nodeEdition.navigation}
            productName={nodeEdition.name}
            pathname="/user/wallet"
            isMini
            onToggleMini={vi.fn()}
          />
        </MemoryRouter>
      );

      expect(miniHtml).toContain('devos-sidebar--mini');
      expect(miniHtml).toContain('devos-sidebar__toggle');
      expect(miniHtml).toContain('Expandir barra lateral');
      expect(miniHtml).toContain('data-tooltip="Carteira"');
      expect(miniHtml).toContain('aria-current="page"');
      expect(miniHtml).not.toContain('devos-sidebar__brand-title');
      expect(miniHtml).not.toContain('devos-sidebar__item-label');

      const mobileClosedHtml = renderToString(
        <MemoryRouter initialEntries={['/']}>
          <DevOSSidebarMobile
            open={false}
            onClose={vi.fn()}
            navigation={cockpitEdition.navigation}
            productName={cockpitEdition.name}
            pathname="/"
          />
        </MemoryRouter>
      );
      expect(mobileClosedHtml).toBe('');

      const mobileOpenHtml = renderToString(
        <MemoryRouter initialEntries={['/']}>
          <DevOSSidebarMobile
            open
            onClose={vi.fn()}
            navigation={cockpitEdition.navigation}
            productName={cockpitEdition.name}
            pathname="/"
          />
        </MemoryRouter>
      );
      expect(mobileOpenHtml).toContain('role="dialog"');
      expect(mobileOpenHtml).toContain('aria-modal="true"');
      expect(mobileOpenHtml).toContain('devos-sidebar-mobile');
      expect(mobileOpenHtml).toContain('ASPPIBRA - DAO');
      expect(mobileOpenHtml).toContain('aria-current="page"');
      expect(mobileOpenHtml).toContain('aria-expanded="true"');
    });

    it('deve renderizar DevOSHeader 100% nativo em cápsula cristal nos modos Light e Dark com slots e acentos', () => {
      const lightHeaderHtml = renderToString(
        <DevOSHeader
          title="Carteira"
          colorScheme="light"
          onToggleColorScheme={vi.fn()}
          onLockVault={vi.fn()}
          onOpenMobileMenu={vi.fn()}
          windowControlSlot={<span data-testid="window-slot">Janela</span>}
          accountSlot={<span data-testid="account-slot">Conta</span>}
        />
      );

      expect(lightHeaderHtml).toContain('role="banner"');
      expect(lightHeaderHtml).toContain('aria-label="Cabeçalho Carteira"');
      expect(lightHeaderHtml).toContain('devos-header');
      expect(lightHeaderHtml).toContain('devos-liquid-glass--crystal');
      expect(lightHeaderHtml).toContain('devos-liquid-glass--polished');
      expect(lightHeaderHtml).toContain('Abrir menu de navegação');
      expect(lightHeaderHtml).toContain('Trancar Cofre');
      expect(lightHeaderHtml).toContain('devos-gem--ouro');
      expect(lightHeaderHtml).toContain('devos-gem-accent-tag');
      expect(lightHeaderHtml).toContain('data-testid="theme-mode-toggle"');
      expect(lightHeaderHtml).toContain('data-current-mode="light"');
      expect(lightHeaderHtml).toContain('Ativar modo escuro');
      expect(lightHeaderHtml).toContain('devos-header__divider');
      expect(lightHeaderHtml).toContain('data-testid="window-slot"');
      expect(lightHeaderHtml).toContain('data-testid="account-slot"');

      const darkHeaderHtml = renderToString(
        <DevOSHeader
          title="Telemetria"
          colorScheme="dark"
          onToggleColorScheme={vi.fn()}
          onLockVault={vi.fn()}
        />
      );

      expect(darkHeaderHtml).toContain('aria-label="Cabeçalho Telemetria"');
      expect(darkHeaderHtml).toContain('data-current-mode="dark"');
      expect(darkHeaderHtml).toContain('Ativar modo claro');
      expect(darkHeaderHtml).not.toContain('devos-header__menu-btn');
      expect(darkHeaderHtml).not.toContain('devos-header__divider');
    });

    it('deve renderizar DevOSAccountButton e DevOSAccountDrawer 100% nativos nos estados fechado, pendente e verificado', () => {
      const triggerHtml = renderToString(
        <DevOSAccountButton
          displayName="Operador Soberano"
          isConfigured
          open={false}
        />
      );

      expect(triggerHtml).toContain('devos-account-trigger');
      expect(triggerHtml).toContain('aria-label="Abrir menu da conta"');
      expect(triggerHtml).toContain('aria-haspopup="dialog"');
      expect(triggerHtml).toContain('aria-expanded="false"');
      expect(triggerHtml).toContain('devos-account-trigger__status--active');

      const sampleItems = [
        {
          id: 'home',
          label: 'Painel Principal',
          href: '/',
          icon: 'solar:home-angle-bold-duotone',
          matchPath: '/',
        },
        {
          id: 'profile',
          label: 'Visão Geral do Perfil',
          href: '/user/profile',
          icon: 'solar:user-circle-bold-duotone',
          matchPath: '/user/profile',
          matchTab: 'profile',
        },
      ];

      const closedDrawerHtml = renderToString(
        <MemoryRouter initialEntries={['/']}>
          <DevOSAccountDrawer
            open={false}
            onClose={vi.fn()}
            displayName="Perfil Não Configurado"
            displayEmail="Identidade pendente de configuração"
            items={sampleItems}
            onLockVault={vi.fn()}
          />
        </MemoryRouter>
      );
      expect(closedDrawerHtml).toBe('');

      const pendingDrawerHtml = renderToString(
        <MemoryRouter initialEntries={['/']}>
          <DevOSAccountDrawer
            open
            disablePortal
            onClose={vi.fn()}
            displayName="Perfil Não Configurado"
            displayEmail="Identidade pendente de configuração"
            isVerified={false}
            isCredentialActive={false}
            items={sampleItems}
            pathname="/"
            onLockVault={vi.fn()}
          />
        </MemoryRouter>
      );

      expect(pendingDrawerHtml).toContain('role="dialog"');
      expect(pendingDrawerHtml).toContain('aria-modal="true"');
      expect(pendingDrawerHtml).toContain('aria-label="Conta e Cofre"');
      expect(pendingDrawerHtml).toContain('devos-account-drawer');
      expect(pendingDrawerHtml).toContain('devos-liquid-glass--crystal');
      expect(pendingDrawerHtml).toContain('devos-liquid-glass--obsidian-gold');
      expect(pendingDrawerHtml).toContain('devos-liquid-glass--recessed');
      expect(pendingDrawerHtml).toContain('Pendente');
      expect(pendingDrawerHtml).toContain('Configurar Identidade');
      expect(pendingDrawerHtml).toContain('aria-current="page"');
      expect(pendingDrawerHtml).toContain('Trancar Cofre');

      const verifiedDrawerHtml = renderToString(
        <MemoryRouter initialEntries={['/user/profile']}>
          <DevOSAccountDrawer
            open
            disablePortal
            onClose={vi.fn()}
            displayName="Sandro ASPPIBRA"
            displayEmail="sandro@asppibra.org"
            isVerified
            isCredentialActive
            userNumber="ASP-2026-000148"
            walletAddress="0x7A9fE41234567890abcdef1234567890F3A8D1"
            walletNetwork="BNB Chain"
            items={sampleItems}
            pathname="/user/profile"
            activeTab="profile"
            onCopyUserNumber={vi.fn()}
            onCopyWalletAddress={vi.fn()}
            onLockVault={vi.fn()}
          />
        </MemoryRouter>
      );

      expect(verifiedDrawerHtml).toContain('Sandro ASPPIBRA');
      expect(verifiedDrawerHtml).toContain('ASP-2026-000148');
      expect(verifiedDrawerHtml).toContain('0x7A9fE4...F3A8D1');
      expect(verifiedDrawerHtml).toContain('BNB Chain');
      expect(verifiedDrawerHtml).toContain('aria-label="Copiar ID"');
      expect(verifiedDrawerHtml).toContain('aria-label="Copiar Carteira"');
      expect(verifiedDrawerHtml).toContain('Trancar Cofre');
      expect(verifiedDrawerHtml).not.toContain('Configurar Identidade');
    });
  });

  describe('Tokens e Classes Estruturais Nativos (layoutClasses & layoutSectionVars)', () => {
    it('deve expor layoutClasses completo (incluindo footer) e resolver layoutSectionVars sem depender do MUI', () => {
      expect(layoutClasses.root).toBe('devos__layout__root');
      expect(layoutClasses.main).toBe('devos__layout__main');
      expect(layoutClasses.header).toBe('devos__layout__header');
      expect(layoutClasses.footer).toBe('devos__layout__footer');
      expect(layoutClasses.sidebarContainer).toBe('devos__layout__sidebar__container');

      expect(DEVOS_LAYOUT_Z_INDEX).toEqual({
        header: 1101,
        nav: 1201,
        mobileDrawer: 1211,
        accountDrawer: 1221,
      });

      expect(DEVOS_LAYOUT_METRICS.navVerticalWidth).toBe('244px');
      expect(DEVOS_LAYOUT_METRICS.navMiniWidth).toBe('72px');
      expect(DEVOS_LAYOUT_METRICS.footerHeight).toBe('34px');
      expect(DEVOS_LAYOUT_METRICS.contentMaxWidth).toBe('1680px');

      const defaultVars = layoutSectionVars();
      expect(defaultVars['--layout-header-zIndex']).toBe(1101);
      expect(defaultVars['--layout-nav-zIndex']).toBe(1201);
      expect(defaultVars['--layout-nav-vertical-width']).toBe('244px');
      expect(defaultVars['--layout-nav-mini-width']).toBe('72px');
      expect(defaultVars['--layout-nav-mobile-width']).toBe('288px');
      expect(defaultVars['--layout-nav-inset']).toBe('10px');
      expect(defaultVars['--layout-footer-height']).toBe('34px');
      expect(defaultVars['--layout-content-max-width']).toBe('1680px');

      const customThemeVars = layoutSectionVars({
        zIndex: { drawer: 1300, appBar: 1150 },
      });
      expect(customThemeVars['--layout-nav-zIndex']).toBe(1301);
      expect(customThemeVars['--layout-header-zIndex']).toBe(1151);
    });

    it('deve renderizar DevOSShell 100% nativo sem ThemeProvider do MUI nos cenários com sidebar mini e sem sidebar', () => {
      const withMiniSidebarHtml = renderToString(
        <DevOSShell
          isSidebarMini
          sidebarSection={<aside data-testid="native-sidebar">Sidebar</aside>}
          headerSection={<header data-testid="native-header">Header</header>}
          footerSection={<footer data-testid="native-footer">Footer</footer>}
        >
          <div>Conteúdo Principal</div>
        </DevOSShell>
      );

      expect(withMiniSidebarHtml).toContain('id="root__layout"');
      expect(withMiniSidebarHtml).toContain('devos-shell');
      expect(withMiniSidebarHtml).toContain('devos-shell--with-sidebar');
      expect(withMiniSidebarHtml).toContain('devos-shell--mini');
      expect(withMiniSidebarHtml).toContain(layoutClasses.root);
      expect(withMiniSidebarHtml).toContain(layoutClasses.sidebarContainer);
      expect(withMiniSidebarHtml).toContain(layoutClasses.main);
      expect(withMiniSidebarHtml).toContain('devos-shell__container');
      expect(withMiniSidebarHtml).toContain('Conteúdo Principal');

      const withoutSidebarHtml = renderToString(
        <DevOSShell headerSection={<header>Auth Header</header>}>
          <div>Conteúdo Sem Sidebar</div>
        </DevOSShell>
      );

      expect(withoutSidebarHtml).toContain('id="root__layout"');
      expect(withoutSidebarHtml).toContain('devos-shell');
      expect(withoutSidebarHtml).not.toContain('devos-shell--with-sidebar');
      expect(withoutSidebarHtml).not.toContain('devos-shell--mini');
      expect(withoutSidebarHtml).toContain('Conteúdo Sem Sidebar');
    });

    it('deve renderizar 100% da árvore completa do DevOSLayout (incluindo WindowModeToggle) sem ThemeProvider do MUI', () => {
      const pureNativeLayoutHtml = renderToString(
        <MemoryRouter initialEntries={['/']}>
          <DevOSLayout
            navigation={nodeEdition.navigation}
            productName={nodeEdition.name}
            routes={nodeEdition.routes}
          >
            <div>Shell 100% Nativo Sem MUI</div>
          </DevOSLayout>
        </MemoryRouter>
      );

      expect(pureNativeLayoutHtml).toContain('devos-shell');
      expect(pureNativeLayoutHtml).toContain('devos-header');
      expect(pureNativeLayoutHtml).toContain('devos-sidebar');
      expect(pureNativeLayoutHtml).toContain('devos-footer');
      expect(pureNativeLayoutHtml).toContain('devos-account-trigger');
      expect(pureNativeLayoutHtml).toContain('data-testid="window-mode-toggle-btn"');
      expect(pureNativeLayoutHtml).toContain('devos-window-toggle');
      expect(pureNativeLayoutHtml).toContain('Tela Cheia');
      expect(pureNativeLayoutHtml).toContain('Shell 100% Nativo Sem MUI');
    });
  });
});
