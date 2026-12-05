import type { CarbonVariant } from 'src/theme/native';
import type { HardwareSwitchShape } from 'src/shared/components/buttons';

import React from 'react';

import { HardwareSwitch } from 'src/shared/components/buttons';

// ----------------------------------------------------------------------
// Tipos públicos do PowerButton (100% Nativo HTML5 — Zero dependências legadas)
// ----------------------------------------------------------------------

export type PowerButtonSize = 'sm' | 'md' | 'lg';
export type PowerButtonShape = HardwareSwitchShape;
export type PowerButtonVariant = 'emerald' | 'indigo' | 'gold' | 'cyan';

export interface PowerButtonProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  size?: PowerButtonSize;
  shape?: PowerButtonShape;
  variant?: PowerButtonVariant;
  carbonVariant?: CarbonVariant;
  disabled?: boolean;
  ariaLabel?: string;
  tooltip?: string;
}

export function PowerButton({
  checked,
  onChange,
  size = 'sm',
  shape = 'square',
  variant = 'emerald',
  carbonVariant,
  disabled = false,
  ariaLabel = 'Alternar energia do nó',
  tooltip,
}: PowerButtonProps) {
  return (
    <HardwareSwitch
      checked={checked}
      onChange={(nextChecked) => onChange(nextChecked)}
      size={size}
      shape={shape}
      tone={variant}
      symbol="power"
      carbonVariant={carbonVariant}
      disabled={disabled}
      ariaLabel={ariaLabel}
      tooltip={tooltip}
    />
  );
}

export default PowerButton;
