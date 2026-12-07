import './postfeed-native.css';

import type {
  UserPostItem,
  UserPostComment,
  UserProfileAbout,
  UserPostMediaItem,
  UserProfileSocials,
} from './types';

import React, { useRef, useMemo, useState, useEffect } from 'react';

import { toast } from 'src/shared/components/snackbar';

import { ProfileAbout } from './profile-about';
import { ProfilePostItem } from './profile-post-item';
import { PostfeedFacetDefs } from './postfeed-diamond';
import { ProfilePostInput } from './profile-post-input';
import { ProfileSocialInfo } from './profile-social-info';
import { useAccountFacade, deriveDefaultUserNumber } from '../account/use-account';

// ----------------------------------------------------------------------

const FEED_STORAGE_KEY = 'devos:profile-postfeed:v1';
const WELCOME_POST_TEXT = 'Bem-vindo ao mural! Publique a primeira atualização da rede.';

type Props = {
  onNavigateTab?: (tab: string) => void;
};

function createPostId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  );
}

function normalizeStoredComment(raw: unknown): UserPostComment | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const record = raw as Record<string, unknown>;
  const message = typeof record.message === 'string' ? record.message : '';
  if (!message) {
    return null;
  }
  const authorObj =
    record.author && typeof record.author === 'object'
      ? (record.author as Record<string, unknown>)
      : {};

  return {
    id: typeof record.id === 'string' ? record.id : createPostId(),
    author: {
      name: typeof authorObj.name === 'string' ? authorObj.name : 'Você',
      avatarUrl: typeof authorObj.avatarUrl === 'string' ? authorObj.avatarUrl : undefined,
    },
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : 'Agora',
    message,
  };
}

function loadStoredFeedPosts(defaultAuthorName: string, defaultAvatarUrl: string): UserPostItem[] {
  try {
    const raw = localStorage.getItem(FEED_STORAGE_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((entry): entry is Record<string, unknown> =>
            Boolean(entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).id === 'string')
          )
          .map((entry) => {
            const rawMs = Number(entry.createdAtMs);
            const validMs =
              Number.isFinite(rawMs) && rawMs > 0 && rawMs <= 8640000000000000
                ? rawMs
                : Date.now();
            const authorObj =
              entry.author && typeof entry.author === 'object'
                ? (entry.author as Record<string, unknown>)
                : {};
            const rawComments = Array.isArray(entry.comments) ? entry.comments : [];

            return {
              id: String(entry.id),
              author: {
                name: typeof authorObj.name === 'string' ? authorObj.name : defaultAuthorName,
                avatarUrl:
                  typeof authorObj.avatarUrl === 'string' ? authorObj.avatarUrl : defaultAvatarUrl,
              },
              createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : 'Agora',
              createdAtMs: validMs,
              message: typeof entry.message === 'string' ? entry.message : '',
              likes: Math.max(0, Number(entry.likes) || 0),
              liked: Boolean(entry.liked),
              comments: rawComments
                .map(normalizeStoredComment)
                .filter((item): item is UserPostComment => item !== null),
            };
          });
      }
    }
  } catch {
    // Ignora falha de leitura do armazenamento local
  }

  return [
    {
      id: createPostId(),
      author: {
        name: defaultAuthorName,
        avatarUrl: defaultAvatarUrl,
      },
      createdAt: 'Agora',
      createdAtMs: Date.now(),
      message: WELCOME_POST_TEXT,
      likes: 0,
      liked: false,
      comments: [],
    },
  ];
}

function revokePostMediaUrls(post: UserPostItem): void {
  post.mediaItems?.forEach((item) => {
    if (item.url.startsWith('blob:')) {
      URL.revokeObjectURL(item.url);
    }
  });
}

export function ProfileHome({ onNavigateTab }: Props) {
  const postInputRef = useRef<HTMLTextAreaElement>(null);
  const { user, publicWalletAddress, publicWalletNetwork, publicWalletLabel } = useAccountFacade();

  const rawConfiguredName =
    user.personType === 'PJ'
      ? user.companyName?.trim()
      : `${user.firstName} ${user.lastName}`.trim();

  const displayName = rawConfiguredName || user.username?.trim() || 'Perfil Não Configurado';

  const hasConfiguredIdentity = Boolean(
    rawConfiguredName ||
      user.username?.trim() ||
      user.cpf?.trim() ||
      user.cnpj?.trim() ||
      user.email?.trim() ||
      user.userNumber?.trim()
  );

  const resolvedUserNumber =
    user.userNumber?.trim() || (hasConfiguredIdentity ? deriveDefaultUserNumber(user) : '');

  const aboutData: UserProfileAbout = useMemo(
    () => ({
      quote: user.about?.trim() || '',
      country: user.country?.trim() || '',
      city: user.city?.trim() || undefined,
      state: user.state?.trim() || undefined,
      email: user.email?.trim() || '',
      role: user.occupation?.trim() || '',
      company: user.company?.trim() || user.companyName?.trim() || undefined,
      website: user.website?.trim() || undefined,
      userNumber: resolvedUserNumber || undefined,
      walletAddress: publicWalletAddress || undefined,
      walletNetwork: publicWalletNetwork || undefined,
      walletLabel: publicWalletLabel || undefined,
    }),
    [
      user.about,
      user.country,
      user.city,
      user.state,
      user.email,
      user.occupation,
      user.company,
      user.companyName,
      user.website,
      resolvedUserNumber,
      publicWalletAddress,
      publicWalletNetwork,
      publicWalletLabel,
    ]
  );

  const socialsData: UserProfileSocials = useMemo(
    () => ({
      facebook: user.socialLinks?.facebook || undefined,
      instagram: user.socialLinks?.instagram || undefined,
      linkedin: user.socialLinks?.linkedin || undefined,
      twitter: user.socialLinks?.twitter || undefined,
    }),
    [user.socialLinks]
  );

  const [posts, setPosts] = useState<UserPostItem[]>(() =>
    loadStoredFeedPosts(displayName, user.photoURL || '')
  );

  const postsRef = useRef<UserPostItem[]>(posts);
  postsRef.current = posts;

  useEffect(() => {
    const serializable = posts.map(
      ({ id, author, createdAt, createdAtMs, message, likes, liked, comments }) => ({
        id,
        author,
        createdAt,
        createdAtMs,
        message,
        likes,
        liked,
        comments,
      })
    );

    try {
      localStorage.setItem(FEED_STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // Falha silenciosa em ambientes sem cota de localStorage
    }
  }, [posts]);

  useEffect(
    () => () => {
      postsRef.current.forEach(revokePostMediaUrls);
    },
    []
  );

  const handleAddPost = (content: string, mediaItems?: UserPostMediaItem[]) => {
    const newPost: UserPostItem = {
      id: createPostId(),
      author: {
        name: displayName,
        avatarUrl: user.photoURL || '',
      },
      createdAt: 'Agora',
      createdAtMs: Date.now(),
      message: content,
      mediaItems,
      likes: 0,
      liked: false,
      comments: [],
    };
    setPosts((prev) => [newPost, ...prev]);
  };

  const handleToggleLike = (postId: string) => {
    setPosts((prev) =>
      prev.map((item) => {
        if (item.id !== postId) {
          return item;
        }
        const nextLiked = !item.liked;
        return {
          ...item,
          liked: nextLiked,
          likes: Math.max(0, item.likes + (nextLiked ? 1 : -1)),
        };
      })
    );
  };

  const handleAddComment = (postId: string, commentMessage: string) => {
    const newComment: UserPostComment = {
      id: createPostId(),
      author: {
        name: 'Você',
        avatarUrl: user.photoURL || undefined,
      },
      createdAt: 'Agora',
      message: commentMessage,
    };

    setPosts((prev) =>
      prev.map((item) =>
        item.id === postId ? { ...item, comments: [...item.comments, newComment] } : item
      )
    );
  };

  const handleDeletePost = (postId: string) => {
    setPosts((prev) => {
      const target = prev.find((item) => item.id === postId);
      if (target) {
        revokePostMediaUrls(target);
      }
      return prev.filter((item) => item.id !== postId);
    });
    toast.info('Publicação removida deste mural.');
  };

  return (
    <>
      <PostfeedFacetDefs />

      <div className="devos-profile-grid">
        <aside className="devos-profile-sidebar" aria-label="Informações do perfil">
          <ProfileAbout
            about={aboutData}
            onConfigure={onNavigateTab ? () => onNavigateTab('identity') : undefined}
          />

          <ProfileSocialInfo
            socials={socialsData}
            onConfigure={onNavigateTab ? () => onNavigateTab('socials') : undefined}
          />
        </aside>

        <div className="devos-profile-main" aria-label="Comunicados e mural de publicações">
          <ProfilePostInput onPost={handleAddPost} inputRef={postInputRef} />

          {posts.length > 0 ? (
            <div className="devos-postfeed" aria-live="polite">
              {posts.map((post) => (
                <ProfilePostItem
                  key={post.id}
                  post={{
                    ...post,
                    author: {
                      name: post.author.name || displayName,
                      avatarUrl: post.author.avatarUrl || user.photoURL || '',
                    },
                  }}
                  currentUserName={displayName}
                  currentUserAvatar={user.photoURL || undefined}
                  onToggleLike={handleToggleLike}
                  onAddComment={handleAddComment}
                  onDelete={handleDeletePost}
                />
              ))}
            </div>
          ) : (
            <div className="devos-postfeed-empty">
              <div>Ainda não há publicações no mural. Escreva a primeira atualização acima.</div>
              <button
                type="button"
                className="devos-postfeed-empty__cta"
                onClick={() => postInputRef.current?.focus()}
              >
                Escrever primeira atualização
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
