/**
 * @file recurrenceEngine.ts
 * @description Calcul des échéances suivantes, génération déterministe des occurrences virtuelles, dissociation d’occurrence et bascule de complétion avec récurrence.
 */

import {
  type BusinessDaysConfig,
  type AgendaReferenceTables,
  type AgendaElement,
  getNonWorkingDayIndices,
  adjustToNextBusinessDay,
  formatDateISO,
  extractCalendarParts,
  getElementIntraDayKey,
  getRecurrenceExceptionParentId,
  getRecurrenceExceptionOriginDate,
  normalizeIntraDayOrderMap,
  parseIsoDateParts,
  generatePermanentItemUid,
} from './datesAndIdentity.ts';
import {
  DEFAULT_STATUTS,
  cloneMediaArray,
  getEffectiveStatusSystemCode,
  getElementCategoryIds,
  resetElementRecurrenceToNone,
} from './referenceTablesAndSchema.ts';
import { getSystemLockedStatusSpec } from './modulesAndStates.ts';
import {
  computeNextActiveOccurrenceIso,
  generateTheoreticalOccurrenceSlots,
  isElementEffectivelyRecurring,
  resolveEffectiveRecurrenceSpec,
} from './recurrenceMath.ts';
import {
  validateParentHierarchyTransition,
  reopenAncestorsForActiveElements,
  reorderIntraDayElements,
  insertNewElementsIntoIntraDayOrderMap,
  shiftElementDescendantsDates,
} from './hierarchyAndSelection.ts';

/**
 * Calcule l'échéance de la prochaine occurrence selon le modèle hiérarchique d'unités de périodicité
 * et applique le décalage ouvré configuré si activé.
 */
export function calculateNextOccurrence(
  currentDateStr: string,
  element: Partial<AgendaElement>,
  config?: BusinessDaysConfig,
  refTables?: Partial<AgendaReferenceTables>
): string {
  const elem: Partial<AgendaElement> = {
    ...(element || {}),
    date_prevue: element?.date_prevue || currentDateStr,
  };

  const spec = resolveEffectiveRecurrenceSpec(elem, refTables);
  if (spec.unit === 'aucune') {
    const parts = parseIsoDateParts(currentDateStr);
    if (!parts) return currentDateStr;
    const d = new Date(parts.y, parts.m - 1, parts.d + 7);
    return formatDateISO(adjustToNextBusinessDay(d, config));
  }

  return computeNextActiveOccurrenceIso(elem, currentDateStr, {
    strictlyAfter: true,
    config,
    refTables,
  });
}

/**
 * Bascule l'état Terminé/Active d'un élément en gérant la récurrence :
 * - Lorsqu'un élément récurrent devient Terminé, génère la copie à la prochaine échéance active
 *   avec l'intégralité de sa règle de récurrence d'origine (en sautant les dates déjà couvertes par une exception
 *   et en rattachant les exceptions futures au nouvel élément maître), puis réinitialise l'élément terminé en mode
 *   ponctuel (`recurrence_unit: 'aucune'`, `recursif: false`, sous-sélections vides).
 */
export function purgeObsoleteVirtualIntraDayKeys(
  intraDayMap: Record<string, number> | null | undefined,
  parentIds: Iterable<number>
): Record<string, number> {
  const nextMap = normalizeIntraDayOrderMap(intraDayMap);
  const idSet = new Set<number>();
  for (const rawId of parentIds || []) {
    const n = Math.trunc(Number(rawId));
    if (Number.isFinite(n) && n > 0) idSet.add(n);
  }
  if (idSet.size === 0) return nextMap;
  for (const key of Object.keys(nextMap)) {
    if (!key.startsWith('virt:') && !key.startsWith('occ:')) continue;
    const pid = Math.trunc(Number(key.split(':')[1]));
    if (idSet.has(pid)) delete nextMap[key];
  }
  return nextMap;
}

export function migrateIntraDayOrderMapOnRecurringAdvance(
  intraDayMap: Record<string, number> | null | undefined,
  completedParentId: number,
  newMasterId: number | null,
  nextDate: string | null
): { nextMap: Record<string, number>; promotedNextMasterOrder?: number } {
  const nextMap = normalizeIntraDayOrderMap(intraDayMap);
  const oldPid = Math.trunc(Number(completedParentId));
  if (!Number.isFinite(oldPid) || oldPid <= 0) return { nextMap };
  let promotedNextMasterOrder: number | undefined;
  for (const key of Object.keys(nextMap)) {
    if (!key.startsWith(`virt:${oldPid}:`) && !key.startsWith(`occ:${oldPid}:`)) continue;
    const rank = nextMap[key];
    delete nextMap[key];
    if (!newMasterId || newMasterId <= 0 || !nextDate) continue;
    const parts = key.split(':');
    const occDate = parts[2] || '';
    const occIdxRaw = parts[3] ? Math.trunc(Number(parts[3])) : 1;
    if (!occDate || occDate < nextDate) continue;
    if (occDate === nextDate && (!parts[3] || occIdxRaw <= 1)) {
      nextMap[`real:${newMasterId}`] = rank;
      promotedNextMasterOrder = rank;
    } else {
      const suffix = parts[3] && occIdxRaw >= 2 ? `:${occIdxRaw}` : '';
      nextMap[`virt:${newMasterId}:${occDate}${suffix}`] = rank;
    }
  }
  return { nextMap, promotedNextMasterOrder };
}

function normalizeLegacyStatusNom(rawNom: string, fallbackNom: string): string {
  const trimmed = String(rawNom || '').trim();
  const lowered = trimmed.toLowerCase();
  if (lowered === 'active') return 'Activé';
  if (lowered === 'blocage') return 'Bloqué';
  return trimmed || fallbackNom;
}

function resolveCanonicalStatusItem(
  systemCode: string,
  refTables?: Partial<AgendaReferenceTables>
): { id: string; nom: string } {
  const fromRef = refTables?.statuts?.find((it) => it.systemCode === systemCode);
  const fromDefault = DEFAULT_STATUTS.find((it) => it.systemCode === systemCode);
  const spec = getSystemLockedStatusSpec(systemCode);
  const candidate = fromRef || fromDefault;
  return {
    id: candidate?.id || spec?.id || 'stat_active',
    nom: normalizeLegacyStatusNom(candidate?.nom || '', spec?.nom || 'Activé'),
  };
}

function resolveTargetStatusItem(
  target: AgendaElement,
  currentCode: string,
  refTables?: Partial<AgendaReferenceTables>
): { id: string; nom: string } {
  const matchedInRef =
    refTables?.statuts?.find(
      (it) =>
        (target.statutId && it.id === target.statutId) ||
        (target.statut && it.nom === target.statut)
    ) || refTables?.statuts?.find((it) => it.systemCode === currentCode);
  const fromDefault = DEFAULT_STATUTS.find((it) => it.systemCode === currentCode);
  const spec = getSystemLockedStatusSpec(matchedInRef || currentCode);
  const candidate = matchedInRef || fromDefault;
  return {
    id: candidate?.id || spec?.id || 'stat_active',
    nom: normalizeLegacyStatusNom(
      String(candidate?.nom || target.statut || ''),
      spec?.nom || 'Activé'
    ),
  };
}

export function toggleElementCompleteWithRecurrence(
  elements: AgendaElement[],
  elementId: number,
  config?: BusinessDaysConfig,
  refTables?: Partial<AgendaReferenceTables>,
  existingIntraDayMap?: Record<string, number>
): {
  ok: boolean;
  blockedByActiveDescendants?: boolean;
  activeDescendantIds?: number[];
  message?: string;
  elements: AgendaElement[];
  reactivated: boolean;
  nextDate: string | null;
  nextIntraDayMap?: Record<string, number>;
} {
  const target = elements.find((t) => t.id_element === elementId);
  if (!target) {
    return {
      ok: false,
      elements: [...elements],
      reactivated: false,
      nextDate: null,
      ...(existingIntraDayMap ? { nextIntraDayMap: normalizeIntraDayOrderMap(existingIntraDayMap) } : {}),
    };
  }

  const currentCode = getEffectiveStatusSystemCode(target, refTables);
  const activeStatItem = resolveCanonicalStatusItem('active', refTables);
  const doneStatItem = resolveCanonicalStatusItem('termine', refTables);
  const targetStatItem = resolveTargetStatusItem(target, currentCode, refTables);

  if (currentCode === 'termine' || currentCode === 'supprime' || Boolean(target.isTrash)) {
    const updated = elements.map((t) => {
      if (t.id_element !== elementId) return t;
      const next = { ...t, statut: activeStatItem.nom, statutId: activeStatItem.id };
      delete next.isTrash;
      return next;
    });
    const reopened = reopenAncestorsForActiveElements(updated, [elementId], refTables);
    return {
      ok: true,
      elements: reopened.elements,
      reactivated: true,
      nextDate: null,
      ...(existingIntraDayMap ? { nextIntraDayMap: normalizeIntraDayOrderMap(existingIntraDayMap) } : {}),
    };
  }

  const validation = validateParentHierarchyTransition(elements, [elementId], 'complete', refTables);
  if (!validation.allowed) {
    return {
      ok: false,
      blockedByActiveDescendants: true,
      activeDescendantIds: validation.activeDescendantIds,
      message: validation.message,
      elements: [...elements],
      reactivated: false,
      nextDate: null,
      ...(existingIntraDayMap ? { nextIntraDayMap: normalizeIntraDayOrderMap(existingIntraDayMap) } : {}),
    };
  }

  const isRecurring = isElementEffectivelyRecurring(target, refTables);
  let nextDate: string | null = null;
  let newOccurrence: AgendaElement | null = null;
  let nextIntraDayMap: Record<string, number> | undefined = existingIntraDayMap
    ? normalizeIntraDayOrderMap(existingIntraDayMap)
    : undefined;

  if (isRecurring) {
    const suppressedDates = new Set<string>();
    for (const item of elements) {
      if (!item || item.isVirtualRecurrence || item.id_element === target.id_element) continue;
      const recPid = getRecurrenceExceptionParentId(item);
      const origIso = getRecurrenceExceptionOriginDate(item);
      if (recPid === target.id_element && origIso) {
        const occIdx =
          typeof item.exception_occurrence_index === 'number' && item.exception_occurrence_index >= 1
            ? Math.trunc(item.exception_occurrence_index)
            : 1;
        if (occIdx === 1) {
          suppressedDates.add(origIso);
        }
      }
    }
    if (Array.isArray(target.recurrence_exceptions)) {
      for (const ex of target.recurrence_exceptions) {
        if (ex && ex.origin_date && (!ex.occurrence_index || ex.occurrence_index <= 1)) {
          suppressedDates.add(ex.origin_date);
        }
      }
    }
    let cursorIso = target.date_prevue;
    for (let guard = 0; guard < 64; guard++) {
      const candidate = calculateNextOccurrence(cursorIso, target, config, refTables);
      nextDate = candidate;
      if (!candidate || candidate <= cursorIso || !suppressedDates.has(candidate)) {
        break;
      }
      cursorIso = candidate;
    }

    const maxId = Math.max(...elements.map((t) => t.id_element || 0), 0);
    const nextMasterId = maxId + 1;
    const futureExceptions = Array.isArray(target.recurrence_exceptions)
      ? target.recurrence_exceptions
          .filter((ex) => ex && ex.origin_date && (!nextDate || ex.origin_date >= nextDate))
          .map((ex) => ({ ...ex }))
      : [];
    newOccurrence = {
      ...target,
      id_element: nextMasterId,
      uid: generatePermanentItemUid('el'),
      date_prevue: nextDate!,
      statut: targetStatItem.nom,
      statutId: targetStatItem.id,
      selection: false,
      duree_reelle: 0,
      recursif: true,
      ...(Array.isArray(target.recurrence_days_of_week)
        ? { recurrence_days_of_week: [...target.recurrence_days_of_week] }
        : {}),
      ...(Array.isArray(target.recurrence_weeks_of_month)
        ? { recurrence_weeks_of_month: [...target.recurrence_weeks_of_month] }
        : {}),
      ...(target.recurrence_week_days_map
        ? {
            recurrence_week_days_map: Object.fromEntries(
              Object.entries(target.recurrence_week_days_map).map(([k, v]) => [k, [...v]])
            ),
          }
        : {}),
      ...(Array.isArray(target.recurrence_months)
        ? { recurrence_months: [...target.recurrence_months] }
        : {}),
    };
    delete newOccurrence.ordre;
    if (futureExceptions.length > 0) {
      newOccurrence.recurrence_exceptions = futureExceptions;
    } else {
      delete newOccurrence.recurrence_exceptions;
    }
    if (nextIntraDayMap) {
      const mig = migrateIntraDayOrderMapOnRecurringAdvance(
        nextIntraDayMap,
        elementId,
        nextMasterId,
        nextDate
      );
      nextIntraDayMap = mig.nextMap;
      if (typeof mig.promotedNextMasterOrder === 'number') {
        newOccurrence.ordre = mig.promotedNextMasterOrder;
      }
    }
  }

  const updated = elements.map((t) => {
    if (t.id_element === elementId) {
      const completedBase: AgendaElement = {
        ...t,
        statut: doneStatItem.nom,
        statutId: doneStatItem.id,
      };
      if (!isRecurring) return completedBase;
      const resetCompleted = resetElementRecurrenceToNone(completedBase);
      delete resetCompleted.recurrence_exceptions;
      return resetCompleted;
    }
    if (newOccurrence && nextDate) {
      const recPid = getRecurrenceExceptionParentId(t);
      const origIso = getRecurrenceExceptionOriginDate(t);
      if (recPid === elementId && origIso && origIso >= nextDate) {
        return {
          ...t,
          id_element_parent: newOccurrence.id_element,
          ...(t.recurrence_source_parent_id !== undefined
            ? { recurrence_source_parent_id: newOccurrence.id_element }
            : {}),
        };
      }
    }
    return t;
  });
  if (newOccurrence) {
    updated.push(newOccurrence);
  }
  return {
    ok: true,
    elements: updated,
    reactivated: false,
    nextDate,
    ...(nextIntraDayMap ? { nextIntraDayMap } : {}),
  };
}

/**
 * Génère dynamiquement à la volée les occurrences futures (et intra-journalières `2..m` sur `D_0`)
 * des éléments récurrents pour la période `[periodStart, periodEnd]` sans dupliquer les enregistrements en base.
 */
export function generateVirtualRecurrences(
  elements: AgendaElement[],
  periodStart: Date,
  periodEnd: Date,
  config?: BusinessDaysConfig,
  refTables?: Partial<AgendaReferenceTables>
): AgendaElement[] {
  const virtuals: AgendaElement[] = [];
  if (!Array.isArray(elements) || elements.length === 0) return virtuals;
  const nonWorkingSet = getNonWorkingDayIndices(config);

  const startParts = extractCalendarParts(periodStart);
  const endParts = extractCalendarParts(periodEnd);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const startIso = `${startParts.y}-${pad2(startParts.m + 1)}-${pad2(startParts.d)}`;
  const endIso = `${endParts.y}-${pad2(endParts.m + 1)}-${pad2(endParts.d)}`;
  if (endIso < startIso) return virtuals;

  // Pré-indexation O(N) des exceptions rattachées et des créneaux occupés par titre
  const aliveRealIds = new Set<number>();
  const childrenByParentId = new Map<number, AgendaElement[]>();
  const activeDatesByTitle = new Map<
    string,
    Array<{ id: number; date: string; exceptionParentId: number }>
  >();
  for (const t of elements) {
    if (!t || t.isVirtualRecurrence) continue;
    if (typeof t.id_element === 'number' && t.id_element > 0) {
      aliveRealIds.add(t.id_element);
    }
    const recParentId = getRecurrenceExceptionParentId(t);
    const originIso = getRecurrenceExceptionOriginDate(t);
    if (recParentId !== null) {
      let arr = childrenByParentId.get(recParentId);
      if (!arr) {
        arr = [];
        childrenByParentId.set(recParentId, arr);
      }
      arr.push(t);
    }
    const isTrashed = Boolean(t.isTrash) || getEffectiveStatusSystemCode(t, refTables) === 'supprime';
    if (!isTrashed && t.date_prevue && t.titre_element) {
      let tArr = activeDatesByTitle.get(t.titre_element);
      if (!tArr) {
        tArr = [];
        activeDatesByTitle.set(t.titre_element, tArr);
      }
      tArr.push({
        id: t.id_element,
        date: t.date_prevue,
        exceptionParentId: originIso && recParentId !== null ? recParentId : 0,
      });
    }
  }

  elements.forEach((element) => {
    if (!element || element.isVirtualRecurrence || element.isTrash) return;
    const stCode = getEffectiveStatusSystemCode(element, refTables);
    if (stCode === 'supprime' || stCode === 'termine') return;

    const spec = resolveEffectiveRecurrenceSpec(element, refTables);
    if (spec.unit === 'aucune') return;

    const d0Iso = String(element.date_prevue || '').trim();
    if (!parseIsoDateParts(d0Iso)) return;

    // Créneaux occupés par l'élément maître sur D_0 (créneau #1) ou par des exceptions/frères réels
    const suppressedFullDates = new Set<string>();
    const occupiedSlots = new Set<string>();
    occupiedSlots.add(`${d0Iso}#1`);

    const linkedChildren = childrenByParentId.get(element.id_element);
    if (linkedChildren) {
      for (const t of linkedChildren) {
        if (t.id_element === element.id_element) continue;
        const isTrashed = Boolean(t.isTrash) || getEffectiveStatusSystemCode(t, refTables) === 'supprime';
        const originIso = getRecurrenceExceptionOriginDate(t);
        if (originIso) {
          if (typeof t.exception_occurrence_index === 'number' && t.exception_occurrence_index >= 1) {
            occupiedSlots.add(`${originIso}#${Math.trunc(t.exception_occurrence_index)}`);
          } else {
            suppressedFullDates.add(originIso);
          }
          continue;
        }
        if (!isTrashed && t.date_prevue) {
          occupiedSlots.add(`${t.date_prevue}#1`);
        }
      }
    }

    if (Array.isArray(element.recurrence_exceptions)) {
      for (const exc of element.recurrence_exceptions) {
        if (!exc || typeof exc.origin_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(exc.origin_date)) {
          continue;
        }
        if (
          typeof exc.moved_element_id === 'number' &&
          exc.moved_element_id > 0 &&
          !aliveRealIds.has(Math.trunc(exc.moved_element_id))
        ) {
          continue;
        }
        if (typeof exc.occurrence_index === 'number' && exc.occurrence_index >= 1) {
          occupiedSlots.add(`${exc.origin_date}#${Math.trunc(exc.occurrence_index)}`);
        } else {
          suppressedFullDates.add(exc.origin_date);
        }
      }
    }

    const sameTitleList = element.titre_element ? activeDatesByTitle.get(element.titre_element) : undefined;
    if (sameTitleList) {
      for (const sibling of sameTitleList) {
        if (sibling.id !== element.id_element && sibling.exceptionParentId !== element.id_element) {
          occupiedSlots.add(`${sibling.date}#1`);
        }
      }
    }

    const theoreticalSlots = generateTheoreticalOccurrenceSlots(element, startIso, endIso, refTables);
    let virtualSeq = 0;

    for (const slot of theoreticalSlots) {
      if (slot.theoreticalIso < d0Iso) continue;

      // Sur D_0, la 1re occurrence est l'élément initial lui-même ; seules 2..m sont générées sur D_0.
      if (slot.theoreticalIso === d0Iso && slot.occurrenceIndex === 1) {
        continue;
      }

      if (suppressedFullDates.has(slot.theoreticalIso)) {
        continue;
      }
      if (occupiedSlots.has(`${slot.theoreticalIso}#${slot.occurrenceIndex}`)) {
        continue;
      }

      let adjustedIso = slot.theoreticalIso;
      if (slot.theoreticalIso !== d0Iso) {
        const p = parseIsoDateParts(slot.theoreticalIso);
        if (!p) continue;
        const localDate = new Date(p.y, p.m - 1, p.d);
        if (
          spec.unit === 'jour' &&
          spec.interval === 1 &&
          config?.enabled !== false &&
          nonWorkingSet.has(localDate.getDay())
        ) {
          continue;
        }
        adjustedIso = formatDateISO(adjustToNextBusinessDay(localDate, config));
      }

      if (suppressedFullDates.has(adjustedIso)) {
        continue;
      }
      const adjustedSlotKey = `${adjustedIso}#${slot.occurrenceIndex}`;
      if (occupiedSlots.has(adjustedSlotKey)) {
        continue;
      }
      occupiedSlots.add(adjustedSlotKey);

      if (adjustedIso < startIso || adjustedIso > endIso) {
        continue;
      }

      virtualSeq++;
      virtuals.push({
        ...element,
        id_element: -(element.id_element * 100000 + virtualSeq),
        parent_element_id: element.id_element,
        date_prevue: adjustedIso,
        selection: false,
        isVirtualRecurrence: true,
        occurrence_index: slot.occurrenceIndex,
        occurrence_total: slot.occurrenceTotal,
      });
    }
  });

  return virtuals;
}

/**
 * Dissocie une occurrence récurrente individuelle en un élément réel autonome (exception ponctuelle),
 * en mémorisant `date_exception_source` (et `exception_occurrence_index` si intra-journalière multiple)
 * pour masquer uniquement le créneau d'origine sans modifier la série parente.
 */
export function dissociateVirtualOccurrence(
  allRealElements: AgendaElement[],
  occurrence: AgendaElement,
  options?: {
    targetDate?: string;
    ordre?: number;
    existingIntraDayMap?: Record<string, number>;
    refTables?: Partial<AgendaReferenceTables>;
  }
): {
  elements: AgendaElement[];
  createdException: AgendaElement;
  newRealKey: string;
  oldVirtualKey: string;
  nextMap: Record<string, number>;
} {
  const realElements = (allRealElements || [])
    .filter((t) => t && !t.isVirtualRecurrence && t.id_element > 0)
    .map((t) => ({ ...t }));
  const nextId = Math.max(0, ...realElements.map((t) => t.id_element || 0)) + 1;
  const sourceDate = getRecurrenceExceptionOriginDate(occurrence) || occurrence.date_prevue;
  const effectiveDate =
    options?.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(options.targetDate)
      ? options.targetDate
      : occurrence.date_prevue;
  const parentId =
    (typeof occurrence.parent_element_id === 'number' && occurrence.parent_element_id > 0
      ? Math.trunc(occurrence.parent_element_id)
      : null) ?? getRecurrenceExceptionParentId(occurrence);

  const oldVirtualKey = getElementIntraDayKey(occurrence);
  const occIdx =
    typeof occurrence.occurrence_index === 'number' && occurrence.occurrence_index >= 1
      ? Math.trunc(occurrence.occurrence_index)
      : 1;
  const legacyOccKey =
    parentId && sourceDate
      ? occIdx >= 2
        ? `occ:${parentId}:${sourceDate}:${occIdx}`
        : `occ:${parentId}:${sourceDate}`
      : '';
  const nextMap: Record<string, number> = { ...(options?.existingIntraDayMap || {}) };
  const inheritedOrder =
    options?.ordre !== undefined
      ? options.ordre
      : typeof nextMap[oldVirtualKey] === 'number'
        ? nextMap[oldVirtualKey]
        : legacyOccKey && typeof nextMap[legacyOccKey] === 'number'
          ? nextMap[legacyOccKey]
          : undefined;

  const isMultiIntraDay =
    typeof occurrence.occurrence_total === 'number' && occurrence.occurrence_total > 1;

  const rawException: AgendaElement = {
    ...occurrence,
    id_element: nextId,
    uid: generatePermanentItemUid('el'),
    date_prevue: effectiveDate,
    recursif: false,
    selection: false,
    id_element_parent: parentId,
    ...(sourceDate && /^\d{4}-\d{2}-\d{2}$/.test(sourceDate)
      ? { date_exception_source: sourceDate }
      : {}),
    ...(isMultiIntraDay || occIdx >= 2 ? { exception_occurrence_index: occIdx } : {}),
    ...(typeof inheritedOrder === 'number' && Number.isFinite(inheritedOrder)
      ? { ordre: inheritedOrder }
      : {}),
    ...(occurrence.medias ? { medias: cloneMediaArray(occurrence.medias) } : {}),
  };
  if (inheritedOrder === undefined) {
    delete rawException.ordre;
  }
  delete rawException.recurrence_source_parent_id;
  delete rawException.recurrence_origin_date;
  delete rawException.recurrence_exceptions;

  const createdException = resetElementRecurrenceToNone(rawException);
  delete createdException.isVirtualRecurrence;
  delete createdException.parent_element_id;
  delete createdException.occurrence_index;
  delete createdException.occurrence_total;

  const newRealKey = `real:${nextId}`;
  if (oldVirtualKey in nextMap) {
    delete nextMap[oldVirtualKey];
  }
  if (legacyOccKey && legacyOccKey in nextMap) {
    delete nextMap[legacyOccKey];
  }
  if (typeof createdException.ordre === 'number') {
    nextMap[newRealKey] = createdException.ordre;
  }

  realElements.push(createdException);
  return {
    elements: realElements,
    createdException,
    newRealKey,
    oldVirtualKey,
    nextMap,
  };
}

/**
 * Vérifie si une occurrence récurrente préalablement déplacée (`id_element_parent` + `date_exception_source`)
 * est demeurée strictement identique (hors date et ordre) à sa série parente active.
 */
export function isDetachedExceptionUnmodifiedVsParent(
  exceptionElement: AgendaElement,
  parentElement: AgendaElement,
  refTables?: Partial<AgendaReferenceTables>
): boolean {
  if (!exceptionElement || !parentElement) return false;
  if (Boolean(exceptionElement.isTrash) || Boolean(parentElement.isTrash)) return false;
  const excStatus = getEffectiveStatusSystemCode(exceptionElement, refTables);
  const parStatus = getEffectiveStatusSystemCode(parentElement, refTables);
  if (excStatus === 'termine' || excStatus === 'supprime') return false;
  if (parStatus === 'termine' || parStatus === 'supprime') return false;
  if (excStatus !== parStatus) return false;
  if ((exceptionElement.statutId || '') !== (parentElement.statutId || '') && exceptionElement.statut !== parentElement.statut) {
    return false;
  }
  if (!isElementEffectivelyRecurring(parentElement, refTables)) return false;
  if ((exceptionElement.titre_element || '') !== (parentElement.titre_element || '')) return false;
  if ((exceptionElement.desc || '') !== (parentElement.desc || '')) return false;
  if ((exceptionElement.notes || '') !== (parentElement.notes || '')) return false;
  if (
    (exceptionElement.prioriteId || exceptionElement.priorite || '') !==
    (parentElement.prioriteId || parentElement.priorite || '')
  ) {
    return false;
  }
  const excCats = getElementCategoryIds(exceptionElement).slice().sort().join(',');
  const parCats = getElementCategoryIds(parentElement).slice().sort().join(',');
  if (excCats !== parCats) return false;
  if ((exceptionElement.parentId ?? null) !== (parentElement.parentId ?? null)) return false;
  if ((Number(exceptionElement.id_responsable) || 1) !== (Number(parentElement.id_responsable) || 1)) return false;
  if ((exceptionElement.id_demandeur ?? null) !== (parentElement.id_demandeur ?? null)) return false;
  if ((exceptionElement.id_executant ?? null) !== (parentElement.id_executant ?? null)) return false;
  if ((exceptionElement.id_fournisseur ?? null) !== (parentElement.id_fournisseur ?? null)) return false;
  if ((exceptionElement.id_sous_traitant ?? null) !== (parentElement.id_sous_traitant ?? null)) return false;
  if ((Number(exceptionElement.duree_prevue) || 0) !== (Number(parentElement.duree_prevue) || 0)) return false;
  if ((Number(exceptionElement.duree_reelle) || 0) !== (Number(parentElement.duree_reelle) || 0)) return false;
  if ((exceptionElement.photo || '') !== (parentElement.photo || '')) return false;
  if (JSON.stringify(exceptionElement.medias || []) !== JSON.stringify(parentElement.medias || [])) return false;
  return true;
}

export interface ReconcileMovedRecurringExceptionResult {
  changed: boolean;
  reabsorbedToVirtual: boolean;
  elements: AgendaElement[];
  nextMap: Record<string, number>;
  effectiveKey: string;
  restoredVirtualOccurrence?: AgendaElement;
  deletedExceptionId?: number;
}

/**
 * Rationalise le changement de date d'un élément réel (y compris une exception récurrente déjà déplacée) :
 * - `J1 -> J2 -> J3` (`targetDate !== J1`) : conserve `date_exception_source = J1` comme unique exception sur la série parente
 *   (zéro exception fantôme sur `J2`) et nettoie le rang intra-journée obsolète de `J2`.
 * - `J1 -> J2 -> J1` (`targetDate === J1`) :
 *   - Si l'occurrence déplacée n'a pas été modifiée par ailleurs et que la série parente génère toujours `J1`,
 *     supprime l'enregistrement d'exception redondant et réabsorbe l'occurrence dans la série virtuelle sur `J1`
 *     (zéro exception restante, zéro doublon).
 *   - Si l'occurrence a été modifiée (titre, notes, statut, sous-éléments…), la maintient sur `J1` avec
 *     `date_exception_source = J1` afin que le moteur de récurrence masque le créneau virtuel (zéro doublon).
 */
export function reconcileMovedRecurringException(
  allRealElements: AgendaElement[],
  movedElementId: number,
  targetDate: string,
  options?: {
    existingIntraDayMap?: Record<string, number>;
    config?: BusinessDaysConfig;
    refTables?: Partial<AgendaReferenceTables>;
  }
): ReconcileMovedRecurringExceptionResult {
  const cleanTargetDate = typeof targetDate === 'string' ? targetDate.trim() : '';
  const baseElements = (allRealElements || [])
    .filter((t) => t && !t.isVirtualRecurrence && t.id_element > 0)
    .map((t) => ({ ...t }));
  const nextMap = normalizeIntraDayOrderMap(options?.existingIntraDayMap);
  const realKey = `real:${movedElementId}`;

  if (!parseIsoDateParts(cleanTargetDate)) {
    return {
      changed: false,
      reabsorbedToVirtual: false,
      elements: baseElements,
      nextMap,
      effectiveKey: realKey,
    };
  }

  const idx = baseElements.findIndex((t) => t.id_element === movedElementId);
  if (idx === -1) {
    return {
      changed: false,
      reabsorbedToVirtual: false,
      elements: baseElements,
      nextMap,
      effectiveKey: realKey,
    };
  }

  const movedEl = baseElements[idx];
  if (movedEl.date_prevue === cleanTargetDate) {
    return {
      changed: false,
      reabsorbedToVirtual: false,
      elements: baseElements,
      nextMap,
      effectiveKey: realKey,
    };
  }

  const recParentId = getRecurrenceExceptionParentId(movedEl);
  const originDate = getRecurrenceExceptionOriginDate(movedEl);
  const occIdx =
    typeof movedEl.exception_occurrence_index === 'number' && movedEl.exception_occurrence_index >= 1
      ? Math.trunc(movedEl.exception_occurrence_index)
      : 1;

  // Nettoyer le rang intra-journée obsolète de la journée quittée (sera recalculé si une position cible précise est fournie)
  delete nextMap[realKey];

  if (recParentId !== null && originDate !== null) {
    const parentEl = baseElements.find((t) => t.id_element === recParentId);
    const hasChildSubElements = baseElements.some((t) => t.parentId === movedElementId);

    if (
      cleanTargetDate === originDate &&
      parentEl &&
      !hasChildSubElements &&
      isDetachedExceptionUnmodifiedVsParent(movedEl, parentEl, options?.refTables)
    ) {
      const candidateWithoutException = baseElements
        .filter((t) => t.id_element !== movedElementId)
        .map((t) => {
          if (t.id_element !== recParentId || !Array.isArray(t.recurrence_exceptions)) return t;
          const filteredExc = t.recurrence_exceptions.filter(
            (ex) =>
              ex.moved_element_id !== movedElementId &&
              !(ex.origin_date === originDate && (ex.occurrence_index || 1) === occIdx)
          );
          const nextParent = { ...t };
          if (filteredExc.length > 0) {
            nextParent.recurrence_exceptions = filteredExc;
          } else {
            delete nextParent.recurrence_exceptions;
          }
          return nextParent;
        });

      const pParts = parseIsoDateParts(originDate)!;
      const dayDate = new Date(pParts.y, pParts.m - 1, pParts.d);
      const regeneratedOnOrigin = generateVirtualRecurrences(
        candidateWithoutException,
        dayDate,
        dayDate,
        options?.config,
        options?.refTables
      );
      const matchedVirtual = regeneratedOnOrigin.find(
        (v) =>
          v.parent_element_id === recParentId &&
          v.date_prevue === originDate &&
          (v.occurrence_index || 1) === occIdx
      );

      if (matchedVirtual) {
        const restoredVirtualKey = getElementIntraDayKey(matchedVirtual);
        return {
          changed: true,
          reabsorbedToVirtual: true,
          elements: candidateWithoutException,
          nextMap,
          effectiveKey: restoredVirtualKey,
          restoredVirtualOccurrence: matchedVirtual,
          deletedExceptionId: movedElementId,
        };
      }
    }

    // Cas J1 -> J2 -> J3 (ou retour sur J1 d'une exception modifiée) : conserver strictement originDate = J1
    const updatedMoved: AgendaElement = {
      ...movedEl,
      date_prevue: cleanTargetDate,
      id_element_parent: recParentId,
      date_exception_source: originDate,
    };
    delete updatedMoved.ordre;
    delete updatedMoved.recurrence_source_parent_id;
    delete updatedMoved.recurrence_origin_date;
    baseElements[idx] = updatedMoved;

    for (let i = 0; i < baseElements.length; i++) {
      const p = baseElements[i];
      if (p.id_element === recParentId && Array.isArray(p.recurrence_exceptions)) {
        baseElements[i] = {
          ...p,
          recurrence_exceptions: p.recurrence_exceptions.map((ex) =>
            ex.moved_element_id === movedElementId ||
            (ex.origin_date === originDate && (ex.occurrence_index || 1) === occIdx)
              ? { ...ex, origin_date: originDate, target_date: cleanTargetDate }
              : ex
          ),
        };
      }
    }

    return {
      changed: true,
      reabsorbedToVirtual: false,
      elements: baseElements,
      nextMap,
      effectiveKey: realKey,
    };
  }

  const updatedStandard: AgendaElement = {
    ...movedEl,
    date_prevue: cleanTargetDate,
  };
  delete updatedStandard.ordre;
  baseElements[idx] = updatedStandard;
  return {
    changed: true,
    reabsorbedToVirtual: false,
    elements: baseElements,
    nextMap,
    effectiveKey: realKey,
  };
}

export interface ApplyAgendaOccurrenceOrElementDropOptions {
  elements: AgendaElement[];
  visibleElements?: AgendaElement[];
  draggedKey: string;
  targetDate?: string;
  targetKey?: string;
  position?: 'before' | 'after';
  adoptTargetDate?: boolean;
  existingIntraDayMap?: Record<string, number>;
  orderDirection?: 'asc' | 'desc';
  config?: BusinessDaysConfig;
  refTables?: Partial<AgendaReferenceTables>;
}

export interface ApplyAgendaOccurrenceOrElementDropResult {
  changed: boolean;
  elements: AgendaElement[];
  intraDayOrderMap: Record<string, number>;
  effectiveDraggedKey: string;
  wasDissociated: boolean;
  reabsorbedToVirtual: boolean;
  createdException?: AgendaElement;
  deletedExceptionId?: number;
  shiftedSubElementsCount: number;
}

/**
 * Orchestrateur métier pur unifiant le réordonnancement intra-journée (Besoin 1.1) et le déplacement
 * inter-dates avec rationalisation des exceptions récurrentes (Besoin 1.2).
 */
export function applyAgendaOccurrenceOrElementDrop(
  opts: ApplyAgendaOccurrenceOrElementDropOptions
): ApplyAgendaOccurrenceOrElementDropResult {
  const realBase = (opts.elements || [])
    .filter((t) => t && !t.isVirtualRecurrence && t.id_element > 0)
    .map((t) => ({ ...t }));
  const currentMap = normalizeIntraDayOrderMap(opts.existingIntraDayMap);
  const orderDir = opts.orderDirection === 'desc' ? 'desc' : 'asc';
  const visiblePool = Array.isArray(opts.visibleElements) ? opts.visibleElements : [];

  const findByKey = (key: string): AgendaElement | undefined =>
    visiblePool.find((t) => t && getElementIntraDayKey(t) === key) ||
    realBase.find((t) => getElementIntraDayKey(t) === key);

  const dragged = findByKey(opts.draggedKey);
  if (!dragged) {
    return {
      changed: false,
      elements: realBase,
      intraDayOrderMap: currentMap,
      effectiveDraggedKey: opts.draggedKey,
      wasDissociated: false,
      reabsorbedToVirtual: false,
      shiftedSubElementsCount: 0,
    };
  }

  const targetItem = opts.targetKey ? findByKey(opts.targetKey) : undefined;
  if (opts.targetKey && (!targetItem || opts.draggedKey === opts.targetKey)) {
    return {
      changed: false,
      elements: realBase,
      intraDayOrderMap: currentMap,
      effectiveDraggedKey: opts.draggedKey,
      wasDissociated: false,
      reabsorbedToVirtual: false,
      shiftedSubElementsCount: 0,
    };
  }

  const adoptTargetDate = opts.adoptTargetDate !== false;
  const resolvedTargetDate = targetItem
    ? adoptTargetDate
      ? targetItem.date_prevue
      : dragged.date_prevue
    : opts.targetDate || dragged.date_prevue;

  if (!parseIsoDateParts(resolvedTargetDate)) {
    return {
      changed: false,
      elements: realBase,
      intraDayOrderMap: currentMap,
      effectiveDraggedKey: opts.draggedKey,
      wasDissociated: false,
      reabsorbedToVirtual: false,
      shiftedSubElementsCount: 0,
    };
  }

  const isSameDay = resolvedTargetDate === dragged.date_prevue;

  const collectDayItems = (
    realList: AgendaElement[],
    dateIso: string,
    extraItems: AgendaElement[] = []
  ): AgendaElement[] => {
    const pParts = parseIsoDateParts(dateIso);
    const dayVirts = pParts
      ? generateVirtualRecurrences(
          realList,
          new Date(pParts.y, pParts.m - 1, pParts.d),
          new Date(pParts.y, pParts.m - 1, pParts.d),
          opts.config,
          opts.refTables
        )
      : [];
    const byKey = new Map<string, AgendaElement>();
    // Préserver en priorité l'ordre courant fourni dans visiblePool pour cette journée
    for (const v of visiblePool) {
      if (v && v.date_prevue === dateIso) {
        const k = getElementIntraDayKey(v);
        if (v.isVirtualRecurrence) {
          const stillValid = dayVirts.find((dv) => getElementIntraDayKey(dv) === k);
          if (stillValid) byKey.set(k, stillValid);
        } else {
          const realMatch = realList.find((r) => r.id_element === v.id_element);
          if (realMatch && realMatch.date_prevue === dateIso) byKey.set(k, realMatch);
        }
      }
    }
    for (const r of realList) {
      if (r.date_prevue === dateIso && !r.isTrash && getEffectiveStatusSystemCode(r, opts.refTables) !== 'supprime') {
        const k = getElementIntraDayKey(r);
        if (!byKey.has(k)) byKey.set(k, r);
      }
    }
    for (const dv of dayVirts) {
      const k = getElementIntraDayKey(dv);
      if (!byKey.has(k)) byKey.set(k, dv);
    }
    for (const ex of extraItems) {
      if (ex && ex.date_prevue === dateIso) {
        const k = getElementIntraDayKey(ex);
        if (!byKey.has(k)) byKey.set(k, ex);
      }
    }
    return Array.from(byKey.values());
  };

  // CAS 1 — MÊME JOURNÉE (`sourceDate === targetDate`) : ZÉRO EXCEPTION DE RÉCURRENCE !
  if (isSameDay) {
    if (!targetItem || !opts.targetKey) {
      return {
        changed: false,
        elements: realBase,
        intraDayOrderMap: currentMap,
        effectiveDraggedKey: opts.draggedKey,
        wasDissociated: false,
        reabsorbedToVirtual: false,
        shiftedSubElementsCount: 0,
      };
    }

    if (targetItem.date_prevue === dragged.date_prevue) {
      const dayItems = collectDayItems(realBase, dragged.date_prevue, [dragged, targetItem]);
      const res = reorderIntraDayElements(
        dayItems,
        opts.draggedKey,
        opts.targetKey,
        opts.position || 'before',
        currentMap,
        orderDir
      );
      if (!res.ok) {
        return {
          changed: false,
          elements: realBase,
          intraDayOrderMap: currentMap,
          effectiveDraggedKey: opts.draggedKey,
          wasDissociated: false,
          reabsorbedToVirtual: false,
          shiftedSubElementsCount: 0,
        };
      }
      const nextElements = realBase.map((el) =>
        Object.prototype.hasOwnProperty.call(res.realElementOrders, el.id_element)
          ? { ...el, ordre: res.realElementOrders[el.id_element] }
          : el
      );
      return {
        changed: true,
        elements: nextElements,
        intraDayOrderMap: res.nextMap,
        effectiveDraggedKey: opts.draggedKey,
        wasDissociated: false,
        reabsorbedToVirtual: false,
        shiftedSubElementsCount: 0,
      };
    }

    // Cas vue Liste avec `adoptTargetDate === false` et dates différentes : réordonner globalement sans dissocier l'occurrence virtuelle
    const globalKeys = visiblePool.map((t) => getElementIntraDayKey(t));
    if (!globalKeys.includes(opts.draggedKey)) globalKeys.push(opts.draggedKey);
    if (!globalKeys.includes(opts.targetKey)) globalKeys.push(opts.targetKey);
    for (const r of realBase) {
      const rk = `real:${r.id_element}`;
      if (!globalKeys.includes(rk)) globalKeys.push(rk);
    }
    const draggedIdx = globalKeys.indexOf(opts.draggedKey);
    const targetIdx = globalKeys.indexOf(opts.targetKey);
    if (draggedIdx === -1 || targetIdx === -1) {
      return {
        changed: false,
        elements: realBase,
        intraDayOrderMap: currentMap,
        effectiveDraggedKey: opts.draggedKey,
        wasDissociated: false,
        reabsorbedToVirtual: false,
        shiftedSubElementsCount: 0,
      };
    }
    const reordered = [...globalKeys];
    const [movedK] = reordered.splice(draggedIdx, 1);
    const newTgtIdx = reordered.indexOf(opts.targetKey);
    reordered.splice((opts.position || 'before') === 'after' ? newTgtIdx + 1 : newTgtIdx, 0, movedK);
    const nextMap = { ...currentMap };
    const total = reordered.length;
    const realRankById = new Map<number, number>();
    reordered.forEach((k, i) => {
      const rank = orderDir === 'desc' ? total - i : i + 1;
      nextMap[k] = rank;
      if (k.startsWith('real:')) {
        const rid = Number(k.slice(5));
        if (Number.isFinite(rid) && rid > 0) realRankById.set(rid, rank);
      }
    });
    const nextElements = realBase.map((el) =>
      realRankById.has(el.id_element) ? { ...el, ordre: realRankById.get(el.id_element)! } : el
    );
    return {
      changed: true,
      elements: nextElements,
      intraDayOrderMap: nextMap,
      effectiveDraggedKey: opts.draggedKey,
      wasDissociated: false,
      reabsorbedToVirtual: false,
      shiftedSubElementsCount: 0,
    };
  }

  // CAS 2 — DÉPLACEMENT INTER-DATES (`resolvedTargetDate !== dragged.date_prevue`)
  let workingElements = realBase;
  let workingMap = currentMap;
  let effectiveDraggedKey = opts.draggedKey;
  let effectiveDraggedItem: AgendaElement | undefined;
  let wasDissociated = false;
  let reabsorbedToVirtual = false;
  let createdException: AgendaElement | undefined;
  let deletedExceptionId: number | undefined;
  let shiftedSubElementsCount = 0;

  if (dragged.isVirtualRecurrence) {
    const dissoc = dissociateVirtualOccurrence(workingElements, dragged, {
      targetDate: resolvedTargetDate,
      existingIntraDayMap: workingMap,
      refTables: opts.refTables,
    });
    workingElements = dissoc.elements;
    workingMap = dissoc.nextMap;
    // Le rang hérité de J1 ne doit pas polluer J2 si on dépose sur la cellule entière de J2
    delete workingMap[dissoc.newRealKey];
    createdException = workingElements.find((t) => t.id_element === dissoc.createdException.id_element) || dissoc.createdException;
    delete createdException.ordre;
    effectiveDraggedKey = dissoc.newRealKey;
    effectiveDraggedItem = createdException;
    wasDissociated = true;
  } else {
    const oldDate = dragged.date_prevue;
    const recRes = reconcileMovedRecurringException(workingElements, dragged.id_element, resolvedTargetDate, {
      existingIntraDayMap: workingMap,
      config: opts.config,
      refTables: opts.refTables,
    });
    workingElements = recRes.elements;
    workingMap = recRes.nextMap;
    effectiveDraggedKey = recRes.effectiveKey;
    reabsorbedToVirtual = recRes.reabsorbedToVirtual;
    deletedExceptionId = recRes.deletedExceptionId;

    if (recRes.reabsorbedToVirtual && recRes.restoredVirtualOccurrence) {
      effectiveDraggedItem = recRes.restoredVirtualOccurrence;
    } else {
      const shifted = shiftElementDescendantsDates(
        workingElements,
        dragged.id_element,
        oldDate,
        resolvedTargetDate
      );
      workingElements = shifted.elements;
      shiftedSubElementsCount = shifted.shiftedCount;
      effectiveDraggedItem = workingElements.find((t) => t.id_element === dragged.id_element);
    }
  }

  // Appliquer la position intra-journée dans la journée cible `resolvedTargetDate`
  const targetDayItems = collectDayItems(
    workingElements,
    resolvedTargetDate,
    effectiveDraggedItem ? [effectiveDraggedItem] : []
  );

  if (targetItem && opts.targetKey && opts.targetKey !== effectiveDraggedKey) {
    // S'assurer que la cible est présente dans la journée cible
    const effectiveTargetInDay =
      targetDayItems.find((t) => getElementIntraDayKey(t) === opts.targetKey) ||
      { ...targetItem, date_prevue: resolvedTargetDate };
    if (!targetDayItems.some((t) => getElementIntraDayKey(t) === opts.targetKey)) {
      targetDayItems.push(effectiveTargetInDay);
    }
    const orderRes = reorderIntraDayElements(
      targetDayItems,
      effectiveDraggedKey,
      opts.targetKey,
      opts.position || 'before',
      workingMap,
      orderDir
    );
    if (orderRes.ok) {
      workingMap = orderRes.nextMap;
      workingElements = workingElements.map((el) =>
        Object.prototype.hasOwnProperty.call(orderRes.realElementOrders, el.id_element)
          ? { ...el, ordre: orderRes.realElementOrders[el.id_element] }
          : el
      );
    }
  } else if (effectiveDraggedItem) {
    // Dépôt sur l'en-tête / cellule de `resolvedTargetDate` : si la journée cible a déjà des rangs manuels, insérer proprement en fin de journée
    const dayHasExplicitOrder = targetDayItems.some((item) => {
      const k = getElementIntraDayKey(item);
      return k !== effectiveDraggedKey && Object.prototype.hasOwnProperty.call(workingMap, k);
    });
    if (dayHasExplicitOrder) {
      workingMap = insertNewElementsIntoIntraDayOrderMap(workingMap, targetDayItems, orderDir);
      if (effectiveDraggedKey.startsWith('real:')) {
        const rid = Number(effectiveDraggedKey.slice(5));
        const assignedRank = workingMap[effectiveDraggedKey];
        if (Number.isFinite(rid) && typeof assignedRank === 'number') {
          workingElements = workingElements.map((el) =>
            el.id_element === rid ? { ...el, ordre: assignedRank } : el
          );
        }
      }
    }
  }

  if (createdException) {
    createdException =
      workingElements.find((t) => t.id_element === createdException!.id_element) || createdException;
  }

  return {
    changed: true,
    elements: workingElements,
    intraDayOrderMap: workingMap,
    effectiveDraggedKey,
    wasDissociated,
    reabsorbedToVirtual,
    ...(createdException ? { createdException } : {}),
    ...(deletedExceptionId !== undefined ? { deletedExceptionId } : {}),
    shiftedSubElementsCount,
  };
}
