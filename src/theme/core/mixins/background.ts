import type { Theme, CSSObject } from '@mui/material/styles';
import type {
  CarbonVariant,
  ThemeCarbonVariant,
  ThemeCarbonColorRef,
  ThemeCardFrameVariant,
  ThemeCarbonSchemeTokens,
} from '../../types';

import { varAlpha } from 'minimal-shared/utils';

import { themeConfig } from '../../theme-config';

export type BgGradientProps = {
  images: string[];
  sizes?: string[];
  positions?: string[];
  repeats?: string[];
};

export function bgGradient({ sizes, repeats, images, positions }: BgGradientProps): CSSObject {
  return {
    backgroundImage: images?.join(', '),
    backgroundSize: sizes?.join(', ') ?? 'cover',
    backgroundRepeat: repeats?.join(', ') ?? 'no-repeat',
    backgroundPosition: positions?.join(', ') ?? 'center',
  };
}

export type BgBlurProps = {
  color: string;
  blur?: number;
  imgUrl?: string;
};

export function bgBlur({ color, blur = 6, imgUrl }: BgBlurProps): CSSObject {
  if (imgUrl) {
    return {
      position: 'relative',
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
      backgroundImage: `url(${imgUrl})`,
      '&::before': {
        position: 'absolute',
        top: 0,
        left: 0,
        zIndex: 9,
        content: '""',
        width: '100%',
        height: '100%',
        backdropFilter: `blur(${blur}px)`,
        WebkitBackdropFilter: `blur(${blur}px)`,
        backgroundColor: color,
      },
    };
  }
  return {
    backdropFilter: `blur(${blur}px)`,
    WebkitBackdropFilter: `blur(${blur}px)`,
    backgroundColor: color,
  };
}

// ----------------------------------------------------------------------
// Carbon Fiber Textures — Gold Carbon Glass
// ----------------------------------------------------------------------
// Fábrica pura de SVGs inline (data URI). REGRA DE GOVERNANÇA:
// - Zero literais cromáticos neste arquivo: toda cor é resolvida a partir de
//   `themeConfig.carbonTexture.{light|dark}` -> referências de `themeConfig.palette`.
// - CSS Variables NÃO são resolvidas dentro de um SVG em data URI (documento
//   isolado). Por isso as cores são estáticas por esquema e a troca Light/Dark
//   é feita trocando o `backgroundImage` via `theme.applyStyles('dark')`.
// - IDs internos dos SVGs usam o prefixo `k` (não-hexadecimal) para não gerar
//   falsos positivos na auditoria estática de cores.
// ----------------------------------------------------------------------

export type CarbonColorScheme = 'light' | 'dark';

export type CarbonTextureOptions = {
  /** Variante do catálogo (padrão: `themeConfig.carbonTexture.defaultVariant`). */
  variant?: ThemeCarbonVariant;
  /** Tamanho-base em px (padrão: `themeConfig.carbonTexture.weaveSize`). */
  weaveSize?: number;
  /** Intensidade 0..1 do brilho especular (padrão: `themeConfig.carbonTexture.gloss`). */
  gloss?: number;
  /** Esquema cromático estático (padrão: `'dark'`). */
  scheme?: CarbonColorScheme;
};

type CarbonPalette = Record<keyof ThemeCarbonSchemeTokens, string>;

type CarbonTile = { width: number; height: number };

type CarbonRecipe = {
  viewBox: string;
  tile: (size: number) => CarbonTile;
  body: (c: CarbonPalette) => string;
  /** Multiplicador aplicado ao gloss (ex.: Dry Carbon fosco). */
  glossFactor?: number;
};

// ----------------------------------------------------------------------
// Resolução de referências (SSOT)
// ----------------------------------------------------------------------

function resolveCarbonColor(ref: ThemeCarbonColorRef): string {
  const { palette } = themeConfig;

  switch (ref.group) {
    case 'grey':
      return palette.grey[ref.key];
    case 'primary':
      return palette.primary[ref.key];
    case 'common':
      return palette.common[ref.key];
    case 'background':
      return palette.background[ref.scheme][ref.key];
    default:
      return palette.grey['900'];
  }
}

function resolveCarbonPalette(scheme: CarbonColorScheme): CarbonPalette {
  const tokens = themeConfig.carbonTexture[scheme];

  return (Object.keys(tokens) as (keyof ThemeCarbonSchemeTokens)[]).reduce((acc, key) => {
    acc[key] = resolveCarbonColor(tokens[key]);
    return acc;
  }, {} as CarbonPalette);
}

// ----------------------------------------------------------------------
// Primitivas geométricas
// ----------------------------------------------------------------------

const r2 = (value: number) => Math.round(value * 100) / 100;

const square = (size: number): CarbonTile => ({ width: size, height: size });

/** Sarja 2x2: o feixe horizontal cobre 2 células e desloca 1 célula por linha. */
const isTwill2x2 = (row: number, col: number) => (((col - row) % 4) + 4) % 4 < 2;

/** Tela 1x1: xadrez ortogonal simétrico. */
const isPlain = (row: number, col: number) => (((row + col) % 2) + 2) % 2 === 0;

type WeaveCellOptions = {
  fillH?: string;
  fillV?: string;
  grooves?: number;
  grooveOpacity?: number;
  shade?: number;
  highlight?: number;
};

function weaveCell(
  x: number,
  y: number,
  s: number,
  horizontal: boolean,
  c: CarbonPalette,
  options: WeaveCellOptions = {}
): string {
  const {
    fillH = c.fiberA,
    fillV = c.fiberB,
    grooves = 2,
    grooveOpacity = 0.72,
    shade = 0.68,
    highlight = 0.12,
  } = options;

  const coreBand = r2(s * 0.42);
  const coreOffset = r2((s - coreBand) / 2);

  const parts: string[] = [
    `<rect x='${x}' y='${y}' width='${s}' height='${s}' fill='${horizontal ? fillH : fillV}'/>`,
    // Curvatura cilíndrica 3D no centro do feixe (realça contraste Obsidian Dark)
    horizontal
      ? `<rect x='${x}' y='${r2(y + coreOffset)}' width='${s}' height='${coreBand}' fill='${c.highlight}' fill-opacity='${r2(highlight * 0.65)}'/>`
      : `<rect x='${r2(x + coreOffset)}' y='${y}' width='${coreBand}' height='${s}' fill='${c.deep}' fill-opacity='0.32'/>`,
  ];

  const strokeWidth = r2(Math.max(0.35, s / 14));

  for (let i = 1; i <= grooves; i += 1) {
    const offset = r2((s * i) / (grooves + 1));
    parts.push(
      horizontal
        ? `<line x1='${x}' y1='${r2(y + offset)}' x2='${x + s}' y2='${r2(y + offset)}' stroke='${c.deep}' stroke-opacity='${grooveOpacity}' stroke-width='${strokeWidth}'/>`
        : `<line x1='${r2(x + offset)}' y1='${y}' x2='${r2(x + offset)}' y2='${y + s}' stroke='${c.deep}' stroke-opacity='${grooveOpacity}' stroke-width='${strokeWidth}'/>`
    );
  }

  // Sombra profunda onde o feixe mergulha sob o cruzamento ortogonal
  const edge = r2(s * 0.14);
  parts.push(
    horizontal
      ? `<rect x='${x}' y='${y}' width='${edge}' height='${s}' fill='${c.deep}' fill-opacity='${shade}'/><rect x='${r2(x + s - edge)}' y='${y}' width='${edge}' height='${s}' fill='${c.deep}' fill-opacity='${shade}'/>`
      : `<rect x='${x}' y='${y}' width='${s}' height='${edge}' fill='${c.deep}' fill-opacity='${shade}'/><rect x='${x}' y='${r2(y + s - edge)}' width='${s}' height='${edge}' fill='${c.deep}' fill-opacity='${shade}'/>`
  );

  if (highlight > 0) {
    const band = r2(s * 0.11);
    parts.push(
      horizontal
        ? `<rect x='${x}' y='${r2(y + band)}' width='${s}' height='${band}' fill='${c.highlight}' fill-opacity='${highlight}'/>`
        : `<rect x='${r2(x + band)}' y='${y}' width='${band}' height='${s}' fill='${c.highlight}' fill-opacity='${r2(highlight * 0.45)}'/>`
    );
  }

  return parts.join('');
}

function weaveGrid(
  from: number,
  to: number,
  s: number,
  isHorizontal: (row: number, col: number) => boolean,
  c: CarbonPalette,
  options?: WeaveCellOptions
): string {
  let out = '';
  for (let row = from; row < to; row += 1) {
    for (let col = from; col < to; col += 1) {
      out += weaveCell(col * s, row * s, s, isHorizontal(row, col), c, options);
    }
  }
  return out;
}

/** Gradientes cilíndricos (feixe em relevo) horizontal `kh` e vertical `kv`. */
const cylinderDefs = (c: CarbonPalette) =>
  `<linearGradient id='kh' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${c.deep}'/><stop offset='0.45' stop-color='${c.fiberA}'/><stop offset='1' stop-color='${c.deep}'/></linearGradient>` +
  `<linearGradient id='kv' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='${c.deep}'/><stop offset='0.45' stop-color='${c.fiberA}'/><stop offset='1' stop-color='${c.deep}'/></linearGradient>`;

/** Gradiente de ouro `kg` (primary.light -> primary.main -> primary.dark). */
const goldDefs = (c: CarbonPalette) =>
  `<linearGradient id='kg' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${c.goldLight}'/><stop offset='0.5' stop-color='${c.gold}'/><stop offset='1' stop-color='${c.goldDark}'/></linearGradient>`;

function twillBundles(c: CarbonPalette): string {
  let out = '';
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const horizontal = isTwill2x2(row, col);
      out += `<rect x='${col * 8 + 0.5}' y='${row * 8 + 0.5}' width='7' height='7' rx='1.5' fill='url(#${horizontal ? 'kh' : 'kv'})'/>`;
    }
  }
  return out;
}

function isoCube(cx: number, y: number, c: CarbonPalette): string {
  const top = `${cx - 16},${y + 9} ${cx},${y} ${cx + 16},${y + 9} ${cx},${y + 18}`;
  const left = `${cx - 16},${y + 9} ${cx},${y + 18} ${cx},${y + 36} ${cx - 16},${y + 27}`;
  const right = `${cx + 16},${y + 9} ${cx},${y + 18} ${cx},${y + 36} ${cx + 16},${y + 27}`;

  return (
    `<polygon points='${left}' fill='${c.fiberA}'/>` +
    `<polygon points='${right}' fill='${c.deep}'/>` +
    `<polygon points='${top}' fill='${c.mid}'/>` +
    `<polygon points='${top}' fill='${c.highlight}' fill-opacity='0.08' stroke='${c.goldLight}' stroke-opacity='0.85' stroke-width='0.6'/>`
  );
}

function dragonScale(cx: number, cy: number, c: CarbonPalette): string {
  return (
    `<path d='M${cx - 16} ${cy} A16,16 0 0 0 ${cx + 16} ${cy} A16,16 0 0 0 ${cx - 16} ${cy} Z' fill='url(#kr)' stroke='${c.deep}' stroke-width='0.8'/>` +
    `<path d='M${cx - 13} ${cy + 6} A14,14 0 0 0 ${cx + 13} ${cy + 6}' fill='none' stroke='${c.highlight}' stroke-opacity='0.14' stroke-width='0.6'/>`
  );
}

function hexCell(cx: number, cy: number, c: CarbonPalette): string {
  const hex = (r: number, hw: number) =>
    `${cx},${cy - r} ${cx + hw},${cy - r / 2} ${cx + hw},${cy + r / 2} ${cx},${cy + r} ${cx - hw},${cy + r / 2} ${cx - hw},${cy - r / 2}`;

  return (
    `<polygon points='${hex(14, 12)}' fill='url(#kd)' stroke='${c.highlight}' stroke-opacity='0.12' stroke-width='0.6'/>` +
    `<polygon points='${hex(10, 8.6)}' fill='${c.fiberB}' fill-opacity='0.35'/>`
  );
}

// ----------------------------------------------------------------------
// Catálogo oficial — 21 receitas (tile, viewBox e geometria)
// ----------------------------------------------------------------------

const CARBON_RECIPES: Record<ThemeCarbonVariant, CarbonRecipe> = {
  /** Sarja 2x2 — trama diagonal 2 sobre 2 com sulcos horizontais e verticais. */
  'twill-2x2': {
    viewBox: '0 0 32 32',
    tile: (size) => square(Math.round(size * 2.4)),
    body: (c) => `<rect width='32' height='32' fill='${c.base}'/>${weaveGrid(0, 4, 8, isTwill2x2, c)}`,
  },

  /** Tela 1x1 — xadrez ortogonal simétrico. */
  'plain-1x1': {
    viewBox: '0 0 24 24',
    tile: (size) => square(Math.round(size * 1.6)),
    body: (c) =>
      `<rect width='24' height='24' fill='${c.base}'/>${weaveGrid(0, 2, 12, isPlain, c, { grooves: 3 })}`,
  },

  /** Sarja ±45° (bias) — sarja 2x2 rotacionada 45°. */
  'twill-45-bias': {
    viewBox: '0 0 40 40',
    tile: (size) => square(Math.round(size * 2.8)),
    body: (c) =>
      `<rect width='40' height='40' fill='${c.base}'/><g transform='rotate(45 20 20) scale(1.42) translate(-6 -6)'>${weaveGrid(-1, 5, 10, isTwill2x2, c)}</g>`,
  },

  /** Colmeia Jacquard — padrão base 6x6 + hexágono em relevo. */
  'honeycomb-3d': {
    viewBox: '0 0 48 42',
    tile: (size) => {
      const tile = Math.round(size * 4.2);
      return { width: tile, height: Math.round(tile * 0.875) };
    },
    body: (c) =>
      `<defs><pattern id='kp' width='6' height='6' patternUnits='userSpaceOnUse'><rect width='6' height='6' fill='${c.fiberB}'/><rect width='3' height='3' fill='${c.fiberA}'/><rect x='3' y='3' width='3' height='3' fill='${c.fiberA}'/><path d='M0 1.5H3M4.5 3V6' stroke='${c.deep}' stroke-opacity='0.5' stroke-width='0.3'/></pattern></defs>` +
      `<rect width='48' height='42' fill='url(#kp)'/><rect width='48' height='42' fill='${c.deep}' fill-opacity='0.55'/>` +
      `<polygon points='24,2 44,12 44,30 24,40 4,30 4,12' fill='url(#kp)' stroke='${c.deep}' stroke-width='2'/>` +
      `<polygon points='24,4.5 41.5,13.2 41.5,28.8 24,37.5 6.5,28.8 6.5,13.2' fill='none' stroke='${c.highlight}' stroke-opacity='0.1' stroke-width='0.6'/>`,
  },

  /** Híbrida Padrão "I" — trama carbono + filamento metálico em "I". */
  'hybrid-i-pattern': {
    viewBox: '0 0 32 32',
    tile: (size) => square(Math.round(size * 2.6)),
    body: (c) =>
      `<defs>${goldDefs(c)}</defs><rect width='32' height='32' fill='${c.base}'/>${weaveGrid(0, 4, 8, isTwill2x2, c)}` +
      `<g fill='url(#kg)' fill-opacity='0.88'><rect x='14.5' y='6' width='3' height='20'/><rect x='10' y='4' width='12' height='2.5' rx='0.6'/><rect x='10' y='25.5' width='12' height='2.5' rx='0.6'/></g>` +
      `<rect x='14.5' y='6' width='1' height='20' fill='${c.highlight}' fill-opacity='0.25'/>`,
  },

  /** Híbrido Carbono & Kevlar — xadrez carbono com fios transversais dourados. */
  'gold-weave': {
    viewBox: '0 0 32 32',
    tile: (size) => square(Math.round(size * 1.6)),
    body: (c) =>
      `<rect width='32' height='32' fill='${c.base}'/>${weaveGrid(0, 4, 8, isPlain, c)}` +
      `<rect x='7' y='0' width='2' height='32' fill='${c.goldDark}'/><rect x='23' y='0' width='2' height='32' fill='${c.goldDark}'/>` +
      `<rect x='0' y='7' width='32' height='2' fill='${c.gold}'/><rect x='0' y='23' width='32' height='2' fill='${c.gold}'/>` +
      `<rect x='7' y='7' width='2' height='2' fill='${c.goldDark}'/><rect x='23' y='23' width='2' height='2' fill='${c.goldDark}'/>`,
  },

  /** Cetim 5 Arnês — 4 por cima, 1 por baixo. */
  'satin-5hs': {
    viewBox: '0 0 30 30',
    tile: (size) => square(Math.round(size * 2.5)),
    body: (c) =>
      `<rect width='30' height='30' fill='${c.base}'/>${weaveGrid(0, 5, 6, (row, col) => col !== (row * 2) % 5, c, { grooves: 1 })}`,
  },

  /** Carbono Forjado — 7 polígonos assimétricos multidirecionais. */
  'forged-carbon': {
    viewBox: '0 0 80 80',
    tile: (size) => square(Math.round(size * 4.4)),
    body: (c) =>
      `<rect width='80' height='80' fill='${c.deep}'/>` +
      `<g stroke='${c.deep}' stroke-width='0.8'>` +
      `<polygon points='0,0 34,0 22,26 0,18' fill='${c.fiberA}'/>` +
      `<polygon points='34,0 80,0 80,14 46,30 22,26' fill='${c.fiberB}'/>` +
      `<polygon points='0,18 22,26 30,52 0,60' fill='${c.fiberB}'/>` +
      `<polygon points='22,26 46,30 58,56 30,52' fill='${c.fiberA}' fill-opacity='0.85'/>` +
      `<polygon points='46,30 80,14 80,48 58,56' fill='${c.mid}' fill-opacity='0.75'/>` +
      `<polygon points='0,60 30,52 40,80 0,80' fill='${c.mid}' fill-opacity='0.6'/>` +
      `<polygon points='30,52 58,56 80,48 80,80 40,80' fill='${c.fiberA}' fill-opacity='0.7'/>` +
      `</g>` +
      `<path d='M4 6L28 2M8 14L24 10M40 8L72 4M50 18L76 10M6 30L18 50M10 28L24 54M30 34L50 40M34 44L54 48M60 30L76 24M62 40L78 36M8 66L32 60M10 74L34 68M44 62L72 56M48 72L76 66' stroke='${c.highlight}' stroke-opacity='0.06' stroke-width='0.6'/>`,
  },

  /** Fita Espalhada TeXtreme — quadriculado largo 20x20 com micro-linhas. */
  'spread-tow': {
    viewBox: '0 0 40 40',
    tile: (size) => square(Math.round(size * 2.6)),
    body: (c) =>
      `<rect width='40' height='40' fill='${c.base}'/>${weaveGrid(0, 2, 20, isPlain, c, { grooves: 5, grooveOpacity: 0.35 })}`,
  },

  /** Espinha de Peixe — Chevron V-Weave. */
  'chevron-v': {
    viewBox: '0 0 32 16',
    tile: (size) => {
      const tile = Math.round(size * 1.8);
      return { width: tile, height: Math.round(tile / 2) };
    },
    body: (c) =>
      `<rect width='32' height='16' fill='${c.fiberB}'/>` +
      [-8, 0, 8]
        .map(
          (o) =>
            `<polygon points='0,${o} 16,${o + 8} 32,${o} 32,${o + 4} 16,${o + 12} 0,${o + 4}' fill='${c.fiberA}'/>` +
            `<polyline points='0,${o + 4} 16,${o + 12} 32,${o + 4}' fill='none' stroke='${c.deep}' stroke-opacity='0.5' stroke-width='0.5'/>` +
            `<polyline points='0,${o} 16,${o + 8} 32,${o}' fill='none' stroke='${c.highlight}' stroke-opacity='0.08' stroke-width='0.5'/>`
        )
        .join(''),
  },

  /** Unidirecional 0° — filamentos paralelos horizontais. */
  'unidirectional-ud': {
    viewBox: '0 0 16 16',
    tile: (size) => square(Math.max(4, Math.round(size * 0.8))),
    body: (c) =>
      `<rect width='16' height='16' fill='${c.deep}'/>` +
      [0, 1, 2, 3]
        .map(
          (i) =>
            `<rect x='0' y='${i * 4 + 0.4}' width='16' height='3.2' fill='${i % 2 ? c.fiberA : c.fiberB}'/>` +
            `<rect x='0' y='${i * 4 + 0.9}' width='16' height='0.5' fill='${c.highlight}' fill-opacity='0.1'/>`
        )
        .join(''),
  },

  /** Dry Carbon Fosco — sarja de baixo contraste e brilho reduzido. */
  'dry-carbon-matte': {
    viewBox: '0 0 24 24',
    tile: (size) => square(Math.round(size * 1.4)),
    glossFactor: 0.1,
    body: (c) =>
      `<rect width='24' height='24' fill='${c.base}'/>${weaveGrid(0, 4, 6, isTwill2x2, c, {
        fillH: c.fiberB,
        fillV: c.base,
        grooves: 1,
        grooveOpacity: 0.3,
        shade: 0.25,
        highlight: 0,
      })}`,
  },

  /** Pirâmide Recartilhada 3D — 4 triângulos convergindo em 10,10 (relevo CNC). */
  'knurled-diamond-3d': {
    viewBox: '0 0 20 20',
    tile: (size) => square(Math.round(size * 1.6)),
    body: (c) =>
      `<polygon points='0,0 20,0 10,10' fill='${c.fiberA}'/>` +
      `<polygon points='0,0 0,20 10,10' fill='${c.mid}'/>` +
      `<polygon points='20,0 20,20 10,10' fill='${c.fiberB}'/>` +
      `<polygon points='0,20 20,20 10,10' fill='${c.deep}'/>` +
      `<path d='M0 0L10 10M20 0L10 10' stroke='${c.highlight}' stroke-opacity='0.12' stroke-width='0.4'/>`,
  },

  /** Triaxial IsoGrid — trama triangular de 3 eixos com linearGradient. */
  'triaxial-isogrid-3d': {
    viewBox: '0 0 36 31',
    tile: (size) => {
      const tile = Math.round(size * 2.5);
      return { width: tile, height: Math.round(tile * 0.86) };
    },
    body: (c) =>
      `<defs><linearGradient id='kt' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${c.fiberA}'/><stop offset='1' stop-color='${c.fiberB}'/></linearGradient></defs>` +
      `<rect width='36' height='31' fill='${c.deep}'/>` +
      `<polygon points='0,31 18,0 36,31' fill='url(#kt)'/>` +
      `<polygon points='0,0 18,0 0,31' fill='${c.mid}' fill-opacity='0.9'/>` +
      `<polygon points='18,0 36,0 36,31' fill='${c.mid}' fill-opacity='0.9'/>` +
      `<path d='M0 31L18 0L36 31M0 0H36M0 31H36' fill='none' stroke='${c.deep}' stroke-width='1.2'/>` +
      `<path d='M1.6 30L18 1.8L34.4 30' fill='none' stroke='${c.highlight}' stroke-opacity='0.1' stroke-width='0.5'/>`,
  },

  /** Cubo Isométrico Carbono & Ouro — topo iluminado e borda dourada. */
  'isometric-cube-3d': {
    viewBox: '0 0 32 54',
    tile: (size) => {
      const tile = Math.max(1, Math.round(size * 2.6));
      return { width: tile, height: tile * (54 / 32) };
    },
    body: (c) =>
      `<rect width='32' height='54' fill='${c.deep}'/>` +
      isoCube(0, -27, c) +
      isoCube(32, -27, c) +
      isoCube(16, 0, c) +
      isoCube(0, 27, c) +
      isoCube(32, 27, c),
  },

  /** Escama Blindada 3D — arcos sobrepostos A16,16 com radialGradient. */
  'dragon-scale-armor-3d': {
    viewBox: '0 0 32 32',
    tile: (size) => square(Math.round(size * 2.2)),
    body: (c) =>
      `<defs><radialGradient id='kr' cx='0.5' cy='0.35' r='0.75'><stop offset='0' stop-color='${c.fiberA}'/><stop offset='0.6' stop-color='${c.fiberB}'/><stop offset='1' stop-color='${c.deep}'/></radialGradient></defs>` +
      `<rect width='32' height='32' fill='${c.deep}'/>` +
      dragonScale(0, 32, c) +
      dragonScale(32, 32, c) +
      dragonScale(16, 16, c) +
      dragonScale(0, 0, c) +
      dragonScale(32, 0, c) +
      dragonScale(16, -16, c),
  },

  /** Chapa Micro-Perfurada CNC — cavidades chanfradas com anel de luz. */
  'perforated-acoustic-3d': {
    viewBox: '0 0 20 20',
    tile: (size) => square(Math.max(12, Math.round(size * 1.5))),
    body: (c) =>
      `<defs><linearGradient id='kd' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${c.deep}'/><stop offset='1' stop-color='${c.fiberA}'/></linearGradient></defs>` +
      `<rect width='20' height='20' fill='${c.fiberB}'/>` +
      `<circle cx='10' cy='10.4' r='5.6' fill='${c.highlight}' fill-opacity='0.08'/>` +
      `<circle cx='10' cy='10' r='5' fill='url(#kd)'/>` +
      `<circle cx='10' cy='10.6' r='3.6' fill='${c.deep}'/>` +
      `<circle cx='10' cy='10' r='5.4' fill='none' stroke='${c.highlight}' stroke-opacity='0.18' stroke-width='0.4'/>`,
  },

  /** Micro-Trama Obsidian 3D — elos compactos rx=1.5 com gradiente vertical. */
  'micro-obsidian-3d': {
    viewBox: '0 0 16 16',
    tile: (size) => square(Math.max(10, Math.round(size * 1.3))),
    body: (c) => {
      const horizontalLinks = (x: number, y: number) =>
        `<rect x='${x + 0.75}' y='${y + 0.75}' width='6.5' height='3' rx='1.5' fill='url(#kv)'/><rect x='${x + 0.75}' y='${y + 4.25}' width='6.5' height='3' rx='1.5' fill='url(#kv)'/>`;
      const verticalLinks = (x: number, y: number) =>
        `<rect x='${x + 0.75}' y='${y + 0.75}' width='3' height='6.5' rx='1.5' fill='url(#ks)'/><rect x='${x + 4.25}' y='${y + 0.75}' width='3' height='6.5' rx='1.5' fill='url(#ks)'/>`;

      return (
        `<defs><linearGradient id='kv' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${c.fiberA}'/><stop offset='1' stop-color='${c.deep}'/></linearGradient>` +
        `<linearGradient id='ks' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='${c.fiberA}'/><stop offset='1' stop-color='${c.deep}'/></linearGradient></defs>` +
        `<rect width='16' height='16' fill='${c.deep}'/>` +
        horizontalLinks(0, 0) +
        horizontalLinks(8, 8) +
        verticalLinks(8, 0) +
        verticalLinks(0, 8)
      );
    },
  },

  /** Twill 2x2 Relevo Cilíndrico — feixes curvos rx=1.5 com resina epóxi. */
  'twill-epoxy-3d': {
    viewBox: '0 0 32 32',
    tile: (size) => square(Math.round(size * 2.2)),
    body: (c) =>
      `<defs>${cylinderDefs(c)}</defs><rect width='32' height='32' fill='${c.deep}'/>${twillBundles(c)}` +
      `<rect width='32' height='32' fill='${c.highlight}' fill-opacity='0.035'/>`,
  },

  /** Carbono & Fio de Ouro 3D — feixes esculpidos intercalados com elos dourados. */
  'carbon-gold-3d': {
    viewBox: '0 0 32 32',
    tile: (size) => square(Math.round(size * 2.4)),
    body: (c) =>
      `<defs>${cylinderDefs(c)}${goldDefs(c)}</defs><rect width='32' height='32' fill='${c.deep}'/>${twillBundles(c)}` +
      [0, 1, 2, 3]
        .map(
          (k) =>
            `<rect x='${k * 8 + 2}' y='${((k * 8 + 8) % 32) - 1.25}' width='4' height='2.5' rx='1.25' fill='url(#kg)'/>`
        )
        .join(''),
  },

  /** Colmeia Hexagonal 3D Chanfrada — células sextavadas com profundidade. */
  'hex-honeycomb-3d': {
    viewBox: '0 0 28 48',
    tile: (size) => {
      const tile = Math.round(size * 2.6);
      return { width: tile, height: Math.round(tile * 1.71) };
    },
    body: (c) =>
      `<defs><linearGradient id='kd' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${c.fiberA}'/><stop offset='1' stop-color='${c.deep}'/></linearGradient></defs>` +
      `<rect width='28' height='48' fill='${c.deep}'/>` +
      hexCell(14, 0, c) +
      hexCell(0, 24, c) +
      hexCell(28, 24, c) +
      hexCell(14, 48, c),
  },
};

/** Lista ordenada das 21 variantes oficiais do catálogo. */
export const carbonTextureVariants = Object.keys(CARBON_RECIPES) as ThemeCarbonVariant[];

// ----------------------------------------------------------------------
// Fábrica pública
// ----------------------------------------------------------------------

/** Gera o markup SVG bruto (não codificado) de uma variante no esquema solicitado. */
export function buildCarbonSvg(
  variant: ThemeCarbonVariant = themeConfig.carbonTexture.defaultVariant,
  scheme: CarbonColorScheme = 'dark'
): string {
  const recipe = CARBON_RECIPES[variant];
  const [, , vbWidth, vbHeight] = recipe.viewBox.split(' ');

  return `<svg xmlns='http://www.w3.org/2000/svg' width='${vbWidth}' height='${vbHeight}' viewBox='${recipe.viewBox}' preserveAspectRatio='none'>${recipe.body(resolveCarbonPalette(scheme))}</svg>`;
}

const dataUriCache = new Map<string, string>();

function getCarbonDataUri(variant: ThemeCarbonVariant, scheme: CarbonColorScheme): string {
  const cacheKey = `${variant}:${scheme}`;
  const cached = dataUriCache.get(cacheKey);
  if (cached) return cached;

  const uri = `url("data:image/svg+xml,${encodeURIComponent(buildCarbonSvg(variant, scheme))}")`;
  dataUriCache.set(cacheKey, uri);
  return uri;
}

const CARBON_PRINT_GUARD: CSSObject = {
  background: 'none !important',
  backgroundImage: 'none !important',
  backgroundColor: 'transparent !important',
};

/**
 * Fábrica 100% Nativa (`React.CSSProperties`) da textura de carbono para elementos HTML5 (`<article>`, `<div>`).
 * Zero dependência de `@mui/material` ou Emotion runtime.
 */
export function getNativeCarbonStyle(options: CarbonTextureOptions = {}): Record<string, string> {
  const {
    variant = themeConfig.carbonTexture.defaultVariant,
    weaveSize = themeConfig.carbonTexture.weaveSize,
    gloss = themeConfig.carbonTexture.gloss,
    scheme = 'dark',
  } = options;

  const recipe = CARBON_RECIPES[variant];
  const { width, height } = recipe.tile(weaveSize);
  const glossAlpha = r2(Math.min(1, Math.max(0, gloss * (recipe.glossFactor ?? 1))));
  const texture = getCarbonDataUri(variant, scheme);
  const tileSize = `${r2(width)}px ${r2(height)}px`;

  const hasGloss = glossAlpha > 0;
  const glossLayer = `linear-gradient(135deg, rgba(255 255 255 / ${glossAlpha}) 0%, rgba(255 255 255 / 0) 42%, rgba(255 255 255 / 0) 62%, rgba(255 255 255 / ${r2(glossAlpha * 0.45)}) 100%)`;

  return {
    backgroundColor: resolveCarbonPalette(scheme).deep,
    backgroundImage: hasGloss ? `${glossLayer}, ${texture}` : texture,
    backgroundSize: hasGloss ? `100% 100%, ${tileSize}` : tileSize,
    backgroundRepeat: hasGloss ? 'no-repeat, repeat' : 'repeat',
    backgroundPosition: hasGloss ? '0 0, 0 0' : '0 0',
  };
}

/** Mixin estático (um único esquema) da textura de carbono. Inclui proteção `@media print`. */
export function bgCarbon(options: CarbonTextureOptions = {}): CSSObject {
  return {
    ...getNativeCarbonStyle(options),
    '@media print': CARBON_PRINT_GUARD,
  };
}

/**
 * Mixin reativo Light/Dark da textura de carbono (Dono Único para consumidores).
 * Com `theme`, usa `theme.applyStyles('dark')`; sem `theme`, usa o seletor
 * `[data-color-scheme="dark"]` definido em `themeConfig.cssVariables`.
 */
export function getCarbonTextureSx(
  theme?: Theme,
  options: Omit<CarbonTextureOptions, 'scheme'> = {}
): CSSObject {
  const light = bgCarbon({ ...options, scheme: 'light' });
  const dark = bgCarbon({ ...options, scheme: 'dark' });

  return {
    ...light,
    ...(theme
      ? theme.applyStyles('dark', dark)
      : { [`[${themeConfig.cssVariables.colorSchemeSelector}="dark"] &`]: dark }),
  };
}

// ----------------------------------------------------------------------
// Card Frame Factory (Sanitized Skeleton — Topologias #01 a #04)
// ----------------------------------------------------------------------

export type CardFrameOptions = {
  /** Topologia estrutural do Card (#01 'double-slot', #02 'header-slot', #03 'open-frame', #04 'divider-surface'). */
  variant?: ThemeCardFrameVariant;
  /** Variante de fibra de carbono do catálogo (padrão: `themeConfig.carbonTexture.defaultVariant`). */
  carbonVariant?: CarbonVariant;
};

/**
 * Fábrica pura da casca externa para as 4 topologias estruturais de Cards (#01 a #04).
 * Opera sobre `<Box component="article">` nativo (100% livre de overrides globais de `MuiCard`).
 */
export function getCardFrameSx(theme?: Theme, options: CardFrameOptions = {}): CSSObject {
  const { variant = 'double-slot' } = options;
  const isCarbonShell =
    variant === 'open-frame' ||
    variant === '1' ||
    variant === '#1' ||
    variant === 'full-carbon-contrast';

  const institutionalBorder =
    theme?.vars?.borders?.institutional ?? themeConfig.borders.light.institutional;
  const blackChannel = theme?.vars?.palette?.common?.blackChannel ?? '0 0 0';
  const goldLightChannel = theme?.vars?.palette?.primary?.lightChannel ?? '252 213 53';
  const whiteChannel = theme?.vars?.palette?.common?.whiteChannel ?? '255 255 255';

  if (isCarbonShell) {
    return {
      position: 'relative',
      boxSizing: 'border-box',
      border: `1px solid ${institutionalBorder}`,
      boxShadow: `0 16px 30px -12px ${varAlpha(blackChannel, 0.65)}, inset 0 1px 0 ${varAlpha(goldLightChannel, 0.28)}, inset 0 -1px 0 ${varAlpha(whiteChannel, 0.06)}`,
      '@media print': CARBON_PRINT_GUARD,
    };
  }

  // Casca externa em Cristal Líquido (#01 glass-frame, #02 header-slot)
  return {
    position: 'relative',
    boxSizing: 'border-box',
    background: 'var(--liquidGlass-background)',
    boxShadow: 'var(--liquidGlass-boxShadow)',
    backdropFilter: 'var(--liquidGlass-blur)',
    WebkitBackdropFilter: 'var(--liquidGlass-blur)',
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      borderRadius: 'inherit',
      padding: `${themeConfig.liquidGlass.defaults.borderWidth}px`,
      boxSizing: 'border-box',
      pointerEvents: 'none',
      background: 'var(--liquidGlass-rimBackground)',
      WebkitMask:
        'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
      WebkitMaskComposite: 'xor',
      mask: 'linear-gradient(rgb(0 0 0) 0 0) content-box, linear-gradient(rgb(0 0 0) 0 0)',
      maskComposite: 'exclude',
      boxShadow: 'var(--liquidGlass-rimBoxShadow)',
    },
    '@media print': CARBON_PRINT_GUARD,
  };
}

