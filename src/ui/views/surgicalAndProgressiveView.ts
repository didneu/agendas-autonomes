/**
 * @file src/ui/views/surgicalAndProgressiveView.ts
 * @description Proposition 13 — Rafraîchissement chirurgical d'une seule carte d'élément à l'écran
 * (lors des actions unitaires : édition de champs sans changement de position, bascule d'état,
 * ouverture/fermeture des détails `+`/`－`) et rendu progressif par tranches pour les très grands agendas
 * dans le Carnet de Route (`#element-list-items`), avec pause énergétique automatique en arrière-plan.
 */

import {
  PROGRESSIVE_RENDER_ROOT_THRESHOLD,
  INITIAL_PROGRESSIVE_CHUNK_SIZE,
  NEXT_PROGRESSIVE_CHUNK_SIZE,
  canApplySurgicalCardPatch,
  computeProgressiveRootSlices,
  formatElementDisplayTitle,
  normalizeHexColor,
  shouldSuppressElementClickForTextSelection,
  type AgendaElement,
  type ElementsHierarchyIndex,
} from '../../logic.ts';

import { appPowerGovernor } from '../../storageEngine.ts';

import {
  AppState,
  areCompletedElementsDisplayedLocal,
  createElementsHierarchyIndexLocal,
  escapeHtml,
  formatDateFR,
  formatPersonName,
  getActiveDescendantIdsLocal,
  getElementCategoriesMeta,
  getElementIntraDayKey,
  getElementRecurrenceLabelLocal,
  getElementRefItem,
  getElementStatusCode,
  getFormattedElementTitleLocal,
  getSubElementCompletionRatioLocal,
  getSubElementCountsLocal,
  getTodayISO,
  getUiCoreCallbacks,
  isCompletedFilterActiveLocal,
  isEtatsModuleEnabledLocal,
  isListCardExpanded,
  isLongPressSuppressingClick,
  normalizeMediaListLocal,
  resolveEffectiveRealIdLocal,
  setListCardExpanded,
  showToast,
  validateParentTransitionLocal,
} from '../core/appStateStore.ts';
import { clayIconSvg } from '../core/clay3dIcons.ts';

import { saveStateToStorage } from '../core/persistenceAndSyncUi.ts';

import {
  getElementCriterionVisuals,
  getPriorityMeta,
} from '../core/themeAndTypographyUi.ts';

import {
  isFilterOrSearchActiveLocal,
  updateCounters,
} from './headerController.ts';

export interface ListAndDailySurgicalHostHooks {
  renderCategoryBadgeHtml: (element: AgendaElement | null | undefined) => string;
  renderChevronSvgHtml: () => string;
  getSubElementAccordionKey: (element: AgendaElement | null | undefined, contextPrefix?: string) => string;
  setupSubElementCollapseButton: (
    btn: HTMLElement | null,
    reRenderFn: () => void,
    options?: { rootGridEl?: HTMLElement | null }
  ) => void;
  moveElementOrderStep: (elementKey: string, delta: number, siblingList: AgendaElement[]) => void;
  isElementDragActive: () => boolean;
  syncHeaderSuccinctTreeButtonUI: () => void;
  syncHeaderExpandCollapseToggleUI: () => void;
  updateSelectAllCheckbox: () => void;
  updateSelectionActionBar: () => void;
  rebindListContainerDnd: (
    listContainer: HTMLElement,
    rootTree: any[],
    filteredElements: AgendaElement[],
    virtualOccurrences: AgendaElement[]
  ) => void;
  renderFullListView: () => void;
  renderFullDailyView: () => void;
}

let registeredHostHooks: ListAndDailySurgicalHostHooks | null = null;

export function registerSurgicalViewHostHooks(hooks: ListAndDailySurgicalHostHooks): void {
  registeredHostHooks = hooks;
}

/* ==========================================================================
   GALERIE MÉDIAS & TITRE HIÉRARCHIQUE PARTAGÉS
   ========================================================================== */
export function buildExtendedMediaStripMarkup(element: AgendaElement | null | undefined): string {
  const medias = normalizeMediaListLocal(element?.medias, element?.photo);
  if (medias.length === 0 || !element) return '';
  return `
          <div class="element-extended-media-strip">
            ${medias
              .map(
                (m, idx) => `
              <button type="button" class="element-extended-media-item clickable-media-thumb" data-media-element-id="${element.id_element}" data-media-idx="${idx}" title="Cliquer pour agrandir le média ${idx + 1}" aria-label="Agrandir le média ${idx + 1}" style="padding: 0;">
                ${
                  m.kind === 'video'
                    ? `<video src="${escapeHtml(m.dataUrl)}" muted playsinline preload="metadata"></video><span class="media-video-badge">🎥</span>`
                    : `<img src="${escapeHtml(m.dataUrl)}" alt="Média ${idx + 1} de l'élément" />`
                }
              </button>
            `
              )
              .join('')}
          </div>
        `;
}

export function bindScopedExtendedMediaClicks(
  scopeEl: ParentNode | null,
  elementsPool?: AgendaElement[]
): void {
  if (!scopeEl) return;
  const cb = getUiCoreCallbacks();
  scopeEl.querySelectorAll<HTMLElement>('.element-extended-media-item').forEach((btn) => {
    if (btn.dataset.mediaBound === '1') return;
    btn.dataset.mediaBound = '1';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const tid = Number(btn.dataset.mediaElementId);
      const idx = Number(btn.dataset.mediaIdx) || 0;
      let found =
        (elementsPool || []).find((t) => t.id_element === tid) ||
        AppState.elements.find((t) => t.id_element === tid);
      if (!found && tid < 0) {
        const absId = Math.abs(tid);
        const parentId = Math.floor(absId / 100000) || Math.floor(absId / 10000);
        if (parentId > 0) {
          found = AppState.elements.find((t) => t.id_element === parentId);
        }
      }
      if (!found) return;
      const medias = normalizeMediaListLocal(found.medias, found.photo);
      if (medias.length > 0 && typeof cb.openMediaViewerModal === 'function') {
        cb.openMediaViewerModal(
          medias,
          idx,
          found.titre_element || `Élément #${found.id_element}`
        );
      }
    });
  });
}

export function buildElementTitleWithCounterMarkup(
  element: AgendaElement | null | undefined,
  isNew = false,
  elementsList: AgendaElement[] = AppState.elements,
  node: any = null,
  hierarchyIndex: any = null
): string {
  const cleanTitle = formatElementDisplayTitle(element).trim();
  let counts: { totalSubElements: number; activeSubElements: number };
  if (
    node &&
    typeof node.totalSubElementCount === 'number' &&
    typeof node.activeSubElementCount === 'number'
  ) {
    counts = {
      totalSubElements: node.totalSubElementCount,
      activeSubElements: node.activeSubElementCount,
    };
  } else if (hierarchyIndex?.leafCountsById) {
    const rid = resolveEffectiveRealIdLocal(element);
    const ratio = rid > 0 ? hierarchyIndex.leafCountsById.get(rid) : null;
    counts = ratio
      ? {
          totalSubElements: ratio.totalLeafSubElements,
          activeSubElements: ratio.activeLeafSubElements,
        }
      : {
          totalSubElements: 0,
          activeSubElements: 0,
        };
  } else {
    counts = element
      ? getSubElementCountsLocal(element, elementsList)
      : { totalSubElements: 0, activeSubElements: 0 };
  }
  const prefix = isNew ? '★ ' : '';
  if (counts.totalSubElements > 0 || (node && node.isBranch)) {
    const displayedCount =
      node && typeof node.displayedSubElementCount === 'number'
        ? node.displayedSubElementCount
        : areCompletedElementsDisplayedLocal()
          ? counts.totalSubElements
          : counts.activeSubElements;
    const completedLeafSubElements =
      node && typeof node.completedLeafSubElementCount === 'number'
        ? node.completedLeafSubElementCount
        : Math.max(0, counts.totalSubElements - counts.activeSubElements);
    const tip = `${displayedCount} sous-élément(s) feuille(s) affiché(s) — ${completedLeafSubElements} / ${counts.totalSubElements} sous-élément(s) terminé(s)`;
    return `${prefix}${escapeHtml(cleanTitle)} <span class="element-subelement-count" title="${escapeHtml(tip)}">(${displayedCount})</span>`;
  }
  return `${prefix}${escapeHtml(cleanTitle)}`;
}

export function renderElementEtatBadgeHtml(element: AgendaElement | null | undefined): string {
  if (!element || !isEtatsModuleEnabledLocal()) return '';
  const etatItem = getElementRefItem('etats', element);
  const etatLabel = String(etatItem?.nom || '').trim();
  if (!etatLabel) return '';
  const safeHex = normalizeHexColor(etatItem?.couleur, '#475569');
  return `<span class="badge-element-etat" style="--etat-accent: ${escapeHtml(safeHex)};"><strong>État :</strong> ${escapeHtml(etatLabel)}</span>`;
}

/* ==========================================================================
   GÉNÉRATION HTML D'UNE CARTE DU CARNET DE ROUTE & DE LA VUE JOURNALIÈRE
   ========================================================================== */
export function buildListCardNodeHtml(
  node: any,
  hierarchyIndex: ElementsHierarchyIndex | null,
  todayStr: string,
  options?: { omitSubtreeHtml?: boolean }
): string {
  const hooks = registeredHostHooks;
  const element: AgendaElement = node.element;
  const statusCode = getElementStatusCode(element);
  const isDone = statusCode === 'termine';
  const isNew = statusCode === 'nouveau';
  const isOverdue =
    !isDone &&
    statusCode !== 'supprime' &&
    Boolean(element.date_prevue) &&
    element.date_prevue < todayStr;
  const pMeta = getPriorityMeta(element, todayStr);
  const cardPrioClass = 'card-priority-' + pMeta.colorClass.replace('badge-', '');
  const respName = formatPersonName(element.id_responsable);
  const isVirtual = Boolean(element.isVirtualRecurrence);
  const elementKey = getElementIntraDayKey(element);
  const isExpanded = isListCardExpanded(element);
  const accKey = hooks ? hooks.getSubElementAccordionKey(element) : elementKey;
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const nodeKind: 'branch' | 'leaf' =
    node.nodeKind || (hasChildren || (node.totalSubElementCount || 0) > 0 ? 'branch' : 'leaf');
  const cVisuals = getElementCriterionVisuals(element, todayStr, nodeKind);
  const isSearchContextOnly = Boolean(node.isSearchContextAncestor && !node.isSearchDirectMatch);
  const titleColor = isSearchContextOnly ? 'var(--color-text-muted)' : cVisuals.titleColor;
  const isCustomColorMode = cVisuals.criterion !== 'priorites';
  const criterionClasses = isCustomColorMode
    ? cVisuals.hasCriterionColor
      ? `has-criterion-color${cVisuals.secondaryHexes.length >= 2 ? ' has-multi-criterion-stripe' : ''}`
      : 'is-criterion-neutral'
    : '';
  const criterionInlineVars =
    isCustomColorMode && cVisuals.hasCriterionColor
      ? `style="--element-criterion-accent: ${cVisuals.accentHex}; --element-criterion-stripe: ${cVisuals.stripeBackground};"`
      : '';
  const isFilterActive = isFilterOrSearchActiveLocal();
  const isSubExpanded =
    hasChildren &&
    (isFilterActive
      ? !AppState.filterCollapsedSubElements.has(accKey)
      : AppState.expandedSubElements.has(accKey));
  const dateFR = formatDateFR(element.date_prevue);
  const perLabel = getElementRecurrenceLabelLocal(element, true);
  const perLongLabel = getElementRecurrenceLabelLocal(element, false);
  const statLabel = getElementRefItem('statuts', element)?.nom || element.statut || 'Activé';
  const activeDescCount =
    !isVirtual && element.id_element > 0
      ? hierarchyIndex?.activeDescendantCountById
        ? hierarchyIndex.activeDescendantCountById.get(element.id_element) || 0
        : getActiveDescendantIdsLocal([element.id_element]).length
      : 0;
  const isHierarchyLocked = !isDone && activeDescCount > 0;
  const parentElementObj =
    isExpanded && !isVirtual && element.parentId
      ? hierarchyIndex?.byId
        ? hierarchyIndex.byId.get(element.parentId) || null
        : AppState.elements.find(
            (x) => !x.isVirtualRecurrence && x.id_element === element.parentId
          )
      : null;
  const subRatio =
    isExpanded && !isVirtual && element.id_element > 0
      ? typeof node.totalSubElementCount === 'number'
        ? {
            completedLeafSubElements:
              typeof node.completedLeafSubElementCount === 'number'
                ? node.completedLeafSubElementCount
                : Math.max(0, node.totalSubElementCount - (node.activeSubElementCount || 0)),
            totalLeafSubElements: node.totalSubElementCount,
          }
        : getSubElementCompletionRatioLocal(element)
      : { completedLeafSubElements: 0, totalLeafSubElements: 0 };
  const checkTitle = isHierarchyLocked
    ? `🔒 Action verrouillée : ${activeDescCount} sous-élément(s) actif(s) à terminer ou supprimer d'abord`
    : isDone
      ? 'Marquer actif'
      : 'Marquer terminé';

  const catBadgesHtml = isExpanded && hooks ? hooks.renderCategoryBadgeHtml(element) : '';
  const chevronSvg = hooks ? hooks.renderChevronSvgHtml() : '▸';
  const mediaStripHtml = isExpanded ? buildExtendedMediaStripMarkup(element) : '';
  const hasDetailedContent = Boolean(mediaStripHtml || element.desc || element.notes);

  const searchMatchClass = isSearchContextOnly ? 'is-search-context-ancestor' : '';
  const searchMatchAttr = node.isSearchDirectMatch
    ? ' data-search-match="direct"'
    : isSearchContextOnly
      ? ' data-search-match="ancestor"'
      : '';

  return `
            <div class="element-card ${cardPrioClass} ${criterionClasses} ${nodeKind === 'branch' ? 'is-branch-element' : 'is-leaf-element'} ${isExpanded ? 'is-card-expanded' : ''} ${isDone ? 'is-completed' : ''} ${isNew ? 'is-nouveau' : ''} ${isOverdue ? 'is-overdue' : ''} ${isVirtual ? 'is-virtual-recurrence' : ''} ${node.depth > 0 ? 'is-subelement' : ''} ${searchMatchClass}" data-element-id="${element.id_element}" data-element-key="${escapeHtml(elementKey)}" data-element-date="${escapeHtml(element.date_prevue || '')}" data-is-virtual="${isVirtual ? '1' : '0'}" data-parent-id="${element.parentId || ''}" data-subelement-depth="${node.depth}" data-tree-kind="${nodeKind}"${searchMatchAttr} ${criterionInlineVars}>
              ${
                isExpanded
                  ? `
                <div class="element-actions element-actions-row" role="toolbar" aria-label="Actions de ${escapeHtml(element.titre_element)}">
                  <button type="button" class="btn btn-secondary btn-sm btn-move-order btn-move-up" data-btn-icon-only="1" data-key="${escapeHtml(elementKey)}" title="Monter" aria-label="Monter ${escapeHtml(element.titre_element)}">${clayIconSvg('35B', { size: 18 })}</button>
                  <button type="button" class="btn btn-secondary btn-sm btn-move-order btn-move-down" data-btn-icon-only="1" data-key="${escapeHtml(elementKey)}" title="Descendre" aria-label="Descendre ${escapeHtml(element.titre_element)}">${clayIconSvg('36B', { size: 18 })}</button>
                  ${
                    !isVirtual
                      ? `
                    <button type="button" class="btn btn-secondary btn-sm btn-add-subelement" data-btn-icon-only="1" data-id="${element.id_element}" title="Ajouter un sous-élément" aria-label="Ajouter un sous-élément à ${escapeHtml(element.titre_element)}">${clayIconSvg('37B', { size: 18 })}</button>
                    <button type="button" class="btn btn-secondary btn-sm btn-edit-element" data-btn-icon-only="1" data-id="${element.id_element}" title="Modifier" aria-label="Modifier ${escapeHtml(element.titre_element)}">${clayIconSvg('5B', { size: 18 })}</button>
                    <button type="button" class="btn btn-secondary btn-sm btn-transfer-element-inline" data-btn-icon-only="1" data-id="${element.id_element}" title="Dupliquer, copier ou déplacer" aria-label="Dupliquer, copier ou déplacer ${escapeHtml(element.titre_element)}">${clayIconSvg('38B', { size: 18 })}</button>
                    <button type="button" class="btn btn-secondary btn-sm btn-trash-icon btn-delete-element-inline" data-btn-icon-only="1" data-id="${element.id_element}" title="Supprimer" aria-label="Supprimer ${escapeHtml(element.titre_element)}">${clayIconSvg('43B', { className: 'trash-icon-svg', size: 18 })}</button>
                  `
                      : `
                    <button type="button" class="btn btn-secondary btn-sm btn-edit-element" data-has-label="1" data-id="${element.parent_element_id}" title="Modifier la règle" aria-label="Modifier la règle">${clayIconSvg('5B')} Règle</button>
                  `
                  }
                </div>
              `
                  : ''
              }

              <div class="element-row-top">
                ${element.date_prevue ? `<span class="element-col-date ${isOverdue ? 'overdue' : ''}" title="Date prévue">${escapeHtml(dateFR)}</span>` : ''}
                <span class="drag-handle" data-drag-handle="1" title="${isVirtual ? 'Glisser pour déplacer cette occurrence' : AppState.allowDndNesting ? 'Glisser pour déplacer ou imbriquer en sous-élément' : 'Glisser pour réordonner cet élément (imbrication désactivée)'}" aria-hidden="true">⋮⋮</span>
                ${
                  hasChildren
                    ? `
                  <button type="button" class="btn-subelement-collapse" data-accordion-key="${escapeHtml(accKey)}" data-element-id="${element.id_element}" data-parent-id="${element.parent_element_id || ''}" data-date-context="" aria-expanded="${isSubExpanded ? 'true' : 'false'}" title="${isSubExpanded ? 'Replier les sous-éléments (double-clic : tout déplier)' : 'Déplier les sous-éléments (double-clic : tout déplier)'}" aria-label="${isSubExpanded ? 'Replier' : 'Déplier'} les sous-éléments de ${escapeHtml(element.titre_element)}">${chevronSvg}</button>
                `
                    : ''
                }
                ${
                  !isVirtual && !isHierarchyLocked
                    ? `<input type="checkbox" class="element-check-complete" data-id="${element.id_element}" ${isDone ? 'checked' : ''} title="${escapeHtml(checkTitle)}" aria-label="${escapeHtml(checkTitle)} — ${escapeHtml(element.titre_element)}" />`
                    : ''
                }
                <span class="element-title-dynamic ${isDone ? 'is-element-completed' : ''} ${isVirtual ? 'is-element-recurrence' : ''} ${isNew ? 'is-element-nouveau' : ''}" data-key="${escapeHtml(elementKey)}" role="button" tabindex="0" aria-expanded="${isExpanded ? 'true' : 'false'}" title="${isExpanded ? 'Cliquer pour replier les détails de cet élément' : 'Cliquer pour développer les détails de cet élément'}" style="color: ${titleColor} !important; ${isDone ? 'text-decoration: line-through;' : ''}">${buildElementTitleWithCounterMarkup(element, isNew, AppState.elements, node, hierarchyIndex)}</span>
                ${
                  !isVirtual
                    ? `
                  <input type="checkbox" class="element-check-custom-select" data-id="${element.id_element}" ${element.selection ? 'checked' : ''} title="Sélectionner cet élément" aria-label="Sélectionner ${escapeHtml(element.titre_element)}" style="margin-left: auto; flex-shrink: 0;" />
                `
                    : ''
                }
              </div>

              ${
                isExpanded
                  ? `
                <div class="element-row-bottom element-second-line">
                  ${renderElementEtatBadgeHtml(element)}
                  <span class="badge-element-status"><strong>Statut :</strong> ${escapeHtml(statLabel)}</span>
                  <span class="badge-priority ${pMeta.colorClass}" ${pMeta.customStyle ? `style="${pMeta.customStyle}"` : ''}>${escapeHtml(pMeta.label)}</span>
                  <span class="element-col-period" title="${escapeHtml(perLongLabel)}">${escapeHtml(perLabel)}</span>
                  ${isVirtual ? '<span class="badge-virtual-occ">Occurrence</span>' : ''}
                  ${catBadgesHtml}
                  <span class="badge-element-meta"><strong>Durée :</strong> ${element.duree_reelle || 0}m / ${element.duree_prevue || 0}m</span>
                  <span class="badge-element-meta"><strong>Responsable :</strong> ${escapeHtml(respName)}</span>
                  ${element.id_demandeur ? `<span class="badge-element-meta"><strong>Demandeur :</strong> ${escapeHtml(formatPersonName(element.id_demandeur))}</span>` : ''}
                  ${element.id_executant ? `<span class="badge-element-meta"><strong>Exécutant :</strong> ${escapeHtml(formatPersonName(element.id_executant))}</span>` : ''}
                  ${element.id_fournisseur ? `<span class="badge-element-meta"><strong>Fournisseur :</strong> ${escapeHtml(formatPersonName(element.id_fournisseur))}</span>` : ''}
                  ${element.id_sous_traitant ? `<span class="badge-element-meta"><strong>Sous-traitant :</strong> ${escapeHtml(formatPersonName(element.id_sous_traitant))}</span>` : ''}
                  ${parentElementObj ? `<span class="badge-element-meta"><strong>Élément parent :</strong> ${escapeHtml(getFormattedElementTitleLocal(parentElementObj, AppState.elements, null, hierarchyIndex))}</span>` : ''}
                  ${subRatio.totalLeafSubElements > 0 ? `<span class="badge-element-meta"><strong>Sous-éléments :</strong> ${subRatio.completedLeafSubElements} / ${subRatio.totalLeafSubElements} sous-éléments terminés</span>` : ''}
                </div>

                <div class="element-extended-row">
                  ${mediaStripHtml}
                  ${element.desc ? `<div class="element-col-desc">${escapeHtml(element.desc)}</div>` : ''}
                  ${element.notes ? `<div class="element-col-notes"><strong>Notes :</strong> ${escapeHtml(element.notes)}</div>` : ''}
                  ${!hasDetailedContent ? '<div class="element-col-empty-detail">Aucune description ni note renseignée.</div>' : ''}
                </div>
              `
                  : ''
              }

              ${
                !options?.omitSubtreeHtml && isSubExpanded
                  ? `
                <div class="element-subelements-accordion" role="group" aria-label="Sous-éléments de ${escapeHtml(element.titre_element)}">
                  ${node.children.map((childNode: any) => buildListCardNodeHtml(childNode, hierarchyIndex, todayStr)).join('')}
                </div>
              `
                  : ''
              }
            </div>
          `;
}

/* ==========================================================================
   LIAISON CIBLÉE DES ÉCOUTEURS D'UN SOUS-ARBRE OU D'UNE CARTE UNIQUE
   ========================================================================== */
let activeRootTreeSnapshot: any[] = [];
let activeVirtualOccurrencesSnapshot: AgendaElement[] = [];

function findNodeInTreeByElementKey(nodes: any[], elementKey: string): any | null {
  for (const n of nodes || []) {
    if (!n?.element) continue;
    if (getElementIntraDayKey(n.element) === elementKey) return n;
    if (Array.isArray(n.children) && n.children.length > 0) {
      const found = findNodeInTreeByElementKey(n.children, elementKey);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Remplace chirurgicalement une carte `.element-card` existante dans `#element-list-items`
 * en préservant son accordéon de sous-éléments déjà montés dans le DOM (zéro re-rendu des frères/descendants).
 */
export function replaceListCardElementShellInDom(
  existingCard: HTMLElement,
  node: any,
  hierarchyIndex: ElementsHierarchyIndex | null,
  todayStr: string
): HTMLElement | null {
  if (typeof document === 'undefined' || !existingCard.parentNode) return null;
  const existingSubAccordion = existingCard.querySelector<HTMLElement>(
    ':scope > .element-subelements-accordion'
  );
  const temp = document.createElement('div');
  temp.innerHTML = buildListCardNodeHtml(node, hierarchyIndex, todayStr, {
    omitSubtreeHtml: Boolean(existingSubAccordion),
  }).trim();
  const nextCard = temp.firstElementChild as HTMLElement | null;
  if (!nextCard) return null;

  if (existingSubAccordion) {
    nextCard.appendChild(existingSubAccordion);
  }
  existingCard.replaceWith(nextCard);
  bindListCardsSubtreeInteractions(nextCard, { ownCardOnly: Boolean(existingSubAccordion) });
  return nextCard;
}

export function bindListCardsSubtreeInteractions(
  scopeRoot: ParentNode,
  options?: { ownCardOnly?: boolean }
): void {
  const hooks = registeredHostHooks;
  const cb = getUiCoreCallbacks();
  if (!hooks) return;

  const isInsideNestedChildAccordion = (el: Element): boolean => {
    if (!options?.ownCardOnly || !(scopeRoot instanceof HTMLElement)) return false;
    const subAcc = scopeRoot.querySelector(':scope > .element-subelements-accordion');
    return Boolean(subAcc && subAcc.contains(el));
  };

  const queryScoped = <T extends HTMLElement>(selector: string): T[] => {
    const matches = Array.from(scopeRoot.querySelectorAll<T>(selector));
    if (scopeRoot instanceof HTMLElement && scopeRoot.matches(selector)) {
      matches.unshift(scopeRoot as unknown as T);
    }
    return matches.filter((el) => !isInsideNestedChildAccordion(el));
  };

  queryScoped<HTMLElement>('.btn-subelement-collapse').forEach((btn) => {
    if (btn.dataset.surgicalBound === '1') return;
    btn.dataset.surgicalBound = '1';
    hooks.setupSubElementCollapseButton(btn, hooks.renderFullListView);
  });

  queryScoped<HTMLElement>('.element-row-top .element-title-dynamic').forEach((titleEl) => {
    if (titleEl.dataset.surgicalBound === '1') return;
    titleEl.dataset.surgicalBound = '1';
    bindElementTitleExpandToggle(titleEl, {
      isDragActive: () => hooks.isElementDragActive(),
      onToggle: (isKeyboard) => {
        const cardEl = titleEl.closest<HTMLElement>('.element-card');
        const key = titleEl.dataset.key || cardEl?.dataset.elementKey || '';
        const tid = Number(cardEl?.dataset.elementId || 0);
        if (!key && !tid) return;
        const treeNode = key ? findNodeInTreeByElementKey(activeRootTreeSnapshot, key) : null;
        const targetElement: AgendaElement | undefined =
          treeNode?.element ||
          activeVirtualOccurrencesSnapshot.find((v) => getElementIntraDayKey(v) === key) ||
          AppState.elements.find((x) => !x.isVirtualRecurrence && x.id_element === tid);
        if (targetElement) {
          const nextExpanded = !isListCardExpanded(targetElement);
          setListCardExpanded(targetElement, nextExpanded);
        } else {
          const willOpen = !AppState.expandedListControls.has(key);
          if (willOpen) {
            if (key) AppState.expandedListControls.add(key);
            if (tid > 0) AppState.expandedElements.add(tid);
          } else {
            if (key) AppState.expandedListControls.delete(key);
            if (tid > 0) AppState.expandedElements.delete(tid);
          }
        }
        if (cardEl && treeNode) {
          const hierarchyIndex = createElementsHierarchyIndexLocal(AppState.elements);
          const nextCard = replaceListCardElementShellInDom(
            cardEl,
            treeNode,
            hierarchyIndex,
            getTodayISO()
          );
          if (isKeyboard) {
            nextCard
              ?.querySelector<HTMLElement>(':scope > .element-row-top .element-title-dynamic')
              ?.focus({ preventScroll: true });
          }
        } else {
          hooks.renderFullListView();
        }
        hooks.syncHeaderSuccinctTreeButtonUI();
        hooks.syncHeaderExpandCollapseToggleUI();
      },
    });
  });

  queryScoped<HTMLInputElement>('.element-check-custom-select').forEach((el) => {
    if (el.dataset.surgicalBound === '1') return;
    el.dataset.surgicalBound = '1';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
    });
    el.addEventListener('change', (e) => {
      e.stopPropagation();
      const target = e.target as HTMLInputElement;
      const tid = Number(target.dataset.id);
      const element = AppState.elements.find((t) => t.id_element === tid);
      if (element) {
        element.selection = target.checked;
        void saveStateToStorage();
        hooks.updateSelectAllCheckbox();
        cb.updateFilterModalCounts?.();
        hooks.updateSelectionActionBar();
      }
    });
  });

  const getSiblingListForCard = (btnEl: HTMLElement): AgendaElement[] => {
    const card = btnEl.closest<HTMLElement>('.element-card');
    const pid = Number(card?.dataset.parentId || 0);
    if (pid > 0 && typeof cb.sortElements === 'function') {
      return cb.sortElements(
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
    return activeRootTreeSnapshot.map((n) => n.element);
  };

  queryScoped<HTMLElement>('.btn-move-up').forEach((el) => {
    if (el.dataset.surgicalBound === '1') return;
    el.dataset.surgicalBound = '1';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      hooks.moveElementOrderStep(el.dataset.key || '', -1, getSiblingListForCard(el));
    });
  });

  queryScoped<HTMLElement>('.btn-move-down').forEach((el) => {
    if (el.dataset.surgicalBound === '1') return;
    el.dataset.surgicalBound = '1';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      hooks.moveElementOrderStep(el.dataset.key || '', 1, getSiblingListForCard(el));
    });
  });

  queryScoped<HTMLInputElement>('.element-check-complete').forEach((el) => {
    if (el.dataset.surgicalBound === '1') return;
    el.dataset.surgicalBound = '1';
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

  queryScoped<HTMLElement>('.btn-add-subelement').forEach((el) => {
    if (el.dataset.surgicalBound === '1') return;
    el.dataset.surgicalBound = '1';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const btn = e.currentTarget as HTMLElement;
      const parentId = Number(btn.dataset.id);
      const parentElement = AppState.elements.find((x) => x.id_element === parentId);
      if (parentId > 0) {
        cb.openElementModal?.(null, parentElement?.date_prevue || getTodayISO(), parentId);
      }
    });
  });

  queryScoped<HTMLElement>('.btn-edit-element').forEach((el) => {
    if (el.dataset.surgicalBound === '1') return;
    el.dataset.surgicalBound = '1';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const tid = Number((e.currentTarget as HTMLElement).dataset.id);
      cb.openElementModal?.(tid);
    });
  });

  queryScoped<HTMLElement>('.btn-transfer-element-inline').forEach((el) => {
    if (el.dataset.surgicalBound === '1') return;
    el.dataset.surgicalBound = '1';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const tid = Number((e.currentTarget as HTMLElement).dataset.id);
      if (tid > 0 && typeof cb.openAgendaTransferModal === 'function') {
        cb.openAgendaTransferModal([tid]);
      }
    });
  });

  queryScoped<HTMLElement>('.btn-delete-element-inline').forEach((el) => {
    if (el.dataset.surgicalBound === '1') return;
    el.dataset.surgicalBound = '1';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const tid = Number((e.currentTarget as HTMLElement).dataset.id);
      if (tid > 0) {
        cb.confirmDeleteElementById?.(tid);
      }
    });
  });

  bindScopedExtendedMediaClicks(scopeRoot, [
    ...AppState.elements,
    ...activeVirtualOccurrencesSnapshot,
  ]);
}

export function bindElementTitleExpandToggle(
  titleEl: HTMLElement,
  options: {
    isDragActive: () => boolean;
    onToggle: (isKeyboard: boolean) => void;
  }
): void {
  const SCROLL_OR_SWIPE_THRESHOLD_PX = 10;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerStartScrollY = 0;
  let pointerMovedOrCancelled = false;

  titleEl.addEventListener('pointerdown', (ev: PointerEvent) => {
    pointerStartX = Number.isFinite(ev.clientX) ? ev.clientX : 0;
    pointerStartY = Number.isFinite(ev.clientY) ? ev.clientY : 0;
    pointerStartScrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
    pointerMovedOrCancelled = false;
  });

  titleEl.addEventListener('pointermove', (ev: PointerEvent) => {
    if (pointerMovedOrCancelled) return;
    const dx = (Number.isFinite(ev.clientX) ? ev.clientX : 0) - pointerStartX;
    const dy = (Number.isFinite(ev.clientY) ? ev.clientY : 0) - pointerStartY;
    if (Math.hypot(dx, dy) > SCROLL_OR_SWIPE_THRESHOLD_PX) {
      pointerMovedOrCancelled = true;
    }
  });

  titleEl.addEventListener('pointercancel', () => {
    pointerMovedOrCancelled = true;
  });

  titleEl.addEventListener(
    'touchstart',
    (ev: TouchEvent) => {
      const touch = ev.touches?.[0];
      if (!touch) return;
      pointerStartX = Number.isFinite(touch.clientX) ? touch.clientX : 0;
      pointerStartY = Number.isFinite(touch.clientY) ? touch.clientY : 0;
      pointerStartScrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
      pointerMovedOrCancelled = false;
    },
    { passive: true }
  );

  titleEl.addEventListener(
    'touchmove',
    (ev: TouchEvent) => {
      if (pointerMovedOrCancelled) return;
      const touch = ev.touches?.[0];
      if (!touch) return;
      const dx = (Number.isFinite(touch.clientX) ? touch.clientX : 0) - pointerStartX;
      const dy = (Number.isFinite(touch.clientY) ? touch.clientY : 0) - pointerStartY;
      if (Math.hypot(dx, dy) > SCROLL_OR_SWIPE_THRESHOLD_PX) {
        pointerMovedOrCancelled = true;
      }
    },
    { passive: true }
  );

  titleEl.addEventListener(
    'touchcancel',
    () => {
      pointerMovedOrCancelled = true;
    },
    { passive: true }
  );

  const handleActivate = (e: Event, isKeyboard: boolean) => {
    if (!isKeyboard) {
      const curScrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
      if (pointerMovedOrCancelled || Math.abs(curScrollY - pointerStartScrollY) > 4) {
        pointerMovedOrCancelled = false;
        return;
      }
      const rawTarget = e.target as { closest?: (sel: string) => unknown } | null;
      if (
        rawTarget &&
        rawTarget !== (titleEl as unknown) &&
        typeof rawTarget.closest === 'function' &&
        Boolean(rawTarget.closest('a, button, input, select, textarea'))
      ) {
        return;
      }
    }
    if (options.isDragActive() || isLongPressSuppressingClick()) {
      pointerMovedOrCancelled = false;
      return;
    }
    if (
      shouldSuppressElementClickForTextSelection(
        typeof window !== 'undefined' ? window.getSelection?.()?.toString() : '',
        Boolean(titleEl.closest('.is-touch-text-unlocked'))
      )
    ) {
      return;
    }
    e.stopPropagation();
    options.onToggle(isKeyboard);
  };

  titleEl.addEventListener('click', (e) => handleActivate(e, false));
  titleEl.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleActivate(e, true);
    }
  });
}

/* ==========================================================================
   RENDU PROGRESSIF PAR TRANCHES DES TRÈS GRANDS AGENDAS (> 80 RACINES)
   ========================================================================== */
let progressiveRenderGeneration = 0;
let progressivePendingRafId: number | null = null;
let progressiveObserver: IntersectionObserver | null = null;
let progressivePumpNextFn: (() => void) | null = null;
let progressiveMountedRoots = 0;
let progressiveTotalRoots = 0;

export function cancelPendingProgressiveListRender(): void {
  progressiveRenderGeneration++;
  if (progressivePendingRafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(progressivePendingRafId);
    progressivePendingRafId = null;
  }
  if (progressiveObserver) {
    try {
      progressiveObserver.disconnect();
    } catch {
      // ignore
    }
    progressiveObserver = null;
  }
  progressivePumpNextFn = null;
}

export function flushProgressiveListRenderNow(): void {
  let guard = 0;
  while (progressivePumpNextFn && guard < 500) {
    guard++;
    const fn = progressivePumpNextFn;
    fn();
  }
}

export function getProgressiveRenderStats(): {
  isStreaming: boolean;
  mountedRootCount: number;
  totalRootCount: number;
  threshold: number;
} {
  return {
    isStreaming: progressivePumpNextFn !== null,
    mountedRootCount: progressiveMountedRoots,
    totalRootCount: progressiveTotalRoots,
    threshold: PROGRESSIVE_RENDER_ROOT_THRESHOLD,
  };
}

export function renderListRootTreeWithProgressiveSupport(params: {
  listContainer: HTMLElement;
  rootTree: any[];
  hierarchyIndex: ElementsHierarchyIndex | null;
  filteredElements: AgendaElement[];
  virtualOccurrences: AgendaElement[];
  todayStr: string;
}): void {
  const {
    listContainer,
    rootTree,
    hierarchyIndex,
    filteredElements,
    virtualOccurrences,
    todayStr,
  } = params;
  const hooks = registeredHostHooks;
  cancelPendingProgressiveListRender();

  activeRootTreeSnapshot = rootTree;
  activeVirtualOccurrencesSnapshot = virtualOccurrences;
  progressiveTotalRoots = rootTree.length;

  const slices = computeProgressiveRootSlices(
    rootTree.length,
    INITIAL_PROGRESSIVE_CHUNK_SIZE,
    NEXT_PROGRESSIVE_CHUNK_SIZE,
    PROGRESSIVE_RENDER_ROOT_THRESHOLD
  );

  const rootDropzoneHtml = `<div class="hierarchy-root-dropzone" data-drop-root="end" role="region" aria-label="Zone de dépôt au niveau principal">⇤ Déposer ici pour placer au niveau principal (élément racine)</div>`;

  // Cas standard (<= 80 racines) : montage synchrone intégral en une seule passe
  if (slices.length <= 1) {
    progressiveMountedRoots = rootTree.length;
    listContainer.innerHTML =
      rootTree.map((node) => buildListCardNodeHtml(node, hierarchyIndex, todayStr)).join('') +
      rootDropzoneHtml;
    bindListCardsSubtreeInteractions(listContainer);
    hooks?.rebindListContainerDnd(listContainer, rootTree, filteredElements, virtualOccurrences);
    return;
  }

  // Cas très grand agenda (> 80 racines) : montage immédiat de la 1re tranche + complétion progressive fluide
  const gen = progressiveRenderGeneration;
  const firstSlice = slices[0];
  let sliceCursor = 1;
  progressiveMountedRoots = firstSlice.end;

  const remainingAfterFirst = rootTree.length - firstSlice.end;
  listContainer.innerHTML =
    rootTree
      .slice(firstSlice.start, firstSlice.end)
      .map((node) => buildListCardNodeHtml(node, hierarchyIndex, todayStr))
      .join('') +
    `<div class="progressive-list-sentinel" data-remaining-count="${remainingAfterFirst}" aria-hidden="true" style="height: 1px; opacity: 0; pointer-events: none;"></div>` +
    rootDropzoneHtml;

  bindListCardsSubtreeInteractions(listContainer);
  hooks?.rebindListContainerDnd(listContainer, rootTree, filteredElements, virtualOccurrences);

  const mountNextChunk = () => {
    if (gen !== progressiveRenderGeneration) return;
    const sentinel = listContainer.querySelector<HTMLElement>('.progressive-list-sentinel');
    if (!sentinel || sliceCursor >= slices.length) {
      sentinel?.remove();
      progressivePumpNextFn = null;
      progressivePendingRafId = null;
      if (progressiveObserver) {
        progressiveObserver.disconnect();
        progressiveObserver = null;
      }
      return;
    }

    const slice = slices[sliceCursor++];
    const fragmentHost = document.createElement('div');
    fragmentHost.innerHTML = rootTree
      .slice(slice.start, slice.end)
      .map((node) => buildListCardNodeHtml(node, hierarchyIndex, todayStr))
      .join('');
    bindListCardsSubtreeInteractions(fragmentHost);

    const frag = document.createDocumentFragment();
    while (fragmentHost.firstElementChild) {
      frag.appendChild(fragmentHost.firstElementChild);
    }
    listContainer.insertBefore(frag, sentinel);
    progressiveMountedRoots = slice.end;

    if (sliceCursor >= slices.length) {
      sentinel.remove();
      progressivePumpNextFn = null;
      progressivePendingRafId = null;
      if (progressiveObserver) {
        progressiveObserver.disconnect();
        progressiveObserver = null;
      }
      hooks?.rebindListContainerDnd(listContainer, rootTree, filteredElements, virtualOccurrences);
      return;
    }

    sentinel.dataset.remainingCount = String(Math.max(0, rootTree.length - slice.end));
    scheduleNextProgressiveFrame();
  };

  const scheduleNextProgressiveFrame = () => {
    if (gen !== progressiveRenderGeneration || !progressivePumpNextFn) return;
    if (appPowerGovernor.isSleeping() || (typeof document !== 'undefined' && document.hidden)) {
      return;
    }
    if (typeof requestAnimationFrame === 'function') {
      progressivePendingRafId = requestAnimationFrame(() => {
        progressivePendingRafId = null;
        mountNextChunk();
      });
    }
  };

  progressivePumpNextFn = mountNextChunk;

  if (typeof IntersectionObserver === 'function') {
    const sentinel = listContainer.querySelector('.progressive-list-sentinel');
    if (sentinel) {
      progressiveObserver = new IntersectionObserver((entries) => {
        if (entries.some((en) => en.isIntersecting)) {
          mountNextChunk();
        }
      });
      progressiveObserver.observe(sentinel);
    }
  }

  scheduleNextProgressiveFrame();
}

// Reprise automatique du rendu progressif interrompu lorsque l'onglet revient au premier plan
appPowerGovernor.subscribe((snap) => {
  if (!snap.sleeping && progressivePumpNextFn && progressivePendingRafId === null) {
    if (typeof requestAnimationFrame === 'function') {
      progressivePendingRafId = requestAnimationFrame(() => {
        progressivePendingRafId = null;
        progressivePumpNextFn?.();
      });
    }
  }
});

/* ==========================================================================
   MISE À JOUR CHIRURGICALE D'UNE SEULE CARTE APRÈS ACTION UNITAIRE
   ========================================================================== */
let surgicalUpdateCount = 0;

export function getSurgicalUpdateCount(): number {
  return surgicalUpdateCount;
}

export function resetSurgicalUpdateCountForTest(): void {
  surgicalUpdateCount = 0;
}

/**
 * Tente de rafraîchir chirurgicalement dans le DOM uniquement la carte de `elementId`
 * (ainsi que les compteurs de ses ancêtres éventuels et de l'en-tête) sans reconstruire toute la vue.
 * Retourne `true` si la mise à jour chirurgicale a suffi, ou `false` lorsqu'un re-rendu complet est requis.
 */
export function trySurgicalSingleCardUpdate(
  elementId: number,
  prevSnapshot: AgendaElement | null | undefined,
  options?: { elementsLengthChanged?: boolean }
): boolean {
  if (typeof document === 'undefined' || !registeredHostHooks) return false;
  const view = AppState.activeView;
  if (view !== 'list_succinct' && view !== 'list_etendu') {
    return false;
  }

  const nextElement = AppState.elements.find(
    (el) => !el.isVirtualRecurrence && el.id_element === elementId
  );
  if (!nextElement) return false;

  const hideCompleted = Boolean(AppState.hideCompleted) && !isCompletedFilterActiveLocal();
  const isFilterActive = isFilterOrSearchActiveLocal();
  const targetParentId =
    typeof nextElement.parentId === 'number' && nextElement.parentId > 0
      ? Math.trunc(nextElement.parentId)
      : 0;
  const siblingElements =
    targetParentId > 0
      ? AppState.elements.filter(
          (x) =>
            !x.isVirtualRecurrence &&
            !x.isTrash &&
            getElementStatusCode(x) !== 'supprime' &&
            x.parentId === targetParentId
        )
      : activeRootTreeSnapshot.length > 0
        ? activeRootTreeSnapshot.map((n) => n.element)
        : AppState.elements.filter(
            (x) =>
              !x.isVirtualRecurrence &&
              !x.isTrash &&
              getElementStatusCode(x) !== 'supprime' &&
              !x.parentId
          );

  const eligible = canApplySurgicalCardPatch(prevSnapshot, nextElement, {
    sortConfig: AppState.customSortConfig,
    intraDayOrderMap: AppState.intraDayOrderMap,
    refTables: AppState.refTables,
    hideCompleted,
    isFilterOrSearchActive: isFilterActive,
    elementsLengthChanged: options?.elementsLengthChanged,
    siblingElements,
  });
  if (!eligible) return false;

  const listContainer = document.getElementById('element-list-items');
  if (!listContainer) return false;

  const elementKey = `real:${elementId}`;
  const existingCard = Array.from(
    listContainer.querySelectorAll<HTMLElement>('.element-card')
  ).find((c) => c.dataset.elementKey === elementKey);
  if (!existingCard) return false;

  const hierarchyIndex = createElementsHierarchyIndexLocal(AppState.elements);
  const ratio = hierarchyIndex.leafCountsById.get(elementId);
  const totalLeaf = ratio ? ratio.totalLeafSubElements : 0;
  const activeLeaf = ratio ? ratio.activeLeafSubElements : 0;
  const completedLeaf = ratio ? ratio.completedLeafSubElements : 0;
  const isBranch = totalLeaf > 0 || existingCard.classList.contains('is-branch-element');
  const existingSubAcc = existingCard.querySelector(':scope > .element-subelements-accordion');
  const depth = Number(existingCard.dataset.subelementDepth || 0) || 0;

  const displayedSub = areCompletedElementsDisplayedLocal() ? totalLeaf : activeLeaf;
  const syntheticNode = {
    element: nextElement,
    depth,
    children: existingSubAcc || displayedSub > 0 ? [{}] : [],
    totalSubElementCount: totalLeaf,
    activeSubElementCount: activeLeaf,
    completedLeafSubElementCount: completedLeaf,
    displayedSubElementCount: displayedSub,
    nodeKind: isBranch ? 'branch' : 'leaf',
    isBranch,
    isLeaf: !isBranch,
  };

  // Mettre aussi à jour la référence dans `activeRootTreeSnapshot` pour les actions locales ultérieures
  const existingTreeNode = findNodeInTreeByElementKey(activeRootTreeSnapshot, elementKey);
  if (existingTreeNode) {
    existingTreeNode.element = nextElement;
    existingTreeNode.totalSubElementCount = totalLeaf;
    existingTreeNode.activeSubElementCount = activeLeaf;
    existingTreeNode.completedLeafSubElementCount = completedLeaf;
    existingTreeNode.displayedSubElementCount = syntheticNode.displayedSubElementCount;
  }

  const replaced = replaceListCardElementShellInDom(
    existingCard,
    existingTreeNode || syntheticNode,
    hierarchyIndex,
    getTodayISO()
  );
  if (!replaced) return false;

  // Rafraîchir chirurgicalement les badges de compteurs et le cadenas hiérarchique des ancêtres éventuels
  let curParentId = nextElement.parentId || 0;
  const visitedAnc = new Set<number>();
  const todayStr = getTodayISO();
  while (curParentId > 0 && !visitedAnc.has(curParentId)) {
    visitedAnc.add(curParentId);
    const ancEl = hierarchyIndex.byId.get(curParentId);
    if (!ancEl) break;
    const ancKey = `real:${curParentId}`;
    const ancCard = Array.from(
      listContainer.querySelectorAll<HTMLElement>('.element-card')
    ).find((c) => c.dataset.elementKey === ancKey);
    if (ancCard) {
      const ancTreeNode = findNodeInTreeByElementKey(activeRootTreeSnapshot, ancKey);
      if (ancTreeNode) {
        ancTreeNode.element = ancEl;
        const ancRatio = hierarchyIndex.leafCountsById.get(curParentId);
        const ancTotal = ancRatio ? ancRatio.totalLeafSubElements : 0;
        const ancActive = ancRatio ? ancRatio.activeLeafSubElements : 0;
        ancTreeNode.totalSubElementCount = ancTotal;
        ancTreeNode.activeSubElementCount = ancActive;
        ancTreeNode.completedLeafSubElementCount = ancRatio
          ? ancRatio.completedLeafSubElements
          : Math.max(0, ancTotal - ancActive);
        ancTreeNode.displayedSubElementCount = areCompletedElementsDisplayedLocal()
          ? ancTotal
          : ancActive;
        replaceListCardElementShellInDom(ancCard, ancTreeNode, hierarchyIndex, todayStr);
      }
    }
    curParentId = ancEl.parentId || 0;
  }

  // Mise à jour légère des compteurs d'en-tête et du titre du Carnet de Route
  const cb = getUiCoreCallbacks();
  updateCounters();
  cb.updateFilterModalCounts?.();
  registeredHostHooks.updateSelectAllCheckbox();
  registeredHostHooks.updateSelectionActionBar();
  surgicalUpdateCount++;
  return true;
}

export function snapshotElementForSurgicalPatch(
  el: AgendaElement | null | undefined
): AgendaElement | null {
  if (!el) return null;
  return {
    ...el,
    ...(Array.isArray(el.categoryIds) ? { categoryIds: [...el.categoryIds] } : {}),
    ...(Array.isArray(el.medias) ? { medias: el.medias.map((m) => ({ ...m })) } : {}),
  };
}

export function renderOrPatchSingleElement(
  elementId: number | null | undefined,
  prevSnapshot: AgendaElement | null | undefined,
  fallbackRender: () => void,
  options?: { elementsLengthChanged?: boolean; forceFullRender?: boolean }
): boolean {
  if (
    !options?.forceFullRender &&
    typeof elementId === 'number' &&
    elementId > 0 &&
    prevSnapshot &&
    trySurgicalSingleCardUpdate(elementId, prevSnapshot, {
      elementsLengthChanged: options?.elementsLengthChanged,
    })
  ) {
    return true;
  }
  fallbackRender();
  return false;
}

if (typeof window !== 'undefined') {
  (window as any).AgendaProgressiveView = {
    flushProgressiveListRenderNow,
    getProgressiveRenderStats,
    getSurgicalUpdateCount,
    resetSurgicalUpdateCountForTest,
    trySurgicalSingleCardUpdate,
    snapshotElementForSurgicalPatch,
    renderOrPatchSingleElement,
  };
}
