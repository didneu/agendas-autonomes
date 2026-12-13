/**
 * @file filtersSearchAndSort.ts
 * @description Corpus de recherche étendue, filtrage unifié, recherche Regex contextuelle, filtres multicritères accordéon, détection des doublons, tri multi-critères et consolidation 3 voies.
 */

import {
  type Parametres,
  type ElementPriority,
  type ElementStatus,
  type RefTableKind,
  type RefTableItem,
  type AgendaReferenceTables,
  type AgendaElement,
  type Personne,
  normalizeAppTheme,
  formatDateISO,
  formatDateFR,
  formatDateLongFR,
  type SortCriterionField,
  type SortRule,
  type CustomSortConfig,
  getElementIntraDayKey,
  normalizeIntraDayOrderMap,
  purgeDeletedFromIntraDayOrderMap,
  remapIntraDayOrderMapIds,
  DEFAULT_NON_WORKING_DAYS,
  DEFAULT_MAX_ELEMENTS_PER_DAY,
  DEFAULT_MAX_SERVER_BACKUPS,
  normalizeMaxServerBackups,
  normalizeNonWorkingDays,
  normalizeMaxElementsPerDay,
  DEFAULT_RECURRENCE_UNIT,
  DEFAULT_RECURRENCE_FREQUENCY,
  DEFAULT_RECURRENCE_INTERVAL,
  DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  generatePermanentItemUid,
  normalizeItemUid,
  getRecurrenceExceptionParentId,
  getRecurrenceExceptionOriginDate,
} from './datesAndIdentity.ts';
import {
  normalizeElementFrameHeight,
  normalizeViewFontFamily,
  normalizeViewFontSize,
  normalizeMenuButtonScale,
  normalizeElementBadgeButtonScale,
  normalizeCheckboxSize,
  normalizeCollapseButtonSize,
  normalizeCalendarZoom,
  isLegacyDefaultHeaderLayout,
  cloneDefaultHeaderLayout,
  normalizeHeaderLayout,
  cloneDefaultHeaderRowsVisibility,
  isPreviousAllVisibleRowsDefault,
  upgradeHeaderRowsVisibilityForLayout,
  parseMainMenuFavoritesParam,
} from './uiLayoutAndTypography.ts';
import {
  normalizeMediaList,
  getPrimaryPhotoFromMedias,
  DEFAULT_STATUTS,
  compareRefTableItemNamesAlphabetically,
  isRefTableCustomOrdered,
  sortRefTableItemsAlphabetically,
  createDefaultReferenceTables,
  normalizeRefTableItems,
  getElementCategoryIds,
  PRIORITY_WEIGHTS,
  isElementCritique,
  getPriorityMeta,
  formatPersonName,
  normalizeElementColorCriterion,
  deduplicateElements,
  normalizeExcelDateValue,
  ensureReferenceTablesForElements,
  resolveRefItemForElement,
  getEffectiveStatusSystemCode,
  getEffectivePrioritySystemCode,
  sanitizeAgendaRelationalIntegrity,
  normalizeRecurrenceUnit,
  normalizePositiveRecurrenceInt,
  normalizeRecurrenceHorizonMonths,
  normalizeElementRecurrenceConfig,
  type ExtendedRefTableKind,
} from './referenceTablesAndSchema.ts';
import {
  type ArchetypeModuleId,
  ARCHETYPE_MODULES_CATALOG,
  getSystemLockedStatusSpec,
  isArchetypeModuleEnabled,
  normalizeEnabledModuleIds,
  reconcileEtatsModuleParamsForMerge,
} from './modulesAndStates.ts';
import {
  computeEffectiveRecurrenceFrequencyPerCycle,
  computeNextActiveOccurrenceIso,
  formatElementDisplayTitle,
  formatRecurrenceHumanSummary,
  isElementEffectivelyRecurring,
  resolveEffectiveRecurrenceSpec,
} from './recurrenceMath.ts';

export const ALL_SORT_CRITERION_FIELDS: readonly SortCriterionField[] = [
  'ordre',
  'date_prevue',
  'prochaine_occurrence',
  'periodicite_unite_frequence',
  'priorite',
  'statut',
  'categorie',
  'titre_element',
  'desc',
  'notes',
  'duree_prevue',
];

export function getAvailableSortCriterionFields(options?: {
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
}): SortCriterionField[] {
  const activeModules = new Set<string>(
    options?.enabledModules !== undefined
      ? normalizeEnabledModuleIds(options.enabledModules)
      : normalizeEnabledModuleIds(options?.parametres?.enabled_modules)
  );
  const blockedFields = new Set<string>();
  for (const mod of ARCHETYPE_MODULES_CATALOG) {
    if (!activeModules.has(mod.id)) {
      for (const field of mod.sortCriterionFields) {
        blockedFields.add(field);
      }
    }
  }
  return ALL_SORT_CRITERION_FIELDS.filter((field) => !blockedFields.has(field));
}

export const DEFAULT_SORT_CONFIG: CustomSortConfig = [
  { field: 'date_prevue', direction: 'asc' },
  { field: 'ordre', direction: 'asc' },
  { field: 'priorite', direction: 'desc' },
  { field: 'statut', direction: 'asc' },
  { field: 'categorie', direction: 'asc' },
  { field: 'titre_element', direction: 'asc' },
  { field: 'desc', direction: 'asc' },
  { field: 'notes', direction: 'asc' },
];

const PREVIOUS_DEFAULT_SORT_CONFIG: ReadonlyArray<{ field: SortCriterionField; direction: 'asc' | 'desc' }> = [
  { field: 'date_prevue', direction: 'asc' },
  { field: 'ordre', direction: 'asc' },
  { field: 'priorite', direction: 'desc' },
  { field: 'titre_element', direction: 'asc' },
  { field: 'desc', direction: 'asc' },
  { field: 'notes', direction: 'asc' },
];

const OPTIONAL_TAIL_SORT_DEFAULTS: ReadonlyArray<{ field: SortCriterionField; direction: 'asc' | 'desc' }> = [
  { field: 'duree_prevue', direction: 'asc' },
  { field: 'prochaine_occurrence', direction: 'asc' },
  { field: 'periodicite_unite_frequence', direction: 'asc' },
];

const LEGACY_OPTIONAL_TAIL_SORT_FIELDS = new Set<SortCriterionField>([
  'statut',
  'categorie',
  'duree_prevue',
  'prochaine_occurrence',
  'periodicite_unite_frequence',
]);

function matchesLegacyDefaultSortRules(rules: readonly SortRule[]): { matched: boolean; hasDureePrevue: boolean } {
  if (rules.length < PREVIOUS_DEFAULT_SORT_CONFIG.length) {
    return { matched: false, hasDureePrevue: false };
  }
  if (rules.length > PREVIOUS_DEFAULT_SORT_CONFIG.length + LEGACY_OPTIONAL_TAIL_SORT_FIELDS.size) {
    return { matched: false, hasDureePrevue: false };
  }
  for (let i = 0; i < PREVIOUS_DEFAULT_SORT_CONFIG.length; i++) {
    if (
      rules[i].field !== PREVIOUS_DEFAULT_SORT_CONFIG[i].field ||
      rules[i].direction !== PREVIOUS_DEFAULT_SORT_CONFIG[i].direction
    ) {
      return { matched: false, hasDureePrevue: false };
    }
  }
  let hasDureePrevue = false;
  for (let j = PREVIOUS_DEFAULT_SORT_CONFIG.length; j < rules.length; j++) {
    const tail = rules[j];
    if (!LEGACY_OPTIONAL_TAIL_SORT_FIELDS.has(tail.field) || tail.direction !== 'asc') {
      return { matched: false, hasDureePrevue: false };
    }
    if (tail.field === 'duree_prevue') {
      hasDureePrevue = true;
    }
  }
  return { matched: true, hasDureePrevue };
}

export function cloneDefaultSortConfig(): CustomSortConfig {
  return DEFAULT_SORT_CONFIG.map((r) => ({ ...r }));
}

export function normalizeCustomSortConfig(raw: unknown): CustomSortConfig {
  const validSet = new Set<string>(ALL_SORT_CRITERION_FIELDS);
  let candidate: unknown = raw;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (trimmed.startsWith('[')) {
      try {
        candidate = JSON.parse(trimmed);
      } catch {
        candidate = undefined;
      }
    }
  }
  if (!Array.isArray(candidate) || candidate.length === 0) {
    return cloneDefaultSortConfig();
  }
  const seen = new Set<SortCriterionField>();
  const cleaned: CustomSortConfig = [];
  for (const entry of candidate) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const rawField = String(obj.field ?? '').trim();
    const field = (rawField === 'titre_task' ? 'titre_element' : rawField) as SortCriterionField;
    if (!validSet.has(field) || seen.has(field)) continue;
    const direction: 'asc' | 'desc' = obj.direction === 'desc' ? 'desc' : 'asc';
    seen.add(field);
    cleaned.push({ field, direction });
  }
  if (cleaned.length === 0) {
    return cloneDefaultSortConfig();
  }

  // Migration transparente de l'ancienne configuration par défaut vers le nouveau défaut intégrant les 4 critères des Paramètres
  const legacyCheck = matchesLegacyDefaultSortRules(cleaned);
  if (legacyCheck.matched) {
    const upgraded = cloneDefaultSortConfig();
    if (legacyCheck.hasDureePrevue) {
      upgraded.push({ field: 'duree_prevue', direction: 'asc' });
    }
    return upgraded;
  }

  for (const def of DEFAULT_SORT_CONFIG) {
    if (!seen.has(def.field)) {
      seen.add(def.field);
      cleaned.push({ ...def });
    }
  }
  return cleaned;
}

export function isDefaultSortConfig(raw: unknown): boolean {
  const normalized = normalizeCustomSortConfig(raw);
  if (normalized.length < DEFAULT_SORT_CONFIG.length) return false;
  if (
    normalized.length >
    DEFAULT_SORT_CONFIG.length + OPTIONAL_TAIL_SORT_DEFAULTS.length
  ) {
    return false;
  }
  for (let i = 0; i < DEFAULT_SORT_CONFIG.length; i++) {
    if (
      normalized[i].field !== DEFAULT_SORT_CONFIG[i].field ||
      normalized[i].direction !== DEFAULT_SORT_CONFIG[i].direction
    ) {
      return false;
    }
  }
  const allowedTailDirections = new Map<SortCriterionField, 'asc' | 'desc'>(
    OPTIONAL_TAIL_SORT_DEFAULTS.map((r) => [r.field, r.direction])
  );
  const seenTailFields = new Set<SortCriterionField>();
  for (let j = DEFAULT_SORT_CONFIG.length; j < normalized.length; j++) {
    const rule = normalized[j];
    const expectedDir = allowedTailDirections.get(rule.field);
    if (!expectedDir || rule.direction !== expectedDir || seenTailFields.has(rule.field)) {
      return false;
    }
    seenTailFields.add(rule.field);
  }
  return true;
}

export function serializeCustomSortConfigParam(raw: unknown): string {
  if (raw === undefined || raw === null || raw === '') return '';
  const normalized = normalizeCustomSortConfig(raw);
  return JSON.stringify(normalized);
}

export function parseCustomSortConfigParam(raw: unknown): CustomSortConfig | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (Array.isArray(raw)) {
    return raw.length > 0 ? normalizeCustomSortConfig(raw) : undefined;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeCustomSortConfig(parsed);
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function getEffectiveElementOrder(
  element: AgendaElement,
  intraDayOrderMap?: Record<string, number>
): number | undefined {
  if (intraDayOrderMap) {
    const key = getElementIntraDayKey(element);
    const mapped = intraDayOrderMap[key];
    if (typeof mapped === 'number' && !Number.isNaN(mapped)) {
      return mapped;
    }
    if (element.isVirtualRecurrence) {
      const parentId = element.parent_element_id || Math.abs(element.id_element);
      const occIdx =
        typeof element.occurrence_index === 'number' && element.occurrence_index >= 2
          ? `:${Math.trunc(element.occurrence_index)}`
          : '';
      const altOccKey = `occ:${parentId}:${element.date_prevue || ''}${occIdx}`;
      const altMapped = intraDayOrderMap[altOccKey];
      if (typeof altMapped === 'number' && !Number.isNaN(altMapped)) {
        return altMapped;
      }
    }
  }
  if (element.isVirtualRecurrence) {
    return undefined;
  }
  return typeof element.ordre === 'number' && !Number.isNaN(element.ordre) ? element.ordre : undefined;
}

function isEtatsModuleEnabledForFiltering(
  refTables?: Partial<AgendaReferenceTables> | null,
  options?: {
    parametres?: Partial<Parametres> | null;
    enabledModules?: readonly string[] | null;
  }
): boolean {
  if (options?.parametres && options.parametres.enabled_modules !== undefined) {
    return isArchetypeModuleEnabled(options.parametres, 'etats_personnalises');
  }
  if (Array.isArray(options?.enabledModules)) {
    return normalizeEnabledModuleIds(options.enabledModules).includes('etats_personnalises');
  }
  return Array.isArray(refTables?.etats);
}

function findElementRefIndex(
  list: readonly RefTableItem[] | undefined,
  idVal: string | null | undefined,
  nomVal: string | null | undefined,
  kind?: 'statuts' | 'etats'
): number {
  if (!Array.isArray(list) || list.length === 0) return -1;
  const cleanId = typeof idVal === 'string' ? idVal.trim() : '';
  if (cleanId) {
    const byId = list.findIndex((it) => it && it.id === cleanId);
    if (byId !== -1) return byId;
  }
  const cleanNom = typeof nomVal === 'string' ? nomVal.trim().toLowerCase() : '';
  if (cleanNom) {
    const byNom = list.findIndex(
      (it) => it && (it.id.toLowerCase() === cleanNom || String(it.nom || '').trim().toLowerCase() === cleanNom)
    );
    if (byNom !== -1) return byNom;
  }
  if (kind === 'statuts') {
    const spec = getSystemLockedStatusSpec(nomVal) || getSystemLockedStatusSpec(idVal);
    if (spec) {
      const byCode = list.findIndex((it) => it && (it.systemCode === spec.systemCode || it.id === spec.id));
      if (byCode !== -1) return byCode;
    }
  }
  return -1;
}

/**
 * Calcule le poids de tri d'une priorité :
 * - Si l'utilisateur a défini un ordre personnalisé dans Paramètres (`customOrder === true`),
 *   le 1er élément en haut de la table reçoit le poids maximal (`N`), le 2e reçoit `N - 1`, ..., le dernier `1`
 *   (ainsi la règle par défaut `{ field: 'priorite', direction: 'desc' }` place l'élément #1 des Paramètres en tête).
 * - Sinon (ordre alphabétique par défaut non personnalisé), conserve la hiérarchie métier
 *   `Super Critique (4) > Urgent (3) > Important (2) > Normale (1)` et départage d'éventuelles priorités personnalisées
 *   selon leur position dans la table.
 */
export function getPrioritySortWeight(
  element: AgendaElement,
  refTables?: Partial<AgendaReferenceTables> | null
): number {
  if (!element) return 0;
  const priorites = refTables?.priorites;
  if (Array.isArray(priorites) && priorites.length > 0) {
    const idx = findElementRefIndex(priorites, element.prioriteId, element.priorite);
    if (isRefTableCustomOrdered(priorites)) {
      return idx !== -1 ? priorites.length - idx : 0;
    }
    if (idx !== -1) {
      const matched = priorites[idx];
      if (matched.systemCode === 'super_critique') return 4;
      if (matched.systemCode === 'urgent') return 3;
      if (matched.systemCode === 'important') return 2;
      if (matched.systemCode === 'normale') return 1;
      if (PRIORITY_WEIGHTS[matched.nom]) return PRIORITY_WEIGHTS[matched.nom];
      return (priorites.length - idx) / (priorites.length + 1);
    }
  }
  return PRIORITY_WEIGHTS[element.priorite] || 0;
}

export function compareElementsByRefTableCriterion(
  a: AgendaElement,
  b: AgendaElement,
  kind: 'statuts' | 'etats',
  refTables?: Partial<AgendaReferenceTables> | null,
  options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
): number {
  if (kind === 'etats') {
    if (!isEtatsModuleEnabledForFiltering(refTables, options)) return 0;
    const list = refTables?.etats;
    if (Array.isArray(list) && list.length > 0) {
      const idxA = findElementRefIndex(list, a.etatId, a.etat, 'etats');
      const idxB = findElementRefIndex(list, b.etatId, b.etat, 'etats');
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
    }
    const nomA = (a.etat || '').trim();
    const nomB = (b.etat || '').trim();
    if (nomA && !nomB) return -1;
    if (!nomA && nomB) return 1;
    return compareRefTableItemNamesAlphabetically(nomA, nomB);
  }
  const list = refTables?.[kind];
  if (Array.isArray(list) && list.length > 0) {
    const idxA = findElementRefIndex(list, a.statutId, a.statut, 'statuts');
    const idxB = findElementRefIndex(list, b.statutId, b.statut, 'statuts');
    if (idxA !== -1 && idxB !== -1) {
      return idxA - idxB;
    }
    if (idxA !== -1 && idxB === -1) return -1;
    if (idxA === -1 && idxB !== -1) return 1;
  }
  return compareRefTableItemNamesAlphabetically(a.statut || '', b.statut || '');
}

export function compareElementsByCategoriesCriterion(
  a: AgendaElement,
  b: AgendaElement,
  refTables?: Partial<AgendaReferenceTables> | null
): number {
  const idsA = getElementCategoryIds(a);
  const idsB = getElementCategoryIds(b);
  if (idsA.length === 0 && idsB.length === 0) return 0;
  if (idsA.length > 0 && idsB.length === 0) return -1;
  if (idsA.length === 0 && idsB.length > 0) return 1;

  const list = refTables?.categories;
  if (Array.isArray(list) && list.length > 0) {
    const resolveSortedRanks = (rawIds: string[]): number[] => {
      const ranks: number[] = [];
      for (const raw of rawIds) {
        const idx = findElementRefIndex(list, raw, raw);
        if (idx !== -1 && !ranks.includes(idx)) {
          ranks.push(idx);
        }
      }
      ranks.sort((x, y) => x - y);
      return ranks;
    };
    const ranksA = resolveSortedRanks(idsA);
    const ranksB = resolveSortedRanks(idsB);
    if (ranksA.length > 0 && ranksB.length === 0) return -1;
    if (ranksA.length === 0 && ranksB.length > 0) return 1;
    const minLen = Math.min(ranksA.length, ranksB.length);
    for (let k = 0; k < minLen; k++) {
      if (ranksA[k] !== ranksB[k]) {
        return ranksA[k] - ranksB[k];
      }
    }
    if (ranksA.length !== ranksB.length) {
      return ranksA.length - ranksB.length;
    }
  }
  return compareRefTableItemNamesAlphabetically(idsA.join(','), idsB.join(','));
}

const PERIODICITY_UNIT_SORT_RANK: Record<string, number> = {
  aucune: 0,
  jour: 1,
  semaine: 2,
  mois: 3,
  annee: 4,
};

/**
 * Classe deux éléments selon le critère « Périodicité (Unité puis fréquence) » :
 * 1. Éléments ponctuels (sans périodicité) en tête (`rank = 0`), puis `Jour` (1) < `Semaine` (2) < `Mois` (3) < `Année` (4).
 * 2. À unité égale, fréquence normalisée `frequency / interval` décroissante
 *    (ex. `3x/semaine` = 3 avant `2x/semaine` = 2 avant `1x/semaine` = 1 ;
 *     `1x/mois` = 1 avant `tous les 2 mois` = 0.5).
 */
export function compareElementsByPeriodicityUnitAndFrequency(
  a: AgendaElement,
  b: AgendaElement,
  refTables?: Partial<AgendaReferenceTables> | null
): number {
  const specA = resolveEffectiveRecurrenceSpec(a, refTables);
  const specB = resolveEffectiveRecurrenceSpec(b, refTables);

  const unitA = specA.isRecurring ? specA.unit : 'aucune';
  const unitB = specB.isRecurring ? specB.unit : 'aucune';

  const rankA = PERIODICITY_UNIT_SORT_RANK[unitA] ?? 0;
  const rankB = PERIODICITY_UNIT_SORT_RANK[unitB] ?? 0;
  if (rankA !== rankB) {
    return rankA - rankB;
  }

  if (!specA.isRecurring && !specB.isRecurring) {
    return 0;
  }

  const safeIntervalA = Math.max(1, specA.interval);
  const safeIntervalB = Math.max(1, specB.interval);
  const effFreqA = computeEffectiveRecurrenceFrequencyPerCycle(specA);
  const effFreqB = computeEffectiveRecurrenceFrequencyPerCycle(specB);

  const normFreqA = effFreqA / safeIntervalA;
  const normFreqB = effFreqB / safeIntervalB;
  if (Math.abs(normFreqA - normFreqB) > 1e-9) {
    return normFreqB - normFreqA;
  }

  if (safeIntervalA !== safeIntervalB) {
    return safeIntervalA - safeIntervalB;
  }
  if (Math.abs(effFreqA - effFreqB) > 1e-9) {
    return effFreqB - effFreqA;
  }
  if (specA.frequency !== specB.frequency) {
    return specB.frequency - specA.frequency;
  }
  return 0;
}

function compareElementsByRule(
  a: AgendaElement,
  b: AgendaElement,
  rule: SortRule,
  isPrimaryRule: boolean,
  intraDayOrderMap?: Record<string, number>,
  refTables?: Partial<AgendaReferenceTables> | null,
  todayIso?: string
): number {
  const mult = rule.direction === 'desc' ? -1 : 1;
  let cmp = 0;
  switch (rule.field) {
    case 'ordre': {
      const ordA = getEffectiveElementOrder(a, intraDayOrderMap);
      const ordB = getEffectiveElementOrder(b, intraDayOrderMap);
      const hasA = ordA !== undefined;
      const hasB = ordB !== undefined;
      if (hasA && hasB) {
        cmp = (ordA as number) - (ordB as number);
      } else if (hasA || hasB) {
        if (isPrimaryRule) {
          const va = hasA ? (ordA as number) : Number.MAX_SAFE_INTEGER;
          const vb = hasB ? (ordB as number) : Number.MAX_SAFE_INTEGER;
          cmp = va - vb;
        } else if ((a.date_prevue || '') === (b.date_prevue || '')) {
          const fallbackOrd = rule.direction === 'desc' ? Number.MIN_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
          const va = hasA ? (ordA as number) : fallbackOrd;
          const vb = hasB ? (ordB as number) : fallbackOrd;
          cmp = va - vb;
        }
      }
      break;
    }
    case 'date_prevue':
      cmp = (a.date_prevue || '').localeCompare(b.date_prevue || '');
      break;
    case 'prochaine_occurrence': {
      const refIso = todayIso || formatDateISO(new Date());
      const nextA = computeNextActiveOccurrenceIso(a, refIso, { refTables });
      const nextB = computeNextActiveOccurrenceIso(b, refIso, { refTables });
      cmp = (nextA || '').localeCompare(nextB || '');
      break;
    }
    case 'periodicite_unite_frequence':
      cmp = compareElementsByPeriodicityUnitAndFrequency(a, b, refTables);
      break;
    case 'priorite': {
      const wA = getPrioritySortWeight(a, refTables);
      const wB = getPrioritySortWeight(b, refTables);
      cmp = wA - wB;
      break;
    }
    case 'statut':
      cmp = compareElementsByRefTableCriterion(a, b, 'statuts', refTables);
      break;
    case 'categorie':
      cmp = compareElementsByCategoriesCriterion(a, b, refTables);
      break;
    case 'titre_element':
      cmp = (a.titre_element || '').localeCompare(b.titre_element || '', 'fr', { sensitivity: 'base', numeric: true });
      break;
    case 'desc':
      cmp = (a.desc || '').localeCompare(b.desc || '', 'fr', { sensitivity: 'base' });
      break;
    case 'notes':
      cmp = (a.notes || '').localeCompare(b.notes || '', 'fr', { sensitivity: 'base' });
      break;
    case 'duree_prevue':
      cmp = (a.duree_prevue || 0) - (b.duree_prevue || 0);
      break;
    default:
      cmp = 0;
  }
  return cmp === 0 ? 0 : cmp * mult;
}

export function sortElements(
  elements: AgendaElement[],
  sortConfig?: CustomSortConfig,
  intraDayOrderMap?: Record<string, number>,
  refTables?: Partial<AgendaReferenceTables> | null
): AgendaElement[] {
  const deduped = deduplicateElements(elements);
  const normalizedInput =
    sortConfig && sortConfig.length > 0 ? normalizeCustomSortConfig(sortConfig) : DEFAULT_SORT_CONFIG;
  const effectiveRules: SortRule[] = [];
  const seenFields = new Set<SortCriterionField>();
  const primaryField = normalizedInput[0].field;
  const todayIso = formatDateISO(new Date());

  for (const r of normalizedInput) {
    if (!seenFields.has(r.field)) {
      effectiveRules.push(r);
      seenFields.add(r.field);
    }
  }
  for (const r of DEFAULT_SORT_CONFIG) {
    if (!seenFields.has(r.field)) {
      effectiveRules.push(r);
      seenFields.add(r.field);
    }
  }

  return [...deduped].sort((a, b) => {
    const aIsNew = getEffectiveStatusSystemCode(a, refTables ?? undefined) === 'nouveau' ? 0 : 1;
    const bIsNew = getEffectiveStatusSystemCode(b, refTables ?? undefined) === 'nouveau' ? 0 : 1;
    if (aIsNew !== bIsNew) return aIsNew - bIsNew;

    for (let i = 0; i < effectiveRules.length; i++) {
      const rule = effectiveRules[i];
      const diff = compareElementsByRule(
        a,
        b,
        rule,
        i === 0 && rule.field === primaryField,
        intraDayOrderMap,
        refTables,
        todayIso
      );
      if (diff !== 0) return diff;
    }
    return 0;
  });
}

/**
 * Normalise un titre d'élément pour comparaison des doublons potentiels
 * (comparaison insensible aux espaces superflus en début/fin et insensible à la casse).
 */
export function normalizeDuplicateTitleKey(title: string | null | undefined): string {
  return String(title || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Identifie l'ensemble des clés de titres de doublons potentiels parmi une liste d'éléments,
 * répondant simultanément aux trois conditions :
 * 1. L'élément n'est pas une occurrence générée d'un élément récurrent.
 * 2. L'élément n'est pas terminé.
 * 3. Au moins une autre élément (non terminée et non occurrence) possède exactement le même titre.
 */
export function findDuplicateElementTitleKeys(
  allElements: AgendaElement[],
  refTables?: Partial<AgendaReferenceTables>
): Set<string> {
  const counts = new Map<string, number>();
  for (const t of allElements || []) {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0) || t.isTrash) continue;
    const statusCode = getEffectiveStatusSystemCode(t, refTables);
    if (statusCode === 'termine' || t.statut === 'Terminé' || statusCode === 'supprime' || t.statut === 'Supprimé') {
      continue;
    }
    const key = normalizeDuplicateTitleKey(t.titre_element);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const duplicateKeys = new Set<string>();
  counts.forEach((count, key) => {
    if (count > 1) {
      duplicateKeys.add(key);
    }
  });
  return duplicateKeys;
}

/**
 * Filtre les éléments pour isoler uniquement les doublons potentiels.
 */
export function filterDuplicateElements(
  elements: AgendaElement[],
  poolOrRefTables?: AgendaElement[] | Partial<AgendaReferenceTables>,
  maybeRefTables?: Partial<AgendaReferenceTables>
): AgendaElement[] {
  const allElementsPool = Array.isArray(poolOrRefTables) ? poolOrRefTables : elements;
  const refTables = Array.isArray(poolOrRefTables) ? maybeRefTables : poolOrRefTables;
  const duplicateKeys = findDuplicateElementTitleKeys(allElementsPool, refTables);
  if (duplicateKeys.size === 0) return [];
  return (elements || []).filter((t) => {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0) || t.isTrash) return false;
    const statusCode = getEffectiveStatusSystemCode(t, refTables);
    if (statusCode === 'termine' || t.statut === 'Terminé' || statusCode === 'supprime' || t.statut === 'Supprimé') {
      return false;
    }
    const key = normalizeDuplicateTitleKey(t.titre_element);
    return duplicateKeys.has(key);
  });
}

/**
 * Moteur de filtrage complet des éléments (tous les statuts, toutes les catégories,
 * toutes les priorités, toutes les périodicités, filtre par personne et filtre par catégorie).
 */
export function filterElements(
  elements: AgendaElement[],
  filterKey: string,
  todayStr: string,
  hideCompleted: boolean = false,
  filterPersonId: number | null = null,
  filterCategoryId: string | null = null,
  refTables?: Partial<AgendaReferenceTables>,
  options?: {
    includeTrashed?: boolean;
    allElements?: AgendaElement[];
    filterEtatId?: string | null;
    etatId?: string | null;
    filter_etats?: string[] | null;
    parametres?: Partial<Parametres> | null;
    enabledModules?: readonly string[] | null;
  }
): AgendaElement[] {
  const selectedStatFilterItem =
    filterKey && filterKey.startsWith('statId:')
      ? refTables?.statuts?.find((it) => it.id === filterKey.slice(7))
      : undefined;
  const isDeletedFilter =
    filterKey === 'supprimees' ||
    filterKey === 'statut_supprime' ||
    filterKey === 'statut_supprimé' ||
    filterKey === 'statId:stat_supprime' ||
    selectedStatFilterItem?.systemCode === 'supprime';
  const isCompletedFilter =
    filterKey === 'terminees' ||
    filterKey === 'statut_termine' ||
    filterKey === 'statut_terminé' ||
    filterKey === 'statId:stat_termine' ||
    selectedStatFilterItem?.systemCode === 'termine';
  const isDuplicateFilter = filterKey === 'doublons';
  const duplicatePool = options?.allElements && options.allElements.length > 0 ? options.allElements : elements;
  const duplicateTitleKeys = isDuplicateFilter ? findDuplicateElementTitleKeys(duplicatePool, refTables) : null;
  const normCatFilter = typeof filterCategoryId === 'string' ? filterCategoryId.trim() : '';
  const etatsEnabled = isEtatsModuleEnabledForFiltering(refTables, options);
  const rawEtatFilter = options?.filterEtatId ?? options?.etatId ?? null;
  const normEtatFilter = typeof rawEtatFilter === 'string' ? rawEtatFilter.trim() : '';
  const rawFilterEtats = Array.isArray(options?.filter_etats)
    ? options.filter_etats.map((v) => String(v || '').trim()).filter(Boolean)
    : [];

  const matchesSingleEtat = (t: AgendaElement, targetId: string): boolean => {
    const clean = targetId.trim();
    if (!clean || clean === 'all') return true;
    const etatItem = resolveRefItemForElement(refTables, 'etats', t);
    const effId = etatItem?.id || (typeof t.etatId === 'string' ? t.etatId.trim() : '');
    const effNom = etatItem?.nom || (typeof t.etat === 'string' ? t.etat.trim() : '');
    if (clean === '__none__') return !effId && !effNom;
    const targetItem = refTables?.etats?.find((it) => it.id === clean);
    return effId === clean || t.etatId === clean || Boolean(targetItem && t.etat === targetItem.nom);
  };

  return elements.filter((t) => {
    const statusCode = getEffectiveStatusSystemCode(t, refTables);
    if (isDeletedFilter) {
      return statusCode === 'supprime' || Boolean(t.isTrash);
    }
    if ((statusCode === 'supprime' || t.isTrash) && !options?.includeTrashed) {
      return false;
    }
    if (hideCompleted && statusCode === 'termine' && !isCompletedFilter) {
      return false;
    }

    if (isDuplicateFilter) {
      if (t.isVirtualRecurrence || !(t.id_element > 0) || t.isTrash || statusCode === 'termine' || t.statut === 'Terminé') {
        return false;
      }
      const key = normalizeDuplicateTitleKey(t.titre_element);
      if (!duplicateTitleKeys?.has(key)) return false;
    }

    if (filterPersonId !== null && filterPersonId !== undefined) {
      const matchPerson =
        t.id_responsable === filterPersonId ||
        t.id_demandeur === filterPersonId ||
        t.id_executant === filterPersonId ||
        t.id_fournisseur === filterPersonId ||
        t.id_sous_traitant === filterPersonId;
      if (!matchPerson) return false;
    }

    if (normCatFilter && normCatFilter !== 'all') {
      const catIds = getElementCategoryIds(t);
      if (normCatFilter === '__none__') {
        if (catIds.length > 0) return false;
      } else if (!catIds.includes(normCatFilter)) {
        return false;
      }
    }

    if (etatsEnabled && normEtatFilter && normEtatFilter !== 'all') {
      if (!matchesSingleEtat(t, normEtatFilter)) return false;
    }
    if (etatsEnabled && rawFilterEtats.length > 0) {
      if (!rawFilterEtats.some((id) => matchesSingleEtat(t, id))) return false;
    }

    if (filterKey && filterKey.startsWith('catId:')) {
      const targetCat = filterKey.slice(6);
      const catIds = getElementCategoryIds(t);
      if (targetCat === '__none__') return catIds.length === 0;
      return catIds.includes(targetCat);
    }
    if (filterKey && filterKey.startsWith('prioId:')) {
      const targetId = filterKey.slice(7);
      const item = refTables?.priorites?.find((it) => it.id === targetId);
      return t.prioriteId === targetId || Boolean(item && t.priorite === item.nom);
    }
    if (filterKey && filterKey.startsWith('statId:')) {
      const targetId = filterKey.slice(7);
      const item = refTables?.statuts?.find((it) => it.id === targetId);
      const targetSpec = getSystemLockedStatusSpec(item || targetId);
      return (
        t.statutId === targetId ||
        Boolean(item && t.statut === item.nom) ||
        Boolean(targetSpec && statusCode === targetSpec.systemCode)
      );
    }
    if (filterKey && (filterKey.startsWith('etat:') || filterKey.startsWith('etatId:'))) {
      if (!etatsEnabled) return true;
      const targetId = filterKey.startsWith('etatId:') ? filterKey.slice(7) : filterKey.slice(5);
      return matchesSingleEtat(t, targetId);
    }

    switch (filterKey) {
      case 'toutes':
      case 'doublons':
        return true;
      case 'actives':
        return statusCode !== 'termine';
      case 'en_retard':
        return statusCode !== 'termine' && Boolean(t.date_prevue) && t.date_prevue < todayStr;
      case 'selectionnees':
        return !!t.selection;
      case 'recurrentes':
        return isElementEffectivelyRecurring(t, refTables);
      case 'uniques':
      case 'unit:aucune':
        return !isElementEffectivelyRecurring(t, refTables);
      case 'avec_medias':
        return (Array.isArray(t.medias) && t.medias.length > 0) || Boolean(t.photo && t.photo.trim());
      case 'actuelle':
        return t.date_prevue === todayStr;
      case 'cette_semaine': {
        const [y, m, d] = todayStr.split('-').map(Number);
        const now = new Date(y, m - 1, d);
        const dayOfWeek = now.getDay();
        const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        const monday = new Date(now);
        monday.setDate(now.getDate() + mondayOffset);
        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);
        const startStr = formatDateISO(monday);
        const endStr = formatDateISO(sunday);
        return t.date_prevue >= startStr && t.date_prevue <= endStr;
      }
      case 'ce_mois': {
        const monthPrefix = (todayStr || '').slice(0, 7);
        return Boolean(monthPrefix) && (t.date_prevue || '').startsWith(monthPrefix);
      }
      case 'cette_annee': {
        const yearPrefix = (todayStr || '').slice(0, 4);
        return Boolean(yearPrefix) && (t.date_prevue || '').startsWith(`${yearPrefix}-`);
      }
      case 'passe':
        return Boolean(t.date_prevue) && t.date_prevue < todayStr;
      case 'futur':
        return Boolean(t.date_prevue) && t.date_prevue > todayStr;

      case 'statut_nouveau':
        return statusCode === 'nouveau';
      case 'statut_active':
      case 'statut_activé':
        return statusCode === 'active';
      case 'statut_en_attente':
        return statusCode === 'en_attente';
      case 'statut_blocage':
      case 'statut_bloqué':
      case 'statut_bloque':
        return statusCode === 'blocage';
      case 'statut_reporte':
      case 'statut_reporté':
        return statusCode === 'reporte';
      case 'terminees':
      case 'statut_termine':
      case 'statut_terminé':
        return statusCode === 'termine';

      case 'super_critique':
        return getEffectivePrioritySystemCode(t, refTables) === 'super_critique';
      case 'critique':
        return isElementCritique(t, todayStr, refTables);
      case 'urgent':
        return getEffectivePrioritySystemCode(t, refTables) === 'urgent';
      case 'important':
        return getEffectivePrioritySystemCode(t, refTables) === 'important';
      case 'normale':
        return getEffectivePrioritySystemCode(t, refTables) === 'normale';

      case 'unit:jour':
        return resolveEffectiveRecurrenceSpec(t, refTables).unit === 'jour';
      case 'unit:semaine':
        return resolveEffectiveRecurrenceSpec(t, refTables).unit === 'semaine';
      case 'unit:mois':
        return resolveEffectiveRecurrenceSpec(t, refTables).unit === 'mois';
      case 'unit:annee':
        return resolveEffectiveRecurrenceSpec(t, refTables).unit === 'annee';

      default:
        return true;
    }
  });
}

export interface UnifiedFilterOptions {
  filterKey?: string;
  todayStr: string;
  hideCompleted?: boolean;
  hideRecurrences?: boolean;
  filterPersonId?: number | null;
  filterCategoryId?: string | null;
  filterEtatId?: string | null;
  etatId?: string | null;
  filter_etats?: string[] | null;
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
  multiCriteriaFilter?: MultiCriteriaFilterState | null;
  refTables?: Partial<AgendaReferenceTables>;
  personnes?: Personne[];
  regexFilter?: string;
  searchQuery?: string;
  searchIsRegex?: boolean;
  isolateSearchMatches?: boolean;
  onSearchMatchesResolved?: (info: ResolvedSearchMatchesInfo) => void;
  allElements?: AgendaElement[];
  personNameResolver?: (id?: number | null) => string;
  categoryNameResolver?: (id?: string | null) => string;
}

export interface ResolvedSearchMatchesInfo {
  isActive: boolean;
  directMatchRealIds: Set<number>;
  directMatchKeys: Set<string>;
  ancestorBranchRealIds: Set<number>;
  hasSyntaxAnomaly: boolean;
  syntaxWarning: string;
}

export interface RegexValidationResult {
  pattern: string;
  isActive: boolean;
  isValid: boolean;
  regex: RegExp | null;
  errorMessage: string;
}

export function validateRegexFilterPattern(rawPattern: unknown): RegexValidationResult {
  if (rawPattern instanceof RegExp) {
    const src = rawPattern.source.trim();
    if (!src || src === '(?:)') {
      return { pattern: '', isActive: false, isValid: true, regex: null, errorMessage: '' };
    }
    const safeFlags = rawPattern.flags.replace(/[gy]/g, '') || 'i';
    const flagsWithI = safeFlags.includes('i') ? safeFlags : `${safeFlags}i`;
    return {
      pattern: src,
      isActive: true,
      isValid: true,
      regex: new RegExp(src, flagsWithI),
      errorMessage: '',
    };
  }
  const pattern = typeof rawPattern === 'string' ? rawPattern.trim() : '';
  if (!pattern) {
    return { pattern: '', isActive: false, isValid: true, regex: null, errorMessage: '' };
  }
  try {
    const regex = new RegExp(pattern, 'i');
    return { pattern, isActive: true, isValid: true, regex, errorMessage: '' };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Syntaxe invalide';
    return {
      pattern,
      isActive: true,
      isValid: false,
      regex: null,
      errorMessage: `Expression régulière invalide : vérifiez la syntaxe saisie (${detail}).`,
    };
  }
}

export type BooleanSearchTokenType = 'LPAREN' | 'RPAREN' | 'AND' | 'OR' | 'NOT' | 'TERM';

export interface BooleanSearchToken {
  type: BooleanSearchTokenType;
  value: string;
  quoted: boolean;
  raw: string;
}

export type BooleanSearchAstNode =
  | { type: 'TERM'; value: string; normalizedValue: string; quoted: boolean }
  | { type: 'NOT'; operand: BooleanSearchAstNode }
  | { type: 'AND'; left: BooleanSearchAstNode; right: BooleanSearchAstNode }
  | { type: 'OR'; left: BooleanSearchAstNode; right: BooleanSearchAstNode };

export interface ParsedBooleanSearchQuery {
  rawQuery: string;
  isActive: boolean;
  tokens: BooleanSearchToken[];
  ast: BooleanSearchAstNode | null;
  hasSyntaxAnomaly: boolean;
  anomalies: string[];
  syntaxWarning: string;
}

export function tokenizeBooleanSearchQuery(rawQuery: unknown): {
  tokens: BooleanSearchToken[];
  anomalies: string[];
} {
  const src = typeof rawQuery === 'string' ? rawQuery : '';
  const tokens: BooleanSearchToken[] = [];
  const anomalies: string[] = [];
  const len = src.length;
  let i = 0;

  while (i < len) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', quoted: false, raw: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', quoted: false, raw: ')' });
      i++;
      continue;
    }
    if (ch === '"') {
      i++;
      let buf = '';
      let closed = false;
      while (i < len) {
        if (src[i] === '\\' && i + 1 < len && (src[i + 1] === '"' || src[i + 1] === '\\')) {
          buf += src[i + 1];
          i += 2;
          continue;
        }
        if (src[i] === '"') {
          closed = true;
          i++;
          break;
        }
        buf += src[i];
        i++;
      }
      if (!closed) {
        anomalies.push('Guillemet fermant manquant.');
      }
      if (buf.length > 0) {
        tokens.push({ type: 'TERM', value: buf, quoted: true, raw: `"${buf}"` });
      } else {
        anomalies.push('Expression entre guillemets vide ignorée.');
      }
      continue;
    }

    let word = '';
    while (i < len && !/\s/.test(src[i]) && src[i] !== '(' && src[i] !== ')' && src[i] !== '"') {
      word += src[i];
      i++;
    }
    if (!word) continue;
    const upper = word.toUpperCase();
    if (upper === 'ET') {
      tokens.push({ type: 'AND', value: 'ET', quoted: false, raw: word });
    } else if (upper === 'OU') {
      tokens.push({ type: 'OR', value: 'OU', quoted: false, raw: word });
    } else if (upper === 'NON') {
      tokens.push({ type: 'NOT', value: 'NON', quoted: false, raw: word });
    } else {
      tokens.push({ type: 'TERM', value: word, quoted: false, raw: word });
    }
  }

  return { tokens, anomalies };
}

export function parseBooleanSearchQuery(rawQuery: unknown): ParsedBooleanSearchQuery {
  const cleanRaw = typeof rawQuery === 'string' ? rawQuery : '';
  if (!cleanRaw.trim()) {
    return {
      rawQuery: '',
      isActive: false,
      tokens: [],
      ast: null,
      hasSyntaxAnomaly: false,
      anomalies: [],
      syntaxWarning: '',
    };
  }

  const { tokens, anomalies: lexAnomalies } = tokenizeBooleanSearchQuery(cleanRaw);
  const anomalies: string[] = [...lexAnomalies];
  let cursor = 0;

  const peek = (): BooleanSearchToken | undefined => tokens[cursor];
  const consume = (): BooleanSearchToken | undefined => tokens[cursor++];

  const addAnomaly = (msg: string) => {
    if (!anomalies.includes(msg)) {
      anomalies.push(msg);
    }
  };

  const parseOrExpr = (): BooleanSearchAstNode | null => {
    let left = parseAndExpr();
    while (peek()?.type === 'OR') {
      consume();
      while (peek()?.type === 'OR' || peek()?.type === 'AND') {
        const dup = consume();
        addAnomaly(`Double opérateur logique (${dup?.raw || 'OU'}) ignoré.`);
      }
      const right = parseAndExpr();
      if (!left && !right) {
        addAnomaly('Opérateur OU sans opérande ignoré.');
        continue;
      }
      if (!left) {
        addAnomaly('Opérateur OU en début d’expression ignoré.');
        left = right;
        continue;
      }
      if (!right) {
        addAnomaly('Opérateur OU en fin d’expression ignoré.');
        break;
      }
      left = { type: 'OR', left, right };
    }
    return left;
  };

  const parseAndExpr = (): BooleanSearchAstNode | null => {
    let left = parseNotExpr();
    while (peek() && peek()!.type !== 'OR' && peek()!.type !== 'RPAREN') {
      if (peek()!.type === 'AND') {
        consume();
        if (!left) {
          addAnomaly('Opérateur ET en début d’expression ignoré.');
        }
        if (peek()?.type === 'OR') {
          addAnomaly('Double opérateur logique (ET OU) corrigé.');
          break;
        }
        while (peek()?.type === 'AND') {
          consume();
          addAnomaly('Double opérateur ET ignoré.');
        }
        const right = parseNotExpr();
        if (!right) {
          addAnomaly('Opérateur ET en fin d’expression ignoré.');
          break;
        }
        left = left ? { type: 'AND', left, right } : right;
      } else {
        const right = parseNotExpr();
        if (!right) break;
        left = left ? { type: 'AND', left, right } : right;
      }
    }
    return left;
  };

  const parseNotExpr = (): BooleanSearchAstNode | null => {
    if (peek()?.type === 'NOT') {
      consume();
      const operand = parseNotExpr();
      if (!operand) {
        addAnomaly('Opérateur NON sans terme associé ignoré.');
        return null;
      }
      return { type: 'NOT', operand };
    }
    return parsePrimary();
  };

  const parsePrimary = (): BooleanSearchAstNode | null => {
    const tok = peek();
    if (!tok) return null;
    if (tok.type === 'TERM') {
      consume();
      return {
        type: 'TERM',
        value: tok.value,
        normalizedValue: tok.value.toLowerCase(),
        quoted: tok.quoted,
      };
    }
    if (tok.type === 'LPAREN') {
      consume();
      const inner = parseOrExpr();
      if (peek()?.type === 'RPAREN') {
        consume();
      } else {
        addAnomaly('Parenthèse ouvrante non fermée.');
      }
      if (!inner) {
        addAnomaly('Groupe de parenthèses vide ignoré.');
        return null;
      }
      return inner;
    }
    if (tok.type === 'AND' || tok.type === 'OR') {
      consume();
      addAnomaly(`Opérateur ${tok.value} en début de groupe ignoré.`);
      return parseNotExpr();
    }
    return null;
  };

  let rootAst: BooleanSearchAstNode | null = null;
  while (cursor < tokens.length) {
    if (peek()?.type === 'RPAREN') {
      consume();
      addAnomaly('Parenthèse fermante surnuméraire ignorée.');
      continue;
    }
    const part = parseOrExpr();
    if (part) {
      rootAst = rootAst ? { type: 'AND', left: rootAst, right: part } : part;
    }
  }

  return {
    rawQuery: cleanRaw,
    isActive: true,
    tokens,
    ast: rootAst,
    hasSyntaxAnomaly: anomalies.length > 0,
    anomalies,
    syntaxWarning: anomalies.join(' '),
  };
}

export function evaluateBooleanSearchAst(
  ast: BooleanSearchAstNode | null,
  corpusText: string
): boolean {
  if (!ast) return true;
  const hay = (corpusText || '').toLowerCase();
  const evalNode = (node: BooleanSearchAstNode): boolean => {
    switch (node.type) {
      case 'TERM':
        return node.normalizedValue.length === 0 ? true : hay.includes(node.normalizedValue);
      case 'NOT':
        return !evalNode(node.operand);
      case 'AND':
        return evalNode(node.left) && evalNode(node.right);
      case 'OR':
        return evalNode(node.left) || evalNode(node.right);
    }
  };
  return evalNode(ast);
}

export function evaluateTextFilterQuery(
  corpusText: string,
  rawQuery: string,
  options?: { isRegex?: boolean }
): boolean {
  const q = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  if (!q) return true;
  if (options?.isRegex) {
    const rx = validateRegexFilterPattern(q);
    if (!rx.isValid || !rx.regex) return true;
    return rx.regex.test(corpusText || '');
  }
  const parsed = parseBooleanSearchQuery(q);
  if (!parsed.isActive || !parsed.ast) return true;
  return evaluateBooleanSearchAst(parsed.ast, corpusText || '');
}

export interface ExpandedElementCorpusOptions {
  todayStr?: string;
  refTables?: Partial<AgendaReferenceTables>;
  personnes?: Personne[];
  personNameResolver?: (id?: number | null) => string;
  categoryNameResolver?: (id?: string | null) => string;
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
}

/**
 * Construit le corpus textuel complet d'un élément pour la recherche par mots-clés et la recherche avancée Regex :
 * - inclut l'intégralité des propriétés directes de l'objet élément (identifiants, titres, descriptions, notes, dates ISO + JJ/MM/AAAA + longue, valeurs numériques, codes, médias nommés, propriétés additionnelles),
 * - résout et joint les libellés textuels de toutes les tables liées :
 *   - nom complet (NOM Prénom, Prénom NOM, entreprise, fonction, rôle, département, email, téléphone) des personnes associées,
 *   - libellé du statut (et alias rétrocompatibles Active/Blocage),
 *   - libellé de l'état personnalisé lorsque le module est actif,
 *   - libellé de la priorité (statique et dynamique ex. Critique),
 *   - libellé de la catégorie (ou « Sans catégorie »),
 *   - libellé de la périodicité.
 */
export function buildExpandedElementSearchCorpus(
  element: AgendaElement,
  options: ExpandedElementCorpusOptions = {}
): string {
  if (!element || typeof element !== 'object') return '';
  const parts: string[] = [];
  const pushVal = (v: unknown) => {
    if (v === null || v === undefined) return;
    const s = String(v).trim();
    if (!s || s.startsWith('data:')) return;
    parts.push(s);
  };

  const hasExplicitEtatsCtx =
    options.refTables !== undefined || options.parametres !== undefined || options.enabledModules !== undefined;
  const etatsCorpusEnabled = hasExplicitEtatsCtx
    ? isEtatsModuleEnabledForFiltering(options.refTables, options)
    : true;

  // 1. Propriétés directes de l'objet élément (y compris champs numériques, dates et champs additionnels)
  if (typeof element.id_element === 'number' && Number.isFinite(element.id_element)) {
    pushVal(element.id_element);
    pushVal(`#${element.id_element}`);
  }
  pushVal(element.titre_element);
  const displayTitle = formatElementDisplayTitle(element);
  if (displayTitle && displayTitle !== element.titre_element) {
    pushVal(displayTitle);
  }
  pushVal(element.desc);
  pushVal(element.notes);
  pushVal(element.priorite);
  pushVal(element.prioriteId);
  pushVal(element.statut);
  pushVal(element.statutId);
  const statusSpec = getSystemLockedStatusSpec(element.statut) || getSystemLockedStatusSpec(element.statutId);
  if (statusSpec) {
    pushVal(statusSpec.nom);
    if (statusSpec.systemCode === 'active') pushVal('Active');
    if (statusSpec.systemCode === 'blocage') pushVal('Blocage');
  }
  if (etatsCorpusEnabled) {
    pushVal(element.etat);
    pushVal(element.etatId);
  }
  if (element.recurrence_unit) pushVal(element.recurrence_unit);
  pushVal(element.categorieId);
  pushVal(element.duree_prevue);
  pushVal(element.duree_reelle);
  if (element.parentId !== null && element.parentId !== undefined) pushVal(element.parentId);
  if (element.id_element_parent !== null && element.id_element_parent !== undefined) pushVal(element.id_element_parent);
  if (element.ordre !== undefined) pushVal(element.ordre);

  const pushDateFormats = (isoVal?: unknown) => {
    if (typeof isoVal !== 'string') return;
    const clean = isoVal.trim();
    if (!clean) return;
    pushVal(clean);
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      pushVal(formatDateFR(clean));
      pushVal(formatDateLongFR(clean));
    }
  };
  pushDateFormats(element.date_prevue);
  pushDateFormats(element.date_exception_source);

  if (Array.isArray(element.medias)) {
    for (const m of element.medias) {
      if (m && typeof m === 'object') {
        const mediaObj = m as unknown as Record<string, unknown>;
        pushVal(m.name);
        pushVal(mediaObj.nom);
        pushVal(mediaObj.fileName);
        pushVal(mediaObj.label);
        pushVal(m.mimeType);
        pushVal(mediaObj.type);
        pushVal(m.kind);
      } else if (typeof m === 'string') {
        pushVal(m);
      }
    }
  }

  const handledKeys = new Set<string>([
    'id_element',
    'titre_element',
    'desc',
    'notes',
    'priorite',
    'prioriteId',
    'statut',
    'statutId',
    'etat',
    'etatId',
    'categorieId',
    'categoryIds',
    'duree_prevue',
    'duree_reelle',
    'parentId',
    'id_element_parent',
    'ordre',
    'date_prevue',
    'date_exception_source',
    'photo',
    'medias',
  ]);
  for (const [key, val] of Object.entries(element as unknown as Record<string, unknown>)) {
    if (handledKeys.has(key)) continue;
    if (typeof val === 'string') {
      if (/^\d{4}-\d{2}-\d{2}/.test(val.trim())) {
        pushDateFormats(val.trim().slice(0, 10));
      }
      pushVal(val);
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      pushVal(val);
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string') {
          if (/^\d{4}-\d{2}-\d{2}/.test(item.trim())) {
            pushDateFormats(item.trim().slice(0, 10));
          }
          pushVal(item);
        } else if (typeof item === 'number' && Number.isFinite(item)) {
          pushVal(item);
        } else if (item && typeof item === 'object') {
          const sub = item as Record<string, unknown>;
          pushVal(sub.nom ?? sub.name ?? sub.label ?? sub.titre ?? '');
        }
      }
    }
  }

  // 2. Données liées (jointures vers les tables de référence et personnes)
  const refs = options.refTables;
  const elementCatIds = getElementCategoryIds(element);
  if (refs) {
    const statItem = resolveRefItemForElement(refs, 'statuts', element);
    if (statItem) pushVal(statItem.nom);
    if (etatsCorpusEnabled) {
      const etatItem = resolveRefItemForElement(refs, 'etats', element);
      if (etatItem) pushVal(etatItem.nom);
    }

    const prioItem = resolveRefItemForElement(refs, 'priorites', element);
    if (prioItem) pushVal(prioItem.nom);

    pushVal(formatRecurrenceHumanSummary(element, refs));
    const effUnit = resolveEffectiveRecurrenceSpec(element, refs).unit;
    pushVal(
      effUnit === 'jour'
        ? 'Jour'
        : effUnit === 'semaine'
        ? 'Semaine'
        : effUnit === 'mois'
        ? 'Mois'
        : effUnit === 'annee'
        ? 'Année'
        : 'Ponctuel'
    );

    if (elementCatIds.length === 0) {
      pushVal('Sans catégorie');
    } else {
      for (const cid of elementCatIds) {
        pushVal(cid);
        const catItem = refs.categories?.find((c) => c.id === cid);
        if (catItem) pushVal(catItem.nom);
      }
    }
  } else {
    pushVal(formatRecurrenceHumanSummary(element, undefined));
    const effUnit = resolveEffectiveRecurrenceSpec(element, undefined).unit;
    pushVal(
      effUnit === 'jour'
        ? 'Jour'
        : effUnit === 'semaine'
        ? 'Semaine'
        : effUnit === 'mois'
        ? 'Mois'
        : effUnit === 'annee'
        ? 'Année'
        : 'Ponctuel'
    );
    if (elementCatIds.length === 0) {
      pushVal('Sans catégorie');
    }
  }

  if (options.categoryNameResolver) {
    for (const cid of elementCatIds) {
      pushVal(options.categoryNameResolver(cid));
    }
  }

  const effectiveToday = options.todayStr || new Date().toISOString().slice(0, 10);
  const dynPrioMeta = getPriorityMeta(element, effectiveToday);
  if (dynPrioMeta?.label) {
    pushVal(dynPrioMeta.label);
  }

  const personById = new Map<number, Personne>();
  if (Array.isArray(options.personnes)) {
    for (const p of options.personnes) {
      if (p && typeof p.id_personne === 'number') {
        personById.set(p.id_personne, p);
      }
    }
  }

  const extraIntervenants = Array.isArray((element as unknown as Record<string, unknown>).intervenants)
    ? ((element as unknown as Record<string, unknown>).intervenants as unknown[]).filter(
        (x): x is number => typeof x === 'number' && Number.isFinite(x)
      )
    : [];
  const actorIds = [
    element.id_responsable,
    element.id_demandeur,
    element.id_executant,
    element.id_fournisseur,
    element.id_sous_traitant,
    ...extraIntervenants,
  ];
  const seenActorIds = new Set<number>();
  for (const rawId of actorIds) {
    if (typeof rawId !== 'number' || rawId <= 0 || seenActorIds.has(rawId)) continue;
    seenActorIds.add(rawId);
    const p = personById.get(rawId);
    if (p) {
      pushVal(formatPersonName(p));
      const prenom = (p.prenom || '').trim();
      const nom = (p.nom || '').trim();
      if (prenom && nom) {
        pushVal(`${prenom} ${nom}`);
      }
      pushVal(prenom);
      pushVal(nom);
      pushVal(p.entreprise);
      pushVal(p.fonction);
      pushVal(p.role);
      pushVal(p.departement);
      pushVal(p.email);
      pushVal(p.tel_gsm);
    }
    if (options.personNameResolver) {
      pushVal(options.personNameResolver(rawId));
    }
  }

  return parts.join(' ');
}

export function filterAndSearchElements(elements: AgendaElement[], options: UnifiedFilterOptions): AgendaElement[] {
  const candidates = options.hideRecurrences
    ? elements.filter((t) => !t.isVirtualRecurrence)
    : elements;

  const catResolver =
    options.categoryNameResolver ||
    ((catId?: string | null) => {
      if (!catId || !options.refTables?.categories) return '';
      return options.refTables.categories.find((c) => c.id === catId)?.nom || '';
    });

  const mcState = options.multiCriteriaFilter || null;
  const explicitDoneInMc = mcState
    ? doesMultiCriteriaIncludeStatusCode(mcState, options.refTables, 'termine')
    : false;
  const explicitTrashInMc = mcState
    ? doesMultiCriteriaIncludeStatusCode(mcState, options.refTables, 'supprime')
    : false;

  const fullPool = options.allElements && options.allElements.length > 0 ? options.allElements : elements;

  let res = filterElements(
    candidates,
    options.filterKey || 'toutes',
    options.todayStr,
    explicitDoneInMc ? false : Boolean(options.hideCompleted),
    options.filterPersonId ?? null,
    options.filterCategoryId ?? null,
    options.refTables,
    {
      includeTrashed: explicitTrashInMc,
      allElements: fullPool,
      filterEtatId: options.filterEtatId,
      etatId: options.etatId,
      filter_etats: options.filter_etats,
      parametres: options.parametres,
      enabledModules: options.enabledModules,
    }
  );

  const mcFilterOptions = {
    refTables: options.refTables,
    parametres: options.parametres,
    enabledModules: options.enabledModules,
  };
  if (mcState && isMultiCriteriaFilterActive(mcState, mcFilterOptions)) {
    res = filterElementsByMultiCriteria(res, mcState, options.refTables, options.personnes, fullPool, {
      parametres: options.parametres,
      enabledModules: options.enabledModules,
    });
  }

  const corpusOptions: ExpandedElementCorpusOptions = {
    todayStr: options.todayStr,
    refTables: options.refTables,
    personnes: options.personnes,
    personNameResolver: options.personNameResolver,
    categoryNameResolver: catResolver,
    parametres: options.parametres,
    enabledModules: options.enabledModules,
  };

  const effectiveIsRegex =
    typeof options.searchIsRegex === 'boolean'
      ? options.searchIsRegex
      : Boolean(options.regexFilter && !options.searchQuery);
  const rawSearchText =
    typeof options.searchQuery === 'string' && options.searchQuery.trim() !== ''
      ? options.searchQuery
      : effectiveIsRegex && typeof options.regexFilter === 'string'
        ? options.regexFilter
        : '';

  if (effectiveIsRegex) {
    const rxCheck = validateRegexFilterPattern(rawSearchText || options.regexFilter);
    if (rxCheck.isActive && rxCheck.isValid && rxCheck.regex) {
      const rx = rxCheck.regex;
      const directMatches = res.filter(
        (t) =>
          rx.test(t.titre_element || '') ||
          rx.test(t.desc || '') ||
          rx.test(t.notes || '') ||
          rx.test(buildExpandedElementSearchCorpus(t, corpusOptions))
      );
      if (options.isolateSearchMatches) {
        const isolated = expandIsolatedSearchBranchElements(directMatches, fullPool, options.refTables, {
          includeTrashed: explicitTrashInMc,
        });
        res = isolated.elements;
        options.onSearchMatchesResolved?.({
          isActive: true,
          directMatchRealIds: isolated.directMatchRealIds,
          directMatchKeys: isolated.directMatchKeys,
          ancestorBranchRealIds: isolated.ancestorBranchRealIds,
          hasSyntaxAnomaly: false,
          syntaxWarning: '',
        });
      } else {
        res = expandRegexContextualBranchElements(directMatches, fullPool, options.refTables, {
          includeTrashed: explicitTrashInMc,
          hideCompleted: explicitDoneInMc ? false : Boolean(options.hideCompleted),
        });
      }
    } else if (options.onSearchMatchesResolved) {
      options.onSearchMatchesResolved({
        isActive: false,
        directMatchRealIds: new Set<number>(),
        directMatchKeys: new Set<string>(),
        ancestorBranchRealIds: new Set<number>(),
        hasSyntaxAnomaly: false,
        syntaxWarning: '',
      });
    }
  } else if (rawSearchText.trim() !== '') {
    const parsed = parseBooleanSearchQuery(rawSearchText);
    if (parsed.isActive && parsed.ast) {
      const ast = parsed.ast;
      const directMatches = res.filter((t) =>
        evaluateBooleanSearchAst(ast, buildExpandedElementSearchCorpus(t, corpusOptions))
      );
      if (options.isolateSearchMatches !== false) {
        const isolated = expandIsolatedSearchBranchElements(directMatches, fullPool, options.refTables, {
          includeTrashed: explicitTrashInMc,
        });
        res = isolated.elements;
        options.onSearchMatchesResolved?.({
          isActive: true,
          directMatchRealIds: isolated.directMatchRealIds,
          directMatchKeys: isolated.directMatchKeys,
          ancestorBranchRealIds: isolated.ancestorBranchRealIds,
          hasSyntaxAnomaly: parsed.hasSyntaxAnomaly,
          syntaxWarning: parsed.syntaxWarning,
        });
      } else {
        res = directMatches;
      }
    } else {
      options.onSearchMatchesResolved?.({
        isActive: false,
        directMatchRealIds: new Set<number>(),
        directMatchKeys: new Set<string>(),
        ancestorBranchRealIds: new Set<number>(),
        hasSyntaxAnomaly: parsed.hasSyntaxAnomaly,
        syntaxWarning: parsed.syntaxWarning,
      });
    }
  } else if (options.onSearchMatchesResolved) {
    options.onSearchMatchesResolved({
      isActive: false,
      directMatchRealIds: new Set<number>(),
      directMatchKeys: new Set<string>(),
      ancestorBranchRealIds: new Set<number>(),
      hasSyntaxAnomaly: false,
      syntaxWarning: '',
    });
  }

  return res;
}

export interface RegexContextualBranchOptions {
  includeTrashed?: boolean;
  hideCompleted?: boolean;
}

export interface IsolatedSearchBranchResult {
  elements: AgendaElement[];
  directMatchRealIds: Set<number>;
  directMatchKeys: Set<string>;
  ancestorBranchRealIds: Set<number>;
}

/**
 * Lorsqu'une recherche (standard, booléenne ou Regex isolée) produit des correspondances,
 * retourne uniquement les éléments directement correspondants ainsi que leurs branches parentes/ancêtres
 * jusqu'à la racine (sans frères non correspondants ni sous-éléments non correspondants),
 * afin d'isoler visuellement les résultats dans l'arborescence WBS.
 */
export function expandIsolatedSearchBranchElements(
  matchedElements: AgendaElement[],
  allElements: AgendaElement[],
  refTables?: Partial<AgendaReferenceTables>,
  options?: { includeTrashed?: boolean }
): IsolatedSearchBranchResult {
  const directMatchRealIds = new Set<number>();
  const directMatchKeys = new Set<string>();
  const ancestorBranchRealIds = new Set<number>();

  if (!Array.isArray(matchedElements) || matchedElements.length === 0) {
    return { elements: [], directMatchRealIds, directMatchKeys, ancestorBranchRealIds };
  }

  const includeTrashed = Boolean(options?.includeTrashed);
  const realById = new Map<number, AgendaElement>();
  for (const el of allElements || []) {
    if (el && !el.isVirtualRecurrence && el.id_element > 0) {
      realById.set(Math.trunc(el.id_element), el);
    }
  }
  for (const el of matchedElements) {
    if (el && !el.isVirtualRecurrence && el.id_element > 0 && !realById.has(Math.trunc(el.id_element))) {
      realById.set(Math.trunc(el.id_element), el);
    }
  }

  const getValidParentId = (el: Partial<AgendaElement> | null | undefined): number | null => {
    if (!el) return null;
    const pid =
      typeof el.parentId === 'number' && el.parentId > 0
        ? Math.trunc(el.parentId)
        : typeof el.id_element_parent === 'number' && el.id_element_parent > 0
          ? Math.trunc(el.id_element_parent)
          : null;
    if (!pid) return null;
    if (!el.isVirtualRecurrence && el.id_element === pid) return null;
    if (el.isVirtualRecurrence && el.parent_element_id === pid) return null;
    const parentEl = realById.get(pid);
    if (!parentEl) return null;
    const stCode = getEffectiveStatusSystemCode(parentEl, refTables);
    const isTrashed = Boolean(parentEl.isTrash) || stCode === 'supprime';
    if (isTrashed && !includeTrashed) return null;
    return pid;
  };

  const retainedRealIds = new Set<number>();
  const retainedVirtuals: AgendaElement[] = [];
  const seenVirtualKeys = new Set<string>();

  const collectAncestors = (startParentId: number | null) => {
    let pid = startParentId;
    const seen = new Set<number>();
    while (pid && !seen.has(pid)) {
      seen.add(pid);
      ancestorBranchRealIds.add(pid);
      retainedRealIds.add(pid);
      const pEl = realById.get(pid);
      pid = pEl ? getValidParentId(pEl) : null;
    }
  };

  for (const m of matchedElements) {
    if (!m) continue;
    const intraKey = getElementIntraDayKey(m);
    if (intraKey) directMatchKeys.add(intraKey);

    if (m.isVirtualRecurrence) {
      const vKey = `${m.id_element}:${m.date_prevue || ''}:${m.parent_element_id || ''}`;
      if (!seenVirtualKeys.has(vKey)) {
        seenVirtualKeys.add(vKey);
        retainedVirtuals.push(m);
      }
      const tplId =
        typeof m.parent_element_id === 'number' && m.parent_element_id > 0
          ? Math.trunc(m.parent_element_id)
          : 0;
      const tplEl = tplId > 0 ? realById.get(tplId) : undefined;
      collectAncestors(tplEl ? getValidParentId(tplEl) : getValidParentId(m));
      continue;
    }

    if (!(m.id_element > 0)) continue;
    const matchId = Math.trunc(m.id_element);
    directMatchRealIds.add(matchId);
    retainedRealIds.add(matchId);
    collectAncestors(getValidParentId(realById.get(matchId) || m));
  }

  const orderedResult: AgendaElement[] = [];
  const emittedRealIds = new Set<number>();

  for (const el of allElements || []) {
    if (!el || el.isVirtualRecurrence) continue;
    const id = Math.trunc(el.id_element);
    if (id > 0 && retainedRealIds.has(id) && !emittedRealIds.has(id)) {
      emittedRealIds.add(id);
      orderedResult.push(el);
    }
  }
  for (const id of retainedRealIds) {
    if (!emittedRealIds.has(id)) {
      const el = realById.get(id);
      if (el) {
        emittedRealIds.add(id);
        orderedResult.push(el);
      }
    }
  }
  for (const v of retainedVirtuals) {
    orderedResult.push(v);
  }

  return {
    elements: orderedResult,
    directMatchRealIds,
    directMatchKeys,
    ancestorBranchRealIds,
  };
}

/**
 * Lorsqu'un ou plusieurs éléments correspondent à une recherche Regex, retourne l'ensemble complet
 * de leur branche contextuelle d'arborescence :
 * 1. chaque élément directement correspondant (qu'il soit parent/branche ou feuille),
 * 2. tous ses éléments parents (ascendants jusqu'à la racine),
 * 3. tous ses sous-éléments (descendants récursifs),
 * 4. tous ses éléments frères / voisins de même niveau partageant le même parent (`parentId > 0`).
 */
export function expandRegexContextualBranchElements(
  matchedElements: AgendaElement[],
  allElements: AgendaElement[],
  refTables?: Partial<AgendaReferenceTables>,
  options?: RegexContextualBranchOptions
): AgendaElement[] {
  if (!Array.isArray(matchedElements) || matchedElements.length === 0) {
    return [];
  }
  const includeTrashed = Boolean(options?.includeTrashed);
  const hideCompleted = Boolean(options?.hideCompleted);

  const realById = new Map<number, AgendaElement>();
  for (const el of allElements || []) {
    if (el && !el.isVirtualRecurrence && el.id_element > 0) {
      realById.set(el.id_element, el);
    }
  }
  for (const el of matchedElements) {
    if (el && !el.isVirtualRecurrence && el.id_element > 0 && !realById.has(el.id_element)) {
      realById.set(el.id_element, el);
    }
  }

  const getValidParentId = (el: Partial<AgendaElement> | null | undefined): number | null => {
    if (!el) return null;
    const pid =
      typeof el.parentId === 'number' && el.parentId > 0
        ? Math.trunc(el.parentId)
        : typeof el.id_element_parent === 'number' && el.id_element_parent > 0
          ? Math.trunc(el.id_element_parent)
          : null;
    if (!pid) return null;
    if (!el.isVirtualRecurrence && el.id_element === pid) return null;
    if (el.isVirtualRecurrence && el.parent_element_id === pid) return null;
    return realById.has(pid) ? pid : null;
  };

  const isContextualNodeEligible = (el: AgendaElement): boolean => {
    const stCode = getEffectiveStatusSystemCode(el, refTables);
    const isTrashed = Boolean(el.isTrash) || stCode === 'supprime';
    if (isTrashed && !includeTrashed) return false;
    if (hideCompleted && stCode === 'termine' && !includeTrashed) return false;
    return true;
  };

  const childrenByParent = new Map<number, AgendaElement[]>();
  for (const el of realById.values()) {
    const pid = getValidParentId(el);
    if (!pid) continue;
    const stCode = getEffectiveStatusSystemCode(el, refTables);
    const isTrashed = Boolean(el.isTrash) || stCode === 'supprime';
    if (isTrashed && !includeTrashed) continue;
    const bucket = childrenByParent.get(pid) || [];
    bucket.push(el);
    childrenByParent.set(pid, bucket);
  }

  const retainedRealIds = new Set<number>();
  const retainedVirtuals: AgendaElement[] = [];
  const seenVirtualKeys = new Set<string>();

  const addDescendantsRecursively = (startId: number, visited: Set<number>) => {
    if (visited.has(startId)) return;
    visited.add(startId);
    const kids = childrenByParent.get(startId) || [];
    for (const kid of kids) {
      if (isContextualNodeEligible(kid)) {
        retainedRealIds.add(kid.id_element);
      }
      addDescendantsRecursively(kid.id_element, visited);
    }
  };

  for (const m of matchedElements) {
    if (!m) continue;
    if (m.isVirtualRecurrence) {
      const vKey = `${m.id_element}:${m.date_prevue || ''}:${m.parent_element_id || ''}`;
      if (!seenVirtualKeys.has(vKey)) {
        seenVirtualKeys.add(vKey);
        retainedVirtuals.push(m);
      }
      const tplId = typeof m.parent_element_id === 'number' && m.parent_element_id > 0 ? Math.trunc(m.parent_element_id) : 0;
      if (tplId > 0 && realById.has(tplId)) {
        addDescendantsRecursively(tplId, new Set<number>());
      }
      continue;
    }

    if (!(m.id_element > 0)) continue;
    const matchId = Math.trunc(m.id_element);
    retainedRealIds.add(matchId);

    // 1. Ascendants jusqu'à la racine (toujours inclus pour maintenir la chaîne parente intacte)
    let cur = realById.get(matchId);
    const ancSeen = new Set<number>([matchId]);
    while (cur) {
      const pid = getValidParentId(cur);
      if (!pid || ancSeen.has(pid)) break;
      ancSeen.add(pid);
      retainedRealIds.add(pid);
      cur = realById.get(pid);
    }

    // 2. Tous les sous-éléments (descendants récursifs)
    addDescendantsRecursively(matchId, new Set<number>());

    // 3. Éléments frères / voisins de même niveau partageant le même parent direct
    const directParentId = getValidParentId(realById.get(matchId));
    if (directParentId && directParentId > 0) {
      const siblings = childrenByParent.get(directParentId) || [];
      for (const sib of siblings) {
        if (sib.id_element === matchId || isContextualNodeEligible(sib)) {
          retainedRealIds.add(sib.id_element);
        }
      }
    }
  }

  const orderedResult: AgendaElement[] = [];
  const emittedRealIds = new Set<number>();

  for (const el of allElements || []) {
    if (!el || el.isVirtualRecurrence) continue;
    if (el.id_element > 0 && retainedRealIds.has(el.id_element) && !emittedRealIds.has(el.id_element)) {
      emittedRealIds.add(el.id_element);
      orderedResult.push(el);
    }
  }
  for (const id of retainedRealIds) {
    if (!emittedRealIds.has(id)) {
      const el = realById.get(id);
      if (el) {
        emittedRealIds.add(id);
        orderedResult.push(el);
      }
    }
  }
  for (const v of retainedVirtuals) {
    orderedResult.push(v);
  }

  return orderedResult;
}

export function filterElementsForYear(
  elements: AgendaElement[],
  year: number,
  refTables?: Partial<AgendaReferenceTables>
): AgendaElement[] {
  const prefix = `${year}-`;
  return elements.filter(
    (t) =>
      typeof t.date_prevue === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(t.date_prevue) &&
      t.date_prevue.startsWith(prefix) &&
      getEffectiveStatusSystemCode(t, refTables) !== 'supprime' &&
      !t.isTrash
  );
}

export function integrateElementsLogic(
  existingElements: AgendaElement[],
  incomingRows: Partial<AgendaElement>[],
  mode: 'merge' | 'replace'
): AgendaElement[] {
  const filteredIncoming = incomingRows.filter(
    (row): row is Partial<AgendaElement> & { titre_element: string } =>
      !!row && typeof row.titre_element === 'string' && row.titre_element.trim().length > 0
  );
  const explicitIdFlags: boolean[] = [];
  const normalizedIncoming: AgendaElement[] = filteredIncoming.map((row, index) => {
    const rawPrio = String(row.priorite ?? '').trim();
    const rawStatut = String(row.statut ?? '').trim();
    const normRec = normalizeElementRecurrenceConfig(row);
    const isRecursif = normRec.recurrence_unit !== 'aucune';
    const normalizedDate = normalizeExcelDateValue(row.date_prevue) || formatDateISO(new Date());
    const rawParent =
      row.parentId !== undefined && row.parentId !== null && String(row.parentId).trim() !== ''
        ? Number(row.parentId)
        : null;
    const cleanParentId = rawParent !== null && Number.isFinite(rawParent) && rawParent > 0 ? Math.trunc(rawParent) : null;
    const rawCat = typeof row.categorieId === 'string' ? row.categorieId.trim() : '';
    const rawCatList: string[] = Array.isArray(row.categoryIds)
      ? row.categoryIds.map((c) => String(c ?? '').trim()).filter(Boolean)
      : typeof (row as Record<string, unknown>).categoryIds === 'string'
        ? String((row as Record<string, unknown>).categoryIds)
            .split(/[;,]+/)
            .map((c) => c.trim())
            .filter(Boolean)
        : [];
    const fallbackSplitCats = rawCat
      ? rawCat
          .split(/[;,]+/)
          .map((c) => c.trim())
          .filter(Boolean)
      : [];
    const mergedCatIds = Array.from(new Set(rawCatList.length > 0 ? rawCatList : fallbackSplitCats));
    const parsedExplicitId =
      row.id_element !== undefined && row.id_element !== null && String(row.id_element).trim() !== ''
        ? Number(row.id_element)
        : NaN;
    const hasExplicitId = Number.isFinite(parsedExplicitId) && parsedExplicitId > 0;
    explicitIdFlags.push(hasExplicitId);
    const parsedExcOccIdx =
      row.exception_occurrence_index !== undefined &&
      row.exception_occurrence_index !== null &&
      String(row.exception_occurrence_index).trim() !== ''
        ? Math.trunc(Number(row.exception_occurrence_index))
        : NaN;
    return {
      id_element: hasExplicitId ? Math.trunc(parsedExplicitId) : index + 1,
      titre_element: String(row.titre_element).trim(),
      date_prevue: normalizedDate,
      priorite: (rawPrio || 'Normale') as ElementPriority,
      ...(typeof row.prioriteId === 'string' && row.prioriteId.trim() ? { prioriteId: row.prioriteId.trim() } : {}),
      statut: (rawStatut || 'Activé') as ElementStatus,
      ...(typeof row.statutId === 'string' && row.statutId.trim() ? { statutId: row.statutId.trim() } : {}),
      ...(typeof row.etat === 'string' && row.etat.trim() ? { etat: row.etat.trim() } : {}),
      ...(row.etatId === null
        ? { etatId: null }
        : typeof row.etatId === 'string' && row.etatId.trim()
          ? { etatId: row.etatId.trim() }
          : {}),
      recurrence_unit: normRec.recurrence_unit,
      recurrence_frequency: normRec.recurrence_frequency,
      recurrence_interval: normRec.recurrence_interval,
      ...(normRec.recurrence_days_of_week.length > 0
        ? { recurrence_days_of_week: normRec.recurrence_days_of_week }
        : {}),
      ...(normRec.recurrence_weeks_of_month.length > 0
        ? { recurrence_weeks_of_month: normRec.recurrence_weeks_of_month }
        : {}),
      ...(Object.keys(normRec.recurrence_week_days_map).length > 0
        ? { recurrence_week_days_map: normRec.recurrence_week_days_map }
        : {}),
      ...(normRec.recurrence_months.length > 0 ? { recurrence_months: normRec.recurrence_months } : {}),
      categorieId: mergedCatIds[0] || null,
      ...(mergedCatIds.length > 0 ? { categoryIds: mergedCatIds } : {}),
      parentId: cleanParentId,
      selection: Boolean(row.selection === true || row.selection === ('1' as any) || row.selection === ('true' as any)),
      duree_prevue: typeof row.duree_prevue === 'number' && !isNaN(row.duree_prevue) ? row.duree_prevue : Number(row.duree_prevue) || 0,
      duree_reelle: typeof row.duree_reelle === 'number' && !isNaN(row.duree_reelle) ? row.duree_reelle : Number(row.duree_reelle) || 0,
      desc: row.desc ? String(row.desc) : '',
      notes: row.notes ? String(row.notes) : '',
      id_demandeur: row.id_demandeur ? Number(row.id_demandeur) : null,
      id_responsable: row.id_responsable ? Number(row.id_responsable) : 1,
      id_executant: row.id_executant ? Number(row.id_executant) : null,
      id_fournisseur: row.id_fournisseur ? Number(row.id_fournisseur) : null,
      id_sous_traitant: row.id_sous_traitant ? Number(row.id_sous_traitant) : null,
      id_element_parent: getRecurrenceExceptionParentId(row) ?? (row.id_element_parent ? Number(row.id_element_parent) : null),
      ...(() => {
        const rawExcSource = row.date_exception_source || getRecurrenceExceptionOriginDate(row);
        if (!rawExcSource) return {};
        const normExc = normalizeExcelDateValue(rawExcSource);
        return normExc ? { date_exception_source: normExc } : {};
      })(),
      ...(Number.isFinite(parsedExcOccIdx) && parsedExcOccIdx >= 1
        ? { exception_occurrence_index: parsedExcOccIdx }
        : {}),
      recursif: Boolean(isRecursif),
      ...(typeof row.ordre === 'number' && !isNaN(row.ordre) ? { ordre: row.ordre } : {}),
      ...(normalizeMediaList(row.medias, row.photo).length > 0
        ? {
            medias: normalizeMediaList(row.medias, row.photo),
            photo:
              getPrimaryPhotoFromMedias(
                normalizeMediaList(row.medias, row.photo),
                row.photo ? String(row.photo) : undefined
              ) || (row.photo ? String(row.photo) : undefined),
          }
        : row.photo
          ? { photo: String(row.photo) }
          : {}),
    };
  });

  if (mode === 'replace') {
    return sortElements(normalizedIncoming);
  }

  let maxId = Math.max(
    ...existingElements.map((t) => t.id_element || 0),
    ...normalizedIncoming.filter((_, idx) => explicitIdFlags[idx]).map((t) => t.id_element || 0),
    0
  );
  const existingMap = new Map<number, AgendaElement>(existingElements.map((t) => [t.id_element, { ...t }]));
  const incomingIdRemap = new Map<number, number>();
  const newlyAppended: AgendaElement[] = [];

  normalizedIncoming.forEach((element, idx) => {
    const hasExplicitId = explicitIdFlags[idx];
    if (!hasExplicitId) {
      const assignedId = ++maxId;
      newlyAppended.push({ ...element, id_element: assignedId });
      return;
    }
    const originalId = element.id_element;
    if (existingMap.has(element.id_element)) {
      existingMap.set(element.id_element, { ...existingMap.get(element.id_element)!, ...element });
      incomingIdRemap.set(originalId, element.id_element);
    } else {
      existingMap.set(element.id_element, element);
      if (element.id_element > maxId) maxId = element.id_element;
      incomingIdRemap.set(originalId, originalId);
    }
  });

  const merged = [...Array.from(existingMap.values()), ...newlyAppended];
  merged.forEach((element) => {
    if (element.parentId && incomingIdRemap.has(element.parentId)) {
      element.parentId = incomingIdRemap.get(element.parentId)!;
    }
    if (element.id_element_parent && incomingIdRemap.has(element.id_element_parent)) {
      element.id_element_parent = incomingIdRemap.get(element.id_element_parent)!;
    }
  });

  return sortElements(merged);
}

/**
 * Filtre les éléments actives/non supprimées dont la `date_prevue` est comprise dans [startDate, endDate].
 */
export function filterElementsByDateRange(
  elements: AgendaElement[],
  startDate: string,
  endDate: string,
  refTables?: Partial<AgendaReferenceTables>
): AgendaElement[] {
  const start = (startDate || '').trim();
  const end = (endDate || '').trim();
  return (elements || []).filter((t) => {
    if (!t || t.isTrash || getEffectiveStatusSystemCode(t, refTables) === 'supprime' || t.isVirtualRecurrence) return false;
    const d = (t.date_prevue || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    if (start && d < start) return false;
    if (end && d > end) return false;
    return true;
  });
}

export interface SyncMergeSnapshot {
  parametres: Parametres;
  personnes: Personne[];
  elements: AgendaElement[];
  refTables?: AgendaReferenceTables;
  deletedPersonIds?: number[];
  deletedElementIds?: number[];
  updatedAt?: string;
}

export interface SyncMergeTombstones {
  deletedPersonIds?: Iterable<number>;
  deletedElementIds?: Iterable<number>;
  baseSnapshot?: SyncMergeSnapshot;
}

export function normalizeTextKey(val: unknown): string {
  return String(val || '').trim().toLowerCase();
}

function remapPersonField(id: number | null | undefined, remap: Map<number, number>): number | null {
  if (typeof id !== 'number' || !Number.isFinite(id) || id < 1) return null;
  const intId = Math.trunc(id);
  return remap.get(intId) ?? intId;
}

export function arePersonnesContentIdentical(a: Personne, b: Personne): boolean {
  return (
    a.id_personne === b.id_personne &&
    (a.type_acteur === 1 ? 1 : 2) === (b.type_acteur === 1 ? 1 : 2) &&
    (a.prenom || '').trim() === (b.prenom || '').trim() &&
    (a.nom || '').trim() === (b.nom || '').trim() &&
    (a.role || 'Contact').trim() === (b.role || 'Contact').trim() &&
    (a.entreprise || '').trim() === (b.entreprise || '').trim() &&
    (a.fonction || '').trim() === (b.fonction || '').trim() &&
    (a.departement || '').trim() === (b.departement || '').trim() &&
    (a.email || '').trim() === (b.email || '').trim() &&
    (a.tel_gsm || '').trim() === (b.tel_gsm || '').trim() &&
    (a.photo || '').trim() === (b.photo || '').trim() &&
    JSON.stringify(a.medias || []) === JSON.stringify(b.medias || [])
  );
}

export function areElementsContentIdentical(a: AgendaElement, b: AgendaElement): boolean {
  const recA = normalizeElementRecurrenceConfig(a);
  const recB = normalizeElementRecurrenceConfig(b);
  return (
    a.id_element === b.id_element &&
    a.titre_element === b.titre_element &&
    a.statut === b.statut &&
    (a.statutId || null) === (b.statutId || null) &&
    (a.etat || '') === (b.etat || '') &&
    (a.etatId || null) === (b.etatId || null) &&
    a.date_prevue === b.date_prevue &&
    a.priorite === b.priorite &&
    (a.prioriteId || null) === (b.prioriteId || null) &&
    recA.recurrence_unit === recB.recurrence_unit &&
    recA.recurrence_frequency === recB.recurrence_frequency &&
    recA.recurrence_interval === recB.recurrence_interval &&
    JSON.stringify(recA.recurrence_days_of_week) === JSON.stringify(recB.recurrence_days_of_week) &&
    JSON.stringify(recA.recurrence_weeks_of_month) === JSON.stringify(recB.recurrence_weeks_of_month) &&
    JSON.stringify(recA.recurrence_week_days_map) === JSON.stringify(recB.recurrence_week_days_map) &&
    JSON.stringify(recA.recurrence_months) === JSON.stringify(recB.recurrence_months) &&
    (a.categorieId ?? null) === (b.categorieId ?? null) &&
    JSON.stringify(getElementCategoryIds(a)) === JSON.stringify(getElementCategoryIds(b)) &&
    (a.parentId ?? null) === (b.parentId ?? null) &&
    Boolean(a.selection) === Boolean(b.selection) &&
    (Number(a.duree_prevue) || 0) === (Number(b.duree_prevue) || 0) &&
    (Number(a.duree_reelle) || 0) === (Number(b.duree_reelle) || 0) &&
    (a.desc || '') === (b.desc || '') &&
    (a.notes || '') === (b.notes || '') &&
    (Number(a.id_responsable) || 1) === (Number(b.id_responsable) || 1) &&
    (a.id_demandeur ?? null) === (b.id_demandeur ?? null) &&
    (a.id_executant ?? null) === (b.id_executant ?? null) &&
    (a.id_fournisseur ?? null) === (b.id_fournisseur ?? null) &&
    (a.id_sous_traitant ?? null) === (b.id_sous_traitant ?? null) &&
    (a.id_element_parent ?? null) === (b.id_element_parent ?? null) &&
    (a.recurrence_source_parent_id ?? null) === (b.recurrence_source_parent_id ?? null) &&
    (a.date_exception_source || '') === (b.date_exception_source || '') &&
    (a.recurrence_origin_date || '') === (b.recurrence_origin_date || '') &&
    (a.exception_occurrence_index ?? null) === (b.exception_occurrence_index ?? null) &&
    JSON.stringify(a.recurrence_exceptions || []) === JSON.stringify(b.recurrence_exceptions || []) &&
    Boolean(a.recursif) === Boolean(b.recursif) &&
    (a.ordre ?? null) === (b.ordre ?? null) &&
    (a.photo || '') === (b.photo || '') &&
    Boolean(a.isTrash) === Boolean(b.isTrash) &&
    JSON.stringify(a.medias || []) === JSON.stringify(b.medias || [])
  );
}

/**
 * Estampille automatiquement `updatedAt` sur chaque élément ou personne créé(e) ou modifié(e)
 * par rapport à l'état précédent connu, tout en préservant l'horodatage des éléments inchangés.
 */
export function stampAgendaItemsUpdatedAt(
  nextElements: readonly AgendaElement[] | undefined,
  prevElements: readonly AgendaElement[] | undefined,
  nextPersonnes: readonly Personne[] | undefined,
  prevPersonnes: readonly Personne[] | undefined,
  nowIso: string = new Date().toISOString()
): { elements: AgendaElement[]; personnes: Personne[] } {
  const prevElemMap = new Map<number, AgendaElement>();
  const prevElemByUid = new Map<string, AgendaElement>();
  for (const pe of prevElements || []) {
    if (pe && !pe.isVirtualRecurrence && Number(pe.id_element) >= 1) {
      prevElemMap.set(Math.trunc(Number(pe.id_element)), pe);
      const peUid = normalizeItemUid(pe.uid);
      if (peUid) {
        prevElemByUid.set(peUid, pe);
      }
    }
  }
  const prevPersMap = new Map<number, Personne>();
  const prevPersByUid = new Map<string, Personne>();
  for (const pp of prevPersonnes || []) {
    if (pp && Number(pp.id_personne) >= 1) {
      prevPersMap.set(Math.trunc(Number(pp.id_personne)), pp);
      const ppUid = normalizeItemUid(pp.uid);
      if (ppUid) {
        prevPersByUid.set(ppUid, pp);
      }
    }
  }

  const stampedElements: AgendaElement[] = (nextElements || []).map((el) => {
    if (!el || el.isVirtualRecurrence || !(Number(el.id_element) >= 1)) {
      return el;
    }
    const cleanId = Math.trunc(Number(el.id_element));
    const explicitUid = normalizeItemUid(el.uid);
    const byId = prevElemMap.get(cleanId);
    const byIdUid = normalizeItemUid(byId?.uid);
    const prev = explicitUid
      ? prevElemByUid.get(explicitUid) ?? (!byIdUid ? byId : undefined)
      : byId;
    if (!prev) {
      return {
        ...el,
        uid: explicitUid || generatePermanentItemUid('el'),
        updatedAt: el.updatedAt || nowIso,
      };
    }
    const resolvedUid = explicitUid || normalizeItemUid(prev.uid);
    if (!areElementsContentIdentical(prev, el)) {
      return {
        ...el,
        ...(resolvedUid ? { uid: resolvedUid } : {}),
        updatedAt:
          el.updatedAt && prev.updatedAt && el.updatedAt > prev.updatedAt
            ? el.updatedAt
            : nowIso,
      };
    }
    if ((prev.updatedAt && !el.updatedAt) || (resolvedUid && el.uid !== resolvedUid)) {
      return {
        ...el,
        ...(resolvedUid ? { uid: resolvedUid } : {}),
        updatedAt: el.updatedAt || prev.updatedAt,
      };
    }
    return el;
  });

  const stampedPersonnes: Personne[] = (nextPersonnes || []).map((p) => {
    if (!p || !(Number(p.id_personne) >= 1)) {
      return p;
    }
    const cleanId = Math.trunc(Number(p.id_personne));
    const explicitUid = normalizeItemUid(p.uid);
    const byId = prevPersMap.get(cleanId);
    const byIdUid = normalizeItemUid(byId?.uid);
    const prev = explicitUid
      ? prevPersByUid.get(explicitUid) ?? (!byIdUid ? byId : undefined)
      : byId;
    if (!prev) {
      return {
        ...p,
        uid: explicitUid || generatePermanentItemUid('pe'),
        updatedAt: p.updatedAt || nowIso,
      };
    }
    const resolvedUid = explicitUid || normalizeItemUid(prev.uid);
    if (!arePersonnesContentIdentical(prev, p)) {
      return {
        ...p,
        ...(resolvedUid ? { uid: resolvedUid } : {}),
        updatedAt:
          p.updatedAt && prev.updatedAt && p.updatedAt > prev.updatedAt
            ? p.updatedAt
            : nowIso,
      };
    }
    if ((prev.updatedAt && !p.updatedAt) || (resolvedUid && p.uid !== resolvedUid)) {
      return {
        ...p,
        ...(resolvedUid ? { uid: resolvedUid } : {}),
        updatedAt: p.updatedAt || prev.updatedAt,
      };
    }
    return p;
  });

  return { elements: stampedElements, personnes: stampedPersonnes };
}

/**
 * Détecte un vidage accidentel suspect du tableau `elements` distant :
 * retourne `true` lorsque le document distant ne contient plus aucun élément réel (`0`),
 * alors que l'état local ou l'ancêtre commun (`baseElements`) comptait au moins un élément actif
 * non supprimé localement, ET qu'aucun tombstone explicite (`remoteDeletedElementIds`) ne justifie
 * cette disparition brutale.
 */
export function isSuspiciousAgendaRemoteWipe(params: {
  localElements?: readonly AgendaElement[];
  baseElements?: readonly AgendaElement[];
  remoteElements?: readonly AgendaElement[];
  remoteDeletedElementIds?: Iterable<number>;
  localDeletedElementIds?: Iterable<number>;
}): boolean {
  const remoteRealCount = (params.remoteElements || []).filter(
    (t) => t && !t.isVirtualRecurrence && Number(t.id_element) >= 1
  ).length;
  if (remoteRealCount > 0) {
    return false;
  }

  const localDeletedSet = new Set<number>();
  for (const rawId of params.localDeletedElementIds || []) {
    const n = Math.trunc(Number(rawId));
    if (Number.isFinite(n) && n >= 1) localDeletedSet.add(n);
  }

  const priorAliveIds = new Set<number>();
  for (const t of params.localElements || []) {
    if (t && !t.isVirtualRecurrence && !t.isTrash && Number(t.id_element) >= 1) {
      const id = Math.trunc(Number(t.id_element));
      if (!localDeletedSet.has(id)) priorAliveIds.add(id);
    }
  }
  for (const t of params.baseElements || []) {
    if (t && !t.isVirtualRecurrence && !t.isTrash && Number(t.id_element) >= 1) {
      const id = Math.trunc(Number(t.id_element));
      if (!localDeletedSet.has(id)) priorAliveIds.add(id);
    }
  }
  if (priorAliveIds.size === 0) {
    return false;
  }

  for (const rawId of params.remoteDeletedElementIds || []) {
    const n = Math.trunc(Number(rawId));
    if (Number.isFinite(n) && n >= 1 && priorAliveIds.has(n)) {
      return false;
    }
  }
  return true;
}

function areRefTableListsIdentical(a: readonly RefTableItem[], b: readonly RefTableItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.nom !== y.nom ||
      x.couleur !== y.couleur ||
      (x.systemCode || '') !== (y.systemCode || '') ||
      (x.ordre ?? i + 1) !== (y.ordre ?? i + 1) ||
      Boolean(x.customOrder) !== Boolean(y.customOrder)
    ) {
      return false;
    }
  }
  return true;
}

function areRefItemsMetaEqual(a: RefTableItem, b: RefTableItem): boolean {
  return (
    a.id === b.id &&
    a.nom === b.nom &&
    a.couleur === b.couleur &&
    (a.systemCode || '') === (b.systemCode || '')
  );
}

export function mergeTwoRefTableLists(
  remoteListRaw: RefTableItem[],
  localListRaw: RefTableItem[],
  kind: ExtendedRefTableKind,
  options?: {
    baseListRaw?: RefTableItem[] | null;
    localDocUpdatedAt?: string;
    remoteDocUpdatedAt?: string;
  }
): { merged: RefTableItem[]; changed: boolean } {
  const remote = normalizeRefTableItems(remoteListRaw, kind, kind !== 'categories' && kind !== 'etats');
  const local = normalizeRefTableItems(localListRaw, kind, false);
  if (local.length === 0 && kind !== 'categories' && kind !== 'etats') {
    return { merged: remote, changed: false };
  }
  const ancestor = options?.baseListRaw
    ? normalizeRefTableItems(options.baseListRaw, kind, false)
    : null;

  const localDocTs = String(options?.localDocUpdatedAt || '').trim();
  const remoteDocTs = String(options?.remoteDocUpdatedAt || '').trim();
  const remoteIsNewer = Boolean(remoteDocTs && localDocTs && remoteDocTs > localDocTs);

  const remoteCustom = isRefTableCustomOrdered(remote);
  const localCustom = isRefTableCustomOrdered(local);
  const ancestorCustom = ancestor ? isRefTableCustomOrdered(ancestor) : null;

  const localChanged = ancestor ? !areRefTableListsIdentical(ancestor, local) : true;
  const remoteChanged = ancestor ? !areRefTableListsIdentical(ancestor, remote) : true;

  const remoteMap = new Map<string, RefTableItem>(remote.map((it) => [it.id, it]));
  const localMap = new Map<string, RefTableItem>(local.map((it) => [it.id, it]));
  const ancestorMap = ancestor ? new Map<string, RefTableItem>(ancestor.map((it) => [it.id, it])) : null;

  const resolvedItemById = new Map<string, RefTableItem>();
  const allCandidateIds = new Set<string>([...remoteMap.keys(), ...localMap.keys()]);
  for (const id of allCandidateIds) {
    const rIt = remoteMap.get(id);
    const lIt = localMap.get(id);
    const aIt = ancestorMap?.get(id);
    if (rIt && lIt) {
      if (areRefItemsMetaEqual(rIt, lIt)) {
        resolvedItemById.set(id, { ...lIt });
      } else if (aIt) {
        const lMetaChanged = !areRefItemsMetaEqual(aIt, lIt);
        const rMetaChanged = !areRefItemsMetaEqual(aIt, rIt);
        if (lMetaChanged && !rMetaChanged) {
          resolvedItemById.set(id, { ...lIt });
        } else if (!lMetaChanged && rMetaChanged) {
          resolvedItemById.set(id, { ...rIt });
        } else {
          resolvedItemById.set(id, remoteIsNewer ? { ...rIt } : { ...lIt });
        }
      } else {
        resolvedItemById.set(id, remoteIsNewer ? { ...rIt } : { ...lIt });
      }
    } else if (lIt && !rIt) {
      // Absent de remote : supprimé sur remote seulement s'il existait dans ancestor et n'a pas été modifié localement
      if (aIt && areRefItemsMetaEqual(aIt, lIt)) {
        continue;
      }
      resolvedItemById.set(id, { ...lIt });
    } else if (rIt && !lIt) {
      // Absent de local : supprimé localement seulement s'il existait dans ancestor et n'a pas été modifié sur remote
      if (aIt && areRefItemsMetaEqual(aIt, rIt)) {
        continue;
      }
      resolvedItemById.set(id, { ...rIt });
    }
  }

  let useCustomOrder = false;
  let preferLocalSequence = true;

  if (localCustom && !remoteCustom) {
    const remoteIntentionallyReset =
      ancestor !== null &&
      ancestorCustom === true &&
      (!localChanged || (remoteChanged && remoteIsNewer));
    useCustomOrder = !remoteIntentionallyReset;
    preferLocalSequence = true;
  } else if (!localCustom && remoteCustom) {
    const localIntentionallyReset =
      ancestor !== null &&
      ancestorCustom === true &&
      localChanged &&
      !(remoteChanged && remoteIsNewer);
    useCustomOrder = !localIntentionallyReset;
    preferLocalSequence = false;
  } else if (localCustom && remoteCustom) {
    useCustomOrder = true;
    if (ancestor !== null) {
      if (localChanged && !remoteChanged) {
        preferLocalSequence = true;
      } else if (!localChanged && remoteChanged) {
        preferLocalSequence = false;
      } else {
        preferLocalSequence = !remoteIsNewer;
      }
    } else {
      preferLocalSequence = !remoteIsNewer;
    }
  } else {
    useCustomOrder = false;
  }

  const primaryOrderSource = preferLocalSequence ? local : remote;
  const secondaryOrderSource = preferLocalSequence ? remote : local;

  const orderedMerged: RefTableItem[] = [];
  const placedIds = new Set<string>();
  for (const src of primaryOrderSource) {
    const resolved = resolvedItemById.get(src.id);
    if (resolved && !placedIds.has(src.id)) {
      placedIds.add(src.id);
      orderedMerged.push(resolved);
    }
  }
  const extraSecondary: RefTableItem[] = [];
  for (const src of secondaryOrderSource) {
    const resolved = resolvedItemById.get(src.id);
    if (resolved && !placedIds.has(src.id)) {
      placedIds.add(src.id);
      extraSecondary.push(resolved);
    }
  }
  extraSecondary.sort((a, b) => compareRefTableItemNamesAlphabetically(a.nom, b.nom));
  orderedMerged.push(...extraSecondary);

  const finalized: RefTableItem[] = useCustomOrder
    ? orderedMerged.map((it, idx) => ({
        id: it.id,
        nom: it.nom,
        couleur: it.couleur,
        ...(it.systemCode ? { systemCode: it.systemCode } : {}),
        ordre: idx + 1,
        customOrder: true,
      }))
    : sortRefTableItemsAlphabetically(orderedMerged);

  const changed = !areRefTableListsIdentical(remote, finalized);
  return { merged: finalized, changed };
}

export function mergeAgendaStateForRemoteSync(
  local: SyncMergeSnapshot,
  remote: SyncMergeSnapshot,
  localHasUnsyncedChanges: boolean,
  tombstones?: SyncMergeTombstones
): { merged: SyncMergeSnapshot; needsRemotePush: boolean } {
  const deletedPersonSet = new Set<number>();
  for (const rawId of [...(local.deletedPersonIds || []), ...(tombstones?.deletedPersonIds || [])]) {
    const n = Math.trunc(Number(rawId));
    if (Number.isFinite(n) && n >= 1) deletedPersonSet.add(n);
  }
  const deletedElementSet = new Set<number>();
  for (const rawId of [...(local.deletedElementIds || []), ...(tombstones?.deletedElementIds || [])]) {
    const n = Math.trunc(Number(rawId));
    if (Number.isFinite(n) && n >= 1) deletedElementSet.add(n);
  }

  // Si un ID est présent dans local.personnes / local.elements actuels, il n'est pas considéré supprimé
  for (const lp of local.personnes || []) {
    if (lp && Number(lp.id_personne) >= 1) {
      deletedPersonSet.delete(Math.trunc(Number(lp.id_personne)));
    }
  }
  for (const lt of local.elements || []) {
    if (lt && !lt.isVirtualRecurrence && Number(lt.id_element) >= 1) {
      deletedElementSet.delete(Math.trunc(Number(lt.id_element)));
    }
  }

  const sanitizedRemote = sanitizeAgendaRelationalIntegrity({
    parametres: remote.parametres,
    personnes: remote.personnes,
    elements: remote.elements,
    refTables: remote.refTables,
  });
  const remoteRealElements = sanitizedRemote.elements;
  const remotePeople = sanitizedRemote.personnes;
  const remoteRefTables = sanitizedRemote.refTables;

  const remoteAlivePersonIds = new Set<number>(remotePeople.map((p) => p.id_personne));
  const remoteAliveElementIds = new Set<number>(remoteRealElements.map((t) => t.id_element));

  const remoteDeletedPersonSet = new Set<number>();
  for (const rawId of remote.deletedPersonIds || []) {
    const n = Math.trunc(Number(rawId));
    if (Number.isFinite(n) && n >= 1 && !remoteAlivePersonIds.has(n)) {
      remoteDeletedPersonSet.add(n);
    }
  }
  const remoteDeletedElementSet = new Set<number>();
  for (const rawId of remote.deletedElementIds || []) {
    const n = Math.trunc(Number(rawId));
    if (Number.isFinite(n) && n >= 1 && !remoteAliveElementIds.has(n)) {
      remoteDeletedElementSet.add(n);
    }
  }

  let sanitizedBase: ReturnType<typeof sanitizeAgendaRelationalIntegrity> | null = null;
  if (tombstones?.baseSnapshot) {
    sanitizedBase = sanitizeAgendaRelationalIntegrity({
      parametres: tombstones.baseSnapshot.parametres,
      personnes: tombstones.baseSnapshot.personnes,
      elements: tombstones.baseSnapshot.elements,
      refTables: tombstones.baseSnapshot.refTables,
    });
  }

  const suspiciousRemoteWipe = isSuspiciousAgendaRemoteWipe({
    localElements: local.elements,
    baseElements: sanitizedBase?.elements,
    remoteElements: remoteRealElements,
    remoteDeletedElementIds: remote.deletedElementIds,
    localDeletedElementIds: deletedElementSet,
  });

  let basePeopleMap: Map<number, Personne> | null = null;
  let baseElementsMap: Map<number, AgendaElement> | null = null;
  if (sanitizedBase) {
    basePeopleMap = new Map<number, Personne>();
    for (const bp of sanitizedBase.personnes) {
      basePeopleMap.set(bp.id_personne, bp);
      if (!remoteAlivePersonIds.has(bp.id_personne)) {
        remoteDeletedPersonSet.add(bp.id_personne);
      }
    }
    baseElementsMap = new Map<number, AgendaElement>();
    for (const bt of sanitizedBase.elements) {
      baseElementsMap.set(bt.id_element, bt);
      if (!suspiciousRemoteWipe && !remoteAliveElementIds.has(bt.id_element)) {
        remoteDeletedElementSet.add(bt.id_element);
      }
    }
  }

  const hasPendingTombstones = deletedPersonSet.size > 0 || deletedElementSet.size > 0;

  if (!localHasUnsyncedChanges && !hasPendingTombstones && !suspiciousRemoteWipe) {
    const cleanDeletedPersons = Array.from(remoteDeletedPersonSet).slice(-500);
    const cleanDeletedElements = Array.from(remoteDeletedElementSet).slice(-500);
    const fastRemoteFavs = parseMainMenuFavoritesParam(remote.parametres?.main_menu_favorites);
    const fastLocalFavs = parseMainMenuFavoritesParam(local.parametres?.main_menu_favorites);
    const fastResolvedFavs = fastRemoteFavs !== undefined ? fastRemoteFavs : fastLocalFavs;

    const rParams = remote.parametres || ({} as Parametres);
    const lParams = local.parametres || ({} as Parametres);
    const baseFastParams = tombstones?.baseSnapshot?.parametres;

    const fastRowsVis = rParams.header_rows_visibility !== undefined
      ? upgradeHeaderRowsVisibilityForLayout(rParams.header_rows_visibility, rParams.header_layout)
      : lParams.header_rows_visibility !== undefined
        ? upgradeHeaderRowsVisibilityForLayout(lParams.header_rows_visibility, lParams.header_layout)
        : cloneDefaultHeaderRowsVisibility();

    const fastHeaderLayout = rParams.header_layout !== undefined
      ? normalizeHeaderLayout(rParams.header_layout)
      : lParams.header_layout !== undefined
        ? normalizeHeaderLayout(lParams.header_layout)
        : cloneDefaultHeaderLayout();

    let fastIntraDayOrder: Record<string, number> | undefined;
    if (rParams.intra_day_order_map !== undefined) {
      fastIntraDayOrder = purgeDeletedFromIntraDayOrderMap(rParams.intra_day_order_map, {
        aliveRealIds: remoteAliveElementIds,
        deletedIds: remoteDeletedElementSet,
      });
    } else if (
      lParams.intra_day_order_map !== undefined &&
      baseFastParams?.intra_day_order_map === undefined
    ) {
      fastIntraDayOrder = purgeDeletedFromIntraDayOrderMap(lParams.intra_day_order_map, {
        aliveRealIds: remoteAliveElementIds,
        deletedIds: remoteDeletedElementSet,
      });
    }

    const pickFastNum = <T>(
      rVal: unknown,
      lVal: unknown,
      norm: (v: unknown) => T
    ): T | undefined => {
      if (rVal !== undefined) return norm(rVal);
      if (lVal !== undefined) return norm(lVal);
      return undefined;
    };

    const fastMenuScale = pickFastNum(rParams.menu_button_scale, lParams.menu_button_scale, normalizeMenuButtonScale);
    const fastElementBadgeScale = pickFastNum(
      rParams.element_badge_button_scale,
      lParams.element_badge_button_scale,
      normalizeElementBadgeButtonScale
    );
    const fastCheckboxSize = pickFastNum(rParams.checkbox_size, lParams.checkbox_size, normalizeCheckboxSize);
    const fastCollapseSize = pickFastNum(
      rParams.collapse_button_size,
      lParams.collapse_button_size,
      normalizeCollapseButtonSize
    );
    const fastFrameHeight = pickFastNum(
      rParams.element_frame_height,
      lParams.element_frame_height,
      normalizeElementFrameHeight
    );
    const fastFontFamily = pickFastNum(rParams.view_font_family, lParams.view_font_family, normalizeViewFontFamily);
    const fastFontSize = pickFastNum(rParams.view_font_size, lParams.view_font_size, normalizeViewFontSize);
    const fastColorCriterion = pickFastNum(
      rParams.element_color_criterion,
      lParams.element_color_criterion,
      normalizeElementColorCriterion
    );
    const fastMonthZoom = pickFastNum(rParams.calendar_month_zoom, lParams.calendar_month_zoom, normalizeCalendarZoom);
    const fastWeekZoom = pickFastNum(rParams.calendar_week_zoom, lParams.calendar_week_zoom, normalizeCalendarZoom);
    const fastDefRecUnit = pickFastNum(
      rParams.default_recurrence_unit,
      lParams.default_recurrence_unit,
      (v) => normalizeRecurrenceUnit(v, DEFAULT_RECURRENCE_UNIT)
    );
    const fastDefRecFreq = pickFastNum(
      rParams.default_recurrence_frequency,
      lParams.default_recurrence_frequency,
      (v) => normalizePositiveRecurrenceInt(v, DEFAULT_RECURRENCE_FREQUENCY)
    );
    const fastDefRecInt = pickFastNum(
      rParams.default_recurrence_interval,
      lParams.default_recurrence_interval,
      (v) => normalizePositiveRecurrenceInt(v, DEFAULT_RECURRENCE_INTERVAL)
    );
    const fastRecHorizon = pickFastNum(
      rParams.recurrence_projection_horizon_months,
      lParams.recurrence_projection_horizon_months,
      (v) => normalizeRecurrenceHorizonMonths(v, DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS)
    );
    const fastTheme = rParams.theme !== undefined
      ? normalizeAppTheme(rParams.theme)
      : lParams.theme !== undefined
        ? normalizeAppTheme(lParams.theme)
        : 'sombre';

    return {
      merged: {
        parametres: {
          ...rParams,
          theme: fastTheme,
          header_layout: fastHeaderLayout,
          header_rows_visibility: fastRowsVis,
          ...(fastColorCriterion !== undefined ? { element_color_criterion: fastColorCriterion } : {}),
          ...(fastFrameHeight !== undefined ? { element_frame_height: fastFrameHeight } : {}),
          ...(fastFontFamily !== undefined ? { view_font_family: fastFontFamily } : {}),
          ...(fastFontSize !== undefined ? { view_font_size: fastFontSize } : {}),
          ...(fastMenuScale !== undefined ? { menu_button_scale: fastMenuScale } : {}),
          ...(fastElementBadgeScale !== undefined ? { element_badge_button_scale: fastElementBadgeScale } : {}),
          ...(fastCheckboxSize !== undefined ? { checkbox_size: fastCheckboxSize } : {}),
          ...(fastCollapseSize !== undefined ? { collapse_button_size: fastCollapseSize } : {}),
          ...(fastMonthZoom !== undefined ? { calendar_month_zoom: fastMonthZoom } : {}),
          ...(fastWeekZoom !== undefined ? { calendar_week_zoom: fastWeekZoom } : {}),
          ...(fastDefRecUnit !== undefined ? { default_recurrence_unit: fastDefRecUnit } : {}),
          ...(fastDefRecFreq !== undefined ? { default_recurrence_frequency: fastDefRecFreq } : {}),
          ...(fastDefRecInt !== undefined ? { default_recurrence_interval: fastDefRecInt } : {}),
          ...(fastRecHorizon !== undefined ? { recurrence_projection_horizon_months: fastRecHorizon } : {}),
          ...(fastIntraDayOrder !== undefined ? { intra_day_order_map: fastIntraDayOrder } : {}),
          ...(fastResolvedFavs !== undefined ? { main_menu_favorites: fastResolvedFavs } : {}),
          ...(rParams.enabled_modules === undefined && remoteRefTables.etats !== undefined
            ? { enabled_modules: ['etats_personnalises'] as ArchetypeModuleId[] }
            : {}),
        },
        personnes: remotePeople.map((p) => ({ ...p })),
        elements: remoteRealElements.map((t) => ({ ...t })),
        refTables: remoteRefTables,
        ...(cleanDeletedPersons.length > 0 ? { deletedPersonIds: cleanDeletedPersons } : {}),
        ...(cleanDeletedElements.length > 0 ? { deletedElementIds: cleanDeletedElements } : {}),
      },
      needsRemotePush: false,
    };
  }

  let needsRemotePush = suspiciousRemoteWipe;
  const localDocUpdatedAt = String(local.updatedAt || '').trim();
  const remoteDocUpdatedAt = String(remote.updatedAt || '').trim();
  const baseRefTables = tombstones?.baseSnapshot?.refTables;
  const baseParams = tombstones?.baseSnapshot?.parametres;

  // 0. Fusion 3-voies des tables de référence (préservation customOrder et propagation des réinitialisations volontaires)
  const syncedLocalRefs = ensureReferenceTablesForElements(local.refTables, local.elements, {
    parametres: local.parametres,
  });
  const localRef = syncedLocalRefs.refTables;
  const moduleMerge = reconcileEtatsModuleParamsForMerge({
    localParametres: local.parametres,
    remoteParametres: remote.parametres,
    baseParametres: baseParams,
    localHasEtats: localRef.etats !== undefined,
    remoteHasEtats: remoteRefTables.etats !== undefined,
    baseHasEtats: sanitizedBase?.refTables.etats !== undefined,
    localDocUpdatedAt,
    remoteDocUpdatedAt,
  });
  const etatsModuleActiveInMerge = moduleMerge.etatsActive;
  if (moduleMerge.changedVsRemote) {
    needsRemotePush = true;
  }

  const mergedPriorites = mergeTwoRefTableLists(remoteRefTables.priorites, localRef.priorites, 'priorites', {
    baseListRaw: baseRefTables?.priorites,
    localDocUpdatedAt,
    remoteDocUpdatedAt,
  });
  const mergedStatuts = mergeTwoRefTableLists(remoteRefTables.statuts, localRef.statuts, 'statuts', {
    baseListRaw: baseRefTables?.statuts,
    localDocUpdatedAt,
    remoteDocUpdatedAt,
  });
  const mergedCategories = mergeTwoRefTableLists(remoteRefTables.categories, localRef.categories, 'categories', {
    baseListRaw: baseRefTables?.categories,
    localDocUpdatedAt,
    remoteDocUpdatedAt,
  });
  const mergedEtats = etatsModuleActiveInMerge
    ? mergeTwoRefTableLists(remoteRefTables.etats || [], localRef.etats || [], 'etats', {
        baseListRaw: baseRefTables?.etats,
        localDocUpdatedAt,
        remoteDocUpdatedAt,
      })
    : null;
  if (
    mergedPriorites.changed ||
    mergedStatuts.changed ||
    mergedCategories.changed ||
    (mergedEtats !== null && (mergedEtats.changed || remoteRefTables.etats === undefined)) ||
    (!etatsModuleActiveInMerge && remoteRefTables.etats !== undefined)
  ) {
    needsRemotePush = true;
  }
  const mergedRefTables: AgendaReferenceTables = {
    priorites: mergedPriorites.merged,
    statuts: mergedStatuts.merged,
    categories: mergedCategories.merged,
    ...(mergedEtats ? { etats: mergedEtats.merged } : {}),
  };

  // 1. Fusion des personnes (avec respect strict des suppressions locales/distantes, base 3-voies, identifiants permanents uid et horodatage le plus récent)

  const mergedPeopleMap = new Map<number, Personne>();
  const remotePersonByUid = new Map<string, Personne>();
  let maxPersonId = 0;
  for (const cp of remotePeople) {
    if (cp.id_personne > maxPersonId) maxPersonId = cp.id_personne;
    if (deletedPersonSet.has(cp.id_personne)) {
      const baseP = basePeopleMap?.get(cp.id_personne);
      if (!baseP || arePersonnesContentIdentical(baseP, cp)) {
        needsRemotePush = true;
        continue;
      }
    }
    const clonedCp = { ...cp };
    mergedPeopleMap.set(cp.id_personne, clonedCp);
    const cpUid = normalizeItemUid(clonedCp.uid);
    if (cpUid) {
      remotePersonByUid.set(cpUid, clonedCp);
    }
  }
  for (const lp of local.personnes || []) {
    if (lp && Number(lp.id_personne) > maxPersonId) {
      maxPersonId = Math.trunc(Number(lp.id_personne));
    }
  }

  const personIdRemap = new Map<number, number>();
  for (const lp of local.personnes || []) {
    if (!lp || !lp.id_personne || lp.id_personne < 1) continue;
    const lpId = Math.trunc(Number(lp.id_personne));
    const lpUid = normalizeItemUid(lp.uid);
    const normalizedLp: Personne = {
      ...lp,
      id_personne: lpId,
      ...(lpUid ? { uid: lpUid } : {}),
    };

    // Si cette personne (même uid permanent) existe déjà côté distant sous un autre id_personne réassigné
    const remoteSameUidPerson = lpUid ? remotePersonByUid.get(lpUid) : undefined;
    if (remoteSameUidPerson && remoteSameUidPerson.id_personne !== lpId) {
      const targetPersonId = remoteSameUidPerson.id_personne;
      personIdRemap.set(lpId, targetPersonId);
      const candAtTarget: Personne = { ...normalizedLp, id_personne: targetPersonId };
      if (!arePersonnesContentIdentical(remoteSameUidPerson, candAtTarget)) {
        const localPersonTs = (normalizedLp.updatedAt || localDocUpdatedAt).trim();
        const remotePersonTs = (remoteSameUidPerson.updatedAt || remoteDocUpdatedAt).trim();
        if (!(remotePersonTs && localPersonTs && remotePersonTs > localPersonTs)) {
          mergedPeopleMap.set(targetPersonId, candAtTarget);
          remotePersonByUid.set(lpUid!, candAtTarget);
          needsRemotePush = true;
        }
      }
      continue;
    }

    const basePersonAtId = basePeopleMap?.get(lpId);
    const basePersonUid = normalizeItemUid(basePersonAtId?.uid);
    const matchesBasePerson =
      Boolean(basePersonAtId) && !(lpUid && basePersonUid && lpUid !== basePersonUid);

    if (matchesBasePerson && basePersonAtId) {
      if (arePersonnesContentIdentical(basePersonAtId, normalizedLp)) {
        // Non modifié localement : on conserve la version distante (ou sa suppression distante)
        continue;
      }
      if (remoteDeletedPersonSet.has(lpId) && !mergedPeopleMap.has(lpId)) {
        // Modifié localement hors-ligne : par prudence anti-perte, on préserve l'acteur modifié face à une suppression distante concurrente
        mergedPeopleMap.set(lpId, normalizedLp);
        if (lpId > maxPersonId) maxPersonId = lpId;
        needsRemotePush = true;
        continue;
      }
    } else if (!basePeopleMap && remoteDeletedPersonSet.has(lpId) && !mergedPeopleMap.has(lpId)) {
      const localPersonTs = String(normalizedLp.updatedAt || '').trim();
      if (!(localPersonTs && remoteDocUpdatedAt && localPersonTs > remoteDocUpdatedAt)) {
        // Supprimé sur l'autre appareil (tombstone explicite dans le document distant)
        continue;
      }
    }

    const existing = mergedPeopleMap.get(lpId);
    if (!existing) {
      mergedPeopleMap.set(lpId, normalizedLp);
      if (lpId > maxPersonId) maxPersonId = lpId;
      needsRemotePush = true;
    } else {
      const existingUid = normalizeItemUid(existing.uid);
      const distinctPermanentUids = Boolean(lpUid && existingUid && lpUid !== existingUid);
      const samePermanentUid = Boolean(lpUid && existingUid && lpUid === existingUid);
      const sameName =
        normalizeTextKey(existing.prenom) === normalizeTextKey(normalizedLp.prenom) &&
        normalizeTextKey(existing.nom) === normalizeTextKey(normalizedLp.nom);

      if (!distinctPermanentUids && (samePermanentUid || sameName || matchesBasePerson)) {
        const combinedUid = lpUid || existingUid;
        if (!arePersonnesContentIdentical(existing, normalizedLp)) {
          const remoteChangedFromBase =
            !matchesBasePerson ||
            !basePersonAtId ||
            !arePersonnesContentIdentical(basePersonAtId, existing);
          const localPersonTs = (normalizedLp.updatedAt || localDocUpdatedAt).trim();
          const remotePersonTs = (existing.updatedAt || remoteDocUpdatedAt).trim();
          if (
            remoteChangedFromBase &&
            remotePersonTs &&
            localPersonTs &&
            remotePersonTs > localPersonTs
          ) {
            if (combinedUid && existing.uid !== combinedUid) {
              mergedPeopleMap.set(lpId, { ...existing, uid: combinedUid });
            }
          } else {
            mergedPeopleMap.set(lpId, {
              ...normalizedLp,
              ...(combinedUid ? { uid: combinedUid } : {}),
            });
            needsRemotePush = true;
          }
        } else if (combinedUid && existing.uid !== combinedUid) {
          mergedPeopleMap.set(lpId, { ...existing, uid: combinedUid });
          needsRemotePush = true;
        }
      } else {
        const duplicateInRemote = distinctPermanentUids
          ? undefined
          : Array.from(mergedPeopleMap.values()).find((cp) => {
              const cpUid = normalizeItemUid(cp.uid);
              if (lpUid && cpUid && lpUid !== cpUid) return false;
              return (
                normalizeTextKey(cp.prenom) === normalizeTextKey(normalizedLp.prenom) &&
                normalizeTextKey(cp.nom) === normalizeTextKey(normalizedLp.nom)
              );
            });
        if (duplicateInRemote) {
          personIdRemap.set(lpId, duplicateInRemote.id_personne);
        } else {
          const newId = ++maxPersonId;
          personIdRemap.set(lpId, newId);
          mergedPeopleMap.set(newId, { ...normalizedLp, id_personne: newId });
          needsRemotePush = true;
        }
      }
    }
  }

  // 2. Fusion des éléments (respect des suppressions locales/distantes, base 3-voies, uid permanent, anti-vidage et anti-collision d'ID séquentiel)
  const mergedElementMap = new Map<number, AgendaElement>();
  const remoteElemByUid = new Map<string, AgendaElement>();
  let maxElementId = 0;
  for (const ct of remoteRealElements) {
    if (ct.id_element > maxElementId) maxElementId = ct.id_element;
    if (deletedElementSet.has(ct.id_element)) {
      const baseElem = baseElementsMap?.get(ct.id_element);
      if (!baseElem || areElementsContentIdentical(baseElem, ct)) {
        needsRemotePush = true;
        continue;
      }
    }
    const clonedCt = { ...ct };
    mergedElementMap.set(ct.id_element, clonedCt);
    const ctUid = normalizeItemUid(clonedCt.uid);
    if (ctUid) {
      remoteElemByUid.set(ctUid, clonedCt);
    }
  }

  const localRealElements = (syncedLocalRefs.elements || []).filter(
    (t) => t && !t.isVirtualRecurrence && Number(t.id_element) >= 1
  );
  for (const rawLt of localRealElements) {
    const ltId = Math.trunc(Number(rawLt.id_element));
    if (ltId > maxElementId) maxElementId = ltId;
  }

  // Passe 2a : détection des correspondances `uid` et des collisions d'ID sur les nouveaux éléments créés simultanément hors-ligne (avec ou sans baseSnapshot)
  const elementIdRemap = new Map<number, number>();
  const collidedAllocatedOrigIds = new Set<number>();
  for (const rawLt of localRealElements) {
    const ltId = Math.trunc(Number(rawLt.id_element));
    const ltUid = normalizeItemUid(rawLt.uid);
    if (ltUid && remoteElemByUid.has(ltUid)) {
      const remoteSame = remoteElemByUid.get(ltUid)!;
      if (remoteSame.id_element !== ltId) {
        elementIdRemap.set(ltId, remoteSame.id_element);
      }
      continue;
    }
    const existingInRemote = mergedElementMap.get(ltId);
    if (!existingInRemote) continue;

    const remUid = normalizeItemUid(existingInRemote.uid);
    if (ltUid && remUid && ltUid !== remUid) {
      const newId = ++maxElementId;
      elementIdRemap.set(ltId, newId);
      collidedAllocatedOrigIds.add(ltId);
      continue;
    }

    if (baseElementsMap && !baseElementsMap.has(ltId)) {
      const candidateForCompare: AgendaElement = {
        ...rawLt,
        id_element: ltId,
        id_responsable: remapPersonField(rawLt.id_responsable, personIdRemap) || 1,
        id_demandeur: remapPersonField(rawLt.id_demandeur, personIdRemap),
        id_executant: remapPersonField(rawLt.id_executant, personIdRemap),
        id_fournisseur: remapPersonField(rawLt.id_fournisseur, personIdRemap),
        id_sous_traitant: remapPersonField(rawLt.id_sous_traitant, personIdRemap),
      };
      if (!areElementsContentIdentical(existingInRemote, candidateForCompare)) {
        const newId = ++maxElementId;
        elementIdRemap.set(ltId, newId);
        collidedAllocatedOrigIds.add(ltId);
      }
    }
  }

  const remapOptionalElementId = (val: number | null | undefined): number | null | undefined => {
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 1) return val;
    const intVal = Math.trunc(val);
    return elementIdRemap.get(intVal) ?? intVal;
  };

  for (const rawLt of localRealElements) {
    const origId = Math.trunc(Number(rawLt.id_element));
    const rawLtUid = normalizeItemUid(rawLt.uid);
    const baseEl = baseElementsMap?.get(origId);
    const baseElUid = normalizeItemUid(baseEl?.uid);
    const matchesBaseElement =
      Boolean(baseEl) &&
      !collidedAllocatedOrigIds.has(origId) &&
      !(rawLtUid && baseElUid && rawLtUid !== baseElUid);

    if (matchesBaseElement && baseEl) {
      if (areElementsContentIdentical(baseEl, rawLt)) {
        if (!suspiciousRemoteWipe || mergedElementMap.has(origId)) {
          // Non modifié localement : on respecte toute modification ou suppression légitime effectuée sur l'autre appareil
          continue;
        }
      }
      // Si modifié localement (`!areElementsContentIdentical(baseEl, rawLt)`), on ne laisse jamais un tombstone distant
      // ou un horodatage global tardif du PC (`remoteDocUpdatedAt`) détruire silencieusement la saisie hors-ligne.
    } else if (
      !baseElementsMap &&
      !collidedAllocatedOrigIds.has(origId) &&
      remoteDeletedElementSet.has(origId) &&
      !mergedElementMap.has(origId)
    ) {
      const localElemTs = String(rawLt.updatedAt || '').trim();
      if (!(localElemTs && remoteDocUpdatedAt && localElemTs > remoteDocUpdatedAt)) {
        // Supprimé sur l'autre appareil (tombstone explicite dans le document distant)
        continue;
      }
    }

    // Préservation automatique de tout acteur ou référence utilisé par cet élément créé/modifié hors-ligne
    if (!matchesBaseElement || !baseEl || !areElementsContentIdentical(baseEl, rawLt)) {
      for (const rawFk of [
        rawLt.id_responsable,
        rawLt.id_demandeur,
        rawLt.id_executant,
        rawLt.id_fournisseur,
        rawLt.id_sous_traitant,
      ]) {
        if (typeof rawFk === 'number' && Number.isFinite(rawFk) && rawFk >= 1) {
          const fkInt = Math.trunc(rawFk);
          const mappedFk = personIdRemap.get(fkInt) ?? fkInt;
          if (!mergedPeopleMap.has(mappedFk)) {
            const rescuedPerson =
              (local.personnes || []).find((p) => p && Math.trunc(Number(p.id_personne)) === fkInt) ||
              basePeopleMap?.get(fkInt);
            if (rescuedPerson) {
              mergedPeopleMap.set(mappedFk, { ...rescuedPerson, id_personne: mappedFk });
              if (mappedFk > maxPersonId) maxPersonId = mappedFk;
              needsRemotePush = true;
            }
          }
        }
      }
      const ensureRefPresent = (
        targetList: RefTableItem[],
        localCandidates: readonly RefTableItem[],
        baseCandidates: readonly RefTableItem[] | undefined,
        reqId?: string | null
      ) => {
        if (!reqId || targetList.some((it) => it.id === reqId)) return;
        const found =
          localCandidates.find((it) => it.id === reqId) ||
          (baseCandidates || []).find((it) => it.id === reqId);
        if (found) {
          targetList.push({ ...found, ordre: targetList.length + 1 });
          needsRemotePush = true;
        }
      };
      ensureRefPresent(mergedRefTables.priorites, localRef.priorites, baseRefTables?.priorites, rawLt.prioriteId);
      ensureRefPresent(mergedRefTables.statuts, localRef.statuts, baseRefTables?.statuts, rawLt.statutId);
      for (const catId of getElementCategoryIds(rawLt)) {
        ensureRefPresent(mergedRefTables.categories, localRef.categories, baseRefTables?.categories, catId);
      }
      if (mergedRefTables.etats && rawLt.etatId) {
        ensureRefPresent(mergedRefTables.etats, localRef.etats || [], baseRefTables?.etats, rawLt.etatId);
      }
    }

    const finalId = elementIdRemap.get(origId) ?? origId;
    const remappedParent = remapOptionalElementId(rawLt.id_element_parent);
    const remappedParentAlias = remapOptionalElementId(rawLt.parentId);
    const remappedParentLegacy = remapOptionalElementId(rawLt.parent_element_id);
    const lt: AgendaElement = {
      ...rawLt,
      ...(rawLtUid ? { uid: rawLtUid } : {}),
      id_element: finalId,
      ...(rawLt.id_element_parent !== undefined ? { id_element_parent: remappedParent ?? null } : {}),
      ...(rawLt.parentId !== undefined ? { parentId: remappedParentAlias ?? null } : {}),
      ...(rawLt.parent_element_id !== undefined && typeof remappedParentLegacy === 'number'
        ? { parent_element_id: remappedParentLegacy }
        : {}),
      id_responsable: remapPersonField(rawLt.id_responsable, personIdRemap) || 1,
      id_demandeur: remapPersonField(rawLt.id_demandeur, personIdRemap),
      id_executant: remapPersonField(rawLt.id_executant, personIdRemap),
      id_fournisseur: remapPersonField(rawLt.id_fournisseur, personIdRemap),
      id_sous_traitant: remapPersonField(rawLt.id_sous_traitant, personIdRemap),
    };

    const existing = mergedElementMap.get(lt.id_element);
    if (existing) {
      const combinedElemUid = normalizeItemUid(lt.uid) || normalizeItemUid(existing.uid);
      if (!areElementsContentIdentical(existing, lt)) {
        // Consolidation 3-voies fine des occurrences / exceptions d'un même élément périodique
        let mergedRecExceptionsApplied = false;
        if (matchesBaseElement && baseEl && (lt.recursif || existing.recursif || baseEl.recursif)) {
          const coreBase = { ...baseEl, id_element: lt.id_element, recurrence_exceptions: undefined };
          const coreLoc = { ...lt, recurrence_exceptions: undefined };
          const coreRem = { ...existing, recurrence_exceptions: undefined };
          const locCoreChanged = !areElementsContentIdentical(coreBase, coreLoc);
          const remCoreChanged = !areElementsContentIdentical(coreBase, coreRem);
          if (!(locCoreChanged && remCoreChanged && !areElementsContentIdentical(coreLoc, coreRem))) {
            const exKey = (x: NonNullable<AgendaElement['recurrence_exceptions']>[number]) =>
              x.origin_date ? `d:${x.origin_date}` : `i:${x.occurrence_index ?? ''}`;
            const bEx = new Map((baseEl.recurrence_exceptions || []).map((x) => [exKey(x), JSON.stringify(x)]));
            const lEx = new Map((lt.recurrence_exceptions || []).map((x) => [exKey(x), x]));
            const rEx = new Map((existing.recurrence_exceptions || []).map((x) => [exKey(x), x]));
            const keys = new Set<string>([...bEx.keys(), ...lEx.keys(), ...rEx.keys()]);
            const combinedEx: NonNullable<AgendaElement['recurrence_exceptions']> = [];
            let sameOccConflict = false;
            for (const k of keys) {
              const bs = bEx.get(k) ?? null;
              const lv = lEx.get(k);
              const rv = rEx.get(k);
              const ls = lv ? JSON.stringify(lv) : null;
              const rs = rv ? JSON.stringify(rv) : null;
              if (ls === rs) {
                if (lv) combinedEx.push(lv);
              } else if (bs !== null) {
                if (ls !== bs && rs === bs) {
                  if (lv) combinedEx.push(lv);
                } else if (ls === bs && rs !== bs) {
                  if (rv) combinedEx.push(rv);
                } else {
                  sameOccConflict = true;
                  if (lv) combinedEx.push(lv);
                }
              } else if (lv && !rv) {
                combinedEx.push(lv);
              } else if (rv && !lv) {
                combinedEx.push(rv);
              } else {
                sameOccConflict = true;
                if (lv) combinedEx.push(lv);
              }
            }
            if (!sameOccConflict) {
              combinedEx.sort((a, b) => String(a.origin_date || '').localeCompare(String(b.origin_date || '')));
              const winnerCore = locCoreChanged ? lt : existing;
              const reconciledEl: AgendaElement = {
                ...winnerCore,
                ...(combinedElemUid ? { uid: combinedElemUid } : {}),
                ...(combinedEx.length > 0
                  ? { recurrence_exceptions: combinedEx }
                  : { recurrence_exceptions: undefined }),
              };
              if (!areElementsContentIdentical(existing, reconciledEl)) {
                needsRemotePush = true;
              }
              mergedElementMap.set(lt.id_element, reconciledEl);
              mergedRecExceptionsApplied = true;
            }
          }
        }

        if (!mergedRecExceptionsApplied) {
          const remoteChangedFromBase =
            !matchesBaseElement ||
            !baseEl ||
            !areElementsContentIdentical(baseEl, existing);
          const localElemTs = (lt.updatedAt || localDocUpdatedAt).trim();
          const remoteElemTs = (existing.updatedAt || remoteDocUpdatedAt).trim();
          if (
            remoteChangedFromBase &&
            remoteElemTs &&
            localElemTs &&
            remoteElemTs > localElemTs
          ) {
            if (combinedElemUid && existing.uid !== combinedElemUid) {
              mergedElementMap.set(lt.id_element, { ...existing, uid: combinedElemUid });
            }
          } else {
            mergedElementMap.set(lt.id_element, {
              ...lt,
              ...(combinedElemUid ? { uid: combinedElemUid } : {}),
            });
            needsRemotePush = true;
          }
        }
      } else if (combinedElemUid && existing.uid !== combinedElemUid) {
        mergedElementMap.set(lt.id_element, { ...existing, uid: combinedElemUid });
        needsRemotePush = true;
      }
    } else {
      mergedElementMap.set(lt.id_element, lt);
      if (lt.id_element > maxElementId) maxElementId = lt.id_element;
      needsRemotePush = true;
    }
  }

  // Filet supplémentaire anti-vidage : si localRealElements était vide mais baseElementsMap contenait des éléments actifs victimes d'un vidage suspect
  if (suspiciousRemoteWipe && mergedElementMap.size === 0 && baseElementsMap) {
    for (const [bId, bEl] of baseElementsMap.entries()) {
      if (!deletedElementSet.has(bId)) {
        mergedElementMap.set(bId, { ...bEl });
        needsRemotePush = true;
      }
    }
  }

  const remoteResolvedRowsVis = remote.parametres?.header_rows_visibility
    ? upgradeHeaderRowsVisibilityForLayout(remote.parametres.header_rows_visibility, remote.parametres?.header_layout)
    : cloneDefaultHeaderRowsVisibility();

  const mergedParams: Parametres = {
    ...remote.parametres,
    header_layout: remote.parametres?.header_layout
      ? normalizeHeaderLayout(remote.parametres.header_layout)
      : cloneDefaultHeaderLayout(),
    header_rows_visibility: remoteResolvedRowsVis,
    ...(remote.parametres?.custom_sort_config
      ? { custom_sort_config: normalizeCustomSortConfig(remote.parametres.custom_sort_config) }
      : {}),
    ...(remote.parametres?.element_color_criterion
      ? { element_color_criterion: normalizeElementColorCriterion(remote.parametres.element_color_criterion) }
      : {}),
    ...(remote.parametres?.element_frame_height !== undefined
      ? { element_frame_height: normalizeElementFrameHeight(remote.parametres.element_frame_height) }
      : {}),
    ...(remote.parametres?.view_font_family !== undefined
      ? { view_font_family: normalizeViewFontFamily(remote.parametres.view_font_family) }
      : {}),
    ...(remote.parametres?.view_font_size !== undefined
      ? { view_font_size: normalizeViewFontSize(remote.parametres.view_font_size) }
      : {}),
    ...(remote.parametres?.menu_button_scale !== undefined
      ? { menu_button_scale: normalizeMenuButtonScale(remote.parametres.menu_button_scale) }
      : {}),
    ...(remote.parametres?.element_badge_button_scale !== undefined
      ? { element_badge_button_scale: normalizeElementBadgeButtonScale(remote.parametres.element_badge_button_scale) }
      : {}),
    ...(remote.parametres?.checkbox_size !== undefined
      ? { checkbox_size: normalizeCheckboxSize(remote.parametres.checkbox_size) }
      : {}),
    ...(remote.parametres?.collapse_button_size !== undefined
      ? { collapse_button_size: normalizeCollapseButtonSize(remote.parametres.collapse_button_size) }
      : {}),
    ...(remote.parametres?.calendar_month_zoom !== undefined
      ? { calendar_month_zoom: normalizeCalendarZoom(remote.parametres.calendar_month_zoom) }
      : {}),
    ...(remote.parametres?.calendar_week_zoom !== undefined
      ? { calendar_week_zoom: normalizeCalendarZoom(remote.parametres.calendar_week_zoom) }
      : {}),
    ...(remote.parametres?.default_recurrence_unit !== undefined
      ? { default_recurrence_unit: normalizeRecurrenceUnit(remote.parametres.default_recurrence_unit, DEFAULT_RECURRENCE_UNIT) }
      : {}),
    ...(remote.parametres?.default_recurrence_frequency !== undefined
      ? { default_recurrence_frequency: normalizePositiveRecurrenceInt(remote.parametres.default_recurrence_frequency, DEFAULT_RECURRENCE_FREQUENCY) }
      : {}),
    ...(remote.parametres?.default_recurrence_interval !== undefined
      ? { default_recurrence_interval: normalizePositiveRecurrenceInt(remote.parametres.default_recurrence_interval, DEFAULT_RECURRENCE_INTERVAL) }
      : {}),
    ...(remote.parametres?.recurrence_projection_horizon_months !== undefined
      ? { recurrence_projection_horizon_months: normalizeRecurrenceHorizonMonths(remote.parametres.recurrence_projection_horizon_months, DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS) }
      : {}),
  };
  const shouldAdoptLocalParam = (localVal: unknown, remoteVal: unknown, baseVal: unknown): boolean => {
    const localJson = JSON.stringify(localVal);
    const remoteJson = JSON.stringify(remoteVal);
    if (localJson === remoteJson) return false;
    if (baseParams) {
      const baseJson = JSON.stringify(baseVal);
      const localChanged = localJson !== baseJson;
      const remoteChanged = remoteJson !== baseJson;
      if (localChanged && !remoteChanged) return true;
      if (!localChanged && remoteChanged) return false;
      return !(remoteDocUpdatedAt && localDocUpdatedAt && remoteDocUpdatedAt > localDocUpdatedAt);
    }
    return true;
  };

  if (local.parametres?.liste_nom) {
    const localNom = local.parametres.liste_nom.trim();
    const remoteNom = (remote.parametres?.liste_nom || '').trim();
    const baseNom = (baseParams?.liste_nom || '').trim();
    if (
      localNom &&
      localNom !== remoteNom &&
      ((baseParams && shouldAdoptLocalParam(localNom, remoteNom, baseNom)) ||
        (!baseParams && localNom !== 'Travail' && (!remoteNom || remoteNom === 'Travail')))
    ) {
      mergedParams.liste_nom = localNom;
      mergedParams.liste_fichier = local.parametres.liste_fichier || `${localNom}.zip`;
      needsRemotePush = true;
    }
  }
  if (local.parametres?.header_layout !== undefined) {
    const localHeaderLayout = normalizeHeaderLayout(local.parametres.header_layout);
    const remoteHeaderLayout = remote.parametres?.header_layout
      ? normalizeHeaderLayout(remote.parametres.header_layout)
      : null;
    const baseHeaderLayout = baseParams?.header_layout ? normalizeHeaderLayout(baseParams.header_layout) : null;
    if (
      !remoteHeaderLayout ||
      isLegacyDefaultHeaderLayout(remote.parametres?.header_layout) ||
      shouldAdoptLocalParam(localHeaderLayout, remoteHeaderLayout, baseHeaderLayout)
    ) {
      if (!remoteHeaderLayout || JSON.stringify(localHeaderLayout) !== JSON.stringify(remoteHeaderLayout)) {
        mergedParams.header_layout = localHeaderLayout;
        needsRemotePush = true;
      }
    }
  } else if (!remote.parametres?.header_layout || isLegacyDefaultHeaderLayout(remote.parametres.header_layout)) {
    needsRemotePush = true;
  }
  if (local.parametres?.header_rows_visibility !== undefined) {
    const localRowsVis = upgradeHeaderRowsVisibilityForLayout(
      local.parametres.header_rows_visibility,
      local.parametres?.header_layout
    );
    const remoteRowsVis = remote.parametres?.header_rows_visibility
      ? upgradeHeaderRowsVisibilityForLayout(remote.parametres.header_rows_visibility, remote.parametres?.header_layout)
      : null;
    const baseRowsVis = baseParams?.header_rows_visibility
      ? upgradeHeaderRowsVisibilityForLayout(baseParams.header_rows_visibility, baseParams?.header_layout)
      : null;
    if (!remoteRowsVis || shouldAdoptLocalParam(localRowsVis, remoteRowsVis, baseRowsVis)) {
      if (!remoteRowsVis || JSON.stringify(localRowsVis) !== JSON.stringify(remoteRowsVis)) {
        mergedParams.header_rows_visibility = localRowsVis;
        needsRemotePush = true;
      }
    }
  } else if (
    !remote.parametres?.header_rows_visibility ||
    (isLegacyDefaultHeaderLayout(remote.parametres?.header_layout) &&
      isPreviousAllVisibleRowsDefault(remote.parametres.header_rows_visibility))
  ) {
    needsRemotePush = true;
  }
  if (local.parametres?.custom_sort_config !== undefined) {
    const localSort = normalizeCustomSortConfig(local.parametres.custom_sort_config);
    const remoteSort = remote.parametres?.custom_sort_config
      ? normalizeCustomSortConfig(remote.parametres.custom_sort_config)
      : null;
    const baseSort = baseParams?.custom_sort_config ? normalizeCustomSortConfig(baseParams.custom_sort_config) : null;
    if (!remoteSort || shouldAdoptLocalParam(localSort, remoteSort, baseSort)) {
      if (!remoteSort || JSON.stringify(localSort) !== JSON.stringify(remoteSort)) {
        mergedParams.custom_sort_config = localSort;
        needsRemotePush = true;
      }
    }
  }
  const mergeNormalizedParam = <K extends keyof Parametres>(
    key: K,
    norm: (v: unknown) => NonNullable<Parametres[K]>
  ) => {
    const rawLocal = local.parametres?.[key];
    if (rawLocal === undefined) return;
    const localVal = norm(rawLocal);
    const rawRemote = remote.parametres?.[key];
    const remoteVal = rawRemote !== undefined ? norm(rawRemote) : null;
    const rawBase = baseParams?.[key];
    const baseVal = rawBase !== undefined ? norm(rawBase) : null;
    if (remoteVal === null || shouldAdoptLocalParam(localVal, remoteVal, baseVal)) {
      if (remoteVal === null || localVal !== remoteVal) {
        (mergedParams as unknown as Record<string, unknown>)[key as string] = localVal;
        needsRemotePush = true;
      }
    }
  };
  mergeNormalizedParam('element_color_criterion', normalizeElementColorCriterion);
  mergeNormalizedParam('element_frame_height', normalizeElementFrameHeight);
  mergeNormalizedParam('view_font_family', normalizeViewFontFamily);
  mergeNormalizedParam('view_font_size', normalizeViewFontSize);
  mergeNormalizedParam('menu_button_scale', normalizeMenuButtonScale);
  mergeNormalizedParam('element_badge_button_scale', normalizeElementBadgeButtonScale);
  mergeNormalizedParam('checkbox_size', normalizeCheckboxSize);
  mergeNormalizedParam('collapse_button_size', normalizeCollapseButtonSize);
  mergeNormalizedParam('calendar_month_zoom', normalizeCalendarZoom);
  mergeNormalizedParam('calendar_week_zoom', normalizeCalendarZoom);
  const localMenuFavorites = parseMainMenuFavoritesParam(local.parametres?.main_menu_favorites);
  const remoteMenuFavorites = parseMainMenuFavoritesParam(remote.parametres?.main_menu_favorites);
  const baseMenuFavorites = parseMainMenuFavoritesParam(baseParams?.main_menu_favorites);
  if (localMenuFavorites !== undefined) {
    if (
      remoteMenuFavorites === undefined ||
      shouldAdoptLocalParam(localMenuFavorites, remoteMenuFavorites, baseMenuFavorites)
    ) {
      if (
        remoteMenuFavorites === undefined ||
        JSON.stringify(localMenuFavorites) !== JSON.stringify(remoteMenuFavorites)
      ) {
        mergedParams.main_menu_favorites = localMenuFavorites;
        needsRemotePush = true;
      }
    } else {
      mergedParams.main_menu_favorites = remoteMenuFavorites;
    }
  } else if (remoteMenuFavorites !== undefined) {
    mergedParams.main_menu_favorites = remoteMenuFavorites;
  }

  const scalarParamKeys: Array<keyof Parametres> = [
    'theme',
    'interface_mode',
    'langue',
    'fuseau_horaire',
    'suppression_jours',
    'notifications_actives',
    'notifications_muette',
    '1er_jour_semaine',
    'sauvegarde_auto_delai_minutes',
    'jours_ouvres_auto',
    'jours_non_travailles',
    'nb_max_elements_jour',
    'max_server_backups',
    'default_recurrence_unit',
    'default_recurrence_frequency',
    'default_recurrence_interval',
    'recurrence_projection_horizon_months',
  ];
  for (const key of scalarParamKeys) {
    const rawLocalVal = local.parametres?.[key];
    if (rawLocalVal === undefined) continue;
    const normParamVal = (val: unknown): unknown => {
      if (val === undefined) return undefined;
      if (key === 'theme') return normalizeAppTheme(val);
      if (key === 'jours_non_travailles') return normalizeNonWorkingDays(val, [...DEFAULT_NON_WORKING_DAYS]);
      if (key === 'nb_max_elements_jour') return normalizeMaxElementsPerDay(val, DEFAULT_MAX_ELEMENTS_PER_DAY);
      if (key === 'max_server_backups') return normalizeMaxServerBackups(val, DEFAULT_MAX_SERVER_BACKUPS);
      if (key === 'default_recurrence_unit') return normalizeRecurrenceUnit(val, DEFAULT_RECURRENCE_UNIT);
      if (key === 'default_recurrence_frequency') return normalizePositiveRecurrenceInt(val, DEFAULT_RECURRENCE_FREQUENCY);
      if (key === 'default_recurrence_interval') return normalizePositiveRecurrenceInt(val, DEFAULT_RECURRENCE_INTERVAL);
      if (key === 'recurrence_projection_horizon_months') {
        return normalizeRecurrenceHorizonMonths(val, DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS);
      }
      return val;
    };
    const localVal = normParamVal(rawLocalVal);
    const remoteVal = normParamVal(remote.parametres?.[key]);
    const baseVal = baseParams ? normParamVal(baseParams[key]) : undefined;
    if (baseParams) {
      if (shouldAdoptLocalParam(localVal, remoteVal, baseVal)) {
        (mergedParams as unknown as Record<string, unknown>)[key] = localVal;
        needsRemotePush = true;
      }
    } else if (
      remoteVal === undefined ||
      (JSON.stringify(localVal) !== JSON.stringify(remoteVal) &&
        !(remoteDocUpdatedAt && localDocUpdatedAt && remoteDocUpdatedAt > localDocUpdatedAt))
    ) {
      (mergedParams as unknown as Record<string, unknown>)[key] = localVal;
      needsRemotePush = true;
    }
  }

  if (moduleMerge.resolvedEnabledModules !== undefined) {
    mergedParams.enabled_modules = moduleMerge.resolvedEnabledModules;
    if (moduleMerge.etatsActive && !moduleMerge.shouldDeleteTemplateId && moduleMerge.resolvedTemplateId) {
      mergedParams.etats_template_id = moduleMerge.resolvedTemplateId;
    } else {
      delete mergedParams.etats_template_id;
    }
  } else {
    delete mergedParams.enabled_modules;
    delete mergedParams.etats_template_id;
  }

  const finalSanitized = sanitizeAgendaRelationalIntegrity({
    parametres: mergedParams,
    personnes: Array.from(mergedPeopleMap.values()).sort((a, b) => a.id_personne - b.id_personne),
    elements: Array.from(mergedElementMap.values()).sort((a, b) => a.id_element - b.id_element),
    refTables: mergedRefTables,
  });
  if (finalSanitized.repairedPersonRefs > 0 || finalSanitized.repairedParentRefs > 0) {
    needsRemotePush = true;
  }

  const finalAlivePersonIds = new Set<number>(finalSanitized.personnes.map((p) => p.id_personne));
  const finalAliveElementIds = new Set<number>(finalSanitized.elements.map((t) => t.id_element));

  const combinedDeletedPersons = Array.from(
    new Set<number>([...remoteDeletedPersonSet, ...deletedPersonSet])
  )
    .filter((id) => !finalAlivePersonIds.has(id))
    .slice(-500);

  const combinedDeletedElements = Array.from(
    new Set<number>([...remoteDeletedElementSet, ...deletedElementSet])
  )
    .filter((id) => !finalAliveElementIds.has(id))
    .slice(-500);

  // Fusion 3-voies de l'ordre manuel intra-journée / vues (`intra_day_order_map`) avec remappage et purge des suppressions
  const hasLocalIntraDayField = local.parametres?.intra_day_order_map !== undefined;
  const hasRemoteIntraDayField = remote.parametres?.intra_day_order_map !== undefined;
  if (hasLocalIntraDayField || hasRemoteIntraDayField) {
    const rawLocalIntra = normalizeIntraDayOrderMap(local.parametres?.intra_day_order_map);
    const localIntra = remapIntraDayOrderMapIds(rawLocalIntra, elementIdRemap);
    const remoteIntra = normalizeIntraDayOrderMap(remote.parametres?.intra_day_order_map);
    const baseIntra =
      baseParams?.intra_day_order_map !== undefined
        ? normalizeIntraDayOrderMap(baseParams.intra_day_order_map)
        : null;

    const remoteIsNewerDoc = Boolean(
      remoteDocUpdatedAt && localDocUpdatedAt && remoteDocUpdatedAt > localDocUpdatedAt
    );
    const baseHadEntries = baseIntra !== null && Object.keys(baseIntra).length > 0;
    const localUnchangedFromBase =
      baseIntra !== null && JSON.stringify(rawLocalIntra) === JSON.stringify(baseIntra);
    const remoteUnchangedFromBase =
      baseIntra !== null && JSON.stringify(remoteIntra) === JSON.stringify(baseIntra);

    let mergedIntra: Record<string, number> = {};
    if (
      baseHadEntries &&
      hasLocalIntraDayField &&
      Object.keys(localIntra).length === 0 &&
      (remoteUnchangedFromBase || !remoteIsNewerDoc)
    ) {
      mergedIntra = {};
    } else if (
      baseHadEntries &&
      hasRemoteIntraDayField &&
      Object.keys(remoteIntra).length === 0 &&
      (localUnchangedFromBase || remoteIsNewerDoc)
    ) {
      mergedIntra = {};
    } else {
      const candidateKeys = new Set<string>([
        ...Object.keys(remoteIntra),
        ...Object.keys(localIntra),
      ]);
      for (const k of candidateKeys) {
        const inR = Object.prototype.hasOwnProperty.call(remoteIntra, k);
        const inL = Object.prototype.hasOwnProperty.call(localIntra, k);
        const inB = baseIntra !== null && Object.prototype.hasOwnProperty.call(baseIntra, k);
        if (inR && inL) {
          if (remoteIntra[k] === localIntra[k]) {
            mergedIntra[k] = localIntra[k];
          } else if (inB && baseIntra) {
            const lChanged = localIntra[k] !== baseIntra[k];
            const rChanged = remoteIntra[k] !== baseIntra[k];
            if (lChanged && !rChanged) mergedIntra[k] = localIntra[k];
            else if (!lChanged && rChanged) mergedIntra[k] = remoteIntra[k];
            else mergedIntra[k] = remoteIsNewerDoc ? remoteIntra[k] : localIntra[k];
          } else {
            mergedIntra[k] = remoteIsNewerDoc ? remoteIntra[k] : localIntra[k];
          }
        } else if (inL && !inR) {
          if (inB && baseIntra && localIntra[k] === baseIntra[k]) {
            continue;
          }
          mergedIntra[k] = localIntra[k];
        } else if (inR && !inL) {
          if (inB && baseIntra && remoteIntra[k] === baseIntra[k] && hasLocalIntraDayField) {
            continue;
          }
          mergedIntra[k] = remoteIntra[k];
        }
      }
    }

    const purgedIntra = purgeDeletedFromIntraDayOrderMap(mergedIntra, {
      aliveRealIds: finalAliveElementIds,
      deletedIds: combinedDeletedElements,
    });
    mergedParams.intra_day_order_map = purgedIntra;
    if (!hasRemoteIntraDayField && Object.keys(purgedIntra).length > 0) {
      needsRemotePush = true;
    } else if (hasRemoteIntraDayField && JSON.stringify(purgedIntra) !== JSON.stringify(remoteIntra)) {
      needsRemotePush = true;
    }
  }

  return {
    merged: {
      parametres: mergedParams,
      personnes: finalSanitized.personnes,
      elements: finalSanitized.elements,
      refTables: finalSanitized.refTables,
      ...(combinedDeletedPersons.length > 0 ? { deletedPersonIds: combinedDeletedPersons } : {}),
      ...(combinedDeletedElements.length > 0 ? { deletedElementIds: combinedDeletedElements } : {}),
    },
    needsRemotePush,
  };
}

/**
 * Retourne le sens actif ('asc' | 'desc') du critère `ordre` dans la configuration de tri active.
 */
export function getActiveOrderDirection(
  customConfig?: SortRule[] | null
): 'asc' | 'desc' {
  const cfg = Array.isArray(customConfig) && customConfig.length > 0 ? customConfig : DEFAULT_SORT_CONFIG;
  const found = cfg.find((r) => r && r.field === 'ordre');
  return found?.direction === 'desc' ? 'desc' : 'asc';
}

/**
 * Filtre multicritère et sélection multiple (Vues « Carnet de route » et « Journée »).
 * Regroupe dynamiquement les 5 familles : Catégories, Priorités, Statuts, Unités de périodicité et Personnes.
 */
export type MultiCriteriaGroupKey =
  | 'categories'
  | 'priorites'
  | 'statuts'
  | 'etats'
  | 'unites_periodicite'
  | 'personnes';

export const MULTI_CRITERIA_GROUP_KEYS: readonly MultiCriteriaGroupKey[] = [
  'categories',
  'priorites',
  'statuts',
  'unites_periodicite',
  'personnes',
];

export interface MultiCriteriaFilterState {
  categories: string[];
  priorites: string[];
  statuts: string[];
  etats?: string[];
  filter_etats?: string[];
  unites_periodicite: string[];
  personnes: string[];
  onlyDuplicates?: boolean;
}

export interface MultiCriteriaOptionItem {
  id: string;
  label: string;
  color?: string;
}

export interface MultiCriteriaGroupMeta {
  key: MultiCriteriaGroupKey;
  title: string;
  allLabel: 'Toutes' | 'Tous';
  allSummaryLabel: string;
  options: MultiCriteriaOptionItem[];
}

export function createEmptyMultiCriteriaFilter(options?: {
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
}): MultiCriteriaFilterState {
  const includeEtats =
    options === undefined
      ? true
      : options.enabledModules !== undefined
        ? normalizeEnabledModuleIds(options.enabledModules).includes('etats_personnalises')
        : isArchetypeModuleEnabled(options.parametres, 'etats_personnalises');
  return {
    categories: [],
    priorites: [],
    statuts: [],
    ...(includeEtats ? { etats: [] } : {}),
    unites_periodicite: [],
    personnes: [],
    onlyDuplicates: false,
  };
}

export function buildMultiCriteriaGroups(
  refTables?: Partial<AgendaReferenceTables>,
  personnes?: Personne[],
  options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
): MultiCriteriaGroupMeta[] {
  const defaults = createDefaultReferenceTables();
  const categories = refTables?.categories ?? defaults.categories;
  const priorites = refTables?.priorites?.length ? refTables.priorites : defaults.priorites;
  const statuts = refTables?.statuts?.length ? refTables.statuts : defaults.statuts;
  const people = Array.isArray(personnes) ? personnes : [];
  const etatsEnabled = isEtatsModuleEnabledForFiltering(refTables, options);
  const etats = Array.isArray(refTables?.etats) ? refTables.etats : [];

  const groups: MultiCriteriaGroupMeta[] = [
    {
      key: 'categories',
      title: 'Catégories',
      allLabel: 'Toutes',
      allSummaryLabel: 'Toutes catégories',
      options: [
        { id: '__none__', label: 'Sans catégorie', color: '#64748b' },
        ...categories.map((c) => ({ id: c.id, label: c.nom, color: c.couleur })),
      ],
    },
    {
      key: 'priorites',
      title: 'Priorités',
      allLabel: 'Toutes',
      allSummaryLabel: 'Toutes priorités',
      options: priorites.map((p) => ({ id: p.id, label: p.nom, color: p.couleur })),
    },
    {
      key: 'statuts',
      title: 'Statuts',
      allLabel: 'Tous',
      allSummaryLabel: 'Tous statuts',
      options: statuts.map((s) => ({ id: s.id, label: s.nom, color: s.couleur })),
    },
  ];
  if (etatsEnabled) {
    groups.push({
      key: 'etats',
      title: 'États',
      allLabel: 'Tous',
      allSummaryLabel: 'Tous états',
      options: [
        { id: '__none__', label: 'Sans état', color: '#64748b' },
        ...etats.map((e) => ({ id: e.id, label: e.nom, color: e.couleur })),
      ],
    });
  }
  groups.push(
    {
      key: 'unites_periodicite',
      title: 'Unités de périodicité',
      allLabel: 'Toutes',
      allSummaryLabel: 'Toutes unités',
      options: [
        { id: '__ponctuel__', label: 'Ponctuel (sans récurrence)', color: '#64748b' },
        { id: '__recurrent__', label: 'Récurrent (toutes unités)', color: '#06b6d4' },
        { id: 'unit:jour', label: 'Unité : Jour', color: '#06b6d4' },
        { id: 'unit:semaine', label: 'Unité : Semaine', color: '#0ea5e9' },
        { id: 'unit:mois', label: 'Unité : Mois', color: '#6366f1' },
        { id: 'unit:annee', label: 'Unité : Année', color: '#8b5cf6' },
      ],
    },
    {
      key: 'personnes',
      title: 'Personnes',
      allLabel: 'Toutes',
      allSummaryLabel: 'Toutes personnes',
      options: [
        { id: '__none__', label: 'Sans personne' },
        ...people.map((p) => ({
          id: String(p.id_personne),
          label: formatPersonName(p),
        })),
      ],
    }
  );
  return groups;
}

export function normalizeMultiCriteriaFilter(
  state?: Partial<MultiCriteriaFilterState> | null,
  groups?: MultiCriteriaGroupMeta[]
): MultiCriteriaFilterState {
  const hasEtatsGroup = Array.isArray(groups) ? groups.some((g) => g.key === 'etats') : true;
  if (!state || typeof state !== 'object') {
    return createEmptyMultiCriteriaFilter(hasEtatsGroup ? undefined : { enabledModules: [] });
  }
  const groupByKey = new Map<MultiCriteriaGroupKey, MultiCriteriaGroupMeta>();
  if (Array.isArray(groups)) {
    for (const g of groups) {
      groupByKey.set(g.key, g);
    }
  }

  const normalizeList = (key: MultiCriteriaGroupKey): string[] => {
    const raw =
      key === 'etats'
        ? [...(Array.isArray(state.etats) ? state.etats : []), ...(Array.isArray(state.filter_etats) ? state.filter_etats : [])]
        : state[key];
    if (!Array.isArray(raw)) return [];
    const rawSet = new Set(
      raw
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter(Boolean)
    );
    if (Array.isArray(groups)) {
      const meta = groupByKey.get(key);
      if (!meta) return key === 'etats' ? [] : Array.from(rawSet);
      return meta.options.filter((o) => rawSet.has(o.id)).map((o) => o.id);
    }
    return Array.from(rawSet);
  };

  return {
    categories: normalizeList('categories'),
    priorites: normalizeList('priorites'),
    statuts: normalizeList('statuts'),
    ...(hasEtatsGroup ? { etats: normalizeList('etats') } : {}),
    unites_periodicite: normalizeList('unites_periodicite'),
    personnes: normalizeList('personnes'),
    onlyDuplicates: Boolean(state.onlyDuplicates),
  };
}

export function isMultiCriteriaFilterActive(
  state?: Partial<MultiCriteriaFilterState> | null,
  options?: {
    refTables?: Partial<AgendaReferenceTables> | null;
    parametres?: Partial<Parametres> | null;
    enabledModules?: readonly string[] | null;
  }
): boolean {
  if (!state || typeof state !== 'object') return false;
  if (state.onlyDuplicates) return true;
  if (MULTI_CRITERIA_GROUP_KEYS.some((k) => Array.isArray(state[k]) && state[k]!.length > 0)) {
    return true;
  }
  const hasEtats =
    (Array.isArray(state.etats) && state.etats.length > 0) ||
    (Array.isArray(state.filter_etats) && state.filter_etats.length > 0);
  if (!hasEtats) return false;
  if (options && (options.refTables !== undefined || options.parametres !== undefined || options.enabledModules !== undefined)) {
    return isEtatsModuleEnabledForFiltering(options.refTables, options);
  }
  return true;
}

export function toggleMultiCriteriaGroupAll(
  state: Partial<MultiCriteriaFilterState> | null | undefined,
  groupKey: MultiCriteriaGroupKey,
  groups: MultiCriteriaGroupMeta[]
): MultiCriteriaFilterState {
  const normalized = normalizeMultiCriteriaFilter(state, groups);
  const group = groups.find((g) => g.key === groupKey);
  if (!group || group.options.length === 0) {
    return normalized;
  }
  const currentList = Array.isArray(normalized[groupKey]) ? normalized[groupKey]! : [];
  const allSelected = currentList.length === group.options.length;
  return {
    ...normalized,
    [groupKey]: allSelected ? [] : group.options.map((o) => o.id),
  };
}

export function toggleMultiCriteriaOption(
  state: Partial<MultiCriteriaFilterState> | null | undefined,
  groupKey: MultiCriteriaGroupKey,
  optionId: string,
  groups: MultiCriteriaGroupMeta[]
): MultiCriteriaFilterState {
  const normalized = normalizeMultiCriteriaFilter(state, groups);
  const cleanId = String(optionId || '').trim();
  if (!cleanId) return normalized;
  const currentList = Array.isArray(normalized[groupKey]) ? normalized[groupKey]! : [];
  const currentSet = new Set(currentList);
  if (currentSet.has(cleanId)) {
    currentSet.delete(cleanId);
  } else {
    currentSet.add(cleanId);
  }
  return normalizeMultiCriteriaFilter(
    {
      ...normalized,
      [groupKey]: Array.from(currentSet),
    },
    groups
  );
}

export function doesMultiCriteriaIncludeStatusCode(
  state: Partial<MultiCriteriaFilterState> | null | undefined,
  refTables: Partial<AgendaReferenceTables> | undefined,
  systemCode: 'termine' | 'supprime'
): boolean {
  if (!state || !Array.isArray(state.statuts) || state.statuts.length === 0) return false;
  const statuts = refTables?.statuts?.length ? refTables.statuts : DEFAULT_STATUTS;
  const selectedSet = new Set(state.statuts);
  return statuts.some((s) => selectedSet.has(s.id) && s.systemCode === systemCode);
}

export function filterElementsByMultiCriteria(
  elements: AgendaElement[],
  state: Partial<MultiCriteriaFilterState> | null | undefined,
  refTables?: Partial<AgendaReferenceTables>,
  personnes?: Personne[],
  allElementsPool?: AgendaElement[],
  options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
): AgendaElement[] {
  if (!state || !isMultiCriteriaFilterActive(state, { refTables, ...options })) {
    return [...(elements || [])];
  }
  const etatsEnabled = isEtatsModuleEnabledForFiltering(refTables, options);
  const groups = buildMultiCriteriaGroups(refTables, personnes, options);
  const normalized = normalizeMultiCriteriaFilter(state, groups);

  const pool = allElementsPool && allElementsPool.length > 0 ? allElementsPool : elements;
  const duplicateKeys = normalized.onlyDuplicates
    ? findDuplicateElementTitleKeys(pool, refTables)
    : null;

  const catSet = new Set(normalized.categories);
  const prioSet = new Set(normalized.priorites);
  const statSet = new Set(normalized.statuts);
  const etatSet = new Set(etatsEnabled && Array.isArray(normalized.etats) ? normalized.etats : []);
  const unitSet = new Set(normalized.unites_periodicite);
  const persSet = new Set(normalized.personnes);

  return (elements || []).filter((t) => {
    if (!t) return false;

    if (duplicateKeys) {
      if (t.isVirtualRecurrence || !(t.id_element > 0) || t.isTrash) return false;
      const statCode = getEffectiveStatusSystemCode(t, refTables);
      if (statCode === 'termine' || t.statut === 'Terminé' || statCode === 'supprime' || t.statut === 'Supprimé') {
        return false;
      }
      const key = normalizeDuplicateTitleKey(t.titre_element);
      if (!key || !duplicateKeys.has(key)) return false;
    }

    if (catSet.size > 0) {
      const elementCatIds = getElementCategoryIds(t);
      if (elementCatIds.length === 0) {
        if (!catSet.has('__none__')) return false;
      } else {
        const matchesAny = elementCatIds.some((cid) => catSet.has(cid));
        if (!matchesAny) return false;
      }
    }

    if (prioSet.size > 0) {
      const prioItem = resolveRefItemForElement(refTables, 'priorites', t);
      const effectivePrioId = prioItem?.id || (t.prioriteId ? String(t.prioriteId).trim() : '');
      if (!effectivePrioId || !prioSet.has(effectivePrioId)) return false;
    }

    if (statSet.size > 0) {
      const statItem = resolveRefItemForElement(refTables, 'statuts', t);
      const specFallback = !statItem ? getSystemLockedStatusSpec(t.statutId || t.statut) : null;
      const fallbackList = refTables?.statuts?.length ? refTables.statuts : DEFAULT_STATUTS;
      const resolvedByCode =
        !statItem && specFallback
          ? fallbackList.find((s) => s.systemCode === specFallback.systemCode)
          : undefined;
      const effectiveStatId =
        statItem?.id || resolvedByCode?.id || (t.statutId ? String(t.statutId).trim() : '');
      if (!effectiveStatId || !statSet.has(effectiveStatId)) return false;
    }

    if (etatsEnabled && etatSet.size > 0) {
      const etatItem = resolveRefItemForElement(refTables, 'etats', t);
      const effectiveEtatId = etatItem?.id || (typeof t.etatId === 'string' ? t.etatId.trim() : '');
      const effectiveEtatNom = etatItem?.nom || (typeof t.etat === 'string' ? t.etat.trim() : '');
      if (!effectiveEtatId && !effectiveEtatNom) {
        if (!etatSet.has('__none__')) return false;
      } else if (!effectiveEtatId || !etatSet.has(effectiveEtatId)) {
        return false;
      }
    }

    if (unitSet.size > 0) {
      const spec = resolveEffectiveRecurrenceSpec(t, refTables);
      const matchesPonctuel = unitSet.has('__ponctuel__') && spec.unit === 'aucune';
      const matchesRecurrent = unitSet.has('__recurrent__') && spec.unit !== 'aucune';
      const matchesUnit = spec.unit !== 'aucune' && unitSet.has(`unit:${spec.unit}`);
      if (!matchesPonctuel && !matchesRecurrent && !matchesUnit) {
        return false;
      }
    }

    if (persSet.size > 0) {
      const actorIds = [
        t.id_responsable,
        t.id_demandeur,
        t.id_executant,
        t.id_fournisseur,
        t.id_sous_traitant,
      ]
        .filter((id): id is number => typeof id === 'number' && id > 0)
        .map((id) => String(id));
      if (actorIds.length === 0) {
        if (!persSet.has('__none__')) return false;
      } else if (!actorIds.some((id) => persSet.has(id))) {
        return false;
      }
    }

    return true;
  });
}

export function formatMultiCriteriaSummary(
  state: Partial<MultiCriteriaFilterState> | null | undefined,
  groups: MultiCriteriaGroupMeta[],
  separator: string = ' · ',
  emptyLabel: string = 'Tous critères'
): string {
  const normalized = normalizeMultiCriteriaFilter(state, groups);
  const tokens: string[] = [];

  if (normalized.onlyDuplicates) {
    tokens.push('Doublons (même titre)');
  }

  for (const group of groups) {
    const selectedIds = Array.isArray(normalized[group.key]) ? normalized[group.key]! : [];
    if (selectedIds.length === 0) continue;
    if (group.options.length > 0 && selectedIds.length === group.options.length) {
      tokens.push(group.allSummaryLabel);
    } else {
      const selSet = new Set(selectedIds);
      for (const opt of group.options) {
        if (selSet.has(opt.id)) {
          tokens.push(opt.label);
        }
      }
    }
  }

  return tokens.length > 0 ? tokens.join(separator) : emptyLabel;
}
