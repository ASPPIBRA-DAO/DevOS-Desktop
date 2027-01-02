import type { NotificationPreferences } from 'src/platform/tauri/contracts/identity-contracts';

import { it, expect, describe, beforeEach } from 'vitest';

import {
  loadNotificationPreferences,
  MAX_NOTIFICATION_PREFS_BYTES,
  parseNotificationPreferences,
  NotificationPreferencesSchema,
  persistNotificationPreferences,
  getNotificationChannelReadiness,
  DEFAULT_NOTIFICATION_PREFERENCES,
  resetNotificationPreferencesStore,
  NOTIFICATION_PREFERENCES_STORAGE_KEY,
} from 'src/sections/account/use-notification-preferences';

describe('AccountNotifications — Preferências Seguras, Privacy-by-Default e Prontidão de Canais', () => {
  const storageMap = new Map<string, string>();

  const mockStorage: Storage = {
    getItem: (key: string) => storageMap.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storageMap.set(key, value);
    },
    removeItem: (key: string) => {
      storageMap.delete(key);
    },
    clear: () => {
      storageMap.clear();
    },
    get length() {
      return storageMap.size;
    },
    key: (index: number) => Array.from(storageMap.keys())[index] ?? null,
  };

  beforeEach(() => {
    storageMap.clear();
    (globalThis as unknown as { window: { localStorage: Storage } }).window = {
      localStorage: mockStorage,
    };
    resetNotificationPreferencesStore();
  });

  it('deve aplicar Privacy-by-Default em DEFAULT_NOTIFICATION_PREFERENCES e validar positivamente no NotificationPreferencesSchema', () => {
    expect(DEFAULT_NOTIFICATION_PREFERENCES).toEqual({
      email_notifications: false,
      sms_notifications: false,
      whatsapp_notifications: false,
      push_notifications: false,
      activity_comments: false,
      activity_transactions: true,
      security_alerts: true,
    });

    const parsed = NotificationPreferencesSchema.safeParse(DEFAULT_NOTIFICATION_PREFERENCES);
    expect(parsed.success).toBe(true);
  });

  it('parseNotificationPreferences deve tratar ausente, JSON válido, JSON malformado, payload > 4 KB, PII extra e tipos inválidos', () => {
    // 1. Entrada ausente ou vazia
    expect(parseNotificationPreferences(null)).toEqual({ status: 'missing' });
    expect(parseNotificationPreferences('')).toEqual({ status: 'missing' });
    expect(parseNotificationPreferences('   ')).toEqual({ status: 'missing' });

    // 2. JSON válido com as 7 flags booleanas
    const validPayload: NotificationPreferences = {
      email_notifications: true,
      sms_notifications: false,
      whatsapp_notifications: true,
      push_notifications: false,
      activity_comments: true,
      activity_transactions: true,
      security_alerts: true,
    };
    const validResult = parseNotificationPreferences(JSON.stringify(validPayload));
    expect(validResult).toEqual({ status: 'valid', data: validPayload });

    // 3. JSON malformado
    const malformedResult = parseNotificationPreferences('{ invalid json');
    expect(malformedResult.status).toBe('invalid');

    // 4. Payload inflado (> 4 KB)
    const oversizedPayload = `{"padding":"${'x'.repeat(MAX_NOTIFICATION_PREFS_BYTES + 128)}"}`;
    const oversizedResult = parseNotificationPreferences(oversizedPayload);
    expect(oversizedResult.status).toBe('invalid');

    // 5. Injeção de chave extra / PII acidental (ex.: cpf) rejeitada por .strict()
    const withPii = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      cpf: '529.982.247-25',
    };
    const piiResult = parseNotificationPreferences(JSON.stringify(withPii));
    expect(piiResult.status).toBe('invalid');

    // 6. Tipo incorreto ('true' string em vez de boolean)
    const wrongType = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      email_notifications: 'true',
    };
    const wrongTypeResult = parseNotificationPreferences(JSON.stringify(wrongType));
    expect(wrongTypeResult.status).toBe('invalid');
  });

  it('deve persistir, limpar snapshot em memória no lock (resetNotificationPreferencesStore) e recarregar apenas as 7 chaves booleanas', () => {
    const customPrefs: NotificationPreferences = {
      email_notifications: true,
      sms_notifications: true,
      whatsapp_notifications: false,
      push_notifications: true,
      activity_comments: true,
      activity_transactions: false,
      security_alerts: true,
    };

    const persisted = persistNotificationPreferences(customPrefs);
    expect(persisted).toEqual(customPrefs);

    const rawStored = mockStorage.getItem(NOTIFICATION_PREFERENCES_STORAGE_KEY);
    expect(rawStored).not.toBeNull();

    const parsedStored = JSON.parse(rawStored as string) as Record<string, unknown>;
    expect(Object.keys(parsedStored).sort()).toEqual([
      'activity_comments',
      'activity_transactions',
      'email_notifications',
      'push_notifications',
      'security_alerts',
      'sms_notifications',
      'whatsapp_notifications',
    ]);
    for (const val of Object.values(parsedStored)) {
      expect(typeof val).toBe('boolean');
    }

    // Simula bloqueio do cofre zerando o snapshot em memória
    resetNotificationPreferencesStore();

    // Re-hidratação ao desbloquear recupera fielmente as preferências salvas
    const reloaded = loadNotificationPreferences();
    expect(reloaded).toEqual(customPrefs);
  });

  it('loadNotificationPreferences deve recuperar com segurança para DEFAULT_NOTIFICATION_PREFERENCES quando o storage estiver corrompido', () => {
    mockStorage.setItem(
      NOTIFICATION_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ email_notifications: 'corrupted', leakedEmail: 'user@domain.com' })
    );

    const recovered = loadNotificationPreferences();
    expect(recovered).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
    expect(mockStorage.getItem(NOTIFICATION_PREFERENCES_STORAGE_KEY)).toBeNull();
  });

  it('getNotificationChannelReadiness deve refletir contatos ausentes, contatos válidos com TOTP explícito no SMS e estados de Push', () => {
    // 1. Contatos vazios + Push pendente ('default')
    const emptyReadiness = getNotificationChannelReadiness(
      { email: '', phoneNumber: '' },
      'default'
    );
    expect(emptyReadiness.email_notifications.ready).toBe(false);
    expect(emptyReadiness.email_notifications.needsContact).toBe(true);
    expect(emptyReadiness.email_notifications.severity).toBe('warning');

    expect(emptyReadiness.sms_notifications.ready).toBe(false);
    expect(emptyReadiness.sms_notifications.needsContact).toBe(true);

    expect(emptyReadiness.whatsapp_notifications.ready).toBe(false);
    expect(emptyReadiness.whatsapp_notifications.needsContact).toBe(true);

    expect(emptyReadiness.push_notifications.ready).toBe(false);
    expect(emptyReadiness.push_notifications.severity).toBe('info');

    // 2. Contatos preenchidos + Push 'granted' (SMS menciona explicitamente TOTP)
    const readyReadiness = getNotificationChannelReadiness(
      { email: 'titular@asppibra.org.br', phoneNumber: '(11) 98765-4321' },
      'granted'
    );
    expect(readyReadiness.email_notifications.ready).toBe(true);
    expect(readyReadiness.email_notifications.severity).toBe('success');

    expect(readyReadiness.sms_notifications.ready).toBe(true);
    expect(readyReadiness.sms_notifications.severity).toBe('success');
    expect(readyReadiness.sms_notifications.statusLabel).toContain('TOTP');

    expect(readyReadiness.whatsapp_notifications.ready).toBe(true);
    expect(readyReadiness.whatsapp_notifications.severity).toBe('success');

    expect(readyReadiness.push_notifications.ready).toBe(true);
    expect(readyReadiness.push_notifications.severity).toBe('success');

    // 3. Push 'denied'
    const deniedPushReadiness = getNotificationChannelReadiness(
      { email: 'titular@asppibra.org.br', phoneNumber: '(11) 98765-4321' },
      'denied'
    );
    expect(deniedPushReadiness.push_notifications.ready).toBe(false);
    expect(deniedPushReadiness.push_notifications.severity).toBe('error');
  });
});
