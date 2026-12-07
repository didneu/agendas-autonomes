/**
 * @file src/storage/ioAndSync/localAdapters.ts
 * @description Pôle 3 (Lecture, Écriture Atomique & Synchronisation) — Implémentations locales
 * de `StorageAdapter` :
 * - Mode 1 (`fsa`) : Dossier local PC/Mac/Android SAF (`window.showDirectoryPicker()`) avec verrou
 *   par fichier (`withFileLock`), fermeture garantie du flux d'écriture dans `finally`, et relecture
 *   de contrôle JSON post-écriture.
 * - Mode 2 (`browser`) : Stockage universel IndexedDB (`MesAgendasStandaloneEngine_v1`) avec
 *   export/import manuel de fichiers JSON et d'archives `.zip`.
 *
 * @invariant RÈGLE PERMANENTE — RÉPERTOIRES VIRTUELS GOOGLE DRIVE / ANDROID SAF (`Mes-agendas_autonomes`) :
 * Toute modification ou nouvelle méthode dans `FsaStorageAdapter` (ou ses appelants) DOIT respecter
 * le contrat défini dans `ARCHITECTURE_MAP.md` (§ 4) :
 * - Lecture : supporter les flux pipe `content://` (`readBlobAsUtf8` / `readBlobAsBytes` / `FileReader`)
 *   et charger systématiquement `ensureWritableOverridesLoaded(root)` (`writable_file_v1:<folderKey>:<file>`).
 * - Écriture / Suppression : ne jamais exiger `move()`, supporter `createWritable({ mode: 'siloed' })`,
 *   toujours vérifier `typeof dir.removeEntry === 'function'`, remplacer les entrées synchronisées depuis PC
 *   sans `FLAG_SUPPORTS_WRITE`, et replier sur `showSaveFilePicker({ startIn: root })` si `create: true` est bloqué.
 * - Sous-dossiers `medias/` & `backups/` bloqués : replier les sauvegardes `backup_*.zip` à la racine du dossier
 *   virtuel (`writeBackupZipToVirtualRoot`) et laisser `StorageEngine` conserver les médias en Base64 intégré.
 * - Si cette solution évolue : préserver la compatibilité des clés `writable_file_v1:*` dans `STORE_FSA_HANDLES`,
 *   mettre à jour `ARCHITECTURE_MAP.md` (§ 4) et étendre le test E2E dédié dans `src/__tests__/storageConnection.test.ts`.
 */

import {
  isAndroidSafWriteBlockedError,
  isTransientFsaLockError,
  readSafCompatibleBytes,
  readSafCompatibleText,
  toExactArrayBuffer,
  type StandaloneIdbStore,
} from '../connection/idbAndConnectionHelpers.ts';
import { appPowerGovernor } from '../connection/powerGovernor.ts';
import {
  BACKUPS_SUBDIR_NAME,
  MEDIAS_SUBDIR_NAME,
  StorageEngineError,
  VALID_BACKUP_FILENAME_REGEX,
  VALID_JSON_FILENAME_REGEX,
  VALID_MEDIA_FILENAME_REGEX,
  VALID_OPS_FILENAME_REGEX,
  type BackupFileMeta,
  type ConflictDuplicateFileDescriptor,
  type FileStatMeta,
  type FsaAdapterOptions,
  type FsaDirectoryHandle,
  type FsaFileHandle,
  type FsaWritableFileStream,
  type ReadJsonResult,
  type StorageAdapter,
  type StorageMode,
  type StoredMirrorEntry,
  type WindowWithDirectoryPicker,
} from '../connection/storageTypesAndSession.ts';
import {
  assertValidBackupFilename,
  assertValidJsonFilename,
  assertValidMediaFilename,
  assertValidOpsFilename,
  attachPayloadSha256,
  buildAgendaOpsFilename,
  extractRevisionAndLastModified,
  parseSyncConflictDuplicateFilename,
  sanitizeAndParseStorageJson,
  serializeVerifiedStorageJson,
  sha256Hex,
} from './jsonIntegrityAndFilenames.ts';
import {
  extToSafeMediaMimeType,
  hydrateAgendaDocMedias,
} from './mediaAndFastOpsLog.ts';

// ----------------------------------------------------------------------------
// MODE 1 : `fsa` — Local PC/Mac/Android SAF (`window.showDirectoryPicker()`)
// ----------------------------------------------------------------------------

interface FsaDirEntriesSnapshot {
  atMs: number;
  byName: Map<string, FsaFileHandle[]>;
  agendaFiles: string[];
  conflictDuplicates: Array<{
    descriptor: ConflictDuplicateFileDescriptor;
    handle: FsaFileHandle;
    deletableByName: boolean;
  }>;
}

export class FsaStorageAdapter implements StorageAdapter {
  readonly mode: StorageMode = 'fsa';
  readonly isRemoteNetworkAdapter = false;
  private readonly idb: StandaloneIdbStore;
  private dirHandle: FsaDirectoryHandle | null = null;
  private sessionAuthorizedReadWrite = false;
  private atomicMoveUnsupported = false;
  private manualSyncGestureUntilMs = 0;
  private readonly fileHandleCache = new Map<string, FsaFileHandle>();
  private readonly writableFileHandleOverrides = new Map<string, FsaFileHandle>();
  private readonly checkedMissingWritableOverrides = new Set<string>();
  private writableOverridesHydratedFolder: string | null = null;
  private readonly bakMirrorInitialized = new Set<string>();
  private readonly pendingBakWriteByFile = new Map<string, Promise<void>>();
  private dirSnapshotCache: FsaDirEntriesSnapshot | null = null;
  private initialDirScanCompleted = false;
  private readonly duplicateFileNames = new Set<string>();
  private readonly knownOpsFiles = new Set<string>();
  private readonly opsHandleCache = new Map<string, FsaFileHandle>();
  private mediasDirHandleCache: FsaDirectoryHandle | null = null;
  private readonly knownMediaFiles = new Set<string>();
  private readonly fileLocks = new Map<string, Promise<unknown>>();
  private fsObserver: { observe: (h: FsaDirectoryHandle) => Promise<void>; disconnect: () => void } | null = null;
  private observedDirHandle: FsaDirectoryHandle | null = null;
  private lastOwnWriteAtMs = 0;
  private degradedSessionDismissed = false;
  private lastPermissionDeniedState = false;
  private readonly readRetryCount: number;
  private readonly readRetryDelayMs: number;
  private readonly writeRetryCount: number;
  private readonly writeRetryDelayMs: number;
  private static readonly HANDLE_KEY = 'primary_agenda_dir';
  private static readonly WRITABLE_FILE_HANDLE_PREFIX = 'writable_file_v1:';

  constructor(
    idb: StandaloneIdbStore,
    initialHandle?: FsaDirectoryHandle | null,
    options?: FsaAdapterOptions
  ) {
    this.idb = idb;
    this.dirHandle = initialHandle ?? null;
    this.readRetryCount =
      typeof options?.readRetryCount === 'number' && options.readRetryCount >= 0
        ? Math.trunc(options.readRetryCount)
        : 5;
    this.readRetryDelayMs =
      typeof options?.readRetryDelayMs === 'number' && options.readRetryDelayMs >= 0
        ? Math.trunc(options.readRetryDelayMs)
        : 200;
    this.writeRetryCount =
      typeof options?.writeRetryCount === 'number' && options.writeRetryCount >= 0
        ? Math.trunc(options.writeRetryCount)
        : 2;
    this.writeRetryDelayMs =
      typeof options?.writeRetryDelayMs === 'number' && options.writeRetryDelayMs >= 0
        ? Math.trunc(options.writeRetryDelayMs)
        : 80;
  }

  /**
   * Verrou local (Mutex Promise queue) par nom de fichier sérialisant strictement toutes les
   * opérations de lecture/écriture/suppression locales sur l'instance courante.
   */
  private withFileLock<R>(lockKey: string, operation: () => Promise<R>): Promise<R> {
    const previous = this.fileLocks.get(lockKey) ?? Promise.resolve();
    const run = previous.then(
      () => operation(),
      () => operation()
    );
    const cleanup = (): void => {
      if (this.fileLocks.get(lockKey) === tracked) {
        this.fileLocks.delete(lockKey);
      }
    };
    const tracked = run.then(cleanup, cleanup);
    this.fileLocks.set(lockKey, tracked);
    return run;
  }

  private disconnectDirectoryObserver(): void {
    if (this.fsObserver) {
      try {
        this.fsObserver.disconnect();
      } catch {
        // ignore
      }
      this.fsObserver = null;
    }
    this.observedDirHandle = null;
    appPowerGovernor.setNativeObserverActive(false);
  }

  private tryAttachNativeDirectoryObserver(handle: FsaDirectoryHandle | null): void {
    if (!handle) return;
    if (this.fsObserver && this.observedDirHandle === handle) return;
    const ObserverCtor = (
      globalThis as unknown as {
        FileSystemObserver?: new (
          cb: (records: Array<{ relativePathComponents?: string[]; changedHandle?: { name?: string } }>) => void
        ) => { observe: (h: FsaDirectoryHandle) => Promise<void>; disconnect: () => void };
      }
    ).FileSystemObserver;
    if (typeof ObserverCtor !== 'function') return;

    this.disconnectDirectoryObserver();
    try {
      const obs = new ObserverCtor((records) => {
        if (Date.now() - this.lastOwnWriteAtMs < 1200) return;
        let hasRelevantChange = false;
        for (const rec of records || []) {
          const name = String(
            rec?.relativePathComponents?.[rec.relativePathComponents.length - 1] ??
              rec?.changedHandle?.name ??
              ''
          );
          if (
            !name ||
            name.endsWith('.tmp') ||
            name.endsWith('.bak') ||
            name.endsWith('.crswap') ||
            name.endsWith('.lock')
          ) {
            continue;
          }
          if (name.endsWith('.json')) {
            this.dirSnapshotCache = null;
            hasRelevantChange = true;
          }
        }
        if (hasRelevantChange || !records || records.length === 0) {
          appPowerGovernor.notifyExternalChangeDetected();
        }
      });
      this.fsObserver = obs;
      this.observedDirHandle = handle;
      void obs
        .observe(handle)
        .then(() => {
          if (this.fsObserver === obs) {
            appPowerGovernor.setNativeObserverActive(true);
          }
        })
        .catch(() => {
          if (this.fsObserver === obs) {
            this.disconnectDirectoryObserver();
          }
        });
    } catch {
      this.disconnectDirectoryObserver();
    }
  }

  disposeDirectoryObserver(): void {
    this.disconnectDirectoryObserver();
  }

  private resetLocalHandleCaches(): void {
    this.disconnectDirectoryObserver();
    this.atomicMoveUnsupported = false;
    this.fileHandleCache.clear();
    this.writableFileHandleOverrides.clear();
    this.checkedMissingWritableOverrides.clear();
    this.writableOverridesHydratedFolder = null;
    this.bakMirrorInitialized.clear();
    this.pendingBakWriteByFile.clear();
    this.dirSnapshotCache = null;
    this.initialDirScanCompleted = false;
    this.duplicateFileNames.clear();
    this.knownOpsFiles.clear();
    this.opsHandleCache.clear();
    this.mediasDirHandleCache = null;
    this.knownMediaFiles.clear();
  }

  static isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return typeof (window as unknown as WindowWithDirectoryPicker).showDirectoryPicker === 'function';
  }

  static isMobileDevice(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = String(navigator.userAgent || '');
    return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  }

  static isBrowserUserActivationActive(): boolean {
    if (
      typeof navigator !== 'undefined' &&
      'userActivation' in navigator &&
      navigator.userActivation &&
      typeof navigator.userActivation.isActive === 'boolean'
    ) {
      return Boolean(navigator.userActivation.isActive);
    }
    return false;
  }

  markManualSyncGestureWindow(durationMs = 8000): void {
    this.manualSyncGestureUntilMs = Math.max(
      this.manualSyncGestureUntilMs,
      Date.now() + Math.max(0, durationMs)
    );
  }

  isWithinManualSyncGestureWindow(): boolean {
    return Date.now() < this.manualSyncGestureUntilMs;
  }

  setDegradedSessionDismissed(dismissed: boolean): void {
    this.degradedSessionDismissed = Boolean(dismissed);
    if (this.degradedSessionDismissed) {
      this.manualSyncGestureUntilMs = 0;
    }
  }

  isDegradedSessionDismissed(): boolean {
    return this.degradedSessionDismissed;
  }

  wasLastPermissionDenied(): boolean {
    return this.lastPermissionDeniedState;
  }

  private hasActiveGestureOrSyncWindow(): boolean {
    return (
      FsaStorageAdapter.isBrowserUserActivationActive() ||
      Date.now() < this.manualSyncGestureUntilMs
    );
  }

  private buildWritableOverrideKey(root: FsaDirectoryHandle, safeFile: string): string {
    const folderKey = String(root.name || 'default_dir').trim() || 'default_dir';
    return `${FsaStorageAdapter.WRITABLE_FILE_HANDLE_PREFIX}${folderKey}:${safeFile}`;
  }

  private async getSavedWritableFileHandle(
    root: FsaDirectoryHandle,
    safeFile: string
  ): Promise<FsaFileHandle | null> {
    const mem = this.writableFileHandleOverrides.get(safeFile);
    if (mem) return mem;
    const key = this.buildWritableOverrideKey(root, safeFile);
    if (this.checkedMissingWritableOverrides.has(key)) {
      return null;
    }
    const loaded = await this.idb.getFsaFileHandle(key).catch(() => null);
    if (loaded) {
      this.writableFileHandleOverrides.set(safeFile, loaded);
      return loaded;
    }
    this.checkedMissingWritableOverrides.add(key);
    return null;
  }

  private async saveWritableFileHandle(
    root: FsaDirectoryHandle,
    safeFile: string,
    handle: FsaFileHandle
  ): Promise<void> {
    const key = this.buildWritableOverrideKey(root, safeFile);
    this.checkedMissingWritableOverrides.delete(key);
    this.writableFileHandleOverrides.set(safeFile, handle);
    await this.idb.putFsaFileHandle(key, handle).catch(() => {});
  }

  private buildWritableOverridePrefix(root: FsaDirectoryHandle): string {
    const folderKey = String(root.name || 'default_dir').trim() || 'default_dir';
    return `${FsaStorageAdapter.WRITABLE_FILE_HANDLE_PREFIX}${folderKey}:`;
  }

  private async ensureWritableOverridesLoaded(root: FsaDirectoryHandle): Promise<void> {
    const prefix = this.buildWritableOverridePrefix(root);
    if (this.writableOverridesHydratedFolder === prefix) {
      return;
    }
    this.writableOverridesHydratedFolder = prefix;
    const persisted = await this.idb.listFsaFileHandlesByPrefix(prefix).catch(() => []);
    for (const { key, handle } of persisted) {
      const filename = key.slice(prefix.length);
      if (filename && !this.writableFileHandleOverrides.has(filename)) {
        this.writableFileHandleOverrides.set(filename, handle);
      }
    }
  }

  private async deleteSavedWritableFileHandle(
    root: FsaDirectoryHandle,
    safeFile: string
  ): Promise<void> {
    const key = this.buildWritableOverrideKey(root, safeFile);
    this.writableFileHandleOverrides.delete(safeFile);
    this.checkedMissingWritableOverrides.add(key);
    await this.idb.deleteFsaFileHandle(key).catch(() => {});
  }

  hasLiveDirectoryHandle(): boolean {
    return this.dirHandle !== null;
  }

  isSessionAuthorizedReadWrite(): boolean {
    return this.dirHandle !== null && this.sessionAuthorizedReadWrite;
  }

  getDirectoryName(): string | null {
    return this.dirHandle?.name || null;
  }

  getActiveDirectoryHandle(): FsaDirectoryHandle | null {
    return this.dirHandle;
  }

  async peekCachedDirectoryName(): Promise<string | null> {
    if (this.dirHandle?.name) return this.dirHandle.name;
    const saved = await this.idb.getFsaHandle(FsaStorageAdapter.HANDLE_KEY);
    if (saved) {
      this.dirHandle = saved;
      return saved.name || null;
    }
    return null;
  }

  async pickDirectory(): Promise<FsaDirectoryHandle> {
    if (!FsaStorageAdapter.isSupported()) {
      throw new StorageEngineError(
        'Votre navigateur ne prend pas en charge la sélection directe de dossier local (showDirectoryPicker). Utilisez le mode Navigateur universel ou Cloud Distant.',
        'FSA_NOT_SUPPORTED'
      );
    }
    this.markManualSyncGestureWindow(8000);
    const picker = (window as unknown as WindowWithDirectoryPicker).showDirectoryPicker!;
    let handle: FsaDirectoryHandle;
    try {
      handle = await picker({ id: 'mes_agendas_root', mode: 'readwrite' });
    } catch (err) {
      const errName = err && typeof err === 'object' ? String((err as { name?: unknown }).name || '') : '';
      if (
        err instanceof TypeError ||
        errName === 'NotSupportedError' ||
        errName === 'InvalidArgumentError'
      ) {
        handle = await picker({ mode: 'readwrite' });
      } else {
        throw err;
      }
    }
    this.dirHandle = handle;
    this.sessionAuthorizedReadWrite = true;
    this.degradedSessionDismissed = false;
    this.lastPermissionDeniedState = false;
    this.resetLocalHandleCaches();
    await this.ensureWritableOverridesLoaded(handle);
    this.tryAttachNativeDirectoryObserver(handle);
    await this.idb.putFsaHandle(FsaStorageAdapter.HANDLE_KEY, handle).catch(() => {});
    return handle;
  }

  async setDirectoryHandle(handle: FsaDirectoryHandle, markAuthorized = false): Promise<void> {
    this.dirHandle = handle;
    if (markAuthorized) {
      this.sessionAuthorizedReadWrite = true;
      this.degradedSessionDismissed = false;
      this.lastPermissionDeniedState = false;
    }
    this.resetLocalHandleCaches();
    await this.ensureWritableOverridesLoaded(handle);
    if (markAuthorized) {
      this.tryAttachNativeDirectoryObserver(handle);
    }
    await this.idb.putFsaHandle(FsaStorageAdapter.HANDLE_KEY, handle).catch(() => {});
  }

  /**
   * Indique si un dossier local est bien mémorisé dans IndexedDB mais attend simplement
   * une action utilisateur (`state === 'prompt'`) pour réactiver l'accès sur cette session.
   */
  async needsSessionGesturePermission(requestWritePermission = true): Promise<boolean> {
    try {
      const handle = this.dirHandle ?? (await this.idb.getFsaHandle(FsaStorageAdapter.HANDLE_KEY));
      if (!handle) return false;
      this.dirHandle = handle;
      if (this.sessionAuthorizedReadWrite) return false;
      if (typeof handle.queryPermission === 'function') {
        const permMode: 'read' | 'readwrite' = requestWritePermission ? 'readwrite' : 'read';
        const state = await handle.queryPermission({ mode: permMode });
        return state === 'prompt';
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Demande détaillée d'autorisation sur le dossier local/virtuel mémorisé :
   * - En geste utilisateur synchrone (`fromAutoBoot !== true`), si `this.dirHandle` est déjà chargé en RAM,
   *   invoque `requestPermission` dans le tick synchrone courant AVANT tout `await` (conformité Chromium / Android SAF).
   * - Distingue explicitement `gesture_required` (`SecurityError` / absence de geste), `permission_denied`, `user_cancelled` et `error`.
   */
  async requestSessionPermissionDetailed(
    requestWritePermission = true,
    options?: { fromAutoBoot?: boolean }
  ): Promise<{
    granted: boolean;
    reason?: 'gesture_required' | 'permission_denied' | 'user_cancelled' | 'no_handle' | 'error';
    errorMessage?: string;
  }> {
    const fromAutoBoot = Boolean(options?.fromAutoBoot);
    if (!fromAutoBoot) {
      this.degradedSessionDismissed = false;
      this.markManualSyncGestureWindow(8000);
    }

    const permMode: 'read' | 'readwrite' = requestWritePermission ? 'readwrite' : 'read';

    const classifyPermError = (
      err: unknown
    ): {
      reason: 'gesture_required' | 'permission_denied' | 'user_cancelled' | 'error';
      errorMessage: string;
    } => {
      const errName =
        err && typeof err === 'object' ? String((err as { name?: unknown }).name || '') : '';
      const errMsg = err instanceof Error ? err.message : String(err || '');
      if (errName === 'SecurityError' || /user gesture|activation/i.test(errMsg)) {
        return {
          reason: 'gesture_required',
          errorMessage:
            errMsg ||
            "Le navigateur exige une interaction directe (clic utilisateur) pour demander l'accès au dossier.",
        };
      }
      if (errName === 'AbortError' || /abort|cancel|annul/i.test(errMsg)) {
        return {
          reason: 'user_cancelled',
          errorMessage: errMsg || "La demande d'accès au dossier a été annulée par l'utilisateur.",
        };
      }
      if (errName === 'NotAllowedError' || /notallowed|denied|refus/i.test(errMsg)) {
        this.lastPermissionDeniedState = true;
        return {
          reason: 'permission_denied',
          errorMessage: errMsg || "L'accès au dossier a été refusé par l'utilisateur ou le système.",
        };
      }
      return {
        reason: 'error',
        errorMessage: errMsg || "Erreur inattendue lors de la vérification des droits sur le dossier.",
      };
    };

    try {
      // Capture synchrone du geste utilisateur AVANT tout `await` si le handle est déjà en mémoire vive
      if (
        !fromAutoBoot &&
        this.dirHandle &&
        !this.sessionAuthorizedReadWrite &&
        typeof this.dirHandle.requestPermission === 'function'
      ) {
        let syncPermPromise: Promise<'granted' | 'denied' | 'prompt'>;
        try {
          syncPermPromise = this.dirHandle.requestPermission({ mode: permMode });
        } catch (syncErr) {
          const classified = classifyPermError(syncErr);
          return { granted: false, ...classified };
        }
        const liveHandle = this.dirHandle;
        const requestedState = await Promise.race<'granted' | 'denied' | 'prompt' | 'timeout'>([
          syncPermPromise,
          new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 15000)),
        ]);
        if (requestedState === 'granted') {
          if (requestWritePermission) {
            this.sessionAuthorizedReadWrite = true;
          }
          this.degradedSessionDismissed = false;
          this.lastPermissionDeniedState = false;
          await this.ensureWritableOverridesLoaded(liveHandle);
          this.tryAttachNativeDirectoryObserver(liveHandle);
          return { granted: true };
        }
        if (requestedState === 'denied') {
          this.sessionAuthorizedReadWrite = false;
          this.lastPermissionDeniedState = true;
          return {
            granted: false,
            reason: 'permission_denied',
            errorMessage: "Permission d'accès en lecture/écriture refusée par l'utilisateur (denied).",
          };
        }
        return {
          granted: false,
          reason: 'user_cancelled',
          errorMessage:
            requestedState === 'timeout'
              ? "Délai d'attente dépassé lors de la demande d'autorisation système."
              : "La boîte d'autorisation du dossier a été refermée sans accorder l'accès.",
        };
      }

      if (!this.dirHandle) {
        this.dirHandle = await this.idb.getFsaHandle(FsaStorageAdapter.HANDLE_KEY);
      }
      if (!this.dirHandle) {
        return {
          granted: false,
          reason: 'no_handle',
          errorMessage: 'Aucun répertoire mémorisé dans le navigateur.',
        };
      }

      await this.ensureWritableOverridesLoaded(this.dirHandle);

      if (typeof this.dirHandle.queryPermission === 'function') {
        const current = await this.dirHandle
          .queryPermission({ mode: permMode })
          .catch(() => 'prompt' as const);
        if (current === 'granted') {
          if (requestWritePermission) {
            this.sessionAuthorizedReadWrite = true;
          }
          this.degradedSessionDismissed = false;
          this.lastPermissionDeniedState = false;
          this.tryAttachNativeDirectoryObserver(this.dirHandle);
          return { granted: true };
        }
        if (current === 'denied') {
          this.sessionAuthorizedReadWrite = false;
          this.lastPermissionDeniedState = true;
          return {
            granted: false,
            reason: 'permission_denied',
            errorMessage:
              "L'autorisation d'accès au répertoire est bloquée ou refusée dans le navigateur (état 'denied').",
          };
        }
      }

      if (typeof this.dirHandle.requestPermission === 'function') {
        try {
          const requestedState = await Promise.race<'granted' | 'denied' | 'prompt' | 'timeout'>([
            this.dirHandle.requestPermission({ mode: permMode }),
            new Promise<'timeout'>((resolve) =>
              setTimeout(() => resolve('timeout'), fromAutoBoot ? 2500 : 15000)
            ),
          ]);
          if (requestedState === 'granted') {
            if (requestWritePermission) {
              this.sessionAuthorizedReadWrite = true;
            }
            this.degradedSessionDismissed = false;
            this.lastPermissionDeniedState = false;
            await this.ensureWritableOverridesLoaded(this.dirHandle);
            this.tryAttachNativeDirectoryObserver(this.dirHandle);
            return { granted: true };
          }
          if (requestedState === 'denied') {
            this.sessionAuthorizedReadWrite = false;
            this.lastPermissionDeniedState = true;
            return {
              granted: false,
              reason: 'permission_denied',
              errorMessage: "Permission d'accès au répertoire refusée (état 'denied').",
            };
          }
          if (fromAutoBoot && !FsaStorageAdapter.isBrowserUserActivationActive()) {
            return {
              granted: false,
              reason: 'gesture_required',
              errorMessage:
                "Une validation explicite par clic utilisateur est requise par le navigateur pour autoriser l'accès au dossier.",
            };
          }
          return {
            granted: false,
            reason: 'user_cancelled',
            errorMessage: "La demande d'autorisation du dossier n'a pas été validée.",
          };
        } catch (reqErr) {
          const classified = classifyPermError(reqErr);
          return { granted: false, ...classified };
        }
      }

      if (requestWritePermission) {
        this.sessionAuthorizedReadWrite = true;
      }
      this.degradedSessionDismissed = false;
      this.lastPermissionDeniedState = false;
      return { granted: true };
    } catch (err) {
      const classified = classifyPermError(err);
      return { granted: false, ...classified };
    }
  }

  /**
   * Redemande l'autorisation système sur le dossier local mémorisé lors d'un geste utilisateur actif
   * (clic sur la pastille de synchronisation ou première action dans l'application).
   */
  async requestSessionPermissionFromGesture(requestWritePermission = true): Promise<boolean> {
    const res = await this.requestSessionPermissionDetailed(requestWritePermission, {
      fromAutoBoot: false,
    });
    return res.granted;
  }

  /**
   * Vérifie sur geste utilisateur explicite (clic Synchroniser) que l'autorisation réelle d'écriture
   * n'a pas été rétrogradée en arrière-plan par Android Chrome (`state === 'prompt'`).
   */
  async ensureGestureWriteReady(): Promise<boolean> {
    this.degradedSessionDismissed = false;
    this.markManualSyncGestureWindow(8000);
    if (
      this.dirHandle &&
      !this.sessionAuthorizedReadWrite &&
      typeof this.dirHandle.requestPermission === 'function' &&
      FsaStorageAdapter.isBrowserUserActivationActive()
    ) {
      const direct = await this.requestSessionPermissionDetailed(true, { fromAutoBoot: false });
      return direct.granted;
    }
    try {
      if (!this.dirHandle) {
        this.dirHandle = await this.idb.getFsaHandle(FsaStorageAdapter.HANDLE_KEY);
      }
      if (!this.dirHandle) return false;
      await this.ensureWritableOverridesLoaded(this.dirHandle);
      if (typeof this.dirHandle.queryPermission === 'function') {
        const current = await this.dirHandle
          .queryPermission({ mode: 'readwrite' })
          .catch(() => (this.sessionAuthorizedReadWrite ? ('granted' as const) : ('prompt' as const)));
        if (current === 'granted') {
          this.sessionAuthorizedReadWrite = true;
          this.lastPermissionDeniedState = false;
          this.tryAttachNativeDirectoryObserver(this.dirHandle);
          return true;
        }
        if (current === 'denied') {
          this.sessionAuthorizedReadWrite = false;
          this.lastPermissionDeniedState = true;
          return false;
        }
        if (!this.sessionAuthorizedReadWrite || FsaStorageAdapter.isBrowserUserActivationActive()) {
          return await this.requestSessionPermissionFromGesture(true);
        }
        return true;
      }
      this.sessionAuthorizedReadWrite = true;
      return true;
    } catch {
      return this.sessionAuthorizedReadWrite;
    }
  }

  /**
   * Vérifie ou redemande immédiatement la permission d'accès au dossier pendant que le geste
   * utilisateur (tap sur smartphone) est encore actif, AVANT toute dérivation PBKDF2 asynchrone.
   */
  async verifyAccessBeforeSave(requestWritePermission = true): Promise<void> {
    this.degradedSessionDismissed = false;
    this.markManualSyncGestureWindow(8000);
    await this.ensureDirectoryHandle(requestWritePermission);
  }

  private async ensureDirectoryHandle(requestWritePermission = true): Promise<FsaDirectoryHandle> {
    if (!this.dirHandle) {
      this.dirHandle = await this.idb.getFsaHandle(FsaStorageAdapter.HANDLE_KEY);
    }
    if (!this.dirHandle) {
      throw new StorageEngineError(
        'Aucun dossier local sélectionné. Veuillez choisir un dossier de travail.',
        'FSA_NO_DIRECTORY_SELECTED'
      );
    }
    await this.ensureWritableOverridesLoaded(this.dirHandle);
    const permMode: 'read' | 'readwrite' = requestWritePermission ? 'readwrite' : 'read';
    if (typeof this.dirHandle.queryPermission === 'function') {
      let state: 'granted' | 'denied' | 'prompt' = 'prompt';
      try {
        state = await this.dirHandle.queryPermission({ mode: permMode });
      } catch {
        // Certains fournisseurs SAF Android lèvent une erreur sur queryPermission malgré un handle valide issu de showDirectoryPicker
        if (this.sessionAuthorizedReadWrite) {
          return this.dirHandle;
        }
      }

      if (state === 'granted') {
        if (requestWritePermission) {
          this.sessionAuthorizedReadWrite = true;
        } else if (!this.sessionAuthorizedReadWrite) {
          try {
            const rwState = await this.dirHandle.queryPermission({ mode: 'readwrite' });
            if (rwState === 'granted') {
              this.sessionAuthorizedReadWrite = true;
            }
          } catch {
            // Conserve l'autorisation de lecture acquise
          }
        }
        this.lastPermissionDeniedState = false;
        this.tryAttachNativeDirectoryObserver(this.dirHandle);
        return this.dirHandle;
      }

      if (state === 'denied') {
        this.sessionAuthorizedReadWrite = false;
        this.lastPermissionDeniedState = true;
        throw new StorageEngineError(
          "Permission d'accès au dossier local refusée par l'utilisateur.",
          'FSA_PERMISSION_DENIED'
        );
      }

      // Si le handle vient d'être sélectionné via showDirectoryPicker({ mode: 'readwrite' }) dans cette session,
      // certains navigateurs mobiles Android SAF renvoient encore 'prompt' sur queryPermission alors que l'OS a déjà accordé l'accès.
      if (this.sessionAuthorizedReadWrite) {
        return this.dirHandle;
      }

      // En mode dégradé local après fermeture manuelle de la modale de refus, aucune opération
      // d'autosauvegarde, changement de vue ou changement d'agenda ne doit relancer `requestPermission`.
      // Hors mode dégradé, on n'appelle `requestPermission` que sur geste utilisateur réel ou fenêtre manuelle explicite.
      const canAutoRequestPermission =
        this.isWithinManualSyncGestureWindow() ||
        (!this.degradedSessionDismissed && FsaStorageAdapter.isBrowserUserActivationActive());

      if (canAutoRequestPermission && typeof this.dirHandle.requestPermission === 'function') {
        try {
          const requestedState = await Promise.race<'granted' | 'denied' | 'prompt' | 'timeout'>([
            this.dirHandle.requestPermission({ mode: permMode }),
            new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 4000)),
          ]);
          if (requestedState === 'granted') {
            if (requestWritePermission) {
              this.sessionAuthorizedReadWrite = true;
            }
            this.degradedSessionDismissed = false;
            this.lastPermissionDeniedState = false;
            this.tryAttachNativeDirectoryObserver(this.dirHandle);
            return this.dirHandle;
          }
          if (requestedState === 'denied') {
            this.sessionAuthorizedReadWrite = false;
            this.lastPermissionDeniedState = true;
            throw new StorageEngineError(
              "Permission d'accès au dossier local refusée par l'utilisateur.",
              'FSA_PERMISSION_DENIED'
            );
          }
        } catch (permErr) {
          if (permErr instanceof StorageEngineError) {
            throw permErr;
          }
        }
      }

      throw new StorageEngineError(
        "Autorisation d'accès au dossier local en attente d'une action utilisateur.",
        'FSA_PERMISSION_PROMPT_REQUIRED'
      );
    }
    return this.dirHandle;
  }

  async isReady(): Promise<boolean> {
    try {
      const handle = this.dirHandle ?? (await this.idb.getFsaHandle(FsaStorageAdapter.HANDLE_KEY));
      if (!handle) return false;
      this.dirHandle = handle;
      await this.ensureWritableOverridesLoaded(handle);
      if (this.sessionAuthorizedReadWrite) {
        return true;
      }
      if (typeof handle.queryPermission === 'function') {
        const state = await handle.queryPermission({ mode: 'readwrite' });
        if (state === 'granted') {
          this.sessionAuthorizedReadWrite = true;
          this.lastPermissionDeniedState = false;
          this.tryAttachNativeDirectoryObserver(handle);
          return true;
        }
        if (state === 'denied') {
          this.lastPermissionDeniedState = true;
        }
        return false;
      }
      this.sessionAuthorizedReadWrite = true;
      this.lastPermissionDeniedState = false;
      return true;
    } catch {
      return false;
    }
  }

  private async readBlobAsUtf8(file: File): Promise<string> {
    return readSafCompatibleText(file);
  }

  private async readBlobAsBytes(file: File): Promise<Uint8Array> {
    return readSafCompatibleBytes(file);
  }

  private async inspectDirectoryEntries(
    root: FsaDirectoryHandle,
    maxAgeMs: number
  ): Promise<FsaDirEntriesSnapshot | null> {
    await this.ensureWritableOverridesLoaded(root);
    if (typeof root.entries !== 'function') {
      this.initialDirScanCompleted = true;
      return null;
    }
    const now = Date.now();
    if (maxAgeMs > 0 && this.dirSnapshotCache && now - this.dirSnapshotCache.atMs <= maxAgeMs) {
      return this.dirSnapshotCache;
    }
    try {
      const byName = new Map<string, FsaFileHandle[]>();
      const agendaSet = new Set<string>();
      const seenOps = new Set<string>();
      const seenDuplicates = new Set<string>();
      const conflictDuplicates: FsaDirEntriesSnapshot['conflictDuplicates'] = [];
      for await (const [entryName, entry] of root.entries()) {
        if (entry.kind !== 'file') continue;
        const trimmed = String(entryName || '').trim();
        if (
          !trimmed ||
          trimmed.endsWith('.bak') ||
          trimmed.endsWith('.tmp') ||
          VALID_BACKUP_FILENAME_REGEX.test(trimmed)
        ) {
          continue;
        }
        const fh = entry as FsaFileHandle;
        if (VALID_OPS_FILENAME_REGEX.test(trimmed)) {
          seenOps.add(trimmed);
          this.opsHandleCache.set(trimmed, fh);
          continue;
        }
        if (VALID_JSON_FILENAME_REGEX.test(trimmed)) {
          const arr = byName.get(trimmed);
          if (arr) {
            arr.push(fh);
          } else {
            byName.set(trimmed, [fh]);
          }
          if (/^agenda_[a-zA-Z0-9_-]{1,80}\.json$/.test(trimmed)) {
            agendaSet.add(trimmed);
          }
          continue;
        }
        const conflictMeta = parseSyncConflictDuplicateFilename(trimmed);
        if (conflictMeta) {
          conflictDuplicates.push({
            descriptor: {
              id: `named:${trimmed}`,
              rawName: trimmed,
              canonicalFile: conflictMeta.canonicalFile,
              agendaId: conflictMeta.agendaId,
            },
            handle: fh,
            deletableByName: true,
          });
        }
      }
      for (const [ovName, ovHandle] of this.writableFileHandleOverrides.entries()) {
        if (!VALID_JSON_FILENAME_REGEX.test(ovName) || byName.has(ovName)) continue;
        try {
          const ovFile = await ovHandle.getFile();
          if (ovFile.size > 0) {
            byName.set(ovName, [ovHandle]);
            if (/^agenda_[a-zA-Z0-9_-]{1,80}\.json$/.test(ovName)) {
              agendaSet.add(ovName);
            }
          }
        } catch (ovErr) {
          if (ovErr && typeof ovErr === 'object' && (ovErr as { name?: string }).name === 'NotFoundError') {
            await this.deleteSavedWritableFileHandle(root, ovName);
          }
        }
      }
      for (const [fname, handles] of byName.entries()) {
        if (handles.length === 1) {
          this.fileHandleCache.set(fname, handles[0]);
        } else {
          this.fileHandleCache.delete(fname);
          seenDuplicates.add(fname);
          const sameNameAgMatch = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(fname);
          for (let idx = 0; idx < handles.length; idx++) {
            conflictDuplicates.push({
              descriptor: {
                id: `same_name:${fname}:${idx}`,
                rawName: fname,
                canonicalFile: fname,
                agendaId: sameNameAgMatch ? sameNameAgMatch[1] : null,
              },
              handle: handles[idx],
              deletableByName: false,
            });
          }
        }
      }
      this.duplicateFileNames.clear();
      for (const dup of seenDuplicates) {
        this.duplicateFileNames.add(dup);
      }
      this.knownOpsFiles.clear();
      for (const opsName of seenOps) {
        this.knownOpsFiles.add(opsName);
      }
      this.initialDirScanCompleted = true;
      const snap: FsaDirEntriesSnapshot = {
        atMs: Date.now(),
        byName,
        agendaFiles: Array.from(agendaSet).sort(),
        conflictDuplicates,
      };
      this.dirSnapshotCache = snap;
      return snap;
    } catch {
      return null;
    }
  }

  private async readSingleFsaHandle<T>(
    fileHandle: FsaFileHandle,
    safeFile: string,
    allowHydrationRetry: boolean
  ): Promise<ReadJsonResult<T> | null> {
    const maxRetries = allowHydrationRetry ? this.readRetryCount : 1;
    let file: File | null = null;
    let parsed: { empty: true } | { empty: false; data: T; cleanedText: string } = { empty: true };

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      file = await fileHandle.getFile();
      let rawText = file.size === 0 ? '' : await this.readBlobAsUtf8(file);
      if (!rawText && file.size === 0) {
        rawText = await this.readBlobAsUtf8(file);
      }
      try {
        parsed = sanitizeAndParseStorageJson<T>(rawText, safeFile);
      } catch (parseErr) {
        if (
          parseErr instanceof StorageEngineError &&
          parseErr.code === 'CORRUPT_JSON_FILE' &&
          attempt < maxRetries
        ) {
          if (this.readRetryDelayMs > 0) {
            await new Promise((r) => setTimeout(r, this.readRetryDelayMs));
          }
          continue;
        }
        throw parseErr;
      }

      if (!parsed.empty) {
        break;
      }

      if (attempt < maxRetries) {
        if (this.readRetryDelayMs > 0) {
          await new Promise((r) => setTimeout(r, this.readRetryDelayMs));
        }
      }
    }

    if (parsed.empty || !file) {
      return null;
    }

    const { revision, lastModified, lastUpdatedBy } = extractRevisionAndLastModified(parsed.data);
    const lastModMs =
      typeof file.lastModified === 'number' && Number.isFinite(file.lastModified)
        ? file.lastModified
        : Date.now();
    const mtimeIso = new Date(lastModMs).toISOString();
    return {
      data: parsed.data,
      stat: {
        file: safeFile,
        exists: true,
        size: file.size > 0 ? file.size : new TextEncoder().encode(parsed.cleanedText).byteLength,
        mtimeMs: lastModMs,
        mtimeIso,
        ...(revision > 0 ? { revision } : {}),
        ...(lastModified ? { lastModified } : {}),
        ...(lastUpdatedBy ? { lastUpdatedBy } : {}),
      },
    };
  }

  private isBetterReadCandidate<T>(
    candidate: ReadJsonResult<T>,
    currentBest: ReadJsonResult<T> | null
  ): boolean {
    if (!currentBest) return true;
    const candRev = candidate.stat.revision ?? 0;
    const bestRev = currentBest.stat.revision ?? 0;
    if (candRev !== bestRev) return candRev > bestRev;
    const candIso = candidate.stat.lastModified || candidate.stat.mtimeIso || '';
    const bestIso = currentBest.stat.lastModified || currentBest.stat.mtimeIso || '';
    if (candIso && bestIso && candIso !== bestIso) return candIso > bestIso;
    return (candidate.stat.mtimeMs ?? 0) > (currentBest.stat.mtimeMs ?? 0);
  }

  private async openWritableWithSafFallback(handle: FsaFileHandle): Promise<FsaWritableFileStream> {
    try {
      return await handle.createWritable({ keepExistingData: false });
    } catch (openErr) {
      if (openErr instanceof TypeError) {
        return await handle.createWritable();
      }
      const errName =
        openErr && typeof openErr === 'object' ? String((openErr as { name?: unknown }).name || '') : '';
      if (isAndroidSafWriteBlockedError(openErr) || errName === 'InvalidStateError') {
        if (typeof handle.queryPermission === 'function') {
          const fhPerm = await handle
            .queryPermission({ mode: 'readwrite' })
            .catch(() => 'granted' as const);
          if (
            fhPerm === 'prompt' &&
            this.hasActiveGestureOrSyncWindow() &&
            typeof handle.requestPermission === 'function'
          ) {
            const reqPerm = await Promise.race<'granted' | 'denied' | 'prompt' | 'timeout'>([
              handle.requestPermission({ mode: 'readwrite' }),
              new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 3500)),
            ]).catch(() => 'prompt' as const);
            if (reqPerm === 'granted') {
              try {
                return await handle.createWritable({ keepExistingData: false });
              } catch {
                // Poursuit vers les modes siloed / sans options
              }
            }
          }
        }
        try {
          return await handle.createWritable({ keepExistingData: false, mode: 'siloed' });
        } catch {
          // Poursuit vers l'appel sans options
        }
        try {
          return await handle.createWritable();
        } catch {
          throw openErr;
        }
      }
      throw openErr;
    }
  }

  private async writePayloadToFsaHandle(
    handle: FsaFileHandle,
    payload: BufferSource | Blob | string
  ): Promise<void> {
    const writable = await this.openWritableWithSafFallback(handle);
    let streamFailed = false;
    try {
      await writable.write(payload);
    } catch (err) {
      streamFailed = true;
      await writable.abort?.().catch(() => {});
      throw err;
    } finally {
      if (!streamFailed) {
        await writable.close();
      } else {
        await writable.close().catch(() => {});
      }
    }
  }

  private async writeRawBakMirror(
    root: FsaDirectoryHandle,
    safeFile: string,
    serialized: string
  ): Promise<void> {
    const bakName = `${safeFile}.bak`;
    try {
      const bakHandle = await root.getFileHandle(bakName, { create: true });
      await this.writePayloadToFsaHandle(bakHandle, serialized);
      this.bakMirrorInitialized.add(safeFile);
    } catch {
      // Sur un fournisseur virtuel restreint, l'échec optionnel du miroir `.bak` ne bloque jamais l'écriture principale déjà vérifiée
    }
  }

  private async tryReadFromBakAndHeal<T>(
    root: FsaDirectoryHandle,
    safeFile: string
  ): Promise<ReadJsonResult<T> | null> {
    const pendingBak = this.pendingBakWriteByFile.get(safeFile);
    if (pendingBak) {
      await pendingBak.catch(() => {});
    }
    const bakName = `${safeFile}.bak`;
    try {
      const bakHandle = await root.getFileHandle(bakName, { create: false });
      const bakRes = await this.readSingleFsaHandle<T>(bakHandle, safeFile, false);
      if (!bakRes) {
        return null;
      }
      this.bakMirrorInitialized.add(safeFile);
      // Auto-réparation immédiate du fichier principal à partir du miroir `.bak` intègre
      try {
        const healedText = serializeVerifiedStorageJson(bakRes.data, safeFile, true);
        const healHandle = await root.getFileHandle(safeFile, { create: true });
        await this.writePayloadToFsaHandle(healHandle, healedText);
        this.fileHandleCache.set(safeFile, healHandle);
      } catch {
        // Si le dossier est momentanément en lecture seule, on retourne quand même la donnée saine issue de `.bak`
      }
      return bakRes;
    } catch {
      return null;
    }
  }

  private async readBestWithWritableOverride<T>(
    root: FsaDirectoryHandle,
    safeFile: string,
    dirCandidate: ReadJsonResult<T> | null
  ): Promise<ReadJsonResult<T> | null> {
    const savedOverride = await this.getSavedWritableFileHandle(root, safeFile);
    if (!savedOverride) {
      return dirCandidate;
    }
    try {
      const overrideRes = await this.readSingleFsaHandle<T>(savedOverride, safeFile, false);
      if (overrideRes && this.isBetterReadCandidate(overrideRes, dirCandidate)) {
        return overrideRes;
      }
    } catch (err) {
      if (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') {
        await this.deleteSavedWritableFileHandle(root, safeFile);
      } else if (!dirCandidate) {
        throw err;
      }
    }
    return dirCandidate;
  }

  async readJson<T = unknown>(filename: string): Promise<ReadJsonResult<T> | null> {
    const safeFile = assertValidJsonFilename(filename);
    return this.withFileLock(safeFile, async () => {
      const root = await this.ensureDirectoryHandle(false);
      const snap =
        !this.initialDirScanCompleted || this.duplicateFileNames.has(safeFile)
          ? await this.inspectDirectoryEntries(root, 400)
          : null;
      const snapHandles = snap?.byName.get(safeFile);

      // Cas 1 : Plusieurs entrées portent le même nom (conflit Google Drive PC / SAF Android) -> évaluer tous les candidats
      if (snapHandles && snapHandles.length > 1) {
        let bestCandidate: ReadJsonResult<T> | null = null;
        let primaryCorruptError: unknown = null;
        for (const fh of snapHandles) {
          try {
            const candidate = await this.readSingleFsaHandle<T>(fh, safeFile, false);
            if (candidate && this.isBetterReadCandidate(candidate, bestCandidate)) {
              bestCandidate = candidate;
            }
          } catch (candErr) {
            if (
              !primaryCorruptError &&
              candErr instanceof StorageEngineError &&
              candErr.code === 'CORRUPT_JSON_FILE'
            ) {
              primaryCorruptError = candErr;
            }
          }
        }
        if (bestCandidate) {
          return await this.readBestWithWritableOverride<T>(root, safeFile, bestCandidate);
        }
        const bakRecovered = await this.tryReadFromBakAndHeal<T>(root, safeFile);
        if (bakRecovered) {
          return await this.readBestWithWritableOverride<T>(root, safeFile, bakRecovered);
        }
        const overrideOnly = await this.readBestWithWritableOverride<T>(root, safeFile, null);
        if (overrideOnly) return overrideOnly;
        if (primaryCorruptError) throw primaryCorruptError;
        return null;
      }

      // Cas 2 (99,9 % des cas) : Un seul fichier connu ou accès direct O(1) sans re-scanner ni relire deux fois le fichier
      const targetHandle =
        (snapHandles && snapHandles.length === 1 ? snapHandles[0] : null) ??
        this.fileHandleCache.get(safeFile) ??
        null;

      if (targetHandle) {
        try {
          const res = await this.readSingleFsaHandle<T>(targetHandle, safeFile, true);
          if (res) {
            this.fileHandleCache.set(safeFile, targetHandle);
            return await this.readBestWithWritableOverride<T>(root, safeFile, res);
          }
          this.fileHandleCache.delete(safeFile);
          const bakRes = await this.tryReadFromBakAndHeal<T>(root, safeFile);
          return await this.readBestWithWritableOverride<T>(root, safeFile, bakRes);
        } catch (err) {
          this.fileHandleCache.delete(safeFile);
          if (err instanceof StorageEngineError && err.code === 'CORRUPT_JSON_FILE') {
            const bakRecovered = await this.tryReadFromBakAndHeal<T>(root, safeFile);
            if (bakRecovered) {
              return await this.readBestWithWritableOverride<T>(root, safeFile, bakRecovered);
            }
            const overrideRecovered = await this.readBestWithWritableOverride<T>(root, safeFile, null);
            if (overrideRecovered) return overrideRecovered;
            throw err;
          }
          if (!(err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError')) {
            throw err;
          }
        }
      }

      try {
        const fileHandle = await root.getFileHandle(safeFile, { create: false });
        const res = await this.readSingleFsaHandle<T>(fileHandle, safeFile, true);
        if (res) {
          this.fileHandleCache.set(safeFile, fileHandle);
          return await this.readBestWithWritableOverride<T>(root, safeFile, res);
        }
        const bakOnEmpty = await this.tryReadFromBakAndHeal<T>(root, safeFile);
        return await this.readBestWithWritableOverride<T>(root, safeFile, bakOnEmpty);
      } catch (err) {
        if (err instanceof StorageEngineError && err.code === 'CORRUPT_JSON_FILE') {
          const bakRecovered = await this.tryReadFromBakAndHeal<T>(root, safeFile);
          if (bakRecovered) {
            return await this.readBestWithWritableOverride<T>(root, safeFile, bakRecovered);
          }
          const overrideRecovered = await this.readBestWithWritableOverride<T>(root, safeFile, null);
          if (overrideRecovered) return overrideRecovered;
          throw err;
        }
        if (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') {
          const bakOnMissing = await this.tryReadFromBakAndHeal<T>(root, safeFile);
          return await this.readBestWithWritableOverride<T>(root, safeFile, bakOnMissing);
        }
        throw err;
      }
    });
  }

  async listAgendaJsonFiles(): Promise<string[]> {
    const root = await this.ensureDirectoryHandle(false);
    await this.ensureWritableOverridesLoaded(root);
    const snap = await this.inspectDirectoryEntries(root, 600);
    if (snap) {
      return [...snap.agendaFiles];
    }
    const fallbackSet = new Set<string>();
    for (const [ovName, ovHandle] of this.writableFileHandleOverrides.entries()) {
      if (!/^agenda_[a-zA-Z0-9_-]{1,80}\.json$/.test(ovName)) continue;
      const ovFile = await ovHandle.getFile().catch(() => null);
      if (ovFile && ovFile.size > 0) {
        fallbackSet.add(ovName);
      }
    }
    return Array.from(fallbackSet).sort();
  }

  hasDetectedConflictDuplicates(): boolean {
    return (this.dirSnapshotCache?.conflictDuplicates.length ?? 0) > 0;
  }

  async listConflictDuplicateFiles(): Promise<ConflictDuplicateFileDescriptor[]> {
    const root = await this.ensureDirectoryHandle(false);
    const snap = await this.inspectDirectoryEntries(root, 0);
    if (!snap) return [];
    return snap.conflictDuplicates.map((item) => ({ ...item.descriptor }));
  }

  async readConflictDuplicateFile(id: string): Promise<string | null> {
    const root = await this.ensureDirectoryHandle(false);
    const snap = this.dirSnapshotCache ?? (await this.inspectDirectoryEntries(root, 0));
    const entry = snap?.conflictDuplicates.find((c) => c.descriptor.id === id);
    if (!entry) {
      if (id.startsWith('named:')) {
        const rawName = id.slice('named:'.length);
        try {
          const fh = await root.getFileHandle(rawName, { create: false });
          const f = await fh.getFile();
          return await this.readBlobAsUtf8(f);
        } catch {
          return null;
        }
      }
      return null;
    }
    try {
      const f = await entry.handle.getFile();
      return await this.readBlobAsUtf8(f);
    } catch {
      return null;
    }
  }

  async deleteConflictDuplicateFile(id: string): Promise<boolean> {
    const root = await this.ensureDirectoryHandle(true);
    const snap = this.dirSnapshotCache;
    const entry = snap?.conflictDuplicates.find((c) => c.descriptor.id === id);
    if (entry && !entry.deletableByName) {
      if (this.dirSnapshotCache) {
        this.dirSnapshotCache.conflictDuplicates = this.dirSnapshotCache.conflictDuplicates.filter(
          (c) => c.descriptor.id !== id
        );
      }
      return false;
    }
    const rawName = entry ? entry.descriptor.rawName : id.startsWith('named:') ? id.slice('named:'.length) : '';
    if (!rawName || VALID_JSON_FILENAME_REGEX.test(rawName)) {
      return false;
    }
    this.dirSnapshotCache = null;
    if (typeof root.removeEntry !== 'function') {
      return false;
    }
    try {
      await root.removeEntry(rawName);
      return true;
    } catch (err) {
      if (
        (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') ||
        isAndroidSafWriteBlockedError(err)
      ) {
        return false;
      }
      throw err;
    }
  }

  async peekRemoteFileChanges(): Promise<Map<string, FileStatMeta> | null> {
    const root = await this.ensureDirectoryHandle(false);
    const snap = await this.inspectDirectoryEntries(root, 0);
    if (!snap) return null;
    const stats = new Map<string, FileStatMeta>();
    const tasks: Array<Promise<void>> = [];

    for (const [fname, handles] of snap.byName.entries()) {
      tasks.push(
        (async () => {
          let bestSize = 0;
          let bestMtime = 0;
          for (const h of handles) {
            try {
              const f = await h.getFile();
              const m =
                typeof f.lastModified === 'number' && Number.isFinite(f.lastModified)
                  ? f.lastModified
                  : 0;
              if (m > bestMtime || (m === bestMtime && f.size > bestSize)) {
                bestMtime = m;
                bestSize = f.size;
              }
            } catch {
              // ignore
            }
          }
          if (bestSize > 0 || bestMtime > 0) {
            stats.set(fname, {
              file: fname,
              exists: true,
              size: bestSize,
              mtimeMs: bestMtime || null,
              mtimeIso: bestMtime ? new Date(bestMtime).toISOString() : null,
            });
          }
        })()
      );
    }
    for (const [fname, overrideHandle] of this.writableFileHandleOverrides.entries()) {
      if (!VALID_JSON_FILENAME_REGEX.test(fname) && !VALID_OPS_FILENAME_REGEX.test(fname)) {
        continue;
      }
      tasks.push(
        (async () => {
          try {
            const f = await overrideHandle.getFile();
            const m =
              typeof f.lastModified === 'number' && Number.isFinite(f.lastModified)
                ? f.lastModified
                : 0;
            if (f.size > 0 || m > 0) {
              const prev = stats.get(fname);
              const prevM = prev?.mtimeMs ?? 0;
              if (!prev || m > prevM || (m === prevM && f.size > prev.size)) {
                stats.set(fname, {
                  file: fname,
                  exists: true,
                  size: f.size,
                  mtimeMs: m || null,
                  mtimeIso: m ? new Date(m).toISOString() : null,
                });
              }
            }
          } catch {
            // ignore
          }
        })()
      );
    }
    await Promise.all(tasks);
    return stats;
  }

  private async recoverAndroidSafBlockedWrite(
    root: FsaDirectoryHandle,
    safeFile: string,
    failedHandle: FsaFileHandle | null,
    existedBeforeWrite: boolean,
    serialized: string,
    originalErr: unknown
  ): Promise<{ handle: FsaFileHandle; skipBakMirror: boolean }> {
    this.fileHandleCache.delete(safeFile);
    this.dirSnapshotCache = null;

    let existedNonEmptyBefore = existedBeforeWrite;
    if (existedNonEmptyBefore && failedHandle) {
      const existingFile = await failedHandle.getFile().catch(() => null);
      if (existingFile && existingFile.size === 0) {
        existedNonEmptyBefore = false;
      }
    }

    // Étape 1 : Vérification / réacquisition de la permission lecture-écriture si Android l'a suspendue en arrière-plan
    if (typeof root.queryPermission === 'function') {
      const permState = await root
        .queryPermission({ mode: 'readwrite' })
        .catch(() => (this.sessionAuthorizedReadWrite ? ('granted' as const) : ('prompt' as const)));
      if (permState === 'denied') {
        this.sessionAuthorizedReadWrite = false;
        if (!existedNonEmptyBefore && typeof root.removeEntry === 'function') {
          await root.removeEntry(safeFile).catch(() => {});
        }
        throw new StorageEngineError(
          "Permission d'accès au dossier local refusée par l'utilisateur.",
          'FSA_PERMISSION_DENIED'
        );
      }
      if (permState === 'prompt') {
        this.sessionAuthorizedReadWrite = false;
        if (this.hasActiveGestureOrSyncWindow() && typeof root.requestPermission === 'function') {
          const granted = await this.requestSessionPermissionFromGesture(true);
          if (granted) {
            try {
              const reauthorizedHandle = await root.getFileHandle(safeFile, { create: true });
              await this.writePayloadToFsaHandle(reauthorizedHandle, serialized);
              return { handle: reauthorizedHandle, skipBakMirror: false };
            } catch (retryErr) {
              if (!isAndroidSafWriteBlockedError(retryErr)) {
                throw retryErr;
              }
            }
          } else {
            if (!existedNonEmptyBefore && typeof root.removeEntry === 'function') {
              await root.removeEntry(safeFile).catch(() => {});
            }
            throw new StorageEngineError(
              "Autorisation d'écriture sur le dossier en attente d'une action utilisateur.",
              'FSA_PERMISSION_PROMPT_REQUIRED'
            );
          }
        } else {
          if (!existedNonEmptyBefore && typeof root.removeEntry === 'function') {
            await root.removeEntry(safeFile).catch(() => {});
          }
          throw new StorageEngineError(
            "Autorisation d'écriture sur le dossier en attente d'une action utilisateur.",
            'FSA_PERMISSION_PROMPT_REQUIRED'
          );
        }
      }
    }

    // Étape 2 : Si `failedHandle` provenait d'un cache antérieur (ex. ouvert initialement en lecture seule),
    // redemander un FsaFileHandle frais directement auprès du dossier racine autorisé.
    if (failedHandle !== null) {
      try {
        const freshLookupHandle = await root.getFileHandle(safeFile, { create: true });
        if (freshLookupHandle !== failedHandle) {
          await this.writePayloadToFsaHandle(freshLookupHandle, serialized);
          return { handle: freshLookupHandle, skipBakMirror: false };
        }
      } catch (freshErr) {
        if (!isAndroidSafWriteBlockedError(freshErr)) {
          throw freshErr;
        }
      }
    }

    // Étape 3 : Cas des fichiers créés depuis un autre appareil (PC / synchronisation Cloud) dans un dossier virtuel SAF :
    // le document existant refuse l'écrasement en place (`FLAG_SUPPORTS_WRITE` absent), mais le dossier virtuel autorise
    // la création de nouveaux fichiers Chrome et la suppression de l'ancienne entrée.
    if (existedNonEmptyBefore) {
      const bakName = `${safeFile}.bak`;
      let bakExistedBefore = false;
      try {
        const prevBak = await root.getFileHandle(bakName, { create: false }).catch(() => null);
        if (prevBak) {
          const prevFile = await prevBak.getFile().catch(() => null);
          bakExistedBefore = Boolean(prevFile && prevFile.size > 0);
        }
      } catch {
        bakExistedBefore = false;
      }

      let stagedInBak = false;
      try {
        const bakStageHandle = await root.getFileHandle(bakName, { create: true });
        await this.writePayloadToFsaHandle(bakStageHandle, serialized);
        stagedInBak = true;
        this.bakMirrorInitialized.add(safeFile);
      } catch {
        if (!bakExistedBefore && typeof root.removeEntry === 'function') {
          await root.removeEntry(bakName).catch(() => {});
        }
      }

      if (stagedInBak && typeof root.removeEntry === 'function') {
        try {
          await root.removeEntry(safeFile);
          const recreatedHandle = await root.getFileHandle(safeFile, { create: true });
          await this.writePayloadToFsaHandle(recreatedHandle, serialized);
          return { handle: recreatedHandle, skipBakMirror: true };
        } catch (recreateErr) {
          if (!isAndroidSafWriteBlockedError(recreateErr)) {
            throw recreateErr;
          }
        }
      }
    }

    // Étape 4 : Cas où le fournisseur virtuel Android (`ACTION_OPEN_DOCUMENT_TREE`, ex. Google Drive SAF strict)
    // bloque toute création directe par `dirHandle`, mais accepte `ACTION_CREATE_DOCUMENT` (`window.showSaveFilePicker`)
    // qui délivre un `FileSystemFileHandle` persistant directement dans le dossier virtuel.
    if (!existedNonEmptyBefore && typeof root.removeEntry === 'function') {
      await root.removeEntry(safeFile).catch(() => {});
      await root.removeEntry(`${safeFile}.bak`).catch(() => {});
    }

    const savePicker =
      typeof window !== 'undefined'
        ? (window as unknown as WindowWithDirectoryPicker).showSaveFilePicker
        : undefined;

    if (typeof savePicker === 'function') {
      if (!this.hasActiveGestureOrSyncWindow()) {
        throw new StorageEngineError(
          "Synchronisation du dossier virtuel en attente d'une action utilisateur.",
          'FSA_PERMISSION_PROMPT_REQUIRED'
        );
      }
      return await this.withFileLock('__saf_interactive_save_picker__', async () => {
        const alreadyGranted = await this.getSavedWritableFileHandle(root, safeFile);
        if (alreadyGranted) {
          await this.writePayloadToFsaHandle(alreadyGranted, serialized);
          return { handle: alreadyGranted, skipBakMirror: true };
        }
        let pickedHandle: FsaFileHandle;
        try {
          try {
            pickedHandle = await savePicker({
              id: 'mes_agendas_virtual_save',
              suggestedName: safeFile,
              startIn: root,
              types: [
                {
                  description: 'Fichier JSON Mes Agendas Autonomes',
                  accept: { 'application/json': ['.json'] },
                },
              ],
            });
          } catch (pickerOptErr) {
            const pName =
              pickerOptErr && typeof pickerOptErr === 'object'
                ? String((pickerOptErr as { name?: unknown }).name || '')
                : '';
            if (
              pickerOptErr instanceof TypeError ||
              pName === 'NotSupportedError' ||
              pName === 'InvalidArgumentError'
            ) {
              pickedHandle = await savePicker({ suggestedName: safeFile });
            } else {
              throw pickerOptErr;
            }
          }
        } catch (pickerErr) {
          const pErrName =
            pickerErr && typeof pickerErr === 'object'
              ? String((pickerErr as { name?: unknown }).name || '')
              : '';
          if (
            pErrName === 'AbortError' ||
            pErrName === 'SecurityError' ||
            pErrName === 'NotAllowedError'
          ) {
            throw new StorageEngineError(
              "Synchronisation du dossier virtuel en attente d'une action utilisateur.",
              'FSA_PERMISSION_PROMPT_REQUIRED'
            );
          }
          throw pickerErr;
        }
        await this.writePayloadToFsaHandle(pickedHandle, serialized);
        await this.saveWritableFileHandle(root, safeFile, pickedHandle);
        return { handle: pickedHandle, skipBakMirror: true };
      });
    }

    throw originalErr;
  }

  async writeJson(filename: string, data: unknown): Promise<FileStatMeta> {
    const safeFile = assertValidJsonFilename(filename);
    const serialized = serializeVerifiedStorageJson(data, safeFile, true);
    const encodedBytes = new TextEncoder().encode(serialized);
    return this.withFileLock(safeFile, async () => {
      const pendingPrevBak = this.pendingBakWriteByFile.get(safeFile);
      if (pendingPrevBak) {
        await pendingPrevBak.catch(() => {});
        this.pendingBakWriteByFile.delete(safeFile);
      }

      const root = await this.ensureDirectoryHandle(true);

      const snap =
        !this.initialDirScanCompleted || this.duplicateFileNames.has(safeFile)
          ? await this.inspectDirectoryEntries(root, 800)
          : null;
      const snapHandles = snap?.byName.get(safeFile);

      let existedNonEmptyBefore = false;
      let fileHandle: FsaFileHandle | null = null;

      // Uniquement en présence avérée de doublons Google Drive du même nom, sélectionner le handle de révision supérieure
      if (snapHandles && snapHandles.length > 1) {
        let bestWriteRev = -1;
        let bestWriteSize = -1;
        for (const candidateHandle of snapHandles) {
          const existingFile = await candidateHandle.getFile().catch(() => null);
          const fSize = existingFile?.size ?? 0;
          let fRev = 0;
          if (existingFile && fSize > 0) {
            try {
              const txt = await this.readBlobAsUtf8(existingFile);
              const parsed = sanitizeAndParseStorageJson<unknown>(txt, safeFile);
              if (!parsed.empty) {
                fRev = extractRevisionAndLastModified(parsed.data).revision;
              }
            } catch {
              // ignore
            }
          }
          if (fRev > bestWriteRev || (fRev === bestWriteRev && fSize > bestWriteSize)) {
            bestWriteRev = fRev;
            bestWriteSize = fSize;
            fileHandle = candidateHandle;
            existedNonEmptyBefore = fSize > 0;
          }
        }
      } else if (snapHandles && snapHandles.length === 1) {
        fileHandle = snapHandles[0];
        existedNonEmptyBefore = true;
      } else if (this.fileHandleCache.has(safeFile)) {
        fileHandle = this.fileHandleCache.get(safeFile)!;
        existedNonEmptyBefore = true;
      } else if (!snap) {
        try {
          fileHandle = await root.getFileHandle(safeFile, { create: false });
          existedNonEmptyBefore = true;
        } catch {
          fileHandle = null;
        }
      }

      let verifiedSizeAfterWrite = 0;
      let verifiedMtimeAfterWrite = 0;
      let lastWriteErr: unknown = null;
      for (let attempt = 0; attempt <= this.writeRetryCount; attempt++) {
        let skipBakMirrorForAttempt = false;
        try {
          let wroteViaSavedOverride = false;
          const savedOverride = await this.getSavedWritableFileHandle(root, safeFile);
          if (savedOverride) {
            try {
              await this.writePayloadToFsaHandle(savedOverride, serialized);
              fileHandle = savedOverride;
              wroteViaSavedOverride = true;
              skipBakMirrorForAttempt = true;
            } catch {
              await this.deleteSavedWritableFileHandle(root, safeFile);
            }
          }

          if (!wroteViaSavedOverride) {
            try {
              if (!fileHandle) {
                fileHandle = await root.getFileHandle(safeFile, { create: true });
              }

              // Sur PC/Mac uniquement, tentative optionnelle par `.tmp` + `move(safeFile)` avec repli immédiat vers l'écriture directe :
              // sur Android SAF et les dossiers virtuels, `FileSystemFileHandle.move()` est refusé par le DocumentsProvider système.
              let wroteViaAtomicTmp = false;
              const shouldTryAtomicMove =
                !this.atomicMoveUnsupported &&
                !FsaStorageAdapter.isMobileDevice() &&
                typeof fileHandle.move === 'function';

              if (shouldTryAtomicMove) {
                const tmpName = `${safeFile}.tmp`;
                try {
                  const tmpHandle = await root.getFileHandle(tmpName, { create: true });
                  if (typeof tmpHandle.move === 'function') {
                    await this.writePayloadToFsaHandle(tmpHandle, serialized);
                    await tmpHandle.move(safeFile);
                    fileHandle = tmpHandle;
                    wroteViaAtomicTmp = true;
                  } else {
                    this.atomicMoveUnsupported = true;
                    if (typeof root.removeEntry === 'function') {
                      await root.removeEntry(tmpName).catch(() => {});
                    }
                  }
                } catch {
                  this.atomicMoveUnsupported = true;
                  if (typeof root.removeEntry === 'function') {
                    await root.removeEntry(tmpName).catch(() => {});
                  }
                }
              }

              if (!wroteViaAtomicTmp) {
                await this.writePayloadToFsaHandle(fileHandle, serialized);
              }
            } catch (directErr) {
              if (!isAndroidSafWriteBlockedError(directErr)) {
                throw directErr;
              }
              const recovered = await this.recoverAndroidSafBlockedWrite(
                root,
                safeFile,
                fileHandle,
                existedNonEmptyBefore,
                serialized,
                directErr
              );
              fileHandle = recovered.handle;
              if (recovered.skipBakMirror) {
                skipBakMirrorForAttempt = true;
              }
            }
          }

          if (!fileHandle) {
            throw new StorageEngineError(`Échec d'écriture sur « ${safeFile} ».`, 'FSA_WRITE_FAILED');
          }
          const activeHandle = fileHandle;

          const runConcurrentBak =
            !skipBakMirrorForAttempt && this.bakMirrorInitialized.has(safeFile);
          const bakMirrorPromise = runConcurrentBak
            ? this.writeRawBakMirror(root, safeFile, serialized)
            : null;

          try {
            // Contrôle post-écriture séquentiel O(1) avec légère tolérance de validation asynchrone des fournisseurs virtuels SAF
            const maxVerifyRetries = Math.max(2, this.readRetryCount);
            const verifyDelayMs = Math.min(100, Math.max(20, this.readRetryDelayMs));
            for (let vAttempt = 0; vAttempt <= maxVerifyRetries; vAttempt++) {
              const postWriteFile = await activeHandle.getFile();
              const hasBinarySlice = typeof postWriteFile.slice === 'function';
              const expectedSizeMatches = hasBinarySlice
                ? postWriteFile.size === encodedBytes.byteLength
                : postWriteFile.size === encodedBytes.byteLength ||
                  postWriteFile.size === serialized.length;

              if (postWriteFile.size <= 0 || !expectedSizeMatches) {
                if (vAttempt < maxVerifyRetries && verifyDelayMs > 0) {
                  await new Promise((r) => setTimeout(r, verifyDelayMs));
                  continue;
                }
                throw new StorageEngineError(
                  `Vérification post-écriture échouée : taille disque (${postWriteFile.size} octets) incohérente avec les ${encodedBytes.byteLength} octets écrits sur « ${safeFile} ».`,
                  'CORRUPT_JSON_FILE'
                );
              }

              if (hasBinarySlice) {
                const tailLen = Math.min(256, encodedBytes.byteLength);
                const tailOffset = encodedBytes.byteLength - tailLen;
                const tailSlice = postWriteFile.slice(tailOffset, encodedBytes.byteLength);
                if (tailSlice && typeof tailSlice.arrayBuffer === 'function') {
                  const tailBuf = new Uint8Array(await tailSlice.arrayBuffer());
                  let tailCorrupt = tailBuf.byteLength !== tailLen;
                  if (!tailCorrupt) {
                    for (let idx = 0; idx < tailLen; idx++) {
                      if (tailBuf[idx] !== encodedBytes[tailOffset + idx]) {
                        tailCorrupt = true;
                        break;
                      }
                    }
                  }
                  if (tailCorrupt) {
                    if (vAttempt < maxVerifyRetries && verifyDelayMs > 0) {
                      await new Promise((r) => setTimeout(r, verifyDelayMs));
                      continue;
                    }
                    throw new StorageEngineError(
                      `Vérification post-écriture échouée : octets finaux altérés sur « ${safeFile} ».`,
                      'CORRUPT_JSON_FILE'
                    );
                  }
                }
              }

              verifiedSizeAfterWrite = postWriteFile.size;
              if (
                typeof postWriteFile.lastModified === 'number' &&
                Number.isFinite(postWriteFile.lastModified)
              ) {
                verifiedMtimeAfterWrite = postWriteFile.lastModified;
              }
              break;
            }
          } finally {
            if (bakMirrorPromise) {
              await bakMirrorPromise;
            }
          }
          if (!skipBakMirrorForAttempt && !runConcurrentBak) {
            await this.writeRawBakMirror(root, safeFile, serialized);
          }
          lastWriteErr = null;
          break;
        } catch (writeErr) {
          if (
            writeErr instanceof StorageEngineError &&
            (writeErr.code === 'FSA_PERMISSION_PROMPT_REQUIRED' ||
              writeErr.code === 'FSA_PERMISSION_DENIED')
          ) {
            throw writeErr;
          }
          lastWriteErr = writeErr;
          if (attempt < this.writeRetryCount && isTransientFsaLockError(writeErr)) {
            this.fileHandleCache.delete(safeFile);
            fileHandle = null;
            if (this.writeRetryDelayMs > 0) {
              await new Promise((r) => setTimeout(r, this.writeRetryDelayMs * (attempt + 1)));
            }
            continue;
          }
          break;
        }
      }

      if (lastWriteErr || !fileHandle) {
        this.fileHandleCache.delete(safeFile);
        this.dirSnapshotCache = null;
        if (!existedNonEmptyBefore && typeof root.removeEntry === 'function') {
          await root.removeEntry(safeFile).catch(() => {});
          await root.removeEntry(`${safeFile}.bak`).catch(() => {});
        }
        if (isAndroidSafWriteBlockedError(lastWriteErr)) {
          throw new StorageEngineError(
            `Écriture directe refusée par le système sur le dossier « ${root.name || 'sélectionné'} ». Touchez la pastille de synchronisation ou « 🔑 Rétablir l'autorisation » pour valider l'accès en écriture à ce dossier virtuel.`,
            'FSA_WRITE_NOT_SUPPORTED'
          );
        }
        throw lastWriteErr ?? new StorageEngineError(`Échec d'écriture sur « ${safeFile} ».`, 'FSA_WRITE_FAILED');
      }

      this.fileHandleCache.set(safeFile, fileHandle);
      if (this.dirSnapshotCache) {
        if (!this.dirSnapshotCache.byName.has(safeFile)) {
          this.dirSnapshotCache.byName.set(safeFile, [fileHandle]);
          if (
            /^agenda_[a-zA-Z0-9_-]{1,80}\.json$/.test(safeFile) &&
            !this.dirSnapshotCache.agendaFiles.includes(safeFile)
          ) {
            this.dirSnapshotCache.agendaFiles.push(safeFile);
            this.dirSnapshotCache.agendaFiles.sort();
          }
        }
        this.dirSnapshotCache.atMs = Date.now();
      }
      this.lastOwnWriteAtMs = Date.now();

      const size = verifiedSizeAfterWrite > 0 ? verifiedSizeAfterWrite : encodedBytes.byteLength;
      const mtimeMs = verifiedMtimeAfterWrite > 0 ? verifiedMtimeAfterWrite : Date.now();
      const { revision, lastModified, lastUpdatedBy } = extractRevisionAndLastModified(data);
      return {
        file: safeFile,
        exists: true,
        size,
        mtimeMs,
        mtimeIso: new Date(mtimeMs).toISOString(),
        ...(revision > 0 ? { revision } : {}),
        ...(lastModified ? { lastModified } : {}),
        ...(lastUpdatedBy ? { lastUpdatedBy } : {}),
      };
    });
  }

  async deleteJson(filename: string): Promise<boolean> {
    const safeFile = assertValidJsonFilename(filename);
    return this.withFileLock(safeFile, async () => {
      const pendingPrevBak = this.pendingBakWriteByFile.get(safeFile);
      if (pendingPrevBak) {
        await pendingPrevBak.catch(() => {});
        this.pendingBakWriteByFile.delete(safeFile);
      }
      const root = await this.ensureDirectoryHandle(true);
      const hadSavedOverride = this.writableFileHandleOverrides.has(safeFile);
      await this.deleteSavedWritableFileHandle(root, safeFile);
      this.fileHandleCache.delete(safeFile);
      this.bakMirrorInitialized.delete(safeFile);
      this.duplicateFileNames.delete(safeFile);
      this.dirSnapshotCache = null;
      if (typeof root.removeEntry === 'function') {
        await root.removeEntry(`${safeFile}.bak`).catch(() => {});
        await root.removeEntry(`${safeFile}.tmp`).catch(() => {});
      }
      const agMatch = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(safeFile);
      if (agMatch) {
        const opsName = buildAgendaOpsFilename(agMatch[1]);
        this.knownOpsFiles.delete(opsName);
        this.opsHandleCache.delete(opsName);
        if (typeof root.removeEntry === 'function') {
          await root.removeEntry(opsName).catch(() => {});
          await root.removeEntry(`${opsName}.tmp`).catch(() => {});
        }
      }
      if (typeof root.removeEntry !== 'function') {
        return hadSavedOverride;
      }
      try {
        await root.removeEntry(safeFile);
        return true;
      } catch (err) {
        if (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') {
          return hadSavedOverride;
        }
        if (isAndroidSafWriteBlockedError(err)) {
          if (this.hasActiveGestureOrSyncWindow() && typeof root.requestPermission === 'function') {
            const granted = await this.requestSessionPermissionFromGesture(true);
            if (granted) {
              try {
                await root.removeEntry(safeFile);
                return true;
              } catch (retryDelErr) {
                if (
                  retryDelErr &&
                  typeof retryDelErr === 'object' &&
                  (retryDelErr as { name?: string }).name === 'NotFoundError'
                ) {
                  return hadSavedOverride;
                }
                if (isAndroidSafWriteBlockedError(retryDelErr)) {
                  return hadSavedOverride;
                }
                throw retryDelErr;
              }
            }
          }
          // Si le fournisseur virtuel SAF interdit `removeEntry` sur une entrée synchronisée depuis un PC (`FLAG_SUPPORTS_DELETE` absent),
          // ne pas faire planter la suppression de l'agenda déjà retiré de `index_agendas.json` et marqué dans `recentlyDeletedAgendaIds`.
          return hadSavedOverride;
        }
        throw err;
      }
    });
  }

  async statJson(filename: string): Promise<FileStatMeta | null> {
    const safeFile = assertValidJsonFilename(filename);
    return this.withFileLock(safeFile, async () => {
      const root = await this.ensureDirectoryHandle(false);
      let bestStat: FileStatMeta | null = null;
      const savedOverride = await this.getSavedWritableFileHandle(root, safeFile);
      if (savedOverride) {
        try {
          const ovFile = await savedOverride.getFile();
          if (ovFile.size > 0) {
            const mtimeMs =
              typeof ovFile.lastModified === 'number' && Number.isFinite(ovFile.lastModified)
                ? ovFile.lastModified
                : Date.now();
            bestStat = {
              file: safeFile,
              exists: true,
              size: ovFile.size,
              mtimeMs,
              mtimeIso: new Date(mtimeMs).toISOString(),
            };
          }
        } catch {
          // ignore
        }
      }
      try {
        const fh = await root.getFileHandle(safeFile, { create: false });
        const file = await fh.getFile();
        if (file.size <= 0) return bestStat;
        this.fileHandleCache.set(safeFile, fh);
        const mtimeMs =
          typeof file.lastModified === 'number' && Number.isFinite(file.lastModified)
            ? file.lastModified
            : Date.now();
        if (!bestStat || mtimeMs >= (bestStat.mtimeMs ?? 0)) {
          return {
            file: safeFile,
            exists: true,
            size: file.size,
            mtimeMs,
            mtimeIso: new Date(mtimeMs).toISOString(),
          };
        }
        return bestStat;
      } catch (err) {
        if (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') {
          return bestStat;
        }
        const cachedHandle = this.fileHandleCache.get(safeFile);
        if (cachedHandle) {
          try {
            const file = await cachedHandle.getFile();
            if (file.size <= 0) return bestStat;
            const mtimeMs =
              typeof file.lastModified === 'number' && Number.isFinite(file.lastModified)
                ? file.lastModified
                : Date.now();
            if (!bestStat || mtimeMs >= (bestStat.mtimeMs ?? 0)) {
              return {
                file: safeFile,
                exists: true,
                size: file.size,
                mtimeMs,
                mtimeIso: new Date(mtimeMs).toISOString(),
              };
            }
          } catch {
            // ignore
          }
        }
        return bestStat;
      }
    });
  }

  private async ensureBackupsSubdir(create: boolean): Promise<FsaDirectoryHandle | null> {
    const root = await this.ensureDirectoryHandle(create);
    try {
      return await root.getDirectoryHandle(BACKUPS_SUBDIR_NAME, { create });
    } catch (err) {
      if (
        !create &&
        ((err &&
          typeof err === 'object' &&
          ((err as { name?: string }).name === 'NotFoundError' ||
            (err as { name?: string }).name === 'TypeMismatchError')) ||
          isAndroidSafWriteBlockedError(err))
      ) {
        return null;
      }
      throw err;
    }
  }

  private async writeBackupZipToVirtualRoot(
    root: FsaDirectoryHandle,
    safeZip: string,
    bytes: Uint8Array
  ): Promise<FsaFileHandle> {
    const payloadBuf = toExactArrayBuffer(bytes);
    const savedOverride = await this.getSavedWritableFileHandle(root, safeZip);
    if (savedOverride) {
      try {
        await this.writePayloadToFsaHandle(savedOverride, payloadBuf);
        return savedOverride;
      } catch {
        await this.deleteSavedWritableFileHandle(root, safeZip);
      }
    }

    if (typeof root.queryPermission === 'function') {
      const perm = await root
        .queryPermission({ mode: 'readwrite' })
        .catch(() => (this.sessionAuthorizedReadWrite ? ('granted' as const) : ('prompt' as const)));
      if (
        perm === 'prompt' &&
        this.hasActiveGestureOrSyncWindow() &&
        typeof root.requestPermission === 'function'
      ) {
        await this.requestSessionPermissionFromGesture(true).catch(() => false);
      }
    }

    let existedBefore = false;
    try {
      const probe = await root.getFileHandle(safeZip, { create: false });
      const probeFile = await probe.getFile().catch(() => null);
      existedBefore = Boolean(probeFile && probeFile.size > 0);
    } catch {
      existedBefore = false;
    }

    try {
      const rootFileHandle = await root.getFileHandle(safeZip, { create: true });
      await this.writePayloadToFsaHandle(rootFileHandle, payloadBuf);
      return rootFileHandle;
    } catch (rootWriteErr) {
      if (!isAndroidSafWriteBlockedError(rootWriteErr)) {
        throw rootWriteErr;
      }
      if (existedBefore && typeof root.removeEntry === 'function') {
        try {
          await root.removeEntry(safeZip);
          const recreated = await root.getFileHandle(safeZip, { create: true });
          await this.writePayloadToFsaHandle(recreated, payloadBuf);
          return recreated;
        } catch (recreateErr) {
          if (!isAndroidSafWriteBlockedError(recreateErr)) {
            throw recreateErr;
          }
        }
      } else if (!existedBefore && typeof root.removeEntry === 'function') {
        await root.removeEntry(safeZip).catch(() => {});
      }

      const savePicker =
        typeof window !== 'undefined'
          ? (window as unknown as WindowWithDirectoryPicker).showSaveFilePicker
          : undefined;
      if (typeof savePicker === 'function' && this.hasActiveGestureOrSyncWindow()) {
        return await this.withFileLock('__saf_interactive_save_picker__', async () => {
          const already = await this.getSavedWritableFileHandle(root, safeZip);
          if (already) {
            await this.writePayloadToFsaHandle(already, payloadBuf);
            return already;
          }
          let picked: FsaFileHandle;
          try {
            picked = await savePicker({
              id: 'mes_agendas_virtual_save',
              suggestedName: safeZip,
              startIn: root,
              types: [
                {
                  description: 'Archive de sauvegarde ZIP Mes Agendas Autonomes',
                  accept: { 'application/zip': ['.zip'] },
                },
              ],
            });
          } catch (pickerOptErr) {
            const pName =
              pickerOptErr && typeof pickerOptErr === 'object'
                ? String((pickerOptErr as { name?: unknown }).name || '')
                : '';
            if (
              pickerOptErr instanceof TypeError ||
              pName === 'NotSupportedError' ||
              pName === 'InvalidArgumentError'
            ) {
              picked = await savePicker({ suggestedName: safeZip });
            } else {
              throw pickerOptErr;
            }
          }
          await this.writePayloadToFsaHandle(picked, payloadBuf);
          await this.saveWritableFileHandle(root, safeZip, picked);
          return picked;
        });
      }
      throw rootWriteErr;
    }
  }

  async writeBackupZip(filename: string, bytes: Uint8Array): Promise<BackupFileMeta> {
    const safeZip = assertValidBackupFilename(filename);
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
      throw new StorageEngineError(
        `Sauvegarde ZIP annulée : archive « ${safeZip} » vide.`,
        'INVALID_WRITE_PAYLOAD'
      );
    }
    return this.withFileLock(`backup:${safeZip}`, async () => {
      try {
        const backupsDir = (await this.ensureBackupsSubdir(true))!;
        let fileHandle: FsaFileHandle | null = null;
        let lastErr: unknown = null;
        for (let attempt = 0; attempt <= this.writeRetryCount; attempt++) {
          try {
            fileHandle = await backupsDir.getFileHandle(safeZip, { create: true });
            try {
              await this.writePayloadToFsaHandle(fileHandle, toExactArrayBuffer(bytes));
            } catch (inSubdirErr) {
              if (isAndroidSafWriteBlockedError(inSubdirErr) && typeof backupsDir.removeEntry === 'function') {
                await backupsDir.removeEntry(safeZip).catch(() => {});
                fileHandle = await backupsDir.getFileHandle(safeZip, { create: true });
                await this.writePayloadToFsaHandle(fileHandle, toExactArrayBuffer(bytes));
              } else {
                throw inSubdirErr;
              }
            }
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err;
            if (attempt < this.writeRetryCount && isTransientFsaLockError(err)) {
              if (this.writeRetryDelayMs > 0) {
                await new Promise((r) => setTimeout(r, this.writeRetryDelayMs * (attempt + 1)));
              }
              continue;
            }
            throw err;
          }
        }
        if (lastErr || !fileHandle) {
          throw lastErr ?? new StorageEngineError(`Échec d'écriture ZIP « ${safeZip} ».`, 'FSA_WRITE_FAILED');
        }
        const saved = await fileHandle.getFile();
        this.lastOwnWriteAtMs = Date.now();
        const resolvedSize = saved.size > 0 ? saved.size : bytes.byteLength;
        return {
          file: safeZip,
          size: resolvedSize,
          mtimeMs: saved.lastModified,
          mtimeIso: new Date(saved.lastModified).toISOString(),
        };
      } catch (backupErr) {
        if (isAndroidSafWriteBlockedError(backupErr)) {
          // Si le dossier virtuel (ex. `Mes-agendas_autonomes` sur Android SAF) refuse le sous-dossier `backups/`,
          // écrire l'archive `.zip` directement à la racine du dossier virtuel afin qu'elle y reste synchronisée.
          try {
            const root = await this.ensureDirectoryHandle(true);
            const rootHandle = await this.writeBackupZipToVirtualRoot(root, safeZip, bytes);
            const savedRoot = await rootHandle.getFile().catch(() => null);
            const mtimeMs =
              savedRoot && typeof savedRoot.lastModified === 'number' && Number.isFinite(savedRoot.lastModified)
                ? savedRoot.lastModified
                : Date.now();
            const size = savedRoot && savedRoot.size > 0 ? savedRoot.size : bytes.byteLength;
            this.lastOwnWriteAtMs = Date.now();
            return {
              file: safeZip,
              size,
              mtimeMs,
              mtimeIso: new Date(mtimeMs).toISOString(),
            };
          } catch (rootBackupErr) {
            if (!isAndroidSafWriteBlockedError(rootBackupErr)) {
              const rName =
                rootBackupErr && typeof rootBackupErr === 'object'
                  ? String((rootBackupErr as { name?: unknown }).name || '')
                  : '';
              if (rName !== 'AbortError' && rName !== 'NotAllowedError' && rName !== 'SecurityError') {
                throw rootBackupErr;
              }
            }
            const nowMs = Date.now();
            const nowIso = new Date(nowMs).toISOString();
            const cloned = bytes.slice();
            await this.idb.putBrowserBackup({
              file: safeZip,
              bytes: cloned,
              size: cloned.byteLength,
              mtimeMs: nowMs,
              mtimeIso: nowIso,
            });
            return {
              file: safeZip,
              size: cloned.byteLength,
              mtimeMs: nowMs,
              mtimeIso: nowIso,
            };
          }
        }
        throw backupErr;
      }
    });
  }

  async readBackupZip(filename: string): Promise<Uint8Array | null> {
    const safeZip = assertValidBackupFilename(filename);
    return this.withFileLock(`backup:${safeZip}`, async () => {
      const backupsDir = await this.ensureBackupsSubdir(false).catch(() => null);
      if (backupsDir) {
        try {
          const fileHandle = await backupsDir.getFileHandle(safeZip, { create: false });
          const file = await fileHandle.getFile();
          const out = await this.readBlobAsBytes(file);
          if (out.byteLength > 0) return out;
        } catch (err) {
          if (
            !(
              (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') ||
              isAndroidSafWriteBlockedError(err)
            )
          ) {
            throw err;
          }
        }
      }
      const root = await this.ensureDirectoryHandle(false).catch(() => null);
      if (root) {
        const overrideZip = await this.getSavedWritableFileHandle(root, safeZip);
        if (overrideZip) {
          try {
            const ovFile = await overrideZip.getFile();
            const ovBytes = await this.readBlobAsBytes(ovFile);
            if (ovBytes.byteLength > 0) return ovBytes;
          } catch (ovErr) {
            if (ovErr && typeof ovErr === 'object' && (ovErr as { name?: string }).name === 'NotFoundError') {
              await this.deleteSavedWritableFileHandle(root, safeZip);
            }
          }
        }
        try {
          const rootZipHandle = await root.getFileHandle(safeZip, { create: false });
          const rootZipFile = await rootZipHandle.getFile();
          const rootBytes = await this.readBlobAsBytes(rootZipFile);
          if (rootBytes.byteLength > 0) return rootBytes;
        } catch (rootErr) {
          if (
            !(
              (rootErr &&
                typeof rootErr === 'object' &&
                (rootErr as { name?: string }).name === 'NotFoundError') ||
              isAndroidSafWriteBlockedError(rootErr)
            )
          ) {
            throw rootErr;
          }
        }
      }
      const fallbackStored = await this.idb.getBrowserBackup(safeZip);
      return fallbackStored ? fallbackStored.bytes.slice() : null;
    });
  }

  async listBackups(): Promise<BackupFileMeta[]> {
    const byName = new Map<string, BackupFileMeta>();
    const fallbackList = await this.idb.listBrowserBackups().catch(() => []);
    for (const item of fallbackList) {
      byName.set(item.file, item);
    }
    const root = await this.ensureDirectoryHandle(false).catch(() => null);
    if (root) {
      await this.ensureWritableOverridesLoaded(root);
      if (typeof root.entries === 'function') {
        try {
          for await (const [name, entry] of root.entries()) {
            if (entry.kind !== 'file' || !VALID_BACKUP_FILENAME_REGEX.test(name)) continue;
            const f = await (entry as FsaFileHandle).getFile().catch(() => null);
            if (!f || f.size <= 0) continue;
            byName.set(name, {
              file: name,
              size: f.size,
              mtimeMs: f.lastModified,
              mtimeIso: new Date(f.lastModified).toISOString(),
            });
          }
        } catch {
          // ignore
        }
      }
      for (const [ovName, ovHandle] of this.writableFileHandleOverrides.entries()) {
        if (!VALID_BACKUP_FILENAME_REGEX.test(ovName) || byName.has(ovName)) continue;
        const ovFile = await ovHandle.getFile().catch(() => null);
        if (ovFile && ovFile.size > 0) {
          byName.set(ovName, {
            file: ovName,
            size: ovFile.size,
            mtimeMs: ovFile.lastModified,
            mtimeIso: new Date(ovFile.lastModified).toISOString(),
          });
        }
      }
    }
    const backupsDir = await this.ensureBackupsSubdir(false).catch(() => null);
    if (backupsDir && typeof backupsDir.entries === 'function') {
      try {
        for await (const [name, entry] of backupsDir.entries()) {
          if (entry.kind !== 'file' || !VALID_BACKUP_FILENAME_REGEX.test(name)) continue;
          const f = await entry.getFile().catch(() => null);
          if (!f) continue;
          byName.set(name, {
            file: name,
            size: f.size,
            mtimeMs: f.lastModified,
            mtimeIso: new Date(f.lastModified).toISOString(),
          });
        }
      } catch {
        // ignore
      }
    }
    return Array.from(byName.values()).sort(
      (a, b) => b.mtimeMs - a.mtimeMs || b.file.localeCompare(a.file)
    );
  }

  async deleteBackup(filename: string): Promise<boolean> {
    const safeZip = assertValidBackupFilename(filename);
    return this.withFileLock(`backup:${safeZip}`, async () => {
      let deletedAny = await this.idb.deleteBrowserBackup(safeZip).catch(() => false);
      const root = await this.ensureDirectoryHandle(true).catch(() => null);
      if (root) {
        if (this.writableFileHandleOverrides.has(safeZip)) {
          deletedAny = true;
        }
        await this.deleteSavedWritableFileHandle(root, safeZip);
        if (typeof root.removeEntry === 'function') {
          try {
            await root.removeEntry(safeZip);
            deletedAny = true;
          } catch (rootDelErr) {
            if (
              !(
                (rootDelErr &&
                  typeof rootDelErr === 'object' &&
                  (rootDelErr as { name?: string }).name === 'NotFoundError') ||
                isAndroidSafWriteBlockedError(rootDelErr)
              )
            ) {
              throw rootDelErr;
            }
          }
        }
      }
      const backupsDir = await this.ensureBackupsSubdir(false).catch(() => null);
      if (!backupsDir || typeof backupsDir.removeEntry !== 'function') return deletedAny;
      try {
        await backupsDir.removeEntry(safeZip);
        return true;
      } catch (err) {
        if (
          (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') ||
          isAndroidSafWriteBlockedError(err)
        ) {
          return deletedAny;
        }
        throw err;
      }
    });
  }

  private async ensureMediasSubdir(create: boolean): Promise<FsaDirectoryHandle | null> {
    if (this.mediasDirHandleCache) {
      return this.mediasDirHandleCache;
    }
    const root = await this.ensureDirectoryHandle(create);
    try {
      const handle = await root.getDirectoryHandle(MEDIAS_SUBDIR_NAME, { create });
      this.mediasDirHandleCache = handle;
      return handle;
    } catch (err) {
      if (
        !create &&
        ((err &&
          typeof err === 'object' &&
          ((err as { name?: string }).name === 'NotFoundError' ||
            (err as { name?: string }).name === 'TypeMismatchError')) ||
          isAndroidSafWriteBlockedError(err))
      ) {
        return null;
      }
      throw err;
    }
  }

  async hasMediaFile(filename: string): Promise<boolean> {
    const safeMedia = assertValidMediaFilename(filename);
    if (this.knownMediaFiles.has(safeMedia)) {
      return true;
    }
    return this.withFileLock(`media:${safeMedia}`, async () => {
      if (this.knownMediaFiles.has(safeMedia)) {
        return true;
      }
      const mediasDir = await this.ensureMediasSubdir(false);
      if (!mediasDir) return false;
      try {
        const fh = await mediasDir.getFileHandle(safeMedia, { create: false });
        const f = await fh.getFile();
        if (f.size > 0) {
          this.knownMediaFiles.add(safeMedia);
          return true;
        }
        return false;
      } catch (err) {
        if (
          (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') ||
          isAndroidSafWriteBlockedError(err)
        ) {
          return false;
        }
        throw err;
      }
    });
  }

  async writeMediaFile(
    filename: string,
    bytes: Uint8Array,
    _mimeType?: string
  ): Promise<{ file: string; size: number; skippedExisting?: boolean }> {
    const safeMedia = assertValidMediaFilename(filename);
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
      throw new StorageEngineError(
        `Écriture média annulée : binaire « ${safeMedia} » vide.`,
        'INVALID_WRITE_PAYLOAD'
      );
    }
    const expectedSha = safeMedia.slice(0, 64).toLowerCase();
    const actualSha = sha256Hex(bytes);
    if (actualSha !== expectedSha) {
      throw new StorageEngineError(
        `Intégrité média refusée : empreinte SHA-256 incohérente pour « ${safeMedia} ».`,
        'INVALID_WRITE_PAYLOAD'
      );
    }
    return this.withFileLock(`media:${safeMedia}`, async () => {
      const mediasDir = (await this.ensureMediasSubdir(true))!;
      try {
        const existingFh = await mediasDir.getFileHandle(safeMedia, { create: false });
        const existingFile = await existingFh.getFile();
        if (existingFile.size > 0) {
          this.knownMediaFiles.add(safeMedia);
          return { file: safeMedia, size: existingFile.size, skippedExisting: true };
        }
      } catch (probeErr) {
        if (!(probeErr && typeof probeErr === 'object' && (probeErr as { name?: string }).name === 'NotFoundError')) {
          // Poursuit vers la création
        }
      }

      let lastErr: unknown = null;
      for (let attempt = 0; attempt <= this.writeRetryCount; attempt++) {
        try {
          const fh = await mediasDir.getFileHandle(safeMedia, { create: true });
          try {
            await this.writePayloadToFsaHandle(fh, toExactArrayBuffer(bytes));
          } catch (mediaWriteErr) {
            if (isAndroidSafWriteBlockedError(mediaWriteErr) && typeof mediasDir.removeEntry === 'function') {
              await mediasDir.removeEntry(safeMedia).catch(() => {});
              const freshFh = await mediasDir.getFileHandle(safeMedia, { create: true });
              await this.writePayloadToFsaHandle(freshFh, toExactArrayBuffer(bytes));
            } else {
              throw mediaWriteErr;
            }
          }
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < this.writeRetryCount && isTransientFsaLockError(err)) {
            if (this.writeRetryDelayMs > 0) {
              await new Promise((r) => setTimeout(r, this.writeRetryDelayMs * (attempt + 1)));
            }
            continue;
          }
          throw err;
        }
      }
      if (lastErr) {
        throw lastErr;
      }
      this.knownMediaFiles.add(safeMedia);
      return { file: safeMedia, size: bytes.byteLength, skippedExisting: false };
    });
  }

  async readMediaFile(filename: string): Promise<Uint8Array | null> {
    const safeMedia = assertValidMediaFilename(filename);
    return this.withFileLock(`media:${safeMedia}`, async () => {
      const mediasDir = await this.ensureMediasSubdir(false);
      if (!mediasDir) return null;
      try {
        const fh = await mediasDir.getFileHandle(safeMedia, { create: false });
        const f = await fh.getFile();
        if (f.size <= 0) return null;
        const out = await this.readBlobAsBytes(f);
        if (out.byteLength > 0) {
          this.knownMediaFiles.add(safeMedia);
        }
        return out.byteLength > 0 ? out : null;
      } catch (err) {
        if (
          (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') ||
          isAndroidSafWriteBlockedError(err)
        ) {
          return null;
        }
        throw err;
      }
    });
  }

  async listMediaFiles(): Promise<string[]> {
    const mediasDir = await this.ensureMediasSubdir(false);
    if (!mediasDir || typeof mediasDir.entries !== 'function') {
      return Array.from(this.knownMediaFiles).sort();
    }
    const found: string[] = [];
    try {
      for await (const [name, entry] of mediasDir.entries()) {
        if (entry.kind !== 'file') continue;
        const trimmed = String(name || '').trim().toLowerCase();
        if (VALID_MEDIA_FILENAME_REGEX.test(trimmed)) {
          found.push(trimmed);
          this.knownMediaFiles.add(trimmed);
        }
      }
    } catch {
      return Array.from(this.knownMediaFiles).sort();
    }
    return found.sort();
  }

  async readOpsLog<T = unknown>(
    opsFilename: string,
    options?: { probeDisk?: boolean }
  ): Promise<T | null> {
    const safeOps = assertValidOpsFilename(opsFilename);
    if (!options?.probeDisk && !this.knownOpsFiles.has(safeOps)) {
      return null;
    }
    return this.withFileLock(`ops:${safeOps}`, async () => {
      const root = await this.ensureDirectoryHandle(false);
      try {
        const fh =
          this.opsHandleCache.get(safeOps) ?? (await root.getFileHandle(safeOps, { create: false }));
        const file = await fh.getFile();
        if (file.size <= 0) {
          this.knownOpsFiles.delete(safeOps);
          this.opsHandleCache.delete(safeOps);
          return null;
        }
        const rawText = await this.readBlobAsUtf8(file);
        const parsed = sanitizeAndParseStorageJson<T>(rawText, safeOps);
        if (parsed.empty) return null;
        this.knownOpsFiles.add(safeOps);
        this.opsHandleCache.set(safeOps, fh);
        return parsed.data;
      } catch (err) {
        this.knownOpsFiles.delete(safeOps);
        this.opsHandleCache.delete(safeOps);
        if (
          (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') ||
          isAndroidSafWriteBlockedError(err)
        ) {
          return null;
        }
        if (err instanceof StorageEngineError && err.code === 'CORRUPT_JSON_FILE') {
          return null;
        }
        throw err;
      }
    });
  }

  async writeOpsLog(opsFilename: string, data: unknown): Promise<FileStatMeta> {
    const safeOps = assertValidOpsFilename(opsFilename);
    const serialized = serializeVerifiedStorageJson(data, safeOps, false);
    const encodedBytes = new TextEncoder().encode(serialized);
    return this.withFileLock(`ops:${safeOps}`, async () => {
      const root = await this.ensureDirectoryHandle(true);
      let fh = this.opsHandleCache.get(safeOps) ?? null;
      if (!fh) {
        fh = await root.getFileHandle(safeOps, { create: true });
      }
      try {
        await this.writePayloadToFsaHandle(fh, serialized);
      } catch (opsWriteErr) {
        if (isAndroidSafWriteBlockedError(opsWriteErr) && typeof root.removeEntry === 'function') {
          this.opsHandleCache.delete(safeOps);
          await root.removeEntry(safeOps).catch(() => {});
          fh = await root.getFileHandle(safeOps, { create: true });
          await this.writePayloadToFsaHandle(fh, serialized);
        } else {
          throw opsWriteErr;
        }
      }
      this.knownOpsFiles.add(safeOps);
      this.opsHandleCache.set(safeOps, fh);
      this.lastOwnWriteAtMs = Date.now();
      const nowMs = Date.now();
      const { revision, lastModified, lastUpdatedBy } = extractRevisionAndLastModified(data);
      return {
        file: safeOps,
        exists: true,
        size: encodedBytes.byteLength,
        mtimeMs: nowMs,
        mtimeIso: new Date(nowMs).toISOString(),
        ...(revision > 0 ? { revision } : {}),
        ...(lastModified ? { lastModified } : {}),
        ...(lastUpdatedBy ? { lastUpdatedBy } : {}),
      };
    });
  }

  async deleteOpsLog(opsFilename: string): Promise<boolean> {
    const safeOps = assertValidOpsFilename(opsFilename);
    return this.withFileLock(`ops:${safeOps}`, async () => {
      this.knownOpsFiles.delete(safeOps);
      this.opsHandleCache.delete(safeOps);
      const root = await this.ensureDirectoryHandle(true);
      if (typeof root.removeEntry !== 'function') {
        return false;
      }
      try {
        await root.removeEntry(safeOps);
        return true;
      } catch (err) {
        if (
          (err && typeof err === 'object' && (err as { name?: string }).name === 'NotFoundError') ||
          isAndroidSafWriteBlockedError(err)
        ) {
          return false;
        }
        throw err;
      }
    });
  }
}

// ----------------------------------------------------------------------------
// MODE 2 : `browser` — Local Universel IndexedDB (Mobile / Safari / Firefox)
//          avec export / import manuel de fichiers JSON et .zip
// ----------------------------------------------------------------------------

export class BrowserStorageAdapter implements StorageAdapter {
  readonly mode: StorageMode = 'browser';
  readonly isRemoteNetworkAdapter = false;
  private readonly idb: StandaloneIdbStore;
  private readonly browserMediaSet = new Set<string>();
  private readonly memBrowserOps = new Map<string, unknown>();
  private static readonly BROWSER_MEDIA_REF_PREFIX = 'browser_media_ref:v1:';
  private static readonly BROWSER_OPS_PREFIX = 'browser_ops:v1:';

  constructor(idb: StandaloneIdbStore) {
    this.idb = idb;
  }

  async isReady(): Promise<boolean> {
    return true;
  }

  async readJson<T = unknown>(filename: string): Promise<ReadJsonResult<T> | null> {
    const safeFile = assertValidJsonFilename(filename);
    const entry = await this.idb.getBrowserJson(safeFile);
    if (!entry) return null;
    return {
      data: structuredClone(entry.data) as T,
      stat: {
        file: entry.file,
        exists: true,
        size: entry.size,
        mtimeMs: entry.mtimeMs,
        mtimeIso: entry.mtimeIso,
        ...(entry.revision > 0 ? { revision: entry.revision } : {}),
        ...(entry.lastModified ? { lastModified: entry.lastModified } : {}),
      },
    };
  }

  async writeJson(filename: string, data: unknown): Promise<FileStatMeta> {
    const safeFile = assertValidJsonFilename(filename);
    const stampedData =
      data && typeof data === 'object' && !Array.isArray(data)
        ? attachPayloadSha256(structuredClone(data))
        : structuredClone(data);
    const serialized = serializeVerifiedStorageJson(stampedData, safeFile, false);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const { revision, lastModified } = extractRevisionAndLastModified(stampedData);
    const entry: StoredMirrorEntry = {
      file: safeFile,
      data: stampedData,
      size: new TextEncoder().encode(serialized).byteLength,
      mtimeMs: nowMs,
      mtimeIso: nowIso,
      revision,
      lastModified,
    };
    await this.idb.putBrowserJson(entry);
    return {
      file: safeFile,
      exists: true,
      size: entry.size,
      mtimeMs: nowMs,
      mtimeIso: nowIso,
      ...(revision > 0 ? { revision } : {}),
      ...(lastModified ? { lastModified } : {}),
    };
  }

  async deleteJson(filename: string): Promise<boolean> {
    const safeFile = assertValidJsonFilename(filename);
    const agMatch = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(safeFile);
    if (agMatch) {
      await this.deleteOpsLog(buildAgendaOpsFilename(agMatch[1])).catch(() => {});
    }
    return this.idb.deleteBrowserJson(safeFile);
  }

  async statJson(filename: string): Promise<FileStatMeta | null> {
    const res = await this.readJson(filename);
    return res ? res.stat : null;
  }

  async hasMediaFile(filename: string): Promise<boolean> {
    const safeMedia = assertValidMediaFilename(filename);
    if (this.browserMediaSet.has(safeMedia)) return true;
    const marker = await this.idb.getKeyVal(`${BrowserStorageAdapter.BROWSER_MEDIA_REF_PREFIX}${safeMedia}`);
    if (marker) {
      this.browserMediaSet.add(safeMedia);
      return true;
    }
    return false;
  }

  async writeMediaFile(
    filename: string,
    bytes: Uint8Array,
    mimeType?: string
  ): Promise<{ file: string; size: number; skippedExisting?: boolean }> {
    const safeMedia = assertValidMediaFilename(filename);
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
      throw new StorageEngineError(
        `Écriture média annulée : binaire « ${safeMedia} » vide.`,
        'INVALID_WRITE_PAYLOAD'
      );
    }
    const expectedSha = safeMedia.slice(0, 64).toLowerCase();
    if (sha256Hex(bytes) !== expectedSha) {
      throw new StorageEngineError(
        `Intégrité média refusée : empreinte SHA-256 incohérente pour « ${safeMedia} ».`,
        'INVALID_WRITE_PAYLOAD'
      );
    }
    const already = await this.hasMediaFile(safeMedia);
    await this.idb.putMediaBlob({
      filename: safeMedia,
      mimeType: extToSafeMediaMimeType(safeMedia, mimeType),
      bytes,
    });
    if (already) {
      return { file: safeMedia, size: bytes.byteLength, skippedExisting: true };
    }
    this.browserMediaSet.add(safeMedia);
    await this.idb.putKeyVal(`${BrowserStorageAdapter.BROWSER_MEDIA_REF_PREFIX}${safeMedia}`, '1');
    return { file: safeMedia, size: bytes.byteLength, skippedExisting: false };
  }

  async readMediaFile(filename: string): Promise<Uint8Array | null> {
    const safeMedia = assertValidMediaFilename(filename);
    const entry = await this.idb.getMediaBlob(safeMedia);
    return entry ? entry.bytes.slice() : null;
  }

  async listMediaFiles(): Promise<string[]> {
    const cached = await this.idb.listMediaBlobFilenames();
    const merged = new Set<string>([...this.browserMediaSet, ...cached]);
    return Array.from(merged).sort();
  }

  async readOpsLog<T = unknown>(opsFilename: string): Promise<T | null> {
    const safeOps = assertValidOpsFilename(opsFilename);
    if (this.memBrowserOps.has(safeOps)) {
      return structuredClone(this.memBrowserOps.get(safeOps)) as T;
    }
    const raw = await this.idb.getKeyVal(`${BrowserStorageAdapter.BROWSER_OPS_PREFIX}${safeOps}`);
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      const parsed = sanitizeAndParseStorageJson<T>(raw, safeOps);
      if (parsed.empty) return null;
      this.memBrowserOps.set(safeOps, structuredClone(parsed.data));
      return parsed.data;
    } catch {
      return null;
    }
  }

  async writeOpsLog(opsFilename: string, data: unknown): Promise<FileStatMeta> {
    const safeOps = assertValidOpsFilename(opsFilename);
    const serialized = serializeVerifiedStorageJson(data, safeOps, false);
    this.memBrowserOps.set(safeOps, structuredClone(data));
    await this.idb.putKeyVal(`${BrowserStorageAdapter.BROWSER_OPS_PREFIX}${safeOps}`, serialized);
    const nowMs = Date.now();
    const { revision, lastModified, lastUpdatedBy } = extractRevisionAndLastModified(data);
    return {
      file: safeOps,
      exists: true,
      size: new TextEncoder().encode(serialized).byteLength,
      mtimeMs: nowMs,
      mtimeIso: new Date(nowMs).toISOString(),
      ...(revision > 0 ? { revision } : {}),
      ...(lastModified ? { lastModified } : {}),
      ...(lastUpdatedBy ? { lastUpdatedBy } : {}),
    };
  }

  async deleteOpsLog(opsFilename: string): Promise<boolean> {
    const safeOps = assertValidOpsFilename(opsFilename);
    const had = this.memBrowserOps.delete(safeOps);
    await this.idb.deleteKeyVal(`${BrowserStorageAdapter.BROWSER_OPS_PREFIX}${safeOps}`);
    return had;
  }

  async writeBackupZip(filename: string, bytes: Uint8Array): Promise<BackupFileMeta> {
    const safeZip = assertValidBackupFilename(filename);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const cloned = bytes.slice();
    await this.idb.putBrowserBackup({
      file: safeZip,
      bytes: cloned,
      size: cloned.byteLength,
      mtimeMs: nowMs,
      mtimeIso: nowIso,
    });
    return {
      file: safeZip,
      size: cloned.byteLength,
      mtimeMs: nowMs,
      mtimeIso: nowIso,
    };
  }

  async readBackupZip(filename: string): Promise<Uint8Array | null> {
    const safeZip = assertValidBackupFilename(filename);
    const stored = await this.idb.getBrowserBackup(safeZip);
    return stored ? stored.bytes.slice() : null;
  }

  async listBackups(): Promise<BackupFileMeta[]> {
    return this.idb.listBrowserBackups();
  }

  async deleteBackup(filename: string): Promise<boolean> {
    const safeZip = assertValidBackupFilename(filename);
    return this.idb.deleteBrowserBackup(safeZip);
  }

  /** Déclenche le téléchargement manuel d'un fichier JSON stocké dans IndexedDB (réhydraté avec ses médias). */
  async triggerManualJsonDownload(filename: string): Promise<boolean> {
    const record = await this.readJson(filename);
    if (!record || typeof document === 'undefined') return false;
    const hydrated = await hydrateAgendaDocMedias(record.data, this.idb, this);
    const blob = new Blob([JSON.stringify(hydrated, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerBrowserBlobDownload(blob, record.stat.file);
    return true;
  }

  async listAgendaJsonFiles(): Promise<string[]> {
    return this.idb.listBrowserAgendaFiles();
  }

  /** Importe manuellement un fichier JSON sélectionné par l'utilisateur (`<input type="file">`). */
  async importManualJsonFile(file: File, targetFilename?: string): Promise<FileStatMeta> {
    const safeName = assertValidJsonFilename(targetFilename ?? file.name);
    const text = await file.text();
    const parsed = sanitizeAndParseStorageJson<unknown>(text, safeName);
    if (parsed.empty) {
      throw new StorageEngineError(
        `Le fichier « ${safeName} » est vide (0 octet).`,
        'EMPTY_JSON_FILE'
      );
    }
    return this.writeJson(safeName, parsed.data);
  }

  /** Déclenche le téléchargement manuel d'une archive `.zip` stockée dans IndexedDB. */
  async triggerManualBackupDownload(filename: string): Promise<boolean> {
    const bytes = await this.readBackupZip(filename);
    if (!bytes || typeof document === 'undefined') return false;
    const blob = new Blob([toExactArrayBuffer(bytes)], { type: 'application/zip' });
    triggerBrowserBlobDownload(blob, assertValidBackupFilename(filename));
    return true;
  }

  /** Importe manuellement une archive `.zip` sélectionnée par l'utilisateur. */
  async importManualBackupFile(file: File): Promise<BackupFileMeta> {
    const safeZip = assertValidBackupFilename(file.name);
    const buf = await file.arrayBuffer();
    return this.writeBackupZip(safeZip, new Uint8Array(buf));
  }
}

function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
