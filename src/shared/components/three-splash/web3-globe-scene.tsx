/* eslint-disable react/no-unknown-property */
import type { Hotspot, GlobeConfig, Web3GlobeSceneProps } from './types';

import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { useRef, useMemo, useState, useEffect } from 'react';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';

import { themeConfig } from 'src/theme/theme-config';

// ----------------------------------------------------------------------
// Interfaces & Configurações do Globo Web3 (Identidade Binance Gold & Carbon)
// ----------------------------------------------------------------------

interface GeoFeatureCollection {
  features: unknown[];
}

const DEFAULT_CONFIG: Required<GlobeConfig> = {
  arcTime: 2000,
  arcLength: 0.4,
  maxRings: 8,
  globeColor: themeConfig.palette.grey[900],
  polygonColor: 'rgba(255, 255, 255, 0.7)',
};

const VISUAL_CONFIG = {
  ringSpeed: 2,
};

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
// Utilitários de Dispersão, Descarte WebGL e Marcadores Hexagonais HUD
// ----------------------------------------------------------------------

const seededRandom = (seed: number): number => {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
};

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

const createHexNode = (color: string): HTMLDivElement => {
  if (typeof document === 'undefined') {
    return {} as HTMLDivElement;
  }

  const wrapper = document.createElement('div');
  wrapper.style.cssText = `
    width:24px;
    height:24px;
    display:flex;
    align-items:center;
    justify-content:center;
    pointer-events:none;
  `;

  const hex = document.createElement('div');
  hex.style.cssText = `
    width:14px;
    height:14px;
    border:2px solid ${color};
    clip-path:polygon(25% 5%,75% 5%,100% 50%,75% 95%,25% 95%,0% 50%);
    box-shadow:0 0 8px ${color};
    position:relative;
  `;

  const center = document.createElement('div');
  center.style.cssText = `
    width:4px;
    height:4px;
    border-radius:50%;
    background:${color};
    position:absolute;
    top:50%;
    left:50%;
    transform:translate(-50%,-50%);
    box-shadow:0 0 6px ${color};
  `;

  hex.appendChild(center);
  wrapper.appendChild(hex);

  return wrapper;
};

// ----------------------------------------------------------------------
// Animação e Temporização Temporal no Frame Loop
// ----------------------------------------------------------------------

function GlobeAnimator({
  material,
  isPaused,
  durationMs,
  onProgress,
  onFinished,
}: {
  material: THREE.MeshPhongMaterial;
  isPaused: boolean;
  durationMs?: number;
  onProgress?: (progress: number) => void;
  onFinished?: () => void;
}) {
  const hasTriggeredRef = useRef(false);

  useFrame(({ clock }) => {
    if (isPaused) {
      return;
    }

    const t = clock.getElapsedTime();
    material.emissiveIntensity = 0.85 + Math.sin(t * 1.4) * 0.1;

    if (durationMs && onProgress) {
      const elapsed = t * 1000;
      const progress = Math.min(elapsed / durationMs, 1.0);
      onProgress(progress);

      if (progress >= 1.0 && !hasTriggeredRef.current) {
        hasTriggeredRef.current = true;
        onFinished?.();
      }
    }
  });

  return null;
}

// ----------------------------------------------------------------------
// Hook de Inicialização e Descarte do ThreeGlobe
// ----------------------------------------------------------------------

function useGlobeLogic(
  globe: any,
  geoData: GeoFeatureCollection | null,
  hotspots: Hotspot[],
  config: Required<GlobeConfig>
) {
  const material = useMemo(
    () =>
      new THREE.MeshPhongMaterial({
        color: new THREE.Color(config.globeColor),
        emissive: new THREE.Color(themeConfig.palette.grey[800]),
        shininess: 40,
        transparent: true,
        opacity: 0.96,
      }),
    [config.globeColor]
  );

  useEffect(() => {
    if (!globe) return () => { };
    globe.globeMaterial(material);
    return () => {
      material.dispose();
    };
  }, [globe, material]);

  useEffect(() => {
    if (!globe || !geoData) return () => { };

    globe
      .hexPolygonsData(geoData.features)
      .hexPolygonResolution(3)
      .hexPolygonMargin(0.6)
      .hexPolygonColor(() => config.polygonColor);

    globe
      .htmlElementsData(hotspots)
      .htmlLat((d: object) => (d as Hotspot).lat)
      .htmlLng((d: object) => (d as Hotspot).lng)
      .htmlAltitude(0.02)
      .htmlElement((d: object) =>
        createHexNode((d as Hotspot).color ?? themeConfig.palette.primary.light)
      );

    globe
      .ringsData(hotspots)
      .ringLat((d: object) => (d as Hotspot).lat)
      .ringLng((d: object) => (d as Hotspot).lng)
      .ringColor(() => (t: number) => `rgba(240,185,11,${1 - t})`)
      .ringMaxRadius(config.maxRings)
      .ringPropagationSpeed(VISUAL_CONFIG.ringSpeed)
      .ringRepeatPeriod((d: object) => 1200 + seededRandom((d as Hotspot).lat) * 800);

    return () => {
      globe.ringsData([]).hexPolygonsData([]).htmlElementsData([]);
    };
  }, [globe, geoData, hotspots, config]);

  return material;
}

// ----------------------------------------------------------------------
// Componente Principal da Cena do Globo Web3
// ----------------------------------------------------------------------

export function Web3GlobeScene({
  hotspots = HUBS,
  globeConfig,
  durationMs,
  onProgress,
  onFinished,
  style,
  className,
  cameraPosition = [0, 0, 380],
  autoRotateSpeed = 0.6,
}: Web3GlobeSceneProps) {
  // Estabiliza propriedades primitivas para evitar reconstrução do globo em re-renders do formulário
  const config = useMemo<Required<GlobeConfig>>(
    () => ({
      arcTime: globeConfig?.arcTime ?? DEFAULT_CONFIG.arcTime,
      arcLength: globeConfig?.arcLength ?? DEFAULT_CONFIG.arcLength,
      maxRings: globeConfig?.maxRings ?? DEFAULT_CONFIG.maxRings,
      globeColor: globeConfig?.globeColor ?? DEFAULT_CONFIG.globeColor,
      polygonColor: globeConfig?.polygonColor ?? DEFAULT_CONFIG.polygonColor,
    }),
    [
      globeConfig?.arcTime,
      globeConfig?.arcLength,
      globeConfig?.maxRings,
      globeConfig?.globeColor,
      globeConfig?.polygonColor,
    ]
  );

  const [isDocumentHidden, setIsDocumentHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );

  useEffect(() => {
    if (typeof document === 'undefined') {
      return () => { };
    }

    const handleVisibilityChange = () => {
      setIsDocumentHidden(document.hidden || document.visibilityState === 'hidden');
    };

    handleVisibilityChange();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const [sceneAssets, setSceneAssets] = useState<{
    globe: any;
    geoData: GeoFeatureCollection;
  } | null>(null);

  useEffect(() => {
    let isMounted = true;
    let instance: any = null;

    Promise.all([import('three-globe'), import('./data/world.json')]).then(
      ([globeMod, worldMod]) => {
        if (!isMounted) return;
        const ThreeGlobeClass = globeMod.default;
        instance = new ThreeGlobeClass();
        const geoData = (worldMod.default ?? worldMod) as unknown as GeoFeatureCollection;
        setSceneAssets({ globe: instance, geoData });
      }
    );

    return () => {
      isMounted = false;
      disposeThreeObject(instance);
    };
  }, []);

  const material = useGlobeLogic(
    sceneAssets?.globe ?? null,
    sceneAssets?.geoData ?? null,
    hotspots,
    config
  );

  return (
    <div
      data-testid="web3-globe-canvas-container"
      className={className}
      style={{
        width: '100%',
        height: '100%',
        position: 'absolute',
        top: 0,
        left: 0,
        overflow: 'hidden',
        ...style,
      }}
    >
      <Canvas
        dpr={[1, 1.5]}
        frameloop={isDocumentHidden ? 'never' : 'always'}
        gl={{ antialias: true, alpha: true, powerPreference: 'default' }}
      >
        <PerspectiveCamera makeDefault position={cameraPosition} fov={50} />

        <OrbitControls
          enableZoom={false}
          enablePan={false}
          autoRotate={!isDocumentHidden && autoRotateSpeed > 0}
          autoRotateSpeed={isDocumentHidden ? 0 : autoRotateSpeed}
          minPolarAngle={Math.PI / 2}
          maxPolarAngle={Math.PI / 2}
        />

        <ambientLight intensity={1.2} />
        <directionalLight position={[-300, 200, 300]} intensity={1.8} />
        <pointLight
          position={[200, 300, 200]}
          intensity={1.5}
          color={themeConfig.palette.primary.light}
        />

        {sceneAssets?.globe && <primitive object={sceneAssets.globe} />}
        {sceneAssets?.globe && (
          <GlobeAnimator
            material={material}
            isPaused={isDocumentHidden}
            durationMs={durationMs}
            onProgress={onProgress}
            onFinished={onFinished}
          />
        )}
      </Canvas>
    </div>
  );
}

export default Web3GlobeScene;