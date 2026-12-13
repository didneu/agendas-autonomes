/**
 * @file src/ui/modals/settingsAndRefTablesModal.ts
 * @description Modales Paramètres & Jours ouvrés, Annuaire des 5 rôles d'acteurs,
 * CRUD et réordonnancement des 3 tables de référence dynamiques, et Tri personnalisé.
 */

import {
  DEFAULT_MAIN_MENU_FAVORITE_IDS,
  DEFAULT_RECURRENCE_FREQUENCY,
  DEFAULT_RECURRENCE_INTERVAL,
  DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  DEFAULT_RECURRENCE_UNIT,
  DEFAULT_SORT_CONFIG,
  MAIN_MENU_FAVORITES_STORAGE_KEY,
  MAIN_MENU_FAVORITE_CATALOG,
  cloneDefaultSortConfig,
  countElementsUsingRefItem,
  deletePersonneWithReassignment,
  deleteReferenceTableItemWithReassignment,
  getSystemLockedStatusSpec,
  isDefaultSortConfig,
  isLegacyDefaultHeaderLayout,
  isRefTableCustomOrdered,
  isSystemLockedStatusItem,
  normalizeCalendarZoom,
  normalizeCheckboxSize,
  normalizeCollapseButtonSize,
  normalizeElementBadgeButtonScale,
  normalizeHexColor,
  normalizeMainMenuFavoriteIds,
  normalizeMaxServerBackups,
  normalizeMenuButtonScale,
  normalizePositiveRecurrenceInt,
  normalizeRecurrenceHorizonMonths,
  normalizeRecurrenceUnit,
  parseMainMenuFavoritesParam,
  reorderMainMenuFavoriteIds,
  reorderRefTableItems,
  resetAllRefTablesOrderToAlphabetical,
  resetManualElementsOrder,
  resetRefTableOrderToAlphabetical,
  toggleMainMenuFavoriteId,
  updateReferenceTableItemAndSyncElements,
  type CollapsibleHeaderRowId,
  type HeaderRowsVisibilityMap,
  type Parametres,
  type RefTableItem as ReferenceTableItem,
  type RefTableKind as ReferenceTableKind,
  type SortCriterionField,
  type SortRule,
} from '../../logic.ts';
import { clayIconSvg, MENU_FAV_CLAY_ICON_BY_ID } from '../core/clay3dIcons.ts';

import {
  AppState,
  SORT_CRITERIA_LABELS,
  STORAGE_KEY_CHECKBOX_SIZE,
  STORAGE_KEY_COLLAPSE_BUTTON_SIZE,
  STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE,
  STORAGE_KEY_ELEMENT_COLOR_CRITERION,
  STORAGE_KEY_ELEMENT_FRAME_HEIGHT,
  STORAGE_KEY_HEADER_ROWS_VISIBILITY,
  STORAGE_KEY_MENU_BUTTON_SCALE,
  STORAGE_KEY_VIEW_FONT_FAMILY,
  STORAGE_KEY_VIEW_FONT_SIZE,
  TRASH_ICON_SVG_HTML,
  computeReorderedIds,
  createDefaultRefTablesLocal,
  escapeHtml,
  findRefItem,
  formatPersonName,
  getPrimaryPhotoFromMediasLocal,
  getUiCoreCallbacks,
  isEtatsModuleEnabledLocal,
  normalizeMaxElementsPerDayValue,
  normalizeMediaListLocal,
  normalizeNonWorkingDays,
  applyDocumentLanguageToDOM,
  applyInterfaceModeExpansionState,
  applyTrashRetentionPurgeLocal,
  clearTransientToastsDOM,
  registerUiCoreCallbacks,
  saveCustomSortConfig,
  saveIntraDayOrderMap,
  showToast,
  syncRefTablesAndElements,
  validateParentTransitionLocal,
} from '../core/appStateStore.ts';

import { saveStateToStorage, setupAutosaveTimer } from '../core/persistenceAndSyncUi.ts';

import {
  applyDisplaySizesToDOM,
  applyElementColorCriterionToDOM,
  applyElementFrameHeightToDOM,
  applyTheme,
  applyViewTypographyToDOM,
  closeAllSystemFontPickers,
  getViewFontFamilyCssLocal,
  normalizeAppThemeLocal,
  normalizeElementColorCriterionLocal,
  normalizeElementFrameHeightLocal,
  normalizeViewFontFamilyLocal,
  normalizeViewFontSizeLocal,
  renderSystemFontPickerOptions,
  syncDocumentColorSchemeFromTheme,
} from '../core/themeAndTypographyUi.ts';

import {
  openBatchExportZipModal,
  triggerBatchImportZipPicker,
} from '../core/backupImportExportUi.ts';
import {
  clearPersonFormDraftOnCloseOrSubmit,
  notifyPersonModalOpenedForDraft,
} from '../core/formDraftPersistenceUi.ts';

import {
  refreshMultiCriteriaFilterUI,
  syncHeaderCustomSortButtonUI,
  updateCounters,
  updateHeaderUI,
} from '../views/headerController.ts';
import { renderActiveView, sortElements } from '../views/listAndDailyViews.ts';
import { applyMonthlyZoomUI, applyWeeklyZoomUI } from '../views/calendarZoomAndTouchTooltips.ts';

import { closeModal, openConfirmDeleteModal, openModal, registerModalCloseHook } from './modalManager.ts';
import { renderAgendasList } from './agendasManagerModal.ts';
import { openEtatsManagerModal, unmountEtatsManagerModal } from './etatsManagerModal.ts';
import { openModulesSelectionModal } from './modulesSelectionModal.ts';
import {
  getPersonFormMedias,
  handleMediaFilesSelection,
  openMediaViewerModal,
  openWebcamCaptureModal,
  refreshDynamicRefControls,
  refreshElementFormActorSelectsPreservingValues,
  setPersonMediaEditorList,
} from './elementEditorAndMediaModal.ts';

export { getPersonFormMedias };

const REF_TABLE_EXTENDED_SWATCHES: readonly { hex: string; label: string }[] = [
  { hex: '#dc2626', label: 'Rouge vif' },
  { hex: '#ef4444', label: 'Corail rouge' },
  { hex: '#ea580c', label: 'Orange soutenu' },
  { hex: '#f97316', label: 'Orange vif' },
  { hex: '#d97706', label: 'Ambre' },
  { hex: '#eab308', label: 'Jaune or' },
  { hex: '#65a30d', label: 'Citron vert' },
  { hex: '#16a34a', label: 'Vert franc' },
  { hex: '#059669', label: 'Émeraude' },
  { hex: '#0d9488', label: 'Sarcelle' },
  { hex: '#0891b2', label: 'Cyan' },
  { hex: '#0284c7', label: 'Bleu ciel' },
  { hex: '#2563eb', label: 'Bleu roi' },
  { hex: '#4f46e5', label: 'Indigo' },
  { hex: '#7c3aed', label: 'Violet' },
  { hex: '#9333ea', label: 'Pourpre' },
  { hex: '#c026d3', label: 'Fuchsia' },
  { hex: '#db2777', label: 'Rose vif' },
  { hex: '#e11d48', label: 'Framboise' },
  { hex: '#92400e', label: 'Terre / Brun' },
  { hex: '#475569', label: 'Ardoise' },
  { hex: '#64748b', label: 'Gris bleuté' },
  { hex: '#334155', label: 'Graphite' },
  { hex: '#0f172a', label: 'Anthracite' },
];

function parseFlexibleHexInput(raw: string): string | null {
  const cleaned = (raw || '').trim().replace(/^#+/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toLowerCase();
    return `#${expanded}`;
  }
  return null;
}

type ParamManagerTabId = ReferenceTableKind | 'favoris_menu';

let draftCustomSortRules: SortRule[] = [];
let activeParamRefTab: ParamManagerTabId = 'priorites';
let pendingRefDeleteId: string | null = null;
let settingsDirectoryAndSortBound = false;
let refPaletteOutsideClickBound = false;
let pendingElementActorReturnContext: {
  selectId: string;
  mode: 'edit' | 'create';
  personId?: number | null;
} | null = null;

export const PARAMETRES_MODAL_CONTROL_REGISTRY: Record<
  Exclude<keyof Parametres, 'enabled_modules' | 'etats_template_id'>,
  { section: 1 | 2 | 3 | 4 | 5 | 6; controlId: string }
> = {
  // Section 1 : Identité & Comportement général (7 clés)
  liste_nom: { section: 1, controlId: 'param-form-nom' },
  liste_fichier: { section: 1, controlId: 'param-form-fichier' },
  langue: { section: 1, controlId: 'param-form-langue' },
  fuseau_horaire: { section: 1, controlId: 'param-form-fuseau-horaire' },
  suppression_jours: { section: 1, controlId: 'param-form-retention' },
  notifications_actives: { section: 1, controlId: 'param-form-notifications-actives' },
  notifications_muette: { section: 1, controlId: 'param-form-notifications-muette' },
  // Section 2 : Affichage, Thème & Typographie des Vues (13 clés)
  theme: { section: 2, controlId: 'param-form-theme' },
  interface_mode: { section: 2, controlId: 'param-form-interface-mode' },
  element_color_criterion: { section: 2, controlId: 'param-form-color-criterion' },
  element_frame_height: { section: 2, controlId: 'param-form-frame-height' },
  view_font_family: { section: 2, controlId: 'param-form-view-font-family' },
  view_font_size: { section: 2, controlId: 'param-form-view-font-size' },
  menu_button_scale: { section: 2, controlId: 'param-form-menu-button-scale' },
  element_badge_button_scale: { section: 2, controlId: 'param-form-element-badge-button-scale' },
  checkbox_size: { section: 2, controlId: 'param-form-checkbox-size' },
  collapse_button_size: { section: 2, controlId: 'param-form-collapse-button-size' },
  dernier_mois: { section: 2, controlId: 'param-form-dernier-mois' },
  calendar_month_zoom: { section: 2, controlId: 'param-form-cal-month-zoom' },
  calendar_week_zoom: { section: 2, controlId: 'param-form-cal-week-zoom' },
  // Section 3 : Jours prestés, Semaine & Capacité journalière (4 clés)
  '1er_jour_semaine': { section: 3, controlId: 'param-form-jour-semaine' },
  nb_max_elements_jour: { section: 3, controlId: 'param-form-max-elements-day' },
  jours_ouvres_auto: { section: 3, controlId: 'param-form-jours-ouvres-auto' },
  jours_non_travailles: { section: 3, controlId: 'param-form-jours-non-travailles' },
  // Section 4 : Périodicités & Récurrences par défaut (4 clés)
  default_recurrence_unit: { section: 4, controlId: 'param-form-default-rec-unit' },
  default_recurrence_frequency: { section: 4, controlId: 'param-form-default-rec-freq' },
  default_recurrence_interval: { section: 4, controlId: 'param-form-default-rec-interval' },
  recurrence_projection_horizon_months: { section: 4, controlId: 'param-form-rec-horizon-months' },
  // Section 5 : Disposition de l'En-tête, Favoris & Ordres personnalisés (5 clés)
  header_layout: { section: 5, controlId: 'btn-reset-header-layout' },
  header_rows_visibility: { section: 5, controlId: 'param-form-header-rows-vis' },
  custom_sort_config: { section: 5, controlId: 'btn-param-open-custom-sort' },
  intra_day_order_map: { section: 5, controlId: 'btn-param-reset-elements-order' },
  main_menu_favorites: { section: 5, controlId: 'btn-param-open-favorites-tab' },
  // Section 6 : Import / Export & Sauvegarde automatique (2 clés)
  sauvegarde_auto_delai_minutes: { section: 6, controlId: 'param-form-autosave-delay' },
  max_server_backups: { section: 6, controlId: 'param-form-max-server-backups' },
};

const COMMON_IANA_TIMEZONES: readonly string[] = [
  'Europe/Brussels',
  'Europe/Paris',
  'Europe/Zurich',
  'Europe/Luxembourg',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Amsterdam',
  'America/Montreal',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Africa/Casablanca',
  'Africa/Abidjan',
  'Africa/Tunis',
  'Indian/Reunion',
  'Asia/Tokyo',
  'Pacific/Noumea',
  'UTC',
];

const PARAMETRES_MIRRORED_STORAGE_KEYS: readonly string[] = [
  STORAGE_KEY_ELEMENT_COLOR_CRITERION,
  STORAGE_KEY_ELEMENT_FRAME_HEIGHT,
  STORAGE_KEY_VIEW_FONT_FAMILY,
  STORAGE_KEY_VIEW_FONT_SIZE,
  STORAGE_KEY_MENU_BUTTON_SCALE,
  STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE,
  STORAGE_KEY_CHECKBOX_SIZE,
  STORAGE_KEY_COLLAPSE_BUTTON_SIZE,
  STORAGE_KEY_HEADER_ROWS_VISIBILITY,
  MAIN_MENU_FAVORITES_STORAGE_KEY,
];

interface ParametresModalTransactionSnapshot {
  parametres: Parametres;
  calMonthlyZoom: number;
  calWeeklyZoom: number;
  localStorageBackup: Record<string, string | null>;
}

let isParametresModalSessionActive = false;
let parametresModalCommitted = false;
let parametresModalSnapshot: ParametresModalTransactionSnapshot | null = null;
let draftParamMenuFavoriteIds: string[] | null = null;

function detectSystemTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Brussels';
  } catch {
    return 'Europe/Brussels';
  }
}

function hydrateTimezoneDatalist(currentTz?: string): void {
  if (typeof document === 'undefined') return;
  const detected = detectSystemTimezone();
  const inp = document.getElementById('param-form-fuseau-horaire') as HTMLInputElement | null;
  if (inp) {
    inp.placeholder = `Auto système (${detected})`;
  }
  const datalist = document.getElementById('param-timezone-datalist');
  if (!datalist) return;
  const uniqueZones: string[] = [];
  const pushZone = (z: string | undefined) => {
    const trimmed = String(z || '').trim();
    if (trimmed && !uniqueZones.includes(trimmed)) uniqueZones.push(trimmed);
  };
  pushZone(detected);
  pushZone(currentTz);
  COMMON_IANA_TIMEZONES.forEach(pushZone);
  datalist.innerHTML = uniqueZones
    .map((tz) => `<option value="${escapeHtml(tz)}"></option>`)
    .join('');
}

export function syncNotificationsMuteUI(): void {
  if (typeof document === 'undefined') return;
  const actChk = document.getElementById('param-form-notifications-actives') as HTMLInputElement | null;
  const muteChk = document.getElementById('param-form-notifications-muette') as HTMLInputElement | null;
  const muteLbl = document.getElementById('param-lbl-notifications-muette');
  if (!actChk || !muteChk) return;
  const actives = Boolean(actChk.checked);
  muteChk.disabled = !actives;
  muteLbl?.classList.toggle('is-disabled', !actives);
}

function previewThemeOnDOMOnly(rawTheme: unknown): void {
  const cleanTheme = normalizeAppThemeLocal(rawTheme);
  if (typeof document === 'undefined') return;
  document.documentElement?.setAttribute('data-theme', cleanTheme);
  syncDocumentColorSchemeFromTheme(cleanTheme);
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute(
      'content',
      cleanTheme === 'leger' ? '#475569' : cleanTheme === 'clair' ? '#2563eb' : '#0b1120'
    );
  }
  document.querySelectorAll<HTMLElement>('.theme-card-option').forEach((el) => {
    el.classList.toggle('is-selected', el.dataset.themeName === cleanTheme);
  });
}

function syncParamLayoutAndSortSummaryUI(): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('param-summary-layout-and-sort');
  if (!el) return;
  const p = AppState.parametres;
  const hl = p?.header_layout;
  const customLayout = hl && !isLegacyDefaultHeaderLayout(hl);
  const l1Count = (hl?.row1?.length || 0) + (hl?.row1_right?.length || 0);
  const l2Count = (hl?.row2?.length || 0) + (hl?.row2_right?.length || 0);
  const l3Count = (hl?.row3?.length || 0) + (hl?.row3_right?.length || 0);
  const l4Count =
    (hl?.row4_left?.length || 0) + (hl?.row4_center?.length || 0) + (hl?.row4_right?.length || 0);
  const l5Count = (hl?.row5_left?.length || 0) + (hl?.row5_right?.length || 0);
  const layoutSummary = `${customLayout ? 'En-tête personnalisé' : 'En-tête standard'} (L1:${l1Count} L2:${l2Count} L3:${l3Count} L4:${l4Count} L5:${l5Count})`;

  const sortCfg = AppState.customSortConfig || p?.custom_sort_config || DEFAULT_SORT_CONFIG;
  const customSort = sortCfg && !isDefaultSortConfig(sortCfg);
  const topRule = sortCfg?.[0];
  const topSortLabel = topRule
    ? `${SORT_CRITERIA_LABELS[topRule.field] || topRule.field} ${topRule.direction === 'desc' ? '↓' : '↑'}`
    : '';
  const sortSummary = topSortLabel
    ? `${customSort ? 'Tri personnalisé' : 'Tri standard'} (${topSortLabel})`
    : customSort
      ? 'Tri personnalisé'
      : 'Tri standard';

  const manualCount = Object.keys(AppState.intraDayOrderMap || p?.intra_day_order_map || {}).length;
  const activeFavs =
    isParametresModalSessionActive && draftParamMenuFavoriteIds
      ? draftParamMenuFavoriteIds
      : parseMainMenuFavoritesParam(p?.main_menu_favorites) ?? DEFAULT_MAIN_MENU_FAVORITE_IDS;

  const parts: string[] = [
    layoutSummary,
    sortSummary,
    `${manualCount} ordre(s) manuel(s)`,
    `★ ${activeFavs.length} favori(s)`,
  ];
  el.textContent = parts.join(' · ');
}

function rollbackParametresModalSnapshot(): void {
  if (!parametresModalSnapshot) return;
  const snap = parametresModalSnapshot;
  const cb = getUiCoreCallbacks();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const liveEnabledModules = Array.isArray(AppState.parametres?.enabled_modules)
    ? [...AppState.parametres.enabled_modules]
    : undefined;
  const liveEtatsTemplateId = AppState.parametres?.etats_template_id;
  const restoredParams: Parametres = JSON.parse(JSON.stringify(snap.parametres));
  if (liveEnabledModules !== undefined) {
    restoredParams.enabled_modules = liveEnabledModules;
  }
  if (liveEtatsTemplateId !== undefined) {
    restoredParams.etats_template_id = liveEtatsTemplateId;
  } else {
    delete restoredParams.etats_template_id;
  }

  if (typeof document !== 'undefined' && document.body) {
    document.body.removeAttribute('data-preview-color-criterion');
    document.body.setAttribute(
      'data-interface-mode',
      restoredParams.interface_mode === 'succinct' ? 'succinct' : 'étendu'
    );
  }

  AppState.parametres = restoredParams;
  AppState.calMonthlyZoom = snap.calMonthlyZoom;
  AppState.calWeeklyZoom = snap.calWeeklyZoom;
  draftParamMenuFavoriteIds = null;

  applyDocumentLanguageToDOM(restoredParams.langue);
  applyTheme(restoredParams.theme, false);
  applyElementColorCriterionToDOM(restoredParams.element_color_criterion);
  applyElementFrameHeightToDOM(restoredParams.element_frame_height);
  applyViewTypographyToDOM(restoredParams.view_font_family, restoredParams.view_font_size);
  applyDisplaySizesToDOM(
    restoredParams.menu_button_scale,
    restoredParams.checkbox_size,
    restoredParams.collapse_button_size,
    restoredParams.element_badge_button_scale
  );
  if (restoredParams.header_rows_visibility && cb.normalizeHeaderRowsVisibilityLocal) {
    const normVis = cb.normalizeHeaderRowsVisibilityLocal(restoredParams.header_rows_visibility);
    cb.setCurrentHeaderRowsVisibility?.(normVis);
    cb.applyHeaderRowsVisibilityToDOM?.(normVis);
  }
  cb.applySavedCalendarZoomsToDOM?.();

  try {
    if (typeof localStorage !== 'undefined' && snap.localStorageBackup) {
      for (const [k, prevVal] of Object.entries(snap.localStorageBackup)) {
        if (prevVal === null) {
          localStorage.removeItem(k);
        } else {
          localStorage.setItem(k, prevVal);
        }
      }
    }
  } catch {
    // Ignore storage errors
  }

  win?.__refreshMainMenuFavoritesUI?.();
  updateHeaderUI();
  renderActiveView();
}

/* ==========================================================================
   ANNUAIRE DES ACTEURS (5 RÔLES)
   ========================================================================== */
export function openPersonModalFromElementActor(options: {
  selectId: string;
  mode: 'edit' | 'create';
  personId?: number | null;
  defaultRole?: string;
}): void {
  if (typeof document === 'undefined') return;
  pendingElementActorReturnContext = {
    selectId: options.selectId,
    mode: options.mode,
    personId: options.personId ?? null,
  };
  renderPersonnesTable();

  const formEl = document.getElementById('form-personne') as HTMLFormElement | null;
  formEl?.reset();
  const idInp = document.getElementById('personne-form-id') as HTMLInputElement | null;
  const prenomInp = document.getElementById('personne-form-prenom') as HTMLInputElement | null;
  const nomInp = document.getElementById('personne-form-nom') as HTMLInputElement | null;
  const entInp = document.getElementById('personne-form-entreprise') as HTMLInputElement | null;
  const roleSel = document.getElementById('personne-form-role') as HTMLSelectElement | null;
  const printPersonBtn = document.getElementById('btn-print-personne-fiche') as HTMLElement | null;

  if (options.mode === 'edit' && options.personId) {
    const pid = Number(options.personId);
    const person = (AppState.personnes || []).find((x) => x.id_personne === pid);
    if (person) {
      if (idInp) idInp.value = String(person.id_personne);
      if (prenomInp) prenomInp.value = person.prenom || '';
      if (nomInp) nomInp.value = person.nom || '';
      if (entInp) entInp.value = person.entreprise || '';
      if (roleSel) roleSel.value = person.role || options.defaultRole || 'Responsable';
      setPersonMediaEditorList(normalizeMediaListLocal(person.medias, person.photo));
      if (printPersonBtn) printPersonBtn.style.display = 'inline-flex';
    } else {
      if (idInp) idInp.value = '';
      if (roleSel) roleSel.value = options.defaultRole || 'Responsable';
      setPersonMediaEditorList([]);
      if (printPersonBtn) printPersonBtn.style.display = 'none';
    }
  } else {
    if (idInp) idInp.value = '';
    if (roleSel) roleSel.value = options.defaultRole || 'Responsable';
    setPersonMediaEditorList([]);
    if (printPersonBtn) printPersonBtn.style.display = 'none';
  }

  openModal('modal-personnes');
  setTimeout(() => {
    prenomInp?.focus();
  }, 40);
}
export function renderPersonnesTable(): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const tbody = document.getElementById('personnes-table-body');
  if (!tbody) return;

  tbody.innerHTML = AppState.personnes
    .map((p) => {
      const medias = normalizeMediaListLocal(p.medias, p.photo);
      const primaryPhoto = getPrimaryPhotoFromMediasLocal(medias, p.photo);
      const initials =
        `${(p.prenom || '').charAt(0)}${(p.nom || '').charAt(0)}`.toUpperCase() || '#';
      const countBadge =
        medias.length > 1
          ? `<span style="font-size: 9px; font-weight: 800; color: var(--color-primary); margin-left: 2px;">+${medias.length - 1}</span>`
          : '';
      let avatarHtml = `<span class="person-avatar-thumb" aria-hidden="true">${escapeHtml(initials)}</span>`;
      if (primaryPhoto) {
        avatarHtml = `<button type="button" class="clickable-media-thumb person-media-open-btn" data-person-id="${p.id_personne}" title="Agrandir les médias (${medias.length})" style="background: transparent; border: none; padding: 0; display: inline-flex; align-items: center;">
          <img src="${escapeHtml(primaryPhoto)}" alt="${escapeHtml(p.prenom || '')}" class="person-avatar-thumb" />${countBadge}
        </button>`;
      } else if (medias.length > 0) {
        avatarHtml = `<button type="button" class="clickable-media-thumb person-media-open-btn" data-person-id="${p.id_personne}" title="Lire la vidéo (${medias.length})" style="background: transparent; border: none; padding: 0; display: inline-flex; align-items: center;">
          <span class="person-avatar-thumb">🎥</span>${countBadge}
        </button>`;
      }
      return `
        <tr style="border-bottom: 1px solid var(--color-border);">
          <td style="padding: 4px;">#${p.id_personne}</td>
          <td style="padding: 4px;">${avatarHtml}</td>
          <td style="padding: 4px;"><strong>${escapeHtml(p.prenom)} ${escapeHtml(p.nom || '')}</strong></td>
          <td style="padding: 4px;">${escapeHtml(p.entreprise || '')}</td>
          <td style="padding: 4px;">${escapeHtml(p.role || '')}</td>
          <td style="padding: 4px; text-align: right; display: flex; gap: 4px; justify-content: flex-end;">
            <button type="button" class="btn btn-secondary btn-sm btn-edit-p" data-id="${p.id_personne}" title="Éditer l'acteur" aria-label="Éditer l'acteur ${escapeHtml(p.prenom)} ${escapeHtml(p.nom || '')}">${clayIconSvg('5B')}</button>
            <button type="button" class="btn btn-secondary btn-sm btn-delete-p btn-trash-icon" data-id="${p.id_personne}" title="Supprimer l'acteur" aria-label="Supprimer l'acteur">${TRASH_ICON_SVG_HTML}</button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll<HTMLButtonElement>('.person-media-open-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pid = Number(btn.dataset.personId);
      const p = AppState.personnes.find((x) => x.id_personne === pid);
      if (!p) return;
      const medias = normalizeMediaListLocal(p.medias, p.photo);
      if (medias.length > 0) {
        openMediaViewerModal(medias, 0, formatPersonName(p));
      }
    });
  });

  tbody.querySelectorAll<HTMLButtonElement>('.btn-edit-p').forEach((el) => {
    el.addEventListener('click', (e) => {
      const target = e.currentTarget as HTMLElement | null;
      const pid = Number(target?.dataset?.id);
      const p = AppState.personnes.find((x) => x.id_personne === pid);
      if (!p) return;
      const idInp = document.getElementById('personne-form-id') as HTMLInputElement | null;
      const prenomInp = document.getElementById('personne-form-prenom') as HTMLInputElement | null;
      const nomInp = document.getElementById('personne-form-nom') as HTMLInputElement | null;
      const entInp = document.getElementById('personne-form-entreprise') as HTMLInputElement | null;
      const roleSel = document.getElementById('personne-form-role') as HTMLSelectElement | null;
      if (idInp) idInp.value = String(p.id_personne);
      if (prenomInp) prenomInp.value = p.prenom || '';
      if (nomInp) nomInp.value = p.nom || '';
      if (entInp) entInp.value = p.entreprise || '';
      if (roleSel) roleSel.value = p.role || 'Responsable';
      setPersonMediaEditorList(normalizeMediaListLocal(p.medias, p.photo));
      const printPersonBtn = document.getElementById('btn-print-personne-fiche') as HTMLElement | null;
      if (printPersonBtn) printPersonBtn.style.display = 'inline-flex';
      notifyPersonModalOpenedForDraft();
    });
  });

  tbody.querySelectorAll<HTMLButtonElement>('.btn-delete-p').forEach((el) => {
    el.addEventListener('click', (e) => {
      const target = e.currentTarget as HTMLElement | null;
      const pid = Number(target?.dataset?.id);
      const p = AppState.personnes.find((x) => x.id_personne === pid);
      if (!p) return;
      if ((AppState.personnes || []).length <= 1) {
        showToast(
          'Impossible de supprimer le dernier acteur de l’agenda : chaque élément doit conserver un responsable.',
          'warning'
        );
        return;
      }
      const pName = formatPersonName(p);
      const respCount = AppState.elements.filter(
        (t) => !t.isVirtualRecurrence && t.id_responsable === pid
      ).length;
      const otherRoleCount = AppState.elements.filter(
        (t) =>
          !t.isVirtualRecurrence &&
          (t.id_demandeur === pid ||
            t.id_executant === pid ||
            t.id_fournisseur === pid ||
            t.id_sous_traitant === pid)
      ).length;
      const fallbackActor = AppState.personnes.find((x) => x.id_personne !== pid);
      const fallbackName = fallbackActor ? formatPersonName(fallbackActor) : 'l’acteur principal';
      const details: string[] = [];
      if (respCount > 0) details.push(`${respCount} élément(s) réaffecté(s) à "${fallbackName}"`);
      if (otherRoleCount > 0) details.push(`${otherRoleCount} rôle(s) secondaire(s) nettoyé(s)`);
      const refWarn = details.length > 0 ? ` Attention : ${details.join(' et ')}.` : '';

      openConfirmDeleteModal(`Êtes-vous sûr de vouloir supprimer l'acteur "${pName}" ?${refWarn}`, () => {
        let summarySuffix = '';
        const delPersonFn =
          win?.AgendaLogic?.deletePersonneWithReassignment || deletePersonneWithReassignment;
        if (delPersonFn) {
          const res = delPersonFn(AppState.personnes, AppState.elements, pid);
          if (!res.ok) {
            showToast(
              'Impossible de supprimer le dernier acteur de l’agenda : chaque élément doit conserver un responsable.',
              'warning'
            );
            return;
          }
          AppState.personnes = res.personnes;
          AppState.elements = sortElements(res.elements);
          if (res.reassignedResponsibleCount > 0) {
            const fb = AppState.personnes.find((x) => x.id_personne === res.fallbackPersonId);
            summarySuffix = ` (${res.reassignedResponsibleCount} élément(s) réaffecté(s)${fb ? ` à ${formatPersonName(fb)}` : ''})`;
          }
        } else {
          const remaining = AppState.personnes.filter((x) => x.id_personne !== pid);
          const fallbackId = remaining[0]?.id_personne || 1;
          AppState.personnes = remaining;
          AppState.elements = sortElements(
            AppState.elements.map((t) => ({
              ...t,
              id_responsable: t.id_responsable === pid ? fallbackId : t.id_responsable,
              id_demandeur: t.id_demandeur === pid ? null : t.id_demandeur ?? null,
              id_executant: t.id_executant === pid ? null : t.id_executant ?? null,
              id_fournisseur: t.id_fournisseur === pid ? null : t.id_fournisseur ?? null,
              id_sous_traitant: t.id_sous_traitant === pid ? null : t.id_sous_traitant ?? null,
            }))
          );
        }
        if (Array.isArray(AppState.multiCriteriaFilter?.personnes)) {
          AppState.multiCriteriaFilter.personnes = AppState.multiCriteriaFilter.personnes.filter(
            (id) => String(id) !== String(pid)
          );
        }
        if (Number(AppState.filterPersonId) === pid) {
          AppState.filterPersonId = null;
        }
        win?.OfflineDB?.recordDeletedPersonIds?.(AppState.activeAgendaId, [pid]);
        syncRefTablesAndElements();
        void saveStateToStorage();
        refreshDynamicRefControls();
        if (document.querySelector('#modal-element.is-open')) {
          refreshElementFormActorSelectsPreservingValues();
        }
        renderPersonnesTable();
        renderActiveView();
        updateCounters();
        showToast(`Acteur "${pName}" supprimé avec succès.${summarySuffix}`, 'info');
      });
    });
  });
  refreshMultiCriteriaFilterUI();
}

export function handlePersonneFormSubmit(e: Event): void {
  e.preventDefault();
  if (typeof document === 'undefined') return;
  const idInp = document.getElementById('personne-form-id') as HTMLInputElement | null;
  const prenomInp = document.getElementById('personne-form-prenom') as HTMLInputElement | null;
  const nomInp = document.getElementById('personne-form-nom') as HTMLInputElement | null;
  const entInp = document.getElementById('personne-form-entreprise') as HTMLInputElement | null;
  const roleSel = document.getElementById('personne-form-role') as HTMLSelectElement | null;
  const photoInp = document.getElementById('personne-form-photo') as HTMLInputElement | null;

  const idVal = idInp?.value || '';
  const medias = normalizeMediaListLocal(getPersonFormMedias(), photoInp?.value);
  const primaryPhoto = getPrimaryPhotoFromMediasLocal(medias);
  const pData = {
    prenom: prenomInp?.value?.trim() || '',
    nom: nomInp?.value?.trim() || '',
    entreprise: entInp?.value?.trim() || '',
    role: roleSel?.value || 'Responsable',
    photo: primaryPhoto,
    medias,
    type_acteur: 2 as const,
  };

  let savedPersonId: number | null = null;
  if (idVal) {
    const id = Number(idVal);
    const idx = AppState.personnes.findIndex((x) => x.id_personne === id);
    if (idx !== -1) {
      AppState.personnes[idx] = { ...AppState.personnes[idx], ...pData };
      savedPersonId = id;
      showToast(`Acteur #${id} mis à jour.`, 'success');
    }
  } else {
    const maxId = Math.max(...AppState.personnes.map((p) => p.id_personne || 0), 0);
    const newId = maxId + 1;
    AppState.personnes.push({ id_personne: newId, ...pData });
    savedPersonId = newId;
    showToast('Nouvel acteur ajouté.', 'success');
  }

  void saveStateToStorage();
  refreshDynamicRefControls();
  const formEl = document.getElementById('form-personne') as HTMLFormElement | null;
  formEl?.reset();
  if (idInp) idInp.value = '';
  setPersonMediaEditorList([]);
  const printPersonBtn = document.getElementById('btn-print-personne-fiche') as HTMLElement | null;
  if (printPersonBtn) printPersonBtn.style.display = 'none';
  clearPersonFormDraftOnCloseOrSubmit(true);
  renderPersonnesTable();
  renderActiveView();

  if (document.querySelector('#modal-element.is-open')) {
    const returnCtx = pendingElementActorReturnContext;
    refreshElementFormActorSelectsPreservingValues(
      returnCtx && savedPersonId
        ? { selectId: returnCtx.selectId, personId: savedPersonId }
        : undefined
    );
    if (returnCtx) {
      pendingElementActorReturnContext = null;
      closeModal('modal-personnes');
      const targetSelect = document.getElementById(returnCtx.selectId) as HTMLElement | null;
      setTimeout(() => targetSelect?.focus(), 30);
    }
  }
}

/* ==========================================================================
   MODALE TRI PERSONNALISÉ
   ========================================================================== */
export function renderCustomSortRulesList(): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('custom-sort-rules-list');
  if (!container) return;
  container.innerHTML = draftCustomSortRules
    .map((rule, idx) => {
      let ascLabel = 'Croissant (↑)';
      let descLabel = 'Décroissant (↓)';
      if (rule.field === 'priorite') {
        ascLabel = 'Ordre inverse (N→1 ↑)';
        descLabel = 'Ordre des Paramètres (1→N ↓)';
      } else if (rule.field === 'statut' || rule.field === 'categorie') {
        ascLabel = 'Ordre des Paramètres (1→N ↑)';
        descLabel = 'Ordre inverse (N→1 ↓)';
      } else if (rule.field === 'periodicite_unite_frequence') {
        ascLabel = 'Unité croissante, fréquence décroissante (↑)';
        descLabel = 'Ordre inversé (↓)';
      }
      return `
      <div class="sort-rule-item" data-sort-field="${escapeHtml(rule.field)}" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface-hover);">
        <div style="display: flex; align-items: center; gap: 8px; flex: 1;">
          <span style="font-size: 11px; font-weight: 700; color: var(--color-primary); min-width: 20px;">#${idx + 1}</span>
          <strong style="font-size: 12px; color: var(--color-text);">${escapeHtml(SORT_CRITERIA_LABELS[rule.field] || rule.field)}</strong>
        </div>
        <div style="display: flex; align-items: center; gap: 6px;">
          <select class="form-select sort-rule-dir" data-idx="${idx}" style="font-size: 11px; padding: 2px 6px;">
            <option value="asc" ${rule.direction === 'asc' ? 'selected' : ''}>${ascLabel}</option>
            <option value="desc" ${rule.direction === 'desc' ? 'selected' : ''}>${descLabel}</option>
          </select>
          <button type="button" class="btn btn-secondary btn-sm sort-rule-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} title="Monter ce critère" aria-label="Monter le critère ${escapeHtml(SORT_CRITERIA_LABELS[rule.field] || rule.field)}">${clayIconSvg('35B')}</button>
          <button type="button" class="btn btn-secondary btn-sm sort-rule-down" data-idx="${idx}" ${idx === draftCustomSortRules.length - 1 ? 'disabled' : ''} title="Descendre ce critère" aria-label="Descendre le critère ${escapeHtml(SORT_CRITERIA_LABELS[rule.field] || rule.field)}">${clayIconSvg('36B')}</button>
        </div>
      </div>
    `;
    })
    .join('');

  container.querySelectorAll<HTMLSelectElement>('.sort-rule-dir').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      const target = e.target as HTMLSelectElement;
      const idx = Number(target.dataset.idx);
      if (draftCustomSortRules[idx]) {
        draftCustomSortRules[idx].direction = target.value === 'desc' ? 'desc' : 'asc';
      }
    });
  });
  container.querySelectorAll<HTMLButtonElement>('.sort-rule-up').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      if (idx > 0) {
        const [item] = draftCustomSortRules.splice(idx, 1);
        draftCustomSortRules.splice(idx - 1, 0, item);
        renderCustomSortRulesList();
      }
    });
  });
  container.querySelectorAll<HTMLButtonElement>('.sort-rule-down').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      if (idx < draftCustomSortRules.length - 1) {
        const [item] = draftCustomSortRules.splice(idx, 1);
        draftCustomSortRules.splice(idx + 1, 0, item);
        renderCustomSortRulesList();
      }
    });
  });
}

export function openCustomSortModal(): void {
  const base =
    AppState.customSortConfig && AppState.customSortConfig.length > 0
      ? AppState.customSortConfig
      : DEFAULT_SORT_CONFIG;
  const seen = new Set<string>();
  draftCustomSortRules = [];
  base.forEach((r) => {
    if (SORT_CRITERIA_LABELS[r.field] && !seen.has(r.field)) {
      draftCustomSortRules.push({ ...r });
      seen.add(r.field);
    }
  });
  Object.keys(SORT_CRITERIA_LABELS).forEach((f) => {
    if (!seen.has(f)) {
      draftCustomSortRules.push({
        field: f as SortCriterionField,
        direction: f === 'priorite' ? 'desc' : 'asc',
      });
    }
  });
  renderCustomSortRulesList();
  openModal('modal-custom-sort');
}

/* ==========================================================================
   PARAMÈTRES, JOURS OUVRÉS & TABLES DE RÉFÉRENCE DYNAMIQUES
   ========================================================================== */
export function syncBusinessDaysModalUI(): void {
  if (typeof document === 'undefined') return;
  const autoEl = document.getElementById('param-form-jours-ouvres-auto') as HTMLInputElement | null;
  const listEl = document.getElementById('param-form-jours-non-travailles');
  if (!autoEl || !listEl) return;
  const enabled = autoEl.checked;
  listEl.classList.toggle('is-disabled', !enabled);
  listEl.querySelectorAll<HTMLElement>('.nwd-option').forEach((lbl) => {
    const cb = lbl.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!cb) return;
    cb.disabled = !enabled;
    lbl.classList.toggle('is-selected', cb.checked);
  });
}

export function renderParamRefTablesManager(): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const container = document.getElementById('param-ref-tables-manager');
  if (!container) return;
  syncRefTablesAndElements();
  const refs = AppState.refTables || createDefaultRefTablesLocal();
  const tabDefs: Array<{
    kind: ReferenceTableKind;
    label: string;
    addPlaceholder: string;
    defaultColor: string;
  }> = [
    {
      kind: 'priorites',
      label: '⚡ Priorités',
      addPlaceholder: 'Nouvelle priorité (ex: Critique Client)...',
      defaultColor: '#2563eb',
    },
    {
      kind: 'statuts',
      label: '📌 Statuts',
      addPlaceholder: 'Nouveau statut (ex: En validation)...',
      defaultColor: '#0284c7',
    },
    {
      kind: 'categories',
      label: '🏷️ Catégories',
      addPlaceholder: 'Nouvelle catégorie (ex: Client VIP)...',
      defaultColor: '#10b981',
    },
  ];
  const currentMenuFavIds = normalizeMainMenuFavoriteIds(
    (isParametresModalSessionActive && draftParamMenuFavoriteIds
      ? draftParamMenuFavoriteIds
      : parseMainMenuFavoritesParam(AppState.parametres?.main_menu_favorites)) ??
      DEFAULT_MAIN_MENU_FAVORITE_IDS,
    false
  );

  if (activeParamRefTab !== 'favoris_menu' && !tabDefs.some((t) => t.kind === activeParamRefTab)) {
    activeParamRefTab = 'priorites';
  }

  const tabsHtml =
    tabDefs
      .map((td) => {
        const cnt = Array.isArray(refs[td.kind]) ? refs[td.kind].length : 0;
        const isActive = td.kind === activeParamRefTab;
        return `<button type="button" class="param-ref-tab-btn ${isActive ? 'is-active' : ''}" data-ref-tab="${td.kind}" aria-pressed="${isActive ? 'true' : 'false'}">${td.label} (${cnt})</button>`;
      })
      .join('') +
    `<button type="button" class="param-ref-tab-btn ${activeParamRefTab === 'favoris_menu' ? 'is-active' : ''}" data-ref-tab="favoris_menu" aria-pressed="${activeParamRefTab === 'favoris_menu' ? 'true' : 'false'}">★ Favoris du Menu (${currentMenuFavIds.length})</button>`;

  const etatsModuleEnabled = isEtatsModuleEnabledLocal();
  const modulesBarHtml = `
    <div class="param-modules-actions-bar" id="param-modules-actions-bar" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--color-border);">
      <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
        ${
          etatsModuleEnabled
            ? `<button type="button" class="btn btn-primary btn-sm" id="btn-param-open-etats" title="Gérer les États personnalisés de l'agenda actif">🏷️ Gérer les États personnalisés…</button>`
            : ''
        }
        <button type="button" class="btn btn-secondary btn-sm" id="btn-param-open-modules" title="Activer ou désactiver les modules de l'agenda actif">🧩 Sélection de modules…</button>
      </div>
      <span style="font-size: 11px; color: var(--color-text-muted);">
        ${
          etatsModuleEnabled
            ? 'Module « États personnalisés » actif sur cet agenda.'
            : 'Statuts système verrouillés · Activez « États personnalisés » pour des libellés libres.'
        }
      </span>
    </div>
  `;

  const bindParamModulesBarEvents = () => {
    document.getElementById('btn-param-open-etats')?.addEventListener('click', () => {
      openEtatsManagerModal({ returnToParametres: true });
    });
    document.getElementById('btn-param-open-modules')?.addEventListener('click', () => {
      openModulesSelectionModal({ returnToParametres: true });
    });
  };

  if (activeParamRefTab === 'favoris_menu') {
    const catalog = win?.AgendaLogic?.MAIN_MENU_FAVORITE_CATALOG || MAIN_MENU_FAVORITE_CATALOG;
    const favSet = new Set(currentMenuFavIds);
    const catalogById = new Map<string, (typeof MAIN_MENU_FAVORITE_CATALOG)[number]>();
    for (const entry of catalog) {
      catalogById.set(entry.id, entry);
    }

    const orderedEntries: Array<{
      entry: (typeof MAIN_MENU_FAVORITE_CATALOG)[number];
      checked: boolean;
      favIndex: number;
    }> = [];
    currentMenuFavIds.forEach((favId, idx) => {
      const found = catalogById.get(favId);
      if (found) {
        orderedEntries.push({ entry: found, checked: true, favIndex: idx });
      }
    });
    for (const entry of catalog) {
      if (!favSet.has(entry.id)) {
        orderedEntries.push({ entry, checked: false, favIndex: -1 });
      }
    }

    const isDefaultFavs =
      JSON.stringify(currentMenuFavIds) === JSON.stringify(DEFAULT_MAIN_MENU_FAVORITE_IDS);

    const favRowsHtml = orderedEntries
      .map(({ entry, checked, favIndex }) => {
        return `
          <div class="param-menu-fav-row ${checked ? 'is-fav-checked' : ''}" data-menu-fav-row="${escapeHtml(entry.id)}" ${checked ? 'draggable="true"' : ''}>
            ${checked ? `<span class="param-ref-drag-handle" data-menu-fav-drag="${escapeHtml(entry.id)}" title="Glisser-déposer pour changer la position de « ${escapeHtml(entry.label)} »" aria-hidden="true">⋮⋮</span>` : `<span class="param-ref-drag-handle" aria-hidden="true"></span>`}
            <label class="param-menu-fav-label">
              <input type="checkbox" class="param-menu-fav-checkbox" data-menu-fav-id="${escapeHtml(entry.id)}" ${checked ? 'checked' : ''} aria-label="Afficher ${escapeHtml(entry.label)} dans les favoris du Menu Principal" />
              <span class="param-menu-fav-title">${entry.id === 'menu-purge-trash' ? TRASH_ICON_SVG_HTML : clayIconSvg(MENU_FAV_CLAY_ICON_BY_ID[entry.id] || '45B', { size: 18 })} ${escapeHtml(entry.label)}</span>
            </label>
            <span class="param-menu-fav-section">${escapeHtml(entry.sectionLabel)}</span>
            ${
              checked
                ? `<span class="param-menu-fav-rank" title="Position dans Accès rapide">#${favIndex + 1}</span>
                   <span class="param-menu-fav-order-btns">
                     <button type="button" class="btn btn-secondary btn-sm btn-move-menu-fav btn-move-menu-fav-up" data-menu-fav-id="${escapeHtml(entry.id)}" ${favIndex === 0 ? 'disabled' : ''} title="Monter « ${escapeHtml(entry.label)} » dans les favoris" aria-label="Monter ${escapeHtml(entry.label)}">${clayIconSvg('35B', { size: 15 })}</button>
                     <button type="button" class="btn btn-secondary btn-sm btn-move-menu-fav btn-move-menu-fav-down" data-menu-fav-id="${escapeHtml(entry.id)}" ${favIndex === currentMenuFavIds.length - 1 ? 'disabled' : ''} title="Descendre « ${escapeHtml(entry.label)} » dans les favoris" aria-label="Descendre ${escapeHtml(entry.label)}">${clayIconSvg('36B', { size: 15 })}</button>
                   </span>`
                : `<span class="param-menu-fav-rank" style="color: var(--color-text-muted);">—</span>`
            }
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="param-ref-tabs" role="tablist" aria-label="Tables de référence et favoris du menu">
        ${tabsHtml}
      </div>
      <div class="param-ref-toolbar">
        <span class="param-ref-order-badge is-custom" id="param-menu-fav-status">
          ★ ${currentMenuFavIds.length} commande${currentMenuFavIds.length > 1 ? 's' : ''} épinglée${currentMenuFavIds.length > 1 ? 's' : ''} dans « Accès rapide » (chargée${currentMenuFavIds.length > 1 ? 's' : ''} à l'ouverture de cet agenda)
        </span>
        <div class="param-ref-toolbar-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-param-menu-favorites" ${isDefaultFavs ? 'disabled' : ''} title="Rétablir la sélection et l'ordre par défaut des favoris du Menu Principal">${clayIconSvg('41B', { size: 16 })} Favoris par défaut</button>
        </div>
      </div>
      <div class="param-ref-list" id="param-menu-favorites-list">
        ${favRowsHtml}
      </div>
      ${modulesBarHtml}
    `;
    bindParamModulesBarEvents();

    container.querySelectorAll<HTMLButtonElement>('.param-ref-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeParamRefTab = (btn.dataset.refTab as ParamManagerTabId) || 'priorites';
        pendingRefDeleteId = null;
        renderParamRefTablesManager();
      });
    });

    const persistMenuFavoritesFromParamTab = (nextIds: string[]) => {
      const normalized = normalizeMainMenuFavoriteIds(nextIds, false);
      if (isParametresModalSessionActive) {
        draftParamMenuFavoriteIds = normalized.slice();
        syncParamLayoutAndSortSummaryUI();
      } else {
        AppState.parametres.main_menu_favorites = normalized.slice();
        win?.__refreshMainMenuFavoritesUI?.();
        try {
          localStorage.setItem(MAIN_MENU_FAVORITES_STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // Ignore
        }
        void saveStateToStorage();
      }
      renderParamRefTablesManager();
    };

    container.querySelectorAll<HTMLInputElement>('.param-menu-fav-checkbox').forEach((cb) => {
      cb.addEventListener('change', () => {
        const itemId = cb.dataset.menuFavId || '';
        if (!itemId) return;
        const toggleFn = win?.AgendaLogic?.toggleMainMenuFavoriteId || toggleMainMenuFavoriteId;
        const nextIds = toggleFn(currentMenuFavIds, itemId);
        persistMenuFavoritesFromParamTab(nextIds);
      });
    });

    container.querySelectorAll<HTMLButtonElement>('.btn-move-menu-fav-up').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.dataset.menuFavId || '';
        const idx = currentMenuFavIds.indexOf(itemId);
        if (idx > 0) {
          const reorderFn =
            win?.AgendaLogic?.reorderMainMenuFavoriteIds || reorderMainMenuFavoriteIds;
          persistMenuFavoritesFromParamTab(
            reorderFn(currentMenuFavIds, itemId, currentMenuFavIds[idx - 1], 'before')
          );
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>('.btn-move-menu-fav-down').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.dataset.menuFavId || '';
        const idx = currentMenuFavIds.indexOf(itemId);
        if (idx >= 0 && idx < currentMenuFavIds.length - 1) {
          const reorderFn =
            win?.AgendaLogic?.reorderMainMenuFavoriteIds || reorderMainMenuFavoriteIds;
          persistMenuFavoritesFromParamTab(
            reorderFn(currentMenuFavIds, itemId, currentMenuFavIds[idx + 1], 'after')
          );
        }
      });
    });

    document.getElementById('btn-reset-param-menu-favorites')?.addEventListener('click', () => {
      persistMenuFavoritesFromParamTab([...DEFAULT_MAIN_MENU_FAVORITE_IDS]);
      showToast('Favoris par défaut du Menu Principal rétablis pour cet agenda.', 'success');
    });

    let draggedFavId: string | null = null;
    const clearMenuFavDragHighlights = () => {
      container.querySelectorAll('.param-menu-fav-row').forEach((el) => {
        el.classList.remove('is-dragging', 'drag-over-before', 'drag-over-after');
      });
    };

    container
      .querySelectorAll<HTMLElement>('.param-menu-fav-row.is-fav-checked')
      .forEach((rowEl) => {
        rowEl.addEventListener('dragstart', (ev) => {
          const tgt = ev.target as HTMLElement | null;
          if (tgt?.closest?.('input, button')) {
            ev.preventDefault();
            return;
          }
          const fid = rowEl.dataset.menuFavRow || '';
          if (!fid) {
            ev.preventDefault();
            return;
          }
          draggedFavId = fid;
          rowEl.classList.add('is-dragging');
          if (ev.dataTransfer) {
            ev.dataTransfer.effectAllowed = 'move';
            try {
              ev.dataTransfer.setData('text/plain', fid);
            } catch {
              // Ignore
            }
          }
        });

        rowEl.addEventListener('dragover', (ev) => {
          if (!draggedFavId) return;
          const targetId = rowEl.dataset.menuFavRow || '';
          if (!targetId || targetId === draggedFavId) return;
          ev.preventDefault();
          const rect = rowEl.getBoundingClientRect();
          const isAfter = ev.clientY > rect.top + rect.height / 2;
          container.querySelectorAll('.param-menu-fav-row').forEach((other) => {
            if (other !== rowEl) {
              other.classList.remove('drag-over-before', 'drag-over-after');
            }
          });
          rowEl.classList.toggle('drag-over-before', !isAfter);
          rowEl.classList.toggle('drag-over-after', isAfter);
        });

        rowEl.addEventListener('drop', (ev) => {
          if (!draggedFavId) return;
          ev.preventDefault();
          const targetId = rowEl.dataset.menuFavRow || '';
          const sourceId = draggedFavId;
          const rect = rowEl.getBoundingClientRect();
          const pos: 'before' | 'after' =
            ev.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
          draggedFavId = null;
          clearMenuFavDragHighlights();
          if (sourceId && targetId && sourceId !== targetId) {
            const reorderFn =
              win?.AgendaLogic?.reorderMainMenuFavoriteIds || reorderMainMenuFavoriteIds;
            persistMenuFavoritesFromParamTab(reorderFn(currentMenuFavIds, sourceId, targetId, pos));
          }
        });

        rowEl.addEventListener('dragend', () => {
          draggedFavId = null;
          clearMenuFavDragHighlights();
        });
      });

    return;
  }

  const activeRefKind: ReferenceTableKind = activeParamRefTab;
  const currentDef = tabDefs.find((t) => t.kind === activeRefKind) || tabDefs[0];
  const list: ReferenceTableItem[] = Array.isArray(refs[activeRefKind])
    ? refs[activeRefKind]
    : [];

  const isListCustomOrdered = (arr: ReferenceTableItem[] | undefined): boolean => {
    const fn = win?.AgendaLogic?.isRefTableCustomOrdered || isRefTableCustomOrdered;
    if (fn) return fn(arr || []);
    return Array.isArray(arr) && arr.some((it) => it && it.customOrder === true);
  };
  const currentIsCustomOrdered = isListCustomOrdered(list);
  const anyTableCustomOrdered = tabDefs.some((td) => isListCustomOrdered(refs[td.kind]));

  const countUsage = (item: ReferenceTableItem): number => {
    const fn = win?.AgendaLogic?.countElementsUsingRefItem || countElementsUsingRefItem;
    if (fn) {
      return fn(AppState.elements, activeRefKind, item.id, item.nom);
    }
    return 0;
  };

  const renderRefColorPickerControlHtml = (
    targetKey: string,
    rawHex: string | undefined,
    labelName: string,
    isNewRow: boolean
  ): string => {
    const safeHex = normalizeHexColor(rawHex, isNewRow ? currentDef.defaultColor : '#64748b');
    const swatchesHtml = REF_TABLE_EXTENDED_SWATCHES.map((sw) => {
      const isSelected = sw.hex.toLowerCase() === safeHex.toLowerCase();
      return `<button type="button" class="ref-color-swatch-btn ${isSelected ? 'is-selected' : ''}" data-ref-swatch-target="${escapeHtml(targetKey)}" data-swatch-hex="${escapeHtml(sw.hex)}" style="background-color: ${escapeHtml(sw.hex)};" title="${escapeHtml(sw.label)} (${escapeHtml(sw.hex.toUpperCase())})" aria-label="${escapeHtml(sw.label)} ${escapeHtml(sw.hex.toUpperCase())}"></button>`;
    }).join('');

    return `
      <div class="ref-color-picker-group" data-ref-color-group="${escapeHtml(targetKey)}">
        <input type="color" ${isNewRow ? 'id="param-ref-new-color" class="param-ref-color"' : `class="param-ref-color ref-edit-color" data-ref-id="${escapeHtml(targetKey)}"`} value="${escapeHtml(safeHex)}" title="Sélecteur de couleur système (${escapeHtml(labelName)})" aria-label="Couleur de ${escapeHtml(labelName)}">
        <input type="text" ${isNewRow ? 'id="param-ref-new-color-hex" class="form-input param-ref-hex-input"' : `class="form-input param-ref-hex-input ref-edit-color-hex" data-ref-id="${escapeHtml(targetKey)}"`} value="${escapeHtml(safeHex.toUpperCase())}" maxlength="7" spellcheck="false" autocomplete="off" placeholder="#RRGGBB" title="Code hexadécimal #RRGGBB (${escapeHtml(labelName)})" aria-label="Code hexadécimal de ${escapeHtml(labelName)}">
        <button type="button" class="btn btn-secondary btn-sm btn-ref-palette-toggle" data-ref-palette-toggle="${escapeHtml(targetKey)}" aria-expanded="false" title="Ouvrir le nuancier élargi en 1 clic (${escapeHtml(labelName)})" aria-label="Nuancier de couleurs pour ${escapeHtml(labelName)}">${clayIconSvg('58B', { size: 18 })}</button>
        <div class="ref-color-palette-popover" data-ref-palette-popover="${escapeHtml(targetKey)}" role="region" aria-label="Nuancier élargi pour ${escapeHtml(labelName)}" hidden>
          <div class="ref-color-palette-topbar">
            <span class="ref-color-palette-title">🎨 Nuancier élargi (1 clic)</span>
            <button type="button" class="popover-close-btn" data-close-ref-palette="${escapeHtml(targetKey)}" title="Fermer" aria-label="Fermer">${clayIconSvg('44B', { size: 18 })}</button>
          </div>
          <div class="ref-color-swatches-grid">
            ${swatchesHtml}
          </div>
          <div class="ref-color-palette-footer">
            <button type="button" class="btn btn-secondary btn-sm btn-ref-open-native-color" data-ref-native-color="${escapeHtml(targetKey)}" title="Ouvrir le sélecteur de couleur système complet">${clayIconSvg('58B')} Sélecteur système complet…</button>
          </div>
        </div>
      </div>
    `;
  };

  const rowsHtml =
    list.length === 0
      ? `<div style="font-size: 12px; color: var(--color-text-muted); padding: 8px; text-align: center;">Aucun élément dans cette table. Ajoutez-en un ci-dessous.</div>`
      : list
          .map((item, idx) => {
            const usedCount = countUsage(item);
            const lockedStatusSpec =
              activeRefKind === 'statuts' ? getSystemLockedStatusSpec(item) : null;
            const isLockedSystemStatus = Boolean(lockedStatusSpec);
            const displayNom = lockedStatusSpec ? lockedStatusSpec.nom : item.nom;
            const isLastProtected = activeRefKind !== 'categories' && list.length <= 1;
            const isReassignOpen = !isLockedSystemStatus && pendingRefDeleteId === item.id;
            const remainingItems = list.filter((other) => other.id !== item.id);
            const reassignOptionsHtml = [
              ...(activeRefKind === 'categories'
                ? [`<option value="">(Aucune catégorie / Mettre à null)</option>`]
                : []),
              ...remainingItems.map(
                (other) => `<option value="${escapeHtml(other.id)}">${escapeHtml(other.nom)}</option>`
              ),
            ].join('');

            const labelControlHtml = isLockedSystemStatus
              ? `<div class="param-ref-name-locked" data-locked-system-statut="${escapeHtml(item.id)}" style="flex: 1 1 130px; min-width: 110px; display: inline-flex; align-items: center; gap: 8px; padding: 4px 8px;">
                  <span class="param-ref-locked-label" style="font-size: 12.5px; font-weight: 700; color: var(--color-text);">${escapeHtml(displayNom)}</span>
                  <span class="param-ref-system-badge" style="font-size: 10.5px; font-weight: 600; color: var(--color-text-muted); border: 1px solid var(--color-border); border-radius: 999px; padding: 1px 7px; white-space: nowrap;">Système</span>
                </div>`
              : `<input type="text" class="form-input param-ref-name-input ref-edit-name" data-ref-id="${escapeHtml(item.id)}" value="${escapeHtml(item.nom)}" maxlength="80" aria-label="Libellé de ${escapeHtml(item.nom)}">`;

            const deleteBtnHtml = isLockedSystemStatus
              ? ''
              : `<button type="button" class="btn btn-secondary btn-sm btn-delete-ref-item btn-trash-icon" data-ref-id="${escapeHtml(item.id)}" ${isLastProtected ? 'disabled title="Au moins un élément doit être conservé dans cette table."' : `title="Supprimer « ${escapeHtml(item.nom)} »"`} aria-label="Supprimer ${escapeHtml(item.nom)}">${TRASH_ICON_SVG_HTML}</button>`;

            return `
              <div class="param-ref-row-wrap" data-ref-id="${escapeHtml(item.id)}" draggable="true">
                <div class="param-ref-row">
                  <span class="param-ref-drag-handle" data-ref-drag-handle="${escapeHtml(item.id)}" title="Glisser-déposer pour classer « ${escapeHtml(displayNom)} »" aria-hidden="true">⋮⋮</span>
                  ${renderRefColorPickerControlHtml(item.id, item.couleur, displayNom, false)}
                  ${labelControlHtml}
                  <span class="param-ref-usage" title="Nombre d'éléments liés à cette entrée">${usedCount} élément${usedCount > 1 ? 's' : ''}</span>
                  <span class="param-ref-move-btns">
                    <button type="button" class="btn btn-secondary btn-sm btn-move-ref-item btn-move-ref-up" data-ref-id="${escapeHtml(item.id)}" ${idx === 0 ? 'disabled' : ''} title="Monter « ${escapeHtml(displayNom)} »" aria-label="Monter ${escapeHtml(displayNom)}">${clayIconSvg('35B', { size: 16 })}</button>
                    <button type="button" class="btn btn-secondary btn-sm btn-move-ref-item btn-move-ref-down" data-ref-id="${escapeHtml(item.id)}" ${idx === list.length - 1 ? 'disabled' : ''} title="Descendre « ${escapeHtml(displayNom)} »" aria-label="Descendre ${escapeHtml(displayNom)}">${clayIconSvg('36B', { size: 16 })}</button>
                  </span>
                  <button type="button" class="btn btn-secondary btn-sm btn-save-ref-item" data-ref-id="${escapeHtml(item.id)}" title="${isLockedSystemStatus ? `Enregistrer la couleur de « ${escapeHtml(displayNom)} »` : `Enregistrer le nom et la couleur de « ${escapeHtml(displayNom)} »`}" aria-label="Enregistrer ${escapeHtml(displayNom)}">${clayIconSvg('6B', { size: 18 })}</button>
                  ${deleteBtnHtml}
                </div>
                ${
                  isReassignOpen
                    ? `
                  <div class="ref-reassign-box">
                    <div style="font-weight: 600; margin-bottom: 4px;">
                      ⚠️ « ${escapeHtml(item.nom)} » est utilisé par <strong>${usedCount} élément${usedCount > 1 ? 's' : ''}</strong>. Choisissez la valeur de remplacement avant suppression :
                    </div>
                    <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                      <select class="form-select ref-reassign-select" data-ref-id="${escapeHtml(item.id)}" style="flex: 1; min-width: 170px;" aria-label="Valeur de réattribution pour ${escapeHtml(item.nom)}">
                        ${reassignOptionsHtml}
                      </select>
                      <button type="button" class="btn btn-danger btn-sm btn-confirm-ref-delete" data-ref-id="${escapeHtml(item.id)}">Confirmer &amp; Réattribuer</button>
                      <button type="button" class="btn btn-secondary btn-sm btn-cancel-ref-delete">Annuler</button>
                    </div>
                  </div>
                `
                    : ''
                }
              </div>
            `;
          })
          .join('');

  const bottomSectionHtml =
    activeRefKind === 'statuts'
      ? `<div class="param-ref-locked-note" id="param-statuts-locked-note" style="margin-top: 8px; padding: 9px 11px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface-hover); font-size: 12px; line-height: 1.45; color: var(--color-text-muted);">
          🔒 Les 7 statuts système (<strong>Activé</strong>, <strong>Nouveau</strong>, <strong>En attente</strong>, <strong>Bloqué</strong>, <strong>Reporté</strong>, <strong>Terminé</strong>, <strong>Supprimé</strong>) sont verrouillés : leurs couleurs et leur ordre restent personnalisables, mais leurs libellés ne sont ni modifiables ni supprimables. Pour créer vos propres libellés libres, utilisez le module <strong>« États personnalisés »</strong>.
        </div>`
      : `<div class="param-ref-add-bar">
          ${renderRefColorPickerControlHtml('__new__', currentDef.defaultColor, 'nouvel élément', true)}
          <input type="text" id="param-ref-new-name" class="form-input param-ref-name-input" placeholder="${escapeHtml(currentDef.addPlaceholder)}" maxlength="80" aria-label="Nom du nouvel élément">
          <button type="button" id="btn-param-ref-add" class="btn btn-primary btn-sm" title="Ajouter une nouvelle entrée à cette table">${clayIconSvg('39B')} Ajouter</button>
        </div>`;

  container.innerHTML = `
    <div class="param-ref-tabs" role="tablist" aria-label="Tables de référence">
      ${tabsHtml}
    </div>
    <div class="param-ref-toolbar">
      <span class="param-ref-order-badge ${currentIsCustomOrdered ? 'is-custom' : ''}" id="param-ref-order-status">
        ${currentIsCustomOrdered ? '⇅ Ordre : Personnalisé (appliqué au tri & aux filtres)' : '🔤 Ordre : Alphabétique A→Z (appliqué au tri & aux filtres)'}
      </span>
      <div class="param-ref-toolbar-actions">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-ref-tab-order" ${currentIsCustomOrdered ? '' : 'disabled'} title="Rétablir l'ordre alphabétique (A→Z) pour ce groupe de critères">${clayIconSvg('41B', { size: 16 })} Ordre A→Z (ce groupe)</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-all-ref-orders" ${anyTableCustomOrdered ? '' : 'disabled'} title="Rétablir l'ordre alphabétique (A→Z) pour les 4 groupes de critères">${clayIconSvg('41B', { size: 16 })} Tout réinitialiser (A→Z)</button>
      </div>
    </div>
    <div class="param-ref-list">
      ${rowsHtml}
    </div>
    ${bottomSectionHtml}
    ${modulesBarHtml}
  `;
  bindParamModulesBarEvents();

  container.querySelectorAll<HTMLButtonElement>('.param-ref-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeParamRefTab = (btn.dataset.refTab as ParamManagerTabId) || 'priorites';
      pendingRefDeleteId = null;
      renderParamRefTablesManager();
    });
  });

  const executeReorderRefItem = (
    draggedId: string,
    targetId: string,
    position: 'before' | 'after' = 'before'
  ) => {
    if (!draggedId || !targetId || draggedId === targetId) return;
    const currentArr = Array.isArray(AppState.refTables[activeRefKind])
      ? AppState.refTables[activeRefKind]
      : [];
    const reorderFn = win?.AgendaLogic?.reorderRefTableItems || reorderRefTableItems;
    let nextList: ReferenceTableItem[];
    if (reorderFn) {
      nextList = reorderFn(currentArr, draggedId, targetId, position);
    } else {
      const ids = currentArr.map((it) => it.id);
      const reorderedIds = computeReorderedIds(ids, draggedId, targetId, position);
      const byId = new Map(currentArr.map((it) => [it.id, it]));
      nextList = reorderedIds
        .map((id, idx): ReferenceTableItem | null => {
          const found = byId.get(id);
          return found ? { ...found, ordre: idx + 1, customOrder: true } : null;
        })
        .filter((x): x is ReferenceTableItem => x !== null);
    }
    AppState.refTables = {
      ...AppState.refTables,
      [activeRefKind]: nextList,
    };
    AppState.elements = sortElements(AppState.elements);
    refreshDynamicRefControls();
    void saveStateToStorage();
    renderActiveView();
    renderParamRefTablesManager();
  };

  container.querySelectorAll<HTMLButtonElement>('.btn-move-ref-up').forEach((btn) => {
    btn.addEventListener('click', () => {
      const refId = btn.dataset.refId;
      if (!refId) return;
      const arr = AppState.refTables[activeRefKind] || [];
      const idx = arr.findIndex((it) => it.id === refId);
      if (idx > 0) {
        executeReorderRefItem(refId, arr[idx - 1].id, 'before');
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-move-ref-down').forEach((btn) => {
    btn.addEventListener('click', () => {
      const refId = btn.dataset.refId;
      if (!refId) return;
      const arr = AppState.refTables[activeRefKind] || [];
      const idx = arr.findIndex((it) => it.id === refId);
      if (idx >= 0 && idx < arr.length - 1) {
        executeReorderRefItem(refId, arr[idx + 1].id, 'after');
      }
    });
  });

  document.getElementById('btn-reset-ref-tab-order')?.addEventListener('click', () => {
    const arr = AppState.refTables[activeRefKind] || [];
    const resetFn =
      win?.AgendaLogic?.resetRefTableOrderToAlphabetical || resetRefTableOrderToAlphabetical;
    const resetArr = resetFn(arr);
    AppState.refTables = {
      ...AppState.refTables,
      [activeRefKind]: resetArr,
    };
    AppState.elements = sortElements(AppState.elements);
    refreshDynamicRefControls();
    AppState.dirty = true;
    void saveStateToStorage({ markDirty: true, immediate: true });
    win?.__notifyLocalTabSync?.();
    renderActiveView();
    renderParamRefTablesManager();
    showToast('Ordre alphabétique (A→Z) rétabli pour ce groupe.', 'success');
  });

  document.getElementById('btn-reset-all-ref-orders')?.addEventListener('click', () => {
    confirmAndResetCriteriaOrder();
  });

  let draggedRefItemId: string | null = null;
  let lastPointerDownWasInteractiveInput = false;
  const clearRefDragHighlights = () => {
    container.querySelectorAll('.param-ref-row-wrap').forEach((el) => {
      el.classList.remove('is-ref-dragging', 'ref-drag-over-before', 'ref-drag-over-after');
    });
  };

  container.querySelectorAll<HTMLElement>('.param-ref-row-wrap').forEach((rowWrap) => {
    rowWrap.addEventListener('mousedown', (ev) => {
      const tgt = ev.target as HTMLElement | null;
      lastPointerDownWasInteractiveInput = Boolean(
        tgt?.closest?.('input, select, textarea, button, .ref-color-palette-popover')
      );
    });

    rowWrap.addEventListener('dragstart', (ev) => {
      if (lastPointerDownWasInteractiveInput) {
        ev.preventDefault();
        return;
      }
      const refId = rowWrap.dataset.refId;
      if (!refId) {
        ev.preventDefault();
        return;
      }
      draggedRefItemId = refId;
      rowWrap.classList.add('is-ref-dragging');
      if (ev.dataTransfer) {
        ev.dataTransfer.effectAllowed = 'move';
        try {
          ev.dataTransfer.setData('text/plain', refId);
        } catch {
          // Ignore
        }
      }
    });

    rowWrap.addEventListener('dragover', (ev) => {
      if (!draggedRefItemId) return;
      const targetId = rowWrap.dataset.refId;
      if (!targetId || targetId === draggedRefItemId) return;
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      const rect = rowWrap.getBoundingClientRect();
      const isAfter = ev.clientY > rect.top + rect.height / 2;
      container.querySelectorAll('.param-ref-row-wrap').forEach((other) => {
        if (other !== rowWrap) {
          other.classList.remove('ref-drag-over-before', 'ref-drag-over-after');
        }
      });
      rowWrap.classList.toggle('ref-drag-over-before', !isAfter);
      rowWrap.classList.toggle('ref-drag-over-after', isAfter);
    });

    rowWrap.addEventListener('drop', (ev) => {
      if (!draggedRefItemId) return;
      ev.preventDefault();
      const targetId = rowWrap.dataset.refId;
      const sourceId = draggedRefItemId;
      const rect = rowWrap.getBoundingClientRect();
      const position: 'before' | 'after' =
        ev.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
      draggedRefItemId = null;
      clearRefDragHighlights();
      if (targetId && sourceId && targetId !== sourceId) {
        executeReorderRefItem(sourceId, targetId, position);
      }
    });

    rowWrap.addEventListener('dragend', () => {
      draggedRefItemId = null;
      lastPointerDownWasInteractiveInput = false;
      clearRefDragHighlights();
    });
  });

  container.querySelectorAll<HTMLElement>('.param-ref-drag-handle').forEach((handle) => {
    handle.addEventListener(
      'touchstart',
      (ev) => {
        const sourceRow = handle.closest<HTMLElement>('.param-ref-row-wrap');
        const sourceId = sourceRow?.dataset?.refId;
        if (!sourceRow || !sourceId || ev.touches.length !== 1) return;
        draggedRefItemId = sourceId;
        sourceRow.classList.add('is-ref-dragging');
        let touchTargetId: string | null = null;
        let touchPosition: 'before' | 'after' = 'before';

        const onTouchMove = (moveEv: TouchEvent) => {
          if (!draggedRefItemId || moveEv.touches.length !== 1) return;
          moveEv.preventDefault();
          const touch = moveEv.touches[0];
          const hovered = document.elementFromPoint(touch.clientX, touch.clientY);
          const overRow = hovered?.closest?.('.param-ref-row-wrap') as HTMLElement | null;
          container.querySelectorAll('.param-ref-row-wrap').forEach((el) => {
            el.classList.remove('ref-drag-over-before', 'ref-drag-over-after');
          });
          if (overRow && overRow.dataset.refId && overRow.dataset.refId !== draggedRefItemId) {
            const rect = overRow.getBoundingClientRect();
            touchPosition = touch.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
            touchTargetId = overRow.dataset.refId;
            overRow.classList.add(
              touchPosition === 'after' ? 'ref-drag-over-after' : 'ref-drag-over-before'
            );
          } else {
            touchTargetId = null;
          }
        };

        const onTouchEnd = () => {
          window.removeEventListener('touchmove', onTouchMove);
          window.removeEventListener('touchend', onTouchEnd);
          window.removeEventListener('touchcancel', onTouchEnd);
          const finalDragged = draggedRefItemId;
          draggedRefItemId = null;
          clearRefDragHighlights();
          if (finalDragged && touchTargetId && finalDragged !== touchTargetId) {
            executeReorderRefItem(finalDragged, touchTargetId, touchPosition);
          }
        };

        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd);
        window.addEventListener('touchcancel', onTouchEnd);
      },
      { passive: true }
    );
  });

  const closeAllRefColorPalettes = (exceptTargetKey?: string) => {
    container.querySelectorAll<HTMLElement>('.ref-color-picker-group').forEach((grp) => {
      const key = grp.dataset.refColorGroup || '';
      if (exceptTargetKey && key === exceptTargetKey) return;
      grp.classList.remove('is-palette-open');
      const toggleBtn = grp.querySelector<HTMLButtonElement>('[data-ref-palette-toggle]');
      const pop = grp.querySelector<HTMLElement>('[data-ref-palette-popover]');
      if (toggleBtn) {
        toggleBtn.classList.remove('is-active');
        toggleBtn.setAttribute('aria-expanded', 'false');
      }
      if (pop) pop.hidden = true;
    });
  };

  if (!refPaletteOutsideClickBound) {
    refPaletteOutsideClickBound = true;
    registerModalCloseHook((modalId) => {
      if (modalId === 'modal-parametres') {
        const host = document.getElementById('param-ref-tables-manager');
        host?.querySelectorAll<HTMLElement>('.ref-color-picker-group.is-palette-open').forEach((grp) => {
          grp.classList.remove('is-palette-open');
          grp.querySelector('[data-ref-palette-toggle]')?.classList.remove('is-active');
          grp.querySelector('[data-ref-palette-toggle]')?.setAttribute('aria-expanded', 'false');
          const pop = grp.querySelector<HTMLElement>('[data-ref-palette-popover]');
          if (pop) pop.hidden = true;
        });
      }
    });
    document.addEventListener('click', (ev) => {
      const tgt = ev.target as HTMLElement | null;
      if (!tgt?.closest?.('.ref-color-picker-group')) {
        const host = document.getElementById('param-ref-tables-manager');
        host?.querySelectorAll<HTMLElement>('.ref-color-picker-group.is-palette-open').forEach((grp) => {
          grp.classList.remove('is-palette-open');
          grp.querySelector('[data-ref-palette-toggle]')?.classList.remove('is-active');
          grp.querySelector('[data-ref-palette-toggle]')?.setAttribute('aria-expanded', 'false');
          const pop = grp.querySelector<HTMLElement>('[data-ref-palette-popover]');
          if (pop) pop.hidden = true;
        });
      }
    });
    const closeOpenPalettesGlobal = () => {
      const host = document.getElementById('param-ref-tables-manager');
      host?.querySelectorAll<HTMLElement>('.ref-color-picker-group.is-palette-open').forEach((grp) => {
        grp.classList.remove('is-palette-open');
        grp.querySelector('[data-ref-palette-toggle]')?.classList.remove('is-active');
        grp.querySelector('[data-ref-palette-toggle]')?.setAttribute('aria-expanded', 'false');
        const pop = grp.querySelector<HTMLElement>('[data-ref-palette-popover]');
        if (pop) pop.hidden = true;
      });
    };
    document
      .querySelector('#modal-parametres .modal-body')
      ?.addEventListener('scroll', closeOpenPalettesGlobal, { passive: true });
    window.addEventListener('resize', closeOpenPalettesGlobal, { passive: true });
  }

  const syncColorGroupUI = (targetKey: string, hexLower: string) => {
    const grp = container.querySelector<HTMLElement>(
      `.ref-color-picker-group[data-ref-color-group="${CSS.escape(targetKey)}"]`
    );
    if (!grp) return;
    const colorInp = grp.querySelector<HTMLInputElement>('input[type="color"]');
    const hexInp = grp.querySelector<HTMLInputElement>('.param-ref-hex-input');
    if (colorInp) colorInp.value = hexLower;
    if (hexInp) hexInp.value = hexLower.toUpperCase();
    grp.querySelectorAll<HTMLButtonElement>('.ref-color-swatch-btn').forEach((swBtn) => {
      const swHex = (swBtn.dataset.swatchHex || '').toLowerCase();
      swBtn.classList.toggle('is-selected', swHex === hexLower);
    });
  };

  const executeUpdateRefRow = (refId: string) => {
    const existingItem = (AppState.refTables[activeRefKind] || []).find((it) => it.id === refId);
    const lockedSpec =
      activeRefKind === 'statuts' && existingItem
        ? getSystemLockedStatusSpec(existingItem)
        : null;
    const nameInput = container.querySelector<HTMLInputElement>(
      `.ref-edit-name[data-ref-id="${CSS.escape(refId)}"]`
    );
    const colorInput = container.querySelector<HTMLInputElement>(
      `.ref-edit-color[data-ref-id="${CSS.escape(refId)}"]`
    );
    const hexInput = container.querySelector<HTMLInputElement>(
      `.ref-edit-color-hex[data-ref-id="${CSS.escape(refId)}"]`
    );
    const nom = lockedSpec ? lockedSpec.nom : nameInput ? nameInput.value.trim() : '';
    const parsedFromHex = hexInput ? parseFlexibleHexInput(hexInput.value) : null;
    const couleur = normalizeHexColor(parsedFromHex || colorInput?.value, '#64748b');
    if (!nom) {
      showToast('Le libellé ne peut pas être vide.', 'warning');
      return;
    }
    const duplicate = (AppState.refTables[activeRefKind] || []).some(
      (it) => it.id !== refId && it.nom.toLowerCase() === nom.toLowerCase()
    );
    if (duplicate) {
      showToast(`Un élément nommé « ${nom} » existe déjà dans cette table.`, 'warning');
      return;
    }
    const updateFn =
      win?.AgendaLogic?.updateReferenceTableItemAndSyncElements ||
      updateReferenceTableItemAndSyncElements;
    if (!updateFn) return;
    const res = updateFn(AppState.refTables, AppState.elements, activeRefKind, {
      id: refId,
      nom,
      couleur,
    });
    AppState.refTables = res.refTables;
    AppState.elements = sortElements(res.elements);
    refreshDynamicRefControls();
    void saveStateToStorage();
    renderActiveView();
    renderParamRefTablesManager();
    showToast(
      `Élément « ${res.item.nom} » mis à jour (${res.updatedElementCount} élément(s) synchronisé(s)).`,
      'success'
    );
  };

  const positionRefColorPalettePopover = (grp: HTMLElement, pop: HTMLElement) => {
    const anchorRect = grp.getBoundingClientRect();
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const popRect = pop.getBoundingClientRect();
    const popW = popRect.width || 264;
    const popH = popRect.height || 236;
    let left = anchorRect.left;
    if (left + popW > vw - 12) {
      left = Math.max(12, vw - popW - 12);
    }
    if (left < 12) left = 12;

    let top = anchorRect.bottom + 6;
    if (top + popH > vh - 12 && anchorRect.top - popH - 6 >= 12) {
      top = anchorRect.top - popH - 6;
    } else if (top + popH > vh - 12) {
      top = Math.max(12, vh - popH - 12);
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  };

  container.querySelector('.param-ref-list')?.addEventListener(
    'scroll',
    () => closeAllRefColorPalettes(),
    { passive: true }
  );

  container.querySelectorAll<HTMLButtonElement>('[data-ref-palette-toggle]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const targetKey = btn.dataset.refPaletteToggle || '';
      if (!targetKey) return;
      const grp = btn.closest<HTMLElement>('.ref-color-picker-group');
      const pop = grp?.querySelector<HTMLElement>('[data-ref-palette-popover]');
      if (!grp || !pop) return;
      const willOpen = Boolean(pop.hidden);
      closeAllRefColorPalettes(targetKey);
      grp.classList.toggle('is-palette-open', willOpen);
      btn.classList.toggle('is-active', willOpen);
      btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      pop.hidden = !willOpen;
      if (willOpen) {
        positionRefColorPalettePopover(grp, pop);
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-close-ref-palette]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeAllRefColorPalettes();
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.ref-color-swatch-btn').forEach((swBtn) => {
    swBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const targetKey = swBtn.dataset.refSwatchTarget || '';
      const chosenHex = normalizeHexColor(swBtn.dataset.swatchHex, '#64748b');
      if (!targetKey) return;
      syncColorGroupUI(targetKey, chosenHex);
      closeAllRefColorPalettes();
      if (targetKey !== '__new__') {
        executeUpdateRefRow(targetKey);
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-ref-native-color]').forEach((nativeBtn) => {
    nativeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const targetKey = nativeBtn.dataset.refNativeColor || '';
      const grp = container.querySelector<HTMLElement>(
        `.ref-color-picker-group[data-ref-color-group="${CSS.escape(targetKey)}"]`
      );
      const colorInp = grp?.querySelector<HTMLInputElement>('input[type="color"]');
      closeAllRefColorPalettes();
      colorInp?.click();
    });
  });

  container.querySelectorAll<HTMLInputElement>('.param-ref-color').forEach((colorInp) => {
    const grp = colorInp.closest<HTMLElement>('.ref-color-picker-group');
    const targetKey = grp?.dataset.refColorGroup || '';
    colorInp.addEventListener('input', () => {
      const hex = normalizeHexColor(colorInp.value, '#64748b');
      if (targetKey) syncColorGroupUI(targetKey, hex);
    });
    colorInp.addEventListener('change', () => {
      const hex = normalizeHexColor(colorInp.value, '#64748b');
      if (targetKey) syncColorGroupUI(targetKey, hex);
      if (targetKey && targetKey !== '__new__') {
        executeUpdateRefRow(targetKey);
      }
    });
  });

  container.querySelectorAll<HTMLInputElement>('.param-ref-hex-input').forEach((hexInp) => {
    const grp = hexInp.closest<HTMLElement>('.ref-color-picker-group');
    const targetKey = grp?.dataset.refColorGroup || '';
    hexInp.addEventListener('input', () => {
      const parsed = parseFlexibleHexInput(hexInp.value);
      if (parsed && targetKey) {
        const colorInp = grp?.querySelector<HTMLInputElement>('input[type="color"]');
        if (colorInp) colorInp.value = parsed;
        grp?.querySelectorAll<HTMLButtonElement>('.ref-color-swatch-btn').forEach((swBtn) => {
          swBtn.classList.toggle('is-selected', (swBtn.dataset.swatchHex || '').toLowerCase() === parsed);
        });
      }
    });
    hexInp.addEventListener('change', () => {
      const parsed = parseFlexibleHexInput(hexInp.value);
      const colorInp = grp?.querySelector<HTMLInputElement>('input[type="color"]');
      const safe = parsed || normalizeHexColor(colorInp?.value, '#64748b');
      if (targetKey) syncColorGroupUI(targetKey, safe);
      if (parsed && targetKey && targetKey !== '__new__') {
        executeUpdateRefRow(targetKey);
      }
    });
    hexInp.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        const parsed = parseFlexibleHexInput(hexInp.value);
        if (!parsed) {
          showToast('Code couleur hexadécimal attendu au format #RRGGBB (ex : #2563EB).', 'warning');
          return;
        }
        if (targetKey) syncColorGroupUI(targetKey, parsed);
        if (targetKey === '__new__') {
          executeAddRefItem();
        } else if (targetKey) {
          executeUpdateRefRow(targetKey);
        }
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-save-ref-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const refId = btn.dataset.refId;
      if (refId) executeUpdateRefRow(refId);
    });
  });

  container.querySelectorAll<HTMLInputElement>('.ref-edit-name').forEach((inp) => {
    inp.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        const refId = inp.dataset.refId;
        if (refId) executeUpdateRefRow(refId);
      }
    });
  });

  const executeConfirmDeleteRefItem = (refId: string, fallbackId: string | null) => {
    if (activeRefKind === 'statuts' && isSystemLockedStatusItem(refId)) {
      showToast('Les 7 statuts système sont verrouillés et ne peuvent pas être supprimés.', 'warning');
      return;
    }
    const deleteFn =
      win?.AgendaLogic?.deleteReferenceTableItemWithReassignment ||
      deleteReferenceTableItemWithReassignment;
    if (!deleteFn) return;
    if (activeParamRefTab === 'statuts' && fallbackId) {
      const targetStat = findRefItem('statuts', fallbackId);
      if (
        targetStat &&
        (targetStat.systemCode === 'termine' || targetStat.systemCode === 'supprime')
      ) {
        const oldItem = findRefItem('statuts', refId);
        const impactedIds = AppState.elements
          .filter(
            (t) =>
              !t.isVirtualRecurrence &&
              (t.statutId === refId || (oldItem && t.statut === oldItem.nom))
          )
          .map((t) => t.id_element);
        const lockCheck = validateParentTransitionLocal(
          impactedIds,
          targetStat.systemCode === 'supprime' ? 'trash' : 'complete'
        );
        if (!lockCheck.allowed) {
          showToast(lockCheck.message, 'warning');
          return;
        }
      }
    }

    const res = deleteFn(
      AppState.refTables,
      AppState.elements,
      activeRefKind,
      refId,
      fallbackId || null
    );
    if (!res.ok) {
      showToast(
        'Impossible de supprimer le dernier élément obligatoire de cette table.',
        'warning'
      );
      return;
    }
    pendingRefDeleteId = null;
    AppState.refTables = res.refTables;
    AppState.elements = sortElements(res.elements);
    if (activeRefKind === 'categories' && AppState.filterCategoryId === refId) {
      AppState.filterCategoryId = '';
    }
    refreshDynamicRefControls();
    void saveStateToStorage();
    renderActiveView();
    renderAgendasList();
    renderParamRefTablesManager();
    showToast(
      res.reassignedElementCount > 0
        ? `Élément supprimé (${res.reassignedElementCount} élément(s) réattribué(s)).`
        : 'Élément supprimé de la table de référence.',
      'info'
    );
  };

  container.querySelectorAll<HTMLButtonElement>('.btn-delete-ref-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const refId = btn.dataset.refId;
      if (!refId) return;
      const item = (AppState.refTables[activeRefKind] || []).find((it) => it.id === refId);
      if (!item) return;
      if (activeRefKind === 'statuts' && isSystemLockedStatusItem(item)) {
        showToast('Les 7 statuts système sont verrouillés et ne peuvent pas être supprimés.', 'warning');
        return;
      }
      const used = countUsage(item);
      if (used > 0) {
        pendingRefDeleteId = pendingRefDeleteId === refId ? null : refId;
        renderParamRefTablesManager();
        return;
      }
      executeConfirmDeleteRefItem(refId, null);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-confirm-ref-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      const refId = btn.dataset.refId;
      if (!refId) return;
      const sel = container.querySelector<HTMLSelectElement>(
        `.ref-reassign-select[data-ref-id="${CSS.escape(refId)}"]`
      );
      const fallbackId = sel ? sel.value || null : null;
      executeConfirmDeleteRefItem(refId, fallbackId);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-cancel-ref-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      pendingRefDeleteId = null;
      renderParamRefTablesManager();
    });
  });

  const executeAddRefItem = () => {
    if (activeRefKind === 'statuts') {
      showToast(
        'Les 7 statuts système sont verrouillés. Activez le module « États personnalisés » pour créer des libellés libres.',
        'info'
      );
      return;
    }
    const newNameEl = document.getElementById('param-ref-new-name') as HTMLInputElement | null;
    const newColorEl = document.getElementById('param-ref-new-color') as HTMLInputElement | null;
    const newHexEl = document.getElementById('param-ref-new-color-hex') as HTMLInputElement | null;
    const nom = newNameEl ? newNameEl.value.trim() : '';
    const parsedNewHex = newHexEl ? parseFlexibleHexInput(newHexEl.value) : null;
    const couleur = normalizeHexColor(parsedNewHex || newColorEl?.value, currentDef.defaultColor);
    if (!nom) {
      showToast('Veuillez saisir un libellé à ajouter.', 'warning');
      newNameEl?.focus();
      return;
    }
    const duplicate = (AppState.refTables[activeRefKind] || []).some(
      (it) => it.nom.toLowerCase() === nom.toLowerCase()
    );
    if (duplicate) {
      showToast(`« ${nom} » existe déjà dans cette table.`, 'warning');
      return;
    }
    const updateFn =
      win?.AgendaLogic?.updateReferenceTableItemAndSyncElements ||
      updateReferenceTableItemAndSyncElements;
    if (!updateFn) return;
    const res = updateFn(AppState.refTables, AppState.elements, activeRefKind, {
      nom,
      couleur,
    });
    pendingRefDeleteId = null;
    AppState.refTables = res.refTables;
    AppState.elements = sortElements(res.elements);
    refreshDynamicRefControls();
    void saveStateToStorage();
    renderActiveView();
    renderParamRefTablesManager();
    showToast(`« ${res.item.nom} » ajouté avec succès !`, 'success');
  };

  document.getElementById('btn-param-ref-add')?.addEventListener('click', executeAddRefItem);
  document.getElementById('param-ref-new-name')?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      ev.stopPropagation();
      executeAddRefItem();
    }
  });
}

export function openParametresModal(): void {
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const p = AppState.parametres;

  const lsBackup: Record<string, string | null> = {};
  try {
    if (typeof localStorage !== 'undefined') {
      for (const k of PARAMETRES_MIRRORED_STORAGE_KEYS) {
        lsBackup[k] = localStorage.getItem(k);
      }
    }
  } catch {
    // Ignore
  }

  parametresModalSnapshot = {
    parametres: JSON.parse(JSON.stringify(p)),
    calMonthlyZoom: Number.isFinite(AppState.calMonthlyZoom) ? AppState.calMonthlyZoom : 1,
    calWeeklyZoom: Number.isFinite(AppState.calWeeklyZoom) ? AppState.calWeeklyZoom : 1,
    localStorageBackup: lsBackup,
  };
  draftParamMenuFavoriteIds = normalizeMainMenuFavoriteIds(
    parseMainMenuFavoritesParam(p.main_menu_favorites) ?? DEFAULT_MAIN_MENU_FAVORITE_IDS,
    false
  );
  isParametresModalSessionActive = true;
  parametresModalCommitted = false;
  document.body?.removeAttribute('data-preview-color-criterion');

  const setVal = (id: string, val: string) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (el) el.value = val;
  };
  const setChk = (id: string, checked: boolean) => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (el) el.checked = checked;
  };

  // Section 1 : Identité & Comportement général
  setVal('param-form-nom', p.liste_nom || 'Travail');
  setVal('param-form-fichier', p.liste_fichier || `${p.liste_nom || 'Travail'}.zip`);
  setVal('param-form-langue', p.langue || 'fr');
  hydrateTimezoneDatalist(p.fuseau_horaire);
  setVal('param-form-fuseau-horaire', p.fuseau_horaire || '');
  setVal('param-form-retention', String(p.suppression_jours || 7));
  setChk('param-form-notifications-actives', p.notifications_actives !== false);
  setChk('param-form-notifications-muette', Boolean(p.notifications_muette));
  syncNotificationsMuteUI();

  // Section 2 : Affichage, Thème & Typographie des Vues
  const themeSel = document.getElementById('param-form-theme') as HTMLSelectElement | null;
  if (themeSel) {
    const rawTheme = String(p.theme || 'sombre').trim();
    const normTheme = normalizeAppThemeLocal(rawTheme);
    themeSel.querySelectorAll('option[data-custom-theme="1"]').forEach((opt) => opt.remove());
    if (rawTheme && rawTheme !== 'sombre' && rawTheme !== 'clair' && rawTheme !== 'leger') {
      const customOpt = document.createElement('option');
      customOpt.value = rawTheme;
      customOpt.textContent = `${rawTheme} (personnalisé)`;
      customOpt.setAttribute('data-custom-theme', '1');
      themeSel.appendChild(customOpt);
      themeSel.value = rawTheme;
    } else {
      themeSel.value = normTheme;
    }
  }
  setVal('param-form-interface-mode', p.interface_mode === 'succinct' ? 'succinct' : 'étendu');
  setVal('param-form-color-criterion', normalizeElementColorCriterionLocal(p.element_color_criterion));
  setVal('param-form-frame-height', String(normalizeElementFrameHeightLocal(p.element_frame_height, 3)));

  const viewFontFamilyEl = document.getElementById(
    'param-form-view-font-family'
  ) as HTMLInputElement | null;
  if (viewFontFamilyEl) {
    const normFontKey = normalizeViewFontFamilyLocal(p.view_font_family, 'system');
    viewFontFamilyEl.value = normFontKey;
    viewFontFamilyEl.style.fontFamily = getViewFontFamilyCssLocal(normFontKey);
    const paramPickerEl = document.getElementById('param-sys-font-picker');
    if (paramPickerEl) {
      closeAllSystemFontPickers();
      const searchEl = paramPickerEl.querySelector<HTMLInputElement>('.sys-font-picker-search');
      if (searchEl) searchEl.value = '';
      renderSystemFontPickerOptions(paramPickerEl, normFontKey, '');
    }
  }
  setVal('param-form-view-font-size', String(normalizeViewFontSizeLocal(p.view_font_size, 13)));

  const normMenuScale = normalizeMenuButtonScale(p.menu_button_scale);
  setVal('param-form-menu-button-scale', String(normMenuScale));
  setVal('param-form-menu-button-scale-range', String(normMenuScale));

  const normElemBadgeScale = normalizeElementBadgeButtonScale(p.element_badge_button_scale);
  setVal('param-form-element-badge-button-scale', String(normElemBadgeScale));
  setVal('param-form-element-badge-button-scale-range', String(normElemBadgeScale));

  const normChkSize = normalizeCheckboxSize(p.checkbox_size);
  setVal('param-form-checkbox-size', String(normChkSize));
  setVal('param-form-checkbox-size-range', String(normChkSize));

  const normColSize = normalizeCollapseButtonSize(p.collapse_button_size);
  setVal('param-form-collapse-button-size', String(normColSize));
  setVal('param-form-collapse-button-size-range', String(normColSize));

  setVal(
    'param-form-dernier-mois',
    String(
      Number.isFinite(Number(p.dernier_mois))
        ? Math.max(0, Math.min(11, Math.trunc(Number(p.dernier_mois))))
        : new Date().getMonth()
    )
  );

  const normMonthZoom = normalizeCalendarZoom(p.calendar_month_zoom ?? AppState.calMonthlyZoom ?? 1);
  setVal('param-form-cal-month-zoom', String(normMonthZoom));
  setVal('param-form-cal-month-zoom-range', String(Math.round(normMonthZoom * 100)));

  const normWeekZoom = normalizeCalendarZoom(p.calendar_week_zoom ?? AppState.calWeeklyZoom ?? 1);
  setVal('param-form-cal-week-zoom', String(normWeekZoom));
  setVal('param-form-cal-week-zoom-range', String(Math.round(normWeekZoom * 100)));

  // Section 3 : Jours prestés, Semaine & Capacité journalière
  setVal('param-form-jour-semaine', p['1er_jour_semaine'] === 'Dimanche' ? 'Dimanche' : 'Lundi');
  setVal('param-form-max-elements-day', String(normalizeMaxElementsPerDayValue(p.nb_max_elements_jour, 5)));
  setChk('param-form-jours-ouvres-auto', p.jours_ouvres_auto !== false);
  const selectedDays = new Set(
    normalizeNonWorkingDays(p.jours_non_travailles, ['Samedi', 'Dimanche'])
  );
  document
    .querySelectorAll<HTMLInputElement>('#param-form-jours-non-travailles input[type="checkbox"]')
    .forEach((cb) => {
      cb.checked = selectedDays.has(cb.value as any);
    });
  syncBusinessDaysModalUI();

  // Section 4 : Périodicités & Récurrences par défaut
  setVal(
    'param-form-default-rec-unit',
    normalizeRecurrenceUnit(p.default_recurrence_unit, DEFAULT_RECURRENCE_UNIT)
  );
  setVal(
    'param-form-default-rec-freq',
    String(normalizePositiveRecurrenceInt(p.default_recurrence_frequency, DEFAULT_RECURRENCE_FREQUENCY))
  );
  setVal(
    'param-form-default-rec-interval',
    String(normalizePositiveRecurrenceInt(p.default_recurrence_interval, DEFAULT_RECURRENCE_INTERVAL))
  );
  setVal(
    'param-form-rec-horizon-months',
    String(
      normalizeRecurrenceHorizonMonths(
        p.recurrence_projection_horizon_months,
        DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
      )
    )
  );

  // Section 5 : Disposition de l'En-tête, Favoris & Ordres personnalisés
  const rowsVis = p.header_rows_visibility || { row2: false, row3: true, row4: true, row5: false };
  document
    .querySelectorAll<HTMLInputElement>('#param-form-header-rows-vis input[data-param-hdr-row]')
    .forEach((chk) => {
      const rowKey = chk.dataset.paramHdrRow as CollapsibleHeaderRowId | undefined;
      if (rowKey) chk.checked = Boolean(rowsVis[rowKey]);
    });
  syncParamLayoutAndSortSummaryUI();

  // Section 6 : Import / Export & Sauvegarde automatique
  setVal('param-form-autosave-delay', String(p.sauvegarde_auto_delai_minutes || 5));
  const normMax = win?.AgendaLogic?.normalizeMaxServerBackups
    ? win.AgendaLogic.normalizeMaxServerBackups(p.max_server_backups)
    : normalizeMaxServerBackups(
        p.max_server_backups ?? win?.StandaloneStorage?.getMaxServerBackups?.() ?? 10
      );
  setVal('param-form-max-server-backups', String(normMax));

  pendingRefDeleteId = null;
  renderParamRefTablesManager();
  openModal('modal-parametres');
}

export function buildDraftParametresFromModalForm(): Parametres {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const cb = getUiCoreCallbacks();
  const p = AppState.parametres;

  const readVal = (id: string, fallback = '') => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    return el ? el.value : fallback;
  };
  const readChk = (id: string, fallback = false) => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    return el ? Boolean(el.checked) : fallback;
  };

  const newNom = readVal('param-form-nom', p.liste_nom || 'Travail').trim() || 'Travail';
  const rawFichier = readVal('param-form-fichier', p.liste_fichier || '').trim();
  const prevDefaultFichier = parametresModalSnapshot?.parametres?.liste_nom
    ? `${parametresModalSnapshot.parametres.liste_nom}.zip`
    : '';
  const resolvedFichier =
    !rawFichier || rawFichier === prevDefaultFichier
      ? `${newNom}.zip`
      : /\.zip$/i.test(rawFichier)
        ? rawFichier
        : `${rawFichier}.zip`;

  const nonWorkingCheckboxes =
    typeof document !== 'undefined'
      ? Array.from(
          document.querySelectorAll<HTMLInputElement>(
            '#param-form-jours-non-travailles input[type="checkbox"]'
          )
        )
      : [];
  const rawNonWorkingDays =
    nonWorkingCheckboxes.length > 0
      ? nonWorkingCheckboxes.filter((box) => box.checked).map((box) => box.value)
      : p.jours_non_travailles || ['Samedi', 'Dimanche'];

  const rawThemeVal = readVal('param-form-theme', String(p.theme || 'sombre')).trim();
  const nextTheme =
    rawThemeVal &&
    rawThemeVal !== 'sombre' &&
    rawThemeVal !== 'clair' &&
    rawThemeVal !== 'leger' &&
    rawThemeVal === p.theme
      ? rawThemeVal
      : normalizeAppThemeLocal(rawThemeVal);

  const nextRowsVis: HeaderRowsVisibilityMap = {
    row2: false,
    row3: true,
    row4: true,
    row5: false,
    ...(p.header_rows_visibility || {}),
  };
  if (typeof document !== 'undefined') {
    document
      .querySelectorAll<HTMLInputElement>('#param-form-header-rows-vis input[data-param-hdr-row]')
      .forEach((chk) => {
        const rowKey = chk.dataset.paramHdrRow as CollapsibleHeaderRowId | undefined;
        if (rowKey) nextRowsVis[rowKey] = Boolean(chk.checked);
      });
  }

  const rawMaxBackups = readVal('param-form-max-server-backups', String(p.max_server_backups ?? 10));
  const normMaxBackups = win?.AgendaLogic?.normalizeMaxServerBackups
    ? win.AgendaLogic.normalizeMaxServerBackups(rawMaxBackups)
    : normalizeMaxServerBackups(rawMaxBackups);

  const rawDernierMois = readVal('param-form-dernier-mois', String(p.dernier_mois ?? 0));
  const parsedDernierMois = Number(rawDernierMois);

  return {
    ...p,
    liste_nom: newNom,
    liste_fichier: resolvedFichier,
    langue: readVal('param-form-langue', p.langue || 'fr').trim() || 'fr',
    fuseau_horaire: readVal('param-form-fuseau-horaire', p.fuseau_horaire || '').trim(),
    suppression_jours: Math.max(
      1,
      Math.min(365, Math.trunc(Number(readVal('param-form-retention', String(p.suppression_jours || 7))) || 7))
    ),
    notifications_actives: readChk('param-form-notifications-actives', p.notifications_actives !== false),
    notifications_muette: readChk('param-form-notifications-muette', Boolean(p.notifications_muette)),
    theme: nextTheme,
    interface_mode:
      readVal('param-form-interface-mode', p.interface_mode || 'étendu') === 'succinct'
        ? 'succinct'
        : 'étendu',
    element_color_criterion: normalizeElementColorCriterionLocal(
      readVal('param-form-color-criterion', p.element_color_criterion || 'priorites')
    ),
    element_frame_height: normalizeElementFrameHeightLocal(
      readVal('param-form-frame-height', String(p.element_frame_height || 3)),
      p.element_frame_height || 3
    ) as 1 | 2 | 3 | 4 | 5 | 6,
    view_font_family: normalizeViewFontFamilyLocal(
      readVal('param-form-view-font-family', p.view_font_family || 'system'),
      p.view_font_family || 'system'
    ),
    view_font_size: normalizeViewFontSizeLocal(
      readVal('param-form-view-font-size', String(p.view_font_size || 13)),
      p.view_font_size || 13
    ),
    menu_button_scale: normalizeMenuButtonScale(
      readVal('param-form-menu-button-scale', String(p.menu_button_scale ?? 100))
    ),
    element_badge_button_scale: normalizeElementBadgeButtonScale(
      readVal('param-form-element-badge-button-scale', String(p.element_badge_button_scale ?? 100))
    ),
    checkbox_size: normalizeCheckboxSize(
      readVal('param-form-checkbox-size', String(p.checkbox_size ?? 28))
    ),
    collapse_button_size: normalizeCollapseButtonSize(
      readVal('param-form-collapse-button-size', String(p.collapse_button_size ?? 32))
    ),
    dernier_mois: Number.isFinite(parsedDernierMois)
      ? Math.max(0, Math.min(11, Math.trunc(parsedDernierMois)))
      : 0,
    calendar_month_zoom: normalizeCalendarZoom(
      readVal('param-form-cal-month-zoom', String(p.calendar_month_zoom ?? AppState.calMonthlyZoom ?? 1)),
      1
    ),
    calendar_week_zoom: normalizeCalendarZoom(
      readVal('param-form-cal-week-zoom', String(p.calendar_week_zoom ?? AppState.calWeeklyZoom ?? 1)),
      1
    ),
    '1er_jour_semaine':
      readVal('param-form-jour-semaine', p['1er_jour_semaine'] || 'Lundi') === 'Dimanche'
        ? 'Dimanche'
        : 'Lundi',
    nb_max_elements_jour: normalizeMaxElementsPerDayValue(
      readVal('param-form-max-elements-day', String(p.nb_max_elements_jour ?? 5)),
      5
    ),
    jours_ouvres_auto: readChk('param-form-jours-ouvres-auto', p.jours_ouvres_auto !== false),
    jours_non_travailles: normalizeNonWorkingDays(rawNonWorkingDays, []),
    default_recurrence_unit: normalizeRecurrenceUnit(
      readVal('param-form-default-rec-unit', p.default_recurrence_unit || DEFAULT_RECURRENCE_UNIT),
      DEFAULT_RECURRENCE_UNIT
    ),
    default_recurrence_frequency: normalizePositiveRecurrenceInt(
      readVal('param-form-default-rec-freq', String(p.default_recurrence_frequency ?? DEFAULT_RECURRENCE_FREQUENCY)),
      DEFAULT_RECURRENCE_FREQUENCY
    ),
    default_recurrence_interval: normalizePositiveRecurrenceInt(
      readVal('param-form-default-rec-interval', String(p.default_recurrence_interval ?? DEFAULT_RECURRENCE_INTERVAL)),
      DEFAULT_RECURRENCE_INTERVAL
    ),
    recurrence_projection_horizon_months: normalizeRecurrenceHorizonMonths(
      readVal(
        'param-form-rec-horizon-months',
        String(p.recurrence_projection_horizon_months ?? DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS)
      ),
      DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
    ),
    header_layout: p.header_layout,
    header_rows_visibility: cb.normalizeHeaderRowsVisibilityLocal
      ? cb.normalizeHeaderRowsVisibilityLocal(nextRowsVis)
      : nextRowsVis,
    custom_sort_config: (AppState.customSortConfig || DEFAULT_SORT_CONFIG).map((r) => ({ ...r })),
    intra_day_order_map: { ...(AppState.intraDayOrderMap || {}) },
    main_menu_favorites: normalizeMainMenuFavoriteIds(
      (isParametresModalSessionActive && draftParamMenuFavoriteIds
        ? draftParamMenuFavoriteIds
        : parseMainMenuFavoritesParam(p.main_menu_favorites)) ?? DEFAULT_MAIN_MENU_FAVORITE_IDS,
      false
    ),
    sauvegarde_auto_delai_minutes: Math.max(
      1,
      Math.min(
        120,
        Math.trunc(
          Number(readVal('param-form-autosave-delay', String(p.sauvegarde_auto_delai_minutes || 5))) || 5
        )
      )
    ),
    max_server_backups: normMaxBackups,
  };
}

export async function handleParametresSubmit(e: Event): Promise<void> {
  e.preventDefault();
  if (typeof document === 'undefined') return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const cb = getUiCoreCallbacks();
  const p = AppState.parametres;

  const autoEnabled = Boolean(
    (document.getElementById('param-form-jours-ouvres-auto') as HTMLInputElement | null)?.checked
  );
  const checkedNonWorkingCount = document.querySelectorAll<HTMLInputElement>(
    '#param-form-jours-non-travailles input[type="checkbox"]:checked'
  ).length;

  if (autoEnabled && checkedNonWorkingCount >= 7) {
    showToast('Veuillez laisser au moins 1 jour travaillé dans la semaine.', 'warning');
    return;
  }

  const prevInterfaceMode =
    parametresModalSnapshot?.parametres?.interface_mode ?? p.interface_mode ?? 'étendu';
  const prevDernierMois =
    parametresModalSnapshot?.parametres?.dernier_mois ?? p.dernier_mois;
  const nextDraft = buildDraftParametresFromModalForm();

  document.body?.removeAttribute('data-preview-color-criterion');

  // Persistance simultanée et atomique des 35 clés de Parametres
  Object.assign(p, nextDraft);
  AppState.calMonthlyZoom = nextDraft.calendar_month_zoom ?? 1;
  AppState.calWeeklyZoom = nextDraft.calendar_week_zoom ?? 1;

  applyDocumentLanguageToDOM(nextDraft.langue);

  if (
    prevDernierMois !== nextDraft.dernier_mois &&
    typeof nextDraft.dernier_mois === 'number' &&
    Number.isFinite(nextDraft.dernier_mois)
  ) {
    const curCal = AppState.calDate instanceof Date ? AppState.calDate : new Date();
    const y = curCal.getFullYear();
    const targetM = Math.max(0, Math.min(11, Math.trunc(nextDraft.dernier_mois)));
    const maxD = new Date(y, targetM + 1, 0).getDate();
    AppState.calDate = new Date(y, targetM, Math.min(curCal.getDate(), maxD));
  }

  if (prevInterfaceMode !== nextDraft.interface_mode) {
    applyInterfaceModeExpansionState(nextDraft.interface_mode);
  } else if (document.body) {
    document.body.setAttribute('data-interface-mode', nextDraft.interface_mode);
  }

  if (nextDraft.notifications_actives === false) {
    clearTransientToastsDOM();
  }

  applyTrashRetentionPurgeLocal();

  win?.StandaloneStorage?.setMaxServerBackups?.(nextDraft.max_server_backups ?? 10);
  applyTheme(nextDraft.theme, false);
  applyElementColorCriterionToDOM(nextDraft.element_color_criterion);
  applyElementFrameHeightToDOM(nextDraft.element_frame_height);
  applyViewTypographyToDOM(nextDraft.view_font_family, nextDraft.view_font_size);
  applyDisplaySizesToDOM(
    nextDraft.menu_button_scale,
    nextDraft.checkbox_size,
    nextDraft.collapse_button_size,
    nextDraft.element_badge_button_scale
  );
  if (cb.setCurrentHeaderRowsVisibility && p.header_rows_visibility) {
    cb.setCurrentHeaderRowsVisibility(p.header_rows_visibility);
    cb.applyHeaderRowsVisibilityToDOM?.(p.header_rows_visibility);
  }
  cb.applySavedCalendarZoomsToDOM?.();
  cb.syncDisplaySizesModalUI?.();

  try {
    localStorage.setItem(
      STORAGE_KEY_ELEMENT_COLOR_CRITERION,
      normalizeElementColorCriterionLocal(nextDraft.element_color_criterion)
    );
    localStorage.setItem(STORAGE_KEY_ELEMENT_FRAME_HEIGHT, String(nextDraft.element_frame_height));
    localStorage.setItem(STORAGE_KEY_VIEW_FONT_FAMILY, String(nextDraft.view_font_family));
    localStorage.setItem(STORAGE_KEY_VIEW_FONT_SIZE, String(nextDraft.view_font_size));
    localStorage.setItem(STORAGE_KEY_MENU_BUTTON_SCALE, String(nextDraft.menu_button_scale));
    localStorage.setItem(
      STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE,
      String(nextDraft.element_badge_button_scale)
    );
    localStorage.setItem(STORAGE_KEY_CHECKBOX_SIZE, String(nextDraft.checkbox_size));
    localStorage.setItem(STORAGE_KEY_COLLAPSE_BUTTON_SIZE, String(nextDraft.collapse_button_size));
    localStorage.setItem(STORAGE_KEY_HEADER_ROWS_VISIBILITY, JSON.stringify(p.header_rows_visibility));
    localStorage.setItem(MAIN_MENU_FAVORITES_STORAGE_KEY, JSON.stringify(p.main_menu_favorites));
  } catch {
    // Ignore
  }

  AppState.elements = sortElements(AppState.elements);
  if (win?.OfflineDB) {
    await win.OfflineDB.renameAgenda(AppState.activeAgendaId, nextDraft.liste_nom);
  }

  parametresModalCommitted = true;
  draftParamMenuFavoriteIds = null;
  void saveStateToStorage({ markDirty: true, immediate: true });
  setupAutosaveTimer();
  win?.__refreshMainMenuFavoritesUI?.();
  updateCounters();
  updateHeaderUI();
  renderAgendasList();
  renderActiveView();
  closeModal('modal-parametres');
  showToast('Paramètres enregistrés et appliqués.', 'success');
}

export function bindSettingsDirectoryAndSortEvents(): void {
  if (typeof document === 'undefined' || settingsDirectoryAndSortBound) return;
  settingsDirectoryAndSortBound = true;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  document
    .getElementById('btn-header-custom-sort')
    ?.addEventListener('click', openCustomSortModal);
  document.getElementById('btn-apply-custom-sort')?.addEventListener('click', () => {
    const normalized = saveCustomSortConfig(draftCustomSortRules.map((r) => ({ ...r })));
    AppState.customSortConfig = normalized.map((r) => ({ ...r }));
    AppState.elements = sortElements(AppState.elements);
    void saveStateToStorage();
    closeModal('modal-custom-sort');
    syncHeaderCustomSortButtonUI();
    syncParamLayoutAndSortSummaryUI();
    renderActiveView();
    showToast('Tri personnalisé enregistré et synchronisé !', 'success');
  });
  document.getElementById('btn-reset-custom-sort')?.addEventListener('click', () => {
    const resetRules: SortRule[] = win?.AgendaLogic?.cloneDefaultSortConfig
      ? win.AgendaLogic.cloneDefaultSortConfig()
      : cloneDefaultSortConfig();
    AppState.customSortConfig = saveCustomSortConfig(resetRules);
    draftCustomSortRules = AppState.customSortConfig.map((r) => ({ ...r }));
    Object.keys(SORT_CRITERIA_LABELS).forEach((f) => {
      if (!draftCustomSortRules.some((r) => r.field === f)) {
        draftCustomSortRules.push({
          field: f as SortCriterionField,
          direction: f === 'priorite' ? 'desc' : 'asc',
        });
      }
    });
    AppState.elements = sortElements(AppState.elements);
    void saveStateToStorage();
    renderCustomSortRulesList();
    syncHeaderCustomSortButtonUI();
    syncParamLayoutAndSortSummaryUI();
    renderActiveView();
    showToast('Ordre de tri remis à zéro et synchronisé.', 'success');
  });

  document.getElementById('form-personne')?.addEventListener('submit', handlePersonneFormSubmit);
  document.getElementById('btn-cancel-personne')?.addEventListener('click', () => {
    (document.getElementById('form-personne') as HTMLFormElement | null)?.reset();
    const pidEl = document.getElementById('personne-form-id') as HTMLInputElement | null;
    if (pidEl) pidEl.value = '';
    setPersonMediaEditorList([]);
    const printPersonBtn = document.getElementById('btn-print-personne-fiche') as HTMLElement | null;
    if (printPersonBtn) printPersonBtn.style.display = 'none';
    clearPersonFormDraftOnCloseOrSubmit(true);
  });
  document.getElementById('btn-personne-import-photo')?.addEventListener('click', () => {
    document.getElementById('personne-photo-file')?.click();
  });
  document.getElementById('personne-photo-file')?.addEventListener('change', async (ev) => {
    const inp = ev.target as HTMLInputElement | null;
    try {
      await handleMediaFilesSelection(inp?.files, 'person');
    } catch (err: any) {
      showToast('Impossible de traiter le média : ' + (err?.message || String(err)), 'danger');
    } finally {
      if (inp) inp.value = '';
    }
  });
  document.getElementById('btn-personne-mobile-camera')?.addEventListener('click', () => {
    void openWebcamCaptureModal('person');
  });
  document.getElementById('btn-personne-remove-photo')?.addEventListener('click', () => {
    setPersonMediaEditorList([]);
    showToast("Tous les médias de l'acteur ont été retirés.", 'info');
  });

  document.getElementById('form-parametres')?.addEventListener('submit', (ev) => {
    void handleParametresSubmit(ev);
  });
  document.getElementById('modal-parametres')?.addEventListener('click', (ev) => {
    if (ev.target === ev.currentTarget) {
      closeModal('modal-parametres');
    }
  });
  document
    .getElementById('param-form-notifications-actives')
    ?.addEventListener('change', syncNotificationsMuteUI);

  // Aperçus visuels 100 % non persistants tant que #modal-parametres n'est pas soumis
  const previewCurrentDisplaySizesDOM = () => {
    const mScale = normalizeMenuButtonScale(
      (document.getElementById('param-form-menu-button-scale') as HTMLInputElement | null)?.value
    );
    const eScale = normalizeElementBadgeButtonScale(
      (document.getElementById('param-form-element-badge-button-scale') as HTMLInputElement | null)
        ?.value
    );
    const cSize = normalizeCheckboxSize(
      (document.getElementById('param-form-checkbox-size') as HTMLInputElement | null)?.value
    );
    const colSize = normalizeCollapseButtonSize(
      (document.getElementById('param-form-collapse-button-size') as HTMLInputElement | null)?.value
    );
    applyDisplaySizesToDOM(mScale, cSize, colSize, eScale);
  };

  document.getElementById('param-form-theme')?.addEventListener('change', (e) => {
    if (!isParametresModalSessionActive) return;
    const target = e.target as HTMLSelectElement | null;
    previewThemeOnDOMOnly(target?.value);
    renderActiveView();
  });
  document.getElementById('param-form-color-criterion')?.addEventListener('change', (e) => {
    if (!isParametresModalSessionActive) return;
    const target = e.target as HTMLSelectElement | null;
    const nextCriterion = normalizeElementColorCriterionLocal(target?.value);
    applyElementColorCriterionToDOM(nextCriterion);
    document.body?.setAttribute('data-preview-color-criterion', nextCriterion);
    renderActiveView();
  });
  document.getElementById('param-form-frame-height')?.addEventListener('change', (e) => {
    if (!isParametresModalSessionActive) return;
    const target = e.target as HTMLSelectElement | null;
    const nextFrameHeight = normalizeElementFrameHeightLocal(target?.value, 3);
    applyElementFrameHeightToDOM(nextFrameHeight);
  });

  const previewTypographyInModal = () => {
    if (!isParametresModalSessionActive) return;
    const fam = normalizeViewFontFamilyLocal(
      (document.getElementById('param-form-view-font-family') as HTMLInputElement | null)?.value,
      'system'
    );
    const sz = normalizeViewFontSizeLocal(
      (document.getElementById('param-form-view-font-size') as HTMLSelectElement | null)?.value,
      13
    );
    applyViewTypographyToDOM(fam, sz);
  };

  document
    .getElementById('param-form-view-font-family')
    ?.addEventListener('change', previewTypographyInModal);
  document
    .getElementById('param-form-view-font-size')
    ?.addEventListener('change', previewTypographyInModal);

  // Paires curseur (range) <-> saisie numérique pour les 4 tailles par groupes et les 2 zooms calendriers
  const bindPairedSizeControls = (
    rangeId: string,
    numId: string,
    normalizer: (v: unknown) => number
  ) => {
    const rangeEl = document.getElementById(rangeId) as HTMLInputElement | null;
    const numEl = document.getElementById(numId) as HTMLInputElement | null;
    rangeEl?.addEventListener('input', () => {
      if (!isParametresModalSessionActive) return;
      const val = normalizer(rangeEl.value);
      if (numEl) numEl.value = String(val);
      previewCurrentDisplaySizesDOM();
    });
    numEl?.addEventListener('input', () => {
      if (!isParametresModalSessionActive || !numEl) return;
      if (numEl.value.trim() === '' || !Number.isFinite(Number(numEl.value))) return;
      const val = normalizer(numEl.value);
      if (rangeEl) rangeEl.value = String(val);
      previewCurrentDisplaySizesDOM();
    });
    numEl?.addEventListener('change', () => {
      if (!isParametresModalSessionActive || !numEl) return;
      const val = normalizer(numEl.value);
      numEl.value = String(val);
      if (rangeEl) rangeEl.value = String(val);
      previewCurrentDisplaySizesDOM();
    });
  };

  bindPairedSizeControls(
    'param-form-menu-button-scale-range',
    'param-form-menu-button-scale',
    normalizeMenuButtonScale
  );
  bindPairedSizeControls(
    'param-form-element-badge-button-scale-range',
    'param-form-element-badge-button-scale',
    normalizeElementBadgeButtonScale
  );
  bindPairedSizeControls(
    'param-form-checkbox-size-range',
    'param-form-checkbox-size',
    normalizeCheckboxSize
  );
  bindPairedSizeControls(
    'param-form-collapse-button-size-range',
    'param-form-collapse-button-size',
    normalizeCollapseButtonSize
  );

  const bindPairedZoomControls = (
    rangeId: string,
    numId: string,
    kind: 'month' | 'week'
  ) => {
    const rangeEl = document.getElementById(rangeId) as HTMLInputElement | null;
    const numEl = document.getElementById(numId) as HTMLInputElement | null;
    const applyZoomPreview = (normZoom: number) => {
      if (kind === 'month') {
        AppState.calMonthlyZoom = normZoom;
        applyMonthlyZoomUI();
      } else {
        AppState.calWeeklyZoom = normZoom;
        applyWeeklyZoomUI();
      }
    };
    rangeEl?.addEventListener('input', () => {
      if (!isParametresModalSessionActive) return;
      const pct = Number(rangeEl.value) || 100;
      const normZoom = normalizeCalendarZoom(pct / 100, 1);
      if (numEl) numEl.value = String(normZoom);
      applyZoomPreview(normZoom);
    });
    numEl?.addEventListener('input', () => {
      if (!isParametresModalSessionActive || !numEl) return;
      if (numEl.value.trim() === '' || !Number.isFinite(Number(numEl.value))) return;
      const normZoom = normalizeCalendarZoom(numEl.value, 1);
      if (rangeEl) rangeEl.value = String(Math.round(normZoom * 100));
      applyZoomPreview(normZoom);
    });
    numEl?.addEventListener('change', () => {
      if (!isParametresModalSessionActive || !numEl) return;
      const normZoom = normalizeCalendarZoom(numEl.value, 1);
      numEl.value = String(normZoom);
      if (rangeEl) rangeEl.value = String(Math.round(normZoom * 100));
      applyZoomPreview(normZoom);
    });
  };
  bindPairedZoomControls('param-form-cal-month-zoom-range', 'param-form-cal-month-zoom', 'month');
  bindPairedZoomControls('param-form-cal-week-zoom-range', 'param-form-cal-week-zoom', 'week');

  document.getElementById('param-form-header-rows-vis')?.addEventListener('change', () => {
    if (!isParametresModalSessionActive) return;
    const cb = getUiCoreCallbacks();
    const nextVis: HeaderRowsVisibilityMap = {
      row2: false,
      row3: true,
      row4: true,
      row5: false,
      ...(AppState.parametres.header_rows_visibility || {}),
    };
    document
      .querySelectorAll<HTMLInputElement>('#param-form-header-rows-vis input[data-param-hdr-row]')
      .forEach((chk) => {
        const rk = chk.dataset.paramHdrRow as CollapsibleHeaderRowId | undefined;
        if (rk) nextVis[rk] = Boolean(chk.checked);
      });
    cb.applyHeaderRowsVisibilityToDOM?.(nextVis);
  });
  document.getElementById('btn-param-open-favorites-tab')?.addEventListener('click', () => {
    activeParamRefTab = 'favoris_menu';
    pendingRefDeleteId = null;
    renderParamRefTablesManager();
    document
      .getElementById('param-ref-tables-manager')
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  });
  document.getElementById('btn-param-open-custom-sort')?.addEventListener('click', () => {
    openCustomSortModal();
  });

  // Bornage immédiat >= 1 sur Fréquence / Intervalle par défaut et 1..60 sur Horizon
  ['param-form-default-rec-freq', 'param-form-default-rec-interval'].forEach((inpId) => {
    const inp = document.getElementById(inpId) as HTMLInputElement | null;
    inp?.addEventListener('change', () => {
      inp.value = String(normalizePositiveRecurrenceInt(inp.value, 1));
    });
  });
  document.getElementById('param-form-rec-horizon-months')?.addEventListener('change', (e) => {
    const inp = e.target as HTMLInputElement | null;
    if (inp) inp.value = String(normalizeRecurrenceHorizonMonths(inp.value, 12));
  });

  document
    .getElementById('param-form-jours-ouvres-auto')
    ?.addEventListener('change', syncBusinessDaysModalUI);
  document.getElementById('param-form-jours-non-travailles')?.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement | null;
    if (!target || target.type !== 'checkbox') return;
    const allBoxes = Array.from(
      document.querySelectorAll<HTMLInputElement>(
        '#param-form-jours-non-travailles input[type="checkbox"]'
      )
    );
    const checkedCount = allBoxes.filter((cb) => cb.checked).length;
    if (checkedCount >= 7) {
      target.checked = false;
      showToast('Au moins 1 jour travaillé par semaine doit rester disponible.', 'warning');
    }
    syncBusinessDaysModalUI();
  });

  document.getElementById('btn-param-reset-criteria-order')?.addEventListener('click', () => {
    confirmAndResetCriteriaOrder();
  });
  document.getElementById('btn-param-reset-elements-order')?.addEventListener('click', () => {
    confirmAndResetElementsManualOrder();
  });
  document.getElementById('btn-custom-sort-reset-elements-order')?.addEventListener('click', () => {
    confirmAndResetElementsManualOrder();
  });

  document.getElementById('btn-param-export-global-zip')?.addEventListener('click', () => {
    closeModal('modal-parametres');
    void openBatchExportZipModal();
  });
  document.getElementById('btn-param-import-global-zip')?.addEventListener('click', () => {
    closeModal('modal-parametres');
    triggerBatchImportZipPicker();
  });
}

export function confirmAndResetCriteriaOrder(): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  openConfirmDeleteModal(
    "Souhaitez-vous rétablir l'ordre alphabétique par défaut (A→Z) de toutes les tables de critères (Priorités, Statuts, Périodicités et Catégories) ? La disposition des boutons du menu, vos règles de tri personnalisé et l'ordre manuel des éléments des vues seront conservés.",
    () => {
      const resetAllFn =
        win?.AgendaLogic?.resetAllRefTablesOrderToAlphabetical ||
        resetAllRefTablesOrderToAlphabetical;
      AppState.refTables = resetAllFn(AppState.refTables);
      AppState.elements = sortElements(AppState.elements);
      refreshDynamicRefControls();
      AppState.dirty = true;
      void saveStateToStorage({ markDirty: true, immediate: true });
      win?.__notifyLocalTabSync?.();
      renderActiveView();
      renderParamRefTablesManager();
      syncParamLayoutAndSortSummaryUI();
      showToast('Ordre alphabétique (A→Z) des critères rétabli et synchronisé.', 'success');
    },
    {
      variant: 'reset',
      title: '↺ Réinitialiser les critères des paramètres',
      confirmLabel: '↺ Réinitialiser les critères',
    }
  );
}

export function confirmAndResetElementsManualOrder(): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  openConfirmDeleteModal(
    "Souhaitez-vous effacer uniquement l'ordre manuel par glisser-déposer des éléments et sous-éléments dans les vues ? La disposition des boutons du menu, l'ordre des critères des paramètres et vos règles de tri personnalisé seront conservés.",
    () => {
      const resetElementsFn =
        win?.AgendaLogic?.resetManualElementsOrder || resetManualElementsOrder;
      const res = resetElementsFn(AppState.elements);
      AppState.elements = res.elements;
      saveIntraDayOrderMap(AppState.activeAgendaId, {}, { persistState: false });
      if (parametresModalSnapshot) {
        parametresModalSnapshot.parametres.intra_day_order_map = {};
      }
      AppState.elements = sortElements(AppState.elements);
      AppState.dirty = true;
      void saveStateToStorage({ markDirty: true, immediate: true });
      win?.__notifyLocalTabSync?.();
      renderActiveView();
      syncParamLayoutAndSortSummaryUI();
      showToast('Ordre manuel des éléments réinitialisé et synchronisé.', 'success');
    },
    {
      variant: 'reset',
      title: "↺ Réinitialiser l'ordre des éléments",
      confirmLabel: '↺ Réinitialiser les éléments',
    }
  );
}

registerModalCloseHook((id) => {
  if (id === 'modal-personnes') {
    pendingElementActorReturnContext = null;
    clearPersonFormDraftOnCloseOrSubmit(false);
  } else if (id === 'modal-parametres') {
    if (isParametresModalSessionActive && !parametresModalCommitted) {
      rollbackParametresModalSnapshot();
    }
    isParametresModalSessionActive = false;
    parametresModalCommitted = false;
    parametresModalSnapshot = null;
    draftParamMenuFavoriteIds = null;
  } else if (id === 'modal-custom-sort') {
    if (isParametresModalSessionActive && parametresModalSnapshot) {
      parametresModalSnapshot.parametres.custom_sort_config = (
        AppState.customSortConfig || DEFAULT_SORT_CONFIG
      ).map((r) => ({ ...r }));
      syncParamLayoutAndSortSummaryUI();
    }
  }
});

export function syncModuleVisibilityInParametresDOM(): void {
  if (typeof document === 'undefined') return;
  if (!isEtatsModuleEnabledLocal()) {
    unmountEtatsManagerModal();
  }
  const modalEl = document.getElementById('modal-parametres');
  const container = document.getElementById('param-ref-tables-manager');
  if (container && (modalEl?.classList.contains('is-open') || container.children.length > 0)) {
    renderParamRefTablesManager();
  }
  refreshDynamicRefControls();
}

registerUiCoreCallbacks({
  renderPersonnesTable,
  openPersonModalFromElementActor,
  confirmAndResetCriteriaOrder,
  confirmAndResetElementsManualOrder,
  getParametresModalDraftSnapshot: buildDraftParametresFromModalForm,
  syncModuleVisibilityInDom: syncModuleVisibilityInParametresDOM,
});
