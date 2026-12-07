/**
 * @file src/storage/ioAndSync/cloudRestAdapter.ts
 * @description Pôle 3 (Lecture, Écriture Atomique & Synchronisation) — Mode 5 (`cloud`) :
 * Adaptateur Cloud REST (`Google Drive API v3` et `Microsoft OneDrive Graph API v1.0`)
 * avec rafraîchissement transparent du jeton OAuth2 Bearer, envoi fragmenté résiliable
 * `createUploadSession` (> 3,8 Mo), pagination `@odata.nextLink`, résilience HTTP 429/423,
 * et partage transparent d'un même répertoire de données entre collègues (OneDrive & Google Drive).
 */

import {
  bytesToBase64,
  fetchWithNetworkGuard,
  toExactArrayBuffer,
} from '../connection/idbAndConnectionHelpers.ts';
import {
  AGENDA_INDEX_FILENAME,
  BACKUPS_SUBDIR_NAME,
  DEFAULT_CLOUD_ROOT_FOLDER,
  LEGACY_CLOUD_ROOT_FOLDER,
  MEDIAS_SUBDIR_NAME,
  StorageEngineError,
  VALID_BACKUP_FILENAME_REGEX,
  VALID_JSON_FILENAME_REGEX,
  VALID_MEDIA_FILENAME_REGEX,
  VALID_OPS_FILENAME_REGEX,
  type BackupFileMeta,
  type CloudConnectionConfig,
  type ConflictDuplicateFileDescriptor,
  type FileStatMeta,
  type OAuthTokenRefreshHandler,
  type OneDriveResolvedRootTarget,
  type ReadJsonResult,
  type StorageAdapter,
  type StorageMode,
} from '../connection/storageTypesAndSession.ts';
import {
  assertValidBackupFilename,
  assertValidJsonFilename,
  assertValidMediaFilename,
  assertValidOpsFilename,
  buildAgendaOpsFilename,
  extractRevisionAndLastModified,
  parseSyncConflictDuplicateFilename,
  sanitizeAndParseStorageJson,
  serializeVerifiedStorageJson,
  sha256Hex,
} from './jsonIntegrityAndFilenames.ts';
import { extToSafeMediaMimeType } from './mediaAndFastOpsLog.ts';

export const ONEDRIVE_LARGE_UPLOAD_THRESHOLD_BYTES = 3_800_000;
export const ONEDRIVE_UPLOAD_CHUNK_SIZE_BYTES = 3_276_800; // 10 × 320 KiB (multiple exact requis par Microsoft Graph)
const MAX_ONEDRIVE_PAGINATION_PAGES = 25;
const MAX_CLOUD_TRANSIENT_RETRIES = 2;
const MAX_RETRY_AFTER_DELAY_MS = 5_000;

let cloudTransientRetryDelaysMsForTests: [number, number] | null = null;

export function setCloudTransientRetryDelaysForTests(
  delaysMs: [number, number] | null
): void {
  cloudTransientRetryDelaysMsForTests = delaysMs;
}

function computeCloudRetryDelayMs(resp: Response, attemptIndex: number): number {
  const retryAfterRaw = resp.headers.get('Retry-After');
  if (retryAfterRaw !== null && retryAfterRaw.trim() !== '') {
    const asSeconds = Number(retryAfterRaw.trim());
    if (Number.isFinite(asSeconds) && asSeconds >= 0) {
      return Math.min(MAX_RETRY_AFTER_DELAY_MS, Math.round(asSeconds * 1000));
    }
    const asDateMs = Date.parse(retryAfterRaw.trim());
    if (Number.isFinite(asDateMs)) {
      return Math.min(MAX_RETRY_AFTER_DELAY_MS, Math.max(0, asDateMs - Date.now()));
    }
  }
  const defaults: [number, number] = cloudTransientRetryDelaysMsForTests ?? [600, 1500];
  const fallback = defaults[Math.min(attemptIndex, defaults.length - 1)] ?? 1500;
  return Math.min(MAX_RETRY_AFTER_DELAY_MS, Math.max(0, fallback));
}

function sleepCloudMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function encodeOneDriveShareUrlToken(rawUrl: string): string {
  const utf8 = new TextEncoder().encode(rawUrl.trim());
  const b64Url = bytesToBase64(utf8)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `u!${b64Url}`;
}

interface GoogleDriveFileItem {
  id: string;
  name: string;
  mimeType?: string;
  trashed?: boolean;
  size?: string;
  modifiedTime?: string;
  shortcutDetails?: {
    targetId?: string;
    targetMimeType?: string;
  };
}

interface OneDriveItemPayload {
  id?: string;
  name?: string;
  size?: number;
  lastModifiedDateTime?: string;
  folder?: Record<string, unknown>;
  parentReference?: {
    driveId?: string;
    id?: string;
  };
  remoteItem?: {
    id?: string;
    name?: string;
    folder?: Record<string, unknown>;
    parentReference?: {
      driveId?: string;
      id?: string;
    };
  };
}

export class CloudRestStorageAdapter implements StorageAdapter {
  readonly mode: StorageMode = 'cloud';
  readonly isRemoteNetworkAdapter = true;
  private config: CloudConnectionConfig;
  private readonly onRefreshToken?: OAuthTokenRefreshHandler;
  private gdriveRootFolderId: string | null = null;
  private gdriveBackupsFolderId: string | null = null;
  private gdriveMediasFolderId: string | null = null;
  private oneDriveRootTarget: OneDriveResolvedRootTarget | null = null;
  private oneDriveRootFolderAlreadyExists = false;
  private oneDriveFoldersEnsured = false;
  private oneDriveMediasFolderEnsured = false;
  private resolvedRootFolderName: string | null = null;
  private readonly gdriveRootFileCache = new Map<string, GoogleDriveFileItem>();
  private readonly gdriveRootDuplicateNames = new Set<string>();
  private readonly detectedConflictDuplicates = new Map<string, ConflictDuplicateFileDescriptor>();
  private readonly knownMediaFiles = new Set<string>();
  private readonly knownOpsFiles = new Set<string>();
  private rootDirScannedOnce = false;

  constructor(config: CloudConnectionConfig, onRefreshToken?: OAuthTokenRefreshHandler) {
    this.config = { ...config };
    this.onRefreshToken = onRefreshToken;
    if (config.provider === 'gdrive' && config.cachedRootFolderId) {
      this.gdriveRootFolderId = String(config.cachedRootFolderId).trim() || null;
      this.resolvedRootFolderName = this.getRequestedRootFolderName();
    } else if (config.provider === 'onedrive' && config.cachedOneDriveRootTarget) {
      this.oneDriveRootTarget = { ...config.cachedOneDriveRootTarget };
      this.oneDriveRootFolderAlreadyExists = true;
      this.resolvedRootFolderName =
        config.cachedOneDriveRootTarget.folderName || this.getRequestedRootFolderName();
    }
  }

  private getRawRequestedRootInput(): string {
    return String(
      this.config.rootFolderName || this.config.rootFolderPath || DEFAULT_CLOUD_ROOT_FOLDER
    ).trim();
  }

  private getRequestedRootFolderName(): string {
    const raw = this.getRawRequestedRootInput().replace(/^\/+|\/+$/g, '');
    return raw || DEFAULT_CLOUD_ROOT_FOLDER;
  }

  getResolvedRootFolderName(): string {
    return this.resolvedRootFolderName || this.getRequestedRootFolderName();
  }

  getCachedRootFolderId(): string | null {
    return this.gdriveRootFolderId;
  }

  getCachedOneDriveRootTarget(): OneDriveResolvedRootTarget | null {
    return this.oneDriveRootTarget ? { ...this.oneDriveRootTarget } : null;
  }

  getConnectedAccountEmail(): string | null {
    const email = String(this.config.accountEmail ?? '').trim();
    return email || null;
  }

  getConnectedAccountName(): string | null {
    const name = String(this.config.accountDisplayName ?? '').trim();
    return name || null;
  }

  getActiveProfileId(): string {
    const raw = String(this.config.profileId ?? '').trim();
    return raw || 'default';
  }

  updateAccessToken(
    accessToken: string,
    tokenExpiresAt?: number,
    refreshToken?: string
  ): void {
    this.config = {
      ...this.config,
      accessToken: String(accessToken ?? '').trim(),
      ...(typeof tokenExpiresAt === 'number' ? { tokenExpiresAt } : {}),
      ...(typeof refreshToken === 'string' && refreshToken.trim()
        ? { refreshToken: refreshToken.trim() }
        : {}),
    };
  }

  /**
   * Purge immédiatement en mémoire vive le jeton Bearer, le jeton de rafraîchissement
   * et l'intégralité des caches de dossiers/fichiers Cloud de la session courante.
   */
  clearSessionCaches(): void {
    this.config = {
      ...this.config,
      accessToken: '',
      refreshToken: undefined,
      cachedRootFolderId: undefined,
      cachedOneDriveRootTarget: undefined,
    };
    this.gdriveRootFolderId = null;
    this.gdriveBackupsFolderId = null;
    this.gdriveMediasFolderId = null;
    this.oneDriveRootTarget = null;
    this.oneDriveRootFolderAlreadyExists = false;
    this.oneDriveFoldersEnsured = false;
    this.oneDriveMediasFolderEnsured = false;
    this.resolvedRootFolderName = null;
    this.gdriveRootFileCache.clear();
    this.gdriveRootDuplicateNames.clear();
    this.detectedConflictDuplicates.clear();
    this.knownMediaFiles.clear();
    this.knownOpsFiles.clear();
    this.rootDirScannedOnce = false;
  }

  updateAccessTokenInMemory(
    accessToken: string,
    tokenExpiresAt?: number,
    refreshToken?: string
  ): void {
    const cleanToken = String(accessToken ?? '').trim();
    if (!cleanToken) return;
    this.config = {
      ...this.config,
      accessToken: cleanToken,
      ...(typeof tokenExpiresAt === 'number' ? { tokenExpiresAt } : {}),
      ...(typeof refreshToken === 'string' && refreshToken.trim()
        ? { refreshToken: refreshToken.trim() }
        : {}),
    };
  }

  getTokenExpiresAt(): number | null {
    return typeof this.config.tokenExpiresAt === 'number' ? this.config.tokenExpiresAt : null;
  }

  getCloudConfigSnapshot(): Readonly<CloudConnectionConfig> {
    return {
      ...this.config,
      ...(this.gdriveRootFolderId ? { cachedRootFolderId: this.gdriveRootFolderId } : {}),
      ...(this.oneDriveRootTarget
        ? { cachedOneDriveRootTarget: { ...this.oneDriveRootTarget } }
        : {}),
    };
  }

  private async getValidBearerToken(
    forceRefresh = false
  ): Promise<{ token: string; refreshed: boolean }> {
    const now = Date.now();
    const PROACTIVE_REFRESH_WINDOW_MS = 5 * 60_000;
    const isNearExpiry =
      typeof this.config.tokenExpiresAt === 'number' &&
      this.config.tokenExpiresAt - PROACTIVE_REFRESH_WINDOW_MS <= now;

    let refreshedNow = false;
    if ((forceRefresh || isNearExpiry) && this.onRefreshToken) {
      try {
        const refreshed = await this.onRefreshToken(this.config);
        if (refreshed?.accessToken && String(refreshed.accessToken).trim()) {
          this.config = {
            ...this.config,
            accessToken: String(refreshed.accessToken).trim(),
            ...(typeof refreshed.refreshToken === 'string' && refreshed.refreshToken.trim()
              ? { refreshToken: refreshed.refreshToken.trim() }
              : {}),
            tokenExpiresAt: refreshed.tokenExpiresAt,
          };
          refreshedNow = true;
        }
      } catch {
        // Repli non bloquant : si le jeton courant est encore valide quelques minutes, on continue avec lui
      }
    }

    const token = String(this.config.accessToken ?? '').trim();
    if (!token) {
      throw new StorageEngineError('Jeton OAuth2 Cloud manquant.', 'CLOUD_TOKEN_MISSING');
    }
    return { token, refreshed: refreshedNow };
  }

  private async cloudFetch(url: string, init: RequestInit = {}): Promise<Response> {
    let bearer = await this.getValidBearerToken(false);
    let hasRefreshedOn401 = false;

    for (let attempt = 0; attempt <= MAX_CLOUD_TRANSIENT_RETRIES; attempt++) {
      let resp = await fetchWithNetworkGuard(
        url,
        {
          ...init,
          headers: {
            ...(init.headers as Record<string, string> | undefined),
            Authorization: `Bearer ${bearer.token}`,
          },
        },
        undefined,
        undefined,
        { skipRateLimitRetry: true }
      );

      if (resp.status === 401 && !hasRefreshedOn401 && this.onRefreshToken) {
        hasRefreshedOn401 = true;
        const retryBearer = await this.getValidBearerToken(true);
        if (retryBearer.refreshed && retryBearer.token) {
          bearer = retryBearer;
          resp = await fetchWithNetworkGuard(
            url,
            {
              ...init,
              headers: {
                ...(init.headers as Record<string, string> | undefined),
                Authorization: `Bearer ${bearer.token}`,
              },
            },
            undefined,
            undefined,
            { skipRateLimitRetry: true }
          );
        }
      }

      if (resp.status === 429 || resp.status === 423) {
        if (attempt < MAX_CLOUD_TRANSIENT_RETRIES) {
          const delayMs = computeCloudRetryDelayMs(resp, attempt);
          await sleepCloudMs(delayMs);
          continue;
        }
        if (resp.status === 429) {
          throw new StorageEngineError(
            `Limite de requêtes Cloud atteinte (${this.config.provider}, HTTP 429). Veuillez patienter quelques secondes puis réessayer.`,
            'CLOUD_RATE_LIMITED',
            { statusCode: 429, isNetworkError: true }
          );
        }
        throw new StorageEngineError(
          `Fichier temporairement verrouillé par la synchronisation Cloud (${this.config.provider}, HTTP 423 Locked).`,
          'CLOUD_RESOURCE_LOCKED',
          { statusCode: 423, isNetworkError: true }
        );
      }

      if (resp.status === 401 || resp.status === 403) {
        let diagnosticDetail = '';
        try {
          const bodyText = await resp.clone().text();
          if (/invalid_grant|Invalid Credentials|UNAUTHENTICATED|authError|InvalidAuthenticationToken/i.test(bodyText)) {
            diagnosticDetail = ' — Jeton expiré ou révoqué (Invalid Credentials)';
          }
        } catch {
          // Ignorer
        }
        throw new StorageEngineError(
          `Accès Cloud OAuth2 refusé ou expiré (${this.config.provider}, HTTP ${resp.status})${diagnosticDetail}.`,
          'CLOUD_AUTH_EXPIRED',
          { statusCode: resp.status }
        );
      }

      return resp;
    }

    throw new StorageEngineError(
      `Échec de requête Cloud (${this.config.provider}).`,
      'CLOUD_NETWORK_ERROR',
      { isNetworkError: true }
    );
  }

  async isReady(): Promise<boolean> {
    if (this.config.provider === 'gdrive') {
      const folderId = await this.ensureGDriveRootFolder();
      return Boolean(folderId);
    }
    await this.ensureOneDriveFolders();
    return true;
  }

  // ---- Implémentation Google Drive REST API v3 (personnelle + dossiers partagés collègues) ----

  private escapeGDriveQueryLiteral(val: string): string {
    return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  }

  private parseExplicitGoogleDriveFolderSpec(
    rawInput: string
  ): { folderId: string; fromUrlOrPrefix: boolean } | null {
    const trimmed = String(rawInput ?? '').trim();
    if (!trimmed) return null;

    const prefixedMatch = /^(?:id|gdrive):([A-Za-z0-9_-]{4,120})$/i.exec(trimmed);
    if (prefixedMatch) {
      return { folderId: prefixedMatch[1], fromUrlOrPrefix: true };
    }

    if (/^https?:\/\/(?:drive|docs)\.google\.com\//i.test(trimmed)) {
      const folderPathMatch = /\/folders\/([A-Za-z0-9_-]{4,120})/i.exec(trimmed);
      if (folderPathMatch) {
        return { folderId: folderPathMatch[1], fromUrlOrPrefix: true };
      }
      try {
        const parsedUrl = new URL(trimmed);
        const queryId = parsedUrl.searchParams.get('id');
        if (queryId && /^[A-Za-z0-9_-]{4,120}$/.test(queryId.trim())) {
          return { folderId: queryId.trim(), fromUrlOrPrefix: true };
        }
      } catch {
        // Ignorer URL malformée
      }
    }

    const cleanNoSlash = trimmed.replace(/^\/+|\/+$/g, '');
    if (
      cleanNoSlash !== DEFAULT_CLOUD_ROOT_FOLDER &&
      cleanNoSlash !== LEGACY_CLOUD_ROOT_FOLDER &&
      /^(?:1[A-Za-z0-9_-]{18,120}|0A[A-Za-z0-9_-]{14,120}|gdrive_folder_[A-Za-z0-9_-]+)$/.test(
        cleanNoSlash
      )
    ) {
      return { folderId: cleanNoSlash, fromUrlOrPrefix: false };
    }

    return null;
  }

  private resolveEffectiveGDriveFolderCandidates(items: GoogleDriveFileItem[]): string[] {
    const uniqueIds: string[] = [];
    const seen = new Set<string>();
    for (const item of items) {
      if (!item || item.trashed) continue;
      let targetFolderId = '';
      if (item.mimeType === 'application/vnd.google-apps.shortcut') {
        const targetId = String(item.shortcutDetails?.targetId ?? '').trim();
        const targetMime = String(item.shortcutDetails?.targetMimeType ?? '').trim();
        if (targetId && (!targetMime || targetMime === 'application/vnd.google-apps.folder')) {
          targetFolderId = targetId;
        }
      } else if (!item.mimeType || item.mimeType === 'application/vnd.google-apps.folder') {
        targetFolderId = String(item.id ?? '').trim();
      }
      if (targetFolderId && !seen.has(targetFolderId)) {
        seen.add(targetFolderId);
        uniqueIds.push(targetFolderId);
      }
    }
    return uniqueIds;
  }

  private async pickBestGDriveFolderCandidate(candidateIds: string[]): Promise<string | null> {
    if (candidateIds.length === 0) return null;
    if (candidateIds.length === 1) return candidateIds[0];

    // Si plusieurs dossiers portent le même nom, privilégier celui qui contient déjà
    // `index_agendas.json` ou un fichier `agenda_*.json`.
    for (const candidateId of candidateIds) {
      try {
        const probeQ = `'${this.escapeGDriveQueryLiteral(candidateId)}' in parents and trashed = false and (name = '${AGENDA_INDEX_FILENAME}' or name contains 'agenda_')`;
        const probeUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(probeQ)}&fields=files(id)&pageSize=1&spaces=drive&supportsAllDrives=true&includeItemsFromAllDrives=true`;
        const probeResp = await this.cloudFetch(probeUrl);
        if (probeResp.ok) {
          const probeBody = (await probeResp.json()) as { files?: GoogleDriveFileItem[] };
          if (probeBody.files && probeBody.files.length > 0) {
            return candidateId;
          }
        }
      } catch {
        // Ignorer et tester le candidat suivant
      }
    }
    return candidateIds[0];
  }

  private async verifyExplicitGDriveFolderById(
    folderId: string,
    strictFailOnNotFound: boolean
  ): Promise<{ id: string; name: string } | null> {
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed,shortcutDetails(targetId,targetMimeType)&supportsAllDrives=true`;
    const resp = await this.cloudFetch(url);
    if (resp.status === 404) {
      if (strictFailOnNotFound) {
        throw new StorageEngineError(
          `Dossier partagé Google Drive introuvable ou non autorisé pour ce compte (${folderId}).`,
          'GDRIVE_SHARED_FOLDER_NOT_FOUND',
          { statusCode: 404 }
        );
      }
      return null;
    }
    if (!resp.ok) {
      if (strictFailOnNotFound) {
        throw new StorageEngineError(
          `Erreur vérification dossier Google Drive "${folderId}" (HTTP ${resp.status}).`,
          'GDRIVE_FOLDER_VERIFY_FAILED',
          { statusCode: resp.status }
        );
      }
      return null;
    }
    const meta = (await resp.json()) as GoogleDriveFileItem;
    if (!meta || typeof meta.id !== 'string' || !meta.id.trim() || meta.trashed) {
      return null;
    }
    if (meta.mimeType === 'application/vnd.google-apps.shortcut') {
      const targetId = String(meta.shortcutDetails?.targetId ?? '').trim();
      const targetMime = String(meta.shortcutDetails?.targetMimeType ?? '').trim();
      if (targetId && (!targetMime || targetMime === 'application/vnd.google-apps.folder')) {
        return { id: targetId, name: String(meta.name || targetId).trim() };
      }
      return null;
    }
    if (meta.mimeType && meta.mimeType !== 'application/vnd.google-apps.folder') {
      if (strictFailOnNotFound) {
        throw new StorageEngineError(
          `L'identifiant Google Drive fourni ("${folderId}") ne désigne pas un dossier.`,
          'GDRIVE_NOT_A_FOLDER'
        );
      }
      return null;
    }
    return { id: meta.id.trim(), name: String(meta.name || meta.id).trim() };
  }

  private async findExistingGDriveFolder(name: string, parentId: string): Promise<string | null> {
    const q = `name = '${this.escapeGDriveQueryLiteral(name)}' and '${this.escapeGDriveQueryLiteral(parentId)}' in parents and (mimeType = 'application/vnd.google-apps.folder' or mimeType = 'application/vnd.google-apps.shortcut') and trashed = false`;
    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,modifiedTime,shortcutDetails(targetId,targetMimeType))&orderBy=modifiedTime desc&pageSize=10&spaces=drive&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const resp = await this.cloudFetch(searchUrl);
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur recherche dossier Google Drive "${name}" (HTTP ${resp.status}).`,
        'GDRIVE_FOLDER_SEARCH_FAILED',
        { statusCode: resp.status }
      );
    }
    const body = (await resp.json()) as { files?: GoogleDriveFileItem[] };
    const candidateIds = this.resolveEffectiveGDriveFolderCandidates(body.files ?? []);
    return this.pickBestGDriveFolderCandidate(candidateIds);
  }

  private async findSharedWithMeGDriveFolder(name: string): Promise<string | null> {
    const q = `name = '${this.escapeGDriveQueryLiteral(name)}' and sharedWithMe = true and (mimeType = 'application/vnd.google-apps.folder' or mimeType = 'application/vnd.google-apps.shortcut') and trashed = false`;
    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,modifiedTime,shortcutDetails(targetId,targetMimeType))&orderBy=modifiedTime desc&pageSize=10&spaces=drive&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const resp = await this.cloudFetch(searchUrl);
    if (!resp.ok) return null;
    const body = (await resp.json()) as { files?: GoogleDriveFileItem[] };
    const candidateIds = this.resolveEffectiveGDriveFolderCandidates(body.files ?? []);
    return this.pickBestGDriveFolderCandidate(candidateIds);
  }

  private async createGDriveFolder(name: string, parentId: string): Promise<string> {
    const createResp = await this.cloudFetch(
      'https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          mimeType: 'application/vnd.google-apps.folder',
          parents: [parentId],
        }),
      }
    );
    if (!createResp.ok) {
      throw new StorageEngineError(
        `Erreur création dossier Google Drive "${name}" (HTTP ${createResp.status}).`,
        'GDRIVE_FOLDER_CREATE_FAILED',
        { statusCode: createResp.status }
      );
    }
    const created = (await createResp.json()) as { id: string };
    return created.id;
  }

  private async findOrCreateGDriveFolder(name: string, parentId: string): Promise<string> {
    const existingId = await this.findExistingGDriveFolder(name, parentId);
    if (existingId) return existingId;
    if (parentId === 'root') {
      const sharedId = await this.findSharedWithMeGDriveFolder(name);
      if (sharedId) return sharedId;
    }
    return this.createGDriveFolder(name, parentId);
  }

  private async ensureGDriveRootFolder(): Promise<string> {
    if (this.gdriveRootFolderId) return this.gdriveRootFolderId;

    const rawInput = this.getRawRequestedRootInput();
    const explicitSpec = this.parseExplicitGoogleDriveFolderSpec(rawInput);
    if (explicitSpec) {
      const verified = await this.verifyExplicitGDriveFolderById(
        explicitSpec.folderId,
        explicitSpec.fromUrlOrPrefix
      );
      if (verified) {
        this.gdriveRootFolderId = verified.id;
        this.resolvedRootFolderName = verified.name;
        this.config = { ...this.config, cachedRootFolderId: verified.id };
        return verified.id;
      }
    }

    const requested = this.getRequestedRootFolderName();
    if (requested === DEFAULT_CLOUD_ROOT_FOLDER) {
      const newFolderId = await this.findExistingGDriveFolder(DEFAULT_CLOUD_ROOT_FOLDER, 'root');
      if (newFolderId) {
        this.resolvedRootFolderName = DEFAULT_CLOUD_ROOT_FOLDER;
        this.gdriveRootFolderId = newFolderId;
        this.config = { ...this.config, cachedRootFolderId: newFolderId };
        return newFolderId;
      }
      const legacyFolderId = await this.findExistingGDriveFolder(LEGACY_CLOUD_ROOT_FOLDER, 'root');
      if (legacyFolderId) {
        this.resolvedRootFolderName = LEGACY_CLOUD_ROOT_FOLDER;
        this.gdriveRootFolderId = legacyFolderId;
        this.config = { ...this.config, cachedRootFolderId: legacyFolderId };
        return legacyFolderId;
      }
      const sharedDefaultId = await this.findSharedWithMeGDriveFolder(DEFAULT_CLOUD_ROOT_FOLDER);
      if (sharedDefaultId) {
        this.resolvedRootFolderName = DEFAULT_CLOUD_ROOT_FOLDER;
        this.gdriveRootFolderId = sharedDefaultId;
        this.config = { ...this.config, cachedRootFolderId: sharedDefaultId };
        return sharedDefaultId;
      }
      const sharedLegacyId = await this.findSharedWithMeGDriveFolder(LEGACY_CLOUD_ROOT_FOLDER);
      if (sharedLegacyId) {
        this.resolvedRootFolderName = LEGACY_CLOUD_ROOT_FOLDER;
        this.gdriveRootFolderId = sharedLegacyId;
        this.config = { ...this.config, cachedRootFolderId: sharedLegacyId };
        return sharedLegacyId;
      }
      const createdId = await this.createGDriveFolder(DEFAULT_CLOUD_ROOT_FOLDER, 'root');
      this.resolvedRootFolderName = DEFAULT_CLOUD_ROOT_FOLDER;
      this.gdriveRootFolderId = createdId;
      this.config = { ...this.config, cachedRootFolderId: createdId };
      return createdId;
    }

    this.resolvedRootFolderName = requested;
    this.gdriveRootFolderId = await this.findOrCreateGDriveFolder(requested, 'root');
    this.config = { ...this.config, cachedRootFolderId: this.gdriveRootFolderId };
    return this.gdriveRootFolderId;
  }

  private async ensureGDriveBackupsFolder(): Promise<string> {
    if (this.gdriveBackupsFolderId) return this.gdriveBackupsFolderId;
    const rootId = await this.ensureGDriveRootFolder();
    this.gdriveBackupsFolderId = await this.findOrCreateGDriveFolder(BACKUPS_SUBDIR_NAME, rootId);
    return this.gdriveBackupsFolderId;
  }

  private async ensureGDriveMediasFolder(create: boolean): Promise<string | null> {
    if (this.gdriveMediasFolderId) return this.gdriveMediasFolderId;
    const rootId = await this.ensureGDriveRootFolder();
    const existing = await this.findExistingGDriveFolder(MEDIAS_SUBDIR_NAME, rootId);
    if (existing) {
      this.gdriveMediasFolderId = existing;
      return existing;
    }
    if (!create) return null;
    this.gdriveMediasFolderId = await this.createGDriveFolder(MEDIAS_SUBDIR_NAME, rootId);
    return this.gdriveMediasFolderId;
  }

  private recordGDriveRootFileItems(name: string, items: GoogleDriveFileItem[]): void {
    if (items.length === 0) {
      this.gdriveRootFileCache.delete(name);
      this.gdriveRootDuplicateNames.delete(name);
      return;
    }
    this.gdriveRootFileCache.set(name, items[0]);
    if (items.length > 1) {
      this.gdriveRootDuplicateNames.add(name);
    } else {
      this.gdriveRootDuplicateNames.delete(name);
    }
  }

  private async findGDriveFiles(name: string, parentId: string): Promise<GoogleDriveFileItem[]> {
    const q = `name = '${this.escapeGDriveQueryLiteral(name)}' and '${this.escapeGDriveQueryLiteral(parentId)}' in parents and trashed = false`;
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,size,modifiedTime)&orderBy=modifiedTime desc&pageSize=5&spaces=drive&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const resp = await this.cloudFetch(url);
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur recherche Google Drive sur "${name}" (HTTP ${resp.status}).`,
        'GDRIVE_FILE_SEARCH_FAILED',
        { statusCode: resp.status }
      );
    }
    const body = (await resp.json()) as { files?: GoogleDriveFileItem[] };
    const files = body.files ?? [];
    if (parentId === this.gdriveRootFolderId) {
      this.recordGDriveRootFileItems(name, files);
    }
    return files;
  }

  private async findGDriveFile(name: string, parentId: string): Promise<GoogleDriveFileItem | null> {
    const files = await this.findGDriveFiles(name, parentId);
    return files.length > 0 ? files[0] : null;
  }

  private async upsertGDriveFile(
    name: string,
    parentId: string,
    mimeType: string,
    payloadBytes: Uint8Array
  ): Promise<GoogleDriveFileItem> {
    const isRootJson = parentId === this.gdriveRootFolderId;
    const cachedSingle =
      isRootJson && !this.gdriveRootDuplicateNames.has(name)
        ? this.gdriveRootFileCache.get(name) ?? null
        : null;

    // Chemin rapide (1 seule requête PATCH directe) lorsque l'ID Google Drive est déjà en cache et sans doublon
    if (cachedSingle?.id) {
      const updateUrl = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(cachedSingle.id)}?uploadType=media&fields=id,name,size,modifiedTime&supportsAllDrives=true`;
      const fastResp = await this.cloudFetch(updateUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': mimeType },
        body: toExactArrayBuffer(payloadBytes),
      });
      if (fastResp.ok) {
        const updatedItem = (await fastResp.json()) as GoogleDriveFileItem;
        this.gdriveRootFileCache.set(name, updatedItem);
        return updatedItem;
      }
      if (fastResp.status !== 404) {
        throw new StorageEngineError(
          `Erreur mise à jour Google Drive "${name}" (HTTP ${fastResp.status}).`,
          'GDRIVE_UPDATE_FAILED',
          { statusCode: fastResp.status }
        );
      }
      this.gdriveRootFileCache.delete(name);
    }

    const existingList = await this.findGDriveFiles(name, parentId);
    const existing = existingList.length > 0 ? existingList[0] : null;
    if (existing) {
      const updateUrl = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media&fields=id,name,size,modifiedTime&supportsAllDrives=true`;
      const resp = await this.cloudFetch(updateUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': mimeType },
        body: toExactArrayBuffer(payloadBytes),
      });
      if (!resp.ok) {
        throw new StorageEngineError(
          `Erreur mise à jour Google Drive "${name}" (HTTP ${resp.status}).`,
          'GDRIVE_UPDATE_FAILED',
          { statusCode: resp.status }
        );
      }
      const updatedItem = (await resp.json()) as GoogleDriveFileItem;
      for (const staleDup of existingList.slice(1)) {
        if (staleDup.id && staleDup.id !== existing.id) {
          void this.cloudFetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(staleDup.id)}?supportsAllDrives=true`,
            { method: 'DELETE' }
          ).catch(() => {});
        }
      }
      if (isRootJson) {
        this.gdriveRootFileCache.set(name, updatedItem);
        this.gdriveRootDuplicateNames.delete(name);
      }
      return updatedItem;
    }

    const boundary = `mesagendas_${Date.now().toString(36)}`;
    const metaPart = new TextEncoder().encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify({ name, parents: [parentId] }) +
        `\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`
    );
    const endPart = new TextEncoder().encode(`\r\n--${boundary}--`);
    const multipart = new Uint8Array(metaPart.byteLength + payloadBytes.byteLength + endPart.byteLength);
    multipart.set(metaPart, 0);
    multipart.set(payloadBytes, metaPart.byteLength);
    multipart.set(endPart, metaPart.byteLength + payloadBytes.byteLength);

    const createUrl =
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime&supportsAllDrives=true';
    const resp = await this.cloudFetch(createUrl, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: toExactArrayBuffer(multipart),
    });
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur création Google Drive "${name}" (HTTP ${resp.status}).`,
        'GDRIVE_CREATE_FAILED',
        { statusCode: resp.status }
      );
    }
    const createdItem = (await resp.json()) as GoogleDriveFileItem;
    if (isRootJson) {
      this.gdriveRootFileCache.set(name, createdItem);
      this.gdriveRootDuplicateNames.delete(name);
    }
    return createdItem;
  }

  // ---- Implémentation Microsoft OneDrive Graph API v1.0 (personnelle + dossiers partagés collègues) ----

  private extractOneDriveTargetFromItemPayload(
    item: OneDriveItemPayload,
    fallbackFolderName: string,
    forceShared: boolean
  ): { target: OneDriveResolvedRootTarget; confirmedExisting: boolean } | null {
    if (!item || typeof item !== 'object') return null;

    if (item.remoteItem && typeof item.remoteItem === 'object') {
      const remoteDriveId = String(item.remoteItem.parentReference?.driveId ?? '').trim();
      const remoteItemId = String(item.remoteItem.id ?? '').trim();
      if (remoteDriveId && remoteItemId) {
        const folderName =
          String(item.name || item.remoteItem.name || fallbackFolderName).trim() ||
          fallbackFolderName;
        return {
          target: {
            kind: 'driveItem',
            driveId: remoteDriveId,
            itemId: remoteItemId,
            folderName,
            isShared: true,
          },
          confirmedExisting: true,
        };
      }
    }

    if (item.folder && typeof item.folder === 'object') {
      const folderName = String(item.name || fallbackFolderName).trim() || fallbackFolderName;
      const driveId = String(item.parentReference?.driveId ?? '').trim();
      const itemId = String(item.id ?? '').trim();
      if (driveId && itemId) {
        return {
          target: {
            kind: 'driveItem',
            driveId,
            itemId,
            folderName,
            isShared: forceShared,
          },
          confirmedExisting: true,
        };
      }
      return {
        target: {
          kind: 'meRootPath',
          folderName,
        },
        confirmedExisting: true,
      };
    }

    return null;
  }

  private async resolveExplicitOneDriveFolderSpec(
    rawInput: string
  ): Promise<OneDriveResolvedRootTarget | null> {
    const trimmed = String(rawInput ?? '').trim();
    if (!trimmed) return null;

    const graphPathMatch = /\/drives\/([^/?#\s]+)\/items\/([^/?#\s]+)/i.exec(trimmed);
    if (graphPathMatch) {
      const driveId = decodeURIComponent(graphPathMatch[1]);
      const itemId = decodeURIComponent(graphPathMatch[2]);
      const checkUrl = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(itemId)}?$select=id,name,folder,remoteItem,parentReference`;
      const resp = await this.cloudFetch(checkUrl);
      if (resp.ok) {
        const payload = (await resp.json()) as OneDriveItemPayload;
        const extracted = this.extractOneDriveTargetFromItemPayload(payload, itemId, true);
        if (extracted) return extracted.target;
      }
      return {
        kind: 'driveItem',
        driveId,
        itemId,
        folderName: itemId,
        isShared: true,
      };
    }

    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsedUrl = new URL(trimmed);
        const resid = String(
          parsedUrl.searchParams.get('resid') || parsedUrl.searchParams.get('id') || ''
        ).trim();
        const cid = String(parsedUrl.searchParams.get('cid') || '').trim();
        if (resid && resid.includes('!')) {
          const inferredDriveId = cid || resid.split('!')[0];
          if (inferredDriveId) {
            const directUrl = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(inferredDriveId)}/items/${encodeURIComponent(resid)}?$select=id,name,folder,remoteItem,parentReference`;
            const directResp = await this.cloudFetch(directUrl);
            if (directResp.ok) {
              const payload = (await directResp.json()) as OneDriveItemPayload;
              const extracted = this.extractOneDriveTargetFromItemPayload(payload, resid, true);
              if (extracted) return extracted.target;
              return {
                kind: 'driveItem',
                driveId: inferredDriveId,
                itemId: resid,
                folderName: String(payload.name || resid).trim(),
                isShared: true,
              };
            }
          }
        }

        const shareToken = encodeOneDriveShareUrlToken(trimmed);
        const shareUrl = `https://graph.microsoft.com/v1.0/shares/${shareToken}/driveItem?$select=id,name,folder,remoteItem,parentReference`;
        const shareResp = await this.cloudFetch(shareUrl);
        if (shareResp.ok) {
          const payload = (await shareResp.json()) as OneDriveItemPayload;
          const extracted = this.extractOneDriveTargetFromItemPayload(payload, 'OneDrivePartage', true);
          if (extracted) return extracted.target;
        }
        throw new StorageEngineError(
          `Impossible de résoudre le lien de dossier partagé Microsoft OneDrive (HTTP ${shareResp.status}).`,
          'ONEDRIVE_SHARED_FOLDER_NOT_FOUND',
          { statusCode: shareResp.status }
        );
      } catch (err) {
        if (err instanceof StorageEngineError) throw err;
      }
    }

    const cleanNoSlash = trimmed.replace(/^\/+|\/+$/g, '');
    if (cleanNoSlash.includes('!') && !cleanNoSlash.includes('/') && !cleanNoSlash.includes(' ')) {
      const lastBangIdx = cleanNoSlash.lastIndexOf('!');
      const leftPart = cleanNoSlash.slice(0, lastBangIdx).trim();
      const rightPart = cleanNoSlash.slice(lastBangIdx + 1).trim();
      if (leftPart && rightPart) {
        const candidatePairs: Array<{ driveId: string; itemId: string }> = [
          { driveId: leftPart, itemId: rightPart },
        ];
        if (/^[0-9A-Fa-f]{8,32}$/.test(leftPart) && /^\d+$/.test(rightPart)) {
          candidatePairs.unshift({ driveId: leftPart, itemId: `${leftPart}!${rightPart}` });
        }
        for (const pair of candidatePairs) {
          const probeUrl = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(pair.driveId)}/items/${encodeURIComponent(pair.itemId)}?$select=id,name,folder,remoteItem,parentReference`;
          const resp = await this.cloudFetch(probeUrl);
          if (resp.ok) {
            const payload = (await resp.json()) as OneDriveItemPayload;
            const extracted = this.extractOneDriveTargetFromItemPayload(
              payload,
              pair.itemId,
              true
            );
            if (extracted) return extracted.target;
            return {
              kind: 'driveItem',
              driveId: String(payload.parentReference?.driveId || pair.driveId).trim(),
              itemId: String(payload.id || pair.itemId).trim(),
              folderName: String(payload.name || pair.itemId).trim(),
              isShared: true,
            };
          }
        }
        return {
          kind: 'driveItem',
          driveId: leftPart,
          itemId: rightPart,
          folderName: rightPart,
          isShared: true,
        };
      }
    }

    return null;
  }

  private async probeOneDriveRootFolderByName(
    folderName: string
  ): Promise<{ target: OneDriveResolvedRootTarget; confirmedExisting: boolean } | null> {
    const checkUrl = `https://graph.microsoft.com/v1.0/me/drive/root:/${encodeURIComponent(folderName)}?$select=id,name,folder,remoteItem,parentReference`;
    const resp = await this.cloudFetch(checkUrl);
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur vérification dossier OneDrive "${folderName}" (HTTP ${resp.status}).`,
        'ONEDRIVE_FOLDER_SEARCH_FAILED',
        { statusCode: resp.status }
      );
    }
    let payload: OneDriveItemPayload = {};
    try {
      payload = (await resp.json()) as OneDriveItemPayload;
    } catch {
      payload = {};
    }
    return this.extractOneDriveTargetFromItemPayload(payload, folderName, false);
  }

  private async findOneDriveSharedWithMeFolder(
    candidateNames: string[]
  ): Promise<OneDriveResolvedRootTarget | null> {
    const items = await this.fetchAllOneDrivePagedItems<OneDriveItemPayload>(
      'https://graph.microsoft.com/v1.0/me/drive/sharedWithMe?$select=id,name,folder,remoteItem,parentReference',
      { allowNotFound: true }
    );
    if (!items || items.length === 0) return null;

    for (const wantedName of candidateNames) {
      const wantedLower = wantedName.trim().toLowerCase();
      for (const entry of items) {
        const entryName = String(entry.name || entry.remoteItem?.name || '').trim();
        if (!entryName || entryName.toLowerCase() !== wantedLower) continue;
        const isFolder = Boolean(
          (entry.folder && typeof entry.folder === 'object') ||
            (entry.remoteItem?.folder && typeof entry.remoteItem.folder === 'object')
        );
        if (!isFolder) continue;
        const extracted = this.extractOneDriveTargetFromItemPayload(entry, entryName, true);
        if (extracted && extracted.target.kind === 'driveItem') {
          return extracted.target;
        }
      }
    }
    return null;
  }

  private async resolveOneDriveRootTarget(): Promise<OneDriveResolvedRootTarget> {
    if (this.oneDriveRootTarget) {
      return this.oneDriveRootTarget;
    }

    const rawInput = this.getRawRequestedRootInput();
    const explicitTarget = await this.resolveExplicitOneDriveFolderSpec(rawInput);
    if (explicitTarget) {
      this.oneDriveRootTarget = explicitTarget;
      this.oneDriveRootFolderAlreadyExists = true;
      this.resolvedRootFolderName = explicitTarget.folderName;
      this.config = { ...this.config, cachedOneDriveRootTarget: { ...explicitTarget } };
      return explicitTarget;
    }

    const requested = this.getRequestedRootFolderName();
    if (requested === DEFAULT_CLOUD_ROOT_FOLDER) {
      const foundDefault = await this.probeOneDriveRootFolderByName(DEFAULT_CLOUD_ROOT_FOLDER);
      if (foundDefault) {
        this.oneDriveRootTarget = foundDefault.target;
        this.oneDriveRootFolderAlreadyExists = foundDefault.confirmedExisting;
        this.resolvedRootFolderName = foundDefault.target.folderName || DEFAULT_CLOUD_ROOT_FOLDER;
        this.config = { ...this.config, cachedOneDriveRootTarget: { ...foundDefault.target } };
        return foundDefault.target;
      }

      const foundLegacy = await this.probeOneDriveRootFolderByName(LEGACY_CLOUD_ROOT_FOLDER);
      if (foundLegacy) {
        this.oneDriveRootTarget = foundLegacy.target;
        this.oneDriveRootFolderAlreadyExists = foundLegacy.confirmedExisting;
        this.resolvedRootFolderName = foundLegacy.target.folderName || LEGACY_CLOUD_ROOT_FOLDER;
        this.config = { ...this.config, cachedOneDriveRootTarget: { ...foundLegacy.target } };
        return foundLegacy.target;
      }

      const sharedDefaultOrLegacy = await this.findOneDriveSharedWithMeFolder([
        DEFAULT_CLOUD_ROOT_FOLDER,
        LEGACY_CLOUD_ROOT_FOLDER,
      ]);
      if (sharedDefaultOrLegacy) {
        this.oneDriveRootTarget = sharedDefaultOrLegacy;
        this.oneDriveRootFolderAlreadyExists = true;
        this.resolvedRootFolderName = sharedDefaultOrLegacy.folderName;
        this.config = { ...this.config, cachedOneDriveRootTarget: { ...sharedDefaultOrLegacy } };
        return sharedDefaultOrLegacy;
      }

      const freshDefault: OneDriveResolvedRootTarget = {
        kind: 'meRootPath',
        folderName: DEFAULT_CLOUD_ROOT_FOLDER,
      };
      this.oneDriveRootTarget = freshDefault;
      this.oneDriveRootFolderAlreadyExists = false;
      this.resolvedRootFolderName = DEFAULT_CLOUD_ROOT_FOLDER;
      return freshDefault;
    }

    const foundNamed = await this.probeOneDriveRootFolderByName(requested);
    if (foundNamed) {
      this.oneDriveRootTarget = foundNamed.target;
      this.oneDriveRootFolderAlreadyExists = foundNamed.confirmedExisting;
      this.resolvedRootFolderName = foundNamed.target.folderName || requested;
      this.config = { ...this.config, cachedOneDriveRootTarget: { ...foundNamed.target } };
      return foundNamed.target;
    }

    const sharedNamed = await this.findOneDriveSharedWithMeFolder([requested]);
    if (sharedNamed) {
      this.oneDriveRootTarget = sharedNamed;
      this.oneDriveRootFolderAlreadyExists = true;
      this.resolvedRootFolderName = sharedNamed.folderName;
      this.config = { ...this.config, cachedOneDriveRootTarget: { ...sharedNamed } };
      return sharedNamed;
    }

    const freshNamed: OneDriveResolvedRootTarget = {
      kind: 'meRootPath',
      folderName: requested,
    };
    this.oneDriveRootTarget = freshNamed;
    this.oneDriveRootFolderAlreadyExists = false;
    this.resolvedRootFolderName = requested;
    return freshNamed;
  }

  private async getOneDriveRootChildrenCreateUrlAsync(): Promise<string> {
    const target = await this.resolveOneDriveRootTarget();
    if (target.kind === 'driveItem') {
      return `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(target.driveId)}/items/${encodeURIComponent(target.itemId)}/children`;
    }
    return `https://graph.microsoft.com/v1.0/me/drive/root:/${encodeURIComponent(target.folderName)}:/children`;
  }

  private async getOneDrivePathUrlAsync(relativeSubPath: string, suffix = ''): Promise<string> {
    const target = await this.resolveOneDriveRootTarget();
    const sub = relativeSubPath
      .split('/')
      .filter(Boolean)
      .map((s) => encodeURIComponent(s))
      .join('/');

    if (target.kind === 'driveItem') {
      const itemBase = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(target.driveId)}/items/${encodeURIComponent(target.itemId)}`;
      if (!sub) {
        if (suffix.startsWith(':/')) {
          return `${itemBase}/${suffix.slice(2)}`;
        }
        return `${itemBase}${suffix}`;
      }
      return `${itemBase}:/${sub}${suffix}`;
    }

    const rootName = encodeURIComponent(target.folderName);
    const fullPath = sub ? `${rootName}/${sub}` : rootName;
    return `https://graph.microsoft.com/v1.0/me/drive/root:/${fullPath}${suffix}`;
  }

  private async ensureOneDriveFolders(): Promise<void> {
    if (this.oneDriveFoldersEnsured) return;
    const target = await this.resolveOneDriveRootTarget();
    if (target.kind === 'meRootPath' && !this.oneDriveRootFolderAlreadyExists) {
      await this.ensureSingleOneDriveFolder(
        'https://graph.microsoft.com/v1.0/me/drive/root/children',
        target.folderName
      );
      this.oneDriveRootFolderAlreadyExists = true;
    }
    const rootChildrenUrl = await this.getOneDriveRootChildrenCreateUrlAsync();
    await this.ensureSingleOneDriveFolder(rootChildrenUrl, BACKUPS_SUBDIR_NAME);
    this.oneDriveFoldersEnsured = true;
  }

  private async ensureOneDriveMediasFolder(): Promise<void> {
    if (this.oneDriveMediasFolderEnsured) return;
    await this.ensureOneDriveFolders();
    const rootChildrenUrl = await this.getOneDriveRootChildrenCreateUrlAsync();
    await this.ensureSingleOneDriveFolder(rootChildrenUrl, MEDIAS_SUBDIR_NAME);
    this.oneDriveMediasFolderEnsured = true;
  }

  private async ensureSingleOneDriveFolder(
    parentChildrenUrl: string,
    folderName: string
  ): Promise<void> {
    const resp = await this.cloudFetch(parentChildrenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: folderName,
        folder: {},
        '@microsoft.graph.conflictBehavior': 'fail',
      }),
    });
    // 200 / 201 = créé, 409 = le dossier existe déjà
    if (resp.ok || resp.status === 409) return;
    throw new StorageEngineError(
      `Impossible d'initialiser le dossier OneDrive "${folderName}" (HTTP ${resp.status}).`,
      'ONEDRIVE_FOLDER_FAILED',
      { statusCode: resp.status }
    );
  }

  /**
   * Suit systématiquement la pagination `@odata.nextLink` de Microsoft Graph
   * (jusqu'à `MAX_ONEDRIVE_PAGINATION_PAGES` pages) pour ne jamais tronquer un répertoire > 200 éléments.
   */
  private async fetchAllOneDrivePagedItems<T>(
    initialUrl: string,
    options?: {
      allowNotFound?: boolean;
      errorCode?: string;
      errorLabel?: string;
      maxPages?: number;
    }
  ): Promise<T[] | null> {
    const maxPages = options?.maxPages ?? MAX_ONEDRIVE_PAGINATION_PAGES;
    const collected: T[] = [];
    let nextUrl: string | null = initialUrl;
    let pageCount = 0;

    while (nextUrl && pageCount < maxPages) {
      pageCount++;
      const resp = await this.cloudFetch(nextUrl);
      if (resp.status === 404 && options?.allowNotFound) {
        return pageCount === 1 ? [] : collected;
      }
      if (!resp.ok) {
        if (options?.errorCode) {
          throw new StorageEngineError(
            `${options.errorLabel || 'Erreur listage OneDrive'} (HTTP ${resp.status}).`,
            options.errorCode,
            { statusCode: resp.status }
          );
        }
        return pageCount === 1 ? null : collected;
      }

      const body = (await resp.json()) as {
        value?: T[];
        '@odata.nextLink'?: string;
      };
      if (Array.isArray(body.value)) {
        for (const item of body.value) {
          collected.push(item);
        }
      }
      const candidateNext =
        typeof body['@odata.nextLink'] === 'string' ? body['@odata.nextLink'].trim() : '';
      nextUrl = candidateNext || null;
    }

    return collected;
  }

  /**
   * Envoi fragmenté résiliable Microsoft Graph (`createUploadSession`) obligatoire au-delà de 3,8 Mo :
   * - `POST ...:/createUploadSession` avec `{"item": {"@microsoft.graph.conflictBehavior": "replace"}}`
   * - Envoi séquentiel par tranches exactes de `3_276_800` octets (10 × 320 KiB) avec `Content-Length`
   *   et `Content-Range: bytes start-end/total` SANS en-tête `Authorization` sur l'`uploadUrl` pré-signée
   *   Microsoft/Azure Blob afin d'éviter tout rejet CORS/401, avec jusqu'à 2 réessais sur erreur réseau ou `5xx`.
   */
  async uploadOneDriveLargePayloadViaSession(
    createSessionUrl: string,
    bytes: Uint8Array,
    mimeType = 'application/octet-stream'
  ): Promise<{ size?: number; lastModifiedDateTime?: string }> {
    const sessionResp = await this.cloudFetch(createSessionUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item: {
          '@microsoft.graph.conflictBehavior': 'replace',
        },
      }),
    });
    if (!sessionResp.ok) {
      throw new StorageEngineError(
        `Échec d'ouverture de session d'envoi fragmenté OneDrive (HTTP ${sessionResp.status}).`,
        'ONEDRIVE_UPLOAD_SESSION_FAILED',
        { statusCode: sessionResp.status }
      );
    }

    const sessionBody = (await sessionResp.json()) as { uploadUrl?: string };
    const uploadUrl = String(sessionBody.uploadUrl ?? '').trim();
    if (!uploadUrl) {
      throw new StorageEngineError(
        'Réponse createUploadSession OneDrive invalide (uploadUrl manquant).',
        'ONEDRIVE_UPLOAD_SESSION_INVALID'
      );
    }

    const total = bytes.byteLength;
    let finalMeta: { size?: number; lastModifiedDateTime?: string } = {};

    for (let start = 0; start < total; start += ONEDRIVE_UPLOAD_CHUNK_SIZE_BYTES) {
      const endExclusive = Math.min(start + ONEDRIVE_UPLOAD_CHUNK_SIZE_BYTES, total);
      const endInclusive = endExclusive - 1;
      const chunk = bytes.subarray(start, endExclusive);

      let chunkSucceeded = false;
      let lastChunkErr: unknown = null;

      for (let attempt = 0; attempt <= MAX_CLOUD_TRANSIENT_RETRIES; attempt++) {
        try {
          const chunkResp = await fetchWithNetworkGuard(
            uploadUrl,
            {
              method: 'PUT',
              headers: {
                'Content-Length': String(chunk.byteLength),
                'Content-Range': `bytes ${start}-${endInclusive}/${total}`,
                'Content-Type': mimeType,
              },
              body: toExactArrayBuffer(chunk),
            },
            60_000,
            0,
            { skipRateLimitRetry: true }
          );

          if (
            chunkResp.status === 429 ||
            chunkResp.status === 423 ||
            chunkResp.status >= 500
          ) {
            if (attempt < MAX_CLOUD_TRANSIENT_RETRIES) {
              await sleepCloudMs(computeCloudRetryDelayMs(chunkResp, attempt));
              continue;
            }
            throw new StorageEngineError(
              `Échec d'envoi d'une tranche OneDrive (${start}-${endInclusive}/${total}, HTTP ${chunkResp.status}).`,
              'ONEDRIVE_CHUNK_UPLOAD_FAILED',
              { statusCode: chunkResp.status, isNetworkError: true }
            );
          }

          if (!chunkResp.ok && chunkResp.status !== 202) {
            throw new StorageEngineError(
              `Rejet d'envoi fragmenté OneDrive (${start}-${endInclusive}/${total}, HTTP ${chunkResp.status}).`,
              'ONEDRIVE_CHUNK_UPLOAD_FAILED',
              { statusCode: chunkResp.status }
            );
          }

          if (chunkResp.status === 200 || chunkResp.status === 201) {
            const rawText = (await chunkResp.text()).trim();
            if (rawText) {
              try {
                finalMeta = JSON.parse(rawText) as typeof finalMeta;
              } catch {
                finalMeta = {};
              }
            }
          }
          chunkSucceeded = true;
          break;
        } catch (err) {
          lastChunkErr = err;
          const isRetryableNetwork =
            err instanceof StorageEngineError ? err.isNetworkError : true;
          if (isRetryableNetwork && attempt < MAX_CLOUD_TRANSIENT_RETRIES) {
            const fallbackDelay = (cloudTransientRetryDelaysMsForTests ?? [600, 1500])[attempt] ?? 600;
            await sleepCloudMs(fallbackDelay);
            continue;
          }
          throw err;
        }
      }

      if (!chunkSucceeded) {
        throw (
          lastChunkErr ??
          new StorageEngineError(
            'Échec d\'envoi fragmenté OneDrive.',
            'ONEDRIVE_CHUNK_UPLOAD_FAILED',
            { isNetworkError: true }
          )
        );
      }
    }

    return finalMeta;
  }

  private async writeOneDriveBinaryPayload(params: {
    relativeSubPath: string;
    bytes: Uint8Array;
    contentType: string;
    errorCode: string;
    errorLabel: string;
  }): Promise<{ size?: number; lastModifiedDateTime?: string }> {
    if (params.bytes.byteLength > ONEDRIVE_LARGE_UPLOAD_THRESHOLD_BYTES) {
      const sessionUrl = await this.getOneDrivePathUrlAsync(
        params.relativeSubPath,
        ':/createUploadSession'
      );
      return this.uploadOneDriveLargePayloadViaSession(
        sessionUrl,
        params.bytes,
        params.contentType
      );
    }

    const resp = await this.cloudFetch(
      await this.getOneDrivePathUrlAsync(params.relativeSubPath, ':/content'),
      {
        method: 'PUT',
        headers: { 'Content-Type': params.contentType },
        body: toExactArrayBuffer(params.bytes),
      }
    );
    if (!resp.ok) {
      throw new StorageEngineError(
        `${params.errorLabel} (HTTP ${resp.status}).`,
        params.errorCode,
        { statusCode: resp.status }
      );
    }
    const rawMeta = (await resp.text()).trim();
    if (!rawMeta) return {};
    try {
      return JSON.parse(rawMeta) as { size?: number; lastModifiedDateTime?: string };
    } catch {
      return {};
    }
  }

  // ---- Méthodes publiques StorageAdapter (Google Drive & OneDrive) ----

  async peekRemoteFileChanges(): Promise<Map<string, FileStatMeta> | null> {
    if (this.config.provider === 'gdrive') {
      const rootId = await this.ensureGDriveRootFolder();
      const q = `'${this.escapeGDriveQueryLiteral(rootId)}' in parents and trashed = false`;
      const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,size,modifiedTime)&orderBy=modifiedTime desc&pageSize=200&spaces=drive&supportsAllDrives=true&includeItemsFromAllDrives=true`;
      const resp = await this.cloudFetch(url);
      if (!resp.ok) return null;
      const body = (await resp.json()) as { files?: GoogleDriveFileItem[] };
      const grouped = new Map<string, GoogleDriveFileItem[]>();
      const groupedOps = new Map<string, GoogleDriveFileItem[]>();
      this.detectedConflictDuplicates.clear();
      this.knownOpsFiles.clear();
      for (const f of body.files ?? []) {
        const nm = String(f.name || '').trim();
        if (VALID_OPS_FILENAME_REGEX.test(nm)) {
          this.knownOpsFiles.add(nm);
          const opsArr = groupedOps.get(nm);
          if (opsArr) opsArr.push(f);
          else groupedOps.set(nm, [f]);
          continue;
        }
        if (VALID_JSON_FILENAME_REGEX.test(nm)) {
          const arr = grouped.get(nm);
          if (arr) arr.push(f);
          else grouped.set(nm, [f]);
          continue;
        }
        const conflictMeta = parseSyncConflictDuplicateFilename(nm);
        if (conflictMeta && f.id) {
          const dupMtime = f.modifiedTime ? Date.parse(f.modifiedTime) : null;
          this.detectedConflictDuplicates.set(`gdrive:${f.id}`, {
            id: `gdrive:${f.id}`,
            rawName: nm,
            canonicalFile: conflictMeta.canonicalFile,
            agendaId: conflictMeta.agendaId,
            mtimeMs: dupMtime !== null && Number.isFinite(dupMtime) ? dupMtime : null,
          });
        }
      }

      this.gdriveRootFileCache.clear();
      this.gdriveRootDuplicateNames.clear();
      for (const [opsNm, opsItems] of groupedOps.entries()) {
        this.recordGDriveRootFileItems(opsNm, opsItems);
      }
      const result = new Map<string, FileStatMeta>();
      for (const [nm, items] of grouped.entries()) {
        this.recordGDriveRootFileItems(nm, items);
        if (items.length > 1) {
          const sameNameAgMatch = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(nm);
          for (const extra of items.slice(1)) {
            if (!extra.id) continue;
            const extraMtime = extra.modifiedTime ? Date.parse(extra.modifiedTime) : null;
            this.detectedConflictDuplicates.set(`gdrive:${extra.id}`, {
              id: `gdrive:${extra.id}`,
              rawName: nm,
              canonicalFile: nm,
              agendaId: sameNameAgMatch ? sameNameAgMatch[1] : null,
              mtimeMs: extraMtime !== null && Number.isFinite(extraMtime) ? extraMtime : null,
            });
          }
        }
        const top = items[0];
        const mtimeMs = top.modifiedTime ? Date.parse(top.modifiedTime) : null;
        result.set(nm, {
          file: nm,
          exists: true,
          size: top.size ? Number(top.size) : 0,
          mtimeMs: mtimeMs !== null && Number.isFinite(mtimeMs) ? mtimeMs : null,
          mtimeIso: top.modifiedTime ?? null,
        });
      }
      this.rootDirScannedOnce = true;
      return result;
    }

    const initialChildrenUrl = await this.getOneDrivePathUrlAsync(
      '',
      ':/children?$select=id,name,size,lastModifiedDateTime'
    );
    const items = await this.fetchAllOneDrivePagedItems<{
      name?: string;
      size?: number;
      lastModifiedDateTime?: string;
    }>(initialChildrenUrl, { allowNotFound: false });
    if (!items) return null;

    this.detectedConflictDuplicates.clear();
    this.knownOpsFiles.clear();
    const result = new Map<string, FileStatMeta>();
    for (const item of items) {
      const nm = String(item.name || '').trim();
      const mtimeMs = item.lastModifiedDateTime ? Date.parse(item.lastModifiedDateTime) : null;
      if (VALID_OPS_FILENAME_REGEX.test(nm)) {
        this.knownOpsFiles.add(nm);
        continue;
      }
      if (VALID_JSON_FILENAME_REGEX.test(nm)) {
        result.set(nm, {
          file: nm,
          exists: true,
          size: item.size ?? 0,
          mtimeMs: mtimeMs !== null && Number.isFinite(mtimeMs) ? mtimeMs : null,
          mtimeIso: item.lastModifiedDateTime ?? null,
        });
        continue;
      }
      const conflictMeta = parseSyncConflictDuplicateFilename(nm);
      if (conflictMeta) {
        this.detectedConflictDuplicates.set(`onedrive:${nm}`, {
          id: `onedrive:${nm}`,
          rawName: nm,
          canonicalFile: conflictMeta.canonicalFile,
          agendaId: conflictMeta.agendaId,
          mtimeMs: mtimeMs !== null && Number.isFinite(mtimeMs) ? mtimeMs : null,
        });
      }
    }
    this.rootDirScannedOnce = true;
    return result;
  }

  hasDetectedConflictDuplicates(): boolean {
    return this.detectedConflictDuplicates.size > 0;
  }

  async listConflictDuplicateFiles(): Promise<ConflictDuplicateFileDescriptor[]> {
    await this.peekRemoteFileChanges();
    return Array.from(this.detectedConflictDuplicates.values()).map((d) => ({ ...d }));
  }

  async readConflictDuplicateFile(id: string): Promise<string | null> {
    if (this.config.provider === 'gdrive' && id.startsWith('gdrive:')) {
      const fileId = id.slice('gdrive:'.length);
      if (!fileId) return null;
      const resp = await this.cloudFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`
      );
      if (resp.status === 404 || !resp.ok) return null;
      return resp.text();
    }
    if (this.config.provider === 'onedrive' && id.startsWith('onedrive:')) {
      const rawName = id.slice('onedrive:'.length);
      if (!parseSyncConflictDuplicateFilename(rawName)) return null;
      const resp = await this.cloudFetch(await this.getOneDrivePathUrlAsync(rawName, ':/content'));
      if (resp.status === 404 || !resp.ok) return null;
      return resp.text();
    }
    return null;
  }

  async deleteConflictDuplicateFile(id: string): Promise<boolean> {
    this.detectedConflictDuplicates.delete(id);
    if (this.config.provider === 'gdrive' && id.startsWith('gdrive:')) {
      const fileId = id.slice('gdrive:'.length);
      if (!fileId) return false;
      const resp = await this.cloudFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
        { method: 'DELETE' }
      );
      return resp.ok || resp.status === 204 || resp.status === 404;
    }
    if (this.config.provider === 'onedrive' && id.startsWith('onedrive:')) {
      const rawName = id.slice('onedrive:'.length);
      if (!parseSyncConflictDuplicateFilename(rawName)) return false;
      const resp = await this.cloudFetch(await this.getOneDrivePathUrlAsync(rawName), {
        method: 'DELETE',
      });
      return resp.ok || resp.status === 204 || resp.status === 404;
    }
    return false;
  }

  async readJson<T = unknown>(filename: string): Promise<ReadJsonResult<T> | null> {
    const safeFile = assertValidJsonFilename(filename);

    if (this.config.provider === 'gdrive') {
      const rootId = await this.ensureGDriveRootFolder();
      let items: GoogleDriveFileItem[];
      const cachedItem = !this.gdriveRootDuplicateNames.has(safeFile)
        ? this.gdriveRootFileCache.get(safeFile)
        : undefined;
      if (cachedItem?.id) {
        items = [cachedItem];
      } else {
        items = await this.findGDriveFiles(safeFile, rootId);
      }
      if (items.length === 0) return null;

      let bestResult: ReadJsonResult<T> | null = null;
      let lastReadError: unknown = null;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const resp = await this.cloudFetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media&supportsAllDrives=true`
        );
        if (resp.status === 404) {
          if (cachedItem && items.length === 1) {
            this.gdriveRootFileCache.delete(safeFile);
            items = await this.findGDriveFiles(safeFile, rootId);
            i = -1;
          }
          continue;
        }
        if (!resp.ok) {
          lastReadError = new StorageEngineError(
            `Erreur téléchargement Google Drive "${safeFile}" (HTTP ${resp.status}).`,
            'GDRIVE_READ_FAILED',
            { statusCode: resp.status }
          );
          continue;
        }
        const text = await resp.text();
        try {
          const parsed = sanitizeAndParseStorageJson<T>(text, safeFile);
          if (parsed.empty) continue;
          const { revision, lastModified } = extractRevisionAndLastModified(parsed.data);
          const mtimeMs = item.modifiedTime ? Date.parse(item.modifiedTime) : null;
          const candidate: ReadJsonResult<T> = {
            data: parsed.data,
            stat: {
              file: safeFile,
              exists: true,
              size: item.size
                ? Number(item.size)
                : new TextEncoder().encode(parsed.cleanedText).byteLength,
              mtimeMs: mtimeMs !== null && Number.isFinite(mtimeMs) ? mtimeMs : null,
              mtimeIso: item.modifiedTime ?? null,
              ...(revision > 0 ? { revision } : {}),
              ...(lastModified ? { lastModified } : {}),
            },
          };
          if (
            !bestResult ||
            (candidate.stat.revision ?? 0) > (bestResult.stat.revision ?? 0) ||
            ((candidate.stat.revision ?? 0) === (bestResult.stat.revision ?? 0) &&
              (candidate.stat.lastModified || candidate.stat.mtimeIso || '') >
                (bestResult.stat.lastModified || bestResult.stat.mtimeIso || ''))
          ) {
            bestResult = candidate;
          }
        } catch (parseErr) {
          lastReadError = parseErr;
        }
      }
      if (bestResult) return bestResult;
      if (lastReadError) throw lastReadError;
      return null;
    }

    const resp = await this.cloudFetch(await this.getOneDrivePathUrlAsync(safeFile, ':/content'));
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur lecture OneDrive "${safeFile}" (HTTP ${resp.status}).`,
        'ONEDRIVE_READ_FAILED',
        { statusCode: resp.status }
      );
    }
    const text = await resp.text();
    const parsed = sanitizeAndParseStorageJson<T>(text, safeFile);
    if (parsed.empty) return null;
    const { revision, lastModified } = extractRevisionAndLastModified(parsed.data);
    return {
      data: parsed.data,
      stat: {
        file: safeFile,
        exists: true,
        size: new TextEncoder().encode(parsed.cleanedText).byteLength,
        mtimeMs: lastModified ? Date.parse(lastModified) : null,
        mtimeIso: lastModified || null,
        ...(revision > 0 ? { revision } : {}),
        ...(lastModified ? { lastModified } : {}),
      },
    };
  }

  async listAgendaJsonFiles(): Promise<string[]> {
    const peeked = await this.peekRemoteFileChanges();
    if (!peeked) return [];
    const unique = new Set<string>();
    for (const nm of peeked.keys()) {
      if (/^agenda_[a-zA-Z0-9_-]{1,80}\.json$/.test(nm)) unique.add(nm);
    }
    return Array.from(unique).sort();
  }

  async writeJson(filename: string, data: unknown): Promise<FileStatMeta> {
    const safeFile = assertValidJsonFilename(filename);
    const serialized = serializeVerifiedStorageJson(data, safeFile, true);
    const bytes = new TextEncoder().encode(serialized);
    const { revision, lastModified } = extractRevisionAndLastModified(data);

    if (this.config.provider === 'gdrive') {
      const rootId = await this.ensureGDriveRootFolder();
      const saved = await this.upsertGDriveFile(safeFile, rootId, 'application/json', bytes);
      const mtimeMs = saved.modifiedTime ? Date.parse(saved.modifiedTime) : Date.now();
      return {
        file: safeFile,
        exists: true,
        size: saved.size ? Number(saved.size) : bytes.byteLength,
        mtimeMs,
        mtimeIso: saved.modifiedTime ?? new Date(mtimeMs).toISOString(),
        ...(revision > 0 ? { revision } : {}),
        ...(lastModified ? { lastModified } : {}),
      };
    }

    await this.ensureOneDriveFolders();
    const meta = await this.writeOneDriveBinaryPayload({
      relativeSubPath: safeFile,
      bytes,
      contentType: 'application/json; charset=utf-8',
      errorCode: 'ONEDRIVE_WRITE_FAILED',
      errorLabel: `Erreur écriture OneDrive "${safeFile}"`,
    });
    const mtimeMs = meta.lastModifiedDateTime ? Date.parse(meta.lastModifiedDateTime) : Date.now();
    return {
      file: safeFile,
      exists: true,
      size: meta.size ?? bytes.byteLength,
      mtimeMs,
      mtimeIso: meta.lastModifiedDateTime ?? new Date(mtimeMs).toISOString(),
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
    if (this.config.provider === 'gdrive') {
      const rootId = await this.ensureGDriveRootFolder();
      const cached = !this.gdriveRootDuplicateNames.has(safeFile)
        ? this.gdriveRootFileCache.get(safeFile)
        : undefined;
      const existing = cached ?? (await this.findGDriveFile(safeFile, rootId));
      this.gdriveRootFileCache.delete(safeFile);
      this.gdriveRootDuplicateNames.delete(safeFile);
      if (!existing) return false;
      const resp = await this.cloudFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existing.id)}?supportsAllDrives=true`,
        { method: 'DELETE' }
      );
      return resp.ok || resp.status === 204;
    }

    const resp = await this.cloudFetch(await this.getOneDrivePathUrlAsync(safeFile), {
      method: 'DELETE',
    });
    if (resp.status === 404) return false;
    return resp.ok || resp.status === 204;
  }

  async statJson(filename: string): Promise<FileStatMeta | null> {
    const safeFile = assertValidJsonFilename(filename);
    if (this.config.provider === 'gdrive') {
      const rootId = await this.ensureGDriveRootFolder();
      const item = await this.findGDriveFile(safeFile, rootId);
      if (!item) return null;
      const mtimeMs = item.modifiedTime ? Date.parse(item.modifiedTime) : null;
      return {
        file: safeFile,
        exists: true,
        size: item.size ? Number(item.size) : 0,
        mtimeMs,
        mtimeIso: item.modifiedTime ?? null,
      };
    }

    const resp = await this.cloudFetch(
      await this.getOneDrivePathUrlAsync(safeFile, '?$select=id,name,size,lastModifiedDateTime')
    );
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur stat OneDrive "${safeFile}" (HTTP ${resp.status}).`,
        'ONEDRIVE_STAT_FAILED',
        { statusCode: resp.status }
      );
    }
    const meta = (await resp.json()) as { size?: number; lastModifiedDateTime?: string };
    const mtimeMs = meta.lastModifiedDateTime ? Date.parse(meta.lastModifiedDateTime) : null;
    return {
      file: safeFile,
      exists: true,
      size: meta.size ?? 0,
      mtimeMs,
      mtimeIso: meta.lastModifiedDateTime ?? null,
    };
  }

  async writeBackupZip(filename: string, bytes: Uint8Array): Promise<BackupFileMeta> {
    const safeZip = assertValidBackupFilename(filename);
    if (this.config.provider === 'gdrive') {
      const backupsId = await this.ensureGDriveBackupsFolder();
      const saved = await this.upsertGDriveFile(safeZip, backupsId, 'application/zip', bytes);
      const mtimeMs = saved.modifiedTime ? Date.parse(saved.modifiedTime) : Date.now();
      return {
        file: safeZip,
        size: saved.size ? Number(saved.size) : bytes.byteLength,
        mtimeMs,
        mtimeIso: saved.modifiedTime ?? new Date(mtimeMs).toISOString(),
      };
    }

    await this.ensureOneDriveFolders();
    const meta = await this.writeOneDriveBinaryPayload({
      relativeSubPath: `${BACKUPS_SUBDIR_NAME}/${safeZip}`,
      bytes,
      contentType: 'application/zip',
      errorCode: 'ONEDRIVE_WRITE_BACKUP_FAILED',
      errorLabel: `Erreur sauvegarde OneDrive "${safeZip}"`,
    });
    const mtimeMs = meta.lastModifiedDateTime ? Date.parse(meta.lastModifiedDateTime) : Date.now();
    return {
      file: safeZip,
      size: meta.size ?? bytes.byteLength,
      mtimeMs,
      mtimeIso: meta.lastModifiedDateTime ?? new Date(mtimeMs).toISOString(),
    };
  }

  async readBackupZip(filename: string): Promise<Uint8Array | null> {
    const safeZip = assertValidBackupFilename(filename);
    if (this.config.provider === 'gdrive') {
      const backupsId = await this.ensureGDriveBackupsFolder();
      const item = await this.findGDriveFile(safeZip, backupsId);
      if (!item) return null;
      const resp = await this.cloudFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media&supportsAllDrives=true`
      );
      if (resp.status === 404) return null;
      if (!resp.ok) {
        throw new StorageEngineError(
          `Erreur téléchargement sauvegarde Google Drive "${safeZip}" (HTTP ${resp.status}).`,
          'GDRIVE_READ_BACKUP_FAILED',
          { statusCode: resp.status }
        );
      }
      return new Uint8Array(await resp.arrayBuffer());
    }

    const resp = await this.cloudFetch(
      await this.getOneDrivePathUrlAsync(`${BACKUPS_SUBDIR_NAME}/${safeZip}`, ':/content')
    );
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur téléchargement sauvegarde OneDrive "${safeZip}" (HTTP ${resp.status}).`,
        'ONEDRIVE_READ_BACKUP_FAILED',
        { statusCode: resp.status }
      );
    }
    return new Uint8Array(await resp.arrayBuffer());
  }

  async listBackups(): Promise<BackupFileMeta[]> {
    if (this.config.provider === 'gdrive') {
      const backupsId = await this.ensureGDriveBackupsFolder();
      const q = `'${this.escapeGDriveQueryLiteral(backupsId)}' in parents and trashed = false`;
      const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,size,modifiedTime)&orderBy=modifiedTime desc&pageSize=200&spaces=drive&supportsAllDrives=true&includeItemsFromAllDrives=true`;
      const resp = await this.cloudFetch(url);
      if (!resp.ok) {
        throw new StorageEngineError(
          `Erreur listage sauvegardes Google Drive (HTTP ${resp.status}).`,
          'GDRIVE_LIST_BACKUPS_FAILED',
          { statusCode: resp.status }
        );
      }
      const body = (await resp.json()) as { files?: GoogleDriveFileItem[] };
      return (body.files ?? [])
        .filter((f) => VALID_BACKUP_FILENAME_REGEX.test(f.name))
        .map((f) => {
          const mtimeMs = f.modifiedTime ? Date.parse(f.modifiedTime) : 0;
          return {
            file: f.name,
            size: f.size ? Number(f.size) : 0,
            mtimeMs,
            mtimeIso: f.modifiedTime ?? new Date(mtimeMs).toISOString(),
          };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs || b.file.localeCompare(a.file));
    }

    const initialBackupsUrl = await this.getOneDrivePathUrlAsync(
      BACKUPS_SUBDIR_NAME,
      ':/children?$select=id,name,size,lastModifiedDateTime'
    );
    const items =
      (await this.fetchAllOneDrivePagedItems<{
        name: string;
        size?: number;
        lastModifiedDateTime?: string;
      }>(initialBackupsUrl, {
        allowNotFound: true,
        errorCode: 'ONEDRIVE_LIST_BACKUPS_FAILED',
        errorLabel: 'Erreur listage sauvegardes OneDrive',
      })) ?? [];

    return items
      .filter((item) => VALID_BACKUP_FILENAME_REGEX.test(item.name))
      .map((item) => {
        const mtimeMs = item.lastModifiedDateTime ? Date.parse(item.lastModifiedDateTime) : 0;
        return {
          file: item.name,
          size: item.size ?? 0,
          mtimeMs,
          mtimeIso: item.lastModifiedDateTime ?? new Date(mtimeMs).toISOString(),
        };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.file.localeCompare(a.file));
  }

  async deleteBackup(filename: string): Promise<boolean> {
    const safeZip = assertValidBackupFilename(filename);
    if (this.config.provider === 'gdrive') {
      const backupsId = await this.ensureGDriveBackupsFolder();
      const existing = await this.findGDriveFile(safeZip, backupsId);
      if (!existing) return false;
      const resp = await this.cloudFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existing.id)}?supportsAllDrives=true`,
        { method: 'DELETE' }
      );
      return resp.ok || resp.status === 204;
    }

    const resp = await this.cloudFetch(
      await this.getOneDrivePathUrlAsync(`${BACKUPS_SUBDIR_NAME}/${safeZip}`),
      { method: 'DELETE' }
    );
    if (resp.status === 404) return false;
    return resp.ok || resp.status === 204;
  }

  async hasMediaFile(filename: string): Promise<boolean> {
    const safeMedia = assertValidMediaFilename(filename);
    if (this.knownMediaFiles.has(safeMedia)) return true;

    if (this.config.provider === 'gdrive') {
      const mediasId = await this.ensureGDriveMediasFolder(false);
      if (!mediasId) return false;
      const item = await this.findGDriveFile(safeMedia, mediasId);
      if (item && Number(item.size ?? 1) > 0) {
        this.knownMediaFiles.add(safeMedia);
        return true;
      }
      return false;
    }

    const resp = await this.cloudFetch(
      await this.getOneDrivePathUrlAsync(`${MEDIAS_SUBDIR_NAME}/${safeMedia}`, '?$select=id,name,size')
    );
    if (resp.status === 404 || !resp.ok) return false;
    const meta = (await resp.json()) as { size?: number };
    if ((meta.size ?? 1) > 0) {
      this.knownMediaFiles.add(safeMedia);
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
    if (sha256Hex(bytes) !== safeMedia.slice(0, 64).toLowerCase()) {
      throw new StorageEngineError(
        `Intégrité média refusée : empreinte SHA-256 incohérente pour « ${safeMedia} ».`,
        'INVALID_WRITE_PAYLOAD'
      );
    }
    if (await this.hasMediaFile(safeMedia)) {
      return { file: safeMedia, size: bytes.byteLength, skippedExisting: true };
    }

    const contentType = extToSafeMediaMimeType(safeMedia, mimeType);
    if (this.config.provider === 'gdrive') {
      const mediasId = (await this.ensureGDriveMediasFolder(true))!;
      const saved = await this.upsertGDriveFile(safeMedia, mediasId, contentType, bytes);
      this.knownMediaFiles.add(safeMedia);
      return {
        file: safeMedia,
        size: saved.size ? Number(saved.size) : bytes.byteLength,
        skippedExisting: false,
      };
    }

    await this.ensureOneDriveMediasFolder();
    await this.writeOneDriveBinaryPayload({
      relativeSubPath: `${MEDIAS_SUBDIR_NAME}/${safeMedia}`,
      bytes,
      contentType,
      errorCode: 'ONEDRIVE_WRITE_MEDIA_FAILED',
      errorLabel: `Erreur écriture média OneDrive "${safeMedia}"`,
    });
    this.knownMediaFiles.add(safeMedia);
    return { file: safeMedia, size: bytes.byteLength, skippedExisting: false };
  }

  async writeMediaBlob(
    filename: string,
    bytes: Uint8Array,
    mimeType?: string
  ): Promise<{ file: string; size: number; skippedExisting?: boolean }> {
    return this.writeMediaFile(filename, bytes, mimeType);
  }

  async readMediaFile(filename: string): Promise<Uint8Array | null> {
    const safeMedia = assertValidMediaFilename(filename);
    if (this.config.provider === 'gdrive') {
      const mediasId = await this.ensureGDriveMediasFolder(false);
      if (!mediasId) return null;
      const item = await this.findGDriveFile(safeMedia, mediasId);
      if (!item) return null;
      const resp = await this.cloudFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media&supportsAllDrives=true`
      );
      if (resp.status === 404 || !resp.ok) return null;
      const out = new Uint8Array(await resp.arrayBuffer());
      if (out.byteLength > 0) this.knownMediaFiles.add(safeMedia);
      return out;
    }

    const resp = await this.cloudFetch(
      await this.getOneDrivePathUrlAsync(`${MEDIAS_SUBDIR_NAME}/${safeMedia}`, ':/content')
    );
    if (resp.status === 404 || !resp.ok) return null;
    const out = new Uint8Array(await resp.arrayBuffer());
    if (out.byteLength > 0) this.knownMediaFiles.add(safeMedia);
    return out;
  }

  async listMediaFiles(): Promise<string[]> {
    if (this.config.provider === 'gdrive') {
      const mediasId = await this.ensureGDriveMediasFolder(false);
      if (!mediasId) return [];
      const q = `'${this.escapeGDriveQueryLiteral(mediasId)}' in parents and trashed = false`;
      const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(name)&pageSize=500&spaces=drive&supportsAllDrives=true&includeItemsFromAllDrives=true`;
      const resp = await this.cloudFetch(url);
      if (!resp.ok) return [];
      const body = (await resp.json()) as { files?: Array<{ name?: string }> };
      const files = (body.files ?? [])
        .map((f) => String(f.name || '').trim().toLowerCase())
        .filter((f) => VALID_MEDIA_FILENAME_REGEX.test(f));
      for (const f of files) this.knownMediaFiles.add(f);
      return files.sort();
    }

    const initialMediasUrl = await this.getOneDrivePathUrlAsync(
      MEDIAS_SUBDIR_NAME,
      ':/children?$select=name'
    );
    const items = await this.fetchAllOneDrivePagedItems<{ name?: string }>(initialMediasUrl, {
      allowNotFound: true,
    });
    if (!items) return [];
    const files = items
      .map((item) => String(item.name || '').trim().toLowerCase())
      .filter((f) => VALID_MEDIA_FILENAME_REGEX.test(f));
    for (const f of files) this.knownMediaFiles.add(f);
    return files.sort();
  }

  async readOpsLog<T = unknown>(
    opsFilename: string,
    options?: { probeDisk?: boolean }
  ): Promise<T | null> {
    const safeOps = assertValidOpsFilename(opsFilename);
    if (!options?.probeDisk && this.rootDirScannedOnce && !this.knownOpsFiles.has(safeOps)) {
      return null;
    }
    if (this.config.provider === 'gdrive') {
      const rootId = await this.ensureGDriveRootFolder();
      const cached = !this.gdriveRootDuplicateNames.has(safeOps)
        ? this.gdriveRootFileCache.get(safeOps)
        : undefined;
      const item = cached ?? (await this.findGDriveFile(safeOps, rootId));
      if (!item) {
        this.knownOpsFiles.delete(safeOps);
        return null;
      }
      const resp = await this.cloudFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media&supportsAllDrives=true`
      );
      if (resp.status === 404 || !resp.ok) {
        this.gdriveRootFileCache.delete(safeOps);
        this.knownOpsFiles.delete(safeOps);
        return null;
      }
      const text = await resp.text();
      try {
        const parsed = sanitizeAndParseStorageJson<T>(text, safeOps);
        if (parsed.empty) return null;
        this.knownOpsFiles.add(safeOps);
        return parsed.data;
      } catch {
        return null;
      }
    }

    const resp = await this.cloudFetch(await this.getOneDrivePathUrlAsync(safeOps, ':/content'));
    if (resp.status === 404 || !resp.ok) {
      this.knownOpsFiles.delete(safeOps);
      return null;
    }
    const text = await resp.text();
    try {
      const parsed = sanitizeAndParseStorageJson<T>(text, safeOps);
      if (parsed.empty) return null;
      this.knownOpsFiles.add(safeOps);
      return parsed.data;
    } catch {
      return null;
    }
  }

  async writeOpsLog(opsFilename: string, data: unknown): Promise<FileStatMeta> {
    const safeOps = assertValidOpsFilename(opsFilename);
    const serialized = serializeVerifiedStorageJson(data, safeOps, false);
    const bytes = new TextEncoder().encode(serialized);
    const { revision, lastModified } = extractRevisionAndLastModified(data);

    if (this.config.provider === 'gdrive') {
      const rootId = await this.ensureGDriveRootFolder();
      const saved = await this.upsertGDriveFile(safeOps, rootId, 'application/json', bytes);
      this.knownOpsFiles.add(safeOps);
      const mtimeMs = saved.modifiedTime ? Date.parse(saved.modifiedTime) : Date.now();
      return {
        file: safeOps,
        exists: true,
        size: saved.size ? Number(saved.size) : bytes.byteLength,
        mtimeMs,
        mtimeIso: saved.modifiedTime ?? new Date(mtimeMs).toISOString(),
        ...(revision > 0 ? { revision } : {}),
        ...(lastModified ? { lastModified } : {}),
      };
    }

    await this.ensureOneDriveFolders();
    const meta = await this.writeOneDriveBinaryPayload({
      relativeSubPath: safeOps,
      bytes,
      contentType: 'application/json; charset=utf-8',
      errorCode: 'ONEDRIVE_WRITE_OPS_FAILED',
      errorLabel: `Erreur écriture OneDrive "${safeOps}"`,
    });
    this.knownOpsFiles.add(safeOps);
    const nowMs = meta.lastModifiedDateTime ? Date.parse(meta.lastModifiedDateTime) : Date.now();
    return {
      file: safeOps,
      exists: true,
      size: meta.size ?? bytes.byteLength,
      mtimeMs: nowMs,
      mtimeIso: meta.lastModifiedDateTime ?? new Date(nowMs).toISOString(),
      ...(revision > 0 ? { revision } : {}),
      ...(lastModified ? { lastModified } : {}),
    };
  }

  async deleteOpsLog(opsFilename: string): Promise<boolean> {
    const safeOps = assertValidOpsFilename(opsFilename);
    this.knownOpsFiles.delete(safeOps);
    if (this.config.provider === 'gdrive') {
      const rootId = await this.ensureGDriveRootFolder();
      const cached = !this.gdriveRootDuplicateNames.has(safeOps)
        ? this.gdriveRootFileCache.get(safeOps)
        : undefined;
      const existing = cached ?? (await this.findGDriveFile(safeOps, rootId));
      this.gdriveRootFileCache.delete(safeOps);
      this.gdriveRootDuplicateNames.delete(safeOps);
      if (!existing) return false;
      const resp = await this.cloudFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existing.id)}?supportsAllDrives=true`,
        { method: 'DELETE' }
      );
      return resp.ok || resp.status === 204;
    }

    const resp = await this.cloudFetch(await this.getOneDrivePathUrlAsync(safeOps), {
      method: 'DELETE',
    });
    if (resp.status === 404) return false;
    return resp.ok || resp.status === 204;
  }
}
