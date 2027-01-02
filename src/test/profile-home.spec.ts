import type { UserPostItem } from 'src/sections/user/types';

import { it, expect, describe } from 'vitest';

import {
  MAX_FEED_POSTS,
  isSafeSocialUrl,
  MAX_IMAGE_BYTES,
  MAX_POST_LENGTH,
  MAX_VIDEO_BYTES,
  sanitizeFeedText,
  isSafePostMediaUrl,
  MAX_COMMENT_LENGTH,
  parseStoredFeedPosts,
  MAX_COMMENTS_PER_POST,
  validatePostMediaFile,
  MAX_FEED_STORAGE_BYTES,
  serializeFeedPostsForStorage,
} from 'src/sections/user/profile-feed-storage';

describe('ProfileHome & Mural Local — Allowlists Sociais, Mídia Segura e Persistência Zero-PII', () => {
  it('isSafeSocialUrl deve aceitar apenas HTTPS na allowlist oficial de cada plataforma e rejeitar esquemas inseguros, portas, credenciais e bidi', () => {
    // Allowlist válida (paridade 1:1 com sanitize_social_url em service.rs)
    expect(isSafeSocialUrl('facebook', 'https://www.facebook.com/asppibra')).toBe(true);
    expect(isSafeSocialUrl('facebook', 'https://fb.com/asppibra')).toBe(true);
    expect(isSafeSocialUrl('instagram', 'https://instagram.com/asppibra')).toBe(true);
    expect(isSafeSocialUrl('linkedin', 'https://www.linkedin.com/company/asppibra')).toBe(true);
    expect(isSafeSocialUrl('twitter', 'https://x.com/asppibra')).toBe(true);
    expect(isSafeSocialUrl('twitter', 'https://twitter.com/asppibra')).toBe(true);

    // Rejeita HTTP, javascript:, data:, domínios falsificados ou trocados entre plataformas
    expect(isSafeSocialUrl('twitter', 'http://x.com/asppibra')).toBe(false);
    expect(isSafeSocialUrl('twitter', 'javascript:alert(1)')).toBe(false);
    expect(isSafeSocialUrl('linkedin', 'data:text/html,<h1>phish</h1>')).toBe(false);
    expect(isSafeSocialUrl('linkedin', 'https://linkedin.com.evil.org/in/user')).toBe(false);
    expect(isSafeSocialUrl('instagram', 'https://evil-instagram.com/user')).toBe(false);
    expect(isSafeSocialUrl('facebook', 'https://x.com/asppibra')).toBe(false);

    // Rejeita credenciais embutidas, portas explícitas, caracteres bidi e valores vazios/null
    expect(isSafeSocialUrl('twitter', 'https://user:pass@x.com/asppibra')).toBe(false);
    expect(isSafeSocialUrl('twitter', 'https://x.com:8443/asppibra')).toBe(false);
    expect(isSafeSocialUrl('twitter', 'https://x.com:443/asppibra')).toBe(false);
    expect(isSafeSocialUrl('twitter', 'https://x.com/\u202Easppibra')).toBe(false);
    expect(isSafeSocialUrl('twitter', '')).toBe(false);
    expect(isSafeSocialUrl('twitter', null)).toBe(false);
  });

  it('validatePostMediaFile deve aceitar WebP e MP4 válidos e bloquear SVG, HTML, arquivos vazios e acima dos limites', () => {
    expect(
      validatePostMediaFile({ name: 'foto.webp', type: 'image/webp', size: 512 * 1024 })
    ).toEqual({ valid: true, mediaType: 'image' });

    expect(
      validatePostMediaFile({ name: 'clipe.mp4', type: 'video/mp4', size: 5 * 1024 * 1024 })
    ).toEqual({ valid: true, mediaType: 'video' });

    // Bloqueia vetores de XSS em mídia (image/svg+xml e text/html)
    const svgResult = validatePostMediaFile({
      name: 'xss.svg',
      type: 'image/svg+xml',
      size: 1024,
    });
    expect(svgResult.valid).toBe(false);

    const htmlResult = validatePostMediaFile({
      name: 'payload.html',
      type: 'text/html',
      size: 1024,
    });
    expect(htmlResult.valid).toBe(false);

    // Bloqueia arquivo vazio e acima de 25 MB (imagem) / 100 MB (vídeo)
    expect(validatePostMediaFile({ name: 'vazio.png', type: 'image/png', size: 0 }).valid).toBe(
      false
    );
    expect(
      validatePostMediaFile({
        name: 'gigante.png',
        type: 'image/png',
        size: MAX_IMAGE_BYTES + 1,
      }).valid
    ).toBe(false);
    expect(
      validatePostMediaFile({
        name: 'longo.mp4',
        type: 'video/mp4',
        size: MAX_VIDEO_BYTES + 1,
      }).valid
    ).toBe(false);
  });

  it('isSafePostMediaUrl deve permitir apenas blob: e https: sem credenciais', () => {
    expect(isSafePostMediaUrl('blob:http://localhost:8080/550e8400-e29b-41d4-a716-446655440000')).toBe(
      true
    );
    expect(isSafePostMediaUrl('https://cdn.asppibra.org.br/media/banner.webp')).toBe(true);

    expect(isSafePostMediaUrl('javascript:alert(1)')).toBe(false);
    expect(isSafePostMediaUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe(false);
    expect(isSafePostMediaUrl('http://cdn.asppibra.org.br/media/banner.webp')).toBe(false);
    expect(isSafePostMediaUrl('file:///etc/passwd')).toBe(false);
    expect(isSafePostMediaUrl('https://user:secret@cdn.asppibra.org.br/a.webp')).toBe(false);
    expect(isSafePostMediaUrl('')).toBe(false);
    expect(isSafePostMediaUrl(null)).toBe(false);
  });

  it('serializeFeedPostsForStorage + parseStoredFeedPosts devem garantir zero PII, descartar blob: e ignorar posts sem texto', () => {
    const samplePosts: UserPostItem[] = [
      {
        id: 'post-valid-1',
        author: {
          name: 'Maria Santos Sensível',
          avatarUrl: 'https://private.cdn/maria-avatar.webp',
        },
        createdAt: 'Agora',
        createdAtMs: 1735689600000,
        message: 'Atualização importante do nó local.',
        mediaItems: [
          {
            id: 'm-1',
            url: 'blob:http://localhost:8080/ephemeral-media',
            type: 'image',
            name: 'captura.webp',
          },
        ],
        likes: 3,
        liked: true,
        comments: [
          {
            id: 'comment-1',
            author: {
              name: 'Maria Santos Sensível',
              avatarUrl: 'https://private.cdn/maria-avatar.webp',
            },
            createdAt: 'Agora',
            message: 'Comentário registrado localmente.',
          },
        ],
      },
      {
        id: 'post-media-only-ephemeral',
        author: {
          name: 'Maria Santos Sensível',
          avatarUrl: 'https://private.cdn/maria-avatar.webp',
        },
        createdAt: 'Agora',
        createdAtMs: 1735689500000,
        message: '   ',
        mediaItems: [
          {
            id: 'm-2',
            url: 'blob:http://localhost:8080/only-image',
            type: 'image',
            name: 'foto.webp',
          },
        ],
        likes: 0,
        liked: false,
        comments: [],
      },
    ];

    const serialized = serializeFeedPostsForStorage(samplePosts);

    // Zero PII e zero blob: no JSON persistido em localStorage
    expect(serialized).not.toContain('Maria Santos Sensível');
    expect(serialized).not.toContain('maria-avatar.webp');
    expect(serialized).not.toContain('author');
    expect(serialized).not.toContain('blob:');
    expect(serialized).not.toContain('post-media-only-ephemeral');

    const reparsed = parseStoredFeedPosts(serialized);
    expect(reparsed.status).toBe('valid');
    expect(reparsed.posts).toHaveLength(1);
    expect(reparsed.posts[0].id).toBe('post-valid-1');
    expect(reparsed.posts[0].message).toBe('Atualização importante do nó local.');
    expect(reparsed.posts[0].likes).toBe(3);
    expect(reparsed.posts[0].liked).toBe(true);
    expect(reparsed.posts[0].author).toEqual({ name: '', avatarUrl: '' });
    expect(reparsed.posts[0].comments).toHaveLength(1);
    expect(reparsed.posts[0].comments[0].message).toBe('Comentário registrado localmente.');
    expect(reparsed.posts[0].comments[0].author).toEqual({ name: '', avatarUrl: '' });
  });

  it('parseStoredFeedPosts e sanitizeFeedText devem rejeitar corrupção/excesso, aplicar tetos de 50 itens, zerar likes negativos e limpar controle/bidi', () => {
    expect(parseStoredFeedPosts(null)).toEqual({ status: 'missing', posts: [] });
    expect(parseStoredFeedPosts('{json-quebrado')).toEqual({ status: 'invalid', posts: [] });
    expect(parseStoredFeedPosts('{"not":"an-array"}')).toEqual({ status: 'invalid', posts: [] });

    const oversizedRaw = `[${'"x",'.repeat(MAX_FEED_STORAGE_BYTES)}]`;
    expect(parseStoredFeedPosts(oversizedRaw).status).toBe('invalid');

    // Sanitização de controle ASCII, bidi e limites de comprimento
    expect(sanitizeFeedText('  Nota\u0000 com\u202E linha\nnova  ', MAX_POST_LENGTH, true)).toBe(
      'Nota com linha\nnova'
    );
    expect(sanitizeFeedText('Comentário\ncom\tcontrole\u2066', MAX_COMMENT_LENGTH, false)).toBe(
      'Comentáriocomcontrole'
    );
    expect(sanitizeFeedText('a'.repeat(400), MAX_POST_LENGTH, false).length).toBe(MAX_POST_LENGTH);

    // Tetos de MAX_FEED_POSTS (50), MAX_COMMENTS_PER_POST (50), clamp de likes negativos e ignora author injetado
    const manyComments = Array.from({ length: 65 }, (_, idx) => ({
      id: `c-${idx}`,
      author: { name: 'Injetado Malicioso', avatarUrl: 'https://evil.test/a.png' },
      createdAt: 'Agora',
      message: `Comentário ${idx}`,
    }));
    const manyPosts = Array.from({ length: 60 }, (_, idx) => ({
      id: `p-${idx}`,
      author: { name: 'Injetado Malicioso', avatarUrl: 'https://evil.test/a.png' },
      createdAt: 'Agora',
      createdAtMs: 1735689600000,
      message: `Nota ${idx}`,
      likes: -42,
      liked: false,
      comments: idx === 0 ? manyComments : [],
    }));

    const parsedMany = parseStoredFeedPosts(JSON.stringify(manyPosts));
    expect(parsedMany.status).toBe('valid');
    expect(parsedMany.posts).toHaveLength(MAX_FEED_POSTS);
    expect(parsedMany.posts[0].likes).toBe(0);
    expect(parsedMany.posts[0].author).toEqual({ name: '', avatarUrl: '' });
    expect(parsedMany.posts[0].comments).toHaveLength(MAX_COMMENTS_PER_POST);
    expect(parsedMany.posts[0].comments[0].author).toEqual({ name: '', avatarUrl: '' });
  });
});
