/**
 * @file hierarchyAndSelection.ts
 * @description Indexation hiérarchique O(N), arbres imbriqués, anti-cycle parent-enfant, compteurs feuilles actifs, réouverture auto des ancêtres, opérations en cascade et sélection globale.
 */

import {
  type Parametres,
  type RefTableKind,
  type AgendaReferenceTables,
  type AgendaElement,
  type Personne,
  type ElementTreeNodeKind,
  type SortRule,
  computeReorderedIds,
  getElementIntraDayKey,
  type ParsedIntraDayOrderKey,
  parseIntraDayOrderKey,
  normalizeIntraDayOrderMap,
  serializeIntraDayOrderMapParam,
  parseIntraDayOrderMapParam,
  purgeDeletedFromIntraDayOrderMap,
  remapIntraDayOrderMapIds,
  parseStrictIsoUtcMs,
  computeCalendarDaysDelta,
  addCalendarDaysToIso,
  generatePermanentItemUid,
  getRecurrenceExceptionParentId,
  getRecurrenceExceptionOriginDate,
} from './datesAndIdentity.ts';
import {
  DEFAULT_STATUTS,
  getElementCategoryIds,
  cloneMediaArray,
  ensureReferenceTablesForElements,
  getEffectiveStatusSystemCode,
  sanitizeAgendaRelationalIntegrity,
} from './referenceTablesAndSchema.ts';
import {
  DEFAULT_SORT_CONFIG,
  sortElements,
  normalizeTextKey,
} from './filtersSearchAndSort.ts';

export function applySelectionAction(
  allElements: AgendaElement[],
  visibleElements: AgendaElement[],
  shouldSelect: boolean
): AgendaElement[] {
  if (!shouldSelect) {
    return allElements.map((t) => ({ ...t, selection: false }));
  }
  const visibleIds = new Set(visibleElements.map((t) => t.id_element));
  return allElements.map((t) => ({
    ...t,
    selection: visibleIds.has(t.id_element),
  }));
}

export function moveElementToDate(elements: AgendaElement[], elementId: number, newDate: string): AgendaElement[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
    return elements;
  }
  const elementIndex = elements.findIndex((t) => t.id_element === elementId);
  if (elementIndex === -1) {
    return elements;
  }
  if (elements[elementIndex].date_prevue === newDate) {
    return elements;
  }
  return elements.map((t) => {
    if (t.id_element === elementId) {
      const recPid = getRecurrenceExceptionParentId(t);
      const origIso = getRecurrenceExceptionOriginDate(t);
      if (recPid !== null && origIso !== null) {
        const next: AgendaElement = {
          ...t,
          date_prevue: newDate,
          id_element_parent: recPid,
          date_exception_source: origIso,
        };
        delete next.recurrence_source_parent_id;
        delete next.recurrence_origin_date;
        return next;
      }
      return { ...t, date_prevue: newDate };
    }
    return t;
  });
}

export function reorderElements(
  elements: AgendaElement[],
  draggedId: number,
  targetId: number,
  position: 'before' | 'after' = 'before',
  newDate?: string
): AgendaElement[] {
  if (draggedId === targetId) {
    return elements;
  }
  const draggedIndex = elements.findIndex((t) => t.id_element === draggedId);
  const targetIndex = elements.findIndex((t) => t.id_element === targetId);

  if (draggedIndex === -1 || targetIndex === -1) {
    return elements;
  }

  const result = [...elements];
  let [draggedItem] = result.splice(draggedIndex, 1);

  if (newDate && /^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
    draggedItem = { ...draggedItem, date_prevue: newDate };
  }

  const newTargetIndex = result.findIndex((t) => t.id_element === targetId);
  const insertionIndex = position === 'after' ? newTargetIndex + 1 : newTargetIndex;

  result.splice(insertionIndex, 0, draggedItem);
  return result.map((t, idx) => ({ ...t, ordre: idx + 1 }));
}

export function isElementActiveForAgendaCount(element: Partial<AgendaElement> | null | undefined): boolean {
  if (!element) return false;
  if (element.isVirtualRecurrence) return false;
  if (typeof element.id_element === 'number' && element.id_element <= 0) return false;
  if ((element as any).isTrash) return false;
  const normalizedStatus = String(element.statut ?? 'Active')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (
    normalizedStatus === 'termine' ||
    normalizedStatus === 'terminee' ||
    normalizedStatus === 'supprime' ||
    normalizedStatus === 'supprimee' ||
    normalizedStatus === 'corbeille'
  ) {
    return false;
  }
  return true;
}

export function countActiveElementsForAgenda(elements: Array<Partial<AgendaElement>> | null | undefined): number {
  if (!Array.isArray(elements)) return 0;
  return elements.filter(isElementActiveForAgendaCount).length;
}

export interface AgendaLeafStatusBreakdown {
  activeCount: number;
  completedCount: number;
  trashCount: number;
}

/**
 * Calcule pour un agenda les 3 compteurs explicites sur les seuls éléments finaux
 * (éléments réels hors occurrences virtuelles, sans sous-éléments enfants actifs/éligibles) :
 * 1. `activeCount` : éléments actifs (incluant impérativement le statut « Nouveau »).
 * 2. `completedCount` : éléments terminés.
 * 3. `trashCount` : éléments dans la corbeille (« Supprimé » / `isTrash`).
 */
export function computeAgendaLeafStatusBreakdown(
  elements: Array<Partial<AgendaElement>> | null | undefined,
  refTables?: Partial<AgendaReferenceTables>
): AgendaLeafStatusBreakdown {
  if (!Array.isArray(elements) || elements.length === 0) {
    return { activeCount: 0, completedCount: 0, trashCount: 0 };
  }

  const realItems: Array<{
    id: number;
    parentId: number;
    bucket: 'active' | 'completed' | 'trash';
  }> = [];
  const seenPositiveIds = new Set<number>();
  const nonTrashedParentIds = new Set<number>();
  const allParentIds = new Set<number>();

  for (const raw of elements) {
    if (!raw || raw.isVirtualRecurrence) continue;
    const rawId = Number(raw.id_element);
    const id = Number.isFinite(rawId) && rawId > 0 ? Math.trunc(rawId) : 0;
    if (id > 0) {
      if (seenPositiveIds.has(id)) continue;
      seenPositiveIds.add(id);
    }

    const rawPid = Number(raw.parentId);
    const parentId =
      Number.isFinite(rawPid) && rawPid > 0 && Math.trunc(rawPid) !== id
        ? Math.trunc(rawPid)
        : 0;

    const stCode = getEffectiveStatusSystemCode(raw, refTables);
    const normStatut = String(raw.statut || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    const isTrash =
      Boolean(raw.isTrash) ||
      stCode === 'supprime' ||
      normStatut === 'supprime' ||
      normStatut === 'supprimee' ||
      normStatut === 'corbeille';
    const isCompleted =
      !isTrash &&
      (stCode === 'termine' || normStatut === 'termine' || normStatut === 'terminee');
    const bucket: 'active' | 'completed' | 'trash' = isTrash
      ? 'trash'
      : isCompleted
        ? 'completed'
        : 'active';

    if (parentId > 0) {
      allParentIds.add(parentId);
      if (!isTrash) {
        nonTrashedParentIds.add(parentId);
      }
    }

    realItems.push({ id, parentId, bucket });
  }

  let activeCount = 0;
  let completedCount = 0;
  let trashCount = 0;

  for (const item of realItems) {
    if (item.bucket === 'trash') {
      if (item.id > 0 && allParentIds.has(item.id)) continue;
      trashCount++;
    } else {
      if (item.id > 0 && nonTrashedParentIds.has(item.id)) continue;
      if (item.bucket === 'completed') {
        completedCount++;
      } else {
        activeCount++;
      }
    }
  }

  return { activeCount, completedCount, trashCount };
}

export function formatAgendaLeafStatusBreakdown(counts: AgendaLeafStatusBreakdown): string {
  const act = Math.max(0, Math.trunc(Number(counts?.activeCount) || 0));
  const comp = Math.max(0, Math.trunc(Number(counts?.completedCount) || 0));
  const trash = Math.max(0, Math.trunc(Number(counts?.trashCount) || 0));
  return `${act} actif${act > 1 ? 's' : ''} · ${comp} terminé${comp > 1 ? 's' : ''} · ${trash} à supprimer`;
}

export type ElementDeleteMode = 'trash' | 'permanent';

/**
 * Retourne récursivement les identifiants (`id_element`) de toute la descendance (`parentId`)
 * des éléments fournies, sans boucle infinie même en cas de cycle accidentel.
 */
export function getElementDescendantIds(
  elements: Array<Pick<AgendaElement, 'id_element' | 'parentId' | 'isVirtualRecurrence'>>,
  rootIds: Iterable<number>
): number[] {
  const childrenByParent = new Map<number, number[]>();
  for (const t of elements || []) {
    if (!t || t.isVirtualRecurrence || typeof t.id_element !== 'number' || t.id_element <= 0) continue;
    const pid = typeof t.parentId === 'number' && Number.isFinite(t.parentId) && t.parentId > 0 ? Math.trunc(t.parentId) : null;
    if (pid && pid !== t.id_element) {
      const list = childrenByParent.get(pid) || [];
      list.push(t.id_element);
      childrenByParent.set(pid, list);
    }
  }

  const visited = new Set<number>();
  const descendants: number[] = [];
  const queue: number[] = [];

  for (const rawId of rootIds) {
    const id = Math.trunc(Number(rawId));
    if (Number.isFinite(id) && id > 0 && !visited.has(id)) {
      visited.add(id);
      queue.push(id);
    }
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    const kids = childrenByParent.get(current) || [];
    for (const kid of kids) {
      if (!visited.has(kid)) {
        visited.add(kid);
        descendants.push(kid);
        queue.push(kid);
      }
    }
  }
  return descendants;
}

/**
 * Supprime un ou plusieurs enregistrements d'éléments EN CASCADE sur toute leur descendance (`parentId`)
 * sous réserve de la contrainte d'intégrité hiérarchique (Section 6) :
 * - Si au moins un descendant direct ou indirect (profondeur N+1..N+k) d'un élément ciblée est encore actif,
 *   l'opération est bloquée (`ok: false`, `blockedParentIds`, `activeDescendantIds`, `message`).
 * - Sinon, la suppression (`'trash'` ou `'permanent'`) s'applique en cascade à toute la descendance clôturée/supprimée (Section 5.C).
 */
export function deleteElementsFromList(
  elements: AgendaElement[],
  idsToDelete: Iterable<number>,
  mode: ElementDeleteMode = 'trash',
  refTables?: Partial<AgendaReferenceTables>
): {
  ok: boolean;
  blockedParentIds: number[];
  activeDescendantIds: number[];
  message: string;
  elements: AgendaElement[];
  affectedCount: number;
  cascadedSubElementCount: number;
  restoredRecurrenceExceptions?: Array<{
    parentId: number;
    originDate: string;
    occurrenceIndex: number;
  }>;
} {
  const idSet = new Set<number>();
  for (const rawId of idsToDelete) {
    const n = Number(rawId);
    if (Number.isFinite(n) && n > 0) {
      idSet.add(Math.trunc(n));
    }
  }
  if (idSet.size === 0 || !Array.isArray(elements) || elements.length === 0) {
    return {
      ok: true,
      blockedParentIds: [],
      activeDescendantIds: [],
      message: '',
      elements: Array.isArray(elements) ? [...elements] : [],
      affectedCount: 0,
      cascadedSubElementCount: 0,
      restoredRecurrenceExceptions: [],
    };
  }

  const validation = validateParentHierarchyTransition(
    elements,
    idSet,
    mode === 'permanent' ? 'permanent' : 'trash',
    refTables
  );
  if (!validation.allowed) {
    return {
      ok: false,
      blockedParentIds: validation.blockedParentIds,
      activeDescendantIds: validation.activeDescendantIds,
      message: validation.message,
      elements: elements.map((t) => ({ ...t })),
      affectedCount: 0,
      cascadedSubElementCount: 0,
      restoredRecurrenceExceptions: [],
    };
  }

  const descendants = getElementDescendantIds(elements, idSet);
  let cascadedSubElementCount = 0;
  for (const descId of descendants) {
    if (!idSet.has(descId)) {
      idSet.add(descId);
      cascadedSubElementCount++;
    }
  }

  if (mode === 'permanent') {
    let affectedCount = 0;
    const deletedExceptionsByParent = new Map<
      number,
      Array<{ originDate: string; occurrenceIndex: number; deletedId: number }>
    >();
    const filtered = elements.filter((t) => {
      if (!t.isVirtualRecurrence && idSet.has(t.id_element)) {
        affectedCount++;
        const recPid = getRecurrenceExceptionParentId(t);
        const origIso = getRecurrenceExceptionOriginDate(t);
        if (recPid !== null && origIso !== null && !idSet.has(recPid)) {
          const occIdx =
            typeof t.exception_occurrence_index === 'number' && t.exception_occurrence_index >= 1
              ? Math.trunc(t.exception_occurrence_index)
              : 1;
          const list = deletedExceptionsByParent.get(recPid) || [];
          list.push({ originDate: origIso, occurrenceIndex: occIdx, deletedId: t.id_element });
          deletedExceptionsByParent.set(recPid, list);
        }
        return false;
      }
      return true;
    });

    const remainingIds = new Set<number>(
      filtered.filter((t) => !t.isVirtualRecurrence && t.id_element > 0).map((t) => t.id_element)
    );
    const restoredRecurrenceExceptions: Array<{
      parentId: number;
      originDate: string;
      occurrenceIndex: number;
    }> = [];
    for (const [pid, entries] of deletedExceptionsByParent.entries()) {
      if (remainingIds.has(pid)) {
        for (const e of entries) {
          restoredRecurrenceExceptions.push({
            parentId: pid,
            originDate: e.originDate,
            occurrenceIndex: e.occurrenceIndex,
          });
        }
      }
    }

    const remaining = filtered.map((t) => {
      const next = { ...t };
      const recPid = getRecurrenceExceptionParentId(next);
      if (recPid !== null && idSet.has(recPid)) {
        next.id_element_parent = null;
        delete next.recurrence_source_parent_id;
        delete next.date_exception_source;
        delete next.recurrence_origin_date;
        delete next.exception_occurrence_index;
      }
      if (next.parentId && idSet.has(next.parentId)) {
        next.parentId = null;
      }
      const canceledForParent = deletedExceptionsByParent.get(next.id_element);
      if (canceledForParent && Array.isArray(next.recurrence_exceptions)) {
        const filteredExc = next.recurrence_exceptions.filter(
          (ex) =>
            !canceledForParent.some(
              (c) =>
                ex.moved_element_id === c.deletedId ||
                (ex.origin_date === c.originDate && (ex.occurrence_index || 1) === c.occurrenceIndex)
            )
        );
        if (filteredExc.length > 0) {
          next.recurrence_exceptions = filteredExc;
        } else {
          delete next.recurrence_exceptions;
        }
      }
      return next;
    });

    return {
      ok: true,
      blockedParentIds: [],
      activeDescendantIds: [],
      message: '',
      elements: remaining,
      affectedCount,
      cascadedSubElementCount,
      restoredRecurrenceExceptions,
    };
  }

  const supprimeItem =
    refTables?.statuts?.find((it) => it.systemCode === 'supprime') ||
    DEFAULT_STATUTS.find((it) => it.systemCode === 'supprime')!;

  const trashedNowIso = new Date().toISOString();
  let affectedCount = 0;
  const updated = elements.map((t) => {
    if (!t.isVirtualRecurrence && idSet.has(t.id_element)) {
      const code = getEffectiveStatusSystemCode(t, refTables);
      const becameTrash = code !== 'supprime' || Boolean(t.isTrash);
      if (becameTrash || t.selection) {
        affectedCount++;
      }
      const next: AgendaElement = {
        ...t,
        statut: supprimeItem.nom,
        statutId: supprimeItem.id,
        selection: false,
        ...(becameTrash ? { updatedAt: trashedNowIso } : {}),
      };
      delete next.isTrash;
      return next;
    }
    return { ...t };
  });
  return {
    ok: true,
    blockedParentIds: [],
    activeDescendantIds: [],
    message: '',
    elements: updated,
    affectedCount,
    cascadedSubElementCount,
  };
}

/**
 * Purge automatiquement de la corbeille les éléments supprimés dont l'ancienneté (`updatedAt`)
 * dépasse le délai de rétention `retentionDays` (`suppression_jours`, borné 1..365).
 * Les anciens éléments en corbeille dépourvus d'`updatedAt` reçoivent un horodatage initial
 * sans suppression surprise afin de préserver une rétrocompatibilité 100 % descendante.
 */
export function purgeExpiredTrashElements(
  elements: AgendaElement[],
  retentionDays: unknown,
  refTables?: Partial<AgendaReferenceTables>,
  nowMs: number = Date.now()
): {
  elements: AgendaElement[];
  purgedIds: number[];
  stampedCount: number;
} {
  if (!Array.isArray(elements) || elements.length === 0) {
    return { elements: [], purgedIds: [], stampedCount: 0 };
  }
  const parsedDays = Number(retentionDays);
  const clampedDays =
    Number.isFinite(parsedDays) && parsedDays >= 1
      ? Math.min(365, Math.trunc(parsedDays))
      : 7;
  const cutoffMs = nowMs - clampedDays * 86_400_000;
  const fallbackStampIso = new Date(nowMs).toISOString();

  const expiredCandidateIds: number[] = [];
  let stampedCount = 0;
  const workingList = elements.map((t) => {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0)) return t;
    const isTrashed =
      getEffectiveStatusSystemCode(t, refTables) === 'supprime' || Boolean(t.isTrash);
    if (!isTrashed) return t;
    const tsRaw = typeof t.updatedAt === 'string' ? t.updatedAt.trim() : '';
    const tsMs = tsRaw ? Date.parse(tsRaw) : NaN;
    if (!Number.isFinite(tsMs)) {
      stampedCount++;
      return { ...t, updatedAt: fallbackStampIso };
    }
    if (tsMs <= cutoffMs) {
      expiredCandidateIds.push(t.id_element);
    }
    return t;
  });

  if (expiredCandidateIds.length === 0) {
    return { elements: workingList, purgedIds: [], stampedCount };
  }

  const safeIdsToPurge = new Set<number>();
  for (const cid of expiredCandidateIds) {
    const check = validateParentHierarchyTransition(workingList, [cid], 'permanent', refTables);
    if (check.allowed) {
      safeIdsToPurge.add(cid);
      for (const descId of getElementDescendantIds(workingList, [cid])) {
        safeIdsToPurge.add(descId);
      }
    }
  }

  if (safeIdsToPurge.size === 0) {
    return { elements: workingList, purgedIds: [], stampedCount };
  }

  const purgedIds: number[] = [];
  const purgedExceptionsByParent = new Map<
    number,
    Array<{ originDate: string; occurrenceIndex: number; deletedId: number }>
  >();
  const remaining = workingList
    .filter((t) => {
      if (t && !t.isVirtualRecurrence && safeIdsToPurge.has(t.id_element)) {
        purgedIds.push(t.id_element);
        const recPid = getRecurrenceExceptionParentId(t);
        const origIso = getRecurrenceExceptionOriginDate(t);
        if (recPid !== null && origIso !== null && !safeIdsToPurge.has(recPid)) {
          const occIdx =
            typeof t.exception_occurrence_index === 'number' && t.exception_occurrence_index >= 1
              ? Math.trunc(t.exception_occurrence_index)
              : 1;
          const list = purgedExceptionsByParent.get(recPid) || [];
          list.push({ originDate: origIso, occurrenceIndex: occIdx, deletedId: t.id_element });
          purgedExceptionsByParent.set(recPid, list);
        }
        return false;
      }
      return true;
    })
    .map((t) => {
      if (!t) return t;
      const recPid = getRecurrenceExceptionParentId(t);
      const clearLegacyParent = recPid !== null && safeIdsToPurge.has(recPid);
      const clearParent = t.parentId && safeIdsToPurge.has(t.parentId);
      const canceledForParent = purgedExceptionsByParent.get(t.id_element);
      if (!clearLegacyParent && !clearParent && !canceledForParent) return t;
      const next: AgendaElement = {
        ...t,
        ...(clearLegacyParent ? { id_element_parent: null } : {}),
        ...(clearParent ? { parentId: null } : {}),
      };
      if (clearLegacyParent) {
        delete next.recurrence_source_parent_id;
        delete next.date_exception_source;
        delete next.recurrence_origin_date;
        delete next.exception_occurrence_index;
      }
      if (canceledForParent && Array.isArray(next.recurrence_exceptions)) {
        const filteredExc = next.recurrence_exceptions.filter(
          (ex) =>
            !canceledForParent.some(
              (c) =>
                ex.moved_element_id === c.deletedId ||
                (ex.origin_date === c.originDate && (ex.occurrence_index || 1) === c.occurrenceIndex)
            )
        );
        if (filteredExc.length > 0) {
          next.recurrence_exceptions = filteredExc;
        } else {
          delete next.recurrence_exceptions;
        }
      }
      return next;
    });

  return { elements: remaining, purgedIds, stampedCount };
}

/**
 * Compteur dynamique pour la vue "Agenda des Éléments" (Spécifications V1.6) :
 * Compte uniquement les éléments affichées en excluant :
 * - Les éléments supprimées (corbeille)
 * - Les éléments terminés
 * - Les occurrences périodiques
 */
export function countAgendaElements(elements: AgendaElement[]): number {
  return countActiveElementsForAgenda(elements);
}

/**
 * Compteur dynamique pour les vues de calendrier (Journée, Semaine, Mois, Année) (Spécifications V1.6) :
 * Compte les éléments affichées en excluant :
 * - Les éléments supprimées (corbeille)
 * - Les éléments terminés
 * mais en incluant les occurrences périodiques affichées.
 */
export function countCalendarElements(
  elements: AgendaElement[],
  refTables?: Partial<AgendaReferenceTables>
): number {
  return elements.filter((t) => {
    if (!t || (t as any).isTrash) return false;
    const stCode = getEffectiveStatusSystemCode(t, refTables);
    return stCode !== 'supprime' && stCode !== 'termine';
  }).length;
}

/**
 * Vérifie si un élément (réelle ou occurrence virtuelle) peut être déposée sur une date cible.
 * Tous les éléments (y compris les occurrences récurrentes dissociées en exceptions uniques) sont autorisées.
 */
export function canDropElementOnDate(
  _element: Pick<AgendaElement, 'date_prevue' | 'isVirtualRecurrence'>,
  targetDate: string
): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(targetDate);
}

/**
 * Réordonne manuellement les éléments (réelles ET occurrences récurrentes) d'une journée cible,
 * en respectant le sens ('asc' | 'desc') du critère `ordre` dans le tri actif.
 */
export function reorderIntraDayElements(
  dayElements: AgendaElement[],
  draggedKey: string,
  targetKey: string,
  position: 'before' | 'after' = 'before',
  existingMap: Record<string, number> = {},
  orderDirection: 'asc' | 'desc' = 'asc'
): {
  ok: boolean;
  reason?: string;
  orderedKeys: string[];
  nextMap: Record<string, number>;
  realElementOrders: Record<number, number>;
} {
  const draggedElement = dayElements.find((t) => getElementIntraDayKey(t) === draggedKey);
  const targetElement = dayElements.find((t) => getElementIntraDayKey(t) === targetKey);
  if (!draggedElement || !targetElement || draggedKey === targetKey) {
    return {
      ok: false,
      reason: 'invalid-target',
      orderedKeys: dayElements.map((t) => getElementIntraDayKey(t)),
      nextMap: { ...existingMap },
      realElementOrders: {},
    };
  }

  const targetDate = targetElement.date_prevue;
  const sameDayElements = dayElements.filter((t) => t.date_prevue === targetDate);
  const orderedKeys = sameDayElements.map((t) => getElementIntraDayKey(t));
  if (!orderedKeys.includes(draggedKey)) {
    orderedKeys.push(draggedKey);
  }
  const reorderedKeys = computeReorderedIds(orderedKeys, draggedKey, targetKey, position);
  const nextMap: Record<string, number> = { ...existingMap };
  const realElementOrders: Record<number, number> = {};
  const total = reorderedKeys.length;

  reorderedKeys.forEach((key, idx) => {
    const newRank = orderDirection === 'desc' ? total - idx : idx + 1;
    nextMap[key] = newRank;
    if (key.startsWith('real:')) {
      const id = Number(key.slice(5));
      if (Number.isFinite(id) && id > 0) {
        realElementOrders[id] = newRank;
      }
    }
  });

  return {
    ok: true,
    orderedKeys: reorderedKeys,
    nextMap,
    realElementOrders,
  };
}

export function countVisibleElements(visibleElements: AgendaElement[] | null | undefined): number {
  if (!Array.isArray(visibleElements)) return 0;
  return visibleElements.length;
}

export interface AgendaStateSlice {
  parametres?: Parametres;
  personnes: Personne[];
  elements: AgendaElement[];
  refTables?: AgendaReferenceTables;
}

export interface MultiAgendaTransferResult {
  sourceElements: AgendaElement[];
  updatedTargets: Record<string, AgendaStateSlice>;
  transferredCount: number;
  targetAgendaCount: number;
}

function clonePersonneIntoAgenda(
  sourcePerson: Personne | undefined,
  targetPeople: Personne[],
  targetPersonMap: Map<number, number>
): number | null {
  if (!sourcePerson || !sourcePerson.id_personne) return null;
  if (targetPersonMap.has(sourcePerson.id_personne)) {
    return targetPersonMap.get(sourcePerson.id_personne)!;
  }
  const sPrenom = normalizeTextKey(sourcePerson.prenom);
  const sNom = normalizeTextKey(sourcePerson.nom);
  const existing = targetPeople.find(
    (p) =>
      normalizeTextKey(p.prenom) === sPrenom &&
      normalizeTextKey(p.nom) === sNom &&
      normalizeTextKey(p.entreprise) === normalizeTextKey(sourcePerson.entreprise)
  );
  if (existing) {
    targetPersonMap.set(sourcePerson.id_personne, existing.id_personne);
    return existing.id_personne;
  }
  const nextId = Math.max(0, ...targetPeople.map((p) => p.id_personne || 0)) + 1;
  const cloned: Personne = {
    ...sourcePerson,
    id_personne: nextId,
    ...(sourcePerson.medias ? { medias: cloneMediaArray(sourcePerson.medias) } : {}),
  };
  targetPeople.push(cloned);
  targetPersonMap.set(sourcePerson.id_personne, nextId);
  return nextId;
}

/**
 * Copie ou déplace un ensemble d'éléments sélectionnés EN CASCADE (toute la descendance `parentId`
 * est incluse et sa hiérarchie `parentId` est remappée dans l'agenda cible) vers 1..N agendas cibles.
 */
export function transferElementsBetweenAgendas(params: {
  sourceAgendaId: string;
  sourceElements: AgendaElement[];
  sourcePeople: Personne[];
  sourceRefTables?: AgendaReferenceTables;
  selectedElementIds: number[];
  targetAgendas: Record<string, AgendaStateSlice>;
  targetAgendaIds: string[];
  mode: 'copy' | 'move';
}): MultiAgendaTransferResult {
  const {
    sourceAgendaId,
    sourceElements,
    sourcePeople,
    sourceRefTables,
    selectedElementIds,
    targetAgendas,
    targetAgendaIds,
    mode,
  } = params;

  const normalizedSelectedIds = new Set<number>();
  for (const rawId of selectedElementIds || []) {
    if (rawId > 0) {
      normalizedSelectedIds.add(rawId);
    } else if (rawId < 0) {
      const virt = sourceElements.find((t) => t.id_element === rawId);
      if (virt?.parent_element_id && virt.parent_element_id > 0) {
        normalizedSelectedIds.add(virt.parent_element_id);
      }
    }
  }

  // Inclusion récursive de tous les sous-éléments descendants
  const allDescendants = getElementDescendantIds(sourceElements, normalizedSelectedIds);
  for (const descId of allDescendants) {
    normalizedSelectedIds.add(descId);
  }

  const elementsToTransfer = sourceElements.filter(
    (t) => !t.isVirtualRecurrence && normalizedSelectedIds.has(t.id_element)
  );

  const includesCurrentAgenda = Boolean(targetAgendaIds && targetAgendaIds.includes(sourceAgendaId));
  const duplicateInCurrent = mode === 'copy' && includesCurrentAgenda;
  const uniqueTargets = Array.from(
    new Set((targetAgendaIds || []).filter((id) => Boolean(id) && id !== sourceAgendaId))
  );

  if (elementsToTransfer.length === 0 || (uniqueTargets.length === 0 && !duplicateInCurrent)) {
    return {
      sourceElements: sourceElements.map((t) => ({ ...t })),
      updatedTargets: {},
      transferredCount: 0,
      targetAgendaCount: 0,
    };
  }

  let currentWorkingElements = sourceElements;
  let duplicatedInCurrentCount = 0;
  if (duplicateInCurrent) {
    const dupRes = duplicateElementsWithCascade(currentWorkingElements, normalizedSelectedIds);
    currentWorkingElements = dupRes.elements;
    duplicatedInCurrentCount = dupRes.clonedCount;
  }

  const sourcePersonById = new Map<number, Personne>();
  for (const p of sourcePeople || []) {
    if (p && p.id_personne) sourcePersonById.set(p.id_personne, p);
  }
  const effectiveSourceRefs = ensureReferenceTablesForElements(sourceRefTables, sourceElements).refTables;

  const updatedTargets: Record<string, AgendaStateSlice> = {};
  for (const targetId of uniqueTargets) {
    const existingTarget = targetAgendas[targetId];
    if (!existingTarget) continue;

    const targetPeople = (existingTarget.personnes || []).map((p) => ({
      ...p,
      ...(p.medias ? { medias: cloneMediaArray(p.medias) } : {}),
    }));
    if (targetPeople.length === 0) {
      targetPeople.push({
        id_personne: 1,
        type_acteur: 2,
        prenom: 'Responsable principal',
        role: 'Responsable',
      });
    }

    const targetElements = (existingTarget.elements || [])
      .filter((t) => !t.isVirtualRecurrence)
      .map((t) => ({
        ...t,
        ...(t.medias ? { medias: cloneMediaArray(t.medias) } : {}),
      }));

    const targetRefs = ensureReferenceTablesForElements(existingTarget.refTables, targetElements).refTables;
    // Transférer les entrées de tables de référence utilisées par les éléments transférées
    const ensureRefEntryInTarget = (kind: RefTableKind, itemId?: string | null, itemNom?: string) => {
      const list = targetRefs[kind];
      if (itemId && list.some((it) => it.id === itemId)) return;
      if (itemNom && list.some((it) => it.nom.toLowerCase() === itemNom.toLowerCase())) return;
      const srcItem = effectiveSourceRefs[kind].find(
        (it) => (itemId && it.id === itemId) || (itemNom && it.nom.toLowerCase() === itemNom.toLowerCase())
      );
      if (srcItem) {
        list.push({ ...srcItem });
      }
    };

    let nextElementId = Math.max(0, ...targetElements.map((t) => t.id_element || 0));
    const personRemap = new Map<number, number>();
    const elementIdRemap = new Map<number, number>();
    const newlyPushed: Array<{ srcParentId: number | null | undefined; element: AgendaElement }> = [];

    for (const srcElement of elementsToTransfer) {
      nextElementId++;
      elementIdRemap.set(srcElement.id_element, nextElementId);
      ensureRefEntryInTarget('priorites', srcElement.prioriteId, srcElement.priorite);
      ensureRefEntryInTarget('statuts', srcElement.statutId, srcElement.statut);
      const catIds = getElementCategoryIds(srcElement);
      for (const cid of catIds) {
        ensureRefEntryInTarget('categories', cid, undefined);
      }

      const resolveActor = (srcActorId: number | null | undefined, fallbackId: number | null): number | null => {
        if (!srcActorId) return fallbackId;
        const srcP = sourcePersonById.get(srcActorId);
        if (!srcP) return targetPeople.some((p) => p.id_personne === srcActorId) ? srcActorId : fallbackId;
        return clonePersonneIntoAgenda(srcP, targetPeople, personRemap) ?? fallbackId;
      };

      const defaultRespId = targetPeople[0]?.id_personne || 1;
      const clonedMedias = cloneMediaArray(srcElement.medias);
      const clonedElement: AgendaElement = {
        ...srcElement,
        id_element: nextElementId,
        uid: generatePermanentItemUid('el'),
        parentId: null,
        selection: false,
        id_element_parent: null,
        isVirtualRecurrence: false,
        categoryIds: [...catIds],
        categorieId: catIds[0] || null,
        ...(Array.isArray(srcElement.recurrence_days_of_week)
          ? { recurrence_days_of_week: [...srcElement.recurrence_days_of_week] }
          : {}),
        ...(Array.isArray(srcElement.recurrence_weeks_of_month)
          ? { recurrence_weeks_of_month: [...srcElement.recurrence_weeks_of_month] }
          : {}),
        ...(srcElement.recurrence_week_days_map
          ? {
              recurrence_week_days_map: Object.fromEntries(
                Object.entries(srcElement.recurrence_week_days_map).map(([k, v]) => [k, [...v]])
              ),
            }
          : {}),
        ...(Array.isArray(srcElement.recurrence_months)
          ? { recurrence_months: [...srcElement.recurrence_months] }
          : {}),
        id_responsable: resolveActor(srcElement.id_responsable, defaultRespId) || defaultRespId,
        id_demandeur: resolveActor(srcElement.id_demandeur, null),
        id_executant: resolveActor(srcElement.id_executant, null),
        id_fournisseur: resolveActor(srcElement.id_fournisseur, null),
        id_sous_traitant: resolveActor(srcElement.id_sous_traitant, null),
        ...(clonedMedias ? { medias: clonedMedias } : {}),
      };
      delete clonedElement.date_exception_source;
      delete clonedElement.exception_occurrence_index;
      delete clonedElement.occurrence_index;
      delete clonedElement.occurrence_total;
      newlyPushed.push({ srcParentId: srcElement.parentId, element: clonedElement });
      targetElements.push(clonedElement);
    }

    // Remapper les liens parentId entre éléments transférées dans la cible
    for (const entry of newlyPushed) {
      if (entry.srcParentId && elementIdRemap.has(entry.srcParentId)) {
        entry.element.parentId = elementIdRemap.get(entry.srcParentId)!;
      }
    }

    const sanitizedTarget = sanitizeAgendaRelationalIntegrity({
      parametres: existingTarget.parametres,
      personnes: targetPeople,
      elements: targetElements,
      refTables: targetRefs,
    });
    updatedTargets[targetId] = {
      ...(existingTarget.parametres ? { parametres: { ...existingTarget.parametres } } : {}),
      personnes: sanitizedTarget.personnes,
      elements: sanitizedTarget.elements,
      refTables: sanitizedTarget.refTables,
    };
  }

  const transferredIds = new Set(elementsToTransfer.map((t) => t.id_element));
  const rawNextSourceElements =
    mode === 'move'
      ? currentWorkingElements
          .filter((t) => !transferredIds.has(t.id_element))
          .map((t) => ({
            ...t,
            parentId: t.parentId && transferredIds.has(t.parentId) ? null : (t.parentId ?? null),
            id_element_parent:
              t.id_element_parent && transferredIds.has(t.id_element_parent) ? null : (t.id_element_parent ?? null),
          }))
      : currentWorkingElements.map((t) => ({ ...t, selection: false }));
  const nextSourceElements = sanitizeAgendaRelationalIntegrity({
    personnes: sourcePeople,
    elements: rawNextSourceElements,
    refTables: effectiveSourceRefs,
  }).elements;

  return {
    sourceElements: nextSourceElements,
    updatedTargets,
    transferredCount: duplicateInCurrent ? (duplicatedInCurrentCount || elementsToTransfer.length) : elementsToTransfer.length,
    targetAgendaCount: Object.keys(updatedTargets).length + (duplicateInCurrent ? 1 : 0),
  };
}

/**
 * Réordonne manuellement un élément réelle par rapport à l'ordre actuellement affiché à l'écran (`visibleElements`),
 * tout en préservant l'ordre relatif des éléments masqués et en mettant à jour `ordre` et `intraDayOrderMap`.
 */
export function reorderElementListByVisibleOrder(
  allElements: AgendaElement[],
  visibleElements: AgendaElement[],
  draggedId: number,
  targetId: number,
  position: 'before' | 'after' = 'before',
  options?: {
    newDate?: string | null;
    existingIntraDayMap?: Record<string, number>;
    orderDirection?: 'asc' | 'desc';
  }
): {
  changed: boolean;
  elements: AgendaElement[];
  nextMap: Record<string, number>;
} {
  const baseMap = { ...(options?.existingIntraDayMap || {}) };
  const orderDirection = options?.orderDirection === 'desc' ? 'desc' : 'asc';
  if (!draggedId || !targetId || draggedId <= 0 || targetId <= 0 || draggedId === targetId) {
    return { changed: false, elements: allElements.map((t) => ({ ...t })), nextMap: baseMap };
  }

  const realById = new Map<number, AgendaElement>();
  for (const t of allElements) {
    if (t && !t.isVirtualRecurrence && t.id_element > 0) {
      realById.set(t.id_element, { ...t });
    }
  }
  if (!realById.has(draggedId) || !realById.has(targetId)) {
    return { changed: false, elements: allElements.map((t) => ({ ...t })), nextMap: baseMap };
  }

  const orderedIds: string[] = [];
  const seen = new Set<number>();
  for (const vt of visibleElements || []) {
    if (vt && !vt.isVirtualRecurrence && vt.id_element > 0 && realById.has(vt.id_element) && !seen.has(vt.id_element)) {
      orderedIds.push(String(vt.id_element));
      seen.add(vt.id_element);
    }
  }
  for (const t of allElements) {
    if (t && !t.isVirtualRecurrence && t.id_element > 0 && !seen.has(t.id_element)) {
      orderedIds.push(String(t.id_element));
      seen.add(t.id_element);
    }
  }

  const reorderedIds = computeReorderedIds(orderedIds, String(draggedId), String(targetId), position);
  if (options?.newDate && /^\d{4}-\d{2}-\d{2}$/.test(options.newDate)) {
    const movedElement = realById.get(draggedId);
    if (movedElement) {
      movedElement.date_prevue = options.newDate;
    }
  }

  const nextElements: AgendaElement[] = [];
  const total = reorderedIds.length;
  reorderedIds.forEach((idStr, idx) => {
    const id = Number(idStr);
    const element = realById.get(id);
    if (element) {
      const rank = orderDirection === 'desc' ? total - idx : idx + 1;
      element.ordre = rank;
      baseMap[`real:${id}`] = rank;
      nextElements.push(element);
    }
  });

  return {
    changed: true,
    elements: nextElements,
    nextMap: baseMap,
  };
}

/**
 * Détermine si un dépôt sur une autre élément doit adopter la `date_prevue` de la cible
 * afin de respecter strictement l'ordre de tri actif sans altérer la configuration de tri.
 */
export function shouldUpdateDateOnElementDrop(
  customConfig?: SortRule[] | null,
  preserveDateHint: boolean = false
): boolean {
  if (!preserveDateHint) return true;
  const cfg = Array.isArray(customConfig) && customConfig.length > 0 ? customConfig : DEFAULT_SORT_CONFIG;
  const effectiveFields: string[] = [];
  for (const r of cfg) {
    if (r?.field && !effectiveFields.includes(r.field)) effectiveFields.push(r.field);
  }
  for (const r of DEFAULT_SORT_CONFIG) {
    if (r?.field && !effectiveFields.includes(r.field)) effectiveFields.push(r.field);
  }
  const ordreIdx = effectiveFields.indexOf('ordre');
  const dateIdx = effectiveFields.indexOf('date_prevue');
  if (ordreIdx !== -1 && (dateIdx === -1 || ordreIdx < dateIdx)) {
    return false;
  }
  return true;
}

export function canAssignParentElement(
  elements: Array<Pick<AgendaElement, 'id_element' | 'parentId' | 'isVirtualRecurrence'>>,
  childElementId: number | null | undefined,
  candidateParentId: number | null | undefined
): boolean {
  if (candidateParentId === null || candidateParentId === undefined || candidateParentId <= 0) {
    return true;
  }
  const cand = Math.trunc(candidateParentId);
  if (!childElementId || childElementId <= 0) {
    return (elements || []).some((t) => !t.isVirtualRecurrence && t.id_element === cand);
  }
  const child = Math.trunc(childElementId);
  if (cand === child) return false;
  if (!(elements || []).some((t) => !t.isVirtualRecurrence && t.id_element === cand)) return false;
  const descendants = new Set(getElementDescendantIds(elements, [child]));
  return !descendants.has(cand);
}

export interface HierarchicalElementNode {
  element: AgendaElement;
  depth: number;
  childCount: number;
  totalDescendantCount: number;
  hasVisibleChildren: boolean;
  nodeKind: ElementTreeNodeKind;
  isBranch: boolean;
  isLeaf: boolean;
  hiddenParentTitle?: string;
}

export function buildHierarchicalElementList(
  visibleElements: AgendaElement[],
  allElements: AgendaElement[],
  collapsedIds?: Set<number> | number[]
): HierarchicalElementNode[] {
  const collapsedSet = collapsedIds instanceof Set ? collapsedIds : new Set<number>(collapsedIds || []);
  const visibleRealIds = new Set<number>();
  for (const t of visibleElements || []) {
    if (t && !t.isVirtualRecurrence && t.id_element > 0) {
      visibleRealIds.add(t.id_element);
    }
  }
  const allById = new Map<number, AgendaElement>();
  const globalParentIds = new Set<number>();
  for (const t of allElements || []) {
    if (t && !t.isVirtualRecurrence && t.id_element > 0) {
      allById.set(t.id_element, t);
      if (!t.isTrash && t.statut !== 'Supprimé' && typeof t.parentId === 'number' && t.parentId > 0 && t.parentId !== t.id_element) {
        globalParentIds.add(Math.trunc(t.parentId));
      }
    }
  }

  const childrenMap = new Map<number, AgendaElement[]>();
  const roots: Array<{ element: AgendaElement; hiddenParentTitle?: string }> = [];

  for (const t of visibleElements || []) {
    if (!t) continue;
    const pid = !t.isVirtualRecurrence && typeof t.parentId === 'number' && t.parentId > 0 ? t.parentId : null;
    if (pid && pid !== t.id_element && visibleRealIds.has(pid)) {
      const bucket = childrenMap.get(pid) || [];
      bucket.push(t);
      childrenMap.set(pid, bucket);
    } else {
      const hiddenParent = pid ? allById.get(pid) : undefined;
      roots.push({
        element: t,
        ...(hiddenParent ? { hiddenParentTitle: hiddenParent.titre_element } : {}),
      });
    }
  }

  const descMemo = new Map<number, number>();
  const countDescendants = (elementId: number, seen = new Set<number>()): number => {
    if (elementId <= 0 || seen.has(elementId)) return 0;
    const cached = descMemo.get(elementId);
    if (cached !== undefined && seen.size === 0) return cached;
    seen.add(elementId);
    const kids = childrenMap.get(elementId) || [];
    let total = 0;
    let hitCycle = false;
    for (const k of kids) {
      if (seen.has(k.id_element)) {
        hitCycle = true;
        continue;
      }
      const grandKids = childrenMap.get(k.id_element) || [];
      if (grandKids.length === 0) {
        total += 1;
      } else {
        total += countDescendants(k.id_element, seen);
      }
    }
    seen.delete(elementId);
    if (!hitCycle) {
      descMemo.set(elementId, total);
    }
    return total;
  };

  const result: HierarchicalElementNode[] = [];
  const visitedReal = new Set<number>();

  const walk = (element: AgendaElement, depth: number, hiddenParentTitle?: string) => {
    if (!element.isVirtualRecurrence && element.id_element > 0) {
      if (visitedReal.has(element.id_element)) return;
      visitedReal.add(element.id_element);
    }
    const effectiveId = element.isVirtualRecurrence
      ? (typeof element.parent_element_id === 'number' && element.parent_element_id > 0 ? Math.trunc(element.parent_element_id) : 0)
      : (element.id_element > 0 ? Math.trunc(element.id_element) : 0);
    const kids = !element.isVirtualRecurrence && element.id_element > 0 ? childrenMap.get(element.id_element) || [] : [];
    const totalDesc = !element.isVirtualRecurrence && element.id_element > 0 ? countDescendants(element.id_element) : 0;
    const isBranch = kids.length > 0 || (effectiveId > 0 && globalParentIds.has(effectiveId));
    const nodeKind: ElementTreeNodeKind = isBranch ? 'branch' : 'leaf';
    result.push({
      element,
      depth,
      childCount: kids.length,
      totalDescendantCount: totalDesc,
      hasVisibleChildren: kids.length > 0,
      nodeKind,
      isBranch,
      isLeaf: !isBranch,
      ...(hiddenParentTitle ? { hiddenParentTitle } : {}),
    });
    if (kids.length > 0 && !collapsedSet.has(element.id_element)) {
      for (const kid of kids) {
        walk(kid, depth + 1);
      }
    }
  };

  for (const r of roots) {
    walk(r.element, 0, r.hiddenParentTitle);
  }
  return result;
}

export function duplicateElementsWithCascade(
  allElements: AgendaElement[],
  selectedIds: Iterable<number>
): { elements: AgendaElement[]; createdIds: number[]; clonedCount: number } {
  const realElements = (allElements || []).filter((t) => t && !t.isVirtualRecurrence && t.id_element > 0);
  const selectedRoots = new Set<number>();
  for (const rawId of selectedIds) {
    const id = Math.trunc(Number(rawId));
    if (Number.isFinite(id) && id > 0 && realElements.some((t) => t.id_element === id)) {
      selectedRoots.add(id);
    }
  }
  if (selectedRoots.size === 0) {
    return { elements: [...realElements], createdIds: [], clonedCount: 0 };
  }

  const toCloneIds = new Set<number>(selectedRoots);
  for (const descId of getElementDescendantIds(realElements, selectedRoots)) {
    toCloneIds.add(descId);
  }

  let nextId = Math.max(0, ...realElements.map((t) => t.id_element || 0));
  const idRemap = new Map<number, number>();
  const sourceClones = realElements.filter((t) => toCloneIds.has(t.id_element));
  for (const src of sourceClones) {
    nextId++;
    idRemap.set(src.id_element, nextId);
  }

  const createdIds: number[] = [];
  const clonedElements: AgendaElement[] = sourceClones.map((src) => {
    const newId = idRemap.get(src.id_element)!;
    createdIds.push(newId);
    const isSelectedRoot = selectedRoots.has(src.id_element) && (!src.parentId || !toCloneIds.has(src.parentId));
    const remappedParentId =
      src.parentId && idRemap.has(src.parentId) ? idRemap.get(src.parentId)! : src.parentId ?? null;
    const srcCatIds = getElementCategoryIds(src);
    const cloned: AgendaElement = {
      ...src,
      id_element: newId,
      uid: generatePermanentItemUid('el'),
      titre_element: isSelectedRoot ? `${src.titre_element} (copie)` : src.titre_element,
      categorieId: srcCatIds[0] || null,
      categoryIds: [...srcCatIds],
      ...(Array.isArray(src.recurrence_days_of_week)
        ? { recurrence_days_of_week: [...src.recurrence_days_of_week] }
        : {}),
      ...(Array.isArray(src.recurrence_weeks_of_month)
        ? { recurrence_weeks_of_month: [...src.recurrence_weeks_of_month] }
        : {}),
      ...(src.recurrence_week_days_map
        ? {
            recurrence_week_days_map: Object.fromEntries(
              Object.entries(src.recurrence_week_days_map).map(([k, v]) => [k, [...v]])
            ),
          }
        : {}),
      ...(Array.isArray(src.recurrence_months) ? { recurrence_months: [...src.recurrence_months] } : {}),
      parentId: remappedParentId,
      selection: false,
      id_element_parent: null,
      isVirtualRecurrence: false,
      ...(src.medias ? { medias: cloneMediaArray(src.medias) } : {}),
    };
    delete cloned.date_exception_source;
    delete cloned.exception_occurrence_index;
    delete cloned.occurrence_index;
    delete cloned.occurrence_total;
    return cloned;
  });

  return {
    elements: [
      ...realElements.map((t) => ({
        ...t,
        ...(Array.isArray(t.categoryIds) ? { categoryIds: [...t.categoryIds] } : {}),
      })),
      ...clonedElements,
    ],
    createdIds,
    clonedCount: clonedElements.length,
  };
}

/**
 * Détermine si un descendant est encore « actif » au sens des contraintes d'intégrité hiérarchique (Section 6) :
 * - existe dans la liste (non supprimé définitivement) et n'est pas une occurrence virtuelle
 * - n'est pas marqué comme terminé (`systemCode !== 'termine'`)
 * - ET n'est pas marqué pour suppression / corbeille (`!isTrash && systemCode !== 'supprime'`)
 */
export function isElementActiveDescendant(
  element: Partial<AgendaElement> | null | undefined,
  refTables?: Partial<AgendaReferenceTables>
): boolean {
  if (!element || element.isVirtualRecurrence) return false;
  if (element.isTrash) return false;
  const code = getEffectiveStatusSystemCode(element, refTables);
  return code !== 'termine' && code !== 'supprime';
}

/**
 * Parcourt récursivement l'intégralité de l'arborescence descendante (profondeur illimitée N+1 .. N+k,
 * y compris à travers des sous-éléments intermédiaires déjà terminées ou dans la corbeille)
 * et retourne tous les identifiants des descendants encore actifs.
 */
export function getActiveDescendantIds(
  elements: AgendaElement[],
  rootIds: Iterable<number>,
  refTables?: Partial<AgendaReferenceTables>
): number[] {
  if (!Array.isArray(elements) || elements.length === 0) return [];
  const allDescendantIds = getElementDescendantIds(elements, rootIds);
  if (allDescendantIds.length === 0) return [];
  const byId = new Map<number, AgendaElement>();
  for (const t of elements) {
    if (t && !t.isVirtualRecurrence && t.id_element > 0) {
      byId.set(t.id_element, t);
    }
  }
  const activeIds: number[] = [];
  for (const descId of allDescendantIds) {
    const descElement = byId.get(descId);
    if (descElement && isElementActiveDescendant(descElement, refTables)) {
      activeIds.push(descId);
    }
  }
  return activeIds;
}

export function hasActiveDescendants(
  elements: AgendaElement[],
  elementId: number,
  refTables?: Partial<AgendaReferenceTables>
): boolean {
  if (!Number.isFinite(elementId) || elementId <= 0) return false;
  return getActiveDescendantIds(elements, [Math.trunc(elementId)], refTables).length > 0;
}

export interface ParentHierarchyValidationResult {
  allowed: boolean;
  blockedParentIds: number[];
  activeDescendantIds: number[];
  message: string;
}

export function validateParentHierarchyTransition(
  elements: AgendaElement[],
  targetIds: Iterable<number>,
  action: 'complete' | 'trash' | 'permanent',
  refTables?: Partial<AgendaReferenceTables>
): ParentHierarchyValidationResult {
  const blockedParentIds: number[] = [];
  const activeSet = new Set<number>();

  for (const rawId of targetIds) {
    const id = Math.trunc(Number(rawId));
    if (!Number.isFinite(id) || id <= 0) continue;
    const activeDescs = getActiveDescendantIds(elements, [id], refTables);
    if (activeDescs.length > 0) {
      blockedParentIds.push(id);
      for (const d of activeDescs) activeSet.add(d);
    }
  }

  if (blockedParentIds.length === 0) {
    return { allowed: true, blockedParentIds: [], activeDescendantIds: [], message: '' };
  }

  const activeDescendantIds = Array.from(activeSet);
  const actionLabel =
    action === 'complete'
      ? 'marquer comme terminé'
      : action === 'permanent'
        ? 'supprimer définitivement'
        : 'mettre à la corbeille';
  const parentLabel =
    blockedParentIds.length > 1
      ? `${blockedParentIds.length} éléments parents sélectionnés`
      : 'cet élément parent';
  const subCount = activeDescendantIds.length;
  const message = `Action bloquée : impossible de ${actionLabel} ${parentLabel} tant que ${subCount} sous-élément${subCount > 1 ? 's' : ''} actif${subCount > 1 ? 's' : ''} subsiste${subCount > 1 ? 'nt' : ''} dans son arborescence. Terminez ou supprimez d'abord tous les sous-éléments actifs.`;

  return {
    allowed: false,
    blockedParentIds,
    activeDescendantIds,
    message,
  };
}

/**
 * Réouvre automatiquement au statut actif tout ancêtre (`parentId` récursif, sans cycle) qui était
 * clôturé (`termine`) ou en corbeille (`supprime` / `isTrash`) lorsqu'un sous-élément devient actif
 * (réactivation, création d'un sous-élément actif sous un parent terminé, ou rattachement hiérarchique),
 * garantissant qu'aucun parent clôturé ou supprimé ne puisse détenir un sous-élément actif.
 */
export function reopenAncestorsForActiveElements(
  elements: AgendaElement[],
  targetElementIds: Iterable<number>,
  refTables?: Partial<AgendaReferenceTables>
): { elements: AgendaElement[]; reopenedParentIds: number[] } {
  if (!Array.isArray(elements) || elements.length === 0) {
    return { elements: Array.isArray(elements) ? [...elements] : [], reopenedParentIds: [] };
  }

  const realById = new Map<number, AgendaElement>();
  for (const t of elements) {
    if (t && !t.isVirtualRecurrence && t.id_element > 0) {
      realById.set(t.id_element, t);
    }
  }

  const activeSeedIds = new Set<number>();
  for (const rawId of targetElementIds || []) {
    const id = Math.trunc(Number(rawId));
    if (!Number.isFinite(id) || id <= 0) continue;
    const node = realById.get(id);
    if (!node) continue;
    if (isElementActiveDescendant(node, refTables) || getActiveDescendantIds(elements, [id], refTables).length > 0) {
      activeSeedIds.add(id);
    }
  }

  if (activeSeedIds.size === 0) {
    return { elements: elements.map((t) => ({ ...t })), reopenedParentIds: [] };
  }

  const ancestorsToReopen = new Set<number>();
  for (const seedId of activeSeedIds) {
    const visited = new Set<number>([seedId]);
    let cur = realById.get(seedId);
    while (cur && typeof cur.parentId === 'number' && cur.parentId > 0 && !visited.has(cur.parentId)) {
      const pid = Math.trunc(cur.parentId);
      visited.add(pid);
      const parentEl = realById.get(pid);
      if (!parentEl) break;
      const pCode = getEffectiveStatusSystemCode(parentEl, refTables);
      if (Boolean(parentEl.isTrash) || pCode === 'termine' || pCode === 'supprime') {
        ancestorsToReopen.add(pid);
      }
      cur = parentEl;
    }
  }

  if (ancestorsToReopen.size === 0) {
    return { elements: elements.map((t) => ({ ...t })), reopenedParentIds: [] };
  }

  const activeStatItem =
    refTables?.statuts?.find((it) => it.systemCode === 'active') ||
    DEFAULT_STATUTS.find((it) => it.systemCode === 'active')!;

  const reopenedParentIds: number[] = [];
  const nextElements = elements.map((t) => {
    if (!t || t.isVirtualRecurrence || !ancestorsToReopen.has(t.id_element)) {
      return { ...t };
    }
    reopenedParentIds.push(t.id_element);
    const reopened: AgendaElement = {
      ...t,
      statut: activeStatItem.nom,
      statutId: activeStatItem.id,
      selection: false,
    };
    delete reopened.isTrash;
    return reopened;
  });

  return { elements: nextElements, reopenedParentIds };
}

export interface SubElementCounts {
  totalSubElements: number;
  activeSubElements: number;
}

/**
 * Prompt 04 — Section 2 : Calcule en temps réel le nombre total de sous-éléments terminales (« éléments feuilles »)
 * et le nombre de sous-éléments feuilles actifs d'un élément parent (récursivement sur toute sa descendance).
 * Tout sous-élément intermédiaire possédant au moins un sous-élément éligible est un conteneur et est exclue du décompte.
 */
export function getSubElementCounts(
  allElements: AgendaElement[],
  parentElementOrId: Partial<AgendaElement> | number | null | undefined,
  refTables?: Partial<AgendaReferenceTables>,
  options?: { includeTrashedInTotal?: boolean }
): SubElementCounts {
  if (!Array.isArray(allElements) || allElements.length === 0 || parentElementOrId === null || parentElementOrId === undefined) {
    return { totalSubElements: 0, activeSubElements: 0 };
  }

  let resolvedId = 0;
  if (typeof parentElementOrId === 'number') {
    resolvedId = Math.trunc(parentElementOrId);
  } else if (typeof parentElementOrId === 'object') {
    if (parentElementOrId.isVirtualRecurrence && typeof parentElementOrId.parent_element_id === 'number' && parentElementOrId.parent_element_id > 0) {
      resolvedId = Math.trunc(parentElementOrId.parent_element_id);
    } else if (typeof parentElementOrId.id_element === 'number' && parentElementOrId.id_element > 0) {
      resolvedId = Math.trunc(parentElementOrId.id_element);
    }
  }

  if (!Number.isFinite(resolvedId) || resolvedId <= 0) {
    return { totalSubElements: 0, activeSubElements: 0 };
  }

  const allDescIds = getElementDescendantIds(allElements, [resolvedId]);
  if (allDescIds.length === 0) {
    return { totalSubElements: 0, activeSubElements: 0 };
  }

  const includeTrashed = Boolean(options?.includeTrashedInTotal);
  const byId = new Map<number, AgendaElement>();
  const hasEligibleChild = new Set<number>();

  for (const t of allElements) {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0)) continue;
    byId.set(t.id_element, t);
    const stCode = getEffectiveStatusSystemCode(t, refTables);
    const isTrashed = Boolean(t.isTrash) || stCode === 'supprime';
    if (isTrashed && !includeTrashed) continue;
    const pid = typeof t.parentId === 'number' && Number.isFinite(t.parentId) && t.parentId > 0 ? Math.trunc(t.parentId) : 0;
    if (pid > 0 && pid !== t.id_element) {
      hasEligibleChild.add(pid);
    }
  }

  let totalSubElements = 0;
  let activeSubElements = 0;

  for (const descId of allDescIds) {
    const desc = byId.get(descId);
    if (!desc) continue;
    const stCode = getEffectiveStatusSystemCode(desc, refTables);
    const isTrashed = Boolean(desc.isTrash) || stCode === 'supprime';
    if (isTrashed && !includeTrashed) continue;
    // Exclure tout sous-élément intermédiaire possédant au moins un sous-élément éligible (ne compter que les feuilles)
    if (hasEligibleChild.has(desc.id_element)) continue;

    totalSubElements++;
    if (!isTrashed && stCode !== 'termine') {
      activeSubElements++;
    }
  }

  return { totalSubElements, activeSubElements };
}

export interface SubElementCompletionRatio {
  completedLeafSubElements: number;
  activeLeafSubElements: number;
  totalLeafSubElements: number;
  percent: number;
}

/**
 * Prompt 04 — Section 2 : Calcule le ratio de complétion `X / Y sous-éléments terminés`
 * en appliquant strictement la règle des éléments feuilles uniquement au numérateur (X) comme au dénominateur (Y).
 */
export function getSubElementCompletionRatio(
  allElements: AgendaElement[],
  parentElementOrId: Partial<AgendaElement> | number | null | undefined,
  refTables?: Partial<AgendaReferenceTables>,
  options?: { includeTrashedInTotal?: boolean }
): SubElementCompletionRatio {
  if (!Array.isArray(allElements) || allElements.length === 0 || parentElementOrId === null || parentElementOrId === undefined) {
    return { completedLeafSubElements: 0, activeLeafSubElements: 0, totalLeafSubElements: 0, percent: 0 };
  }

  let resolvedId = 0;
  if (typeof parentElementOrId === 'number') {
    resolvedId = Math.trunc(parentElementOrId);
  } else if (typeof parentElementOrId === 'object') {
    if (parentElementOrId.isVirtualRecurrence && typeof parentElementOrId.parent_element_id === 'number' && parentElementOrId.parent_element_id > 0) {
      resolvedId = Math.trunc(parentElementOrId.parent_element_id);
    } else if (typeof parentElementOrId.id_element === 'number' && parentElementOrId.id_element > 0) {
      resolvedId = Math.trunc(parentElementOrId.id_element);
    }
  }

  if (!Number.isFinite(resolvedId) || resolvedId <= 0) {
    return { completedLeafSubElements: 0, activeLeafSubElements: 0, totalLeafSubElements: 0, percent: 0 };
  }

  const allDescIds = getElementDescendantIds(allElements, [resolvedId]);
  if (allDescIds.length === 0) {
    return { completedLeafSubElements: 0, activeLeafSubElements: 0, totalLeafSubElements: 0, percent: 0 };
  }

  const includeTrashed = Boolean(options?.includeTrashedInTotal);
  const byId = new Map<number, AgendaElement>();
  const hasEligibleChild = new Set<number>();

  for (const t of allElements) {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0)) continue;
    byId.set(t.id_element, t);
    const stCode = getEffectiveStatusSystemCode(t, refTables);
    const isTrashed = Boolean(t.isTrash) || stCode === 'supprime';
    if (isTrashed && !includeTrashed) continue;
    const pid = typeof t.parentId === 'number' && Number.isFinite(t.parentId) && t.parentId > 0 ? Math.trunc(t.parentId) : 0;
    if (pid > 0 && pid !== t.id_element) {
      hasEligibleChild.add(pid);
    }
  }

  let totalLeafSubElements = 0;
  let activeLeafSubElements = 0;
  let completedLeafSubElements = 0;

  for (const descId of allDescIds) {
    const desc = byId.get(descId);
    if (!desc) continue;
    const stCode = getEffectiveStatusSystemCode(desc, refTables);
    const isTrashed = Boolean(desc.isTrash) || stCode === 'supprime';
    if (isTrashed && !includeTrashed) continue;
    if (hasEligibleChild.has(desc.id_element)) continue;

    totalLeafSubElements++;
    if (stCode === 'termine') {
      completedLeafSubElements++;
    } else if (!isTrashed) {
      activeLeafSubElements++;
    }
  }

  const percent = totalLeafSubElements > 0 ? Math.round((completedLeafSubElements / totalLeafSubElements) * 100) : 0;
  return { completedLeafSubElements, activeLeafSubElements, totalLeafSubElements, percent };
}

/**
 * Formate le titre d'un élément selon les règles UX :
 * - Élément parent (totalSubElementCount > 0) : "Titre de l'élément (X)" où X est le nombre de sous-éléments actifs (y compris "(0)" si toutes sont clôturées).
 * - Élément simple sans sous-élément (totalSubElementCount === 0) : "Titre de l'élément" (sans parenthèses superflues).
 */
export function formatElementTitleWithSubElementCount(
  title: string | null | undefined,
  totalSubElementCount: number,
  activeSubElementCount: number
): string {
  const cleanTitle = String(title ?? '').trim();
  if (totalSubElementCount > 0) {
    const safeActive = Math.max(0, Math.trunc(Number(activeSubElementCount) || 0));
    return cleanTitle ? `${cleanTitle} (${safeActive})` : `(${safeActive})`;
  }
  return cleanTitle;
}

/**
 * Prompt 05 : Détermine dynamiquement si un élément est une « branche » (`subElements.length > 0`)
 * ou une « feuille » (`subElements.length === 0`) dans l'arborescence active.
 */
export function getElementTreeNodeKind(
  allElements: AgendaElement[],
  elementOrId: Partial<AgendaElement> | number | null | undefined,
  refTables?: Partial<AgendaReferenceTables>,
  options?: { includeTrashedInTotal?: boolean }
): ElementTreeNodeKind {
  const counts = getSubElementCounts(allElements, elementOrId, refTables, options);
  return counts.totalSubElements > 0 ? 'branch' : 'leaf';
}

/**
 * Prompt 05 : Simule dynamiquement l'impact d'une sélection de « Élément parent » en cours
 * dans le formulaire de création/édition d'élément afin que l'état branche/feuille et les compteurs
 * reflètent immédiatement le choix de l'utilisateur avant même la fermeture du formulaire.
 */
export function simulateElementParentSelection(
  allElements: AgendaElement[],
  editingElementId: number | null | undefined,
  pendingParentId: number | null | undefined
): AgendaElement[] {
  if (pendingParentId === undefined) {
    return allElements || [];
  }
  const normEditId =
    typeof editingElementId === 'number' && Number.isFinite(editingElementId) && editingElementId > 0
      ? Math.trunc(editingElementId)
      : null;
  const normParentId =
    typeof pendingParentId === 'number' && Number.isFinite(pendingParentId) && pendingParentId > 0
      ? Math.trunc(pendingParentId)
      : null;

  if (normEditId !== null) {
    if (normParentId !== null && !canAssignParentElement(allElements || [], normEditId, normParentId)) {
      return allElements || [];
    }
    return (allElements || []).map((t) => {
      if (!t || t.isVirtualRecurrence || t.id_element !== normEditId) return t;
      return { ...t, parentId: normParentId };
    });
  }

  // En mode création d'une nouvel élément : si un parent est sélectionné, simuler la nouveau sous-élément feuille
  if (normParentId !== null) {
    const parentExists = (allElements || []).some(
      (t) => t && !t.isVirtualRecurrence && t.id_element === normParentId
    );
    if (!parentExists) return allElements || [];
    const maxId = (allElements || []).reduce(
      (acc, t) => (t && !t.isVirtualRecurrence && t.id_element > acc ? t.id_element : acc),
      0
    );
    const draftLeaf: AgendaElement = {
      id_element: maxId + 100000,
      titre_element: '__draft__',
      date_prevue: '2099-01-01',
      priorite: 'Normale',
      statut: 'Active',
      parentId: normParentId,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
      recurrence_unit: 'aucune',
    };
    return [...(allElements || []), draftLeaf];
  }

  return allElements || [];
}

export interface ElementsHierarchyIndex {
  byId: Map<number, AgendaElement>;
  rootAncestorById: Map<number, AgendaElement>;
  activeDescendantCountById: Map<number, number>;
  leafCountsById: Map<number, SubElementCompletionRatio>;
  includeTrashedInTotal: boolean;
}

const EMPTY_SUB_RATIO: SubElementCompletionRatio = {
  completedLeafSubElements: 0,
  activeLeafSubElements: 0,
  totalLeafSubElements: 0,
  percent: 0,
};

/**
 * Pré-indexe en O(N) l'ensemble de la hiérarchie d'un agenda (cartes par ID, ancêtre racine,
 * sous-éléments actifs directs/indirects et ratios de complétion feuilles) afin d'éliminer
 * tout parcours O(N²) lors du rendu ou de la construction d'arbres sur de grands volumes (1 000+ éléments).
 */
export function createElementsHierarchyIndex(
  allElements: AgendaElement[],
  refTables?: Partial<AgendaReferenceTables>,
  options?: { includeTrashedInTotal?: boolean }
): ElementsHierarchyIndex {
  const includeTrashed = Boolean(options?.includeTrashedInTotal);
  const byId = new Map<number, AgendaElement>();
  const rootAncestorById = new Map<number, AgendaElement>();
  const activeDescendantCountById = new Map<number, number>();
  const leafCountsById = new Map<number, SubElementCompletionRatio>();

  if (!Array.isArray(allElements) || allElements.length === 0) {
    return {
      byId,
      rootAncestorById,
      activeDescendantCountById,
      leafCountsById,
      includeTrashedInTotal: includeTrashed,
    };
  }

  const statusById = new Map<number, { isTrashed: boolean; stCode: string }>();
  const childrenByParent = new Map<number, number[]>();
  const hasEligibleChild = new Set<number>();

  for (const t of allElements) {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0)) continue;
    const id = Math.trunc(t.id_element);
    byId.set(id, t);
    const stCode = getEffectiveStatusSystemCode(t, refTables);
    const isTrashed = Boolean(t.isTrash) || stCode === 'supprime';
    statusById.set(id, { isTrashed, stCode });
  }

  for (const [id, t] of byId.entries()) {
    const pid =
      typeof t.parentId === 'number' && Number.isFinite(t.parentId) && t.parentId > 0
        ? Math.trunc(t.parentId)
        : 0;
    if (pid > 0 && pid !== id && byId.has(pid)) {
      let arr = childrenByParent.get(pid);
      if (!arr) {
        arr = [];
        childrenByParent.set(pid, arr);
      }
      arr.push(id);
      const st = statusById.get(id)!;
      if (!st.isTrashed || includeTrashed) {
        hasEligibleChild.add(pid);
      }
    }
  }

  // 1. Calcul O(N) de l'ancêtre racine avec détection sûre des cycles
  for (const [id, startEl] of byId.entries()) {
    if (rootAncestorById.has(id)) continue;
    const chain: number[] = [];
    const seen = new Set<number>();
    let cur: AgendaElement | undefined = startEl;
    let resolvedRoot: AgendaElement | undefined;
    let hitCycle = false;

    while (cur) {
      const cid = Math.trunc(cur.id_element);
      if (rootAncestorById.has(cid)) {
        resolvedRoot = rootAncestorById.get(cid);
        break;
      }
      const pid =
        typeof cur.parentId === 'number' && cur.parentId > 0 && Math.trunc(cur.parentId) !== cid
          ? Math.trunc(cur.parentId)
          : 0;
      if (!pid || !byId.has(pid)) {
        resolvedRoot = cur;
        chain.push(cid);
        break;
      }
      if (seen.has(pid)) {
        hitCycle = true;
        resolvedRoot = cur;
        chain.push(cid);
        break;
      }
      seen.add(pid);
      chain.push(cid);
      cur = byId.get(pid);
    }

    if (!hitCycle && resolvedRoot) {
      for (const cid of chain) {
        rootAncestorById.set(cid, resolvedRoot);
      }
    } else {
      // Repli exact en présence d'un cycle sur la chaîne parente
      let walkCur: AgendaElement = startEl;
      const walkSeen = new Set<number>();
      while (true) {
        const pid =
          typeof walkCur.parentId === 'number' && walkCur.parentId > 0 && Math.trunc(walkCur.parentId) !== walkCur.id_element
            ? Math.trunc(walkCur.parentId)
            : 0;
        if (!pid || walkSeen.has(pid) || !byId.has(pid)) break;
        walkSeen.add(pid);
        walkCur = byId.get(pid)!;
      }
      rootAncestorById.set(id, walkCur);
    }
  }

  // 2. Agrégation ascendante O(N) des descendants actifs et des sous-éléments feuilles
  const visitState = new Map<number, 1 | 2>(); // 1 = en cours (pile DFS), 2 = calculé sans cycle
  const cyclicIds = new Set<number>();

  const computeSubtreeDfs = (u: number): boolean => {
    const st = visitState.get(u);
    if (st === 2) return true;
    if (st === 1) {
      cyclicIds.add(u);
      return false;
    }
    visitState.set(u, 1);

    const kids = childrenByParent.get(u);
    if (!kids || kids.length === 0) {
      activeDescendantCountById.set(u, 0);
      leafCountsById.set(u, EMPTY_SUB_RATIO);
      visitState.set(u, 2);
      return true;
    }

    let activeDesc = 0;
    let totalLeaf = 0;
    let activeLeaf = 0;
    let completedLeaf = 0;
    let cleanTree = true;

    for (const kid of kids) {
      if (!computeSubtreeDfs(kid)) {
        cleanTree = false;
      }
      if (!cleanTree) continue;

      const kStat = statusById.get(kid)!;
      if (!kStat.isTrashed && kStat.stCode !== 'termine') {
        activeDesc += 1;
      }
      if ((!kStat.isTrashed || includeTrashed) && !hasEligibleChild.has(kid)) {
        totalLeaf += 1;
        if (kStat.stCode === 'termine') {
          completedLeaf += 1;
        } else if (!kStat.isTrashed) {
          activeLeaf += 1;
        }
      }

      activeDesc += activeDescendantCountById.get(kid) || 0;
      const kidRatio = leafCountsById.get(kid) || EMPTY_SUB_RATIO;
      totalLeaf += kidRatio.totalLeafSubElements;
      activeLeaf += kidRatio.activeLeafSubElements;
      completedLeaf += kidRatio.completedLeafSubElements;
    }

    if (!cleanTree) {
      cyclicIds.add(u);
      visitState.delete(u);
      return false;
    }

    const percent = totalLeaf > 0 ? Math.round((completedLeaf / totalLeaf) * 100) : 0;
    activeDescendantCountById.set(u, activeDesc);
    leafCountsById.set(u, {
      completedLeafSubElements: completedLeaf,
      activeLeafSubElements: activeLeaf,
      totalLeafSubElements: totalLeaf,
      percent,
    });
    visitState.set(u, 2);
    return true;
  };

  for (const id of byId.keys()) {
    if (!visitState.has(id) && !cyclicIds.has(id)) {
      computeSubtreeDfs(id);
    }
  }

  // Repli exact BFS uniquement pour les nœuds impliqués dans un cycle éventuel
  if (cyclicIds.size > 0) {
    for (const id of cyclicIds) {
      const visited = new Set<number>([id]);
      const queue: number[] = [id];
      let activeDesc = 0;
      let totalLeaf = 0;
      let activeLeaf = 0;
      let completedLeaf = 0;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        const kids = childrenByParent.get(cur);
        if (!kids) continue;
        for (const kid of kids) {
          if (visited.has(kid)) continue;
          visited.add(kid);
          queue.push(kid);
          const kStat = statusById.get(kid)!;
          if (!kStat.isTrashed && kStat.stCode !== 'termine') {
            activeDesc += 1;
          }
          if ((!kStat.isTrashed || includeTrashed) && !hasEligibleChild.has(kid)) {
            totalLeaf += 1;
            if (kStat.stCode === 'termine') {
              completedLeaf += 1;
            } else if (!kStat.isTrashed) {
              activeLeaf += 1;
            }
          }
        }
      }
      const percent = totalLeaf > 0 ? Math.round((completedLeaf / totalLeaf) * 100) : 0;
      activeDescendantCountById.set(id, activeDesc);
      leafCountsById.set(id, {
        completedLeafSubElements: completedLeaf,
        activeLeafSubElements: activeLeaf,
        totalLeafSubElements: totalLeaf,
        percent,
      });
    }
  }

  return {
    byId,
    rootAncestorById,
    activeDescendantCountById,
    leafCountsById,
    includeTrashedInTotal: includeTrashed,
  };
}

export interface NestedElementTreeNode {
  element: AgendaElement;
  depth: number;
  children: NestedElementTreeNode[];
  totalSubElementCount: number;
  activeSubElementCount: number;
  completedLeafSubElementCount?: number;
  displayedSubElementCount: number;
  formattedTitle: string;
  nodeKind: ElementTreeNodeKind;
  isBranch: boolean;
  isLeaf: boolean;
  isFilterContextShell?: boolean;
  isSearchDirectMatch?: boolean;
  isSearchContextAncestor?: boolean;
}

export interface BuildNestedElementTreeOptions {
  /** Vue Corbeille : inclut uniquement la descendance supprimée/corbeille pertinente */
  isTrashView?: boolean;
  /** Masque également les sous-éléments terminés lorsque l'option « Afficher les éléments terminés » est décochée */
  hideCompleted?: boolean;
  /** En mode calendrier strict par cellule (Mensuel / Hebdomadaire), n'ajoute pas de coquille parente d'un autre jour */
  includeAncestorShellsForVisibleSubElements?: boolean;
  /** Fonction de tri optionnelle appliquée aux enfants de chaque niveau */
  sortFn?: (elements: AgendaElement[]) => AgendaElement[];
  /** Prompt 06 Section 1 : Lorsqu'un filtre ou une recherche est actif, masque les branches sans élément feuille correspondante et ne garde que les feuilles correspondantes + leurs ancêtres directs */
  isFilterOrSearchActive?: boolean;
  /** Étape 5 : Lorsqu'une recherche Regex est active, conserve l'intégralité des nœuds contextuels retenus (parents correspondants, sous-éléments descendants et frères de même niveau) */
  preserveRegexContextualBranches?: boolean;
  /** Lot 3 (Besoin 3.3) : Isole strictement les nœuds directement correspondants (feuilles ou branches) et leurs ancêtres jusqu'à la racine */
  isolateSearchMatches?: boolean;
  /** Ensemble des id_element réels correspondant directement à la recherche active */
  directSearchMatchRealIds?: ReadonlySet<number>;
  /** Ensemble des clés intra-jour correspondant directement à la recherche active (incluant les occurrences périodiques) */
  directSearchMatchKeys?: ReadonlySet<string>;
  /** Index hiérarchique pré-calculé en O(N) réutilisable sur les vues multi-cellules (ex. Calendriers Mensuel / Hebdomadaire) */
  hierarchyIndex?: ElementsHierarchyIndex;
}

/**
 * Construit une arborescence strictement imbriquée (aucun sous-élément n'apparaît jamais au niveau racine depth=0).
 * Chaque élément parent embarque ses sous-éléments dans `node.children` ainsi que son compteur dynamique `(X)`.
 */
export function buildNestedElementTree(
  visibleElements: AgendaElement[],
  allElements: AgendaElement[],
  refTables?: Partial<AgendaReferenceTables>,
  options?: BuildNestedElementTreeOptions
): NestedElementTreeNode[] {
  if (!Array.isArray(visibleElements) || visibleElements.length === 0) {
    return [];
  }
  const isTrashView = Boolean(options?.isTrashView);
  const includeShells = options?.includeAncestorShellsForVisibleSubElements !== false;
  const sortFn = options?.sortFn ?? ((arr: AgendaElement[]) => sortElements(arr, undefined, undefined, refTables));
  const isolateSearchMatches = Boolean(options?.isolateSearchMatches);
  const directSearchMatchRealIds = options?.directSearchMatchRealIds;
  const directSearchMatchKeys = options?.directSearchMatchKeys;
  const isFilterOrSearchActive = Boolean(options?.isFilterOrSearchActive) || isolateSearchMatches;
  const preserveRegexContextualBranches = Boolean(options?.preserveRegexContextualBranches);

  const hierarchyIndex =
    options?.hierarchyIndex && options.hierarchyIndex.includeTrashedInTotal === isTrashView
      ? options.hierarchyIndex
      : createElementsHierarchyIndex(allElements || [], refTables, { includeTrashedInTotal: isTrashView });

  const realById = hierarchyIndex.byId;

  const getValidParentId = (t: Partial<AgendaElement> | null | undefined): number | null => {
    if (!t) return null;
    const pid = typeof t.parentId === 'number' && t.parentId > 0 ? Math.trunc(t.parentId) : null;
    if (!pid) return null;
    if (!t.isVirtualRecurrence && t.id_element === pid) return null;
    if (t.isVirtualRecurrence && t.parent_element_id === pid) return null;
    return realById.has(pid) ? pid : null;
  };

  const findRootAncestor = (startElement: AgendaElement): AgendaElement | null => {
    if (!startElement) return null;
    if (!startElement.isVirtualRecurrence && startElement.id_element > 0) {
      const indexed = hierarchyIndex.rootAncestorById.get(Math.trunc(startElement.id_element));
      if (indexed) return indexed;
    }
    const pid = getValidParentId(startElement);
    if (pid) {
      const pIndexed = hierarchyIndex.rootAncestorById.get(pid);
      if (pIndexed) return pIndexed;
    }
    return startElement;
  };

  const visibleRealIds = new Set<number>();
  for (const vt of visibleElements || []) {
    if (vt && !vt.isVirtualRecurrence && vt.id_element > 0) {
      visibleRealIds.add(vt.id_element);
    }
  }

  // En vue Corbeille, calculer les ancêtres nécessaires pour les sous-éléments supprimés visibles
  const trashRelevantIds = new Set<number>();
  if (isTrashView) {
    for (const vid of visibleRealIds) {
      let cur = realById.get(vid);
      const seen = new Set<number>();
      while (cur && !seen.has(cur.id_element)) {
        seen.add(cur.id_element);
        trashRelevantIds.add(cur.id_element);
        const pid = getValidParentId(cur);
        cur = pid ? realById.get(pid) : undefined;
      }
    }
  }

  const hideCompleted = Boolean(options?.hideCompleted);
  const completedAncestorsOfActiveIds = new Set<number>();
  if (hideCompleted && !isTrashView) {
    for (const rt of realById.values()) {
      const stCode = getEffectiveStatusSystemCode(rt, refTables);
      const isTrashed = Boolean(rt.isTrash) || stCode === 'supprime';
      if (isTrashed || stCode === 'termine') continue;
      let pid = getValidParentId(rt);
      const seen = new Set<number>();
      while (pid && !seen.has(pid)) {
        seen.add(pid);
        completedAncestorsOfActiveIds.add(pid);
        const pElement = realById.get(pid);
        pid = pElement ? getValidParentId(pElement) : null;
      }
    }
  }

  // Prompt 06 Section 1 : Lorsqu'un filtre ou une recherche est actif, identifier les éléments feuilles
  // correspondant aux critères et leurs branches parentes directes jusqu'à la racine.
  const hasEligibleChildInTree = new Set<number>();
  const matchingLeafRealIds = new Set<number>();
  const retainedBranchIds = new Set<number>();
  if (isFilterOrSearchActive) {
    for (const rt of realById.values()) {
      const pid = getValidParentId(rt);
      if (!pid) continue;
      const stCode = getEffectiveStatusSystemCode(rt, refTables);
      const isTrashed = Boolean(rt.isTrash) || stCode === 'supprime';
      if (isTrashView) {
        if (!isTrashed && !trashRelevantIds.has(rt.id_element)) continue;
      } else {
        if (isTrashed) continue;
      }
      hasEligibleChildInTree.add(pid);
    }

    for (const vt of visibleElements || []) {
      if (!vt || vt.isVirtualRecurrence || !(vt.id_element > 0)) continue;
      const vid = Math.trunc(vt.id_element);
      if (isolateSearchMatches && directSearchMatchRealIds) {
        if (directSearchMatchRealIds.has(vid)) {
          matchingLeafRealIds.add(vid);
        }
      } else if (preserveRegexContextualBranches || !hasEligibleChildInTree.has(vid)) {
        matchingLeafRealIds.add(vid);
      }
    }

    for (const leafId of matchingLeafRealIds) {
      let pid = getValidParentId(realById.get(leafId));
      const seen = new Set<number>();
      while (pid && !seen.has(pid)) {
        seen.add(pid);
        retainedBranchIds.add(pid);
        const pElement = realById.get(pid);
        pid = pElement ? getValidParentId(pElement) : null;
      }
    }
    if (isolateSearchMatches && directSearchMatchKeys && directSearchMatchKeys.size > 0) {
      for (const vt of visibleElements || []) {
        if (!vt || !vt.isVirtualRecurrence) continue;
        const vKey = getElementIntraDayKey(vt);
        if (!vKey || !directSearchMatchKeys.has(vKey)) continue;
        let pid = getValidParentId(vt);
        const seen = new Set<number>();
        while (pid && !seen.has(pid)) {
          seen.add(pid);
          retainedBranchIds.add(pid);
          const pElement = realById.get(pid);
          pid = pElement ? getValidParentId(pElement) : null;
        }
      }
    }
  }

  // Table parentId -> sous-éléments réelles éligibles
  const childrenByParent = new Map<number, AgendaElement[]>();
  for (const rt of realById.values()) {
    const pid = getValidParentId(rt);
    if (!pid) continue;
    const stCode = getEffectiveStatusSystemCode(rt, refTables);
    const isTrashed = Boolean(rt.isTrash) || stCode === 'supprime';
    if (isTrashView) {
      if (!isTrashed && !trashRelevantIds.has(rt.id_element)) continue;
    } else {
      if (isTrashed) continue;
      if (hideCompleted && stCode === 'termine' && !completedAncestorsOfActiveIds.has(rt.id_element) && !visibleRealIds.has(rt.id_element)) {
        continue;
      }
    }
    const bucket = childrenByParent.get(pid) || [];
    bucket.push(rt);
    childrenByParent.set(pid, bucket);
  }

  if (sortFn) {
    for (const [pid, kids] of childrenByParent.entries()) {
      childrenByParent.set(pid, sortFn(kids));
    }
  }

  // Construction ordonnée des racines (strictement depth = 0, aucun sous-élément)
  const rootEntries: Array<{ element: AgendaElement; isShell: boolean }> = [];
  const addedRealRootIds = new Set<number>();

  const passesRootVisibilityGuard = (vt: AgendaElement): boolean => {
    if (!isFilterOrSearchActive) return true;
    if (vt.isVirtualRecurrence) {
      if (isolateSearchMatches && directSearchMatchKeys) {
        const vKey = getElementIntraDayKey(vt);
        if (vKey && directSearchMatchKeys.has(vKey)) return true;
      }
      const tplId = typeof vt.parent_element_id === 'number' && vt.parent_element_id > 0 ? Math.trunc(vt.parent_element_id) : 0;
      if (tplId > 0 && hasEligibleChildInTree.has(tplId) && !retainedBranchIds.has(tplId)) {
        return false;
      }
      if (isolateSearchMatches && directSearchMatchKeys) {
        return tplId > 0 && retainedBranchIds.has(tplId);
      }
      return true;
    }
    if (vt.id_element > 0) {
      const vid = Math.trunc(vt.id_element);
      return matchingLeafRealIds.has(vid) || retainedBranchIds.has(vid);
    }
    return true;
  };

  const directlyEmittedRealRootIds = new Set<number>();
  for (const vt of visibleElements || []) {
    if (!vt || vt.isVirtualRecurrence || !(vt.id_element > 0)) continue;
    if (!passesRootVisibilityGuard(vt)) continue;
    if (!getValidParentId(vt)) {
      directlyEmittedRealRootIds.add(vt.id_element);
    }
  }

  for (const vt of visibleElements || []) {
    if (!vt) continue;
    if (!passesRootVisibilityGuard(vt)) {
      continue;
    }
    const pid = getValidParentId(vt);
    if (!pid) {
      if (!vt.isVirtualRecurrence && vt.id_element > 0) {
        if (addedRealRootIds.has(vt.id_element)) continue;
        addedRealRootIds.add(vt.id_element);
      }
      rootEntries.push({ element: vt, isShell: false });
    } else if (includeShells) {
      const rootAnc = findRootAncestor(vt);
      if (
        rootAnc &&
        !rootAnc.isVirtualRecurrence &&
        rootAnc.id_element > 0 &&
        !directlyEmittedRealRootIds.has(rootAnc.id_element) &&
        !addedRealRootIds.has(rootAnc.id_element)
      ) {
        addedRealRootIds.add(rootAnc.id_element);
        const isDirectlyVisible = visibleRealIds.has(rootAnc.id_element);
        rootEntries.push({ element: rootAnc, isShell: !isDirectlyVisible });
      }
    }
  }

  const buildNode = (
    element: AgendaElement,
    depth: number,
    isShell: boolean,
    branchVisited: Set<number>
  ): NestedElementTreeNode => {
    const effectiveRealId = element.isVirtualRecurrence
      ? (typeof element.parent_element_id === 'number' && element.parent_element_id > 0 ? Math.trunc(element.parent_element_id) : 0)
      : (element.id_element > 0 ? Math.trunc(element.id_element) : 0);

    const nextBranch = new Set(branchVisited);
    if (effectiveRealId > 0) {
      nextBranch.add(effectiveRealId);
    }

    const rawKids = effectiveRealId > 0 ? (childrenByParent.get(effectiveRealId) || []) : [];
    const childNodes: NestedElementTreeNode[] = [];
    for (const kid of rawKids) {
      if (nextBranch.has(kid.id_element)) continue;
      if (isFilterOrSearchActive && !matchingLeafRealIds.has(kid.id_element) && !retainedBranchIds.has(kid.id_element)) {
        continue;
      }
      childNodes.push(buildNode(kid, depth + 1, false, nextBranch));
    }

    const ratio =
      effectiveRealId > 0 ? hierarchyIndex.leafCountsById.get(effectiveRealId) || EMPTY_SUB_RATIO : EMPTY_SUB_RATIO;
    const effectiveTotal = ratio.totalLeafSubElements;
    const isBranch = childNodes.length > 0 || effectiveTotal > 0;
    const nodeKind: ElementTreeNodeKind = isBranch ? 'branch' : 'leaf';
    const displayedSubElementCount = isBranch
      ? countActiveLeafElementsInTree(childNodes, refTables, {
          includeTrashed: isTrashView,
          includeCompleted: !hideCompleted || isTrashView,
        })
      : 0;
    const formattedTitle = formatElementTitleWithSubElementCount(
      element.titre_element,
      effectiveTotal,
      displayedSubElementCount
    );

    const intraKey = getElementIntraDayKey(element);
    const isDirectMatch =
      (Boolean(directSearchMatchKeys && intraKey && directSearchMatchKeys.has(intraKey))) ||
      (!element.isVirtualRecurrence &&
        effectiveRealId > 0 &&
        Boolean(directSearchMatchRealIds && directSearchMatchRealIds.has(effectiveRealId)));
    const isContextAncestor =
      !isDirectMatch &&
      effectiveRealId > 0 &&
      retainedBranchIds.has(effectiveRealId) &&
      Boolean(
        (directSearchMatchRealIds && directSearchMatchRealIds.size > 0) ||
          (directSearchMatchKeys && directSearchMatchKeys.size > 0)
      );

    return {
      element,
      depth,
      children: childNodes,
      totalSubElementCount: effectiveTotal,
      activeSubElementCount: ratio.activeLeafSubElements,
      completedLeafSubElementCount: ratio.completedLeafSubElements,
      displayedSubElementCount,
      formattedTitle,
      nodeKind,
      isBranch,
      isLeaf: !isBranch,
      ...(isShell ? { isFilterContextShell: true } : {}),
      ...(isDirectMatch ? { isSearchDirectMatch: true } : {}),
      ...(isContextAncestor ? { isSearchContextAncestor: true } : {}),
    };
  };

  return rootEntries.map((entry) => buildNode(entry.element, 0, entry.isShell, new Set<number>()));
}

/**
 * Prompt 03 — Section 1 : Collecte les IDs des éléments réelles actuellement affichées à l'écran
 * dans une arborescence de vue (racines visibles passant les filtres + sous-éléments dépliées passant les filtres).
 */
export function collectVisibleSelectableElementIdsFromTree(
  nodes: NestedElementTreeNode[],
  filterMatchedRealIds: Set<number>,
  expandedSubElementKeys?: Set<string>,
  contextPrefix: string = ''
): number[] {
  const result: number[] = [];
  const seen = new Set<number>();

  const walk = (list: NestedElementTreeNode[]) => {
    for (const node of list || []) {
      const t = node.element;
      if (!t) continue;
      if (!t.isVirtualRecurrence && t.id_element > 0 && !node.isFilterContextShell && filterMatchedRealIds.has(t.id_element)) {
        if (!seen.has(t.id_element)) {
          seen.add(t.id_element);
          result.push(t.id_element);
        }
      }
      if (Array.isArray(node.children) && node.children.length > 0 && expandedSubElementKeys) {
        const baseKey = getElementIntraDayKey(t);
        const accKey = contextPrefix ? `${contextPrefix}:${baseKey}` : baseKey;
        if (expandedSubElementKeys.has(accKey)) {
          walk(node.children);
        }
      }
    }
  };

  walk(nodes || []);
  return result;
}

/**
 * Prompt 03 — Section 1 : Applique la bascule de la case globale « Sélectionner tout ».
 * - Cochée (`checked === true`) : sélectionne UNIQUEMENT les éléments actuellement visibles à l'écran (`visibleElementIds`) ;
 *   tous les éléments masqués par les filtres ou hors de la vue active ont `selection = false`.
 * - Décochée (`checked === false`) : désélectionne TOUS les éléments de la base de données (`selection = false`).
 */
export function applyGlobalSelectAllToggle(
  allElements: AgendaElement[],
  checked: boolean,
  visibleElementIds: Iterable<number>
): AgendaElement[] {
  const visibleSet = new Set<number>();
  if (checked) {
    for (const id of visibleElementIds || []) {
      const num = Math.trunc(Number(id));
      if (Number.isFinite(num) && num > 0) {
        visibleSet.add(num);
      }
    }
  }
  return (allElements || []).map((t) => {
    if (!t || t.isVirtualRecurrence) return t;
    const nextSel = checked ? visibleSet.has(t.id_element) : false;
    if (Boolean(t.selection) === nextSel) return t;
    return { ...t, selection: nextSel };
  });
}

/**
 * Prompt 03 — Section 1 : Calcule l'état visuel (`checked`, `indeterminate`) de la case globale « Sélectionner tout »
 * en fonction des éléments visibles de la vue active et de l'état global de la base.
 */
export function computeSelectAllCheckboxState(
  allElements: AgendaElement[],
  visibleElementIds: Iterable<number>
): { checked: boolean; indeterminate: boolean } {
  const realById = new Map<number, AgendaElement>();
  let totalSelectedInDb = 0;
  for (const t of allElements || []) {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0)) continue;
    realById.set(t.id_element, t);
    if (t.selection) totalSelectedInDb++;
  }

  const visibleUnique: number[] = [];
  const seen = new Set<number>();
  for (const rawId of visibleElementIds || []) {
    const id = Math.trunc(Number(rawId));
    if (id > 0 && realById.has(id) && !seen.has(id)) {
      seen.add(id);
      visibleUnique.push(id);
    }
  }

  if (visibleUnique.length === 0) {
    return { checked: false, indeterminate: totalSelectedInDb > 0 };
  }

  let selectedVisibleCount = 0;
  for (const id of visibleUnique) {
    if (realById.get(id)?.selection) {
      selectedVisibleCount++;
    }
  }

  if (selectedVisibleCount === visibleUnique.length) {
    return { checked: true, indeterminate: false };
  }
  if (totalSelectedInDb === 0) {
    return { checked: false, indeterminate: false };
  }
  return { checked: false, indeterminate: true };
}

export interface ParentPickerTreeNode {
  element: AgendaElement;
  id: number;
  label: string;
  depth: number;
  totalSubElementCount: number;
  activeSubElementCount: number;
  displayedSubElementCount: number;
  nodeKind: ElementTreeNodeKind;
  isBranch: boolean;
  isLeaf: boolean;
  children: ParentPickerTreeNode[];
}

/**
 * Prompt 03 — Section 5 & Prompt 05 : Construit l'arborescence hiérarchique éligible du sélecteur de « élément parent » :
 * - Exclut l'élément en cours d'édition, toute sa descendance (anti-cycle), les occurrences virtuelles et la corbeille.
 * - Respecte dynamiquement la fonction de tri active (`sortFn`) à chaque niveau de la hiérarchie.
 * - Identifie automatiquement chaque nœud comme `'branch'` (`subElements.length > 0`) ou `'leaf'` (`subElements.length === 0`),
 *   y compris dynamiquement selon la sélection parente en cours dans le formulaire (`pendingParentId`).
 */
export function buildParentPickerTree(
  allElements: AgendaElement[],
  editingElementId: number | null | undefined,
  options?: {
    sortFn?: (elements: AgendaElement[]) => AgendaElement[];
    refTables?: Partial<AgendaReferenceTables>;
    pendingParentId?: number | null;
    hideCompleted?: boolean;
  }
): ParentPickerTreeNode[] {
  const refTables = options?.refTables;
  const sortFn = options?.sortFn;
  const normalizedEditId =
    typeof editingElementId === 'number' && Number.isFinite(editingElementId) && editingElementId > 0
      ? Math.trunc(editingElementId)
      : null;

  const effectiveAllElements = simulateElementParentSelection(
    allElements || [],
    normalizedEditId,
    options?.pendingParentId
  );

  const forbiddenParentIds =
    normalizedEditId !== null
      ? new Set<number>([normalizedEditId, ...getElementDescendantIds(allElements || [], [normalizedEditId])])
      : null;

  const simHierarchyIndex = createElementsHierarchyIndex(effectiveAllElements, refTables);

  const eligibleElements: AgendaElement[] = [];
  const eligibleById = new Map<number, AgendaElement>();

  for (const cand of allElements || []) {
    if (!cand || cand.isVirtualRecurrence || !(cand.id_element > 0)) continue;
    const candId = Math.trunc(cand.id_element);
    if (forbiddenParentIds && forbiddenParentIds.has(candId)) continue;
    const stCode = getEffectiveStatusSystemCode(cand, refTables);
    if (cand.isTrash || stCode === 'supprime') continue;
    eligibleElements.push(cand);
    eligibleById.set(candId, cand);
  }

  const childrenMap = new Map<number, AgendaElement[]>();
  const rootElements: AgendaElement[] = [];

  for (const cand of eligibleElements) {
    const pid =
      typeof cand.parentId === 'number' && cand.parentId > 0 && cand.parentId !== cand.id_element
        ? Math.trunc(cand.parentId)
        : null;
    if (pid && eligibleById.has(pid)) {
      const bucket = childrenMap.get(pid) || [];
      bucket.push(cand);
      childrenMap.set(pid, bucket);
    } else {
      rootElements.push(cand);
    }
  }

  const applySort = (arr: AgendaElement[]): AgendaElement[] => (sortFn ? sortFn([...arr]) : [...arr]);
  const sortedRoots = applySort(rootElements);

  const buildNode = (t: AgendaElement, depth: number, visited: Set<number>): ParentPickerTreeNode => {
    const nextVisited = new Set(visited);
    nextVisited.add(t.id_element);

    const rawKids = applySort(childrenMap.get(t.id_element) || []);
    const childNodes: ParentPickerTreeNode[] = [];
    for (const kid of rawKids) {
      if (nextVisited.has(kid.id_element)) continue;
      childNodes.push(buildNode(kid, depth + 1, nextVisited));
    }

    const ratio = simHierarchyIndex.leafCountsById.get(Math.trunc(t.id_element)) || EMPTY_SUB_RATIO;
    const totalSubElements = ratio.totalLeafSubElements;
    const activeSubElements = ratio.activeLeafSubElements;
    const isBranch = childNodes.length > 0 || totalSubElements > 0;
    const nodeKind: ElementTreeNodeKind = isBranch ? 'branch' : 'leaf';
    const displayedSubElementCount = options?.hideCompleted ? activeSubElements : totalSubElements;
    const label = formatElementTitleWithSubElementCount(
      t.titre_element,
      totalSubElements,
      displayedSubElementCount
    );

    return {
      element: t,
      id: t.id_element,
      label,
      depth,
      totalSubElementCount: totalSubElements,
      activeSubElementCount: activeSubElements,
      displayedSubElementCount,
      nodeKind,
      isBranch,
      isLeaf: !isBranch,
      children: childNodes,
    };
  };

  return sortedRoots.map((rt) => buildNode(rt, 0, new Set<number>()));
}

/* ==========================================================================
   PROMPT 04 — SECTION 1 : GLISSER-DÉPOSER (DRAG & DROP) HIÉRARCHIQUE DES SOUS-ÉLÉMENTS
   ========================================================================== */

export type HierarchyDropMode = 'inside' | 'before' | 'after' | 'root';

export interface HierarchyDropResult {
  ok: boolean;
  reason?: 'invalid_source' | 'same_element' | 'cycle_detected' | 'missing_target';
  message?: string;
  elements: AgendaElement[];
  nextMap: Record<string, number>;
  previousParentId: number | null;
  newParentId: number | null;
  movedElementId: number;
}

/**
 * Calcule la zone d'interaction verticale sur une carte cible lors d'un survol Drag & Drop :
 * - `'before'` : bord supérieur (insertion avant la cible au même niveau hiérarchique que la cible)
 * - `'inside'` : zone centrale (imbrication comme sous-élément à l'intérieur de la cible)
 * - `'after'`  : bord inférieur (insertion après la cible au même niveau hiérarchique que la cible)
 */
export function computeHierarchyHoverZone(params: {
  clientY: number;
  rowTop: number;
  rowHeight: number;
  allowInside: boolean;
  hasExpandedSubElementsBelow?: boolean;
  edgeRatio?: number;
}): 'before' | 'inside' | 'after' {
  const safeHeight = Math.max(1, Number(params.rowHeight) || 1);
  const relY = Number(params.clientY) - Number(params.rowTop);
  const ratio = relY / safeHeight;

  if (!params.allowInside) {
    return ratio < 0.5 ? 'before' : 'after';
  }

  const edge = Math.min(0.35, Math.max(0.15, Number(params.edgeRatio) || 0.25));
  if (ratio < edge) {
    return 'before';
  }
  if (params.hasExpandedSubElementsBelow) {
    return 'inside';
  }
  if (ratio > 1 - edge) {
    return 'after';
  }
  return 'inside';
}

/**
 * Réorganise librement la hiérarchie d'un élément (ou sous-élément avec toute sa propre sous-arborescence) :
 * - `mode === 'inside'` : rattache l'élément déplacée comme sous-élément de `targetElementId` (`parentId = targetElementId`).
 * - `mode === 'root'`   : détache le sous-élément au niveau principal de la liste (`parentId = null`).
 * - `mode === 'before' | 'after'` : adopte le niveau hiérarchique de `targetElementId` (`parentId = targetElement.parentId ?? null`)
 *   et positionne l'élément immédiatement avant ou après `targetElementId`.
 * - Bloque strictement toute tentative de déposer un élément parent dans l'une de ses propres sous-éléments (directes ou indirectes).
 */
export function reparentAndReorderElementHierarchy(
  allElements: AgendaElement[],
  draggedElementId: number,
  mode: HierarchyDropMode,
  targetElementId?: number | null,
  options?: {
    visibleElements?: AgendaElement[];
    newDate?: string | null;
    existingIntraDayMap?: Record<string, number>;
    orderDirection?: 'asc' | 'desc';
    rootInsertPosition?: 'start' | 'end';
    refTables?: Partial<AgendaReferenceTables>;
  }
): HierarchyDropResult {
  const baseMap = { ...(options?.existingIntraDayMap || {}) };
  const orderDirection = options?.orderDirection === 'desc' ? 'desc' : 'asc';
  const cloneElements = () => (allElements || []).filter((t) => t && !t.isVirtualRecurrence && t.id_element > 0).map((t) => ({ ...t }));

  const draggedId = Math.trunc(Number(draggedElementId) || 0);
  if (draggedId <= 0) {
    return {
      ok: false,
      reason: 'invalid_source',
      message: 'Élément source invalide pour le glisser-déposer.',
      elements: cloneElements(),
      nextMap: baseMap,
      previousParentId: null,
      newParentId: null,
      movedElementId: 0,
    };
  }

  const realById = new Map<number, AgendaElement>();
  for (const t of allElements || []) {
    if (t && !t.isVirtualRecurrence && t.id_element > 0) {
      realById.set(t.id_element, { ...t });
    }
  }

  const movedElement = realById.get(draggedId);
  if (!movedElement) {
    return {
      ok: false,
      reason: 'invalid_source',
      message: 'Élément source introuvable.',
      elements: cloneElements(),
      nextMap: baseMap,
      previousParentId: null,
      newParentId: null,
      movedElementId: draggedId,
    };
  }

  const getValidRealParentId = (t: Partial<AgendaElement> | undefined): number | null => {
    if (!t) return null;
    const pid = typeof t.parentId === 'number' && Number.isFinite(t.parentId) && t.parentId > 0 ? Math.trunc(t.parentId) : null;
    if (!pid || pid === t.id_element || !realById.has(pid)) return null;
    return pid;
  };

  const previousParentId = getValidRealParentId(movedElement);
  let candidateParentId: number | null = null;
  const resolvedTargetId = targetElementId !== null && targetElementId !== undefined ? Math.trunc(Number(targetElementId) || 0) : 0;

  if (mode === 'root') {
    candidateParentId = null;
  } else {
    if (resolvedTargetId <= 0 || !realById.has(resolvedTargetId)) {
      return {
        ok: false,
        reason: 'missing_target',
        message: 'Élément cible introuvable.',
        elements: cloneElements(),
        nextMap: baseMap,
        previousParentId,
        newParentId: previousParentId,
        movedElementId: draggedId,
      };
    }
    if (resolvedTargetId === draggedId) {
      return {
        ok: false,
        reason: 'same_element',
        elements: cloneElements(),
        nextMap: baseMap,
        previousParentId,
        newParentId: previousParentId,
        movedElementId: draggedId,
      };
    }
    const targetElement = realById.get(resolvedTargetId)!;
    if (mode === 'inside') {
      candidateParentId = resolvedTargetId;
    } else {
      candidateParentId = getValidRealParentId(targetElement);
    }
  }

  // Sécurité anti-boucle : interdire de glisser un élément parent dans l'un de ses propres sous-éléments
  if (!canAssignParentElement(allElements, draggedId, candidateParentId)) {
    return {
      ok: false,
      reason: 'cycle_detected',
      message: "Action impossible : un élément parent ne peut pas être déplacé à l'intérieur de l'un de ses propres sous-éléments.",
      elements: cloneElements(),
      nextMap: baseMap,
      previousParentId,
      newParentId: previousParentId,
      movedElementId: draggedId,
    };
  }

  const oldMovedDate = movedElement.date_prevue;
  movedElement.parentId = candidateParentId;
  if (options?.newDate && /^\d{4}-\d{2}-\d{2}$/.test(options.newDate)) {
    const deltaDays = computeCalendarDaysDelta(oldMovedDate, options.newDate);
    movedElement.date_prevue = options.newDate;
    if (deltaDays !== null && deltaDays !== 0) {
      const movedDescIds = getElementDescendantIds(Array.from(realById.values()), [draggedId]);
      for (const descId of movedDescIds) {
        const descElement = realById.get(descId);
        if (descElement && descElement.date_prevue) {
          descElement.date_prevue = addCalendarDaysToIso(descElement.date_prevue, deltaDays);
        }
      }
    }
  }

  const orderedIds: string[] = [];
  const seen = new Set<number>();
  for (const vt of options?.visibleElements || []) {
    if (vt && !vt.isVirtualRecurrence && vt.id_element > 0 && realById.has(vt.id_element) && !seen.has(vt.id_element)) {
      orderedIds.push(String(vt.id_element));
      seen.add(vt.id_element);
    }
  }
  for (const t of allElements || []) {
    if (t && !t.isVirtualRecurrence && t.id_element > 0 && realById.has(t.id_element) && !seen.has(t.id_element)) {
      orderedIds.push(String(t.id_element));
      seen.add(t.id_element);
    }
  }

  let reorderedIds: string[];
  if (mode === 'before' || mode === 'after') {
    reorderedIds = computeReorderedIds(orderedIds, String(draggedId), String(resolvedTargetId), mode);
  } else if (mode === 'inside') {
    let anchorIdStr = String(resolvedTargetId);
    for (const idStr of orderedIds) {
      const idNum = Number(idStr);
      if (idNum !== draggedId && getValidRealParentId(realById.get(idNum)) === resolvedTargetId) {
        anchorIdStr = idStr;
      }
    }
    reorderedIds = computeReorderedIds(orderedIds, String(draggedId), anchorIdStr, 'after');
  } else {
    const withoutDragged = orderedIds.filter((idStr) => idStr !== String(draggedId));
    reorderedIds =
      options?.rootInsertPosition === 'start'
        ? [String(draggedId), ...withoutDragged]
        : [...withoutDragged, String(draggedId)];
  }

  const nextElements: AgendaElement[] = [];
  const total = reorderedIds.length;
  reorderedIds.forEach((idStr, idx) => {
    const id = Number(idStr);
    const element = realById.get(id);
    if (element) {
      const rank = orderDirection === 'desc' ? total - idx : idx + 1;
      element.ordre = rank;
      baseMap[`real:${id}`] = rank;
      nextElements.push(element);
    }
  });

  const reopenedCheck =
    candidateParentId && candidateParentId > 0
      ? reopenAncestorsForActiveElements(nextElements, [draggedId], options?.refTables)
      : { elements: nextElements, reopenedParentIds: [] };

  return {
    ok: true,
    elements: reopenedCheck.elements,
    nextMap: baseMap,
    previousParentId,
    newParentId: candidateParentId,
    movedElementId: draggedId,
  };
}

/* ==========================================================================
   PROMPT 08 : COMPTEURS D'ÉLÉMENTS FEUILLES, DÉCALAGE DES DATES DESCENDANTES
               & DÉPLIAGE SUCCINCT GLOBAL
   ========================================================================== */

/**
 * Prompt 08 — Section 4 : Décale automatiquement la date (`date_prevue`) de toute la descendance
 * (sous-éléments branches et éléments feuilles à toute profondeur) d'un élément parent lorsque la date
 * de cet élément parent est modifiée, en conservant strictement l'écart relatif en jours.
 */
export function shiftElementDescendantsDates(
  allElements: AgendaElement[],
  parentElementId: number,
  oldDateIso: string | null | undefined,
  newDateIso: string | null | undefined,
  options?: { excludeElementIds?: Iterable<number> }
): { elements: AgendaElement[]; deltaDays: number; shiftedIds: number[]; shiftedCount: number } {
  const pid = Math.trunc(Number(parentElementId) || 0);
  const delta = computeCalendarDaysDelta(oldDateIso, newDateIso);
  if (!Array.isArray(allElements) || pid <= 0 || delta === null || delta === 0) {
    return {
      elements: Array.isArray(allElements) ? allElements.map((t) => ({ ...t })) : [],
      deltaDays: 0,
      shiftedIds: [],
      shiftedCount: 0,
    };
  }

  const descendantIds = getElementDescendantIds(allElements, [pid]);
  if (descendantIds.length === 0) {
    return {
      elements: allElements.map((t) => ({ ...t })),
      deltaDays: delta,
      shiftedIds: [],
      shiftedCount: 0,
    };
  }

  const excludedSet = new Set<number>();
  if (options?.excludeElementIds) {
    for (const rawEx of options.excludeElementIds) {
      const exId = Math.trunc(Number(rawEx) || 0);
      if (exId > 0) excludedSet.add(exId);
    }
  }

  const descSet = new Set<number>(descendantIds);
  const shiftedIds: number[] = [];

  const nextElements = allElements.map((t) => {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0)) return t;
    if (!descSet.has(t.id_element) || excludedSet.has(t.id_element)) return { ...t };
    if (!t.date_prevue || parseStrictIsoUtcMs(t.date_prevue) === null) return { ...t };
    const shiftedDate = addCalendarDaysToIso(t.date_prevue, delta);
    if (shiftedDate !== t.date_prevue) {
      shiftedIds.push(t.id_element);
    }
    return { ...t, date_prevue: shiftedDate };
  });

  return {
    elements: nextElements,
    deltaDays: delta,
    shiftedIds,
    shiftedCount: shiftedIds.length,
  };
}

/**
 * Prompt 08 — Section 4 (cas groupé) : Lors d'un déplacement de date en masse sur une sélection d'éléments,
 * décale chaque descendant non sélectionné selon le décalage exact (`newDate - oldDate`) de son ancêtre
 * sélectionné le plus proche, évitant tout double décalage si un parent et une sous-branche sont tous deux sélectionnés.
 */
export function shiftBulkMovedElementsDescendantsDates(
  allElements: AgendaElement[],
  movedEntries: Array<{ id: number; oldDate: string | null | undefined; newDate: string | null | undefined }>,
  protectedSelectedIds?: Iterable<number> | null
): { elements: AgendaElement[]; shiftedCount: number } {
  if (!Array.isArray(allElements) || !Array.isArray(movedEntries) || movedEntries.length === 0) {
    return { elements: Array.isArray(allElements) ? allElements.map((t) => ({ ...t })) : [], shiftedCount: 0 };
  }

  const protectedSet = new Set<number>();
  if (protectedSelectedIds) {
    for (const rawSel of protectedSelectedIds) {
      const sid = Math.trunc(Number(rawSel) || 0);
      if (sid > 0) protectedSet.add(sid);
    }
  }

  const deltaBySelectedId = new Map<number, number>();
  for (const entry of movedEntries) {
    const id = Math.trunc(Number(entry?.id) || 0);
    if (id <= 0) continue;
    protectedSet.add(id);
    const delta = computeCalendarDaysDelta(entry.oldDate, entry.newDate);
    if (delta !== null) {
      deltaBySelectedId.set(id, delta);
    }
  }

  if (deltaBySelectedId.size === 0) {
    return { elements: allElements.map((t) => ({ ...t })), shiftedCount: 0 };
  }

  const realById = new Map<number, AgendaElement>();
  for (const t of allElements) {
    if (t && !t.isVirtualRecurrence && t.id_element > 0) {
      realById.set(t.id_element, t);
    }
  }

  const nowIso = new Date().toISOString();
  let shiftedCount = 0;
  const nextElements = allElements.map((t) => {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0)) return t;
    if (protectedSet.has(t.id_element) || deltaBySelectedId.has(t.id_element)) return { ...t };

    // Remonter la chaîne parentId jusqu'à l'ancêtre sélectionné le plus proche
    let curParentId = typeof t.parentId === 'number' && t.parentId > 0 ? Math.trunc(t.parentId) : 0;
    const seen = new Set<number>([t.id_element]);
    let matchedDelta: number | null = null;

    while (curParentId > 0 && !seen.has(curParentId)) {
      seen.add(curParentId);
      if (protectedSet.has(curParentId) || deltaBySelectedId.has(curParentId)) {
        matchedDelta = deltaBySelectedId.get(curParentId) ?? 0;
        break;
      }
      const pElement = realById.get(curParentId);
      curParentId = pElement && typeof pElement.parentId === 'number' && pElement.parentId > 0 ? Math.trunc(pElement.parentId) : 0;
    }

    if (matchedDelta !== null && matchedDelta !== 0 && t.date_prevue && parseStrictIsoUtcMs(t.date_prevue) !== null) {
      const nextDate = addCalendarDaysToIso(t.date_prevue, matchedDelta);
      if (nextDate !== t.date_prevue) {
        shiftedCount++;
        return { ...t, date_prevue: nextDate, updatedAt: nowIso };
      }
    }
    return { ...t };
  });

  return { elements: nextElements, shiftedCount };
}

/**
 * Collecte les clés uniques (`real:id` ou `virt:parentId:date`) des seules **éléments feuilles**
 * (sans sous-éléments) affichées dans une arborescence de vue (`NestedElementTreeNode[]`), en excluant :
 * - tous les éléments parents (branches `node.isBranch`),
 * - les éléments terminés uniquement si `options.includeCompleted === false` (par défaut `true`, car toute feuille présente dans `nodes` est affichée),
 * - tous les éléments mis à la corbeille (`isTrash` ou `systemCode === 'supprime'`, sauf en vue Corbeille explicite).
 */
export function collectActiveLeafElementKeysFromTree(
  nodes: NestedElementTreeNode[] | null | undefined,
  refTables?: Partial<AgendaReferenceTables>,
  options?: { includeTrashed?: boolean; includeCompleted?: boolean }
): string[] {
  if (!Array.isArray(nodes) || nodes.length === 0) return [];
  const includeTrashed = Boolean(options?.includeTrashed);
  const includeCompleted = options?.includeCompleted !== false;
  const seenKeys = new Set<string>();
  const keys: string[] = [];

  const walk = (list: NestedElementTreeNode[]) => {
    for (const node of list || []) {
      if (!node || !node.element) continue;
      const hasChildren = Array.isArray(node.children) && node.children.length > 0;
      const isBranch = Boolean(node.isBranch) || hasChildren || (node.totalSubElementCount || 0) > 0;
      if (isBranch) {
        if (hasChildren) {
          walk(node.children);
          continue;
        }
        if (!node.isSearchDirectMatch) {
          continue;
        }
      }
      const t = node.element;
      const stCode = getEffectiveStatusSystemCode(t, refTables);
      if (stCode === 'termine' && !includeCompleted) continue;
      const isTrashed = Boolean(t.isTrash) || stCode === 'supprime';
      if (isTrashed && !includeTrashed) continue;
      const key = getElementIntraDayKey(t);
      if (key && !seenKeys.has(key)) {
        seenKeys.add(key);
        keys.push(key);
      }
    }
  };

  walk(nodes);
  return keys;
}

/**
 * Retourne le nombre exact d'éléments feuilles affichés (incluant les feuilles terminées lorsqu'elles sont affichées)
 * représentées dans une arborescence de vue (`NestedElementTreeNode[]`).
 */
export function countActiveLeafElementsInTree(
  nodes: NestedElementTreeNode[] | null | undefined,
  refTables?: Partial<AgendaReferenceTables>,
  options?: { includeTrashed?: boolean; includeCompleted?: boolean }
): number {
  return collectActiveLeafElementKeysFromTree(nodes, refTables, options).length;
}

/**
 * Filtre une liste plate d'éléments candidats (ex. Calendrier Annuel, filtres, recherche) pour ne conserver
 * que les **éléments feuilles** (sans sous-élément éligible dans `allElements`), incluant les feuilles terminées lorsqu'elles sont affichées
 * (`options.includeCompleted !== false`).
 */
export function filterActiveLeafElements(
  candidates: AgendaElement[] | null | undefined,
  allElements: AgendaElement[] | null | undefined,
  refTables?: Partial<AgendaReferenceTables>,
  options?: { includeTrashed?: boolean; includeCompleted?: boolean }
): AgendaElement[] {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];
  const includeTrashed = Boolean(options?.includeTrashed);
  const includeCompleted = options?.includeCompleted !== false;

  const branchRealIds = new Set<number>();
  for (const t of allElements || []) {
    if (!t || t.isVirtualRecurrence || !(t.id_element > 0)) continue;
    const stCode = getEffectiveStatusSystemCode(t, refTables);
    const isTrashed = Boolean(t.isTrash) || stCode === 'supprime';
    if (isTrashed && !includeTrashed) continue;
    const pid = typeof t.parentId === 'number' && Number.isFinite(t.parentId) && t.parentId > 0 ? Math.trunc(t.parentId) : 0;
    if (pid > 0 && pid !== t.id_element) {
      branchRealIds.add(pid);
    }
  }

  const seenKeys = new Set<string>();
  const result: AgendaElement[] = [];

  for (const cand of candidates) {
    if (!cand) continue;
    const effectiveRealId = cand.isVirtualRecurrence
      ? (typeof cand.parent_element_id === 'number' && cand.parent_element_id > 0 ? Math.trunc(cand.parent_element_id) : 0)
      : (cand.id_element > 0 ? Math.trunc(cand.id_element) : 0);
    if (effectiveRealId > 0 && branchRealIds.has(effectiveRealId)) {
      continue;
    }
    const stCode = getEffectiveStatusSystemCode(cand, refTables);
    if (stCode === 'termine' && !includeCompleted) continue;
    const isTrashed = Boolean(cand.isTrash) || stCode === 'supprime';
    if (isTrashed && !includeTrashed) continue;
    const key = getElementIntraDayKey(cand);
    if (key && !seenKeys.has(key)) {
      seenKeys.add(key);
      result.push(cand);
    }
  }

  return result;
}

/**
 * Prompt 08 — Section 7 : Collecte récursivement toutes les clés d'accordéon (`accKey`) des éléments branches
 * possédant des sous-éléments dans les arbres actuellement affichés dans la vue active, afin de permettre
 * le dépliage succinct intégral (jusqu'aux feuilles) ou le repliage global en un seul clic.
 */
export function collectTreeBranchAccordionKeys(
  treesWithPrefix: Array<{ nodes: NestedElementTreeNode[]; contextPrefix?: string }>
): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];

  const walk = (list: NestedElementTreeNode[], prefix: string) => {
    for (const node of list || []) {
      if (!node || !node.element) continue;
      if (Array.isArray(node.children) && node.children.length > 0) {
        const baseKey = getElementIntraDayKey(node.element);
        const accKey = prefix ? `${prefix}:${baseKey}` : baseKey;
        if (accKey && !seen.has(accKey)) {
          seen.add(accKey);
          keys.push(accKey);
        }
        walk(node.children, prefix);
      }
    }
  };

  for (const entry of treesWithPrefix || []) {
    if (entry && Array.isArray(entry.nodes)) {
      walk(entry.nodes, entry.contextPrefix || '');
    }
  }

  return keys;
}

/**
 * Prompt 09 / Prompt 1 (Section 3) :
 * - `formatDisplayedLeafElementsBadge` conservé pour rétrocompatibilité éventuelle.
 * - `countGlobalHeaderElements` & `formatGlobalHeaderElementsBadge` : compteur global du menu principal
 *   interrogeant l'ensemble de la base de données, excluant toujours les occurrences récurrentes (`isVirtualRecurrence`),
 *   n'incluant les éléments terminés que si l'affichage des terminées est coché, avec le libellé « hors récurrences ».
 */
export function formatDisplayedLeafElementsBadge(leafCount: number): string {
  const safe = Number.isFinite(leafCount) && leafCount > 0 ? Math.trunc(leafCount) : 0;
  return `(${safe} Affiché${safe > 1 ? 's' : ''})`;
}

export function countGlobalHeaderElements(
  allElements: AgendaElement[],
  refTables?: Partial<AgendaReferenceTables>,
  options?: { includeCompleted?: boolean }
): number {
  const realDbElements = (allElements || []).filter((t) => Boolean(t) && !t.isVirtualRecurrence);
  return filterActiveLeafElements(realDbElements, realDbElements, refTables, {
    includeTrashed: false,
    includeCompleted: Boolean(options?.includeCompleted),
  }).length;
}

export function formatGlobalHeaderElementsBadge(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  return `(${safe})`;
}

export {
  type ParsedIntraDayOrderKey,
  parseIntraDayOrderKey,
  normalizeIntraDayOrderMap,
  serializeIntraDayOrderMapParam,
  parseIntraDayOrderMapParam,
  purgeDeletedFromIntraDayOrderMap,
  remapIntraDayOrderMapIds,
};

/**
 * Insère de façon déterministe tout nouvel élément ou occurrence absent de `intra_day_order_map`
 * en fin (ou début selon `orderDirection`) sans jamais modifier les rangs relatifs déjà personnalisés.
 */
export function insertNewElementsIntoIntraDayOrderMap(
  currentMap: Record<string, number> | null | undefined,
  elements: ReadonlyArray<
    Pick<AgendaElement, 'id_element' | 'parent_element_id' | 'date_prevue' | 'isVirtualRecurrence'>
  >,
  orderDirection: 'asc' | 'desc' = 'asc'
): Record<string, number> {
  const next = normalizeIntraDayOrderMap(currentMap);
  const existingValues = Object.values(next).filter((v) => Number.isFinite(v));
  if (existingValues.length === 0) {
    return next;
  }
  let maxRank = Math.max(...existingValues);
  let minRank = Math.min(...existingValues);

  const missingKeys: string[] = [];
  const seenMissing = new Set<string>();
  for (const el of elements || []) {
    if (!el) continue;
    const primaryKey = getElementIntraDayKey(el);
    if (!primaryKey || seenMissing.has(primaryKey)) continue;
    if (Object.prototype.hasOwnProperty.call(next, primaryKey)) continue;
    if (el.isVirtualRecurrence) {
      const parentId = el.parent_element_id || Math.abs(el.id_element);
      const altOccKey = `occ:${parentId}:${el.date_prevue || ''}`;
      if (Object.prototype.hasOwnProperty.call(next, altOccKey)) continue;
    }
    seenMissing.add(primaryKey);
    missingKeys.push(primaryKey);
  }

  for (const key of missingKeys) {
    if (orderDirection === 'desc') {
      minRank -= 1;
      next[key] = minRank;
    } else {
      maxRank += 1;
      next[key] = maxRank;
    }
  }
  return next;
}

/**
 * Réinitialise uniquement l'ordre manuel des éléments et sous-éléments des vues (`element.ordre` et `intra_day_order_map`),
 * sans toucher aux boutons du menu ni à l'ordre des critères des paramètres.
 */
export function resetManualElementsOrder(
  elements: ReadonlyArray<AgendaElement>
): { elements: AgendaElement[]; intraDayOrderMap: Record<string, number>; changed: boolean } {
  let changed = false;
  const cleanedElements = (elements || []).map((el) => {
    if (!el) return el;
    const copy: AgendaElement = { ...el };
    if (copy.ordre !== undefined) {
      delete copy.ordre;
      changed = true;
    }
    return copy;
  });
  return {
    elements: cleanedElements,
    intraDayOrderMap: {},
    changed,
  };
}

const BLOCK_STRIP_RE = new RegExp(
  '<\\s*(?:style|scr' + 'ipt)\\b[^>]*>[\\s\\S]*?<\\/\\s*(?:style|scr' + 'ipt)\\s*>',
  'gi'
);

/**
 * Nettoie un texte collé dans un champ monoligne (ex. `#element-form-titre`) :
 * - retire tout balisage HTML indésirable et décode les entités courantes,
 * - remplace les retours à la ligne (`\r\n`, `\n`, `\r`) et tabulations par des espaces simples,
 * - fusionne les espaces consécutifs pour produire une ligne de texte brut propre.
 */
export function sanitizeSingleLinePasteText(rawPlain: unknown, rawHtml?: unknown): string {
  const plainStr = typeof rawPlain === 'string' ? rawPlain : '';
  const htmlStr = typeof rawHtml === 'string' ? rawHtml : '';
  let source = plainStr.length > 0 ? plainStr : htmlStr;
  if (!source) return '';

  if (/<\/?[a-zA-Z][^>]*>/.test(source) || /&(?:nbsp|amp|lt|gt|quot|apos|#39|#x27);/i.test(source)) {
    source = source
      .replace(BLOCK_STRIP_RE, ' ')
      .replace(/<\s*br\s*\/?>/gi, ' ')
      .replace(/<\/\s*(?:p|div|li|tr|td|th|h[1-6]|blockquote|section|article)\s*>/gi, ' ')
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;|&#x27;/gi, "'");
  }

  return source
    .replace(/[\r\n\t\u00A0]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

export interface ShouldSuppressElementDragParams {
  pointerType?: string | null;
  isTouchTextUnlocked?: boolean;
  selectionText?: string | null;
  targetTagName?: string | null;
  isContentEditable?: boolean;
  isInsideInteractiveControl?: boolean;
  isInsideExplicitDragHandle?: boolean;
  isInsideSelectableText?: boolean;
}

/**
 * Arbitrage pur entre sélection libre de texte / copier-coller et glisser-déposer d'élément :
 * - autorise toujours le glisser-déposer depuis une poignée dédiée (`isInsideExplicitDragHandle`),
 * - sur tactile (`touch` / `pen`), privilégie l'appui long à 1 doigt partout sur l'élément pour le déplacer,
 *   sauf si la sélection de texte a été déverrouillée sur cet élément par un appui court simultané à 2 doigts (`isTouchTextUnlocked`),
 * - à la souris (`mouse` ou défaut), bloque le glisser-déposer sur les zones de texte sélectionnables pour permettre le surlignage direct.
 */
export function shouldSuppressElementDragForTextSelection(
  params: ShouldSuppressElementDragParams | null | undefined
): boolean {
  if (!params) return false;
  if (params.isInsideExplicitDragHandle) return false;
  if (params.isInsideInteractiveControl || params.isContentEditable) return true;
  const tag = String(params.targetTagName || '').trim().toUpperCase();
  if (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    tag === 'BUTTON' ||
    tag === 'A' ||
    tag === 'LABEL'
  ) {
    return true;
  }
  if (typeof params.selectionText === 'string' && params.selectionText.trim().length > 0) {
    return true;
  }
  const pType = String(params.pointerType || '').trim().toLowerCase();
  if (pType === 'touch' || pType === 'pen') {
    return Boolean(params.isTouchTextUnlocked);
  }
  if (params.isInsideSelectableText) {
    return true;
  }
  return false;
}

export function shouldSuppressElementClickForTextSelection(
  selectionText: string | null | undefined,
  isTouchTextUnlocked = false
): boolean {
  if (isTouchTextUnlocked) return true;
  return typeof selectionText === 'string' && selectionText.trim().length > 0;
}

export interface TwoFingerTapGestureMetrics {
  maxTouchCount: number;
  secondFingerDelayMs?: number;
  durationMs: number;
  finger1MovePx: number;
  finger2MovePx: number;
  distanceDeltaPx: number;
  hasTargetItem: boolean;
}

/**
 * Valide un appui court simultané à 2 doigts (Option 5) sur un élément sans conflit avec :
 * - l'appui simple à 1 doigt (`maxTouchCount === 1`),
 * - l'appui long à 1 doigt (`durationMs > 320` ou `maxTouchCount === 1`),
 * - le pincement de zoom à 2 doigts (`distanceDeltaPx > 18` ou déplacement des doigts `> 16 px`).
 */
export function isValidTwoFingerTapUnlockGesture(
  metrics: TwoFingerTapGestureMetrics | null | undefined
): boolean {
  if (!metrics || !metrics.hasTargetItem) return false;
  if (metrics.maxTouchCount !== 2) return false;
  const delayMs = Number(metrics.secondFingerDelayMs ?? 0);
  if (!Number.isFinite(delayMs) || delayMs < 0 || delayMs > 160) return false;
  const durationMs = Number(metrics.durationMs);
  if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 320) return false;
  const m1 = Number(metrics.finger1MovePx);
  const m2 = Number(metrics.finger2MovePx);
  const deltaDist = Math.abs(Number(metrics.distanceDeltaPx));
  if (!Number.isFinite(m1) || !Number.isFinite(m2) || !Number.isFinite(deltaDist)) return false;
  return m1 <= 16 && m2 <= 16 && deltaDist <= 18;
}
