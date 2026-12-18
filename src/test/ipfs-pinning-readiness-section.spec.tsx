import React from 'react';
import { it, expect, describe } from 'vitest';
import { renderToString } from 'react-dom/server';

import { ThemeProvider } from 'src/theme';

import { IpfsPinningReadinessSection } from 'src/modules/ipfs';

describe('IpfsPinningReadinessSection (1ª Fase — Prontidão Local & ThemeProvider cssVariables)', () => {
  const baseProps = {
    peerId: '12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK',
    version: '0.43.2',
    isDevOsSpawned: true,
    repoSizeBytes: 1_500_000_000,
    storageMaxBytes: 10_000_000_000,
    addresses: ['/ip4/127.0.0.1/tcp/4001/p2p/12D3KooWGeJjvgmCGAXcdPpoGZTwMpQCdEaf13uCkVw1Zs7zXjSK'],
    managedPinsCount: 12,
    managedPinsSizeBytes: 192_000_000,
    totalPeersCount: 8,
    isPeersLoading: false,
  };

  it('deve renderizar estado Online Público com placar 3/4 e versão real do Kubo', () => {
    const html = renderToString(
      <ThemeProvider>
        <IpfsPinningReadinessSection {...baseProps} isNodeOnline inboundPeersCount={2} />
      </ThemeProvider>
    );

    expect(html).toContain('NÓ LOCAL &amp; REDE DE PINNING');
    expect(html).toContain('Kubo v0.43.2');
    expect(html).toContain('3/4 pré-requisitos prontos');
    expect(html).toContain('3/4');
    expect(html).toContain('Público');
    expect(html).toContain('2 inbound ativos');
    expect(html).toContain('12 CIDs');
    expect(html).toContain('0 nós dedicados credenciados ativos na rede');
    expect(html).toContain('role="progressbar"');
  });

  it('deve renderizar estado Atrás de NAT com placar 2/4', () => {
    const html = renderToString(
      <ThemeProvider>
        <IpfsPinningReadinessSection {...baseProps} isNodeOnline inboundPeersCount={0} />
      </ThemeProvider>
    );

    expect(html).toContain('2/4');
    expect(html).toContain('Atrás de NAT');
    expect(html).toContain('Nenhum inbound');
    expect(html).toContain('verificar NAT / porta 4001');
  });

  it('deve renderizar estado Carregando (Verificando...) durante sondagem inicial de peers', () => {
    const html = renderToString(
      <ThemeProvider>
        <IpfsPinningReadinessSection
          {...baseProps}
          isNodeOnline
          inboundPeersCount={0}
          totalPeersCount={0}
          isPeersLoading
        />
      </ThemeProvider>
    );

    expect(html).toContain('Verificando...');
    expect(html).toContain('verificando alcançabilidade...');
  });

  it('deve destacar alerta de cota quando uso do repositório for >= 90%', () => {
    const html = renderToString(
      <ThemeProvider>
        <IpfsPinningReadinessSection
          {...baseProps}
          isNodeOnline
          repoSizeBytes={9_200_000_000}
          storageMaxBytes={10_000_000_000}
          inboundPeersCount={2}
        />
      </ThemeProvider>
    );

    expect(html).toContain('2/4');
    expect(html).toContain('verificar espaço em disco');
  });

  it('deve renderizar estado Offline com placar 0/4 e Capacidade Livre "—"', () => {
    const html = renderToString(
      <ThemeProvider>
        <IpfsPinningReadinessSection
          {...baseProps}
          isNodeOnline={false}
          peerId={null}
          version={null}
          addresses={[]}
          inboundPeersCount={0}
          totalPeersCount={0}
        />
      </ThemeProvider>
    );

    expect(html).toContain('0/4');
    expect(html).toContain('Kubo offline');
    expect(html).toContain('—');
  });

  it('deve aplicar pluralização singular correta para 1 CID e 1 inbound ativo', () => {
    const html = renderToString(
      <ThemeProvider>
        <IpfsPinningReadinessSection
          {...baseProps}
          isNodeOnline
          version={null}
          managedPinsCount={1}
          inboundPeersCount={1}
        />
      </ThemeProvider>
    );

    expect(html).toContain('Kubo ativo');
    expect(html).toContain('1 CID');
    expect(html).not.toContain('1 CIDs');
    expect(html).toContain('1 inbound ativo');
    expect(html).not.toContain('1 inbound ativos');
  });
});
