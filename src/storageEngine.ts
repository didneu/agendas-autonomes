/**
 * @file src/storageEngine.ts
 * @description Façade publique légère et 100 % rétrocompatible du moteur de stockage autonome
 * de « Mes Agendas Autonomes » (`STORAGE_SCHEMA_VERSION = '1.7.1.7'`), découpé en 3 pôles
 * fonctionnels strictement acycliques sous `src/storage/` :
 *
 * 1. Pôle 1 — `src/storage/connection/` (Connexion & Autorisations) :
 *    - `storageTypesAndSession.ts`  : Constantes, types des 5 modes, erreurs typées et contrat
 *                                     léger de session validée (`ValidatedStorageSession`).
 *    - `idbAndConnectionHelpers.ts` : Magasin IndexedDB (`MesAgendasStandaloneEngine_v1`),
 *                                     sécurité des URL distantes (`assertSafeRemoteAdapterUrls`),
 *                                     transport HTTP résilient et états d'autorisation / voyants.
 *
 * 2. Pôle 2 — `src/storage/vault/` (Coffre-fort Cryptographique) :
 *    - `credentialVault.ts`         : `CredentialVault` (`PBKDF2-SHA256` + `AES-GCM` 256 bits),
 *                                     auto-verrouillage sur inactivité (`VaultInactivityController`)
 *                                     et export/import de clé portable (`.key.json`).
 *
 * 3. Pôle 3 — `src/storage/ioAndSync/` (Lecture, Écriture Atomique & Synchronisation) :
 *    - `jsonIntegrityAndFilenames.ts`: Confinement des noms de fichiers et contrôle JSON avant/après écriture.
 *    - `localAdapters.ts`           : `FsaStorageAdapter` (`withFileLock` + `finally`) & `BrowserStorageAdapter`.
 *    - `httpAdapters.ts`            : `PhpBridgeStorageAdapter`, `WebDavStorageAdapter` & `parseWebDavMultistatusXml`.
 *    - `cloudRestAdapter.ts`        : `CloudRestStorageAdapter` (Google Drive REST v3 & OneDrive Graph v1.0).
 *    - `storageSyncEngine.ts`       : `StorageEngine` & `createStorageEngine` (miroir hors-ligne, file d'attente,
 *                                     consolidation silencieuse 3-voies et arbitrage de conflits à 4 choix).
 *
 * @invariant CONFORMITÉ PERMANENTE AUX RÉPERTOIRES VIRTUELS GOOGLE DRIVE / ANDROID SAF (`Mes-agendas_autonomes`) :
 * Toute évolution touchant la lecture, l'écriture, la sauvegarde, la restauration, l'import ou l'export DOIT :
 * 1. Maintenir tous les fichiers (`index_agendas.json`, `agenda_[id].json`, `backup_*.zip`) dans le dossier virtuel lié ;
 * 2. Lire tout `File`/`Blob` via `readSafCompatibleBytes` / `readSafCompatibleText` et fusionner les handles persistés `writable_file_v1:*` ;
 * 3. Capturer le geste utilisateur avant tout `await`, ouvrir les flux en repli `mode: 'siloed'`, remplacer les entrées PC sans `FLAG_SUPPORTS_WRITE`
 *    (avec garde `typeof dir.removeEntry === 'function'`) ou basculer sur `showSaveFilePicker({ startIn: root })` ;
 * 4. Intercepter `isAndroidSafWriteBlockedError` sur `medias/` (repli Base64 intégré) et `backups/` (repli racine du dossier virtuel) ;
 * 5. Centraliser toute évolution future de cette solution dans `idbAndConnectionHelpers.ts` + `localAdapters.ts` et mettre à jour `ARCHITECTURE_MAP.md` (§ 4).
 */

// ---- Pôle 1 : Connexion & Autorisations ----
export {
  AGENDA_INDEX_FILENAME, BACKUPS_SUBDIR_NAME, DEFAULT_CLOUD_ROOT_FOLDER,
  DEFAULT_PIN_INACTIVITY_TIMEOUT_MS, LEGACY_CLOUD_ROOT_FOLDER, LOCAL_WRITE_FOCUS_COOLDOWN_MS,
  MEDIAS_SUBDIR_NAME, STORAGE_SCHEMA_VERSION, StorageEngineError,
  VALID_MEDIA_FILENAME_REGEX, VALID_OPS_FILENAME_REGEX, VAULT_KEY_FILENAME,
  VaultInvalidPinError, VersionConflictError, createValidatedStorageSession,
  type AgendaFileDocument, type AgendaIndexDocument, type AgendaIndexEntry,
  type BackupFileMeta, type CloudConnectionConfig, type CloudProviderKind,
  type ConflictDuplicateFileDescriptor, type ConflictResolutionChoice,
  type ExportedVaultFileResult, type FileStatMeta, type FsaAdapterOptions,
  type FsaDirectoryHandle, type FsaFileHandle, type FsaWritableFileStream,
  type ImportedVaultFileResult, type OAuthTokenRefreshHandler, type OneDriveResolvedRootTarget,
  type PendingSyncItem, type PhpConnectionConfig, type PortableVaultKeyDocument,
  type ReadJsonResult, type RemoteReloadListener, type StatusChangeListener,
  type StorageAdapter, type StorageEngineOptions, type StorageMode,
  type StorageSyncStatus, type StorageVaultConfig, type StoredVaultEnvelope,
  type SyncBadgeCode, type SyncBadgeColor, type ValidatedStorageSession,
  type VaultLockListener, type VaultPersistenceMode, type VaultStateSummary,
  type VersionConflictContext, type VersionConflictHandler, type WebDavAuthKind,
  type WebDavConnectionConfig,
} from './storage/connection/storageTypesAndSession.ts';

export {
  StandaloneIdbStore, assertSafeRemoteAdapterUrls, base64ToBytes, bytesToBase64,
  computeStorageSyncStatus, ensureSafDirectoryPermission, generateSessionInstanceId,
  getSafDirectoryWritableOverrideHandle, isAndroidSafWriteBlockedError,
  readSafCompatibleBytes, readSafCompatibleText, requestPersistentBrowserStorage,
  wasPersistentBrowserStorageRequested, writeSafCompatibleCsvFile, writeSafCompatibleDirectoryFile,
} from './storage/connection/idbAndConnectionHelpers.ts';

export {
  AUTONOMOUS_COMPUTE_WORKER_SOURCE, ComputeWorkerPool, WORKER_IDLE_TERMINATE_MS,
  createInMemoryScriptWorkerForTest, defaultComputeWorkerPool, executeWorkerTaskInProcess,
  type ComputeWorkerRequestPayload, type ComputeWorkerResponsePayload, type WorkerLikeInstance,
} from './storage/connection/computeWorkerPool.ts';

export {
  ADAPTIVE_SYNC_BACKOFF_STEPS_MS, ADAPTIVE_SYNC_MAX_IDLE_MS, LOW_BATTERY_LEVEL_THRESHOLD,
  LOW_POWER_INTERVAL_MULTIPLIER, PowerAndSyncGovernor, appPowerGovernor,
  type BatteryStateSnapshot, type PowerGovernorListener, type PowerGovernorSnapshot,
} from './storage/connection/powerGovernor.ts';

export {
  DEFAULT_PERSONAL_GDRIVE_FOLDER, GOOGLE_DRIVE_OAUTH_SCOPE, GoogleDriveSessionManager,
  buildGoogleDriveOAuthUrlParams, consumePendingGoogleDriveOAuthRedirect, createOAuthPkcePair,
  deriveIsolatedProfileIdForAccount, fetchGoogleDriveAccountIdentity, getConfiguredGoogleDriveClientId,
  normalizeGoogleAccountOwnerKey, openGoogleDriveOAuthFlow, relaySilentOAuthIframeCallbackIfPresent,
  resetSilentGoogleDriveRefreshCooldown, revokeGoogleDriveTokenBestEffort, sanitizeStorageProfileId,
  setSilentGoogleDriveRefreshOverrideForTests, trySilentGoogleDriveOAuthRefresh,
  type GoogleDriveAccountIdentity, type GoogleDriveOAuthFlowResult,
  type GoogleDriveProfileSessionMeta, type SilentGoogleDriveRefreshParams,
  type StoredGoogleDriveTokenPayload,
} from './storage/connection/googleDriveAccountSession.ts';

export {
  SCOPES, buildGoogleWorkspacePopupCustomParameters, clearCachedGoogleWorkspaceToken,
  getBuiltInGoogleOAuthClientId, getGoogleWorkspaceAccessToken, initGoogleWorkspaceAuth,
  isBuiltInGoogleWorkspaceAuthAvailable, setGoogleWorkspaceSignInOverrideForTests,
  signInWithGoogleWorkspacePopup, signOutGoogleWorkspace, updateCachedGoogleWorkspaceToken,
  type GoogleWorkspaceSignInOptions, type GoogleWorkspaceSignInResult,
} from './storage/connection/googleWorkspaceAuth.ts';

export {
  ACTIVE_CLOUD_PROVIDER_KEY, DEFAULT_PERSONAL_ONEDRIVE_FOLDER, ONEDRIVE_ACTIVE_PROFILE_KEY,
  ONEDRIVE_AES_KEY_PREFIX, ONEDRIVE_CLIENT_ID_STORAGE_KEY, ONEDRIVE_OAUTH_AUTHORIZE_URL,
  ONEDRIVE_OAUTH_SCOPE, ONEDRIVE_OAUTH_TOKEN_URL, ONEDRIVE_PENDING_OAUTH_STATE_KEY,
  ONEDRIVE_SESSION_META_PREFIX, ONEDRIVE_TOKEN_ENC_PREFIX, OneDriveSessionManager,
  buildOneDriveOAuthUrlParams, consumePendingOneDriveOAuthRedirect, createOneDrivePkcePair,
  createOneDrivePkcePairSync, deriveIsolatedOneDriveProfileIdForAccount,
  exchangeOneDriveAuthCodeForTokens, fetchOneDriveAccountIdentity, getConfiguredOneDriveClientId,
  getLastActiveCloudProvider, normalizeOneDriveAccountOwnerKey, openOneDriveOAuthFlow,
  readSavedOneDriveClientId, refreshOneDriveAccessToken, relayOneDriveOAuthPopupCallbackIfPresent,
  resetSilentOneDriveRefreshCooldown, setLastActiveCloudProvider, setSilentOneDriveRefreshOverrideForTests,
  writeSavedOneDriveClientId, type OneDriveAccountIdentity, type OneDriveOAuthFlowResult,
  type OneDriveProfileSessionMeta, type SilentOneDriveRefreshParams, type StoredOneDriveTokenPayload,
} from './storage/connection/oneDriveAccountSession.ts';

// ---- Pôle 2 : Coffre-fort Cryptographique ----
export {
  CredentialVault, VaultInactivityController, exportPortableVaultKeyFile,
  parsePortableVaultKeyFile, type ParsedPortableVaultKeyOutcome,
} from './storage/vault/credentialVault.ts';

// ---- Pôle 3 : Lecture, Écriture Atomique & Synchronisation ----
export {
  assertValidBackupFilename, assertValidJsonFilename, assertValidMediaFilename, assertValidOpsFilename,
  attachPayloadSha256, buildAgendaJsonFilename, buildAgendaOpsFilename, buildPayloadSha256Stamp,
  buildStoredZipArchive, buildTimestampedBackupFilename, computeCanonicalPayloadSha256,
  extractAgendaIdFromFilename, extractAgendaIdFromOpsFilename, normalizeAgendaIdForFile,
  parseSyncConflictDuplicateFilename, sanitizeAndParseStorageJson, serializeCanonicalPayloadForSha256,
  serializeVerifiedStorageJson, sha256Hex, verifyPayloadSha256IfPresent,
} from './storage/ioAndSync/jsonIntegrityAndFilenames.ts';

export {
  DEFAULT_FAST_OPS_MIN_ELEMENTS, FAST_OPS_IDLE_COMPACT_DELAY_MS,
  FAST_OPS_MAX_CHANGED_ELEMENTS_PER_OP, FAST_OPS_MAX_ENTRIES_BEFORE_COMPACT,
  adapterSupportsExternalMedias, appendFastOpToDocument, applyFastOpsLogToAgendaDoc,
  collectExternalMediaFilenamesFromAgenda, computeFastAgendaDeltaOp,
  ensureReferencedMediasSyncedToAdapter, extToSafeMediaMimeType, extractMediaFilenameFromRef,
  externalizeAgendaDocMedias, hasInlineBase64MediasInAgenda, hydrateAgendaDocMedias,
  isAlreadyCompressedMediaExt, parseInlineMediaDataUrl, persistExtractedMediasToAdapter,
  prepareAgendaAndMediaEntriesForZip, validateFastOpsDocument,
  type AgendaFastOpsDocument, type AgendaFastOpsEntry, type ExtractedMediaBlob,
} from './storage/ioAndSync/mediaAndFastOpsLog.ts';

export { BrowserStorageAdapter, FsaStorageAdapter } from './storage/ioAndSync/localAdapters.ts';
export { PhpBridgeStorageAdapter, WebDavStorageAdapter, parseWebDavMultistatusXml } from './storage/ioAndSync/httpAdapters.ts';
export {
  CloudRestStorageAdapter, ONEDRIVE_LARGE_UPLOAD_THRESHOLD_BYTES,
  ONEDRIVE_UPLOAD_CHUNK_SIZE_BYTES, setCloudTransientRetryDelaysForTests,
} from './storage/ioAndSync/cloudRestAdapter.ts';
export { StorageEngine, createStorageEngine } from './storage/ioAndSync/storageSyncEngine.ts';

export {
  CROSS_TAB_LOCK_PREFIX, FORM_DRAFT_IDB_PREFIX, FORM_DRAFT_LS_PREFIX, FormDraftStore,
  TAB_LEASE_LS_PREFIX, WAL_IDB_KEY_PREFIX, WAL_LS_KEY_PREFIX, WalJournalStore,
  withCrossTabStorageLock, type CrossTabLockOptions, type PersistedFormDraftEnvelope,
  type PersistedFormDraftKind, type WalAgendaSnapshot, type WalJournalEntry,
} from './storage/ioAndSync/tabLockAndWal.ts';
