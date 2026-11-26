import React from 'react';

import { Snackbar } from 'src/shared/components/snackbar';
import { MotionLazy } from 'src/shared/components/animate/motion-lazy';

import { ThemeProvider } from './theme-provider';
import { ErrorBoundary, GlobalErrorBoundary } from './error-boundary';

export interface AppProvidersProps {
  children: React.ReactNode;
}

/**
 * Composição dos provedores de contexto globais da aplicação DevOS Desktop.
 *
 * Arquitetura de proteção em dois níveis:
 * 1. `GlobalErrorBoundary` (externo): protege contra falhas catastróficas no próprio `ThemeProvider`.
 * 2. `ErrorBoundary` (interno): captura falhas da aplicação e renderiza `<ErrorView />` tematizado.
 */
export function AppProviders({ children }: AppProvidersProps) {
  return (
    <GlobalErrorBoundary>
      <ThemeProvider>
        <MotionLazy>
          <ErrorBoundary>
            {children}
            <Snackbar />
          </ErrorBoundary>
        </MotionLazy>
      </ThemeProvider>
    </GlobalErrorBoundary>
  );
}

export default AppProviders;
