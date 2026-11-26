import type { IconButtonProps } from '@mui/material/IconButton';

import { varAlpha } from 'minimal-shared/utils';

import Tooltip from '@mui/material/Tooltip';
import { useTheme } from '@mui/material/styles';
import IconButton from '@mui/material/IconButton';

import { Iconify } from 'src/components/iconify';
import { useSettingsContext } from 'src/components/settings';

// ----------------------------------------------------------------------

export type SettingsButtonProps = IconButtonProps;

export function SettingsButton({ sx, ...other }: SettingsButtonProps) {
  const theme = useTheme();
  const { state, onToggleColorScheme } = useSettingsContext();

  const currentMode = state.colorScheme === 'dark' ? 'dark' : 'light';
  const isDark = currentMode === 'dark';
  const label = isDark ? 'Ativar modo claro' : 'Ativar modo escuro';

  return (
    <Tooltip title={label}>
      <IconButton
        size="small"
        aria-label={label}
        data-testid="theme-mode-toggle"
        data-current-mode={currentMode}
        onClick={onToggleColorScheme}
        sx={[
          {
            color: theme.vars.palette.primary.dark,
            border: `1px solid ${theme.vars.borders.institutional}`,
            bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.1),
            ...theme.applyStyles('dark', {
              color: theme.vars.palette.primary.light,
            }),
            '&:hover': {
              bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.18),
              borderColor: theme.vars.palette.primary.main,
            },
          },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
        {...other}
      >
        <Iconify
          icon={isDark ? 'solar:palette-bold-duotone' : 'solar:cloudy-moon-bold-duotone'}
          width={18}
        />
      </IconButton>
    </Tooltip>
  );
}
