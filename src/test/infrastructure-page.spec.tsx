import React from 'react';
import { it, expect, describe } from 'vitest';
import { renderToString } from 'react-dom/server';

import { InfrastructurePage } from '../pages/devos/infrastructure-page';

describe('DevOS Control Plane — InfrastructurePage (Rede de Nós & Recompensas)', () => {
  it('deve renderizar o bloco superior de telemetria P2P e controle do nó local', () => {
    const html = renderToString(<InfrastructurePage />);

    expect(html).toContain('MONITORAMENTO DE TRÁFEGO P2P');
    expect(html).toContain('Largura de Banda da Rede');
    expect(html).toContain('REDE DE PINNING');
    expect(html).toContain('switch');
  });

  it('deve renderizar os 4 nós operacionais com APY, stake e recompensas', () => {
    const html = renderToString(<InfrastructurePage />);

    expect(html).toContain('node-gru-01');
    expect(html).toContain('São Paulo');
    expect(html).toContain('+8.5% APY');
    expect(html).toContain('R$ 1.450,00');

    expect(html).toContain('node-gig-01');
    expect(html).toContain('Rio de Janeiro');
    expect(html).toContain('+8.2% APY');

    expect(html).toContain('node-mia-01');
    expect(html).toContain('Miami');

    expect(html).toContain('node-iad-01');
    expect(html).toContain('Virginia');
  });

  it('deve renderizar os buckets de armazenamento em cluster com CIDs raiz e quotas', () => {
    const html = renderToString(<InfrastructurePage />);

    expect(html).toContain('Armazenamento em Nuvem (Cluster)');
    expect(html).toContain('TOTAL: 18,02 GB');
    expect(html).toContain('asppibra-dao-vault-artifacts');
    expect(html).toContain('CDN Global');
    expect(html).toContain('bafybeich3...3x4y5z');
    expect(html).toContain('4,80 GB (Quota: 24%)');
    expect(html).toContain('ipfs-cube-loader');
  });
});
