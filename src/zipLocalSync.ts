import Papa from 'papaparse';
import * as rrulePkg from 'rrule';
import { appActivityTracker } from './activityTracker.ts';
import { NativeZipEngine, type ZipInputEntry } from './autonomousEngines.ts';
import {
  ensureSafDirectoryPermission,
  getSafDirectoryWritableOverrideHandle,
  readSafCompatibleBytes,
  readSafCompatibleText,
  writeSafCompatibleCsvFile,
} from './storageEngine.ts';
const rruleNsDefault = Reflect.get(rrulePkg as object, 'default') as { RRule?: typeof import('rrule').RRule } | undefined;
const RRule = (rrulePkg as { RRule?: typeof import('rrule').RRule }).RRule || rruleNsDefault?.RRule;
import {
  buildDefaultZipFilename,
  buildGlobalBackupZipFilename,
  buildTimestampedBackupArchiveFilename,
  countActiveElementsForAgenda,
  DEFAULT_CALENDAR_ZOOM,
  DEFAULT_CHECKBOX_SIZE,
  DEFAULT_COLLAPSE_BUTTON_SIZE,
  DEFAULT_INITIAL_AGENDA_ID,
  DEFAULT_MAIN_MENU_FAVORITE_IDS,
  DEFAULT_MAX_ELEMENTS_PER_DAY,
  DEFAULT_MAX_SERVER_BACKUPS,
  DEFAULT_MENU_BUTTON_SCALE,
  DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
  DEFAULT_NON_WORKING_DAYS,
  DEFAULT_ELEMENT_COLOR_CRITERION,
  DEFAULT_ELEMENT_FRAME_HEIGHT,
  DEFAULT_VIEW_FONT_FAMILY,
  DEFAULT_VIEW_FONT_SIZE,
  DEFAULT_RECURRENCE_UNIT,
  DEFAULT_RECURRENCE_FREQUENCY,
  DEFAULT_RECURRENCE_INTERVAL,
  DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  detectBatchAgendaConflicts,
  ensureReferenceTablesForElements,
  getElementCategoryIds,
  getSystemLockedStatusSpec,
  inferAgendaNameFromZipFilename,
  integrateElementsLogic,
  isArchetypeModuleEnabled,
  normalizeAppTheme,
  normalizeCalendarZoom,
  normalizeCheckboxSize,
  normalizeCollapseButtonSize,
  normalizeEnabledModuleIds,
  normalizeMaxElementsPerDay,
  normalizeMaxServerBackups,
  normalizeMediaList,
  normalizeMenuButtonScale,
  normalizeElementBadgeButtonScale,
  normalizeNonWorkingDays,
  normalizePositiveRecurrenceInt,
  normalizeRecurrenceHorizonMonths,
  normalizeRecurrenceUnit,
  normalizeRefTableItems,
  normalizeElementColorCriterion,
  normalizeElementFrameHeight,
  normalizeViewFontFamily,
  normalizeViewFontSize,
  normalizeElementFilename,
  normalizeElementSchema,
  wasLegacySchemaMigrated,
  parseCustomSortConfigParam,
  parseHeaderLayoutParam,
  parseHeaderRowsVisibilityParam,
  parseIntraDayOrderMapParam,
  parseMainMenuFavoritesParam,
  parseUniversalCsv,
  REF_TABLE_CSV_COLUMNS,
  resolveAgendaZipFilename,
  sanitizeAgendaId,
  sanitizeZipFolderName,
  serializeCustomSortConfigParam,
  serializeHeaderLayoutParam,
  serializeHeaderRowsVisibilityParam,
  serializeIntraDayOrderMapParam,
  serializeMainMenuFavoritesParam,
  serializeTableToStandardCsv,
  TABLE_DEFAULT_COLUMNS,
  getElementExportColumnsForModules,
  getParametresExportColumnsForModules,
  upgradeHeaderRowsVisibilityForLayout,
  UTF8_BOM,
  type AgendaReferenceTables,
  type ArchetypeModuleId,
  type BatchAgendaConflict,
  type EtatCycleTemplateId,
  type ExtendedRefTableKind,
  type MediaAttachment,
  type Parametres,
  type Personne,
  type RefTableItem,
  type AgendaElement,
} from './logic.ts';

// Exposer localement les bibliothèques bundlées (zéro dépendance CDN hors-ligne)
if (typeof window !== 'undefined') {
  (window as unknown as { Papa: typeof Papa }).Papa = Papa;
  if (RRule) {
    (window as unknown as { rrule: { RRule: typeof RRule } }).rrule = { RRule };
  }
}

async function readBinaryInputAsUint8Array(input: File | Blob | ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  const MAX_BINARY_ZIP_BYTES = 128 * 1024 * 1024;
  if (input instanceof Uint8Array) {
    if (input.byteLength > MAX_BINARY_ZIP_BYTES) {
      throw new Error('Archive ZIP rejetée : fichier trop volumineux (max 128 Mo).');
    }
    return input;
  }
  if (input instanceof ArrayBuffer) {
    if (input.byteLength > MAX_BINARY_ZIP_BYTES) {
      throw new Error('Archive ZIP rejetée : fichier trop volumineux (max 128 Mo).');
    }
    return new Uint8Array(input);
  }
  if (typeof Blob !== 'undefined' && input instanceof Blob) {
    if (input.size > MAX_BINARY_ZIP_BYTES) {
      throw new Error('Archive ZIP rejetée : fichier trop volumineux (max 128 Mo).');
    }
    const bytes = await readSafCompatibleBytes(input);
    if (bytes.byteLength > MAX_BINARY_ZIP_BYTES) {
      throw new Error('Archive ZIP rejetée : fichier trop volumineux (max 128 Mo).');
    }
    return bytes;
  }
  throw new Error('Format binaire ZIP non reconnu.');
}

export { writeSafCompatibleCsvFile };
const ensureCsvDirectoryPermission = ensureSafDirectoryPermission;

function ensureUtf8BomCsvText(csv: string): string {
  return csv.startsWith(UTF8_BOM) ? csv : `${UTF8_BOM}${csv}`;
}

function toZipBlob(zipBytes: Uint8Array): Blob {
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  return new Blob([copy.buffer], { type: 'application/zip' });
}

export type ZipTableName =
  | 'elements'
  | 'personnes'
  | 'parametres'
  | 'priorites'
  | 'statuts'
  | 'categories'
  | 'etats';

export interface ZipTablePreview {
  tableName: ZipTableName;
  fileName: string;
  rowCount: number;
}

export interface InspectedZipResult {
  rawFileName: string;
  suggestedAgendaName: string;
  tables: ZipTablePreview[];
  totalRows: number;
  parametresRows: Record<string, string>[];
  elementsRows: Record<string, string>[];
  personnesRows: Record<string, string>[];
  prioritesRows: Record<string, string>[];
  statutsRows: Record<string, string>[];
  categoriesRows: Record<string, string>[];
  etatsRows?: Record<string, string>[];
  refTables: AgendaReferenceTables;
  migratedLegacySchema?: boolean;
}

export interface GlobalZipAgendaEntry {
  folderPath: string;
  folderName: string;
  agendaName: string;
  tables: ZipTablePreview[];
  totalRows: number;
  elementCount: number;
  activeElementCount: number;
  personCount: number;
  parametresRows: Record<string, string>[];
  elementsRows: Record<string, string>[];
  personnesRows: Record<string, string>[];
  prioritesRows: Record<string, string>[];
  statutsRows: Record<string, string>[];
  categoriesRows: Record<string, string>[];
  etatsRows?: Record<string, string>[];
  refTables: AgendaReferenceTables;
}

export interface InspectedGlobalZipResult {
  rawFileName: string;
  agendas: GlobalZipAgendaEntry[];
}

export type { BatchAgendaConflict };

function classifyCsvTable(baseName: string): ZipTableName | null {
  const lower = baseName.toLowerCase();
  if (lower === 'etats.csv' || lower.endsWith('_etats.csv') || lower === 'etat.csv' || lower.endsWith('_etat.csv')) {
    return 'etats';
  }
  if (lower === 'priorites.csv' || lower.endsWith('_priorites.csv') || lower.includes('priorite')) return 'priorites';
  if (lower === 'statuts.csv' || lower.endsWith('_statuts.csv') || lower.includes('statut')) return 'statuts';
  if (lower === 'categories.csv' || lower.endsWith('_categories.csv') || lower.includes('categorie')) return 'categories';
  if (
    lower === 'elements.csv' ||
    lower.endsWith('_elements.csv') ||
    lower.includes('element') ||
    lower === 'taches.csv' ||
    lower.endsWith('_taches.csv') ||
    lower.includes('tache')
  ) {
    return 'elements';
  }
  if (lower === 'personnes.csv' || lower.endsWith('_personnes.csv') || lower.includes('personne')) return 'personnes';
  if (lower === 'parametres.csv' || lower.endsWith('_parametres.csv') || lower.includes('parametre')) return 'parametres';
  return null;
}

function isHiddenOrSystemEntry(pathName: string): boolean {
  const segments = pathName.split('/');
  const baseName = segments[segments.length - 1] || '';
  if (!baseName) return true;
  if (segments.some((s) => s === '__MACOSX' || s.startsWith('.'))) return true;
  if (baseName === '.DS_Store' || baseName === 'Thumbs.db' || baseName.startsWith('._')) return true;
  return false;
}

function parseCsvMediasCell(rawMedias: unknown, legacyPhoto: unknown): MediaAttachment[] {
  let parsed: unknown = undefined;
  if (typeof rawMedias === 'string' && rawMedias.trim().startsWith('[')) {
    try {
      parsed = JSON.parse(rawMedias);
    } catch {
      parsed = undefined;
    }
  } else if (Array.isArray(rawMedias)) {
    parsed = rawMedias;
  }
  return normalizeMediaList(parsed, legacyPhoto);
}

function serializeCsvElements(elements: AgendaElement[]): Record<string, unknown>[] {
  return (elements || []).map((t) => {
    const medias = normalizeMediaList(t.medias, t.photo);
    const catIds = getElementCategoryIds(t);
    const out: Record<string, unknown> = {
      ...t,
      categorieId: catIds[0] || null,
      categoryIds: catIds.join(';'),
    };
    if (Array.isArray(t.recurrence_days_of_week)) {
      out.recurrence_days_of_week = t.recurrence_days_of_week.length > 0 ? JSON.stringify(t.recurrence_days_of_week) : '';
    }
    if (Array.isArray(t.recurrence_weeks_of_month)) {
      out.recurrence_weeks_of_month = t.recurrence_weeks_of_month.length > 0 ? JSON.stringify(t.recurrence_weeks_of_month) : '';
    }
    if (t.recurrence_week_days_map && Object.keys(t.recurrence_week_days_map).length > 0) {
      out.recurrence_week_days_map = JSON.stringify(t.recurrence_week_days_map);
    } else {
      delete out.recurrence_week_days_map;
    }
    if (Array.isArray(t.recurrence_months)) {
      out.recurrence_months = t.recurrence_months.length > 0 ? JSON.stringify(t.recurrence_months) : '';
    }
    if (medias.length > 0) {
      out.medias = JSON.stringify(medias);
    } else {
      delete out.medias;
    }
    return out;
  });
}

function serializeCsvPersonnes(personnes: Personne[]): Record<string, unknown>[] {
  return (personnes || []).map((p) => {
    const medias = normalizeMediaList(p.medias, p.photo);
    const out: Record<string, unknown> = { ...p };
    if (medias.length > 0) {
      out.medias = JSON.stringify(medias);
    } else {
      delete out.medias;
    }
    return out;
  });
}

function serializeCsvRefTable(items: RefTableItem[]): Record<string, unknown>[] {
  return (items || []).map((it, idx) => ({
    id: it.id,
    nom: it.nom,
    couleur: it.couleur,
    systemCode: it.systemCode || '',
    ordre: typeof it.ordre === 'number' ? it.ordre : idx + 1,
    customOrder: it.customOrder ? '1' : '0',
  }));
}

function mapRawCsvRefRows(rows: Record<string, string>[]): Partial<RefTableItem>[] {
  if (!Array.isArray(rows) || rows.length === 0) {
    return [];
  }
  return rows.map((r, idx) => ({
    id: r.id,
    nom: r.nom || r.label || '',
    couleur: r.couleur || r.color || '#64748b',
    ...(r.systemCode ? { systemCode: r.systemCode } : {}),
    ordre: r.ordre ? Number(r.ordre) : idx + 1,
    ...(r.customOrder === '1' || r.customOrder === 'true' ? { customOrder: true } : {}),
  }));
}

function parseCsvRefRows(
  rows: Record<string, string>[],
  kind: ExtendedRefTableKind,
  fallbackIfEmpty: boolean
): RefTableItem[] {
  if (!Array.isArray(rows) || rows.length === 0) {
    return normalizeRefTableItems(undefined, kind, fallbackIfEmpty);
  }
  return normalizeRefTableItems(mapRawCsvRefRows(rows), kind, fallbackIfEmpty);
}

function buildRefTablesFromParsedCsv(
  raw: {
    prioritesRows?: Record<string, string>[];
    statutsRows?: Record<string, string>[];
    categoriesRows?: Record<string, string>[];
    hasCategoriesFile?: boolean;
    etatsRows?: Record<string, string>[];
    hasEtatsFile?: boolean;
    parametresRow?: Record<string, string>;
  },
  elements: AgendaElement[]
): { refTables: AgendaReferenceTables; elements: AgendaElement[] } {
  const rawStatutItems = mapRawCsvRefRows(raw.statutsRows || []);
  const rawParamRow = raw.parametresRow;
  const hasExplicitModulesInRow = Boolean(
    rawParamRow &&
      rawParamRow.enabled_modules !== undefined &&
      String(rawParamRow.enabled_modules).trim() !== ''
  );
  const paramContext: Partial<Parametres> = rawParamRow
    ? hasExplicitModulesInRow
      ? { enabled_modules: normalizeEnabledModuleIds(rawParamRow.enabled_modules) }
      : raw.hasEtatsFile
        ? { enabled_modules: ['etats_personnalises'] }
        : {}
    : raw.hasEtatsFile
      ? { enabled_modules: ['etats_personnalises'] }
      : {};

  const partial: Partial<AgendaReferenceTables> = {
    priorites: parseCsvRefRows(raw.prioritesRows || [], 'priorites', true),
    statuts:
      rawStatutItems.length > 0
        ? (rawStatutItems as RefTableItem[])
        : parseCsvRefRows([], 'statuts', true),
    categories: raw.hasCategoriesFile
      ? parseCsvRefRows(raw.categoriesRows || [], 'categories', false)
      : undefined,
    ...(raw.hasEtatsFile
      ? { etats: parseCsvRefRows(raw.etatsRows || [], 'etats', false) }
      : {}),
  };
  return ensureReferenceTablesForElements(partial, elements, { parametres: paramContext });
}

function normalizeIncomingElements(rawRows: Record<string, string>[]): AgendaElement[] {
  const rows = normalizeElementSchema(rawRows || []);
  const mapped: Partial<AgendaElement>[] = rows.map((t, idx) => {
    const medias = parseCsvMediasCell(t.medias, t.photo);
    const parsedParentId =
      t.parentId !== undefined && t.parentId !== '' && !Number.isNaN(Number(t.parentId))
        ? Number(t.parentId)
        : null;
    const lockedStatus = getSystemLockedStatusSpec(t.statut) || getSystemLockedStatusSpec(t.statutId);
    const cleanEtat = typeof t.etat === 'string' ? t.etat.trim() : '';
    const cleanEtatId = typeof t.etatId === 'string' ? t.etatId.trim() : '';
    return {
      id_element: Number(t.id_element) || idx + 1,
      titre_element: String(t.titre_element || '').trim() || `Élément #${idx + 1}`,
      date_prevue: t.date_prevue,
      priorite: t.priorite as AgendaElement['priorite'],
      ...(t.prioriteId ? { prioriteId: String(t.prioriteId).trim() } : {}),
      statut: (lockedStatus ? lockedStatus.nom : t.statut) as AgendaElement['statut'],
      ...(lockedStatus
        ? { statutId: lockedStatus.id }
        : t.statutId
          ? { statutId: String(t.statutId).trim() }
          : {}),
      ...(cleanEtat ? { etat: cleanEtat } : {}),
      ...(cleanEtatId ? { etatId: cleanEtatId } : {}),
      ...(t.recurrence_unit !== undefined && String(t.recurrence_unit).trim() !== ''
        ? { recurrence_unit: t.recurrence_unit as AgendaElement['recurrence_unit'] }
        : {}),
      ...(t.recurrence_frequency !== undefined && String(t.recurrence_frequency).trim() !== ''
        ? { recurrence_frequency: Number(t.recurrence_frequency) }
        : {}),
      ...(t.recurrence_interval !== undefined && String(t.recurrence_interval).trim() !== ''
        ? { recurrence_interval: Number(t.recurrence_interval) }
        : {}),
      ...(t.recurrence_days_of_week !== undefined && String(t.recurrence_days_of_week).trim() !== ''
        ? { recurrence_days_of_week: t.recurrence_days_of_week as any }
        : {}),
      ...(t.recurrence_weeks_of_month !== undefined && String(t.recurrence_weeks_of_month).trim() !== ''
        ? { recurrence_weeks_of_month: t.recurrence_weeks_of_month as any }
        : {}),
      ...(t.recurrence_week_days_map !== undefined && String(t.recurrence_week_days_map).trim() !== ''
        ? { recurrence_week_days_map: t.recurrence_week_days_map as any }
        : {}),
      ...(t.recurrence_months !== undefined && String(t.recurrence_months).trim() !== ''
        ? { recurrence_months: t.recurrence_months as any }
        : {}),
      ...(() => {
        const rawCatStr = typeof t.categoryIds === 'string' ? t.categoryIds.trim() : '';
        const parsedCatIds = rawCatStr
          ? rawCatStr.split(/[;,]/).map((s) => s.trim()).filter(Boolean)
          : (t.categorieId && String(t.categorieId).trim() ? [String(t.categorieId).trim()] : []);
        const uniqueCatIds = Array.from(new Set(parsedCatIds));
        return {
          categorieId: uniqueCatIds[0] || null,
          ...(uniqueCatIds.length > 0 ? { categoryIds: uniqueCatIds } : {}),
        };
      })(),
      parentId: parsedParentId && parsedParentId > 0 ? Math.trunc(parsedParentId) : null,
      selection: t.selection === '1' || t.selection === 'true',
      duree_prevue: Number(t.duree_prevue) || 0,
      duree_reelle: Number(t.duree_reelle) || 0,
      desc: t.desc || '',
      notes: t.notes || '',
      id_demandeur: t.id_demandeur ? Number(t.id_demandeur) : null,
      id_responsable: t.id_responsable ? Number(t.id_responsable) : 1,
      id_executant: t.id_executant ? Number(t.id_executant) : null,
      id_fournisseur: t.id_fournisseur ? Number(t.id_fournisseur) : null,
      id_sous_traitant: t.id_sous_traitant ? Number(t.id_sous_traitant) : null,
      id_element_parent: t.id_element_parent ? Number(t.id_element_parent) : null,
      ...(t.date_exception_source && /^\d{4}-\d{2}-\d{2}$/.test(String(t.date_exception_source).trim())
        ? { date_exception_source: String(t.date_exception_source).trim() }
        : {}),
      ...(t.exception_occurrence_index !== undefined &&
      String(t.exception_occurrence_index).trim() !== '' &&
      Number(t.exception_occurrence_index) >= 1
        ? { exception_occurrence_index: Math.trunc(Number(t.exception_occurrence_index)) }
        : {}),
      recursif:
        t.recursif === '1' ||
        t.recursif === 'true' ||
        Boolean(t.recurrence_unit && String(t.recurrence_unit).trim().toLowerCase() !== 'aucune'),
      ...(t.ordre !== undefined && t.ordre !== '' && !Number.isNaN(Number(t.ordre)) ? { ordre: Number(t.ordre) } : {}),
      ...(t.photo ? { photo: String(t.photo) } : {}),
      ...(medias.length > 0 ? { medias } : {}),
    };
  });
  return integrateElementsLogic([], mapped, 'replace');
}

function normalizeIncomingPersonnes(rows: Record<string, string>[]): Personne[] {
  return rows
    .filter((p) => p && (p.prenom || p.nom || p.entreprise))
    .map((p, idx) => {
      const medias = parseCsvMediasCell(p.medias, p.photo);
      return {
        id_personne: Number(p.id_personne) || idx + 1,
        type_acteur: Number(p.type_acteur) === 1 ? 1 : 2,
        prenom: String(p.prenom || 'Acteur'),
        nom: String(p.nom || ''),
        entreprise: String(p.entreprise || ''),
        fonction: String(p.fonction || ''),
        role: String(p.role || 'Responsable'),
        departement: String(p.departement || ''),
        email: String(p.email || ''),
        tel_gsm: String(p.tel_gsm || ''),
        photo: String(p.photo || ''),
        ...(medias.length > 0 ? { medias } : {}),
      };
    });
}

function serializeCsvParametresRow(
  params: Partial<Parametres> | undefined,
  effectiveAgendaName: string,
  finalFileName?: string,
  options?: { etatsActive?: boolean }
): Record<string, unknown> {
  const safeParams = params || {};
  const rawSafeModules: unknown = safeParams.enabled_modules;
  const hasExplicitModules = Boolean(
    Array.isArray(rawSafeModules) ||
      (typeof rawSafeModules === 'string' && rawSafeModules.trim().startsWith('['))
  );
  const resolvedModules: ArchetypeModuleId[] | undefined = hasExplicitModules
    ? normalizeEnabledModuleIds(safeParams.enabled_modules)
    : options?.etatsActive
      ? ['etats_personnalises']
      : undefined;
  const out: Record<string, unknown> = {
    ...safeParams,
    liste_nom: effectiveAgendaName,
    liste_fichier: finalFileName || safeParams.liste_fichier || `${effectiveAgendaName}.zip`,
    theme: normalizeAppTheme(safeParams.theme),
    jours_ouvres_auto: safeParams.jours_ouvres_auto !== false,
    jours_non_travailles: normalizeNonWorkingDays(
      safeParams.jours_non_travailles,
      [...DEFAULT_NON_WORKING_DAYS]
    ).join(','),
    nb_max_elements_jour: normalizeMaxElementsPerDay(
      safeParams.nb_max_elements_jour,
      DEFAULT_MAX_ELEMENTS_PER_DAY
    ),
    max_server_backups: normalizeMaxServerBackups(
      safeParams.max_server_backups,
      DEFAULT_MAX_SERVER_BACKUPS
    ),
    header_layout: serializeHeaderLayoutParam(safeParams.header_layout),
    header_rows_visibility: serializeHeaderRowsVisibilityParam(safeParams.header_rows_visibility),
    custom_sort_config: serializeCustomSortConfigParam(safeParams.custom_sort_config),
    element_color_criterion: normalizeElementColorCriterion(safeParams.element_color_criterion),
    element_frame_height: normalizeElementFrameHeight(safeParams.element_frame_height),
    view_font_family: normalizeViewFontFamily(safeParams.view_font_family),
    view_font_size: normalizeViewFontSize(safeParams.view_font_size),
    main_menu_favorites: serializeMainMenuFavoritesParam(safeParams.main_menu_favorites),
    menu_button_scale: normalizeMenuButtonScale(safeParams.menu_button_scale),
    element_badge_button_scale: normalizeElementBadgeButtonScale(safeParams.element_badge_button_scale),
    checkbox_size: normalizeCheckboxSize(safeParams.checkbox_size),
    collapse_button_size: normalizeCollapseButtonSize(safeParams.collapse_button_size),
    calendar_month_zoom: normalizeCalendarZoom(safeParams.calendar_month_zoom),
    calendar_week_zoom: normalizeCalendarZoom(safeParams.calendar_week_zoom),
    default_recurrence_unit: normalizeRecurrenceUnit(safeParams.default_recurrence_unit, DEFAULT_RECURRENCE_UNIT),
    default_recurrence_frequency: normalizePositiveRecurrenceInt(
      safeParams.default_recurrence_frequency,
      DEFAULT_RECURRENCE_FREQUENCY
    ),
    default_recurrence_interval: normalizePositiveRecurrenceInt(
      safeParams.default_recurrence_interval,
      DEFAULT_RECURRENCE_INTERVAL
    ),
    recurrence_projection_horizon_months: normalizeRecurrenceHorizonMonths(
      safeParams.recurrence_projection_horizon_months,
      DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
    ),
    intra_day_order_map: serializeIntraDayOrderMapParam(safeParams.intra_day_order_map),
  };
  if (resolvedModules !== undefined) {
    out.enabled_modules = JSON.stringify(resolvedModules);
    const tplId = typeof safeParams.etats_template_id === 'string' ? safeParams.etats_template_id.trim() : '';
    if (resolvedModules.includes('etats_personnalises') && tplId) {
      out.etats_template_id = tplId;
    } else {
      delete out.etats_template_id;
    }
  } else {
    delete out.enabled_modules;
    delete out.etats_template_id;
  }
  return out;
}

function normalizeIncomingParametres(
  rawRowInput: Record<string, string> | Record<string, string>[] | undefined,
  fallbackNom: string,
  rawBaseParams: Parametres
): Parametres {
  const rawRow = Array.isArray(rawRowInput) ? rawRowInput[0] : rawRowInput;
  const baseParams = normalizeElementSchema(rawBaseParams);
  if (!rawRow) {
    const out: Parametres = {
      ...baseParams,
      liste_nom: fallbackNom,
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
      intra_day_order_map: parseIntraDayOrderMapParam(baseParams.intra_day_order_map) ?? {},
      main_menu_favorites:
        parseMainMenuFavoritesParam(baseParams.main_menu_favorites) ?? [...DEFAULT_MAIN_MENU_FAVORITE_IDS],
    };
    delete out.enabled_modules;
    delete out.etats_template_id;
    return out;
  }
  const row = normalizeElementSchema(rawRow);
  const premierJourRaw = row['1er_jour_semaine'] || row.premier_jour_semaine;
  const cleanNom = (fallbackNom || row.liste_nom || baseParams.liste_nom || 'Travail').trim();
  const rowNom = (row.liste_nom || '').trim();
  const shouldUpdateListeFichier = !row.liste_fichier || (Boolean(fallbackNom) && rowNom !== cleanNom);
  const hasExplicitModulesInRow =
    row.enabled_modules !== undefined && String(row.enabled_modules).trim() !== '';
  const parsedModules = hasExplicitModulesInRow
    ? normalizeEnabledModuleIds(row.enabled_modules)
    : undefined;
  const rawTplId = typeof row.etats_template_id === 'string' ? row.etats_template_id.trim() : '';
  const result: Parametres = {
    ...baseParams,
    liste_nom: cleanNom,
    liste_fichier: shouldUpdateListeFichier ? `${cleanNom}.zip` : row.liste_fichier,
    dernier_mois:
      row.dernier_mois !== undefined && row.dernier_mois !== '' ? Number(row.dernier_mois) : baseParams.dernier_mois,
    interface_mode: row.interface_mode === 'succinct' ? 'succinct' : 'étendu',
    langue: row.langue === 'en' ? 'en' : 'fr',
    ...(row.fuseau_horaire !== undefined && String(row.fuseau_horaire).trim() !== ''
      ? { fuseau_horaire: String(row.fuseau_horaire).trim() }
      : baseParams.fuseau_horaire
        ? { fuseau_horaire: baseParams.fuseau_horaire }
        : {}),
    suppression_jours: Number(row.suppression_jours) || baseParams.suppression_jours || 7,
    notifications_actives:
      row.notifications_actives !== undefined
        ? row.notifications_actives === '1' || row.notifications_actives === 'true'
        : baseParams.notifications_actives,
    notifications_muette:
      row.notifications_muette !== undefined
        ? row.notifications_muette === '1' || row.notifications_muette === 'true'
        : baseParams.notifications_muette,
    '1er_jour_semaine': premierJourRaw === 'Dimanche' ? 'Dimanche' : 'Lundi',
    sauvegarde_auto_delai_minutes:
      Number(row.sauvegarde_auto_delai_minutes) || baseParams.sauvegarde_auto_delai_minutes || 5,
    theme: normalizeAppTheme(row.theme ?? baseParams.theme),
    jours_ouvres_auto:
      row.jours_ouvres_auto !== undefined && row.jours_ouvres_auto !== ''
        ? !(row.jours_ouvres_auto === '0' || row.jours_ouvres_auto.toLowerCase() === 'false')
        : baseParams.jours_ouvres_auto !== false,
    jours_non_travailles:
      row.jours_non_travailles !== undefined
        ? normalizeNonWorkingDays(row.jours_non_travailles, [])
        : normalizeNonWorkingDays(baseParams.jours_non_travailles, [...DEFAULT_NON_WORKING_DAYS]),
    nb_max_elements_jour: normalizeMaxElementsPerDay(
      row.nb_max_elements_jour,
      baseParams.nb_max_elements_jour ?? DEFAULT_MAX_ELEMENTS_PER_DAY
    ),
    max_server_backups: normalizeMaxServerBackups(
      row.max_server_backups !== undefined && row.max_server_backups !== ''
        ? row.max_server_backups
        : baseParams.max_server_backups,
      DEFAULT_MAX_SERVER_BACKUPS
    ),
    header_layout:
      parseHeaderLayoutParam(row.header_layout) ??
      parseHeaderLayoutParam(baseParams.header_layout) ??
      parseHeaderLayoutParam('{}')!,
    header_rows_visibility:
      row.header_rows_visibility !== undefined && String(row.header_rows_visibility).trim() !== ''
        ? upgradeHeaderRowsVisibilityForLayout(row.header_rows_visibility, row.header_layout ?? baseParams.header_layout)
        : baseParams.header_rows_visibility !== undefined
          ? upgradeHeaderRowsVisibilityForLayout(baseParams.header_rows_visibility, baseParams.header_layout)
          : parseHeaderRowsVisibilityParam('{}')!,
    ...(parseCustomSortConfigParam(row.custom_sort_config)
      ? { custom_sort_config: parseCustomSortConfigParam(row.custom_sort_config) }
      : baseParams.custom_sort_config
        ? { custom_sort_config: baseParams.custom_sort_config }
        : {}),
    element_color_criterion: normalizeElementColorCriterion(
      row.element_color_criterion !== undefined && row.element_color_criterion !== ''
        ? row.element_color_criterion
        : baseParams.element_color_criterion ?? DEFAULT_ELEMENT_COLOR_CRITERION
    ),
    element_frame_height: normalizeElementFrameHeight(
      row.element_frame_height !== undefined && row.element_frame_height !== ''
        ? row.element_frame_height
        : baseParams.element_frame_height ?? DEFAULT_ELEMENT_FRAME_HEIGHT
    ),
    view_font_family: normalizeViewFontFamily(
      row.view_font_family !== undefined && row.view_font_family !== ''
        ? row.view_font_family
        : baseParams.view_font_family ?? DEFAULT_VIEW_FONT_FAMILY
    ),
    view_font_size: normalizeViewFontSize(
      row.view_font_size !== undefined && row.view_font_size !== ''
        ? row.view_font_size
        : baseParams.view_font_size ?? DEFAULT_VIEW_FONT_SIZE
    ),
    menu_button_scale: normalizeMenuButtonScale(
      row.menu_button_scale !== undefined && row.menu_button_scale !== ''
        ? row.menu_button_scale
        : baseParams.menu_button_scale ?? DEFAULT_MENU_BUTTON_SCALE
    ),
    element_badge_button_scale: normalizeElementBadgeButtonScale(
      row.element_badge_button_scale !== undefined && row.element_badge_button_scale !== ''
        ? row.element_badge_button_scale
        : baseParams.element_badge_button_scale ?? DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
    ),
    checkbox_size: normalizeCheckboxSize(
      row.checkbox_size !== undefined && row.checkbox_size !== ''
        ? row.checkbox_size
        : baseParams.checkbox_size ?? DEFAULT_CHECKBOX_SIZE
    ),
    collapse_button_size: normalizeCollapseButtonSize(
      row.collapse_button_size !== undefined && row.collapse_button_size !== ''
        ? row.collapse_button_size
        : baseParams.collapse_button_size ?? DEFAULT_COLLAPSE_BUTTON_SIZE
    ),
    calendar_month_zoom: normalizeCalendarZoom(
      row.calendar_month_zoom !== undefined && row.calendar_month_zoom !== ''
        ? row.calendar_month_zoom
        : baseParams.calendar_month_zoom ?? DEFAULT_CALENDAR_ZOOM
    ),
    calendar_week_zoom: normalizeCalendarZoom(
      row.calendar_week_zoom !== undefined && row.calendar_week_zoom !== ''
        ? row.calendar_week_zoom
        : baseParams.calendar_week_zoom ?? DEFAULT_CALENDAR_ZOOM
    ),
    default_recurrence_unit: normalizeRecurrenceUnit(
      row.default_recurrence_unit !== undefined && row.default_recurrence_unit !== ''
        ? row.default_recurrence_unit
        : baseParams.default_recurrence_unit ?? DEFAULT_RECURRENCE_UNIT
    ),
    default_recurrence_frequency: normalizePositiveRecurrenceInt(
      row.default_recurrence_frequency !== undefined && row.default_recurrence_frequency !== ''
        ? row.default_recurrence_frequency
        : baseParams.default_recurrence_frequency ?? DEFAULT_RECURRENCE_FREQUENCY
    ),
    default_recurrence_interval: normalizePositiveRecurrenceInt(
      row.default_recurrence_interval !== undefined && row.default_recurrence_interval !== ''
        ? row.default_recurrence_interval
        : baseParams.default_recurrence_interval ?? DEFAULT_RECURRENCE_INTERVAL
    ),
    recurrence_projection_horizon_months: normalizeRecurrenceHorizonMonths(
      row.recurrence_projection_horizon_months !== undefined && row.recurrence_projection_horizon_months !== ''
        ? row.recurrence_projection_horizon_months
        : baseParams.recurrence_projection_horizon_months ?? DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
    ),
    intra_day_order_map:
      row.intra_day_order_map !== undefined && String(row.intra_day_order_map).trim() !== ''
        ? parseIntraDayOrderMapParam(row.intra_day_order_map) ?? {}
        : parseIntraDayOrderMapParam(baseParams.intra_day_order_map) ?? {},
    main_menu_favorites:
      parseMainMenuFavoritesParam(row.main_menu_favorites) ??
      parseMainMenuFavoritesParam(baseParams.main_menu_favorites) ??
      [...DEFAULT_MAIN_MENU_FAVORITE_IDS],
  };
  if (parsedModules !== undefined) {
    result.enabled_modules = parsedModules;
    if (parsedModules.includes('etats_personnalises') && rawTplId) {
      result.etats_template_id = rawTplId as EtatCycleTemplateId;
    } else {
      delete result.etats_template_id;
    }
  } else {
    delete result.enabled_modules;
    delete result.etats_template_id;
  }
  return result;
}

let linkedDirectoryHandle: FileSystemDirectoryHandle | null = null;

const ZipLocalSync = {
  buildDefaultZipFilename,
  buildGlobalBackupZipFilename,
  inferAgendaNameFromZipFilename,
  sanitizeAgendaId,
  sanitizeZipFolderName,
  detectBatchAgendaConflicts,
  normalizeIncomingElements,
  normalizeIncomingPersonnes,
  normalizeIncomingParametres,

  async exportAgendaZipWithBytes(options: {
    filename?: string;
    agendaName: string;
    parametres: Parametres;
    elements: AgendaElement[];
    personnes: Personne[];
    refTables?: AgendaReferenceTables;
    skipBrowserDownload?: boolean;
    now?: Date;
  }): Promise<{ filename: string; bytes: Uint8Array; blob: Blob }> {
    const doneIo = appActivityTracker.beginOperation('write', 'Exportation de l\'agenda (.zip)…');
    try {
      const now = options.now ?? new Date();
      const realElements = (options.elements || []).filter((t) => !t.isVirtualRecurrence);
      const synced = ensureReferenceTablesForElements(options.refTables, realElements, {
        parametres: options.parametres,
      });
      const hasEtatsTable = Array.isArray(synced.refTables.etats);
      const effectiveAgendaName =
        (options.agendaName || options.parametres.liste_nom || 'Travail').trim() || 'Travail';
      const trimmedRequested = (options.filename || '').trim();
      const finalName = trimmedRequested
        ? resolveAgendaZipFilename(effectiveAgendaName, trimmedRequested, now.toISOString().slice(0, 10))
        : buildTimestampedBackupArchiveFilename({
            agendaName: effectiveAgendaName,
            format: 'csv',
            isGlobal: false,
            now,
          });
      const paramsRowObj = serializeCsvParametresRow(options.parametres, effectiveAgendaName, finalName, {
        etatsActive: hasEtatsTable,
      });
      const paramsRow = [paramsRowObj];
      const csvParamCols =
        paramsRowObj.enabled_modules !== undefined
          ? getParametresExportColumnsForModules({
              ...options.parametres,
              enabled_modules: normalizeEnabledModuleIds(paramsRowObj.enabled_modules),
            })
          : TABLE_DEFAULT_COLUMNS.parametres;

      const csvElementCols = [
        ...getElementExportColumnsForModules({
          parametres: options.parametres,
          refTables: synced.refTables,
        }),
        'medias',
      ];
      const csvPersonCols = [...TABLE_DEFAULT_COLUMNS.personnes, 'medias'];
      const zipEntries: ZipInputEntry[] = [
        {
          name: 'parametres.csv',
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(paramsRow, csvParamCols, ',', true)
          ),
          lastModified: now,
        },
        {
          name: 'elements.csv',
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(serializeCsvElements(synced.elements), csvElementCols, ',', true)
          ),
          lastModified: now,
        },
        {
          name: 'personnes.csv',
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(
              serializeCsvPersonnes(options.personnes || []),
              csvPersonCols,
              ',',
              true
            )
          ),
          lastModified: now,
        },
        {
          name: 'priorites.csv',
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(
              serializeCsvRefTable(synced.refTables.priorites),
              TABLE_DEFAULT_COLUMNS.priorites,
              ',',
              true
            )
          ),
          lastModified: now,
        },
        {
          name: 'statuts.csv',
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(
              serializeCsvRefTable(synced.refTables.statuts),
              TABLE_DEFAULT_COLUMNS.statuts,
              ',',
              true
            )
          ),
          lastModified: now,
        },
        {
          name: 'categories.csv',
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(
              serializeCsvRefTable(synced.refTables.categories),
              TABLE_DEFAULT_COLUMNS.categories,
              ',',
              true
            )
          ),
          lastModified: now,
        },
        ...(hasEtatsTable
          ? [
              {
                name: 'etats.csv',
                data: ensureUtf8BomCsvText(
                  serializeTableToStandardCsv(
                    serializeCsvRefTable(synced.refTables.etats!),
                    REF_TABLE_CSV_COLUMNS,
                    ',',
                    true
                  )
                ),
                lastModified: now,
              },
            ]
          : []),
      ];

      const zipBytes = await NativeZipEngine.createZip(zipEntries);
      const zipBlob = toZipBlob(zipBytes);

      if (
        !options.skipBrowserDownload &&
        typeof document !== 'undefined' &&
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
      ) {
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = finalName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      return { filename: finalName, bytes: zipBytes, blob: zipBlob };
    } finally {
      doneIo();
    }
  },

  async exportAgendaZip(options: {
    filename?: string;
    agendaName: string;
    parametres: Parametres;
    elements: AgendaElement[];
    personnes: Personne[];
    refTables?: AgendaReferenceTables;
    skipBrowserDownload?: boolean;
    now?: Date;
  }): Promise<string> {
    const res = await this.exportAgendaZipWithBytes(options);
    return res.filename;
  },

  async inspectZipFile(
    file: File | Blob | ArrayBuffer | Uint8Array,
    rawFileName?: string
  ): Promise<InspectedZipResult> {
    const resolvedFileName =
      rawFileName || (typeof File !== 'undefined' && file instanceof File ? file.name : 'agenda.zip');
    const doneRead = appActivityTracker.beginOperation('read', 'Lecture de l\'archive .zip…');
    try {
    const zipBytes = await readBinaryInputAsUint8Array(file);
    const extractedEntries = await NativeZipEngine.extractZip(zipBytes);

    let parametresRows: Record<string, string>[] = [];
    let elementsRows: Record<string, string>[] = [];
    let personnesRows: Record<string, string>[] = [];
    let prioritesRows: Record<string, string>[] = [];
    let statutsRows: Record<string, string>[] = [];
    let categoriesRows: Record<string, string>[] = [];
    let etatsRows: Record<string, string>[] = [];
    let hasCategoriesFile = false;
    let hasEtatsFile = false;
    let sawLegacyPeriodicitesCsv = false;
    const tables: ZipTablePreview[] = [];

    const names = Array.from(extractedEntries.keys());
    for (const fullName of names) {
      if (isHiddenOrSystemEntry(fullName)) continue;

      const baseName = fullName.split('/').pop() || '';
      if (!baseName.toLowerCase().endsWith('.csv')) continue;
      if (baseName.toLowerCase().includes('periodicite')) {
        sawLegacyPeriodicitesCsv = true;
        continue;
      }

      const tableType = classifyCsvTable(baseName);
      if (!tableType) continue;

      const text = NativeZipEngine.readText(extractedEntries, fullName) ?? '';
      const rawRows = parseUniversalCsv(text);
      const fnCheck = normalizeElementFilename(baseName);

      if (tableType === 'parametres') {
        parametresRows = normalizeElementSchema(rawRows);
        tables.push({ tableName: 'parametres', fileName: baseName, rowCount: parametresRows.length });
      } else if (tableType === 'elements') {
        elementsRows = normalizeElementSchema(rawRows);
        tables.push({ tableName: 'elements', fileName: fnCheck.filename, rowCount: elementsRows.length });
      } else if (tableType === 'personnes') {
        personnesRows = rawRows;
        tables.push({ tableName: 'personnes', fileName: baseName, rowCount: rawRows.length });
      } else if (tableType === 'priorites') {
        prioritesRows = rawRows;
        tables.push({ tableName: 'priorites', fileName: baseName, rowCount: rawRows.length });
      } else if (tableType === 'statuts') {
        statutsRows = rawRows;
        tables.push({ tableName: 'statuts', fileName: baseName, rowCount: rawRows.length });
      } else if (tableType === 'categories') {
        categoriesRows = rawRows;
        hasCategoriesFile = true;
        tables.push({ tableName: 'categories', fileName: baseName, rowCount: rawRows.length });
      } else if (tableType === 'etats') {
        etatsRows = rawRows;
        hasEtatsFile = true;
        tables.push({ tableName: 'etats', fileName: baseName, rowCount: rawRows.length });
      }
    }

    const previewElements = normalizeIncomingElements(elementsRows);
    const synced = buildRefTablesFromParsedCsv(
      {
        prioritesRows,
        statutsRows,
        categoriesRows,
        hasCategoriesFile,
        etatsRows,
        hasEtatsFile,
        parametresRow: parametresRows[0],
      },
      previewElements
    );
    if (
      parametresRows.length > 0 &&
      synced.refTables.etats !== undefined &&
      (!parametresRows[0].enabled_modules || String(parametresRows[0].enabled_modules).trim() === '')
    ) {
      parametresRows[0].enabled_modules = JSON.stringify(['etats_personnalises']);
    }

    const inferredFromParam = parametresRows[0]?.liste_nom?.trim();
    const inferredFromZip = inferAgendaNameFromZipFilename(resolvedFileName);
    const suggestedAgendaName = inferredFromParam || inferredFromZip || 'Travail';
    const migratedLegacySchema =
      sawLegacyPeriodicitesCsv ||
      wasLegacySchemaMigrated(elementsRows) ||
      wasLegacySchemaMigrated(parametresRows) ||
      names.some((n) => normalizeElementFilename(n.split('/').pop() || '').migrated);

    return {
      rawFileName: resolvedFileName,
      suggestedAgendaName,
      tables,
      totalRows:
        elementsRows.length +
        personnesRows.length +
        parametresRows.length +
        prioritesRows.length +
        statutsRows.length +
        categoriesRows.length +
        etatsRows.length,
      parametresRows,
      elementsRows,
      personnesRows,
      prioritesRows,
      statutsRows,
      categoriesRows,
      etatsRows,
      refTables: synced.refTables,
      migratedLegacySchema,
    };
    } finally {
      doneRead();
    }
  },

  async exportGlobalAgendasZip(options: {
    agendas: Array<{
      agendaId: string;
      nom: string;
      parametres: Parametres;
      elements: AgendaElement[];
      personnes: Personne[];
      refTables?: AgendaReferenceTables;
    }>;
    dateIso?: string;
    now?: Date;
    customFilename?: string;
    skipBrowserDownload?: boolean;
    onProgress?: (current: number, total: number, agendaName: string) => Promise<void> | void;
  }): Promise<{ filename: string; exportedCount: number; blob: Blob; bytes: Uint8Array }> {
    const selectedAgendas = Array.isArray(options?.agendas) ? options.agendas : [];
    if (selectedAgendas.length === 0) {
      throw new Error('Veuillez sélectionner au moins un agenda à exporter.');
    }

    const doneGlobalWrite = appActivityTracker.beginOperation('write', 'Exportation globale (.zip)…');
    try {

    const now = options.now ?? new Date();
    const zipEntries: ZipInputEntry[] = [];
    const usedFolders = new Set<string>();
    const total = selectedAgendas.length;
    const effectiveDateIso = options.dateIso || now.toISOString().slice(0, 10);
    const filename =
      options.customFilename && options.customFilename.trim()
        ? options.customFilename.trim().toLowerCase().endsWith('.zip')
          ? options.customFilename.trim()
          : `${options.customFilename.trim()}.zip`
        : options.dateIso && !options.now
          ? buildGlobalBackupZipFilename(effectiveDateIso)
          : buildTimestampedBackupArchiveFilename({
              format: 'csv',
              isGlobal: true,
              now,
            });

    for (let i = 0; i < total; i++) {
      const item = selectedAgendas[i];
      const effectiveAgendaName = (item.nom || item.parametres?.liste_nom || 'Agenda').trim() || 'Agenda';
      await options.onProgress?.(i + 1, total, effectiveAgendaName);

      const folderName = sanitizeZipFolderName(effectiveAgendaName, usedFolders);
      const realElements = (item.elements || []).filter((t) => !t.isVirtualRecurrence);
      const synced = ensureReferenceTablesForElements(item.refTables, realElements, {
        parametres: item.parametres,
      });
      const hasEtatsTable = Array.isArray(synced.refTables.etats);
      const individualZipName = resolveAgendaZipFilename(
        effectiveAgendaName,
        item.parametres?.liste_fichier,
        effectiveDateIso
      );

      const paramsRowObj = serializeCsvParametresRow(item.parametres, effectiveAgendaName, individualZipName, {
        etatsActive: hasEtatsTable,
      });
      const paramsRow = [paramsRowObj];
      const csvParamCols =
        paramsRowObj.enabled_modules !== undefined
          ? getParametresExportColumnsForModules({
              ...item.parametres,
              enabled_modules: normalizeEnabledModuleIds(paramsRowObj.enabled_modules),
            })
          : TABLE_DEFAULT_COLUMNS.parametres;

      const csvElementCols = [
        ...getElementExportColumnsForModules({
          parametres: item.parametres,
          refTables: synced.refTables,
        }),
        'medias',
      ];
      const csvPersonCols = [...TABLE_DEFAULT_COLUMNS.personnes, 'medias'];
      zipEntries.push(
        {
          name: `${folderName}/parametres.csv`,
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(paramsRow, csvParamCols, ',', true)
          ),
          lastModified: now,
        },
        {
          name: `${folderName}/elements.csv`,
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(serializeCsvElements(synced.elements), csvElementCols, ',', true)
          ),
          lastModified: now,
        },
        {
          name: `${folderName}/personnes.csv`,
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(
              serializeCsvPersonnes(item.personnes || []),
              csvPersonCols,
              ',',
              true
            )
          ),
          lastModified: now,
        },
        {
          name: `${folderName}/priorites.csv`,
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(serializeCsvRefTable(synced.refTables.priorites), TABLE_DEFAULT_COLUMNS.priorites, ',', true)
          ),
          lastModified: now,
        },
        {
          name: `${folderName}/statuts.csv`,
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(serializeCsvRefTable(synced.refTables.statuts), TABLE_DEFAULT_COLUMNS.statuts, ',', true)
          ),
          lastModified: now,
        },
        {
          name: `${folderName}/categories.csv`,
          data: ensureUtf8BomCsvText(
            serializeTableToStandardCsv(serializeCsvRefTable(synced.refTables.categories), TABLE_DEFAULT_COLUMNS.categories, ',', true)
          ),
          lastModified: now,
        },
        ...(hasEtatsTable
          ? [
              {
                name: `${folderName}/etats.csv`,
                data: ensureUtf8BomCsvText(
                  serializeTableToStandardCsv(
                    serializeCsvRefTable(synced.refTables.etats!),
                    REF_TABLE_CSV_COLUMNS,
                    ',',
                    true
                  )
                ),
                lastModified: now,
              },
            ]
          : [])
      );
    }

    const zipBytes = await NativeZipEngine.createZip(zipEntries);
    const zipBlob = toZipBlob(zipBytes);

    if (
      !options.skipBrowserDownload &&
      typeof document !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    return {
      filename,
      exportedCount: total,
      blob: zipBlob,
      bytes: zipBytes,
    };
    } finally {
      doneGlobalWrite();
    }
  },

  async inspectGlobalAgendasZip(
    file: File | Blob | ArrayBuffer | Uint8Array,
    rawFileName?: string
  ): Promise<InspectedGlobalZipResult> {
    const resolvedName =
      rawFileName || (typeof File !== 'undefined' && file instanceof File ? file.name : 'sauvegarde_globale_agendas.zip');
    if (
      !file ||
      (typeof Blob !== 'undefined' && file instanceof Blob && file.size === 0) ||
      (file instanceof Uint8Array && file.byteLength === 0) ||
      (file instanceof ArrayBuffer && file.byteLength === 0)
    ) {
      throw new Error('Le fichier ZIP sélectionné est vide.');
    }

    const doneGlobalRead = appActivityTracker.beginOperation('read', 'Lecture de la sauvegarde globale (.zip)…');
    try {

    let extractedEntries: Awaited<ReturnType<typeof NativeZipEngine.extractZip>>;
    try {
      const zipBytes = await readBinaryInputAsUint8Array(file);
      extractedEntries = await NativeZipEngine.extractZip(zipBytes);
    } catch {
      throw new Error("Le fichier sélectionné n'est pas une archive ZIP valide ou est corrompu.");
    }

    const folderBuckets = new Map<
      string,
      {
        folderPath: string;
        folderName: string;
        tables: ZipTablePreview[];
        parametresRows: Record<string, string>[];
        elementsRows: Record<string, string>[];
        personnesRows: Record<string, string>[];
        prioritesRows: Record<string, string>[];
        statutsRows: Record<string, string>[];
        categoriesRows: Record<string, string>[];
        etatsRows: Record<string, string>[];
        hasCategoriesFile: boolean;
        hasEtatsFile: boolean;
      }
    >();

    const names = Array.from(extractedEntries.keys());
    for (const rawPath of names) {
      const cleanPath = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
      if (isHiddenOrSystemEntry(cleanPath)) continue;

      const segments = cleanPath.split('/').filter(Boolean);
      if (segments.length < 2) continue;

      const baseName = segments[segments.length - 1] || '';
      if (!baseName.toLowerCase().endsWith('.csv')) continue;

      const tableType = classifyCsvTable(baseName);
      if (!tableType) continue;

      const folderPath = segments.slice(0, -1).join('/');
      const folderName = segments[segments.length - 2] || 'Agenda';
      let bucket = folderBuckets.get(folderPath);
      if (!bucket) {
        bucket = {
          folderPath,
          folderName,
          tables: [],
          parametresRows: [],
          elementsRows: [],
          personnesRows: [],
          prioritesRows: [],
          statutsRows: [],
          categoriesRows: [],
          etatsRows: [],
          hasCategoriesFile: false,
          hasEtatsFile: false,
        };
        folderBuckets.set(folderPath, bucket);
      }

      const text = NativeZipEngine.readText(extractedEntries, rawPath) ?? '';
      const rawRows = parseUniversalCsv(text);
      const fnCheck = normalizeElementFilename(baseName);

      if (tableType === 'parametres') {
        bucket.parametresRows = normalizeElementSchema(rawRows);
        bucket.tables.push({ tableName: 'parametres', fileName: baseName, rowCount: bucket.parametresRows.length });
      } else if (tableType === 'elements') {
        bucket.elementsRows = normalizeElementSchema(rawRows);
        bucket.tables.push({ tableName: 'elements', fileName: fnCheck.filename, rowCount: bucket.elementsRows.length });
      } else if (tableType === 'personnes') {
        bucket.personnesRows = rawRows;
        bucket.tables.push({ tableName: 'personnes', fileName: baseName, rowCount: rawRows.length });
      } else if (tableType === 'priorites') {
        bucket.prioritesRows = rawRows;
        bucket.tables.push({ tableName: 'priorites', fileName: baseName, rowCount: rawRows.length });
      } else if (tableType === 'statuts') {
        bucket.statutsRows = rawRows;
        bucket.tables.push({ tableName: 'statuts', fileName: baseName, rowCount: rawRows.length });
      } else if (tableType === 'categories') {
        bucket.categoriesRows = rawRows;
        bucket.hasCategoriesFile = true;
        bucket.tables.push({ tableName: 'categories', fileName: baseName, rowCount: rawRows.length });
      } else if (tableType === 'etats') {
        bucket.etatsRows = rawRows;
        bucket.hasEtatsFile = true;
        bucket.tables.push({ tableName: 'etats', fileName: baseName, rowCount: rawRows.length });
      }
    }

    const agendas: GlobalZipAgendaEntry[] = [];
    for (const bucket of folderBuckets.values()) {
      if (bucket.tables.length === 0) continue;
      const inferredFromParam = bucket.parametresRows[0]?.liste_nom?.trim();
      const cleanedFolderLabel = bucket.folderName.replace(/_+/g, ' ').trim();
      const agendaName = inferredFromParam || cleanedFolderLabel || bucket.folderName;
      const previewNormalizedElements = normalizeIncomingElements(bucket.elementsRows);
      const synced = buildRefTablesFromParsedCsv(
        {
          ...bucket,
          parametresRow: bucket.parametresRows[0],
        },
        previewNormalizedElements
      );
      if (
        bucket.parametresRows.length > 0 &&
        synced.refTables.etats !== undefined &&
        (!bucket.parametresRows[0].enabled_modules ||
          String(bucket.parametresRows[0].enabled_modules).trim() === '')
      ) {
        bucket.parametresRows[0].enabled_modules = JSON.stringify(['etats_personnalises']);
      }
      agendas.push({
        folderPath: bucket.folderPath,
        folderName: bucket.folderName,
        agendaName,
        tables: bucket.tables,
        totalRows:
          bucket.elementsRows.length +
          bucket.personnesRows.length +
          bucket.parametresRows.length +
          bucket.prioritesRows.length +
          bucket.statutsRows.length +
          bucket.categoriesRows.length +
          bucket.etatsRows.length,
        elementCount: synced.elements.length,
        activeElementCount: countActiveElementsForAgenda(synced.elements),
        personCount: bucket.personnesRows.length,
        parametresRows: bucket.parametresRows,
        elementsRows: bucket.elementsRows,
        personnesRows: bucket.personnesRows,
        prioritesRows: bucket.prioritesRows,
        statutsRows: bucket.statutsRows,
        categoriesRows: bucket.categoriesRows,
        etatsRows: bucket.etatsRows,
        refTables: synced.refTables,
      });
    }

    if (agendas.length === 0) {
      throw new Error(
        "Aucun sous-dossier d'agenda valide (contenant elements.csv, personnes.csv ou parametres.csv) n'a été détecté dans cette archive ZIP globale."
      );
    }

    agendas.sort((a, b) => a.agendaName.localeCompare(b.agendaName, 'fr', { sensitivity: 'base' }));

    return {
      rawFileName: resolvedName,
      agendas,
    };
    } finally {
      doneGlobalRead();
    }
  },

  isFileSystemAccessSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
    );
  },

  getLinkedDirectoryName(): string | null {
    return linkedDirectoryHandle?.name || null;
  },

  async pickLocalDirectory(): Promise<string | null> {
    if (!this.isFileSystemAccessSupported()) {
      throw new Error('API File System Access non supportée sur ce navigateur.');
    }
    const picker = (
      window as unknown as {
        showDirectoryPicker: (opts?: { id?: string; mode?: string }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    try {
      linkedDirectoryHandle = await picker({ id: 'mes_agendas_csv_dir', mode: 'readwrite' });
    } catch (err) {
      if (err && typeof err === 'object' && (err as { name?: string }).name === 'TypeError') {
        linkedDirectoryHandle = await picker({ mode: 'readwrite' });
      } else {
        throw err;
      }
    }
    return linkedDirectoryHandle?.name || null;
  },

  async pushToLocalDirectory(options: {
    agendaName: string;
    parametres: Parametres;
    elements: AgendaElement[];
    personnes: Personne[];
    refTables?: AgendaReferenceTables;
  }): Promise<{ directoryName: string; filesWritten: string[] }> {
    if (typeof window !== 'undefined') {
      void (window as unknown as {
        StandaloneStorage?: { prepareFsaUserGestureIfActive?: (opts?: { forceManual?: boolean }) => Promise<void> };
      }).StandaloneStorage?.prepareFsaUserGestureIfActive?.({ forceManual: true });
    }
    if (!linkedDirectoryHandle) {
      await this.pickLocalDirectory();
    }
    if (!linkedDirectoryHandle) {
      throw new Error('Aucun dossier local sélectionné.');
    }
    await ensureCsvDirectoryPermission(linkedDirectoryHandle, 'readwrite');

    const doneDirWrite = appActivityTracker.beginOperation('write', 'Écriture CSV dans le dossier local…');
    try {

    const cleanPrefix = sanitizeAgendaId(options.agendaName || DEFAULT_INITIAL_AGENDA_ID);
    const realElements = (options.elements || []).filter((t) => !t.isVirtualRecurrence);
    const synced = ensureReferenceTablesForElements(options.refTables, realElements, {
      parametres: options.parametres,
    });
    const hasEtatsTable = Array.isArray(synced.refTables.etats);

    const paramsRowObj = serializeCsvParametresRow(options.parametres, options.agendaName, undefined, {
      etatsActive: hasEtatsTable,
    });
    const csvParamCols =
      paramsRowObj.enabled_modules !== undefined
        ? getParametresExportColumnsForModules({
            ...options.parametres,
            enabled_modules: normalizeEnabledModuleIds(paramsRowObj.enabled_modules),
          })
        : TABLE_DEFAULT_COLUMNS.parametres;
    const csvElementCols = [
      ...getElementExportColumnsForModules({
        parametres: options.parametres,
        refTables: synced.refTables,
      }),
      'medias',
    ];

    const filesToWrite: Array<{ filename: string; content: string }> = [
      {
        filename: `${cleanPrefix}_parametres.csv`,
        content: ensureUtf8BomCsvText(
          serializeTableToStandardCsv(
            [paramsRowObj],
            csvParamCols,
            ',',
            true
          )
        ),
      },
      {
        filename: `${cleanPrefix}_elements.csv`,
        content: ensureUtf8BomCsvText(
          serializeTableToStandardCsv(serializeCsvElements(synced.elements), csvElementCols, ',', true)
        ),
      },
      {
        filename: `${cleanPrefix}_personnes.csv`,
        content: ensureUtf8BomCsvText(
          serializeTableToStandardCsv(serializeCsvPersonnes(options.personnes || []), [...TABLE_DEFAULT_COLUMNS.personnes, 'medias'], ',', true)
        ),
      },
      {
        filename: `${cleanPrefix}_priorites.csv`,
        content: ensureUtf8BomCsvText(
          serializeTableToStandardCsv(serializeCsvRefTable(synced.refTables.priorites), TABLE_DEFAULT_COLUMNS.priorites, ',', true)
        ),
      },
      {
        filename: `${cleanPrefix}_statuts.csv`,
        content: ensureUtf8BomCsvText(
          serializeTableToStandardCsv(serializeCsvRefTable(synced.refTables.statuts), TABLE_DEFAULT_COLUMNS.statuts, ',', true)
        ),
      },
      {
        filename: `${cleanPrefix}_categories.csv`,
        content: ensureUtf8BomCsvText(
          serializeTableToStandardCsv(serializeCsvRefTable(synced.refTables.categories), TABLE_DEFAULT_COLUMNS.categories, ',', true)
        ),
      },
      ...(hasEtatsTable
        ? [
            {
              filename: `${cleanPrefix}_etats.csv`,
              content: ensureUtf8BomCsvText(
                serializeTableToStandardCsv(
                  serializeCsvRefTable(synced.refTables.etats!),
                  REF_TABLE_CSV_COLUMNS,
                  ',',
                  true
                )
              ),
            },
          ]
        : []),
    ];

    const dirHandleRef = linkedDirectoryHandle;
    const safeRawPrefix =
      String(options.agendaName || '')
        .replace(/[/\\:\x00-\x1f\x7f]/g, '_')
        .replace(/\.{2,}/g, '_')
        .trim() || cleanPrefix;
    if (!hasEtatsTable && typeof dirHandleRef.removeEntry === 'function') {
      const obsoleteEtatFiles = Array.from(
        new Set([`${cleanPrefix}_etats.csv`, `${safeRawPrefix}_etats.csv`])
      );
      for (const obsoleteName of obsoleteEtatFiles) {
        try {
          await dirHandleRef.removeEntry(obsoleteName);
        } catch {
          // Ignore si absent ou restriction SAF
        }
      }
    }

    const filesWritten: string[] = [];
    for (const f of filesToWrite) {
      await writeSafCompatibleCsvFile(dirHandleRef, f.filename, f.content);
      filesWritten.push(f.filename);
    }

    return {
      directoryName: dirHandleRef.name,
      filesWritten,
    };
    } finally {
      doneDirWrite();
    }
  },

  async inspectLocalDirectoryAgenda(agendaName: string): Promise<{
    directoryName: string;
    filesFound: string[];
    parametresRows: Record<string, string>[];
    elementsRows: Record<string, string>[];
    personnesRows: Record<string, string>[];
    prioritesRows: Record<string, string>[];
    statutsRows: Record<string, string>[];
    categoriesRows: Record<string, string>[];
    etatsRows?: Record<string, string>[];
    refTables: AgendaReferenceTables;
  }> {
    if (typeof window !== 'undefined') {
      void (window as unknown as {
        StandaloneStorage?: { prepareFsaUserGestureIfActive?: (opts?: { forceManual?: boolean }) => Promise<void> };
      }).StandaloneStorage?.prepareFsaUserGestureIfActive?.({ forceManual: true });
    }
    if (!linkedDirectoryHandle) {
      await this.pickLocalDirectory();
    }
    if (!linkedDirectoryHandle) {
      throw new Error('Aucun dossier local sélectionné.');
    }
    await ensureCsvDirectoryPermission(linkedDirectoryHandle, 'read');

    const doneDirRead = appActivityTracker.beginOperation('read', 'Lecture CSV depuis le dossier local…');
    try {

    const dirHandleRef = linkedDirectoryHandle;
    const cleanPrefix = sanitizeAgendaId(agendaName || DEFAULT_INITIAL_AGENDA_ID);
    const safeRawPrefix = String(agendaName || '')
      .replace(/[/\\:\x00-\x1f\x7f]/g, '_')
      .replace(/\.{2,}/g, '_')
      .trim() || cleanPrefix;
    const candidates: Array<{
      table: ZipTableName;
      names: string[];
    }> = [
      { table: 'parametres', names: [`${cleanPrefix}_parametres.csv`, `${safeRawPrefix}_parametres.csv`, 'parametres.csv'] },
      {
        table: 'elements',
        names: [
          `${cleanPrefix}_elements.csv`,
          `${safeRawPrefix}_elements.csv`,
          'elements.csv',
          `${cleanPrefix}_taches.csv`,
          `${safeRawPrefix}_taches.csv`,
          'taches.csv',
        ],
      },
      { table: 'personnes', names: [`${cleanPrefix}_personnes.csv`, `${safeRawPrefix}_personnes.csv`, 'personnes.csv'] },
      { table: 'priorites', names: [`${cleanPrefix}_priorites.csv`, `${safeRawPrefix}_priorites.csv`, 'priorites.csv'] },
      { table: 'statuts', names: [`${cleanPrefix}_statuts.csv`, `${safeRawPrefix}_statuts.csv`, 'statuts.csv'] },
      { table: 'categories', names: [`${cleanPrefix}_categories.csv`, `${safeRawPrefix}_categories.csv`, 'categories.csv'] },
      { table: 'etats', names: [`${cleanPrefix}_etats.csv`, `${safeRawPrefix}_etats.csv`, 'etats.csv'] },
    ];

    let parametresRows: Record<string, string>[] = [];
    let elementsRows: Record<string, string>[] = [];
    let personnesRows: Record<string, string>[] = [];
    let prioritesRows: Record<string, string>[] = [];
    let statutsRows: Record<string, string>[] = [];
    let categoriesRows: Record<string, string>[] = [];
    let etatsRows: Record<string, string>[] = [];
    let hasCategoriesFile = false;
    let hasEtatsFile = false;
    const filesFound: string[] = [];

    const readResults = await Promise.all(
      candidates.map(async (item) => {
        for (const candidateName of item.names) {
          try {
            const fh =
              getSafDirectoryWritableOverrideHandle(dirHandleRef, candidateName) ??
              (await dirHandleRef.getFileHandle(candidateName));
            const file = await fh.getFile();
            const text = await readSafCompatibleText(file);
            const rows = parseUniversalCsv(text);
            return { table: item.table, candidateName, rows };
          } catch {
            // file not found under this candidate name, try next
          }
        }
        return null;
      })
    );

    for (const found of readResults) {
      if (!found) continue;
      filesFound.push(found.candidateName);
      if (found.table === 'parametres') parametresRows = normalizeElementSchema(found.rows);
      if (found.table === 'elements') elementsRows = normalizeElementSchema(found.rows);
      if (found.table === 'personnes') personnesRows = found.rows;
      if (found.table === 'priorites') prioritesRows = found.rows;
      if (found.table === 'statuts') statutsRows = found.rows;
      if (found.table === 'categories') {
        categoriesRows = found.rows;
        hasCategoriesFile = true;
      }
      if (found.table === 'etats') {
        etatsRows = found.rows;
        hasEtatsFile = true;
      }
    }

    const previewElements = normalizeIncomingElements(elementsRows);
    const synced = buildRefTablesFromParsedCsv(
      {
        prioritesRows,
        statutsRows,
        categoriesRows,
        hasCategoriesFile,
        etatsRows,
        hasEtatsFile,
        parametresRow: parametresRows[0],
      },
      previewElements
    );
    if (
      parametresRows.length > 0 &&
      synced.refTables.etats !== undefined &&
      (!parametresRows[0].enabled_modules || String(parametresRows[0].enabled_modules).trim() === '')
    ) {
      parametresRows[0].enabled_modules = JSON.stringify(['etats_personnalises']);
    }

    return {
      directoryName: dirHandleRef.name,
      filesFound,
      parametresRows,
      elementsRows,
      personnesRows,
      prioritesRows,
      statutsRows,
      categoriesRows,
      etatsRows,
      refTables: synced.refTables,
    };
    } finally {
      doneDirRead();
    }
  },
};

if (typeof window !== 'undefined') {
  (window as unknown as { ZipLocalSync: typeof ZipLocalSync }).ZipLocalSync = ZipLocalSync;
}
export { ZipLocalSync };
export default ZipLocalSync;
