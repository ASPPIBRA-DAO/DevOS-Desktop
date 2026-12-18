import React from 'react';
import { it, expect, describe } from 'vitest';
import { renderToString } from 'react-dom/server';

import { InfrastructurePage } from '../pages/devos/infrastructure-page';

describe('DevOS Control Plane — InfrastructurePage (Ordem das 3 Seções)', () => {
  it('deve renderizar as 3 seções na ordem correta: Nó Local & Pinning -> Monitoramento de Tráfego -> Peers no Enxame', () => {
    const html = renderToString(<InfrastructurePage />);

    const idxPinning = html.indexOf('NÓ LOCAL &amp; REDE DE PINNING');
    const idxTraffic = html.indexOf('MONITORAMENTO DE TRÁFEGO P2P');
    const idxPeers = html.indexOf('Peers Conectados no Enxame');

    expect(idxPinning).toBeGreaterThan(-1);
    expect(idxTraffic).toBeGreaterThan(idxPinning);
    expect(idxPeers).toBeGreaterThan(idxTraffic);

    expect(html).toContain('Seu Nó Local');
    expect(html).toContain('Rede de Pinning Dedicada');
    expect(html).toContain('Largura de Banda da Rede');
    expect(html).toContain('switch');
    expect(html).toContain('Nó IPFS offline');
  });

  it('não deve conter nenhum dado mock ou simulado da versão anterior', () => {
    const html = renderToString(<InfrastructurePage />);

    expect(html).not.toContain('node-gru-01');
    expect(html).not.toContain('+8.5% APY');
    expect(html).not.toContain('R$ 1.450,00');
  });
});
