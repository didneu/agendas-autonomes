/**
 * @file src/storage/connection/idbAndConnectionHelpers.ts
 * @description Pôle 1 (Connexion & Autorisations) — Utilitaires binaires/Base64/UTF-8,
 * persistance navigateur durable (`requestPersistentBrowserStorage`), validation stricte
 * des URL distantes (`assertSafeRemoteAdapterUrls`), transport HTTP résilient (`fetchWithNetworkGuard`),
 * classification des autorisations/permissions (`FSA`, `OAuth2`, `Bearer`, `WebDAV`),
 * résolution d'état des voyants connexion/synchronisation (`computeStorageSyncStatus`),
 * et magasin IndexedDB partagé (`StandaloneIdbStore` — `MesAgendasStandaloneEngine_v1`).
 */

import {
  IDB_NAME,
  IDB_VERSION,
  LS_DEVICE_ID_KEY,
  NETWORK_TIMEOUT_MS,
  STORE_BROWSER_BACKUPS,
  STORE_BROWSER_JSON,
  STORE_CRYPTO_KEYS,
  STORE_FSA_HANDLES,
  STORE_MIRROR_JSON,
  STORE_MIRROR_META,
  STORE_PENDING_QUEUE,
  StorageEngineError,
  type BackupFileMeta,
  type FsaDirectoryHandle,
  type FsaFileHandle,
  type PendingSyncItem,
  type StorageMode,
  type StorageSyncStatus,
  type StorageVaultConfig,
  type StoredBackupBlob,
  type StoredMirrorEntry,
  type StoredMirrorMeta,
} from './storageTypesAndSession.ts';

// ============================================================================
// ENCODAGE BINAIRE / BASE64 / BASIC AUTH & ENVIRONNEMENT NAVIGATEUR
// ============================================================================

export function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const stripped = String(base64 ?? '')
    .trim()
    .replace(/^data:[^;]+;base64,/, '')
    .replace(/[\r\n\s]+/g, '');

  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    const buf = Buffer.from(stripped, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
  }
  const binStr = atob(stripped);
  const out = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    out[i] = binStr.charCodeAt(i);
  }
  return out;
}

export function encodeUtf8BasicAuth(username: string, password: string): string {
  const encodedBytes = new TextEncoder().encode(`${username}:${password}`);
  return `Basic ${bytesToBase64(encodedBytes)}`;
}

export function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Mode navigation privée restrictif ou contexte serveur
  }
  return null;
}

export function getSafeSessionStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'sessionStorage' in globalThis && globalThis.sessionStorage) {
      return globalThis.sessionStorage;
    }
  } catch {
    // Mode navigation privée restrictif ou contexte serveur
  }
  return null;
}

let persistentStorageRequested = false;

/**
 * Demande dès l'initialisation la persistance durable du stockage navigateur (`navigator.storage.persist()`)
 * afin d'empêcher Chrome/Safari mobile de purger IndexedDB / localStorage ou de révoquer les autorisations.
 */
export async function requestPersistentBrowserStorage(): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      persistentStorageRequested = true;
      return Boolean(await navigator.storage.persist());
    }
  } catch {
    // Navigateur restrictif ou environnement de test Node.js
  }
  return false;
}

export function wasPersistentBrowserStorageRequested(): boolean {
  return persistentStorageRequested;
}

export function getOrCreateDeviceId(memoryFallback: Map<string, string>): string {
  const ls = getSafeLocalStorage();
  const existing = ls?.getItem(LS_DEVICE_ID_KEY) || memoryFallback.get(LS_DEVICE_ID_KEY);
  if (existing && existing.length >= 8) {
    return existing;
  }
  const randomBytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(randomBytes);
  const hex = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const generated = `dev_${hex}`;
  if (ls) {
    try {
      ls.setItem(LS_DEVICE_ID_KEY, generated);
    } catch {
      memoryFallback.set(LS_DEVICE_ID_KEY, generated);
    }
  } else {
    memoryFallback.set(LS_DEVICE_ID_KEY, generated);
  }
  return generated;
}

export function generateSessionInstanceId(): string {
  const randomBytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(randomBytes);
  const hex = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `inst_${Date.now().toString(36)}_${hex}`;
}

// ============================================================================
// SÉCURITÉ DES URL DISTANTES, RÉSEAU & CLASSIFICATION DES AUTORISATIONS
// ============================================================================

/**
 * Vérifie strictement les URL distantes configurées ou importées (`php.bridgeUrl`, `webdav.baseUrl`) :
 * - refuse les schémas dangereux (`javascript:`, `vbscript:`, `data:`, `file:`, `blob:`) et `//` ;
 * - refuse les caractères de contrôle et les identifiants intégrés dans l'URL (`user:pass@host`) ;
 * - n'autorise que `http://`, `https://` ou un chemin relatif sûr lorsque `allowRelative` est vrai.
 */
export function assertSafeRemoteAdapterUrls(config: StorageVaultConfig): void {
  const checkEndpoint = (rawUrl: unknown, label: string, allowRelative: boolean) => {
    const val = String(rawUrl ?? '').trim();
    if (!val || val.length > 2048 || /[\x00-\x1f\x7f]/.test(val)) {
      throw new StorageEngineError(
        `URL ${label} absente ou invalide.`,
        'VAULT_INVALID_REMOTE_URL'
      );
    }
    if (/^(?:javascript|vbscript|data|file|blob):/i.test(val) || val.startsWith('//')) {
      throw new StorageEngineError(
        `Schéma d'URL ${label} interdit par sécurité.`,
        'VAULT_UNSAFE_URL_SCHEME'
      );
    }
    if (/^https?:\/\//i.test(val)) {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(val);
      } catch {
        throw new StorageEngineError(
          `URL ${label} absente ou invalide.`,
          'VAULT_INVALID_REMOTE_URL'
        );
      }
      if (parsedUrl.username || parsedUrl.password) {
        throw new StorageEngineError(
          `L'URL ${label} ne doit pas contenir d'identifiants intégrés ; utilisez les champs d'authentification dédiés.`,
          'VAULT_CREDENTIALS_IN_URL'
        );
      }
      return;
    }
    if (
      allowRelative &&
      (val.startsWith('./') ||
        (val.startsWith('/') && !val.startsWith('//')) ||
        /^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]*)*$/.test(val))
    ) {
      return;
    }
    throw new StorageEngineError(
      `URL ${label} invalide (seuls http:// et https:// sont autorisés).`,
      'VAULT_UNSAFE_URL_SCHEME'
    );
  };

  if (config.mode === 'php' && config.php) {
    checkEndpoint(config.php.bridgeUrl, 'de passerelle PHP', true);
  }
  if (config.mode === 'webdav' && config.webdav) {
    checkEndpoint(config.webdav.baseUrl, 'WebDAV', false);
  }
}

export function isAndroidSafWriteBlockedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = String((err as { name?: unknown }).name ?? '');
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
  if (
    name === 'NoModificationAllowedError' ||
    name === 'InvalidModificationError' ||
    name === 'NotAllowedError' ||
    name === 'SecurityError'
  ) {
    return true;
  }
  return (
    msg.includes('read-only') ||
    msg.includes('readonly') ||
    msg.includes('cannot write') ||
    msg.includes('modification is not allowed') ||
    msg.includes('permission denied')
  );
}

/**
 * Lit de façon fiable les octets d'un `Blob` ou `File`, y compris lorsqu'il provient
 * d'un fournisseur virtuel Android SAF (`content://` pipe stream) où `blob.arrayBuffer()`
 * peut échouer alors que `FileReader.readAsArrayBuffer` aboutit.
 */
export async function readSafCompatibleBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    try {
      const buf = await blob.arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      // Repli FileReader ci-dessous
    }
  }
  if (typeof FileReader !== 'undefined') {
    return await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = reader.result;
        if (res instanceof ArrayBuffer) {
          resolve(new Uint8Array(res));
        } else {
          resolve(new Uint8Array(0));
        }
      };
      reader.onerror = () =>
        reject(reader.error ?? new Error('Lecture binaire FileReader échouée sur le flux virtuel.'));
      reader.readAsArrayBuffer(blob);
    });
  }
  throw new Error('Impossible de lire le flux binaire du fichier sélectionné.');
}

/**
 * Lit de façon fiable le texte UTF-8 d'un `Blob` ou `File`, avec repli `readSafCompatibleBytes`
 * et `FileReader.readAsText` pour les flux virtuels Android SAF.
 */
export async function readSafCompatibleText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    try {
      return await blob.text();
    } catch {
      // Repli sur lecture binaire / FileReader ci-dessous
    }
  }
  try {
    const bytes = await readSafCompatibleBytes(blob);
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    if (typeof FileReader !== 'undefined') {
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () =>
          reject(reader.error ?? new Error('Lecture texte FileReader échouée sur le flux virtuel.'));
        reader.readAsText(blob, 'utf-8');
      });
    }
  }
  throw new Error('Impossible de lire le contenu texte du fichier sélectionné.');
}

const safDirectoryWritableOverrides = new Map<string, FileSystemFileHandle>();

export function getSafDirectoryWritableOverrideHandle(
  dirHandle: FileSystemDirectoryHandle,
  filename: string
): FileSystemFileHandle | undefined {
  return safDirectoryWritableOverrides.get(`${dirHandle.name || 'default'}::${filename}`);
}

export async function ensureSafDirectoryPermission(
  dirHandle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite'
): Promise<void> {
  const h = dirHandle as unknown as {
    queryPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<string>;
    requestPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<string>;
  };
  if (typeof h.queryPermission !== 'function') return;
  try {
    const perm = await h.queryPermission({ mode });
    if (perm === 'granted') return;
    if (perm === 'prompt' && typeof h.requestPermission === 'function') {
      await h.requestPermission({ mode }).catch(() => {});
    }
  } catch {
    // Fournisseur SAF n'implémentant pas queryPermission
  }
}

async function openSafCompatibleWritableStream(
  fh: FileSystemFileHandle
): Promise<FileSystemWritableFileStream> {
  const extFh = fh as unknown as {
    createWritable: (opts?: {
      keepExistingData?: boolean;
      mode?: 'exclusive' | 'siloed';
    }) => Promise<FileSystemWritableFileStream>;
  };
  try {
    return await extFh.createWritable({ keepExistingData: false });
  } catch (err1) {
    try {
      return await extFh.createWritable({ keepExistingData: false, mode: 'siloed' });
    } catch {
      try {
        return await extFh.createWritable();
      } catch {
        throw err1;
      }
    }
  }
}

async function writeChunkToSafFileHandle(
  fh: FileSystemFileHandle,
  content: string | Uint8Array
): Promise<void> {
  const writable = await openSafCompatibleWritableStream(fh);
  let writeFailed = false;
  try {
    await writable.write(content as FileSystemWriteChunkType);
  } catch (err) {
    writeFailed = true;
    await (writable as { abort?: () => Promise<void> }).abort?.().catch(() => {});
    throw err;
  } finally {
    if (!writeFailed) {
      await writable.close();
    } else {
      await writable.close().catch(() => {});
    }
  }
}

/**
 * Écrit un fichier tableur/CSV/binaire dans un répertoire local ou virtuel Android SAF / Google Drive
 * avec repli `mode: 'siloed'`, remplacement d'entrée synchronisée sans `FLAG_SUPPORTS_WRITE` et `showSaveFilePicker`.
 */
export async function writeSafCompatibleDirectoryFile(
  dirHandle: FileSystemDirectoryHandle,
  filename: string,
  content: string | Uint8Array
): Promise<void> {
  const overrideKey = `${dirHandle.name || 'default'}::${filename}`;
  const cachedOverride = safDirectoryWritableOverrides.get(overrideKey);
  if (cachedOverride) {
    try {
      await writeChunkToSafFileHandle(cachedOverride, content);
      return;
    } catch {
      safDirectoryWritableOverrides.delete(overrideKey);
    }
  }

  let existingEntry = false;
  try {
    await dirHandle.getFileHandle(filename, { create: false });
    existingEntry = true;
  } catch {
    existingEntry = false;
  }

  try {
    const fh = await dirHandle.getFileHandle(filename, { create: true });
    await writeChunkToSafFileHandle(fh, content);
    return;
  } catch (err) {
    if (!isAndroidSafWriteBlockedError(err)) {
      throw err;
    }

    if (existingEntry && typeof dirHandle.removeEntry === 'function') {
      try {
        await dirHandle.removeEntry(filename);
        const freshFh = await dirHandle.getFileHandle(filename, { create: true });
        await writeChunkToSafFileHandle(freshFh, content);
        return;
      } catch {
        // Repli showSaveFilePicker ci-dessous
      }
    }

    const savePicker =
      typeof window !== 'undefined'
        ? (
            window as unknown as {
              showSaveFilePicker?: (opts?: Record<string, unknown>) => Promise<FileSystemFileHandle>;
            }
          ).showSaveFilePicker
        : undefined;
    if (typeof savePicker === 'function') {
      const lowerFn = filename.toLowerCase();
      const acceptMap: Record<string, string[]> = lowerFn.endsWith('.xlsx')
        ? { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] }
        : lowerFn.endsWith('.xls')
          ? { 'application/vnd.ms-excel': ['.xls'] }
          : lowerFn.endsWith('.zip')
            ? { 'application/zip': ['.zip'] }
            : { 'text/csv': ['.csv'] };
      const pickedHandle = await savePicker({
        id: 'mes_agendas_csv_dir',
        suggestedName: filename,
        startIn: dirHandle,
        types: [
          {
            description: 'Archive / Tableur Mes Agendas Autonomes',
            accept: acceptMap,
          },
        ],
      });
      await writeChunkToSafFileHandle(pickedHandle, content);
      safDirectoryWritableOverrides.set(overrideKey, pickedHandle);
      return;
    }
    throw err;
  }
}

/**
 * Écrit un fichier `.csv` encodé en UTF-8 avec marqueur BOM (`\uFEFF` / `EF BB BF`) dans un répertoire
 * local W3C FSA ou virtuel Google Drive / Android SAF, avec repli automatique à la racine du répertoire
 * virtuel si la création/écriture dans un sous-dossier est bloquée par `isAndroidSafWriteBlockedError`.
 */
export async function writeSafCompatibleCsvFile(
  dirHandle: FileSystemDirectoryHandle | FsaDirectoryHandle,
  filename: string,
  csvContent: string | Uint8Array,
  options?: { preferredSubdir?: string }
): Promise<{ savedInRootFallback: boolean }> {
  let normalizedPayload: string | Uint8Array;
  if (typeof csvContent === 'string') {
    const clean = csvContent.startsWith('\uFEFF') ? csvContent : `\uFEFF${csvContent}`;
    normalizedPayload = clean;
  } else {
    const hasBom =
      csvContent.byteLength >= 3 &&
      csvContent[0] === 0xef &&
      csvContent[1] === 0xbb &&
      csvContent[2] === 0xbf;
    if (hasBom) {
      normalizedPayload = csvContent;
    } else {
      const prefixed = new Uint8Array(csvContent.byteLength + 3);
      prefixed[0] = 0xef;
      prefixed[1] = 0xbb;
      prefixed[2] = 0xbf;
      prefixed.set(csvContent, 3);
      normalizedPayload = prefixed;
    }
  }

  const subdirName = options?.preferredSubdir?.trim();
  if (subdirName) {
    try {
      const subDir = await dirHandle.getDirectoryHandle(subdirName, { create: true });
      await writeSafCompatibleDirectoryFile(
        subDir as unknown as FileSystemDirectoryHandle,
        filename,
        normalizedPayload
      );
      return { savedInRootFallback: false };
    } catch (err) {
      if (!isAndroidSafWriteBlockedError(err)) {
        throw err;
      }
      await writeSafCompatibleDirectoryFile(
        dirHandle as unknown as FileSystemDirectoryHandle,
        filename,
        normalizedPayload
      );
      return { savedInRootFallback: true };
    }
  }

  await writeSafCompatibleDirectoryFile(
    dirHandle as unknown as FileSystemDirectoryHandle,
    filename,
    normalizedPayload
  );
  return { savedInRootFallback: false };
}

export function isTransientFsaLockError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if (isAndroidSafWriteBlockedError(err)) return false;
  const name = String((err as { name?: unknown }).name ?? '');
  if (name === 'NotFoundError' || name === 'TypeMismatchError') return false;
  if (
    name === 'InvalidStateError' ||
    name === 'AbortError' ||
    name === 'NotReadableError' ||
    name === 'UnknownError'
  ) {
    return true;
  }
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
  return (
    msg.includes('lock') ||
    msg.includes('busy') ||
    msg.includes('in use') ||
    msg.includes('sharing violation') ||
    msg.includes('used by another process') ||
    msg.includes('temporar')
  );
}

export function isLikelyNetworkFailure(err: unknown): boolean {
  if (err instanceof StorageEngineError) {
    return err.isNetworkError;
  }
  if (err instanceof TypeError) {
    return true;
  }
  if (err && typeof err === 'object') {
    const name = String((err as { name?: unknown }).name ?? '');
    const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
    if (name === 'AbortError' || name === 'TimeoutError') return true;
    if (
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('network request failed') ||
      msg.includes('load failed') ||
      msg.includes('offline')
    ) {
      return true;
    }
  }
  return false;
}

const TRANSIENT_HTTP_RETRY_DELAYS_MS = [80, 180] as const;

export async function fetchWithNetworkGuard(
  input: string,
  init: RequestInit = {},
  timeoutMs = NETWORK_TIMEOUT_MS,
  maxRetries = 2,
  options?: { skipRateLimitRetry?: boolean }
): Promise<Response> {
  const canRetryOnline = (): boolean =>
    (typeof navigator === 'undefined' || navigator.onLine !== false) && !init.signal?.aborted;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(input, {
        cache: 'no-store',
        ...init,
        signal: init.signal ?? controller.signal,
      });

      const isGatewayTransient =
        response.status === 408 ||
        response.status === 502 ||
        response.status === 503 ||
        response.status === 504;
      const isRateLimited = response.status === 429 && !options?.skipRateLimitRetry;

      if ((isGatewayTransient || isRateLimited) && attempt < maxRetries && canRetryOnline()) {
        const delayMs = TRANSIENT_HTTP_RETRY_DELAYS_MS[attempt] ?? 180;
        await response.text().catch(() => {});
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }

      if (isGatewayTransient) {
        throw new StorageEngineError(
          `Serveur distant temporairement indisponible (HTTP ${response.status}).`,
          'REMOTE_GATEWAY_UNAVAILABLE',
          { isNetworkError: true, statusCode: response.status }
        );
      }
      return response;
    } catch (err) {
      if (err instanceof StorageEngineError && !err.isNetworkError) {
        throw err;
      }
      if (attempt < maxRetries && canRetryOnline() && isLikelyNetworkFailure(err)) {
        const delayMs = TRANSIENT_HTTP_RETRY_DELAYS_MS[attempt] ?? 180;
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      if (err instanceof StorageEngineError) {
        throw err;
      }
      const reason = err instanceof Error ? err.message : String(err);
      throw new StorageEngineError(
        `Connexion réseau interrompue (${reason}).`,
        'NETWORK_UNREACHABLE',
        { isNetworkError: true }
      );
    } finally {
      clearTimeout(timer);
    }
  }

  throw new StorageEngineError(
    'Connexion réseau interrompue.',
    'NETWORK_UNREACHABLE',
    { isNetworkError: true }
  );
}

export function isFsaAwaitingSessionGestureError(mode: StorageMode, err: unknown): boolean {
  return (
    mode === 'fsa' &&
    err instanceof StorageEngineError &&
    (err.code === 'FSA_PERMISSION_PROMPT_REQUIRED' || err.code === 'FSA_NO_DIRECTORY_SELECTED')
  );
}

export function isRecoverableAuthOrPermissionError(
  mode: StorageMode,
  isRemoteNetworkAdapter: boolean,
  err: unknown
): boolean {
  if (!isRemoteNetworkAdapter && mode !== 'fsa') {
    return false;
  }
  if (err instanceof StorageEngineError) {
    if (err.statusCode === 401 || err.statusCode === 403) {
      return true;
    }
    return [
      'CLOUD_AUTH_EXPIRED',
      'CLOUD_TOKEN_MISSING',
      'WEBDAV_AUTH_REJECTED',
      'PHP_AUTH_REJECTED',
      'FSA_PERMISSION_DENIED',
    ].includes(err.code);
  }
  return false;
}

export function buildAuthRenewalMessage(
  mode: StorageMode,
  err: unknown,
  cloudProvider?: 'gdrive' | 'onedrive'
): string {
  if (mode === 'fsa') {
    return 'Autorisation du dossier local expirée ou révoquée — cliquez sur « 🔑 Rétablir l\'autorisation ».';
  }
  if (mode === 'cloud') {
    const errText = err instanceof Error && err.message ? err.message : '';
    const isOneDrive = cloudProvider === 'onedrive' || /onedrive|microsoft/i.test(errText);
    const providerLabel = isOneDrive ? 'Microsoft OneDrive' : 'Google Drive';
    if (errText) {
      return `Session ${providerLabel} expirée ou révoquée (${errText}) — cliquez sur « 🔑 Reconnecter ${providerLabel} ».`;
    }
    return `Session ${providerLabel} expirée ou révoquée — cliquez sur « 🔑 Reconnecter ${providerLabel} » pour relancer l'authentification.`;
  }
  if (err instanceof Error && err.message) {
    return `Autorisation expirée (${err.message}) — cliquez sur « 🔑 Rétablir l'autorisation ».`;
  }
  return 'Jeton d\'accès ou autorisation expiré — cliquez sur « 🔑 Rétablir l\'autorisation » pour reconnecter.';
}

/**
 * Calcule l'état consolidé de connexion (renouvellement d'autorisation / permission FSA)
 * et de synchronisation (conflit, file hors-ligne, lecture/écriture, synchronisé).
 */
export function computeStorageSyncStatus(params: {
  mode: StorageMode;
  isRemote: boolean;
  isBrowserOnline: boolean;
  usingOfflineFallback: boolean;
  isFlushingQueue: boolean;
  pendingCount: number;
  fsaDirectoryAuthorized: boolean;
  hasUnresolvedConflict: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  authRenewalRequired: boolean;
  authRenewalMessage: string | null;
  activeProfileId?: string;
  connectedAccountEmail?: string | null;
  connectedAccountName?: string | null;
  targetFolderName?: string | null;
}): StorageSyncStatus {
  const {
    mode,
    isRemote,
    isBrowserOnline,
    usingOfflineFallback,
    isFlushingQueue,
    pendingCount,
    fsaDirectoryAuthorized,
    hasUnresolvedConflict,
    lastSyncedAt,
    lastError,
    authRenewalRequired,
    authRenewalMessage,
    activeProfileId,
    connectedAccountEmail = null,
    connectedAccountName = null,
    targetFolderName = null,
  } = params;
  const hasPendingWrites = pendingCount > 0;
  const accountFields = {
    ...(activeProfileId ? { activeProfileId } : {}),
    connectedAccountEmail,
    connectedAccountName,
    targetFolderName,
  };

  if (hasUnresolvedConflict) {
    return {
      mode,
      online: isBrowserOnline,
      usingOfflineFallback,
      syncing: isFlushingQueue,
      pendingCount,
      hasPendingWrites,
      fsaDirectoryAuthorized,
      badgeColor: 'red',
      badgeCode: 'conflict_pending',
      badgeLabel: 'Conflit de version détecté — Action requise',
      lastSyncedAt,
      lastError,
      authRenewalRequired,
      authRenewalMessage,
      ...accountFields,
    };
  }

  if (lastError && !usingOfflineFallback && !authRenewalRequired) {
    return {
      mode,
      online: isBrowserOnline,
      usingOfflineFallback: false,
      syncing: isFlushingQueue,
      pendingCount,
      hasPendingWrites,
      fsaDirectoryAuthorized,
      badgeColor: 'red',
      badgeCode: 'auth_or_config_error',
      badgeLabel: lastError,
      lastSyncedAt,
      lastError,
      authRenewalRequired: false,
      authRenewalMessage: null,
      ...accountFields,
    };
  }

  if (
    (isRemote || mode === 'fsa') &&
    !(mode === 'fsa' && fsaDirectoryAuthorized && !authRenewalRequired && pendingCount === 0) &&
    (authRenewalRequired ||
      pendingCount > 0 ||
      (isRemote && !isBrowserOnline) ||
      usingOfflineFallback)
  ) {
    const label = authRenewalRequired
      ? authRenewalMessage ||
        (mode === 'cloud'
          ? 'Jeton Google Drive expiré — Cache local actif (cliquez sur « Reconnecter Google Drive »)'
          : 'Autorisation expirée — Cache local actif (cliquez sur « Rétablir l\'autorisation »)')
      : mode === 'fsa'
        ? pendingCount > 0
          ? 'Dossier local — Modifications en attente (premier clic pour synchroniser)'
          : 'Dossier local lié — Cache miroir actif (premier clic pour synchroniser)'
        : pendingCount > 0
          ? 'Hors ligne — Modifications en attente'
          : 'Hors ligne — Lecture depuis le cache local';
    return {
      mode,
      online: isBrowserOnline,
      usingOfflineFallback: true,
      syncing: isFlushingQueue,
      pendingCount,
      hasPendingWrites,
      fsaDirectoryAuthorized,
      badgeColor: 'orange',
      badgeCode: pendingCount > 0 ? 'offline_pending' : 'offline_mirror',
      badgeLabel: label,
      lastSyncedAt,
      lastError: null,
      authRenewalRequired,
      authRenewalMessage,
      ...accountFields,
    };
  }

  if (isFlushingQueue) {
    return {
      mode,
      online: isBrowserOnline,
      usingOfflineFallback: false,
      syncing: true,
      pendingCount,
      hasPendingWrites,
      fsaDirectoryAuthorized,
      badgeColor: 'orange',
      badgeCode: 'syncing',
      badgeLabel: 'Lecture/Écriture en cours...',
      lastSyncedAt,
      lastError: null,
      authRenewalRequired: false,
      authRenewalMessage: null,
      ...accountFields,
    };
  }

  const isSynchronizedTarget = isRemote || (mode === 'fsa' && fsaDirectoryAuthorized);
  return {
    mode,
    online: isBrowserOnline,
    usingOfflineFallback: false,
    syncing: false,
    pendingCount: 0,
    hasPendingWrites: false,
    fsaDirectoryAuthorized,
    badgeColor: 'green',
    badgeCode: isSynchronizedTarget ? 'synced' : 'local_ready',
    badgeLabel: isSynchronizedTarget ? 'Synchronisé' : 'Stockage local actif',
    lastSyncedAt,
    lastError: null,
    authRenewalRequired: false,
    authRenewalMessage: null,
    ...accountFields,
  };
}

// ============================================================================
// COUCHE PERSISTANTE INDEXEDDB (AVEC REPLI MÉMOIRE POUR TESTS / SSR)
// ============================================================================

export interface StoredMediaBlobEntry {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
  dataUrl: string;
  savedAtMs: number;
}

const IDB_MEDIA_BLOB_KEY_PREFIX = 'media_blob:v1:';

export class StandaloneIdbStore {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private idbOpenFailedPermanently = false;
  private readonly abortedWriteStores = new Set<string>();
  private readonly memMirrorJson = new Map<string, StoredMirrorEntry>();
  private readonly memMirrorMeta = new Map<string, StoredMirrorMeta>();
  private readonly memBrowserJson = new Map<string, StoredMirrorEntry>();
  private readonly memBrowserBackups = new Map<string, StoredBackupBlob>();
  private readonly memPendingQueue = new Map<string, PendingSyncItem>();
  private readonly memCryptoKeys = new Map<string, CryptoKey>();
  private readonly memKeyVal = new Map<string, string>();
  private readonly memMediaBlobs = new Map<string, StoredMediaBlobEntry>();
  private readonly memFsaHandles = new Map<string, FsaDirectoryHandle>();
  private readonly memFsaFileHandles = new Map<string, FsaFileHandle>();
  private activeProfileNamespace = 'default';

  getProfileNamespace(): string {
    return this.activeProfileNamespace;
  }

  setProfileNamespace(profileId?: string | null): string {
    const cleaned = String(profileId ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '_')
      .slice(0, 64);
    this.activeProfileNamespace = cleaned || 'default';
    return this.activeProfileNamespace;
  }

  private toNamespacedFileKey(file: string): string {
    if (this.activeProfileNamespace === 'default') return file;
    return `p:${this.activeProfileNamespace}::${file}`;
  }

  private fromNamespacedFileKey(storedKey: string): string | null {
    if (this.activeProfileNamespace === 'default') {
      return storedKey.startsWith('p:') ? null : storedKey;
    }
    const prefix = `p:${this.activeProfileNamespace}::`;
    return storedKey.startsWith(prefix) ? storedKey.slice(prefix.length) : null;
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (this.idbOpenFailedPermanently) return Promise.resolve(null);
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') {
      this.idbOpenFailedPermanently = true;
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      let settled = false;
      const finish = (db: IDBDatabase | null): void => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        if (!db) {
          this.dbPromise = null;
          this.idbOpenFailedPermanently = true;
        }
        resolve(db);
      };
      const safetyTimer = setTimeout(() => {
        finish(null);
      }, 500);

      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_MIRROR_JSON)) {
            db.createObjectStore(STORE_MIRROR_JSON, { keyPath: 'file' });
          }
          if (!db.objectStoreNames.contains(STORE_MIRROR_META)) {
            db.createObjectStore(STORE_MIRROR_META, { keyPath: 'file' });
          }
          if (!db.objectStoreNames.contains(STORE_BROWSER_JSON)) {
            db.createObjectStore(STORE_BROWSER_JSON, { keyPath: 'file' });
          }
          if (!db.objectStoreNames.contains(STORE_BROWSER_BACKUPS)) {
            db.createObjectStore(STORE_BROWSER_BACKUPS, { keyPath: 'file' });
          }
          if (!db.objectStoreNames.contains(STORE_PENDING_QUEUE)) {
            db.createObjectStore(STORE_PENDING_QUEUE, { keyPath: 'file' });
          }
          if (!db.objectStoreNames.contains(STORE_CRYPTO_KEYS)) {
            db.createObjectStore(STORE_CRYPTO_KEYS);
          }
          if (!db.objectStoreNames.contains(STORE_FSA_HANDLES)) {
            db.createObjectStore(STORE_FSA_HANDLES);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          try {
            db.onversionchange = () => {
              try {
                db.close();
              } catch {
                // ignore
              }
              this.dbPromise = null;
            };
            db.onclose = () => {
              this.dbPromise = null;
            };
          } catch {
            // ignore
          }
          finish(db);
        };
        req.onerror = () => finish(null);
        req.onblocked = () => finish(null);
      } catch {
        finish(null);
      }
    });

    return this.dbPromise;
  }

  private async runTx<T>(
    storeName: string,
    mode: IDBTransactionMode,
    executor: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<{ ok: true; value: T } | { ok: false }> {
    if (mode !== 'readonly' && this.abortedWriteStores.has(storeName)) {
      return { ok: false };
    }
    const db = await this.openDb();
    if (!db) return { ok: false };
    return new Promise((resolve) => {
      let settled = false;
      const finish = (outcome: { ok: true; value: T } | { ok: false }, markWriteAborted = false): void => {
        if (settled) return;
        settled = true;
        clearTimeout(txTimer);
        if (markWriteAborted && mode !== 'readonly') {
          this.abortedWriteStores.add(storeName);
        }
        resolve(outcome);
      };
      const txTimer = setTimeout(() => {
        finish({ ok: false }, true);
      }, 600);

      try {
        const tx = db.transaction(storeName, mode);
        let reqSucceeded = false;
        let reqValue!: T;

        tx.onabort = () => finish({ ok: false }, true);
        tx.onerror = () => finish({ ok: false }, true);
        if (mode !== 'readonly') {
          tx.oncomplete = () => {
            if (reqSucceeded) {
              finish({ ok: true, value: reqValue });
            } else {
              finish({ ok: false });
            }
          };
        }

        const store = tx.objectStore(storeName);
        const req = executor(store);
        req.onsuccess = () => {
          reqSucceeded = true;
          reqValue = req.result;
          if (mode === 'readonly') {
            finish({ ok: true, value: req.result });
          }
        };
        req.onerror = () => finish({ ok: false });
      } catch (err) {
        if (err && typeof err === 'object' && (err as { name?: string }).name === 'InvalidStateError') {
          this.dbPromise = null;
        }
        finish({ ok: false });
      }
    });
  }

  async getMirrorJson(file: string): Promise<StoredMirrorEntry | null> {
    const key = this.toNamespacedFileKey(file);
    const res = await this.runTx<StoredMirrorEntry | undefined>(STORE_MIRROR_JSON, 'readonly', (s) =>
      s.get(key)
    );
    const found = res.ok ? (res.value ?? null) : (this.memMirrorJson.get(key) ?? null);
    return found ? { ...found, file } : null;
  }

  async putMirrorJson(entry: StoredMirrorEntry): Promise<void> {
    const key = this.toNamespacedFileKey(entry.file);
    const stored: StoredMirrorEntry = { ...entry, file: key };
    this.memMirrorJson.set(key, stored);
    await this.runTx(STORE_MIRROR_JSON, 'readwrite', (s) => s.put(stored));
  }

  async deleteMirrorJson(file: string): Promise<void> {
    const key = this.toNamespacedFileKey(file);
    this.memMirrorJson.delete(key);
    await this.runTx(STORE_MIRROR_JSON, 'readwrite', (s) => s.delete(key));
  }

  async getMirrorMeta(file: string): Promise<StoredMirrorMeta | null> {
    const key = this.toNamespacedFileKey(file);
    const res = await this.runTx<StoredMirrorMeta | undefined>(STORE_MIRROR_META, 'readonly', (s) =>
      s.get(key)
    );
    const found = res.ok ? (res.value ?? null) : (this.memMirrorMeta.get(key) ?? null);
    return found ? { ...found, file } : null;
  }

  async putMirrorMeta(meta: StoredMirrorMeta): Promise<void> {
    const key = this.toNamespacedFileKey(meta.file);
    const stored: StoredMirrorMeta = { ...meta, file: key };
    this.memMirrorMeta.set(key, stored);
    await this.runTx(STORE_MIRROR_META, 'readwrite', (s) => s.put(stored));
  }

  async deleteMirrorMeta(file: string): Promise<void> {
    const key = this.toNamespacedFileKey(file);
    this.memMirrorMeta.delete(key);
    await this.runTx(STORE_MIRROR_META, 'readwrite', (s) => s.delete(key));
  }

  async getBrowserJson(file: string): Promise<StoredMirrorEntry | null> {
    const key = this.toNamespacedFileKey(file);
    const res = await this.runTx<StoredMirrorEntry | undefined>(STORE_BROWSER_JSON, 'readonly', (s) =>
      s.get(key)
    );
    const found = res.ok ? (res.value ?? null) : (this.memBrowserJson.get(key) ?? null);
    return found ? { ...found, file } : null;
  }

  async putBrowserJson(entry: StoredMirrorEntry): Promise<void> {
    const key = this.toNamespacedFileKey(entry.file);
    const stored: StoredMirrorEntry = { ...entry, file: key };
    this.memBrowserJson.set(key, stored);
    await this.runTx(STORE_BROWSER_JSON, 'readwrite', (s) => s.put(stored));
  }

  async deleteBrowserJson(file: string): Promise<boolean> {
    const existed = (await this.getBrowserJson(file)) !== null;
    const key = this.toNamespacedFileKey(file);
    this.memBrowserJson.delete(key);
    await this.runTx(STORE_BROWSER_JSON, 'readwrite', (s) => s.delete(key));
    return existed;
  }

  async listBrowserAgendaFiles(): Promise<string[]> {
    const res = await this.runTx<StoredMirrorEntry[]>(STORE_BROWSER_JSON, 'readonly', (s) =>
      s.getAll()
    );
    const items = res.ok ? res.value : Array.from(this.memBrowserJson.values());
    return items
      .map((e) => this.fromNamespacedFileKey(e.file))
      .filter((f): f is string => f !== null && /^agenda_[a-zA-Z0-9_-]{1,80}\.json$/.test(f));
  }

  async copyActiveMirrorToBrowserJson(): Promise<void> {
    const res = await this.runTx<StoredMirrorEntry[]>(STORE_MIRROR_JSON, 'readonly', (s) =>
      s.getAll()
    );
    const items = res.ok ? res.value : Array.from(this.memMirrorJson.values());
    for (const entry of items) {
      const logicalFile = this.fromNamespacedFileKey(entry.file);
      if (logicalFile) {
        await this.putBrowserJson({ ...entry, file: logicalFile });
      }
    }
  }

  async getBrowserBackup(file: string): Promise<StoredBackupBlob | null> {
    const key = this.toNamespacedFileKey(file);
    const res = await this.runTx<StoredBackupBlob | undefined>(STORE_BROWSER_BACKUPS, 'readonly', (s) =>
      s.get(key)
    );
    const found = res.ok ? (res.value ?? null) : (this.memBrowserBackups.get(key) ?? null);
    return found ? { ...found, file } : null;
  }

  async putBrowserBackup(blob: StoredBackupBlob): Promise<void> {
    const key = this.toNamespacedFileKey(blob.file);
    const stored: StoredBackupBlob = { ...blob, file: key };
    this.memBrowserBackups.set(key, stored);
    await this.runTx(STORE_BROWSER_BACKUPS, 'readwrite', (s) => s.put(stored));
  }

  async listBrowserBackups(): Promise<BackupFileMeta[]> {
    const res = await this.runTx<StoredBackupBlob[]>(STORE_BROWSER_BACKUPS, 'readonly', (s) =>
      s.getAll()
    );
    const items = res.ok ? res.value : Array.from(this.memBrowserBackups.values());
    return items
      .map((b) => {
        const logicalFile = this.fromNamespacedFileKey(b.file);
        if (!logicalFile) return null;
        return {
          file: logicalFile,
          size: b.size,
          mtimeMs: b.mtimeMs,
          mtimeIso: b.mtimeIso,
        };
      })
      .filter((b): b is BackupFileMeta => b !== null)
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.file.localeCompare(a.file));
  }

  async deleteBrowserBackup(file: string): Promise<boolean> {
    const existed = (await this.getBrowserBackup(file)) !== null;
    const key = this.toNamespacedFileKey(file);
    this.memBrowserBackups.delete(key);
    await this.runTx(STORE_BROWSER_BACKUPS, 'readwrite', (s) => s.delete(key));
    return existed;
  }

  async getAllPendingQueue(): Promise<PendingSyncItem[]> {
    const res = await this.runTx<PendingSyncItem[]>(STORE_PENDING_QUEUE, 'readonly', (s) =>
      s.getAll()
    );
    const list = res.ok ? res.value : Array.from(this.memPendingQueue.values());
    return list
      .map((item) => {
        const logicalFile = this.fromNamespacedFileKey(item.file);
        return logicalFile ? { ...item, file: logicalFile } : null;
      })
      .filter((item): item is PendingSyncItem => item !== null)
      .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  }

  async getPendingItem(file: string): Promise<PendingSyncItem | null> {
    const key = this.toNamespacedFileKey(file);
    const res = await this.runTx<PendingSyncItem | undefined>(STORE_PENDING_QUEUE, 'readonly', (s) =>
      s.get(key)
    );
    const found = res.ok ? (res.value ?? null) : (this.memPendingQueue.get(key) ?? null);
    return found ? { ...found, file } : null;
  }

  async putPendingItem(item: PendingSyncItem): Promise<void> {
    const key = this.toNamespacedFileKey(item.file);
    const stored: PendingSyncItem = { ...item, file: key };
    this.memPendingQueue.set(key, stored);
    await this.runTx(STORE_PENDING_QUEUE, 'readwrite', (s) => s.put(stored));
  }

  async deletePendingItem(file: string): Promise<void> {
    const key = this.toNamespacedFileKey(file);
    this.memPendingQueue.delete(key);
    await this.runTx(STORE_PENDING_QUEUE, 'readwrite', (s) => s.delete(key));
  }

  async clearPendingQueue(): Promise<void> {
    if (this.activeProfileNamespace === 'default') {
      for (const k of Array.from(this.memPendingQueue.keys())) {
        if (!k.startsWith('p:')) this.memPendingQueue.delete(k);
      }
      const res = await this.runTx<PendingSyncItem[]>(STORE_PENDING_QUEUE, 'readonly', (s) =>
        s.getAll()
      );
      if (res.ok) {
        for (const entry of res.value) {
          if (!entry.file.startsWith('p:')) {
            await this.runTx(STORE_PENDING_QUEUE, 'readwrite', (s) => s.delete(entry.file));
          }
        }
      }
      return;
    }
    const items = await this.getAllPendingQueue();
    for (const item of items) {
      await this.deletePendingItem(item.file);
    }
  }

  async getCryptoKey(keyId: string): Promise<CryptoKey | null> {
    const memKey = this.memCryptoKeys.get(keyId);
    if (memKey) return memKey;
    const res = await this.runTx<CryptoKey | undefined>(STORE_CRYPTO_KEYS, 'readonly', (s) =>
      s.get(keyId)
    );
    if (res.ok && res.value) {
      this.memCryptoKeys.set(keyId, res.value);
      return res.value;
    }
    return null;
  }

  async putCryptoKey(keyId: string, key: CryptoKey): Promise<void> {
    this.memCryptoKeys.set(keyId, key);
    await this.runTx(STORE_CRYPTO_KEYS, 'readwrite', (s) => s.put(key, keyId));
  }

  async deleteCryptoKey(keyId: string): Promise<void> {
    this.memCryptoKeys.delete(keyId);
    await this.runTx(STORE_CRYPTO_KEYS, 'readwrite', (s) => s.delete(keyId));
  }

  async getKeyVal(keyId: string): Promise<string | null> {
    const memVal = this.memKeyVal.get(keyId);
    if (typeof memVal === 'string') return memVal;
    const res = await this.runTx<unknown>(STORE_CRYPTO_KEYS, 'readonly', (s) => s.get(keyId));
    if (res.ok && typeof res.value === 'string') {
      this.memKeyVal.set(keyId, res.value);
      return res.value;
    }
    return null;
  }

  async putKeyVal(keyId: string, value: string): Promise<void> {
    this.memKeyVal.set(keyId, value);
    await this.runTx(STORE_CRYPTO_KEYS, 'readwrite', (s) => s.put(value, keyId));
  }

  async deleteKeyVal(keyId: string): Promise<void> {
    this.memKeyVal.delete(keyId);
    await this.runTx(STORE_CRYPTO_KEYS, 'readwrite', (s) => s.delete(keyId));
  }

  async listKeyValsByPrefix(prefix: string): Promise<Array<{ key: string; value: string }>> {
    const merged = new Map<string, string>();
    for (const [k, v] of this.memKeyVal.entries()) {
      if (k.startsWith(prefix) && typeof v === 'string') {
        merged.set(k, v);
      }
    }
    const keysRes = await this.runTx<IDBValidKey[]>(STORE_CRYPTO_KEYS, 'readonly', (s) => s.getAllKeys());
    if (keysRes.ok && Array.isArray(keysRes.value)) {
      const matchingKeys = keysRes.value
        .filter((k): k is string => typeof k === 'string' && k.startsWith(prefix));
      await Promise.all(
        matchingKeys.map(async (k) => {
          const valRes = await this.runTx<unknown>(STORE_CRYPTO_KEYS, 'readonly', (s) => s.get(k));
          if (valRes.ok && typeof valRes.value === 'string') {
            this.memKeyVal.set(k, valRes.value);
            merged.set(k, valRes.value);
          }
        })
      );
    }
    return Array.from(merged.entries()).map(([key, value]) => ({ key, value }));
  }

  async deleteKeyValsByPrefix(prefix: string): Promise<void> {
    const toDelete = new Set<string>();
    for (const k of this.memKeyVal.keys()) {
      if (k.startsWith(prefix)) {
        toDelete.add(k);
      }
    }
    const keysRes = await this.runTx<IDBValidKey[]>(STORE_CRYPTO_KEYS, 'readonly', (s) => s.getAllKeys());
    if (keysRes.ok && Array.isArray(keysRes.value)) {
      for (const k of keysRes.value) {
        if (typeof k === 'string' && k.startsWith(prefix)) {
          toDelete.add(k);
        }
      }
    }
    await Promise.all(Array.from(toDelete).map((k) => this.deleteKeyVal(k)));
  }

  async getFsaHandle(handleId: string): Promise<FsaDirectoryHandle | null> {
    // Priorité absolue au handle actif en mémoire vive dans la session courante :
    // sur Android Chrome (SAF), cloner/relire un FileSystemDirectoryHandle depuis IndexedDB
    // fait perdre la permission transitoire lecture/écriture accordée lors de showDirectoryPicker().
    const liveHandle = this.memFsaHandles.get(handleId);
    if (liveHandle) return liveHandle;
    const res = await this.runTx<FsaDirectoryHandle | undefined>(STORE_FSA_HANDLES, 'readonly', (s) =>
      s.get(handleId)
    );
    if (res.ok && res.value) {
      this.memFsaHandles.set(handleId, res.value);
      return res.value;
    }
    return null;
  }

  async putFsaHandle(handleId: string, handle: FsaDirectoryHandle): Promise<void> {
    this.memFsaHandles.set(handleId, handle);
    await this.runTx(STORE_FSA_HANDLES, 'readwrite', (s) => s.put(handle, handleId));
  }

  async deleteFsaHandle(handleId: string): Promise<void> {
    this.memFsaHandles.delete(handleId);
    await this.runTx(STORE_FSA_HANDLES, 'readwrite', (s) => s.delete(handleId));
  }

  async getFsaFileHandle(handleId: string): Promise<FsaFileHandle | null> {
    const liveHandle = this.memFsaFileHandles.get(handleId);
    if (liveHandle) return liveHandle;
    const res = await this.runTx<FsaFileHandle | undefined>(STORE_FSA_HANDLES, 'readonly', (s) =>
      s.get(handleId)
    );
    if (res.ok && res.value && res.value.kind === 'file') {
      this.memFsaFileHandles.set(handleId, res.value);
      return res.value;
    }
    return null;
  }

  async putFsaFileHandle(handleId: string, handle: FsaFileHandle): Promise<void> {
    this.memFsaFileHandles.set(handleId, handle);
    await this.runTx(STORE_FSA_HANDLES, 'readwrite', (s) => s.put(handle, handleId));
  }

  async deleteFsaFileHandle(handleId: string): Promise<void> {
    this.memFsaFileHandles.delete(handleId);
    await this.runTx(STORE_FSA_HANDLES, 'readwrite', (s) => s.delete(handleId));
  }

  async listFsaFileHandlesByPrefix(
    prefix: string
  ): Promise<Array<{ key: string; handle: FsaFileHandle }>> {
    const byKey = new Map<string, FsaFileHandle>();
    for (const [k, h] of this.memFsaFileHandles.entries()) {
      if (k.startsWith(prefix) && h && typeof (h as FsaFileHandle).getFile === 'function') {
        byKey.set(k, h);
      }
    }
    const db = await this.openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_FSA_HANDLES, 'readonly');
          const store = tx.objectStore(STORE_FSA_HANDLES);
          const req = store.openCursor();
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) {
              resolve();
              return;
            }
            const k = String(cursor.key ?? '');
            const val = cursor.value as FsaFileHandle | undefined;
            if (k.startsWith(prefix) && val && typeof val.getFile === 'function') {
              this.memFsaFileHandles.set(k, val);
              byKey.set(k, val);
            }
            cursor.continue();
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    return Array.from(byKey.entries()).map(([key, handle]) => ({ key, handle }));
  }

  getCachedMediaBlobSync(filename: string): StoredMediaBlobEntry | null {
    return this.memMediaBlobs.get(filename.toLowerCase()) ?? null;
  }

  async getMediaBlob(filename: string): Promise<StoredMediaBlobEntry | null> {
    const cleanName = filename.trim().toLowerCase();
    const inRam = this.memMediaBlobs.get(cleanName);
    if (inRam) {
      return inRam;
    }
    const rawJson = await this.getKeyVal(`${IDB_MEDIA_BLOB_KEY_PREFIX}${cleanName}`);
    if (!rawJson) {
      return null;
    }
    try {
      const parsed = JSON.parse(rawJson) as {
        mimeType?: string;
        base64?: string;
        savedAtMs?: number;
      };
      if (!parsed || typeof parsed.base64 !== 'string' || !parsed.base64) {
        return null;
      }
      const mimeType =
        typeof parsed.mimeType === 'string' && parsed.mimeType.trim()
          ? parsed.mimeType.trim()
          : 'application/octet-stream';
      const bytes = base64ToBytes(parsed.base64);
      const dataUrl = `data:${mimeType};base64,${parsed.base64}`;
      const entry: StoredMediaBlobEntry = {
        filename: cleanName,
        mimeType,
        bytes,
        dataUrl,
        savedAtMs: typeof parsed.savedAtMs === 'number' ? parsed.savedAtMs : Date.now(),
      };
      this.memMediaBlobs.set(cleanName, entry);
      return entry;
    } catch {
      return null;
    }
  }

  async putMediaBlob(entry: {
    filename: string;
    mimeType: string;
    bytes: Uint8Array;
    dataUrl?: string;
  }): Promise<StoredMediaBlobEntry> {
    const cleanName = entry.filename.trim().toLowerCase();
    const clonedBytes = entry.bytes.slice();
    const base64 = bytesToBase64(clonedBytes);
    const mimeType = entry.mimeType.trim() || 'image/png';
    const dataUrl =
      entry.dataUrl && entry.dataUrl.startsWith('data:')
        ? entry.dataUrl
        : `data:${mimeType};base64,${base64}`;
    const stored: StoredMediaBlobEntry = {
      filename: cleanName,
      mimeType,
      bytes: clonedBytes,
      dataUrl,
      savedAtMs: Date.now(),
    };
    this.memMediaBlobs.set(cleanName, stored);
    await this.putKeyVal(
      `${IDB_MEDIA_BLOB_KEY_PREFIX}${cleanName}`,
      JSON.stringify({
        mimeType,
        base64,
        savedAtMs: stored.savedAtMs,
      })
    );
    return stored;
  }

  async deleteMediaBlob(filename: string): Promise<void> {
    const cleanName = filename.trim().toLowerCase();
    this.memMediaBlobs.delete(cleanName);
    await this.deleteKeyVal(`${IDB_MEDIA_BLOB_KEY_PREFIX}${cleanName}`);
  }

  async listMediaBlobFilenames(): Promise<string[]> {
    const names = new Set<string>();
    for (const k of this.memMediaBlobs.keys()) {
      names.add(k);
    }
    const persisted = await this.listKeyValsByPrefix(IDB_MEDIA_BLOB_KEY_PREFIX);
    for (const item of persisted) {
      const name = item.key.slice(IDB_MEDIA_BLOB_KEY_PREFIX.length).trim().toLowerCase();
      if (name) names.add(name);
    }
    return Array.from(names).sort();
  }

  async clearMirrorStores(): Promise<void> {
    const deleteMatchingFromStore = async (
      storeName: string,
      memMap: Map<string, { file: string }>
    ): Promise<void> => {
      for (const k of Array.from(memMap.keys())) {
        if (this.fromNamespacedFileKey(k) !== null) {
          memMap.delete(k);
        }
      }
      const res = await this.runTx<Array<{ file: string }>>(storeName, 'readonly', (s) =>
        s.getAll()
      );
      if (res.ok) {
        for (const entry of res.value) {
          if (entry && typeof entry.file === 'string' && this.fromNamespacedFileKey(entry.file) !== null) {
            await this.runTx(storeName, 'readwrite', (s) => s.delete(entry.file));
          }
        }
      }
    };
    await deleteMatchingFromStore(STORE_MIRROR_JSON, this.memMirrorJson);
    await deleteMatchingFromStore(STORE_MIRROR_META, this.memMirrorMeta);
  }

  async clearBrowserStores(): Promise<void> {
    if (this.activeProfileNamespace !== 'default') {
      for (const k of Array.from(this.memBrowserJson.keys())) {
        if (this.fromNamespacedFileKey(k) !== null) this.memBrowserJson.delete(k);
      }
      for (const k of Array.from(this.memBrowserBackups.keys())) {
        if (this.fromNamespacedFileKey(k) !== null) this.memBrowserBackups.delete(k);
      }
      const jsonRes = await this.runTx<StoredMirrorEntry[]>(STORE_BROWSER_JSON, 'readonly', (s) => s.getAll());
      if (jsonRes.ok) {
        for (const entry of jsonRes.value) {
          if (this.fromNamespacedFileKey(entry.file) !== null) {
            await this.runTx(STORE_BROWSER_JSON, 'readwrite', (s) => s.delete(entry.file));
          }
        }
      }
      const bakRes = await this.runTx<StoredBackupBlob[]>(STORE_BROWSER_BACKUPS, 'readonly', (s) => s.getAll());
      if (bakRes.ok) {
        for (const entry of bakRes.value) {
          if (this.fromNamespacedFileKey(entry.file) !== null) {
            await this.runTx(STORE_BROWSER_BACKUPS, 'readwrite', (s) => s.delete(entry.file));
          }
        }
      }
      return;
    }
    this.memBrowserJson.clear();
    this.memBrowserBackups.clear();
    this.memMediaBlobs.clear();
    await this.runTx(STORE_BROWSER_JSON, 'readwrite', (s) => s.clear());
    await this.runTx(STORE_BROWSER_BACKUPS, 'readwrite', (s) => s.clear());
    await this.deleteKeyValsByPrefix(IDB_MEDIA_BLOB_KEY_PREFIX);
    await this.deleteKeyValsByPrefix('browser_media_ref:v1:');
    await this.deleteKeyValsByPrefix('browser_ops:v1:');
  }
}
