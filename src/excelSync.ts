import * as XLSX from 'xlsx';
import {
  APP_VERSION,
  applyExcelMappingToRows,
  autoDetectExcelMapping,
  DEFAULT_APP_THEME,
  DEFAULT_CALENDAR_ZOOM,
  DEFAULT_CHECKBOX_SIZE,
  DEFAULT_COLLAPSE_BUTTON_SIZE,
  DEFAULT_ELEMENT_COLOR_CRITERION,
  DEFAULT_ELEMENT_FRAME_HEIGHT,
  DEFAULT_MAIN_MENU_FAVORITE_IDS,
  DEFAULT_MAX_ELEMENTS_PER_DAY,
  DEFAULT_MAX_SERVER_BACKUPS,
  DEFAULT_MENU_BUTTON_SCALE,
  DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
  DEFAULT_NON_WORKING_DAYS,
  DEFAULT_VIEW_FONT_FAMILY,
  DEFAULT_VIEW_FONT_SIZE,
  DEFAULT_RECURRENCE_UNIT,
  DEFAULT_RECURRENCE_FREQUENCY,
  DEFAULT_RECURRENCE_INTERVAL,
  DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  ensureReferenceTablesForElements,
  getElementCategoryIds,
  getElementExportColumnsForModules,
  getElementMappableFieldsForModules,
  getParametresExportColumnsForModules,
  integrateElementsLogic,
  isArchetypeModuleEnabled,
  normalizeAppTheme,
  normalizeCalendarZoom,
  normalizeCheckboxSize,
  normalizeCollapseButtonSize,
  normalizeElementColorCriterion,
  normalizeElementColumnMapping,
  normalizeElementFrameHeight,
  normalizeElementSchema,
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
  normalizeViewFontFamily,
  normalizeViewFontSize,
  parseCustomSortConfigParam,
  parseHeaderLayoutParam,
  parseIntraDayOrderMapParam,
  parseMainMenuFavoritesParam,
  serializeCustomSortConfigParam,
  serializeHeaderLayoutParam,
  serializeHeaderRowsVisibilityParam,
  serializeIntraDayOrderMapParam,
  serializeMainMenuFavoritesParam,
  TABLE_DEFAULT_COLUMNS,
  ELEMENT_MAPPABLE_FIELDS,
  upgradeHeaderRowsVisibilityForLayout,
  autoDetectAdvancedColumnMapping,
  buildColumnsAndRowObjectsFromMatrix,
  buildReadableSpreadsheetExportTable,
  buildTimestampedReadableExportFilename,
  decodeSpreadsheetCsvBytes,
  deleteMappingProfile,
  LS_SPREADSHEET_PROFILES_KEY,
  normalizeMappingProfilesList,
  parseRawCsvMatrix,
  renameMappingProfile,
  serializeReadableSpreadsheetToCsvWithBom,
  upsertMappingProfile,
  UTF8_BOM,
  type AgendaReferenceTables,
  type ArchetypeModuleId,
  type ExtendedRefTableKind,
  type Parametres,
  type Personne,
  type RefTableItem,
  type AgendaElement,
  type SpreadsheetMappingProfile,
  type SpreadsheetTargetFieldKey,
  SPREADSHEET_IGNORE_COLUMN_VALUE,
} from './logic.ts';
import { appActivityTracker } from './activityTracker.ts';
import {
  readSafCompatibleBytes,
  writeSafCompatibleCsvFile,
  writeSafCompatibleDirectoryFile,
} from './storageEngine.ts';

export const EXCEL_MAPPING_STORAGE_KEY = 'agenda_v162_excel_mapping';

const REF_SHEET_MAP: Record<string, ExtendedRefTableKind> = {
  priorites: 'priorites',
  statuts: 'statuts',
  categories: 'categories',
  etats: 'etats',
};

function normalizeSheetAsciiKey(sheetName: string): string {
  return String(sheetName || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function detectRefTableSheetKind(sheetName: string): ExtendedRefTableKind | null {
  const norm = normalizeSheetAsciiKey(sheetName);
  return REF_SHEET_MAP[norm] || null;
}

function isParametresSheetName(sheetName: string): boolean {
  const norm = normalizeSheetAsciiKey(sheetName);
  return norm === 'parametres' || norm === 'parametre';
}

export function readExcelWorkbookSafely(bytes: Uint8Array, fileName: string): XLSX.WorkBook {
  const lowerName = String(fileName || '').trim().toLowerCase();
  const len = bytes.byteLength;
  const isZip =
    len >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
  const isOle2 =
    len >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;
  const isBiffStream =
    len >= 4 &&
    bytes[0] === 0x09 &&
    (bytes[1] === 0x00 || bytes[1] === 0x02 || bytes[1] === 0x04 || bytes[1] === 0x08);
  const isUtf16Bom =
    len >= 4 &&
    ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff));

  let startIdx = 0;
  if (len >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    startIdx = 3;
  }
  while (
    startIdx < len &&
    (bytes[startIdx] === 0x20 ||
      bytes[startIdx] === 0x09 ||
      bytes[startIdx] === 0x0a ||
      bytes[startIdx] === 0x0d)
  ) {
    startIdx += 1;
  }
  const startsWithAngleBracket = startIdx < len && bytes[startIdx] === 0x3c;

  if (startsWithAngleBracket || isUtf16Bom) {
    let decodedMarkup = '';
    if (isUtf16Bom && typeof TextDecoder !== 'undefined') {
      const enc = bytes[0] === 0xff ? 'utf-16le' : 'utf-16be';
      decodedMarkup = new TextDecoder(enc).decode(bytes).trim();
    } else {
      decodedMarkup = decodeSpreadsheetCsvBytes(bytes).text.trim();
    }
    if (decodedMarkup.startsWith('<')) {
      if (!/<(?:table|workbook|ss:workbook|worksheet|tr)\b/i.test(decodedMarkup)) {
        throw new Error(
          `Le fichier Excel « ${fileName} » est illisible ou son format XML/HTML est corrompu.`
        );
      }
      let markupWb: XLSX.WorkBook;
      try {
        markupWb = XLSX.read(decodedMarkup, { type: 'string', cellDates: false });
      } catch (err) {
        throw new Error(
          `Le fichier Excel « ${fileName} » est illisible ou son format XML/HTML est corrompu (${err instanceof Error ? err.message : String(err)}).`
        );
      }
      if (!markupWb || !Array.isArray(markupWb.SheetNames) || markupWb.SheetNames.length === 0) {
        throw new Error(`Le fichier Excel « ${fileName} » ne contient aucune feuille exploitable.`);
      }
      return markupWb;
    }
  }

  if (lowerName.endsWith('.xlsx') && !isZip) {
    throw new Error(
      `Le fichier Excel « ${fileName} » est illisible ou son format binaire (.xlsx) est corrompu.`
    );
  }

  if (!isZip && !isOle2 && !isBiffStream) {
    let controlCount = 0;
    const sampleLimit = Math.min(len, 4096);
    for (let i = 0; i < sampleLimit; i++) {
      const b = bytes[i];
      if (b === 0x00) {
        throw new Error(
          `Le fichier Excel « ${fileName} » est illisible ou son format binaire est corrompu.`
        );
      }
      if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) {
        controlCount += 1;
      }
    }
    if (sampleLimit > 0 && controlCount / sampleLimit > 0.1) {
      throw new Error(
        `Le fichier Excel « ${fileName} » est illisible ou son format binaire est corrompu.`
      );
    }
    const asciiPrefix = String.fromCharCode(...Array.from(bytes.subarray(startIdx, Math.min(len, startIdx + 16))));
    const isSylkOrDif = asciiPrefix.startsWith('ID;') || asciiPrefix.startsWith('TABLE');
    if (lowerName.endsWith('.xls') && !isSylkOrDif) {
      throw new Error(
        `Le fichier Excel « ${fileName} » est illisible ou son format binaire (.xls) est corrompu.`
      );
    }
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(bytes, { type: 'array', cellDates: false });
  } catch (err) {
    throw new Error(
      `Le fichier Excel « ${fileName} » est illisible ou son format binaire est corrompu (${err instanceof Error ? err.message : String(err)}).`
    );
  }
  if (!workbook || !Array.isArray(workbook.SheetNames) || workbook.SheetNames.length === 0) {
    throw new Error(`Le fichier Excel « ${fileName} » ne contient aucune feuille exploitable.`);
  }
  return workbook;
}

export interface InspectedExcelSheet {
  name: string;
  headers: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  rawMatrix?: unknown[][];
}

export interface InspectedExcelResult {
  fileName: string;
  sheets: InspectedExcelSheet[];
  defaultSheet: string;
  detectedMapping: Record<string, string>;
  advancedMapping?: Record<string, SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE>;
  isCsv?: boolean;
  csvEncoding?: 'utf-8' | 'windows-1252';
  csvDelimiter?: ',' | ';' | '\t';
  importedRefTables?: Partial<AgendaReferenceTables>;
  importedParametres?: Partial<Parametres>;
}

export function serializeParametresSheetRows(
  parametres?: Partial<Parametres>,
  options?: { etatsActive?: boolean }
): Record<string, unknown>[] {
  const p = parametres || {};
  const listeNom = String(p.liste_nom || 'Travail').trim() || 'Travail';
  const rawMods: unknown = p.enabled_modules;
  const hasExplicitModules = Boolean(
    Array.isArray(rawMods) || (typeof rawMods === 'string' && rawMods.trim().startsWith('['))
  );
  const resolvedModules: ArchetypeModuleId[] | undefined = hasExplicitModules
    ? normalizeEnabledModuleIds(rawMods)
    : options?.etatsActive
      ? ['etats_personnalises']
      : undefined;
  const row: Record<string, unknown> = {
    liste_nom: listeNom,
    liste_fichier: p.liste_fichier || `${listeNom}.zip`,
    dernier_mois: typeof p.dernier_mois === 'number' ? p.dernier_mois : new Date().getMonth(),
    interface_mode: p.interface_mode === 'succinct' ? 'succinct' : 'étendu',
    langue: p.langue === 'en' ? 'en' : 'fr',
    fuseau_horaire: p.fuseau_horaire || '',
    suppression_jours: typeof p.suppression_jours === 'number' ? p.suppression_jours : 7,
    notifications_actives: p.notifications_actives !== false ? 1 : 0,
    notifications_muette: p.notifications_muette ? 1 : 0,
    '1er_jour_semaine': p['1er_jour_semaine'] === 'Dimanche' ? 'Dimanche' : 'Lundi',
    sauvegarde_auto_delai_minutes:
      typeof p.sauvegarde_auto_delai_minutes === 'number' ? p.sauvegarde_auto_delai_minutes : 5,
    theme: normalizeAppTheme(p.theme ?? DEFAULT_APP_THEME),
    jours_ouvres_auto: p.jours_ouvres_auto !== false ? 1 : 0,
    jours_non_travailles: normalizeNonWorkingDays(
      p.jours_non_travailles,
      [...DEFAULT_NON_WORKING_DAYS]
    ).join(','),
    nb_max_elements_jour: normalizeMaxElementsPerDay(
      p.nb_max_elements_jour,
      DEFAULT_MAX_ELEMENTS_PER_DAY
    ),
    max_server_backups: normalizeMaxServerBackups(
      p.max_server_backups,
      DEFAULT_MAX_SERVER_BACKUPS
    ),
    header_layout: serializeHeaderLayoutParam(p.header_layout),
    header_rows_visibility: serializeHeaderRowsVisibilityParam(p.header_rows_visibility),
    custom_sort_config: serializeCustomSortConfigParam(p.custom_sort_config),
    element_color_criterion: normalizeElementColorCriterion(
      p.element_color_criterion ?? DEFAULT_ELEMENT_COLOR_CRITERION
    ),
    element_frame_height: normalizeElementFrameHeight(
      p.element_frame_height,
      DEFAULT_ELEMENT_FRAME_HEIGHT
    ),
    view_font_family: normalizeViewFontFamily(p.view_font_family, DEFAULT_VIEW_FONT_FAMILY),
    view_font_size: normalizeViewFontSize(p.view_font_size, DEFAULT_VIEW_FONT_SIZE),
    main_menu_favorites: serializeMainMenuFavoritesParam(
      p.main_menu_favorites ?? [...DEFAULT_MAIN_MENU_FAVORITE_IDS]
    ),
    menu_button_scale: normalizeMenuButtonScale(
      p.menu_button_scale,
      DEFAULT_MENU_BUTTON_SCALE
    ),
    element_badge_button_scale: normalizeElementBadgeButtonScale(
      p.element_badge_button_scale,
      DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
    ),
    checkbox_size: normalizeCheckboxSize(p.checkbox_size, DEFAULT_CHECKBOX_SIZE),
    collapse_button_size: normalizeCollapseButtonSize(
      p.collapse_button_size,
      DEFAULT_COLLAPSE_BUTTON_SIZE
    ),
    calendar_month_zoom: normalizeCalendarZoom(
      p.calendar_month_zoom,
      DEFAULT_CALENDAR_ZOOM
    ),
    calendar_week_zoom: normalizeCalendarZoom(
      p.calendar_week_zoom,
      DEFAULT_CALENDAR_ZOOM
    ),
    default_recurrence_unit: normalizeRecurrenceUnit(
      p.default_recurrence_unit,
      DEFAULT_RECURRENCE_UNIT
    ),
    default_recurrence_frequency: normalizePositiveRecurrenceInt(
      p.default_recurrence_frequency,
      DEFAULT_RECURRENCE_FREQUENCY
    ),
    default_recurrence_interval: normalizePositiveRecurrenceInt(
      p.default_recurrence_interval,
      DEFAULT_RECURRENCE_INTERVAL
    ),
    recurrence_projection_horizon_months: normalizeRecurrenceHorizonMonths(
      p.recurrence_projection_horizon_months,
      DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
    ),
    intra_day_order_map: serializeIntraDayOrderMapParam(p.intra_day_order_map),
  };
  if (resolvedModules !== undefined) {
    row.enabled_modules = JSON.stringify(resolvedModules);
    const tplId = typeof p.etats_template_id === 'string' ? p.etats_template_id.trim() : '';
    if (resolvedModules.includes('etats_personnalises') && tplId) {
      row.etats_template_id = tplId;
    }
  }
  return [row];
}

export function parseParametresSheetRow(rawRow: Record<string, unknown> | undefined): Partial<Parametres> | undefined {
  if (!rawRow || typeof rawRow !== 'object') return undefined;
  const row = normalizeElementSchema(rawRow) as Record<string, unknown>;
  const out: Partial<Parametres> = {};
  const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v).trim());
  const boolVal = (v: unknown): boolean =>
    v === true || v === 1 || str(v) === '1' || str(v).toLowerCase() === 'true';

  if (str(row.liste_nom)) out.liste_nom = str(row.liste_nom);
  if (str(row.liste_fichier)) out.liste_fichier = str(row.liste_fichier);
  if (str(row.dernier_mois) !== '' && Number.isFinite(Number(row.dernier_mois))) {
    out.dernier_mois = Number(row.dernier_mois);
  }
  if (str(row.interface_mode)) {
    out.interface_mode = str(row.interface_mode) === 'succinct' ? 'succinct' : 'étendu';
  }
  if (str(row.langue)) out.langue = str(row.langue) === 'en' ? 'en' : 'fr';
  if (str(row.fuseau_horaire)) out.fuseau_horaire = str(row.fuseau_horaire);
  if (str(row.suppression_jours) !== '' && Number(row.suppression_jours) > 0) {
    out.suppression_jours = Number(row.suppression_jours);
  }
  if (row.notifications_actives !== undefined && str(row.notifications_actives) !== '') {
    out.notifications_actives = boolVal(row.notifications_actives);
  }
  if (row.notifications_muette !== undefined && str(row.notifications_muette) !== '') {
    out.notifications_muette = boolVal(row.notifications_muette);
  }
  const premierJour = str(row['1er_jour_semaine'] ?? row.premier_jour_semaine);
  if (premierJour) {
    out['1er_jour_semaine'] = premierJour === 'Dimanche' ? 'Dimanche' : 'Lundi';
  }
  if (str(row.sauvegarde_auto_delai_minutes) !== '' && Number(row.sauvegarde_auto_delai_minutes) > 0) {
    out.sauvegarde_auto_delai_minutes = Number(row.sauvegarde_auto_delai_minutes);
  }
  if (str(row.theme)) out.theme = normalizeAppTheme(row.theme);
  if (row.jours_ouvres_auto !== undefined && str(row.jours_ouvres_auto) !== '') {
    out.jours_ouvres_auto = !(str(row.jours_ouvres_auto) === '0' || str(row.jours_ouvres_auto).toLowerCase() === 'false');
  }
  if (row.jours_non_travailles !== undefined) {
    out.jours_non_travailles = normalizeNonWorkingDays(row.jours_non_travailles, []);
  }
  if (str(row.nb_max_elements_jour) !== '') {
    out.nb_max_elements_jour = normalizeMaxElementsPerDay(row.nb_max_elements_jour);
  }
  if (str(row.max_server_backups) !== '') {
    out.max_server_backups = normalizeMaxServerBackups(row.max_server_backups);
  }
  if (str(row.header_layout)) {
    const parsedHdr = parseHeaderLayoutParam(row.header_layout);
    if (parsedHdr) out.header_layout = parsedHdr;
  }
  if (str(row.header_rows_visibility)) {
    out.header_rows_visibility = upgradeHeaderRowsVisibilityForLayout(
      row.header_rows_visibility,
      row.header_layout
    );
  }
  if (str(row.custom_sort_config)) {
    const parsedSort = parseCustomSortConfigParam(row.custom_sort_config);
    if (parsedSort) out.custom_sort_config = parsedSort;
  }
  if (str(row.element_color_criterion)) {
    out.element_color_criterion = normalizeElementColorCriterion(row.element_color_criterion);
  }
  if (str(row.element_frame_height) !== '') {
    out.element_frame_height = normalizeElementFrameHeight(row.element_frame_height);
  }
  if (str(row.view_font_family)) {
    out.view_font_family = normalizeViewFontFamily(row.view_font_family);
  }
  if (str(row.view_font_size) !== '') {
    out.view_font_size = normalizeViewFontSize(row.view_font_size);
  }
  if (str(row.main_menu_favorites)) {
    const favs = parseMainMenuFavoritesParam(row.main_menu_favorites);
    if (favs) out.main_menu_favorites = favs;
  }
  if (str(row.menu_button_scale) !== '') {
    out.menu_button_scale = normalizeMenuButtonScale(row.menu_button_scale);
  }
  if (str(row.element_badge_button_scale) !== '') {
    out.element_badge_button_scale = normalizeElementBadgeButtonScale(row.element_badge_button_scale);
  }
  if (str(row.checkbox_size) !== '') {
    out.checkbox_size = normalizeCheckboxSize(row.checkbox_size);
  }
  if (str(row.collapse_button_size) !== '') {
    out.collapse_button_size = normalizeCollapseButtonSize(row.collapse_button_size);
  }
  if (str(row.calendar_month_zoom) !== '') {
    out.calendar_month_zoom = normalizeCalendarZoom(row.calendar_month_zoom);
  }
  if (str(row.calendar_week_zoom) !== '') {
    out.calendar_week_zoom = normalizeCalendarZoom(row.calendar_week_zoom);
  }
  if (str(row.default_recurrence_unit) !== '') {
    out.default_recurrence_unit = normalizeRecurrenceUnit(row.default_recurrence_unit);
  }
  if (str(row.default_recurrence_frequency) !== '') {
    out.default_recurrence_frequency = normalizePositiveRecurrenceInt(row.default_recurrence_frequency);
  }
  if (str(row.default_recurrence_interval) !== '') {
    out.default_recurrence_interval = normalizePositiveRecurrenceInt(row.default_recurrence_interval);
  }
  if (str(row.recurrence_projection_horizon_months) !== '') {
    out.recurrence_projection_horizon_months = normalizeRecurrenceHorizonMonths(
      row.recurrence_projection_horizon_months
    );
  }
  if (row.intra_day_order_map !== undefined) {
    out.intra_day_order_map = parseIntraDayOrderMapParam(row.intra_day_order_map) ?? {};
  }
  const rawModsStr = str(row.enabled_modules);
  if (rawModsStr !== '') {
    out.enabled_modules = normalizeEnabledModuleIds(row.enabled_modules);
    const tplStr = str(row.etats_template_id);
    if (out.enabled_modules.includes('etats_personnalises') && tplStr) {
      out.etats_template_id = tplStr as Parametres['etats_template_id'];
    }
  } else if (Array.isArray(row.enabled_modules)) {
    out.enabled_modules = normalizeEnabledModuleIds(row.enabled_modules);
    const tplStr = str(row.etats_template_id);
    if (out.enabled_modules.includes('etats_personnalises') && tplStr) {
      out.etats_template_id = tplStr as Parametres['etats_template_id'];
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeExportRows(
  elements: AgendaElement[],
  options?: { parametres?: Partial<Parametres> | null; refTables?: Partial<AgendaReferenceTables> | null }
): Record<string, unknown>[] {
  const realElements = (elements || []).filter((t) => !t.isVirtualRecurrence);
  const cols = getElementExportColumnsForModules(options);
  return realElements.map((t) => {
    const out: Record<string, unknown> = {};
    for (const col of cols) {
      if (col === 'categoryIds') {
        out[col] = getElementCategoryIds(t).join(';');
        continue;
      }
      if (col === 'medias') {
        const medias = normalizeMediaList(t.medias, t.photo);
        if (medias.length === 0) {
          out[col] = '';
        } else {
          const jsonMedias = JSON.stringify(medias);
          out[col] = jsonMedias.length > 32000 ? '' : jsonMedias;
        }
        continue;
      }
      const val = (t as unknown as Record<string, unknown>)[col];
      if (val === undefined || val === null) {
        out[col] = '';
      } else if (typeof val === 'boolean') {
        out[col] = val ? 1 : 0;
      } else if (Array.isArray(val) || typeof val === 'object') {
        const jsonVal = JSON.stringify(val);
        out[col] = jsonVal.length > 32000 || jsonVal === '{}' || jsonVal === '[]' ? '' : jsonVal;
      } else if (typeof val === 'string' && val.length > 32000) {
        out[col] = val.trimStart().startsWith('data:') ? '' : val.slice(0, 32000);
      } else {
        out[col] = val;
      }
    }
    return out;
  });
}

function sanitizeRefTableRows(items: RefTableItem[]): Record<string, unknown>[] {
  return (items || []).map((it, idx) => ({
    id: it.id || '',
    nom: it.nom || '',
    couleur: it.couleur || '#64748b',
    systemCode: it.systemCode || '',
    ordre: typeof it.ordre === 'number' ? it.ordre : idx + 1,
    customOrder: it.customOrder ? 1 : 0,
  }));
}

function normalizeSheetRows(worksheet: XLSX.WorkSheet): {
  headers: string[];
  rows: Record<string, unknown>[];
} {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: true,
  });
  if (!matrix || matrix.length === 0) {
    return { headers: [], rows: [] };
  }
  const rawHeaderRow = Array.isArray(matrix[0]) ? matrix[0] : [];
  const headers: string[] = [];
  const seen = new Set<string>();
  rawHeaderRow.forEach((cell, idx) => {
    let base = String(cell ?? '').trim();
    if (!base) base = `Colonne_${idx + 1}`;
    let unique = base;
    let counter = 2;
    while (seen.has(unique)) {
      unique = `${base}_${counter++}`;
    }
    seen.add(unique);
    headers.push(unique);
  });

  const rows: Record<string, unknown>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const rawRow = Array.isArray(matrix[r]) ? matrix[r] : [];
    const hasContent = rawRow.some((v) => String(v ?? '').trim().length > 0);
    if (!hasContent) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = rawRow[idx] !== undefined ? rawRow[idx] : '';
    });
    rows.push(obj);
  }
  return { headers, rows };
}

export const ExcelSync = {
  ELEMENT_MAPPABLE_FIELDS,

  buildWorkbookBytes(
    elements: AgendaElement[],
    refTables?: Partial<AgendaReferenceTables>,
    parametres?: Partial<Parametres>
  ): Uint8Array {
    const ensured = ensureReferenceTablesForElements(
      refTables,
      elements,
      parametres ? { parametres } : undefined
    );
    const exportElementCols = getElementExportColumnsForModules({
      parametres,
      refTables: ensured.refTables,
    });
    const rows = sanitizeExportRows(ensured.elements, {
      parametres,
      refTables: ensured.refTables,
    });
    const worksheet = XLSX.utils.json_to_sheet(rows, {
      header: exportElementCols,
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Elements');

    const refSheetDefs: Array<{ sheetName: string; kind: ExtendedRefTableKind }> = [
      { sheetName: 'Priorites', kind: 'priorites' },
      { sheetName: 'Statuts', kind: 'statuts' },
      { sheetName: 'Categories', kind: 'categories' },
      ...(Array.isArray(ensured.refTables.etats)
        ? [{ sheetName: 'Etats', kind: 'etats' as const }]
        : []),
    ];
    for (const def of refSheetDefs) {
      const refWs = XLSX.utils.json_to_sheet(sanitizeRefTableRows(ensured.refTables[def.kind] || []), {
        header: TABLE_DEFAULT_COLUMNS[def.kind],
      });
      XLSX.utils.book_append_sheet(workbook, refWs, def.sheetName);
    }
    if (parametres) {
      const hasEtats = Array.isArray(ensured.refTables.etats);
      const paramRows = serializeParametresSheetRows(parametres, { etatsActive: hasEtats });
      const resolvedParamHeader =
        paramRows[0]?.enabled_modules !== undefined
          ? getParametresExportColumnsForModules({
              ...parametres,
              enabled_modules: normalizeEnabledModuleIds(paramRows[0].enabled_modules),
            })
          : TABLE_DEFAULT_COLUMNS.parametres;
      const paramWs = XLSX.utils.json_to_sheet(paramRows, {
        header: resolvedParamHeader,
      });
      XLSX.utils.book_append_sheet(workbook, paramWs, 'Parametres');
    }
    const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    return new Uint8Array(out);
  },

  exportElementsToXlsx(
    elements: AgendaElement[],
    filename?: string,
    agendaName?: string,
    refTables?: Partial<AgendaReferenceTables>,
    parametres?: Partial<Parametres>
  ): string {
    appActivityTracker.pulseOperation('write', 'Exportation Excel (.xlsx)…');
    const bytes = this.buildWorkbookBytes(elements, refTables, parametres);
    const workbook = XLSX.read(bytes, { type: 'array' });

    const safeAgenda = (agendaName || 'Travail')
      .trim()
      .replace(/\s+/g, '_')
      .replace(/[^a-zA-Z0-9_\-À-ÖØ-öø-ÿ]/g, '_');
    const dateStr = new Date().toISOString().slice(0, 10);
    let finalName = (filename || `mes_agendas_autonomes_${safeAgenda}_${dateStr}.xlsx`).trim();
    if (!finalName.toLowerCase().endsWith('.xlsx')) {
      finalName += '.xlsx';
    }
    XLSX.writeFile(workbook, finalName);
    return finalName;
  },

  loadSavedMapping(): Record<string, string> {
    try {
      const raw = localStorage.getItem(EXCEL_MAPPING_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return normalizeElementColumnMapping(parsed).mapping;
    } catch {
      return {};
    }
  },

  saveMapping(mapping: Record<string, string>): void {
    try {
      const clean: Record<string, string> = {};
      const normalized = normalizeElementColumnMapping(mapping).mapping;
      Object.entries(normalized).forEach(([k, v]) => {
        if (v) clean[k] = v;
      });
      localStorage.setItem(EXCEL_MAPPING_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota failure
    }
  },

  downloadMappingConfig(mapping: Record<string, string>, filename = 'mapping_excel_elements.json'): string {
    appActivityTracker.pulseOperation('write', 'Exportation du mappage JSON…');
    const clean: Record<string, string> = {};
    const normalized = normalizeElementColumnMapping(mapping).mapping;
    Object.entries(normalized).forEach(([k, v]) => {
      if (v) clean[k] = v;
    });
    const payload = {
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      mapping: clean,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.json') ? filename : `${filename}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return a.download;
  },

  parseMappingConfigJson(jsonText: string): Record<string, string> {
    const parsed = normalizeElementSchema(JSON.parse(jsonText));
    const source = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.mapping
      ? (parsed.mapping as Record<string, unknown>)
      : (parsed as Record<string, unknown>);
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      throw new Error('Format JSON de configuration de mappage invalide.');
    }
    const normalized = normalizeElementColumnMapping(source).mapping;
    const clean: Record<string, string> = {};
    const allowedFields = new Set<string>(
      getElementMappableFieldsForModules({ enabledModules: ['etats_personnalises'] }).map((f) => String(f.field))
    );
    Object.entries(normalized).forEach(([col, target]) => {
      if (typeof target === 'string' && (!target || allowedFields.has(target))) {
        clean[col] = target;
      }
    });
    return clean;
  },

  async inspectExcelFile(
    file: File,
    options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
  ): Promise<InspectedExcelResult> {
    return appActivityTracker.trackPromise('read', 'Lecture du fichier Excel (.xlsx)…', async () => {
      const fileName = file?.name || 'classeur.xlsx';
      if (!file || typeof file.size === 'number' && file.size === 0) {
        throw new Error(`Le fichier Excel « ${fileName} » est vide (0 octet).`);
      }
      if (typeof file.size === 'number' && file.size > 32 * 1024 * 1024) {
        throw new Error(`Le fichier Excel « ${fileName} » dépasse la taille maximale autorisée (32 Mo).`);
      }
      const bytes = await readSafCompatibleBytes(file);
      if (!bytes || bytes.byteLength === 0) {
        throw new Error(`Le fichier Excel « ${fileName} » est vide (0 octet).`);
      }
      if (bytes.byteLength > 32 * 1024 * 1024) {
        throw new Error(`Le fichier Excel « ${fileName} » dépasse la taille maximale autorisée (32 Mo).`);
      }
      const workbook = readExcelWorkbookSafely(bytes, fileName);
      const importedRefTables: Partial<AgendaReferenceTables> = {};
      let importedParametres: Partial<Parametres> | undefined;

      const sheets: InspectedExcelSheet[] = workbook.SheetNames.map((name) => {
        const sheet = workbook.Sheets[name];
        const { headers, rows } = normalizeSheetRows(sheet);
        const refKind = detectRefTableSheetKind(name);
        if (refKind && rows.length > 0) {
          importedRefTables[refKind] = normalizeRefTableItems(rows, refKind, false);
        } else if (isParametresSheetName(name) && rows.length > 0) {
          importedParametres = parseParametresSheetRow(rows[0]);
        }
        return {
          name,
          headers,
          rows,
          rowCount: rows.length,
        };
      });

      const isAuxiliarySheet = (sName: string): boolean =>
        Boolean(detectRefTableSheetKind(sName)) || isParametresSheetName(sName);
      const nonRefSheetWithRows = sheets.find((s) => !isAuxiliarySheet(s.name) && s.rowCount > 0);
      const nonRefSheetAny = sheets.find((s) => !isAuxiliarySheet(s.name));
      const defaultSheet =
        nonRefSheetWithRows?.name ||
        nonRefSheetAny?.name ||
        sheets.find((s) => s.rowCount > 0)?.name ||
        sheets[0]?.name ||
        '';
      const active = sheets.find((s) => s.name === defaultSheet);
      const saved = this.loadSavedMapping();
      const moduleCtx =
        options?.parametres || options?.enabledModules
          ? { parametres: options.parametres, enabledModules: options.enabledModules }
          : importedParametres
            ? { parametres: importedParametres }
            : Array.isArray(importedRefTables.etats)
              ? { enabledModules: ['etats_personnalises'] }
              : undefined;
      const detectedMapping = active ? autoDetectExcelMapping(active.headers, saved, moduleCtx) : {};
      return {
        fileName: file.name,
        sheets,
        defaultSheet,
        detectedMapping,
        ...(Object.keys(importedRefTables).length > 0 ? { importedRefTables } : {}),
        ...(importedParametres ? { importedParametres } : {}),
      };
    });
  },

  applyMappingAndIntegrate(
    existingElements: AgendaElement[],
    rows: Record<string, unknown>[],
    mapping: Record<string, string>,
    mode: 'merge' | 'replace',
    existingRefTables?: Partial<AgendaReferenceTables>,
    importedRefTables?: Partial<AgendaReferenceTables>,
    options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
  ): { elements: AgendaElement[]; importedCount: number; refTables: AgendaReferenceTables } {
    appActivityTracker.pulseOperation('write', 'Intégration des données Excel…');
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
    const validCount = mapped.filter((m) => m.titre_element && String(m.titre_element).trim().length > 0).length;
    const integrated = integrateElementsLogic(existingElements, mapped, mode);

    const mergedRefs: Partial<AgendaReferenceTables> = {
      priorites:
        mode === 'replace' && importedRefTables?.priorites?.length
          ? importedRefTables.priorites
          : [...(existingRefTables?.priorites || []), ...(importedRefTables?.priorites || [])],
      statuts:
        mode === 'replace' && importedRefTables?.statuts?.length
          ? importedRefTables.statuts
          : [...(existingRefTables?.statuts || []), ...(importedRefTables?.statuts || [])],
      categories:
        mode === 'replace' && importedRefTables?.categories?.length
          ? importedRefTables.categories
          : [...(existingRefTables?.categories || []), ...(importedRefTables?.categories || [])],
      ...(etatsEnabled
        ? {
            etats:
              mode === 'replace' && importedRefTables?.etats !== undefined
                ? importedRefTables.etats
                : [...(existingRefTables?.etats || []), ...(importedRefTables?.etats || [])],
          }
        : {}),
    };
    const dedupRefList = (list: RefTableItem[] | undefined): RefTableItem[] | undefined => {
      if (!list || list.length === 0) return undefined;
      const byKey = new Map<string, RefTableItem>();
      for (const item of list) {
        if (!item || !item.id) continue;
        byKey.set(item.id, item);
      }
      return Array.from(byKey.values());
    };
    const ensured = ensureReferenceTablesForElements(
      {
        priorites: dedupRefList(mergedRefs.priorites),
        statuts: dedupRefList(mergedRefs.statuts),
        categories: dedupRefList(mergedRefs.categories),
        ...(etatsEnabled && mergedRefs.etats !== undefined
          ? { etats: dedupRefList(mergedRefs.etats) ?? [] }
          : {}),
      },
      integrated,
      hasModuleCtx ? { parametres: effectiveParametres } : undefined
    );
    return { elements: ensured.elements, importedCount: validCount, refTables: ensured.refTables };
  },

  // --------------------------------------------------------------------------
  // Module avancé Tableurs (Section 9) : `.xlsx`, `.xls`, `.csv`, Profils & Export lisible
  // --------------------------------------------------------------------------

  loadMappingProfiles(): SpreadsheetMappingProfile[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(LS_SPREADSHEET_PROFILES_KEY);
      if (!raw) return [];
      return normalizeMappingProfilesList(JSON.parse(raw));
    } catch {
      return [];
    }
  },

  saveMappingProfiles(profiles: readonly SpreadsheetMappingProfile[]): SpreadsheetMappingProfile[] {
    const clean = normalizeMappingProfilesList(profiles);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LS_SPREADSHEET_PROFILES_KEY, JSON.stringify(clean));
      }
    } catch {
      // Ignore quota exceeded
    }
    return clean;
  },

  upsertSavedProfile(
    draft: Omit<SpreadsheetMappingProfile, 'id' | 'updatedAtIso'> & { id?: string }
  ): { profiles: SpreadsheetMappingProfile[]; saved: SpreadsheetMappingProfile } {
    const current = this.loadMappingProfiles();
    const res = upsertMappingProfile(current, draft);
    this.saveMappingProfiles(res.profiles);
    return res;
  },

  renameSavedProfile(profileId: string, newName: string): SpreadsheetMappingProfile[] {
    const updated = renameMappingProfile(this.loadMappingProfiles(), profileId, newName);
    return this.saveMappingProfiles(updated);
  },

  deleteSavedProfile(profileId: string): SpreadsheetMappingProfile[] {
    const updated = deleteMappingProfile(this.loadMappingProfiles(), profileId);
    return this.saveMappingProfiles(updated);
  },

  /**
   * Inspecte aussi bien un fichier `.csv` (UTF-8 ou Windows-1252, `,`/`;`/`\t`) qu'un classeur Excel (`.xlsx` / `.xls`),
   * avec prise en charge de la case « La 1ère ligne contient des en-têtes » (`hasHeaders`).
   */
  async inspectSpreadsheetFile(
    file: File,
    options?: {
      hasHeaders?: boolean;
      parametres?: Partial<Parametres> | null;
      enabledModules?: readonly string[] | null;
    }
  ): Promise<InspectedExcelResult> {
    const hasHeaders = options?.hasHeaders !== false;
    const fileName = file?.name || 'donnees.xlsx';
    const isCsv = /\.csv$/i.test(fileName) || (file?.type || '').toLowerCase().includes('csv');

    if (isCsv) {
      return appActivityTracker.trackPromise('read', 'Lecture et analyse du fichier CSV…', async () => {
        const bytes = await readSafCompatibleBytes(file);
        if (!bytes || bytes.byteLength === 0) {
          throw new Error(`Le fichier CSV « ${fileName} » est vide (0 octet).`);
        }
        const decoded = decodeSpreadsheetCsvBytes(bytes);
        const parsedMatrix = parseRawCsvMatrix(decoded.text, decoded.delimiter);
        const { columns, rows } = buildColumnsAndRowObjectsFromMatrix(parsedMatrix.rows, hasHeaders);
        const sheetName = 'Données CSV';
        const moduleCtx =
          options?.parametres !== undefined || options?.enabledModules !== undefined
            ? { parametres: options.parametres, enabledModules: options.enabledModules }
            : undefined;
        const advancedMapping = autoDetectAdvancedColumnMapping(columns, moduleCtx);
        const detectedMapping = autoDetectExcelMapping(columns, this.loadSavedMapping(), moduleCtx);
        return {
          fileName,
          sheets: [
            {
              name: sheetName,
              headers: columns,
              rows,
              rowCount: rows.length,
              rawMatrix: parsedMatrix.rows,
            },
          ],
          defaultSheet: sheetName,
          detectedMapping,
          advancedMapping,
          isCsv: true,
          csvEncoding: decoded.encoding,
          csvDelimiter: parsedMatrix.delimiter,
        };
      });
    }

    return appActivityTracker.trackPromise('read', 'Lecture du classeur Excel…', async () => {
      const bytes = await readSafCompatibleBytes(file);
      if (!bytes || bytes.byteLength === 0) {
        throw new Error(`Le fichier Excel « ${fileName} » est vide (0 octet).`);
      }
      if (bytes.byteLength > 32 * 1024 * 1024) {
        throw new Error(`Le fichier Excel « ${fileName} » dépasse la taille maximale autorisée (32 Mo).`);
      }
      const workbook = readExcelWorkbookSafely(bytes, fileName);

      const importedRefTables: Partial<AgendaReferenceTables> = {};
      let importedParametres: Partial<Parametres> | undefined;

      const sheets: InspectedExcelSheet[] = workbook.SheetNames.map((name) => {
        const ws = workbook.Sheets[name];
        const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          defval: '',
          blankrows: false,
          raw: true,
        });
        const built = buildColumnsAndRowObjectsFromMatrix(rawMatrix, hasHeaders);
        const refKind = detectRefTableSheetKind(name);
        if (refKind && built.rows.length > 0 && hasHeaders) {
          importedRefTables[refKind] = normalizeRefTableItems(built.rows, refKind, false);
        } else if (isParametresSheetName(name) && built.rows.length > 0 && hasHeaders) {
          importedParametres = parseParametresSheetRow(built.rows[0]);
        }
        return {
          name,
          headers: built.columns,
          rows: built.rows,
          rowCount: built.rows.length,
          rawMatrix,
        };
      });

      const isAuxiliarySheet = (sName: string): boolean =>
        Boolean(detectRefTableSheetKind(sName)) || isParametresSheetName(sName);
      const defaultSheet =
        sheets.find((s) => !isAuxiliarySheet(s.name) && s.rowCount > 0)?.name ||
        sheets.find((s) => !isAuxiliarySheet(s.name))?.name ||
        sheets.find((s) => s.rowCount > 0)?.name ||
        sheets[0]?.name ||
        '';
      const active = sheets.find((s) => s.name === defaultSheet);
      const moduleCtx =
        options?.parametres !== undefined || options?.enabledModules !== undefined
          ? { parametres: options.parametres, enabledModules: options.enabledModules }
          : importedParametres
            ? { parametres: importedParametres }
            : Array.isArray(importedRefTables.etats)
              ? { enabledModules: ['etats_personnalises'] }
              : undefined;
      const advancedMapping = active ? autoDetectAdvancedColumnMapping(active.headers, moduleCtx) : {};
      const detectedMapping = active ? autoDetectExcelMapping(active.headers, this.loadSavedMapping(), moduleCtx) : {};
      return {
        fileName,
        sheets,
        defaultSheet,
        detectedMapping,
        advancedMapping,
        isCsv: false,
        ...(Object.keys(importedRefTables).length > 0 ? { importedRefTables } : {}),
        ...(importedParametres ? { importedParametres } : {}),
      };
    });
  },

  /**
   * Exporte un fichier tableur propre et lisible (`.csv` avec UTF-8 BOM, `.xlsx` ou `.xls`)
   * en convertissant tous les identifiants internes en libellés explicites et les périodicités en français clair,
   * avec prise en charge de l'écriture directe dans un répertoire virtuel/local SAF lié.
   */
  async exportReadableSpreadsheetFile(options: {
    agendaName: string;
    format: 'csv' | 'xlsx' | 'xls';
    elements: readonly AgendaElement[];
    refTables: AgendaReferenceTables;
    personnes: readonly Personne[];
    selectedFields?: readonly SpreadsheetTargetFieldKey[];
    parametres?: Partial<Parametres> | null;
    enabledModules?: readonly string[] | null;
    csvDelimiter?: ',' | ';' | '\t';
    triggerBrowserDownload?: boolean;
    targetDirectoryHandle?: FileSystemDirectoryHandle | null;
    externalWriter?: ((filename: string, content: string | Uint8Array) => Promise<void>) | null;
    customFilename?: string;
    now?: Date;
  }): Promise<{
    filename: string;
    bytes: Uint8Array;
    wroteToDirectory: boolean;
    downloaded: boolean;
    directoryWriteError?: string;
  }> {
    return appActivityTracker.trackPromise('write', 'Génération de l’export tableur lisible…', async () => {
      const ext = options.format === 'xls' ? 'xls' : options.format === 'xlsx' ? 'xlsx' : 'csv';
      const defaultName = buildTimestampedReadableExportFilename({
        agendaName: options.agendaName || 'agenda',
        format: ext,
        now: options.now,
      });
      const rawName = (options.customFilename || '').trim() || defaultName;
      const filename = rawName.toLowerCase().endsWith(`.${ext}`) ? rawName : `${rawName}.${ext}`;

      let downloaded = false;
      let wroteToDirectory = false;
      let directoryWriteError: string | undefined;

      if (ext === 'csv') {
        const rawCsv = serializeReadableSpreadsheetToCsvWithBom(
          {
            elements: options.elements,
            refTables: options.refTables,
            personnes: options.personnes,
            selectedFields: options.selectedFields,
            parametres: options.parametres,
            enabledModules: options.enabledModules,
          },
          options.csvDelimiter || ';'
        );
        const csvContent = rawCsv.startsWith(UTF8_BOM) ? rawCsv : `${UTF8_BOM}${rawCsv}`;

        if (options.triggerBrowserDownload !== false && typeof document !== 'undefined') {
          const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          downloaded = true;
        } else if (options.triggerBrowserDownload !== false) {
          downloaded = true;
        }

        if (options.externalWriter || options.targetDirectoryHandle) {
          try {
            if (options.externalWriter) {
              await options.externalWriter(filename, csvContent);
            } else if (options.targetDirectoryHandle) {
              await writeSafCompatibleCsvFile(options.targetDirectoryHandle, filename, csvContent);
            }
            wroteToDirectory = true;
          } catch (err) {
            if (options.triggerBrowserDownload === false) {
              throw err;
            }
            directoryWriteError = err instanceof Error ? err.message : String(err);
          }
        }

        const csvBytes = new TextEncoder().encode(csvContent);
        return {
          filename,
          bytes: csvBytes,
          wroteToDirectory,
          downloaded,
          ...(directoryWriteError ? { directoryWriteError } : {}),
        };
      }

      // Format Excel (.xlsx / .xls) avec libellés en clair
      const table = buildReadableSpreadsheetExportTable({
        elements: options.elements,
        refTables: options.refTables,
        personnes: options.personnes,
        selectedFields: options.selectedFields,
        parametres: options.parametres,
        enabledModules: options.enabledModules,
      });
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(table.rows, { header: table.headers });
      ws['!cols'] = table.headers.map((h) => ({ wch: Math.max(16, Math.min(42, h.length + 10)) }));
      XLSX.utils.book_append_sheet(wb, ws, 'Éléments');

      const bookType: XLSX.BookType = ext === 'xls' ? 'biff8' : 'xlsx';
      const outArray = XLSX.write(wb, { bookType, type: 'array' }) as ArrayBuffer;
      const outBytes = new Uint8Array(outArray);

      if (options.triggerBrowserDownload !== false && typeof document !== 'undefined') {
        const mime =
          ext === 'xls'
            ? 'application/vnd.ms-excel'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        const blob = new Blob([outBytes.buffer as ArrayBuffer], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        downloaded = true;
      } else if (options.triggerBrowserDownload !== false) {
        downloaded = true;
      }

      if (options.externalWriter || options.targetDirectoryHandle) {
        try {
          if (options.externalWriter) {
            await options.externalWriter(filename, outBytes);
          } else if (options.targetDirectoryHandle) {
            await writeSafCompatibleDirectoryFile(options.targetDirectoryHandle, filename, outBytes);
          }
          wroteToDirectory = true;
        } catch (err) {
          if (options.triggerBrowserDownload === false) {
            throw err;
          }
          directoryWriteError = err instanceof Error ? err.message : String(err);
        }
      }

      return {
        filename,
        bytes: outBytes,
        wroteToDirectory,
        downloaded,
        ...(directoryWriteError ? { directoryWriteError } : {}),
      };
    });
  },
};

if (typeof window !== 'undefined') {
  (window as unknown as { ExcelSync: typeof ExcelSync }).ExcelSync = ExcelSync;
}
export default ExcelSync;

