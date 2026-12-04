import '@fontsource-variable/public-sans';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow/800.css';
import '@fontsource/orbitron/400.css';
import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/600.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/orbitron/900.css';
import './global.css';

import React from 'react';
import ReactDOM from 'react-dom/client';

import {
  ensureSplashFontReady,
  initializeThemeBeforeBoot,
  initNativeSplashController,
} from 'src/shared/components/settings';

import { injectNativeThemeStyleSheet } from 'src/theme/native';

import { App } from './app/app';

// 1. Hidratação síncrona do esquema de cor ('light' | 'dark') e injeção 100% nativa das CSS Variables antes do boot
initializeThemeBeforeBoot();
injectNativeThemeStyleSheet();
initNativeSplashController();
void ensureSplashFontReady(150);

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Falha ao localizar elemento raiz #root no DOM.');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
