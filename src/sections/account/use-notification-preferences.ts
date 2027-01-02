import type { UserAccountData } from './use-account';
import type { NotificationPreferences } from 'src/platform/tauri/contracts/identity-contracts';

import * as z from 'zod';
import { useEffect, useCallback, useSyncExternalStore } from 'react';

// ----------------------------------------------------------------------
// Constantes e Schema Estrito (Zero PII / Privacy-by-Default)
// ----------------------------------------------------------------------

export const NOTIFICATION_PREFERENCES_STORAGE_KEY = 'devos:notification-preferences:v1';
export const MAX_NOTIFICATION_PREFS_BYTES = 4 * 1024;

export const NotificationPreferencesSchema = z
  .object({
    email_notifications: z.boolean(),
    sms_notifications: z.boolean(),
    whatsapp_notifications: z.boolean(),
    push_notifications: z.boolean(),
    activity_comments: z.boolean(),
    activity_transactions: z.boolean(),
    security_alerts: z.boolean(),
  })
  .strict();

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  email_notifications: false,
  sms_notifications: false,
  whatsapp_notifications: false,
  push_notifications: false,
  activity_comments: false,
  activity_transactions: true,
  security_alerts: true,
};

export type ParseNotificationPreferencesResult =
  | { status: 'missing' }
  | { status: 'valid'; data: NotificationPreferences }
  | { status: 'invalid'; reason: string };

export type BrowserPushPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export type ChannelReadinessSeverity = 'success' | 'warning' | 'error' | 'info';

export interface ChannelReadinessInfo {
  ready: boolean;
  needsContact: boolean;
  statusLabel: string;
  severity: ChannelReadinessSeverity;
}

export type NotificationChannelKey =
  | 'email_notifications'
  | 'sms_notifications'
  | 'whatsapp_notifications'
  | 'push_notifications';

export type NotificationChannelsReadiness = Record<NotificationChannelKey, ChannelReadinessInfo>;

// ----------------------------------------------------------------------
// Helpers Puros de Sanitização, Permissão Push e Prontidão de Canais
// ----------------------------------------------------------------------

function getSafeStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getUtf8ByteLength(input: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input).length;
  }
  return input.length;
}

export function parseNotificationPreferences(
  raw: string | null
): ParseNotificationPreferencesResult {
  if (raw === null || raw.trim().length === 0) {
    return { status: 'missing' };
  }

  if (getUtf8ByteLength(raw) > MAX_NOTIFICATION_PREFS_BYTES) {
    return {
      status: 'invalid',
      reason: 'O registro de preferências excede o limite máximo permitido de 4 KB.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      status: 'invalid',
      reason: 'Formato JSON corrompido ou inválido nas preferências de notificação.',
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      status: 'invalid',
      reason: 'Estrutura de preferências inválida (esperado objeto JSON).',
    };
  }

  const validation = NotificationPreferencesSchema.safeParse(parsed);
  if (!validation.success) {
    return {
      status: 'invalid',
      reason:
        validation.error.issues[0]?.message ||
        'Esquema de preferências de notificação inválido ou contém campos não autorizados.',
    };
  }

  return {
    status: 'valid',
    data: validation.data,
  };
}

export function getBrowserPushPermission(): BrowserPushPermission {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }

  try {
    const perm = Notification.permission;
    if (perm === 'granted' || perm === 'denied' || perm === 'default') {
      return perm;
    }
    return 'unsupported';
  } catch {
    return 'unsupported';
  }
}

export async function requestBrowserPushPermission(): Promise<BrowserPushPermission> {
  const current = getBrowserPushPermission();
  if (current !== 'default') {
    return current;
  }

  try {
    const requested = await Notification.requestPermission();
    if (requested === 'granted' || requested === 'denied' || requested === 'default') {
      return requested;
    }
    return getBrowserPushPermission();
  } catch {
    return getBrowserPushPermission();
  }
}

export function getNotificationChannelReadiness(
  user: Pick<UserAccountData, 'email' | 'phoneNumber'> | null | undefined,
  pushPermission: BrowserPushPermission
): NotificationChannelsReadiness {
  const trimmedEmail = user?.email?.trim() || '';
  const hasValidEmail = trimmedEmail.length > 0 && trimmedEmail.includes('@');

  const rawPhone = user?.phoneNumber?.trim() || '';
  const phoneDigits = rawPhone.replace(/\D/g, '');
  const hasValidPhone = phoneDigits.length >= 10;

  const emailReadiness: ChannelReadinessInfo = hasValidEmail
    ? {
        ready: true,
        needsContact: false,
        statusLabel: 'E-mail configurado em Identidade Civil e pronto para alertas.',
        severity: 'success',
      }
    : {
        ready: false,
        needsContact: true,
        statusLabel: 'Cadastre um e-mail na aba Identidade Civil para habilitar este canal.',
        severity: 'warning',
      };

  const smsReadiness: ChannelReadinessInfo = hasValidPhone
    ? {
        ready: true,
        needsContact: false,
        statusLabel:
          'Telefone vinculado para alertas emergenciais (2FA utiliza exclusivamente TOTP local).',
        severity: 'success',
      }
    : {
        ready: false,
        needsContact: true,
        statusLabel:
          'Cadastre um telefone em Identidade Civil para alertas SMS (2FA usa exclusivamente TOTP local).',
        severity: 'warning',
      };

  const whatsappReadiness: ChannelReadinessInfo = hasValidPhone
    ? {
        ready: true,
        needsContact: false,
        statusLabel: 'Telefone configurado em Identidade Civil para comunicados institucionais.',
        severity: 'success',
      }
    : {
        ready: false,
        needsContact: true,
        statusLabel:
          'Cadastre seu telefone/WhatsApp na aba Identidade Civil para habilitar este canal.',
        severity: 'warning',
      };

  let pushReadiness: ChannelReadinessInfo;
  switch (pushPermission) {
    case 'granted':
      pushReadiness = {
        ready: true,
        needsContact: false,
        statusLabel: 'Permissão concedida para notificações nativas em tempo real.',
        severity: 'success',
      };
      break;
    case 'denied':
      pushReadiness = {
        ready: false,
        needsContact: false,
        statusLabel:
          'Permissão bloqueada no navegador/sistema. Libere as notificações nas configurações do sistema.',
        severity: 'error',
      };
      break;
    case 'default':
      pushReadiness = {
        ready: false,
        needsContact: false,
        statusLabel: 'Permissão pendente — será solicitada ao ativar este canal.',
        severity: 'info',
      };
      break;
    default:
      pushReadiness = {
        ready: false,
        needsContact: false,
        statusLabel: 'Notificações Push não são suportadas neste ambiente de execução.',
        severity: 'warning',
      };
      break;
  }

  return {
    email_notifications: emailReadiness,
    sms_notifications: smsReadiness,
    whatsapp_notifications: whatsappReadiness,
    push_notifications: pushReadiness,
  };
}

// ----------------------------------------------------------------------
// Store Reativa (useSyncExternalStore) e Isolamento de Sessão
// ----------------------------------------------------------------------

interface NotificationPreferencesStoreState {
  preferences: NotificationPreferences;
  isLoaded: boolean;
  storageWarning: string | null;
}

let storeState: NotificationPreferencesStoreState = {
  preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },
  isLoaded: false,
  storageWarning: null,
};

const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function getStoreSnapshot(): NotificationPreferencesStoreState {
  return storeState;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadNotificationPreferences(): NotificationPreferences {
  const storage = getSafeStorage();
  if (!storage) {
    storeState = {
      preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      isLoaded: true,
      storageWarning: null,
    };
    notify();
    return storeState.preferences;
  }

  let raw: string | null = null;
  try {
    raw = storage.getItem(NOTIFICATION_PREFERENCES_STORAGE_KEY);
  } catch {
    storeState = {
      preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      isLoaded: true,
      storageWarning:
        'Armazenamento local indisponível. Aplicando preferências padrão (Privacy-by-Default).',
    };
    notify();
    return storeState.preferences;
  }

  const parsed = parseNotificationPreferences(raw);

  if (parsed.status === 'valid') {
    storeState = {
      preferences: { ...parsed.data },
      isLoaded: true,
      storageWarning: null,
    };
    notify();
    return storeState.preferences;
  }

  if (parsed.status === 'invalid') {
    try {
      storage.removeItem(NOTIFICATION_PREFERENCES_STORAGE_KEY);
    } catch {
      // Limpeza best-effort de payload inválido
    }
    storeState = {
      preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      isLoaded: true,
      storageWarning:
        'Preferências locais anteriores estavam corrompidas ou inválidas e foram restauradas para o padrão seguro.',
    };
    notify();
    return storeState.preferences;
  }

  storeState = {
    preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },
    isLoaded: true,
    storageWarning: null,
  };
  notify();
  return storeState.preferences;
}

export function persistNotificationPreferences(
  next: NotificationPreferences
): NotificationPreferences {
  const validated = NotificationPreferencesSchema.parse(next);

  const sanitized: NotificationPreferences = {
    email_notifications: validated.email_notifications,
    sms_notifications: validated.sms_notifications,
    whatsapp_notifications: validated.whatsapp_notifications,
    push_notifications: validated.push_notifications,
    activity_comments: validated.activity_comments,
    activity_transactions: validated.activity_transactions,
    security_alerts: validated.security_alerts,
  };

  const storage = getSafeStorage();
  if (!storage) {
    throw new Error('Armazenamento local indisponível para salvar as preferências de notificação.');
  }

  storage.setItem(NOTIFICATION_PREFERENCES_STORAGE_KEY, JSON.stringify(sanitized));

  storeState = {
    preferences: sanitized,
    isLoaded: true,
    storageWarning: null,
  };
  notify();

  return sanitized;
}

export function resetNotificationPreferencesStore(): void {
  storeState = {
    preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },
    isLoaded: false,
    storageWarning: null,
  };
  notify();
}

export function useNotificationPreferences() {
  const state = useSyncExternalStore(subscribe, getStoreSnapshot, getStoreSnapshot);

  useEffect(() => {
    if (!state.isLoaded) {
      loadNotificationPreferences();
    }
  }, [state.isLoaded]);

  const savePreferences = useCallback(
    (next: NotificationPreferences): NotificationPreferences => persistNotificationPreferences(next),
    []
  );

  const resetToDefaults = useCallback(
    (): NotificationPreferences =>
      persistNotificationPreferences({ ...DEFAULT_NOTIFICATION_PREFERENCES }),
    []
  );

  return {
    preferences: state.preferences,
    isLoaded: state.isLoaded,
    storageWarning: state.storageWarning,
    savePreferences,
    resetToDefaults,
  };
}
