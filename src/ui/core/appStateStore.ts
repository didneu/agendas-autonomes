/**
 * @file src/ui/core/appStateStore.ts
 * @description Noyau d'état réactif central (`AppState`), constantes de clés `localStorage` historiques
 * (strictement préservées), utilitaires d'état multi-agendas, application d'un enregistrement d'agenda
 * et basculement synchrone instantané (`0 ms`).
 */

import {
  DEFAULT_INITIAL_AGENDA_ID,
  DEFAULT_INITIAL_AGENDA_NAME,
  DEFAULT_MAIN_MENU_FAVORITE_IDS,
  MAIN_MENU_FAVORITES_STORAGE_KEY,
  createDefaultReferenceTables,
  cloneReferenceTables,
  normalizeHexColor,
  normalizeMaxServerBackups,
  ensureReferenceTablesForElements,
  resolveRefItemForElement,
  migrateLegacyAgendaStatusesAndModules,
  normalizeEnabledModuleIds,
  isArchetypeModuleEnabled,
  getEtatCycleTemplate,
  applyEtatTemplateToList,
  purgeEtatsModuleData,
  createEmptyMultiCriteriaFilter,
  getEffectiveStatusSystemCode,
  getPrioritySortWeight,
  getElementCategoryIds,
  orderElementCategoryIdsByRefTable,
  getElementDescendantIds,
  getActiveDescendantIds,
  validateParentHierarchyTransition,
  purgeExpiredTrashElements,
  purgeObsoleteVirtualIntraDayKeys,
  getSubElementCounts,
  getSubElementCompletionRatio,
  getElementTreeNodeKind,
  formatElementTitleWithSubElementCount,
  createElementsHierarchyIndex,
  defaultIncrementalProjectionCache,
  collectActiveLeafElementKeysFromTree,
  countActiveLeafElementsInTree,
  filterActiveLeafElements,
  shiftElementDescendantsDates,
  shiftBulkMovedElementsDescendantsDates,
  countActiveElementsForAgenda,
  canDropElementOnDate as domainCanDropElementOnDate,
  reorderIntraDayElements as domainReorderIntraDayElements,
  filterElementsByDateRange as domainFilterElementsByDateRange,
  parseSavedShowOccurrences,
  normalizeCustomSortConfig,
  parseCustomSortConfigParam,
  parseHeaderLayoutParam,
  parseHeaderRowsVisibilityParam,
  parseMainMenuFavoritesParam,
  upgradeHeaderRowsVisibilityForLayout,
  normalizeNonWorkingDays as domainNormalizeNonWorkingDays,
  isSafeMediaUrl,
  normalizeMediaList,
  getPrimaryPhotoFromMedias,
  formatDateFR as domainFormatDateFR,
  formatDayHeaderFR as domainFormatDayHeaderFR,
  formatDateLongFR as domainFormatDateLongFR,
  sanitizeAgendaRelationalIntegrity,
  normalizeElementSchema,
  wasLegacySchemaMigrated,
  isPersistentErrorNotification,
  doesMultiCriteriaIncludeStatusCode,
  sortElements as domainSortElements,
  DEFAULT_MENU_BUTTON_SCALE,
  normalizeMenuButtonScale,
  DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
  normalizeElementBadgeButtonScale,
  DEFAULT_CHECKBOX_SIZE,
  normalizeCheckboxSize,
  DEFAULT_COLLAPSE_BUTTON_SIZE,
  normalizeCollapseButtonSize,
  normalizeCalendarZoom,
  normalizeIntraDayOrderMap,
  purgeDeletedFromIntraDayOrderMap,
  getElementIntraDayKey as domainGetElementIntraDayKey,
  DEFAULT_RECURRENCE_UNIT,
  DEFAULT_RECURRENCE_FREQUENCY,
  DEFAULT_RECURRENCE_INTERVAL,
  DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  normalizeRecurrenceUnit,
  normalizePositiveRecurrenceInt,
  normalizeRecurrenceHorizonMonths,
  formatElementDisplayTitle,
  formatRecurrenceHumanSummary,
  formatRecurrenceShortLabel,
  computeRecurrenceHorizonEndDate,
  validateRegexFilterPattern,
  parseBooleanSearchQuery,
  type AgendaElement,
  type Personne,
  type Parametres,
  type AgendaReferenceTables,
  type RefTableKind,
  type ExtendedRefTableKind,
  type RefTableItem,
  type EtatCycleTemplateId,
  type SortRule,
  type MultiCriteriaFilterState,
  type AppTheme,
  type HeaderLayoutMap,
  type HeaderRowsVisibilityMap,
  type MediaAttachment,
  type WeekdayName,
  type ElementFrameHeightLevel,
} from '../../logic.ts';

import { clayIconSvg } from './clay3dIcons.ts';

/* ==========================================================================
   CONSTANTES DE STOCKAGE LOCAL HISTORIQUES (RÉTROCOMPATIBILITÉ 100 % STRICTE)
   ========================================================================== */
export const STORAGE_KEY_ACTIVE_VIEW = 'agenda_v162_active_view';
export const STORAGE_KEY_HIDE_OCCURRENCES = 'agenda_v162_hide_occurrences';
export const STORAGE_KEY_SHOW_OCCURRENCES = 'agenda_v1626_show_occurrences';
export const STORAGE_KEY_SORT_CONFIG = 'agenda_v162_sort_config';
export const STORAGE_KEY_MENU_ORDERS = 'agenda_v1622_menu_orders';
export const STORAGE_KEY_HEADER_LAYOUT = 'agenda_v1632_header_layout';
export const LEGACY_STORAGE_KEYS_HEADER_LAYOUT = [
  'agenda_v1631_p2_header_layout',
  'agenda_v1631_p1_header_layout',
] as const;
export const STORAGE_KEY_HEADER_ROWS_VISIBILITY = 'agenda_v1632_header_rows_visibility';
export const LEGACY_STORAGE_KEYS_HEADER_ROWS_VISIBILITY = [
  'agenda_v1631_p2_header_rows_visibility',
  'agenda_v1631_header_rows_visibility',
] as const;
export const STORAGE_KEY_ELEMENT_COLOR_CRITERION = 'agenda_v1711_element_color_criterion';
export const LEGACY_STORAGE_KEY_COLOR_CRITERION = 'agenda_v1631_task_color_criterion';
export const STORAGE_KEY_ELEMENT_FRAME_HEIGHT = 'agenda_v1714_element_frame_height';
export const STORAGE_KEY_VIEW_FONT_FAMILY = 'agenda_v1716_view_font_family';
export const STORAGE_KEY_VIEW_FONT_SIZE = 'agenda_v1716_view_font_size';
export const STORAGE_KEY_MENU_BUTTON_SCALE = 'agenda_v1726_menu_button_scale';
export const STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE = 'agenda_v17224_element_badge_button_scale';
export const STORAGE_KEY_CHECKBOX_SIZE = 'agenda_v1726_checkbox_size';
export const STORAGE_KEY_COLLAPSE_BUTTON_SIZE = 'agenda_v1726_collapse_button_size';
export const STORAGE_KEY_INTRADAY_PREFIX = 'agenda_v1622_intraday_';
export const LEGACY_STORAGE_KEY_INTRADAY_V1711_PREFIX = 'mes_agendas_v1711_intraday_order_';
export const STORAGE_KEY_DND_NESTING = 'agenda_v1626_dnd_nesting';
export const STORAGE_KEY_GLOBAL_VIEW_ZOOM = 'agenda_v1730_global_view_zoom';

export const VALID_VIEWS = [
  'list_succinct',
  'list_etendu',
  'cal_daily',
  'cal_weekly',
  'cal_monthly',
  'cal_annual',
] as const;
export type ActiveViewId = (typeof VALID_VIEWS)[number];

export const MAX_MEDIA_ITEMS = 3;

export const TRASH_ICON_SVG_HTML = clayIconSvg('43B', { className: 'trash-icon-svg', size: 16 });

export const FR_WEEKDAY_ABBREV = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'] as const;
export const FR_WEEKDAY_LONG = [
  'dimanche',
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
] as const;
export const FR_MONTH_LONG = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

export const WEEKDAY_NAME_TO_INDEX: Record<string, number> = {
  Dimanche: 0,
  Lundi: 1,
  Mardi: 2,
  Mercredi: 3,
  Jeudi: 4,
  Vendredi: 5,
  Samedi: 6,
};

/* ==========================================================================
   REGISTRE DE RAPPELS INTER-COUCHES UI (ZÉRO CYCLE ENTRE MODULES)
   ========================================================================== */
export interface UiCoreCallbacks {
  // Enregistrés par persistenceAndSyncUi.ts / themeAndTypographyUi.ts / backupImportExportUi.ts
  saveStateToStorage?: (options?: {
    markDirty?: boolean;
    immediate?: boolean;
    agendaId?: string;
    skipCloudSchedule?: boolean;
  }) => Promise<void>;
  triggerSilentRemoteSyncCheck?: () => Promise<boolean | void>;
  normalizeAppThemeLocal?: (raw: unknown) => AppTheme;
  applyTheme?: (themeName: unknown, shouldSave?: boolean) => void;
  normalizeElementColorCriterionLocal?: (raw: unknown) => string;
  applyElementColorCriterionToDOM?: (criterion: unknown) => string;
  normalizeElementFrameHeightLocal?: (raw: unknown, fallback?: number) => number;
  applyElementFrameHeightToDOM?: (raw: unknown) => number;
  normalizeViewFontFamilyLocal?: (raw: unknown, fallback?: string) => string;
  normalizeViewFontSizeLocal?: (raw: unknown, fallback?: number) => number;
  applyViewTypographyToDOM?: (
    rawFamily?: unknown,
    rawSize?: unknown
  ) => { fontKey: string; fontSize: number; cssStack: string };
  normalizeMenuButtonScaleLocal?: (raw: unknown, fallback?: number) => number;
  normalizeElementBadgeButtonScaleLocal?: (raw: unknown, fallback?: number) => number;
  normalizeCheckboxSizeLocal?: (raw: unknown, fallback?: number) => number;
  normalizeCollapseButtonSizeLocal?: (raw: unknown, fallback?: number) => number;
  applyDisplaySizesToDOM?: (
    rawMenuScale?: unknown,
    rawCheckboxSize?: unknown,
    rawCollapseSize?: unknown,
    rawElementBadgeScale?: unknown
  ) => {
    menuButtonScale: number;
    elementBadgeButtonScale: number;
    checkboxSize: number;
    collapseButtonSize: number;
  };
  syncDisplaySizesModalUI?: () => void;
  openDisplaySizesModal?: () => void;
  applySavedCalendarZoomsToDOM?: () => void;
  buildAutonomousBackupFilename?: (agendaName?: string) => string;
  executeExportZipFromModal?: (customFilename?: string) => Promise<void>;

  // Enregistrés par les contrôleurs de vues et modales (Phases 5 & 6)
  renderActiveView?: () => void;
  renderListView?: () => void;
  patchSingleElementCard?: (
    elementId: number,
    prevSnapshot: AgendaElement | null | undefined,
    options?: { elementsLengthChanged?: boolean }
  ) => boolean;
  renderCalendarDailyView?: () => void;
  renderCalendarWeeklyView?: () => void;
  renderCalendarMonthlyView?: () => void;
  renderCalendarAnnualView?: () => void;
  updateMonthlyViewportFit?: () => void;
  updateCounters?: () => void;
  updateHeaderUI?: () => void;
  updateFilterModalCounts?: () => void;
  updateSelectAllCheckbox?: () => void;
  updateSelectionActionBar?: () => void;
  syncStickyHeaderOffsets?: () => void;
  syncHeaderSuccinctTreeButtonUI?: () => void;
  syncHeaderExpandCollapseToggleUI?: () => void;
  refreshMultiCriteriaFilterUI?: () => void;
  syncSearchControlsUI?: () => void;
  renderHeaderFrameHeightPopover?: () => void;
  renderHeaderFontSizePopover?: () => void;
  normalizeHeaderLayoutLocal?: (raw: unknown) => HeaderLayoutMap;
  applyHeaderLayoutToDOM?: (layout: HeaderLayoutMap) => void;
  setCurrentHeaderLayout?: (layout: HeaderLayoutMap) => void;
  normalizeHeaderRowsVisibilityLocal?: (raw: unknown) => HeaderRowsVisibilityMap;
  applyHeaderRowsVisibilityToDOM?: (vis: HeaderRowsVisibilityMap) => void;
  setCurrentHeaderRowsVisibility?: (vis: HeaderRowsVisibilityMap) => void;
  refreshDynamicRefControls?: () => void;
  sortElements?: (
    elements: AgendaElement[],
    customConfig?: SortRule[] | null,
    intraDayOrderMap?: Record<string, number>,
    refTables?: AgendaReferenceTables
  ) => AgendaElement[];
  applyUnifiedFilters?: (elements: AgendaElement[]) => AgendaElement[];
  getFilteredElements?: () => AgendaElement[];
  getDailyElementsForDate?: (date: Date) => AgendaElement[];
  buildNestedElementTreeLocal?: (
    visibleElements: AgendaElement[],
    allElements?: AgendaElement[],
    options?: Record<string, unknown>
  ) => any[];
  renderPersonnesTable?: () => void;
  renderAgendasList?: () => void;
  updateStorageSecurityUI?: () => void;
  getSelectedVaultPersistenceOptions?: () => any;
  openStartupStorageErrorModal?: (failure: {
    reasonCode?: string;
    diagnosticTitle?: string;
    leadMessage?: string;
    diagnosticMessage?: string;
  }) => void;
  openModal?: (modalId: string) => void;
  closeModal?: (modalId: string) => void;
  openElementModal?: (
    elementId?: number | null,
    defaultDate?: string | null,
    defaultParentId?: number | null
  ) => void;
  toggleElementComplete?: (id: number) => void;
  confirmDeleteElementById?: (id: number) => void;
  openAgendaTransferModal?: (elementIds: number[]) => void;
  openMediaViewerModal?: (
    medias: MediaAttachment[],
    startIndex?: number,
    contextTitle?: string
  ) => void;
  openFilterModal?: () => void;
  updateFilterLiveSummaryUI?: () => void;
  renderRegexPreview?: (patternStr?: string) => void;
  confirmAndResetHeaderMenuLayout?: () => void;
  confirmAndResetCriteriaOrder?: () => void;
  confirmAndResetElementsManualOrder?: () => void;
  enhanceSingleButtonIconDOM?: (btn: HTMLElement | null) => void;
  openConfirmDeleteModal?: (
    message: string,
    onConfirm: (mode?: string) => void | Promise<void>,
    options?: Record<string, unknown>
  ) => void;
  openPersonModalFromElementActor?: (options: {
    selectId: string;
    mode: 'edit' | 'create';
    personId?: number | null;
    defaultRole?: string;
  }) => void;
  hideTouchTooltipImmediate?: () => void;
  clearUnlockedTouchTextElement?: () => void;
  getParametresModalDraftSnapshot?: () => Parametres;
  openModulesSelectionModal?: () => void;
  openEtatsManagerModal?: () => void;
  unmountEtatsManagerModal?: () => void;
  syncModuleVisibilityInDom?: () => void;
}

const registeredCallbacks: UiCoreCallbacks = {};

export function registerUiCoreCallbacks(partial: Partial<UiCoreCallbacks>): void {
  Object.assign(registeredCallbacks, partial);
}

export function getUiCoreCallbacks(): UiCoreCallbacks {
  return registeredCallbacks;
}

/* ==========================================================================
   VALEURS INITIALES PAR DÉFAUT & ÉTAT CENTRAL `AppState`
   ========================================================================== */
export const INITIAL_PARAMETRES: Parametres & Record<string, any> = {
  liste_nom: DEFAULT_INITIAL_AGENDA_NAME,
  liste_fichier: `${DEFAULT_INITIAL_AGENDA_NAME}.zip`,
  dernier_mois: new Date().getMonth(),
  interface_mode: 'étendu',
  langue: 'fr',
  fuseau_horaire: '',
  suppression_jours: 7,
  notifications_actives: true,
  notifications_muette: false,
  '1er_jour_semaine': 'Lundi',
  sauvegarde_auto_delai_minutes: 5,
  theme: 'sombre',
  jours_ouvres_auto: true,
  jours_non_travailles: ['Samedi', 'Dimanche'],
  nb_max_elements_jour: 5,
  header_layout: {
    row1: [
      'hdr-logo',
      'hdr-storage-auth',
      'hdr-sync-badge',
      'hdr-agenda-selector',
      'hdr-rename-agenda',
      'hdr-total-elements',
      'hdr-exit-save',
    ],
    row1_right: ['hdr-row-visibility'],
    row2: [],
    row2_right: [],
    row3: [
      'hdr-hide-completed',
      'hdr-hide-occurrences',
      'hdr-select-all',
      'hdr-dnd-nesting',
      'hdr-succinct-tree',
      'hdr-toggle-expand-all',
      'hdr-frame-height',
      'hdr-font-size',
      'hdr-display-sizes',
    ],
    row3_right: ['hdr-multifilter', 'hdr-custom-sort'],
    row4_left: ['hdr-main-menu'],
    row4_center: ['hdr-select-views'],
    row4_right: ['hdr-new-element', 'hdr-quick-voice'],
    row5_left: [],
    row5_right: [],
  },
  header_rows_visibility: {
    row2: false,
    row3: true,
    row4: true,
    row5: false,
  },
  custom_sort_config: [
    { field: 'date_prevue', direction: 'asc' },
    { field: 'ordre', direction: 'asc' },
    { field: 'priorite', direction: 'desc' },
    { field: 'statut', direction: 'asc' },
    { field: 'categorie', direction: 'asc' },
    { field: 'titre_element', direction: 'asc' },
    { field: 'desc', direction: 'asc' },
    { field: 'notes', direction: 'asc' },
  ],
  element_color_criterion: 'priorites',
  element_frame_height: 3,
  view_font_family: 'system',
  view_font_size: 13,
  menu_button_scale: DEFAULT_MENU_BUTTON_SCALE,
  element_badge_button_scale: DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
  checkbox_size: DEFAULT_CHECKBOX_SIZE,
  collapse_button_size: DEFAULT_COLLAPSE_BUTTON_SIZE,
  calendar_month_zoom: 1,
  calendar_week_zoom: 1,
  intra_day_order_map: {},
  max_server_backups: 10,
  main_menu_favorites: [...DEFAULT_MAIN_MENU_FAVORITE_IDS],
  default_recurrence_unit: DEFAULT_RECURRENCE_UNIT,
  default_recurrence_frequency: DEFAULT_RECURRENCE_FREQUENCY,
  default_recurrence_interval: DEFAULT_RECURRENCE_INTERVAL,
  recurrence_projection_horizon_months: DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
};

export const INITIAL_PERSONNES: Personne[] = [
  { id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: 'Responsable' },
];

export const INITIAL_ELEMENTS: AgendaElement[] = [];

export const DEFAULT_SORT_CONFIG: SortRule[] = [
  { field: 'date_prevue', direction: 'asc' },
  { field: 'ordre', direction: 'asc' },
  { field: 'priorite', direction: 'desc' },
  { field: 'statut', direction: 'asc' },
  { field: 'categorie', direction: 'asc' },
  { field: 'titre_element', direction: 'asc' },
  { field: 'desc', direction: 'asc' },
  { field: 'notes', direction: 'asc' },
];

export const SORT_CRITERIA_LABELS: Record<string, string> = {
  date_prevue: 'Date prévue',
  prochaine_occurrence: 'Prochaine occurrence active',
  periodicite_unite_frequence: 'Périodicité (Unité puis fréquence)',
  ordre: 'Ordre manuel (glisser / monter-descendre)',
  priorite: 'Priorité (ordre des Paramètres)',
  statut: 'Statut opérationnel (ordre des Paramètres)',
  categorie: 'Catégorie (ordre des Paramètres)',
  titre_element: "Titre de l'élément",
  duree_prevue: 'Durée prévue',
  desc: 'Description',
  notes: 'Notes',
};

export const FALLBACK_REF_TABLES: AgendaReferenceTables = {
  priorites: [
    { id: 'prio_important', nom: 'Important', couleur: '#16a34a', systemCode: 'important', ordre: 1 },
    { id: 'prio_normale', nom: 'Normale', couleur: '#64748b', systemCode: 'normale', ordre: 2 },
    { id: 'prio_super_critique', nom: 'Super Critique', couleur: '#9333ea', systemCode: 'super_critique', ordre: 3 },
    { id: 'prio_urgent', nom: 'Urgent', couleur: '#2563eb', systemCode: 'urgent', ordre: 4 },
  ],
  statuts: [
    { id: 'stat_active', nom: 'Activé', couleur: '#2563eb', systemCode: 'active', ordre: 1 },
    { id: 'stat_blocage', nom: 'Bloqué', couleur: '#dc2626', systemCode: 'blocage', ordre: 2 },
    { id: 'stat_en_attente', nom: 'En attente', couleur: '#f59e0b', systemCode: 'en_attente', ordre: 3 },
    { id: 'stat_nouveau', nom: 'Nouveau', couleur: '#eab308', systemCode: 'nouveau', ordre: 4 },
    { id: 'stat_reporte', nom: 'Reporté', couleur: '#8b5cf6', systemCode: 'reporte', ordre: 5 },
    { id: 'stat_supprime', nom: 'Supprimé', couleur: '#64748b', systemCode: 'supprime', ordre: 6 },
    { id: 'stat_termine', nom: 'Terminé', couleur: '#16a34a', systemCode: 'termine', ordre: 7 },
  ],
  categories: [
    { id: 'cat_administratif', nom: 'Administratif & Finances', couleur: '#f59e0b', ordre: 1 },
    { id: 'cat_client', nom: 'Client & Commercial', couleur: '#0ea5e9', ordre: 2 },
    { id: 'cat_general', nom: 'Général', couleur: '#64748b', ordre: 3 },
    { id: 'cat_informatique', nom: 'Informatique & Sécurité', couleur: '#2563eb', ordre: 4 },
    { id: 'cat_logistique', nom: 'Logistique & Événementiel', couleur: '#ec4899', ordre: 5 },
    { id: 'cat_personnel', nom: 'Personnel & Quotidien', couleur: '#10b981', ordre: 6 },
    { id: 'cat_projet', nom: 'Projet', couleur: '#8b5cf6', ordre: 7 },
    { id: 'cat_travail', nom: 'Pilotage & Équipe', couleur: '#3b82f6', ordre: 8 },
  ],
};

export function createDefaultRefTablesLocal(): AgendaReferenceTables {
  try {
    return createDefaultReferenceTables();
  } catch {
    return {
      priorites: FALLBACK_REF_TABLES.priorites.map((it) => ({ ...it })),
      statuts: FALLBACK_REF_TABLES.statuts.map((it) => ({ ...it })),
      categories: FALLBACK_REF_TABLES.categories.map((it) => ({ ...it })),
    };
  }
}

export const DND_NESTING_HEADER_LOCKED_TITLE =
  'Imbrication élément / sous-élément désactivée (glisser-déposer verrouillé)';
export const DND_NESTING_HEADER_ACTIVE_TITLE =
  'Imbrication élément / sous-élément activée (glisser-déposer actif)';
export const DND_NESTING_MENU_LOCKED_TITLE =
  'Imbrication élément / sous-élément : Désactivée (réordonnancement seul)';
export const DND_NESTING_MENU_ACTIVE_TITLE =
  'Imbrication élément / sous-élément : Activée (création de sous-éléments)';
export const DND_NESTING_MENU_LOCKED_LABEL = 'Imbrication Glisser-Déposer : Désactivée';
export const DND_NESTING_MENU_ACTIVE_LABEL = 'Imbrication Glisser-Déposer : Activée';

export function loadSavedDndNesting(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_DND_NESTING, 'locked');
    }
  } catch {
    // Ignore storage unavailability
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY_DND_NESTING);
    }
  } catch {
    // Ignore storage unavailability
  }
  return false;
}

export function loadSavedActiveView(): ActiveViewId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_ACTIVE_VIEW) as ActiveViewId | null;
    if (saved && (VALID_VIEWS as readonly string[]).includes(saved)) {
      return saved === 'list_etendu' ? 'list_succinct' : saved;
    }
  } catch {
    // Ignore
  }
  return 'list_succinct';
}

export function persistActiveView(view: string): void {
  try {
    if (view && (VALID_VIEWS as readonly string[]).includes(view)) {
      localStorage.setItem(STORAGE_KEY_ACTIVE_VIEW, view);
    }
  } catch {
    // Ignore
  }
}

export function loadSavedHideOccurrences(): boolean {
  try {
    const savedShow = localStorage.getItem(STORAGE_KEY_SHOW_OCCURRENCES);
    const legacyHide = localStorage.getItem(STORAGE_KEY_HIDE_OCCURRENCES);
    return !parseSavedShowOccurrences(savedShow, legacyHide);
  } catch {
    return false;
  }
}

export function normalizeCustomSortConfigLocal(config: unknown): SortRule[] {
  try {
    return normalizeCustomSortConfig(config);
  } catch {
    return DEFAULT_SORT_CONFIG.map((r) => ({ ...r }));
  }
}

export function loadCustomSortConfig(): SortRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SORT_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeCustomSortConfigLocal(parsed);
      }
    }
  } catch {
    // Ignore
  }
  return DEFAULT_SORT_CONFIG.map((r) => ({ ...r }));
}

export function loadIntraDayOrderMap(agendaId: string): Record<string, number> {
  try {
    const clean = (agendaId || DEFAULT_INITIAL_AGENDA_ID).toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    const rawPrimary = localStorage.getItem(STORAGE_KEY_INTRADAY_PREFIX + clean);
    if (rawPrimary) {
      return normalizeIntraDayOrderMap(rawPrimary);
    }
    const rawLegacy =
      localStorage.getItem(LEGACY_STORAGE_KEY_INTRADAY_V1711_PREFIX + clean) ||
      localStorage.getItem(LEGACY_STORAGE_KEY_INTRADAY_V1711_PREFIX + (agendaId || DEFAULT_INITIAL_AGENDA_ID));
    if (rawLegacy) {
      return normalizeIntraDayOrderMap(rawLegacy);
    }
  } catch {
    // Ignore
  }
  return {};
}

export function saveIntraDayOrderMap(
  agendaId: string,
  mapObj: Record<string, number>,
  options: { persistState?: boolean } = {}
): Record<string, number> {
  const normalized = normalizeIntraDayOrderMap(mapObj);
  try {
    const clean = (agendaId || DEFAULT_INITIAL_AGENDA_ID).toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    localStorage.setItem(STORAGE_KEY_INTRADAY_PREFIX + clean, JSON.stringify(normalized));
  } catch {
    // Ignore
  }
  if (AppState && (!agendaId || agendaId === AppState.activeAgendaId)) {
    AppState.intraDayOrderMap = { ...normalized };
    if (AppState.parametres && typeof AppState.parametres === 'object') {
      AppState.parametres.intra_day_order_map = { ...normalized };
    }
    if (options.persistState !== false) {
      AppState.dirty = true;
      const win = typeof window !== 'undefined' ? (window as any) : undefined;
      win?.OfflineDB?.markDirty?.();
      const cb = getUiCoreCallbacks();
      void cb.saveStateToStorage?.({ markDirty: true });
    }
  }
  return normalized;
}

export function shouldAutoStartVoiceDictation(search: string, hash = ''): boolean {
  const normalizeActionValue = (val: string | null) => {
    if (!val || typeof val !== 'string') return '';
    return val
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  };

  const hasDicteeQueryParam = (queryStr: string) => {
    if (!queryStr || typeof queryStr !== 'string') return false;
    try {
      const cleaned = queryStr.startsWith('?') ? queryStr.slice(1) : queryStr;
      if (!cleaned) return false;
      const params = new URLSearchParams(cleaned);
      return normalizeActionValue(params.get('action')) === 'dictee';
    } catch {
      return false;
    }
  };

  if (hasDicteeQueryParam(search)) return true;

  if (hash && typeof hash === 'string') {
    const qIndex = hash.indexOf('?');
    if (qIndex !== -1 && hasDicteeQueryParam(hash.slice(qIndex))) {
      return true;
    }
    const rawHash = hash.replace(/^#\/?/, '');
    if (rawHash.includes('=') && hasDicteeQueryParam(rawHash)) {
      return true;
    }
  }

  return false;
}

export const INITIAL_DICTEE_REQUESTED =
  typeof window !== 'undefined'
    ? shouldAutoStartVoiceDictation(window.location.search, window.location.hash)
    : false;

export interface PreSearchTreeSnapshot {
  expandedSubElements: string[];
  collapsedSubElements: string[];
  collapsedBranchKeys: string[];
  filterCollapsedSubElements: string[];
  expandedElements: any[];
  expandedListControls: any[];
  expandedDailyElements: any[];
  expandedDailyControls: any[];
  headerExpandAllMode?: 'expand' | 'collapse';
}

export interface AppStateShape {
  activeAgendaId: string;
  parametres: Parametres & Record<string, any>;
  personnes: Personne[];
  elements: AgendaElement[];
  refTables: AgendaReferenceTables;
  activeView: string;
  expandedElements: Set<any>;
  expandedListControls: Set<any>;
  expandedDailyElements: Set<any>;
  expandedDailyControls: Set<any>;
  expandedSubElements: Set<string>;
  collapsedSubElements: Set<string>;
  collapsedBranchKeys: Set<string>;
  filterCollapsedSubElements: Set<string>;
  expandedElementCategories: Set<string>;
  lastFilterSignature: string;
  lastRenderedViewKey: string | null;
  _hasLoadedInitialAgenda: boolean;
  _isApplyingRemote?: boolean;
  _preserveTreeStateOnNextFilterPass?: boolean;
  dirty?: boolean;
  currentFilter: string;
  filterPersonId: number | null;
  filterCategoryId: string;
  multiCriteriaFilter: MultiCriteriaFilterState;
  multiCriteriaExpandedGroups: { header: Set<string>; [k: string]: Set<string> };
  regexFilter: RegExp | null;
  searchRawInput: string;
  searchActiveQuery: string;
  searchIsRegexMode: boolean;
  searchRegexError: string;
  searchSyntaxWarning: string;
  searchDirectMatchRealIds: Set<number>;
  searchDirectMatchKeys: Set<string>;
  searchAncestorBranchRealIds: Set<number>;
  preSearchTreeSnapshot: PreSearchTreeSnapshot | null;
  hideCompleted: boolean;
  hideRecurrences: boolean;
  allowDndNesting: boolean;
  lastVisibleCount: number;
  customSortConfig: SortRule[];
  intraDayOrderMap: Record<string, number>;
  calDate: Date;
  viewZoom: number;
  calMonthlyZoom: number;
  calWeeklyZoom: number;
  headerExpandAllMode?: 'expand' | 'collapse';
  autosaveIntervalId: ReturnType<typeof setInterval> | null;
  remotePullIntervalId?: ReturnType<typeof setInterval> | null;
}

export const AppState: AppStateShape = {
  activeAgendaId: DEFAULT_INITIAL_AGENDA_ID,
  parametres: { ...INITIAL_PARAMETRES },
  personnes: [],
  elements: [],
  refTables: createDefaultRefTablesLocal(),
  activeView: typeof localStorage !== 'undefined' ? loadSavedActiveView() : 'list_succinct',
  expandedElements: new Set(),
  expandedListControls: new Set(),
  expandedDailyElements: new Set(),
  expandedDailyControls: new Set(),
  expandedSubElements: new Set(),
  collapsedSubElements: new Set(),
  collapsedBranchKeys: new Set(),
  filterCollapsedSubElements: new Set(),
  expandedElementCategories: new Set(),
  lastFilterSignature: '',
  lastRenderedViewKey: null,
  _hasLoadedInitialAgenda: false,
  currentFilter: 'toutes',
  filterPersonId: null,
  filterCategoryId: '',
  multiCriteriaFilter: createEmptyMultiCriteriaFilter({ parametres: INITIAL_PARAMETRES }),
  multiCriteriaExpandedGroups: {
    header: new Set(),
  },
  regexFilter: null,
  searchRawInput: '',
  searchActiveQuery: '',
  searchIsRegexMode: false,
  searchRegexError: '',
  searchSyntaxWarning: '',
  searchDirectMatchRealIds: new Set<number>(),
  searchDirectMatchKeys: new Set<string>(),
  searchAncestorBranchRealIds: new Set<number>(),
  preSearchTreeSnapshot: null,
  hideCompleted: true,
  hideRecurrences: typeof localStorage !== 'undefined' ? loadSavedHideOccurrences() : false,
  allowDndNesting: loadSavedDndNesting(),
  lastVisibleCount: 0,
  customSortConfig: typeof localStorage !== 'undefined' ? loadCustomSortConfig() : DEFAULT_SORT_CONFIG.map((r) => ({ ...r })),
  intraDayOrderMap: typeof localStorage !== 'undefined' ? loadIntraDayOrderMap(DEFAULT_INITIAL_AGENDA_ID) : {},
  calDate: new Date(),
  viewZoom: 1.0,
  calMonthlyZoom: 1.0,
  calWeeklyZoom: 1.0,
  autosaveIntervalId: null,
};

export function isTextSearchQueryActive(): boolean {
  if (AppState.searchIsRegexMode) {
    return Boolean(AppState.regexFilter);
  }
  return Boolean(AppState.searchActiveQuery && AppState.searchActiveQuery.trim() !== '') || Boolean(AppState.regexFilter);
}

export function capturePreSearchTreeSnapshotIfNeeded(): void {
  if (AppState.preSearchTreeSnapshot !== null) {
    return;
  }
  AppState.preSearchTreeSnapshot = {
    expandedSubElements: Array.from(AppState.expandedSubElements),
    collapsedSubElements: Array.from(AppState.collapsedSubElements),
    collapsedBranchKeys: Array.from(AppState.collapsedBranchKeys),
    filterCollapsedSubElements: Array.from(AppState.filterCollapsedSubElements),
    expandedElements: Array.from(AppState.expandedElements),
    expandedListControls: Array.from(AppState.expandedListControls),
    expandedDailyElements: Array.from(AppState.expandedDailyElements),
    expandedDailyControls: Array.from(AppState.expandedDailyControls),
    headerExpandAllMode: AppState.headerExpandAllMode,
  };
}

export function restorePreSearchTreeSnapshot(): boolean {
  const snap = AppState.preSearchTreeSnapshot;
  if (!snap) return false;

  AppState.expandedSubElements.clear();
  snap.expandedSubElements.forEach((k) => AppState.expandedSubElements.add(k));

  AppState.collapsedSubElements.clear();
  snap.collapsedSubElements.forEach((k) => AppState.collapsedSubElements.add(k));

  AppState.collapsedBranchKeys.clear();
  snap.collapsedBranchKeys.forEach((k) => AppState.collapsedBranchKeys.add(k));

  AppState.filterCollapsedSubElements.clear();
  snap.filterCollapsedSubElements.forEach((k) => AppState.filterCollapsedSubElements.add(k));

  AppState.expandedElements.clear();
  snap.expandedElements.forEach((k) => AppState.expandedElements.add(k));

  AppState.expandedListControls.clear();
  snap.expandedListControls.forEach((k) => AppState.expandedListControls.add(k));

  AppState.expandedDailyElements.clear();
  snap.expandedDailyElements.forEach((k) => AppState.expandedDailyElements.add(k));

  AppState.expandedDailyControls.clear();
  snap.expandedDailyControls.forEach((k) => AppState.expandedDailyControls.add(k));

  AppState.headerExpandAllMode = snap.headerExpandAllMode;
  AppState.preSearchTreeSnapshot = null;
  AppState._preserveTreeStateOnNextFilterPass = true;
  return true;
}

function triggerPostSearchRerender(): void {
  const cb = getUiCoreCallbacks();
  cb.syncSearchControlsUI?.();
  cb.renderActiveView?.();
  cb.updateHeaderUI?.();
  cb.updateFilterModalCounts?.();
  cb.syncSearchControlsUI?.();
}

export function handleSearchFieldTyping(rawValue: string): void {
  const val = typeof rawValue === 'string' ? rawValue : '';
  AppState.searchRawInput = val;

  // En mode Regex exclusif : la frappe ordinaire ne déclenche ni évaluation Regex ni re-filtrage
  if (AppState.searchIsRegexMode) {
    getUiCoreCallbacks().syncSearchControlsUI?.();
    return;
  }

  AppState.searchRegexError = '';
  AppState.regexFilter = null;
  const trimmed = val.trim();

  if (!trimmed) {
    AppState.searchActiveQuery = '';
    AppState.searchSyntaxWarning = '';
    AppState.searchDirectMatchRealIds.clear();
    AppState.searchDirectMatchKeys.clear();
    AppState.searchAncestorBranchRealIds.clear();
    restorePreSearchTreeSnapshot();
    triggerPostSearchRerender();
    return;
  }

  capturePreSearchTreeSnapshotIfNeeded();
  const parsed = parseBooleanSearchQuery(val);
  AppState.searchActiveQuery = val;
  AppState.searchSyntaxWarning = parsed.hasSyntaxAnomaly ? parsed.syntaxWarning : '';
  triggerPostSearchRerender();
}

export function commitSearchSubmission(explicitRawValue?: string): {
  isValid: boolean;
  errorMessage: string;
} {
  if (typeof explicitRawValue === 'string') {
    AppState.searchRawInput = explicitRawValue;
  }
  const raw = AppState.searchRawInput || '';
  const trimmed = raw.trim();

  if (!AppState.searchIsRegexMode) {
    handleSearchFieldTyping(raw);
    return { isValid: true, errorMessage: '' };
  }

  if (!trimmed) {
    AppState.regexFilter = null;
    AppState.searchActiveQuery = '';
    AppState.searchRegexError = '';
    AppState.searchSyntaxWarning = '';
    AppState.searchDirectMatchRealIds.clear();
    AppState.searchDirectMatchKeys.clear();
    AppState.searchAncestorBranchRealIds.clear();
    restorePreSearchTreeSnapshot();
    triggerPostSearchRerender();
    return { isValid: true, errorMessage: '' };
  }

  const check = validateRegexFilterPattern(trimmed);
  if (!check.isValid || !check.regex) {
    AppState.searchRegexError = check.errorMessage;
    AppState.searchSyntaxWarning = '';
    getUiCoreCallbacks().syncSearchControlsUI?.();
    return { isValid: false, errorMessage: check.errorMessage };
  }

  capturePreSearchTreeSnapshotIfNeeded();
  AppState.searchRegexError = '';
  AppState.searchSyntaxWarning = '';
  AppState.regexFilter = check.regex;
  AppState.searchActiveQuery = trimmed;
  triggerPostSearchRerender();
  return { isValid: true, errorMessage: '' };
}

export function setSearchRegexMode(nextIsRegex: boolean): {
  isValid: boolean;
  errorMessage: string;
} {
  const targetMode = Boolean(nextIsRegex);
  if (AppState.searchIsRegexMode === targetMode) {
    getUiCoreCallbacks().syncSearchControlsUI?.();
    return {
      isValid: !AppState.searchRegexError,
      errorMessage: AppState.searchRegexError || '',
    };
  }

  AppState.searchIsRegexMode = targetMode;
  if (targetMode) {
    AppState.searchSyntaxWarning = '';
    if (AppState.searchRawInput.trim() !== '') {
      return commitSearchSubmission(AppState.searchRawInput);
    }
    AppState.regexFilter = null;
    AppState.searchActiveQuery = '';
    AppState.searchRegexError = '';
    getUiCoreCallbacks().syncSearchControlsUI?.();
    return { isValid: true, errorMessage: '' };
  }

  AppState.searchRegexError = '';
  AppState.regexFilter = null;
  handleSearchFieldTyping(AppState.searchRawInput);
  return { isValid: true, errorMessage: '' };
}

export function resetActiveSearchAndRestoreTree(): void {
  AppState.searchRawInput = '';
  AppState.searchActiveQuery = '';
  AppState.regexFilter = null;
  AppState.searchRegexError = '';
  AppState.searchSyntaxWarning = '';
  AppState.searchDirectMatchRealIds.clear();
  AppState.searchDirectMatchKeys.clear();
  AppState.searchAncestorBranchRealIds.clear();
  restorePreSearchTreeSnapshot();
  triggerPostSearchRerender();
}

if (typeof window !== 'undefined') {
  (window as any).AppState = AppState;
}

export function saveCustomSortConfig(config: unknown): SortRule[] {
  const normalized = normalizeCustomSortConfigLocal(config);
  try {
    localStorage.setItem(STORAGE_KEY_SORT_CONFIG, JSON.stringify(normalized));
  } catch {
    // Ignore
  }
  if (AppState && AppState.parametres) {
    AppState.parametres.custom_sort_config = normalized.map((r) => ({ ...r }));
  }
  return normalized;
}

/* ==========================================================================
   FONCTIONS UTILITAIRES, DATES, PRESSE-PAPIERS & NOTIFICATIONS TOAST
   ========================================================================== */
export function resolveValidIanaTimeZone(rawTz?: unknown): string | null {
  const tz = typeof rawTz === 'string' ? rawTz.trim() : '';
  if (!tz) return null;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

export function getTodayISO(now: Date = new Date()): string {
  const tz = resolveValidIanaTimeZone(AppState.parametres?.fuseau_horaire);
  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(now);
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const day = parts.find((p) => p.type === 'day')?.value;
      if (y && m && day && /^\d{4}-\d{2}-\d{2}$/.test(`${y}-${m}-${day}`)) {
        return `${y}-${m}-${day}`;
      }
    } catch {
      // Fallback to local clock
    }
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getNowDateInActiveTimezone(now: Date = new Date()): Date {
  const iso = getTodayISO(now);
  const [y, m, d] = iso.split('-').map(Number);
  if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
    return new Date(y, m - 1, d);
  }
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function formatCurrentTimeInActiveTimezone(now: Date = new Date()): string {
  const tz = resolveValidIanaTimeZone(AppState.parametres?.fuseau_horaire);
  const locale = AppState.parametres?.langue === 'en' ? 'en-GB' : 'fr-FR';
  try {
    return now.toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
      ...(tz ? { timeZone: tz } : {}),
    });
  } catch {
    return now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
}

export function formatDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateFR(input: string | Date | null | undefined): string {
  if (!input) return '';
  return domainFormatDateFR(input);
}

export function formatDayHeaderFR(input: string | Date | null | undefined): string {
  if (!input) return '';
  return domainFormatDayHeaderFR(input);
}

export function formatDateLongFR(input: string | Date | null | undefined, includeWeekday = true): string {
  if (!input) return '';
  return domainFormatDateLongFR(input, includeWeekday);
}

export function escapeHtml(str: unknown): string {
  if (!str && str !== 0) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export async function copyTextToClipboardReliable(text: unknown): Promise<boolean> {
  const str = String(text ?? '');
  if (!str) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch {
      // Fallback execCommand
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.setAttribute('readonly', 'readonly');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

export function renderPersistentInlineError(el: HTMLElement | null, message: unknown): void {
  if (!el) return;
  const msgText = String(message ?? '').trim();
  if (!msgText) {
    el.innerHTML = '';
    el.style.display = 'none';
    delete el.dataset.persistentError;
    return;
  }
  el.dataset.persistentError = '1';
  el.style.display = 'block';
  el.innerHTML = '';

  const row = document.createElement('div');
  row.className = 'inline-persistent-error-row';

  const span = document.createElement('span');
  span.className = 'inline-persistent-error-text';
  span.textContent = msgText;

  const actions = document.createElement('span');
  actions.className = 'inline-error-actions';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'inline-error-action-btn';
  copyBtn.textContent = '📋 Copier';
  copyBtn.title = "Copier ce message d'erreur dans le presse-papiers";
  copyBtn.setAttribute('aria-label', "Copier ce message d'erreur");
  copyBtn.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    const ok = await copyTextToClipboardReliable(msgText);
    copyBtn.textContent = ok ? '✓ Copié' : 'Sélectionnez le texte';
    setTimeout(() => {
      if (copyBtn.isConnected) copyBtn.textContent = '📋 Copier';
    }, 2000);
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'inline-error-action-btn';
  closeBtn.textContent = '✕';
  closeBtn.title = "Fermer ce message d'erreur";
  closeBtn.setAttribute('aria-label', "Fermer ce message d'erreur");
  closeBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    el.innerHTML = '';
    el.style.display = 'none';
    delete el.dataset.persistentError;
  });

  actions.appendChild(copyBtn);
  actions.appendChild(closeBtn);
  row.appendChild(span);
  row.appendChild(actions);
  el.appendChild(row);
}

export function clearTransientToastsDOM(): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('toast-container');
  if (!container) return;
  container.querySelectorAll('.toast-msg.toast-transient').forEach((el) => el.remove());
}

export function applyDocumentLanguageToDOM(rawLang?: unknown): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const clean = String(rawLang ?? AppState.parametres?.langue ?? 'fr')
    .trim()
    .toLowerCase();
  document.documentElement.lang = clean.startsWith('en') ? 'en' : 'fr';
}

export function applyInterfaceModeExpansionState(mode: 'succinct' | 'étendu'): void {
  const cleanMode = mode === 'succinct' ? 'succinct' : 'étendu';
  if (typeof document !== 'undefined' && document.body) {
    document.body.setAttribute('data-interface-mode', cleanMode);
  }
  if (cleanMode === 'succinct') {
    AppState.expandedElements.clear();
    AppState.expandedListControls.clear();
    AppState.expandedDailyElements.clear();
    AppState.expandedDailyControls.clear();
  } else {
    (AppState.elements || []).forEach((el) => {
      if (el && !el.isTrash && !el.isVirtualRecurrence && el.id_element > 0) {
        const stCode = getEffectiveStatusSystemCode(el, AppState.refTables);
        if (stCode !== 'supprime') {
          AppState.expandedElements.add(el.id_element);
          AppState.expandedDailyElements.add(el.id_element);
          const intraKey = `real:${el.id_element}`;
          AppState.expandedListControls.add(intraKey);
          AppState.expandedDailyControls.add(intraKey);
        }
      }
    });
  }
  getUiCoreCallbacks().syncHeaderSuccinctTreeButtonUI?.();
}

export function resetAllListAndDailyExpandedCards(): void {
  AppState.expandedElements.clear();
  AppState.expandedListControls.clear();
  AppState.expandedDailyElements.clear();
  AppState.expandedDailyControls.clear();
}

export function isListCardExpanded(element: AgendaElement | null | undefined): boolean {
  if (!element) return false;
  const key = getElementIntraDayKey(element);
  if (element.isVirtualRecurrence) {
    return Boolean(key && AppState.expandedListControls.has(key));
  }
  return (
    (Boolean(key) && AppState.expandedListControls.has(key)) ||
    (element.id_element > 0 && AppState.expandedElements.has(element.id_element))
  );
}

export function setListCardExpanded(
  element: AgendaElement | null | undefined,
  expanded: boolean
): void {
  if (!element) return;
  const key = getElementIntraDayKey(element);
  if (expanded) {
    if (key) AppState.expandedListControls.add(key);
    if (!element.isVirtualRecurrence && element.id_element > 0) {
      AppState.expandedElements.add(element.id_element);
    }
  } else {
    if (key) AppState.expandedListControls.delete(key);
    if (!element.isVirtualRecurrence && element.id_element > 0) {
      AppState.expandedElements.delete(element.id_element);
    } else if (element.id_element < 0) {
      AppState.expandedElements.delete(element.id_element);
    }
  }
}

export function isDailyCardExpanded(element: AgendaElement | null | undefined): boolean {
  if (!element) return false;
  const key = getElementIntraDayKey(element);
  if (element.isVirtualRecurrence) {
    return Boolean(key && AppState.expandedDailyControls.has(key));
  }
  return (
    (Boolean(key) && AppState.expandedDailyControls.has(key)) ||
    (element.id_element > 0 && AppState.expandedDailyElements.has(element.id_element))
  );
}

export function setDailyCardExpanded(
  element: AgendaElement | null | undefined,
  expanded: boolean
): void {
  if (!element) return;
  const key = getElementIntraDayKey(element);
  if (expanded) {
    if (key) AppState.expandedDailyControls.add(key);
    if (!element.isVirtualRecurrence && element.id_element > 0) {
      AppState.expandedDailyElements.add(element.id_element);
    }
  } else {
    if (key) AppState.expandedDailyControls.delete(key);
    if (!element.isVirtualRecurrence && element.id_element > 0) {
      AppState.expandedDailyElements.delete(element.id_element);
    } else if (element.id_element < 0) {
      AppState.expandedDailyElements.delete(element.id_element);
    }
  }
}

export function applyTrashRetentionPurgeLocal(nowMs: number = Date.now()): number {
  if (!Array.isArray(AppState.elements) || AppState.elements.length === 0) return 0;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const purgeFn = win?.AgendaLogic?.purgeExpiredTrashElements || purgeExpiredTrashElements;
  const res = purgeFn(
    AppState.elements,
    AppState.parametres?.suppression_jours ?? 7,
    AppState.refTables,
    nowMs
  );
  if (res.purgedIds.length === 0 && res.stampedCount === 0) {
    return 0;
  }
  AppState.elements = res.elements;
  if (res.purgedIds.length > 0) {
    for (const pid of res.purgedIds) {
      AppState.expandedElements.delete(pid);
      AppState.expandedDailyElements.delete(pid);
      const rk = `real:${pid}`;
      AppState.expandedListControls.delete(rk);
      AppState.expandedDailyControls.delete(rk);
      if (AppState.intraDayOrderMap) {
        delete AppState.intraDayOrderMap[rk];
      }
    }
    if (AppState.intraDayOrderMap) {
      AppState.intraDayOrderMap = purgeObsoleteVirtualIntraDayKeys(AppState.intraDayOrderMap, res.purgedIds);
      saveIntraDayOrderMap(AppState.activeAgendaId, AppState.intraDayOrderMap, { persistState: false });
    }
    defaultIncrementalProjectionCache.clear();
    win?.OfflineDB?.recordDeletedElementIds?.(AppState.activeAgendaId, res.purgedIds);
  }
  return res.purgedIds.length;
}

export function showToast(message: unknown, type = 'info'): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('toast-container');
  if (!container) return;
  const msgStr = String(message ?? '');
  const normType = type === 'error' ? 'danger' : type || 'info';
  const isPersistentError = isPersistentErrorNotification(msgStr, type);

  if (!isPersistentError && normType !== 'warning' && AppState.parametres?.notifications_actives === false) {
    return;
  }

  if (!isPersistentError) {
    const transients = container.querySelectorAll('.toast-msg.toast-transient');
    if (transients.length >= 3) {
      transients[0].remove();
    }
  }

  const toast = document.createElement('div');
  if (isPersistentError) {
    toast.className = `toast-msg toast-${normType} toast-persistent-error`;
    toast.setAttribute('role', 'alert');
    toast.setAttribute('aria-live', 'assertive');

    const body = document.createElement('div');
    body.className = 'toast-msg-body';
    body.textContent = msgStr;

    const actions = document.createElement('div');
    actions.className = 'toast-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'toast-action-btn toast-copy-btn';
    copyBtn.textContent = '📋 Copier';
    copyBtn.title = "Copier l'intégralité du message d'erreur dans le presse-papiers";
    copyBtn.setAttribute('aria-label', 'Copier le message d’erreur');
    copyBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const ok = await copyTextToClipboardReliable(msgStr);
      copyBtn.textContent = ok ? '✓ Copié' : 'Ctrl+C';
      setTimeout(() => {
        if (copyBtn.isConnected) copyBtn.textContent = '📋 Copier';
      }, 2000);
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-action-btn toast-close-btn';
    closeBtn.textContent = '✕';
    closeBtn.title = "Fermer ce message d'erreur";
    closeBtn.setAttribute('aria-label', "Fermer ce message d'erreur");
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      toast.remove();
    });

    actions.appendChild(copyBtn);
    actions.appendChild(closeBtn);
    toast.appendChild(body);
    toast.appendChild(actions);
    container.appendChild(toast);
    return;
  }

  const isMuted = Boolean(AppState.parametres?.notifications_muette);
  toast.className = `toast-msg toast-${normType} toast-transient${isMuted ? ' toast-muted' : ''}`;
  toast.setAttribute('aria-live', isMuted ? 'off' : 'polite');
  toast.textContent = msgStr;
  container.appendChild(toast);
  const displayMs = isMuted ? 1800 : 3200;
  setTimeout(() => {
    if (!toast.isConnected) return;
    toast.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    setTimeout(() => toast.remove(), 350);
  }, displayMs);
}

let globalRuntimeErrorsBound = false;
export function bindGlobalRuntimeErrorToasts(): void {
  if (globalRuntimeErrorsBound || typeof window === 'undefined') return;
  globalRuntimeErrorsBound = true;
  window.addEventListener('error', (ev) => {
    const msg = String(ev?.error?.message || ev?.message || '').trim();
    if (!msg || /ResizeObserver loop/i.test(msg)) return;
    showToast('Erreur inattendue : ' + msg, 'danger');
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev?.reason;
    if (reason && reason.name === 'AbortError') return;
    const msg = String(reason?.message || reason || '').trim();
    if (!msg || /ResizeObserver loop/i.test(msg)) return;
    showToast('Erreur asynchrone non gérée : ' + msg, 'danger');
  });
}

/* ==========================================================================
   HELPERS MÉDIAS, DATES OUVRÉES, ACTEURS & HIÉRARCHIE PARTAGÉE
   ========================================================================== */
export function isSafeMediaUrlLocal(rawUrl: unknown): boolean {
  return isSafeMediaUrl(rawUrl);
}

export function sanitizeHexColorLocal(raw: unknown, fallback = '#64748b'): string {
  return normalizeHexColor(raw, fallback);
}

export function normalizeMediaListLocal(
  rawMedias: unknown,
  legacyPhoto?: string,
  maxItems = MAX_MEDIA_ITEMS
): MediaAttachment[] {
  return normalizeMediaList(rawMedias, legacyPhoto, maxItems);
}

export function getPrimaryPhotoFromMediasLocal(medias: unknown, fallbackPhoto?: string): string {
  return getPrimaryPhotoFromMedias(medias as MediaAttachment[] | undefined, fallbackPhoto);
}

export function extractFinalSpeechTranscript(results: any, startIndex = 0): string {
  if (!results || typeof results.length !== 'number' || results.length <= 0) return '';
  const begin = Math.max(0, Math.trunc(startIndex));
  const finals: string[] = [];
  for (let i = begin; i < results.length; i++) {
    const res = results[i];
    if (!res || res.isFinal !== true) continue;
    const transcript = (res[0]?.transcript || '').trim();
    if (transcript) finals.push(transcript);
  }
  return finals.join(' ').replace(/\s+/g, ' ').trim();
}

export function extractLatestSpeechTranscript(results: any, startIndex = 0): string {
  if (!results || typeof results.length !== 'number' || results.length <= 0) return '';
  const begin = Math.max(0, Math.trunc(startIndex));
  const parts: string[] = [];
  for (let i = begin; i < results.length; i++) {
    const res = results[i];
    if (!res) continue;
    const transcript = (res[0]?.transcript || '').trim();
    if (transcript) parts.push(transcript);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export function computeReorderedIds<T>(
  ids: readonly T[],
  draggedId: T,
  targetId: T,
  position: 'before' | 'after' = 'before'
): T[] {
  if (!draggedId || !targetId || draggedId === targetId) return [...ids];
  const draggedIdx = ids.indexOf(draggedId);
  const targetIdx = ids.indexOf(targetId);
  if (draggedIdx === -1 || targetIdx === -1) return [...ids];
  const next = [...ids];
  const [moved] = next.splice(draggedIdx, 1);
  const newTargetIdx = next.indexOf(targetId);
  const insertAt = position === 'after' ? newTargetIdx + 1 : newTargetIdx;
  next.splice(insertAt, 0, moved);
  return next;
}

export function getElementIntraDayKey(element: AgendaElement | null | undefined): string {
  if (!element) return '';
  return domainGetElementIntraDayKey(element);
}

export function canDropElementOnDate(element: AgendaElement | null | undefined, targetDate: string): boolean {
  if (!element) return false;
  return domainCanDropElementOnDate(element, targetDate);
}

export function reorderIntraDayElements(
  dayElements: AgendaElement[],
  draggedKey: string,
  targetKey: string,
  position: 'before' | 'after' = 'before',
  existingMap: Record<string, number> = {},
  orderDirection: 'asc' | 'desc' = 'asc'
) {
  return domainReorderIntraDayElements(dayElements, draggedKey, targetKey, position, existingMap, orderDirection);
}

export function filterElementsByDateRange(
  elements: AgendaElement[],
  startDate: string,
  endDate: string
): AgendaElement[] {
  return domainFilterElementsByDateRange(elements, startDate, endDate, AppState?.refTables);
}

let longPressSuppressClickUntil = 0;
let longPressSuppressedScope: Element | null = null;

export function isLongPressSuppressingClick(targetEl?: unknown): boolean {
  if (Date.now() >= longPressSuppressClickUntil) return false;
  if (!longPressSuppressedScope || !(targetEl instanceof Element)) return true;
  return longPressSuppressedScope === targetEl || longPressSuppressedScope.contains(targetEl);
}

export function suppressPostPointerDragClick(scopeEl: Element | null): void {
  if (!scopeEl || typeof window === 'undefined') return;
  longPressSuppressedScope = scopeEl;
  longPressSuppressClickUntil = Date.now() + 140;
  const swallowSyntheticClick = (ev: MouseEvent) => {
    const tgt = ev.target instanceof Element ? ev.target : null;
    if (tgt && (scopeEl === tgt || scopeEl.contains(tgt))) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    longPressSuppressClickUntil = 0;
    longPressSuppressedScope = null;
    window.removeEventListener('click', swallowSyntheticClick, true);
  };
  window.addEventListener('click', swallowSyntheticClick, true);
  setTimeout(() => {
    if (longPressSuppressedScope === scopeEl) {
      longPressSuppressClickUntil = 0;
      longPressSuppressedScope = null;
    }
    window.removeEventListener('click', swallowSyntheticClick, true);
  }, 140);
}

export function normalizeMaxElementsPerDayValue(raw: unknown, fallback = 5): number {
  const fb =
    Number.isFinite(Number(fallback)) && Number(fallback) >= 1
      ? Math.min(999, Math.trunc(Number(fallback)))
      : 5;
  if (raw === undefined || raw === null || raw === '') return fb;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fb;
  return Math.max(1, Math.min(999, Math.trunc(n)));
}

export function normalizeNonWorkingDays(
  raw: unknown,
  fallback: WeekdayName[] = ['Samedi', 'Dimanche']
): WeekdayName[] {
  return domainNormalizeNonWorkingDays(raw, fallback);
}

export function getBusinessDaysConfig(): { enabled: boolean; nonWorkingDays: WeekdayName[] } {
  const p = AppState.parametres || INITIAL_PARAMETRES;
  return {
    enabled: p.jours_ouvres_auto !== false,
    nonWorkingDays: normalizeNonWorkingDays(p.jours_non_travailles, ['Samedi', 'Dimanche']),
  };
}

function clearActiveEtatFiltersIfNeeded(validEtatIds?: Set<string>): void {
  const etatsEnabled = isEtatsModuleEnabledLocal();
  if (!etatsEnabled) {
    if (AppState.multiCriteriaFilter) {
      delete AppState.multiCriteriaFilter.etats;
      delete AppState.multiCriteriaFilter.filter_etats;
    }
    AppState.multiCriteriaExpandedGroups?.header?.delete('etats');
    if (
      typeof AppState.currentFilter === 'string' &&
      (AppState.currentFilter.startsWith('etat:') || AppState.currentFilter.startsWith('etatId:'))
    ) {
      AppState.currentFilter = 'toutes';
    }
    return;
  }

  if (validEtatIds) {
    if (Array.isArray(AppState.multiCriteriaFilter?.etats) && AppState.multiCriteriaFilter.etats.length > 0) {
      AppState.multiCriteriaFilter.etats = AppState.multiCriteriaFilter.etats.filter(
        (id) => id === '__none__' || validEtatIds.has(String(id))
      );
    }
    if (
      Array.isArray(AppState.multiCriteriaFilter?.filter_etats) &&
      AppState.multiCriteriaFilter.filter_etats.length > 0
    ) {
      AppState.multiCriteriaFilter.filter_etats = AppState.multiCriteriaFilter.filter_etats.filter(
        (id) => id === '__none__' || validEtatIds.has(String(id))
      );
    }
    if (typeof AppState.currentFilter === 'string' && AppState.currentFilter.startsWith('etatId:')) {
      const targetId = AppState.currentFilter.slice(7).trim();
      if (targetId && targetId !== '__none__' && !validEtatIds.has(targetId)) {
        AppState.currentFilter = 'toutes';
      }
    }
  }
}

export function syncRefTablesAndElements(): void {
  const migrated = migrateLegacyAgendaStatusesAndModules(
    AppState.refTables,
    AppState.elements,
    AppState.parametres
  );
  AppState.parametres = {
    ...(AppState.parametres || INITIAL_PARAMETRES),
    ...migrated.parametres,
  };
  if (!isArchetypeModuleEnabled(AppState.parametres, 'etats_personnalises')) {
    delete AppState.parametres.etats_template_id;
  }

  const sanitized = sanitizeAgendaRelationalIntegrity({
    parametres: AppState.parametres,
    personnes: AppState.personnes,
    elements: migrated.elements,
    refTables: migrated.refTables,
  });
  AppState.personnes = sanitized.personnes;
  AppState.elements = sanitized.elements;
  AppState.refTables = sanitized.refTables;

  const validEtatIds = new Set((AppState.refTables?.etats || []).map((e) => String(e.id)));
  clearActiveEtatFiltersIfNeeded(validEtatIds);

  const validPersonIdStrings = new Set((AppState.personnes || []).map((p) => String(p.id_personne)));
  if (Array.isArray(AppState.multiCriteriaFilter?.personnes) && AppState.multiCriteriaFilter.personnes.length > 0) {
    AppState.multiCriteriaFilter.personnes = AppState.multiCriteriaFilter.personnes.filter(
      (id) => id === '__none__' || validPersonIdStrings.has(String(id))
    );
  }
  if (AppState.filterPersonId != null && !validPersonIdStrings.has(String(AppState.filterPersonId))) {
    AppState.filterPersonId = null;
  }

  const aliveIds = (AppState.elements || [])
    .filter((el) => el && !el.isVirtualRecurrence && el.id_element > 0)
    .map((el) => el.id_element);
  const prunedIntraDay = purgeDeletedFromIntraDayOrderMap(
    AppState.intraDayOrderMap || AppState.parametres?.intra_day_order_map,
    { aliveRealIds: aliveIds }
  );
  AppState.intraDayOrderMap = prunedIntraDay;
  if (AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.intra_day_order_map = { ...prunedIntraDay };
  }
}

export function isEtatsModuleEnabledLocal(): boolean {
  return (
    isArchetypeModuleEnabled(AppState.parametres, 'etats_personnalises') ||
    normalizeEnabledModuleIds(AppState.parametres?.enabled_modules).includes('etats_personnalises')
  );
}

function normalizeEtatLookupKeyLocal(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function reconcileElementsAgainstEtatsList(
  elements: AgendaElement[],
  nextEtats: readonly RefTableItem[]
): AgendaElement[] {
  const byId = new Map<string, RefTableItem>();
  const byName = new Map<string, RefTableItem>();
  for (const item of nextEtats) {
    if (!item) continue;
    byId.set(item.id, item);
    const key = normalizeEtatLookupKeyLocal(item.nom);
    if (key && !byName.has(key)) {
      byName.set(key, item);
    }
  }
  return (elements || []).map((el) => {
    if (!el || typeof el !== 'object') return el;
    const rawId = typeof el.etatId === 'string' ? el.etatId.trim() : '';
    const rawNom = typeof el.etat === 'string' ? el.etat.trim() : '';
    if (!rawId && !rawNom) {
      return el;
    }
    const matched =
      (rawId ? byId.get(rawId) : undefined) ||
      (rawNom ? byName.get(normalizeEtatLookupKeyLocal(rawNom)) : undefined);
    if (matched) {
      return { ...el, etatId: matched.id, etat: matched.nom };
    }
    const nextEl: AgendaElement = { ...el, etatId: null };
    delete nextEl.etat;
    return nextEl;
  });
}

function markAgendaDirtyAndRefreshEtatsUI(): void {
  defaultIncrementalProjectionCache.clear();
  AppState.dirty = true;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  win?.OfflineDB?.markDirty?.();
  const cb = getUiCoreCallbacks();
  cb.syncModuleVisibilityInDom?.();
  cb.refreshDynamicRefControls?.();
  cb.refreshMultiCriteriaFilterUI?.();
  cb.updateHeaderUI?.();
  cb.updateCounters?.();
  cb.renderActiveView?.();
  void cb.saveStateToStorage?.({ markDirty: true });
}

export function activateEtatsModuleLocal(
  templateId: string = 'standard',
  mergeMode: 'replace' | 'merge' = 'merge'
): RefTableItem[] {
  const tpl = getEtatCycleTemplate(templateId) || getEtatCycleTemplate('standard');
  const resolvedTemplateId: EtatCycleTemplateId = (tpl?.id || 'standard') as EtatCycleTemplateId;

  if (!AppState.parametres || typeof AppState.parametres !== 'object') {
    AppState.parametres = { ...INITIAL_PARAMETRES };
  }
  const nextModules = normalizeEnabledModuleIds(AppState.parametres.enabled_modules);
  if (!nextModules.includes('etats_personnalises')) {
    nextModules.push('etats_personnalises');
  }
  AppState.parametres.enabled_modules = nextModules;
  AppState.parametres.etats_template_id = resolvedTemplateId;

  const currentEtats = Array.isArray(AppState.refTables?.etats) ? AppState.refTables.etats : undefined;
  const nextEtats = applyEtatTemplateToList(currentEtats, resolvedTemplateId, mergeMode);
  AppState.refTables = {
    ...(AppState.refTables || createDefaultRefTablesLocal()),
    etats: nextEtats,
  };
  AppState.elements = reconcileElementsAgainstEtatsList(AppState.elements, nextEtats);

  syncRefTablesAndElements();
  markAgendaDirtyAndRefreshEtatsUI();
  return AppState.refTables.etats || [];
}

export function applyEtatTemplateToActiveAgendaLocal(
  templateId: string,
  mode: 'replace' | 'merge' = 'replace'
): RefTableItem[] {
  const tpl = getEtatCycleTemplate(templateId) || getEtatCycleTemplate('standard');
  const resolvedTemplateId: EtatCycleTemplateId = (tpl?.id || 'standard') as EtatCycleTemplateId;

  if (!AppState.parametres || typeof AppState.parametres !== 'object') {
    AppState.parametres = { ...INITIAL_PARAMETRES };
  }
  const nextModules = normalizeEnabledModuleIds(AppState.parametres.enabled_modules);
  if (!nextModules.includes('etats_personnalises')) {
    nextModules.push('etats_personnalises');
  }
  AppState.parametres.enabled_modules = nextModules;
  AppState.parametres.etats_template_id = resolvedTemplateId;

  const nextEtats = applyEtatTemplateToList(AppState.refTables?.etats, resolvedTemplateId, mode);
  AppState.refTables = {
    ...(AppState.refTables || createDefaultRefTablesLocal()),
    etats: nextEtats,
  };
  AppState.elements = reconcileElementsAgainstEtatsList(AppState.elements, nextEtats);

  syncRefTablesAndElements();
  markAgendaDirtyAndRefreshEtatsUI();
  return AppState.refTables.etats || [];
}

export function deactivateAndPurgeEtatsModuleLocal(): void {
  const purged = purgeEtatsModuleData(AppState.refTables, AppState.elements, AppState.parametres);
  AppState.refTables = purged.refTables as AgendaReferenceTables;
  AppState.elements = purged.elements;
  AppState.parametres = purged.parametres as Parametres & Record<string, any>;

  clearActiveEtatFiltersIfNeeded();
  syncRefTablesAndElements();
  markAgendaDirtyAndRefreshEtatsUI();
}

export function findRefItem(kind: ExtendedRefTableKind, valueOrId: unknown): RefTableItem | null {
  const fallbackList = kind === 'etats' ? [] : FALLBACK_REF_TABLES[kind] || [];
  const list = AppState.refTables?.[kind] || fallbackList;
  const raw = String(valueOrId ?? '').trim();
  if (!raw) return null;
  return (
    list.find((it: RefTableItem) => it.id === raw) ||
    list.find((it: RefTableItem) => (it.nom || '').toLowerCase() === raw.toLowerCase()) ||
    null
  );
}

export function resolveRefItemBySystemCode(
  kind: RefTableKind,
  systemCode: string,
  fallbackNom?: string
): RefTableItem | null {
  const list = AppState.refTables?.[kind] || FALLBACK_REF_TABLES[kind] || [];
  return (
    list.find((it: RefTableItem) => it.systemCode === systemCode) ||
    (fallbackNom ? list.find((it: RefTableItem) => (it.nom || '').toLowerCase() === fallbackNom.toLowerCase()) : null) ||
    list[0] ||
    null
  );
}

export function getElementRefItem(
  kind: ExtendedRefTableKind,
  element: AgendaElement | null | undefined
): RefTableItem | null {
  if (!element) return null;
  if (kind === 'etats' && (!isEtatsModuleEnabledLocal() || !Array.isArray(AppState.refTables?.etats))) {
    return null;
  }
  return resolveRefItemForElement(AppState.refTables, kind, element);
}

export function getElementStatusCode(element: AgendaElement | null | undefined): string {
  if (!element) return 'active';
  if (element.isTrash) return 'supprime';
  return getEffectiveStatusSystemCode(element, AppState.refTables);
}

export function getPriorityWeight(
  element: AgendaElement | null | undefined,
  refTablesOverride = AppState?.refTables
): number {
  if (!element) return 0;
  return getPrioritySortWeight(element, refTablesOverride);
}

export function getElementCategoriesMeta(
  element: AgendaElement | null | undefined
): Array<{ id: string; nom: string; couleur: string }> {
  if (!element) return [];
  const rawCatIds = getElementCategoryIds(element);
  if (!rawCatIds || rawCatIds.length === 0) return [];
  const catIds = orderElementCategoryIdsByRefTable(rawCatIds, AppState.refTables?.categories);
  const list: Array<{ id: string; nom: string; couleur: string }> = [];
  for (const cid of catIds) {
    const cat = findRefItem('categories', cid);
    if (cat) {
      list.push({
        id: cat.id,
        nom: cat.nom,
        couleur: sanitizeHexColorLocal(cat.couleur, '#64748b'),
      });
    }
  }
  return list;
}

export function formatPersonName(idOrObj: number | Personne | null | undefined): string {
  if (!idOrObj) return 'Non assigné';
  let p: Personne | undefined;
  if (typeof idOrObj === 'object') {
    p = idOrObj;
  } else {
    p = AppState.personnes.find((x) => x.id_personne === Number(idOrObj));
  }
  if (!p) return 'Acteur #' + (typeof idOrObj === 'object' ? (idOrObj as Personne).id_personne || '' : idOrObj);
  const nom = (p.nom || '').trim();
  const prenom = (p.prenom || '').trim();
  let res = '';
  if (nom && prenom) {
    res = `${nom} ${prenom}`;
  } else if (prenom) {
    res = prenom;
  } else if (nom) {
    res = nom;
  } else if (p.entreprise) {
    res = p.entreprise;
  }
  return res || `Acteur #${p.id_personne}`;
}

export function doesMultiCriteriaIncludeStatusCodeLocal(systemCode: string): boolean {
  const mc = AppState.multiCriteriaFilter;
  if (!mc || !Array.isArray(mc.statuts) || mc.statuts.length === 0) return false;
  return doesMultiCriteriaIncludeStatusCode(mc, AppState.refTables, systemCode as any);
}

export function isTrashFilterActiveLocal(): boolean {
  const fk = AppState.currentFilter || 'toutes';
  if (fk === 'supprimees' || fk === 'statut_supprime' || fk === 'statId:stat_supprime') return true;
  return doesMultiCriteriaIncludeStatusCodeLocal('supprime');
}

export function isCompletedFilterActiveLocal(): boolean {
  const fk = AppState.currentFilter || 'toutes';
  if (fk === 'terminees' || fk === 'statut_termine' || fk === 'statId:stat_termine') return true;
  if (fk.startsWith('statId:')) {
    const st = findRefItem('statuts', fk.slice(7));
    if (st?.systemCode === 'termine') return true;
  }
  return doesMultiCriteriaIncludeStatusCodeLocal('termine');
}

export function areCompletedElementsDisplayedLocal(): boolean {
  return !AppState.hideCompleted || isCompletedFilterActiveLocal() || isTrashFilterActiveLocal();
}

export function countActiveElementsForAgendaLocal(elements: AgendaElement[]): number {
  return countActiveElementsForAgenda(elements);
}

export function collectActiveLeafElementKeysFromTreeLocal(
  nodes: any[],
  customOpts: { includeTrashed?: boolean; includeCompleted?: boolean } | null = null
): Set<string> {
  const includeTrashed =
    customOpts && typeof customOpts.includeTrashed === 'boolean'
      ? customOpts.includeTrashed
      : isTrashFilterActiveLocal();
  const includeCompleted =
    customOpts && typeof customOpts.includeCompleted === 'boolean'
      ? customOpts.includeCompleted
      : areCompletedElementsDisplayedLocal();
  const res = collectActiveLeafElementKeysFromTree(nodes, AppState.refTables, {
    includeTrashed,
    includeCompleted,
  });
  return res instanceof Set ? res : new Set(Array.isArray(res) ? res : []);
}

export function countActiveLeafElementsInTreeLocal(
  nodes: any[],
  customOpts: { includeTrashed?: boolean; includeCompleted?: boolean } | null = null
): number {
  const includeTrashed =
    customOpts && typeof customOpts.includeTrashed === 'boolean'
      ? customOpts.includeTrashed
      : isTrashFilterActiveLocal();
  const includeCompleted =
    customOpts && typeof customOpts.includeCompleted === 'boolean'
      ? customOpts.includeCompleted
      : areCompletedElementsDisplayedLocal();
  return countActiveLeafElementsInTree(nodes, AppState.refTables, {
    includeTrashed,
    includeCompleted,
  });
}

export function filterActiveLeafElementsLocal(
  candidates: AgendaElement[],
  allElements: AgendaElement[] = AppState.elements,
  customOpts: { includeTrashed?: boolean; includeCompleted?: boolean } | null = null
): AgendaElement[] {
  const includeTrashed =
    customOpts && typeof customOpts.includeTrashed === 'boolean'
      ? customOpts.includeTrashed
      : isTrashFilterActiveLocal();
  const includeCompleted =
    customOpts && typeof customOpts.includeCompleted === 'boolean'
      ? customOpts.includeCompleted
      : areCompletedElementsDisplayedLocal();
  return filterActiveLeafElements(candidates, allElements, AppState.refTables, {
    includeTrashed,
    includeCompleted,
  });
}

export function shiftElementDescendantsDatesLocal(
  parentElementId: number,
  oldDate: string,
  newDate: string
): number {
  if (!parentElementId || !oldDate || !newDate || oldDate === newDate) return 0;
  const res = shiftElementDescendantsDates(AppState.elements, parentElementId, oldDate, newDate);
  if (res && res.shiftedCount > 0) {
    AppState.elements = res.elements;
    return res.shiftedCount;
  }
  return 0;
}

export function shiftBulkMovedElementsDescendantsDatesLocal(
  movedEntries: Array<{ id: number; oldDate: string; newDate: string }>,
  protectedSelectedIds?: Iterable<number> | null
): number {
  if (!Array.isArray(movedEntries) || movedEntries.length === 0) return 0;
  const res = shiftBulkMovedElementsDescendantsDates(AppState.elements, movedEntries, protectedSelectedIds);
  if (res && res.shiftedCount > 0) {
    AppState.elements = res.elements;
    return res.shiftedCount;
  }
  return 0;
}

export function getAllDescendantIdsLocal(
  rootIds: readonly number[],
  elementsList: AgendaElement[] = AppState.elements
): number[] {
  return getElementDescendantIds(elementsList || [], rootIds);
}

export function getActiveDescendantIdsLocal(
  rootIds: readonly number[],
  elementsList: AgendaElement[] = AppState.elements
): number[] {
  return getActiveDescendantIds(elementsList || [], rootIds, AppState.refTables);
}

export function validateParentTransitionLocal(
  targetIds: readonly number[],
  action: 'complete' | 'trash' | 'permanent' = 'complete',
  elementsList: AgendaElement[] = AppState.elements
) {
  return validateParentHierarchyTransition(elementsList || [], targetIds, action, AppState.refTables);
}

export function getSubElementCountsLocal(
  elementOrId: AgendaElement | number,
  elementsList: AgendaElement[] = AppState.elements,
  includeTrashed = isTrashFilterActiveLocal()
) {
  return getSubElementCounts(elementsList || [], elementOrId, AppState.refTables, {
    includeTrashedInTotal: Boolean(includeTrashed),
  });
}

export function getElementTreeNodeKindLocal(
  elementOrId: AgendaElement | number,
  elementsList: AgendaElement[] = AppState.elements,
  includeTrashed = isTrashFilterActiveLocal()
): 'branch' | 'leaf' {
  return getElementTreeNodeKind(elementsList || [], elementOrId, AppState.refTables, {
    includeTrashedInTotal: Boolean(includeTrashed),
  });
}

export function getSubElementCompletionRatioLocal(
  elementOrId: AgendaElement | number,
  elementsList: AgendaElement[] = AppState.elements,
  includeTrashed = isTrashFilterActiveLocal()
) {
  return getSubElementCompletionRatio(elementsList || [], elementOrId, AppState.refTables, {
    includeTrashedInTotal: Boolean(includeTrashed),
  });
}

export function createElementsHierarchyIndexLocal(
  elementsList: AgendaElement[] = AppState.elements,
  includeTrashed = isTrashFilterActiveLocal()
) {
  if (elementsList === AppState.elements) {
    return defaultIncrementalProjectionCache.getHierarchyIndex(elementsList || [], AppState.refTables, {
      includeTrashedInTotal: Boolean(includeTrashed),
    });
  }
  return createElementsHierarchyIndex(elementsList || [], AppState.refTables, {
    includeTrashedInTotal: Boolean(includeTrashed),
  });
}

export function resolveEffectiveRealIdLocal(element: AgendaElement | null | undefined): number {
  if (!element) return 0;
  if (element.isVirtualRecurrence && (element.parent_element_id ?? 0) > 0) {
    return Math.trunc(element.parent_element_id!);
  }
  return element.id_element > 0 ? Math.trunc(element.id_element) : 0;
}

export function getFormattedElementTitleLocal(
  element: AgendaElement | null | undefined,
  elementsList: AgendaElement[] = AppState.elements,
  node: any = null,
  hierarchyIndex: any = null
): string {
  if (!element) return '';
  let counts: { totalSubElements: number; activeSubElements: number };
  if (node && typeof node.totalSubElementCount === 'number' && typeof node.activeSubElementCount === 'number') {
    counts = { totalSubElements: node.totalSubElementCount, activeSubElements: node.activeSubElementCount };
  } else if (hierarchyIndex?.leafCountsById) {
    const rid = resolveEffectiveRealIdLocal(element);
    counts = (rid > 0 ? hierarchyIndex.leafCountsById.get(rid) : null) || {
      totalSubElements: 0,
      activeSubElements: 0,
    };
  } else {
    counts = getSubElementCountsLocal(element, elementsList);
  }
  const displayedCount =
    node && typeof node.displayedSubElementCount === 'number'
      ? node.displayedSubElementCount
      : areCompletedElementsDisplayedLocal()
      ? counts.totalSubElements
      : counts.activeSubElements;
  return formatElementTitleWithSubElementCount(
    formatElementDisplayTitle(element),
    counts.totalSubElements,
    displayedCount
  );
}

export function getElementRecurrenceLabelLocal(
  element: AgendaElement | null | undefined,
  short = false
): string {
  if (!element) return 'Unique';
  return short
    ? formatRecurrenceShortLabel(element, AppState.refTables)
    : formatRecurrenceHumanSummary(element, AppState.refTables);
}

export function getRecurrenceHorizonEndDateLocal(fromDate: Date = new Date()): Date {
  return computeRecurrenceHorizonEndDate(
    fromDate,
    AppState.parametres?.recurrence_projection_horizon_months
  );
}

export function sortElementsWithAppState(elements: AgendaElement[]): AgendaElement[] {
  const cb = getUiCoreCallbacks();
  if (typeof cb.sortElements === 'function') {
    return cb.sortElements(elements);
  }
  return domainSortElements(
    elements,
    AppState.customSortConfig,
    AppState.intraDayOrderMap,
    AppState.refTables
  );
}

/* ==========================================================================
   APPLICATION D'UN ENREGISTREMENT D'AGENDA & BASCULEMENT SYNCHRONE (`0 ms`)
   ========================================================================== */
export function applyAgendaRecordToAppState(rawRecord: any): void {
  if (!rawRecord) return;
  const cb = getUiCoreCallbacks();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  const record = normalizeElementSchema(rawRecord);
  if (record.needsSchemaResave || wasLegacySchemaMigrated(record)) {
    AppState.dirty = true;
    win?.OfflineDB?.markDirty?.();
  }

  const previousAgendaId = AppState.activeAgendaId;
  const nom =
    (record.nom || record.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME).trim() ||
    DEFAULT_INITIAL_AGENDA_NAME;
  const rawFichier = record.parametres?.liste_fichier?.trim();
  const isPlaceholderFichier =
    (nom !== 'Travail' && rawFichier === 'Travail.zip') ||
    (nom !== DEFAULT_INITIAL_AGENDA_NAME && rawFichier === `${DEFAULT_INITIAL_AGENDA_NAME}.zip`);
  const resolvedFichier = !rawFichier || isPlaceholderFichier ? `${nom}.zip` : rawFichier;

  AppState.activeAgendaId = record.agendaId || DEFAULT_INITIAL_AGENDA_ID;
  const rawParams = record.parametres || {};
  const fallbackLsIntraDay =
    typeof localStorage !== 'undefined' ? loadIntraDayOrderMap(AppState.activeAgendaId) : {};
  const resolvedIntraDayOrderMap =
    rawParams.intra_day_order_map !== undefined && rawParams.intra_day_order_map !== null
      ? normalizeIntraDayOrderMap(rawParams.intra_day_order_map)
      : fallbackLsIntraDay;
  AppState.intraDayOrderMap = { ...resolvedIntraDayOrderMap };
  saveIntraDayOrderMap(AppState.activeAgendaId, resolvedIntraDayOrderMap, { persistState: false });

  const rawThemeStr = String(rawParams.theme ?? '').trim().toLowerCase();
  const normalizedTheme: AppTheme = cb.normalizeAppThemeLocal
    ? cb.normalizeAppThemeLocal(rawParams.theme)
    : rawThemeStr === 'leger' || rawThemeStr === 'léger' || rawThemeStr === 'soft'
    ? 'leger'
    : rawThemeStr === 'clair'
    ? 'clair'
    : 'sombre';

  const importedHeaderLayout = parseHeaderLayoutParam(rawParams.header_layout);
  const importedRowsVis =
    rawParams.header_rows_visibility !== undefined && rawParams.header_rows_visibility !== null
      ? upgradeHeaderRowsVisibilityForLayout(rawParams.header_rows_visibility, rawParams.header_layout) ??
        parseHeaderRowsVisibilityParam(rawParams.header_rows_visibility)
      : undefined;

  const parsedRecordSort = parseCustomSortConfigParam(rawParams.custom_sort_config);
  let resolvedCustomSortConfig: SortRule[];
  if (parsedRecordSort && parsedRecordSort.length > 0) {
    resolvedCustomSortConfig = normalizeCustomSortConfigLocal(parsedRecordSort);
    AppState.customSortConfig = resolvedCustomSortConfig.map((r) => ({ ...r }));
    try {
      localStorage.setItem(STORAGE_KEY_SORT_CONFIG, JSON.stringify(resolvedCustomSortConfig));
    } catch {
      // Ignore
    }
  } else if (!AppState._hasLoadedInitialAgenda) {
    resolvedCustomSortConfig = normalizeCustomSortConfigLocal(AppState.customSortConfig);
    AppState.customSortConfig = resolvedCustomSortConfig.map((r) => ({ ...r }));
  } else if (previousAgendaId !== AppState.activeAgendaId) {
    resolvedCustomSortConfig = DEFAULT_SORT_CONFIG.map((r) => ({ ...r }));
    AppState.customSortConfig = resolvedCustomSortConfig.map((r) => ({ ...r }));
    try {
      localStorage.setItem(STORAGE_KEY_SORT_CONFIG, JSON.stringify(resolvedCustomSortConfig));
    } catch {
      // Ignore
    }
  } else {
    resolvedCustomSortConfig = normalizeCustomSortConfigLocal(AppState.customSortConfig);
  }

  const normColorCrit = cb.normalizeElementColorCriterionLocal || ((v: unknown) => String(v || 'priorites'));
  let resolvedElementColorCriterion = 'priorites';
  if (rawParams.element_color_criterion !== undefined && rawParams.element_color_criterion !== '') {
    resolvedElementColorCriterion = normColorCrit(rawParams.element_color_criterion);
    try {
      localStorage.setItem(STORAGE_KEY_ELEMENT_COLOR_CRITERION, resolvedElementColorCriterion);
    } catch {
      // Ignore
    }
  } else if (!AppState._hasLoadedInitialAgenda) {
    try {
      const savedLsCriterion =
        localStorage.getItem(STORAGE_KEY_ELEMENT_COLOR_CRITERION) ||
        localStorage.getItem(LEGACY_STORAGE_KEY_COLOR_CRITERION);
      if (savedLsCriterion) {
        resolvedElementColorCriterion = normColorCrit(savedLsCriterion);
      }
    } catch {
      // Ignore
    }
  }

  const normFrameH = cb.normalizeElementFrameHeightLocal || ((v: unknown, fb = 3) => Math.max(1, Math.min(6, Math.round(Number(v) || fb))));
  let resolvedElementFrameHeight = normFrameH(INITIAL_PARAMETRES.element_frame_height, 3);
  if (rawParams.element_frame_height !== undefined && rawParams.element_frame_height !== null && rawParams.element_frame_height !== '') {
    resolvedElementFrameHeight = normFrameH(rawParams.element_frame_height, 3);
    try {
      localStorage.setItem(STORAGE_KEY_ELEMENT_FRAME_HEIGHT, String(resolvedElementFrameHeight));
    } catch {
      // Ignore
    }
  } else if (!AppState._hasLoadedInitialAgenda) {
    try {
      const savedLsFrameHeight = localStorage.getItem(STORAGE_KEY_ELEMENT_FRAME_HEIGHT);
      if (savedLsFrameHeight) {
        resolvedElementFrameHeight = normFrameH(savedLsFrameHeight, 3);
      }
    } catch {
      // Ignore
    }
  }

  const normFontFam = cb.normalizeViewFontFamilyLocal || ((v: unknown, fb = 'system') => String(v || fb));
  let resolvedViewFontFamily = normFontFam(INITIAL_PARAMETRES.view_font_family, 'system');
  if (rawParams.view_font_family !== undefined && rawParams.view_font_family !== null && rawParams.view_font_family !== '') {
    resolvedViewFontFamily = normFontFam(rawParams.view_font_family, 'system');
    try {
      localStorage.setItem(STORAGE_KEY_VIEW_FONT_FAMILY, resolvedViewFontFamily);
    } catch {
      // Ignore
    }
  } else if (!AppState._hasLoadedInitialAgenda) {
    try {
      const savedLsFontFamily = localStorage.getItem(STORAGE_KEY_VIEW_FONT_FAMILY);
      if (savedLsFontFamily) {
        resolvedViewFontFamily = normFontFam(savedLsFontFamily, 'system');
      }
    } catch {
      // Ignore
    }
  }

  const normFontSz = cb.normalizeViewFontSizeLocal || ((v: unknown, fb = 13) => Math.max(10, Math.min(20, Math.round(Number(v) || fb))));
  let resolvedViewFontSize = normFontSz(INITIAL_PARAMETRES.view_font_size, 13);
  if (rawParams.view_font_size !== undefined && rawParams.view_font_size !== null && rawParams.view_font_size !== '') {
    resolvedViewFontSize = normFontSz(rawParams.view_font_size, 13);
    try {
      localStorage.setItem(STORAGE_KEY_VIEW_FONT_SIZE, String(resolvedViewFontSize));
    } catch {
      // Ignore
    }
  } else if (!AppState._hasLoadedInitialAgenda) {
    try {
      const savedLsFontSize = localStorage.getItem(STORAGE_KEY_VIEW_FONT_SIZE);
      if (savedLsFontSize) {
        resolvedViewFontSize = normFontSz(savedLsFontSize, 13);
      }
    } catch {
      // Ignore
    }
  }

  const parsedMenuFavorites = parseMainMenuFavoritesParam(rawParams.main_menu_favorites);
  let resolvedMainMenuFavorites: string[];
  if (parsedMenuFavorites !== undefined) {
    resolvedMainMenuFavorites = parsedMenuFavorites;
  } else if (!AppState._hasLoadedInitialAgenda) {
    let fromLs: string[] | undefined;
    try {
      if (typeof localStorage !== 'undefined') {
        fromLs = parseMainMenuFavoritesParam(localStorage.getItem(MAIN_MENU_FAVORITES_STORAGE_KEY));
      }
    } catch {
      // Ignore
    }
    resolvedMainMenuFavorites = fromLs ?? [...DEFAULT_MAIN_MENU_FAVORITE_IDS];
  } else {
    resolvedMainMenuFavorites = [...DEFAULT_MAIN_MENU_FAVORITE_IDS];
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MAIN_MENU_FAVORITES_STORAGE_KEY, JSON.stringify(resolvedMainMenuFavorites));
    }
  } catch {
    // Ignore
  }

  const normMenuScale = cb.normalizeMenuButtonScaleLocal || normalizeMenuButtonScale;
  let resolvedMenuButtonScale = normMenuScale(INITIAL_PARAMETRES.menu_button_scale, DEFAULT_MENU_BUTTON_SCALE);
  if (rawParams.menu_button_scale !== undefined && rawParams.menu_button_scale !== null && rawParams.menu_button_scale !== '') {
    resolvedMenuButtonScale = normMenuScale(rawParams.menu_button_scale, DEFAULT_MENU_BUTTON_SCALE);
    try {
      localStorage.setItem(STORAGE_KEY_MENU_BUTTON_SCALE, String(resolvedMenuButtonScale));
    } catch {
      // Ignore
    }
  } else if (!AppState._hasLoadedInitialAgenda) {
    try {
      const savedLsMenuScale = localStorage.getItem(STORAGE_KEY_MENU_BUTTON_SCALE);
      if (savedLsMenuScale) {
        resolvedMenuButtonScale = normMenuScale(savedLsMenuScale, DEFAULT_MENU_BUTTON_SCALE);
      }
    } catch {
      // Ignore
    }
  }

  const normElemBadgeScale =
    cb.normalizeElementBadgeButtonScaleLocal || normalizeElementBadgeButtonScale;
  let resolvedElementBadgeButtonScale = normElemBadgeScale(
    INITIAL_PARAMETRES.element_badge_button_scale,
    DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
  );
  if (
    rawParams.element_badge_button_scale !== undefined &&
    rawParams.element_badge_button_scale !== null &&
    rawParams.element_badge_button_scale !== ''
  ) {
    resolvedElementBadgeButtonScale = normElemBadgeScale(
      rawParams.element_badge_button_scale,
      DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
    );
    try {
      localStorage.setItem(
        STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE,
        String(resolvedElementBadgeButtonScale)
      );
    } catch {
      // Ignore
    }
  } else if (!AppState._hasLoadedInitialAgenda) {
    try {
      const savedLsElemBadgeScale = localStorage.getItem(STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE);
      if (savedLsElemBadgeScale) {
        resolvedElementBadgeButtonScale = normElemBadgeScale(
          savedLsElemBadgeScale,
          DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
        );
      }
    } catch {
      // Ignore
    }
  }

  const normChkSize = cb.normalizeCheckboxSizeLocal || normalizeCheckboxSize;
  let resolvedCheckboxSize = normChkSize(INITIAL_PARAMETRES.checkbox_size, DEFAULT_CHECKBOX_SIZE);
  if (rawParams.checkbox_size !== undefined && rawParams.checkbox_size !== null && rawParams.checkbox_size !== '') {
    resolvedCheckboxSize = normChkSize(rawParams.checkbox_size, DEFAULT_CHECKBOX_SIZE);
    try {
      localStorage.setItem(STORAGE_KEY_CHECKBOX_SIZE, String(resolvedCheckboxSize));
    } catch {
      // Ignore
    }
  } else if (!AppState._hasLoadedInitialAgenda) {
    try {
      const savedLsChkSize = localStorage.getItem(STORAGE_KEY_CHECKBOX_SIZE);
      if (savedLsChkSize) {
        resolvedCheckboxSize = normChkSize(savedLsChkSize, DEFAULT_CHECKBOX_SIZE);
      }
    } catch {
      // Ignore
    }
  }

  const normColSize = cb.normalizeCollapseButtonSizeLocal || normalizeCollapseButtonSize;
  let resolvedCollapseButtonSize = normColSize(
    INITIAL_PARAMETRES.collapse_button_size,
    DEFAULT_COLLAPSE_BUTTON_SIZE
  );
  if (rawParams.collapse_button_size !== undefined && rawParams.collapse_button_size !== null && rawParams.collapse_button_size !== '') {
    resolvedCollapseButtonSize = normColSize(rawParams.collapse_button_size, DEFAULT_COLLAPSE_BUTTON_SIZE);
    try {
      localStorage.setItem(STORAGE_KEY_COLLAPSE_BUTTON_SIZE, String(resolvedCollapseButtonSize));
    } catch {
      // Ignore
    }
  } else if (!AppState._hasLoadedInitialAgenda) {
    try {
      const savedLsColSize = localStorage.getItem(STORAGE_KEY_COLLAPSE_BUTTON_SIZE);
      if (savedLsColSize) {
        resolvedCollapseButtonSize = normColSize(savedLsColSize, DEFAULT_COLLAPSE_BUTTON_SIZE);
      }
    } catch {
      // Ignore
    }
  }

  if (rawParams.calendar_month_zoom !== undefined && rawParams.calendar_month_zoom !== null && rawParams.calendar_month_zoom !== '') {
    AppState.calMonthlyZoom = normalizeCalendarZoom(rawParams.calendar_month_zoom, 1.0);
    AppState.viewZoom = AppState.calMonthlyZoom;
  }
  if (rawParams.calendar_week_zoom !== undefined && rawParams.calendar_week_zoom !== null && rawParams.calendar_week_zoom !== '') {
    AppState.calWeeklyZoom = normalizeCalendarZoom(rawParams.calendar_week_zoom, 1.0);
  }

  const sanitizedRawParams = { ...rawParams };
  delete (sanitizedRawParams as Record<string, unknown>).searchQuery;
  delete (sanitizedRawParams as Record<string, unknown>).search_query;
  delete (sanitizedRawParams as Record<string, unknown>).allowDndNesting;
  delete (sanitizedRawParams as Record<string, unknown>).allow_dnd_nesting;
  delete (sanitizedRawParams as Record<string, unknown>).dndNesting;
  delete (sanitizedRawParams as Record<string, unknown>).dnd_nesting;

  AppState.parametres = {
    ...INITIAL_PARAMETRES,
    ...sanitizedRawParams,
    theme: normalizedTheme,
    liste_nom: nom,
    liste_fichier: resolvedFichier,
    dernier_mois:
      Number.isFinite(Number(rawParams.dernier_mois))
        ? Math.max(0, Math.min(11, Math.trunc(Number(rawParams.dernier_mois))))
        : INITIAL_PARAMETRES.dernier_mois,
    interface_mode: rawParams.interface_mode === 'succinct' ? 'succinct' : 'étendu',
    langue: typeof rawParams.langue === 'string' && rawParams.langue.trim() ? rawParams.langue.trim() : 'fr',
    fuseau_horaire: typeof rawParams.fuseau_horaire === 'string' ? rawParams.fuseau_horaire.trim() : '',
    notifications_actives: rawParams.notifications_actives !== false,
    notifications_muette: Boolean(rawParams.notifications_muette),
    jours_ouvres_auto: rawParams.jours_ouvres_auto !== false,
    jours_non_travailles:
      rawParams.jours_non_travailles !== undefined
        ? normalizeNonWorkingDays(rawParams.jours_non_travailles, [])
        : [...(INITIAL_PARAMETRES.jours_non_travailles || ['Samedi', 'Dimanche'])],
    nb_max_elements_jour: normalizeMaxElementsPerDayValue(
      rawParams.nb_max_elements_jour,
      INITIAL_PARAMETRES.nb_max_elements_jour
    ),
    header_layout: cb.normalizeHeaderLayoutLocal
      ? cb.normalizeHeaderLayoutLocal(importedHeaderLayout || AppState.parametres?.header_layout)
      : importedHeaderLayout || INITIAL_PARAMETRES.header_layout,
    header_rows_visibility: cb.normalizeHeaderRowsVisibilityLocal
      ? cb.normalizeHeaderRowsVisibilityLocal(importedRowsVis || AppState.parametres?.header_rows_visibility)
      : importedRowsVis || INITIAL_PARAMETRES.header_rows_visibility,
    custom_sort_config: resolvedCustomSortConfig.map((r) => ({ ...r })),
    element_color_criterion: resolvedElementColorCriterion as any,
    element_frame_height: resolvedElementFrameHeight as ElementFrameHeightLevel,
    view_font_family: resolvedViewFontFamily,
    view_font_size: resolvedViewFontSize,
    menu_button_scale: resolvedMenuButtonScale,
    element_badge_button_scale: resolvedElementBadgeButtonScale,
    checkbox_size: resolvedCheckboxSize,
    collapse_button_size: resolvedCollapseButtonSize,
    calendar_month_zoom: AppState.calMonthlyZoom,
    calendar_week_zoom: AppState.calWeeklyZoom,
    intra_day_order_map: { ...AppState.intraDayOrderMap },
    main_menu_favorites: [...resolvedMainMenuFavorites],
    default_recurrence_unit: normalizeRecurrenceUnit(rawParams.default_recurrence_unit, DEFAULT_RECURRENCE_UNIT),
    default_recurrence_frequency: normalizePositiveRecurrenceInt(
      rawParams.default_recurrence_frequency,
      DEFAULT_RECURRENCE_FREQUENCY
    ),
    default_recurrence_interval: normalizePositiveRecurrenceInt(
      rawParams.default_recurrence_interval,
      DEFAULT_RECURRENCE_INTERVAL
    ),
    recurrence_projection_horizon_months: normalizeRecurrenceHorizonMonths(
      rawParams.recurrence_projection_horizon_months,
      DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
    ),
  };

  applyDocumentLanguageToDOM(AppState.parametres.langue);
  if (typeof document !== 'undefined' && document.body) {
    document.body.setAttribute(
      'data-interface-mode',
      AppState.parametres.interface_mode === 'succinct' ? 'succinct' : 'étendu'
    );
  }
  cb.applyElementColorCriterionToDOM?.(resolvedElementColorCriterion);
  cb.applyElementFrameHeightToDOM?.(resolvedElementFrameHeight);
  cb.applyViewTypographyToDOM?.(resolvedViewFontFamily, resolvedViewFontSize);
  cb.applyDisplaySizesToDOM?.(
    resolvedMenuButtonScale,
    resolvedCheckboxSize,
    resolvedCollapseButtonSize,
    resolvedElementBadgeButtonScale
  );
  cb.applySavedCalendarZoomsToDOM?.();

  if (importedHeaderLayout && typeof cb.normalizeHeaderLayoutLocal === 'function') {
    let hasLocalLayoutOverride = false;
    if (!AppState._hasLoadedInitialAgenda) {
      try {
        hasLocalLayoutOverride = Boolean(localStorage.getItem(STORAGE_KEY_HEADER_LAYOUT));
      } catch {
        // Ignore
      }
    }
    if (!hasLocalLayoutOverride) {
      const normHdr = cb.normalizeHeaderLayoutLocal(importedHeaderLayout);
      cb.setCurrentHeaderLayout?.(normHdr);
      AppState.parametres.header_layout = normHdr;
      try {
        localStorage.setItem(STORAGE_KEY_HEADER_LAYOUT, JSON.stringify(normHdr));
      } catch {
        // Ignore
      }
      if (AppState._hasLoadedInitialAgenda) {
        cb.applyHeaderLayoutToDOM?.(normHdr);
      }
    }
  }

  if (importedRowsVis && typeof cb.normalizeHeaderRowsVisibilityLocal === 'function') {
    let hasLocalVisOverride = false;
    if (!AppState._hasLoadedInitialAgenda) {
      try {
        hasLocalVisOverride = Boolean(localStorage.getItem(STORAGE_KEY_HEADER_ROWS_VISIBILITY));
      } catch {
        // Ignore
      }
    }
    if (!hasLocalVisOverride) {
      const normVis = cb.normalizeHeaderRowsVisibilityLocal(importedRowsVis);
      cb.setCurrentHeaderRowsVisibility?.(normVis);
      AppState.parametres.header_rows_visibility = normVis;
      try {
        localStorage.setItem(STORAGE_KEY_HEADER_ROWS_VISIBILITY, JSON.stringify(normVis));
      } catch {
        // Ignore
      }
      if (AppState._hasLoadedInitialAgenda) {
        cb.applyHeaderRowsVisibilityToDOM?.(normVis);
      }
    }
  }

  AppState.personnes =
    Array.isArray(record.personnes) && record.personnes.length > 0
      ? record.personnes.map((p: any) => {
          const medias = normalizeMediaListLocal(p.medias, p.photo);
          const photo = getPrimaryPhotoFromMediasLocal(medias, p.photo);
          return { ...p, photo, ...(medias.length > 0 ? { medias } : {}) };
        })
      : [...INITIAL_PERSONNES];

  const rawElementsForLoad = (record.elements || [])
    .filter((t: any) => !t.isVirtualRecurrence)
    .map((t: any) => {
      const medias = normalizeMediaListLocal(t.medias, t.photo);
      const photo = getPrimaryPhotoFromMediasLocal(medias, t.photo);
      return { ...t, photo, ...(medias.length > 0 ? { medias } : {}) };
    });

  const legacyMigration = migrateLegacyAgendaStatusesAndModules(
    record.refTables,
    rawElementsForLoad,
    AppState.parametres
  );
  if (legacyMigration.migratedCustomEtats) {
    AppState.dirty = true;
    win?.OfflineDB?.markDirty?.();
  }
  AppState.parametres = {
    ...AppState.parametres,
    ...legacyMigration.parametres,
  };
  if (!isArchetypeModuleEnabled(AppState.parametres, 'etats_personnalises')) {
    delete AppState.parametres.etats_template_id;
  }

  AppState.refTables = cloneReferenceTables(legacyMigration.refTables);
  AppState.elements = legacyMigration.elements;

  syncRefTablesAndElements();
  applyTrashRetentionPurgeLocal();
  defaultIncrementalProjectionCache.clear();
  AppState.elements = sortElementsWithAppState(AppState.elements);

  if (previousAgendaId !== AppState.activeAgendaId) {
    cb.unmountEtatsManagerModal?.();
    AppState.filterPersonId = null;
    AppState.filterCategoryId = '';
    if (
      typeof AppState.currentFilter === 'string' &&
      (AppState.currentFilter.startsWith('etat:') || AppState.currentFilter.startsWith('etatId:'))
    ) {
      AppState.currentFilter = 'toutes';
    }
    AppState.multiCriteriaFilter = createEmptyMultiCriteriaFilter({ parametres: AppState.parametres });
    AppState.multiCriteriaExpandedGroups = { header: new Set() };
    AppState.regexFilter = null;
    AppState.searchRawInput = '';
    AppState.searchActiveQuery = '';
    AppState.searchRegexError = '';
    AppState.searchSyntaxWarning = '';
    AppState.searchDirectMatchRealIds.clear();
    AppState.searchDirectMatchKeys.clear();
    AppState.searchAncestorBranchRealIds.clear();
    AppState.preSearchTreeSnapshot = null;
    if (typeof document !== 'undefined') {
      const mpSel = document.getElementById('modal-filter-personne') as HTMLSelectElement | null;
      if (mpSel) mpSel.value = '';
    }
  }

  if (!AppState._hasLoadedInitialAgenda || previousAgendaId !== AppState.activeAgendaId) {
    AppState.expandedElements.clear();
    AppState.expandedListControls.clear();
    AppState.expandedDailyElements.clear();
    AppState.expandedDailyControls.clear();
    AppState.expandedSubElements.clear();
    AppState.filterCollapsedSubElements.clear();
    AppState.collapsedSubElements.clear();
    AppState.collapsedBranchKeys.clear();
    AppState.expandedElementCategories.clear();
    if (
      rawParams.dernier_mois !== undefined &&
      rawParams.dernier_mois !== null &&
      rawParams.dernier_mois !== '' &&
      Number.isFinite(Number(rawParams.dernier_mois))
    ) {
      const baseNow = getNowDateInActiveTimezone();
      const targetM = Math.max(0, Math.min(11, Math.trunc(Number(rawParams.dernier_mois))));
      const maxD = new Date(baseNow.getFullYear(), targetM + 1, 0).getDate();
      AppState.calDate = new Date(baseNow.getFullYear(), targetM, Math.min(baseNow.getDate(), maxD));
    }
    AppState._hasLoadedInitialAgenda = true;
  }

  const maxBackups = normalizeMaxServerBackups(AppState.parametres?.max_server_backups, 10);
  AppState.parametres.max_server_backups = maxBackups;
  win?.StandaloneStorage?.setMaxServerBackups?.(maxBackups);

  win?.__refreshMainMenuFavoritesUI?.();
  if (!isEtatsModuleEnabledLocal()) {
    cb.unmountEtatsManagerModal?.();
  }
  cb.syncModuleVisibilityInDom?.();
  cb.refreshDynamicRefControls?.();
  cb.refreshMultiCriteriaFilterUI?.();
  cb.applyTheme?.(normalizedTheme, false);
  cb.updateHeaderUI?.();
  win?.PWAManager?.updateHeaderSyncBadge?.();
}

export function activateAgendaImmediately(targetId: string): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!targetId || !win?.OfflineDB) return;
  const cb = getUiCoreCallbacks();

  cb.hideTouchTooltipImmediate?.();
  cb.clearUnlockedTouchTextElement?.();
  // Fermeture immédiate et synchrone de la modale dès l'appui (0 ms, sans blocage réseau)
  cb.closeModal?.('modal-agendas');

  if (targetId === AppState.activeAgendaId) {
    cb.updateHeaderUI?.();
    cb.renderActiveView?.();
    return;
  }

  const wasDirty = win.OfflineDB.isDirty?.() ?? false;
  if (typeof win.OfflineDB.stageActiveAgendaInMemory === 'function') {
    win.OfflineDB.stageActiveAgendaInMemory(AppState.activeAgendaId, AppState, {
      markDirty: wasDirty,
      persistInBackground: true,
    });
  }

  const syncRec =
    typeof win.OfflineDB.switchAgendaSync === 'function'
      ? win.OfflineDB.switchAgendaSync(targetId)
      : null;

  if (syncRec) {
    applyAgendaRecordToAppState(syncRec);
    cb.renderActiveView?.();
    showToast(`Agenda "${syncRec.nom}" activé.`, 'success');
    if (typeof cb.triggerSilentRemoteSyncCheck === 'function') {
      setTimeout(() => {
        void cb.triggerSilentRemoteSyncCheck?.();
      }, 40);
    }
    return;
  }

  // Repli asynchrone uniquement si l'agenda n'était pas encore en cache mémoire
  void (async () => {
    try {
      const nextRec = await win.OfflineDB.switchAgenda(targetId);
      if (nextRec) {
        applyAgendaRecordToAppState(nextRec);
        cb.renderActiveView?.();
        showToast(`Agenda "${nextRec.nom}" activé.`, 'success');
      }
    } catch (err: any) {
      console.error("[App][switchAgenda] Erreur basculement d'agenda :", err);
      showToast("Erreur lors du changement d'agenda : " + (err?.message || String(err)), 'danger');
    }
  })();
}

// Préservation de la compatibilité avec ensureReferenceTablesForElements
export { ensureReferenceTablesForElements };
