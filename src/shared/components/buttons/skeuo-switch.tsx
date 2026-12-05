import './skeuo-switch.css';

import type { SkeuoSwitchProps } from './types';

import React from 'react';

import { getNativeCarbonStyle } from 'src/theme/native';

// ----------------------------------------------------------------------
// Símbolos Vetoriais de 3 Camadas (Sulco Escuro + Halo + Núcleo com pathLength="1")
// ----------------------------------------------------------------------

const BLUETOOTH_GROOVE_PATH =
  'M202.884 13.3026C196.814 7.84601 188.099 6.46854 180.642 9.78694C173.182 13.1055 168.377 20.4983 168.377 28.6551V164.683L78.6175 75.0327C70.5431 66.9664 57.4523 66.9664 49.3779 75.0327C41.3037 83.0988 41.3037 96.1768 49.3779 104.243L159.813 214.548L49.3787 324.853C41.3045 332.919 41.3045 345.997 49.3787 354.063C57.453 362.129 70.5439 362.129 78.6182 354.063L168.377 264.413V400.441C168.377 408.598 173.182 415.99 180.642 419.309C188.099 422.629 196.814 421.251 202.884 415.794L306.262 322.847C310.618 318.931 313.105 313.35 313.105 307.495C313.105 301.639 310.618 296.06 306.262 292.142L219.958 214.548L306.262 136.954C310.618 133.037 313.105 127.457 313.105 121.602C313.105 115.746 310.618 110.166 306.262 106.249L202.884 13.3026ZM261.524 307.495L209.728 260.926V354.063L261.524 307.495ZM261.524 121.602L209.728 168.171V75.0327L261.524 121.602Z';

function BluetoothThreeLayerSvg() {
  return (
    <svg
      className="devos-skeuo-switch__svg devos-skeuo-switch__svg--bluetooth"
      viewBox="0 0 390 430"
      xmlns="http://www.w3.org/2000/svg"
      focusable="false"
    >
      <g className="devos-skeuo-switch__symbol">
        <path fillRule="evenodd" clipRule="evenodd" d={BLUETOOTH_GROOVE_PATH} />
        <circle cx="343" cy="215" r="30" />
        <circle cx="46" cy="215" r="30" />
      </g>

      <g className="devos-skeuo-switch__glow">
        <circle cx="343" cy="215" r="30" />
        <circle cx="46" cy="215" r="30" />
        <path
          pathLength={1}
          d="M188.5 213.5L189.5 29L291.5 122C200.028 205.699 151.078 251.942 64 340"
        />
        <path
          pathLength={1}
          d="M188.5 215.5L189.5 400L291.5 307C200.028 223.301 151.078 177.058 64 89"
        />
      </g>

      <g className="devos-skeuo-switch__core">
        <circle cx="343" cy="215" r="10" />
        <circle cx="46" cy="215" r="10" />
        <path
          pathLength={1}
          d="M188.5 213.5L189.5 29L291.5 122C200.028 205.699 151.078 251.942 64 340"
        />
        <path
          pathLength={1}
          d="M188.5 215.5L189.5 400L291.5 307C200.028 223.301 151.078 177.058 64 89"
        />
      </g>
    </svg>
  );
}

function PowerThreeLayerSvg() {
  return (
    <svg
      className="devos-skeuo-switch__svg devos-skeuo-switch__svg--power"
      viewBox="0 0 120 120"
      xmlns="http://www.w3.org/2000/svg"
      focusable="false"
    >
      <g className="devos-skeuo-switch__symbol">
        <path
          fill="none"
          strokeWidth="15"
          strokeLinecap="round"
          d="M 84 32 A 38 38 0 1 1 36 32"
        />
        <line x1="60" y1="16" x2="60" y2="58" strokeWidth="15" strokeLinecap="round" />
      </g>

      <g className="devos-skeuo-switch__glow">
        <path pathLength={1} d="M 84 32 A 38 38 0 1 1 36 32" />
        <line pathLength={1} x1="60" y1="16" x2="60" y2="58" />
      </g>

      <g className="devos-skeuo-switch__core">
        <path pathLength={1} d="M 84 32 A 38 38 0 1 1 36 32" />
        <line pathLength={1} x1="60" y1="16" x2="60" y2="58" />
      </g>
    </svg>
  );
}

// ----------------------------------------------------------------------
// Geometria #4 (Skeuomorphism): SkeuoSwitch (100% Nativo HTML5 + CSS + SVG)
// ----------------------------------------------------------------------

export function SkeuoSwitch({
  checked,
  defaultChecked,
  onChange,
  size = 'md',
  shape = 'square',
  tone = 'emerald',
  symbol = 'power',
  icon,
  children,
  carbonVariant,
  disabled = false,
  ariaLabel = 'Alternar interruptor físico',
  tooltip,
  wrapperClassName,
  wrapperStyle,
  className,
  ...other
}: SkeuoSwitchProps) {
  const customGraphic = icon ?? children;

  const innerCarbonStyle = carbonVariant
    ? getNativeCarbonStyle({
        variant: carbonVariant,
        weaveSize: 5,
        gloss: 0.16,
        scheme: 'dark',
      })
    : undefined;

  const rootClasses = [
    'devos-skeuo-switch',
    `devos-skeuo-switch--${size}`,
    shape !== 'square' ? `devos-skeuo-switch--${shape}` : '',
    `devos-skeuo-switch--tone-${tone}`,
    wrapperClassName ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <label
      data-component="skeuo-switch"
      data-zone="root"
      title={tooltip}
      className={rootClasses}
      style={wrapperStyle}
    >
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        defaultChecked={defaultChecked}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-checked={checked}
        className={['devos-skeuo-switch__input', className ?? ''].filter(Boolean).join(' ')}
        onChange={(event) => onChange?.(event.target.checked, event)}
        {...other}
      />

      <span className="devos-skeuo-switch__visual" aria-hidden="true">
        <span className="devos-skeuo-switch__background">
          <span className="devos-skeuo-switch__shine" />
        </span>

        <span className="devos-skeuo-switch__outer-glow" />

        <span className="devos-skeuo-switch__frame">
          <span className="devos-skeuo-switch__corner" />
          <span className="devos-skeuo-switch__inner" data-zone="body" style={innerCarbonStyle}>
            {customGraphic ? (
              <span className="devos-skeuo-switch__custom-icon">{customGraphic}</span>
            ) : symbol === 'bluetooth' ? (
              <BluetoothThreeLayerSvg />
            ) : (
              <PowerThreeLayerSvg />
            )}
          </span>
        </span>

        <span className="devos-skeuo-switch__noise" />
      </span>
    </label>
  );
}

export default SkeuoSwitch;
