/**
 * @file src/ui/core/recurrenceBuilderUi.ts
 * @description Configurateur UI hiérarchique et accessible de périodicité/récurrence
 * pour `#modal-element` et `#modal-bulk-edit` (respect strict du DAG `ui-core`).
 */

import {
  type AgendaElement,
  type AgendaReferenceTables,
  type RecurrenceUnit,
  type IsoWeekdayNumber,
  type WeekOfMonthNumber,
  type MonthNumber,
  type RecurrenceWeekDaysMap,
  FR_ISO_WEEKDAY_LABELS,
  FR_ISO_WEEKDAY_SHORT,
  FR_WEEK_OF_MONTH_LABELS,
  FR_MONTH_NAMES_CAPITALIZED,
  normalizeRecurrenceUnit,
  normalizePositiveRecurrenceInt,
  normalizeIsoWeekdayList,
  normalizeWeeksOfMonthList,
  normalizeMonthsList,
  normalizeRecurrenceWeekDaysMap,
  normalizeElementRecurrenceConfig,
  getIsoWeekdayFromIso,
  formatRecurrenceHumanSummary,
  formatDateISO,
} from '../../logic.ts';

import {
  AppState,
  escapeHtml,
} from './appStateStore.ts';

export type RecurrenceBuilderMode = 'element' | 'bulk';
export type BulkOrUnitSelection = RecurrenceUnit | '__keep__';

export interface RecurrenceBuilderDraftState {
  mode: RecurrenceBuilderMode;
  unit: BulkOrUnitSelection;
  frequency: number;
  interval: number;
  daysOfWeek: IsoWeekdayNumber[];
  weeksOfMonth: WeekOfMonthNumber[];
  weekDaysMap: RecurrenceWeekDaysMap;
  months: MonthNumber[];
  referenceDateIso: string;
  previewTitle: string;
}

const ISO_WEEKDAYS: readonly IsoWeekdayNumber[] = [1, 2, 3, 4, 5, 6, 7];
const WEEKS_OF_MONTH: readonly WeekOfMonthNumber[] = [1, 2, 3, 4, 5];
const MONTHS_OF_YEAR: readonly MonthNumber[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const FREQ_UNIT_SUFFIX: Record<Exclude<RecurrenceUnit, 'aucune'>, string> = {
  jour: 'fois par jour',
  semaine: 'fois par semaine',
  mois: 'fois par mois',
  annee: 'fois par an',
};

const INTERVAL_PREFIX: Record<Exclude<RecurrenceUnit, 'aucune'>, string> = {
  jour: 'Tous les',
  semaine: 'Toutes les',
  mois: 'Tous les',
  annee: 'Tous les',
};

const INTERVAL_SUFFIX: Record<Exclude<RecurrenceUnit, 'aucune'>, [string, string]> = {
  jour: ['jour', 'jours'],
  semaine: ['semaine', 'semaines'],
  mois: ['mois', 'mois'],
  annee: ['an', 'ans'],
};

const builderInstances = new Map<string, RecurrenceBuilderController>();

export function countSelectedSubSlotsForDraft(draft: RecurrenceBuilderDraftState): number {
  if (draft.unit === 'semaine') {
    return draft.daysOfWeek.length;
  }
  if (draft.unit === 'mois') {
    if (draft.weeksOfMonth.length === 0) return 0;
    return draft.weeksOfMonth.reduce((acc, w) => {
      const days = normalizeIsoWeekdayList(draft.weekDaysMap[String(w)]);
      return acc + Math.max(1, days.length);
    }, 0);
  }
  if (draft.unit === 'annee') {
    if (draft.months.length === 0 && draft.weeksOfMonth.length === 0) return 0;
    const monthsList: readonly number[] = draft.months.length > 0 ? draft.months : [0];
    let total = 0;
    for (const m of monthsList) {
      if (draft.weeksOfMonth.length > 0) {
        for (const w of draft.weeksOfMonth) {
          const mw = m > 0 ? normalizeIsoWeekdayList(draft.weekDaysMap[`${m}:${w}`]) : [];
          const wDays = mw.length > 0 ? mw : normalizeIsoWeekdayList(draft.weekDaysMap[String(w)]);
          total += Math.max(1, wDays.length);
        }
      } else {
        total += 1;
      }
    }
    return total;
  }
  return 0;
}

function buildAnnualOrMonthlySubpanelHint(draft: RecurrenceBuilderDraftState): string {
  const freq = normalizePositiveRecurrenceInt(draft.frequency, 1);
  const sampleTitle = (draft.previewTitle || '').trim() || 'Mon élément';
  const slotCount = countSelectedSubSlotsForDraft(draft);

  if (draft.unit === 'annee') {
    if (draft.months.length === 0 && draft.weeksOfMonth.length === 0) {
      return freq > 1
        ? `Aucun mois coché : répartition automatique des ${freq} échéances sur l'année à partir de la date prévue.`
        : "Aucun mois imposé : répétition chaque cycle à la date anniversaire de l'élément.";
    }
    if (freq > slotCount && slotCount > 0) {
      return `${slotCount} créneau(x) annuel(s) coché(s) pour ${freq} fois par an — les occurrences excédentaires le même jour s'afficheront « (2) ${sampleTitle} »…`;
    }
    return `${slotCount} créneau(x) annuel(s) sélectionné(s) — décochez les mois pour répartir librement la fréquence sur l'année.`;
  }

  if (draft.weeksOfMonth.length === 0) {
    return freq > 1
      ? `Aucune semaine cochée : répartition automatique des ${freq} échéances dans le mois à partir de la date prévue.`
      : 'Aucune semaine cochée : répétition au jour calendaire de la date prévue.';
  }
  if (freq > slotCount && slotCount > 0) {
    return `${slotCount} créneau(x) mensuel(s) coché(s) pour ${freq} fois par mois — les occurrences excédentaires le même jour s'afficheront « (2) ${sampleTitle} »…`;
  }
  return `${slotCount} créneau(x) mensuel(s) sélectionné(s).`;
}

function buildProbeElementFromDraft(draft: RecurrenceBuilderDraftState): Partial<AgendaElement> {
  if (draft.unit === '__keep__' || draft.unit === 'aucune') {
    return {
      titre_element: draft.previewTitle || 'Élément',
      date_prevue: draft.referenceDateIso || formatDateISO(new Date()),
      recurrence_unit: 'aucune',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recursif: false,
    };
  }
  return {
    titre_element: draft.previewTitle || 'Élément',
    date_prevue: draft.referenceDateIso || formatDateISO(new Date()),
    recurrence_unit: draft.unit,
    recurrence_frequency: normalizePositiveRecurrenceInt(draft.frequency, 1),
    recurrence_interval: normalizePositiveRecurrenceInt(draft.interval, 1),
    recurrence_days_of_week: draft.unit === 'semaine' ? [...draft.daysOfWeek] : [],
    recurrence_weeks_of_month:
      draft.unit === 'mois' || draft.unit === 'annee' ? [...draft.weeksOfMonth] : [],
    recurrence_week_days_map:
      draft.unit === 'mois' || draft.unit === 'annee' ? { ...draft.weekDaysMap } : {},
    recurrence_months: draft.unit === 'annee' ? [...draft.months] : [],
    recursif: true,
  };
}

export function createInitialRecurrenceDraftForNewElement(
  defaultDateIso?: string | null,
  previewTitle = ''
): RecurrenceBuilderDraftState {
  const p = AppState.parametres;
  const unit = normalizeRecurrenceUnit(p?.default_recurrence_unit, 'aucune');
  const frequency = normalizePositiveRecurrenceInt(p?.default_recurrence_frequency, 1);
  const interval = normalizePositiveRecurrenceInt(p?.default_recurrence_interval, 1);
  const refIso = (defaultDateIso && /^\d{4}-\d{2}-\d{2}$/.test(defaultDateIso))
    ? defaultDateIso
    : formatDateISO(new Date());
  const anchorWeekday = getIsoWeekdayFromIso(refIso) || 1;
  return {
    mode: 'element',
    unit,
    frequency,
    interval,
    daysOfWeek: unit === 'semaine' && frequency <= 1 ? [anchorWeekday] : [],
    weeksOfMonth: [],
    weekDaysMap: {},
    months: [],
    referenceDateIso: refIso,
    previewTitle,
  };
}

export function createRecurrenceDraftFromElement(
  element: AgendaElement,
  _refTables?: AgendaReferenceTables | null
): RecurrenceBuilderDraftState {
  const normalized = normalizeElementRecurrenceConfig(element);
  const unit = normalizeRecurrenceUnit(normalized.recurrence_unit, 'aucune');
  const refIso = element?.date_prevue || formatDateISO(new Date());
  return {
    mode: 'element',
    unit,
    frequency: normalizePositiveRecurrenceInt(normalized.recurrence_frequency, 1),
    interval: normalizePositiveRecurrenceInt(normalized.recurrence_interval, 1),
    daysOfWeek: normalizeIsoWeekdayList(normalized.recurrence_days_of_week),
    weeksOfMonth: normalizeWeeksOfMonthList(normalized.recurrence_weeks_of_month),
    weekDaysMap: normalizeRecurrenceWeekDaysMap(normalized.recurrence_week_days_map),
    months: normalizeMonthsList(normalized.recurrence_months),
    referenceDateIso: refIso,
    previewTitle: element?.titre_element || '',
  };
}

export function createInitialBulkRecurrenceDraft(): RecurrenceBuilderDraftState {
  const refIso = formatDateISO(new Date());
  return {
    mode: 'bulk',
    unit: '__keep__',
    frequency: 1,
    interval: 1,
    daysOfWeek: [],
    weeksOfMonth: [],
    weekDaysMap: {},
    months: [],
    referenceDateIso: refIso,
    previewTitle: 'Élément',
  };
}

export function buildElementRecurrencePatchFromDraft(
  draft: RecurrenceBuilderDraftState,
  _refTables?: AgendaReferenceTables | null
): Partial<AgendaElement> | null {
  if (draft.unit === '__keep__') return null;
  if (draft.unit === 'aucune') {
    return {
      recursif: false,
      recurrence_unit: 'aucune',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recurrence_days_of_week: undefined,
      recurrence_weeks_of_month: undefined,
      recurrence_week_days_map: undefined,
      recurrence_months: undefined,
    };
  }

  const unit = draft.unit;
  const freq = normalizePositiveRecurrenceInt(draft.frequency, 1);
  const interval = normalizePositiveRecurrenceInt(draft.interval, 1);

  let daysOfWeek: IsoWeekdayNumber[] | undefined;
  let weeksOfMonth: WeekOfMonthNumber[] | undefined;
  let weekDaysMap: RecurrenceWeekDaysMap | undefined;
  let months: MonthNumber[] | undefined;

  if (unit === 'semaine') {
    const cleanDays = normalizeIsoWeekdayList(draft.daysOfWeek);
    daysOfWeek = cleanDays.length > 0 ? cleanDays : undefined;
  } else if (unit === 'mois' || unit === 'annee') {
    const cleanWeeks = normalizeWeeksOfMonthList(draft.weeksOfMonth);
    const cleanMonths = unit === 'annee' ? normalizeMonthsList(draft.months) : [];
    if (unit === 'annee' && cleanMonths.length > 0) {
      months = cleanMonths;
    }
    if (cleanWeeks.length > 0) {
      weeksOfMonth = cleanWeeks;
      const cleanedMap: RecurrenceWeekDaysMap = {};
      const anchorWd = getIsoWeekdayFromIso(draft.referenceDateIso) || 1;
      for (const w of cleanWeeks) {
        const wKey = String(w);
        const daysForW = normalizeIsoWeekdayList(draft.weekDaysMap[wKey]);
        let hasMonthSpecificForW = false;
        if (unit === 'annee' && cleanMonths.length > 0) {
          for (const m of cleanMonths) {
            const mwKey = `${m}:${w}`;
            const mwDays = normalizeIsoWeekdayList(draft.weekDaysMap[mwKey]);
            if (mwDays.length > 0) {
              cleanedMap[mwKey] = mwDays;
              hasMonthSpecificForW = true;
            }
          }
        }
        if (daysForW.length > 0) {
          cleanedMap[wKey] = daysForW;
        } else if (!hasMonthSpecificForW) {
          cleanedMap[wKey] = [anchorWd];
        }
      }
      weekDaysMap = cleanedMap;
    }
  }

  return {
    recursif: true,
    recurrence_unit: unit,
    recurrence_frequency: freq,
    recurrence_interval: interval,
    recurrence_days_of_week: daysOfWeek,
    recurrence_weeks_of_month: weeksOfMonth,
    recurrence_week_days_map: weekDaysMap,
    recurrence_months: months,
  };
}

export class RecurrenceBuilderController {
  private hostId: string;
  private state: RecurrenceBuilderDraftState;
  private onChangeCallback?: (state: RecurrenceBuilderDraftState) => void;

  constructor(
    hostId: string,
    initialState: RecurrenceBuilderDraftState,
    onChange?: (state: RecurrenceBuilderDraftState) => void
  ) {
    this.hostId = hostId;
    this.state = { ...initialState };
    this.onChangeCallback = onChange;
  }

  public getState(): RecurrenceBuilderDraftState {
    return {
      ...this.state,
      daysOfWeek: [...this.state.daysOfWeek],
      weeksOfMonth: [...this.state.weeksOfMonth],
      weekDaysMap: { ...this.state.weekDaysMap },
      months: [...this.state.months],
    };
  }

  public setState(nextState: RecurrenceBuilderDraftState): void {
    this.state = {
      ...nextState,
      daysOfWeek: [...(nextState.daysOfWeek || [])],
      weeksOfMonth: [...(nextState.weeksOfMonth || [])],
      weekDaysMap: { ...(nextState.weekDaysMap || {}) },
      months: [...(nextState.months || [])],
    };
    this.render();
  }

  public updateContext(partial: { referenceDateIso?: string; previewTitle?: string }): void {
    let changed = false;
    if (typeof partial.referenceDateIso === 'string' && partial.referenceDateIso !== this.state.referenceDateIso) {
      this.state.referenceDateIso = partial.referenceDateIso;
      changed = true;
    }
    if (typeof partial.previewTitle === 'string' && partial.previewTitle !== this.state.previewTitle) {
      this.state.previewTitle = partial.previewTitle;
      changed = true;
    }
    if (changed) {
      this.refreshLiveSummaryOnly();
    }
  }

  private switchUnit(nextUnit: BulkOrUnitSelection): void {
    if (nextUnit === this.state.unit) return;
    const refIso = this.state.referenceDateIso || formatDateISO(new Date());
    const anchorWd = getIsoWeekdayFromIso(refIso) || 1;

    // Réinitialisation propre des sous-sélections lors d'un changement d'unité (zéro sous-sélection orpheline)
    this.state.unit = nextUnit;
    this.state.daysOfWeek = nextUnit === 'semaine' ? [anchorWd] : [];
    this.state.weeksOfMonth = [];
    this.state.weekDaysMap = {};
    this.state.months = [];

    if (nextUnit === 'aucune' || nextUnit === '__keep__') {
      this.state.frequency = 1;
      this.state.interval = 1;
    } else {
      this.state.frequency = normalizePositiveRecurrenceInt(this.state.frequency, 1);
      this.state.interval = normalizePositiveRecurrenceInt(this.state.interval, 1);
      if (nextUnit === 'semaine') {
        this.state.frequency = this.state.daysOfWeek.length;
      }
    }
    this.render();
    this.onChangeCallback?.(this.getState());
  }

  private refreshLiveSummaryOnly(): void {
    if (typeof document === 'undefined') return;
    const host = document.getElementById(this.hostId);
    if (!host) return;
    const summaryEl = host.querySelector<HTMLElement>('[data-rec-summary-text]');
    const intraPreviewEl = host.querySelector<HTMLElement>('[data-rec-intraday-preview]');
    const dynamicHintEl = host.querySelector<HTMLElement>('[data-rec-dynamic-hint]');
    const probe = buildProbeElementFromDraft(this.state);
    if (summaryEl) {
      summaryEl.textContent =
        this.state.unit === '__keep__'
          ? 'La périodicité actuelle de chaque élément sélectionné est conservée.'
          : this.state.unit === 'aucune'
          ? 'Élément ponctuel (aucune répétition automatique).'
          : formatRecurrenceHumanSummary(probe, AppState.refTables);
    }
    if (intraPreviewEl) {
      const sampleTitle = (this.state.previewTitle || '').trim() || 'Mon élément';
      intraPreviewEl.textContent =
        this.state.frequency > 1
          ? `Aperçu le même jour : « ${sampleTitle} », « (2) ${sampleTitle} »${this.state.frequency > 2 ? ` … « (${this.state.frequency}) ${sampleTitle} »` : ''}`
          : 'Une seule occurrence par jour actif (sans préfixe numérique).';
    }
    if (dynamicHintEl && (this.state.unit === 'mois' || this.state.unit === 'annee')) {
      dynamicHintEl.textContent = buildAnnualOrMonthlySubpanelHint(this.state);
    }
  }

  public render(): void {
    if (typeof document === 'undefined') return;
    const host = document.getElementById(this.hostId);
    if (!host) return;

    const u = this.state.unit;
    const isBulk = this.state.mode === 'bulk';
    const unitButtons: Array<{ value: BulkOrUnitSelection; label: string }> = isBulk
      ? [
          { value: '__keep__', label: 'Ne pas modifier' },
          { value: 'aucune', label: 'Aucune' },
          { value: 'jour', label: 'Jour' },
          { value: 'semaine', label: 'Semaine' },
          { value: 'mois', label: 'Mois' },
          { value: 'annee', label: 'Année' },
        ]
      : [
          { value: 'aucune', label: 'Aucune' },
          { value: 'jour', label: 'Jour' },
          { value: 'semaine', label: 'Semaine' },
          { value: 'mois', label: 'Mois' },
          { value: 'annee', label: 'Année' },
        ];

    const unitSegHtml = unitButtons
      .map((item) => {
        const active = item.value === u;
        return `<button type="button" class="rec-unit-btn ${active ? 'is-active' : ''}" role="radio" aria-checked="${active ? 'true' : 'false'}" data-rec-unit="${item.value}">${escapeHtml(item.label)}</button>`;
      })
      .join('');

    let detailsHtml = '';
    if (u !== 'aucune' && u !== '__keep__') {
      const freq = normalizePositiveRecurrenceInt(this.state.frequency, 1);
      const interval = normalizePositiveRecurrenceInt(this.state.interval, 1);
      const [singUnit, plurUnit] = INTERVAL_SUFFIX[u];
      const intervalWord = interval > 1 ? plurUnit : singUnit;
      const sampleTitle = (this.state.previewTitle || '').trim() || 'Mon élément';

      let subPanelHtml = '';
      if (u === 'jour') {
        subPanelHtml = `
          <div class="rec-subpanel" data-rec-subpanel="jour">
            <div class="rec-subpanel-hint" data-rec-intraday-preview="1">
              ${
                freq > 1
                  ? escapeHtml(
                      `Aperçu le même jour : « ${sampleTitle} », « (2) ${sampleTitle} »${
                        freq > 2 ? ` … « (${freq}) ${sampleTitle} »` : ''
                      }`
                    )
                  : 'Une seule occurrence par jour actif (sans préfixe numérique).'
              }
            </div>
          </div>`;
      } else if (u === 'semaine') {
        const dayChips = ISO_WEEKDAYS.map((wd) => {
          const selected = this.state.daysOfWeek.includes(wd);
          return `<button type="button" class="rec-chip-btn ${selected ? 'is-selected' : ''}" data-rec-weekday="${wd}" aria-pressed="${selected ? 'true' : 'false'}" title="${escapeHtml(FR_ISO_WEEKDAY_LABELS[wd])}">${escapeHtml(FR_ISO_WEEKDAY_SHORT[wd])}</button>`;
        }).join('');
        const weekHint =
          this.state.daysOfWeek.length === 0
            ? 'Aucun jour coché : répartition automatique à partir du jour de la date prévue.'
            : `${this.state.daysOfWeek.length} jour(s) sélectionné(s) — cliquez à nouveau pour tout décocher et activer la répartition automatique.`;
        subPanelHtml = `
          <div class="rec-subpanel" data-rec-subpanel="semaine">
            <div class="rec-subpanel-label">Jours actifs de la semaine <span class="rec-subpanel-muted">(optionnel)</span> :</div>
            <div class="rec-chip-row" role="group" aria-label="Jours de la semaine">${dayChips}</div>
            <div class="rec-subpanel-hint">${escapeHtml(weekHint)}</div>
          </div>`;
      } else if (u === 'mois' || u === 'annee') {
        let monthsHtml = '';
        if (u === 'annee') {
          const monthChips = MONTHS_OF_YEAR.map((m) => {
            const selected = this.state.months.includes(m);
            const shortLabel = FR_MONTH_NAMES_CAPITALIZED[m].slice(0, 4);
            return `<button type="button" class="rec-chip-btn ${selected ? 'is-selected' : ''}" data-rec-month="${m}" aria-pressed="${selected ? 'true' : 'false'}" title="${escapeHtml(FR_MONTH_NAMES_CAPITALIZED[m])}">${escapeHtml(shortLabel)}</button>`;
          }).join('');
          monthsHtml = `
            <div class="rec-subpanel-block">
              <div class="rec-subpanel-label">Mois actifs de l'année <span class="rec-subpanel-muted">(optionnel — sinon date anniversaire ou répartition sur l'année)</span> :</div>
              <div class="rec-chip-row rec-chip-row-months" role="group" aria-label="Mois de l'année">${monthChips}</div>
            </div>`;
        }

        const weekChips = WEEKS_OF_MONTH.map((w) => {
          const selected = this.state.weeksOfMonth.includes(w);
          const lbl = w === 5 ? '5e / dernière' : `${w}${w === 1 ? 're' : 'e'} sem.`;
          return `<button type="button" class="rec-chip-btn ${selected ? 'is-selected' : ''}" data-rec-week="${w}" aria-pressed="${selected ? 'true' : 'false'}" title="${escapeHtml(FR_WEEK_OF_MONTH_LABELS[w])} semaine du mois">${escapeHtml(lbl)}</button>`;
        }).join('');

        const perWeekRows = this.state.weeksOfMonth
          .map((w) => {
            const wKey = String(w);
            const activeDays = normalizeIsoWeekdayList(this.state.weekDaysMap[wKey]);
            const wdBtns = ISO_WEEKDAYS.map((wd) => {
              const sel = activeDays.includes(wd);
              return `<button type="button" class="rec-chip-btn rec-chip-btn-sm ${sel ? 'is-selected' : ''}" data-rec-map-week="${w}" data-rec-map-day="${wd}" aria-pressed="${sel ? 'true' : 'false'}" title="${escapeHtml(FR_WEEK_OF_MONTH_LABELS[w])} semaine — ${escapeHtml(FR_ISO_WEEKDAY_LABELS[wd])}">${escapeHtml(FR_ISO_WEEKDAY_SHORT[wd])}</button>`;
            }).join('');
            return `
              <div class="rec-week-map-row" data-rec-week-row="${w}">
                <span class="rec-week-map-title">${escapeHtml(FR_WEEK_OF_MONTH_LABELS[w])} sem. :</span>
                <div class="rec-chip-row" role="group" aria-label="Jours de la ${escapeHtml(FR_WEEK_OF_MONTH_LABELS[w])} semaine">${wdBtns}</div>
              </div>`;
          })
          .join('');

        subPanelHtml = `
          <div class="rec-subpanel" data-rec-subpanel="${u}">
            ${monthsHtml}
            <div class="rec-subpanel-block">
              <div class="rec-subpanel-label">Semaines du mois <span class="rec-subpanel-muted">(optionnel — sinon jour calendaire de la date prévue)</span> :</div>
              <div class="rec-chip-row" role="group" aria-label="Semaines du mois">${weekChips}</div>
              ${perWeekRows ? `<div class="rec-week-map-list">${perWeekRows}</div>` : ''}
            </div>
            <div class="rec-subpanel-hint" data-rec-dynamic-hint="1">${escapeHtml(buildAnnualOrMonthlySubpanelHint(this.state))}</div>
          </div>`;
      }

      const freqInputId = `${this.hostId}-freq`;
      const intervalInputId = `${this.hostId}-interval`;

      detailsHtml = `
        <div class="rec-numbers-grid">
          <div class="rec-num-field">
            <label class="rec-num-label" for="${escapeHtml(freqInputId)}">Fréquence</label>
            <div class="rec-num-inline">
              <div class="rec-stepper-group">
                <button type="button" class="rec-step-btn" data-rec-step="frequency:-1" aria-label="Diminuer la fréquence" title="Diminuer">−</button>
                <input type="number" id="${escapeHtml(freqInputId)}" class="form-input rec-num-input" data-rec-input="frequency" min="1" max="999" step="1" value="${freq}" aria-label="Fréquence (${escapeHtml(FREQ_UNIT_SUFFIX[u])})" />
                <button type="button" class="rec-step-btn" data-rec-step="frequency:1" aria-label="Augmenter la fréquence" title="Augmenter">+</button>
              </div>
              <span class="rec-num-suffix">${escapeHtml(FREQ_UNIT_SUFFIX[u])}</span>
            </div>
          </div>
          <div class="rec-num-field">
            <label class="rec-num-label" for="${escapeHtml(intervalInputId)}">Intervalle</label>
            <div class="rec-num-inline">
              <span class="rec-num-prefix">${escapeHtml(INTERVAL_PREFIX[u])}</span>
              <div class="rec-stepper-group">
                <button type="button" class="rec-step-btn" data-rec-step="interval:-1" aria-label="Diminuer l'intervalle" title="Diminuer">−</button>
                <input type="number" id="${escapeHtml(intervalInputId)}" class="form-input rec-num-input" data-rec-input="interval" min="1" max="999" step="1" value="${interval}" aria-label="Intervalle en ${escapeHtml(plurUnit)}" />
                <button type="button" class="rec-step-btn" data-rec-step="interval:1" aria-label="Augmenter l'intervalle" title="Augmenter">+</button>
              </div>
              <span class="rec-num-suffix" data-rec-interval-word>${escapeHtml(intervalWord)}</span>
            </div>
          </div>
        </div>
        ${subPanelHtml}
      `;
    }

    const probe = buildProbeElementFromDraft(this.state);
    const summaryText =
      u === '__keep__'
        ? 'La périodicité actuelle de chaque élément sélectionné est conservée.'
        : u === 'aucune'
        ? 'Élément ponctuel (aucune répétition automatique).'
        : formatRecurrenceHumanSummary(probe, AppState.refTables);
    const summaryId = this.hostId === 'element-recurrence-builder' ? 'element-form-rec-summary' : `${this.hostId}-summary`;

    host.innerHTML = `
      <div class="rec-builder-box">
        <div class="rec-unit-seg" role="radiogroup" aria-label="Unité de périodicité">
          ${unitSegHtml}
        </div>
        ${detailsHtml}
        <div class="rec-summary-banner" id="${escapeHtml(summaryId)}" aria-live="polite">
          <span class="rec-summary-kicker">Résumé :</span>
          <span data-rec-summary-text>${escapeHtml(summaryText)}</span>
        </div>
      </div>
    `;

    this.bindHostEvents(host);
  }

  private bindHostEvents(host: HTMLElement): void {
    host.querySelectorAll<HTMLButtonElement>('[data-rec-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = (btn.dataset.recUnit || 'aucune') as BulkOrUnitSelection;
        this.switchUnit(val);
      });
    });

    const freqInput = host.querySelector<HTMLInputElement>('[data-rec-input="frequency"]');
    if (freqInput) {
      const syncFreq = (clampDom: boolean) => {
        const parsed = Number(freqInput.value);
        const valid = Number.isFinite(parsed) && parsed >= 1 ? Math.min(999, Math.trunc(parsed)) : 1;
        if (clampDom || parsed < 1) {
          freqInput.value = String(valid);
        }
        this.state.frequency = valid;
        this.refreshLiveSummaryOnly();
        this.onChangeCallback?.(this.getState());
      };
      freqInput.addEventListener('input', () => {
        if (freqInput.value !== '' && Number(freqInput.value) < 1) {
          freqInput.value = '1';
        }
        if (freqInput.value !== '') syncFreq(false);
      });
      freqInput.addEventListener('change', () => syncFreq(true));
      freqInput.addEventListener('blur', () => syncFreq(true));
    }

    const intervalInput = host.querySelector<HTMLInputElement>('[data-rec-input="interval"]');
    if (intervalInput) {
      const syncInterval = (clampDom: boolean) => {
        const parsed = Number(intervalInput.value);
        const valid = Number.isFinite(parsed) && parsed >= 1 ? Math.min(999, Math.trunc(parsed)) : 1;
        if (clampDom || parsed < 1) {
          intervalInput.value = String(valid);
        }
        this.state.interval = valid;
        if (this.state.unit !== 'aucune' && this.state.unit !== '__keep__') {
          const [sing, plur] = INTERVAL_SUFFIX[this.state.unit];
          const wordEl = host.querySelector<HTMLElement>('[data-rec-interval-word]');
          if (wordEl) wordEl.textContent = valid > 1 ? plur : sing;
        }
        this.refreshLiveSummaryOnly();
        this.onChangeCallback?.(this.getState());
      };
      intervalInput.addEventListener('input', () => {
        if (intervalInput.value !== '' && Number(intervalInput.value) < 1) {
          intervalInput.value = '1';
        }
        if (intervalInput.value !== '') syncInterval(false);
      });
      intervalInput.addEventListener('change', () => syncInterval(true));
      intervalInput.addEventListener('blur', () => syncInterval(true));
    }

    host.querySelectorAll<HTMLButtonElement>('[data-rec-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [field, rawDelta] = String(btn.dataset.recStep || '').split(':');
        const delta = Number(rawDelta) || 0;
        if (field === 'frequency' && freqInput) {
          const next = Math.max(1, Math.min(999, (Number(freqInput.value) || 1) + delta));
          freqInput.value = String(next);
          freqInput.dispatchEvent(new Event('change'));
        } else if (field === 'interval' && intervalInput) {
          const next = Math.max(1, Math.min(999, (Number(intervalInput.value) || 1) + delta));
          intervalInput.value = String(next);
          intervalInput.dispatchEvent(new Event('change'));
        }
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-rec-weekday]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wd = Number(btn.dataset.recWeekday) as IsoWeekdayNumber;
        const exists = this.state.daysOfWeek.includes(wd);
        const nextDays = exists
          ? this.state.daysOfWeek.filter((d) => d !== wd)
          : [...this.state.daysOfWeek, wd];
        this.state.daysOfWeek = normalizeIsoWeekdayList(nextDays);
        if (this.state.daysOfWeek.length > 0) {
          this.state.frequency = this.state.daysOfWeek.length;
        }
        this.render();
        this.onChangeCallback?.(this.getState());
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-rec-month]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = Number(btn.dataset.recMonth) as MonthNumber;
        const exists = this.state.months.includes(m);
        const nextMonths = exists
          ? this.state.months.filter((x) => x !== m)
          : [...this.state.months, m];
        this.state.months = normalizeMonthsList(nextMonths);
        const selectedSlots = countSelectedSubSlotsForDraft(this.state);
        if (selectedSlots > 0) {
          this.state.frequency = selectedSlots;
        }
        this.render();
        this.onChangeCallback?.(this.getState());
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-rec-week]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = Number(btn.dataset.recWeek) as WeekOfMonthNumber;
        const wKey = String(w);
        const exists = this.state.weeksOfMonth.includes(w);
        if (exists) {
          this.state.weeksOfMonth = this.state.weeksOfMonth.filter((x) => x !== w);
          delete this.state.weekDaysMap[wKey];
          for (const k of Object.keys(this.state.weekDaysMap)) {
            if (k.endsWith(`:${w}`)) delete this.state.weekDaysMap[k];
          }
        } else {
          this.state.weeksOfMonth = normalizeWeeksOfMonthList([...this.state.weeksOfMonth, w]);
          const anchorWd = getIsoWeekdayFromIso(this.state.referenceDateIso) || 1;
          if (!this.state.weekDaysMap[wKey] || this.state.weekDaysMap[wKey].length === 0) {
            this.state.weekDaysMap[wKey] = [anchorWd];
          }
        }
        const selectedSlots = countSelectedSubSlotsForDraft(this.state);
        if (selectedSlots > 0) {
          this.state.frequency = selectedSlots;
        }
        this.render();
        this.onChangeCallback?.(this.getState());
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-rec-map-week]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wKey = String(btn.dataset.recMapWeek || '');
        const wd = Number(btn.dataset.recMapDay) as IsoWeekdayNumber;
        if (!wKey || !wd) return;
        const current = normalizeIsoWeekdayList(this.state.weekDaysMap[wKey]);
        const exists = current.includes(wd);
        let nextDays = exists ? current.filter((d) => d !== wd) : [...current, wd];
        if (nextDays.length === 0) {
          nextDays = [wd];
        }
        this.state.weekDaysMap[wKey] = normalizeIsoWeekdayList(nextDays);
        const selectedSlots = countSelectedSubSlotsForDraft(this.state);
        if (selectedSlots > 0) {
          this.state.frequency = selectedSlots;
        }
        this.render();
        this.onChangeCallback?.(this.getState());
      });
    });
  }
}

export function ensureRecurrenceBuilder(
  hostId: string,
  initialState: RecurrenceBuilderDraftState,
  onChange?: (state: RecurrenceBuilderDraftState) => void
): RecurrenceBuilderController {
  const existing = builderInstances.get(hostId);
  if (existing) {
    existing.setState(initialState);
    return existing;
  }
  const ctrl = new RecurrenceBuilderController(hostId, initialState, onChange);
  builderInstances.set(hostId, ctrl);
  ctrl.render();
  return ctrl;
}

export function getRecurrenceBuilder(hostId: string): RecurrenceBuilderController | undefined {
  return builderInstances.get(hostId);
}
