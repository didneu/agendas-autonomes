/**
 * @file src/ui/core/printAndSpreadsheetUi.ts
 * @description Orchestrateurs d'impression A4, export PDF vectoriel unifié, export HTML d'impression,
 * import/export Excel (.xlsx) avec mappage dynamique et connecteur hybride Google Sheets / Tableur local.
 */

import {
  APP_VERSION,
  DEFAULT_MAIN_MENU_FAVORITE_IDS,
  SPREADSHEET_IGNORE_COLUMN_VALUE,
  SPREADSHEET_TARGET_FIELDS,
  autoDetectAdvancedColumnMapping,
  autoDetectExcelMapping,
  buildColumnsAndRowObjectsFromMatrix,
  buildTimestampedReadableExportFilename,
  cloneReferenceTables,
  detectDateOrderHintFromSample,
  formatRecurrenceHumanSummary,
  generateVirtualRecurrences as domainGenerateVirtualRecurrences,
  getElementColorCriterionLabel,
  isDefaultSortConfig,
  isLegacyDefaultHeaderLayout,
  mergeTwoRefTableLists,
  normalizeCalendarZoom,
  normalizeCheckboxSize,
  normalizeCollapseButtonSize,
  normalizeElementBadgeButtonScale,
  normalizeMappingProfilesList,
  normalizeMaxServerBackups,
  normalizeMenuButtonScale,
  normalizePositiveRecurrenceInt,
  normalizeRecurrenceHorizonMonths,
  normalizeRecurrenceUnit,
  parseMainMenuFavoritesParam,
  parseSpreadsheetPeriodicityText,
  transformAdvancedSpreadsheetImport,
  type AgendaElement,
  type AgendaReferenceTables,
  type MissingFieldAssignmentRule,
  type MissingFieldRuleMode,
  type Parametres,
  type Personne,
  type SpreadsheetDateOrderPreference,
  type SpreadsheetMappingProfile,
  type SpreadsheetTargetFieldKey,
  type UnrecognizedPeriodicityOverride,
} from '../../logic.ts';
import { readSafCompatibleText } from '../../storageEngine.ts';

import {
  AppState,
  FR_MONTH_LONG,
  FR_WEEKDAY_LONG,
  escapeHtml,
  filterElementsByDateRange,
  formatCurrentTimeInActiveTimezone,
  formatDateFR,
  formatDateISO,
  formatDayHeaderFR,
  formatPersonName,
  getBusinessDaysConfig,
  getElementCategoriesMeta,
  getElementRecurrenceLabelLocal,
  getElementStatusCode,
  getFormattedElementTitleLocal,
  getPrimaryPhotoFromMediasLocal,
  getRecurrenceHorizonEndDateLocal,
  getSubElementCompletionRatioLocal,
  getTodayISO,
  getUiCoreCallbacks,
  normalizeMaxElementsPerDayValue,
  normalizeNonWorkingDays,
  showToast,
  sortElementsWithAppState,
} from './appStateStore.ts';

import { clayIconSvg } from './clay3dIcons.ts';
import { saveStateToStorage } from './persistenceAndSyncUi.ts';

import {
  getElementFrameHeightMetricsLocal,
  getElementTitleColor,
  getPriorityMeta,
  getViewFontFamilyLabelLocal,
  normalizeAppThemeLocal,
  normalizeViewFontSizeLocal,
} from './themeAndTypographyUi.ts';

/* ==========================================================================
   IMPRESSION MULTI-VUES, FICHES DÉTAILLÉES & EXPORT PDF VECTORIEL
   ========================================================================== */
export interface FlattenedPrintNode {
  element: AgendaElement;
  depth: number;
  formattedTitle: string;
  indentedTitle: string;
  nodeKind: 'branch' | 'leaf';
  isBranch: boolean;
}

function sortPrintElements(elements: AgendaElement[]): AgendaElement[] {
  const cb = getUiCoreCallbacks();
  return typeof cb.sortElements === 'function'
    ? cb.sortElements(elements)
    : sortElementsWithAppState(elements);
}

function filterPrintElements(elements: AgendaElement[]): AgendaElement[] {
  const cb = getUiCoreCallbacks();
  return typeof cb.applyUnifiedFilters === 'function'
    ? cb.applyUnifiedFilters(elements)
    : elements;
}

function generatePrintRecurrences(
  elements: AgendaElement[],
  start: Date,
  end: Date
): AgendaElement[] {
  return domainGenerateVirtualRecurrences(
    elements || [],
    start,
    end,
    getBusinessDaysConfig(),
    AppState?.refTables
  );
}

export function flattenNestedTreeForTable(
  visibleElements: AgendaElement[],
  includeShells = true
): FlattenedPrintNode[] {
  const cb = getUiCoreCallbacks();
  const rootTree =
    typeof cb.buildNestedElementTreeLocal === 'function'
      ? cb.buildNestedElementTreeLocal(visibleElements, AppState.elements, {
          includeAncestorShellsForVisibleSubElements: Boolean(includeShells),
        })
      : (visibleElements || []).map((el) => ({
          element: el,
          depth: 0,
          children: [],
          formattedTitle: getFormattedElementTitleLocal(el, AppState.elements),
          nodeKind: 'leaf',
        }));

  const out: FlattenedPrintNode[] = [];
  const walk = (nodes: any[]) => {
    (nodes || []).forEach((node) => {
      const plainTitle =
        node.formattedTitle ||
        getFormattedElementTitleLocal(node.element, AppState.elements, node);
      const indentText = node.depth > 0 ? `${'  '.repeat(node.depth)}↳ ` : '';
      const hasChildren = Array.isArray(node.children) && node.children.length > 0;
      const nodeKind: 'branch' | 'leaf' =
        node.nodeKind ||
        (hasChildren || (node.totalSubElementCount || 0) > 0 ? 'branch' : 'leaf');
      out.push({
        element: node.element,
        depth: node.depth,
        formattedTitle: plainTitle,
        indentedTitle: `${indentText}${plainTitle}`,
        nodeKind,
        isBranch: nodeKind === 'branch',
      });
      if (hasChildren) {
        walk(node.children);
      }
    });
  };
  walk(rootTree);
  return out;
}

export function generatePrintDocumentHtml(): string {
  const cb = getUiCoreCallbacks();
  const listName = AppState.parametres.liste_nom || 'Travail';
  const now = new Date();
  const dateStr = formatDateFR(getTodayISO(now));
  const timeStr = formatCurrentTimeInActiveTimezone(now);
  const monthLongTitle = `${FR_MONTH_LONG[AppState.calDate.getMonth()] || ''} ${AppState.calDate.getFullYear()}`.trim();
  const viewLabels: Record<string, string> = {
    list_succinct: 'Carnet de Route (Vue Liste)',
    list_etendu: 'Carnet de Route (Vue Liste)',
    cal_daily: `Vue de la Journée (${formatDayHeaderFR(AppState.calDate)})`,
    cal_weekly: 'Calendrier Hebdomadaire',
    cal_monthly: `Calendrier Mensuel (${monthLongTitle})`,
    cal_annual: `Calendrier Annuel (${AppState.calDate.getFullYear()})`,
  };
  const currentViewTitle = viewLabels[AppState.activeView] || 'Carnet de Route';
  const todayStr = getTodayISO();

  let bodyContent = '';

  if (AppState.activeView === 'cal_monthly') {
    const year = AppState.calDate.getFullYear();
    const month = AppState.calDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const virtuals = generatePrintRecurrences(AppState.elements, firstDay, lastDay);
    const allElements = filterPrintElements([...AppState.elements, ...virtuals]);

    const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
    const calHeaders =
      startDay === 1
        ? ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
        : ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

    bodyContent = `
      <table class="print-table" style="width: 100%; border-collapse: collapse; margin-top: 15px;">
        <thead>
          <tr style="background: #f1f5f9;">
            ${calHeaders.map((h) => `<th style="border: 1px solid #94a3b8; padding: 6px; width: 14%;">${h}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
    `;

    let startingOffset = firstDay.getDay() - startDay;
    if (startingOffset < 0) startingOffset += 7;
    let currentDay = 1;
    const totalDays = lastDay.getDate();

    for (let week = 0; week < 6; week++) {
      if (currentDay > totalDays) break;
      bodyContent += '<tr>';
      for (let dow = 0; dow < 7; dow++) {
        if ((week === 0 && dow < startingOffset) || currentDay > totalDays) {
          bodyContent +=
            '<td style="border: 1px solid #cbd5e1; background: #f8fafc; height: 75px; vertical-align: top; padding: 4px;"></td>';
        } else {
          const dateIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
          const dayEntries = flattenNestedTreeForTable(
            sortPrintElements(allElements.filter((t) => t.date_prevue === dateIso)),
            false
          );
          bodyContent += `
            <td style="border: 1px solid #cbd5e1; height: 75px; vertical-align: top; padding: 4px;">
              <div style="font-weight: 700; font-size: 11px; margin-bottom: 2px;">${currentDay}</div>
              <div style="font-size: 9px; line-height: 1.2;">
                ${dayEntries
                  .map((entry) => {
                    const t = entry.element;
                    const pColor = getElementTitleColor(
                      t,
                      todayStr,
                      false,
                      entry.isBranch ? 'branch' : 'leaf',
                      false
                    );
                    const padLeft = entry.depth * 8;
                    const bullet = entry.depth > 0 ? '↳ ' : '• ';
                    return `<div style="color: ${pColor}; padding-left: ${padLeft}px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 1px;">${bullet}${escapeHtml(entry.formattedTitle)}</div>`;
                  })
                  .join('')}
              </div>
            </td>
          `;
          currentDay++;
        }
      }
      bodyContent += '</tr>';
    }
    bodyContent += '</tbody></table>';
  } else if (AppState.activeView === 'cal_weekly') {
    const cur = new Date(
      AppState.calDate.getFullYear(),
      AppState.calDate.getMonth(),
      AppState.calDate.getDate()
    );
    const dayOfWeek = cur.getDay();
    const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
    const diff = cur.getDate() - dayOfWeek + (startDay === 1 ? (dayOfWeek === 0 ? -6 : 1) : 0);
    const startOfWeek = new Date(cur.getFullYear(), cur.getMonth(), diff);
    const endOfWeek = new Date(
      startOfWeek.getFullYear(),
      startOfWeek.getMonth(),
      startOfWeek.getDate() + 6
    );
    const virtuals = generatePrintRecurrences(AppState.elements, startOfWeek, endOfWeek);
    const allElements = filterPrintElements([...AppState.elements, ...virtuals]);

    bodyContent = `
      <table class="print-table" style="width: 100%; border-collapse: collapse; margin-top: 15px;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 18%;">Date</th>
            <th style="border: 1px solid #94a3b8; padding: 6px;">Éléments planifiés</th>
          </tr>
        </thead>
        <tbody>
    `;
    for (let i = 0; i < 7; i++) {
      const d = new Date(
        startOfWeek.getFullYear(),
        startOfWeek.getMonth(),
        startOfWeek.getDate() + i
      );
      const dIso = formatDateISO(d);
      const dayName = `${FR_WEEKDAY_LONG[d.getDay()] || ''} ${formatDateFR(d)}`.trim();
      const dayEntries = flattenNestedTreeForTable(
        sortPrintElements(allElements.filter((t) => t.date_prevue === dIso)),
        false
      );
      bodyContent += `
        <tr>
          <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: 600; font-size: 11px; vertical-align: top; background: #f8fafc;">${escapeHtml(dayName)}</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10.5px;">
            ${
              dayEntries.length === 0
                ? '<em style="color:#94a3b8;">Aucun élément</em>'
                : dayEntries
                    .map((entry) => {
                      const t = entry.element;
                      const pColor = getElementTitleColor(
                        t,
                        todayStr,
                        false,
                        entry.isBranch ? 'branch' : 'leaf',
                        false
                      );
                      const pMeta = getPriorityMeta(t, todayStr);
                      const padLeft = entry.depth * 14;
                      const bullet = entry.depth > 0 ? '↳ ' : '• ';
                      const isNouveau = getElementStatusCode(t) === 'nouveau';
                      return `<div style="margin-bottom: 3px; padding-left: ${padLeft}px;"><strong style="color: ${pColor};">${bullet}${escapeHtml(entry.formattedTitle)}</strong> <span style="font-size: 9px; color: #64748b;">[${isNouveau ? `${escapeHtml(t.statut || 'Nouveau')} - ` : ''}${escapeHtml(pMeta.label)} - ${escapeHtml(getElementRecurrenceLabelLocal(t, true))}]</span></div>`;
                    })
                    .join('')
            }
          </td>
        </tr>
      `;
    }
    bodyContent += '</tbody></table>';
  } else if (AppState.activeView === 'cal_daily') {
    const dailyEls =
      typeof cb.getDailyElementsForDate === 'function'
        ? cb.getDailyElementsForDate(AppState.calDate)
        : [];
    const entries = flattenNestedTreeForTable(dailyEls, true);

    bodyContent = `
      <table class="print-table" style="width: 100%; border-collapse: collapse; margin-top: 15px;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 12%;">Statut</th>
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 15%;">Priorité</th>
            <th style="border: 1px solid #94a3b8; padding: 6px;">Titre & Détails</th>
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 18%;">Responsable</th>
          </tr>
        </thead>
        <tbody>
          ${
            entries.length === 0
              ? '<tr><td colspan="4" style="text-align: center; padding: 16px; color: #64748b;">Aucun élément pour cette journée</td></tr>'
              : entries
                  .map((entry) => {
                    const t = entry.element;
                    const pColor = getElementTitleColor(
                      t,
                      todayStr,
                      true,
                      entry.isBranch ? 'branch' : 'leaf',
                      false
                    );
                    const pMeta = getPriorityMeta(t, todayStr);
                    const padLeft = entry.depth * 14;
                    const rowBg = entry.isBranch ? '#eaf2ff' : '#ffffff';
                    const titleWeight = entry.isBranch ? '700' : '500';
                    return `
                      <tr style="background: ${rowBg};">
                        <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10.5px;">${escapeHtml(t.statut || 'Active')}</td>
                        <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10.5px; font-weight: 600; color: ${pColor};">${escapeHtml(pMeta.label)}</td>
                        <td style="border: 1px solid #cbd5e1; padding: 6px; padding-left: ${6 + padLeft}px; font-size: 10.5px;">
                          <span style="color: ${pColor}; font-weight: ${titleWeight};">${entry.depth > 0 ? '↳ ' : ''}${escapeHtml(entry.formattedTitle)}</span>
                          ${t.desc ? `<div style="font-size: 9.5px; color: #475569; margin-top: 2px;">${escapeHtml(t.desc)}</div>` : ''}
                          ${t.notes ? `<div style="font-size: 9.5px; color: #64748b; margin-top: 2px;"><em>Notes:</em> ${escapeHtml(t.notes)}</div>` : ''}
                        </td>
                        <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10.5px;">${escapeHtml(formatPersonName(t.id_responsable))}</td>
                      </tr>
                    `;
                  })
                  .join('')
          }
        </tbody>
      </table>
    `;
  } else if (AppState.activeView === 'cal_annual') {
    const year = AppState.calDate.getFullYear();
    const yearStart = new Date(year, 0, 1);
    const yearEnd = new Date(year, 11, 31);
    const virtuals = generatePrintRecurrences(AppState.elements, yearStart, yearEnd);
    const allElements = filterPrintElements([...AppState.elements, ...virtuals]).filter((t) =>
      (t.date_prevue || '').startsWith(`${year}-`)
    );

    bodyContent = `
      <table class="print-table" style="width: 100%; border-collapse: collapse; margin-top: 15px;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 22%;">Mois (${year})</th>
            <th style="border: 1px solid #94a3b8; padding: 6px;">Éléments planifiés</th>
          </tr>
        </thead>
        <tbody>
    `;
    for (let m = 0; m < 12; m++) {
      const monthLabel = FR_MONTH_LONG[m] || '';
      const monthPrefix = `${year}-${String(m + 1).padStart(2, '0')}-`;
      const monthRaw = sortPrintElements(
        allElements.filter((t) => (t.date_prevue || '').startsWith(monthPrefix))
      );
      const monthEntries = flattenNestedTreeForTable(monthRaw, false);
      const rootCount = monthEntries.filter((e) => e.depth === 0).length;
      bodyContent += `
        <tr>
          <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: 700; font-size: 11px; vertical-align: top; background: #f8fafc; text-transform: capitalize;">${escapeHtml(monthLabel)}<div style="font-size: 9.5px; color: #64748b; font-weight: 500;">(${rootCount} élément${rootCount > 1 ? 's' : ''})</div></td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10px;">
            ${
              monthEntries.length === 0
                ? '<em style="color:#94a3b8;">Aucun élément planifié</em>'
                : monthEntries
                    .map((entry) => {
                      const t = entry.element;
                      const pColor = getElementTitleColor(
                        t,
                        todayStr,
                        false,
                        entry.isBranch ? 'branch' : 'leaf',
                        false
                      );
                      const pMeta = getPriorityMeta(t, todayStr);
                      const padLeft = entry.depth * 14;
                      return `<div style="margin-bottom: 2px; padding-left: ${padLeft}px;"><span style="color:#475569;">${escapeHtml(formatDateFR(t.date_prevue))}</span> — <strong style="color: ${pColor};">${entry.depth > 0 ? '↳ ' : ''}${escapeHtml(entry.formattedTitle)}</strong> <span style="font-size: 9px; color: #64748b;">[${escapeHtml(pMeta.label)}]</span></div>`;
                    })
                    .join('')
            }
          </td>
        </tr>
      `;
    }
    bodyContent += '</tbody></table>';
  } else {
    const rangeStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const rangeEnd = getRecurrenceHorizonEndDateLocal(now);
    const virtuals = generatePrintRecurrences(AppState.elements, rangeStart, rangeEnd);
    const elements = filterPrintElements([...AppState.elements, ...virtuals]);
    const entries = flattenNestedTreeForTable(elements, true);

    bodyContent = `
      <table class="print-table" style="width: 100%; border-collapse: collapse; margin-top: 15px;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 12%;">Date</th>
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 14%;">Priorité</th>
            <th style="border: 1px solid #94a3b8; padding: 6px;">Titre de l'élément & Description</th>
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 12%;">Période</th>
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 14%;">Responsable</th>
            <th style="border: 1px solid #94a3b8; padding: 6px; width: 10%;">Statut</th>
          </tr>
        </thead>
        <tbody>
          ${
            entries.length === 0
              ? '<tr><td colspan="6" style="text-align: center; padding: 16px; color: #64748b;">Aucun élément ne correspond à la sélection</td></tr>'
              : entries
                  .map((entry) => {
                    const t = entry.element;
                    const isVirt = Boolean(t.isVirtualRecurrence);
                    const pColor = getElementTitleColor(
                      t,
                      todayStr,
                      false,
                      entry.isBranch ? 'branch' : 'leaf',
                      false
                    );
                    const pMeta = getPriorityMeta(t, todayStr);
                    const padLeft = entry.depth * 14;
                    const rowBg = entry.isBranch ? '#eaf2ff' : '#ffffff';
                    const titleWeight = entry.isBranch ? '700' : '500';
                    return `
                      <tr style="background: ${rowBg};">
                        <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10.5px; white-space: nowrap;">${escapeHtml(formatDateFR(t.date_prevue))}</td>
                        <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10.5px; font-weight: 600; color: ${pColor};">${escapeHtml(pMeta.label)}</td>
                        <td style="border: 1px solid #cbd5e1; padding: 6px; padding-left: ${6 + padLeft}px; font-size: 10.5px;">
                          <span style="color: ${pColor}; font-weight: ${titleWeight};">${entry.depth > 0 ? '↳ ' : ''}${escapeHtml(entry.formattedTitle)}</span>
                          ${isVirt ? ' <em style="font-size: 9px; color: #06b6d4;">(occurrence)</em>' : ''}
                          ${t.desc ? `<div style="font-size: 9.5px; color: #475569; margin-top: 2px;">${escapeHtml(t.desc)}</div>` : ''}
                        </td>
                        <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10.5px;">${escapeHtml(getElementRecurrenceLabelLocal(t, true))}</td>
                        <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10.5px;">${escapeHtml(formatPersonName(t.id_responsable))}</td>
                        <td style="border: 1px solid #cbd5e1; padding: 6px; font-size: 10.5px;">${escapeHtml(t.statut)}</td>
                      </tr>
                    `;
                  })
                  .join('')
          }
        </tbody>
      </table>
    `;
  }

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px;">
        <div>
          <h2 style="margin: 0; font-size: 18px; font-weight: 800; color: #0f172a;">Mes Agendas Autonomes v${APP_VERSION}</h2>
          <div style="font-size: 13px; font-weight: 600; color: #334155; margin-top: 2px;">${escapeHtml(currentViewTitle)}</div>
        </div>
        <div style="text-align: right; font-size: 11px; color: #64748b;">
          <div><strong>Agenda :</strong> ${escapeHtml(listName)}</div>
          <div>Édité le ${dateStr} à ${timeStr}</div>
        </div>
      </div>
      ${bodyContent}
    </div>
  `;
}

let lastPrintDocumentHtml = '';
let lastPrintPdfSpec: any = null;

export function getCurrentPrintViewMetadata() {
  const listName = AppState.parametres?.liste_nom || 'Travail';
  const now = new Date();
  const dateIso = getTodayISO(now);
  const dateStr = formatDateFR(dateIso);
  const timeStr = formatCurrentTimeInActiveTimezone(now);
  const monthLongTitle = `${FR_MONTH_LONG[AppState.calDate.getMonth()] || ''} ${AppState.calDate.getFullYear()}`.trim();
  const viewLabels: Record<string, string> = {
    list_succinct: 'Carnet de Route (Vue Liste)',
    list_etendu: 'Carnet de Route (Vue Liste)',
    cal_daily: `Vue de la Journée (${formatDayHeaderFR(AppState.calDate)})`,
    cal_weekly: 'Calendrier Hebdomadaire',
    cal_monthly: `Calendrier Mensuel (${monthLongTitle})`,
    cal_annual: `Calendrier Annuel (${AppState.calDate.getFullYear()})`,
  };
  return {
    listName,
    now,
    dateIso,
    dateStr,
    timeStr,
    editedAt: `Édité le ${dateStr} à ${timeStr}`,
    currentViewTitle: viewLabels[AppState.activeView] || 'Carnet de Route',
  };
}

export function buildCurrentViewPdfSpec(): any {
  const cb = getUiCoreCallbacks();
  const meta = getCurrentPrintViewMetadata();
  const todayStr = getTodayISO();
  const base = {
    agendaName: meta.listName,
    viewTitle: meta.currentViewTitle,
    editedAt: meta.editedAt,
    versionLabel: `Mes Agendas Autonomes v${APP_VERSION}`,
  };

  if (AppState.activeView === 'cal_monthly') {
    const year = AppState.calDate.getFullYear();
    const month = AppState.calDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const virtuals = generatePrintRecurrences(AppState.elements, firstDay, lastDay);
    const allElements = filterPrintElements([...AppState.elements, ...virtuals]);
    const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
    const headers =
      startDay === 1
        ? ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
        : ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
    let startingOffset = firstDay.getDay() - startDay;
    if (startingOffset < 0) startingOffset += 7;
    let currentDay = 1;
    const totalDays = lastDay.getDate();
    const weeks: any[] = [];
    for (let week = 0; week < 6; week++) {
      if (currentDay > totalDays) break;
      const rowCells: any[] = [];
      for (let dow = 0; dow < 7; dow++) {
        if ((week === 0 && dow < startingOffset) || currentDay > totalDays) {
          rowCells.push({ dayNumber: null, elements: [] });
        } else {
          const dateIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
          const dayEntries = flattenNestedTreeForTable(
            sortPrintElements(allElements.filter((t) => t.date_prevue === dateIso)),
            false
          );
          const dayElements = dayEntries.map(({ element: t, indentedTitle, isBranch }) => ({
            titre: indentedTitle || '',
            priorityColor: getElementTitleColor(
              t,
              todayStr,
              false,
              isBranch ? 'branch' : 'leaf',
              false
            ),
            isVirtual: Boolean(t.isVirtualRecurrence),
            isNouveau: getElementStatusCode(t) === 'nouveau',
          }));
          rowCells.push({ dayNumber: currentDay, elements: dayElements });
          currentDay++;
        }
      }
      weeks.push(rowCells);
    }
    return { ...base, kind: 'cal_monthly', headers, weeks };
  }

  if (AppState.activeView === 'cal_weekly') {
    const cur = new Date(
      AppState.calDate.getFullYear(),
      AppState.calDate.getMonth(),
      AppState.calDate.getDate()
    );
    const dayOfWeek = cur.getDay();
    const startDay = AppState.parametres['1er_jour_semaine'] === 'Dimanche' ? 0 : 1;
    const diff = cur.getDate() - dayOfWeek + (startDay === 1 ? (dayOfWeek === 0 ? -6 : 1) : 0);
    const startOfWeek = new Date(cur.getFullYear(), cur.getMonth(), diff);
    const endOfWeek = new Date(
      startOfWeek.getFullYear(),
      startOfWeek.getMonth(),
      startOfWeek.getDate() + 6
    );
    const virtuals = generatePrintRecurrences(AppState.elements, startOfWeek, endOfWeek);
    const allElements = filterPrintElements([...AppState.elements, ...virtuals]);
    const days: any[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(
        startOfWeek.getFullYear(),
        startOfWeek.getMonth(),
        startOfWeek.getDate() + i
      );
      const dIso = formatDateISO(d);
      const dayLabel = `${FR_WEEKDAY_LONG[d.getDay()] || ''} ${formatDateFR(d)}`.trim();
      const dayEntries = flattenNestedTreeForTable(
        sortPrintElements(allElements.filter((t) => t.date_prevue === dIso)),
        false
      );
      const dayElements = dayEntries.map(({ element: t, indentedTitle, isBranch }) => ({
        titre: indentedTitle || '',
        priorityLabel: getPriorityMeta(t, todayStr).label,
        priorityColor: getElementTitleColor(
          t,
          todayStr,
          false,
          isBranch ? 'branch' : 'leaf',
          false
        ),
        recurrence: getElementRecurrenceLabelLocal(t, true),
        statut: t.statut || 'Active',
        isVirtual: Boolean(t.isVirtualRecurrence),
        isNouveau: getElementStatusCode(t) === 'nouveau',
      }));
      days.push({ dayLabel, elements: dayElements });
    }
    return { ...base, kind: 'cal_weekly', days };
  }

  if (AppState.activeView === 'cal_daily') {
    const dailyEls =
      typeof cb.getDailyElementsForDate === 'function'
        ? cb.getDailyElementsForDate(AppState.calDate)
        : [];
    const entries = flattenNestedTreeForTable(dailyEls, true);
    return {
      ...base,
      kind: 'cal_daily',
      rows: entries.map(({ element: t, indentedTitle, isBranch }) => ({
        statut: t.statut || 'Active',
        priorityLabel: getPriorityMeta(t, todayStr).label,
        priorityColor: getElementTitleColor(
          t,
          todayStr,
          true,
          isBranch ? 'branch' : 'leaf',
          false
        ),
        titre: indentedTitle || '',
        isVirtual: Boolean(t.isVirtualRecurrence),
        desc: t.desc || '',
        notes: t.notes || '',
        responsable: formatPersonName(t.id_responsable),
        isNouveau: getElementStatusCode(t) === 'nouveau',
      })),
    };
  }

  if (AppState.activeView === 'cal_annual') {
    const year = AppState.calDate.getFullYear();
    const yearStart = new Date(year, 0, 1);
    const yearEnd = new Date(year, 11, 31);
    const virtuals = generatePrintRecurrences(AppState.elements, yearStart, yearEnd);
    const allElements = filterPrintElements([...AppState.elements, ...virtuals]).filter((t) =>
      (t.date_prevue || '').startsWith(`${year}-`)
    );
    const months: any[] = [];
    for (let m = 0; m < 12; m++) {
      const monthName = FR_MONTH_LONG[m] || '';
      const prefix = `${year}-${String(m + 1).padStart(2, '0')}-`;
      const monthEntries = flattenNestedTreeForTable(
        sortPrintElements(allElements.filter((t) => (t.date_prevue || '').startsWith(prefix))),
        false
      );
      const monthElements = monthEntries.map(({ element: t, indentedTitle, isBranch }) => ({
        date: formatDateFR(t.date_prevue),
        titre: indentedTitle || '',
        priorityLabel: getPriorityMeta(t, todayStr).label,
        priorityColor: getElementTitleColor(
          t,
          todayStr,
          false,
          isBranch ? 'branch' : 'leaf',
          false
        ),
        isVirtual: Boolean(t.isVirtualRecurrence),
        isNouveau: getElementStatusCode(t) === 'nouveau',
      }));
      months.push({
        monthName: monthName.charAt(0).toUpperCase() + monthName.slice(1),
        elements: monthElements,
      });
    }
    return { ...base, kind: 'cal_annual', year, months };
  }

  const rangeStart = new Date(meta.now.getFullYear(), meta.now.getMonth(), 1);
  const rangeEnd = getRecurrenceHorizonEndDateLocal(meta.now);
  const virtuals = generatePrintRecurrences(AppState.elements, rangeStart, rangeEnd);
  const elements = filterPrintElements([...AppState.elements, ...virtuals]);
  const entries = flattenNestedTreeForTable(elements, true);
  return {
    ...base,
    kind: 'list',
    rows: entries.map(({ element: t, indentedTitle, isBranch }) => ({
      date: formatDateFR(t.date_prevue),
      priorityLabel: getPriorityMeta(t, todayStr).label,
      priorityColor: getElementTitleColor(
        t,
        todayStr,
        false,
        isBranch ? 'branch' : 'leaf',
        false
      ),
      titre: indentedTitle || '',
      isVirtual: Boolean(t.isVirtualRecurrence),
      desc: t.desc || '',
      recurrence: getElementRecurrenceLabelLocal(t, true),
      responsable: formatPersonName(t.id_responsable),
      statut: t.statut || 'Active',
      isNouveau: getElementStatusCode(t) === 'nouveau',
    })),
  };
}

export function mapElementToPdfFiche(element: AgendaElement, todayStr: string) {
  const pMeta = getPriorityMeta(element, todayStr);
  const pColor = getElementTitleColor(element, todayStr, false, null, false);
  const cats = getElementCategoriesMeta(element);
  const parentElem = element.parentId
    ? (AppState.elements || []).find((e) => e && Number(e.id_element) === Number(element.parentId))
    : null;
  return {
    id: Number(element.id_element) || 0,
    date_prevue: formatDateFR(element.date_prevue),
    titre: getFormattedElementTitleLocal(element) || '',
    statut: element.statut || 'Active',
    priorityLabel: pMeta.label,
    priorityColor: pColor,
    recurrence: getElementRecurrenceLabelLocal(element, false),
    categoriesLabel: cats.length > 0 ? cats.map((c) => c.nom).join(', ') : '',
    parentLabel: parentElem
      ? `#${parentElem.id_element} - ${parentElem.titre_element || ''}`
      : element.parentId
        ? `#${element.parentId}`
        : '',
    responsable: formatPersonName(element.id_responsable),
    demandeur: element.id_demandeur ? formatPersonName(element.id_demandeur) : '-',
    executant: element.id_executant ? formatPersonName(element.id_executant) : '-',
    fournisseur: element.id_fournisseur ? formatPersonName(element.id_fournisseur) : '-',
    sous_traitant: element.id_sous_traitant ? formatPersonName(element.id_sous_traitant) : '-',
    duree_prevue: Number(element.duree_prevue) || 0,
    duree_reelle: Number(element.duree_reelle) || 0,
    desc: element.desc || '',
    notes: element.notes || '',
    photo: getPrimaryPhotoFromMediasLocal(element.medias, element.photo),
  };
}

export function mapPersonToPdfFiche(person: Personne) {
  const fullName =
    `${person.prenom || ''} ${person.nom || ''}`.trim() || `Acteur #${person.id_personne}`;
  const assignedCount = AppState.elements.filter(
    (t) =>
      !t.isTrash &&
      getElementStatusCode(t) !== 'supprime' &&
      (t.id_responsable === person.id_personne ||
        t.id_demandeur === person.id_personne ||
        t.id_executant === person.id_personne ||
        t.id_fournisseur === person.id_personne ||
        t.id_sous_traitant === person.id_personne)
  ).length;
  return {
    id: Number(person.id_personne) || 0,
    fullName,
    role: person.role || 'Responsable',
    entreprise: person.entreprise || '-',
    assignedCount,
    photo: getPrimaryPhotoFromMediasLocal(person.medias, person.photo),
  };
}

interface ParamFicheSectionGroup {
  sectionTitle: string;
  rows: Array<[string, string]>;
}

function buildParamsSectionGroups(
  params?: (Parametres & Record<string, any>) | null
): ParamFicheSectionGroup[] {
  const p = params || AppState.parametres || ({} as any);
  const nwd = normalizeNonWorkingDays(p.jours_non_travailles, ['Samedi', 'Dimanche']);
  const autoLabel = p.jours_ouvres_auto !== false ? 'Activé' : 'Désactivé';
  const activeCount = (AppState.elements || []).filter((t) => {
    if (!t || t.isTrash || t.isVirtualRecurrence) return false;
    const sc = getElementStatusCode(t);
    return sc !== 'supprime' && sc !== 'termine';
  }).length;
  const normTheme = normalizeAppThemeLocal(p.theme);
  const themeLabel = normTheme === 'clair' ? 'Clair' : normTheme === 'leger' ? 'Léger' : 'Sombre';
  const interfaceModeLabel =
    p.interface_mode === 'succinct' ? 'Succinct (compact)' : 'Étendu (complet)';
  const colorCritLabel = getElementColorCriterionLabel(p.element_color_criterion);
  const frameHeightLabel = getElementFrameHeightMetricsLocal(p.element_frame_height).label;
  const viewFontLabel = getViewFontFamilyLabelLocal(p.view_font_family);
  const viewFontSizePx = normalizeViewFontSizeLocal(p.view_font_size, 13);
  const menuScalePct = normalizeMenuButtonScale(p.menu_button_scale);
  const elemBadgeScalePct = normalizeElementBadgeButtonScale(p.element_badge_button_scale);
  const checkboxPx = normalizeCheckboxSize(p.checkbox_size);
  const collapsePx = normalizeCollapseButtonSize(p.collapse_button_size);
  const monthIdx = Number.isFinite(Number(p.dernier_mois))
    ? Math.max(0, Math.min(11, Math.trunc(Number(p.dernier_mois))))
    : new Date().getMonth();
  const monthRememberedLabel = `${FR_MONTH_LONG[monthIdx] || 'janvier'} (${monthIdx + 1})`;
  const monthZoomPct = Math.round(
    normalizeCalendarZoom(p.calendar_month_zoom ?? AppState.calMonthlyZoom ?? 1, 1) * 100
  );
  const weekZoomPct = Math.round(
    normalizeCalendarZoom(p.calendar_week_zoom ?? AppState.calWeeklyZoom ?? 1, 1) * 100
  );

  const notifActives = p.notifications_actives !== false;
  const notifLabel = !notifActives
    ? 'Désactivées'
    : p.notifications_muette
      ? 'Actives (mode muet)'
      : 'Actives';

  const defUnit = normalizeRecurrenceUnit(p.default_recurrence_unit, 'aucune');
  const defFreq = normalizePositiveRecurrenceInt(p.default_recurrence_frequency, 1);
  const defInt = normalizePositiveRecurrenceInt(p.default_recurrence_interval, 1);
  const defRecSummary =
    defUnit === 'aucune'
      ? `Aucune (élément ponctuel — fréquence ${defFreq}, intervalle ${defInt})`
      : formatRecurrenceHumanSummary(
          {
            recurrence_unit: defUnit,
            recurrence_frequency: defFreq,
            recurrence_interval: defInt,
            recursif: true,
          },
          AppState.refTables
        );
  const horizonMonths = normalizeRecurrenceHorizonMonths(
    p.recurrence_projection_horizon_months,
    12
  );

  const rowsVis = p.header_rows_visibility || { row2: false, row3: true, row4: true, row5: false };
  const visibleRowsLabels = ['Ligne 1 (Principale)'];
  if (rowsVis.row2) visibleRowsLabels.push('Ligne 2');
  if (rowsVis.row3 !== false) visibleRowsLabels.push('Ligne 3');
  if (rowsVis.row4 !== false) visibleRowsLabels.push('Ligne 4');
  if (rowsVis.row5) visibleRowsLabels.push('Ligne 5');

  const customLayout = p.header_layout && !isLegacyDefaultHeaderLayout(p.header_layout);
  const customSort = p.custom_sort_config && !isDefaultSortConfig(p.custom_sort_config);
  const manualOrderCount = Object.keys(p.intra_day_order_map || AppState.intraDayOrderMap || {}).length;
  const favIds =
    parseMainMenuFavoritesParam(p.main_menu_favorites) ?? [...DEFAULT_MAIN_MENU_FAVORITE_IDS];
  const maxBackups = normalizeMaxServerBackups(p.max_server_backups ?? 10);

  return [
    {
      sectionTitle: '01. Identité & Comportement général',
      rows: [
        ["Nom de l'agenda", p.liste_nom || 'Travail'],
        ['Archive (.zip)', p.liste_fichier || 'Travail.zip'],
        [
          'Langue / Fuseau horaire',
          `${p.langue || 'fr'} — ${p.fuseau_horaire || 'Auto système (Europe/Brussels)'}`,
        ],
        ['Rétention corbeille', `${Number(p.suppression_jours) || 7} jour(s)`],
        ['Notifications', notifLabel],
      ],
    },
    {
      sectionTitle: '02. Affichage, Thème & Typographie des Vues',
      rows: [
        ["Thème visuel & Mode d'interface", `${themeLabel} — ${interfaceModeLabel}`],
        ['Couleur des éléments selon', colorCritLabel],
        ["Hauteur des cadres d'éléments", frameHeightLabel],
        ['Police & Taille des vues', `${viewFontLabel} (${viewFontSizePx} px)`],
        [
          "Tailles par groupes d'éléments",
          `Boutons menu ${menuScalePct} % • Boutons & badges éléments ${elemBadgeScalePct} % • Cases à cocher ${checkboxPx} px • Boutons pliage ${collapsePx} px`,
        ],
        [
          'Mois mémorisé & Zooms calendriers',
          `Mois : ${monthRememberedLabel} • Mensuel ${monthZoomPct} % • Hebdomadaire ${weekZoomPct} %`,
        ],
      ],
    },
    {
      sectionTitle: '03. Jours prestés, Semaine & Capacité journalière',
      rows: [
        ['Premier jour de la semaine', p['1er_jour_semaine'] || 'Lundi'],
        [
          "Nombre maximum d'éléments / jour",
          String(normalizeMaxElementsPerDayValue(p.nb_max_elements_jour, 5)),
        ],
        ['Jours ouvrés automatiques', autoLabel],
        ['Jours non travaillés', nwd.length > 0 ? nwd.join(', ') : 'Aucun'],
      ],
    },
    {
      sectionTitle: '04. Périodicités & Récurrences par défaut',
      rows: [
        ['Périodicité par défaut à la création', defRecSummary],
        ['Horizon de projection des récurrences', `${horizonMonths} mois`],
      ],
    },
    {
      sectionTitle: "05. Disposition de l'En-tête, Favoris & Ordres personnalisés",
      rows: [
        ["Lignes d'en-tête affichées", visibleRowsLabels.join(', ')],
        [
          'Disposition & Règles de tri',
          `${customLayout ? 'En-tête personnalisé' : 'En-tête standard'} • ${customSort ? 'Tri personnalisé' : 'Tri standard'}`,
        ],
        [
          'Favoris épinglés & Ordres manuels',
          `${favIds.length} favori(s) du menu • ${manualOrderCount} ordre(s) manuel(s) d'éléments`,
        ],
      ],
    },
    {
      sectionTitle: '06. Import / Export & Sauvegarde automatique',
      rows: [
        [
          'Sauvegarde automatique & Quota (.zip)',
          `Toutes les ${Number(p.sauvegarde_auto_delai_minutes) || 5} minute(s) (max ${maxBackups} sauvegardes)`,
        ],
        [
          'Statistiques actuelles',
          `${AppState.personnes.length} acteur(s) • ${activeCount} élément(s) actif(s)`,
        ],
      ],
    },
  ];
}

export function buildParamsRowsList(
  params?: (Parametres & Record<string, any>) | null
): Array<[string, string]> {
  const groups = buildParamsSectionGroups(params);
  const flat: Array<[string, string]> = [];
  for (const grp of groups) {
    for (const row of grp.rows) {
      flat.push(row);
    }
  }
  return flat;
}

export function buildElementFichePdfSpec(element: AgendaElement) {
  const meta = getCurrentPrintViewMetadata();
  return {
    kind: 'element_fiche',
    agendaName: meta.listName,
    viewTitle: `Fiche détaillée - Élément #${element.id_element}`,
    editedAt: meta.editedAt,
    versionLabel: `Mes Agendas Autonomes v${APP_VERSION}`,
    element: mapElementToPdfFiche(element, getTodayISO()),
  };
}

export function buildPersonFichePdfSpec(person: Personne) {
  const meta = getCurrentPrintViewMetadata();
  const mapped = mapPersonToPdfFiche(person);
  return {
    kind: 'person_fiche',
    agendaName: meta.listName,
    viewTitle: `Fiche acteur - ${mapped.fullName}`,
    editedAt: meta.editedAt,
    versionLabel: `Mes Agendas Autonomes v${APP_VERSION}`,
    person: mapped,
  };
}

export function buildParametresFichePdfSpec(
  params?: (Parametres & Record<string, any>) | null
) {
  const meta = getCurrentPrintViewMetadata();
  return {
    kind: 'params_fiche',
    agendaName: meta.listName,
    viewTitle: 'Fiche récapitulative des paramètres',
    editedAt: meta.editedAt,
    versionLabel: `Mes Agendas Autonomes v${APP_VERSION}`,
    rows: buildParamsRowsList(params),
  };
}

export function buildBulkPrintPdfSpec(startDate: string, endDate: string) {
  const meta = getCurrentPrintViewMetadata();
  const todayStr = getTodayISO();
  const filteredElements = sortPrintElements(
    filterElementsByDateRange(AppState.elements, startDate, endDate)
  );
  return {
    kind: 'bulk_print',
    agendaName: meta.listName,
    viewTitle: `Impression groupée consolidée (${formatDateFR(startDate)} -> ${formatDateFR(endDate)})`,
    editedAt: meta.editedAt,
    versionLabel: `Mes Agendas Autonomes v${APP_VERSION}`,
    startDate: formatDateFR(startDate),
    endDate: formatDateFR(endDate),
    paramsRows: buildParamsRowsList(AppState.parametres),
    persons: AppState.personnes.map((p) => mapPersonToPdfFiche(p)),
    elements: filteredElements.map((t) => mapElementToPdfFiche(t, todayStr)),
  };
}

export async function exportCurrentPrintPreviewToPdf(): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const win = window as any;
  const btn = document.getElementById('btn-print-download-pdf') as HTMLButtonElement | null;
  if (!win.PdfExportSync) {
    for (let i = 0; i < 40 && !win.PdfExportSync; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  if (!win.PdfExportSync) {
    showToast("Module d'export PDF en cours de chargement, veuillez réessayer.", 'warning');
    return;
  }
  const meta = getCurrentPrintViewMetadata();
  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${clayIconSvg('27B')} Génération PDF...`;
  }
  try {
    win.AppActivityTracker?.pulseOperation('write', 'Génération du fichier PDF…');
    const result = win.PdfExportSync.exportPrintPreviewToPdf({
      spec: lastPrintPdfSpec,
      previewElement: document.getElementById('print-preview-content'),
      agendaName: meta.listName,
      viewTitle: lastPrintPdfSpec?.viewTitle || meta.currentViewTitle,
      editedAt: meta.editedAt,
      dateIso: meta.dateIso || meta.dateStr,
    });
    showToast(
      `PDF "${result.filename}" exporté (${result.pageCount} page${result.pageCount > 1 ? 's' : ''}) !`,
      'success'
    );
  } catch (err: any) {
    showToast('Erreur export PDF : ' + (err?.message || String(err)), 'danger');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml || `${clayIconSvg('47B')} Exporter en PDF`;
    }
  }
}

export function buildPrintHeaderBlock(subtitle: string): string {
  const listName = AppState.parametres?.liste_nom || 'Travail';
  const now = new Date();
  const dateStr = formatDateFR(getTodayISO(now));
  const timeStr = formatCurrentTimeInActiveTimezone(now);
  return `
    <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 14px;">
      <div>
        <h2 style="margin: 0; font-size: 18px; font-weight: 800; color: #0f172a;">Mes Agendas Autonomes v${APP_VERSION}</h2>
        <div style="font-size: 13px; font-weight: 700; color: #334155; margin-top: 2px;">${escapeHtml(subtitle)}</div>
      </div>
      <div style="text-align: right; font-size: 11px; color: #64748b;">
        <div><strong>Agenda :</strong> ${escapeHtml(listName)}</div>
        <div>Édité le ${dateStr} à ${timeStr}</div>
      </div>
    </div>
  `;
}

export function generateElementFicheInnerHtml(element: AgendaElement, todayStr: string): string {
  const isVirt = Boolean(element && element.isVirtualRecurrence);
  const pColor = getElementTitleColor(element, todayStr, false, null, false);
  const pMeta = getPriorityMeta(element, todayStr);
  const primaryPhoto = getPrimaryPhotoFromMediasLocal(element.medias, element.photo);
  const parentElem = element.parentId
    ? (AppState.elements || []).find((e) => e && Number(e.id_element) === Number(element.parentId))
    : null;
  const parentInfo = parentElem
    ? ` • Parent : #${parentElem.id_element} (${escapeHtml(parentElem.titre_element || '')})`
    : element.parentId
      ? ` • Parent : #${element.parentId}`
      : '';
  const photoHtml = primaryPhoto
    ? `<div style="flex-shrink: 0;"><img src="${escapeHtml(primaryPhoto)}" alt="Photo élément" style="max-width: 120px; max-height: 120px; border-radius: 6px; border: 1px solid #cbd5e1; object-fit: cover;" /></div>`
    : '';
  const cats = getElementCategoriesMeta(element);
  const catsSuffix =
    cats.length > 0
      ? ` &nbsp;|&nbsp; <strong>Catégories :</strong> ${escapeHtml(cats.map((c) => c.nom).join(', '))}`
      : '';
  const ratio =
    !isVirt && element.id_element > 0
      ? getSubElementCompletionRatioLocal(element)
      : { completedLeafSubElements: 0, totalLeafSubElements: 0 };
  const ratioSuffix =
    ratio.totalLeafSubElements > 0
      ? ` &nbsp;|&nbsp; <strong>Sous-éléments :</strong> ${ratio.completedLeafSubElements} / ${ratio.totalLeafSubElements} sous-éléments terminés`
      : '';

  return `
    <div class="print-section-card" style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; background: #fff;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 8px;">
        <div style="flex: 1; min-width: 0;">
          <div style="font-size: 11px; color: #64748b; font-weight: 700;">Élément #${element.id_element} • Date prévue : ${escapeHtml(formatDateFR(element.date_prevue) || '—')}${parentInfo}</div>
          <h3 style="margin: 3px 0 4px 0; font-size: 15px; color: ${pColor};">${escapeHtml(getFormattedElementTitleLocal(element) || '(Sans titre)')}</h3>
          <div style="font-size: 11.5px; color: #334155;">
            <strong>Statut :</strong> ${escapeHtml(element.statut || 'Active')} &nbsp;|&nbsp;
            <strong>Priorité :</strong> <span style="color: ${pColor}; font-weight: 700;">${escapeHtml(pMeta.label)}</span> &nbsp;|&nbsp;
            <strong>Période :</strong> ${escapeHtml(getElementRecurrenceLabelLocal(element, false))}${catsSuffix}${ratioSuffix}
          </div>
        </div>
        ${photoHtml}
      </div>
      <table class="print-table" style="width: 100%; border-collapse: collapse; margin-top: 6px;">
        <tbody>
          <tr>
            <th style="width: 24%; text-align: left;">Responsable</th>
            <td style="width: 26%;">${escapeHtml(formatPersonName(element.id_responsable))}</td>
            <th style="width: 24%; text-align: left;">Demandeur</th>
            <td style="width: 26%;">${element.id_demandeur ? escapeHtml(formatPersonName(element.id_demandeur)) : '—'}</td>
          </tr>
          <tr>
            <th style="text-align: left;">Exécutant</th>
            <td>${element.id_executant ? escapeHtml(formatPersonName(element.id_executant)) : '—'}</td>
            <th style="text-align: left;">Fournisseur</th>
            <td>${element.id_fournisseur ? escapeHtml(formatPersonName(element.id_fournisseur)) : '—'}</td>
          </tr>
          <tr>
            <th style="text-align: left;">Sous-traitant</th>
            <td colspan="3">${element.id_sous_traitant ? escapeHtml(formatPersonName(element.id_sous_traitant)) : '—'}</td>
          </tr>
          <tr>
            <th style="text-align: left;">Durée prévue</th>
            <td>${Number(element.duree_prevue) || 0} min</td>
            <th style="text-align: left;">Durée réelle</th>
            <td>${Number(element.duree_reelle) || 0} min</td>
          </tr>
          <tr>
            <th style="text-align: left;">Description</th>
            <td colspan="3">${element.desc ? escapeHtml(element.desc) : '<em style="color:#94a3b8;">Aucune description</em>'}</td>
          </tr>
          <tr>
            <th style="text-align: left;">Notes</th>
            <td colspan="3">${element.notes ? escapeHtml(element.notes) : '<em style="color:#94a3b8;">Aucune note</em>'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

export function generateElementFichePrintHtml(element: AgendaElement): string {
  const todayStr = getTodayISO();
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
      ${buildPrintHeaderBlock(`Fiche détaillée — Élément #${element.id_element}`)}
      ${generateElementFicheInnerHtml(element, todayStr)}
    </div>
  `;
}

export function generatePersonFicheInnerHtml(person: Personne): string {
  const fullName =
    `${person.prenom || ''} ${person.nom || ''}`.trim() || `Acteur #${person.id_personne}`;
  const initials =
    `${(person.prenom || '').charAt(0)}${(person.nom || '').charAt(0)}`.toUpperCase() || '#';
  const primaryPhoto = getPrimaryPhotoFromMediasLocal(person.medias, person.photo);
  const photoHtml = primaryPhoto
    ? `<img src="${escapeHtml(primaryPhoto)}" alt="${escapeHtml(fullName)}" style="width: 72px; height: 72px; border-radius: 50%; object-fit: cover; border: 1px solid #cbd5e1;" />`
    : `<div style="width: 72px; height: 72px; border-radius: 50%; background: #e2e8f0; color: #334155; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 20px;">${escapeHtml(initials)}</div>`;
  const assignedCount = AppState.elements.filter(
    (t) =>
      !t.isTrash &&
      getElementStatusCode(t) !== 'supprime' &&
      (t.id_responsable === person.id_personne ||
        t.id_demandeur === person.id_personne ||
        t.id_executant === person.id_personne ||
        t.id_fournisseur === person.id_personne ||
        t.id_sous_traitant === person.id_personne)
  ).length;
  return `
    <div class="print-section-card" style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; background: #fff;">
      <div style="display: flex; align-items: center; gap: 14px;">
        ${photoHtml}
        <div style="flex: 1;">
          <div style="font-size: 11px; color: #64748b; font-weight: 700;">Acteur #${person.id_personne}</div>
          <h3 style="margin: 2px 0 4px 0; font-size: 15px; color: #0f172a;">${escapeHtml(fullName)}</h3>
          <div style="font-size: 11.5px; color: #334155;">
            <strong>Rôle :</strong> ${escapeHtml(person.role || 'Responsable')} &nbsp;|&nbsp;
            <strong>Entreprise / Service :</strong> ${escapeHtml(person.entreprise || '—')} &nbsp;|&nbsp;
            <strong>Éléments associés :</strong> ${assignedCount}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generatePersonFichePrintHtml(person: Personne): string {
  const fullName =
    `${person.prenom || ''} ${person.nom || ''}`.trim() || `Acteur #${person.id_personne}`;
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
      ${buildPrintHeaderBlock(`Fiche acteur — ${fullName}`)}
      ${generatePersonFicheInnerHtml(person)}
    </div>
  `;
}

export function generateParametresFicheInnerHtml(
  params?: (Parametres & Record<string, any>) | null
): string {
  const groups = buildParamsSectionGroups(params);
  const sectionsRowsHtml = groups
    .map(
      (grp) => `
      <tr style="background: #f1f5f9;">
        <th colspan="2" style="text-align: left; font-size: 11px; color: #1e293b; padding: 6px 8px;">${escapeHtml(grp.sectionTitle)}</th>
      </tr>
      ${grp.rows
        .map(
          ([label, val]) =>
            `<tr><th style="width: 38%; text-align: left;">${escapeHtml(label)}</th><td>${escapeHtml(val)}</td></tr>`
        )
        .join('')}
    `
    )
    .join('');

  return `
    <div class="print-section-card">
      <h3 style="margin: 0 0 8px 0; font-size: 14px; color: #0f172a;">⚙️ Paramètres complets de l'agenda (6 sections thématiques)</h3>
      <table class="print-table" style="width: 100%; border-collapse: collapse;">
        <tbody>
          ${sectionsRowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

export function generateParametresFichePrintHtml(
  params?: (Parametres & Record<string, any>) | null
): string {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
      ${buildPrintHeaderBlock('Fiche récapitulative des paramètres')}
      ${generateParametresFicheInnerHtml(params)}
    </div>
  `;
}

export function generateBulkPrintDocumentHtml(startDate: string, endDate: string): string {
  const todayStr = getTodayISO();
  const startFR = formatDateFR(startDate);
  const endFR = formatDateFR(endDate);
  const filteredElements = sortPrintElements(
    filterElementsByDateRange(AppState.elements, startDate, endDate)
  );
  const personsHtml =
    AppState.personnes.length === 0
      ? '<p style="color:#64748b; font-size: 11px;">Aucune personne enregistrée.</p>'
      : AppState.personnes.map((p) => generatePersonFicheInnerHtml(p)).join('');
  const elementsHtml =
    filteredElements.length === 0
      ? `<p style="color:#64748b; font-size: 11.5px; padding: 10px; border: 1px dashed #cbd5e1; border-radius: 6px;">Aucun élément planifié entre le ${escapeHtml(startFR)} et le ${escapeHtml(endFR)}.</p>`
      : filteredElements.map((t) => generateElementFicheInnerHtml(t, todayStr)).join('');

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
      ${buildPrintHeaderBlock(`Impression groupée consolidée (${startFR} → ${endFR})`)}
      ${generateParametresFicheInnerHtml(AppState.parametres)}
      <div class="print-page-break" style="margin-top: 16px;">
        <h3 style="margin: 0 0 8px 0; font-size: 14px; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px;">👥 Annuaire complet (${AppState.personnes.length} personne(s))</h3>
        ${personsHtml}
      </div>
      <div class="print-page-break" style="margin-top: 16px;">
        <h3 style="margin: 0 0 8px 0; font-size: 14px; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px;">📝 Fiches des éléments du ${escapeHtml(startFR)} au ${escapeHtml(endFR)} (${filteredElements.length} élément(s))</h3>
        ${elementsHtml}
      </div>
    </div>
  `;
}

export function generateFullPrintHtmlPage(contentHtml: string): string {
  const lt = String.fromCharCode(60);
  const openScriptTag = [60, 115, 99, 114, 105, 112, 116, 62].map((c) => String.fromCharCode(c)).join('');
  const closeScriptTag = [60, 47, 115, 99, 114, 105, 112, 116, 62].map((c) => String.fromCharCode(c)).join('');
  const openHtml = `${lt}!DOCTYPE html>\n${lt}html lang="fr">\n${lt}head>\n  ${lt}meta charset="UTF-8">\n  ${lt}title>Impression - Mes Agendas Autonomes${lt}/title>`;
  const closeHeadOpenBody = `${lt}/head>\n${lt}body>`;
  const scriptSnippet = `${openScriptTag}\n    window.onload = function() {\n      setTimeout(function() { window.print(); }, 250);\n    };\n  ${closeScriptTag}`;
  const closeBodyHtml = `${lt}/body>\n${lt}/html>`;
  return `${openHtml}
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; margin: 0; padding: 15px; color: #0f172a; background: #fff; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #94a3b8; padding: 5px 8px; font-size: 10pt; }
    th { background: #f1f5f9; }
    .print-section-card { break-inside: avoid; page-break-inside: avoid; margin-bottom: 12px; }
    .print-page-break { page-break-before: always; break-before: page; }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
${closeHeadOpenBody}
  <div class="no-print" style="margin-bottom: 15px; padding: 10px; background: #e2e8f0; border-radius: 4px; display: flex; gap: 10px; align-items: center;">
    <button onclick="window.print()" title="Imprimer cette page" aria-label="Imprimer cette page" style="padding: 6px 14px; font-size: 13px; font-weight: bold; cursor: pointer; background: #2563eb; color: #fff; border: none; border-radius: 4px;">🖨️</button>
    <span style="font-size: 12px; color: #475569;">Pour enregistrer en PDF, choisissez "Enregistrer au format PDF" dans la boîte de dialogue d'impression.</span>
  </div>
  ${contentHtml}
  ${scriptSnippet}
${closeBodyHtml}`;
}

export function openPrintPreviewWithHtml(
  docHtml: string,
  modalTitle = "🖨️ Document d'impression / Export PDF",
  pdfSpec: any = null,
  opts: { skipNativePrint?: boolean } = {}
): void {
  lastPrintDocumentHtml = docHtml;
  lastPrintPdfSpec = pdfSpec;
  const cb = getUiCoreCallbacks();
  if (typeof document !== 'undefined') {
    const titleEl = document.getElementById('modal-print-preview-title');
    if (titleEl) titleEl.textContent = modalTitle;
    const previewEl = document.getElementById('print-preview-content');
    if (previewEl) {
      previewEl.innerHTML = docHtml;
    }
  }
  cb.openModal?.('modal-print-preview');
  if (!opts || !opts.skipNativePrint) {
    try {
      window.print();
    } catch (err) {
      console.warn('Impression native iframe bloquée ou ignorée :', err);
    }
  }
}

export function printCurrentView(): void {
  const cb = getUiCoreCallbacks();
  cb.closeModal?.('modal-main-menu');
  openPrintPreviewWithHtml(
    generatePrintDocumentHtml(),
    "🖨️ Document d'impression / Export PDF",
    buildCurrentViewPdfSpec()
  );
}

export function openPrintPreviewInNewTab(): void {
  if (typeof document === 'undefined') return;
  const printDoc = lastPrintDocumentHtml || generatePrintDocumentHtml();
  const fullHtml = generateFullPrintHtmlPage(printDoc);
  const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  showToast('Document ouvert dans un nouvel onglet pour impression.', 'success');
}

export function downloadPrintPreviewHtml(): void {
  if (typeof document === 'undefined') return;
  const printDoc = lastPrintDocumentHtml || generatePrintDocumentHtml();
  const fullHtml = generateFullPrintHtmlPage(printDoc);
  const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `impression_${(AppState.parametres.liste_nom || 'agenda').toLowerCase()}_${getTodayISO()}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  showToast("Fichier HTML d'impression téléchargé.", 'success');
}

/* ==========================================================================
   MODULE AVANCÉ D'IMPORT / EXPORT TABLEURS (.xlsx, .xls, .csv UTF-8 BOM)
   ========================================================================== */
let activeSpreadsheetTab: 'import' | 'export' = 'import';
let pendingExcelInspection: any = null;
let pendingExcelMapping: Record<
  string,
  SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE
> = {};
let pendingMissingFieldRules: Partial<
  Record<SpreadsheetTargetFieldKey, MissingFieldAssignmentRule>
> = {};
let pendingPeriodicityOverridesText: Record<string, string> = {};
let pendingPeriodicityFallbackText = '';
let selectedExportFields: Set<SpreadsheetTargetFieldKey> = new Set(
  SPREADSHEET_TARGET_FIELDS.map((f) => f.key)
);

const ESSENTIAL_EXPORT_FIELDS: readonly SpreadsheetTargetFieldKey[] = [
  'titre_element',
  'date_prevue',
  'priorite',
  'statut',
  'categories',
  'periodicite',
  'parent_label',
];

function normalizeSpreadsheetLookupKey(raw: string): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function readUiDateOrderPreference(): SpreadsheetDateOrderPreference {
  if (typeof document === 'undefined') return 'auto_dmy';
  const sel = document.getElementById('excel-import-date-order') as HTMLSelectElement | null;
  const val = String(sel?.value || 'AUTO').toUpperCase();
  if (val === 'DMY') return 'dmy';
  if (val === 'MDY') return 'mdy';
  return 'auto_dmy';
}

function writeUiDateOrderPreference(pref: SpreadsheetDateOrderPreference): void {
  if (typeof document === 'undefined') return;
  const sel = document.getElementById('excel-import-date-order') as HTMLSelectElement | null;
  if (!sel) return;
  sel.value = pref === 'dmy' ? 'DMY' : pref === 'mdy' ? 'MDY' : 'AUTO';
}

function parseOverrideInputToRule(rawText: string): UnrecognizedPeriodicityOverride | undefined {
  const clean = String(rawText || '').trim();
  if (!clean) return undefined;
  const parsed = parseSpreadsheetPeriodicityText(clean);
  if (!parsed.recognized) return undefined;
  if (parsed.isRecurring && parsed.unit !== 'aucune') {
    return {
      mode: 'custom',
      unit: parsed.unit,
      frequency: parsed.frequency,
      interval: parsed.interval,
    };
  }
  return { mode: 'ponctuel' };
}

function buildPeriodicityOverridesMap(): Record<string, UnrecognizedPeriodicityOverride> {
  const out: Record<string, UnrecognizedPeriodicityOverride> = {};
  for (const [normKey, text] of Object.entries(pendingPeriodicityOverridesText)) {
    const rule = parseOverrideInputToRule(text);
    if (rule) {
      out[normKey] = rule;
    }
  }
  return out;
}

function buildDefaultSpreadsheetExportFilename(format: 'xlsx' | 'csv' | 'xls'): string {
  return buildTimestampedReadableExportFilename({
    agendaName: AppState.parametres?.liste_nom || 'agenda',
    extension: format,
  });
}

function switchSpreadsheetModalTab(tab: 'import' | 'export'): void {
  activeSpreadsheetTab = tab;
  if (typeof document === 'undefined') return;
  const btnImp = document.getElementById('btn-spreadsheet-tab-import');
  const btnExp = document.getElementById('btn-spreadsheet-tab-export');
  const paneImp = document.getElementById('spreadsheet-import-pane');
  const paneExp = document.getElementById('spreadsheet-export-pane');
  const confirmImp = document.getElementById('btn-confirm-excel-import');
  const confirmExp = document.getElementById('btn-confirm-spreadsheet-export');

  const isImport = tab === 'import';
  btnImp?.classList.toggle('is-active', isImport);
  btnImp?.setAttribute('aria-selected', isImport ? 'true' : 'false');
  btnExp?.classList.toggle('is-active', !isImport);
  btnExp?.setAttribute('aria-selected', !isImport ? 'true' : 'false');

  if (paneImp) paneImp.style.display = isImport ? '' : 'none';
  if (paneExp) paneExp.style.display = !isImport ? '' : 'none';
  if (confirmImp) confirmImp.style.display = isImport ? '' : 'none';
  if (confirmExp) confirmExp.style.display = !isImport ? '' : 'none';
}

function renderSpreadsheetProfilesSelect(selectedId = ''): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const win = window as any;
  const sel = document.getElementById('excel-mapping-profile-select') as HTMLSelectElement | null;
  if (!sel) return;
  const profiles: SpreadsheetMappingProfile[] = win.ExcelSync?.loadMappingProfiles?.() || [];
  sel.innerHTML =
    '<option value="">— Profils enregistrés (aucun sélectionné) —</option>' +
    profiles
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`
      )
      .join('');
}

function renderSpreadsheetExportFieldsGrid(): void {
  if (typeof document === 'undefined') return;
  const grids = [
    document.getElementById('spreadsheet-export-fields-grid'),
    document.getElementById('gsheet-export-fields-grid'),
  ].filter((el): el is HTMLElement => Boolean(el));
  if (grids.length === 0) return;

  const html = SPREADSHEET_TARGET_FIELDS.map((def) => {
    const checked = selectedExportFields.has(def.key);
    const normHeader = def.defaultExportHeader.trim().toLowerCase();
    const normLabel = def.label.trim().toLowerCase();
    const showHint =
      normLabel !== normHeader && !normLabel.startsWith(normHeader + ' (') && !normLabel.startsWith(normHeader + '(');
    return `
      <label class="spreadsheet-export-col-item">
        <input type="checkbox" class="spreadsheet-export-col-cb" data-export-field="${escapeHtml(def.key)}" ${checked ? 'checked' : ''} />
        <span><strong>${escapeHtml(def.defaultExportHeader)}</strong>${showHint ? ` <small style="color: var(--color-text-muted);">(${escapeHtml(def.label)})</small>` : ''}</span>
      </label>
    `;
  }).join('');

  for (const grid of grids) {
    grid.innerHTML = html;
    grid.querySelectorAll<HTMLInputElement>('.spreadsheet-export-col-cb').forEach((cbEl) => {
      cbEl.addEventListener('change', () => {
        const fKey = cbEl.dataset.exportField as SpreadsheetTargetFieldKey | undefined;
        if (!fKey) return;
        if (cbEl.checked) {
          selectedExportFields.add(fKey);
        } else {
          selectedExportFields.delete(fKey);
        }
        renderSpreadsheetExportFieldsGrid();
      });
    });
  }
}

function syncExportFilenameWithFormat(): void {
  if (typeof document === 'undefined') return;
  const formatRadio = document.querySelector<HTMLInputElement>(
    'input[name="spreadsheet-export-format"]:checked'
  );
  const format =
    formatRadio?.value === 'csv' ? 'csv' : formatRadio?.value === 'xls' ? 'xls' : 'xlsx';
  const fnInput = document.getElementById('spreadsheet-export-filename') as HTMLInputElement | null;
  if (!fnInput) return;
  const current = fnInput.value.trim();
  if (!current) {
    fnInput.value = buildDefaultSpreadsheetExportFilename(format);
  } else {
    fnInput.value = current.replace(/\.(xlsx|xls|csv)$/i, '') + `.${format}`;
  }
}

export function exportCurrentAgendaToXlsx(): void {
  openExcelImportModal('export');
}

export function getSelectedExcelSheet(): any {
  if (!pendingExcelInspection || typeof document === 'undefined') return null;
  const sel = document.getElementById('excel-import-sheet-select') as HTMLSelectElement | null;
  const sheetName = sel?.value || pendingExcelInspection.defaultSheet;
  return (
    pendingExcelInspection.sheets.find((s: any) => s.name === sheetName) ||
    pendingExcelInspection.sheets[0] ||
    null
  );
}

function mergeSheetLevelRefTables(base: AgendaReferenceTables): AgendaReferenceTables {
  const cloned = cloneReferenceTables(base);
  const extra = pendingExcelInspection?.importedRefTables as Partial<AgendaReferenceTables> | undefined;
  if (!extra) return cloned;
  if (Array.isArray(extra.priorites) && extra.priorites.length > 0) {
    cloned.priorites = mergeTwoRefTableLists(extra.priorites, cloned.priorites, 'priorites').merged;
  }
  if (Array.isArray(extra.statuts) && extra.statuts.length > 0) {
    cloned.statuts = mergeTwoRefTableLists(extra.statuts, cloned.statuts, 'statuts').merged;
  }
  if (Array.isArray(extra.categories) && extra.categories.length > 0) {
    cloned.categories = mergeTwoRefTableLists(extra.categories, cloned.categories, 'categories').merged;
  }
  return cloned;
}

function renderMissingFieldRulesList(): void {
  if (typeof document === 'undefined') return;
  const listEl = document.getElementById('excel-missing-defaults-list');
  if (!listEl) return;

  const entries = Object.entries(pendingMissingFieldRules).filter(
    ([, rule]) => rule && rule.mode !== 'none'
  ) as Array<[SpreadsheetTargetFieldKey, MissingFieldAssignmentRule]>;

  if (entries.length === 0) {
    listEl.innerHTML =
      '<div style="font-size: 11.5px; color: var(--color-text-muted); font-style: italic;">Aucune règle active — les champs non mappés recevront leurs valeurs standard (Priorité Normale, Statut Active, Ponctuel).</div>';
    return;
  }

  listEl.innerHTML = entries
    .map(([fieldKey, rule]) => {
      const fieldOptions = SPREADSHEET_TARGET_FIELDS.map(
        (f) =>
          `<option value="${escapeHtml(f.key)}" ${f.key === fieldKey ? 'selected' : ''}>${escapeHtml(f.label)}</option>`
      ).join('');

      let paramControls = '';
      if (rule.mode === 'fixed') {
        paramControls = `<input type="text" class="form-input rule-fixed-input" data-rule-field="${escapeHtml(fieldKey)}" value="${escapeHtml(rule.fixedValue || '')}" placeholder="Valeur fixe (ex. Urgent, Projet A…)" style="min-width: 170px; flex: 1 1 170px;" />`;
      } else if (rule.mode === 'increment') {
        paramControls = `
          <input type="text" class="form-input rule-inc-prefix" data-rule-field="${escapeHtml(fieldKey)}" value="${escapeHtml(rule.incrementPrefix ?? 'Élément ')}" placeholder="Préfixe" style="max-width: 130px;" />
          <input type="number" class="form-input rule-inc-start" data-rule-field="${escapeHtml(fieldKey)}" value="${Number(rule.incrementStart ?? 1)}" min="0" step="1" style="max-width: 85px;" title="Numéro de départ" />
        `;
      } else if (rule.mode === 'concat') {
        paramControls = `<input type="text" class="form-input rule-concat-tpl" data-rule-field="${escapeHtml(fieldKey)}" value="${escapeHtml(rule.concatTemplate || '')}" placeholder="Modèle ex. : {Colonne A} - {Colonne B}" style="min-width: 210px; flex: 1 1 210px;" />`;
      } else {
        paramControls = `<span style="font-size: 11.5px; color: var(--color-text-muted); font-variant-numeric: tabular-nums;">= ${escapeHtml(getTodayISO())}</span>`;
      }

      return `
        <div class="spreadsheet-default-rule-row" data-rule-row="${escapeHtml(fieldKey)}">
          <select class="form-select rule-target-select" data-prev-field="${escapeHtml(fieldKey)}" style="max-width: 210px;">
            ${fieldOptions}
          </select>
          <select class="form-select rule-mode-select" data-rule-field="${escapeHtml(fieldKey)}" style="max-width: 185px;">
            <option value="fixed" ${rule.mode === 'fixed' ? 'selected' : ''}>Valeur fixe</option>
            <option value="today" ${rule.mode === 'today' ? 'selected' : ''}>Date du jour</option>
            <option value="increment" ${rule.mode === 'increment' ? 'selected' : ''}>Compteur incrémental</option>
            <option value="concat" ${rule.mode === 'concat' ? 'selected' : ''}>Concaténation {Col}</option>
          </select>
          ${paramControls}
          <button type="button" class="btn btn-secondary btn-sm rule-remove-btn" data-rule-field="${escapeHtml(fieldKey)}" title="Supprimer cette règle" aria-label="Supprimer cette règle">✕</button>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll<HTMLSelectElement>('.rule-target-select').forEach((sel) => {
    sel.addEventListener('change', () => {
      const prevField = sel.dataset.prevField as SpreadsheetTargetFieldKey | undefined;
      const nextField = sel.value as SpreadsheetTargetFieldKey;
      if (!prevField || !nextField || prevField === nextField) return;
      const existingRule = pendingMissingFieldRules[prevField];
      delete pendingMissingFieldRules[prevField];
      if (existingRule) {
        pendingMissingFieldRules[nextField] = existingRule;
      }
      renderMissingFieldRulesList();
      renderSpreadsheetLivePreview();
    });
  });

  listEl.querySelectorAll<HTMLSelectElement>('.rule-mode-select').forEach((sel) => {
    sel.addEventListener('change', () => {
      const fKey = sel.dataset.ruleField as SpreadsheetTargetFieldKey | undefined;
      if (!fKey) return;
      const nextMode = sel.value as MissingFieldRuleMode;
      const prev = pendingMissingFieldRules[fKey] || { mode: 'fixed' };
      pendingMissingFieldRules[fKey] = {
        ...prev,
        mode: nextMode,
        incrementPrefix: prev.incrementPrefix ?? 'Élément ',
        incrementStart: prev.incrementStart ?? 1,
      };
      renderMissingFieldRulesList();
      renderSpreadsheetLivePreview();
    });
  });

  listEl.querySelectorAll<HTMLInputElement>('.rule-fixed-input').forEach((inp) => {
    inp.addEventListener('input', () => {
      const fKey = inp.dataset.ruleField as SpreadsheetTargetFieldKey | undefined;
      if (!fKey || !pendingMissingFieldRules[fKey]) return;
      pendingMissingFieldRules[fKey] = {
        ...pendingMissingFieldRules[fKey]!,
        fixedValue: inp.value,
      };
      renderSpreadsheetLivePreview();
    });
  });

  listEl.querySelectorAll<HTMLInputElement>('.rule-inc-prefix').forEach((inp) => {
    inp.addEventListener('input', () => {
      const fKey = inp.dataset.ruleField as SpreadsheetTargetFieldKey | undefined;
      if (!fKey || !pendingMissingFieldRules[fKey]) return;
      pendingMissingFieldRules[fKey] = {
        ...pendingMissingFieldRules[fKey]!,
        incrementPrefix: inp.value,
      };
      renderSpreadsheetLivePreview();
    });
  });

  listEl.querySelectorAll<HTMLInputElement>('.rule-inc-start').forEach((inp) => {
    inp.addEventListener('input', () => {
      const fKey = inp.dataset.ruleField as SpreadsheetTargetFieldKey | undefined;
      if (!fKey || !pendingMissingFieldRules[fKey]) return;
      pendingMissingFieldRules[fKey] = {
        ...pendingMissingFieldRules[fKey]!,
        incrementStart: Math.max(0, Math.trunc(Number(inp.value) || 0)),
      };
      renderSpreadsheetLivePreview();
    });
  });

  listEl.querySelectorAll<HTMLInputElement>('.rule-concat-tpl').forEach((inp) => {
    inp.addEventListener('input', () => {
      const fKey = inp.dataset.ruleField as SpreadsheetTargetFieldKey | undefined;
      if (!fKey || !pendingMissingFieldRules[fKey]) return;
      pendingMissingFieldRules[fKey] = {
        ...pendingMissingFieldRules[fKey]!,
        concatTemplate: inp.value,
      };
      renderSpreadsheetLivePreview();
    });
  });

  listEl.querySelectorAll<HTMLButtonElement>('.rule-remove-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fKey = btn.dataset.ruleField as SpreadsheetTargetFieldKey | undefined;
      if (!fKey) return;
      delete pendingMissingFieldRules[fKey];
      renderMissingFieldRulesList();
      renderSpreadsheetLivePreview();
    });
  });
}

function renderPeriodicityOverridesBox(rawUnrecognizedList: readonly string[]): void {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('excel-periodicity-overrides-box');
  const listEl = document.getElementById('excel-periodicity-overrides-list');
  if (!box || !listEl) return;

  if (rawUnrecognizedList.length === 0) {
    box.style.display = 'none';
    listEl.innerHTML = '';
    return;
  }

  box.style.display = '';
  listEl.innerHTML = rawUnrecognizedList
    .map((rawExpr) => {
      const normKey = normalizeSpreadsheetLookupKey(rawExpr);
      const currentText = pendingPeriodicityOverridesText[normKey] || '';
      const parsed = currentText.trim() ? parseSpreadsheetPeriodicityText(currentText) : null;
      const statusHtml = parsed
        ? parsed.recognized
          ? `<span class="spreadsheet-badge is-ok">✓ ${escapeHtml(parsed.normalizedLabel)}</span>`
          : `<span class="spreadsheet-badge is-warn">⚠ Expression non reconnue</span>`
        : `<span class="spreadsheet-badge is-warn">À préciser (sinon Ponctuel)</span>`;

      return `
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <code style="font-size: 11.5px; padding: 3px 6px; border-radius: 4px; background: var(--color-bg); border: 1px solid var(--color-border); min-width: 140px;">${escapeHtml(rawExpr)}</code>
          <span style="color: var(--color-text-muted); font-size: 12px;">→</span>
          <input type="text" class="form-input excel-per-override-input" data-raw-per-key="${escapeHtml(normKey)}" value="${escapeHtml(currentText)}" placeholder="Ex. : 2 fois par semaine, mensuel, ponctuel…" style="max-width: 260px; flex: 1 1 200px;" />
          <span class="excel-per-override-status" data-status-per-key="${escapeHtml(normKey)}">${statusHtml}</span>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll<HTMLInputElement>('.excel-per-override-input').forEach((inp) => {
    inp.addEventListener('input', () => {
      const normKey = inp.dataset.rawPerKey;
      if (!normKey) return;
      pendingPeriodicityOverridesText[normKey] = inp.value;
      const statusSpan = listEl.querySelector<HTMLElement>(
        `[data-status-per-key="${CSS.escape(normKey)}"]`
      );
      if (statusSpan) {
        const trimmed = inp.value.trim();
        if (!trimmed) {
          statusSpan.innerHTML = `<span class="spreadsheet-badge is-warn">À préciser (sinon Ponctuel)</span>`;
        } else {
          const parsed = parseSpreadsheetPeriodicityText(trimmed);
          statusSpan.innerHTML = parsed.recognized
            ? `<span class="spreadsheet-badge is-ok">✓ ${escapeHtml(parsed.normalizedLabel)}</span>`
            : `<span class="spreadsheet-badge is-warn">⚠ Expression non reconnue</span>`;
        }
      }
      renderSpreadsheetLivePreview(true);
    });
  });
}

function renderSpreadsheetLivePreview(skipOverridesBoxRebuild = false): void {
  if (typeof document === 'undefined') return;
  const sheet = getSelectedExcelSheet();
  const summaryEl = document.getElementById('excel-preview-alerts-summary');
  const thead = document.getElementById('excel-preview-thead');
  const tbody = document.getElementById('excel-preview-tbody');
  const confirmBtn = document.getElementById('btn-confirm-excel-import') as HTMLButtonElement | null;
  if (!thead || !tbody) return;

  if (!sheet || !Array.isArray(sheet.rows) || sheet.rows.length === 0) {
    thead.innerHTML = '';
    tbody.innerHTML =
      '<tr><td colspan="8" style="padding: 10px; text-align: center; color: var(--color-text-muted);">Aucune ligne de données à prévisualiser.</td></tr>';
    if (summaryEl) summaryEl.textContent = '';
    if (confirmBtn) confirmBtn.disabled = true;
    return;
  }

  const baseRefs = mergeSheetLevelRefTables(AppState.refTables);
  const dateOrder = readUiDateOrderPreference();

  // Passe 1 sans surcharges pour connaître toutes les expressions brutes non reconnues du fichier
  if (!skipOverridesBoxRebuild) {
    const rawScan = transformAdvancedSpreadsheetImport({
      rows: sheet.rows,
      columnToFieldMap: pendingExcelMapping,
      missingFieldRules: pendingMissingFieldRules,
      dateOrder,
      existingElements: AppState.elements,
      existingRefTables: baseRefs,
      existingPersonnes: AppState.personnes || [],
      todayIso: getTodayISO(),
      previewRowLimit: 10,
    });
    renderPeriodicityOverridesBox(rawScan.unrecognizedPeriodicities);
  }

  const overridesMap = buildPeriodicityOverridesMap();
  const fallbackRule = parseOverrideInputToRule(pendingPeriodicityFallbackText);

  const previewResult = transformAdvancedSpreadsheetImport({
    rows: sheet.rows,
    columnToFieldMap: pendingExcelMapping,
    missingFieldRules: pendingMissingFieldRules,
    dateOrder,
    existingElements: AppState.elements,
    existingRefTables: baseRefs,
    existingPersonnes: AppState.personnes || [],
    todayIso: getTodayISO(),
    periodicityOverrides: overridesMap,
    defaultFallbackPeriodicity: fallbackRule,
    previewRowLimit: 10,
  });

  if (summaryEl) {
    const parts: string[] = [`${previewResult.elements.length} élément(s) prêt(s)`];
    if (previewResult.createdForeignKeys.length > 0) {
      parts.push(`+${previewResult.createdForeignKeys.length} réf. à créer`);
    }
    if (previewResult.dateFormatErrorsCount > 0) {
      parts.push(`${previewResult.dateFormatErrorsCount} date(s) invalide(s)`);
    }
    if (previewResult.ambiguousDatesCount > 0) {
      parts.push(`${previewResult.ambiguousDatesCount} date(s) ambiguë(s)`);
    }
    if (previewResult.unrecognizedPeriodicities.length > 0) {
      parts.push(`${previewResult.unrecognizedPeriodicities.length} périodicité(s) en repli`);
    }
    summaryEl.textContent = parts.join(' · ');
  }

  thead.innerHTML = `
    <tr>
      <th>#</th>
      <th>Titre</th>
      <th>Date prévue</th>
      <th>Priorité</th>
      <th>Statut</th>
      <th>Catégories</th>
      <th>Périodicité</th>
      <th>Diagnostics &amp; Clés étrangères</th>
    </tr>
  `;

  tbody.innerHTML = previewResult.previewRows
    .map((row) => {
      const badgesHtml =
        row.badges.length === 0
          ? '<span class="spreadsheet-badge is-ok">Prêt</span>'
          : row.badges
              .map((b) => {
                const cls =
                  b.kind === 'fk_create' || b.kind === 'computed'
                    ? 'is-fk'
                    : b.kind === 'date_error'
                      ? 'is-err'
                      : 'is-warn';
                return `<span class="spreadsheet-badge ${cls}">${escapeHtml(b.label)}</span>`;
              })
              .join(' ');
      return `
        <tr>
          <td style="font-variant-numeric: tabular-nums; color: var(--color-text-muted);">${row.rowNumber}</td>
          <td style="font-weight: 600;">${escapeHtml(row.titre)}</td>
          <td style="font-variant-numeric: tabular-nums;">${escapeHtml(row.datePrevue)}</td>
          <td>${escapeHtml(row.prioriteLabel)}</td>
          <td>${escapeHtml(row.statutLabel)}</td>
          <td>${escapeHtml(row.categoriesLabel)}</td>
          <td>${escapeHtml(row.periodiciteLabel)}</td>
          <td style="display: flex; gap: 4px; flex-wrap: wrap;">${badgesHtml}</td>
        </tr>
      `;
    })
    .join('');

  const hasTitleSource =
    Object.values(pendingExcelMapping).includes('titre_element') ||
    Boolean(
      pendingMissingFieldRules.titre_element &&
        pendingMissingFieldRules.titre_element.mode !== 'none'
    );
  if (confirmBtn) {
    confirmBtn.disabled = previewResult.elements.length === 0 || !hasTitleSource;
  }
}

export function renderExcelMappingTable(): void {
  if (typeof document === 'undefined') return;
  const tbody = document.getElementById('excel-mapping-tbody');
  const rowCountEl = document.getElementById('excel-import-row-count');
  const techSummaryEl = document.getElementById('excel-import-tech-summary');
  const confirmBtn = document.getElementById('btn-confirm-excel-import') as HTMLButtonElement | null;
  const sheet = getSelectedExcelSheet();
  if (!tbody || !sheet) return;

  if (rowCountEl) {
    rowCountEl.textContent = `${sheet.rowCount} ligne(s) détectée(s)`;
  }

  if (techSummaryEl && pendingExcelInspection) {
    const mappedDateCol =
      Object.entries(pendingExcelMapping).find(([, f]) => f === 'date_prevue')?.[0] || null;
    const dateHint = detectDateOrderHintFromSample(sheet.rows || [], mappedDateCol);
    const infoParts: string[] = [];
    if (pendingExcelInspection.isCsv) {
      const delim =
        pendingExcelInspection.csvDelimiter === '\t'
          ? 'Tabulation'
          : pendingExcelInspection.csvDelimiter || ';';
      infoParts.push(
        `CSV · Encodage ${String(pendingExcelInspection.csvEncoding || 'utf-8').toUpperCase()} · Séparateur « ${delim} »`
      );
    } else {
      infoParts.push(`Classeur Excel · ${pendingExcelInspection.sheets.length} feuille(s)`);
    }
    if (dateHint.hasAmbiguousDates) {
      infoParts.push('Dates JJ/MM vs MM/JJ ambiguës détectées (ajustable ci-dessous)');
    }
    techSummaryEl.textContent = infoParts.join(' · ');
  }

  const firstRow = sheet.rows[0] || {};
  if (sheet.headers.length === 0 || sheet.rowCount === 0) {
    tbody.innerHTML =
      '<tr><td colspan="3" style="padding: 10px; text-align: center; color: #dc2626;">Cette feuille est vide ou ne contient aucune ligne exploitable.</td></tr>';
    if (confirmBtn) confirmBtn.disabled = true;
    renderSpreadsheetLivePreview();
    return;
  }

  tbody.innerHTML = sheet.headers
    .map((col: string) => {
      const rawSample = firstRow[col];
      const sample =
        rawSample !== undefined && rawSample !== ''
          ? String(rawSample).replace(/\r?\n/g, ' ↵ ').slice(0, 55)
          : '—';
      const currentTarget = pendingExcelMapping[col] || SPREADSHEET_IGNORE_COLUMN_VALUE;
      const optionsHtml =
        `<option value="${SPREADSHEET_IGNORE_COLUMN_VALUE}" ${currentTarget === SPREADSHEET_IGNORE_COLUMN_VALUE ? 'selected' : ''}>— Ignorer cette colonne —</option>` +
        SPREADSHEET_TARGET_FIELDS.map(
          (f) =>
            `<option value="${escapeHtml(f.key)}" ${currentTarget === f.key ? 'selected' : ''}>${escapeHtml(f.label)}${f.required ? ' *' : ''}</option>`
        ).join('');
      return `
        <tr style="border-bottom: 1px solid var(--color-border);">
          <td style="padding: 6px 8px; font-weight: 700;">${escapeHtml(col)}</td>
          <td style="padding: 6px 8px; color: var(--color-text-muted); max-width: 210px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(sample)}</td>
          <td style="padding: 6px 8px;">
            <select class="form-select excel-mapping-select" data-excel-col="${escapeHtml(col)}" style="width: 100% !important;">
              ${optionsHtml}
            </select>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll<HTMLSelectElement>('.excel-mapping-select').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      const target = e.target as HTMLSelectElement;
      const col = target.dataset.excelCol;
      if (col) {
        const nextVal =
          (target.value as SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE) ||
          SPREADSHEET_IGNORE_COLUMN_VALUE;
        if (nextVal !== SPREADSHEET_IGNORE_COLUMN_VALUE) {
          for (const otherCol of Object.keys(pendingExcelMapping)) {
            if (otherCol !== col && pendingExcelMapping[otherCol] === nextVal) {
              pendingExcelMapping[otherCol] = SPREADSHEET_IGNORE_COLUMN_VALUE;
            }
          }
        }
        pendingExcelMapping[col] = nextVal;
        if (nextVal === 'date_prevue' && readUiDateOrderPreference() === 'auto_dmy') {
          const hint = detectDateOrderHintFromSample(sheet.rows || [], col);
          if (hint.suggestedPreference === 'mdy') {
            writeUiDateOrderPreference('mdy');
          }
        }
        renderExcelMappingTable();
      }
    });
  });

  renderMissingFieldRulesList();
  renderSpreadsheetLivePreview();
}

function rebuildInspectedSheetsForHeadersToggle(hasHeaders: boolean): void {
  if (!pendingExcelInspection || !Array.isArray(pendingExcelInspection.sheets)) return;
  for (const s of pendingExcelInspection.sheets) {
    if (!Array.isArray(s.rawMatrix)) continue;
    const built = buildColumnsAndRowObjectsFromMatrix(s.rawMatrix, hasHeaders);
    s.headers = built.columns;
    s.rows = built.rows;
    s.rowCount = built.rows.length;
  }
  const active = getSelectedExcelSheet();
  if (active) {
    pendingExcelMapping = autoDetectAdvancedColumnMapping(active.headers);
  }
}

function applyProfileToUi(profile: SpreadsheetMappingProfile): void {
  const hasHeadersEl = document.getElementById('excel-import-has-headers') as HTMLInputElement | null;
  if (hasHeadersEl && hasHeadersEl.checked !== profile.hasHeaders) {
    hasHeadersEl.checked = profile.hasHeaders;
    rebuildInspectedSheetsForHeadersToggle(profile.hasHeaders);
  }
  writeUiDateOrderPreference(profile.dateOrder);

  pendingMissingFieldRules = {};
  for (const [k, rule] of Object.entries(profile.missingFieldRules || {})) {
    if (rule && rule.mode !== 'none') {
      pendingMissingFieldRules[k as SpreadsheetTargetFieldKey] = { ...rule };
    }
  }

  if (Array.isArray(profile.exportSelectedFields) && profile.exportSelectedFields.length > 0) {
    selectedExportFields = new Set(profile.exportSelectedFields);
    renderSpreadsheetExportFieldsGrid();
  }

  const sheet = getSelectedExcelSheet();
  if (sheet && Array.isArray(sheet.headers)) {
    const profileLower = new Map<
      string,
      SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE
    >();
    for (const [col, target] of Object.entries(profile.columnToFieldMap || {})) {
      profileLower.set(col.trim().toLowerCase(), target);
    }
    const autoMap = autoDetectAdvancedColumnMapping(sheet.headers);
    const nextMap: Record<
      string,
      SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE
    > = {};
    for (const col of sheet.headers) {
      const fromProf = profileLower.get(col.trim().toLowerCase());
      nextMap[col] = fromProf !== undefined ? fromProf : autoMap[col] || SPREADSHEET_IGNORE_COLUMN_VALUE;
    }
    pendingExcelMapping = nextMap;
    renderExcelMappingTable();
  } else {
    pendingExcelMapping = { ...profile.columnToFieldMap };
    renderMissingFieldRulesList();
  }
}

export function openExcelImportModal(initialTab: 'import' | 'export' = 'import'): void {
  pendingExcelInspection = null;
  pendingExcelMapping = {};
  pendingMissingFieldRules = {};
  pendingPeriodicityOverridesText = {};
  pendingPeriodicityFallbackText = '';

  const cb = getUiCoreCallbacks();
  if (typeof document !== 'undefined') {
    const fileEl = document.getElementById('excel-import-file-input') as HTMLInputElement | null;
    const panelEl = document.getElementById('excel-import-config-panel');
    const confirmBtn = document.getElementById('btn-confirm-excel-import') as HTMLButtonElement | null;
    const mergeRadio = document.querySelector<HTMLInputElement>(
      'input[name="excel-import-mode"][value="merge"]'
    );
    const hasHeadersEl = document.getElementById('excel-import-has-headers') as HTMLInputElement | null;
    const techSummaryEl = document.getElementById('excel-import-tech-summary');
    const rowCountEl = document.getElementById('excel-import-row-count');
    const fallbackEl = document.getElementById(
      'excel-periodicity-default-fallback'
    ) as HTMLInputElement | null;
    const profNameEl = document.getElementById(
      'excel-mapping-profile-name'
    ) as HTMLInputElement | null;
    const exportFnEl = document.getElementById(
      'spreadsheet-export-filename'
    ) as HTMLInputElement | null;

    if (fileEl) fileEl.value = '';
    if (panelEl) panelEl.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    if (mergeRadio) mergeRadio.checked = true;
    if (hasHeadersEl) hasHeadersEl.checked = true;
    writeUiDateOrderPreference('auto_dmy');
    if (techSummaryEl) techSummaryEl.textContent = '';
    if (rowCountEl) rowCountEl.textContent = '0 ligne(s)';
    if (fallbackEl) fallbackEl.value = '';
    if (profNameEl) profNameEl.value = '';
    if (exportFnEl) exportFnEl.value = '';

    renderSpreadsheetProfilesSelect('');
    renderSpreadsheetExportFieldsGrid();
    syncExportFilenameWithFormat();
    switchSpreadsheetModalTab(initialTab === 'export' ? 'export' : 'import');
  }
  cb.openModal?.('modal-excel-import');
}

let excelModalEventsBound = false;
export function bindExcelImportModalEvents(): void {
  if (excelModalEventsBound || typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  excelModalEventsBound = true;
  const win = window as any;

  // Onglets Import / Export
  document.getElementById('btn-spreadsheet-tab-import')?.addEventListener('click', () => {
    switchSpreadsheetModalTab('import');
  });
  document.getElementById('btn-spreadsheet-tab-export')?.addEventListener('click', () => {
    switchSpreadsheetModalTab('export');
    syncExportFilenameWithFormat();
  });

  // Lecture d'un fichier (.xlsx, .xls, .csv)
  document
    .getElementById('excel-import-file-input')
    ?.addEventListener('change', async (e: Event) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file || !win.ExcelSync) return;
      const hasHeadersEl = document.getElementById(
        'excel-import-has-headers'
      ) as HTMLInputElement | null;
      const hasHeaders = hasHeadersEl ? hasHeadersEl.checked : true;

      try {
        const inspected = await win.ExcelSync.inspectSpreadsheetFile(file, { hasHeaders });
        pendingExcelInspection = inspected;
        pendingPeriodicityOverridesText = {};
        pendingExcelMapping = {
          ...(inspected.advancedMapping || autoDetectAdvancedColumnMapping(inspected.sheets[0]?.headers || [])),
        };

        // Si un profil est déjà sélectionné, l'appliquer par-dessus
        const profSel = document.getElementById(
          'excel-mapping-profile-select'
        ) as HTMLSelectElement | null;
        if (profSel?.value) {
          const profs: SpreadsheetMappingProfile[] = win.ExcelSync.loadMappingProfiles?.() || [];
          const chosen = profs.find((p) => p.id === profSel.value);
          if (chosen) {
            applyProfileToUi(chosen);
          }
        } else {
          // Suggestion automatique de format de date si fichier anglo-saxon non ambigu
          const activeSheet =
            inspected.sheets.find((s: any) => s.name === inspected.defaultSheet) ||
            inspected.sheets[0];
          const dateCol =
            Object.entries(pendingExcelMapping).find(([, f]) => f === 'date_prevue')?.[0] || null;
          if (activeSheet && dateCol && readUiDateOrderPreference() === 'auto_dmy') {
            const hint = detectDateOrderHintFromSample(activeSheet.rows || [], dateCol);
            if (hint.suggestedPreference === 'mdy') {
              writeUiDateOrderPreference('mdy');
            }
          }
        }

        const sheetSelect = document.getElementById('excel-import-sheet-select');
        if (sheetSelect) {
          sheetSelect.innerHTML = inspected.sheets
            .map(
              (s: any) =>
                `<option value="${escapeHtml(s.name)}" ${s.name === inspected.defaultSheet ? 'selected' : ''}>${escapeHtml(s.name)} (${s.rowCount} lignes)</option>`
            )
            .join('');
        }
        const panel = document.getElementById('excel-import-config-panel');
        if (panel) panel.style.display = 'flex';
        renderExcelMappingTable();
      } catch (err: any) {
        showToast('Erreur lecture fichier tableur : ' + (err?.message || String(err)), 'danger');
      }
    });

  // Case "La 1ère ligne contient les en-têtes"
  document.getElementById('excel-import-has-headers')?.addEventListener('change', (e: Event) => {
    const checked = (e.target as HTMLInputElement).checked;
    if (!pendingExcelInspection) return;
    rebuildInspectedSheetsForHeadersToggle(checked);
    const sheetSelect = document.getElementById('excel-import-sheet-select');
    if (sheetSelect) {
      const currentVal = (sheetSelect as HTMLSelectElement).value;
      sheetSelect.innerHTML = pendingExcelInspection.sheets
        .map(
          (s: any) =>
            `<option value="${escapeHtml(s.name)}" ${s.name === currentVal ? 'selected' : ''}>${escapeHtml(s.name)} (${s.rowCount} lignes)</option>`
        )
        .join('');
    }
    renderExcelMappingTable();
  });

  // Changement du format des dates ambiguës
  document.getElementById('excel-import-date-order')?.addEventListener('change', () => {
    renderSpreadsheetLivePreview();
  });

  // Changement de feuille dans un classeur multi-onglets
  document.getElementById('excel-import-sheet-select')?.addEventListener('change', () => {
    const sheet = getSelectedExcelSheet();
    if (sheet) {
      pendingPeriodicityOverridesText = {};
      pendingExcelMapping = autoDetectAdvancedColumnMapping(sheet.headers || []);
      renderExcelMappingTable();
    }
  });

  // Gestion des profils de correspondance (Sous-module A)
  const loadSelectedProfileFromUi = (silentIfEmpty = false): void => {
    const profSel = document.getElementById(
      'excel-mapping-profile-select'
    ) as HTMLSelectElement | null;
    const profNameEl = document.getElementById(
      'excel-mapping-profile-name'
    ) as HTMLInputElement | null;
    const selectedId = profSel?.value || '';
    if (!selectedId) {
      if (profNameEl && silentIfEmpty) profNameEl.value = '';
      if (!silentIfEmpty) {
        showToast('Sélectionnez d’abord un profil enregistré à charger.', 'warning');
      }
      return;
    }
    const profiles: SpreadsheetMappingProfile[] = win.ExcelSync?.loadMappingProfiles?.() || [];
    const found = profiles.find((p) => p.id === selectedId);
    if (found) {
      if (profNameEl) profNameEl.value = found.name;
      applyProfileToUi(found);
      showToast(`Profil « ${found.name} » chargé et appliqué.`, 'info');
    }
  };

  document.getElementById('excel-mapping-profile-select')?.addEventListener('change', () => {
    loadSelectedProfileFromUi(true);
  });

  document.getElementById('btn-excel-profile-load')?.addEventListener('click', () => {
    loadSelectedProfileFromUi(false);
  });

  document.getElementById('btn-excel-profile-save')?.addEventListener('click', () => {
    if (!win.ExcelSync?.upsertSavedProfile) return;
    const profSel = document.getElementById(
      'excel-mapping-profile-select'
    ) as HTMLSelectElement | null;
    const profNameEl = document.getElementById(
      'excel-mapping-profile-name'
    ) as HTMLInputElement | null;
    const hasHeadersEl = document.getElementById(
      'excel-import-has-headers'
    ) as HTMLInputElement | null;
    const rawName = (profNameEl?.value || '').trim();
    if (!rawName) {
      showToast('Saisissez un nom de profil avant de l’enregistrer.', 'warning');
      profNameEl?.focus();
      return;
    }
    const { saved } = win.ExcelSync.upsertSavedProfile({
      id: profSel?.value || undefined,
      name: rawName,
      hasHeaders: hasHeadersEl ? hasHeadersEl.checked : true,
      dateOrder: readUiDateOrderPreference(),
      columnToFieldMap: { ...pendingExcelMapping },
      missingFieldRules: { ...pendingMissingFieldRules },
      exportSelectedFields: Array.from(selectedExportFields),
    });
    renderSpreadsheetProfilesSelect(saved.id);
    showToast(`Profil de correspondance « ${saved.name} » enregistré.`, 'success');
  });

  document.getElementById('btn-excel-profile-rename')?.addEventListener('click', () => {
    if (!win.ExcelSync?.renameSavedProfile) return;
    const profSel = document.getElementById(
      'excel-mapping-profile-select'
    ) as HTMLSelectElement | null;
    const profNameEl = document.getElementById(
      'excel-mapping-profile-name'
    ) as HTMLInputElement | null;
    const selectedId = profSel?.value || '';
    const newName = (profNameEl?.value || '').trim();
    if (!selectedId) {
      showToast('Sélectionnez d’abord un profil enregistré à renommer.', 'warning');
      return;
    }
    if (!newName) {
      showToast('Saisissez le nouveau nom du profil.', 'warning');
      profNameEl?.focus();
      return;
    }
    win.ExcelSync.renameSavedProfile(selectedId, newName);
    renderSpreadsheetProfilesSelect(selectedId);
    showToast(`Profil renommé en « ${newName} ».`, 'success');
  });

  document.getElementById('btn-excel-profile-delete')?.addEventListener('click', () => {
    if (!win.ExcelSync?.deleteSavedProfile) return;
    const profSel = document.getElementById(
      'excel-mapping-profile-select'
    ) as HTMLSelectElement | null;
    const profNameEl = document.getElementById(
      'excel-mapping-profile-name'
    ) as HTMLInputElement | null;
    const selectedId = profSel?.value || '';
    if (!selectedId) {
      showToast('Sélectionnez d’abord un profil à supprimer.', 'warning');
      return;
    }
    win.ExcelSync.deleteSavedProfile(selectedId);
    renderSpreadsheetProfilesSelect('');
    if (profNameEl) profNameEl.value = '';
    showToast('Profil de correspondance supprimé.', 'info');
  });

  // Import / Export JSON de profil de correspondance
  document.getElementById('btn-excel-save-mapping-json')?.addEventListener('click', () => {
    const profNameEl = document.getElementById(
      'excel-mapping-profile-name'
    ) as HTMLInputElement | null;
    const hasHeadersEl = document.getElementById(
      'excel-import-has-headers'
    ) as HTMLInputElement | null;
    const profilePayload: SpreadsheetMappingProfile = {
      id: 'exported_profile',
      name: (profNameEl?.value || '').trim() || 'Profil Tableur',
      updatedAtIso: new Date().toISOString(),
      hasHeaders: hasHeadersEl ? hasHeadersEl.checked : true,
      dateOrder: readUiDateOrderPreference(),
      columnToFieldMap: { ...pendingExcelMapping },
      missingFieldRules: { ...pendingMissingFieldRules },
      exportSelectedFields: Array.from(selectedExportFields),
    };
    const blob = new Blob([JSON.stringify(profilePayload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const cleanSlug =
      profilePayload.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_') || 'profil_mapping';
    const filename = `${cleanSlug}.json`;
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Profil JSON « ${filename} » téléchargé.`, 'success');
  });

  document.getElementById('btn-excel-load-mapping-json')?.addEventListener('click', () => {
    document.getElementById('excel-mapping-config-upload')?.click();
  });

  document
    .getElementById('excel-mapping-config-upload')
    ?.addEventListener('change', async (e: Event) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file || !win.ExcelSync) return;
      try {
        const text = await readSafCompatibleText(file);
        const parsedJson = JSON.parse(text);
        const normalizedList = normalizeMappingProfilesList(
          Array.isArray(parsedJson) ? parsedJson : [parsedJson]
        );
        if (normalizedList.length > 0) {
          const prof = normalizedList[0];
          const { saved } = win.ExcelSync.upsertSavedProfile(prof);
          renderSpreadsheetProfilesSelect(saved.id);
          const profNameEl = document.getElementById(
            'excel-mapping-profile-name'
          ) as HTMLInputElement | null;
          if (profNameEl) profNameEl.value = saved.name;
          applyProfileToUi(saved);
          showToast(`Profil JSON « ${saved.name} » importé et appliqué !`, 'success');
        } else {
          const loadedMap = win.ExcelSync.parseMappingConfigJson(text);
          pendingExcelMapping = { ...pendingExcelMapping, ...loadedMap };
          renderExcelMappingTable();
          showToast('Configuration de correspondance JSON chargée !', 'success');
        }
      } catch (err: any) {
        showToast(
          'Fichier de profil JSON invalide : ' + (err?.message || String(err)),
          'danger'
        );
      } finally {
        input.value = '';
      }
    });

  // Sous-module B : Ajout d'une règle pour champ manquant
  document.getElementById('btn-excel-add-missing-rule')?.addEventListener('click', () => {
    const mappedSet = new Set(Object.values(pendingExcelMapping));
    const candidate =
      SPREADSHEET_TARGET_FIELDS.find(
        (f) => !mappedSet.has(f.key) && !pendingMissingFieldRules[f.key]
      ) || SPREADSHEET_TARGET_FIELDS.find((f) => !pendingMissingFieldRules[f.key]);
    if (!candidate) {
      showToast('Tous les champs internes disposent déjà d’une règle.', 'info');
      return;
    }
    pendingMissingFieldRules[candidate.key] =
      candidate.key === 'date_prevue'
        ? { mode: 'today' }
        : candidate.key === 'titre_element'
          ? { mode: 'increment', incrementPrefix: 'Élément ', incrementStart: 1 }
          : { mode: 'fixed', fixedValue: '' };
    renderMissingFieldRulesList();
    renderSpreadsheetLivePreview();
  });

  // Sous-module D : Périodicité de repli par défaut
  document
    .getElementById('excel-periodicity-default-fallback')
    ?.addEventListener('input', (e: Event) => {
      pendingPeriodicityFallbackText = (e.target as HTMLInputElement).value;
      renderSpreadsheetLivePreview(true);
    });

  // Confirmation de l'importation avancée
  document.getElementById('btn-confirm-excel-import')?.addEventListener('click', async () => {
    const sheet = getSelectedExcelSheet();
    if (!sheet) return;
    const cb = getUiCoreCallbacks();

    const hasTitleSource =
      Object.values(pendingExcelMapping).includes('titre_element') ||
      Boolean(
        pendingMissingFieldRules.titre_element &&
          pendingMissingFieldRules.titre_element.mode !== 'none'
      );
    if (!hasTitleSource) {
      showToast(
        'Associez une colonne au champ « Titre de l’élément » ou ajoutez une règle calculée pour ce champ.',
        'warning'
      );
      return;
    }

    const modeRadio = document.querySelector<HTMLInputElement>(
      'input[name="excel-import-mode"]:checked'
    );
    const mode = modeRadio?.value === 'replace' ? 'replace' : 'merge';
    const existingActiveReal = (AppState.elements || []).filter(
      (t) => t && !t.isVirtualRecurrence && !t.isTrash && Number(t.id_element) > 0
    );
    const preservedTrash = (AppState.elements || []).filter((t) => t && t.isTrash);

    const baseRefs = mergeSheetLevelRefTables(AppState.refTables);
    const importRes = transformAdvancedSpreadsheetImport({
      rows: sheet.rows,
      columnToFieldMap: pendingExcelMapping,
      missingFieldRules: pendingMissingFieldRules,
      dateOrder: readUiDateOrderPreference(),
      existingElements: mode === 'replace' ? preservedTrash : AppState.elements,
      existingRefTables: baseRefs,
      existingPersonnes: AppState.personnes || [],
      todayIso: getTodayISO(),
      periodicityOverrides: buildPeriodicityOverridesMap(),
      defaultFallbackPeriodicity: parseOverrideInputToRule(pendingPeriodicityFallbackText),
      previewRowLimit: 10,
    });

    if (mode === 'replace' && win.OfflineDB?.recordDeletedElementIds) {
      const removedIds = existingActiveReal.map((t) => Number(t.id_element));
      if (removedIds.length > 0) {
        win.OfflineDB.recordDeletedElementIds(AppState.activeAgendaId, removedIds);
      }
    }

    AppState.refTables = importRes.refTables;
    AppState.personnes = importRes.personnes;
    if (mode === 'replace' && pendingExcelInspection?.importedParametres) {
      Object.assign(AppState.parametres, pendingExcelInspection.importedParametres);
      cb.applyDisplaySizesToDOM?.(
        AppState.parametres.menu_button_scale,
        AppState.parametres.checkbox_size,
        AppState.parametres.collapse_button_size,
        AppState.parametres.element_badge_button_scale
      );
    }
    const combinedElements =
      mode === 'replace'
        ? [...preservedTrash, ...importRes.elements]
        : [...existingActiveReal, ...preservedTrash, ...importRes.elements];
    AppState.elements = sortPrintElements(combinedElements);

    cb.refreshDynamicRefControls?.();
    void saveStateToStorage();
    cb.closeModal?.('modal-excel-import');
    cb.renderActiveView?.();

    const fkMsg =
      importRes.createdForeignKeys.length > 0
        ? ` (${importRes.createdForeignKeys.length} nouvelle(s) entrée(s) de référence créée(s))`
        : '';
    showToast(
      `${importRes.elements.length} élément(s) importé(s) (${mode === 'replace' ? 'Remplacement' : 'Fusion'})${fkMsg} !`,
      'success'
    );
  });

  // Volet Exportation lisible (Sous-modules B, C, D, E)
  document.getElementById('btn-spreadsheet-export-check-all')?.addEventListener('click', () => {
    selectedExportFields = new Set(SPREADSHEET_TARGET_FIELDS.map((f) => f.key));
    renderSpreadsheetExportFieldsGrid();
  });

  document
    .getElementById('btn-spreadsheet-export-uncheck-extra')
    ?.addEventListener('click', () => {
      selectedExportFields = new Set(ESSENTIAL_EXPORT_FIELDS);
      renderSpreadsheetExportFieldsGrid();
    });

  document
    .querySelectorAll<HTMLInputElement>('input[name="spreadsheet-export-format"]')
    .forEach((radio) => {
      radio.addEventListener('change', () => {
        syncExportFilenameWithFormat();
      });
    });

  document
    .getElementById('btn-confirm-spreadsheet-export')
    ?.addEventListener('click', async () => {
      if (!win.ExcelSync?.exportReadableSpreadsheetFile) return;
      if (selectedExportFields.size === 0) {
        showToast('Cochez au moins une colonne à exporter.', 'warning');
        return;
      }

      const formatRadio = document.querySelector<HTMLInputElement>(
        'input[name="spreadsheet-export-format"]:checked'
      );
      const format: 'xlsx' | 'csv' | 'xls' =
        formatRadio?.value === 'csv' ? 'csv' : formatRadio?.value === 'xls' ? 'xls' : 'xlsx';

      const destRadio = document.querySelector<HTMLInputElement>(
        'input[name="spreadsheet-export-dest"]:checked'
      );
      const dest: 'download' | 'server' | 'both' =
        destRadio?.value === 'server'
          ? 'server'
          : destRadio?.value === 'both'
            ? 'both'
            : 'download';

      // Capture synchrone du geste utilisateur AVANT tout await (W3C FSA / Google Drive virtuel Android SAF)
      if (dest === 'server' || dest === 'both') {
        void win.StandaloneStorage?.prepareFsaUserGestureIfActive?.({ forceManual: true });
      }

      const fnInput = document.getElementById(
        'spreadsheet-export-filename'
      ) as HTMLInputElement | null;
      const customFilename = (fnInput?.value || '').trim();
      const cb = getUiCoreCallbacks();

      let dirConnected = false;
      let connReasonCode = 'error';
      let connDiagTitle = 'Connexion au répertoire ou serveur requise';
      let connLeadMsg =
        "Aucun répertoire virtuel ni serveur n'est connecté pour enregistrer le fichier exporté.";
      let connErrMsg =
        'Aucun répertoire externe ou serveur connecté. Choisissez « Local uniquement » ou connectez un dossier synchronisé.';

      if (dest === 'server' || dest === 'both') {
        const connRes = await win.StandaloneStorage?.ensureExternalDirectoryOrServerConnected?.();
        dirConnected = Boolean(connRes?.connected);
        if (!dirConnected) {
          connReasonCode = connRes?.reasonCode || 'error';
          connDiagTitle = connRes?.diagnosticTitle || connDiagTitle;
          connLeadMsg = connRes?.leadMessage || connLeadMsg;
          connErrMsg = connRes?.errorMessage || connErrMsg;
          if (dest === 'server') {
            if (cb.openStartupStorageErrorModal) {
              cb.openStartupStorageErrorModal({
                reasonCode: connReasonCode,
                diagnosticTitle: connDiagTitle,
                leadMessage: connLeadMsg,
                diagnosticMessage: connErrMsg,
              });
            } else {
              showToast(connErrMsg, 'warning');
            }
            return;
          }
        }
      }

      const targetDirHandle =
        (dest === 'server' || dest === 'both') && dirConnected
          ? win.StandaloneStorage?.getActiveFsaDirectoryHandle?.() || null
          : null;
      const externalWriter =
        (dest === 'server' || dest === 'both') &&
        dirConnected &&
        typeof win.StandaloneStorage?.writeDirectExportFileToConnectedStorage === 'function'
          ? async (fname: string, payload: string | Uint8Array) => {
              await win.StandaloneStorage.writeDirectExportFileToConnectedStorage(fname, payload);
            }
          : null;

      try {
        const res = await win.ExcelSync.exportReadableSpreadsheetFile({
          agendaName: AppState.parametres?.liste_nom || 'agenda',
          format,
          elements: AppState.elements || [],
          refTables: AppState.refTables,
          personnes: AppState.personnes || [],
          selectedFields: SPREADSHEET_TARGET_FIELDS.filter((f) =>
            selectedExportFields.has(f.key)
          ).map((f) => f.key),
          csvDelimiter: ';',
          triggerBrowserDownload: dest === 'download' || dest === 'both',
          targetDirectoryHandle: targetDirHandle,
          externalWriter,
          customFilename,
        });

        cb.closeModal?.('modal-excel-import');

        if (dest === 'both' && !res.wroteToDirectory) {
          const remoteDetail = res.directoryWriteError || connErrMsg;
          if (cb.openStartupStorageErrorModal) {
            cb.openStartupStorageErrorModal({
              reasonCode: connReasonCode,
              diagnosticTitle: 'Copie locale réussie — Écriture distante non effectuée',
              leadMessage: `Le fichier « ${res.filename} » a bien été téléchargée sur votre appareil, mais l'écriture dans le répertoire virtuel / serveur n'a pas pu aboutir.`,
              diagnosticMessage: remoteDetail,
            });
          } else {
            showToast(
              `Fichier « ${res.filename} » téléchargé localement. Copie distante non écrite : ${remoteDetail}`,
              'warning'
            );
          }
        } else if (res.downloaded && res.wroteToDirectory) {
          showToast(
            `Fichier « ${res.filename} » exporté simultanément en local et dans le répertoire connecté !`,
            'success'
          );
        } else if (res.wroteToDirectory) {
          showToast(
            `Fichier « ${res.filename} » enregistré dans le répertoire connecté !`,
            'success'
          );
        } else {
          showToast(`Fichier « ${res.filename} » téléchargé avec succès !`, 'success');
        }
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        if (dest === 'server' && cb.openStartupStorageErrorModal) {
          cb.openStartupStorageErrorModal({
            reasonCode: 'error',
            diagnosticTitle: "Échec de l'export dans le répertoire connecté",
            leadMessage: "L'écriture directe du fichier dans le répertoire virtuel / serveur a échoué.",
            diagnosticMessage: errMsg,
          });
        } else {
          showToast('Erreur export tableur : ' + errMsg, 'danger');
        }
      }
    });
}

/* ==========================================================================
   CONNECTEUR HYBRIDE GOOGLE SHEETS (REST v4 OAuth2 + TABLEUR LOCAL AUTONOME)
   ========================================================================== */
let gsheetMode: 'import' | 'export' = 'import';
let pendingGsheetInspection: any = null;
let pendingGsheetMapping: Record<string, string> = {};

export function refreshRecentSheetsSelect(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const win = window as any;
  const sel = document.getElementById('gsheet-recent-select') as HTMLSelectElement | null;
  if (!sel || !win.GoogleSheetsSync) return;
  const recents: any[] = win.GoogleSheetsSync.getRecentSpreadsheets();
  sel.innerHTML =
    '<option value="">— Choisir un classeur récent —</option>' +
    recents
      .map(
        (r) =>
          `<option value="${escapeHtml(r.id)}">${escapeHtml(r.title)} (${escapeHtml(String(r.id).slice(0, 8))}…)</option>`
      )
      .join('');
}

export function updateGoogleSheetsAuthUI(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const win = window as any;
  const st = win.GoogleSheetsSync?.getAuthStatus?.() || {
    isFileProtocol: false,
    isConfigured: false,
    clientId: '',
    hasAccessToken: false,
    userEmail: '',
  };
  const isFileProto = Boolean(st.isFileProtocol || win.GoogleSheetsSync?.isFileProtocol?.());
  const loginBtn = document.getElementById('btn-gsheet-google-login');
  const signedInBox = document.getElementById('gsheet-signed-in-info');
  const emailEl = document.getElementById('gsheet-user-email');
  const clientIdInput = document.getElementById('gsheet-client-id-input') as HTMLInputElement | null;
  const oauthRow = document.getElementById('gsheet-oauth-config-row');
  const remoteBox = document.getElementById('gsheet-remote-controls-box');
  const authBox = document.getElementById('gsheet-auth-status-box');
  const bannerEl = document.getElementById('gsheet-file-protocol-banner');

  if (clientIdInput && st.clientId && !clientIdInput.value) {
    clientIdInput.value = st.clientId;
  }

  if (bannerEl) {
    bannerEl.innerHTML = isFileProto
      ? "⚡ <strong>Protocole local <code>file://</code> détecté :</strong> Bascule automatique vers l'import/export tableur local autonome (<code>.xlsx</code>, <code>.xls</code>, <code>.csv</code> UTF-8 avec BOM)."
      : '📄 Mode Tableur Hybride hors-ligne (<code>.xlsx</code>, <code>.xls</code>, <code>.csv</code> UTF-8 avec BOM — compatible Google Sheets &amp; <code>file://</code>)';
  }
  if (oauthRow) oauthRow.style.display = isFileProto ? 'none' : 'flex';
  if (remoteBox) remoteBox.style.display = isFileProto ? 'none' : 'flex';
  if (authBox) authBox.style.display = isFileProto ? 'none' : 'flex';

  if (st.hasAccessToken) {
    if (loginBtn) loginBtn.style.display = 'none';
    if (signedInBox) signedInBox.style.display = 'flex';
    if (emailEl) emailEl.textContent = st.userEmail || st.displayName || 'Connecté';
  } else {
    if (loginBtn) loginBtn.style.display = 'inline-flex';
    if (signedInBox) signedInBox.style.display = 'none';
  }
}

export function setGoogleSheetsMode(mode: string): void {
  gsheetMode = mode === 'export' ? 'export' : 'import';
  if (typeof document === 'undefined') return;
  const btnImp = document.getElementById('btn-gsheet-mode-import');
  const btnExp = document.getElementById('btn-gsheet-mode-export');
  const impPanel = document.getElementById('gsheet-import-subpanel');
  const expPanel = document.getElementById('gsheet-export-subpanel');
  const confirmBtn = document.getElementById('btn-confirm-gsheet-action') as HTMLButtonElement | null;
  const summaryEl = document.getElementById('gsheet-export-summary');

  if (btnImp) {
    btnImp.classList.toggle('btn-primary', gsheetMode === 'import');
    btnImp.classList.toggle('btn-secondary', gsheetMode !== 'import');
  }
  if (btnExp) {
    btnExp.classList.toggle('btn-primary', gsheetMode === 'export');
    btnExp.classList.toggle('btn-secondary', gsheetMode !== 'export');
  }
  if (impPanel) impPanel.style.display = gsheetMode === 'import' ? 'flex' : 'none';
  if (expPanel) expPanel.style.display = gsheetMode === 'export' ? 'flex' : 'none';
  if (confirmBtn) {
    const nextLabel =
      gsheetMode === 'export' ? 'Exporter vers Google Sheets' : 'Importer les éléments';
    confirmBtn.innerHTML = `${clayIconSvg(gsheetMode === 'export' ? '50B' : '40B')} ${nextLabel}`;
    confirmBtn.title = nextLabel;
    confirmBtn.setAttribute('aria-label', nextLabel);
    confirmBtn.disabled =
      !pendingGsheetInspection ||
      (gsheetMode === 'export' && pendingGsheetInspection.source === 'local_file');
  }
  if (summaryEl) {
    const realCount = (AppState.elements || []).filter((t) => !t.isVirtualRecurrence && !t.isTrash).length;
    summaryEl.innerHTML = `<strong>${realCount} élément${realCount > 1 ? 's' : ''}</strong> prêt${realCount > 1 ? 's' : ''} à être exporté${realCount > 1 ? 's' : ''} (identifiants convertis en libellés lisibles + 3 tables de référence <code>Priorites</code>, <code>Statuts</code>, <code>Categories</code>).`;
  }
  renderSpreadsheetExportFieldsGrid();
}

function getOrderedSelectedExportFields(): SpreadsheetTargetFieldKey[] {
  return SPREADSHEET_TARGET_FIELDS.filter((f) => selectedExportFields.has(f.key)).map((f) => f.key);
}

function detectCombinedGsheetMapping(headers: string[], saved?: Record<string, string>): Record<string, string> {
  const adv = autoDetectAdvancedColumnMapping(headers);
  const leg = autoDetectExcelMapping(headers, saved);
  const out: Record<string, string> = {};
  const used = new Set<string>();
  for (const h of headers) {
    const advTarget = adv[h];
    if (advTarget && advTarget !== SPREADSHEET_IGNORE_COLUMN_VALUE && !used.has(advTarget)) {
      out[h] = advTarget;
      used.add(advTarget);
      continue;
    }
    const legTarget = leg[h];
    if (legTarget && !used.has(legTarget)) {
      out[h] = legTarget;
      used.add(legTarget);
      continue;
    }
    out[h] = '';
  }
  return out;
}

export function renderGsheetMappingTable(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const win = window as any;
  const tbody = document.getElementById('gsheet-mapping-tbody');
  const rowCountEl = document.getElementById('gsheet-row-count');
  const confirmBtn = document.getElementById('btn-confirm-gsheet-action') as HTMLButtonElement | null;
  if (!tbody || !pendingGsheetInspection) return;

  const rows: any[] = pendingGsheetInspection.rows || [];
  const headers: string[] = pendingGsheetInspection.headers || [];
  if (rowCountEl) rowCountEl.textContent = `${rows.length} ligne(s)`;

  if (gsheetMode === 'import' && (headers.length === 0 || rows.length === 0)) {
    tbody.innerHTML =
      '<tr><td colspan="3" style="padding: 10px; text-align: center; color: #dc2626;">Cet onglet est vide ou sans lignes exploitables.</td></tr>';
    if (confirmBtn) confirmBtn.disabled = true;
    return;
  }

  const firstRow = rows[0] || {};
  const advKeys = new Set<string>(SPREADSHEET_TARGET_FIELDS.map((f) => f.key));
  const legacyExtras = ((win.GoogleSheetsSync?.ELEMENT_MAPPABLE_FIELDS || []) as any[]).filter(
    (f) => f && f.field && !advKeys.has(String(f.field))
  );
  tbody.innerHTML = headers
    .map((col) => {
      const sample =
        firstRow[col] !== undefined && firstRow[col] !== ''
          ? String(firstRow[col]).replace(/\r?\n/g, ' ↵ ').slice(0, 45)
          : '—';
      const currentTarget = pendingGsheetMapping[col] || '';
      const optionsHtml =
        '<option value="">— Ignorer cette colonne —</option>' +
        SPREADSHEET_TARGET_FIELDS.map(
          (f) =>
            `<option value="${escapeHtml(f.key)}" ${currentTarget === f.key ? 'selected' : ''}>${escapeHtml(f.label)}${f.required ? ' *' : ''}</option>`
        ).join('') +
        legacyExtras
          .map(
            (f) =>
              `<option value="${escapeHtml(f.field)}" ${currentTarget === f.field ? 'selected' : ''}>${escapeHtml(f.label)}</option>`
          )
          .join('');
      return `
        <tr style="border-bottom: 1px solid var(--color-border);">
          <td style="padding: 5px 6px; font-weight: 700;">${escapeHtml(col)}</td>
          <td style="padding: 5px 6px; color: var(--color-text-muted); max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(sample)}</td>
          <td style="padding: 5px 6px;">
            <select class="form-select gsheet-mapping-select" data-gsheet-col="${escapeHtml(col)}" style="width: 100% !important;">
              ${optionsHtml}
            </select>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll<HTMLSelectElement>('.gsheet-mapping-select').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      const target = e.target as HTMLSelectElement;
      const col = target.dataset.gsheetCol;
      if (col) {
        const nextVal = target.value || '';
        if (nextVal) {
          for (const otherCol of Object.keys(pendingGsheetMapping)) {
            if (otherCol !== col && pendingGsheetMapping[otherCol] === nextVal) {
              pendingGsheetMapping[otherCol] = '';
            }
          }
        }
        pendingGsheetMapping[col] = nextVal;
        win.GoogleSheetsSync?.saveMapping?.(pendingGsheetMapping);
        renderGsheetMappingTable();
      }
    });
  });

  if (confirmBtn) {
    confirmBtn.disabled =
      gsheetMode === 'export' && pendingGsheetInspection.source === 'local_file';
  }
}

export function applyGsheetInspectionResult(inspected: any): void {
  const win = typeof window !== 'undefined' ? (window as any) : null;
  const hasHeadersEl =
    typeof document !== 'undefined'
      ? (document.getElementById('gsheet-import-has-headers') as HTMLInputElement | null)
      : null;
  const hasHeaders = hasHeadersEl ? hasHeadersEl.checked : true;

  if (inspected && !hasHeaders && Array.isArray(inspected.rawMatrix)) {
    const built = buildColumnsAndRowObjectsFromMatrix(inspected.rawMatrix, false);
    inspected = {
      ...inspected,
      headers: built.columns,
      rows: built.rows,
    };
  }

  pendingGsheetInspection = inspected;
  pendingGsheetMapping = detectCombinedGsheetMapping(
    inspected?.headers || [],
    win?.GoogleSheetsSync?.loadSavedMapping?.() || inspected?.detectedMapping || {}
  );
  if (typeof document === 'undefined') return;
  const panel = document.getElementById('gsheet-config-panel');
  const sheetSel = document.getElementById('gsheet-sheet-select') as HTMLSelectElement | null;
  const openLink = document.getElementById('gsheet-open-link') as HTMLAnchorElement | null;
  const confirmBtn = document.getElementById('btn-confirm-gsheet-action') as HTMLButtonElement | null;

  if (panel) panel.style.display = 'flex';
  if (sheetSel) {
    sheetSel.innerHTML = (inspected.sheetNames || [])
      .map(
        (name: string) =>
          `<option value="${escapeHtml(name)}" ${name === inspected.defaultSheet ? 'selected' : ''}>${escapeHtml(name)}</option>`
      )
      .join('');
  }
  if (openLink) {
    const rawSheetUrl = String(inspected.spreadsheetUrl || '').trim();
    const safeSheetUrl = /^https?:\/\//i.test(rawSheetUrl) && !/[\u0000-\u001f\u007f]/.test(rawSheetUrl) ? rawSheetUrl : '';
    openLink.href = safeSheetUrl || '#';
    openLink.rel = 'noopener noreferrer';
    openLink.style.display = safeSheetUrl ? 'inline' : 'none';
  }
  refreshRecentSheetsSelect();
  renderGsheetMappingTable();
  setGoogleSheetsMode(gsheetMode);
  if (confirmBtn) {
    confirmBtn.disabled =
      (gsheetMode === 'import' && inspected.rows.length === 0) ||
      (gsheetMode === 'export' && inspected.source === 'local_file');
  }
}

export function openGoogleSheetsModal(mode = 'import'): void {
  pendingGsheetInspection = null;
  pendingGsheetMapping = {};
  const cb = getUiCoreCallbacks();
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    const win = window as any;
    const panel = document.getElementById('gsheet-config-panel');
    const confirmBtn = document.getElementById('btn-confirm-gsheet-action') as HTMLButtonElement | null;
    const openLink = document.getElementById('gsheet-open-link');
    const mergeRadio = document.querySelector<HTMLInputElement>(
      'input[name="gsheet-import-mode"][value="merge"]'
    );
    const hasHeadersEl = document.getElementById(
      'gsheet-import-has-headers'
    ) as HTMLInputElement | null;
    const titleInput = document.getElementById('gsheet-new-title-input') as HTMLInputElement | null;
    const clientIdInput = document.getElementById(
      'gsheet-client-id-input'
    ) as HTMLInputElement | null;
    const localFileInput = document.getElementById(
      'gsheet-local-file-input'
    ) as HTMLInputElement | null;
    if (panel) panel.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    if (openLink) openLink.style.display = 'none';
    if (mergeRadio) mergeRadio.checked = true;
    if (hasHeadersEl) hasHeadersEl.checked = true;
    if (localFileInput) localFileInput.value = '';
    if (clientIdInput) {
      clientIdInput.value = win.GoogleSheetsSync?.getClientId?.() || '';
    }
    if (titleInput) {
      titleInput.value = `Mes Agendas Autonomes — ${AppState.parametres?.liste_nom || 'Travail'}`;
    }
    refreshRecentSheetsSelect();
    updateGoogleSheetsAuthUI();
    renderSpreadsheetExportFieldsGrid();
    setGoogleSheetsMode(mode);
    const gsheetWvWarn = document.getElementById('gsheet-webview-warning');
    if (gsheetWvWarn) {
      const ua = navigator.userAgent || '';
      const isWv =
        !win.GoogleSheetsSync?.isFileProtocol?.() &&
        /FBAN|FBAV|Instagram|Line\/|wv\)|WebView/i.test(ua) &&
        /Android|iPhone|iPad/i.test(ua);
      gsheetWvWarn.style.display = isWv ? 'block' : 'none';
    }
    win.GoogleSheetsSync?.prepareAuthModal?.();
  }
  cb.openModal?.('modal-google-sheets');
}

let gsheetsModalEventsBound = false;
export function bindGoogleSheetsModalEvents(): void {
  if (gsheetsModalEventsBound || typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  gsheetsModalEventsBound = true;
  const win = window as any;

  window.addEventListener('google-sheets-auth-status', updateGoogleSheetsAuthUI);
  document
    .getElementById('btn-gsheet-mode-import')
    ?.addEventListener('click', () => setGoogleSheetsMode('import'));
  document
    .getElementById('btn-gsheet-mode-export')
    ?.addEventListener('click', () => setGoogleSheetsMode('export'));

  document.getElementById('btn-gsheet-save-client-id')?.addEventListener('click', async () => {
    if (!win.GoogleSheetsSync) return;
    const cb = getUiCoreCallbacks();
    const input = document.getElementById('gsheet-client-id-input') as HTMLInputElement | null;
    const val = input?.value?.trim() || '';
    try {
      await win.GoogleSheetsSync.setClientId(val, cb.getSelectedVaultPersistenceOptions?.());
      updateGoogleSheetsAuthUI();
      showToast(
        val
          ? 'Client ID OAuth2 Google enregistré dans le coffre-fort !'
          : 'Client ID OAuth2 Google effacé.',
        'success'
      );
    } catch (err: any) {
      showToast('Erreur enregistrement Client ID : ' + (err?.message || String(err)), 'danger');
    }
  });

  const signInGsheetsHandler = async () => {
    if (!win.GoogleSheetsSync) return;
    const cb = getUiCoreCallbacks();
    try {
      const input = document.getElementById('gsheet-client-id-input') as HTMLInputElement | null;
      const typedCid = input?.value?.trim() || '';
      if (typedCid && typedCid !== win.GoogleSheetsSync.getClientId()) {
        await win.GoogleSheetsSync.setClientId(
          typedCid,
          cb.getSelectedVaultPersistenceOptions?.()
        );
      }
      const info = await win.GoogleSheetsSync.signInForSheets(typedCid || undefined);
      updateGoogleSheetsAuthUI();
      if (info) {
        showToast(`Google Sheets connecté : ${info.email || info.displayName}`, 'success');
      }
    } catch (err: any) {
      showToast(
        'Connexion Google Sheets impossible : ' + (err?.message || String(err)),
        'danger'
      );
    }
  };
  document
    .getElementById('btn-gsheet-google-login')
    ?.addEventListener('click', signInGsheetsHandler);
  document
    .getElementById('btn-gsheet-switch-account')
    ?.addEventListener('click', signInGsheetsHandler);

  document
    .getElementById('gsheet-local-file-input')
    ?.addEventListener('change', async (e: Event) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file || !win.GoogleSheetsSync) return;
      try {
        const inspected = await win.GoogleSheetsSync.inspectLocalSpreadsheetFile(file);
        setGoogleSheetsMode('import');
        applyGsheetInspectionResult(inspected);
        showToast(
          `Fichier local "${file.name}" chargé (${inspected.rows.length} ligne(s)).`,
          'success'
        );
      } catch (err: any) {
        showToast(
          'Erreur lecture fichier tableur local : ' + (err?.message || String(err)),
          'danger'
        );
      }
    });

  document.getElementById('btn-gsheet-export-local-file')?.addEventListener('click', async () => {
    if (!win.GoogleSheetsSync) return;
    const sel = document.getElementById('gsheet-local-export-format') as HTMLSelectElement | null;
    const fmt = (sel?.value || 'xlsx') as 'xlsx' | 'csv' | 'xls';
    const destSel = document.getElementById('gsheet-local-export-dest') as HTMLSelectElement | null;
    const dest: 'download' | 'server' | 'both' =
      destSel?.value === 'server'
        ? 'server'
        : destSel?.value === 'both'
          ? 'both'
          : 'download';

    if (dest === 'server' || dest === 'both') {
      void win.StandaloneStorage?.prepareFsaUserGestureIfActive?.({ forceManual: true });
    }

    const cb = getUiCoreCallbacks();
    let dirConnected = false;
    let connReasonCode = 'error';
    let connDiagTitle = 'Connexion au répertoire ou serveur requise';
    let connLeadMsg =
      "Aucun répertoire virtuel ni serveur n'est connecté pour enregistrer le fichier tableur.";
    let connErrMsg =
      'Aucun répertoire externe ou serveur connecté. Choisissez « Local uniquement » ou connectez un dossier synchronisé.';

    if (dest === 'server' || dest === 'both') {
      const connRes = await win.StandaloneStorage?.ensureExternalDirectoryOrServerConnected?.();
      dirConnected = Boolean(connRes?.connected);
      if (!dirConnected) {
        connReasonCode = connRes?.reasonCode || 'error';
        connDiagTitle = connRes?.diagnosticTitle || connDiagTitle;
        connLeadMsg = connRes?.leadMessage || connLeadMsg;
        connErrMsg = connRes?.errorMessage || connErrMsg;
        if (dest === 'server') {
          if (cb.openStartupStorageErrorModal) {
            cb.openStartupStorageErrorModal({
              reasonCode: connReasonCode,
              diagnosticTitle: connDiagTitle,
              leadMessage: connLeadMsg,
              diagnosticMessage: connErrMsg,
            });
          } else {
            showToast(connErrMsg, 'warning');
          }
          return;
        }
      }
    }

    if (selectedExportFields.size === 0) {
      showToast('Cochez au moins une colonne à exporter.', 'warning');
      return;
    }

    try {
      const res = win.GoogleSheetsSync.exportLocalSpreadsheet({
        format: fmt,
        agendaName: AppState.parametres?.liste_nom || 'Travail',
        elements: AppState.elements,
        refTables: AppState.refTables,
        parametres: AppState.parametres,
        triggerDownload: dest === 'download' || dest === 'both',
        readableMode: true,
        selectedFields: getOrderedSelectedExportFields(),
        personnes: AppState.personnes || [],
      });

      let wroteToRemote = false;
      let remoteWriteErr = dirConnected ? '' : connErrMsg;
      if (
        (dest === 'server' || dest === 'both') &&
        dirConnected &&
        typeof win.StandaloneStorage?.writeDirectExportFileToConnectedStorage === 'function'
      ) {
        try {
          await win.StandaloneStorage.writeDirectExportFileToConnectedStorage(
            res.filename,
            res.bytes
          );
          wroteToRemote = true;
        } catch (wErr: any) {
          remoteWriteErr = wErr?.message || String(wErr);
          if (dest === 'server') {
            throw wErr;
          }
        }
      }

      if (dest === 'both' && !wroteToRemote) {
        if (cb.openStartupStorageErrorModal) {
          cb.openStartupStorageErrorModal({
            reasonCode: connReasonCode,
            diagnosticTitle: 'Copie locale réussie — Écriture distante non effectuée',
            leadMessage: `Le fichier « ${res.filename} » a bien été téléchargé sur votre appareil, mais l'écriture dans le répertoire virtuel / serveur n'a pas pu aboutir.`,
            diagnosticMessage: remoteWriteErr,
          });
        } else {
          showToast(
            `Fichier "${res.filename}" téléchargé localement (${res.exportedCount} élément(s)). Copie distante non écrite : ${remoteWriteErr}`,
            'warning'
          );
        }
      } else if (dest === 'both' && wroteToRemote) {
        showToast(
          `Fichier "${res.filename}" exporté simultanément en local et dans le répertoire connecté (${res.exportedCount} élément(s)) !`,
          'success'
        );
      } else if (dest === 'server') {
        showToast(
          `Fichier "${res.filename}" enregistré dans le répertoire connecté (${res.exportedCount} élément(s)) !`,
          'success'
        );
      } else {
        showToast(
          `Fichier local "${res.filename}" téléchargé (${res.exportedCount} élément(s)) !`,
          'success'
        );
      }
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      if (dest === 'server' && cb.openStartupStorageErrorModal) {
        cb.openStartupStorageErrorModal({
          reasonCode: 'error',
          diagnosticTitle: "Échec de l'export tableur dans le répertoire connecté",
          leadMessage: "L'écriture directe du fichier tableur dans le répertoire virtuel / serveur a échoué.",
          diagnosticMessage: errMsg,
        });
      } else {
        showToast('Erreur export tableur local : ' + errMsg, 'danger');
      }
    }
  });

  document.getElementById('gsheet-recent-select')?.addEventListener('change', (e: Event) => {
    const id = (e.target as HTMLSelectElement).value;
    const urlInput = document.getElementById('gsheet-url-input') as HTMLInputElement | null;
    if (id && urlInput) urlInput.value = id;
  });

  document.getElementById('btn-gsheet-inspect')?.addEventListener('click', async () => {
    if (!win.GoogleSheetsSync) return;
    const urlInput = document.getElementById('gsheet-url-input') as HTMLInputElement | null;
    const rawUrl = urlInput?.value?.trim() || '';
    if (!rawUrl) {
      showToast('Saisissez un lien ou ID Google Sheets.', 'warning');
      return;
    }
    try {
      const inspected = await win.GoogleSheetsSync.inspectSpreadsheet(rawUrl);
      applyGsheetInspectionResult(inspected);
      showToast(
        `Classeur "${inspected.title}" chargé (${inspected.rows.length} ligne(s)).`,
        'success'
      );
    } catch (err: any) {
      showToast('Erreur lecture Google Sheets : ' + (err?.message || String(err)), 'danger');
    }
  });

  document.getElementById('btn-gsheet-export-check-all')?.addEventListener('click', () => {
    selectedExportFields = new Set(SPREADSHEET_TARGET_FIELDS.map((f) => f.key));
    renderSpreadsheetExportFieldsGrid();
  });

  document.getElementById('btn-gsheet-export-uncheck-extra')?.addEventListener('click', () => {
    selectedExportFields = new Set(ESSENTIAL_EXPORT_FIELDS);
    renderSpreadsheetExportFieldsGrid();
  });

  document.getElementById('gsheet-import-has-headers')?.addEventListener('change', (e: Event) => {
    const checked = (e.target as HTMLInputElement).checked;
    if (!pendingGsheetInspection) return;
    if (Array.isArray(pendingGsheetInspection.tabs)) {
      for (const tab of pendingGsheetInspection.tabs) {
        if (Array.isArray(tab.rawMatrix)) {
          const built = buildColumnsAndRowObjectsFromMatrix(tab.rawMatrix, checked);
          tab.headers = built.columns;
          tab.rows = built.rows;
          tab.rowCount = built.rows.length;
        }
      }
    }
    if (Array.isArray(pendingGsheetInspection.rawMatrix)) {
      const built = buildColumnsAndRowObjectsFromMatrix(pendingGsheetInspection.rawMatrix, checked);
      pendingGsheetInspection.headers = built.columns;
      pendingGsheetInspection.rows = built.rows;
    }
    pendingGsheetMapping = detectCombinedGsheetMapping(
      pendingGsheetInspection.headers || [],
      win.GoogleSheetsSync?.loadSavedMapping?.() || {}
    );
    renderGsheetMappingTable();
  });

  document.getElementById('btn-gsheet-open-in-wizard')?.addEventListener('click', () => {
    if (!pendingGsheetInspection) {
      showToast('Chargez d’abord un classeur Google Sheets ou un fichier local.', 'warning');
      return;
    }
    const cb = getUiCoreCallbacks();
    const gsheetHasHeadersEl = document.getElementById(
      'gsheet-import-has-headers'
    ) as HTMLInputElement | null;
    const hasHeaders = gsheetHasHeadersEl ? gsheetHasHeadersEl.checked : true;
    const gsheetSel = document.getElementById('gsheet-sheet-select') as HTMLSelectElement | null;
    const activeTabName = gsheetSel?.value || pendingGsheetInspection.defaultSheet || 'Feuille 1';

    const sheets =
      Array.isArray(pendingGsheetInspection.tabs) && pendingGsheetInspection.tabs.length > 0
        ? pendingGsheetInspection.tabs.map((t: any) => {
            const built = Array.isArray(t.rawMatrix)
              ? buildColumnsAndRowObjectsFromMatrix(t.rawMatrix, hasHeaders)
              : { columns: t.headers || [], rows: t.rows || [] };
            return {
              name: t.name,
              headers: built.columns,
              rows: built.rows,
              rowCount: built.rows.length,
              rawMatrix: t.rawMatrix,
            };
          })
        : [
            {
              name: activeTabName,
              headers: pendingGsheetInspection.headers || [],
              rows: pendingGsheetInspection.rows || [],
              rowCount: (pendingGsheetInspection.rows || []).length,
              rawMatrix: pendingGsheetInspection.rawMatrix,
            },
          ];

    cb.closeModal?.('modal-google-sheets');
    openExcelImportModal('import');

    pendingExcelInspection = {
      fileName: pendingGsheetInspection.title || 'Google Sheets',
      sheets,
      defaultSheet: activeTabName,
      detectedMapping: pendingGsheetMapping,
      isCsv: false,
      importedRefTables: pendingGsheetInspection.importedRefTables,
      importedParametres: pendingGsheetInspection.importedParametres,
    };

    const excelHasHeadersEl = document.getElementById(
      'excel-import-has-headers'
    ) as HTMLInputElement | null;
    if (excelHasHeadersEl) excelHasHeadersEl.checked = hasHeaders;

    const advFieldSet = new Set<string>(SPREADSHEET_TARGET_FIELDS.map((f) => f.key));
    const activeSheet = sheets.find((s: any) => s.name === activeTabName) || sheets[0];
    const autoAdv = autoDetectAdvancedColumnMapping(activeSheet?.headers || []);
    pendingExcelMapping = {};
    for (const col of activeSheet?.headers || []) {
      const fromGsheet = pendingGsheetMapping[col];
      pendingExcelMapping[col] =
        fromGsheet && advFieldSet.has(fromGsheet)
          ? (fromGsheet as SpreadsheetTargetFieldKey)
          : autoAdv[col] || SPREADSHEET_IGNORE_COLUMN_VALUE;
    }

    const sheetSelect = document.getElementById('excel-import-sheet-select');
    if (sheetSelect) {
      sheetSelect.innerHTML = sheets
        .map(
          (s: any) =>
            `<option value="${escapeHtml(s.name)}" ${s.name === activeTabName ? 'selected' : ''}>${escapeHtml(s.name)} (${s.rowCount} lignes)</option>`
        )
        .join('');
    }
    const panel = document.getElementById('excel-import-config-panel');
    if (panel) panel.style.display = 'flex';
    renderExcelMappingTable();
    showToast('Feuille transférée dans l’Assistant avancé Tableurs.', 'info');
  });

  document.getElementById('btn-gsheet-create-new')?.addEventListener('click', async () => {
    if (!win.GoogleSheetsSync) return;
    if (gsheetMode === 'export' && selectedExportFields.size === 0) {
      showToast('Cochez au moins une colonne à exporter.', 'warning');
      return;
    }
    const titleInput = document.getElementById('gsheet-new-title-input') as HTMLInputElement | null;
    const title =
      titleInput?.value?.trim() ||
      `Mes Agendas Autonomes — ${AppState.parametres?.liste_nom || 'Travail'}`;
    try {
      const elementsToInit = gsheetMode === 'export' ? AppState.elements : undefined;
      const created = await win.GoogleSheetsSync.createSpreadsheet(
        title,
        elementsToInit,
        AppState.refTables,
        AppState.parametres,
        gsheetMode === 'export'
          ? {
              readableMode: true,
              selectedFields: getOrderedSelectedExportFields(),
              personnes: AppState.personnes || [],
            }
          : undefined
      );
      const urlInput = document.getElementById('gsheet-url-input') as HTMLInputElement | null;
      if (urlInput) urlInput.value = created.spreadsheetId;
      const inspected = await win.GoogleSheetsSync.inspectSpreadsheet(
        created.spreadsheetId,
        created.sheetTitle
      );
      applyGsheetInspectionResult(inspected);
      showToast(
        created.exportedCount > 0
          ? `Google Sheets "${created.title}" créé avec ${created.exportedCount} élément(s) et les 3 tables de référence !`
          : `Google Sheets "${created.title}" créé et chargé !`,
        'success'
      );
    } catch (err: any) {
      showToast('Erreur création Google Sheets : ' + (err?.message || String(err)), 'danger');
    }
  });

  document.getElementById('gsheet-sheet-select')?.addEventListener('change', async (e: Event) => {
    if (!pendingGsheetInspection || !win.GoogleSheetsSync) return;
    const sheetName = (e.target as HTMLSelectElement).value;
    if (
      pendingGsheetInspection.source === 'local_file' &&
      Array.isArray(pendingGsheetInspection.tabs)
    ) {
      const foundTab = pendingGsheetInspection.tabs.find((t: any) => t.name === sheetName);
      if (foundTab) {
        const saved = win.GoogleSheetsSync.loadSavedMapping?.() || {};
        const nextMap = detectCombinedGsheetMapping(foundTab.headers || [], saved);
        applyGsheetInspectionResult({
          ...pendingGsheetInspection,
          defaultSheet: foundTab.name,
          headers: foundTab.headers,
          rows: foundTab.rows,
          rawMatrix: foundTab.rawMatrix,
          detectedMapping: nextMap,
        });
      }
      return;
    }
    try {
      const inspected = await win.GoogleSheetsSync.inspectSpreadsheet(
        pendingGsheetInspection.spreadsheetId,
        sheetName
      );
      applyGsheetInspectionResult(inspected);
    } catch (err: any) {
      showToast("Erreur changement d'onglet : " + (err?.message || String(err)), 'danger');
    }
  });

  document.getElementById('btn-gsheet-save-mapping-json')?.addEventListener('click', () => {
    if (!win.GoogleSheetsSync) return;
    win.GoogleSheetsSync.saveMapping(pendingGsheetMapping);
    const fn = win.GoogleSheetsSync.downloadMappingConfig(pendingGsheetMapping);
    showToast(`Configuration de mappage "${fn}" enregistrée.`, 'success');
  });

  document.getElementById('btn-gsheet-load-mapping-json')?.addEventListener('click', () => {
    document.getElementById('gsheet-mapping-config-upload')?.click();
  });

  document
    .getElementById('gsheet-mapping-config-upload')
    ?.addEventListener('change', async (e: Event) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file || !win.GoogleSheetsSync) return;
      try {
        const text = await readSafCompatibleText(file);
        const loadedMap = win.GoogleSheetsSync.parseMappingConfigJson(text);
        pendingGsheetMapping = { ...pendingGsheetMapping, ...loadedMap };
        win.GoogleSheetsSync.saveMapping(pendingGsheetMapping);
        renderGsheetMappingTable();
        showToast('Configuration de mappage Google Sheets appliquée !', 'success');
      } catch (err: any) {
        showToast('Fichier JSON invalide : ' + (err?.message || String(err)), 'danger');
      } finally {
        input.value = '';
      }
    });

  document.getElementById('btn-confirm-gsheet-action')?.addEventListener('click', async () => {
    if (!pendingGsheetInspection || !win.GoogleSheetsSync) return;
    const cb = getUiCoreCallbacks();
    const sheetSel = document.getElementById('gsheet-sheet-select') as HTMLSelectElement | null;
    const selectedSheet = sheetSel?.value || pendingGsheetInspection.defaultSheet;

    if (gsheetMode === 'import') {
      const mappedFields = Object.values(pendingGsheetMapping).filter(Boolean);
      if (!mappedFields.includes('titre_element')) {
        showToast(
          'Veuillez associer au moins une colonne au champ "Titre de l\'élément *".',
          'warning'
        );
        return;
      }
      const modeRadio = document.querySelector<HTMLInputElement>(
        'input[name="gsheet-import-mode"]:checked'
      );
      const mode = modeRadio?.value === 'replace' ? 'replace' : 'merge';

      const advTargetKeys = new Set<string>(SPREADSHEET_TARGET_FIELDS.map((f) => f.key));
      const usesOnlyAdvancedTargets = mappedFields.every((f) => advTargetKeys.has(f));

      if (usesOnlyAdvancedTargets) {
        const existingActiveReal = (AppState.elements || []).filter(
          (t) => t && !t.isVirtualRecurrence && !t.isTrash && Number(t.id_element) > 0
        );
        const preservedTrash = (AppState.elements || []).filter((t) => t && t.isTrash);
        const baseRefs = cloneReferenceTables(AppState.refTables);
        const extraRefs = pendingGsheetInspection.importedRefTables as Partial<AgendaReferenceTables> | undefined;
        if (extraRefs?.priorites?.length) {
          baseRefs.priorites = mergeTwoRefTableLists(extraRefs.priorites, baseRefs.priorites, 'priorites').merged;
        }
        if (extraRefs?.statuts?.length) {
          baseRefs.statuts = mergeTwoRefTableLists(extraRefs.statuts, baseRefs.statuts, 'statuts').merged;
        }
        if (extraRefs?.categories?.length) {
          baseRefs.categories = mergeTwoRefTableLists(extraRefs.categories, baseRefs.categories, 'categories').merged;
        }

        const advColMap: Record<
          string,
          SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE
        > = {};
        for (const [col, fld] of Object.entries(pendingGsheetMapping)) {
          advColMap[col] = fld
            ? (fld as SpreadsheetTargetFieldKey)
            : SPREADSHEET_IGNORE_COLUMN_VALUE;
        }

        const importRes = transformAdvancedSpreadsheetImport({
          rows: pendingGsheetInspection.rows || [],
          columnToFieldMap: advColMap,
          dateOrder: 'auto_dmy',
          existingElements: mode === 'replace' ? preservedTrash : AppState.elements,
          existingRefTables: baseRefs,
          existingPersonnes: AppState.personnes || [],
          todayIso: getTodayISO(),
          previewRowLimit: 10,
        });

        if (mode === 'replace' && win.OfflineDB?.recordDeletedElementIds) {
          const removedIds = existingActiveReal.map((t) => Number(t.id_element));
          if (removedIds.length > 0) {
            win.OfflineDB.recordDeletedElementIds(AppState.activeAgendaId, removedIds);
          }
        }
        AppState.refTables = importRes.refTables;
        AppState.personnes = importRes.personnes;
        if (mode === 'replace' && pendingGsheetInspection?.importedParametres) {
          Object.assign(AppState.parametres, pendingGsheetInspection.importedParametres);
          cb.applyDisplaySizesToDOM?.(
            AppState.parametres.menu_button_scale,
            AppState.parametres.checkbox_size,
            AppState.parametres.collapse_button_size,
            AppState.parametres.element_badge_button_scale
          );
        }
        AppState.elements = sortPrintElements(
          mode === 'replace'
            ? [...preservedTrash, ...importRes.elements]
            : [...existingActiveReal, ...preservedTrash, ...importRes.elements]
        );
        cb.refreshDynamicRefControls?.();
        void saveStateToStorage();
        cb.closeModal?.('modal-google-sheets');
        cb.renderActiveView?.();
        showToast(
          `${importRes.elements.length} élément(s) importé(s) (${mode === 'replace' ? 'Remplacement' : 'Fusion'}) !`,
          'success'
        );
        return;
      }

      const prevElementIds =
        mode === 'replace'
          ? new Set(
              (AppState.elements || [])
                .filter((t) => t && !t.isVirtualRecurrence && Number(t.id_element) > 0)
                .map((t) => Number(t.id_element))
            )
          : null;
      const result = win.GoogleSheetsSync.applyMappingAndIntegrate(
        AppState.elements,
        pendingGsheetInspection.rows,
        pendingGsheetMapping,
        mode,
        AppState.refTables,
        pendingGsheetInspection.importedRefTables
      );
      if (mode === 'replace' && prevElementIds && win.OfflineDB?.recordDeletedElementIds) {
        const nextIds = new Set(
          (result.elements || [])
            .filter((t: any) => t && !t.isVirtualRecurrence && Number(t.id_element) > 0)
            .map((t: any) => Number(t.id_element))
        );
        const removedIds = Array.from(prevElementIds).filter((id) => !nextIds.has(id));
        if (removedIds.length > 0) {
          win.OfflineDB.recordDeletedElementIds(AppState.activeAgendaId, removedIds);
        }
      }
      if (result.refTables) {
        AppState.refTables = result.refTables;
      }
      if (mode === 'replace' && pendingGsheetInspection?.importedParametres) {
        Object.assign(AppState.parametres, pendingGsheetInspection.importedParametres);
        cb.applyDisplaySizesToDOM?.(
          AppState.parametres.menu_button_scale,
          AppState.parametres.checkbox_size,
          AppState.parametres.collapse_button_size,
          AppState.parametres.element_badge_button_scale
        );
      }
      AppState.elements = sortPrintElements(result.elements);
      cb.refreshDynamicRefControls?.();
      void saveStateToStorage();
      cb.closeModal?.('modal-google-sheets');
      cb.renderActiveView?.();
      showToast(
        `${result.importedCount} élément(s) importé(s) (${mode === 'replace' ? 'Remplacement' : 'Fusion'}) !`,
        'success'
      );
      return;
    }

    if (selectedExportFields.size === 0) {
      showToast('Cochez au moins une colonne à exporter.', 'warning');
      return;
    }

    const realCount = (AppState.elements || []).filter((t) => !t.isVirtualRecurrence && !t.isTrash).length;
    cb.openConfirmDeleteModal?.(
      `Remplacer le contenu de l'onglet "${selectedSheet}" dans "${pendingGsheetInspection.title}" par les ${realCount} élément(s) de cet agenda (${selectedExportFields.size} colonne(s) sélectionnée(s) + 3 tables de référence) ?`,
      async () => {
        try {
          const res = await win.GoogleSheetsSync.exportElementsToSheet(
            pendingGsheetInspection.spreadsheetId,
            selectedSheet,
            AppState.elements,
            pendingGsheetInspection.title,
            AppState.refTables,
            AppState.parametres,
            {
              readableMode: true,
              selectedFields: getOrderedSelectedExportFields(),
              personnes: AppState.personnes || [],
            }
          );
          cb.closeModal?.('modal-google-sheets');
          showToast(
            `${res.exportedCount} élément(s) exporté(s) vers Google Sheets (${res.sheetTitle}) !`,
            'success'
          );
        } catch (err: any) {
          showToast('Erreur export Google Sheets : ' + (err?.message || String(err)), 'danger');
        }
      }
    );
  });
}
