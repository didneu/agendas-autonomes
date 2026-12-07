/**
 * @file src/ui/modals/agendasManagerModal.ts
 * @description Gestion multi-agendas (création, renommage, basculement 0 ms, suppression),
 * transfert copie/déplacement avec cascade WBS entre agendas, synchronisation CSV dossier local
 * et déclenchement de la sauvegarde directe en un seul clic.
 */

import {
  DEFAULT_INITIAL_AGENDA_NAME,
  computeAgendaLeafStatusBreakdown,
  formatAgendaLeafStatusBreakdown,
  transferElementsBetweenAgendas,
  type AgendaElement,
  type AgendaReferenceTables as ReferenceTables,
} from '../../logic.ts';

export type AgendaLeafStatusCounts = ReturnType<typeof computeAgendaLeafStatusBreakdown>;

import {
  AppState,
  TRASH_ICON_SVG_HTML,
  activateAgendaImmediately,
  applyAgendaRecordToAppState,
  escapeHtml,
  getAllDescendantIdsLocal,
  getElementStatusCode,
  isLongPressSuppressingClick,
  registerUiCoreCallbacks,
  showToast,
} from '../core/appStateStore.ts';
import { clayIconSvg } from '../core/clay3dIcons.ts';

import {
  executeDirectAgendaSave,
  handleLocalPull,
  handleLocalPush,
  saveStateToStorage,
} from '../core/persistenceAndSyncUi.ts';

import { normalizeAppThemeLocal } from '../core/themeAndTypographyUi.ts';

import {
  openBatchExportZipModal,
  openExportZipModal,
  openImportZipModal,
  triggerBatchImportZipPicker,
} from '../core/backupImportExportUi.ts';

import { hideTouchTooltipImmediate } from '../views/calendarZoomAndTouchTooltips.ts';
import { updateHeaderUI } from '../views/headerController.ts';
import {
  clearAllElementSelectionsUI,
  renderActiveView,
  sortElements,
} from '../views/listAndDailyViews.ts';

import { closeModal, openConfirmDeleteModal, openModal } from './modalManager.ts';

let pendingTransferElementIds: number[] = [];
let agendasManagerEventsBound = false;

export function computeAgendaLeafBreakdownLocal(
  elementsList: AgendaElement[] | null | undefined,
  refTables?: ReferenceTables
): AgendaLeafStatusCounts {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.computeAgendaLeafStatusBreakdown) {
    return win.AgendaLogic.computeAgendaLeafStatusBreakdown(elementsList || [], refTables);
  }
  return computeAgendaLeafStatusBreakdown(elementsList || [], refTables);
}

export function formatAgendaLeafBreakdownLocal(counts: Partial<AgendaLeafStatusCounts> | null | undefined): string {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.formatAgendaLeafStatusBreakdown) {
    return win.AgendaLogic.formatAgendaLeafStatusBreakdown(counts);
  }
  return formatAgendaLeafStatusBreakdown({
    activeCount: Math.max(0, Math.trunc(Number(counts?.activeCount) || 0)),
    completedCount: Math.max(0, Math.trunc(Number(counts?.completedCount) || 0)),
    trashCount: Math.max(0, Math.trunc(Number(counts?.trashCount) || 0)),
  });
}

export function renderAgendasList(): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const container = document.getElementById('agendas-list-container');
  if (!container || !win?.OfflineDB) return;

  const list = win.OfflineDB.listAgendas();
  const activeId = AppState.activeAgendaId;

  if (list.length === 0) {
    container.innerHTML =
      '<div style="font-size: 12px; color: var(--color-text-muted); padding: 8px;">Aucun agenda trouvé.</div>';
    return;
  }

  container.innerHTML = list
    .map((a: any) => {
      const isActive = a.agendaId === activeId;
      const rec = !isActive ? win.OfflineDB.getAgenda(a.agendaId) : null;
      const elems = isActive ? AppState.elements || [] : rec?.elements || [];
      const refs = isActive ? AppState.refTables : rec?.refTables;
      const breakdown =
        isActive || rec
          ? computeAgendaLeafBreakdownLocal(elems, refs)
          : {
              activeCount: Number.isFinite(Number(a.activeCount))
                ? Number(a.activeCount)
                : Number(a.elementCount) || 0,
              completedCount: Number(a.completedCount) || 0,
              trashCount: Number(a.trashCount) || 0,
            };
      const statsText = formatAgendaLeafBreakdownLocal(breakdown);
      const ariaLabel = isActive
        ? `Agenda actif ${a.nom} (${statsText})`
        : `Ouvrir l'agenda ${a.nom} (${statsText})`;

      return `
        <div class="agenda-manage-row ${isActive ? 'is-active-agenda' : ''}" data-agenda-row-id="${escapeHtml(a.agendaId)}" role="button" tabindex="0" aria-current="${isActive ? 'true' : 'false'}" aria-label="${escapeHtml(ariaLabel)}">
          <div class="agenda-manage-row-main">
            <div class="agenda-manage-row-title">
              ${isActive ? '✅ ' : '📁 '}${escapeHtml(a.nom)}
            </div>
            <div class="agenda-manage-row-stats">
              ${escapeHtml(statsText)}
            </div>
          </div>
          <div class="agenda-manage-row-actions">
            ${!isActive ? `<button type="button" class="btn btn-primary btn-sm btn-switch-agenda" data-agenda-id="${escapeHtml(a.agendaId)}">Ouvrir</button>` : `<span style="font-size: 10.5px; font-weight: 700; color: var(--color-primary); padding: 0 4px;">Actif</span>`}
            <button type="button" class="btn btn-secondary btn-sm btn-rename-agenda-item" data-agenda-id="${escapeHtml(a.agendaId)}" title="Renommer cet agenda" aria-label="Renommer l'agenda ${escapeHtml(a.nom)}">${clayIconSvg('5B', { size: 18 })}</button>
            <button type="button" class="btn btn-secondary btn-sm btn-delete-agenda-item btn-trash-icon" data-agenda-id="${escapeHtml(a.agendaId)}" title="Supprimer cet agenda" aria-label="Supprimer l'agenda ${escapeHtml(a.nom)}">${TRASH_ICON_SVG_HTML}</button>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll<HTMLElement>('.agenda-manage-row').forEach((rowEl) => {
    rowEl.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest?.('.btn-rename-agenda-item, .btn-delete-agenda-item')) {
        return;
      }
      const targetId = rowEl.getAttribute('data-agenda-row-id');
      if (targetId) {
        activateAgendaImmediately(targetId);
      }
    });
    rowEl.addEventListener('keydown', (ev) => {
      if (ev.target !== rowEl) return;
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        const targetId = rowEl.getAttribute('data-agenda-row-id');
        if (targetId) {
          activateAgendaImmediately(targetId);
        }
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-switch-agenda').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const targetId = btn.dataset.agendaId;
      if (targetId) {
        activateAgendaImmediately(targetId);
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-rename-agenda-item').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const targetId = btn.dataset.agendaId;
      if (targetId) openRenameAgendaModal(targetId);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-delete-agenda-item').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const targetId = btn.dataset.agendaId;
      if (!targetId || !win?.OfflineDB) return;
      const rec = win.OfflineDB.getAgenda(targetId);
      const label = rec ? rec.nom : targetId;
      const allAgendas = win.OfflineDB.listAgendas();
      const warnMsg =
        allAgendas.length <= 1
          ? `Vider tous les éléments de l'agenda "${label}" ? (Un agenda vierge prêt à l'emploi sera conservé.)`
          : `Supprimer définitivement l'agenda "${label}" et son fichier JSON ?`;

      openConfirmDeleteModal(warnMsg, async () => {
        try {
          const res = await win.OfflineDB.deleteAgenda(targetId);
          if (res.switchedTo) {
            applyAgendaRecordToAppState(res.switchedTo);
          }
          renderAgendasList();
          renderActiveView();
          showToast(res.wasLast ? `Éléments de "${label}" vidés.` : `Agenda "${label}" supprimé.`, 'info');
        } catch (err: any) {
          console.error('[App][deleteAgenda] Erreur suppression agenda :', err);
          showToast("Erreur lors de la suppression de l'agenda : " + (err?.message || String(err)), 'danger');
        }
      });
    });
  });
}

export function openAgendasModal(): void {
  if (typeof hideTouchTooltipImmediate === 'function') {
    hideTouchTooltipImmediate();
  }
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.OfflineDB && AppState.activeAgendaId) {
    const wasDirty = win.OfflineDB.isDirty?.() ?? false;
    if (typeof win.OfflineDB.stageActiveAgendaInMemory === 'function') {
      win.OfflineDB.stageActiveAgendaInMemory(AppState.activeAgendaId, AppState, {
        markDirty: wasDirty,
        persistInBackground: true,
      });
    } else {
      void win.OfflineDB.saveActiveAgenda(AppState.activeAgendaId, AppState, { markDirty: wasDirty });
    }
  }
  renderAgendasList();
  if (typeof document !== 'undefined') {
    const input = document.getElementById('new-agenda-name-input') as HTMLInputElement | null;
    if (input) input.value = '';
  }
  openModal('modal-agendas');
}

export function openRenameAgendaModal(agendaId = AppState.activeAgendaId): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const rec = win?.OfflineDB?.getAgenda?.(agendaId);
  const currentNom = rec?.nom || AppState.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME;
  const idInput = document.getElementById('rename-agenda-id-input') as HTMLInputElement | null;
  const nameInput = document.getElementById('rename-agenda-name-input') as HTMLInputElement | null;
  if (idInput) idInput.value = agendaId;
  if (nameInput) nameInput.value = currentNom;
  openModal('modal-rename-agenda');
  setTimeout(() => nameInput?.focus(), 60);
}

/* Modale Copie / Déplacement Multi-Agendas (Spec 6.1 & 6.2) */
export function syncAgendaTransferModeUI(): void {
  if (typeof document === 'undefined') return;
  const checkedMode = document.querySelector<HTMLInputElement>('input[name="agenda-transfer-mode"]:checked');
  const mode = checkedMode?.value === 'move' ? 'move' : 'copy';
  const listEl = document.getElementById('transfer-agendas-list');
  const emptyHintEl = document.getElementById('transfer-empty-hint') as HTMLElement | null;
  const confirmBtn = document.getElementById('btn-confirm-agenda-transfer') as HTMLButtonElement | null;
  if (!listEl) return;

  const currentCb = listEl.querySelector<HTMLInputElement>(
    'input.transfer-target-checkbox[data-is-current-agenda="1"]'
  );
  const currentLabel = currentCb?.closest('.transfer-agenda-item');
  const otherCbs = Array.from(
    listEl.querySelectorAll<HTMLInputElement>('input.transfer-target-checkbox:not([data-is-current-agenda="1"])')
  );

  if (currentCb) {
    if (mode === 'move') {
      currentCb.checked = false;
      currentCb.disabled = true;
      if (currentLabel) currentLabel.classList.add('is-disabled');
    } else {
      currentCb.disabled = false;
      if (currentLabel) currentLabel.classList.remove('is-disabled');
    }
  }

  if (mode === 'move' && otherCbs.length === 0) {
    if (emptyHintEl) emptyHintEl.style.display = 'block';
    if (confirmBtn) confirmBtn.disabled = true;
  } else {
    if (emptyHintEl) emptyHintEl.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = false;
  }
}

export function openAgendaTransferModal(elementIds: number | number[]): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const rawIds = Array.isArray(elementIds) ? elementIds : [elementIds];
  const resolvedSet = new Set<number>();
  rawIds.forEach((rawId) => {
    const nid = Number(rawId);
    if (!Number.isFinite(nid) || nid === 0) return;
    if (nid > 0) {
      resolvedSet.add(nid);
    } else {
      const matched = AppState.elements.find((t) => t.id_element === nid);
      if (matched?.parent_element_id && matched.parent_element_id > 0) {
        resolvedSet.add(matched.parent_element_id);
      }
    }
  });
  pendingTransferElementIds = Array.from(resolvedSet).filter((id) =>
    AppState.elements.some(
      (t) =>
        !t.isVirtualRecurrence &&
        !t.isTrash &&
        getElementStatusCode(t) !== 'supprime' &&
        t.id_element === id
    )
  );
  if (pendingTransferElementIds.length === 0) {
    showToast('Aucun élément valide sélectionné pour le transfert.', 'warning');
    return;
  }

  const cascadeDescIds = getAllDescendantIdsLocal(pendingTransferElementIds).filter(
    (did) => !pendingTransferElementIds.includes(did)
  );
  const cascadeNote =
    cascadeDescIds.length > 0 ? ` (+ ${cascadeDescIds.length} sous-élément(s) en cascade)` : '';

  const summaryEl = document.getElementById('transfer-element-summary');
  const listEl = document.getElementById('transfer-agendas-list') as HTMLElement | null;
  const copyRadio = document.querySelector<HTMLInputElement>(
    'input[name="agenda-transfer-mode"][value="copy"]'
  );
  if (copyRadio) copyRadio.checked = true;

  const currentAgendaName = AppState.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME;
  if (summaryEl) {
    if (pendingTransferElementIds.length === 1) {
      const t = AppState.elements.find((x) => x.id_element === pendingTransferElementIds[0]);
      summaryEl.textContent = `Élément concerné : « ${t?.titre_element || '#' + pendingTransferElementIds[0]} »${cascadeNote}`;
    } else {
      summaryEl.textContent = `${pendingTransferElementIds.length} élément(s) sélectionné(s)${cascadeNote} depuis « ${currentAgendaName} »`;
    }
  }

  const allAgendas: any[] = win?.OfflineDB?.listAgendas?.() || [];
  const otherAgendas = allAgendas.filter((a) => a.agendaId !== AppState.activeAgendaId);
  const precheckCurrent = otherAgendas.length === 0;

  if (listEl) {
    listEl.style.display = 'flex';
    const currentAgendaHtml = `
      <label class="transfer-agenda-item" data-current-agenda-item="1">
        <span style="display: flex; align-items: center; gap: 8px; min-width: 0;">
          <input type="checkbox" class="transfer-target-checkbox" data-is-current-agenda="1" value="${escapeHtml(AppState.activeAgendaId)}" ${precheckCurrent ? 'checked' : ''} />
          <span style="overflow: hidden; text-overflow: ellipsis;">📋 Dupliquer dans l'agenda courant (« ${escapeHtml(currentAgendaName)} »)</span>
        </span>
        <span style="font-size: 11px; color: var(--color-primary); font-weight: 700; white-space: nowrap;">Agenda actif</span>
      </label>
    `;
    const otherAgendasHtml = otherAgendas
      .map(
        (a) => `
      <label class="transfer-agenda-item">
        <span style="display: flex; align-items: center; gap: 8px; min-width: 0;">
          <input type="checkbox" class="transfer-target-checkbox" value="${escapeHtml(a.agendaId)}" />
          <span style="overflow: hidden; text-overflow: ellipsis;">📁 ${escapeHtml(a.nom)}</span>
        </span>
        <span style="font-size: 11px; color: var(--color-text-muted); white-space: nowrap;">${a.elementCount} actif(s)</span>
      </label>
    `
      )
      .join('');
    listEl.innerHTML = currentAgendaHtml + otherAgendasHtml;
  }
  syncAgendaTransferModeUI();
  openModal('modal-agenda-transfer');
}

export async function executeAgendaTransfer(): Promise<void> {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const checkedBoxes = Array.from(
    document.querySelectorAll<HTMLInputElement>('.transfer-target-checkbox:checked:not(:disabled)')
  );
  const targetAgendaIds = checkedBoxes.map((cb) => cb.value).filter(Boolean);
  if (targetAgendaIds.length === 0) {
    showToast('Sélectionnez au moins une destination.', 'warning');
    return;
  }
  const checkedMode = document.querySelector<HTMLInputElement>('input[name="agenda-transfer-mode"]:checked');
  const mode: 'move' | 'copy' = checkedMode?.value === 'move' ? 'move' : 'copy';
  const effectiveTargetIds =
    mode === 'move' ? targetAgendaIds.filter((aid) => aid !== AppState.activeAgendaId) : targetAgendaIds;
  if (effectiveTargetIds.length === 0) {
    showToast('Sélectionnez au moins un autre agenda pour un déplacement.', 'warning');
    return;
  }

  const targetAgendas: Record<string, any> = {};
  effectiveTargetIds.forEach((aid) => {
    if (aid === AppState.activeAgendaId) return;
    const rec = win?.OfflineDB?.getAgenda?.(aid);
    if (rec) {
      targetAgendas[aid] = {
        parametres: rec.parametres,
        personnes: rec.personnes || [],
        elements: rec.elements || [],
        refTables: rec.refTables,
      };
    }
  });

  const transferFn = win?.AgendaLogic?.transferElementsBetweenAgendas || transferElementsBetweenAgendas;
  if (!transferFn) {
    showToast('Module de transfert en cours de chargement...', 'warning');
    return;
  }

  const result = transferFn({
    sourceAgendaId: AppState.activeAgendaId,
    sourceElements: AppState.elements,
    sourcePeople: AppState.personnes,
    sourceRefTables: AppState.refTables,
    selectedElementIds: pendingTransferElementIds,
    targetAgendas,
    targetAgendaIds: effectiveTargetIds,
    mode,
  });

  if (result.transferredCount === 0 || result.targetAgendaCount === 0) {
    showToast("Aucun élément n'a pu être transféré.", 'warning');
    return;
  }

  if (mode === 'move') {
    const remainingSourceIds = new Set(
      (result.sourceElements || [])
        .filter((t: any) => t && !t.isVirtualRecurrence && Number(t.id_element) > 0)
        .map((t: any) => Number(t.id_element))
    );
    const movedSourceIds = (AppState.elements || [])
      .filter(
        (t) =>
          t &&
          !t.isVirtualRecurrence &&
          Number(t.id_element) > 0 &&
          !remainingSourceIds.has(Number(t.id_element))
      )
      .map((t) => Number(t.id_element));
    if (movedSourceIds.length > 0 && win?.OfflineDB?.recordDeletedElementIds) {
      win.OfflineDB.recordDeletedElementIds(AppState.activeAgendaId, movedSourceIds);
    }
  }

  AppState.elements = sortElements(result.sourceElements);
  clearAllElementSelectionsUI();
  void saveStateToStorage();

  if (win?.OfflineDB) {
    for (const [aid, slice] of Object.entries(result.updatedTargets)) {
      if (aid === AppState.activeAgendaId) continue;
      await win.OfflineDB.saveAgendaSnapshot(aid, slice, { markDirty: true });
    }
  }

  const duplicatedInCurrent = mode === 'copy' && effectiveTargetIds.includes(AppState.activeAgendaId);
  const externalCount = effectiveTargetIds.filter((aid) => aid !== AppState.activeAgendaId).length;

  closeModal('modal-agenda-transfer');
  if (document.getElementById('modal-element')?.classList.contains('is-open') && mode === 'move') {
    closeModal('modal-element');
  }
  renderAgendasList();
  renderActiveView();

  if (mode === 'move') {
    showToast(
      `${result.transferredCount} élément(s) déplacé(s) vers ${result.targetAgendaCount} agenda(s) !`,
      'success'
    );
  } else if (duplicatedInCurrent && externalCount === 0) {
    showToast(
      `${result.transferredCount} élément(s) dupliqué(s) dans l'agenda courant (arborescence incluse) !`,
      'success'
    );
  } else if (duplicatedInCurrent && externalCount > 0) {
    showToast(
      `${result.transferredCount} élément(s) dupliqué(s) dans l'agenda courant et copié(s) vers ${externalCount} autre(s) agenda(s) !`,
      'success'
    );
  } else {
    showToast(
      `${result.transferredCount} élément(s) copié(s) vers ${result.targetAgendaCount} agenda(s) !`,
      'success'
    );
  }
}

export function bindAgendasManagerModalEvents(): void {
  if (typeof document === 'undefined' || agendasManagerEventsBound) return;
  agendasManagerEventsBound = true;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  const headerListNameBtn = document.getElementById('header-list-name');
  if (headerListNameBtn) {
    let lastAgendaModalOpenAt = 0;
    let agendaTouchStartX = 0;
    let agendaTouchStartY = 0;
    let agendaTouchStartAt = 0;
    const triggerOpenAgendasFromHeader = () => {
      const now = Date.now();
      if (now - lastAgendaModalOpenAt < 320) return;
      lastAgendaModalOpenAt = now;
      openAgendasModal();
    };
    headerListNameBtn.addEventListener(
      'touchstart',
      (ev) => {
        if (ev.touches && ev.touches.length === 1) {
          agendaTouchStartX = ev.touches[0].clientX;
          agendaTouchStartY = ev.touches[0].clientY;
          agendaTouchStartAt = Date.now();
        }
      },
      { passive: true }
    );
    headerListNameBtn.addEventListener(
      'touchend',
      (ev) => {
        if (!agendaTouchStartAt || !ev.changedTouches || ev.changedTouches.length === 0) return;
        const elapsed = Date.now() - agendaTouchStartAt;
        const dx = Math.abs(ev.changedTouches[0].clientX - agendaTouchStartX);
        const dy = Math.abs(ev.changedTouches[0].clientY - agendaTouchStartY);
        agendaTouchStartAt = 0;
        if (elapsed < 450 && dx < 14 && dy < 14 && !document.body.classList.contains('is-dnd-dragging')) {
          if (ev.cancelable) ev.preventDefault();
          triggerOpenAgendasFromHeader();
        }
      },
      { passive: false }
    );
    headerListNameBtn.addEventListener('click', (ev) => {
      if (isLongPressSuppressingClick(ev.currentTarget as Element | null)) return;
      triggerOpenAgendasFromHeader();
    });
    headerListNameBtn.addEventListener(
      'wheel',
      (ev) => {
        if (headerListNameBtn.scrollWidth <= headerListNameBtn.clientWidth + 1) return;
        const delta = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
        if (delta !== 0) {
          headerListNameBtn.scrollLeft += delta;
          if (ev.cancelable) ev.preventDefault();
        }
      },
      { passive: false }
    );
    headerListNameBtn.addEventListener('keydown', (ev) => {
      if (headerListNameBtn.scrollWidth <= headerListNameBtn.clientWidth + 1) return;
      if (ev.key === 'ArrowRight') {
        headerListNameBtn.scrollLeft += 28;
        ev.preventDefault();
      } else if (ev.key === 'ArrowLeft') {
        headerListNameBtn.scrollLeft -= 28;
        ev.preventDefault();
      } else if (ev.key === 'Home') {
        headerListNameBtn.scrollLeft = 0;
        ev.preventDefault();
      } else if (ev.key === 'End') {
        headerListNameBtn.scrollLeft = headerListNameBtn.scrollWidth;
        ev.preventDefault();
      }
    });
  }

  document
    .getElementById('btn-rename-agenda')
    ?.addEventListener('click', () => openRenameAgendaModal(AppState.activeAgendaId));
  document.getElementById('btn-exit-save')?.addEventListener('click', (ev) => {
    void executeDirectAgendaSave(ev);
  });

  document.getElementById('btn-bulk-transfer')?.addEventListener('click', () => {
    const ids = AppState.elements
      .filter((t) => !t.isTrash && getElementStatusCode(t) !== 'supprime' && t.selection)
      .map((t) => t.id_element);
    openAgendaTransferModal(ids);
  });
  document.querySelectorAll<HTMLInputElement>('input[name="agenda-transfer-mode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      syncAgendaTransferModeUI();
    });
  });
  document.getElementById('btn-confirm-agenda-transfer')?.addEventListener('click', () => {
    void executeAgendaTransfer();
  });
  document.getElementById('btn-transfer-open-agendas')?.addEventListener('click', () => {
    closeModal('modal-agenda-transfer');
    openAgendasModal();
  });

  const createAgendaFromModal = async () => {
    const input = document.getElementById('new-agenda-name-input') as HTMLInputElement | null;
    const name = input ? input.value.trim() : '';
    if (!name) {
      showToast('Veuillez saisir un nom pour le nouvel agenda.', 'warning');
      return;
    }
    if (!win?.OfflineDB) return;
    try {
      if (typeof win.OfflineDB.stageActiveAgendaInMemory === 'function') {
        win.OfflineDB.stageActiveAgendaInMemory(AppState.activeAgendaId, AppState, {
          markDirty: win.OfflineDB.isDirty?.() ?? false,
          persistInBackground: true,
        });
      }
      if (input) input.value = '';
      closeModal('modal-agendas');
      const rec = await win.OfflineDB.createAgenda(
        name,
        AppState.personnes,
        normalizeAppThemeLocal(AppState.parametres?.theme)
      );
      applyAgendaRecordToAppState(rec);
      renderAgendasList();
      renderActiveView();
      showToast(`Nouvel agenda "${rec.nom}" créé et activé.`, 'success');
    } catch (err: any) {
      console.error("[App][createAgendaFromModal] Erreur création d'agenda :", err);
      showToast("Erreur lors de la création de l'agenda : " + (err?.message || String(err)), 'danger');
    }
  };

  document.getElementById('btn-create-new-agenda')?.addEventListener('click', () => {
    void createAgendaFromModal();
  });
  document.getElementById('new-agenda-name-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void createAgendaFromModal();
    }
  });

  document.getElementById('form-rename-agenda')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const idInp = document.getElementById('rename-agenda-id-input') as HTMLInputElement | null;
    const nameInp = document.getElementById('rename-agenda-name-input') as HTMLInputElement | null;
    const targetId = idInp?.value || AppState.activeAgendaId;
    const newNom = nameInp?.value?.trim() || '';
    if (!newNom || !win?.OfflineDB) return;

    try {
      const updated = await win.OfflineDB.renameAgenda(targetId, newNom);
      if (updated && targetId === AppState.activeAgendaId) {
        AppState.parametres.liste_nom = updated.nom;
        AppState.parametres.liste_fichier = updated.parametres?.liste_fichier || `${updated.nom}.zip`;
        void saveStateToStorage();
        updateHeaderUI();
        renderActiveView();
      }
      renderAgendasList();
      closeModal('modal-rename-agenda');
      showToast(`Agenda renommé en "${newNom}".`, 'success');
    } catch (err: any) {
      console.error('[App][renameAgenda] Erreur renommage agenda :', err);
      showToast('Erreur lors du renommage : ' + (err?.message || String(err)), 'danger');
    }
  });

  document.getElementById('btn-agendas-export-global-zip')?.addEventListener('click', () => {
    closeModal('modal-agendas');
    void openBatchExportZipModal();
  });
  document.getElementById('btn-agendas-import-global-zip')?.addEventListener('click', () => {
    closeModal('modal-agendas');
    triggerBatchImportZipPicker();
  });
  document.getElementById('btn-local-export-global-zip')?.addEventListener('click', () => {
    closeModal('modal-local-sync');
    void openBatchExportZipModal();
  });
  document.getElementById('btn-local-import-global-zip')?.addEventListener('click', () => {
    closeModal('modal-local-sync');
    triggerBatchImportZipPicker();
  });

  document.getElementById('btn-local-pick-dir')?.addEventListener('click', async () => {
    if (!win?.ZipLocalSync) return;
    try {
      const dirName = await win.ZipLocalSync.pickLocalDirectory();
      const dirEl = document.getElementById('local-sync-dir-name');
      if (dirEl && dirName) dirEl.textContent = dirName;
      if (dirName) showToast(`Dossier "${dirName}" lié avec succès.`, 'success');
    } catch (err: any) {
      if (err && err.name === 'AbortError') return;
      showToast('Sélection de dossier impossible : ' + (err?.message || String(err)), 'danger');
    }
  });
  document.getElementById('btn-local-push')?.addEventListener('click', () => {
    void handleLocalPush();
  });
  document.getElementById('btn-local-pull')?.addEventListener('click', () => {
    void handleLocalPull();
  });
  document.getElementById('btn-local-fallback-export')?.addEventListener('click', () => {
    closeModal('modal-local-sync');
    openExportZipModal();
  });
  document.getElementById('btn-local-fallback-import')?.addEventListener('click', () => {
    closeModal('modal-local-sync');
    openImportZipModal();
  });
}

registerUiCoreCallbacks({
  renderAgendasList,
  openAgendaTransferModal,
});
