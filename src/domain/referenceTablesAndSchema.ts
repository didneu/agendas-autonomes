/**
 * @file referenceTablesAndSchema.ts
 * @description 3 tables de référence dynamiques (Priorités, Statuts, Catégories — CRUD sans orphelins, couleurs et dégradés), pièces jointes médias (anti-XSS), annuaire des 5 rôles d’acteurs et normalisation défensive descendante (CSV/Excel/JSON).
 */

import {
  type MediaAttachment,
  type Parametres,
  type RefTableKind,
  type ElementColorCriterion,
  DEFAULT_ELEMENT_COLOR_CRITERION,
  type RefTableItem,
  type AgendaReferenceTables,
  type AgendaElement,
  type Personne,
  normalizeItemUid,
  formatDateISO,
  type ElementTreeNodeKind,
  sanitizeAgendaId,
  type RecurrenceUnit,
  ALL_RECURRENCE_UNITS,
  type IsoWeekdayNumber,
  type WeekOfMonthNumber,
  type MonthNumber,
  type RecurrenceWeekDaysMap,
  DEFAULT_RECURRENCE_UNIT,
  DEFAULT_RECURRENCE_FREQUENCY,
  DEFAULT_RECURRENCE_INTERVAL,
  DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  MIN_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  MAX_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  type RecurrenceExceptionEntry,
  getRecurrenceExceptionParentId,
  getRecurrenceExceptionOriginDate,
  parseIsoDateParts,
} from './datesAndIdentity.ts';
import {
  remapLegacyHeaderItemId,
} from './uiLayoutAndTypography.ts';
import {
  SYSTEM_LOCKED_STATUS_SPECS,
  getSystemLockedStatusSpec,
  isSystemLockedStatusItem,
  normalizeEnabledModuleIds,
  isArchetypeModuleEnabled,
  extractCustomLegacyStatusItems,
} from './modulesAndStates.ts';

export type ExtendedRefTableKind = RefTableKind | 'etats';

export const MAX_MEDIA_ITEMS = 3;

export function inferMediaKind(mimeType?: string, dataUrl?: string, explicitKind?: string): 'image' | 'video' {
  if (explicitKind === 'video') return 'video';
  if (explicitKind === 'image') return 'image';
  const mime = String(mimeType || '').trim().toLowerCase();
  if (mime.startsWith('video/') || mime.startsWith('audio/')) return 'video';
  const src = String(dataUrl || '').trim().toLowerCase();
  if (
    src.startsWith('data:video/') ||
    src.startsWith('data:audio/') ||
    /\.(mp4|webm|mov|m4v|ogg|mp3|wav|m4a|aac)(\?|#|$)/i.test(src)
  ) {
    return 'video';
  }
  return 'image';
}

const MAX_SAFE_MEDIA_URL_LENGTH = 16_000_000;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif|bmp|avif);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_DATA_VIDEO_RE = /^data:video\/(?:mp4|webm|ogg|quicktime|x-m4v);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_DATA_AUDIO_RE = /^data:audio\/(?:mpeg|mp3|wav|x-wav|ogg|webm|mp4|x-m4a|aac);base64,[A-Za-z0-9+/=\s]+$/i;
export const SAFE_EXTERNAL_MEDIA_REF_RE =
  /^medias\/[0-9a-f]{64}\.(?:png|jpe?g|webp|gif|bmp|avif|mp4|webm|ogg|mov|m4v|mp3|wav|m4a|aac)$/i;
const SAFE_BLOB_OR_HTTP_MEDIA_RE = /^(?:blob:|https?:\/\/)[^\s"'<>\\`]+$/i;

export function isSafeMediaUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_SAFE_MEDIA_URL_LENGTH) return false;
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(trimmed)) return false;
  if (
    SAFE_DATA_IMAGE_RE.test(trimmed) ||
    SAFE_DATA_VIDEO_RE.test(trimmed) ||
    SAFE_DATA_AUDIO_RE.test(trimmed) ||
    SAFE_EXTERNAL_MEDIA_REF_RE.test(trimmed)
  ) {
    return true;
  }
  if (SAFE_BLOB_OR_HTTP_MEDIA_RE.test(trimmed)) {
    const withoutQuery = trimmed.split(/[?#]/)[0].toLowerCase();
    if (withoutQuery.endsWith('.svg') || withoutQuery.endsWith('.svgz')) return false;
    return true;
  }
  return false;
}

export function normalizeMediaList(
  rawMedias: unknown,
  legacyPhoto?: unknown,
  maxItems: number = MAX_MEDIA_ITEMS
): MediaAttachment[] {
  const limit = Math.max(1, Math.min(MAX_MEDIA_ITEMS, Math.trunc(maxItems || MAX_MEDIA_ITEMS)));
  const result: MediaAttachment[] = [];
  const seenUrls = new Set<string>();

  const pushItem = (item: unknown, idxHint: number) => {
    if (result.length >= limit || !item) return;
    if (typeof item === 'string') {
      const rawTrimmed = item.trim();
      const url = SAFE_EXTERNAL_MEDIA_REF_RE.test(rawTrimmed) ? rawTrimmed.toLowerCase() : rawTrimmed;
      if (!url || !isSafeMediaUrl(url) || seenUrls.has(url)) return;
      seenUrls.add(url);
      const isExtRef = SAFE_EXTERNAL_MEDIA_REF_RE.test(url);
      result.push({
        id: `media_${idxHint}_${result.length + 1}`,
        kind: inferMediaKind(undefined, url),
        dataUrl: url,
        ...(isExtRef
          ? {
              mediaFile: url,
              sha256: url.slice('medias/'.length, 'medias/'.length + 64),
            }
          : {}),
      });
      return;
    }
    if (typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const rawTrimmedUrl = typeof obj.dataUrl === 'string' ? obj.dataUrl.trim() : '';
      const rawMediaFile =
        typeof obj.mediaFile === 'string' && SAFE_EXTERNAL_MEDIA_REF_RE.test(obj.mediaFile.trim())
          ? obj.mediaFile.trim().toLowerCase()
          : '';
      const effectiveRawUrl = rawTrimmedUrl || rawMediaFile;
      const url = SAFE_EXTERNAL_MEDIA_REF_RE.test(effectiveRawUrl)
        ? effectiveRawUrl.toLowerCase()
        : effectiveRawUrl;
      if (!url || !isSafeMediaUrl(url) || seenUrls.has(url)) return;
      seenUrls.add(url);
      const rawMime = typeof obj.mimeType === 'string' ? obj.mimeType.trim() : '';
      const mimeType =
        rawMime && !/svg|html|script/i.test(rawMime) && /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(rawMime)
          ? rawMime
          : undefined;
      const rawName = typeof obj.name === 'string' ? obj.name.replace(/[\x00-\x1f\x7f]/g, '').trim() : '';
      const name = rawName ? rawName.slice(0, 180) : undefined;
      const rawId = typeof obj.id === 'string' ? obj.id.replace(/[^a-zA-Z0-9_.:-]/g, '').trim() : '';
      const id = rawId ? rawId.slice(0, 80) : `media_${idxHint}_${result.length + 1}`;
      const rawSha =
        typeof obj.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(obj.sha256.trim())
          ? obj.sha256.trim().toLowerCase()
          : SAFE_EXTERNAL_MEDIA_REF_RE.test(url)
            ? url.slice('medias/'.length, 'medias/'.length + 64)
            : undefined;
      const mediaFile = rawMediaFile || (SAFE_EXTERNAL_MEDIA_REF_RE.test(url) ? url : undefined);
      result.push({
        id,
        kind: inferMediaKind(mimeType, url, typeof obj.kind === 'string' ? obj.kind : undefined),
        dataUrl: url,
        ...(mimeType ? { mimeType } : {}),
        ...(name ? { name } : {}),
        ...(rawSha ? { sha256: rawSha } : {}),
        ...(mediaFile ? { mediaFile } : {}),
      });
    }
  };

  if (Array.isArray(rawMedias)) {
    rawMedias.forEach((entry, idx) => pushItem(entry, idx));
  }
  if (typeof legacyPhoto === 'string' && legacyPhoto.trim()) {
    pushItem(legacyPhoto.trim(), 99);
  }
  return result;
}

export function getPrimaryPhotoFromMedias(
  medias?: MediaAttachment[] | null,
  fallbackPhoto?: string
): string {
  const normalized = normalizeMediaList(medias, fallbackPhoto);
  const firstImage = normalized.find((m) => m.kind === 'image');
  if (firstImage) return firstImage.dataUrl;
  return '';
}

export const DEFAULT_PRIORITES: readonly RefTableItem[] = [
  { id: 'prio_important', nom: 'Important', couleur: '#16a34a', systemCode: 'important', ordre: 1 },
  { id: 'prio_normale', nom: 'Normale', couleur: '#64748b', systemCode: 'normale', ordre: 2 },
  { id: 'prio_super_critique', nom: 'Super Critique', couleur: '#9333ea', systemCode: 'super_critique', ordre: 3 },
  { id: 'prio_urgent', nom: 'Urgent', couleur: '#2563eb', systemCode: 'urgent', ordre: 4 },
];

export const DEFAULT_STATUTS: readonly RefTableItem[] = [
  { id: 'stat_active', nom: 'Activé', couleur: '#3b82f6', systemCode: 'active', ordre: 1 },
  { id: 'stat_blocage', nom: 'Bloqué', couleur: '#ef4444', systemCode: 'blocage', ordre: 2 },
  { id: 'stat_en_attente', nom: 'En attente', couleur: '#f59e0b', systemCode: 'en_attente', ordre: 3 },
  { id: 'stat_nouveau', nom: 'Nouveau', couleur: '#eab308', systemCode: 'nouveau', ordre: 4 },
  { id: 'stat_reporte', nom: 'Reporté', couleur: '#8b5cf6', systemCode: 'reporte', ordre: 5 },
  { id: 'stat_supprime', nom: 'Supprimé', couleur: '#6b7280', systemCode: 'supprime', ordre: 6 },
  { id: 'stat_termine', nom: 'Terminé', couleur: '#10b981', systemCode: 'termine', ordre: 7 },
];

export const DEFAULT_CATEGORIES: readonly RefTableItem[] = [
  { id: 'cat_administratif', nom: 'Administratif', couleur: '#f59e0b', ordre: 1 },
  { id: 'cat_general', nom: 'Général', couleur: '#64748b', ordre: 2 },
  { id: 'cat_personnel', nom: 'Personnel', couleur: '#10b981', ordre: 3 },
  { id: 'cat_projet', nom: 'Projet', couleur: '#8b5cf6', ordre: 4 },
  { id: 'cat_travail', nom: 'Travail', couleur: '#3b82f6', ordre: 5 },
];

export function compareRefTableItemNamesAlphabetically(aNom: string, bNom: string): number {
  return String(aNom || '').localeCompare(String(bNom || ''), 'fr', {
    sensitivity: 'base',
    numeric: true,
  });
}

export function isRefTableCustomOrdered(items?: readonly Partial<RefTableItem>[] | null): boolean {
  if (!Array.isArray(items) || items.length === 0) return false;
  return items.some((it) => {
    if (!it || typeof it !== 'object') return false;
    const raw = (it as Record<string, unknown>).customOrder;
    if (raw === true || raw === 1) return true;
    if (typeof raw === 'string') {
      const norm = raw.trim().toLowerCase();
      return norm === '1' || norm === 'true' || norm === 'oui' || norm === 'yes';
    }
    return false;
  });
}

export function sortRefTableItemsAlphabetically(items: readonly RefTableItem[]): RefTableItem[] {
  return [...(items || [])]
    .map((it) => {
      const copy: RefTableItem = {
        id: it.id,
        nom: it.nom,
        couleur: it.couleur,
        ...(it.systemCode ? { systemCode: it.systemCode } : {}),
      };
      return copy;
    })
    .sort((a, b) => {
      const cmp = compareRefTableItemNamesAlphabetically(a.nom, b.nom);
      if (cmp !== 0) return cmp;
      return String(a.id || '').localeCompare(String(b.id || ''));
    })
    .map((it, idx) => ({
      ...it,
      ordre: idx + 1,
    }));
}

export function reorderRefTableItems(
  items: readonly RefTableItem[],
  draggedId: string,
  targetId: string,
  position: 'before' | 'after' = 'before'
): RefTableItem[] {
  const list = (items || []).map((it) => ({ ...it }));
  const cleanDragged = String(draggedId || '').trim();
  const cleanTarget = String(targetId || '').trim();
  if (!cleanDragged || !cleanTarget || cleanDragged === cleanTarget) {
    return list;
  }
  const fromIdx = list.findIndex((it) => it.id === cleanDragged);
  const toIdx = list.findIndex((it) => it.id === cleanTarget);
  if (fromIdx === -1 || toIdx === -1) {
    return list;
  }
  const [moved] = list.splice(fromIdx, 1);
  const newTargetIdx = list.findIndex((it) => it.id === cleanTarget);
  const insertAt = position === 'after' ? newTargetIdx + 1 : newTargetIdx;
  list.splice(insertAt, 0, moved);
  return list.map((it, idx) => ({
    id: it.id,
    nom: it.nom,
    couleur: it.couleur,
    ...(it.systemCode ? { systemCode: it.systemCode } : {}),
    ordre: idx + 1,
    customOrder: true,
  }));
}

export function resetRefTableOrderToAlphabetical(items: readonly RefTableItem[]): RefTableItem[] {
  return sortRefTableItemsAlphabetically(items);
}

export function resetAllRefTablesOrderToAlphabetical(
  refTables: AgendaReferenceTables
): AgendaReferenceTables {
  return {
    priorites: sortRefTableItemsAlphabetically(refTables.priorites || []),
    statuts: sortRefTableItemsAlphabetically(refTables.statuts || []),
    categories: sortRefTableItemsAlphabetically(refTables.categories || []),
    ...(refTables.etats !== undefined
      ? { etats: sortRefTableItemsAlphabetically(refTables.etats || []) }
      : {}),
  };
}

export function orderElementCategoryIdsByRefTable(
  categoryIds: readonly string[],
  categoriesTable?: readonly RefTableItem[] | null
): string[] {
  const uniqueIds: string[] = [];
  for (const raw of categoryIds || []) {
    const c = typeof raw === 'string' ? raw.trim() : '';
    if (c && !uniqueIds.includes(c)) {
      uniqueIds.push(c);
    }
  }
  if (uniqueIds.length <= 1 || !Array.isArray(categoriesTable) || categoriesTable.length === 0) {
    return uniqueIds;
  }
  const indexMap = new Map<string, number>();
  categoriesTable.forEach((cat, idx) => {
    if (cat && cat.id) {
      indexMap.set(cat.id, idx);
    }
  });
  return [...uniqueIds].sort((a, b) => {
    const posA = indexMap.has(a) ? (indexMap.get(a) as number) : Number.MAX_SAFE_INTEGER;
    const posB = indexMap.has(b) ? (indexMap.get(b) as number) : Number.MAX_SAFE_INTEGER;
    if (posA !== posB) return posA - posB;
    return compareRefTableItemNamesAlphabetically(a, b);
  });
}

export function normalizeHexColor(raw: unknown, fallback: string = '#64748b'): string {
  const str = String(raw ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(str)) return str.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(str)) {
    const r = str[1];
    const g = str[2];
    const b = str[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function sanitizeRefItemId(prefix: string, label: string, existingIds?: Set<string>): string {
  const cleanPrefix =
    String(prefix || 'ref')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_\-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 16) || 'ref';
  const maxSlugLen = Math.max(8, 52 - cleanPrefix.length - 1);
  const slug = String(label || 'item')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxSlugLen);
  const base = `${cleanPrefix}_${slug || 'item'}`.slice(0, 54);
  if (!existingIds) return base;
  let candidate = base;
  let n = 2;
  while (existingIds.has(candidate)) {
    const suffix = `_${n++}`;
    const maxBaseLen = Math.max(4, 64 - suffix.length);
    candidate = `${base.slice(0, maxBaseLen)}${suffix}`;
  }
  existingIds.add(candidate);
  return candidate;
}

export function createDefaultReferenceTables(): AgendaReferenceTables {
  return {
    priorites: DEFAULT_PRIORITES.map((it) => ({ ...it })),
    statuts: DEFAULT_STATUTS.map((it) => ({ ...it })),
    categories: DEFAULT_CATEGORIES.map((it) => ({ ...it })),
  };
}

export function normalizeEtatRefTableItems(rawItems: unknown): RefTableItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return [];
  }
  const hasExplicitCustomOrder = isRefTableCustomOrdered(rawItems as Partial<RefTableItem>[]);
  const usedIds = new Set<string>();
  const normalized: RefTableItem[] = [];
  rawItems.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const nom = String(obj.nom ?? obj.label ?? '').trim();
    if (!nom) return;
    const rawId = String(obj.id ?? '').trim();
    let id = rawId
      ? rawId
          .replace(/[^a-zA-Z0-9_\-]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 64)
      : '';
    if (!id || usedIds.has(id)) {
      id = sanitizeRefItemId('etat', nom, usedIds);
    } else {
      usedIds.add(id);
    }
    const couleur = normalizeHexColor(obj.couleur ?? obj.color, '#64748b');
    const ordreNum = Number(obj.ordre);
    normalized.push({
      id,
      nom,
      couleur,
      ordre: Number.isFinite(ordreNum) ? ordreNum : idx + 1,
      ...(hasExplicitCustomOrder ? { customOrder: true } : {}),
    });
  });
  if (normalized.length === 0) {
    return [];
  }
  if (hasExplicitCustomOrder) {
    return normalized
      .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))
      .map((it, idx) => ({
        ...it,
        ordre: idx + 1,
        customOrder: true,
      }));
  }
  return sortRefTableItemsAlphabetically(normalized);
}

export function normalizeRefTableItems(
  rawItems: unknown,
  kind: ExtendedRefTableKind,
  fallbackIfEmpty: boolean = true
): RefTableItem[] {
  if (kind === 'etats') {
    return normalizeEtatRefTableItems(rawItems);
  }

  if (kind === 'statuts') {
    const hasExplicitCustomOrder =
      Array.isArray(rawItems) && rawItems.length > 0
        ? isRefTableCustomOrdered(rawItems as Partial<RefTableItem>[])
        : false;
    const bySystemCode = new Map<string, RefTableItem>();
    if (Array.isArray(rawItems)) {
      rawItems.forEach((entry, idx) => {
        if (!entry || typeof entry !== 'object') return;
        const obj = entry as Record<string, unknown>;
        const rawNom = String(obj.nom ?? obj.label ?? '').trim();
        const rawId = String(obj.id ?? '').trim();
        const rawSys = typeof obj.systemCode === 'string' ? obj.systemCode.trim() : '';
        const spec = getSystemLockedStatusSpec({
          id: rawId,
          nom: rawNom,
          ...(rawSys ? { systemCode: rawSys } : {}),
        });
        if (!spec || bySystemCode.has(spec.systemCode)) return;
        const couleur = normalizeHexColor(obj.couleur ?? obj.color, spec.couleur);
        const ordreNum = Number(obj.ordre);
        bySystemCode.set(spec.systemCode, {
          id: spec.id,
          nom: spec.nom,
          couleur,
          systemCode: spec.systemCode,
          ordre: Number.isFinite(ordreNum) ? ordreNum : idx + 1,
          ...(hasExplicitCustomOrder ? { customOrder: true } : {}),
        });
      });
    }
    const missingDefaults = SYSTEM_LOCKED_STATUS_SPECS.map((spec) => {
      const def = DEFAULT_STATUTS.find((d) => d.systemCode === spec.systemCode);
      return (
        def || {
          id: spec.id,
          nom: spec.nom,
          couleur: spec.couleur,
          systemCode: spec.systemCode,
          ordre: spec.ordre,
        }
      );
    }).filter((d) => !bySystemCode.has(String(d.systemCode)));

    const existingItems = Array.from(bySystemCode.values());
    if (hasExplicitCustomOrder) {
      const orderedExisting = existingItems.sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
      const combined = [
        ...orderedExisting,
        ...missingDefaults.map((d) => ({ ...d, customOrder: true })),
      ];
      return combined.map((it, idx) => ({
        ...it,
        ordre: idx + 1,
        customOrder: true,
      }));
    }
    const combined = [...existingItems, ...missingDefaults.map((d) => ({ ...d }))];
    return sortRefTableItemsAlphabetically(combined);
  }

  const defaultsMap: Record<'priorites' | 'categories', readonly RefTableItem[]> = {
    priorites: DEFAULT_PRIORITES,
    categories: DEFAULT_CATEGORIES,
  };
  const prefixMap: Record<'priorites' | 'categories', string> = {
    priorites: 'prio',
    categories: 'cat',
  };
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return fallbackIfEmpty ? defaultsMap[kind].map((it) => ({ ...it })) : [];
  }
  const hasExplicitCustomOrder = isRefTableCustomOrdered(rawItems as Partial<RefTableItem>[]);
  const usedIds = new Set<string>();
  const normalized: RefTableItem[] = [];
  rawItems.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const nom = String(obj.nom ?? obj.label ?? '').trim();
    if (!nom) return;
    const rawId = String(obj.id ?? '').trim();
    let id = rawId
      ? rawId
          .replace(/[^a-zA-Z0-9_\-]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 64)
      : '';
    if (!id || usedIds.has(id)) {
      id = sanitizeRefItemId(prefixMap[kind], nom, usedIds);
    } else {
      usedIds.add(id);
    }
    const defaultMatch = defaultsMap[kind].find(
      (d) => d.id === id || d.nom.toLowerCase() === nom.toLowerCase()
    );
    const couleur = normalizeHexColor(obj.couleur ?? obj.color, defaultMatch?.couleur || '#64748b');
    const systemCode =
      typeof obj.systemCode === 'string' && obj.systemCode.trim()
        ? obj.systemCode.trim()
        : defaultMatch?.systemCode;
    const ordreNum = Number(obj.ordre);
    normalized.push({
      id,
      nom,
      couleur,
      ...(systemCode ? { systemCode } : {}),
      ordre: Number.isFinite(ordreNum) ? ordreNum : idx + 1,
      ...(hasExplicitCustomOrder ? { customOrder: true } : {}),
    });
  });

  if (normalized.length === 0 && fallbackIfEmpty) {
    return defaultsMap[kind].map((it) => ({ ...it }));
  }
  if (hasExplicitCustomOrder) {
    return normalized
      .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))
      .map((it, idx) => ({
        ...it,
        ordre: idx + 1,
        customOrder: true,
      }));
  }
  return sortRefTableItemsAlphabetically(normalized);
}

export function cloneReferenceTables(
  rawRefTables?: Partial<AgendaReferenceTables> | null
): AgendaReferenceTables {
  return {
    priorites: normalizeRefTableItems(rawRefTables?.priorites, 'priorites', true).map((it) => ({ ...it })),
    statuts: normalizeRefTableItems(rawRefTables?.statuts, 'statuts', true).map((it) => ({ ...it })),
    categories: normalizeRefTableItems(
      rawRefTables?.categories,
      'categories',
      rawRefTables?.categories === undefined
    ).map((it) => ({ ...it })),
    ...(rawRefTables?.etats !== undefined
      ? { etats: normalizeEtatRefTableItems(rawRefTables.etats).map((it) => ({ ...it })) }
      : {}),
  };
}

/**
 * Récupère la liste normalisée des identifiants de catégories d'un élément.
 * Assure la rétrocompatibilité totale avec l'ancien champ unique `categorieId`.
 */
export function getElementCategoryIds(
  element: Pick<AgendaElement, 'categorieId' | 'categoryIds'> | null | undefined
): string[] {
  if (!element) return [];
  const rawArr = Array.isArray(element.categoryIds)
    ? element.categoryIds
    : Array.isArray((element as Record<string, unknown>).categorieIds)
      ? ((element as Record<string, unknown>).categorieIds as unknown[])
      : null;
  if (rawArr && rawArr.length > 0) {
    const list: string[] = [];
    for (const c of rawArr) {
      if (typeof c === 'string' && c.trim() && !list.includes(c.trim())) {
        list.push(c.trim());
      }
    }
    if (list.length > 0) return list;
  }
  if (element.categorieId && typeof element.categorieId === 'string' && element.categorieId.trim()) {
    return [element.categorieId.trim()];
  }
  return [];
}

export const PRIORITY_WEIGHTS: Record<string, number> = {
  'Super Critique': 4,
  'Urgent': 3,
  'Important': 2,
  'Normale': 1,
};

/**
 * Détermine si un élément est 'Critique' au sens dynamique du moteur métier :
 * Élément urgente en retard.
 * @param {AgendaElement} element - L'élément à évaluer
 * @param {string} todayStr - Date du jour au format YYYY-MM-DD
 * @returns {boolean} Vrai si l'élément est critique
 */
export function isElementCritique(
  element: AgendaElement,
  todayStr: string,
  refTables?: Partial<AgendaReferenceTables>
): boolean {
  if (!element || element.isTrash) {
    return false;
  }
  const stCode = getEffectiveStatusSystemCode(element, refTables);
  if (stCode === 'termine' || stCode === 'supprime') {
    return false;
  }
  const prioCode = getEffectivePrioritySystemCode(element, refTables);
  const isUrgent = prioCode === 'urgent' || element.priorite === 'Urgent';
  const isEnRetard = Boolean(element.date_prevue) && element.date_prevue < todayStr;
  return isUrgent && isEnRetard;
}

/**
 * Retourne les métadonnées de priorité (sans pastilles colorées conformément au point 31)
 * @param {AgendaElement} element - Élément évalué
 * @param {string} todayStr - Date du jour
 * @returns {{ label: string, colorClass: string }}
 */
export function getPriorityMeta(
  element: AgendaElement,
  todayStr: string,
  refTables?: Partial<AgendaReferenceTables>
): { label: string; colorClass: string } {
  const matchedPrio = resolveRefItemForElement(refTables, 'priorites', element);
  const prioCode = getEffectivePrioritySystemCode(element, refTables);
  if (prioCode === 'super_critique' || element.priorite === 'Super Critique') {
    return { label: matchedPrio?.nom || element.priorite || 'Super Critique', colorClass: 'badge-super-critique' };
  }
  if (isElementCritique(element, todayStr, refTables)) {
    return { label: 'Critique', colorClass: 'badge-critique' };
  }
  if (prioCode === 'urgent' || element.priorite === 'Urgent') {
    return { label: matchedPrio?.nom || element.priorite || 'Urgent', colorClass: 'badge-urgent' };
  }
  if (prioCode === 'important' || element.priorite === 'Important') {
    return { label: matchedPrio?.nom || element.priorite || 'Important', colorClass: 'badge-important' };
  }
  return { label: matchedPrio?.nom || element.priorite || 'Normale', colorClass: 'badge-normale' };
}

/**
 * Formate le nom complet (Nom de famille et Prénom ou nom d'usage) et entreprise d'une personne.
 * Corrige le bogue d'affichage des objets [object Object].
 * @param {Personne | any} p
 * @returns {string}
 */
export function formatPersonName(p?: Partial<Personne> | null): string {
  if (!p) return 'Non assigné';
  const nom = (p.nom || '').trim();
  const prenom = (p.prenom || '').trim();
  let res = '';
  if (nom && prenom) {
    res = `${nom} ${prenom}`;
  } else if (prenom) {
    res = prenom;
  } else if (nom) {
    res = nom;
  } else if (p.entreprise) {
    res = p.entreprise;
  }
  if (!res) {
    res = p.id_personne ? `Acteur #${p.id_personne}` : 'Acteur';
  }
  return res;
}

/**
 * Retourne la couleur hexadécimale associée dynamiquement au niveau de priorité d'un élément
 * @param {AgendaElement} element - Élément évaluée
 * @param {string} todayStr - Date du jour YYYY-MM-DD
 * @returns {string} Code hexadécimal de couleur
 */
export function getPriorityColor(
  element: AgendaElement,
  todayStr: string,
  isDarkTheme: boolean = false,
  refTables?: Partial<AgendaReferenceTables>
): string {
  if (element.isVirtualRecurrence) {
    return '#06b6d4'; // Cyan pour toutes les occurrences des éléments récurrentes
  }
  if (refTables?.priorites && refTables.priorites.length > 0) {
    const matched = refTables.priorites.find(
      (p) =>
        (element.prioriteId && p.id === element.prioriteId) ||
        p.nom.toLowerCase() === String(element.priorite || '').trim().toLowerCase()
    );
    if (matched) {
      const def = DEFAULT_PRIORITES.find((d) => d.id === matched.id || d.systemCode === matched.systemCode);
      if (!def || normalizeHexColor(matched.couleur) !== normalizeHexColor(def.couleur)) {
        return ensureReadableElementTextColor(
          normalizeHexColor(matched.couleur, '#64748b'),
          isDarkTheme,
          'leaf'
        );
      }
    }
  }
  const meta = getPriorityMeta(element, todayStr, refTables);
  if (isDarkTheme) {
    switch (meta.colorClass) {
      case 'badge-super-critique':
        return '#c084fc';
      case 'badge-critique':
        return '#f87171';
      case 'badge-urgent':
        return '#60a5fa';
      case 'badge-important':
        return '#4ade80';
      case 'badge-normale':
      default:
        return '#cbd5e1';
    }
  }
  switch (meta.colorClass) {
    case 'badge-super-critique':
      return '#7e22ce'; // Violet intense
    case 'badge-critique':
      return '#b91c1c'; // Rouge vif
    case 'badge-urgent':
      return '#1d4ed8'; // Bleu soutenu
    case 'badge-important':
      return '#15803d'; // Vert soutenu
    case 'badge-normale':
    default:
      return '#475569'; // Ardoise neutre
  }
}

/**
 * Retourne la couleur d'affichage unifiée d'un élément dans toutes les vues & calendriers :
 * - '#888888' si terminé
 * - '#06b6d4' (cyan) si occurrence virtuelle d'un élément récurrent
 * - jaune contrasté (#b45309 en mode clair / #fde047 en mode sombre) si statut 'nouveau'
 * - couleur harmonisée de la vue Mes Agendas sinon
 */
export function getDailyElementDisplayColor(
  element: AgendaElement,
  todayStr: string,
  isDarkTheme = false,
  refTables?: Partial<AgendaReferenceTables>
): string {
  const stCode = getEffectiveStatusSystemCode(element, refTables);
  if (stCode === 'termine') {
    return '#888888';
  }
  if (element.isVirtualRecurrence) {
    return '#06b6d4';
  }
  if (stCode === 'nouveau') {
    return isDarkTheme ? '#fde047' : '#b45309';
  }
  return getPriorityColor(element, todayStr, isDarkTheme, refTables);
}

/**
 * Prompt 05 : Retourne une nuance de texte adaptée au statut « branche » (conteneur avec sous-éléments)
 * ou « feuille » (élément terminale sans sous-élément), tout en préservant les couleurs sémantiques de priorité/statut.
 */
export function getElementTreeTitleColor(
  element: AgendaElement,
  todayStr: string,
  isDarkTheme: boolean = false,
  nodeKind: ElementTreeNodeKind = 'leaf',
  refTables?: Partial<AgendaReferenceTables>
): string {
  const base = getDailyElementDisplayColor(element, todayStr, isDarkTheme, refTables);
  if (isDarkTheme && base === '#cbd5e1') {
    return nodeKind === 'branch' ? '#f8fafc' : '#cbd5e1';
  }
  if (!isDarkTheme && base === '#475569') {
    return nodeKind === 'branch' ? '#0f172a' : '#334155';
  }
  return base;
}

export function normalizeElementColorCriterion(raw: unknown): ElementColorCriterion {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (cleaned === 'statuts' || cleaned === 'statut') return 'statuts';
  if (cleaned === 'categories' || cleaned === 'categorie') return 'categories';
  return DEFAULT_ELEMENT_COLOR_CRITERION;
}

export function getElementColorCriterionLabel(criterion?: unknown): string {
  const norm = normalizeElementColorCriterion(criterion);
  switch (norm) {
    case 'statuts':
      return 'Statut';
    case 'categories':
      return 'Catégorie';
    case 'priorites':
    default:
      return 'Priorité';
  }
}

function parseStrictHexRgb(raw: unknown): { r: number; g: number; b: number; hex: string } | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  let hex = '';
  if (/^#[0-9a-fA-F]{6}$/.test(s)) {
    hex = s.toLowerCase();
  } else if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    hex = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  } else {
    return null;
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return { r, g, b, hex };
}

function computeRelativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function mixRgbToHex(
  src: { r: number; g: number; b: number },
  target: { r: number; g: number; b: number },
  targetRatio: number
): string {
  const t = Math.max(0, Math.min(1, targetRatio));
  const r = Math.round(src.r * (1 - t) + target.r * t);
  const g = Math.round(src.g * (1 - t) + target.g * t);
  const b = Math.round(src.b * (1 - t) + target.b * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Garantit un contraste de lecture confortable du titre d'élément en thème Sombre comme en thème Clair
 * quelle que soit la couleur hexadécimale associée au critère (catégorie sombre sur fond sombre, jaune pâle sur fond clair, etc.).
 */
export function ensureReadableElementTextColor(
  hex: string,
  isDarkTheme: boolean = false,
  nodeKind: ElementTreeNodeKind = 'leaf'
): string {
  const rgb = parseStrictHexRgb(hex);
  if (!rgb) {
    if (isDarkTheme) return nodeKind === 'branch' ? '#f8fafc' : '#cbd5e1';
    return nodeKind === 'branch' ? '#0f172a' : '#475569';
  }
  const lum = computeRelativeLuminance(rgb.r, rgb.g, rgb.b);
  if (isDarkTheme) {
    const minLum = nodeKind === 'branch' ? 0.30 : 0.24;
    if (lum >= minLum) return rgb.hex;
    // Éclaircir progressivement vers le blanc tout en préservant la teinte
    for (let step = 0.08; step <= 0.85; step += 0.06) {
      const candidateHex = mixRgbToHex(rgb, { r: 248, g: 250, b: 252 }, step);
      const cRgb = parseStrictHexRgb(candidateHex)!;
      if (computeRelativeLuminance(cRgb.r, cRgb.g, cRgb.b) >= minLum) {
        return candidateHex;
      }
    }
    return nodeKind === 'branch' ? '#f8fafc' : '#e2e8f0';
  }

  const maxLum = nodeKind === 'branch' ? 0.11 : 0.14;
  if (lum <= maxLum) return rgb.hex;
  // Assombrir progressivement vers l'ardoise foncée pour rester lisible sur fond clair ou léger
  for (let step = 0.08; step <= 0.94; step += 0.06) {
    const candidateHex = mixRgbToHex(rgb, { r: 15, g: 23, b: 42 }, step);
    const cRgb = parseStrictHexRgb(candidateHex)!;
    if (computeRelativeLuminance(cRgb.r, cRgb.g, cRgb.b) <= maxLum) {
      return candidateHex;
    }
  }
  return nodeKind === 'branch' ? '#0f172a' : '#334155';
}

export function buildMultiColorStripeGradient(hexColors: string[]): string {
  const valid = (hexColors || [])
    .map((c) => parseStrictHexRgb(c)?.hex)
    .filter((c): c is string => Boolean(c));
  if (valid.length === 0) return '';
  if (valid.length === 1) return valid[0];
  const step = 100 / valid.length;
  const stops = valid.map((hex, i) => {
    const start = (i * step).toFixed(2);
    const end = ((i + 1) * step).toFixed(2);
    return `${hex} ${start}%, ${hex} ${end}%`;
  });
  return `linear-gradient(to bottom, ${stops.join(', ')})`;
}

export interface ElementCriterionColorMeta {
  criterion: ElementColorCriterion;
  hasCriterionColor: boolean;
  label: string;
  accentHex: string;
  secondaryHexes: string[];
  stripeBackground: string;
  titleColor: string;
  borderColor: string;
}

/**
 * Moteur centralisé et déterministe de coloration des éléments selon le critère directeur choisi :
 * - `priorites` (défaut) : préserve 100 % du comportement historique basé sur la priorité (zéro régression).
 * - `statuts` : applique la couleur du statut de l'élément.
 * - `categories` : applique la couleur de la première catégorie selon l'ordre configuré par l'utilisateur
 *   (et expose `secondaryHexes` / `stripeBackground` pour les éléments multi-catégories).
 *   Si l'élément n'a aucune catégorie ou aucune couleur valide, bascule proprement sur un style neutre par défaut.
 */
export function resolveElementCriterionColorMeta(
  element: AgendaElement,
  options: {
    criterion?: unknown;
    todayStr: string;
    isDarkTheme?: boolean;
    nodeKind?: ElementTreeNodeKind;
    refTables?: Partial<AgendaReferenceTables>;
  }
): ElementCriterionColorMeta {
  const criterion = normalizeElementColorCriterion(options?.criterion);
  const todayStr = options?.todayStr || '';
  const isDarkTheme = Boolean(options?.isDarkTheme);
  const nodeKind: ElementTreeNodeKind = options?.nodeKind === 'branch' ? 'branch' : 'leaf';
  const refTables = options?.refTables;

  // 1. Mode par défaut « Priorité » : zéro régression visuelle
  if (criterion === 'priorites') {
    const pMeta = getPriorityMeta(element, todayStr, refTables);
    const prioList =
      refTables?.priorites && refTables.priorites.length > 0 ? refTables.priorites : [...DEFAULT_PRIORITES];
    const prioItem = resolveRefItemForElement({ priorites: prioList }, 'priorites', element);
    const accentHex = getPriorityColor(element, todayStr, isDarkTheme, refTables);
    const borderColor = getDailyElementDisplayColor(element, todayStr, isDarkTheme, refTables);
    const titleColor = getElementTreeTitleColor(element, todayStr, isDarkTheme, nodeKind, refTables);
    return {
      criterion,
      hasCriterionColor: true,
      label: pMeta.label === 'Critique' ? 'Critique' : (prioItem?.nom || pMeta.label),
      accentHex,
      secondaryHexes: [accentHex],
      stripeBackground: borderColor,
      titleColor,
      borderColor,
    };
  }

  const neutralFallback = (fallbackLabel: string, forceCompletedMuted: boolean): ElementCriterionColorMeta => {
    const neutralBorder = forceCompletedMuted
      ? '#888888'
      : isDarkTheme
        ? '#475569'
        : '#94a3b8';
    const neutralTitle = forceCompletedMuted
      ? '#888888'
      : isDarkTheme
        ? nodeKind === 'branch'
          ? '#f8fafc'
          : '#cbd5e1'
        : nodeKind === 'branch'
          ? '#0f172a'
          : '#475569';
    return {
      criterion,
      hasCriterionColor: false,
      label: fallbackLabel,
      accentHex: neutralBorder,
      secondaryHexes: [],
      stripeBackground: neutralBorder,
      titleColor: neutralTitle,
      borderColor: neutralBorder,
    };
  };

  const statusSysCode = getEffectiveStatusSystemCode(element, refTables);
  const isCompleted = statusSysCode === 'termine';

  // 2. Mode « Statut »
  if (criterion === 'statuts') {
    const statList = refTables?.statuts && refTables.statuts.length > 0 ? refTables.statuts : [...DEFAULT_STATUTS];
    const hasExplicitStatus = Boolean((element.statutId && String(element.statutId).trim()) || (element.statut && String(element.statut).trim()));
    if (!hasExplicitStatus) {
      return neutralFallback('Sans statut', false);
    }
    const matched = resolveRefItemForElement({ statuts: statList }, 'statuts', element);
    const rgb = matched ? parseStrictHexRgb(matched.couleur) : null;
    if (!matched || !rgb) {
      return neutralFallback(String(element.statut || 'Sans statut'), false);
    }
    const titleColor = ensureReadableElementTextColor(rgb.hex, isDarkTheme, nodeKind);
    return {
      criterion,
      hasCriterionColor: true,
      label: matched.nom,
      accentHex: rgb.hex,
      secondaryHexes: [rgb.hex],
      stripeBackground: rgb.hex,
      titleColor,
      borderColor: rgb.hex,
    };
  }

  // 3. Mode « Catégorie » (avec gestion déterministe des catégories multiples et du cas sans catégorie)
  const rawCatIds = getElementCategoryIds(element);
  if (rawCatIds.length === 0) {
    return neutralFallback('Sans catégorie', isCompleted);
  }
  const catTable = refTables?.categories || [];
  const orderedIds = orderElementCategoryIdsByRefTable(rawCatIds, catTable);
  const matchedCats: Array<{ nom: string; hex: string }> = [];
  for (const cid of orderedIds) {
    const found = catTable.find(
      (c) => c.id === cid || c.nom.toLowerCase() === String(cid).trim().toLowerCase()
    );
    const rgb = found ? parseStrictHexRgb(found.couleur) : null;
    if (found && rgb) {
      matchedCats.push({ nom: found.nom, hex: rgb.hex });
    }
  }
  if (matchedCats.length === 0) {
    return neutralFallback('Sans catégorie', isCompleted);
  }
  const joinedLabel = matchedCats.map((c) => c.nom).join(', ');
  if (isCompleted) {
    return neutralFallback(joinedLabel, true);
  }
  const primaryHex = matchedCats[0].hex;
  const secondaryHexes = matchedCats.map((c) => c.hex);
  const titleColor = ensureReadableElementTextColor(primaryHex, isDarkTheme, nodeKind);
  return {
    criterion,
    hasCriterionColor: true,
    label: joinedLabel,
    accentHex: primaryHex,
    secondaryHexes,
    stripeBackground: buildMultiColorStripeGradient(secondaryHexes),
    titleColor,
    borderColor: primaryHex,
  };
}

/**
 * Garantit l'unicité stricte des éléments selon leur identifiant unique `id_element`
 * en éliminant immédiatement toute copie parasite ou doublon accidentel,
 * tout en préservant intactes les occurrences virtuelles dynamiques.
 */
export function deduplicateElements(elements: AgendaElement[]): AgendaElement[] {
  if (!Array.isArray(elements) || elements.length === 0) return [];
  const seenRealIds = new Set<number>();
  const unique: AgendaElement[] = [];
  for (const t of elements) {
    if (!t) continue;
    if (t.isVirtualRecurrence) {
      unique.push(t);
      continue;
    }
    const id = Math.trunc(Number(t.id_element) || 0);
    if (id > 0) {
      if (!seenRealIds.has(id)) {
        seenRealIds.add(id);
        unique.push(t);
      }
    } else {
      unique.push(t);
    }
  }
  return unique;
}

export const UTF8_BOM = '\uFEFF';

export const REF_TABLE_CSV_COLUMNS: string[] = ['id', 'nom', 'couleur', 'systemCode', 'ordre', 'customOrder'];

export const TABLE_DEFAULT_COLUMNS: Record<
  'elements' | 'personnes' | 'parametres' | 'priorites' | 'statuts' | 'categories' | 'etats',
  string[]
> = {
  elements: [
    'id_element', 'titre_element', 'date_prevue', 'priorite', 'prioriteId',
    'statut', 'statutId',
    'recurrence_unit', 'recurrence_frequency', 'recurrence_interval',
    'recurrence_days_of_week', 'recurrence_weeks_of_month', 'recurrence_week_days_map', 'recurrence_months',
    'categorieId', 'categoryIds', 'parentId',
    'selection', 'duree_prevue', 'duree_reelle', 'desc', 'notes',
    'id_demandeur', 'id_responsable', 'id_executant', 'id_fournisseur',
    'id_sous_traitant', 'id_element_parent', 'date_exception_source', 'exception_occurrence_index',
    'recursif', 'ordre', 'photo', 'medias',
  ],
  personnes: [
    'id_personne', 'type_acteur', 'prenom', 'nom', 'entreprise',
    'fonction', 'role', 'departement', 'email', 'tel_gsm', 'photo',
  ],
  parametres: [
    'liste_nom', 'liste_fichier', 'dernier_mois', 'interface_mode',
    'langue', 'fuseau_horaire', 'suppression_jours', 'notifications_actives',
    'notifications_muette', '1er_jour_semaine', 'sauvegarde_auto_delai_minutes', 'theme',
    'jours_ouvres_auto', 'jours_non_travailles', 'nb_max_elements_jour', 'max_server_backups',
    'default_recurrence_unit', 'default_recurrence_frequency', 'default_recurrence_interval',
    'recurrence_projection_horizon_months',
    'header_layout', 'header_rows_visibility',
    'custom_sort_config', 'element_color_criterion', 'element_frame_height',
    'view_font_family', 'view_font_size',
    'menu_button_scale', 'element_badge_button_scale', 'checkbox_size', 'collapse_button_size',
    'calendar_month_zoom', 'calendar_week_zoom', 'intra_day_order_map',
    'main_menu_favorites',
  ],
  priorites: [...REF_TABLE_CSV_COLUMNS],
  statuts: [...REF_TABLE_CSV_COLUMNS],
  categories: [...REF_TABLE_CSV_COLUMNS],
  etats: [...REF_TABLE_CSV_COLUMNS],
};

export function isEtatsModuleEnabledInSpreadsheetCtx(options?: {
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
  refTables?: Partial<AgendaReferenceTables> | null;
}): boolean {
  if (options?.enabledModules !== undefined && options.enabledModules !== null) {
    return normalizeEnabledModuleIds(options.enabledModules).includes('etats_personnalises');
  }
  if (options?.parametres !== undefined && options.parametres !== null) {
    const rawMods: unknown = options.parametres.enabled_modules;
    if (Array.isArray(rawMods) || (typeof rawMods === 'string' && rawMods.trim().startsWith('['))) {
      return normalizeEnabledModuleIds(rawMods).includes('etats_personnalises');
    }
    return false;
  }
  return Array.isArray(options?.refTables?.etats);
}

export function getElementExportColumnsForModules(options?: {
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
  refTables?: Partial<AgendaReferenceTables> | null;
}): string[] {
  const baseCols = [...TABLE_DEFAULT_COLUMNS.elements];
  if (!isEtatsModuleEnabledInSpreadsheetCtx(options)) {
    return baseCols;
  }
  const statutIdx = baseCols.indexOf('statutId');
  const insertIdx = statutIdx >= 0 ? statutIdx + 1 : baseCols.length;
  baseCols.splice(insertIdx, 0, 'etat', 'etatId');
  return baseCols;
}

export function getParametresExportColumnsForModules(parametres?: Partial<Parametres> | null): string[] {
  const cols = [...TABLE_DEFAULT_COLUMNS.parametres, 'enabled_modules'];
  if (isArchetypeModuleEnabled(parametres, 'etats_personnalises')) {
    cols.push('etats_template_id');
  }
  return cols;
}

function escapeCsvCell(val: unknown, delimiter: string): string {
  if (val === null || val === undefined) return '';
  let str: string;
  if (typeof val === 'boolean') {
    str = val ? '1' : '0';
  } else if (Array.isArray(val) || typeof val === 'object') {
    str = JSON.stringify(val);
  } else {
    str = String(val);
  }
  const mustQuote =
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');
  if (mustQuote) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Sérialise une table en CSV standard RFC-4180 avec encodage UTF-8 BOM (\uFEFF) pour Excel.
 */
export function serializeTableToStandardCsv(
  rows: Record<string, any>[],
  defaultColumns?: string[],
  delimiter: string = ',',
  includeBom: boolean = true
): string {
  const cols =
    rows && rows.length > 0
      ? Array.from(
          new Set([
            ...(defaultColumns || []),
            ...rows.flatMap((r) => Object.keys(r || {})),
          ])
        )
      : defaultColumns || [];

  if (cols.length === 0) return includeBom ? UTF8_BOM : '';

  const lines: string[] = [cols.map((h) => escapeCsvCell(h, delimiter)).join(delimiter)];
  for (const row of rows || []) {
    const line = cols.map((col) => escapeCsvCell(row ? row[col] : '', delimiter)).join(delimiter);
    lines.push(line);
  }
  const content = lines.join('\r\n');
  return includeBom ? UTF8_BOM + content : content;
}

/**
 * Détecte automatiquement le séparateur standard RFC-4180 d'un CSV (';', ',', '\t' ou '|').
 */
export function detectCsvDelimiter(csvText: string): ';' | ',' | '\t' | '|' {
  const clean = (csvText || '').replace(/^\uFEFF/, '');
  let commas = 0;
  let semis = 0;
  let tabs = 0;
  let pipes = 0;
  let inQuotes = false;
  let seenNonWhitespace = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = i + 1 < clean.length ? clean[i + 1] : '';
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      seenNonWhitespace = true;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (seenNonWhitespace) break;
      continue;
    }
    if (ch.trim().length > 0) {
      seenNonWhitespace = true;
    }
    if (ch === ',') commas++;
    else if (ch === ';') semis++;
    else if (ch === '\t') tabs++;
    else if (ch === '|') pipes++;
  }

  const best = Math.max(commas, semis, tabs, pipes);
  if (best === 0) return ',';
  if (semis === best && semis > commas) return ';';
  if (commas === best) return ',';
  if (tabs === best) return '\t';
  if (pipes === best) return '|';
  return ',';
}

/**
 * Parse un fichier CSV standard RFC-4180 (séparateur ',', ';', '\t' ou '|') avec suppression automatique du BOM UTF-8.
 */
const MAX_CSV_INPUT_CHARS = 64 * 1024 * 1024;
const MAX_CSV_ROWS = 100_000;
const MAX_CSV_COLS = 512;

export function parseUniversalCsv(csvText: string, explicitDelimiter?: ';' | ',' | '\t' | '|'): Record<string, string>[] {
  if (typeof csvText !== 'string' || !csvText || !csvText.trim()) return [];
  if (csvText.length > MAX_CSV_INPUT_CHARS) {
    throw new Error('Fichier CSV rejeté : taille supérieure à la limite autorisée (64 Mo).');
  }
  const clean = csvText.replace(/^\uFEFF/, '');
  const delimiter = explicitDelimiter || detectCsvDelimiter(clean);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const pushCompletedRow = () => {
    currentRow.push(currentField);
    if (currentRow.length > MAX_CSV_COLS) {
      throw new Error(`Fichier CSV rejeté : nombre de colonnes excessif (>${MAX_CSV_COLS}).`);
    }
    if (currentRow.some((c) => c.trim().length > 0)) {
      rows.push(currentRow);
      if (rows.length > MAX_CSV_ROWS + 1) {
        throw new Error(`Fichier CSV rejeté : nombre de lignes excessif (>${MAX_CSV_ROWS}).`);
      }
    }
    currentRow = [];
    currentField = '';
  };

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        currentRow.push(currentField);
        if (currentRow.length > MAX_CSV_COLS) {
          throw new Error(`Fichier CSV rejeté : nombre de colonnes excessif (>${MAX_CSV_COLS}).`);
        }
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        pushCompletedRow();
        i++;
      } else if (ch === '\n' || ch === '\r') {
        pushCompletedRow();
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    pushCompletedRow();
  }

  if (rows.length < 1) return [];
  const headers = rows[0].map((h) => h.trim());
  const results: Record<string, string>[] = [];

  for (let r = 1; r < rows.length; r++) {
    const rawCols = rows[r];
    if (rawCols.length === 1 && rawCols[0].trim() === '') continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (!h) return;
      obj[h] = rawCols[idx] !== undefined ? rawCols[idx] : '';
    });
    results.push(obj);
  }

  return results;
}

/**
 * Sérialise une table en CSV standard RFC-4180 (virgule ou point-virgule, avec UTF-8 BOM).
 */
export function serializeTableToCsv(rows: Record<string, any>[], delimiter: ';' | ',' = ','): string {
  const effectiveDelimiter = delimiter === ';' ? ';' : ',';
  return serializeTableToStandardCsv(rows, undefined, effectiveDelimiter, true);
}

/**
 * Parse un fichier CSV standard RFC-4180 avec délimiteur explicite ou auto-détecté.
 */
export function parseCsvWithDelimiter(csvText: string, delimiter?: ';' | ','): Record<string, any>[] {
  return parseUniversalCsv(csvText, delimiter);
}

export interface ElementMappableFieldDef {
  field: keyof AgendaElement;
  label: string;
  required?: boolean;
}

export const ELEMENT_MODULE_MAPPABLE_FIELDS: ReadonlyArray<ElementMappableFieldDef & { moduleId: string }> = [
  { field: 'etat', label: 'État personnalisé', moduleId: 'etats_personnalises' },
  { field: 'etatId', label: 'ID État personnalisé (table de référence)', moduleId: 'etats_personnalises' },
];

export const ELEMENT_MAPPABLE_FIELDS: readonly ElementMappableFieldDef[] = [
  { field: 'titre_element', label: "Titre de l'élément", required: true },
  { field: 'date_prevue', label: 'Date prévue (YYYY-MM-DD)' },
  { field: 'priorite', label: 'Priorité' },
  { field: 'prioriteId', label: 'ID Priorité (table de référence)' },
  { field: 'statut', label: 'Statut opérationnel' },
  { field: 'statutId', label: 'ID Statut (table de référence)' },
  { field: 'recurrence_unit', label: 'Unité de récurrence (aucune/jour/semaine/mois/annee)' },
  { field: 'recurrence_frequency', label: 'Fréquence de récurrence (>= 1)' },
  { field: 'recurrence_interval', label: 'Intervalle de récurrence (>= 1)' },
  { field: 'recurrence_days_of_week', label: 'Jours de semaine récurrents (1..7)' },
  { field: 'recurrence_weeks_of_month', label: 'Semaines du mois récurrentes (1..5)' },
  { field: 'recurrence_week_days_map', label: 'Jours par semaine du mois (JSON)' },
  { field: 'recurrence_months', label: "Mois de l'année récurrents (1..12)" },
  { field: 'categorieId', label: 'Catégorie (ID ou Nom)' },
  { field: 'categoryIds', label: 'Catégories multiples (séparées par ;)' },
  { field: 'parentId', label: 'ID Élément parent (sous-élément)' },
  { field: 'id_element_parent', label: 'ID Élément récurrent maître (exception)' },
  { field: 'date_exception_source', label: "Date d'origine de l'exception récurrente" },
  { field: 'exception_occurrence_index', label: "Indice d'occurrence de l'exception (>= 1)" },
  { field: 'duree_prevue', label: 'Durée prévue (min)' },
  { field: 'duree_reelle', label: 'Durée réelle (min)' },
  { field: 'desc', label: 'Description détaillée' },
  { field: 'notes', label: 'Notes de suivi' },
  { field: 'id_responsable', label: 'ID Responsable' },
  { field: 'id_demandeur', label: 'ID Demandeur' },
  { field: 'id_executant', label: 'ID Exécutant' },
  { field: 'id_fournisseur', label: 'ID Fournisseur' },
  { field: 'id_sous_traitant', label: 'ID Sous-traitant' },
  { field: 'selection', label: 'Sélection (0/1)' },
  { field: 'recursif', label: 'Récursif (0/1)' },
  { field: 'ordre', label: 'Ordre manuel' },
  { field: 'photo', label: 'Photo (Data URL ou URL)' },
  { field: 'medias', label: 'Pièces jointes médias (JSON)' },
  { field: 'id_element', label: 'ID Élément' },
];

export function getElementMappableFieldsForModules(options?: {
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
}): ElementMappableFieldDef[] {
  const etatsEnabled = options
    ? isEtatsModuleEnabledInSpreadsheetCtx(options)
    : false;
  if (!etatsEnabled) {
    return [...ELEMENT_MAPPABLE_FIELDS];
  }
  const fields: ElementMappableFieldDef[] = [];
  for (const f of ELEMENT_MAPPABLE_FIELDS) {
    fields.push(f);
    if (f.field === 'statutId') {
      fields.push(...ELEMENT_MODULE_MAPPABLE_FIELDS);
    }
  }
  return fields;
}

function normalizeHeaderToken(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const EXCEL_HEADER_SYNONYMS: Array<{ field: keyof AgendaElement; tokens: string[] }> = [
  {
    field: 'titre_element',
    tokens: [
      'titre_element',
      'titre_task',
      'titre',
      'title',
      'element',
      'nom_element',
      'titre_de_l_element',
      'tache',
      'task',
      'nom_tache',
      'titre_tache',
      'titre_de_la_tache',
      'libelle',
      'sujet',
      'subject',
    ],
  },
  { field: 'date_prevue', tokens: ['date_prevue', 'date', 'echeance', 'due_date', 'deadline', 'date_echeance'] },
  { field: 'priorite', tokens: ['priorite', 'priority', 'urgence'] },
  { field: 'prioriteId', tokens: ['prioriteid', 'priorite_id', 'priority_id'] },
  { field: 'statut', tokens: ['statut', 'status', 'etat', 'state'] },
  { field: 'statutId', tokens: ['statutid', 'statut_id', 'status_id'] },
  { field: 'recurrence_unit', tokens: ['recurrence_unit', 'unite_recurrence', 'unite_periodicite'] },
  { field: 'recurrence_frequency', tokens: ['recurrence_frequency', 'frequence_recurrence', 'nb_occurrences'] },
  { field: 'recurrence_interval', tokens: ['recurrence_interval', 'intervalle_recurrence', 'tous_les'] },
  { field: 'recurrence_days_of_week', tokens: ['recurrence_days_of_week', 'jours_semaine_recurrence'] },
  { field: 'recurrence_weeks_of_month', tokens: ['recurrence_weeks_of_month', 'semaines_mois_recurrence'] },
  { field: 'recurrence_week_days_map', tokens: ['recurrence_week_days_map', 'jours_par_semaine_mois'] },
  { field: 'recurrence_months', tokens: ['recurrence_months', 'mois_recurrence'] },
  { field: 'categorieId', tokens: ['categorieid', 'categorie_id', 'categorie', 'category', 'cat'] },
  { field: 'categoryIds', tokens: ['categoryids', 'category_ids', 'categories', 'categorieids'] },
  {
    field: 'parentId',
    tokens: [
      'parentid',
      'parent_id',
      'id_parent',
      'element_parent',
      'id_element_parent_sous_element',
      'sous_element_de',
      'tache_parente',
      'id_tache_parente_sous_tache',
      'sous_tache_de',
    ],
  },
  {
    field: 'id_element_parent',
    tokens: [
      'id_element_parent',
      'recurrence_source_parent_id',
      'id_tache_parente',
      'parent_element_id',
      'parent_task_id',
    ],
  },
  {
    field: 'date_exception_source',
    tokens: [
      'date_exception_source',
      'recurrence_origin_date',
      'exception_date',
      'source_exception_date',
      'date_origine_exception',
    ],
  },
  {
    field: 'exception_occurrence_index',
    tokens: ['exception_occurrence_index', 'indice_occurrence_exception'],
  },
  { field: 'duree_prevue', tokens: ['duree_prevue', 'duree', 'estimated_duration', 'temps_prevu'] },
  { field: 'duree_reelle', tokens: ['duree_reelle', 'actual_duration', 'temps_reel'] },
  { field: 'desc', tokens: ['desc', 'description', 'details', 'detail'] },
  { field: 'notes', tokens: ['notes', 'note', 'commentaire', 'commentaires', 'suivi', 'comments'] },
  { field: 'id_responsable', tokens: ['id_responsable', 'responsable', 'owner', 'assignee'] },
  { field: 'id_demandeur', tokens: ['id_demandeur', 'demandeur', 'requester'] },
  { field: 'id_executant', tokens: ['id_executant', 'executant', 'executor'] },
  { field: 'id_fournisseur', tokens: ['id_fournisseur', 'fournisseur', 'supplier', 'vendor'] },
  { field: 'id_sous_traitant', tokens: ['id_sous_traitant', 'sous_traitant', 'subcontractor'] },
  { field: 'selection', tokens: ['selection', 'selected', 'coche'] },
  { field: 'recursif', tokens: ['recursif', 'recursive', 'recurrent'] },
  { field: 'ordre', tokens: ['ordre', 'order', 'rang', 'position'] },
  { field: 'photo', tokens: ['photo', 'image', 'avatar', 'picture', 'illustration'] },
  { field: 'medias', tokens: ['medias', 'media', 'pieces_jointes', 'attachments'] },
  { field: 'id_element', tokens: ['id_element', 'id_task', 'id_tache', 'id', 'identifiant'] },
];

/**
 * Normalise une date provenant d'Excel ou d'un CSV (numéro de série numérique ou texte, Date, JJ/MM/AAAA ou AAAA-MM-JJ) au format YYYY-MM-DD.
 */
function excelSerial1900ToIsoUtc(serial: number): string {
  if (!Number.isFinite(serial) || serial < 1 || serial >= 2958465) return '';
  const totalSeconds = Math.round(serial * 86400);
  const wholeDays = Math.floor(totalSeconds / 86400);
  const adjustedDays = wholeDays >= 60 ? wholeDays - 1 : wholeDays;
  const d = new Date(Date.UTC(1899, 11, 31) + adjustedDays * 86_400_000);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

export function normalizeExcelDateValue(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatDateISO(raw);
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return excelSerial1900ToIsoUtc(raw);
  }
  const str = String(raw).trim();
  if (/^\d{1,7}(?:[.,]\d+)?$/.test(str)) {
    const serial = Number(str.replace(',', '.'));
    const isoSerial = excelSerial1900ToIsoUtc(serial);
    if (isoSerial) return isoSerial;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const datePart = str.split(/[T\s]+/)[0];
  const frMatch = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(datePart);
  if (frMatch) {
    const p1 = Number(frMatch[1]);
    const p2 = Number(frMatch[2]);
    const yyyy = frMatch[3];
    if (p2 > 12 && p1 >= 1 && p1 <= 12) {
      return `${yyyy}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`;
    }
    return `${yyyy}-${String(p2).padStart(2, '0')}-${String(p1).padStart(2, '0')}`;
  }
  return '';
}

function remapLegacyMappingField(targetField: string): string {
  const clean = String(targetField || '').trim();
  if (clean === 'id_task') return 'id_element';
  if (clean === 'titre_task') return 'titre_element';
  if (clean === 'id_tache_parente' || clean === 'parent_task_id' || clean === 'parent_element_id') {
    return 'id_element_parent';
  }
  if (clean === 'periode' || clean === 'periodiciteId') {
    return '';
  }
  return clean;
}

export function autoDetectExcelMapping(
  headers: string[],
  savedMapping?: Record<string, string>,
  options?: {
    parametres?: Partial<Parametres> | null;
    enabledModules?: readonly string[] | null;
  }
): Record<string, string> {
  const allowedFields = getElementMappableFieldsForModules(options);
  const etatsEnabled = allowedFields.some((f) => f.field === 'etat');
  const allowed = new Set<string>(allowedFields.map((f) => String(f.field)));
  const activeSynonyms: Array<{ field: keyof AgendaElement; tokens: string[] }> = etatsEnabled
    ? [
        ...EXCEL_HEADER_SYNONYMS.map((def) =>
          def.field === 'statut'
            ? { field: def.field, tokens: def.tokens.filter((t) => t !== 'etat') }
            : def
        ),
        { field: 'etat', tokens: ['etat', 'etat_personnalise', 'etat_cycle'] },
        { field: 'etatId', tokens: ['etatid', 'etat_id'] },
      ]
    : EXCEL_HEADER_SYNONYMS;

  const result: Record<string, string> = {};
  const usedTargets = new Set<string>();

  for (const h of headers) {
    const rawSaved = savedMapping?.[h];
    const fromSaved = rawSaved ? remapLegacyMappingField(rawSaved) : '';
    if (fromSaved && allowed.has(fromSaved) && !usedTargets.has(fromSaved)) {
      result[h] = fromSaved;
      usedTargets.add(fromSaved);
      continue;
    }
    const norm = normalizeHeaderToken(h);
    let matchedField = '';
    for (const def of activeSynonyms) {
      if (def.tokens.includes(norm) && !usedTargets.has(String(def.field))) {
        matchedField = String(def.field);
        break;
      }
    }
    if (matchedField) {
      result[h] = matchedField;
      usedTargets.add(matchedField);
    } else {
      result[h] = '';
    }
  }

  return result;
}

export function applyExcelMappingToRows(
  rows: Record<string, unknown>[],
  mapping: Record<string, string>,
  options?: {
    parametres?: Partial<Parametres> | null;
    enabledModules?: readonly string[] | null;
  }
): Partial<AgendaElement>[] {
  const hasExplicitModuleCtx =
    options !== undefined && (options.parametres !== undefined || options.enabledModules !== undefined);
  const etatsEnabled = hasExplicitModuleCtx ? isEtatsModuleEnabledInSpreadsheetCtx(options) : true;
  return (rows || [])
    .map((row) => {
      const element: Partial<AgendaElement> = {};
      for (const [colName, rawTargetField] of Object.entries(mapping || {})) {
        const targetField = remapLegacyMappingField(rawTargetField);
        if (!targetField) continue;
        if (!etatsEnabled && (targetField === 'etat' || targetField === 'etatId')) continue;
        const val = row[colName];
        if (val === undefined || val === null || String(val).trim() === '') continue;

        switch (targetField as keyof AgendaElement) {
          case 'id_element':
          case 'parentId':
          case 'id_element_parent':
          case 'duree_prevue':
          case 'duree_reelle':
          case 'id_responsable':
          case 'id_demandeur':
          case 'id_executant':
          case 'id_fournisseur':
          case 'id_sous_traitant':
          case 'ordre': {
            const num = Number(val);
            if (Number.isFinite(num)) {
              (element as Record<string, unknown>)[targetField] = num;
            }
            break;
          }
          case 'date_prevue': {
            const iso = normalizeExcelDateValue(val);
            if (iso) element.date_prevue = iso;
            break;
          }
          case 'date_exception_source': {
            const isoExc = normalizeExcelDateValue(val);
            if (isoExc) element.date_exception_source = isoExc;
            break;
          }
          case 'medias': {
            let parsedMedias: unknown = val;
            if (typeof val === 'string') {
              const trimmedMedia = val.trim();
              if (trimmedMedia.startsWith('[')) {
                try {
                  parsedMedias = JSON.parse(trimmedMedia);
                } catch {
                  parsedMedias = [trimmedMedia];
                }
              } else {
                parsedMedias = [trimmedMedia];
              }
            }
            const normalizedMedias = normalizeMediaList(parsedMedias);
            if (normalizedMedias.length > 0) {
              element.medias = normalizedMedias;
            }
            break;
          }
          case 'selection':
          case 'recursif': {
            const s = String(val).trim().toLowerCase();
            (element as Record<string, unknown>)[targetField] = s === '1' || s === 'true' || s === 'oui' || val === true;
            break;
          }
          case 'categoryIds': {
            const parts = Array.isArray(val)
              ? val.map((x) => String(x ?? '').trim()).filter(Boolean)
              : String(val)
                  .split(/[;,]+/)
                  .map((x) => x.trim())
                  .filter(Boolean);
            if (parts.length > 0) {
              element.categoryIds = Array.from(new Set(parts));
            }
            break;
          }
          case 'recurrence_unit': {
            element.recurrence_unit = normalizeRecurrenceUnit(val, 'aucune');
            break;
          }
          case 'recurrence_frequency': {
            element.recurrence_frequency = normalizePositiveRecurrenceInt(val, DEFAULT_RECURRENCE_FREQUENCY);
            break;
          }
          case 'recurrence_interval': {
            element.recurrence_interval = normalizePositiveRecurrenceInt(val, DEFAULT_RECURRENCE_INTERVAL);
            break;
          }
          case 'recurrence_days_of_week': {
            element.recurrence_days_of_week = normalizeIsoWeekdayList(val);
            break;
          }
          case 'recurrence_weeks_of_month': {
            element.recurrence_weeks_of_month = normalizeWeeksOfMonthList(val);
            break;
          }
          case 'recurrence_week_days_map': {
            element.recurrence_week_days_map = normalizeRecurrenceWeekDaysMap(val);
            break;
          }
          case 'recurrence_months': {
            element.recurrence_months = normalizeMonthsList(val);
            break;
          }
          case 'exception_occurrence_index': {
            const occNum = Math.trunc(Number(val));
            if (Number.isFinite(occNum) && occNum >= 1) {
              element.exception_occurrence_index = occNum;
            }
            break;
          }
          default:
            (element as Record<string, unknown>)[targetField] = String(val).trim();
            break;
        }
      }
      return element;
    })
    .filter((t) => typeof t.titre_element === 'string' && t.titre_element.trim().length > 0);
}

export function cloneMediaArray(medias?: MediaAttachment[]): MediaAttachment[] | undefined {
  if (!Array.isArray(medias) || medias.length === 0) return undefined;
  return medias.slice(0, MAX_MEDIA_ITEMS).map((m) => ({ ...m }));
}

export interface BatchAgendaConflict {
  importedName: string;
  existingAgendaId: string;
  existingNom: string;
}

/**
 * Détecte les agendas sélectionnés pour une réimportation globale qui existent déjà dans l'application.
 */
export function detectBatchAgendaConflicts(
  selectedAgendaNames: string[],
  existingAgendas: Array<{ agendaId: string; nom: string }>
): BatchAgendaConflict[] {
  const conflicts: BatchAgendaConflict[] = [];
  const seenExisting = new Set<string>();
  for (const rawName of selectedAgendaNames || []) {
    const cleanName = String(rawName || '').trim();
    if (!cleanName) continue;
    const candidateId = sanitizeAgendaId(cleanName);
    const match = (existingAgendas || []).find(
      (ex) =>
        ex &&
        (ex.agendaId === candidateId ||
          String(ex.nom || '').trim().toLowerCase() === cleanName.toLowerCase())
    );
    if (match && !seenExisting.has(match.agendaId)) {
      seenExisting.add(match.agendaId);
      conflicts.push({
        importedName: cleanName,
        existingAgendaId: match.agendaId,
        existingNom: match.nom,
      });
    }
  }
  return conflicts;
}

export interface MigrateLegacyAgendaStatusesResult {
  refTables: AgendaReferenceTables;
  elements: AgendaElement[];
  parametres: Parametres;
  migratedCustomEtats: boolean;
}

function normRefLookupKey(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function synchronizeRefTablesAndElementsInternal(
  rawRefTables?: Partial<AgendaReferenceTables> | null,
  elements?: AgendaElement[] | null,
  rawParametres?: Partial<Parametres> | null,
  hasParametresContext: boolean = false
): {
  refTables: AgendaReferenceTables;
  elements: AgendaElement[];
  resolvedEnabledModules: string[];
  migratedCustomEtats: boolean;
} {
  const rawEnabledModules: unknown = rawParametres?.enabled_modules;
  const hasExplicitModules = Boolean(
    hasParametresContext &&
      rawParametres &&
      (Array.isArray(rawEnabledModules) ||
        (typeof rawEnabledModules === 'string' && rawEnabledModules.trim().startsWith('[')))
  );

  let resolvedEnabledModules: string[] = [];
  let migratedCustomEtats = false;
  let initialEtats: RefTableItem[] | undefined;

  if (hasParametresContext) {
    if (hasExplicitModules) {
      resolvedEnabledModules = normalizeEnabledModuleIds(rawParametres?.enabled_modules);
      if (isArchetypeModuleEnabled({ enabled_modules: resolvedEnabledModules }, 'etats_personnalises')) {
        initialEtats = normalizeEtatRefTableItems(rawRefTables?.etats);
      }
    } else {
      const legacyCustomEtats = extractCustomLegacyStatusItems(rawRefTables?.statuts, elements);
      const existingEtats = normalizeEtatRefTableItems(rawRefTables?.etats);
      const combinedEtats: RefTableItem[] = [...existingEtats];
      const seenNames = new Set(combinedEtats.map((it) => normRefLookupKey(it.nom)));
      const seenIds = new Set(combinedEtats.map((it) => it.id.toLowerCase()));
      for (const item of legacyCustomEtats) {
        const key = normRefLookupKey(item.nom);
        if (!key || seenNames.has(key)) continue;
        let candidateId = item.id;
        let suffix = 2;
        while (seenIds.has(candidateId.toLowerCase())) {
          candidateId = `${item.id}_${suffix++}`;
        }
        seenNames.add(key);
        seenIds.add(candidateId.toLowerCase());
        combinedEtats.push({ ...item, id: candidateId });
      }
      if (combinedEtats.length > 0) {
        resolvedEnabledModules = ['etats_personnalises'];
        initialEtats = normalizeEtatRefTableItems(combinedEtats);
        migratedCustomEtats = legacyCustomEtats.length > 0;
      } else {
        resolvedEnabledModules = [];
      }
    }
  } else if (Array.isArray(rawRefTables?.etats)) {
    initialEtats = normalizeEtatRefTableItems(rawRefTables.etats);
    resolvedEnabledModules = ['etats_personnalises'];
  }

  const refTables: AgendaReferenceTables = {
    priorites: normalizeRefTableItems(rawRefTables?.priorites, 'priorites', true),
    statuts: normalizeRefTableItems(rawRefTables?.statuts, 'statuts', true),
    categories: normalizeRefTableItems(rawRefTables?.categories, 'categories', rawRefTables?.categories === undefined),
    ...(initialEtats !== undefined ? { etats: initialEtats } : {}),
  };

  const ensurePriorityEntry = (
    idHint: string | undefined | null,
    labelHint: string | undefined | null
  ): RefTableItem => {
    const list = refTables.priorites;
    const cleanId = String(idHint || '').trim();
    const cleanNom = String(labelHint || '').replace(/\s+/g, ' ').trim();
    if (cleanId) {
      const byId = list.find((it) => it.id === cleanId);
      if (byId) return byId;
    }
    if (cleanNom) {
      const targetKey = normRefLookupKey(cleanNom);
      const byNom = list.find((it) => normRefLookupKey(it.nom) === targetKey);
      if (byNom) return byNom;
      const used = new Set(list.map((it) => it.id));
      const customOrdered = isRefTableCustomOrdered(list);
      const newItem: RefTableItem = {
        id: cleanId && !used.has(cleanId) ? cleanId : sanitizeRefItemId('prio', cleanNom, used),
        nom: cleanNom,
        couleur: '#64748b',
        ordre: list.length + 1,
        ...(customOrdered ? { customOrder: true } : {}),
      };
      list.push(newItem);
      if (!customOrdered) {
        refTables.priorites = sortRefTableItemsAlphabetically(list);
      }
      return refTables.priorites.find((it) => it.id === newItem.id) || newItem;
    }
    const fallback = list.find((it) => normRefLookupKey(it.nom) === 'normale') || list[0];
    if (fallback) return fallback;
    const created: RefTableItem = {
      id: 'prio_default',
      nom: 'Normale',
      couleur: '#64748b',
      ordre: 1,
    };
    list.push(created);
    return created;
  };

  const defaultActiveStatus =
    refTables.statuts.find((s) => s.systemCode === 'active') || refTables.statuts[0];

  const normalizedElements = (elements || []).map((rawElement) => {
    if (!rawElement) return rawElement;
    const prioItem = ensurePriorityEntry(rawElement.prioriteId, rawElement.priorite);
    const specFromNom = getSystemLockedStatusSpec(rawElement.statut);
    const specFromId = getSystemLockedStatusSpec(rawElement.statutId);
    const resolvedSpec = specFromNom || specFromId;
    const statItem =
      (resolvedSpec
        ? refTables.statuts.find((s) => s.systemCode === resolvedSpec.systemCode)
        : undefined) || defaultActiveStatus;

    const recCfg = normalizeElementRecurrenceConfig(rawElement);

    const catIds = getElementCategoryIds(rawElement);
    const resolvedCatIds: string[] = [];
    for (const rawCatHint of catIds) {
      const catHint = String(rawCatHint || '').replace(/\s+/g, ' ').trim();
      if (!catHint) continue;
      const catKey = normRefLookupKey(catHint);
      const catMatch = refTables.categories.find(
        (c) => c.id === catHint || normRefLookupKey(c.nom) === catKey
      );
      if (catMatch) {
        if (!resolvedCatIds.includes(catMatch.id)) resolvedCatIds.push(catMatch.id);
      } else {
        const used = new Set(refTables.categories.map((c) => c.id));
        const customOrderedCats = isRefTableCustomOrdered(refTables.categories);
        const createdCat: RefTableItem = {
          id: catHint.startsWith('cat_') && !used.has(catHint) ? catHint : sanitizeRefItemId('cat', catHint, used),
          nom: catHint.startsWith('cat_') ? catHint.slice(4).replace(/_/g, ' ') : catHint,
          couleur: '#64748b',
          ordre: refTables.categories.length + 1,
          ...(customOrderedCats ? { customOrder: true } : {}),
        };
        refTables.categories.push(createdCat);
        if (!customOrderedCats) {
          refTables.categories = sortRefTableItemsAlphabetically(refTables.categories);
        }
        if (!resolvedCatIds.includes(createdCat.id)) resolvedCatIds.push(createdCat.id);
      }
    }

    const rawParent =
      typeof rawElement.parentId === 'number' && Number.isFinite(rawElement.parentId) && rawElement.parentId > 0
        ? Math.trunc(rawElement.parentId)
        : null;

    const cleanedCopy: Record<string, unknown> = { ...(rawElement as unknown as Record<string, unknown>) };
    delete cleanedCopy.periode;
    delete cleanedCopy.periodiciteId;

    if (refTables.etats !== undefined) {
      const etatsList = refTables.etats;
      const cleanEtatId = typeof rawElement.etatId === 'string' ? rawElement.etatId.trim() : '';
      const cleanEtatNom = typeof rawElement.etat === 'string' ? rawElement.etat.replace(/\s+/g, ' ').trim() : '';
      let matchedEtat: RefTableItem | undefined;
      if (cleanEtatId) {
        matchedEtat = etatsList.find((it) => it.id === cleanEtatId);
      }
      if (!matchedEtat && cleanEtatNom) {
        const targetKey = normRefLookupKey(cleanEtatNom);
        matchedEtat = etatsList.find((it) => normRefLookupKey(it.nom) === targetKey);
      }
      if (!matchedEtat && !specFromNom) {
        const legacyStatutId = typeof rawElement.statutId === 'string' ? rawElement.statutId.trim() : '';
        const legacyStatutNom = typeof rawElement.statut === 'string' ? rawElement.statut.replace(/\s+/g, ' ').trim() : '';
        if (legacyStatutId && !specFromId) {
          matchedEtat = etatsList.find((it) => it.id === legacyStatutId);
        }
        if (!matchedEtat && legacyStatutNom) {
          const legacyKey = normRefLookupKey(legacyStatutNom);
          matchedEtat = etatsList.find((it) => normRefLookupKey(it.nom) === legacyKey);
        }
      }
      if (matchedEtat) {
        cleanedCopy.etatId = matchedEtat.id;
        cleanedCopy.etat = matchedEtat.nom;
      } else {
        delete cleanedCopy.etat;
        if (rawElement.etatId !== null) {
          delete cleanedCopy.etatId;
        }
      }
    } else if (hasParametresContext) {
      delete cleanedCopy.etat;
      delete cleanedCopy.etatId;
    }

    return {
      ...(cleanedCopy as unknown as AgendaElement),
      prioriteId: prioItem.id,
      priorite: prioItem.nom,
      statutId: statItem.id,
      statut: statItem.nom,
      recursif: recCfg.recurrence_unit !== 'aucune',
      recurrence_unit: recCfg.recurrence_unit,
      recurrence_frequency: recCfg.recurrence_frequency,
      recurrence_interval: recCfg.recurrence_interval,
      recurrence_days_of_week: recCfg.recurrence_days_of_week,
      recurrence_weeks_of_month: recCfg.recurrence_weeks_of_month,
      recurrence_week_days_map: recCfg.recurrence_week_days_map,
      recurrence_months: recCfg.recurrence_months,
      categorieId: resolvedCatIds[0] || null,
      categoryIds: resolvedCatIds,
      parentId: rawParent && rawParent !== rawElement.id_element ? rawParent : null,
    };
  });

  return { refTables, elements: normalizedElements, resolvedEnabledModules, migratedCustomEtats };
}

/**
 * Migration rétrocompatible des anciens agendas lors du passage aux 7 Statuts système verrouillés
 * et au module indépendant « États personnalisés » (`etats_personnalises`).
 */
export function migrateLegacyAgendaStatusesAndModules(
  rawRefTables?: Partial<AgendaReferenceTables> | null,
  rawElements?: AgendaElement[] | null,
  rawParametres?: Partial<Parametres> | null
): MigrateLegacyAgendaStatusesResult {
  const synced = synchronizeRefTablesAndElementsInternal(
    rawRefTables,
    rawElements,
    rawParametres,
    true
  );
  const nextParametres: Parametres = {
    ...(rawParametres || {}),
    enabled_modules: synced.resolvedEnabledModules,
  } as Parametres;
  if (!synced.resolvedEnabledModules.includes('etats_personnalises')) {
    delete nextParametres.etats_template_id;
  }
  return {
    refTables: synced.refTables,
    elements: synced.elements,
    parametres: nextParametres,
    migratedCustomEtats: synced.migratedCustomEtats,
  };
}

/**
 * Initialise et synchronise les tables de référence dynamiques
 * (`priorites`, `statuts` verrouillés, `categories`, et `etats` si actif) avec les éléments d'un agenda.
 */
export function ensureReferenceTablesForElements(
  rawRefTables?: Partial<AgendaReferenceTables> | null,
  elements?: AgendaElement[] | null,
  options?: { parametres?: Partial<Parametres> | null }
): { refTables: AgendaReferenceTables; elements: AgendaElement[] } {
  const synced = synchronizeRefTablesAndElementsInternal(
    rawRefTables,
    elements,
    options?.parametres,
    options !== undefined && options.parametres !== undefined
  );
  return { refTables: synced.refTables, elements: synced.elements };
}

export function resolveRefItemForElement(
  refTables: Partial<AgendaReferenceTables> | undefined,
  kind: ExtendedRefTableKind,
  element: Partial<AgendaElement>
): RefTableItem | null {
  const list = refTables?.[kind] || [];
  if (list.length === 0) return null;
  if (kind === 'priorites') {
    return (
      list.find((it) => (element.prioriteId && it.id === element.prioriteId) || it.nom === element.priorite) || null
    );
  }
  if (kind === 'statuts') {
    return list.find((it) => (element.statutId && it.id === element.statutId) || it.nom === element.statut) || null;
  }
  if (kind === 'etats') {
    return (
      list.find((it) => (element.etatId && it.id === element.etatId) || (element.etat && it.nom === element.etat)) ||
      null
    );
  }
  const catIds = getElementCategoryIds(element as Pick<AgendaElement, 'categorieId' | 'categoryIds'>);
  if (catIds.length === 0) return null;
  return list.find((it) => it.id === catIds[0]) || null;
}

export function getEffectiveStatusSystemCode(
  element: Partial<AgendaElement>,
  refTables?: Partial<AgendaReferenceTables>
): string {
  const matched = resolveRefItemForElement(refTables, 'statuts', element);
  if (matched?.systemCode) return matched.systemCode;
  const norm = String(element.statut || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (norm === 'nouveau') return 'nouveau';
  if (norm === 'termine' || norm === 'terminee') return 'termine';
  if (norm === 'supprime' || norm === 'supprimee') return 'supprime';
  if (norm === 'en attente') return 'en_attente';
  if (norm === 'blocage' || norm === 'bloque' || norm === 'bloquee') return 'blocage';
  if (norm === 'reporte' || norm === 'reportee') return 'reporte';
  return 'active';
}

export function getEffectivePrioritySystemCode(
  element: Partial<AgendaElement>,
  refTables?: Partial<AgendaReferenceTables>
): string {
  const matched = resolveRefItemForElement(refTables, 'priorites', element);
  if (matched?.systemCode) return matched.systemCode;
  const norm = String(element.priorite || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (norm === 'super critique' || norm === 'super_critique') return 'super_critique';
  if (norm === 'urgent') return 'urgent';
  if (norm === 'important') return 'important';
  return 'normale';
}

export function normalizeRecurrenceUnit(
  raw: unknown,
  fallback: RecurrenceUnit = DEFAULT_RECURRENCE_UNIT
): RecurrenceUnit {
  if (raw === undefined || raw === null) return fallback;
  const cleaned = String(raw)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!cleaned) return fallback;
  if ((ALL_RECURRENCE_UNITS as readonly string[]).includes(cleaned)) {
    return cleaned as RecurrenceUnit;
  }
  if (cleaned === 'unique' || cleaned === 'ponctuel' || cleaned === 'none' || cleaned === 'non') {
    return 'aucune';
  }
  if (cleaned === 'quotidien' || cleaned === 'jours' || cleaned === 'daily' || cleaned === 'day') {
    return 'jour';
  }
  if (cleaned === 'hebdomadaire' || cleaned === 'semaines' || cleaned === 'weekly' || cleaned === 'week') {
    return 'semaine';
  }
  if (cleaned === 'mensuel' || cleaned === 'monthly' || cleaned === 'month') {
    return 'mois';
  }
  if (cleaned === 'annuel' || cleaned === 'annees' || cleaned === 'ans' || cleaned === 'yearly' || cleaned === 'year') {
    return 'annee';
  }
  return fallback;
}

export function normalizePositiveRecurrenceInt(
  raw: unknown,
  fallback: number = DEFAULT_RECURRENCE_FREQUENCY
): number {
  const safeFallback = Math.min(999, Math.max(1, Math.trunc(Number(fallback) || 1)));
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return safeFallback;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) {
    return safeFallback;
  }
  return Math.min(999, Math.max(1, Math.trunc(num)));
}

export function normalizeRecurrenceHorizonMonths(
  raw: unknown,
  fallback: number = DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
): number {
  const safeFallback = Math.min(
    MAX_RECURRENCE_PROJECTION_HORIZON_MONTHS,
    Math.max(MIN_RECURRENCE_PROJECTION_HORIZON_MONTHS, Math.trunc(Number(fallback) || DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS))
  );
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return safeFallback;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return safeFallback;
  }
  return Math.min(
    MAX_RECURRENCE_PROJECTION_HORIZON_MONTHS,
    Math.max(MIN_RECURRENCE_PROJECTION_HORIZON_MONTHS, Math.trunc(num))
  );
}

const FRENCH_WEEKDAY_TOKEN_TO_ISO: Record<string, IsoWeekdayNumber> = {
  lundi: 1,
  lun: 1,
  monday: 1,
  mardi: 2,
  mar: 2,
  tuesday: 2,
  mercredi: 3,
  mer: 3,
  wednesday: 3,
  jeudi: 4,
  jeu: 4,
  thursday: 4,
  vendredi: 5,
  ven: 5,
  friday: 5,
  samedi: 6,
  sam: 6,
  saturday: 6,
  dimanche: 7,
  dim: 7,
  sunday: 7,
};

function extractScalarTokens(raw: unknown): unknown[] {
  if (raw === undefined || raw === null || raw === '') return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'number') return [raw];
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // fallback to split
      }
    }
    return trimmed.split(/[;,|\s]+/).filter(Boolean);
  }
  return [];
}

export function normalizeIsoWeekdayList(raw: unknown): IsoWeekdayNumber[] {
  const set = new Set<IsoWeekdayNumber>();
  for (const item of extractScalarTokens(raw)) {
    const num = Number(item);
    if (Number.isFinite(num) && num >= 1 && num <= 7) {
      set.add(Math.trunc(num) as IsoWeekdayNumber);
      continue;
    }
    const clean = String(item ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const mapped = FRENCH_WEEKDAY_TOKEN_TO_ISO[clean];
    if (mapped) set.add(mapped);
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function normalizeWeeksOfMonthList(raw: unknown): WeekOfMonthNumber[] {
  const set = new Set<WeekOfMonthNumber>();
  for (const item of extractScalarTokens(raw)) {
    const num = Number(item);
    if (Number.isFinite(num) && num >= 1 && num <= 5) {
      set.add(Math.trunc(num) as WeekOfMonthNumber);
      continue;
    }
    const clean = String(item ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (clean === 'derniere' || clean === 'dernier' || clean === 'last' || clean === '5e') {
      set.add(5);
    } else if (/^[1-5](?:re|er|e|eme)?$/.test(clean)) {
      set.add(Number(clean[0]) as WeekOfMonthNumber);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function normalizeMonthsList(raw: unknown): MonthNumber[] {
  const set = new Set<MonthNumber>();
  for (const item of extractScalarTokens(raw)) {
    const num = Number(item);
    if (Number.isFinite(num) && num >= 1 && num <= 12) {
      set.add(Math.trunc(num) as MonthNumber);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function normalizeRecurrenceWeekDaysMap(raw: unknown): RecurrenceWeekDaysMap {
  if (!raw) return {};
  let candidate: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || !trimmed.startsWith('{')) return {};
    try {
      candidate = JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return {};
  }
  const out: RecurrenceWeekDaysMap = {};
  for (const [k, v] of Object.entries(candidate as Record<string, unknown>)) {
    const keyStr = String(k || '').trim();
    const mwMatch = /^(\d{1,2}):(\d)$/.exec(keyStr);
    if (mwMatch) {
      const m = Math.trunc(Number(mwMatch[1]));
      const wk = Math.trunc(Number(mwMatch[2]));
      if (m >= 1 && m <= 12 && wk >= 1 && wk <= 5) {
        const days = normalizeIsoWeekdayList(v);
        if (days.length > 0) {
          out[`${m}:${wk}`] = days;
        }
      }
      continue;
    }
    const wk = Math.trunc(Number(keyStr));
    if (!Number.isFinite(wk) || wk < 1 || wk > 5) continue;
    const days = normalizeIsoWeekdayList(v);
    if (days.length > 0) {
      out[String(wk)] = days;
    }
  }
  return out;
}

export function normalizeElementRecurrenceConfig(
  element: Partial<AgendaElement> | null | undefined
): {
  recurrence_unit: RecurrenceUnit;
  recurrence_frequency: number;
  recurrence_interval: number;
  recurrence_days_of_week: IsoWeekdayNumber[];
  recurrence_weeks_of_month: WeekOfMonthNumber[];
  recurrence_week_days_map: RecurrenceWeekDaysMap;
  recurrence_months: MonthNumber[];
} {
  if (!element) {
    return {
      recurrence_unit: 'aucune',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recurrence_days_of_week: [],
      recurrence_weeks_of_month: [],
      recurrence_week_days_map: {},
      recurrence_months: [],
    };
  }

  const rawRec = element as unknown as Record<string, unknown>;
  const isExplicitlyNonRecurring =
    element.recursif === false ||
    rawRec.recursif === 'false' ||
    rawRec.recursif === 0 ||
    rawRec.recursif === '0';

  if (isExplicitlyNonRecurring) {
    return {
      recurrence_unit: 'aucune',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recurrence_days_of_week: [],
      recurrence_weeks_of_month: [],
      recurrence_week_days_map: {},
      recurrence_months: [],
    };
  }

  const hasExplicitUnit =
    element.recurrence_unit !== undefined &&
    element.recurrence_unit !== null &&
    String(element.recurrence_unit).trim() !== '';

  let unit: RecurrenceUnit = 'aucune';
  let fallbackInterval = DEFAULT_RECURRENCE_INTERVAL;
  if (hasExplicitUnit) {
    unit = normalizeRecurrenceUnit(element.recurrence_unit, 'aucune');
  } else {
    const legacyConverted = convertRemovedPeriodTokenToRecurrence(
      rawRec.periode,
      rawRec.periodiciteId,
      rawRec.recursif
    );
    unit = legacyConverted.unit;
    fallbackInterval = legacyConverted.interval;
  }

  if (unit === 'aucune') {
    return {
      recurrence_unit: 'aucune',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recurrence_days_of_week: [],
      recurrence_weeks_of_month: [],
      recurrence_week_days_map: {},
      recurrence_months: [],
    };
  }

  const frequency = normalizePositiveRecurrenceInt(
    element.recurrence_frequency,
    DEFAULT_RECURRENCE_FREQUENCY
  );
  const interval = normalizePositiveRecurrenceInt(
    element.recurrence_interval,
    fallbackInterval
  );

  if (unit === 'jour') {
    return {
      recurrence_unit: 'jour',
      recurrence_frequency: frequency,
      recurrence_interval: interval,
      recurrence_days_of_week: [],
      recurrence_weeks_of_month: [],
      recurrence_week_days_map: {},
      recurrence_months: [],
    };
  }

  if (unit === 'semaine') {
    return {
      recurrence_unit: 'semaine',
      recurrence_frequency: frequency,
      recurrence_interval: interval,
      recurrence_days_of_week: normalizeIsoWeekdayList(element.recurrence_days_of_week),
      recurrence_weeks_of_month: [],
      recurrence_week_days_map: {},
      recurrence_months: [],
    };
  }

  let weeks = normalizeWeeksOfMonthList(element.recurrence_weeks_of_month);
  const rawMap = normalizeRecurrenceWeekDaysMap(element.recurrence_week_days_map);
  const months = unit === 'annee' ? normalizeMonthsList(element.recurrence_months) : [];
  if (unit === 'annee' && weeks.length === 0) {
    const inferredWeeks: number[] = [];
    for (const k of Object.keys(rawMap)) {
      const m = /^(\d{1,2}):(\d)$/.exec(k);
      if (m) inferredWeeks.push(Number(m[2]));
    }
    if (inferredWeeks.length > 0) {
      weeks = normalizeWeeksOfMonthList(inferredWeeks);
    }
  }
  const filteredMap: RecurrenceWeekDaysMap = {};
  if (weeks.length > 0) {
    for (const w of weeks) {
      const k = String(w);
      if (rawMap[k] && rawMap[k].length > 0) {
        filteredMap[k] = rawMap[k];
      }
      if (unit === 'annee') {
        for (const [rk, rv] of Object.entries(rawMap)) {
          if (rk.endsWith(`:${w}`) && rv && rv.length > 0) {
            const mPart = Number(rk.split(':')[0]);
            if (months.length === 0 || months.includes(mPart as MonthNumber)) {
              filteredMap[rk] = rv;
            }
          }
        }
      }
    }
  }
  const days = weeks.length > 0 ? [] : normalizeIsoWeekdayList(element.recurrence_days_of_week);

  if (unit === 'mois') {
    return {
      recurrence_unit: 'mois',
      recurrence_frequency: frequency,
      recurrence_interval: interval,
      recurrence_days_of_week: days,
      recurrence_weeks_of_month: weeks,
      recurrence_week_days_map: filteredMap,
      recurrence_months: [],
    };
  }

  return {
    recurrence_unit: 'annee',
    recurrence_frequency: frequency,
    recurrence_interval: interval,
    recurrence_days_of_week: days,
    recurrence_weeks_of_month: weeks,
    recurrence_week_days_map: filteredMap,
    recurrence_months: months,
  };
}

export function resetElementRecurrenceToNone(
  element: AgendaElement
): AgendaElement {
  const cleaned: Record<string, unknown> = { ...(element as unknown as Record<string, unknown>) };
  delete cleaned.periode;
  delete cleaned.periodiciteId;
  return {
    ...(cleaned as unknown as AgendaElement),
    recursif: false,
    recurrence_unit: 'aucune',
    recurrence_frequency: 1,
    recurrence_interval: 1,
    recurrence_days_of_week: [],
    recurrence_weeks_of_month: [],
    recurrence_week_days_map: {},
    recurrence_months: [],
  };
}

export function countElementsUsingRefItem(
  elements: AgendaElement[],
  kind: ExtendedRefTableKind,
  itemId: string,
  itemNom?: string
): number {
  let count = 0;
  for (const t of elements || []) {
    if (!t || t.isVirtualRecurrence) continue;
    if (kind === 'priorites' && (t.prioriteId === itemId || (itemNom && t.priorite === itemNom))) count++;
    else if (kind === 'statuts' && (t.statutId === itemId || (itemNom && t.statut === itemNom))) count++;
    else if (kind === 'etats' && (t.etatId === itemId || (itemNom && t.etat === itemNom))) count++;
    else if (kind === 'categories' && getElementCategoryIds(t).includes(itemId)) count++;
  }
  return count;
}

export function updateReferenceTableItemAndSyncElements(
  refTables: AgendaReferenceTables,
  elements: AgendaElement[],
  kind: ExtendedRefTableKind,
  itemInput: { id?: string; nom: string; couleur: string; systemCode?: string }
): { refTables: AgendaReferenceTables; elements: AgendaElement[]; item: RefTableItem; updatedElementCount: number } {
  const prefixMap: Record<ExtendedRefTableKind, string> = {
    priorites: 'prio',
    statuts: 'stat',
    categories: 'cat',
    etats: 'etat',
  };
  const cleanNom = String(itemInput.nom || '').trim();
  if (!cleanNom) {
    throw new Error('Le libellé ne peut pas être vide.');
  }
  const cleanCouleur = normalizeHexColor(itemInput.couleur, '#64748b');
  const nextList = [...((refTables[kind] || []) as RefTableItem[]).map((it) => ({ ...it }))];
  const customOrdered = isRefTableCustomOrdered(nextList);
  const existingIdx = itemInput.id ? nextList.findIndex((it) => it.id === itemInput.id) : -1;

  let savedItem: RefTableItem;
  let previousNom = '';
  if (kind === 'statuts') {
    if (existingIdx === -1) {
      throw new Error(
        'Les 7 statuts système sont verrouillés : impossible d’ajouter un statut libre. Utilisez le module États personnalisés.'
      );
    }
    const existingItem = nextList[existingIdx];
    previousNom = existingItem.nom;
    const spec = getSystemLockedStatusSpec(existingItem);
    if (!spec) {
      throw new Error('Statut système invalide ou non reconnu.');
    }
    const inputSpec = getSystemLockedStatusSpec(cleanNom);
    if (cleanNom !== spec.nom && (!inputSpec || inputSpec.systemCode !== spec.systemCode)) {
      throw new Error(`Le statut système « ${spec.nom} » est verrouillé et ne peut pas être renommé.`);
    }
    savedItem = {
      ...existingItem,
      id: spec.id,
      nom: spec.nom,
      couleur: cleanCouleur,
      systemCode: spec.systemCode,
      ...(customOrdered ? { customOrder: true } : {}),
    };
    nextList[existingIdx] = savedItem;
  } else if (existingIdx !== -1) {
    previousNom = nextList[existingIdx].nom;
    savedItem = {
      ...nextList[existingIdx],
      nom: cleanNom,
      couleur: cleanCouleur,
      ...(kind !== 'etats' && itemInput.systemCode ? { systemCode: itemInput.systemCode } : {}),
      ...(customOrdered ? { customOrder: true } : {}),
    };
    nextList[existingIdx] = savedItem;
  } else {
    const usedIds = new Set(nextList.map((it) => it.id));
    const newId =
      itemInput.id && !usedIds.has(itemInput.id)
        ? itemInput.id
        : sanitizeRefItemId(prefixMap[kind], cleanNom, usedIds);
    savedItem = {
      id: newId,
      nom: cleanNom,
      couleur: cleanCouleur,
      ...(kind !== 'etats' && itemInput.systemCode ? { systemCode: itemInput.systemCode } : {}),
      ordre: nextList.length + 1,
      ...(customOrdered ? { customOrder: true } : {}),
    };
    nextList.push(savedItem);
  }

  const orderedList: RefTableItem[] = customOrdered
    ? nextList.map((it, idx) => ({ ...it, ordre: idx + 1, customOrder: true }))
    : sortRefTableItemsAlphabetically(nextList);
  const finalSavedItem = orderedList.find((it) => it.id === savedItem.id) || savedItem;

  let updatedElementCount = 0;
  const nextElements = (elements || []).map((t) => {
    if (!t || t.isVirtualRecurrence) return t;
    if (kind === 'priorites' && (t.prioriteId === finalSavedItem.id || (previousNom && t.priorite === previousNom))) {
      updatedElementCount++;
      return { ...t, prioriteId: finalSavedItem.id, priorite: finalSavedItem.nom };
    }
    if (kind === 'statuts' && (t.statutId === finalSavedItem.id || (previousNom && t.statut === previousNom))) {
      updatedElementCount++;
      return { ...t, statutId: finalSavedItem.id, statut: finalSavedItem.nom };
    }
    if (kind === 'etats' && (t.etatId === finalSavedItem.id || (previousNom && t.etat === previousNom))) {
      updatedElementCount++;
      return { ...t, etatId: finalSavedItem.id, etat: finalSavedItem.nom };
    }
    return t;
  });

  return {
    refTables: {
      ...refTables,
      [kind]: orderedList,
    },
    elements: nextElements,
    item: finalSavedItem,
    updatedElementCount,
  };
}

export function deleteReferenceTableItemWithReassignment(
  refTables: AgendaReferenceTables,
  elements: AgendaElement[],
  kind: ExtendedRefTableKind,
  itemId: string,
  fallbackItemId?: string | null
): {
  ok: boolean;
  reason?: string;
  refTables: AgendaReferenceTables;
  elements: AgendaElement[];
  reassignedElementCount: number;
} {
  const list = (refTables[kind] || []) as RefTableItem[];
  const targetIdx = list.findIndex((it) => it.id === itemId);
  if (kind === 'statuts') {
    if (targetIdx === -1) {
      if (isSystemLockedStatusItem(itemId)) {
        return { ok: false, reason: 'system-status-locked', refTables, elements, reassignedElementCount: 0 };
      }
      return { ok: false, reason: 'not-found', refTables, elements, reassignedElementCount: 0 };
    }
    if (isSystemLockedStatusItem(list[targetIdx]) || isSystemLockedStatusItem(itemId)) {
      return { ok: false, reason: 'system-status-locked', refTables, elements, reassignedElementCount: 0 };
    }
  }
  if (targetIdx === -1) {
    return { ok: false, reason: 'not-found', refTables, elements, reassignedElementCount: 0 };
  }
  if (kind !== 'categories' && kind !== 'etats' && list.length <= 1) {
    return { ok: false, reason: 'last-item-protected', refTables, elements, reassignedElementCount: 0 };
  }
  const targetItem = list[targetIdx];
  const customOrdered = isRefTableCustomOrdered(list);
  const rawRemaining = list.filter((it) => it.id !== itemId);
  const remaining = customOrdered
    ? rawRemaining.map((it, idx) => ({ ...it, ordre: idx + 1, customOrder: true }))
    : sortRefTableItemsAlphabetically(rawRemaining);

  let fallbackItem: RefTableItem | null = null;
  if (kind !== 'categories' && kind !== 'etats') {
    fallbackItem =
      (fallbackItemId ? remaining.find((it) => it.id === fallbackItemId) : null) || remaining[0] || null;
  } else if (fallbackItemId) {
    fallbackItem = remaining.find((it) => it.id === fallbackItemId) || null;
  }

  let reassignedElementCount = 0;
  const nextElements = (elements || []).map((t) => {
    if (!t || t.isVirtualRecurrence) return t;
    if (kind === 'categories') {
      const currentCatIds = getElementCategoryIds(t);
      if (currentCatIds.includes(itemId)) {
        reassignedElementCount++;
        let nextCatIds: string[];
        if (fallbackItem) {
          nextCatIds = currentCatIds.map((c) => (c === itemId ? fallbackItem!.id : c));
          nextCatIds = Array.from(new Set(nextCatIds));
        } else {
          nextCatIds = currentCatIds.filter((c) => c !== itemId);
        }
        return {
          ...t,
          categoryIds: nextCatIds,
          categorieId: nextCatIds[0] || null,
        };
      }
    }
    if (kind === 'etats' && (t.etatId === itemId || (targetItem.nom && t.etat === targetItem.nom))) {
      reassignedElementCount++;
      if (fallbackItem) {
        return { ...t, etatId: fallbackItem.id, etat: fallbackItem.nom };
      }
      const nextEl: AgendaElement = { ...t, etatId: null };
      delete nextEl.etat;
      return nextEl;
    }
    if (kind === 'priorites' && (t.prioriteId === itemId || t.priorite === targetItem.nom) && fallbackItem) {
      reassignedElementCount++;
      return { ...t, prioriteId: fallbackItem.id, priorite: fallbackItem.nom };
    }
    if (kind === 'statuts' && (t.statutId === itemId || t.statut === targetItem.nom) && fallbackItem) {
      reassignedElementCount++;
      return { ...t, statutId: fallbackItem.id, statut: fallbackItem.nom };
    }
    return t;
  });

  return {
    ok: true,
    refTables: {
      ...refTables,
      [kind]: remaining,
    },
    elements: nextElements,
    reassignedElementCount,
  };
}

/**
 * Garantit qu'une liste d'acteurs (`personnes`) contient uniquement des identifiants entiers `>= 1` uniques,
 * des champs normalisés conformes au schéma relationnel autonome, et au moins un acteur par défaut (`id_personne >= 1`)
 * afin que la clé étrangère obligatoire `AgendaElement.id_responsable` soit toujours valide.
 */
export function ensureValidPersonnesList(rawPersonnes?: ReadonlyArray<Partial<Personne>> | null): Personne[] {
  const byId = new Map<number, Personne>();
  if (Array.isArray(rawPersonnes)) {
    for (const raw of rawPersonnes) {
      if (!raw || typeof raw !== 'object') continue;
      const numericId = Math.trunc(Number(raw.id_personne));
      if (!Number.isFinite(numericId) || numericId < 1 || byId.has(numericId)) continue;
      const medias = normalizeMediaList(raw.medias, raw.photo);
      const photo = getPrimaryPhotoFromMedias(medias, raw.photo);
      const prenom = String(raw.prenom || '').trim() || 'Contact';
      const role = String(raw.role || '').trim() || 'Contact';
      const cleanUid = normalizeItemUid(raw.uid);
      const cleanUpdatedAt =
        typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? raw.updatedAt.trim() : undefined;
      byId.set(numericId, {
        id_personne: numericId,
        type_acteur: raw.type_acteur === 1 ? 1 : 2,
        prenom,
        nom: raw.nom ? String(raw.nom).trim() : '',
        entreprise: raw.entreprise ? String(raw.entreprise).trim() : '',
        fonction: raw.fonction ? String(raw.fonction).trim() : '',
        role,
        departement: raw.departement ? String(raw.departement).trim() : '',
        email: raw.email ? String(raw.email).trim() : '',
        tel_gsm: raw.tel_gsm ? String(raw.tel_gsm).trim() : '',
        photo,
        ...(medias.length > 0 ? { medias } : {}),
        ...(cleanUpdatedAt ? { updatedAt: cleanUpdatedAt } : {}),
        ...(cleanUid ? { uid: cleanUid } : {}),
      });
    }
  }
  if (byId.size === 0) {
    return [
      {
        id_personne: 1,
        type_acteur: 2,
        prenom: 'Utilisateur',
        nom: '',
        entreprise: '',
        fonction: '',
        role: 'Responsable',
        departement: '',
        email: '',
        tel_gsm: '',
        photo: '',
      },
    ];
  }
  return Array.from(byId.values()).sort((a, b) => a.id_personne - b.id_personne);
}

export interface DeletePersonneResult {
  ok: boolean;
  reason?: 'not_found' | 'last_person';
  message: string;
  personnes: Personne[];
  elements: AgendaElement[];
  reassignedResponsibleCount: number;
  clearedOptionalRefsCount: number;
  fallbackPersonId: number;
}

/**
 * Supprime un acteur (`personne`) tout en préservant l'intégrité référentielle complète avec `elements` :
 * - Interdit la suppression du tout dernier acteur de l'agenda (car `id_responsable >= 1` est requis sur chaque élément).
 * - Réaffecte automatiquement `id_responsable` vers un acteur restant valide (`preferredFallbackId` ou le premier acteur restant).
 * - Nettoie à `null` toutes les clés étrangères optionnelles (`id_demandeur`, `id_executant`, `id_fournisseur`, `id_sous_traitant`)
 *   pointant vers l'acteur supprimé ou vers un identifiant inexistant.
 */
export function deletePersonneWithReassignment(
  personnes: readonly Personne[],
  elements: readonly AgendaElement[],
  deletedPersonId: number,
  preferredFallbackId?: number
): DeletePersonneResult {
  const normalizedPeople = ensureValidPersonnesList(personnes);
  const targetId = Math.trunc(Number(deletedPersonId));
  if (!Number.isFinite(targetId) || targetId < 1 || !normalizedPeople.some((p) => p.id_personne === targetId)) {
    return {
      ok: false,
      reason: 'not_found',
      message: 'Acteur introuvable.',
      personnes: normalizedPeople,
      elements: (elements || []).map((t) => ({ ...t })),
      reassignedResponsibleCount: 0,
      clearedOptionalRefsCount: 0,
      fallbackPersonId: normalizedPeople[0].id_personne,
    };
  }

  if (normalizedPeople.length <= 1) {
    return {
      ok: false,
      reason: 'last_person',
      message:
        'Impossible de supprimer le dernier acteur de l’agenda : au moins un responsable doit exister pour les éléments.',
      personnes: normalizedPeople,
      elements: (elements || []).map((t) => ({ ...t })),
      reassignedResponsibleCount: 0,
      clearedOptionalRefsCount: 0,
      fallbackPersonId: normalizedPeople[0].id_personne,
    };
  }

  const remainingPeople = normalizedPeople.filter((p) => p.id_personne !== targetId);
  const validIds = new Set<number>(remainingPeople.map((p) => p.id_personne));
  const fallbackPersonId =
    typeof preferredFallbackId === 'number' && validIds.has(Math.trunc(preferredFallbackId))
      ? Math.trunc(preferredFallbackId)
      : remainingPeople[0].id_personne;

  let reassignedResponsibleCount = 0;
  let clearedOptionalRefsCount = 0;

  const updatedElements = (elements || []).map((rawElement) => {
    const next: AgendaElement = { ...rawElement };
    const respId = Math.trunc(Number(next.id_responsable));
    if (!Number.isFinite(respId) || !validIds.has(respId)) {
      if (respId === targetId || !validIds.has(respId)) {
        reassignedResponsibleCount++;
      }
      next.id_responsable = fallbackPersonId;
    } else {
      next.id_responsable = respId;
    }

    const cleanOptFk = (val: number | null | undefined): number | null => {
      if (val === null || val === undefined) return null;
      const n = Math.trunc(Number(val));
      if (!Number.isFinite(n) || n < 1 || !validIds.has(n)) {
        clearedOptionalRefsCount++;
        return null;
      }
      return n;
    };

    next.id_demandeur = cleanOptFk(next.id_demandeur);
    next.id_executant = cleanOptFk(next.id_executant);
    next.id_fournisseur = cleanOptFk(next.id_fournisseur);
    next.id_sous_traitant = cleanOptFk(next.id_sous_traitant);
    return next;
  });

  return {
    ok: true,
    message: '',
    personnes: remainingPeople,
    elements: updatedElements,
    reassignedResponsibleCount,
    clearedOptionalRefsCount,
    fallbackPersonId,
  };
}

export interface SanitizedAgendaIntegrityResult {
  personnes: Personne[];
  elements: AgendaElement[];
  refTables: AgendaReferenceTables;
  repairedPersonRefs: number;
  repairedParentRefs: number;
}

/**
 * Vérifie et répare de manière idempotente la cohérence relationnelle complète entre toutes les tables d'un agenda :
 * 1. `personnes` : identifiants entiers >= 1 uniques + au moins un acteur valide.
 * 2. `ref_tables` (`priorites`, `statuts`, `categories`) <-> `elements` : cohérence bidirectionnelle IDs/libellés.
 * 3. `elements` -> `personnes` : réaffectation de `id_responsable` orphelin et remise à `null` des 4 acteurs secondaires orphelins.
 * 4. `elements` -> `elements` : nettoyage des `parentId` et `id_element_parent` orphelins, auto-référencés ou cycliques (`A -> B -> A`).
 */
export function sanitizeAgendaRelationalIntegrity(input: {
  parametres?: Parametres | null;
  personnes?: readonly Personne[] | null;
  elements?: readonly AgendaElement[] | null;
  refTables?: Partial<AgendaReferenceTables> | null;
}): SanitizedAgendaIntegrityResult {
  const personnes = ensureValidPersonnesList(input.personnes);
  const validPersonIds = new Set<number>(personnes.map((p) => p.id_personne));
  const fallbackPersonId = personnes[0].id_personne;

  const realElementsRaw = Array.isArray(input.elements)
    ? input.elements
        .filter((t) => Boolean(t) && !t.isVirtualRecurrence && Number(t.id_element) >= 1)
        .map((t) => {
          const medias = normalizeMediaList(t.medias, t.photo);
          const photo = getPrimaryPhotoFromMedias(medias, t.photo);
          const next: AgendaElement = {
            ...t,
            id_element: Math.trunc(Number(t.id_element)),
            ...(photo ? { photo } : {}),
            ...(medias.length > 0 ? { medias } : {}),
          };
          if (!photo) {
            delete next.photo;
          }
          if (medias.length === 0) {
            delete next.medias;
          }
          return next;
        })
    : [];

  const dedupedElements = deduplicateElements(realElementsRaw);
  const syncedRefs = ensureReferenceTablesForElements(
    input.refTables ?? undefined,
    dedupedElements,
    input.parametres !== undefined ? { parametres: input.parametres } : undefined
  );
  const validElementIds = new Set<number>(syncedRefs.elements.map((t) => t.id_element));

  let repairedPersonRefs = 0;
  let repairedParentRefs = 0;

  const fkCleanedElements: AgendaElement[] = syncedRefs.elements.map((t) => {
    const next: AgendaElement = { ...t };

    const respId = Math.trunc(Number(next.id_responsable));
    if (!Number.isFinite(respId) || respId < 1 || !validPersonIds.has(respId)) {
      repairedPersonRefs++;
      next.id_responsable = fallbackPersonId;
    } else {
      next.id_responsable = respId;
    }

    const cleanOptPerson = (val: number | null | undefined): number | null => {
      if (val === null || val === undefined) return null;
      const n = Math.trunc(Number(val));
      if (!Number.isFinite(n) || n < 1 || !validPersonIds.has(n)) {
        repairedPersonRefs++;
        return null;
      }
      return n;
    };

    next.id_demandeur = cleanOptPerson(next.id_demandeur);
    next.id_executant = cleanOptPerson(next.id_executant);
    next.id_fournisseur = cleanOptPerson(next.id_fournisseur);
    next.id_sous_traitant = cleanOptPerson(next.id_sous_traitant);

    if (next.parentId !== null && next.parentId !== undefined) {
      const pId = Math.trunc(Number(next.parentId));
      if (!Number.isFinite(pId) || pId < 1 || pId === next.id_element || !validElementIds.has(pId)) {
        repairedParentRefs++;
        next.parentId = null;
      } else {
        next.parentId = pId;
      }
    } else {
      next.parentId = null;
    }

    const resolvedRecParent = getRecurrenceExceptionParentId(next);
    const resolvedOriginDate = getRecurrenceExceptionOriginDate(next);
    delete next.recurrence_source_parent_id;
    delete next.recurrence_origin_date;

    if (resolvedRecParent !== null) {
      if (resolvedRecParent === next.id_element || !validElementIds.has(resolvedRecParent)) {
        repairedParentRefs++;
        next.id_element_parent = null;
        delete next.date_exception_source;
        delete next.exception_occurrence_index;
      } else {
        next.id_element_parent = resolvedRecParent;
        if (resolvedOriginDate) {
          next.date_exception_source = resolvedOriginDate;
        } else {
          delete next.date_exception_source;
          delete next.exception_occurrence_index;
        }
      }
    } else {
      next.id_element_parent = null;
      delete next.date_exception_source;
      delete next.exception_occurrence_index;
    }

    if (Array.isArray(next.recurrence_exceptions)) {
      const cleanedExc: RecurrenceExceptionEntry[] = [];
      const seenSlots = new Set<string>();
      for (const rawEntry of next.recurrence_exceptions) {
        if (!rawEntry || typeof rawEntry !== 'object') continue;
        const originIso = typeof rawEntry.origin_date === 'string' ? rawEntry.origin_date.trim() : '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(originIso) || !parseIsoDateParts(originIso)) continue;
        const movedId =
          rawEntry.moved_element_id !== null && rawEntry.moved_element_id !== undefined
            ? Math.trunc(Number(rawEntry.moved_element_id))
            : null;
        if (movedId !== null && (!Number.isFinite(movedId) || movedId < 1 || !validElementIds.has(movedId))) {
          continue;
        }
        const occIdx =
          typeof rawEntry.occurrence_index === 'number' && rawEntry.occurrence_index >= 1
            ? Math.trunc(rawEntry.occurrence_index)
            : 1;
        const slotKey = `${originIso}#${occIdx}`;
        if (seenSlots.has(slotKey)) continue;
        seenSlots.add(slotKey);
        cleanedExc.push({
          origin_date: originIso,
          ...(occIdx >= 2 ? { occurrence_index: occIdx } : {}),
          ...(movedId !== null ? { moved_element_id: movedId } : {}),
          ...(typeof rawEntry.target_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawEntry.target_date.trim())
            ? { target_date: rawEntry.target_date.trim() }
            : {}),
        });
      }
      if (cleanedExc.length > 0) {
        next.recurrence_exceptions = cleanedExc;
      } else {
        delete next.recurrence_exceptions;
      }
    }

    return next;
  });

  // Déduplication défensive si deux appareils ont déplacé simultanément la même occurrence (parent + date_exception_source + occIdx)
  const bestExceptionBySlot = new Map<string, AgendaElement>();
  for (const t of fkCleanedElements) {
    if (t.id_element_parent && t.date_exception_source) {
      const occIdx =
        typeof t.exception_occurrence_index === 'number' && t.exception_occurrence_index >= 1
          ? Math.trunc(t.exception_occurrence_index)
          : 1;
      const slotKey = `${t.id_element_parent}:${t.date_exception_source}:${occIdx}`;
      const prev = bestExceptionBySlot.get(slotKey);
      if (!prev) {
        bestExceptionBySlot.set(slotKey, t);
      } else {
        const prevTs = String(prev.updatedAt || '');
        const curTs = String(t.updatedAt || '');
        if (curTs > prevTs || (curTs === prevTs && t.id_element > prev.id_element)) {
          bestExceptionBySlot.set(slotKey, t);
        }
      }
    }
  }
  const dedupedExceptionElements = fkCleanedElements.filter((t) => {
    if (!t.id_element_parent || !t.date_exception_source) return true;
    const occIdx =
      typeof t.exception_occurrence_index === 'number' && t.exception_occurrence_index >= 1
        ? Math.trunc(t.exception_occurrence_index)
        : 1;
    const slotKey = `${t.id_element_parent}:${t.date_exception_source}:${occIdx}`;
    return bestExceptionBySlot.get(slotKey)?.id_element === t.id_element;
  });

  // Détection et rupture de tout cycle éventuel dans la hiérarchie parentId (A -> B -> A)
  const elementById = new Map<number, AgendaElement>();
  for (const t of dedupedExceptionElements) {
    elementById.set(t.id_element, t);
  }
  for (const t of dedupedExceptionElements) {
    if (!t.parentId) continue;
    const visited = new Set<number>([t.id_element]);
    let cursor: AgendaElement | undefined = t;
    while (cursor && cursor.parentId) {
      if (visited.has(cursor.parentId)) {
        cursor.parentId = null;
        repairedParentRefs++;
        break;
      }
      visited.add(cursor.parentId);
      cursor = elementById.get(cursor.parentId);
    }
  }

  return {
    personnes,
    elements: dedupedExceptionElements,
    refTables: syncedRefs.refTables,
    repairedPersonRefs,
    repairedParentRefs,
  };
}

const migratedSchemaObjects = new WeakSet<object>();

export function wasLegacySchemaMigrated(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  return migratedSchemaObjects.has(data as object);
}

export function normalizeElementFilename(filename: string): { filename: string; migrated: boolean } {
  const raw = String(filename || '');
  if (!raw) return { filename: raw, migrated: false };
  const replaced = raw
    .replace(/(^|[\\/])taches\.csv$/i, '$1elements.csv')
    .replace(/_taches\.csv$/i, '_elements.csv');
  return { filename: replaced, migrated: replaced !== raw };
}

export function normalizeElementColumnMapping(rawMapping: unknown): {
  mapping: Record<string, string>;
  migrated: boolean;
} {
  if (!rawMapping || typeof rawMapping !== 'object' || Array.isArray(rawMapping)) {
    return { mapping: {}, migrated: false };
  }
  const mapping: Record<string, string> = {};
  let migrated = false;
  for (const [col, val] of Object.entries(rawMapping as Record<string, unknown>)) {
    if (typeof val !== 'string') continue;
    const remapped = remapLegacyMappingField(val);
    if (remapped !== val.trim()) {
      migrated = true;
    }
    mapping[col] = remapped;
  }
  return { mapping, migrated };
}

function convertRemovedPeriodTokenToRecurrence(
  rawPeriode: unknown,
  rawPeriodiciteId: unknown,
  rawRecursif: unknown
): { unit: RecurrenceUnit; interval: number } {
  if (
    rawRecursif === false ||
    rawRecursif === 0 ||
    rawRecursif === '0' ||
    rawRecursif === 'false'
  ) {
    return { unit: 'aucune', interval: 1 };
  }
  const token = String(rawPeriode || rawPeriodiciteId || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^per_/, '');
  if (
    token === 'unique' ||
    token === 'aucune' ||
    token === 'ponctuel' ||
    token === 'ponctuelle'
  ) {
    return { unit: 'aucune', interval: 1 };
  }
  if (!token) {
    return rawRecursif === true || rawRecursif === 1 || rawRecursif === '1' || rawRecursif === 'true'
      ? { unit: 'semaine', interval: 1 }
      : { unit: 'aucune', interval: 1 };
  }
  if (token === 'quotidien' || token === 'quotidienne' || token === 'jour') {
    return { unit: 'jour', interval: 1 };
  }
  if (
    token === 'bi-hebdomadaire' ||
    token === 'bi_hebdomadaire' ||
    token === 'bihebdomadaire'
  ) {
    return { unit: 'semaine', interval: 2 };
  }
  if (token === 'hebdomadaire' || token === 'semaine') {
    return { unit: 'semaine', interval: 1 };
  }
  if (token.includes('trimestr')) return { unit: 'mois', interval: 3 };
  if (token.includes('semestr')) return { unit: 'mois', interval: 6 };
  if (token === 'mensuel' || token === 'mensuelle' || token === 'mois') {
    return { unit: 'mois', interval: 1 };
  }
  if (token === 'annuel' || token === 'annuelle' || token === 'annee') {
    return { unit: 'annee', interval: 1 };
  }
  return rawRecursif === true || rawRecursif === 1 || rawRecursif === '1' || rawRecursif === 'true'
    ? { unit: 'semaine', interval: 1 }
    : { unit: 'aucune', interval: 1 };
}

function normalizeLegacySortValue(rawSort: unknown): { value: unknown; migrated: boolean } {
  if (Array.isArray(rawSort)) {
    let migrated = false;
    const next: unknown[] = [];
    for (const rule of rawSort) {
      if (!rule || typeof rule !== 'object') {
        next.push(rule);
        continue;
      }
      const r = rule as Record<string, unknown>;
      if (r.field === 'periode') {
        migrated = true;
        continue;
      }
      if (r.field === 'titre_task') {
        migrated = true;
        next.push({ ...r, field: 'titre_element' });
        continue;
      }
      next.push(rule);
    }
    return { value: migrated ? next : rawSort, migrated };
  }
  if (typeof rawSort === 'string' && (rawSort.includes('titre_task') || rawSort.includes('periode'))) {
    try {
      const parsed = JSON.parse(rawSort);
      if (Array.isArray(parsed)) {
        const inner = normalizeLegacySortValue(parsed);
        if (inner.migrated) {
          return { value: JSON.stringify(inner.value), migrated: true };
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return { value: rawSort, migrated: false };
}

function normalizeLegacyHeaderValue(rawHeader: unknown): { value: unknown; migrated: boolean } {
  if (rawHeader && typeof rawHeader === 'object' && !Array.isArray(rawHeader)) {
    let migrated = false;
    const out: Record<string, unknown> = { ...(rawHeader as Record<string, unknown>) };
    for (const [zone, arr] of Object.entries(out)) {
      if (!Array.isArray(arr)) continue;
      const nextArr = arr.map((id) => {
        if (typeof id !== 'string') return id;
        const nextId = remapLegacyHeaderItemId(id);
        if (nextId !== id.trim()) migrated = true;
        return nextId;
      });
      if (migrated) out[zone] = nextArr;
    }
    return { value: migrated ? out : rawHeader, migrated };
  }
  if (typeof rawHeader === 'string' && (rawHeader.includes('hdr-total-tasks') || rawHeader.includes('hdr-new-task'))) {
    try {
      const parsed = JSON.parse(rawHeader);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const inner = normalizeLegacyHeaderValue(parsed);
        if (inner.migrated) {
          return { value: JSON.stringify(inner.value), migrated: true };
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return { value: rawHeader, migrated: false };
}

function isLegacyPeriodiciteColorCriterion(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const cleaned = val
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return cleaned === 'periodicites' || cleaned === 'periodicite' || cleaned === 'periode';
}

function normalizeSingleElementOrRowObject(rawObj: Record<string, unknown>): {
  obj: Record<string, unknown>;
  migrated: boolean;
} {
  let migrated = false;
  const out: Record<string, unknown> = { ...rawObj };

  const renameKey = (oldKey: string, newKey: string) => {
    if (Object.prototype.hasOwnProperty.call(out, oldKey)) {
      if (out[newKey] === undefined || out[newKey] === null || out[newKey] === '') {
        out[newKey] = out[oldKey];
      }
      delete out[oldKey];
      migrated = true;
    }
  };

  renameKey('id_task', 'id_element');
  renameKey('titre_task', 'titre_element');
  renameKey('parent_task_id', 'parent_element_id');
  renameKey('id_tache_parente', 'id_element_parent');
  renameKey('recurrence_source_parent_id', 'id_element_parent');
  renameKey('recurrence_origin_date', 'date_exception_source');
  renameKey('nb_max_taches_jour', 'nb_max_elements_jour');
  renameKey('task_color_criterion', 'element_color_criterion');
  renameKey('taskCount', 'elementCount');
  renameKey('activeTaskCount', 'activeElementCount');
  renameKey('totalTasks', 'totalElements');
  renameKey('incomingTaskCount', 'incomingElementCount');
  renameKey('existingTaskCount', 'existingElementCount');
  renameKey('deletedTaskIds', 'deletedElementIds');
  renameKey('categorieIds', 'categoryIds');

  if (
    Object.prototype.hasOwnProperty.call(out, 'periode') ||
    Object.prototype.hasOwnProperty.call(out, 'periodiciteId')
  ) {
    const hasExplicitRecUnit =
      out.recurrence_unit !== undefined &&
      out.recurrence_unit !== null &&
      String(out.recurrence_unit).trim() !== '';
    if (!hasExplicitRecUnit) {
      const converted = convertRemovedPeriodTokenToRecurrence(
        out.periode,
        out.periodiciteId,
        out.recursif
      );
      out.recurrence_unit = converted.unit;
      if (converted.unit !== 'aucune') {
        if (out.recurrence_frequency === undefined || out.recurrence_frequency === null || out.recurrence_frequency === '') {
          out.recurrence_frequency = 1;
        }
        if (out.recurrence_interval === undefined || out.recurrence_interval === null || out.recurrence_interval === '') {
          out.recurrence_interval = converted.interval;
        }
        out.recursif = true;
      }
    }
    delete out.periode;
    delete out.periodiciteId;
    migrated = true;
  }

  if (isLegacyPeriodiciteColorCriterion(out.element_color_criterion)) {
    out.element_color_criterion = DEFAULT_ELEMENT_COLOR_CRITERION;
    migrated = true;
  }

  for (const legacySearchKey of ['searchQuery', 'search_query', 'lastSearchQuery', 'keywordSearch']) {
    if (Object.prototype.hasOwnProperty.call(out, legacySearchKey)) {
      delete out[legacySearchKey];
    }
  }

  if (typeof out.liste_fichier === 'string') {
    const fnRes = normalizeElementFilename(out.liste_fichier);
    if (fnRes.migrated) {
      out.liste_fichier = fnRes.filename;
      migrated = true;
    }
  }

  if (out.custom_sort_config !== undefined) {
    const sortRes = normalizeLegacySortValue(out.custom_sort_config);
    if (sortRes.migrated) {
      out.custom_sort_config = sortRes.value;
      migrated = true;
    }
  }

  if (out.header_layout !== undefined) {
    const hdrRes = normalizeLegacyHeaderValue(out.header_layout);
    if (hdrRes.migrated) {
      out.header_layout = hdrRes.value;
      migrated = true;
    }
  }

  return { obj: migrated ? out : { ...rawObj }, migrated };
}

export function hasLegacyElementSchema(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  if (Array.isArray(data)) {
    return data.some((item) => hasLegacyElementSchema(item));
  }
  const rec = data as Record<string, unknown>;
  const legacyKeys = [
    'taches',
    'id_task',
    'titre_task',
    'parent_task_id',
    'id_tache_parente',
    'recurrence_source_parent_id',
    'recurrence_origin_date',
    'nb_max_taches_jour',
    'task_color_criterion',
    'taskCount',
    'activeTaskCount',
    'totalTasks',
    'deletedTaskIds',
    'categorieIds',
    'periode',
    'periodiciteId',
  ];
  for (const k of legacyKeys) {
    if (Object.prototype.hasOwnProperty.call(rec, k)) return true;
  }
  if (isLegacyPeriodiciteColorCriterion(rec.element_color_criterion)) return true;
  if (
    rec.refTables &&
    typeof rec.refTables === 'object' &&
    Object.prototype.hasOwnProperty.call(rec.refTables, 'periodicites')
  ) {
    return true;
  }
  if (
    rec.ref_tables &&
    typeof rec.ref_tables === 'object' &&
    Object.prototype.hasOwnProperty.call(rec.ref_tables, 'periodicites')
  ) {
    return true;
  }
  if (typeof rec.liste_fichier === 'string' && normalizeElementFilename(rec.liste_fichier).migrated) {
    return true;
  }
  if (rec.custom_sort_config !== undefined && normalizeLegacySortValue(rec.custom_sort_config).migrated) {
    return true;
  }
  if (rec.header_layout !== undefined && normalizeLegacyHeaderValue(rec.header_layout).migrated) {
    return true;
  }
  if (rec.parametres && hasLegacyElementSchema(rec.parametres)) return true;
  if (Array.isArray(rec.elements) && rec.elements.some((el) => hasLegacyElementSchema(el))) return true;
  if (Array.isArray(rec.agendas) && rec.agendas.some((ag) => hasLegacyElementSchema(ag))) return true;
  if (rec.mapping && typeof rec.mapping === 'object' && normalizeElementColumnMapping(rec.mapping).migrated) {
    return true;
  }
  return false;
}

/**
 * Fonction centrale de migration automatique à la volée (`normalizeElementSchema(data)`) :
 * - Convertit silencieusement en mémoire toutes les anciennes clés héritées (`taches`, `id_task`, `titre_task`,
 *   `periode`, `periodiciteId`, `refTables.periodicites`, `element_color_criterion: 'periodicites'`, tri `periode`)
 *   vers le schéma unifié « élément » et le système exclusif d'unités de périodicité.
 * - Marque l'objet retourné dans `wasLegacySchemaMigrated(result)` afin que l'agenda soit
 *   ré-enregistré sous le format épuré lors de la prochaine sauvegarde.
 */
export function normalizeElementSchema<T = any>(data: T): T {
  if (data === null || data === undefined || typeof data !== 'object') {
    return data;
  }

  if (Array.isArray(data)) {
    let anyMigrated = false;
    const mappedArr = data.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const normItem = normalizeElementSchema(item);
      if (wasLegacySchemaMigrated(normItem)) anyMigrated = true;
      return normItem;
    });
    if (anyMigrated) {
      migratedSchemaObjects.add(mappedArr);
    }
    return mappedArr as unknown as T;
  }

  const rawObj = data as unknown as Record<string, unknown>;
  const baseRes = normalizeSingleElementOrRowObject(rawObj);
  const out: Record<string, unknown> = baseRes.obj;
  let migrated = baseRes.migrated;

  // Purge de l'ancienne table `periodicites` dans `refTables` / `ref_tables`
  for (const refKey of ['refTables', 'ref_tables'] as const) {
    const rawRefs = out[refKey];
    if (rawRefs && typeof rawRefs === 'object' && !Array.isArray(rawRefs)) {
      if (Object.prototype.hasOwnProperty.call(rawRefs, 'periodicites')) {
        const cleanedRefs: Record<string, unknown> = { ...(rawRefs as Record<string, unknown>) };
        delete cleanedRefs.periodicites;
        out[refKey] = cleanedRefs;
        migrated = true;
      }
    }
  }

  // Migration `taches` -> `elements`
  if (Object.prototype.hasOwnProperty.call(out, 'taches')) {
    const legacyArr = Array.isArray(out.taches) ? out.taches : [];
    if (!Array.isArray(out.elements) || out.elements.length === 0) {
      out.elements = legacyArr;
    }
    delete out.taches;
    migrated = true;
  }

  if (Array.isArray(out.elements)) {
    const normElements = out.elements.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const itemRes = normalizeElementSchema(item);
      if (wasLegacySchemaMigrated(itemRes)) migrated = true;
      return itemRes;
    });
    out.elements = normElements;
  }

  if (out.parametres && typeof out.parametres === 'object' && !Array.isArray(out.parametres)) {
    const normParams = normalizeElementSchema(out.parametres);
    if (wasLegacySchemaMigrated(normParams)) migrated = true;
    out.parametres = normParams;
  }

  if (Array.isArray(out.agendas)) {
    const normAgendas = out.agendas.map((ag) => {
      if (!ag || typeof ag !== 'object') return ag;
      const agRes = normalizeElementSchema(ag);
      if (wasLegacySchemaMigrated(agRes)) migrated = true;
      return agRes;
    });
    out.agendas = normAgendas;
  }

  if (out.mapping && typeof out.mapping === 'object' && !Array.isArray(out.mapping)) {
    const mapRes = normalizeElementColumnMapping(out.mapping);
    if (mapRes.migrated) {
      out.mapping = mapRes.mapping;
      migrated = true;
    }
  }

  if (migrated) {
    migratedSchemaObjects.add(out);
  }
  return out as unknown as T;
}
