import type { CSSProperties } from 'react';

import React from 'react';

// ----------------------------------------------------------------------
// DEVOS NATIVE POSTFEED — CARBON WEAVE + DIAMOND FACET SVG + ICONS (ZERO HEX)
// ----------------------------------------------------------------------

type FacetGradientKey = 'bright' | 'spec' | 'shadow' | 'deep' | 'cyan' | 'rose';

type FacetPolygonDef = readonly [
  points: string,
  gradient: FacetGradientKey,
  displacementRgb: readonly [number, number, number],
];

const FACET_POLYGONS: readonly FacetPolygonDef[] = [
  ['0,0 105,0 68,54', 'bright', [32, 32, 128]],
  ['105,0 210,0 150,54', 'spec', [128, 24, 128]],
  ['210,0 315,0 270,54', 'cyan', [128, 232, 128]],
  ['315,0 420,0 352,54', 'shadow', [224, 32, 128]],
  ['105,0 150,54 68,54', 'shadow', [216, 69, 128]],
  ['210,0 270,54 150,54', 'bright', [48, 197, 128]],
  ['315,0 352,54 270,54', 'spec', [37, 69, 128]],
  ['0,270 105,270 68,216', 'spec', [32, 224, 128]],
  ['105,270 210,270 150,216', 'shadow', [128, 232, 128]],
  ['210,270 315,270 270,216', 'bright', [128, 24, 128]],
  ['315,270 420,270 352,216', 'rose', [224, 224, 128]],
  ['105,270 150,216 68,216', 'bright', [48, 181, 128]],
  ['210,270 270,216 150,216', 'cyan', [216, 53, 128]],
  ['315,270 352,216 270,216', 'deep', [37, 181, 128]],
  ['0,0 68,54 0,135', 'spec', [24, 149, 128]],
  ['0,135 68,54 68,216', 'shadow', [229, 112, 128]],
  ['0,135 68,216 0,270', 'bright', [24, 101, 128]],
  ['420,0 352,54 420,135', 'deep', [232, 149, 128]],
  ['420,135 352,54 352,216', 'spec', [27, 112, 128]],
  ['420,135 352,216 420,270', 'shadow', [232, 101, 128]],
  ['68,54 150,54 125,135', 'rose', [69, 53, 128]],
  ['150,54 270,54 210,98', 'deep', [197, 40, 128]],
  ['270,54 352,54 295,135', 'bright', [53, 213, 128]],
  ['68,54 125,135 68,216', 'bright', [213, 128, 128]],
  ['352,54 295,135 352,216', 'shadow', [43, 128, 128]],
  ['68,216 150,216 125,135', 'shadow', [53, 197, 128]],
  ['150,216 270,216 210,172', 'spec', [53, 216, 128]],
  ['270,216 352,216 295,135', 'cyan', [197, 53, 128]],
  ['150,54 210,98 125,135', 'spec', [181, 181, 128]],
  ['270,54 295,135 210,98', 'cyan', [69, 69, 128]],
  ['125,135 210,172 150,216', 'rose', [69, 181, 128]],
  ['295,135 270,216 210,172', 'bright', [181, 69, 128]],
  ['210,98 295,135 210,172 125,135', 'bright', [112, 149, 128]],
] as const;

const FACET_GLINTS: ReadonlyArray<readonly [number, number]> = [
  [150, 54],
  [295, 135],
  [125, 135],
];

const FACET_GRADIENT_DEFS = [
  '<linearGradient id="pf-g-bright" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="rgb(255,255,255)" stop-opacity=".62"/><stop offset="1" stop-color="rgb(255,255,255)" stop-opacity=".08"/></linearGradient>',
  '<linearGradient id="pf-g-spec" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="rgb(255,255,255)" stop-opacity=".04"/><stop offset=".6" stop-color="rgb(255,255,255)" stop-opacity=".44"/><stop offset="1" stop-color="rgb(255,255,255)" stop-opacity=".78"/></linearGradient>',
  '<linearGradient id="pf-g-shadow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(15,23,42)" stop-opacity=".18"/><stop offset="1" stop-color="rgb(15,23,42)" stop-opacity=".03"/></linearGradient>',
  '<linearGradient id="pf-g-deep" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(0,0,0)" stop-opacity=".25"/><stop offset="1" stop-color="rgb(255,255,255)" stop-opacity=".05"/></linearGradient>',
  '<linearGradient id="pf-g-cyan" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="rgb(130,235,255)" stop-opacity=".36"/><stop offset="1" stop-color="rgb(255,255,255)" stop-opacity=".05"/></linearGradient>',
  '<linearGradient id="pf-g-rose" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(255,170,230)" stop-opacity=".32"/><stop offset="1" stop-color="rgb(255,255,255)" stop-opacity=".04"/></linearGradient>',
  '<radialGradient id="pf-g-glint"><stop offset="0" stop-color="rgb(255,255,255)"/><stop offset=".3" stop-color="rgb(255,255,255)" stop-opacity=".6"/><stop offset="1" stop-color="rgb(255,255,255)" stop-opacity="0"/></radialGradient>',
].join('');

function toSvgDataUri(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const POSTFEED_CARBON_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">',
  '<rect width="32" height="32" fill="rgb(11,14,17)"/>',
  '<rect x="0" y="0" width="16" height="8" fill="rgb(43,49,57)"/>',
  '<rect x="16" y="0" width="16" height="8" fill="rgb(0,0,0)"/>',
  '<rect x="8" y="8" width="16" height="8" fill="rgb(43,49,57)"/>',
  '<rect x="0" y="8" width="8" height="8" fill="rgb(0,0,0)"/>',
  '<rect x="24" y="8" width="8" height="8" fill="rgb(0,0,0)"/>',
  '<rect x="16" y="16" width="16" height="8" fill="rgb(43,49,57)"/>',
  '<rect x="0" y="16" width="16" height="8" fill="rgb(0,0,0)"/>',
  '<rect x="0" y="24" width="8" height="8" fill="rgb(43,49,57)"/>',
  '<rect x="24" y="24" width="8" height="8" fill="rgb(43,49,57)"/>',
  '<rect x="8" y="24" width="16" height="8" fill="rgb(0,0,0)"/>',
  '</svg>',
].join('');

const POSTFEED_DIAMOND_SVG = (() => {
  const facets = FACET_POLYGONS.map(
    ([points, gradient]) => `<polygon points="${points}" fill="url(#pf-g-${gradient})"/>`
  ).join('');
  const glints = FACET_GLINTS.map(
    ([x, y]) =>
      `<circle cx="${x}" cy="${y}" r="13" fill="url(#pf-g-glint)"/><path d="M${x - 12} ${y}h24M${x} ${y - 12}v24" stroke="rgb(255,255,255)" stroke-width=".85" opacity=".85"/>`
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 270" preserveAspectRatio="none"><defs>${FACET_GRADIENT_DEFS}</defs><g stroke="rgba(255,255,255,.75)" stroke-width=".9" stroke-linejoin="round">${facets}</g><g>${glints}</g></svg>`;
})();

const POSTFEED_DISPLACEMENT_MAP_URI = (() => {
  const polygons = FACET_POLYGONS.map(
    ([points, , [r, g, b]]) => `<polygon points="${points}" fill="rgb(${r},${g},${b})"/>`
  ).join('');
  return toSvgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="270" viewBox="0 0 420 270"><rect width="420" height="270" fill="rgb(128,128,128)"/>${polygons}</svg>`
  );
})();

export const POSTFEED_SURFACE_VARS: CSSProperties = {
  ['--feed-carbon-pattern' as string]: `url("${toSvgDataUri(POSTFEED_CARBON_SVG)}")`,
  ['--feed-diamond-image' as string]: `url("${toSvgDataUri(POSTFEED_DIAMOND_SVG)}")`,
};

export function PostfeedFacetDefs() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute', pointerEvents: 'none' }}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter
          id="pf-facet-filter"
          x="-12%"
          y="-12%"
          width="124%"
          height="124%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={POSTFEED_DISPLACEMENT_MAP_URI}
            result="pfFacetMap"
            preserveAspectRatio="none"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="pfFacetMap"
            scale={68}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}

export type PostfeedIconName =
  | 'shield'
  | 'user'
  | 'edit'
  | 'network'
  | 'send'
  | 'image'
  | 'video'
  | 'heart'
  | 'chat'
  | 'share'
  | 'dots';

export function PostfeedIcon({ name, className }: { name: PostfeedIconName; className?: string }) {
  const classes = ['pf-icon', className ?? ''].filter(Boolean).join(' ');

  switch (name) {
    case 'shield':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2 4 5v6.1c0 5 3.4 9.7 8 10.9 4.6-1.2 8-5.9 8-10.9V5l-8-3Zm-1.1 13.5L7.4 12l1.4-1.4 2.1 2.1 4.3-4.2 1.4 1.4-5.7 5.6Z" />
        </svg>
      );
    case 'user':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c.5-4.4 3.2-6.8 8-6.8s7.5 2.4 8 6.8" />
        </svg>
      );
    case 'edit':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.42l-2.34-2.34a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z" />
        </svg>
      );
    case 'network':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="5" r="3" />
          <circle cx="5" cy="18" r="3" />
          <circle cx="19" cy="18" r="3" />
          <path
            d="m10.5 7.5-4 7.7m7-7.7 4 7.7M8 18h8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          />
        </svg>
      );
    case 'send':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 21 23 12 2 3v7l15 2-15 2v7Z" />
        </svg>
      );
    case 'image':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2ZM8.5 13.5l2.5 3L14.5 12l4.5 6H5l3.5-4.5Z" />
        </svg>
      );
    case 'video':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4Z" />
        </svg>
      );
    case 'heart':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 21s-8.4-5.2-9.8-10.2C.8 5.7 6.7 2.5 12 7.1c5.3-4.6 11.2-1.4 9.8 3.7C20.4 15.8 12 21 12 21Z" />
        </svg>
      );
    case 'chat':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3C6.5 3 2 6.8 2 11.5c0 2.1.9 4 2.5 5.5L4 21l4.5-2.1c1.1.4 2.3.6 3.5.6 5.5 0 10-3.8 10-8.5S17.5 3 12 3Z" />
        </svg>
      );
    case 'share':
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18 16.1c-.8 0-1.5.3-2 .9l-7-4.1a3.4 3.4 0 0 0 0-1.8l7-4.1A3 3 0 1 0 15 5c0 .2 0 .4.1.6l-7 4.1a3 3 0 1 0 0 4.6l7.1 4.1c0 .2-.1.4-.1.6a3 3 0 1 0 3-2.9Z" />
        </svg>
      );
    case 'dots':
    default:
      return (
        <svg className={classes} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5" cy="12" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="19" cy="12" r="1.7" />
        </svg>
      );
  }
}
