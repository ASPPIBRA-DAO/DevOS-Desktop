import React, { Component, type ReactNode } from 'react';

import { ErrorView } from '../pages/error-view';

// ----------------------------------------------------------------------

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Fronteira interna de erro montada DENTRO do `<ThemeProvider>`.
 * Renderiza `<ErrorView />` utilizando toda a infraestrutura do Theme System institucional.
 */
export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('DevOS Desktop — Uncaught render error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      return <ErrorView error={this.state.error} resetErrorBoundary={this.handleReset} />;
    }

    return this.props.children;
  }
}

export const ThemeErrorBoundary = ErrorBoundary;

/**
 * Fronteira externa global montada FORA do `<ThemeProvider>`.
 * Garante resiliência caso o próprio `ThemeProvider` ou `I18nProvider` falhe na inicialização,
 * renderizando um fallback HTML/CSS autossuficiente na identidade Carbono & Ouro Institucional.
 */
export class GlobalErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('DevOS Desktop — Fatal Global Provider error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          data-testid="global-error-fallback"
          style={{
            minHeight: '100vh',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            backgroundColor: 'var(--palette-background-default, rgb(11 14 17))',
            color: 'var(--palette-text-primary, rgb(234 236 239))',
            fontFamily:
              'var(--font-primary, "Public Sans Variable", -apple-system, BlinkMacSystemFont, sans-serif)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              maxWidth: '480px',
              padding: '32px',
              borderRadius: '16px',
              backgroundColor: 'var(--surfaces-primary, rgb(30 35 41))',
              border: '1px solid var(--borders-institutional, rgba(240, 185, 11, 0.34))',
            }}
          >
            <h1
              style={{
                margin: '0 0 12px',
                fontSize: '20px',
                fontWeight: 800,
                color: 'var(--palette-primary-main, rgb(240 185 11))',
              }}
            >
              Falha Crítica na Inicialização Visual
            </h1>
            <p
              style={{
                margin: '0 0 20px',
                fontSize: '14px',
                lineHeight: 1.5,
                opacity: 0.85,
              }}
            >
              {this.state.error?.message ||
                'Não foi possível inicializar os provedores visuais da sessão.'}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              style={{
                padding: '10px 20px',
                borderRadius: '8px',
                border: 'none',
                fontWeight: 700,
                cursor: 'pointer',
                backgroundColor: 'var(--palette-primary-main, rgb(240 185 11))',
                color: 'var(--palette-primary-contrastText, rgb(30 35 41))',
              }}
            >
              Tentar Novamente
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
