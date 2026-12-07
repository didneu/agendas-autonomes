/**
 * @file src/storage/connection/storageTypesAndSession.ts
 * @description Pôle 1 (Connexion & Autorisations) — Constantes de schéma et de clés persistantes,
 * contrats de configuration des 5 modes de stockage (`fsa`, `browser`, `php`, `webdav`, `cloud`),
 * descripteur léger de session validée (`ValidatedStorageSession`), interface `StorageAdapter`
 * et classes d'erreurs typées.
 *
 * Invariants de rétrocompatibilité strictement préservés :
 * - `STORAGE_SCHEMA_VERSION = '1.7.1.7'`
 * - Clés `localStorage` / `sessionStorage` : `mes_agendas_v1632_*`, `mes_agendas_v1711_*`
 * - Base `IndexedDB` : `MesAgendasStandaloneEngine_v1`
 */

import {
  type AgendaElement,
  type AgendaReferenceTables,
  type Parametres,
  type Personne,
} from '../../logic.ts';

// ============================================================================
// CONSTANTES & EXPRESSIONS RÉGULIÈRES DE SÉCURITÉ
// ============================================================================

export const STORAGE_SCHEMA_VERSION = '1.7.1.7';
export const AGENDA_INDEX_FILENAME = 'index_agendas.json';
export const BACKUPS_SUBDIR_NAME = 'backups';
export const MEDIAS_SUBDIR_NAME = 'medias';
export const DEFAULT_CLOUD_ROOT_FOLDER = 'MesAgendasAutonomes';
export const LEGACY_CLOUD_ROOT_FOLDER = 'MesAgendas';
export const VAULT_KEY_FILENAME = 'mes_agendas_autonomes_vault.key.json';
export const DEFAULT_PIN_INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
export const LOCAL_WRITE_FOCUS_COOLDOWN_MS = 1500;

export const VALID_JSON_FILENAME_REGEX = /^(?:index_agendas\.json|agenda_[a-zA-Z0-9_-]{1,80}\.json)$/;
export const VALID_OPS_FILENAME_REGEX = /^agenda_[a-zA-Z0-9_-]{1,80}\.ops\.json$/;
export const VALID_MEDIA_FILENAME_REGEX =
  /^[0-9a-f]{64}\.(?:png|jpe?g|webp|gif|bmp|avif|mp4|webm|ogg|mov|m4v|mp3|wav|m4a|aac)$/i;
export const VALID_BACKUP_FILENAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,139}\.zip$/i;
export const SAFE_AGENDA_ID_REGEX = /^[a-zA-Z0-9_-]{1,80}$/;

export const LS_VAULT_KEY = 'mes_agendas_v1632_encrypted_vault';
export const LS_DEVICE_FALLBACK_SECRET_KEY = 'mes_agendas_v1632_quick_seed';
export const LS_DEVICE_ID_KEY = 'mes_agendas_v1632_device_id';
export const SS_SESSION_VAULT_KEY = 'mes_agendas_v1711_session_vault';

export const IDB_NAME = 'MesAgendasStandaloneEngine_v1';
export const IDB_VERSION = 1;
export const STORE_MIRROR_JSON = 'mirror_json';
export const STORE_MIRROR_META = 'mirror_meta';
export const STORE_BROWSER_JSON = 'browser_json';
export const STORE_BROWSER_BACKUPS = 'browser_backups';
export const STORE_PENDING_QUEUE = 'pending_sync_queue';
export const STORE_CRYPTO_KEYS = 'crypto_keys';
export const STORE_FSA_HANDLES = 'fsa_handles';

// En mode `quick`, le secret local généré aléatoirement possède déjà 256 bits d'entropie pure :
// 10 000 itérations sont quasi instantanées (< 5 ms sur smartphone) tout en restant 100 % compatibles
// avec la lecture des coffres existants (`envelope.iterations`). En mode `pin`, 100 000 itérations offrent
// une sécurité PBKDF2-SHA256 robuste sans bloquer le CPU mobile pendant plusieurs secondes.
export const PBKDF2_ITERATIONS_QUICK = 10_000;
export const PBKDF2_ITERATIONS_PIN = 100_000;
export const NETWORK_TIMEOUT_MS = 25_000;

// ============================================================================
// TYPES PUBLICS : MODES, COFFRE-FORT, DOCUMENTS JSON, STATUTS & CONFLITS
// ============================================================================

export type StorageMode = 'fsa' | 'browser' | 'php' | 'webdav' | 'cloud';

export type VaultPersistenceMode =
  | 'none'   // Ne pas mémoriser (session RAM uniquement)
  | 'quick'  // Mémoriser avec ouverture rapide (chiffré via clé locale Web Crypto)
  | 'pin';   // Mémoriser avec chiffrement haute sécurité (Code PIN maître PBKDF2 + AES-GCM)

export type CloudProviderKind = 'gdrive' | 'onedrive';
export type WebDavAuthKind = 'basic' | 'bearer';

export interface PhpConnectionConfig {
  bridgeUrl: string;
  bearerToken: string;
}

export interface WebDavConnectionConfig {
  baseUrl: string;
  authType: WebDavAuthKind;
  username?: string;
  password?: string;
  bearerToken?: string;
}

export type OneDriveResolvedRootTarget =
  | { kind: 'meRootPath'; folderName: string }
  | {
      kind: 'driveItem';
      driveId: string;
      itemId: string;
      folderName: string;
      isShared: boolean;
    };

export interface CloudConnectionConfig {
  provider: CloudProviderKind;
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: number;
  rootFolderName?: string; // Par défaut : "MesAgendasAutonomes" (avec détection rétrocompatible de "MesAgendas")
  rootFolderPath?: string; // Alias UI acceptant ex: "/MesAgendasAutonomes/" ou "Mes-agendas_autonomes"
  clientId?: string;
  googleClientId?: string;
  googleSheetsClientId?: string;
  oneDriveClientId?: string;
  profileId?: string;
  accountEmail?: string;
  accountDisplayName?: string;
  googleUserId?: string;
  oneDriveUserId?: string;
  cachedRootFolderId?: string;
  cachedOneDriveRootTarget?: OneDriveResolvedRootTarget;
}

export interface StorageVaultConfig {
  mode: StorageMode;
  php?: PhpConnectionConfig;
  webdav?: WebDavConnectionConfig;
  cloud?: CloudConnectionConfig;
  googleSheetsClientId?: string;
  updatedAt?: string;
}

export interface StoredVaultEnvelope {
  version: 1;
  persistenceMode: 'quick' | 'pin';
  modeHint: StorageMode;
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  savedAt: string;
}

export interface VaultStateSummary {
  hasStoredVault: boolean;
  persistenceMode: VaultPersistenceMode;
  modeHint: StorageMode | null;
  locked: boolean;
  savedAt: string | null;
}

export interface PortableVaultKeyDocument {
  app: 'Mes Agendas Autonomes';
  schemaVersion: string;
  keyFormatVersion: 1;
  exportedAt: string;
  persistenceMode: 'quick' | 'pin';
  modeHint: StorageMode;
  salt?: string;
  iv?: string;
  ciphertext?: string;
  iterations?: number;
  encryptedEnvelope?: StoredVaultEnvelope;
  encodedConfigBase64?: string;
}

export interface ExportedVaultFileResult {
  filename: string;
  jsonContent: string;
  persistenceMode: 'quick' | 'pin';
  modeHint: StorageMode;
  document: PortableVaultKeyDocument;
}

export interface ImportedVaultFileResult {
  persistenceMode: 'quick' | 'pin';
  requiresPin: boolean;
  modeHint: StorageMode;
  activatedConfig: StorageVaultConfig | null;
}

export interface AgendaIndexEntry {
  agendaId: string;
  nom: string;
  file: string;
  revision: number;
  lastModified: string;
  elementCount?: number;
}

export interface AgendaIndexDocument {
  schemaVersion: string;
  revision: number;
  lastModified: string;
  lastUpdatedBy?: string;
  activeAgendaId: string;
  agendas: AgendaIndexEntry[];
  payloadSha256?: string;
  payloadSha256For?: string;
}

export interface AgendaFileDocument {
  schemaVersion: string;
  agendaId: string;
  nom: string;
  revision: number;
  lastModified: string;
  lastUpdatedBy?: string;
  deviceId?: string;
  parametres: Parametres;
  personnes: Personne[];
  elements: AgendaElement[];
  refTables?: AgendaReferenceTables;
  deletedPersonIds?: number[];
  deletedElementIds?: number[];
  payloadSha256?: string;
  payloadSha256For?: string;
}

export interface FileStatMeta {
  file: string;
  exists: boolean;
  size: number;
  mtimeMs: number | null;
  mtimeIso: string | null;
  revision?: number;
  lastModified?: string;
  lastUpdatedBy?: string;
}

export interface BackupFileMeta {
  file: string;
  size: number;
  mtimeMs: number;
  mtimeIso: string;
}

export interface ReadJsonResult<T = unknown> {
  data: T;
  stat: FileStatMeta;
}

export type SyncBadgeColor = 'green' | 'orange' | 'red';

export type SyncBadgeCode =
  | 'synced'
  | 'local_ready'
  | 'syncing'
  | 'offline_mirror'
  | 'offline_pending'
  | 'conflict_pending'
  | 'auth_or_config_error';

export interface StorageSyncStatus {
  mode: StorageMode;
  online: boolean;
  usingOfflineFallback: boolean;
  syncing: boolean;
  pendingCount: number;
  hasPendingWrites?: boolean;
  fsaDirectoryAuthorized?: boolean;
  badgeColor: SyncBadgeColor;
  badgeCode: SyncBadgeCode;
  badgeLabel: string;
  lastSyncedAt: string | null;
  lastError: string | null;
  authRenewalRequired?: boolean;
  authRenewalMessage?: string | null;
  activeProfileId?: string;
  connectedAccountEmail?: string | null;
  connectedAccountName?: string | null;
  targetFolderName?: string | null;
}

export interface PendingSyncItem {
  file: string;
  op: 'write' | 'delete';
  data?: unknown;
  expectedBaseRevision: number;
  queuedAt: string;
}

export type ConflictResolutionChoice =
  | 'wait_and_retry'    // « Attendre un peu et réessayer »
  | 'use_remote'        // « Charger la version de l'autre appareil »
  | 'overwrite_remote'  // « Écraser avec ma version locale »
  | 'duplicate_as_copy'; // « Fusionner / Dupliquer en copie »

export interface VersionConflictContext<T = unknown> {
  file: string;
  agendaId: string | null;
  expectedBaseRevision: number;
  localRevision: number;
  localLastModified: string;
  localLastUpdatedBy?: string;
  remoteRevision: number;
  remoteLastModified: string;
  remoteLastUpdatedBy?: string;
  localData: T;
  remoteData: T;
  duplicatedAgendaId?: string;
}

export type VersionConflictHandler = (
  conflict: VersionConflictContext<unknown>
) => Promise<ConflictResolutionChoice> | ConflictResolutionChoice;

export type OAuthTokenRefreshHandler = (
  currentConfig: CloudConnectionConfig
) => Promise<{ accessToken: string; refreshToken?: string; tokenExpiresAt?: number } | null>;

// ============================================================================
// INTERFACES LOCALES FILE SYSTEM ACCESS API (SANS DÉPENDANCE EXTERNE)
// ============================================================================

export interface FsaWritableFileStream {
  write(data: BufferSource | Blob | string): Promise<void>;
  close(): Promise<void>;
  abort?(reason?: unknown): Promise<void>;
}

export interface FsaCreateWritableOptions {
  keepExistingData?: boolean;
  mode?: 'exclusive' | 'siloed';
}

export interface FsaFileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(options?: FsaCreateWritableOptions): Promise<FsaWritableFileStream>;
  move?(newName: string): Promise<void>;
  queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

export interface FsaDirectoryHandle {
  readonly kind: 'directory';
  readonly name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FsaFileHandle>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FsaDirectoryHandle>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  entries(): AsyncIterableIterator<[string, FsaFileHandle | FsaDirectoryHandle]>;
  queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

export interface WindowWithDirectoryPicker {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?:
      | 'desktop'
      | 'documents'
      | 'downloads'
      | 'music'
      | 'pictures'
      | 'videos'
      | FsaDirectoryHandle
      | FsaFileHandle;
  }) => Promise<FsaDirectoryHandle>;
  showSaveFilePicker?: (options?: {
    id?: string;
    suggestedName?: string;
    startIn?:
      | 'desktop'
      | 'documents'
      | 'downloads'
      | 'music'
      | 'pictures'
      | 'videos'
      | FsaDirectoryHandle
      | FsaFileHandle;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<FsaFileHandle>;
}

// ============================================================================
// INTERFACE COMMUNE STORAGE ADAPTER & CONTRAT DE SESSION VALIDÉE (PÔLE 1 -> 3)
// ============================================================================

export interface ConflictDuplicateFileDescriptor {
  id: string;
  rawName: string;
  canonicalFile: string;
  agendaId: string | null;
  mtimeMs?: number | null;
}

export interface StorageAdapter {
  readonly mode: StorageMode;
  readonly isRemoteNetworkAdapter: boolean;
  isReady(): Promise<boolean>;
  readJson<T = unknown>(filename: string): Promise<ReadJsonResult<T> | null>;
  writeJson(filename: string, data: unknown): Promise<FileStatMeta>;
  deleteJson(filename: string): Promise<boolean>;
  statJson(filename: string): Promise<FileStatMeta | null>;
  writeBackupZip(filename: string, bytes: Uint8Array): Promise<BackupFileMeta>;
  readBackupZip(filename: string): Promise<Uint8Array | null>;
  listBackups(): Promise<BackupFileMeta[]>;
  deleteBackup(filename: string): Promise<boolean>;
  listAgendaJsonFiles?(): Promise<string[]>;
  peekRemoteFileChanges?(): Promise<Map<string, FileStatMeta> | null>;
  hasDetectedConflictDuplicates?(): boolean;
  listConflictDuplicateFiles?(): Promise<ConflictDuplicateFileDescriptor[]>;
  readConflictDuplicateFile?(id: string): Promise<string | null>;
  deleteConflictDuplicateFile?(id: string): Promise<boolean>;
  hasMediaFile?(filename: string): Promise<boolean>;
  writeMediaFile?(
    filename: string,
    bytes: Uint8Array,
    mimeType?: string
  ): Promise<{ file: string; size: number; skippedExisting?: boolean }>;
  readMediaFile?(filename: string): Promise<Uint8Array | null>;
  listMediaFiles?(): Promise<string[]>;
  readOpsLog?<T = unknown>(
    opsFilename: string,
    options?: { probeDisk?: boolean }
  ): Promise<T | null>;
  writeOpsLog?(opsFilename: string, data: unknown): Promise<FileStatMeta>;
  deleteOpsLog?(opsFilename: string): Promise<boolean>;
}

export interface FsaAdapterOptions {
  readRetryCount?: number;
  readRetryDelayMs?: number;
  writeRetryCount?: number;
  writeRetryDelayMs?: number;
}

/**
 * Descripteur léger de session validée émis par le Pôle 1 (Connexion & Autorisations)
 * et consommé par le Pôle 3 (Lecture, Écriture Atomique & Synchronisation) sans couplage circulaire.
 */
export interface ValidatedStorageSession {
  readonly sessionId: string;
  readonly mode: StorageMode;
  readonly isRemoteNetworkAdapter: boolean;
  readonly adapter: StorageAdapter;
  readonly validatedAt: string;
  readonly fsaDirectoryAuthorized: boolean;
}

export function createValidatedStorageSession(params: {
  sessionId: string;
  adapter: StorageAdapter;
  fsaDirectoryAuthorized: boolean;
  validatedAt?: string;
}): ValidatedStorageSession {
  return {
    sessionId: params.sessionId,
    mode: params.adapter.mode,
    isRemoteNetworkAdapter: params.adapter.isRemoteNetworkAdapter,
    adapter: params.adapter,
    validatedAt: params.validatedAt ?? new Date().toISOString(),
    fsaDirectoryAuthorized: params.fsaDirectoryAuthorized,
  };
}

// ============================================================================
// ÉCOUTEURS & OPTIONS DU MOTEUR DE STOCKAGE + ENTRÉES INDEXEDDB INTERNES
// ============================================================================

export type StatusChangeListener = (status: StorageSyncStatus) => void;
export type RemoteReloadListener = (payload: {
  file: string;
  agendaId: string | null;
  data: unknown;
}) => void;
export type VaultLockListener = (payload: {
  reason: 'manual' | 'inactivity';
  lockedAt: string;
}) => void;

export interface StorageEngineOptions {
  onStatusChange?: StatusChangeListener;
  onVersionConflict?: VersionConflictHandler;
  onRemoteReload?: RemoteReloadListener;
  onRefreshOAuthToken?: OAuthTokenRefreshHandler;
  onVaultLocked?: VaultLockListener;
  inactivityTimeoutMs?: number;
  defaultMode?: StorageMode;
  fsaReadRetryCount?: number;
  fsaReadRetryDelayMs?: number;
  fsaWriteRetryCount?: number;
  fsaWriteRetryDelayMs?: number;
  conflictRetryDelayMs?: number;
  fastOpsMinElementsThreshold?: number;
  fastOpsIdleCompactDelayMs?: number;
}

export interface StoredMirrorEntry {
  file: string;
  data: unknown;
  size: number;
  mtimeMs: number;
  mtimeIso: string;
  revision: number;
  lastModified: string;
}

export interface StoredMirrorMeta {
  file: string;
  baseRevision: number;
  lastSyncedAt: string;
  baseData?: unknown;
}

export interface StoredBackupBlob {
  file: string;
  bytes: Uint8Array;
  size: number;
  mtimeMs: number;
  mtimeIso: string;
}

// ============================================================================
// ERREURS TYPÉES DU MOTEUR DE STOCKAGE
// ============================================================================

export class StorageEngineError extends Error {
  readonly code: string;
  readonly isNetworkError: boolean;
  readonly statusCode?: number;

  constructor(
    message: string,
    code: string,
    options?: { isNetworkError?: boolean; statusCode?: number }
  ) {
    super(message);
    this.name = 'StorageEngineError';
    this.code = code;
    this.isNetworkError = Boolean(options?.isNetworkError);
    this.statusCode = options?.statusCode;
  }
}

export class VaultInvalidPinError extends StorageEngineError {
  constructor(message = 'Code PIN maître incorrect ou coffre-fort endommagé.') {
    super(message, 'VAULT_INVALID_PIN');
    this.name = 'VaultInvalidPinError';
  }
}

export class VersionConflictError extends StorageEngineError {
  readonly conflict: VersionConflictContext;

  constructor(conflict: VersionConflictContext) {
    super(
      `Conflit de version détecté sur ${conflict.file} (locale: v${conflict.localRevision}, distante: v${conflict.remoteRevision}).`,
      'VERSION_CONFLICT',
      { statusCode: 409 }
    );
    this.name = 'VersionConflictError';
    this.conflict = conflict;
  }
}
