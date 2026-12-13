/**
 * @file src/ui/views/headerController.ts
 * @description Contrôleur modulaire de l'en-tête collant à 5 lignes (`#app-main-header`),
 * pliage/dépliage individuel des lignes 2 à 5, glisser-déposer unifié souris + appui long tactile
 * inter-zones (avec verrouillage de `hdr-row-visibility` sur `row1_right` et compatibilité `playfulLogoEscape.ts`),
 * réorganisation des conteneurs de menus, popovers rapides (hauteur des cadres, typographie/police),
 * filtres multicritères accordéon et synchronisation des compteurs/icônes d'en-tête.
 */

import {
  DEFAULT_MAIN_MENU_FAVORITE_IDS,
  MAIN_MENU_FAVORITES_STORAGE_KEY,
  normalizeHeaderLayout,
  moveHeaderItemInLayout,
  normalizeHeaderRowsVisibility,
  upgradeHeaderRowsVisibilityForLayout,
  parseHeaderRowsVisibilityParam,
  parseHeaderLayoutParam,
  isLegacyDefaultHeaderLayout,
  setAllHeaderRowsVisibility,
  toggleHeaderRowVisibility,
  formatHeaderRowChoiceLabel,
  resolveHeaderViewportAlignmentMode,
  computeMenuDropPosition,
  isMultiCriteriaFilterActive,
  createEmptyMultiCriteriaFilter,
  buildMultiCriteriaGroups,
  normalizeMultiCriteriaFilter,
  formatMultiCriteriaSummary,
  filterDuplicateElements,
  toggleMultiCriteriaGroupAll,
  toggleMultiCriteriaOption,
  isDefaultSortConfig,
  countGlobalHeaderElements,
  formatGlobalHeaderElementsBadge,
  normalizeEnabledModuleIds,
  remapLegacyMainMenuItemId,
  type HeaderLayoutMap,
  type HeaderRowsVisibilityMap,
  type HeaderZoneId,
  type CollapsibleHeaderRowId,
  type MultiCriteriaFilterState,
  type SortRule,
} from '../../logic.ts';
import { clayIconSvg } from '../core/clay3dIcons.ts';

import {
  AppState,
  DEFAULT_SORT_CONFIG,
  DND_NESTING_HEADER_ACTIVE_TITLE,
  DND_NESTING_HEADER_LOCKED_TITLE,
  DND_NESTING_MENU_ACTIVE_LABEL,
  DND_NESTING_MENU_ACTIVE_TITLE,
  DND_NESTING_MENU_LOCKED_LABEL,
  DND_NESTING_MENU_LOCKED_TITLE,
  LEGACY_STORAGE_KEYS_HEADER_LAYOUT,
  LEGACY_STORAGE_KEYS_HEADER_ROWS_VISIBILITY,
  STORAGE_KEY_DND_NESTING,
  STORAGE_KEY_HEADER_LAYOUT,
  STORAGE_KEY_HEADER_ROWS_VISIBILITY,
  STORAGE_KEY_MENU_ORDERS,
  computeReorderedIds,
  createDefaultRefTablesLocal,
  escapeHtml,
  formatPersonName,
  getUiCoreCallbacks,
  restorePreSearchTreeSnapshot,
  isTextSearchQueryActive,
  isLongPressSuppressingClick,
  registerUiCoreCallbacks,
  showToast,
  suppressPostPointerDragClick,
} from '../core/appStateStore.ts';

import { saveStateToStorage } from '../core/persistenceAndSyncUi.ts';

import {
  applyElementFrameHeightToDOM,
  applyViewTypographyToDOM,
  bindSystemFontPickerElement,
  closeAllSystemFontPickers,
  getElementFrameHeightMetricsLocal,
  getViewFontFamilyCssLocal,
  getViewFontFamilyLabelLocal,
  normalizeElementFrameHeightLocal,
  normalizeViewFontFamilyLocal,
  normalizeViewFontSizeLocal,
  persistElementFrameHeight,
  persistViewFontFamily,
  persistViewFontSize,
  renderSystemFontPickerOptions,
  stepElementFrameHeightLocal,
  stepViewFontSizeLocal,
} from '../core/themeAndTypographyUi.ts';

import { getActiveDefaultZipFilename } from '../core/backupImportExportUi.ts';

import {
  syncVisualViewportSafeArea,
  updateMonthlyViewportFit,
} from './calendarZoomAndTouchTooltips.ts';

/* ==========================================================================
   CONSTANTES D'EN-TÊTE SUR 5 LIGNES & VISIBILITÉ DES LIGNES REPLIABLES
   ========================================================================== */
export const DEFAULT_MENU_ORDERS: Record<string, string[]> = {};
export const LOCKED_HEADER_RIGHT_ITEM_ID_LOCAL = 'hdr-row-visibility';

export const HEADER_ZONE_KEYS_LOCAL: readonly HeaderZoneId[] = [
  'row1',
  'row1_right',
  'row2',
  'row2_right',
  'row3',
  'row3_right',
  'row4_left',
  'row4_center',
  'row4_right',
  'row5_left',
  'row5_right',
];

export const DEFAULT_HEADER_LAYOUT_LOCAL: HeaderLayoutMap = {
  row1: [
    'hdr-logo',
    'hdr-storage-auth',
    'hdr-sync-badge',
    'hdr-agenda-selector',
    'hdr-rename-agenda',
    'hdr-total-elements',
    'hdr-exit-save',
  ],
  row1_right: [LOCKED_HEADER_RIGHT_ITEM_ID_LOCAL],
  row2: [],
  row2_right: [],
  row3: [
    'hdr-hide-completed',
    'hdr-hide-occurrences',
    'hdr-select-all',
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-toggle-expand-all',
    'hdr-frame-height',
    'hdr-font-size',
  ],
  row3_right: ['hdr-multifilter', 'hdr-custom-sort'],
  row4_left: ['hdr-main-menu'],
  row4_center: ['hdr-select-views'],
  row4_right: ['hdr-new-element', 'hdr-quick-voice'],
  row5_left: [],
  row5_right: [],
};

export const COLLAPSIBLE_HEADER_ROWS_META: ReadonlyArray<{
  id: CollapsibleHeaderRowId;
  domId: string;
  label: string;
}> = [
  { id: 'row2', domId: 'header-row-2', label: 'Ligne 2' },
  { id: 'row3', domId: 'header-row-3', label: 'Ligne 3' },
  { id: 'row4', domId: 'header-row-4', label: 'Ligne 4' },
  { id: 'row5', domId: 'header-row-5', label: 'Ligne 5' },
];

/* ==========================================================================
   HAUTEUR DYNAMIQUE DE L'EN-TÊTE COLLANT & BARRE DE SÉLECTION
   ========================================================================== */
export function syncStickyHeaderOffsets(): void {
  syncVisualViewportSafeArea();
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const headerEl = document.querySelector('header.app-header');
  const selBar = document.getElementById('selection-action-bar');
  if (headerEl) {
    const h = Math.ceil(headerEl.getBoundingClientRect().height);
    if (h > 0) {
      root.style.setProperty('--app-header-height', `${h}px`);
    }
  }
  const selVisible = Boolean(selBar && selBar.style.display !== 'none' && selBar.offsetHeight > 0);
  const selOffset = selVisible && selBar ? Math.ceil(selBar.getBoundingClientRect().height) + 8 : 0;
  root.style.setProperty('--selection-bar-offset', `${selOffset}px`);
}

let headerStickyRoBound = false;
export function setupHeaderStickyResizeObserver(): void {
  if (headerStickyRoBound || typeof document === 'undefined' || typeof ResizeObserver === 'undefined') {
    return;
  }
  headerStickyRoBound = true;
  const stickyRo = new ResizeObserver(() => {
    syncStickyHeaderOffsets();
    if (AppState.activeView === 'cal_monthly') {
      updateMonthlyViewportFit();
    }
  });
  const headerEl = document.querySelector('header.app-header');
  const selBarEl = document.getElementById('selection-action-bar');
  if (headerEl) stickyRo.observe(headerEl);
  if (selBarEl) stickyRo.observe(selBarEl);
}

let viewportResizeSyncBound = false;
export function setupViewportResizeSync(): void {
  if (viewportResizeSyncBound || typeof window === 'undefined') return;
  viewportResizeSyncBound = true;
  const onViewportResize = () => {
    syncStickyHeaderOffsets();
    if (AppState.activeView === 'cal_monthly') {
      updateMonthlyViewportFit();
    }
  };
  window.addEventListener('resize', onViewportResize);
  window.addEventListener('orientationchange', onViewportResize);
}

/* ==========================================================================
   FILTRE MULTICRITÈRE ACCORDÉON & ICÔNES D'ÉTAT D'EN-TÊTE
   ========================================================================== */
export function isMultiCriteriaFilterActiveLocal(): boolean {
  const mc = AppState.multiCriteriaFilter;
  if (!mc || typeof mc !== 'object') return false;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const ctx = { refTables: AppState.refTables, parametres: AppState.parametres };
  if (win?.AgendaLogic?.isMultiCriteriaFilterActive) {
    return win.AgendaLogic.isMultiCriteriaFilterActive(mc, ctx);
  }
  try {
    return isMultiCriteriaFilterActive(mc, ctx);
  } catch {
    if (Boolean(mc.onlyDuplicates)) return true;
    return (['categories', 'priorites', 'statuts', 'unites_periodicite', 'personnes'] as const).some(
      (k) => Array.isArray((mc as any)[k]) && (mc as any)[k].length > 0
    );
  }
}

export function isElementFilterOnlyActiveLocal(): boolean {
  return Boolean(
    (AppState.currentFilter && AppState.currentFilter !== 'toutes') ||
      (AppState.filterPersonId !== null &&
        AppState.filterPersonId !== undefined &&
        (AppState.filterPersonId as any) !== '') ||
      (AppState.filterCategoryId && AppState.filterCategoryId.trim() !== '') ||
      isMultiCriteriaFilterActiveLocal()
  );
}

export function isSearchOrRegexActiveLocal(): boolean {
  return isTextSearchQueryActive();
}

export function isFilterOrSearchActiveLocal(): boolean {
  return isElementFilterOnlyActiveLocal() || isSearchOrRegexActiveLocal();
}

export function getFilterSearchSignatureLocal(): string {
  return JSON.stringify([
    AppState.currentFilter || 'toutes',
    AppState.filterPersonId ?? '',
    AppState.filterCategoryId || '',
    AppState.multiCriteriaFilter || {},
    normalizeEnabledModuleIds(AppState.parametres?.enabled_modules),
    AppState.searchIsRegexMode ? 'regex' : 'bool',
    AppState.searchIsRegexMode
      ? AppState.regexFilter instanceof RegExp
        ? AppState.regexFilter.source
        : ''
      : (AppState.searchActiveQuery || '').trim(),
  ]);
}

export function buildMultiCriteriaGroupsLocal(): any[] {
  const refs = AppState.refTables || createDefaultRefTablesLocal();
  const personnes = AppState.personnes || [];
  const opts = { parametres: AppState.parametres };
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.buildMultiCriteriaGroups) {
    return win.AgendaLogic.buildMultiCriteriaGroups(refs, personnes, opts);
  }
  try {
    return buildMultiCriteriaGroups(refs, personnes, opts);
  } catch {
    return [
      {
        key: 'categories',
        title: 'Catégories',
        allOptionLabel: 'Toutes',
        allSummaryLabel: 'Toutes catégories',
        options: [
          { id: '__none__', label: 'Sans catégorie' },
          ...(refs.categories || []).map((c) => ({ id: c.id, label: c.nom, color: c.couleur })),
        ],
      },
      {
        key: 'priorites',
        title: 'Priorités',
        allOptionLabel: 'Toutes',
        allSummaryLabel: 'Toutes priorités',
        options: (refs.priorites || []).map((p) => ({ id: p.id, label: p.nom, color: p.couleur })),
      },
      {
        key: 'statuts',
        title: 'Statuts',
        allOptionLabel: 'Tous',
        allSummaryLabel: 'Tous statuts',
        options: (refs.statuts || []).map((s) => ({ id: s.id, label: s.nom, color: s.couleur })),
      },
      {
        key: 'unites_periodicite',
        title: 'Unités de périodicité',
        allOptionLabel: 'Toutes',
        allSummaryLabel: 'Toutes unités de périodicité',
        options: [
          { id: 'aucune', label: 'Aucune (ponctuel)' },
          { id: 'jour', label: 'Jour' },
          { id: 'semaine', label: 'Semaine' },
          { id: 'mois', label: 'Mois' },
          { id: 'annee', label: 'Année' },
        ],
      },
      {
        key: 'personnes',
        title: 'Personnes',
        allOptionLabel: 'Toutes',
        allSummaryLabel: 'Toutes personnes',
        options: [
          { id: '__none__', label: 'Sans personne' },
          ...personnes.map((p) => ({ id: String(p.id_personne), label: formatPersonName(p) })),
        ],
      },
    ];
  }
}

export function normalizeMultiCriteriaStateLocal(groups: any[] | null = null): MultiCriteriaFilterState {
  const g = groups || buildMultiCriteriaGroupsLocal();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.normalizeMultiCriteriaFilter) {
    AppState.multiCriteriaFilter = win.AgendaLogic.normalizeMultiCriteriaFilter(
      AppState.multiCriteriaFilter,
      g
    );
    return AppState.multiCriteriaFilter;
  }
  try {
    AppState.multiCriteriaFilter = normalizeMultiCriteriaFilter(AppState.multiCriteriaFilter, g);
    return AppState.multiCriteriaFilter;
  } catch {
    const next: any = {
      categories: [],
      priorites: [],
      statuts: [],
      unites_periodicite: [],
      personnes: [],
      onlyDuplicates: Boolean(AppState.multiCriteriaFilter?.onlyDuplicates),
    };
    g.forEach((group: any) => {
      const validIds = new Set(group.options.map((o: any) => o.id));
      const raw = Array.isArray((AppState.multiCriteriaFilter as any)?.[group.key])
        ? (AppState.multiCriteriaFilter as any)[group.key]
        : [];
      next[group.key] = Array.from(
        new Set(
          raw
            .map((x: unknown) => String(x || '').trim())
            .filter((id: string) => validIds.has(id))
        )
      );
    });
    AppState.multiCriteriaFilter = next;
    return next;
  }
}

export function formatMultiCriteriaSummaryLocal(groups: any[] | null = null): string {
  const g = groups || buildMultiCriteriaGroupsLocal();
  const normalized = normalizeMultiCriteriaStateLocal(g);
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.formatMultiCriteriaSummary) {
    return win.AgendaLogic.formatMultiCriteriaSummary(normalized, g, ' · ', 'Tous critères');
  }
  try {
    return formatMultiCriteriaSummary(normalized, g, ' · ', 'Tous critères');
  } catch {
    const tokens: string[] = [];
    if (normalized.onlyDuplicates) {
      tokens.push('Doublons');
    }
    g.forEach((group: any) => {
      const sel: string[] = (normalized as any)[group.key] || [];
      if (sel.length === 0) return;
      if (group.options.length > 0 && sel.length === group.options.length) {
        tokens.push(group.allSummaryLabel);
      } else {
        const set = new Set(sel);
        group.options.forEach((opt: any) => {
          if (set.has(opt.id)) tokens.push(opt.label);
        });
      }
    });
    return tokens.length > 0 ? tokens.join(' · ') : 'Tous critères';
  }
}

function formatActiveFilterAndSearchTooltipLocal(summaryOverride?: string): string {
  const parts: string[] = [];
  const mcSummary =
    typeof summaryOverride === 'string' ? summaryOverride : formatMultiCriteriaSummaryLocal();
  if (mcSummary && mcSummary !== 'Tous critères') {
    parts.push(mcSummary);
  }
  if (AppState.currentFilter && AppState.currentFilter !== 'toutes') {
    parts.push(AppState.currentFilter);
  }
  if (
    AppState.filterPersonId !== null &&
    AppState.filterPersonId !== undefined &&
    (AppState.filterPersonId as any) !== ''
  ) {
    parts.push(formatPersonName(AppState.filterPersonId));
  }
  if (AppState.regexFilter instanceof RegExp) {
    parts.push(`Regex : /${AppState.regexFilter.source}/i`);
  } else if (AppState.searchActiveQuery && AppState.searchActiveQuery.trim() !== '') {
    parts.push(`Recherche : ${AppState.searchActiveQuery.trim()}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Critères actifs';
}

export function syncHeaderFilterIconStateUI(): void {
  if (typeof document === 'undefined') return;
  const btnEl = document.getElementById('btn-header-multifilter');
  if (!btnEl) return;
  const isActive = isFilterOrSearchActiveLocal();
  btnEl.classList.toggle('is-filter-active', isActive);
  if (isActive) {
    const detail = formatActiveFilterAndSearchTooltipLocal();
    btnEl.title = `Filtres & Recherche actifs : ${detail}`;
    btnEl.setAttribute('aria-label', `Filtres & Recherche actifs : ${detail}`);
  } else {
    btnEl.title = 'Filtres & Recherche';
    btnEl.setAttribute('aria-label', 'Filtres & Recherche');
  }
}

export function syncSearchControlsUI(): void {
  if (typeof document === 'undefined') return;
  const rawVal = AppState.searchRawInput || '';
  const isRegex = Boolean(AppState.searchIsRegexMode);
  const regexErr = AppState.searchRegexError || '';
  const syntaxWarn = !isRegex ? AppState.searchSyntaxWarning || '' : '';
  const hasAnySearchOrInput =
    rawVal.length > 0 ||
    Boolean(AppState.searchActiveQuery && AppState.searchActiveQuery.trim() !== '') ||
    AppState.regexFilter instanceof RegExp ||
    regexErr.length > 0;

  const inputEl = document.getElementById('regex-pattern-input') as HTMLInputElement | null;
  const resetBtn = document.getElementById('btn-modal-search-reset') as HTMLButtonElement | null;
  const regexBtn = document.getElementById('btn-modal-search-regex-mode') as HTMLButtonElement | null;
  const errorEl = document.getElementById('modal-search-error') as HTMLElement | null;

  if (inputEl && inputEl.value !== rawVal) {
    inputEl.value = rawVal;
  }
  if (inputEl) {
    inputEl.placeholder = isRegex
      ? 'Expression Regex (Entrée pour valider)…'
      : 'ex. : (Urgent OU Important) ET NON Terminé';
    if (regexErr) {
      inputEl.setAttribute('aria-invalid', 'true');
      inputEl.classList.add('is-regex-invalid');
    } else {
      inputEl.removeAttribute('aria-invalid');
      inputEl.classList.remove('is-regex-invalid');
    }
  }
  if (resetBtn) {
    resetBtn.hidden = !hasAnySearchOrInput;
  }
  if (regexBtn) {
    regexBtn.setAttribute('aria-pressed', isRegex ? 'true' : 'false');
    regexBtn.classList.toggle('is-active', isRegex);
    regexBtn.title = isRegex
      ? 'Mode Regex actif (validation sur Entrée, clic bouton ou sortie du champ) — cliquer pour revenir au mode standard/booléen'
      : 'Activer le mode expression régulière (Regex)';
  }
  if (errorEl) {
    if (regexErr) {
      errorEl.textContent = regexErr;
      errorEl.classList.remove('is-syntax-warning');
      errorEl.classList.add('is-regex-error');
      errorEl.hidden = false;
    } else if (syntaxWarn) {
      errorEl.textContent = `Syntaxe booléenne ajustée : ${syntaxWarn}`;
      errorEl.classList.remove('is-regex-error');
      errorEl.classList.add('is-syntax-warning');
      errorEl.hidden = false;
    } else {
      errorEl.textContent = '';
      errorEl.classList.remove('is-regex-error', 'is-syntax-warning');
      errorEl.hidden = true;
    }
  }
  syncHeaderFilterIconStateUI();
}

export function syncQuickResetFilterButtonsUI(): void {
  syncHeaderFilterIconStateUI();
  syncSearchControlsUI();
}

export function resetAllFiltersAndSearchesUI(
  options: { closeModals?: boolean; toast?: boolean } = {}
): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const cb = getUiCoreCallbacks();
  AppState.currentFilter = 'toutes';
  AppState.filterPersonId = null;
  AppState.filterCategoryId = '';
  AppState.multiCriteriaFilter = win?.AgendaLogic?.createEmptyMultiCriteriaFilter
    ? win.AgendaLogic.createEmptyMultiCriteriaFilter({ parametres: AppState.parametres })
    : createEmptyMultiCriteriaFilter({ parametres: AppState.parametres });
  AppState.regexFilter = null;
  AppState.searchRawInput = '';
  AppState.searchActiveQuery = '';
  AppState.searchRegexError = '';
  AppState.searchSyntaxWarning = '';
  AppState.searchDirectMatchRealIds.clear();
  AppState.searchDirectMatchKeys.clear();
  AppState.searchAncestorBranchRealIds.clear();
  const restoredFromSnap = restorePreSearchTreeSnapshot();
  if (!restoredFromSnap) {
    AppState.filterCollapsedSubElements.clear();
  }

  if (typeof document !== 'undefined') {
    const mfSel = document.getElementById('modal-filter-select') as HTMLSelectElement | null;
    const mpSel = document.getElementById('modal-filter-personne') as HTMLSelectElement | null;
    const regexInput = document.getElementById('regex-pattern-input') as HTMLInputElement | null;
    if (mfSel) mfSel.value = 'toutes';
    if (mpSel) mpSel.value = '';
    if (regexInput) regexInput.value = '';
  }

  refreshMultiCriteriaFilterUI();
  cb.updateFilterModalCounts?.();
  cb.updateFilterLiveSummaryUI?.();
  cb.renderRegexPreview?.('');
  syncQuickResetFilterButtonsUI();
  if (options.closeModals) {
    cb.closeModal?.('modal-filter');
  }
  cb.renderActiveView?.();
  if (options.toast !== false) {
    showToast('Tous les filtres et recherches ont été réinitialisés.', 'info');
  }
}

export const MULTIFILTER_INSTANCES = [
  {
    key: 'header',
    rootId: 'header-multifilter',
    btnId: 'btn-header-multifilter',
    summaryId: 'header-multifilter-summary',
    popoverId: 'modal-filter-multicriteria',
  },
] as const;

export function clampMultiFilterPopoverPosition(
  rootEl: HTMLElement | null,
  popoverEl: HTMLElement | null
): void {
  if (!rootEl || !popoverEl || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  popoverEl.style.left = '';
  popoverEl.style.right = '';
  popoverEl.style.transform = '';
  requestAnimationFrame(() => {
    if (!rootEl.classList.contains('is-open')) return;
    const rect = popoverEl.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 360;
    const margin = 8;
    let shiftX = 0;
    if (rect.left < margin) {
      shiftX = margin - rect.left;
    } else if (rect.right > vw - margin) {
      shiftX = vw - margin - rect.right;
    }
    if (Math.abs(shiftX) >= 1) {
      popoverEl.style.transform = `translateX(${Math.round(shiftX)}px)`;
    }
  });
}

export function renderMultiCriteriaDropdownInstance(
  inst: { key: string; rootId: string; btnId: string; summaryId?: string; popoverId: string },
  groups: any[],
  normalizedState: MultiCriteriaFilterState,
  summaryText: string,
  isActive: boolean
): void {
  if (typeof document === 'undefined') return;
  const rootEl = document.getElementById(inst.rootId);
  const btnEl = document.getElementById(inst.btnId);
  const summaryEl = inst.summaryId ? document.getElementById(inst.summaryId) : null;
  const popoverEl = document.getElementById(inst.popoverId);
  if (!rootEl || !btnEl || !popoverEl) return;

  if (summaryEl) {
    summaryEl.textContent = summaryText;
  }
  const effectiveFilterActive = Boolean(isActive || isFilterOrSearchActiveLocal());
  btnEl.classList.toggle('is-filter-active', effectiveFilterActive);
  if (effectiveFilterActive) {
    const detail = formatActiveFilterAndSearchTooltipLocal(summaryText);
    btnEl.title = `Filtres & Recherche actifs : ${detail}`;
    btnEl.setAttribute('aria-label', `Filtres & Recherche actifs : ${detail}`);
  } else {
    btnEl.title = 'Filtres & Recherche';
    btnEl.setAttribute('aria-label', 'Filtres & Recherche');
  }

  const expandedSet = AppState.multiCriteriaExpandedGroups?.[inst.key] || new Set<string>();
  const onlyDupChecked = Boolean(normalizedState.onlyDuplicates);
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const dupCount = win?.AgendaLogic?.filterDuplicateElements
    ? win.AgendaLogic.filterDuplicateElements(
        AppState.elements || [],
        AppState.elements || [],
        AppState.refTables
      ).length
    : filterDuplicateElements(AppState.elements || [], AppState.elements || [], AppState.refTables)
        .length;
  const anyFilterOrSearchActive = isFilterOrSearchActiveLocal();

  const groupsHtml = groups
    .map((group: any) => {
      const selectedIds: string[] = (normalizedState as any)[group.key] || [];
      const selectedSet = new Set(selectedIds);
      const totalOpts = group.options.length;
      const selCount = selectedIds.length;
      const allChecked = totalOpts > 0 && selCount === totalOpts;
      const isExpanded = expandedSet.has(group.key);
      const hasSelection = selCount > 0;

      const optionsHtml = group.options
        .map((opt: any) => {
          const checked = selectedSet.has(opt.id);
          const dotHtml = opt.color
            ? `<span class="mf-color-dot" style="background: ${escapeHtml(opt.color)};" aria-hidden="true"></span>`
            : '';
          return `
              <label class="multifilter-option">
                <input type="checkbox" data-mf-opt="${escapeHtml(opt.id)}" data-mf-group="${escapeHtml(group.key)}" ${checked ? 'checked' : ''} />
                ${dotHtml}
                <span>${escapeHtml(opt.label)}</span>
              </label>
            `;
        })
        .join('');

      const allLabelText =
        group.allLabel || group.allOptionLabel || (group.key === 'statuts' ? 'Tous' : 'Toutes');
      return `
            <div class="multifilter-group ${isExpanded ? 'is-expanded' : ''} ${hasSelection ? 'is-has-selection' : ''}" data-mf-group-wrap="${escapeHtml(group.key)}">
              <button type="button" class="multifilter-group-header" data-mf-toggle-group="${escapeHtml(group.key)}" aria-expanded="${isExpanded ? 'true' : 'false'}">
                <span class="multifilter-group-title-wrap">
                  <span>${escapeHtml(group.title)}</span>
                  ${hasSelection ? `<span class="multifilter-group-count-badge">${selCount}</span>` : ''}
                </span>
                <span class="multifilter-group-chevron" aria-hidden="true">▸</span>
              </button>
              <div class="multifilter-group-body">
                <label class="multifilter-option multifilter-option-all">
                  <input type="checkbox" data-mf-all="${escapeHtml(group.key)}" ${allChecked ? 'checked' : ''} />
                  <span>${escapeHtml(allLabelText)}</span>
                </label>
                ${optionsHtml}
              </div>
            </div>
          `;
    })
    .join('');

  popoverEl.innerHTML = `
          <div class="multifilter-top-bar">
            <label class="multifilter-duplicates-label ${onlyDupChecked ? 'is-checked' : ''}" title="Isoler les éléments actifs (non terminés et hors occurrences récurrentes) partageant un titre identique">
              <input type="checkbox" data-mf-only-duplicates="1" ${onlyDupChecked ? 'checked' : ''} />
              <span>Doublons (${dupCount})</span>
            </label>
            <button type="button" class="btn-mf-reset-all ${anyFilterOrSearchActive ? 'is-active' : ''}" data-mf-reset-all="1" title="Réinitialiser tous les filtres multicritères et recherches">
              ${clayIconSvg('41B', { size: 16 })} Réinitialiser
            </button>
          </div>
          <div class="multifilter-groups-scroll">
            ${groupsHtml}
          </div>
        `;

  groups.forEach((group: any) => {
    const selCount = ((normalizedState as any)[group.key] || []).length;
    const totalOpts = group.options.length;
    const allInput = popoverEl.querySelector<HTMLInputElement>(`input[data-mf-all="${group.key}"]`);
    if (allInput) {
      allInput.indeterminate = selCount > 0 && selCount < totalOpts;
    }
  });
}

export function refreshMultiCriteriaFilterUI(): void {
  const groups = buildMultiCriteriaGroupsLocal();
  const normalized = normalizeMultiCriteriaStateLocal(groups);
  const summaryText = formatMultiCriteriaSummaryLocal(groups);
  const isActive = isFilterOrSearchActiveLocal();
  MULTIFILTER_INSTANCES.forEach((inst) => {
    renderMultiCriteriaDropdownInstance(inst, groups, normalized, summaryText, isActive);
  });
  syncQuickResetFilterButtonsUI();
}

export function closeAllMultiCriteriaDropdowns(exceptKey: string | null = null): void {
  if (typeof document === 'undefined') return;
  MULTIFILTER_INSTANCES.forEach((inst) => {
    if (exceptKey && inst.key === exceptKey) return;
    const rootEl = document.getElementById(inst.rootId);
    const btnEl = document.getElementById(inst.btnId);
    if (rootEl && rootEl.classList.contains('is-open')) {
      rootEl.classList.remove('is-open');
      if (btnEl) btnEl.setAttribute('aria-expanded', 'false');
    }
  });
  if (!exceptKey) {
    closeHeaderFrameHeightDropdown();
    closeHeaderFontSizeDropdown();
  }
}

let suppressNextSearchBlurValidation = false;

export function markSuppressNextSearchBlurValidation(): void {
  suppressNextSearchBlurValidation = true;
  setTimeout(() => {
    suppressNextSearchBlurValidation = false;
  }, 120);
}

export function shouldSkipDeferredRegexBlur(ev: FocusEvent): boolean {
  if (suppressNextSearchBlurValidation) return true;
  const rel = ev.relatedTarget instanceof Element ? ev.relatedTarget : null;
  if (!rel) return false;
  return Boolean(
    rel.closest(
      '.btn-search-fast-reset, .btn-search-regex-toggle, .btn-search-submit, #btn-clear-regex, #btn-reset-filters-top, #btn-reset-filters, [data-mf-reset-all]'
    )
  );
}

export function initMultiCriteriaDropdowns(): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const cb = getUiCoreCallbacks();
  refreshMultiCriteriaFilterUI();

  MULTIFILTER_INSTANCES.forEach((inst) => {
    const rootEl = document.getElementById(inst.rootId);
    const btnEl = document.getElementById(inst.btnId);
    const summaryEl = inst.summaryId ? document.getElementById(inst.summaryId) : null;
    const popoverEl = document.getElementById(inst.popoverId);
    if (!rootEl || !btnEl || !popoverEl) return;

    if (summaryEl) {
      summaryEl.addEventListener(
        'wheel',
        (ev) => {
          if (
            summaryEl.scrollWidth > summaryEl.clientWidth &&
            Math.abs(ev.deltaY) > Math.abs(ev.deltaX)
          ) {
            ev.preventDefault();
            summaryEl.scrollLeft += ev.deltaY;
          }
        },
        { passive: false }
      );
    }

    btnEl.addEventListener('click', (e) => {
      if (isLongPressSuppressingClick(btnEl)) {
        e.preventDefault();
        return;
      }
      e.stopPropagation();
      closeAllMultiCriteriaDropdowns();
      closeHeaderRowsVisibilityDropdown();
      closeHeaderFrameHeightDropdown();
      closeHeaderFontSizeDropdown();
      getUiCoreCallbacks().openFilterModal?.();
    });

    popoverEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const tgt = e.target instanceof Element ? e.target : null;
      if (!tgt) return;
      const resetAllBtn = tgt.closest('[data-mf-reset-all]');
      if (resetAllBtn) {
        e.preventDefault();
        resetAllFiltersAndSearchesUI({ closeModals: false });
        return;
      }
      const groupBtn = tgt.closest('[data-mf-toggle-group]');
      if (groupBtn) {
        e.preventDefault();
        const gKey = groupBtn.getAttribute('data-mf-toggle-group');
        if (!gKey) return;
        if (!AppState.multiCriteriaExpandedGroups[inst.key]) {
          AppState.multiCriteriaExpandedGroups[inst.key] = new Set();
        }
        const expSet = AppState.multiCriteriaExpandedGroups[inst.key];
        const groupWrap = groupBtn.closest('.multifilter-group');
        if (expSet.has(gKey)) {
          expSet.delete(gKey);
          if (groupWrap) groupWrap.classList.remove('is-expanded');
          groupBtn.setAttribute('aria-expanded', 'false');
        } else {
          expSet.add(gKey);
          if (groupWrap) groupWrap.classList.add('is-expanded');
          groupBtn.setAttribute('aria-expanded', 'true');
        }
      }
    });

    popoverEl.addEventListener('change', (e) => {
      e.stopPropagation();
      const target = e.target;
      if (!(target instanceof HTMLInputElement)) return;
      const groups = buildMultiCriteriaGroupsLocal();

      if (target.getAttribute('data-mf-only-duplicates') === '1') {
        AppState.multiCriteriaFilter = {
          ...normalizeMultiCriteriaStateLocal(groups),
          onlyDuplicates: Boolean(target.checked),
        };
        refreshMultiCriteriaFilterUI();
        cb.updateFilterModalCounts?.();
        cb.updateFilterLiveSummaryUI?.();
        cb.renderActiveView?.();
        return;
      }

      const allGroupKey = target.getAttribute('data-mf-all');
      if (allGroupKey) {
        if (win?.AgendaLogic?.toggleMultiCriteriaGroupAll) {
          AppState.multiCriteriaFilter = win.AgendaLogic.toggleMultiCriteriaGroupAll(
            AppState.multiCriteriaFilter,
            allGroupKey,
            groups
          );
        } else {
          AppState.multiCriteriaFilter = toggleMultiCriteriaGroupAll(
            AppState.multiCriteriaFilter,
            allGroupKey as any,
            groups
          );
        }
        refreshMultiCriteriaFilterUI();
        cb.updateFilterModalCounts?.();
        cb.updateFilterLiveSummaryUI?.();
        cb.renderActiveView?.();
        return;
      }

      const optId = target.getAttribute('data-mf-opt');
      const optGroupKey = target.getAttribute('data-mf-group');
      if (optId && optGroupKey) {
        if (win?.AgendaLogic?.toggleMultiCriteriaOption) {
          AppState.multiCriteriaFilter = win.AgendaLogic.toggleMultiCriteriaOption(
            AppState.multiCriteriaFilter,
            optGroupKey,
            optId,
            groups
          );
        } else {
          AppState.multiCriteriaFilter = toggleMultiCriteriaOption(
            AppState.multiCriteriaFilter,
            optGroupKey as any,
            optId,
            groups
          );
        }
        refreshMultiCriteriaFilterUI();
        cb.updateFilterModalCounts?.();
        cb.updateFilterLiveSummaryUI?.();
        cb.renderActiveView?.();
      }
    });
  });

  document.addEventListener('click', (e) => {
    const tgt = e.target instanceof Element ? e.target : null;
    if (tgt && tgt.closest('.multifilter-dropdown, #modal-filter')) return;
    closeAllMultiCriteriaDropdowns();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllMultiCriteriaDropdowns();
    }
  });
}

/* ==========================================================================
   ICÔNES RAPIDES D'EN-TÊTE : REGEX, TRI PERSONNALISÉ & VERROUILLAGE D'IMBRICATION
   ========================================================================== */
export function syncHeaderRegexButtonUI(): void {
  syncHeaderFilterIconStateUI();
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('btn-header-regex');
  if (!btn) return;
  const hasRegex = AppState.regexFilter instanceof RegExp;
  btn.classList.toggle('is-regex-active', hasRegex);
  btn.setAttribute('aria-pressed', hasRegex ? 'true' : 'false');
  if (hasRegex && AppState.regexFilter) {
    const src = AppState.regexFilter.source;
    btn.title = `Regex active : /${src}/i`;
    btn.setAttribute('aria-label', `Regex active /${src}/`);
  } else {
    btn.title = 'Recherche Regex';
    btn.setAttribute('aria-label', 'Recherche Regex');
  }
}

export function isCustomSortDefaultLocal(config: SortRule[] | null | undefined): boolean {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.isDefaultSortConfig) {
    return win.AgendaLogic.isDefaultSortConfig(config);
  }
  try {
    return isDefaultSortConfig(config || []);
  } catch {
    if (!Array.isArray(config) || config.length === 0) return true;
    if (config.length < DEFAULT_SORT_CONFIG.length) return false;
    for (let i = 0; i < DEFAULT_SORT_CONFIG.length; i++) {
      if (
        config[i]?.field !== DEFAULT_SORT_CONFIG[i].field ||
        config[i]?.direction !== DEFAULT_SORT_CONFIG[i].direction
      ) {
        return false;
      }
    }
    const tailDefaults: Record<string, string> = {
      duree_prevue: 'asc',
      prochaine_occurrence: 'asc',
      periodicite_unite_frequence: 'asc',
    };
    const seenTail = new Set<string>();
    for (let i = DEFAULT_SORT_CONFIG.length; i < config.length; i++) {
      const f = config[i]?.field;
      if (!f || seenTail.has(f) || tailDefaults[f] !== config[i]?.direction) return false;
      seenTail.add(f);
    }
    return true;
  }
}

export function syncHeaderCustomSortButtonUI(): void {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('btn-header-custom-sort');
  if (!btn) return;
  const isCustom = !isCustomSortDefaultLocal(AppState.customSortConfig);
  btn.classList.toggle('is-custom-sort-active', isCustom);
  btn.setAttribute('aria-pressed', isCustom ? 'true' : 'false');
  btn.title = isCustom ? 'Tri personnalisé actif' : 'Ordre de tri';
  btn.setAttribute('aria-label', btn.title);
}

export function syncDndNestingButtonsUI(): void {
  if (typeof document === 'undefined') return;
  const cb = getUiCoreCallbacks();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const allowed = Boolean(AppState.allowDndNesting);
  document.body?.classList.toggle('is-dnd-nesting-locked', !allowed);
  if (!allowed) {
    document.body?.classList.remove('is-dnd-dragging-subelement');
  }

  const hdrBtn = document.getElementById('btn-header-dnd-nesting');
  if (hdrBtn) {
    hdrBtn.classList.toggle('is-nesting-active', allowed);
    hdrBtn.classList.toggle('is-nesting-locked', !allowed);
    hdrBtn.setAttribute('aria-pressed', allowed ? 'true' : 'false');
    hdrBtn.title = allowed ? DND_NESTING_HEADER_ACTIVE_TITLE : DND_NESTING_HEADER_LOCKED_TITLE;
    hdrBtn.setAttribute('aria-label', hdrBtn.title);
    hdrBtn.innerHTML = clayIconSvg(allowed ? '11B_unlocked' : '11B', { size: 20 });
  }

  const menuBtn = document.getElementById('menu-btn-dnd-nesting');
  if (menuBtn) {
    menuBtn.classList.toggle('is-nesting-active', allowed);
    menuBtn.classList.toggle('is-nesting-locked', !allowed);
    menuBtn.setAttribute('aria-pressed', allowed ? 'true' : 'false');
    menuBtn.title = allowed ? DND_NESTING_MENU_ACTIVE_TITLE : DND_NESTING_MENU_LOCKED_TITLE;
    menuBtn.setAttribute('aria-label', menuBtn.title);
    menuBtn.innerHTML = `${clayIconSvg(allowed ? '11B_unlocked' : '11B', { size: 18 })} ${allowed ? DND_NESTING_MENU_ACTIVE_LABEL : DND_NESTING_MENU_LOCKED_LABEL}`;
    cb.enhanceSingleButtonIconDOM?.(menuBtn);
  }

  if (typeof document.querySelectorAll === 'function') {
    const handleTitle = allowed
      ? 'Glisser pour déplacer ou imbriquer en sous-élément'
      : 'Glisser pour réordonner cet élément (imbrication désactivée)';
    document
      .querySelectorAll<HTMLElement>('.drag-handle[data-drag-handle="1"]')
      .forEach((handleEl) => {
        const owner = handleEl.closest?.('[data-is-virtual]');
        if (owner?.getAttribute('data-is-virtual') === '1') return;
        handleEl.title = handleTitle;
      });
  }

  if (typeof win?.__refreshMainMenuFavoritesUI === 'function') {
    win.__refreshMainMenuFavoritesUI();
  }
}

export function toggleDndNestingModeUI(): void {
  AppState.allowDndNesting = !AppState.allowDndNesting;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_DND_NESTING, 'locked');
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY_DND_NESTING);
    }
  } catch {
    // Ignore storage unavailability
  }
  if (!AppState.allowDndNesting && typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
    document
      .querySelectorAll('.drag-over-inside, .drag-over-root, .drag-over-root-edge')
      .forEach((el) => el.classList.remove('drag-over-inside', 'drag-over-root', 'drag-over-root-edge'));
  }
  syncDndNestingButtonsUI();
  showToast(
    AppState.allowDndNesting
      ? "Imbrication par glisser-déposer activée pour cette session (création d'éléments / sous-éléments)."
      : "Imbrication désactivée : glisser-déposer restreint au réordonnancement sans création de sous-élément.",
    'info'
  );
}

/* ==========================================================================
   PLIAGE / DÉPLIAGE DES LIGNES 2 À 5 DE L'EN-TÊTE
   ========================================================================== */
export function normalizeHeaderRowsVisibilityLocal(saved: unknown): HeaderRowsVisibilityMap {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.normalizeHeaderRowsVisibility) {
    return win.AgendaLogic.normalizeHeaderRowsVisibility(saved);
  }
  try {
    return normalizeHeaderRowsVisibility(
      saved as Partial<Record<string, unknown>> | null | undefined
    );
  } catch {
    const out: HeaderRowsVisibilityMap = { row2: false, row3: true, row4: true, row5: false };
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
    const rec = saved as Record<string, unknown>;
    (['row2', 'row3', 'row4', 'row5'] as const).forEach((k) => {
      if (typeof rec[k] === 'boolean') out[k] = rec[k] as boolean;
      else if (rec[k] === '0' || rec[k] === 'false') out[k] = false;
      else if (rec[k] === '1' || rec[k] === 'true') out[k] = true;
    });
    return out;
  }
}

let currentHeaderRowsVisibility: HeaderRowsVisibilityMap = normalizeHeaderRowsVisibilityLocal(null);

export function setCurrentHeaderRowsVisibility(vis: HeaderRowsVisibilityMap): void {
  currentHeaderRowsVisibility = normalizeHeaderRowsVisibilityLocal(vis);
}

export function loadSavedHeaderRowsVisibility(): HeaderRowsVisibilityMap {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HEADER_ROWS_VISIBILITY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return normalizeHeaderRowsVisibilityLocal(parsed);
      }
    }
    for (const legacyKey of LEGACY_STORAGE_KEYS_HEADER_ROWS_VISIBILITY) {
      const legacyRawVis = localStorage.getItem(legacyKey);
      if (legacyRawVis) {
        const legacyRawLayout =
          localStorage.getItem(LEGACY_STORAGE_KEYS_HEADER_LAYOUT[0]) ||
          localStorage.getItem(LEGACY_STORAGE_KEYS_HEADER_LAYOUT[1]);
        const upgraded = win?.AgendaLogic?.upgradeHeaderRowsVisibilityForLayout
          ? win.AgendaLogic.upgradeHeaderRowsVisibilityForLayout(legacyRawVis, legacyRawLayout)
          : upgradeHeaderRowsVisibilityForLayout(legacyRawVis, legacyRawLayout);
        LEGACY_STORAGE_KEYS_HEADER_ROWS_VISIBILITY.forEach((k) => localStorage.removeItem(k));
        return upgraded;
      }
    }
  } catch {
    // Ignore
  }
  if (AppState?.parametres?.header_rows_visibility) {
    if (win?.AgendaLogic?.upgradeHeaderRowsVisibilityForLayout) {
      return win.AgendaLogic.upgradeHeaderRowsVisibilityForLayout(
        AppState.parametres.header_rows_visibility,
        AppState.parametres.header_layout
      );
    }
    const parsedParam = parseHeaderRowsVisibilityParam(AppState.parametres.header_rows_visibility);
    if (parsedParam) {
      return normalizeHeaderRowsVisibilityLocal(parsedParam);
    }
  }
  return normalizeHeaderRowsVisibilityLocal(null);
}

export function persistHeaderRowsVisibility(visibility: unknown): void {
  const normalized = normalizeHeaderRowsVisibilityLocal(visibility);
  currentHeaderRowsVisibility = normalized;
  try {
    localStorage.setItem(STORAGE_KEY_HEADER_ROWS_VISIBILITY, JSON.stringify(normalized));
  } catch {
    // Ignore
  }
  if (AppState && AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.header_rows_visibility = normalized;
    void saveStateToStorage({ markDirty: false });
  }
}

export function renderHeaderRowsVisibilityPopover(): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const btnEl = document.getElementById('btn-header-row-visibility');
  const popoverEl = document.getElementById('header-row-visibility-popover');
  const norm = normalizeHeaderRowsVisibilityLocal(currentHeaderRowsVisibility);
  const visibleCount = COLLAPSIBLE_HEADER_ROWS_META.filter((r) => norm[r.id] !== false).length;
  const totalCollapsible = COLLAPSIBLE_HEADER_ROWS_META.length;
  const hasCollapsed = visibleCount < totalCollapsible;

  if (btnEl) {
    btnEl.classList.toggle('has-collapsed-rows', hasCollapsed);
    btnEl.title = `Lignes de l'en-tête (${visibleCount}/${totalCollapsible})`;
    btnEl.setAttribute('aria-label', btnEl.title);
  }
  if (!popoverEl) return;

  const row1Label = win?.AgendaLogic?.formatHeaderRowChoiceLabel
    ? win.AgendaLogic.formatHeaderRowChoiceLabel(1)
    : formatHeaderRowChoiceLabel(1);

  const optionsHtml = COLLAPSIBLE_HEADER_ROWS_META.map((rowMeta) => {
    const isChecked = norm[rowMeta.id] !== false;
    return `
            <label class="header-rows-vis-option">
              <input type="checkbox" data-hdr-row-vis="${escapeHtml(rowMeta.id)}" ${isChecked ? 'checked' : ''} />
              <span>${escapeHtml(rowMeta.label)}</span>
            </label>
          `;
  }).join('');

  popoverEl.innerHTML = `
          <div class="header-rows-vis-topbar">
            <span class="header-rows-vis-title">Lignes du menu</span>
            <div class="header-rows-vis-actions">
              <button type="button" class="btn-hdr-rows-quick" data-hdr-rows-all="show" title="Déplier toutes les lignes du menu">Tout afficher</button>
              <button type="button" class="btn-hdr-rows-quick" data-hdr-rows-all="hide" title="Replier les lignes 2 à 5">Tout replier</button>
              <button type="button" class="popover-close-btn" data-close-hdr-rows-popover="1" title="Fermer" aria-label="Fermer">${clayIconSvg('44B', { size: 18 })}</button>
            </div>
          </div>
          <div class="header-rows-vis-list">
            <label class="header-rows-vis-option is-locked-row" title="La 1ère ligne reste toujours visible">
              <input type="checkbox" checked disabled aria-label="Ligne 1 toujours visible" />
              <span>${escapeHtml(row1Label)}</span>
            </label>
            ${optionsHtml}
          </div>
        `;
}

export function applyHeaderRowsVisibilityToDOM(visibility: unknown): void {
  const norm = normalizeHeaderRowsVisibilityLocal(visibility);
  currentHeaderRowsVisibility = norm;
  if (typeof document === 'undefined') return;
  const row1El = document.getElementById('header-row-1');
  if (row1El) {
    row1El.classList.remove('is-header-row-collapsed');
  }
  COLLAPSIBLE_HEADER_ROWS_META.forEach((rowMeta) => {
    const rowEl = document.getElementById(rowMeta.domId);
    if (rowEl) {
      rowEl.classList.toggle('is-header-row-collapsed', norm[rowMeta.id] === false);
    }
  });
  renderHeaderRowsVisibilityPopover();
  syncStickyHeaderOffsets();
  if (AppState?.activeView === 'cal_monthly') {
    updateMonthlyViewportFit();
  }
}

export function closeHeaderRowsVisibilityDropdown(): void {
  if (typeof document === 'undefined') return;
  const rootEl = document.getElementById('header-row-visibility-wrap');
  const btnEl = document.getElementById('btn-header-row-visibility');
  if (rootEl && rootEl.classList.contains('is-open')) {
    rootEl.classList.remove('is-open');
    if (btnEl) btnEl.setAttribute('aria-expanded', 'false');
  }
}

export function initHeaderRowsVisibilityDropdown(): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  currentHeaderRowsVisibility = loadSavedHeaderRowsVisibility();
  if (AppState && AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.header_rows_visibility = currentHeaderRowsVisibility;
  }
  try {
    localStorage.setItem(
      STORAGE_KEY_HEADER_ROWS_VISIBILITY,
      JSON.stringify(currentHeaderRowsVisibility)
    );
  } catch {
    // Ignore
  }
  applyHeaderRowsVisibilityToDOM(currentHeaderRowsVisibility);

  const rootEl = document.getElementById('header-row-visibility-wrap');
  const btnEl = document.getElementById('btn-header-row-visibility');
  const popoverEl = document.getElementById('header-row-visibility-popover');
  if (!rootEl || !btnEl || !popoverEl) return;

  btnEl.addEventListener('click', (e) => {
    if (isLongPressSuppressingClick(btnEl)) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    const willOpen = !rootEl.classList.contains('is-open');
    closeAllMultiCriteriaDropdowns();
    closeHeaderFrameHeightDropdown();
    closeHeaderFontSizeDropdown();
    rootEl.classList.toggle('is-open', willOpen);
    btnEl.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (willOpen) {
      renderHeaderRowsVisibilityPopover();
      clampMultiFilterPopoverPosition(rootEl, popoverEl);
    }
  });

  popoverEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const tgt = e.target instanceof Element ? e.target : null;
    if (tgt?.closest('[data-close-hdr-rows-popover]')) {
      e.preventDefault();
      closeHeaderRowsVisibilityDropdown();
      btnEl.focus();
      return;
    }
    const quickBtn = tgt?.closest('[data-hdr-rows-all]');
    if (quickBtn) {
      e.preventDefault();
      const showAll = quickBtn.getAttribute('data-hdr-rows-all') === 'show';
      const nextVis = win?.AgendaLogic?.setAllHeaderRowsVisibility
        ? win.AgendaLogic.setAllHeaderRowsVisibility(showAll)
        : setAllHeaderRowsVisibility(showAll);
      persistHeaderRowsVisibility(nextVis);
      applyHeaderRowsVisibilityToDOM(nextVis);
    }
  });

  popoverEl.addEventListener('change', (e) => {
    e.stopPropagation();
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    const rowId = target.getAttribute('data-hdr-row-vis') as CollapsibleHeaderRowId | null;
    if (!rowId) return;
    const nextVis = win?.AgendaLogic?.toggleHeaderRowVisibility
      ? win.AgendaLogic.toggleHeaderRowVisibility(
          currentHeaderRowsVisibility,
          rowId,
          Boolean(target.checked)
        )
      : toggleHeaderRowVisibility(currentHeaderRowsVisibility, rowId, Boolean(target.checked));
    persistHeaderRowsVisibility(nextVis);
    applyHeaderRowsVisibilityToDOM(nextVis);
  });

  document.addEventListener('click', (e) => {
    const tgt = e.target instanceof Element ? e.target : null;
    if (tgt && tgt.closest('#header-row-visibility-wrap')) return;
    closeHeaderRowsVisibilityDropdown();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeHeaderRowsVisibilityDropdown();
    }
  });
}

/* ==========================================================================
   POPOVERS RAPIDES : HAUTEUR DES CADRES & TAILLE / POLICE DES VUES
   ========================================================================== */
export function renderHeaderFrameHeightPopover(): void {
  if (typeof document === 'undefined') return;
  const popoverEl = document.getElementById('header-frame-height-popover');
  if (!popoverEl) return;
  const curMetrics = getElementFrameHeightMetricsLocal(AppState?.parametres?.element_frame_height);
  const curLevel = curMetrics.level;
  const levelsHtml = [1, 2, 3, 4, 5, 6]
    .map((lvl) => {
      const m = getElementFrameHeightMetricsLocal(lvl);
      return `<button type="button" class="btn-frame-height-lvl ${lvl === curLevel ? 'is-active' : ''}" data-frame-height-set="${lvl}" title="${escapeHtml(m.label)}" aria-label="Niveau ${lvl} : ${escapeHtml(m.shortLabel)}" aria-pressed="${lvl === curLevel ? 'true' : 'false'}">${lvl}</button>`;
    })
    .join('');
  popoverEl.innerHTML = `
          <div class="header-rows-vis-topbar">
            <span class="header-rows-vis-title">Hauteur des cadres</span>
            <div class="header-rows-vis-actions">
              <button type="button" class="btn-hdr-rows-quick" data-frame-height-reset="1" ${curLevel === 3 ? 'disabled' : ''} title="Rétablir la hauteur standard par défaut (niveau 3)">${clayIconSvg('41B', { size: 14 })} Par défaut</button>
              <button type="button" class="popover-close-btn" data-close-frame-height-popover="1" title="Fermer" aria-label="Fermer">${clayIconSvg('44B', { size: 18 })}</button>
            </div>
          </div>
          <div class="frame-height-stepper-row">
            <button type="button" class="btn-frame-height-step" id="btn-frame-height-dec" data-frame-height-step="-1" ${curLevel <= 1 ? 'disabled' : ''} title="Réduire la hauteur des cadres d'éléments" aria-label="Réduire la hauteur des cadres">−</button>
            <div class="frame-height-current-badge" id="frame-height-current-badge" aria-live="polite">${curLevel}/6 — ${escapeHtml(curMetrics.shortLabel)}</div>
            <button type="button" class="btn-frame-height-step" id="btn-frame-height-inc" data-frame-height-step="1" ${curLevel >= 6 ? 'disabled' : ''} title="Agrandir la hauteur des cadres d'éléments" aria-label="Agrandir la hauteur des cadres">＋</button>
          </div>
          <div class="frame-height-levels-grid" role="group" aria-label="Niveaux prédéfinis de hauteur des cadres">
            ${levelsHtml}
          </div>
        `;
}

export function closeHeaderFrameHeightDropdown(): void {
  if (typeof document === 'undefined') return;
  const rootEl = document.getElementById('header-frame-height-wrap');
  const btnEl = document.getElementById('btn-header-frame-height');
  if (rootEl && rootEl.classList.contains('is-open')) {
    rootEl.classList.remove('is-open');
    if (btnEl) btnEl.setAttribute('aria-expanded', 'false');
  }
}

export function initHeaderFrameHeightDropdown(): void {
  if (typeof document === 'undefined') return;
  const rootEl = document.getElementById('header-frame-height-wrap');
  const btnEl = document.getElementById('btn-header-frame-height');
  const popoverEl = document.getElementById('header-frame-height-popover');
  applyElementFrameHeightToDOM(AppState?.parametres?.element_frame_height);
  if (!rootEl || !btnEl || !popoverEl) return;

  btnEl.addEventListener('click', (e) => {
    if (isLongPressSuppressingClick(btnEl)) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    const willOpen = !rootEl.classList.contains('is-open');
    closeAllMultiCriteriaDropdowns();
    closeHeaderRowsVisibilityDropdown();
    closeHeaderFontSizeDropdown();
    rootEl.classList.toggle('is-open', willOpen);
    btnEl.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (willOpen) {
      renderHeaderFrameHeightPopover();
      clampMultiFilterPopoverPosition(rootEl, popoverEl);
    }
  });

  popoverEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const tgt = e.target instanceof Element ? e.target : null;
    if (!tgt) return;
    if (tgt.closest('[data-close-frame-height-popover]')) {
      e.preventDefault();
      closeHeaderFrameHeightDropdown();
      btnEl.focus();
      return;
    }
    const stepBtn = tgt.closest('[data-frame-height-step]') as HTMLButtonElement | null;
    if (stepBtn && !stepBtn.disabled) {
      e.preventDefault();
      const delta = Number(stepBtn.getAttribute('data-frame-height-step') || 0);
      const nextLvl = stepElementFrameHeightLocal(AppState?.parametres?.element_frame_height, delta);
      persistElementFrameHeight(nextLvl, { showFeedback: false });
      return;
    }
    const lvlBtn = tgt.closest('[data-frame-height-set]');
    if (lvlBtn) {
      e.preventDefault();
      const nextLvl = normalizeElementFrameHeightLocal(
        lvlBtn.getAttribute('data-frame-height-set'),
        3
      );
      persistElementFrameHeight(nextLvl, { showFeedback: false });
      return;
    }
    const resetBtn = tgt.closest('[data-frame-height-reset]') as HTMLButtonElement | null;
    if (resetBtn && !resetBtn.disabled) {
      e.preventDefault();
      persistElementFrameHeight(3, { showFeedback: true });
    }
  });

  document.addEventListener('click', (e) => {
    const tgt = e.target instanceof Element ? e.target : null;
    if (tgt && tgt.closest('#header-frame-height-wrap')) return;
    closeHeaderFrameHeightDropdown();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeHeaderFrameHeightDropdown();
    }
  });
}

export function renderHeaderFontSizePopover(): void {
  if (typeof document === 'undefined') return;
  const popoverEl = document.getElementById('header-font-size-popover');
  if (!popoverEl) return;
  const curSize = normalizeViewFontSizeLocal(AppState?.parametres?.view_font_size, 13);
  const curFamily = normalizeViewFontFamilyLocal(AppState?.parametres?.view_font_family, 'system');
  const curFamilyLabel = getViewFontFamilyLabelLocal(curFamily);
  const curFamilyCss = getViewFontFamilyCssLocal(curFamily);
  const wasPickerOpen = Boolean(popoverEl.querySelector('#header-sys-font-picker.is-open'));
  const prevSearch =
    popoverEl.querySelector<HTMLInputElement>('#header-sys-font-picker-search')?.value || '';
  const sizes = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  const sizesHtml = sizes
    .map((sz) => {
      const isDef = sz === 13;
      return `<button type="button" class="btn-font-size-lvl ${sz === curSize ? 'is-active' : ''}" data-font-size-set="${sz}" title="${sz} px${isDef ? ' (défaut)' : ''}" aria-label="Taille ${sz} px" aria-pressed="${sz === curSize ? 'true' : 'false'}">${sz}</button>`;
    })
    .join('');
  const canReset = curSize !== 13 || curFamily !== 'system';
  popoverEl.innerHTML = `
          <div class="header-rows-vis-topbar">
            <span class="header-rows-vis-title">Typographie des vues</span>
            <div class="header-rows-vis-actions">
              <button type="button" class="btn-hdr-rows-quick" data-font-size-reset="1" ${!canReset ? 'disabled' : ''} title="Rétablir police et taille par défaut">${clayIconSvg('41B', { size: 14 })} Par défaut</button>
              <button type="button" class="popover-close-btn" data-close-font-size-popover="1" title="Fermer" aria-label="Fermer">${clayIconSvg('44B', { size: 18 })}</button>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:3px;">
            <span style="font-size:10.5px; font-weight:700; color:var(--color-text-muted);">Police système :</span>
            <div class="sys-font-picker ${wasPickerOpen ? 'is-open' : ''}" id="header-sys-font-picker" data-font-picker-context="header">
              <button type="button" class="sys-font-picker-trigger" id="header-sys-font-picker-trigger" aria-haspopup="listbox" aria-expanded="${wasPickerOpen ? 'true' : 'false'}" title="Choisir une police système installée" style="font-family: ${escapeHtml(curFamilyCss)};">
                <span class="sys-font-picker-current" id="header-sys-font-picker-current" style="font-family: ${escapeHtml(curFamilyCss)};">${escapeHtml(curFamilyLabel)}</span>
                <span class="sys-font-picker-chevron" aria-hidden="true">▾</span>
              </button>
              <div class="sys-font-picker-panel" id="header-sys-font-picker-panel">
                <div class="sys-font-picker-panel-top">
                  <div class="sys-font-search-wrap">
                    <input type="text" class="sys-font-picker-search" id="header-sys-font-picker-search" value="${escapeHtml(prevSearch)}" placeholder="Filtrer une police (ET, OU, NON)…" aria-label="Filtrer les polices" autocomplete="off" spellcheck="false" />
                    <button type="button" class="btn-search-fast-reset btn-sys-font-search-reset" title="Réinitialiser la recherche" aria-label="Réinitialiser la recherche" ${prevSearch.trim() ? '' : 'hidden'}>&times;</button>
                  </div>
                  <button type="button" class="popover-close-btn" data-close-sys-font-picker="1" title="Fermer" aria-label="Fermer">${clayIconSvg('44B', { size: 18 })}</button>
                </div>
                <div class="sys-font-picker-list" id="header-sys-font-picker-list" role="listbox" aria-label="Polices système installées"></div>
                <div class="sys-font-picker-meta" id="header-sys-font-picker-meta"></div>
              </div>
            </div>
          </div>
          <div class="frame-height-stepper-row">
            <button type="button" class="btn-frame-height-step" id="btn-font-size-dec" data-font-size-step="-1" ${curSize <= 10 ? 'disabled' : ''} title="Réduire (−1 px)" aria-label="Réduire la police">A−</button>
            <div class="frame-height-current-badge" id="font-size-current-badge" aria-live="polite">${curSize} px${curSize === 13 ? ' (défaut)' : ''}</div>
            <button type="button" class="btn-frame-height-step" id="btn-font-size-inc" data-font-size-step="1" ${curSize >= 20 ? 'disabled' : ''} title="Agrandir (+1 px)" aria-label="Agrandir la police">A+</button>
          </div>
          <div class="font-size-levels-grid" role="group" aria-label="Tailles de police (10 à 20 px)">
            ${sizesHtml}
          </div>
        `;
  const hdrPickerEl = popoverEl.querySelector<HTMLElement>('#header-sys-font-picker');
  if (hdrPickerEl) {
    bindSystemFontPickerElement(hdrPickerEl, (chosenKey) => {
      persistViewFontFamily(chosenKey, { showFeedback: true });
    });
    renderSystemFontPickerOptions(hdrPickerEl, curFamily, prevSearch);
  }
}

export function closeHeaderFontSizeDropdown(): void {
  if (typeof document === 'undefined') return;
  closeAllSystemFontPickers();
  const rootEl = document.getElementById('header-font-size-wrap');
  const btnEl = document.getElementById('btn-header-font-size');
  if (rootEl && rootEl.classList.contains('is-open')) {
    rootEl.classList.remove('is-open');
    if (btnEl) btnEl.setAttribute('aria-expanded', 'false');
  }
}

export function initHeaderFontSizeDropdown(): void {
  if (typeof document === 'undefined') return;
  const rootEl = document.getElementById('header-font-size-wrap');
  const btnEl = document.getElementById('btn-header-font-size');
  const popoverEl = document.getElementById('header-font-size-popover');
  const paramPickerEl = document.getElementById('param-sys-font-picker');
  if (paramPickerEl) {
    bindSystemFontPickerElement(paramPickerEl, (chosenKey) => {
      const hiddenInput = document.getElementById(
        'param-form-view-font-family'
      ) as HTMLInputElement | null;
      if (hiddenInput) {
        hiddenInput.value = chosenKey;
        hiddenInput.dispatchEvent(new Event('change'));
      }
    });
  }
  applyViewTypographyToDOM(
    AppState?.parametres?.view_font_family,
    AppState?.parametres?.view_font_size
  );
  if (!rootEl || !btnEl || !popoverEl) return;

  btnEl.addEventListener('click', (e) => {
    if (isLongPressSuppressingClick(btnEl)) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    const willOpen = !rootEl.classList.contains('is-open');
    closeAllMultiCriteriaDropdowns();
    closeHeaderRowsVisibilityDropdown();
    closeHeaderFrameHeightDropdown();
    rootEl.classList.toggle('is-open', willOpen);
    btnEl.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (willOpen) {
      renderHeaderFontSizePopover();
      clampMultiFilterPopoverPosition(rootEl, popoverEl);
    }
  });

  popoverEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const tgt = e.target instanceof Element ? e.target : null;
    if (!tgt || tgt.closest('#header-sys-font-picker')) return;
    closeAllSystemFontPickers();
    if (tgt.closest('[data-close-font-size-popover]')) {
      e.preventDefault();
      closeHeaderFontSizeDropdown();
      btnEl.focus();
      return;
    }
    const stepBtn = tgt.closest('[data-font-size-step]') as HTMLButtonElement | null;
    if (stepBtn && !stepBtn.disabled) {
      e.preventDefault();
      const delta = Number(stepBtn.getAttribute('data-font-size-step') || 0);
      const nextSize = stepViewFontSizeLocal(AppState?.parametres?.view_font_size, delta);
      persistViewFontSize(nextSize, { showFeedback: false });
      return;
    }
    const presetBtn = tgt.closest('[data-font-size-set]');
    if (presetBtn) {
      e.preventDefault();
      const nextSize = normalizeViewFontSizeLocal(presetBtn.getAttribute('data-font-size-set'), 13);
      persistViewFontSize(nextSize, { showFeedback: false });
      return;
    }
    const resetBtn = tgt.closest('[data-font-size-reset]') as HTMLButtonElement | null;
    if (resetBtn && !resetBtn.disabled) {
      e.preventDefault();
      persistViewFontFamily('system', { showFeedback: false, save: false });
      persistViewFontSize(13, { showFeedback: true });
    }
  });

  document.addEventListener('click', (e) => {
    const tgt = e.target instanceof Element ? e.target : null;
    if (!(tgt && tgt.closest('.sys-font-picker'))) {
      closeAllSystemFontPickers();
    }
    if (tgt && tgt.closest('#header-font-size-wrap')) return;
    closeHeaderFontSizeDropdown();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeHeaderFontSizeDropdown();
    }
  });
}

/* ==========================================================================
   DISPOSITION SUR 5 LIGNES & GLISSER-DÉPOSER INTER-ZONES (SOURIS + TACTILE)
   ========================================================================== */
export function normalizeHeaderLayoutLocal(saved: unknown): HeaderLayoutMap {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.normalizeHeaderLayout) {
    return win.AgendaLogic.normalizeHeaderLayout(saved);
  }
  try {
    return normalizeHeaderLayout(saved as Partial<Record<string, unknown>> | null | undefined);
  } catch {
    return {
      row1: [...DEFAULT_HEADER_LAYOUT_LOCAL.row1],
      row1_right: [...DEFAULT_HEADER_LAYOUT_LOCAL.row1_right],
      row2: [...DEFAULT_HEADER_LAYOUT_LOCAL.row2],
      row2_right: [...DEFAULT_HEADER_LAYOUT_LOCAL.row2_right],
      row3: [...DEFAULT_HEADER_LAYOUT_LOCAL.row3],
      row3_right: [...DEFAULT_HEADER_LAYOUT_LOCAL.row3_right],
      row4_left: [...DEFAULT_HEADER_LAYOUT_LOCAL.row4_left],
      row4_center: [...DEFAULT_HEADER_LAYOUT_LOCAL.row4_center],
      row4_right: [...DEFAULT_HEADER_LAYOUT_LOCAL.row4_right],
      row5_left: [...DEFAULT_HEADER_LAYOUT_LOCAL.row5_left],
      row5_right: [...DEFAULT_HEADER_LAYOUT_LOCAL.row5_right],
    };
  }
}

export function moveHeaderItemInLayoutLocal(
  currentLayout: HeaderLayoutMap,
  draggedId: string,
  targetZone: HeaderZoneId,
  options?: { targetItemId?: string | null; position?: 'before' | 'after' | 'end' }
): HeaderLayoutMap {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.moveHeaderItemInLayout) {
    return win.AgendaLogic.moveHeaderItemInLayout(currentLayout, draggedId, targetZone, options);
  }
  return moveHeaderItemInLayout(currentLayout, draggedId, targetZone, options);
}

let currentHeaderLayout: HeaderLayoutMap = normalizeHeaderLayoutLocal(null);

export function setCurrentHeaderLayout(layout: HeaderLayoutMap): void {
  currentHeaderLayout = normalizeHeaderLayoutLocal(layout);
}

export function loadSavedHeaderLayout(): HeaderLayoutMap {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HEADER_LAYOUT);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const normalizedSaved = normalizeHeaderLayoutLocal(parsed);
        const isLegacyDef = win?.AgendaLogic?.isLegacyDefaultHeaderLayout
          ? win.AgendaLogic.isLegacyDefaultHeaderLayout(parsed)
          : isLegacyDefaultHeaderLayout(parsed);
        if (isLegacyDef) {
          try {
            localStorage.setItem(STORAGE_KEY_HEADER_LAYOUT, JSON.stringify(normalizedSaved));
          } catch {
            // Ignore
          }
        }
        return normalizedSaved;
      }
    }
    for (const legacyKey of LEGACY_STORAGE_KEYS_HEADER_LAYOUT) {
      const legacyRawLayout = localStorage.getItem(legacyKey);
      if (legacyRawLayout) {
        const parsedLegacy = JSON.parse(legacyRawLayout);
        const anyLegacyVisRemaining = LEGACY_STORAGE_KEYS_HEADER_ROWS_VISIBILITY.some((k) =>
          Boolean(localStorage.getItem(k))
        );
        if (!anyLegacyVisRemaining) {
          LEGACY_STORAGE_KEYS_HEADER_LAYOUT.forEach((k) => localStorage.removeItem(k));
        }
        if (parsedLegacy && typeof parsedLegacy === 'object') {
          return normalizeHeaderLayoutLocal(parsedLegacy);
        }
      }
    }
  } catch {
    // Ignore
  }
  if (AppState?.parametres?.header_layout) {
    const parsedParam = parseHeaderLayoutParam(AppState.parametres.header_layout);
    if (parsedParam) {
      return normalizeHeaderLayoutLocal(parsedParam);
    }
  }
  return normalizeHeaderLayoutLocal(null);
}

export function persistHeaderLayout(layout: unknown): void {
  const normalized = normalizeHeaderLayoutLocal(layout);
  currentHeaderLayout = normalized;
  try {
    localStorage.setItem(STORAGE_KEY_HEADER_LAYOUT, JSON.stringify(normalized));
  } catch {
    // Ignore
  }
  if (AppState && AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.header_layout = normalized;
    void saveStateToStorage({ markDirty: false });
  }
}

export function resolveCurrentHeaderAlignMode(): 'wide-left' | 'smartphone-split' {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.resolveHeaderViewportAlignmentMode) {
    return win.AgendaLogic.resolveHeaderViewportAlignmentMode(w);
  }
  return resolveHeaderViewportAlignmentMode(w);
}

export function syncHeaderViewportAlignmentMode(): void {
  if (typeof document === 'undefined') return;
  const headerEl = (document.getElementById('app-main-header') ||
    document.querySelector('header.app-header')) as HTMLElement | null;
  if (!headerEl) return;
  headerEl.dataset.headerAlignMode = resolveCurrentHeaderAlignMode();
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  syncHeaderViewportAlignmentMode();
  window.addEventListener('resize', syncHeaderViewportAlignmentMode, { passive: true });
}

export function applyHeaderLayoutToDOM(layout: unknown): void {
  if (typeof document === 'undefined') return;
  const headerEl = (document.getElementById('app-main-header') ||
    document.querySelector('header.app-header')) as HTMLElement | null;
  if (!headerEl) return;
  syncHeaderViewportAlignmentMode();
  const normalized = normalizeHeaderLayoutLocal(layout);
  currentHeaderLayout = normalized;

  const zoneElMap = new Map<string, HTMLElement>();
  headerEl.querySelectorAll<HTMLElement>('[data-header-zone]').forEach((zEl) => {
    const zid = zEl.dataset.headerZone;
    if (zid) zoneElMap.set(zid, zEl);
  });

  const itemElMap = new Map<string, HTMLElement>();
  headerEl.querySelectorAll<HTMLElement>('.menu-reorder-item[data-menu-item-id]').forEach((el) => {
    const id = el.dataset.menuItemId;
    if (id && id !== LOCKED_HEADER_RIGHT_ITEM_ID_LOCAL) {
      itemElMap.set(id, el);
    }
  });

  HEADER_ZONE_KEYS_LOCAL.forEach((zoneId) => {
    const zoneEl = zoneElMap.get(zoneId);
    if (!zoneEl) return;
    (normalized[zoneId] || []).forEach((itemId) => {
      if (itemId === LOCKED_HEADER_RIGHT_ITEM_ID_LOCAL) return;
      const itemEl = itemElMap.get(itemId);
      if (itemEl) {
        zoneEl.appendChild(itemEl);
      }
    });
  });

  // Le bouton cadenas rapide suit toujours le bouton Stockage & Sécurité dans sa zone
  const authHdrBtn = document.getElementById('btn-header-auth');
  const quickLockHdrBtn = document.getElementById('btn-header-vault-lock');
  if (authHdrBtn && quickLockHdrBtn && authHdrBtn.parentElement) {
    authHdrBtn.insertAdjacentElement('afterend', quickLockHdrBtn);
  }

  // L'icône de pliage/dépliage des lignes du menu reste toujours verrouillée tout à droite sur la 1ère ligne
  const row1RightEl = document.getElementById('header-row-1-right');
  const visWrapEl = document.getElementById('header-row-visibility-wrap');
  if (row1RightEl && visWrapEl) {
    visWrapEl.classList.remove('menu-reorder-item');
    visWrapEl.setAttribute('draggable', 'false');
    row1RightEl.appendChild(visWrapEl);
  }

  const row2El = document.getElementById('header-row-2');
  if (row2El) {
    const hasRow2Items =
      (normalized.row2?.length || 0) + (normalized.row2_right?.length || 0) > 0;
    row2El.classList.toggle('has-header-items', hasRow2Items);
  }

  const row5El = document.getElementById('header-row-5');
  if (row5El) {
    const hasRow5Items =
      (normalized.row5_left?.length || 0) + (normalized.row5_right?.length || 0) > 0;
    row5El.classList.toggle('has-header-items', hasRow5Items);
  }

  syncStickyHeaderOffsets();
  if (AppState?.activeView === 'cal_monthly') {
    updateMonthlyViewportFit();
  }
}

export function resetHeaderLayoutToDefault(showFeedback = true): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const cb = getUiCoreCallbacks();
  const defaults = normalizeHeaderLayoutLocal(null);
  const defaultVis = normalizeHeaderRowsVisibilityLocal(null);
  const defaultFavs = [...DEFAULT_MAIN_MENU_FAVORITE_IDS];
  currentHeaderLayout = defaults;
  currentHeaderRowsVisibility = defaultVis;
  saveMenuOrdersMap({});
  if (typeof document !== 'undefined') {
    document.querySelectorAll<HTMLElement>('[data-menu-container]').forEach((c) => {
      const cid = c.dataset.menuContainer;
      if (cid && DEFAULT_MENU_ORDERS[cid]) {
        applyMenuOrderToContainer(c, DEFAULT_MENU_ORDERS[cid]);
      }
    });
  }
  try {
    localStorage.setItem(STORAGE_KEY_HEADER_LAYOUT, JSON.stringify(defaults));
    localStorage.setItem(STORAGE_KEY_HEADER_ROWS_VISIBILITY, JSON.stringify(defaultVis));
    localStorage.setItem(MAIN_MENU_FAVORITES_STORAGE_KEY, JSON.stringify(defaultFavs));
  } catch {
    // Ignore
  }
  if (AppState && AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.header_layout = defaults;
    AppState.parametres.header_rows_visibility = defaultVis;
    AppState.parametres.main_menu_favorites = defaultFavs;
    AppState.dirty = true;
    win?.OfflineDB?.markDirty?.();
    void saveStateToStorage({ markDirty: true, immediate: true });
    void cb.triggerSilentRemoteSyncCheck?.();
  }
  applyHeaderLayoutToDOM(defaults);
  applyHeaderRowsVisibilityToDOM(defaultVis);
  win?.__refreshMainMenuFavoritesUI?.();
  if (showFeedback) {
    showToast('Boutons du menu et favoris par défaut rétablis.', 'success');
  }
}

export function confirmAndResetHeaderMenuLayout(): void {
  const cb = getUiCoreCallbacks();
  const message =
    'Voulez-vous rétablir uniquement la disposition par défaut des boutons du menu principal sur 5 lignes ainsi que les favoris par défaut ? Les ordres des critères et des éléments dans les vues resteront inchangés.';
  if (typeof cb.openConfirmDeleteModal === 'function') {
    cb.openConfirmDeleteModal(
      message,
      () => {
        resetHeaderLayoutToDefault(true);
      },
      {
        variant: 'reset',
        title: '↺ Réinitialiser les boutons du menu',
        confirmLabel: '↺ Réinitialiser le menu',
      }
    );
  } else {
    resetHeaderLayoutToDefault(true);
  }
}

export function loadSavedMenuOrders(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MENU_ORDERS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveMenuOrdersMap(orders: Record<string, string[]>): void {
  try {
    localStorage.setItem(STORAGE_KEY_MENU_ORDERS, JSON.stringify(orders || {}));
  } catch {
    // Ignore
  }
}

export function applyMenuOrderToContainer(
  container: HTMLElement | null,
  orderedIds: string[]
): void {
  if (!container || !Array.isArray(orderedIds) || orderedIds.length === 0) return;
  const items = Array.from(container.children).filter(
    (el): el is HTMLElement => el instanceof HTMLElement && Boolean(el.dataset?.menuItemId)
  );
  if (items.length === 0) return;
  const itemById = new Map<string, HTMLElement>(items.map((el) => [el.dataset.menuItemId!, el]));
  const finalOrder: HTMLElement[] = [];
  orderedIds.forEach((rawId) => {
    const id = remapLegacyMainMenuItemId(rawId);
    const found = itemById.get(id);
    if (found) {
      finalOrder.push(found);
      itemById.delete(id);
    }
  });
  if (itemById.size > 0) {
    itemById.forEach((el) => finalOrder.push(el));
  }
  finalOrder.forEach((el) => container.appendChild(el));
}

export function initHeaderFourRowDragAndDrop(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const headerEl = (document.getElementById('app-main-header') ||
    document.querySelector('header.app-header')) as HTMLElement | null;
  if (!headerEl) return;

  currentHeaderLayout = loadSavedHeaderLayout();
  if (AppState && AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.header_layout = currentHeaderLayout;
  }
  try {
    localStorage.setItem(STORAGE_KEY_HEADER_LAYOUT, JSON.stringify(currentHeaderLayout));
  } catch {
    // Ignore
  }
  applyHeaderLayoutToDOM(currentHeaderLayout);

  const HEADER_MOUSE_THRESHOLD_PX = 6;
  const HEADER_TOUCH_HOLD_MS = 480;
  const HEADER_TOUCH_CANCEL_PX = 12;
  let draggedHeaderItem: HTMLElement | null = null;
  let activeHeaderPointerCancel: (() => void) | null = null;

  const clearHeaderDragVisuals = () => {
    headerEl.querySelectorAll('.menu-reorder-item').forEach((el) => {
      el.classList.remove('is-menu-dragging', 'menu-drag-over-before', 'menu-drag-over-after');
    });
    headerEl.querySelectorAll('[data-header-zone]').forEach((z) => {
      z.classList.remove('header-zone-drag-over');
    });
    document.body.classList.remove('is-header-dnd-active');
  };

  const resolveZoneDropInsertion = (
    zoneEl: HTMLElement,
    clientX: number,
    excludeEl: HTMLElement | null
  ): { targetItem: HTMLElement | null; position: 'before' | 'after' | 'end' } => {
    const children = Array.from(zoneEl.children).filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement &&
        el !== excludeEl &&
        Boolean(el.dataset?.menuItemId) &&
        el.dataset.menuItemId !== LOCKED_HEADER_RIGHT_ITEM_ID_LOCAL &&
        el.offsetParent !== null
    );
    if (children.length === 0) {
      return { targetItem: null, position: 'end' };
    }
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const r = child.getBoundingClientRect();
      const midX = r.left + r.width / 2;
      if (clientX <= midX) {
        return { targetItem: child, position: 'before' };
      }
    }
    return { targetItem: children[children.length - 1], position: 'after' };
  };

  const commitHeaderMove = (
    draggedEl: HTMLElement | null,
    zoneEl: HTMLElement | null,
    targetItemEl: HTMLElement | null,
    position: 'before' | 'after' | 'end'
  ) => {
    if (!draggedEl || !zoneEl) return;
    const draggedId = draggedEl.dataset?.menuItemId;
    const targetZone = zoneEl.dataset?.headerZone as HeaderZoneId | undefined;
    if (!draggedId || !targetZone) return;
    const targetItemId = targetItemEl?.dataset?.menuItemId || null;
    if (targetItemId && targetItemId === draggedId) return;

    const nextLayout = moveHeaderItemInLayoutLocal(currentHeaderLayout, draggedId, targetZone, {
      targetItemId,
      position: position || (targetItemId ? 'before' : 'end'),
    });
    persistHeaderLayout(nextLayout);
    applyHeaderLayoutToDOM(nextLayout);
  };

  headerEl.addEventListener(
    'click',
    (e) => {
      if (isLongPressSuppressingClick(e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  const zoneEls = Array.from(headerEl.querySelectorAll<HTMLElement>('[data-header-zone]'));
  zoneEls.forEach((zoneEl) => {
    zoneEl.addEventListener('dragover', (e) => {
      if (!draggedHeaderItem) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      clearHeaderDragVisuals();
      document.body.classList.add('is-header-dnd-active');
      draggedHeaderItem.classList.add('is-menu-dragging');
      zoneEl.classList.add('header-zone-drag-over');
      const ins = resolveZoneDropInsertion(zoneEl, e.clientX, draggedHeaderItem);
      if (ins.targetItem) {
        ins.targetItem.classList.add(
          ins.position === 'after' ? 'menu-drag-over-after' : 'menu-drag-over-before'
        );
      }
    });

    zoneEl.addEventListener('dragleave', (e) => {
      if (!zoneEl.contains(e.relatedTarget as Node | null)) {
        zoneEl.classList.remove('header-zone-drag-over');
      }
    });

    zoneEl.addEventListener('drop', (e) => {
      if (!draggedHeaderItem) return;
      e.preventDefault();
      e.stopPropagation();
      const draggedEl = draggedHeaderItem;
      const ins = resolveZoneDropInsertion(zoneEl, e.clientX, draggedEl);
      draggedHeaderItem = null;
      document.body.classList.remove('is-dnd-dragging');
      clearHeaderDragVisuals();
      commitHeaderMove(draggedEl, zoneEl, ins.targetItem, ins.position);
    });
  });

  const resolveFallbackZoneForRow = (
    cfg: { rowId: string; leftId: string; centerId: string | null; rightId: string | null },
    rect: DOMRect,
    clientX: number
  ): HTMLElement | null => {
    if (resolveCurrentHeaderAlignMode() === 'wide-left') {
      const orderedZones = [cfg.leftId, cfg.centerId, cfg.rightId]
        .filter((id): id is string => Boolean(id))
        .map((id) => document.getElementById(id))
        .filter((el): el is HTMLElement => Boolean(el));
      for (let i = 0; i < orderedZones.length; i++) {
        const zr = orderedZones[i].getBoundingClientRect();
        if (zr.width > 0 && clientX <= zr.right + 4) {
          return orderedZones[i];
        }
      }
      return orderedZones[orderedZones.length - 1] || document.getElementById(cfg.leftId);
    }
    const relRatio = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
    if (cfg.centerId) {
      if (relRatio < 0.34) return document.getElementById(cfg.leftId);
      if (relRatio > 0.66 && cfg.rightId) return document.getElementById(cfg.rightId);
      return document.getElementById(cfg.centerId);
    }
    if (cfg.rightId && relRatio > 0.62) {
      return document.getElementById(cfg.rightId);
    }
    return document.getElementById(cfg.leftId);
  };

  const splitRowConfigs = [
    { rowId: 'header-row-1', leftId: 'header-row-1-left', centerId: null, rightId: 'header-row-1-right' },
    { rowId: 'header-row-2', leftId: 'header-row-2-left', centerId: null, rightId: 'header-row-2-right' },
    { rowId: 'header-row-3', leftId: 'header-row-3-left', centerId: null, rightId: 'header-row-3-right' },
    {
      rowId: 'header-row-4',
      leftId: 'header-row-4-left',
      centerId: 'header-row-4-center',
      rightId: 'header-row-4-right',
    },
    { rowId: 'header-row-5', leftId: 'header-row-5-left', centerId: null, rightId: 'header-row-5-right' },
  ];
  splitRowConfigs.forEach((cfg) => {
    const splitEl = document.getElementById(cfg.rowId);
    if (!splitEl) return;
    splitEl.addEventListener('dragover', (e) => {
      if (!draggedHeaderItem) return;
      const tgt = e.target instanceof Element ? e.target : null;
      if (tgt && tgt.closest('[data-header-zone]')) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const r = splitEl.getBoundingClientRect();
      const fallbackZone = resolveFallbackZoneForRow(cfg, r, e.clientX);
      clearHeaderDragVisuals();
      document.body.classList.add('is-header-dnd-active');
      draggedHeaderItem.classList.add('is-menu-dragging');
      if (fallbackZone) fallbackZone.classList.add('header-zone-drag-over');
    });
    splitEl.addEventListener('drop', (e) => {
      if (!draggedHeaderItem) return;
      const tgt = e.target instanceof Element ? e.target : null;
      if (tgt && tgt.closest('[data-header-zone]')) return;
      e.preventDefault();
      e.stopPropagation();
      const r = splitEl.getBoundingClientRect();
      const fallbackZone = resolveFallbackZoneForRow(cfg, r, e.clientX);
      const draggedEl = draggedHeaderItem;
      draggedHeaderItem = null;
      document.body.classList.remove('is-dnd-dragging');
      clearHeaderDragVisuals();
      if (fallbackZone) {
        commitHeaderMove(draggedEl, fallbackZone, null, 'end');
      }
    });
  });

  const lockedVisWrap = document.getElementById('header-row-visibility-wrap');
  if (lockedVisWrap) {
    lockedVisWrap.classList.remove('menu-reorder-item');
    lockedVisWrap.setAttribute('draggable', 'false');
    lockedVisWrap.addEventListener('dragstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }

  const headerItems = Array.from(
    headerEl.querySelectorAll<HTMLElement>('.menu-reorder-item[data-menu-item-id]')
  ).filter((el) => el.dataset.menuItemId !== LOCKED_HEADER_RIGHT_ITEM_ID_LOCAL);

  headerItems.forEach((item) => {
    item.setAttribute('draggable', 'false');

    item.addEventListener('dragstart', (e) => {
      const tgt = e.target instanceof Element ? e.target : null;
      if (
        tgt &&
        tgt.closest(
          'input, textarea, .multifilter-popover, .header-rows-visibility-popover, .header-frame-height-popover, .header-font-size-popover'
        )
      ) {
        e.preventDefault();
        return;
      }
      if (tgt && tgt.closest('.menu-reorder-item') !== item) {
        return;
      }
      e.stopPropagation();
      if (typeof activeHeaderPointerCancel === 'function') {
        activeHeaderPointerCancel();
        activeHeaderPointerCancel = null;
      }
      draggedHeaderItem = item;
      document.body.classList.add('is-dnd-dragging', 'is-header-dnd-active');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', item.dataset.menuItemId || 'header-item');
        } catch {
          // Ignore
        }
      }
      requestAnimationFrame(() => {
        if (draggedHeaderItem === item) {
          item.classList.add('is-menu-dragging');
        }
      });
    });

    item.addEventListener('dragend', () => {
      item.setAttribute('draggable', 'false');
      draggedHeaderItem = null;
      document.body.classList.remove('is-dnd-dragging');
      clearHeaderDragVisuals();
    });

    item.addEventListener('dragover', (e) => {
      if (!draggedHeaderItem || draggedHeaderItem === item) return;
      const zoneEl = item.closest('[data-header-zone]');
      if (!zoneEl) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      clearHeaderDragVisuals();
      document.body.classList.add('is-header-dnd-active');
      draggedHeaderItem.classList.add('is-menu-dragging');
      zoneEl.classList.add('header-zone-drag-over');
      const rect = item.getBoundingClientRect();
      const isAfter = e.clientX > rect.left + rect.width / 2;
      item.classList.add(isAfter ? 'menu-drag-over-after' : 'menu-drag-over-before');
    });

    item.addEventListener('drop', (e) => {
      if (!draggedHeaderItem || draggedHeaderItem === item) return;
      const zoneEl = item.closest('[data-header-zone]') as HTMLElement | null;
      if (!zoneEl) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = item.getBoundingClientRect();
      const isAfter = e.clientX > rect.left + rect.width / 2;
      const draggedEl = draggedHeaderItem;
      draggedHeaderItem = null;
      document.body.classList.remove('is-dnd-dragging');
      clearHeaderDragVisuals();
      commitHeaderMove(draggedEl, zoneEl, item, isAfter ? 'after' : 'before');
    });

    item.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const tgt = e.target instanceof Element ? e.target : null;
      if (
        tgt &&
        tgt.closest(
          'input, textarea, .multifilter-popover, .header-rows-visibility-popover, .header-frame-height-popover, .header-font-size-popover'
        )
      ) {
        return;
      }
      if (tgt && tgt.closest('.menu-reorder-item') !== item) {
        return;
      }
      if (e.pointerType === 'mouse' && tgt && tgt.tagName === 'SELECT') {
        return;
      }

      const startX = e.clientX;
      const startY = e.clientY;
      const pointerId = e.pointerId;
      const isMouse = e.pointerType === 'mouse';
      item.setAttribute('draggable', isMouse ? 'true' : 'false');
      let lastX = startX;
      let lastY = startY;
      let isPointerDragging = false;
      let hasMovedBeyondTap = false;
      let holdTimer: ReturnType<typeof setTimeout> | null = null;
      let hoverZoneEl: HTMLElement | null = null;
      let hoverTargetItem: HTMLElement | null = null;
      let hoverPosition: 'before' | 'after' | 'end' = 'end';

      const preventHeaderTouchScroll = (tev: TouchEvent) => {
        if (isPointerDragging && tev.cancelable) {
          tev.preventDefault();
        }
      };

      const resolveHeaderPointerDropTarget = (cx: number, cy: number) => {
        headerEl.querySelectorAll('.menu-reorder-item').forEach((el) => {
          if (el !== item) el.classList.remove('menu-drag-over-before', 'menu-drag-over-after');
        });
        headerEl.querySelectorAll('[data-header-zone]').forEach((z) => {
          z.classList.remove('header-zone-drag-over');
        });
        hoverZoneEl = null;
        hoverTargetItem = null;
        hoverPosition = 'end';

        const prevPE = item.style.pointerEvents;
        item.style.pointerEvents = 'none';
        const hit = document.elementFromPoint(cx, cy);
        item.style.pointerEvents = prevPE;
        if (!hit || !headerEl.contains(hit)) return;

        const candItem = hit.closest('.menu-reorder-item[data-menu-item-id]') as HTMLElement | null;
        if (candItem && candItem !== item && headerEl.contains(candItem)) {
          const zEl = candItem.closest('[data-header-zone]') as HTMLElement | null;
          if (zEl) {
            const r = candItem.getBoundingClientRect();
            const isAfter = cx > r.left + r.width / 2;
            hoverZoneEl = zEl;
            hoverTargetItem = candItem;
            hoverPosition = isAfter ? 'after' : 'before';
            zEl.classList.add('header-zone-drag-over');
            candItem.classList.add(isAfter ? 'menu-drag-over-after' : 'menu-drag-over-before');
            return;
          }
        }

        let zEl = hit.closest('[data-header-zone]') as HTMLElement | null;
        if (!zEl) {
          for (let i = 0; i < splitRowConfigs.length; i++) {
            const cfg = splitRowConfigs[i];
            const rowHit = hit.closest(`#${cfg.rowId}`);
            if (rowHit) {
              zEl = resolveFallbackZoneForRow(cfg, rowHit.getBoundingClientRect(), cx);
              break;
            }
          }
        }
        if (zEl && headerEl.contains(zEl)) {
          const ins = resolveZoneDropInsertion(zEl, cx, item);
          hoverZoneEl = zEl;
          hoverTargetItem = ins.targetItem;
          hoverPosition = ins.position;
          zEl.classList.add('header-zone-drag-over');
          if (ins.targetItem) {
            ins.targetItem.classList.add(
              ins.position === 'after' ? 'menu-drag-over-after' : 'menu-drag-over-before'
            );
          }
        }
      };

      const startHeaderPointerDrag = () => {
        if (isPointerDragging || draggedHeaderItem) return;
        isPointerDragging = true;
        item.classList.add('is-menu-dragging');
        document.body.classList.add('is-dnd-dragging', 'is-header-dnd-active');
        window.addEventListener('touchmove', preventHeaderTouchScroll, { passive: false });
        if (document.activeElement instanceof HTMLElement && typeof document.activeElement.blur === 'function') {
          try {
            document.activeElement.blur();
          } catch {
            // Ignore
          }
        }
        try {
          item.setPointerCapture(pointerId);
        } catch {
          // Ignore
        }
        resolveHeaderPointerDropTarget(lastX, lastY);
      };

      if (!isMouse) {
        holdTimer = setTimeout(startHeaderPointerDrag, HEADER_TOUCH_HOLD_MS);
      }

      const cleanupHeaderPointer = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        item.setAttribute('draggable', 'false');
        window.removeEventListener('pointermove', onHeaderPointerMove);
        window.removeEventListener('pointerup', onHeaderPointerUp);
        window.removeEventListener('pointercancel', onHeaderPointerCancel);
        window.removeEventListener('touchmove', preventHeaderTouchScroll);
        item.classList.remove('is-menu-dragging');
        document.body.classList.remove('is-dnd-dragging');
        if (activeHeaderPointerCancel === cancelHeaderPointerFromHtml5) {
          activeHeaderPointerCancel = null;
        }
        try {
          if (item.hasPointerCapture && item.hasPointerCapture(pointerId)) {
            item.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore
        }
      };

      const cancelHeaderPointerFromHtml5 = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        isPointerDragging = false;
        window.removeEventListener('pointermove', onHeaderPointerMove);
        window.removeEventListener('pointerup', onHeaderPointerUp);
        window.removeEventListener('pointercancel', onHeaderPointerCancel);
        window.removeEventListener('touchmove', preventHeaderTouchScroll);
      };
      activeHeaderPointerCancel = cancelHeaderPointerFromHtml5;

      function onHeaderPointerMove(ev: PointerEvent) {
        if (ev.pointerId !== pointerId) return;
        if (draggedHeaderItem && !isPointerDragging) {
          cancelHeaderPointerFromHtml5();
          return;
        }
        lastX = ev.clientX;
        lastY = ev.clientY;
        const dist = Math.hypot(lastX - startX, lastY - startY);
        if (dist >= 8) {
          hasMovedBeyondTap = true;
        }
        if (!isPointerDragging) {
          if (isMouse) {
            if (dist >= HEADER_MOUSE_THRESHOLD_PX) {
              startHeaderPointerDrag();
            }
          } else if (dist > HEADER_TOUCH_CANCEL_PX) {
            cleanupHeaderPointer();
          }
          return;
        }
        if (ev.cancelable) ev.preventDefault();
        resolveHeaderPointerDropTarget(lastX, lastY);
      }

      function onHeaderPointerUp(ev: PointerEvent) {
        if (ev.pointerId !== pointerId) return;
        const wasDragging = isPointerDragging && hasMovedBeyondTap;
        const finalZone = hoverZoneEl;
        const finalTarget = hoverTargetItem;
        const finalPos = hoverPosition;
        clearHeaderDragVisuals();
        cleanupHeaderPointer();
        if (!wasDragging) return;
        suppressPostPointerDragClick(item);
        if (finalZone) {
          commitHeaderMove(item, finalZone, finalTarget, finalPos);
        }
      }

      function onHeaderPointerCancel(ev: PointerEvent) {
        if (ev.pointerId !== pointerId) return;
        clearHeaderDragVisuals();
        cleanupHeaderPointer();
      }

      window.addEventListener('pointermove', onHeaderPointerMove, { passive: false });
      window.addEventListener('pointerup', onHeaderPointerUp);
      window.addEventListener('pointercancel', onHeaderPointerCancel);
    });
  });

  document.getElementById('btn-reset-header-layout')?.addEventListener('click', () => {
    confirmAndResetHeaderMenuLayout();
  });
}

/* ==========================================================================
   CONTENEURS DE MENUS RÉORGANISABLES (`[data-menu-container]`)
   ========================================================================== */
export function initReorderableMenus(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const win = window as any;
  const prevLayoutJson = JSON.stringify(AppState?.parametres?.header_layout || null);
  const prevVisJson = JSON.stringify(AppState?.parametres?.header_rows_visibility || null);
  initHeaderFourRowDragAndDrop();
  initHeaderRowsVisibilityDropdown();
  initHeaderFrameHeightDropdown();
  initHeaderFontSizeDropdown();
  if (AppState && AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.header_layout = currentHeaderLayout;
    AppState.parametres.header_rows_visibility = currentHeaderRowsVisibility;
    const nextLayoutJson = JSON.stringify(currentHeaderLayout || null);
    const nextVisJson = JSON.stringify(currentHeaderRowsVisibility || null);
    if (prevLayoutJson !== nextLayoutJson || prevVisJson !== nextVisJson) {
      void saveStateToStorage({ markDirty: false, skipCloudSchedule: true });
    }
  }

  const containers = Array.from(document.querySelectorAll<HTMLElement>('[data-menu-container]'));
  const savedOrders = loadSavedMenuOrders();
  const MENU_MOUSE_THRESHOLD_PX = 6;
  const MENU_TOUCH_HOLD_MS = 480;
  const MENU_TOUCH_CANCEL_PX = 12;
  let draggedMenuItem: HTMLElement | null = null;
  let draggedFromContainer: HTMLElement | null = null;
  let activeMenuPointerCancel: (() => void) | null = null;

  const clearDragMarkers = () => {
    document.querySelectorAll('[data-menu-container] .menu-reorder-item').forEach((el) => {
      el.classList.remove('is-menu-dragging', 'menu-drag-over-before', 'menu-drag-over-after');
    });
  };

  const resolveEffectiveDraggedForContainer = (targetContainer: HTMLElement) => {
    if (!draggedMenuItem || !draggedFromContainer || !targetContainer) return null;
    if (draggedFromContainer === targetContainer) return draggedMenuItem;
    const ancestorItem = draggedFromContainer.closest('.menu-reorder-item') as HTMLElement | null;
    if (ancestorItem && ancestorItem.parentElement === targetContainer) {
      return ancestorItem;
    }
    return null;
  };

  const isContainerVerticalStack = (container: HTMLElement) => {
    if (container.dataset.menuContainer === 'main-menu-actions') return true;
    const visibleChildren = Array.from(container.children).filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement && Boolean(el.dataset?.menuItemId) && el.offsetParent !== null
    );
    if (visibleChildren.length < 2) return false;
    const r0 = visibleChildren[0].getBoundingClientRect();
    const r1 = visibleChildren[1].getBoundingClientRect();
    return Math.abs(r0.left - r1.left) < 10 && Math.abs(r0.top - r1.top) > 10;
  };

  const computeAfterForContainerRect = (
    container: HTMLElement,
    rect: DOMRect,
    clientX: number,
    clientY: number
  ) => {
    const vertical = isContainerVerticalStack(container);
    if (win?.AgendaLogic?.computeMenuDropPosition) {
      return win.AgendaLogic.computeMenuDropPosition(rect, clientX, clientY, vertical) === 'after';
    }
    return computeMenuDropPosition(rect, clientX, clientY, vertical) === 'after';
  };

  const commitMenuReorder = (
    container: HTMLElement,
    cid: string | undefined,
    draggedEl: HTMLElement,
    targetEl: HTMLElement,
    isAfter: boolean
  ) => {
    if (!container || !cid || !draggedEl || !targetEl || draggedEl === targetEl) return;
    const currentIds = Array.from(container.children)
      .filter((el): el is HTMLElement => el instanceof HTMLElement && Boolean(el.dataset?.menuItemId))
      .map((el) => el.dataset.menuItemId!);
    const nextIds = computeReorderedIds(
      currentIds,
      draggedEl.dataset.menuItemId!,
      targetEl.dataset.menuItemId!,
      isAfter ? 'after' : 'before'
    );
    applyMenuOrderToContainer(container, nextIds);
    const orders = loadSavedMenuOrders();
    orders[cid] = nextIds;
    saveMenuOrdersMap(orders);
    syncStickyHeaderOffsets();
    if (typeof win.__refreshMainMenuFavoritesUI === 'function') {
      win.__refreshMainMenuFavoritesUI();
    }
  };

  containers.forEach((container) => {
    const cid = container.dataset.menuContainer;
    if (!cid) return;
    if (!DEFAULT_MENU_ORDERS[cid]) {
      DEFAULT_MENU_ORDERS[cid] = Array.from(container.children)
        .filter((el): el is HTMLElement => el instanceof HTMLElement && Boolean(el.dataset?.menuItemId))
        .map((el) => el.dataset.menuItemId!);
    }
    if (Array.isArray(savedOrders[cid]) && savedOrders[cid].length > 0) {
      applyMenuOrderToContainer(container, savedOrders[cid]);
    }

    container.addEventListener(
      'click',
      (e) => {
        if (isLongPressSuppressingClick(e.target)) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );

    const items = Array.from(container.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && Boolean(el.dataset?.menuItemId)
    );
    items.forEach((item) => {
      item.setAttribute('draggable', 'false');

      item.addEventListener('dragstart', (e) => {
        const tgt = e.target instanceof Element ? e.target : null;
        if (tgt && (tgt.closest('.multifilter-popover') || tgt.closest('.mm-fav-pin-btn'))) {
          e.preventDefault();
          return;
        }
        if (tgt && tgt.closest('.menu-reorder-item') !== item) {
          return;
        }
        e.stopPropagation();
        if (typeof activeMenuPointerCancel === 'function') {
          activeMenuPointerCancel();
          activeMenuPointerCancel = null;
        }
        draggedMenuItem = item;
        draggedFromContainer = container;
        document.body.classList.add('is-dnd-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          try {
            e.dataTransfer.setData('text/plain', item.dataset.menuItemId || 'menu-item');
          } catch {
            // Ignore
          }
        }
        requestAnimationFrame(() => {
          if (draggedMenuItem === item) {
            item.classList.add('is-menu-dragging');
          }
        });
      });

      item.addEventListener('dragend', () => {
        item.setAttribute('draggable', 'false');
        draggedMenuItem = null;
        draggedFromContainer = null;
        document.body.classList.remove('is-dnd-dragging');
        clearDragMarkers();
      });

      item.addEventListener('dragover', (e) => {
        const effectiveDragged = resolveEffectiveDraggedForContainer(container);
        if (!effectiveDragged || effectiveDragged === item) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        clearDragMarkers();
        if (draggedMenuItem) draggedMenuItem.classList.add('is-menu-dragging');
        const rect = item.getBoundingClientRect();
        const isAfter = computeAfterForContainerRect(container, rect, e.clientX, e.clientY);
        item.classList.add(isAfter ? 'menu-drag-over-after' : 'menu-drag-over-before');
      });

      item.addEventListener('dragleave', () => {
        item.classList.remove('menu-drag-over-before', 'menu-drag-over-after');
      });

      item.addEventListener('drop', (e) => {
        const effectiveDragged = resolveEffectiveDraggedForContainer(container);
        if (!effectiveDragged || effectiveDragged === item) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = item.getBoundingClientRect();
        const isAfter = computeAfterForContainerRect(container, rect, e.clientX, e.clientY);
        clearDragMarkers();
        document.body.classList.remove('is-dnd-dragging');
        commitMenuReorder(container, cid, effectiveDragged, item, isAfter);
        draggedMenuItem = null;
        draggedFromContainer = null;
      });

      item.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const tgt = e.target instanceof Element ? e.target : null;
        if (
          tgt &&
          (tgt.closest('input, textarea, .multifilter-popover') ||
            tgt.closest('.mm-fav-pin-btn'))
        ) {
          return;
        }
        if (tgt && tgt.closest('.menu-reorder-item') !== item) {
          return;
        }

        const startX = e.clientX;
        const startY = e.clientY;
        const pointerId = e.pointerId;
        const isMouse = e.pointerType === 'mouse';
        item.setAttribute('draggable', isMouse ? 'true' : 'false');
        let lastX = startX;
        let lastY = startY;
        let isPointerDragging = false;
        let hasMovedBeyondTap = false;
        let holdTimer: ReturnType<typeof setTimeout> | null = null;
        let hoverTargetEl: HTMLElement | null = null;
        let hoverTargetContainer: HTMLElement | null = null;
        let hoverEffectiveDragged: HTMLElement | null = null;
        let hoverAfter = false;

        const preventMenuTouchScroll = (tev: TouchEvent) => {
          if (isPointerDragging && tev.cancelable) {
            tev.preventDefault();
          }
        };

        const resolvePointerCandidate = (cx: number, cy: number) => {
          document.querySelectorAll('[data-menu-container] .menu-reorder-item').forEach((el) => {
            el.classList.remove('menu-drag-over-before', 'menu-drag-over-after');
          });
          hoverTargetEl = null;
          hoverTargetContainer = null;
          hoverEffectiveDragged = null;

          const prevPE = item.style.pointerEvents;
          item.style.pointerEvents = 'none';
          const hit = document.elementFromPoint(cx, cy);
          item.style.pointerEvents = prevPE;

          const candidate = hit ? (hit.closest('.menu-reorder-item') as HTMLElement | null) : null;
          if (!candidate || candidate === item) return;

          const candContainer = candidate.parentElement;
          if (!candContainer || !candContainer.dataset?.menuContainer) return;

          let effDragged: HTMLElement | null = null;
          if (candContainer === container) {
            effDragged = item;
          } else {
            const anc = container.closest('.menu-reorder-item') as HTMLElement | null;
            if (anc && anc.parentElement === candContainer && anc !== candidate) {
              effDragged = anc;
            }
          }
          if (!effDragged || effDragged === candidate) return;

          const rect = candidate.getBoundingClientRect();
          hoverAfter = computeAfterForContainerRect(candContainer, rect, cx, cy);
          hoverTargetEl = candidate;
          hoverTargetContainer = candContainer;
          hoverEffectiveDragged = effDragged;
          candidate.classList.add(hoverAfter ? 'menu-drag-over-after' : 'menu-drag-over-before');
        };

        const startMenuPointerDrag = () => {
          if (isPointerDragging || draggedMenuItem) return;
          isPointerDragging = true;
          item.classList.add('is-menu-dragging');
          document.body.classList.add('is-dnd-dragging');
          window.addEventListener('touchmove', preventMenuTouchScroll, { passive: false });
          if (
            document.activeElement instanceof HTMLElement &&
            typeof document.activeElement.blur === 'function'
          ) {
            try {
              document.activeElement.blur();
            } catch {
              // Ignore
            }
          }
          try {
            item.setPointerCapture(pointerId);
          } catch {
            // Ignore
          }
          resolvePointerCandidate(lastX, lastY);
        };

        if (!isMouse) {
          holdTimer = setTimeout(startMenuPointerDrag, MENU_TOUCH_HOLD_MS);
        }

        const cleanupMenuPointer = () => {
          if (holdTimer) {
            clearTimeout(holdTimer);
            holdTimer = null;
          }
          item.setAttribute('draggable', 'false');
          window.removeEventListener('pointermove', onMenuPointerMove);
          window.removeEventListener('pointerup', onMenuPointerUp);
          window.removeEventListener('pointercancel', onMenuPointerCancel);
          window.removeEventListener('touchmove', preventMenuTouchScroll);
          item.classList.remove('is-menu-dragging');
          document.body.classList.remove('is-dnd-dragging');
          if (activeMenuPointerCancel === cancelMenuPointerFromHtml5) {
            activeMenuPointerCancel = null;
          }
          try {
            if (item.hasPointerCapture && item.hasPointerCapture(pointerId)) {
              item.releasePointerCapture(pointerId);
            }
          } catch {
            // Ignore
          }
        };

        const cancelMenuPointerFromHtml5 = () => {
          if (holdTimer) {
            clearTimeout(holdTimer);
            holdTimer = null;
          }
          isPointerDragging = false;
          window.removeEventListener('pointermove', onMenuPointerMove);
          window.removeEventListener('pointerup', onMenuPointerUp);
          window.removeEventListener('pointercancel', onMenuPointerCancel);
          window.removeEventListener('touchmove', preventMenuTouchScroll);
        };
        activeMenuPointerCancel = cancelMenuPointerFromHtml5;

        function onMenuPointerMove(ev: PointerEvent) {
          if (ev.pointerId !== pointerId) return;
          if (draggedMenuItem && !isPointerDragging) {
            cancelMenuPointerFromHtml5();
            return;
          }
          lastX = ev.clientX;
          lastY = ev.clientY;
          const dist = Math.hypot(lastX - startX, lastY - startY);
          if (dist >= 8) {
            hasMovedBeyondTap = true;
          }
          if (!isPointerDragging) {
            if (isMouse) {
              if (dist >= MENU_MOUSE_THRESHOLD_PX) {
                startMenuPointerDrag();
              }
            } else if (dist > MENU_TOUCH_CANCEL_PX) {
              cleanupMenuPointer();
            }
            return;
          }
          if (ev.cancelable) ev.preventDefault();
          resolvePointerCandidate(lastX, lastY);
        }

        function onMenuPointerUp(ev: PointerEvent) {
          if (ev.pointerId !== pointerId) return;
          const wasDragging = isPointerDragging && hasMovedBeyondTap;
          const finalTarget = hoverTargetEl;
          const finalContainer = hoverTargetContainer;
          const finalDragged = hoverEffectiveDragged;
          const finalAfter = hoverAfter;
          clearDragMarkers();
          cleanupMenuPointer();
          if (!wasDragging) return;
          suppressPostPointerDragClick(item);
          if (finalTarget && finalContainer && finalDragged) {
            commitMenuReorder(
              finalContainer,
              finalContainer.dataset.menuContainer,
              finalDragged,
              finalTarget,
              finalAfter
            );
          }
        }

        function onMenuPointerCancel(ev: PointerEvent) {
          if (ev.pointerId !== pointerId) return;
          clearDragMarkers();
          cleanupMenuPointer();
        }

        window.addEventListener('pointermove', onMenuPointerMove, { passive: false });
        window.addEventListener('pointerup', onMenuPointerUp);
        window.addEventListener('pointercancel', onMenuPointerCancel);
      });
    });
  });

  document.getElementById('btn-reset-menu-orders')?.addEventListener('click', () => {
    confirmAndResetHeaderMenuLayout();
  });
}

/* ==========================================================================
   COMPTEURS D'EN-TÊTE & SYNCHRONISATION GLOBALE DU BANDEAU
   ========================================================================== */
export function updateCounters(): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const cb = getUiCoreCallbacks();

  const includeCompletedGlobal = !Boolean(AppState.hideCompleted);
  const globalHeaderCount = win?.AgendaLogic?.countGlobalHeaderElements
    ? win.AgendaLogic.countGlobalHeaderElements(AppState.elements, AppState.refTables, {
        includeCompleted: includeCompletedGlobal,
      })
    : countGlobalHeaderElements(AppState.elements, AppState.refTables, {
        includeCompleted: includeCompletedGlobal,
      });

  if (typeof document !== 'undefined') {
    const totalHeaderEl = document.getElementById('header-total-elements');
    if (totalHeaderEl) {
      totalHeaderEl.textContent = win?.AgendaLogic?.formatGlobalHeaderElementsBadge
        ? win.AgendaLogic.formatGlobalHeaderElementsBadge(globalHeaderCount)
        : formatGlobalHeaderElementsBadge(globalHeaderCount);
      totalHeaderEl.title = `${globalHeaderCount} élément(s) (${includeCompletedGlobal ? 'terminés inclus' : 'actifs'})`;
    }
  }

  syncHeaderRegexButtonUI();
  syncQuickResetFilterButtonsUI();
  syncHeaderCustomSortButtonUI();
  cb.updateSelectAllCheckbox?.();
}

export function updateHeaderUI(): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const nom = AppState.parametres?.liste_nom || 'Travail';
  const nameEl = document.getElementById('header-list-name');
  if (nameEl) {
    if (nameEl.textContent !== nom) {
      nameEl.textContent = nom;
      nameEl.scrollLeft = 0;
    }
    nameEl.title = `Changer d'agenda (${nom})`;
  }

  const mainMenuTitle = document.getElementById('modal-main-menu-title');
  if (mainMenuTitle) {
    mainMenuTitle.textContent = `☰ Menu Principal — Mes Agendas Autonomes (${nom})`;
  }

  const defaultZip = getActiveDefaultZipFilename(nom);
  const exportZipInput = document.getElementById(
    'export-zip-filename-input'
  ) as HTMLInputElement | null;
  if (exportZipInput) {
    exportZipInput.value = defaultZip;
    exportZipInput.placeholder = defaultZip;
  }

  const prefixEl = document.getElementById('local-sync-prefix-example');
  if (prefixEl) {
    const cleanPrefix = win?.ZipLocalSync?.sanitizeAgendaId?.(nom) || 'travail';
    prefixEl.textContent = `${cleanPrefix}_elements.csv`;
  }
  syncDndNestingButtonsUI();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => syncStickyHeaderOffsets());
  }
}

registerUiCoreCallbacks({
  updateCounters,
  updateHeaderUI,
  syncStickyHeaderOffsets,
  refreshMultiCriteriaFilterUI,
  syncSearchControlsUI,
  renderHeaderFrameHeightPopover,
  renderHeaderFontSizePopover,
  normalizeHeaderLayoutLocal,
  applyHeaderLayoutToDOM,
  setCurrentHeaderLayout,
  normalizeHeaderRowsVisibilityLocal,
  applyHeaderRowsVisibilityToDOM,
  setCurrentHeaderRowsVisibility,
  confirmAndResetHeaderMenuLayout,
});
