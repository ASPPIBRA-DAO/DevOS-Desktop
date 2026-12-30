import type {
  RecoveryWordCheck,
  RecoveryKitMetadata,
  RestoreTargetPolicy,
  ExportDvbackupResult,
  RestoreFromLocalBackupResult,
  RemoteRestoreInspectionResult,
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
  const [remoteSessionId, setRemoteSessionId] = useState<string | null>(null);
  const [remoteAccountHint, setRemoteAccountHint] = useState<string | null>(null);
  const [remoteInspection, setRemoteInspection] =
    useState<RemoteRestoreInspectionResult | null>(null);

  const wordsRef = useRef<string[]>([]);

  const clearEphemeralState = useCallback(() => {
    wipeWordsArray(wordsRef.current);
    wordsRef.current = [];
    setEphemeralWords([]);
    setActiveSessionId(null);
    setKitMetadata(null);
    setIsRotationMode(false);
    setRemoteSessionId(null);
    setRemoteAccountHint(null);
    setRemoteInspection(null);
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

  const beginGoogleDriveRestore = useCallback(async (consentAccepted: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const started = await StorageBridge.restoreBeginGoogleDrive(consentAccepted);
      setRemoteSessionId(started.sessionId);
      setRemoteAccountHint(started.accountHint);
      const inspected = await StorageBridge.restoreInspectRemoteSnapshot(started.sessionId);
      setRemoteInspection(inspected);
      return inspected;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao inspecionar snapshot remoto.');
      throw err;
    } finally {
      setBusy(false);
    }
  }, []);

  const executeRemoteRestore = useCallback(
    async (
      rawPhrase: string,
      targetVaultPolicy: RestoreTargetPolicy,
      newMasterPassword?: string,
      selectedSnapshotId?: string
    ) => {
      if (!remoteSessionId) {
        throw new Error('Nenhuma sessão de restauração remota ativa.');
      }
      const tokens = rawPhrase
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0);
      setBusy(true);
      setError(null);
      try {
        const res = await StorageBridge.restoreExecuteFromSession({
          sessionId: remoteSessionId,
          recoveryWords: tokens,
          targetVaultPolicy,
          newMasterPassword,
          selectedSnapshotId,
        });
        clearEphemeralState();
        return res;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao restaurar do Google Drive.');
        throw err;
      } finally {
        wipeWordsArray(tokens);
        setBusy(false);
      }
    },
    [clearEphemeralState, remoteSessionId]
  );

  const beginAsppibraRestore = useCallback(
    async (consentAccepted: boolean, snapshotLabel?: string) => {
      setBusy(true);
      setError(null);
      try {
        const started = await StorageBridge.restoreBeginAsppibraProvider(
          consentAccepted,
          snapshotLabel
        );
        setRemoteSessionId(started.sessionId);
        setRemoteAccountHint('ASPPIBRA Gerenciado');
        const inspected = await StorageBridge.restoreInspectRemoteSnapshot(started.sessionId);
        setRemoteInspection(inspected);
        return inspected;
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Falha ao iniciar restauração no Armazenamento Gerenciado ASPPIBRA.'
        );
        throw err;
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const cancelRemoteRestore = useCallback(async () => {
    const sid = remoteSessionId;
    clearEphemeralState();
    setError(null);
    if (sid) {
      try {
        await StorageBridge.restoreCancelSession(sid);
      } catch {
        // Estado efêmero já foi descartado
      }
    }
  }, [clearEphemeralState, remoteSessionId]);

  return {
    busy,
    error,
    activeSessionId,
    isRotationMode,
    ephemeralWords,
    kitMetadata,
    lastExport,
    lastRestore,
    remoteSessionId,
    remoteAccountHint,
    remoteInspection,
    generateRecoveryKey,
    beginRotation,
    confirmRecoveryKey,
    cancelRecoveryKey,
    exportDvbackup,
    restoreDvbackup,
    beginGoogleDriveRestore,
    beginAsppibraRestore,
    executeRemoteRestore,
    cancelRemoteRestore,
    clearEphemeralState,
  };
}
