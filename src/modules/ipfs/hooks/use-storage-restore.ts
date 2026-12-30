import type {
  RecoveryWordCheck,
  RecoveryKitMetadata,
  RestoreTargetPolicy,
  ExportDvbackupResult,
  RestoreFromLocalBackupResult,
} from 'src/platform/tauri/storage/storage-bridge';

import { useRef, useState, useEffect, useCallback } from 'react';

import { VaultBridge } from 'src/platform/tauri/vault/vault-bridge';
import { StorageBridge } from 'src/platform/tauri/storage/storage-bridge';

/**
 * Sobrescreve cada entrada do array de palavras em memória antes de descartá-lo.
 */
function wipeWordsArray(words: string[]): void {
  for (let i = 0; i < words.length; i += 1) {
    words[i] = '';
  }
}

/**
 * Hook efêmero para gerenciamento da Storage Recovery Key (24 palavras exclusivas da SMK)
 * e exportação/restauração de pacotes `.dvbackup` (Fase 2 — DevOS Node).
 *
 * Regras de segurança:
 * - ZERO persistência em disco do navegador ou stores globais.
 * - Limpeza imediata da cópia em memória no submit, cancelamento, unmount ou evento `storage://vault-locked`.
 */
export function useStorageRestore() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isRotationMode, setIsRotationMode] = useState(false);
  const [ephemeralWords, setEphemeralWords] = useState<string[]>([]);
  const [kitMetadata, setKitMetadata] = useState<RecoveryKitMetadata | null>(null);
  const [lastExport, setLastExport] = useState<ExportDvbackupResult | null>(null);
  const [lastRestore, setLastRestore] = useState<RestoreFromLocalBackupResult | null>(null);

  const wordsRef = useRef<string[]>([]);

  const clearEphemeralState = useCallback(() => {
    wipeWordsArray(wordsRef.current);
    wordsRef.current = [];
    setEphemeralWords([]);
    setActiveSessionId(null);
    setKitMetadata(null);
    setIsRotationMode(false);
  }, []);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;

    StorageBridge.onVaultLocked(() => {
      if (active) {
        clearEphemeralState();
      }
    })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
      clearEphemeralState();
      if (unlisten) unlisten();
    };
  }, [clearEphemeralState]);

  const generateRecoveryKey = useCallback(async (masterPassword: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await VaultBridge.generateStorageRecoveryKey(masterPassword);
      wordsRef.current = [...res.words];
      setEphemeralWords(res.words);
      setActiveSessionId(res.sessionId);
      setKitMetadata(res.kitMetadata);
      setIsRotationMode(false);
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao gerar Recovery Key.');
      throw err;
    } finally {
      setBusy(false);
    }
  }, []);

  const beginRotation = useCallback(async (masterPassword: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await VaultBridge.beginRecoveryKeyRotation(masterPassword);
      wordsRef.current = [...res.words];
      setEphemeralWords(res.words);
      setActiveSessionId(res.rotationId);
      setKitMetadata(null);
      setIsRotationMode(true);
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao iniciar rotação da Recovery Key.');
      throw err;
    } finally {
      setBusy(false);
    }
  }, []);

  const confirmRecoveryKey = useCallback(
    async (wordChecks: RecoveryWordCheck[]) => {
      if (!activeSessionId) {
        throw new Error('Nenhuma sessão de Recovery Key ativa.');
      }
      setBusy(true);
      setError(null);
      try {
        if (isRotationMode) {
          const res = await VaultBridge.confirmRecoveryKeyRotation(activeSessionId, wordChecks);
          clearEphemeralState();
          return res.recoveryConfirmed;
        }
        const res = await VaultBridge.confirmStorageRecoveryKey(activeSessionId, wordChecks);
        clearEphemeralState();
        return res.confirmed;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha na confirmação da Recovery Key.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [activeSessionId, clearEphemeralState, isRotationMode]
  );

  const cancelRecoveryKey = useCallback(async () => {
    const sid = activeSessionId;
    const rot = isRotationMode;
    clearEphemeralState();
    setError(null);
    if (sid && rot) {
      try {
        await VaultBridge.cancelRecoveryKeyRotation(sid);
      } catch {
        // Estado local já foi limpo com segurança
      }
    }
  }, [activeSessionId, clearEphemeralState, isRotationMode]);

  const exportDvbackup = useCallback(async (includeEncryptedOnlyConfirm: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await StorageBridge.exportLocalVaultBackupNative(includeEncryptedOnlyConfirm);
      setLastExport(res);
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao exportar pacote .dvbackup.');
      throw err;
    } finally {
      setBusy(false);
    }
  }, []);

  const restoreDvbackup = useCallback(
    async (
      rawPhrase: string,
      targetVaultPolicy: RestoreTargetPolicy,
      newMasterPassword?: string
    ) => {
      const tokens = rawPhrase
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0);
      setBusy(true);
      setError(null);
      try {
        const res = await StorageBridge.restoreFromLocalBackupNative({
          recoveryWords: tokens,
          targetVaultPolicy,
          newMasterPassword,
        });
        setLastRestore(res);
        return res;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao restaurar pacote .dvbackup.');
        throw err;
      } finally {
        wipeWordsArray(tokens);
        setBusy(false);
      }
    },
    []
  );

  return {
    busy,
    error,
    activeSessionId,
    isRotationMode,
    ephemeralWords,
    kitMetadata,
    lastExport,
    lastRestore,
    generateRecoveryKey,
    beginRotation,
    confirmRecoveryKey,
    cancelRecoveryKey,
    exportDvbackup,
    restoreDvbackup,
    clearEphemeralState,
  };
}
