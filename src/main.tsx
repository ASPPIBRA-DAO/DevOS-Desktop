import {
  ensureSplashFontReady,
  initializeThemeBeforeBoot,
  initNativeSplashController,
} from 'src/shared/components/settings/native-boot-splash';

import { injectNativeThemeStyleSheet } from 'src/theme/native';

// 1. Hidratação síncrona do esquema de cor, CSS Variables nativas e Liquid Comet Ribbon antes do bundle React/MUI/3D
initializeThemeBeforeBoot();
injectNativeThemeStyleSheet();
initNativeSplashController();
void ensureSplashFontReady(150);

// 2. Carregamento assíncrono em módulo único para manter a 1ª tela fluida desde o primeiro frame
void import('./app/mount')
  .then(({ mountApp }) => mountApp())
  .catch((error) => {
    console.error('[DevOS Boot] Falha crítica ao montar aplicação React:', error);
  });
