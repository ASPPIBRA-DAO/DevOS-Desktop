import type { Theme, CSSObject, MixinsOptions } from '@mui/material/styles';

import { bgBlur, bgCarbon } from './background';
import { nativeVarAlpha } from '../../native/native-theme-utils';

export type * from './background';

export type MixinsExtend = {
  hideScrollX: CSSObject;
  hideScrollY: CSSObject;
  scrollbarStyles: (theme: Theme) => CSSObject;
  bgBlur: typeof bgBlur;
  bgCarbon: typeof bgCarbon;
};

export const mixins: MixinsOptions = {
  hideScrollX: {
    msOverflowStyle: 'none',
    scrollbarWidth: 'none',
    overflowX: 'auto',
    '&::-webkit-scrollbar': { display: 'none' },
  },
  hideScrollY: {
    msOverflowStyle: 'none',
    scrollbarWidth: 'none',
    overflowY: 'auto',
    '&::-webkit-scrollbar': { display: 'none' },
  },
  scrollbarStyles: (theme: Theme): CSSObject => ({
    scrollbarWidth: 'thin',
    scrollbarColor: `${nativeVarAlpha(theme.vars.palette.text.disabledChannel, 0.4)} ${nativeVarAlpha(theme.vars.palette.text.disabledChannel, 0.08)}`,
  }),
  bgBlur,
  bgCarbon,
};
