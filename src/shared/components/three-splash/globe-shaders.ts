import * as THREE from 'three';

import { themeConfig } from 'src/theme/theme-config';

// ----------------------------------------------------------------------
// Paleta & Shaders GLSL do Globo Vetorial (Zero Hexadecimais Literais)
// ----------------------------------------------------------------------

export interface GlobeShaderPalette {
  coreColor: THREE.Color;
  coreHighlight: THREE.Color;
  fresnelPrimary: THREE.Color;
  fresnelSecondary: THREE.Color;
  landPrimary: THREE.Color;
  landSecondary: THREE.Color;
  graticuleColor: THREE.Color;
  ringColor: THREE.Color;
  arcBaseColor: THREE.Color;
  arcPulseColor: THREE.Color;
  coreOpacity: number;
  graticuleOpacity: number;
  landOpacity: number;
  arcOpacity: number;
}

export function getGlobeShaderPalette(
  isDark: boolean,
  customGlobeColor?: string,
  customMapColor?: string
): GlobeShaderPalette {
  if (isDark) {
    return {
      coreColor: new THREE.Color(customGlobeColor || themeConfig.palette.grey[900]),
      coreHighlight: new THREE.Color(themeConfig.palette.grey[800]),
      fresnelPrimary: new THREE.Color(themeConfig.palette.primary.main),
      fresnelSecondary: new THREE.Color(themeConfig.palette.info.main),
      landPrimary: new THREE.Color(customMapColor || themeConfig.palette.info.main),
      landSecondary: new THREE.Color(themeConfig.palette.success.main),
      graticuleColor: new THREE.Color(themeConfig.palette.grey[500]),
      ringColor: new THREE.Color(themeConfig.palette.primary.main),
      arcBaseColor: new THREE.Color(themeConfig.palette.primary.dark),
      arcPulseColor: new THREE.Color(themeConfig.palette.primary.light),
      coreOpacity: 0.92,
      graticuleOpacity: 0.16,
      landOpacity: 0.84,
      arcOpacity: 0.88,
    };
  }

  return {
    coreColor: new THREE.Color(customGlobeColor || themeConfig.palette.background.light.default),
    coreHighlight: new THREE.Color(themeConfig.palette.common.white),
    fresnelPrimary: new THREE.Color(themeConfig.palette.primary.dark),
    fresnelSecondary: new THREE.Color(themeConfig.palette.grey[400]),
    landPrimary: new THREE.Color(customMapColor || themeConfig.palette.grey[600]),
    landSecondary: new THREE.Color(themeConfig.palette.info.dark),
    graticuleColor: new THREE.Color(themeConfig.palette.grey[400]),
    ringColor: new THREE.Color(themeConfig.palette.primary.dark),
    arcBaseColor: new THREE.Color(themeConfig.palette.grey[400]),
    arcPulseColor: new THREE.Color(themeConfig.palette.primary.dark),
    coreOpacity: 0.9,
    graticuleOpacity: 0.2,
    landOpacity: 0.72,
    arcOpacity: 0.82,
  };
}

// ----------------------------------------------------------------------
// Core Sphere (Fresnel + Respiração Suave)
// ----------------------------------------------------------------------

export const CORE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const CORE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCoreColor;
  uniform vec3 uHighlightColor;
  uniform vec3 uFresnelPrimary;
  uniform vec3 uFresnelSecondary;
  uniform float uOpacity;
  uniform float uTime;

  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float ndotv = clamp(dot(normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.8);
    float breath = 0.92 + 0.08 * sin(uTime * 1.4);

    vec3 base = mix(uCoreColor, uHighlightColor, ndotv * 0.35);
    vec3 rim = mix(uFresnelSecondary, uFresnelPrimary, fresnel);
    vec3 finalColor = mix(base, rim, fresnel * 0.72) * breath;

    gl_FragColor = vec4(finalColor, uOpacity);
  }
`;

// ----------------------------------------------------------------------
// Cartografia Vetorial & Grade Geodésica (Fade Traseiro + Realce Horizonte)
// ----------------------------------------------------------------------

export const VECTOR_MAP_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * position);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const VECTOR_MAP_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColorPrimary;
  uniform vec3 uColorSecondary;
  uniform float uOpacity;

  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float facing = dot(normalize(vNormalView), normalize(vViewDir));
    float frontMask = smoothstep(-0.22, 0.28, facing);
    float horizonGlow = pow(1.0 - clamp(abs(facing), 0.0, 1.0), 1.8);
    vec3 color = mix(uColorPrimary, uColorSecondary, horizonGlow * 0.45);
    float alpha = uOpacity * mix(0.14, 1.0, frontMask);

    gl_FragColor = vec4(color, alpha);
  }
`;

// ----------------------------------------------------------------------
// Marcadores Técnicos dos Hubs (Points)
// ----------------------------------------------------------------------

export const BEACON_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;

  uniform float uPixelRatio;

  varying vec3 vColor;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * position);
    vViewDir = normalize(-mvPos.xyz);
    gl_PointSize = clamp(aSize * uPixelRatio * (220.0 / max(-mvPos.z, 1.0)), 6.0, 26.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const BEACON_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float dist = length(uv);
    if (dist > 0.5) discard;

    float facing = smoothstep(-0.15, 0.25, dot(normalize(vNormalView), normalize(vViewDir)));
    float centerDot = 1.0 - smoothstep(0.1, 0.19, dist);
    float outerRing = smoothstep(0.32, 0.37, dist) * (1.0 - smoothstep(0.42, 0.48, dist));
    float alpha = clamp(centerDot + outerRing * 0.9, 0.0, 1.0) * mix(0.2, 1.0, facing);

    gl_FragColor = vec4(vColor, alpha);
  }
`;

// ----------------------------------------------------------------------
// Anéis Pulsantes Instanciados (Animados 100% em GLSL)
// ----------------------------------------------------------------------

export const RING_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;

  uniform float uTime;

  varying float vFade;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float cycle = fract(uTime * 0.45 + aPhase);
    float scale = 1.0 + cycle * 4.2;
    vFade = (1.0 - cycle) * (1.0 - cycle);

    vec4 worldPos = instanceMatrix * vec4(position * scale, 1.0);
    vec4 mvPos = modelViewMatrix * worldPos;
    vNormalView = normalize(normalMatrix * vec3(instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)));
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const RING_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uRingColor;

  varying float vFade;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float facing = smoothstep(-0.15, 0.25, dot(normalize(vNormalView), normalize(vViewDir)));
    float alpha = vFade * 0.72 * mix(0.1, 1.0, facing);
    gl_FragColor = vec4(uRingColor, alpha);
  }
`;

// ----------------------------------------------------------------------
// Arcos Great-Circle com Pulso Luminoso Viajante
// ----------------------------------------------------------------------

export const ARC_VERTEX_SHADER = /* glsl */ `
  attribute float aArcT;
  attribute float aPhase;

  varying float vArcT;
  varying float vPhase;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vArcT = aArcT;
    vPhase = aPhase;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * position);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const ARC_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uArcBaseColor;
  uniform vec3 uArcPulseColor;
  uniform float uOpacity;
  uniform float uTime;

  varying float vArcT;
  varying float vPhase;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float facing = smoothstep(-0.2, 0.25, dot(normalize(vNormalView), normalize(vViewDir)));
    float head = fract(uTime * 0.42 + vPhase);
    float dist = abs(vArcT - head);
    dist = min(dist, 1.0 - dist);
    float pulse = exp(-dist * 16.0);

    vec3 color = mix(uArcBaseColor, uArcPulseColor, pulse);
    float alpha = uOpacity * mix(0.24, 1.0, pulse) * mix(0.16, 1.0, facing);

    gl_FragColor = vec4(color, alpha);
  }
`;
