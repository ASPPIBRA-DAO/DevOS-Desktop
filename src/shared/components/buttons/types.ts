import type {
  ReactNode,
  ElementType,
  CSSProperties,
  HTMLAttributes,
  InputHTMLAttributes,
  ButtonHTMLAttributes,
} from 'react';
import type { CarbonVariant } from 'src/theme/native';

// ----------------------------------------------------------------------
// DEVOS NATIVE SKEUOMORPHISM BUTTONS — 4 OFFICIAL GEOMETRIES (4/4 COMPLETE)
//   1. SkeuoButton     — Botão horizontal ergonômico (texto + startIcon/endIcon + loading)
//   2. SkeuoIconButton — Botão 1:1 compacto de ação rápida apenas com ícone (+ badge)
//   3. SkeuoSegmented  — Trilho concêntrico de seleção mútua (R_in = R_out - pad)
//   4. SkeuoSwitch     — Interruptor físico tátil 3D de estado ON/OFF (7 silhuetas)
// ----------------------------------------------------------------------

export type SkeuoTone = 'emerald' | 'cyan' | 'gold' | 'indigo' | 'warning' | 'danger';

export type SkeuoActionTone = SkeuoTone | 'neutral';

export type SkeuoButtonVariant =
  | 'solid'
  | 'bezel'
  | 'outlined'
  | 'glass'
  | 'ghost'
  | 'keycap'
  | 'led-bar';

export type SkeuoLoadingPosition = 'center' | 'start';

// ----------------------------------------------------------------------
// Geometria #1: SkeuoButton Contracts (30px / 36px / 44px + Polimorfismo)
// ----------------------------------------------------------------------

export type SkeuoButtonSize = 'sm' | 'md' | 'lg';

export type SkeuoButtonShape = 'rounded' | 'pill';

export interface SkeuoButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> {
  /** Tag HTML ou componente de rota (`'button'`, `'a'`, `'span'`, `'label'`, `RouterLink`). */
  component?: ElementType;
  /** Destino quando renderizado como link (`<a>` ou `RouterLink`). */
  href?: string;
  target?: string;
  rel?: string;
  /** Modelo visual Skeuomorphic (`solid`, `bezel`, `outlined`, `glass`, `ghost`, `keycap`, `led-bar`). */
  variant?: SkeuoButtonVariant;
  /** Paleta de 7 tons (`gold`, `neutral`, `emerald`, `cyan`, `indigo`, `warning`, `danger`). */
  tone?: SkeuoActionTone;
  /** Escala geométrica (`sm: 30px`, `md: 36px`, `lg: 44px`). */
  size?: SkeuoButtonSize;
  /** Formato dos cantos (`rounded` concêntrico `8/10/12px` ou `pill` `9999px`). */
  shape?: SkeuoButtonShape;
  /** Expande para `width: 100%` (formulários de Auth, drawers e cards). */
  fullWidth?: boolean;
  /** Opcionalmente reveste a tecla (`bezel` / `keycap` / `led-bar`) com uma das 21 tramas SVG de carbono. */
  carbonVariant?: CarbonVariant;
  /** Ícone renderizado à esquerda do rótulo. */
  startIcon?: ReactNode;
  /** Ícone renderizado à direita do rótulo. */
  endIcon?: ReactNode;
  /** Rótulo alternativo caso `children` não seja informado. */
  label?: ReactNode;
  children?: ReactNode;
  /** Ativa spinner SVG nativo e bloqueia cliques (`aria-busy="true"`). */
  loading?: boolean;
  /** Posição do spinner (`center` trava largura exata sem layout shift; `start` substitui `startIcon`). */
  loadingPosition?: SkeuoLoadingPosition;
  /** Dica nativa (`title`) ao pairar o cursor. */
  tooltip?: string;
}

// ----------------------------------------------------------------------
// Geometria #2: SkeuoIconButton Contracts (1:1 Compacto: 28 / 32 / 36 / 44px)
// ----------------------------------------------------------------------

export type SkeuoIconButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export type SkeuoIconButtonShape = 'round' | 'square' | 'squircle';

export type SkeuoIconButtonVariant =
  | 'ghost'
  | 'bezel'
  | 'floating'
  | 'outlined'
  | 'glass'
  | 'solid'
  | 'keycap';

export type SkeuoTooltipPlacement = 'top' | 'bottom';

export type SkeuoStatusTone = 'emerald' | 'warning' | 'danger';

export interface SkeuoIconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> {
  /** Tag HTML ou componente (`'button'`, `'a'`, `'label'`, `'span'`, `RouterLink`). */
  component?: ElementType;
  href?: string;
  target?: string;
  rel?: string;
  /** Modelo visual Skeuomorphic (`ghost` padrão, `bezel`, `floating`, `outlined`, `glass`, `solid`, `keycap`). */
  variant?: SkeuoIconButtonVariant;
  /** Paleta de 7 tons (`neutral` padrão, `gold`, `emerald`, `cyan`, `indigo`, `warning`, `danger`). */
  tone?: SkeuoActionTone;
  /** Escala 1:1 (`xs: 28px`, `sm: 32px`, `md: 36px`, `lg: 44px`). */
  size?: SkeuoIconButtonSize;
  /** Silhueta 1:1 (`round` circular `50%`, `square` concêntrico `6/8/10/12px`, `squircle` `34%`). */
  shape?: SkeuoIconButtonShape;
  /** Opcionalmente reveste o corpo com uma das 21 tramas SVG oficiais de fibra de carbono. */
  carbonVariant?: CarbonVariant;
  /** Tooltip CSS nativo embutido (elimina dependência de Tooltip externo). */
  tooltip?: string;
  /** Direção de abertura do tooltip nativo (`top` ou `bottom`). */
  tooltipPlacement?: SkeuoTooltipPlacement;
  /** Exibe ponto luminoso (`true`) ou contador numérico (`> 99` vira `'99+'`) no canto superior direito. */
  badge?: number | string | boolean;
  /** Exibe ponto LED de status (`emerald`, `warning`, `danger`) no canto inferior direito (`AccountButton`). */
  statusTone?: SkeuoStatusTone;
  /** Estado ativo de barra de ferramentas (`aria-pressed`). */
  active?: boolean;
  /** Substitui o ícone central pelo spinner SVG nativo mantendo exatamente `W × H`. */
  loading?: boolean;
  /** Ícone central explícito (permite passar `<input type="file" hidden />` em `children` quando `component="label"`). */
  icon?: ReactNode;
  children?: ReactNode;
  /** Rótulo acessível para leitores de tela (`aria-label`, usa `tooltip` como fallback automático). */
  ariaLabel?: string;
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
