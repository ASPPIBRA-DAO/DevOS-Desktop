import type { ReactNode, CSSProperties, InputHTMLAttributes } from 'react';
import type { CarbonVariant } from 'src/theme/native';

// ----------------------------------------------------------------------
// DEVOS NATIVE BUTTONS — SHARED CONTRACTS
// ----------------------------------------------------------------------

export type HardwareSwitchSize = 'sm' | 'md' | 'lg' | 'xl';

export type HardwareSwitchShape = 'square' | 'round';

export type HardwareSwitchTone = 'emerald' | 'cyan' | 'gold' | 'indigo' | 'warning' | 'danger';

export type HardwareSwitchSymbol = 'power' | 'bluetooth';

export interface HardwareSwitchProps
  extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'size' | 'type' | 'onChange' | 'checked' | 'defaultChecked'
  > {
  /** Estado ligado/desligado (controlado). */
  checked?: boolean;
  /** Estado inicial (não-controlado). */
  defaultChecked?: boolean;
  /** Callback disparado ao alternar o interruptor. */
  onChange?: (checked: boolean, event: React.ChangeEvent<HTMLInputElement>) => void;
  /** Escala geométrica proporcional (`sm: 40px`, `md: 64px`, `lg: 96px`, `xl: 154px`). */
  size?: HardwareSwitchSize;
  /** Formato geométrico do chassi (`square` quadrado concêntrico ou `round` circular concêntrico). */
  shape?: HardwareSwitchShape;
  /** Cor luminosa quando ativo (`emerald` verde nó, `cyan` info, `gold` institucional, `indigo`, `warning`, `danger`). */
  tone?: HardwareSwitchTone;
  /** Símbolo vetorial de 3 camadas embutido (`power` ou `bluetooth`), ignorado se `icon` ou `children` for passado. */
  symbol?: HardwareSwitchSymbol;
  /** Ícone ou conteúdo customizado renderizado no topo da tecla (`.devos-hw-switch__inner`). */
  icon?: ReactNode;
  children?: ReactNode;
  /** Opcionalmente reveste o topo da tecla com uma das 21 tramas SVG oficiais de fibra de carbono. */
  carbonVariant?: CarbonVariant;
  /** Rótulo de acessibilidade para leitores de tela (`aria-label`). */
  ariaLabel?: string;
  /** Dica nativa (`title`) exibida ao pairar o cursor. */
  tooltip?: string;
  /** Classes extras no container `<label>` raiz. */
  wrapperClassName?: string;
  /** Estilos inline extras no container `<label>` raiz. */
  wrapperStyle?: CSSProperties;
}
