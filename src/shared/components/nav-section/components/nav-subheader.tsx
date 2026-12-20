import type React from 'react';
import type { ListSubheaderProps } from '@mui/material/ListSubheader';

import { varAlpha, mergeClasses } from 'minimal-shared/utils';

import { styled } from '@mui/material/styles';
import ListSubheader from '@mui/material/ListSubheader';

import { navSectionClasses } from '../styles';
import { Iconify, iconifyClasses } from '../../iconify';

// ----------------------------------------------------------------------

export type NavSubheaderProps = ListSubheaderProps & { open?: boolean };

export const NavSubheader = styled(
  ({ open, children, className, onClick, onKeyDown, ...other }: NavSubheaderProps) => {
    const handleKeyDown = (event: React.KeyboardEvent<HTMLLIElement>) => {
      onKeyDown?.(event);
      if (event.defaultPrevented) {
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        (onClick as unknown as ((e: React.SyntheticEvent) => void) | undefined)?.(event);
      }
    };

    return (
      <ListSubheader
        disableSticky
        component="div"
        role="button"
        tabIndex={0}
        aria-expanded={Boolean(open)}
        data-open={open ? 'true' : 'false'}
        onClick={onClick}
        onKeyDown={handleKeyDown}
        className={mergeClasses([
          navSectionClasses.subheader,
          open ? 'is-open' : undefined,
          className,
        ])}
        {...other}
      >
        <span>{children}</span>
        <Iconify width={14} icon="eva:arrow-ios-downward-fill" />
      </ListSubheader>
    );
  },
  {
    shouldForwardProp: (prop) => prop !== 'open',
  }
)<NavSubheaderProps>(({ theme, open }) => ({
  ...theme.typography.overline,
  fontFamily: theme.typography.fontFamily,
  fontSize: '0.6875rem',
  fontWeight: 700,
  letterSpacing: '0.09em',
  cursor: 'pointer',
  alignItems: 'center',
  justifyContent: 'space-between',
  position: 'relative',
  display: 'flex',
  width: '100%',
  color: open ? 'var(--nav-subheader-hover-color)' : 'var(--nav-subheader-color)',
  padding: theme.spacing(1.5, 1, 0.75, 1.25),
  marginTop: theme.spacing(1),
  borderRadius: Number(theme.shape.borderRadius) * 0.75,
  borderTop: `1px solid ${varAlpha(theme.vars.palette.grey['500Channel'], 0.14)}`,
  transition: theme.transitions.create(['color', 'background-color'], {
    duration: theme.transitions.duration.shorter,
  }),
  [`& .${iconifyClasses.root}`]: {
    flexShrink: 0,
    opacity: open ? 0.65 : 0.45,
    transform: open ? 'rotate(0deg)' : 'rotate(-90deg)',
    transition: theme.transitions.create(['transform', 'opacity'], {
      duration: theme.transitions.duration.shorter,
    }),
  },
  '&:hover': {
    color: 'var(--nav-subheader-hover-color)',
    backgroundColor: varAlpha(theme.vars.palette.grey['500Channel'], 0.06),
    [`& .${iconifyClasses.root}`]: {
      opacity: 0.9,
    },
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.vars.palette.primary.main}`,
    outlineOffset: 1,
  },
  ...theme.applyStyles('dark', {
    borderTop: `1px solid ${varAlpha(theme.vars.palette.common.whiteChannel, 0.08)}`,
    '&:hover': {
      color: theme.vars.palette.common.white,
      backgroundColor: varAlpha(theme.vars.palette.common.whiteChannel, 0.04),
      [`& .${iconifyClasses.root}`]: {
        opacity: 0.9,
      },
    },
  }),
}));
