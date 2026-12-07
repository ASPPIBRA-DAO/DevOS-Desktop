export type UserProfile = {
  id: string;
  name: string;
  role: string;
  coverUrl?: string;
  avatarUrl?: string;
};

export type UserProfileAbout = {
  quote?: string;
  country: string;
  city?: string;
  state?: string;
  email: string;
  role: string;
  company?: string;
  school?: string;
  website?: string;
  userNumber?: string;
  walletAddress?: string;
  walletNetwork?: string;
  walletLabel?: string;
};

export type UserProfileSocials = {
  facebook?: string;
  instagram?: string;
  linkedin?: string;
  twitter?: string;
};

export type UserPostMediaItem = {
  id: string;
  url: string;
  type: 'image' | 'video';
  name: string;
};

export type UserPostComment = {
  id: string;
  author: {
    name: string;
    avatarUrl?: string;
  };
  createdAt: string;
  message: string;
};

export type UserPostItem = {
  id: string;
  author: {
    name: string;
    avatarUrl?: string;
  };
  createdAt: string;
  createdAtMs?: number;
  message: string;
  media?: string;
  mediaItems?: UserPostMediaItem[];
  likes: number;
  liked?: boolean;
  comments: UserPostComment[];
};
