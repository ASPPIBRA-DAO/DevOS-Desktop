import './postfeed-native.css';

import type { UserPostItem, UserPostMediaItem } from './types';

import React, { useId, useRef, useState, useEffect } from 'react';

import { toast } from 'src/shared/components/snackbar';

import { PostfeedIcon, POSTFEED_SURFACE_VARS } from './postfeed-diamond';

// ----------------------------------------------------------------------

type Props = {
  post: UserPostItem;
  currentUserName?: string;
  currentUserAvatar?: string;
  onToggleLike?: (postId: string) => void;
  onAddComment?: (postId: string, message: string) => void;
  onDelete?: (postId: string) => void;
};

function formatRelativeTime(createdAtMs: number | undefined, fallback: string): string {
  if (!createdAtMs || !Number.isFinite(createdAtMs)) {
    return fallback;
  }

  const minutes = Math.max(0, Math.round((Date.now() - createdAtMs) / 60000));
  if (minutes < 1) {
    return 'Agora';
  }

  const formatter = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
  if (minutes < 60) {
    return formatter.format(-minutes, 'minute');
  }
  if (minutes < 1440) {
    return formatter.format(-Math.round(minutes / 60), 'hour');
  }
  return formatter.format(-Math.round(minutes / 1440), 'day');
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback para ambientes restritos
  }

  const helper = document.createElement('textarea');
  helper.value = text;
  helper.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  document.body.append(helper);
  helper.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  helper.remove();
  return copied;
}

function PostfeedAvatar({
  src,
  alt,
  size = 'lg',
}: {
  src?: string;
  alt: string;
  size?: 'lg' | 'md' | 'sm';
}) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const sizeClass =
    size === 'md' ? ' pf-avatar--md' : size === 'sm' ? ' pf-avatar--sm' : '';

  return (
    <span className={`pf-avatar${sizeClass}`} aria-hidden="true">
      {src && !hasError ? (
        <img src={src} alt={alt} onError={() => setHasError(true)} />
      ) : (
        <PostfeedIcon name="user" />
      )}
    </span>
  );
}

export function ProfilePostItem({
  post,
  currentUserName = 'Você',
  currentUserAvatar,
  onToggleLike,
  onAddComment,
  onDelete,
}: Props) {
  const menuId = useId();
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const deleteItemRef = useRef<HTMLButtonElement>(null);
  const commentInputRef = useRef<HTMLInputElement>(null);

  const [localLikes, setLocalLikes] = useState(post.likes);
  const [localLiked, setLocalLiked] = useState(Boolean(post.liked));
  const [localComments, setLocalComments] = useState(post.comments);
  const [commentText, setCommentText] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const isControlledLikes = typeof onToggleLike === 'function';
  const isControlledComments = typeof onAddComment === 'function';

  const likeCount = isControlledLikes ? post.likes : localLikes;
  const isLiked = isControlledLikes ? Boolean(post.liked) : localLiked;
  const comments = isControlledComments ? post.comments : localComments;

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }

    deleteItemRef.current?.focus();

    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        menuContainerRef.current &&
        !menuContainerRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuTriggerRef.current?.focus();
      }
    };

    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleLikeClick = () => {
    if (onToggleLike) {
      onToggleLike(post.id);
      return;
    }

    setLocalLikes((prev) => Math.max(0, prev + (localLiked ? -1 : 1)));
    setLocalLiked((prev) => !prev);
  };

  const handleDeleteClick = () => {
    setMenuOpen(false);
    onDelete?.(post.id);
  };

  const handleShareClick = async () => {
    const shareText = post.message || 'Publicação na rede';
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Publicação na rede', text: shareText });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
    }

    const copied = await copyTextSafe(shareText);
    if (copied) {
      toast.success('Texto da publicação copiado.');
    } else {
      toast.warning('Compartilhamento não disponível neste navegador.');
    }
  };

  const handleCommentSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) {
      return;
    }

    if (onAddComment) {
      onAddComment(post.id, trimmed);
    } else {
      setLocalComments((prev) => [
        ...prev,
        {
          id: `c-${Date.now()}`,
          author: { name: currentUserName, avatarUrl: currentUserAvatar },
          createdAt: 'Agora',
          message: trimmed,
        },
      ]);
    }

    setCommentText('');
  };

  const resolvedMediaItems: UserPostMediaItem[] =
    post.mediaItems && post.mediaItems.length > 0
      ? post.mediaItems
      : post.media
        ? [{ id: `${post.id}-media`, url: post.media, type: 'image', name: 'Mídia da publicação' }]
        : [];

  const relativeTimeLabel = formatRelativeTime(post.createdAtMs, post.createdAt);
  const isoDateTime = post.createdAtMs ? new Date(post.createdAtMs).toISOString() : undefined;

  return (
    <article
      className="devos-native-card postfeed-card post-card"
      data-component="postfeed-item"
      data-zone="outer-shell"
      data-post-id={post.id}
      style={POSTFEED_SURFACE_VARS}
    >
      <div className="card__inlay" data-zone="inlay-frame">
        <div className="card__diamond" aria-hidden="true" />

        <header className="card__header carbon-slot" data-zone="header-slot">
          <div className="post__author">
            <PostfeedAvatar src={post.author.avatarUrl} alt={post.author.name} size="lg" />

            <div className="post__author-copy">
              <div className="post__name">{post.author.name}</div>
              <time className="post__time" dateTime={isoDateTime}>
                {relativeTimeLabel}
              </time>
            </div>
          </div>

          <div ref={menuContainerRef} className="pf-menu">
            <button
              ref={menuTriggerRef}
              className="pf-btn pf-btn--carbon pf-btn--icon"
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              aria-label="Opções da publicação"
              title="Opções"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <PostfeedIcon name="dots" />
            </button>

            {menuOpen && (
              <div id={menuId} className="pf-menu__panel" role="menu">
                <button
                  ref={deleteItemRef}
                  className="pf-menu__item"
                  type="button"
                  role="menuitem"
                  onClick={handleDeleteClick}
                >
                  Excluir publicação
                </button>
              </div>
            )}
          </div>
        </header>

        <hr className="card__divider" />

        <div className="card__body" data-zone="body-slot">
          {post.message && (
            <div className="post__text" data-zone="callout-slot">
              {post.message}
            </div>
          )}

          <div data-zone="field-slot">
            {resolvedMediaItems.length === 0 ? (
              <div className="media-empty">
                <div className="media-empty__icon" aria-hidden="true">
                  <PostfeedIcon name="image" />
                </div>
                <div className="media-empty__title">Área de mídia • 16:9</div>
              </div>
            ) : (
              <div
                className={`media-grid${
                  resolvedMediaItems.length > 1 ? ' media-grid--multiple' : ''
                }`}
              >
                {resolvedMediaItems.map((mediaItem) => (
                  <figure key={mediaItem.id} className="media-slot">
                    {mediaItem.type === 'video' ? (
                      <video
                        controls
                        preload="metadata"
                        src={mediaItem.url}
                        aria-label={`Vídeo anexado: ${mediaItem.name}`}
                      />
                    ) : (
                      <img
                        src={mediaItem.url}
                        alt={mediaItem.name || 'Imagem anexada à publicação'}
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                  </figure>
                ))}
              </div>
            )}
          </div>
        </div>

        <hr className="card__divider" />

        <footer className="card__footer carbon-slot post__footer" data-zone="footer-slot">
          <div className="post__actions">
            <button
              className={`pf-btn pf-btn--carbon pf-btn--like${isLiked ? ' is-liked' : ''}`}
              type="button"
              aria-pressed={isLiked}
              aria-label={`Curtir (${likeCount} curtidas)`}
              onClick={handleLikeClick}
            >
              <PostfeedIcon name="heart" />
              <span>{likeCount}</span>
            </button>

            <div className="post__actions-group">
              <button
                className="pf-btn pf-btn--carbon pf-btn--icon"
                type="button"
                aria-label="Ir para comentários"
                title="Comentar"
                onClick={() => commentInputRef.current?.focus()}
              >
                <PostfeedIcon name="chat" />
              </button>

              <button
                className="pf-btn pf-btn--carbon pf-btn--icon"
                type="button"
                aria-label="Compartilhar publicação"
                title="Compartilhar"
                onClick={handleShareClick}
              >
                <PostfeedIcon name="share" />
              </button>
            </div>
          </div>

          <div className="comments">
            {comments.length > 0 && (
              <ul className="comments__list" aria-live="polite" aria-label="Comentários">
                {comments.map((comment) => (
                  <li key={comment.id} className="comment">
                    <PostfeedAvatar
                      src={comment.author.avatarUrl}
                      alt={comment.author.name}
                      size="sm"
                    />
                    <div className="comment__bubble">
                      <div className="comment__header">
                        <span className="comment__author">{comment.author.name}</span>
                        {comment.createdAt && (
                          <span className="comment__time">{comment.createdAt}</span>
                        )}
                      </div>
                      <div>{comment.message}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form className="comments__form" onSubmit={handleCommentSubmit}>
              <PostfeedAvatar src={currentUserAvatar} alt={currentUserName} size="md" />
              <div className="comments__field">
                <input
                  ref={commentInputRef}
                  className="comments__input"
                  type="text"
                  maxLength={240}
                  placeholder="Escreva um comentário..."
                  aria-label="Escreva um comentário"
                  value={commentText}
                  onChange={(event) => setCommentText(event.target.value)}
                />
                <button
                  className="comments__submit"
                  type="submit"
                  aria-label="Enviar comentário"
                  title="Enviar"
                >
                  <PostfeedIcon name="send" />
                </button>
              </div>
            </form>
          </div>
        </footer>
      </div>
    </article>
  );
}
