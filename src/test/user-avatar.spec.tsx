import fs from 'node:fs';
import React from 'react';
import path from 'node:path';
import { it, expect, describe } from 'vitest';
import { renderToString } from 'react-dom/server';

import {
  UserAvatar,
  applyUserAvatarError,
  getUserAvatarInitials,
  normalizeUserAvatarSrc,
  DEFAULT_USER_AVATAR_URL,
  resolveUserAvatarCascade,
  INITIAL_USER_AVATAR_ERROR_STATE,
  DEFAULT_USER_AVATAR_FALLBACK_SCALE,
} from 'src/shared/components/user-avatar';

import { normalizePersistedMediaUrl } from 'src/sections/account/use-account';

describe('UserAvatar — Infraestrutura 100% Nativa e Cascata de Fallback em 3 Níveis', () => {
  it('1. deve comprovar pureza nativa (zero MUI/Emotion/minimal-shared, zero :root, zero hex) e existência física do asset padrão', () => {
    const rootDir = process.cwd();
    const assetPath = path.join(rootDir, 'public', 'default-avatar.png');
    expect(fs.existsSync(assetPath)).toBe(true);
    expect(fs.statSync(assetPath).size).toBeGreaterThan(1024);

    for (const relPath of [
      'src/shared/components/user-avatar/user-avatar.css',
      'src/shared/components/user-avatar/user-avatar.tsx',
      'src/shared/components/user-avatar/index.ts',
    ]) {
      const content = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
      expect(content, `MUI proibido em ${relPath}`).not.toContain('@mui/');
      expect(content, `Emotion proibido em ${relPath}`).not.toContain('@emotion/');
      expect(content, `minimal-shared proibido em ${relPath}`).not.toContain('minimal-shared');
      expect(content, `:root proibido em ${relPath}`).not.toContain(':root');
      expect(content, `Hex literal proibido em ${relPath}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it('2. deve exibir a fotografia real sem aplicar a escala óptica do fallback quando src for válido', () => {
    const customUrl = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const html = renderToString(
      <UserAvatar src={customUrl} name="Sandro Ferreira" size="lg" ring="gold" />
    );

    expect(html).toContain('data-component="user-avatar"');
    expect(html).toContain('data-avatar-stage="primary"');
    expect(html).toContain(`src="${customUrl}"`);
    expect(html).not.toContain('devos-user-avatar__img--default-fallback');
  });

  it('3. deve exibir automaticamente a imagem padrão com escala óptica 1.14 quando src for null, undefined ou string vazia', () => {
    for (const emptySrc of [null, undefined, '', '   ']) {
      const html = renderToString(<UserAvatar src={emptySrc} name="Perfil Não Configurado" />);
      expect(html).toContain('data-avatar-stage="default-image"');
      expect(html).toContain(`src="${DEFAULT_USER_AVATAR_URL}"`);
      expect(html).toContain('devos-user-avatar__img--default-fallback');
      expect(html).toContain(`--user-avatar-fallback-scale:${DEFAULT_USER_AVATAR_FALLBACK_SCALE}`);
    }

    expect(normalizeUserAvatarSrc('/default-avatar.png')).toBeNull();
    expect(normalizeUserAvatarSrc(DEFAULT_USER_AVATAR_URL)).toBeNull();
  });

  it('4. deve transicionar em cascata (foto real -> imagem padrão -> iniciais/silhueta) diante de falhas sucessivas', () => {
    const brokenUrl = 'https://cdn.invalid.local/avatar-broken.webp';

    // Estágio 1 inicial: tenta fotografia real
    const stage1 = resolveUserAvatarCascade(brokenUrl, 'default-image');
    expect(stage1.stage).toBe('primary');
    expect(stage1.resolvedImgSrc).toBe(brokenUrl);
    expect(stage1.isDefaultFallbackImage).toBe(false);

    // Falha na foto real -> cai para Estágio 2 (imagem padrão com scale 1.14)
    const afterPrimaryErr = applyUserAvatarError(
      INITIAL_USER_AVATAR_ERROR_STATE,
      brokenUrl,
      'default-image',
      brokenUrl
    );
    const stage2 = resolveUserAvatarCascade(brokenUrl, 'default-image', afterPrimaryErr);
    expect(stage2.stage).toBe('default-image');
    expect(stage2.resolvedImgSrc).toBe(DEFAULT_USER_AVATAR_URL);
    expect(stage2.isDefaultFallbackImage).toBe(true);

    // Falha também na imagem padrão -> cai para Estágio 3 simbólico (iniciais ou silhueta SVG)
    const afterDefaultErr = applyUserAvatarError(
      afterPrimaryErr,
      brokenUrl,
      'default-image',
      DEFAULT_USER_AVATAR_URL
    );
    const stage3 = resolveUserAvatarCascade(brokenUrl, 'default-image', afterDefaultErr);
    expect(stage3.stage).toBe('symbolic');
    expect(stage3.resolvedImgSrc).toBeNull();
  });

  it('5. deve reiniciar imediatamente a cascata quando src mudar e ignorar eventos onError atrasados de imagens anteriores', () => {
    const oldUrl = 'https://cdn.invalid.local/old-photo.webp';
    const newUrl = 'https://cdn.valid.local/new-photo.webp';

    // Foto antiga falhou e entrou em fallback
    const errorFromOld = applyUserAvatarError(
      INITIAL_USER_AVATAR_ERROR_STATE,
      oldUrl,
      'default-image',
      oldUrl
    );
    expect(resolveUserAvatarCascade(oldUrl, 'default-image', errorFromOld).stage).toBe(
      'default-image'
    );

    // Usuário enviou nova foto: mesmo preservando o estado anterior, a cascata volta para 'primary' na nova URL!
    const refreshed = resolveUserAvatarCascade(newUrl, 'default-image', errorFromOld);
    expect(refreshed.stage).toBe('primary');
    expect(refreshed.resolvedImgSrc).toBe(newUrl);

    // Evento onError atrasado da imagem antiga chega depois que currentSrc já é newUrl: deve ser ignorado!
    const afterStaleError = applyUserAvatarError(
      INITIAL_USER_AVATAR_ERROR_STATE,
      newUrl,
      'default-image',
      oldUrl
    );
    expect(afterStaleError).toBe(INITIAL_USER_AVATAR_ERROR_STATE);
    expect(resolveUserAvatarCascade(newUrl, 'default-image', afterStaleError).stage).toBe(
      'primary'
    );
  });

  it('6. deve gerar iniciais previsíveis com caracteres acentuados, nomes compostos e fallback para silhueta SVG quando sem nome', () => {
    expect(getUserAvatarInitials('Álvaro Gonçalves')).toBe('ÁG');
    expect(getUserAvatarInitials('Érica')).toBe('É');
    expect(getUserAvatarInitials('Sandro Ferreira • ASPPIBRA')).toBe('SA');
    expect(getUserAvatarInitials('   ')).toBe('');
    expect(getUserAvatarInitials(null)).toBe('');

    const htmlInitials = renderToString(
      <UserAvatar src={null} name="Álvaro Gonçalves" fallbackMode="initials" size={36} />
    );
    expect(htmlInitials).toContain('data-avatar-stage="symbolic"');
    expect(htmlInitials).toContain('devos-user-avatar__initials');
    expect(htmlInitials).toContain('>ÁG<');
    expect(htmlInitials).toContain('--user-avatar-size:36px');

    const htmlSilhouette = renderToString(
      <UserAvatar src={null} name="" fallbackMode="initials" decorative />
    );
    expect(htmlSilhouette).toContain('devos-user-avatar__silhouette');
    expect(htmlSilhouette).toContain('aria-hidden="true"');
  });

  it('7. deve respeitar escalas predefinidas, tamanhos customizados, variantes de borda e formatos geométricos', () => {
    const htmlHero = renderToString(
      <UserAvatar
        src={null}
        name="Sandro Ferreira"
        size="hero"
        ring="glass"
        variant="rounded"
        objectPosition="top center"
      />
    );

    expect(htmlHero).toContain('devos-user-avatar--size-hero');
    expect(htmlHero).toContain('devos-user-avatar--ring-glass');
    expect(htmlHero).toContain('devos-user-avatar--variant-rounded');
    expect(htmlHero).toContain('--user-avatar-object-position:top center');
  });

  it('8. deve impedir a gravação de URLs blob temporárias, strings vazias ou /default-avatar.png no Cofre', () => {
    expect(normalizePersistedMediaUrl(null, '/default-avatar.png')).toBeNull();
    expect(normalizePersistedMediaUrl('', '/default-avatar.png')).toBeNull();
    expect(normalizePersistedMediaUrl('   ', '/default-avatar.png')).toBeNull();
    expect(
      normalizePersistedMediaUrl('blob:http://localhost:8080/1234-5678', '/default-avatar.png')
    ).toBeNull();
    expect(normalizePersistedMediaUrl('/default-avatar.png', '/default-avatar.png')).toBeNull();

    const durableWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    expect(normalizePersistedMediaUrl(durableWebp, '/default-avatar.png')).toBe(durableWebp);
  });

  it('9. deve blindar o código de produção contra qualquer import de Avatar do MUI (direto ou barrel/alias) e contra duplicação de default-avatar.png fora de user-avatar', () => {
    const rootDir = process.cwd();
    const srcDir = path.join(rootDir, 'src');
    const canonicalOwner = path.normalize('src/shared/components/user-avatar/user-avatar.tsx');

    const collectProductionFiles = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        const relPath = path.relative(rootDir, fullPath);

        if (entry.isDirectory()) {
          if (relPath !== path.normalize('src/test')) {
            files.push(...collectProductionFiles(fullPath));
          }
        } else if (/\.(ts|tsx|js|jsx|css)$/.test(entry.name)) {
          files.push(relPath);
        }
      }

      return files;
    };

    const stripComments = (source: string): string =>
      source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

    const muiAvatarSubpathRegex = /@mui\/material\/Avatar\b/;
    const muiAvatarBarrelRegex =
      /import\s+(?:type\s+)?\{[^}]*\bAvatar\b(?:\s+as\s+\w+)?[^}]*\}\s+from\s+['"]@mui\/material['"]/;

    const prodFiles = collectProductionFiles(srcDir);
    expect(prodFiles.length).toBeGreaterThan(100);

    for (const relFile of prodFiles) {
      const raw = fs.readFileSync(path.join(rootDir, relFile), 'utf-8');
      const code = stripComments(raw);

      expect(
        code,
        `Import proibido de @mui/material/Avatar detectado em ${relFile}`
      ).not.toMatch(muiAvatarSubpathRegex);

      expect(
        code,
        `Import barrel proibido de Avatar em @mui/material detectado em ${relFile}`
      ).not.toMatch(muiAvatarBarrelRegex);

      if (path.normalize(relFile) !== canonicalOwner) {
        expect(
          code,
          `Endereço default-avatar.png duplicado fora de user-avatar.tsx em ${relFile}`
        ).not.toContain('default-avatar.png');
      }
    }

    const ownerContent = fs.readFileSync(path.join(rootDir, canonicalOwner), 'utf-8');
    expect(ownerContent).toContain('default-avatar.png');
  });
});
