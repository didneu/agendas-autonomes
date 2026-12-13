/**
 * @file autonomousEngines.ts
 * @description ÉTAPE 2 — Moteurs autonomes 100 % sans dépendances externes / sans CDN
 * pour « Mes Agendas Autonomes v1.7.1.7 » :
 *
 * 1. `NativeZipEngine` & `BackupZipManager` :
 *    - Création et extraction d'archives `.zip` binaires conformes PKZIP v2.0 en pur JS/TS
 *      (`CompressionStream('deflate-raw')` / `DecompressionStream('deflate-raw')` + repli `Store` + CRC32 IEEE 802.3).
 *    - Sauvegarde individuelle (`backup_[nom_agenda]_[YYYY-MM-DD_HH-mm].zip`, `manifest.json` `type: "single"`)
 *      et sauvegarde globale (`backup_complet_[YYYY-MM-DD_HH-mm].zip`, `manifest.json` `type: "full"`).
 *    - Double destination (téléchargement appareil ou enregistrement serveur/cloud via `StorageEngine`)
 *      avec purge automatique des anciennes sauvegardes serveur (`maxServerBackups = 10` par défaut).
 *    - Restauration intelligente avec inspection de `manifest.json`, détection des conflits d'ID
 *      et résolution au choix (« Écraser » ou « Importer comme copie (nouvel ID) »).
 *
 * 2. `GoogleSheetsHybridEngine` :
 *    - Zéro SDK externe (`gapi` et `gis` strictement absents).
 *    - En contexte `http:` / `https:` : appels `fetch()` directs vers l'API REST Google Sheets v4
 *      (`https://sheets.googleapis.com/v4/spreadsheets/...`) avec flux OAuth2 popup standard et Client ID
 *      mémorisé dans le coffre-fort chiffré (`StorageEngine.vault`).
 *    - En contexte local `file:` (`window.location.protocol === 'file:'`) : désactivation automatique d'OAuth2
 *      et bascule transparente vers l'import/export de fichiers tableurs locaux compatibles Google Sheets / Excel
 *      (`.xlsx`, `.xls`, `.csv` UTF-8 BOM) conservant le mappage dynamique des colonnes et des 3 tables de référence
 *      (`Priorites`, `Statuts`, `Categories`).
 *
 * 3. `LegacyMigrationEngine` :
 *    - Détecte au premier démarrage (en l'absence de `index_agendas.json`) les anciens agendas stockés
 *      dans IndexedDB / localStorage de la version 1.6.3.2 (`AgendaDesTachesDB_v161`), les extrait proprement
 *      et propose leur conversion automatique vers `index_agendas.json` + `agenda_[id].json`.
 */

import * as XLSX from 'xlsx';
import {
  APP_VERSION,
  DEFAULT_APP_THEME,
  DEFAULT_CALENDAR_ZOOM,
  DEFAULT_CHECKBOX_SIZE,
  DEFAULT_COLLAPSE_BUTTON_SIZE,
  DEFAULT_MAIN_MENU_FAVORITE_IDS,
  DEFAULT_MENU_BUTTON_SCALE,
  DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
  TABLE_DEFAULT_COLUMNS,
  ELEMENT_MAPPABLE_FIELDS,
  applyExcelMappingToRows,
  autoDetectExcelMapping,
  cloneDefaultHeaderLayout,
  cloneDefaultHeaderRowsVisibility,
  countActiveElementsForAgenda,
  createDefaultReferenceTables,
  ensureReferenceTablesForElements,
  ensureValidPersonnesList,
  extractSpreadsheetId,
  getElementCategoryIds,
  getElementExportColumnsForModules,
  getParametresExportColumnsForModules,
  integrateElementsLogic,
  isArchetypeModuleEnabled,
  normalizeAppTheme,
  normalizeCalendarZoom,
  normalizeCheckboxSize,
  normalizeCollapseButtonSize,
  normalizeCustomSortConfig,
  normalizeElementColumnMapping,
  normalizeElementSchema,
  normalizeEnabledModuleIds,
  normalizeHeaderLayout,
  normalizeMediaList,
  normalizeMenuButtonScale,
  normalizeElementBadgeButtonScale,
  normalizeRefTableItems,
  normalizeElementColorCriterion,
  normalizeElementFrameHeight,
  DEFAULT_ELEMENT_FRAME_HEIGHT,
  normalizeViewFontFamily,
  normalizeViewFontSize,
  DEFAULT_VIEW_FONT_FAMILY,
  DEFAULT_VIEW_FONT_SIZE,
  DEFAULT_RECURRENCE_UNIT,
  DEFAULT_RECURRENCE_FREQUENCY,
  DEFAULT_RECURRENCE_INTERVAL,
  DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  normalizeRecurrenceUnit,
  normalizePositiveRecurrenceInt,
  normalizeRecurrenceHorizonMonths,
  buildTimestampedBackupArchiveFilename,
  buildTimestampedReadableExportFilename,
  formatBackupTimestampSlug,
  normalizeBackupZipArchiveFilename,
  parseIntraDayOrderMapParam,
  parseMainMenuFavoritesParam,
  parseUniversalCsv,
  purgeDeletedFromIntraDayOrderMap,
  sanitizeAgendaId,
  sanitizeAgendaRelationalIntegrity,
  sanitizeBackupNameSlug,
  sanitizeInactiveModulesInData,
  serializeTableToStandardCsv,
  upgradeHeaderRowsVisibilityForLayout,
  wasLegacySchemaMigrated,
  type AgendaReferenceTables,
  type ArchetypeModuleId,
  type ExtendedRefTableKind,
  type Parametres,
  type Personne,
  type RefTableItem,
  type RefTableKind,
  type AgendaElement,
} from './logic.ts';
import {
  buildReadableSpreadsheetExportTable,
  decodeSpreadsheetCsvBytes,
  parseRawCsvMatrix,
  serializeReadableSpreadsheetToCsvWithBom,
  type SpreadsheetTargetFieldKey,
} from './domain/spreadsheetAdvancedEngine.ts';
import {
  parseParametresSheetRow,
  readExcelWorkbookSafely,
  serializeParametresSheetRows,
} from './excelSync.ts';
import {
  AGENDA_INDEX_FILENAME,
  MEDIAS_SUBDIR_NAME,
  STORAGE_SCHEMA_VERSION,
  StorageEngine,
  VALID_MEDIA_FILENAME_REGEX,
  assertValidBackupFilename,
  buildAgendaJsonFilename,
  defaultComputeWorkerPool,
  isAlreadyCompressedMediaExt,
  normalizeAgendaIdForFile,
  prepareAgendaAndMediaEntriesForZip,
  readSafCompatibleBytes,
  readSafCompatibleText,
  sha256Hex,
  type AgendaFileDocument,
  type AgendaIndexDocument,
  type AgendaIndexEntry,
  type BackupFileMeta,
} from './storageEngine.ts';

// ============================================================================
// UTILITAIRES BINAIRES & TÉLÉCHARGEMENT NAVIGATEUR
// ============================================================================

const UTF8_BOM = '\uFEFF';
const EXCEL_MAPPING_STORAGE_KEY = 'agenda_v162_excel_mapping';
const RECENT_SHEETS_STORAGE_KEY = 'agenda_v1632_recent_sheets_standalone';
const MIGRATION_STATE_STORAGE_KEY = 'mes_agendas_v1632_json_migration_state';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function triggerLocalDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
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

export function formatBackupTimestamp(date = new Date()): string {
  return formatBackupTimestampSlug(date);
}

export { sanitizeBackupNameSlug };

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Contexte sans localStorage
  }
  return null;
}

// ============================================================================
// 1A. MOTEUR ZIP NATIF (`NativeZipEngine`) — ZÉRO DÉPENDANCE EXTERNE
//     PKZIP v2.0 (Deflate-raw via CompressionStream / DecompressionStream + repli Store + CRC32)
// ============================================================================

export const MAX_ZIP_ARCHIVE_BYTES = 128 * 1024 * 1024;

function sanitizeZipEntryPath(rawPath: string): string {
  const rawStr = String(rawPath ?? '');
  if (!rawStr || /[\x00-\x1f\x7f]/.test(rawStr)) {
    throw new Error(`Chemin d'entrée ZIP invalide : "${rawPath}".`);
  }
  const trimmedRaw = rawStr.trim();
  if (
    trimmedRaw.startsWith('/') ||
    trimmedRaw.startsWith('\\') ||
    /^[a-zA-Z]:/.test(trimmedRaw)
  ) {
    throw new Error(`Chemin ZIP absolu non sécurisé refusé (Zip Slip) : "${rawPath}".`);
  }
  const normalized = trimmedRaw.replace(/\\/g, '/');
  const rawSegments = normalized.split('/');
  if (rawSegments.some((s) => s === '.' || s === '..')) {
    throw new Error(`Chemin ZIP non sécurisé refusé (Zip Slip) : "${rawPath}".`);
  }
  const segments = rawSegments.filter(Boolean);
  if (segments.length === 0 || segments.length > 32) {
    throw new Error(`Chemin d'entrée ZIP invalide : "${rawPath}".`);
  }
  return segments.join('/');
}

export interface ZipInputEntry {
  name: string;
  data: Uint8Array | string;
  lastModified?: Date;
  forceStore?: boolean;
}

export interface ZipExtractedEntry {
  name: string;
  bytes: Uint8Array;
  size: number;
  compressedSize: number;
  crc32: number;
  method: number;
  lastModified: Date;
}

export const NativeZipEngine = {
  /**
   * Génère une archive binaire `.zip` standard (PKZIP 2.0, UTF-8) hors du fil d'affichage via `ComputeWorkerPool`
   * (avec repli automatique transparent sur le fil courant lorsque `Worker` est indisponible).
   */
  async createZip(entries: readonly ZipInputEntry[]): Promise<Uint8Array> {
    const encoder = new TextEncoder();
    const serializedEntries = entries.map((item) => {
      const safeName = sanitizeZipEntryPath(item.name);
      const bytes = typeof item.data === 'string' ? encoder.encode(item.data) : item.data;
      const lastModifiedMs = item.lastModified ? item.lastModified.getTime() : Date.now();
      return {
        name: safeName,
        bytes,
        lastModifiedMs,
        forceStore: Boolean(item.forceStore),
      };
    });
    return defaultComputeWorkerPool.createZip(serializedEntries);
  },

  /**
   * Extrait et vérifie l'intégrité (CRC32 + tailles + anti-Zip-Slip + anti-bombe ZIP) d'une archive `.zip`
   * hors du fil d'affichage via `ComputeWorkerPool` (avec repli automatique transparent).
   */
  async extractZip(zipBytes: Uint8Array): Promise<Map<string, ZipExtractedEntry>> {
    if (!zipBytes || zipBytes.byteLength < 22) {
      throw new Error('Archive ZIP vide ou tronquée.');
    }
    if (zipBytes.byteLength > MAX_ZIP_ARCHIVE_BYTES) {
      throw new Error('Archive ZIP rejetée : fichier trop volumineux (max 128 Mo).');
    }
    const rawEntries = await defaultComputeWorkerPool.extractZip(zipBytes);
    const extracted = new Map<string, ZipExtractedEntry>();
    for (const entry of rawEntries) {
      extracted.set(entry.name, {
        name: entry.name,
        bytes: entry.bytes,
        size: entry.size,
        compressedSize: entry.compressedSize,
        crc32: entry.crc32,
        method: entry.method,
        lastModified: new Date(entry.lastModifiedMs),
      });
    }
    return extracted;
  },

  readText(entries: Map<string, ZipExtractedEntry>, name: string): string | null {
    const hit = entries.get(name);
    if (!hit) return null;
    return new TextDecoder('utf-8').decode(hit.bytes);
  },

  readJson<T = unknown>(entries: Map<string, ZipExtractedEntry>, name: string): T | null {
    const text = this.readText(entries, name);
    if (text === null) return null;
    const cleaned = text.replace(/^\uFEFF/, '').replace(/\u0000+/g, '').trim();
    if (!cleaned) return null;
    return JSON.parse(cleaned) as T;
  },
};

// ============================================================================
// 1B. GESTIONNAIRE DE SAUVEGARDES CONNECTÉ À STORAGE ENGINE (`BackupZipManager`)
// ============================================================================

export type BackupArchiveType = 'single' | 'full';
export type BackupDestination = 'download' | 'server' | 'both' | 'memory';
export type RestoreConflictAction = 'overwrite' | 'copy_new_id';

export interface BackupManifestAgendaSummary {
  agendaId: string;
  nom: string;
  file: string;
  elementCount: number;
  revision: number;
  lastModified: string;
}

export interface BackupManifest {
  type: BackupArchiveType;
  version: string;
  date: string;
  activeAgendaId?: string;
  agendaId?: string;
  agendaName?: string;
  agendaFile?: string;
  agendas: BackupManifestAgendaSummary[];
}

export interface GeneratedBackupResult {
  filename: string;
  bytes: Uint8Array;
  manifest: BackupManifest;
  downloaded: boolean;
  serverMeta?: BackupFileMeta;
  purgedOldFiles?: string[];
  serverWriteError?: string;
}

export interface BackupRestoreConflict {
  agendaId: string;
  incomingName: string;
  incomingRevision: number;
  incomingLastModified: string;
  incomingElementCount: number;
  existingName: string;
  existingRevision: number;
  existingLastModified: string;
  existingElementCount: number;
}

export interface InspectedBackupArchive {
  manifest: BackupManifest;
  indexDocument: AgendaIndexDocument | null;
  agendas: AgendaFileDocument[];
  conflicts: BackupRestoreConflict[];
  hasConflicts: boolean;
}

export interface RestoreBackupResult {
  restoredAgendas: Array<{
    originalAgendaId: string;
    finalAgendaId: string;
    nom: string;
    actionApplied: 'created' | 'overwritten' | 'copied_new_id';
  }>;
  updatedIndex: AgendaIndexDocument;
}

type StorageEngineWithOptionalWriteBinary = StorageEngine & {
  writeBinary?: (filename: string, bytes: Uint8Array) => Promise<BackupFileMeta>;
};

export class BackupZipManager {
  private readonly storage: StorageEngineWithOptionalWriteBinary;
  private maxServerBackups: number;
  private readonly downloadTrigger?: (filename: string, bytes: Uint8Array) => void;

  constructor(
    storageEngineOrInit:
      | StorageEngine
      | {
          storageEngine: StorageEngine;
          maxServerBackups?: number;
          downloadTrigger?: (filename: string, bytes: Uint8Array) => void;
        },
    options?: {
      maxServerBackups?: number;
      downloadTrigger?: (filename: string, bytes: Uint8Array) => void;
    }
  ) {
    if (
      storageEngineOrInit &&
      typeof storageEngineOrInit === 'object' &&
      'storageEngine' in storageEngineOrInit
    ) {
      this.storage = storageEngineOrInit.storageEngine as StorageEngineWithOptionalWriteBinary;
      this.maxServerBackups = this.normalizeMaxBackups(storageEngineOrInit.maxServerBackups ?? 10);
      this.downloadTrigger = storageEngineOrInit.downloadTrigger;
    } else {
      this.storage = storageEngineOrInit as StorageEngineWithOptionalWriteBinary;
      this.maxServerBackups = this.normalizeMaxBackups(options?.maxServerBackups ?? 10);
      this.downloadTrigger = options?.downloadTrigger;
    }
  }

  private normalizeMaxBackups(val: number): number {
    const n = Math.trunc(Number(val));
    return Number.isFinite(n) && n >= 1 ? Math.min(n, 500) : 10;
  }

  getMaxServerBackups(): number {
    return this.maxServerBackups;
  }

  setMaxServerBackups(limit: number): void {
    this.maxServerBackups = this.normalizeMaxBackups(limit);
  }

  private async persistBinaryToStorage(filename: string, bytes: Uint8Array): Promise<BackupFileMeta> {
    const safeName = assertValidBackupFilename(filename);
    if (typeof this.storage.writeBinary === 'function') {
      return this.storage.writeBinary(safeName, bytes);
    }
    return this.storage.saveBackupZip(bytes, safeName);
  }

  /**
   * Enregistre directement une archive `.zip` (JSON ou CSV, individuelle ou globale) dans `/backups/`
   * (ou à la racine du dossier virtuel SAF en repli) et applique la purge automatique du quota.
   */
  async saveCustomBackupArchive(
    filename: string,
    bytes: Uint8Array,
    overrideMaxBackups?: number
  ): Promise<{ serverMeta: BackupFileMeta; purgedOldFiles: string[] }> {
    const serverMeta = await this.persistBinaryToStorage(filename, bytes);
    const purgedOldFiles = await this.purgeExcessServerBackups(overrideMaxBackups);
    return { serverMeta, purgedOldFiles };
  }

  /**
   * Purge automatiquement les archives `.zip` les plus anciennes dans `/backups/`
   * dès que le nombre total dépasse `maxServerBackups` (10 par défaut).
   */
  async purgeExcessServerBackups(customLimit?: number): Promise<string[]> {
    const limit = customLimit !== undefined ? this.normalizeMaxBackups(customLimit) : this.maxServerBackups;
    const allBackups = await this.storage.listBackupZips();
    if (allBackups.length <= limit) {
      return [];
    }

    // Tri du plus récent au plus ancien
    const sorted = [...allBackups].sort(
      (a, b) => b.mtimeMs - a.mtimeMs || b.file.localeCompare(a.file)
    );
    const toDelete = sorted.slice(limit);
    const deletedFiles: string[] = [];

    for (const stale of toDelete) {
      const removed = await this.storage.deleteBackupZip(stale.file);
      if (removed) {
        deletedFiles.push(stale.file);
      }
    }
    return deletedFiles;
  }

  /**
   * Génère une sauvegarde individuelle :
   * `backup_[nom_agenda]_[YYYY-MM-DD_HH-mm].zip` contenant `agenda_[id].json` et `manifest.json` (`type: "single"`).
   */
  async createSingleAgendaBackup(
    agendaIdOrDoc: string | AgendaFileDocument,
    options?: {
      destination?: BackupDestination;
      now?: Date;
      maxServerBackups?: number;
      customDownloadFilename?: string;
    }
  ): Promise<GeneratedBackupResult> {
    const now = options?.now ?? new Date();
    const destination: BackupDestination = options?.destination ?? 'download';

    if (typeof agendaIdOrDoc === 'string' && this.storage.hasPendingFastOps()) {
      await this.storage.compactPendingFastOps().catch(() => 0);
    }

    const doc =
      typeof agendaIdOrDoc === 'string'
        ? await this.storage.loadAgenda(agendaIdOrDoc)
        : agendaIdOrDoc;

    if (!doc) {
      throw new Error(`Agenda introuvable pour la sauvegarde individuelle.`);
    }

    const cleanId = normalizeAgendaIdForFile(doc.agendaId);
    const agendaFilename = buildAgendaJsonFilename(cleanId);
    const agendaName = (doc.nom || doc.parametres?.liste_nom || cleanId).trim();
    const elementCount = countActiveElementsForAgenda(doc.elements);

    const prepared = await prepareAgendaAndMediaEntriesForZip(
      { ...doc, agendaId: cleanId },
      (fname) => this.storage.readMediaBlobBytes(fname)
    );

    const manifest: BackupManifest = {
      type: 'single',
      version: APP_VERSION,
      date: now.toISOString(),
      agendaId: cleanId,
      agendaName,
      agendaFile: agendaFilename,
      agendas: [
        {
          agendaId: cleanId,
          nom: agendaName,
          file: agendaFilename,
          elementCount,
          revision: doc.revision || 1,
          lastModified: doc.lastModified || now.toISOString(),
        },
      ],
    };

    const singleZipEntries: ZipInputEntry[] = [
      {
        name: 'manifest.json',
        data: JSON.stringify(manifest, null, 2),
        lastModified: now,
      },
      {
        name: agendaFilename,
        data: JSON.stringify(prepared.externalizedDoc, null, 2),
        lastModified: now,
      },
    ];
    for (const [mediaFname, mediaBytes] of prepared.mediaFiles.entries()) {
      singleZipEntries.push({
        name: `${MEDIAS_SUBDIR_NAME}/${mediaFname}`,
        data: mediaBytes,
        lastModified: now,
        forceStore: isAlreadyCompressedMediaExt(mediaFname),
      });
    }

    const zipBytes = await NativeZipEngine.createZip(singleZipEntries);

    const zipFilename = assertValidBackupFilename(
      buildTimestampedBackupArchiveFilename({
        agendaName,
        format: 'json',
        isGlobal: false,
        now,
      })
    );

    return this.deliverBackup(
      zipFilename,
      zipBytes,
      manifest,
      destination,
      options?.maxServerBackups,
      options?.customDownloadFilename
    );
  }

  /**
   * Génère une sauvegarde globale :
   * `backup_complet_[YYYY-MM-DD_HH-mm].zip` contenant `index_agendas.json`, tous les `agenda_[id].json` et `manifest.json` (`type: "full"`).
   */
  async createFullBackup(options?: {
    destination?: BackupDestination;
    now?: Date;
    maxServerBackups?: number;
    explicitIndex?: AgendaIndexDocument;
    explicitAgendas?: AgendaFileDocument[];
  }): Promise<GeneratedBackupResult> {
    const now = options?.now ?? new Date();
    const destination: BackupDestination = options?.destination ?? 'download';

    if (this.storage.hasPendingFastOps()) {
      await this.storage.compactPendingFastOps().catch(() => 0);
    }

    let indexDoc = options?.explicitIndex ?? (await this.storage.loadAgendasIndex());
    const agendaDocs: AgendaFileDocument[] = [];

    if (options?.explicitAgendas && options.explicitAgendas.length > 0) {
      agendaDocs.push(...options.explicitAgendas);
    } else if (indexDoc && Array.isArray(indexDoc.agendas)) {
      for (const entry of indexDoc.agendas) {
        const loaded = await this.storage.loadAgenda(entry.agendaId);
        if (loaded) {
          agendaDocs.push(loaded);
        }
      }
    }

    if (agendaDocs.length === 0) {
      throw new Error('Aucun agenda disponible à inclure dans la sauvegarde globale.');
    }

    const summaries: BackupManifestAgendaSummary[] = agendaDocs.map((ag) => {
      const cleanId = normalizeAgendaIdForFile(ag.agendaId);
      return {
        agendaId: cleanId,
        nom: (ag.nom || ag.parametres?.liste_nom || cleanId).trim(),
        file: buildAgendaJsonFilename(cleanId),
        elementCount: countActiveElementsForAgenda(ag.elements),
        revision: ag.revision || 1,
        lastModified: ag.lastModified || now.toISOString(),
      };
    });

    if (!indexDoc) {
      indexDoc = {
        schemaVersion: STORAGE_SCHEMA_VERSION,
        revision: 1,
        lastModified: now.toISOString(),
        activeAgendaId: summaries[0].agendaId,
        agendas: summaries.map((s) => ({
          agendaId: s.agendaId,
          nom: s.nom,
          file: s.file,
          revision: s.revision,
          lastModified: s.lastModified,
          elementCount: s.elementCount,
        })),
      };
    }

    const manifest: BackupManifest = {
      type: 'full',
      version: APP_VERSION,
      date: now.toISOString(),
      activeAgendaId: indexDoc.activeAgendaId || summaries[0].agendaId,
      agendas: summaries,
    };

    const deduplicatedMedias = new Map<string, Uint8Array>();
    const preparedAgendaEntries: ZipInputEntry[] = [];
    for (const ag of agendaDocs) {
      const cleanId = normalizeAgendaIdForFile(ag.agendaId);
      const prep = await prepareAgendaAndMediaEntriesForZip(
        { ...ag, agendaId: cleanId },
        (fname) => this.storage.readMediaBlobBytes(fname)
      );
      preparedAgendaEntries.push({
        name: buildAgendaJsonFilename(cleanId),
        data: JSON.stringify(prep.externalizedDoc, null, 2),
        lastModified: now,
      });
      for (const [mediaFname, mediaBytes] of prep.mediaFiles.entries()) {
        if (!deduplicatedMedias.has(mediaFname)) {
          deduplicatedMedias.set(mediaFname, mediaBytes);
        }
      }
    }

    const zipEntries: ZipInputEntry[] = [
      {
        name: 'manifest.json',
        data: JSON.stringify(manifest, null, 2),
        lastModified: now,
      },
      {
        name: AGENDA_INDEX_FILENAME,
        data: JSON.stringify(indexDoc, null, 2),
        lastModified: now,
      },
      ...preparedAgendaEntries,
    ];
    for (const [mediaFname, mediaBytes] of deduplicatedMedias.entries()) {
      zipEntries.push({
        name: `${MEDIAS_SUBDIR_NAME}/${mediaFname}`,
        data: mediaBytes,
        lastModified: now,
        forceStore: isAlreadyCompressedMediaExt(mediaFname),
      });
    }

    const zipBytes = await NativeZipEngine.createZip(zipEntries);
    const zipFilename = assertValidBackupFilename(
      buildTimestampedBackupArchiveFilename({
        format: 'json',
        isGlobal: true,
        now,
      })
    );

    return this.deliverBackup(zipFilename, zipBytes, manifest, destination, options?.maxServerBackups);
  }

  /**
   * Livre une archive de sauvegarde CSV (`.zip` individuelle ou globale) selon les 3 mêmes options de destination
   * (`download`, `server`, `both`), avec normalisation du nom, rotation `/backups/` et garantie de téléchargement
   * local préservé en cas d'échec distant en Option 3 (`both`).
   */
  async deliverCsvBackupArchive(options: {
    filename?: string;
    agendaName?: string;
    isGlobal?: boolean;
    now?: Date;
    bytes: Uint8Array;
    destination: BackupDestination;
    maxServerBackups?: number;
    customDownloadFilename?: string;
    skipLocalDownloadBecauseAlreadyTriggered?: boolean;
    agendaSummaries?: BackupManifestAgendaSummary[];
  }): Promise<GeneratedBackupResult> {
    const now = options.now ?? new Date();
    const safeArchiveName = assertValidBackupFilename(
      normalizeBackupZipArchiveFilename(options.filename, {
        agendaName: options.agendaName,
        format: 'csv',
        isGlobal: Boolean(options.isGlobal),
        now,
      })
    );
    const manifest: BackupManifest = {
      type: options.isGlobal ? 'full' : 'single',
      version: APP_VERSION,
      date: now.toISOString(),
      ...(options.agendaName ? { agendaName: options.agendaName } : {}),
      agendas: options.agendaSummaries ?? [],
    };
    return this.deliverBackup(
      safeArchiveName,
      options.bytes,
      manifest,
      options.destination,
      options.maxServerBackups,
      options.customDownloadFilename || options.filename,
      options.skipLocalDownloadBecauseAlreadyTriggered
    );
  }

  private async deliverBackup(
    filename: string,
    bytes: Uint8Array,
    manifest: BackupManifest,
    destination: BackupDestination,
    overrideMaxBackups?: number,
    customDownloadFilename?: string,
    skipLocalDownloadBecauseAlreadyTriggered = false
  ): Promise<GeneratedBackupResult> {
    let downloaded = false;
    let serverMeta: BackupFileMeta | undefined;
    let purgedOldFiles: string[] | undefined;
    let serverWriteError: string | undefined;

    const rawCustom = customDownloadFilename ? customDownloadFilename.trim() : '';
    const downloadName = rawCustom
      ? rawCustom.toLowerCase().endsWith('.zip')
        ? rawCustom
        : `${rawCustom}.zip`
      : filename;

    if (destination === 'download' || destination === 'both') {
      if (!skipLocalDownloadBecauseAlreadyTriggered) {
        if (this.downloadTrigger) {
          this.downloadTrigger(downloadName, bytes);
        } else {
          const blob = new Blob([toArrayBuffer(bytes)], { type: 'application/zip' });
          triggerLocalDownload(blob, downloadName);
        }
      }
      downloaded = true;
    }

    if (destination === 'server' || destination === 'both') {
      try {
        serverMeta = await this.persistBinaryToStorage(filename, bytes);
        purgedOldFiles = await this.purgeExcessServerBackups(overrideMaxBackups);
      } catch (err) {
        if (destination === 'server') {
          throw err;
        }
        serverWriteError = err instanceof Error ? err.message : String(err);
      }
    }

    return {
      filename: destination === 'server' ? filename : downloadName,
      bytes,
      manifest,
      downloaded,
      ...(serverMeta ? { serverMeta } : {}),
      ...(purgedOldFiles ? { purgedOldFiles } : {}),
      ...(serverWriteError ? { serverWriteError } : {}),
    };
  }

  /**
   * Restauration intelligente (Étape 1/2) :
   * Inspecte l'archive `.zip` et son `manifest.json`, extrait les agendas JSON et détecte
   * tous les conflits d'identifiants avec les agendas déjà présents dans `StorageEngine`.
   */
  async inspectBackupArchive(zipBytes: Uint8Array): Promise<InspectedBackupArchive> {
    const entries = await NativeZipEngine.extractZip(zipBytes);
    const rawManifestParsed = NativeZipEngine.readJson<Partial<BackupManifest>>(entries, 'manifest.json');
    const rawManifest = rawManifestParsed ? normalizeElementSchema(rawManifestParsed) : null;
    const rawIndexDoc = NativeZipEngine.readJson<AgendaIndexDocument>(entries, AGENDA_INDEX_FILENAME);
    const indexDoc = rawIndexDoc ? normalizeElementSchema(rawIndexDoc) : null;

    // Extraction et contrôle d'intégrité SHA-256 des médias `medias/[sha256].[ext]` inclus dans le ZIP
    for (const [entryName, entryObj] of entries) {
      if (!entryName.startsWith(`${MEDIAS_SUBDIR_NAME}/`)) continue;
      const rawMediaName = entryName.slice(MEDIAS_SUBDIR_NAME.length + 1);
      if (!VALID_MEDIA_FILENAME_REGEX.test(rawMediaName)) continue;
      const cleanMediaName = rawMediaName.toLowerCase();
      const expectedSha = cleanMediaName.slice(0, 64);
      const actualSha =
        entryObj.bytes.byteLength >= 16_384
          ? await defaultComputeWorkerPool.sha256Hex(entryObj.bytes)
          : sha256Hex(entryObj.bytes);
      if (actualSha !== expectedSha) {
        throw new Error(
          `Empreinte SHA-256 invalide dans l'archive ZIP pour "${entryName}".`
        );
      }
      await this.storage.importMediaBlobFromBackup(cleanMediaName, entryObj.bytes);
    }

    const agendas: AgendaFileDocument[] = [];
    for (const [entryName] of entries) {
      const match = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(entryName);
      if (match) {
        const parsed = NativeZipEngine.readJson<Partial<AgendaFileDocument>>(entries, entryName);
        if (parsed && typeof parsed === 'object') {
          let normalizedDoc = normalizeElementSchema(parsed) as AgendaFileDocument;
          if (!normalizedDoc.agendaId) {
            normalizedDoc.agendaId = match[1];
          }
          if (!Array.isArray(normalizedDoc.elements)) {
            normalizedDoc.elements = [];
          }
          if (!Array.isArray(normalizedDoc.personnes)) {
            normalizedDoc.personnes = [];
          }
          if (wasLegacySchemaMigrated(normalizedDoc)) {
            this.storage.markForSchemaResave(normalizedDoc.agendaId);
          }
          normalizedDoc = await this.storage.hydrateAgendaDocumentMedias(normalizedDoc);
          agendas.push(normalizedDoc);
        }
      }
    }

    if (agendas.length === 0) {
      throw new Error('Aucun fichier agenda_[id].json valide trouvé dans l\'archive ZIP.');
    }

    const inferredType: BackupArchiveType =
      rawManifest?.type === 'full' || rawManifest?.type === 'single'
        ? rawManifest.type
        : indexDoc || agendas.length > 1
          ? 'full'
          : 'single';

    const manifest: BackupManifest = {
      type: inferredType,
      version: typeof rawManifest?.version === 'string' ? rawManifest.version : APP_VERSION,
      date: typeof rawManifest?.date === 'string' ? rawManifest.date : new Date().toISOString(),
      activeAgendaId: rawManifest?.activeAgendaId ?? indexDoc?.activeAgendaId ?? agendas[0].agendaId,
      agendaId: rawManifest?.agendaId ?? (inferredType === 'single' ? agendas[0].agendaId : undefined),
      agendaName: rawManifest?.agendaName ?? (inferredType === 'single' ? agendas[0].nom : undefined),
      agendaFile:
        rawManifest?.agendaFile ??
        (inferredType === 'single' ? buildAgendaJsonFilename(agendas[0].agendaId) : undefined),
      agendas: agendas.map((ag) => ({
        agendaId: normalizeAgendaIdForFile(ag.agendaId),
        nom: ag.nom || ag.parametres?.liste_nom || ag.agendaId,
        file: buildAgendaJsonFilename(ag.agendaId),
        elementCount: countActiveElementsForAgenda(ag.elements),
        revision: ag.revision || 1,
        lastModified: ag.lastModified || '',
      })),
    };

    const existingIndex = await this.storage.loadAgendasIndex();
    const existingIds = new Set<string>((existingIndex?.agendas ?? []).map((a) => a.agendaId));
    const conflicts: BackupRestoreConflict[] = [];

    for (const incoming of agendas) {
      const cleanId = normalizeAgendaIdForFile(incoming.agendaId);
      const existingDoc = await this.storage.loadAgenda(cleanId);
      if (existingDoc || existingIds.has(cleanId)) {
        const existingSummary = existingIndex?.agendas.find((a) => a.agendaId === cleanId);
        conflicts.push({
          agendaId: cleanId,
          incomingName: incoming.nom || incoming.parametres?.liste_nom || cleanId,
          incomingRevision: incoming.revision || 1,
          incomingLastModified: incoming.lastModified || manifest.date,
          incomingElementCount: countActiveElementsForAgenda(incoming.elements),
          existingName: existingDoc?.nom ?? existingSummary?.nom ?? cleanId,
          existingRevision: existingDoc?.revision ?? existingSummary?.revision ?? 1,
          existingLastModified: existingDoc?.lastModified ?? existingSummary?.lastModified ?? '',
          existingElementCount: existingDoc
            ? countActiveElementsForAgenda(existingDoc.elements)
            : (existingSummary?.elementCount ?? 0),
        });
      }
    }

    return {
      manifest,
      indexDocument: indexDoc,
      agendas,
      conflicts,
      hasConflicts: conflicts.length > 0,
    };
  }

  /**
   * Restauration intelligente (Étape 2/2) :
   * Applique la restauration de l'archive inspectée selon le choix de l'utilisateur pour chaque conflit :
   * - `'overwrite'`   : « Écraser » l'agenda existant
   * - `'copy_new_id'` : « Importer comme copie (nouvel ID) » sans toucher à l'agenda existant.
   */
  async restoreBackupArchive(
    zipBytesOrInspected: Uint8Array | InspectedBackupArchive,
    options?: {
      conflictResolutions?: Record<string, RestoreConflictAction>;
      defaultConflictAction?: RestoreConflictAction;
    }
  ): Promise<RestoreBackupResult> {
    const inspected =
      zipBytesOrInspected instanceof Uint8Array
        ? await this.inspectBackupArchive(zipBytesOrInspected)
        : zipBytesOrInspected;

    const existingIndex = await this.storage.loadAgendasIndex();
    const indexMap = new Map<string, AgendaIndexEntry>();
    for (const item of existingIndex?.agendas ?? []) {
      indexMap.set(item.agendaId, { ...item });
    }

    const conflictIds = new Set(inspected.conflicts.map((c) => c.agendaId));
    const defaultAction: RestoreConflictAction = options?.defaultConflictAction ?? 'copy_new_id';
    const restoredAgendas: RestoreBackupResult['restoredAgendas'] = [];

    for (const incoming of inspected.agendas) {
      const origId = normalizeAgendaIdForFile(incoming.agendaId);
      const isConflict = conflictIds.has(origId) || indexMap.has(origId);
      const chosenAction: RestoreConflictAction =
        options?.conflictResolutions?.[origId] ?? defaultAction;

      let finalId = origId;
      let finalName = (incoming.nom || incoming.parametres?.liste_nom || origId).trim();
      let actionApplied: 'created' | 'overwritten' | 'copied_new_id' = 'created';

      if (isConflict) {
        if (chosenAction === 'overwrite') {
          actionApplied = 'overwritten';
        } else {
          actionApplied = 'copied_new_id';
          const copyMeta = this.allocateUniqueCopyIdentity(origId, finalName, indexMap);
          finalId = copyMeta.agendaId;
          finalName = copyMeta.nom;
        }
      }

      const rawIncomingParams = incoming.parametres ? ({ ...incoming.parametres } as Parametres) : undefined;
      const incomingHasExplicitMods = Boolean(
        rawIncomingParams &&
          (Array.isArray(rawIncomingParams.enabled_modules) ||
            (typeof rawIncomingParams.enabled_modules === 'string' &&
              String(rawIncomingParams.enabled_modules).trim().startsWith('[')))
      );
      const baseRestoredElements = (incoming.elements || []).filter((t) => !t.isVirtualRecurrence);
      const cleanedRestored =
        incomingHasExplicitMods && rawIncomingParams
          ? sanitizeInactiveModulesInData(
              (incoming.refTables || {}) as Partial<AgendaReferenceTables>,
              baseRestoredElements,
              rawIncomingParams
            )
          : {
              refTables: incoming.refTables,
              elements: baseRestoredElements,
              parametres: rawIncomingParams,
            };

      const savedDoc = await this.storage.saveAgenda({
        agendaId: finalId,
        nom: finalName,
        parametres: {
          ...(cleanedRestored.parametres ?? incoming.parametres),
          liste_nom: finalName,
          liste_fichier:
            actionApplied === 'copied_new_id'
              ? `${finalName}.zip`
              : cleanedRestored.parametres?.liste_fichier || `${finalName}.zip`,
        } as Parametres,
        personnes: ensureValidPersonnesList(incoming.personnes),
        elements: cleanedRestored.elements,
        refTables: incoming.refTables ? (cleanedRestored.refTables as AgendaReferenceTables) : undefined,
        ...(incoming.deletedPersonIds?.length ? { deletedPersonIds: incoming.deletedPersonIds } : {}),
        ...(incoming.deletedElementIds?.length ? { deletedElementIds: incoming.deletedElementIds } : {}),
      });

      indexMap.set(finalId, {
        agendaId: finalId,
        nom: finalName,
        file: buildAgendaJsonFilename(finalId),
        revision: savedDoc.revision,
        lastModified: savedDoc.lastModified,
        elementCount: countActiveElementsForAgenda(savedDoc.elements),
      });

      restoredAgendas.push({
        originalAgendaId: origId,
        finalAgendaId: finalId,
        nom: finalName,
        actionApplied,
      });
    }

    const activeAgendaId =
      existingIndex?.activeAgendaId && indexMap.has(existingIndex.activeAgendaId)
        ? existingIndex.activeAgendaId
        : (restoredAgendas[0]?.finalAgendaId ?? inspected.manifest.activeAgendaId ?? 'travail');

    const updatedIndex = await this.storage.saveAgendasIndex({
      activeAgendaId,
      agendas: Array.from(indexMap.values()),
    });

    return {
      restoredAgendas,
      updatedIndex,
    };
  }

  private allocateUniqueCopyIdentity(
    baseId: string,
    baseName: string,
    existingMap: Map<string, AgendaIndexEntry>
  ): { agendaId: string; nom: string } {
    let suffix = 1;
    while (suffix < 1000) {
      const candidateRaw = suffix === 1 ? `${baseId}_copie` : `${baseId}_copie_${suffix}`;
      const candidateId = normalizeAgendaIdForFile(candidateRaw);
      if (!existingMap.has(candidateId)) {
        const candidateName =
          suffix === 1 ? `${baseName} (Copie)` : `${baseName} (Copie ${suffix})`;
        return { agendaId: candidateId, nom: candidateName };
      }
      suffix++;
    }
    const fallbackId = normalizeAgendaIdForFile(`${baseId}_${Date.now()}`);
    return { agendaId: fallbackId, nom: `${baseName} (Copie)` };
  }
}

// ============================================================================
// 2. MOTEUR GOOGLE SHEETS HYBRIDE (`GoogleSheetsHybridEngine`)
//    Zéro SDK externe (`gapi` / `gis` interdits) :
//    - `http:` / `https:` -> REST API Google Sheets v4 via `fetch()` + OAuth2 popup + Client ID coffre-fort
//    - `file:`            -> Repli automatique sur fichiers tableurs locaux `.xlsx` / `.xls` / `.csv` UTF-8 BOM
// ============================================================================

const SHEETS_REST_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const GOOGLE_OAUTH2_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

const BASE_REF_SHEET_DEFINITIONS: ReadonlyArray<{ sheetTitle: string; kind: RefTableKind }> = [
  { sheetTitle: 'Priorites', kind: 'priorites' },
  { sheetTitle: 'Statuts', kind: 'statuts' },
  { sheetTitle: 'Categories', kind: 'categories' },
];

function getExportRefSheetDefinitions(
  refTables?: Partial<AgendaReferenceTables> | null
): Array<{ sheetTitle: string; kind: ExtendedRefTableKind }> {
  return [
    ...BASE_REF_SHEET_DEFINITIONS,
    ...(Array.isArray(refTables?.etats) ? [{ sheetTitle: 'Etats', kind: 'etats' as const }] : []),
  ];
}

function normalizeHybridSheetAscii(sheetName: string): string {
  return String(sheetName || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function detectRefTableSheetKind(sheetName: string): ExtendedRefTableKind | null {
  const norm = normalizeHybridSheetAscii(sheetName);
  if (norm === 'priorites') return 'priorites';
  if (norm === 'statuts') return 'statuts';
  if (norm === 'categories') return 'categories';
  if (norm === 'etats') return 'etats';
  return null;
}

function isHybridParametresSheet(sheetName: string): boolean {
  const norm = normalizeHybridSheetAscii(sheetName);
  return norm === 'parametres' || norm === 'parametre';
}

function escapeA1SheetTitle(sheetTitle: string): string {
  const safe = (sheetTitle || 'Elements').replace(/'/g, "''");
  return `'${safe}'`;
}

function buildExportElementObjects(
  elements: AgendaElement[],
  maxCellLength: number = 32000,
  moduleCtx?: { parametres?: Partial<Parametres> | null; refTables?: Partial<AgendaReferenceTables> | null }
): Record<string, unknown>[] {
  const realElements = (elements || []).filter((t) => !t.isVirtualRecurrence);
  const cols = getElementExportColumnsForModules(moduleCtx);
  return realElements.map((t) => {
    const row: Record<string, unknown> = {};
    for (const col of cols) {
      if (col === 'categoryIds') {
        row[col] = getElementCategoryIds(t).join(';');
        continue;
      }
      if (col === 'medias') {
        const medias = normalizeMediaList(t.medias, t.photo);
        if (medias.length === 0) {
          row[col] = '';
        } else {
          const jsonMedias = JSON.stringify(medias);
          row[col] = jsonMedias.length > maxCellLength ? '' : jsonMedias;
        }
        continue;
      }
      const val = (t as unknown as Record<string, unknown>)[col];
      if (val === undefined || val === null) {
        row[col] = '';
      } else if (typeof val === 'boolean') {
        row[col] = val ? 1 : 0;
      } else if (Array.isArray(val) || typeof val === 'object') {
        const jsonVal = JSON.stringify(val);
        row[col] = jsonVal.length > maxCellLength || jsonVal === '{}' || jsonVal === '[]' ? '' : jsonVal;
      } else if (typeof val === 'string' && val.length > maxCellLength) {
        row[col] = val.trimStart().startsWith('data:') ? '' : val.slice(0, maxCellLength);
      } else {
        row[col] = val;
      }
    }
    return row;
  });
}

function buildExportElementMatrix(
  elements: AgendaElement[],
  moduleCtx?: { parametres?: Partial<Parametres> | null; refTables?: Partial<AgendaReferenceTables> | null }
): unknown[][] {
  const cols = getElementExportColumnsForModules(moduleCtx);
  const objs = buildExportElementObjects(elements, 32000, moduleCtx);
  return [[...cols], ...objs.map((r) => cols.map((c) => r[c] ?? ''))];
}

function buildExportRefTableObjects(items: RefTableItem[]): Record<string, unknown>[] {
  return (items || []).map((it, idx) => ({
    id: it.id || '',
    nom: it.nom || '',
    couleur: it.couleur || '#64748b',
    systemCode: it.systemCode || '',
    ordre: typeof it.ordre === 'number' ? it.ordre : idx + 1,
    customOrder: it.customOrder ? 1 : 0,
  }));
}

function buildExportRefTableMatrix(kind: ExtendedRefTableKind, items: RefTableItem[]): unknown[][] {
  const cols = TABLE_DEFAULT_COLUMNS[kind];
  const objs = buildExportRefTableObjects(items);
  return [[...cols], ...objs.map((r) => cols.map((c) => r[c] ?? ''))];
}

function matrixToHeadersAndRows(matrix: unknown[][]): {
  headers: string[];
  rows: Record<string, unknown>[];
} {
  if (!Array.isArray(matrix) || matrix.length === 0) {
    return { headers: [], rows: [] };
  }
  const rawHeaderRow = Array.isArray(matrix[0]) ? matrix[0] : [];
  const headers: string[] = [];
  const seen = new Set<string>();

  rawHeaderRow.forEach((cell, idx) => {
    const base = String(cell ?? '').trim() || `Colonne_${idx + 1}`;
    let unique = base;
    let count = 2;
    while (seen.has(unique)) {
      unique = `${base}_${count++}`;
    }
    seen.add(unique);
    headers.push(unique);
  });

  const rows: Record<string, unknown>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const rawRow = Array.isArray(matrix[r]) ? matrix[r] : [];
    const hasContent = rawRow.some((v) => String(v ?? '').trim().length > 0);
    if (!hasContent) continue;
    const rec: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      rec[h] = rawRow[idx] !== undefined ? rawRow[idx] : '';
    });
    rows.push(rec);
  }
  return { headers, rows };
}

export type HybridSpreadsheetMode = 'rest_oauth2' | 'local_file_fallback';
export type LocalSpreadsheetFormat = 'xlsx' | 'xls' | 'csv';

export interface InspectedSpreadsheetTab {
  name: string;
  headers: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  rawMatrix?: unknown[][];
}

export interface InspectedHybridSpreadsheet {
  mode: HybridSpreadsheetMode;
  sourceName: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  sheetNames: string[];
  defaultSheet: string;
  tabs: InspectedSpreadsheetTab[];
  headers: string[];
  rows: Record<string, unknown>[];
  rawMatrix?: unknown[][];
  detectedMapping: Record<string, string>;
  importedRefTables?: Partial<AgendaReferenceTables>;
  importedParametres?: Partial<Parametres>;
}

export interface ReadableGoogleSheetsExportOptions {
  readableMode?: boolean;
  selectedFields?: readonly SpreadsheetTargetFieldKey[];
  personnes?: readonly Personne[];
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
}

export interface RecentSpreadsheetItem {
  id: string;
  title: string;
  lastUsedAt: string;
}

export interface GoogleSheetsHybridOptions {
  storageEngine?: StorageEngine;
  protocolOverride?: string; // Ex: 'file:' ou 'https:' (utile pour les tests unitaires)
  redirectUriOverride?: string;
}

export class GoogleSheetsHybridEngine {
  readonly ELEMENT_MAPPABLE_FIELDS = ELEMENT_MAPPABLE_FIELDS;
  private readonly storage?: StorageEngine;
  private readonly protocolOverride?: string;
  private readonly redirectUriOverride?: string;

  private clientId = '';
  private accessToken: string | null = null;
  private tokenExpiresAt: number | null = null;

  constructor(options?: GoogleSheetsHybridOptions) {
    this.storage = options?.storageEngine;
    this.protocolOverride = options?.protocolOverride;
    this.redirectUriOverride = options?.redirectUriOverride;

    const unlocked = this.storage?.vault.getUnlockedConfig();
    if (unlocked) {
      this.clientId =
        unlocked.googleSheetsClientId ||
        unlocked.cloud?.googleSheetsClientId ||
        unlocked.cloud?.googleClientId ||
        '';
    }
  }

  /**
   * Détecte si l'application est ouverte via le protocole local `file://`.
   * Si `true`, les appels réseau OAuth2 Google sont désactivés et le moteur bascule
   * automatiquement sur l'import/export de fichiers tableurs locaux (`.xlsx` / `.xls` / `.csv` UTF-8 BOM).
   */
  isLocalFileProtocol(): boolean {
    const proto =
      this.protocolOverride ??
      (typeof window !== 'undefined' && window.location ? window.location.protocol : 'https:');
    return String(proto).toLowerCase() === 'file:';
  }

  getOperatingMode(): HybridSpreadsheetMode {
    return this.isLocalFileProtocol() ? 'local_file_fallback' : 'rest_oauth2';
  }

  getStatus(): {
    mode: HybridSpreadsheetMode;
    isFileProtocol: boolean;
    hasClientId: boolean;
    clientId: string;
    hasValidAccessToken: boolean;
    tokenExpiresAt: number | null;
  } {
    const now = Date.now();
    const validToken =
      Boolean(this.accessToken) &&
      (this.tokenExpiresAt === null || this.tokenExpiresAt - 15_000 > now);
    return {
      mode: this.getOperatingMode(),
      isFileProtocol: this.isLocalFileProtocol(),
      hasClientId: Boolean(this.getClientId()),
      clientId: this.getClientId(),
      hasValidAccessToken: !this.isLocalFileProtocol() && validToken,
      tokenExpiresAt: this.tokenExpiresAt,
    };
  }

  getClientId(): string {
    if (this.clientId) return this.clientId;
    const unlocked = this.storage?.vault.getUnlockedConfig();
    return (
      unlocked?.googleSheetsClientId ||
      unlocked?.cloud?.googleSheetsClientId ||
      unlocked?.cloud?.googleClientId ||
      ''
    );
  }

  /**
   * Configure le Client ID OAuth2 Google Sheets et le mémorise dans le coffre-fort chiffré (`StorageEngine.vault`)
   * si une politique de persistance est fournie.
   */
  async setClientId(
    clientId: string,
    vaultPersistence?: { mode: 'none' | 'quick' | 'pin'; masterPin?: string }
  ): Promise<void> {
    this.clientId = String(clientId ?? '').trim();
    if (this.storage && vaultPersistence) {
      const summary = this.storage.vault.getStateSummary();
      let current = this.storage.vault.getUnlockedConfig();
      if (!current && summary.locked) {
        if (vaultPersistence.mode === 'pin' && vaultPersistence.masterPin) {
          current = await this.storage.vault.unlockConfig(vaultPersistence.masterPin);
        } else {
          throw new Error(
            'Le coffre-fort est verrouillé par Code PIN maître. Déverrouillez-le d\'abord pour ne pas écraser vos identifiants enregistrés.'
          );
        }
      }
      await this.storage.vault.saveConfig(
        {
          ...(current ?? { mode: 'browser' }),
          googleSheetsClientId: this.clientId,
        },
        vaultPersistence.mode,
        vaultPersistence.masterPin
      );
    }
  }

  setAccessToken(token: string | null, expiresInSeconds?: number): void {
    const trimmed = String(token ?? '').trim();
    this.accessToken = trimmed || null;
    this.tokenExpiresAt =
      trimmed && typeof expiresInSeconds === 'number' && expiresInSeconds > 0
        ? Date.now() + expiresInSeconds * 1000
        : null;
  }

  disconnectOAuth(): void {
    this.accessToken = null;
    this.tokenExpiresAt = null;
  }

  /**
   * Extrait le jeton OAuth2 depuis un fragment d'URL de redirection standard (`#access_token=...&state=...`).
   */
  static parseOAuthFragment(hashOrUrl: string, expectedState?: string): {
    accessToken: string;
    expiresIn: number;
    state: string;
  } | null {
    const hashIdx = hashOrUrl.indexOf('#');
    const rawFragment = hashIdx >= 0 ? hashOrUrl.slice(hashIdx + 1) : hashOrUrl.replace(/^#/, '');
    if (!rawFragment) return null;
    const params = new URLSearchParams(rawFragment);
    const accessToken = params.get('access_token') || '';
    if (!accessToken) return null;
    const state = params.get('state') || '';
    if (expectedState && state !== expectedState) {
      throw new Error('État de sécurité OAuth2 (CSRF state) invalide.');
    }
    const expiresIn = Number(params.get('expires_in') || 3600);
    return {
      accessToken,
      expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600,
      state,
    };
  }

  /**
   * Authentification OAuth2 popup standard 100 % autonome (sans `gapi` ni `gis`).
   * Génère l'URL standard `https://accounts.google.com/o/oauth2/v2/auth` et attend le retour du jeton.
   */
  async authenticateWithOAuthPopup(customClientId?: string): Promise<string> {
    if (this.isLocalFileProtocol()) {
      throw new Error(
        'L\'authentification OAuth2 Google est désactivée en ouverture locale (file://). Utilisez l\'import/export de fichiers tableurs locaux (.xlsx, .xls, .csv).'
      );
    }

    const effectiveClientId = (customClientId ?? this.getClientId()).trim();
    if (!effectiveClientId) {
      throw new Error(
        'Veuillez renseigner un Client ID OAuth2 Google dans le coffre-fort de configuration.'
      );
    }
    this.clientId = effectiveClientId;

    if (typeof window === 'undefined') {
      throw new Error('Environnement sans fenêtre navigateur pour ouvrir la popup OAuth2.');
    }

    const stateBytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(stateBytes);
    const csrfState = Array.from(stateBytes, (b) => b.toString(16).padStart(2, '0')).join('');

    const redirectUri =
      this.redirectUriOverride || `${window.location.origin}${window.location.pathname}`;

    const authParams = new URLSearchParams({
      client_id: effectiveClientId,
      redirect_uri: redirectUri,
      response_type: 'token',
      scope: GOOGLE_SHEETS_SCOPE,
      include_granted_scopes: 'true',
      prompt: 'select_account',
      state: csrfState,
    });
    const authUrl = `${GOOGLE_OAUTH2_AUTH_ENDPOINT}?${authParams.toString()}`;

    const openFn = Reflect.get(globalThis, 'open') as
      | ((url?: string, target?: string, features?: string) => Window | null)
      | undefined;
    if (typeof openFn !== 'function') {
      throw new Error('Impossible d\'ouvrir la fenêtre d\'authentification OAuth2.');
    }

    const width = 520;
    const height = 640;
    const left = Math.max(0, Math.round((window.screen.width - width) / 2));
    const top = Math.max(0, Math.round((window.screen.height - height) / 2));
    const popup = openFn(
      authUrl,
      'mes_agendas_gsheets_oauth2',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );

    if (!popup) {
      throw new Error(
        'La fenêtre popup OAuth2 a été bloquée par le navigateur. Autorisez les popups pour ce site.'
      );
    }

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        settled = true;
        clearInterval(pollTimer);
        clearTimeout(timeoutTimer);
        window.removeEventListener('message', onMessage);
      };

      const finishWithFragment = (fragmentOrUrl: string) => {
        try {
          const parsed = GoogleSheetsHybridEngine.parseOAuthFragment(fragmentOrUrl, csrfState);
          if (!parsed) return false;
          cleanup();
          try {
            popup.close();
          } catch {
            // ignore
          }
          this.setAccessToken(parsed.accessToken, parsed.expiresIn);
          resolve(parsed.accessToken);
          return true;
        } catch (err) {
          cleanup();
          reject(err);
          return true;
        }
      };

      const onMessage = (ev: MessageEvent) => {
        if (ev.origin !== window.location.origin) return;
        if (typeof ev.data === 'string' && ev.data.includes('access_token=')) {
          finishWithFragment(ev.data);
        } else if (ev.data && typeof ev.data === 'object' && typeof ev.data.oauthHash === 'string') {
          finishWithFragment(ev.data.oauthHash);
        }
      };
      window.addEventListener('message', onMessage);

      const pollTimer = setInterval(() => {
        if (settled) return;
        if (popup.closed) {
          cleanup();
          reject(new Error('Authentification Google Sheets annulée (fenêtre fermée).'));
          return;
        }
        try {
          const popupHref = popup.location.href;
          if (popupHref && popupHref.startsWith(window.location.origin) && popup.location.hash) {
            finishWithFragment(popup.location.hash);
          }
        } catch {
          // Cross-origin tant que l'utilisateur est sur accounts.google.com : normal
        }
      }, 300);

      const timeoutTimer = setTimeout(() => {
        if (!settled) {
          cleanup();
          try {
            popup.close();
          } catch {
            // ignore
          }
          reject(new Error('Délai d\'authentification Google Sheets dépassé.'));
        }
      }, 180_000);
    });
  }

  // ---- Appels directs REST API Google Sheets v4 via `fetch()` ----

  private async fetchSheetsApi<T = Record<string, unknown>>(
    url: string,
    init: RequestInit = {}
  ): Promise<T> {
    if (this.isLocalFileProtocol()) {
      throw new Error(
        'Appels réseau Google Sheets désactivés en mode fichier local (file://). Utilisez les fonctions tableurs locales.'
      );
    }
    if (!this.accessToken) {
      throw new Error('Jeton OAuth2 Google Sheets requis. Authentifiez-vous d\'abord.');
    }

    const resp = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    });

    const rawText = await resp.text();
    let body: Record<string, unknown> = {};
    try {
      body = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      body = {};
    }

    if (!resp.ok) {
      if (resp.status === 401) {
        this.disconnectOAuth();
        throw new Error('Session OAuth2 Google Sheets expirée. Veuillez vous reconnecter.');
      }
      const apiErr = (body.error as { message?: string } | undefined)?.message;
      throw new Error(apiErr || `Erreur API Google Sheets REST (HTTP ${resp.status}).`);
    }
    return body as T;
  }

  getRecentSpreadsheets(): RecentSpreadsheetItem[] {
    const ls = getSafeStorage();
    if (!ls) return [];
    try {
      const raw = ls.getItem(RECENT_SHEETS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private rememberSpreadsheet(id: string, title: string): void {
    const ls = getSafeStorage();
    if (!ls || !id) return;
    try {
      const filtered = this.getRecentSpreadsheets().filter((item) => item.id !== id);
      filtered.unshift({ id, title: title || id, lastUsedAt: new Date().toISOString() });
      ls.setItem(RECENT_SHEETS_STORAGE_KEY, JSON.stringify(filtered.slice(0, 12)));
    } catch {
      // ignore
    }
  }

  /**
   * Crée une nouvelle feuille Google Sheets distante (`http`/`https`) avec l'onglet `Elements`
   * et les 3 onglets de référence (`Priorites`, `Statuts`, `Categories`).
   */
  async createRemoteSpreadsheet(
    title: string,
    elements: AgendaElement[] = [],
    refTables?: Partial<AgendaReferenceTables>,
    parametres?: Partial<Parametres>
  ): Promise<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    title: string;
    sheetTitle: string;
    exportedCount: number;
  }> {
    const cleanTitle =
      (title || '').trim() || `Mes Agendas Autonomes — Travail (${new Date().toISOString().slice(0, 10)})`;
    const sheetTitle = 'Elements';
    const includeEtatsSheet =
      Array.isArray(refTables?.etats) || isArchetypeModuleEnabled(parametres, 'etats_personnalises');
    const sheetDefs = getExportRefSheetDefinitions(
      includeEtatsSheet ? { etats: refTables?.etats ?? [] } : refTables
    );
    const created = await this.fetchSheetsApi<{
      spreadsheetId?: string;
      spreadsheetUrl?: string;
    }>(SHEETS_REST_BASE, {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: cleanTitle },
        sheets: [
          { properties: { title: sheetTitle } },
          ...sheetDefs.map((d) => ({ properties: { title: d.sheetTitle } })),
          ...(parametres ? [{ properties: { title: 'Parametres' } }] : []),
        ],
      }),
    });

    const spreadsheetId = String(created.spreadsheetId || '');
    const spreadsheetUrl =
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    this.rememberSpreadsheet(spreadsheetId, cleanTitle);

    let exportedCount = 0;
    if (elements.length > 0 || refTables || parametres) {
      const exp = await this.exportToRemoteSpreadsheet(
        spreadsheetId,
        sheetTitle,
        elements,
        cleanTitle,
        refTables,
        parametres
      );
      exportedCount = exp.exportedCount;
    }

    return { spreadsheetId, spreadsheetUrl, title: cleanTitle, sheetTitle, exportedCount };
  }

  /**
   * Inspecte une feuille Google Sheets distante (`GET /v4/spreadsheets/...`), détecte automatiquement
   * le mappage dynamique des colonnes et charge les 3 tables de référence si présentes.
   */
  async inspectRemoteSpreadsheet(
    idOrUrl: string,
    requestedSheetTitle?: string,
    options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
  ): Promise<InspectedHybridSpreadsheet> {
    const spreadsheetId = extractSpreadsheetId(idOrUrl);
    if (!spreadsheetId) {
      throw new Error('Lien ou identifiant Google Sheets invalide.');
    }

    const meta = await this.fetchSheetsApi<{
      spreadsheetId?: string;
      spreadsheetUrl?: string;
      properties?: { title?: string };
      sheets?: Array<{ properties?: { title?: string } }>;
    }>(
      `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`
    );

    const title = String(meta.properties?.title || spreadsheetId);
    const spreadsheetUrl =
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    const sheetNames = (meta.sheets ?? [])
      .map((s) => String(s.properties?.title || ''))
      .filter(Boolean);

    if (sheetNames.length === 0) {
      throw new Error('Aucun onglet disponible dans ce classeur Google Sheets.');
    }
    this.rememberSpreadsheet(spreadsheetId, title);

    const preferredNamedSheet = sheetNames.find((n) => {
      const ascii = n
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return ascii === 'elements' || ascii === 'taches';
    });
    const nonRefSheet =
      preferredNamedSheet ||
      sheetNames.find((n) => !detectRefTableSheetKind(n) && !isHybridParametresSheet(n));
    const defaultSheet =
      requestedSheetTitle && sheetNames.includes(requestedSheetTitle)
        ? requestedSheetTitle
        : nonRefSheet || sheetNames[0];

    const mainRange = encodeURIComponent(`${escapeA1SheetTitle(defaultSheet)}!A1:ZZ2500`);
    const mainValues = await this.fetchSheetsApi<{ values?: unknown[][] }>(
      `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}/values/${mainRange}`
    );
    const rawMainMatrix = mainValues.values ?? [];
    const { headers, rows } = matrixToHeadersAndRows(rawMainMatrix);

    const importedRefTables: Partial<AgendaReferenceTables> = {};
    let importedParametres: Partial<Parametres> | undefined;
    for (const sName of sheetNames) {
      const refKind = detectRefTableSheetKind(sName);
      if (refKind) {
        const refRange = encodeURIComponent(`${escapeA1SheetTitle(sName)}!A1:Z500`);
        const refValues = await this.fetchSheetsApi<{ values?: unknown[][] }>(
          `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}/values/${refRange}`
        );
        const parsedRef = matrixToHeadersAndRows(refValues.values ?? []);
        if (parsedRef.rows.length > 0) {
          importedRefTables[refKind] = normalizeRefTableItems(parsedRef.rows, refKind, false);
        }
      } else if (isHybridParametresSheet(sName)) {
        const paramRange = encodeURIComponent(`${escapeA1SheetTitle(sName)}!A1:ZZ10`);
        const paramValues = await this.fetchSheetsApi<{ values?: unknown[][] }>(
          `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}/values/${paramRange}`
        );
        const parsedParam = matrixToHeadersAndRows(paramValues.values ?? []);
        if (parsedParam.rows.length > 0) {
          importedParametres = parseParametresSheetRow(parsedParam.rows[0]);
        }
      }
    }

    const moduleCtx =
      options?.parametres !== undefined || options?.enabledModules !== undefined
        ? { parametres: options.parametres, enabledModules: options.enabledModules }
        : importedParametres
          ? { parametres: importedParametres }
          : Array.isArray(importedRefTables.etats)
            ? { enabledModules: ['etats_personnalises'] }
            : undefined;
    const detectedMapping = autoDetectExcelMapping(headers, this.loadSavedMapping(), moduleCtx);

    return {
      mode: 'rest_oauth2',
      sourceName: title,
      spreadsheetId,
      spreadsheetUrl,
      sheetNames,
      defaultSheet,
      tabs: [{ name: defaultSheet, headers, rows, rowCount: rows.length, rawMatrix: rawMainMatrix }],
      headers,
      rows,
      rawMatrix: rawMainMatrix,
      detectedMapping,
      ...(Object.keys(importedRefTables).length > 0 ? { importedRefTables } : {}),
      ...(importedParametres ? { importedParametres } : {}),
    };
  }

  /**
   * Exporte les éléments et les 3 tables de référence (`Priorites`, `Statuts`, `Categories`)
   * vers une feuille Google Sheets distante via l'API REST v4 (avec option libellés lisibles & sélection de colonnes).
   */
  async exportToRemoteSpreadsheet(
    idOrUrl: string,
    sheetTitle: string,
    elements: AgendaElement[],
    knownTitle?: string,
    refTables?: Partial<AgendaReferenceTables>,
    parametres?: Partial<Parametres>,
    readableOptions?: ReadableGoogleSheetsExportOptions
  ): Promise<{
    spreadsheetId: string;
    sheetTitle: string;
    exportedCount: number;
    spreadsheetUrl: string;
  }> {
    const spreadsheetId = extractSpreadsheetId(idOrUrl);
    if (!spreadsheetId) {
      throw new Error('Identifiant Google Sheets manquant.');
    }
    const targetSheet = (sheetTitle || 'Elements').trim();
    const effectiveParametres: Partial<Parametres> | undefined =
      parametres ??
      readableOptions?.parametres ??
      (readableOptions?.enabledModules !== undefined
        ? { enabled_modules: normalizeEnabledModuleIds(readableOptions.enabledModules) }
        : undefined);
    const ensured = ensureReferenceTablesForElements(
      refTables,
      elements,
      effectiveParametres ? { parametres: effectiveParametres } : undefined
    );

    const clearRange = encodeURIComponent(`${escapeA1SheetTitle(targetSheet)}!A1:ZZ`);
    await this.fetchSheetsApi(
      `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
      { method: 'POST', body: JSON.stringify({}) }
    );

    let values: unknown[][];
    if (readableOptions?.readableMode || (readableOptions?.selectedFields && readableOptions.selectedFields.length > 0)) {
      const readableTable = buildReadableSpreadsheetExportTable({
        elements: ensured.elements,
        refTables: ensured.refTables,
        personnes: readableOptions.personnes || [],
        selectedFields: readableOptions.selectedFields,
        parametres: effectiveParametres,
        enabledModules: readableOptions.enabledModules,
      });
      values = [
        readableTable.headers,
        ...readableTable.rows.map((r) => readableTable.headers.map((h) => r[h] ?? '')),
      ];
    } else {
      values = buildExportElementMatrix(ensured.elements, {
        parametres: effectiveParametres,
        refTables: ensured.refTables,
      });
    }
    const writeRange = encodeURIComponent(`${escapeA1SheetTitle(targetSheet)}!A1`);
    await this.fetchSheetsApi(
      `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}/values/${writeRange}?valueInputOption=RAW`,
      {
        method: 'PUT',
        body: JSON.stringify({
          range: `${escapeA1SheetTitle(targetSheet)}!A1`,
          majorDimension: 'ROWS',
          values,
        }),
      }
    );

    // Synchronisation des onglets de tables de référence (Priorites, Statuts, Categories + Etats si actif)
    const meta = await this.fetchSheetsApi<{
      sheets?: Array<{ properties?: { title?: string } }>;
    }>(`${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties(title)`);
    const existingNames = new Set(
      (meta.sheets ?? []).map((s) => String(s.properties?.title || '')).filter(Boolean)
    );
    const refDefs = getExportRefSheetDefinitions(ensured.refTables);
    const missingRequests = refDefs.filter(
      (def) => !existingNames.has(def.sheetTitle)
    ).map((def) => ({
      addSheet: { properties: { title: def.sheetTitle } },
    }));

    if (missingRequests.length > 0) {
      await this.fetchSheetsApi(
        `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
        {
          method: 'POST',
          body: JSON.stringify({ requests: missingRequests }),
        }
      );
    }

    for (const def of refDefs) {
      const refClear = encodeURIComponent(`${escapeA1SheetTitle(def.sheetTitle)}!A1:Z`);
      await this.fetchSheetsApi(
        `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}/values/${refClear}:clear`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      const refMatrix = buildExportRefTableMatrix(def.kind, ensured.refTables[def.kind] || []);
      const refWrite = encodeURIComponent(`${escapeA1SheetTitle(def.sheetTitle)}!A1`);
      await this.fetchSheetsApi(
        `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}/values/${refWrite}?valueInputOption=RAW`,
        {
          method: 'PUT',
          body: JSON.stringify({
            range: `${escapeA1SheetTitle(def.sheetTitle)}!A1`,
            majorDimension: 'ROWS',
            values: refMatrix,
          }),
        }
      );
    }

    if (parametres) {
      const paramSheetTitle = 'Parametres';
      if (!existingNames.has(paramSheetTitle)) {
        await this.fetchSheetsApi(
          `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
          {
            method: 'POST',
            body: JSON.stringify({
              requests: [{ addSheet: { properties: { title: paramSheetTitle } } }],
            }),
          }
        );
      }
      const paramClear = encodeURIComponent(`${escapeA1SheetTitle(paramSheetTitle)}!A1:ZZ`);
      await this.fetchSheetsApi(
        `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}/values/${paramClear}:clear`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      const hasEtats = Array.isArray(ensured.refTables.etats);
      const pRows = serializeParametresSheetRows(parametres, { etatsActive: hasEtats });
      const pCols =
        pRows[0]?.enabled_modules !== undefined
          ? getParametresExportColumnsForModules({
              ...parametres,
              enabled_modules: normalizeEnabledModuleIds(pRows[0].enabled_modules),
            })
          : TABLE_DEFAULT_COLUMNS.parametres;
      const paramMatrix: unknown[][] = [[...pCols], ...pRows.map((r) => pCols.map((c) => r[c] ?? ''))];
      const paramWrite = encodeURIComponent(`${escapeA1SheetTitle(paramSheetTitle)}!A1`);
      await this.fetchSheetsApi(
        `${SHEETS_REST_BASE}/${encodeURIComponent(spreadsheetId)}/values/${paramWrite}?valueInputOption=RAW`,
        {
          method: 'PUT',
          body: JSON.stringify({
            range: `${escapeA1SheetTitle(paramSheetTitle)}!A1`,
            majorDimension: 'ROWS',
            values: paramMatrix,
          }),
        }
      );
    }

    if (knownTitle) {
      this.rememberSpreadsheet(spreadsheetId, knownTitle);
    }
    return {
      spreadsheetId,
      sheetTitle: targetSheet,
      exportedCount: Math.max(0, values.length - 1),
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    };
  }

  // ---- Mode Repli Fichier Local (`file://`) & Tableurs Compatibles (.xlsx / .xls / .csv UTF-8 BOM) ----

  /**
   * Génère en mémoire (et télécharge optionnellement) un fichier tableur local compatible
   * Google Sheets / Excel :
   * - `.xlsx` ou `.xls` : classeur multi-onglets (`Elements` + `Priorites`, `Statuts`, `Categories`)
   * - `.csv` : fichier CSV standard RFC-4180 encodé en UTF-8 avec BOM (`\uFEFF`)
   */
  exportLocalSpreadsheet(
    elements: AgendaElement[],
    options?: {
      format?: LocalSpreadsheetFormat;
      agendaName?: string;
      filename?: string;
      refTables?: Partial<AgendaReferenceTables>;
      parametres?: Partial<Parametres>;
      enabledModules?: readonly string[] | null;
      triggerDownload?: boolean;
      csvDelimiter?: ';' | ',';
      readableMode?: boolean;
      selectedFields?: readonly SpreadsheetTargetFieldKey[];
      personnes?: readonly Personne[];
    }
  ): { filename: string; bytes: Uint8Array; mimeType: string } {
    const format: LocalSpreadsheetFormat = options?.format ?? 'xlsx';
    const effectiveParametres: Partial<Parametres> | undefined =
      options?.parametres ??
      (options?.enabledModules !== undefined
        ? { enabled_modules: normalizeEnabledModuleIds(options.enabledModules) }
        : undefined);
    const ensured = ensureReferenceTablesForElements(
      options?.refTables,
      elements,
      effectiveParametres ? { parametres: effectiveParametres } : undefined
    );
    const exportElementCols = getElementExportColumnsForModules({
      parametres: effectiveParametres,
      refTables: ensured.refTables,
    });
    const defaultExportName = buildTimestampedReadableExportFilename({
      agendaName: options?.agendaName || 'Travail',
      format,
    });
    const shouldDownload = options?.triggerDownload !== false;
    const useReadable = Boolean(
      options?.readableMode || (options?.selectedFields && options.selectedFields.length > 0)
    );

    if (format === 'csv') {
      let ensuredBom: string;
      if (useReadable) {
        ensuredBom = serializeReadableSpreadsheetToCsvWithBom(
          {
            elements: ensured.elements,
            refTables: ensured.refTables,
            personnes: options?.personnes || [],
            selectedFields: options?.selectedFields,
            parametres: effectiveParametres,
            enabledModules: options?.enabledModules,
          },
          options?.csvDelimiter ?? ';'
        );
      } else {
        const elementObjects = buildExportElementObjects(ensured.elements, Number.POSITIVE_INFINITY, {
          parametres: effectiveParametres,
          refTables: ensured.refTables,
        });
        const csvString = serializeTableToStandardCsv(
          elementObjects,
          exportElementCols,
          options?.csvDelimiter ?? ';',
          true // UTF-8 BOM (\uFEFF) inclus
        );
        ensuredBom = csvString.startsWith('\uFEFF') ? csvString : '\uFEFF' + csvString;
      }
      const bytes = new TextEncoder().encode(ensuredBom);
      let finalName = (options?.filename || defaultExportName).trim();
      if (!finalName.toLowerCase().endsWith('.csv')) finalName += '.csv';
      const mimeType = 'text/csv;charset=utf-8';
      if (shouldDownload) {
        triggerLocalDownload(new Blob([toArrayBuffer(bytes)], { type: mimeType }), finalName);
      }
      return { filename: finalName, bytes, mimeType };
    }

    // Formats classeurs multi-onglets (.xlsx ou .xls) incluant Elements + tables de référence actives (+ Parametres si fourni)
    const workbook = XLSX.utils.book_new();
    if (useReadable) {
      const readableTable = buildReadableSpreadsheetExportTable({
        elements: ensured.elements,
        refTables: ensured.refTables,
        personnes: options?.personnes || [],
        selectedFields: options?.selectedFields,
        parametres: effectiveParametres,
        enabledModules: options?.enabledModules,
      });
      const elementWs = XLSX.utils.json_to_sheet(readableTable.rows, {
        header: readableTable.headers,
      });
      XLSX.utils.book_append_sheet(workbook, elementWs, 'Elements');
    } else {
      const elementWs = XLSX.utils.json_to_sheet(
        buildExportElementObjects(ensured.elements, 32000, {
          parametres: effectiveParametres,
          refTables: ensured.refTables,
        }),
        { header: exportElementCols }
      );
      XLSX.utils.book_append_sheet(workbook, elementWs, 'Elements');
    }

    for (const def of getExportRefSheetDefinitions(ensured.refTables)) {
      const refWs = XLSX.utils.json_to_sheet(
        buildExportRefTableObjects(ensured.refTables[def.kind] || []),
        { header: TABLE_DEFAULT_COLUMNS[def.kind] }
      );
      XLSX.utils.book_append_sheet(workbook, refWs, def.sheetTitle);
    }
    if (options?.parametres) {
      const hasEtats = Array.isArray(ensured.refTables.etats);
      const paramRows = serializeParametresSheetRows(options.parametres, { etatsActive: hasEtats });
      const resolvedParamHeader =
        paramRows[0]?.enabled_modules !== undefined
          ? getParametresExportColumnsForModules({
              ...options.parametres,
              enabled_modules: normalizeEnabledModuleIds(paramRows[0].enabled_modules),
            })
          : TABLE_DEFAULT_COLUMNS.parametres;
      const paramWs = XLSX.utils.json_to_sheet(paramRows, {
        header: resolvedParamHeader,
      });
      XLSX.utils.book_append_sheet(workbook, paramWs, 'Parametres');
    }

    const bookType = format === 'xls' ? 'biff8' : 'xlsx';
    const ext = format === 'xls' ? '.xls' : '.xlsx';
    const mimeType =
      format === 'xls'
        ? 'application/vnd.ms-excel'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    let finalName = (options?.filename || defaultExportName).trim();
    if (!finalName.toLowerCase().endsWith(ext)) finalName += ext;

    const arrayOut = XLSX.write(workbook, { bookType, type: 'array' }) as ArrayBuffer;
    const bytes = new Uint8Array(arrayOut);
    if (shouldDownload) {
      triggerLocalDownload(new Blob([toArrayBuffer(bytes)], { type: mimeType }), finalName);
    }
    return { filename: finalName, bytes, mimeType };
  }

  /**
   * Inspecte un fichier tableur local (`.xlsx`, `.xls`, ou `.csv` UTF-8 BOM / Windows-1252) avec détection
   * automatique du mappage des colonnes et extraction des tables de référence (`Priorites`, `Statuts`, `Categories`, `Etats`).
   */
  async inspectLocalSpreadsheet(
    fileOrBytes: File | { name: string; bytes: Uint8Array },
    options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
  ): Promise<InspectedHybridSpreadsheet> {
    const fileName = fileOrBytes.name || 'tableur.xlsx';
    if (fileOrBytes instanceof File) {
      if (fileOrBytes.size === 0) {
        throw new Error(`Le fichier tableur « ${fileName} » est vide (0 octet).`);
      }
      if (fileOrBytes.size > 32 * 1024 * 1024) {
        throw new Error(`Le fichier tableur « ${fileName} » dépasse la taille maximale autorisée (32 Mo).`);
      }
    }
    const rawBytes =
      fileOrBytes instanceof File
        ? await readSafCompatibleBytes(fileOrBytes)
        : fileOrBytes.bytes;

    if (!rawBytes || rawBytes.byteLength === 0) {
      throw new Error(`Le fichier tableur « ${fileName} » est vide (0 octet).`);
    }
    if (rawBytes.byteLength > 32 * 1024 * 1024) {
      throw new Error(`Le fichier tableur « ${fileName} » dépasse la taille maximale autorisée (32 Mo).`);
    }

    const lowerName = fileName.toLowerCase();
    if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv')) {
      const decoded = decodeSpreadsheetCsvBytes(rawBytes);
      const rawMat = parseRawCsvMatrix(decoded.text, decoded.delimiter).rows;
      const parsedRows = parseUniversalCsv(decoded.text, decoded.delimiter);
      const headers =
        rawMat.length > 0
          ? rawMat[0].map((h, i) => h.trim() || `Colonne_${i + 1}`)
          : [...TABLE_DEFAULT_COLUMNS.elements];
      const moduleCtx =
        options?.parametres !== undefined || options?.enabledModules !== undefined
          ? { parametres: options.parametres, enabledModules: options.enabledModules }
          : undefined;
      const detectedMapping = autoDetectExcelMapping(headers, this.loadSavedMapping(), moduleCtx);
      const tabName = 'Elements';
      return {
        mode: 'local_file_fallback',
        sourceName: fileName,
        sheetNames: [tabName],
        defaultSheet: tabName,
        tabs: [{ name: tabName, headers, rows: parsedRows, rowCount: parsedRows.length, rawMatrix: rawMat }],
        headers,
        rows: parsedRows,
        rawMatrix: rawMat,
        detectedMapping,
      };
    }

    // Lecture .xlsx / .xls sécurisée via le module local bundlé (ZIP OOXML, BIFF/OLE2, XML/HTML-table)
    const workbook = readExcelWorkbookSafely(rawBytes, fileName);
    const importedRefTables: Partial<AgendaReferenceTables> = {};
    let importedParametres: Partial<Parametres> | undefined;
    const tabs: InspectedSpreadsheetTab[] = workbook.SheetNames.map((sheetName) => {
      const ws = workbook.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: '',
        raw: true,
      });
      const { headers, rows } = matrixToHeadersAndRows(matrix);
      const refKind = detectRefTableSheetKind(sheetName);
      if (refKind && rows.length > 0) {
        importedRefTables[refKind] = normalizeRefTableItems(rows, refKind, false);
      } else if (isHybridParametresSheet(sheetName) && rows.length > 0) {
        importedParametres = parseParametresSheetRow(rows[0]);
      }
      return {
        name: sheetName,
        headers,
        rows,
        rowCount: rows.length,
        rawMatrix: matrix,
      };
    });

    const isAuxTab = (tName: string): boolean =>
      Boolean(detectRefTableSheetKind(tName)) || isHybridParametresSheet(tName);
    const nonRefWithRows = tabs.find((t) => !isAuxTab(t.name) && t.rowCount > 0);
    const nonRefAny = tabs.find((t) => !isAuxTab(t.name));
    const defaultSheet =
      nonRefWithRows?.name || nonRefAny?.name || tabs.find((t) => t.rowCount > 0)?.name || tabs[0]?.name || '';
    const activeTab = tabs.find((t) => t.name === defaultSheet);
    const headers = activeTab?.headers ?? [];
    const rows = activeTab?.rows ?? [];
    const moduleCtx =
      options?.parametres !== undefined || options?.enabledModules !== undefined
        ? { parametres: options.parametres, enabledModules: options.enabledModules }
        : importedParametres
          ? { parametres: importedParametres }
          : Array.isArray(importedRefTables.etats)
            ? { enabledModules: ['etats_personnalises'] }
            : undefined;
    const detectedMapping = autoDetectExcelMapping(headers, this.loadSavedMapping(), moduleCtx);

    return {
      mode: 'local_file_fallback',
      sourceName: fileName,
      sheetNames: tabs.map((t) => t.name),
      defaultSheet,
      tabs,
      headers,
      rows,
      rawMatrix: activeTab?.rawMatrix,
      detectedMapping,
      ...(Object.keys(importedRefTables).length > 0 ? { importedRefTables } : {}),
      ...(importedParametres ? { importedParametres } : {}),
    };
  }

  // ---- Mappage dynamique des colonnes & intégration commune (Cloud REST + Fichiers Locaux) ----

  loadSavedMapping(): Record<string, string> {
    const ls = getSafeStorage();
    if (!ls) return {};
    try {
      const raw = ls.getItem(EXCEL_MAPPING_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return normalizeElementColumnMapping(parsed).mapping;
    } catch {
      return {};
    }
  }

  saveMapping(mapping: Record<string, string>): void {
    const ls = getSafeStorage();
    if (!ls) return;
    try {
      const clean: Record<string, string> = {};
      const normalized = normalizeElementColumnMapping(mapping).mapping;
      for (const [k, v] of Object.entries(normalized)) {
        if (v) clean[k] = v;
      }
      ls.setItem(EXCEL_MAPPING_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore
    }
  }

  applyMappingAndIntegrate(
    existingElements: AgendaElement[],
    rows: Record<string, unknown>[],
    mapping: Record<string, string>,
    mode: 'merge' | 'replace',
    existingRefTables?: Partial<AgendaReferenceTables>,
    importedRefTables?: Partial<AgendaReferenceTables>,
    options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
  ): { elements: AgendaElement[]; importedCount: number; refTables: AgendaReferenceTables } {
    this.saveMapping(mapping);
    const hasModuleCtx = options !== undefined && (options.parametres !== undefined || options.enabledModules !== undefined);
    const effectiveParametres: Partial<Parametres> | undefined =
      options?.parametres ??
      (options?.enabledModules !== undefined
        ? { enabled_modules: normalizeEnabledModuleIds(options.enabledModules) }
        : undefined);
    const etatsEnabled = hasModuleCtx
      ? isArchetypeModuleEnabled(effectiveParametres, 'etats_personnalises')
      : Array.isArray(importedRefTables?.etats) || Array.isArray(existingRefTables?.etats);

    const mapped = applyExcelMappingToRows(
      rows,
      mapping,
      hasModuleCtx ? { parametres: effectiveParametres } : undefined
    );
    const importedCount = mapped.filter(
      (m) => m.titre_element && String(m.titre_element).trim().length > 0
    ).length;
    const integrated = integrateElementsLogic(existingElements, mapped, mode);

    const mergeRefKind = (kind: ExtendedRefTableKind): RefTableItem[] | undefined => {
      const inc = importedRefTables?.[kind];
      const cur = existingRefTables?.[kind];
      const combined =
        mode === 'replace' && inc !== undefined && (kind === 'etats' || inc.length > 0)
          ? inc
          : [...(cur || []), ...(inc || [])];
      if (combined.length === 0) return kind === 'etats' && (inc !== undefined || cur !== undefined) ? [] : undefined;
      const byId = new Map<string, RefTableItem>();
      for (const item of combined) {
        if (item?.id) byId.set(item.id, item);
      }
      return Array.from(byId.values());
    };

    const mergedEtats = etatsEnabled ? mergeRefKind('etats') : undefined;
    const ensured = ensureReferenceTablesForElements(
      {
        priorites: mergeRefKind('priorites'),
        statuts: mergeRefKind('statuts'),
        categories: mergeRefKind('categories'),
        ...(etatsEnabled && mergedEtats !== undefined ? { etats: mergedEtats } : {}),
      },
      integrated,
      hasModuleCtx ? { parametres: effectiveParametres } : undefined
    );
    return {
      elements: ensured.elements,
      importedCount,
      refTables: ensured.refTables,
    };
  }
}

// ============================================================================
// 3. ASSISTANT DE MIGRATION (`LegacyMigrationEngine`)
//    Détecte les anciens agendas v1.6.3.2 (IndexedDB `AgendaDesTachesDB_v161` / `localStorage`)
//    en l'absence de `index_agendas.json` et les convertit en fichiers JSON autonomes.
// ============================================================================

const LEGACY_IDB_NAME = 'AgendaDesTachesDB_v161';
const LEGACY_IDB_STORE_AGENDAS = 'agendas';
const LEGACY_IDB_STORE_SETTINGS = 'settings';
const LEGACY_LS_PREFIX = 'agenda_v161_';
const LEGACY_LS_META_KEY = 'agenda_v161_meta';
const LEGACY_V15_KEYS = {
  PARAMETRES: 'todo_v15_parametres',
  LEGACY_ITEMS_KEY: 'todo_v15_taches',
  PERSONNES: 'todo_v15_personnes',
} as const;

export interface RawLegacyAgendaRecord {
  agendaId: string;
  nom?: string;
  parametres?: Partial<Parametres>;
  personnes?: Partial<Personne>[];
  elements?: Partial<AgendaElement>[];
  refTables?: Partial<AgendaReferenceTables>;
  updatedAt?: string;
}

export interface ExtractedLegacyAgenda {
  agendaId: string;
  nom: string;
  elementCount: number;
  personCount: number;
  updatedAt: string;
  parametres: Parametres;
  personnes: Personne[];
  elements: AgendaElement[];
  refTables: AgendaReferenceTables;
}

export interface LegacyMigrationProposal {
  needed: true;
  sourceVersion: string;
  activeAgendaId: string;
  totalAgendas: number;
  totalElements: number;
  agendas: ExtractedLegacyAgenda[];
  promptMessage: string;
}

export interface LegacyMigrationExecutionResult {
  convertedCount: number;
  activeAgendaId: string;
  indexDocument: AgendaIndexDocument;
  agendaFiles: string[];
}

export interface LegacyDataProbeOverride {
  agendas: RawLegacyAgendaRecord[];
  activeAgendaId?: string;
}

function readLegacyMigrationIntraDayFallback(cleanId: string): Record<string, number> {
  const ls = getSafeStorage();
  if (!ls) return {};
  try {
    for (const k of [
      `mes_agendas_v1711_intraday_order_${cleanId}`,
      'mes_agendas_v1711_intraday_order_',
      `agenda_v1622_intraday_${cleanId}`,
    ]) {
      const val = ls.getItem(k);
      if (val) {
        const parsed = parseIntraDayOrderMapParam(val);
        if (parsed && Object.keys(parsed).length > 0) return parsed;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

function buildNormalizedLegacyParametres(
  raw: Partial<Parametres> | undefined,
  nom: string,
  cleanId = 'travail',
  aliveElementIds?: ReadonlySet<number>
): Parametres {
  const layout = normalizeHeaderLayout(raw?.header_layout);
  const rowsVis = upgradeHeaderRowsVisibilityForLayout(raw?.header_rows_visibility, raw?.header_layout);
  const rawIntra =
    raw?.intra_day_order_map !== undefined
      ? parseIntraDayOrderMapParam(raw.intra_day_order_map) ?? {}
      : readLegacyMigrationIntraDayFallback(cleanId);
  const cleanIntra = aliveElementIds
    ? purgeDeletedFromIntraDayOrderMap(rawIntra, aliveElementIds)
    : rawIntra;
  const favs = parseMainMenuFavoritesParam(raw?.main_menu_favorites) ?? [...DEFAULT_MAIN_MENU_FAVORITE_IDS];
  const rawMods: unknown = raw?.enabled_modules;
  const hasExplicitModules = Boolean(
    Array.isArray(rawMods) || (typeof rawMods === 'string' && rawMods.trim().startsWith('['))
  );
  const normalizedMods: ArchetypeModuleId[] | undefined = hasExplicitModules
    ? normalizeEnabledModuleIds(rawMods)
    : undefined;
  const rawTplId = typeof raw?.etats_template_id === 'string' ? raw.etats_template_id.trim() : '';
  return {
    liste_nom: nom,
    liste_fichier: raw?.liste_fichier || `${nom}.zip`,
    dernier_mois: typeof raw?.dernier_mois === 'number' ? raw.dernier_mois : new Date().getMonth(),
    interface_mode: raw?.interface_mode === 'succinct' ? 'succinct' : 'étendu',
    langue: raw?.langue === 'en' ? 'en' : 'fr',
    ...(raw?.fuseau_horaire ? { fuseau_horaire: raw.fuseau_horaire } : {}),
    suppression_jours: typeof raw?.suppression_jours === 'number' ? raw.suppression_jours : 7,
    notifications_actives: raw?.notifications_actives ?? true,
    notifications_muette: raw?.notifications_muette ?? false,
    '1er_jour_semaine': raw?.['1er_jour_semaine'] === 'Dimanche' ? 'Dimanche' : 'Lundi',
    sauvegarde_auto_delai_minutes:
      typeof raw?.sauvegarde_auto_delai_minutes === 'number' ? raw.sauvegarde_auto_delai_minutes : 5,
    theme: normalizeAppTheme(raw?.theme ?? DEFAULT_APP_THEME),
    jours_ouvres_auto: raw?.jours_ouvres_auto ?? true,
    jours_non_travailles: Array.isArray(raw?.jours_non_travailles)
      ? raw.jours_non_travailles
      : ['Samedi', 'Dimanche'],
    nb_max_elements_jour: typeof raw?.nb_max_elements_jour === 'number' ? raw.nb_max_elements_jour : 5,
    header_layout: layout ?? cloneDefaultHeaderLayout(),
    header_rows_visibility: rowsVis ?? cloneDefaultHeaderRowsVisibility(),
    custom_sort_config: normalizeCustomSortConfig(raw?.custom_sort_config),
    element_color_criterion: normalizeElementColorCriterion(raw?.element_color_criterion),
    element_frame_height: normalizeElementFrameHeight(
      raw?.element_frame_height,
      DEFAULT_ELEMENT_FRAME_HEIGHT
    ),
    view_font_family: normalizeViewFontFamily(
      raw?.view_font_family,
      DEFAULT_VIEW_FONT_FAMILY
    ),
    view_font_size: normalizeViewFontSize(
      raw?.view_font_size,
      DEFAULT_VIEW_FONT_SIZE
    ),
    main_menu_favorites: favs,
    menu_button_scale: normalizeMenuButtonScale(
      raw?.menu_button_scale,
      DEFAULT_MENU_BUTTON_SCALE
    ),
    element_badge_button_scale: normalizeElementBadgeButtonScale(
      raw?.element_badge_button_scale,
      DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
    ),
    checkbox_size: normalizeCheckboxSize(raw?.checkbox_size, DEFAULT_CHECKBOX_SIZE),
    collapse_button_size: normalizeCollapseButtonSize(
      raw?.collapse_button_size,
      DEFAULT_COLLAPSE_BUTTON_SIZE
    ),
    calendar_month_zoom: normalizeCalendarZoom(
      raw?.calendar_month_zoom,
      DEFAULT_CALENDAR_ZOOM
    ),
    calendar_week_zoom: normalizeCalendarZoom(
      raw?.calendar_week_zoom,
      DEFAULT_CALENDAR_ZOOM
    ),
    default_recurrence_unit: normalizeRecurrenceUnit(
      raw?.default_recurrence_unit,
      DEFAULT_RECURRENCE_UNIT
    ),
    default_recurrence_frequency: normalizePositiveRecurrenceInt(
      raw?.default_recurrence_frequency,
      DEFAULT_RECURRENCE_FREQUENCY
    ),
    default_recurrence_interval: normalizePositiveRecurrenceInt(
      raw?.default_recurrence_interval,
      DEFAULT_RECURRENCE_INTERVAL
    ),
    recurrence_projection_horizon_months: normalizeRecurrenceHorizonMonths(
      raw?.recurrence_projection_horizon_months,
      DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
    ),
    intra_day_order_map: cleanIntra,
    ...(normalizedMods !== undefined ? { enabled_modules: normalizedMods } : {}),
    ...(normalizedMods?.includes('etats_personnalises') && rawTplId
      ? { etats_template_id: rawTplId as Parametres['etats_template_id'] }
      : {}),
  };
}

export class LegacyMigrationEngine {
  private readonly storage: StorageEngine;
  private readonly probeOverride?: LegacyDataProbeOverride;

  constructor(storageEngine: StorageEngine, options?: { probeOverride?: LegacyDataProbeOverride }) {
    this.storage = storageEngine;
    this.probeOverride = options?.probeOverride;
  }

  private async readExistingLegacyIndexedDb(): Promise<{
    agendas: RawLegacyAgendaRecord[];
    activeAgendaId: string | null;
  }> {
    if (typeof indexedDB === 'undefined') {
      return { agendas: [], activeAgendaId: null };
    }

    // Si indexedDB.databases() est disponible, vérifie l'existence sans créer de base vide
    if (typeof indexedDB.databases === 'function') {
      try {
        const dbs = await indexedDB.databases();
        const exists = dbs.some((d) => d.name === LEGACY_IDB_NAME);
        if (!exists) {
          return { agendas: [], activeAgendaId: null };
        }
      } catch {
        // Poursuit avec l'ouverture protégée par abort sur oldVersion === 0
      }
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (res: { agendas: RawLegacyAgendaRecord[]; activeAgendaId: string | null }, dbToClose?: IDBDatabase | null): void => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        if (dbToClose) {
          try {
            dbToClose.close();
          } catch {
            // ignore
          }
        }
        resolve(res);
      };
      const safetyTimer = setTimeout(() => {
        finish({ agendas: [], activeAgendaId: null });
      }, 1500);

      let abortedNewCreation = false;
      try {
        const req = indexedDB.open(LEGACY_IDB_NAME);
        req.onupgradeneeded = (ev) => {
          if (ev.oldVersion === 0) {
            abortedNewCreation = true;
            req.transaction?.abort();
          }
        };
        req.onerror = () => finish({ agendas: [], activeAgendaId: null });
        req.onblocked = () => finish({ agendas: [], activeAgendaId: null });
        req.onsuccess = () => {
          const db = req.result;
          if (abortedNewCreation || !db.objectStoreNames.contains(LEGACY_IDB_STORE_AGENDAS)) {
            finish({ agendas: [], activeAgendaId: null }, db);
            return;
          }

          let agendas: RawLegacyAgendaRecord[] = [];
          let activeAgendaId: string | null = null;
          const storesToRead = [LEGACY_IDB_STORE_AGENDAS];
          if (db.objectStoreNames.contains(LEGACY_IDB_STORE_SETTINGS)) {
            storesToRead.push(LEGACY_IDB_STORE_SETTINGS);
          }

          try {
            const tx = db.transaction(storesToRead, 'readonly');
            const agReq = tx.objectStore(LEGACY_IDB_STORE_AGENDAS).getAll();
            agReq.onsuccess = () => {
              if (Array.isArray(agReq.result)) {
                agendas = agReq.result as RawLegacyAgendaRecord[];
              }
            };
            if (storesToRead.includes(LEGACY_IDB_STORE_SETTINGS)) {
              const metaReq = tx.objectStore(LEGACY_IDB_STORE_SETTINGS).get('meta');
              metaReq.onsuccess = () => {
                const res = metaReq.result as { value?: { activeAgendaId?: string } } | undefined;
                if (res?.value?.activeAgendaId) {
                  activeAgendaId = res.value.activeAgendaId;
                }
              };
            }
            tx.oncomplete = () => {
              finish({ agendas, activeAgendaId }, db);
            };
            tx.onabort = () => {
              finish({ agendas: [], activeAgendaId: null }, db);
            };
            tx.onerror = () => {
              finish({ agendas: [], activeAgendaId: null }, db);
            };
          } catch {
            finish({ agendas: [], activeAgendaId: null }, db);
          }
        };
      } catch {
        finish({ agendas: [], activeAgendaId: null });
      }
    });
  }

  private readLegacyLocalStorageFallbacks(): {
    agendas: RawLegacyAgendaRecord[];
    activeAgendaId: string | null;
  } {
    const ls = getSafeStorage();
    if (!ls) return { agendas: [], activeAgendaId: null };

    const agendas: RawLegacyAgendaRecord[] = [];
    let activeAgendaId: string | null = null;

    try {
      const rawMeta = ls.getItem(LEGACY_LS_META_KEY);
      if (rawMeta) {
        const parsedMeta = JSON.parse(rawMeta) as { activeAgendaId?: string };
        if (parsedMeta?.activeAgendaId) {
          activeAgendaId = parsedMeta.activeAgendaId;
        }
      }

      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (key && key.startsWith(`${LEGACY_LS_PREFIX}agenda_`)) {
          const raw = ls.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw) as RawLegacyAgendaRecord;
            if (parsed?.agendaId) {
              agendas.push(parsed);
            }
          }
        }
      }

      // Repli additionnel v1.5 si aucune clé v1.6.1+ n'est trouvée
      if (agendas.length === 0) {
        const pRaw = ls.getItem(LEGACY_V15_KEYS.PARAMETRES);
        const tRaw = ls.getItem(LEGACY_V15_KEYS.LEGACY_ITEMS_KEY);
        const peRaw = ls.getItem(LEGACY_V15_KEYS.PERSONNES);
        if (pRaw || tRaw || peRaw) {
          const params = pRaw ? (JSON.parse(pRaw) as Partial<Parametres>) : {};
          const nom = (params.liste_nom || 'Travail').trim() || 'Travail';
          agendas.push({
            agendaId: sanitizeAgendaId(nom),
            nom,
            parametres: params,
            elements: tRaw ? (JSON.parse(tRaw) as Partial<AgendaElement>[]) : [],
            personnes: peRaw ? (JSON.parse(peRaw) as Partial<Personne>[]) : [],
            updatedAt: new Date().toISOString(),
          });
        }
      }
    } catch {
      // ignore erreurs de lecture localStorage
    }

    return { agendas, activeAgendaId };
  }

  private normalizeRawRecord(rawInput: RawLegacyAgendaRecord): ExtractedLegacyAgenda | null {
    const raw = normalizeElementSchema(rawInput);
    const fallbackName = String(raw.nom || raw.parametres?.liste_nom || raw.agendaId || '').trim();
    if (!fallbackName) return null;

    let cleanId: string;
    try {
      cleanId = normalizeAgendaIdForFile(raw.agendaId || sanitizeAgendaId(fallbackName));
    } catch {
      cleanId = normalizeAgendaIdForFile(sanitizeAgendaId(fallbackName) || 'agenda');
    }

    const validPeople = ensureValidPersonnesList(raw.personnes ?? []);
    const realElements = (Array.isArray(raw.elements) ? raw.elements : []).filter(
      (t): t is AgendaElement => Boolean(t && typeof t === 'object' && !t.isVirtualRecurrence && t.titre_element)
    );
    const integrity = sanitizeAgendaRelationalIntegrity({
      parametres: raw.parametres as Parametres | undefined,
      personnes: validPeople,
      elements: realElements,
      refTables: raw.refTables,
    });
    const ensuredRefs = ensureReferenceTablesForElements(
      integrity.refTables ?? raw.refTables ?? createDefaultReferenceTables(),
      integrity.elements,
      raw.parametres ? { parametres: raw.parametres as Parametres } : undefined
    );
    const aliveElementIds = new Set<number>(ensuredRefs.elements.map((e) => e.id_element));
    const parametres = buildNormalizedLegacyParametres(
      raw.parametres,
      fallbackName,
      cleanId,
      aliveElementIds
    );
    const hasExplicitMods = Array.isArray(parametres.enabled_modules);
    const finalSanitized = hasExplicitMods
      ? sanitizeInactiveModulesInData(ensuredRefs.refTables, ensuredRefs.elements, parametres)
      : { refTables: ensuredRefs.refTables, elements: ensuredRefs.elements, parametres };
    const updatedAt =
      typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
        ? raw.updatedAt.trim()
        : new Date().toISOString();

    return {
      agendaId: cleanId,
      nom: fallbackName,
      elementCount: countActiveElementsForAgenda(finalSanitized.elements),
      personCount: integrity.personnes.length,
      updatedAt,
      parametres: finalSanitized.parametres,
      personnes: integrity.personnes,
      elements: finalSanitized.elements,
      refTables: finalSanitized.refTables,
    };
  }

  /**
   * Vérifie au premier démarrage si `index_agendas.json` est absent alors que d'anciennes
   * données IndexedDB / localStorage v1.6.3.2 sont présentes.
   * Si oui, retourne une proposition complète de migration prête à afficher à l'utilisateur.
   */
  async detectPendingMigration(options?: { ignoreDismissedFlag?: boolean }): Promise<LegacyMigrationProposal | null> {
    if (!options?.ignoreDismissedFlag) {
      const ls = getSafeStorage();
      if (ls?.getItem(MIGRATION_STATE_STORAGE_KEY) === 'dismissed') {
        return null;
      }
    }

    const existingIndex = await this.storage.loadAgendasIndex();
    if (existingIndex && Array.isArray(existingIndex.agendas) && existingIndex.agendas.length > 0) {
      return null;
    }

    const byId = new Map<string, ExtractedLegacyAgenda>();
    let detectedActiveId: string | null = null;

    if (this.probeOverride) {
      detectedActiveId = this.probeOverride.activeAgendaId ?? null;
      for (const raw of this.probeOverride.agendas) {
        const norm = this.normalizeRawRecord(raw);
        if (norm) byId.set(norm.agendaId, norm);
      }
    } else {
      const lsData = this.readLegacyLocalStorageFallbacks();
      const idbData = await this.readExistingLegacyIndexedDb();
      detectedActiveId = idbData.activeAgendaId ?? lsData.activeAgendaId;

      // D'abord localStorage, puis IndexedDB par-dessus (IndexedDB conserve 100 % des médias intacts)
      for (const raw of lsData.agendas) {
        const norm = this.normalizeRawRecord(raw);
        if (norm) byId.set(norm.agendaId, norm);
      }
      for (const raw of idbData.agendas) {
        const norm = this.normalizeRawRecord(raw);
        if (norm) byId.set(norm.agendaId, norm);
      }
    }

    const agendas = Array.from(byId.values());
    if (agendas.length === 0) {
      return null;
    }

    const preferredActive =
      detectedActiveId && byId.has(normalizeAgendaIdForFile(detectedActiveId))
        ? normalizeAgendaIdForFile(detectedActiveId)
        : agendas[0].agendaId;

    const totalElements = agendas.reduce((acc, ag) => acc + ag.elementCount, 0);

    return {
      needed: true,
      sourceVersion: '1.6.3.2',
      activeAgendaId: preferredActive,
      totalAgendas: agendas.length,
      totalElements,
      agendas,
      promptMessage: `Anciennes données locales (versions ≤ v1.6.3.2) détectées (${agendas.length} agenda(s), ${totalElements} élément(s) actif(s)). Voulez-vous les convertir vers le système autonome de fichiers JSON de Mes Agendas Autonomes (v${APP_VERSION}) ?`,
    };
  }

  /**
   * Convertit effectivement les anciens agendas détectés vers `agenda_[id].json` + `index_agendas.json`
   * via le `StorageEngine` actif.
   */
  async convertLegacyAgendasToJson(
    proposal?: LegacyMigrationProposal,
    selectedAgendaIds?: readonly string[]
  ): Promise<LegacyMigrationExecutionResult> {
    const resolvedProposal =
      proposal ?? (await this.detectPendingMigration({ ignoreDismissedFlag: true }));

    if (!resolvedProposal || resolvedProposal.agendas.length === 0) {
      throw new Error('Aucun ancien agenda à migrer.');
    }

    const filterSet =
      selectedAgendaIds && selectedAgendaIds.length > 0
        ? new Set(selectedAgendaIds.map((id) => normalizeAgendaIdForFile(id)))
        : null;

    const toConvert = filterSet
      ? resolvedProposal.agendas.filter((ag) => filterSet.has(ag.agendaId))
      : resolvedProposal.agendas;

    if (toConvert.length === 0) {
      throw new Error('Aucun agenda sélectionné pour la conversion JSON.');
    }

    const indexEntries: AgendaIndexEntry[] = [];
    const writtenFiles: string[] = [];

    for (const ag of toConvert) {
      const saved = await this.storage.saveAgenda({
        agendaId: ag.agendaId,
        nom: ag.nom,
        parametres: ag.parametres,
        personnes: ag.personnes,
        elements: ag.elements,
        refTables: ag.refTables,
      });
      const file = buildAgendaJsonFilename(saved.agendaId);
      writtenFiles.push(file);
      indexEntries.push({
        agendaId: saved.agendaId,
        nom: saved.nom,
        file,
        revision: saved.revision,
        lastModified: saved.lastModified,
        elementCount: countActiveElementsForAgenda(saved.elements),
      });
    }

    const activeAgendaId = indexEntries.some((e) => e.agendaId === resolvedProposal.activeAgendaId)
      ? resolvedProposal.activeAgendaId
      : indexEntries[0].agendaId;

    const indexDocument = await this.storage.saveAgendasIndex({
      activeAgendaId,
      agendas: indexEntries,
    });

    const ls = getSafeStorage();
    try {
      ls?.setItem(MIGRATION_STATE_STORAGE_KEY, 'completed');
    } catch {
      // ignore
    }

    return {
      convertedCount: indexEntries.length,
      activeAgendaId,
      indexDocument,
      agendaFiles: writtenFiles,
    };
  }

  /** Permet à l'utilisateur d'ignorer la proposition de migration au démarrage. */
  dismissMigrationPrompt(): void {
    const ls = getSafeStorage();
    try {
      ls?.setItem(MIGRATION_STATE_STORAGE_KEY, 'dismissed');
    } catch {
      // ignore
    }
  }
}

export async function importManualJsonFilesToStorage(
  engine: StorageEngine,
  files: FileList | File[],
  fallbackActiveAgendaId = 'travail'
): Promise<{ importedFiles: string[] }> {
  const list = Array.from(files || []);
  if (list.length === 0) return { importedFiles: [] };

  const importedFiles: string[] = [];
  for (const file of list) {
    if (typeof file.size === 'number' && file.size > 32 * 1024 * 1024) {
      throw new Error(`Le fichier « ${file.name} » dépasse la taille maximale autorisée (32 Mo).`);
    }
    const text = (await readSafCompatibleText(file)).replace(/^\uFEFF/, '').replace(/\u0000+/g, '').trim();
    if (!text) {
      throw new Error(`Le fichier « ${file.name} » est vide (0 octet).`);
    }
    let rawJson: unknown;
    try {
      rawJson = JSON.parse(text);
    } catch {
      throw new Error(`Le fichier « ${file.name} » n'est pas un JSON valide.`);
    }
    if (rawJson === null || typeof rawJson !== 'object') {
      throw new Error(`Le fichier « ${file.name} » ne contient pas un objet JSON valide.`);
    }
    const parsedObj = Array.isArray(rawJson)
      ? file.name === AGENDA_INDEX_FILENAME
        ? { agendas: rawJson }
        : { elements: rawJson }
      : (rawJson as Record<string, unknown>);
    const parsed = normalizeElementSchema(parsedObj);
    const agendaFileMatch = /^agenda_([a-zA-Z0-9_-]+)\.json$/i.exec(file.name);
    if (file.name === AGENDA_INDEX_FILENAME || (!agendaFileMatch && Array.isArray(parsed.agendas))) {
      await engine.saveAgendasIndex({
        activeAgendaId: String(parsed.activeAgendaId || fallbackActiveAgendaId),
        agendas: Array.isArray(parsed.agendas) ? (parsed.agendas as AgendaIndexEntry[]) : [],
      });
      importedFiles.push(AGENDA_INDEX_FILENAME);
    } else if (agendaFileMatch || typeof parsed.agendaId === 'string' || Array.isArray(parsed.elements)) {
      const rawAgendaId =
        typeof parsed.agendaId === 'string' && parsed.agendaId.trim()
          ? parsed.agendaId.trim()
          : agendaFileMatch?.[1] || file.name.replace(/\.json$/i, '') || fallbackActiveAgendaId;
      const cleanId = sanitizeAgendaId(rawAgendaId);
      const rawParams = (parsed.parametres && typeof parsed.parametres === 'object' ? { ...parsed.parametres } : {}) as Partial<Parametres>;
      const cleanNom = String(parsed.nom || rawParams.liste_nom || cleanId).trim() || cleanId;
      const sanitized = sanitizeAgendaRelationalIntegrity({
        parametres: rawParams as Parametres,
        personnes: ensureValidPersonnesList(Array.isArray(parsed.personnes) ? (parsed.personnes as Personne[]) : undefined),
        elements: (Array.isArray(parsed.elements) ? (parsed.elements as AgendaElement[]) : []).filter((t) => t && !t.isVirtualRecurrence),
        refTables: parsed.refTables as AgendaReferenceTables | undefined,
      });
      const hasExplicitMods = Boolean(
        Array.isArray(rawParams.enabled_modules) ||
          (typeof rawParams.enabled_modules === 'string' && String(rawParams.enabled_modules).trim().startsWith('['))
      );
      const mergedParams: Parametres = {
        ...rawParams,
        ...(hasExplicitMods ? { enabled_modules: normalizeEnabledModuleIds(rawParams.enabled_modules) } : {}),
        liste_nom: cleanNom,
        liste_fichier: rawParams.liste_fichier || `${cleanNom}.zip`,
      } as Parametres;
      const finalManual = hasExplicitMods
        ? sanitizeInactiveModulesInData(sanitized.refTables, sanitized.elements, mergedParams)
        : { refTables: sanitized.refTables, elements: sanitized.elements, parametres: mergedParams };
      await engine.saveAgenda({
        agendaId: cleanId,
        nom: cleanNom,
        parametres: finalManual.parametres,
        personnes: sanitized.personnes,
        elements: finalManual.elements,
        refTables: finalManual.refTables,
        ...(Array.isArray(parsed.deletedPersonIds) && parsed.deletedPersonIds.length > 0
          ? { deletedPersonIds: parsed.deletedPersonIds.map((n: unknown) => Math.trunc(Number(n))).filter((n: number) => Number.isFinite(n) && n >= 1) }
          : {}),
        ...(Array.isArray(parsed.deletedElementIds) && parsed.deletedElementIds.length > 0
          ? { deletedElementIds: parsed.deletedElementIds.map((n: unknown) => Math.trunc(Number(n))).filter((n: number) => Number.isFinite(n) && n >= 1) }
          : {}),
      });
      const fn = buildAgendaJsonFilename(cleanId);
      importedFiles.push(fn);
    } else {
      throw new Error(
        `Structure JSON non reconnue dans « ${file.name} » (champs attendus : agendas, agendaId ou elements).`
      );
    }
  }

  if (importedFiles.length > 0) {
    const currentIdx = await engine.loadAgendasIndex();
    const existingEntries = currentIdx?.agendas ? [...currentIdx.agendas] : [];
    for (const fn of importedFiles) {
      if (fn === AGENDA_INDEX_FILENAME) continue;
      const m = /^agenda_([a-zA-Z0-9_-]+)\.json$/.exec(fn);
      if (!m) continue;
      const aid = m[1];
      const doc = await engine.loadAgenda(aid);
      if (!doc) continue;
      const nextEntry: AgendaIndexEntry = {
        agendaId: doc.agendaId,
        nom: doc.nom,
        file: fn,
        revision: doc.revision || 1,
        lastModified: doc.lastModified || new Date().toISOString(),
        elementCount: countActiveElementsForAgenda(doc.elements),
      };
      const existingIdx = existingEntries.findIndex((e) => e.agendaId === aid);
      if (existingIdx >= 0) {
        existingEntries[existingIdx] = nextEntry;
      } else {
        existingEntries.push(nextEntry);
      }
    }
    if (existingEntries.length > 0) {
      await engine.saveAgendasIndex({
        activeAgendaId: currentIdx?.activeAgendaId || existingEntries[0].agendaId,
        agendas: existingEntries,
      });
    }
  }

  return { importedFiles };
}

