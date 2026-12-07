/**
 * @file src/storage/ioAndSync/httpAdapters.ts
 * @description Pôle 3 (Lecture, Écriture Atomique & Synchronisation) — Implémentations HTTP/WebDAV
 * de `StorageAdapter` :
 * - Mode 3 (`php`)    : Passerelle `storage_bridge.php` avec jeton Bearer (`Authorization: Bearer ...`).
 * - Mode 4 (`webdav`) : Serveur WebDAV standard sans script (`GET`, `PUT`, `DELETE`, `MKCOL`, `PROPFIND`).
 */

import {
  base64ToBytes,
  bytesToBase64,
  encodeUtf8BasicAuth,
  fetchWithNetworkGuard,
  toExactArrayBuffer,
} from '../connection/idbAndConnectionHelpers.ts';
import {
  BACKUPS_SUBDIR_NAME,
  MEDIAS_SUBDIR_NAME,
  StorageEngineError,
  VALID_BACKUP_FILENAME_REGEX,
  VALID_MEDIA_FILENAME_REGEX,
  type BackupFileMeta,
  type ConflictDuplicateFileDescriptor,
  type FileStatMeta,
  type PhpConnectionConfig,
  type ReadJsonResult,
  type StorageAdapter,
  type StorageMode,
  type WebDavConnectionConfig,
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
  verifyPayloadSha256IfPresent,
} from './jsonIntegrityAndFilenames.ts';
import { extToSafeMediaMimeType } from './mediaAndFastOpsLog.ts';

// ----------------------------------------------------------------------------
// MODE 3 : `php` — Serveur web avec script `storage_bridge.php`
// ----------------------------------------------------------------------------

export class PhpBridgeStorageAdapter implements StorageAdapter {
  readonly mode: StorageMode = 'php';
  readonly isRemoteNetworkAdapter = true;
  private readonly config: PhpConnectionConfig;
  private readonly knownMediaFiles = new Set<string>();
  private legacyBridgeNoMedia = false;
  private legacyBridgeNoOps = false;

  constructor(config: PhpConnectionConfig) {
    this.config = config;
  }

  private getEndpointUrl(queryParams?: Record<string, string>): string {
    const base = String(this.config.bridgeUrl ?? '').trim();
    if (!base) {
      throw new StorageEngineError('URL de storage_bridge.php manquante.', 'PHP_URL_MISSING');
    }
    if (!queryParams || Object.keys(queryParams).length === 0) {
      return base;
    }
    const sep = base.includes('?') ? '&' : '?';
    const qs = new URLSearchParams(queryParams).toString();
    return `${base}${sep}${qs}`;
  }

  private getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
    const token = String(this.config.bearerToken ?? '').trim();
    if (!token) {
      throw new StorageEngineError('Jeton Bearer PHP manquant.', 'PHP_TOKEN_MISSING');
    }
    return {
      Authorization: `Bearer ${token}`,
      ...extra,
    };
  }

  async isReady(): Promise<boolean> {
    const resp = await fetchWithNetworkGuard(this.getEndpointUrl({ action: 'ping' }), {
      method: 'GET',
      headers: this.getAuthHeaders({ Accept: 'application/json' }),
    });
    if (resp.status === 401 || resp.status === 403) {
      throw new StorageEngineError(
        'Jeton d\'authentification storage_bridge.php refusé.',
        'PHP_AUTH_REJECTED',
        { statusCode: resp.status }
      );
    }
    return resp.ok;
  }

  private async parsePhpJsonResponse(
    resp: Response,
    contextLabel: string
  ): Promise<Record<string, unknown>> {
    const rawText = await resp.text();
    const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\u0000+/g, '').trim();
    if (!cleaned) {
      throw new StorageEngineError(
        `Réponse vide du serveur PHP lors de ${contextLabel} (HTTP ${resp.status}). Vérifiez l'URL et les permissions d'écriture de storage_bridge.php.`,
        'PHP_EMPTY_RESPONSE',
        { statusCode: resp.status }
      );
    }
    try {
      return JSON.parse(cleaned) as Record<string, unknown>;
    } catch {
      throw new StorageEngineError(
        `Réponse non-JSON reçue de storage_bridge.php lors de ${contextLabel} (HTTP ${resp.status}). Vérifiez que le serveur exécute bien PHP.`,
        'PHP_INVALID_JSON_RESPONSE',
        { statusCode: resp.status }
      );
    }
  }

  async readJson<T = unknown>(filename: string): Promise<ReadJsonResult<T> | null> {
    const safeFile = assertValidJsonFilename(filename);
    const resp = await fetchWithNetworkGuard(
      this.getEndpointUrl({ action: 'read', file: safeFile }),
      {
        method: 'GET',
        headers: this.getAuthHeaders({ Accept: 'application/json' }),
      }
    );
    if (resp.status === 404) return null;
    const payload = await this.parsePhpJsonResponse(resp, `la lecture de ${safeFile}`);
    if (!resp.ok || !payload.ok) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP lecture (${resp.status}).`),
        String(payload.error ?? 'PHP_READ_ERROR'),
        { statusCode: resp.status }
      );
    }
    if (payload.data === null || payload.data === undefined) return null;
    let data: T;
    if (typeof payload.data === 'string') {
      const parsed = sanitizeAndParseStorageJson<T>(payload.data, safeFile);
      if (parsed.empty) return null;
      data = parsed.data;
    } else if (typeof payload.data === 'object') {
      verifyPayloadSha256IfPresent(payload.data, safeFile);
      data = payload.data as T;
    } else {
      throw new StorageEngineError(
        `Le fichier « ${safeFile} » renvoyé par le serveur PHP est incomplet ou endommagé.`,
        'CORRUPT_JSON_FILE'
      );
    }
    const { revision, lastModified } = extractRevisionAndLastModified(data);
    const mtimeSec = typeof payload.mtime === 'number' ? payload.mtime : null;
    const mtimeMs =
      typeof payload.mtimeMs === 'number'
        ? payload.mtimeMs
        : mtimeSec !== null
          ? mtimeSec * 1000
          : null;
    return {
      data,
      stat: {
        file: safeFile,
        exists: true,
        size: Number(payload.size ?? 0),
        mtimeMs,
        mtimeIso: typeof payload.mtimeIso === 'string' ? payload.mtimeIso : null,
        ...(revision > 0 ? { revision } : {}),
        ...(lastModified ? { lastModified } : {}),
      },
    };
  }

  async writeJson(filename: string, data: unknown): Promise<FileStatMeta> {
    const safeFile = assertValidJsonFilename(filename);
    const stampedData =
      data && typeof data === 'object' && !Array.isArray(data) ? attachPayloadSha256(data) : data;
    serializeVerifiedStorageJson(stampedData, safeFile, false);
    const resp = await fetchWithNetworkGuard(this.getEndpointUrl(), {
      method: 'POST',
      headers: this.getAuthHeaders({
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
      body: JSON.stringify({
        action: 'write',
        file: safeFile,
        data: stampedData,
      }),
    });
    const payload = await this.parsePhpJsonResponse(resp, `l'écriture de ${safeFile}`);
    if (!resp.ok || !payload.ok) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP écriture (${resp.status}).`),
        String(payload.error ?? 'PHP_WRITE_ERROR'),
        { statusCode: resp.status }
      );
    }
    const { revision, lastModified } = extractRevisionAndLastModified(stampedData);
    return {
      file: safeFile,
      exists: true,
      size: Number(payload.size ?? 0),
      mtimeMs: typeof payload.mtimeMs === 'number' ? payload.mtimeMs : Date.now(),
      mtimeIso: typeof payload.mtimeIso === 'string' ? payload.mtimeIso : new Date().toISOString(),
      ...(revision > 0 ? { revision } : {}),
      ...(lastModified ? { lastModified } : {}),
    };
  }

  async deleteJson(filename: string): Promise<boolean> {
    const safeFile = assertValidJsonFilename(filename);
    const resp = await fetchWithNetworkGuard(this.getEndpointUrl(), {
      method: 'POST',
      headers: this.getAuthHeaders({
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
      body: JSON.stringify({ action: 'delete', file: safeFile }),
    });
    const payload = await this.parsePhpJsonResponse(resp, `la suppression de ${safeFile}`);
    if (!resp.ok || !payload.ok) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP suppression (${resp.status}).`),
        String(payload.error ?? 'PHP_DELETE_ERROR'),
        { statusCode: resp.status }
      );
    }
    return Boolean(payload.deleted);
  }

  async statJson(filename: string): Promise<FileStatMeta | null> {
    const safeFile = assertValidJsonFilename(filename);
    const resp = await fetchWithNetworkGuard(
      this.getEndpointUrl({ action: 'stat', file: safeFile }),
      {
        method: 'GET',
        headers: this.getAuthHeaders({ Accept: 'application/json' }),
      }
    );
    const payload = await this.parsePhpJsonResponse(resp, `la vérification de ${safeFile}`);
    if (!resp.ok || !payload.ok) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP stat (${resp.status}).`),
        String(payload.error ?? 'PHP_STAT_ERROR'),
        { statusCode: resp.status }
      );
    }
    if (!payload.exists) return null;
    return {
      file: safeFile,
      exists: true,
      size: Number(payload.size ?? 0),
      mtimeMs: typeof payload.mtimeMs === 'number' ? payload.mtimeMs : null,
      mtimeIso: typeof payload.mtimeIso === 'string' ? payload.mtimeIso : null,
      ...(typeof payload.revision === 'number' ? { revision: payload.revision } : {}),
      ...(typeof payload.lastModified === 'string' ? { lastModified: payload.lastModified } : {}),
    };
  }

  async writeBackupZip(filename: string, bytes: Uint8Array): Promise<BackupFileMeta> {
    const safeZip = assertValidBackupFilename(filename);
    const resp = await fetchWithNetworkGuard(this.getEndpointUrl(), {
      method: 'POST',
      headers: this.getAuthHeaders({
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
      body: JSON.stringify({
        action: 'writeBinary',
        file: safeZip,
        dataBase64: bytesToBase64(bytes),
      }),
    });
    const payload = await this.parsePhpJsonResponse(resp, `la sauvegarde ${safeZip}`);
    if (!resp.ok || !payload.ok) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP writeBinary (${resp.status}).`),
        String(payload.error ?? 'PHP_WRITE_BACKUP_ERROR'),
        { statusCode: resp.status }
      );
    }
    const mtimeMs = typeof payload.mtimeMs === 'number' ? payload.mtimeMs : Date.now();
    return {
      file: safeZip,
      size: Number(payload.size ?? bytes.byteLength),
      mtimeMs,
      mtimeIso: typeof payload.mtimeIso === 'string' ? payload.mtimeIso : new Date(mtimeMs).toISOString(),
    };
  }

  async readBackupZip(filename: string): Promise<Uint8Array | null> {
    const safeZip = assertValidBackupFilename(filename);
    const resp = await fetchWithNetworkGuard(
      this.getEndpointUrl({ action: 'readBinary', file: safeZip, format: 'base64' }),
      {
        method: 'GET',
        headers: this.getAuthHeaders({ Accept: 'application/json' }),
      }
    );
    if (resp.status === 404) return null;
    const payload = await this.parsePhpJsonResponse(resp, `le téléchargement de ${safeZip}`);
    if (!resp.ok || !payload.ok || typeof payload.dataBase64 !== 'string') {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP readBinary (${resp.status}).`),
        String(payload.error ?? 'PHP_READ_BACKUP_ERROR'),
        { statusCode: resp.status }
      );
    }
    return base64ToBytes(payload.dataBase64);
  }

  async listBackups(): Promise<BackupFileMeta[]> {
    const resp = await fetchWithNetworkGuard(
      this.getEndpointUrl({ action: 'listBackups' }),
      {
        method: 'GET',
        headers: this.getAuthHeaders({ Accept: 'application/json' }),
      }
    );
    const payload = await this.parsePhpJsonResponse(resp, 'le listage des sauvegardes');
    if (!resp.ok || !payload.ok || !Array.isArray(payload.backups)) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP listBackups (${resp.status}).`),
        String(payload.error ?? 'PHP_LIST_BACKUPS_ERROR'),
        { statusCode: resp.status }
      );
    }
    return payload.backups
      .map((raw) => {
        const rec = raw as Record<string, unknown>;
        const mtimeMs =
          typeof rec.mtimeMs === 'number'
            ? rec.mtimeMs
            : typeof rec.mtime === 'number'
              ? rec.mtime * 1000
              : 0;
        return {
          file: String(rec.file ?? ''),
          size: Number(rec.size ?? 0),
          mtimeMs,
          mtimeIso: typeof rec.mtimeIso === 'string' ? rec.mtimeIso : new Date(mtimeMs).toISOString(),
        };
      })
      .filter((item) => VALID_BACKUP_FILENAME_REGEX.test(item.file))
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.file.localeCompare(a.file));
  }

  async deleteBackup(filename: string): Promise<boolean> {
    const safeZip = assertValidBackupFilename(filename);
    const resp = await fetchWithNetworkGuard(this.getEndpointUrl(), {
      method: 'POST',
      headers: this.getAuthHeaders({
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
      body: JSON.stringify({ action: 'deleteBackup', file: safeZip }),
    });
    const payload = await this.parsePhpJsonResponse(resp, `la suppression de ${safeZip}`);
    if (!resp.ok || !payload.ok) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP deleteBackup (${resp.status}).`),
        String(payload.error ?? 'PHP_DELETE_BACKUP_ERROR'),
        { statusCode: resp.status }
      );
    }
    return Boolean(payload.deleted);
  }

  async hasMediaFile(filename: string): Promise<boolean> {
    const safeMedia = assertValidMediaFilename(filename);
    if (this.knownMediaFiles.has(safeMedia)) return true;
    if (this.legacyBridgeNoMedia) {
      throw new StorageEngineError(
        'Passerelle PHP ancienne sans support medias/.',
        'PHP_MEDIA_UNSUPPORTED'
      );
    }
    const resp = await fetchWithNetworkGuard(
      this.getEndpointUrl({ action: 'headMedia', file: safeMedia }),
      {
        method: 'GET',
        headers: this.getAuthHeaders({ Accept: 'application/json' }),
      }
    );
    const payload = await this.parsePhpJsonResponse(resp, `la vérification du média ${safeMedia}`);
    if (payload.error === 'UNKNOWN_ACTION') {
      this.legacyBridgeNoMedia = true;
      throw new StorageEngineError(
        'Passerelle PHP ancienne sans support medias/.',
        'PHP_MEDIA_UNSUPPORTED'
      );
    }
    if (!resp.ok || !payload.ok) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP headMedia (${resp.status}).`),
        String(payload.error ?? 'PHP_HEAD_MEDIA_ERROR'),
        { statusCode: resp.status }
      );
    }
    const exists = Boolean(payload.exists) && Number(payload.size ?? 0) > 0;
    if (exists) {
      this.knownMediaFiles.add(safeMedia);
    }
    return exists;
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
    if (sha256Hex(bytes) !== safeMedia.slice(0, 64).toLowerCase()) {
      throw new StorageEngineError(
        `Intégrité média refusée : empreinte SHA-256 incohérente pour « ${safeMedia} ».`,
        'INVALID_WRITE_PAYLOAD'
      );
    }
    if (this.knownMediaFiles.has(safeMedia)) {
      return { file: safeMedia, size: bytes.byteLength, skippedExisting: true };
    }
    const resp = await fetchWithNetworkGuard(this.getEndpointUrl(), {
      method: 'POST',
      headers: this.getAuthHeaders({
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
      body: JSON.stringify({
        action: 'writeMedia',
        file: safeMedia,
        dataBase64: bytesToBase64(bytes),
      }),
    });
    const payload = await this.parsePhpJsonResponse(resp, `l'écriture du média ${safeMedia}`);
    if (payload.error === 'UNKNOWN_ACTION') {
      this.legacyBridgeNoMedia = true;
      throw new StorageEngineError(
        'Passerelle PHP ancienne sans support medias/.',
        'PHP_MEDIA_UNSUPPORTED'
      );
    }
    if (!resp.ok || !payload.ok) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP writeMedia (${resp.status}).`),
        String(payload.error ?? 'PHP_WRITE_MEDIA_ERROR'),
        { statusCode: resp.status }
      );
    }
    this.knownMediaFiles.add(safeMedia);
    return {
      file: safeMedia,
      size: Number(payload.size ?? bytes.byteLength),
      skippedExisting: Boolean(payload.skippedExisting),
    };
  }

  async readMediaFile(filename: string): Promise<Uint8Array | null> {
    const safeMedia = assertValidMediaFilename(filename);
    if (this.legacyBridgeNoMedia) return null;
    const resp = await fetchWithNetworkGuard(
      this.getEndpointUrl({ action: 'readMedia', file: safeMedia, format: 'base64' }),
      {
        method: 'GET',
        headers: this.getAuthHeaders({ Accept: 'application/json' }),
      }
    );
    if (resp.status === 404) return null;
    const payload = await this.parsePhpJsonResponse(resp, `la lecture du média ${safeMedia}`);
    if (payload.error === 'UNKNOWN_ACTION') {
      this.legacyBridgeNoMedia = true;
      return null;
    }
    if (!resp.ok || !payload.ok || typeof payload.dataBase64 !== 'string') {
      return null;
    }
    const out = base64ToBytes(payload.dataBase64);
    if (out.byteLength > 0) {
      this.knownMediaFiles.add(safeMedia);
    }
    return out;
  }

  async listMediaFiles(): Promise<string[]> {
    if (this.legacyBridgeNoMedia) return [];
    const resp = await fetchWithNetworkGuard(this.getEndpointUrl({ action: 'listMedias' }), {
      method: 'GET',
      headers: this.getAuthHeaders({ Accept: 'application/json' }),
    });
    const payload = await this.parsePhpJsonResponse(resp, 'le listage des médias');
    if (payload.error === 'UNKNOWN_ACTION') {
      this.legacyBridgeNoMedia = true;
      return [];
    }
    if (!resp.ok || !payload.ok || !Array.isArray(payload.files)) {
      return [];
    }
    const files = payload.files
      .map((f) => String(f || '').trim().toLowerCase())
      .filter((f) => VALID_MEDIA_FILENAME_REGEX.test(f));
    for (const f of files) this.knownMediaFiles.add(f);
    return files.sort();
  }

  async readOpsLog<T = unknown>(opsFilename: string): Promise<T | null> {
    const safeOps = assertValidOpsFilename(opsFilename);
    if (this.legacyBridgeNoOps) return null;
    const resp = await fetchWithNetworkGuard(
      this.getEndpointUrl({ action: 'readOps', file: safeOps }),
      {
        method: 'GET',
        headers: this.getAuthHeaders({ Accept: 'application/json' }),
      }
    );
    if (resp.status === 404) return null;
    const payload = await this.parsePhpJsonResponse(resp, `la lecture de ${safeOps}`);
    if (payload.error === 'UNKNOWN_ACTION') {
      this.legacyBridgeNoOps = true;
      return null;
    }
    if (!resp.ok || !payload.ok || !payload.data || typeof payload.data !== 'object') {
      return null;
    }
    try {
      verifyPayloadSha256IfPresent(payload.data, safeOps);
      return payload.data as T;
    } catch {
      return null;
    }
  }

  async writeOpsLog(opsFilename: string, data: unknown): Promise<FileStatMeta> {
    const safeOps = assertValidOpsFilename(opsFilename);
    if (this.legacyBridgeNoOps) {
      throw new StorageEngineError(
        'Passerelle PHP ancienne sans support .ops.json.',
        'PHP_OPS_UNSUPPORTED'
      );
    }
    const stamped =
      data && typeof data === 'object' && !Array.isArray(data) ? attachPayloadSha256(data) : data;
    serializeVerifiedStorageJson(stamped, safeOps, false);
    const resp = await fetchWithNetworkGuard(this.getEndpointUrl(), {
      method: 'POST',
      headers: this.getAuthHeaders({
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
      body: JSON.stringify({
        action: 'writeOps',
        file: safeOps,
        data: stamped,
      }),
    });
    const payload = await this.parsePhpJsonResponse(resp, `l'écriture de ${safeOps}`);
    if (payload.error === 'UNKNOWN_ACTION') {
      this.legacyBridgeNoOps = true;
      throw new StorageEngineError(
        'Passerelle PHP ancienne sans support .ops.json.',
        'PHP_OPS_UNSUPPORTED'
      );
    }
    if (!resp.ok || !payload.ok) {
      throw new StorageEngineError(
        String(payload.message ?? `Erreur PHP writeOps (${resp.status}).`),
        String(payload.error ?? 'PHP_WRITE_OPS_ERROR'),
        { statusCode: resp.status }
      );
    }
    const { revision, lastModified } = extractRevisionAndLastModified(stamped);
    return {
      file: safeOps,
      exists: true,
      size: Number(payload.size ?? 0),
      mtimeMs: typeof payload.mtimeMs === 'number' ? payload.mtimeMs : Date.now(),
      mtimeIso: typeof payload.mtimeIso === 'string' ? payload.mtimeIso : new Date().toISOString(),
      ...(revision > 0 ? { revision } : {}),
      ...(lastModified ? { lastModified } : {}),
    };
  }

  async deleteOpsLog(opsFilename: string): Promise<boolean> {
    const safeOps = assertValidOpsFilename(opsFilename);
    if (this.legacyBridgeNoOps) return false;
    const resp = await fetchWithNetworkGuard(this.getEndpointUrl(), {
      method: 'POST',
      headers: this.getAuthHeaders({
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
      body: JSON.stringify({ action: 'deleteOps', file: safeOps }),
    });
    if (resp.status === 404) return false;
    const payload = await this.parsePhpJsonResponse(resp, `la suppression de ${safeOps}`);
    if (payload.error === 'UNKNOWN_ACTION') {
      this.legacyBridgeNoOps = true;
      return false;
    }
    return Boolean(payload.ok && payload.deleted);
  }
}

// ----------------------------------------------------------------------------
// MODE 4 : `webdav` — Serveur Web sans script (`GET`, `PUT`, `DELETE`, `MKCOL`, `PROPFIND`)
// ----------------------------------------------------------------------------

export class WebDavStorageAdapter implements StorageAdapter {
  readonly mode: StorageMode = 'webdav';
  readonly isRemoteNetworkAdapter = true;
  private readonly config: WebDavConnectionConfig;
  private backupsDirCreated = false;
  private mediasDirCreated = false;
  private readonly knownMediaFiles = new Set<string>();

  constructor(config: WebDavConnectionConfig) {
    this.config = config;
  }

  private getBaseUrl(): string {
    const trimmed = String(this.config.baseUrl ?? '').trim().replace(/\/+$/, '');
    if (!trimmed) {
      throw new StorageEngineError('URL WebDAV manquante.', 'WEBDAV_URL_MISSING');
    }
    return trimmed;
  }

  private buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
    let authValue: string;
    if (this.config.authType === 'bearer') {
      const token = String(this.config.bearerToken ?? '').trim();
      if (!token) {
        throw new StorageEngineError('Jeton Bearer WebDAV manquant.', 'WEBDAV_TOKEN_MISSING');
      }
      authValue = `Bearer ${token}`;
    } else {
      const user = String(this.config.username ?? '');
      const pass = String(this.config.password ?? '');
      authValue = encodeUtf8BasicAuth(user, pass);
    }
    return {
      Authorization: authValue,
      ...extra,
    };
  }

  async isReady(): Promise<boolean> {
    const resp = await fetchWithNetworkGuard(`${this.getBaseUrl()}/`, {
      method: 'PROPFIND',
      headers: this.buildAuthHeaders({ Depth: '0' }),
    });
    if (resp.status === 401 || resp.status === 403) {
      throw new StorageEngineError(
        'Identifiants WebDAV refusés par le serveur.',
        'WEBDAV_AUTH_REJECTED',
        { statusCode: resp.status }
      );
    }
    return resp.ok || resp.status === 207;
  }

  private async ensureBackupsCollection(): Promise<void> {
    if (this.backupsDirCreated) return;
    const url = `${this.getBaseUrl()}/${BACKUPS_SUBDIR_NAME}/`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'MKCOL',
      headers: this.buildAuthHeaders(),
    });
    // 201 Created, 405 Method Not Allowed (existe déjà), 200/301 : tous valides
    if (resp.ok || resp.status === 201 || resp.status === 405 || resp.status === 301) {
      this.backupsDirCreated = true;
      return;
    }
    throw new StorageEngineError(
      `Impossible de créer le dossier WebDAV /backups/ (HTTP ${resp.status}).`,
      'WEBDAV_MKCOL_FAILED',
      { statusCode: resp.status }
    );
  }

  private async ensureMediasCollection(): Promise<void> {
    if (this.mediasDirCreated) return;
    const url = `${this.getBaseUrl()}/${MEDIAS_SUBDIR_NAME}/`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'MKCOL',
      headers: this.buildAuthHeaders(),
    });
    if (resp.ok || resp.status === 201 || resp.status === 405 || resp.status === 301) {
      this.mediasDirCreated = true;
      return;
    }
    throw new StorageEngineError(
      `Impossible de créer le dossier WebDAV /medias/ (HTTP ${resp.status}).`,
      'WEBDAV_MKCOL_MEDIAS_FAILED',
      { statusCode: resp.status }
    );
  }

  async readJson<T = unknown>(filename: string): Promise<ReadJsonResult<T> | null> {
    const safeFile = assertValidJsonFilename(filename);
    const url = `${this.getBaseUrl()}/${encodeURIComponent(safeFile)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'GET',
      headers: this.buildAuthHeaders({ Accept: 'application/json' }),
    });
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur lecture WebDAV sur ${safeFile} (HTTP ${resp.status}).`,
        'WEBDAV_READ_FAILED',
        { statusCode: resp.status }
      );
    }
    const text = await resp.text();
    const parsed = sanitizeAndParseStorageJson<T>(text, safeFile);
    if (parsed.empty) return null;
    const { revision, lastModified } = extractRevisionAndLastModified(parsed.data);
    const lastModHeader = resp.headers.get('Last-Modified');
    const parsedMtime = lastModHeader ? Date.parse(lastModHeader) : NaN;
    const mtimeMs = Number.isFinite(parsedMtime) ? parsedMtime : null;
    return {
      data: parsed.data,
      stat: {
        file: safeFile,
        exists: true,
        size: new TextEncoder().encode(parsed.cleanedText).byteLength,
        mtimeMs,
        mtimeIso: mtimeMs !== null ? new Date(mtimeMs).toISOString() : null,
        ...(revision > 0 ? { revision } : {}),
        ...(lastModified ? { lastModified } : {}),
      },
    };
  }

  async listAgendaJsonFiles(): Promise<string[]> {
    const url = `${this.getBaseUrl()}/`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PROPFIND',
      headers: this.buildAuthHeaders({ Depth: '1' }),
    });
    if (!resp.ok && resp.status !== 207) return [];
    const xml = await resp.text();
    return parseWebDavMultistatusXml(xml)
      .filter((entry) => !entry.isCollection && /^agenda_[a-zA-Z0-9_-]{1,80}\.json$/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  }

  async listConflictDuplicateFiles(): Promise<ConflictDuplicateFileDescriptor[]> {
    const url = `${this.getBaseUrl()}/`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PROPFIND',
      headers: this.buildAuthHeaders({ Depth: '1' }),
    });
    if (!resp.ok && resp.status !== 207) return [];
    const xml = await resp.text();
    const conflicts: ConflictDuplicateFileDescriptor[] = [];
    for (const entry of parseWebDavMultistatusXml(xml)) {
      if (entry.isCollection) continue;
      const meta = parseSyncConflictDuplicateFilename(entry.name);
      if (!meta) continue;
      conflicts.push({
        id: `webdav:${entry.name}`,
        rawName: entry.name,
        canonicalFile: meta.canonicalFile,
        agendaId: meta.agendaId,
        mtimeMs: entry.mtimeMs || null,
      });
    }
    return conflicts;
  }

  async readConflictDuplicateFile(id: string): Promise<string | null> {
    if (!id.startsWith('webdav:')) return null;
    const rawName = id.slice('webdav:'.length);
    if (!parseSyncConflictDuplicateFilename(rawName)) return null;
    const url = `${this.getBaseUrl()}/${encodeURIComponent(rawName)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'GET',
      headers: this.buildAuthHeaders({ Accept: 'application/json' }),
    });
    if (resp.status === 404 || !resp.ok) return null;
    return resp.text();
  }

  async deleteConflictDuplicateFile(id: string): Promise<boolean> {
    if (!id.startsWith('webdav:')) return false;
    const rawName = id.slice('webdav:'.length);
    if (!parseSyncConflictDuplicateFilename(rawName)) return false;
    const url = `${this.getBaseUrl()}/${encodeURIComponent(rawName)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'DELETE',
      headers: this.buildAuthHeaders(),
    });
    return resp.ok || resp.status === 204 || resp.status === 404;
  }

  async writeJson(filename: string, data: unknown): Promise<FileStatMeta> {
    const safeFile = assertValidJsonFilename(filename);
    const url = `${this.getBaseUrl()}/${encodeURIComponent(safeFile)}`;
    const serialized = serializeVerifiedStorageJson(data, safeFile, true);
    const bytes = new TextEncoder().encode(serialized);
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PUT',
      headers: this.buildAuthHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
      body: serialized,
    });
    if (!resp.ok && resp.status !== 201 && resp.status !== 204) {
      throw new StorageEngineError(
        `Erreur écriture WebDAV sur ${safeFile} (HTTP ${resp.status}).`,
        'WEBDAV_WRITE_FAILED',
        { statusCode: resp.status }
      );
    }
    const nowMs = Date.now();
    const { revision, lastModified } = extractRevisionAndLastModified(data);
    return {
      file: safeFile,
      exists: true,
      size: bytes.byteLength,
      mtimeMs: nowMs,
      mtimeIso: new Date(nowMs).toISOString(),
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
    const url = `${this.getBaseUrl()}/${encodeURIComponent(safeFile)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'DELETE',
      headers: this.buildAuthHeaders(),
    });
    if (resp.status === 404) return false;
    if (!resp.ok && resp.status !== 204) {
      throw new StorageEngineError(
        `Erreur suppression WebDAV sur ${safeFile} (HTTP ${resp.status}).`,
        'WEBDAV_DELETE_FAILED',
        { statusCode: resp.status }
      );
    }
    return true;
  }

  async statJson(filename: string): Promise<FileStatMeta | null> {
    const safeFile = assertValidJsonFilename(filename);
    const url = `${this.getBaseUrl()}/${encodeURIComponent(safeFile)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PROPFIND',
      headers: this.buildAuthHeaders({ Depth: '0' }),
    });
    if (resp.status === 404) return null;
    if (!resp.ok && resp.status !== 207) {
      throw new StorageEngineError(
        `Erreur PROPFIND WebDAV sur ${safeFile} (HTTP ${resp.status}).`,
        'WEBDAV_STAT_FAILED',
        { statusCode: resp.status }
      );
    }
    const xml = await resp.text();
    const parsedEntries = parseWebDavMultistatusXml(xml);
    const first = parsedEntries[0];
    return {
      file: safeFile,
      exists: true,
      size: first?.size ?? 0,
      mtimeMs: first?.mtimeMs ?? null,
      mtimeIso: first?.mtimeMs ? new Date(first.mtimeMs).toISOString() : null,
    };
  }

  async writeBackupZip(filename: string, bytes: Uint8Array): Promise<BackupFileMeta> {
    const safeZip = assertValidBackupFilename(filename);
    await this.ensureBackupsCollection();
    const url = `${this.getBaseUrl()}/${BACKUPS_SUBDIR_NAME}/${encodeURIComponent(safeZip)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PUT',
      headers: this.buildAuthHeaders({ 'Content-Type': 'application/zip' }),
      body: toExactArrayBuffer(bytes),
    });
    if (!resp.ok && resp.status !== 201 && resp.status !== 204) {
      throw new StorageEngineError(
        `Erreur écriture sauvegarde WebDAV ${safeZip} (HTTP ${resp.status}).`,
        'WEBDAV_WRITE_BACKUP_FAILED',
        { statusCode: resp.status }
      );
    }
    const nowMs = Date.now();
    return {
      file: safeZip,
      size: bytes.byteLength,
      mtimeMs: nowMs,
      mtimeIso: new Date(nowMs).toISOString(),
    };
  }

  async readBackupZip(filename: string): Promise<Uint8Array | null> {
    const safeZip = assertValidBackupFilename(filename);
    const url = `${this.getBaseUrl()}/${BACKUPS_SUBDIR_NAME}/${encodeURIComponent(safeZip)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'GET',
      headers: this.buildAuthHeaders({ Accept: 'application/zip, application/octet-stream' }),
    });
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur lecture sauvegarde WebDAV ${safeZip} (HTTP ${resp.status}).`,
        'WEBDAV_READ_BACKUP_FAILED',
        { statusCode: resp.status }
      );
    }
    const buf = await resp.arrayBuffer();
    return new Uint8Array(buf);
  }

  async listBackups(): Promise<BackupFileMeta[]> {
    const url = `${this.getBaseUrl()}/${BACKUPS_SUBDIR_NAME}/`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PROPFIND',
      headers: this.buildAuthHeaders({ Depth: '1' }),
    });
    if (resp.status === 404) return [];
    if (!resp.ok && resp.status !== 207) {
      throw new StorageEngineError(
        `Erreur listage sauvegardes WebDAV (HTTP ${resp.status}).`,
        'WEBDAV_LIST_BACKUPS_FAILED',
        { statusCode: resp.status }
      );
    }
    const xml = await resp.text();
    return parseWebDavMultistatusXml(xml)
      .filter((entry) => !entry.isCollection && VALID_BACKUP_FILENAME_REGEX.test(entry.name))
      .map((entry) => ({
        file: entry.name,
        size: entry.size,
        mtimeMs: entry.mtimeMs || 0,
        mtimeIso: new Date(entry.mtimeMs || 0).toISOString(),
      }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.file.localeCompare(a.file));
  }

  async deleteBackup(filename: string): Promise<boolean> {
    const safeZip = assertValidBackupFilename(filename);
    const url = `${this.getBaseUrl()}/${BACKUPS_SUBDIR_NAME}/${encodeURIComponent(safeZip)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'DELETE',
      headers: this.buildAuthHeaders(),
    });
    if (resp.status === 404) return false;
    if (!resp.ok && resp.status !== 204) {
      throw new StorageEngineError(
        `Erreur suppression sauvegarde WebDAV ${safeZip} (HTTP ${resp.status}).`,
        'WEBDAV_DELETE_BACKUP_FAILED',
        { statusCode: resp.status }
      );
    }
    return true;
  }

  async hasMediaFile(filename: string): Promise<boolean> {
    const safeMedia = assertValidMediaFilename(filename);
    if (this.knownMediaFiles.has(safeMedia)) return true;
    const url = `${this.getBaseUrl()}/${MEDIAS_SUBDIR_NAME}/${encodeURIComponent(safeMedia)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PROPFIND',
      headers: this.buildAuthHeaders({ Depth: '0' }),
    });
    if (resp.status === 404) return false;
    if (resp.ok || resp.status === 207) {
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
    await this.ensureMediasCollection();
    const url = `${this.getBaseUrl()}/${MEDIAS_SUBDIR_NAME}/${encodeURIComponent(safeMedia)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PUT',
      headers: this.buildAuthHeaders({
        'Content-Type': extToSafeMediaMimeType(safeMedia, mimeType),
      }),
      body: toExactArrayBuffer(bytes),
    });
    if (!resp.ok && resp.status !== 201 && resp.status !== 204) {
      throw new StorageEngineError(
        `Erreur écriture média WebDAV ${safeMedia} (HTTP ${resp.status}).`,
        'WEBDAV_WRITE_MEDIA_FAILED',
        { statusCode: resp.status }
      );
    }
    this.knownMediaFiles.add(safeMedia);
    return { file: safeMedia, size: bytes.byteLength, skippedExisting: false };
  }

  async readMediaFile(filename: string): Promise<Uint8Array | null> {
    const safeMedia = assertValidMediaFilename(filename);
    const url = `${this.getBaseUrl()}/${MEDIAS_SUBDIR_NAME}/${encodeURIComponent(safeMedia)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'GET',
      headers: this.buildAuthHeaders({ Accept: 'application/octet-stream, */*' }),
    });
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new StorageEngineError(
        `Erreur lecture média WebDAV ${safeMedia} (HTTP ${resp.status}).`,
        'WEBDAV_READ_MEDIA_FAILED',
        { statusCode: resp.status }
      );
    }
    const out = new Uint8Array(await resp.arrayBuffer());
    if (out.byteLength > 0) {
      this.knownMediaFiles.add(safeMedia);
    }
    return out;
  }

  async listMediaFiles(): Promise<string[]> {
    const url = `${this.getBaseUrl()}/${MEDIAS_SUBDIR_NAME}/`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PROPFIND',
      headers: this.buildAuthHeaders({ Depth: '1' }),
    });
    if (resp.status === 404) return [];
    if (!resp.ok && resp.status !== 207) return [];
    const xml = await resp.text();
    const files = parseWebDavMultistatusXml(xml)
      .filter((e) => !e.isCollection && VALID_MEDIA_FILENAME_REGEX.test(e.name.toLowerCase()))
      .map((e) => e.name.toLowerCase());
    for (const f of files) this.knownMediaFiles.add(f);
    return files.sort();
  }

  async readOpsLog<T = unknown>(opsFilename: string): Promise<T | null> {
    const safeOps = assertValidOpsFilename(opsFilename);
    const url = `${this.getBaseUrl()}/${encodeURIComponent(safeOps)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'GET',
      headers: this.buildAuthHeaders({ Accept: 'application/json' }),
    });
    if (resp.status === 404 || !resp.ok) return null;
    const text = await resp.text();
    try {
      const parsed = sanitizeAndParseStorageJson<T>(text, safeOps);
      return parsed.empty ? null : parsed.data;
    } catch {
      return null;
    }
  }

  async writeOpsLog(opsFilename: string, data: unknown): Promise<FileStatMeta> {
    const safeOps = assertValidOpsFilename(opsFilename);
    const url = `${this.getBaseUrl()}/${encodeURIComponent(safeOps)}`;
    const serialized = serializeVerifiedStorageJson(data, safeOps, false);
    const bytes = new TextEncoder().encode(serialized);
    const resp = await fetchWithNetworkGuard(url, {
      method: 'PUT',
      headers: this.buildAuthHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
      body: serialized,
    });
    if (!resp.ok && resp.status !== 201 && resp.status !== 204) {
      throw new StorageEngineError(
        `Erreur écriture WebDAV sur ${safeOps} (HTTP ${resp.status}).`,
        'WEBDAV_WRITE_OPS_FAILED',
        { statusCode: resp.status }
      );
    }
    const nowMs = Date.now();
    const { revision, lastModified } = extractRevisionAndLastModified(data);
    return {
      file: safeOps,
      exists: true,
      size: bytes.byteLength,
      mtimeMs: nowMs,
      mtimeIso: new Date(nowMs).toISOString(),
      ...(revision > 0 ? { revision } : {}),
      ...(lastModified ? { lastModified } : {}),
    };
  }

  async deleteOpsLog(opsFilename: string): Promise<boolean> {
    const safeOps = assertValidOpsFilename(opsFilename);
    const url = `${this.getBaseUrl()}/${encodeURIComponent(safeOps)}`;
    const resp = await fetchWithNetworkGuard(url, {
      method: 'DELETE',
      headers: this.buildAuthHeaders(),
    });
    if (resp.status === 404) return false;
    return resp.ok || resp.status === 204;
  }
}

export function parseWebDavMultistatusXml(
  xmlText: string
): Array<{ name: string; size: number; mtimeMs: number; isCollection: boolean }> {
  const results: Array<{ name: string; size: number; mtimeMs: number; isCollection: boolean }> = [];
  const responseBlocks =
    xmlText.match(/<(?:[a-zA-Z0-9_-]+:)?response\b[\s\S]*?<\/(?:[a-zA-Z0-9_-]+:)?response>/gi) ?? [];

  for (const block of responseBlocks) {
    const hrefMatch = /<(?:[a-zA-Z0-9_-]+:)?href[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?href>/i.exec(block);
    if (!hrefMatch) continue;
    const rawHref = decodeURIComponent(hrefMatch[1].trim());
    const isCollection =
      /<(?:[a-zA-Z0-9_-]+:)?collection\b/i.test(block) || rawHref.endsWith('/');
    const trimmedPath = rawHref.replace(/\/+$/, '');
    const name = trimmedPath.split('/').pop() ?? '';
    if (!name) continue;

    const lenMatch = /<(?:[a-zA-Z0-9_-]+:)?getcontentlength[^>]*>(\d+)<\/(?:[a-zA-Z0-9_-]+:)?getcontentlength>/i.exec(
      block
    );
    const modMatch = /<(?:[a-zA-Z0-9_-]+:)?getlastmodified[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?getlastmodified>/i.exec(
      block
    );
    const size = lenMatch ? Number(lenMatch[1]) : 0;
    const parsedTime = modMatch ? Date.parse(modMatch[1].trim()) : NaN;
    results.push({
      name,
      size: Number.isFinite(size) ? size : 0,
      mtimeMs: Number.isFinite(parsedTime) ? parsedTime : 0,
      isCollection,
    });
  }
  return results;
}
