/**
 * @file src/ui/views/calendarViews.ts
 * @description Rendu modulaire des vues calendaires Mensuelle (`renderCalendarMonthlyView`),
 * Annuelle (`renderCalendarAnnualView`) et Hebdomadaire (`renderCalendarWeeklyView`),
 * puces d'éléments arborescentes partagées et navigation temporelle (`bindCalendarNavigationButtons`).
 */

import {
  formatDateShortYearFR,
  formatTwoDigitYear,
  getElementColorCriterionLabel,
  parseEditableDayInput,
  parseEditableYearInput,
  shouldSuppressElementClickForTextSelection,
  snapDateToWeekStart,
  type AgendaElement,
} from '../../logic.ts';

import {
  AppState,
  collectActiveLeafElementKeysFromTreeLocal,
  createElementsHierarchyIndexLocal,
  escapeHtml,
  filterActiveLeafElementsLocal,
  formatDateFR,
  formatDateISO,
  formatPersonName,
  getActiveDescendantIdsLocal,
  getElementCategoriesMeta,
  getElementIntraDayKey,
  getElementRecurrenceLabelLocal,
  getElementStatusCode,
  getFormattedElementTitleLocal,
  getNowDateInActiveTimezone,
  getPriorityWeight,
  getTodayISO,
  getUiCoreCallbacks,
  isLongPressSuppressingClick,
  normalizeMaxElementsPerDayValue,
  registerUiCoreCallbacks,
  resetAllListAndDailyExpandedCards,
  showToast,
  validateParentTransitionLocal,
} from '../core/appStateStore.ts';

import {
  adaptElementColorForActiveTheme,
  getActiveElementColorCriterion,
  getElementCriterionVisuals,
  getElementFrameHeightMetricsLocal,
  getElementTitleColor,
  getPriorityColor,
  getPriorityMeta,
  isDarkThemeActive,
} from '../core/themeAndTypographyUi.ts';

import {
  applyMonthlyZoomUI,
  applyNonCalendarViewsZoomUI,
  applyWeeklyZoomUI,
} from './calendarZoomAndTouchTooltips.ts';

import { isFilterOrSearchActiveLocal } from './headerController.ts';

import {
  applyUnifiedFilters,
  bindLongPressElementDrag,
  captureCalendarCellScrollMap,
  generateVirtualRecurrences,
  getCalendarCellTreeLocal,
  getSubElementAccordionKey,
  handleHierarchyDropUI,
  moveElementToDateUI,
  precomputeCalendarDateBucketsLocal,
  renderActiveView,
  renderCategoryBadgeHtml,
  renderChevronSvgHtml,
  renderElementTitleWithCounterHtml,
  reorderMixedElementsUI,
  restoreCalendarCellScrollMap,
  setupSubElementCollapseButton,
  sortElements,
  updateSelectAllCheckbox,
} from './listAndDailyViews.ts';

export {
  precomputeCalendarDateBucketsLocal,
  getCalendarCellTreeLocal,
  captureCalendarCellScrollMap,
  restoreCalendarCellScrollMap,
};

/* ==========================================================================
   PUCES D'ÉLÉMENTS RÉCURSIVES PARTAGÉES (MENSUEL & HEBDOMADAIRE)
   ========================================================================== */
export function renderCalendarChipTreeNodeHtml(
  node: any,
  cellDateStr: string,
  todayStr: string,
  isWeekly = false,
  hierarchyIndex: any = null
): string {
  const t: AgendaElement = node.element;
  const stCode = getElementStatusCode(t);
  const isDone = stCode === 'termine';
  const isNew = stCode === 'nouveau';
  const isVirtual = Boolean(t.isVirtualRecurrence);
  const pColor = getPriorityColor(t, todayStr);
  const pMeta = getPriorityMeta(t, todayStr);
  const chipPrioClass =
    isWeekly && !isVirtual ? 'chip-' + pMeta.colorClass.replace('badge-', '') : '';
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const nodeKind: 'branch' | 'leaf' =
    node.nodeKind || (hasChildren || (node.totalSubElementCount || 0) > 0 ? 'branch' : 'leaf');
  const cVisuals = getElementCriterionVisuals(t, todayStr, nodeKind);
  const isCustomColorMode = cVisuals.criterion !== 'priorites';
  const chipColor = isCustomColorMode
    ? cVisuals.titleColor
    : getElementTitleColor(t, todayStr, false, nodeKind);
  const isDark = isDarkThemeActive();
  const borderLeftColor = isCustomColorMode
    ? cVisuals.borderColor
    : isDone
      ? adaptElementColorForActiveTheme('#888888', isDark, nodeKind)
      : isVirtual
        ? adaptElementColorForActiveTheme('#06b6d4', isDark, nodeKind)
        : isNew
          ? chipColor
          : pColor;
  const chipCriterionClass = isCustomColorMode
    ? cVisuals.hasCriterionColor
      ? 'has-criterion-color'
      : 'is-criterion-neutral'
    : '';
  const chipKey = getElementIntraDayKey(t);
  const accKey = getSubElementAccordionKey(t, cellDateStr);
  const isFilterActive = isFilterOrSearchActiveLocal();
  const isSubExpanded =
    hasChildren &&
    (isFilterActive
      ? !AppState.filterCollapsedSubElements.has(accKey)
      : AppState.expandedSubElements.has(accKey));
  const activeDescCount =
    !isVirtual && t.id_element > 0
      ? hierarchyIndex?.activeDescendantCountById
        ? hierarchyIndex.activeDescendantCountById.get(t.id_element) || 0
        : getActiveDescendantIdsLocal([t.id_element]).length
      : 0;
  const isHierarchyLocked = !isDone && activeDescCount > 0;
  const checkTitle = isHierarchyLocked
    ? `🔒 Action verrouillée : ${activeDescCount} sous-élément(s) actif(s) à terminer ou supprimer d'abord`
    : isDone
      ? 'Marquer actif'
      : 'Marquer terminé';
  const respName = formatPersonName(t.id_responsable);
  const formattedTitlePlain = getFormattedElementTitleLocal(
    t,
    AppState.elements,
    node,
    hierarchyIndex
  );
  const badgeContextLabel = isCustomColorMode ? cVisuals.label : pMeta.label;
  const tooltipTitle = isVirtual
    ? `[${escapeHtml(badgeContextLabel)} - Occurrence] ${escapeHtml(formattedTitlePlain)}`
    : `[${isNew && !isCustomColorMode ? 'Nouveau - ' : ''}${escapeHtml(badgeContextLabel)}] ${escapeHtml(formattedTitlePlain)}${isWeekly && t.desc ? ' — ' + escapeHtml(t.desc) : ''} (Glisser pour déplacer, clic droit pour transférer)`;

  const isChipExpanded = AppState.expandedElements.has(t.id_element);
  const isSearchContextOnly = Boolean(node.isSearchContextAncestor && !node.isSearchDirectMatch);
  const effectiveChipColor = isSearchContextOnly ? 'var(--color-text-muted)' : chipColor;
  const effectiveBorderLeftColor = isSearchContextOnly ? 'var(--color-border-dark, #64748b)' : borderLeftColor;
  const chipInlineStyle = `--element-criterion-accent: ${cVisuals.accentHex}; color: ${effectiveChipColor} !important; border-left: 3px solid ${effectiveBorderLeftColor} !important;`;

  const searchMatchClass = isSearchContextOnly ? 'is-search-context-ancestor' : '';
  const searchMatchAttr = node.isSearchDirectMatch
    ? ' data-search-match="direct"'
    : isSearchContextOnly
      ? ' data-search-match="ancestor"'
      : '';

  return `
          <div class="cal-element-chip ${chipCriterionClass} ${nodeKind === 'branch' ? 'is-branch-element' : 'is-leaf-element'} ${isVirtual && !isCustomColorMode ? 'is-virtual-recurrence' : !isCustomColorMode ? chipPrioClass : ''} ${isNew ? 'is-element-nouveau' : ''} ${node.depth > 0 ? 'cal-subelement-chip' : ''} ${isSubExpanded ? 'has-expanded-subelements' : ''} ${isChipExpanded ? 'is-chip-expanded' : ''} ${searchMatchClass}" data-id="${t.id_element}" data-element-id="${t.id_element}" data-element-key="${escapeHtml(chipKey)}" data-element-date="${escapeHtml(t.date_prevue || cellDateStr)}" data-cell-date="${escapeHtml(cellDateStr)}" data-is-virtual="${isVirtual ? '1' : '0'}" data-parent-id="${t.parentId || ''}" data-subelement-depth="${node.depth}" data-tree-kind="${nodeKind}"${searchMatchAttr} title="${tooltipTitle}" style="${chipInlineStyle}">
            <div class="cal-element-chip-head">
              <span class="drag-handle cal-drag-handle" data-drag-handle="1" title="${isVirtual ? 'Glisser pour déplacer cette occurrence' : AppState.allowDndNesting ? 'Glisser pour déplacer ou imbriquer en sous-élément' : 'Glisser pour réordonner cet élément (imbrication désactivée)'}" aria-hidden="true">⋮⋮</span>
              ${
                hasChildren
                  ? `
                <button type="button" class="btn-subelement-collapse cal-subelement-chevron" data-accordion-key="${escapeHtml(accKey)}" data-element-id="${t.id_element}" data-parent-id="${t.parent_element_id || ''}" data-date-context="${escapeHtml(cellDateStr)}" aria-expanded="${isSubExpanded ? 'true' : 'false'}" title="${isSubExpanded ? 'Replier les sous-éléments (double-clic : tout déplier)' : 'Déplier les sous-éléments (double-clic : tout déplier)'}" aria-label="${isSubExpanded ? 'Replier' : 'Déplier'} les sous-éléments de ${escapeHtml(t.titre_element)}">${renderChevronSvgHtml()}</button>
              `
                  : ''
              }
              ${
                node.depth > 0 && !isVirtual && !isHierarchyLocked
                  ? `
                <input type="checkbox" class="cal-subelement-check-complete" data-id="${t.id_element}" ${isDone ? 'checked' : ''} title="${escapeHtml(checkTitle)}" aria-label="${escapeHtml(checkTitle)} — ${escapeHtml(t.titre_element)}" />
              `
                  : ''
              }
              <span class="cal-element-chip-title ${isDone ? 'is-element-completed' : ''}" style="color: ${effectiveChipColor} !important; ${isDone ? 'text-decoration: line-through;' : ''}">${renderElementTitleWithCounterHtml(t, isNew, AppState.elements, node, hierarchyIndex)}</span>
            </div>
            ${
              isChipExpanded ||
              t.desc ||
              t.notes ||
              (t.recurrence_unit && t.recurrence_unit !== 'aucune') ||
              t.id_responsable ||
              getElementCategoriesMeta(t).length > 0 ||
              (isWeekly && t.duree_prevue)
                ? `
              <div class="cal-element-chip-extra">
                ${t.desc ? `<div class="cal-element-chip-desc">${escapeHtml(t.desc)}</div>` : ''}
                ${t.notes ? `<div class="cal-element-chip-notes">📝 ${escapeHtml(t.notes)}</div>` : ''}
                <div class="cal-element-chip-meta">
                  <span class="cal-chip-badge" title="${escapeHtml(getElementRecurrenceLabelLocal(t, false))}">⏱ ${escapeHtml(getElementRecurrenceLabelLocal(t, true))}</span>
                  ${renderCategoryBadgeHtml(t)}
                  ${t.id_responsable ? `<span class="cal-chip-badge">👤 ${escapeHtml(respName)}</span>` : ''}
                  ${t.id_demandeur ? `<span class="cal-chip-badge">📨 ${escapeHtml(formatPersonName(t.id_demandeur))}</span>` : ''}
                  ${t.id_executant ? `<span class="cal-chip-badge">🛠️ ${escapeHtml(formatPersonName(t.id_executant))}</span>` : ''}
                  ${t.id_fournisseur ? `<span class="cal-chip-badge">🏭 ${escapeHtml(formatPersonName(t.id_fournisseur))}</span>` : ''}
                  ${t.id_sous_traitant ? `<span class="cal-chip-badge">🤝 ${escapeHtml(formatPersonName(t.id_sous_traitant))}</span>` : ''}
                  ${(isWeekly || isChipExpanded) && t.duree_prevue ? `<span class="cal-chip-badge">⏳ ${t.duree_prevue} min</span>` : ''}
                </div>
              </div>
            `
                : ''
            }
            ${
              isSubExpanded
                ? `
              <div class="cal-chip-subelements" role="group" aria-label="Sous-éléments de ${escapeHtml(t.titre_element)}">
                ${node.children
                  .map((childNode: any) =>
                    renderCalendarChipTreeNodeHtml(
                      childNode,
                      cellDateStr,
                      todayStr,
                      isWeekly,
                      hierarchyIndex
                    )
                  )
                  .join('')}
              </div>
            `
                : ''
            }
          </div>
        `;
}

export function countVisibleCalendarChipRows(nodes: any[], cellDateStr: string): number {
  let count = 0;
  const isFilterActive = isFilterOrSearchActiveLocal();
  for (const node of nodes || []) {
    count += 1;
    const accKey = getSubElementAccordionKey(node.element, cellDateStr);
    const expanded =
      Array.isArray(node.children) &&
      node.children.length > 0 &&
      (isFilterActive
        ? !AppState.filterCollapsedSubElements.has(accKey)
        : AppState.expandedSubElements.has(accKey));
    if (expanded) {
      count += countVisibleCalendarChipRows(node.children, cellDateStr);
    }
  }
  return count;
}

export function bindCalendarChipTreeEvents(
  rootGridEl: HTMLElement | null,
  virtualsList: AgendaElement[],
  reRenderFn: () => void
): void {
  if (!rootGridEl) return;
  const cb = getUiCoreCallbacks();

  rootGridEl.querySelectorAll<HTMLElement>('.btn-subelement-collapse').forEach((btn) => {
    setupSubElementCollapseButton(btn, reRenderFn, { rootGridEl });
  });

  rootGridEl.querySelectorAll<HTMLInputElement>('.cal-subelement-check-complete').forEach((chk) => {
    chk.addEventListener('click', (e) => {
      e.stopPropagation();
      if (chk.getAttribute('aria-disabled') === 'true') {
        e.preventDefault();
        const tid = Number(chk.dataset.id);
        const v = validateParentTransitionLocal([tid], 'complete');
        showToast(
          v.message ||
            'Impossible de terminer ce sous-élément parent tant que ses sous-éléments sont actifs.',
          'warning'
        );
      }
    });
    chk.addEventListener('change', (e) => {
      e.stopPropagation();
      const target = e.target as HTMLInputElement;
      if (chk.getAttribute('aria-disabled') === 'true') {
        target.checked = false;
        return;
      }
      const tid = Number(target.dataset.id);
      if (tid > 0) {
        const scrollMap = captureCalendarCellScrollMap(rootGridEl);
        cb.toggleElementComplete?.(tid);
        restoreCalendarCellScrollMap(rootGridEl, scrollMap);
      }
    });
  });

  rootGridEl.querySelectorAll<HTMLElement>('.cal-element-chip').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (isLongPressSuppressingClick()) return;
      if (shouldSuppressElementClickForTextSelection(typeof window !== 'undefined' ? window.getSelection?.()?.toString() : '', el.classList.contains('is-touch-text-unlocked'))) {
        return;
      }
      const tgt = e.target instanceof Element ? e.target : null;
      if (tgt?.closest('button, input, label')) return;
      if (tgt?.closest('.cal-element-chip') !== el) return;
      e.stopPropagation();
      const tid = Number(el.dataset.id);
      if (tid > 0) {
        cb.openElementModal?.(tid);
      } else {
        const v = (virtualsList || []).find((x) => x.id_element === tid);
        if (v && v.parent_element_id) cb.openElementModal?.(v.parent_element_id);
      }
    });
    el.addEventListener('contextmenu', (e) => {
      if (shouldSuppressElementClickForTextSelection(typeof window !== 'undefined' ? window.getSelection?.()?.toString() : '', el.classList.contains('is-touch-text-unlocked'))) {
        return;
      }
      const tgt = e.target instanceof Element ? e.target : null;
      if (tgt?.closest('.cal-element-chip') !== el) return;
      const tid = Number(el.dataset.id);
      if (tid > 0 && typeof cb.openAgendaTransferModal === 'function') {
        e.preventDefault();
        e.stopPropagation();
        cb.openAgendaTransferModal([tid]);
      }
    });
  });
}

/* ==========================================================================
   RENDU VUE CALENDRIER MENSUEL (`renderCalendarMonthlyView`)
   ========================================================================== */
export function renderCalendarMonthlyView(): void {
  if (typeof document === 'undefined') return;
  const grid = document.getElementById('cal-monthly-grid');
  if (!grid) return;

  const d = AppState.calDate;
  const year = d.getFullYear();
  const month = d.getMonth();
  const monthNames = [
    'Janvier',
    'Février',
    'Mars',
    'Avril',
    'Mai',
    'Juin',
    'Juillet',
    'Août',
    'Septembre',
    'Octobre',
    'Novembre',
    'Décembre',
  ];

  const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
  const dayHeaders =
    startDay === 1
      ? ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
      : ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

  let html = dayHeaders.map((h) => `<div class="cal-header-cell">${h}</div>`).join('');

  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);

  let startingOffset = firstDayOfMonth.getDay() - startDay;
  if (startingOffset < 0) startingOffset += 7;

  const daysInMonth = lastDayOfMonth.getDate();
  const totalBeforeTrailing = startingOffset + daysInMonth;
  const trailingDays = (7 - (totalBeforeTrailing % 7)) % 7;
  const totalGridCells = totalBeforeTrailing + trailingDays;
  const weekRows = Math.max(4, Math.ceil(totalGridCells / 7));
  grid.style.setProperty('--cal-week-rows', String(weekRows));

  const gridStartDate = new Date(year, month, 1 - startingOffset);
  const gridEndDate = new Date(year, month, daysInMonth + trailingDays);

  const todayStr = getTodayISO();
  const monthVirtuals = generateVirtualRecurrences(AppState.elements, gridStartDate, gridEndDate);
  const allElements = applyUnifiedFilters([...AppState.elements, ...monthVirtuals]);
  const calBuckets = precomputeCalendarDateBucketsLocal(allElements, AppState.elements);
  const monthLeafKeySet = new Set<string>();

  const maxElementsPerDay = normalizeMaxElementsPerDayValue(
    AppState.parametres?.nb_max_elements_jour,
    5
  );

  for (let cellIdx = 0; cellIdx < totalGridCells; cellIdx++) {
    const cellDate = new Date(year, month, 1 - startingOffset + cellIdx);
    const isOtherMonth = cellDate.getMonth() !== month || cellDate.getFullYear() !== year;
    const day = cellDate.getDate();
    const curStr = formatDateISO(cellDate);
    const curFR = formatDateFR(curStr);
    const isToday = curStr === todayStr;
    const dayTree = getCalendarCellTreeLocal(allElements, curStr, calBuckets);
    const dayLeafKeys = collectActiveLeafElementKeysFromTreeLocal(dayTree);
    dayLeafKeys.forEach((k) => monthLeafKeySet.add(k));
    const activeDayCount = dayLeafKeys.size;
    const isOverloaded = activeDayCount > maxElementsPerDay;

    html += `
            <div class="cal-day-cell ${isOtherMonth ? 'other-month' : ''} ${isToday ? 'today' : ''}" data-date="${curStr}" title="Cliquer pour afficher la journée du ${curFR}">
              <div class="cal-day-num">
                <span><span class="cal-day-number">${day}</span> <span class="cal-day-element-count ${isOverloaded ? 'is-overloaded' : ''}"${isOverloaded ? ` title="Nombre d'éléments supérieur au maximum configuré (${maxElementsPerDay})"` : ''}>(${activeDayCount})</span></span>
                <span class="cal-day-arrow">↗</span>
              </div>
              <div class="cal-day-elements-scroll">
                ${dayTree
                  .map((node) =>
                    renderCalendarChipTreeNodeHtml(
                      node,
                      curStr,
                      todayStr,
                      false,
                      calBuckets.hierarchyIndex
                    )
                  )
                  .join('')}
              </div>
            </div>
          `;
  }

  const visibleMonthCount = monthLeafKeySet.size;
  AppState.lastVisibleCount = visibleMonthCount;
  const monthlyTitleEl = document.getElementById('cal-monthly-title');
  if (monthlyTitleEl) {
    if (monthlyTitleEl.querySelector('.view-header-inline-editor')) {
      const countEl = monthlyTitleEl.querySelector<HTMLElement>('.view-header-count');
      if (countEl) countEl.textContent = `(${visibleMonthCount})`;
    } else {
      const monthLabel = `${monthNames[month]} ${formatTwoDigitYear(year)}`;
      monthlyTitleEl.innerHTML = `<button type="button" class="view-editable-date-trigger" data-editable-view="monthly" data-year="${year}" data-month="${month + 1}" title="Cliquer pour modifier le mois et l'année affichés" aria-label="Modifier le mois et l'année affichés (${escapeHtml(monthLabel)})">${escapeHtml(monthLabel)}</button> <span class="view-header-count">(${visibleMonthCount})</span>`;
    }
  }

  grid.innerHTML = html;

  bindCalendarChipTreeEvents(grid, monthVirtuals, renderCalendarMonthlyView);

  bindLongPressElementDrag({
    rootEl: grid,
    itemSelector: '.cal-element-chip',
    reorderTargetSelector: '.cal-element-chip',
    dateTargetSelector: '.cal-day-cell[data-date]',
    detachSubElementOnDateDrop: true,
    onReorder: (draggedKey, targetKey, position) => {
      reorderMixedElementsUI(allElements, draggedKey, targetKey, position);
    },
    onDropDate: (tid, targetDate, _isVirt, elementKey) => {
      moveElementToDateUI(tid, targetDate, elementKey, allElements);
    },
    onHierarchyDrop: (dragInfo, dropSpec) => {
      handleHierarchyDropUI(dragInfo, dropSpec, allElements, {
        preserveDate: dropSpec.mode === 'inside',
      });
    },
  });

  grid.querySelectorAll<HTMLElement>('.cal-day-cell[data-date]').forEach((cell) => {
    cell.addEventListener('click', () => {
      if (isLongPressSuppressingClick()) return;
      const dateStr = cell.dataset.date;
      if (!dateStr) return;
      const [y, m, dNum] = dateStr.split('-').map(Number);
      AppState.calDate = new Date(y, m - 1, dNum);
      AppState.activeView = 'cal_daily';
      const selectEl = document.getElementById('select-views') as HTMLSelectElement | null;
      if (selectEl) selectEl.value = 'cal_daily';
      renderActiveView();
    });
  });

  applyMonthlyZoomUI();
  updateSelectAllCheckbox();
}

/* ==========================================================================
   RENDU VUE CALENDRIER ANNUEL (`renderCalendarAnnualView`)
   ========================================================================== */
export function renderCalendarAnnualView(): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('cal-annual-grid');
  if (!container) return;

  const year = AppState.calDate.getFullYear();
  const yearPrefix = `${year}-`;
  const isStrictYearElement = (t: AgendaElement) =>
    Boolean(
      typeof t.date_prevue === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(t.date_prevue) &&
        t.date_prevue.startsWith(yearPrefix)
    );
  const monthNames = [
    'Janvier',
    'Février',
    'Mars',
    'Avril',
    'Mai',
    'Juin',
    'Juillet',
    'Août',
    'Septembre',
    'Octobre',
    'Novembre',
    'Décembre',
  ];

  const yearVirtuals = generateVirtualRecurrences(
    AppState.elements,
    new Date(year, 0, 1),
    new Date(year, 11, 31)
  );
  const allElements = applyUnifiedFilters([...AppState.elements, ...yearVirtuals]).filter(
    isStrictYearElement
  );
  const allLeafElements = filterActiveLeafElementsLocal(allElements, AppState.elements);
  const hierarchyIndex = createElementsHierarchyIndexLocal(AppState.elements);
  const byMonthCount = new Map<string, number>();
  const byDate = new Map<string, AgendaElement[]>();
  for (const t of allLeafElements) {
    const dp = t?.date_prevue || '';
    if (!dp) continue;
    let arr = byDate.get(dp);
    if (!arr) {
      arr = [];
      byDate.set(dp, arr);
    }
    arr.push(t);
    const mPrefix = dp.slice(0, 7);
    byMonthCount.set(mPrefix, (byMonthCount.get(mPrefix) || 0) + 1);
  }
  const visibleYearCount = allLeafElements.length;
  AppState.lastVisibleCount = visibleYearCount;
  const annualTitleEl = document.getElementById('cal-annual-title');
  if (annualTitleEl) {
    if (annualTitleEl.querySelector('.view-header-inline-editor')) {
      const countEl = annualTitleEl.querySelector<HTMLElement>('.view-header-count');
      if (countEl) countEl.textContent = `(${visibleYearCount})`;
    } else {
      annualTitleEl.innerHTML = `<button type="button" class="view-editable-date-trigger" data-editable-view="annual" data-year="${year}" title="Cliquer pour modifier l'année affichée" aria-label="Modifier l'année affichée (${year})">${year}</button> <span class="view-header-count">(${visibleYearCount})</span>`;
    }
  }

  const todayStr = getTodayISO();
  const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
  const miniHeaders =
    startDay === 1
      ? ['L', 'M', 'M', 'J', 'V', 'S', 'D']
      : ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  let html = '';
  for (let m = 0; m < 12; m++) {
    const firstDay = new Date(year, m, 1);
    const lastDay = new Date(year, m + 1, 0);
    let offset = firstDay.getDay() - startDay;
    if (offset < 0) offset += 7;

    const monthPrefix = `${year}-${String(m + 1).padStart(2, '0')}`;
    const activeMonthCount = byMonthCount.get(monthPrefix) || 0;

    let daysHtml = miniHeaders.map((h) => `<div class="annual-mini-header">${h}</div>`).join('');

    for (let e = 0; e < offset; e++) {
      daysHtml += `<div class="annual-mini-day empty"></div>`;
    }

    for (let d = 1; d <= lastDay.getDate(); d++) {
      const dateStr = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayElements = byDate.get(dateStr) || [];
      const count = dayElements.length;
      const isToday = dateStr === todayStr;

      let prioClass = '';
      let prioLabel = '';
      let titlesPreview = '';
      let annualInlineStyle = '';
      if (count > 0) {
        const activeCrit = getActiveElementColorCriterion();
        if (activeCrit === 'priorites') {
          const weights = dayElements.map((t) => ({ element: t, w: getPriorityWeight(t) }));
          weights.sort((a, b) => b.w - a.w);
          const maxMeta = getPriorityMeta(weights[0].element, todayStr);
          prioClass = 'has-priority-' + maxMeta.colorClass.replace('badge-', '');
          prioLabel = ` - Priorité : ${maxMeta.label}`;
        } else {
          const orderedDayElements = sortElements(dayElements, null, AppState.intraDayOrderMap);
          const leadVisual = getElementCriterionVisuals(orderedDayElements[0], todayStr, 'leaf');
          const critName = win?.AgendaLogic?.getElementColorCriterionLabel
            ? win.AgendaLogic.getElementColorCriterionLabel(activeCrit)
            : getElementColorCriterionLabel(activeCrit as any);
          prioLabel = ` - ${critName} : ${leadVisual.label}`;
          if (leadVisual.hasCriterionColor) {
            annualInlineStyle = `style="background: color-mix(in srgb, ${leadVisual.accentHex} 24%, var(--color-surface)); border: 1px solid ${leadVisual.accentHex}; color: ${leadVisual.titleColor};"`;
          } else {
            annualInlineStyle = `style="background: var(--color-bg); border: 1px solid var(--color-border-dark); color: var(--color-text);"`;
          }
        }
        titlesPreview =
          ' — ' +
          dayElements
            .slice(0, 3)
            .map((t) =>
              getFormattedElementTitleLocal(t, AppState.elements, null, hierarchyIndex)
            )
            .join(', ') +
          (count > 3 ? '…' : '');
      }

      daysHtml += `
              <div class="annual-mini-day ${count > 0 ? 'has-elements ' + prioClass : ''} ${isToday ? 'is-today' : ''}" data-date="${dateStr}" ${annualInlineStyle} title="${formatDateFR(dateStr)} : ${count} élément(s)${escapeHtml(prioLabel)}${escapeHtml(titlesPreview)} (Cliquer pour ouvrir la journée)">
                <span class="annual-day-num">${d}</span>
              </div>
            `;
    }

    html += `
            <div class="annual-month-card">
              <div class="annual-month-header" data-month="${m}">
                <span>${monthNames[m]} <span class="cal-day-element-count">(${activeMonthCount})</span></span>
                <span class="annual-month-open-btn">Voir le mois ▶</span>
              </div>
              <div class="annual-mini-grid">
                ${daysHtml}
              </div>
            </div>
          `;
  }

  container.innerHTML = html;

  container.querySelectorAll<HTMLElement>('.annual-month-header').forEach((el) => {
    el.addEventListener('click', (e) => {
      const m = Number((e.currentTarget as HTMLElement).dataset.month);
      AppState.calDate = new Date(year, m, 1);
      if (AppState.parametres) AppState.parametres.dernier_mois = AppState.calDate.getMonth();
      AppState.activeView = 'cal_monthly';
      const selectEl = document.getElementById('select-views') as HTMLSelectElement | null;
      if (selectEl) selectEl.value = 'cal_monthly';
      renderActiveView();
    });
  });

  container.querySelectorAll<HTMLElement>('.annual-mini-day[data-date]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (isLongPressSuppressingClick()) return;
      const dateStr = (e.currentTarget as HTMLElement).dataset.date;
      if (!dateStr) return;
      const [y, m, dNum] = dateStr.split('-').map(Number);
      AppState.calDate = new Date(y, m - 1, dNum);
      if (AppState.parametres) AppState.parametres.dernier_mois = AppState.calDate.getMonth();
      AppState.activeView = 'cal_daily';
      const selectEl = document.getElementById('select-views') as HTMLSelectElement | null;
      if (selectEl) selectEl.value = 'cal_daily';
      renderActiveView();
    });
  });

  updateSelectAllCheckbox();
  applyNonCalendarViewsZoomUI();
}

/* ==========================================================================
   RENDU VUE CALENDRIER HEBDOMADAIRE (`renderCalendarWeeklyView`)
   ========================================================================== */
export function renderCalendarWeeklyView(): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('cal-weekly-grid');
  if (!container) return;

  const cur = new Date(
    AppState.calDate.getFullYear(),
    AppState.calDate.getMonth(),
    AppState.calDate.getDate()
  );
  const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
  const startOfWeek = snapDateToWeekStart(cur, AppState.parametres?.['1er_jour_semaine']);

  const dayNames =
    startDay === 1
      ? ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
      : ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const todayStr = getTodayISO();

  const endOfWeek = new Date(
    startOfWeek.getFullYear(),
    startOfWeek.getMonth(),
    startOfWeek.getDate() + 6
  );
  const weekVirtuals = generateVirtualRecurrences(AppState.elements, startOfWeek, endOfWeek);
  const allElements = applyUnifiedFilters([...AppState.elements, ...weekVirtuals]);
  const calBuckets = precomputeCalendarDateBucketsLocal(allElements, AppState.elements);
  const weekLeafKeySet = new Set<string>();

  const viewport = document.getElementById('cal-weekly-viewport');
  const maxElementsPerDay = normalizeMaxElementsPerDayValue(
    AppState.parametres?.nb_max_elements_jour,
    5
  );
  let maxElementsInWeek = 1;
  let html = '';

  for (let i = 0; i < 7; i++) {
    const dayDate = new Date(
      startOfWeek.getFullYear(),
      startOfWeek.getMonth(),
      startOfWeek.getDate() + i
    );
    const dateStr = formatDateISO(dayDate);
    const dateFR = formatDateFR(dateStr);
    const isToday = dateStr === todayStr;
    const dayTree = getCalendarCellTreeLocal(allElements, dateStr, calBuckets);
    const visibleDayRows = countVisibleCalendarChipRows(dayTree, dateStr);
    if (visibleDayRows > maxElementsInWeek) {
      maxElementsInWeek = visibleDayRows;
    }

    const dayLeafKeys = collectActiveLeafElementKeysFromTreeLocal(dayTree);
    dayLeafKeys.forEach((k) => weekLeafKeySet.add(k));
    const activeDayCount = dayLeafKeys.size;
    const isOverloaded = activeDayCount > maxElementsPerDay;

    html += `
            <div class="weekly-col ${isToday ? 'is-today' : ''}" data-date="${dateStr}" title="Cliquer pour afficher la journée du ${dateFR}">
              <div class="weekly-header" data-date="${dateStr}">
                <div class="weekly-day-name">${dayNames[i]}</div>
                <div class="weekly-day-meta">
                  <span class="weekly-day-number">${dayDate.getDate()}</span>
                  <span class="cal-day-element-count ${isOverloaded ? 'is-overloaded' : ''}"${isOverloaded ? ` title="Nombre d'éléments supérieur au maximum configuré (${maxElementsPerDay})"` : ''}>(${activeDayCount})</span>
                  <span class="weekly-day-arrow">↗</span>
                </div>
              </div>
              <div class="weekly-col-elements-scroll">
                ${dayTree.length === 0 ? '<div style="font-size: 10px; color: var(--color-text-subtle); text-align: center; padding: 10px 0;">Aucun élément</div>' : ''}
                ${dayTree
                  .map((node) =>
                    renderCalendarChipTreeNodeHtml(
                      node,
                      dateStr,
                      todayStr,
                      true,
                      calBuckets.hierarchyIndex
                    )
                  )
                  .join('')}
              </div>
            </div>
          `;
  }

  const visibleWeekCount = weekLeafKeySet.size;
  AppState.lastVisibleCount = visibleWeekCount;
  const weeklyTitleEl = document.getElementById('cal-weekly-title');
  if (weeklyTitleEl) {
    const startIso = formatDateISO(startOfWeek);
    const startLabel = formatDateShortYearFR(startOfWeek);
    if (weeklyTitleEl.querySelector('.view-header-inline-editor')) {
      const countEl = weeklyTitleEl.querySelector<HTMLElement>('.view-header-count');
      if (countEl) countEl.textContent = `(${visibleWeekCount})`;
    } else {
      weeklyTitleEl.innerHTML = `<span class="view-header-prefix">Du</span> <button type="button" class="view-editable-date-trigger" data-editable-view="weekly" data-iso="${escapeHtml(startIso)}" title="Cliquer pour modifier la date de début de semaine" aria-label="Modifier la date de début de semaine (${escapeHtml(startLabel)})">${escapeHtml(startLabel)}</button> <span class="view-header-count">(${visibleWeekCount})</span>`;
    }
  }

  if (viewport) {
    const weeklyRowStep = getElementFrameHeightMetricsLocal(
      AppState.parametres?.element_frame_height
    ).weeklyRowStep;
    const dynamicHeight = Math.max(150, 62 + maxElementsInWeek * weeklyRowStep);
    viewport.style.setProperty('--weekly-dynamic-height', `${dynamicHeight}px`);
  }

  container.innerHTML = html;

  bindCalendarChipTreeEvents(container, weekVirtuals, renderCalendarWeeklyView);

  bindLongPressElementDrag({
    rootEl: container,
    itemSelector: '.cal-element-chip',
    reorderTargetSelector: '.cal-element-chip',
    dateTargetSelector: '.weekly-col[data-date]',
    detachSubElementOnDateDrop: true,
    onReorder: (draggedKey, targetKey, position) => {
      reorderMixedElementsUI(allElements, draggedKey, targetKey, position);
    },
    onDropDate: (tid, targetDate, _isVirt, elementKey) => {
      moveElementToDateUI(tid, targetDate, elementKey, allElements);
    },
    onHierarchyDrop: (dragInfo, dropSpec) => {
      handleHierarchyDropUI(dragInfo, dropSpec, allElements, {
        preserveDate: dropSpec.mode === 'inside',
      });
    },
  });

  container.querySelectorAll<HTMLElement>('.weekly-col[data-date]').forEach((col) => {
    col.addEventListener('click', () => {
      if (isLongPressSuppressingClick()) return;
      const dateStr = col.dataset.date;
      if (!dateStr) return;
      const [y, m, dNum] = dateStr.split('-').map(Number);
      AppState.calDate = new Date(y, m - 1, dNum);
      if (AppState.parametres) AppState.parametres.dernier_mois = AppState.calDate.getMonth();
      AppState.activeView = 'cal_daily';
      const selectEl = document.getElementById('select-views') as HTMLSelectElement | null;
      if (selectEl) selectEl.value = 'cal_daily';
      renderActiveView();
    });
  });

  applyWeeklyZoomUI();
  updateSelectAllCheckbox();
}

/* ==========================================================================
   NAVIGATION DES CALENDRIERS & SÉLECTEUR DE VUES (`#select-views`)
   ========================================================================== */
let calendarNavigationBound = false;
export function bindCalendarNavigationButtons(): void {
  if (calendarNavigationBound || typeof document === 'undefined') return;
  calendarNavigationBound = true;

  const syncRememberedMonth = () => {
    if (AppState.parametres && AppState.calDate instanceof Date) {
      AppState.parametres.dernier_mois = AppState.calDate.getMonth();
    }
  };

  const selectViews = document.getElementById('select-views') as HTMLSelectElement | null;
  if (selectViews) {
    selectViews.value = AppState.activeView;
    selectViews.addEventListener('change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      if (!v) return;
      resetAllListAndDailyExpandedCards();
      AppState.activeView = v;
      renderActiveView();
    });
  }

  document.getElementById('btn-month-prev')?.addEventListener('click', () => {
    const d = AppState.calDate;
    AppState.calDate = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    syncRememberedMonth();
    renderActiveView();
  });
  document.getElementById('btn-month-next')?.addEventListener('click', () => {
    const d = AppState.calDate;
    AppState.calDate = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    syncRememberedMonth();
    renderActiveView();
  });
  document.getElementById('btn-month-today')?.addEventListener('click', () => {
    AppState.calDate = getNowDateInActiveTimezone();
    syncRememberedMonth();
    renderActiveView();
  });

  document.getElementById('btn-year-prev')?.addEventListener('click', () => {
    const d = AppState.calDate;
    AppState.calDate = new Date(d.getFullYear() - 1, d.getMonth(), 1);
    syncRememberedMonth();
    renderActiveView();
  });
  document.getElementById('btn-year-next')?.addEventListener('click', () => {
    const d = AppState.calDate;
    AppState.calDate = new Date(d.getFullYear() + 1, d.getMonth(), 1);
    syncRememberedMonth();
    renderActiveView();
  });
  document.getElementById('btn-year-today')?.addEventListener('click', () => {
    AppState.calDate = getNowDateInActiveTimezone();
    syncRememberedMonth();
    renderActiveView();
  });

  document.getElementById('btn-week-prev')?.addEventListener('click', () => {
    const d = AppState.calDate;
    d.setDate(d.getDate() - 7);
    syncRememberedMonth();
    renderActiveView();
  });
  document.getElementById('btn-week-next')?.addEventListener('click', () => {
    const d = AppState.calDate;
    d.setDate(d.getDate() + 7);
    syncRememberedMonth();
    renderActiveView();
  });
  document.getElementById('btn-week-today')?.addEventListener('click', () => {
    AppState.calDate = getNowDateInActiveTimezone();
    syncRememberedMonth();
    renderActiveView();
  });

  document.getElementById('btn-day-prev')?.addEventListener('click', () => {
    resetAllListAndDailyExpandedCards();
    const d = AppState.calDate;
    d.setDate(d.getDate() - 1);
    syncRememberedMonth();
    renderActiveView();
  });
  document.getElementById('btn-day-next')?.addEventListener('click', () => {
    resetAllListAndDailyExpandedCards();
    const d = AppState.calDate;
    d.setDate(d.getDate() + 1);
    syncRememberedMonth();
    renderActiveView();
  });
  document.getElementById('btn-day-today')?.addEventListener('click', () => {
    resetAllListAndDailyExpandedCards();
    AppState.calDate = getNowDateInActiveTimezone();
    syncRememberedMonth();
    renderActiveView();
  });

  bindEditableViewHeaderDates(syncRememberedMonth);
}

const FR_HEADER_MONTH_NAMES = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
] as const;

function openInlineHeaderDateEditor(
  triggerBtn: HTMLButtonElement,
  syncRememberedMonth: () => void
): void {
  if (typeof document === 'undefined') return;
  const parentTitle = triggerBtn.parentElement;
  if (!parentTitle || parentTitle.querySelector('.view-header-inline-editor')) return;

  const mode = triggerBtn.dataset.editableView as 'daily' | 'weekly' | 'monthly' | 'annual' | undefined;
  if (!mode) return;

  const initialCalDate = new Date(
    AppState.calDate.getFullYear(),
    AppState.calDate.getMonth(),
    AppState.calDate.getDate()
  );

  const editorWrap = document.createElement('span');
  editorWrap.className = 'view-header-inline-editor';
  for (const evtName of ['pointerdown', 'mousedown', 'touchstart', 'click', 'dragstart']) {
    editorWrap.addEventListener(evtName, (ev) => {
      ev.stopPropagation();
    });
  }

  let isFinished = false;
  let isCancelled = false;

  const applyDateAndRefresh = (nextDate: Date) => {
    if (isFinished || isCancelled) return;
    if (mode === 'daily') {
      resetAllListAndDailyExpandedCards();
    }
    AppState.calDate = nextDate;
    syncRememberedMonth();
    renderActiveView();
  };

  const finalizeEditor = (cancel: boolean, commitPendingFn?: () => void) => {
    if (isFinished) return;
    isCancelled = cancel;
    if (!cancel && commitPendingFn) {
      commitPendingFn();
    }
    isFinished = true;
    editorWrap.remove();
    triggerBtn.hidden = false;
    triggerBtn.style.display = '';
    if (cancel) {
      if (mode === 'daily') {
        resetAllListAndDailyExpandedCards();
      }
      AppState.calDate = initialCalDate;
      syncRememberedMonth();
    }
    renderActiveView();
    const refreshedTrigger = parentTitle.querySelector<HTMLButtonElement>('.view-editable-date-trigger');
    refreshedTrigger?.focus?.();
  };

  let commitPendingFn: (() => void) | undefined;
  let primaryInput: HTMLElement | null = null;

  if (mode === 'daily' || mode === 'weekly') {
    const initialIso = triggerBtn.dataset.iso || formatDateISO(AppState.calDate);
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.className = 'view-header-date-input';
    dateInput.min = '1900-01-01';
    dateInput.max = '2199-12-31';
    dateInput.value = initialIso;
    dateInput.setAttribute(
      'aria-label',
      mode === 'weekly' ? 'Date de début de semaine' : 'Date de la journée'
    );

    const resolveDateFromValue = (): Date | null => {
      const parsed = parseEditableDayInput(dateInput.value);
      if (!parsed) return null;
      const rawDate = new Date(parsed.y, parsed.m - 1, parsed.d);
      return mode === 'weekly'
        ? snapDateToWeekStart(rawDate, AppState.parametres?.['1er_jour_semaine'])
        : rawDate;
    };

    const syncLive = () => {
      const targetDate = resolveDateFromValue();
      if (targetDate) {
        applyDateAndRefresh(targetDate);
      }
    };

    commitPendingFn = () => {
      const targetDate = resolveDateFromValue();
      if (targetDate) {
        if (mode === 'daily') {
          resetAllListAndDailyExpandedCards();
        }
        AppState.calDate = targetDate;
        syncRememberedMonth();
      }
    };

    dateInput.addEventListener('input', syncLive);
    dateInput.addEventListener('change', syncLive);
    editorWrap.appendChild(dateInput);
    primaryInput = dateInput;
  } else if (mode === 'monthly') {
    const curYear = Number(triggerBtn.dataset.year) || AppState.calDate.getFullYear();
    const curMonthIdx = (Number(triggerBtn.dataset.month) || AppState.calDate.getMonth() + 1) - 1;

    const monthSelect = document.createElement('select');
    monthSelect.className = 'view-header-month-select';
    monthSelect.setAttribute('aria-label', 'Mois');
    FR_HEADER_MONTH_NAMES.forEach((mName, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx + 1);
      opt.textContent = mName;
      if (idx === curMonthIdx) opt.selected = true;
      monthSelect.appendChild(opt);
    });

    const yearInput = document.createElement('input');
    yearInput.type = 'text';
    yearInput.inputMode = 'numeric';
    yearInput.maxLength = 4;
    yearInput.className = 'view-header-year-input';
    yearInput.value = formatTwoDigitYear(curYear);
    yearInput.setAttribute('aria-label', 'Année (2 ou 4 chiffres)');

    const resolveMonthYear = (allowTwoDigitYear: boolean): Date | null => {
      const m = Number(monthSelect.value);
      if (!Number.isFinite(m) || m < 1 || m > 12) return null;
      const y = parseEditableYearInput(yearInput.value, allowTwoDigitYear);
      if (y === null) return null;
      return new Date(y, m - 1, 1);
    };

    monthSelect.addEventListener('change', () => {
      const next = resolveMonthYear(true) ?? new Date(AppState.calDate.getFullYear(), Number(monthSelect.value) - 1, 1);
      applyDateAndRefresh(next);
    });

    yearInput.addEventListener('input', () => {
      const trimmed = yearInput.value.trim();
      if (trimmed.length === 2 || trimmed.length === 4) {
        const next = resolveMonthYear(true);
        if (next) applyDateAndRefresh(next);
      }
    });

    yearInput.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        const curY = parseEditableYearInput(yearInput.value, true) ?? AppState.calDate.getFullYear();
        const nextY = Math.max(1900, Math.min(2199, curY + (ev.key === 'ArrowUp' ? 1 : -1)));
        yearInput.value = yearInput.value.trim().length === 4 ? String(nextY) : formatTwoDigitYear(nextY);
        applyDateAndRefresh(new Date(nextY, Number(monthSelect.value) - 1, 1));
      }
    });

    commitPendingFn = () => {
      const next = resolveMonthYear(true);
      if (next) {
        AppState.calDate = next;
        syncRememberedMonth();
      }
    };

    editorWrap.appendChild(monthSelect);
    editorWrap.appendChild(yearInput);
    primaryInput = monthSelect;
  } else if (mode === 'annual') {
    const curYear = Number(triggerBtn.dataset.year) || AppState.calDate.getFullYear();
    const yearInput = document.createElement('input');
    yearInput.type = 'number';
    yearInput.min = '1900';
    yearInput.max = '2199';
    yearInput.step = '1';
    yearInput.inputMode = 'numeric';
    yearInput.className = 'view-header-year-input is-four-digit';
    yearInput.value = String(curYear);
    yearInput.setAttribute('aria-label', 'Année (4 chiffres)');

    yearInput.addEventListener('input', () => {
      const parsedYear = parseEditableYearInput(yearInput.value, false);
      if (parsedYear !== null) {
        applyDateAndRefresh(new Date(parsedYear, AppState.calDate.getMonth(), 1));
      }
    });

    yearInput.addEventListener('change', () => {
      const parsedYear = parseEditableYearInput(yearInput.value, true);
      if (parsedYear !== null) {
        applyDateAndRefresh(new Date(parsedYear, AppState.calDate.getMonth(), 1));
      }
    });

    commitPendingFn = () => {
      const parsedYear = parseEditableYearInput(yearInput.value, true);
      if (parsedYear !== null) {
        AppState.calDate = new Date(parsedYear, AppState.calDate.getMonth(), 1);
        syncRememberedMonth();
      }
    };

    editorWrap.appendChild(yearInput);
    primaryInput = yearInput;
  }

  editorWrap.addEventListener('keydown', (ev: KeyboardEvent) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') {
      ev.preventDefault();
      finalizeEditor(true);
      return;
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      finalizeEditor(false, commitPendingFn);
    }
  });

  editorWrap.addEventListener('focusout', () => {
    setTimeout(() => {
      if (isFinished || isCancelled) return;
      if (typeof document !== 'undefined' && editorWrap.contains(document.activeElement)) {
        return;
      }
      finalizeEditor(false, commitPendingFn);
    }, 0);
  });

  triggerBtn.hidden = true;
  triggerBtn.style.display = 'none';
  parentTitle.insertBefore(editorWrap, triggerBtn);

  if (primaryInput) {
    primaryInput.focus();
    if ('select' in primaryInput && typeof (primaryInput as HTMLInputElement).select === 'function' && mode === 'annual') {
      (primaryInput as HTMLInputElement).select();
    }
  }
}

function bindEditableViewHeaderDates(syncRememberedMonth: () => void): void {
  for (const id of ['cal-daily-title', 'cal-weekly-title', 'cal-monthly-title', 'cal-annual-title']) {
    const host = document.getElementById(id);
    if (!host || host.dataset.editableDateBound === '1') continue;
    host.dataset.editableDateBound = '1';
    host.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('.view-editable-date-trigger');
      if (!btn || !host.contains(btn)) return;
      ev.stopPropagation();
      openInlineHeaderDateEditor(btn, syncRememberedMonth);
    });
  }
}

registerUiCoreCallbacks({
  renderCalendarMonthlyView,
  renderCalendarAnnualView,
  renderCalendarWeeklyView,
});
