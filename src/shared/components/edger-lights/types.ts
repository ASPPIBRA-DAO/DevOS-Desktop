import type { ReactNode, MouseEvent, ElementType, CSSProperties } from 'react';

// ----------------------------------------------------------------------

export type EdgerVariant = 'rose' | 'amber' | 'emerald' | 'sky' | 'purple' | 'slate';

export type EdgerCardEdge = 'lateral' | 'bottom';

export type EdgerColorToken = {
  bg: string;
  bgDark: string;
  glassBg?: string;
  glassBgDark?: string;
  border: string;
  borderDark: string;
  accent: string;
  accentHover: string;
  text: string;
  textDark: string;
  subtext: string;
  subtextDark: string;
  badgeBg: string;
  badgeBgDark: string;
  shadow: string;
};

export type EdgerSquircleBadgeProps = {
  icon: string | ReactNode;
  variant?: EdgerVariant;
  size?: number;
  pulse?: boolean;
  solid?: boolean;
  className?: string;
  style?: CSSProperties;
};

export type EdgerButtonProps = {
  children: ReactNode;
  variant?: EdgerVariant;
  size?: 'small' | 'medium' | 'large';
  icon?: string | ReactNode;
  iconPosition?: 'start' | 'end';
  component?: ElementType;
  href?: string;
  target?: string;
  rel?: string;
  type?: 'button' | 'submit' | 'reset';
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  disabled?: boolean;
  fullWidth?: boolean;
  className?: string;
  style?: CSSProperties;
};

export type EdgerInlineNotificationProps = {
  title: string;
  description: ReactNode;
  variant?: EdgerVariant;
  edgeStyle?: EdgerCardEdge;
  timestamp?: string;
  icon?: string | ReactNode;
  actionText?: string;
  actionHref?: string;
  actionComponent?: ElementType;
  onAction?: () => void;
  secondaryActionText?: string;
  secondaryActionHref?: string;
  secondaryActionComponent?: ElementType;
  onSecondaryAction?: () => void;
  onClose?: () => void;
  closeLabel?: string;
  unread?: boolean;
  pulse?: boolean;
  elevation3D?: boolean;
  className?: string;
  style?: CSSProperties;
};

export type EdgerCardProps = {
  title: string;
  description: ReactNode;
  variant?: EdgerVariant;
  edgeStyle?: EdgerCardEdge;
  timestamp?: string;
  icon?: string | ReactNode;
  actionText?: string;
  actionHref?: string;
  actionComponent?: ElementType;
  onAction?: () => void;
  secondaryActionText?: string;
  secondaryActionHref?: string;
  secondaryActionComponent?: ElementType;
  onSecondaryAction?: () => void;
  onClose?: () => void;
  closeLabel?: string;
  unread?: boolean;
  pulse?: boolean;
  glass?: boolean;
  elevation3D?: boolean;
  className?: string;
  style?: CSSProperties;
};
