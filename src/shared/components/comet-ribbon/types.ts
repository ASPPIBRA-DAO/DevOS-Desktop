import type { CSSProperties, HTMLAttributes } from 'react';
import type { CarbonVariant } from 'src/theme/native';

// ----------------------------------------------------------------------
// Contratos do Componente Nativo Liquid Comet Ribbon (Zero MUI)
// ----------------------------------------------------------------------

export type CometPhase = 'gold' | 'ssi';

export type CometModuleState = 'pending' | 'active' | 'done' | 'error';

export interface CometModuleConfig {
  id: string;
  name: string;
  weight: number;
  phase?: CometPhase;
  text: string;
  error?: string;
}

export interface CometRibbonStrings {
  ready: string;
  error: string;
  retry: string;
  retrying: string;
  modulesLabel: string;
  stageOf: (index: number, total: number) => string;
  states: Record<CometModuleState, string>;
}

export interface CometRibbonDetail {
  id: string;
  message?: string;
}

export interface CometRibbonOptions {
  modules?: readonly CometModuleConfig[];
  strings?: Partial<CometRibbonStrings>;
  onComplete?: () => void;
  onError?: (detail: CometRibbonDetail) => void;
  onRetry?: (detail: { id: string }) => void;
}

export interface CometRibbonProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onError'> {
  progress?: number;
  modules?: readonly CometModuleConfig[];
  strings?: Partial<CometRibbonStrings>;
  scheme?: 'light' | 'dark';
  glass?: boolean;
  disableRim?: boolean;
  borderRadius?: number;
  borderWidth?: number;
  carbonVariant?: CarbonVariant;
  errorModuleId?: string | null;
  errorMessage?: string | null;
  onComplete?: () => void;
  onError?: (detail: CometRibbonDetail) => void;
  onRetry?: (detail: { id: string }) => void;
  style?: CSSProperties;
}
