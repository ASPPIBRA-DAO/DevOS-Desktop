import './devos-footer.css';

import type { CSSProperties, ComponentPropsWithoutRef } from 'react';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------

export type DevOSFooterProps = Omit<ComponentPropsWithoutRef<'footer'>, 'children'> & {
  productName: string;
  version?: string;
  year?: number;
};

export function DevOSFooter({
  productName,
  version = '1.0.0',
  year = new Date().getFullYear(),
  className,
  style,
  ...other
}: DevOSFooterProps) {
  const glassClassName = getNativeLiquidGlassClassName({
    variant: 'crystal',
    relief: 'elevated',
    polished: true,
    className: className ? `devos-footer no-print ${className}` : 'devos-footer no-print',
  });

  const glassStyle: CSSProperties = {
    ...(getNativeLiquidGlassStyle({
      variant: 'crystal',
      relief: 'elevated',
      polished: true,
      borderRadius: 14,
      borderWidth: 1.5,
      rimGap: 3,
    }) as CSSProperties),
    ...style,
  };

  return (
    <footer role="contentinfo" className={glassClassName} style={glassStyle} {...other}>
      <div className="devos-footer__zone devos-footer__zone--left">
        <span className="devos-footer__brand">ASPPIBRA-DAO</span>
        <span className="devos-footer__separator" aria-hidden="true">
          ·
        </span>
        <span className="devos-footer__product">{productName}</span>
      </div>

      <div className="devos-footer__zone devos-footer__zone--center">
        <span className="devos-footer__copyright">{`© ${year} ASPPIBRA-DAO`}</span>
      </div>

      <div className="devos-footer__zone devos-footer__zone--right">
        <span className="devos-footer__version">{`v${version}`}</span>
      </div>
    </footer>
  );
}
