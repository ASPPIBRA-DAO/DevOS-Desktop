import type { BoxProps } from '@mui/material/Box';

import { varAlpha } from 'minimal-shared/utils';
import React, { useMemo, useState, useEffect } from 'react';

import Box from '@mui/material/Box';

import {
  Web3GlobeScene,
  isWebGLAvailable,
  isReducedMotionPreferred,
} from 'src/shared/components/three-splash';

// ----------------------------------------------------------------------

const DEFAULT_CAMERA_POSITION: [number, number, number] = [0, 0, 320];

const FULLSCREEN_SCENE_STYLE: React.CSSProperties = {
  width: '100%',
  height: '100%',
};

export type AuthGlobeBackgroundProps = BoxProps & {
  disabled?: boolean;
  autoRotateSpeed?: number;
  cameraPosition?: [number, number, number];
};

export function AuthGlobeBackground({
  disabled = false,
  autoRotateSpeed = 0.5,
  cameraPosition = DEFAULT_CAMERA_POSITION,
  sx,
  ...other
}: AuthGlobeBackgroundProps) {
  const [canRender3D, setCanRender3D] = useState(false);
  const [isWindowVisible, setIsWindowVisible] = useState(true);

  useEffect(() => {
    if (disabled || !isWebGLAvailable()) {
      setCanRender3D(false);
      return () => { };
    }

    const updateMotionPreference = () => {
      setCanRender3D(!isReducedMotionPreferred());
    };

    updateMotionPreference();

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    mediaQuery?.addEventListener?.('change', updateMotionPreference);

    return () => {
      mediaQuery?.removeEventListener?.('change', updateMotionPreference);
    };
  }, [disabled]);

  useEffect(() => {
    if (typeof document === 'undefined') return () => { };

    const handleVisibilityChange = () => {
      setIsWindowVisible(document.visibilityState === 'visible');
    };

    handleVisibilityChange();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const [camX, camY, camZ] = cameraPosition;
  const stableCameraPosition = useMemo<[number, number, number]>(
    () => [camX, camY, camZ],
    [camX, camY, camZ]
  );

  if (!canRender3D) {
    return null;
  }

  return (
    <Box
      data-testid="auth-globe-background"
      sx={[
        {
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
          /**
           * Vinheta radial de iluminação Web3:
           * Mantém o globo visível ao redor do card central
           * e funde suavemente as bordas com o fundo reativo (Light/Dark) do DevOS.
           */
          '&::after': (theme) => ({
            content: '""',
            position: 'absolute',
            inset: 0,
            background: `radial-gradient(circle at 50% 50%, ${varAlpha(theme.vars.palette.background.defaultChannel, 0.25)} 0%, ${varAlpha(theme.vars.palette.background.defaultChannel, 0.72)} 65%, ${theme.vars.palette.background.default} 100%)`,
            pointerEvents: 'none',
          }),
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...other}
    >
      <Web3GlobeScene
        cameraPosition={stableCameraPosition}
        autoRotateSpeed={isWindowVisible ? autoRotateSpeed : 0}
        style={FULLSCREEN_SCENE_STYLE}
      />
    </Box>
  );
}