import type {
  CometModuleState,
  CometModuleConfig,
  CometRibbonDetail,
  CometRibbonStrings,
  CometRibbonOptions,
} from './types';

// ----------------------------------------------------------------------
// Constantes Padrão dos Módulos de Inicialização — DevOS Desktop
// ----------------------------------------------------------------------

export const DEFAULT_COMET_MODULES: readonly CometModuleConfig[] = [
  {
    id: 'sec',
    name: 'SEC',
    weight: 18,
    phase: 'gold',
    text: 'Validando ambiente de segurança…',
    error: 'Falha na segurança.',
  },
  {
    id: 'vault',
    name: 'VAULT',
    weight: 18,
    phase: 'gold',
    text: 'Verificando disponibilidade do cofre local…',
    error: 'Cofre indisponível.',
  },
  {
    id: 'wallets',
    name: 'WALLETS',
    weight: 18,
    phase: 'gold',
    text: 'Carregando gestão de carteiras e chaves…',
    error: 'Falha nas carteiras.',
  },
  {
    id: 'ssi',
    name: 'SSI',
    weight: 18,
    phase: 'ssi',
    text: 'Validando identidade auto-soberana (SSI)…',
    error: 'Falha na identidade SSI.',
  },
  {
    id: 'ipfs',
    name: 'IPFS',
    weight: 16,
    phase: 'gold',
    text: 'Verificando conectividade com a rede IPFS…',
    error: 'IPFS indisponível.',
  },
  {
    id: 'core',
    name: 'CORE',
    weight: 12,
    phase: 'gold',
    text: 'Preparando ambiente de operação…',
    error: 'Falha na inicialização.',
  },
];

export const DEFAULT_COMET_STRINGS: CometRibbonStrings = {
  ready: 'concluídas',
  error: 'ERRO',
  retry: '↻ TENTAR NOVAMENTE',
  retrying: 'verificando…',
  modulesLabel: 'Status dos módulos',
  stageOf: (index, total) => `Etapa ${index} de ${total}`,
  states: {
    pending: 'pendente',
    active: 'em andamento',
    done: 'concluído',
    error: 'falhou',
  },
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const isReducedMotionPreferred = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
};

let instanceCounter = 0;

interface ModuleRuntimeState {
  state: CometModuleState;
  fraction: number;
}

interface ModuleDomRefs {
  li: HTMLLIElement;
  sr: HTMLSpanElement;
}

interface CometDomRefs {
  label: HTMLElement;
  pct: HTMLElement;
  stage: HTMLElement;
  tail: HTMLElement;
  mods: HTMLElement;
  retry: HTMLButtonElement;
  retryMessage: HTMLElement;
  retryAction: HTMLElement;
  status: HTMLElement;
}

/**
 * Controlador imperativo 100% nativo do Liquid Comet Ribbon.
 * Opera diretamente sobre o DOM (inclusive em `#devos-initial-splash` pré-React)
 * sem depender de React, MUI ou scripts inline.
 */
export class CometRibbon {
  readonly root: HTMLElement;

  readonly modules: CometModuleConfig[];

  readonly strings: CometRibbonStrings;

  private readonly totalWeight: number;

  private readonly onCompleteCallback: (() => void) | null;

  private readonly onErrorCallback: ((detail: CometRibbonDetail) => void) | null;

  private readonly onRetryCallback: ((detail: { id: string }) => void) | null;

  private readonly refs: CometDomRefs;

  private readonly cache: Record<string, unknown> = {};

  private readonly moduleStates: Record<string, ModuleRuntimeState> = {};

  private readonly moduleElements: Record<string, ModuleDomRefs> = {};

  private readonly onRetryClick: () => void;

  private readonly onVisibilityChange: () => void;

  destroyed = false;

  pct = 0;

  private shownPct = 0;

  private lastMs = 140;

  private manualPct = 0;

  private completed = false;

  private errorId: string | null = null;

  private errorMessageText: string | null = null;

  private errorNotified = false;

  private settleCleanup: (() => void) | null = null;

  private retrying = false;

  private retryModuleId: string | null = null;

  constructor(root: HTMLElement, options: CometRibbonOptions = {}) {
    if (!root) {
      throw new Error('CometRibbon: elemento raiz não encontrado.');
    }

    this.root = root;
    const configuredModules = options.modules ?? DEFAULT_COMET_MODULES;
    if (!Array.isArray(configuredModules) || configuredModules.length === 0) {
      throw new Error('CometRibbon: informe ao menos um módulo.');
    }

    const moduleIds = new Set<string>();
    this.modules = configuredModules.map((mod) => {
      if (!mod || typeof mod.id !== 'string' || !mod.id.trim() || moduleIds.has(mod.id)) {
        throw new Error('CometRibbon: IDs de módulos inválidos ou duplicados.');
      }
      if (!Number.isFinite(mod.weight) || mod.weight <= 0) {
        throw new Error(`CometRibbon: peso inválido no módulo ${mod.id}.`);
      }
      moduleIds.add(mod.id);
      return { ...mod };
    });

    this.strings = {
      ...DEFAULT_COMET_STRINGS,
      ...options.strings,
      states: {
        ...DEFAULT_COMET_STRINGS.states,
        ...(options.strings?.states ?? {}),
      },
    };

    this.onCompleteCallback = options.onComplete ?? null;
    this.onErrorCallback = options.onError ?? null;
    this.onRetryCallback = options.onRetry ?? null;
    this.totalWeight = this.modules.reduce((sum, mod) => sum + mod.weight, 0) || 1;

    const queryRef = <T extends HTMLElement>(name: string): T => {
      const element = root.querySelector<T>(`[data-ref="${name}"]`);
      if (!element) {
        throw new Error(`CometRibbon: elemento obrigatório [data-ref="${name}"] ausente.`);
      }
      return element;
    };

    this.refs = {
      label: queryRef<HTMLElement>('label'),
      pct: queryRef<HTMLElement>('pct'),
      stage: queryRef<HTMLElement>('stage'),
      tail: queryRef<HTMLElement>('tail'),
      mods: queryRef<HTMLElement>('mods'),
      retry: queryRef<HTMLButtonElement>('retry'),
      retryMessage: queryRef<HTMLElement>('retry-message'),
      retryAction: queryRef<HTMLElement>('retry-action'),
      status: queryRef<HTMLElement>('status'),
    };

    const uid = ++instanceCounter;
    this.refs.label.id = `devos-comet-label-${uid}`;
    this.refs.stage.setAttribute('aria-labelledby', this.refs.label.id);
    this.refs.mods.setAttribute('aria-label', this.strings.modulesLabel);

    this.buildModules();

    this.onRetryClick = () => {
      if (this.destroyed || !this.errorId || this.retrying) {
        return;
      }
      const detail = { id: this.errorId };
      this.retrying = true;
      this.render();
      this.refs.status.setAttribute('aria-live', 'polite');
      this.refs.status.textContent = 'Nova tentativa iniciada. Verificando novamente.';
      this.emit('devos:retry', detail);
      this.onRetryCallback?.(detail);
    };

    this.refs.retry.addEventListener('click', this.onRetryClick);

    this.onVisibilityChange = () => {
      if (typeof document !== 'undefined') {
        this.root.dataset.paused = String(Boolean(document.hidden));
      }
    };

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      this.onVisibilityChange();
    }

    this.reset();
  }

  setProgress(value: number): void {
    if (this.destroyed || !Number.isFinite(value) || this.errorId !== null) {
      return;
    }

    this.manualPct = Math.max(this.manualPct, clamp(value, 0, 100));
    let cumulative = 0;

    for (const mod of this.modules) {
      const start = (cumulative * 100) / this.totalWeight;
      cumulative += mod.weight;
      const end = (cumulative * 100) / this.totalWeight;
      const state = this.moduleStates[mod.id];

      if (this.manualPct >= end - 1e-9) {
        state.state = 'done';
        state.fraction = 1;
      } else if (this.manualPct >= start) {
        state.state = 'active';
        state.fraction = (this.manualPct - start) / (end - start);
      } else {
        state.state = 'pending';
        state.fraction = 0;
      }
    }

    if (this.retryModuleId && this.moduleStates[this.retryModuleId]?.state === 'done') {
      this.retrying = false;
      this.retryModuleId = null;
    }

    this.render();
  }

  setModuleProgress(id: string, fraction: number): void {
    const state = this.moduleStates[id];
    if (this.destroyed || !state || !Number.isFinite(fraction)) {
      return;
    }
    if (state.state === 'done' || state.state === 'error') {
      return;
    }

    state.state = 'active';
    state.fraction = Math.max(state.fraction, clamp(fraction, 0, 1));
    this.render();
  }

  completeModule(id: string): void {
    const state = this.moduleStates[id];
    if (this.destroyed || !state || state.state === 'error') {
      return;
    }

    state.state = 'done';
    state.fraction = 1;

    if (this.retryModuleId === id) {
      this.retrying = false;
      this.retryModuleId = null;
    }

    this.render();
  }

  failModule(id: string, message?: string): void {
    const state = this.moduleStates[id];
    if (this.destroyed || !state || state.state === 'done') {
      return;
    }

    this.retrying = false;
    this.retryModuleId = null;
    state.state = 'error';
    this.errorId = id;
    this.errorMessageText = message || null;
    this.render();
  }

  clearError(): void {
    if (this.destroyed || !this.errorId) {
      return;
    }

    this.retryModuleId = this.errorId;
    this.moduleStates[this.errorId].state = 'active';
    this.errorId = null;
    this.errorMessageText = null;
    this.retrying = true;
    this.render();

    this.refs.status.setAttribute('aria-live', 'polite');
    this.refs.status.textContent = 'Nova tentativa iniciada. Verificando novamente.';
  }

  reset(): void {
    this.cancelSettle();
    this.completed = false;
    this.errorId = null;
    this.errorMessageText = null;
    this.retrying = false;
    this.retryModuleId = null;
    this.manualPct = 0;
    this.pct = 0;
    this.shownPct = 0;
    this.refs.stage.style.setProperty('--devos-ease-ms', '140ms');
    this.refs.stage.style.setProperty('--p', '0');

    for (const mod of this.modules) {
      this.moduleStates[mod.id] = { state: 'pending', fraction: 0 };
    }

    this.render();
  }

  destroy(): void {
    this.destroyed = true;
    this.cancelSettle();
    this.refs.retry.removeEventListener('click', this.onRetryClick);
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  private buildModules(): void {
    const doc = this.root.ownerDocument ?? globalThis.document;
    this.refs.mods.replaceChildren();

    for (const mod of this.modules) {
      const li = doc.createElement('li');
      li.className = 'devos-comet-mod';
      li.dataset.mod = mod.id;
      li.dataset.state = 'pending';

      const name = doc.createElement('span');
      name.className = 'devos-comet-mod-name';
      name.textContent = mod.name;

      const sr = doc.createElement('span');
      sr.className = 'devos-comet-sr';

      li.append(name, sr);
      this.refs.mods.append(li);
      this.moduleElements[mod.id] = { li, sr };
    }
  }

  private write<T>(key: string, value: T, apply: (val: T) => void): void {
    if (this.cache[key] === value) {
      return;
    }
    this.cache[key] = value;
    apply(value);
  }

  private emit(name: string, detail: unknown): void {
    if (typeof CustomEvent === 'function') {
      this.root.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
    }
  }

  render(): void {
    const { modules: mods, strings: str, refs, root } = this;
    const total = mods.length;
    const doneCount = mods.filter((mod) => this.moduleStates[mod.id].state === 'done').length;
    const allDone = doneCount === total;
    const hasError = this.errorId !== null;

    let currentIndex = total - 1;
    if (hasError) {
      currentIndex = mods.findIndex((mod) => mod.id === this.errorId);
    } else if (!allDone) {
      currentIndex = mods.findIndex((mod) => this.moduleStates[mod.id].state !== 'done');
    }

    const activeMod = mods[currentIndex];
    const weighted = mods.reduce((acc, mod) => {
      const state = this.moduleStates[mod.id];
      return acc + mod.weight * (state.state === 'done' ? 1 : state.fraction);
    }, 0);

    let nextPct = Math.round((weighted * 100) / this.totalWeight);
    nextPct = allDone ? 100 : Math.min(nextPct, 99);
    nextPct = Math.max(nextPct, this.pct);
    this.pct = nextPct;

    if (nextPct !== this.shownPct) {
      const delta = Math.abs(nextPct - this.shownPct);
      const ms = nextPct < this.shownPct ? 220 : Math.min(700, 120 + delta * 14);
      refs.stage.style.setProperty('--devos-ease-ms', `${ms}ms`);
      refs.stage.style.setProperty('--p', String(nextPct / 100));
      this.shownPct = nextPct;
      this.lastMs = ms;
    }

    const labelText = activeMod ? activeMod.text : '';
    const errMessage = hasError
      ? (this.errorMessageText ?? activeMod?.error ?? activeMod?.name ?? '')
      : '';

    let retryState: 'error' | 'complete' | 'retrying' | 'progress' = 'progress';
    if (hasError) {
      retryState = 'error';
    } else if (allDone) {
      retryState = 'complete';
    } else if (this.retrying) {
      retryState = 'retrying';
    }

    const progressCount = `${doneCount} / ${total}`;
    let retryMessage = `${progressCount} ${str.ready}`;
    if (retryState === 'error') {
      retryMessage = `${progressCount} ${str.error}`;
    } else if (retryState === 'retrying') {
      retryMessage = `${progressCount} ${str.retrying}`;
    }

    const retryAction = retryState === 'error' ? str.retry : '';

    this.write('pct', nextPct, (v) => {
      refs.pct.textContent = `${v}%`;
      refs.stage.setAttribute('aria-valuenow', String(v));
    });
    this.write('label', labelText, (v) => {
      refs.label.textContent = v;
      refs.label.title = v;
    });
    this.write('retry-state', retryState, (v) => {
      refs.retry.dataset.state = v;
    });
    this.write('retry-message', retryMessage, (v) => {
      refs.retryMessage.textContent = v;
      refs.retryMessage.title = v;
    });
    this.write('retry-action', retryAction, (v) => {
      refs.retryAction.textContent = v;
      refs.retryAction.hidden = !v;
    });
    this.write('retry-aria', `${retryMessage}${retryAction ? `. ${retryAction}` : ''}`, (v) => {
      refs.retry.setAttribute('aria-label', v);
    });
    this.write('retry-visible', true, () => {
      refs.retry.hidden = false;
    });
    this.write('retry-disabled', retryState !== 'error', (v) => {
      refs.retry.disabled = v;
    });
    this.write('phase', activeMod?.phase ?? 'gold', (v) => {
      root.dataset.phase = v;
    });
    this.write('complete', allDone, (v) => {
      root.dataset.complete = String(v);
    });
    this.write('error', hasError, (v) => {
      root.dataset.error = String(v);
    });
    this.write('started', nextPct > 0, (v) => {
      root.dataset.started = String(v);
    });
    this.write(
      'stage',
      `${currentIndex}|${doneCount}|${allDone}|${hasError}|${this.retrying}`,
      () => {
        let spoken: string;
        if (hasError) {
          spoken = `${doneCount} de ${total} módulos concluídos. ${str.error}: ${errMessage}`;
        } else if (allDone) {
          spoken = `${doneCount} de ${total} módulos ${str.ready}.`;
        } else if (this.retrying) {
          spoken = `${doneCount} de ${total} módulos concluídos. ${str.retrying}`;
        } else {
          spoken = `${str.stageOf(currentIndex + 1, total)}: ${labelText}`;
        }

        refs.status.setAttribute('aria-live', hasError ? 'assertive' : 'polite');
        refs.status.textContent = spoken;
        refs.stage.setAttribute('aria-valuetext', spoken);
      }
    );

    mods.forEach((mod, idx) => {
      const modState = this.moduleStates[mod.id].state;
      const displayState: CometModuleState =
        idx === currentIndex && !hasError && modState === 'pending' ? 'active' : modState;

      this.write(`mod:${mod.id}`, displayState, (v) => {
        const el = this.moduleElements[mod.id];
        el.li.dataset.state = v;
        el.sr.textContent = ` — ${str.states[v]}`;
      });
    });

    if (hasError && !this.errorNotified && this.errorId) {
      this.errorNotified = true;
      const detail: CometRibbonDetail = { id: this.errorId, message: errMessage };
      this.emit('devos:error', detail);
      this.onErrorCallback?.(detail);
    } else if (!hasError) {
      this.errorNotified = false;
    }

    if (allDone && !this.completed) {
      this.completed = true;
      this.whenSettled(() => {
        this.emit('devos:ready', {});
        this.onCompleteCallback?.();
      }, this.lastMs);
    }
  }

  private whenSettled(callback: () => void, ms: number): void {
    this.cancelSettle();
    const { tail } = this.refs;
    let fired = false;

    const fire = () => {
      if (fired) {
        return;
      }
      fired = true;
      this.cancelSettle();
      if (!this.destroyed) {
        callback();
      }
    };

    const onEnd = (event: TransitionEvent) => {
      if (event.target === tail && event.propertyName === 'transform') {
        fire();
      }
    };

    tail.addEventListener('transitionend', onEnd);
    const timer = setTimeout(fire, isReducedMotionPreferred() ? 0 : ms + 80);

    this.settleCleanup = () => {
      tail.removeEventListener('transitionend', onEnd);
      clearTimeout(timer);
    };
  }

  private cancelSettle(): void {
    if (this.settleCleanup) {
      this.settleCleanup();
      this.settleCleanup = null;
    }
  }
}
