import fs from 'node:fs';
import React from 'react';
import path from 'node:path';
import { MemoryRouter } from 'react-router';
import { it, expect, describe } from 'vitest';
import { renderToString } from 'react-dom/server';

import { _homePriorityAlerts } from 'src/app/editions/node/_mock/home-mock';
import { AppPriorityAlerts } from 'src/app/editions/node/components/app-priority-alerts';

import {
  EdgerCard,
  EdgerButton,
  EdgerSquircleBadge,
  EdgerInlineNotification,
} from 'src/shared/components/edger-lights';

// ----------------------------------------------------------------------

describe('EDGER Lights 100% Nativo & AppPriorityAlerts', () => {
  it('deve renderizar todos os 4 componentes edger-lights 100% sem ThemeProvider do MUI', () => {
    const html = renderToString(
      <MemoryRouter>
        <div>
          <EdgerButton variant="amber" size="small" href="/devos/infrastructure">
            Votar Agora
          </EdgerButton>
          <EdgerSquircleBadge variant="emerald" icon="solar:check-circle-bold-duotone" />
          <EdgerInlineNotification
            variant="rose"
            icon="solar:danger-bold-duotone"
            title="Manutenção Programada"
            description="Serviços IPFS em manutenção."
            actionText="Mais Info"
            actionHref="/devos/infrastructure"
            onClose={() => {}}
          />
          <EdgerCard
            variant="sky"
            edgeStyle="bottom"
            icon="solar:info-circle-bold-duotone"
            title="Nó Sincronizado"
            description="Telemetria em dia."
            actionText="Detalhes"
            onAction={() => {}}
            onClose={() => {}}
            unread
          />
        </div>
      </MemoryRouter>
    );

    expect(html).toContain('devos-edger-btn');
    expect(html).toContain('devos-edger-badge');
    expect(html).toContain('devos-edger-inline');
    expect(html).toContain('devos-edger-card');
    expect(html).toContain('Votar Agora');
    expect(html).toContain('Mais Info');
    expect(html).toContain('Fechar notificação');
  });

  it('deve renderizar AppPriorityAlerts sem MUI mapeando urgente->rose e importante->amber com ação e botão fechar coexistindo', () => {
    const html = renderToString(
      <MemoryRouter>
        <AppPriorityAlerts alerts={_homePriorityAlerts} />
      </MemoryRouter>
    );

    expect(html).toContain('data-edger-variant="rose"');
    expect(html).toContain('data-edger-variant="amber"');
    expect(html).toContain('Manutenção Programada');
    expect(html).toContain('Assembleia Extraordinária');
    expect(html).toContain('Mais Info');
    expect(html).toContain('Votar Agora');
    expect(html).toContain('href="/devos/infrastructure"');
    expect(html).toContain('Fechar alerta Manutenção Programada');
    expect(html).toContain('Fechar alerta Assembleia Extraordinária');
  });

  it('deve garantir 0 imports de MUI/Emotion/minimal-shared, 0 hex, 0 rgba(), 0 :root e 0 animações nos arquivos migrados', () => {
    const rootDir = process.cwd();
    const migratedTsxFiles = [
      'src/shared/components/edger-lights/types.ts',
      'src/shared/components/edger-lights/edger-button.tsx',
      'src/shared/components/edger-lights/edger-badge.tsx',
      'src/shared/components/edger-lights/edger-inline-notification.tsx',
      'src/shared/components/edger-lights/edger-card.tsx',
      'src/app/editions/node/components/app-priority-alerts.tsx',
    ];

    for (const relPath of migratedTsxFiles) {
      const src = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
      expect(src, `@mui residual em ${relPath}`).not.toContain('@mui/');
      expect(src, `@emotion residual em ${relPath}`).not.toContain('@emotion/');
      expect(src, `minimal-shared residual em ${relPath}`).not.toContain('minimal-shared');
      expect(src, `Hex residual em ${relPath}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, `rgba() residual em ${relPath}`).not.toContain('rgba(');
      expect(src, `palette.mode === dark em ${relPath}`).not.toMatch(
        /palette\.mode\s*===\s*['"]dark['"]/
      );
    }

    const cssSrc = fs.readFileSync(
      path.join(rootDir, 'src/shared/components/edger-lights/edger-lights.css'),
      'utf-8'
    );
    expect(cssSrc).not.toContain(':root');
    expect(cssSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(cssSrc).not.toContain('rgba(');
    expect(cssSrc).not.toContain('@keyframes');
    expect(cssSrc).not.toMatch(/\b(animation|transition|transform)\s*:/);
    expect(cssSrc).toContain('white-space: nowrap');
  });
});
