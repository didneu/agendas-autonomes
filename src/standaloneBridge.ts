/**
 * @file standaloneBridge.ts
 * @description Pont global `window.StandaloneStorage` raccordant l'interface « Mes Agendas Autonomes v1.7.1.7 »
 * aux moteurs autonomes `StorageEngine`, `BackupZipManager` et `LegacyMigrationEngine`,
 * avec intégration complète du code source `storage_bridge.php` en ligne (copie / téléchargement 1-clic).
 */

import storageBridgePhpSource from '../public/storage_bridge.php?raw';
import { appActivityTracker } from './activityTracker.ts';
import {
  countActiveElementsForAgenda,
  normalizeBackupZipArchiveFilename,
  type GranularConflictArbitrator,
} from './logic.ts';
import OfflineDB from './offlineStorage.ts';
import {
  STORAGE_MODE_LABELS,
  backupZipManager,
  getActiveConflictRequest,
  openCloudStorageOAuthPopup,
  resolveActiveConflictRequest,
  storageEngine,
  testStorageConfigConnection,
} from './standaloneCore.ts';
import {
  AGENDA_INDEX_FILENAME,
  BrowserStorageAdapter,
  FsaStorageAdapter,
  appPowerGovernor,
  buildAgendaJsonFilename,
  defaultComputeWorkerPool,
  type BackupFileMeta,
  type CloudProviderKind,
  type ConflictResolutionChoice,
  type PowerGovernorSnapshot,
  type StorageMode,
  type StorageSyncStatus,
  type StorageVaultConfig,
  type VaultPersistenceMode,
  type VaultStateSummary,
} from './storageEngine.ts';
import {
  importManualJsonFilesToStorage,
  type BackupDestination,
  type GeneratedBackupResult,
  type InspectedBackupArchive,
  type RestoreBackupResult,
  type RestoreConflictAction,
} from './autonomousEngines.ts';

import { StorageModeController } from './storageModeController.ts';

async function prepareFsaGestureBeforeUserOperation(): Promise<void> {
  if (
    storageEngine.getActiveAdapter() instanceof FsaStorageAdapter &&
    FsaStorageAdapter.isBrowserUserActivationActive()
  ) {
    await storageEngine.resumeFsaSessionOnUserGesture().catch(() => false);
  }
}

function downloadTextBlob(content: string, filename: string, mimeType: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const StandaloneStorage = {
  STORAGE_MODE_LABELS,

  // --------------------------------------------------------------------------
  // État, Coffre-fort & Configuration des 5 modes de stockage
  // --------------------------------------------------------------------------

  getStatus(): StorageSyncStatus {
    return storageEngine.getStatus();
  },

  getVaultSummary(): VaultStateSummary {
    return storageEngine.vault.getStateSummary();
  },

  getUnlockedVaultConfig(): StorageVaultConfig | null {
    return storageEngine.vault.getUnlockedConfig();
  },

  hasUnlockedSessionPin(): boolean {
    return StorageModeController.hasUnlockedSessionPin();
  },

  getActiveMode(): StorageMode {
    return storageEngine.getActiveAdapter().mode;
  },

  isFsaSupported(): boolean {
    return FsaStorageAdapter.isSupported();
  },

  isFsaDirectoryAuthorized(): boolean {
    return storageEngine.isFsaDirectoryAuthorized();
  },

  getInstanceId(): string {
    return storageEngine.getInstanceId();
  },

  getLastLocalWriteTimestamp(): number {
    return storageEngine.getLastLocalWriteTimestamp();
  },

  isWithinLocalWriteCooldown(cooldownMs?: number): boolean {
    return storageEngine.isWithinLocalWriteCooldown(cooldownMs);
  },

  getLinkedFsaDirectoryName(): string {
    return StorageModeController.getLinkedFsaDirectoryName();
  },

  async pickFsaDirectory(persistence?: {
    mode: VaultPersistenceMode;
    masterPin?: string;
  }): Promise<{ directoryName: string }> {
    return StorageModeController.pickFsaDirectory(persistence);
  },

  async configureMode(
    config: StorageVaultConfig,
    persistence: { mode: VaultPersistenceMode; masterPin?: string }
  ): Promise<{ activeAgendaId: string }> {
    const res = await StorageModeController.configureMode(config, persistence);
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  getPowerGovernorSnapshot(): PowerGovernorSnapshot {
    return appPowerGovernor.getSnapshot();
  },

  setManualBatteryStateForTest(state: { charging: boolean; level: number } | null): void {
    appPowerGovernor.setManualBatteryStateForTest(state);
  },

  getComputeWorkerStats() {
    return defaultComputeWorkerPool.getStats();
  },

  async testConnection(config: StorageVaultConfig): Promise<{ ok: boolean; message: string }> {
    return testStorageConfigConnection(config);
  },

  async requestCloudOAuthToken(
    provider: CloudProviderKind,
    clientId: string
  ): Promise<{ accessToken: string; expiresInSeconds: number }> {
    return openCloudStorageOAuthPopup(provider, clientId);
  },

  getGoogleDriveConnectionState() {
    return StorageModeController.getGoogleDriveConnectionState();
  },

  isBuiltInGoogleAuthAvailable(): boolean {
    return StorageModeController.isBuiltInGoogleAuthAvailable();
  },

  initBuiltInGoogleAuth(
    onAuthSuccess?: Parameters<typeof StorageModeController.initBuiltInGoogleAuth>[0],
    onAuthFailure?: Parameters<typeof StorageModeController.initBuiltInGoogleAuth>[1]
  ) {
    return StorageModeController.initBuiltInGoogleAuth(onAuthSuccess, onAuthFailure);
  },

  async signInWithBuiltInGooglePopup(
    options?: Parameters<typeof StorageModeController.signInWithBuiltInGooglePopup>[0]
  ) {
    return StorageModeController.signInWithBuiltInGooglePopup(options);
  },

  async openInteractiveGoogleDriveOAuth(
    params: Parameters<typeof StorageModeController.openInteractiveGoogleDriveOAuth>[0]
  ) {
    return StorageModeController.openInteractiveGoogleDriveOAuth(params);
  },

  async tryProactiveCloudTokenRenewal(): Promise<boolean> {
    return StorageModeController.tryProactiveCloudTokenRenewal();
  },

  async consumePendingGoogleDriveOAuthRedirect() {
    const res = await StorageModeController.consumePendingGoogleDriveOAuthRedirect();
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async connectGoogleDriveAccount(
    params: Parameters<typeof StorageModeController.connectGoogleDriveAccount>[0]
  ) {
    const res = await StorageModeController.connectGoogleDriveAccount(params);
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async reconnectGoogleDriveAccount(
    params: Parameters<typeof StorageModeController.reconnectGoogleDriveAccount>[0]
  ) {
    const res = await StorageModeController.reconnectGoogleDriveAccount(params);
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async disconnectGoogleDriveAccount() {
    const res = await StorageModeController.disconnectGoogleDriveAccount();
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async switchStorageUserProfile(profileId: string) {
    const res = await StorageModeController.switchStorageUserProfile(profileId);
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  getOneDriveConnectionState() {
    return StorageModeController.getOneDriveConnectionState();
  },

  async openInteractiveOneDriveOAuth(
    params: Parameters<typeof StorageModeController.openInteractiveOneDriveOAuth>[0]
  ) {
    return StorageModeController.openInteractiveOneDriveOAuth(params);
  },

  async consumePendingOneDriveOAuthRedirectIfAny() {
    const res = await StorageModeController.consumePendingOneDriveOAuthRedirectIfAny();
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async connectPersonalOneDrive(
    params: Parameters<typeof StorageModeController.connectPersonalOneDrive>[0]
  ) {
    const res = await StorageModeController.connectPersonalOneDrive(params);
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async reconnectPersonalOneDrive(
    params: Parameters<typeof StorageModeController.reconnectPersonalOneDrive>[0]
  ) {
    const res = await StorageModeController.reconnectPersonalOneDrive(params);
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async disconnectPersonalOneDrive() {
    const res = await StorageModeController.disconnectPersonalOneDrive();
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async switchOneDriveProfile(profileId: string) {
    const res = await StorageModeController.switchOneDriveProfile(profileId);
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async activateSavedCloudProvider(
    provider: CloudProviderKind,
    profileId?: string,
    persistence?: { mode: VaultPersistenceMode; masterPin?: string }
  ) {
    const res = await StorageModeController.activateSavedCloudProvider(
      provider,
      profileId,
      persistence
    );
    appPowerGovernor.setActiveStorageMode(this.getActiveMode());
    return res;
  },

  async unlockVaultWithPin(
    pin: string,
    options?: { backgroundSync?: boolean }
  ) {
    return StorageModeController.unlockVaultWithPin(pin, options);
  },

  isPinSessionUnlocked(): boolean {
    return storageEngine.isPinSessionUnlocked();
  },

  async lockVaultNow(reason: 'manual' | 'inactivity' = 'manual'): Promise<boolean> {
    return StorageModeController.lockVaultNow(reason);
  },

  getVaultKeyFilename(): string {
    return StorageModeController.getVaultKeyFilename();
  },

  async exportVaultFile(options?: { triggerDownload?: boolean }) {
    return StorageModeController.exportVaultFile(options);
  },

  async importVaultFile(
    file: File | Blob | string,
    options?: { backgroundSync?: boolean }
  ) {
    return StorageModeController.importVaultFile(file, options);
  },

  async resetVault(): Promise<void> {
    return StorageModeController.resetVault();
  },

  async ensureFsaDefaultMode(): Promise<StorageMode> {
    return StorageModeController.ensureFsaDefaultMode();
  },

  setDegradedLocalSession(dismissed: boolean): void {
    StorageModeController.setDegradedLocalSession(dismissed);
  },

  isDegradedLocalSession(): boolean {
    return StorageModeController.isDegradedLocalSession();
  },

  async prepareFsaUserGestureIfActive(options?: { forceManual?: boolean }): Promise<void> {
    return StorageModeController.prepareFsaUserGestureIfActive(options);
  },

  buildDirectoryFailureDiagnostic(params: Parameters<typeof StorageModeController.buildDirectoryFailureDiagnostic>[0]) {
    return StorageModeController.buildDirectoryFailureDiagnostic(params);
  },

  async autoConnectAndSync() {
    return StorageModeController.autoConnectAndSync();
  },

  async verifyStartupDirectoryAndInitialSync() {
    return StorageModeController.verifyStartupDirectoryAndInitialSync();
  },

  async ensureExternalDirectoryOrServerConnected() {
    return StorageModeController.ensureExternalDirectoryOrServerConnected();
  },

  getActiveFsaDirectoryHandle(): FileSystemDirectoryHandle | null {
    const active = storageEngine.getActiveAdapter();
    if (active instanceof FsaStorageAdapter && storageEngine.isFsaDirectoryAuthorized()) {
      return active.getActiveDirectoryHandle() as unknown as FileSystemDirectoryHandle | null;
    }
    return null;
  },

  async writeDirectExportFileToConnectedStorage(
    filename: string,
    content: string | Uint8Array
  ): Promise<{ written: boolean; targetLabel: string; savedFilename: string }> {
    return StorageModeController.writeDirectExportFileToConnectedStorage(filename, content);
  },

  async resumeFsaSessionOnUserGesture(): Promise<boolean> {
    return StorageModeController.resumeFsaSessionOnUserGesture();
  },

  async syncNow(): Promise<{ synced: number; remaining: number; updatedFromRemote?: boolean }> {
    storageEngine.setDegradedLocalSession(false);
    if (storageEngine.getActiveAdapter() instanceof FsaStorageAdapter) {
      await storageEngine.resumeFsaSessionOnUserGesture().catch(() => false);
    } else if (storageEngine.getActiveAdapter().mode === 'cloud') {
      await storageEngine.tryProactiveCloudTokenRenewal().catch(() => false);
    }
    return appActivityTracker.trackPromise('sync', 'Lecture/Écriture en cours...', async () => {
      await OfflineDB.flushPendingSaves();
      const queueRes = await storageEngine.flushPendingSyncQueue();
      const pullRes = await OfflineDB.pullAndMergeFromRemoteStorage({ forceFullCheck: true });
      if (queueRes.remaining === 0) {
        OfflineDB.clearSaveError();
      }
      return {
        ...queueRes,
        updatedFromRemote: pullRes.updated,
      };
    });
  },

  async checkRemoteUpdates(): Promise<{ updated: boolean; updatedAgendaIds: string[] }> {
    const vault = storageEngine.vault.getStateSummary();
    if (!vault.locked && storageEngine.getActiveAdapter().mode === 'cloud') {
      await storageEngine.tryProactiveCloudTokenRenewal().catch(() => false);
    }
    const status = storageEngine.getStatus();
    if (vault.locked || storageEngine.isDegradedLocalSession() || status.authRenewalRequired) {
      return { updated: false, updatedAgendaIds: [] };
    }
    const activeAdapter = storageEngine.getActiveAdapter();
    if (
      activeAdapter.mode === 'browser' ||
      (activeAdapter instanceof FsaStorageAdapter && !storageEngine.isFsaDirectoryAuthorized())
    ) {
      return { updated: false, updatedAgendaIds: [] };
    }
    if (OfflineDB.hasPendingSaves() || storageEngine.isWithinLocalWriteCooldown()) {
      return { updated: false, updatedAgendaIds: [] };
    }
    return OfflineDB.pullAndMergeFromRemoteStorage({ forceFullCheck: false });
  },

  async checkExternalUpdatesOnFocus(): Promise<{ updated: boolean; updatedAgendaIds: string[] }> {
    const vault = storageEngine.vault.getStateSummary();
    if (!vault.locked && storageEngine.getActiveAdapter().mode === 'cloud') {
      await storageEngine.tryProactiveCloudTokenRenewal().catch(() => false);
    }
    const status = storageEngine.getStatus();
    if (vault.locked || storageEngine.isDegradedLocalSession() || status.authRenewalRequired) {
      return { updated: false, updatedAgendaIds: [] };
    }
    const activeAdapter = storageEngine.getActiveAdapter();
    if (
      activeAdapter.mode === 'browser' ||
      (activeAdapter instanceof FsaStorageAdapter && !storageEngine.isFsaDirectoryAuthorized())
    ) {
      return { updated: false, updatedAgendaIds: [] };
    }
    if (OfflineDB.hasPendingSaves() || storageEngine.isWithinLocalWriteCooldown()) {
      return { updated: false, updatedAgendaIds: [] };
    }
    return OfflineDB.checkExternalUpdatesOnFocus();
  },

  async reconcileSyncConflictDuplicates(): Promise<{
    mergedAgendaIds: string[];
    archivedBackupFiles: string[];
  }> {
    return storageEngine.reconcileSyncConflictDuplicates();
  },

  // --------------------------------------------------------------------------
  // Pont PHP `storage_bridge.php` (Afficher / Copier / Télécharger en 1 clic)
  // --------------------------------------------------------------------------

  getPhpBridgeSource(): string {
    return storageBridgePhpSource;
  },

  downloadPhpBridgeFile(): void {
    downloadTextBlob(storageBridgePhpSource, 'storage_bridge.php', 'application/x-httpd-php;charset=utf-8');
  },

  // --------------------------------------------------------------------------
  // Mode Navigateur Universel (`browser`) : Import / Export manuel des JSON
  // --------------------------------------------------------------------------

  async exportManualJson(target: 'index' | 'active_agenda', activeAgendaId?: string): Promise<string> {
    await prepareFsaGestureBeforeUserOperation();
    await OfflineDB.flushPendingSaves();
    const filename =
      target === 'index'
        ? AGENDA_INDEX_FILENAME
        : buildAgendaJsonFilename(activeAgendaId || OfflineDB.getActiveAgendaId());

    const activeAdapter = storageEngine.getActiveAdapter();
    if (activeAdapter instanceof BrowserStorageAdapter) {
      const ok = await activeAdapter.triggerManualJsonDownload(filename);
      if (ok) return filename;
    }

    if (target === 'index') {
      const idx = await storageEngine.loadAgendasIndex();
      if (!idx) throw new Error('Aucun fichier index_agendas.json disponible.');
      downloadTextBlob(JSON.stringify(idx, null, 2), AGENDA_INDEX_FILENAME, 'application/json;charset=utf-8');
      return AGENDA_INDEX_FILENAME;
    }

    const aid = activeAgendaId || OfflineDB.getActiveAgendaId();
    const doc = await storageEngine.loadAgenda(aid);
    if (!doc) throw new Error(`Aucun fichier ${filename} disponible.`);
    downloadTextBlob(JSON.stringify(doc, null, 2), filename, 'application/json;charset=utf-8');
    return filename;
  },

  async importManualJsonFiles(files: FileList | File[]): Promise<{ importedFiles: string[] }> {
    return appActivityTracker.trackPromise('write', 'Lecture/Écriture en cours...', async () => {
      await prepareFsaGestureBeforeUserOperation();
      await OfflineDB.flushPendingSaves();
      const res = await importManualJsonFilesToStorage(
        storageEngine,
        files,
        OfflineDB.getActiveAgendaId()
      );
      if (res.importedFiles.length > 0) {
        await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: false });
      }
      return res;
    });
  },

  // --------------------------------------------------------------------------
  // Arbitrage des conflits multi-appareils
  // --------------------------------------------------------------------------

  getActiveConflict() {
    return getActiveConflictRequest();
  },

  resolveConflict(choice: ConflictResolutionChoice): boolean {
    return resolveActiveConflictRequest(choice);
  },

  setGranularConflictArbitrator(arbitrator: GranularConflictArbitrator | null): void {
    OfflineDB.setGranularConflictArbitrator(arbitrator);
  },

  // --------------------------------------------------------------------------
  // Sauvegardes / Restaurations `.zip` autonomes & Purge auto `/backups/`
  // --------------------------------------------------------------------------

  getMaxServerBackups(): number {
    return backupZipManager.getMaxServerBackups();
  },

  setMaxServerBackups(limit: number): void {
    backupZipManager.setMaxServerBackups(limit);
  },

  async createSingleAgendaBackupZip(options: {
    agendaId: string;
    destination: BackupDestination;
    customDownloadFilename?: string;
  }): Promise<GeneratedBackupResult> {
    return appActivityTracker.trackPromise('write', 'Lecture/Écriture en cours...', async () => {
      await prepareFsaGestureBeforeUserOperation();
      await OfflineDB.flushPendingSaves();
      const customName =
        options.customDownloadFilename &&
        options.customDownloadFilename.trim() &&
        (options.destination === 'download' || options.destination === 'both')
          ? options.customDownloadFilename.trim()
          : undefined;

      const res = await backupZipManager.createSingleAgendaBackup(options.agendaId, {
        destination: options.destination,
        customDownloadFilename: customName,
      });
      return {
        ...res,
        purgedServerFiles: res.purgedOldFiles ?? [],
      } as GeneratedBackupResult & { purgedServerFiles: string[] };
    });
  },

  async createFullBackupZip(options: {
    destination: BackupDestination;
    selectedAgendaIds?: string[];
  }): Promise<GeneratedBackupResult> {
    return appActivityTracker.trackPromise('write', 'Lecture/Écriture en cours...', async () => {
      await prepareFsaGestureBeforeUserOperation();
      await OfflineDB.flushPendingSaves();
      if (!options.selectedAgendaIds || options.selectedAgendaIds.length === 0) {
        const fullRes = await backupZipManager.createFullBackup({
          destination: options.destination,
        });
        return {
          ...fullRes,
          purgedServerFiles: fullRes.purgedOldFiles ?? [],
        } as GeneratedBackupResult & { purgedServerFiles: string[] };
      }

      // Si l'utilisateur a sélectionné un sous-ensemble d'agendas dans la modale d'export global (lecture parallèle) :
      const loadedSubset = await Promise.all(
        options.selectedAgendaIds.map((id) => storageEngine.loadAgenda(id))
      );
      const allDocs = loadedSubset.filter((doc): doc is NonNullable<typeof doc> => Boolean(doc));
      if (allDocs.length === 0) {
        throw new Error('Aucun agenda valide sélectionné pour la sauvegarde globale.');
      }

      const allSummaries = OfflineDB.listAgendas();
      if (allDocs.length >= allSummaries.length) {
        const fullRes = await backupZipManager.createFullBackup({
          destination: options.destination,
        });
        return {
          ...fullRes,
          purgedServerFiles: fullRes.purgedOldFiles ?? [],
        } as GeneratedBackupResult & { purgedServerFiles: string[] };
      }

      const now = new Date();
      const partialIndex = {
        schemaVersion: '1.7.1.7',
        revision: 1,
        lastModified: now.toISOString(),
        activeAgendaId: allDocs[0].agendaId,
        agendas: allDocs.map((d) => ({
          agendaId: d.agendaId,
          nom: d.nom,
          file: buildAgendaJsonFilename(d.agendaId),
          revision: d.revision || 1,
          lastModified: d.lastModified || now.toISOString(),
          elementCount: countActiveElementsForAgenda(d.elements),
        })),
      };
      const partialRes = await backupZipManager.createFullBackup({
        destination: options.destination,
        now,
        explicitIndex: partialIndex,
        explicitAgendas: allDocs,
      });
      return {
        ...partialRes,
        purgedServerFiles: partialRes.purgedOldFiles ?? [],
      } as GeneratedBackupResult & { purgedServerFiles: string[] };
    });
  },

  async listServerBackups(): Promise<BackupFileMeta[]> {
    try {
      return await storageEngine.listBackupZips();
    } catch {
      return [];
    }
  },

  async saveCustomBackupZipToServer(
    filename: string,
    bytes: Uint8Array,
    overrideMaxBackups?: number
  ): Promise<{ serverMeta: BackupFileMeta; purgedOldFiles: string[] }> {
    return appActivityTracker.trackPromise('write', 'Enregistrement de la sauvegarde sur le support…', async () => {
      await prepareFsaGestureBeforeUserOperation();
      const safeFilename = normalizeBackupZipArchiveFilename(filename, {
        format: filename.toLowerCase().includes('_csv') ? 'csv' : 'json',
        isGlobal: /^backup_complet_|^sauvegarde_globale_/i.test(filename),
      });
      return backupZipManager.saveCustomBackupArchive(safeFilename, bytes, overrideMaxBackups);
    });
  },

  async deleteServerBackup(filename: string): Promise<boolean> {
    await prepareFsaGestureBeforeUserOperation();
    return storageEngine.deleteBackupZip(filename);
  },

  async loadServerBackupBytes(filename: string): Promise<Uint8Array | null> {
    return storageEngine.loadBackupZip(filename);
  },

  /**
   * Détermine si un fichier `.zip` (octets) est une archive JSON autonome v1.7.1.7 (`manifest.json` / `agenda_*.json`)
   * ou une archive CSV héritée (`*.csv`).
   */
  async inspectJsonBackupBytes(bytes: Uint8Array): Promise<InspectedBackupArchive | null> {
    try {
      return await backupZipManager.inspectBackupArchive(bytes);
    } catch {
      return null;
    }
  },

  async restoreJsonBackupBytes(
    bytes: Uint8Array,
    options?: {
      conflictResolutions?: Record<string, RestoreConflictAction>;
      defaultConflictAction?: RestoreConflictAction;
      selectedAgendaIds?: string[];
    }
  ): Promise<RestoreBackupResult & { activeAgendaId: string }> {
    return appActivityTracker.trackPromise('write', 'Lecture/Écriture en cours...', async () => {
      await prepareFsaGestureBeforeUserOperation();
      await OfflineDB.flushPendingSaves();
      let targetArchive: Uint8Array | InspectedBackupArchive = bytes;

      // Si l'utilisateur a décoché certains agendas lors d'une restauration globale :
      if (options?.selectedAgendaIds && options.selectedAgendaIds.length > 0) {
        const inspected = await backupZipManager.inspectBackupArchive(bytes);
        const allowedSet = new Set(options.selectedAgendaIds);
        const filteredDocs = inspected.agendas.filter((a) => allowedSet.has(a.agendaId));
        if (filteredDocs.length > 0 && filteredDocs.length < inspected.agendas.length) {
          const filteredConflicts = inspected.conflicts.filter((c) =>
            allowedSet.has(c.agendaId)
          );
          targetArchive = {
            ...inspected,
            manifest: {
              ...inspected.manifest,
              agendas: inspected.manifest.agendas.filter((a) => allowedSet.has(a.agendaId)),
            },
            agendas: filteredDocs,
            conflicts: filteredConflicts,
            hasConflicts: filteredConflicts.length > 0,
          };
        }
      }

      const res = await backupZipManager.restoreBackupArchive(targetArchive, {
        conflictResolutions: options?.conflictResolutions,
        defaultConflictAction: options?.defaultConflictAction ?? 'copy_new_id',
      });
      await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: false });

      const preferredActiveId =
        res.restoredAgendas.length === 1
          ? res.restoredAgendas[0].finalAgendaId
          : res.updatedIndex.activeAgendaId ||
            res.restoredAgendas[0]?.finalAgendaId ||
            OfflineDB.getActiveAgendaId();

      if (preferredActiveId && preferredActiveId !== OfflineDB.getActiveAgendaId()) {
        await OfflineDB.switchAgenda(preferredActiveId);
      }

      return {
        ...res,
        activeAgendaId: OfflineDB.getActiveAgendaId(),
      };
    });
  },
};

if (typeof window !== 'undefined') {
  const win = window as unknown as {
    StandaloneStorage: typeof StandaloneStorage;
    AgendaPowerGovernor: typeof appPowerGovernor;
  };
  win.StandaloneStorage = StandaloneStorage;
  win.AgendaPowerGovernor = appPowerGovernor;
}
export default StandaloneStorage;
