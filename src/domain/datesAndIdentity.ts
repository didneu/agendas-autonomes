/**
 * @file datesAndIdentity.ts
 * @description Source unique d’identité et de version (APP_VERSION), types fondamentaux partagés, formats de dates ISO/FR, calculs calendaires et jours ouvrés.
 */

export type WeekdayName = 'Lundi' | 'Mardi' | 'Mercredi' | 'Jeudi' | 'Vendredi' | 'Samedi' | 'Dimanche';

export const WEEKDAY_NAMES: readonly WeekdayName[] = [
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
  'Dimanche',
];

export const DEFAULT_NON_WORKING_DAYS: WeekdayName[] = ['Samedi', 'Dimanche'];

export const DEFAULT_MAX_ELEMENTS_PER_DAY = 5;

export type RecurrenceUnit = 'aucune' | 'jour' | 'semaine' | 'mois' | 'annee';

export const ALL_RECURRENCE_UNITS: readonly RecurrenceUnit[] = [
  'aucune',
  'jour',
  'semaine',
  'mois',
  'annee',
] as const;

export type IsoWeekdayNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type WeekOfMonthNumber = 1 | 2 | 3 | 4 | 5;
export type MonthNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type RecurrenceWeekDaysMap = Record<string, IsoWeekdayNumber[]>;

export const DEFAULT_RECURRENCE_UNIT: RecurrenceUnit = 'aucune';
export const DEFAULT_RECURRENCE_FREQUENCY = 1;
export const DEFAULT_RECURRENCE_INTERVAL = 1;
export const DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS = 12;
export const MIN_RECURRENCE_PROJECTION_HORIZON_MONTHS = 1;
export const MAX_RECURRENCE_PROJECTION_HORIZON_MONTHS = 60;

export const FR_ISO_WEEKDAY_LABELS: Readonly<Record<IsoWeekdayNumber, WeekdayName>> = {
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
  7: 'Dimanche',
};

export const FR_ISO_WEEKDAY_SHORT: Readonly<Record<IsoWeekdayNumber, string>> = {
  1: 'Lun',
  2: 'Mar',
  3: 'Mer',
  4: 'Jeu',
  5: 'Ven',
  6: 'Sam',
  7: 'Dim',
};

export const FR_WEEK_OF_MONTH_LABELS: Readonly<Record<WeekOfMonthNumber, string>> = {
  1: '1re',
  2: '2e',
  3: '3e',
  4: '4e',
  5: '5e / dernière',
};

export const FR_MONTH_NAMES_CAPITALIZED: Readonly<Record<MonthNumber, string>> = {
  1: 'Janvier',
  2: 'Février',
  3: 'Mars',
  4: 'Avril',
  5: 'Mai',
  6: 'Juin',
  7: 'Juillet',
  8: 'Août',
  9: 'Septembre',
  10: 'Octobre',
  11: 'Novembre',
  12: 'Décembre',
};

export interface BusinessDaysConfig {
  enabled?: boolean;
  nonWorkingDays?: Array<WeekdayName | number>;
}

export type AppTheme = 'sombre' | 'clair' | 'leger';

export const DEFAULT_APP_THEME: AppTheme = 'sombre';

export function normalizeAppTheme(raw: unknown): AppTheme {
  const val = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (
    val === 'leger' ||
    val === 'léger' ||
    val === 'soft' ||
    val === 'soft_light' ||
    val === 'soft-light'
  ) {
    return 'leger';
  }
  if (
    val === 'clair' ||
    val === 'classique' ||
    val === 'emeraude' ||
    val === 'monochrome' ||
    val === 'minimaliste' ||
    val === 'light'
  ) {
    return 'clair';
  }
  return 'sombre';
}

export interface MediaAttachment {
  id: string;
  kind: 'image' | 'video';
  dataUrl: string;
  mimeType?: string;
  name?: string;
  sha256?: string;
  mediaFile?: string;
}

export const DEFAULT_MAX_SERVER_BACKUPS = 10;

export function normalizeMaxServerBackups(raw: unknown, fallback = DEFAULT_MAX_SERVER_BACKUPS): number {
  const num = Math.trunc(Number(raw));
  if (!Number.isFinite(num) || num < 1) {
    return Math.max(1, Math.min(500, Math.trunc(fallback) || DEFAULT_MAX_SERVER_BACKUPS));
  }
  return Math.max(1, Math.min(500, num));
}

export type ElementFrameHeightLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type ViewFontFamilyKey =
  | 'system'
  | 'arial'
  | 'segoe'
  | 'roboto'
  | 'verdana'
  | 'tahoma'
  | 'trebuchet'
  | 'georgia'
  | 'times'
  | 'courier'
  | `sysfont:${string}`
  | (string & {});

export interface Parametres {
  liste_nom: string;
  liste_fichier?: string;
  dernier_mois?: number;
  interface_mode: 'succinct' | 'étendu';
  langue: 'fr' | 'en' | 'nl' | 'de' | 'es' | 'it' | (string & {});
  fuseau_horaire?: string;
  suppression_jours: number;
  notifications_actives: boolean;
  notifications_muette: boolean;
  '1er_jour_semaine': 'Lundi' | 'Dimanche';
  sauvegarde_auto_delai_minutes: number;
  theme: AppTheme | string;
  jours_ouvres_auto?: boolean;
  jours_non_travailles?: WeekdayName[];
  nb_max_elements_jour?: number;
  max_server_backups?: number;
  header_layout?: HeaderLayoutMap;
  header_rows_visibility?: HeaderRowsVisibilityMap;
  custom_sort_config?: CustomSortConfig;
  element_color_criterion?: ElementColorCriterion;
  element_frame_height?: ElementFrameHeightLevel;
  view_font_family?: ViewFontFamilyKey;
  view_font_size?: number;
  menu_button_scale?: number;
  element_badge_button_scale?: number;
  checkbox_size?: number;
  collapse_button_size?: number;
  calendar_month_zoom?: number;
  calendar_week_zoom?: number;
  intra_day_order_map?: Record<string, number>;
  main_menu_favorites?: string[];
  default_recurrence_unit?: RecurrenceUnit;
  default_recurrence_frequency?: number;
  default_recurrence_interval?: number;
  recurrence_projection_horizon_months?: number;
  enabled_modules?: string[];
  etats_template_id?: string;
}

export const APP_NAME = 'Mes Agendas Autonomes';
export const APP_VERSION = '1.8.0.8';
export const APP_FULL_TITLE = `${APP_NAME} v${APP_VERSION}`;

export const DEFAULT_INITIAL_AGENDA_NAME = 'Nouvel Agenda';
export const DEFAULT_INITIAL_AGENDA_ID = 'nouvel_agenda';
export const LS_FSA_PATH_HINT_KEY = 'mes_agendas_fsa_full_path_hint';

export function readFsaFullPathHint(): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    return String(localStorage.getItem(LS_FSA_PATH_HINT_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function writeFsaFullPathHint(rawPath: string): string {
  const cleaned = String(rawPath ?? '').trim();
  try {
    if (typeof localStorage !== 'undefined') {
      if (cleaned) {
        localStorage.setItem(LS_FSA_PATH_HINT_KEY, cleaned);
      } else {
        localStorage.removeItem(LS_FSA_PATH_HINT_KEY);
      }
    }
  } catch {
    // Ignore storage unavailability
  }
  return cleaned;
}

export type ElementPriority = 'Normale' | 'Important' | 'Urgent' | 'Super Critique' | (string & {});
export type ElementStatus = 'Nouveau' | 'En attente' | 'Bloqué' | 'Reporté' | 'Activé' | 'Terminé' | 'Supprimé' | (string & {});

export type RefTableKind = 'priorites' | 'statuts' | 'categories';
export type ElementColorCriterion = 'priorites' | 'statuts' | 'categories';

export const ALL_ELEMENT_COLOR_CRITERIA: readonly ElementColorCriterion[] = [
  'priorites',
  'statuts',
  'categories',
] as const;

export const DEFAULT_ELEMENT_COLOR_CRITERION: ElementColorCriterion = 'priorites';

export interface RefTableItem {
  id: string;
  nom: string;
  couleur: string;
  systemCode?: string;
  ordre?: number;
  customOrder?: boolean;
}

export interface AgendaReferenceTables {
  priorites: RefTableItem[];
  statuts: RefTableItem[];
  categories: RefTableItem[];
  etats?: RefTableItem[];
}

export interface RecurrenceExceptionEntry {
  origin_date: string;
  occurrence_index?: number;
  moved_element_id?: number | null;
  target_date?: string;
}

export interface AgendaElement {
  id_element: number;
  titre_element: string;
  date_prevue: string; // YYYY-MM-DD
  priorite: ElementPriority;
  prioriteId?: string;
  statut: ElementStatus;
  statutId?: string;
  etat?: string;
  etatId?: string | null;
  categorieId?: string | null;
  categoryIds?: string[];
  parentId?: number | null;
  selection: boolean;
  duree_prevue: number;
  duree_reelle: number;
  desc?: string;
  notes?: string;
  id_demandeur?: number | null;
  id_responsable: number;
  id_executant?: number | null;
  id_fournisseur?: number | null;
  id_sous_traitant?: number | null;
  id_element_parent?: number | null;
  recurrence_source_parent_id?: number | null;
  date_exception_source?: string;
  recurrence_origin_date?: string;
  exception_occurrence_index?: number;
  recurrence_exceptions?: RecurrenceExceptionEntry[];
  recursif: boolean;
  recurrence_unit?: RecurrenceUnit;
  recurrence_frequency?: number;
  recurrence_interval?: number;
  recurrence_days_of_week?: IsoWeekdayNumber[];
  recurrence_weeks_of_month?: WeekOfMonthNumber[];
  recurrence_week_days_map?: RecurrenceWeekDaysMap;
  recurrence_months?: MonthNumber[];
  ordre?: number;
  photo?: string;
  medias?: MediaAttachment[];
  isVirtualRecurrence?: boolean;
  occurrence_index?: number;
  occurrence_total?: number;
  parent_element_id?: number;
  isTrash?: boolean;
  updatedAt?: string;
  uid?: string;
}

export interface Personne {
  id_personne: number;
  type_acteur: 1 | 2; // 1 = Morale/Entité, 2 = Physique
  nom?: string;
  prenom: string;
  entreprise?: string;
  fonction?: string;
  role: 'Contact' | 'Demandeur' | 'Responsable' | 'Exécutant' | 'Fournisseur' | 'Sous-traitant' | string;
  departement?: string;
  email?: string;
  tel_gsm?: string;
  photo?: string;
  medias?: MediaAttachment[];
  updatedAt?: string;
  uid?: string;
}

let itemUidMonotonicSeq = 0;

export function normalizeItemUid(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/[\x00-\x1f\x7f]+/g, '');
  if (cleaned.length < 4 || cleaned.length > 120) return undefined;
  return cleaned;
}

export function generatePermanentItemUid(prefix: 'el' | 'pe' = 'el'): string {
  const safePrefix = prefix === 'pe' ? 'pe' : 'el';
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return `${safePrefix}_${globalThis.crypto.randomUUID().replace(/-/g, '')}`;
    }
  } catch {
    // Fallback below
  }
  itemUidMonotonicSeq = (itemUidMonotonicSeq + 1) & 0xfffffff;
  const tsPart = Date.now().toString(36);
  const seqPart = itemUidMonotonicSeq.toString(36);
  const randPart =
    Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return `${safePrefix}_${tsPart}_${seqPart}_${randPart}`;
}

const WEEKDAY_NAME_TO_INDEX: Record<WeekdayName, number> = {
  Dimanche: 0,
  Lundi: 1,
  Mardi: 2,
  Mercredi: 3,
  Jeudi: 4,
  Vendredi: 5,
  Samedi: 6,
};

const INDEX_TO_WEEKDAY_NAME: Record<number, WeekdayName> = {
  0: 'Dimanche',
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
};

function parseWeekdayToken(token: unknown): WeekdayName | null {
  if (typeof token === 'number' && Number.isInteger(token) && token >= 0 && token <= 6) {
    return INDEX_TO_WEEKDAY_NAME[token];
  }
  const str = String(token ?? '').trim();
  if (!str) return null;
  if (/^[0-6]$/.test(str)) {
    return INDEX_TO_WEEKDAY_NAME[Number(str)];
  }
  const lower = str.toLowerCase();
  const matched = WEEKDAY_NAMES.find((d) => d.toLowerCase() === lower);
  return matched || null;
}

/**
 * Normalise une sélection de jours non travaillés (tableau, chaîne CSV ou indices 0..6)
 * en une liste ordonnée et dédupliquée de WeekdayName.
 */
export function normalizeNonWorkingDays(
  raw: unknown,
  fallback: WeekdayName[] = [...DEFAULT_NON_WORKING_DAYS]
): WeekdayName[] {
  if (raw === undefined || raw === null) {
    return [...fallback];
  }
  let items: unknown[] = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = trimmed.split(/[,;|/]+/);
      }
    } else {
      items = trimmed.split(/[,;|/]+/);
    }
  } else {
    return [...fallback];
  }
  const selected = new Set<WeekdayName>();
  for (const item of items) {
    const day = parseWeekdayToken(item);
    if (day) selected.add(day);
  }
  return WEEKDAY_NAMES.filter((d) => selected.has(d));
}

export function normalizeMaxElementsPerDay(
  raw: unknown,
  fallback: number = DEFAULT_MAX_ELEMENTS_PER_DAY
): number {
  const safeFallback =
    typeof fallback === 'number' && Number.isFinite(fallback)
      ? Math.max(1, Math.min(999, Math.trunc(fallback)))
      : DEFAULT_MAX_ELEMENTS_PER_DAY;
  if (raw === undefined || raw === null || raw === '') {
    return safeFallback;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) {
    return safeFallback;
  }
  return Math.max(1, Math.min(999, Math.trunc(n)));
}

export function isMonthlyDayOverloaded(
  elementCount: number,
  maxElementsPerDay: unknown
): boolean {
  const limit = normalizeMaxElementsPerDay(maxElementsPerDay, DEFAULT_MAX_ELEMENTS_PER_DAY);
  return elementCount > limit;
}

export function getNonWorkingDayIndices(config?: BusinessDaysConfig): Set<number> {
  if (config?.enabled === false) {
    return new Set<number>();
  }
  const days = normalizeNonWorkingDays(
    config?.nonWorkingDays === undefined ? DEFAULT_NON_WORKING_DAYS : config.nonWorkingDays,
    [...DEFAULT_NON_WORKING_DAYS]
  );
  return new Set(days.map((d) => WEEKDAY_NAME_TO_INDEX[d]));
}

/**
 * Décale une date au premier jour travaillé suivant si la fonctionnalité
 * « Jours ouvrés automatiques » est active et que la date tombe sur un jour non travaillé.
 */
export function adjustToNextBusinessDay(dateObj: Date, config?: BusinessDaysConfig): Date {
  const adjusted = new Date(dateObj.getTime());
  if (config?.enabled === false) {
    return adjusted;
  }
  const nonWorkingSet = getNonWorkingDayIndices(config);
  if (nonWorkingSet.size === 0 || nonWorkingSet.size >= 7) {
    return adjusted;
  }
  for (let step = 0; step < 7 && nonWorkingSet.has(adjusted.getDay()); step++) {
    adjusted.setDate(adjusted.getDate() + 1);
  }
  return adjusted;
}

/**
 * Formate une date en chaîne YYYY-MM-DD
 * @param {Date} dateObj
 * @returns {string}
 */
export function formatDateISO(dateObj: Date): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const FR_WEEKDAY_ABBREV = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'] as const;
const FR_WEEKDAY_LONG = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'] as const;
const FR_MONTH_LONG = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

export function parseIsoDateParts(iso: string | null | undefined): { y: number; m: number; d: number } | null {
  const clean = String(iso || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

/**
 * Formate strictement une date ISO YYYY-MM-DD (ou Date) au format français JJ/MM/AAAA,
 * indépendamment des paramètres régionaux du système.
 */
export function formatDateFR(input: string | Date | null | undefined): string {
  if (!input) return '';
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return '';
    return formatDateFR(formatDateISO(input));
  }
  const str = String(input).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) return str;
  const parts = parseIsoDateParts(str);
  if (!parts) return str;
  return `${String(parts.d).padStart(2, '0')}/${String(parts.m).padStart(2, '0')}/${parts.y}`;
}

export function formatDayAbbrevFR(input: string | Date): string {
  let d: Date | null = null;
  if (input instanceof Date) {
    d = Number.isNaN(input.getTime()) ? null : input;
  } else {
    const parts = parseIsoDateParts(input);
    if (parts) d = new Date(parts.y, parts.m - 1, parts.d);
  }
  if (!d) return '';
  return FR_WEEKDAY_ABBREV[d.getDay()] || '';
}

export function formatDayHeaderFR(input: string | Date): string {
  const abbrev = formatDayAbbrevFR(input);
  const dateFr = formatDateFR(input);
  if (!abbrev) return dateFr;
  return `${abbrev} ${dateFr}`.trim();
}

export function formatTwoDigitYear(year: number): string {
  const safeYear = Number.isFinite(year) ? Math.abs(Math.trunc(year)) % 100 : 0;
  return String(safeYear).padStart(2, '0');
}

export function formatDateShortYearFR(input: string | Date | null | undefined): string {
  if (!input) return '';
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return '';
    return formatDateShortYearFR(formatDateISO(input));
  }
  const str = String(input).trim();
  const slashMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str);
  if (slashMatch) {
    return `${slashMatch[1]}/${slashMatch[2]}/${slashMatch[3].slice(-2)}`;
  }
  const parts = parseIsoDateParts(str);
  if (!parts) return str;
  return `${String(parts.d).padStart(2, '0')}/${String(parts.m).padStart(2, '0')}/${formatTwoDigitYear(parts.y)}`;
}

export function formatDayHeaderShortYearFR(input: string | Date): string {
  const abbrev = formatDayAbbrevFR(input);
  const dateShortFr = formatDateShortYearFR(input);
  if (!abbrev) return dateShortFr;
  return `${abbrev} ${dateShortFr}`.trim();
}

export function expandTwoDigitYear(twoDigitYear: number): number {
  const n = Math.abs(Math.trunc(twoDigitYear)) % 100;
  return n <= 69 ? 2000 + n : 1900 + n;
}

export function parseEditableYearInput(raw: unknown, allowTwoDigit: boolean = false): number | null {
  const str = String(raw ?? '').trim();
  if (!str) return null;
  if (/^\d{4}$/.test(str)) {
    const y = Number(str);
    return y >= 1900 && y <= 2199 ? y : null;
  }
  if (allowTwoDigit && /^\d{2}$/.test(str)) {
    return expandTwoDigitYear(Number(str));
  }
  return null;
}

export function parseEditableDayInput(
  raw: unknown
): { y: number; m: number; d: number; iso: string } | null {
  const rawStr = String(raw ?? '').trim();
  if (!rawStr) return null;

  const isoDirect = parseStrictIsoCalendarParts(rawStr);
  if (isoDirect && isoDirect.y >= 1900 && isoDirect.y <= 2199) {
    return {
      y: isoDirect.y,
      m: isoDirect.m,
      d: isoDirect.d,
      iso: isoDirect.normalizedIso,
    };
  }

  const stripped = rawStr
    .replace(/^(?:du\s+)/i, '')
    .replace(/^(?:lun|mar|mer|jeu|ven|sam|dim|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\.?\s+/i, '')
    .replace(/\s*\(auj\.\)\s*$/i, '')
    .trim();

  const dmyMatch = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})$/.exec(stripped);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const yearRaw = dmyMatch[3];
    const year = yearRaw.length === 2 ? expandTwoDigitYear(Number(yearRaw)) : Number(yearRaw);
    if (year < 1900 || year > 2199) return null;
    const candidateIso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const validated = parseStrictIsoCalendarParts(candidateIso);
    if (!validated) return null;
    return { y: validated.y, m: validated.m, d: validated.d, iso: validated.normalizedIso };
  }

  const isoCleaned = parseStrictIsoCalendarParts(stripped);
  if (isoCleaned && isoCleaned.y >= 1900 && isoCleaned.y <= 2199) {
    return {
      y: isoCleaned.y,
      m: isoCleaned.m,
      d: isoCleaned.d,
      iso: isoCleaned.normalizedIso,
    };
  }

  return null;
}

const FR_MONTH_LOOKUP_NORMALIZED: ReadonlyArray<{ prefix: string; month: number }> = [
  { prefix: 'janv', month: 1 },
  { prefix: 'fevr', month: 2 },
  { prefix: 'mars', month: 3 },
  { prefix: 'avr', month: 4 },
  { prefix: 'mai', month: 5 },
  { prefix: 'juin', month: 6 },
  { prefix: 'juil', month: 7 },
  { prefix: 'aout', month: 8 },
  { prefix: 'sept', month: 9 },
  { prefix: 'oct', month: 10 },
  { prefix: 'nov', month: 11 },
  { prefix: 'dec', month: 12 },
];

export function parseEditableMonthInput(
  raw: unknown,
  fallbackYear?: number
): { y: number; m: number } | null {
  const str = String(raw ?? '').trim();
  if (!str) return null;

  const ymIso = /^(\d{4})-(\d{1,2})$/.exec(str);
  if (ymIso) {
    const y = Number(ymIso[1]);
    const m = Number(ymIso[2]);
    if (y >= 1900 && y <= 2199 && m >= 1 && m <= 12) return { y, m };
    return null;
  }

  const myNumeric = /^(\d{1,2})[/\-.](\d{2}|\d{4})$/.exec(str);
  if (myNumeric) {
    const m = Number(myNumeric[1]);
    const y =
      myNumeric[2].length === 2 ? expandTwoDigitYear(Number(myNumeric[2])) : Number(myNumeric[2]);
    if (y >= 1900 && y <= 2199 && m >= 1 && m <= 12) return { y, m };
    return null;
  }

  const normalized = str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,/_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const textMatch = /^([a-z]+)(?:\s+(\d{2}|\d{4}))?$/.exec(normalized);
  if (textMatch) {
    const token = textMatch[1];
    const found = FR_MONTH_LOOKUP_NORMALIZED.find(
      (entry) => token.startsWith(entry.prefix) || entry.prefix.startsWith(token)
    );
    if (!found || token.length < 3) return null;
    let y: number | null = null;
    if (textMatch[2]) {
      y = textMatch[2].length === 2 ? expandTwoDigitYear(Number(textMatch[2])) : Number(textMatch[2]);
    } else if (typeof fallbackYear === 'number' && Number.isFinite(fallbackYear)) {
      y = Math.trunc(fallbackYear);
    }
    if (y !== null && y >= 1900 && y <= 2199) {
      return { y, m: found.month };
    }
  }

  return null;
}

export function snapDateToWeekStart(
  input: string | Date,
  firstDayOfWeek: 'Lundi' | 'Dimanche' | string = 'Lundi'
): Date {
  let baseDate: Date;
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    baseDate = new Date(input.getFullYear(), input.getMonth(), input.getDate());
  } else {
    const parsed = parseEditableDayInput(input);
    if (parsed) {
      baseDate = new Date(parsed.y, parsed.m - 1, parsed.d);
    } else {
      const now = new Date();
      baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }
  }
  const startDay = String(firstDayOfWeek || '').trim().toLowerCase() === 'dimanche' ? 0 : 1;
  const dayOfWeek = baseDate.getDay();
  const diff = baseDate.getDate() - dayOfWeek + (startDay === 1 ? (dayOfWeek === 0 ? -6 : 1) : 0);
  return new Date(baseDate.getFullYear(), baseDate.getMonth(), diff);
}

export function snapIsoToWeekStart(
  iso: string,
  firstDayOfWeek: 'Lundi' | 'Dimanche' | string = 'Lundi'
): string {
  const parsed = parseEditableDayInput(iso);
  if (!parsed) return iso;
  return formatDateISO(snapDateToWeekStart(new Date(parsed.y, parsed.m - 1, parsed.d), firstDayOfWeek));
}

export function formatDateLongFR(input: string | Date, includeWeekday: boolean = true): string {
  let d: Date | null = null;
  if (input instanceof Date) {
    d = Number.isNaN(input.getTime()) ? null : input;
  } else {
    const parts = parseIsoDateParts(input);
    if (parts) d = new Date(parts.y, parts.m - 1, parts.d);
  }
  if (!d) return '';
  const dayNum = d.getDate();
  const monthName = FR_MONTH_LONG[d.getMonth()] || '';
  const year = d.getFullYear();
  if (!includeWeekday) {
    return `${dayNum} ${monthName} ${year}`;
  }
  const weekday = FR_WEEKDAY_LONG[d.getDay()] || '';
  return `${weekday} ${dayNum} ${monthName} ${year}`;
}

export function formatDateTimeFR(input?: Date | string | number | null): string {
  const d = input instanceof Date ? input : input !== undefined && input !== null ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const datePart = formatDateFR(d);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${datePart} à ${hh}:${mm}`;
}

export type ElementTreeNodeKind = 'branch' | 'leaf';

export function extractCalendarParts(dateObj: Date): { y: number; m: number; d: number } {
  const isUtcMidnight =
    dateObj.getUTCHours() === 0 &&
    dateObj.getUTCMinutes() === 0 &&
    dateObj.getUTCSeconds() === 0 &&
    dateObj.getUTCMilliseconds() === 0;
  const isLocalMidnight =
    dateObj.getHours() === 0 &&
    dateObj.getMinutes() === 0 &&
    dateObj.getSeconds() === 0 &&
    dateObj.getMilliseconds() === 0;
  if (isUtcMidnight && !isLocalMidnight) {
    return { y: dateObj.getUTCFullYear(), m: dateObj.getUTCMonth(), d: dateObj.getUTCDate() };
  }
  return { y: dateObj.getFullYear(), m: dateObj.getMonth(), d: dateObj.getDate() };
}

export type SortCriterionField =
  | 'ordre'
  | 'date_prevue'
  | 'prochaine_occurrence'
  | 'periodicite_unite_frequence'
  | 'priorite'
  | 'statut'
  | 'categorie'
  | 'titre_element'
  | 'desc'
  | 'notes'
  | 'duree_prevue';

export interface SortRule {
  field: SortCriterionField;
  direction: 'asc' | 'desc';
}

export type CustomSortConfig = SortRule[];

/**
 * Construit le nom par défaut de l'archive ZIP : agenda_<Nom>_YYYY-MM-DD.zip
 */
export function buildDefaultZipFilename(agendaName: string, dateIso: string): string {
  const cleanNom = (agendaName || 'Travail')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_\-À-ÖØ-öø-ÿ]/g, '_');
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : formatDateISO(new Date());
  return `agenda_${cleanNom || 'Travail'}_${safeDate}.zip`;
}

/**
 * Résout le nom final du fichier ZIP à exporter pour un agenda donné.
 */
export function resolveAgendaZipFilename(
  agendaName: string,
  requestedFilename: string | undefined,
  dateIso: string
): string {
  let finalName = (requestedFilename || '').trim();
  if (!finalName) {
    finalName = buildDefaultZipFilename(agendaName, dateIso);
  }
  if (!finalName.toLowerCase().endsWith('.zip')) {
    finalName += '.zip';
  }
  return finalName;
}

/**
 * Déduit proprement le nom de l'agenda à partir du nom d'un fichier ZIP importé.
 */
export function inferAgendaNameFromZipFilename(filename: string): string {
  let base = (filename || '').split('/').pop() || '';
  base = base.replace(/\.zip$/i, '').trim();
  base = base.replace(/^(?:backup|agenda)[_\-\s]+/i, '');
  base = base.replace(/[_\-\s]+\d{4}-\d{2}-\d{2}(?:[_\-]\d{2}-\d{2})?(?:_csv)?$/i, '');
  base = base.replace(/_csv$/i, '');
  base = base.replace(/_/g, ' ').trim();
  return base || 'Travail';
}

/**
 * Génère un identifiant sûr (^[a-zA-Z0-9_\-]+$) pour un fichier d'agenda autonome (JSON / IndexedDB).
 */
export function sanitizeAgendaId(name: string): string {
  const ascii = (name || DEFAULT_INITIAL_AGENDA_ID)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_\-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (ascii || 'agenda').slice(0, 64);
}

/**
 * Extrait uniquement les segments finaux validés (`isFinal === true`) d'une session Web Speech API,
 * évitant toute double création d'élément sur les résultats intermédiaires.
 */
export function extractFinalSpeechTranscript(
  results: ArrayLike<{ isFinal?: boolean; 0?: { transcript?: string }; [idx: number]: { transcript?: string } | undefined }> | null | undefined,
  startIndex: number = 0
): string {
  if (!results || typeof results.length !== 'number' || results.length <= 0) {
    return '';
  }
  const begin = Math.max(0, Math.trunc(startIndex));
  const finals: string[] = [];
  for (let i = begin; i < results.length; i++) {
    const res = results[i];
    if (!res || res.isFinal !== true) continue;
    const transcript = (res[0]?.transcript || '').trim();
    if (transcript) {
      finals.push(transcript);
    }
  }
  return finals.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Extrait le dernier texte reconnu (intermédiaire ou final) d'une session Web Speech API
 * pour éviter toute perte si `onend` survient avant la validation `isFinal`.
 */
export function extractLatestSpeechTranscript(
  results: ArrayLike<{ isFinal?: boolean; 0?: { transcript?: string }; [idx: number]: { transcript?: string } | undefined }> | null | undefined,
  startIndex: number = 0
): string {
  if (!results || typeof results.length !== 'number' || results.length <= 0) {
    return '';
  }
  const begin = Math.max(0, Math.trunc(startIndex));
  const parts: string[] = [];
  for (let i = begin; i < results.length; i++) {
    const res = results[i];
    if (!res) continue;
    const transcript = (res[0]?.transcript || '').trim();
    if (transcript) {
      parts.push(transcript);
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Détecte si les paramètres d'URL (query string ou hash) demandent le démarrage automatique de la dictée vocale (?action=dictee).
 */
export function shouldAutoStartVoiceDictation(
  search: string | null | undefined,
  hash?: string | null | undefined
): boolean {
  const checkQueryString = (raw: string | null | undefined): boolean => {
    if (!raw || typeof raw !== 'string') return false;
    try {
      const normalized = raw.startsWith('?') ? raw : `?${raw}`;
      const params = new URLSearchParams(normalized);
      const action = params.get('action');
      if (!action) return false;
      const normalizedAction = action
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return normalizedAction === 'dictee';
    } catch {
      return false;
    }
  };

  if (checkQueryString(search)) return true;

  if (hash && typeof hash === 'string') {
    const cleanHash = hash.replace(/^#/, '').trim();
    if (!cleanHash) return false;
    const qIdx = cleanHash.indexOf('?');
    if (qIdx !== -1) {
      return checkQueryString(cleanHash.slice(qIdx));
    }
    const stripped = cleanHash.replace(/^\/+/, '');
    if (stripped.includes('=')) {
      return checkQueryString(stripped);
    }
  }
  return false;
}

/**
 * Supprime le paramètre ?action=dictee (et ses variantes ?action=dictée) de la query string et du hash
 * afin qu'un rafraîchissement (F5) ne redéclenche pas la dictée vocale.
 */
export function stripDicteeActionFromUrl(href: string): string {
  if (!href || typeof href !== 'string') return '/';
  const isActionDictee = (val: string | null) => {
    if (!val) return false;
    return (
      val
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '') === 'dictee'
    );
  };

  try {
    const base = 'https://agenda.local';
    const isAbsolute = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(href);
    const parsed = new URL(href, base);

    if (isActionDictee(parsed.searchParams.get('action'))) {
      parsed.searchParams.delete('action');
    }

    if (parsed.hash) {
      const rawHash = parsed.hash.slice(1);
      const qIdx = rawHash.indexOf('?');
      if (qIdx !== -1) {
        const prefix = rawHash.slice(0, qIdx);
        const hParams = new URLSearchParams(rawHash.slice(qIdx + 1));
        if (isActionDictee(hParams.get('action'))) {
          hParams.delete('action');
        }
        const qs = hParams.toString();
        parsed.hash = qs ? `${prefix}?${qs}` : prefix;
      } else if (rawHash.includes('=')) {
        const hParams = new URLSearchParams(rawHash.replace(/^\/+/, ''));
        if (isActionDictee(hParams.get('action'))) {
          hParams.delete('action');
        }
        const qs = hParams.toString();
        parsed.hash = qs ? qs : '';
      }
    }

    if (isAbsolute) {
      return parsed.toString();
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return href
      .replace(/([?&])action=dict(?:e|%C3%A9|%E9)e(&|$)/gi, (_m, sep, trail) => (trail === '&' ? sep : ''))
      .replace(/[?&]$/, '');
  }
}

/**
 * Réordonne un tableau d'identifiants de boutons de menu après un glisser-déposer.
 */
export function computeReorderedIds(
  ids: string[],
  draggedId: string,
  targetId: string,
  position: 'before' | 'after' = 'before'
): string[] {
  if (!draggedId || !targetId || draggedId === targetId) {
    return [...ids];
  }
  const draggedIdx = ids.indexOf(draggedId);
  const targetIdx = ids.indexOf(targetId);
  if (draggedIdx === -1 || targetIdx === -1) {
    return [...ids];
  }
  const next = [...ids];
  const [moved] = next.splice(draggedIdx, 1);
  const newTargetIdx = next.indexOf(targetId);
  const insertAt = position === 'after' ? newTargetIdx + 1 : newTargetIdx;
  next.splice(insertAt, 0, moved);
  return next;
}

/**
 * Clé stable identifiant un élément réelle ou une occurrence virtuelle d'élément récurrent à une date donnée.
 */
export function getElementIntraDayKey(
  element: Pick<AgendaElement, 'id_element' | 'parent_element_id' | 'date_prevue' | 'isVirtualRecurrence'> & {
    occurrence_index?: number;
  }
): string {
  if (element.isVirtualRecurrence) {
    const parentId = element.parent_element_id || Math.abs(element.id_element);
    const occIdx =
      typeof element.occurrence_index === 'number' && Number.isFinite(element.occurrence_index)
        ? Math.trunc(element.occurrence_index)
        : 1;
    if (occIdx >= 2) {
      return `virt:${parentId}:${element.date_prevue || ''}:${occIdx}`;
    }
    return `virt:${parentId}:${element.date_prevue || ''}`;
  }
  return `real:${element.id_element}`;
}

export function getRecurrenceExceptionParentId(
  element: Partial<AgendaElement> | null | undefined
): number | null {
  if (!element) return null;
  const primary = element.id_element_parent;
  if (typeof primary === 'number' && Number.isFinite(primary) && primary >= 1) {
    return Math.trunc(primary);
  }
  const alias = element.recurrence_source_parent_id;
  if (typeof alias === 'number' && Number.isFinite(alias) && alias >= 1) {
    return Math.trunc(alias);
  }
  return null;
}

export function getRecurrenceExceptionOriginDate(
  element: Partial<AgendaElement> | null | undefined
): string | null {
  if (!element) return null;
  const primary = typeof element.date_exception_source === 'string' ? element.date_exception_source.trim() : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(primary) && parseIsoDateParts(primary)) {
    return primary;
  }
  const alias = typeof element.recurrence_origin_date === 'string' ? element.recurrence_origin_date.trim() : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(alias) && parseIsoDateParts(alias)) {
    return alias;
  }
  return null;
}

export interface ParsedIntraDayOrderKey {
  kind: 'real' | 'virt' | 'occ';
  elementId: number;
  dateIso?: string;
  occurrenceIndex?: number;
}

export function parseIntraDayOrderKey(rawKey: unknown): ParsedIntraDayOrderKey | null {
  if (typeof rawKey !== 'string') return null;
  const key = rawKey.trim();
  if (!key) return null;
  const realMatch = /^real:(\d+)$/.exec(key);
  if (realMatch) {
    const id = Math.trunc(Number(realMatch[1]));
    return Number.isFinite(id) && id >= 1 ? { kind: 'real', elementId: id } : null;
  }
  const occMatch = /^(virt|occ):(\d+):(\d{4}-\d{2}-\d{2})(?::(\d+))?$/.exec(key);
  if (occMatch) {
    const id = Math.trunc(Number(occMatch[2]));
    const dateIso = occMatch[3];
    const rawOcc = occMatch[4] ? Math.trunc(Number(occMatch[4])) : 1;
    if (
      Number.isFinite(id) &&
      id >= 1 &&
      parseStrictIsoUtcMs(dateIso) !== null &&
      Number.isFinite(rawOcc) &&
      rawOcc >= 1
    ) {
      return {
        kind: occMatch[1] as 'virt' | 'occ',
        elementId: id,
        dateIso,
        ...(rawOcc >= 2 ? { occurrenceIndex: rawOcc } : {}),
      };
    }
  }
  return null;
}

export function normalizeIntraDayOrderMap(raw: unknown): Record<string, number> {
  if (raw === null || raw === undefined || raw === '') return {};
  let candidate: unknown = raw;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed) return {};
    try {
      candidate = JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return {};
  }
  const out: Record<string, number> = {};
  for (const [rawKey, rawVal] of Object.entries(candidate as Record<string, unknown>)) {
    const parsedKey = parseIntraDayOrderKey(rawKey);
    if (!parsedKey) continue;
    const rank = Number(rawVal);
    if (!Number.isFinite(rank)) continue;
    const occSuffix =
      parsedKey.occurrenceIndex && parsedKey.occurrenceIndex >= 2 ? `:${parsedKey.occurrenceIndex}` : '';
    const canonicalKey =
      parsedKey.kind === 'real'
        ? `real:${parsedKey.elementId}`
        : `${parsedKey.kind}:${parsedKey.elementId}:${parsedKey.dateIso}${occSuffix}`;
    out[canonicalKey] = rank;
  }
  return out;
}

export function serializeIntraDayOrderMapParam(raw: unknown): string {
  return JSON.stringify(normalizeIntraDayOrderMap(raw));
}

export function parseIntraDayOrderMapParam(raw: unknown): Record<string, number> | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return normalizeIntraDayOrderMap(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return normalizeIntraDayOrderMap(parsed);
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function purgeDeletedFromIntraDayOrderMap(
  map: Record<string, number> | null | undefined,
  options?:
    | {
        aliveRealIds?: Iterable<number> | null;
        deletedIds?: Iterable<number> | null;
      }
    | Iterable<number>
    | null
): Record<string, number> {
  const normalized = normalizeIntraDayOrderMap(map);
  const isDirectIterable =
    options != null && typeof (options as Iterable<number>)[Symbol.iterator] === 'function';
  const aliveSource = isDirectIterable
    ? (options as Iterable<number>)
    : (options as { aliveRealIds?: Iterable<number> | null } | null | undefined)?.aliveRealIds;
  const deletedSource = isDirectIterable
    ? null
    : (options as { deletedIds?: Iterable<number> | null } | null | undefined)?.deletedIds;

  const aliveSet = aliveSource ? new Set<number>() : null;
  if (aliveSet && aliveSource) {
    for (const rawId of aliveSource) {
      const id = Math.trunc(Number(rawId));
      if (Number.isFinite(id) && id >= 1) aliveSet.add(id);
    }
  }
  const deletedSet = new Set<number>();
  if (deletedSource) {
    for (const rawId of deletedSource) {
      const id = Math.trunc(Number(rawId));
      if (Number.isFinite(id) && id >= 1) deletedSet.add(id);
    }
  }
  const out: Record<string, number> = {};
  for (const [key, rank] of Object.entries(normalized)) {
    const parsed = parseIntraDayOrderKey(key);
    if (!parsed) continue;
    if (deletedSet.has(parsed.elementId)) continue;
    if (aliveSet && !aliveSet.has(parsed.elementId)) continue;
    out[key] = rank;
  }
  return out;
}

export function remapIntraDayOrderMapIds(
  map: Record<string, number> | null | undefined,
  idRemap: ReadonlyMap<number, number> | Record<number, number> | null | undefined
): Record<string, number> {
  const normalized = normalizeIntraDayOrderMap(map);
  if (!idRemap) return normalized;
  const resolveNewId = (oldId: number): number => {
    if (idRemap instanceof Map) {
      const mapped = idRemap.get(oldId);
      return typeof mapped === 'number' && Number.isFinite(mapped) && mapped >= 1 ? Math.trunc(mapped) : oldId;
    }
    const rec = idRemap as Record<number, number>;
    const mapped = rec[oldId];
    return typeof mapped === 'number' && Number.isFinite(mapped) && mapped >= 1 ? Math.trunc(mapped) : oldId;
  };
  const out: Record<string, number> = {};
  for (const [key, rank] of Object.entries(normalized)) {
    const parsed = parseIntraDayOrderKey(key);
    if (!parsed) continue;
    const nextId = resolveNewId(parsed.elementId);
    const occSuffix =
      parsed.occurrenceIndex && parsed.occurrenceIndex >= 2 ? `:${parsed.occurrenceIndex}` : '';
    const nextKey =
      parsed.kind === 'real'
        ? `real:${nextId}`
        : `${parsed.kind}:${nextId}:${parsed.dateIso}${occSuffix}`;
    out[nextKey] = rank;
  }
  return out;
}

/**
 * Extrait l'identifiant d'une feuille Google Sheets depuis une URL complète ou un ID brut.
 */
export function extractSpreadsheetId(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';
  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(trimmed);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  if (/^[a-zA-Z0-9-_]{15,}$/.test(trimmed)) {
    return trimmed;
  }
  return trimmed;
}

/**
 * Génère le nom standardisé de l'archive ZIP de sauvegarde globale :
 * `sauvegarde_globale_agendas_AAAA-MM-JJ.zip`.
 */
export function buildGlobalBackupZipFilename(dateIso?: string): string {
  const safeDate =
    dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso.trim())
      ? dateIso.trim()
      : formatDateISO(new Date());
  return `sauvegarde_globale_agendas_${safeDate}.zip`;
}

/**
 * Nettoie un nom d'agenda pour l'utiliser comme nom de sous-dossier sûr dans une archive `.zip` globale,
 * tout en évitant toute collision si deux agendas ont des noms très proches.
 */
export function sanitizeZipFolderName(agendaName: string, usedFolders?: Set<string>): string {
  const raw = String(agendaName || '')
    .replace(/[\u0000-\u001F\u007F/\\:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 80);
  const base = raw || 'Agenda';
  if (!usedFolders) return base;
  let candidate = base;
  let suffix = 2;
  const lowerUsed = new Set(Array.from(usedFolders).map((f) => f.toLowerCase()));
  while (lowerUsed.has(candidate.toLowerCase())) {
    candidate = `${base}_${suffix++}`;
  }
  usedFolders.add(candidate);
  return candidate;
}

const MS_PER_UTC_DAY = 86_400_000;

interface StrictIsoCalendarParts {
  y: number;
  m: number;
  d: number;
  utcMs: number;
  normalizedIso: string;
}

function parseStrictIsoCalendarParts(iso: string | null | undefined): StrictIsoCalendarParts | null {
  if (typeof iso !== 'string') return null;
  const trimmed = iso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return {
    y: year,
    m: month,
    d: day,
    utcMs,
    normalizedIso: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export function parseStrictIsoUtcMs(iso: string | null | undefined): number | null {
  const parsed = parseStrictIsoCalendarParts(iso);
  return parsed ? parsed.utcMs : null;
}

/**
 * Prompt 08 — Section 4 : Calcule l'écart exact en nombre de jours calendaires (UTC, insensible aux changements d'heure DST)
 * entre `oldDateIso` et `newDateIso` (`nouvelleDate - ancienneDate`).
 */
export function computeCalendarDaysDelta(
  oldDateIso: string | null | undefined,
  newDateIso: string | null | undefined
): number | null {
  const oldParts = parseStrictIsoCalendarParts(oldDateIso);
  const newParts = parseStrictIsoCalendarParts(newDateIso);
  if (!oldParts || !newParts) return null;
  return Math.round((newParts.utcMs - oldParts.utcMs) / MS_PER_UTC_DAY);
}

/**
 * Ajoute un nombre entier de jours calendaires (`deltaDays`, positif ou négatif) à une date ISO `YYYY-MM-DD`
 * par arithmétique calendaire pure `Date.UTC(y, m - 1, d + deltaDays)` sans dérive DST.
 */
export function addCalendarDaysToIso(dateIso: string, deltaDays: number): string {
  const parsed = parseStrictIsoCalendarParts(dateIso);
  if (!parsed) return dateIso;
  if (!Number.isFinite(deltaDays)) return parsed.normalizedIso;
  const stepDays = Math.trunc(deltaDays);
  if (stepDays === 0) return parsed.normalizedIso;
  const target = new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d + stepDays));
  const y = String(target.getUTCFullYear()).padStart(4, '0');
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const d = String(target.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type BulkDateMode = 'fixed' | 'offset';

export interface BulkDateCandidateElement {
  id_element: number;
  date_prevue?: string | null;
  isVirtualRecurrence?: boolean;
  parent_element_id?: number | null;
}

/**
 * Résout et dédoublonne un lot d'éléments sélectionnés en ciblant exclusivement les éléments maîtres réels (`id_element > 0`).
 * Toute occurrence récurrente virtuelle (`isVirtualRecurrence` ou `id_element < 0`) est ramenée à son élément maître réel
 * sans jamais émettre d'identifiant négatif ni créer d'élément fantôme.
 */
export function resolveBulkTargetElements(
  selectedCandidates: ReadonlyArray<BulkDateCandidateElement> | null | undefined,
  allRealElements?: ReadonlyArray<BulkDateCandidateElement> | null
): Array<{ id_element: number; date_prevue: string }> {
  if (!Array.isArray(selectedCandidates) || selectedCandidates.length === 0) {
    return [];
  }
  const hasExplicitPool = Array.isArray(allRealElements);
  const realPoolById = new Map<number, string>();
  if (hasExplicitPool && allRealElements) {
    for (const item of allRealElements) {
      if (!item || item.isVirtualRecurrence) continue;
      const realId = Math.trunc(Number(item.id_element) || 0);
      if (realId > 0 && !realPoolById.has(realId)) {
        realPoolById.set(realId, typeof item.date_prevue === 'string' ? item.date_prevue.trim() : '');
      }
    }
  }
  for (const cand of selectedCandidates) {
    if (!cand || cand.isVirtualRecurrence) continue;
    const realId = Math.trunc(Number(cand.id_element) || 0);
    if (realId > 0 && !realPoolById.has(realId)) {
      realPoolById.set(realId, typeof cand.date_prevue === 'string' ? cand.date_prevue.trim() : '');
    }
  }

  const resolved: Array<{ id_element: number; date_prevue: string }> = [];
  const seenIds = new Set<number>();

  for (const cand of selectedCandidates) {
    if (!cand) continue;
    const rawId = Math.trunc(Number(cand.id_element) || 0);
    const isVirtual = Boolean(cand.isVirtualRecurrence) || rawId < 0;
    let targetRealId = 0;

    if (!isVirtual && rawId > 0) {
      targetRealId = rawId;
    } else if (isVirtual) {
      const explicitParent =
        typeof cand.parent_element_id === 'number' && Number.isFinite(cand.parent_element_id)
          ? Math.trunc(cand.parent_element_id)
          : 0;
      if (explicitParent > 0) {
        targetRealId = explicitParent;
      } else if (rawId < 0) {
        const absId = Math.abs(rawId);
        targetRealId = absId >= 100_000 ? Math.floor(absId / 100_000) : absId;
      }
      if (hasExplicitPool && targetRealId > 0 && !realPoolById.has(targetRealId)) {
        continue;
      }
    }

    if (targetRealId <= 0 || seenIds.has(targetRealId)) {
      continue;
    }
    seenIds.add(targetRealId);
    const masterDate = realPoolById.has(targetRealId)
      ? realPoolById.get(targetRealId)!
      : typeof cand.date_prevue === 'string'
        ? cand.date_prevue.trim()
        : '';
    resolved.push({ id_element: targetRealId, date_prevue: masterDate });
  }

  return resolved;
}

/**
 * Calcule la date de référence par défaut pour l'édition multiple de dates :
 * la date valide `YYYY-MM-DD` la plus ancienne (`min` lexicographique ISO) parmi les éléments sélectionnés datés,
 * en ignorant les éléments sans date initiale (repli sur `fallbackTodayIso` si aucun élément n'est daté).
 */
export function computeDefaultBulkReferenceDate(
  elements: ReadonlyArray<BulkDateCandidateElement> | null | undefined,
  fallbackTodayIso?: string,
  allRealElements?: ReadonlyArray<BulkDateCandidateElement> | null
): string {
  const resolved = resolveBulkTargetElements(elements, allRealElements);
  let earliestIso: string | null = null;
  for (const el of resolved) {
    const parsed = parseStrictIsoCalendarParts(el.date_prevue);
    if (parsed && (earliestIso === null || parsed.normalizedIso < earliestIso)) {
      earliestIso = parsed.normalizedIso;
    }
  }
  if (earliestIso) {
    return earliestIso;
  }
  const parsedFallback = parseStrictIsoCalendarParts(fallbackTodayIso);
  if (parsedFallback) {
    return parsedFallback.normalizedIso;
  }
  const nowParts = parseStrictIsoCalendarParts(formatDateISO(new Date()));
  return nowParts ? nowParts.normalizedIso : '2026-01-01';
}

/**
 * Formate en français l'écart signé en jours calendaires (ex. : "+7 jours", "-3 jours", "0 jour").
 */
export function formatSignedDaysDeltaFR(deltaDays: number | null): string {
  if (deltaDays === null || !Number.isFinite(deltaDays)) {
    return '—';
  }
  const d = Math.trunc(deltaDays);
  const abs = Math.abs(d);
  const unit = abs <= 1 ? 'jour' : 'jours';
  if (d > 0) return `+${d} ${unit}`;
  if (d < 0) return `${d} ${unit}`;
  return `0 ${unit}`;
}

/**
 * Formate l'aperçu dynamique en temps réel du décalage en Mode 2 (`offset`) :
 * "+7 jours", "-3 jours", "+1 jour", "-1 jour", "0 jour (aucun décalage)" ou "—" si une date est absente/invalide.
 */
export function formatBulkDateOffsetPreview(
  referenceDateIso: string | null | undefined,
  targetDateIso: string | null | undefined
): string {
  const delta = computeCalendarDaysDelta(referenceDateIso, targetDateIso);
  if (delta === null) return '—';
  if (delta === 0) return '0 jour (aucun décalage)';
  return formatSignedDaysDeltaFR(delta);
}

export interface BulkDateComputationOptions {
  mode: BulkDateMode;
  targetDateIso: string;
  referenceDateIso?: string;
  allElements?: ReadonlyArray<BulkDateCandidateElement> | null;
}

export interface BulkDateElementUpdate {
  id_element: number;
  oldDate: string;
  newDate: string;
  changed: boolean;
}

export interface BulkDateComputationResult {
  mode: BulkDateMode;
  deltaDays: number;
  referenceDateIso: string;
  datedCount: number;
  updates: BulkDateElementUpdate[];
  updatedCount: number;
  skippedUndatedCount: number;
}

/**
 * Calcule les nouvelles dates d'un lot d'éléments sélectionnés :
 * - `fixed` : remplace la date de tous les éléments sélectionnés (y compris sans date) par `targetDateIso`.
 * - `offset` : calcule `delta = targetDateIso - referenceDateIso` et décale uniquement les éléments déjà datés,
 *   en laissant intacts (exclus de `updates`, conservés sans date `""`) les éléments sans date initiale.
 */
export function computeBulkDateUpdates(
  elements: ReadonlyArray<BulkDateCandidateElement> | null | undefined,
  modeOrOptions: BulkDateMode | BulkDateComputationOptions,
  targetDateArg?: string,
  referenceDateArg?: string,
  allRealElementsArg?: ReadonlyArray<BulkDateCandidateElement> | null
): BulkDateComputationResult {
  const options: BulkDateComputationOptions =
    typeof modeOrOptions === 'string'
      ? {
          mode: modeOrOptions,
          targetDateIso: targetDateArg || '',
          referenceDateIso: referenceDateArg,
          allElements: allRealElementsArg,
        }
      : modeOrOptions;

  const mode: BulkDateMode = options.mode === 'offset' ? 'offset' : 'fixed';
  const resolvedElements = resolveBulkTargetElements(elements, options.allElements ?? allRealElementsArg);
  let datedCount = 0;
  for (const item of resolvedElements) {
    if (parseStrictIsoCalendarParts(item.date_prevue) !== null) {
      datedCount++;
    }
  }

  const parsedTarget = parseStrictIsoCalendarParts(options.targetDateIso);
  if (!parsedTarget) {
    return {
      mode,
      deltaDays: 0,
      referenceDateIso: '',
      datedCount,
      updates: [],
      updatedCount: 0,
      skippedUndatedCount: mode === 'offset' ? resolvedElements.length - datedCount : 0,
    };
  }
  const targetIso = parsedTarget.normalizedIso;

  let refIso = '';
  if (mode === 'offset') {
    if (options.referenceDateIso !== undefined) {
      const parsedExplicitRef = parseStrictIsoCalendarParts(options.referenceDateIso);
      if (!parsedExplicitRef) {
        return {
          mode,
          deltaDays: 0,
          referenceDateIso: '',
          datedCount,
          updates: [],
          updatedCount: 0,
          skippedUndatedCount: resolvedElements.length - datedCount,
        };
      }
      refIso = parsedExplicitRef.normalizedIso;
    } else {
      refIso = computeDefaultBulkReferenceDate(resolvedElements, targetIso);
    }
  } else {
    const parsedRef = parseStrictIsoCalendarParts(options.referenceDateIso);
    refIso = parsedRef ? parsedRef.normalizedIso : computeDefaultBulkReferenceDate(resolvedElements, targetIso);
  }

  const deltaDays = mode === 'offset' ? (computeCalendarDaysDelta(refIso, targetIso) ?? 0) : 0;
  const updates: BulkDateElementUpdate[] = [];
  let updatedCount = 0;
  let skippedUndatedCount = 0;

  for (const el of resolvedElements) {
    const parsedPrev = parseStrictIsoCalendarParts(el.date_prevue);
    const prev = parsedPrev ? parsedPrev.normalizedIso : '';
    if (mode === 'fixed') {
      const changed = prev !== targetIso;
      if (changed) updatedCount++;
      updates.push({
        id_element: el.id_element,
        oldDate: prev,
        newDate: targetIso,
        changed,
      });
    } else if (!parsedPrev) {
      skippedUndatedCount++;
    } else {
      const nextIso = addCalendarDaysToIso(prev, deltaDays);
      const changed = nextIso !== prev;
      if (changed) updatedCount++;
      updates.push({
        id_element: el.id_element,
        oldDate: prev,
        newDate: nextIso,
        changed,
      });
    }
  }

  return {
    mode,
    deltaDays,
    referenceDateIso: refIso,
    datedCount,
    updates,
    updatedCount,
    skippedUndatedCount,
  };
}

/**
 * Formate un horodatage local compact `YYYY-MM-DD_HH-mm` identique aux archives autonomes JSON/CSV.
 */
export function formatBackupTimestampSlug(now: Date = new Date()): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
}

export function sanitizeBackupNameSlug(rawName: string): string {
  const slug = String(rawName || 'agenda')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
    .replace(/_+$/g, '');
  return slug || 'agenda';
}

/**
 * Construit un nom d'archive `.zip` cohérent entre sauvegardes JSON et sauvegardes CSV
 * tout en respectant strictement `VALID_BACKUP_FILENAME_REGEX` (`^[a-zA-Z0-9][a-zA-Z0-9._-]{0,139}\.zip$`).
 */
export function buildTimestampedBackupArchiveFilename(options: {
  agendaName?: string;
  format: 'json' | 'csv';
  isGlobal?: boolean;
  now?: Date;
}): string {
  const ts = formatBackupTimestampSlug(options.now || new Date());
  const suffix = options.format === 'csv' ? '_csv' : '';
  if (options.isGlobal) {
    return `backup_complet_${ts}${suffix}.zip`;
  }
  const slug = sanitizeBackupNameSlug(options.agendaName || DEFAULT_INITIAL_AGENDA_NAME);
  return `backup_${slug}_${ts}${suffix}.zip`;
}

/**
 * Construit un nom d'export tableur/CSV lisible horodaté selon la même convention que les sauvegardes JSON/CSV :
 * `export_<slug>_<YYYY-MM-DD_HH-mm>.<csv|xlsx|xls>`.
 */
export function buildTimestampedReadableExportFilename(options: {
  agendaName?: string;
  format?: 'csv' | 'xlsx' | 'xls';
  extension?: 'csv' | 'xlsx' | 'xls';
  now?: Date;
}): string {
  const rawFmt = options.format || options.extension || 'csv';
  const ext = rawFmt === 'xls' ? 'xls' : rawFmt === 'xlsx' ? 'xlsx' : 'csv';
  const ts = formatBackupTimestampSlug(options.now || new Date());
  const slug = sanitizeBackupNameSlug(options.agendaName || DEFAULT_INITIAL_AGENDA_NAME);
  return `export_${slug}_${ts}.${ext}`;
}

/**
 * Normalise un nom d'archive `.zip` saisi manuellement pour qu'il soit garanti conforme à
 * `VALID_BACKUP_FILENAME_REGEX` (`^[a-zA-Z0-9][a-zA-Z0-9._-]{0,139}\.zip$`), aligné sur le suffixe
 * `_csv` en mode CSV (et sans `_csv` en mode JSON), avec repli horodaté.
 */
export function normalizeBackupZipArchiveFilename(
  requestedFilename: string | undefined,
  fallbackOptions?: {
    agendaName?: string;
    format?: 'json' | 'csv';
    isGlobal?: boolean;
    now?: Date;
  }
): string {
  const fmt: 'json' | 'csv' = fallbackOptions?.format === 'csv' ? 'csv' : 'json';
  const fallback = buildTimestampedBackupArchiveFilename({
    agendaName: fallbackOptions?.agendaName,
    format: fmt,
    isGlobal: fallbackOptions?.isGlobal,
    now: fallbackOptions?.now,
  });
  const raw = String(requestedFilename || '').trim();
  if (!raw) return fallback;
  const baseWithoutExt = raw.replace(/\.zip$/i, '').trim();
  let safeBase = baseWithoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^[^a-zA-Z0-9]+/, '')
    .replace(/[._-]+$/g, '')
    .slice(0, 126);
  if (!safeBase) return fallback;
  if (fmt === 'csv' && !/_csv$/i.test(safeBase)) {
    safeBase = `${safeBase}_csv`;
  } else if (fmt === 'json' && /_csv$/i.test(safeBase)) {
    safeBase = safeBase.replace(/_csv$/i, '');
  }
  const candidate = `${safeBase}.zip`;
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,139}\.zip$/.test(candidate) ? candidate : fallback;
}

/**
 * Zones des 5 lignes du menu principal et agencement par défaut (v1.7.1.7) :
 * - Ligne 1 gauche (`row1`) : Logo, Connexion au stockage, Pastille Synchro, Sélecteur d'agenda actif (largeur dynamique), Icône crayon de renommage, Compteur « (N) », Bouton icône « Sauvegarder l'agenda ».
 * - Ligne 1 droite (`row1_right`) : Icône Pliage/Dépliage des lignes (verrouillée tout à droite).
 * - Ligne 2 (`row2` / `row2_right`) : Zone vide et repliée par défaut (`[]`), active pour glisser-déposer une fois dépliée.
 * - Ligne 3 gauche (`row3`) / droite (`row3_right`) : Les 8 boutons et cases rapides d'affichage à gauche (avec `hdr-frame-height` puis `hdr-font-size` en dernière position), suivis à droite de Filtres & Recherche (`hdr-multifilter`) et Triage (`hdr-custom-sort`).
 * - Ligne 4 gauche (`row4_left`) / centre (`row4_center`) / droite (`row4_right`) : Icône « Menu », Sélecteur de vue affichée, Bouton icône création + Bouton microphone rouge agrandi.
 * - Ligne 5 (`row5_left` / `row5_right`) : Zone de personnalisation libre initialisée vide et repliée par défaut (`[]`), conteneur de dépôt actif.
 */
export type HeaderZoneId =
  | 'row1'
  | 'row1_right'
  | 'row2'
  | 'row2_right'
  | 'row3'
  | 'row3_right'
  | 'row4_left'
  | 'row4_center'
  | 'row4_right'
  | 'row5_left'
  | 'row5_right';

export type HeaderLayoutMap = Record<HeaderZoneId, string[]>;

/**
 * Pliage / dépliage individuel des lignes secondaires du menu (`row2`, `row3`, `row4`, `row5`).
 * La 1ère ligne (`row1` / `row1_right`) demeure toujours visible afin de garantir l'accès permanent
 * au sélecteur d'agenda et au bouton de contrôle de visibilité des lignes.
 * Par défaut, les lignes 2 et 5 sont repliées (`row2: false, row3: true, row4: true, row5: false`).
 */
export type CollapsibleHeaderRowId = 'row2' | 'row3' | 'row4' | 'row5';

export type HeaderRowsVisibilityMap = Record<CollapsibleHeaderRowId, boolean>;

/**
 * Détermine si une notification doit rester affichée à l'écran jusqu'à fermeture explicite
 * par l'utilisateur (avec sélection de texte et bouton Copier vers le presse-papiers).
 * Couvre tous les types d'erreurs ('danger', 'error'), tous les blocages/validations ('warning'
 * hors simples confirmations d'envoi à la corbeille ou de suppression réussie), ainsi que tout
 * message débutant explicitement par un indicateur d'erreur ou d'échec.
 */
export function isPersistentErrorNotification(message: string, type: string = 'info'): boolean {
  const normType = String(type || 'info').trim().toLowerCase();
  const text = String(message || '').trim();
  if (!text) return false;

  if (normType === 'danger' || normType === 'error') {
    return true;
  }

  if (normType === 'warning') {
    // Confirmations d'action réussie historiquement typées 'warning' (corbeille / suppression effectuée / attente fugace)
    if (
      /(?:déplacé(?:\(s\)|e|s|es)?\s+(?:dans|vers)\s+la\s+corbeille|supprimé(?:\(s\)|e|s|es)?\s+définitivement)/i.test(text) ||
      /\ben\s+cours\s+de\s+(?:chargement|initialisation)/i.test(text) ||
      /^synchronisation\s+partielle/i.test(text)
    ) {
      return false;
    }
    return true;
  }

  if (/^\s*(?:❌|⛔|🚫)?\s*(?:erreur|échec|impossible|exception\s+non\s+gérée)(?=[\s:.,!—-]|$)/i.test(text)) {
    return true;
  }

  return false;
}

/* ============================================================================
   Menu Principal hybride (Variantes 4 + 3) : Accordéon + Favoris épinglables
   ============================================================================ */
