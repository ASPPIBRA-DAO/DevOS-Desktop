import type { ReactNode, CSSProperties, HTMLAttributes, InputHTMLAttributes } from 'react';
import type { CarbonVariant } from 'src/theme/native';

// ----------------------------------------------------------------------
// DEVOS NATIVE SKEUOMORPHISM BUTTONS — 4 OFFICIAL GEOMETRIES
//   1. SkeuoButton     — Botão horizontal ergonômico (texto + startIcon/endIcon + loading)
//   2. SkeuoIconButton — Botão 1:1 compacto de ação rápida apenas com ícone
//   3. SkeuoSegmented  — Trilho concêntrico de seleção mútua (R_in = R_out - pad)
//   4. SkeuoSwitch     — Interruptor físico tátil 3D de estado ON/OFF (7 silhuetas)
// ----------------------------------------------------------------------

export type SkeuoTone = 'emerald' | 'cyan' | 'gold' | 'indigo' | 'warning' | 'danger';

// ----------------------------------------------------------------------
// Geometria #4: SkeuoSwitch Contracts
// ----------------------------------------------------------------------

export type SkeuoSwitchSize = 'sm' | 'md' | 'lg' | 'xl';

export type SkeuoSwitchShape =
  | 'square'
  | 'round'
  | 'rect'
  | 'pill'
  | 'vertical'
  | 'diamond'
  | 'squircle';

export type SkeuoSwitchTone = SkeuoTone;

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
  /** Formato geométrico do chassi (`square`, `round`, `rect`, `pill`, `vertical`, `diamond` ou `squircle`). */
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

// ----------------------------------------------------------------------
// Geometria #3: SkeuoSegmented Contracts (Concentric Track: R_in = R_out - pad)
// ----------------------------------------------------------------------

export type SkeuoSegmentedSize = 'sm' | 'md' | 'lg';

export type SkeuoSegmentedTone = SkeuoTone;

export type SkeuoSegmentedVariant =
  | 'classic'
  | 'bezel-led'
  | 'keycap'
  | 'pill-glass'
  | 'neon-rail'
  | 'icon-dock';

export type SkeuoSegmentedOrientation = 'horizontal' | 'vertical';

export type SkeuoSegmentedSemantics = 'filter' | 'tabs';

export interface SkeuoSegmentedItem<T extends string = string> {
  /** Identificador único da opção. */
  value: T;
  /** Rótulo textual (usado como `aria-label` e tooltip na variante `icon-dock`). */
  label: string;
  /** Ícone opcional renderizado antes do rótulo (ou centralizado em `icon-dock`). */
  icon?: ReactNode;
  /** Contador ou selo compacto exibido à direita do rótulo. */
  badge?: ReactNode;
  /** Atalho de teclado informativo renderizado em `<kbd>` (`var(--font-monospace)`). */
  shortcut?: string;
  /** Desabilita individualmente a opção, pulando-a na navegação por setas. */
  disabled?: boolean;
  /** Tooltip customizado opcional (sobrepõe `label` em `icon-dock` ou adiciona `title` nos demais). */
  tooltip?: string;
}

export interface SkeuoSegmentedProps<T extends string = string>
  extends Omit<HTMLAttributes<HTMLDivElement>, 'onChange' | 'defaultValue'> {
  /** Lista ordenada de opções do trilho concêntrico. */
  items: ReadonlyArray<SkeuoSegmentedItem<T>>;
  /** Valor ativo (modo controlado). */
  value?: T;
  /** Valor inicial (modo não-controlado). */
  defaultValue?: T;
  /** Callback disparado ao selecionar uma opção diferente da atual. */
  onChange?: (value: T) => void;
  /** Tom luminoso semântico (`emerald`, `cyan`, `gold`, `indigo`, `warning`, `danger`). */
  tone?: SkeuoSegmentedTone;
  /** Revestimento tátil do trilho e cursor (`classic`, `bezel-led`, `keycap`, `pill-glass`, `neon-rail`, `icon-dock`). */
  variant?: SkeuoSegmentedVariant;
  /** Escala concêntrica (`sm: 10/8px`, `md: 12/9px`, `lg: 14/10px`). */
  size?: SkeuoSegmentedSize;
  /** Eixo do trilho (`horizontal` ou `vertical`). */
  orientation?: SkeuoSegmentedOrientation;
  /** Mede largura real de cada item via `ResizeObserver` quando os rótulos têm tamanhos variados. */
  fluid?: boolean;
  /** Semântica WAI-ARIA (`filter` -> `radiogroup`/`radio`, `tabs` -> `tablist`/`tab`). */
  semantics?: SkeuoSegmentedSemantics;
  /** Opcionalmente reveste o cursor ativo (`.devos-skeuo-segmented__thumb`) com uma das 21 tramas SVG de carbono. */
  carbonVariant?: CarbonVariant;
  /** Rótulo acessível do grupo (`aria-label`). */
  ariaLabel?: string;
}
