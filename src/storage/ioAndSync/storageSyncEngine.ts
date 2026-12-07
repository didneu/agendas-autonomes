/**
 * @file src/storage/ioAndSync/storageSyncEngine.ts
 * @description Pôle 3 (Lecture, Écriture Atomique & Synchronisation) — Orchestrateur `StorageEngine`
 * articulant les 3 pôles sans cycle :
 * - Pôle 1 (`connection/`) : validation de configuration, permissions système `FSA`, jetons OAuth2,
 *   et contrat léger de session validée (`ValidatedStorageSession`).
 * - Pôle 2 (`vault/`)      : déchiffrement `PBKDF2`/`AES-GCM` (`CredentialVault`), auto-verrouillage
 *   sur inactivité (`VaultInactivityController`) et import/export `.key.json`.
 * - Pôle 3 (`ioAndSync/`)  : verrous atomiques par ressource, cache miroir `IndexedDB`, file d'attente
 *   hors-ligne `pendingSyncQueue`, consolidation silencieuse 3-voies multi-appareils et arbitrage
 *   interactif à 4 options.
 */

import { appActivityTracker } from '../../activityTracker.ts';
import {
  DEFAULT_INITIAL_AGENDA_ID,
  countActiveElementsForAgenda,
  mergeAgendaStateForRemoteSync,
  normalizeElementSchema,
  stampAgendaItemsUpdatedAt,
  wasLegacySchemaMigrated,
  type SyncMergeSnapshot,
} from '../../logic.ts';
import {
  StandaloneIdbStore,
  assertSafeRemoteAdapterUrls,
  buildAuthRenewalMessage,
  computeStorageSyncStatus,
  generateSessionInstanceId,
  getOrCreateDeviceId,
  isAndroidSafWriteBlockedError,
  isFsaAwaitingSessionGestureError,
  isLikelyNetworkFailure,
  isRecoverableAuthOrPermissionError,
  requestPersistentBrowserStorage,
} from '../connection/idbAndConnectionHelpers.ts';
import {
  AGENDA_INDEX_FILENAME,
  LOCAL_WRITE_FOCUS_COOLDOWN_MS,
  STORAGE_SCHEMA_VERSION,
  StorageEngineError,
  VALID_JSON_FILENAME_REGEX,
  VersionConflictError,
  createValidatedStorageSession,
  type AgendaFileDocument,
  type AgendaIndexDocument,
  type AgendaIndexEntry,
  type BackupFileMeta,
  type CloudConnectionConfig,
  type CloudProviderKind,
  type ConflictDuplicateFileDescriptor,
  type ExportedVaultFileResult,
  type FileStatMeta,
  type FsaAdapterOptions,
  type ImportedVaultFileResult,
  type OAuthTokenRefreshHandler,
  type PendingSyncItem,
  type ReadJsonResult,
  type RemoteReloadListener,
  type StatusChangeListener,
  type StorageAdapter,
  type StorageEngineOptions,
  type StorageSyncStatus,
  type StorageVaultConfig,
  type ValidatedStorageSession,
  type VaultLockListener,
  type VaultPersistenceMode,
  type VersionConflictContext,
  type VersionConflictHandler,
} from '../connection/storageTypesAndSession.ts';
import {
  DEFAULT_PERSONAL_GDRIVE_FOLDER,
  GoogleDriveSessionManager,
  consumePendingGoogleDriveOAuthRedirect,
  openGoogleDriveOAuthFlow,
  resetSilentGoogleDriveRefreshCooldown,
  sanitizeStorageProfileId,
  type GoogleDriveAccountIdentity,
  type GoogleDriveOAuthFlowResult,
  type GoogleDriveProfileSessionMeta,
} from '../connection/googleDriveAccountSession.ts';
import { clearCachedGoogleWorkspaceToken } from '../connection/googleWorkspaceAuth.ts';
import {
  DEFAULT_PERSONAL_ONEDRIVE_FOLDER,
  OneDriveSessionManager,
  consumePendingOneDriveOAuthRedirect,
  getLastActiveCloudProvider,
  openOneDriveOAuthFlow,
  resetSilentOneDriveRefreshCooldown,
  setLastActiveCloudProvider,
  type OneDriveAccountIdentity,
  type OneDriveOAuthFlowResult,
  type OneDriveProfileSessionMeta,
} from '../connection/oneDriveAccountSession.ts';
import {
  CredentialVault,
  VaultInactivityController,
  exportPortableVaultKeyFile,
  parsePortableVaultKeyFile,
} from '../vault/credentialVault.ts';
import {
  buildCloudSessionRestoreForProfile,
  connectGoogleDriveOnHost,
  connectPersonalOneDriveOnHost,
  disconnectGoogleDriveOnHost,
  disconnectPersonalOneDriveOnHost,
  hydrateCloudConfigFromSessionStores,
  refreshCloudOAuthTokenForHost,
  type CloudSessionEngineHost,
} from './cloudAccountSessionBridge.ts';
import { CloudRestStorageAdapter } from './cloudRestAdapter.ts';
import { PhpBridgeStorageAdapter, WebDavStorageAdapter } from './httpAdapters.ts';
import {
  assertValidBackupFilename,
  assertValidJsonFilename,
  assertValidMediaFilename,
  attachPayloadSha256,
  buildAgendaJsonFilename,
  buildAgendaOpsFilename,
  buildStoredZipArchive,
  buildTimestampedBackupFilename,
  computeCanonicalPayloadSha256,
  extractAgendaIdFromFilename,
  extractRevisionAndLastModified,
  normalizeAgendaIdForFile,
  sanitizeAndParseStorageJson,
  serializeVerifiedStorageJson,
  sha256Hex,
} from './jsonIntegrityAndFilenames.ts';
import { BrowserStorageAdapter, FsaStorageAdapter } from './localAdapters.ts';
import {
  DEFAULT_FAST_OPS_MIN_ELEMENTS,
  FAST_OPS_IDLE_COMPACT_DELAY_MS,
  FAST_OPS_MAX_ENTRIES_BEFORE_COMPACT,
  adapterSupportsExternalMedias,
  appendFastOpToDocument,
  applyFastOpsLogToAgendaDoc,
  collectExternalMediaFilenamesFromAgenda,
  computeFastAgendaDeltaOp,
  ensureReferencedMediasSyncedToAdapter,
  extToSafeMediaMimeType,
  externalizeAgendaDocMedias,
  hasInlineBase64MediasInAgenda,
  hydrateAgendaDocMedias,
  persistExtractedMediasToAdapter,
  validateFastOpsDocument,
  type AgendaFastOpsDocument,
  type ExtractedMediaBlob,
} from './mediaAndFastOpsLog.ts';
import {
  FormDraftStore,
  WalJournalStore,
  withCrossTabStorageLock,
  type PersistedFormDraftEnvelope,
  type PersistedFormDraftKind,
  type WalAgendaSnapshot,
  type WalJournalEntry,
} from './tabLockAndWal.ts';

export class StorageEngine {
  readonly vault: CredentialVault;
  readonly walJournal: WalJournalStore;
  readonly formDrafts: FormDraftStore;
  readonly gdriveSessions: GoogleDriveSessionManager;
  readonly onedriveSessions: OneDriveSessionManager;
  private readonly instanceId: string;
  private readonly fsaAdapterOptions: FsaAdapterOptions;
  private readonly conflictRetryDelayMs: number;
  private readonly fastOpsMinElementsThreshold: number;
  private readonly fastOpsIdleCompactDelayMs: number;
  private readonly idb: StandaloneIdbStore;
  private readonly memoryMeta = new Map<string, string>();
  private adapter: StorageAdapter;
  private validatedSession: ValidatedStorageSession;
  private activeProfileSessionMeta: GoogleDriveProfileSessionMeta | null = null;
  private activeOneDriveSessionMeta: OneDriveProfileSessionMeta | null = null;
  private readonly adapterIoLocks = new Map<string, Promise<unknown>>();
  private readonly documentMutationLocks = new Map<string, Promise<unknown>>();
  private readonly heldCrossTabLocks = new Set<string>();
  private readonly activeFastOpsByFile = new Map<string, AgendaFastOpsDocument>();
  private readonly fastOpsCompactTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly pendingExtractedMediasByFile = new Map<string, Map<string, ExtractedMediaBlob>>();
  private readonly statusListeners = new Set<StatusChangeListener>();
  private readonly remoteReloadListeners = new Set<RemoteReloadListener>();
  private readonly vaultLockListeners = new Set<VaultLockListener>();
  private conflictHandler: VersionConflictHandler | null = null;
  private granularAgendaConflictInterceptor: ((ctx: {
    agendaId: string;
    localAgenda: AgendaFileDocument;
    remoteAgenda: AgendaFileDocument;
    baseAgenda?: AgendaFileDocument;
    mergedSnapshot: SyncMergeSnapshot;
  }) => Promise<{ resolvedSnapshot: SyncMergeSnapshot; changedFromMerged: boolean }>) | null = null;
  private oauthRefreshHandler?: OAuthTokenRefreshHandler;

  private isBrowserOnline: boolean;
  private usingOfflineFallback = false;
  private isFlushingQueue = false;
  private pendingCount = 0;
  private hasUnresolvedConflict = false;
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;
  private authRenewalRequired = false;
  private authRenewalMessage: string | null = null;
  public lastLocalWriteTimestamp = 0;
  private activeLocalWriteCount = 0;
  private readonly recentlyDeletedAgendaIds = new Set<string>();
  private readonly lastKnownRemoteStatByFile = new Map<
    string,
    { mtimeIso: string | null; mtimeMs: number | null; size: number; verifiedAtMs: number }
  >();

  private readonly inactivityController: VaultInactivityController;

  private readonly boundHandleOnline: () => void;
  private readonly boundHandleOffline: () => void;
  private readonly boundHandleUserActivity: () => void;

  constructor(options?: StorageEngineOptions) {
    this.instanceId = generateSessionInstanceId();
    this.fsaAdapterOptions = {
      ...(options?.fsaReadRetryCount !== undefined ? { readRetryCount: options.fsaReadRetryCount } : {}),
      ...(options?.fsaReadRetryDelayMs !== undefined ? { readRetryDelayMs: options.fsaReadRetryDelayMs } : {}),
      ...(options?.fsaWriteRetryCount !== undefined ? { writeRetryCount: options.fsaWriteRetryCount } : {}),
      ...(options?.fsaWriteRetryDelayMs !== undefined ? { writeRetryDelayMs: options.fsaWriteRetryDelayMs } : {}),
    };
    this.conflictRetryDelayMs =
      typeof options?.conflictRetryDelayMs === 'number' && options.conflictRetryDelayMs >= 0
        ? Math.trunc(options.conflictRetryDelayMs)
        : 600;
    this.fastOpsMinElementsThreshold =
      typeof options?.fastOpsMinElementsThreshold === 'number' &&
      options.fastOpsMinElementsThreshold >= 1
        ? Math.trunc(options.fastOpsMinElementsThreshold)
        : DEFAULT_FAST_OPS_MIN_ELEMENTS;
    this.fastOpsIdleCompactDelayMs =
      typeof options?.fastOpsIdleCompactDelayMs === 'number' &&
      options.fastOpsIdleCompactDelayMs >= 0
        ? Math.trunc(options.fastOpsIdleCompactDelayMs)
        : FAST_OPS_IDLE_COMPACT_DELAY_MS;
    this.idb = new StandaloneIdbStore();
    this.vault = new CredentialVault(this.idb);
    this.walJournal = new WalJournalStore(this.idb);
    this.formDrafts = new FormDraftStore(this.idb);
    this.gdriveSessions = new GoogleDriveSessionManager(this.idb);
    this.onedriveSessions = new OneDriveSessionManager(this.idb);
    this.adapter =
      options?.defaultMode === 'fsa'
        ? new FsaStorageAdapter(this.idb, null, this.fsaAdapterOptions)
        : new BrowserStorageAdapter(this.idb);
    this.validatedSession = createValidatedStorageSession({
      sessionId: this.instanceId,
      adapter: this.adapter,
      fsaDirectoryAuthorized: this.isFsaDirectoryAuthorized(),
    });
    this.inactivityController = new VaultInactivityController({
      initialTimeoutMs: options?.inactivityTimeoutMs,
      isPinSessionUnlocked: () => this.isPinSessionUnlocked(),
      onAutoLock: () => {
        void this.lockVault('inactivity');
      },
    });
    this.isBrowserOnline =
      typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? navigator.onLine
        : true;

    if (options?.onStatusChange) {
      this.statusListeners.add(options.onStatusChange);
    }
    if (options?.onVersionConflict) {
      this.conflictHandler = options.onVersionConflict;
    }
    if (options?.onRemoteReload) {
      this.remoteReloadListeners.add(options.onRemoteReload);
    }
    if (options?.onVaultLocked) {
      this.vaultLockListeners.add(options.onVaultLocked);
    }
    this.oauthRefreshHandler = options?.onRefreshOAuthToken;

    this.boundHandleOnline = () => {
      this.isBrowserOnline = true;
      resetSilentGoogleDriveRefreshCooldown();
      resetSilentOneDriveRefreshCooldown();
      if (this.pendingCount === 0 && !this.authRenewalRequired) {
        this.usingOfflineFallback = false;
      }
      this.emitStatus();
      void (async () => {
        if (this.adapter instanceof CloudRestStorageAdapter) {
          await this.tryProactiveCloudTokenRenewal().catch(() => false);
        }
        if (
          this.adapter.isRemoteNetworkAdapter ||
          (this.adapter instanceof FsaStorageAdapter && this.isFsaDirectoryAuthorized())
        ) {
          await this.flushPendingSyncQueue();
        }
      })();
    };
    this.boundHandleOffline = () => {
      this.isBrowserOnline = false;
      if (this.adapter.isRemoteNetworkAdapter) {
        this.usingOfflineFallback = true;
      }
      this.emitStatus();
    };
    this.boundHandleUserActivity = () => {
      this.recordUserActivity();
    };

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('online', this.boundHandleOnline);
      window.addEventListener('offline', this.boundHandleOffline);
      window.addEventListener('click', this.boundHandleUserActivity, { passive: true });
      window.addEventListener('keydown', this.boundHandleUserActivity, { passive: true });
      window.addEventListener('touchstart', this.boundHandleUserActivity, { passive: true });
      window.addEventListener('touchmove', this.boundHandleUserActivity, { passive: true });
    }

    void requestPersistentBrowserStorage();
    void this.refreshPendingCount();
  }

  private refreshValidatedSession(): ValidatedStorageSession {
    this.validatedSession = createValidatedStorageSession({
      sessionId: this.instanceId,
      adapter: this.adapter,
      fsaDirectoryAuthorized: this.isFsaDirectoryAuthorized(),
    });
    return this.validatedSession;
  }

  /**
   * Retourne le descripteur léger de session validée issu du Pôle 1 (Connexion & Autorisations)
   * et consommé par le Pôle 3 (Lecture, Écriture Atomique & Synchronisation).
   */
  getValidatedSession(): ValidatedStorageSession {
    return this.refreshValidatedSession();
  }

  private clearFastOpsTimersAndState(safeFile?: string): void {
    if (safeFile !== undefined) {
      const timer = this.fastOpsCompactTimers.get(safeFile);
      if (timer) {
        clearTimeout(timer);
        this.fastOpsCompactTimers.delete(safeFile);
      }
      this.activeFastOpsByFile.delete(safeFile);
      return;
    }
    for (const timer of this.fastOpsCompactTimers.values()) {
      clearTimeout(timer);
    }
    this.fastOpsCompactTimers.clear();
    this.activeFastOpsByFile.clear();
    this.pendingExtractedMediasByFile.clear();
  }

  /** Détache proprement les écouteurs réseau et d'inactivité. */
  dispose(): void {
    this.inactivityController.clear();
    this.clearFastOpsTimersAndState();
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('online', this.boundHandleOnline);
      window.removeEventListener('offline', this.boundHandleOffline);
      window.removeEventListener('click', this.boundHandleUserActivity);
      window.removeEventListener('keydown', this.boundHandleUserActivity);
      window.removeEventListener('touchstart', this.boundHandleUserActivity);
      window.removeEventListener('touchmove', this.boundHandleUserActivity);
    }
    this.statusListeners.clear();
    this.remoteReloadListeners.clear();
    this.vaultLockListeners.clear();
  }

  onVaultLocked(listener: VaultLockListener): () => void {
    this.vaultLockListeners.add(listener);
    return () => {
      this.vaultLockListeners.delete(listener);
    };
  }

  setInactivityTimeoutMs(timeoutMs: number): void {
    this.inactivityController.setTimeoutMs(timeoutMs);
  }

  getInactivityTimeoutMs(): number {
    return this.inactivityController.getTimeoutMs();
  }

  isPinSessionUnlocked(): boolean {
    const summary = this.vault.getStateSummary();
    return summary.hasStoredVault && summary.persistenceMode === 'pin' && !summary.locked;
  }

  /**
   * Remet à zéro le compteur d'inactivité de 30 minutes lorsque le coffre-fort Mode 3 (`pin`) est déverrouillé.
   */
  recordUserActivity(force = false): void {
    this.inactivityController.recordUserActivity(force);
  }

  /**
   * Verrouille immédiatement le coffre-fort en Mode 3 (`pin`) (manuellement via « 🔒 Verrouiller maintenant »
   * ou automatiquement après 30 minutes d'inactivité), efface les identifiants déchiffrés de la mémoire vive
   * et bascule proprement sur l'adaptateur local sans fermer l'application.
   */
  async lockVault(reason: 'manual' | 'inactivity' = 'manual'): Promise<boolean> {
    this.inactivityController.clear();
    const locked = this.vault.lockSession();
    if (!locked) {
      return false;
    }
    if (this.adapter instanceof CloudRestStorageAdapter) {
      this.adapter.clearSessionCaches();
    }
    this.gdriveSessions.purgeInMemoryCredentials();
    this.onedriveSessions.purgeInMemoryCredentials();
    this.clearFastOpsTimersAndState();
    this.lastKnownRemoteStatByFile.clear();
    this.adapter = new BrowserStorageAdapter(this.idb);
    this.refreshValidatedSession();
    this.usingOfflineFallback = false;
    this.authRenewalRequired = false;
    this.authRenewalMessage = null;
    this.lastError = null;
    await this.refreshPendingCount();
    this.emitStatus();

    const payload = { reason, lockedAt: new Date().toISOString() };
    for (const listener of this.vaultLockListeners) {
      try {
        listener(payload);
      } catch {
        // ignore
      }
    }
    return true;
  }

  /**
   * Exporte le coffre-fort de configuration vers un fichier portable `mes_agendas_autonomes_vault.key.json`.
   */
  async exportVaultFile(options?: { triggerDownload?: boolean }): Promise<ExportedVaultFileResult> {
    return exportPortableVaultKeyFile(this.vault, options);
  }

  /**
   * Importe un fichier portable `.key.json` (`mes_agendas_autonomes_vault.key.json`).
   */
  async importVaultFile(file: File | Blob | string): Promise<ImportedVaultFileResult> {
    const parsedKey = await parsePortableVaultKeyFile(file);
    this.inactivityController.clear();

    if (parsedKey.persistenceMode === 'pin') {
      await this.vault.importPinEnvelope(parsedKey.envelope);
      this.clearFastOpsTimersAndState();
      this.lastKnownRemoteStatByFile.clear();
      this.adapter = new BrowserStorageAdapter(this.idb);
      this.refreshValidatedSession();
      this.usingOfflineFallback = false;
      this.authRenewalRequired = false;
      this.authRenewalMessage = null;
      this.lastError = null;
      await this.refreshPendingCount();
      this.emitStatus();

      return {
        persistenceMode: 'pin',
        requiresPin: true,
        modeHint: parsedKey.modeHint,
        activatedConfig: null,
      };
    }

    await this.configureAdapter(parsedKey.decodedConfig, { mode: 'quick' });
    return {
      persistenceMode: 'quick',
      requiresPin: false,
      modeHint: parsedKey.modeHint,
      activatedConfig: structuredClone(parsedKey.decodedConfig),
    };
  }

  onStatusChange(listener: StatusChangeListener): () => void {
    this.statusListeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onRemoteReload(listener: RemoteReloadListener): () => void {
    this.remoteReloadListeners.add(listener);
    return () => {
      this.remoteReloadListeners.delete(listener);
    };
  }

  setVersionConflictHandler(handler: VersionConflictHandler | null): void {
    this.conflictHandler = handler;
  }

  setGranularAgendaConflictInterceptor(
    interceptor: ((ctx: {
      agendaId: string;
      localAgenda: AgendaFileDocument;
      remoteAgenda: AgendaFileDocument;
      baseAgenda?: AgendaFileDocument;
      mergedSnapshot: SyncMergeSnapshot;
    }) => Promise<{ resolvedSnapshot: SyncMergeSnapshot; changedFromMerged: boolean }>) | null
  ): void {
    this.granularAgendaConflictInterceptor = interceptor;
  }

  setOAuthTokenRefreshHandler(handler?: OAuthTokenRefreshHandler): void {
    this.oauthRefreshHandler = handler;
  }

  getActiveAdapter(): StorageAdapter {
    return this.adapter;
  }

  createCandidateFsaAdapter(): FsaStorageAdapter {
    return new FsaStorageAdapter(this.idb, null, this.fsaAdapterOptions);
  }

  getInstanceId(): string {
    return this.instanceId;
  }

  getLastLocalWriteTimestamp(): number {
    return this.lastLocalWriteTimestamp;
  }

  setLastLocalWriteTimestampForTest(timestampMs: number): void {
    this.lastLocalWriteTimestamp = Math.max(0, Number(timestampMs) || 0);
  }

  isWithinLocalWriteCooldown(cooldownMs: number = LOCAL_WRITE_FOCUS_COOLDOWN_MS): boolean {
    if (this.activeLocalWriteCount > 0) {
      return true;
    }
    if (this.lastLocalWriteTimestamp <= 0) {
      return false;
    }
    return Date.now() - this.lastLocalWriteTimestamp < Math.max(0, cooldownMs);
  }

  isFsaDirectoryAuthorized(): boolean {
    return (
      this.adapter instanceof FsaStorageAdapter &&
      this.adapter.hasLiveDirectoryHandle() &&
      this.adapter.isSessionAuthorizedReadWrite()
    );
  }

  private degradedLocalSession = false;

  private markLocalWriteTimestamp(): void {
    this.lastLocalWriteTimestamp = Date.now();
  }

  resetLocalWriteCooldown(): void {
    this.lastLocalWriteTimestamp = 0;
  }

  setDegradedLocalSession(dismissed: boolean): void {
    this.degradedLocalSession = Boolean(dismissed);
    if (this.adapter instanceof FsaStorageAdapter) {
      this.adapter.setDegradedSessionDismissed(this.degradedLocalSession);
    }
  }

  isDegradedLocalSession(): boolean {
    return this.degradedLocalSession;
  }

  private resetStateAfterOperationSuccess(): void {
    this.lastError = null;
    this.hasUnresolvedConflict = false;
    this.authRenewalRequired = false;
    this.authRenewalMessage = null;
    if (this.pendingCount === 0 || this.isFsaDirectoryAuthorized()) {
      this.usingOfflineFallback = false;
    }
    if (!this.lastSyncedAt) {
      this.lastSyncedAt = new Date().toISOString();
    }
    if (this.adapter instanceof CloudRestStorageAdapter) {
      const cfgSnap = this.adapter.getCloudConfigSnapshot();
      if (cfgSnap.provider === 'onedrive' && this.activeOneDriveSessionMeta) {
        const cachedTarget =
          this.adapter.getCachedOneDriveRootTarget() ??
          this.activeOneDriveSessionMeta.cachedRootTarget;
        this.activeOneDriveSessionMeta = {
          ...this.activeOneDriveSessionMeta,
          cachedRootTarget: cachedTarget,
          lastSyncedAt: this.lastSyncedAt,
          authRenewalRequired: false,
          lastAuthError: null,
        };
        void this.onedriveSessions
          .updateProfileSyncMetadata(this.activeOneDriveSessionMeta.profileId, {
            cachedRootTarget: cachedTarget,
            lastSyncedAt: this.lastSyncedAt,
            authRenewalRequired: false,
            lastAuthError: null,
          })
          .catch(() => null);
      } else if (this.activeProfileSessionMeta) {
        const cachedFolderId = this.adapter.getCachedRootFolderId();
        this.activeProfileSessionMeta = {
          ...this.activeProfileSessionMeta,
          cachedRootFolderId: cachedFolderId || this.activeProfileSessionMeta.cachedRootFolderId,
          lastSyncedAt: this.lastSyncedAt,
          authRenewalRequired: false,
          lastAuthError: null,
        };
        void this.gdriveSessions
          .updateProfileSyncMetadata(this.activeProfileSessionMeta.profileId, {
            cachedRootFolderId: this.activeProfileSessionMeta.cachedRootFolderId,
            lastSyncedAt: this.lastSyncedAt,
            authRenewalRequired: false,
            lastAuthError: null,
          })
          .catch(() => null);
      }
    }
  }

  /**
   * Si `index_agendas.json` est absent, vide (0 octet sur Android SAF / Google Drive) ou endommagé,
   * parcourt les fichiers `agenda_[id].json` présents dans le dossier en parallèle et reconstruit automatiquement l'index
   * afin de ne jamais perdre ni écraser les agendas existants de l'utilisateur.
   */
  async rebuildIndexFromDiscoveredAgendas(): Promise<AgendaIndexDocument | null> {
    if (typeof this.adapter.listAgendaJsonFiles !== 'function') {
      return null;
    }
    let files: string[] = [];
    try {
      files = await this.adapter.listAgendaJsonFiles();
    } catch (err) {
      if (this.isFsaAwaitingSessionGesture(err)) {
        this.usingOfflineFallback = true;
        this.lastError = null;
        this.emitStatus();
        const cachedIdx = await this.idb.getMirrorJson(AGENDA_INDEX_FILENAME);
        if (cachedIdx?.data) {
          return this.normalizeReadPayload(
            AGENDA_INDEX_FILENAME,
            structuredClone(cachedIdx.data) as AgendaIndexDocument
          );
        }
      }
      return null;
    }
    if (files.length === 0) return null;

    const nowIso = new Date().toISOString();
    const discoveredEntries = await Promise.all(
      files.map(async (file): Promise<AgendaIndexEntry | null> => {
        const agendaId = extractAgendaIdFromFilename(file);
        if (!agendaId) return null;
        try {
          const doc = await this.readJsonWithMirror<AgendaFileDocument>(file);
          if (!doc || typeof doc !== 'object') return null;
          const cleanId = normalizeAgendaIdForFile(doc.agendaId || agendaId);
          const nom = String(doc.nom || doc.parametres?.liste_nom || cleanId).trim() || cleanId;
          return {
            agendaId: cleanId,
            nom,
            file: buildAgendaJsonFilename(cleanId),
            revision: typeof doc.revision === 'number' && doc.revision >= 1 ? Math.trunc(doc.revision) : 1,
            lastModified:
              typeof doc.lastModified === 'string' && doc.lastModified.trim()
                ? doc.lastModified.trim()
                : nowIso,
            elementCount: countActiveElementsForAgenda(Array.isArray(doc.elements) ? doc.elements : []),
          };
        } catch {
          return null;
        }
      })
    );
    const entries: AgendaIndexEntry[] = discoveredEntries.filter(
      (entry): entry is AgendaIndexEntry => entry !== null
    );

    if (entries.length === 0) return null;

    entries.sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }));
    const rebuilt: AgendaIndexDocument = {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      revision: 1,
      lastModified: nowIso,
      lastUpdatedBy: this.instanceId,
      activeAgendaId: entries[0].agendaId,
      agendas: entries,
    };

    try {
      return await this.saveAgendasIndex({
        activeAgendaId: rebuilt.activeAgendaId,
        agendas: rebuilt.agendas,
      });
    } catch {
      await this.updateMirrorCache(AGENDA_INDEX_FILENAME, rebuilt, false);
      this.lastError = null;
      this.emitStatus();
      return rebuilt;
    }
  }

  getDeviceId(): string {
    return getOrCreateDeviceId(this.memoryMeta);
  }

  private readonly pendingSchemaResaveFiles = new Set<string>();

  needsSchemaResave(agendaIdOrFile: string): boolean {
    const trimmed = String(agendaIdOrFile || '').trim();
    if (!trimmed) return false;
    const file = VALID_JSON_FILENAME_REGEX.test(trimmed)
      ? trimmed
      : buildAgendaJsonFilename(trimmed);
    return this.pendingSchemaResaveFiles.has(file);
  }

  markForSchemaResave(agendaIdOrFile: string): void {
    const trimmed = String(agendaIdOrFile || '').trim();
    if (!trimmed) return;
    const file = VALID_JSON_FILENAME_REGEX.test(trimmed)
      ? trimmed
      : buildAgendaJsonFilename(trimmed);
    this.pendingSchemaResaveFiles.add(file);
  }

  getPendingSchemaResaveFiles(): string[] {
    return Array.from(this.pendingSchemaResaveFiles);
  }

  /**
   * « Code PIN oublié / Réinitialiser le coffre-fort » :
   * Efface la configuration chiffrée et bascule proprement en mode navigateur local
   * sans supprimer le cache miroir IndexedDB de l'utilisateur.
   */
  async resetVault(options?: { clearLocalMirror?: boolean }): Promise<void> {
    this.inactivityController.clear();
    if (this.adapter instanceof CloudRestStorageAdapter) {
      this.adapter.clearSessionCaches();
    }
    const activeNs = this.idb.getProfileNamespace();
    await this.gdriveSessions.clearProfileSessionAndTokens(activeNs).catch(() => {});
    await this.onedriveSessions.clearProfileSessionAndTokens(activeNs).catch(() => {});
    await setLastActiveCloudProvider(this.idb, null).catch(() => {});
    this.gdriveSessions.purgeInMemoryCredentials();
    this.onedriveSessions.purgeInMemoryCredentials();
    this.activeProfileSessionMeta = null;
    this.activeOneDriveSessionMeta = null;
    await this.vault.resetVault();
    if (options?.clearLocalMirror) {
      await this.idb.clearMirrorStores();
      await this.idb.clearBrowserStores();
      await this.idb.clearPendingQueue();
      await this.walJournal.clearAll();
      await this.formDrafts.clearAll();
    }
    this.clearFastOpsTimersAndState();
    this.lastKnownRemoteStatByFile.clear();
    await this.idb.deleteFsaHandle('primary_agenda_dir').catch(() => {});
    this.adapter = new BrowserStorageAdapter(this.idb);
    this.refreshValidatedSession();
    this.usingOfflineFallback = false;
    this.hasUnresolvedConflict = false;
    this.authRenewalRequired = false;
    this.authRenewalMessage = null;
    this.lastError = null;
    await this.refreshPendingCount();
    this.emitStatus();
  }

  /**
   * Configure et active l'un des 5 adaptateurs de stockage, tout en enregistrant
   * optionnellement les identifiants dans le coffre-fort Web Crypto.
   */
  async configureAdapter(
    config: StorageVaultConfig,
    persistence?: { mode: VaultPersistenceMode; masterPin?: string },
    customAdapterOverride?: StorageAdapter
  ): Promise<void> {
    if (config.mode === 'cloud' && config.cloud) {
      await setLastActiveCloudProvider(this.idb, config.cloud.provider).catch(() => {});
    }
    const preservedFsaAdapter =
      !customAdapterOverride &&
      config.mode === 'fsa' &&
      this.adapter instanceof FsaStorageAdapter &&
      this.adapter.hasLiveDirectoryHandle()
        ? this.adapter
        : undefined;

    const nextAdapter =
      customAdapterOverride ?? preservedFsaAdapter ?? this.instantiateAdapterFromConfig(config);

    if (nextAdapter !== this.adapter) {
      this.clearFastOpsTimersAndState();
      this.lastKnownRemoteStatByFile.clear();
    }

    if (persistence) {
      await this.vault.saveConfig(config, persistence.mode, persistence.masterPin);
    }
    if (this.isPinSessionUnlocked()) {
      this.inactivityController.arm();
    } else {
      this.inactivityController.clear();
    }

    this.adapter = nextAdapter;
    this.refreshValidatedSession();
    this.usingOfflineFallback = !this.isBrowserOnline && this.adapter.isRemoteNetworkAdapter;
    this.hasUnresolvedConflict = false;
    this.authRenewalRequired = false;
    this.authRenewalMessage = null;
    this.lastError = null;
    await this.refreshPendingCount();
    this.emitStatus();

    if (this.adapter.isRemoteNetworkAdapter && this.isBrowserOnline && this.pendingCount > 0) {
      await this.flushPendingSyncQueue();
    }
  }

  private isFsaAwaitingSessionGesture(err: unknown): boolean {
    return isFsaAwaitingSessionGestureError(this.adapter.mode, err);
  }

  private isRecoverableAuthOrPermissionError(err: unknown): boolean {
    return isRecoverableAuthOrPermissionError(
      this.adapter.mode,
      this.adapter.isRemoteNetworkAdapter,
      err
    );
  }

  private buildAuthRenewalMessage(err: unknown): string {
    return buildAuthRenewalMessage(this.adapter.mode, err);
  }

  async fallbackToBrowserOnMissingFsaAtBoot(): Promise<void> {
    if (this.adapter.mode !== 'fsa') return;
    this.clearFastOpsTimersAndState();
    this.lastKnownRemoteStatByFile.clear();
    this.adapter = new BrowserStorageAdapter(this.idb);
    this.refreshValidatedSession();
    this.usingOfflineFallback = false;
    this.hasUnresolvedConflict = false;
    this.authRenewalRequired = false;
    this.authRenewalMessage = null;
    this.lastError = null;

    const vaultSummary = this.vault.getStateSummary();
    if (
      !vaultSummary.locked &&
      (!FsaStorageAdapter.isSupported() || FsaStorageAdapter.isMobileDevice()) &&
      (vaultSummary.persistenceMode === 'quick' || vaultSummary.persistenceMode === 'none')
    ) {
      const unlocked = this.vault.getUnlockedConfig();
      if (unlocked && unlocked.mode === 'fsa') {
        await this.vault
          .saveConfig({ ...unlocked, mode: 'browser' }, vaultSummary.persistenceMode)
          .catch(() => {});
      }
    }

    await this.refreshPendingCount();
    this.emitStatus();
  }

  async resumeFsaSessionOnUserGesture(options?: {
    skipAutoFlush?: boolean;
    fromAutoBoot?: boolean;
  }): Promise<boolean> {
    if (!(this.adapter instanceof FsaStorageAdapter)) {
      return false;
    }
    if (!options?.fromAutoBoot) {
      this.setDegradedLocalSession(false);
    }
    const ready = options?.fromAutoBoot
      ? (await this.adapter.requestSessionPermissionDetailed(true, { fromAutoBoot: true })).granted
      : await this.adapter.ensureGestureWriteReady();
    if (!ready) {
      return false;
    }
    this.degradedLocalSession = false;
    this.refreshValidatedSession();
    this.usingOfflineFallback = false;
    this.authRenewalRequired = false;
    this.authRenewalMessage = null;
    this.lastError = null;
    await this.refreshPendingCount();
    if (this.pendingCount > 0 && !options?.skipAutoFlush) {
      await this.flushPendingSyncQueue();
    }
    this.emitStatus();
    return true;
  }

  async unlockAndActivateSavedVault(masterPin?: string): Promise<StorageVaultConfig | null> {
    await this.vault.hydrateFromPersistentBackup().catch(() => false);
    const config = masterPin
      ? await appActivityTracker.trackPromise('unlock', 'Déverrouillage du coffre-fort…', () =>
          this.vault.unlockConfig(masterPin)
        )
      : await this.vault.unlockConfig(masterPin);
    if (!config) return null;

    if (config.mode === 'fsa' && !FsaStorageAdapter.isSupported()) {
      const summary = this.vault.getStateSummary();
      const browserFallbackCfg: StorageVaultConfig = { ...config, mode: 'browser' };
      if (!summary.locked && (summary.persistenceMode === 'quick' || summary.persistenceMode === 'none')) {
        await this.vault.saveConfig(browserFallbackCfg, summary.persistenceMode).catch(() => {});
      }
      this.clearFastOpsTimersAndState();
      this.lastKnownRemoteStatByFile.clear();
      this.adapter = new BrowserStorageAdapter(this.idb);
      this.refreshValidatedSession();
      this.usingOfflineFallback = false;
      this.authRenewalRequired = false;
      this.authRenewalMessage = null;
      this.lastError = null;
      await this.refreshPendingCount();
      this.emitStatus();
      return browserFallbackCfg;
    }

    let hydratedConfig: StorageVaultConfig = config;
    if (config.mode === 'cloud' && config.cloud) {
      if (config.cloud.profileId) {
        this.idb.setProfileNamespace(config.cloud.profileId);
      }
      const hydratedCloud = await hydrateCloudConfigFromSessionStores(
        this.buildCloudSessionHost(),
        config.cloud
      );
      hydratedConfig = { ...config, cloud: hydratedCloud };
    }

    const nextAdapter =
      hydratedConfig.mode === 'fsa' &&
      this.adapter instanceof FsaStorageAdapter &&
      this.adapter.hasLiveDirectoryHandle()
        ? this.adapter
        : this.instantiateAdapterFromConfig(hydratedConfig);
    if (nextAdapter !== this.adapter) {
      this.clearFastOpsTimersAndState();
      this.lastKnownRemoteStatByFile.clear();
    }
    this.adapter = nextAdapter;
    let fsaWaitingGesture = false;
    if (this.adapter instanceof FsaStorageAdapter) {
      await this.adapter.peekCachedDirectoryName().catch(() => null);
      const fsaReady = await this.adapter.isReady().catch(() => false);
      if (!fsaReady) {
        fsaWaitingGesture = await this.adapter.needsSessionGesturePermission(true);
        if (!fsaWaitingGesture && !masterPin) {
          await this.fallbackToBrowserOnMissingFsaAtBoot();
          return this.vault.getUnlockedConfig() ?? { ...hydratedConfig, mode: 'browser' };
        }
      }
    }
    this.refreshValidatedSession();
    this.usingOfflineFallback =
      (!this.isBrowserOnline && this.adapter.isRemoteNetworkAdapter) || fsaWaitingGesture;
    this.authRenewalRequired = false;
    this.authRenewalMessage = null;
    this.lastError = null;
    if (this.isPinSessionUnlocked()) {
      this.inactivityController.arm();
    } else {
      this.inactivityController.clear();
    }
    if (this.adapter instanceof CloudRestStorageAdapter && this.isBrowserOnline) {
      await this.tryProactiveCloudTokenRenewal().catch(() => false);
    }
    await this.refreshPendingCount();
    this.emitStatus();
    if (
      (this.adapter.isRemoteNetworkAdapter && this.isBrowserOnline && this.pendingCount > 0) ||
      (this.adapter instanceof FsaStorageAdapter && !fsaWaitingGesture && this.pendingCount > 0)
    ) {
      void this.flushPendingSyncQueue().catch(() => {});
    }
    return hydratedConfig;
  }

  private instantiateAdapterFromConfig(config: StorageVaultConfig): StorageAdapter {
    assertSafeRemoteAdapterUrls(config);
    switch (config.mode) {
      case 'fsa': {
        const fsa = new FsaStorageAdapter(this.idb, null, this.fsaAdapterOptions);
        if (this.degradedLocalSession) {
          fsa.setDegradedSessionDismissed(true);
        }
        return fsa;
      }
      case 'browser':
        return new BrowserStorageAdapter(this.idb);
      case 'php':
        if (!config.php) {
          throw new StorageEngineError('Configuration PHP manquante.', 'PHP_CONFIG_MISSING');
        }
        return new PhpBridgeStorageAdapter(config.php);
      case 'webdav':
        if (!config.webdav) {
          throw new StorageEngineError('Configuration WebDAV manquante.', 'WEBDAV_CONFIG_MISSING');
        }
        return new WebDavStorageAdapter(config.webdav);
      case 'cloud':
        if (!config.cloud) {
          throw new StorageEngineError('Configuration Cloud manquante.', 'CLOUD_CONFIG_MISSING');
        }
        if (config.cloud.profileId) {
          this.idb.setProfileNamespace(config.cloud.profileId);
        }
        return new CloudRestStorageAdapter(config.cloud, this.boundRefreshOAuthToken);
      default:
        return new BrowserStorageAdapter(this.idb);
    }
  }

  private readonly boundRefreshOAuthToken: OAuthTokenRefreshHandler = (cloudConfig) =>
    this.handleCloudOAuthTokenRefresh(cloudConfig);

  private buildCloudSessionHost(): CloudSessionEngineHost {
    return {
      idb: this.idb,
      vault: this.vault,
      gdriveSessions: this.gdriveSessions,
      onedriveSessions: this.onedriveSessions,
      boundRefreshOAuthToken: this.boundRefreshOAuthToken,
      getIsBrowserOnline: () => this.isBrowserOnline,
      getOAuthRefreshOverride: () => this.oauthRefreshHandler,
      getActiveAdapter: () => this.adapter,
      getGDriveMeta: () => this.activeProfileSessionMeta,
      setGDriveMeta: (meta) => {
        this.activeProfileSessionMeta = meta ? { ...meta } : null;
      },
      getOneDriveMeta: () => this.activeOneDriveSessionMeta,
      setOneDriveMeta: (meta) => {
        this.activeOneDriveSessionMeta = meta ? { ...meta } : null;
      },
      setLastSyncedAt: (iso) => {
        this.lastSyncedAt = iso;
      },
      clearAuthRenewalFlagOnRefresh: () => {
        if (this.authRenewalRequired || this.authRenewalMessage) {
          this.authRenewalRequired = false;
          this.authRenewalMessage = null;
          this.lastError = null;
          if (this.isBrowserOnline) {
            this.usingOfflineFallback = false;
          }
          this.emitStatus();
        }
      },
      prepareForAccountOrProfileSwitch: () => {
        if (this.adapter instanceof CloudRestStorageAdapter) {
          this.adapter.clearSessionCaches();
        }
        this.gdriveSessions.purgeInMemoryCredentials();
        this.onedriveSessions.purgeInMemoryCredentials();
        this.clearFastOpsTimersAndState();
        this.lastKnownRemoteStatByFile.clear();
        this.lastSyncedAt = null;
      },
      configureAdapter: (cfg, persistence, override) =>
        this.configureAdapter(cfg, persistence, override),
      disconnectToFallbackMode: (fallbackMode) =>
        this.finishCloudDisconnectToFallback(fallbackMode),
    };
  }

  private async finishCloudDisconnectToFallback(
    fallbackMode?: 'fsa' | 'browser'
  ): Promise<void> {
    if (this.adapter instanceof CloudRestStorageAdapter) {
      this.adapter.clearSessionCaches();
    }
    await this.idb.clearPendingQueue().catch(() => {});
    this.clearFastOpsTimersAndState();
    this.lastKnownRemoteStatByFile.clear();

    const targetFallbackMode: 'fsa' | 'browser' =
      fallbackMode ??
      (typeof window !== 'undefined' && FsaStorageAdapter.isSupported() ? 'fsa' : 'browser');

    const vaultSummary = this.vault.getStateSummary();
    if (!vaultSummary.locked) {
      const unlocked = this.vault.getUnlockedConfig();
      if (unlocked && unlocked.mode === 'cloud') {
        const cleanedVaultCfg: StorageVaultConfig = {
          ...unlocked,
          mode: targetFallbackMode,
          cloud: undefined,
        };
        if (vaultSummary.persistenceMode === 'quick' || vaultSummary.persistenceMode === 'none') {
          await this.vault.saveConfig(cleanedVaultCfg, vaultSummary.persistenceMode).catch(() => {});
        }
      }
    }

    this.adapter =
      targetFallbackMode === 'fsa'
        ? new FsaStorageAdapter(this.idb, null, this.fsaAdapterOptions)
        : new BrowserStorageAdapter(this.idb);
    this.refreshValidatedSession();
    this.usingOfflineFallback = false;
    this.hasUnresolvedConflict = false;
    this.authRenewalRequired = false;
    this.authRenewalMessage = null;
    this.lastError = null;
    await this.refreshPendingCount();
    this.emitStatus();
  }

  private async handleCloudOAuthTokenRefresh(
    cloudConfig: CloudConnectionConfig
  ): Promise<{ accessToken: string; refreshToken?: string; tokenExpiresAt?: number } | null> {
    return refreshCloudOAuthTokenForHost(this.buildCloudSessionHost(), cloudConfig);
  }

  /**
   * Vérifie et renouvelle proactivement en arrière-plan le jeton Cloud (Google Drive ou Microsoft OneDrive)
   * s'il arrive à échéance (dans les 5 prochaines minutes) ou si une expiration avait été signalée.
   */
  async tryProactiveCloudTokenRenewal(): Promise<boolean> {
    if (!this.isBrowserOnline || !(this.adapter instanceof CloudRestStorageAdapter)) {
      return false;
    }
    const cfgSnap = this.adapter.getCloudConfigSnapshot();
    const expiresAt = this.adapter.getTokenExpiresAt();
    const isNearExpiry =
      typeof expiresAt === 'number' && expiresAt - 5 * 60_000 <= Date.now();
    if (!this.authRenewalRequired && !isNearExpiry) {
      return false;
    }

    const hadAuthRenewalWarning = this.authRenewalRequired;
    const refreshed = await this.handleCloudOAuthTokenRefresh(cfgSnap);
    if (!refreshed?.accessToken) {
      return false;
    }
    this.adapter.updateAccessTokenInMemory(
      refreshed.accessToken,
      refreshed.tokenExpiresAt,
      refreshed.refreshToken
    );
    if ((hadAuthRenewalWarning || this.pendingCount > 0) && !this.isFlushingQueue) {
      await this.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: this.pendingCount }));
    }
    return true;
  }

  getActiveUserProfileId(): string {
    return this.idb.getProfileNamespace();
  }

  async getLastActiveCloudProvider(): Promise<CloudProviderKind | null> {
    return getLastActiveCloudProvider(this.idb);
  }

  getGoogleDriveSessionMeta(): GoogleDriveProfileSessionMeta | null {
    return this.activeProfileSessionMeta ? { ...this.activeProfileSessionMeta } : null;
  }

  getOneDriveSessionMeta(): OneDriveProfileSessionMeta | null {
    return this.activeOneDriveSessionMeta ? { ...this.activeOneDriveSessionMeta } : null;
  }

  async openInteractiveGoogleDriveOAuth(params: {
    clientId: string;
    loginHintEmail?: string;
    isReconnect?: boolean;
    forceAccountSelection?: boolean;
    profileId?: string;
    rootFolderName?: string;
  }): Promise<GoogleDriveOAuthFlowResult> {
    return openGoogleDriveOAuthFlow({
      ...params,
      idb: this.idb,
    });
  }

  async openInteractiveOneDriveOAuth(params: {
    clientId?: string;
    loginHintEmail?: string;
    isReconnect?: boolean;
    forceAccountSelection?: boolean;
    profileId?: string;
    rootFolderName?: string;
  }): Promise<OneDriveOAuthFlowResult> {
    return openOneDriveOAuthFlow({
      ...params,
      idb: this.idb,
    });
  }

  async consumePendingGoogleDriveOAuthRedirect(): Promise<GoogleDriveProfileSessionMeta | null> {
    const consumed = await consumePendingGoogleDriveOAuthRedirect(this.idb);
    if (!consumed) return null;
    const res = await this.connectGoogleDriveAccount({
      accessToken: consumed.accessToken,
      tokenExpiresAt: consumed.tokenExpiresAt,
      clientId: consumed.clientId,
      profileId: consumed.profileId,
      rootFolderName: consumed.rootFolderName,
      persistence: { mode: 'quick' },
    });
    return res.sessionMeta;
  }

  async consumePendingOneDriveOAuthRedirectIfAny(): Promise<OneDriveProfileSessionMeta | null> {
    const consumed = await consumePendingOneDriveOAuthRedirect(this.idb);
    if (!consumed) return null;
    const res = await this.connectPersonalOneDrive({
      accessToken: consumed.accessToken,
      refreshToken: consumed.refreshToken,
      tokenExpiresAt: consumed.tokenExpiresAt,
      clientId: consumed.clientId,
      profileId: consumed.profileId,
      rootFolderName: consumed.rootFolderName,
      persistence: { mode: 'quick' },
    });
    return res.sessionMeta;
  }

  async restoreLastActiveCloudSessionIfAny(): Promise<CloudProviderKind | null> {
    const lastProvider = await getLastActiveCloudProvider(this.idb).catch(() => null);
    if (!lastProvider) return null;
    const targetProfile =
      lastProvider === 'onedrive'
        ? await this.onedriveSessions.getActiveProfileId()
        : await this.gdriveSessions.getActiveProfileId();
    const restored = await this.activateRestoredCloudProfile(targetProfile, lastProvider);
    return restored ? restored.provider : null;
  }

  async activateSavedCloudProvider(
    provider: CloudProviderKind,
    profileId?: string,
    persistence?: { mode: VaultPersistenceMode; masterPin?: string }
  ): Promise<boolean> {
    const targetProfile =
      profileId && profileId.trim() && profileId.trim() !== 'default'
        ? sanitizeStorageProfileId(profileId)
        : provider === 'onedrive'
          ? await this.onedriveSessions.getActiveProfileId()
          : await this.gdriveSessions.getActiveProfileId();
    const restored = await this.activateRestoredCloudProfile(targetProfile, provider, true);
    if (!restored || restored.provider !== provider) {
      return false;
    }
    if (persistence && this.adapter instanceof CloudRestStorageAdapter) {
      const nextCfg: StorageVaultConfig = {
        ...(this.vault.getUnlockedConfig() || {}),
        mode: 'cloud',
        cloud: this.adapter.getCloudConfigSnapshot(),
      };
      await this.vault.saveConfig(nextCfg, persistence.mode, persistence.masterPin);
    }
    return true;
  }

  private async activateRestoredCloudProfile(
    profileId: string,
    preferredProvider?: CloudProviderKind | null,
    strictProviderOnly = false
  ): Promise<{
    provider: CloudProviderKind;
    gdriveMeta: GoogleDriveProfileSessionMeta | null;
    onedriveMeta: OneDriveProfileSessionMeta | null;
  } | null> {
    const cleanProfile = sanitizeStorageProfileId(profileId);
    this.idb.setProfileNamespace(cleanProfile);
    const restored = await buildCloudSessionRestoreForProfile(
      this.buildCloudSessionHost(),
      cleanProfile,
      preferredProvider,
      strictProviderOnly
    );
    if (!restored) {
      return null;
    }

    if (restored.provider === 'onedrive') {
      this.activeProfileSessionMeta = null;
      this.activeOneDriveSessionMeta = { ...restored.onedriveMeta };
    } else {
      this.activeOneDriveSessionMeta = null;
      this.activeProfileSessionMeta = { ...restored.gdriveMeta };
    }
    this.lastSyncedAt = restored.lastSyncedAt;
    this.adapter = restored.adapter;
    this.refreshValidatedSession();
    this.hasUnresolvedConflict = false;
    this.authRenewalRequired = restored.authRenewalRequired;
    this.authRenewalMessage = restored.authRenewalMessage;
    this.usingOfflineFallback = !this.isBrowserOnline || this.authRenewalRequired;
    this.lastError = null;
    if (this.isBrowserOnline) {
      await this.tryProactiveCloudTokenRenewal().catch(() => false);
    }
    await this.refreshPendingCount();
    this.emitStatus();
    return {
      provider: restored.provider,
      gdriveMeta: restored.provider === 'gdrive' ? { ...restored.gdriveMeta } : null,
      onedriveMeta: restored.provider === 'onedrive' ? { ...restored.onedriveMeta } : null,
    };
  }

  /**
   * Bascule vers un autre profil utilisateur local avec purge immédiate des jetons RAM
   * et restauration de la session Cloud (`Google Drive` ou `Microsoft OneDrive`) de ce profil.
   */
  async switchUserProfile(
    profileId: string,
    preferredProvider?: CloudProviderKind | null
  ): Promise<{
    profileId: string;
    restoredCloudSession: boolean;
    restoredProvider?: CloudProviderKind | null;
    sessionMeta: GoogleDriveProfileSessionMeta | null;
    oneDriveSessionMeta: OneDriveProfileSessionMeta | null;
  }> {
    this.buildCloudSessionHost().prepareForAccountOrProfileSwitch();
    clearCachedGoogleWorkspaceToken();

    const cleanProfile = sanitizeStorageProfileId(profileId);
    this.idb.setProfileNamespace(cleanProfile);
    await this.gdriveSessions.setActiveProfileId(cleanProfile);
    await this.onedriveSessions.setActiveProfileId(cleanProfile);

    const restored = await this.activateRestoredCloudProfile(cleanProfile, preferredProvider);
    if (restored) {
      return {
        profileId: cleanProfile,
        restoredCloudSession: true,
        restoredProvider: restored.provider,
        sessionMeta: restored.gdriveMeta,
        oneDriveSessionMeta: restored.onedriveMeta,
      };
    }

    this.activeProfileSessionMeta = null;
    this.activeOneDriveSessionMeta = null;
    this.lastSyncedAt = null;
    this.adapter = new BrowserStorageAdapter(this.idb);
    this.refreshValidatedSession();
    this.usingOfflineFallback = false;
    this.hasUnresolvedConflict = false;
    this.authRenewalRequired = false;
    this.authRenewalMessage = null;
    this.lastError = null;
    await this.refreshPendingCount();
    this.emitStatus();
    return {
      profileId: cleanProfile,
      restoredCloudSession: false,
      restoredProvider: null,
      sessionMeta: null,
      oneDriveSessionMeta: null,
    };
  }

  async switchOneDriveProfile(profileId: string): Promise<{
    profileId: string;
    restoredCloudSession: boolean;
    sessionMeta: OneDriveProfileSessionMeta | null;
  }> {
    const res = await this.switchUserProfile(profileId, 'onedrive');
    return {
      profileId: res.profileId,
      restoredCloudSession: res.restoredProvider === 'onedrive',
      sessionMeta: res.oneDriveSessionMeta,
    };
  }

  async connectGoogleDriveAccount(params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    clientId?: string;
    rootFolderName?: string;
    profileId?: string;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
    fallbackIdentity?: Partial<GoogleDriveAccountIdentity>;
  }): Promise<{ sessionMeta: GoogleDriveProfileSessionMeta; switchedProfile: boolean }> {
    return connectGoogleDriveOnHost(this.buildCloudSessionHost(), params);
  }

  async reconnectGoogleDriveAccount(params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
  }): Promise<GoogleDriveProfileSessionMeta> {
    const activeProfile = this.idb.getProfileNamespace();
    const existingMeta =
      this.activeProfileSessionMeta ??
      (await this.gdriveSessions.getProfileSessionMeta(activeProfile));

    const res = await this.connectGoogleDriveAccount({
      accessToken: params.accessToken,
      refreshToken: params.refreshToken,
      tokenExpiresAt: params.tokenExpiresAt,
      clientId: existingMeta?.clientId,
      rootFolderName: existingMeta?.rootFolderName || DEFAULT_PERSONAL_GDRIVE_FOLDER,
      profileId: activeProfile,
      persistence: params.persistence,
    });
    return res.sessionMeta;
  }

  async disconnectGoogleDriveAccount(options?: {
    fallbackMode?: 'fsa' | 'browser';
  }): Promise<{ revokedOnline: boolean; preservedProfileId: string }> {
    return disconnectGoogleDriveOnHost(this.buildCloudSessionHost(), options);
  }

  /**
   * Connecte un compte Microsoft OneDrive (personnel ou Microsoft 365 / Entra ID) en OAuth 2.0 + PKCE,
   * avec chiffrement AES-GCM dédié, isolation multi-comptes et détection transparente des dossiers partagés.
   */
  async connectPersonalOneDrive(params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    clientId?: string;
    rootFolderName?: string;
    profileId?: string;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
    fallbackIdentity?: Partial<OneDriveAccountIdentity>;
  }): Promise<{ sessionMeta: OneDriveProfileSessionMeta; switchedProfile: boolean }> {
    return connectPersonalOneDriveOnHost(this.buildCloudSessionHost(), params);
  }

  async reconnectPersonalOneDrive(params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
  }): Promise<OneDriveProfileSessionMeta> {
    const activeProfile = this.idb.getProfileNamespace();
    const existingMeta =
      this.activeOneDriveSessionMeta ??
      (await this.onedriveSessions.getProfileSessionMeta(activeProfile));

    const res = await this.connectPersonalOneDrive({
      accessToken: params.accessToken,
      refreshToken: params.refreshToken,
      tokenExpiresAt: params.tokenExpiresAt,
      clientId: existingMeta?.clientId,
      rootFolderName: existingMeta?.rootFolderName || DEFAULT_PERSONAL_ONEDRIVE_FOLDER,
      profileId: activeProfile,
      persistence: params.persistence,
    });
    return res.sessionMeta;
  }

  async disconnectPersonalOneDrive(options?: {
    fallbackMode?: 'fsa' | 'browser';
  }): Promise<{ preservedProfileId: string }> {
    return disconnectPersonalOneDriveOnHost(this.buildCloudSessionHost(), options);
  }

  getStatus(): StorageSyncStatus {
    const session = this.refreshValidatedSession();
    let connectedAccountEmail: string | null = null;
    let connectedAccountName: string | null = null;
    let targetFolderName: string | null = null;

    if (this.adapter instanceof CloudRestStorageAdapter) {
      const cfgSnap = this.adapter.getCloudConfigSnapshot();
      const activeMeta =
        cfgSnap.provider === 'onedrive'
          ? this.activeOneDriveSessionMeta
          : this.activeProfileSessionMeta;
      connectedAccountEmail =
        this.adapter.getConnectedAccountEmail() ?? activeMeta?.accountEmail ?? null;
      connectedAccountName =
        this.adapter.getConnectedAccountName() ?? activeMeta?.accountDisplayName ?? null;
      targetFolderName = this.adapter.getResolvedRootFolderName();
    } else if (this.adapter instanceof FsaStorageAdapter) {
      targetFolderName = this.adapter.getDirectoryName();
    }

    return computeStorageSyncStatus({
      mode: session.mode,
      isRemote: session.isRemoteNetworkAdapter,
      isBrowserOnline: this.isBrowserOnline,
      usingOfflineFallback: this.usingOfflineFallback,
      isFlushingQueue: this.isFlushingQueue,
      pendingCount: this.pendingCount,
      fsaDirectoryAuthorized: session.fsaDirectoryAuthorized,
      hasUnresolvedConflict: this.hasUnresolvedConflict,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
      authRenewalRequired: this.authRenewalRequired,
      authRenewalMessage: this.authRenewalMessage,
      activeProfileId: this.idb.getProfileNamespace(),
      connectedAccountEmail,
      connectedAccountName,
      targetFolderName,
    });
  }

  private emitStatus(): void {
    if (this.adapter instanceof CloudRestStorageAdapter) {
      const cfgSnap = this.adapter.getCloudConfigSnapshot();
      const nextAuthErr = this.authRenewalRequired
        ? this.authRenewalMessage || this.lastError
        : this.lastError;
      if (cfgSnap.provider === 'onedrive' && this.activeOneDriveSessionMeta) {
        const nextTarget =
          this.adapter.getCachedOneDriveRootTarget() ??
          this.activeOneDriveSessionMeta.cachedRootTarget;
        if (
          this.activeOneDriveSessionMeta.authRenewalRequired !== this.authRenewalRequired ||
          this.activeOneDriveSessionMeta.lastAuthError !== nextAuthErr ||
          JSON.stringify(this.activeOneDriveSessionMeta.cachedRootTarget) !==
            JSON.stringify(nextTarget)
        ) {
          this.activeOneDriveSessionMeta = {
            ...this.activeOneDriveSessionMeta,
            cachedRootTarget: nextTarget,
            authRenewalRequired: this.authRenewalRequired,
            lastAuthError: nextAuthErr,
          };
          void this.onedriveSessions
            .updateProfileSyncMetadata(this.activeOneDriveSessionMeta.profileId, {
              cachedRootTarget: nextTarget,
              authRenewalRequired: this.authRenewalRequired,
              lastAuthError: nextAuthErr,
            })
            .catch(() => null);
        }
      } else if (this.activeProfileSessionMeta) {
        const nextCachedId =
          this.adapter.getCachedRootFolderId() ?? this.activeProfileSessionMeta.cachedRootFolderId;
        if (
          this.activeProfileSessionMeta.authRenewalRequired !== this.authRenewalRequired ||
          this.activeProfileSessionMeta.lastAuthError !== nextAuthErr ||
          this.activeProfileSessionMeta.cachedRootFolderId !== nextCachedId
        ) {
          this.activeProfileSessionMeta = {
            ...this.activeProfileSessionMeta,
            cachedRootFolderId: nextCachedId,
            authRenewalRequired: this.authRenewalRequired,
            lastAuthError: nextAuthErr,
          };
          void this.gdriveSessions
            .updateProfileSyncMetadata(this.activeProfileSessionMeta.profileId, {
              cachedRootFolderId: nextCachedId,
              authRenewalRequired: this.authRenewalRequired,
              lastAuthError: nextAuthErr,
            })
            .catch(() => null);
        }
      }
    }
    const snapshot = this.getStatus();
    for (const listener of this.statusListeners) {
      try {
        listener(snapshot);
      } catch {
        // Ignore erreurs dans les abonnés UI
      }
    }
  }

  private async refreshPendingCount(): Promise<number> {
    const list = await this.idb.getAllPendingQueue();
    this.pendingCount = list.length;
    return this.pendingCount;
  }

  private runCrossTabReentrancySafe<R>(lockKey: string, operation: () => Promise<R>): Promise<R> {
    if (this.heldCrossTabLocks.has(lockKey)) {
      return operation();
    }
    return withCrossTabStorageLock(lockKey, this.instanceId, async () => {
      this.heldCrossTabLocks.add(lockKey);
      try {
        return await operation();
      } finally {
        this.heldCrossTabLocks.delete(lockKey);
      }
    });
  }

  private withAdapterIoLock<R>(lockKey: string, operation: () => Promise<R>): Promise<R> {
    const previous = this.adapterIoLocks.get(lockKey) ?? Promise.resolve();
    const executeLocked = (): Promise<R> => this.runCrossTabReentrancySafe(lockKey, operation);
    const run = previous.then(executeLocked, executeLocked);
    const cleanup = (): void => {
      if (this.adapterIoLocks.get(lockKey) === tracked) {
        this.adapterIoLocks.delete(lockKey);
      }
    };
    const tracked = run.then(cleanup, cleanup);
    this.adapterIoLocks.set(lockKey, tracked);
    return run;
  }

  private withDocumentMutationLock<R>(safeFile: string, operation: () => Promise<R>): Promise<R> {
    const crossTabKey = `json:${safeFile}`;
    const previous = this.documentMutationLocks.get(safeFile) ?? Promise.resolve();
    const executeLocked = (): Promise<R> => this.runCrossTabReentrancySafe(crossTabKey, operation);
    const run = previous.then(executeLocked, executeLocked);
    const cleanup = (): void => {
      if (this.documentMutationLocks.get(safeFile) === tracked) {
        this.documentMutationLocks.delete(safeFile);
      }
    };
    const tracked = run.then(cleanup, cleanup);
    this.documentMutationLocks.set(safeFile, tracked);
    return run;
  }

  private readJsonAdapterLocked<T = unknown>(safeFile: string): Promise<ReadJsonResult<T> | null> {
    return this.withAdapterIoLock(`json:${safeFile}`, () => this.adapter.readJson<T>(safeFile));
  }

  private writeJsonAdapterLocked(safeFile: string, data: unknown): Promise<FileStatMeta> {
    return this.withAdapterIoLock(`json:${safeFile}`, () => this.adapter.writeJson(safeFile, data));
  }

  private deleteJsonAdapterLocked(safeFile: string): Promise<boolean> {
    return this.withAdapterIoLock(`json:${safeFile}`, () => this.adapter.deleteJson(safeFile));
  }

  private statJsonAdapterLocked(safeFile: string): Promise<FileStatMeta | null> {
    return this.withAdapterIoLock(`json:${safeFile}`, () => this.adapter.statJson(safeFile));
  }

  private writeBackupZipAdapterLocked(safeZip: string, bytes: Uint8Array): Promise<BackupFileMeta> {
    return this.withAdapterIoLock(`zip:${safeZip}`, () => this.adapter.writeBackupZip(safeZip, bytes));
  }

  private readBackupZipAdapterLocked(safeZip: string): Promise<Uint8Array | null> {
    return this.withAdapterIoLock(`zip:${safeZip}`, () => this.adapter.readBackupZip(safeZip));
  }

  private deleteBackupZipAdapterLocked(safeZip: string): Promise<boolean> {
    return this.withAdapterIoLock(`zip:${safeZip}`, () => this.adapter.deleteBackup(safeZip));
  }

  private readOpsLogAdapterLocked<T = unknown>(
    safeOpsFile: string,
    probeDisk = false
  ): Promise<T | null> {
    if (typeof this.adapter.readOpsLog !== 'function') {
      return Promise.resolve(null);
    }
    return this.withAdapterIoLock(`ops:${safeOpsFile}`, () =>
      this.adapter.readOpsLog!<T>(safeOpsFile, { probeDisk })
    );
  }

  private writeOpsLogAdapterLocked(safeOpsFile: string, data: unknown): Promise<FileStatMeta> {
    if (typeof this.adapter.writeOpsLog !== 'function') {
      throw new StorageEngineError('Journal ops non supporté.', 'OPS_UNSUPPORTED');
    }
    return this.withAdapterIoLock(`ops:${safeOpsFile}`, () =>
      this.adapter.writeOpsLog!(safeOpsFile, data)
    );
  }

  private deleteOpsLogAdapterLocked(safeOpsFile: string): Promise<boolean> {
    if (typeof this.adapter.deleteOpsLog !== 'function') {
      return Promise.resolve(false);
    }
    return this.withAdapterIoLock(`ops:${safeOpsFile}`, () =>
      this.adapter.deleteOpsLog!(safeOpsFile)
    );
  }

  private async cacheAndStageExtractedMedias(
    safeFile: string,
    extractedBlobs: Map<string, ExtractedMediaBlob>
  ): Promise<void> {
    if (extractedBlobs.size === 0) return;
    await Promise.all(
      Array.from(extractedBlobs.values()).map((blob) =>
        this.idb.putMediaBlob({
          filename: blob.filename,
          mimeType: blob.mimeType,
          bytes: blob.bytes,
          dataUrl: blob.dataUrl,
        })
      )
    );
    let fileMap = this.pendingExtractedMediasByFile.get(safeFile);
    if (!fileMap) {
      fileMap = new Map<string, ExtractedMediaBlob>();
      this.pendingExtractedMediasByFile.set(safeFile, fileMap);
    }
    for (const [fname, blob] of extractedBlobs.entries()) {
      fileMap.set(fname, blob);
    }
  }

  private async hydrateReadPayloadIfAgenda<T>(safeFile: string, doc: T): Promise<T> {
    if (safeFile === AGENDA_INDEX_FILENAME || !doc || typeof doc !== 'object') {
      return doc;
    }
    return hydrateAgendaDocMedias(doc, this.idb, this.adapter);
  }

  private async replayFastOpsIfApplicable(
    safeFile: string,
    normalizedDoc: AgendaFileDocument
  ): Promise<{ doc: AgendaFileDocument; replayedCount: number }> {
    const agendaId = extractAgendaIdFromFilename(safeFile);
    if (!agendaId) {
      return { doc: normalizedDoc, replayedCount: 0 };
    }
    const inMemOps = this.activeFastOpsByFile.get(safeFile) ?? null;
    const shouldProbeDisk =
      (normalizedDoc.elements?.length ?? 0) >= this.fastOpsMinElementsThreshold ||
      inMemOps !== null;
    if (!shouldProbeDisk) {
      return { doc: normalizedDoc, replayedCount: 0 };
    }
    const opsFile = buildAgendaOpsFilename(agendaId);
    let opsDoc: AgendaFastOpsDocument | null = inMemOps;
    if (typeof this.adapter.readOpsLog === 'function') {
      const diskOpsRaw = await this.readOpsLogAdapterLocked<unknown>(opsFile, shouldProbeDisk).catch(
        () => null
      );
      if (diskOpsRaw) {
        const validated = validateFastOpsDocument(diskOpsRaw, opsFile);
        if (validated && (!opsDoc || validated.headRevision >= opsDoc.headRevision)) {
          opsDoc = validated;
        }
      }
    }
    if (!opsDoc) {
      return { doc: normalizedDoc, replayedCount: 0 };
    }
    const replayed = applyFastOpsLogToAgendaDoc(normalizedDoc, opsDoc);
    if (replayed.replayedCount > 0) {
      this.activeFastOpsByFile.set(safeFile, opsDoc);
      return {
        doc: this.normalizeReadPayload(safeFile, replayed.doc),
        replayedCount: replayed.replayedCount,
      };
    }
    return { doc: normalizedDoc, replayedCount: 0 };
  }

  private scheduleIdleFastOpsCompaction(safeFile: string): void {
    const prevTimer = this.fastOpsCompactTimers.get(safeFile);
    if (prevTimer) {
      clearTimeout(prevTimer);
      this.fastOpsCompactTimers.delete(safeFile);
    }
    if (this.fastOpsIdleCompactDelayMs <= 0) {
      return;
    }
    const agendaId = extractAgendaIdFromFilename(safeFile);
    if (!agendaId) return;
    const timer = setTimeout(() => {
      this.fastOpsCompactTimers.delete(safeFile);
      void this.compactPendingFastOps(agendaId).catch(() => {});
    }, this.fastOpsIdleCompactDelayMs);
    if (typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
      (timer as unknown as { unref: () => void }).unref();
    }
    this.fastOpsCompactTimers.set(safeFile, timer);
  }

  private async updateMirrorCache(
    filename: string,
    data: unknown,
    syncedWithRemote: boolean
  ): Promise<void> {
    const serialized = serializeVerifiedStorageJson(data, filename, false);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const { revision, lastModified } = extractRevisionAndLastModified(data);

    await this.idb.putMirrorJson({
      file: filename,
      data: structuredClone(data),
      size: new TextEncoder().encode(serialized).byteLength,
      mtimeMs: nowMs,
      mtimeIso: nowIso,
      revision,
      lastModified,
    });

    if (syncedWithRemote) {
      await this.idb.putMirrorMeta({
        file: filename,
        baseRevision: revision,
        lastSyncedAt: nowIso,
        baseData: structuredClone(data),
      });
      this.lastSyncedAt = nowIso;
    }
  }

  async stageLocalMirrorSnapshot(filename: string, data: unknown): Promise<void> {
    const safeFile = assertValidJsonFilename(filename);
    let normalized = normalizeElementSchema(structuredClone(data));
    if (
      safeFile !== AGENDA_INDEX_FILENAME &&
      adapterSupportsExternalMedias(this.adapter) &&
      hasInlineBase64MediasInAgenda(normalized)
    ) {
      const extRes = externalizeAgendaDocMedias(normalized);
      if (extRes.inlineCountReplaced > 0) {
        normalized = extRes.externalizedDoc;
        await this.cacheAndStageExtractedMedias(safeFile, extRes.extractedBlobs);
      }
    }
    await this.updateMirrorCache(safeFile, normalized, false);
  }

  async getMirrorBaseData<T = unknown>(filename: string): Promise<T | null> {
    const safeFile = assertValidJsonFilename(filename);
    const meta = await this.idb.getMirrorMeta(safeFile);
    if (!meta || !meta.baseData || typeof meta.baseData !== 'object') {
      return null;
    }
    const normalized = this.normalizeReadPayload(safeFile, structuredClone(meta.baseData) as T);
    return this.hydrateReadPayloadIfAgenda(safeFile, normalized);
  }

  async hasPendingWriteForFile(filename: string): Promise<boolean> {
    const safeFile = assertValidJsonFilename(filename);
    const item = await this.idb.getPendingItem(safeFile).catch(() => null);
    return Boolean(item);
  }

  async getMirrorJsonSnapshot<T = unknown>(filename: string): Promise<T | null> {
    const safeFile = assertValidJsonFilename(filename);
    const rec = await this.idb.getMirrorJson(safeFile).catch(() => null);
    if (!rec || !rec.data || typeof rec.data !== 'object') {
      return null;
    }
    const normalized = this.normalizeReadPayload(safeFile, structuredClone(rec.data) as T);
    return this.hydrateReadPayloadIfAgenda(safeFile, normalized);
  }

  recordKnownRemoteStat(filename: string, stat: FileStatMeta): void {
    const safeFile = assertValidJsonFilename(filename);
    this.lastKnownRemoteStatByFile.set(safeFile, {
      mtimeIso: stat.mtimeIso ?? null,
      mtimeMs: stat.mtimeMs ?? null,
      size: stat.size ?? 0,
      verifiedAtMs: Date.now(),
    });
  }

  getLastKnownRemoteStat(
    filename: string
  ): { mtimeIso: string | null; mtimeMs: number | null; size: number; verifiedAtMs: number } | null {
    return this.lastKnownRemoteStatByFile.get(filename) ?? null;
  }

  async peekAdapterChanges(): Promise<Map<string, FileStatMeta> | null> {
    if (typeof this.adapter.peekRemoteFileChanges !== 'function') {
      return null;
    }
    if (this.adapter.isRemoteNetworkAdapter && (!this.isBrowserOnline || this.authRenewalRequired)) {
      return null;
    }
    try {
      return await this.adapter.peekRemoteFileChanges();
    } catch (err) {
      if (
        (this.adapter.isRemoteNetworkAdapter && isLikelyNetworkFailure(err)) ||
        this.isRecoverableAuthOrPermissionError(err)
      ) {
        this.usingOfflineFallback = true;
        if (this.isRecoverableAuthOrPermissionError(err)) {
          this.authRenewalRequired = true;
          this.authRenewalMessage = this.buildAuthRenewalMessage(err);
          this.lastError = null;
        }
        this.emitStatus();
      }
      throw err;
    }
  }

  async checkFileTimestampChanged(
    filename: string
  ): Promise<{ changed: boolean; stat: FileStatMeta | null }> {
    const safeFile = assertValidJsonFilename(filename);
    if (this.adapter.mode === 'browser') {
      return { changed: false, stat: null };
    }
    if (this.adapter.isRemoteNetworkAdapter && (!this.isBrowserOnline || this.authRenewalRequired)) {
      return { changed: false, stat: null };
    }
    if (this.adapter instanceof FsaStorageAdapter && !(await this.adapter.isReady())) {
      return { changed: false, stat: null };
    }

    let remoteStat: FileStatMeta | null = null;
    try {
      remoteStat = await this.statJsonAdapterLocked(safeFile);
    } catch (err) {
      if (
        (this.adapter.isRemoteNetworkAdapter && isLikelyNetworkFailure(err)) ||
        this.isRecoverableAuthOrPermissionError(err)
      ) {
        this.usingOfflineFallback = true;
        if (this.isRecoverableAuthOrPermissionError(err)) {
          this.authRenewalRequired = true;
          this.authRenewalMessage = this.buildAuthRenewalMessage(err);
          this.lastError = null;
        }
        this.emitStatus();
      }
      throw err;
    }
    if (!remoteStat || !remoteStat.exists) {
      return { changed: false, stat: null };
    }

    const prev = this.lastKnownRemoteStatByFile.get(safeFile);
    if (!prev) {
      return { changed: true, stat: remoteStat };
    }

    const hasBothMs =
      remoteStat.mtimeMs !== null &&
      Number.isFinite(remoteStat.mtimeMs) &&
      prev.mtimeMs !== null &&
      Number.isFinite(prev.mtimeMs);
    const sameMtime = hasBothMs
      ? remoteStat.mtimeMs === prev.mtimeMs
      : Boolean(remoteStat.mtimeIso) &&
        Boolean(prev.mtimeIso) &&
        remoteStat.mtimeIso === prev.mtimeIso;
    const sameSize = remoteStat.size === prev.size;

    if (sameMtime && sameSize) {
      prev.verifiedAtMs = Date.now();
      return { changed: false, stat: remoteStat };
    }

    return { changed: true, stat: remoteStat };
  }

  async adoptRemoteDocumentInMirror(
    filename: string,
    data: unknown,
    stat?: FileStatMeta,
    options?: { forceOverwritePending?: boolean }
  ): Promise<void> {
    const safeFile = assertValidJsonFilename(filename);
    if (!options?.forceOverwritePending && safeFile !== AGENDA_INDEX_FILENAME) {
      const pending = await this.idb.getPendingItem(safeFile).catch(() => null);
      if (pending) {
        if (stat) {
          this.recordKnownRemoteStat(safeFile, stat);
        }
        return;
      }
    }
    if (stat) {
      this.recordKnownRemoteStat(safeFile, stat);
    }
    let normalized = this.normalizeReadPayload(safeFile, structuredClone(data));
    if (
      safeFile !== AGENDA_INDEX_FILENAME &&
      adapterSupportsExternalMedias(this.adapter) &&
      hasInlineBase64MediasInAgenda(normalized)
    ) {
      const extRes = externalizeAgendaDocMedias(normalized);
      if (extRes.inlineCountReplaced > 0) {
        normalized = extRes.externalizedDoc;
        await this.cacheAndStageExtractedMedias(safeFile, extRes.extractedBlobs);
      }
    }
    await this.updateMirrorCache(safeFile, normalized, true);
    await this.idb.deletePendingItem(safeFile);
    await this.refreshPendingCount();
    this.resetStateAfterOperationSuccess();
    this.emitStatus();
  }

  async discardPendingQueueItem(filename: string): Promise<void> {
    const safeFile = assertValidJsonFilename(filename);
    await this.idb.deletePendingItem(safeFile);
    await this.refreshPendingCount();
    this.emitStatus();
  }

  async clearAllPendingQueueItems(): Promise<void> {
    await this.idb.clearPendingQueue();
    await this.refreshPendingCount();
    this.emitStatus();
  }

  async readDirectFromAdapter<T = unknown>(filename: string): Promise<ReadJsonResult<T> | null> {
    const safeFile = assertValidJsonFilename(filename);
    return appActivityTracker.trackPromise('read', 'Lecture/Écriture en cours...', async () => {
      let res: ReadJsonResult<T> | null = null;
      try {
        res = await this.readJsonAdapterLocked<T>(safeFile);
      } catch (err) {
        if (
          (this.adapter.isRemoteNetworkAdapter && isLikelyNetworkFailure(err)) ||
          this.isRecoverableAuthOrPermissionError(err)
        ) {
          this.usingOfflineFallback = true;
          if (this.isRecoverableAuthOrPermissionError(err)) {
            this.authRenewalRequired = true;
            this.authRenewalMessage = this.buildAuthRenewalMessage(err);
            this.lastError = null;
          }
          this.emitStatus();
        }
        throw err;
      }
      await this.refreshPendingCount();
      this.resetStateAfterOperationSuccess();
      if (!res) {
        this.lastKnownRemoteStatByFile.delete(safeFile);
        this.emitStatus();
        return null;
      }
      this.recordKnownRemoteStat(safeFile, res.stat);
      this.emitStatus();
      let normalized = this.normalizeReadPayload(safeFile, structuredClone(res.data));
      if (safeFile !== AGENDA_INDEX_FILENAME) {
        const replayed = await this.replayFastOpsIfApplicable(
          safeFile,
          normalized as unknown as AgendaFileDocument
        );
        normalized = replayed.doc as unknown as T;
      }
      const hydrated = await this.hydrateReadPayloadIfAgenda(safeFile, normalized);
      return {
        data: hydrated,
        stat: { ...res.stat },
      };
    });
  }

  // ==========================================================================
  // LECTURE & ÉCRITURE GÉNÉRIQUES AVEC CACHE MIROIR & DÉTECTION DE CONFLITS
  // ==========================================================================

  private normalizeReadPayload<T>(safeFile: string, rawData: T): T {
    const baseObj: unknown = Array.isArray(rawData)
      ? safeFile === AGENDA_INDEX_FILENAME
        ? { agendas: rawData }
        : { elements: rawData }
      : rawData;
    const normalized = normalizeElementSchema(baseObj);
    if (wasLegacySchemaMigrated(normalized) || wasLegacySchemaMigrated(rawData)) {
      this.pendingSchemaResaveFiles.add(safeFile);
    }
    if (normalized && typeof normalized === 'object' && !Array.isArray(normalized)) {
      const rec = normalized as Record<string, unknown>;
      if (safeFile === AGENDA_INDEX_FILENAME) {
        const rawEntries = Array.isArray(rec.agendas) ? rec.agendas : [];
        const cleanEntries: AgendaIndexEntry[] = [];
        for (const item of rawEntries) {
          if (!item || typeof item !== 'object') continue;
          const e = item as Partial<AgendaIndexEntry> & { id?: string };
          const rawId = String(e.agendaId || e.id || e.nom || '').trim();
          if (!rawId) continue;
          const cleanId = normalizeAgendaIdForFile(rawId);
          const cleanNom = String(e.nom || cleanId).trim() || cleanId;
          cleanEntries.push({
            agendaId: cleanId,
            nom: cleanNom,
            file:
              typeof e.file === 'string' && e.file.trim()
                ? e.file.trim()
                : buildAgendaJsonFilename(cleanId),
            revision:
              typeof e.revision === 'number' && Number.isFinite(e.revision) && e.revision >= 1
                ? Math.trunc(e.revision)
                : 1,
            lastModified: typeof e.lastModified === 'string' ? e.lastModified : '',
            elementCount:
              typeof e.elementCount === 'number' && Number.isFinite(e.elementCount)
                ? Math.max(0, Math.trunc(e.elementCount))
                : 0,
          });
        }
        rec.agendas = cleanEntries;
        if (typeof rec.activeAgendaId !== 'string' || !rec.activeAgendaId.trim()) {
          rec.activeAgendaId = cleanEntries[0]?.agendaId || DEFAULT_INITIAL_AGENDA_ID;
        }
      } else {
        const inferredId = extractAgendaIdFromFilename(safeFile);
        if (inferredId && (typeof rec.agendaId !== 'string' || !rec.agendaId.trim())) {
          rec.agendaId = inferredId;
        }
        if (!Array.isArray(rec.elements)) {
          rec.elements = [];
        }
        if (!Array.isArray(rec.personnes)) {
          rec.personnes = [];
        }
      }
    }
    return normalized as T;
  }

  async readJsonWithMirror<T = unknown>(filename: string): Promise<T | null> {
    const safeFile = assertValidJsonFilename(filename);
    return appActivityTracker.trackPromise('read', 'Lecture/Écriture en cours...', async () => {
      const pending = await this.idb.getPendingItem(safeFile);
      if (pending) {
        if (pending.op === 'delete') return null;
        const mirror = await this.idb.getMirrorJson(safeFile);
        const raw = mirror ? (structuredClone(mirror.data) as T) : (structuredClone(pending.data) as T);
        const normalizedPending = this.normalizeReadPayload(safeFile, raw);
        return this.hydrateReadPayloadIfAgenda(safeFile, normalizedPending);
      }

      if (this.adapter.isRemoteNetworkAdapter && !this.isBrowserOnline) {
        this.usingOfflineFallback = true;
        this.emitStatus();
        const cached = await this.idb.getMirrorJson(safeFile);
        if (!cached) return null;
        const normalizedCached = this.normalizeReadPayload(safeFile, structuredClone(cached.data) as T);
        return this.hydrateReadPayloadIfAgenda(safeFile, normalizedCached);
      }

      try {
        const remote = await this.readJsonAdapterLocked<T>(safeFile);
        await this.refreshPendingCount();
        this.resetStateAfterOperationSuccess();
        if (!remote) {
          this.clearFastOpsTimersAndState(safeFile);
          this.lastKnownRemoteStatByFile.delete(safeFile);
          await this.idb.deleteMirrorJson(safeFile);
          await this.idb.deleteMirrorMeta(safeFile);
          this.pendingSchemaResaveFiles.delete(safeFile);
          this.emitStatus();
          return null;
        }
        this.recordKnownRemoteStat(safeFile, remote.stat);
        let normalized = this.normalizeReadPayload(safeFile, structuredClone(remote.data));

        if (safeFile !== AGENDA_INDEX_FILENAME) {
          const replayed = await this.replayFastOpsIfApplicable(
            safeFile,
            normalized as unknown as AgendaFileDocument
          );
          normalized = replayed.doc as unknown as T;

          // Proposition 7 : Migration automatique à l'ouverture des agendas existants vers `medias/[sha256].[ext]`
          // en ignorant strictement tout média déjà présent dans le sous-dossier `medias/`.
          if (
            adapterSupportsExternalMedias(this.adapter) &&
            hasInlineBase64MediasInAgenda(normalized)
          ) {
            const { externalizedDoc, extractedBlobs, inlineCountReplaced } =
              externalizeAgendaDocMedias(normalized);
            if (inlineCountReplaced > 0) {
              try {
                const persistRes = await persistExtractedMediasToAdapter(
                  extractedBlobs,
                  this.idb,
                  this.adapter
                );
                if (persistRes.externalizedSupported) {
                  const migratedDoc = attachPayloadSha256(
                    externalizedDoc as unknown as Record<string, unknown>
                  ) as unknown as T;
                  normalized = migratedDoc;
                  const canPersistMigratedJson =
                    !(this.adapter instanceof FsaStorageAdapter) ||
                    (await this.adapter.isReady().catch(() => false));
                  if (canPersistMigratedJson && !this.activeFastOpsByFile.has(safeFile)) {
                    this.activeLocalWriteCount += 1;
                    this.markLocalWriteTimestamp();
                    try {
                      const migStat = await this.writeJsonAdapterLocked(safeFile, migratedDoc);
                      this.markLocalWriteTimestamp();
                      this.recordKnownRemoteStat(safeFile, migStat);
                    } finally {
                      this.activeLocalWriteCount = Math.max(0, this.activeLocalWriteCount - 1);
                    }
                  }
                }
              } catch {
                // Pont PHP ancien ou dossier temporairement en lecture seule : conserve le document tel quel
              }
            }
          }
        }

        await this.updateMirrorCache(safeFile, normalized, true);
        this.emitStatus();
        return this.hydrateReadPayloadIfAgenda(safeFile, structuredClone(normalized));
      } catch (err) {
        if (
          ((this.adapter.isRemoteNetworkAdapter || this.adapter.mode === 'fsa') &&
            isLikelyNetworkFailure(err)) ||
          this.isFsaAwaitingSessionGesture(err) ||
          this.isRecoverableAuthOrPermissionError(err)
        ) {
          this.usingOfflineFallback = true;
          if (this.isRecoverableAuthOrPermissionError(err)) {
            this.authRenewalRequired = true;
            this.authRenewalMessage = this.buildAuthRenewalMessage(err);
            this.lastError = null;
          } else if (this.isFsaAwaitingSessionGesture(err)) {
            this.lastError = null;
          }
          this.emitStatus();
          const cached = await this.idb.getMirrorJson(safeFile);
          if (!cached) return null;
          const normalizedFallback = this.normalizeReadPayload(
            safeFile,
            structuredClone(cached.data) as T
          );
          return this.hydrateReadPayloadIfAgenda(safeFile, normalizedFallback);
        }
        this.lastError = err instanceof Error ? err.message : String(err);
        this.emitStatus();
        throw err;
      }
    });
  }

  async prepareFsaUserGestureIfActive(options?: { forceManual?: boolean }): Promise<void> {
    const forceManual = Boolean(options?.forceManual);
    if (forceManual) {
      this.setDegradedLocalSession(false);
    } else if (this.degradedLocalSession) {
      return;
    }
    if (
      this.adapter instanceof FsaStorageAdapter &&
      (forceManual || FsaStorageAdapter.isBrowserUserActivationActive())
    ) {
      this.adapter.markManualSyncGestureWindow(12000);
      if (!forceManual && !this.adapter.isSessionAuthorizedReadWrite()) {
        await this.adapter.ensureGestureWriteReady().catch(() => false);
      }
    }
  }

  async writeVersionedJson<T extends { revision: number; lastModified: string }>(
    filename: string,
    payload: Omit<T, 'revision' | 'lastModified'> & { revision?: number; lastModified?: string }
  ): Promise<T> {
    const safeFile = assertValidJsonFilename(filename);
    await this.prepareFsaUserGestureIfActive();
    return this.withDocumentMutationLock(safeFile, () =>
      appActivityTracker.trackPromise('write', 'Lecture/Écriture en cours...', async () => {
        this.activeLocalWriteCount += 1;
        this.markLocalWriteTimestamp();
        try {
          let normalizedPayload = normalizeElementSchema(structuredClone(payload));
          if (
            safeFile !== AGENDA_INDEX_FILENAME &&
            adapterSupportsExternalMedias(this.adapter) &&
            hasInlineBase64MediasInAgenda(normalizedPayload)
          ) {
            const extRes = externalizeAgendaDocMedias(normalizedPayload);
            if (extRes.inlineCountReplaced > 0) {
              normalizedPayload = extRes.externalizedDoc;
              await this.cacheAndStageExtractedMedias(safeFile, extRes.extractedBlobs);
            }
          }

          const existingPending = await this.idb.getPendingItem(safeFile);
          const mirrorMeta = await this.idb.getMirrorMeta(safeFile);
          const mirrorDoc = await this.idb.getMirrorJson(safeFile);

          const expectedBaseRevision = existingPending
            ? existingPending.expectedBaseRevision
            : (mirrorMeta?.baseRevision ?? mirrorDoc?.revision ?? 0);

          const currentLocalRev = Math.max(
            expectedBaseRevision,
            mirrorDoc?.revision ?? 0,
            typeof normalizedPayload.revision === 'number' && Number.isFinite(normalizedPayload.revision)
              ? Math.trunc(normalizedPayload.revision)
              : 0
          );

          const nowIso = new Date().toISOString();
          const nextDoc = attachPayloadSha256({
            ...normalizedPayload,
            revision: currentLocalRev + 1,
            lastModified: nowIso,
            lastUpdatedBy: this.instanceId,
          }) as unknown as T;
          this.pendingSchemaResaveFiles.delete(safeFile);

          // 1. Persistance miroir IndexedDB immédiate (Offline-First, avec références médias allégées)
          await this.updateMirrorCache(safeFile, nextDoc, false);

          // 2. Si hors-ligne sur adaptateur réseau : mise en file d'attente immédiate sans bloquer l'utilisateur
          if (this.adapter.isRemoteNetworkAdapter && !this.isBrowserOnline) {
            await this.enqueuePendingWrite(safeFile, nextDoc, expectedBaseRevision);
            return this.hydrateReadPayloadIfAgenda(safeFile, structuredClone(nextDoc));
          }

          // 3. Tentative d'écriture sur l'adaptateur actif avec vérification de conflit
          try {
            const finalDoc = await this.pushDocumentWithConflictCheck<T>(
              safeFile,
              nextDoc,
              expectedBaseRevision
            );
            this.markLocalWriteTimestamp();
            await this.idb.deletePendingItem(safeFile);
            await this.refreshPendingCount();
            this.resetStateAfterOperationSuccess();
            this.emitStatus();
            return this.hydrateReadPayloadIfAgenda(safeFile, structuredClone(finalDoc));
          } catch (err) {
            if (
              ((this.adapter.isRemoteNetworkAdapter || this.adapter.mode === 'fsa') &&
                isLikelyNetworkFailure(err)) ||
              this.isFsaAwaitingSessionGesture(err) ||
              this.isRecoverableAuthOrPermissionError(err)
            ) {
              if (this.isRecoverableAuthOrPermissionError(err)) {
                this.authRenewalRequired = true;
                this.authRenewalMessage = this.buildAuthRenewalMessage(err);
                this.lastError = null;
              } else if (this.isFsaAwaitingSessionGesture(err)) {
                this.lastError = null;
              }
              await this.enqueuePendingWrite(safeFile, nextDoc, expectedBaseRevision);
              return this.hydrateReadPayloadIfAgenda(safeFile, structuredClone(nextDoc));
            }
            if (err instanceof VersionConflictError) {
              this.hasUnresolvedConflict = true;
            } else {
              this.lastError = err instanceof Error ? err.message : String(err);
            }
            this.emitStatus();
            throw err;
          }
        } finally {
          this.activeLocalWriteCount = Math.max(0, this.activeLocalWriteCount - 1);
        }
      })
    );
  }

  private async enqueuePendingWrite(
    safeFile: string,
    docData: unknown,
    expectedBaseRevision: number
  ): Promise<void> {
    this.usingOfflineFallback = true;
    await this.idb.putPendingItem({
      file: safeFile,
      op: 'write',
      data: structuredClone(docData),
      expectedBaseRevision,
      queuedAt: new Date().toISOString(),
    });
    await this.refreshPendingCount();
    this.emitStatus();
  }

  private mergeIndexDocumentsOnConcurrentWrite(
    localIndex: AgendaIndexDocument,
    remoteIndex: AgendaIndexDocument,
    remoteRev: number
  ): { mergedIndex: AgendaIndexDocument; discoveredRemoteAgendaIds: string[] } {
    const byId = new Map<string, AgendaIndexEntry>();
    const localIds = new Set<string>();
    const discoveredRemoteAgendaIds: string[] = [];

    for (const locEntry of localIndex.agendas || []) {
      const id = normalizeAgendaIdForFile(locEntry.agendaId);
      if (this.recentlyDeletedAgendaIds.has(id)) continue;
      localIds.add(id);
      byId.set(id, { ...locEntry, agendaId: id });
    }

    for (const remEntry of remoteIndex.agendas || []) {
      const id = normalizeAgendaIdForFile(remEntry.agendaId);
      if (this.recentlyDeletedAgendaIds.has(id)) continue;
      const existing = byId.get(id);
      if (!existing) {
        byId.set(id, { ...remEntry, agendaId: id });
        if (!localIds.has(id)) {
          discoveredRemoteAgendaIds.push(id);
        }
      } else {
        const remRev = Number(remEntry.revision) || 0;
        const locRev = Number(existing.revision) || 0;
        if (
          remRev > locRev ||
          (remRev === locRev && (remEntry.lastModified || '') > (existing.lastModified || ''))
        ) {
          byId.set(id, { ...remEntry, agendaId: id });
        }
      }
    }

    const sortedAgendas = Array.from(byId.values()).sort((a, b) =>
      a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })
    );
    const preferredActive = byId.has(localIndex.activeAgendaId)
      ? localIndex.activeAgendaId
      : byId.has(remoteIndex.activeAgendaId)
        ? remoteIndex.activeAgendaId
        : sortedAgendas[0]?.agendaId || DEFAULT_INITIAL_AGENDA_ID;

    const mergedIndex: AgendaIndexDocument = attachPayloadSha256({
      schemaVersion: STORAGE_SCHEMA_VERSION,
      revision: Math.max(Number(localIndex.revision) || 0, remoteRev) + 1,
      lastModified: new Date().toISOString(),
      lastUpdatedBy: this.instanceId,
      activeAgendaId: preferredActive,
      agendas: sortedAgendas,
    });
    return { mergedIndex, discoveredRemoteAgendaIds };
  }

  private emitRemoteReload(file: string, agendaId: string | null, data: unknown): void {
    if (this.remoteReloadListeners.size === 0) return;
    const notify = (resolvedPayload: unknown): void => {
      for (const listener of this.remoteReloadListeners) {
        try {
          listener({
            file,
            agendaId,
            data: structuredClone(resolvedPayload),
          });
        } catch {
          // Ignore erreurs listener
        }
      }
    };
    if (
      file !== AGENDA_INDEX_FILENAME &&
      data &&
      typeof data === 'object' &&
      collectExternalMediaFilenamesFromAgenda(data).length > 0
    ) {
      void this.hydrateReadPayloadIfAgenda(file, structuredClone(data))
        .then((hydrated) => notify(hydrated))
        .catch(() => notify(data));
      return;
    }
    notify(data);
  }

  private async duplicateLocalAgendaAsCopyOnConflict(
    safeFile: string,
    targetAgendaId: string,
    localAgenda: AgendaFileDocument,
    remoteAgenda: AgendaFileDocument
  ): Promise<{ copyAgendaId: string; copyDoc: AgendaFileDocument }> {
    const now = new Date();
    const nowIso = now.toISOString();
    const timeStamp = nowIso.slice(11, 19).replace(/:/g, '');
    const baseCopyPrefix = normalizeAgendaIdForFile(`${targetAgendaId.slice(0, 56)}_copie_${timeStamp}`);
    let copyAgendaId = baseCopyPrefix;
    let suffix = 2;
    while (
      copyAgendaId === targetAgendaId ||
      (await this.statJsonAdapterLocked(buildAgendaJsonFilename(copyAgendaId)).catch(() => null))
    ) {
      copyAgendaId = normalizeAgendaIdForFile(`${baseCopyPrefix.slice(0, 70)}_${suffix++}`);
    }

    const baseNom =
      (localAgenda.nom || localAgenda.parametres?.liste_nom || targetAgendaId).trim() || targetAgendaId;
    const copyNom = suffix > 2 ? `${baseNom} (Copie ${suffix - 1})` : `${baseNom} (Copie)`;
    const copyDoc: AgendaFileDocument = attachPayloadSha256({
      ...structuredClone(localAgenda),
      schemaVersion: STORAGE_SCHEMA_VERSION,
      agendaId: copyAgendaId,
      nom: copyNom,
      revision: 1,
      lastModified: nowIso,
      lastUpdatedBy: this.instanceId,
      deviceId: this.getDeviceId(),
      parametres: {
        ...structuredClone(localAgenda.parametres),
        liste_nom: copyNom,
        liste_fichier: `${copyNom}.zip`,
      },
    });

    const copyFilename = buildAgendaJsonFilename(copyAgendaId);
    const copyStat = await this.writeJsonAdapterLocked(copyFilename, copyDoc);
    this.recordKnownRemoteStat(copyFilename, copyStat);
    await this.updateMirrorCache(copyFilename, copyDoc, true);
    await this.updateMirrorCache(safeFile, remoteAgenda, true);

    const remoteIndexRead = await this.readJsonAdapterLocked<AgendaIndexDocument>(
      AGENDA_INDEX_FILENAME
    ).catch(() => null);
    const existingEntries = Array.isArray(remoteIndexRead?.data?.agendas)
      ? remoteIndexRead!.data.agendas
      : [];
    const byId = new Map<string, AgendaIndexEntry>();
    for (const entry of existingEntries) {
      const cleanEntryId = normalizeAgendaIdForFile(entry.agendaId);
      byId.set(cleanEntryId, { ...entry, agendaId: cleanEntryId });
    }

    const remoteNom =
      (remoteAgenda.nom || remoteAgenda.parametres?.liste_nom || targetAgendaId).trim() || targetAgendaId;
    byId.set(targetAgendaId, {
      agendaId: targetAgendaId,
      nom: remoteNom,
      file: safeFile,
      revision: Math.max(1, Number(remoteAgenda.revision) || 1),
      lastModified: remoteAgenda.lastModified || nowIso,
      elementCount: countActiveElementsForAgenda(remoteAgenda.elements || []),
    });
    byId.set(copyAgendaId, {
      agendaId: copyAgendaId,
      nom: copyNom,
      file: copyFilename,
      revision: 1,
      lastModified: nowIso,
      elementCount: countActiveElementsForAgenda(copyDoc.elements || []),
    });

    const sortedEntries = Array.from(byId.values()).sort((a, b) =>
      a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })
    );
    const updatedIndex: AgendaIndexDocument = attachPayloadSha256({
      schemaVersion: STORAGE_SCHEMA_VERSION,
      revision: (Number(remoteIndexRead?.data?.revision) || 0) + 1,
      lastModified: nowIso,
      lastUpdatedBy: this.instanceId,
      activeAgendaId: copyAgendaId,
      agendas: sortedEntries,
    });
    const idxStat = await this.writeJsonAdapterLocked(AGENDA_INDEX_FILENAME, updatedIndex);
    this.recordKnownRemoteStat(AGENDA_INDEX_FILENAME, idxStat);
    await this.updateMirrorCache(AGENDA_INDEX_FILENAME, updatedIndex, true);

    this.emitRemoteReload(copyFilename, copyAgendaId, copyDoc);
    this.emitRemoteReload(safeFile, targetAgendaId, remoteAgenda);
    this.emitRemoteReload(AGENDA_INDEX_FILENAME, null, updatedIndex);
    return { copyAgendaId, copyDoc };
  }

  private async pushDocumentWithConflictCheck<T extends { revision: number; lastModified: string }>(
    safeFile: string,
    localDoc: T,
    expectedBaseRevision: number
  ): Promise<T> {
    const targetAgendaId = extractAgendaIdFromFilename(safeFile);

    // Proposition 7 : Synchronisation dédupliquée préalable des nouveaux médias vers `medias/[sha256].[ext]`
    if (targetAgendaId && adapterSupportsExternalMedias(this.adapter)) {
      const stagedBlobs = this.pendingExtractedMediasByFile.get(safeFile);
      try {
        if (stagedBlobs && stagedBlobs.size > 0) {
          await persistExtractedMediasToAdapter(stagedBlobs, this.idb, this.adapter);
          this.pendingExtractedMediasByFile.delete(safeFile);
        }
        await ensureReferencedMediasSyncedToAdapter(localDoc, this.idb, this.adapter);
      } catch (mediaErr) {
        if (
          (mediaErr instanceof StorageEngineError &&
            (mediaErr.code === 'PHP_MEDIA_UNSUPPORTED' ||
              mediaErr.code === 'FSA_WRITE_NOT_SUPPORTED')) ||
          isAndroidSafWriteBlockedError(mediaErr)
        ) {
          const hydratedInline = await hydrateAgendaDocMedias(
            structuredClone(localDoc),
            this.idb,
            null
          );
          localDoc = attachPayloadSha256(
            hydratedInline as unknown as Record<string, unknown>
          ) as unknown as T;
          this.pendingExtractedMediasByFile.delete(safeFile);
        } else {
          throw mediaErr;
        }
      }
    }

    const supportsMultiDeviceSync =
      this.adapter.isRemoteNetworkAdapter || this.adapter.mode === 'fsa';
    const mirrorMeta = await this.idb.getMirrorMeta(safeFile);
    let remoteExisting: ReadJsonResult<T> | null = null;
    let skipRemoteBodyFetch = false;
    let diskOpsDoc: AgendaFastOpsDocument | null = null;

    if (supportsMultiDeviceSync) {
      const activeOps = this.activeFastOpsByFile.get(safeFile) ?? null;
      const expectedDiskJsonRevision = activeOps ? activeOps.baseRevision : expectedBaseRevision;
      const shouldProbeOpsSidecar =
        targetAgendaId !== null &&
        typeof this.adapter.readOpsLog === 'function' &&
        (((localDoc as unknown as AgendaFileDocument).elements?.length ?? 0) >=
          this.fastOpsMinElementsThreshold ||
          activeOps !== null);

      if (shouldProbeOpsSidecar && targetAgendaId) {
        const opsFile = buildAgendaOpsFilename(targetAgendaId);
        const diskOpsRaw = await this.readOpsLogAdapterLocked<unknown>(opsFile, true).catch(
          () => null
        );
        if (diskOpsRaw) {
          diskOpsDoc = validateFastOpsDocument(diskOpsRaw, opsFile);
        }
      }

      const externalOpsDetected = Boolean(
        diskOpsDoc &&
          diskOpsDoc.headRevision > expectedBaseRevision &&
          diskOpsDoc.lastUpdatedBy !== this.instanceId
      );

      // Proposition 8 : Accès direct O(1) par `statJson` sans relecture JSON complète si mtime+size sont intacts
      const canUseStatFastPath =
        !externalOpsDetected &&
        expectedBaseRevision > 0 &&
        (this.adapter.isRemoteNetworkAdapter ||
          (this.adapter.mode === 'fsa' && !this.adapter.hasDetectedConflictDuplicates?.()));

      if (canUseStatFastPath) {
        const knownStat = this.lastKnownRemoteStatByFile.get(safeFile);
        const fsaSameMillisecondGuardOk =
          this.adapter.mode !== 'fsa' || Date.now() - (knownStat?.verifiedAtMs ?? 0) >= 2;
        if (
          knownStat &&
          fsaSameMillisecondGuardOk &&
          (knownStat.mtimeMs !== null || knownStat.mtimeIso)
        ) {
          const remoteStat = await this.statJsonAdapterLocked(safeFile);
          if (!remoteStat) {
            skipRemoteBodyFetch = true;
          } else {
            const sameMs =
              remoteStat.mtimeMs !== null && knownStat.mtimeMs !== null
                ? remoteStat.mtimeMs === knownStat.mtimeMs
                : Boolean(remoteStat.mtimeIso) && remoteStat.mtimeIso === knownStat.mtimeIso;
            const sameRev =
              remoteStat.revision === undefined ||
              remoteStat.revision === expectedDiskJsonRevision;
            if (sameMs && remoteStat.size === knownStat.size && sameRev) {
              knownStat.verifiedAtMs = Date.now();
              skipRemoteBodyFetch = true;
            }
          }
        }
      }

      if (!skipRemoteBodyFetch) {
        try {
          remoteExisting = await this.readJsonAdapterLocked<T>(safeFile);
          if (remoteExisting) {
            this.recordKnownRemoteStat(safeFile, remoteExisting.stat);
            if (targetAgendaId && diskOpsDoc) {
              const normalizedBase = this.normalizeReadPayload(
                safeFile,
                structuredClone(remoteExisting.data)
              ) as unknown as AgendaFileDocument;
              const replayedRemote = applyFastOpsLogToAgendaDoc(normalizedBase, diskOpsDoc);
              if (replayedRemote.replayedCount > 0) {
                remoteExisting = {
                  data: replayedRemote.doc as unknown as T,
                  stat: remoteExisting.stat,
                };
              }
            }
          }
        } catch (readErr) {
          if (
            this.adapter.mode === 'fsa' &&
            readErr instanceof StorageEngineError &&
            readErr.code === 'CORRUPT_JSON_FILE' &&
            expectedBaseRevision > 0 &&
            this.lastLocalWriteTimestamp > 0 &&
            Date.now() - this.lastLocalWriteTimestamp < LOCAL_WRITE_FOCUS_COOLDOWN_MS
          ) {
            remoteExisting = null;
          } else {
            throw readErr;
          }
        }
      }

      let waitRetryAttempts = 0;
      while (remoteExisting) {
        const {
          revision: remoteRev,
          lastModified: remoteLastMod,
          lastUpdatedBy: remoteLastUpdatedBy,
        } = extractRevisionAndLastModified(remoteExisting.data);
        const remoteDeviceId =
          remoteExisting.data && typeof remoteExisting.data === 'object'
            ? String((remoteExisting.data as { deviceId?: unknown }).deviceId || '').trim()
            : '';

        const isDifferentInstance = remoteLastUpdatedBy
          ? remoteLastUpdatedBy !== this.instanceId
          : remoteDeviceId
            ? remoteDeviceId !== this.getDeviceId()
            : true;

        const baseSyncedAt = mirrorMeta?.lastSyncedAt || '';
        const modifiedByAnotherInstanceByTimestamp =
          expectedBaseRevision > 0 &&
          remoteRev >= expectedBaseRevision &&
          isDifferentInstance &&
          Boolean(remoteLastMod) &&
          Boolean(baseSyncedAt) &&
          remoteLastMod > baseSyncedAt;

        const modifiedExternallyAgainstBaseDigest =
          expectedBaseRevision > 0 &&
          isDifferentInstance &&
          Boolean(mirrorMeta?.baseData && typeof mirrorMeta.baseData === 'object') &&
          computeCanonicalPayloadSha256(remoteExisting.data) !==
            computeCanonicalPayloadSha256(mirrorMeta!.baseData);

        const hasConcurrentRemoteEdit =
          (remoteRev > expectedBaseRevision ||
            (expectedBaseRevision === 0 && remoteRev >= 1) ||
            modifiedByAnotherInstanceByTimestamp ||
            modifiedExternallyAgainstBaseDigest) &&
          computeCanonicalPayloadSha256(remoteExisting.data) !==
            computeCanonicalPayloadSha256(localDoc);

        if (!hasConcurrentRemoteEdit) {
          break;
        }

        if (this.conflictHandler && isDifferentInstance) {
          const [hydratedLocalCtx, hydratedRemoteCtx] = await Promise.all([
            this.hydrateReadPayloadIfAgenda(safeFile, structuredClone(localDoc)),
            this.hydrateReadPayloadIfAgenda(safeFile, structuredClone(remoteExisting.data)),
          ]);
          const conflictCtx: VersionConflictContext<T> = {
            file: safeFile,
            agendaId: targetAgendaId,
            expectedBaseRevision,
            localRevision: localDoc.revision,
            localLastModified: localDoc.lastModified,
            localLastUpdatedBy: this.instanceId,
            remoteRevision: remoteRev,
            remoteLastModified: remoteLastMod || (remoteExisting.stat.mtimeIso ?? ''),
            ...(remoteLastUpdatedBy || remoteDeviceId
              ? { remoteLastUpdatedBy: remoteLastUpdatedBy || remoteDeviceId }
              : {}),
            localData: hydratedLocalCtx,
            remoteData: hydratedRemoteCtx,
          };

          const choice = await this.conflictHandler(conflictCtx);

          if (choice === 'wait_and_retry' && waitRetryAttempts < 20) {
            waitRetryAttempts++;
            if (this.conflictRetryDelayMs > 0) {
              await new Promise((r) => setTimeout(r, this.conflictRetryDelayMs));
            }
            remoteExisting = await this.readJsonAdapterLocked<T>(safeFile);
            if (remoteExisting) {
              this.recordKnownRemoteStat(safeFile, remoteExisting.stat);
            }
            continue;
          }

          if (choice === 'use_remote') {
            let normalizedRemote = this.normalizeReadPayload(
              safeFile,
              structuredClone(remoteExisting.data)
            );
            if (
              targetAgendaId &&
              adapterSupportsExternalMedias(this.adapter) &&
              hasInlineBase64MediasInAgenda(normalizedRemote)
            ) {
              const extRem = externalizeAgendaDocMedias(normalizedRemote);
              if (extRem.inlineCountReplaced > 0) {
                try {
                  await persistExtractedMediasToAdapter(extRem.extractedBlobs, this.idb, this.adapter);
                  normalizedRemote = attachPayloadSha256(
                    extRem.externalizedDoc as unknown as Record<string, unknown>
                  ) as unknown as T;
                } catch (mediaErr) {
                  if (
                    !(
                      (mediaErr instanceof StorageEngineError &&
                        (mediaErr.code === 'PHP_MEDIA_UNSUPPORTED' ||
                          mediaErr.code === 'FSA_WRITE_NOT_SUPPORTED')) ||
                      isAndroidSafWriteBlockedError(mediaErr)
                    )
                  ) {
                    throw mediaErr;
                  }
                }
              }
            }
            this.clearFastOpsTimersAndState(safeFile);
            await this.updateMirrorCache(safeFile, normalizedRemote, true);
            this.emitRemoteReload(safeFile, conflictCtx.agendaId, normalizedRemote);
            return structuredClone(normalizedRemote);
          }

          if (choice === 'duplicate_as_copy') {
            if (safeFile === AGENDA_INDEX_FILENAME) {
              const remoteIdx = this.normalizeReadPayload(
                safeFile,
                structuredClone(remoteExisting.data)
              ) as unknown as AgendaIndexDocument;
              const localIdx = structuredClone(localDoc) as unknown as AgendaIndexDocument;
              const { mergedIndex } = this.mergeIndexDocumentsOnConcurrentWrite(
                localIdx,
                remoteIdx,
                remoteRev
              );
              const writtenIdxStat = await this.writeJsonAdapterLocked(safeFile, mergedIndex);
              this.recordKnownRemoteStat(safeFile, writtenIdxStat);
              await this.updateMirrorCache(safeFile, mergedIndex, true);
              this.emitRemoteReload(safeFile, null, mergedIndex);
              return structuredClone(mergedIndex) as unknown as T;
            }

            if (targetAgendaId) {
              let remoteAgenda = this.normalizeReadPayload(
                safeFile,
                structuredClone(remoteExisting.data)
              ) as unknown as AgendaFileDocument;
              if (
                adapterSupportsExternalMedias(this.adapter) &&
                hasInlineBase64MediasInAgenda(remoteAgenda)
              ) {
                const extRem = externalizeAgendaDocMedias(remoteAgenda);
                if (extRem.inlineCountReplaced > 0) {
                  try {
                    await persistExtractedMediasToAdapter(extRem.extractedBlobs, this.idb, this.adapter);
                    remoteAgenda = attachPayloadSha256(extRem.externalizedDoc);
                  } catch (mediaErr) {
                    if (
                      !(
                        (mediaErr instanceof StorageEngineError &&
                          (mediaErr.code === 'PHP_MEDIA_UNSUPPORTED' ||
                            mediaErr.code === 'FSA_WRITE_NOT_SUPPORTED')) ||
                        isAndroidSafWriteBlockedError(mediaErr)
                      )
                    ) {
                      throw mediaErr;
                    }
                  }
                }
              }
              const localAgenda = structuredClone(localDoc) as unknown as AgendaFileDocument;
              this.clearFastOpsTimersAndState(safeFile);
              const dupRes = await this.duplicateLocalAgendaAsCopyOnConflict(
                safeFile,
                targetAgendaId,
                localAgenda,
                remoteAgenda
              );
              conflictCtx.duplicatedAgendaId = dupRes.copyAgendaId;
              return structuredClone(remoteAgenda) as unknown as T;
            }
          }

          const bumpedDoc = attachPayloadSha256({
            ...structuredClone(localDoc),
            revision: Math.max(localDoc.revision, remoteRev) + 1,
            lastModified: new Date().toISOString(),
            lastUpdatedBy: this.instanceId,
          }) as T;
          this.clearFastOpsTimersAndState(safeFile);
          const writtenBumpedStat = await this.writeJsonAdapterLocked(safeFile, bumpedDoc);
          if (targetAgendaId) {
            await this.deleteOpsLogAdapterLocked(buildAgendaOpsFilename(targetAgendaId)).catch(
              () => false
            );
          }
          this.recordKnownRemoteStat(safeFile, writtenBumpedStat);
          await this.updateMirrorCache(safeFile, bumpedDoc, true);
          return bumpedDoc;
        }

        // Mode sans modale interactive (consolidation silencieuse 3-voies) :
        if (safeFile === AGENDA_INDEX_FILENAME) {
          const remoteIdx = this.normalizeReadPayload(
            safeFile,
            structuredClone(remoteExisting.data)
          ) as unknown as AgendaIndexDocument;
          const localIdx = structuredClone(localDoc) as unknown as AgendaIndexDocument;
          const { mergedIndex, discoveredRemoteAgendaIds } = this.mergeIndexDocumentsOnConcurrentWrite(
            localIdx,
            remoteIdx,
            remoteRev
          );
          const writtenIdxStat = await this.writeJsonAdapterLocked(safeFile, mergedIndex);
          this.recordKnownRemoteStat(safeFile, writtenIdxStat);
          await this.updateMirrorCache(safeFile, mergedIndex, true);
          if (discoveredRemoteAgendaIds.length > 0) {
            this.emitRemoteReload(safeFile, null, mergedIndex);
          }
          return structuredClone(mergedIndex) as unknown as T;
        }

        if (targetAgendaId) {
          let remoteAgenda = this.normalizeReadPayload(
            safeFile,
            structuredClone(remoteExisting.data)
          ) as unknown as AgendaFileDocument;
          if (
            adapterSupportsExternalMedias(this.adapter) &&
            hasInlineBase64MediasInAgenda(remoteAgenda)
          ) {
            const extRem = externalizeAgendaDocMedias(remoteAgenda);
            if (extRem.inlineCountReplaced > 0) {
              try {
                await persistExtractedMediasToAdapter(extRem.extractedBlobs, this.idb, this.adapter);
                remoteAgenda = attachPayloadSha256(extRem.externalizedDoc);
              } catch {
                // Dossier virtuel refusant `medias/` : conserver les médias Base64 intégrés dans le JSON
              }
            }
          }
          const localAgenda = structuredClone(localDoc) as unknown as AgendaFileDocument;
          const baseAgenda =
            mirrorMeta?.baseData && typeof mirrorMeta.baseData === 'object'
              ? (this.normalizeReadPayload(
                  safeFile,
                  structuredClone(mirrorMeta.baseData)
                ) as unknown as AgendaFileDocument)
              : undefined;

          const mergeRes = mergeAgendaStateForRemoteSync(
            {
              parametres: localAgenda.parametres,
              personnes: localAgenda.personnes || [],
              elements: localAgenda.elements || [],
              refTables: localAgenda.refTables,
              deletedPersonIds: localAgenda.deletedPersonIds,
              deletedElementIds: localAgenda.deletedElementIds,
              updatedAt: localAgenda.lastModified,
            },
            {
              parametres: remoteAgenda.parametres,
              personnes: remoteAgenda.personnes || [],
              elements: remoteAgenda.elements || [],
              refTables: remoteAgenda.refTables,
              deletedPersonIds: remoteAgenda.deletedPersonIds,
              deletedElementIds: remoteAgenda.deletedElementIds,
              updatedAt: remoteAgenda.lastModified,
            },
            true,
            {
              deletedPersonIds: localAgenda.deletedPersonIds,
              deletedElementIds: localAgenda.deletedElementIds,
              ...(baseAgenda
                ? {
                    baseSnapshot: {
                      parametres: baseAgenda.parametres,
                      personnes: baseAgenda.personnes || [],
                      elements: baseAgenda.elements || [],
                      refTables: baseAgenda.refTables,
                      updatedAt: baseAgenda.lastModified,
                    },
                  }
                : {}),
            }
          );

          let effectiveMerged = mergeRes.merged;
          let effectiveNeedsPush = mergeRes.needsRemotePush;

          if (this.granularAgendaConflictInterceptor) {
            try {
              const intercepted = await this.granularAgendaConflictInterceptor({
                agendaId: targetAgendaId,
                localAgenda,
                remoteAgenda,
                baseAgenda,
                mergedSnapshot: effectiveMerged,
              });
              effectiveMerged = intercepted.resolvedSnapshot;
              if (intercepted.changedFromMerged) {
                effectiveNeedsPush = true;
              }
            } catch {
              // Conserve la consolidation automatique 3-voies sans perte en cas d'erreur d'arbitrage
            }
          }

          if (!effectiveNeedsPush) {
            await this.updateMirrorCache(safeFile, remoteAgenda, true);
            this.emitRemoteReload(safeFile, targetAgendaId, remoteAgenda);
            return structuredClone(remoteAgenda) as unknown as T;
          }

          const nowMergedIso = new Date().toISOString();
          const mergedNom =
            (
              effectiveMerged.parametres?.liste_nom ||
              localAgenda.nom ||
              remoteAgenda.nom ||
              targetAgendaId
            ).trim() || targetAgendaId;
          const mergedAgendaDoc: AgendaFileDocument = attachPayloadSha256({
            schemaVersion: STORAGE_SCHEMA_VERSION,
            agendaId: targetAgendaId,
            nom: mergedNom,
            revision: Math.max(Number(localAgenda.revision) || 0, remoteRev) + 1,
            lastModified: nowMergedIso,
            lastUpdatedBy: this.instanceId,
            deviceId: this.getDeviceId(),
            parametres: effectiveMerged.parametres,
            personnes: effectiveMerged.personnes,
            elements: effectiveMerged.elements,
            refTables: effectiveMerged.refTables,
            ...(effectiveMerged.deletedPersonIds?.length
              ? { deletedPersonIds: effectiveMerged.deletedPersonIds }
              : {}),
            ...(effectiveMerged.deletedElementIds?.length
              ? { deletedElementIds: effectiveMerged.deletedElementIds }
              : {}),
          });

          this.clearFastOpsTimersAndState(safeFile);
          const writtenMergedStat = await this.writeJsonAdapterLocked(safeFile, mergedAgendaDoc);
          await this.deleteOpsLogAdapterLocked(buildAgendaOpsFilename(targetAgendaId)).catch(
            () => false
          );
          this.markLocalWriteTimestamp();
          this.recordKnownRemoteStat(safeFile, writtenMergedStat);
          await this.updateMirrorCache(safeFile, mergedAgendaDoc, true);

          try {
            await this.withDocumentMutationLock(AGENDA_INDEX_FILENAME, async () => {
              const existingIdxRes = await this.readJsonAdapterLocked<AgendaIndexDocument>(
                AGENDA_INDEX_FILENAME
              ).catch(() => null);
              if (!existingIdxRes?.data) return;
              const normalizedIdx = this.normalizeReadPayload(
                AGENDA_INDEX_FILENAME,
                structuredClone(existingIdxRes.data)
              );
              const byId = new Map<string, AgendaIndexEntry>();
              for (const entry of normalizedIdx.agendas || []) {
                const cleanEntryId = normalizeAgendaIdForFile(entry.agendaId);
                if (this.recentlyDeletedAgendaIds.has(cleanEntryId)) continue;
                byId.set(cleanEntryId, { ...entry, agendaId: cleanEntryId });
              }
              byId.set(targetAgendaId, {
                agendaId: targetAgendaId,
                nom: mergedNom,
                file: safeFile,
                revision: mergedAgendaDoc.revision,
                lastModified: mergedAgendaDoc.lastModified,
                elementCount: countActiveElementsForAgenda(mergedAgendaDoc.elements || []),
              });
              const sortedAgendas = Array.from(byId.values()).sort((a, b) =>
                a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })
              );
              const reindexedDoc: AgendaIndexDocument = attachPayloadSha256({
                schemaVersion: STORAGE_SCHEMA_VERSION,
                revision: (Number(normalizedIdx.revision) || 0) + 1,
                lastModified: nowMergedIso,
                lastUpdatedBy: this.instanceId,
                activeAgendaId:
                  normalizedIdx.activeAgendaId && byId.has(normalizedIdx.activeAgendaId)
                    ? normalizedIdx.activeAgendaId
                    : targetAgendaId,
                agendas: sortedAgendas,
              });
              const idxStat = await this.writeJsonAdapterLocked(AGENDA_INDEX_FILENAME, reindexedDoc);
              this.markLocalWriteTimestamp();
              this.recordKnownRemoteStat(AGENDA_INDEX_FILENAME, idxStat);
              await this.updateMirrorCache(AGENDA_INDEX_FILENAME, reindexedDoc, true);
              this.emitRemoteReload(AGENDA_INDEX_FILENAME, null, reindexedDoc);
            });
          } catch {
            // La ré-indexation sera rattrapée au prochain cycle si l'index n'est pas encore initialisé
          }

          this.emitRemoteReload(safeFile, targetAgendaId, mergedAgendaDoc);
          return structuredClone(mergedAgendaDoc) as unknown as T;
        }

        const conflictCtx: VersionConflictContext<T> = {
          file: safeFile,
          agendaId: extractAgendaIdFromFilename(safeFile),
          expectedBaseRevision,
          localRevision: localDoc.revision,
          localLastModified: localDoc.lastModified,
          localLastUpdatedBy: this.instanceId,
          remoteRevision: remoteRev,
          remoteLastModified: remoteLastMod || (remoteExisting.stat.mtimeIso ?? ''),
          localData: structuredClone(localDoc),
          remoteData: structuredClone(remoteExisting.data),
        };
        throw new VersionConflictError(conflictCtx);
      }
    }

    // Proposition 9 : Journal d'opérations rapides (`agenda_[id].ops.json`) pour les agendas volumineux
    if (
      targetAgendaId &&
      typeof this.adapter.writeOpsLog === 'function' &&
      expectedBaseRevision > 0 &&
      mirrorMeta?.baseData &&
      typeof mirrorMeta.baseData === 'object'
    ) {
      const localAgenda = localDoc as unknown as AgendaFileDocument;
      if ((localAgenda.elements?.length ?? 0) >= this.fastOpsMinElementsThreshold) {
        const prevSyncedAgenda = this.normalizeReadPayload(
          safeFile,
          structuredClone(mirrorMeta.baseData)
        ) as unknown as AgendaFileDocument;
        const existingOps = this.activeFastOpsByFile.get(safeFile) ?? diskOpsDoc;
        if (
          prevSyncedAgenda.revision === localAgenda.revision - 1 &&
          (existingOps?.ops.length ?? 0) + 1 < FAST_OPS_MAX_ENTRIES_BEFORE_COMPACT
        ) {
          const deltaOp = computeFastAgendaDeltaOp(prevSyncedAgenda, localAgenda);
          if (deltaOp) {
            const diskBaseRevision = existingOps
              ? existingOps.baseRevision
              : prevSyncedAgenda.revision;
            const opsFilename = buildAgendaOpsFilename(targetAgendaId);
            const nextOpsDoc = appendFastOpToDocument({
              existingOpsDoc: existingOps,
              agendaId: targetAgendaId,
              baseFile: safeFile,
              diskBaseRevision,
              opEntry: deltaOp,
            });
            try {
              await this.writeOpsLogAdapterLocked(opsFilename, nextOpsDoc);
              this.markLocalWriteTimestamp();
              this.activeFastOpsByFile.set(safeFile, nextOpsDoc);
              await this.updateMirrorCache(safeFile, localDoc, true);
              this.scheduleIdleFastOpsCompaction(safeFile);
              return localDoc;
            } catch (opsErr) {
              if (
                !(
                  (opsErr instanceof StorageEngineError &&
                    (opsErr.code === 'PHP_OPS_UNSUPPORTED' ||
                      opsErr.code === 'OPS_UNSUPPORTED' ||
                      opsErr.code === 'FSA_WRITE_NOT_SUPPORTED')) ||
                  isAndroidSafWriteBlockedError(opsErr)
                )
              ) {
                throw opsErr;
              }
              // Repli automatique sur l'écriture complète de `agenda_[id].json`
            }
          }
        }
      }
    }

    const hadActiveOps = this.activeFastOpsByFile.has(safeFile) || diskOpsDoc !== null;
    this.clearFastOpsTimersAndState(safeFile);
    const writtenStat = await this.writeJsonAdapterLocked(safeFile, localDoc);
    if (hadActiveOps && targetAgendaId) {
      await this.deleteOpsLogAdapterLocked(buildAgendaOpsFilename(targetAgendaId)).catch(
        () => false
      );
    }
    this.markLocalWriteTimestamp();
    this.recordKnownRemoteStat(safeFile, writtenStat);
    await this.updateMirrorCache(safeFile, localDoc, true);
    return localDoc;
  }

  async deleteJsonWithMirror(filename: string): Promise<boolean> {
    const safeFile = assertValidJsonFilename(filename);
    await this.prepareFsaUserGestureIfActive();
    return this.withDocumentMutationLock(safeFile, () =>
      appActivityTracker.trackPromise('write', 'Lecture/Écriture en cours...', async () => {
        this.activeLocalWriteCount += 1;
        this.markLocalWriteTimestamp();
        try {
          this.clearFastOpsTimersAndState(safeFile);
          this.pendingExtractedMediasByFile.delete(safeFile);
          this.lastKnownRemoteStatByFile.delete(safeFile);
          const mirrorMeta = await this.idb.getMirrorMeta(safeFile);
          await this.idb.deleteMirrorJson(safeFile);
          await this.idb.deleteMirrorMeta(safeFile);

          if (this.adapter.isRemoteNetworkAdapter && !this.isBrowserOnline) {
            this.usingOfflineFallback = true;
            await this.idb.putPendingItem({
              file: safeFile,
              op: 'delete',
              expectedBaseRevision: mirrorMeta?.baseRevision ?? 0,
              queuedAt: new Date().toISOString(),
            });
            await this.refreshPendingCount();
            this.emitStatus();
            return true;
          }

          try {
            const deleted = await this.deleteJsonAdapterLocked(safeFile);
            this.markLocalWriteTimestamp();
            await this.idb.deletePendingItem(safeFile);
            await this.refreshPendingCount();
            this.resetStateAfterOperationSuccess();
            this.emitStatus();
            return deleted;
          } catch (err) {
            if (
              ((this.adapter.isRemoteNetworkAdapter || this.adapter.mode === 'fsa') &&
                isLikelyNetworkFailure(err)) ||
              this.isFsaAwaitingSessionGesture(err) ||
              this.isRecoverableAuthOrPermissionError(err)
            ) {
              this.usingOfflineFallback = true;
              if (this.isRecoverableAuthOrPermissionError(err)) {
                this.authRenewalRequired = true;
                this.authRenewalMessage = this.buildAuthRenewalMessage(err);
                this.lastError = null;
              } else if (this.isFsaAwaitingSessionGesture(err)) {
                this.lastError = null;
              }
              await this.idb.putPendingItem({
                file: safeFile,
                op: 'delete',
                expectedBaseRevision: mirrorMeta?.baseRevision ?? 0,
                queuedAt: new Date().toISOString(),
              });
              await this.refreshPendingCount();
              this.emitStatus();
              return true;
            }
            this.lastError = err instanceof Error ? err.message : String(err);
            this.emitStatus();
            throw err;
          }
        } finally {
          this.activeLocalWriteCount = Math.max(0, this.activeLocalWriteCount - 1);
        }
      })
    );
  }

  async flushPendingSyncQueue(): Promise<{ synced: number; remaining: number }> {
    if (this.isFlushingQueue) {
      return { synced: 0, remaining: this.pendingCount };
    }
    if (!this.adapter.isRemoteNetworkAdapter && this.adapter.mode !== 'fsa') {
      await this.idb.clearPendingQueue();
      await this.refreshPendingCount();
      this.resetStateAfterOperationSuccess();
      this.emitStatus();
      return { synced: 0, remaining: 0 };
    }
    if (this.adapter.isRemoteNetworkAdapter && (!this.isBrowserOnline || this.authRenewalRequired)) {
      return { synced: 0, remaining: this.pendingCount };
    }
    if (this.adapter instanceof FsaStorageAdapter && !(await this.adapter.isReady())) {
      await this.refreshPendingCount();
      if (await this.adapter.needsSessionGesturePermission(true)) {
        this.usingOfflineFallback = true;
        this.lastError = null;
      }
      this.emitStatus();
      return { synced: 0, remaining: this.pendingCount };
    }

    const queue = await this.idb.getAllPendingQueue();
    if (queue.length === 0) {
      if (!this.authRenewalRequired) {
        this.usingOfflineFallback = false;
      }
      this.emitStatus();
      return { synced: 0, remaining: 0 };
    }

    return appActivityTracker.trackPromise('sync', 'Lecture/Écriture en cours...', async () => {
      this.isFlushingQueue = true;
      this.activeLocalWriteCount += 1;
      this.markLocalWriteTimestamp();
      this.emitStatus();

      let synced = 0;
      try {
        const agendaItems = queue.filter((it) => it.file !== AGENDA_INDEX_FILENAME);
        const indexItems = queue.filter((it) => it.file === AGENDA_INDEX_FILENAME);

        const processOneQueueItem = async (item: PendingSyncItem): Promise<void> =>
          this.withDocumentMutationLock(item.file, async () => {
            if (item.op === 'delete') {
              await this.deleteJsonAdapterLocked(item.file);
              this.markLocalWriteTimestamp();
              await this.idb.deletePendingItem(item.file);
              synced++;
              return;
            }
            if (item.op === 'write' && item.data) {
              const doc = item.data as { revision: number; lastModified: string };
              await this.pushDocumentWithConflictCheck(item.file, doc, item.expectedBaseRevision);
              this.markLocalWriteTimestamp();
              await this.idb.deletePendingItem(item.file);
              synced++;
            }
          });

        await Promise.all(agendaItems.map((it) => processOneQueueItem(it)));
        for (const idxItem of indexItems) {
          await processOneQueueItem(idxItem);
        }

        await this.refreshPendingCount();
        this.resetStateAfterOperationSuccess();
        return { synced, remaining: this.pendingCount };
      } catch (err) {
        await this.refreshPendingCount();
        if (
          isLikelyNetworkFailure(err) ||
          this.isFsaAwaitingSessionGesture(err) ||
          this.isRecoverableAuthOrPermissionError(err)
        ) {
          this.usingOfflineFallback = true;
          if (this.isRecoverableAuthOrPermissionError(err)) {
            this.authRenewalRequired = true;
            this.authRenewalMessage = this.buildAuthRenewalMessage(err);
            this.lastError = null;
          } else if (this.isFsaAwaitingSessionGesture(err)) {
            this.lastError = null;
          }
        } else if (err instanceof VersionConflictError) {
          this.hasUnresolvedConflict = true;
        } else {
          this.lastError = err instanceof Error ? err.message : String(err);
        }
        return { synced, remaining: this.pendingCount };
      } finally {
        this.activeLocalWriteCount = Math.max(0, this.activeLocalWriteCount - 1);
        this.isFlushingQueue = false;
        this.emitStatus();
      }
    });
  }

  // ==========================================================================
  // API MÉTIER DE HAUT NIVEAU : INDEX DES AGENDAS, AGENDAS & SAUVEGARDES .ZIP
  // ==========================================================================

  async loadAgendasIndex(): Promise<AgendaIndexDocument | null> {
    const existing = await this.readJsonWithMirror<AgendaIndexDocument>(AGENDA_INDEX_FILENAME);
    if (existing) {
      return existing;
    }
    if (this.adapter instanceof FsaStorageAdapter && (await this.adapter.isReady().catch(() => false))) {
      const discoveredFiles = await this.adapter.listAgendaJsonFiles().catch(() => []);
      if (discoveredFiles.length === 0) {
        const nowIso = new Date().toISOString();
        const emptyIndex: AgendaIndexDocument = attachPayloadSha256({
          schemaVersion: STORAGE_SCHEMA_VERSION,
          revision: 1,
          lastModified: nowIso,
          lastUpdatedBy: this.instanceId,
          activeAgendaId: DEFAULT_INITIAL_AGENDA_ID,
          agendas: [],
        });
        try {
          this.activeLocalWriteCount += 1;
          this.markLocalWriteTimestamp();
          const stat = await this.writeJsonAdapterLocked(AGENDA_INDEX_FILENAME, emptyIndex);
          this.markLocalWriteTimestamp();
          this.recordKnownRemoteStat(AGENDA_INDEX_FILENAME, stat);
          await this.updateMirrorCache(AGENDA_INDEX_FILENAME, emptyIndex, true);
          await this.refreshPendingCount();
          this.resetStateAfterOperationSuccess();
          this.emitStatus();
          return structuredClone(emptyIndex);
        } catch {
          // Dossier en lecture seule : laisser l'appelant gérer la suite
        } finally {
          this.activeLocalWriteCount = Math.max(0, this.activeLocalWriteCount - 1);
        }
      }
    }
    return null;
  }

  async saveAgendasIndex(
    indexInput: Omit<AgendaIndexDocument, 'schemaVersion' | 'revision' | 'lastModified'> & {
      revision?: number;
      lastModified?: string;
    }
  ): Promise<AgendaIndexDocument> {
    return this.writeVersionedJson<AgendaIndexDocument>(AGENDA_INDEX_FILENAME, {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      lastUpdatedBy: this.instanceId,
      ...indexInput,
    });
  }

  async loadAgenda(agendaId: string): Promise<AgendaFileDocument | null> {
    const filename = buildAgendaJsonFilename(agendaId);
    return this.readJsonWithMirror<AgendaFileDocument>(filename);
  }

  async saveAgenda(
    agendaInput: Omit<AgendaFileDocument, 'schemaVersion' | 'revision' | 'lastModified' | 'deviceId'> & {
      revision?: number;
      lastModified?: string;
    }
  ): Promise<AgendaFileDocument> {
    const cleanId = normalizeAgendaIdForFile(agendaInput.agendaId);
    this.recentlyDeletedAgendaIds.delete(cleanId);
    const filename = buildAgendaJsonFilename(cleanId);
    let candidateElements = agendaInput.elements;
    let candidatePersonnes = agendaInput.personnes;
    if (adapterSupportsExternalMedias(this.adapter)) {
      const extRes = externalizeAgendaDocMedias({
        elements: agendaInput.elements,
        personnes: agendaInput.personnes,
      });
      if (extRes.inlineCountReplaced > 0) {
        candidateElements = extRes.externalizedDoc.elements;
        candidatePersonnes = extRes.externalizedDoc.personnes;
        await this.cacheAndStageExtractedMedias(filename, extRes.extractedBlobs);
      }
    }
    const prevMirror = await this.idb.getMirrorJson(filename).catch(() => null);
    const prevBase =
      prevMirror?.data && typeof prevMirror.data === 'object'
        ? (prevMirror.data as Partial<AgendaFileDocument>)
        : null;
    const stampIso = agendaInput.lastModified || new Date().toISOString();
    const stamped = stampAgendaItemsUpdatedAt(
      candidateElements,
      prevBase?.elements,
      candidatePersonnes,
      prevBase?.personnes,
      stampIso
    );
    return this.writeVersionedJson<AgendaFileDocument>(filename, {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      lastUpdatedBy: this.instanceId,
      deviceId: this.getDeviceId(),
      ...agendaInput,
      elements: stamped.elements,
      personnes: stamped.personnes,
      agendaId: cleanId,
    });
  }

  async deleteAgenda(agendaId: string): Promise<boolean> {
    const cleanId = normalizeAgendaIdForFile(agendaId);
    this.recentlyDeletedAgendaIds.add(cleanId);
    const filename = buildAgendaJsonFilename(cleanId);
    return this.deleteJsonWithMirror(filename);
  }

  async saveBackupZip(bytes: Uint8Array, customFilename?: string): Promise<BackupFileMeta> {
    const safeZip = customFilename
      ? assertValidBackupFilename(customFilename)
      : buildTimestampedBackupFilename();
    await this.prepareFsaUserGestureIfActive();
    return appActivityTracker.trackPromise('write', 'Lecture/Écriture en cours...', async () => {
      this.activeLocalWriteCount += 1;
      this.markLocalWriteTimestamp();
      try {
        const res = await this.writeBackupZipAdapterLocked(safeZip, bytes);
        this.markLocalWriteTimestamp();
        await this.refreshPendingCount();
        this.resetStateAfterOperationSuccess();
        this.emitStatus();
        return res;
      } finally {
        this.activeLocalWriteCount = Math.max(0, this.activeLocalWriteCount - 1);
      }
    });
  }

  async loadBackupZip(filename: string): Promise<Uint8Array | null> {
    const safeZip = assertValidBackupFilename(filename);
    return appActivityTracker.trackPromise('read', 'Lecture/Écriture en cours...', async () => {
      const res = await this.readBackupZipAdapterLocked(safeZip);
      await this.refreshPendingCount();
      this.resetStateAfterOperationSuccess();
      this.emitStatus();
      return res;
    });
  }

  async listBackupZips(): Promise<BackupFileMeta[]> {
    return appActivityTracker.trackPromise('read', 'Lecture/Écriture en cours...', async () => {
      const res = await this.adapter.listBackups();
      await this.refreshPendingCount();
      this.resetStateAfterOperationSuccess();
      this.emitStatus();
      return res;
    });
  }

  async deleteBackupZip(filename: string): Promise<boolean> {
    const safeZip = assertValidBackupFilename(filename);
    await this.prepareFsaUserGestureIfActive();
    return appActivityTracker.trackPromise('write', 'Lecture/Écriture en cours...', async () => {
      this.activeLocalWriteCount += 1;
      this.markLocalWriteTimestamp();
      try {
        const deleted = await this.deleteBackupZipAdapterLocked(safeZip);
        this.markLocalWriteTimestamp();
        await this.refreshPendingCount();
        this.resetStateAfterOperationSuccess();
        this.emitStatus();
        return deleted;
      } finally {
        this.activeLocalWriteCount = Math.max(0, this.activeLocalWriteCount - 1);
      }
    });
  }

  // ==========================================================================
  // ÉTAPE 2 : JOURNAL DE SECOURS INSTANTANÉ (WAL) & BROUILLONS DE FORMULAIRES
  // ==========================================================================

  stageWalMutation(input: {
    agendaId: string;
    record: WalAgendaSnapshot;
    deletedPersonIds?: number[];
    deletedElementIds?: number[];
  }): { walSeq: number; persistedIdbPromise: Promise<void> } {
    return this.walJournal.stageMutation(input);
  }

  commitWalMutation(agendaId: string, upToWalSeq?: number): Promise<boolean> {
    return this.walJournal.commitMutation(agendaId, upToWalSeq);
  }

  listUncommittedWalMutations(): Promise<WalJournalEntry[]> {
    return this.walJournal.listUncommittedEntries();
  }

  clearAllWalMutations(): Promise<void> {
    return this.walJournal.clearAll();
  }

  saveFormDraft<TPayload = Record<string, unknown>>(input: {
    agendaId: string;
    formKind: PersistedFormDraftKind;
    baselineSignature: string;
    payload: TPayload;
  }): Promise<void> {
    return this.formDrafts.saveDraft(input);
  }

  loadFormDraft<TPayload = Record<string, unknown>>(
    agendaId: string,
    formKind: PersistedFormDraftKind
  ): Promise<PersistedFormDraftEnvelope<TPayload> | null> {
    return this.formDrafts.loadDraft<TPayload>(agendaId, formKind);
  }

  clearFormDraft(agendaId: string, formKind: PersistedFormDraftKind): Promise<void> {
    return this.formDrafts.clearDraft(agendaId, formKind);
  }

  clearAllFormDrafts(): Promise<void> {
    return this.formDrafts.clearAll();
  }

  // ==========================================================================
  // ÉTAPE 3 : FUSION AUTOMATIQUE & ARCHIVAGE DANS backups/ DES DOUBLONS DE CONFLIT
  // ==========================================================================

  async reconcileSyncConflictDuplicates(): Promise<{
    mergedAgendaIds: string[];
    archivedBackupFiles: string[];
  }> {
    if (
      typeof this.adapter.listConflictDuplicateFiles !== 'function' ||
      typeof this.adapter.readConflictDuplicateFile !== 'function'
    ) {
      return { mergedAgendaIds: [], archivedBackupFiles: [] };
    }
    if (this.adapter.isRemoteNetworkAdapter && !this.isBrowserOnline) {
      return { mergedAgendaIds: [], archivedBackupFiles: [] };
    }
    if (
      this.adapter instanceof FsaStorageAdapter &&
      !(await this.adapter.isReady().catch(() => false))
    ) {
      return { mergedAgendaIds: [], archivedBackupFiles: [] };
    }

    let duplicates: ConflictDuplicateFileDescriptor[] = [];
    try {
      duplicates = await this.adapter.listConflictDuplicateFiles();
    } catch {
      return { mergedAgendaIds: [], archivedBackupFiles: [] };
    }
    if (!Array.isArray(duplicates) || duplicates.length === 0) {
      return { mergedAgendaIds: [], archivedBackupFiles: [] };
    }

    return appActivityTracker.trackPromise('sync', 'Lecture/Écriture en cours...', async () => {
      this.activeLocalWriteCount += 1;
      this.markLocalWriteTimestamp();
      const mergedAgendaIdsSet = new Set<string>();
      const updatedIndexEntriesByAgendaId = new Map<string, AgendaIndexEntry>();
      const archivedBackupFiles: string[] = [];
      const baseMs = Date.now();
      let archiveSeq = 0;

      try {
        for (const dup of duplicates) {
          let rawText: string | null = null;
          try {
            rawText = await this.adapter.readConflictDuplicateFile!(dup.id);
          } catch {
            continue;
          }
          if (rawText === null) {
            continue;
          }

          let parsedRaw: unknown = null;
          let isCorruptConflict = false;
          try {
            const parsedRes = sanitizeAndParseStorageJson(rawText, dup.rawName);
            if (parsedRes.empty) {
              isCorruptConflict = true;
            } else {
              parsedRaw = parsedRes.data;
            }
          } catch {
            isCorruptConflict = true;
          }

          const archiveNow = new Date(baseMs + archiveSeq++);
          const archiveNowIso = archiveNow.toISOString();
          const slug = dup.agendaId || 'index';
          const prefix = isCorruptConflict ? `conflit_corrompu_${slug}` : `conflit_${slug}`;
          const zipName = buildTimestampedBackupFilename(prefix, archiveNow);
          const safeEntryName =
            String(dup.rawName || dup.canonicalFile)
              .replace(/[\\/:\0]+/g, '_')
              .trim() || dup.canonicalFile;

          if (!isCorruptConflict && parsedRaw && typeof parsedRaw === 'object') {
            await this.withDocumentMutationLock(dup.canonicalFile, async () => {
              if (dup.canonicalFile === AGENDA_INDEX_FILENAME) {
                const conflictIdx = this.normalizeReadPayload(
                  AGENDA_INDEX_FILENAME,
                  structuredClone(parsedRaw)
                ) as AgendaIndexDocument;
                const currentIdxRes = await this.readJsonAdapterLocked<AgendaIndexDocument>(
                  AGENDA_INDEX_FILENAME
                ).catch(() => null);
                const currentIdx = currentIdxRes?.data
                  ? this.normalizeReadPayload(
                      AGENDA_INDEX_FILENAME,
                      structuredClone(currentIdxRes.data)
                    )
                  : null;
                const finalIdx: AgendaIndexDocument = currentIdx
                  ? this.mergeIndexDocumentsOnConcurrentWrite(
                      currentIdx,
                      conflictIdx,
                      Number(conflictIdx.revision) || 1
                    ).mergedIndex
                  : attachPayloadSha256({
                      schemaVersion: STORAGE_SCHEMA_VERSION,
                      revision: Math.max(1, Number(conflictIdx.revision) || 1),
                      lastModified: archiveNowIso,
                      lastUpdatedBy: this.instanceId,
                      activeAgendaId:
                        conflictIdx.activeAgendaId ||
                        conflictIdx.agendas?.[0]?.agendaId ||
                        DEFAULT_INITIAL_AGENDA_ID,
                      agendas: conflictIdx.agendas || [],
                    });
                const idxStat = await this.writeJsonAdapterLocked(AGENDA_INDEX_FILENAME, finalIdx);
                this.markLocalWriteTimestamp();
                this.recordKnownRemoteStat(AGENDA_INDEX_FILENAME, idxStat);
                await this.updateMirrorCache(AGENDA_INDEX_FILENAME, finalIdx, true);
                this.emitRemoteReload(AGENDA_INDEX_FILENAME, null, finalIdx);
              } else if (dup.agendaId) {
                const targetId = normalizeAgendaIdForFile(dup.agendaId);
                const conflictAgenda = this.normalizeReadPayload(
                  dup.canonicalFile,
                  structuredClone(parsedRaw)
                ) as AgendaFileDocument;

                const currentRes = await this.readJsonAdapterLocked<AgendaFileDocument>(
                  dup.canonicalFile
                ).catch(() => null);
                const currentAgenda = currentRes?.data
                  ? this.normalizeReadPayload(
                      dup.canonicalFile,
                      structuredClone(currentRes.data)
                    )
                  : null;

                let finalAgendaDoc: AgendaFileDocument;
                if (!currentAgenda) {
                  const adoptedNom =
                    (
                      conflictAgenda.nom ||
                      conflictAgenda.parametres?.liste_nom ||
                      targetId
                    ).trim() || targetId;
                  const stampedAdopted = stampAgendaItemsUpdatedAt(
                    conflictAgenda.elements || [],
                    undefined,
                    conflictAgenda.personnes || [],
                    undefined,
                    conflictAgenda.lastModified || archiveNowIso
                  );
                  finalAgendaDoc = attachPayloadSha256({
                    schemaVersion: STORAGE_SCHEMA_VERSION,
                    agendaId: targetId,
                    nom: adoptedNom,
                    revision: Math.max(1, Number(conflictAgenda.revision) || 1),
                    lastModified: archiveNowIso,
                    lastUpdatedBy: this.instanceId,
                    deviceId: this.getDeviceId(),
                    parametres: conflictAgenda.parametres,
                    personnes: stampedAdopted.personnes,
                    elements: stampedAdopted.elements,
                    refTables: conflictAgenda.refTables,
                    ...(conflictAgenda.deletedPersonIds?.length
                      ? { deletedPersonIds: conflictAgenda.deletedPersonIds }
                      : {}),
                    ...(conflictAgenda.deletedElementIds?.length
                      ? { deletedElementIds: conflictAgenda.deletedElementIds }
                      : {}),
                  });
                } else {
                  const mirrorMeta = await this.idb.getMirrorMeta(dup.canonicalFile);
                  const baseAgenda =
                    mirrorMeta?.baseData && typeof mirrorMeta.baseData === 'object'
                      ? (this.normalizeReadPayload(
                          dup.canonicalFile,
                          structuredClone(mirrorMeta.baseData)
                        ) as AgendaFileDocument)
                      : undefined;

                  const mergeRes = mergeAgendaStateForRemoteSync(
                    {
                      parametres: currentAgenda.parametres,
                      personnes: currentAgenda.personnes || [],
                      elements: currentAgenda.elements || [],
                      refTables: currentAgenda.refTables,
                      deletedPersonIds: currentAgenda.deletedPersonIds,
                      deletedElementIds: currentAgenda.deletedElementIds,
                      updatedAt: currentAgenda.lastModified,
                    },
                    {
                      parametres: conflictAgenda.parametres,
                      personnes: conflictAgenda.personnes || [],
                      elements: conflictAgenda.elements || [],
                      refTables: conflictAgenda.refTables,
                      deletedPersonIds: conflictAgenda.deletedPersonIds,
                      deletedElementIds: conflictAgenda.deletedElementIds,
                      updatedAt: conflictAgenda.lastModified,
                    },
                    true,
                    {
                      deletedPersonIds: currentAgenda.deletedPersonIds,
                      deletedElementIds: currentAgenda.deletedElementIds,
                      ...(baseAgenda
                        ? {
                            baseSnapshot: {
                              parametres: baseAgenda.parametres,
                              personnes: baseAgenda.personnes || [],
                              elements: baseAgenda.elements || [],
                              refTables: baseAgenda.refTables,
                              updatedAt: baseAgenda.lastModified,
                            },
                          }
                        : {}),
                    }
                  );

                  const mergedNom =
                    (
                      mergeRes.merged.parametres?.liste_nom ||
                      currentAgenda.nom ||
                      conflictAgenda.nom ||
                      targetId
                    ).trim() || targetId;
                  const stampedMerged = stampAgendaItemsUpdatedAt(
                    mergeRes.merged.elements || [],
                    currentAgenda.elements || [],
                    mergeRes.merged.personnes || [],
                    currentAgenda.personnes || [],
                    archiveNowIso
                  );
                  finalAgendaDoc = attachPayloadSha256({
                    schemaVersion: STORAGE_SCHEMA_VERSION,
                    agendaId: targetId,
                    nom: mergedNom,
                    revision:
                      Math.max(
                        Number(currentAgenda.revision) || 0,
                        Number(conflictAgenda.revision) || 0
                      ) + 1,
                    lastModified: archiveNowIso,
                    lastUpdatedBy: this.instanceId,
                    deviceId: this.getDeviceId(),
                    parametres: mergeRes.merged.parametres,
                    personnes: stampedMerged.personnes,
                    elements: stampedMerged.elements,
                    refTables: mergeRes.merged.refTables,
                    ...(mergeRes.merged.deletedPersonIds?.length
                      ? { deletedPersonIds: mergeRes.merged.deletedPersonIds }
                      : {}),
                    ...(mergeRes.merged.deletedElementIds?.length
                      ? { deletedElementIds: mergeRes.merged.deletedElementIds }
                      : {}),
                  });
                }

                const writtenStat = await this.writeJsonAdapterLocked(
                  dup.canonicalFile,
                  finalAgendaDoc
                );
                this.markLocalWriteTimestamp();
                this.recordKnownRemoteStat(dup.canonicalFile, writtenStat);
                await this.updateMirrorCache(dup.canonicalFile, finalAgendaDoc, true);
                mergedAgendaIdsSet.add(targetId);
                updatedIndexEntriesByAgendaId.set(targetId, {
                  agendaId: targetId,
                  nom: finalAgendaDoc.nom,
                  file: dup.canonicalFile,
                  revision: finalAgendaDoc.revision,
                  lastModified: finalAgendaDoc.lastModified,
                  elementCount: countActiveElementsForAgenda(finalAgendaDoc.elements || []),
                });
                this.emitRemoteReload(dup.canonicalFile, targetId, finalAgendaDoc);
              }
            });
          }

          // Archivage systématique du fichier doublon dans backups/ AVANT sa suppression à la racine
          const manifestJson = JSON.stringify(
            {
              kind: 'sync_conflict_duplicate_archive',
              archivedAt: archiveNowIso,
              originalFilename: dup.rawName,
              canonicalFile: dup.canonicalFile,
              agendaId: dup.agendaId,
              corruptJson: isCorruptConflict,
            },
            null,
            2
          );
          const zipBytes = buildStoredZipArchive(
            [
              { name: 'manifest.json', data: manifestJson },
              { name: safeEntryName, data: rawText },
            ],
            archiveNow
          );
          try {
            await this.writeBackupZipAdapterLocked(zipName, zipBytes);
          } catch (zipErr) {
            if (
              (zipErr instanceof StorageEngineError &&
                zipErr.code === 'FSA_WRITE_NOT_SUPPORTED') ||
              isAndroidSafWriteBlockedError(zipErr)
            ) {
              const nowMs = archiveNow.getTime();
              await this.idb.putBrowserBackup({
                file: zipName,
                bytes: zipBytes.slice(),
                size: zipBytes.byteLength,
                mtimeMs: nowMs,
                mtimeIso: archiveNowIso,
              });
            } else {
              throw zipErr;
            }
          }
          archivedBackupFiles.push(zipName);

          if (typeof this.adapter.deleteConflictDuplicateFile === 'function') {
            await this.adapter.deleteConflictDuplicateFile(dup.id);
          }
        }

        if (updatedIndexEntriesByAgendaId.size > 0) {
          await this.withDocumentMutationLock(AGENDA_INDEX_FILENAME, async () => {
            const existingIdxRes = await this.readJsonAdapterLocked<AgendaIndexDocument>(
              AGENDA_INDEX_FILENAME
            ).catch(() => null);
            const normalizedIdx = existingIdxRes?.data
              ? this.normalizeReadPayload(
                  AGENDA_INDEX_FILENAME,
                  structuredClone(existingIdxRes.data)
                )
              : null;
            const byId = new Map<string, AgendaIndexEntry>();
            for (const entry of normalizedIdx?.agendas || []) {
              const cleanId = normalizeAgendaIdForFile(entry.agendaId);
              if (this.recentlyDeletedAgendaIds.has(cleanId)) continue;
              byId.set(cleanId, { ...entry, agendaId: cleanId });
            }
            for (const [agId, entry] of updatedIndexEntriesByAgendaId.entries()) {
              byId.set(agId, entry);
            }
            const sortedAgendas = Array.from(byId.values()).sort((a, b) =>
              a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })
            );
            const preferredActive =
              normalizedIdx?.activeAgendaId && byId.has(normalizedIdx.activeAgendaId)
                ? normalizedIdx.activeAgendaId
                : sortedAgendas[0]?.agendaId || DEFAULT_INITIAL_AGENDA_ID;
            const reindexedDoc: AgendaIndexDocument = attachPayloadSha256({
              schemaVersion: STORAGE_SCHEMA_VERSION,
              revision: (Number(normalizedIdx?.revision) || 0) + 1,
              lastModified: new Date().toISOString(),
              lastUpdatedBy: this.instanceId,
              activeAgendaId: preferredActive,
              agendas: sortedAgendas,
            });
            const idxStat = await this.writeJsonAdapterLocked(AGENDA_INDEX_FILENAME, reindexedDoc);
            this.markLocalWriteTimestamp();
            this.recordKnownRemoteStat(AGENDA_INDEX_FILENAME, idxStat);
            await this.updateMirrorCache(AGENDA_INDEX_FILENAME, reindexedDoc, true);
            this.emitRemoteReload(AGENDA_INDEX_FILENAME, null, reindexedDoc);
          });
        }

        await this.refreshPendingCount();
        this.resetStateAfterOperationSuccess();
        this.emitStatus();
        return {
          mergedAgendaIds: Array.from(mergedAgendaIdsSet),
          archivedBackupFiles,
        };
      } finally {
        this.activeLocalWriteCount = Math.max(0, this.activeLocalWriteCount - 1);
      }
    });
  }

  // ==========================================================================
  // ÉTAPE 4 : ACCÈS MÉDIAS DÉDUPLIQUÉS & COMPACTAGE DU JOURNAL `.ops.json`
  // ==========================================================================

  hasPendingFastOps(agendaId?: string): boolean {
    if (agendaId) {
      const safeFile = buildAgendaJsonFilename(agendaId);
      return this.activeFastOpsByFile.has(safeFile);
    }
    return this.activeFastOpsByFile.size > 0;
  }

  async compactPendingFastOps(agendaId?: string): Promise<number> {
    const targetFiles = agendaId
      ? [buildAgendaJsonFilename(agendaId)]
      : Array.from(this.activeFastOpsByFile.keys());
    let compactedCount = 0;

    for (const safeFile of targetFiles) {
      if (!this.activeFastOpsByFile.has(safeFile)) continue;
      await this.withDocumentMutationLock(safeFile, async () => {
        if (!this.activeFastOpsByFile.has(safeFile)) return;
        const targetId = extractAgendaIdFromFilename(safeFile);
        if (!targetId) {
          this.clearFastOpsTimersAndState(safeFile);
          return;
        }
        if (this.adapter.isRemoteNetworkAdapter && !this.isBrowserOnline) {
          return;
        }
        if (
          this.adapter instanceof FsaStorageAdapter &&
          !(await this.adapter.isReady().catch(() => false))
        ) {
          return;
        }
        const mirrorDoc = await this.idb.getMirrorJson(safeFile);
        if (!mirrorDoc?.data || typeof mirrorDoc.data !== 'object') {
          this.clearFastOpsTimersAndState(safeFile);
          return;
        }
        this.activeLocalWriteCount += 1;
        this.markLocalWriteTimestamp();
        try {
          const consolidatedDoc = attachPayloadSha256(
            structuredClone(mirrorDoc.data) as Record<string, unknown>
          );
          const writtenStat = await this.writeJsonAdapterLocked(safeFile, consolidatedDoc);
          this.clearFastOpsTimersAndState(safeFile);
          await this.deleteOpsLogAdapterLocked(buildAgendaOpsFilename(targetId)).catch(() => false);
          this.markLocalWriteTimestamp();
          this.recordKnownRemoteStat(safeFile, writtenStat);
          await this.updateMirrorCache(safeFile, consolidatedDoc, true);
          compactedCount++;
        } finally {
          this.activeLocalWriteCount = Math.max(0, this.activeLocalWriteCount - 1);
        }
      });
    }

    if (compactedCount > 0) {
      this.emitStatus();
    }
    return compactedCount;
  }

  async readMediaBlobBytes(filename: string): Promise<Uint8Array | null> {
    const safeMedia = assertValidMediaFilename(filename);
    const syncHit = this.idb.getCachedMediaBlobSync(safeMedia);
    if (syncHit && syncHit.bytes.byteLength > 0) {
      return syncHit.bytes.slice();
    }
    const idbHit = await this.idb.getMediaBlob(safeMedia);
    if (idbHit && idbHit.bytes.byteLength > 0) {
      return idbHit.bytes.slice();
    }
    if (typeof this.adapter.readMediaFile === 'function') {
      const bytes = await this.withAdapterIoLock(`media:${safeMedia}`, () =>
        this.adapter.readMediaFile!(safeMedia)
      );
      if (bytes && bytes.byteLength > 0) {
        const expectedSha = safeMedia.slice(0, 64).toLowerCase();
        if (sha256Hex(bytes) !== expectedSha) {
          throw new StorageEngineError(
            `Empreinte SHA-256 invalide pour le média « ${safeMedia} ».`,
            'CORRUPT_MEDIA_HASH'
          );
        }
        await this.idb.putMediaBlob({
          filename: safeMedia,
          mimeType: extToSafeMediaMimeType(safeMedia),
          bytes,
        });
        return bytes.slice();
      }
    }
    return null;
  }

  async importMediaBlobFromBackup(filename: string, bytes: Uint8Array): Promise<void> {
    const safeMedia = assertValidMediaFilename(filename);
    const expectedSha = safeMedia.slice(0, 64).toLowerCase();
    const actualSha = sha256Hex(bytes);
    if (actualSha !== expectedSha) {
      throw new StorageEngineError(
        `Empreinte SHA-256 invalide lors de l'import du média « ${safeMedia} ».`,
        'CORRUPT_MEDIA_HASH'
      );
    }
    const mimeType = extToSafeMediaMimeType(safeMedia);
    await this.idb.putMediaBlob({
      filename: safeMedia,
      mimeType,
      bytes,
    });
    if (adapterSupportsExternalMedias(this.adapter)) {
      if (this.adapter.isRemoteNetworkAdapter && !this.isBrowserOnline) {
        return;
      }
      if (
        this.adapter instanceof FsaStorageAdapter &&
        !(await this.adapter.isReady().catch(() => false))
      ) {
        return;
      }
      await this.withAdapterIoLock(`media:${safeMedia}`, async () => {
        try {
          const exists = await this.adapter.hasMediaFile!(safeMedia);
          if (!exists) {
            await this.adapter.writeMediaFile!(safeMedia, bytes, mimeType);
          }
        } catch (mediaErr) {
          if (
            !(
              (mediaErr instanceof StorageEngineError &&
                (mediaErr.code === 'PHP_MEDIA_UNSUPPORTED' ||
                  mediaErr.code === 'FSA_WRITE_NOT_SUPPORTED')) ||
              isAndroidSafWriteBlockedError(mediaErr)
            )
          ) {
            throw mediaErr;
          }
          // Le média est déjà mis en cache dans `this.idb` et sera conservé en Base64 intégré dans l'agenda restauré
        }
      });
    }
  }

  async hydrateAgendaDocumentMedias(doc: AgendaFileDocument): Promise<AgendaFileDocument> {
    return hydrateAgendaDocMedias(doc, this.idb, this.adapter);
  }
}

export function createStorageEngine(options?: StorageEngineOptions): StorageEngine {
  return new StorageEngine(options);
}
