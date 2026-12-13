/**
 * @file src/ui/modals/elementEditorAndMediaModal.ts
 * @description Modale de création/édition d'élément, sélecteur arborescent WBS d'élément parent,
 * actions opérationnelles (terminer avec récurrence, corbeille, suppression définitive, édition en masse),
 * galerie multi-médias (max 3 photos/vidéos), capture caméra WebRTC, visionneuse zoomable et dictée vocale.
 */

import {
  MAX_MEDIA_ITEMS, buildParentPickerTree, canAssignParentElement, computeBulkDateUpdates,
  computeDefaultBulkReferenceDate, defaultIncrementalProjectionCache, deleteElementsFromList,
  formatBulkDateOffsetPreview, formatSignedDaysDeltaFR, getRecurrenceExceptionParentId, isElementEffectivelyRecurring,
  migrateIntraDayOrderMapOnRecurringAdvance, parseStrictIsoUtcMs, purgeObsoleteVirtualIntraDayKeys,
  reconcileMovedRecurringException, reopenAncestorsForActiveElements, resetElementRecurrenceToNone,
  sanitizeSingleLinePasteText, simulateElementParentSelection, toggleElementCompleteWithRecurrence,
  type AgendaElement, type BulkDateMode, type MediaAttachment as MediaItem, type RefTableItem as ReferenceTableItem,
} from '../../logic.ts';
import { clayIconSvg } from '../core/clay3dIcons.ts';
import {
  buildElementRecurrencePatchFromDraft, createInitialBulkRecurrenceDraft,
  createInitialRecurrenceDraftForNewElement, createRecurrenceDraftFromElement,
  ensureRecurrenceBuilder, getRecurrenceBuilder,
} from '../core/recurrenceBuilderUi.ts';
import {
  AppState, areCompletedElementsDisplayedLocal, createDefaultRefTablesLocal, escapeHtml,
  extractFinalSpeechTranscript, extractLatestSpeechTranscript, filterActiveLeafElementsLocal,
  findRefItem, formatDateFR, formatPersonName, getActiveDescendantIdsLocal, getAllDescendantIdsLocal,
  getBusinessDaysConfig, getElementCategoriesMeta, getElementRefItem, getElementStatusCode,
  getElementTreeNodeKindLocal, getFormattedElementTitleLocal, getPrimaryPhotoFromMediasLocal,
  getSubElementCountsLocal, getTodayISO, getUiCoreCallbacks, isEtatsModuleEnabledLocal,
  isLongPressSuppressingClick, isSafeMediaUrlLocal, isTrashFilterActiveLocal, normalizeMediaListLocal,
  registerUiCoreCallbacks, renderPersistentInlineError, resolveRefItemBySystemCode,
  saveIntraDayOrderMap, shiftBulkMovedElementsDescendantsDatesLocal,
  shiftElementDescendantsDatesLocal, showToast, validateParentTransitionLocal,
} from '../core/appStateStore.ts';
import { saveStateToStorage } from '../core/persistenceAndSyncUi.ts';
import {
  clearElementFormDraftOnCloseOrSubmit, notifyElementModalOpenedForDraft,
  registerFormDraftDomHelpers, scheduleFormDraftCapture,
} from '../core/formDraftPersistenceUi.ts';
import { syncVisualViewportSafeArea } from '../views/calendarZoomAndTouchTooltips.ts';
import { refreshMultiCriteriaFilterUI, updateCounters } from '../views/headerController.ts';
import {
  calculateNextOccurrence, clearAllElementSelectionsUI, expandElementAncestorsInAccordionUI,
  filterElements, getSelectedElementsForBulkActionLocal, renderActiveView, renderChevronSvgHtml,
  sortElements, updateSelectionActionBar,
} from '../views/listAndDailyViews.ts';
import { renderOrPatchSingleElement, snapshotElementForSurgicalPatch } from '../views/surgicalAndProgressiveView.ts';
import {
  closeModal, openConfirmDeleteModal, openModal, registerModalCloseHook,
  syncAutoExpandTextarea, syncModalAutoExpandTextareas,
} from './modalManager.ts';
import { openAgendaTransferModal, renderAgendasList } from './agendasManagerModal.ts';

export const FILTER_BASE_LABELS: Record<string, string> = {
  toutes: 'Tous (*)', actives: 'Actifs (=)', en_retard: 'En retard (-)',
  actuelle: 'Actuels (auj.)', cette_semaine: 'Cette Semaine',
  ce_mois: 'Ce Mois', cette_annee: 'Cette Année', passe: 'Passé (<<)', futur: 'Futur (>>)',
  selectionnees: 'Sélectionnés (☑)', recurrentes: 'Récurrents (🔁)',
  uniques: 'Ponctuels / Uniques', avec_medias: 'Avec photo / vidéo (🖼️)',
  doublons: 'Doublons potentiels (même titre)', statut_nouveau: 'Statut : Nouveau (★)',
  statut_active: 'Statut : Activé', statut_en_attente: 'Statut : En attente',
  statut_blocage: 'Statut : Bloqué', statut_reporte: 'Statut : Reporté',
  terminees: 'Statut : Terminé (✓)', supprimees: 'Statut : Supprimé / Corbeille',
  super_critique: 'Priorité : Super Critique', critique: 'Priorité : Critique (dynamique)',
  urgent: 'Priorité : Urgent', important: 'Priorité : Important', normale: 'Priorité : Normale',
  'unit:aucune': 'Unité : Aucune (ponctuel)', 'unit:jour': 'Unité : Jour',
  'unit:semaine': 'Unité : Semaine', 'unit:mois': 'Unité : Mois', 'unit:annee': 'Unité : Année',
};

let elementFormMedias: MediaItem[] = [];
let personFormMedias: MediaItem[] = [];
let activeCameraStream: MediaStream | null = null;
let activeCameraTarget: 'element' | 'person' = 'person';
let activeCameraMode: 'photo' | 'video' = 'photo';
let activeCameraFacing: 'environment' | 'user' = 'environment';
let activeMediaRecorder: MediaRecorder | null = null;
let activeCameraRecTimer: ReturnType<typeof setTimeout> | null = null;
let recordedVideoChunks: Blob[] = [];
let viewerMedias: MediaItem[] = [];
let viewerIndex = 0;
let viewerZoom = 1;
let viewerTitle = 'Aperçu média';
let parentPickerEditingElementId: number | null = null;
const parentPickerExpandedIds = new Set<number>();
let parentTreePickerBound = false;
let isSavingVoiceElement = false;
let lastVoiceCommittedText = '';
let lastVoiceCommittedAt = 0;
let activeSpeechRecognition: any = null;
let activeSpeechTimer: ReturnType<typeof setTimeout> | null = null;
let activeSpeechInactivityTimer: ReturnType<typeof setTimeout> | null = null;
let activeSpeechRetryTimer: ReturnType<typeof setTimeout> | null = null;
let activeSpeechInterimText = '';
let sharedAudioCtx: AudioContext | null = null;
let elementMediaVoiceBulkBoundDoc: Document | null = null;

export const getElementFormMedias = (): MediaItem[] => elementFormMedias;
export const getPersonFormMedias = (): MediaItem[] => personFormMedias;

export function getSelectedElementFormCategoryIds(): string[] {
  if (typeof document === 'undefined') return [];
  const container = document.getElementById('element-form-categories-container');
  if (!container) {
    const fallbackEl = document.getElementById('element-form-categorie') as HTMLInputElement | null;
    const fallbackVal = fallbackEl?.value || '';
    return fallbackVal ? [fallbackVal] : [];
  }
  return Array.from(container.querySelectorAll<HTMLInputElement>('input.element-form-category-cb:checked'))
    .map((cb) => String(cb.value || '').trim())
    .filter(Boolean);
}

export function syncElementFormCategoriesCountUI(): void {
  if (typeof document === 'undefined') return;
  const selectedIds = getSelectedElementFormCategoryIds();
  const countEl = document.getElementById('element-form-categories-count');
  if (countEl) {
    const n = selectedIds.length;
    countEl.textContent =
      n === 0 ? '(0 sélectionnée)' : `(${n} sélectionnée${n > 1 ? 's' : ''})`;
  }
  const hiddenCatInput = document.getElementById('element-form-categorie') as HTMLInputElement | null;
  if (hiddenCatInput) {
    hiddenCatInput.value = selectedIds[0] || '';
  }
}

export function renderElementFormCategoriesSelector(selectedIds: string[] = []): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('element-form-categories-container');
  const refs = AppState.refTables || createDefaultRefTablesLocal();
  const cats = refs.categories || [];
  const selectedSet = new Set(
    (selectedIds || []).map((x) => String(x || '').trim()).filter(Boolean)
  );
  if (!container) return;
  if (cats.length === 0) {
    container.innerHTML = `<span style="font-size: 11.5px; color: var(--color-text-muted); font-style: italic;">Aucune catégorie configurée.</span>`;
    syncElementFormCategoriesCountUI();
    return;
  }
  container.innerHTML = cats
    .map((c) => {
      const isChecked = selectedSet.has(c.id);
      const color = c.couleur || '#64748b';
      return `
        <label class="category-checkbox-item ${isChecked ? 'is-checked' : ''}">
          <input type="checkbox" class="element-form-category-cb" value="${escapeHtml(c.id)}" ${isChecked ? 'checked' : ''} />
          <span class="cat-chip-dot" style="background: ${escapeHtml(color)};" aria-hidden="true"></span>
          <span>${escapeHtml(c.nom)}</span>
        </label>
      `;
    })
    .join('');
  container.querySelectorAll<HTMLInputElement>('input.element-form-category-cb').forEach((cb) => {
    cb.addEventListener('change', () => {
      const label = cb.closest('.category-checkbox-item');
      if (label) label.classList.toggle('is-checked', Boolean(cb.checked));
      syncElementFormCategoriesCountUI();
    });
  });
  syncElementFormCategoriesCountUI();
}

export function refreshDynamicRefControls(): void {
  if (typeof document === 'undefined') return;
  const refs = AppState.refTables || createDefaultRefTablesLocal();

  refreshMultiCriteriaFilterUI();

  const fillElementRefSelect = (elId: string, items: ReferenceTableItem[] | undefined) => {
    const sel = document.getElementById(elId) as HTMLSelectElement | null;
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = (items || []).map((it) => `<option value="${escapeHtml(it.id)}">${escapeHtml(it.nom)}</option>`).join('');
    if (prev && (items || []).some((it) => it.id === prev)) sel.value = prev;
  };
  fillElementRefSelect('element-form-priorite', refs.priorites);
  fillElementRefSelect('element-form-statut', refs.statuts);
  const etatsEnabled = isEtatsModuleEnabledLocal();
  const etatItems = Array.isArray(refs.etats) ? refs.etats : [];
  const unmountEtatDom = (groupId: string, selectId: string) => {
    const selEl = document.getElementById(selectId) as HTMLSelectElement | null;
    if (selEl) {
      selEl.innerHTML = '';
      selEl.value = '';
    }
    const groupEl = document.getElementById(groupId) || selEl?.parentElement || null;
    groupEl?.remove?.();
  };
  const mountAndSyncEtatDom = (opts: {
    groupId: string;
    selectId: string;
    anchorSelectId: string;
    emptyLabel: string;
    withNoneOpt: boolean;
  }) => {
    if (!etatsEnabled) {
      unmountEtatDom(opts.groupId, opts.selectId);
      return;
    }
    let selEl = document.getElementById(opts.selectId) as HTMLSelectElement | null;
    let groupEl = (document.getElementById(opts.groupId) || selEl?.parentElement || null) as HTMLElement | null;
    if (!groupEl && typeof document.createElement === 'function') {
      const anchorGroup = document.getElementById(opts.anchorSelectId)?.parentElement;
      if (anchorGroup?.parentElement) {
        groupEl = document.createElement('div');
        groupEl.className = 'form-group';
        groupEl.id = opts.groupId;
        const lbl = document.createElement('label');
        lbl.className = 'form-label';
        lbl.htmlFor = opts.selectId;
        lbl.textContent = 'État personnalisé';
        selEl = document.createElement('select');
        selEl.id = opts.selectId;
        selEl.className = 'form-select';
        groupEl.appendChild(lbl);
        groupEl.appendChild(selEl);
        if (typeof anchorGroup.parentElement.insertBefore === 'function') {
          anchorGroup.parentElement.insertBefore(groupEl, anchorGroup.nextSibling);
        } else {
          anchorGroup.parentElement.appendChild(groupEl);
        }
      }
    }
    if (!selEl && groupEl) {
      selEl = groupEl.querySelector?.(`#${opts.selectId}`) as HTMLSelectElement | null;
    }
    if (!selEl) return;
    const prev = selEl.value;
    selEl.innerHTML = [
      `<option value="">${opts.emptyLabel}</option>`,
      ...(opts.withNoneOpt ? [`<option value="__NONE__">(Aucun état / Retirer)</option>`] : []),
      ...etatItems.map((it) => `<option value="${escapeHtml(it.id)}">${escapeHtml(it.nom)}</option>`),
    ].join('');
    selEl.value =
      prev && ((opts.withNoneOpt && prev === '__NONE__') || etatItems.some((it) => it.id === prev))
        ? prev
        : '';
  };
  mountAndSyncEtatDom({
    groupId: 'element-form-etat-group',
    selectId: 'element-form-etat',
    anchorSelectId: 'element-form-statut',
    emptyLabel: '(Aucun état)',
    withNoneOpt: false,
  });

  renderElementFormCategoriesSelector(getSelectedElementFormCategoryIds());

  const fillBulkRefSelect = (elId: string, items: ReferenceTableItem[] | undefined) => {
    const sel = document.getElementById(elId) as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML = [`<option value="">— Ne pas modifier —</option>`, ...(items || []).map((it) => `<option value="${escapeHtml(it.id)}">${escapeHtml(it.nom)}</option>`)].join('');
  };
  fillBulkRefSelect('bulk-edit-priorite', refs.priorites);
  fillBulkRefSelect('bulk-edit-statut', refs.statuts);
  mountAndSyncEtatDom({
    groupId: 'bulk-edit-etat-group',
    selectId: 'bulk-edit-etat',
    anchorSelectId: 'bulk-edit-statut',
    emptyLabel: '— Ne pas modifier —',
    withNoneOpt: true,
  });

  const bulkCatSel = document.getElementById('bulk-edit-categorie') as HTMLSelectElement | null;
  if (bulkCatSel) {
    bulkCatSel.innerHTML = [
      `<option value="">— Ne pas modifier —</option>`,
      `<option value="__NONE__">(Aucune catégorie / Retirer)</option>`,
      ...(refs.categories || []).map(
        (c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.nom)}</option>`
      ),
    ].join('');
  }

  const modalFilterSel = document.getElementById('modal-filter-select') as HTMLSelectElement | null;
  if (modalFilterSel) {
    const prevFilter = AppState.currentFilter || 'toutes';
    const catOptions = [
      { val: 'catId:__none__', label: 'Catégorie : Sans catégorie' },
      ...(refs.categories || []).map((c) => ({
        val: `catId:${c.id}`,
        label: `Catégorie : ${c.nom}`,
      })),
    ];
    const statOptions = (refs.statuts || []).map((s) => {
      const val =
        s.systemCode === 'supprime'
          ? 'supprimees'
          : s.systemCode === 'termine'
            ? 'terminees'
            : `statId:${s.id}`;
      const suffix =
        s.systemCode === 'nouveau'
          ? ' (★)'
          : s.systemCode === 'termine'
            ? ' (✓)'
            : s.systemCode === 'supprime'
              ? /corbeille/i.test(s.nom)
                ? ''
                : ' (Corbeille)'
              : '';
      return { val, label: `Statut : ${s.nom}${suffix}` };
    });
    const prioOptions = [
      { val: 'critique', label: 'Priorité : Critique (dynamique)' },
      ...(refs.priorites || []).map((p) => ({
        val: `prioId:${p.id}`,
        label: `Priorité : ${p.nom}`,
      })),
    ];
    const etatOptions =
      etatsEnabled && etatItems.length > 0
        ? [
            { val: 'etatId:__none__', label: 'État : Sans état' },
            ...etatItems.map((e) => ({
              val: `etatId:${e.id}`,
              label: `État : ${e.nom}`,
            })),
          ]
        : [];

    Object.keys(FILTER_BASE_LABELS).forEach((k) => {
      if (k.startsWith('etat:') || k.startsWith('etatId:')) {
        delete FILTER_BASE_LABELS[k];
      }
    });
    [...catOptions, ...statOptions, ...prioOptions, ...etatOptions].forEach((o) => {
      FILTER_BASE_LABELS[o.val] = o.label;
    });

    modalFilterSel.innerHTML = `
      <optgroup label="Vues &amp; périodes">
        <option value="toutes">Tous (*) (0)</option>
        <option value="actives">Actifs (=) (0)</option>
        <option value="en_retard">En retard (-) (0)</option>
        <option value="actuelle">Actuels (auj.) (0)</option>
        <option value="cette_semaine">Cette Semaine (0)</option>
        <option value="ce_mois">Ce Mois (0)</option>
        <option value="cette_annee">Cette Année (0)</option>
        <option value="passe">Passé (&lt;&lt;) (0)</option>
        <option value="futur">Futur (&gt;&gt;) (0)</option>
        <option value="selectionnees">Sélectionnés (☑) (0)</option>
        <option value="recurrentes">Récurrents (🔁) (0)</option>
        <option value="uniques">Ponctuels / Uniques (0)</option>
        <option value="avec_medias">Avec photo / vidéo (🖼️) (0)</option>
        <option value="doublons">Doublons potentiels (même titre) (0)</option>
      </optgroup>
      <optgroup label="Toutes les catégories">
        ${catOptions.map((o) => `<option value="${escapeHtml(o.val)}">${escapeHtml(o.label)} (0)</option>`).join('')}
      </optgroup>
      <optgroup label="Tous les statuts">
        ${statOptions.map((o) => `<option value="${escapeHtml(o.val)}">${escapeHtml(o.label)} (0)</option>`).join('')}
      </optgroup>
      <optgroup label="Toutes les priorités">
        ${prioOptions.map((o) => `<option value="${escapeHtml(o.val)}">${escapeHtml(o.label)} (0)</option>`).join('')}
      </optgroup>
      ${
        etatOptions.length > 0
          ? `<optgroup label="Tous les états personnalisés">
        ${etatOptions.map((o) => `<option value="${escapeHtml(o.val)}">${escapeHtml(o.label)} (0)</option>`).join('')}
      </optgroup>`
          : ''
      }
      <optgroup label="Unités de périodicité">
        <option value="unit:aucune">Unité : Aucune (ponctuel) (0)</option>
        <option value="unit:jour">Unité : Jour (0)</option>
        <option value="unit:semaine">Unité : Semaine (0)</option>
        <option value="unit:mois">Unité : Mois (0)</option>
        <option value="unit:annee">Unité : Année (0)</option>
      </optgroup>
    `;

    const existsInSelect = Array.from(modalFilterSel.options).some((opt) => opt.value === prevFilter);
    if (existsInSelect) {
      modalFilterSel.value = prevFilter;
    } else {
      AppState.currentFilter = 'toutes';
      modalFilterSel.value = 'toutes';
    }
  }
}

export function updateFilterModalCounts(): void {
  if (typeof document === 'undefined') return;
  const modalSelect = document.getElementById('modal-filter-select') as HTMLSelectElement | null;
  if (modalSelect) {
    const todayStr = getTodayISO();
    for (let i = 0; i < modalSelect.options.length; i++) {
      const opt = modalSelect.options[i];
      const val = opt.value;
      if (!val) continue;
      const optStatItem = val.startsWith('statId:')
        ? (AppState.refTables?.statuts || []).find((s) => s.id === val.slice(7))
        : null;
      const isTrashOpt = val === 'supprimees' || optStatItem?.systemCode === 'supprime';
      const isDoneOpt = val === 'terminees' || optStatItem?.systemCode === 'termine';
      const hideCompletedForOpt = isTrashOpt || isDoneOpt ? false : Boolean(AppState.hideCompleted);
      const matched = filterElements(
        AppState.elements,
        val,
        todayStr,
        hideCompletedForOpt,
        null,
        null,
        AppState.refTables,
        {
          includeTrashed: isTrashOpt,
          allElements: AppState.elements,
          parametres: AppState.parametres,
        }
      );
      const count = filterActiveLeafElementsLocal(matched, AppState.elements, {
        includeTrashed: isTrashOpt,
        includeCompleted: !hideCompletedForOpt || isTrashOpt,
      }).length;
      const baseText = FILTER_BASE_LABELS[val] || val;
      opt.textContent = `${baseText} (${count})`;
    }
  }

  const personSelect = document.getElementById('modal-filter-personne') as HTMLSelectElement | null;
  if (personSelect) {
    const includeCompleted = areCompletedElementsDisplayedLocal();
    const eligibleLeafElements = filterActiveLeafElementsLocal(AppState.elements, AppState.elements, {
      includeTrashed: false,
      includeCompleted,
    });
    for (let i = 1; i < personSelect.options.length; i++) {
      const opt = personSelect.options[i];
      const pid = Number(opt.value);
      if (pid) {
        const count = eligibleLeafElements.filter(
          (t) =>
            t.id_responsable === pid ||
            t.id_demandeur === pid ||
            t.id_executant === pid ||
            t.id_fournisseur === pid ||
            t.id_sous_traitant === pid
        ).length;
        const p = AppState.personnes.find((x) => x.id_personne === pid);
        const pName = p ? formatPersonName(p) : `Acteur #${pid}`;
        opt.textContent = `${pName} (${count})`;
      }
    }
  }
}

/* ==========================================================================
   ACTIONS OPÉRATIONNELLES SUR LES ÉLÉMENTS
   ========================================================================== */
export function purgeElementUiStateKeysLocal(idsInput: Iterable<number>): void {
  const idSet = new Set(
    Array.from(idsInput || [])
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0)
  );
  if (idSet.size === 0) return;
  const matchesElementKey = (k: unknown): boolean => {
    if (typeof k !== 'string') return false;
    for (const id of idSet) {
      const rk = `real:${id}`;
      if (k === rk || k.endsWith(`:${rk}`)) return true;
    }
    return false;
  };
  idSet.forEach((tid) => {
    AppState.expandedElements.delete(tid);
    AppState.expandedDailyElements.delete(tid);
    AppState.collapsedSubElements.delete(String(tid));
    AppState.expandedElementCategories.delete(String(tid));
    AppState.expandedElementCategories.delete(`real:${tid}`);
  });
  [
    AppState.expandedSubElements,
    AppState.filterCollapsedSubElements,
    AppState.collapsedBranchKeys,
    AppState.expandedListControls,
    AppState.expandedDailyControls,
  ].forEach((setObj) => {
    if (!(setObj instanceof Set)) return;
    Array.from(setObj).forEach((k) => {
      if (matchesElementKey(k)) setObj.delete(k);
    });
  });
}

export function reopenAncestorsForActiveElementsLocal(targetIds: Iterable<number>): number[] {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const fn = win?.AgendaLogic?.reopenAncestorsForActiveElements || reopenAncestorsForActiveElements;
  if (fn) {
    const res = fn(AppState.elements, Array.from(targetIds || []), AppState.refTables);
    if (res.reopenedParentIds && res.reopenedParentIds.length > 0) {
      AppState.elements = res.elements;
    }
    return res.reopenedParentIds || [];
  }
  return [];
}

function resolvePreservedRecurringStatus(
  el: AgendaElement,
  activeStat: ReferenceTableItem | null
): { statutId: string; statut: string } {
  const prevRef = getElementRefItem('statuts', el);
  const rawNom = el.statut === 'Active' ? 'Activé' : el.statut === 'Blocage' ? 'Bloqué' : el.statut;
  return {
    statutId: el.statutId || prevRef?.id || activeStat?.id || 'stat_active',
    statut: rawNom || prevRef?.nom || activeStat?.nom || 'Activé',
  };
}

export function toggleElementComplete(id: number): boolean {
  const element = AppState.elements.find((t) => t.id_element === id);
  if (!element) return false;
  const prevSnapshot = snapshotElementForSurgicalPatch(element);
  const prevLen = AppState.elements.length;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const toggleFn = win?.AgendaLogic?.toggleElementCompleteWithRecurrence || toggleElementCompleteWithRecurrence;
  const res = toggleFn(AppState.elements, id, getBusinessDaysConfig(), AppState.refTables, AppState.intraDayOrderMap);
  if (!res.ok) {
    if (res.blockedByActiveDescendants) {
      showToast(res.message || 'Impossible de terminer cet élément parent tant que des sous-éléments sont actifs.', 'warning');
      renderActiveView();
    }
    return false;
  }
  if (res.nextIntraDayMap) {
    AppState.intraDayOrderMap = res.nextIntraDayMap;
    saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
  }
  defaultIncrementalProjectionCache.clear();
  AppState.elements = sortElements(res.elements);
  void saveStateToStorage({ immediate: true });
  renderOrPatchSingleElement(id, prevSnapshot, renderActiveView, {
    elementsLengthChanged: AppState.elements.length !== prevLen,
    forceFullRender: Boolean(res.nextDate),
  });
  renderAgendasList();
  if (res.reactivated) showToast(`Élément #${id} réactivé.`, 'info');
  else if (res.nextDate) showToast(`Élément récurrent planifié pour le ${formatDateFR(res.nextDate)}.`, 'success');
  else showToast(`Élément #${id} marqué terminé.`, 'success');
  return true;
}

export function trashElement(id: number): boolean {
  const validation = validateParentTransitionLocal([id], 'trash');
  if (!validation.allowed) {
    showToast(validation.message, 'warning');
    return false;
  }
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const delFn = win?.AgendaLogic?.deleteElementsFromList || deleteElementsFromList;
  const res = delFn(AppState.elements, [id], 'trash', AppState.refTables);
  if (!res.ok) {
    showToast(res.message || 'Impossible de mettre cet élément parent à la corbeille tant que des sous-éléments sont actifs.', 'warning');
    return false;
  }
  const allImpacted = [id, ...getAllDescendantIdsLocal([id], AppState.elements)];
  purgeElementUiStateKeysLocal(allImpacted);
  defaultIncrementalProjectionCache.clear();
  AppState.elements = sortElements(res.elements);
  void saveStateToStorage();
  renderActiveView();
  renderAgendasList();
  const cascadeMsg = res.cascadedSubElementCount > 0 ? ` (+ ${res.cascadedSubElementCount} sous-élément(s) clôturé(s))` : '';
  showToast(`Élément #${id}${cascadeMsg} déplacé dans la corbeille.`, 'warning');
  return true;
}

export function permanentlyDeleteElements(idsInput: Iterable<number>): number {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const idList = Array.from(idsInput || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (idList.length === 0) return 0;

  const validation = validateParentTransitionLocal(idList, 'permanent');
  if (!validation.allowed) {
    showToast(validation.message, 'warning');
    return 0;
  }

  const allImpactedIds = new Set([...idList, ...getAllDescendantIdsLocal(idList, AppState.elements)]);
  let removedCount = 0;
  const delFn = win?.AgendaLogic?.deleteElementsFromList || deleteElementsFromList;
  if (delFn) {
    const res = delFn(AppState.elements, idList, 'permanent', AppState.refTables);
    if (!res.ok) {
      showToast(res.message || 'Suppression définitive bloquée par des sous-éléments actifs.', 'warning');
      return 0;
    }
    AppState.elements = sortElements(res.elements);
    removedCount = res.affectedCount;
  } else {
    const before = AppState.elements.length;
    AppState.elements = sortElements(
      AppState.elements.filter((t) => t.isVirtualRecurrence || !allImpactedIds.has(t.id_element)).map((t) => ({
        ...t,
        id_element_parent: t.id_element_parent && allImpactedIds.has(t.id_element_parent) ? null : t.id_element_parent,
        parentId: t.parentId && allImpactedIds.has(t.parentId) ? null : t.parentId ?? null,
      }))
    );
    removedCount = Math.max(0, before - AppState.elements.length);
  }

  purgeElementUiStateKeysLocal(allImpactedIds);
  if (AppState.intraDayOrderMap) {
    AppState.intraDayOrderMap = purgeObsoleteVirtualIntraDayKeys(AppState.intraDayOrderMap, allImpactedIds);
    allImpactedIds.forEach((id) => { delete AppState.intraDayOrderMap![`real:${id}`]; });
    saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
  }
  defaultIncrementalProjectionCache.clear();
  clearAllElementSelectionsUI();
  win?.OfflineDB?.recordDeletedElementIds?.(AppState.activeAgendaId, allImpactedIds);
  void saveStateToStorage({ immediate: true });
  renderActiveView();
  updateCounters();
  updateFilterModalCounts();
  updateSelectionActionBar();
  renderAgendasList();
  return removedCount;
}

export function confirmDeleteElementById(id: number): void {
  if (!Number.isFinite(id) || id <= 0) return;
  const lockCheck = validateParentTransitionLocal([id], 'trash');
  if (!lockCheck.allowed) {
    showToast(lockCheck.message, 'warning');
    return;
  }
  const t = AppState.elements.find((x) => x.id_element === id);
  const title = t ? t.titre_element : `#${id}`;
  const closedDescCount = getAllDescendantIdsLocal([id], AppState.elements).length;
  const cascadeNotice =
    closedDescCount > 0
      ? ` (inclut la suppression en cascade de ${closedDescCount} sous-élément(s) clôturé(s))`
      : '';
  openConfirmDeleteModal(
    `Souhaitez-vous supprimer l'élément « ${title} » (#${id})${cascadeNotice} ? Choisissez le mode de suppression ci-dessous :`,
    (mode) => {
      if (mode === 'permanent') {
        const removed = permanentlyDeleteElements([id]);
        if (removed > 0) {
          closeModal('modal-element');
          showToast(
            `Élément #${id}${removed > 1 ? ` (+ ${removed - 1} sous-élément(s))` : ''} supprimé définitivement.`,
            'warning'
          );
        }
      } else if (trashElement(id)) {
        closeModal('modal-element');
      }
    },
    { allowTrashChoice: true }
  );
}

export function handlePurgeTrash(): void {
  const trashElements = AppState.elements.filter(
    (t) => !t.isVirtualRecurrence && (getElementStatusCode(t) === 'supprime' || Boolean(t.isTrash))
  );
  if (trashElements.length === 0) {
    showToast('La corbeille est vide.', 'info');
    return;
  }
  const trashIds = trashElements.map((t) => t.id_element);
  const lockCheck = validateParentTransitionLocal(trashIds, 'permanent');
  if (!lockCheck.allowed) {
    showToast(lockCheck.message, 'warning');
    return;
  }
  openConfirmDeleteModal(
    `Purger définitivement les ${trashIds.length} élément(s) de la corbeille ? Cette suppression est irréversible.`,
    () => {
      const removed = permanentlyDeleteElements(trashIds);
      if (removed > 0) {
        showToast('Corbeille vidée avec succès.', 'success');
      }
    }
  );
}

export const CREATE_NEW_PERSON_OPTION_VALUE = '__CREATE_NEW_PERSON__';

const ELEMENT_ACTOR_SELECT_CONFIGS: ReadonlyArray<{
  selectId: string;
  required: boolean;
  defaultRole: string;
}> = [
  { selectId: 'element-form-responsable', required: true, defaultRole: 'Responsable' },
  { selectId: 'element-form-demandeur', required: false, defaultRole: 'Demandeur' },
  { selectId: 'element-form-executant', required: false, defaultRole: 'Exécutant' },
  { selectId: 'element-form-fournisseur', required: false, defaultRole: 'Fournisseur' },
  { selectId: 'element-form-sous-traitant', required: false, defaultRole: 'Sous-traitant' },
];

export function syncElementActorQuickButtonsState(): void {
  if (typeof document === 'undefined') return;
  for (const cfg of ELEMENT_ACTOR_SELECT_CONFIGS) {
    const sel = document.getElementById(cfg.selectId) as HTMLSelectElement | null;
    const editBtn = document.querySelector<HTMLButtonElement>(
      `[data-actor-edit-for="${cfg.selectId}"]`
    );
    if (!sel) continue;
    if (sel.value !== CREATE_NEW_PERSON_OPTION_VALUE) {
      sel.dataset.lastActorValue = sel.value;
    }
    const pid = Number(sel.value) || 0;
    const hasValidPerson =
      pid > 0 && (AppState.personnes || []).some((p) => p.id_personne === pid);
    if (editBtn) {
      editBtn.disabled = !hasValidPerson;
    }
  }
}

export function refreshElementFormActorSelectsPreservingValues(preferredSelection?: {
  selectId: string;
  personId: number | null;
}): void {
  if (typeof document === 'undefined') return;
  const fallbackRespId = AppState.personnes[0]?.id_personne || 1;
  const peopleOptions = (AppState.personnes || [])
    .map((p) => `<option value="${p.id_personne}">${escapeHtml(formatPersonName(p.id_personne))}</option>`)
    .join('');
  const createOptionHtml = `<option value="${CREATE_NEW_PERSON_OPTION_VALUE}">➕ Créer une nouvelle personne…</option>`;

  for (const cfg of ELEMENT_ACTOR_SELECT_CONFIGS) {
    const sel = document.getElementById(cfg.selectId) as HTMLSelectElement | null;
    if (!sel) continue;
    const prevRaw =
      sel.value && sel.value !== CREATE_NEW_PERSON_OPTION_VALUE
        ? sel.value
        : sel.dataset.lastActorValue || '';
    if (cfg.required) {
      sel.innerHTML =
        (peopleOptions ||
          `<option value="${fallbackRespId}">${escapeHtml(formatPersonName(fallbackRespId))}</option>`) +
        createOptionHtml;
    } else {
      sel.innerHTML = `<option value="">(Aucun)</option>${peopleOptions}${createOptionHtml}`;
    }

    let nextValue = '';
    if (preferredSelection && preferredSelection.selectId === cfg.selectId) {
      const targetPid = Number(preferredSelection.personId) || 0;
      if (targetPid > 0 && Array.from(sel.options).some((o) => Number(o.value) === targetPid)) {
        nextValue = String(targetPid);
      } else {
        nextValue = cfg.required ? String(fallbackRespId) : '';
      }
    } else if (
      prevRaw &&
      Array.from(sel.options).some((o) => o.value === prevRaw && o.value !== CREATE_NEW_PERSON_OPTION_VALUE)
    ) {
      nextValue = prevRaw;
    } else {
      nextValue = cfg.required ? String(fallbackRespId) : '';
    }
    sel.value = nextValue;
    sel.dataset.lastActorValue = nextValue;
  }
  syncElementActorQuickButtonsState();
}

/* ==========================================================================
   MODALE ÉLÉMENT (AJOUT / ÉDITION / SOUS-ÉLÉMENT)
   ========================================================================== */
export function openElementModal(
  elementId: number | string | null = null,
  defaultDate: string | null = null,
  defaultParentId: number | string | null = null
): void {
  if (typeof document === 'undefined') return;
  const modal = document.getElementById('modal-element');
  if (!modal) return;
  const form = document.getElementById('form-element') as HTMLFormElement | null;
  form?.reset();

  refreshDynamicRefControls();

  const respSelect = document.getElementById('element-form-responsable') as HTMLSelectElement | null;
  const demSelect = document.getElementById('element-form-demandeur') as HTMLSelectElement | null;
  const execSelect = document.getElementById('element-form-executant') as HTMLSelectElement | null;
  const fourSelect = document.getElementById('element-form-fournisseur') as HTMLSelectElement | null;
  const stSelect = document.getElementById('element-form-sous-traitant') as HTMLSelectElement | null;
  const parentHiddenInput = document.getElementById('element-form-parent') as HTMLInputElement | null;
  const catSelect = document.getElementById('element-form-categorie') as HTMLInputElement | null;
  const prioSelect = document.getElementById('element-form-priorite') as HTMLSelectElement | null;
  const statSelect = document.getElementById('element-form-statut') as HTMLSelectElement | null;
  const etatSelect = document.getElementById('element-form-etat') as HTMLSelectElement | null;

  const fallbackRespId = AppState.personnes[0]?.id_personne || 1;
  refreshElementFormActorSelectsPreservingValues();

  closeParentTreePopover();
  parentPickerEditingElementId = elementId ? Number(elementId) : null;

  let lockBannerEl = document.getElementById('element-form-hierarchy-lock-hint') as HTMLElement | null;
  if (!lockBannerEl && form) {
    lockBannerEl = document.createElement('div');
    lockBannerEl.id = 'element-form-hierarchy-lock-hint';
    lockBannerEl.className = 'hierarchy-lock-banner';
    lockBannerEl.style.display = 'none';
    form.insertBefore(lockBannerEl, form.firstChild);
  }

  const delBtn = document.getElementById('btn-delete-element-modal') as HTMLButtonElement | null;
  let activeDescIdsForEdit: number[] = [];

  if (elementId) {
    const numId = Number(elementId);
    let t = AppState.elements.find((x) => x.id_element === numId);
    if (!t && numId < 0) {
      const absId = Math.abs(numId);
      const parentId100k = Math.floor(absId / 100000);
      const parentId10k = Math.floor(absId / 10000);
      t =
        (parentId100k > 0 ? AppState.elements.find((x) => x.id_element === parentId100k) : undefined) ||
        AppState.elements.find((x) => x.id_element === parentId10k);
    }
    if (!t) return;
    activeDescIdsForEdit = getActiveDescendantIdsLocal([t.id_element]);
    const respId = Number(t.id_responsable) || fallbackRespId;
    if (respSelect && !Array.from(respSelect.options).some((opt) => Number(opt.value) === respId)) {
      const extraOpt = document.createElement('option');
      extraOpt.value = String(respId);
      extraOpt.textContent = formatPersonName(respId);
      respSelect.appendChild(extraOpt);
    }
    const prioItem = getElementRefItem('priorites', t) || resolveRefItemBySystemCode('priorites', 'normale', 'Normale');
    const statItem = getElementRefItem('statuts', t) || resolveRefItemBySystemCode('statuts', 'active', 'Activé');
    const titleHdr = document.getElementById('modal-element-title');
    if (titleHdr) titleHdr.textContent = `Éditer l'Élément #${t.id_element}`;
    const idInp = document.getElementById('element-form-id') as HTMLInputElement | null;
    const dateInp = document.getElementById('element-form-date') as HTMLInputElement | null;
    const titreInp = document.getElementById('element-form-titre') as HTMLInputElement | HTMLTextAreaElement | null;
    const descInp = document.getElementById('element-form-desc') as HTMLTextAreaElement | null;
    const notesInp = document.getElementById('element-form-notes') as HTMLTextAreaElement | null;
    const durPrevInp = document.getElementById('element-form-duree-prevue') as HTMLInputElement | null;
    const durReelInp = document.getElementById('element-form-duree-reelle') as HTMLInputElement | null;

    if (idInp) idInp.value = String(t.id_element);
    if (dateInp) dateInp.value = t.date_prevue || getTodayISO();
    if (prioSelect && prioItem) prioSelect.value = prioItem.id;
    if (titreInp) titreInp.value = t.titre_element || '';
    if (statSelect && statItem) statSelect.value = statItem.id;
    if (etatSelect) {
      const matchedEtat = isEtatsModuleEnabledLocal() ? getElementRefItem('etats', t) : null;
      etatSelect.value = matchedEtat?.id || '';
    }
    const editCatIds = getElementCategoriesMeta(t).map((c) => c.id);
    renderElementFormCategoriesSelector(editCatIds);
    if (catSelect) catSelect.value = editCatIds[0] || '';
    setElementFormParentValue(t.parentId ? String(t.parentId) : '');
    if (descInp) descInp.value = t.desc || '';
    if (notesInp) notesInp.value = t.notes || '';
    if (respSelect) respSelect.value = String(respId);
    if (demSelect) demSelect.value = t.id_demandeur ? String(t.id_demandeur) : '';
    if (execSelect) execSelect.value = t.id_executant ? String(t.id_executant) : '';
    if (fourSelect) fourSelect.value = t.id_fournisseur ? String(t.id_fournisseur) : '';
    if (stSelect) stSelect.value = t.id_sous_traitant ? String(t.id_sous_traitant) : '';
    syncElementActorQuickButtonsState();
    if (durPrevInp) durPrevInp.value = String(t.duree_prevue || 0);
    if (durReelInp) durReelInp.value = String(t.duree_reelle || 0);
    setElementMediaEditorList(normalizeMediaListLocal(t.medias, t.photo));
    ensureRecurrenceBuilder(
      'element-recurrence-builder',
      createRecurrenceDraftFromElement(t, AppState.refTables)
    );

    if (statSelect) {
      Array.from(statSelect.options).forEach((opt) => {
        const refIt = findRefItem('statuts', opt.value);
        const isTerminal =
          refIt && (refIt.systemCode === 'termine' || refIt.systemCode === 'supprime');
        if (activeDescIdsForEdit.length > 0 && isTerminal && opt.value !== statItem?.id) {
          opt.disabled = true;
          if (!(opt.textContent || '').includes('🔒')) {
            opt.textContent = `${refIt.nom} (🔒 sous-éléments actifs)`;
          }
        } else {
          opt.disabled = false;
        }
      });
    }
  } else {
    const defPrio = resolveRefItemBySystemCode('priorites', 'normale', 'Normale');
    const defStat = resolveRefItemBySystemCode('statuts', 'active', 'Activé');
    const parentRef = defaultParentId
      ? AppState.elements.find((x) => x.id_element === Number(defaultParentId))
      : null;

    const titleHdr = document.getElementById('modal-element-title');
    if (titleHdr) {
      titleHdr.textContent = parentRef
        ? `Nouveau sous-élément (sous « ${parentRef.titre_element} »)`
        : 'Nouvel Élément';
    }
    const idInp = document.getElementById('element-form-id') as HTMLInputElement | null;
    const dateInp = document.getElementById('element-form-date') as HTMLInputElement | null;
    const durPrevInp = document.getElementById('element-form-duree-prevue') as HTMLInputElement | null;
    const durReelInp = document.getElementById('element-form-duree-reelle') as HTMLInputElement | null;
    const resolvedInitialDate = defaultDate || parentRef?.date_prevue || getTodayISO();

    if (idInp) idInp.value = '';
    if (dateInp) dateInp.value = resolvedInitialDate;
    if (prioSelect && defPrio) prioSelect.value = defPrio.id;
    if (statSelect && defStat) statSelect.value = defStat.id;
    if (etatSelect) etatSelect.value = '';
    ensureRecurrenceBuilder(
      'element-recurrence-builder',
      createInitialRecurrenceDraftForNewElement(resolvedInitialDate, '')
    );

    const parentCatIds = parentRef ? getElementCategoriesMeta(parentRef).map((c) => c.id) : [];
    const defaultCatIds =
      parentCatIds.length > 0
        ? parentCatIds
        : AppState.filterCategoryId && AppState.filterCategoryId !== '__none__'
          ? [AppState.filterCategoryId]
          : Array.isArray(AppState.multiCriteriaFilter?.categories)
            ? AppState.multiCriteriaFilter.categories.filter(
                (cid) => cid !== '__none__' && Boolean(findRefItem('categories', cid))
              )
            : [];
    renderElementFormCategoriesSelector(defaultCatIds);
    if (catSelect) catSelect.value = defaultCatIds[0] || '';
    if (parentHiddenInput) {
      setElementFormParentValue(parentRef ? String(parentRef.id_element) : '');
    }
    if (respSelect) respSelect.value = String(parentRef?.id_responsable || fallbackRespId);
    if (durPrevInp) durPrevInp.value = '0';
    if (durReelInp) durReelInp.value = '0';
    setElementMediaEditorList([]);
  }

  if (lockBannerEl) {
    if (activeDescIdsForEdit.length > 0) {
      lockBannerEl.style.display = 'block';
      lockBannerEl.innerHTML = `🔒 <strong>Intégrité hiérarchique :</strong> cet élément possède <strong>${activeDescIdsForEdit.length} sous-élément(s) actif(s)</strong> dans son arborescence. Vous devez d'abord les terminer ou les supprimer avant de pouvoir clôturer ou supprimer cet élément parent.`;
    } else {
      lockBannerEl.style.display = 'none';
      lockBannerEl.innerHTML = '';
    }
  }

  if (delBtn) {
    delBtn.style.display = elementId ? 'inline-flex' : 'none';
    const lockedDel = activeDescIdsForEdit.length > 0;
    delBtn.classList.toggle('is-hierarchy-locked', lockedDel);
    delBtn.setAttribute('aria-disabled', lockedDel ? 'true' : 'false');
    delBtn.title = lockedDel
      ? `Impossible de supprimer : ${activeDescIdsForEdit.length} sous-élément(s) actif(s) subsistent`
      : 'Supprimer cet élément';
  }
  const transferBtn = document.getElementById('btn-transfer-element-modal') as HTMLElement | null;
  if (transferBtn) transferBtn.style.display = elementId ? 'inline-flex' : 'none';
  const printElementBtn = document.getElementById('btn-print-element-fiche') as HTMLElement | null;
  if (printElementBtn) printElementBtn.style.display = elementId ? 'inline-flex' : 'none';

  syncElementActorQuickButtonsState();
  syncVisualViewportSafeArea();
  modal.classList.add('is-open');
  notifyElementModalOpenedForDraft();
  syncModalAutoExpandTextareas(modal);
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => syncModalAutoExpandTextareas(modal));
  }
}

export function handleElementFormSubmit(e: Event): void {
  e.preventDefault();
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  const idVal = (document.getElementById('element-form-id') as HTMLInputElement | null)?.value || '';
  const isEdit = !!idVal;
  const editId = isEdit ? Number(idVal) : null;

  const rawPrioVal =
    (document.getElementById('element-form-priorite') as HTMLSelectElement | null)?.value || '';
  const rawStatVal =
    (document.getElementById('element-form-statut') as HTMLSelectElement | null)?.value || '';
  const selectedCatIds = getSelectedElementFormCategoryIds()
    .map((cid) => findRefItem('categories', cid)?.id || '')
    .filter(Boolean);
  const rawParentVal =
    (document.getElementById('element-form-parent') as HTMLInputElement | null)?.value || '';

  const prioItem =
    findRefItem('priorites', rawPrioVal) ||
    resolveRefItemBySystemCode('priorites', 'normale', 'Normale');
  const statItem =
    findRefItem('statuts', rawStatVal) ||
    resolveRefItemBySystemCode('statuts', 'active', 'Activé');
  const etatsEnabled = isEtatsModuleEnabledLocal();
  const rawEtatVal = etatsEnabled ? ((document.getElementById('element-form-etat') as HTMLSelectElement | null)?.value?.trim() || '') : '';
  const etatItem = etatsEnabled && rawEtatVal ? findRefItem('etats', rawEtatVal) : null;

  const candidateParentId = rawParentVal ? Number(rawParentVal) : null;
  const canAssignFn = win?.AgendaLogic?.canAssignParentElement || canAssignParentElement;
  if (candidateParentId && canAssignFn) {
    if (!canAssignFn(AppState.elements, editId, candidateParentId)) {
      showToast('Lien hiérarchique invalide (référence circulaire détectée).', 'danger');
      return;
    }
  }

  if (
    isEdit &&
    editId &&
    (statItem?.systemCode === 'termine' || statItem?.systemCode === 'supprime')
  ) {
    const actionKind = statItem.systemCode === 'termine' ? 'complete' : 'trash';
    const validation = validateParentTransitionLocal([editId], actionKind);
    if (!validation.allowed) {
      showToast(validation.message, 'warning');
      return;
    }
  }

  const fallbackRespId = AppState.personnes[0]?.id_personne || 1;
  const photoHiddenVal =
    (document.getElementById('element-form-photo') as HTMLInputElement | null)?.value || '';
  const medias = normalizeMediaListLocal(elementFormMedias, photoHiddenVal);
  const primaryPhoto = getPrimaryPhotoFromMediasLocal(medias);

  const dateVal = (document.getElementById('element-form-date') as HTMLInputElement | null)?.value || getTodayISO();
  const titreVal = (document.getElementById('element-form-titre') as HTMLInputElement | HTMLTextAreaElement | null)?.value?.trim() || '';
  const descVal = (document.getElementById('element-form-desc') as HTMLTextAreaElement | null)?.value?.trim() || '';
  const notesVal = (document.getElementById('element-form-notes') as HTMLTextAreaElement | null)?.value?.trim() || '';
  const readActorSel = (id: string) => {
    const v = (document.getElementById(id) as HTMLSelectElement | null)?.value || '';
    return v === CREATE_NEW_PERSON_OPTION_VALUE ? '' : v;
  };
  const respVal = Number(readActorSel('element-form-responsable')) || 0;
  const demVal = readActorSel('element-form-demandeur');
  const execVal = readActorSel('element-form-executant');
  const fourVal = readActorSel('element-form-fournisseur');
  const stVal = readActorSel('element-form-sous-traitant');
  const durPrevVal = Number((document.getElementById('element-form-duree-prevue') as HTMLInputElement | null)?.value);
  const durReelVal = Number((document.getElementById('element-form-duree-reelle') as HTMLInputElement | null)?.value);

  const recBuilder = getRecurrenceBuilder('element-recurrence-builder');
  if (recBuilder) recBuilder.updateContext({ referenceDateIso: dateVal, previewTitle: titreVal });
  const recPatch = recBuilder ? buildElementRecurrencePatchFromDraft(recBuilder.getState(), AppState.refTables) : null;

  const elementData: Omit<AgendaElement, 'id_element' | 'selection'> = {
    date_prevue: dateVal,
    prioriteId: prioItem?.id || 'prio_normale',
    priorite: prioItem?.nom || 'Normale',
    titre_element: titreVal,
    photo: primaryPhoto,
    medias,
    statutId: statItem?.id || 'stat_active',
    statut: statItem?.nom || 'Activé',
    ...(etatItem ? { etatId: etatItem.id, etat: etatItem.nom } : {}),
    categoryIds: selectedCatIds,
    categorieId: selectedCatIds[0] || null,
    parentId: candidateParentId && candidateParentId > 0 ? candidateParentId : null,
    desc: descVal,
    notes: notesVal,
    id_responsable: respVal > 0 ? respVal : fallbackRespId,
    id_demandeur: Number(demVal) > 0 ? Number(demVal) : null,
    id_executant: Number(execVal) > 0 ? Number(execVal) : null,
    id_fournisseur: Number(fourVal) > 0 ? Number(fourVal) : null,
    id_sous_traitant: Number(stVal) > 0 ? Number(stVal) : null,
    duree_prevue: durPrevVal || 0,
    duree_reelle: durReelVal || 0,
    recursif: recPatch ? Boolean(recPatch.recursif) : false,
    recurrence_unit: 'aucune',
    recurrence_frequency: 1,
    recurrence_interval: 1,
    ...(recPatch || {}),
  };
  const effectiveIsRecurring = isElementEffectivelyRecurring(elementData, AppState.refTables);

  const prevElementsCountBeforeSave = AppState.elements.length;
  let prevEditedSnapshot: AgendaElement | null = null;
  let shiftedDescendantsOnSave = 0;

  if (isEdit && editId) {
    const idx = AppState.elements.findIndex((t) => t.id_element === editId);
    if (idx !== -1) {
      const prevElement = AppState.elements[idx];
      prevEditedSnapshot = snapshotElementForSurgicalPatch(prevElement);
      const prevDate = prevElement.date_prevue;
      const prevCode = getElementStatusCode(prevElement);
      const becomesCompletedRecurring =
        prevCode !== 'termine' && statItem?.systemCode === 'termine' && effectiveIsRecurring;

      if (becomesCompletedRecurring) {
        const activeStat = resolveRefItemBySystemCode('statuts', 'active', 'Activé');
        const nextDate = calculateNextOccurrence(elementData.date_prevue, elementData, getBusinessDaysConfig());
        const maxId = Math.max(...AppState.elements.map((t) => t.id_element || 0), 0);
        const nextOccurrence: AgendaElement = {
          ...prevElement,
          ...elementData,
          id_element: maxId + 1,
          date_prevue: nextDate,
          ...resolvePreservedRecurringStatus(prevElement, activeStat),
          selection: false,
          duree_reelle: 0,
          recursif: true,
          medias: medias.map((m) => ({ ...m })),
        };
        if (!etatItem) { delete nextOccurrence.etat; delete nextOccurrence.etatId; }
        delete nextOccurrence.ordre;
        if (AppState.intraDayOrderMap) {
          const mig = migrateIntraDayOrderMapOnRecurringAdvance(AppState.intraDayOrderMap, editId, nextOccurrence.id_element, nextDate);
          AppState.intraDayOrderMap = mig.nextMap;
          if (typeof mig.promotedNextMasterOrder === 'number') nextOccurrence.ordre = mig.promotedNextMasterOrder;
          saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
        }
        const completedMaster = resetElementRecurrenceToNone({ ...prevElement, ...elementData, id_element: editId, recursif: false });
        if (!etatItem) { delete completedMaster.etat; delete completedMaster.etatId; }
        AppState.elements[idx] = completedMaster;
        AppState.elements.push(nextOccurrence);
        if (prevDate && elementData.date_prevue && prevDate !== elementData.date_prevue) {
          shiftElementDescendantsDatesLocal(editId, prevDate, elementData.date_prevue);
        }
        showToast(`Élément #${editId} terminé (passé en ponctuel) et prochaine occurrence planifiée le ${formatDateFR(nextDate)}.`, 'success');
      } else {
        AppState.elements = AppState.elements.filter((t, i) => i === idx || t.id_element !== editId);
        const mergedUpdated: AgendaElement = {
          ...prevElement, ...elementData, id_element: editId,
          ...(statItem?.systemCode === 'supprime' ? { updatedAt: new Date().toISOString() } : {}),
        };
        if (!etatItem) { delete mergedUpdated.etat; delete mergedUpdated.etatId; }
        AppState.elements[idx] = mergedUpdated.recurrence_unit === 'aucune' ? resetElementRecurrenceToNone(mergedUpdated) : mergedUpdated;
        if (!effectiveIsRecurring && isElementEffectivelyRecurring(prevElement, AppState.refTables) && AppState.intraDayOrderMap) {
          AppState.intraDayOrderMap = purgeObsoleteVirtualIntraDayKeys(AppState.intraDayOrderMap, [editId]);
          saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
        }
        const shiftedSubElements = prevDate && elementData.date_prevue && prevDate !== elementData.date_prevue
          ? shiftElementDescendantsDatesLocal(editId, prevDate, elementData.date_prevue) : 0;
        shiftedDescendantsOnSave = shiftedSubElements;
        if (prevDate && elementData.date_prevue && prevDate !== elementData.date_prevue && getRecurrenceExceptionParentId(prevElement)) {
          const recRes = reconcileMovedRecurringException(AppState.elements, editId, elementData.date_prevue, {
            existingIntraDayMap: AppState.intraDayOrderMap, config: getBusinessDaysConfig(), refTables: AppState.refTables,
          });
          AppState.elements = recRes.elements;
          AppState.intraDayOrderMap = recRes.nextMap;
          saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
          if (recRes.reabsorbedToVirtual && recRes.deletedExceptionId) {
            purgeElementUiStateKeysLocal([recRes.deletedExceptionId]);
            (typeof window !== 'undefined' ? (window as any) : undefined)?.OfflineDB?.recordDeletedElementIds?.(AppState.activeAgendaId, [recRes.deletedExceptionId]);
          }
        }
        showToast(shiftedSubElements > 0 ? `Élément #${editId} mis à jour (${shiftedSubElements} sous-élément(s) décalé(s) du même écart).` : `Élément #${editId} mis à jour.`, 'success');
      }
    }
  } else {
    const maxId = Math.max(...AppState.elements.map((t) => t.id_element || 0), 0);
    const newElement: AgendaElement = { ...elementData, id_element: maxId + 1, selection: false };
    AppState.elements.push(newElement);
    showToast(newElement.parentId ? `Sous-élément #${newElement.id_element} rattaché à #${newElement.parentId}.` : `Nouvel élément #${newElement.id_element} ajouté.`, 'success');
  }

  let reopenedAncestorCount = 0;
  if (elementData.parentId && elementData.parentId > 0) {
    const affectedId = isEdit && editId ? editId : AppState.elements[AppState.elements.length - 1]?.id_element;
    if (affectedId && affectedId > 0 && statItem?.systemCode !== 'termine' && statItem?.systemCode !== 'supprime') {
      reopenedAncestorCount = reopenAncestorsForActiveElementsLocal([affectedId]).length;
    }
    expandElementAncestorsInAccordionUI(elementData.parentId, elementData.date_prevue || '');
  }
  defaultIncrementalProjectionCache.clear();
  AppState.elements = sortElements(AppState.elements);
  void saveStateToStorage({ immediate: true });
  closeModal('modal-element');
  renderOrPatchSingleElement(isEdit ? editId : null, prevEditedSnapshot, renderActiveView, {
    elementsLengthChanged: AppState.elements.length !== prevElementsCountBeforeSave,
    forceFullRender: shiftedDescendantsOnSave > 0 || reopenedAncestorCount > 0,
  });
  renderAgendasList();
}

/* ==========================================================================
   MULTI-MÉDIAS (MAX 3 PHOTOS/VIDÉOS), CAMÉRA WEBRTC & VISIONNEUSE PLEIN ÉCRAN
   ========================================================================== */
export function stopCameraStream(): void {
  if (activeCameraRecTimer) {
    clearTimeout(activeCameraRecTimer);
    activeCameraRecTimer = null;
  }
  if (activeMediaRecorder && activeMediaRecorder.state !== 'inactive') {
    try {
      activeMediaRecorder.stop();
    } catch {
      // Ignore
    }
  }
  activeMediaRecorder = null;
  recordedVideoChunks = [];
  if (typeof document !== 'undefined') {
    const recStatusEl = document.getElementById('camera-rec-status') as HTMLElement | null;
    if (recStatusEl) recStatusEl.style.display = 'none';
  }
  if (activeCameraStream) {
    activeCameraStream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore
      }
    });
    activeCameraStream = null;
  }
  if (typeof document !== 'undefined') {
    const videoEl = document.getElementById('personne-camera-preview') as HTMLVideoElement | null;
    if (videoEl) {
      videoEl.srcObject = null;
    }
  }
}

function renderMediaEditorGallery(params: {
  containerId: string;
  quotaId: string;
  hiddenId: string;
  removeBtnId: string;
  medias: MediaItem[];
  title: string;
  onRemoveIndex: (idx: number) => void;
}): void {
  if (typeof document === 'undefined') return;
  const list = normalizeMediaListLocal(params.medias);
  const hidden = document.getElementById(params.hiddenId) as HTMLInputElement | null;
  const quotaEl = document.getElementById(params.quotaId);
  const removeBtn = document.getElementById(params.removeBtnId) as HTMLElement | null;
  const gallery = document.getElementById(params.containerId);

  if (hidden) hidden.value = getPrimaryPhotoFromMediasLocal(list);
  if (quotaEl) quotaEl.textContent = `${list.length} / ${MAX_MEDIA_ITEMS}`;
  if (removeBtn) removeBtn.style.display = list.length > 0 ? 'inline-flex' : 'none';
  if (!gallery) return;

  if (list.length === 0) {
    gallery.innerHTML = '';
    return;
  }

  gallery.innerHTML = list
    .map(
      (m, idx) => `
      <div class="media-thumb-card clickable-media-thumb" data-media-idx="${idx}" title="Cliquer pour agrandir (${idx + 1}/${list.length})">
        ${
          m.kind === 'video'
            ? `<video src="${escapeHtml(m.dataUrl)}" muted playsinline preload="metadata"></video><span class="media-video-badge">🎥</span>`
            : `<img src="${escapeHtml(m.dataUrl)}" alt="Média ${idx + 1}" />`
        }
        <button type="button" class="media-thumb-delete" data-remove-idx="${idx}" title="Retirer ce média" aria-label="Retirer le média ${idx + 1}">${clayIconSvg('44B', { size: 16 })}</button>
      </div>
    `
    )
    .join('');

  gallery.querySelectorAll<HTMLElement>('.media-thumb-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.media-thumb-delete')) return;
      const idx = Number(card.dataset.mediaIdx) || 0;
      openMediaViewerModal(list, idx, params.title);
    });
  });

  gallery.querySelectorAll<HTMLButtonElement>('.media-thumb-delete').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.removeIdx);
      if (Number.isFinite(idx)) params.onRemoveIndex(idx);
    });
  });
}

export function setElementMediaEditorList(list: MediaItem[]): void {
  elementFormMedias = normalizeMediaListLocal(list);
  const titleEl =
    typeof document !== 'undefined'
      ? (document.getElementById('element-form-titre') as HTMLInputElement | null)
      : null;
  const elementTitle = titleEl?.value?.trim() || "Médias de l'élément";
  renderMediaEditorGallery({
    containerId: 'element-media-gallery',
    quotaId: 'element-media-quota-badge',
    hiddenId: 'element-form-photo',
    removeBtnId: 'btn-element-remove-photo',
    medias: elementFormMedias,
    title: elementTitle,
    onRemoveIndex: (idx) => {
      elementFormMedias = elementFormMedias.filter((_, i) => i !== idx);
      setElementMediaEditorList(elementFormMedias);
      showToast("Média retiré de l'élément.", 'info');
    },
  });
  scheduleFormDraftCapture('element');
}

export function setPersonMediaEditorList(list: MediaItem[]): void {
  personFormMedias = normalizeMediaListLocal(list);
  const prenomEl =
    typeof document !== 'undefined'
      ? (document.getElementById('personne-form-prenom') as HTMLInputElement | null)
      : null;
  const nomEl =
    typeof document !== 'undefined'
      ? (document.getElementById('personne-form-nom') as HTMLInputElement | null)
      : null;
  const fullName =
    `${prenomEl?.value?.trim() || ''} ${nomEl?.value?.trim() || ''}`.trim() ||
    'Médias de la personne';
  renderMediaEditorGallery({
    containerId: 'personne-media-gallery',
    quotaId: 'personne-media-quota-badge',
    hiddenId: 'personne-form-photo',
    removeBtnId: 'btn-personne-remove-photo',
    medias: personFormMedias,
    title: fullName,
    onRemoveIndex: (idx) => {
      personFormMedias = personFormMedias.filter((_, i) => i !== idx);
      setPersonMediaEditorList(personFormMedias);
      showToast('Média retiré de la fiche.', 'info');
    },
  });
  scheduleFormDraftCapture('personne');
}

function getEditorMediaList(target: 'element' | 'person'): MediaItem[] {
  return target === 'element' ? elementFormMedias : personFormMedias;
}

function setEditorMediaList(target: 'element' | 'person', nextList: MediaItem[]): void {
  if (target === 'element') setElementMediaEditorList(nextList);
  else setPersonMediaEditorList(nextList);
}

function appendMediaItemToEditor(target: 'element' | 'person', item: MediaItem): boolean {
  const current = getEditorMediaList(target);
  if (current.length >= MAX_MEDIA_ITEMS) {
    showToast(
      `Quota maximum atteint (${MAX_MEDIA_ITEMS} médias max). Supprimez-en un d'abord.`,
      'warning'
    );
    return false;
  }
  setEditorMediaList(target, [...current, item]);
  return true;
}

async function compressCanvasToJpegDataUrl(
  sourceCanvas: HTMLCanvasElement,
  maxBytes = 50000
): Promise<string> {
  let quality = 0.82;
  let dataUrl = sourceCanvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > maxBytes * 1.37 && quality > 0.3) {
    quality -= 0.12;
    dataUrl = sourceCanvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

async function compressImageFileToDataUrl(
  file: File,
  maxSize = 320,
  maxBytes = 50000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format image non reconnu.'));
      img.onload = async () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas non disponible'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(await compressCanvasToJpegDataUrl(canvas, maxBytes));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier média.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
}

export async function handleMediaFilesSelection(
  fileList: FileList | File[] | null | undefined,
  target: 'element' | 'person'
): Promise<void> {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;

  const current = getEditorMediaList(target);
  const remaining = MAX_MEDIA_ITEMS - current.length;
  if (remaining <= 0) {
    showToast(`Maximum ${MAX_MEDIA_ITEMS} médias autorisés.`, 'warning');
    return;
  }

  const toProcess = files.slice(0, remaining);
  const nextItems: MediaItem[] = [];
  for (const file of toProcess) {
    const fname = String(file?.name || '').trim();
    const ftype = String(file?.type || '').trim().toLowerCase();
    if (/\.svgz?$/i.test(fname) || ftype.includes('svg')) {
      showToast(
        `Erreur de sécurité : le format SVG ("${fname || 'fichier.svg'}") n'est pas autorisé dans les médias.`,
        'danger'
      );
      continue;
    }
    const isVideo = ftype.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogg)$/i.test(fname);
    const isImage =
      !isVideo &&
      (ftype.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(fname));
    if (!isVideo && !isImage) {
      showToast(
        `Erreur d'import média : format non reconnu pour "${fname || 'fichier'}".`,
        'danger'
      );
      continue;
    }
    try {
      if (isVideo) {
        if (!file.size || file.size > 4.5 * 1024 * 1024) {
          showToast(`Vidéo "${fname}" invalide ou trop volumineuse (max 4,5 Mo).`, 'warning');
          continue;
        }
        const dataUrl = await readBlobAsDataUrl(file);
        if (!isSafeMediaUrlLocal(dataUrl)) {
          throw new Error('Contenu vidéo non pris en charge.');
        }
        nextItems.push({
          id: `vid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'video',
          dataUrl,
          mimeType: ftype || 'video/webm',
          name: fname,
        });
      } else {
        if (!file.size || file.size > 15 * 1024 * 1024) {
          showToast(`Image "${fname}" invalide ou trop volumineuse (max 15 Mo).`, 'warning');
          continue;
        }
        const compressed = await compressImageFileToDataUrl(
          file,
          target === 'element' ? 320 : 280,
          target === 'element' ? 45000 : 50000
        );
        if (!isSafeMediaUrlLocal(compressed)) {
          throw new Error('Contenu image non pris en charge.');
        }
        nextItems.push({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'image',
          dataUrl: compressed,
          mimeType: 'image/jpeg',
          name: fname,
        });
      }
    } catch (mediaErr: any) {
      showToast(
        `Erreur de lecture du média "${fname || 'fichier'}" : ${mediaErr?.message || String(mediaErr)}`,
        'danger'
      );
    }
  }

  if (nextItems.length > 0) {
    setEditorMediaList(target, [...current, ...nextItems]);
    showToast(
      files.length > remaining
        ? `${nextItems.length} média(s) ajouté(s) (plafond de ${MAX_MEDIA_ITEMS} atteint).`
        : `${nextItems.length} média(s) ajouté(s) (${current.length + nextItems.length}/${MAX_MEDIA_ITEMS}).`,
      'success'
    );
  }
}

function updateCameraControlsUI(): void {
  if (typeof document === 'undefined') return;
  document
    .getElementById('btn-camera-mode-photo')
    ?.classList.toggle('is-active', activeCameraMode === 'photo');
  document
    .getElementById('btn-camera-mode-video')
    ?.classList.toggle('is-active', activeCameraMode === 'video');
  document
    .getElementById('btn-camera-facing-env')
    ?.classList.toggle('is-active', activeCameraFacing === 'environment');
  document
    .getElementById('btn-camera-facing-user')
    ?.classList.toggle('is-active', activeCameraFacing === 'user');
  const snapBtn = document.getElementById('btn-camera-snap');
  if (snapBtn) {
    if (activeMediaRecorder && activeMediaRecorder.state === 'recording') {
      snapBtn.innerHTML = `${clayIconSvg('40B', { size: 18 })} Arrêter &amp; valider`;
    } else if (activeCameraMode === 'video') {
      snapBtn.innerHTML = `${clayIconSvg('67B', { size: 18 })} Enregistrer (4s max)`;
    } else {
      snapBtn.innerHTML = `${clayIconSvg('64B', { size: 18 })} Capturer photo`;
    }
  }
}

async function startActiveCameraStream(): Promise<void> {
  if (typeof document === 'undefined') return;
  const errEl = document.getElementById('camera-capture-error') as HTMLElement | null;
  const videoEl = document.getElementById('personne-camera-preview') as HTMLVideoElement | null;
  const snapBtn = document.getElementById('btn-camera-snap') as HTMLButtonElement | null;
  if (errEl && errEl.dataset.persistentError !== '1') {
    errEl.style.display = 'none';
    errEl.textContent = '';
  }
  if (snapBtn) snapBtn.disabled = true;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    renderPersistentInlineError(
      errEl,
      "La caméra n'est pas disponible dans ce navigateur. Utilisez l'import de fichiers."
    );
    return;
  }
  try {
    stopCameraStream();
    const wantAudio = activeCameraMode === 'video';
    try {
      activeCameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: activeCameraFacing } },
        audio: wantAudio,
      });
    } catch {
      activeCameraStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
    if (videoEl) {
      videoEl.srcObject = activeCameraStream;
    }
    if (errEl) renderPersistentInlineError(errEl, '');
    if (snapBtn) snapBtn.disabled = false;
    updateCameraControlsUI();
  } catch (err: any) {
    renderPersistentInlineError(
      errEl,
      'Accès caméra refusé ou indisponible (' + (err?.message || 'Permission requise') + ').'
    );
  }
}

export async function openWebcamCaptureModal(target?: 'element' | 'person'): Promise<void> {
  if (target) activeCameraTarget = target;
  const current = getEditorMediaList(activeCameraTarget);
  if (current.length >= MAX_MEDIA_ITEMS) {
    showToast(
      `Quota maximum atteint (${MAX_MEDIA_ITEMS} médias). Retirez un média avant d'en capturer un nouveau.`,
      'warning'
    );
    return;
  }
  updateCameraControlsUI();
  openModal('modal-camera-capture');
  await startActiveCameraStream();
}

async function handleCameraSnapOrRecord(): Promise<void> {
  if (typeof document === 'undefined') return;
  const videoEl = document.getElementById('personne-camera-preview') as HTMLVideoElement | null;
  if (!videoEl || !activeCameraStream) {
    showToast('Flux caméra non prêt.', 'warning');
    return;
  }

  if (activeCameraMode === 'video') {
    if (activeMediaRecorder && activeMediaRecorder.state === 'recording') {
      try {
        activeMediaRecorder.stop();
      } catch {
        // Ignore
      }
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      showToast(
        "L'enregistrement vidéo direct n'est pas supporté par ce navigateur.",
        'warning'
      );
      return;
    }
    recordedVideoChunks = [];
    const recStatusEl = document.getElementById('camera-rec-status') as HTMLElement | null;
    const mimeCandidates = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    try {
      activeMediaRecorder = chosenMime
        ? new MediaRecorder(activeCameraStream, {
            mimeType: chosenMime,
            videoBitsPerSecond: 450000,
          })
        : new MediaRecorder(activeCameraStream);
    } catch {
      activeMediaRecorder = new MediaRecorder(activeCameraStream);
    }

    const recorderRef = activeMediaRecorder;
    recorderRef.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recordedVideoChunks.push(ev.data);
    };
    recorderRef.onstop = async () => {
      if (activeCameraRecTimer) {
        clearTimeout(activeCameraRecTimer);
        activeCameraRecTimer = null;
      }
      if (recStatusEl) recStatusEl.style.display = 'none';
      const blob = new Blob(recordedVideoChunks, {
        type: recorderRef.mimeType || 'video/webm',
      });
      activeMediaRecorder = null;
      updateCameraControlsUI();
      if (blob.size > 0) {
        const dataUrl = await readBlobAsDataUrl(blob);
        appendMediaItemToEditor(activeCameraTarget, {
          id: `rec_${Date.now()}`,
          kind: 'video',
          dataUrl,
          mimeType: blob.type || 'video/webm',
        });
        showToast('Courte vidéo enregistrée et ajoutée !', 'success');
        closeModal('modal-camera-capture');
      }
    };

    recorderRef.start(250);
    if (recStatusEl) recStatusEl.style.display = 'block';
    updateCameraControlsUI();
    activeCameraRecTimer = setTimeout(() => {
      if (activeMediaRecorder && activeMediaRecorder.state === 'recording') {
        try {
          activeMediaRecorder.stop();
        } catch {
          // Ignore
        }
      }
    }, 4000);
    return;
  }

  if (!videoEl.videoWidth || !videoEl.videoHeight) {
    showToast('Flux vidéo non prêt.', 'warning');
    return;
  }
  const isElementTarget = activeCameraTarget === 'element';
  const maxDim = isElementTarget ? 320 : 280;
  const maxBytes = isElementTarget ? 45000 : 50000;
  const scale = Math.min(1, maxDim / Math.max(videoEl.videoWidth, videoEl.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(videoEl.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(videoEl.videoHeight * scale));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const dataUrl = await compressCanvasToJpegDataUrl(canvas, maxBytes);
    appendMediaItemToEditor(activeCameraTarget, {
      id: `cam_${Date.now()}`,
      kind: 'image',
      dataUrl,
      mimeType: 'image/jpeg',
    });
    showToast('Photo capturée et ajoutée !', 'success');
  }
  closeModal('modal-camera-capture');
}

function applyMediaViewerZoom(nextZoom: number): void {
  if (typeof document === 'undefined') return;
  viewerZoom = Math.min(3, Math.max(0.5, Math.round(nextZoom * 100) / 100));
  const imgEl = document.getElementById('media-viewer-img') as HTMLElement | null;
  const vidEl = document.getElementById('media-viewer-video') as HTMLElement | null;
  const resetBtn = document.getElementById('btn-media-zoom-reset');
  const transformVal = `scale(${viewerZoom})`;
  if (imgEl && imgEl.style.display !== 'none') imgEl.style.transform = transformVal;
  if (vidEl && vidEl.style.display !== 'none') vidEl.style.transform = transformVal;
  if (resetBtn) resetBtn.textContent = `${Math.round(viewerZoom * 100)}%`;
}

function renderMediaViewerSlide(): void {
  if (typeof document === 'undefined') return;
  const total = viewerMedias.length;
  if (total === 0) return;
  viewerIndex = ((viewerIndex % total) + total) % total;
  const item = viewerMedias[viewerIndex];

  const titleEl = document.getElementById('media-viewer-title');
  const counterEl = document.getElementById('media-viewer-counter');
  const imgEl = document.getElementById('media-viewer-img') as HTMLImageElement | null;
  const vidEl = document.getElementById('media-viewer-video') as HTMLVideoElement | null;
  const prevBtn = document.getElementById('btn-media-viewer-prev') as HTMLElement | null;
  const nextBtn = document.getElementById('btn-media-viewer-next') as HTMLElement | null;
  const thumbsEl = document.getElementById('media-viewer-thumbs') as HTMLElement | null;

  if (titleEl) titleEl.textContent = viewerTitle || 'Aperçu média';
  if (counterEl) counterEl.textContent = `${viewerIndex + 1} / ${total}`;

  if (vidEl) {
    try {
      vidEl.pause();
    } catch {
      // Ignore
    }
  }

  if (item.kind === 'video') {
    if (imgEl) {
      imgEl.style.display = 'none';
      imgEl.src = '';
      imgEl.style.transform = 'scale(1)';
    }
    if (vidEl) {
      vidEl.src = item.dataUrl;
      vidEl.style.display = 'block';
      vidEl.style.transform = 'scale(1)';
    }
  } else {
    if (vidEl) {
      vidEl.style.display = 'none';
      vidEl.removeAttribute('src');
      vidEl.style.transform = 'scale(1)';
    }
    if (imgEl) {
      imgEl.src = item.dataUrl;
      imgEl.style.display = 'block';
      imgEl.style.transform = 'scale(1)';
    }
  }
  applyMediaViewerZoom(1);

  if (prevBtn) prevBtn.style.display = total > 1 ? 'inline-flex' : 'none';
  if (nextBtn) nextBtn.style.display = total > 1 ? 'inline-flex' : 'none';

  if (thumbsEl) {
    thumbsEl.style.display = total > 1 ? 'flex' : 'none';
    thumbsEl.innerHTML = viewerMedias
      .map(
        (m, idx) => `
      <button type="button" class="media-viewer-thumb-btn ${idx === viewerIndex ? 'is-active' : ''}" data-viewer-idx="${idx}" title="Média ${idx + 1}" aria-label="Afficher média ${idx + 1}">
        ${
          m.kind === 'video'
            ? `<video src="${escapeHtml(m.dataUrl)}" muted playsinline preload="metadata"></video>`
            : `<img src="${escapeHtml(m.dataUrl)}" alt="Miniature ${idx + 1}" />`
        }
      </button>
    `
      )
      .join('');
    thumbsEl.querySelectorAll<HTMLButtonElement>('.media-viewer-thumb-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewerIndex = Number(btn.dataset.viewerIdx) || 0;
        renderMediaViewerSlide();
      });
    });
  }
}

export function openMediaViewerModal(
  medias: MediaItem[] | string | null | undefined,
  startIdx = 0,
  title = 'Aperçu média'
): void {
  const normalized = normalizeMediaListLocal(medias);
  if (normalized.length === 0) return;
  viewerMedias = normalized;
  viewerIndex = Math.max(0, Math.min(normalized.length - 1, Number(startIdx) || 0));
  viewerTitle = title || 'Aperçu média';
  viewerZoom = 1;
  renderMediaViewerSlide();
  openModal('modal-media-viewer');
}

/* ==========================================================================
   SÉLECTEUR ARBORESCENT D'ÉLÉMENT PARENT (SANS #ID, PLIÉ PAR DÉFAUT, TRI ACTIF)
   ========================================================================== */
export function simulateParentPickerElementsLocal(
  editId: number | null | undefined,
  pendingParentId?: number | null
): AgendaElement[] {
  if (pendingParentId === undefined) return AppState.elements || [];
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const simFn = win?.AgendaLogic?.simulateElementParentSelection || simulateElementParentSelection;
  if (simFn) {
    return simFn(AppState.elements || [], editId, pendingParentId);
  }
  const normEdit = editId && Number(editId) > 0 ? Math.trunc(Number(editId)) : null;
  const normParent =
    pendingParentId && Number(pendingParentId) > 0 ? Math.trunc(Number(pendingParentId)) : null;
  if (normEdit !== null) {
    return (AppState.elements || []).map((t) =>
      !t || t.isVirtualRecurrence || t.id_element !== normEdit ? t : { ...t, parentId: normParent }
    );
  }
  if (normParent !== null) {
    return [
      ...(AppState.elements || []),
      {
        id_element: 999999,
        titre_element: '__draft__',
        parentId: normParent,
        statut: 'Activé',
        priorite: 'Normale',
        recurrence_unit: 'aucune',
        date_prevue: '2099-01-01',
        selection: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
        recursif: false,
      },
    ];
  }
  return AppState.elements || [];
}

export function buildParentPickerTreeLocal(
  editId: number | null | undefined,
  pendingParentId: number | null | undefined = undefined
): any[] {
  const sortFn = (arr: AgendaElement[]) =>
    sortElements(arr, AppState.customSortConfig, AppState.intraDayOrderMap);
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const buildFn = win?.AgendaLogic?.buildParentPickerTree || buildParentPickerTree;
  if (buildFn) {
    return buildFn(AppState.elements || [], editId, {
      sortFn,
      refTables: AppState.refTables,
      hideCompleted: !areCompletedElementsDisplayedLocal(),
      ...(pendingParentId !== undefined ? { pendingParentId } : {}),
    });
  }
  const simulatedElements = simulateParentPickerElementsLocal(editId, pendingParentId);
  const eligible = (AppState.elements || []).filter((cand) => {
    if (!cand || cand.isVirtualRecurrence || !(cand.id_element > 0)) return false;
    if (cand.isTrash || getElementStatusCode(cand) === 'supprime') return false;
    if (editId && cand.id_element === Number(editId)) return false;
    return true;
  });
  const byId = new Map(eligible.map((t) => [t.id_element, t]));
  const kidsMap = new Map<number, AgendaElement[]>();
  const roots: AgendaElement[] = [];
  eligible.forEach((t) => {
    const pid =
      typeof t.parentId === 'number' && t.parentId > 0 && t.parentId !== t.id_element
        ? Math.trunc(t.parentId)
        : null;
    if (pid && byId.has(pid)) {
      const arr = kidsMap.get(pid) || [];
      arr.push(t);
      kidsMap.set(pid, arr);
    } else {
      roots.push(t);
    }
  });
  const buildNode = (t: AgendaElement, depth: number, visited: Set<number>): any => {
    const next = new Set(visited);
    next.add(t.id_element);
    const kids = sortFn(kidsMap.get(t.id_element) || [])
      .filter((k) => !next.has(k.id_element))
      .map((k) => buildNode(k, depth + 1, next));
    const counts = getSubElementCountsLocal(t, simulatedElements, false);
    const isBranch = kids.length > 0 || counts.totalSubElements > 0;
    const nodeKind = isBranch ? 'branch' : 'leaf';
    return {
      element: t,
      id: t.id_element,
      label: getFormattedElementTitleLocal(t, simulatedElements),
      depth,
      totalSubElementCount: counts.totalSubElements,
      activeSubElementCount: counts.activeSubElements,
      nodeKind,
      isBranch,
      isLeaf: !isBranch,
      children: kids,
    };
  };
  return sortFn(roots).map((r) => buildNode(r, 0, new Set()));
}

export function setElementFormParentValue(rawVal: string | number | null | undefined): void {
  if (typeof document === 'undefined') return;
  const cleanVal = rawVal ? String(rawVal).trim() : '';
  const hiddenInput = document.getElementById('element-form-parent') as HTMLInputElement | null;
  const trigger = document.getElementById('element-form-parent-trigger');
  const triggerText = document.getElementById('element-form-parent-trigger-text');
  if (hiddenInput) hiddenInput.value = cleanVal;
  const pendingParentId = cleanVal ? Number(cleanVal) : null;
  const simulatedElements = simulateParentPickerElementsLocal(
    parentPickerEditingElementId,
    pendingParentId
  );
  if (triggerText) {
    if (!cleanVal) {
      triggerText.textContent = '(Aucun — Élément racine)';
      if (trigger) trigger.removeAttribute('data-selected-tree-kind');
    } else {
      const pElement = (AppState.elements || []).find(
        (t) => !t.isVirtualRecurrence && t.id_element === pendingParentId
      );
      if (pElement) {
        const kind = getElementTreeNodeKindLocal(pElement, simulatedElements, false);
        triggerText.textContent = getFormattedElementTitleLocal(pElement, simulatedElements);
        if (trigger) trigger.setAttribute('data-selected-tree-kind', kind);
      } else {
        triggerText.textContent = '(Aucun — Élément racine)';
        if (trigger) trigger.removeAttribute('data-selected-tree-kind');
      }
    }
  }
  scheduleFormDraftCapture('element');
}

export function closeParentTreePopover(): void {
  if (typeof document === 'undefined') return;
  const popover = document.getElementById('element-form-parent-popover') as HTMLElement | null;
  const trigger = document.getElementById('element-form-parent-trigger');
  if (popover) popover.hidden = true;
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

function renderParentTreePopover(): void {
  if (typeof document === 'undefined') return;
  const popover = document.getElementById('element-form-parent-popover');
  if (!popover) return;
  const hiddenInput = document.getElementById('element-form-parent') as HTMLInputElement | null;
  const selectedVal = hiddenInput?.value || '';
  const pendingParentId = selectedVal ? Number(selectedVal) : null;
  const treeNodes = buildParentPickerTreeLocal(parentPickerEditingElementId, pendingParentId);

  const renderNodeHtml = (node: any): string => {
    const hasKids = Array.isArray(node.children) && node.children.length > 0;
    const nodeKind =
      node.nodeKind || (hasKids || (node.totalSubElementCount || 0) > 0 ? 'branch' : 'leaf');
    const isExpanded = hasKids && parentPickerExpandedIds.has(node.id);
    const isSelected = selectedVal === String(node.id);
    const indentPx = 4 + node.depth * 18;
    return `
      <div class="parent-tree-node ${nodeKind === 'branch' ? 'is-branch-node' : 'is-leaf-node'}" data-node-id="${node.id}" data-tree-kind="${nodeKind}">
        <div class="parent-tree-row ${nodeKind === 'branch' ? 'is-branch-row' : 'is-leaf-row'}" style="padding-left: ${indentPx}px;">
          ${
            hasKids
              ? `
            <button type="button" class="parent-tree-toggle" data-toggle-node-id="${node.id}" aria-expanded="${isExpanded ? 'true' : 'false'}" title="${isExpanded ? 'Replier les sous-éléments' : 'Déplier les sous-éléments'}" aria-label="${isExpanded ? 'Replier' : 'Déplier'} ${escapeHtml(node.element.titre_element)}">${renderChevronSvgHtml()}</button>
          `
              : `<span class="parent-tree-leaf-spacer" aria-hidden="true"></span>`
          }
          <button type="button" class="parent-tree-option ${nodeKind === 'branch' ? 'is-branch-element' : 'is-leaf-element'} ${isSelected ? 'is-selected' : ''}" role="treeitem" aria-level="${node.depth + 1}" aria-selected="${isSelected ? 'true' : 'false'}" ${hasKids ? `aria-expanded="${isExpanded ? 'true' : 'false'}"` : ''} data-parent-id="${node.id}" data-tree-kind="${nodeKind}" title="${escapeHtml(node.label)}"><span class="parent-tree-option-label">${escapeHtml(node.label)}</span></button>
        </div>
        ${
          hasKids && isExpanded
            ? `
          <div class="parent-tree-children" role="group">
            ${node.children.map(renderNodeHtml).join('')}
          </div>
        `
            : ''
        }
      </div>
    `;
  };

  const isRootSelected = !selectedVal;
  popover.innerHTML = `
    <div class="parent-tree-popover-topbar">
      <span class="parent-tree-popover-title">Élément parent</span>
      <button type="button" class="popover-close-btn" data-close-parent-popover="1" title="Fermer" aria-label="Fermer">${clayIconSvg('44B', { size: 18 })}</button>
    </div>
    <button type="button" class="parent-tree-option parent-tree-root-option ${isRootSelected ? 'is-selected' : ''}" role="treeitem" aria-level="1" aria-selected="${isRootSelected ? 'true' : 'false'}" data-parent-id="" title="(Aucun — Élément racine)"><span class="parent-tree-option-label">(Aucun — Élément racine)</span></button>
    ${
      treeNodes.length > 0
        ? treeNodes.map(renderNodeHtml).join('')
        : '<div class="parent-tree-empty">Aucun autre élément disponible comme élément parent.</div>'
    }
  `;
}

export function openParentTreePopover(): void {
  if (typeof document === 'undefined') return;
  const popover = document.getElementById('element-form-parent-popover') as HTMLElement | null;
  const trigger = document.getElementById('element-form-parent-trigger');
  if (!popover || !trigger) return;
  parentPickerExpandedIds.clear();
  renderParentTreePopover();
  popover.hidden = false;
  trigger.setAttribute('aria-expanded', 'true');
}

export function setupParentTreePicker(): void {
  if (typeof document === 'undefined' || parentTreePickerBound) return;
  const picker = document.getElementById('element-form-parent-picker');
  const trigger = document.getElementById('element-form-parent-trigger') as HTMLElement | null;
  const popover = document.getElementById('element-form-parent-popover') as HTMLElement | null;
  if (!picker || !trigger || !popover) return;
  parentTreePickerBound = true;

  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (popover.hidden) {
      openParentTreePopover();
    } else {
      closeParentTreePopover();
    }
  });

  popover.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-close-parent-popover]')) {
      e.preventDefault();
      e.stopPropagation();
      closeParentTreePopover();
      trigger.focus();
      return;
    }
    const toggleBtn = target?.closest<HTMLElement>('[data-toggle-node-id]');
    if (toggleBtn) {
      e.preventDefault();
      e.stopPropagation();
      const nid = Number(toggleBtn.dataset.toggleNodeId);
      if (nid > 0) {
        if (parentPickerExpandedIds.has(nid)) {
          parentPickerExpandedIds.delete(nid);
        } else {
          parentPickerExpandedIds.add(nid);
        }
        renderParentTreePopover();
      }
      return;
    }
    const optBtn = target?.closest<HTMLElement>('.parent-tree-option');
    if (optBtn) {
      e.preventDefault();
      e.stopPropagation();
      setElementFormParentValue(optBtn.dataset.parentId || '');
      closeParentTreePopover();
      trigger.focus();
    }
  });

  document.addEventListener('pointerdown', (e) => {
    if (!popover.hidden && !picker.contains(e.target as Node)) {
      closeParentTreePopover();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !popover.hidden) {
      e.preventDefault();
      e.stopPropagation();
      closeParentTreePopover();
      trigger.focus();
    }
  });
}

/* ==========================================================================
   DICTÉE VOCALE RAPIDE (WEB SPEECH API + MODALE DE SECOURS)
   ========================================================================== */
export function unlockAudioPlaybackContext(): void {
  if (AppState.parametres?.notifications_muette || AppState.parametres?.notifications_actives === false) return;
  try {
    const win = typeof window !== 'undefined' ? (window as any) : undefined;
    const AudioCtx = win?.AudioContext || win?.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended' && typeof sharedAudioCtx.resume === 'function') {
      void sharedAudioCtx.resume().catch(() => {});
    }
  } catch {
    // Ignore
  }
}

export function createAndSaveQuickNewElement(titre: string): AgendaElement | null {
  const cleanTitle = (titre || '').trim();
  if (!cleanTitle) return null;
  const maxId = Math.max(...AppState.elements.map((t) => t.id_element || 0), 0);
  const defaultResp = AppState.personnes[0]?.id_personne || 1;
  const normPrio = resolveRefItemBySystemCode('priorites', 'normale', 'Normale');
  const newStat = resolveRefItemBySystemCode('statuts', 'nouveau', 'Nouveau');
  const quickCatIds =
    AppState.filterCategoryId && AppState.filterCategoryId !== '__none__'
      ? [AppState.filterCategoryId]
      : Array.isArray(AppState.multiCriteriaFilter?.categories)
        ? AppState.multiCriteriaFilter.categories.filter(
            (cid) => cid !== '__none__' && Boolean(findRefItem('categories', cid))
          )
        : [];
  const todayIso = getTodayISO();
  const quickDraft = createInitialRecurrenceDraftForNewElement(todayIso, cleanTitle);
  const quickRecPatch = buildElementRecurrencePatchFromDraft(quickDraft, AppState.refTables) || {};
  const newElement: AgendaElement = {
    id_element: maxId + 1,
    titre_element: cleanTitle,
    date_prevue: todayIso,
    prioriteId: normPrio?.id || 'prio_normale',
    priorite: normPrio?.nom || 'Normale',
    statutId: newStat?.id || 'stat_nouveau',
    statut: newStat?.nom || 'Nouveau',
    categoryIds: quickCatIds,
    categorieId: quickCatIds[0] || null,
    parentId: null,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    desc: '',
    notes: '',
    photo: '',
    id_responsable: defaultResp,
    id_demandeur: null,
    id_executant: null,
    id_fournisseur: null,
    id_sous_traitant: null,
    recursif: Boolean(quickRecPatch.recursif),
    ...quickRecPatch,
  };
  AppState.elements.unshift(newElement);
  AppState.elements = sortElements(AppState.elements);
  void saveStateToStorage();
  renderActiveView();
  showToast(`Élément rapide « ${cleanTitle} » créé (Statut Nouveau) !`, 'success');
  return newElement;
}

function detachRecognitionHandlers(rec: any): void {
  if (!rec) return;
  rec.onaudiostart = null;
  rec.onspeechstart = null;
  rec.onresult = null;
  rec.onerror = null;
  rec.onend = null;
}

export function openVoiceFallbackModal(
  hintMessage: string,
  initialValue = '',
  opts: { highlightRetry?: boolean; permissionDenied?: boolean } = {}
): void {
  if (typeof document === 'undefined') return;
  const hintEl = document.getElementById('voice-fallback-hint');
  const inputEl = document.getElementById('voice-fallback-title-input') as HTMLInputElement | null;
  const retryBtn = document.getElementById('btn-voice-retry-speech') as HTMLButtonElement | null;
  if (hintEl && hintMessage) {
    hintEl.innerHTML = hintMessage;
  }
  if (inputEl) inputEl.value = initialValue || '';
  const highlightRetry = Boolean(opts && opts.highlightRetry);
  const permissionDenied = Boolean(opts && opts.permissionDenied);
  if (retryBtn) {
    const retryLbl = highlightRetry && !permissionDenied ? 'Démarrer le micro' : 'Relancer le micro';
    retryBtn.className = highlightRetry && !permissionDenied ? 'btn btn-primary btn-sm btn-3d' : 'btn btn-secondary btn-sm';
    retryBtn.innerHTML = `${clayIconSvg('26B')} ${retryLbl}`;
  }
  openModal('modal-voice-fallback');
  syncModalAutoExpandTextareas(document.getElementById('modal-voice-fallback'));
  setTimeout(() => {
    if (highlightRetry && !permissionDenied && retryBtn) {
      retryBtn.focus();
    } else {
      inputEl?.focus();
    }
  }, 60);
}

function clearActiveSpeechState(): void {
  if (activeSpeechTimer) {
    clearTimeout(activeSpeechTimer);
    activeSpeechTimer = null;
  }
  if (activeSpeechInactivityTimer) {
    clearTimeout(activeSpeechInactivityTimer);
    activeSpeechInactivityTimer = null;
  }
  if (activeSpeechRetryTimer) {
    clearTimeout(activeSpeechRetryTimer);
    activeSpeechRetryTimer = null;
  }
  if (typeof document !== 'undefined') {
    document.getElementById('btn-quick-voice-element')?.classList.remove('is-listening');
  }
}

function startSpeechRecognitionSession(
  options: { autoStarted?: boolean; retryCount?: number } = {}
): void {
  const autoStarted = Boolean(options && options.autoStarted);
  const retryCount = Number(options && options.retryCount) || 0;
  const btn =
    typeof document !== 'undefined' ? document.getElementById('btn-quick-voice-element') : null;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const SpeechRec = win?.SpeechRecognition || win?.webkitSpeechRecognition;

  if (!SpeechRec) {
    openVoiceFallbackModal(
      "La reconnaissance vocale native n'est pas supportée par ce navigateur. Saisissez le titre succinct ci-dessous (statut <strong>Nouveau</strong>) :"
    );
    return;
  }

  try {
    const rec = new SpeechRec();
    rec.lang = String(AppState.parametres?.langue || 'fr').toLowerCase().startsWith('en') ? 'en-US' : 'fr-FR';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = true;
    activeSpeechRecognition = rec;
    activeSpeechInterimText = '';
    btn?.classList.add('is-listening');
    if (retryCount === 0) {
      showToast('🎙️ Écoute en cours... Dictez le titre de votre élément.', 'info');
    }

    const startedAt = Date.now();
    let gotResult = false;
    let handledStop = false;
    let audioStarted = false;
    let speechDetected = false;
    let sessionCommitted = false;

    const commitTranscript = (rawText: string): boolean => {
      const cleanText = String(rawText || '').replace(/\s+/g, ' ').trim();
      if (!cleanText || sessionCommitted || isSavingVoiceElement) return false;
      const nowTs = Date.now();
      sessionCommitted = true;
      gotResult = true;
      handledStop = true;
      detachRecognitionHandlers(rec);
      clearActiveSpeechState();
      activeSpeechInterimText = '';
      if (activeSpeechRecognition === rec) activeSpeechRecognition = null;
      try {
        rec.abort ? rec.abort() : rec.stop();
      } catch {
        // Ignore
      }

      if (cleanText === lastVoiceCommittedText && nowTs - lastVoiceCommittedAt < 2500) {
        return true;
      }
      isSavingVoiceElement = true;
      try {
        lastVoiceCommittedText = cleanText;
        lastVoiceCommittedAt = nowTs;
        closeModal('modal-voice-fallback');
        createAndSaveQuickNewElement(cleanText);
      } finally {
        setTimeout(() => {
          isSavingVoiceElement = false;
        }, 400);
      }
      return true;
    };

    const resetInactivityTimer = () => {
      if (activeSpeechInactivityTimer) {
        clearTimeout(activeSpeechInactivityTimer);
      }
      activeSpeechInactivityTimer = setTimeout(() => {
        if (activeSpeechRecognition === rec && !sessionCommitted) {
          const pendingInterim = activeSpeechInterimText;
          if (pendingInterim) {
            commitTranscript(pendingInterim);
            return;
          }
          handledStop = true;
          detachRecognitionHandlers(rec);
          clearActiveSpeechState();
          activeSpeechRecognition = null;
          activeSpeechInterimText = '';
          try {
            rec.abort ? rec.abort() : rec.stop();
          } catch {
            // Ignore
          }
          openVoiceFallbackModal(
            "Délai d'écoute dépassé sans transcription. Relancez le micro ou saisissez le titre rapide :"
          );
        }
      }, 12000);
    };

    rec.onaudiostart = () => {
      if (activeSpeechRecognition !== rec || sessionCommitted) return;
      audioStarted = true;
      resetInactivityTimer();
    };
    rec.onspeechstart = () => {
      if (activeSpeechRecognition !== rec || sessionCommitted) return;
      audioStarted = true;
      speechDetected = true;
      resetInactivityTimer();
    };

    activeSpeechTimer = setTimeout(
      () => {
        if (activeSpeechRecognition === rec && !gotResult && !audioStarted && !sessionCommitted) {
          handledStop = true;
          detachRecognitionHandlers(rec);
          clearActiveSpeechState();
          activeSpeechRecognition = null;
          activeSpeechInterimText = '';
          try {
            rec.abort ? rec.abort() : rec.stop();
          } catch {
            // Ignore
          }
          openVoiceFallbackModal(
            autoStarted
              ? 'Le démarrage automatique du micro nécessite votre interaction sur ce navigateur. Cliquez sur « 🎙️ Démarrer le micro » ou saisissez le titre rapide :'
              : 'Aucun signal micro détecté. Relancez le micro ou saisissez votre élément succinct ci-dessous (statut <strong>Nouveau</strong>) :',
            '',
            { highlightRetry: autoStarted }
          );
        }
      },
      autoStarted ? 4500 : 3500
    );

    rec.onresult = (event: any) => {
      if (activeSpeechRecognition !== rec || sessionCommitted || isSavingVoiceElement) return;
      speechDetected = true;
      resetInactivityTimer();
      const finalTranscript = extractFinalSpeechTranscript(event?.results, 0);
      const latestTranscript = extractLatestSpeechTranscript(event?.results, 0);
      if (latestTranscript) {
        activeSpeechInterimText = latestTranscript;
      }
      if (!finalTranscript) {
        return;
      }
      commitTranscript(finalTranscript);
    };

    rec.onerror = (ev: any) => {
      if (activeSpeechRecognition !== rec || sessionCommitted) return;
      const pendingInterim = activeSpeechInterimText;
      if (pendingInterim) {
        commitTranscript(pendingInterim);
        return;
      }
      handledStop = true;
      detachRecognitionHandlers(rec);
      clearActiveSpeechState();
      activeSpeechRecognition = null;
      activeSpeechInterimText = '';
      const errCode = ev?.error || 'inconnu';
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        if (autoStarted) {
          openVoiceFallbackModal(
            'Le navigateur bloque le démarrage automatique du micro sans clic préalable. Cliquez sur « 🎙️ Démarrer le micro » ou saisissez le titre rapide :',
            '',
            { highlightRetry: true }
          );
        } else {
          openVoiceFallbackModal(
            "L'accès au microphone a été refusé par le navigateur. Autorisez le micro dans les paramètres du site ou saisissez l'élément ci-dessous :",
            '',
            { permissionDenied: true }
          );
        }
      } else if (errCode === 'no-speech') {
        openVoiceFallbackModal(
          'Aucune parole détectée par le micro. Cliquez sur « 🎙️ Relancer le micro » ou saisissez le titre rapide :'
        );
      } else {
        openVoiceFallbackModal(
          `Dictée vocale interrompue (${escapeHtml(errCode)}). Vous pouvez relancer le micro ou saisir l'élément :`
        );
      }
    };

    rec.onend = () => {
      if (activeSpeechRecognition !== rec) return;
      const pendingInterim = activeSpeechInterimText;
      detachRecognitionHandlers(rec);
      clearActiveSpeechState();
      activeSpeechRecognition = null;
      activeSpeechInterimText = '';
      if (!gotResult && !handledStop && !sessionCommitted) {
        if (pendingInterim) {
          commitTranscript(pendingInterim);
          return;
        }
        if (autoStarted && !speechDetected && retryCount === 0 && Date.now() - startedAt < 1200) {
          activeSpeechRetryTimer = setTimeout(() => {
            activeSpeechRetryTimer = null;
            if (
              !activeSpeechRecognition &&
              !isSavingVoiceElement &&
              !document.querySelector('#modal-voice-fallback.is-open')
            ) {
              startSpeechRecognitionSession({ autoStarted: true, retryCount: 1 });
            }
          }, 250);
          return;
        }
        if (autoStarted && !audioStarted) {
          openVoiceFallbackModal(
            'Le navigateur a interrompu le démarrage automatique du micro (autorisation ou clic requis). Cliquez sur « 🎙️ Démarrer le micro » ou saisissez le titre rapide :',
            '',
            { highlightRetry: true }
          );
        } else {
          openVoiceFallbackModal(
            "Aucune parole détectée avant la fin d'écoute. Cliquez sur « 🎙️ Relancer le micro » ou saisissez le titre rapide :"
          );
        }
      }
    };

    rec.start();
  } catch (err: any) {
    clearActiveSpeechState();
    activeSpeechRecognition = null;
    activeSpeechInterimText = '';
    openVoiceFallbackModal(
      autoStarted
        ? 'Le navigateur exige un clic pour activer le microphone (' +
            escapeHtml(err?.message || 'autorisation requise') +
            "). Cliquez sur « 🎙️ Démarrer le micro » ou saisissez l'élément :"
        : 'Impossible de démarrer le microphone (' +
            escapeHtml(err?.message || 'erreur') +
            "). Saisissez l'élément ci-dessous :",
      '',
      { highlightRetry: autoStarted }
    );
  }
}

export function triggerQuickVoiceElement(
  options: { autoStarted?: boolean; retryCount?: number } = {}
): void {
  if (isSavingVoiceElement) return;
  const autoStarted = Boolean(options && options.autoStarted);
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const SpeechRec = win?.SpeechRecognition || win?.webkitSpeechRecognition;

  if (!SpeechRec) {
    openVoiceFallbackModal(
      "La reconnaissance vocale native n'est pas supportée par ce navigateur. Saisissez le titre succinct ci-dessous (statut <strong>Nouveau</strong>) :"
    );
    return;
  }

  if (activeSpeechRecognition) {
    const recToStop = activeSpeechRecognition;
    const draftText = activeSpeechInterimText || '';
    detachRecognitionHandlers(recToStop);
    clearActiveSpeechState();
    activeSpeechRecognition = null;
    activeSpeechInterimText = '';
    try {
      recToStop.abort ? recToStop.abort() : recToStop.stop();
    } catch {
      // Ignore
    }
    openVoiceFallbackModal(
      "Dictée vocale arrêtée. Saisissez ou complétez l'élément succinct (statut <strong>Nouveau</strong>) :",
      draftText
    );
    return;
  }

  closeModal('modal-voice-fallback');

  if (!autoStarted) {
    unlockAudioPlaybackContext();
    startSpeechRecognitionSession({ autoStarted: false, retryCount: 0 });
    return;
  }

  if (navigator.permissions && typeof navigator.permissions.query === 'function') {
    navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((permStatus) => {
        if (
          activeSpeechRecognition ||
          isSavingVoiceElement ||
          document.querySelector('#modal-voice-fallback.is-open')
        ) {
          return;
        }
        if (permStatus && permStatus.state === 'denied') {
          openVoiceFallbackModal(
            "L'accès au microphone est bloqué dans ce navigateur. Autorisez le micro dans les paramètres du site ou saisissez votre élément ci-dessous :",
            '',
            { permissionDenied: true }
          );
          return;
        }
        startSpeechRecognitionSession({ autoStarted: true, retryCount: 0 });
      })
      .catch(() => {
        if (
          !activeSpeechRecognition &&
          !isSavingVoiceElement &&
          !document.querySelector('#modal-voice-fallback.is-open')
        ) {
          startSpeechRecognitionSession({ autoStarted: true, retryCount: 0 });
        }
      });
    return;
  }

  startSpeechRecognitionSession({ autoStarted: true, retryCount: 0 });
}

/* ==========================================================================
   MODALE ÉDITION EN MASSE & BARRE D'ACTIONS GROUPÉES
   ========================================================================== */
function countDatedInSelection(selected: ReadonlyArray<AgendaElement>): { datedCount: number; undatedCount: number } {
  let datedCount = 0;
  for (const el of selected) {
    if (parseStrictIsoUtcMs(el?.date_prevue) !== null) datedCount++;
  }
  return { datedCount, undatedCount: selected.length - datedCount };
}

function syncBulkUndatedAndHintUI(params: {
  selected: ReadonlyArray<AgendaElement>;
  defaultRefIso: string;
  mode: BulkDateMode;
  refHintEl: HTMLElement | null;
  undatedNoticeEl: HTMLElement | null;
}): void {
  const { selected, defaultRefIso, mode, refHintEl, undatedNoticeEl } = params;
  const { datedCount, undatedCount } = countDatedInSelection(selected);
  if (refHintEl) {
    refHintEl.textContent =
      datedCount > 0
        ? `Initialisée sur la date la plus ancienne des ${datedCount} élément(s) daté(s) sélectionné(s) (${formatDateFR(defaultRefIso)}) — modifiable manuellement.`
        : `Aucun élément sélectionné n'est daté : initialisée à la date du jour (${formatDateFR(defaultRefIso)}). En Mode 2, aucun élément sans date ne sera décalé.`;
  }
  if (!undatedNoticeEl) return;
  if (mode !== 'offset' || undatedCount === 0) {
    undatedNoticeEl.style.display = 'none';
    undatedNoticeEl.classList.remove('is-warning');
    undatedNoticeEl.textContent = '';
    return;
  }
  undatedNoticeEl.style.display = 'block';
  if (datedCount === 0) {
    undatedNoticeEl.classList.add('is-warning');
    undatedNoticeEl.textContent = `Aucun élément daté dans la sélection : en Mode 2, les ${undatedCount} élément(s) sans date resteront sans date. Utilisez le Mode 1 (Date fixe) pour leur attribuer la nouvelle date choisie.`;
  } else {
    undatedNoticeEl.classList.remove('is-warning');
    undatedNoticeEl.textContent = `${datedCount} élément(s) daté(s) seront décalés ; ${undatedCount} élément(s) sans date resteront sans date.`;
  }
}

export function refreshBulkEditDateUI(): void {
  if (typeof document === 'undefined') return;
  const checked = document.querySelector<HTMLInputElement>('input[name="bulk-edit-date-mode"]:checked');
  const mode: BulkDateMode = checked?.value === 'offset' ? 'offset' : 'fixed';
  document.getElementById('bulk-edit-mode-card-fixed')?.classList.toggle('is-selected', mode === 'fixed');
  document.getElementById('bulk-edit-mode-card-offset')?.classList.toggle('is-selected', mode === 'offset');
  const refGroup = document.getElementById('bulk-edit-ref-group');
  const deltaBanner = document.getElementById('bulk-edit-delta-banner');
  const dateLabel = document.getElementById('bulk-edit-date-label');
  if (refGroup) refGroup.style.display = mode === 'offset' ? 'flex' : 'none';
  if (deltaBanner) deltaBanner.style.display = mode === 'offset' ? 'flex' : 'none';
  if (dateLabel) dateLabel.textContent = mode === 'offset' ? 'Nouvelle date choisie' : 'Date prévue';

  const selected = getSelectedElementsForBulkActionLocal();
  const defaultRef = computeDefaultBulkReferenceDate(selected, getTodayISO(), AppState.elements);
  const refInput = document.getElementById('bulk-edit-ref-date') as HTMLInputElement | null;
  const targetInput = document.getElementById('bulk-edit-date') as HTMLInputElement | null;
  const previewEl = document.getElementById('bulk-edit-delta-preview');
  if (mode === 'offset' && previewEl) {
    previewEl.textContent = formatBulkDateOffsetPreview(refInput?.value, targetInput?.value);
  }
  syncBulkUndatedAndHintUI({
    selected,
    defaultRefIso: defaultRef,
    mode,
    refHintEl: document.getElementById('bulk-edit-ref-hint'),
    undatedNoticeEl: document.getElementById('bulk-edit-undated-notice'),
  });
}

export function openBulkEditModal(): void {
  if (typeof document === 'undefined') return;
  refreshDynamicRefControls();
  const selected = getSelectedElementsForBulkActionLocal();
  if (selected.length === 0) return;

  const { datedCount, undatedCount } = countDatedInSelection(selected);
  const descEl = document.getElementById('modal-bulk-edit-desc');
  if (descEl) {
    const lotSummary =
      undatedCount > 0
        ? `(${datedCount} daté(s), ${undatedCount} sans date)`
        : `(${datedCount} daté(s))`;
    descEl.innerHTML = `Modification simultanée de <strong>${selected.length} élément(s)</strong> ${escapeHtml(lotSummary)}. Laissez un champ vide / « — Ne pas modifier — » pour conserver sa valeur actuelle.`;
  }

  const defaultRef = computeDefaultBulkReferenceDate(selected, getTodayISO(), AppState.elements);
  const fixedModeRadio = document.getElementById('bulk-edit-date-mode-fixed') as HTMLInputElement | null;
  const refDateEl = document.getElementById('bulk-edit-ref-date') as HTMLInputElement | null;
  const dateEl = document.getElementById('bulk-edit-date') as HTMLInputElement | null;
  const prioEl = document.getElementById('bulk-edit-priorite') as HTMLSelectElement | null;
  const statEl = document.getElementById('bulk-edit-statut') as HTMLSelectElement | null;
  const etatEl = document.getElementById('bulk-edit-etat') as HTMLSelectElement | null;
  const catEl = document.getElementById('bulk-edit-categorie') as HTMLSelectElement | null;
  if (fixedModeRadio) fixedModeRadio.checked = true;
  if (refDateEl) refDateEl.value = defaultRef;
  if (dateEl) dateEl.value = '';
  if (prioEl) prioEl.value = '';
  if (statEl) statEl.value = '';
  if (etatEl) etatEl.value = '';
  if (catEl) catEl.value = '';
  refreshBulkEditDateUI();

  const lockCheck = validateParentTransitionLocal(
    selected.map((t) => t.id_element),
    'complete'
  );
  if (!lockCheck.allowed && statEl) {
    Array.from(statEl.options).forEach((opt) => {
      if (!opt.value) return;
      const item = findRefItem('statuts', opt.value);
      if (item && (item.systemCode === 'termine' || item.systemCode === 'supprime')) {
        opt.disabled = true;
        opt.textContent = `${item.nom} (🔒 sous-éléments actifs)`;
      }
    });
  }

  const peopleOpts = AppState.personnes
    .map((p) => `<option value="${p.id_personne}">${escapeHtml(formatPersonName(p.id_personne))}</option>`)
    .join('');
  const respSel = document.getElementById('bulk-edit-responsable') as HTMLSelectElement | null;
  if (respSel) respSel.innerHTML = '<option value="">— Ne pas modifier —</option>' + peopleOpts;
  const optActorPrefix = '<option value="">— Ne pas modifier —</option><option value="__NONE__">(Aucun / Retirer)</option>';
  for (const id of ['bulk-edit-demandeur', 'bulk-edit-executant', 'bulk-edit-fournisseur', 'bulk-edit-sous-traitant']) {
    const sel = document.getElementById(id) as HTMLSelectElement | null;
    if (sel) sel.innerHTML = optActorPrefix + peopleOpts;
  }

  ensureRecurrenceBuilder('bulk-edit-recurrence-builder', createInitialBulkRecurrenceDraft());
  openModal('modal-bulk-edit');
}

export function getSelectedBulkDateMode(): BulkDateMode {
  if (typeof document === 'undefined') return 'fixed';
  const checked = document.querySelector<HTMLInputElement>('input[name="bulk-date-mode"]:checked');
  return checked?.value === 'offset' ? 'offset' : 'fixed';
}

export function refreshBulkDateModalUI(): void {
  if (typeof document === 'undefined') return;
  const mode = getSelectedBulkDateMode();
  document.getElementById('bulk-date-mode-card-fixed')?.classList.toggle('is-selected', mode === 'fixed');
  document.getElementById('bulk-date-mode-card-offset')?.classList.toggle('is-selected', mode === 'offset');
  const refGroup = document.getElementById('bulk-date-ref-group');
  const deltaBanner = document.getElementById('bulk-date-delta-banner');
  if (refGroup) refGroup.style.display = mode === 'offset' ? 'flex' : 'none';
  if (deltaBanner) deltaBanner.style.display = mode === 'offset' ? 'flex' : 'none';
  const selected = getSelectedElementsForBulkActionLocal();
  const defaultRef = computeDefaultBulkReferenceDate(selected, getTodayISO(), AppState.elements);
  const refInput = document.getElementById('bulk-date-ref-input') as HTMLInputElement | null;
  const targetInput = document.getElementById('bulk-date-input') as HTMLInputElement | null;
  const previewEl = document.getElementById('bulk-date-delta-preview');
  if (mode === 'offset' && previewEl) {
    previewEl.textContent = formatBulkDateOffsetPreview(refInput?.value, targetInput?.value);
  }
  syncBulkUndatedAndHintUI({
    selected, defaultRefIso: defaultRef, mode,
    refHintEl: document.getElementById('bulk-date-ref-hint'),
    undatedNoticeEl: document.getElementById('bulk-date-undated-notice'),
  });
}

export function openBulkDateModal(): void {
  if (typeof document === 'undefined') return;
  const selected = getSelectedElementsForBulkActionLocal();
  if (selected.length === 0) return;
  const { datedCount, undatedCount } = countDatedInSelection(selected);
  const defaultRef = computeDefaultBulkReferenceDate(selected, getTodayISO(), AppState.elements);
  const descEl = document.getElementById('modal-bulk-date-desc');
  if (descEl) {
    if (datedCount === 0) {
      descEl.textContent = `Sélection : ${selected.length} élément(s), tous sans date initiale. Le Mode 1 leur attribuera la date fixe choisie ; en Mode 2, aucun élément ne sera décalé tant qu'ils sont sans date.`;
    } else if (undatedCount > 0) {
      descEl.textContent = `Sélection : ${selected.length} élément(s) (${datedCount} daté(s), ${undatedCount} sans date — date de référence la plus ancienne : ${formatDateFR(defaultRef)}). Choisissez le mode de modification :`;
    } else {
      descEl.textContent = `Sélection : ${selected.length} élément(s) daté(s) (date de référence la plus ancienne : ${formatDateFR(defaultRef)}). Choisissez le mode de modification :`;
    }
  }
  const refInput = document.getElementById('bulk-date-ref-input') as HTMLInputElement | null;
  if (refInput) refInput.value = defaultRef;
  const dateInput = document.getElementById('bulk-date-input') as HTMLInputElement | null;
  if (dateInput) dateInput.value = defaultRef;
  const fixedRadio = document.getElementById('bulk-date-mode-fixed') as HTMLInputElement | null;
  if (fixedRadio) fixedRadio.checked = true;
  refreshBulkDateModalUI();
  openModal('modal-bulk-date');
}

export function confirmBulkDateModal(): void {
  if (typeof document === 'undefined') return;
  const mode = getSelectedBulkDateMode();
  const dateInput = document.getElementById('bulk-date-input') as HTMLInputElement | null;
  const refInput = document.getElementById('bulk-date-ref-input') as HTMLInputElement | null;
  const newDate = dateInput ? dateInput.value.trim() : '';
  const refDate = refInput ? refInput.value.trim() : '';
  if (!newDate || parseStrictIsoUtcMs(newDate) === null) {
    showToast('Veuillez sélectionner une nouvelle date valide.', 'warning');
    return;
  }
  if (mode === 'offset' && (!refDate || parseStrictIsoUtcMs(refDate) === null)) {
    showToast('Veuillez indiquer une date de référence valide.', 'warning');
    return;
  }
  const selected = getSelectedElementsForBulkActionLocal();
  if (selected.length === 0) {
    closeModal('modal-bulk-date');
    return;
  }
  const plan = computeBulkDateUpdates(selected, mode, newDate, refDate, AppState.elements);
  if (mode === 'offset' && plan.updates.length === 0) {
    showToast('Aucun élément daté à décaler dans la sélection (les éléments sans date restent sans date).', 'info');
    closeModal('modal-bulk-date');
    return;
  }
  const updatesMap = new Map<number, string>(plan.updates.map((u) => [u.id_element, u.newDate]));
  const selectedRealIdSet = new Set(selected.map((el) => el.id_element));
  const nowStampIso = new Date().toISOString();
  let count = 0;
  const movedDateEntries: Array<{ id: number; oldDate: string; newDate: string }> = [];
  AppState.elements.forEach((t) => {
    const targetIso = updatesMap.get(t.id_element);
    if (targetIso !== undefined) {
      if (t.date_prevue !== targetIso) {
        if (t.date_prevue) movedDateEntries.push({ id: t.id_element, oldDate: t.date_prevue, newDate: targetIso });
        t.date_prevue = targetIso;
        t.updatedAt = nowStampIso;
      }
      count++;
    }
  });
  const shiftedSubElements = movedDateEntries.length > 0
    ? shiftBulkMovedElementsDescendantsDatesLocal(movedDateEntries, selectedRealIdSet) : 0;
  if (count > 0) {
    defaultIncrementalProjectionCache.clear();
    clearAllElementSelectionsUI();
    AppState.elements = sortElements(AppState.elements);
    void saveStateToStorage();
    closeModal('modal-bulk-date');
    renderActiveView();
    updateCounters();
    updateFilterModalCounts();
    renderAgendasList();
    if (mode === 'offset') {
      const deltaTxt = formatSignedDaysDeltaFR(plan.deltaDays);
      showToast(
        shiftedSubElements > 0
          ? `${count} élément(s) décalé(s) (${deltaTxt}) (+ ${shiftedSubElements} sous-élément(s) décalé(s)).`
          : `${count} élément(s) décalé(s) (${deltaTxt}).`,
        'success'
      );
    } else {
      showToast(
        shiftedSubElements > 0
          ? `Date de ${count} élément(s) fixée au ${formatDateFR(newDate)} (+ ${shiftedSubElements} sous-élément(s) décalé(s)).`
          : `Date de ${count} élément(s) fixée au ${formatDateFR(newDate)}.`,
        'success'
      );
    }
  }
}

export function bindElementMediaVoiceAndBulkEvents(): void {
  if (typeof document === 'undefined' || elementMediaVoiceBulkBoundDoc === document) return;
  elementMediaVoiceBulkBoundDoc = document;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  document.getElementById('element-form-titre')?.addEventListener('input', (ev) => {
    const val = (ev.target as HTMLInputElement | HTMLTextAreaElement | null)?.value || '';
    getRecurrenceBuilder('element-recurrence-builder')?.updateContext({ previewTitle: val });
  });
  document.getElementById('element-form-date')?.addEventListener('change', (ev) => {
    const val = (ev.target as HTMLInputElement | null)?.value || '';
    getRecurrenceBuilder('element-recurrence-builder')?.updateContext({ referenceDateIso: val });
  });

  document.getElementById('btn-quick-voice-element')?.addEventListener('click', (e) => {
    if (isLongPressSuppressingClick(e.currentTarget as Element | null)) {
      e.preventDefault();
      return;
    }
    triggerQuickVoiceElement({ autoStarted: false });
  });
  document.getElementById('btn-voice-retry-speech')?.addEventListener('click', () => {
    closeModal('modal-voice-fallback');
    triggerQuickVoiceElement({ autoStarted: false });
  });
  document.getElementById('form-voice-fallback')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (isSavingVoiceElement) return;
    const inp = document.getElementById('voice-fallback-title-input') as HTMLInputElement | null;
    const val = inp?.value?.trim() || '';
    if (!val) {
      showToast("Veuillez saisir un titre pour l'élément rapide.", 'warning');
      return;
    }
    closeModal('modal-voice-fallback');
    createAndSaveQuickNewElement(val);
  });

  document.getElementById('btn-delete-element-modal')?.addEventListener('click', () => {
    const idVal =
      (document.getElementById('element-form-id') as HTMLInputElement | null)?.value || '';
    if (idVal) confirmDeleteElementById(Number(idVal));
  });

  document.getElementById('form-element')?.addEventListener('submit', handleElementFormSubmit);

  document.getElementById('element-form-titre')?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) {
      ev.preventDefault();
    }
  });

  document.addEventListener('paste', (ev: ClipboardEvent) => {
    const tgt = ev.target;
    if (!(tgt instanceof HTMLInputElement || tgt instanceof HTMLTextAreaElement)) return;
    const isTitleField = tgt.id === 'element-form-titre';
    const isSingleLineInput =
      tgt instanceof HTMLInputElement &&
      (!tgt.type || tgt.type === 'text' || tgt.type === 'search') &&
      Boolean(tgt.closest('.modal-backdrop, .app-header'));
    if (!isTitleField && !isSingleLineInput) return;
    if (tgt.readOnly || tgt.disabled) return;

    const plain = ev.clipboardData?.getData('text/plain') ?? '';
    const html = ev.clipboardData?.getData('text/html') ?? '';
    if (!plain && !html) return;

    const needsSanitize =
      /[\r\n\t\u00A0]/.test(plain) ||
      /<\/?[a-zA-Z][^>]*>/.test(plain) ||
      (!plain && Boolean(html));
    if (!needsSanitize) return;

    const winObj = typeof window !== 'undefined' ? (window as any) : undefined;
    const sanitizeFn =
      winObj?.AgendaLogic?.sanitizeSingleLinePasteText || sanitizeSingleLinePasteText;
    const cleaned = sanitizeFn(plain, html);
    ev.preventDefault();

    const start = typeof tgt.selectionStart === 'number' ? tgt.selectionStart : tgt.value.length;
    const end = typeof tgt.selectionEnd === 'number' ? tgt.selectionEnd : tgt.value.length;
    if (typeof tgt.setRangeText === 'function') {
      tgt.setRangeText(cleaned, start, end, 'end');
    } else {
      tgt.value = tgt.value.slice(0, start) + cleaned + tgt.value.slice(end);
    }
    tgt.dispatchEvent(new Event('input', { bubbles: true }));
    if (tgt instanceof HTMLTextAreaElement) {
      syncAutoExpandTextarea(tgt);
    }
  });

  document
    .getElementById('btn-quick-new-element')
    ?.addEventListener('click', () => openElementModal(null));
  document.getElementById('btn-element-import-photo')?.addEventListener('click', () => {
    document.getElementById('element-photo-file')?.click();
  });
  document.getElementById('element-photo-file')?.addEventListener('change', async (ev) => {
    const inp = ev.target as HTMLInputElement | null;
    try {
      await handleMediaFilesSelection(inp?.files, 'element');
    } catch (err: any) {
      showToast('Impossible de traiter le média : ' + (err?.message || String(err)), 'danger');
    } finally {
      if (inp) inp.value = '';
    }
  });
  document.getElementById('btn-element-mobile-camera')?.addEventListener('click', () => {
    void openWebcamCaptureModal('element');
  });
  document.getElementById('btn-element-remove-photo')?.addEventListener('click', () => {
    setElementMediaEditorList([]);
    showToast("Tous les médias de l'élément ont été retirés.", 'info');
  });
  document.getElementById('btn-transfer-element-modal')?.addEventListener('click', () => {
    const idVal = Number(
      (document.getElementById('element-form-id') as HTMLInputElement | null)?.value
    );
    if (idVal > 0) {
      openAgendaTransferModal([idVal]);
    }
  });

  document.getElementById('btn-camera-mode-photo')?.addEventListener('click', () => {
    if (activeCameraMode !== 'photo') {
      activeCameraMode = 'photo';
      updateCameraControlsUI();
      void startActiveCameraStream();
    }
  });
  document.getElementById('btn-camera-mode-video')?.addEventListener('click', () => {
    if (activeCameraMode !== 'video') {
      activeCameraMode = 'video';
      updateCameraControlsUI();
      void startActiveCameraStream();
    }
  });
  document.getElementById('btn-camera-facing-env')?.addEventListener('click', () => {
    if (activeCameraFacing !== 'environment') {
      activeCameraFacing = 'environment';
      updateCameraControlsUI();
      void startActiveCameraStream();
    }
  });
  document.getElementById('btn-camera-facing-user')?.addEventListener('click', () => {
    if (activeCameraFacing !== 'user') {
      activeCameraFacing = 'user';
      updateCameraControlsUI();
      void startActiveCameraStream();
    }
  });
  document.getElementById('btn-camera-snap')?.addEventListener('click', () => {
    void handleCameraSnapOrRecord();
  });

  document.getElementById('btn-media-zoom-out')?.addEventListener('click', () => {
    applyMediaViewerZoom(viewerZoom - 0.25);
  });
  document.getElementById('btn-media-zoom-reset')?.addEventListener('click', () => {
    applyMediaViewerZoom(1);
  });
  document.getElementById('btn-media-zoom-in')?.addEventListener('click', () => {
    applyMediaViewerZoom(viewerZoom + 0.25);
  });
  document.getElementById('btn-media-viewer-prev')?.addEventListener('click', () => {
    viewerIndex -= 1;
    renderMediaViewerSlide();
  });
  document.getElementById('btn-media-viewer-next')?.addEventListener('click', () => {
    viewerIndex += 1;
    renderMediaViewerSlide();
  });

  const mediaStageEl = document.getElementById('media-viewer-stage');
  if (mediaStageEl) {
    mediaStageEl.addEventListener(
      'wheel',
      (e) => {
        if (!document.querySelector('#modal-media-viewer.is-open')) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.2 : -0.2;
        applyMediaViewerZoom(viewerZoom + delta);
      },
      { passive: false }
    );

    let swipeStartX: number | null = null;
    let swipeStartY: number | null = null;
    mediaStageEl.addEventListener('pointerdown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, video')) return;
      swipeStartX = e.clientX;
      swipeStartY = e.clientY;
    });
    mediaStageEl.addEventListener('pointerup', (e) => {
      if (swipeStartX === null || swipeStartY === null) return;
      const dx = e.clientX - swipeStartX;
      const dy = e.clientY - swipeStartY;
      swipeStartX = null;
      swipeStartY = null;
      if (
        viewerMedias.length > 1 &&
        viewerZoom <= 1.05 &&
        Math.abs(dx) > 45 &&
        Math.abs(dx) > Math.abs(dy)
      ) {
        viewerIndex += dx < 0 ? 1 : -1;
        renderMediaViewerSlide();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (!document.querySelector('#modal-media-viewer.is-open')) return;
    if (e.key === 'ArrowLeft' && viewerMedias.length > 1) {
      e.preventDefault();
      viewerIndex -= 1;
      renderMediaViewerSlide();
    } else if (e.key === 'ArrowRight' && viewerMedias.length > 1) {
      e.preventDefault();
      viewerIndex += 1;
      renderMediaViewerSlide();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      applyMediaViewerZoom(viewerZoom + 0.25);
    } else if (e.key === '-') {
      e.preventDefault();
      applyMediaViewerZoom(viewerZoom - 0.25);
    } else if (e.key === '0') {
      e.preventDefault();
      applyMediaViewerZoom(1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeModal('modal-media-viewer');
    }
  });

  document.querySelectorAll<HTMLInputElement>('input[name="bulk-edit-date-mode"]').forEach((radio) => {
    radio.addEventListener('change', refreshBulkEditDateUI);
  });
  document.getElementById('bulk-edit-ref-date')?.addEventListener('input', refreshBulkEditDateUI);
  document.getElementById('bulk-edit-ref-date')?.addEventListener('change', refreshBulkEditDateUI);
  document.getElementById('bulk-edit-date')?.addEventListener('input', refreshBulkEditDateUI);
  document.getElementById('bulk-edit-date')?.addEventListener('change', refreshBulkEditDateUI);

  document.getElementById('btn-bulk-edit')?.addEventListener('click', openBulkEditModal);
  document.getElementById('form-bulk-edit')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const editDateModeRadio = document.querySelector<HTMLInputElement>('input[name="bulk-edit-date-mode"]:checked');
    const editDateMode: BulkDateMode = editDateModeRadio?.value === 'offset' ? 'offset' : 'fixed';
    const newDate = (document.getElementById('bulk-edit-date') as HTMLInputElement | null)?.value?.trim() || '';
    const refDate = (document.getElementById('bulk-edit-ref-date') as HTMLInputElement | null)?.value?.trim() || '';
    const newPrio = (document.getElementById('bulk-edit-priorite') as HTMLSelectElement | null)?.value || '';
    const readBulkSel = (id: string) => (document.getElementById(id) as HTMLSelectElement | null)?.value || '';
    const newStatut = readBulkSel('bulk-edit-statut');
    const etatsEnabled = isEtatsModuleEnabledLocal();
    const newEtat = etatsEnabled ? readBulkSel('bulk-edit-etat') : '';
    const newCat = readBulkSel('bulk-edit-categorie');
    const newResp = readBulkSel('bulk-edit-responsable');
    const newDem = readBulkSel('bulk-edit-demandeur');
    const newExec = readBulkSel('bulk-edit-executant');
    const newFour = readBulkSel('bulk-edit-fournisseur');
    const newSousTraitant = readBulkSel('bulk-edit-sous-traitant');

    if (editDateMode === 'offset' && !newDate) {
      showToast('Veuillez sélectionner une nouvelle date choisie pour calculer le décalage relatif.', 'warning');
      return;
    }
    if (newDate && parseStrictIsoUtcMs(newDate) === null) {
      showToast('Veuillez indiquer une date valide (AAAA-MM-JJ).', 'warning');
      return;
    }
    if (newDate && editDateMode === 'offset' && parseStrictIsoUtcMs(refDate) === null) {
      showToast('Veuillez indiquer une date de référence valide.', 'warning');
      return;
    }

    const prioItem = newPrio ? findRefItem('priorites', newPrio) : null;
    const statItem = newStatut ? findRefItem('statuts', newStatut) : null;
    const bulkEtatItem = etatsEnabled && newEtat && newEtat !== '__NONE__' ? findRefItem('etats', newEtat) : null;

    const selectedElements = getSelectedElementsForBulkActionLocal();
    if (selectedElements.length === 0) {
      closeModal('modal-bulk-edit');
      return;
    }

    if (statItem && (statItem.systemCode === 'termine' || statItem.systemCode === 'supprime')) {
      const actionKind = statItem.systemCode === 'supprime' ? 'trash' : 'complete';
      const lockCheck = validateParentTransitionLocal(
        selectedElements.map((t) => t.id_element),
        actionKind
      );
      if (!lockCheck.allowed) {
        showToast(lockCheck.message, 'warning');
        return;
      }
    }

    const datePlan = newDate
      ? computeBulkDateUpdates(selectedElements, editDateMode, newDate, refDate, AppState.elements)
      : null;
    const dateUpdatesMap = new Map<number, string>();
    if (datePlan) {
      for (const u of datePlan.updates) {
        dateUpdatesMap.set(u.id_element, u.newDate);
      }
    }

    const nowStampIso = new Date().toISOString();
    let count = 0;
    const selectedIdSet = new Set(selectedElements.map((t) => t.id_element));
    const cascadeTrashIds =
      statItem && statItem.systemCode === 'supprime'
        ? new Set([
            ...selectedIdSet,
            ...getAllDescendantIdsLocal(Array.from(selectedIdSet), AppState.elements),
          ])
        : null;
    const movedDateEntries: Array<{ id: number; oldDate: string; newDate: string }> = [];
    const statActive = resolveRefItemBySystemCode('statuts', 'active', 'Activé');
    const generatedBulkOccurrences: AgendaElement[] = [];
    let nextGeneratedId = Math.max(...AppState.elements.map((t) => t.id_element || 0), 0);

    const bulkRecDraft = getRecurrenceBuilder('bulk-edit-recurrence-builder')?.getState();
    AppState.elements.forEach((t) => {
      if (selectedIdSet.has(t.id_element)) {
        const prevStatusCode = getElementStatusCode(t);
        const mappedDate = dateUpdatesMap.get(t.id_element);
        if (mappedDate !== undefined) {
          if (t.date_prevue && t.date_prevue !== mappedDate) {
            movedDateEntries.push({ id: t.id_element, oldDate: t.date_prevue, newDate: mappedDate });
          }
          t.date_prevue = mappedDate;
        }
        if (prioItem) {
          t.prioriteId = prioItem.id;
          t.priorite = prioItem.nom;
        }
        if (bulkRecDraft && bulkRecDraft.unit !== '__keep__') {
          const patch = buildElementRecurrencePatchFromDraft(
            {
              ...bulkRecDraft,
              referenceDateIso: t.date_prevue || getTodayISO(),
              previewTitle: t.titre_element || '',
            },
            AppState.refTables
          );
          if (patch) {
            if (bulkRecDraft.unit === 'aucune') {
              const cleaned = resetElementRecurrenceToNone(t);
              Object.keys(t).forEach((k) => {
                if (k.startsWith('recurrence_')) delete (t as any)[k];
              });
              Object.assign(t, cleaned, patch);
            } else {
              Object.assign(t, patch);
            }
          }
        }
        if (newCat) {
          if (newCat === '__NONE__') {
            t.categoryIds = [];
            t.categorieId = null;
          } else {
            const prevCats = getElementCategoriesMeta(t).map((c) => c.id);
            const mergedCats = prevCats.includes(newCat) ? prevCats : [...prevCats, newCat];
            t.categoryIds = mergedCats;
            t.categorieId = mergedCats[0] || null;
          }
        }
        if (newResp) t.id_responsable = Number(newResp);
        if (newDem) t.id_demandeur = newDem === '__NONE__' ? null : Number(newDem);
        if (newExec) t.id_executant = newExec === '__NONE__' ? null : Number(newExec);
        if (newFour) t.id_fournisseur = newFour === '__NONE__' ? null : Number(newFour);
        if (newSousTraitant) t.id_sous_traitant = newSousTraitant === '__NONE__' ? null : Number(newSousTraitant);
        if (etatsEnabled && newEtat) {
          if (newEtat === '__NONE__') { delete t.etat; delete t.etatId; }
          else if (bulkEtatItem) { t.etatId = bulkEtatItem.id; t.etat = bulkEtatItem.nom; }
        }
        if (statItem) {
          const becomesCompletedRecurring =
            prevStatusCode !== 'termine' &&
            statItem.systemCode === 'termine' &&
            isElementEffectivelyRecurring(t, AppState.refTables);
          if (becomesCompletedRecurring) {
            nextGeneratedId += 1;
            const nextDate = calculateNextOccurrence(t.date_prevue, t, getBusinessDaysConfig());
            const nextBulkOcc: AgendaElement = {
              ...t,
              id_element: nextGeneratedId,
              date_prevue: nextDate,
              ...resolvePreservedRecurringStatus(t, statActive),
              selection: false,
              duree_reelle: 0,
              recursif: true,
              updatedAt: nowStampIso,
            };
            delete nextBulkOcc.ordre;
            generatedBulkOccurrences.push(nextBulkOcc);
            const cleanedDone = resetElementRecurrenceToNone(t);
            Object.keys(t).forEach((k) => {
              if (k.startsWith('recurrence_')) delete (t as any)[k];
            });
            Object.assign(t, cleanedDone, { recursif: false });
          }
          t.statutId = statItem.id;
          t.statut = statItem.nom;
          if (statItem.systemCode !== 'supprime') {
            delete t.isTrash;
          }
          if (statItem.systemCode === 'termine' || statItem.systemCode === 'supprime') {
            t.selection = false;
          }
        }
        t.updatedAt = nowStampIso;
        count++;
      } else if (
        cascadeTrashIds &&
        cascadeTrashIds.has(t.id_element) &&
        !t.isVirtualRecurrence &&
        statItem
      ) {
        t.statutId = statItem.id;
        t.statut = statItem.nom;
        t.selection = false;
        t.updatedAt = nowStampIso;
      }

      if (cascadeTrashIds && cascadeTrashIds.has(t.id_element)) {
        delete t.isTrash;
      }
    });

    if (cascadeTrashIds) {
      purgeElementUiStateKeysLocal(cascadeTrashIds);
    }

    if (statItem && statItem.systemCode !== 'termine' && statItem.systemCode !== 'supprime') {
      reopenAncestorsForActiveElementsLocal(selectedIdSet);
    }

    if (generatedBulkOccurrences.length > 0) {
      AppState.elements.push(...generatedBulkOccurrences);
    }

    if (movedDateEntries.length > 0) {
      shiftBulkMovedElementsDescendantsDatesLocal(movedDateEntries, selectedIdSet);
    }

    if (count > 0) {
      defaultIncrementalProjectionCache.clear();
      clearAllElementSelectionsUI();
      AppState.elements = sortElements(AppState.elements);
      void saveStateToStorage();
      closeModal('modal-bulk-edit');
      renderActiveView();
      updateCounters();
      updateFilterModalCounts();
      renderAgendasList();
      showToast(`${count} élément(s) modifié(s) en masse avec succès !`, 'success');
    } else {
      closeModal('modal-bulk-edit');
    }
  });

  document.getElementById('btn-bulk-complete')?.addEventListener('click', () => {
    const selected = getSelectedElementsForBulkActionLocal();
    if (selected.length === 0) return;

    const lockCheck = validateParentTransitionLocal(
      selected.map((t) => t.id_element),
      'complete'
    );
    if (!lockCheck.allowed) {
      showToast(lockCheck.message, 'warning');
      return;
    }

    const statTermine = resolveRefItemBySystemCode('statuts', 'termine', 'Terminé');
    const statActive = resolveRefItemBySystemCode('statuts', 'active', 'Activé');
    const selectedIdSet = new Set(selected.map((t) => t.id_element));

    let count = 0;
    const generatedOccurrences: AgendaElement[] = [];
    let nextId = Math.max(...AppState.elements.map((t) => t.id_element || 0), 0);
    AppState.elements.forEach((t) => {
      if (selectedIdSet.has(t.id_element)) {
        const wasActiveRecurring =
          getElementStatusCode(t) !== 'termine' && isElementEffectivelyRecurring(t, AppState.refTables);
        if (wasActiveRecurring) {
          nextId += 1;
          const nextDate = calculateNextOccurrence(t.date_prevue, t, getBusinessDaysConfig());
          const nextOcc: AgendaElement = {
            ...t,
            id_element: nextId,
            date_prevue: nextDate,
            ...resolvePreservedRecurringStatus(t, statActive),
            selection: false,
            duree_reelle: 0,
            recursif: true,
          };
          delete nextOcc.ordre;
          generatedOccurrences.push(nextOcc);
          const cleanedDone = resetElementRecurrenceToNone(t);
          Object.keys(t).forEach((k) => {
            if (k.startsWith('recurrence_')) delete (t as any)[k];
          });
          Object.assign(t, cleanedDone, {
            recursif: false,
          });
        }
        delete t.isTrash;
        t.statut = statTermine?.nom || 'Terminé';
        t.statutId = statTermine?.id || 'stat_termine';
        t.selection = false;
        count++;
      }
    });
    if (generatedOccurrences.length > 0) {
      AppState.elements.push(...generatedOccurrences);
    }
    if (count > 0) {
      clearAllElementSelectionsUI();
      AppState.elements = sortElements(AppState.elements);
      void saveStateToStorage();
      renderActiveView();
      updateCounters();
      updateFilterModalCounts();
      renderAgendasList();
      showToast(`${count} élément(s) marqué(s) comme terminé(s).`, 'success');
    }
  });

  document.getElementById('btn-bulk-active')?.addEventListener('click', () => {
    const selected = getSelectedElementsForBulkActionLocal();
    if (selected.length === 0) return;
    const selectedIdSet = new Set(selected.map((t) => t.id_element));
    const statActive = resolveRefItemBySystemCode('statuts', 'active', 'Activé');
    let count = 0;
    AppState.elements.forEach((t) => {
      if (selectedIdSet.has(t.id_element)) {
        delete t.isTrash;
        t.statut = statActive?.nom || 'Activé';
        t.statutId = statActive?.id || 'stat_active';
        t.selection = false;
        count++;
      }
    });
    if (count > 0) {
      reopenAncestorsForActiveElementsLocal(selectedIdSet);
      clearAllElementSelectionsUI();
      AppState.elements = sortElements(AppState.elements);
      void saveStateToStorage();
      renderActiveView();
      updateCounters();
      updateFilterModalCounts();
      renderAgendasList();
      showToast(`${count} élément(s) réactivé(s).`, 'success');
    }
  });

  document.querySelectorAll<HTMLInputElement>('input[name="bulk-date-mode"]').forEach((radio) => {
    radio.addEventListener('change', refreshBulkDateModalUI);
  });
  for (const inpId of ['bulk-date-ref-input', 'bulk-date-input']) {
    const inpEl = document.getElementById(inpId);
    inpEl?.addEventListener('input', refreshBulkDateModalUI);
    inpEl?.addEventListener('change', refreshBulkDateModalUI);
    inpEl?.addEventListener('keydown', (ev: Event) => {
      const ke = ev as KeyboardEvent;
      if (ke.key === 'Enter' && !ke.isComposing) {
        ke.preventDefault();
        confirmBulkDateModal();
      }
    });
  }
  document.getElementById('btn-bulk-date')?.addEventListener('click', openBulkDateModal);
  document.getElementById('btn-confirm-bulk-date')?.addEventListener('click', confirmBulkDateModal);

  document.getElementById('btn-bulk-delete')?.addEventListener('click', () => {
    const trashMode = isTrashFilterActiveLocal();
    const selected = getSelectedElementsForBulkActionLocal();
    if (selected.length === 0) return;
    const selectedIdArray = selected.map((t) => t.id_element);

    const lockCheck = validateParentTransitionLocal(
      selectedIdArray,
      trashMode ? 'permanent' : 'trash'
    );
    if (!lockCheck.allowed) {
      showToast(lockCheck.message, 'warning');
      return;
    }

    const selectedIds = new Set(selectedIdArray);
    if (trashMode) {
      openConfirmDeleteModal(
        `Confirmez-vous la suppression définitive et irréversible des ${selectedIds.size} élément(s) sélectionné(s) de la corbeille ?`,
        () => {
          const removed = permanentlyDeleteElements(selectedIds);
          if (removed > 0) {
            showToast(`${removed} élément(s) supprimé(s) définitivement.`, 'warning');
          }
        },
        { allowTrashChoice: false }
      );
      return;
    }

    openConfirmDeleteModal(
      `Souhaitez-vous supprimer les ${selectedIds.size} élément(s) sélectionné(s) (avec cascade sur leur éventuelle descendance clôturée) ? Choisissez le mode de suppression ci-dessous :`,
      (mode) => {
        if (mode === 'permanent') {
          const removed = permanentlyDeleteElements(selectedIds);
          if (removed > 0) {
            showToast(`${removed} élément(s) supprimé(s) définitivement.`, 'warning');
          }
          return;
        }
        const delFn = win?.AgendaLogic?.deleteElementsFromList || deleteElementsFromList;
        if (delFn) {
          const res = delFn(
            AppState.elements,
            Array.from(selectedIds),
            'trash',
            AppState.refTables
          );
          if (!res.ok) {
            showToast(res.message || 'Suppression bloquée par des sous-éléments actifs.', 'warning');
            return;
          }
          const allImpacted = [
            ...selectedIdArray,
            ...getAllDescendantIdsLocal(selectedIdArray, AppState.elements),
          ];
          purgeElementUiStateKeysLocal(allImpacted);
          AppState.elements = sortElements(res.elements);
          clearAllElementSelectionsUI();
          if (res.affectedCount > 0) {
            void saveStateToStorage();
            renderActiveView();
            updateCounters();
            updateFilterModalCounts();
            updateSelectionActionBar();
            renderAgendasList();
            showToast(`${res.affectedCount} élément(s) déplacé(s) vers la corbeille.`, 'info');
          }
        }
      },
      { allowTrashChoice: true }
    );
  });

  document.getElementById('btn-bulk-deselect')?.addEventListener('click', () => {
    AppState.elements.forEach((t) => {
      t.selection = false;
    });
    void saveStateToStorage();
    renderActiveView();
    showToast('Sélection réinitialisée.', 'info');
  });

  for (const cfg of ELEMENT_ACTOR_SELECT_CONFIGS) {
    const sel = document.getElementById(cfg.selectId) as HTMLSelectElement | null;
    if (!sel) continue;
    sel.addEventListener('change', () => {
      if (sel.value === CREATE_NEW_PERSON_OPTION_VALUE) {
        const fallbackRespId = AppState.personnes[0]?.id_personne || 1;
        sel.value = sel.dataset.lastActorValue || (cfg.required ? String(fallbackRespId) : '');
        syncElementActorQuickButtonsState();
        getUiCoreCallbacks().openPersonModalFromElementActor?.({ selectId: cfg.selectId, mode: 'create', defaultRole: cfg.defaultRole });
        return;
      }
      sel.dataset.lastActorValue = sel.value;
      syncElementActorQuickButtonsState();
    });
    sel.addEventListener('dblclick', (ev) => {
      ev.preventDefault();
      const pid = Number(sel.value) || 0;
      getUiCoreCallbacks().openPersonModalFromElementActor?.(
        pid > 0
          ? { selectId: cfg.selectId, mode: 'edit', personId: pid, defaultRole: cfg.defaultRole }
          : { selectId: cfg.selectId, mode: 'create', defaultRole: cfg.defaultRole }
      );
    });
  }

  document.getElementById('modal-element')?.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    const editBtn = target?.closest<HTMLButtonElement>('.btn-actor-quick-edit[data-actor-edit-for]');
    if (editBtn) {
      ev.preventDefault();
      const selectId = editBtn.dataset.actorEditFor || '';
      const sel = document.getElementById(selectId) as HTMLSelectElement | null;
      const pid = Number(sel?.value) || 0;
      if (pid > 0) {
        getUiCoreCallbacks().openPersonModalFromElementActor?.({
          selectId, mode: 'edit', personId: pid, defaultRole: sel?.dataset?.actorRole || 'Responsable',
        });
      }
      return;
    }
    const createBtn = target?.closest<HTMLButtonElement>('.btn-actor-quick-create[data-actor-create-for]');
    if (createBtn) {
      ev.preventDefault();
      const selectId = createBtn.dataset.actorCreateFor || '';
      if (selectId) {
        getUiCoreCallbacks().openPersonModalFromElementActor?.({
          selectId, mode: 'create', defaultRole: createBtn.dataset.actorRole || 'Responsable',
        });
      }
    }
  });
}

registerModalCloseHook((id) => {
  if (id === 'modal-camera-capture') {
    stopCameraStream();
  } else if (id === 'modal-media-viewer' && typeof document !== 'undefined') {
    const vidEl = document.getElementById('media-viewer-video') as HTMLVideoElement | null;
    if (vidEl) {
      try { vidEl.pause(); } catch { /* ignore */ }
      vidEl.removeAttribute('src');
    }
  } else if (id === 'modal-voice-fallback') {
    if (activeSpeechRecognition) {
      const recToAbort = activeSpeechRecognition;
      detachRecognitionHandlers(recToAbort);
      activeSpeechRecognition = null;
      activeSpeechInterimText = '';
      try { recToAbort.abort ? recToAbort.abort() : recToAbort.stop(); } catch { /* ignore */ }
    }
    clearActiveSpeechState();
  } else if (id === 'modal-element') {
    closeParentTreePopover();
    clearElementFormDraftOnCloseOrSubmit();
  }
});

registerFormDraftDomHelpers({
  getElementMedias: () => [...elementFormMedias], setElementMedias: (medias) => setElementMediaEditorList(medias),
  getPersonMedias: () => [...personFormMedias], setPersonMedias: (medias) => setPersonMediaEditorList(medias),
  getSelectedCategoryIds: () => getSelectedElementFormCategoryIds(), setSelectedCategoryIds: (ids) => renderElementFormCategoriesSelector(ids),
  setParentValue: (val) => setElementFormParentValue(val), syncModalTextareas: (root) => syncModalAutoExpandTextareas(root),
});

registerUiCoreCallbacks({ updateFilterModalCounts, refreshDynamicRefControls, openElementModal, toggleElementComplete, confirmDeleteElementById, openMediaViewerModal });

