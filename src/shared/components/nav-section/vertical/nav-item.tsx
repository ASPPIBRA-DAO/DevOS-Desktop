import type { CSSObject } from '@mui/material/styles';
import type { NavItemProps } from '../types';

import { varAlpha, mergeClasses } from 'minimal-shared/utils';

import Tooltip from '@mui/material/Tooltip';
import { styled } from '@mui/material/styles';
import ButtonBase from '@mui/material/ButtonBase';

import { Iconify } from '../../iconify';
import { createNavItem } from '../utils';
import { navItemStyles, navSectionClasses } from '../styles';

// ----------------------------------------------------------------------

export function NavItem({
  path,
  icon,
  info,
  title,
  caption,
  /********/
  open,
  active,
  disabled,
  /********/
  depth,
  render,
  hasChild,
  slotProps,
  className,
  externalLink,
  enabledRootRedirect,
  ...other
}: NavItemProps) {
  const navItem = createNavItem({
    path,
    icon,
    info,
    depth,
    render,
    hasChild,
    externalLink,
    enabledRootRedirect,
  });

  const ownerState: StyledState = {
    open,
    active,
    disabled,
    variant: navItem.rootItem ? 'rootItem' : 'subItem',
  };

  return (
    <ItemRoot
      aria-label={title}
      {...ownerState}
      {...navItem.baseProps}
      className={mergeClasses([navSectionClasses.item.root, className], {
        [navSectionClasses.state.open]: open,
        [navSectionClasses.state.active]: active,
        [navSectionClasses.state.disabled]: disabled,
      })}
      sx={slotProps?.sx}
      {...other}
    >
      {icon && (
        <ItemIcon {...ownerState} className={navSectionClasses.item.icon} sx={slotProps?.icon}>
          {navItem.renderIcon}
        </ItemIcon>
      )}

      {title && (
        <ItemTexts {...ownerState} className={navSectionClasses.item.texts} sx={slotProps?.texts}>
          <ItemTitle {...ownerState} className={navSectionClasses.item.title} sx={slotProps?.title}>
            {title}
          </ItemTitle>

          {caption && (
            <Tooltip title={caption} placement="top-start">
              <ItemCaptionText
                {...ownerState}
                className={navSectionClasses.item.caption}
                sx={slotProps?.caption}
              >
                {caption}
              </ItemCaptionText>
            </Tooltip>
          )}
        </ItemTexts>
      )}

      {info && (
        <ItemInfo {...ownerState} className={navSectionClasses.item.info} sx={slotProps?.info}>
          {navItem.renderInfo}
        </ItemInfo>
      )}

      {hasChild && (
        <ItemArrow
          {...ownerState}
          icon={open ? 'eva:arrow-ios-downward-fill' : 'eva:arrow-ios-forward-fill'}
          className={navSectionClasses.item.arrow}
          sx={slotProps?.arrow}
        />
      )}
    </ItemRoot>
  );
}

// ----------------------------------------------------------------------

type StyledState = Pick<NavItemProps, 'open' | 'active' | 'disabled'> & {
  variant: 'rootItem' | 'subItem';
};

const shouldForwardProp = (prop: string) =>
  !['open', 'active', 'disabled', 'variant', 'sx'].includes(prop);

/**
 * @slot root
 */
const ItemRoot = styled(ButtonBase, { shouldForwardProp })<StyledState>(({
  active,
  open,
  theme,
}) => {
  const bulletSvg = `"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' fill='none' viewBox='0 0 14 14'%3E%3Cpath d='M1 1v4a8 8 0 0 0 8 8h4' stroke='%23efefef' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E"`;

  const bulletStyles: CSSObject = {
    left: 0,
    content: '""',
    position: 'absolute',
    width: 'var(--nav-bullet-size)',
    height: 'var(--nav-bullet-size)',
    backgroundColor: 'var(--nav-bullet-light-color)',
    mask: `url(${bulletSvg}) no-repeat 50% 50%/100% auto`,
    WebkitMask: `url(${bulletSvg}) no-repeat 50% 50%/100% auto`,
    transform:
      theme.direction === 'rtl'
        ? 'translate(calc(var(--nav-bullet-size) * 1), calc(var(--nav-bullet-size) * -0.4)) scaleX(-1)'
        : 'translate(calc(var(--nav-bullet-size) * -1), calc(var(--nav-bullet-size) * -0.4))',
    ...theme.applyStyles('dark', {
      backgroundColor: 'var(--nav-bullet-dark-color)',
    }),
  };

  const rootItemStyles: CSSObject = {
    minHeight: 'var(--nav-item-root-height)',
    border: '1px solid transparent',
    transition: theme.transitions.create(
      ['background-color', 'box-shadow', 'transform', 'border-color', 'background'],
      { duration: theme.transitions.duration.shorter }
    ),
    '&:hover': {
      transform: 'translateY(-1px) translateX(2px)',
      background: `linear-gradient(180deg, ${varAlpha(theme.vars.palette.common.whiteChannel, 0.95)} 0%, ${varAlpha(theme.vars.palette.background.subtleChannel, 0.85)} 100%)`,
      borderColor: theme.vars.borders.subtle,
      boxShadow: `0 4px 14px -2px ${varAlpha(theme.vars.palette.grey['900Channel'], 0.08)}, inset 0 1px 0 ${theme.vars.palette.common.white}`,
      ...theme.applyStyles('dark', {
        background: `linear-gradient(180deg, ${varAlpha(theme.vars.palette.grey['700Channel'], 0.72)} 0%, ${varAlpha(theme.vars.palette.grey['800Channel'], 0.84)} 100%)`,
        borderColor: theme.vars.borders.subtle,
        boxShadow: `0 4px 16px -2px ${varAlpha(theme.vars.palette.common.blackChannel, 0.5)}, inset 0 1px 0 ${theme.vars.borders.lightHighlight}`,
      }),
    },
    ...(open && {
      color: 'var(--nav-item-root-open-color)',
      backgroundColor: 'var(--nav-item-root-open-bg)',
    }),
    ...(active && {
      color: 'var(--nav-item-root-active-color)',
      background: `linear-gradient(135deg, ${varAlpha(theme.vars.palette.common.whiteChannel, 0.94)} 0%, ${varAlpha(theme.vars.palette.primary.lighterChannel, 0.72)} 100%)`,
      borderColor: theme.vars.borders.institutionalStrong,
      borderLeft: `4px solid ${theme.vars.palette.primary.main}`,
      boxShadow: [
        `0 8px 22px -6px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.24)}`,
        `0 2px 6px -1px ${varAlpha(theme.vars.palette.grey['900Channel'], 0.07)}`,
        `inset 0 1.5px 0 ${theme.vars.palette.common.white}`,
        `inset 0 -1px 0 ${varAlpha(theme.vars.palette.primary.mainChannel, 0.16)}`,
      ].join(', '),
      '&:hover': {
        background: `linear-gradient(135deg, ${varAlpha(theme.vars.palette.common.whiteChannel, 0.98)} 0%, ${varAlpha(theme.vars.palette.primary.lighterChannel, 0.88)} 100%)`,
        transform: 'none',
      },
      ...theme.applyStyles('dark', {
        color: 'var(--nav-item-root-active-color-on-dark)',
        background: `linear-gradient(135deg, ${varAlpha(theme.vars.palette.primary.mainChannel, 0.16)} 0%, ${varAlpha(theme.vars.palette.grey['800Channel'], 0.82)} 100%)`,
        borderColor: theme.vars.borders.institutionalStrong,
        borderLeft: `4px solid ${theme.vars.palette.primary.light}`,
        boxShadow: `0 6px 22px -4px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.28)}, inset 0 1px 0 ${varAlpha(theme.vars.palette.primary.lightChannel, 0.22)}`,
      }),
    }),
  };

  const subItemStyles: CSSObject = {
    minHeight: 'var(--nav-item-sub-height)',
    '&::before': bulletStyles,
    ...(open && {
      color: 'var(--nav-item-sub-open-color)',
      backgroundColor: 'var(--nav-item-sub-open-bg)',
    }),
    ...(active && {
      color: 'var(--nav-item-sub-active-color)',
      backgroundColor: 'var(--nav-item-sub-active-bg)',
    }),
  };

  return {
    width: '100%',
    paddingTop: 'var(--nav-item-pt)',
    paddingLeft: 'var(--nav-item-pl)',
    paddingRight: 'var(--nav-item-pr)',
    paddingBottom: 'var(--nav-item-pb)',
    borderRadius: 'var(--nav-item-radius)',
    color: 'var(--nav-item-color)',
    variants: [
      { props: { variant: 'rootItem' }, style: rootItemStyles },
      { props: { variant: 'subItem' }, style: subItemStyles },
      { props: { disabled: true }, style: navItemStyles.disabled },
    ],
  };
});

/**
 * @slot icon
 */
const ItemIcon = styled('span', { shouldForwardProp })<StyledState>(({ theme, active }) => ({
  ...navItemStyles.icon,
  width: 32,
  height: 32,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 8,
  flexShrink: 0,
  marginRight: 10,
  transition: theme.transitions.create(['background-color', 'border-color', 'box-shadow', 'color', 'transform']),
  background: active
    ? theme.vars.gradients.carbonCapsule
    : `linear-gradient(180deg, ${theme.vars.palette.background.paper} 0%, ${theme.vars.palette.background.subtle} 100%)`,
  border: active
    ? `1px solid ${theme.vars.borders.institutionalStrong}`
    : `1px solid ${theme.vars.borders.subtle}`,
  boxShadow: active
    ? `0 0 0 2px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.14)}, 0 6px 14px -4px ${varAlpha(theme.vars.palette.grey['900Channel'], 0.4)}, inset 0 1px 0 ${varAlpha(theme.vars.palette.primary.lightChannel, 0.3)}`
    : `0 1px 3px ${varAlpha(theme.vars.palette.common.blackChannel, 0.05)}, inset 0 1px 0 ${theme.vars.palette.common.white}`,
  color: active ? theme.vars.palette.primary.light : 'inherit',
  ...theme.applyStyles('dark', {
    background: active
      ? theme.vars.gradients.carbonCapsule
      : `linear-gradient(180deg, ${varAlpha(theme.vars.palette.grey['700Channel'], 0.85)} 0%, ${varAlpha(theme.vars.palette.grey['800Channel'], 0.92)} 100%)`,
    border: active
      ? `1px solid ${theme.vars.borders.institutionalStrong}`
      : `1px solid ${theme.vars.borders.subtle}`,
    boxShadow: active
      ? `0 0 14px 0 ${varAlpha(theme.vars.palette.primary.mainChannel, 0.32)}, inset 0 1px 0 ${varAlpha(theme.vars.palette.primary.lightChannel, 0.28)}`
      : `0 1px 3px ${varAlpha(theme.vars.palette.common.blackChannel, 0.4)}, inset 0 1px 0 ${theme.vars.borders.lightHighlight}`,
    color: active ? theme.vars.palette.primary.light : 'inherit',
  }),
  '& > svg, & > span': {
    width: 20,
    height: 20,
  },
}));

/**
 * @slot texts
 */
const ItemTexts = styled('span', { shouldForwardProp })<StyledState>(() => ({
  ...navItemStyles.texts,
}));

/**
 * @slot title
 */
const ItemTitle = styled('span', { shouldForwardProp })<StyledState>(({ theme }) => ({
  ...navItemStyles.title(theme),
  ...theme.typography.body2,
  fontWeight: theme.typography.fontWeightMedium,
  variants: [
    { props: { active: true }, style: { fontWeight: 600 } },
  ],
}));

/**
 * @slot caption text
 */
const ItemCaptionText = styled('span', { shouldForwardProp })<StyledState>(({ theme }) => ({
  ...navItemStyles.captionText(theme),
  color: 'var(--nav-item-caption-color)',
}));

/**
 * @slot info
 */
const ItemInfo = styled('span', { shouldForwardProp })<StyledState>(({ theme }) => ({
  ...navItemStyles.info,
}));

/**
 * @slot arrow
 */
const ItemArrow = styled(Iconify, { shouldForwardProp })<StyledState>(({ theme }) => ({
  ...navItemStyles.arrow(theme),
}));
