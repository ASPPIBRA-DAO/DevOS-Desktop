import type { NavGroupProps, NavSectionProps } from '../types';

import { varAlpha, mergeClasses } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';

import { NavList } from './nav-list';
import { Nav, NavUl, NavLi } from '../components';
import { navSectionClasses, navSectionCssVars } from '../styles';

// ----------------------------------------------------------------------

export function NavSectionMini({
  sx,
  data,
  render,
  className,
  slotProps,
  checkPermissions,
  enabledRootRedirect,
  cssVars: overridesVars,
  ...other
}: NavSectionProps) {
  const theme = useTheme();

  const cssVars = { ...navSectionCssVars.mini(theme), ...overridesVars };

  return (
    <Nav
      className={mergeClasses([navSectionClasses.mini, className])}
      sx={[{ ...cssVars }, ...(Array.isArray(sx) ? sx : [sx])]}
      {...other}
    >
      <NavUl sx={{ flex: '1 1 auto', gap: 'var(--nav-item-gap)' }}>
        {data.map((group, index) => (
          <Group
            key={group.subheader ?? group.items[0].title}
            render={render}
            cssVars={cssVars}
            items={group.items}
            slotProps={slotProps}
            checkPermissions={checkPermissions}
            enabledRootRedirect={enabledRootRedirect}
            showDivider={index > 0}
          />
        ))}
      </NavUl>
    </Nav>
  );
}

// ----------------------------------------------------------------------

function Group({
  items,
  render,
  cssVars,
  slotProps,
  checkPermissions,
  enabledRootRedirect,
  showDivider,
}: NavGroupProps & { showDivider?: boolean }) {
  const allowedItems = items.filter((item) => {
    if (item.allowedRoles && checkPermissions && checkPermissions(item.allowedRoles)) {
      return false; // Hidden
    }
    return true; // Allowed
  });

  if (allowedItems.length === 0) {
    return null;
  }

  return (
    <NavLi>
      {showDivider && (
        <Box
          sx={(theme) => ({
            width: 24,
            height: '1px',
            mx: 'auto',
            my: 0.75,
            bgcolor: varAlpha(theme.vars.palette.grey['500Channel'], 0.24),
            ...theme.applyStyles('dark', {
              bgcolor: varAlpha(theme.vars.palette.common.whiteChannel, 0.1),
            }),
          })}
        />
      )}
      <NavUl sx={{ gap: 'var(--nav-item-gap)' }}>
        {allowedItems.map((list) => (
          <NavList
            key={list.title}
            depth={1}
            data={list}
            render={render}
            cssVars={cssVars}
            slotProps={slotProps}
            checkPermissions={checkPermissions}
            enabledRootRedirect={enabledRootRedirect}
          />
        ))}
      </NavUl>
    </NavLi>
  );
}
