import type { Shadows } from '@mui/material/styles';
import type { SchemesRecord } from '../types';

import { grey, common } from './palette';
import { nativeVarAlpha } from '../native/native-theme-utils';

// ----------------------------------------------------------------------
// 25 níveis geométricos de elevação (0..24) 100% nativos (sem instanciar createTheme)
// ----------------------------------------------------------------------

type ElevationOffsets = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

const ELEVATION_VECTORS: readonly ElevationOffsets[] = [
  [0, 2, 1, -1, 0, 1, 1, 0, 0, 1, 3, 0],
  [0, 3, 1, -2, 0, 2, 2, 0, 0, 1, 5, 0],
  [0, 3, 3, -2, 0, 3, 4, 0, 0, 1, 8, 0],
  [0, 2, 4, -1, 0, 4, 5, 0, 0, 1, 10, 0],
  [0, 3, 5, -1, 0, 5, 8, 0, 0, 1, 14, 0],
  [0, 3, 5, -1, 0, 6, 10, 0, 0, 1, 18, 0],
  [0, 4, 5, -2, 0, 7, 10, 1, 0, 2, 16, 1],
  [0, 5, 5, -3, 0, 8, 10, 1, 0, 3, 14, 2],
  [0, 5, 6, -3, 0, 9, 12, 1, 0, 3, 16, 2],
  [0, 6, 6, -3, 0, 10, 14, 1, 0, 4, 18, 3],
  [0, 6, 7, -4, 0, 11, 15, 1, 0, 4, 20, 3],
  [0, 7, 8, -4, 0, 12, 17, 2, 0, 5, 22, 4],
  [0, 7, 8, -4, 0, 13, 19, 2, 0, 5, 24, 4],
  [0, 7, 9, -4, 0, 14, 21, 2, 0, 5, 26, 4],
  [0, 8, 9, -5, 0, 15, 22, 2, 0, 6, 28, 5],
  [0, 8, 10, -5, 0, 16, 24, 2, 0, 6, 30, 5],
  [0, 8, 11, -5, 0, 17, 26, 2, 0, 6, 32, 5],
  [0, 9, 11, -5, 0, 18, 28, 2, 0, 7, 34, 6],
  [0, 9, 12, -6, 0, 19, 29, 2, 0, 7, 36, 6],
  [0, 10, 13, -6, 0, 20, 31, 3, 0, 8, 38, 7],
  [0, 10, 13, -6, 0, 21, 33, 3, 0, 8, 40, 7],
  [0, 10, 14, -6, 0, 22, 35, 3, 0, 8, 42, 7],
  [0, 11, 14, -7, 0, 23, 36, 3, 0, 9, 44, 8],
  [0, 11, 15, -7, 0, 24, 38, 3, 0, 9, 46, 8],
];

function buildElevationShadow(px: ElevationOffsets, colorChannel: string): string {
  const umbra = nativeVarAlpha(colorChannel, 0.2);
  const penumbra = nativeVarAlpha(colorChannel, 0.14);
  const ambient = nativeVarAlpha(colorChannel, 0.12);

  return [
    `${px[0]}px ${px[1]}px ${px[2]}px ${px[3]}px ${umbra}`,
    `${px[4]}px ${px[5]}px ${px[6]}px ${px[7]}px ${penumbra}`,
    `${px[8]}px ${px[9]}px ${px[10]}px ${px[11]}px ${ambient}`,
  ].join(',');
}

function createShadows(colorChannel: string): Shadows {
  return [
    'none',
    ...ELEVATION_VECTORS.map((vector) => buildElevationShadow(vector, colorChannel)),
  ] as Shadows;
}

export const shadows: SchemesRecord<Shadows> = {
  light: createShadows(grey['500Channel']),
  dark: createShadows(common.blackChannel),
};
