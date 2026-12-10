/**
 * @file uiLayoutAndTypography.ts
 * @description Agencement des 5 lignes d’en-tête, visibilité des lignes, favoris et accordéons du Menu Principal, polices système, tailles, 6 hauteurs de cadre et infobulles tactiles.
 */

import {
  type ElementFrameHeightLevel,
  type ViewFontFamilyKey,
  computeReorderedIds,
  type HeaderZoneId,
  type HeaderLayoutMap,
  type CollapsibleHeaderRowId,
  type HeaderRowsVisibilityMap,
} from './datesAndIdentity.ts';

export const MIN_ELEMENT_FRAME_HEIGHT: ElementFrameHeightLevel = 1;
export const MAX_ELEMENT_FRAME_HEIGHT: ElementFrameHeightLevel = 6;
export const DEFAULT_ELEMENT_FRAME_HEIGHT: ElementFrameHeightLevel = 3;

export interface ElementFrameHeightMetrics {
  level: ElementFrameHeightLevel;
  label: string;
  shortLabel: string;
  cardPy: number;
  cardPx: number;
  listGap: number;
  rowMinH: number;
  subPt: number;
  subMt: number;
  dailyDzPy: number;
  calChipPy: number;
  calChipPx: number;
  calChipGap: number;
  weeklyRowStep: number;
}

const ELEMENT_FRAME_HEIGHT_PRESETS: Readonly<Record<ElementFrameHeightLevel, ElementFrameHeightMetrics>> = {
  1: {
    level: 1,
    label: '1 — Minimale (Ultra-compacte)',
    shortLabel: 'Minimale',
    cardPy: 0,
    cardPx: 5,
    listGap: 1,
    rowMinH: 16,
    subPt: 1,
    subMt: 1,
    dailyDzPy: 2,
    calChipPy: 0,
    calChipPx: 3,
    calChipGap: 1,
    weeklyRowStep: 19,
  },
  2: {
    level: 2,
    label: '2 — Compacte',
    shortLabel: 'Compacte',
    cardPy: 1.5,
    cardPx: 6,
    listGap: 2,
    rowMinH: 18,
    subPt: 2,
    subMt: 1.5,
    dailyDzPy: 3,
    calChipPy: 1,
    calChipPx: 4,
    calChipGap: 1.5,
    weeklyRowStep: 21,
  },
  3: {
    level: 3,
    label: '3 — Standard (Par défaut)',
    shortLabel: 'Standard',
    cardPy: 3,
    cardPx: 8,
    listGap: 3,
    rowMinH: 20,
    subPt: 3,
    subMt: 2,
    dailyDzPy: 4,
    calChipPy: 2,
    calChipPx: 5,
    calChipGap: 2,
    weeklyRowStep: 24,
  },
  4: {
    level: 4,
    label: '4 — Confortable',
    shortLabel: 'Confortable',
    cardPy: 5.5,
    cardPx: 9,
    listGap: 4,
    rowMinH: 23,
    subPt: 4,
    subMt: 3,
    dailyDzPy: 6,
    calChipPy: 3.5,
    calChipPx: 6,
    calChipGap: 3,
    weeklyRowStep: 28,
  },
  5: {
    level: 5,
    label: '5 — Aérée',
    shortLabel: 'Aérée',
    cardPy: 8,
    cardPx: 11,
    listGap: 6,
    rowMinH: 26,
    subPt: 5,
    subMt: 4,
    dailyDzPy: 8,
    calChipPy: 5,
    calChipPx: 7,
    calChipGap: 4,
    weeklyRowStep: 32,
  },
  6: {
    level: 6,
    label: '6 — Maximale (Grande)',
    shortLabel: 'Maximale',
    cardPy: 11,
    cardPx: 12,
    listGap: 8,
    rowMinH: 30,
    subPt: 7,
    subMt: 5,
    dailyDzPy: 10,
    calChipPy: 7,
    calChipPx: 8,
    calChipGap: 5,
    weeklyRowStep: 37,
  },
};

export function normalizeElementFrameHeight(
  raw: unknown,
  fallback: ElementFrameHeightLevel = DEFAULT_ELEMENT_FRAME_HEIGHT
): ElementFrameHeightLevel {
  if (raw === null || raw === undefined || raw === '') {
    return fallback;
  }
  const num = Math.round(Number(raw));
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const clamped = Math.max(MIN_ELEMENT_FRAME_HEIGHT, Math.min(MAX_ELEMENT_FRAME_HEIGHT, num));
  return clamped as ElementFrameHeightLevel;
}

export function stepElementFrameHeight(
  current: unknown,
  delta: number
): ElementFrameHeightLevel {
  const base = normalizeElementFrameHeight(current);
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return normalizeElementFrameHeight(base + step, base);
}

export function getElementFrameHeightMetrics(raw: unknown): ElementFrameHeightMetrics {
  const level = normalizeElementFrameHeight(raw);
  return { ...ELEMENT_FRAME_HEIGHT_PRESETS[level] };
}

export function getElementFrameHeightLabel(raw: unknown): string {
  return ELEMENT_FRAME_HEIGHT_PRESETS[normalizeElementFrameHeight(raw)].label;
}

export interface ViewFontFamilyOption {
  id: ViewFontFamilyKey;
  label: string;
  cssStack: string;
}

export const VIEW_FONT_FAMILY_OPTIONS: readonly ViewFontFamilyOption[] = [
  {
    id: 'system',
    label: 'Système par défaut',
    cssStack: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  },
  {
    id: 'arial',
    label: 'Arial / Helvetica',
    cssStack: "Arial, 'Helvetica Neue', Helvetica, sans-serif",
  },
  {
    id: 'segoe',
    label: 'Segoe UI',
    cssStack: "'Segoe UI', system-ui, -apple-system, sans-serif",
  },
  {
    id: 'roboto',
    label: 'Roboto',
    cssStack: "Roboto, 'Noto Sans', 'Droid Sans', Arial, sans-serif",
  },
  {
    id: 'verdana',
    label: 'Verdana',
    cssStack: 'Verdana, Geneva, sans-serif',
  },
  {
    id: 'tahoma',
    label: 'Tahoma',
    cssStack: 'Tahoma, Geneva, Verdana, sans-serif',
  },
  {
    id: 'trebuchet',
    label: 'Trebuchet MS',
    cssStack: "'Trebuchet MS', 'Lucida Sans Unicode', 'Lucida Grande', sans-serif",
  },
  {
    id: 'georgia',
    label: 'Georgia',
    cssStack: "Georgia, 'Book Antiqua', Palatino, serif",
  },
  {
    id: 'times',
    label: 'Times New Roman',
    cssStack: "'Times New Roman', Times, serif",
  },
  {
    id: 'courier',
    label: 'Courier New / Monospace',
    cssStack: "'Courier New', Courier, ui-monospace, monospace",
  },
] as const;

/**
 * Catalogue multi-plateforme (Windows, macOS, Linux, Android, iOS) testé par mesure Canvas
 * lorsque l'API Local Font Access (`window.queryLocalFonts`) n'est pas disponible ou non autorisée.
 */
export const STANDARD_SYSTEM_FONT_CANDIDATES: readonly string[] = [
  'Arial',
  'Arial Narrow',
  'Avenir',
  'Avenir Next',
  'Bahnschrift',
  'Baskerville',
  'Book Antiqua',
  'Calibri',
  'Cambria',
  'Candara',
  'Cantarell',
  'Century Gothic',
  'Cochin',
  'Comic Sans MS',
  'Consolas',
  'Constantia',
  'Corbel',
  'Courier New',
  'DejaVu Sans',
  'DejaVu Sans Mono',
  'DejaVu Serif',
  'Didot',
  'Droid Sans',
  'Fira Code',
  'Fira Sans',
  'Franklin Gothic Medium',
  'Futura',
  'Garamond',
  'Geneva',
  'Georgia',
  'Gill Sans',
  'Helvetica',
  'Helvetica Neue',
  'Hoefler Text',
  'IBM Plex Mono',
  'IBM Plex Sans',
  'Impact',
  'Inter',
  'JetBrains Mono',
  'Liberation Mono',
  'Liberation Sans',
  'Liberation Serif',
  'Lucida Console',
  'Lucida Grande',
  'Lucida Sans Unicode',
  'Manrope',
  'Menlo',
  'Microsoft Sans Serif',
  'Monaco',
  'Noto Sans',
  'Noto Serif',
  'Optima',
  'Outfit',
  'Palatino',
  'Palatino Linotype',
  'Plus Jakarta Sans',
  'Public Sans',
  'Roboto',
  'Roboto Condensed',
  'Roboto Mono',
  'Segoe UI',
  'SF Mono',
  'SF Pro Display',
  'SF Pro Text',
  'Sitka Text',
  'Source Code Pro',
  'Source Sans 3',
  'Source Serif 4',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Ubuntu',
  'Ubuntu Mono',
  'Verdana',
] as const;

export const DEFAULT_VIEW_FONT_FAMILY: ViewFontFamilyKey = 'system';
export const MIN_VIEW_FONT_SIZE = 10 as const;
export const MAX_VIEW_FONT_SIZE = 20 as const;
export const DEFAULT_VIEW_FONT_SIZE = 13 as const;

const VIEW_FONT_FAMILY_MAP: ReadonlyMap<string, ViewFontFamilyOption> = new Map(
  VIEW_FONT_FAMILY_OPTIONS.map((opt) => [opt.id, opt])
);

export function sanitizeSystemFontFamilyName(rawName: unknown): string {
  if (typeof rawName !== 'string') return '';
  const cleaned = rawName
    .replace(/^sysfont:/i, '')
    .replace(/["'<>\\{};:()/*&,\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length > 80) return '';
  return cleaned;
}

export function encodeSystemFontFamilyKey(familyName: string): ViewFontFamilyKey {
  const safe = sanitizeSystemFontFamilyName(familyName);
  return safe ? (`sysfont:${safe}` as ViewFontFamilyKey) : DEFAULT_VIEW_FONT_FAMILY;
}

export function normalizeViewFontFamily(
  raw: unknown,
  fallback: ViewFontFamilyKey = DEFAULT_VIEW_FONT_FAMILY
): ViewFontFamilyKey {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (/^sysfont:/i.test(trimmed)) {
    const family = sanitizeSystemFontFamilyName(trimmed.slice(8));
    return family ? (`sysfont:${family}` as ViewFontFamilyKey) : fallback;
  }

  const clean = trimmed
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!clean) return fallback;
  if (VIEW_FONT_FAMILY_MAP.has(clean)) {
    return clean as ViewFontFamilyKey;
  }
  if (clean.includes('arial') || clean.includes('helvetica')) return 'arial';
  if (clean.includes('segoe')) return 'segoe';
  if (clean.includes('roboto')) return 'roboto';
  if (clean.includes('verdana')) return 'verdana';
  if (clean.includes('tahoma')) return 'tahoma';
  if (clean.includes('trebuchet')) return 'trebuchet';
  if (clean.includes('georgia')) return 'georgia';
  if (clean.includes('times')) return 'times';
  if (clean.includes('courier') || clean.includes('monospace')) return 'courier';
  if (clean.includes('system') || clean.includes('defaut') || clean.includes('default')) return 'system';
  return fallback;
}

export function getViewFontFamilyCss(raw: unknown): string {
  const key = normalizeViewFontFamily(raw);
  if (typeof key === 'string' && key.startsWith('sysfont:')) {
    const family = sanitizeSystemFontFamilyName(key.slice(8));
    if (family) {
      const escaped = family.replace(/'/g, '');
      return `'${escaped}', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
    }
  }
  return VIEW_FONT_FAMILY_MAP.get(key)?.cssStack || VIEW_FONT_FAMILY_OPTIONS[0].cssStack;
}

export function getViewFontFamilyLabel(raw: unknown): string {
  const key = normalizeViewFontFamily(raw);
  if (typeof key === 'string' && key.startsWith('sysfont:')) {
    const family = sanitizeSystemFontFamilyName(key.slice(8));
    if (family) return family;
  }
  return VIEW_FONT_FAMILY_MAP.get(key)?.label || VIEW_FONT_FAMILY_OPTIONS[0].label;
}

export function normalizeViewFontSize(
  raw: unknown,
  fallback: number = DEFAULT_VIEW_FONT_SIZE
): number {
  const safeFallback = Math.max(
    MIN_VIEW_FONT_SIZE,
    Math.min(MAX_VIEW_FONT_SIZE, Math.round(Number(fallback) || DEFAULT_VIEW_FONT_SIZE))
  );
  if (raw === null || raw === undefined || raw === '') {
    return safeFallback;
  }
  const parsed =
    typeof raw === 'string'
      ? Number(raw.trim().replace(/px$/i, '').trim())
      : Number(raw);
  if (!Number.isFinite(parsed)) {
    return safeFallback;
  }
  return Math.max(MIN_VIEW_FONT_SIZE, Math.min(MAX_VIEW_FONT_SIZE, Math.round(parsed)));
}

export function stepViewFontSize(current: unknown, delta: number): number {
  const base = normalizeViewFontSize(current);
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return normalizeViewFontSize(base + step, base);
}

export const MIN_MENU_BUTTON_SCALE = 75 as const;
export const MAX_MENU_BUTTON_SCALE = 150 as const;
export const STEP_MENU_BUTTON_SCALE = 5 as const;
export const DEFAULT_MENU_BUTTON_SCALE = 100 as const;

export const MIN_ELEMENT_BADGE_BUTTON_SCALE = 75 as const;
export const MAX_ELEMENT_BADGE_BUTTON_SCALE = 150 as const;
export const STEP_ELEMENT_BADGE_BUTTON_SCALE = 5 as const;
export const DEFAULT_ELEMENT_BADGE_BUTTON_SCALE = 100 as const;

export const MIN_CHECKBOX_SIZE = 18 as const;
export const MAX_CHECKBOX_SIZE = 44 as const;
export const STEP_CHECKBOX_SIZE = 2 as const;
export const DEFAULT_CHECKBOX_SIZE = 28 as const;

export const MIN_COLLAPSE_BUTTON_SIZE = 20 as const;
export const MAX_COLLAPSE_BUTTON_SIZE = 48 as const;
export const STEP_COLLAPSE_BUTTON_SIZE = 2 as const;
export const DEFAULT_COLLAPSE_BUTTON_SIZE = 32 as const;

export const MIN_CALENDAR_ZOOM = 0.25 as const;
export const MAX_CALENDAR_ZOOM = 4.0 as const;
export const DEFAULT_CALENDAR_ZOOM = 1.0 as const;

export const MIN_VIEW_ZOOM_PERCENT = 25 as const;
export const MAX_VIEW_ZOOM_PERCENT = 400 as const;
export const STEP_VIEW_ZOOM_PERCENT = 5 as const;
export const DEFAULT_VIEW_ZOOM_PERCENT = 100 as const;

function parsePositiveDisplayNumeric(raw: unknown, unitSuffixPattern: RegExp): number | null {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
    return null;
  }
  const parsed =
    typeof raw === 'string'
      ? Number(raw.trim().replace(unitSuffixPattern, '').trim())
      : typeof raw === 'number'
        ? raw
        : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function clampAndSnapSteppedInt(value: number, min: number, max: number, step: number): number {
  const clamped = Math.max(min, Math.min(max, value));
  const snapped = min + Math.round((clamped - min) / step) * step;
  return Math.max(min, Math.min(max, snapped));
}

export function normalizeMenuButtonScale(
  raw: unknown,
  fallback: number = DEFAULT_MENU_BUTTON_SCALE
): number {
  const fbParsed = parsePositiveDisplayNumeric(fallback, /%$/i);
  const safeFallback =
    fbParsed !== null
      ? clampAndSnapSteppedInt(fbParsed, MIN_MENU_BUTTON_SCALE, MAX_MENU_BUTTON_SCALE, STEP_MENU_BUTTON_SCALE)
      : DEFAULT_MENU_BUTTON_SCALE;
  const val = parsePositiveDisplayNumeric(raw, /%$/i);
  if (val === null) return safeFallback;
  return clampAndSnapSteppedInt(val, MIN_MENU_BUTTON_SCALE, MAX_MENU_BUTTON_SCALE, STEP_MENU_BUTTON_SCALE);
}

export function stepMenuButtonScale(current: unknown, delta: number): number {
  const base = normalizeMenuButtonScale(current);
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return clampAndSnapSteppedInt(
    base + step,
    MIN_MENU_BUTTON_SCALE,
    MAX_MENU_BUTTON_SCALE,
    STEP_MENU_BUTTON_SCALE
  );
}

export function normalizeElementBadgeButtonScale(
  raw: unknown,
  fallback: number = DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
): number {
  const fbParsed = parsePositiveDisplayNumeric(fallback, /%$/i);
  const safeFallback =
    fbParsed !== null
      ? clampAndSnapSteppedInt(
          fbParsed,
          MIN_ELEMENT_BADGE_BUTTON_SCALE,
          MAX_ELEMENT_BADGE_BUTTON_SCALE,
          STEP_ELEMENT_BADGE_BUTTON_SCALE
        )
      : DEFAULT_ELEMENT_BADGE_BUTTON_SCALE;
  const val = parsePositiveDisplayNumeric(raw, /%$/i);
  if (val === null) return safeFallback;
  return clampAndSnapSteppedInt(
    val,
    MIN_ELEMENT_BADGE_BUTTON_SCALE,
    MAX_ELEMENT_BADGE_BUTTON_SCALE,
    STEP_ELEMENT_BADGE_BUTTON_SCALE
  );
}

export function stepElementBadgeButtonScale(current: unknown, delta: number): number {
  const base = normalizeElementBadgeButtonScale(current);
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return clampAndSnapSteppedInt(
    base + step,
    MIN_ELEMENT_BADGE_BUTTON_SCALE,
    MAX_ELEMENT_BADGE_BUTTON_SCALE,
    STEP_ELEMENT_BADGE_BUTTON_SCALE
  );
}

export function normalizeCheckboxSize(
  raw: unknown,
  fallback: number = DEFAULT_CHECKBOX_SIZE
): number {
  const fbParsed = parsePositiveDisplayNumeric(fallback, /px$/i);
  const safeFallback =
    fbParsed !== null
      ? clampAndSnapSteppedInt(fbParsed, MIN_CHECKBOX_SIZE, MAX_CHECKBOX_SIZE, STEP_CHECKBOX_SIZE)
      : DEFAULT_CHECKBOX_SIZE;
  const val = parsePositiveDisplayNumeric(raw, /px$/i);
  if (val === null) return safeFallback;
  return clampAndSnapSteppedInt(val, MIN_CHECKBOX_SIZE, MAX_CHECKBOX_SIZE, STEP_CHECKBOX_SIZE);
}

export function stepCheckboxSize(current: unknown, delta: number): number {
  const base = normalizeCheckboxSize(current);
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return clampAndSnapSteppedInt(base + step, MIN_CHECKBOX_SIZE, MAX_CHECKBOX_SIZE, STEP_CHECKBOX_SIZE);
}

export function normalizeCollapseButtonSize(
  raw: unknown,
  fallback: number = DEFAULT_COLLAPSE_BUTTON_SIZE
): number {
  const fbParsed = parsePositiveDisplayNumeric(fallback, /px$/i);
  const safeFallback =
    fbParsed !== null
      ? clampAndSnapSteppedInt(
          fbParsed,
          MIN_COLLAPSE_BUTTON_SIZE,
          MAX_COLLAPSE_BUTTON_SIZE,
          STEP_COLLAPSE_BUTTON_SIZE
        )
      : DEFAULT_COLLAPSE_BUTTON_SIZE;
  const val = parsePositiveDisplayNumeric(raw, /px$/i);
  if (val === null) return safeFallback;
  return clampAndSnapSteppedInt(
    val,
    MIN_COLLAPSE_BUTTON_SIZE,
    MAX_COLLAPSE_BUTTON_SIZE,
    STEP_COLLAPSE_BUTTON_SIZE
  );
}

export function stepCollapseButtonSize(current: unknown, delta: number): number {
  const base = normalizeCollapseButtonSize(current);
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return clampAndSnapSteppedInt(
    base + step,
    MIN_COLLAPSE_BUTTON_SIZE,
    MAX_COLLAPSE_BUTTON_SIZE,
    STEP_COLLAPSE_BUTTON_SIZE
  );
}

export function normalizeCalendarZoom(
  raw: unknown,
  fallback: number = DEFAULT_CALENDAR_ZOOM
): number {
  const fbParsed = parsePositiveDisplayNumeric(fallback, /x$/i);
  const safeFallback =
    fbParsed !== null
      ? Math.round(Math.max(MIN_CALENDAR_ZOOM, Math.min(MAX_CALENDAR_ZOOM, fbParsed)) * 100) / 100
      : DEFAULT_CALENDAR_ZOOM;
  const val = parsePositiveDisplayNumeric(raw, /x$/i);
  if (val === null) return safeFallback;
  const clamped = Math.max(MIN_CALENDAR_ZOOM, Math.min(MAX_CALENDAR_ZOOM, val));
  return Math.round(clamped * 100) / 100;
}

export function clampZoomPercent(percent: unknown, fallback: number = DEFAULT_VIEW_ZOOM_PERCENT): number {
  const fb = Number.isFinite(fallback)
    ? Math.max(MIN_VIEW_ZOOM_PERCENT, Math.min(MAX_VIEW_ZOOM_PERCENT, Math.round(fallback)))
    : DEFAULT_VIEW_ZOOM_PERCENT;
  const num = Number(percent);
  if (!Number.isFinite(num) || num <= 0) return fb;
  return Math.max(MIN_VIEW_ZOOM_PERCENT, Math.min(MAX_VIEW_ZOOM_PERCENT, Math.round(num)));
}

export function stepGlobalZoomPercent(currentPercent: unknown, direction: 1 | -1): number {
  const cur = clampZoomPercent(currentPercent, DEFAULT_VIEW_ZOOM_PERCENT);
  const rem = cur % STEP_VIEW_ZOOM_PERCENT;
  let next: number;
  if (direction > 0) {
    next = rem === 0 ? cur + STEP_VIEW_ZOOM_PERCENT : Math.ceil(cur / STEP_VIEW_ZOOM_PERCENT) * STEP_VIEW_ZOOM_PERCENT;
  } else {
    next = rem === 0 ? cur - STEP_VIEW_ZOOM_PERCENT : Math.floor(cur / STEP_VIEW_ZOOM_PERCENT) * STEP_VIEW_ZOOM_PERCENT;
  }
  return clampZoomPercent(next, cur);
}

export function parseDirectZoomPercentInput(
  rawInput: unknown,
  fallbackPercent: number = DEFAULT_VIEW_ZOOM_PERCENT
): number {
  const safeFallback = clampZoomPercent(fallbackPercent, DEFAULT_VIEW_ZOOM_PERCENT);
  if (rawInput === null || rawInput === undefined || typeof rawInput === 'boolean') {
    return safeFallback;
  }
  if (typeof rawInput === 'number') {
    if (!Number.isFinite(rawInput) || rawInput <= 0) return safeFallback;
    return clampZoomPercent(rawInput, safeFallback);
  }
  if (typeof rawInput !== 'string') return safeFallback;
  const trimmed = rawInput.trim();
  if (!trimmed || !/^[+-]?\d+(?:[.,]\d+)?\s*%?$/.test(trimmed)) {
    return safeFallback;
  }
  const numericPart = trimmed.replace(/%$/, '').trim().replace(',', '.');
  const parsed = Number(numericPart);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return safeFallback;
  }
  return clampZoomPercent(parsed, safeFallback);
}

/**
 * Calcule la position d'insertion ('before' | 'after') lors du glisser-déposer d'un élément de menu
 * selon l'orientation du conteneur (pile verticale 1 colonne vs barre/grille horizontale).
 */
export function computeMenuDropPosition(
  rect: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
  isVerticalLayout: boolean = false
): 'before' | 'after' {
  if (isVerticalLayout) {
    return clientY > rect.top + rect.height / 2 ? 'after' : 'before';
  }
  return clientX > rect.left + rect.width / 2 ? 'after' : 'before';
}

/**
 * Prompt 03 — Sections 2 & 3 : Inversion explicite des cases d'affichage :
 * - Case cochée (`true`) => éléments affichés (`hide* = false`)
 * - Case décochée (`false`) => éléments masqués (`hide* = true`)
 */
export function resolveHideCompletedFromShowCheckbox(showCompletedChecked: boolean): boolean {
  return !Boolean(showCompletedChecked);
}

export function resolveHideRecurrencesFromShowCheckbox(showOccurrencesChecked: boolean): boolean {
  return !Boolean(showOccurrencesChecked);
}

export function parseSavedShowOccurrences(
  savedShowRaw: string | null | undefined,
  legacyHideRaw?: string | null | undefined
): boolean {
  if (savedShowRaw === '1' || savedShowRaw === 'true') return true;
  if (savedShowRaw === '0' || savedShowRaw === 'false') return false;
  if (legacyHideRaw === '1' || legacyHideRaw === 'true') return false;
  if (legacyHideRaw === '0' || legacyHideRaw === 'false') return true;
  return true;
}

export interface TouchTooltipPlacement {
  left: number;
  top: number;
  placement: 'above' | 'left' | 'right' | 'below-offset';
}

export interface ComputeTouchTooltipPositionParams {
  contactX: number;
  contactY: number;
  targetRect?: { top: number; left: number; right: number; bottom: number };
  tooltipWidth: number;
  tooltipHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  fingerClearancePx?: number;
  viewportMarginPx?: number;
}

/**
 * Prompt 03 — Section 4 : Positionnement automatique des infobulles sur écrans tactiles
 * afin qu'elles restent entièrement lisibles dans le viewport et ne soient jamais masquées par le doigt.
 */
export function computeTouchTooltipPosition(
  params: ComputeTouchTooltipPositionParams
): TouchTooltipPlacement {
  const vw = Math.max(120, Number(params.viewportWidth) || 390);
  const vh = Math.max(120, Number(params.viewportHeight) || 844);
  const margin = Math.max(6, Number(params.viewportMarginPx ?? 10));
  const clearance = Math.max(44, Number(params.fingerClearancePx ?? 56));
  const tw = Math.min(Math.max(40, Number(params.tooltipWidth) || 180), Math.max(40, vw - margin * 2));
  const th = Math.min(Math.max(20, Number(params.tooltipHeight) || 34), Math.max(20, vh - margin * 2));
  const cx = Math.min(Math.max(0, Number(params.contactX) || 0), vw);
  const cy = Math.min(Math.max(0, Number(params.contactY) || 0), vh);

  const clampX = (rawLeft: number) =>
    Math.round(Math.min(Math.max(rawLeft, margin), Math.max(margin, vw - tw - margin)));
  const clampY = (rawTop: number) =>
    Math.round(Math.min(Math.max(rawTop, margin), Math.max(margin, vh - th - margin)));

  // 1. Placement prioritaire : suffisamment au-dessus du point de contact et du bord supérieur de la cible
  const anchorTop = params.targetRect ? Math.min(cy, Number(params.targetRect.top)) : cy;
  const aboveTop = Math.round(anchorTop - th - clearance);
  if (aboveTop >= margin) {
    return {
      left: clampX(cx - tw / 2),
      top: aboveTop,
      placement: 'above',
    };
  }

  // 2. Si l'élément touché est tout en haut de l'écran (ex. barre de menu sticky),
  // placer l'infobulle à gauche ou à droite du doigt si la largeur disponible le permet
  const sideClearance = Math.max(48, Math.round(clearance * 0.9));
  const availLeftWidth = cx - sideClearance - margin;
  const availRightWidth = vw - margin - (cx + sideClearance);

  if (availLeftWidth >= tw || availRightWidth >= tw) {
    const preferLeft = availLeftWidth >= tw && (availRightWidth < tw || availLeftWidth >= availRightWidth);
    const sideLeft = preferLeft
      ? clampX(cx - sideClearance - tw)
      : clampX(cx + sideClearance);
    const sideTop = clampY(cy - th / 2);
    return {
      left: sideLeft,
      top: sideTop,
      placement: preferLeft ? 'left' : 'right',
    };
  }

  // 3. Repli sur écran très étroit en haut au centre : décalage franc sous la zone du doigt + déport latéral
  const anchorBottom = params.targetRect ? Math.max(cy, Number(params.targetRect.bottom)) : cy;
  const belowOffsetTop = clampY(anchorBottom + Math.max(68, clearance + 14));
  const shiftLeft = cx > vw / 2 ? margin : Math.max(margin, vw - tw - margin);
  return {
    left: clampX(shiftLeft),
    top: belowOffsetTop,
    placement: 'below-offset',
  };
}

/**
 * Au démarrage de l'application, l'imbrication lors d'un glisser-déposer hiérarchique
 * est systématiquement désactivée par défaut (`false`) afin d'éviter toute imbrication accidentelle.
 */
export const DEFAULT_DND_NESTING_ENABLED = false;

export const HEADER_ZONE_IDS: readonly HeaderZoneId[] = [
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

export const LOCKED_HEADER_RIGHT_ITEM_ID = 'hdr-row-visibility' as const;

export const DEFAULT_HEADER_LAYOUT: Readonly<Record<HeaderZoneId, readonly string[]>> = {
  row1: [
    'hdr-logo',
    'hdr-storage-auth',
    'hdr-sync-badge',
    'hdr-agenda-selector',
    'hdr-rename-agenda',
    'hdr-total-elements',
    'hdr-exit-save',
  ],
  row1_right: [
    LOCKED_HEADER_RIGHT_ITEM_ID,
  ],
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
  row3_right: [
    'hdr-multifilter',
    'hdr-custom-sort',
  ],
  row4_left: [
    'hdr-main-menu',
  ],
  row4_center: [
    'hdr-select-views',
  ],
  row4_right: [
    'hdr-new-element',
    'hdr-quick-voice',
  ],
  row5_left: [],
  row5_right: [],
};

const LEGACY_FOUR_ROW_DEFAULT = {
  row1: ['hdr-logo', 'hdr-agenda-label', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements'],
  row2: ['hdr-select-views', 'hdr-new-element', 'hdr-quick-voice'],
  row3: ['hdr-exit-save', 'hdr-storage-auth', 'hdr-sync-badge'],
  row4_left: [
    'hdr-hide-completed',
    'hdr-hide-occurrences',
    'hdr-select-all',
    'hdr-regex-quick',
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
  ],
  row4_right: ['hdr-main-menu'],
} as const;

const PREVIOUS_FIVE_ROW_SPLIT_DEFAULT = {
  row1: ['hdr-logo', 'hdr-agenda-label', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements'],
  row1_right: ['hdr-row-visibility'],
  row2: ['hdr-select-views', 'hdr-new-element', 'hdr-regex-quick', 'hdr-quick-voice'],
  row3: ['hdr-exit-save', 'hdr-storage-auth', 'hdr-sync-badge'],
  row4_filters: ['hdr-multifilter'],
  row5_left: [
    'hdr-hide-completed',
    'hdr-hide-occurrences',
    'hdr-select-all',
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-expand-all',
    'hdr-collapse-all',
    'hdr-custom-sort',
  ],
  row5_right: ['hdr-main-menu'],
} as const;

const PREVIOUS_FIVE_ROW_LEFT_DEFAULT = {
  row1: ['hdr-logo', 'hdr-agenda-label', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements'],
  row1_right: ['hdr-row-visibility'],
  row2: ['hdr-select-views', 'hdr-new-element', 'hdr-regex-quick', 'hdr-quick-voice'],
  row3: ['hdr-exit-save', 'hdr-storage-auth', 'hdr-sync-badge'],
  row4_filters: ['hdr-multifilter'],
  row5_left: [
    'hdr-hide-completed',
    'hdr-hide-occurrences',
    'hdr-select-all',
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-expand-all',
    'hdr-collapse-all',
    'hdr-custom-sort',
    'hdr-main-menu',
  ],
  row5_right: [],
} as const;

const PREVIOUS_V1631_PASS1_DEFAULT = {
  row1: ['hdr-logo', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements'],
  row1_right: ['hdr-multifilter', 'hdr-regex-quick', 'hdr-custom-sort', 'hdr-row-visibility'],
  row2: ['hdr-exit-save', 'hdr-storage-auth', 'hdr-sync-badge'],
  row2_right: [],
  row3: [
    'hdr-hide-completed',
    'hdr-hide-occurrences',
    'hdr-select-all',
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-expand-all',
    'hdr-collapse-all',
  ],
  row3_right: ['hdr-quick-voice'],
  row4_left: ['hdr-main-menu'],
  row4_center: ['hdr-select-views'],
  row4_right: ['hdr-new-element'],
  row5_left: [],
  row5_right: [],
} as const;

function arraysMatchExact(a: unknown, b: readonly string[]): boolean {
  if (!Array.isArray(a) || a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) {
    if (String(a[i] || '').trim() !== b[i]) return false;
  }
  return true;
}

function isEmptyOrMissingZone(a: unknown): boolean {
  return a === undefined || (Array.isArray(a) && a.length === 0);
}

function isExactLegacyFourRowDefault(saved: Record<string, unknown>): boolean {
  if (
    saved.row1_right !== undefined ||
    saved.row4_filters !== undefined ||
    saved.row4_center !== undefined ||
    saved.row5_left !== undefined ||
    saved.row5_right !== undefined
  ) {
    return false;
  }
  return (
    arraysMatchExact(saved.row1, LEGACY_FOUR_ROW_DEFAULT.row1) &&
    arraysMatchExact(saved.row2, LEGACY_FOUR_ROW_DEFAULT.row2) &&
    arraysMatchExact(saved.row3, LEGACY_FOUR_ROW_DEFAULT.row3) &&
    arraysMatchExact(saved.row4_left, LEGACY_FOUR_ROW_DEFAULT.row4_left) &&
    arraysMatchExact(saved.row4_right, LEGACY_FOUR_ROW_DEFAULT.row4_right)
  );
}

function isExactPreviousFiveRowSplitDefault(saved: Record<string, unknown>): boolean {
  if (saved.row4_center !== undefined) return false;
  return (
    arraysMatchExact(saved.row1, PREVIOUS_FIVE_ROW_SPLIT_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_FIVE_ROW_SPLIT_DEFAULT.row1_right) &&
    arraysMatchExact(saved.row2, PREVIOUS_FIVE_ROW_SPLIT_DEFAULT.row2) &&
    arraysMatchExact(saved.row3, PREVIOUS_FIVE_ROW_SPLIT_DEFAULT.row3) &&
    arraysMatchExact(saved.row4_filters, PREVIOUS_FIVE_ROW_SPLIT_DEFAULT.row4_filters) &&
    arraysMatchExact(saved.row5_left, PREVIOUS_FIVE_ROW_SPLIT_DEFAULT.row5_left) &&
    arraysMatchExact(saved.row5_right, PREVIOUS_FIVE_ROW_SPLIT_DEFAULT.row5_right)
  );
}

function isExactPreviousFiveRowLeftDefault(saved: Record<string, unknown>): boolean {
  if (saved.row4_center !== undefined) return false;
  return (
    arraysMatchExact(saved.row1, PREVIOUS_FIVE_ROW_LEFT_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_FIVE_ROW_LEFT_DEFAULT.row1_right) &&
    arraysMatchExact(saved.row2, PREVIOUS_FIVE_ROW_LEFT_DEFAULT.row2) &&
    arraysMatchExact(saved.row3, PREVIOUS_FIVE_ROW_LEFT_DEFAULT.row3) &&
    arraysMatchExact(saved.row4_filters, PREVIOUS_FIVE_ROW_LEFT_DEFAULT.row4_filters) &&
    arraysMatchExact(saved.row5_left, PREVIOUS_FIVE_ROW_LEFT_DEFAULT.row5_left) &&
    arraysMatchExact(saved.row5_right, PREVIOUS_FIVE_ROW_LEFT_DEFAULT.row5_right)
  );
}

function isExactPreviousV1631Pass1Default(saved: Record<string, unknown>): boolean {
  return (
    arraysMatchExact(saved.row1, PREVIOUS_V1631_PASS1_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_V1631_PASS1_DEFAULT.row1_right) &&
    arraysMatchExact(saved.row2, PREVIOUS_V1631_PASS1_DEFAULT.row2) &&
    isEmptyOrMissingZone(saved.row2_right) &&
    arraysMatchExact(saved.row3, PREVIOUS_V1631_PASS1_DEFAULT.row3) &&
    arraysMatchExact(saved.row3_right, PREVIOUS_V1631_PASS1_DEFAULT.row3_right) &&
    arraysMatchExact(saved.row4_left, PREVIOUS_V1631_PASS1_DEFAULT.row4_left) &&
    arraysMatchExact(saved.row4_center, PREVIOUS_V1631_PASS1_DEFAULT.row4_center) &&
    arraysMatchExact(saved.row4_right, PREVIOUS_V1631_PASS1_DEFAULT.row4_right) &&
    isEmptyOrMissingZone(saved.row5_left) &&
    isEmptyOrMissingZone(saved.row5_right)
  );
}

const PREVIOUS_V1631_PASS2_DEFAULT = {
  row1: ['hdr-logo', 'hdr-sync-badge-row1', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements'],
  row1_right: ['hdr-multifilter', 'hdr-regex-quick', 'hdr-custom-sort', 'hdr-row-visibility'],
  row2: [],
  row2_right: [],
  row3: [
    'hdr-hide-completed',
    'hdr-hide-occurrences',
    'hdr-select-all',
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-expand-all',
    'hdr-collapse-all',
  ],
  row3_right: ['hdr-exit-save', 'hdr-storage-auth', 'hdr-sync-badge'],
  row4_left: ['hdr-main-menu'],
  row4_center: ['hdr-select-views'],
  row4_right: ['hdr-new-element', 'hdr-quick-voice'],
  row5_left: [],
  row5_right: [],
} as const;

function isExactPreviousV1631Pass2Default(saved: Record<string, unknown>): boolean {
  return (
    arraysMatchExact(saved.row1, PREVIOUS_V1631_PASS2_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_V1631_PASS2_DEFAULT.row1_right) &&
    isEmptyOrMissingZone(saved.row2) &&
    isEmptyOrMissingZone(saved.row2_right) &&
    arraysMatchExact(saved.row3, PREVIOUS_V1631_PASS2_DEFAULT.row3) &&
    arraysMatchExact(saved.row3_right, PREVIOUS_V1631_PASS2_DEFAULT.row3_right) &&
    arraysMatchExact(saved.row4_left, PREVIOUS_V1631_PASS2_DEFAULT.row4_left) &&
    arraysMatchExact(saved.row4_center, PREVIOUS_V1631_PASS2_DEFAULT.row4_center) &&
    arraysMatchExact(saved.row4_right, PREVIOUS_V1631_PASS2_DEFAULT.row4_right) &&
    isEmptyOrMissingZone(saved.row5_left) &&
    isEmptyOrMissingZone(saved.row5_right)
  );
}

const PREVIOUS_V1632_PASS1_DEFAULT = {
  row1: [
    'hdr-logo',
    'hdr-storage-auth',
    'hdr-sync-badge',
    'hdr-agenda-selector',
    'hdr-rename-agenda',
    'hdr-total-elements',
    'hdr-exit-save',
  ],
  row1_right: ['hdr-multifilter', 'hdr-regex-quick', 'hdr-custom-sort', 'hdr-row-visibility'],
  row2: [],
  row2_right: [],
  row3: [
    'hdr-hide-completed',
    'hdr-hide-occurrences',
    'hdr-select-all',
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-expand-all',
    'hdr-collapse-all',
  ],
  row3_right: [],
  row4_left: ['hdr-main-menu'],
  row4_center: ['hdr-select-views'],
  row4_right: ['hdr-new-element', 'hdr-quick-voice'],
  row5_left: [],
  row5_right: [],
} as const;

function isExactPreviousV1632Pass1Default(saved: Record<string, unknown>): boolean {
  return (
    arraysMatchExact(saved.row1, PREVIOUS_V1632_PASS1_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_V1632_PASS1_DEFAULT.row1_right) &&
    isEmptyOrMissingZone(saved.row2) &&
    isEmptyOrMissingZone(saved.row2_right) &&
    arraysMatchExact(saved.row3, PREVIOUS_V1632_PASS1_DEFAULT.row3) &&
    isEmptyOrMissingZone(saved.row3_right) &&
    arraysMatchExact(saved.row4_left, PREVIOUS_V1632_PASS1_DEFAULT.row4_left) &&
    arraysMatchExact(saved.row4_center, PREVIOUS_V1632_PASS1_DEFAULT.row4_center) &&
    arraysMatchExact(saved.row4_right, PREVIOUS_V1632_PASS1_DEFAULT.row4_right) &&
    isEmptyOrMissingZone(saved.row5_left) &&
    isEmptyOrMissingZone(saved.row5_right)
  );
}

export function remapLegacyHeaderItemId(id: string): string {
  const clean = id.trim();
  if (clean === 'hdr-total-tasks') return 'hdr-total-elements';
  if (clean === 'hdr-new-task') return 'hdr-new-element';
  if (clean === 'hdr-cloud-auth') return 'hdr-storage-auth';
  return clean;
}

function remapMergedHeaderItemId(id: string): string {
  const clean = remapLegacyHeaderItemId(id);
  if (clean === 'hdr-expand-all' || clean === 'hdr-collapse-all') {
    return 'hdr-toggle-expand-all';
  }
  return clean;
}

function remapLegacyHeaderZonesObject(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...obj };
  for (const [k, v] of Object.entries(obj)) {
    if (Array.isArray(v)) {
      out[k] = v.map((item) => (typeof item === 'string' ? remapLegacyHeaderItemId(item) : item));
    }
  }
  return out;
}

function parseCandidateHeaderLayoutObject(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return remapLegacyHeaderZonesObject(parsed as Record<string, unknown>);
      }
    } catch {
      return null;
    }
    return null;
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return remapLegacyHeaderZonesObject(raw as Record<string, unknown>);
  }
  return null;
}

function isPreV1632FoldedDefaultHeaderLayout(raw: unknown): boolean {
  const candidate = parseCandidateHeaderLayoutObject(raw);
  if (!candidate) return false;
  return (
    isExactLegacyFourRowDefault(candidate) ||
    isExactPreviousFiveRowSplitDefault(candidate) ||
    isExactPreviousFiveRowLeftDefault(candidate) ||
    isExactPreviousV1631Pass1Default(candidate) ||
    isExactPreviousV1631Pass2Default(candidate)
  );
}

const PREVIOUS_V1713_DEFAULT = {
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
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-expand-all',
    'hdr-collapse-all',
  ],
  row3_right: ['hdr-regex-quick', 'hdr-multifilter', 'hdr-custom-sort'],
  row4_left: ['hdr-main-menu'],
  row4_center: ['hdr-select-views'],
  row4_right: ['hdr-new-element', 'hdr-quick-voice'],
  row5_left: [],
  row5_right: [],
} as const;

function isExactPreviousV1713Default(saved: Record<string, unknown>): boolean {
  return (
    arraysMatchExact(saved.row1, PREVIOUS_V1713_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_V1713_DEFAULT.row1_right) &&
    isEmptyOrMissingZone(saved.row2) &&
    isEmptyOrMissingZone(saved.row2_right) &&
    arraysMatchExact(saved.row3, PREVIOUS_V1713_DEFAULT.row3) &&
    arraysMatchExact(saved.row3_right, PREVIOUS_V1713_DEFAULT.row3_right) &&
    arraysMatchExact(saved.row4_left, PREVIOUS_V1713_DEFAULT.row4_left) &&
    arraysMatchExact(saved.row4_center, PREVIOUS_V1713_DEFAULT.row4_center) &&
    arraysMatchExact(saved.row4_right, PREVIOUS_V1713_DEFAULT.row4_right) &&
    isEmptyOrMissingZone(saved.row5_left) &&
    isEmptyOrMissingZone(saved.row5_right)
  );
}

const PREVIOUS_V1715_DEFAULT = {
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
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-expand-all',
    'hdr-collapse-all',
    'hdr-frame-height',
  ],
  row3_right: ['hdr-regex-quick', 'hdr-multifilter', 'hdr-custom-sort'],
  row4_left: ['hdr-main-menu'],
  row4_center: ['hdr-select-views'],
  row4_right: ['hdr-new-element', 'hdr-quick-voice'],
  row5_left: [],
  row5_right: [],
} as const;

function isExactPreviousV1715Default(saved: Record<string, unknown>): boolean {
  return (
    arraysMatchExact(saved.row1, PREVIOUS_V1715_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_V1715_DEFAULT.row1_right) &&
    isEmptyOrMissingZone(saved.row2) &&
    isEmptyOrMissingZone(saved.row2_right) &&
    arraysMatchExact(saved.row3, PREVIOUS_V1715_DEFAULT.row3) &&
    arraysMatchExact(saved.row3_right, PREVIOUS_V1715_DEFAULT.row3_right) &&
    arraysMatchExact(saved.row4_left, PREVIOUS_V1715_DEFAULT.row4_left) &&
    arraysMatchExact(saved.row4_center, PREVIOUS_V1715_DEFAULT.row4_center) &&
    arraysMatchExact(saved.row4_right, PREVIOUS_V1715_DEFAULT.row4_right) &&
    isEmptyOrMissingZone(saved.row5_left) &&
    isEmptyOrMissingZone(saved.row5_right)
  );
}

const PREVIOUS_V1719_DEFAULT = {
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
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-expand-all',
    'hdr-collapse-all',
    'hdr-frame-height',
    'hdr-font-size',
  ],
  row3_right: ['hdr-regex-quick', 'hdr-multifilter', 'hdr-custom-sort'],
  row4_left: ['hdr-main-menu'],
  row4_center: ['hdr-select-views'],
  row4_right: ['hdr-new-element', 'hdr-quick-voice'],
  row5_left: [],
  row5_right: [],
} as const;

function isExactPreviousV1719Default(saved: Record<string, unknown>): boolean {
  return (
    arraysMatchExact(saved.row1, PREVIOUS_V1719_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_V1719_DEFAULT.row1_right) &&
    isEmptyOrMissingZone(saved.row2) &&
    isEmptyOrMissingZone(saved.row2_right) &&
    arraysMatchExact(saved.row3, PREVIOUS_V1719_DEFAULT.row3) &&
    arraysMatchExact(saved.row3_right, PREVIOUS_V1719_DEFAULT.row3_right) &&
    arraysMatchExact(saved.row4_left, PREVIOUS_V1719_DEFAULT.row4_left) &&
    arraysMatchExact(saved.row4_center, PREVIOUS_V1719_DEFAULT.row4_center) &&
    arraysMatchExact(saved.row4_right, PREVIOUS_V1719_DEFAULT.row4_right) &&
    isEmptyOrMissingZone(saved.row5_left) &&
    isEmptyOrMissingZone(saved.row5_right)
  );
}

const PREVIOUS_V1722_DEFAULT = {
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
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
    'hdr-toggle-expand-all',
    'hdr-frame-height',
    'hdr-font-size',
  ],
  row3_right: ['hdr-regex-quick', 'hdr-multifilter', 'hdr-custom-sort'],
  row4_left: ['hdr-main-menu'],
  row4_center: ['hdr-select-views'],
  row4_right: ['hdr-new-element', 'hdr-quick-voice'],
  row5_left: [],
  row5_right: [],
} as const;

function isExactPreviousV1722Default(saved: Record<string, unknown>): boolean {
  return (
    arraysMatchExact(saved.row1, PREVIOUS_V1722_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_V1722_DEFAULT.row1_right) &&
    isEmptyOrMissingZone(saved.row2) &&
    isEmptyOrMissingZone(saved.row2_right) &&
    arraysMatchExact(saved.row3, PREVIOUS_V1722_DEFAULT.row3) &&
    arraysMatchExact(saved.row3_right, PREVIOUS_V1722_DEFAULT.row3_right) &&
    arraysMatchExact(saved.row4_left, PREVIOUS_V1722_DEFAULT.row4_left) &&
    arraysMatchExact(saved.row4_center, PREVIOUS_V1722_DEFAULT.row4_center) &&
    arraysMatchExact(saved.row4_right, PREVIOUS_V1722_DEFAULT.row4_right) &&
    isEmptyOrMissingZone(saved.row5_left) &&
    isEmptyOrMissingZone(saved.row5_right)
  );
}

const PREVIOUS_V1725_DEFAULT = {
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
} as const;

function isExactPreviousV1725Default(saved: Record<string, unknown>): boolean {
  return (
    arraysMatchExact(saved.row1, PREVIOUS_V1725_DEFAULT.row1) &&
    arraysMatchExact(saved.row1_right, PREVIOUS_V1725_DEFAULT.row1_right) &&
    isEmptyOrMissingZone(saved.row2) &&
    isEmptyOrMissingZone(saved.row2_right) &&
    arraysMatchExact(saved.row3, PREVIOUS_V1725_DEFAULT.row3) &&
    arraysMatchExact(saved.row3_right, PREVIOUS_V1725_DEFAULT.row3_right) &&
    arraysMatchExact(saved.row4_left, PREVIOUS_V1725_DEFAULT.row4_left) &&
    arraysMatchExact(saved.row4_center, PREVIOUS_V1725_DEFAULT.row4_center) &&
    arraysMatchExact(saved.row4_right, PREVIOUS_V1725_DEFAULT.row4_right) &&
    isEmptyOrMissingZone(saved.row5_left) &&
    isEmptyOrMissingZone(saved.row5_right)
  );
}

export function isLegacyDefaultHeaderLayout(raw: unknown): boolean {
  const candidate = parseCandidateHeaderLayoutObject(raw);
  if (!candidate) return false;
  return (
    isPreV1632FoldedDefaultHeaderLayout(candidate) ||
    isExactPreviousV1632Pass1Default(candidate) ||
    isExactPreviousV1713Default(candidate) ||
    isExactPreviousV1715Default(candidate) ||
    isExactPreviousV1719Default(candidate) ||
    isExactPreviousV1722Default(candidate) ||
    isExactPreviousV1725Default(candidate)
  );
}

export const ALL_HEADER_ITEM_IDS: readonly string[] = [
  ...DEFAULT_HEADER_LAYOUT.row1,
  ...DEFAULT_HEADER_LAYOUT.row1_right,
  ...DEFAULT_HEADER_LAYOUT.row2,
  ...DEFAULT_HEADER_LAYOUT.row2_right,
  ...DEFAULT_HEADER_LAYOUT.row3,
  ...DEFAULT_HEADER_LAYOUT.row3_right,
  ...DEFAULT_HEADER_LAYOUT.row4_left,
  ...DEFAULT_HEADER_LAYOUT.row4_center,
  ...DEFAULT_HEADER_LAYOUT.row4_right,
  ...DEFAULT_HEADER_LAYOUT.row5_left,
  ...DEFAULT_HEADER_LAYOUT.row5_right,
];

export function cloneDefaultHeaderLayout(): HeaderLayoutMap {
  return {
    row1: [...DEFAULT_HEADER_LAYOUT.row1],
    row1_right: [...DEFAULT_HEADER_LAYOUT.row1_right],
    row2: [...DEFAULT_HEADER_LAYOUT.row2],
    row2_right: [...DEFAULT_HEADER_LAYOUT.row2_right],
    row3: [...DEFAULT_HEADER_LAYOUT.row3],
    row3_right: [...DEFAULT_HEADER_LAYOUT.row3_right],
    row4_left: [...DEFAULT_HEADER_LAYOUT.row4_left],
    row4_center: [...DEFAULT_HEADER_LAYOUT.row4_center],
    row4_right: [...DEFAULT_HEADER_LAYOUT.row4_right],
    row5_left: [...DEFAULT_HEADER_LAYOUT.row5_left],
    row5_right: [...DEFAULT_HEADER_LAYOUT.row5_right],
  };
}

/**
 * Normalise une configuration d'agencement personnalisée des 5 lignes de l'en-tête :
 * - met automatiquement à niveau les anciens agencements par défaut non modifiés vers la nouvelle disposition 5 lignes,
 * - préserve les agencements personnalisés existants (migration rétrocompatible des schémas 4 lignes et 5 lignes antérieurs),
 * - maintient `hdr-row-visibility` verrouillé tout à droite de la Ligne 1 (dernier élément de `row1_right`),
 * - déduplique les identifiants entre toutes les zones et insère tout élément manquant dans sa zone par défaut.
 */
export function normalizeHeaderLayout(
  saved?: Partial<Record<string, unknown>> | null,
  knownItemIds: readonly string[] = ALL_HEADER_ITEM_IDS
): HeaderLayoutMap {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return cloneDefaultHeaderLayout();
  }

  const rawObj = remapLegacyHeaderZonesObject(saved as Record<string, unknown>);
  if (knownItemIds === ALL_HEADER_ITEM_IDS && isLegacyDefaultHeaderLayout(rawObj)) {
    return cloneDefaultHeaderLayout();
  }

  const migratedInput: Record<string, unknown> = { ...rawObj };
  const isLegacyFourRowCustom =
    migratedInput.row1_right === undefined &&
    migratedInput.row4_center === undefined &&
    migratedInput.row4_filters === undefined &&
    migratedInput.row5_left === undefined &&
    migratedInput.row5_right === undefined;

  if (isLegacyFourRowCustom) {
    if (Array.isArray(migratedInput.row4_left)) {
      migratedInput.row5_left = migratedInput.row4_left;
      delete migratedInput.row4_left;
    }
    if (Array.isArray(migratedInput.row4_right)) {
      migratedInput.row5_right = migratedInput.row4_right;
      delete migratedInput.row4_right;
    }
  } else if (
    migratedInput.row4_center === undefined &&
    Array.isArray(migratedInput.row4_filters) &&
    !arraysMatchExact(migratedInput.row4_filters, ['hdr-multifilter'])
  ) {
    migratedInput.row4_center = migratedInput.row4_filters;
  }

  const knownSet = new Set(knownItemIds);
  const enforceRightLock = knownSet.has(LOCKED_HEADER_RIGHT_ITEM_ID);
  const seen = new Set<string>();
  const result: HeaderLayoutMap = {
    row1: [],
    row1_right: [],
    row2: [],
    row2_right: [],
    row3: [],
    row3_right: [],
    row4_left: [],
    row4_center: [],
    row4_right: [],
    row5_left: [],
    row5_right: [],
  };

  let hasAnyValidSavedItem = false;
  for (const zone of HEADER_ZONE_IDS) {
    const rawZone = migratedInput[zone];
    if (!Array.isArray(rawZone)) continue;
    for (const rawId of rawZone) {
      if (typeof rawId !== 'string') continue;
      const cleanId = remapMergedHeaderItemId(rawId);
      if (!cleanId || !knownSet.has(cleanId) || seen.has(cleanId)) continue;
      if (enforceRightLock && cleanId === LOCKED_HEADER_RIGHT_ITEM_ID) {
        seen.add(cleanId);
        if (zone === 'row1_right') {
          hasAnyValidSavedItem = true;
        }
        continue;
      }
      seen.add(cleanId);
      result[zone].push(cleanId);
      hasAnyValidSavedItem = true;
    }
  }

  if (!hasAnyValidSavedItem) {
    return cloneDefaultHeaderLayout();
  }

  if (enforceRightLock) {
    result.row1_right = result.row1_right.filter((id) => id !== LOCKED_HEADER_RIGHT_ITEM_ID);
    result.row1_right.push(LOCKED_HEADER_RIGHT_ITEM_ID);
    seen.add(LOCKED_HEADER_RIGHT_ITEM_ID);
  }

  // Tout élément connu manquant rejoint sa position relative attendue sans perturber l'agencement personnalisé existant
  const findZoneAndIndex = (targetId: string): { zone: HeaderZoneId; index: number } | null => {
    for (const z of HEADER_ZONE_IDS) {
      const idx = result[z].indexOf(targetId);
      if (idx !== -1) return { zone: z, index: idx };
    }
    return null;
  };
  const insertIntoZoneSafe = (zone: HeaderZoneId, desiredIndex: number, itemId: string) => {
    const arr = result[zone];
    let idx = Math.max(0, Math.min(arr.length, desiredIndex));
    if (enforceRightLock && zone === 'row1_right') {
      const lockPos = arr.indexOf(LOCKED_HEADER_RIGHT_ITEM_ID);
      if (lockPos !== -1 && idx > lockPos) {
        idx = lockPos;
      }
    }
    arr.splice(idx, 0, itemId);
  };

  const defaultZoneById = new Map<string, HeaderZoneId>();
  for (const zone of HEADER_ZONE_IDS) {
    for (const id of DEFAULT_HEADER_LAYOUT[zone]) {
      defaultZoneById.set(id, zone);
    }
  }
  for (const id of knownItemIds) {
    if (!seen.has(id)) {
      let inserted = false;
      if (id === 'hdr-succinct-tree') {
        const afterDnd = findZoneAndIndex('hdr-dnd-nesting');
        if (afterDnd) {
          insertIntoZoneSafe(afterDnd.zone, afterDnd.index + 1, id);
          inserted = true;
        } else {
          const beforeExpandAll = findZoneAndIndex('hdr-toggle-expand-all');
          if (beforeExpandAll) {
            insertIntoZoneSafe(beforeExpandAll.zone, beforeExpandAll.index, id);
            inserted = true;
          }
        }
      } else if (id === 'hdr-display-sizes') {
        const afterFontSize = findZoneAndIndex('hdr-font-size');
        if (afterFontSize) {
          insertIntoZoneSafe(afterFontSize.zone, afterFontSize.index + 1, id);
          inserted = true;
        }
      }

      if (!inserted) {
        const targetZone = defaultZoneById.get(id) || 'row3';
        const defaultOrderInZone = DEFAULT_HEADER_LAYOUT[targetZone] || [];
        const defaultIdx = defaultOrderInZone.indexOf(id);
        if (defaultIdx !== -1) {
          for (let nextIdx = defaultIdx + 1; nextIdx < defaultOrderInZone.length; nextIdx++) {
            const successorId = defaultOrderInZone[nextIdx];
            const existingPos = result[targetZone].indexOf(successorId);
            if (existingPos !== -1) {
              result[targetZone].splice(existingPos, 0, id);
              inserted = true;
              break;
            }
          }
        }
        if (!inserted) {
          if (enforceRightLock && targetZone === 'row1_right') {
            const lockPos = result.row1_right.indexOf(LOCKED_HEADER_RIGHT_ITEM_ID);
            if (lockPos !== -1) {
              result.row1_right.splice(lockPos, 0, id);
            } else {
              result.row1_right.push(id);
            }
          } else {
            result[targetZone].push(id);
          }
        }
      }
      seen.add(id);
    }
  }

  if (enforceRightLock) {
    result.row1_right = [
      ...result.row1_right.filter((id) => id !== LOCKED_HEADER_RIGHT_ITEM_ID),
      LOCKED_HEADER_RIGHT_ITEM_ID,
    ];
  }

  return result;
}

/**
 * Sérialise / désérialise la disposition de l'en-tête (`header_layout`) dans les fichiers d'export/import
 * des paramètres (`parametres.csv` dans les archives `.zip`, synchronisation dossier local, etc.).
 */
export function serializeHeaderLayoutParam(
  layout?: Partial<Record<string, unknown>> | null
): string {
  const normalized = normalizeHeaderLayout(layout ?? null);
  return JSON.stringify(normalized);
}

export function parseHeaderLayoutParam(raw: unknown): HeaderLayoutMap | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return normalizeHeaderLayout(raw as Partial<Record<string, unknown>>);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return normalizeHeaderLayout(parsed as Partial<Record<string, unknown>>);
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Déplace n'importe quel composant déplaçable du menu principal (`draggedId`) :
 * - l'icône de pliage/dépliage des lignes (`hdr-row-visibility`) demeure strictement verrouillée tout à droite de la 1ère ligne (dernier élément de `row1_right`) et ne peut jamais être déplacée,
 * - tout dépôt ciblant `row1_right` en fin de zone ou après `hdr-row-visibility` s'insère juste avant `hdr-row-visibility`,
 * - tous les autres éléments peuvent être réordonnés librement au sein d'une même zone ou déplacés vers n'importe quelle ligne (y compris les Lignes 2 et 5 vides par défaut).
 */
export function moveHeaderItemInLayout(
  currentLayout: Partial<Record<string, unknown>> | null | undefined,
  draggedId: string,
  targetZone: HeaderZoneId,
  options?: {
    targetItemId?: string | null;
    position?: 'before' | 'after' | 'end';
    knownItemIds?: readonly string[];
  }
): HeaderLayoutMap {
  const knownIds = options?.knownItemIds || ALL_HEADER_ITEM_IDS;
  const base = normalizeHeaderLayout(currentLayout, knownIds);
  const cleanDragged = remapMergedHeaderItemId(String(draggedId || '').trim());
  if (!cleanDragged || !HEADER_ZONE_IDS.includes(targetZone)) {
    return base;
  }
  if (cleanDragged === LOCKED_HEADER_RIGHT_ITEM_ID) {
    return base;
  }

  const effectiveZone: HeaderZoneId = targetZone;
  const targetItemId = options?.targetItemId ? remapMergedHeaderItemId(String(options.targetItemId).trim()) : '';
  let position = options?.position || (targetItemId ? 'before' : 'end');

  if (targetItemId && targetItemId === cleanDragged) {
    return base;
  }

  if (targetItemId === LOCKED_HEADER_RIGHT_ITEM_ID) {
    position = 'before';
  }

  let foundInAnyZone = false;
  for (const zone of HEADER_ZONE_IDS) {
    const idx = base[zone].indexOf(cleanDragged);
    if (idx !== -1) {
      base[zone].splice(idx, 1);
      foundInAnyZone = true;
    }
  }
  if (!foundInAnyZone && !knownIds.includes(cleanDragged)) {
    return base;
  }

  const destList = base[effectiveZone];
  if (targetItemId && position !== 'end') {
    const tIdx = destList.indexOf(targetItemId);
    if (tIdx !== -1) {
      const insertAt = position === 'after' ? tIdx + 1 : tIdx;
      destList.splice(insertAt, 0, cleanDragged);
      if (effectiveZone === 'row1_right' && knownIds.includes(LOCKED_HEADER_RIGHT_ITEM_ID)) {
        base.row1_right = [
          ...base.row1_right.filter((id) => id !== LOCKED_HEADER_RIGHT_ITEM_ID),
          LOCKED_HEADER_RIGHT_ITEM_ID,
        ];
      }
      return base;
    }
  }

  if (effectiveZone === 'row1_right' && knownIds.includes(LOCKED_HEADER_RIGHT_ITEM_ID)) {
    const lockIdx = destList.indexOf(LOCKED_HEADER_RIGHT_ITEM_ID);
    if (lockIdx !== -1) {
      destList.splice(lockIdx, 0, cleanDragged);
      return base;
    }
  }

  destList.push(cleanDragged);
  return base;
}

export const COLLAPSIBLE_HEADER_ROW_IDS: readonly CollapsibleHeaderRowId[] = [
  'row2',
  'row3',
  'row4',
  'row5',
];

export const DEFAULT_HEADER_ROWS_VISIBILITY: Readonly<HeaderRowsVisibilityMap> = {
  row2: false,
  row3: true,
  row4: true,
  row5: false,
};

export function cloneDefaultHeaderRowsVisibility(): HeaderRowsVisibilityMap {
  return {
    row2: DEFAULT_HEADER_ROWS_VISIBILITY.row2,
    row3: DEFAULT_HEADER_ROWS_VISIBILITY.row3,
    row4: DEFAULT_HEADER_ROWS_VISIBILITY.row4,
    row5: DEFAULT_HEADER_ROWS_VISIBILITY.row5,
  };
}

export function normalizeHeaderRowsVisibility(
  saved?: Partial<Record<string, unknown>> | null
): HeaderRowsVisibilityMap {
  const out = cloneDefaultHeaderRowsVisibility();
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return out;
  }
  for (const rowId of COLLAPSIBLE_HEADER_ROW_IDS) {
    const rawVal = (saved as Record<string, unknown>)[rowId];
    if (typeof rawVal === 'boolean') {
      out[rowId] = rawVal;
    } else if (rawVal === '0' || rawVal === 'false' || rawVal === 0) {
      out[rowId] = false;
    } else if (rawVal === '1' || rawVal === 'true' || rawVal === 1) {
      out[rowId] = true;
    }
  }
  return out;
}

export function isPreviousAllVisibleRowsDefault(raw: unknown): boolean {
  if (!raw) return false;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return false;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return false;
  const isTruthyVis = (v: unknown) => v === true || v === '1' || v === 'true' || v === 1;
  return (
    isTruthyVis(obj.row2) &&
    isTruthyVis(obj.row3) &&
    isTruthyVis(obj.row4) &&
    (obj.row5 === undefined || isTruthyVis(obj.row5))
  );
}

/**
 * Remplace proprement l'ancienne visibilité par défaut `{ row2: true, row3: true, row4: true, row5: true }`
 * par la nouvelle visibilité par défaut `{ row2: false, row3: true, row4: true, row5: false }` lorsqu'elle
 * accompagnait un ancien agencement par défaut non personnalisé, tout en préservant les choix explicites
 * sur les agencements déjà migrés ou personnalisés.
 */
export function upgradeHeaderRowsVisibilityForLayout(
  rawVisibility: unknown,
  rawHeaderLayout?: unknown
): HeaderRowsVisibilityMap {
  if (isPreV1632FoldedDefaultHeaderLayout(rawHeaderLayout) && isPreviousAllVisibleRowsDefault(rawVisibility)) {
    return cloneDefaultHeaderRowsVisibility();
  }
  if (typeof rawVisibility === 'string') {
    return parseHeaderRowsVisibilityParam(rawVisibility) ?? cloneDefaultHeaderRowsVisibility();
  }
  if (rawVisibility && typeof rawVisibility === 'object' && !Array.isArray(rawVisibility)) {
    return normalizeHeaderRowsVisibility(rawVisibility as Partial<Record<string, unknown>>);
  }
  return cloneDefaultHeaderRowsVisibility();
}

export function toggleHeaderRowVisibility(
  current: Partial<Record<string, unknown>> | null | undefined,
  rowId: string,
  visible?: boolean
): HeaderRowsVisibilityMap {
  const next = normalizeHeaderRowsVisibility(current);
  if ((COLLAPSIBLE_HEADER_ROW_IDS as readonly string[]).includes(rowId)) {
    const typedRow = rowId as CollapsibleHeaderRowId;
    next[typedRow] = typeof visible === 'boolean' ? visible : !next[typedRow];
  }
  return next;
}

export function setAllHeaderRowsVisibility(visible: boolean): HeaderRowsVisibilityMap {
  const flag = Boolean(visible);
  return {
    row2: flag,
    row3: flag,
    row4: flag,
    row5: flag,
  };
}

export function countVisibleCollapsibleHeaderRows(
  visibility?: Partial<Record<string, unknown>> | null
): number {
  const norm = normalizeHeaderRowsVisibility(visibility);
  let count = 0;
  for (const rowId of COLLAPSIBLE_HEADER_ROW_IDS) {
    if (norm[rowId]) count++;
  }
  return count;
}

export function serializeHeaderRowsVisibilityParam(
  visibility?: Partial<Record<string, unknown>> | null
): string {
  return JSON.stringify(normalizeHeaderRowsVisibility(visibility ?? null));
}

export function parseHeaderRowsVisibilityParam(raw: unknown): HeaderRowsVisibilityMap | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return normalizeHeaderRowsVisibility(raw as Partial<Record<string, unknown>>);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return normalizeHeaderRowsVisibility(parsed as Partial<Record<string, unknown>>);
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export const HEADER_ROW_CHOICE_LABELS: Readonly<Record<'row1' | CollapsibleHeaderRowId, string>> = {
  row1: 'Ligne 1 (toujours visible)',
  row2: 'Ligne 2',
  row3: 'Ligne 3',
  row4: 'Ligne 4',
  row5: 'Ligne 5',
} as const;

export function formatHeaderRowChoiceLabel(rowNumber: 1 | 2 | 3 | 4 | 5): string {
  if (rowNumber === 1) return HEADER_ROW_CHOICE_LABELS.row1;
  return `Ligne ${rowNumber}`;
}

/**
 * Résolution pure de l'état visuel à 3 niveaux du bouton de synchronisation (`#header-sync-badge`) :
 * 1. `online` : `En ligne - synchronisé` (rond vert) — navigateur en ligne, Cloud configuré & connecté, connexion OK et aucune erreur Cloud.
 * 2. `local` : `Local - synchronisé` (rond orange) — hors ligne ou mode local actif (non connecté au stockage distant / erreur réseau), mais persistance locale opérationnelle.
 * 3. `unsynced` : `Non synchronisé` (texte rouge + rond rouge) — ni synchronisé en ligne, ni synchronisé en local (échec/indisponibilité de la sauvegarde locale).
 */
export type SyncIndicatorVisualLevel = 'online' | 'local' | 'unsynced';

export interface SyncIndicatorInput {
  isBrowserOnline?: boolean;
  isRemoteStorageConfigured?: boolean;
  hasRemoteAuth?: boolean;
  remoteConnectionOk?: boolean;
  remoteIsSyncing?: boolean;
  remoteHasPendingWrites?: boolean;
  remoteStorageError?: string | null;
  localSaveOk?: boolean;
  localSaveError?: string | null;
  isLocalFolderAuthorized?: boolean;
}

export interface SyncIndicatorState {
  level: SyncIndicatorVisualLevel;
  label: 'En ligne - synchronisé' | 'Local - synchronisé' | 'Non synchronisé';
  dotColor: 'green' | 'orange' | 'red';
  cssClass: 'sync-online' | 'sync-local' | 'sync-unsynced';
  title: string;
}

export function resolveSyncIndicatorState(input?: SyncIndicatorInput | null): SyncIndicatorState {
  const isBrowserOnline = input?.isBrowserOnline !== false;
  const isRemoteStorageConfigured = Boolean(input?.isRemoteStorageConfigured);
  const hasRemoteAuth = Boolean(input?.hasRemoteAuth);
  const remoteConnectionOk = input?.remoteConnectionOk !== false;
  const isLocalFolderAuthorized = Boolean(input?.isLocalFolderAuthorized);
  const remoteError = typeof input?.remoteStorageError === 'string' ? input.remoteStorageError.trim() : '';
  const localSaveError = typeof input?.localSaveError === 'string' ? input.localSaveError.trim() : '';
  const localSynced = input?.localSaveOk !== false && !localSaveError;

  if (isLocalFolderAuthorized && localSynced && !remoteError) {
    return {
      level: 'online',
      label: 'En ligne - synchronisé',
      dotColor: 'green',
      cssClass: 'sync-online',
      title: 'Dossier local PC/Mac autorisé et synchronisé.',
    };
  }

  const onlineSynced =
    isBrowserOnline &&
    isRemoteStorageConfigured &&
    hasRemoteAuth &&
    remoteConnectionOk &&
    !remoteError;

  if (onlineSynced) {
    const inFlight = Boolean(input?.remoteIsSyncing || input?.remoteHasPendingWrites);
    return {
      level: 'online',
      label: 'En ligne - synchronisé',
      dotColor: 'green',
      cssClass: 'sync-online',
      title: inFlight
        ? 'Connecté au stockage distant (synchronisation temps réel active).'
        : 'Connecté au stockage distant — Vos agendas sont synchronisés en ligne (cliquer pour synchroniser).',
    };
  }

  if (localSynced) {
    let reason = 'Mode local actif : vos données sont synchronisées localement (IndexedDB / navigateur).';
    if (!isBrowserOnline || (hasRemoteAuth && !remoteConnectionOk)) {
      reason = 'Hors ligne : vos données sont synchronisées localement et seront envoyées au stockage distant dès le retour du réseau.';
    } else if (remoteError) {
      reason = `Synchronisation distante indisponible (${remoteError}) : vos données restent sauvegardées localement.`;
    }
    return {
      level: 'local',
      label: 'Local - synchronisé',
      dotColor: 'orange',
      cssClass: 'sync-local',
      title: reason,
    };
  }

  const errDetail = [localSaveError, remoteError].filter(Boolean).join(' · ');
  return {
    level: 'unsynced',
    label: 'Non synchronisé',
    dotColor: 'red',
    cssClass: 'sync-unsynced',
    title: errDetail
      ? `Échec de synchronisation (${errDetail}) — Cliquer pour réessayer ou exporter une sauvegarde ZIP.`
      : 'Aucune synchronisation locale ni en ligne active — Cliquer pour relancer la sauvegarde.',
  };
}

export const HEADER_SMARTPHONE_MAX_WIDTH_PX = 640;

export type HeaderViewportAlignmentMode = 'smartphone-split' | 'wide-left';

/**
 * Détermine le mode d'alignement horizontal du cadre du menu selon la largeur d'écran :
 * - 'smartphone-split' (<= 640px) : disposition smartphone d'origine (gauche / centre / droite).
 * - 'wide-left' (> 640px, tablettes et ordinateurs) : tous les éléments de toutes les lignes alignés à gauche.
 */
export function resolveHeaderViewportAlignmentMode(
  viewportWidthPx: number
): HeaderViewportAlignmentMode {
  const width = Number(viewportWidthPx);
  if (Number.isFinite(width) && width > HEADER_SMARTPHONE_MAX_WIDTH_PX) {
    return 'wide-left';
  }
  return 'smartphone-split';
}

// ============================================================================
// ÉTAPE 5 — MIGRATION AUTOMATIQUE À LA VOLÉE DU SCHÉMA « TÂCHE » -> « ÉLÉMENT »
// ============================================================================

export const MAIN_MENU_FAVORITES_STORAGE_KEY = 'mes_agendas_v1632_main_menu_favorites_v1' as const;

export type MainMenuAccordionId =
  | 'favorites'
  | 'elements'
  | 'sync'
  | 'config'
  | 'docs'
  | 'future';

export const MAIN_MENU_ACCORDION_IDS: readonly MainMenuAccordionId[] = [
  'favorites',
  'elements',
  'sync',
  'config',
  'docs',
  'future',
] as const;

export const DEFAULT_MAIN_MENU_OPEN_ACCORDIONS: readonly MainMenuAccordionId[] = [
  'favorites',
] as const;

export const ALL_UNLOCKED_MAIN_MENU_ITEM_IDS: readonly string[] = [
  'menu-new-element',
  'menu-custom-sort',
  'menu-filter',
  'menu-dnd-nesting',
  'menu-print',
  'menu-export-pdf',
  'menu-bulk-print',
  'menu-export-xlsx',
  'menu-import-xlsx',
  'menu-agendas',
  'menu-export-zip',
  'menu-import-zip',
  'menu-export-global-zip',
  'menu-import-global-zip',
  'menu-local-sync',
  'menu-cloud-sync',
  'menu-themes',
  'menu-display-sizes',
  'menu-annuaire',
  'menu-parametres',
  'menu-modules',
  'menu-check-revision',
  'menu-purge-trash',
  'menu-doc-mode',
  'menu-doc-cdc',
  'menu-doc-shots',
] as const;

export const ALL_LOCKED_MAIN_MENU_ITEM_IDS: readonly string[] = [
  'menu-export-gsheet',
  'menu-import-gsheet',
  'menu-future-stats',
  'menu-future-profils',
  'menu-future-chrono',
  'menu-future-wbs',
  'menu-future-lock',
] as const;

export const ALL_MAIN_MENU_ITEM_IDS: readonly string[] = [
  ...ALL_UNLOCKED_MAIN_MENU_ITEM_IDS,
  ...ALL_LOCKED_MAIN_MENU_ITEM_IDS,
] as const;

export const DEFAULT_MAIN_MENU_FAVORITE_IDS: readonly string[] = [
  'menu-new-element',
  'menu-filter',
  'menu-agendas',
  'menu-export-zip',
  'menu-local-sync',
  'menu-parametres',
] as const;

const UNLOCKED_MAIN_MENU_SET: ReadonlySet<string> = new Set(ALL_UNLOCKED_MAIN_MENU_ITEM_IDS);

export function remapLegacyMainMenuItemId(id: string): string {
  const clean = typeof id === 'string' ? id.trim() : '';
  if (clean === 'menu-search' || clean === 'menu-regex') {
    return 'menu-filter';
  }
  return clean;
}

export function normalizeMainMenuFavoriteIds(
  raw: unknown,
  fallbackToDefaultsWhenNull = true
): string[] {
  if (raw === null || raw === undefined) {
    return fallbackToDefaultsWhenNull ? [...DEFAULT_MAIN_MENU_FAVORITE_IDS] : [];
  }
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return fallbackToDefaultsWhenNull ? [...DEFAULT_MAIN_MENU_FAVORITE_IDS] : [];
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return fallbackToDefaultsWhenNull ? [...DEFAULT_MAIN_MENU_FAVORITE_IDS] : [];
    }
  }
  if (!Array.isArray(parsed)) {
    return fallbackToDefaultsWhenNull ? [...DEFAULT_MAIN_MENU_FAVORITE_IDS] : [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of parsed) {
    const id = typeof entry === 'string' ? remapLegacyMainMenuItemId(entry) : '';
    if (!id || !UNLOCKED_MAIN_MENU_SET.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function toggleMainMenuFavoriteId(
  currentIds: readonly string[],
  itemId: string
): string[] {
  const cleanId = typeof itemId === 'string' ? remapLegacyMainMenuItemId(itemId) : '';
  const base = normalizeMainMenuFavoriteIds(currentIds, false);
  if (!cleanId || !UNLOCKED_MAIN_MENU_SET.has(cleanId)) {
    return base;
  }
  if (base.includes(cleanId)) {
    return base.filter((id) => id !== cleanId);
  }
  return [...base, cleanId];
}

export function reorderMainMenuFavoriteIds(
  currentIds: readonly string[],
  draggedId: string,
  targetId: string,
  position: 'before' | 'after' = 'before'
): string[] {
  const base = normalizeMainMenuFavoriteIds(currentIds, false);
  const cleanDragged = typeof draggedId === 'string' ? remapLegacyMainMenuItemId(draggedId) : '';
  const cleanTarget = typeof targetId === 'string' ? remapLegacyMainMenuItemId(targetId) : '';
  if (
    !cleanDragged ||
    !cleanTarget ||
    cleanDragged === cleanTarget ||
    !base.includes(cleanDragged) ||
    !base.includes(cleanTarget)
  ) {
    return base;
  }
  return computeReorderedIds(
    base,
    cleanDragged,
    cleanTarget,
    position === 'after' ? 'after' : 'before'
  );
}

export interface MainMenuFavoriteCatalogEntry {
  id: string;
  icon: string;
  label: string;
  sectionLabel: string;
}

export const MAIN_MENU_FAVORITE_CATALOG: readonly MainMenuFavoriteCatalogEntry[] = [
  { id: 'menu-new-element', icon: '➕', label: 'Nouvel Élément', sectionLabel: 'Éléments, Tris, Filtres & Impression' },
  { id: 'menu-custom-sort', icon: '⇅', label: 'Tri personnalisé', sectionLabel: 'Éléments, Tris, Filtres & Impression' },
  { id: 'menu-filter', icon: '🔍', label: 'Filtres & Recherche', sectionLabel: 'Éléments, Tris, Filtres & Impression' },
  { id: 'menu-dnd-nesting', icon: '↳', label: 'Imbrication Glisser-Déposer', sectionLabel: 'Éléments, Tris, Filtres & Impression' },
  { id: 'menu-print', icon: '🖨️', label: 'Imprimer', sectionLabel: 'Éléments, Tris, Filtres & Impression' },
  { id: 'menu-export-pdf', icon: '📄', label: 'Export PDF vectoriel & paginé', sectionLabel: 'Éléments, Tris, Filtres & Impression' },
  { id: 'menu-bulk-print', icon: '🖨️', label: 'Imprimer (période)', sectionLabel: 'Éléments, Tris, Filtres & Impression' },
  { id: 'menu-export-xlsx', icon: '📊', label: 'Exporter Excel (.xlsx)', sectionLabel: 'Import / Export & Synchro' },
  { id: 'menu-import-xlsx', icon: '📥', label: 'Importer Excel (.xlsx)', sectionLabel: 'Import / Export & Synchro' },
  { id: 'menu-agendas', icon: '📚', label: 'Gérer mes agendas (Multi-agendas)', sectionLabel: 'Import / Export & Synchro' },
  { id: 'menu-export-zip', icon: '📦', label: "Exporter l'agenda (.zip)", sectionLabel: 'Import / Export & Synchro' },
  { id: 'menu-import-zip', icon: '📥', label: 'Importer un agenda (.zip)', sectionLabel: 'Import / Export & Synchro' },
  { id: 'menu-export-global-zip', icon: '🗂️', label: 'Exportation globale (.zip)', sectionLabel: 'Import / Export & Synchro' },
  { id: 'menu-import-global-zip', icon: '📥', label: 'Importer une sauvegarde globale (.zip)', sectionLabel: 'Import / Export & Synchro' },
  { id: 'menu-local-sync', icon: '📂', label: 'Synchronisation dossier local', sectionLabel: 'Import / Export & Synchro' },
  { id: 'menu-cloud-sync', icon: '🗄️', label: 'Stockage, Hébergement & Sécurité', sectionLabel: 'Import / Export & Synchro' },
  { id: 'menu-themes', icon: '🎨', label: 'Thèmes de couleurs', sectionLabel: 'Configuration & Outils' },
  { id: 'menu-display-sizes', icon: '📐', label: "Tailles d'affichage par groupes", sectionLabel: 'Configuration & Outils' },
  { id: 'menu-annuaire', icon: '👥', label: 'Annuaire des Personnes', sectionLabel: 'Configuration & Outils' },
  { id: 'menu-parametres', icon: '⚙️', label: 'Paramètres & Sauvegarde auto', sectionLabel: 'Configuration & Outils' },
  { id: 'menu-modules', icon: '🧩', label: 'Sélection de modules', sectionLabel: 'Configuration & Outils' },
  { id: 'menu-check-revision', icon: '🔍', label: "Révision & Mise à jour de l'App", sectionLabel: 'Configuration & Outils' },
  { id: 'menu-purge-trash', icon: '', label: 'Vider la corbeille', sectionLabel: 'Configuration & Outils' },
  { id: 'menu-doc-mode', icon: '📘', label: "Mode d'emploi complet (.pdf)", sectionLabel: 'Documentation PDF' },
  { id: 'menu-doc-cdc', icon: '📐', label: 'Cahier des charges complet (.pdf)', sectionLabel: 'Documentation PDF' },
  { id: 'menu-doc-shots', icon: '📸', label: 'Captures des écrans (.pdf)', sectionLabel: 'Documentation PDF' },
] as const;

export function parseMainMenuFavoritesParam(raw: unknown): string[] | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  if (Array.isArray(raw)) {
    return normalizeMainMenuFavoriteIds(raw, false);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return undefined;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) {
        return undefined;
      }
      return normalizeMainMenuFavoriteIds(parsed, false);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function serializeMainMenuFavoritesParam(raw: unknown): string {
  const parsed = parseMainMenuFavoritesParam(raw);
  return JSON.stringify(parsed ?? [...DEFAULT_MAIN_MENU_FAVORITE_IDS]);
}

export function areAllMainMenuAccordionsOpen(openIds: Iterable<string>): boolean {
  const set = new Set(openIds);
  return MAIN_MENU_ACCORDION_IDS.every((id) => set.has(id));
}

export function computeNextMainMenuAccordionsOnToggleAll(
  openIds: Iterable<string>
): MainMenuAccordionId[] {
  if (areAllMainMenuAccordionsOpen(openIds)) {
    return [];
  }
  return [...MAIN_MENU_ACCORDION_IDS];
}
