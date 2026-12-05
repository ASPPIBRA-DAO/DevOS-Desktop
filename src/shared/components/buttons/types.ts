import type { ReactNode, CSSProperties, InputHTMLAttributes } from 'react';
import type { CarbonVariant } from 'src/theme/native';

// ----------------------------------------------------------------------
// DEVOS NATIVE SKEUOMORPHISM BUTTONS — 4 OFFICIAL GEOMETRIES
//   1. SkeuoButton     — Botão horizontal ergonômico (texto + startIcon/endIcon + loading)
//   2. SkeuoIconButton — Botão 1:1 compacto de ação rápida apenas com ícone
//   3. SkeuoSegmented  — Trilho concêntrico de seleção mútua (R_in = R_out - inset)
//   4. SkeuoSwitch     — Interruptor físico tátil 3D de estado ON/OFF (5 silhuetas)
// ----------------------------------------------------------------------

export type SkeuoSwitchSize = 'sm' | 'md' | 'lg' | 'xl';

export type SkeuoSwitchShape = 'square' | 'round' | 'rect' | 'pill' | 'vertical';

export type SkeuoSwitchTone = 'emerald' | 'cyan' | 'gold' | 'indigo' | 'warning' | 'danger';

export type SkeuoSwitchSymbol = 'power' | 'bluetooth';

export interface SkeuoSwitchProps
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
  size?: SkeuoSwitchSize;
  /** Formato geométrico do chassi (`square`, `round`, `rect`, `pill` ou `vertical`). */
  shape?: SkeuoSwitchShape;
  /** Cor luminosa quando ativo (`emerald` verde nó, `cyan` info, `gold` institucional, `indigo`, `warning`, `danger`). */
  tone?: SkeuoSwitchTone;
  /** Símbolo vetorial de 3 camadas embutido (`power` ou `bluetooth`), ignorado se `icon` ou `children` for passado. */
  symbol?: SkeuoSwitchSymbol;
  /** Ícone ou conteúdo customizado renderizado no topo da tecla (`.devos-skeuo-switch__inner`). */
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
