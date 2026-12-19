import type { Hotspot } from './types';

import * as THREE from 'three';

import { themeConfig } from 'src/theme/theme-config';

import { GLOBE_VECTOR_SEGMENTS_X10 } from './data/globe-land-vectors';

// ----------------------------------------------------------------------
// Geometria Vetorial & Utilitários WebGL do Globo 3D
// ----------------------------------------------------------------------

const GLOBE_RADIUS = 100;
const DEG_TO_RAD = Math.PI / 180;

export const ARC_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], // São Paulo <-> Nova York
  [0, 2], // São Paulo <-> Londres
  [1, 3], // Nova York <-> Paris
  [2, 4], // Londres <-> Tóquio
  [4, 5], // Tóquio <-> Singapura
  [5, 7], // Singapura <-> Nova Déli
];

export function latLngToVector3(
  lat: number,
  lng: number,
  radius: number = GLOBE_RADIUS
): THREE.Vector3 {
  const phi = (90 - lat) * DEG_TO_RAD;
  const theta = (lng + 180) * DEG_TO_RAD;

  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const y = radius * Math.cos(phi);
  const z = radius * Math.sin(phi) * Math.sin(theta);

  return new THREE.Vector3(x, y, z);
}

/**
 * Aguarda o esvaziamento do pipeline em contextos WebGL2 por software (SwiftShader/llvmpipe)
 * sem bloquear a thread principal.
 */
export async function waitSoftwareFence(renderer: THREE.WebGLRenderer): Promise<void> {
  const gl = renderer.getContext();
  if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) {
    return;
  }

  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) {
    return;
  }

  gl.flush();

  try {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
        return;
      }
      if (status === gl.WAIT_FAILED) {
        return;
      }
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 4);
      });
    }
  } finally {
    gl.deleteSync(sync);
  }
}

export function buildGraticuleGeometry(radius: number = GLOBE_RADIUS + 0.25): THREE.BufferGeometry {
  const positions: number[] = [];
  const stepDeg = 15;
  const sampleDeg = 6;

  for (let lat = -75; lat <= 75; lat += stepDeg) {
    for (let lng = -180; lng < 180; lng += sampleDeg) {
      const a = latLngToVector3(lat, lng, radius);
      const b = latLngToVector3(lat, lng + sampleDeg, radius);
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }

  for (let lng = -180; lng < 180; lng += stepDeg) {
    for (let lat = -84; lat < 84; lat += sampleDeg) {
      const a = latLngToVector3(lat, lng, radius);
      const b = latLngToVector3(lat + sampleDeg, lng, radius);
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

export function buildVectorMapGeometry(radius: number = GLOBE_RADIUS + 0.45): THREE.BufferGeometry {
  const len = GLOBE_VECTOR_SEGMENTS_X10.length;
  const positions = new Float32Array((len / 4) * 6);
  let ptr = 0;

  for (let i = 0; i < len; i += 4) {
    const lat0 = GLOBE_VECTOR_SEGMENTS_X10[i] / 10;
    const lng0 = GLOBE_VECTOR_SEGMENTS_X10[i + 1] / 10;
    const lat1 = GLOBE_VECTOR_SEGMENTS_X10[i + 2] / 10;
    const lng1 = GLOBE_VECTOR_SEGMENTS_X10[i + 3] / 10;

    const p0 = latLngToVector3(lat0, lng0, radius);
    const p1 = latLngToVector3(lat1, lng1, radius);

    positions[ptr] = p0.x;
    positions[ptr + 1] = p0.y;
    positions[ptr + 2] = p0.z;
    positions[ptr + 3] = p1.x;
    positions[ptr + 4] = p1.y;
    positions[ptr + 5] = p1.z;
    ptr += 6;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geometry;
}

export function buildBeaconsGeometry(
  hotspots: Hotspot[],
  radius: number = GLOBE_RADIUS + 1.1
): THREE.BufferGeometry {
  const count = hotspots.length;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const fallbackColor = new THREE.Color(themeConfig.palette.primary.main);

  hotspots.forEach((hub, idx) => {
    const vec = latLngToVector3(hub.lat, hub.lng, radius);
    positions[idx * 3] = vec.x;
    positions[idx * 3 + 1] = vec.y;
    positions[idx * 3 + 2] = vec.z;

    sizes[idx] = (hub.size || 1.2) * 8.5;

    const c = hub.color ? new THREE.Color(hub.color) : fallbackColor;
    colors[idx * 3] = c.r;
    colors[idx * 3 + 1] = c.g;
    colors[idx * 3 + 2] = c.b;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export function buildArcsGeometry(
  hotspots: Hotspot[],
  baseRadius: number = GLOBE_RADIUS + 0.6
): THREE.BufferGeometry {
  const segmentsPerArc = 40;
  const positions: number[] = [];
  const arcTs: number[] = [];
  const phases: number[] = [];

  ARC_CONNECTIONS.forEach(([fromIdx, toIdx], arcOrder) => {
    const fromHub = hotspots[fromIdx];
    const toHub = hotspots[toIdx];
    if (!fromHub || !toHub) return;

    const startDir = latLngToVector3(fromHub.lat, fromHub.lng, 1).normalize();
    const endDir = latLngToVector3(toHub.lat, toHub.lng, 1).normalize();
    const angle = startDir.angleTo(endDir);
    const maxAltitude = Math.min(26, Math.max(8, angle * 14));
    const phase = (arcOrder * 0.23) % 1;

    const sinAngle = Math.sin(angle);
    const samplePoint = (t: number): THREE.Vector3 => {
      const dir = new THREE.Vector3();
      if (sinAngle < 1e-4) {
        dir.copy(startDir).lerp(endDir, t).normalize();
      } else {
        const w0 = Math.sin((1 - t) * angle) / sinAngle;
        const w1 = Math.sin(t * angle) / sinAngle;
        dir
          .set(
            startDir.x * w0 + endDir.x * w1,
            startDir.y * w0 + endDir.y * w1,
            startDir.z * w0 + endDir.z * w1
          )
          .normalize();
      }
      const alt = Math.sin(Math.PI * t) * maxAltitude;
      return dir.multiplyScalar(baseRadius + alt);
    };

    for (let s = 0; s < segmentsPerArc; s += 1) {
      const t0 = s / segmentsPerArc;
      const t1 = (s + 1) / segmentsPerArc;
      const p0 = samplePoint(t0);
      const p1 = samplePoint(t1);

      positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      arcTs.push(t0, t1);
      phases.push(phase, phase);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aArcT', new THREE.Float32BufferAttribute(arcTs, 1));
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  return geometry;
}
