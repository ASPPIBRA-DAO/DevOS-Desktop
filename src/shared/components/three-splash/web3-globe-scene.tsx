import type { Hotspot, Web3GlobeSceneProps } from './types';

import * as THREE from 'three';
import React, { useRef, useEffect } from 'react';

import { useColorScheme } from '@mui/material/styles';

import { themeConfig } from 'src/theme/theme-config';

import { isSoftwareWebGL, isWebGLAvailable } from './webgl-detector';
import {
  latLngToVector3,
  buildArcsGeometry,
  waitSoftwareFence,
  buildBeaconsGeometry,
  buildGraticuleGeometry,
  buildVectorMapGeometry,
} from './globe-geometry';
import {
  ARC_VERTEX_SHADER,
  RING_VERTEX_SHADER,
  CORE_VERTEX_SHADER,
  ARC_FRAGMENT_SHADER,
  RING_FRAGMENT_SHADER,
  CORE_FRAGMENT_SHADER,
  BEACON_VERTEX_SHADER,
  getGlobeShaderPalette,
  BEACON_FRAGMENT_SHADER,
  VECTOR_MAP_VERTEX_SHADER,
  VECTOR_MAP_FRAGMENT_SHADER,
} from './globe-shaders';

// ----------------------------------------------------------------------
// HUBS (Nós Globais da Rede DePIN / IPFS — Binance Gold & Emerald)
// ----------------------------------------------------------------------

export const HUBS: Hotspot[] = [
  { lat: -23.5505, lng: -46.6333, size: 1.4, color: themeConfig.palette.primary.main }, // São Paulo (Hub América Latina)
  { lat: 40.7128, lng: -74.006, size: 1.3, color: themeConfig.palette.primary.light },   // Nova York
  { lat: 51.5072, lng: -0.1276, size: 1.2, color: themeConfig.palette.primary.light },   // Londres
  { lat: 48.8566, lng: 2.3522, size: 1.1, color: themeConfig.palette.primary.dark },     // Paris
  { lat: 35.6762, lng: 139.6503, size: 1.3, color: themeConfig.palette.success.main },   // Tóquio
  { lat: 1.3521, lng: 103.8198, size: 1.2, color: themeConfig.palette.success.main },    // Singapura
  { lat: 31.2304, lng: 121.4737, size: 1.2, color: themeConfig.palette.primary.main },   // Xangai
  { lat: 28.6139, lng: 77.209, size: 1.2, color: themeConfig.palette.primary.light },    // Nova Déli
];

// ----------------------------------------------------------------------
// Utilitário de Descarte Completo WebGL
// ----------------------------------------------------------------------

const disposeThreeObject = (root: THREE.Object3D | null) => {
  if (!root) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
};

// ----------------------------------------------------------------------
// Componente Principal — Pure Three.js (6 Draw Calls Fixos)
// ----------------------------------------------------------------------

export function Web3GlobeScene({
  hotspots = HUBS,
  globeConfig,
  durationMs,
  onProgress,
  onFinished,
  style,
  className,
  cameraPosition = [0, 0, 295],
  autoRotateSpeed = 0.45,
}: Web3GlobeSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { mode, systemMode } = useColorScheme();
  const resolvedMode = mode === 'system' ? systemMode : mode;
  const isDark = Boolean(durationMs) || resolvedMode !== 'light';

  const autoRotateSpeedRef = useRef(autoRotateSpeed);
  autoRotateSpeedRef.current = autoRotateSpeed;

  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  const materialsRef = useRef<{
    core: THREE.ShaderMaterial;
    graticule: THREE.ShaderMaterial;
    land: THREE.ShaderMaterial;
    arcs: THREE.ShaderMaterial;
    rings: THREE.ShaderMaterial;
  } | null>(null);

  const customGlobeColor = globeConfig?.globeColor;
  const customPolygonColor = globeConfig?.polygonColor;

  // Atualiza uniforms de cor ao vivo sem recriar o contexto WebGL
  useEffect(() => {
    const mats = materialsRef.current;
    if (!mats) return;

    const palette = getGlobeShaderPalette(isDark, customGlobeColor, customPolygonColor);
    mats.core.uniforms.uCoreColor.value.copy(palette.coreColor);
    mats.core.uniforms.uHighlightColor.value.copy(palette.coreHighlight);
    mats.core.uniforms.uFresnelPrimary.value.copy(palette.fresnelPrimary);
    mats.core.uniforms.uFresnelSecondary.value.copy(palette.fresnelSecondary);
    mats.core.uniforms.uOpacity.value = palette.coreOpacity;

    mats.graticule.uniforms.uColorPrimary.value.copy(palette.graticuleColor);
    mats.graticule.uniforms.uColorSecondary.value.copy(palette.graticuleColor);
    mats.graticule.uniforms.uOpacity.value = palette.graticuleOpacity;

    mats.land.uniforms.uColorPrimary.value.copy(palette.landPrimary);
    mats.land.uniforms.uColorSecondary.value.copy(palette.landSecondary);
    mats.land.uniforms.uOpacity.value = palette.landOpacity;

    mats.arcs.uniforms.uArcBaseColor.value.copy(palette.arcBaseColor);
    mats.arcs.uniforms.uArcPulseColor.value.copy(palette.arcPulseColor);
    mats.arcs.uniforms.uOpacity.value = palette.arcOpacity;

    mats.rings.uniforms.uRingColor.value.copy(palette.ringColor);
  }, [isDark, customGlobeColor, customPolygonColor]);

  const camX = cameraPosition[0];
  const camY = cameraPosition[1];
  const camZ = cameraPosition[2];

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined' || !isWebGLAvailable()) {
      return undefined;
    }

    const softwareMode = isSoftwareWebGL();
    const dpr = softwareMode ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(container.clientWidth || window.innerWidth || 800, 1);
    const height = Math.max(container.clientHeight || window.innerHeight || 600, 1);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !softwareMode,
        alpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      return undefined;
    }

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 10, 1200);
    camera.position.set(camX, camY, camZ);

    const instance = new THREE.Group();
    // Inclinação sutil focando Américas/Atlântico/Europa inicialmente
    instance.rotation.x = 0.22;
    instance.rotation.y = -0.75;
    scene.add(instance);

    const palette = getGlobeShaderPalette(isDark, customGlobeColor, customPolygonColor);

    // Draw Call 1: Core Sphere (Fresnel)
    const coreGeo = new THREE.SphereGeometry(100, 48, 36);
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: CORE_FRAGMENT_SHADER,
      uniforms: {
        uCoreColor: { value: palette.coreColor.clone() },
        uHighlightColor: { value: palette.coreHighlight.clone() },
        uFresnelPrimary: { value: palette.fresnelPrimary.clone() },
        uFresnelSecondary: { value: palette.fresnelSecondary.clone() },
        uOpacity: { value: palette.coreOpacity },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    instance.add(coreMesh);

    // Draw Call 2: Grade geodésica 15°
    const graticuleGeo = buildGraticuleGeometry();
    const graticuleMat = new THREE.ShaderMaterial({
      vertexShader: VECTOR_MAP_VERTEX_SHADER,
      fragmentShader: VECTOR_MAP_FRAGMENT_SHADER,
      uniforms: {
        uColorPrimary: { value: palette.graticuleColor.clone() },
        uColorSecondary: { value: palette.graticuleColor.clone() },
        uOpacity: { value: palette.graticuleOpacity },
      },
      transparent: true,
      depthWrite: false,
    });
    instance.add(new THREE.LineSegments(graticuleGeo, graticuleMat));

    // Draw Call 3: Cartografia vetorial de continentes e fronteiras
    const landGeo = buildVectorMapGeometry();
    const landMat = new THREE.ShaderMaterial({
      vertexShader: VECTOR_MAP_VERTEX_SHADER,
      fragmentShader: VECTOR_MAP_FRAGMENT_SHADER,
      uniforms: {
        uColorPrimary: { value: palette.landPrimary.clone() },
        uColorSecondary: { value: palette.landSecondary.clone() },
        uOpacity: { value: palette.landOpacity },
      },
      transparent: true,
      depthWrite: false,
    });
    instance.add(new THREE.LineSegments(landGeo, landMat));

    // Draw Call 4: Arcos Great-Circle DePIN
    const arcsGeo = buildArcsGeometry(hotspots);
    const arcsMat = new THREE.ShaderMaterial({
      vertexShader: ARC_VERTEX_SHADER,
      fragmentShader: ARC_FRAGMENT_SHADER,
      uniforms: {
        uArcBaseColor: { value: palette.arcBaseColor.clone() },
        uArcPulseColor: { value: palette.arcPulseColor.clone() },
        uOpacity: { value: palette.arcOpacity },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    instance.add(new THREE.LineSegments(arcsGeo, arcsMat));

    // Draw Call 5: Anéis pulsantes instanciados
    const ringCount = hotspots.length;
    const ringGeo = new THREE.RingGeometry(0.56, 1.0, 32);
    const phases = new Float32Array(ringCount);
    for (let i = 0; i < ringCount; i += 1) {
      phases[i] = (i * 0.19) % 1;
    }
    ringGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

    const ringsMat = new THREE.ShaderMaterial({
      vertexShader: RING_VERTEX_SHADER,
      fragmentShader: RING_FRAGMENT_SHADER,
      uniforms: {
        uRingColor: { value: palette.ringColor.clone() },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const ringsMesh = new THREE.InstancedMesh(ringGeo, ringsMat, ringCount);
    const dummy = new THREE.Object3D();
    const normalVec = new THREE.Vector3();
    const zAxis = new THREE.Vector3(0, 0, 1);

    hotspots.forEach((hub, idx) => {
      const pos = latLngToVector3(hub.lat, hub.lng, 100.7);
      normalVec.copy(pos).normalize();
      dummy.position.copy(pos);
      dummy.quaternion.setFromUnitVectors(zAxis, normalVec);
      dummy.scale.setScalar((hub.size || 1.2) * 1.4);
      dummy.updateMatrix();
      ringsMesh.setMatrixAt(idx, dummy.matrix);
    });
    ringsMesh.instanceMatrix.needsUpdate = true;
    instance.add(ringsMesh);

    // Draw Call 6: Marcadores técnicos dos HUBS
    const beaconsGeo = buildBeaconsGeometry(hotspots);
    const beaconsMat = new THREE.ShaderMaterial({
      vertexShader: BEACON_VERTEX_SHADER,
      fragmentShader: BEACON_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: dpr },
      },
      transparent: true,
      depthWrite: false,
    });
    instance.add(new THREE.Points(beaconsGeo, beaconsMat));

    materialsRef.current = {
      core: coreMat,
      graticule: graticuleMat,
      land: landMat,
      arcs: arcsMat,
      rings: ringsMat,
    };

    // Controle de loop, pausa, resize e software fence
    let disposed = false;
    let rafId: number | null = null;
    let timeoutId: number | null = null;
    let contextLost = false;
    let hasTriggeredFinish = false;

    const minFrameMs = durationMs ? 1000 / 60 : 1000 / 30;
    const startTimeMs = performance.now();
    let lastFrameTimeMs = startTimeMs;

    const cancelPendingFrame = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const isPaused = () => {
      if (disposed || contextLost) return true;
      if (typeof document !== 'undefined' && document.hidden) return true;
      if (!durationMs && typeof document !== 'undefined' && !document.hasFocus()) return true;
      return false;
    };

    const scheduleNextFrame = () => {
      if (disposed || isPaused()) return;
      rafId = requestAnimationFrame(tick);
    };

    const tick = async (now: number) => {
      rafId = null;
      if (isPaused()) {
        return;
      }

      const deltaMs = now - lastFrameTimeMs;
      if (deltaMs < minFrameMs) {
        scheduleNextFrame();
        return;
      }

      lastFrameTimeMs = now;
      const elapsedSec = (now - startTimeMs) / 1000;

      coreMat.uniforms.uTime.value = elapsedSec;
      arcsMat.uniforms.uTime.value = elapsedSec;
      ringsMat.uniforms.uTime.value = elapsedSec;

      const speed = autoRotateSpeedRef.current;
      if (speed !== 0) {
        instance.rotation.y += (deltaMs / 1000) * speed * 0.18;
      }

      renderer.render(scene, camera);

      if (durationMs && onProgressRef.current) {
        const progress = Math.min((now - startTimeMs) / durationMs, 1.0);
        onProgressRef.current(progress);
        if (progress >= 1.0 && !hasTriggeredFinish) {
          hasTriggeredFinish = true;
          onFinishedRef.current?.();
        }
      }

      if (softwareMode) {
        await waitSoftwareFence(renderer);
        if (!disposed && !isPaused()) {
          timeoutId = window.setTimeout(() => {
            timeoutId = null;
            scheduleNextFrame();
          }, 80);
        }
        return;
      }

      scheduleNextFrame();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelPendingFrame();
      } else {
        lastFrameTimeMs = performance.now();
        scheduleNextFrame();
      }
    };

    const handleWindowBlur = () => {
      if (!durationMs) {
        cancelPendingFrame();
      }
    };

    const handleWindowFocus = () => {
      if (!durationMs && !document.hidden) {
        lastFrameTimeMs = performance.now();
        scheduleNextFrame();
      }
    };

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      cancelPendingFrame();
    };

    const handleContextRestored = () => {
      contextLost = false;
      lastFrameTimeMs = performance.now();
      scheduleNextFrame();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const nextW = Math.max(Math.round(entry.contentRect.width), 1);
            const nextH = Math.max(Math.round(entry.contentRect.height), 1);
            camera.aspect = nextW / nextH;
            camera.updateProjectionMatrix();
            renderer.setSize(nextW, nextH, false);
          })
        : null;
    resizeObserver?.observe(container);

    if (!isPaused()) {
      scheduleNextFrame();
    }

    return () => {
      disposed = true;
      cancelPendingFrame();
      materialsRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      resizeObserver?.disconnect();
      disposeThreeObject(instance);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotspots, durationMs, camX, camY, camZ]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        ...style,
      }}
    />
  );
}
