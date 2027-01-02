import fs from 'node:fs';
import path from 'node:path';
import { it, expect, describe } from 'vitest';

import {
  MAX_PROFILE_IMAGE_BYTES,
  validateProfileImageFile,
  isSanitizedRasterDataUrl,
  DEFAULT_COVER_FALLBACK_URL,
  sanitizeCoverBackgroundUrl,
  ALLOWED_PROFILE_IMAGE_ACCEPT,
} from 'src/sections/user/profile-media-helpers';

describe('ProfileCover — Validação Raster, Remoção de EXIF, Bloqueio de SVG e Sanitização CSS', () => {
  it('validateProfileImageFile deve aceitar formatos raster válidos e bloquear SVG, vazio, >25MB e PDF', () => {
    expect(ALLOWED_PROFILE_IMAGE_ACCEPT).not.toContain('svg');
    expect(ALLOWED_PROFILE_IMAGE_ACCEPT).toContain('image/webp');

    expect(validateProfileImageFile({ name: 'avatar.jpg', type: 'image/jpeg', size: 1024 })).toEqual({
      ok: true,
    });
    expect(validateProfileImageFile({ name: 'avatar.png', type: 'image/png', size: 1024 })).toEqual({
      ok: true,
    });
    expect(validateProfileImageFile({ name: 'avatar.webp', type: 'image/webp', size: 1024 })).toEqual({
      ok: true,
    });
    expect(validateProfileImageFile({ name: 'avatar.avif', type: 'image/avif', size: 1024 })).toEqual({
      ok: true,
    });
    expect(validateProfileImageFile({ name: 'avatar.gif', type: 'image/gif', size: 1024 })).toEqual({
      ok: true,
    });

    // Bloqueio explícito de SVG por MIME e por extensão (.svg / .svgz)
    const svgMime = validateProfileImageFile({
      name: 'avatar.png',
      type: 'image/svg+xml',
      size: 1024,
    });
    expect(svgMime.ok).toBe(false);
    if (!svgMime.ok) {
      expect(svgMime.error).toContain('SVG');
    }

    const svgExt = validateProfileImageFile({
      name: 'vetor.svg',
      type: 'image/png',
      size: 1024,
    });
    expect(svgExt.ok).toBe(false);

    const svgzExt = validateProfileImageFile({
      name: 'vetor.svgz',
      type: 'image/webp',
      size: 1024,
    });
    expect(svgzExt.ok).toBe(false);

    // Arquivo vazio, >25 MB e PDF
    expect(validateProfileImageFile({ name: 'vazio.webp', type: 'image/webp', size: 0 }).ok).toBe(
      false
    );
    expect(
      validateProfileImageFile({
        name: 'grande.png',
        type: 'image/png',
        size: MAX_PROFILE_IMAGE_BYTES + 1,
      }).ok
    ).toBe(false);
    expect(
      validateProfileImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 1024 }).ok
    ).toBe(false);
  });

  it('isSanitizedRasterDataUrl deve aceitar apenas data URLs raster base64 (webp, png, jpeg)', () => {
    expect(isSanitizedRasterDataUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(true);
    expect(isSanitizedRasterDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isSanitizedRasterDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);

    expect(isSanitizedRasterDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(isSanitizedRasterDataUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe(false);
    expect(isSanitizedRasterDataUrl('data:image/webp,nao-base64')).toBe(false);
    expect(isSanitizedRasterDataUrl('javascript:alert(1)')).toBe(false);
    expect(isSanitizedRasterDataUrl('')).toBe(false);
    expect(isSanitizedRasterDataUrl(null)).toBe(false);
  });

  it('sanitizeCoverBackgroundUrl deve bloquear injeção CSS, SVG, HTTP, traversal e protocol-relative', () => {
    expect(sanitizeCoverBackgroundUrl('/banner-falback.jpeg')).toBe('/banner-falback.jpeg');
    expect(sanitizeCoverBackgroundUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(
      'data:image/webp;base64,UklGRh4AAABXRUJQ'
    );
    expect(sanitizeCoverBackgroundUrl('https://cdn.asppibra.org.br/covers/banner.webp')).toBe(
      'https://cdn.asppibra.org.br/covers/banner.webp'
    );

    // Tentativas de injeção e vetores inseguros caem para fallback seguro
    expect(sanitizeCoverBackgroundUrl('https://evil.com/a");background:red;("')).toBe(
      DEFAULT_COVER_FALLBACK_URL
    );
    expect(sanitizeCoverBackgroundUrl("https://evil.com/a'")).toBe(DEFAULT_COVER_FALLBACK_URL);
    expect(sanitizeCoverBackgroundUrl('https://evil.com/a\\b')).toBe(DEFAULT_COVER_FALLBACK_URL);
    expect(sanitizeCoverBackgroundUrl('https://evil.com/a\nb')).toBe(DEFAULT_COVER_FALLBACK_URL);
    expect(sanitizeCoverBackgroundUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(
      DEFAULT_COVER_FALLBACK_URL
    );
    expect(sanitizeCoverBackgroundUrl('javascript:alert(1)')).toBe(DEFAULT_COVER_FALLBACK_URL);
    expect(sanitizeCoverBackgroundUrl('http://cdn.asppibra.org.br/banner.png')).toBe(
      DEFAULT_COVER_FALLBACK_URL
    );
    expect(sanitizeCoverBackgroundUrl('/../etc/passwd')).toBe(DEFAULT_COVER_FALLBACK_URL);
    expect(sanitizeCoverBackgroundUrl('//evil.com/banner.png')).toBe(DEFAULT_COVER_FALLBACK_URL);
    expect(sanitizeCoverBackgroundUrl('')).toBe(DEFAULT_COVER_FALLBACK_URL);
    expect(sanitizeCoverBackgroundUrl(null)).toBe(DEFAULT_COVER_FALLBACK_URL);
  });

  it('guarda estática em profile-cover.tsx deve garantir ausência de readFileAsDataUrl, accept="image/*", @edition, hex e palette.mode', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/sections/user/profile-cover.tsx'),
      'utf-8'
    );

    expect(source).not.toContain('readFileAsDataUrl');
    expect(source).not.toContain('accept="image/*"');
    expect(source).not.toContain('@edition');
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toContain('palette.mode');
  });
});
