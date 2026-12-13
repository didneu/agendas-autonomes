/**
 * @file src/ui/views/listAndDailyViews.ts
 * @description Rendu modulaire du Carnet de Route (`renderListView`) et de la Vue Journalière
 * (`renderCalendarDailyView`), routeur central de vues (`renderActiveView`), moteurs locaux de tri,
 * filtrage unifié, recherche/Regex contextuelle, récurrences virtuelles, sélection multiple et
 * glisser-déposer hiérarchique unifié (souris HTML5 + appui long tactile + autoscroll + verrouillage d'imbrication).
 */

import {
  generateVirtualRecurrences as domainGenerateVirtualRecurrences,
  adjustToNextBusinessDay as domainAdjustToNextBusinessDay,
  calculateNextOccurrence as domainCalculateNextOccurrence,
  compareElementsByRefTableCriterion,
  compareElementsByCategoriesCriterion,
  compareElementsByPeriodicityUnitAndFrequency,
  deduplicateElements,
  sortElements as domainSortElements,
  getActiveOrderDirection,
  shouldUpdateDateOnElementDrop,
  dissociateVirtualOccurrence,
  reconcileMovedRecurringException,
  applyAgendaOccurrenceOrElementDrop,
  getRecurrenceExceptionParentId,
  reorderElementListByVisibleOrder,
  reparentAndReorderElementHierarchy,
  computeHierarchyHoverZone,
  canAssignParentElement,
  filterElements as domainFilterElements,
  filterElementsByMultiCriteria,
  buildExpandedElementSearchCorpus,
  expandRegexContextualBranchElements,
  expandIsolatedSearchBranchElements,
  parseBooleanSearchQuery,
  evaluateBooleanSearchAst,
  buildNestedElementTree,
  collectTreeBranchAccordionKeys,
  collectVisibleSelectableElementIdsFromTree,
  computeSelectAllCheckboxState,
  applyGlobalSelectAllToggle,
  shouldSuppressElementDragForTextSelection, shouldSuppressElementClickForTextSelection,
  computeNextActiveOccurrenceIso,
  defaultIncrementalProjectionCache,
  ensureReadableElementTextColor,
  formatDayHeaderShortYearFR,
  type AgendaElement,
  type AgendaReferenceTables,
  type SortRule,
} from '../../logic.ts';
import { clayIconSvg } from '../core/clay3dIcons.ts';

import {
  AppState,
  DEFAULT_SORT_CONFIG,
  WEEKDAY_NAME_TO_INDEX,
  computeReorderedIds,
  countActiveLeafElementsInTreeLocal,
  createElementsHierarchyIndexLocal,
  escapeHtml,
  filterActiveLeafElementsLocal,
  findRefItem,
  formatDateFR,
  formatDateISO,
  formatDateLongFR,
  formatDayHeaderFR,
  formatPersonName,
  getActiveDescendantIdsLocal,
  getAllDescendantIdsLocal,
  getBusinessDaysConfig,
  getElementCategoriesMeta,
  getElementIntraDayKey,
  getElementRecurrenceLabelLocal,
  getElementRefItem,
  getElementStatusCode,
  getFormattedElementTitleLocal,
  getNowDateInActiveTimezone,
  getPriorityWeight,
  getRecurrenceHorizonEndDateLocal,
  getSubElementCompletionRatioLocal,
  getSubElementCountsLocal,
  getTodayISO,
  getUiCoreCallbacks,
  isCompletedFilterActiveLocal,
  isDailyCardExpanded,
  isListCardExpanded,
  isLongPressSuppressingClick,
  isTextSearchQueryActive,
  isTrashFilterActiveLocal,
  normalizeMaxElementsPerDayValue,
  normalizeNonWorkingDays,
  persistActiveView,
  registerUiCoreCallbacks,
  reorderIntraDayElements,
  resetAllListAndDailyExpandedCards,
  saveIntraDayOrderMap,
  setDailyCardExpanded,
  setListCardExpanded,
  shiftElementDescendantsDatesLocal,
  showToast,
  suppressPostPointerDragClick,
  validateParentTransitionLocal,
} from '../core/appStateStore.ts';

import { saveStateToStorage } from '../core/persistenceAndSyncUi.ts';

import {
  getElementCriterionVisuals,
  getPriorityMeta,
  isDarkThemeActive,
} from '../core/themeAndTypographyUi.ts';

import { updateMonthlyViewportFit } from './calendarZoomAndTouchTooltips.ts';

import {
  getFilterSearchSignatureLocal,
  isFilterOrSearchActiveLocal,
  isMultiCriteriaFilterActiveLocal,
  syncDndNestingButtonsUI,
  syncHeaderCustomSortButtonUI,
  syncStickyHeaderOffsets,
  updateCounters,
} from './headerController.ts';

import {
  bindElementTitleExpandToggle,
  bindScopedExtendedMediaClicks,
  buildElementTitleWithCounterMarkup,
  buildExtendedMediaStripMarkup,
  cancelPendingProgressiveListRender,
  registerSurgicalViewHostHooks,
  renderElementEtatBadgeHtml,
  renderListRootTreeWithProgressiveSupport,
  trySurgicalSingleCardUpdate,
} from './surgicalAndProgressiveView.ts';

/* ==========================================================================
   BADGES CATÉGORIES & DÉLÉGATION D'ACCORDÉON MULTI-CATÉGORIES
   ========================================================================== */
export function renderCategoryBadgeHtml(element: AgendaElement | null | undefined): string {
  const categories = getElementCategoriesMeta(element);
  if (!categories || categories.length === 0) return '';
  const isDark = isDarkThemeActive();
  if (categories.length === 1) {
    const cat = categories[0];
    const readableCatText = ensureReadableElementTextColor(cat.couleur, isDark, 'leaf');
    return `<span class="badge-category" style="--cat-color: ${escapeHtml(cat.couleur)}; --cat-text-color: ${escapeHtml(readableCatText)};" title="Catégorie : ${escapeHtml(cat.nom)}"><span class="badge-category-dot"></span>${escapeHtml(cat.nom)}</span>`;
  }
  const tidKey = String(element?.id_element ?? '');
  const isCatExpanded = Boolean(tidKey && AppState.expandedElementCategories?.has(tidKey));
  const first = categories[0];
  const firstReadableText = ensureReadableElementTextColor(first.couleur, isDark, 'leaf');
  const remainingCount = categories.length - 1;
  const allBadgesHtml = categories
    .map(
      (c) => {
        const readableText = ensureReadableElementTextColor(c.couleur, isDark, 'leaf');
        return `
          <span class="badge-category" style="--cat-color: ${escapeHtml(c.couleur)}; --cat-text-color: ${escapeHtml(readableText)};" title="Catégorie : ${escapeHtml(c.nom)}">
            <span class="badge-category-dot"></span>${escapeHtml(c.nom)}
          </span>
        `;
      }
    )
    .join('');

  return `
          <span class="badge-categories-wrapper" data-element-id="${escapeHtml(tidKey)}">
            <span class="badge-categories-collapsed" style="display: ${isCatExpanded ? 'none' : 'inline-flex'};">
              <span class="badge-category" style="--cat-color: ${escapeHtml(first.couleur)}; --cat-text-color: ${escapeHtml(firstReadableText)};" title="Catégorie : ${escapeHtml(first.nom)}">
                <span class="badge-category-dot"></span>${escapeHtml(first.nom)}
              </span>
              <button type="button" class="btn-toggle-element-categories" data-element-id="${escapeHtml(tidKey)}" aria-expanded="${isCatExpanded ? 'true' : 'false'}" title="Déplier toutes les catégories (${categories.length})" aria-label="Déplier les ${categories.length} catégories">
                +${remainingCount} ▾
              </button>
            </span>
            <span class="badge-categories-expanded" style="display: ${isCatExpanded ? 'inline-flex' : 'none'};">
              ${allBadgesHtml}
              <button type="button" class="btn-toggle-element-categories" data-element-id="${escapeHtml(tidKey)}" aria-expanded="${isCatExpanded ? 'true' : 'false'}" title="Replier les catégories" aria-label="Replier les catégories">
                ▴
              </button>
            </span>
          </span>
        `;
}

let categoryBadgeDelegatedBound = false;
export function ensureCategoryBadgeDelegatedClickBound(): void {
  if (categoryBadgeDelegatedBound || typeof document === 'undefined') return;
  categoryBadgeDelegatedBound = true;
  document.addEventListener('click', (e) => {
    const tgt = e.target instanceof Element ? e.target : null;
    const toggleBtn = tgt ? tgt.closest('.btn-toggle-element-categories') : null;
    if (!toggleBtn) return;
    e.preventDefault();
    e.stopPropagation();
    const tidKey = String(toggleBtn.getAttribute('data-element-id') || '').trim();
    if (!tidKey) return;
    const willExpand = !AppState.expandedElementCategories.has(tidKey);
    if (willExpand) {
      AppState.expandedElementCategories.add(tidKey);
    } else {
      AppState.expandedElementCategories.delete(tidKey);
    }
    document.querySelectorAll<HTMLElement>('.badge-categories-wrapper').forEach((wrapper) => {
      if (wrapper.getAttribute('data-element-id') !== tidKey) return;
      const colEl = wrapper.querySelector<HTMLElement>('.badge-categories-collapsed');
      const expEl = wrapper.querySelector<HTMLElement>('.badge-categories-expanded');
      if (colEl) colEl.style.display = willExpand ? 'none' : 'inline-flex';
      if (expEl) expEl.style.display = willExpand ? 'inline-flex' : 'none';
      wrapper.querySelectorAll('.btn-toggle-element-categories').forEach((b) => {
        b.setAttribute('aria-expanded', willExpand ? 'true' : 'false');
      });
    });
  });
}

if (typeof document !== 'undefined') {
  ensureCategoryBadgeDelegatedClickBound();
}

/* ==========================================================================
   ARBORESCENCE HIÉRARCHIQUE, COMPTEURS DE SOUS-ÉLÉMENTS & CELLULES CALENDRIER
   ========================================================================== */
export function hasValidParentLocal(
  element: AgendaElement | null | undefined,
  elementsList: AgendaElement[] = AppState.elements
): boolean {
  if (!element) return false;
  const pid =
    typeof element.parentId === 'number' && element.parentId > 0 ? Math.trunc(element.parentId) : null;
  if (!pid) return false;
  if (!element.isVirtualRecurrence && element.id_element === pid) return false;
  if (element.isVirtualRecurrence && element.parent_element_id === pid) return false;
  return (elementsList || []).some((x) => x && !x.isVirtualRecurrence && x.id_element === pid);
}

export function renderElementTitleWithCounterHtml(
  element: AgendaElement | null | undefined,
  isNew = false,
  elementsList: AgendaElement[] = AppState.elements,
  node: any = null,
  hierarchyIndex: any = null
): string {
  return buildElementTitleWithCounterMarkup(element, isNew, elementsList, node, hierarchyIndex);
}

export function getSubElementAccordionKey(
  element: AgendaElement | null | undefined,
  contextPrefix = ''
): string {
  if (!element) return '';
  const baseKey = getElementIntraDayKey(element);
  return contextPrefix ? `${contextPrefix}:${baseKey}` : baseKey;
}

export function renderChevronSvgHtml(): string {
  return clayIconSvg('34B', { className: 'subelement-chevron-svg', size: 14 });
}

export function findRootAncestorForElementLocal(
  element: AgendaElement | null | undefined,
  allElements: AgendaElement[] = AppState.elements,
  byIdMap: Map<number, AgendaElement> | null = null
): AgendaElement | null {
  if (!element) return null;
  let byId = byIdMap;
  if (!byId) {
    if (!hasValidParentLocal(element, allElements)) return element;
    byId = new Map<number, AgendaElement>();
    for (const x of allElements || []) {
      if (x && !x.isVirtualRecurrence && x.id_element > 0) byId.set(x.id_element, x);
    }
  } else {
    const pid0 =
      typeof element.parentId === 'number' && element.parentId > 0
        ? Math.trunc(element.parentId)
        : 0;
    if (
      !pid0 ||
      (!element.isVirtualRecurrence && element.id_element === pid0) ||
      (element.isVirtualRecurrence && element.parent_element_id === pid0) ||
      !byId.has(pid0)
    ) {
      return element;
    }
  }
  let cur: AgendaElement | undefined = element;
  const seen = new Set<number>();
  while (cur) {
    const pid =
      typeof cur.parentId === 'number' && cur.parentId > 0 ? Math.trunc(cur.parentId) : 0;
    if (!pid || seen.has(pid) || !byId.has(pid)) break;
    seen.add(pid);
    cur = byId.get(pid);
  }
  return cur || element;
}

export interface PrecomputedCalendarBuckets {
  isFilterActive: boolean;
  byExactDate: Map<string, AgendaElement[]>;
  byRootDate: Map<string, AgendaElement[]>;
  hierarchyIndex: any;
}

export function precomputeCalendarDateBucketsLocal(
  allFilteredElements: AgendaElement[],
  allElements: AgendaElement[] = AppState.elements
): PrecomputedCalendarBuckets {
  const isFilterActive = isFilterOrSearchActiveLocal();
  const hierarchyIndex = createElementsHierarchyIndexLocal(allElements);
  const byId: Map<number, AgendaElement> =
    hierarchyIndex?.byId ||
    (() => {
      const m = new Map<number, AgendaElement>();
      for (const x of allElements || []) {
        if (x && !x.isVirtualRecurrence && x.id_element > 0) m.set(x.id_element, x);
      }
      return m;
    })();
  const byExactDate = new Map<string, AgendaElement[]>();
  const byRootDate = new Map<string, AgendaElement[]>();
  for (const t of allFilteredElements || []) {
    if (!t) continue;
    if (!isFilterActive) {
      const d = t.date_prevue || '';
      if (d) {
        let arr = byExactDate.get(d);
        if (!arr) {
          arr = [];
          byExactDate.set(d, arr);
        }
        arr.push(t);
      }
    } else {
      const rootAnc = findRootAncestorForElementLocal(t, allElements, byId);
      const rd = rootAnc?.date_prevue || '';
      if (rd) {
        let arr = byRootDate.get(rd);
        if (!arr) {
          arr = [];
          byRootDate.set(rd, arr);
        }
        arr.push(t);
      }
    }
  }
  return { isFilterActive, byExactDate, byRootDate, hierarchyIndex };
}

export function getCalendarCellTreeLocal(
  allFilteredElements: AgendaElement[],
  cellDateStr: string,
  precomputed: PrecomputedCalendarBuckets | null = null
): any[] {
  const isFilterActive = precomputed ? precomputed.isFilterActive : isFilterOrSearchActiveLocal();
  const hierarchyIndex = precomputed ? precomputed.hierarchyIndex : null;
  if (!isFilterActive) {
    const rawDay = precomputed
      ? precomputed.byExactDate.get(cellDateStr) || []
      : allFilteredElements.filter((t) => t.date_prevue === cellDateStr);
    if (rawDay.length === 0) return [];
    const dayElements = sortElements(rawDay);
    return buildNestedElementTreeLocal(dayElements, AppState.elements, {
      includeAncestorShellsForVisibleSubElements: false,
      ...(hierarchyIndex ? { hierarchyIndex } : {}),
    });
  }
  const rawCell = precomputed
    ? precomputed.byRootDate.get(cellDateStr) || []
    : allFilteredElements.filter((t) => {
        const rootAnc = findRootAncestorForElementLocal(t, AppState.elements);
        return rootAnc && rootAnc.date_prevue === cellDateStr;
      });
  if (rawCell.length === 0) return [];
  const cellElements = sortElements(rawCell);
  return buildNestedElementTreeLocal(cellElements, AppState.elements, {
    includeAncestorShellsForVisibleSubElements: true,
    ...(hierarchyIndex ? { hierarchyIndex } : {}),
  });
}

export function buildNestedElementTreeLocal(
  visibleElements: AgendaElement[],
  allElements: AgendaElement[] = AppState.elements,
  extraOptions: Record<string, any> = {}
): any[] {
  const sortFn = (arr: AgendaElement[]) => sortElements(arr, null, AppState.intraDayOrderMap);
  const isTrashView = isTrashFilterActiveLocal();
  const hideCompleted = Boolean(AppState.hideCompleted) && !isCompletedFilterActiveLocal();
  const searchActive = isTextSearchQueryActive();
  const isFilterOrSearchActive =
    extraOptions.isFilterOrSearchActive !== undefined
      ? Boolean(extraOptions.isFilterOrSearchActive)
      : isFilterOrSearchActiveLocal();
  const isolateSearchMatches =
    extraOptions.isolateSearchMatches !== undefined
      ? Boolean(extraOptions.isolateSearchMatches)
      : searchActive;
  const preserveRegexContextualBranches =
    extraOptions.preserveRegexContextualBranches !== undefined
      ? Boolean(extraOptions.preserveRegexContextualBranches)
      : !isolateSearchMatches && AppState.regexFilter instanceof RegExp;
  const directSearchMatchRealIds =
    extraOptions.directSearchMatchRealIds !== undefined
      ? extraOptions.directSearchMatchRealIds
      : searchActive
        ? AppState.searchDirectMatchRealIds
        : undefined;
  const directSearchMatchKeys =
    extraOptions.directSearchMatchKeys !== undefined
      ? extraOptions.directSearchMatchKeys
      : searchActive
        ? AppState.searchDirectMatchKeys
        : undefined;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.buildNestedElementTree) {
    return win.AgendaLogic.buildNestedElementTree(
      visibleElements || [],
      allElements || [],
      AppState.refTables,
      {
        isTrashView,
        hideCompleted,
        sortFn,
        isFilterOrSearchActive,
        preserveRegexContextualBranches,
        isolateSearchMatches,
        directSearchMatchRealIds,
        directSearchMatchKeys,
        ...extraOptions,
      }
    );
  }
  try {
    return buildNestedElementTree(visibleElements || [], allElements || [], AppState.refTables, {
      isTrashView,
      hideCompleted,
      sortFn,
      isFilterOrSearchActive,
      preserveRegexContextualBranches,
      isolateSearchMatches,
      directSearchMatchRealIds,
      directSearchMatchKeys,
      ...extraOptions,
    });
  } catch {
    const roots = (visibleElements || []).filter((t) => !hasValidParentLocal(t, allElements));
    return roots.map((t) => {
      const counts = getSubElementCountsLocal(t, allElements, isTrashView);
      const isBranch = counts.totalSubElements > 0;
      const nodeKind = isBranch ? 'branch' : 'leaf';
      return {
        element: t,
        depth: 0,
        children: [],
        totalSubElementCount: counts.totalSubElements,
        activeSubElementCount: counts.activeSubElements,
        formattedTitle: getFormattedElementTitleLocal(t, allElements),
        nodeKind,
        isBranch,
        isLeaf: !isBranch,
      };
    });
  }
}

/* ==========================================================================
   OCCURRENCES RÉCURRENTES VIRTUELLES & JOURS OUVRÉS
   ========================================================================== */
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

export function getNonWorkingDayIndices(config?: any): Set<number> {
  const cfg = config || getBusinessDaysConfig();
  if (cfg.enabled === false) return new Set();
  const days = normalizeNonWorkingDays(
    cfg.nonWorkingDays === undefined ? ['Samedi', 'Dimanche'] : cfg.nonWorkingDays,
    ['Samedi', 'Dimanche']
  );
  return new Set(days.map((d) => WEEKDAY_NAME_TO_INDEX[d]));
}

export function adjustToNextBusinessDay(dateObj: Date, config?: any): Date {
  const cfg = config || getBusinessDaysConfig();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.adjustToNextBusinessDay) {
    return win.AgendaLogic.adjustToNextBusinessDay(dateObj, cfg);
  }
  try {
    return domainAdjustToNextBusinessDay(dateObj, cfg);
  } catch {
    const adjusted = new Date(dateObj.getTime());
    if (cfg.enabled === false) return adjusted;
    const nonWorkingSet = getNonWorkingDayIndices(cfg);
    if (nonWorkingSet.size === 0 || nonWorkingSet.size >= 7) return adjusted;
    for (let step = 0; step < 7 && nonWorkingSet.has(adjusted.getDay()); step++) {
      adjusted.setDate(adjusted.getDate() + 1);
    }
    return adjusted;
  }
}

export function calculateNextOccurrence(
  currentDateStr: string,
  element: Partial<AgendaElement> | null | undefined,
  config?: any
): string {
  const cfg = config || getBusinessDaysConfig();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.calculateNextOccurrence) {
    return win.AgendaLogic.calculateNextOccurrence(
      currentDateStr,
      element,
      cfg,
      AppState?.refTables
    );
  }
  try {
    return domainCalculateNextOccurrence(currentDateStr, element || {}, cfg, AppState?.refTables);
  } catch {
    const [year, month, day] = currentDateStr.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const unit = element?.recurrence_unit || 'aucune';
    const interval = Math.max(1, Math.trunc(Number(element?.recurrence_interval) || 1));
    switch (unit) {
      case 'jour':
        date.setDate(date.getDate() + interval);
        break;
      case 'semaine':
        date.setDate(date.getDate() + 7 * interval);
        break;
      case 'mois':
        date.setMonth(date.getMonth() + interval);
        break;
      case 'annee':
        date.setFullYear(date.getFullYear() + interval);
        break;
      default:
        date.setDate(date.getDate() + 7);
        break;
    }
    return formatDateISO(adjustToNextBusinessDay(date, cfg));
  }
}

export function generateVirtualRecurrences(
  elements: AgendaElement[],
  periodStart: Date,
  periodEnd: Date,
  config?: any
): AgendaElement[] {
  const cfg = config || getBusinessDaysConfig();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const customHook = win?.AgendaLogic?.generateVirtualRecurrences;
  if (customHook && customHook !== domainGenerateVirtualRecurrences) {
    return customHook(
      elements || [],
      periodStart,
      periodEnd,
      cfg,
      AppState?.refTables
    );
  }
  try {
    return defaultIncrementalProjectionCache.getVirtualRecurrences(
      elements || [],
      periodStart,
      periodEnd,
      cfg,
      AppState?.refTables
    );
  } catch {
    try {
      return domainGenerateVirtualRecurrences(
        elements || [],
        periodStart,
        periodEnd,
        cfg,
        AppState?.refTables
      );
    } catch {
      return [];
    }
  }
}

/* ==========================================================================
   TRI STRICT & PERSONNALISABLE DES ÉLÉMENTS
   ========================================================================== */
export function getEffectiveElementOrder(
  element: AgendaElement,
  intraDayOrderMap?: Record<string, number>
): number | undefined {
  if (intraDayOrderMap) {
    const key = getElementIntraDayKey(element);
    const mapped = intraDayOrderMap[key];
    if (typeof mapped === 'number' && !Number.isNaN(mapped)) {
      return mapped;
    }
    if (element.isVirtualRecurrence && key.startsWith('virt:')) {
      const legacyKey = `occ:${key.slice(5)}`;
      const legacyMapped = intraDayOrderMap[legacyKey];
      if (typeof legacyMapped === 'number' && !Number.isNaN(legacyMapped)) {
        return legacyMapped;
      }
    }
  }
  if (element.isVirtualRecurrence) {
    return undefined;
  }
  return typeof element.ordre === 'number' && !Number.isNaN(element.ordre)
    ? element.ordre
    : undefined;
}

export function compareElementsByRule(
  a: AgendaElement,
  b: AgendaElement,
  rule: SortRule,
  isPrimaryRule: boolean,
  intraDayOrderMap?: Record<string, number>,
  refTables: AgendaReferenceTables = AppState?.refTables
): number {
  const mult = rule.direction === 'desc' ? -1 : 1;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  switch (rule.field) {
    case 'ordre': {
      const ordA = getEffectiveElementOrder(a, intraDayOrderMap);
      const ordB = getEffectiveElementOrder(b, intraDayOrderMap);
      const hasA = ordA !== undefined;
      const hasB = ordB !== undefined;
      if (hasA && hasB) return (ordA - ordB) * mult;
      const sameScheduledDay = Boolean(a.date_prevue && a.date_prevue === b.date_prevue);
      if ((isPrimaryRule || sameScheduledDay) && (hasA || hasB)) {
        const va = hasA ? ordA : Number.MAX_SAFE_INTEGER;
        const vb = hasB ? ordB : Number.MAX_SAFE_INTEGER;
        return (va - vb) * mult;
      }
      return 0;
    }
    case 'date_prevue':
      return (a.date_prevue || '').localeCompare(b.date_prevue || '') * mult;
    case 'prochaine_occurrence': {
      const todayIso = getTodayISO();
      const cfg = getBusinessDaysConfig();
      const nextA = computeNextActiveOccurrenceIso(a, todayIso, { config: cfg, refTables });
      const nextB = computeNextActiveOccurrenceIso(b, todayIso, { config: cfg, refTables });
      return nextA.localeCompare(nextB) * mult;
    }
    case 'periodicite_unite_frequence': {
      const cmp = win?.AgendaLogic?.compareElementsByPeriodicityUnitAndFrequency
        ? win.AgendaLogic.compareElementsByPeriodicityUnitAndFrequency(a, b, refTables)
        : compareElementsByPeriodicityUnitAndFrequency(a, b, refTables);
      return cmp === 0 ? 0 : cmp * mult;
    }
    case 'priorite': {
      const wA = getPriorityWeight(a, refTables);
      const wB = getPriorityWeight(b, refTables);
      return (wA - wB) * mult;
    }
    case 'statut': {
      if (win?.AgendaLogic?.compareElementsByRefTableCriterion) {
        return win.AgendaLogic.compareElementsByRefTableCriterion(a, b, 'statuts', refTables) * mult;
      }
      return compareElementsByRefTableCriterion(a, b, 'statuts', refTables) * mult;
    }
    case 'categorie': {
      if (win?.AgendaLogic?.compareElementsByCategoriesCriterion) {
        return win.AgendaLogic.compareElementsByCategoriesCriterion(a, b, refTables) * mult;
      }
      return compareElementsByCategoriesCriterion(a, b, refTables) * mult;
    }
    case 'titre_element':
      return (
        (a.titre_element || '').localeCompare(b.titre_element || '', 'fr', {
          sensitivity: 'base',
          numeric: true,
        }) * mult
      );
    case 'desc':
      return (a.desc || '').localeCompare(b.desc || '', 'fr', { sensitivity: 'base' }) * mult;
    case 'notes':
      return (a.notes || '').localeCompare(b.notes || '', 'fr', { sensitivity: 'base' }) * mult;
    case 'duree_prevue':
      return ((a.duree_prevue || 0) - (b.duree_prevue || 0)) * mult;
    default:
      return 0;
  }
}

export function deduplicateElementsLocal(elements: AgendaElement[]): AgendaElement[] {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.deduplicateElements) {
    return win.AgendaLogic.deduplicateElements(elements);
  }
  return deduplicateElements(elements || []);
}

export function sortElements(
  elements: AgendaElement[],
  customConfig: SortRule[] | null = null,
  intraDayOrderMap: Record<string, number> = AppState?.intraDayOrderMap,
  refTables: AgendaReferenceTables = AppState?.refTables
): AgendaElement[] {
  const activeConfig =
    Array.isArray(customConfig) && customConfig.length > 0
      ? customConfig
      : AppState?.customSortConfig && AppState.customSortConfig.length > 0
        ? AppState.customSortConfig
        : DEFAULT_SORT_CONFIG;

  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const customHook = win?.AgendaLogic?.sortElements;
  if (customHook && customHook !== domainSortElements) {
    return customHook(elements, activeConfig, intraDayOrderMap, refTables);
  }
  try {
    return defaultIncrementalProjectionCache.getSortedElements(
      elements,
      activeConfig,
      intraDayOrderMap,
      refTables
    );
  } catch {
    const safeElements = deduplicateElementsLocal(elements);
    const effectiveRules: SortRule[] = [];
    const seenFields = new Set<string>();
    const primaryField = activeConfig[0].field;

    activeConfig.forEach((r) => {
      if (r && r.field && !seenFields.has(r.field)) {
        effectiveRules.push(r);
        seenFields.add(r.field);
      }
    });
    DEFAULT_SORT_CONFIG.forEach((r) => {
      if (!seenFields.has(r.field)) {
        effectiveRules.push(r);
        seenFields.add(r.field);
      }
    });

    return [...safeElements].sort((a, b) => {
      const aIsNew = getElementStatusCode(a) === 'nouveau' ? 0 : 1;
      const bIsNew = getElementStatusCode(b) === 'nouveau' ? 0 : 1;
      if (aIsNew !== bIsNew) return aIsNew - bIsNew;

      for (let i = 0; i < effectiveRules.length; i++) {
        const rule = effectiveRules[i];
        const diff = compareElementsByRule(
          a,
          b,
          rule,
          i === 0 && rule.field === primaryField,
          intraDayOrderMap,
          refTables
        );
        if (diff !== 0) return diff;
      }
      return 0;
    });
  }
}

export function getActiveOrderDirectionUI(): 'asc' | 'desc' {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.getActiveOrderDirection) {
    return win.AgendaLogic.getActiveOrderDirection(AppState.customSortConfig);
  }
  return getActiveOrderDirection(AppState.customSortConfig);
}

export function shouldUpdateDateOnDropUI(preserveDateHint = false): boolean {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.shouldUpdateDateOnElementDrop) {
    return win.AgendaLogic.shouldUpdateDateOnElementDrop(
      AppState.customSortConfig,
      preserveDateHint
    );
  }
  return shouldUpdateDateOnElementDrop(AppState.customSortConfig, preserveDateHint);
}

/* ==========================================================================
   FILTRAGE & RECHERCHE UNIFIÉS (ÉLÉMENTS + OCCURRENCES + REGEX CONTEXTUELLE)
   ========================================================================== */
export function filterElements(
  elements: AgendaElement[],
  filterKey: string,
  todayStr: string,
  hideCompleted = false,
  filterPersonId: number | string | null = null,
  filterCategoryId: string | null = null,
  refTables: AgendaReferenceTables = AppState.refTables,
  options: Record<string, any> | null = null
): AgendaElement[] {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const normPersonId =
    filterPersonId !== null && filterPersonId !== undefined && filterPersonId !== ''
      ? Number(filterPersonId)
      : null;
  const mergedOptions = { parametres: AppState.parametres, ...(options || {}) };
  if (win?.AgendaLogic?.filterElements) {
    return win.AgendaLogic.filterElements(
      elements,
      filterKey,
      todayStr,
      Boolean(hideCompleted),
      normPersonId,
      filterCategoryId || null,
      refTables || AppState.refTables,
      mergedOptions
    );
  }
  return domainFilterElements(
    elements,
    filterKey,
    todayStr,
    Boolean(hideCompleted),
    normPersonId,
    filterCategoryId || null,
    refTables || AppState.refTables,
    mergedOptions
  );
}

export function buildElementSearchCorpus(t: AgendaElement | null | undefined): string {
  if (!t) return '';
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.buildExpandedElementSearchCorpus) {
    return win.AgendaLogic.buildExpandedElementSearchCorpus(t, {
      todayStr: getTodayISO(),
      refTables: AppState.refTables,
      personnes: AppState.personnes,
      parametres: AppState.parametres,
      personNameResolver: (pid: number) => formatPersonName(pid),
      categoryNameResolver: (cid: string) => findRefItem('categories', cid)?.nom || '',
    });
  }
  try {
    return buildExpandedElementSearchCorpus(t, {
      todayStr: getTodayISO(),
      refTables: AppState.refTables,
      personnes: AppState.personnes,
      parametres: AppState.parametres,
      personNameResolver: (pid?: number | null) => (pid != null ? formatPersonName(pid) : ''),
      categoryNameResolver: (cid?: string | null) =>
        cid ? findRefItem('categories', cid)?.nom || '' : '',
    });
  } catch {
    return [
      t.id_element ?? '',
      t.titre_element || '',
      t.desc || '',
      t.notes || '',
      t.date_prevue || '',
      formatDateFR(t.date_prevue || ''),
      t.date_prevue ? formatDateLongFR(t.date_prevue) : '',
    ].join(' ');
  }
}

export function expandRegexContextualBranchElementsLocal(
  matchedElements: AgendaElement[],
  allElements: AgendaElement[] = AppState.elements,
  opts: { includeTrashed?: boolean; hideCompleted?: boolean } = {}
): AgendaElement[] {
  if (!Array.isArray(matchedElements) || matchedElements.length === 0) return [];
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.expandRegexContextualBranchElements) {
    return win.AgendaLogic.expandRegexContextualBranchElements(
      matchedElements,
      allElements || [],
      AppState.refTables,
      opts
    );
  }
  return expandRegexContextualBranchElements(
    matchedElements,
    allElements || [],
    AppState.refTables,
    opts
  );
}

export function applyUnifiedFilters(rawElements: AgendaElement[]): AgendaElement[] {
  const todayStr = getTodayISO();
  const candidates = AppState.hideRecurrences
    ? rawElements.filter((t) => !t.isVirtualRecurrence)
    : rawElements;

  const includeTrashed = isTrashFilterActiveLocal();
  const effectiveHideCompleted = Boolean(AppState.hideCompleted) && !isCompletedFilterActiveLocal();

  let list = filterElements(
    candidates,
    AppState.currentFilter,
    todayStr,
    effectiveHideCompleted,
    AppState.filterPersonId,
    AppState.filterCategoryId || null,
    AppState.refTables,
    { includeTrashed, allElements: AppState.elements }
  );

  if (isMultiCriteriaFilterActiveLocal()) {
    const win = typeof window !== 'undefined' ? (window as any) : undefined;
    if (win?.AgendaLogic?.filterElementsByMultiCriteria) {
      list = win.AgendaLogic.filterElementsByMultiCriteria(
        list,
        AppState.multiCriteriaFilter,
        AppState.refTables,
        AppState.personnes,
        AppState.elements,
        { parametres: AppState.parametres }
      );
    } else {
      list = filterElementsByMultiCriteria(
        list,
        AppState.multiCriteriaFilter,
        AppState.refTables,
        AppState.personnes,
        AppState.elements,
        { parametres: AppState.parametres }
      );
    }
  }

  const isFullPoolPass = !Array.isArray(AppState.elements) || rawElements.length >= AppState.elements.length;
  const applyIsolatedMatchesToState = (directMatches: AgendaElement[]) => {
    const win = typeof window !== 'undefined' ? (window as any) : undefined;
    const isolateFn =
      win?.AgendaLogic?.expandIsolatedSearchBranchElements || expandIsolatedSearchBranchElements;
    const isolated = isolateFn(directMatches, AppState.elements, AppState.refTables, {
      includeTrashed,
    });
    if (isFullPoolPass) {
      AppState.searchDirectMatchRealIds = isolated.directMatchRealIds;
      AppState.searchDirectMatchKeys = isolated.directMatchKeys;
      AppState.searchAncestorBranchRealIds = isolated.ancestorBranchRealIds;
      isolated.ancestorBranchRealIds.forEach((ancId: number) => {
        AppState.expandedSubElements.add(`el:${ancId}`);
      });
    }
    return isolated.elements as AgendaElement[];
  };

  const matchesRegexElement = (regex: RegExp, t: AgendaElement) =>
    regex.test(t.titre_element || '') ||
    regex.test(t.desc || '') ||
    regex.test(t.notes || '') ||
    regex.test(buildElementSearchCorpus(t));

  if (AppState.searchIsRegexMode) {
    if (AppState.regexFilter instanceof RegExp) {
      const regex = AppState.regexFilter;
      const directMatches = list.filter((t) => matchesRegexElement(regex, t));
      list = applyIsolatedMatchesToState(directMatches);
    } else if (isFullPoolPass) {
      AppState.searchDirectMatchRealIds.clear();
      AppState.searchDirectMatchKeys.clear();
      AppState.searchAncestorBranchRealIds.clear();
    }
  } else if (AppState.searchActiveQuery && AppState.searchActiveQuery.trim() !== '') {
    const win = typeof window !== 'undefined' ? (window as any) : undefined;
    const parseFn = win?.AgendaLogic?.parseBooleanSearchQuery || parseBooleanSearchQuery;
    const evalFn = win?.AgendaLogic?.evaluateBooleanSearchAst || evaluateBooleanSearchAst;
    const parsed = parseFn(AppState.searchActiveQuery);
    if (parsed.isActive && parsed.ast) {
      const ast = parsed.ast;
      const directMatches = list.filter((t) => evalFn(ast, buildElementSearchCorpus(t)));
      list = applyIsolatedMatchesToState(directMatches);
    } else if (isFullPoolPass) {
      AppState.searchDirectMatchRealIds.clear();
      AppState.searchDirectMatchKeys.clear();
      AppState.searchAncestorBranchRealIds.clear();
    }
  } else if (AppState.regexFilter instanceof RegExp) {
    const regex = AppState.regexFilter;
    const directMatches = list.filter((t) => matchesRegexElement(regex, t));
    list = applyIsolatedMatchesToState(directMatches);
  } else if (isFullPoolPass) {
    AppState.searchDirectMatchRealIds.clear();
    AppState.searchDirectMatchKeys.clear();
    AppState.searchAncestorBranchRealIds.clear();
  }

  return sortElements(list, null, AppState.intraDayOrderMap);
}

export function getFilteredElements(): AgendaElement[] {
  return applyUnifiedFilters(AppState.elements);
}

/* ==========================================================================
   PRÉSERVATION DU SCROLL DES CELLULES CALENDRIER LORS DES ACTIONS D'ACCORDÉON
   ========================================================================== */
export function captureCalendarCellScrollMap(rootGridEl: HTMLElement | null): Map<string, number> {
  const map = new Map<string, number>();
  if (!rootGridEl) return map;
  rootGridEl.querySelectorAll('[data-date]').forEach((cell) => {
    const d = cell.getAttribute('data-date');
    const sb = cell.querySelector<HTMLElement>(
      '.cal-day-elements-scroll, .weekly-col-elements-scroll'
    );
    if (d && sb && sb.scrollTop > 0) {
      map.set(d, sb.scrollTop);
    }
  });
  return map;
}

export function restoreCalendarCellScrollMap(
  rootGridEl: HTMLElement | null,
  scrollMap: Map<string, number> | null,
  revealAccKey = ''
): void {
  if (!rootGridEl) return;
  if (scrollMap && scrollMap.size > 0) {
    rootGridEl.querySelectorAll('[data-date]').forEach((cell) => {
      const d = cell.getAttribute('data-date');
      const sb = cell.querySelector<HTMLElement>(
        '.cal-day-elements-scroll, .weekly-col-elements-scroll'
      );
      if (d && sb && scrollMap.has(d)) {
        sb.scrollTop = scrollMap.get(d)!;
      }
    });
  }
  const revealChipInScrollBox = () => {
    if (!revealAccKey) return;
    const targetBtn = Array.from(
      rootGridEl.querySelectorAll<HTMLElement>('.btn-subelement-collapse')
    ).find((b) => b.dataset.accordionKey === revealAccKey);
    const chipEl = targetBtn?.closest<HTMLElement>('.cal-element-chip');
    const sb = chipEl?.closest<HTMLElement>(
      '.cal-day-elements-scroll, .weekly-col-elements-scroll'
    );
    if (chipEl && sb) {
      const sbRect = sb.getBoundingClientRect();
      const chipRect = chipEl.getBoundingClientRect();
      if (chipRect.bottom > sbRect.bottom) {
        sb.scrollTop += Math.ceil(chipRect.bottom - sbRect.bottom) + 4;
      }
      const updatedChipRect = chipEl.getBoundingClientRect();
      if (updatedChipRect.top < sbRect.top) {
        sb.scrollTop = Math.max(0, sb.scrollTop - Math.ceil(sbRect.top - updatedChipRect.top) - 2);
      }
    }
  };
  revealChipInScrollBox();
  if (revealAccKey && typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(revealChipInScrollBox));
  }
}

/* ==========================================================================
   GLISSER-DÉPOSER HIÉRARCHIQUE, RÉORDONNANCEMENT & DÉPLACEMENT INTER-DATES
   ========================================================================== */
export function migrateExpandedControlKeyUI(oldKey: string, newKey: string, newId: number): void {
  if (!oldKey || !newKey || oldKey === newKey) return;
  if (AppState.expandedListControls?.has(oldKey)) {
    AppState.expandedListControls.delete(oldKey);
    AppState.expandedListControls.add(newKey);
  }
  if (AppState.expandedDailyControls?.has(oldKey)) {
    AppState.expandedDailyControls.delete(oldKey);
    AppState.expandedDailyControls.add(newKey);
  }
  if (typeof newId === 'number' && newId > 0) {
    Array.from(AppState.expandedElements || []).forEach((id) => {
      if (id < 0) AppState.expandedElements.delete(id);
    });
  }
}

export function resolveVirtualElementFromContext(
  elementId: number,
  elementKey: string | null,
  sourcePool: AgendaElement[] | null
): AgendaElement | null {
  if (Array.isArray(sourcePool)) {
    const byKey = elementKey
      ? sourcePool.find((t) => getElementIntraDayKey(t) === elementKey)
      : null;
    if (byKey) return byKey;
    const byId = sourcePool.find((t) => t.id_element === elementId);
    if (byId) return byId;
  }
  if (typeof elementKey === 'string' && elementKey.startsWith('virt:')) {
    const parts = elementKey.split(':');
    const parentId = Number(parts[1]);
    const occDate = parts[2] || '';
    const occIdx = parts[3] ? Math.trunc(Number(parts[3])) : undefined;
    const parentElement = AppState.elements.find((t) => t.id_element === parentId);
    if (parentElement && /^\d{4}-\d{2}-\d{2}$/.test(occDate)) {
      return {
        ...parentElement,
        id_element: elementId < 0 ? elementId : -Math.abs(parentId * 100000 + (occIdx || 1)),
        parent_element_id: parentId,
        date_prevue: occDate,
        selection: false,
        isVirtualRecurrence: true,
        ...(occIdx && occIdx >= 2 ? { occurrence_index: occIdx } : {}),
      };
    }
  }
  return null;
}

export function dissociateVirtualOccurrenceUI(occElement: AgendaElement, targetDate: string) {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.dissociateVirtualOccurrence) {
    return win.AgendaLogic.dissociateVirtualOccurrence(AppState.elements, occElement, {
      targetDate,
      existingIntraDayMap: AppState.intraDayOrderMap,
      refTables: AppState.refTables,
    });
  }
  try {
    return dissociateVirtualOccurrence(AppState.elements, occElement, {
      targetDate,
      existingIntraDayMap: AppState.intraDayOrderMap,
      refTables: AppState.refTables,
    });
  } catch {
    const realElements = AppState.elements
      .filter((t) => t && !t.isVirtualRecurrence && t.id_element > 0)
      .map((t) => ({ ...t }));
    const nextId = Math.max(0, ...realElements.map((t) => t.id_element || 0)) + 1;
    const sourceDate = occElement.date_exception_source || occElement.date_prevue;
    const parentId = occElement.parent_element_id || occElement.id_element_parent || null;
    const oldVirtualKey = getElementIntraDayKey(occElement);
    const nextMap = { ...(AppState.intraDayOrderMap || {}) };
    const createdException: any = {
      ...occElement,
      id_element: nextId,
      date_prevue: targetDate || occElement.date_prevue,
      recurrence_unit: 'aucune',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recursif: false,
      selection: false,
      id_element_parent: parentId,
      date_exception_source: sourceDate,
    };
    delete createdException.isVirtualRecurrence;
    delete createdException.parent_element_id;
    delete nextMap[oldVirtualKey];
    realElements.push(createdException);
    return {
      elements: realElements,
      createdException,
      newRealKey: `real:${nextId}`,
      oldVirtualKey,
      nextMap,
    };
  }
}

export function moveElementToDateUI(
  elementId: number,
  newDate: string,
  elementKey: string | null = null,
  sourcePool: AgendaElement[] | null = null
): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const dropFn =
    win?.AgendaLogic?.applyAgendaOccurrenceOrElementDrop || applyAgendaOccurrenceOrElementDrop;

  if (elementId < 0 || (typeof elementKey === 'string' && elementKey.startsWith('virt:'))) {
    const occElement = resolveVirtualElementFromContext(elementId, elementKey, sourcePool);
    if (!occElement) return;
    // Besoin 1.1 : aucun déplacement ni exception si déposé sur sa propre journée
    if (occElement.date_prevue === newDate) return;
    const oldVirtualKey = getElementIntraDayKey(occElement);
    const dropRes = dropFn({
      elements: AppState.elements,
      visibleElements: Array.isArray(sourcePool) ? sourcePool : [occElement],
      draggedKey: oldVirtualKey,
      targetDate: newDate,
      existingIntraDayMap: AppState.intraDayOrderMap,
      orderDirection: getActiveOrderDirectionUI(),
      config: getBusinessDaysConfig(),
      refTables: AppState.refTables,
    });
    if (!dropRes.changed) return;
    AppState.elements = dropRes.elements;
    AppState.intraDayOrderMap = dropRes.intraDayOrderMap;
    if (dropRes.createdException) {
      migrateExpandedControlKeyUI(
        oldVirtualKey,
        dropRes.effectiveDraggedKey,
        dropRes.createdException.id_element
      );
    }
    defaultIncrementalProjectionCache.clear();
    saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
    AppState.elements = sortElements(AppState.elements);
    void saveStateToStorage({ immediate: true });
    renderActiveView();
    showToast(
      `Occurrence déplacée au ${formatDateFR(newDate)} (exception unique créée)`,
      'success'
    );
    return;
  }

  const element = AppState.elements.find((t) => !t.isVirtualRecurrence && t.id_element === elementId);
  if (!element || element.date_prevue === newDate) return;
  const oldRealKey = getElementIntraDayKey(element);
  const dropRes = dropFn({
    elements: AppState.elements,
    visibleElements: Array.isArray(sourcePool) ? sourcePool : [element],
    draggedKey: oldRealKey,
    targetDate: newDate,
    existingIntraDayMap: AppState.intraDayOrderMap,
    orderDirection: getActiveOrderDirectionUI(),
    config: getBusinessDaysConfig(),
    refTables: AppState.refTables,
  });
  if (!dropRes.changed) return;
  AppState.elements = dropRes.elements;
  AppState.intraDayOrderMap = dropRes.intraDayOrderMap;
  if (dropRes.reabsorbedToVirtual && dropRes.deletedExceptionId) {
    migrateExpandedControlKeyUI(oldRealKey, dropRes.effectiveDraggedKey, 0);
    AppState.expandedElements.delete(dropRes.deletedExceptionId);
    AppState.expandedDailyElements.delete(dropRes.deletedExceptionId);
    win?.OfflineDB?.recordDeletedElementIds?.(AppState.activeAgendaId, [dropRes.deletedExceptionId]);
  }
  defaultIncrementalProjectionCache.clear();
  saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
  AppState.elements = sortElements(AppState.elements);
  void saveStateToStorage({ immediate: true });
  renderActiveView();
  showToast(
    dropRes.reabsorbedToVirtual
      ? `Occurrence replacée à sa date d'origine (${formatDateFR(newDate)})`
      : dropRes.shiftedSubElementsCount > 0
        ? `Élément et ${dropRes.shiftedSubElementsCount} sous-élément(s) déplacés au ${formatDateFR(newDate)}`
        : `Élément déplacé au ${formatDateFR(newDate)}`,
    'success'
  );
}

export function reorderElementsUI(
  draggedId: number,
  targetId: number,
  position: 'before' | 'after' = 'before',
  newDate: string | null = null,
  visibleElements: AgendaElement[] | null = null,
  isDissociatedException = false
): void {
  if (!draggedId || !targetId || draggedId === targetId) return;
  const orderDir = getActiveOrderDirectionUI();
  const prevDraggedElement = AppState.elements.find(
    (t) => t && !t.isVirtualRecurrence && t.id_element === Number(draggedId)
  );
  const prevDraggedDate = prevDraggedElement ? prevDraggedElement.date_prevue : '';
  const validNewDate = newDate && /^\d{4}-\d{2}-\d{2}$/.test(newDate) ? newDate : null;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  if (
    prevDraggedElement &&
    validNewDate &&
    prevDraggedDate &&
    prevDraggedDate !== validNewDate &&
    getRecurrenceExceptionParentId(prevDraggedElement)
  ) {
    const targetEl =
      (visibleElements || []).find((t) => !t.isVirtualRecurrence && t.id_element === Number(targetId)) ||
      AppState.elements.find((t) => !t.isVirtualRecurrence && t.id_element === Number(targetId));
    if (targetEl) {
      reorderMixedElementsUI(
        visibleElements || sortElements(AppState.elements),
        `real:${draggedId}`,
        `real:${targetId}`,
        position,
        { preserveDate: false }
      );
      return;
    }
  }

  const reorderFn =
    win?.AgendaLogic?.reorderElementListByVisibleOrder || reorderElementListByVisibleOrder;
  const res = reorderFn(
    AppState.elements,
    visibleElements || sortElements(AppState.elements),
    draggedId,
    targetId,
    position,
    {
      newDate: validNewDate,
      existingIntraDayMap: AppState.intraDayOrderMap,
      orderDirection: orderDir,
    }
  );
  if (!res.changed) return;
  AppState.elements = res.elements;
  AppState.intraDayOrderMap = res.nextMap;

  if (validNewDate && prevDraggedDate && prevDraggedDate !== validNewDate) {
    shiftElementDescendantsDatesLocal(Number(draggedId), prevDraggedDate, validNewDate);
  }

  defaultIncrementalProjectionCache.clear();
  saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
  AppState.elements = sortElements(AppState.elements);
  void saveStateToStorage({ immediate: true });
  renderActiveView();
  showToast(
    isDissociatedException
      ? 'Occurrence déplacée (exception unique créée).'
      : 'Élément réorganisé',
    'success'
  );
}

export function reorderMixedElementsUI(
  visibleElements: AgendaElement[],
  draggedKey: string,
  targetKey: string,
  position: 'before' | 'after' = 'before',
  options: { preserveDate?: boolean } = {}
): void {
  if (!draggedKey || !targetKey || draggedKey === targetKey) return;
  const resolveByKey = (key: string): AgendaElement | undefined =>
    visibleElements.find((t) => getElementIntraDayKey(t) === key) ||
    AppState.elements.find((t) => t && !t.isVirtualRecurrence && getElementIntraDayKey(t) === key);
  const draggedElement = resolveByKey(draggedKey);
  const targetElement = resolveByKey(targetKey);
  if (!draggedElement || !targetElement) return;

  const preserveDate = Boolean(options && options.preserveDate);
  const adoptTargetDate = shouldUpdateDateOnDropUI(preserveDate);
  const orderDir = getActiveOrderDirectionUI();
  const workingVisible = [...visibleElements];
  if (!workingVisible.some((t) => getElementIntraDayKey(t) === draggedKey)) {
    workingVisible.push(draggedElement);
  }
  if (!workingVisible.some((t) => getElementIntraDayKey(t) === targetKey)) {
    workingVisible.push(targetElement);
  }

  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const dropFn =
    win?.AgendaLogic?.applyAgendaOccurrenceOrElementDrop || applyAgendaOccurrenceOrElementDrop;
  const dropRes = dropFn({
    elements: AppState.elements,
    visibleElements: workingVisible,
    draggedKey,
    targetKey,
    position,
    adoptTargetDate,
    existingIntraDayMap: AppState.intraDayOrderMap,
    orderDirection: orderDir,
    config: getBusinessDaysConfig(),
    refTables: AppState.refTables,
  });
  if (!dropRes.changed) return;

  AppState.elements = dropRes.elements;
  AppState.intraDayOrderMap = dropRes.intraDayOrderMap;

  if (dropRes.wasDissociated && dropRes.createdException) {
    migrateExpandedControlKeyUI(
      draggedKey,
      dropRes.effectiveDraggedKey,
      dropRes.createdException.id_element
    );
  } else if (dropRes.reabsorbedToVirtual && dropRes.deletedExceptionId) {
    migrateExpandedControlKeyUI(draggedKey, dropRes.effectiveDraggedKey, 0);
    AppState.expandedElements.delete(dropRes.deletedExceptionId);
    AppState.expandedDailyElements.delete(dropRes.deletedExceptionId);
    win?.OfflineDB?.recordDeletedElementIds?.(AppState.activeAgendaId, [dropRes.deletedExceptionId]);
  }

  defaultIncrementalProjectionCache.clear();
  saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
  AppState.elements = sortElements(AppState.elements);
  void saveStateToStorage({ immediate: true });
  renderActiveView();
  const resolvedDateLabel = adoptTargetDate ? targetElement.date_prevue : draggedElement.date_prevue;
  showToast(
    dropRes.wasDissociated
      ? `Occurrence déplacée au ${formatDateFR(resolvedDateLabel)} (exception unique créée).`
      : dropRes.reabsorbedToVirtual
        ? `Occurrence replacée à sa date d'origine (${formatDateFR(resolvedDateLabel)}).`
        : 'Élément réorganisé.',
    'success'
  );
}

export function expandElementAncestorsInAccordionUI(
  parentElementId: number,
  dateContext = ''
): void {
  let curId = Number(parentElementId) || 0;
  const visited = new Set<number>();
  while (curId > 0 && !visited.has(curId)) {
    visited.add(curId);
    const anc = AppState.elements.find((t) => t && !t.isVirtualRecurrence && t.id_element === curId);
    if (!anc) break;
    const baseKey = getElementIntraDayKey(anc);
    AppState.expandedSubElements.add(baseKey);
    AppState.filterCollapsedSubElements.delete(baseKey);
    if (anc.date_prevue) {
      AppState.expandedSubElements.add(`${anc.date_prevue}:${baseKey}`);
      AppState.filterCollapsedSubElements.delete(`${anc.date_prevue}:${baseKey}`);
    }
    if (dateContext) {
      AppState.expandedSubElements.add(`${dateContext}:${baseKey}`);
      AppState.filterCollapsedSubElements.delete(`${dateContext}:${baseKey}`);
    }
    curId = typeof anc.parentId === 'number' && anc.parentId > 0 ? Math.trunc(anc.parentId) : 0;
  }
}

export function expandElementAndAllDescendantsInAccordionUI(
  accKey: string,
  elementId = 0,
  dateContext = ''
): void {
  if (accKey) {
    AppState.expandedSubElements.add(accKey);
    AppState.filterCollapsedSubElements.delete(accKey);
  }
  const resolvedId = Number(elementId) || 0;
  if (resolvedId <= 0) return;

  const rootElement = AppState.elements.find(
    (t) => t && !t.isVirtualRecurrence && t.id_element === resolvedId
  );
  if (rootElement) {
    const rootKey = getSubElementAccordionKey(rootElement, dateContext);
    AppState.expandedSubElements.add(rootKey);
    AppState.filterCollapsedSubElements.delete(rootKey);
  }

  const descIds = getAllDescendantIdsLocal([resolvedId], AppState.elements);
  for (const did of descIds) {
    const dElement = AppState.elements.find(
      (t) => t && !t.isVirtualRecurrence && t.id_element === did
    );
    if (!dElement) continue;
    const dKey = getSubElementAccordionKey(dElement, dateContext);
    AppState.expandedSubElements.add(dKey);
    AppState.filterCollapsedSubElements.delete(dKey);
  }
}

let pendingSubElementChevronTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSubElementChevronKey = '';
let lastSubElementDblExpandedKey = '';
let lastSubElementDblExpandedAt = 0;

export function setupSubElementCollapseButton(
  btn: HTMLElement | null,
  reRenderFn: () => void,
  options: { rootGridEl?: HTMLElement | null } = {}
): void {
  if (!btn) return;
  const accKey = btn.dataset.accordionKey || '';
  if (!accKey) return;
  const rawTid = Number(btn.dataset.elementId || 0);
  const rawPid = Number(btn.dataset.parentId || 0);
  const resolvedElementId = rawTid > 0 ? rawTid : rawPid > 0 ? rawPid : 0;
  const dateContext = btn.dataset.dateContext || '';
  const rootGridEl = options.rootGridEl || null;

  const performSingleToggle = () => {
    const scrollMap = rootGridEl ? captureCalendarCellScrollMap(rootGridEl) : null;
    let willExpand = false;
    if (isFilterOrSearchActiveLocal()) {
      if (AppState.filterCollapsedSubElements.has(accKey)) {
        AppState.filterCollapsedSubElements.delete(accKey);
        willExpand = true;
      } else {
        AppState.filterCollapsedSubElements.add(accKey);
        willExpand = false;
      }
    } else if (AppState.expandedSubElements.has(accKey)) {
      AppState.expandedSubElements.delete(accKey);
      willExpand = false;
    } else {
      AppState.expandedSubElements.add(accKey);
      willExpand = true;
    }
    reRenderFn();
    syncHeaderSuccinctTreeButtonUI();
    syncHeaderExpandCollapseToggleUI();
    updateSelectAllCheckbox();
    if (rootGridEl) {
      restoreCalendarCellScrollMap(rootGridEl, scrollMap, willExpand ? accKey : '');
    }
  };

  const performFullRecursiveExpand = () => {
    const now = Date.now();
    if (lastSubElementDblExpandedKey === accKey && now - lastSubElementDblExpandedAt < 180) {
      return;
    }
    lastSubElementDblExpandedKey = accKey;
    lastSubElementDblExpandedAt = now;
    if (pendingSubElementChevronTimer) {
      clearTimeout(pendingSubElementChevronTimer);
      pendingSubElementChevronTimer = null;
      pendingSubElementChevronKey = '';
    }
    const scrollMap = rootGridEl ? captureCalendarCellScrollMap(rootGridEl) : null;
    expandElementAndAllDescendantsInAccordionUI(accKey, resolvedElementId, dateContext);
    reRenderFn();
    syncHeaderSuccinctTreeButtonUI();
    syncHeaderExpandCollapseToggleUI();
    updateSelectAllCheckbox();
    if (rootGridEl) {
      restoreCalendarCellScrollMap(rootGridEl, scrollMap, accKey);
    }
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.detail >= 2 || (pendingSubElementChevronTimer && pendingSubElementChevronKey === accKey)) {
      performFullRecursiveExpand();
      return;
    }
    if (pendingSubElementChevronTimer) {
      clearTimeout(pendingSubElementChevronTimer);
      pendingSubElementChevronTimer = null;
    }
    pendingSubElementChevronKey = accKey;
    pendingSubElementChevronTimer = setTimeout(() => {
      pendingSubElementChevronTimer = null;
      pendingSubElementChevronKey = '';
      performSingleToggle();
    }, 220);
  });

  btn.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    e.preventDefault();
    performFullRecursiveExpand();
  });
}

export function collectTreeDndElements(
  tree: Array<{ element: AgendaElement; children?: any[] }>,
  baseElements: AgendaElement[]
): AgendaElement[] {
  const seq: AgendaElement[] = [];
  const seenKeys = new Set<string>();
  const pushEl = (el: AgendaElement | null | undefined) => {
    const k = el ? getElementIntraDayKey(el) : '';
    if (el && k && !seenKeys.has(k)) { seenKeys.add(k); seq.push(el); }
  };
  const visit = (nodes?: Array<{ element: AgendaElement; children?: any[] }>) => {
    for (const n of nodes || []) { pushEl(n?.element); if (n?.children?.length) visit(n.children); }
  };
  visit(tree);
  for (const el of baseElements || []) pushEl(el);
  return seq;
}

export function handleHierarchyDropUI(
  dragInfo: any,
  dropSpec: any,
  visibleElements: AgendaElement[] = [],
  options: { preserveDate?: boolean } = {}
): boolean {
  if (!dragInfo || !dropSpec) return false;
  if (!AppState.allowDndNesting) {
    if (
      dropSpec.mode === 'locked_noop' ||
      dropSpec.mode === 'inside' ||
      dropSpec.mode === 'root' ||
      dropSpec.mode === 'detach_around_virtual'
    ) {
      showToast(
        "Imbrication désactivée : activez l'imbrication élément / sous-élément dans l'en-tête pour changer de niveau.",
        'info'
      );
      return false;
    }
    const draggedObj = AppState.elements.find(
      (t) => !t.isVirtualRecurrence && t.id_element === Number(dragInfo.id)
    );
    const targetObj = AppState.elements.find(
      (t) => !t.isVirtualRecurrence && t.id_element === Number(dropSpec.targetId)
    );
    const curPid =
      draggedObj && typeof draggedObj.parentId === 'number' && draggedObj.parentId > 0
        ? Math.trunc(draggedObj.parentId)
        : 0;
    const tgtPid =
      targetObj && typeof targetObj.parentId === 'number' && targetObj.parentId > 0
        ? Math.trunc(targetObj.parentId)
        : 0;
    if (!draggedObj || !targetObj || curPid !== tgtPid) {
      showToast(
        'Imbrication désactivée : réordonnancement autorisé uniquement entre éléments ou sous-éléments de même niveau.',
        'info'
      );
      return false;
    }
  }
  if (dropSpec.mode === 'locked_noop') {
    showToast(
      "Imbrication désactivée : activez l'imbrication élément / sous-élément dans l'en-tête pour changer de niveau.",
      'info'
    );
    return false;
  }
  if (dropSpec.mode === 'forbidden') {
    showToast("Action impossible : un élément parent ne peut pas être déplacé à l'intérieur de l'un de ses propres sous-éléments.", 'warning');
    return false;
  }
  if (dragInfo.isVirtual || !(dragInfo.id > 0)) return false;

  const preserveDate = Boolean(options && options.preserveDate);
  if (dropSpec.mode === 'detach_around_virtual') {
    const movedRef = AppState.elements.find((t) => !t.isVirtualRecurrence && t.id_element === dragInfo.id);
    if (!movedRef) return false;
    movedRef.parentId = null;
    if (!preserveDate && dropSpec.newDate && /^\d{4}-\d{2}-\d{2}$/.test(dropSpec.newDate) && shouldUpdateDateOnDropUI(preserveDate)) {
      const prevDate = movedRef.date_prevue;
      movedRef.date_prevue = dropSpec.newDate;
      if (prevDate && prevDate !== dropSpec.newDate) shiftElementDescendantsDatesLocal(dragInfo.id, prevDate, dropSpec.newDate);
    }
    if (dragInfo.key && dropSpec.targetKey) {
      reorderMixedElementsUI(Array.isArray(visibleElements) ? visibleElements : AppState.elements, dragInfo.key, dropSpec.targetKey, dropSpec.posDir === 'after' ? 'after' : 'before', { preserveDate });
    } else {
      AppState.elements = sortElements(AppState.elements);
      void saveStateToStorage();
      renderActiveView();
    }
    showToast(`« ${movedRef.titre_element || 'Élément'} » placé au niveau principal (élément racine).`, 'success');
    return true;
  }

  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const reparentFn = win?.AgendaLogic?.reparentAndReorderElementHierarchy || reparentAndReorderElementHierarchy;
  if (typeof reparentFn !== 'function') return false;

  const isPositionalSiblingDrop = dropSpec.mode === 'before' || dropSpec.mode === 'after';
  const allowDateAdoption = isPositionalSiblingDrop
    ? Boolean(dropSpec.forceNewDate) || shouldUpdateDateOnDropUI(preserveDate)
    : !preserveDate || Boolean(dropSpec.forceNewDate);
  const adoptDate = dropSpec.newDate && /^\d{4}-\d{2}-\d{2}$/.test(dropSpec.newDate) && allowDateAdoption ? dropSpec.newDate : null;
  const orderDir = getActiveOrderDirectionUI();

  const res = reparentFn(AppState.elements, dragInfo.id, dropSpec.mode, dropSpec.targetId || null, {
    visibleElements: Array.isArray(visibleElements) ? visibleElements : AppState.elements,
    newDate: adoptDate,
    existingIntraDayMap: AppState.intraDayOrderMap,
    orderDirection: orderDir,
    rootInsertPosition: dropSpec.rootPos || 'end',
    refTables: AppState.refTables,
  });

  if (!res.ok) {
    if (res.reason === 'cycle_detected' || res.message) {
      showToast(
        res.message ||
          'Action impossible : boucle infinie détectée dans la hiérarchie des sous-éléments.',
        'warning'
      );
    }
    return false;
  }
  if (!AppState.allowDndNesting && (res.newParentId || 0) !== (res.previousParentId || 0)) {
    return false;
  }

  let nextElementsAfterReparent = res.elements;
  let nextMapAfterReparent = res.nextMap;
  const prevDraggedBeforeReparent = AppState.elements.find(
    (t) => !t.isVirtualRecurrence && t.id_element === dragInfo.id
  );
  if (
    adoptDate &&
    prevDraggedBeforeReparent &&
    prevDraggedBeforeReparent.date_prevue !== adoptDate &&
    getRecurrenceExceptionParentId(prevDraggedBeforeReparent)
  ) {
    const recFn =
      win?.AgendaLogic?.reconcileMovedRecurringException || reconcileMovedRecurringException;
    const recRes = recFn(nextElementsAfterReparent, dragInfo.id, adoptDate, {
      existingIntraDayMap: nextMapAfterReparent,
      config: getBusinessDaysConfig(),
      refTables: AppState.refTables,
    });
    nextElementsAfterReparent = recRes.elements;
    nextMapAfterReparent = recRes.nextMap;
    if (recRes.reabsorbedToVirtual && recRes.deletedExceptionId) {
      migrateExpandedControlKeyUI(`real:${recRes.deletedExceptionId}`, recRes.effectiveKey, 0);
      AppState.expandedElements.delete(recRes.deletedExceptionId);
      AppState.expandedDailyElements.delete(recRes.deletedExceptionId);
      win?.OfflineDB?.recordDeletedElementIds?.(AppState.activeAgendaId, [recRes.deletedExceptionId]);
    }
  }
  defaultIncrementalProjectionCache.clear();
  AppState.intraDayOrderMap = nextMapAfterReparent;
  saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
  AppState.elements = sortElements(nextElementsAfterReparent);

  if (res.newParentId && res.newParentId > 0) {
    expandElementAncestorsInAccordionUI(
      res.newParentId,
      dropSpec.targetCellDate || dropSpec.targetDate || adoptDate || ''
    );
  }

  void saveStateToStorage({ immediate: true });
  renderActiveView();

  const movedObj = AppState.elements.find(
    (t) => !t.isVirtualRecurrence && t.id_element === dragInfo.id
  );
  const movedLabel = movedObj?.titre_element || 'Élément';
  if (res.newParentId && res.newParentId > 0 && res.newParentId !== res.previousParentId) {
    const newParentObj = AppState.elements.find(
      (t) => !t.isVirtualRecurrence && t.id_element === res.newParentId
    );
    showToast(
      `« ${movedLabel} » rattaché comme sous-élément de « ${newParentObj?.titre_element || 'Parent'} ».`,
      'success'
    );
  } else if (res.previousParentId && !res.newParentId) {
    showToast(`« ${movedLabel} » placé au niveau principal (élément racine).`, 'success');
  } else {
    showToast('Hiérarchie mise à jour.', 'success');
  }
  return true;
}

export function moveElementOrderStep(
  elementKeyOrId: string | number,
  delta: number,
  subsetElements: AgendaElement[] | null = null
): void {
  const currentSorted = Array.isArray(subsetElements)
    ? [...subsetElements]
    : sortElements(AppState.elements.filter((t) => !t.isTrash && t.statut !== 'Supprimé'));
  const resolveKey = (item: AgendaElement) => getElementIntraDayKey(item);
  const searchKey =
    typeof elementKeyOrId === 'string' &&
    (elementKeyOrId.startsWith('real:') || elementKeyOrId.startsWith('virt:'))
      ? elementKeyOrId
      : `real:${elementKeyOrId}`;
  const idx = currentSorted.findIndex((t) => resolveKey(t) === searchKey);
  const targetIdx = idx + delta;
  if (idx === -1 || targetIdx < 0 || targetIdx >= currentSorted.length) return;

  const currentElement = currentSorted[idx];
  const neighborElement = currentSorted[targetIdx];
  const isListView =
    AppState.activeView === 'list_succinct' || AppState.activeView === 'list_etendu';

  reorderMixedElementsUI(
    currentSorted,
    resolveKey(currentElement),
    resolveKey(neighborElement),
    delta < 0 ? 'before' : 'after',
    { preserveDate: isListView }
  );
}

/* ==========================================================================
   AUTOSCROLL CONTINU & MOTEUR DND POINTEUR / HTML5 POUR CARTES & PUCES
   ========================================================================== */
let dragAutoScrollRaf: number | null = null;
let dragAutoScrollVelocity = 0;
let dragAutoScrollContainer: Window | HTMLElement | null = null;

function runDragAutoScrollLoop(): void {
  if (dragAutoScrollVelocity === 0) {
    dragAutoScrollRaf = null;
    return;
  }
  const isWin =
    !dragAutoScrollContainer ||
    (typeof window !== 'undefined' && dragAutoScrollContainer === window);
  if (isWin && typeof window !== 'undefined') {
    window.scrollBy({ top: dragAutoScrollVelocity, behavior: 'auto' });
  } else if (dragAutoScrollContainer && 'scrollTop' in dragAutoScrollContainer) {
    dragAutoScrollContainer.scrollTop += dragAutoScrollVelocity;
  }
  dragAutoScrollRaf = requestAnimationFrame(runDragAutoScrollLoop);
}

export function handleDragAutoScroll(
  e: { clientY: number },
  container?: Window | HTMLElement | null
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const isWin = !container || container === window;
  const rect = isWin
    ? { top: 0, bottom: window.innerHeight }
    : (container as HTMLElement).getBoundingClientRect();
  const y = e.clientY;
  const headerEl = document.querySelector('header.app-header');
  const effectiveTop =
    isWin && headerEl ? Math.max(rect.top, headerEl.getBoundingClientRect().bottom) : rect.top;
  const threshold = 95;
  const maxSpeed = 18;

  dragAutoScrollContainer = container || window;
  let nextVel = 0;
  if (y < effectiveTop + threshold && y >= -60) {
    const factor = Math.min(1.4, Math.max(0.25, (effectiveTop + threshold - y) / threshold));
    nextVel = -Math.round(maxSpeed * factor);
  } else if (y > rect.bottom - threshold && y <= rect.bottom + 120) {
    const factor = Math.min(1.4, Math.max(0.25, (y - (rect.bottom - threshold)) / threshold));
    nextVel = Math.round(maxSpeed * factor);
  }
  dragAutoScrollVelocity = nextVel;
  if (nextVel !== 0 && !dragAutoScrollRaf) {
    dragAutoScrollRaf = requestAnimationFrame(runDragAutoScrollLoop);
  } else if (nextVel === 0 && dragAutoScrollRaf) {
    cancelAnimationFrame(dragAutoScrollRaf);
    dragAutoScrollRaf = null;
  }
}

export function clearDragAutoScroll(): void {
  dragAutoScrollVelocity = 0;
  if (dragAutoScrollRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(dragAutoScrollRaf);
    dragAutoScrollRaf = null;
  }
}

let activeDraggedElementInfo: any = null;

export function showHierarchyDragBadge(
  text: string,
  variant: string,
  clientX: number,
  clientY: number
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const badge = document.getElementById('dnd-hierarchy-floating-badge');
  if (!badge) return;
  if (!text) {
    badge.classList.remove('is-visible', 'is-inside', 'is-root', 'is-forbidden');
    return;
  }
  badge.textContent = text;
  badge.classList.remove('is-inside', 'is-root', 'is-forbidden');
  if (variant === 'inside') badge.classList.add('is-inside');
  else if (variant === 'root') badge.classList.add('is-root');
  else if (variant === 'forbidden') badge.classList.add('is-forbidden');
  badge.classList.add('is-visible');

  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;
  const rect = badge.getBoundingClientRect();
  const bw = rect.width || 220;
  const bh = rect.height || 28;
  const left = Math.min(Math.max(10, Math.round(clientX + 14)), Math.max(10, vw - bw - 10));
  const preferTop = clientY - bh - 16;
  const top =
    preferTop >= 10 ? Math.round(preferTop) : Math.min(vh - bh - 10, Math.round(clientY + 22));
  badge.style.left = `${left}px`;
  badge.style.top = `${top}px`;
}

export function hideHierarchyDragBadge(): void {
  if (typeof document === 'undefined') return;
  const badge = document.getElementById('dnd-hierarchy-floating-badge');
  if (badge) {
    badge.classList.remove('is-visible', 'is-inside', 'is-root', 'is-forbidden');
  }
}

export interface BindLongPressElementDragParams {
  rootEl: HTMLElement | null;
  itemSelector: string;
  reorderTargetSelector?: string;
  dateTargetSelector?: string;
  extraRootDropEls?: HTMLElement[];
  detachSubElementOnDateDrop?: boolean;
  onReorder?: (draggedKey: string, targetKey: string, position: 'before' | 'after') => void;
  onDropDate?: (
    tid: number,
    targetDate: string,
    isVirtual: boolean,
    elementKey: string
  ) => void;
  onHierarchyDrop?: (dragInfo: any, dropSpec: any) => void;
}

export function bindLongPressElementDrag({
  rootEl,
  itemSelector,
  reorderTargetSelector,
  dateTargetSelector,
  extraRootDropEls = [],
  detachSubElementOnDateDrop = false,
  onReorder,
  onDropDate,
  onHierarchyDrop,
}: BindLongPressElementDragParams): void {
  if (!rootEl || typeof document === 'undefined' || typeof window === 'undefined') return;
  const MOUSE_DRAG_THRESHOLD_PX = 12;
  const TOUCH_HOLD_MS = 260;
  const TOUCH_CANCEL_PX = 12;
  const win = window as any;

  let hoverReorderEl: HTMLElement | null = null;
  let hoverReorderPos: 'before' | 'after' | 'inside' = 'before';
  let hoverDateEl: HTMLElement | null = null;
  let hoverRootEl: HTMLElement | null = null;
  let hoverHierarchySpec: any = null;
  let activePointerCancel: (() => void) | null = null;

  const clearHoverMarkers = () => {
    if (hoverReorderEl) {
      hoverReorderEl.classList.remove(
        'drag-over-top',
        'drag-over-bottom',
        'drag-over-inside',
        'drag-over-root-edge',
        'drag-over-forbidden'
      );
      hoverReorderEl = null;
    }
    if (hoverDateEl) {
      hoverDateEl.classList.remove('drag-target-hover', 'drag-over-root');
      hoverDateEl = null;
    }
    if (hoverRootEl) {
      hoverRootEl.classList.remove('drag-over-root');
      hoverRootEl = null;
    }
    hoverHierarchySpec = null;
    hideHierarchyDragBadge();
  };

  const isWithinDragScope = (el: Element | null) => {
    if (!el) return false;
    if (rootEl.contains(el)) return true;
    return Array.isArray(extraRootDropEls) && extraRootDropEls.some((ext) => ext && ext.contains(el));
  };

  const getElementUnderDragPoint = (
    clientX: number,
    clientY: number,
    sourceItem: HTMLElement | null
  ): Element | null => {
    if (typeof document.elementsFromPoint === 'function') {
      const stack = document.elementsFromPoint(clientX, clientY);
      for (const el of stack) {
        if (
          !el ||
          el.id === 'dnd-hierarchy-floating-badge' ||
          el.id === 'touch-floating-tooltip' ||
          el.id === 'toast-container' ||
          Boolean(el.closest('#toast-container'))
        ) {
          continue;
        }
        if (sourceItem && (el === sourceItem || sourceItem.contains(el))) {
          continue;
        }
        if (sourceItem && reorderTargetSelector) {
          const closestCard = el.closest(reorderTargetSelector);
          if (closestCard === sourceItem) continue;
        }
        return el;
      }
      return null;
    }
    const prevPE = sourceItem ? sourceItem.style.pointerEvents : '';
    if (sourceItem) sourceItem.style.pointerEvents = 'none';
    const fallbackEl = document.elementFromPoint(clientX, clientY);
    if (sourceItem) sourceItem.style.pointerEvents = prevPE;
    return fallbackEl;
  };

  const getCleanTargetTitle = (cardEl: HTMLElement | null, targetId: number): string => {
    const tObj =
      targetId > 0
        ? AppState.elements.find((t) => !t.isVirtualRecurrence && t.id_element === targetId)
        : null;
    if (tObj && tObj.titre_element) return String(tObj.titre_element).trim();
    const titleNode = cardEl?.querySelector('.element-title-dynamic, .cal-element-chip-title');
    return String(titleNode?.textContent || 'Élément')
      .replace(/\(\d+\)\s*$/, '')
      .trim();
  };

  const resolveHoverFromElement = (
    underEl: Element | null,
    clientX: number,
    clientY: number,
    dragInfo: any
  ) => {
    clearHoverMarkers();
    if (!underEl || !dragInfo) return;

    const sourceItem: HTMLElement | null = dragInfo.sourceItem;
    const draggedId = Number(dragInfo.id) || 0;
    const draggedParentId = Number(dragInfo.parentId) || 0;
    const draggedIsVirtual = Boolean(dragInfo.isVirtual);
    const isNestingAllowed = Boolean(AppState.allowDndNesting);

    // 1. Zone explicite de dépôt à la racine
    const explicitRootZone = (underEl.closest('[data-drop-root]') ||
      (Array.isArray(extraRootDropEls)
        ? extraRootDropEls.find((ext) => ext && ext.contains(underEl))
        : null)) as HTMLElement | null;
    if (
      explicitRootZone &&
      isNestingAllowed &&
      onHierarchyDrop &&
      !draggedIsVirtual &&
      draggedId > 0 &&
      draggedParentId > 0
    ) {
      hoverRootEl = explicitRootZone;
      explicitRootZone.classList.add('drag-over-root');
      const rootPos =
        explicitRootZone.dataset?.dropRoot === 'start' ||
        (explicitRootZone !== rootEl && !rootEl.contains(explicitRootZone))
          ? 'start'
          : 'end';
      hoverHierarchySpec = { mode: 'root', rootPos };
      showHierarchyDragBadge(
        '⇤ Déposer au niveau principal (élément racine)',
        'root',
        clientX,
        clientY
      );
      return;
    }

    // 2. Carte / puce d'élément cible
    if (reorderTargetSelector) {
      let rTarget = underEl.closest<HTMLElement>(reorderTargetSelector);
      if (!isNestingAllowed && rTarget && rootEl.contains(rTarget)) {
        const draggedNormParent = draggedParentId > 0 ? draggedParentId : 0;
        while (rTarget && rootEl.contains(rTarget)) {
          const candidatePid = Number(rTarget.dataset.parentId) || 0;
          if (candidatePid === draggedNormParent && rTarget !== sourceItem) {
            break;
          }
          rTarget = rTarget.parentElement
            ? rTarget.parentElement.closest<HTMLElement>(reorderTargetSelector)
            : null;
        }
        if (!rTarget || !rootEl.contains(rTarget)) {
          const rawTarget = underEl.closest<HTMLElement>(reorderTargetSelector);
          if (rawTarget && rootEl.contains(rawTarget) && rawTarget !== sourceItem) {
            hoverHierarchySpec = { mode: 'locked_noop' };
            showHierarchyDragBadge(
              '🔒 Imbrication désactivée : réordonnancement entre éléments / sous-éléments de même niveau uniquement',
              'forbidden',
              clientX,
              clientY
            );
            return;
          }
        }
      } else if (isNestingAllowed && rTarget && rootEl.contains(rTarget)) {
        const initialTargetBottom = rTarget.getBoundingClientRect().bottom;
        if (clientY > initialTargetBottom) {
          let anc = rTarget.parentElement
            ? rTarget.parentElement.closest<HTMLElement>(reorderTargetSelector)
            : null;
          let matchedBottomAnc: HTMLElement | null = null;
          while (anc && rootEl.contains(anc) && anc !== sourceItem) {
            if (clientY >= anc.getBoundingClientRect().bottom - 10) {
              matchedBottomAnc = anc;
            }
            anc = anc.parentElement ? anc.parentElement.closest<HTMLElement>(reorderTargetSelector) : null;
          }
          if (matchedBottomAnc) {
            rTarget = matchedBottomAnc;
          }
        }
      }

      if (rTarget && rootEl.contains(rTarget) && rTarget !== sourceItem) {
        const targetId = Number(rTarget.dataset.elementId || rTarget.dataset.id) || 0;
        const targetKey = rTarget.dataset.elementKey || (targetId > 0 ? `real:${targetId}` : '');
        const targetParentId = Number(rTarget.dataset.parentId) || 0;
        const targetIsVirtual =
          rTarget.dataset.isVirtual === '1' || rTarget.classList.contains('is-virtual-recurrence');
        const targetDate = rTarget.dataset.elementDate || '';
        const targetCellDate = rTarget.dataset.cellDate || targetDate;
        const allowHierarchy =
          Boolean(onHierarchyDrop) &&
          !draggedIsVirtual &&
          draggedId > 0 &&
          !targetIsVirtual &&
          targetId > 0;
        const allowInsideDrop = allowHierarchy && isNestingAllowed;

        const subAcc = rTarget.querySelector(
          ':scope > .element-subelements-accordion, :scope > .daily-subelements-accordion, :scope > .cal-chip-subelements'
        );
        const fullRect = rTarget.getBoundingClientRect();
        let zone: 'before' | 'after' | 'inside' = 'before';

        if (
          subAcc &&
          (clientY >= subAcc.getBoundingClientRect().bottom - 1 || clientY >= fullRect.bottom - 9)
        ) {
          zone = 'after';
        } else {
          const ownHeight = subAcc
            ? Math.max(24, subAcc.getBoundingClientRect().top - fullRect.top)
            : Math.max(1, fullRect.height);
          const hoverZoneFn = win?.AgendaLogic?.computeHierarchyHoverZone || computeHierarchyHoverZone;
          if (typeof hoverZoneFn === 'function') {
            zone = hoverZoneFn({
              clientY,
              rowTop: fullRect.top,
              rowHeight: ownHeight,
              allowInside: allowInsideDrop,
              hasExpandedSubElementsBelow: Boolean(subAcc),
            });
          } else {
            zone = clientY < fullRect.top + ownHeight / 2 ? 'before' : 'after';
          }
        }

        const candidateParentId =
          zone === 'inside' ? targetId : targetParentId > 0 ? targetParentId : null;
        const canAssignFn = win?.AgendaLogic?.canAssignParentElement || canAssignParentElement;
        const isCycle =
          !draggedIsVirtual &&
          draggedId > 0 &&
          Boolean(
            (sourceItem && sourceItem.contains(rTarget)) ||
              (candidateParentId !== null &&
                typeof canAssignFn === 'function' &&
                !canAssignFn(AppState.elements, draggedId, candidateParentId))
          );

        if (isCycle) {
          hoverReorderEl = rTarget;
          rTarget.classList.add('drag-over-forbidden');
          hoverHierarchySpec = { mode: 'forbidden', targetId };
          showHierarchyDragBadge(
            "⛔ Impossible : sous-élément de l'élément déplacé",
            'forbidden',
            clientX,
            clientY
          );
          return;
        }

        hoverReorderEl = rTarget;
        const targetTitle = getCleanTargetTitle(rTarget, targetId);

        if (zone === 'inside' && allowInsideDrop) {
          hoverReorderPos = 'inside';
          rTarget.classList.add('drag-over-inside');
          hoverHierarchySpec = { mode: 'inside', targetId, targetKey, targetParentId: targetId, targetDate, targetCellDate };
          showHierarchyDragBadge(`↳ Placer comme sous-élément de « ${targetTitle} »`, 'inside', clientX, clientY);
          return;
        }

        const posDir: 'before' | 'after' = zone === 'after' ? 'after' : 'before';
        hoverReorderPos = posDir;
        rTarget.classList.add(posDir === 'before' ? 'drag-over-top' : 'drag-over-bottom');

        const nextParentNorm = targetParentId > 0 ? targetParentId : null;
        const prevParentNorm = draggedParentId > 0 ? draggedParentId : null;
        const effectiveSiblingNewDate = nextParentNorm === null ? targetCellDate || targetDate || null : targetDate || null;

        if (onHierarchyDrop && isNestingAllowed && !draggedIsVirtual && draggedId > 0 && prevParentNorm !== null && targetIsVirtual && nextParentNorm === null) {
          hoverHierarchySpec = { mode: 'detach_around_virtual', posDir, targetKey, targetDate, targetCellDate, newDate: effectiveSiblingNewDate };
          rTarget.classList.add('drag-over-root-edge');
          showHierarchyDragBadge(
            `⇤ Placer à la racine (${posDir === 'before' ? 'avant' : 'après'} « ${targetTitle} »)`,
            'root',
            clientX,
            clientY
          );
          return;
        }

        if (allowHierarchy && isNestingAllowed && prevParentNorm !== nextParentNorm) {
          hoverHierarchySpec = {
            mode: posDir,
            targetId,
            targetKey,
            targetParentId: nextParentNorm,
            targetDate,
            targetCellDate,
            newDate: effectiveSiblingNewDate,
          };
          if (prevParentNorm && !nextParentNorm) {
            rTarget.classList.add('drag-over-root-edge');
            showHierarchyDragBadge(
              `⇤ Placer à la racine (${posDir === 'before' ? 'avant' : 'après'} « ${targetTitle} »)`,
              'root',
              clientX,
              clientY
            );
          } else if (nextParentNorm) {
            const pTitle = getCleanTargetTitle(null, nextParentNorm);
            showHierarchyDragBadge(
              `↳ Sous-élément de « ${pTitle} » (${posDir === 'before' ? 'avant' : 'après'} « ${targetTitle} »)`,
              'inside',
              clientX,
              clientY
            );
          }
        } else if (onHierarchyDrop) {
          if (allowHierarchy && prevParentNorm && prevParentNorm === nextParentNorm) {
            hoverHierarchySpec = {
              mode: posDir,
              targetId,
              targetKey,
              targetParentId: nextParentNorm,
              targetDate,
              targetCellDate,
              newDate: effectiveSiblingNewDate,
            };
          }
          showHierarchyDragBadge(
            `↕ Placer ${posDir === 'before' ? 'avant' : 'après'} « ${targetTitle} »`,
            'reorder',
            clientX,
            clientY
          );
        }
        return;
      }
    }

    // 3. Cellule de date calendrier (ou zone lendemain)
    if (dateTargetSelector) {
      const dTarget = underEl.closest<HTMLElement>(dateTargetSelector);
      if (dTarget && rootEl.contains(dTarget)) {
        hoverDateEl = dTarget;
        const dDate = dTarget.dataset.targetDate || dTarget.dataset.date || '';
        if (
          detachSubElementOnDateDrop &&
          isNestingAllowed &&
          onHierarchyDrop &&
          !draggedIsVirtual &&
          draggedId > 0 &&
          draggedParentId > 0 &&
          dDate
        ) {
          dTarget.classList.add('drag-over-root');
          hoverHierarchySpec = {
            mode: 'root',
            rootPos: 'end',
            newDate: dDate,
            forceNewDate: true,
          };
          showHierarchyDragBadge(
            `⇤ Placer à la racine le ${formatDateFR(dDate)}`,
            'root',
            clientX,
            clientY
          );
        } else {
          dTarget.classList.add('drag-target-hover');
        }
        return;
      }
    }

    // 4. Espace libre du conteneur principal lorsqu'on déplace un sous-élément -> dépôt à la racine
    if (
      isNestingAllowed &&
      onHierarchyDrop &&
      !draggedIsVirtual &&
      draggedId > 0 &&
      draggedParentId > 0 &&
      isWithinDragScope(underEl)
    ) {
      const bottomRootZone = rootEl.querySelector<HTMLElement>('.hierarchy-root-dropzone');
      hoverRootEl = bottomRootZone || rootEl;
      hoverRootEl.classList.add('drag-over-root');
      hoverHierarchySpec = { mode: 'root', rootPos: 'end' };
      showHierarchyDragBadge(
        '⇤ Déposer au niveau principal (élément racine)',
        'root',
        clientX,
        clientY
      );
    }
  };

  const commitDropAction = (dragInfo: any) => {
    if (!dragInfo) return;
    const droppedReorderEl = hoverReorderEl;
    const droppedPos: 'before' | 'after' = hoverReorderPos === 'after' ? 'after' : 'before';
    const droppedDateEl = hoverDateEl;
    const droppedHierarchy = hoverHierarchySpec;
    clearHoverMarkers();

    if (droppedHierarchy && onHierarchyDrop) {
      onHierarchyDrop(dragInfo, droppedHierarchy);
      return;
    }

    if (droppedReorderEl && onReorder) {
      const targetTid = Number(
        droppedReorderEl.dataset.elementId || droppedReorderEl.dataset.id
      );
      const targetKey =
        droppedReorderEl.dataset.elementKey || (targetTid > 0 ? `real:${targetTid}` : '');
      if (dragInfo.key && targetKey && dragInfo.key !== targetKey) {
        onReorder(dragInfo.key, targetKey, droppedPos);
        return;
      }
    }

    if (droppedDateEl && onDropDate) {
      const targetDate = droppedDateEl.dataset.targetDate || droppedDateEl.dataset.date;
      if (targetDate) {
        onDropDate(dragInfo.id, targetDate, dragInfo.isVirtual, dragInfo.key);
      }
    }
  };

  let lastHtml5HoverSampleMs = 0;
  const handleHtml5DragOver = (e: DragEvent) => {
    if (!activeDraggedElementInfo || activeDraggedElementInfo.rootEl !== rootEl) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    handleDragAutoScroll(e, window);
    const now = Date.now();
    if (now - lastHtml5HoverSampleMs < 15 && (hoverReorderEl || hoverDateEl || hoverRootEl || hoverHierarchySpec)) {
      return;
    }
    lastHtml5HoverSampleMs = now;
    const underEl =
      getElementUnderDragPoint(e.clientX, e.clientY, activeDraggedElementInfo.sourceItem) ||
      (e.target instanceof Element ? e.target : null);
    resolveHoverFromElement(underEl, e.clientX, e.clientY, activeDraggedElementInfo);
  };

  const handleHtml5Drop = (e: DragEvent) => {
    if (!activeDraggedElementInfo || activeDraggedElementInfo.rootEl !== rootEl) return;
    e.preventDefault();
    e.stopPropagation();
    const info = activeDraggedElementInfo;
    if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
      const underEl =
        getElementUnderDragPoint(e.clientX, e.clientY, info.sourceItem) ||
        (e.target instanceof Element ? e.target : null);
      if (underEl) {
        resolveHoverFromElement(underEl, e.clientX, e.clientY, info);
      }
    }
    activeDraggedElementInfo = null;
    clearDragAutoScroll();
    document.body.classList.remove('is-dnd-dragging', 'is-dnd-dragging-subelement');
    if (info.sourceItem) {
      info.sourceItem.classList.remove('is-dragging', 'is-longpress-dragging');
    }
    commitDropAction(info);
  };

  const handleHtml5DragEnter = (e: DragEvent) => {
    if (!activeDraggedElementInfo || activeDraggedElementInfo.rootEl !== rootEl) return;
    e.preventDefault();
  };

  (rootEl as any).__elementHtml5DnDBound = true;
  rootEl.ondragenter = handleHtml5DragEnter;
  rootEl.ondragover = handleHtml5DragOver;
  rootEl.ondrop = handleHtml5Drop;
  (extraRootDropEls || []).forEach((ext) => {
    if (!ext) return;
    ext.ondragenter = handleHtml5DragEnter;
    ext.ondragover = handleHtml5DragOver;
    ext.ondrop = handleHtml5Drop;
  });

  let lastPointerDownItem: HTMLElement | null = null;
  const setChainDraggable = (startEl: HTMLElement, enabled: boolean) => {
    let cur: HTMLElement | null = startEl;
    while (cur && rootEl.contains(cur)) {
      if (!enabled) cur.setAttribute('draggable', 'false');
      else if (!cur.classList.contains('is-touch-text-unlocked')) cur.setAttribute('draggable', 'true');
      cur = cur.parentElement ? cur.parentElement.closest<HTMLElement>(itemSelector) : null;
    }
  };

  const items = Array.from(rootEl.querySelectorAll<HTMLElement>(itemSelector));
  items.forEach((item) => {
    item.setAttribute('draggable', 'true');

    const getItemDragMeta = () => {
      const tid = Number(item.dataset.elementId || item.dataset.id);
      const elementKey = item.dataset.elementKey || (tid ? (tid < 0 ? '' : `real:${tid}`) : '');
      const elementDate = item.dataset.elementDate || '';
      const parentId = Number(item.dataset.parentId) || 0;
      const isVirtual =
        item.dataset.isVirtual === '1' || item.classList.contains('is-virtual-recurrence');
      return { tid, elementKey, elementDate, parentId, isVirtual };
    };

    const resolveTargetElement = (target: EventTarget | null): Element | null => {
      if (target instanceof Element) return target;
      const node = target as Node | null;
      return node && node.parentElement ? node.parentElement : null;
    };
    const isSelectableTextZone = (t: Element | null, pointerType?: string): boolean =>
      shouldSuppressElementDragForTextSelection({
        pointerType,
        isTouchTextUnlocked: item.classList.contains('is-touch-text-unlocked'),
        selectionText: typeof window !== 'undefined' ? window.getSelection?.()?.toString() || '' : '',
        targetTagName: t?.tagName,
        isInsideExplicitDragHandle: Boolean(t?.closest('.drag-handle, [data-drag-handle]')),
        isInsideSelectableText: Boolean(
          t && t !== item && t.closest('.element-title-dynamic, .element-col-date, .element-desc, .element-notes, .element-meta, .element-badge, .element-actor-pill, .cal-chip-title, .cal-element-chip-title, .cal-chip-meta, .cal-element-chip-desc, .cal-element-chip-notes, .cal-element-chip-meta, .daily-element-notes, p, strong, em, small, time, code')
        ),
      });

    item.addEventListener('dragstart', (e) => {
      const tgt = resolveTargetElement(e.target);
      if (tgt && tgt.closest(itemSelector) !== item) return;
      if (lastPointerDownItem && lastPointerDownItem !== item && item.contains(lastPointerDownItem)) {
        e.preventDefault();
        return;
      }
      if ((tgt && tgt !== item && tgt.closest('input, select, textarea, button, a, video, audio')) || isSelectableTextZone(tgt, 'mouse')) {
        e.preventDefault();
        return;
      }
      e.stopPropagation();
      if (typeof activePointerCancel === 'function') {
        activePointerCancel();
        activePointerCancel = null;
      }
      try {
        window.getSelection?.()?.removeAllRanges?.();
      } catch {
        // Ignore
      }
      const { tid, elementKey, elementDate, parentId, isVirtual } = getItemDragMeta();
      activeDraggedElementInfo = {
        key: elementKey,
        id: tid,
        date: elementDate,
        parentId,
        isVirtual,
        sourceItem: item,
        rootEl,
      };
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', elementKey || String(tid));
        } catch {
          // Ignore
        }
      }
      document.body.classList.add('is-dnd-dragging');
      if (AppState.allowDndNesting && parentId > 0 && !isVirtual) {
        document.body.classList.add('is-dnd-dragging-subelement');
      }
      requestAnimationFrame(() => {
        if (activeDraggedElementInfo && activeDraggedElementInfo.sourceItem === item) {
          item.classList.add('is-dragging');
        }
      });
    });

    item.addEventListener('dragend', () => {
      clearHoverMarkers();
      clearDragAutoScroll();
      item.classList.remove('is-dragging', 'is-longpress-dragging');
      document.body.classList.remove('is-dnd-dragging', 'is-dnd-dragging-subelement');
      if (activeDraggedElementInfo && activeDraggedElementInfo.sourceItem === item) {
        activeDraggedElementInfo = null;
      }
    });

    item.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) { activePointerCancel?.(); return; }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const tgt = resolveTargetElement(e.target);
      if (tgt && tgt.closest(itemSelector) !== item) return;
      if (tgt?.closest('input, select, textarea, button, a, video, audio')) return;
      lastPointerDownItem = item;
      const isMouse = e.pointerType === 'mouse';
      const priorSelectionText =
        typeof window !== 'undefined' ? (window.getSelection?.()?.toString() || '').trim() : '';
      let startedOnMouseText = false;
      let initialItemRect: DOMRect | null = null;
      const restoreDraggable = () => {
        setChainDraggable(item, true);
        if (lastPointerDownItem === item) lastPointerDownItem = null;
      };
      if (isSelectableTextZone(tgt, e.pointerType)) {
        setChainDraggable(item, false);
        window.addEventListener('pointerup', restoreDraggable, { once: true });
        window.addEventListener('pointercancel', restoreDraggable, { once: true });
        if (!isMouse || priorSelectionText.length > 0) return;
        startedOnMouseText = true;
        initialItemRect = item.getBoundingClientRect();
      } else if (!isMouse) {
        setChainDraggable(item, false);
        window.addEventListener('pointerup', restoreDraggable, { once: true });
        window.addEventListener('pointercancel', restoreDraggable, { once: true });
      } else {
        setChainDraggable(item, true);
      }

      const startX = e.clientX;
      const startY = e.clientY;
      const pointerId = e.pointerId;
      let lastX = startX;
      let lastY = startY;
      let isDragging = false;
      let holdTimer: ReturnType<typeof setTimeout> | null = null;

      const { tid, elementKey, elementDate, parentId, isVirtual } = getItemDragMeta();

      const preventTouchScroll = (tev: TouchEvent) => {
        if (isDragging && tev.cancelable) {
          tev.preventDefault();
        }
      };

      const updateTargetsAtPoint = (clientX: number, clientY: number) => {
        const underEl = getElementUnderDragPoint(clientX, clientY, item);
        resolveHoverFromElement(
          underEl,
          clientX,
          clientY,
          activeDraggedElementInfo || {
            key: elementKey,
            id: tid,
            date: elementDate,
            parentId,
            isVirtual,
            sourceItem: item,
            rootEl,
          }
        );
      };

      const startPointerDrag = () => {
        if (isDragging) return;
        if (activeDraggedElementInfo && activeDraggedElementInfo.sourceItem === item) return;
        isDragging = true;
        try {
          window.getSelection?.()?.removeAllRanges?.();
        } catch {
          // Ignore
        }
        activeDraggedElementInfo = {
          key: elementKey,
          id: tid,
          date: elementDate,
          parentId,
          isVirtual,
          sourceItem: item,
          rootEl,
        };
        item.classList.add('is-dragging', 'is-longpress-dragging');
        document.body.classList.add('is-dnd-dragging');
        if (AppState.allowDndNesting && parentId > 0 && !isVirtual) {
          document.body.classList.add('is-dnd-dragging-subelement');
        }
        window.addEventListener('touchmove', preventTouchScroll, { passive: false });
        if (!isMouse) {
          try {
            item.setPointerCapture(pointerId);
          } catch {
            // Ignore
          }
        }
        updateTargetsAtPoint(lastX, lastY);
      };

      if (!isMouse) {
        holdTimer = setTimeout(startPointerDrag, TOUCH_HOLD_MS);
      }

      const cleanup = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        clearDragAutoScroll();
        hideHierarchyDragBadge();
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('touchmove', preventTouchScroll);
        window.removeEventListener('agenda:cancel-touch-drag', cancelFromHtml5);
        setChainDraggable(item, true);
        if (lastPointerDownItem === item) lastPointerDownItem = null;
        item.classList.remove('is-dragging', 'is-longpress-dragging');
        document.body.classList.remove('is-dnd-dragging', 'is-dnd-dragging-subelement');
        if (activePointerCancel === cancelFromHtml5) activePointerCancel = null;
        try { if (item.hasPointerCapture?.(pointerId)) item.releasePointerCapture(pointerId); } catch { /* Ignore */ }
      };

      const cancelFromHtml5 = () => {
        if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
        isDragging = false;
        item.classList.remove('is-longpress-dragging');
        setChainDraggable(item, true);
        if (lastPointerDownItem === item) lastPointerDownItem = null;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('touchmove', preventTouchScroll);
        window.removeEventListener('agenda:cancel-touch-drag', cancelFromHtml5);
        try { if (item.hasPointerCapture?.(pointerId)) item.releasePointerCapture(pointerId); } catch { /* Ignore */ }
      };
      activePointerCancel = cancelFromHtml5;
      window.addEventListener('agenda:cancel-touch-drag', cancelFromHtml5);

      let lastPointerHoverSampleMs = 0;
      function onPointerMove(ev: PointerEvent) {
        if (ev.pointerId !== pointerId) return;
        if (activeDraggedElementInfo && !isDragging) {
          cancelFromHtml5();
          return;
        }
        lastX = ev.clientX;
        lastY = ev.clientY;
        const dist = Math.hypot(lastX - startX, lastY - startY);
        if (!isDragging) {
          if (isMouse) {
            if (dist >= MOUSE_DRAG_THRESHOLD_PX) {
              const exitedTextLine =
                !startedOnMouseText ||
                Math.abs(lastY - startY) >= 9 ||
                Boolean(
                  initialItemRect &&
                    (lastX < initialItemRect.left - 4 ||
                      lastX > initialItemRect.right + 4 ||
                      lastY < initialItemRect.top - 4 ||
                      lastY > initialItemRect.bottom + 4)
                );
              if (exitedTextLine) {
                startPointerDrag();
              }
            }
          } else if (dist > TOUCH_CANCEL_PX) {
            cleanup();
          }
          return;
        }
        if (ev.cancelable) ev.preventDefault();
        handleDragAutoScroll(ev, window);
        const now = Date.now();
        if (now - lastPointerHoverSampleMs < 15 && (hoverReorderEl || hoverDateEl || hoverRootEl || hoverHierarchySpec)) {
          return;
        }
        lastPointerHoverSampleMs = now;
        updateTargetsAtPoint(lastX, lastY);
      }

      function onPointerUp(ev: PointerEvent) {
        if (ev.pointerId !== pointerId) return;
        const wasDragging = isDragging;
        if (wasDragging) {
          lastX = ev.clientX;
          lastY = ev.clientY;
          updateTargetsAtPoint(lastX, lastY);
        }
        const info = activeDraggedElementInfo;
        cleanup();
        if (!wasDragging) return;
        suppressPostPointerDragClick(rootEl);
        activeDraggedElementInfo = null;
        commitDropAction(info);
      }

      function onPointerCancel(ev: PointerEvent) {
        if (ev.pointerId !== pointerId) return;
        clearHoverMarkers();
        cleanup();
        activeDraggedElementInfo = null;
      }

      window.addEventListener('pointermove', onPointerMove, { passive: !isMouse });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    });
  });
}

/* ==========================================================================
   GALERIE MÉDIAS ÉTENDUE SUR LES CARTES LISTE & JOURNALIÈRE
   ========================================================================== */
export function renderExtendedMediaStripHtml(element: AgendaElement | null | undefined): string {
  return buildExtendedMediaStripMarkup(element);
}

export function bindExtendedMediaClicks(
  rootEl: HTMLElement | null,
  elementsList: AgendaElement[]
): void {
  bindScopedExtendedMediaClicks(rootEl, elementsList);
}

/* ==========================================================================
   DÉPLIAGE ARBORESCENT SUCCINCT & TOUT DÉVELOPPER / TOUT REPLIER
   ========================================================================== */
export const HEADER_EXPAND_ALL_SVG = clayIconSvg('13B', { size: 20 });
export const HEADER_COLLAPSE_ALL_SVG = clayIconSvg('13B_collapse', { size: 20 });

export function getActiveViewTreesForSuccinctToggle(): Array<{
  nodes: any[];
  contextPrefix: string;
}> {
  const view = AppState.activeView;
  if (view === 'list_succinct' || view === 'list_etendu') {
    const now = new Date();
    const rangeStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const rangeEnd = getRecurrenceHorizonEndDateLocal(now);
    const virtuals = generateVirtualRecurrences(AppState.elements, rangeStart, rangeEnd);
    const elements = applyUnifiedFilters([...AppState.elements, ...virtuals]);
    const rootTree = buildNestedElementTreeLocal(elements, AppState.elements, {
      includeAncestorShellsForVisibleSubElements: true,
    });
    return [{ nodes: rootTree, contextPrefix: '' }];
  }
  if (view === 'cal_daily') {
    const curDate = new Date(AppState.calDate);
    const elements = getDailyElementsForDate(curDate);
    const rootTree = buildNestedElementTreeLocal(elements, AppState.elements, {
      includeAncestorShellsForVisibleSubElements: true,
    });
    return [{ nodes: rootTree, contextPrefix: '' }];
  }
  if (view === 'cal_weekly') {
    const cur = new Date(
      AppState.calDate.getFullYear(),
      AppState.calDate.getMonth(),
      AppState.calDate.getDate()
    );
    const dayOfWeek = cur.getDay();
    const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
    const diff = cur.getDate() - dayOfWeek + (startDay === 1 ? (dayOfWeek === 0 ? -6 : 1) : 0);
    const startOfWeek = new Date(cur.getFullYear(), cur.getMonth(), diff);
    const endOfWeek = new Date(
      startOfWeek.getFullYear(),
      startOfWeek.getMonth(),
      startOfWeek.getDate() + 6
    );
    const weekVirtuals = generateVirtualRecurrences(AppState.elements, startOfWeek, endOfWeek);
    const allElements = applyUnifiedFilters([...AppState.elements, ...weekVirtuals]);
    const out: Array<{ nodes: any[]; contextPrefix: string }> = [];
    for (let i = 0; i < 7; i++) {
      const dayDate = new Date(
        startOfWeek.getFullYear(),
        startOfWeek.getMonth(),
        startOfWeek.getDate() + i
      );
      const dateStr = formatDateISO(dayDate);
      const dayTree = getCalendarCellTreeLocal(allElements, dateStr);
      if (dayTree.length > 0) {
        out.push({ nodes: dayTree, contextPrefix: dateStr });
      }
    }
    return out;
  }
  if (view === 'cal_monthly') {
    const d = AppState.calDate;
    const year = d.getFullYear();
    const month = d.getMonth();
    const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);
    let startingOffset = firstDayOfMonth.getDay() - startDay;
    if (startingOffset < 0) startingOffset += 7;
    const daysInMonth = lastDayOfMonth.getDate();
    const totalBeforeTrailing = startingOffset + daysInMonth;
    const trailingDays = (7 - (totalBeforeTrailing % 7)) % 7;
    const totalGridCells = totalBeforeTrailing + trailingDays;
    const gridStartDate = new Date(year, month, 1 - startingOffset);
    const gridEndDate = new Date(year, month, daysInMonth + trailingDays);
    const monthVirtuals = generateVirtualRecurrences(
      AppState.elements,
      gridStartDate,
      gridEndDate
    );
    const allElements = applyUnifiedFilters([...AppState.elements, ...monthVirtuals]);
    const out: Array<{ nodes: any[]; contextPrefix: string }> = [];
    for (let cellIdx = 0; cellIdx < totalGridCells; cellIdx++) {
      const cellDate = new Date(year, month, 1 - startingOffset + cellIdx);
      const curStr = formatDateISO(cellDate);
      const dayTree = getCalendarCellTreeLocal(allElements, curStr);
      if (dayTree.length > 0) {
        out.push({ nodes: dayTree, contextPrefix: curStr });
      }
    }
    return out;
  }
  return [];
}

export function collectActiveViewBranchAccordionKeys(): string[] {
  const trees = getActiveViewTreesForSuccinctToggle();
  if (trees.length === 0) return [];
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.collectTreeBranchAccordionKeys) {
    return win.AgendaLogic.collectTreeBranchAccordionKeys(trees);
  }
  try {
    return collectTreeBranchAccordionKeys(trees);
  } catch {
    const keys: string[] = [];
    const seen = new Set<string>();
    const walk = (list: any[], prefix: string) => {
      (list || []).forEach((node) => {
        if (!node || !node.element) return;
        if (Array.isArray(node.children) && node.children.length > 0) {
          const k = getSubElementAccordionKey(node.element, prefix);
          if (k && !seen.has(k)) {
            seen.add(k);
            keys.push(k);
          }
          walk(node.children, prefix);
        }
      });
    };
    trees.forEach(({ nodes, contextPrefix }) => walk(nodes, contextPrefix || ''));
    return keys;
  }
}

export function syncHeaderSuccinctTreeButtonUI(): void {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('btn-header-succinct-tree') as HTMLButtonElement | null;
  if (!btn) return;
  const isAnnual = AppState.activeView === 'cal_annual';
  const branchKeys = isAnnual ? [] : collectActiveViewBranchAccordionKeys();
  const isFilterActive = isFilterOrSearchActiveLocal();
  const allExpanded =
    branchKeys.length > 0 &&
    branchKeys.every((k) =>
      isFilterActive
        ? !AppState.filterCollapsedSubElements.has(k)
        : AppState.expandedSubElements.has(k)
    );
  btn.disabled = isAnnual;
  btn.classList.toggle('is-succinct-expanded', allExpanded);
  btn.setAttribute('aria-pressed', allExpanded ? 'true' : 'false');
  btn.title = isAnnual
    ? 'Indisponible en vue annuelle'
    : allExpanded
      ? "Replier l'arborescence"
      : "Déplier l'arborescence";
  btn.setAttribute('aria-label', btn.title);
}

export function toggleGlobalSuccinctSubElementsUI(): void {
  if (AppState.activeView === 'cal_annual') {
    showToast(
      "Le dépliage des sous-éléments s'utilise dans le Carnet de Route ou les vues Journalière, Hebdomadaire et Mensuelle.",
      'info'
    );
    return;
  }
  const branchKeys = collectActiveViewBranchAccordionKeys();
  if (branchKeys.length === 0) {
    showToast('Aucun élément parent avec sous-éléments à déplier dans la vue actuelle.', 'info');
    return;
  }
  const isFilterActive = isFilterOrSearchActiveLocal();
  const allExpanded = branchKeys.every((k) =>
    isFilterActive
      ? !AppState.filterCollapsedSubElements.has(k)
      : AppState.expandedSubElements.has(k)
  );

  if (allExpanded) {
    branchKeys.forEach((k) => {
      if (isFilterActive) {
        AppState.filterCollapsedSubElements.add(k);
      }
      AppState.expandedSubElements.delete(k);
    });
    renderActiveView();
    showToast('Arborescences repliées.', 'info');
  } else {
    AppState.expandedElements.clear();
    AppState.expandedListControls.clear();
    AppState.expandedDailyElements.clear();
    AppState.expandedDailyControls.clear();
    branchKeys.forEach((k) => {
      AppState.filterCollapsedSubElements.delete(k);
      AppState.expandedSubElements.add(k);
    });
    renderActiveView();
    showToast(
      "Tous les sous-éléments ont été dépliés en mode succinct jusqu'aux éléments feuilles.",
      'info'
    );
  }
}

export function computeHeaderExpandCollapseState(): {
  isAnnual: boolean;
  shouldCollapseNext: boolean;
  totalUnits: number;
  expandedUnits: number;
} {
  if (AppState.activeView === 'cal_annual') {
    return { isAnnual: true, shouldCollapseNext: false, totalUnits: 0, expandedUnits: 0 };
  }
  const isFilterActive = isFilterOrSearchActiveLocal();
  const trees = getActiveViewTreesForSuccinctToggle();
  let totalUnits = 0;
  let expandedUnits = 0;
  const isDaily = AppState.activeView === 'cal_daily';
  const isList = AppState.activeView === 'list_succinct' || AppState.activeView === 'list_etendu';

  const walkNodes = (nodes: any[], contextPrefix: string) => {
    (nodes || []).forEach((node) => {
      if (!node || !node.element) return;
      const t = node.element;
      totalUnits += 1;
      const isCardExpanded = isDaily
        ? isDailyCardExpanded(t)
        : isList
          ? isListCardExpanded(t)
          : AppState.expandedElements.has(t.id_element);
      if (isCardExpanded) {
        expandedUnits += 1;
      }
      if (Array.isArray(node.children) && node.children.length > 0) {
        totalUnits += 1;
        const accKey = getSubElementAccordionKey(t, contextPrefix || '');
        const subExp = isFilterActive
          ? !AppState.filterCollapsedSubElements.has(accKey)
          : AppState.expandedSubElements.has(accKey);
        if (subExp) expandedUnits += 1;
        walkNodes(node.children, contextPrefix || '');
      }
    });
  };

  trees.forEach(({ nodes, contextPrefix }) => {
    walkNodes(nodes, contextPrefix || '');
  });

  const shouldCollapseNext = totalUnits > 0 && expandedUnits >= totalUnits;
  AppState.headerExpandAllMode = shouldCollapseNext ? 'collapse' : 'expand';

  return { isAnnual: false, shouldCollapseNext, totalUnits, expandedUnits };
}

export function syncHeaderExpandCollapseToggleUI(): void {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('btn-header-toggle-expand-all') as HTMLButtonElement | null;
  if (!btn) return;
  const { isAnnual, shouldCollapseNext } = computeHeaderExpandCollapseState();
  btn.disabled = isAnnual;
  btn.classList.toggle('is-all-expanded', !isAnnual && shouldCollapseNext);
  btn.classList.toggle('is-succinct-expanded', !isAnnual && shouldCollapseNext);
  btn.setAttribute('aria-pressed', !isAnnual && shouldCollapseNext ? 'true' : 'false');
  const label = isAnnual
    ? 'Non disponible en vue annuelle'
    : shouldCollapseNext
      ? 'Tout replier'
      : 'Tout développer';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = shouldCollapseNext ? HEADER_COLLAPSE_ALL_SVG : HEADER_EXPAND_ALL_SVG;
}

let headerToggleExpandAllBound = false;
export function bindHeaderToggleExpandAllButton(): void {
  if (headerToggleExpandAllBound || typeof document === 'undefined') return;
  const btn = document.getElementById('btn-header-toggle-expand-all');
  if (!btn) return;
  headerToggleExpandAllBound = true;

  btn.addEventListener('click', () => {
    if (AppState.activeView === 'cal_annual') {
      showToast("Le dépliage global ne s'applique pas à la vue annuelle.", 'info');
      return;
    }
    const { shouldCollapseNext } = computeHeaderExpandCollapseState();
    const trees = getActiveViewTreesForSuccinctToggle();
    const isDaily = AppState.activeView === 'cal_daily';

    if (!shouldCollapseNext) {
      AppState.headerExpandAllMode = 'collapse';
      AppState.filterCollapsedSubElements.clear();
      AppState.collapsedSubElements.clear();
      AppState.collapsedBranchKeys.clear();

      const expandTreeNodes = (nodes: any[], contextPrefix: string) => {
        (nodes || []).forEach((node) => {
          if (!node || !node.element) return;
          const t = node.element;
          if (isDaily) {
            setDailyCardExpanded(t, true);
          } else {
            setListCardExpanded(t, true);
          }
          if (getElementCategoriesMeta(t).length > 1) {
            AppState.expandedElementCategories.add(String(t.id_element));
          }
          if (Array.isArray(node.children) && node.children.length > 0) {
            AppState.expandedSubElements.add(getSubElementAccordionKey(t, contextPrefix || ''));
            AppState.expandedSubElements.add(getSubElementAccordionKey(t, ''));
            if (t.date_prevue) {
              AppState.expandedSubElements.add(getSubElementAccordionKey(t, t.date_prevue));
            }
            expandTreeNodes(node.children, contextPrefix || '');
          }
        });
      };

      trees.forEach(({ nodes, contextPrefix }) => {
        expandTreeNodes(nodes, contextPrefix || '');
      });

      renderActiveView();
      showToast(
        isDaily
          ? 'Tous les éléments et sous-éléments du jour ont été développés.'
          : 'Tous les éléments et sous-éléments affichés ont été développés.',
        'info'
      );
    } else {
      AppState.headerExpandAllMode = 'expand';
      if (isDaily) {
        AppState.expandedDailyElements.clear();
        AppState.expandedDailyControls.clear();
      } else {
        AppState.expandedElements.clear();
        AppState.expandedListControls.clear();
      }
      AppState.expandedSubElements.clear();
      AppState.expandedElementCategories.clear();

      const filterActive = isFilterOrSearchActiveLocal();
      const collapseTreeNodes = (nodes: any[], contextPrefix: string) => {
        (nodes || []).forEach((node) => {
          if (!node || !node.element) return;
          if (Array.isArray(node.children) && node.children.length > 0) {
            const accKey = getSubElementAccordionKey(node.element, contextPrefix || '');
            const baseKey = getSubElementAccordionKey(node.element, '');
            const dateKey = node.element.date_prevue
              ? getSubElementAccordionKey(node.element, node.element.date_prevue)
              : '';
            AppState.collapsedSubElements.add(accKey);
            AppState.collapsedSubElements.add(baseKey);
            AppState.collapsedBranchKeys.add(accKey);
            AppState.collapsedBranchKeys.add(baseKey);
            if (dateKey) {
              AppState.collapsedSubElements.add(dateKey);
              AppState.collapsedBranchKeys.add(dateKey);
            }
            if (filterActive) {
              AppState.filterCollapsedSubElements.add(accKey);
              AppState.filterCollapsedSubElements.add(baseKey);
              if (dateKey) AppState.filterCollapsedSubElements.add(dateKey);
            }
            collapseTreeNodes(node.children, contextPrefix || '');
          }
        });
      };

      trees.forEach(({ nodes, contextPrefix }) => {
        collapseTreeNodes(nodes, contextPrefix || '');
      });

      renderActiveView();
      showToast(
        isDaily
          ? 'Tous les éléments du jour ont été repliés.'
          : 'Tous les éléments affichés ont été repliés.',
        'info'
      );
    }
  });
}

/* ==========================================================================
   SÉLECTION MULTIPLE GLOBALE & BARRE D'ACTIONS GROUPÉES
   ========================================================================== */
export function clearAllElementSelectionsUI(): void {
  if (Array.isArray(AppState.elements)) {
    AppState.elements.forEach((t) => {
      if (t) t.selection = false;
    });
  }
  if (typeof document !== 'undefined') {
    const checkAllEl = document.getElementById('check-select-all') as HTMLInputElement | null;
    if (checkAllEl) {
      checkAllEl.checked = false;
      checkAllEl.indeterminate = false;
    }
  }
  updateSelectionActionBar();
}

export function getSelectedElementsForBulkActionLocal(): AgendaElement[] {
  const trashMode = isTrashFilterActiveLocal();
  const list = AppState.elements || [];
  const realById = new Map<number, AgendaElement>();
  for (const item of list) {
    if (item && !item.isVirtualRecurrence && item.id_element > 0) {
      realById.set(Math.trunc(item.id_element), item);
    }
  }
  const resolved: AgendaElement[] = [];
  const seenRealIds = new Set<number>();
  for (const t of list) {
    if (!t || !t.selection) continue;
    let targetReal: AgendaElement | undefined;
    if (!t.isVirtualRecurrence && t.id_element > 0) {
      targetReal = t;
    } else {
      const parentId =
        typeof t.parent_element_id === 'number' && t.parent_element_id > 0
          ? Math.trunc(t.parent_element_id)
          : Math.abs(Math.trunc(t.id_element)) >= 100_000
            ? Math.floor(Math.abs(Math.trunc(t.id_element)) / 100_000)
            : Math.abs(Math.trunc(t.id_element));
      targetReal = parentId > 0 ? realById.get(parentId) : undefined;
    }
    if (!targetReal || seenRealIds.has(targetReal.id_element)) continue;
    const isTrashed = Boolean(targetReal.isTrash) || getElementStatusCode(targetReal) === 'supprime';
    if (trashMode ? isTrashed : !isTrashed) {
      seenRealIds.add(targetReal.id_element);
      resolved.push(targetReal);
    }
  }
  return resolved;
}

export function updateSelectionActionBar(): void {
  if (typeof document === 'undefined') return;
  const bar = document.getElementById('selection-action-bar');
  if (!bar) return;
  const isEligibleView = ['list_succinct', 'list_etendu', 'cal_daily'].includes(
    AppState.activeView
  );
  const trashMode = isTrashFilterActiveLocal();
  const selectedElements = getSelectedElementsForBulkActionLocal();
  const count = selectedElements.length;

  const btnComplete = document.getElementById('btn-bulk-complete');
  if (btnComplete) {
    btnComplete.style.display = trashMode ? 'none' : '';
  }

  if (isEligibleView && count > 0) {
    bar.style.display = 'flex';
    const badge = document.getElementById('selection-count-badge');
    if (badge) {
      badge.textContent = `${count} élément${count > 1 ? 's' : ''} sélectionné${count > 1 ? 's' : ''}`;
    }
  } else {
    bar.style.display = 'none';
  }
  syncStickyHeaderOffsets();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      syncStickyHeaderOffsets();
      if (AppState.activeView === 'cal_monthly') {
        updateMonthlyViewportFit();
      }
    });
  }
}

export function getEffectiveExpandedKeysForTree(nodes: any[], contextPrefix = ''): Set<string> {
  if (!isFilterOrSearchActiveLocal()) {
    return AppState.expandedSubElements;
  }
  const out = new Set<string>();
  const walk = (list: any[]) => {
    (list || []).forEach((node) => {
      if (node?.element && Array.isArray(node.children) && node.children.length > 0) {
        const accKey = getSubElementAccordionKey(node.element, contextPrefix);
        if (!AppState.filterCollapsedSubElements.has(accKey)) {
          out.add(accKey);
          walk(node.children);
        }
      }
    });
  };
  walk(nodes || []);
  return out;
}

export function collectVisibleSelectableIdsFromTreeLocal(
  nodes: any[],
  filterMatchedRealIds: Set<number>,
  expandedKeys: Set<string> = AppState.expandedSubElements,
  contextPrefix = ''
): number[] {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.collectVisibleSelectableElementIdsFromTree) {
    return win.AgendaLogic.collectVisibleSelectableElementIdsFromTree(
      nodes || [],
      filterMatchedRealIds,
      expandedKeys,
      contextPrefix
    );
  }
  return collectVisibleSelectableElementIdsFromTree(
    nodes || [],
    filterMatchedRealIds,
    expandedKeys,
    contextPrefix
  );
}

export function getVisibleSelectableElementIdsForActiveView(): number[] {
  const view = AppState.activeView;
  const globalFilteredReal = applyUnifiedFilters(AppState.elements || []).filter(
    (t) => t && !t.isVirtualRecurrence && t.id_element > 0
  );
  const globalMatchedSet = new Set(globalFilteredReal.map((t) => t.id_element));

  if (view === 'list_succinct' || view === 'list_etendu') {
    const now = new Date();
    const rangeStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const rangeEnd = getRecurrenceHorizonEndDateLocal(now);
    const virtuals = generateVirtualRecurrences(AppState.elements, rangeStart, rangeEnd);
    const elements = applyUnifiedFilters([...AppState.elements, ...virtuals]);
    const rootTree = buildNestedElementTreeLocal(elements, AppState.elements, {
      includeAncestorShellsForVisibleSubElements: true,
    });
    const effKeys = getEffectiveExpandedKeysForTree(rootTree, '');
    return collectVisibleSelectableIdsFromTreeLocal(rootTree, globalMatchedSet, effKeys, '');
  }

  if (view === 'cal_daily') {
    const dayElements = getDailyElementsForDate(AppState.calDate);
    const rootTree = buildNestedElementTreeLocal(dayElements, AppState.elements, {
      includeAncestorShellsForVisibleSubElements: true,
    });
    const effKeys = getEffectiveExpandedKeysForTree(rootTree, '');
    return collectVisibleSelectableIdsFromTreeLocal(rootTree, globalMatchedSet, effKeys, '');
  }

  if (view === 'cal_weekly') {
    const cur = new Date(
      AppState.calDate.getFullYear(),
      AppState.calDate.getMonth(),
      AppState.calDate.getDate()
    );
    const dayOfWeek = cur.getDay();
    const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
    const diff = cur.getDate() - dayOfWeek + (startDay === 1 ? (dayOfWeek === 0 ? -6 : 1) : 0);
    const startOfWeek = new Date(cur.getFullYear(), cur.getMonth(), diff);
    const endOfWeek = new Date(
      startOfWeek.getFullYear(),
      startOfWeek.getMonth(),
      startOfWeek.getDate() + 6
    );
    const weekVirtuals = generateVirtualRecurrences(AppState.elements, startOfWeek, endOfWeek);
    const allElements = applyUnifiedFilters([...AppState.elements, ...weekVirtuals]);
    const seen = new Set<number>();
    const result: number[] = [];
    for (let i = 0; i < 7; i++) {
      const dayDate = new Date(
        startOfWeek.getFullYear(),
        startOfWeek.getMonth(),
        startOfWeek.getDate() + i
      );
      const dateStr = formatDateISO(dayDate);
      const dayTree = getCalendarCellTreeLocal(allElements, dateStr);
      const effKeys = getEffectiveExpandedKeysForTree(dayTree, dateStr);
      collectVisibleSelectableIdsFromTreeLocal(dayTree, globalMatchedSet, effKeys, dateStr).forEach(
        (id) => {
          if (!seen.has(id)) {
            seen.add(id);
            result.push(id);
          }
        }
      );
    }
    return result;
  }

  if (view === 'cal_monthly') {
    const d = AppState.calDate;
    const year = d.getFullYear();
    const month = d.getMonth();
    const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);
    let startingOffset = firstDayOfMonth.getDay() - startDay;
    if (startingOffset < 0) startingOffset += 7;
    const daysInMonth = lastDayOfMonth.getDate();
    const totalBeforeTrailing = startingOffset + daysInMonth;
    const trailingDays = (7 - (totalBeforeTrailing % 7)) % 7;
    const totalGridCells = totalBeforeTrailing + trailingDays;
    const gridStartDate = new Date(year, month, 1 - startingOffset);
    const gridEndDate = new Date(year, month, daysInMonth + trailingDays);
    const monthVirtuals = generateVirtualRecurrences(
      AppState.elements,
      gridStartDate,
      gridEndDate
    );
    const allElements = applyUnifiedFilters([...AppState.elements, ...monthVirtuals]);
    const seen = new Set<number>();
    const result: number[] = [];
    for (let cellIdx = 0; cellIdx < totalGridCells; cellIdx++) {
      const cellDate = new Date(year, month, 1 - startingOffset + cellIdx);
      const curStr = formatDateISO(cellDate);
      const dayTree = getCalendarCellTreeLocal(allElements, curStr);
      const effKeys = getEffectiveExpandedKeysForTree(dayTree, curStr);
      collectVisibleSelectableIdsFromTreeLocal(dayTree, globalMatchedSet, effKeys, curStr).forEach(
        (id) => {
          if (!seen.has(id)) {
            seen.add(id);
            result.push(id);
          }
        }
      );
    }
    return result;
  }

  if (view === 'cal_annual') {
    const year = AppState.calDate.getFullYear();
    const yearPrefix = `${year}-`;
    const isStrictYearElement = (t: AgendaElement) =>
      Boolean(
        t &&
          typeof t.date_prevue === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(t.date_prevue) &&
          t.date_prevue.startsWith(yearPrefix)
      );
    const yearFilteredReal = globalFilteredReal.filter(isStrictYearElement);
    return filterActiveLeafElementsLocal(yearFilteredReal, AppState.elements)
      .filter((t) => t && !t.isVirtualRecurrence && t.id_element > 0)
      .map((t) => t.id_element);
  }

  return Array.from(globalMatchedSet);
}

export function updateSelectAllCheckbox(): void {
  if (typeof document === 'undefined') return;
  const checkAll = document.getElementById('check-select-all') as HTMLInputElement | null;
  if (!checkAll) return;
  const visibleIds = getVisibleSelectableElementIdsForActiveView();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const stFn = win?.AgendaLogic?.computeSelectAllCheckboxState || computeSelectAllCheckboxState;
  const st = stFn(AppState.elements, visibleIds);
  checkAll.checked = st.checked;
  checkAll.indeterminate = st.indeterminate;
  updateSelectionActionBar();
}

let selectAllCheckboxBound = false;
export function bindSelectAllCheckboxEvents(): void {
  if (selectAllCheckboxBound || typeof document === 'undefined') return;
  const checkSelectAll = document.getElementById('check-select-all') as HTMLInputElement | null;
  if (!checkSelectAll) return;
  selectAllCheckboxBound = true;
  const cb = getUiCoreCallbacks();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  checkSelectAll.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement;
    const checked = Boolean(target.checked);
    const visibleIds = checked ? getVisibleSelectableElementIdsForActiveView() : [];
    const applyFn = win?.AgendaLogic?.applyGlobalSelectAllToggle || applyGlobalSelectAllToggle;
    AppState.elements = applyFn(AppState.elements, checked, visibleIds);
    void saveStateToStorage();
    renderActiveView();
    cb.updateFilterModalCounts?.();
    showToast(
      checked ? 'Éléments visibles sélectionnés.' : 'Tous les éléments ont été désélectionnés.',
      'info'
    );
  });
}

/* ==========================================================================
   RENDU VUE CARNET DE ROUTE (`renderListView`)
   ========================================================================== */
export function renderListView(): void {
  if (typeof document === 'undefined') return;
  const listContainer = document.getElementById('element-list-items');
  if (!listContainer) return;

  const now = getNowDateInActiveTimezone();
  const rangeStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const rangeEnd = getRecurrenceHorizonEndDateLocal(now);
  const virtualOccurrences = generateVirtualRecurrences(AppState.elements, rangeStart, rangeEnd);

  const elements = sortElements(
    applyUnifiedFilters([...AppState.elements, ...virtualOccurrences]),
    null,
    AppState.intraDayOrderMap
  );
  const hierarchyIndex = createElementsHierarchyIndexLocal(AppState.elements);
  const rootTree = buildNestedElementTreeLocal(elements, AppState.elements, {
    includeAncestorShellsForVisibleSubElements: true,
    ...(hierarchyIndex ? { hierarchyIndex } : {}),
  });

  const visibleCount = countActiveLeafElementsInTreeLocal(rootTree);
  AppState.lastVisibleCount = visibleCount;
  const viewTitleEl = document.getElementById('list-view-title');
  if (viewTitleEl) {
    viewTitleEl.textContent = `(${visibleCount})`;
  }

  if (rootTree.length === 0) {
    cancelPendingProgressiveListRender();
    listContainer.innerHTML = `
            <div style="text-align: center; padding: 32px 16px; color: var(--color-text-muted); background: var(--color-surface); border: 1px dashed var(--color-border); border-radius: var(--radius-md);">
              <p style="font-size: 14px; font-weight: 600;">Aucun élément ne correspond à la sélection actuelle.</p>
              <p style="font-size: 11px; margin-top: 4px;">Modifiez vos critères de filtrage dans le menu ou créez un nouvel élément.</p>
            </div>
          `;
    updateSelectAllCheckbox();
    updateSelectionActionBar();
    return;
  }

  renderListRootTreeWithProgressiveSupport({
    listContainer,
    rootTree,
    hierarchyIndex,
    filteredElements: elements,
    virtualOccurrences,
    todayStr: getTodayISO(),
  });

  updateSelectAllCheckbox();
}

/* ==========================================================================
   RENDU VUE JOURNALIÈRE (`getDailyElementsForDate` & `renderCalendarDailyView`)
   ========================================================================== */
export function getDailyElementsForDate(curDate: Date): AgendaElement[] {
  const curDateStr = formatDateISO(curDate);
  const dayVirtuals = generateVirtualRecurrences(AppState.elements, curDate, curDate).filter(
    (t) => t.date_prevue === curDateStr
  );
  if (isFilterOrSearchActiveLocal()) {
    const filteredAll = applyUnifiedFilters([...AppState.elements, ...dayVirtuals]);
    const byId = new Map<number, AgendaElement>();
    for (const x of AppState.elements || []) {
      if (x && !x.isVirtualRecurrence && x.id_element > 0) byId.set(x.id_element, x);
    }
    const dayContextual = filteredAll.filter((t) => {
      if (t.date_prevue === curDateStr) return true;
      const rootAnc = findRootAncestorForElementLocal(t, AppState.elements, byId);
      return Boolean(rootAnc && rootAnc.date_prevue === curDateStr);
    });
    return sortElements(dayContextual, null, AppState.intraDayOrderMap);
  }
  const realDayElements = AppState.elements.filter((t) => t.date_prevue === curDateStr);
  return sortElements(
    applyUnifiedFilters([...realDayElements, ...dayVirtuals]),
    null,
    AppState.intraDayOrderMap
  );
}

export function renderCalendarDailyView(): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('cal-daily-container');
  if (!container) return;
  const cb = getUiCoreCallbacks();

  const curDate = new Date(AppState.calDate);
  const curDateStr = formatDateISO(curDate);
  const todayStr = getTodayISO();

  const prevDate = new Date(curDate);
  prevDate.setDate(prevDate.getDate() - 1);
  const prevDateStr = formatDateISO(prevDate);

  const nextDate = new Date(curDate);
  nextDate.setDate(nextDate.getDate() + 1);
  const nextDateStr = formatDateISO(nextDate);

  const elements = getDailyElementsForDate(curDate);
  const hierarchyIndex = createElementsHierarchyIndexLocal(AppState.elements);
  const rootTree = buildNestedElementTreeLocal(elements, AppState.elements, {
    includeAncestorShellsForVisibleSubElements: true,
    ...(hierarchyIndex ? { hierarchyIndex } : {}),
  });

  const maxElementsPerDay = normalizeMaxElementsPerDayValue(
    AppState.parametres?.nb_max_elements_jour,
    5
  );
  const activeDayCount = countActiveLeafElementsInTreeLocal(rootTree);
  AppState.lastVisibleCount = activeDayCount;
  const isOverloaded = activeDayCount > maxElementsPerDay;
  const dayHeaderText = formatDayHeaderShortYearFR(curDate);
  const dailyTitleEl = document.getElementById('cal-daily-title');
  if (dailyTitleEl) {
    const overloadTitle = `Nombre d'éléments supérieur au maximum configuré (${maxElementsPerDay})`;
    if (dailyTitleEl.querySelector('.view-header-inline-editor')) {
      const countEl = dailyTitleEl.querySelector<HTMLElement>('.view-header-count');
      if (countEl) {
        countEl.textContent = `(${activeDayCount})`;
        countEl.classList.toggle('is-overloaded', isOverloaded);
        if (isOverloaded) {
          countEl.setAttribute('title', overloadTitle);
        } else {
          countEl.removeAttribute('title');
        }
      }
    } else {
      const fullDayLabel = `${dayHeaderText}${curDateStr === todayStr ? ' (auj.)' : ''}`;
      dailyTitleEl.innerHTML = `<button type="button" class="view-editable-date-trigger" data-editable-view="daily" data-iso="${escapeHtml(curDateStr)}" title="Cliquer pour modifier la date affichée" aria-label="Modifier la date affichée (${escapeHtml(fullDayLabel)})">${escapeHtml(fullDayLabel)}</button> <span class="cal-day-element-count view-header-count ${isOverloaded ? 'is-overloaded' : ''}"${isOverloaded ? ` title="${escapeHtml(overloadTitle)}"` : ''}>(${activeDayCount})</span>`;
    }
  }

  let html = `
          <div class="daily-dropzone" data-target-date="${prevDateStr}">
            ⬅️ Déposer un élément ici pour le décaler à la veille (${formatDateFR(prevDateStr)})
          </div>
        `;

  const renderDailyNodeHtml = (node: any): string => {
    const t: AgendaElement = node.element;
    const pMeta = getPriorityMeta(t, todayStr);
    const itemPrioClass = 'item-' + pMeta.colorClass.replace('badge-', '');
    const stCode = getElementStatusCode(t);
    const isDone = stCode === 'termine';
    const isNew = stCode === 'nouveau';
    const isVirtual = Boolean(t.isVirtualRecurrence);
    const isExpanded = isDailyCardExpanded(t);
    const isOverdue =
      !isDone && stCode !== 'supprime' && Boolean(t.date_prevue) && t.date_prevue < todayStr;
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const nodeKind: 'branch' | 'leaf' =
      node.nodeKind || (hasChildren || (node.totalSubElementCount || 0) > 0 ? 'branch' : 'leaf');
    const cVisuals = getElementCriterionVisuals(t, todayStr, nodeKind);
    const isCustomColorMode = cVisuals.criterion !== 'priorites';
    const isSearchContextOnly = Boolean(node.isSearchContextAncestor && !node.isSearchDirectMatch);
    const borderColor = isSearchContextOnly ? 'var(--color-border-dark, #64748b)' : cVisuals.borderColor;
    const titleColor = isSearchContextOnly ? 'var(--color-text-muted)' : cVisuals.titleColor;
    const dailyCriterionClasses = isCustomColorMode
      ? cVisuals.hasCriterionColor
        ? `has-criterion-color${cVisuals.secondaryHexes.length >= 2 ? ' has-multi-criterion-stripe' : ''}`
        : 'is-criterion-neutral'
      : '';
    const respName = formatPersonName(t.id_responsable);
    const elementKey = getElementIntraDayKey(t);
    const accKey = getSubElementAccordionKey(t);
    const isFilterActive = isFilterOrSearchActiveLocal();
    const isSubExpanded =
      hasChildren &&
      (isFilterActive
        ? !AppState.filterCollapsedSubElements.has(accKey)
        : AppState.expandedSubElements.has(accKey));
    const dateFR = formatDateFR(t.date_prevue || curDateStr);
    const perLabel = getElementRecurrenceLabelLocal(t, true);
    const perLongLabel = isExpanded ? getElementRecurrenceLabelLocal(t, false) : perLabel;
    const statLabel = getElementRefItem('statuts', t)?.nom || t.statut || 'Activé';
    const activeDescCount =
      !isVirtual && t.id_element > 0
        ? hierarchyIndex?.activeDescendantCountById
          ? hierarchyIndex.activeDescendantCountById.get(t.id_element) || 0
          : getActiveDescendantIdsLocal([t.id_element]).length
        : 0;
    const isHierarchyLocked = !isDone && activeDescCount > 0;
    const parentElementObj =
      isExpanded && !isVirtual && t.parentId
        ? hierarchyIndex?.byId
          ? hierarchyIndex.byId.get(t.parentId) || null
          : AppState.elements.find((x) => !x.isVirtualRecurrence && x.id_element === t.parentId)
        : null;
    const subRatio =
      isExpanded && !isVirtual && t.id_element > 0
        ? typeof node.totalSubElementCount === 'number'
          ? {
              completedLeafSubElements:
                typeof node.completedLeafSubElementCount === 'number'
                  ? node.completedLeafSubElementCount
                  : Math.max(0, node.totalSubElementCount - (node.activeSubElementCount || 0)),
              totalLeafSubElements: node.totalSubElementCount,
            }
          : getSubElementCompletionRatioLocal(t)
        : { completedLeafSubElements: 0, totalLeafSubElements: 0 };
    const checkTitle = isHierarchyLocked
      ? `🔒 Action verrouillée : ${activeDescCount} sous-élément(s) actif(s) à terminer ou supprimer d'abord`
      : isDone
        ? 'Marquer actif'
        : 'Marquer terminé';

    const mediaStripHtml = isExpanded ? renderExtendedMediaStripHtml(t) : '';
    const hasDetailedContent = Boolean(mediaStripHtml || t.desc || t.notes);

    const searchMatchClass = isSearchContextOnly ? 'is-search-context-ancestor' : '';
    const searchMatchAttr = node.isSearchDirectMatch
      ? ' data-search-match="direct"'
      : isSearchContextOnly
        ? ' data-search-match="ancestor"'
        : '';

    return `
            <div class="daily-element-item ${itemPrioClass} ${dailyCriterionClasses} ${nodeKind === 'branch' ? 'is-branch-element' : 'is-leaf-element'} ${isExpanded ? 'is-card-expanded' : ''} ${isDone ? 'is-completed' : ''} ${isNew ? 'is-nouveau' : ''} ${isOverdue ? 'is-overdue' : ''} ${isVirtual ? 'is-virtual-recurrence' : ''} ${node.depth > 0 ? 'is-subelement' : ''} ${searchMatchClass}" data-element-id="${t.id_element}" data-element-key="${escapeHtml(elementKey)}" data-element-date="${escapeHtml(t.date_prevue || curDateStr)}" data-is-virtual="${isVirtual ? '1' : '0'}" data-parent-id="${t.parentId || ''}" data-subelement-depth="${node.depth}" data-tree-kind="${nodeKind}"${searchMatchAttr} style="--element-criterion-accent: ${cVisuals.accentHex}; --element-criterion-stripe: ${cVisuals.stripeBackground}; border-left: 4px solid ${borderColor} !important;">
              <div class="daily-element-main-line">
                ${
                  isExpanded
                    ? `
                  <div class="element-actions element-actions-row" role="toolbar" aria-label="Actions de ${escapeHtml(t.titre_element)}">
                    <button type="button" class="btn btn-secondary btn-sm btn-move-order btn-daily-move-up" data-btn-icon-only="1" data-key="${escapeHtml(elementKey)}" title="Monter" aria-label="Monter ${escapeHtml(t.titre_element)}">${clayIconSvg('35B', { size: 18 })}</button>
                    <button type="button" class="btn btn-secondary btn-sm btn-move-order btn-daily-move-down" data-btn-icon-only="1" data-key="${escapeHtml(elementKey)}" title="Descendre" aria-label="Descendre ${escapeHtml(t.titre_element)}">${clayIconSvg('36B', { size: 18 })}</button>
                    ${
                      !isVirtual
                        ? `
                      <button type="button" class="btn btn-secondary btn-sm btn-add-subelement" data-btn-icon-only="1" data-id="${t.id_element}" title="Ajouter un sous-élément" aria-label="Ajouter un sous-élément à ${escapeHtml(t.titre_element)}">${clayIconSvg('37B', { size: 18 })}</button>
                      <button type="button" class="btn btn-secondary btn-sm btn-edit-element" data-btn-icon-only="1" data-id="${t.id_element}" title="Modifier" aria-label="Modifier ${escapeHtml(t.titre_element)}">${clayIconSvg('5B', { size: 18 })}</button>
                      <button type="button" class="btn btn-secondary btn-sm btn-transfer-element-inline" data-btn-icon-only="1" data-id="${t.id_element}" title="Dupliquer, copier ou déplacer" aria-label="Dupliquer, copier ou déplacer ${escapeHtml(t.titre_element)}">${clayIconSvg('38B', { size: 18 })}</button>
                      <button type="button" class="btn btn-secondary btn-sm btn-trash-icon btn-delete-element-inline" data-btn-icon-only="1" data-id="${t.id_element}" title="Supprimer" aria-label="Supprimer ${escapeHtml(t.titre_element)}">${clayIconSvg('43B', { className: 'trash-icon-svg', size: 18 })}</button>
                    `
                        : `
                      <button type="button" class="btn btn-secondary btn-sm btn-edit-element" data-has-label="1" data-id="${t.parent_element_id}" title="Modifier la règle" aria-label="Modifier la règle">${clayIconSvg('5B')} Règle</button>
                    `
                    }
                  </div>
                `
                    : ''
                }

                <div class="daily-element-title-row">
                  <span class="drag-handle" data-drag-handle="1" title="${isVirtual ? 'Glisser pour déplacer cette occurrence' : AppState.allowDndNesting ? 'Glisser pour déplacer ou imbriquer en sous-élément' : 'Glisser pour réordonner cet élément (imbrication désactivée)'}" aria-hidden="true">⋮⋮</span>
                  ${
                    hasChildren
                      ? `
                    <button type="button" class="btn-subelement-collapse" data-accordion-key="${escapeHtml(accKey)}" data-element-id="${t.id_element}" data-parent-id="${t.parent_element_id || ''}" data-date-context="" aria-expanded="${isSubExpanded ? 'true' : 'false'}" title="${isSubExpanded ? 'Replier les sous-éléments (double-clic : tout déplier)' : 'Déplier les sous-éléments (double-clic : tout déplier)'}" aria-label="${isSubExpanded ? 'Replier' : 'Déplier'} les sous-éléments de ${escapeHtml(t.titre_element)}">${renderChevronSvgHtml()}</button>
                  `
                      : ''
                  }
                  ${
                    !isVirtual && !isHierarchyLocked
                      ? `<input type="checkbox" class="element-check-complete" data-id="${t.id_element}" ${isDone ? 'checked' : ''} title="${escapeHtml(checkTitle)}" aria-label="${escapeHtml(checkTitle)} — ${escapeHtml(t.titre_element)}" />`
                      : ''
                  }
                  <strong class="element-title-dynamic ${isDone ? 'is-element-completed' : ''} ${isVirtual ? 'is-element-recurrence' : ''} ${isNew ? 'is-element-nouveau' : ''}" data-key="${escapeHtml(elementKey)}" role="button" tabindex="0" aria-expanded="${isExpanded ? 'true' : 'false'}" title="${isExpanded ? 'Cliquer pour replier les détails de cet élément' : 'Cliquer pour développer les détails de cet élément'}" style="color: ${titleColor} !important; ${isDone ? 'text-decoration: line-through;' : ''}">${renderElementTitleWithCounterHtml(t, isNew, AppState.elements, node, hierarchyIndex)}</strong>
                  ${
                    !isVirtual
                      ? `
                    <input type="checkbox" class="element-check-custom-select" data-id="${t.id_element}" ${t.selection ? 'checked' : ''} title="Sélectionner cet élément" aria-label="Sélectionner ${escapeHtml(t.titre_element)}" style="margin-left: auto; flex-shrink: 0;" />
                  `
                      : ''
                  }
                </div>

                ${
                  isExpanded
                    ? `
                  <div class="daily-element-controls-meta element-second-line">
                    ${renderElementEtatBadgeHtml(t)}
                    <span class="badge-element-status"><strong>Statut :</strong> ${escapeHtml(statLabel)}</span>
                    ${t.date_prevue ? `<span class="element-col-date ${isOverdue ? 'overdue' : ''}" title="Date prévue">${escapeHtml(dateFR)}</span>` : ''}
                    <span class="badge-priority ${pMeta.colorClass}" ${pMeta.customStyle ? `style="${pMeta.customStyle}"` : ''}>${escapeHtml(pMeta.label)}</span>
                    <span class="daily-element-period-badge" title="${escapeHtml(perLongLabel)}">${escapeHtml(perLabel)}</span>
                    ${isVirtual ? '<span class="badge-virtual-occ">Occurrence</span>' : ''}
                    ${renderCategoryBadgeHtml(t)}
                    <span class="badge-element-meta"><strong>Durée :</strong> ${t.duree_reelle || 0}m / ${t.duree_prevue || 0}m</span>
                    <span class="badge-element-meta"><strong>Responsable :</strong> ${escapeHtml(respName)}</span>
                    ${t.id_demandeur ? `<span class="badge-element-meta"><strong>Demandeur :</strong> ${escapeHtml(formatPersonName(t.id_demandeur))}</span>` : ''}
                    ${t.id_executant ? `<span class="badge-element-meta"><strong>Exécutant :</strong> ${escapeHtml(formatPersonName(t.id_executant))}</span>` : ''}
                    ${t.id_fournisseur ? `<span class="badge-element-meta"><strong>Fournisseur :</strong> ${escapeHtml(formatPersonName(t.id_fournisseur))}</span>` : ''}
                    ${t.id_sous_traitant ? `<span class="badge-element-meta"><strong>Sous-traitant :</strong> ${escapeHtml(formatPersonName(t.id_sous_traitant))}</span>` : ''}
                    ${parentElementObj ? `<span class="badge-element-meta"><strong>Élément parent :</strong> ${escapeHtml(getFormattedElementTitleLocal(parentElementObj, AppState.elements, null, hierarchyIndex))}</span>` : ''}
                    ${subRatio.totalLeafSubElements > 0 ? `<span class="badge-element-meta"><strong>Sous-éléments :</strong> ${subRatio.completedLeafSubElements} / ${subRatio.totalLeafSubElements} sous-éléments terminés</span>` : ''}
                  </div>
                `
                    : ''
                }
              </div>
              ${
                isExpanded
                  ? `
                <div class="element-extended-row">
                  ${mediaStripHtml}
                  ${t.desc ? `<div class="element-col-desc">${escapeHtml(t.desc)}</div>` : ''}
                  ${t.notes ? `<div class="element-col-notes"><strong>Notes :</strong> ${escapeHtml(t.notes)}</div>` : ''}
                  ${!hasDetailedContent ? '<div class="element-col-empty-detail">Aucune description ni note renseignée.</div>' : ''}
                </div>
              `
                  : ''
              }
              ${
                isSubExpanded
                  ? `
                <div class="daily-subelements-accordion" role="group" aria-label="Sous-éléments de ${escapeHtml(t.titre_element)}">
                  ${node.children.map((childNode: any) => renderDailyNodeHtml(childNode)).join('')}
                </div>
              `
                  : ''
              }
            </div>
          `;
  };

  if (rootTree.length === 0) {
    html += `
            <div style="text-align: center; padding: 24px; color: var(--color-text-muted);">
              <p style="font-size: 13px; font-weight: 600;">Aucun élément programmé pour cette journée.</p>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-daily-add-element" style="margin-top: 8px;">➕ Ajouter un élément pour ce jour</button>
            </div>
          `;
  } else {
    html += rootTree.map((node) => renderDailyNodeHtml(node)).join('');
  }

  html += `
          <div class="hierarchy-root-dropzone" data-drop-root="end" role="region" aria-label="Zone de dépôt au niveau principal">
            ⇤ Déposer ici pour placer au niveau principal (élément racine)
          </div>
          <div class="daily-dropzone" data-target-date="${nextDateStr}">
            ➡️ Déposer un élément ici pour le décaler au lendemain (${formatDateFR(nextDateStr)})
          </div>
        `;

  container.innerHTML = html;

  document.getElementById('btn-daily-add-element')?.addEventListener('click', () => {
    cb.openElementModal?.(null, curDateStr);
  });

  container.querySelectorAll<HTMLElement>('.btn-subelement-collapse').forEach((btn) => {
    setupSubElementCollapseButton(btn, renderCalendarDailyView);
  });

  const dailyDndElements = collectTreeDndElements(rootTree, elements);

  container
    .querySelectorAll<HTMLElement>('.daily-element-title-row .element-title-dynamic')
    .forEach((titleEl) => {
      bindElementTitleExpandToggle(titleEl, {
        isDragActive: () => Boolean(activeDraggedElementInfo),
        onToggle: (isKeyboard) => {
          const item = titleEl.closest<HTMLElement>('.daily-element-item');
          const key = titleEl.dataset.key || item?.dataset.elementKey || '';
          const tid = Number(item?.dataset.elementId || 0);
          if (!key && !tid) return;
          const targetEl =
            dailyDndElements.find((x) => getElementIntraDayKey(x) === key) ||
            AppState.elements.find((x) => !x.isVirtualRecurrence && x.id_element === tid);
          if (targetEl) {
            setDailyCardExpanded(targetEl, !isDailyCardExpanded(targetEl));
          } else {
            const willOpen = !AppState.expandedDailyControls.has(key);
            if (willOpen) {
              if (key) AppState.expandedDailyControls.add(key);
              if (tid > 0) AppState.expandedDailyElements.add(tid);
            } else {
              if (key) AppState.expandedDailyControls.delete(key);
              if (tid > 0) AppState.expandedDailyElements.delete(tid);
            }
          }
          renderCalendarDailyView();
          if (isKeyboard && key) {
            const escapedKey = key.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
            container
              .querySelector<HTMLElement>(
                `.daily-element-title-row .element-title-dynamic[data-key="${escapedKey}"]`
              )
              ?.focus({ preventScroll: true });
          }
          syncHeaderSuccinctTreeButtonUI();
          syncHeaderExpandCollapseToggleUI();
        },
      });
    });

  container.querySelectorAll<HTMLInputElement>('.element-check-complete').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (el.getAttribute('aria-disabled') === 'true') {
        e.preventDefault();
        const tid = Number(el.dataset.id);
        const v = validateParentTransitionLocal([tid], 'complete');
        showToast(
          v.message ||
            'Impossible de terminer cet élément parent tant que des sous-éléments sont actifs.',
          'warning'
        );
      }
    });
    el.addEventListener('change', (e) => {
      e.stopPropagation();
      const target = e.target as HTMLInputElement;
      if (el.getAttribute('aria-disabled') === 'true') {
        target.checked = false;
        return;
      }
      const tid = Number(target.dataset.id);
      if (tid > 0) cb.toggleElementComplete?.(tid);
    });
  });

  container.querySelectorAll<HTMLElement>('.btn-add-subelement').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const parentId = Number((e.currentTarget as HTMLElement).dataset.id);
      if (parentId > 0) cb.openElementModal?.(null, curDateStr, parentId);
    });
  });

  container.querySelectorAll<HTMLElement>('.btn-edit-element').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      cb.openElementModal?.(Number((e.currentTarget as HTMLElement).dataset.id));
    });
  });

  container.querySelectorAll<HTMLElement>('.btn-transfer-element-inline').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const tid = Number((e.currentTarget as HTMLElement).dataset.id);
      if (tid > 0 && typeof cb.openAgendaTransferModal === 'function') {
        cb.openAgendaTransferModal([tid]);
      }
    });
  });

  container.querySelectorAll<HTMLElement>('.btn-delete-element-inline').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const tid = Number((e.currentTarget as HTMLElement).dataset.id);
      if (tid > 0) {
        cb.confirmDeleteElementById?.(tid);
      }
    });
  });

  const getSiblingListForDailyItem = (btnEl: HTMLElement): AgendaElement[] => {
    const item = btnEl.closest<HTMLElement>('.daily-element-item');
    const pid = Number(item?.dataset.parentId || 0);
    if (pid > 0) {
      return sortElements(
        AppState.elements.filter(
          (x) =>
            !x.isVirtualRecurrence &&
            !x.isTrash &&
            getElementStatusCode(x) !== 'supprime' &&
            x.parentId === pid
        ),
        null,
        AppState.intraDayOrderMap
      );
    }
    return rootTree.map((n) => n.element);
  };

  container.querySelectorAll<HTMLElement>('.btn-daily-move-up').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      moveElementOrderStep(el.dataset.key || '', -1, getSiblingListForDailyItem(el));
    });
  });
  container.querySelectorAll<HTMLElement>('.btn-daily-move-down').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      moveElementOrderStep(el.dataset.key || '', 1, getSiblingListForDailyItem(el));
    });
  });

  container.querySelectorAll<HTMLInputElement>('.element-check-custom-select').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
    });
    el.addEventListener('change', (e) => {
      e.stopPropagation();
      const target = e.target as HTMLInputElement;
      const tid = Number(target.dataset.id);
      const element = AppState.elements.find((x) => x.id_element === tid);
      if (element) {
        element.selection = target.checked;
        void saveStateToStorage();
        updateSelectAllCheckbox();
        cb.updateFilterModalCounts?.();
        updateSelectionActionBar();
      }
    });
  });

  const dailyHeaderBar = document.querySelector<HTMLElement>('#view-cal-daily .view-header-bar');
  bindExtendedMediaClicks(container, dailyDndElements);
  bindLongPressElementDrag({
    rootEl: container,
    itemSelector: '.daily-element-item',
    reorderTargetSelector: '.daily-element-item',
    dateTargetSelector: '.daily-dropzone',
    extraRootDropEls: dailyHeaderBar ? [dailyHeaderBar] : [],
    onReorder: (draggedKey, targetKey, position) => {
      reorderMixedElementsUI(dailyDndElements, draggedKey, targetKey, position);
    },
    onDropDate: (tid, targetDate, _isVirt, elementKey) => {
      moveElementToDateUI(tid, targetDate, elementKey, dailyDndElements);
    },
    onHierarchyDrop: (dragInfo, dropSpec) => {
      handleHierarchyDropUI(dragInfo, dropSpec, dailyDndElements, { preserveDate: true });
    },
  });

  updateCounters();
  updateSelectAllCheckbox();
}

/* ==========================================================================
   ROUTEUR CENTRAL DES 5 VUES MÉTIER (`renderActiveView`)
   ========================================================================== */
export function renderActiveView(): void {
  const view = AppState.activeView;
  persistActiveView(view);

  const normalizedViewKey = view === 'list_etendu' ? 'list_succinct' : view;
  if (AppState.lastRenderedViewKey !== normalizedViewKey) {
    resetAllListAndDailyExpandedCards();
    AppState.expandedSubElements.clear();
    AppState.filterCollapsedSubElements.clear();
    AppState.collapsedBranchKeys.clear();
    AppState.lastRenderedViewKey = normalizedViewKey;
  }
  const curFilterSig = getFilterSearchSignatureLocal();
  if (AppState.lastFilterSignature !== curFilterSig) {
    if (!AppState._preserveTreeStateOnNextFilterPass) {
      AppState.filterCollapsedSubElements.clear();
    }
    AppState._preserveTreeStateOnNextFilterPass = false;
    AppState.lastFilterSignature = curFilterSig;
  } else if (AppState._preserveTreeStateOnNextFilterPass) {
    AppState._preserveTreeStateOnNextFilterPass = false;
  }

  if (typeof document === 'undefined') return;
  const cb = getUiCoreCallbacks();

  const selectViews = document.getElementById('select-views') as HTMLSelectElement | null;
  if (selectViews && selectViews.value !== normalizedViewKey) {
    selectViews.value = normalizedViewKey;
  }

  document.querySelectorAll('.view-container').forEach((el) => el.classList.remove('active-view'));

  if (view === 'list_succinct' || view === 'list_etendu') {
    document.getElementById('view-list')?.classList.add('active-view');
    renderListView();
  } else {
    cancelPendingProgressiveListRender();
    if (view === 'cal_monthly') {
      document.getElementById('view-cal-monthly')?.classList.add('active-view');
      cb.renderCalendarMonthlyView?.();
    } else if (view === 'cal_annual') {
      document.getElementById('view-cal-annual')?.classList.add('active-view');
      cb.renderCalendarAnnualView?.();
    } else if (view === 'cal_weekly') {
      document.getElementById('view-cal-weekly')?.classList.add('active-view');
      cb.renderCalendarWeeklyView?.();
    } else if (view === 'cal_daily') {
      document.getElementById('view-cal-daily')?.classList.add('active-view');
      renderCalendarDailyView();
    }
  }

  updateCounters();
  cb.updateFilterModalCounts?.();
  updateSelectionActionBar();
  syncHeaderSuccinctTreeButtonUI();
  syncHeaderExpandCollapseToggleUI();
  syncHeaderCustomSortButtonUI();
  syncDndNestingButtonsUI();
}

if (typeof window !== 'undefined') {
  (window as any).renderActiveView = renderActiveView;
}

registerSurgicalViewHostHooks({
  renderCategoryBadgeHtml,
  renderChevronSvgHtml,
  getSubElementAccordionKey,
  setupSubElementCollapseButton,
  moveElementOrderStep,
  isElementDragActive: () => Boolean(activeDraggedElementInfo),
  syncHeaderSuccinctTreeButtonUI,
  syncHeaderExpandCollapseToggleUI,
  updateSelectAllCheckbox,
  updateSelectionActionBar,
  rebindListContainerDnd: (listContainer, rootTree, filteredElements) => {
    const listCtrlBar = document.querySelector<HTMLElement>('#view-list .list-controls-bar');
    const listDndElements = collectTreeDndElements(rootTree, filteredElements);
    bindLongPressElementDrag({
      rootEl: listContainer,
      itemSelector: '.element-card',
      reorderTargetSelector: '.element-card',
      extraRootDropEls: listCtrlBar ? [listCtrlBar] : [],
      onReorder: (draggedKey, targetKey, position) => {
        reorderMixedElementsUI(listDndElements, draggedKey, targetKey, position, {
          preserveDate: true,
        });
      },
      onHierarchyDrop: (dragInfo, dropSpec) => {
        handleHierarchyDropUI(dragInfo, dropSpec, listDndElements, { preserveDate: true });
      },
    });
  },
  renderFullListView: renderListView,
  renderFullDailyView: renderCalendarDailyView,
});

registerUiCoreCallbacks({
  renderActiveView,
  renderListView,
  renderCalendarDailyView,
  patchSingleElementCard: trySurgicalSingleCardUpdate,
  updateSelectAllCheckbox,
  updateSelectionActionBar,
  syncHeaderSuccinctTreeButtonUI,
  syncHeaderExpandCollapseToggleUI,
  sortElements,
  applyUnifiedFilters,
  getFilteredElements,
  getDailyElementsForDate,
  buildNestedElementTreeLocal,
});
