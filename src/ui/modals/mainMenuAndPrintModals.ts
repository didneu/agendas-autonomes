/**
 * @file src/ui/modals/mainMenuAndPrintModals.ts
 * @description Menu Principal Hybride (Accès rapide Favoris + tiroirs accordéon), agrandissement des icônes de boutons,
 * modales de Recherche / Filtres / Regex, thèmes, mode d'emploi PDF, impression unitaire/groupée et import/export ZIP.
 */

import {
  APP_VERSION,
  computeReorderedIds,
  validateRegexFilterPattern,
  type AgendaElement,
  type Parametres,
  type Personne,
} from '../../logic.ts';
import { buildMainMenuToggleAllMarkup, clayIconSvg } from '../core/clay3dIcons.ts';

import {
   parseBooleanSearchQuery,
   evaluateBooleanSearchAst,
   expandIsolatedSearchBranchElements,
} from '../../logic.ts';

import {
  AppState,
  commitSearchSubmission,
  escapeHtml,
  filterActiveLeafElementsLocal,
  filterElementsByDateRange,
  findRefItem,
  formatDateFR,
  formatDateISO,
  formatPersonName,
  getFormattedElementTitleLocal,
  getPrimaryPhotoFromMediasLocal,
  getRecurrenceHorizonEndDateLocal,
  getTodayISO,
  getUiCoreCallbacks,
  handleSearchFieldTyping,
  isCompletedFilterActiveLocal,
  isLongPressSuppressingClick,
  isTextSearchQueryActive,
  isTrashFilterActiveLocal,
  registerUiCoreCallbacks,
  resetActiveSearchAndRestoreTree,
  setSearchRegexMode,
  showToast,
  suppressPostPointerDragClick,
} from '../core/appStateStore.ts';

import {
  buildElementRecurrencePatchFromDraft,
  getRecurrenceBuilder,
} from '../core/recurrenceBuilderUi.ts';

import { openLocalSyncModal, saveStateToStorage } from '../core/persistenceAndSyncUi.ts';

import {
  applyTheme,
  normalizeAppThemeLocal,
} from '../core/themeAndTypographyUi.ts';

import {
  executeBatchImportSelectedAgendas,
  executeConfirmedImportZip,
  executeExportZipFromModal,
  handleBatchZipConfirmClick,
  handleGlobalZipFileSelected,
  handleImportZipFileSelected,
  openBatchExportZipModal,
  openExportZipModal,
  openImportZipModal,
  refreshServerBackupsListUI,
  syncBatchZipExportFormatUI,
  syncExportZipModalUI,
  toggleAllBatchZipSelection,
  triggerBatchImportZipPicker,
} from '../core/backupImportExportUi.ts';

import {
  buildBulkPrintPdfSpec,
  buildCurrentViewPdfSpec,
  buildElementFichePdfSpec,
  buildParametresFichePdfSpec,
  buildPersonFichePdfSpec,
  downloadPrintPreviewHtml,
  exportCurrentAgendaToXlsx,
  exportCurrentPrintPreviewToPdf,
  generateBulkPrintDocumentHtml,
  generateElementFichePrintHtml,
  generateParametresFichePrintHtml,
  generatePersonFichePrintHtml,
  generatePrintDocumentHtml,
  openExcelImportModal,
  openGoogleSheetsModal,
  openPrintPreviewInNewTab,
  openPrintPreviewWithHtml,
  printCurrentView,
} from '../core/printAndSpreadsheetUi.ts';

import {
  markSuppressNextSearchBlurValidation,
  refreshMultiCriteriaFilterUI,
  resetAllFiltersAndSearchesUI,
  shouldSkipDeferredRegexBlur,
  syncSearchControlsUI,
  toggleDndNestingModeUI,
} from '../views/headerController.ts';

import {
  buildElementSearchCorpus,
  expandRegexContextualBranchElementsLocal,
  generateVirtualRecurrences,
  getFilteredElements,
  renderActiveView,
} from '../views/listAndDailyViews.ts';

import { closeModal, openModal } from './modalManager.ts';
import { openAgendasModal } from './agendasManagerModal.ts';
import { openStorageSecurityModal } from './storageVaultAndConflictModals.ts';
import {
  getElementFormMedias,
  getPersonFormMedias,
  getSelectedElementFormCategoryIds,
  handlePurgeTrash,
  openElementModal,
  refreshDynamicRefControls,
  updateFilterModalCounts,
} from './elementEditorAndMediaModal.ts';
import {
  openCustomSortModal,
  openParametresModal,
  renderParamRefTablesManager,
  renderPersonnesTable,
} from './settingsAndRefTablesModal.ts';

let mainMenuSearchFilterAndPrintBound = false;

/* Menu Principal Hybride (Objectif 01 Partie B : Accès rapide Favoris + Tiroirs accordéon) */
export function initMainMenuHybridUI(): void {
  if (typeof document === 'undefined') return;
  const modalEl = document.getElementById('modal-main-menu');
  if (!modalEl) return;

  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const logicApi = win?.AgendaLogic || {};
  const FAVORITES_STORAGE_KEY: string =
    logicApi.MAIN_MENU_FAVORITES_STORAGE_KEY || 'mes_agendas_v1632_main_menu_favorites_v1';
  const DEFAULT_FAVS: string[] = Array.isArray(logicApi.DEFAULT_MAIN_MENU_FAVORITE_IDS)
    ? logicApi.DEFAULT_MAIN_MENU_FAVORITE_IDS
    : [
        'menu-new-element',
        'menu-filter',
        'menu-agendas',
        'menu-export-zip',
        'menu-local-sync',
        'menu-parametres',
      ];
  const ALL_PANEL_IDS: string[] = Array.isArray(logicApi.MAIN_MENU_ACCORDION_IDS)
    ? logicApi.MAIN_MENU_ACCORDION_IDS
    : ['favorites', 'elements', 'sync', 'config', 'docs', 'future'];

  const normalizeFavs = (raw: unknown, fallbackWhenNull: boolean): string[] => {
    if (typeof logicApi.normalizeMainMenuFavoriteIds === 'function') {
      return logicApi.normalizeMainMenuFavoriteIds(raw, fallbackWhenNull);
    }
    if (raw === null || raw === undefined) {
      return fallbackWhenNull ? DEFAULT_FAVS.slice() : [];
    }
    let arr: unknown[] = Array.isArray(raw) ? raw : [];
    if (typeof raw === 'string') {
      try {
        const p = JSON.parse(raw);
        arr = Array.isArray(p) ? p : DEFAULT_FAVS.slice();
      } catch {
        return fallbackWhenNull ? DEFAULT_FAVS.slice() : [];
      }
    }
    const seen = new Set<string>();
    const out: string[] = [];
    arr.forEach((v) => {
      const rawStr = typeof v === 'string' ? v.trim() : '';
      const s = rawStr === 'menu-search' || rawStr === 'menu-regex' ? 'menu-filter' : rawStr;
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    });
    return out;
  };

  const loadFavoriteIds = (): string[] => {
    if (Array.isArray(AppState.parametres?.main_menu_favorites)) {
      const fromParams = normalizeFavs(AppState.parametres.main_menu_favorites, false);
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(fromParams));
      } catch {
        // Ignore
      }
      return fromParams;
    }
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (raw === null) {
        const initial = normalizeFavs(null, true);
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(initial));
        return initial;
      }
      return normalizeFavs(raw, true);
    } catch {
      return DEFAULT_FAVS.slice();
    }
  };

  const saveFavoriteIds = (ids: string[]): string[] => {
    const clean = normalizeFavs(ids, false);
    if (AppState.parametres) {
      AppState.parametres.main_menu_favorites = clean.slice();
    }
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    void saveStateToStorage();
    if (document.querySelector('#modal-parametres.is-open')) {
      renderParamRefTablesManager();
    }
    return clean;
  };

  let favoriteIds = loadFavoriteIds();
  let openPanelIds: string[] = ['favorites'];

  const applyOpenPanelsToDOM = () => {
    const openSet = new Set(openPanelIds);
    ALL_PANEL_IDS.forEach((pid) => {
      const panel = modalEl.querySelector(`[data-mm-panel="${pid}"]`);
      if (!panel) return;
      const trigger = panel.querySelector('[data-mm-acc-toggle]');
      const body = panel.querySelector('.mm-acc-body');
      const isOpen = openSet.has(pid);
      panel.classList.toggle('is-open', isOpen);
      if (trigger) trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      if (body) {
        if (isOpen) body.removeAttribute('hidden');
        else body.setAttribute('hidden', '');
      }
    });
    const toggleAllBtn = document.getElementById('btn-main-menu-toggle-all');
    if (toggleAllBtn) {
      const allOpen =
        typeof logicApi.areAllMainMenuAccordionsOpen === 'function'
          ? logicApi.areAllMainMenuAccordionsOpen(openPanelIds)
          : ALL_PANEL_IDS.every((id) => openSet.has(id));
      toggleAllBtn.innerHTML = buildMainMenuToggleAllMarkup(allOpen);
      toggleAllBtn.setAttribute('aria-expanded', allOpen ? 'true' : 'false');
    }
  };

  const formatCountLabel = (n: number, nounSingular: string, nounPlural: string) =>
    `${n} ${n > 1 ? nounPlural : nounSingular}`;

  const syncPinButtonsAndCounts = () => {
    const favSet = new Set(favoriteIds);
    modalEl
      .querySelectorAll<HTMLButtonElement>('[data-menu-container] .mm-fav-pin-btn[data-fav-pin]')
      .forEach((btn) => {
        const itemId = btn.getAttribute('data-fav-pin') || '';
        const pinned = favSet.has(itemId);
        btn.classList.toggle('is-pinned', pinned);
        btn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
        if (!btn.querySelector('svg[data-clay-icon]')) {
          btn.innerHTML = clayIconSvg('45B', { size: 18 });
        }
        btn.title = pinned ? "Retirer d'Accès rapide" : 'Épingler dans Accès rapide';
      });
    const favCountEl = document.getElementById('mm-acc-count-favorites');
    if (favCountEl) {
      favCountEl.textContent = formatCountLabel(favoriteIds.length, 'commande', 'commandes');
    }
    const sectionMap: Array<[string, string, string, string]> = [
      ['elements', 'main-menu-elements', 'commande', 'commandes'],
      ['sync', 'main-menu-sync', 'commande', 'commandes'],
      ['config', 'main-menu-config', 'commande', 'commandes'],
      ['docs', 'main-menu-docs', 'commande', 'commandes'],
      ['future', 'main-menu-future', 'option', 'options'],
    ];
    sectionMap.forEach(([secId, cid, sing, plur]) => {
      const countEl = document.getElementById(`mm-acc-count-${secId}`);
      const cont = modalEl.querySelector(`[data-menu-container="${cid}"]`);
      if (countEl && cont) {
        const total = cont.querySelectorAll('[data-menu-item-id]').length;
        countEl.textContent = formatCountLabel(total, sing, plur);
      }
    });
  };

  const FAV_MOUSE_THRESHOLD_PX = 6;
  const FAV_TOUCH_HOLD_MS = 480;
  const FAV_TOUCH_CANCEL_PX = 12;
  let draggedFavRow: HTMLElement | null = null;
  let activeFavPointerCancel: (() => void) | null = null;

  const clearFavDragMarkers = () => {
    modalEl.querySelectorAll('#main-menu-favorites-grid .mm-fav-item-row').forEach((el) => {
      el.classList.remove('is-menu-dragging', 'menu-drag-over-before', 'menu-drag-over-after');
    });
  };

  const isFavoritesVerticalStack = (favGrid: HTMLElement | null): boolean => {
    if (!favGrid) return false;
    const visibleRows = Array.from(favGrid.children).filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement && el.hasAttribute('data-fav-row-id') && el.offsetParent !== null
    );
    if (visibleRows.length < 2) return false;
    const r0 = visibleRows[0].getBoundingClientRect();
    const r1 = visibleRows[1].getBoundingClientRect();
    return Math.abs(r0.left - r1.left) < 10 && Math.abs(r0.top - r1.top) > 10;
  };

  const computeAfterForFavoritesRect = (
    favGrid: HTMLElement | null,
    rect: DOMRect,
    clientX: number,
    clientY: number
  ): boolean => {
    const vertical = isFavoritesVerticalStack(favGrid);
    if (typeof logicApi.computeMenuDropPosition === 'function') {
      return logicApi.computeMenuDropPosition(rect, clientX, clientY, vertical) === 'after';
    }
    return vertical
      ? clientY > rect.top + rect.height / 2
      : clientX > rect.left + rect.width / 2;
  };

  const commitFavoritesReorder = (
    favGrid: HTMLElement | null,
    draggedId: string,
    targetId: string,
    isAfter: boolean
  ) => {
    if (!favGrid || !draggedId || !targetId || draggedId === targetId) return;
    const nextIds: string[] =
      typeof logicApi.reorderMainMenuFavoriteIds === 'function'
        ? logicApi.reorderMainMenuFavoriteIds(
            favoriteIds,
            draggedId,
            targetId,
            isAfter ? 'after' : 'before'
          )
        : computeReorderedIds(favoriteIds, draggedId, targetId, isAfter ? 'after' : 'before');
    favoriteIds = saveFavoriteIds(nextIds);

    const rowMap = new Map<string, Element>();
    Array.from(favGrid.children).forEach((el) => {
      const rid = el.getAttribute && el.getAttribute('data-fav-row-id');
      if (rid) rowMap.set(rid, el);
    });
    favoriteIds.forEach((id) => {
      const rowEl = rowMap.get(id);
      if (rowEl) {
        favGrid.appendChild(rowEl);
        rowMap.delete(id);
      }
    });
    rowMap.forEach((rowEl) => favGrid.appendChild(rowEl));
  };

  const bindFavoriteRowDragAndDrop = (
    favGrid: HTMLElement,
    favRow: HTMLElement,
    itemId: string
  ) => {
    favRow.setAttribute('draggable', 'false');

    favRow.addEventListener('dragstart', (e) => {
      const tgt = e.target as HTMLElement | null;
      if (tgt && tgt.closest && tgt.closest('.mm-fav-pin-btn')) {
        e.preventDefault();
        return;
      }
      if (tgt && tgt.closest && tgt.closest('.mm-fav-item-row') !== favRow) {
        return;
      }
      e.stopPropagation();
      if (typeof activeFavPointerCancel === 'function') {
        activeFavPointerCancel();
        activeFavPointerCancel = null;
      }
      draggedFavRow = favRow;
      document.body.classList.add('is-dnd-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', itemId || 'fav-item');
        } catch {
          // Ignore
        }
      }
      requestAnimationFrame(() => {
        if (draggedFavRow === favRow) {
          favRow.classList.add('is-menu-dragging');
        }
      });
    });

    favRow.addEventListener('dragend', () => {
      favRow.setAttribute('draggable', 'false');
      draggedFavRow = null;
      document.body.classList.remove('is-dnd-dragging');
      clearFavDragMarkers();
    });

    favRow.addEventListener('dragover', (e) => {
      if (!draggedFavRow || draggedFavRow === favRow || draggedFavRow.parentElement !== favGrid) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      clearFavDragMarkers();
      draggedFavRow.classList.add('is-menu-dragging');
      const rect = favRow.getBoundingClientRect();
      const isAfter = computeAfterForFavoritesRect(favGrid, rect, e.clientX, e.clientY);
      favRow.classList.add(isAfter ? 'menu-drag-over-after' : 'menu-drag-over-before');
    });

    favRow.addEventListener('dragleave', () => {
      favRow.classList.remove('menu-drag-over-before', 'menu-drag-over-after');
    });

    favRow.addEventListener('drop', (e) => {
      if (!draggedFavRow || draggedFavRow === favRow || draggedFavRow.parentElement !== favGrid) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const draggedId = draggedFavRow.getAttribute('data-fav-row-id') || '';
      const rect = favRow.getBoundingClientRect();
      const isAfter = computeAfterForFavoritesRect(favGrid, rect, e.clientX, e.clientY);
      clearFavDragMarkers();
      document.body.classList.remove('is-dnd-dragging');
      draggedFavRow = null;
      commitFavoritesReorder(favGrid, draggedId, itemId, isAfter);
    });

    favRow.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const tgt = e.target as HTMLElement | null;
      if (tgt && tgt.closest && tgt.closest('.mm-fav-pin-btn')) {
        return;
      }
      if (tgt && tgt.closest && tgt.closest('.mm-fav-item-row') !== favRow) {
        return;
      }

      const startX = e.clientX;
      const startY = e.clientY;
      const pointerId = e.pointerId;
      const isMouse = e.pointerType === 'mouse';
      favRow.setAttribute('draggable', isMouse ? 'true' : 'false');
      let lastX = startX;
      let lastY = startY;
      let isPointerDragging = false;
      let hasMovedBeyondTap = false;
      let holdTimer: ReturnType<typeof setTimeout> | null = null;
      let hoverTargetRow: HTMLElement | null = null;
      let hoverAfter = false;

      const preventFavTouchScroll = (tev: TouchEvent) => {
        if (isPointerDragging && tev.cancelable) {
          tev.preventDefault();
        }
      };

      const resolveFavPointerCandidate = (cx: number, cy: number) => {
        favGrid.querySelectorAll('.mm-fav-item-row').forEach((el) => {
          el.classList.remove('menu-drag-over-before', 'menu-drag-over-after');
        });
        hoverTargetRow = null;

        const prevPE = favRow.style.pointerEvents;
        favRow.style.pointerEvents = 'none';
        const hit = document.elementFromPoint(cx, cy);
        favRow.style.pointerEvents = prevPE;

        const candidate =
          hit && typeof hit.closest === 'function'
            ? (hit.closest('.mm-fav-item-row[data-fav-row-id]') as HTMLElement | null)
            : null;
        if (!candidate || candidate === favRow || candidate.parentElement !== favGrid) return;

        const rect = candidate.getBoundingClientRect();
        hoverAfter = computeAfterForFavoritesRect(favGrid, rect, cx, cy);
        hoverTargetRow = candidate;
        candidate.classList.add(hoverAfter ? 'menu-drag-over-after' : 'menu-drag-over-before');
      };

      const startFavPointerDrag = () => {
        if (isPointerDragging || draggedFavRow) return;
        isPointerDragging = true;
        favRow.classList.add('is-menu-dragging');
        document.body.classList.add('is-dnd-dragging');
        window.addEventListener('touchmove', preventFavTouchScroll, { passive: false });
        if (document.activeElement && typeof (document.activeElement as HTMLElement).blur === 'function') {
          try {
            (document.activeElement as HTMLElement).blur();
          } catch {
            // Ignore
          }
        }
        try {
          favRow.setPointerCapture(pointerId);
        } catch {
          // Ignore
        }
        resolveFavPointerCandidate(lastX, lastY);
      };

      if (!isMouse) {
        holdTimer = setTimeout(startFavPointerDrag, FAV_TOUCH_HOLD_MS);
      }

      const onFavPointerMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        if (draggedFavRow && !isPointerDragging) {
          cancelFavPointerFromHtml5();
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
            if (dist >= FAV_MOUSE_THRESHOLD_PX) {
              startFavPointerDrag();
            }
          } else if (dist > FAV_TOUCH_CANCEL_PX) {
            cleanupFavPointer();
          }
          return;
        }
        if (ev.cancelable) ev.preventDefault();
        resolveFavPointerCandidate(lastX, lastY);
      };

      const onFavPointerUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const wasDragging = isPointerDragging && hasMovedBeyondTap;
        const finalTarget = hoverTargetRow;
        const finalAfter = hoverAfter;
        clearFavDragMarkers();
        cleanupFavPointer();
        if (!wasDragging) return;
        suppressPostPointerDragClick(favGrid);
        if (finalTarget) {
          const targetId = finalTarget.getAttribute('data-fav-row-id') || '';
          commitFavoritesReorder(favGrid, itemId, targetId, finalAfter);
        }
      };

      const onFavPointerCancel = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        clearFavDragMarkers();
        cleanupFavPointer();
      };

      const cleanupFavPointer = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        favRow.setAttribute('draggable', 'false');
        window.removeEventListener('pointermove', onFavPointerMove);
        window.removeEventListener('pointerup', onFavPointerUp);
        window.removeEventListener('pointercancel', onFavPointerCancel);
        window.removeEventListener('touchmove', preventFavTouchScroll);
        favRow.classList.remove('is-menu-dragging');
        document.body.classList.remove('is-dnd-dragging');
        if (activeFavPointerCancel === cancelFavPointerFromHtml5) {
          activeFavPointerCancel = null;
        }
        try {
          if (favRow.hasPointerCapture && favRow.hasPointerCapture(pointerId)) {
            favRow.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore
        }
      };

      const cancelFavPointerFromHtml5 = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        isPointerDragging = false;
        window.removeEventListener('pointermove', onFavPointerMove);
        window.removeEventListener('pointerup', onFavPointerUp);
        window.removeEventListener('pointercancel', onFavPointerCancel);
        window.removeEventListener('touchmove', preventFavTouchScroll);
      };
      activeFavPointerCancel = cancelFavPointerFromHtml5;

      window.addEventListener('pointermove', onFavPointerMove, { passive: false });
      window.addEventListener('pointerup', onFavPointerUp);
      window.addEventListener('pointercancel', onFavPointerCancel);
    });
  };

  const favGridRoot = document.getElementById('main-menu-favorites-grid');
  if (favGridRoot && !favGridRoot.hasAttribute('data-fav-dnd-init')) {
    favGridRoot.setAttribute('data-fav-dnd-init', '1');
    favGridRoot.addEventListener(
      'click',
      (e) => {
        if (isLongPressSuppressingClick(e.target)) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );
  }

  const renderFavoritesGrid = () => {
    const favGrid = document.getElementById('main-menu-favorites-grid') as HTMLElement | null;
    if (!favGrid) return;
    favGrid.innerHTML = '';

    if (!favoriteIds.length) {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'mm-fav-empty';
      emptyDiv.textContent =
        'Aucune commande épinglée pour le moment. Dépliez une rubrique ci-dessous et cliquez sur ☆ pour épingler vos raccourcis favoris, ou cliquez sur « ★ Favoris par défaut ».';
      favGrid.appendChild(emptyDiv);
      syncPinButtonsAndCounts();
      return;
    }

    favoriteIds.forEach((itemId) => {
      const srcRow = modalEl.querySelector(`[data-menu-container] [data-menu-item-id="${itemId}"]`);
      if (!srcRow) return;
      const srcAction = srcRow.querySelector('a.btn, button.btn') as
        | HTMLAnchorElement
        | HTMLButtonElement
        | null;
      if (
        !srcAction ||
        ('disabled' in srcAction && srcAction.disabled) ||
        srcAction.classList.contains('is-untested-option-locked')
      ) {
        return;
      }

      const favRow = document.createElement('div');
      favRow.className = 'mm-fav-item-row menu-reorder-item';
      favRow.setAttribute('data-fav-row-id', itemId);

      const srcProxyLabel = srcRow.querySelector('.mm-icon-cmd-label');
      const plainTitle = (
        srcProxyLabel ? srcProxyLabel.textContent || '' : srcAction.title || srcAction.textContent || ''
      ).trim();

      if (srcAction.tagName.toLowerCase() === 'a') {
        const linkClone = document.createElement('a');
        linkClone.href = srcAction.getAttribute('href') || '#';
        if (srcAction.hasAttribute('download')) {
          linkClone.setAttribute('download', srcAction.getAttribute('download') || '');
        }
        linkClone.target = srcAction.getAttribute('target') || '_blank';
        linkClone.rel = srcAction.getAttribute('rel') || 'noopener noreferrer';
        linkClone.className = srcAction.className;
        linkClone.setAttribute('draggable', 'false');
        linkClone.style.textDecoration = 'none';
        linkClone.style.display = 'inline-flex';
        linkClone.style.alignItems = 'center';
        linkClone.innerHTML = srcAction.innerHTML;
        favRow.appendChild(linkClone);
      } else if (srcProxyLabel && srcAction.id) {
        const wrap = document.createElement('div');
        wrap.className = 'mm-icon-cmd-wrap';
        const iconBtn = document.createElement('button');
        iconBtn.type = 'button';
        iconBtn.className = srcAction.className;
        iconBtn.style.justifyContent = 'center';
        iconBtn.style.flex = '0 0 auto';
        iconBtn.title = srcAction.title || plainTitle;
        iconBtn.setAttribute('aria-label', srcAction.getAttribute('aria-label') || plainTitle);
        iconBtn.setAttribute('data-fav-exec-target', srcAction.id);
        iconBtn.innerHTML = srcAction.innerHTML;
        if (srcAction.hasAttribute('data-btn-icon-only')) {
          iconBtn.setAttribute('data-btn-icon-only', '1');
        }
        const lbl = document.createElement('span');
        lbl.className = srcProxyLabel.className;
        lbl.textContent = srcProxyLabel.textContent || plainTitle;
        lbl.setAttribute('data-fav-exec-target', srcAction.id);
        wrap.appendChild(iconBtn);
        wrap.appendChild(lbl);
        favRow.appendChild(wrap);
      } else {
        const btnClone = document.createElement('button');
        btnClone.type = 'button';
        btnClone.className = srcAction.className;
        if (srcAction.title) btnClone.title = srcAction.title;
        const srcAriaLabel = srcAction.getAttribute('aria-label');
        if (srcAriaLabel) btnClone.setAttribute('aria-label', srcAriaLabel);
        if (srcAction.hasAttribute('aria-pressed')) {
          btnClone.setAttribute('aria-pressed', srcAction.getAttribute('aria-pressed') || 'false');
        }
        if (srcAction.id) {
          btnClone.setAttribute('data-fav-exec-target', srcAction.id);
        }
        btnClone.innerHTML = srcAction.innerHTML;
        favRow.appendChild(btnClone);
      }

      const unpinBtn = document.createElement('button');
      unpinBtn.type = 'button';
      unpinBtn.className = 'mm-fav-pin-btn is-pinned';
      unpinBtn.setAttribute('data-fav-pin', itemId);
      unpinBtn.setAttribute('aria-pressed', 'true');
      unpinBtn.title = "Retirer d'Accès rapide";
      unpinBtn.setAttribute('aria-label', `Retirer ${plainTitle || itemId} d'Accès rapide`);
      unpinBtn.innerHTML = clayIconSvg('45B', { size: 18 });
      favRow.appendChild(unpinBtn);

      bindFavoriteRowDragAndDrop(favGrid, favRow, itemId);
      favGrid.appendChild(favRow);
    });

    syncPinButtonsAndCounts();
  };

  const toggleFavoriteItem = (itemId: string) => {
    if (!itemId) return;
    if (typeof logicApi.toggleMainMenuFavoriteId === 'function') {
      favoriteIds = saveFavoriteIds(logicApi.toggleMainMenuFavoriteId(favoriteIds, itemId));
    } else {
      const exists = favoriteIds.includes(itemId);
      const next = exists ? favoriteIds.filter((id) => id !== itemId) : favoriteIds.concat([itemId]);
      favoriteIds = saveFavoriteIds(next);
    }
    renderFavoritesGrid();
  };

  modalEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') return;
    if (isLongPressSuppressingClick(target)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    const pinBtn = target.closest('.mm-fav-pin-btn[data-fav-pin]') as HTMLButtonElement | null;
    if (pinBtn && !pinBtn.disabled) {
      e.preventDefault();
      e.stopPropagation();
      toggleFavoriteItem(pinBtn.getAttribute('data-fav-pin') || '');
      return;
    }

    const proxyLabel = target.closest('[data-mm-proxy-click]');
    if (proxyLabel) {
      e.preventDefault();
      const targetId = proxyLabel.getAttribute('data-mm-proxy-click') || '';
      const realBtn = targetId ? (document.getElementById(targetId) as HTMLButtonElement | null) : null;
      if (realBtn && !realBtn.disabled) realBtn.click();
      return;
    }

    const favExec = target.closest('[data-fav-exec-target]');
    if (favExec) {
      e.preventDefault();
      const targetId = favExec.getAttribute('data-fav-exec-target') || '';
      const realBtn = targetId ? (document.getElementById(targetId) as HTMLButtonElement | null) : null;
      if (realBtn && !realBtn.disabled) realBtn.click();
      return;
    }

    const accToggle = target.closest('[data-mm-acc-toggle]');
    if (accToggle) {
      e.preventDefault();
      const pid = accToggle.getAttribute('data-mm-acc-toggle') || '';
      if (!pid) return;
      if (openPanelIds.includes(pid)) {
        openPanelIds = openPanelIds.filter((id) => id !== pid);
      } else {
        openPanelIds = openPanelIds.concat([pid]);
      }
      applyOpenPanelsToDOM();
    }
  });

  document.getElementById('btn-main-menu-toggle-all')?.addEventListener('click', () => {
    if (typeof logicApi.computeNextMainMenuAccordionsOnToggleAll === 'function') {
      openPanelIds = logicApi.computeNextMainMenuAccordionsOnToggleAll(openPanelIds);
    } else {
      const allOpen = ALL_PANEL_IDS.every((id) => openPanelIds.includes(id));
      openPanelIds = allOpen ? [] : ALL_PANEL_IDS.slice();
    }
    applyOpenPanelsToDOM();
  });

  document.getElementById('btn-mm-reset-favorites')?.addEventListener('click', () => {
    favoriteIds = saveFavoriteIds(DEFAULT_FAVS.slice());
    if (!openPanelIds.includes('favorites')) {
      openPanelIds = ['favorites'].concat(openPanelIds);
      applyOpenPanelsToDOM();
    }
    renderFavoritesGrid();
    showToast('Commandes favorites par défaut rétablies dans Accès rapide.', 'success');
  });

  if (win) {
    win.__refreshMainMenuFavoritesUI = () => {
      favoriteIds = loadFavoriteIds();
      renderFavoritesGrid();
    };

    win.__prepareMainMenuOnOpen = () => {
      favoriteIds = loadFavoriteIds();
      openPanelIds = Array.isArray(logicApi.DEFAULT_MAIN_MENU_OPEN_ACCORDIONS)
        ? logicApi.DEFAULT_MAIN_MENU_OPEN_ACCORDIONS.slice()
        : ['favorites'];
      applyOpenPanelsToDOM();
      renderFavoritesGrid();
      const bodyEl = document.getElementById('main-menu-modal-body');
      if (bodyEl) bodyEl.scrollTop = 0;
    };
  }

  applyOpenPanelsToDOM();
  renderFavoritesGrid();
}

/* Agrandissement maximal des icônes dans tous les boutons (statiques et dynamiques) sans modifier les dimensions externes */
const BTN_LEADING_ICON_RE =
  /^(\s*)((?:[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{2600}-\u{27BF}✓✔✕✖✗✘＋－↺↻◀▶▲▼▾▴•]\uFE0F?(?:\u200D[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]\uFE0F?)*)+)(\s+)/u;
const BTN_TRAILING_ICON_RE = /(\s+)(▶|◀|↗|↘|▾|▴)(\s*)$/u;
const BTN_ALNUM_RE = /[A-Za-zÀ-ÖØ-öø-ÿ0-9]/;

export function enhanceSingleButtonIconDOM(btn: Element | null | undefined): void {
  if (typeof document === 'undefined' || !(btn instanceof Element)) return;
  if (btn.closest('#print-mount, #print-preview-content')) return;
  if (btn.id === 'btn-day-prev' || btn.id === 'btn-day-next') return;

  if (btn.classList.contains('btn-edit-element')) {
    if ((btn.textContent || '').includes('Règle')) {
      btn.setAttribute('data-has-label', '1');
    } else {
      btn.removeAttribute('data-has-label');
    }
  }

  if (
    btn.closest('header.app-header') ||
    btn.classList.contains('modal-close-btn') ||
    btn.classList.contains('popover-close-btn') ||
    btn.classList.contains('media-thumb-delete') ||
    btn.classList.contains('media-viewer-nav-btn') ||
    btn.classList.contains('btn-frame-height-step') ||
    btn.classList.contains('btn-frame-height-lvl') ||
    btn.classList.contains('btn-font-size-lvl') ||
    btn.classList.contains('btn-subelement-collapse') ||
    btn.classList.contains('parent-tree-toggle') ||
    btn.classList.contains('mm-fav-pin-btn') ||
    btn.classList.contains('mm-acc-trigger') ||
    btn.classList.contains('mm-acc-toolbar-btn') ||
    btn.classList.contains('btn-ref-palette-toggle') ||
    btn.classList.contains('ref-color-swatch-btn') ||
    btn.classList.contains('btn-actor-quick-edit') ||
    btn.classList.contains('btn-actor-quick-create') ||
    btn.classList.contains('btn-move-menu-fav') ||
    btn.classList.contains('btn-search-fast-reset') ||
    btn.classList.contains('btn-sys-font-search-reset')
  ) {
    return;
  }

  const rawText = (btn.textContent || '').trim();
  if (btn.querySelector('svg[data-clay-icon]')) {
    if (!BTN_ALNUM_RE.test(rawText)) {
      btn.setAttribute('data-btn-icon-only', '1');
      if (!btn.classList.contains('btn-edit-element')) {
        btn.removeAttribute('data-has-label');
      }
    } else {
      btn.removeAttribute('data-btn-icon-only');
    }
    return;
  }
  if (!rawText) return;

  if (!BTN_ALNUM_RE.test(rawText) && !btn.querySelector('svg, img')) {
    btn.setAttribute('data-btn-icon-only', '1');
    return;
  }
  btn.removeAttribute('data-btn-icon-only');

  if (btn.querySelector('[data-btn-icon-wrap="1"], .zoom-icon-verbose')) return;

  const firstNode = btn.firstChild;
  if (firstNode && firstNode.nodeType === Node.TEXT_NODE && firstNode.nodeValue) {
    const m = firstNode.nodeValue.match(BTN_LEADING_ICON_RE);
    if (m) {
      const leadWs = m[1] || '';
      const iconGlyph = m[2] || '';
      const rest = firstNode.nodeValue.slice(m[0].length);
      const sepWs = m[3] || ' ';
      const span = document.createElement('span');
      span.className = 'btn-inline-icon-max';
      span.setAttribute('data-btn-icon-wrap', '1');
      span.setAttribute('aria-hidden', 'true');
      span.textContent = iconGlyph;
      firstNode.nodeValue = sepWs + rest;
      btn.insertBefore(span, firstNode);
      if (leadWs) {
        btn.insertBefore(document.createTextNode(leadWs), span);
      }
    }
  }

  const lastNode = btn.lastChild;
  if (lastNode && lastNode.nodeType === Node.TEXT_NODE && lastNode.nodeValue) {
    const tm = lastNode.nodeValue.match(BTN_TRAILING_ICON_RE);
    if (tm) {
      const prefix = lastNode.nodeValue.slice(0, lastNode.nodeValue.length - tm[0].length);
      const sepWs = tm[1] || ' ';
      const trailGlyph = tm[2] || '';
      const trailWs = tm[3] || '';
      lastNode.nodeValue = prefix + sepWs;
      const span = document.createElement('span');
      span.className = 'btn-inline-icon-max';
      span.setAttribute('data-btn-icon-wrap', '1');
      span.setAttribute('aria-hidden', 'true');
      span.textContent = trailGlyph;
      btn.appendChild(span);
      if (trailWs) {
        btn.appendChild(document.createTextNode(trailWs));
      }
    }
  }
}

export function maximizeButtonIconsInDOM(root: ParentNode = document): void {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  if (root instanceof Element && root.matches('button, .btn')) {
    enhanceSingleButtonIconDOM(root);
  }
  root.querySelectorAll('button, .btn').forEach(enhanceSingleButtonIconDOM);
}

export function setupButtonIconsMaximizer(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const win = window as any;
  if (win.__buttonIconsMaximizerBound) return;
  win.__buttonIconsMaximizerBound = true;
  maximizeButtonIconsInDOM(document);
  if (typeof MutationObserver !== 'undefined' && document.body) {
    let rafPending = false;
    const mo = new MutationObserver(() => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        maximizeButtonIconsInDOM(document.body);
      });
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }
}

/* Aucun effet de zoom tactile ni de transformation d'échelle sur les boutons (v1.7.1.7) */
export function setupButtonTouchZoomEffect(): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.is-btn-touch-zoom').forEach((el) => el.classList.remove('is-btn-touch-zoom'));
}

/* Modale unifiée Filtres & Recherche (Regex exclusive, Périodes/Acteurs & Multicritères) */
export function updateFilterLiveSummaryUI(): void {
  if (typeof document === 'undefined') return;
  const summary = document.getElementById('search-results-summary');
  if (!summary) return;

  const elements = getFilteredElements();
  const leafCount = isTextSearchQueryActive()
    ? AppState.searchDirectMatchRealIds.size +
      Array.from(AppState.searchDirectMatchKeys).filter((k) => k.startsWith('occ:')).length
    : filterActiveLeafElementsLocal(elements, AppState.elements).length;
  summary.textContent = `${leafCount} élément(s) trouvé(s)`;
}

if (typeof window !== 'undefined') {
  (window as any).openElementDirect = function (id: number) {
    closeModal('modal-filter');
    openElementModal(id);
  };
}

export function openFilterModal(): void {
  if (typeof document === 'undefined') return;
  refreshDynamicRefControls();
  const sel = document.getElementById('modal-filter-select') as HTMLSelectElement | null;
  if (sel) sel.value = AppState.currentFilter || 'toutes';

  const pSel = document.getElementById('modal-filter-personne') as HTMLSelectElement | null;
  if (pSel) {
    pSel.innerHTML =
      '<option value="">Tous les acteurs (aucun filtre acteur)</option>' +
      AppState.personnes
        .map(
          (p) =>
            `<option value="${p.id_personne}" ${AppState.filterPersonId === p.id_personne ? 'selected' : ''}>${escapeHtml(formatPersonName(p.id_personne))}</option>`
        )
        .join('');
  }

  const regexInput = document.getElementById('regex-pattern-input') as HTMLInputElement | null;
  const currentRaw =
    AppState.searchRawInput ||
    (AppState.regexFilter instanceof RegExp ? AppState.regexFilter.source : AppState.searchActiveQuery || '');
  if (regexInput) regexInput.value = currentRaw;

  syncSearchControlsUI();
  refreshMultiCriteriaFilterUI();
  updateFilterModalCounts();
  renderRegexPreview(currentRaw);
  updateFilterLiveSummaryUI();
  openModal('modal-filter');
  setTimeout(() => document.getElementById('regex-pattern-input')?.focus(), 40);
}

export function renderRegexPreview(pattern = ''): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const status = document.getElementById('regex-match-status');
  const preview = document.getElementById('regex-results-preview');
  if (!status || !preview) return;

  const trimmed = String(pattern || '').trim();
  if (!trimmed) {
    status.textContent = AppState.searchIsRegexMode
      ? 'Mode Regex actif : saisissez un motif puis validez avec Entrée, le bouton Rechercher ou en quittant le champ.'
      : 'Opérateurs ET, OU, NON, guillemets "…" et parenthèses (…) actifs par défaut (ou basculez en mode .* Regex)';
    preview.innerHTML = '';
    return;
  }

  const now = new Date();
  const previewVirtuals = AppState.hideRecurrences
    ? []
    : generateVirtualRecurrences(
        AppState.elements,
        new Date(now.getFullYear(), now.getMonth(), 1),
        getRecurrenceHorizonEndDateLocal(now)
      );
  const candidatePool = [...AppState.elements, ...previewVirtuals];

  let matches: AgendaElement[] = [];
  if (AppState.searchIsRegexMode) {
    if (AppState.searchRegexError) {
      status.innerHTML = `<span class="regex-syntax-pending-hint" style="color: var(--color-text-muted);">Corrigez le motif ci-dessus puis validez avec Entrée ou « Rechercher » (ou cliquez sur × pour réinitialiser).</span>`;
      preview.innerHTML = '';
      return;
    }
    if (!(AppState.regexFilter instanceof RegExp) || AppState.searchActiveQuery !== trimmed) {
      status.innerHTML = `<span class="regex-syntax-pending-hint" style="color: var(--color-text-muted);">Motif Regex en attente de validation (appuyez sur Entrée ou cliquez sur « Rechercher »).</span>`;
      preview.innerHTML = '';
      return;
    }
    const validateFn = win?.AgendaLogic?.validateRegexFilterPattern || validateRegexFilterPattern;
    const check = validateFn(trimmed);
    if (!check.isValid || !check.regex) {
      status.innerHTML = `<span class="regex-syntax-pending-hint" style="color: var(--color-danger, #dc2626);">${escapeHtml(check.errorMessage)}</span>`;
      preview.innerHTML = '';
      return;
    }
    const reg = check.regex;
    matches = candidatePool.filter(
      (t) =>
        reg.test(t.titre_element || '') ||
        reg.test(t.desc || '') ||
        reg.test(t.notes || '') ||
        reg.test(buildElementSearchCorpus(t))
    );
  } else {
    const parsed = parseBooleanSearchQuery(trimmed);
    if (!parsed.isActive || !parsed.ast) {
      status.textContent = parsed.syntaxWarning || 'Aucun terme de recherche actif.';
      preview.innerHTML = '';
      return;
    }
    const ast = parsed.ast;
    matches = candidatePool.filter((t) => evaluateBooleanSearchAst(ast, buildElementSearchCorpus(t)));
  }

  const isolated = expandIsolatedSearchBranchElements(matches, AppState.elements, AppState.refTables, {
    includeTrashed: isTrashFilterActiveLocal(),
  });
  status.innerHTML = `<span style="color: #15803d;">Recherche active : ${matches.length} correspondance(s) directe(s) (${isolated.elements.length} nœud(s) dans l'arborescence isolée)</span>`;
  preview.innerHTML = matches
    .slice(0, 10)
    .map((t) => {
      const targetRealId = t.isVirtualRecurrence
        ? Math.trunc(Number(t.parent_element_id)) || 0
        : Math.trunc(Number(t.id_element)) || 0;
      const dispTitle = getFormattedElementTitleLocal(t, AppState.elements) || t.titre_element;
      return `
        <div style="font-size: 11px; padding: 4px; border-bottom: 1px solid var(--color-border); display: flex; justify-content: space-between; align-items: center; gap: 6px;">
          <span><strong>${t.isVirtualRecurrence ? `Occ. (${escapeHtml(formatDateFR(t.date_prevue))})` : `#${t.id_element}`}</strong> ${escapeHtml(dispTitle)}</span>
          <button type="button" class="btn btn-secondary btn-sm" data-regex-open-id="${targetRealId}">Ouvrir</button>
        </div>
      `;
    })
    .join('');
  preview.querySelectorAll<HTMLButtonElement>('[data-regex-open-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-regex-open-id'));
      if (Number.isFinite(id) && id > 0) {
        closeModal('modal-filter');
        openElementModal(id);
      }
    });
  });
}

export function bindMainMenuSearchFilterAndPrintEvents(): void {
  if (typeof document === 'undefined' || mainMenuSearchFilterAndPrintBound) return;
  mainMenuSearchFilterAndPrintBound = true;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  // Bouton Menu en fin de ligne
  const btnMainMenu = document.getElementById('btn-main-menu');
  if (btnMainMenu) {
    btnMainMenu.addEventListener('click', () => {
      win?.PWAManager?.syncPwaInstallUi?.();
      openModal('modal-main-menu');
    });
  }

  // Actions de la modale Popup Menu Principal (#modal-main-menu)
  document.getElementById('menu-btn-new-element')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openElementModal(null);
  });
  document.getElementById('menu-btn-custom-sort')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openCustomSortModal();
  });
  document.getElementById('menu-btn-filter')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openFilterModal();
  });
  document.getElementById('menu-btn-dnd-nesting')?.addEventListener('click', () => {
    toggleDndNestingModeUI();
  });
  document.getElementById('menu-btn-print')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    printCurrentView();
  });
  document.getElementById('menu-btn-export-pdf')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openPrintPreviewWithHtml(
      generatePrintDocumentHtml(),
      "🖨️ Document d'impression / Export PDF",
      buildCurrentViewPdfSpec(),
      { skipNativePrint: true }
    );
    void exportCurrentPrintPreviewToPdf();
  });
  document.getElementById('menu-btn-bulk-print')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    const now = new Date();
    const startIso = formatDateISO(new Date(now.getFullYear(), now.getMonth(), 1));
    const endIso = formatDateISO(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    const startEl = document.getElementById('bulk-print-start-date') as HTMLInputElement | null;
    const endEl = document.getElementById('bulk-print-end-date') as HTMLInputElement | null;
    if (startEl) startEl.value = startIso;
    if (endEl) endEl.value = endIso;
    const updateCount = () => {
      const sVal = startEl?.value || '';
      const eVal = endEl?.value || '';
      const countEl = document.getElementById('bulk-print-match-count');
      if (!countEl) return;
      if (!sVal || !eVal || sVal > eVal) {
        countEl.textContent = 'Sélectionnez un intervalle valide (début ≤ fin).';
        return;
      }
      const cnt = filterElementsByDateRange(AppState.elements, sVal, eVal).length;
      countEl.textContent = `${cnt} élément(s) trouvé(s) sur cette période (+ paramètres & ${AppState.personnes.length} personne(s)).`;
    };
    updateCount();
    openModal('modal-bulk-print');
  });
  document.getElementById('menu-btn-export-xlsx')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openExcelImportModal('export');
  });
  document.getElementById('menu-btn-import-xlsx')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openExcelImportModal('import');
  });
  document.getElementById('menu-btn-export-gsheet')?.addEventListener('click', (ev) => {
    if ((ev.currentTarget as HTMLButtonElement | null)?.disabled) return;
    closeModal('modal-main-menu');
    openGoogleSheetsModal('export');
  });
  document.getElementById('menu-btn-import-gsheet')?.addEventListener('click', (ev) => {
    if ((ev.currentTarget as HTMLButtonElement | null)?.disabled) return;
    closeModal('modal-main-menu');
    openGoogleSheetsModal('import');
  });
  document.getElementById('menu-btn-agendas')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openAgendasModal();
  });
  document.getElementById('menu-btn-export-zip')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openExportZipModal();
  });
  document.getElementById('menu-btn-import-zip')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openImportZipModal();
  });
  document.getElementById('menu-btn-export-global-zip')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    void openBatchExportZipModal();
  });
  document.getElementById('menu-btn-import-global-zip')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    triggerBatchImportZipPicker();
  });
  document.getElementById('menu-btn-local-sync')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openLocalSyncModal();
  });
  document.getElementById('menu-btn-cloud-sync')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openStorageSecurityModal();
  });
  document.getElementById('menu-btn-themes')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    const activeTheme = normalizeAppThemeLocal(AppState.parametres?.theme);
    document.querySelectorAll<HTMLElement>('.theme-card-option').forEach((card) => {
      card.classList.toggle('is-selected', card.dataset.themeName === activeTheme);
    });
    openModal('modal-theme');
  });
  document.getElementById('menu-btn-annuaire')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    renderPersonnesTable();
    openModal('modal-personnes');
  });
  document.getElementById('menu-btn-parametres')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openParametresModal();
  });
  document.getElementById('menu-btn-check-revision')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    if (win?.AppRevisionMonitor) {
      void win.AppActivityTracker?.trackPromise(
        'connect',
        'Vérification de la révision…',
        () => win.AppRevisionMonitor.checkServerNow({ manual: true })
      );
    }
  });
  document.getElementById('menu-btn-purge-trash')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    handlePurgeTrash();
  });
  document.getElementById('btn-mm-reset-elements-order')?.addEventListener('click', () => {
    getUiCoreCallbacks().confirmAndResetElementsManualOrder?.();
  });

  // Boutons fonctions futures du menu (verrouillés en cours de validation)
  document.querySelectorAll<HTMLButtonElement>('[data-future-feature]').forEach((btn) => {
    btn.disabled = true;
    btn.setAttribute('aria-disabled', 'true');
    btn.classList.add('is-untested-option-locked');
    btn.addEventListener('click', (ev) => {
      if ((ev.currentTarget as HTMLButtonElement | null)?.disabled) return;
      const feat = btn.dataset.futureFeature || '';
      const labels: Record<string, string> = {
        future_stats: 'Statistiques & Vélocité Chart.js : Bientôt disponible / En cours de validation.',
        future_profils:
          'Gestion Multi-Utilisateurs & Profils : Bientôt disponible / En cours de validation.',
        future_chrono:
          'Chronomètre & Timer Pomodoro 25min : Bientôt disponible / En cours de validation.',
        future_wbs:
          `Arborescence WBS multi-niveaux active en v${APP_VERSION} (bouton ➕ sur chaque ligne ou champ « Élément parent »).`,
        future_lock:
          'Verrouillage collaboratif multi-accès : Bientôt disponible / En cours de validation.',
      };
      showToast(labels[feat] || 'Bientôt disponible / En cours de validation.', 'info');
    });
  });

  // Boutons Imprimer sur toutes les vues
  document.querySelectorAll('.btn-print-view').forEach((btn) => {
    btn.addEventListener('click', printCurrentView);
  });

  // Actions dans la modale d'impression
  document.getElementById('btn-print-native')?.addEventListener('click', () => {
    try {
      window.print();
    } catch {
      showToast(
        'L\'impression directe a été bloquée par le navigateur. Utilisez "Ouvrir dans un nouvel onglet".',
        'error'
      );
    }
  });

  document.getElementById('btn-print-download-pdf')?.addEventListener('click', () => {
    void exportCurrentPrintPreviewToPdf();
  });

  document.getElementById('btn-print-new-tab')?.addEventListener('click', openPrintPreviewInNewTab);
  document
    .getElementById('btn-print-download-html')
    ?.addEventListener('click', downloadPrintPreviewHtml);

  // Impression unitaire depuis les 3 formulaires d'édition & impression groupée par période
  document.getElementById('btn-print-element-fiche')?.addEventListener('click', () => {
    const idVal = Number(
      (document.getElementById('element-form-id') as HTMLInputElement | null)?.value
    );
    if (!idVal) return;
    const stored: Partial<AgendaElement> =
      AppState.elements.find((t) => t.id_element === idVal) || { id_element: idVal };
    const prioVal =
      (document.getElementById('element-form-priorite') as HTMLSelectElement | null)?.value ||
      stored.prioriteId ||
      stored.priorite;
    const statVal =
      (document.getElementById('element-form-statut') as HTMLSelectElement | null)?.value ||
      stored.statutId ||
      stored.statut;
    const prioItem = findRefItem('priorites', prioVal);
    const statItem = findRefItem('statuts', statVal);
    const selectedPrintCatIds = getSelectedElementFormCategoryIds()
      .map((cid) => findRefItem('categories', cid)?.id)
      .filter((x): x is string => Boolean(x));
    const rawParentVal =
      (document.getElementById('element-form-parent') as HTMLInputElement | null)?.value || '';
    const currentElementMedias = getElementFormMedias();
    const fallbackPhotoVal =
      (document.getElementById('element-form-photo') as HTMLInputElement | null)?.value?.trim() || '';
    const parseOptionalActorSelect = (id: string, fallback: number | null | undefined): number | null => {
      const sel = document.getElementById(id) as HTMLSelectElement | null;
      if (!sel) return fallback && fallback > 0 ? fallback : null;
      const n = Number(sel.value);
      return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
    };
    const respNum = Number(
      (document.getElementById('element-form-responsable') as HTMLSelectElement | null)?.value
    );

    const recBuilder = getRecurrenceBuilder('element-recurrence-builder');
    const recPatch = recBuilder
      ? buildElementRecurrencePatchFromDraft(recBuilder.getState(), AppState.refTables) || {}
      : {};

    const elementSnapshot = {
      ...stored,
      id_element: idVal,
      date_prevue:
        (document.getElementById('element-form-date') as HTMLInputElement | null)?.value ||
        stored.date_prevue ||
        getTodayISO(),
      priorite: prioItem?.nom || stored.priorite || 'Normale',
      prioriteId: prioItem?.id || stored.prioriteId || 'prio_normale',
      titre_element:
        (
          document.getElementById('element-form-titre') as
            | HTMLInputElement
            | HTMLTextAreaElement
            | null
        )?.value?.trim() ||
        stored.titre_element ||
        '',
      medias: [...currentElementMedias],
      photo: getPrimaryPhotoFromMediasLocal(currentElementMedias, fallbackPhotoVal),
      ...recPatch,
      statut: statItem?.nom || stored.statut || 'Active',
      statutId: statItem?.id || stored.statutId || 'stat_active',
      categoryIds: selectedPrintCatIds,
      categorieId: selectedPrintCatIds[0] || null,
      parentId: rawParentVal ? Number(rawParentVal) : null,
      desc:
        (document.getElementById('element-form-desc') as HTMLTextAreaElement | null)?.value?.trim() ||
        '',
      notes:
        (document.getElementById('element-form-notes') as HTMLTextAreaElement | null)?.value?.trim() ||
        '',
      id_responsable:
        (Number.isFinite(respNum) && respNum > 0 ? Math.trunc(respNum) : 0) ||
        stored.id_responsable ||
        AppState.personnes[0]?.id_personne ||
        1,
      id_demandeur: parseOptionalActorSelect('element-form-demandeur', stored.id_demandeur),
      id_executant: parseOptionalActorSelect('element-form-executant', stored.id_executant),
      id_fournisseur: parseOptionalActorSelect('element-form-fournisseur', stored.id_fournisseur),
      id_sous_traitant: parseOptionalActorSelect('element-form-sous-traitant', stored.id_sous_traitant),
      duree_prevue:
        Number(
          (document.getElementById('element-form-duree-prevue') as HTMLInputElement | null)?.value
        ) || 0,
      duree_reelle:
        Number(
          (document.getElementById('element-form-duree-reelle') as HTMLInputElement | null)?.value
        ) || 0,
    } as AgendaElement;

    openPrintPreviewWithHtml(
      generateElementFichePrintHtml(elementSnapshot),
      `🖨️ Fiche Élément #${idVal}`,
      buildElementFichePdfSpec(elementSnapshot)
    );
  });

  document.getElementById('btn-print-personne-fiche')?.addEventListener('click', () => {
    const pid = Number(
      (document.getElementById('personne-form-id') as HTMLInputElement | null)?.value
    );
    if (!pid) return;
    const currentPersonMedias = getPersonFormMedias();
    const roleVal =
      (document.getElementById('personne-form-role') as HTMLSelectElement | null)?.value ||
      'Responsable';
    const existingPerson = AppState.personnes.find((p) => p.id_personne === pid);
    const personSnapshot: Personne = {
      id_personne: pid,
      prenom:
        (document.getElementById('personne-form-prenom') as HTMLInputElement | null)?.value?.trim() ||
        '',
      nom:
        (document.getElementById('personne-form-nom') as HTMLInputElement | null)?.value?.trim() ||
        '',
      entreprise:
        (
          document.getElementById('personne-form-entreprise') as HTMLInputElement | null
        )?.value?.trim() || '',
      type_acteur: existingPerson?.type_acteur === 1 ? 1 : 2,
      role: roleVal,
      medias: [...currentPersonMedias],
      photo: getPrimaryPhotoFromMediasLocal(
        currentPersonMedias,
        (document.getElementById('personne-form-photo') as HTMLInputElement | null)?.value || ''
      ),
    };
    openPrintPreviewWithHtml(
      generatePersonFichePrintHtml(personSnapshot),
      `🖨️ Fiche Acteur #${pid}`,
      buildPersonFichePdfSpec(personSnapshot)
    );
  });

  document.getElementById('btn-print-parametres-fiche')?.addEventListener('click', () => {
    const cb = getUiCoreCallbacks();
    const paramsSnapshot: Parametres = cb.getParametresModalDraftSnapshot
      ? cb.getParametresModalDraftSnapshot()
      : { ...AppState.parametres };
    openPrintPreviewWithHtml(
      generateParametresFichePrintHtml(paramsSnapshot),
      '🖨️ Fiche Paramètres',
      buildParametresFichePdfSpec(paramsSnapshot)
    );
  });

  const refreshBulkPrintCounter = () => {
    const sVal =
      (document.getElementById('bulk-print-start-date') as HTMLInputElement | null)?.value || '';
    const eVal =
      (document.getElementById('bulk-print-end-date') as HTMLInputElement | null)?.value || '';
    const countEl = document.getElementById('bulk-print-match-count');
    if (!countEl) return;
    if (!sVal || !eVal || sVal > eVal) {
      countEl.textContent = 'Sélectionnez un intervalle valide (début ≤ fin).';
      return;
    }
    const cnt = filterElementsByDateRange(AppState.elements, sVal, eVal).length;
    countEl.textContent = `${cnt} élément(s) trouvé(s) sur cette période (+ paramètres & ${AppState.personnes.length} personne(s)).`;
  };
  document
    .getElementById('bulk-print-start-date')
    ?.addEventListener('input', refreshBulkPrintCounter);
  document
    .getElementById('bulk-print-end-date')
    ?.addEventListener('input', refreshBulkPrintCounter);

  document.getElementById('form-bulk-print')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const startDate =
      (document.getElementById('bulk-print-start-date') as HTMLInputElement | null)?.value || '';
    const endDate =
      (document.getElementById('bulk-print-end-date') as HTMLInputElement | null)?.value || '';
    if (!startDate || !endDate || startDate > endDate) {
      showToast('Veuillez saisir une période valide (date de début ≤ date de fin).', 'warning');
      return;
    }
    closeModal('modal-bulk-print');
    openPrintPreviewWithHtml(
      generateBulkPrintDocumentHtml(startDate, endDate),
      `🖨️ Impression groupée (${formatDateFR(startDate)} → ${formatDateFR(endDate)})`,
      buildBulkPrintPdfSpec(startDate, endDate)
    );
  });

  const handleDownloadUserManualPdfClick = (e?: Event) => {
    if (e) e.preventDefault();
    if (!win?.UserManualPdf || typeof win.UserManualPdf.downloadUserManualPdf !== 'function') {
      showToast("Erreur génération PDF : le module du mode d'emploi est indisponible.", 'danger');
      return;
    }
    try {
      win.AppActivityTracker?.pulseOperation('write', "Génération du mode d'emploi PDF…");
      const res = win.UserManualPdf.downloadUserManualPdf();
      showToast(
        `Mode d'emploi PDF téléchargé (${res.filename} — ${res.pageCount} pages) !`,
        'success'
      );
    } catch (err: any) {
      showToast(
        "Erreur génération du mode d'emploi PDF : " + (err?.message || String(err)),
        'danger'
      );
    }
  };

  document
    .getElementById('menu-doc-mode')
    ?.addEventListener('click', handleDownloadUserManualPdfClick);

  // Thèmes d'affichage (Sombre par défaut, Clair & Léger)
  const THEME_LABELS: Record<string, string> = {
    sombre: 'Sombre (Par défaut)',
    clair: 'Clair',
    leger: 'Léger',
  };
  document.querySelectorAll<HTMLElement>('.theme-card-option').forEach((card) => {
    const activateThemeCard = () => {
      const theme = normalizeAppThemeLocal(card.dataset.themeName);
      applyTheme(theme);
      const label = THEME_LABELS[theme] || theme;
      showToast(`Thème "${label}" appliqué !`, 'info');
    };
    card.addEventListener('click', activateThemeCard);
    card.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        activateThemeCard();
      }
    });
  });

  // Recherche Regex exclusive & Filtres dans la modale unifiée (#modal-filter)
  const filterSelectEl = document.getElementById('modal-filter-select') as HTMLSelectElement | null;
  filterSelectEl?.addEventListener('change', () => {
    AppState.currentFilter = filterSelectEl.value || 'toutes';
    refreshMultiCriteriaFilterUI();
    updateFilterModalCounts();
    updateFilterLiveSummaryUI();
    renderActiveView();
  });

  const filterPersonEl = document.getElementById(
    'modal-filter-personne'
  ) as HTMLSelectElement | null;
  filterPersonEl?.addEventListener('change', () => {
    const pid = filterPersonEl.value || '';
    AppState.filterPersonId = pid ? Number(pid) : null;
    refreshMultiCriteriaFilterUI();
    updateFilterModalCounts();
    updateFilterLiveSummaryUI();
    renderActiveView();
  });

  const regexInput = document.getElementById('regex-pattern-input') as HTMLInputElement | null;
  const modalResetBtn = document.getElementById('btn-modal-search-reset') as HTMLButtonElement | null;
  const modalRegexBtn = document.getElementById('btn-modal-search-regex-mode') as HTMLButtonElement | null;
  const modalSubmitBtn = document.getElementById('btn-modal-search-submit') as HTMLButtonElement | null;
  const clearRegexBtn = document.getElementById('btn-clear-regex') as HTMLButtonElement | null;

  if (regexInput) {
    regexInput.addEventListener('input', (e) => {
      const val = (e.target as HTMLInputElement).value;
      handleSearchFieldTyping(val);
      renderRegexPreview(val);
      updateFilterLiveSummaryUI();
    });

    regexInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commitSearchSubmission(regexInput.value);
        renderRegexPreview(regexInput.value);
        updateFilterLiveSummaryUI();
      } else if (ev.key === 'Escape' && (regexInput.value || isTextSearchQueryActive() || AppState.searchRegexError)) {
        ev.preventDefault();
        ev.stopPropagation();
        resetActiveSearchAndRestoreTree();
        renderRegexPreview('');
        updateFilterLiveSummaryUI();
      }
    });

    regexInput.addEventListener('blur', (ev) => {
      if (!AppState.searchIsRegexMode) return;
      if (shouldSkipDeferredRegexBlur(ev)) return;
      commitSearchSubmission(regexInput.value);
      renderRegexPreview(regexInput.value);
      updateFilterLiveSummaryUI();
    });
  }

  const guardModalBtn = (ev: Event) => {
    markSuppressNextSearchBlurValidation();
    ev.preventDefault();
  };

  const executeFastModalSearchReset = () => {
    resetActiveSearchAndRestoreTree();
    renderRegexPreview('');
    refreshMultiCriteriaFilterUI();
    updateFilterModalCounts();
    updateFilterLiveSummaryUI();
  };

  modalResetBtn?.addEventListener('mousedown', guardModalBtn);
  modalResetBtn?.addEventListener('pointerdown', () => markSuppressNextSearchBlurValidation());
  modalResetBtn?.addEventListener('click', (ev) => {
    ev.preventDefault();
    executeFastModalSearchReset();
    regexInput?.focus();
  });

  clearRegexBtn?.addEventListener('mousedown', guardModalBtn);
  clearRegexBtn?.addEventListener('pointerdown', () => markSuppressNextSearchBlurValidation());
  clearRegexBtn?.addEventListener('click', () => {
    executeFastModalSearchReset();
  });

  modalRegexBtn?.addEventListener('mousedown', guardModalBtn);
  modalRegexBtn?.addEventListener('click', (ev) => {
    ev.preventDefault();
    if (regexInput) {
      AppState.searchRawInput = regexInput.value;
    }
    setSearchRegexMode(!AppState.searchIsRegexMode);
    renderRegexPreview(AppState.searchRawInput);
    updateFilterLiveSummaryUI();
  });

  modalSubmitBtn?.addEventListener('mousedown', guardModalBtn);
  modalSubmitBtn?.addEventListener('click', (ev) => {
    ev.preventDefault();
    commitSearchSubmission(regexInput ? regexInput.value : AppState.searchRawInput);
    renderRegexPreview(AppState.searchRawInput);
    updateFilterLiveSummaryUI();
  });

  document.getElementById('btn-reset-filters-top')?.addEventListener('mousedown', () => markSuppressNextSearchBlurValidation());
  document.getElementById('btn-reset-filters-top')?.addEventListener('click', () => {
    resetAllFiltersAndSearchesUI({ closeModals: false });
  });
  document.getElementById('btn-reset-filters')?.addEventListener('mousedown', () => markSuppressNextSearchBlurValidation());
  document.getElementById('btn-reset-filters')?.addEventListener('click', () => {
    resetAllFiltersAndSearchesUI({ closeModals: true });
  });
  document.getElementById('btn-apply-filters')?.addEventListener('mousedown', () => markSuppressNextSearchBlurValidation());
  document.getElementById('btn-apply-filters')?.addEventListener('click', () => {
    const rawVal = regexInput?.value ?? AppState.searchRawInput ?? '';
    const checkCommit = commitSearchSubmission(rawVal);
    if (!checkCommit.isValid) {
      renderRegexPreview(rawVal);
      return;
    }
    AppState.currentFilter =
      (document.getElementById('modal-filter-select') as HTMLSelectElement | null)?.value ||
      'toutes';
    const pid =
      (document.getElementById('modal-filter-personne') as HTMLSelectElement | null)?.value || '';
    AppState.filterPersonId = pid ? Number(pid) : null;
    refreshMultiCriteriaFilterUI();
    closeModal('modal-filter');
    renderActiveView();
  });

  // Gestionnaire Export / Import ZIP individuel & global (par lot) & Multi-agendas & Dossier local
  document
    .querySelectorAll('input[name="export-zip-format"], input[name="export-zip-destination"]')
    .forEach((el) => {
      el.addEventListener('change', () => syncExportZipModalUI());
    });
  document.querySelectorAll('input[name="batch-zip-export-format"]').forEach((el) => {
    el.addEventListener('change', () => {
      syncBatchZipExportFormatUI();
    });
  });
  document.getElementById('btn-refresh-server-backups')?.addEventListener('click', () => {
    void refreshServerBackupsListUI();
  });
  document
    .getElementById('btn-confirm-export-zip')
    ?.addEventListener('click', () => void executeExportZipFromModal());
  document.getElementById('import-zip-file-input')?.addEventListener('change', (e) => {
    const files = (e.target as HTMLInputElement).files;
    const file = files && files[0];
    if (file) void handleImportZipFileSelected(file);
  });
  document
    .getElementById('btn-confirm-import-zip')
    ?.addEventListener('click', () => void executeConfirmedImportZip());

  // Exportation & Réimportation globales sélectives (.zip par lot)
  document.getElementById('import-global-zip-file-input')?.addEventListener('change', (e) => {
    const files = (e.target as HTMLInputElement).files;
    const file = files && files[0];
    if (file) void handleGlobalZipFileSelected(file);
  });
  document.getElementById('btn-batch-zip-pick-another')?.addEventListener('click', () => {
    triggerBatchImportZipPicker();
  });
  document.getElementById('btn-batch-zip-toggle-all')?.addEventListener('click', () => {
    toggleAllBatchZipSelection();
  });
  document.getElementById('btn-batch-zip-confirm')?.addEventListener('click', () => {
    void handleBatchZipConfirmClick();
  });
  document.getElementById('btn-batch-zip-import-as-copy')?.addEventListener('click', () => {
    void executeBatchImportSelectedAgendas('copy_new_id');
  });
  document.getElementById('btn-batch-zip-overwrite-proceed')?.addEventListener('click', () => {
    void executeBatchImportSelectedAgendas('overwrite');
  });
}

registerUiCoreCallbacks({
  openFilterModal,
  updateFilterLiveSummaryUI,
  renderRegexPreview,
  enhanceSingleButtonIconDOM,
});
