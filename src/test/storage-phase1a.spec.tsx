import React from 'react';
import { renderToString } from 'react-dom/server';
import { it, vi, expect, describe, beforeEach } from 'vitest';

import { useBootstrap, AppBootstrapProvider } from 'src/app/bootstrap/app-bootstrap-provider';

import { TauriErrorMapper } from 'src/platform/tauri/core/tauri-errors';
import { StorageBridge, STORAGE_EVENTS } from 'src/platform/tauri/storage/storage-bridge';

import { ipcHandlers, emitSimulatedTauriEvent } from './setup';

function BootstrapProbe() {
  const { state } = useBootstrap();
  return <div data-testid="probe" data-state={state} />;
}

describe('Fase 1A — StorageBridge, TauriErrorMapper & AppBootstrap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('mapeia corretamente códigos STORAGE_ERR_*, BACKUP_MANIFEST_CORRUPTED e LOCAL_STATE_ROLLBACK_DETECTED sem expor PII', () => {
    const locked = TauriErrorMapper.normalize(
      new Error('STORAGE_ERR_VAULT_LOCKED: /home/user/segredo.pdf'),
      'storage_list_files'
    );
    expect(locked.code).toBe('PERMISSION_DENIED_ERROR');
    expect(locked.userMessage).not.toContain('/home/user/segredo.pdf');

    const rollback = TauriErrorMapper.normalize(
      new Error('LOCAL_STATE_ROLLBACK_DETECTED: seq 1 < 4'),
      'storage_list_local_catalog_backups'
    );
    expect(rollback.code).toBe('CRYPTO_ERROR');
    expect(rollback.userMessage).toContain('regressão');

    const tamper = TauriErrorMapper.normalize(
      new Error('BACKUP_MANIFEST_CORRUPTED: HMAC inválido'),
      'storage_restore_local_catalog_backup'
    );
    expect(tamper.code).toBe('CRYPTO_ERROR');
    expect(tamper.userMessage).toContain('manifesto');

    const remoteMissing = TauriErrorMapper.normalize(
      new Error('STORAGE_ERR_REMOTE_PROVIDER_NOT_CONFIGURED'),
      'storage_verify_integrity'
    );
    expect(remoteMissing.code).toBe('BUSINESS_ERROR');
    expect(remoteMissing.userMessage).toContain('provedor remoto');

    const notEmpty = TauriErrorMapper.normalize(
      new Error('STORAGE_ERR_FOLDER_NOT_EMPTY'),
      'storage_delete_folder'
    );
    expect(notEmpty.code).toBe('BUSINESS_ERROR');
    expect(notEmpty.userMessage).toContain('lixeira');
  });

  it('encaminha os 15 comandos IPC reais da Fase 1A via StorageBridge', async () => {
    const called: string[] = [];
    const register = (cmd: string, result: unknown) => {
      ipcHandlers.set(cmd, () => {
        called.push(cmd);
        return result;
      });
    };

    register('storage_get_status', {
      initialized: true,
      unlocked: true,
      vaultId: '550e8400-e29b-41d4-a716-446655440000',
      writerDeviceId: 'dev-1',
      activeJobsCount: 0,
      pausedQueue: false,
      autoLockMinutes: 15,
      rollbackDetected: false,
    });
    register('storage_list_folders', []);
    register('storage_create_folder', {
      id: 'f1',
      parentId: null,
      name: 'Docs',
      systemCategory: null,
      isFavorited: false,
      createdUtc: '2026-12-29T00:00:00Z',
    });
    register('storage_delete_folder', { deletedFolderCount: 1, trashedFileCount: 0 });
    register('storage_list_files', { items: [], total: 0 });
    register('storage_import_files_native', { cancelled: false, jobId: 'j1' });
    register('storage_import_new_version_native', { cancelled: true });
    register('storage_list_local_catalog_backups', []);
    register('storage_restore_local_catalog_backup', {
      restored: true,
      preRestoreBackupId: 'b1',
      newerOrphanBlobsCount: 0,
    });
    register('storage_list_jobs', []);
    register('storage_pause_queue', { paused: true });
    register('storage_resume_queue', { paused: false });
    const jobStub = {
      jobId: 'j1',
      jobType: 'IMPORT_FILES',
      targetId: null,
      state: 'CANCELLED',
      progressBytes: 0,
      totalBytes: 0,
      attempts: 1,
      lastError: null,
      createdUtc: '2026-12-29T00:00:00Z',
    };
    register('storage_cancel_job', { job: jobStub });
    register('storage_retry_job', { job: { ...jobStub, state: 'QUEUED' } });
    register('storage_verify_integrity', { jobId: 'jv1' });

    const status = await StorageBridge.getStatus();
    expect(status.autoLockMinutes).toBe(15);
    await StorageBridge.listFolders(null);
    await StorageBridge.createFolder('Docs', null);
    await StorageBridge.deleteFolder('f1', true);
    await StorageBridge.listFiles({ folderId: 'f1', limit: 50, offset: 0 });
    await StorageBridge.importFilesNative('f1');
    await StorageBridge.importNewVersionNative('file1');
    await StorageBridge.listLocalCatalogBackups();
    await StorageBridge.restoreLocalCatalogBackup('b1');
    await StorageBridge.listJobs(false);
    await StorageBridge.pauseQueue();
    await StorageBridge.resumeQueue();
    await StorageBridge.cancelJob('j1');
    await StorageBridge.retryJob('j1');
    await StorageBridge.verifyIntegrity('local');

    expect(called).toEqual([
      'storage_get_status',
      'storage_list_folders',
      'storage_create_folder',
      'storage_delete_folder',
      'storage_list_files',
      'storage_import_files_native',
      'storage_import_new_version_native',
      'storage_list_local_catalog_backups',
      'storage_restore_local_catalog_backup',
      'storage_list_jobs',
      'storage_pause_queue',
      'storage_resume_queue',
      'storage_cancel_job',
      'storage_retry_job',
      'storage_verify_integrity',
    ]);
  });

  it('assina e cancela corretamente os 4 eventos storage://* livres de PII', async () => {
    const received: string[] = [];

    const u1 = await StorageBridge.onJobProgress((p) => received.push(`progress:${p.state}`));
    const u2 = await StorageBridge.onCatalogUpdated((p) => received.push(`catalog:${p.reason}`));
    const u3 = await StorageBridge.onProviderAlert((p) => received.push(`alert:${p.code}`));
    const u4 = await StorageBridge.onVaultLocked((p) => received.push(`locked:${p.reason}`));

    emitSimulatedTauriEvent(STORAGE_EVENTS.JOB_PROGRESS, {
      jobId: 'j1',
      jobType: 'IMPORT_FILES',
      processedBytes: 100,
      totalBytes: 100,
      processedItems: 1,
      totalItems: 1,
      state: 'SUCCEEDED',
    });
    emitSimulatedTauriEvent(STORAGE_EVENTS.CATALOG_UPDATED, { reason: 'import' });
    emitSimulatedTauriEvent(STORAGE_EVENTS.PROVIDER_ALERT, {
      provider: 'local',
      code: 'LOCAL_STATE_ROLLBACK_DETECTED',
      message: 'Alerta de integridade.',
    });
    emitSimulatedTauriEvent(STORAGE_EVENTS.VAULT_LOCKED, {
      pausedJobsCount: 2,
      reason: 'inactivity',
    });

    u1();
    u2();
    u3();
    u4();

    emitSimulatedTauriEvent(STORAGE_EVENTS.VAULT_LOCKED, {
      pausedJobsCount: 0,
      reason: 'manual',
    });

    expect(received).toEqual([
      'progress:SUCCEEDED',
      'catalog:import',
      'alert:LOCAL_STATE_ROLLBACK_DETECTED',
      'locked:inactivity',
    ]);
  });

  it('renderiza AppBootstrapProvider com prop configurável inactivityAutoLockMs sem erros', () => {
    const html = renderToString(
      <AppBootstrapProvider inactivityAutoLockMs={15 * 60 * 1000}>
        <BootstrapProbe />
      </AppBootstrapProvider>
    );
    expect(typeof html).toBe('string');
  });
});
