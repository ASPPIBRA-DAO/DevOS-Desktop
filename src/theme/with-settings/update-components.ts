import type { Theme, CSSObject, Components } from '@mui/material/styles';
import type { SettingsState } from 'src/components/settings';

import { cardClasses } from '@mui/material/Card';

import { typographyCssVars } from '../core/typography';

// ----------------------------------------------------------------------

export function applySettingsToComponents(
  settingsState?: SettingsState,
  baseComponents?: Components<Theme>
): {
  components: Components<Theme>;
} {
  const baseCssBaseline = baseComponents?.MuiCssBaseline?.styleOverrides;
  const isHighContrast =
    settingsState?.contrast === 'high' || (settingsState?.contrast as string) === 'hight';

  const MuiCssBaseline: Components<Theme>['MuiCssBaseline'] = {
    styleOverrides: (theme) => {
      const resolvedBase: CSSObject =
        typeof baseCssBaseline === 'function'
          ? (baseCssBaseline(theme) as CSSObject)
          : ((baseCssBaseline as CSSObject | undefined) ?? {});

      return {
        ...resolvedBase,
        ':root': {
          ...typographyCssVars,
          ...((resolvedBase[':root'] as CSSObject | undefined) ?? {}),
        },
        '*:focus-visible': {
          outline: '2px solid var(--borders-focus)',
          outlineOffset: '2px',
          ...((resolvedBase['*:focus-visible'] as CSSObject | undefined) ?? {}),
        },
        html: {
          ...((resolvedBase.html as CSSObject | undefined) ?? {}),
          ...(settingsState?.fontSize && { fontSize: settingsState.fontSize }),
        },
        body: {
          ...((resolvedBase.body as CSSObject | undefined) ?? {}),
          [`& .${cardClasses.root}`]: {
            ...(isHighContrast && {
              '--card-shadow': theme.vars.customShadows.z1,
            }),
          },
        },
      };
    },
  };

  return {
    components: {
      MuiCssBaseline,
    },
  };
}

export const updateComponentsWithSettings = applySettingsToComponents;

