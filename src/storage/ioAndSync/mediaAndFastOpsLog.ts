/**
 * @file src/storage/ioAndSync/mediaAndFastOpsLog.ts
 * @description Pôle 3 (Lecture, Écriture Atomique & Synchronisation) — Étape 4 :
 * 1. Proposition 7 : Externalisation dédupliquée des médias binaires dans `medias/[sha256].[ext]`,
 *    migration automatique à l'ouverture des agendas existants (en ignorant tout média déjà présent
 *    dans `medias/`), cache binaire local ultra-rapide (RAM + IndexedDB) et réhydratation transparente.
 * 2. Proposition 9 : Journal d'opérations rapides léger (`agenda_[id].ops.json`) pour les grands agendas,
 *    rejeu déterministe à la lecture et consolidation automatique vers `agenda_[id].json`.
 */

import {
  inferMediaKind,
  type AgendaElement,
  type MediaAttachment,
  type Personne,
} from '../../logic.ts';
import {
  base64ToBytes,
  bytesToBase64,
  type StandaloneIdbStore,
} from '../connection/idbAndConnectionHelpers.ts';
import {
  MEDIAS_SUBDIR_NAME,
  STORAGE_SCHEMA_VERSION,
  type AgendaFileDocument,
  type StorageAdapter,
} from '../connection/storageTypesAndSession.ts';
import {
  assertValidMediaFilename,
  assertValidOpsFilename,
  attachPayloadSha256,
  sha256Hex,
  verifyPayloadSha256IfPresent,
} from './jsonIntegrityAndFilenames.ts';

// ============================================================================
// PARTIE A — EXTERNALISATION DÉDUPLIQUÉE DES MÉDIAS (`medias/[sha256].[ext]`)
// ============================================================================

const INLINE_MEDIA_DATA_URL_RE =
  /^data:((?:image\/(?:png|jpeg|jpg|webp|gif|bmp|avif))|(?:video\/(?:mp4|webm|ogg|quicktime|x-m4v))|(?:audio\/(?:mpeg|mp3|wav|x-wav|ogg|webm|mp4|x-m4a|aac)));base64,([A-Za-z0-9+/=\s]+)$/i;

const EXTERNAL_MEDIA_REF_CAPTURE_RE =
  /^medias\/([0-9a-f]{64}\.(?:png|jpe?g|webp|gif|bmp|avif|mp4|webm|ogg|mov|m4v|mp3|wav|m4a|aac))$/i;

const MIME_TO_EXT: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/ogg': 'ogg',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
};

const EXT_TO_CANONICAL_MIME: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogg: 'video/ogg',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
};

const ALREADY_COMPRESSED_MEDIA_EXTS = new Set<string>([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'avif',
  'mp4',
  'webm',
  'ogg',
  'mov',
  'm4v',
  'mp3',
  'm4a',
  'aac',
]);

export interface ExtractedMediaBlob {
  filename: string;
  refPath: string;
  sha256: string;
  mimeType: string;
  bytes: Uint8Array;
  dataUrl: string;
}

export function extToSafeMediaMimeType(filename: string, preferredMime?: string): string {
  if (preferredMime) {
    const cleanMime = preferredMime.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(MIME_TO_EXT, cleanMime)) {
      return cleanMime;
    }
  }
  const dotIdx = filename.lastIndexOf('.');
  const ext = dotIdx >= 0 ? filename.slice(dotIdx + 1).toLowerCase() : '';
  return EXT_TO_CANONICAL_MIME[ext] ?? 'image/png';
}

export function isAlreadyCompressedMediaExt(filenameOrPath: string): boolean {
  const dotIdx = filenameOrPath.lastIndexOf('.');
  if (dotIdx < 0) return false;
  const ext = filenameOrPath.slice(dotIdx + 1).toLowerCase();
  return ALREADY_COMPRESSED_MEDIA_EXTS.has(ext);
}

export function extractMediaFilenameFromRef(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const match = EXTERNAL_MEDIA_REF_CAPTURE_RE.exec(rawUrl.trim());
  if (!match) return null;
  return assertValidMediaFilename(match[1]);
}

export function parseInlineMediaDataUrl(rawUrl: unknown): ExtractedMediaBlob | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const match = INLINE_MEDIA_DATA_URL_RE.exec(trimmed);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const ext = MIME_TO_EXT[rawMime];
  if (!ext) return null;
  const cleanB64 = match[2].replace(/[\r\n\s]+/g, '');
  if (!cleanB64 || cleanB64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanB64)) {
    return null;
  }
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(cleanB64);
  } catch {
    return null;
  }
  if (bytes.byteLength === 0 || bytesToBase64(bytes) !== cleanB64) {
    return null;
  }
  const sha256 = sha256Hex(bytes);
  const filename = assertValidMediaFilename(`${sha256}.${ext}`);
  const refPath = `${MEDIAS_SUBDIR_NAME}/${filename}`;
  return {
    filename,
    refPath,
    sha256,
    mimeType: rawMime,
    bytes,
    dataUrl: `data:${rawMime};base64,${cleanB64}`,
  };
}

export function adapterSupportsExternalMedias(adapter: StorageAdapter): boolean {
  return (
    typeof adapter.hasMediaFile === 'function' &&
    typeof adapter.writeMediaFile === 'function' &&
    typeof adapter.readMediaFile === 'function'
  );
}

export function hasInlineBase64MediasInAgenda(doc: unknown): boolean {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return false;
  const rec = doc as Partial<AgendaFileDocument>;
  const checkCollection = (items?: Array<{ photo?: string; medias?: MediaAttachment[] }>): boolean => {
    if (!Array.isArray(items)) return false;
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.photo === 'string' && item.photo.trim().startsWith('data:')) {
        if (parseInlineMediaDataUrl(item.photo) !== null) return true;
      }
      if (Array.isArray(item.medias)) {
        for (const m of item.medias) {
          if (m && typeof m.dataUrl === 'string' && m.dataUrl.trim().startsWith('data:')) {
            if (parseInlineMediaDataUrl(m.dataUrl) !== null) return true;
          }
        }
      }
    }
    return false;
  };
  return checkCollection(rec.elements) || checkCollection(rec.personnes);
}

export function collectExternalMediaFilenamesFromAgenda(doc: unknown): string[] {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return [];
  const rec = doc as Partial<AgendaFileDocument>;
  const found = new Set<string>();
  const scanCollection = (items?: Array<{ photo?: string; medias?: MediaAttachment[] }>): void => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const photoFile = extractMediaFilenameFromRef(item.photo);
      if (photoFile) found.add(photoFile);
      if (Array.isArray(item.medias)) {
        for (const m of item.medias) {
          if (!m || typeof m !== 'object') continue;
          const mFile = extractMediaFilenameFromRef(m.dataUrl) || extractMediaFilenameFromRef(m.mediaFile);
          if (mFile) found.add(mFile);
        }
      }
    }
  };
  scanCollection(rec.elements);
  scanCollection(rec.personnes);
  return Array.from(found).sort();
}

export function externalizeAgendaDocMedias<T>(doc: T): {
  externalizedDoc: T;
  extractedBlobs: Map<string, ExtractedMediaBlob>;
  inlineCountReplaced: number;
} {
  const extractedBlobs = new Map<string, ExtractedMediaBlob>();
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { externalizedDoc: doc, extractedBlobs, inlineCountReplaced: 0 };
  }
  const rec = doc as Record<string, unknown>;
  if (!Array.isArray(rec.elements) && !Array.isArray(rec.personnes)) {
    return { externalizedDoc: doc, extractedBlobs, inlineCountReplaced: 0 };
  }

  let inlineCountReplaced = 0;

  const transformMediaItem = (m: MediaAttachment): MediaAttachment => {
    if (!m || typeof m !== 'object') return m;
    const parsed = parseInlineMediaDataUrl(m.dataUrl);
    if (!parsed) {
      const existingRef = extractMediaFilenameFromRef(m.dataUrl);
      if (existingRef) {
        const refPath = `${MEDIAS_SUBDIR_NAME}/${existingRef}`;
        return {
          ...m,
          dataUrl: refPath,
          mediaFile: refPath,
          sha256: existingRef.slice(0, 64),
          mimeType: m.mimeType || extToSafeMediaMimeType(existingRef),
        };
      }
      return m;
    }
    inlineCountReplaced++;
    if (!extractedBlobs.has(parsed.filename)) {
      extractedBlobs.set(parsed.filename, parsed);
    }
    return {
      ...m,
      kind: inferMediaKind(parsed.mimeType, parsed.refPath, m.kind),
      dataUrl: parsed.refPath,
      mimeType: m.mimeType || parsed.mimeType,
      sha256: parsed.sha256,
      mediaFile: parsed.refPath,
    };
  };

  const transformOwner = <TOwner extends { photo?: string; medias?: MediaAttachment[] }>(
    owner: TOwner
  ): TOwner => {
    if (!owner || typeof owner !== 'object') return owner;
    let mutated = false;
    let nextPhoto = owner.photo;
    let nextMedias = owner.medias;

    if (typeof owner.photo === 'string' && owner.photo.trim()) {
      const parsedPhoto = parseInlineMediaDataUrl(owner.photo);
      if (parsedPhoto) {
        inlineCountReplaced++;
        if (!extractedBlobs.has(parsedPhoto.filename)) {
          extractedBlobs.set(parsedPhoto.filename, parsedPhoto);
        }
        nextPhoto = parsedPhoto.refPath;
        mutated = true;
      }
    }

    if (Array.isArray(owner.medias) && owner.medias.length > 0) {
      const mapped = owner.medias.map((m) => transformMediaItem(m));
      const mediasChanged = mapped.some((nm, i) => nm !== owner.medias![i]);
      if (mediasChanged) {
        nextMedias = mapped;
        mutated = true;
      }
    }

    if (!mutated) return owner;
    return {
      ...owner,
      ...(nextPhoto !== undefined ? { photo: nextPhoto } : {}),
      ...(nextMedias !== undefined ? { medias: nextMedias } : {}),
    };
  };

  let nextElements = rec.elements as AgendaElement[] | undefined;
  if (Array.isArray(nextElements)) {
    let anyElChanged = false;
    const mappedEls = nextElements.map((el) => {
      const out = transformOwner(el);
      if (out !== el) anyElChanged = true;
      return out;
    });
    if (anyElChanged) {
      nextElements = mappedEls;
    }
  }

  let nextPersonnes = rec.personnes as Personne[] | undefined;
  if (Array.isArray(nextPersonnes)) {
    let anyPersChanged = false;
    const mappedPers = nextPersonnes.map((p) => {
      const out = transformOwner(p);
      if (out !== p) anyPersChanged = true;
      return out;
    });
    if (anyPersChanged) {
      nextPersonnes = mappedPers;
    }
  }

  if (
    nextElements === (rec.elements as AgendaElement[] | undefined) &&
    nextPersonnes === (rec.personnes as Personne[] | undefined)
  ) {
    return { externalizedDoc: doc, extractedBlobs, inlineCountReplaced: 0 };
  }

  const externalizedDoc = {
    ...rec,
    ...(nextElements !== undefined ? { elements: nextElements } : {}),
    ...(nextPersonnes !== undefined ? { personnes: nextPersonnes } : {}),
  } as unknown as T;

  return { externalizedDoc, extractedBlobs, inlineCountReplaced };
}

/**
 * Met en cache local (RAM + IndexedDB) tous les médias extraits et les écrit dans le sous-dossier `medias/`
 * de l'adaptateur actif, en ignorant strictement tout fichier déjà présent dans `medias/` (`hasMediaFile`).
 */
export async function persistExtractedMediasToAdapter(
  extractedBlobs: Map<string, ExtractedMediaBlob>,
  idb: StandaloneIdbStore,
  adapter: StorageAdapter | null
): Promise<{
  externalizedSupported: boolean;
  writtenFiles: string[];
  skippedExistingFiles: string[];
}> {
  if (extractedBlobs.size === 0) {
    return {
      externalizedSupported: adapter ? adapterSupportsExternalMedias(adapter) : false,
      writtenFiles: [],
      skippedExistingFiles: [],
    };
  }

  // 1. Mise en cache binaire locale immédiate (0 ms RAM + persistance IndexedDB)
  await Promise.all(
    Array.from(extractedBlobs.values()).map((blob) =>
      idb.putMediaBlob({
        filename: blob.filename,
        mimeType: blob.mimeType,
        bytes: blob.bytes,
        dataUrl: blob.dataUrl,
      })
    )
  );

  if (!adapter || !adapterSupportsExternalMedias(adapter)) {
    return {
      externalizedSupported: false,
      writtenFiles: [],
      skippedExistingFiles: [],
    };
  }

  const writtenFiles: string[] = [];
  const skippedExistingFiles: string[] = [];

  for (const blob of extractedBlobs.values()) {
    const alreadyExists = await adapter.hasMediaFile!(blob.filename);
    if (alreadyExists) {
      skippedExistingFiles.push(blob.filename);
      continue;
    }
    const writeRes = await adapter.writeMediaFile!(blob.filename, blob.bytes, blob.mimeType);
    if (writeRes.skippedExisting) {
      skippedExistingFiles.push(blob.filename);
    } else {
      writtenFiles.push(blob.filename);
    }
  }

  return {
    externalizedSupported: true,
    writtenFiles,
    skippedExistingFiles,
  };
}

/**
 * Lors de la purge d'une file d'attente hors-ligne (`pendingSyncQueue`), s'assure que tous les médias
 * référencés sous `medias/[sha256].[ext]` dans le document sont bien présents dans le sous-dossier `medias/`
 * de l'adaptateur cible (sans réécrire ceux qui s'y trouvent déjà).
 */
export async function ensureReferencedMediasSyncedToAdapter(
  doc: unknown,
  idb: StandaloneIdbStore,
  adapter: StorageAdapter
): Promise<void> {
  if (!adapterSupportsExternalMedias(adapter)) return;
  const referenced = collectExternalMediaFilenamesFromAgenda(doc);
  if (referenced.length === 0) return;

  for (const filename of referenced) {
    const exists = await adapter.hasMediaFile!(filename);
    if (exists) continue;
    const cached = await idb.getMediaBlob(filename);
    if (cached && cached.bytes.byteLength > 0) {
      await adapter.writeMediaFile!(filename, cached.bytes, cached.mimeType);
    }
  }
}

/**
 * Réhydrate de façon transparente toutes les références `"medias/[sha256].[ext]"` d'un document d'agenda
 * en URLs `data:<mime>;base64,...` à partir du cache binaire local (0 ms en mémoire vive / IndexedDB),
 * avec lecture de secours depuis le sous-dossier `medias/` de l'adaptateur et vérification d'intégrité SHA-256.
 */
export async function hydrateAgendaDocMedias<T>(
  doc: T,
  idb: StandaloneIdbStore,
  adapter: StorageAdapter | null
): Promise<T> {
  const referencedFiles = collectExternalMediaFilenamesFromAgenda(doc);
  if (referencedFiles.length === 0) {
    return doc;
  }

  const resolvedDataUrls = new Map<string, { dataUrl: string; mimeType: string; sha256: string }>();

  await Promise.all(
    referencedFiles.map(async (filename) => {
      const expectedSha = filename.slice(0, 64).toLowerCase();
      const cachedSync = idb.getCachedMediaBlobSync(filename);
      if (cachedSync) {
        resolvedDataUrls.set(filename, {
          dataUrl: cachedSync.dataUrl,
          mimeType: cachedSync.mimeType,
          sha256: expectedSha,
        });
        return;
      }

      const cachedIdb = await idb.getMediaBlob(filename);
      if (cachedIdb && cachedIdb.bytes.byteLength > 0) {
        resolvedDataUrls.set(filename, {
          dataUrl: cachedIdb.dataUrl,
          mimeType: cachedIdb.mimeType,
          sha256: expectedSha,
        });
        return;
      }

      if (adapter && typeof adapter.readMediaFile === 'function') {
        try {
          const bytes = await adapter.readMediaFile(filename);
          if (bytes && bytes.byteLength > 0) {
            const actualSha = sha256Hex(bytes);
            if (actualSha !== expectedSha) {
              return;
            }
            const mimeType = extToSafeMediaMimeType(filename);
            const stored = await idb.putMediaBlob({
              filename,
              mimeType,
              bytes,
            });
            resolvedDataUrls.set(filename, {
              dataUrl: stored.dataUrl,
              mimeType: stored.mimeType,
              sha256: expectedSha,
            });
          }
        } catch {
          // Média distant temporairement hors-ligne : conserve la référence sûre `medias/...`
        }
      }
    })
  );

  if (resolvedDataUrls.size === 0) {
    return doc;
  }

  const rec = doc as unknown as Record<string, unknown>;

  const hydrateUrlWithMime = (
    rawUrl: string | undefined,
    preferredMime?: string
  ): { dataUrl: string; sha256: string; mediaFile: string } | null => {
    const filename = extractMediaFilenameFromRef(rawUrl);
    if (!filename) return null;
    const hit = resolvedDataUrls.get(filename);
    if (!hit) return null;
    let finalDataUrl = hit.dataUrl;
    if (preferredMime) {
      const safePreferred = extToSafeMediaMimeType(filename, preferredMime);
      if (safePreferred !== hit.mimeType) {
        const commaIdx = hit.dataUrl.indexOf(';base64,');
        if (commaIdx > 0) {
          finalDataUrl = `data:${safePreferred}${hit.dataUrl.slice(commaIdx)}`;
        }
      }
    }
    return {
      dataUrl: finalDataUrl,
      sha256: hit.sha256,
      mediaFile: `${MEDIAS_SUBDIR_NAME}/${filename}`,
    };
  };

  const hydrateOwner = <TOwner extends { photo?: string; medias?: MediaAttachment[] }>(
    owner: TOwner
  ): TOwner => {
    if (!owner || typeof owner !== 'object') return owner;
    let changed = false;
    let nextPhoto = owner.photo;
    let nextMedias = owner.medias;

    if (Array.isArray(owner.medias) && owner.medias.length > 0) {
      const mapped = owner.medias.map((m) => {
        if (!m || typeof m !== 'object') return m;
        const hyd = hydrateUrlWithMime(m.dataUrl || m.mediaFile, m.mimeType);
        if (!hyd) return m;
        changed = true;
        return {
          ...m,
          kind: inferMediaKind(m.mimeType, hyd.dataUrl, m.kind),
          dataUrl: hyd.dataUrl,
          sha256: hyd.sha256,
          mediaFile: hyd.mediaFile,
        };
      });
      if (changed) {
        nextMedias = mapped;
      }
    }

    if (typeof owner.photo === 'string' && owner.photo.trim()) {
      const matchingMediaMime = nextMedias?.find(
        (m) => m.mediaFile === owner.photo!.trim().toLowerCase()
      )?.mimeType;
      const hydPhoto = hydrateUrlWithMime(owner.photo, matchingMediaMime);
      if (hydPhoto) {
        nextPhoto = hydPhoto.dataUrl;
        changed = true;
      }
    }

    if (!changed) return owner;
    return {
      ...owner,
      ...(nextPhoto !== undefined ? { photo: nextPhoto } : {}),
      ...(nextMedias !== undefined ? { medias: nextMedias } : {}),
    };
  };

  const nextElements = Array.isArray(rec.elements)
    ? (rec.elements as AgendaElement[]).map((el) => hydrateOwner(el))
    : rec.elements;
  const nextPersonnes = Array.isArray(rec.personnes)
    ? (rec.personnes as Personne[]).map((p) => hydrateOwner(p))
    : rec.personnes;

  return {
    ...rec,
    ...(nextElements !== undefined ? { elements: nextElements } : {}),
    ...(nextPersonnes !== undefined ? { personnes: nextPersonnes } : {}),
  } as unknown as T;
}

/**
 * Reconstruit une version allégée (`externalizedDoc`) d'un agenda tout en résolvant les octets binaires
 * de chaque média référencé (`medias/[sha256].[ext]`) pour l'assemblage d'une archive `.zip`.
 */
export async function prepareAgendaAndMediaEntriesForZip(
  doc: AgendaFileDocument,
  resolveMediaBytes: (filename: string) => Promise<Uint8Array | null>
): Promise<{
  externalizedDoc: AgendaFileDocument;
  mediaFiles: Map<string, Uint8Array>;
}> {
  const { externalizedDoc, extractedBlobs } = externalizeAgendaDocMedias(structuredClone(doc));
  const stampedExternalized = attachPayloadSha256(externalizedDoc);
  const mediaFiles = new Map<string, Uint8Array>();

  for (const [fname, blob] of extractedBlobs.entries()) {
    mediaFiles.set(fname, blob.bytes);
  }

  const allRefs = collectExternalMediaFilenamesFromAgenda(stampedExternalized);
  for (const fname of allRefs) {
    if (mediaFiles.has(fname)) continue;
    const bytes = await resolveMediaBytes(fname);
    if (bytes && bytes.byteLength > 0) {
      mediaFiles.set(fname, bytes);
    }
  }

  return {
    externalizedDoc: stampedExternalized,
    mediaFiles,
  };
}

// ============================================================================
// PARTIE B — JOURNAL D'OPÉRATIONS RAPIDES (`agenda_[id].ops.json`) — PROP. 9
// ============================================================================

export const DEFAULT_FAST_OPS_MIN_ELEMENTS = 40;
export const FAST_OPS_MAX_CHANGED_ELEMENTS_PER_OP = 5;
export const FAST_OPS_MAX_ENTRIES_BEFORE_COMPACT = 20;
export const FAST_OPS_IDLE_COMPACT_DELAY_MS = 2500;

export interface AgendaFastOpsEntry {
  baseRevision: number;
  targetRevision: number;
  lastModified: string;
  lastUpdatedBy: string;
  deviceId?: string;
  upsertedElements?: AgendaElement[];
  removedElementIds?: number[];
  deletedElementIds?: number[];
  intraDayOrderMap?: Record<string, number> | null;
}

export interface AgendaFastOpsDocument {
  schemaVersion: string;
  agendaId: string;
  baseFile: string;
  baseRevision: number;
  headRevision: number;
  revision: number;
  lastModified: string;
  lastUpdatedBy: string;
  ops: AgendaFastOpsEntry[];
  payloadSha256?: string;
  payloadSha256For?: string;
}

function stripIntraDayOrderMap(params: unknown): string {
  if (!params || typeof params !== 'object') return '{}';
  const copy = { ...(params as Record<string, unknown>) };
  delete copy.intra_day_order_map;
  return JSON.stringify(copy);
}

/**
 * Calcule une entrée différentielle légère (`AgendaFastOpsEntry`) entre deux versions consécutives
 * d'un agenda volumineux. Retourne `null` dès qu'une modification structurelle touche les tables de
 * référence, l'annuaire des personnes, les paramètres hors ordre intra-journalier ou plus de `maxChangedElements` éléments.
 */
export function computeFastAgendaDeltaOp(
  prevDoc: AgendaFileDocument,
  nextDoc: AgendaFileDocument,
  maxChangedElements: number = FAST_OPS_MAX_CHANGED_ELEMENTS_PER_OP
): AgendaFastOpsEntry | null {
  if (!prevDoc || !nextDoc) return null;
  if (prevDoc.agendaId !== nextDoc.agendaId) return null;
  if ((prevDoc.nom || '').trim() !== (nextDoc.nom || '').trim()) return null;
  if (nextDoc.revision !== prevDoc.revision + 1) return null;

  if (JSON.stringify(prevDoc.personnes || []) !== JSON.stringify(nextDoc.personnes || [])) {
    return null;
  }
  if (
    JSON.stringify(prevDoc.deletedPersonIds || []) !==
    JSON.stringify(nextDoc.deletedPersonIds || [])
  ) {
    return null;
  }
  if (JSON.stringify(prevDoc.refTables || null) !== JSON.stringify(nextDoc.refTables || null)) {
    return null;
  }
  if (stripIntraDayOrderMap(prevDoc.parametres) !== stripIntraDayOrderMap(nextDoc.parametres)) {
    return null;
  }

  const prevById = new Map<number, { el: AgendaElement; serialized: string }>();
  for (const el of prevDoc.elements || []) {
    if (!el || el.isVirtualRecurrence) continue;
    prevById.set(el.id_element, { el, serialized: JSON.stringify(el) });
  }

  const upsertedElements: AgendaElement[] = [];
  const seenNextIds = new Set<number>();

  for (const el of nextDoc.elements || []) {
    if (!el || el.isVirtualRecurrence) continue;
    seenNextIds.add(el.id_element);
    const prevHit = prevById.get(el.id_element);
    if (!prevHit || prevHit.serialized !== JSON.stringify(el)) {
      upsertedElements.push(structuredClone(el));
      if (upsertedElements.length > maxChangedElements) {
        return null;
      }
    }
  }

  const removedElementIds: number[] = [];
  for (const prevId of prevById.keys()) {
    if (!seenNextIds.has(prevId)) {
      removedElementIds.push(prevId);
    }
  }

  if (upsertedElements.length + removedElementIds.length > maxChangedElements) {
    return null;
  }

  const prevOrderJson = JSON.stringify(prevDoc.parametres?.intra_day_order_map ?? null);
  const nextOrderMap = nextDoc.parametres?.intra_day_order_map ?? null;
  const nextOrderJson = JSON.stringify(nextOrderMap);
  const orderMapChanged = prevOrderJson !== nextOrderJson;

  const prevDelJson = JSON.stringify(prevDoc.deletedElementIds || []);
  const nextDelIds = nextDoc.deletedElementIds || [];
  const delIdsChanged = prevDelJson !== JSON.stringify(nextDelIds);

  if (
    upsertedElements.length === 0 &&
    removedElementIds.length === 0 &&
    !orderMapChanged &&
    !delIdsChanged
  ) {
    return null;
  }

  return {
    baseRevision: prevDoc.revision,
    targetRevision: nextDoc.revision,
    lastModified: nextDoc.lastModified,
    lastUpdatedBy: nextDoc.lastUpdatedBy || '',
    ...(nextDoc.deviceId ? { deviceId: nextDoc.deviceId } : {}),
    ...(upsertedElements.length > 0 ? { upsertedElements } : {}),
    ...(removedElementIds.length > 0 ? { removedElementIds } : {}),
    ...(delIdsChanged ? { deletedElementIds: [...nextDelIds] } : {}),
    ...(orderMapChanged
      ? { intraDayOrderMap: nextOrderMap ? { ...nextOrderMap } : null }
      : {}),
  };
}

export function appendFastOpToDocument(params: {
  existingOpsDoc: AgendaFastOpsDocument | null;
  agendaId: string;
  baseFile: string;
  diskBaseRevision: number;
  opEntry: AgendaFastOpsEntry;
}): AgendaFastOpsDocument {
  const { existingOpsDoc, agendaId, baseFile, diskBaseRevision, opEntry } = params;
  const canChain =
    existingOpsDoc !== null &&
    existingOpsDoc.agendaId === agendaId &&
    existingOpsDoc.baseRevision === diskBaseRevision &&
    existingOpsDoc.headRevision === opEntry.baseRevision;

  const priorOps = canChain ? existingOpsDoc!.ops : [];
  const doc: AgendaFastOpsDocument = attachPayloadSha256({
    schemaVersion: STORAGE_SCHEMA_VERSION,
    agendaId,
    baseFile,
    baseRevision: canChain ? existingOpsDoc!.baseRevision : diskBaseRevision,
    headRevision: opEntry.targetRevision,
    revision: opEntry.targetRevision,
    lastModified: opEntry.lastModified,
    lastUpdatedBy: opEntry.lastUpdatedBy,
    ops: [...priorOps, opEntry],
  });
  return doc;
}

export function validateFastOpsDocument(
  rawOps: unknown,
  expectedOpsFilename: string
): AgendaFastOpsDocument | null {
  const safeOpsFile = assertValidOpsFilename(expectedOpsFilename);
  if (!rawOps || typeof rawOps !== 'object' || Array.isArray(rawOps)) {
    return null;
  }
  try {
    verifyPayloadSha256IfPresent(rawOps, safeOpsFile);
  } catch {
    return null;
  }
  const rec = rawOps as Partial<AgendaFastOpsDocument>;
  if (
    typeof rec.agendaId !== 'string' ||
    typeof rec.baseRevision !== 'number' ||
    typeof rec.headRevision !== 'number' ||
    !Array.isArray(rec.ops) ||
    rec.ops.length === 0
  ) {
    return null;
  }
  return rec as AgendaFastOpsDocument;
}

/**
 * Rejoue de manière déterministe les entrées du journal `agenda_[id].ops.json` au-dessus
 * d'un document de base `agenda_[id].json` lorsque `opsDoc.headRevision > baseDoc.revision`
 * et que la chaîne de révisions couvre sans trou `baseDoc.revision .. opsDoc.headRevision`.
 */
export function applyFastOpsLogToAgendaDoc(
  baseDoc: AgendaFileDocument,
  opsDoc: AgendaFastOpsDocument | null
): { doc: AgendaFileDocument; replayedCount: number } {
  if (!opsDoc || !Array.isArray(opsDoc.ops) || opsDoc.ops.length === 0) {
    return { doc: baseDoc, replayedCount: 0 };
  }
  if (opsDoc.agendaId !== baseDoc.agendaId) {
    return { doc: baseDoc, replayedCount: 0 };
  }
  const currentRev = Number(baseDoc.revision) || 0;
  if (opsDoc.headRevision <= currentRev || opsDoc.baseRevision > currentRev) {
    return { doc: baseDoc, replayedCount: 0 };
  }

  const orderedOps = [...opsDoc.ops].sort((a, b) => a.targetRevision - b.targetRevision);
  const byId = new Map<number, AgendaElement>();
  const elementOrder: number[] = [];
  for (const el of baseDoc.elements || []) {
    if (!el || el.isVirtualRecurrence) continue;
    byId.set(el.id_element, structuredClone(el));
    elementOrder.push(el.id_element);
  }

  let workingRev = currentRev;
  let workingLastModified = baseDoc.lastModified;
  let workingLastUpdatedBy = baseDoc.lastUpdatedBy;
  let workingDeviceId = baseDoc.deviceId;
  let workingDeletedElementIds = baseDoc.deletedElementIds
    ? [...baseDoc.deletedElementIds]
    : undefined;
  let workingParams = structuredClone(baseDoc.parametres);
  let replayedCount = 0;

  for (const op of orderedOps) {
    if (op.targetRevision <= workingRev) continue;
    if (op.baseRevision !== workingRev) {
      // Chaîne de révisions discontinue : ne pas appliquer partiellement
      return { doc: baseDoc, replayedCount: 0 };
    }
    if (Array.isArray(op.removedElementIds)) {
      for (const remId of op.removedElementIds) {
        byId.delete(remId);
      }
    }
    if (Array.isArray(op.upsertedElements)) {
      for (const upEl of op.upsertedElements) {
        if (!upEl || typeof upEl.id_element !== 'number') continue;
        if (!byId.has(upEl.id_element)) {
          elementOrder.push(upEl.id_element);
        }
        byId.set(upEl.id_element, structuredClone(upEl));
      }
    }
    if (op.deletedElementIds !== undefined) {
      workingDeletedElementIds =
        op.deletedElementIds.length > 0 ? [...op.deletedElementIds] : undefined;
    }
    if (op.intraDayOrderMap !== undefined) {
      if (op.intraDayOrderMap === null) {
        delete workingParams.intra_day_order_map;
      } else {
        workingParams = {
          ...workingParams,
          intra_day_order_map: { ...op.intraDayOrderMap },
        };
      }
    }
    workingRev = op.targetRevision;
    workingLastModified = op.lastModified || workingLastModified;
    if (op.lastUpdatedBy) {
      workingLastUpdatedBy = op.lastUpdatedBy;
    }
    if (op.deviceId) {
      workingDeviceId = op.deviceId;
    }
    replayedCount++;
  }

  if (replayedCount === 0) {
    return { doc: baseDoc, replayedCount: 0 };
  }

  const rebuiltElements: AgendaElement[] = [];
  const emittedIds = new Set<number>();
  for (const id of elementOrder) {
    if (emittedIds.has(id)) continue;
    const hit = byId.get(id);
    if (hit) {
      emittedIds.add(id);
      rebuiltElements.push(hit);
    }
  }
  for (const [id, hit] of byId.entries()) {
    if (!emittedIds.has(id)) {
      emittedIds.add(id);
      rebuiltElements.push(hit);
    }
  }

  const rebuiltDoc: AgendaFileDocument = attachPayloadSha256({
    ...structuredClone(baseDoc),
    revision: workingRev,
    lastModified: workingLastModified,
    ...(workingLastUpdatedBy ? { lastUpdatedBy: workingLastUpdatedBy } : {}),
    ...(workingDeviceId ? { deviceId: workingDeviceId } : {}),
    parametres: workingParams,
    elements: rebuiltElements,
    ...(workingDeletedElementIds?.length
      ? { deletedElementIds: workingDeletedElementIds }
      : { deletedElementIds: undefined }),
  });
  if (!workingDeletedElementIds?.length) {
    delete (rebuiltDoc as { deletedElementIds?: number[] }).deletedElementIds;
    return { doc: attachPayloadSha256(rebuiltDoc), replayedCount };
  }

  return { doc: rebuiltDoc, replayedCount };
}
