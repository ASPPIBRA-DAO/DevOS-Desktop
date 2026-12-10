import type { CSSProperties } from 'react';
import type { CometRibbonProps } from './types';

import React, { useRef, useMemo, useEffect } from 'react';

import { getNativeCarbonStyle } from 'src/theme/native';

import { CometRibbon, DEFAULT_COMET_MODULES, DEFAULT_COMET_STRINGS } from './comet-ribbon';

// ----------------------------------------------------------------------
// Componente React 100% Nativo — Liquid Comet Ribbon (Liquid Glass)
// ----------------------------------------------------------------------

export function CometRibbonView({
  progress = 0,
  modules = DEFAULT_COMET_MODULES,
  strings,
  scheme,
  glass = true,
  disableRim = false,
  borderRadius = 20,
  borderWidth = 1.5,
  carbonVariant,
  errorModuleId = null,
  errorMessage = null,
  onComplete,
  onError,
  onRetry,
  className,
  style,
  ...other
}: CometRibbonProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CometRibbon | null>(null);

  const onCompleteRef = useRef(onComplete);
  const onErrorRef = useRef(onError);
  const onRetryRef = useRef(onRetry);

  onCompleteRef.current = onComplete;
  onErrorRef.current = onError;
  onRetryRef.current = onRetry;

  useEffect(() => {
    const rootEl = rootRef.current;
    if (!rootEl) {
      return undefined;
    }

    const controller = new CometRibbon(rootEl, {
      modules,
      strings,
      onComplete: () => onCompleteRef.current?.(),
      onError: (detail) => onErrorRef.current?.(detail),
      onRetry: (detail) => onRetryRef.current?.(detail),
    });

    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, [modules, strings]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) {
      return;
    }

    if (errorModuleId) {
      controller.failModule(errorModuleId, errorMessage ?? undefined);
      return;
    }

    controller.clearError();
    controller.setProgress(progress);
  }, [progress, errorModuleId, errorMessage]);

  const carbonStyle = useMemo(
    () =>
      carbonVariant
        ? getNativeCarbonStyle({
            variant: carbonVariant,
            weaveSize: 5,
            gloss: 0.14,
            scheme: scheme ?? 'dark',
          })
        : undefined,
    [carbonVariant, scheme]
  );

  const liquidGlassVars = useMemo(
    () =>
      ({
        '--comet-radius': `${borderRadius}px`,
        '--comet-inner-radius': `${Math.max(0, borderRadius - 3)}px`,
        '--comet-rim-width': `${borderWidth}px`,
      }) as CSSProperties,
    [borderRadius, borderWidth]
  );

  const mergedClassName = ['devos-comet-ribbon', className ?? ''].filter(Boolean).join(' ');
  const initialText = modules[0]?.text ?? '';

  return (
    <div
      ref={rootRef}
      className={mergedClassName}
      data-component="comet-ribbon"
      data-phase="gold"
      data-complete="false"
      data-error="false"
      data-started={progress > 0 ? 'true' : 'false'}
      data-glass={glass ? 'true' : 'false'}
      data-rim={disableRim ? 'false' : 'true'}
      data-scheme={scheme}
      style={{ ...carbonStyle, ...liquidGlassVars, ...style }}
      {...other}
    >
      <div className="devos-comet-header">
        <span className="devos-comet-label" data-ref="label">
          {initialText}
        </span>
        <span className="devos-comet-pct" data-ref="pct" aria-hidden="true">
          0%
        </span>
      </div>

      <div
        className="devos-comet-stage"
        data-ref="stage"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
      >
        <div className="devos-comet-bloom" aria-hidden="true" />
        <div className="devos-comet-track">
          <div className="devos-comet-tail-clip">
            <div className="devos-comet-tail" data-ref="tail" />
          </div>
          <div className="devos-comet-rail" aria-hidden="true">
            <div className="devos-comet-head">
              <span className="devos-comet-spark devos-comet-spark--1" />
              <span className="devos-comet-spark devos-comet-spark--2" />
              <span className="devos-comet-spark devos-comet-spark--3" />
            </div>
          </div>
        </div>
      </div>

      <div className="devos-comet-footer">
        <ol className="devos-comet-mods" data-ref="mods" role="list">
          {modules.map((mod) => (
            <li
              key={mod.id}
              className="devos-comet-mod"
              data-mod={mod.id}
              data-state="pending"
            >
              <span className="devos-comet-mod-name">{mod.name}</span>
              <span className="devos-comet-sr">
                {` — ${(strings?.states ?? DEFAULT_COMET_STRINGS.states).pending}`}
              </span>
            </li>
          ))}
        </ol>
        <div className="devos-comet-footer-end">
          <button
            className="devos-comet-retry"
            data-ref="retry"
            data-state="progress"
            type="button"
            disabled
          >
            <span data-ref="retry-message">
              {`0 / ${modules.length} ${strings?.ready ?? DEFAULT_COMET_STRINGS.ready}`}
            </span>
            <span className="devos-comet-retry-action" data-ref="retry-action" hidden />
          </button>
        </div>
      </div>

      <span className="devos-comet-sr" data-ref="status" role="status" aria-live="polite" />
    </div>
  );
}
