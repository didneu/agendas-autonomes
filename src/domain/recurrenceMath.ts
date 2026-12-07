/**
 * @file recurrenceMath.ts
 * @description Moteur mathématique calendaire déterministe du système de périodicité hiérarchique
 * (`aucune`, `jour`, `semaine`, `mois`, `annee`), formatage virtuel `(k) Titre` et résumés en langage naturel.
 */

import {
  type AgendaElement,
  type AgendaReferenceTables,
  type BusinessDaysConfig,
  type IsoWeekdayNumber,
  type MonthNumber,
  type RecurrenceUnit,
  type RecurrenceWeekDaysMap,
  type WeekOfMonthNumber,
  DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS,
  FR_ISO_WEEKDAY_LABELS,
  FR_MONTH_NAMES_CAPITALIZED,
  FR_WEEK_OF_MONTH_LABELS,
  adjustToNextBusinessDay,
  extractCalendarParts,
  formatDateISO,
  getNonWorkingDayIndices,
  parseIsoDateParts,
  parseStrictIsoUtcMs,
} from './datesAndIdentity.ts';
import {
  normalizeElementRecurrenceConfig,
  normalizeRecurrenceHorizonMonths,
} from './referenceTablesAndSchema.ts';

const MS_PER_UTC_DAY = 86_400_000;

export interface EffectiveRecurrenceSpec {
  isRecurring: boolean;
  unit: RecurrenceUnit;
  frequency: number;
  interval: number;
  daysOfWeek: IsoWeekdayNumber[];
  weeksOfMonth: WeekOfMonthNumber[];
  weekDaysMap: RecurrenceWeekDaysMap;
  months: MonthNumber[];
}

export interface TheoreticalOccurrenceSlot {
  theoreticalIso: string;
  occurrenceIndex: number;
  occurrenceTotal: number;
}

export function isCalendarLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInCalendarMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function makeUtcIsoDate(year: number, month1: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getIsoWeekdayFromIso(isoDate: string): IsoWeekdayNumber {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return 1;
  const utcDay = new Date(Date.UTC(parts.y, parts.m - 1, parts.d)).getUTCDay();
  return (utcDay === 0 ? 7 : utcDay) as IsoWeekdayNumber;
}

function getMondayOfIsoWeekUtcMs(isoDate: string): number | null {
  const ms = parseStrictIsoUtcMs(isoDate);
  if (ms === null) return null;
  const wd = getIsoWeekdayFromIso(isoDate);
  return ms - (wd - 1) * MS_PER_UTC_DAY;
}

function utcMsToIso(utcMs: number): string {
  const d = new Date(utcMs);
  return makeUtcIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Résout la date exacte de la N-ième occurrence (1..4, ou 5 = 5e / dernière occurrence effective du mois)
 * d'un jour de semaine ISO (`1 = Lundi .. 7 = Dimanche`) dans un mois donné (`month1 = 1..12`),
 * sans jamais déborder sur le mois suivant.
 */
export function resolveNthWeekdayInMonthIso(
  year: number,
  month1: number,
  weekNum: WeekOfMonthNumber,
  isoWeekday: IsoWeekdayNumber
): string {
  const firstIso = makeUtcIsoDate(year, month1, 1);
  const firstWd = getIsoWeekdayFromIso(firstIso);
  const firstDayNum = 1 + ((isoWeekday - firstWd + 7) % 7);
  if (weekNum <= 4) {
    return makeUtcIsoDate(year, month1, firstDayNum + (weekNum - 1) * 7);
  }
  const dim = daysInCalendarMonth(year, month1);
  const fifthDayNum = firstDayNum + 4 * 7;
  const resolvedDay = fifthDayNum <= dim ? fifthDayNum : firstDayNum + 3 * 7;
  return makeUtcIsoDate(year, month1, resolvedDay);
}

/**
 * Résout la spécification effective de récurrence d'un élément selon le système des unités de périodicité.
 */
export function resolveEffectiveRecurrenceSpec(
  element: Partial<AgendaElement> | null | undefined,
  _refTables?: Partial<AgendaReferenceTables> | null
): EffectiveRecurrenceSpec {
  if (!element) {
    return {
      isRecurring: false,
      unit: 'aucune',
      frequency: 1,
      interval: 1,
      daysOfWeek: [],
      weeksOfMonth: [],
      weekDaysMap: {},
      months: [],
    };
  }

  const normalized = normalizeElementRecurrenceConfig(element);
  if (normalized.recurrence_unit === 'aucune') {
    return {
      isRecurring: false,
      unit: 'aucune',
      frequency: 1,
      interval: 1,
      daysOfWeek: [],
      weeksOfMonth: [],
      weekDaysMap: {},
      months: [],
    };
  }

  return {
    isRecurring: true,
    unit: normalized.recurrence_unit,
    frequency: normalized.recurrence_frequency,
    interval: normalized.recurrence_interval,
    daysOfWeek: normalized.recurrence_days_of_week,
    weeksOfMonth: normalized.recurrence_weeks_of_month,
    weekDaysMap: normalized.recurrence_week_days_map,
    months: normalized.recurrence_months,
  };
}

export function isElementEffectivelyRecurring(
  element: Partial<AgendaElement> | null | undefined,
  refTables?: Partial<AgendaReferenceTables> | null
): boolean {
  return resolveEffectiveRecurrenceSpec(element, refTables).unit !== 'aucune';
}

const AVG_WEEKDAY_OCCURRENCES_PER_MONTH = 365.2425 / 84;

/**
 * Calcule le nombre effectif d'occurrences produites par période active (jour, semaine, mois ou année),
 * en cohérence stricte avec `generateTheoreticalOccurrenceSlots` lorsque des sous-sélections
 * (`daysOfWeek`, `weeksOfMonth`, `weekDaysMap`, `months`) produisent davantage d'occurrences que `frequency`.
 */
export function computeEffectiveRecurrenceFrequencyPerCycle(
  spec: EffectiveRecurrenceSpec
): number {
  if (!spec || !spec.isRecurring || spec.unit === 'aucune') {
    return 0;
  }
  const rawFreq = Math.max(1, spec.frequency);

  if (spec.unit === 'jour') {
    return rawFreq;
  }

  if (spec.unit === 'semaine') {
    const slotCount = spec.daysOfWeek.length > 0 ? spec.daysOfWeek.length : 1;
    return Math.max(slotCount, rawFreq);
  }

  if (spec.unit === 'mois') {
    if (spec.weeksOfMonth.length > 0) {
      let slotCount = 0;
      for (const w of spec.weeksOfMonth) {
        const mapped = spec.weekDaysMap[String(w)];
        const activeCount =
          mapped && mapped.length > 0
            ? mapped.length
            : Math.max(1, spec.daysOfWeek.length);
        slotCount += activeCount;
      }
      return Math.max(slotCount, rawFreq);
    }
    if (spec.daysOfWeek.length > 0) {
      return Math.max(spec.daysOfWeek.length * AVG_WEEKDAY_OCCURRENCES_PER_MONTH, rawFreq);
    }
    return rawFreq;
  }

  if (spec.unit === 'annee') {
    if (spec.months.length > 0) {
      if (spec.weeksOfMonth.length > 0) {
        let slotCount = 0;
        for (const m of spec.months) {
          for (const w of spec.weeksOfMonth) {
            const mwDays = spec.weekDaysMap[`${m}:${w}`];
            const wDays =
              mwDays && mwDays.length > 0
                ? mwDays
                : spec.weekDaysMap[String(w)] && spec.weekDaysMap[String(w)].length > 0
                  ? spec.weekDaysMap[String(w)]
                  : spec.daysOfWeek;
            slotCount += Math.max(1, wDays.length);
          }
        }
        return Math.max(slotCount, rawFreq);
      }
      if (spec.daysOfWeek.length > 0) {
        return Math.max(
          spec.months.length * spec.daysOfWeek.length * AVG_WEEKDAY_OCCURRENCES_PER_MONTH,
          rawFreq
        );
      }
      return Math.max(spec.months.length, rawFreq);
    }

    if (spec.weeksOfMonth.length > 0) {
      let slotCount = 0;
      for (const w of spec.weeksOfMonth) {
        const mapped = spec.weekDaysMap[String(w)];
        const activeCount =
          mapped && mapped.length > 0
            ? mapped.length
            : Math.max(1, spec.daysOfWeek.length);
        slotCount += activeCount;
      }
      return Math.max(slotCount, rawFreq);
    }

    if (spec.daysOfWeek.length > 0) {
      return Math.max(spec.daysOfWeek.length * AVG_WEEKDAY_OCCURRENCES_PER_MONTH, rawFreq);
    }
    return rawFreq;
  }

  return rawFreq;
}

/**
 * Formate virtuellement le titre affiché d'un élément sans jamais altérer `titre_element` stocké :
 * - Élément initial ou occurrence unique sur sa journée (`occurrence_total <= 1`) : titre inchangé.
 * - Toute occurrence générée au-delà de l'élément initial lors d'occurrences intra-journalières multiples
 *   (`isVirtualRecurrence && occurrence_total > 1`) : préfixée par `(<numéro_occurrence>) ` (ex. `(2) Prendre médicament`).
 */
export function formatElementDisplayTitle(
  element: Pick<AgendaElement, 'titre_element' | 'isVirtualRecurrence' | 'occurrence_index' | 'occurrence_total'> | null | undefined
): string {
  if (!element) return '';
  const rawTitle = String(element.titre_element ?? '');
  if (
    element.isVirtualRecurrence &&
    typeof element.occurrence_total === 'number' &&
    element.occurrence_total > 1
  ) {
    const idx =
      typeof element.occurrence_index === 'number' && Number.isFinite(element.occurrence_index) && element.occurrence_index >= 1
        ? Math.trunc(element.occurrence_index)
        : 2;
    return `(${idx}) ${rawTitle}`;
  }
  return rawTitle;
}

function joinFrenchNaturalList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} et ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}

function formatWeekOrdinalDayPhrase(
  weekNum: WeekOfMonthNumber,
  days: IsoWeekdayNumber[],
  fallbackDay?: IsoWeekdayNumber
): string {
  const effectiveDays = days.length > 0 ? days : fallbackDay ? [fallbackDay] : [];
  const ordLabel =
    weekNum === 1
      ? '1er'
      : weekNum === 5
        ? 'dernier'
        : `${weekNum}e`;
  if (effectiveDays.length === 0) {
    return `${FR_WEEK_OF_MONTH_LABELS[weekNum]} semaine`;
  }
  const parts = effectiveDays.map((d) => `le ${ordLabel} ${FR_ISO_WEEKDAY_LABELS[d].toLowerCase()}`);
  return joinFrenchNaturalList(parts);
}

/**
 * Génère un résumé clair en langage naturel de la règle de périodicité configurée
 * (ex. : « Tous les 2 mois, le 1er lundi et le 3e mercredi » ou « 2 fois par jour, tous les 3 jours »).
 */
export function formatRecurrenceHumanSummary(
  element: Partial<AgendaElement> | null | undefined,
  refTables?: Partial<AgendaReferenceTables> | null
): string {
  const spec = resolveEffectiveRecurrenceSpec(element, refTables);
  if (spec.unit === 'aucune') {
    return 'Aucune récurrence (élément ponctuel)';
  }

  const d0Parts = parseIsoDateParts(element?.date_prevue);
  const d0Weekday = element?.date_prevue && d0Parts ? getIsoWeekdayFromIso(element.date_prevue) : undefined;

  if (spec.unit === 'jour') {
    const freqPart = spec.frequency > 1 ? `${spec.frequency} fois par jour` : 'Chaque jour';
    const intervalPart =
      spec.interval === 1
        ? spec.frequency > 1
          ? 'tous les jours'
          : ''
        : `tous les ${spec.interval} jours`;
    return [freqPart, intervalPart].filter(Boolean).join(', ');
  }

  if (spec.unit === 'semaine') {
    const intervalPart =
      spec.interval === 1 ? 'Chaque semaine' : `Toutes les ${spec.interval} semaines`;
    if (spec.daysOfWeek.length > 0) {
      const dayLabels = spec.daysOfWeek.map((d) => FR_ISO_WEEKDAY_LABELS[d].toLowerCase());
      const extraPerDay =
        spec.frequency > spec.daysOfWeek.length
          ? ` (${spec.frequency} occurrences / semaine)`
          : '';
      return `${intervalPart}, le ${joinFrenchNaturalList(dayLabels)}${extraPerDay}`;
    }
    if (spec.frequency > 1) {
      return `${spec.frequency} fois par semaine, ${intervalPart.toLowerCase()}`;
    }
    if (d0Weekday) {
      return `${intervalPart}, le ${FR_ISO_WEEKDAY_LABELS[d0Weekday].toLowerCase()}`;
    }
    return intervalPart;
  }

  if (spec.unit === 'mois') {
    const intervalPart = spec.interval === 1 ? 'Chaque mois' : `Tous les ${spec.interval} mois`;
    if (spec.weeksOfMonth.length > 0) {
      let monthSlotCount = 0;
      const phrases = spec.weeksOfMonth.map((w) => {
        const wDays = spec.weekDaysMap[String(w)] || spec.daysOfWeek;
        monthSlotCount += Math.max(1, wDays.length);
        return formatWeekOrdinalDayPhrase(w, wDays, d0Weekday);
      });
      const extraPerMonth =
        spec.frequency > monthSlotCount ? ` (${spec.frequency} occurrences / mois)` : '';
      return `${intervalPart}, ${joinFrenchNaturalList(phrases)}${extraPerMonth}`;
    }
    if (spec.frequency > 1) {
      return `${spec.frequency} fois par mois, ${intervalPart.toLowerCase()}`;
    }
    if (d0Parts) {
      const dayLabel = d0Parts.d === 1 ? 'le 1er' : `le ${d0Parts.d}`;
      return `${intervalPart}, ${dayLabel}`;
    }
    return intervalPart;
  }

  // spec.unit === 'annee'
  const intervalPart = spec.interval === 1 ? 'Chaque année' : `Tous les ${spec.interval} ans`;
  if (spec.months.length > 0) {
    const monthNames = spec.months.map((m) => FR_MONTH_NAMES_CAPITALIZED[m].toLowerCase());
    const monthsText = `en ${joinFrenchNaturalList(monthNames)}`;
    let annualSlotCount = 0;
    let scheduleText = monthsText;

    if (spec.weeksOfMonth.length > 0) {
      const hasMonthSpecificWeekDays = spec.months.some((m) =>
        spec.weeksOfMonth.some((w) => {
          const mw = spec.weekDaysMap[`${m}:${w}`];
          return Array.isArray(mw) && mw.length > 0;
        })
      );
      if (hasMonthSpecificWeekDays) {
        const perMonthPhrases = spec.months.map((m) => {
          const mName = FR_MONTH_NAMES_CAPITALIZED[m].toLowerCase();
          const mWeekPhrases = spec.weeksOfMonth.map((w) => {
            const mw = spec.weekDaysMap[`${m}:${w}`];
            const wDays = mw && mw.length > 0 ? mw : spec.weekDaysMap[String(w)] || spec.daysOfWeek;
            annualSlotCount += Math.max(1, wDays.length);
            return formatWeekOrdinalDayPhrase(w, wDays, d0Weekday);
          });
          return `en ${mName} (${joinFrenchNaturalList(mWeekPhrases)})`;
        });
        scheduleText = joinFrenchNaturalList(perMonthPhrases);
      } else {
        let perMonthSlots = 0;
        const weekPhrases = spec.weeksOfMonth.map((w) => {
          const wDays = spec.weekDaysMap[String(w)] || spec.daysOfWeek;
          perMonthSlots += Math.max(1, wDays.length);
          return formatWeekOrdinalDayPhrase(w, wDays, d0Weekday);
        });
        annualSlotCount = spec.months.length * perMonthSlots;
        scheduleText = `${monthsText} (${joinFrenchNaturalList(weekPhrases)})`;
      }
    } else {
      annualSlotCount = spec.months.length;
      if (d0Parts) {
        const dayLabel = d0Parts.d === 1 ? 'le 1er' : `le ${d0Parts.d}`;
        scheduleText = `${dayLabel} (${monthsText})`;
      }
    }

    if (spec.frequency > annualSlotCount) {
      return `${spec.frequency} fois par an, ${intervalPart.toLowerCase()}, ${scheduleText}`;
    }
    if (spec.frequency > 1) {
      return `${intervalPart}, ${scheduleText} (${spec.frequency} fois par an)`;
    }
    return `${intervalPart}, ${scheduleText}`;
  }

  if (spec.weeksOfMonth.length > 0) {
    let annualSlotCount = 0;
    const weekPhrases = spec.weeksOfMonth.map((w) => {
      const wDays = spec.weekDaysMap[String(w)] || spec.daysOfWeek;
      annualSlotCount += Math.max(1, wDays.length);
      return formatWeekOrdinalDayPhrase(w, wDays, d0Weekday);
    });
    const anchorMonthName = d0Parts
      ? FR_MONTH_NAMES_CAPITALIZED[d0Parts.m as MonthNumber]?.toLowerCase() || ''
      : '';
    const scheduleText = anchorMonthName
      ? `en ${anchorMonthName} (${joinFrenchNaturalList(weekPhrases)})`
      : joinFrenchNaturalList(weekPhrases);
    if (spec.frequency > annualSlotCount) {
      return `${spec.frequency} fois par an, ${intervalPart.toLowerCase()}, ${scheduleText}`;
    }
    if (spec.frequency > 1) {
      return `${intervalPart}, ${scheduleText} (${spec.frequency} fois par an)`;
    }
    return `${intervalPart}, ${scheduleText}`;
  }

  if (spec.frequency > 1) {
    if (d0Parts) {
      const dayLabel = d0Parts.d === 1 ? '1er' : String(d0Parts.d);
      const monthName = FR_MONTH_NAMES_CAPITALIZED[d0Parts.m as MonthNumber]?.toLowerCase() || '';
      const anchorPhrase = `${dayLabel} ${monthName}`.trim();
      return `${spec.frequency} fois par an, ${intervalPart.toLowerCase()} (à partir du ${anchorPhrase})`;
    }
    return `${spec.frequency} fois par an, ${intervalPart.toLowerCase()}`;
  }
  if (d0Parts) {
    const dayLabel = d0Parts.d === 1 ? '1er' : String(d0Parts.d);
    const monthName = FR_MONTH_NAMES_CAPITALIZED[d0Parts.m as MonthNumber]?.toLowerCase() || '';
    return `${intervalPart}, le ${dayLabel} ${monthName}`.trim();
  }
  return intervalPart;
}

/**
 * Retourne un libellé court lisible pour les badges et tableaux de gestion.
 */
export function formatRecurrenceShortLabel(
  element: Partial<AgendaElement> | null | undefined,
  refTables?: Partial<AgendaReferenceTables> | null
): string {
  if (!element) return 'Unique';
  const spec = resolveEffectiveRecurrenceSpec(element, refTables);
  if (spec.unit === 'aucune') {
    return 'Unique';
  }
  const hasSubSelections =
    spec.daysOfWeek.length > 0 || spec.weeksOfMonth.length > 0 || spec.months.length > 0;
  if (!hasSubSelections && spec.frequency === 1) {
    if (spec.unit === 'jour' && spec.interval === 1) return 'Quotidien';
    if (spec.unit === 'semaine' && spec.interval === 1) return 'Hebdomadaire';
    if (spec.unit === 'semaine' && spec.interval === 2) return 'Bi-hebdomadaire';
    if (spec.unit === 'mois' && spec.interval === 1) return 'Mensuel';
    if (spec.unit === 'annee' && spec.interval === 1) return 'Annuel';
  }
  return formatRecurrenceHumanSummary(element, refTables);
}

/**
 * Calcule la date de fin de projection selon `recurrence_projection_horizon_months` (1..60 mois).
 */
export function computeRecurrenceHorizonEndDate(
  baseDate: Date,
  horizonMonths?: unknown
): Date {
  const safeMonths = normalizeRecurrenceHorizonMonths(
    horizonMonths,
    DEFAULT_RECURRENCE_PROJECTION_HORIZON_MONTHS
  );
  const parts = extractCalendarParts(baseDate);
  const targetTotalMonths = parts.y * 12 + parts.m + safeMonths;
  const endY = Math.floor(targetTotalMonths / 12);
  const endM0 = targetTotalMonths % 12;
  const maxDay = daysInCalendarMonth(endY, endM0 + 1);
  return new Date(endY, endM0, Math.min(parts.d, maxDay), 23, 59, 59, 999);
}

function appendDistributedSlotsForDates(
  orderedUniqueDates: string[],
  targetFrequency: number,
  d0Iso: string,
  minQueryIso: string,
  maxQueryIso: string,
  out: TheoreticalOccurrenceSlot[]
): void {
  const K = orderedUniqueDates.length;
  if (K === 0) return;
  const effectiveFreq = Math.max(K, targetFrequency);
  const basePerDay = Math.floor(effectiveFreq / K);
  const remainder = effectiveFreq % K;

  for (let idx = 0; idx < K; idx++) {
    const iso = orderedUniqueDates[idx];
    if (iso < d0Iso || iso < minQueryIso || iso > maxQueryIso) continue;
    const countOnDay = basePerDay + (idx < remainder ? 1 : 0);
    for (let s = 1; s <= countOnDay; s++) {
      out.push({
        theoreticalIso: iso,
        occurrenceIndex: s,
        occurrenceTotal: countOnDay,
      });
    }
  }
}

function appendCountMapSlots(
  countsByIso: Map<string, number>,
  d0Iso: string,
  minQueryIso: string,
  maxQueryIso: string,
  out: TheoreticalOccurrenceSlot[]
): void {
  const sortedIsos = Array.from(countsByIso.keys()).sort();
  for (const iso of sortedIsos) {
    if (iso < d0Iso || iso < minQueryIso || iso > maxQueryIso) continue;
    const countOnDay = countsByIso.get(iso) || 0;
    for (let s = 1; s <= countOnDay; s++) {
      out.push({
        theoreticalIso: iso,
        occurrenceIndex: s,
        occurrenceTotal: countOnDay,
      });
    }
  }
}

function collectMonthSelectedDates(
  year: number,
  month1: number,
  weeksOfMonth: WeekOfMonthNumber[],
  weekDaysMap: RecurrenceWeekDaysMap,
  fallbackDaysOfWeek: IsoWeekdayNumber[],
  d0DayOfMonth: number,
  d0Weekday: IsoWeekdayNumber
): string[] {
  const dateSet = new Set<string>();
  if (weeksOfMonth.length > 0) {
    for (const w of weeksOfMonth) {
      const mwDays = weekDaysMap[`${month1}:${w}`];
      const mappedDays = mwDays && mwDays.length > 0 ? mwDays : weekDaysMap[String(w)];
      const activeDays =
        mappedDays && mappedDays.length > 0
          ? mappedDays
          : fallbackDaysOfWeek.length > 0
            ? fallbackDaysOfWeek
            : [d0Weekday];
      for (const wd of activeDays) {
        dateSet.add(resolveNthWeekdayInMonthIso(year, month1, w, wd));
      }
    }
    return Array.from(dateSet).sort();
  }

  if (fallbackDaysOfWeek.length > 0) {
    const dim = daysInCalendarMonth(year, month1);
    const wanted = new Set<IsoWeekdayNumber>(fallbackDaysOfWeek);
    for (let d = 1; d <= dim; d++) {
      const iso = makeUtcIsoDate(year, month1, d);
      if (wanted.has(getIsoWeekdayFromIso(iso))) {
        dateSet.add(iso);
      }
    }
    return Array.from(dateSet).sort();
  }

  const dim = daysInCalendarMonth(year, month1);
  return [makeUtcIsoDate(year, month1, Math.min(d0DayOfMonth, dim))];
}

/**
 * Génère de manière déterministe tous les créneaux théoriques (`[minQueryIso .. maxQueryIso]`)
 * jamais antérieurs à `D_0` (`element.date_prevue`), avant application du report des jours non prestés.
 */
export function generateTheoreticalOccurrenceSlots(
  element: Partial<AgendaElement>,
  periodStartIso: string,
  periodEndIso: string,
  refTables?: Partial<AgendaReferenceTables> | null
): TheoreticalOccurrenceSlot[] {
  const slots: TheoreticalOccurrenceSlot[] = [];
  const d0Iso = String(element?.date_prevue || '').trim();
  const d0Parts = parseIsoDateParts(d0Iso);
  const d0Ms = parseStrictIsoUtcMs(d0Iso);
  const endMs = parseStrictIsoUtcMs(periodEndIso);
  const rawStartMs = parseStrictIsoUtcMs(periodStartIso);
  if (!d0Parts || d0Ms === null || endMs === null || rawStartMs === null) {
    return slots;
  }
  if (endMs < d0Ms) {
    return slots;
  }

  const spec = resolveEffectiveRecurrenceSpec(element, refTables);
  if (spec.unit === 'aucune') {
    return slots;
  }

  // Marge amont de 10 jours pour capturer les occurrences théoriques juste avant periodStartIso
  // qu'un report ouvré amènerait dans [periodStartIso .. periodEndIso] (tout en restant >= d0Iso).
  const lookbackMs = Math.max(d0Ms, rawStartMs - 10 * MS_PER_UTC_DAY);
  const minQueryIso = utcMsToIso(lookbackMs);
  const maxQueryIso = periodEndIso;
  const d0Weekday = getIsoWeekdayFromIso(d0Iso);

  if (spec.unit === 'jour') {
    const stepMs = spec.interval * MS_PER_UTC_DAY;
    const firstK = lookbackMs > d0Ms ? Math.max(0, Math.floor((lookbackMs - d0Ms) / stepMs)) : 0;
    const maxK = Math.floor((endMs - d0Ms) / stepMs);
    const maxSafeIterations = 25_000;
    for (let k = firstK, count = 0; k <= maxK && count < maxSafeIterations; k++, count++) {
      const occIso = utcMsToIso(d0Ms + k * stepMs);
      if (occIso < d0Iso || occIso < minQueryIso) continue;
      if (occIso > maxQueryIso) break;
      for (let s = 1; s <= spec.frequency; s++) {
        slots.push({
          theoreticalIso: occIso,
          occurrenceIndex: s,
          occurrenceTotal: spec.frequency,
        });
      }
    }
    return slots;
  }

  if (spec.unit === 'semaine') {
    const monday0Ms = getMondayOfIsoWeekUtcMs(d0Iso);
    if (monday0Ms === null) return slots;
    const cycleMs = spec.interval * 7 * MS_PER_UTC_DAY;
    const firstW = lookbackMs > monday0Ms ? Math.max(0, Math.floor((lookbackMs - monday0Ms) / cycleMs)) : 0;
    const maxW = Math.floor((endMs - monday0Ms) / cycleMs) + 1;
    const maxSafeWeeks = 5_000;

    for (let w = firstW, iter = 0; w <= maxW && iter < maxSafeWeeks; w++, iter++) {
      const weekMondayMs = monday0Ms + w * cycleMs;
      if (weekMondayMs > endMs) break;

      if (spec.daysOfWeek.length > 0) {
        const weekDates = spec.daysOfWeek.map((wd) => utcMsToIso(weekMondayMs + (wd - 1) * MS_PER_UTC_DAY));
        appendDistributedSlotsForDates(weekDates, spec.frequency, d0Iso, minQueryIso, maxQueryIso, slots);
      } else if (spec.frequency === 1) {
        const iso = utcMsToIso(weekMondayMs + (d0Weekday - 1) * MS_PER_UTC_DAY);
        if (iso >= d0Iso && iso >= minQueryIso && iso <= maxQueryIso) {
          slots.push({ theoreticalIso: iso, occurrenceIndex: 1, occurrenceTotal: 1 });
        }
      } else {
        const countsByIso = new Map<string, number>();
        for (let i = 0; i < spec.frequency; i++) {
          const offset = Math.floor((i * 7) / spec.frequency);
          const wdIdx0 = (d0Weekday - 1 + offset) % 7;
          const iso = utcMsToIso(weekMondayMs + wdIdx0 * MS_PER_UTC_DAY);
          countsByIso.set(iso, (countsByIso.get(iso) || 0) + 1);
        }
        appendCountMapSlots(countsByIso, d0Iso, minQueryIso, maxQueryIso, slots);
      }
    }
    return slots;
  }

  if (spec.unit === 'mois') {
    const baseMonthIndex = d0Parts.y * 12 + (d0Parts.m - 1);
    const lookbackParts = parseIsoDateParts(minQueryIso)!;
    const endParts = parseIsoDateParts(maxQueryIso)!;
    const minMonthIdx = lookbackParts.y * 12 + (lookbackParts.m - 1);
    const maxMonthIdx = endParts.y * 12 + (endParts.m - 1);
    const firstK =
      minMonthIdx > baseMonthIndex
        ? Math.max(0, Math.floor((minMonthIdx - baseMonthIndex) / spec.interval))
        : 0;
    const maxK = Math.floor((maxMonthIdx - baseMonthIndex) / spec.interval) + 1;
    const maxSafeMonths = 1_200;

    for (let k = firstK, iter = 0; k <= maxK && iter < maxSafeMonths; k++, iter++) {
      const targetMonthIdx = baseMonthIndex + k * spec.interval;
      if (targetMonthIdx > maxMonthIdx) break;
      const targetYear = Math.floor(targetMonthIdx / 12);
      const targetMonth1 = (targetMonthIdx % 12) + 1;

      if (spec.weeksOfMonth.length > 0 || spec.daysOfWeek.length > 0) {
        const monthDates = collectMonthSelectedDates(
          targetYear,
          targetMonth1,
          spec.weeksOfMonth,
          spec.weekDaysMap,
          spec.daysOfWeek,
          d0Parts.d,
          d0Weekday
        );
        appendDistributedSlotsForDates(monthDates, spec.frequency, d0Iso, minQueryIso, maxQueryIso, slots);
      } else if (spec.frequency === 1) {
        const dim = daysInCalendarMonth(targetYear, targetMonth1);
        const iso = makeUtcIsoDate(targetYear, targetMonth1, Math.min(d0Parts.d, dim));
        if (iso >= d0Iso && iso >= minQueryIso && iso <= maxQueryIso) {
          slots.push({ theoreticalIso: iso, occurrenceIndex: 1, occurrenceTotal: 1 });
        }
      } else {
        const dim = daysInCalendarMonth(targetYear, targetMonth1);
        const anchorDay = Math.min(d0Parts.d, dim);
        const countsByIso = new Map<string, number>();
        for (let i = 0; i < spec.frequency; i++) {
          const offset = Math.floor((i * dim) / spec.frequency);
          const dayNum = ((anchorDay - 1 + offset) % dim) + 1;
          const iso = makeUtcIsoDate(targetYear, targetMonth1, dayNum);
          countsByIso.set(iso, (countsByIso.get(iso) || 0) + 1);
        }
        appendCountMapSlots(countsByIso, d0Iso, minQueryIso, maxQueryIso, slots);
      }
    }
    return slots;
  }

  // spec.unit === 'annee'
  const lookbackParts = parseIsoDateParts(minQueryIso)!;
  const endParts = parseIsoDateParts(maxQueryIso)!;
  const firstK =
    lookbackParts.y > d0Parts.y
      ? Math.max(0, Math.floor((lookbackParts.y - 1 - d0Parts.y) / spec.interval))
      : 0;
  const maxK = Math.floor((endParts.y - d0Parts.y) / spec.interval) + 1;
  const maxSafeYears = 300;

  for (let k = firstK, iter = 0; k <= maxK && iter < maxSafeYears; k++, iter++) {
    const targetYear = d0Parts.y + k * spec.interval;
    if (targetYear > endParts.y) break;

    if (spec.months.length > 0) {
      const yearDates: string[] = [];
      const seenYearDates = new Set<string>();
      for (const m1 of spec.months) {
        const mDates = collectMonthSelectedDates(
          targetYear,
          m1,
          spec.weeksOfMonth,
          spec.weekDaysMap,
          spec.daysOfWeek,
          d0Parts.d,
          d0Weekday
        );
        for (const iso of mDates) {
          if (!seenYearDates.has(iso)) {
            seenYearDates.add(iso);
            yearDates.push(iso);
          }
        }
      }
      yearDates.sort();
      appendDistributedSlotsForDates(yearDates, spec.frequency, d0Iso, minQueryIso, maxQueryIso, slots);
    } else if (spec.weeksOfMonth.length > 0 || spec.daysOfWeek.length > 0) {
      const monthDates = collectMonthSelectedDates(
        targetYear,
        d0Parts.m,
        spec.weeksOfMonth,
        spec.weekDaysMap,
        spec.daysOfWeek,
        d0Parts.d,
        d0Weekday
      );
      appendDistributedSlotsForDates(monthDates, spec.frequency, d0Iso, minQueryIso, maxQueryIso, slots);
    } else if (spec.frequency === 1) {
      const dim = daysInCalendarMonth(targetYear, d0Parts.m);
      const iso = makeUtcIsoDate(targetYear, d0Parts.m, Math.min(d0Parts.d, dim));
      if (iso >= d0Iso && iso >= minQueryIso && iso <= maxQueryIso) {
        slots.push({ theoreticalIso: iso, occurrenceIndex: 1, occurrenceTotal: 1 });
      }
    } else {
      const countsByIso = new Map<string, number>();
      if (spec.frequency <= 12 && 12 % spec.frequency === 0) {
        const stepMonths = 12 / spec.frequency;
        const baseMonth0 = targetYear * 12 + (d0Parts.m - 1);
        for (let i = 0; i < spec.frequency; i++) {
          const totalMonth0 = baseMonth0 + i * stepMonths;
          const occYear = Math.floor(totalMonth0 / 12);
          const occMonth1 = (totalMonth0 % 12) + 1;
          const occDay = Math.min(d0Parts.d, daysInCalendarMonth(occYear, occMonth1));
          const iso = makeUtcIsoDate(occYear, occMonth1, occDay);
          countsByIso.set(iso, (countsByIso.get(iso) || 0) + 1);
        }
      } else {
        const dimAnchor = daysInCalendarMonth(targetYear, d0Parts.m);
        const anchorMs = Date.UTC(targetYear, d0Parts.m - 1, Math.min(d0Parts.d, dimAnchor));
        const nextAnnivYear = targetYear + 1;
        const dimNext = daysInCalendarMonth(nextAnnivYear, d0Parts.m);
        const nextAnchorMs = Date.UTC(nextAnnivYear, d0Parts.m - 1, Math.min(d0Parts.d, dimNext));
        const cycleDays = Math.max(365, Math.round((nextAnchorMs - anchorMs) / MS_PER_UTC_DAY));
        for (let i = 0; i < spec.frequency; i++) {
          const offsetDays = Math.floor((i * cycleDays) / spec.frequency);
          const iso = utcMsToIso(anchorMs + offsetDays * MS_PER_UTC_DAY);
          countsByIso.set(iso, (countsByIso.get(iso) || 0) + 1);
        }
      }
      appendCountMapSlots(countsByIso, d0Iso, minQueryIso, maxQueryIso, slots);
    }
  }

  return slots;
}

/**
 * Calcule la prochaine date d'occurrence active strictement postérieure à `afterDateIso`
 * (ou la prochaine date d'occurrence >= `fromDateIso` pour le tri `prochaine_occurrence`),
 * en tenant compte des jours non prestés.
 */
export function computeNextActiveOccurrenceIso(
  element: Partial<AgendaElement>,
  referenceDateIso: string,
  options?: {
    strictlyAfter?: boolean;
    config?: BusinessDaysConfig;
    refTables?: Partial<AgendaReferenceTables> | null;
  }
): string {
  const strictlyAfter = options?.strictlyAfter ?? false;
  const config = options?.config;
  const refTables = options?.refTables;
  const baseDateIso = String(element?.date_prevue || '').trim();
  const refParts = parseIsoDateParts(referenceDateIso) || parseIsoDateParts(baseDateIso);
  if (!refParts) return baseDateIso;

  const spec = resolveEffectiveRecurrenceSpec(element, refTables);
  if (spec.unit === 'aucune') {
    return baseDateIso;
  }

  if (!strictlyAfter && baseDateIso && baseDateIso >= referenceDateIso) {
    return baseDateIso;
  }

  const effectiveAnchorElement: Partial<AgendaElement> = {
    ...element,
    date_prevue: baseDateIso && parseIsoDateParts(baseDateIso) ? baseDateIso : referenceDateIso,
  };

  const searchHorizonYears = Math.max(2, spec.unit === 'annee' ? spec.interval * 2 + 1 : Math.ceil(spec.interval / 6) + 2);
  const maxEndIso = makeUtcIsoDate(refParts.y + searchHorizonYears, refParts.m, Math.min(28, refParts.d));
  const nonWorkingSet = getNonWorkingDayIndices(config);

  const slots = generateTheoreticalOccurrenceSlots(
    effectiveAnchorElement,
    referenceDateIso,
    maxEndIso,
    refTables
  );

  for (const slot of slots) {
    if (strictlyAfter && slot.theoreticalIso <= referenceDateIso) {
      continue;
    }
    const p = parseIsoDateParts(slot.theoreticalIso);
    if (!p) continue;
    const localDate = new Date(p.y, p.m - 1, p.d);
    if (
      spec.unit === 'jour' &&
      spec.interval === 1 &&
      config?.enabled !== false &&
      !strictlyAfter &&
      nonWorkingSet.has(localDate.getDay())
    ) {
      continue;
    }
    const adjusted = adjustToNextBusinessDay(localDate, config);
    const adjustedIso = formatDateISO(adjusted);
    if (strictlyAfter ? adjustedIso > referenceDateIso : adjustedIso >= referenceDateIso) {
      return adjustedIso;
    }
  }

  // Repli défensif si horizon dépassé
  const fallbackLocal = new Date(refParts.y, refParts.m - 1, refParts.d + 1);
  return formatDateISO(adjustToNextBusinessDay(fallbackLocal, config));
}

