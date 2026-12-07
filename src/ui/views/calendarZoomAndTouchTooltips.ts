/**
 * @file src/ui/views/calendarZoomAndTouchTooltips.ts
 * @description Contrôleurs de zoom interactif des calendriers Mensuel et Hebdomadaire
 * (boutons, molette, Ctrl+molette, pincement tactile à 2 doigts, déplacement pan en mode zoomé,
 * ajustement dynamique de hauteur mensuelle), infobulles flottantes tactiles (#touch-floating-tooltip)
 * et gestion du clavier virtuel mobile via `visualViewport`.
 */

import {
  MIN_CALENDAR_ZOOM,
  MAX_CALENDAR_ZOOM,
  MIN_VIEW_ZOOM_PERCENT,
  MAX_VIEW_ZOOM_PERCENT,
  clampZoomPercent,
  stepGlobalZoomPercent,
  parseDirectZoomPercentInput,
  computeTouchTooltipPosition,
  isValidTwoFingerTapUnlockGesture,
} from '../../logic.ts';
import {
  AppState,
  STORAGE_KEY_GLOBAL_VIEW_ZOOM,
  getUiCoreCallbacks,
  registerUiCoreCallbacks,
  showToast,
} from '../core/appStateStore.ts';

/* ==========================================================================
   FONCTION PURE DE BORNAGE DU FACTEUR DE ZOOM GLOBAL & CALENDRIER (25 % – 400 %)
   ========================================================================== */
export const MIN_MONTHLY_ZOOM = MIN_CALENDAR_ZOOM;
export const MAX_MONTHLY_ZOOM = MAX_CALENDAR_ZOOM;
export const MIN_WEEKLY_ZOOM = MIN_CALENDAR_ZOOM;
export const MAX_WEEKLY_ZOOM = MAX_CALENDAR_ZOOM;

export function clampCalendarZoom(
  zoom: number,
  minZoom = MIN_MONTHLY_ZOOM,
  maxZoom = MAX_MONTHLY_ZOOM
): number {
  const num = Number(zoom);
  if (!Number.isFinite(num) || num <= 0) return minZoom;
  return Math.min(maxZoom, Math.max(minZoom, Math.round(num * 100) / 100));
}

interface ViewZoomBarIds {
  barId: string;
  outId: string;
  indicatorId: string;
  inId: string;
  getZoom: () => number;
}

const VIEW_ZOOM_BAR_CONFIGS: readonly ViewZoomBarIds[] = [
  {
    barId: 'list-zoom-bar',
    outId: 'btn-list-zoom-out',
    indicatorId: 'btn-list-zoom-reset',
    inId: 'btn-list-zoom-in',
    getZoom: () => AppState.viewZoom || 1.0,
  },
  {
    barId: 'daily-zoom-bar',
    outId: 'btn-day-zoom-out',
    indicatorId: 'btn-day-zoom-reset',
    inId: 'btn-day-zoom-in',
    getZoom: () => AppState.viewZoom || 1.0,
  },
  {
    barId: 'weekly-zoom-bar',
    outId: 'btn-week-zoom-out',
    indicatorId: 'btn-week-zoom-reset',
    inId: 'btn-week-zoom-in',
    getZoom: () => AppState.calWeeklyZoom || AppState.viewZoom || 1.0,
  },
  {
    barId: 'monthly-zoom-bar',
    outId: 'btn-zoom-out',
    indicatorId: 'btn-zoom-reset',
    inId: 'btn-zoom-in',
    getZoom: () => AppState.calMonthlyZoom || AppState.viewZoom || 1.0,
  },
  {
    barId: 'annual-zoom-bar',
    outId: 'btn-year-zoom-out',
    indicatorId: 'btn-year-zoom-reset',
    inId: 'btn-year-zoom-in',
    getZoom: () => AppState.viewZoom || 1.0,
  },
];

function syncZoomToolbarButtonsDOM(
  zoom: number,
  outId: string,
  indicatorId: string,
  inId: string
): void {
  if (typeof document === 'undefined') return;
  const pct = clampZoomPercent(Math.round(zoom * 100));
  const indicatorBtn = document.getElementById(indicatorId) as HTMLButtonElement | null;
  const btnOut = document.getElementById(outId) as HTMLButtonElement | null;
  const btnIn = document.getElementById(inId) as HTMLButtonElement | null;

  if (indicatorBtn) {
    indicatorBtn.textContent = `${pct}%`;
    const label = `Niveau de zoom : ${pct} % (cliquer pour saisir une valeur entre 25 % et 400 %)`;
    indicatorBtn.title = label;
    indicatorBtn.setAttribute('aria-label', label);
  }
  const atMin = pct <= MIN_VIEW_ZOOM_PERCENT;
  const atMax = pct >= MAX_VIEW_ZOOM_PERCENT;
  if (btnOut) {
    btnOut.disabled = atMin;
    btnOut.setAttribute('aria-disabled', atMin ? 'true' : 'false');
  }
  if (btnIn) {
    btnIn.disabled = atMax;
    btnIn.setAttribute('aria-disabled', atMax ? 'true' : 'false');
  }
}

export function applyNonCalendarViewsZoomUI(): void {
  if (typeof document === 'undefined') return;
  const zoom = clampCalendarZoom(AppState.viewZoom || 1.0, MIN_CALENDAR_ZOOM, MAX_CALENDAR_ZOOM);
  document.documentElement?.style?.setProperty?.('--app-view-zoom', String(zoom));
  for (const targetId of ['element-list-items', 'cal-daily-container', 'cal-annual-grid']) {
    const el = document.getElementById(targetId);
    if (el) {
      el.style.setProperty('--app-view-zoom', String(zoom));
      el.classList.toggle('is-view-zoomed', Math.abs(zoom - 1.0) > 0.001);
    }
  }
  syncZoomToolbarButtonsDOM(zoom, 'btn-list-zoom-out', 'btn-list-zoom-reset', 'btn-list-zoom-in');
  syncZoomToolbarButtonsDOM(zoom, 'btn-day-zoom-out', 'btn-day-zoom-reset', 'btn-day-zoom-in');
  syncZoomToolbarButtonsDOM(zoom, 'btn-year-zoom-out', 'btn-year-zoom-reset', 'btn-year-zoom-in');
}

export function setGlobalViewZoom(zoom: number): void {
  const next = clampCalendarZoom(zoom, MIN_CALENDAR_ZOOM, MAX_CALENDAR_ZOOM);
  const changed =
    Math.abs((AppState.viewZoom || 1.0) - next) > 0.001 ||
    Math.abs((AppState.calMonthlyZoom || 1.0) - next) > 0.001 ||
    Math.abs((AppState.calWeeklyZoom || 1.0) - next) > 0.001;

  AppState.viewZoom = next;
  AppState.calMonthlyZoom = next;
  AppState.calWeeklyZoom = next;
  if (AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.calendar_month_zoom = next;
    AppState.parametres.calendar_week_zoom = next;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_GLOBAL_VIEW_ZOOM, String(next));
    }
  } catch {
    // Ignore storage unavailability
  }
  applyNonCalendarViewsZoomUI();
  applyMonthlyZoomUI();
  applyWeeklyZoomUI();
  if (changed) {
    void getUiCoreCallbacks().saveStateToStorage?.({ markDirty: true });
  }
}

export function openInlineZoomEditor(
  indicatorBtn: HTMLButtonElement,
  getCurrentZoom: () => number,
  onCommitZoomFactor: (nextFactor: number) => void = setGlobalViewZoom
): HTMLInputElement | null {
  if (typeof document === 'undefined' || !indicatorBtn || !indicatorBtn.parentNode) return null;
  const parent = indicatorBtn.parentNode as HTMLElement;
  const existingInput = parent.querySelector<HTMLInputElement>('input.zoom-percent-input');
  if (existingInput) {
    existingInput.focus();
    existingInput.select();
    return existingInput;
  }

  const initialPct = clampZoomPercent(Math.round((getCurrentZoom() || 1.0) * 100));
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.className = 'zoom-percent-input';
  input.value = String(initialPct);
  input.setAttribute('aria-label', 'Saisir le pourcentage de zoom (25 à 400 %)');
  input.autocomplete = 'off';
  input.spellcheck = false;

  indicatorBtn.hidden = true;
  indicatorBtn.style.display = 'none';
  parent.insertBefore(input, indicatorBtn.nextSibling);

  let isCancellingZoomEdit = false;
  let isFinished = false;

  const teardownInput = () => {
    if (isFinished) return;
    isFinished = true;
    input.remove();
    indicatorBtn.hidden = false;
    indicatorBtn.style.display = '';
  };

  const commitEdit = () => {
    if (isFinished || isCancellingZoomEdit) return;
    const validPct = parseDirectZoomPercentInput(input.value, initialPct);
    teardownInput();
    onCommitZoomFactor(validPct / 100);
  };

  const cancelEdit = () => {
    if (isFinished) return;
    isCancellingZoomEdit = true;
    teardownInput();
    indicatorBtn.textContent = `${initialPct}%`;
  };

  for (const evtName of ['pointerdown', 'mousedown', 'touchstart', 'click', 'dragstart']) {
    input.addEventListener(evtName, (ev) => {
      ev.stopPropagation();
    });
  }

  input.addEventListener('keydown', (ev: KeyboardEvent) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') {
      ev.preventDefault();
      isCancellingZoomEdit = true;
      cancelEdit();
      indicatorBtn.focus?.();
      return;
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      commitEdit();
      indicatorBtn.focus?.();
    }
  });

  input.addEventListener('blur', () => {
    if (isCancellingZoomEdit || isFinished) return;
    commitEdit();
  });

  input.focus();
  if (typeof input.select === 'function') {
    input.select();
  }
  return input;
}

function bindSingleZoomToolbar(cfg: ViewZoomBarIds): void {
  if (typeof document === 'undefined') return;
  const bar = document.getElementById(cfg.barId);
  const btnOut = document.getElementById(cfg.outId) as HTMLButtonElement | null;
  const indicatorBtn = document.getElementById(cfg.indicatorId) as HTMLButtonElement | null;
  const btnIn = document.getElementById(cfg.inId) as HTMLButtonElement | null;

  if (btnOut && !btnOut.dataset.zoomBound) {
    btnOut.dataset.zoomBound = '1';
    btnOut.addEventListener('click', () => {
      const curPct = clampZoomPercent(Math.round((cfg.getZoom() || 1.0) * 100));
      if (curPct <= MIN_VIEW_ZOOM_PERCENT) return;
      const nextPct = stepGlobalZoomPercent(curPct, -1);
      setGlobalViewZoom(nextPct / 100);
    });
  }

  if (btnIn && !btnIn.dataset.zoomBound) {
    btnIn.dataset.zoomBound = '1';
    btnIn.addEventListener('click', () => {
      const curPct = clampZoomPercent(Math.round((cfg.getZoom() || 1.0) * 100));
      if (curPct >= MAX_VIEW_ZOOM_PERCENT) return;
      const nextPct = stepGlobalZoomPercent(curPct, 1);
      setGlobalViewZoom(nextPct / 100);
    });
  }

  if (indicatorBtn && !indicatorBtn.dataset.zoomBound) {
    indicatorBtn.dataset.zoomBound = '1';
    indicatorBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openInlineZoomEditor(indicatorBtn, cfg.getZoom, setGlobalViewZoom);
    });
  }

  if (bar && !bar.dataset.zoomWheelBound) {
    bar.dataset.zoomWheelBound = '1';
    bar.addEventListener(
      'wheel',
      (e) => {
        if ((e.target as HTMLElement | null)?.classList?.contains('zoom-percent-input')) return;
        e.preventDefault();
        const curPct = clampZoomPercent(Math.round((cfg.getZoom() || 1.0) * 100));
        const nextPct = stepGlobalZoomPercent(curPct, e.deltaY < 0 ? 1 : -1);
        setGlobalViewZoom(nextPct / 100);
      },
      { passive: false }
    );
  }
}

export function setupAllViewZoomToolbars(): void {
  if (typeof document === 'undefined') return;
  for (const cfg of VIEW_ZOOM_BAR_CONFIGS) {
    bindSingleZoomToolbar(cfg);
  }
}

/* ==========================================================================
   ZOOM INTERACTIF DU CALENDRIER MENSUEL (Molette, Pincement tactile & Boutons)
   ========================================================================== */
export function setMonthlyZoom(zoom: number): void {
  const next = clampCalendarZoom(zoom, MIN_MONTHLY_ZOOM, MAX_MONTHLY_ZOOM);
  const changed = Math.abs((AppState.calMonthlyZoom || 1.0) - next) > 0.001;
  AppState.calMonthlyZoom = next;
  if (AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.calendar_month_zoom = next;
  }
  applyMonthlyZoomUI();
  if (changed) {
    void getUiCoreCallbacks().saveStateToStorage?.({ markDirty: true });
  }
}

export function updateMonthlyViewportFit(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const section = document.getElementById('view-cal-monthly');
  const viewport = document.getElementById('cal-monthly-viewport');
  if (!section || !viewport) return;
  const isZoomed = (AppState.calMonthlyZoom || 1.0) > 1.001;
  if (isZoomed || !section.classList.contains('active-view')) return;

  const headerEl = document.querySelector('header.app-header');
  const mainEl = document.querySelector('main.app-main');
  const viewHeaderEl = section.querySelector('.view-header-bar');
  const selBar = document.getElementById('selection-action-bar');

  const headerH = headerEl ? headerEl.getBoundingClientRect().height : 54;
  const mainStyle = mainEl ? getComputedStyle(mainEl) : null;
  const padY = mainStyle
    ? (parseFloat(mainStyle.paddingTop) || 0) + (parseFloat(mainStyle.paddingBottom) || 0)
    : 16;
  const selH =
    selBar && selBar.style.display !== 'none' ? selBar.getBoundingClientRect().height + 10 : 0;
  const sectionAvail = Math.max(260, Math.floor(window.innerHeight - headerH - padY - selH - 4));
  const viewHeaderH = viewHeaderEl ? Math.ceil(viewHeaderEl.getBoundingClientRect().height) + 8 : 44;
  const gridAvail = Math.max(200, sectionAvail - viewHeaderH);

  section.style.setProperty('--cal-monthly-section-h', `${sectionAvail}px`);
  viewport.style.setProperty('--cal-monthly-avail-h', `${gridAvail}px`);
}

export function applyMonthlyZoomUI(): void {
  if (typeof document === 'undefined') return;
  const zoom = clampCalendarZoom(AppState.calMonthlyZoom || 1.0, MIN_MONTHLY_ZOOM, MAX_MONTHLY_ZOOM);
  const viewport = document.getElementById('cal-monthly-viewport');
  const grid = document.getElementById('cal-monthly-grid');
  const section = document.getElementById('view-cal-monthly');

  const isZoomed = zoom > 1.001;
  const isDezoomed = zoom < 0.999;

  if (viewport) {
    viewport.style.setProperty('--monthly-zoom', String(zoom));
    viewport.classList.toggle('is-zoomed', isZoomed);
    viewport.classList.toggle('is-dezoomed', isDezoomed);
  }
  if (grid) {
    grid.style.setProperty('--monthly-zoom', String(zoom));
    grid.classList.toggle('is-zoomed', isZoomed);
    grid.classList.toggle('is-dezoomed', isDezoomed);
    grid.classList.toggle('is-zoom-multiline', zoom >= 1.25);
    grid.classList.toggle('is-zoom-detailed', zoom >= 1.6);
  }
  if (section) {
    section.classList.toggle('is-zoomed', isZoomed);
    section.classList.toggle('is-dezoomed', isDezoomed);
  }

  syncZoomToolbarButtonsDOM(zoom, 'btn-zoom-out', 'btn-zoom-reset', 'btn-zoom-in');

  if (!isZoomed) {
    updateMonthlyViewportFit();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => updateMonthlyViewportFit());
    }
  }
}

let monthlyZoomListenersBound = false;
export function setupMonthlyZoomInteractions(): void {
  setupAllViewZoomToolbars();
  if (monthlyZoomListenersBound || typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  monthlyZoomListenersBound = true;

  const viewport = document.getElementById('cal-monthly-viewport');
  if (!viewport) return;

  // Zoom à la molette / trackpad (Ctrl+wheel ou pincement trackpad) sur le calendrier
  viewport.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        const curPct = clampZoomPercent(Math.round((AppState.calMonthlyZoom || 1.0) * 100));
        const nextPct = stepGlobalZoomPercent(curPct, e.deltaY < 0 ? 1 : -1);
        setGlobalViewZoom(nextPct / 100);
      }
    },
    { passive: false }
  );

  // Pincement à deux doigts tactile (Mobile & Tablette pinch-to-zoom)
  let touchInitialDist = 0;
  let touchInitialZoom = 1.0;
  let pendingMonthlyPinchZoom: number | null = null;
  let monthlyPinchRafId: number | null = null;

  viewport.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        touchInitialDist = Math.hypot(dx, dy);
        touchInitialZoom = AppState.calMonthlyZoom || 1.0;
      }
    },
    { passive: true }
  );

  viewport.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length === 2 && touchInitialDist > 0) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const currentDist = Math.hypot(dx, dy);
        const ratio = currentDist / touchInitialDist;
        pendingMonthlyPinchZoom = touchInitialZoom * ratio;
        if (typeof requestAnimationFrame === 'function') {
          if (monthlyPinchRafId === null) {
            monthlyPinchRafId = requestAnimationFrame(() => {
              monthlyPinchRafId = null;
              if (pendingMonthlyPinchZoom !== null) {
                const z = pendingMonthlyPinchZoom;
                pendingMonthlyPinchZoom = null;
                setGlobalViewZoom(z);
              }
            });
          }
        } else {
          setGlobalViewZoom(pendingMonthlyPinchZoom);
          pendingMonthlyPinchZoom = null;
        }
        e.preventDefault();
      }
    },
    { passive: false }
  );

  viewport.addEventListener(
    'touchend',
    (e) => {
      if (e.touches.length < 2) {
        touchInitialDist = 0;
        if (pendingMonthlyPinchZoom !== null) {
          setGlobalViewZoom(pendingMonthlyPinchZoom);
          pendingMonthlyPinchZoom = null;
        }
      }
    },
    { passive: true }
  );

  // Navigation par glisser-déplacer (pan) lorsque la grille est zoomée
  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let panScrollLeft = 0;
  let panScrollTop = 0;

  viewport.addEventListener('mousedown', (e) => {
    const tgt = e.target instanceof Element ? e.target : null;
    if (
      (AppState.calMonthlyZoom || 1.0) > 1.0 &&
      !tgt?.closest('.cal-element-chip, button, input, a, .cal-day-num')
    ) {
      isPanning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      panScrollLeft = viewport.scrollLeft;
      panScrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      viewport.style.cursor = 'grabbing';
      viewport.style.userSelect = 'none';
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (isPanning) {
      const dx = e.clientX - panStartX;
      const dy = e.clientY - panStartY;
      viewport.scrollLeft = panScrollLeft - dx;
      window.scrollTo({ top: Math.max(0, panScrollTop - dy) });
    }
  });

  window.addEventListener('mouseup', () => {
    if (isPanning) {
      isPanning = false;
      viewport.style.cursor = '';
      viewport.style.userSelect = '';
    }
  });
}

/* ==========================================================================
   ZOOM INTERACTIF DU CALENDRIER HEBDOMADAIRE
   ========================================================================== */
export function setWeeklyZoom(zoom: number): void {
  const next = clampCalendarZoom(zoom, MIN_WEEKLY_ZOOM, MAX_WEEKLY_ZOOM);
  const changed = Math.abs((AppState.calWeeklyZoom || 1.0) - next) > 0.001;
  AppState.calWeeklyZoom = next;
  if (AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.calendar_week_zoom = next;
  }
  applyWeeklyZoomUI();
  if (changed) {
    void getUiCoreCallbacks().saveStateToStorage?.({ markDirty: true });
  }
}

export function applySavedCalendarZoomsToDOM(): void {
  let savedGlobal: number | null = null;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY_GLOBAL_VIEW_ZOOM);
      if (raw !== null && raw !== '') {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > 0) {
          savedGlobal = clampCalendarZoom(parsed, MIN_CALENDAR_ZOOM, MAX_CALENDAR_ZOOM);
        }
      }
    }
  } catch {
    // Ignore
  }

  if (AppState.parametres?.calendar_month_zoom !== undefined) {
    AppState.calMonthlyZoom = clampCalendarZoom(
      Number(AppState.parametres.calendar_month_zoom),
      MIN_MONTHLY_ZOOM,
      MAX_MONTHLY_ZOOM
    );
  } else if (savedGlobal !== null) {
    AppState.calMonthlyZoom = savedGlobal;
  }

  if (AppState.parametres?.calendar_week_zoom !== undefined) {
    AppState.calWeeklyZoom = clampCalendarZoom(
      Number(AppState.parametres.calendar_week_zoom),
      MIN_WEEKLY_ZOOM,
      MAX_WEEKLY_ZOOM
    );
  } else if (savedGlobal !== null) {
    AppState.calWeeklyZoom = savedGlobal;
  }

  AppState.viewZoom = clampCalendarZoom(
    AppState.parametres?.calendar_month_zoom !== undefined
      ? Number(AppState.parametres.calendar_month_zoom)
      : savedGlobal ?? AppState.viewZoom ?? 1.0,
    MIN_CALENDAR_ZOOM,
    MAX_CALENDAR_ZOOM
  );

  applyNonCalendarViewsZoomUI();
  applyMonthlyZoomUI();
  applyWeeklyZoomUI();
}

export function applyWeeklyZoomUI(): void {
  if (typeof document === 'undefined') return;
  const zoom = clampCalendarZoom(AppState.calWeeklyZoom || 1.0, MIN_WEEKLY_ZOOM, MAX_WEEKLY_ZOOM);
  const viewport = document.getElementById('cal-weekly-viewport');
  const grid = document.getElementById('cal-weekly-grid');
  const section = document.getElementById('view-cal-weekly');

  const isZoomed = zoom > 1.001;
  const isDezoomed = zoom < 0.999;

  if (viewport) {
    viewport.style.setProperty('--weekly-zoom', String(zoom));
    viewport.classList.toggle('is-zoomed', isZoomed);
    viewport.classList.toggle('is-dezoomed', isDezoomed);
  }
  if (grid) {
    grid.style.setProperty('--weekly-zoom', String(zoom));
    grid.classList.toggle('is-zoomed', isZoomed);
    grid.classList.toggle('is-dezoomed', isDezoomed);
    grid.classList.toggle('is-zoom-multiline', zoom >= 1.25);
    grid.classList.toggle('is-zoom-detailed', zoom >= 1.6);
  }
  if (section) {
    section.classList.toggle('is-zoomed', isZoomed);
    section.classList.toggle('is-dezoomed', isDezoomed);
  }
  syncZoomToolbarButtonsDOM(zoom, 'btn-week-zoom-out', 'btn-week-zoom-reset', 'btn-week-zoom-in');
}

let weeklyZoomListenersBound = false;
export function setupWeeklyZoomInteractions(): void {
  setupAllViewZoomToolbars();
  if (weeklyZoomListenersBound || typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  weeklyZoomListenersBound = true;

  const viewport = document.getElementById('cal-weekly-viewport');
  if (!viewport) return;

  viewport.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        const curPct = clampZoomPercent(Math.round((AppState.calWeeklyZoom || 1.0) * 100));
        const nextPct = stepGlobalZoomPercent(curPct, e.deltaY < 0 ? 1 : -1);
        setGlobalViewZoom(nextPct / 100);
      }
    },
    { passive: false }
  );

  let touchInitialDist = 0;
  let touchInitialZoom = 1.0;
  let pendingWeeklyPinchZoom: number | null = null;
  let weeklyPinchRafId: number | null = null;

  viewport.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        touchInitialDist = Math.hypot(dx, dy);
        touchInitialZoom = AppState.calWeeklyZoom || 1.0;
      }
    },
    { passive: true }
  );

  viewport.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length === 2 && touchInitialDist > 0) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const currentDist = Math.hypot(dx, dy);
        pendingWeeklyPinchZoom = touchInitialZoom * (currentDist / touchInitialDist);
        if (typeof requestAnimationFrame === 'function') {
          if (weeklyPinchRafId === null) {
            weeklyPinchRafId = requestAnimationFrame(() => {
              weeklyPinchRafId = null;
              if (pendingWeeklyPinchZoom !== null) {
                const z = pendingWeeklyPinchZoom;
                pendingWeeklyPinchZoom = null;
                setGlobalViewZoom(z);
              }
            });
          }
        } else {
          setGlobalViewZoom(pendingWeeklyPinchZoom);
          pendingWeeklyPinchZoom = null;
        }
        e.preventDefault();
      }
    },
    { passive: false }
  );

  viewport.addEventListener(
    'touchend',
    (e) => {
      if (e.touches.length < 2) {
        touchInitialDist = 0;
        if (pendingWeeklyPinchZoom !== null) {
          setGlobalViewZoom(pendingWeeklyPinchZoom);
          pendingWeeklyPinchZoom = null;
        }
      }
    },
    { passive: true }
  );

  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let panScrollLeft = 0;
  let panScrollTop = 0;

  viewport.addEventListener('mousedown', (e) => {
    const tgt = e.target instanceof Element ? e.target : null;
    if ((AppState.calWeeklyZoom || 1.0) > 1.0 && !tgt?.closest('.cal-element-chip, button, input, a')) {
      isPanning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      panScrollLeft = viewport.scrollLeft;
      panScrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      viewport.style.cursor = 'grabbing';
      viewport.style.userSelect = 'none';
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (isPanning) {
      viewport.scrollLeft = panScrollLeft - (e.clientX - panStartX);
      window.scrollTo({ top: Math.max(0, panScrollTop - (e.clientY - panStartY)) });
    }
  });

  window.addEventListener('mouseup', () => {
    if (isPanning) {
      isPanning = false;
      viewport.style.cursor = '';
      viewport.style.userSelect = '';
    }
  });
}

/* ==========================================================================
   POSITIONNEMENT AUTOMATIQUE DES INFOBULLES TACTILES (#touch-floating-tooltip)
   ========================================================================== */
let touchTooltipsBound = false;
let hideTouchTooltipTimer: ReturnType<typeof setTimeout> | null = null;
let activeTouchTitledEl: Element | null = null;

export function restoreTouchTitledElement(): void {
  if (typeof document === 'undefined') return;
  if (activeTouchTitledEl) {
    const saved = activeTouchTitledEl.getAttribute('data-touch-tooltip');
    if (saved && !activeTouchTitledEl.getAttribute('title') && activeTouchTitledEl.id !== 'brand-logo') {
      activeTouchTitledEl.setAttribute('title', saved);
    }
    activeTouchTitledEl = null;
  }
  document.body?.classList.remove('is-touch-tooltip-active');
}

export function hideTouchTooltipImmediate(): void {
  if (hideTouchTooltipTimer) {
    clearTimeout(hideTouchTooltipTimer);
    hideTouchTooltipTimer = null;
  }
  if (typeof document !== 'undefined') {
    const tip = document.getElementById('touch-floating-tooltip');
    if (tip) {
      tip.classList.remove('is-visible');
      tip.setAttribute('aria-hidden', 'true');
    }
  }
  restoreTouchTitledElement();
}

export function computeTouchTooltipPosLocal(params: {
  contactX: number;
  contactY: number;
  targetRect?: { top: number; left: number; right: number; bottom: number } | null;
  tooltipWidth?: number;
  tooltipHeight?: number;
  viewportWidth?: number;
  viewportHeight?: number;
}): { left: number; top: number; placement: string } {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (win?.AgendaLogic?.computeTouchTooltipPosition) {
    return win.AgendaLogic.computeTouchTooltipPosition(params);
  }
  try {
    return computeTouchTooltipPosition(params as any);
  } catch {
    const vw = Math.max(120, Number(params?.viewportWidth) || win?.innerWidth || 390);
    const vh = Math.max(120, Number(params?.viewportHeight) || win?.innerHeight || 844);
    const margin = 10;
    const clearance = 56;
    const tw = Math.min(Math.max(40, Number(params?.tooltipWidth) || 180), Math.max(40, vw - margin * 2));
    const th = Math.min(Math.max(20, Number(params?.tooltipHeight) || 34), Math.max(20, vh - margin * 2));
    const cx = Math.min(Math.max(0, Number(params?.contactX) || 0), vw);
    const cy = Math.min(Math.max(0, Number(params?.contactY) || 0), vh);
    const clampX = (x: number) => Math.round(Math.min(Math.max(x, margin), Math.max(margin, vw - tw - margin)));
    const clampY = (y: number) => Math.round(Math.min(Math.max(y, margin), Math.max(margin, vh - th - margin)));
    const anchorTop = params?.targetRect ? Math.min(cy, Number(params.targetRect.top)) : cy;
    const aboveTop = Math.round(anchorTop - th - clearance);
    if (aboveTop >= margin) {
      return { left: clampX(cx - tw / 2), top: aboveTop, placement: 'above' };
    }
    const sideClearance = 50;
    const availLeft = cx - sideClearance - margin;
    const availRight = vw - margin - (cx + sideClearance);
    if (availLeft >= tw || availRight >= tw) {
      const preferLeft = availLeft >= tw && (availRight < tw || availLeft >= availRight);
      return {
        left: preferLeft ? clampX(cx - sideClearance - tw) : clampX(cx + sideClearance),
        top: clampY(cy - th / 2),
        placement: preferLeft ? 'left' : 'right',
      };
    }
    const anchorBottom = params?.targetRect ? Math.max(cy, Number(params.targetRect.bottom)) : cy;
    return {
      left: clampX(cx > vw / 2 ? margin : vw - tw - margin),
      top: clampY(anchorBottom + 70),
      placement: 'below-offset',
    };
  }
}

export function setupTouchTooltips(): void {
  if (touchTooltipsBound || typeof document === 'undefined' || typeof window === 'undefined') return;
  const tip = document.getElementById('touch-floating-tooltip');
  if (!tip) return;
  touchTooltipsBound = true;

  let startX = 0;
  let startY = 0;
  let isTouchPressed = false;
  let activeTouchPointerId: number | null = null;
  let activeTouchCount = 0;
  const MOVE_CANCEL_THRESHOLD_PX = 18;

  const resolveTooltipTarget = (rawTarget: EventTarget | null) => {
    if (!(rawTarget instanceof Element)) return null;
    if (rawTarget.closest('#header-list-name, .agenda-manage-row, .is-touch-text-unlocked')) return null;
    const el = rawTarget.closest('[data-touch-tooltip], [title], #brand-logo');
    if (!el || el.id === 'header-list-name') return null;
    let text = (el.getAttribute('data-touch-tooltip') || el.getAttribute('title') || '').trim();
    if (!text && el.id === 'brand-logo') {
      text = (el.querySelector('.brand-logo-tooltip')?.textContent || '').trim();
    }
    if (!text) return null;
    return { el, text };
  };

  const showAtContact = (rawTarget: EventTarget | null, clientX: number, clientY: number) => {
    const found = resolveTooltipTarget(rawTarget);
    if (!found) {
      hideTouchTooltipImmediate();
      return;
    }
    if (hideTouchTooltipTimer) {
      clearTimeout(hideTouchTooltipTimer);
      hideTouchTooltipTimer = null;
    }
    restoreTouchTitledElement();
    activeTouchTitledEl = found.el;
    if (found.el.hasAttribute('title')) {
      found.el.setAttribute('data-touch-tooltip', found.text);
      found.el.removeAttribute('title');
    }
    document.body.classList.add('is-touch-tooltip-active');

    tip.textContent = found.text;
    tip.style.left = '10px';
    tip.style.top = '-9999px';
    tip.classList.add('is-visible');
    tip.setAttribute('aria-hidden', 'false');

    const tipRect = tip.getBoundingClientRect();
    const targetRect = found.el.getBoundingClientRect();
    const pos = computeTouchTooltipPosLocal({
      contactX: clientX,
      contactY: clientY,
      targetRect: {
        top: targetRect.top,
        left: targetRect.left,
        right: targetRect.right,
        bottom: targetRect.bottom,
      },
      tooltipWidth: Math.ceil(tipRect.width) || 180,
      tooltipHeight: Math.ceil(tipRect.height) || 34,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });
    tip.style.left = `${pos.left}px`;
    tip.style.top = `${pos.top}px`;
    tip.dataset.placement = pos.placement;
  };

  const resetTouchAndHide = () => {
    isTouchPressed = false;
    activeTouchPointerId = null;
    activeTouchCount = 0;
    hideTouchTooltipImmediate();
  };

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
        if (tip.classList.contains('is-visible')) resetTouchAndHide();
        return;
      }
      isTouchPressed = true;
      activeTouchPointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      showAtContact(e.target, e.clientX, e.clientY);
    },
    { passive: true }
  );

  document.addEventListener(
    'pointermove',
    (e) => {
      if (
        (e.pointerType === 'touch' || e.pointerType === 'pen') &&
        isTouchPressed &&
        tip.classList.contains('is-visible')
      ) {
        if (activeTouchPointerId === null || e.pointerId === activeTouchPointerId) {
          if (Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_CANCEL_THRESHOLD_PX) {
            resetTouchAndHide();
          }
        }
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'pointerup',
    (e) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        if (activeTouchPointerId === null || e.pointerId === activeTouchPointerId) {
          if (activeTouchCount <= 1) {
            resetTouchAndHide();
          }
        }
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'pointercancel',
    () => {
      if (activeTouchCount === 0) {
        resetTouchAndHide();
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchstart',
    (e) => {
      activeTouchCount = e.touches.length;
      if (e.touches.length !== 1) {
        resetTouchAndHide();
        return;
      }
      isTouchPressed = true;
      const touch = e.touches[0];
      if (!tip.classList.contains('is-visible')) {
        startX = touch.clientX;
        startY = touch.clientY;
        showAtContact(e.target, touch.clientX, touch.clientY);
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      activeTouchCount = e.touches.length;
      if (!tip.classList.contains('is-visible')) return;
      if (e.touches.length !== 1) {
        resetTouchAndHide();
        return;
      }
      const touch = e.touches[0];
      if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > MOVE_CANCEL_THRESHOLD_PX) {
        resetTouchAndHide();
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchend',
    (e) => {
      activeTouchCount = e.touches.length;
      if (e.touches.length === 0) {
        resetTouchAndHide();
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchcancel',
    (e) => {
      activeTouchCount = e.touches.length;
      if (e.touches.length === 0) {
        resetTouchAndHide();
      }
    },
    { passive: true }
  );

  window.addEventListener('scroll', resetTouchAndHide, { capture: true, passive: true });
  window.addEventListener('resize', resetTouchAndHide, { passive: true });
}

/* ==========================================================================
   ZONE SÛRE `visualViewport` & DÉFILEMENT CLAVIER VIRTUEL MOBILE
   ========================================================================== */
export function syncVisualViewportSafeArea(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const root = document.documentElement;
  const vv = window.visualViewport;
  if (vv && Number.isFinite(vv.height) && vv.height > 0) {
    const vvh = Math.round(vv.height);
    const vvw = Math.round(vv.width || window.innerWidth);
    const vvTop = Math.round(vv.offsetTop || 0);
    const vvLeft = Math.round(vv.offsetLeft || 0);
    root.style.setProperty('--app-vvh', `${vvh}px`);
    root.style.setProperty('--vv-width', `${vvw}px`);
    root.style.setProperty('--vv-top', `${vvTop}px`);
    root.style.setProperty('--vv-left', `${vvLeft}px`);
    const bottomGap = Math.max(0, Math.round(window.innerHeight - (vv.height + (vv.offsetTop || 0))));
    root.style.setProperty('--vv-bottom-offset', `${bottomGap}px`);
    const isKeyboardLikelyOpen = bottomGap > 120 || window.innerHeight - vvh > 120;
    root.classList.toggle('virtual-keyboard-open', isKeyboardLikelyOpen);
  } else {
    const vh = Math.round(window.innerHeight || 800);
    const vw = Math.round(window.innerWidth || 360);
    root.style.setProperty('--app-vvh', `${vh}px`);
    root.style.setProperty('--vv-width', `${vw}px`);
    root.style.setProperty('--vv-top', '0px');
    root.style.setProperty('--vv-left', '0px');
    root.style.setProperty('--vv-bottom-offset', '0px');
    root.classList.remove('virtual-keyboard-open');
  }
}

let virtualKeyboardListenersBound = false;
export function setupVirtualKeyboardScrollManagement(): void {
  if (virtualKeyboardListenersBound || typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  virtualKeyboardListenersBound = true;

  let resizeTimer: ReturnType<typeof setTimeout> | null = null;
  let lastFocusedElement: Element | null = null;

  function scrollFocusedElementIntoView(el: any, delay = 280): void {
    if (!el || typeof el.getBoundingClientRect !== 'function') return;
    const isEditable =
      el.matches &&
      el.matches(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="hidden"]), textarea, select, [contenteditable="true"]'
      );
    if (!isEditable) return;
    const openModal = el.closest('.modal-backdrop.is-open') || el.closest('.modal-card');
    if (!openModal) return;

    const executeScroll = () => {
      if (!el.isConnected) return;
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } catch {
        el.scrollIntoView(false);
      }
    };

    if (delay <= 0) {
      executeScroll();
    } else {
      setTimeout(executeScroll, delay);
    }
  }

  document.addEventListener(
    'focusin',
    (e) => {
      lastFocusedElement = e.target instanceof Element ? e.target : null;
      scrollFocusedElementIntoView(e.target, 280);
    },
    { passive: true }
  );

  document.addEventListener(
    'input',
    (e) => {
      const tgt = e.target instanceof Element ? e.target : null;
      if (tgt && tgt.closest('.modal-backdrop.is-open')) {
        const rect = tgt.getBoundingClientRect();
        const vvh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
        if (rect.top < 10 || rect.bottom > vvh - 10) {
          scrollFocusedElementIntoView(tgt, 50);
        }
      }
    },
    { passive: true }
  );

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      syncVisualViewportSafeArea();
      if (lastFocusedElement && document.activeElement === lastFocusedElement) {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          scrollFocusedElementIntoView(lastFocusedElement, 100);
        }, 120);
      }
    });
    window.visualViewport.addEventListener('scroll', syncVisualViewportSafeArea);
  }
}

/* ==========================================================================
   OPTION 5 TACTILE : APPUI COURT SIMULTANÉ À 2 DOIGTS -> DÉVERROUILLAGE DU TEXTE
   ========================================================================== */
const UNLOCKABLE_ELEMENT_SELECTOR = '.element-card, .daily-element-item, .cal-element-chip';
let twoFingerTextUnlockBound = false;
let activeUnlockedTouchItem: HTMLElement | null = null;
let suppressSyntheticClickUntilTs = 0;

export function clearUnlockedTouchTextElement(): void {
  if (activeUnlockedTouchItem) {
    activeUnlockedTouchItem.classList.remove('is-touch-text-unlocked');
    activeUnlockedTouchItem.removeAttribute('data-touch-text-unlocked');
    activeUnlockedTouchItem.setAttribute('draggable', 'true');
    activeUnlockedTouchItem = null;
  }
  if (typeof document !== 'undefined') {
    document
      .querySelectorAll<HTMLElement>('.is-touch-text-unlocked')
      .forEach((el) => {
        el.classList.remove('is-touch-text-unlocked');
        el.removeAttribute('data-touch-text-unlocked');
        el.setAttribute('draggable', 'true');
      });
  }
  if (typeof window !== 'undefined') {
    try {
      window.getSelection?.()?.removeAllRanges?.();
    } catch {
      // Ignore
    }
  }
}

export function setupTouchTwoFingerTextUnlock(): void {
  if (twoFingerTextUnlockBound || typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  twoFingerTextUnlockBound = true;

  const resolveUnlockableItem = (rawTarget: EventTarget | null): HTMLElement | null => {
    const baseEl =
      rawTarget instanceof Element
        ? rawTarget
        : rawTarget && (rawTarget as Node).parentElement
          ? (rawTarget as Node).parentElement
          : null;
    if (!baseEl) return null;
    if (baseEl.closest('input, select, textarea, button, a, label, .modal-backdrop.is-open')) {
      return null;
    }
    return baseEl.closest<HTMLElement>(UNLOCKABLE_ELEMENT_SELECTOR);
  };

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        document.body?.classList.add('is-touch-input-mode');
      } else if (e.pointerType === 'mouse') {
        document.body?.classList.remove('is-touch-input-mode');
      }
      if (!activeUnlockedTouchItem) return;
      const tgt = e.target instanceof Element ? e.target : null;
      if (tgt && (activeUnlockedTouchItem.contains(tgt) || tgt.closest('#toast-container'))) {
        return;
      }
      clearUnlockedTouchTextElement();
    },
    { capture: true, passive: true }
  );

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeUnlockedTouchItem) {
      clearUnlockedTouchTextElement();
    }
  });

  document.addEventListener(
    'click',
    (e) => {
      if (Date.now() < suppressSyntheticClickUntilTs) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    { capture: true }
  );

  let gestureStartTs = 0;
  let secondFingerDelayMs = 0;
  let maxTouchCount = 0;
  let p1Id = -1;
  let p2Id = -1;
  let p1StartX = 0;
  let p1StartY = 0;
  let p2StartX = 0;
  let p2StartY = 0;
  let finger1MovePx = 0;
  let finger2MovePx = 0;
  let initialDist = 0;
  let maxDistanceDeltaPx = 0;
  let candidateItem: HTMLElement | null = null;

  const resetGesture = () => {
    gestureStartTs = 0;
    secondFingerDelayMs = 0;
    maxTouchCount = 0;
    p1Id = -1;
    p2Id = -1;
    finger1MovePx = 0;
    finger2MovePx = 0;
    initialDist = 0;
    maxDistanceDeltaPx = 0;
    candidateItem = null;
  };

  document.addEventListener(
    'touchstart',
    (e) => {
      document.body?.classList.add('is-touch-input-mode');
      const now = Date.now();
      const count = e.touches.length;
      if (count === 1 && maxTouchCount === 0) {
        const t1 = e.touches[0];
        gestureStartTs = now;
        maxTouchCount = 1;
        p1Id = t1.identifier;
        p1StartX = t1.clientX;
        p1StartY = t1.clientY;
        finger1MovePx = 0;
        finger2MovePx = 0;
        maxDistanceDeltaPx = 0;
        candidateItem = resolveUnlockableItem(t1.target);
        return;
      }
      if (count === 2 && maxTouchCount <= 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        if (gestureStartTs === 0) {
          gestureStartTs = now;
          p1Id = t1.identifier;
          p1StartX = t1.clientX;
          p1StartY = t1.clientY;
        }
        secondFingerDelayMs = Math.max(0, now - gestureStartTs);
        maxTouchCount = 2;
        p2Id = t2.identifier === p1Id ? t1.identifier : t2.identifier;
        const secondTouch = t2.identifier === p2Id ? t2 : t1;
        p2StartX = secondTouch.clientX;
        p2StartY = secondTouch.clientY;
        initialDist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
        const item1 = resolveUnlockableItem(t1.target);
        const item2 = resolveUnlockableItem(t2.target);
        const midX = (t1.clientX + t2.clientX) / 2;
        const midY = (t1.clientY + t2.clientY) / 2;
        const midItem =
          typeof document.elementFromPoint === 'function'
            ? resolveUnlockableItem(document.elementFromPoint(midX, midY))
            : null;
        candidateItem = (item1 && item2 && item1 === item2 ? item1 : null) || midItem || item1 || item2;
        hideTouchTooltipImmediate();
        window.dispatchEvent(new CustomEvent('agenda:cancel-touch-drag'));
        return;
      }
      if (count > 2) {
        maxTouchCount = count;
        window.dispatchEvent(new CustomEvent('agenda:cancel-touch-drag'));
      }
    },
    { capture: true, passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (maxTouchCount === 0) return;
      for (let i = 0; i < e.touches.length; i++) {
        const t = e.touches[i];
        if (t.identifier === p1Id) {
          finger1MovePx = Math.max(finger1MovePx, Math.hypot(t.clientX - p1StartX, t.clientY - p1StartY));
        } else if (t.identifier === p2Id) {
          finger2MovePx = Math.max(finger2MovePx, Math.hypot(t.clientX - p2StartX, t.clientY - p2StartY));
        }
      }
      if (e.touches.length === 2 && initialDist > 0) {
        const currDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        maxDistanceDeltaPx = Math.max(maxDistanceDeltaPx, Math.abs(currDist - initialDist));
      }
    },
    { capture: true, passive: true }
  );

  document.addEventListener(
    'touchend',
    (e) => {
      if (maxTouchCount === 0) return;
      if (e.touches.length > 0) return;
      const durationMs = Math.max(0, Date.now() - gestureStartTs);
      const target = candidateItem;
      const isValid = isValidTwoFingerTapUnlockGesture({
        maxTouchCount,
        secondFingerDelayMs,
        durationMs,
        finger1MovePx,
        finger2MovePx,
        distanceDeltaPx: maxDistanceDeltaPx,
        hasTargetItem: Boolean(target && target.isConnected),
      });
      resetGesture();
      if (!isValid || !target) return;

      suppressSyntheticClickUntilTs = Date.now() + 380;
      hideTouchTooltipImmediate();
      if (activeUnlockedTouchItem === target || target.classList.contains('is-touch-text-unlocked')) {
        clearUnlockedTouchTextElement();
        showToast('Mode déplacement tactile rétabli.', 'info');
        return;
      }
      clearUnlockedTouchTextElement();
      target.classList.add('is-touch-text-unlocked');
      target.setAttribute('data-touch-text-unlocked', '1');
      target.setAttribute('draggable', 'false');
      activeUnlockedTouchItem = target;
      showToast(
        'Sélection de texte activée sur cet élément — touchez ailleurs pour revenir au déplacement.',
        'info'
      );
    },
    { capture: true, passive: true }
  );

  document.addEventListener('touchcancel', resetGesture, { capture: true, passive: true });
}

registerUiCoreCallbacks({
  updateMonthlyViewportFit,
  hideTouchTooltipImmediate,
  applySavedCalendarZoomsToDOM,
  clearUnlockedTouchTextElement,
});
