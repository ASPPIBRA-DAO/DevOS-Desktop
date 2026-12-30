import { vi, beforeEach } from 'vitest';

/**
 * ASPPIBRA DevOS Desktop — Vitest Global Test Setup
 *
 * Fornece mocks estruturados e determinísticos para a camada nativa Tauri IPC
 * (@tauri-apps/api/core e @tauri-apps/api/event) sem interferir na integridade
 * dos testes de unidade puros.
 */

// Registro de manipuladores simulados de comandos IPC
export const ipcHandlers = new Map<string, (args: Record<string, unknown>) => unknown>();

// Registro de ouvintes simulados de eventos nativos (`storage://*`, etc.)
type SimulatedEventCallback = (event: { event: string; id: number; payload: unknown }) => void;
export const tauriEventListeners = new Map<string, Set<SimulatedEventCallback>>();

export function emitSimulatedTauriEvent(eventName: string, payload: unknown): void {
  const listeners = tauriEventListeners.get(eventName);
  if (!listeners) {
    return;
  }
  let id = 1;
  listeners.forEach((cb) => {
    cb({ event: eventName, id: id++, payload });
  });
}

// Configura mock padronizado do runtime Tauri v2 (`core`)
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: vi.fn(() => true),
  invoke: vi.fn(async (cmd: string, args: Record<string, unknown> = {}) => {
    const handler = ipcHandlers.get(cmd);
    if (handler) {
      return handler(args);
    }
    // Retorno padrão seguro para comandos não registrados em mock
    return null;
  }),
}));

// Configura mock padronizado de eventos nativos Tauri v2 (`event` — somente leitura `listen`)
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (eventName: string, handler: SimulatedEventCallback) => {
    let set = tauriEventListeners.get(eventName);
    if (!set) {
      set = new Set();
      tauriEventListeners.set(eventName, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }),
}));

beforeEach(() => {
  ipcHandlers.clear();
  tauriEventListeners.clear();
  vi.clearAllMocks();
});
