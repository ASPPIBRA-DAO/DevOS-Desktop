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
import { useAccountFacade } from '../account/use-account';
import {
  MAX_FEED_POSTS,
  MAX_POST_LENGTH,
  sanitizeFeedText,
  createFeedEntityId,
  loadLocalFeedPosts,
  MAX_COMMENT_LENGTH,
  saveLocalFeedPosts,
  MAX_COMMENTS_PER_POST,
} from './profile-feed-storage';

// ----------------------------------------------------------------------

type Props = {
  onNavigateTab?: (tab: string) => void;
};

function revokePostMediaUrls(post: UserPostItem): void {
  post.mediaItems?.forEach((item) => {
    if (item.url.startsWith('blob:')) {
      URL.revokeObjectURL(item.url);
    }
  });
}

export function ProfileHome({ onNavigateTab }: Props) {
  const postInputRef = useRef<HTMLTextAreaElement>(null);
  const { user, isVaultLocked, publicWalletAddress, publicWalletNetwork, publicWalletLabel } =
    useAccountFacade();

  const rawConfiguredName =
    user.personType === 'PJ'
      ? user.companyName?.trim()
      : `${user.firstName} ${user.lastName}`.trim();

  const displayName = rawConfiguredName || user.username?.trim() || 'Perfil Não Configurado';
  const currentAvatarUrl = user.photoURL || '';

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
      userNumber: user.userNumber?.trim() || undefined,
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
      user.userNumber,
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

  const [posts, setPosts] = useState<UserPostItem[]>([]);
  const [isFeedHydrated, setIsFeedHydrated] = useState(false);

  const postsRef = useRef<UserPostItem[]>(posts);
  postsRef.current = posts;

  // Isolamento do mural ao trancar o cofre e hidratação segura ao desbloquear
  useEffect(() => {
    if (isVaultLocked) {
      postsRef.current.forEach(revokePostMediaUrls);
      setPosts([]);
      setIsFeedHydrated(false);
      return;
    }

    const { posts: hydratedPosts, recoveredFromCorruption } = loadLocalFeedPosts();
    if (recoveredFromCorruption) {
      toast.warning(
        'Registros anteriores do mural local estavam corrompidos e foram redefinidos com segurança.'
      );
    }
    setPosts(hydratedPosts);
    setIsFeedHydrated(true);
  }, [isVaultLocked]);

  // Persistência zero-PII somente quando o cofre estiver desbloqueado e o mural já hidratado
  useEffect(() => {
    if (!isFeedHydrated || isVaultLocked) {
      return;
    }
    saveLocalFeedPosts(posts);
  }, [posts, isFeedHydrated, isVaultLocked]);

  // Revogação de URLs blob: efêmeras no unmount
  useEffect(
    () => () => {
      postsRef.current.forEach(revokePostMediaUrls);
    },
    []
  );

  const handleAddPost = (content: string, mediaItems?: UserPostMediaItem[]) => {
    if (isVaultLocked) return;

    const sanitizedMessage = sanitizeFeedText(content, MAX_POST_LENGTH, true);
    if (!sanitizedMessage && (!mediaItems || mediaItems.length === 0)) {
      return;
    }

    const newPost: UserPostItem = {
      id: createFeedEntityId(),
      author: {
        name: '',
        avatarUrl: '',
      },
      createdAt: 'Agora',
      createdAtMs: Date.now(),
      message: sanitizedMessage,
      mediaItems,
      likes: 0,
      liked: false,
      comments: [],
    };

    setPosts((prev) => {
      const next = [newPost, ...prev];
      if (next.length > MAX_FEED_POSTS) {
        next.slice(MAX_FEED_POSTS).forEach(revokePostMediaUrls);
        return next.slice(0, MAX_FEED_POSTS);
      }
      return next;
    });
  };

  const handleToggleLike = (postId: string) => {
    if (isVaultLocked) return;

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
    if (isVaultLocked) return;

    const sanitizedComment = sanitizeFeedText(commentMessage, MAX_COMMENT_LENGTH, false);
    if (!sanitizedComment) {
      return;
    }

    const targetPost = postsRef.current.find((item) => item.id === postId);
    if (targetPost && targetPost.comments.length >= MAX_COMMENTS_PER_POST) {
      toast.warning(`Limite de ${MAX_COMMENTS_PER_POST} comentários atingido nesta publicação.`);
      return;
    }

    const newComment: UserPostComment = {
      id: createFeedEntityId(),
      author: {
        name: '',
        avatarUrl: undefined,
      },
      createdAt: 'Agora',
      message: sanitizedComment,
    };

    setPosts((prev) =>
      prev.map((item) => {
        if (item.id !== postId || item.comments.length >= MAX_COMMENTS_PER_POST) {
          return item;
        }
        return { ...item, comments: [...item.comments, newComment] };
      })
    );
  };

  const handleDeletePost = (postId: string) => {
    if (isVaultLocked) return;

    setPosts((prev) => {
      const target = prev.find((item) => item.id === postId);
      if (target) {
        revokePostMediaUrls(target);
      }
      return prev.filter((item) => item.id !== postId);
    });
    toast.info('Publicação removida deste mural local.');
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

        <div className="devos-profile-main" aria-label="Mural local do titular">
          <ProfilePostInput
            onPost={handleAddPost}
            inputRef={postInputRef}
            disabled={isVaultLocked}
          />

          {isVaultLocked ? (
            <div className="devos-postfeed-empty" role="status">
              <div>
                O cofre criptográfico está bloqueado. Desbloqueie sua sessão para consultar e
                registrar notas no mural local.
              </div>
            </div>
          ) : posts.length > 0 ? (
            <div className="devos-postfeed" aria-live="polite">
              {posts.map((post) => (
                <ProfilePostItem
                  key={post.id}
                  disabled={isVaultLocked}
                  post={{
                    ...post,
                    author: {
                      name: displayName,
                      avatarUrl: currentAvatarUrl,
                    },
                    comments: post.comments.map((comment) => ({
                      ...comment,
                      author: {
                        name: displayName,
                        avatarUrl: currentAvatarUrl || undefined,
                      },
                    })),
                  }}
                  currentUserName={displayName}
                  currentUserAvatar={currentAvatarUrl || undefined}
                  onToggleLike={handleToggleLike}
                  onAddComment={handleAddComment}
                  onDelete={handleDeletePost}
                />
              ))}
            </div>
          ) : (
            <div className="devos-postfeed-empty">
              <div>Ainda não há notas registradas no seu mural local.</div>
              <button
                type="button"
                className="devos-postfeed-empty__cta"
                onClick={() => postInputRef.current?.focus()}
              >
                Escrever primeira nota
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
