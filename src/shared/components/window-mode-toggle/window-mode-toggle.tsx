import './window-mode-toggle.css';

import { useState, useEffect, useCallback } from 'react';

import { isTauriDesktop } from 'src/platform/tauri/core/invoke';
import { WindowBridge } from 'src/platform/tauri/window/window-bridge';

// ----------------------------------------------------------------------
// Botão de Controle de Janela 100% Nativo — Tela Cheia ⇄ Modo Janela
// ----------------------------------------------------------------------

export function WindowModeToggle() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isDesktop = isTauriDesktop();

  const syncState = useCallback(async () => {
    if (!isDesktop) {
      return;
    }
    const fs = await WindowBridge.isFullscreen();
    setIsFullscreen(fs);
  }, [isDesktop]);

  useEffect(() => {
    if (!isDesktop || typeof window === 'undefined') {
      return undefined;
    }

    void syncState();
    const interval = setInterval(() => {
      void syncState();
    }, 1500);

    // Atalho global [F11] para alternar tela cheia nativa
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F11') {
        event.preventDefault();
        void WindowBridge.toggleFullscreen().then((next) => setIsFullscreen(next));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearInterval(interval);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDesktop, syncState]);

  const handleToggle = async () => {
    const next = await WindowBridge.toggleFullscreen();
    setIsFullscreen(next);
  };

  if (!isDesktop) {
    return null;
  }

  const label = isFullscreen
    ? 'Reduzir para Janela Normal [F11]'
    : 'Expandir para Tela Cheia [F11]';

  const buttonClassName = isFullscreen
    ? 'devos-window-toggle devos-window-toggle--fullscreen no-print'
    : 'devos-window-toggle no-print';

  return (
    <button
      type="button"
      className={buttonClassName}
      onClick={() => void handleToggle()}
      data-testid="window-mode-toggle-btn"
      aria-label={label}
      aria-pressed={isFullscreen}
      title={label}
    >
      {isFullscreen ? (
        <>
          <svg
            className="devos-window-toggle__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="8" y="8" width="13" height="13" rx="2" />
            <path d="M5 16H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1" />
          </svg>
          <span>Modo Janela</span>
        </>
      ) : (
        <>
          <svg
            className="devos-window-toggle__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
          </svg>
          <span>Tela Cheia</span>
        </>
      )}
    </button>
  );
}
