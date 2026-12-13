/**
 * @file offlineStorage.ts
 * @description Couche multi-agendas `OfflineDB` raccordée à `StorageEngine` (Étape 3) :
 * - Stocke chaque agenda dans un document JSON distinct (`agenda_[id].json`) et maintient `index_agendas.json`.
 * - Zéro base de données externe, fonctionnement 100 % autonome local et distant.
 * - Détecte au démarrage les données héritées v1.6.3.2 via `LegacyMigrationEngine` avant d'initialiser un index vierge.
 * - Synchronise dynamiquement le quota `max_server_backups` avec `BackupZipManager`.
 */

import { appActivityTracker } from './activityTracker.ts';
import {
  DEFAULT_APP_THEME,
  DEFAULT_CALENDAR_ZOOM,
  DEFAULT_CHECKBOX_SIZE,
  DEFAULT_COLLAPSE_BUTTON_SIZE,
  DEFAULT_ELEMENT_FRAME_HEIGHT,
  DEFAULT_INITIAL_AGENDA_ID,
  DEFAULT_INITIAL_AGENDA_NAME,
  DEFAULT_MAIN_MENU_FAVORITE_IDS,
  DEFAULT_MAX_SERVER_BACKUPS,
  DEFAULT_MENU_BUTTON_SCALE,
  DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
  DEFAULT_VIEW_FONT_FAMILY,
  DEFAULT_VIEW_FONT_SIZE,
  DEFAULT_RECURRENCE_UNIT,
  DEFAULT_RECURRENCE_FREQUENCY,
  DEFAULT_RECURRENCE_INTERVAL,
  DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  cloneDefaultHeaderLayout,
  cloneDefaultHeaderRowsVisibility,
  computeAgendaLeafStatusBreakdown,
  countActiveElementsForAgenda,
  createDefaultReferenceTables,
  applyGranularConflictDecisions,
  areElementsContentIdentical,
  arePersonnesContentIdentical,
  detectGranularSyncConflicts,
  ensureReferenceTablesForElements,
  ensureValidPersonnesList,
  isSuspiciousAgendaRemoteWipe,
  mergeAgendaStateForRemoteSync,
  normalizeAppTheme,
  normalizeCalendarZoom,
  normalizeCheckboxSize,
  normalizeCollapseButtonSize,
  normalizeCustomSortConfig,
  normalizeElementFrameHeight,
  normalizeEnabledModuleIds,
  normalizeHeaderLayout,
  normalizeMaxServerBackups,
  normalizeMediaList,
  normalizeMenuButtonScale,
  normalizeElementBadgeButtonScale,
  normalizeElementColorCriterion,
  normalizeElementSchema,
  normalizeRecurrenceUnit,
  normalizePositiveRecurrenceInt,
  normalizeRecurrenceHorizonMonths,
  normalizeViewFontFamily,
  normalizeViewFontSize,
  parseIntraDayOrderMapParam,
  parseMainMenuFavoritesParam,
  purgeDeletedFromIntraDayOrderMap,
  sanitizeAgendaId,
  sanitizeAgendaRelationalIntegrity,
  sanitizeInactiveModulesInData,
  stampAgendaItemsUpdatedAt,
  upgradeHeaderRowsVisibilityForLayout,
  wasLegacySchemaMigrated,
  type AgendaReferenceTables,
  type ArchetypeModuleId,
  type GranularConflictArbitrator,
  type GranularSyncConflictItem,
  type Parametres,
  type Personne,
  type AgendaElement,
  type SyncConflictResolutionChoice,
  type SyncMergeSnapshot,
} from './logic.ts';
import {
  backupZipManager,
  googleSheetsEngine,
  legacyMigrationEngine,
  storageEngine,
} from './standaloneCore.ts';
import {
  AGENDA_INDEX_FILENAME,
  FsaStorageAdapter,
  LOCAL_WRITE_FOCUS_COOLDOWN_MS,
  STORAGE_SCHEMA_VERSION,
  StorageEngineError,
  buildAgendaJsonFilename,
  requestPersistentBrowserStorage,
  type AgendaFileDocument,
  type AgendaIndexDocument,
  type AgendaIndexEntry,
  type PersistedFormDraftEnvelope,
  type PersistedFormDraftKind,
} from './storageEngine.ts';

export interface AgendaRecord {
  agendaId: string;
  nom: string;
  parametres: Parametres;
  personnes: Personne[];
  elements: AgendaElement[];
  refTables?: AgendaReferenceTables;
  deletedPersonIds?: number[];
  deletedElementIds?: number[];
  revision?: number;
  updatedAt: string;
  needsSchemaResave?: boolean;
}

export interface AgendaSummary {
  agendaId: string;
  nom: string;
  elementCount: number;
  activeCount: number;
  completedCount: number;
  trashCount: number;
  updatedAt: string;
}

const LS_STANDALONE_META_KEY = 'mes_agendas_v1632_ui_meta';
const LS_OFFLINE_DIRTY_LEDGER_KEY = 'mes_agendas_v1632_offline_dirty_ledger';

interface UiMetaState {
  activeAgendaId: string;
  dirtySinceExport: boolean;
  lastExportedAt: string | null;
}

interface OfflineDirtyLedgerPayload {
  unsyncedAgendaIds: string[];
  deletedElementsByAgenda: Record<string, number[]>;
  deletedPersonsByAgenda: Record<string, number[]>;
}

let cachedAgendas = new Map<string, AgendaRecord>();
let activeAgendaIdState = DEFAULT_INITIAL_AGENDA_ID;
let dirtySinceExport = false;
let lastExportedAt: string | null = null;
let indexRevision = 0;
let lastPersistedIndexSignature: string | null = null;
let localSaveOk = true;
let lastLocalSaveError: string | null = null;
const agendasPendingSchemaResave = new Set<string>();
const pendingDeletedPersonIdsByAgenda = new Map<string, Set<number>>();
const pendingDeletedElementIdsByAgenda = new Map<string, Set<number>>();
const agendasWithUnsavedLocalMutations = new Set<string>();
const offlineUnsyncedAgendaIds = new Set<string>();
const offlineDeletedPersonIdsByAgenda = new Map<string, Set<number>>();
const offlineDeletedElementIdsByAgenda = new Map<string, Set<number>>();
const lastPostOfflineSafetyBackupAtByAgenda = new Map<string, number>();
let granularConflictArbitrator: GranularConflictArbitrator | null = null;
const latestWalSeqByAgenda = new Map<string, number>();
let lastWalRecoveredAgendaIds: string[] = [];
let activePullPromise: Promise<{ updated: boolean; updatedAgendaIds: string[] }> | null = null;
let lastBootSeed: {
  agendaId?: string;
  parametres: Parametres;
  personnes: Personne[];
  elements: AgendaElement[];
  refTables?: AgendaReferenceTables;
} | null = null;

/** Délai maximal de déclenchement de la synchronisation automatique (<= 300 ms). */
export const AUTO_SYNC_DEBOUNCE_MS = 150;

// Coalescence anti-rafale (<= 300 ms) pour les écritures automatiques locales et réseau
const remoteDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
const remoteDebounceResolvers = new Map<string, Array<() => void>>();

function drainDebounceResolvers(agendaId: string): Array<() => void> {
  const list = remoteDebounceResolvers.get(agendaId);
  if (!list || list.length === 0) return [];
  remoteDebounceResolvers.delete(agendaId);
  return list;
}

function addTombstoneIds(map: Map<string, Set<number>>, agendaId: string, ids: Iterable<number>): void {
  const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
  let set = map.get(cleanId);
  if (!set) {
    set = new Set<number>();
    map.set(cleanId, set);
  }
  for (const rawId of ids) {
    const n = Math.trunc(Number(rawId));
    if (Number.isFinite(n) && n >= 1) {
      set.add(n);
    }
  }
}

function getCombinedPendingDeletedElements(agendaId: string): Set<number> {
  const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
  const out = new Set<number>();
  for (const id of pendingDeletedElementIdsByAgenda.get(cleanId) || []) out.add(id);
  for (const id of offlineDeletedElementIdsByAgenda.get(cleanId) || []) out.add(id);
  return out;
}

function getCombinedPendingDeletedPersons(agendaId: string): Set<number> {
  const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
  const out = new Set<number>();
  for (const id of pendingDeletedPersonIdsByAgenda.get(cleanId) || []) out.add(id);
  for (const id of offlineDeletedPersonIdsByAgenda.get(cleanId) || []) out.add(id);
  return out;
}

function loadOfflineDirtyLedger(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(LS_OFFLINE_DIRTY_LEDGER_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<OfflineDirtyLedgerPayload>;
    if (Array.isArray(parsed.unsyncedAgendaIds)) {
      for (const id of parsed.unsyncedAgendaIds) {
        if (typeof id === 'string' && id.trim()) {
          offlineUnsyncedAgendaIds.add(sanitizeAgendaId(id));
        }
      }
    }
    if (parsed.deletedElementsByAgenda && typeof parsed.deletedElementsByAgenda === 'object') {
      for (const [aid, list] of Object.entries(parsed.deletedElementsByAgenda)) {
        if (Array.isArray(list) && list.length > 0) {
          addTombstoneIds(offlineDeletedElementIdsByAgenda, aid, list);
        }
      }
    }
    if (parsed.deletedPersonsByAgenda && typeof parsed.deletedPersonsByAgenda === 'object') {
      for (const [aid, list] of Object.entries(parsed.deletedPersonsByAgenda)) {
        if (Array.isArray(list) && list.length > 0) {
          addTombstoneIds(offlineDeletedPersonIdsByAgenda, aid, list);
        }
      }
    }
  } catch {
    // ignore
  }
}

function saveOfflineDirtyLedger(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (
      offlineUnsyncedAgendaIds.size === 0 &&
      offlineDeletedElementIdsByAgenda.size === 0 &&
      offlineDeletedPersonIdsByAgenda.size === 0
    ) {
      localStorage.removeItem(LS_OFFLINE_DIRTY_LEDGER_KEY);
      return;
    }
    const deletedElementsByAgenda: Record<string, number[]> = {};
    for (const [aid, set] of offlineDeletedElementIdsByAgenda.entries()) {
      if (set.size > 0) deletedElementsByAgenda[aid] = Array.from(set);
    }
    const deletedPersonsByAgenda: Record<string, number[]> = {};
    for (const [aid, set] of offlineDeletedPersonIdsByAgenda.entries()) {
      if (set.size > 0) deletedPersonsByAgenda[aid] = Array.from(set);
    }
    const payload: OfflineDirtyLedgerPayload = {
      unsyncedAgendaIds: Array.from(offlineUnsyncedAgendaIds),
      deletedElementsByAgenda,
      deletedPersonsByAgenda,
    };
    localStorage.setItem(LS_OFFLINE_DIRTY_LEDGER_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function clearOfflineLedgerForAgenda(agendaId: string): void {
  const cleanId = sanitizeAgendaId(agendaId);
  offlineUnsyncedAgendaIds.delete(cleanId);
  offlineDeletedElementIdsByAgenda.delete(cleanId);
  offlineDeletedPersonIdsByAgenda.delete(cleanId);
  saveOfflineDirtyLedger();
}

function loadUiMeta(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(LS_STANDALONE_META_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<UiMetaState>;
    if (typeof parsed.activeAgendaId === 'string' && parsed.activeAgendaId.trim()) {
      activeAgendaIdState = sanitizeAgendaId(parsed.activeAgendaId);
    }
    dirtySinceExport = Boolean(parsed.dirtySinceExport);
    lastExportedAt = parsed.lastExportedAt || null;
  } catch {
    // ignore
  }
}

function saveUiMeta(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const payload: UiMetaState = {
      activeAgendaId: activeAgendaIdState,
      dirtySinceExport,
      lastExportedAt,
    };
    localStorage.setItem(LS_STANDALONE_META_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

loadUiMeta();
loadOfflineDirtyLedger();

function notifyLocalDbStatus(ok: boolean, errorMessage?: string | null): void {
  localSaveOk = ok;
  lastLocalSaveError = ok ? null : errorMessage || 'Échec de sauvegarde locale';
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(
        new CustomEvent('offline-db-status', {
          detail: {
            localSaveOk,
            lastLocalSaveError,
          },
        })
      );
    } catch {
      // ignore
    }
  }
}

storageEngine.onStatusChange((st) => {
  if (
    !localSaveOk &&
    st.badgeColor === 'green' &&
    !st.lastError &&
    !st.hasPendingWrites &&
    remoteDebounceTimers.size === 0 &&
    agendasWithUnsavedLocalMutations.size === 0
  ) {
    notifyLocalDbStatus(true, null);
  }
});

function syncMaxBackupsFromParams(params?: Parametres | null): void {
  if (!params) return;
  const limit = normalizeMaxServerBackups(params.max_server_backups, DEFAULT_MAX_SERVER_BACKUPS);
  backupZipManager.setMaxServerBackups(limit);
}

const LEGACY_INTRADAY_LS_PREFIX_V1711 = 'mes_agendas_v1711_intraday_order_';
const LEGACY_INTRADAY_LS_PREFIX_V1622 = 'agenda_v1622_intraday_';

function readLegacyIntraDayOrderFallback(cleanId: string): Record<string, number> | undefined {
  try {
    if (typeof localStorage === 'undefined') return undefined;
    const candidateKeys = [
      `${LEGACY_INTRADAY_LS_PREFIX_V1711}${cleanId}`,
      LEGACY_INTRADAY_LS_PREFIX_V1711,
      `${LEGACY_INTRADAY_LS_PREFIX_V1622}${cleanId}`,
    ];
    for (const key of candidateKeys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = parseIntraDayOrderMapParam(raw);
      if (parsed && Object.keys(parsed).length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore localStorage read failure
  }
  return undefined;
}

function buildDefaultParametres(nom: string, baseTheme: string = DEFAULT_APP_THEME): Parametres {
  return {
    liste_nom: nom,
    liste_fichier: `${nom}.zip`,
    dernier_mois: new Date().getMonth(),
    interface_mode: 'étendu',
    langue: 'fr',
    suppression_jours: 7,
    notifications_actives: true,
    notifications_muette: false,
    '1er_jour_semaine': 'Lundi',
    sauvegarde_auto_delai_minutes: 5,
    theme: normalizeAppTheme(baseTheme),
    jours_ouvres_auto: true,
    jours_non_travailles: ['Samedi', 'Dimanche'],
    nb_max_elements_jour: 5,
    max_server_backups: backupZipManager.getMaxServerBackups(),
    header_layout: cloneDefaultHeaderLayout(),
    header_rows_visibility: cloneDefaultHeaderRowsVisibility(),
    element_color_criterion: 'priorites',
    element_frame_height: DEFAULT_ELEMENT_FRAME_HEIGHT,
    view_font_family: DEFAULT_VIEW_FONT_FAMILY,
    view_font_size: DEFAULT_VIEW_FONT_SIZE,
    main_menu_favorites: [...DEFAULT_MAIN_MENU_FAVORITE_IDS],
    menu_button_scale: DEFAULT_MENU_BUTTON_SCALE,
    element_badge_button_scale: DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
    checkbox_size: DEFAULT_CHECKBOX_SIZE,
    collapse_button_size: DEFAULT_COLLAPSE_BUTTON_SIZE,
    calendar_month_zoom: DEFAULT_CALENDAR_ZOOM,
    calendar_week_zoom: DEFAULT_CALENDAR_ZOOM,
    default_recurrence_unit: DEFAULT_RECURRENCE_UNIT,
    default_recurrence_frequency: DEFAULT_RECURRENCE_FREQUENCY,
    default_recurrence_interval: DEFAULT_RECURRENCE_INTERVAL,
    recurrence_projection_horizon_months: DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
    intra_day_order_map: {},
    enabled_modules: [],
  };
}

function normalizeLoadedAgendaRecord(rawInput: {
  agendaId: string;
  nom?: string;
  parametres?: Parametres;
  personnes?: Personne[];
  elements?: AgendaElement[];
  refTables?: AgendaReferenceTables;
  deletedPersonIds?: number[];
  deletedElementIds?: number[];
  revision?: number;
  lastModified?: string;
  updatedAt?: string;
}): AgendaRecord {
  const raw = normalizeElementSchema(rawInput);
  const cleanId = sanitizeAgendaId(raw.agendaId || raw.nom || DEFAULT_INITIAL_AGENDA_ID);
  const migratedInMemory =
    wasLegacySchemaMigrated(raw) ||
    wasLegacySchemaMigrated(rawInput) ||
    storageEngine.needsSchemaResave(cleanId);
  if (migratedInMemory) {
    agendasPendingSchemaResave.add(cleanId);
    storageEngine.markForSchemaResave(cleanId);
    dirtySinceExport = true;
    saveUiMeta();
  }
  const baseNom =
    (raw.nom || raw.parametres?.liste_nom || cleanId).trim() || DEFAULT_INITIAL_AGENDA_NAME;
  const baseParams = raw.parametres || buildDefaultParametres(baseNom);
  const rawHeaderLayout = baseParams.header_layout;
  const normalizedHdr = normalizeHeaderLayout(rawHeaderLayout);
  const normalizedVis = upgradeHeaderRowsVisibilityForLayout(
    baseParams.header_rows_visibility,
    rawHeaderLayout
  );
  const sanitized = sanitizeAgendaRelationalIntegrity({
    parametres: baseParams,
    personnes: raw.personnes || [],
    elements: raw.elements || [],
    refTables: raw.refTables,
  });

  const alivePersonIds = new Set<number>(sanitized.personnes.map((p) => p.id_personne));
  const aliveElementIds = new Set<number>(sanitized.elements.map((t) => t.id_element));

  const parsedMenuFavorites = parseMainMenuFavoritesParam(baseParams.main_menu_favorites);
  const resolvedIntraDayRaw =
    baseParams.intra_day_order_map !== undefined
      ? parseIntraDayOrderMapParam(baseParams.intra_day_order_map) ?? {}
      : readLegacyIntraDayOrderFallback(cleanId) ?? {};
  const cleanIntraDayMap = purgeDeletedFromIntraDayOrderMap(resolvedIntraDayRaw, aliveElementIds);

  const { main_menu_favorites: _ignoredRawMenuFavs, ...restBaseParams } = baseParams;
  const restRecord = restBaseParams as unknown as Record<string, unknown>;
  delete restRecord.searchQuery;
  delete restRecord.search_query;
  delete restRecord.lastSearchQuery;
  delete restRecord.keywordSearch;
  delete restRecord.allowDndNesting;
  delete restRecord.allow_dnd_nesting;
  delete restRecord.dndNesting;
  delete restRecord.dnd_nesting;

  const normalizedParams: Parametres = {
    ...restBaseParams,
    liste_nom: baseNom,
    liste_fichier: baseParams.liste_fichier || `${baseNom}.zip`,
    theme: normalizeAppTheme(baseParams.theme),
    max_server_backups: normalizeMaxServerBackups(
      baseParams.max_server_backups,
      backupZipManager.getMaxServerBackups()
    ),
    header_layout: normalizedHdr,
    header_rows_visibility: normalizedVis,
    ...(baseParams.custom_sort_config !== undefined
      ? { custom_sort_config: normalizeCustomSortConfig(baseParams.custom_sort_config) }
      : {}),
    ...(baseParams.element_color_criterion !== undefined
      ? { element_color_criterion: normalizeElementColorCriterion(baseParams.element_color_criterion) }
      : {}),
    element_frame_height: normalizeElementFrameHeight(
      baseParams.element_frame_height,
      DEFAULT_ELEMENT_FRAME_HEIGHT
    ),
    view_font_family: normalizeViewFontFamily(baseParams.view_font_family, DEFAULT_VIEW_FONT_FAMILY),
    view_font_size: normalizeViewFontSize(baseParams.view_font_size, DEFAULT_VIEW_FONT_SIZE),
    menu_button_scale: normalizeMenuButtonScale(
      baseParams.menu_button_scale,
      DEFAULT_MENU_BUTTON_SCALE
    ),
    element_badge_button_scale: normalizeElementBadgeButtonScale(
      baseParams.element_badge_button_scale,
      DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
    ),
    checkbox_size: normalizeCheckboxSize(baseParams.checkbox_size, DEFAULT_CHECKBOX_SIZE),
    collapse_button_size: normalizeCollapseButtonSize(
      baseParams.collapse_button_size,
      DEFAULT_COLLAPSE_BUTTON_SIZE
    ),
    calendar_month_zoom: normalizeCalendarZoom(
      baseParams.calendar_month_zoom,
      DEFAULT_CALENDAR_ZOOM
    ),
    calendar_week_zoom: normalizeCalendarZoom(
      baseParams.calendar_week_zoom,
      DEFAULT_CALENDAR_ZOOM
    ),
    default_recurrence_unit: normalizeRecurrenceUnit(
      baseParams.default_recurrence_unit,
      DEFAULT_RECURRENCE_UNIT
    ),
    default_recurrence_frequency: normalizePositiveRecurrenceInt(
      baseParams.default_recurrence_frequency,
      DEFAULT_RECURRENCE_FREQUENCY
    ),
    default_recurrence_interval: normalizePositiveRecurrenceInt(
      baseParams.default_recurrence_interval,
      DEFAULT_RECURRENCE_INTERVAL
    ),
    recurrence_projection_horizon_months: normalizeRecurrenceHorizonMonths(
      baseParams.recurrence_projection_horizon_months,
      DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
    ),
    intra_day_order_map: cleanIntraDayMap,
    ...(parsedMenuFavorites !== undefined ? { main_menu_favorites: parsedMenuFavorites } : {}),
  };

  const rawModsVal: unknown = baseParams.enabled_modules;
  const hasExplicitModules = Boolean(
    Array.isArray(rawModsVal) || (typeof rawModsVal === 'string' && rawModsVal.trim().startsWith('['))
  );
  const hasEtatsTable = Array.isArray(sanitized.refTables.etats);
  const resolvedModules: ArchetypeModuleId[] | undefined = hasExplicitModules
    ? normalizeEnabledModuleIds(rawModsVal)
    : hasEtatsTable
      ? (['etats_personnalises'] as ArchetypeModuleId[])
      : undefined;

  if (resolvedModules !== undefined) {
    normalizedParams.enabled_modules = resolvedModules;
    if (
      resolvedModules.includes('etats_personnalises') &&
      typeof baseParams.etats_template_id === 'string' &&
      baseParams.etats_template_id.trim()
    ) {
      normalizedParams.etats_template_id = baseParams.etats_template_id.trim() as Parametres['etats_template_id'];
    } else {
      delete normalizedParams.etats_template_id;
    }
  } else {
    delete normalizedParams.enabled_modules;
    delete normalizedParams.etats_template_id;
  }

  const finalSanitizedModuleData = hasExplicitModules
    ? sanitizeInactiveModulesInData(sanitized.refTables, sanitized.elements, normalizedParams)
    : {
        refTables: sanitized.refTables,
        elements: sanitized.elements,
        parametres: normalizedParams,
      };

  const cleanDeletedPersonIds = Array.from(
    new Set<number>(
      (raw.deletedPersonIds || [])
        .map((n) => Math.trunc(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1 && !alivePersonIds.has(n))
    )
  ).slice(-500);
  const cleanDeletedElementIds = Array.from(
    new Set<number>(
      (raw.deletedElementIds || [])
        .map((n) => Math.trunc(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1 && !aliveElementIds.has(n))
    )
  ).slice(-500);

  return {
    agendaId: cleanId,
    nom: baseNom,
    parametres: finalSanitizedModuleData.parametres,
    personnes: sanitized.personnes,
    elements: finalSanitizedModuleData.elements,
    refTables: finalSanitizedModuleData.refTables,
    ...(cleanDeletedPersonIds.length > 0 ? { deletedPersonIds: cleanDeletedPersonIds } : {}),
    ...(cleanDeletedElementIds.length > 0 ? { deletedElementIds: cleanDeletedElementIds } : {}),
    revision: typeof raw.revision === 'number' && raw.revision >= 1 ? Math.trunc(raw.revision) : undefined,
    updatedAt: raw.lastModified || raw.updatedAt || new Date().toISOString(),
    ...(migratedInMemory ? { needsSchemaResave: true } : {}),
  };
}

function areAgendaRecordContentsEquivalent(a: AgendaRecord, b: AgendaRecord): boolean {
  if (a.nom !== b.nom) return false;
  if (JSON.stringify(a.parametres) !== JSON.stringify(b.parametres)) return false;
  if (JSON.stringify(a.refTables) !== JSON.stringify(b.refTables)) return false;
  if (JSON.stringify(a.deletedElementIds || []) !== JSON.stringify(b.deletedElementIds || [])) {
    return false;
  }
  if (JSON.stringify(a.deletedPersonIds || []) !== JSON.stringify(b.deletedPersonIds || [])) {
    return false;
  }
  const aElems = (a.elements || []).filter((e) => e && !e.isVirtualRecurrence);
  const bElems = (b.elements || []).filter((e) => e && !e.isVirtualRecurrence);
  if (aElems.length !== bElems.length) return false;
  const bElemById = new Map<number, AgendaElement>();
  for (const el of bElems) bElemById.set(Math.trunc(Number(el.id_element)), el);
  for (const elA of aElems) {
    const elB = bElemById.get(Math.trunc(Number(elA.id_element)));
    if (!elB || !areElementsContentIdentical(elA, elB)) return false;
  }
  const aPersons = a.personnes || [];
  const bPersons = b.personnes || [];
  if (aPersons.length !== bPersons.length) return false;
  const bPersonById = new Map<number, Personne>();
  for (const p of bPersons) bPersonById.set(Math.trunc(Number(p.id_personne)), p);
  for (const pA of aPersons) {
    const pB = bPersonById.get(Math.trunc(Number(pA.id_personne)));
    if (!pB || !arePersonnesContentIdentical(pA, pB)) return false;
  }
  return true;
}

async function triggerPostOfflineSafetyBackupIfNeeded(
  agendaDoc: AgendaFileDocument
): Promise<void> {
  if (storageEngine.getActiveAdapter().mode === 'browser') return;
  const cleanId = sanitizeAgendaId(agendaDoc.agendaId);
  const nowMs = Date.now();
  const prevMs = lastPostOfflineSafetyBackupAtByAgenda.get(cleanId) ?? 0;
  if (nowMs - prevMs < 15000) return;
  lastPostOfflineSafetyBackupAtByAgenda.set(cleanId, nowMs);
  await backupZipManager
    .createSingleAgendaBackup(agendaDoc, { destination: 'server' })
    .catch(() => null);
}

async function runOptionCPostOfflineSafeguards(params: {
  agendaId: string;
  agendaName: string;
  localDocForBackup: AgendaFileDocument;
  localSnapshot: SyncMergeSnapshot;
  remoteSnapshot: SyncMergeSnapshot;
  baseSnapshot?: SyncMergeSnapshot | null;
  mergedSnapshot: SyncMergeSnapshot;
  localDeletedElementIds?: Iterable<number>;
  remoteDeletedElementIds?: Iterable<number>;
}): Promise<{ resolvedSnapshot: SyncMergeSnapshot; changedFromMerged: boolean }> {
  const base = params.baseSnapshot;
  if (!base) {
    return { resolvedSnapshot: params.mergedSnapshot, changedFromMerged: false };
  }

  const baseRec = normalizeLoadedAgendaRecord({
    agendaId: params.agendaId,
    nom: params.agendaName,
    parametres: base.parametres,
    personnes: base.personnes,
    elements: base.elements,
    refTables: base.refTables,
    deletedElementIds: base.deletedElementIds,
    deletedPersonIds: base.deletedPersonIds,
    updatedAt: base.updatedAt,
  });
  const localRec = normalizeLoadedAgendaRecord({
    agendaId: params.agendaId,
    nom: params.localSnapshot.parametres?.liste_nom || params.agendaName,
    parametres: params.localSnapshot.parametres,
    personnes: params.localSnapshot.personnes,
    elements: params.localSnapshot.elements,
    refTables: params.localSnapshot.refTables,
    deletedElementIds: params.localSnapshot.deletedElementIds,
    deletedPersonIds: params.localSnapshot.deletedPersonIds,
    updatedAt: params.localSnapshot.updatedAt,
  });
  const remoteRec = normalizeLoadedAgendaRecord({
    agendaId: params.agendaId,
    nom: params.remoteSnapshot.parametres?.liste_nom || params.agendaName,
    parametres: params.remoteSnapshot.parametres,
    personnes: params.remoteSnapshot.personnes,
    elements: params.remoteSnapshot.elements,
    refTables: params.remoteSnapshot.refTables,
    deletedElementIds: params.remoteSnapshot.deletedElementIds,
    deletedPersonIds: params.remoteSnapshot.deletedPersonIds,
    updatedAt: params.remoteSnapshot.updatedAt,
  });

  const localChanged = !areAgendaRecordContentsEquivalent(baseRec, localRec);
  const remoteChanged = !areAgendaRecordContentsEquivalent(baseRec, remoteRec);

  if (localChanged && remoteChanged) {
    await triggerPostOfflineSafetyBackupIfNeeded(params.localDocForBackup);
  }

  if (!localChanged || !remoteChanged || !granularConflictArbitrator) {
    return { resolvedSnapshot: params.mergedSnapshot, changedFromMerged: false };
  }

  const suspiciousWipe = isSuspiciousAgendaRemoteWipe({
    localElements: params.localSnapshot.elements,
    baseElements: base.elements,
    remoteElements: params.remoteSnapshot.elements,
    remoteDeletedElementIds: params.remoteSnapshot.deletedElementIds,
    localDeletedElementIds: params.localDeletedElementIds,
  });

  const conflicts = detectGranularSyncConflicts({
    agendaId: params.agendaId,
    agendaName: params.agendaName,
    local: params.localSnapshot,
    remote: params.remoteSnapshot,
    baseSnapshot: base,
    localDeletedElementIds: params.localDeletedElementIds,
    remoteDeletedElementIds: params.remoteDeletedElementIds,
    suspiciousRemoteWipe: suspiciousWipe,
  });

  if (conflicts.length === 0) {
    return { resolvedSnapshot: params.mergedSnapshot, changedFromMerged: false };
  }

  const decisions = await granularConflictArbitrator(conflicts);
  const applied = applyGranularConflictDecisions({
    mergedSnapshot: params.mergedSnapshot,
    conflicts,
    decisions,
  });
  return {
    resolvedSnapshot: applied.resolved,
    changedFromMerged: applied.changedFromMerged,
  };
}

storageEngine.setGranularAgendaConflictInterceptor(async (ctx) => {
  const baseSnap: SyncMergeSnapshot | null = ctx.baseAgenda
    ? {
        parametres: ctx.baseAgenda.parametres,
        personnes: ctx.baseAgenda.personnes || [],
        elements: ctx.baseAgenda.elements || [],
        refTables: ctx.baseAgenda.refTables,
        deletedElementIds: ctx.baseAgenda.deletedElementIds,
        deletedPersonIds: ctx.baseAgenda.deletedPersonIds,
        updatedAt: ctx.baseAgenda.lastModified,
      }
    : null;
  return runOptionCPostOfflineSafeguards({
    agendaId: ctx.agendaId,
    agendaName: ctx.localAgenda.nom || ctx.remoteAgenda.nom || ctx.agendaId,
    localDocForBackup: ctx.localAgenda,
    localSnapshot: {
      parametres: ctx.localAgenda.parametres,
      personnes: ctx.localAgenda.personnes || [],
      elements: ctx.localAgenda.elements || [],
      refTables: ctx.localAgenda.refTables,
      deletedElementIds: ctx.localAgenda.deletedElementIds,
      deletedPersonIds: ctx.localAgenda.deletedPersonIds,
      updatedAt: ctx.localAgenda.lastModified,
    },
    remoteSnapshot: {
      parametres: ctx.remoteAgenda.parametres,
      personnes: ctx.remoteAgenda.personnes || [],
      elements: ctx.remoteAgenda.elements || [],
      refTables: ctx.remoteAgenda.refTables,
      deletedElementIds: ctx.remoteAgenda.deletedElementIds,
      deletedPersonIds: ctx.remoteAgenda.deletedPersonIds,
      updatedAt: ctx.remoteAgenda.lastModified,
    },
    baseSnapshot: baseSnap,
    mergedSnapshot: ctx.mergedSnapshot,
    localDeletedElementIds: [
      ...(ctx.localAgenda.deletedElementIds || []),
      ...getCombinedPendingDeletedElements(ctx.agendaId),
    ],
    remoteDeletedElementIds: ctx.remoteAgenda.deletedElementIds,
  });
});

function buildIndexEntriesFromCache(): AgendaIndexEntry[] {
  return Array.from(cachedAgendas.values())
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }))
    .map((rec) => ({
      agendaId: rec.agendaId,
      nom: rec.nom,
      file: buildAgendaJsonFilename(rec.agendaId),
      revision: rec.revision && rec.revision >= 1 ? rec.revision : 1,
      lastModified: rec.updatedAt || new Date().toISOString(),
      elementCount: countActiveElementsForAgenda(rec.elements),
    }));
}

function computeIndexStructuralSignature(
  entries: AgendaIndexEntry[],
  activeId: string = activeAgendaIdState
): string {
  return JSON.stringify({
    activeAgendaId: sanitizeAgendaId(activeId),
    agendas: entries.map((e) => [
      sanitizeAgendaId(e.agendaId),
      e.nom,
      e.file,
      typeof e.elementCount === 'number' ? e.elementCount : 0,
    ]),
  });
}

async function persistIndexNow(): Promise<AgendaIndexDocument> {
  const entries = buildIndexEntriesFromCache();
  const savedIndex = await storageEngine.saveAgendasIndex({
    activeAgendaId: activeAgendaIdState,
    agendas: entries,
    ...(indexRevision > 0 ? { revision: indexRevision } : {}),
  });
  indexRevision = savedIndex.revision;
  lastPersistedIndexSignature = computeIndexStructuralSignature(savedIndex.agendas || entries, savedIndex.activeAgendaId);
  return savedIndex;
}

const inFlightPersistByAgenda = new Map<string, Promise<void>>();
const queuedPersistByAgenda = new Map<
  string,
  { record: AgendaRecord; forceIndexWrite: boolean }
>();

function stageAgendaMutationInWal(record: AgendaRecord): Promise<void> {
  const cleanId = sanitizeAgendaId(record.agendaId);
  const pendingDelPersons = pendingDeletedPersonIdsByAgenda.get(cleanId);
  const pendingDelElements = pendingDeletedElementIdsByAgenda.get(cleanId);
  const { walSeq, persistedIdbPromise } = storageEngine.stageWalMutation({
    agendaId: cleanId,
    record: {
      agendaId: cleanId,
      nom: record.nom,
      parametres: record.parametres,
      personnes: record.personnes,
      elements: record.elements,
      refTables: record.refTables,
      deletedPersonIds: record.deletedPersonIds,
      deletedElementIds: record.deletedElementIds,
      revision: record.revision,
      updatedAt: record.updatedAt,
    },
    deletedPersonIds: pendingDelPersons ? Array.from(pendingDelPersons) : undefined,
    deletedElementIds: pendingDelElements ? Array.from(pendingDelElements) : undefined,
  });
  latestWalSeqByAgenda.set(cleanId, walSeq);
  return persistedIdbPromise;
}

async function executeSinglePersistAgendaAndIndex(
  record: AgendaRecord,
  options?: { forceIndexWrite?: boolean }
): Promise<void> {
  try {
    const cleanRecordId = sanitizeAgendaId(record.agendaId);
    const persistingWalSeq = latestWalSeqByAgenda.get(cleanRecordId);
    const mergedDelPersons = Array.from(
      new Set<number>([
        ...(record.deletedPersonIds || []),
        ...getCombinedPendingDeletedPersons(cleanRecordId),
      ])
    );
    const mergedDelElements = Array.from(
      new Set<number>([
        ...(record.deletedElementIds || []),
        ...getCombinedPendingDeletedElements(cleanRecordId),
      ])
    );

    const savedDoc = await storageEngine.saveAgenda({
      agendaId: record.agendaId,
      nom: record.nom,
      parametres: record.parametres,
      personnes: record.personnes,
      elements: record.elements,
      refTables: record.refTables,
      ...(mergedDelPersons.length > 0 ? { deletedPersonIds: mergedDelPersons } : {}),
      ...(mergedDelElements.length > 0 ? { deletedElementIds: mergedDelElements } : {}),
      ...(record.revision && record.revision >= 1 ? { revision: record.revision } : {}),
    });

    const normalizedSaved = normalizeLoadedAgendaRecord(savedDoc);
    const serializeComparableState = (rec: AgendaRecord): string =>
      JSON.stringify({
        nom: rec.nom,
        parametres: rec.parametres,
        refTables: rec.refTables,
        elements: rec.elements.map((e) => ({ ...e, updatedAt: undefined })),
        personnes: rec.personnes.map((p) => ({ ...p, updatedAt: undefined })),
        deletedElementIds: rec.deletedElementIds || [],
        deletedPersonIds: rec.deletedPersonIds || [],
      });
    const remoteMergedExtraChanges =
      serializeComparableState(normalizedSaved) !== serializeComparableState(record);

    const hasNewerQueued = queuedPersistByAgenda.has(record.agendaId);
    if (hasNewerQueued) {
      const queuedEntry = queuedPersistByAgenda.get(record.agendaId)!;
      const latestInCache = cachedAgendas.get(record.agendaId) || queuedEntry.record;
      if (remoteMergedExtraChanges) {
        const mergedWithInFlight = mergeAgendaStateForRemoteSync(
          {
            parametres: latestInCache.parametres,
            personnes: latestInCache.personnes,
            elements: latestInCache.elements,
            refTables: latestInCache.refTables,
            deletedPersonIds: latestInCache.deletedPersonIds,
            deletedElementIds: latestInCache.deletedElementIds,
            updatedAt: latestInCache.updatedAt,
          },
          {
            parametres: normalizedSaved.parametres,
            personnes: normalizedSaved.personnes,
            elements: normalizedSaved.elements,
            refTables: normalizedSaved.refTables,
            deletedPersonIds: normalizedSaved.deletedPersonIds,
            deletedElementIds: normalizedSaved.deletedElementIds,
            updatedAt: normalizedSaved.updatedAt,
          },
          true,
          {
            deletedPersonIds: getCombinedPendingDeletedPersons(cleanRecordId),
            deletedElementIds: getCombinedPendingDeletedElements(cleanRecordId),
            baseSnapshot: {
              parametres: record.parametres,
              personnes: record.personnes,
              elements: record.elements,
              refTables: record.refTables,
              updatedAt: record.updatedAt,
            },
          }
        );
        const reconciled = normalizeLoadedAgendaRecord({
          agendaId: record.agendaId,
          nom: mergedWithInFlight.merged.parametres?.liste_nom || latestInCache.nom,
          parametres: mergedWithInFlight.merged.parametres,
          personnes: mergedWithInFlight.merged.personnes,
          elements: mergedWithInFlight.merged.elements,
          refTables: mergedWithInFlight.merged.refTables,
          deletedPersonIds: mergedWithInFlight.merged.deletedPersonIds,
          deletedElementIds: mergedWithInFlight.merged.deletedElementIds,
          revision: normalizedSaved.revision,
          updatedAt: new Date().toISOString(),
        });
        cachedAgendas.set(record.agendaId, reconciled);
        queuedPersistByAgenda.set(record.agendaId, {
          record: reconciled,
          forceIndexWrite: queuedEntry.forceIndexWrite,
        });
      } else {
        const bumpedLatest: AgendaRecord = {
          ...latestInCache,
          revision: Math.max(latestInCache.revision ?? 0, normalizedSaved.revision ?? 0),
        };
        cachedAgendas.set(record.agendaId, bumpedLatest);
        queuedPersistByAgenda.set(record.agendaId, {
          record: bumpedLatest,
          forceIndexWrite: queuedEntry.forceIndexWrite,
        });
      }
      return;
    }

    delete normalizedSaved.needsSchemaResave;
    agendasPendingSchemaResave.delete(record.agendaId);
    agendasWithUnsavedLocalMutations.delete(record.agendaId);
    pendingDeletedPersonIdsByAgenda.delete(record.agendaId);
    pendingDeletedElementIdsByAgenda.delete(record.agendaId);

    const activeMode = storageEngine.getActiveAdapter().mode;
    const stillQueuedOffline =
      activeMode !== 'browser' &&
      ((await storageEngine
        .hasPendingWriteForFile(buildAgendaJsonFilename(cleanRecordId))
        .catch(() => false)) ||
        Boolean(storageEngine.getStatus().usingOfflineFallback) ||
        storageEngine.isDegradedLocalSession());
    if (!stillQueuedOffline) {
      clearOfflineLedgerForAgenda(cleanRecordId);
    } else {
      saveOfflineDirtyLedger();
    }

    cachedAgendas.set(normalizedSaved.agendaId, normalizedSaved);
    if (!remoteDebounceTimers.has(record.agendaId)) {
      const committed = await storageEngine
        .commitWalMutation(cleanRecordId, persistingWalSeq)
        .catch(() => false);
      if (committed && latestWalSeqByAgenda.get(cleanRecordId) === persistingWalSeq) {
        latestWalSeqByAgenda.delete(cleanRecordId);
      }
    }

    // Delta Sync : ne réécrire `index_agendas.json` que si le nom, le nombre d'éléments actifs,
    // l'agenda actif ou la liste des agendas a réellement changé (ou lors d'une création initiale).
    const nextEntries = buildIndexEntriesFromCache();
    const nextIndexSig = computeIndexStructuralSignature(nextEntries, activeAgendaIdState);
    if (
      options?.forceIndexWrite ||
      lastPersistedIndexSignature === null ||
      nextIndexSig !== lastPersistedIndexSignature
    ) {
      await persistIndexNow();
    }

    notifyLocalDbStatus(true, null);
    if (typeof window !== 'undefined') {
      (window as unknown as { __notifyLocalTabSync?: () => void }).__notifyLocalTabSync?.();
    }

    if (
      remoteMergedExtraChanges &&
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function'
    ) {
      try {
        window.dispatchEvent(
          new CustomEvent('standalone-agenda-updated', {
            detail: {
              agendaId: normalizedSaved.agendaId,
              agenda: normalizedSaved,
              isActive: normalizedSaved.agendaId === activeAgendaIdState,
            },
          })
        );
      } catch {
        // ignore
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    notifyLocalDbStatus(false, msg);
    throw err;
  }
}

function persistAgendaAndIndexNow(
  record: AgendaRecord,
  options?: { forceIndexWrite?: boolean }
): Promise<void> {
  const cleanId = sanitizeAgendaId(record.agendaId);
  const existingInFlight = inFlightPersistByAgenda.get(cleanId);
  if (existingInFlight) {
    const prevQueued = queuedPersistByAgenda.get(cleanId);
    queuedPersistByAgenda.set(cleanId, {
      record,
      forceIndexWrite: Boolean(prevQueued?.forceIndexWrite || options?.forceIndexWrite),
    });
    return existingInFlight;
  }

  const runner = (async () => {
    let currentRecord = record;
    let currentForce = Boolean(options?.forceIndexWrite);
    try {
      while (true) {
        await executeSinglePersistAgendaAndIndex(currentRecord, {
          forceIndexWrite: currentForce,
        });
        const nextQueued = queuedPersistByAgenda.get(cleanId);
        if (!nextQueued) {
          break;
        }
        queuedPersistByAgenda.delete(cleanId);
        currentRecord = cachedAgendas.get(cleanId) || nextQueued.record;
        currentForce = nextQueued.forceIndexWrite;
      }
    } finally {
      inFlightPersistByAgenda.delete(cleanId);
      queuedPersistByAgenda.delete(cleanId);
    }
  })();

  inFlightPersistByAgenda.set(cleanId, runner);
  return runner;
}

function schedulePersistAgenda(
  record: AgendaRecord,
  immediate = false,
  debounceInBackground = false
): Promise<void> {
  const isRemote = storageEngine.getActiveAdapter().isRemoteNetworkAdapter;
  const existingTimer = remoteDebounceTimers.get(record.agendaId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    remoteDebounceTimers.delete(record.agendaId);
  }

  if (immediate || (!isRemote && !debounceInBackground)) {
    const waiters = drainDebounceResolvers(record.agendaId);
    return persistAgendaAndIndexNow(record).finally(() => {
      for (const resolve of waiters) resolve();
    });
  }

  // Persistance immédiate dans le cache miroir IndexedDB avant même la fin de la fenêtre de debounce
  void storageEngine
    .stageLocalMirrorSnapshot(buildAgendaJsonFilename(record.agendaId), {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      agendaId: record.agendaId,
      nom: record.nom,
      revision: record.revision && record.revision >= 1 ? record.revision : 1,
      lastModified: record.updatedAt,
      parametres: record.parametres,
      personnes: record.personnes,
      elements: record.elements,
      refTables: record.refTables,
      ...(record.deletedPersonIds?.length ? { deletedPersonIds: record.deletedPersonIds } : {}),
      ...(record.deletedElementIds?.length ? { deletedElementIds: record.deletedElementIds } : {}),
    })
    .catch(() => {});

  const waitMs = isRemote ? 60 : AUTO_SYNC_DEBOUNCE_MS;
  return new Promise<void>((resolve) => {
    const prevResolvers = remoteDebounceResolvers.get(record.agendaId) || [];
    prevResolvers.push(resolve);
    remoteDebounceResolvers.set(record.agendaId, prevResolvers);

    const timer = setTimeout(() => {
      remoteDebounceTimers.delete(record.agendaId);
      const waiters = drainDebounceResolvers(record.agendaId);
      const latest = cachedAgendas.get(record.agendaId) || record;
      persistAgendaAndIndexNow(latest)
        .catch(() => {})
        .finally(() => {
          for (const done of waiters) done();
        });
    }, waitMs);
    remoteDebounceTimers.set(record.agendaId, timer);
  });
}

async function flushDebouncedSavesNow(): Promise<void> {
  const extraDirtyIds = Array.from(agendasWithUnsavedLocalMutations).filter(
    (id) => !remoteDebounceTimers.has(id) && !inFlightPersistByAgenda.has(id)
  );
  if (
    remoteDebounceTimers.size === 0 &&
    inFlightPersistByAgenda.size === 0 &&
    extraDirtyIds.length === 0
  ) {
    if (storageEngine.hasPendingFastOps()) {
      await storageEngine.compactPendingFastOps().catch(() => 0);
    }
    return;
  }
  const pendingIds = Array.from(new Set<string>([...remoteDebounceTimers.keys(), ...extraDirtyIds]));
  await Promise.all(
    pendingIds.map(async (id) => {
      const t = remoteDebounceTimers.get(id);
      if (t) clearTimeout(t);
      remoteDebounceTimers.delete(id);
      const waiters = drainDebounceResolvers(id);
      const rec = cachedAgendas.get(id);
      try {
        if (rec) {
          void stageAgendaMutationInWal(rec);
          await persistAgendaAndIndexNow(rec);
        }
      } finally {
        for (const done of waiters) done();
      }
    })
  );
  if (inFlightPersistByAgenda.size > 0) {
    await Promise.all(Array.from(inFlightPersistByAgenda.values()).map((p) => p.catch(() => {})));
  }
  if (storageEngine.hasPendingFastOps()) {
    await storageEngine.compactPendingFastOps().catch(() => 0);
  }
}

async function reconcileUncommittedWalEntriesOnBoot(): Promise<string[]> {
  const uncommitted = await storageEngine.listUncommittedWalMutations().catch(() => []);
  if (uncommitted.length === 0) {
    return [];
  }
  const recoveredIds: string[] = [];
  for (const walEntry of uncommitted) {
    const walRecord = normalizeLoadedAgendaRecord(walEntry.record);
    const cleanId = walRecord.agendaId;
    const existingLoaded = cachedAgendas.get(cleanId);

    let reconciled: AgendaRecord;
    if (!existingLoaded) {
      reconciled = walRecord;
    } else {
      const mergedRes = mergeAgendaStateForRemoteSync(
        {
          parametres: walRecord.parametres,
          personnes: walRecord.personnes,
          elements: walRecord.elements,
          refTables: walRecord.refTables,
          deletedPersonIds: walEntry.deletedPersonIds,
          deletedElementIds: walEntry.deletedElementIds,
          updatedAt: walRecord.updatedAt || walEntry.savedAtIso,
        },
        {
          parametres: existingLoaded.parametres,
          personnes: existingLoaded.personnes,
          elements: existingLoaded.elements,
          refTables: existingLoaded.refTables,
          deletedPersonIds: existingLoaded.deletedPersonIds,
          deletedElementIds: existingLoaded.deletedElementIds,
          updatedAt: existingLoaded.updatedAt,
        },
        true,
        {
          deletedPersonIds: walEntry.deletedPersonIds,
          deletedElementIds: walEntry.deletedElementIds,
        }
      );
      reconciled = normalizeLoadedAgendaRecord({
        agendaId: cleanId,
        nom: mergedRes.merged.parametres?.liste_nom || walRecord.nom || existingLoaded.nom,
        parametres: mergedRes.merged.parametres,
        personnes: mergedRes.merged.personnes,
        elements: mergedRes.merged.elements,
        refTables: mergedRes.merged.refTables,
        deletedPersonIds: mergedRes.merged.deletedPersonIds,
        deletedElementIds: mergedRes.merged.deletedElementIds,
        revision: Math.max(existingLoaded.revision ?? 0, walRecord.revision ?? 0),
        updatedAt: walEntry.savedAtIso || walRecord.updatedAt || new Date().toISOString(),
      });
    }

    cachedAgendas.set(cleanId, reconciled);
    recoveredIds.push(cleanId);
    try {
      await persistAgendaAndIndexNow(reconciled, { forceIndexWrite: true });
      await storageEngine.commitWalMutation(cleanId, walEntry.walSeq).catch(() => false);
    } catch {
      // Si l'adaptateur externe attend encore une autorisation, l'entrée WAL reste protégée
      agendasWithUnsavedLocalMutations.add(cleanId);
    }
  }
  return recoveredIds;
}

function createRecordFromSeed(seed: {
  agendaId?: string;
  parametres: Parametres;
  personnes: Personne[];
  elements: AgendaElement[];
  refTables?: AgendaReferenceTables;
}): AgendaRecord {
  const rawSeedNom =
    typeof seed.parametres?.liste_nom === 'string' ? seed.parametres.liste_nom : '';
  const nom = (rawSeedNom || DEFAULT_INITIAL_AGENDA_NAME).trim() || DEFAULT_INITIAL_AGENDA_NAME;
  const firstId = sanitizeAgendaId(seed.agendaId || nom);
  return normalizeLoadedAgendaRecord({
    agendaId: firstId,
    nom,
    parametres: {
      ...seed.parametres,
      liste_nom: nom,
      max_server_backups: normalizeMaxServerBackups(
        seed.parametres?.max_server_backups,
        DEFAULT_MAX_SERVER_BACKUPS
      ),
    },
    personnes: seed.personnes,
    elements: seed.elements,
    refTables: seed.refTables,
    updatedAt: new Date().toISOString(),
  });
}

export function isVirginInitialDefaultAgenda(rec: AgendaRecord | null | undefined): boolean {
  if (!rec) return false;
  const cleanId = sanitizeAgendaId(rec.agendaId);
  const rawNom =
    typeof rec.nom === 'string' && rec.nom
      ? rec.nom
      : typeof rec.parametres?.liste_nom === 'string'
        ? rec.parametres.liste_nom
        : '';
  const cleanNom = rawNom.trim();
  if (
    cleanId !== DEFAULT_INITIAL_AGENDA_ID ||
    cleanNom.toLowerCase() !== DEFAULT_INITIAL_AGENDA_NAME.toLowerCase()
  ) {
    return false;
  }
  const realElements = (rec.elements || []).filter((e) => e && !e.isVirtualRecurrence);
  if (realElements.length > 0) {
    return false;
  }
  if ((rec.deletedElementIds?.length ?? 0) > 0 || (rec.deletedPersonIds?.length ?? 0) > 0) {
    return false;
  }
  const people = rec.personnes || [];
  if (people.length > 1) {
    return false;
  }
  if (
    people.length === 1 &&
    (String(people[0]?.prenom || '').trim() !== 'Utilisateur' ||
      String(people[0]?.nom || '').trim() !== '')
  ) {
    return false;
  }
  return true;
}

// Écoute directe unifiée (Node + Navigateur) des rechargements distants sans écraser les mutations locales en cours ni boucler
storageEngine.onRemoteReload((detail) => {
  if (!detail || !detail.data || typeof detail.data !== 'object') return;
  if (detail.file === AGENDA_INDEX_FILENAME) {
    const idxDoc = detail.data as AgendaIndexDocument;
    const remRev = Number(idxDoc.revision) || 0;
    if (remRev > indexRevision) {
      indexRevision = remRev;
    }
    if (idxDoc.activeAgendaId && remoteDebounceTimers.size === 0 && agendasWithUnsavedLocalMutations.size === 0) {
      const cleanActive = sanitizeAgendaId(idxDoc.activeAgendaId);
      if (cachedAgendas.has(cleanActive)) {
        activeAgendaIdState = cleanActive;
        saveUiMeta();
      }
    }
    if (Array.isArray(idxDoc.agendas)) {
      lastPersistedIndexSignature = computeIndexStructuralSignature(
        idxDoc.agendas,
        idxDoc.activeAgendaId || activeAgendaIdState
      );
    }
    const hasMissingCachedAgenda = Array.isArray(idxDoc.agendas)
      && idxDoc.agendas.some((entry) => entry?.agendaId && !cachedAgendas.has(sanitizeAgendaId(entry.agendaId)));
    if (
      hasMissingCachedAgenda &&
      typeof window !== 'undefined' &&
      typeof document !== 'undefined' &&
      inFlightPersistByAgenda.size === 0 &&
      remoteDebounceTimers.size === 0
    ) {
      void OfflineDB.reloadFromStorageEngine();
    }
    return;
  }
  if (detail.agendaId) {
    const cleanId = sanitizeAgendaId(detail.agendaId);
    if (
      agendasWithUnsavedLocalMutations.has(cleanId) ||
      queuedPersistByAgenda.has(cleanId) ||
      remoteDebounceTimers.has(cleanId)
    ) {
      return;
    }
    const doc = detail.data as AgendaFileDocument;
    const normalized = normalizeLoadedAgendaRecord(doc);
    delete normalized.needsSchemaResave;
    cachedAgendas.set(normalized.agendaId, normalized);
    clearOfflineLedgerForAgenda(cleanId);
    if (normalized.agendaId === activeAgendaIdState) {
      syncMaxBackupsFromParams(normalized.parametres);
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(
          new CustomEvent('standalone-agenda-updated', {
            detail: {
              agendaId: normalized.agendaId,
              agenda: normalized,
              isActive: normalized.agendaId === activeAgendaIdState,
            },
          })
        );
      } catch {
        // ignore
      }
    }
  }
});

const OfflineDB = {
  setGranularConflictArbitrator(arbitrator: GranularConflictArbitrator | null): void {
    granularConflictArbitrator = arbitrator;
  },

  async hasOfflineUnsyncedAgendas(): Promise<boolean> {
    if (
      offlineUnsyncedAgendaIds.size > 0 ||
      offlineDeletedElementIdsByAgenda.size > 0 ||
      offlineDeletedPersonIdsByAgenda.size > 0 ||
      agendasWithUnsavedLocalMutations.size > 0
    ) {
      return true;
    }
    if (storageEngine.getStatus().pendingCount > 0) {
      return true;
    }
    for (const cleanId of cachedAgendas.keys()) {
      const hasPending = await storageEngine
        .hasPendingWriteForFile(buildAgendaJsonFilename(cleanId))
        .catch(() => false);
      if (hasPending) return true;
    }
    return false;
  },

  async initAndLoad(defaultSeed: {
    agendaId?: string;
    parametres: Parametres;
    personnes: Personne[];
    elements: AgendaElement[];
    refTables?: AgendaReferenceTables;
  }): Promise<{ activeAgenda: AgendaRecord; summaries: AgendaSummary[] }> {
    loadOfflineDirtyLedger();
    lastBootSeed = defaultSeed;
    lastPersistedIndexSignature = null;

    // 0. Persistance durable du stockage navigateur + restauration du coffre-fort depuis IndexedDB si purgé sur mobile
    await requestPersistentBrowserStorage().catch(() => false);
    await storageEngine.vault.hydrateFromPersistentBackup().catch(() => false);

    const isBrowserDom = typeof window !== 'undefined' && typeof document !== 'undefined';

    // 1. Déverrouillage et reconnexion automatiques immédiats (en navigateur, maintien strict du mode `fsa`)
    const vaultState = storageEngine.vault.getStateSummary();
    if (
      !isBrowserDom &&
      ((vaultState.hasStoredVault && vaultState.persistenceMode === 'quick') ||
        (!vaultState.hasStoredVault && vaultState.persistenceMode === 'none' && vaultState.modeHint !== null))
    ) {
      try {
        const autoCfg = await storageEngine.unlockAndActivateSavedVault();
        if (autoCfg?.googleSheetsClientId !== undefined) {
          await googleSheetsEngine.setClientId(autoCfg.googleSheetsClientId);
        }
      } catch (vaultErr) {
        console.warn('[OfflineDB] Ouverture rapide du coffre-fort ignorée :', vaultErr);
      }
    }

    // 1b. Fusion automatique et archivage dans backups/ des éventuels fichiers doublons de conflit (Proposition 6)
    if (storageEngine.getActiveAdapter().mode !== 'browser') {
      await storageEngine
        .reconcileSyncConflictDuplicates()
        .catch(() => ({ mergedAgendaIds: [], archivedBackupFiles: [] }));
    }

    // 2. Lecture de `index_agendas.json` via `StorageEngine` (avec reconstruction auto si l'index est absent/incomplet)
    let indexDoc: AgendaIndexDocument | null = null;
    try {
      indexDoc = await storageEngine.loadAgendasIndex();
    } catch (idxErr) {
      if (
        !isBrowserDom &&
        storageEngine.getActiveAdapter() instanceof FsaStorageAdapter &&
        idxErr instanceof StorageEngineError &&
        (idxErr.code === 'FSA_NO_DIRECTORY_SELECTED' || idxErr.code === 'FSA_PERMISSION_DENIED')
      ) {
        await storageEngine.fallbackToBrowserOnMissingFsaAtBoot();
        try {
          indexDoc = await storageEngine.loadAgendasIndex();
        } catch {
          indexDoc = null;
        }
      } else if (!(idxErr instanceof StorageEngineError && idxErr.code === 'CORRUPT_JSON_FILE')) {
        console.warn('[OfflineDB] Lecture initiale de index_agendas.json ignorée :', idxErr);
      }
    }
    if (!indexDoc || !Array.isArray(indexDoc.agendas) || indexDoc.agendas.length === 0) {
      indexDoc = await storageEngine.rebuildIndexFromDiscoveredAgendas();
    }

    if (indexDoc && Array.isArray(indexDoc.agendas) && indexDoc.agendas.length > 0) {
      indexRevision = Number(indexDoc.revision) || 1;
      cachedAgendas.clear();
      const loadedRecords = await Promise.all(
        indexDoc.agendas.map(async (entry) => {
          const cleanId = sanitizeAgendaId(entry.agendaId);
          if (!cleanId) return null;
          try {
            const loadedDoc = await storageEngine.loadAgenda(cleanId);
            return loadedDoc ? normalizeLoadedAgendaRecord(loadedDoc) : null;
          } catch (agErr) {
            console.warn(`[OfflineDB] Agenda "${cleanId}" illisible ignoré :`, agErr);
            return null;
          }
        })
      );
      for (const rec of loadedRecords) {
        if (rec) {
          cachedAgendas.set(rec.agendaId, rec);
        }
      }
    } else {
      cachedAgendas.clear();
    }

    // 2b. Rejeu et réconciliation sans perte des éventuelles écritures interrompues dans le journal WAL (Proposition 1)
    lastWalRecoveredAgendaIds = await reconcileUncommittedWalEntriesOnBoot();

    if (cachedAgendas.size > 0) {
      const preferredId = sanitizeAgendaId(
        indexDoc?.activeAgendaId || activeAgendaIdState || lastWalRecoveredAgendaIds[0] || DEFAULT_INITIAL_AGENDA_ID
      );
      const resolvedActive =
        cachedAgendas.get(preferredId) || Array.from(cachedAgendas.values())[0]!;
      activeAgendaIdState = resolvedActive.agendaId;
      lastPersistedIndexSignature = computeIndexStructuralSignature(
        buildIndexEntriesFromCache(),
        activeAgendaIdState
      );
      syncMaxBackupsFromParams(resolvedActive.parametres);
      saveUiMeta();
      notifyLocalDbStatus(true, null);
      return {
        activeAgenda: resolvedActive,
        summaries: this.listAgendas(),
      };
    }

    // 3. Rétrocompatibilité silencieuse : si d'anciens agendas ≤ v1.6.3.2 existent sans `index_agendas.json`,
    //    les convertir automatiquement à la volée sans aucune modale bloquante.
    if (!vaultState.locked || isBrowserDom) {
      try {
        const proposal = await legacyMigrationEngine.detectPendingMigration();
        if (proposal && proposal.agendas.length > 0) {
          await legacyMigrationEngine.convertLegacyAgendasToJson(proposal);
          const reloaded = await this.reloadFromStorageEngine();
          if (reloaded.activeAgenda) {
            return {
              activeAgenda: reloaded.activeAgenda,
              summaries: reloaded.summaries,
            };
          }
        }
      } catch (migErr) {
        console.warn('[OfflineDB] Conversion silencieuse des données héritées ignorée :', migErr);
      }
    }

    // 4. Démarrage direct sur un état vierge prêt à l'emploi (zéro modale d'installation ni agenda d'exemple)
    const initialRecord = createRecordFromSeed(defaultSeed);
    cachedAgendas.clear();
    cachedAgendas.set(initialRecord.agendaId, initialRecord);
    activeAgendaIdState = initialRecord.agendaId;
    syncMaxBackupsFromParams(initialRecord.parametres);
    saveUiMeta();

    if (!vaultState.locked || isBrowserDom) {
      await persistAgendaAndIndexNow(initialRecord, { forceIndexWrite: true });
    }

    return {
      activeAgenda: initialRecord,
      summaries: this.listAgendas(),
    };
  },

  hasOnlyVirginInitialDefaultAgenda(): boolean {
    if (cachedAgendas.size !== 1) return false;
    const only = Array.from(cachedAgendas.values())[0];
    if (!only || !isVirginInitialDefaultAgenda(only)) return false;
    if (
      agendasWithUnsavedLocalMutations.has(only.agendaId) ||
      offlineUnsyncedAgendaIds.has(only.agendaId) ||
      getCombinedPendingDeletedElements(only.agendaId).size > 0 ||
      getCombinedPendingDeletedPersons(only.agendaId).size > 0
    ) {
      return false;
    }
    return true;
  },

  hasNoUserModifiedLocalAgendas(): boolean {
    if (offlineUnsyncedAgendaIds.size > 0) return false;
    return cachedAgendas.size === 0 || this.hasOnlyVirginInitialDefaultAgenda();
  },

  async prepareBeforeInitialDirectoryLink(): Promise<AgendaRecord[]> {
    await flushDebouncedSavesNow();
    const snapshot = Array.from(cachedAgendas.values()).map((rec) => structuredClone(rec));
    if (offlineUnsyncedAgendaIds.size === 0 && this.hasNoUserModifiedLocalAgendas()) {
      await storageEngine.clearAllPendingQueueItems();
    }
    return snapshot;
  },

  async restoreLocalSnapshotAfterFailedLink(snapshot: AgendaRecord[]): Promise<void> {
    if (!Array.isArray(snapshot) || snapshot.length === 0) return;
    cachedAgendas.clear();
    for (const rec of snapshot) {
      cachedAgendas.set(rec.agendaId, structuredClone(rec));
    }
    if (!cachedAgendas.has(activeAgendaIdState)) {
      activeAgendaIdState = snapshot[0].agendaId;
    }
    saveUiMeta();
    for (const rec of cachedAgendas.values()) {
      await persistAgendaAndIndexNow(rec, { forceIndexWrite: true }).catch(() => {});
    }
  },

  clearInMemoryCacheForReset(options?: { keepWal?: boolean }): void {
    for (const timer of remoteDebounceTimers.values()) {
      clearTimeout(timer);
    }
    remoteDebounceTimers.clear();
    for (const id of Array.from(remoteDebounceResolvers.keys())) {
      for (const resolve of drainDebounceResolvers(id)) {
        resolve();
      }
    }
    cachedAgendas.clear();
    activeAgendaIdState = DEFAULT_INITIAL_AGENDA_ID;
    indexRevision = 0;
    lastPersistedIndexSignature = null;
    agendasPendingSchemaResave.clear();
    agendasWithUnsavedLocalMutations.clear();
    pendingDeletedElementIdsByAgenda.clear();
    pendingDeletedPersonIdsByAgenda.clear();
    offlineUnsyncedAgendaIds.clear();
    offlineDeletedElementIdsByAgenda.clear();
    offlineDeletedPersonIdsByAgenda.clear();
    lastPostOfflineSafetyBackupAtByAgenda.clear();
    latestWalSeqByAgenda.clear();
    lastWalRecoveredAgendaIds = [];
    if (!options?.keepWal) {
      saveOfflineDirtyLedger();
      void storageEngine.clearAllWalMutations().catch(() => {});
      void storageEngine.clearAllFormDrafts().catch(() => {});
    }
  },

  /**
   * Recharge l'intégralité des agendas depuis l'adaptateur actif de `StorageEngine`.
   * Si l'adaptateur distant nouvellement activé est vierge (`index_agendas.json` absent),
   * pousse automatiquement les agendas locaux existants vers cet adaptateur.
   * Si le dossier contient déjà des agendas :
   * - un « Nouvel Agenda » initial vierge n'écrase jamais aucun agenda du dossier ;
   * - tout agenda local contenant déjà des éléments saisis est préservé sans perte (avec suffixe en cas de collision).
   */
  async reloadFromStorageEngine(options?: {
    pushLocalIfRemoteEmpty?: boolean;
    previousLocalBeforeLink?: AgendaRecord[];
  }): Promise<{ activeAgenda: AgendaRecord | null; summaries: AgendaSummary[] }> {
    await flushDebouncedSavesNow();
    const adapter = storageEngine.getActiveAdapter();

    let preloadedIndexDoc: AgendaIndexDocument | null = null;

    if (options?.pushLocalIfRemoteEmpty) {
      let remoteHasAgendas = false;
      let directReadFailedWithNetwork = false;
      try {
        const directIndex = await storageEngine.readDirectFromAdapter<AgendaIndexDocument>(AGENDA_INDEX_FILENAME);
        if (directIndex && Array.isArray(directIndex.data?.agendas) && directIndex.data.agendas.length > 0) {
          remoteHasAgendas = true;
          preloadedIndexDoc = directIndex.data;
          await storageEngine.adoptRemoteDocumentInMirror(
            AGENDA_INDEX_FILENAME,
            directIndex.data,
            directIndex.stat
          );
        }
      } catch (readErr) {
        if (readErr instanceof StorageEngineError && readErr.code === 'CORRUPT_JSON_FILE') {
          // L'index est incomplet/endommagé : on tente de reconstruire à partir des fichiers agenda_*.json ci-dessous
          remoteHasAgendas = false;
        } else if (
          adapter.isRemoteNetworkAdapter ||
          (readErr instanceof StorageEngineError && readErr.code === 'FSA_PERMISSION_PROMPT_REQUIRED')
        ) {
          directReadFailedWithNetwork = true;
        } else {
          throw readErr;
        }
      }

      if (!remoteHasAgendas && !directReadFailedWithNetwork) {
        const discoveredIndex = await storageEngine.rebuildIndexFromDiscoveredAgendas();
        if (discoveredIndex && Array.isArray(discoveredIndex.agendas) && discoveredIndex.agendas.length > 0) {
          remoteHasAgendas = true;
          preloadedIndexDoc = discoveredIndex;
        }
      }

      if (!remoteHasAgendas && !directReadFailedWithNetwork) {
        if (cachedAgendas.size === 0 && options?.previousLocalBeforeLink?.length) {
          for (const snap of options.previousLocalBeforeLink) {
            cachedAgendas.set(snap.agendaId, structuredClone(snap));
          }
          if (!cachedAgendas.has(activeAgendaIdState)) {
            activeAgendaIdState = options.previousLocalBeforeLink[0].agendaId;
          }
        }
        await this.pushAllLocalAgendasToActiveAdapter();
        const currentActive =
          cachedAgendas.get(activeAgendaIdState) || Array.from(cachedAgendas.values())[0] || null;
        return {
          activeAgenda: currentActive,
          summaries: this.listAgendas(),
        };
      }
    }

    if (adapter.mode !== 'browser') {
      const conflictRes = await storageEngine
        .reconcileSyncConflictDuplicates()
        .catch(() => ({ mergedAgendaIds: [], archivedBackupFiles: [] }));
      if (conflictRes.mergedAgendaIds.length > 0) {
        preloadedIndexDoc = null;
      }
    }

    let indexDoc: AgendaIndexDocument | null = preloadedIndexDoc;
    let indexCorruptErr: unknown = null;
    if (!indexDoc) {
      try {
        indexDoc = await storageEngine.loadAgendasIndex();
      } catch (err) {
        if (err instanceof StorageEngineError && err.code === 'CORRUPT_JSON_FILE') {
          indexCorruptErr = err;
        } else {
          throw err;
        }
      }
    }

    if (!indexDoc || !Array.isArray(indexDoc.agendas) || indexDoc.agendas.length === 0) {
      indexDoc = await storageEngine.rebuildIndexFromDiscoveredAgendas();
    }

    if (!indexDoc || !Array.isArray(indexDoc.agendas) || indexDoc.agendas.length === 0) {
      if (indexCorruptErr) {
        throw indexCorruptErr;
      }
      notifyLocalDbStatus(true, null);
      const currentActive =
        cachedAgendas.get(activeAgendaIdState) || Array.from(cachedAgendas.values())[0] || null;
      return {
        activeAgenda: currentActive,
        summaries: this.listAgendas(),
      };
    }

    indexRevision = Number(indexDoc.revision) || 1;
    const nextMap = new Map<string, AgendaRecord>();
    let lastAgendaLoadError: unknown = null;

    const candidateRemoteIds = new Set<string>();
    for (const entry of indexDoc.agendas) {
      const cleanId = sanitizeAgendaId(entry.agendaId);
      if (cleanId) candidateRemoteIds.add(cleanId);
    }
    if (options?.pushLocalIfRemoteEmpty && typeof adapter.listAgendaJsonFiles === 'function') {
      try {
        const diskFiles = await adapter.listAgendaJsonFiles();
        for (const f of diskFiles) {
          const m = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(f);
          if (m?.[1]) {
            candidateRemoteIds.add(sanitizeAgendaId(m[1]));
          }
        }
      } catch {
        // ignore
      }
    }

    const preferDirectFromTarget = Boolean(
      (options?.pushLocalIfRemoteEmpty || options?.previousLocalBeforeLink) &&
        adapter.mode !== 'browser'
    );

    const unsyncedLocalRecords = new Map<string, AgendaRecord>();
    const candidateLocalPool = new Map<string, AgendaRecord>();
    for (const rec of options?.previousLocalBeforeLink || []) {
      candidateLocalPool.set(sanitizeAgendaId(rec.agendaId), rec);
    }
    for (const [id, rec] of cachedAgendas.entries()) {
      candidateLocalPool.set(sanitizeAgendaId(id), rec);
    }
    const allKnownIds = new Set<string>([
      ...candidateRemoteIds,
      ...candidateLocalPool.keys(),
      ...offlineUnsyncedAgendaIds,
    ]);
    for (const id of allKnownIds) {
      const fname = buildAgendaJsonFilename(id);
      const hasPendingFile = await storageEngine.hasPendingWriteForFile(fname).catch(() => false);
      const baseDoc =
        adapter.mode !== 'browser'
          ? await storageEngine.getMirrorBaseData<AgendaFileDocument>(fname).catch(() => null)
          : null;
      let localCandidate = candidateLocalPool.get(id) ?? null;
      if (!localCandidate && (hasPendingFile || offlineUnsyncedAgendaIds.has(id))) {
        const mirrorDoc = await storageEngine
          .getMirrorJsonSnapshot<AgendaFileDocument>(fname)
          .catch(() => null);
        if (mirrorDoc) {
          localCandidate = normalizeLoadedAgendaRecord(mirrorDoc);
        }
      }
      if (!localCandidate) continue;
      if (isVirginInitialDefaultAgenda(localCandidate) && !baseDoc && !hasPendingFile) {
        continue;
      }
      const divergedFromBase = baseDoc
        ? !areAgendaRecordContentsEquivalent(localCandidate, normalizeLoadedAgendaRecord(baseDoc))
        : false;
      if (
        hasPendingFile ||
        offlineUnsyncedAgendaIds.has(id) ||
        agendasWithUnsavedLocalMutations.has(id) ||
        divergedFromBase
      ) {
        unsyncedLocalRecords.set(id, localCandidate);
      }
    }

    const reconciledInPlaceIds = new Set<string>();
    let reconciledNeedsIndexPush = false;

    await Promise.all(
      Array.from(candidateRemoteIds).map(async (cleanId) => {
        try {
          const fname = buildAgendaJsonFilename(cleanId);
          const unsyncedLocal = unsyncedLocalRecords.get(cleanId);
          if (unsyncedLocal && adapter.mode !== 'browser') {
            const baseMirrorDoc = await storageEngine
              .getMirrorBaseData<AgendaFileDocument>(fname)
              .catch(() => null);
            const directRes = await storageEngine
              .readDirectFromAdapter<AgendaFileDocument>(fname)
              .catch(() => null);
            if (directRes?.data && (baseMirrorDoc || offlineUnsyncedAgendaIds.has(cleanId))) {
              const remoteDoc = directRes.data;
              const localTombstones = getCombinedPendingDeletedElements(cleanId);
              const localPersonTombstones = getCombinedPendingDeletedPersons(cleanId);
              const baseSnap: SyncMergeSnapshot | null = baseMirrorDoc
                ? {
                    parametres: baseMirrorDoc.parametres,
                    personnes: baseMirrorDoc.personnes || [],
                    elements: baseMirrorDoc.elements || [],
                    refTables: baseMirrorDoc.refTables,
                    deletedElementIds: baseMirrorDoc.deletedElementIds,
                    deletedPersonIds: baseMirrorDoc.deletedPersonIds,
                    updatedAt: baseMirrorDoc.lastModified,
                  }
                : null;
              const localSnap: SyncMergeSnapshot = {
                parametres: unsyncedLocal.parametres,
                personnes: unsyncedLocal.personnes,
                elements: unsyncedLocal.elements,
                refTables: unsyncedLocal.refTables,
                deletedPersonIds: unsyncedLocal.deletedPersonIds,
                deletedElementIds: unsyncedLocal.deletedElementIds,
                updatedAt: unsyncedLocal.updatedAt,
              };
              const remoteSnap: SyncMergeSnapshot = {
                parametres: remoteDoc.parametres,
                personnes: remoteDoc.personnes || [],
                elements: remoteDoc.elements || [],
                refTables: remoteDoc.refTables,
                deletedPersonIds: remoteDoc.deletedPersonIds,
                deletedElementIds: remoteDoc.deletedElementIds,
                updatedAt: remoteDoc.lastModified,
              };
              const mergeRes = mergeAgendaStateForRemoteSync(localSnap, remoteSnap, true, {
                deletedPersonIds: localPersonTombstones,
                deletedElementIds: localTombstones,
                ...(baseSnap ? { baseSnapshot: baseSnap } : {}),
              });
              const localBackupDoc: AgendaFileDocument = {
                schemaVersion: STORAGE_SCHEMA_VERSION,
                agendaId: cleanId,
                nom: unsyncedLocal.nom,
                revision: unsyncedLocal.revision || 1,
                lastModified: unsyncedLocal.updatedAt,
                parametres: unsyncedLocal.parametres,
                personnes: unsyncedLocal.personnes,
                elements: unsyncedLocal.elements,
                refTables: unsyncedLocal.refTables,
                deletedElementIds: unsyncedLocal.deletedElementIds,
                deletedPersonIds: unsyncedLocal.deletedPersonIds,
              };
              const safeguarded = await runOptionCPostOfflineSafeguards({
                agendaId: cleanId,
                agendaName: unsyncedLocal.nom || remoteDoc.nom || cleanId,
                localDocForBackup: localBackupDoc,
                localSnapshot: localSnap,
                remoteSnapshot: remoteSnap,
                baseSnapshot: baseSnap,
                mergedSnapshot: mergeRes.merged,
                localDeletedElementIds: [
                  ...(unsyncedLocal.deletedElementIds || []),
                  ...localTombstones,
                ],
                remoteDeletedElementIds: remoteDoc.deletedElementIds,
              });
              const finalMerged = safeguarded.resolvedSnapshot;
              const needsPush = mergeRes.needsRemotePush || safeguarded.changedFromMerged;
              await storageEngine.adoptRemoteDocumentInMirror(fname, remoteDoc, directRes.stat, {
                forceOverwritePending: true,
              });
              if (needsPush) {
                const savedMerged = await storageEngine.saveAgenda({
                  agendaId: cleanId,
                  nom: finalMerged.parametres?.liste_nom || unsyncedLocal.nom || remoteDoc.nom,
                  parametres: finalMerged.parametres,
                  personnes: finalMerged.personnes,
                  elements: finalMerged.elements,
                  refTables: finalMerged.refTables,
                  ...(finalMerged.deletedPersonIds?.length
                    ? { deletedPersonIds: finalMerged.deletedPersonIds }
                    : {}),
                  ...(finalMerged.deletedElementIds?.length
                    ? { deletedElementIds: finalMerged.deletedElementIds }
                    : {}),
                  revision: Number(remoteDoc.revision) || 1,
                });
                nextMap.set(cleanId, normalizeLoadedAgendaRecord(savedMerged));
                reconciledNeedsIndexPush = true;
              } else {
                nextMap.set(cleanId, normalizeLoadedAgendaRecord(remoteDoc));
              }
              clearOfflineLedgerForAgenda(cleanId);
              reconciledInPlaceIds.add(cleanId);
              return;
            }
          }

          if (preferDirectFromTarget) {
            const directRes = await storageEngine.readDirectFromAdapter<AgendaFileDocument>(fname);
            if (directRes?.data) {
              await storageEngine.adoptRemoteDocumentInMirror(fname, directRes.data, directRes.stat);
              const norm = normalizeLoadedAgendaRecord(directRes.data);
              nextMap.set(norm.agendaId, norm);
              return;
            }
          }
          const doc = await storageEngine.loadAgenda(cleanId);
          if (doc) {
            const norm = normalizeLoadedAgendaRecord(doc);
            nextMap.set(norm.agendaId, norm);
          }
        } catch (agErr) {
          lastAgendaLoadError = agErr;
        }
      })
    );

    // Agendas modifiés hors-ligne mais supprimés sur l'autre appareil entre-temps (Cas 4)
    if (adapter.mode !== 'browser') {
      for (const [cleanId, unsyncedLocal] of unsyncedLocalRecords.entries()) {
        if (nextMap.has(cleanId) || reconciledInPlaceIds.has(cleanId)) continue;
        const fname = buildAgendaJsonFilename(cleanId);
        const baseMirrorDoc = await storageEngine
          .getMirrorBaseData<AgendaFileDocument>(fname)
          .catch(() => null);
        if (!baseMirrorDoc) continue;
        const localBackupDoc: AgendaFileDocument = {
          schemaVersion: STORAGE_SCHEMA_VERSION,
          agendaId: cleanId,
          nom: unsyncedLocal.nom,
          revision: unsyncedLocal.revision || 1,
          lastModified: unsyncedLocal.updatedAt,
          parametres: unsyncedLocal.parametres,
          personnes: unsyncedLocal.personnes,
          elements: unsyncedLocal.elements,
          refTables: unsyncedLocal.refTables,
        };
        await triggerPostOfflineSafetyBackupIfNeeded(localBackupDoc);
        let choice: SyncConflictResolutionChoice = 'keep_both';
        if (granularConflictArbitrator) {
          const cid = `${cleanId}:agenda_rem_del`;
          const decisions = await granularConflictArbitrator([
            {
              conflictId: cid,
              agendaId: cleanId,
              agendaName: unsyncedLocal.nom || cleanId,
              kind: 'agenda_deleted_remotely_local_modified',
              title: `Agenda « ${unsyncedLocal.nom || cleanId} »`,
              localSummary: `Agenda modifié hors-ligne sur cet appareil (${countActiveElementsForAgenda(unsyncedLocal.elements)} élément(s) actif(s))`,
              remoteSummary: `Agenda entier supprimé sur l'autre appareil`,
            },
          ]);
          choice = decisions[cid] || 'keep_both';
        }
        reconciledInPlaceIds.add(cleanId);
        clearOfflineLedgerForAgenda(cleanId);
        if (choice !== 'keep_remote') {
          const savedRestored = await storageEngine.saveAgenda({
            agendaId: cleanId,
            nom: unsyncedLocal.nom,
            parametres: unsyncedLocal.parametres,
            personnes: unsyncedLocal.personnes,
            elements: unsyncedLocal.elements,
            refTables: unsyncedLocal.refTables,
            ...(unsyncedLocal.deletedPersonIds?.length
              ? { deletedPersonIds: unsyncedLocal.deletedPersonIds }
              : {}),
            ...(unsyncedLocal.deletedElementIds?.length
              ? { deletedElementIds: unsyncedLocal.deletedElementIds }
              : {}),
          });
          nextMap.set(cleanId, normalizeLoadedAgendaRecord(savedRestored));
          reconciledNeedsIndexPush = true;
        }
      }
    }

    if (nextMap.size === 0 && lastAgendaLoadError) {
      throw lastAgendaLoadError;
    }

    let preservedLocalAdded = reconciledNeedsIndexPush;
    if (
      nextMap.size > 0 &&
      Array.isArray(options?.previousLocalBeforeLink) &&
      options.previousLocalBeforeLink.length > 0
    ) {
      for (const localRec of options.previousLocalBeforeLink) {
        if (reconciledInPlaceIds.has(sanitizeAgendaId(localRec.agendaId))) {
          continue;
        }
        if (isVirginInitialDefaultAgenda(localRec)) {
          // Ne jamais écraser ni polluer un dossier existant avec un « Nouvel Agenda » initial vierge
          continue;
        }
        const realLocalElements = (localRec.elements || []).filter(
          (e) => e && !e.isVirtualRecurrence
        );
        const colliding =
          nextMap.get(localRec.agendaId) ||
          Array.from(nextMap.values()).find(
            (r) => r.nom.trim().toLowerCase() === localRec.nom.trim().toLowerCase()
          );

        if (realLocalElements.length === 0 && colliding) {
          continue;
        }
        if (realLocalElements.length === 0 && localRec.agendaId === DEFAULT_INITIAL_AGENDA_ID) {
          continue;
        }

        if (colliding) {
          const collidingReal = (colliding.elements || []).filter(
            (e) => e && !e.isVirtualRecurrence
          );
          const sameElements =
            JSON.stringify(realLocalElements.map((e) => ({ ...e, updatedAt: undefined }))) ===
            JSON.stringify(collidingReal.map((e) => ({ ...e, updatedAt: undefined })));
          if (sameElements) {
            continue;
          }

          let suffix = 2;
          let targetNom = `${localRec.nom} (${suffix})`;
          let targetId = sanitizeAgendaId(`${localRec.agendaId}_${suffix}`);
          while (
            nextMap.has(targetId) ||
            Array.from(nextMap.values()).some(
              (r) => r.nom.trim().toLowerCase() === targetNom.trim().toLowerCase()
            )
          ) {
            suffix++;
            targetNom = `${localRec.nom} (${suffix})`;
            targetId = sanitizeAgendaId(`${localRec.agendaId}_${suffix}`);
          }

          const savedCopy = await storageEngine.saveAgenda({
            agendaId: targetId,
            nom: targetNom,
            parametres: {
              ...localRec.parametres,
              liste_nom: targetNom,
              liste_fichier: `${targetNom}.zip`,
            },
            personnes: localRec.personnes,
            elements: realLocalElements,
            refTables: localRec.refTables,
            ...(localRec.deletedPersonIds?.length
              ? { deletedPersonIds: localRec.deletedPersonIds }
              : {}),
            ...(localRec.deletedElementIds?.length
              ? { deletedElementIds: localRec.deletedElementIds }
              : {}),
          });
          nextMap.set(targetId, normalizeLoadedAgendaRecord(savedCopy));
          preservedLocalAdded = true;
        } else {
          const savedLocal = await storageEngine.saveAgenda({
            agendaId: localRec.agendaId,
            nom: localRec.nom,
            parametres: localRec.parametres,
            personnes: localRec.personnes,
            elements: realLocalElements,
            refTables: localRec.refTables,
            ...(localRec.deletedPersonIds?.length
              ? { deletedPersonIds: localRec.deletedPersonIds }
              : {}),
            ...(localRec.deletedElementIds?.length
              ? { deletedElementIds: localRec.deletedElementIds }
              : {}),
          });
          nextMap.set(localRec.agendaId, normalizeLoadedAgendaRecord(savedLocal));
          preservedLocalAdded = true;
        }
      }
    }

    if (nextMap.size > 0) {
      cachedAgendas = nextMap;
      const preferredId = sanitizeAgendaId(indexDoc.activeAgendaId || activeAgendaIdState);
      const active = cachedAgendas.get(preferredId) || Array.from(cachedAgendas.values())[0]!;
      activeAgendaIdState = active.agendaId;
      if (preservedLocalAdded) {
        await persistIndexNow();
      } else {
        lastPersistedIndexSignature = computeIndexStructuralSignature(
          buildIndexEntriesFromCache(),
          activeAgendaIdState
        );
      }
      syncMaxBackupsFromParams(active.parametres);
      saveUiMeta();
      notifyLocalDbStatus(true, null);

      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        try {
          window.dispatchEvent(
            new CustomEvent('standalone-agenda-updated', {
              detail: { agendaId: active.agendaId, agenda: active, isActive: true, fullReload: true },
            })
          );
        } catch {
          // ignore
        }
      }

      return {
        activeAgenda: active,
        summaries: this.listAgendas(),
      };
    }

    notifyLocalDbStatus(true, null);
    return {
      activeAgenda: cachedAgendas.get(activeAgendaIdState) || null,
      summaries: this.listAgendas(),
    };
  },

  /**
   * Interroge le dossier/serveur partagé (Google Drive local `fsa`, Cloud `gdrive`/`onedrive`, `webdav`, `php`)
   * sans écraser les données distantes avec un état RAM obsolète :
   * - Tire les révisions plus récentes créées sur un autre appareil (Smartphone ↔ PC).
   * - Fusionne automatiquement en 3-voies s'il existe des modifications locales non synchronisées.
   * - Ne déclenche un rafraîchissement UI que si au moins un agenda a réellement évolué.
   */
  async pullAndMergeFromRemoteStorage(options?: {
    forceFullCheck?: boolean;
    checkIndexAndActive?: boolean;
    bypassPeekCache?: boolean;
  }): Promise<{ updated: boolean; updatedAgendaIds: string[] }> {
    if (activePullPromise) {
      return activePullPromise;
    }

    activePullPromise = (async () => {
      await flushDebouncedSavesNow();
      await storageEngine.flushPendingSyncQueue();

      const adapter = storageEngine.getActiveAdapter();
      if (adapter.mode === 'browser') {
        return { updated: false, updatedAgendaIds: [] };
      }
      if (adapter.isRemoteNetworkAdapter && !storageEngine.getStatus().online) {
        return { updated: false, updatedAgendaIds: [] };
      }

      const updatedAgendaIds: string[] = [];
      const hasAnyLocalUnsynced =
        agendasWithUnsavedLocalMutations.size > 0 ||
        offlineUnsyncedAgendaIds.size > 0 ||
        pendingDeletedElementIdsByAgenda.size > 0 ||
        pendingDeletedPersonIdsByAgenda.size > 0 ||
        offlineDeletedElementIdsByAgenda.size > 0 ||
        offlineDeletedPersonIdsByAgenda.size > 0;

      // Vérification passive au retour de focus (`checkIndexAndActive: true`) :
      // contrôle en parallèle `index_agendas.json` et l'agenda actif.
      if (!options?.forceFullCheck && options?.checkIndexAndActive) {
        const activeId = sanitizeAgendaId(activeAgendaIdState);
        if (!hasAnyLocalUnsynced && activeId && cachedAgendas.has(activeId)) {
          try {
            const [idxCheck, activeCheck] = await Promise.all([
              storageEngine.checkFileTimestampChanged(AGENDA_INDEX_FILENAME),
              storageEngine.checkFileTimestampChanged(buildAgendaJsonFilename(activeId)),
            ]);
            if (!idxCheck.changed && !activeCheck.changed) {
              return { updated: false, updatedAgendaIds: [] };
            }
            if (idxCheck.changed) {
              options = { ...options, forceFullCheck: true };
            }
          } catch {
            return { updated: false, updatedAgendaIds: [] };
          }
        }
      }

      // Vérification silencieuse périodique par défaut (`forceFullCheck` et `checkIndexAndActive` absents / false) :
      // vérifie UNIQUEMENT l'horodatage (`statJson`) du fichier de l'agenda actif.
      if (!options?.forceFullCheck && !options?.checkIndexAndActive) {
        const activeId = sanitizeAgendaId(activeAgendaIdState);
        if (!activeId) {
          return { updated: false, updatedAgendaIds: [] };
        }

        const activeHasLocalUnsynced =
          agendasWithUnsavedLocalMutations.has(activeId) ||
          offlineUnsyncedAgendaIds.has(activeId) ||
          getCombinedPendingDeletedElements(activeId).size > 0 ||
          getCombinedPendingDeletedPersons(activeId).size > 0;

        if (!activeHasLocalUnsynced && cachedAgendas.has(activeId)) {
          try {
            const tsCheck = await storageEngine.checkFileTimestampChanged(
              buildAgendaJsonFilename(activeId)
            );
            if (!tsCheck.changed) {
              return { updated: false, updatedAgendaIds: [] };
            }
          } catch {
            return { updated: false, updatedAgendaIds: [] };
          }
        }
      }

      // Fusion automatique et archivage dans backups/ des éventuels doublons de conflit créés par Drive/OneDrive/WebDAV
      const reconciledConflictAgendaIds = new Set<string>();
      if (
        Boolean(
          options?.forceFullCheck ||
            options?.checkIndexAndActive ||
            adapter.hasDetectedConflictDuplicates?.()
        )
      ) {
        const conflictRes = await storageEngine
          .reconcileSyncConflictDuplicates()
          .catch(() => ({ mergedAgendaIds: [], archivedBackupFiles: [] }));
        for (const mergedId of conflictRes.mergedAgendaIds) {
          reconciledConflictAgendaIds.add(sanitizeAgendaId(mergedId));
        }
      }

      let peekedStats: Awaited<ReturnType<typeof storageEngine.peekAdapterChanges>> = null;
      const changedFilesFromPeek = new Set<string>();
      if (
        options?.forceFullCheck &&
        !options?.bypassPeekCache &&
        cachedAgendas.size > 0 &&
        !hasAnyLocalUnsynced &&
        reconciledConflictAgendaIds.size === 0
      ) {
        try {
          peekedStats = await storageEngine.peekAdapterChanges();
        } catch {
          peekedStats = null;
        }
        if (peekedStats) {
          for (const [fname, stat] of peekedStats.entries()) {
            const prev = storageEngine.getLastKnownRemoteStat(fname);
            const agMatch = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(fname);
            const agId = agMatch?.[1] ? sanitizeAgendaId(agMatch[1]) : null;
            if (agId && !cachedAgendas.has(agId)) {
              changedFilesFromPeek.add(fname);
              continue;
            }
            if (!prev) {
              changedFilesFromPeek.add(fname);
              continue;
            }
            const sameMtime =
              stat.mtimeMs !== null && prev.mtimeMs !== null
                ? stat.mtimeMs === prev.mtimeMs
                : Boolean(stat.mtimeIso) && Boolean(prev.mtimeIso) && stat.mtimeIso === prev.mtimeIso;
            const sameSize = stat.size === prev.size;
            if (!sameMtime || !sameSize) {
              changedFilesFromPeek.add(fname);
            }
          }
          if (changedFilesFromPeek.size === 0) {
            return { updated: false, updatedAgendaIds: [] };
          }
        }
      }

      const endSyncHourglass = appActivityTracker.beginOperation(
        'sync',
        'Lecture/Écriture en cours...'
      );
      try {
      let remoteIndexDoc: AgendaIndexDocument | null = null;
      const shouldReadRemoteIndex = Boolean(options?.forceFullCheck) && (
        !peekedStats || changedFilesFromPeek.has(AGENDA_INDEX_FILENAME)
      );
      if (shouldReadRemoteIndex) {
        try {
          const directIdx = await storageEngine.readDirectFromAdapter<AgendaIndexDocument>(
            AGENDA_INDEX_FILENAME
          );
          remoteIndexDoc = directIdx?.data ?? null;
        } catch (err) {
          if (
            adapter.isRemoteNetworkAdapter ||
            (err instanceof StorageEngineError &&
              (err.code === 'FSA_PERMISSION_PROMPT_REQUIRED' || err.code === 'FSA_NO_DIRECTORY_SELECTED'))
          ) {
            return { updated: false, updatedAgendaIds: [] };
          }
          if (!(err instanceof StorageEngineError && err.code === 'CORRUPT_JSON_FILE')) {
            throw err;
          }
        }
      }

      const candidateAgendaIds = new Set<string>(reconciledConflictAgendaIds);
      if (!options?.forceFullCheck) {
        if (activeAgendaIdState) {
          candidateAgendaIds.add(sanitizeAgendaId(activeAgendaIdState));
        }
      } else {
        for (const dirtyOfflineId of offlineUnsyncedAgendaIds) {
          candidateAgendaIds.add(sanitizeAgendaId(dirtyOfflineId));
        }
        if (peekedStats && changedFilesFromPeek.size > 0) {
          for (const fname of changedFilesFromPeek) {
            const m = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(fname);
            if (m?.[1]) {
              candidateAgendaIds.add(sanitizeAgendaId(m[1]));
            }
          }
        }

        if (remoteIndexDoc && Array.isArray(remoteIndexDoc.agendas)) {
          for (const entry of remoteIndexDoc.agendas) {
            const cleanId = sanitizeAgendaId(entry.agendaId);
            if (!cleanId) continue;
            const localRec = cachedAgendas.get(cleanId);
            if (
              !localRec ||
              (Number(entry.revision) || 0) !== (Number(localRec.revision) || 0) ||
              (entry.lastModified || '') !== (localRec.updatedAt || '') ||
              !peekedStats
            ) {
              candidateAgendaIds.add(cleanId);
            }
          }
        }

        if (!peekedStats) {
          if (activeAgendaIdState) {
            candidateAgendaIds.add(sanitizeAgendaId(activeAgendaIdState));
          }
          if (typeof adapter.listAgendaJsonFiles === 'function') {
            try {
              const files = await adapter.listAgendaJsonFiles();
              for (const f of files) {
                const m = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(f);
                if (m && m[1]) {
                  candidateAgendaIds.add(sanitizeAgendaId(m[1]));
                }
              }
            } catch {
              // ignore
            }
          }
        }
      }

      // Lecture parallèle de tous les agendas candidats via Promise.all()
      const candidateList = Array.from(candidateAgendaIds);
      const remoteAgendaResults = await Promise.all(
        candidateList.map(async (agendaId) => {
          try {
            const res = await storageEngine.readDirectFromAdapter<AgendaFileDocument>(
              buildAgendaJsonFilename(agendaId)
            );
            return { agendaId, res };
          } catch {
            return { agendaId, res: null };
          }
        })
      );

      let needsIndexUpdatePush = false;
      for (const { agendaId, res: remoteAgendaRes } of remoteAgendaResults) {
        if (!remoteAgendaRes?.data) {
          // Cas 4 : Agenda entier supprimé sur l'autre appareil alors qu'il a été modifié hors-ligne ici
          const localRecDeletedRemotely = cachedAgendas.get(agendaId);
          if (options?.forceFullCheck && remoteIndexDoc && localRecDeletedRemotely) {
            const listedInRemoteIndex = Boolean(
              remoteIndexDoc.agendas?.some((e) => sanitizeAgendaId(e.agendaId) === agendaId)
            );
            if (!listedInRemoteIndex) {
              const baseMirrorDeleted = await storageEngine
                .getMirrorBaseData<AgendaFileDocument>(buildAgendaJsonFilename(agendaId))
                .catch(() => null);
              const hasLocalOfflineMods =
                offlineUnsyncedAgendaIds.has(agendaId) ||
                agendasWithUnsavedLocalMutations.has(agendaId) ||
                (baseMirrorDeleted
                  ? !areAgendaRecordContentsEquivalent(
                      localRecDeletedRemotely,
                      normalizeLoadedAgendaRecord(baseMirrorDeleted)
                    )
                  : false);
              if (baseMirrorDeleted && hasLocalOfflineMods) {
                const backupDoc: AgendaFileDocument = {
                  schemaVersion: STORAGE_SCHEMA_VERSION,
                  agendaId,
                  nom: localRecDeletedRemotely.nom,
                  revision: localRecDeletedRemotely.revision || 1,
                  lastModified: localRecDeletedRemotely.updatedAt,
                  parametres: localRecDeletedRemotely.parametres,
                  personnes: localRecDeletedRemotely.personnes,
                  elements: localRecDeletedRemotely.elements,
                  refTables: localRecDeletedRemotely.refTables,
                };
                await triggerPostOfflineSafetyBackupIfNeeded(backupDoc);
                let choice: SyncConflictResolutionChoice = 'keep_both';
                if (granularConflictArbitrator) {
                  const cid = `${agendaId}:agenda_rem_del`;
                  const decisions = await granularConflictArbitrator([
                    {
                      conflictId: cid,
                      agendaId,
                      agendaName: localRecDeletedRemotely.nom || agendaId,
                      kind: 'agenda_deleted_remotely_local_modified',
                      title: `Agenda « ${localRecDeletedRemotely.nom || agendaId} »`,
                      localSummary: `Agenda modifié hors-ligne sur cet appareil (${countActiveElementsForAgenda(localRecDeletedRemotely.elements)} élément(s) actif(s))`,
                      remoteSummary: `Agenda entier supprimé sur l'autre appareil`,
                    },
                  ]);
                  choice = decisions[cid] || 'keep_both';
                }
                clearOfflineLedgerForAgenda(agendaId);
                if (choice === 'keep_remote') {
                  cachedAgendas.delete(agendaId);
                  updatedAgendaIds.push(agendaId);
                } else {
                  await persistAgendaAndIndexNow(localRecDeletedRemotely, { forceIndexWrite: true });
                  updatedAgendaIds.push(agendaId);
                  needsIndexUpdatePush = true;
                }
              }
            }
          }
          continue;
        }

        const remoteDoc = remoteAgendaRes.data;
        const localRec = cachedAgendas.get(agendaId);
        const remoteRev = Number(remoteDoc.revision) || 0;
        const localRev = Number(localRec?.revision) || 0;
        const remoteMod = remoteDoc.lastModified || '';
        const localMod = localRec?.updatedAt || '';

        const combinedPendingDelElements = getCombinedPendingDeletedElements(agendaId);
        const combinedPendingDelPersons = getCombinedPendingDeletedPersons(agendaId);
        const hasLocalUnsynced =
          agendasWithUnsavedLocalMutations.has(agendaId) ||
          offlineUnsyncedAgendaIds.has(agendaId) ||
          combinedPendingDelElements.size > 0 ||
          combinedPendingDelPersons.size > 0;

        if (localRec && !hasLocalUnsynced && remoteRev === localRev && remoteMod === localMod) {
          if (reconciledConflictAgendaIds.has(agendaId) && !updatedAgendaIds.includes(agendaId)) {
            updatedAgendaIds.push(agendaId);
          }
          continue;
        }

        if (!localRec) {
          const adopted = normalizeLoadedAgendaRecord(remoteDoc);
          cachedAgendas.set(agendaId, adopted);
          await storageEngine.adoptRemoteDocumentInMirror(
            buildAgendaJsonFilename(agendaId),
            remoteDoc,
            remoteAgendaRes.stat
          );
          if (agendaId === activeAgendaIdState) {
            syncMaxBackupsFromParams(adopted.parametres);
          }
          updatedAgendaIds.push(agendaId);
          if (
            remoteIndexDoc &&
            !remoteIndexDoc.agendas?.some((e) => sanitizeAgendaId(e.agendaId) === agendaId)
          ) {
            needsIndexUpdatePush = true;
          }
          continue;
        }

        const baseMirrorDoc = reconciledConflictAgendaIds.has(agendaId)
          ? null
          : await storageEngine
              .getMirrorBaseData<AgendaFileDocument>(buildAgendaJsonFilename(agendaId))
              .catch(() => null);

        const baseNormalizedForDiff = baseMirrorDoc ? normalizeLoadedAgendaRecord(baseMirrorDoc) : null;
        const localDivergedFromBase = Boolean(
          hasLocalUnsynced ||
            (baseNormalizedForDiff &&
              (localRev !== (Number(baseMirrorDoc?.revision) || 0) ||
                !areAgendaRecordContentsEquivalent(localRec, baseNormalizedForDiff)))
        );

        const remoteLooksWiped = isSuspiciousAgendaRemoteWipe({
          localElements: localRec.elements,
          baseElements: baseNormalizedForDiff?.elements,
          remoteElements: remoteDoc.elements,
          remoteDeletedElementIds: remoteDoc.deletedElementIds,
          localDeletedElementIds: combinedPendingDelElements,
        });

        if (!localDivergedFromBase && !remoteLooksWiped) {
          if (localRev > remoteRev && remoteRev > 0 && !baseMirrorDoc) {
            continue;
          }
          const adopted = normalizeLoadedAgendaRecord(remoteDoc);
          const contentActuallyChanged =
            adopted.revision !== localRec.revision ||
            adopted.updatedAt !== localRec.updatedAt ||
            !areAgendaRecordContentsEquivalent(adopted, localRec);

          cachedAgendas.set(agendaId, adopted);
          await storageEngine.adoptRemoteDocumentInMirror(
            buildAgendaJsonFilename(agendaId),
            remoteDoc,
            remoteAgendaRes.stat
          );
          if (agendaId === activeAgendaIdState) {
            syncMaxBackupsFromParams(adopted.parametres);
          }
          if (contentActuallyChanged || reconciledConflictAgendaIds.has(agendaId)) {
            updatedAgendaIds.push(agendaId);
          }
          if (
            remoteIndexDoc &&
            !remoteIndexDoc.agendas?.some((e) => sanitizeAgendaId(e.agendaId) === agendaId)
          ) {
            needsIndexUpdatePush = true;
          }
          continue;
        }

        // L'appareil local et le stockage distant ont divergé : consolidation 3-voies Option C sans perte
        const localSnapForMerge: SyncMergeSnapshot = {
          parametres: localRec.parametres,
          personnes: localRec.personnes,
          elements: localRec.elements,
          refTables: localRec.refTables,
          deletedPersonIds: localRec.deletedPersonIds,
          deletedElementIds: localRec.deletedElementIds,
          updatedAt: localRec.updatedAt,
        };
        const remoteSnapForMerge: SyncMergeSnapshot = {
          parametres: remoteDoc.parametres,
          personnes: remoteDoc.personnes || [],
          elements: remoteDoc.elements || [],
          refTables: remoteDoc.refTables,
          deletedPersonIds: remoteDoc.deletedPersonIds,
          deletedElementIds: remoteDoc.deletedElementIds,
          updatedAt: remoteDoc.lastModified,
        };
        const baseSnapForMerge: SyncMergeSnapshot | null = baseMirrorDoc
          ? {
              parametres: baseMirrorDoc.parametres,
              personnes: baseMirrorDoc.personnes || [],
              elements: baseMirrorDoc.elements || [],
              refTables: baseMirrorDoc.refTables,
              deletedPersonIds: baseMirrorDoc.deletedPersonIds,
              deletedElementIds: baseMirrorDoc.deletedElementIds,
              updatedAt: baseMirrorDoc.lastModified,
            }
          : null;

        const mergeRes = mergeAgendaStateForRemoteSync(
          localSnapForMerge,
          remoteSnapForMerge,
          true,
          {
            deletedPersonIds: combinedPendingDelPersons,
            deletedElementIds: combinedPendingDelElements,
            ...(baseSnapForMerge ? { baseSnapshot: baseSnapForMerge } : {}),
          }
        );

        const localBackupDoc: AgendaFileDocument = {
          schemaVersion: STORAGE_SCHEMA_VERSION,
          agendaId,
          nom: localRec.nom,
          revision: localRec.revision || 1,
          lastModified: localRec.updatedAt,
          parametres: localRec.parametres,
          personnes: localRec.personnes,
          elements: localRec.elements,
          refTables: localRec.refTables,
          deletedPersonIds: localRec.deletedPersonIds,
          deletedElementIds: localRec.deletedElementIds,
        };

        const safeguarded = await runOptionCPostOfflineSafeguards({
          agendaId,
          agendaName: localRec.nom || remoteDoc.nom || agendaId,
          localDocForBackup: localBackupDoc,
          localSnapshot: localSnapForMerge,
          remoteSnapshot: remoteSnapForMerge,
          baseSnapshot: baseSnapForMerge,
          mergedSnapshot: mergeRes.merged,
          localDeletedElementIds: [
            ...(localRec.deletedElementIds || []),
            ...combinedPendingDelElements,
          ],
          remoteDeletedElementIds: remoteDoc.deletedElementIds,
        });

        const finalMerged = safeguarded.resolvedSnapshot;
        const effectiveNeedsPush = mergeRes.needsRemotePush || safeguarded.changedFromMerged;

        const mergedRec = normalizeLoadedAgendaRecord({
          agendaId,
          nom: finalMerged.parametres?.liste_nom || localRec.nom || remoteDoc.nom,
          parametres: finalMerged.parametres,
          personnes: finalMerged.personnes,
          elements: finalMerged.elements,
          refTables: finalMerged.refTables,
          deletedPersonIds: finalMerged.deletedPersonIds,
          deletedElementIds: finalMerged.deletedElementIds,
          revision: remoteRev > 0 ? remoteRev : Math.max(localRev, remoteRev),
          updatedAt: effectiveNeedsPush
            ? new Date().toISOString()
            : remoteDoc.lastModified || localRec.updatedAt,
        });
        cachedAgendas.set(agendaId, mergedRec);
        updatedAgendaIds.push(agendaId);

        await storageEngine.adoptRemoteDocumentInMirror(
          buildAgendaJsonFilename(agendaId),
          remoteDoc,
          remoteAgendaRes.stat,
          { forceOverwritePending: true }
        );

        if (effectiveNeedsPush) {
          await persistAgendaAndIndexNow(mergedRec, { forceIndexWrite: true });
        } else {
          agendasWithUnsavedLocalMutations.delete(agendaId);
          pendingDeletedElementIdsByAgenda.delete(agendaId);
          pendingDeletedPersonIdsByAgenda.delete(agendaId);
          clearOfflineLedgerForAgenda(agendaId);
        }
      }

      if (remoteIndexDoc) {
        const remIdxRev = Number(remoteIndexDoc.revision) || 0;
        if (remIdxRev > indexRevision) {
          indexRevision = remIdxRev;
        }
        lastPersistedIndexSignature = computeIndexStructuralSignature(
          remoteIndexDoc.agendas || buildIndexEntriesFromCache(),
          remoteIndexDoc.activeAgendaId || activeAgendaIdState
        );
        await storageEngine.adoptRemoteDocumentInMirror(AGENDA_INDEX_FILENAME, remoteIndexDoc);
      }

      if (needsIndexUpdatePush && cachedAgendas.size > 0) {
        await persistIndexNow().catch(() => {});
      }

      if (updatedAgendaIds.length > 0 && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        const activeRec = cachedAgendas.get(activeAgendaIdState) || Array.from(cachedAgendas.values())[0] || null;
        if (activeRec) {
          activeAgendaIdState = activeRec.agendaId;
          saveUiMeta();
          try {
            window.dispatchEvent(
              new CustomEvent('standalone-agenda-updated', {
                detail: {
                  agendaId: updatedAgendaIds.includes(activeRec.agendaId)
                    ? activeRec.agendaId
                    : updatedAgendaIds[0],
                  agenda: activeRec,
                  isActive: updatedAgendaIds.includes(activeRec.agendaId),
                  fromRemotePull: true,
                },
              })
            );
          } catch {
            // ignore
          }
        }
      }

      if (!this.hasPendingSaves() && storageEngine.getStatus().badgeColor === 'green') {
        notifyLocalDbStatus(true, null);
      }
      return { updated: updatedAgendaIds.length > 0, updatedAgendaIds };
      } finally {
        endSyncHourglass();
      }
    })();

    try {
      return await activePullPromise;
    } finally {
      activePullPromise = null;
    }
  },

  /**
   * Surveillance passive des modifications externes au retour de focus sur l'onglet (`window` `focus` ou `visibilitychange`).
   * Ignore les événements survenant pendant les 1 500 ms qui suivent une écriture locale de cette instance (`lastLocalWriteTimestamp`)
   * afin d'éviter toute relecture concurrente pendant la synchronisation Google Drive Desktop / OneDrive.
   */
  async checkExternalUpdatesOnFocus(): Promise<{ updated: boolean; updatedAgendaIds: string[] }> {
    if (this.hasPendingSaves() || storageEngine.isWithinLocalWriteCooldown(LOCAL_WRITE_FOCUS_COOLDOWN_MS)) {
      return { updated: false, updatedAgendaIds: [] };
    }
    return this.pullAndMergeFromRemoteStorage({ checkIndexAndActive: true });
  },

  getLastLocalWriteTimestamp(): number {
    return storageEngine.getLastLocalWriteTimestamp();
  },

  isWithinLocalWriteCooldown(cooldownMs: number = LOCAL_WRITE_FOCUS_COOLDOWN_MS): boolean {
    return storageEngine.isWithinLocalWriteCooldown(cooldownMs);
  },

  async pushAllLocalAgendasToActiveAdapter(): Promise<void> {
    await flushDebouncedSavesNow();
    if (cachedAgendas.size === 0 && lastBootSeed) {
      const seeded = createRecordFromSeed(lastBootSeed);
      cachedAgendas.set(seeded.agendaId, seeded);
      activeAgendaIdState = seeded.agendaId;
    }
    await Promise.all(
      Array.from(cachedAgendas.values()).map(async (rec) => {
        const saved = await storageEngine.saveAgenda({
          agendaId: rec.agendaId,
          nom: rec.nom,
          parametres: rec.parametres,
          personnes: rec.personnes,
          elements: rec.elements,
          refTables: rec.refTables,
          ...(rec.deletedPersonIds?.length ? { deletedPersonIds: rec.deletedPersonIds } : {}),
          ...(rec.deletedElementIds?.length ? { deletedElementIds: rec.deletedElementIds } : {}),
        });
        rec.revision = saved.revision;
        rec.updatedAt = saved.lastModified;
        cachedAgendas.set(rec.agendaId, rec);
      })
    );
    indexRevision = 0;
    await persistIndexNow();
    notifyLocalDbStatus(true, null);
  },

  listAgendas(): AgendaSummary[] {
    return Array.from(cachedAgendas.values())
      .map((a) => {
        const leaf = computeAgendaLeafStatusBreakdown(a.elements, a.refTables);
        return {
          agendaId: a.agendaId,
          nom: a.nom,
          elementCount: countActiveElementsForAgenda(a.elements),
          activeCount: leaf.activeCount,
          completedCount: leaf.completedCount,
          trashCount: leaf.trashCount,
          updatedAt: a.updatedAt,
        };
      })
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }));
  },

  getActiveAgendaId(): string {
    return activeAgendaIdState;
  },

  getAgenda(agendaId: string): AgendaRecord | null {
    return cachedAgendas.get(sanitizeAgendaId(agendaId)) || cachedAgendas.get(agendaId) || null;
  },

  getAllAgendas(): AgendaRecord[] {
    return Array.from(cachedAgendas.values())
      .map((a) => ({
        ...a,
        parametres: {
          ...a.parametres,
          ...(a.parametres.intra_day_order_map
            ? { intra_day_order_map: { ...a.parametres.intra_day_order_map } }
            : {}),
        },
        personnes: (a.personnes || []).map((p) => ({ ...p })),
        elements: (a.elements || []).filter((t) => !t.isVirtualRecurrence).map((t) => ({ ...t })),
        refTables: a.refTables
          ? ensureReferenceTablesForElements(a.refTables, a.elements || [], { parametres: a.parametres }).refTables
          : createDefaultReferenceTables(),
      }))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }));
  },

  hasPendingSaves(): boolean {
    return (
      remoteDebounceTimers.size > 0 ||
      inFlightPersistByAgenda.size > 0 ||
      queuedPersistByAgenda.size > 0 ||
      agendasWithUnsavedLocalMutations.size > 0
    );
  },

  async flushPendingSaves(): Promise<void> {
    await flushDebouncedSavesNow();
  },

  async saveActiveAgenda(
    agendaId: string,
    state: { parametres: Parametres; personnes: Personne[]; elements: AgendaElement[]; refTables?: AgendaReferenceTables },
    options: {
      markDirty?: boolean;
      immediate?: boolean;
      debounce?: boolean;
      setActive?: boolean;
      skipCloudSchedule?: boolean;
    } = { markDirty: true }
  ): Promise<AgendaRecord> {
    const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
    if (options.skipCloudSchedule === true) {
      const stagedOnly = this.stageActiveAgendaInMemory(cleanId, state, {
        markDirty: false,
        persistInBackground: false,
      });
      void storageEngine
        .stageLocalMirrorSnapshot(buildAgendaJsonFilename(cleanId), {
          schemaVersion: STORAGE_SCHEMA_VERSION,
          agendaId: stagedOnly.agendaId,
          nom: stagedOnly.nom,
          revision: stagedOnly.revision && stagedOnly.revision >= 1 ? stagedOnly.revision : 1,
          lastModified: stagedOnly.updatedAt,
          parametres: stagedOnly.parametres,
          personnes: stagedOnly.personnes,
          elements: stagedOnly.elements,
          refTables: stagedOnly.refTables,
          ...(stagedOnly.deletedPersonIds?.length ? { deletedPersonIds: stagedOnly.deletedPersonIds } : {}),
          ...(stagedOnly.deletedElementIds?.length ? { deletedElementIds: stagedOnly.deletedElementIds } : {}),
        })
        .catch(() => {});
      return stagedOnly;
    }

    const previousRecord = cachedAgendas.get(cleanId);
    let removedPersons: number[] = [];
    let removedElements: number[] = [];

    if (previousRecord) {
      const nextPersonIds = new Set<number>(
        (state.personnes || [])
          .filter((p) => p && Number(p.id_personne) >= 1)
          .map((p) => Math.trunc(Number(p.id_personne)))
      );
      removedPersons = (previousRecord.personnes || [])
        .map((p) => Math.trunc(Number(p.id_personne)))
        .filter((id) => id >= 1 && !nextPersonIds.has(id));
      if (removedPersons.length > 0) {
        addTombstoneIds(pendingDeletedPersonIdsByAgenda, cleanId, removedPersons);
        addTombstoneIds(offlineDeletedPersonIdsByAgenda, cleanId, removedPersons);
      }

      const nextElementIds = new Set<number>(
        (state.elements || [])
          .filter((t) => t && !t.isVirtualRecurrence && Number(t.id_element) >= 1)
          .map((t) => Math.trunc(Number(t.id_element)))
      );
      removedElements = (previousRecord.elements || [])
        .filter((t) => t && !t.isVirtualRecurrence && Number(t.id_element) >= 1)
        .map((t) => Math.trunc(Number(t.id_element)))
        .filter((id) => id >= 1 && !nextElementIds.has(id));
      if (removedElements.length > 0) {
        addTombstoneIds(pendingDeletedElementIdsByAgenda, cleanId, removedElements);
        addTombstoneIds(offlineDeletedElementIdsByAgenda, cleanId, removedElements);
      }
    }

    const nom =
      (state.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME).trim() ||
      DEFAULT_INITIAL_AGENDA_NAME;
    const existingFichier = state.parametres?.liste_fichier?.trim();
    const resolvedFichier =
      !existingFichier ||
      (nom !== 'Travail' && existingFichier === 'Travail.zip') ||
      (nom !== DEFAULT_INITIAL_AGENDA_NAME &&
        existingFichier === `${DEFAULT_INITIAL_AGENDA_NAME}.zip`)
        ? `${nom}.zip`
        : existingFichier;

    const combinedDeletedPersons = Array.from(
      new Set<number>([
        ...(previousRecord?.deletedPersonIds || []),
        ...getCombinedPendingDeletedPersons(cleanId),
      ])
    );
    const combinedDeletedElements = Array.from(
      new Set<number>([
        ...(previousRecord?.deletedElementIds || []),
        ...getCombinedPendingDeletedElements(cleanId),
      ])
    );

    const nowActiveIso = new Date().toISOString();
    const stampedActive = stampAgendaItemsUpdatedAt(
      state.elements,
      previousRecord?.elements,
      state.personnes,
      previousRecord?.personnes,
      nowActiveIso
    );

    const record = normalizeLoadedAgendaRecord({
      agendaId: cleanId,
      nom,
      parametres: {
        ...state.parametres,
        liste_nom: nom,
        liste_fichier: resolvedFichier,
        max_server_backups: normalizeMaxServerBackups(
          state.parametres?.max_server_backups ?? previousRecord?.parametres?.max_server_backups,
          backupZipManager.getMaxServerBackups()
        ),
      },
      personnes: stampedActive.personnes,
      elements: stampedActive.elements,
      refTables: state.refTables || previousRecord?.refTables,
      deletedPersonIds: combinedDeletedPersons,
      deletedElementIds: combinedDeletedElements,
      revision: previousRecord?.revision,
      updatedAt: nowActiveIso,
    });

    // Option C — Zéro écriture passive lors d'une ouverture, consultation ou clic Enregistrer sans changement réel
    if (
      options.markDirty === false &&
      previousRecord &&
      removedPersons.length === 0 &&
      removedElements.length === 0 &&
      !agendasPendingSchemaResave.has(cleanId) &&
      !agendasWithUnsavedLocalMutations.has(cleanId) &&
      !offlineUnsyncedAgendaIds.has(cleanId) &&
      areAgendaRecordContentsEquivalent(previousRecord, record)
    ) {
      if (options.setActive === true && activeAgendaIdState !== cleanId) {
        activeAgendaIdState = cleanId;
        syncMaxBackupsFromParams(previousRecord.parametres);
        saveUiMeta();
      }
      return previousRecord;
    }

    if (!activeAgendaIdState || activeAgendaIdState === cleanId || !cachedAgendas.has(activeAgendaIdState) || options.setActive === true) {
      activeAgendaIdState = cleanId;
      syncMaxBackupsFromParams(record.parametres);
    }
    cachedAgendas.set(cleanId, record);
    if (options.markDirty !== false) {
      dirtySinceExport = true;
      offlineUnsyncedAgendaIds.add(cleanId);
    } else if (removedPersons.length > 0 || removedElements.length > 0) {
      offlineUnsyncedAgendaIds.add(cleanId);
    }
    agendasWithUnsavedLocalMutations.add(cleanId);
    saveUiMeta();
    saveOfflineDirtyLedger();

    // Inscription immédiate dans le journal de secours WAL avant tout debounce ou écriture disque
    await stageAgendaMutationInWal(record);

    appActivityTracker.pulseOperation('write', `Enregistrement de l'agenda « ${nom} »…`);
    await schedulePersistAgenda(record, Boolean(options.immediate), Boolean(options.debounce));
    return cachedAgendas.get(cleanId) || record;
  },

  async saveAgendaSnapshot(
    agendaId: string,
    state: { parametres?: Parametres; personnes: Personne[]; elements: AgendaElement[]; refTables?: AgendaReferenceTables },
    options: { markDirty?: boolean } = { markDirty: true }
  ): Promise<AgendaRecord> {
    const cleanId = sanitizeAgendaId(agendaId);
    const existing = cachedAgendas.get(cleanId);
    const baseParams = state.parametres || existing?.parametres || buildDefaultParametres(existing?.nom || cleanId);
    const nom = (existing?.nom || baseParams.liste_nom || cleanId).trim() || cleanId;

    const combinedDeletedPersons = Array.from(
      new Set<number>([
        ...(existing?.deletedPersonIds || []),
        ...getCombinedPendingDeletedPersons(cleanId),
      ])
    );
    const combinedDeletedElements = Array.from(
      new Set<number>([
        ...(existing?.deletedElementIds || []),
        ...getCombinedPendingDeletedElements(cleanId),
      ])
    );

    const nowSnapIso = new Date().toISOString();
    const stampedSnap = stampAgendaItemsUpdatedAt(
      state.elements,
      existing?.elements,
      state.personnes,
      existing?.personnes,
      nowSnapIso
    );

    const record = normalizeLoadedAgendaRecord({
      agendaId: cleanId,
      nom,
      parametres: baseParams,
      personnes: stampedSnap.personnes,
      elements: stampedSnap.elements,
      refTables: state.refTables || existing?.refTables,
      deletedPersonIds: combinedDeletedPersons,
      deletedElementIds: combinedDeletedElements,
      revision: existing?.revision,
      updatedAt: nowSnapIso,
    });

    cachedAgendas.set(cleanId, record);
    agendasWithUnsavedLocalMutations.add(cleanId);
    if (options.markDirty !== false) {
      dirtySinceExport = true;
      offlineUnsyncedAgendaIds.add(cleanId);
    }
    saveUiMeta();
    saveOfflineDirtyLedger();
    await stageAgendaMutationInWal(record);
    await persistAgendaAndIndexNow(record);
    return cachedAgendas.get(cleanId) || record;
  },

  async createAgenda(
    nom: string,
    seedPersonnes?: Personne[],
    currentTheme: string = DEFAULT_APP_THEME
  ): Promise<AgendaRecord> {
    await flushDebouncedSavesNow();
    const cleanNom = (nom || '').trim() || 'Nouvel agenda';
    let agendaId = sanitizeAgendaId(cleanNom);
    let suffix = 2;
    while (cachedAgendas.has(agendaId)) {
      agendaId = `${sanitizeAgendaId(cleanNom)}_${suffix++}`;
    }
    const defaultPeople = ensureValidPersonnesList(seedPersonnes);

    const record: AgendaRecord = {
      agendaId,
      nom: cleanNom,
      parametres: buildDefaultParametres(cleanNom, currentTheme),
      personnes: defaultPeople,
      elements: [],
      refTables: createDefaultReferenceTables(),
      updatedAt: new Date().toISOString(),
    };
    cachedAgendas.set(agendaId, record);
    activeAgendaIdState = agendaId;
    saveUiMeta();
    await stageAgendaMutationInWal(record);
    await persistAgendaAndIndexNow(record);
    return record;
  },

  stageActiveAgendaInMemory(
    agendaId: string,
    state: { parametres: Parametres; personnes: Personne[]; elements: AgendaElement[]; refTables?: AgendaReferenceTables },
    options: { markDirty?: boolean; persistInBackground?: boolean } = { markDirty: false, persistInBackground: true }
  ): AgendaRecord {
    const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
    const previousRecord = cachedAgendas.get(cleanId);
    const nom =
      (state.parametres?.liste_nom || previousRecord?.nom || DEFAULT_INITIAL_AGENDA_NAME).trim() ||
      DEFAULT_INITIAL_AGENDA_NAME;
    const existingFichier = state.parametres?.liste_fichier?.trim();
    const resolvedFichier =
      !existingFichier ||
      (nom !== 'Travail' && existingFichier === 'Travail.zip') ||
      (nom !== DEFAULT_INITIAL_AGENDA_NAME &&
        existingFichier === `${DEFAULT_INITIAL_AGENDA_NAME}.zip`)
        ? `${nom}.zip`
        : existingFichier;

    const combinedDeletedPersons = Array.from(
      new Set<number>([
        ...(previousRecord?.deletedPersonIds || []),
        ...(pendingDeletedPersonIdsByAgenda.get(cleanId) || []),
      ])
    );
    const combinedDeletedElements = Array.from(
      new Set<number>([
        ...(previousRecord?.deletedElementIds || []),
        ...(pendingDeletedElementIdsByAgenda.get(cleanId) || []),
      ])
    );

    const nowStageIso = new Date().toISOString();
    const stampedStage = stampAgendaItemsUpdatedAt(
      state.elements,
      previousRecord?.elements,
      state.personnes,
      previousRecord?.personnes,
      nowStageIso
    );

    const record = normalizeLoadedAgendaRecord({
      agendaId: cleanId,
      nom,
      parametres: {
        ...state.parametres,
        liste_nom: nom,
        liste_fichier: resolvedFichier,
        max_server_backups: normalizeMaxServerBackups(
          state.parametres?.max_server_backups ?? previousRecord?.parametres?.max_server_backups,
          backupZipManager.getMaxServerBackups()
        ),
      },
      personnes: stampedStage.personnes,
      elements: stampedStage.elements,
      refTables: state.refTables || previousRecord?.refTables,
      deletedPersonIds: combinedDeletedPersons,
      deletedElementIds: combinedDeletedElements,
      revision: previousRecord?.revision,
      updatedAt: options.markDirty ? nowStageIso : previousRecord?.updatedAt || nowStageIso,
    });

    cachedAgendas.set(cleanId, record);
    if (options.markDirty) {
      dirtySinceExport = true;
      agendasWithUnsavedLocalMutations.add(cleanId);
      offlineUnsyncedAgendaIds.add(cleanId);
      saveUiMeta();
      saveOfflineDirtyLedger();
      void stageAgendaMutationInWal(record);
    }
    if (options.persistInBackground && agendasWithUnsavedLocalMutations.has(cleanId)) {
      void schedulePersistAgenda(record, false, true).catch(() => {
        // géré par notifyLocalDbStatus dans schedulePersistAgenda
      });
    }
    return record;
  },

  switchAgendaSync(agendaId: string): AgendaRecord | null {
    const cleanId = sanitizeAgendaId(agendaId);
    const found = cachedAgendas.get(cleanId) || cachedAgendas.get(agendaId) || null;
    if (!found) return null;
    activeAgendaIdState = found.agendaId;
    syncMaxBackupsFromParams(found.parametres);
    saveUiMeta();
    void flushDebouncedSavesNow()
      .then(() => persistIndexNow())
      .catch(() => {
        // synchronisation d'arrière-plan non bloquante
      });
    return found;
  },

  async switchAgenda(agendaId: string): Promise<AgendaRecord | null> {
    await flushDebouncedSavesNow();
    const cleanId = sanitizeAgendaId(agendaId);
    let found = cachedAgendas.get(cleanId) || cachedAgendas.get(agendaId) || null;
    if (!found) {
      const loadedDoc = await storageEngine.loadAgenda(cleanId);
      if (loadedDoc) {
        found = normalizeLoadedAgendaRecord(loadedDoc);
        cachedAgendas.set(found.agendaId, found);
      }
    }
    if (!found) return null;
    activeAgendaIdState = found.agendaId;
    syncMaxBackupsFromParams(found.parametres);
    saveUiMeta();
    await persistIndexNow();
    return found;
  },

  async renameAgenda(
    agendaId: string,
    newNom: string,
    options: { markDirty?: boolean } = { markDirty: true }
  ): Promise<AgendaRecord | null> {
    await flushDebouncedSavesNow();
    const cleanNom = (newNom || '').trim();
    if (!cleanNom) return null;
    const found = cachedAgendas.get(sanitizeAgendaId(agendaId)) || cachedAgendas.get(agendaId);
    if (!found) return null;
    found.nom = cleanNom;
    found.parametres = {
      ...found.parametres,
      liste_nom: cleanNom,
      liste_fichier: `${cleanNom}.zip`,
    };
    found.updatedAt = new Date().toISOString();
    if (options.markDirty !== false) {
      dirtySinceExport = true;
    }
    cachedAgendas.set(found.agendaId, found);
    saveUiMeta();
    await stageAgendaMutationInWal(found);
    await persistAgendaAndIndexNow(found);
    return found;
  },

  async registerRemoteAgenda(
    agendaId: string,
    nom: string,
    currentTheme: string = DEFAULT_APP_THEME,
    remoteElements?: AgendaElement[]
  ): Promise<AgendaRecord> {
    const cleanId = sanitizeAgendaId(agendaId);
    const cleanNom = (nom || '').trim() || cleanId;
    const existing = cachedAgendas.get(cleanId);
    if (existing) {
      if (Array.isArray(remoteElements) && cleanId !== activeAgendaIdState) {
        const cleaned = remoteElements
          .filter((t) => t && !t.isVirtualRecurrence)
          .map((t) => {
            const hasExplicitMedias = Array.isArray(t.medias) && t.medias.length > 0;
            const medias = normalizeMediaList(t.medias, hasExplicitMedias ? undefined : t.photo);
            return {
              ...t,
              ...(medias.length > 0 ? { medias } : {}),
            };
          });
        const synced = ensureReferenceTablesForElements(existing.refTables, cleaned, {
          parametres: existing.parametres,
        });
        existing.elements = synced.elements;
        existing.refTables = synced.refTables;
        existing.updatedAt = new Date().toISOString();
        cachedAgendas.set(cleanId, existing);
        await persistAgendaAndIndexNow(existing);
      }
      return existing;
    }
    const cleanedRemote = (remoteElements || [])
      .filter((t) => t && !t.isVirtualRecurrence)
      .map((t) => {
        const hasExplicitMedias = Array.isArray(t.medias) && t.medias.length > 0;
        const medias = normalizeMediaList(t.medias, hasExplicitMedias ? undefined : t.photo);
        return {
          ...t,
          ...(medias.length > 0 ? { medias } : {}),
        };
      });
    const record = normalizeLoadedAgendaRecord({
      agendaId: cleanId,
      nom: cleanNom,
      parametres: buildDefaultParametres(cleanNom, currentTheme),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: 'Responsable' }],
      elements: cleanedRemote,
      updatedAt: new Date().toISOString(),
    });
    cachedAgendas.set(cleanId, record);
    await persistAgendaAndIndexNow(record);
    return record;
  },

  async deleteAgenda(
    agendaId: string
  ): Promise<{ switchedTo: AgendaRecord | null; wasLast: boolean }> {
    await flushDebouncedSavesNow();
    const cleanTargetId = sanitizeAgendaId(agendaId);
    if (cachedAgendas.size <= 1) {
      const only = cachedAgendas.get(cleanTargetId) || Array.from(cachedAgendas.values())[0];
      if (only) {
        only.elements = [];
        only.updatedAt = new Date().toISOString();
        dirtySinceExport = true;
        saveUiMeta();
        await persistAgendaAndIndexNow(only);
        return { switchedTo: only, wasLast: true };
      }
      return { switchedTo: null, wasLast: true };
    }

    cachedAgendas.delete(cleanTargetId);
    cachedAgendas.delete(agendaId);
    latestWalSeqByAgenda.delete(cleanTargetId);
    clearOfflineLedgerForAgenda(cleanTargetId);
    await storageEngine.commitWalMutation(cleanTargetId).catch(() => false);
    await storageEngine.clearFormDraft(cleanTargetId, 'element').catch(() => {});
    await storageEngine.clearFormDraft(cleanTargetId, 'personne').catch(() => {});
    await storageEngine.deleteAgenda(cleanTargetId);

    const next = Array.from(cachedAgendas.values())[0] || null;
    if (next) {
      activeAgendaIdState = next.agendaId;
    }
    saveUiMeta();
    await persistIndexNow();
    return { switchedTo: next, wasLast: false };
  },

  isDirty(): boolean {
    return dirtySinceExport;
  },

  needsSchemaResave(agendaId?: string): boolean {
    const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
    return agendasPendingSchemaResave.has(cleanId) || storageEngine.needsSchemaResave(cleanId);
  },

  markDirty(): void {
    dirtySinceExport = true;
    saveUiMeta();
  },

  recordDeletedPersonIds(agendaId: string, ids: Iterable<number>): void {
    const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
    addTombstoneIds(pendingDeletedPersonIdsByAgenda, cleanId, ids);
    addTombstoneIds(offlineDeletedPersonIdsByAgenda, cleanId, ids);
    agendasWithUnsavedLocalMutations.add(cleanId);
    offlineUnsyncedAgendaIds.add(cleanId);
    dirtySinceExport = true;
    saveUiMeta();
    saveOfflineDirtyLedger();
  },

  recordDeletedElementIds(agendaId: string, ids: Iterable<number>): void {
    const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
    addTombstoneIds(pendingDeletedElementIdsByAgenda, cleanId, ids);
    addTombstoneIds(offlineDeletedElementIdsByAgenda, cleanId, ids);
    agendasWithUnsavedLocalMutations.add(cleanId);
    offlineUnsyncedAgendaIds.add(cleanId);
    dirtySinceExport = true;
    saveUiMeta();
    saveOfflineDirtyLedger();
  },

  getPendingTombstones(agendaId: string): { deletedPersonIds: number[]; deletedElementIds: number[] } {
    const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
    const rec = cachedAgendas.get(cleanId);
    return {
      deletedPersonIds: Array.from(
        new Set<number>([
          ...(rec?.deletedPersonIds || []),
          ...getCombinedPendingDeletedPersons(cleanId),
        ])
      ),
      deletedElementIds: Array.from(
        new Set<number>([
          ...(rec?.deletedElementIds || []),
          ...getCombinedPendingDeletedElements(cleanId),
        ])
      ),
    };
  },

  clearPendingTombstones(agendaId?: string): void {
    if (agendaId) {
      const cleanId = sanitizeAgendaId(agendaId);
      pendingDeletedPersonIdsByAgenda.delete(cleanId);
      pendingDeletedElementIdsByAgenda.delete(cleanId);
      offlineDeletedPersonIdsByAgenda.delete(cleanId);
      offlineDeletedElementIdsByAgenda.delete(cleanId);
      saveOfflineDirtyLedger();
      return;
    }
    pendingDeletedPersonIdsByAgenda.clear();
    pendingDeletedElementIdsByAgenda.clear();
    offlineDeletedPersonIdsByAgenda.clear();
    offlineDeletedElementIdsByAgenda.clear();
    saveOfflineDirtyLedger();
  },

  markExportedOrSynced(_agendaId?: string): void {
    dirtySinceExport = false;
    lastExportedAt = new Date().toISOString();
    notifyLocalDbStatus(true, null);
    saveUiMeta();
  },

  getSyncHealth(): { localSaveOk: boolean; lastLocalSaveError: string | null } {
    return {
      localSaveOk,
      lastLocalSaveError,
    };
  },

  reportSaveError(message?: string): void {
    notifyLocalDbStatus(false, message || 'Erreur de sauvegarde');
  },

  clearSaveError(): void {
    notifyLocalDbStatus(true, null);
  },

  async findOrCreateAgendaByName(
    nom: string,
    currentTheme: string = DEFAULT_APP_THEME,
    personnesSeed?: Personne[]
  ): Promise<AgendaRecord> {
    await flushDebouncedSavesNow();
    const cleanNom = (nom || '').trim() || DEFAULT_INITIAL_AGENDA_NAME;
    const candidateId = sanitizeAgendaId(cleanNom);
    const existing =
      cachedAgendas.get(candidateId) ||
      Array.from(cachedAgendas.values()).find((a) => a.nom.toLowerCase() === cleanNom.toLowerCase());
    if (existing) {
      activeAgendaIdState = existing.agendaId;
      saveUiMeta();
      await persistIndexNow();
      return existing;
    }
    return this.createAgenda(cleanNom, personnesSeed, currentTheme);
  },

  async upsertAgendaFromBatchImport(
    payload: {
      nom: string;
      parametres: Parametres;
      personnes: Personne[];
      elements: AgendaElement[];
      refTables?: AgendaReferenceTables;
      forceAgendaId?: string;
    },
    options: { markDirty?: boolean } = { markDirty: false }
  ): Promise<{ record: AgendaRecord; overwritten: boolean }> {
    await flushDebouncedSavesNow();
    const cleanNom =
      (payload.nom || payload.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME).trim() ||
      DEFAULT_INITIAL_AGENDA_NAME;
    const baseCandidateId = sanitizeAgendaId(payload.forceAgendaId || cleanNom);
    const existing = payload.forceAgendaId
      ? cachedAgendas.get(baseCandidateId)
      : cachedAgendas.get(baseCandidateId) ||
        Array.from(cachedAgendas.values()).find((a) => a.nom.trim().toLowerCase() === cleanNom.toLowerCase());

    let targetId = existing ? existing.agendaId : baseCandidateId;
    if (!existing && !payload.forceAgendaId) {
      let suffix = 2;
      while (cachedAgendas.has(targetId)) {
        targetId = `${baseCandidateId}_${suffix++}`;
      }
    }

    const fallbackPeople: Personne[] =
      existing?.personnes && existing.personnes.length > 0
        ? existing.personnes.map((p) => ({ ...p }))
        : [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: 'Responsable' }];
    const candidatePeople =
      Array.isArray(payload.personnes) && payload.personnes.length > 0 ? payload.personnes : fallbackPeople;

    const record = normalizeLoadedAgendaRecord({
      agendaId: targetId,
      nom: cleanNom,
      parametres: {
        ...payload.parametres,
        liste_nom: cleanNom,
        liste_fichier: `${cleanNom}.zip`,
      },
      personnes: candidatePeople,
      elements: payload.elements || [],
      refTables: payload.refTables,
      revision: existing?.revision,
      updatedAt: new Date().toISOString(),
    });

    cachedAgendas.set(targetId, record);
    if (options.markDirty) {
      dirtySinceExport = true;
    }
    saveUiMeta();
    await stageAgendaMutationInWal(record);
    await persistAgendaAndIndexNow(record);
    return {
      record,
      overwritten: Boolean(existing),
    };
  },

  getLastWalRecoveredAgendaIds(): string[] {
    return [...lastWalRecoveredAgendaIds];
  },

  saveFormDraft<TPayload = Record<string, unknown>>(
    agendaId: string,
    formKind: PersistedFormDraftKind,
    payload: TPayload,
    baselineSignature = ''
  ): Promise<void> {
    const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
    return storageEngine.saveFormDraft({
      agendaId: cleanId,
      formKind,
      baselineSignature,
      payload,
    });
  },

  loadFormDraft<TPayload = Record<string, unknown>>(
    agendaId: string,
    formKind: PersistedFormDraftKind
  ): Promise<PersistedFormDraftEnvelope<TPayload> | null> {
    const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
    return storageEngine.loadFormDraft<TPayload>(cleanId, formKind);
  },

  clearFormDraft(agendaId: string, formKind: PersistedFormDraftKind): Promise<void> {
    const cleanId = sanitizeAgendaId(agendaId || activeAgendaIdState);
    return storageEngine.clearFormDraft(cleanId, formKind);
  },
};

if (typeof window !== 'undefined') {
  (window as unknown as { OfflineDB: typeof OfflineDB }).OfflineDB = OfflineDB;
}
export default OfflineDB;
