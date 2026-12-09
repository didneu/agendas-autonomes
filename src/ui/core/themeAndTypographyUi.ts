/**
 * @file src/ui/core/themeAndTypographyUi.ts
 * @description Thèmes d'interface (Sombre par défaut / Clair), critère de couleur d'élément,
 * 6 niveaux de hauteur des cadres, détection dynamique des polices système (`queryLocalFonts` + repli Canvas),
 * typographie des vues et surveillance de révision (`AppRevisionMonitor`).
 */

import {
  APP_VERSION,
  normalizeAppTheme,
  getPriorityColor as domainGetPriorityColor,
  normalizeElementColorCriterion,
  normalizeElementFrameHeight,
  stepElementFrameHeight,
  getElementFrameHeightMetrics,
  sanitizeSystemFontFamilyName,
  normalizeViewFontFamily,
  getViewFontFamilyCss,
  getViewFontFamilyLabel,
  STANDARD_SYSTEM_FONT_CANDIDATES,
  normalizeViewFontSize,
  stepViewFontSize,
  DEFAULT_MENU_BUTTON_SCALE,
  STEP_MENU_BUTTON_SCALE,
  normalizeMenuButtonScale,
  stepMenuButtonScale,
  DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
  STEP_ELEMENT_BADGE_BUTTON_SCALE,
  normalizeElementBadgeButtonScale,
  stepElementBadgeButtonScale,
  DEFAULT_CHECKBOX_SIZE,
  STEP_CHECKBOX_SIZE,
  normalizeCheckboxSize,
  stepCheckboxSize,
  DEFAULT_COLLAPSE_BUTTON_SIZE,
  STEP_COLLAPSE_BUTTON_SIZE,
  normalizeCollapseButtonSize,
  stepCollapseButtonSize,
  resolveElementCriterionColorMeta,
  getDailyElementDisplayColor as domainGetDailyElementDisplayColor,
  getElementTreeTitleColor,
  ensureReadableElementTextColor,
  evaluateTextFilterQuery,
  type AgendaElement,
  type AppTheme,
  type ElementColorCriterion,
  type ElementFrameHeightMetrics,
} from '../../logic.ts';

import {
  AppState,
  STORAGE_KEY_ELEMENT_FRAME_HEIGHT,
  STORAGE_KEY_VIEW_FONT_FAMILY,
  STORAGE_KEY_VIEW_FONT_SIZE,
  STORAGE_KEY_MENU_BUTTON_SCALE,
  STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE,
  STORAGE_KEY_CHECKBOX_SIZE,
  STORAGE_KEY_COLLAPSE_BUTTON_SIZE,
  escapeHtml,
  getElementRefItem,
  getElementStatusCode,
  getElementTreeNodeKindLocal,
  getUiCoreCallbacks,
  registerUiCoreCallbacks,
  sanitizeHexColorLocal,
  showToast,
} from './appStateStore.ts';

import { saveStateToStorage } from './persistenceAndSyncUi.ts';

/* ==========================================================================
   THÈMES D'INTERFACE (SOMBRE PAR DÉFAUT / CLAIR / LÉGER)
   ========================================================================== */
export function normalizeAppThemeLocal(raw: unknown): AppTheme {
  return normalizeAppTheme(raw);
}

export function isDarkThemeActive(): boolean {
  const currentTheme =
    (typeof document !== 'undefined' ? document.documentElement?.getAttribute('data-theme') : null) ||
    AppState?.parametres?.theme ||
    'sombre';
  return normalizeAppThemeLocal(currentTheme) === 'sombre';
}

export function isLegerThemeActive(): boolean {
  const currentTheme =
    (typeof document !== 'undefined' ? document.documentElement?.getAttribute('data-theme') : null) ||
    AppState?.parametres?.theme ||
    'sombre';
  return normalizeAppThemeLocal(currentTheme) === 'leger';
}

export function adaptElementColorForActiveTheme(
  hex: string,
  isDark: boolean,
  nodeKind: 'branch' | 'leaf' = 'leaf'
): string {
  const normalized = sanitizeHexColorLocal(hex, isDark ? '#cbd5e1' : '#334155').toLowerCase();
  if (isDark) return normalized;
  const isLeger = isLegerThemeActive();
  if (normalized === '#06b6d4' || normalized === '#0e7490') {
    return '#0e7490';
  }
  if (normalized === '#888888') {
    return isLeger ? '#475569' : '#52525b';
  }
  if (isLeger) {
    switch (normalized) {
      case '#b45309':
        return '#78350f';
      case '#15803d':
        return '#14532d';
      case '#b91c1c':
        return '#991b1b';
      case '#1d4ed8':
        return '#1e40af';
      case '#7e22ce':
        return '#581c87';
      case '#475569':
        return nodeKind === 'branch' ? '#0f172a' : '#334155';
      default:
        break;
    }
  }
  return ensureReadableElementTextColor(normalized, false, nodeKind);
}

export function computeCssColorRelativeLuminance(rawColor: string | null | undefined): number | null {
  if (!rawColor || typeof rawColor !== 'string') return null;
  const trimmed = rawColor.trim();
  let r = NaN;
  let g = NaN;
  let b = NaN;
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      r = parseInt(h[0] + h[0], 16);
      g = parseInt(h[1] + h[1], 16);
      b = parseInt(h[2] + h[2], 16);
    } else {
      r = parseInt(h.slice(0, 2), 16);
      g = parseInt(h.slice(2, 4), 16);
      b = parseInt(h.slice(4, 6), 16);
    }
  } else {
    const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(trimmed);
    if (rgbMatch) {
      r = Number(rgbMatch[1]);
      g = Number(rgbMatch[2]);
      b = Number(rgbMatch[3]);
    }
  }
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
  const toLinear = (c: number) => {
    const s = Math.max(0, Math.min(255, c)) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function syncDocumentColorSchemeFromTheme(cleanTheme: AppTheme): 'dark' | 'light' {
  let scheme: 'dark' | 'light' = cleanTheme === 'clair' || cleanTheme === 'leger' ? 'light' : 'dark';
  if (typeof document !== 'undefined' && document.documentElement) {
    let customBg = '';
    try {
      customBg =
        document.documentElement.style?.getPropertyValue?.('--color-bg') ||
        (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? window.getComputedStyle(document.documentElement).getPropertyValue('--color-bg')
          : '');
    } catch {
      customBg = '';
    }
    const lum = computeCssColorRelativeLuminance(customBg);
    if (lum !== null) {
      scheme = lum >= 0.45 ? 'light' : 'dark';
    }
    if (document.documentElement.style) {
      document.documentElement.style.colorScheme = scheme;
    }
  }
  return scheme;
}

export function applyTheme(themeName: unknown, shouldSave = true): void {
  const cleanTheme = normalizeAppThemeLocal(themeName);
  const cb = getUiCoreCallbacks();
  if (typeof document !== 'undefined') {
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
  if (AppState.parametres) {
    AppState.parametres.theme = cleanTheme;
    if (shouldSave) {
      void saveStateToStorage();
    }
  }
  if (typeof cb.renderActiveView === 'function' && AppState.elements?.length) {
    cb.renderActiveView();
  }
}

/* ==========================================================================
   PRIORITÉS & CRITÈRE DE COULEUR DES ÉLÉMENTS
   ========================================================================== */
export function isElementCritique(
  element: AgendaElement | null | undefined,
  todayStr: string
): boolean {
  if (!element) return false;
  const stCode = getElementStatusCode(element);
  if (element.isTrash || stCode === 'termine' || stCode === 'supprime') return false;
  const prioItem = getElementRefItem('priorites', element);
  const isUrgent = prioItem?.systemCode === 'urgent' || element.priorite === 'Urgent';
  return isUrgent && Boolean(element.date_prevue) && element.date_prevue < todayStr;
}

export function getPriorityMeta(
  element: AgendaElement | null | undefined,
  todayStr: string
): { label: string; colorClass: string; customStyle: string } {
  if (isElementCritique(element, todayStr)) {
    return { label: 'Critique', colorClass: 'badge-critique', customStyle: '' };
  }
  const item = getElementRefItem('priorites', element);
  if (item) {
    const defaultColors: Record<string, string> = {
      super_critique: '#9333ea',
      urgent: '#2563eb',
      important: '#16a34a',
      normale: '#64748b',
    };
    const code = item.systemCode || '';
    const defaultHex = defaultColors[code];
    const isUnchangedDefault =
      defaultHex && String(item.couleur || '').toLowerCase() === defaultHex;
    if (isUnchangedDefault) {
      const clsMap: Record<string, string> = {
        super_critique: 'badge-super-critique',
        urgent: 'badge-urgent',
        important: 'badge-important',
        normale: 'badge-normale',
      };
      return { label: item.nom, colorClass: clsMap[code] || 'badge-normale', customStyle: '' };
    }
    const hex = sanitizeHexColorLocal(item.couleur, '#64748b');
    const readableHex = ensureReadableElementTextColor(hex, isDarkThemeActive(), 'leaf');
    return {
      label: item.nom,
      colorClass: 'badge-normale',
      customStyle: `background: color-mix(in srgb, ${escapeHtml(hex)} 18%, var(--color-surface)); color: ${escapeHtml(readableHex)}; border-color: color-mix(in srgb, ${escapeHtml(readableHex)} 52%, var(--color-border));`,
    };
  }
  switch (element?.priorite) {
    case 'Super Critique':
      return { label: 'Super Critique', colorClass: 'badge-super-critique', customStyle: '' };
    case 'Urgent':
      return { label: 'Urgent', colorClass: 'badge-urgent', customStyle: '' };
    case 'Important':
      return { label: 'Important', colorClass: 'badge-important', customStyle: '' };
    case 'Normale':
    default:
      return { label: element?.priorite || 'Normale', colorClass: 'badge-normale', customStyle: '' };
  }
}

export function getPriorityColor(
  element: AgendaElement | null | undefined,
  todayStr: string,
  isDarkOverride: boolean | null = null
): string {
  const isDark = typeof isDarkOverride === 'boolean' ? isDarkOverride : isDarkThemeActive();
  if (!element) return isDark ? '#cbd5e1' : (isLegerThemeActive() ? '#334155' : '#475569');
  return adaptElementColorForActiveTheme(
    domainGetPriorityColor(element, todayStr, isDark, AppState.refTables),
    isDark,
    'leaf'
  );
}

export function normalizeElementColorCriterionLocal(raw: unknown): ElementColorCriterion {
  return normalizeElementColorCriterion(raw);
}

export function getActiveElementColorCriterion(): ElementColorCriterion {
  const previewAttr =
    typeof document !== 'undefined' ? document.body?.getAttribute('data-preview-color-criterion') : null;
  if (previewAttr) {
    return normalizeElementColorCriterionLocal(previewAttr);
  }
  return normalizeElementColorCriterionLocal(AppState?.parametres?.element_color_criterion);
}

export function applyElementColorCriterionToDOM(criterion: unknown): ElementColorCriterion {
  const norm = normalizeElementColorCriterionLocal(criterion);
  if (typeof document !== 'undefined' && document.body) {
    document.body.setAttribute('data-color-criterion', norm);
  }
  return norm;
}

export function getElementCriterionVisuals(
  element: AgendaElement,
  todayStr: string,
  nodeKind: 'branch' | 'leaf' | null = null,
  isDarkOverride: boolean | null = null
) {
  const isDark = typeof isDarkOverride === 'boolean' ? isDarkOverride : isDarkThemeActive();
  const criterion = getActiveElementColorCriterion();
  const resolvedKind: 'branch' | 'leaf' =
    nodeKind === 'branch' || nodeKind === 'leaf'
      ? nodeKind
      : getElementTreeNodeKindLocal(element);
  const meta = resolveElementCriterionColorMeta(element, {
    criterion,
    todayStr,
    isDarkTheme: isDark,
    nodeKind: resolvedKind,
    refTables: AppState.refTables,
  });
  if (isDark) return meta;
  return {
    ...meta,
    titleColor: adaptElementColorForActiveTheme(meta.titleColor, false, resolvedKind),
    borderColor: adaptElementColorForActiveTheme(meta.borderColor, false, resolvedKind),
  };
}

export function getDailyElementDisplayColor(
  element: AgendaElement,
  todayStr: string,
  isDarkOverride: boolean | null = null
): string {
  const isDark = typeof isDarkOverride === 'boolean' ? isDarkOverride : isDarkThemeActive();
  const criterion = getActiveElementColorCriterion();
  if (criterion !== 'priorites') {
    return getElementCriterionVisuals(element, todayStr, null, isDark).borderColor;
  }
  return adaptElementColorForActiveTheme(
    domainGetDailyElementDisplayColor(element, todayStr, isDark, AppState.refTables),
    isDark,
    'leaf'
  );
}

export function getElementTitleColor(
  element: AgendaElement,
  todayStr: string,
  _forDaily = false,
  nodeKind: 'branch' | 'leaf' | null = null,
  isDarkOverride: boolean | null = null
): string {
  const isDark = typeof isDarkOverride === 'boolean' ? isDarkOverride : isDarkThemeActive();
  const resolvedKind: 'branch' | 'leaf' =
    nodeKind === 'branch' || nodeKind === 'leaf'
      ? nodeKind
      : getElementTreeNodeKindLocal(element);
  const criterion = getActiveElementColorCriterion();
  if (criterion !== 'priorites') {
    return getElementCriterionVisuals(element, todayStr, resolvedKind, isDark).titleColor;
  }
  return adaptElementColorForActiveTheme(
    getElementTreeTitleColor(element, todayStr, isDark, resolvedKind, AppState.refTables),
    isDark,
    resolvedKind
  );
}

/* ==========================================================================
   6 NIVEAUX DE HAUTEUR DES CADRES D'ÉLÉMENTS
   ========================================================================== */
export function normalizeElementFrameHeightLocal(raw: unknown, fallback = 3): number {
  return normalizeElementFrameHeight(raw, fallback as any);
}

export function stepElementFrameHeightLocal(current: unknown, delta: number): number {
  return stepElementFrameHeight(current, delta);
}

export function getElementFrameHeightMetricsLocal(raw: unknown): ElementFrameHeightMetrics {
  return getElementFrameHeightMetrics(raw);
}

export function applyElementFrameHeightToDOM(raw: unknown): number {
  const metrics = getElementFrameHeightMetricsLocal(raw);
  const cb = getUiCoreCallbacks();
  if (typeof document !== 'undefined') {
    const rootStyle = document.documentElement?.style;
    if (rootStyle) {
      rootStyle.setProperty('--elem-card-py', `${metrics.cardPy}px`);
      rootStyle.setProperty('--elem-card-px', `${metrics.cardPx}px`);
      rootStyle.setProperty('--elem-list-gap', `${metrics.listGap}px`);
      rootStyle.setProperty('--elem-row-min-h', `${metrics.rowMinH}px`);
      rootStyle.setProperty('--elem-sub-pt', `${metrics.subPt}px`);
      rootStyle.setProperty('--elem-sub-mt', `${metrics.subMt}px`);
      rootStyle.setProperty('--daily-dz-py', `${metrics.dailyDzPy}px`);
      rootStyle.setProperty('--cal-chip-py', `${metrics.calChipPy}px`);
      rootStyle.setProperty('--cal-chip-px', `${metrics.calChipPx}px`);
      rootStyle.setProperty('--cal-chip-gap', `${metrics.calChipGap}px`);
    }
    if (document.body) {
      document.body.setAttribute('data-element-frame-height', String(metrics.level));
    }
    const paramSel = document.getElementById('param-form-frame-height') as HTMLSelectElement | null;
    if (paramSel && String(paramSel.value) !== String(metrics.level)) {
      paramSel.value = String(metrics.level);
    }
    const hdrBtn = document.getElementById('btn-header-frame-height');
    if (hdrBtn) {
      hdrBtn.classList.toggle('is-custom-height', metrics.level !== 3);
      hdrBtn.title = `Hauteur des cadres (${metrics.level}/6 — ${metrics.shortLabel})`;
    }
  }
  cb.renderHeaderFrameHeightPopover?.();
  return metrics.level;
}

export function persistElementFrameHeight(
  rawLevel: unknown,
  options: { save?: boolean; showFeedback?: boolean } = {}
): number {
  const nextLevel = normalizeElementFrameHeightLocal(rawLevel, 3);
  const cb = getUiCoreCallbacks();
  if (AppState && AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.element_frame_height = nextLevel as 1 | 2 | 3 | 4 | 5 | 6;
  }
  try {
    localStorage.setItem(STORAGE_KEY_ELEMENT_FRAME_HEIGHT, String(nextLevel));
  } catch {
    // Ignore
  }
  applyElementFrameHeightToDOM(nextLevel);
  if (options.save !== false) {
    void saveStateToStorage();
  }
  if (AppState?.activeView === 'cal_weekly' && typeof cb.renderCalendarWeeklyView === 'function') {
    cb.renderCalendarWeeklyView();
  } else if (AppState?.activeView === 'cal_monthly' && typeof cb.updateMonthlyViewportFit === 'function') {
    cb.updateMonthlyViewportFit();
  }
  if (options.showFeedback) {
    const m = getElementFrameHeightMetricsLocal(nextLevel);
    showToast(`Hauteur des cadres : ${m.label} enregistrée par défaut.`, 'info');
  }
  return nextLevel;
}

/* ==========================================================================
   DÉTECTION DES POLICES SYSTÈME & TYPOGRAPHIE DES VUES
   ========================================================================== */
export interface SystemFontEntry {
  key: string;
  label: string;
  cssStack: string;
  isBuiltin: boolean;
}

export const LOCAL_VIEW_FONT_FAMILY_MAP: Record<
  string,
  { key: string; label: string; cssStack: string }
> = {
  system: {
    key: 'system',
    label: 'Système par défaut',
    cssStack: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  },
  arial: {
    key: 'arial',
    label: 'Arial / Helvetica',
    cssStack: 'Arial, Helvetica, sans-serif',
  },
  segoe: {
    key: 'segoe',
    label: 'Segoe UI',
    cssStack: "'Segoe UI', Frutiger, 'Dejavu Sans', sans-serif",
  },
  roboto: {
    key: 'roboto',
    label: 'Roboto',
    cssStack: "Roboto, 'Noto Sans', Arial, sans-serif",
  },
  verdana: {
    key: 'verdana',
    label: 'Verdana',
    cssStack: 'Verdana, Geneva, sans-serif',
  },
  tahoma: {
    key: 'tahoma',
    label: 'Tahoma',
    cssStack: 'Tahoma, Geneva, sans-serif',
  },
  trebuchet: {
    key: 'trebuchet',
    label: 'Trebuchet MS',
    cssStack: "'Trebuchet MS', 'Lucida Sans Unicode', sans-serif",
  },
  georgia: {
    key: 'georgia',
    label: 'Georgia (Serif)',
    cssStack: 'Georgia, Cambria, serif',
  },
  times: {
    key: 'times',
    label: 'Times New Roman (Serif)',
    cssStack: "'Times New Roman', Times, serif",
  },
  courier: {
    key: 'courier',
    label: 'Courier New / Monospace',
    cssStack: "'Courier New', Courier, monospace",
  },
};

export const SYSTEM_FONT_PROBE_CANDIDATES_LOCAL: readonly string[] =
  STANDARD_SYSTEM_FONT_CANDIDATES;

let cachedDetectedSystemFontEntries: SystemFontEntry[] | null = null;
let localFontApiQueried = false;
let localFontDetectionSource: 'canvas' | 'localFontAccess' = 'canvas';

export function sanitizeSystemFontNameLocal(rawName: unknown): string {
  return sanitizeSystemFontFamilyName(rawName);
}

export function normalizeViewFontFamilyLocal(raw: unknown, fallback = 'system'): string {
  return normalizeViewFontFamily(raw, fallback as any);
}

export function getViewFontFamilyCssLocal(raw: unknown): string {
  return getViewFontFamilyCss(raw);
}

export function getViewFontFamilyLabelLocal(raw: unknown): string {
  return getViewFontFamilyLabel(raw);
}

export function probeFontsViaCanvasWidth(): string[] {
  const candidates = STANDARD_SYSTEM_FONT_CANDIDATES || SYSTEM_FONT_PROBE_CANDIDATES_LOCAL;
  const detected: string[] = [];
  if (typeof document === 'undefined') return [...candidates.slice(0, 12)];
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return [...candidates.slice(0, 12)];
    const sample = 'mmmmmmmmmmlliWWWWW0123456789@#&gjpqy';
    const baseFamilies = ['monospace', 'sans-serif', 'serif'] as const;
    const baseWidths: Record<string, number> = {};
    baseFamilies.forEach((base) => {
      ctx.font = `72px ${base}`;
      baseWidths[base] = ctx.measureText(sample).width;
    });
    candidates.forEach((fontName) => {
      const safe = sanitizeSystemFontNameLocal(fontName);
      if (!safe) return;
      const isAvailable = baseFamilies.some((base) => {
        ctx.font = `72px '${safe}', ${base}`;
        return Math.abs(ctx.measureText(sample).width - baseWidths[base]) > 0.05;
      });
      if (isAvailable) {
        detected.push(safe);
      }
    });
  } catch {
    // Ignore
  }
  return detected;
}

export function buildFontEntriesList(rawFamilyNames: readonly string[]): SystemFontEntry[] {
  const entries: SystemFontEntry[] = [
    {
      key: 'system',
      label: 'Système par défaut',
      cssStack: LOCAL_VIEW_FONT_FAMILY_MAP.system.cssStack,
      isBuiltin: true,
    },
  ];
  const seenLower = new Set(['system', 'système par défaut', 'systeme par defaut']);
  const legacyByFamilyLower = new Map<string, string>([
    ['arial', 'arial'],
    ['helvetica', 'arial'],
    ['segoe ui', 'segoe'],
    ['roboto', 'roboto'],
    ['verdana', 'verdana'],
    ['tahoma', 'tahoma'],
    ['trebuchet ms', 'trebuchet'],
    ['georgia', 'georgia'],
    ['times new roman', 'times'],
    ['courier new', 'courier'],
  ]);

  const sortedNames = Array.from(
    new Set(rawFamilyNames.map(sanitizeSystemFontNameLocal).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));

  sortedNames.forEach((fam) => {
    const low = fam.toLowerCase();
    if (seenLower.has(low)) return;
    seenLower.add(low);
    const mappedLegacyKey = legacyByFamilyLower.get(low);
    if (
      mappedLegacyKey &&
      LOCAL_VIEW_FONT_FAMILY_MAP[mappedLegacyKey] &&
      !seenLower.has(`key:${mappedLegacyKey}`)
    ) {
      seenLower.add(`key:${mappedLegacyKey}`);
      entries.push({
        key: mappedLegacyKey,
        label: fam,
        cssStack: `'${fam.replace(/'/g, '')}', ${LOCAL_VIEW_FONT_FAMILY_MAP[mappedLegacyKey].cssStack}`,
        isBuiltin: false,
      });
    } else {
      const key = `sysfont:${fam}`;
      entries.push({
        key,
        label: fam,
        cssStack: getViewFontFamilyCssLocal(key),
        isBuiltin: false,
      });
    }
  });

  Object.values(LOCAL_VIEW_FONT_FAMILY_MAP).forEach((opt) => {
    if (opt.key === 'system') return;
    if (!entries.some((e) => e.key === opt.key)) {
      entries.push({
        key: opt.key,
        label: opt.label,
        cssStack: opt.cssStack,
        isBuiltin: true,
      });
    }
  });

  return entries;
}

export function getAvailableSystemFontEntriesSync(): SystemFontEntry[] {
  if (!cachedDetectedSystemFontEntries) {
    const canvasDetected = probeFontsViaCanvasWidth();
    localFontDetectionSource = 'canvas';
    cachedDetectedSystemFontEntries = buildFontEntriesList(canvasDetected);
  }
  const activeKey = normalizeViewFontFamilyLocal(AppState?.parametres?.view_font_family, 'system');
  if (activeKey && !cachedDetectedSystemFontEntries.some((e) => e.key === activeKey)) {
    cachedDetectedSystemFontEntries = [
      cachedDetectedSystemFontEntries[0],
      {
        key: activeKey,
        label: getViewFontFamilyLabelLocal(activeKey),
        cssStack: getViewFontFamilyCssLocal(activeKey),
        isBuiltin: false,
      },
      ...cachedDetectedSystemFontEntries.slice(1),
    ];
  }
  return cachedDetectedSystemFontEntries;
}

export async function refreshSystemFontsViaLocalFontApi(): Promise<SystemFontEntry[]> {
  if (localFontApiQueried) return getAvailableSystemFontEntriesSync();
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win || typeof win.queryLocalFonts !== 'function') {
    return getAvailableSystemFontEntriesSync();
  }
  try {
    const fonts = await win.queryLocalFonts();
    if (Array.isArray(fonts) && fonts.length > 0) {
      const families = fonts
        .map((f: any) => (f && typeof f.family === 'string' ? f.family.trim() : ''))
        .filter(Boolean);
      if (families.length > 0) {
        localFontApiQueried = true;
        localFontDetectionSource = 'localFontAccess';
        const merged = [...families, ...probeFontsViaCanvasWidth()];
        cachedDetectedSystemFontEntries = buildFontEntriesList(merged);
      }
    }
  } catch {
    // Permission refusée ou contexte restreint : maintien silencieux du repli Canvas
  }
  return getAvailableSystemFontEntriesSync();
}

export function renderSystemFontPickerOptions(
  pickerEl: HTMLElement | null,
  selectedKey: unknown,
  filterQuery = ''
): void {
  if (!pickerEl) return;
  const normSelected = normalizeViewFontFamilyLocal(selectedKey, 'system');
  const currentLabelEl = pickerEl.querySelector<HTMLElement>('.sys-font-picker-current');
  const triggerEl = pickerEl.querySelector<HTMLElement>('.sys-font-picker-trigger');
  const listEl = pickerEl.querySelector<HTMLElement>('.sys-font-picker-list');
  const metaEl = pickerEl.querySelector<HTMLElement>('.sys-font-picker-meta');
  const activeCss = getViewFontFamilyCssLocal(normSelected);
  const activeLabel = getViewFontFamilyLabelLocal(normSelected);

  if (currentLabelEl) {
    currentLabelEl.textContent = activeLabel;
    currentLabelEl.style.fontFamily = activeCss;
  }
  if (triggerEl) {
    triggerEl.style.fontFamily = activeCss;
  }
  if (!listEl) return;

  const allEntries = getAvailableSystemFontEntriesSync();
  const rawQ = String(filterQuery || '').trim();
  const resetBtn = pickerEl.querySelector<HTMLButtonElement>('.btn-sys-font-search-reset');
  if (resetBtn) {
    resetBtn.hidden = rawQ.length === 0;
  }
  const filtered = rawQ
    ? allEntries.filter((it) => evaluateTextFilterQuery(it.label, rawQ, { isRegex: false }))
    : allEntries;

  if (filtered.length === 0) {
    listEl.innerHTML = `<div style="padding: 8px; font-size: 11px; color: var(--color-text-muted); text-align: center;">Aucune police trouvée</div>`;
  } else {
    listEl.innerHTML = filtered
      .map((it) => {
        const isSel = it.key === normSelected;
        return `<button type="button" class="sys-font-picker-option ${isSel ? 'is-selected' : ''}" role="option" aria-selected="${isSel ? 'true' : 'false'}" data-sys-font-key="${escapeHtml(it.key)}" style="font-family: ${escapeHtml(it.cssStack)};" title="${escapeHtml(it.label)}"><span class="sys-font-picker-opt-name">${escapeHtml(it.label)}</span><span class="sys-font-picker-opt-sample" style="font-family: ${escapeHtml(it.cssStack)};">AaBb 123</span></button>`;
      })
      .join('');
  }

  if (metaEl) {
    const srcTxt =
      localFontDetectionSource === 'localFontAccess'
        ? 'Polices locales détectées (API système)'
        : 'Polices système détectées';
    metaEl.innerHTML = `<span>${srcTxt} (${allEntries.length})</span>`;
  }
}

export function syncAllSystemFontPickersUI(rawKey?: unknown): void {
  if (typeof document === 'undefined') return;
  const fontKey = normalizeViewFontFamilyLocal(
    rawKey !== undefined ? rawKey : AppState?.parametres?.view_font_family,
    'system'
  );
  document.querySelectorAll<HTMLElement>('.sys-font-picker').forEach((pickerEl) => {
    const searchInput = pickerEl.querySelector<HTMLInputElement>('.sys-font-picker-search');
    renderSystemFontPickerOptions(pickerEl, fontKey, searchInput ? searchInput.value : '');
  });
}

export function closeAllSystemFontPickers(exceptEl: Element | null = null): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll<HTMLElement>('.sys-font-picker.is-open').forEach((pickerEl) => {
    if (exceptEl && pickerEl === exceptEl) return;
    pickerEl.classList.remove('is-open');
    const trig = pickerEl.querySelector('.sys-font-picker-trigger');
    if (trig) trig.setAttribute('aria-expanded', 'false');
  });
}

export function getCurrentPickerFontKey(pickerEl: HTMLElement | null): string {
  if (pickerEl?.id === 'param-sys-font-picker' && typeof document !== 'undefined') {
    const hiddenInput = document.getElementById('param-form-view-font-family') as HTMLInputElement | null;
    if (hiddenInput && hiddenInput.value) {
      return normalizeViewFontFamilyLocal(hiddenInput.value, 'system');
    }
  }
  return normalizeViewFontFamilyLocal(AppState?.parametres?.view_font_family, 'system');
}

export function bindSystemFontPickerElement(
  pickerEl: HTMLElement | null,
  onSelectFontKey?: (fontKey: string) => void
): void {
  if (!pickerEl || pickerEl.dataset.boundSysFontPicker === '1') return;
  pickerEl.dataset.boundSysFontPicker = '1';
  const triggerEl = pickerEl.querySelector<HTMLElement>('.sys-font-picker-trigger');
  const searchEl = pickerEl.querySelector<HTMLInputElement>('.sys-font-picker-search');
  const listEl = pickerEl.querySelector<HTMLElement>('.sys-font-picker-list');

  renderSystemFontPickerOptions(pickerEl, AppState?.parametres?.view_font_family || 'system', '');

  triggerEl?.addEventListener('click', async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const willOpen = !pickerEl.classList.contains('is-open');
    closeAllSystemFontPickers(pickerEl);
    pickerEl.classList.toggle('is-open', willOpen);
    triggerEl.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (willOpen) {
      if (searchEl) searchEl.value = '';
      renderSystemFontPickerOptions(pickerEl, getCurrentPickerFontKey(pickerEl), '');
      await refreshSystemFontsViaLocalFontApi();
      if (pickerEl.classList.contains('is-open')) {
        renderSystemFontPickerOptions(
          pickerEl,
          getCurrentPickerFontKey(pickerEl),
          searchEl ? searchEl.value : ''
        );
      }
    }
  });

  searchEl?.addEventListener('click', (ev) => ev.stopPropagation());
  searchEl?.addEventListener('input', () => {
    renderSystemFontPickerOptions(pickerEl, getCurrentPickerFontKey(pickerEl), searchEl.value);
  });

  const resetSearchBtn = pickerEl.querySelector<HTMLButtonElement>('.btn-sys-font-search-reset');
  resetSearchBtn?.addEventListener('mousedown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
  });
  resetSearchBtn?.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (searchEl) {
      searchEl.value = '';
      searchEl.focus();
    }
    resetSearchBtn.hidden = true;
    renderSystemFontPickerOptions(pickerEl, getCurrentPickerFontKey(pickerEl), '');
  });

  const closeBtn = pickerEl.querySelector<HTMLElement>('[data-close-sys-font-picker]');
  closeBtn?.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    closeAllSystemFontPickers();
    triggerEl?.focus();
  });

  listEl?.addEventListener('click', (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    const optBtn = target ? target.closest('[data-sys-font-key]') : null;
    if (!optBtn) return;
    ev.preventDefault();
    ev.stopPropagation();
    const chosenKey = normalizeViewFontFamilyLocal(optBtn.getAttribute('data-sys-font-key'), 'system');
    pickerEl.classList.remove('is-open');
    if (triggerEl) triggerEl.setAttribute('aria-expanded', 'false');
    if (typeof onSelectFontKey === 'function') {
      onSelectFontKey(chosenKey);
    }
    renderSystemFontPickerOptions(pickerEl, chosenKey, '');
  });
}

export function normalizeViewFontSizeLocal(raw: unknown, fallback = 13): number {
  return normalizeViewFontSize(raw, fallback);
}

export function stepViewFontSizeLocal(current: unknown, delta: number): number {
  return stepViewFontSize(current, delta);
}

export function applyViewTypographyToDOM(
  rawFamily?: unknown,
  rawSize?: unknown
): { fontKey: string; fontSize: number; cssStack: string } {
  const fontKey = normalizeViewFontFamilyLocal(
    rawFamily !== undefined ? rawFamily : AppState?.parametres?.view_font_family,
    'system'
  );
  const fontSize = normalizeViewFontSizeLocal(
    rawSize !== undefined ? rawSize : AppState?.parametres?.view_font_size,
    13
  );
  const cssStack = getViewFontFamilyCssLocal(fontKey);
  const cb = getUiCoreCallbacks();

  if (typeof document !== 'undefined') {
    const rootStyle = document.documentElement?.style;
    if (rootStyle) {
      rootStyle.setProperty('--view-font-family', cssStack);
      rootStyle.setProperty('--view-font-size', `${fontSize}px`);
    }
    if (document.body) {
      document.body.setAttribute('data-view-font-family', fontKey);
      document.body.setAttribute('data-view-font-size', String(fontSize));
    }
    const familySel = document.getElementById('param-form-view-font-family') as HTMLInputElement | null;
    if (familySel) {
      if (String(familySel.value) !== fontKey) {
        familySel.value = fontKey;
      }
      familySel.style.fontFamily = cssStack;
    }
    syncAllSystemFontPickersUI(fontKey);
    const sizeSel = document.getElementById('param-form-view-font-size') as HTMLSelectElement | null;
    if (sizeSel && String(sizeSel.value) !== String(fontSize)) {
      sizeSel.value = String(fontSize);
    }
    const hdrFontBtn = document.getElementById('btn-header-font-size');
    if (hdrFontBtn) {
      hdrFontBtn.classList.toggle('is-custom-font-size', fontSize !== 13 || fontKey !== 'system');
      hdrFontBtn.title = `Police et taille (${getViewFontFamilyLabelLocal(fontKey)} · ${fontSize} px)`;
    }
  }
  cb.renderHeaderFontSizePopover?.();
  return { fontKey, fontSize, cssStack };
}

export function persistViewFontFamily(
  rawFamily: unknown,
  options: { save?: boolean; showFeedback?: boolean } = {}
): string {
  const nextFamily = normalizeViewFontFamilyLocal(rawFamily, 'system');
  const cb = getUiCoreCallbacks();
  if (AppState && AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.view_font_family = nextFamily;
  }
  try {
    localStorage.setItem(STORAGE_KEY_VIEW_FONT_FAMILY, nextFamily);
  } catch {
    // Ignore
  }
  applyViewTypographyToDOM(nextFamily, AppState?.parametres?.view_font_size);
  if (options.save !== false) {
    void saveStateToStorage();
  }
  if (AppState?.activeView === 'cal_weekly' && typeof cb.renderCalendarWeeklyView === 'function') {
    cb.renderCalendarWeeklyView();
  } else if (AppState?.activeView === 'cal_monthly' && typeof cb.updateMonthlyViewportFit === 'function') {
    cb.updateMonthlyViewportFit();
  }
  if (options.showFeedback) {
    showToast(
      `Police des vues : ${getViewFontFamilyLabelLocal(nextFamily)} enregistrée par défaut.`,
      'info'
    );
  }
  return nextFamily;
}

export function persistViewFontSize(
  rawSize: unknown,
  options: { save?: boolean; showFeedback?: boolean } = {}
): number {
  const nextSize = normalizeViewFontSizeLocal(rawSize, 13);
  const cb = getUiCoreCallbacks();
  if (AppState && AppState.parametres && typeof AppState.parametres === 'object') {
    AppState.parametres.view_font_size = nextSize;
  }
  try {
    localStorage.setItem(STORAGE_KEY_VIEW_FONT_SIZE, String(nextSize));
  } catch {
    // Ignore
  }
  applyViewTypographyToDOM(AppState?.parametres?.view_font_family, nextSize);
  if (options.save !== false) {
    void saveStateToStorage();
  }
  if (AppState?.activeView === 'cal_weekly' && typeof cb.renderCalendarWeeklyView === 'function') {
    cb.renderCalendarWeeklyView();
  } else if (AppState?.activeView === 'cal_monthly' && typeof cb.updateMonthlyViewportFit === 'function') {
    cb.updateMonthlyViewportFit();
  }
  if (options.showFeedback) {
    showToast(
      `Taille de police des vues : ${nextSize}px${nextSize === 13 ? ' (par défaut)' : ''} enregistrée par défaut.`,
      'info'
    );
  }
  return nextSize;
}

/* ==========================================================================
   TAILLES PAR GROUPES INDÉPENDANTES DE LA POLICE GLOBALE (`#modal-display-sizes`)
   ========================================================================== */
export function normalizeMenuButtonScaleLocal(
  raw: unknown,
  fallback: number = DEFAULT_MENU_BUTTON_SCALE
): number {
  return normalizeMenuButtonScale(raw, fallback);
}

export function normalizeElementBadgeButtonScaleLocal(
  raw: unknown,
  fallback: number = DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
): number {
  return normalizeElementBadgeButtonScale(raw, fallback);
}

export function normalizeCheckboxSizeLocal(
  raw: unknown,
  fallback: number = DEFAULT_CHECKBOX_SIZE
): number {
  return normalizeCheckboxSize(raw, fallback);
}

export function normalizeCollapseButtonSizeLocal(
  raw: unknown,
  fallback: number = DEFAULT_COLLAPSE_BUTTON_SIZE
): number {
  return normalizeCollapseButtonSize(raw, fallback);
}

export function stepMenuButtonScaleLocal(current: unknown, deltaSteps: number): number {
  const steps = Number.isFinite(deltaSteps) ? Math.trunc(deltaSteps) : 0;
  return stepMenuButtonScale(current, steps * STEP_MENU_BUTTON_SCALE);
}

export function stepElementBadgeButtonScaleLocal(current: unknown, deltaSteps: number): number {
  const steps = Number.isFinite(deltaSteps) ? Math.trunc(deltaSteps) : 0;
  return stepElementBadgeButtonScale(current, steps * STEP_ELEMENT_BADGE_BUTTON_SCALE);
}

export function stepCheckboxSizeLocal(current: unknown, deltaSteps: number): number {
  const steps = Number.isFinite(deltaSteps) ? Math.trunc(deltaSteps) : 0;
  return stepCheckboxSize(current, steps * STEP_CHECKBOX_SIZE);
}

export function stepCollapseButtonSizeLocal(current: unknown, deltaSteps: number): number {
  const steps = Number.isFinite(deltaSteps) ? Math.trunc(deltaSteps) : 0;
  return stepCollapseButtonSize(current, steps * STEP_COLLAPSE_BUTTON_SIZE);
}

export function applyDisplaySizesToDOM(
  rawMenuScale?: unknown,
  rawCheckboxSize?: unknown,
  rawCollapseSize?: unknown,
  rawElementBadgeScale?: unknown
): {
  menuButtonScale: number;
  elementBadgeButtonScale: number;
  checkboxSize: number;
  collapseButtonSize: number;
} {
  const menuButtonScale = normalizeMenuButtonScaleLocal(
    rawMenuScale !== undefined ? rawMenuScale : AppState?.parametres?.menu_button_scale,
    DEFAULT_MENU_BUTTON_SCALE
  );
  const elementBadgeButtonScale = normalizeElementBadgeButtonScaleLocal(
    rawElementBadgeScale !== undefined
      ? rawElementBadgeScale
      : AppState?.parametres?.element_badge_button_scale,
    DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
  );
  const checkboxSize = normalizeCheckboxSizeLocal(
    rawCheckboxSize !== undefined ? rawCheckboxSize : AppState?.parametres?.checkbox_size,
    DEFAULT_CHECKBOX_SIZE
  );
  const collapseButtonSize = normalizeCollapseButtonSizeLocal(
    rawCollapseSize !== undefined ? rawCollapseSize : AppState?.parametres?.collapse_button_size,
    DEFAULT_COLLAPSE_BUTTON_SIZE
  );

  const menuRatio = menuButtonScale / 100;
  const elemRatio = elementBadgeButtonScale / 100;

  if (typeof document !== 'undefined') {
    const rootStyle = document.documentElement?.style;
    if (rootStyle) {
      // Groupe 1 : Boutons du menu (lignes 1 à 5, barres secondaires, popovers, sous-menus, Menu Principal)
      rootStyle.setProperty('--ui-menu-btn-scale', menuRatio.toFixed(2));
      rootStyle.setProperty('--menu-btn-h', `${Math.round(36 * menuRatio)}px`);
      rootStyle.setProperty('--menu-btn-font-size', `${Math.round(13.5 * menuRatio * 2) / 2}px`);
      rootStyle.setProperty('--menu-btn-pad-y', `${Math.round(6 * menuRatio)}px`);
      rootStyle.setProperty('--menu-btn-pad-x', `${Math.round(11 * menuRatio)}px`);
      rootStyle.setProperty('--menu-btn-gap', `${Math.round(6 * menuRatio)}px`);
      rootStyle.setProperty('--menu-btn-icon-size', `${Math.round(20 * menuRatio)}px`);
      rootStyle.setProperty('--clay-std-icon-size', `${Math.round(36 * menuRatio)}px`);
      rootStyle.setProperty('--header-sq-size', `${Math.round(36 * menuRatio)}px`);

      // Groupe 2 : Boutons & badges des éléments dans toutes les vues (Liste WBS, Journée, Semaine, Mois, Année)
      rootStyle.setProperty('--ui-elem-badge-btn-scale', elemRatio.toFixed(2));
      rootStyle.setProperty('--elem-btn-h', `${Math.round(36 * elemRatio)}px`);
      rootStyle.setProperty('--elem-btn-font-size', `${Math.round(11.5 * elemRatio * 2) / 2}px`);
      rootStyle.setProperty('--elem-btn-pad-y', `${Math.round(3 * elemRatio)}px`);
      rootStyle.setProperty('--elem-btn-pad-x', `${Math.round(7 * elemRatio)}px`);
      rootStyle.setProperty('--elem-btn-gap', `${Math.round(5 * elemRatio)}px`);
      rootStyle.setProperty('--elem-btn-icon-size', `${Math.round(18 * elemRatio)}px`);
      rootStyle.setProperty('--elem-badge-min-h', `${Math.round(20 * elemRatio)}px`);
      rootStyle.setProperty('--elem-badge-font-size', `${Math.round(10.5 * elemRatio * 2) / 2}px`);
      rootStyle.setProperty('--elem-badge-pad-y', `${Math.round(2 * elemRatio)}px`);
      rootStyle.setProperty('--elem-badge-pad-x', `${Math.round(6 * elemRatio)}px`);
      rootStyle.setProperty('--elem-badge-gap', `${Math.round(4 * elemRatio)}px`);
      rootStyle.setProperty('--elem-badge-icon-size', `${Math.round(12 * elemRatio)}px`);

      // Groupes 3 & 4 : Cases à cocher et pliage/dépliage hiérarchique (strictement indépendants)
      rootStyle.setProperty('--ui-checkbox-size-px', `${checkboxSize}px`);
      rootStyle.setProperty('--ui-collapse-btn-size-px', `${collapseButtonSize}px`);
    }
    if (document.body) {
      document.body.setAttribute('data-menu-button-scale', String(menuButtonScale));
      document.body.setAttribute(
        'data-element-badge-button-scale',
        String(elementBadgeButtonScale)
      );
      document.body.setAttribute('data-checkbox-size', String(checkboxSize));
      document.body.setAttribute('data-collapse-button-size', String(collapseButtonSize));
    }
    const isCustom =
      menuButtonScale !== DEFAULT_MENU_BUTTON_SCALE ||
      elementBadgeButtonScale !== DEFAULT_ELEMENT_BADGE_BUTTON_SCALE ||
      checkboxSize !== DEFAULT_CHECKBOX_SIZE ||
      collapseButtonSize !== DEFAULT_COLLAPSE_BUTTON_SIZE;
    const hdrBtn = document.getElementById('btn-header-display-sizes');
    if (hdrBtn) {
      hdrBtn.classList.toggle('is-custom-display-sizes', isCustom);
      const summary = `Tailles d'affichage : Menu ${menuButtonScale}% · Éléments ${elementBadgeButtonScale}% · Cases ${checkboxSize}px · Pliage ${collapseButtonSize}px`;
      hdrBtn.title = summary;
      hdrBtn.setAttribute('aria-label', summary);
    }
  }

  const cb = getUiCoreCallbacks();
  cb.syncDisplaySizesModalUI?.();
  cb.syncStickyHeaderOffsets?.();
  return { menuButtonScale, elementBadgeButtonScale, checkboxSize, collapseButtonSize };
}

function refreshViewportFitAfterDisplaySizesChange(): void {
  const cb = getUiCoreCallbacks();
  if (AppState?.activeView === 'cal_monthly' && typeof cb.updateMonthlyViewportFit === 'function') {
    cb.updateMonthlyViewportFit();
  } else if (AppState?.activeView === 'cal_weekly' && typeof cb.renderCalendarWeeklyView === 'function') {
    cb.renderCalendarWeeklyView();
  }
}

export function persistMenuButtonScale(
  rawScale: unknown,
  options: { save?: boolean; showFeedback?: boolean } = {}
): number {
  const nextVal = normalizeMenuButtonScaleLocal(rawScale, DEFAULT_MENU_BUTTON_SCALE);
  if (AppState?.parametres) {
    AppState.parametres.menu_button_scale = nextVal;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_MENU_BUTTON_SCALE, String(nextVal));
    }
  } catch {
    // Ignore
  }
  applyDisplaySizesToDOM(
    nextVal,
    AppState?.parametres?.checkbox_size,
    AppState?.parametres?.collapse_button_size,
    AppState?.parametres?.element_badge_button_scale
  );
  if (options.save !== false) {
    void saveStateToStorage();
  }
  refreshViewportFitAfterDisplaySizesChange();
  if (options.showFeedback) {
    showToast(
      `Taille des boutons du menu : ${nextVal}%${nextVal === DEFAULT_MENU_BUTTON_SCALE ? ' (par défaut)' : ''}.`,
      'info'
    );
  }
  return nextVal;
}

export function persistElementBadgeButtonScale(
  rawScale: unknown,
  options: { save?: boolean; showFeedback?: boolean } = {}
): number {
  const nextVal = normalizeElementBadgeButtonScaleLocal(
    rawScale,
    DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
  );
  if (AppState?.parametres) {
    AppState.parametres.element_badge_button_scale = nextVal;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE, String(nextVal));
    }
  } catch {
    // Ignore
  }
  applyDisplaySizesToDOM(
    AppState?.parametres?.menu_button_scale,
    AppState?.parametres?.checkbox_size,
    AppState?.parametres?.collapse_button_size,
    nextVal
  );
  if (options.save !== false) {
    void saveStateToStorage();
  }
  refreshViewportFitAfterDisplaySizesChange();
  if (options.showFeedback) {
    showToast(
      `Taille des boutons et badges des éléments : ${nextVal}%${nextVal === DEFAULT_ELEMENT_BADGE_BUTTON_SCALE ? ' (par défaut)' : ''}.`,
      'info'
    );
  }
  return nextVal;
}

export function persistCheckboxSize(
  rawSize: unknown,
  options: { save?: boolean; showFeedback?: boolean } = {}
): number {
  const nextVal = normalizeCheckboxSizeLocal(rawSize, DEFAULT_CHECKBOX_SIZE);
  if (AppState?.parametres) {
    AppState.parametres.checkbox_size = nextVal;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_CHECKBOX_SIZE, String(nextVal));
    }
  } catch {
    // Ignore
  }
  applyDisplaySizesToDOM(
    AppState?.parametres?.menu_button_scale,
    nextVal,
    AppState?.parametres?.collapse_button_size,
    AppState?.parametres?.element_badge_button_scale
  );
  if (options.save !== false) {
    void saveStateToStorage();
  }
  if (options.showFeedback) {
    showToast(
      `Taille des cases à cocher : ${nextVal}px${nextVal === DEFAULT_CHECKBOX_SIZE ? ' (par défaut)' : ''}.`,
      'info'
    );
  }
  return nextVal;
}

export function persistCollapseButtonSize(
  rawSize: unknown,
  options: { save?: boolean; showFeedback?: boolean } = {}
): number {
  const nextVal = normalizeCollapseButtonSizeLocal(rawSize, DEFAULT_COLLAPSE_BUTTON_SIZE);
  if (AppState?.parametres) {
    AppState.parametres.collapse_button_size = nextVal;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_COLLAPSE_BUTTON_SIZE, String(nextVal));
    }
  } catch {
    // Ignore
  }
  applyDisplaySizesToDOM(
    AppState?.parametres?.menu_button_scale,
    AppState?.parametres?.checkbox_size,
    nextVal,
    AppState?.parametres?.element_badge_button_scale
  );
  if (options.save !== false) {
    void saveStateToStorage();
  }
  if (options.showFeedback) {
    showToast(
      `Taille des boutons de pliage/dépliage : ${nextVal}px${nextVal === DEFAULT_COLLAPSE_BUTTON_SIZE ? ' (par défaut)' : ''}.`,
      'info'
    );
  }
  return nextVal;
}

export function resetAllDisplaySizes(
  options: { save?: boolean; showFeedback?: boolean } = {}
): {
  menuButtonScale: number;
  elementBadgeButtonScale: number;
  checkboxSize: number;
  collapseButtonSize: number;
} {
  if (AppState?.parametres) {
    AppState.parametres.menu_button_scale = DEFAULT_MENU_BUTTON_SCALE;
    AppState.parametres.element_badge_button_scale = DEFAULT_ELEMENT_BADGE_BUTTON_SCALE;
    AppState.parametres.checkbox_size = DEFAULT_CHECKBOX_SIZE;
    AppState.parametres.collapse_button_size = DEFAULT_COLLAPSE_BUTTON_SIZE;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_MENU_BUTTON_SCALE, String(DEFAULT_MENU_BUTTON_SCALE));
      localStorage.setItem(
        STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE,
        String(DEFAULT_ELEMENT_BADGE_BUTTON_SCALE)
      );
      localStorage.setItem(STORAGE_KEY_CHECKBOX_SIZE, String(DEFAULT_CHECKBOX_SIZE));
      localStorage.setItem(STORAGE_KEY_COLLAPSE_BUTTON_SIZE, String(DEFAULT_COLLAPSE_BUTTON_SIZE));
    }
  } catch {
    // Ignore
  }
  const applied = applyDisplaySizesToDOM(
    DEFAULT_MENU_BUTTON_SCALE,
    DEFAULT_CHECKBOX_SIZE,
    DEFAULT_COLLAPSE_BUTTON_SIZE,
    DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
  );
  if (options.save !== false) {
    void saveStateToStorage();
  }
  refreshViewportFitAfterDisplaySizesChange();
  if (options.showFeedback) {
    showToast("Tailles d'affichage réinitialisées aux valeurs par défaut.", 'info');
  }
  return applied;
}

/* ==========================================================================
   MODALE D'AVERTISSEMENT DE RÉVISION (`AppRevisionMonitor`)
   ========================================================================== */
export function setupRevisionNoticeUI(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const win = window as any;
  if (win.__revisionNoticeBound || !win.AppRevisionMonitor) return;
  win.__revisionNoticeBound = true;

  const monitor = win.AppRevisionMonitor;
  const cb = getUiCoreCallbacks();
  const titleEl = document.getElementById('revision-notice-title');
  const calloutEl = document.getElementById('revision-notice-callout');
  const detailsEl = document.getElementById('revision-notice-details');
  const reloadBtn = document.getElementById('btn-revision-notice-reload');
  const closeBtn = document.getElementById('btn-revision-notice-close');
  const closeXBtn = document.getElementById('btn-revision-notice-x');

  let activeNoticeStatus: any = null;
  const fallbackVerLabel = `v${APP_VERSION}`;

  function fmtTs(iso: string | undefined): string {
    if (!iso) return 'Révision locale';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function fmtVer(raw: string | undefined): string {
    if (monitor.simplifyVersionLabel) {
      return monitor.simplifyVersionLabel(raw || fallbackVerLabel);
    }
    const clean = String(raw || fallbackVerLabel)
      .trim()
      .replace(/-[a-z0-9._-]+$/i, '');
    return clean.startsWith('v') || clean.startsWith('V') ? `v${clean.slice(1)}` : `v${clean}`;
  }

  function syncLogoTooltipWithRevision(): void {
    const stamp = monitor.getCurrentStampFromDOM();
    const cleanVer = fmtVer(stamp.revisionId || fallbackVerLabel).replace(/^v/i, '');
    const logoEl = document.getElementById('brand-logo');
    const tipEl = logoEl?.querySelector('.brand-logo-tooltip');
    const label = `Mes Agendas Autonomes v${cleanVer}`;
    if (logoEl) {
      logoEl.setAttribute('title', label);
      logoEl.setAttribute('aria-label', label);
    }
    if (tipEl) tipEl.textContent = label;
  }

  function renderAndOpenRevisionModal(status: any): void {
    if (!status || status.kind === 'none') return;
    activeNoticeStatus = status;

    if (status.kind === 'updated_loaded') {
      if (titleEl) titleEl.textContent = '✅ Nouvelle révision chargée dans le navigateur';
      if (calloutEl) {
        calloutEl.style.borderColor = 'var(--color-success-text, #10b981)';
        calloutEl.innerHTML =
          "<strong>L'application a été modifiée et votre navigateur est bien à jour.</strong><br />Vous êtes en train de tester la toute dernière révision de l'application.";
      }
      if (detailsEl) {
        detailsEl.innerHTML = `
          <div class="revision-compare-row">
            <span>Révision précédente du navigateur :</span>
            <span style="text-align: right;">
              <span class="revision-code-value" style="color: var(--color-text-muted);">${escapeHtml(fmtVer(status.previous.revisionId))}</span><br />
              <span style="font-size: 10.5px; color: var(--color-text-muted);">${escapeHtml(fmtTs(status.previous.builtAtIso))}</span>
            </span>
          </div>
          <div class="revision-compare-row" style="border-color: var(--color-success-text, #10b981);">
            <span><strong>Révision active actuelle :</strong></span>
            <span style="text-align: right;">
              <span class="revision-code-value" style="color: var(--color-success-text, #10b981);">${escapeHtml(fmtVer(status.current.revisionId))}</span><br />
              <span style="font-size: 10.5px; color: var(--color-text-muted);">${escapeHtml(fmtTs(status.current.builtAtIso))}</span>
            </span>
          </div>
        `;
      }
      if (reloadBtn) reloadBtn.style.display = 'none';
    } else if (status.kind === 'stale_in_browser') {
      if (titleEl) titleEl.textContent = '⚠️ Application modifiée — Navigateur non rechargé';
      if (calloutEl) {
        calloutEl.style.borderColor = 'var(--color-warning-border, #f59e0b)';
        calloutEl.innerHTML =
          "<strong>L'application a été modifiée sur le serveur, mais ce navigateur affiche encore l'ancienne révision.</strong><br />Cliquez sur « Charger la dernière révision » pour tester immédiatement la version modifiée.";
      }
      if (detailsEl) {
        detailsEl.innerHTML = `
          <div class="revision-compare-row">
            <span>Révision actuellement affichée ici :</span>
            <span style="text-align: right;">
              <span class="revision-code-value" style="color: var(--color-warning-text, #f59e0b);">${escapeHtml(fmtVer(status.current.revisionId))}</span><br />
              <span style="font-size: 10.5px; color: var(--color-text-muted);">${escapeHtml(fmtTs(status.current.builtAtIso))}</span>
            </span>
          </div>
          <div class="revision-compare-row" style="border-color: var(--color-primary);">
            <span><strong>Nouvelle révision disponible :</strong></span>
            <span style="text-align: right;">
              <span class="revision-code-value">${escapeHtml(fmtVer(status.serverLatest.revisionId))}</span><br />
              <span style="font-size: 10.5px; color: var(--color-text-muted);">${escapeHtml(fmtTs(status.serverLatest.builtAtIso))}</span>
            </span>
          </div>
        `;
      }
      if (reloadBtn) reloadBtn.style.display = 'inline-flex';
    } else if (status.kind === 'up_to_date_manual') {
      if (titleEl) titleEl.textContent = "🔍 État de la révision de l'application";
      if (calloutEl) {
        calloutEl.style.borderColor = 'var(--color-primary)';
        calloutEl.innerHTML = status.checkedServer
          ? "<strong>Votre navigateur exécute bien la dernière révision disponible sur le serveur.</strong><br />Aucune modification en attente de rechargement n'a été détectée."
          : '<strong>Révision locale autonome active dans ce navigateur.</strong>';
      }
      if (detailsEl) {
        detailsEl.innerHTML = `
          <div class="revision-compare-row">
            <span><strong>Révision active dans le navigateur :</strong></span>
            <span style="text-align: right;">
              <span class="revision-code-value">${escapeHtml(fmtVer(status.current.revisionId || fallbackVerLabel))}</span><br />
              <span style="font-size: 10.5px; color: var(--color-text-muted);">${escapeHtml(fmtTs(status.current.builtAtIso))}</span>
            </span>
          </div>
        `;
      }
      if (reloadBtn) reloadBtn.style.display = 'none';
    }

    cb.openModal?.('modal-app-revision-notice');
  }

  function handleUserCloseRevisionModal(): void {
    if (
      activeNoticeStatus?.kind === 'updated_loaded' ||
      activeNoticeStatus?.kind === 'up_to_date_manual'
    ) {
      monitor.acknowledgeLoadedRevision();
    } else if (activeNoticeStatus?.kind === 'stale_in_browser') {
      monitor.dismissStaleServerNotice(activeNoticeStatus.serverLatest);
    }
    activeNoticeStatus = null;
    cb.closeModal?.('modal-app-revision-notice');
  }

  closeBtn?.addEventListener('click', handleUserCloseRevisionModal);
  closeXBtn?.addEventListener('click', handleUserCloseRevisionModal);
  reloadBtn?.addEventListener('click', () => {
    win.AppActivityTracker?.beginOperation('sync', 'Chargement de la dernière révision…');
    void monitor.reloadLatestRevisionFromServer();
  });

  monitor.onNotice((status: any) => {
    renderAndOpenRevisionModal(status);
  });

  syncLogoTooltipWithRevision();
  void monitor.checkOnceAtStartup();
}

registerUiCoreCallbacks({
  normalizeAppThemeLocal,
  applyTheme,
  normalizeElementColorCriterionLocal,
  applyElementColorCriterionToDOM,
  normalizeElementFrameHeightLocal,
  applyElementFrameHeightToDOM,
  normalizeViewFontFamilyLocal,
  normalizeViewFontSizeLocal,
  applyViewTypographyToDOM,
  normalizeMenuButtonScaleLocal,
  normalizeElementBadgeButtonScaleLocal,
  normalizeCheckboxSizeLocal,
  normalizeCollapseButtonSizeLocal,
  applyDisplaySizesToDOM,
});
