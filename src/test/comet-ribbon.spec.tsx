import fs from 'node:fs';
import React from 'react';
import path from 'node:path';
import { it, expect, describe } from 'vitest';
import { renderToString } from 'react-dom/server';

import {
  CometRibbon,
  CometRibbonView,
  DEFAULT_COMET_MODULES,
} from '../shared/components/comet-ribbon';

// ----------------------------------------------------------------------
// Helper de DOM leve para testar o controlador imperativo sem jsdom
// ----------------------------------------------------------------------

interface MockElement {
  tagName: string;
  className: string;
  id: string;
  textContent: string;
  title: string;
  hidden: boolean;
  disabled: boolean;
  dataset: Record<string, string>;
  attributes: Map<string, string>;
  children: MockElement[];
  ownerDocument?: unknown;
  style: {
    props: Map<string, string>;
    setProperty: (k: string, v: string) => void;
    getPropertyValue: (k: string) => string;
  };
  listeners: Map<string, Array<(ev: unknown) => void>>;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  addEventListener: (type: string, fn: (ev: unknown) => void) => void;
  removeEventListener: (type: string, fn: (ev: unknown) => void) => void;
  dispatchEvent: (ev: { type?: string }) => boolean;
  append: (...nodes: MockElement[]) => void;
  replaceChildren: () => void;
  querySelector: (selector: string) => MockElement | null;
}

function createMockElement(tagName: string, refName?: string): MockElement {
  const attributes = new Map<string, string>();
  if (refName) {
    attributes.set('data-ref', refName);
  }
  const styleProps = new Map<string, string>();
  const listeners = new Map<string, Array<(ev: unknown) => void>>();

  const el: MockElement = {
    tagName: tagName.toUpperCase(),
    className: '',
    id: '',
    textContent: '',
    title: '',
    hidden: false,
    disabled: false,
    dataset: {},
    attributes,
    children: [],
    style: {
      props: styleProps,
      setProperty(k, v) {
        styleProps.set(k, v);
      },
      getPropertyValue(k) {
        return styleProps.get(k) ?? '';
      },
    },
    listeners,
    setAttribute(k, v) {
      attributes.set(k, v);
    },
    getAttribute(k) {
      return attributes.get(k) ?? null;
    },
    addEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      listeners.set(
        type,
        list.filter((item) => item !== fn)
      );
    },
    dispatchEvent(ev) {
      const list = listeners.get(ev.type ?? '') ?? [];
      list.forEach((fn) => fn(ev));
      return true;
    },
    append(...nodes) {
      el.children.push(...nodes);
    },
    replaceChildren() {
      el.children = [];
    },
    querySelector(selector) {
      const match = selector.match(/^\[data-ref="(.+)"\]$/);
      if (!match) return null;
      const targetRef = match[1];
      const queue = [...el.children];
      while (queue.length > 0) {
        const current = queue.shift()!;
        if (current.getAttribute('data-ref') === targetRef) {
          return current;
        }
        queue.push(...current.children);
      }
      return null;
    },
  };
  return el;
}

function createMockCometRoot(): MockElement {
  const mockDoc = {
    createElement: (tag: string) => createMockElement(tag),
  };

  const root = createMockElement('div');
  root.ownerDocument = mockDoc;
  root.append(
    createMockElement('span', 'label'),
    createMockElement('span', 'pct'),
    createMockElement('div', 'stage'),
    createMockElement('div', 'tail'),
    createMockElement('ol', 'mods'),
    createMockElement('button', 'retry'),
    createMockElement('span', 'retry-message'),
    createMockElement('span', 'retry-action'),
    createMockElement('span', 'status')
  );
  return root;
}

// ----------------------------------------------------------------------
// Testes do Liquid Comet Ribbon e Integração no Splash Inicial
// ----------------------------------------------------------------------

describe('DevOS Native Component — Liquid Comet Ribbon', () => {
  it('deve manter 100% de aderência ao padrão nativo (Zero MUI, Zero hex hardcoded e Zero :root)', () => {
    const rootDir = process.cwd();
    const files = [
      'src/shared/components/comet-ribbon/types.ts',
      'src/shared/components/comet-ribbon/comet-ribbon.ts',
      'src/shared/components/comet-ribbon/comet-ribbon-view.tsx',
      'src/shared/components/comet-ribbon/index.ts',
      'src/shared/components/settings/native-boot-splash.ts',
    ];

    for (const relPath of files) {
      const src = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
      expect(src, `MUI proibido em ${relPath}`).not.toContain('@mui/');
      expect(src, `Emotion proibido em ${relPath}`).not.toContain('@emotion/');
      expect(src, `minimal-shared proibido em ${relPath}`).not.toContain('minimal-shared');
      expect(src, `Hexadecimal hardcoded proibido em ${relPath}`).not.toMatch(
        /#[0-9a-fA-F]{3,8}\b/
      );
    }

    const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
    expect(indexHtml).toContain('.devos-comet-ribbon');
    expect(indexHtml).toContain('--liquidGlass-background');
    expect(indexHtml).toContain('mask-composite: exclude');
    expect(indexHtml).not.toContain('@property');
    expect(indexHtml).toContain('prefers-reduced-motion');
    expect(indexHtml).toContain('forced-colors');
  });

  it('deve integrar #devos-comet-loader dentro do #devos-initial-splash em index.html mantendo CSP estrita', () => {
    const rootDir = process.cwd();
    const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');

    expect(indexHtml).toContain('id="devos-initial-splash"');
    expect(indexHtml).toContain('id="devos-comet-loader"');
    expect(indexHtml).toContain('class="devos-comet-ribbon"');
    expect(indexHtml).toContain('data-scheme="dark"');
    expect(indexHtml).toContain('id="splash-skip-button"');

    for (const mod of DEFAULT_COMET_MODULES) {
      expect(indexHtml).toContain(`data-mod="${mod.id}"`);
      expect(indexHtml).toContain(`>${mod.name}<`);
    }

    const scriptTags = indexHtml.match(/<script\b[^>]*>([\s\S]*?)<\/script>/gi) ?? [];
    expect(scriptTags).toHaveLength(1);
    expect(scriptTags[0]).toContain('src="/src/main.tsx"');
  });

  it('deve renderizar CometRibbonView em HTML5 puro com geometria e acessibilidade completas', () => {
    const html = renderToString(<CometRibbonView progress={0} scheme="dark" />);

    expect(html).toContain('data-component="comet-ribbon"');
    expect(html).toContain('data-scheme="dark"');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('0 / 6 concluídas');
    expect(html).toContain('Validando ambiente de segurança…');
    expect(html).toContain('SSI');
  });

  it('deve atualizar fases (gold -> ssi -> complete), erro e retry no controlador CometRibbon', () => {
    const root = createMockCometRoot();
    const ribbon = new CometRibbon(root as unknown as HTMLElement);

    expect(root.dataset.phase).toBe('gold');
    expect(root.dataset.started).toBe('false');
    expect(root.querySelector('[data-ref="pct"]')?.textContent).toBe('0%');

    // Avança até a faixa do módulo VAULT (18%..36%) e simula falha + retry
    ribbon.setProgress(26);
    expect(root.dataset.phase).toBe('gold');
    expect(root.dataset.started).toBe('true');
    expect(root.querySelector('[data-ref="pct"]')?.textContent).toBe('26%');

    ribbon.failModule('vault', 'Cofre indisponível.');
    expect(root.dataset.error).toBe('true');
    expect(root.querySelector('[data-ref="retry"]')?.dataset.state).toBe('error');
    expect(root.querySelector('[data-ref="retry"]')?.disabled).toBe(false);

    ribbon.clearError();
    expect(root.dataset.error).toBe('false');

    // Avança até a faixa do módulo SSI (54%..72%)
    ribbon.setProgress(60);
    expect(root.dataset.phase).toBe('ssi');
    expect(root.querySelector('[data-ref="pct"]')?.textContent).toBe('60%');

    // Conclui 100% dos 6 módulos
    ribbon.setProgress(100);
    expect(root.dataset.complete).toBe('true');
    expect(root.querySelector('[data-ref="pct"]')?.textContent).toBe('100%');
    expect(root.querySelector('[data-ref="retry-message"]')?.textContent).toBe('6 / 6 concluídas');

    ribbon.destroy();
  });
});
