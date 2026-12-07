/**
 * @file src/domain/syncConflictArbitration.ts
 * @description Option C consolidée — Fusion 3-voies fine (exceptions de périodicité, préservation des références
 * utilisées hors-ligne, protection anti-suppression contradictoire) et moteur d'arbitrage ciblé / groupé.
 */

import {
  type AgendaElement,
  type AgendaReferenceTables,
  type Personne,
  type RecurrenceExceptionEntry,
  type RefTableItem,
  generatePermanentItemUid,
  normalizeItemUid,
} from './datesAndIdentity.ts';
import {
  getElementCategoryIds,
  sanitizeAgendaRelationalIntegrity,
} from './referenceTablesAndSchema.ts';
import {
  type SyncMergeSnapshot,
  areElementsContentIdentical,
  arePersonnesContentIdentical,
} from './filtersSearchAndSort.ts';

export type SyncConflictKind =
  | 'both_modified_element'
  | 'local_deleted_remote_modified_element'
  | 'remote_deleted_local_modified_element'
  | 'parent_deleted_child_modified_element'
  | 'agenda_deleted_remotely_local_modified';

export type SyncConflictResolutionChoice =
  | 'keep_local'
  | 'keep_remote'
  | 'keep_both';

export interface GranularSyncConflictItem {
  conflictId: string;
  agendaId: string;
  agendaName: string;
  kind: SyncConflictKind;
  elementId?: number;
  elementUid?: string;
  parentElementId?: number;
  title: string;
  localSummary: string;
  remoteSummary: string;
  localElement?: AgendaElement;
  remoteElement?: AgendaElement;
  parentElementBackup?: AgendaElement;
  parentDeletedOnSide?: 'local' | 'remote';
  affectedChildIds?: number[];
  affectedChildrenBackups?: AgendaElement[];
}

export type GranularConflictArbitrator = (
  conflicts: GranularSyncConflictItem[]
) => Promise<Record<string, SyncConflictResolutionChoice>>;

function exceptionEntryKey(entry: RecurrenceExceptionEntry): string {
  const origin = String(entry.origin_date || '').trim();
  if (origin) return `d:${origin}`;
  if (typeof entry.occurrence_index === 'number' && Number.isFinite(entry.occurrence_index)) {
    return `i:${Math.trunc(entry.occurrence_index)}`;
  }
  return `raw:${JSON.stringify(entry)}`;
}

function serializeExceptionEntry(entry: RecurrenceExceptionEntry): string {
  return JSON.stringify({
    origin_date: String(entry.origin_date || '').trim(),
    occurrence_index: entry.occurrence_index ?? null,
    moved_element_id: entry.moved_element_id ?? null,
    target_date: String(entry.target_date || '').trim(),
  });
}

export function mergeRecurrenceExceptions3Way(
  baseList: readonly RecurrenceExceptionEntry[] | undefined,
  localList: readonly RecurrenceExceptionEntry[] | undefined,
  remoteList: readonly RecurrenceExceptionEntry[] | undefined
): { mergedExceptions: RecurrenceExceptionEntry[]; hasSameOccurrenceConflict: boolean } {
  const baseMap = new Map<string, RecurrenceExceptionEntry>();
  for (const e of baseList || []) {
    if (e && typeof e === 'object') baseMap.set(exceptionEntryKey(e), { ...e });
  }
  const localMap = new Map<string, RecurrenceExceptionEntry>();
  for (const e of localList || []) {
    if (e && typeof e === 'object') localMap.set(exceptionEntryKey(e), { ...e });
  }
  const remoteMap = new Map<string, RecurrenceExceptionEntry>();
  for (const e of remoteList || []) {
    if (e && typeof e === 'object') remoteMap.set(exceptionEntryKey(e), { ...e });
  }

  const allKeys = new Set<string>([...baseMap.keys(), ...localMap.keys(), ...remoteMap.keys()]);
  const merged: RecurrenceExceptionEntry[] = [];
  let hasSameOccurrenceConflict = false;

  for (const key of allKeys) {
    const b = baseMap.get(key);
    const l = localMap.get(key);
    const r = remoteMap.get(key);
    const bSer = b ? serializeExceptionEntry(b) : null;
    const lSer = l ? serializeExceptionEntry(l) : null;
    const rSer = r ? serializeExceptionEntry(r) : null;

    if (lSer === rSer) {
      if (l) merged.push(l);
      continue;
    }
    if (b !== undefined) {
      const localChanged = lSer !== bSer;
      const remoteChanged = rSer !== bSer;
      if (localChanged && !remoteChanged) {
        if (l) merged.push(l);
        continue;
      }
      if (!localChanged && remoteChanged) {
        if (r) merged.push(r);
        continue;
      }
      hasSameOccurrenceConflict = true;
      if (l) merged.push(l);
      else if (r) merged.push(r);
    } else {
      if (l && !r) {
        merged.push(l);
      } else if (r && !l) {
        merged.push(r);
      } else if (l && r) {
        hasSameOccurrenceConflict = true;
        merged.push(l);
      }
    }
  }

  merged.sort((a, b) => String(a.origin_date || '').localeCompare(String(b.origin_date || '')));
  return { mergedExceptions: merged, hasSameOccurrenceConflict };
}

export function areElementsCoreFieldsIdenticalIgnoringRecurrenceExceptions(
  a: AgendaElement,
  b: AgendaElement
): boolean {
  return areElementsContentIdentical(
    { ...a, recurrence_exceptions: undefined },
    { ...b, recurrence_exceptions: undefined }
  );
}

export function tryAutoReconcileRecurringElement3Way(
  baseEl: AgendaElement,
  localEl: AgendaElement,
  remoteEl: AgendaElement
): AgendaElement | null {
  const localCoreChanged = !areElementsCoreFieldsIdenticalIgnoringRecurrenceExceptions(baseEl, localEl);
  const remoteCoreChanged = !areElementsCoreFieldsIdenticalIgnoringRecurrenceExceptions(baseEl, remoteEl);
  const bothCoreChangedDifferently =
    localCoreChanged &&
    remoteCoreChanged &&
    !areElementsCoreFieldsIdenticalIgnoringRecurrenceExceptions(localEl, remoteEl);

  if (bothCoreChangedDifferently) {
    return null;
  }

  const exRes = mergeRecurrenceExceptions3Way(
    baseEl.recurrence_exceptions,
    localEl.recurrence_exceptions,
    remoteEl.recurrence_exceptions
  );
  if (exRes.hasSameOccurrenceConflict) {
    return null;
  }

  const winnerCore = localCoreChanged ? localEl : remoteEl;
  const combinedUid = normalizeItemUid(localEl.uid) || normalizeItemUid(remoteEl.uid) || normalizeItemUid(baseEl.uid);
  const latestTs =
    (localEl.updatedAt || '') >= (remoteEl.updatedAt || '')
      ? localEl.updatedAt || remoteEl.updatedAt
      : remoteEl.updatedAt || localEl.updatedAt;

  return {
    ...winnerCore,
    ...(combinedUid ? { uid: combinedUid } : {}),
    ...(latestTs ? { updatedAt: latestTs } : {}),
    ...(exRes.mergedExceptions.length > 0
      ? { recurrence_exceptions: exRes.mergedExceptions }
      : { recurrence_exceptions: undefined }),
  };
}

function formatElementBriefSummary(el: AgendaElement): string {
  const parts: string[] = [];
  parts.push(`« ${(el.titre_element || 'Sans titre').trim()} »`);
  if (el.date_prevue) parts.push(`date : ${el.date_prevue}`);
  if (el.statut) parts.push(`statut : ${el.statut}`);
  if (el.priorite) parts.push(`priorité : ${el.priorite}`);
  const notesPreview = String(el.notes || el.desc || '').trim();
  if (notesPreview) {
    parts.push(`notes : ${notesPreview.length > 48 ? `${notesPreview.slice(0, 45)}…` : notesPreview}`);
  }
  return parts.join(' • ');
}

function getEffectiveParentId(el: AgendaElement): number | null {
  const raw = el.parentId ?? el.id_element_parent ?? el.parent_element_id ?? null;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1) return null;
  return Math.trunc(raw);
}

/**
 * Détecte uniquement les vraies contradictions irréconciliables entre deux appareils
 * par rapport à l'ancêtre commun (`baseSnapshot`).
 * Retourne un tableau vide `[]` dans 100 % des cas non contradictoires (ouverture passive sur PC,
 * ajouts distincts, coches d'occurrences récurrentes à des dates différentes, suppressions unilatérales simples).
 */
export function detectGranularSyncConflicts(params: {
  agendaId: string;
  agendaName: string;
  local: SyncMergeSnapshot;
  remote: SyncMergeSnapshot;
  baseSnapshot?: SyncMergeSnapshot | null;
  localDeletedElementIds?: Iterable<number>;
  remoteDeletedElementIds?: Iterable<number>;
  suspiciousRemoteWipe?: boolean;
}): GranularSyncConflictItem[] {
  const base = params.baseSnapshot;
  if (!base) {
    return [];
  }

  const conflicts: GranularSyncConflictItem[] = [];
  const cleanAgendaId = String(params.agendaId || 'agenda').trim();
  const cleanAgendaName = String(params.agendaName || cleanAgendaId).trim();

  const sanitizedBase = sanitizeAgendaRelationalIntegrity({
    parametres: base.parametres,
    personnes: base.personnes,
    elements: base.elements,
    refTables: base.refTables,
  });
  const sanitizedLocal = sanitizeAgendaRelationalIntegrity({
    parametres: params.local.parametres,
    personnes: params.local.personnes,
    elements: params.local.elements,
    refTables: params.local.refTables,
  });
  const sanitizedRemote = sanitizeAgendaRelationalIntegrity({
    parametres: params.remote.parametres,
    personnes: params.remote.personnes,
    elements: params.remote.elements,
    refTables: params.remote.refTables,
  });

  const baseElements = (sanitizedBase.elements || []).filter(
    (e) => e && !e.isVirtualRecurrence && Number(e.id_element) >= 1
  );
  const localElements = (sanitizedLocal.elements || []).filter(
    (e) => e && !e.isVirtualRecurrence && Number(e.id_element) >= 1
  );
  const remoteElements = (sanitizedRemote.elements || []).filter(
    (e) => e && !e.isVirtualRecurrence && Number(e.id_element) >= 1
  );

  const baseById = new Map<number, AgendaElement>();
  const baseByUid = new Map<string, AgendaElement>();
  for (const b of baseElements) {
    const id = Math.trunc(Number(b.id_element));
    baseById.set(id, b);
    const uid = normalizeItemUid(b.uid);
    if (uid) baseByUid.set(uid, b);
  }

  const localById = new Map<number, AgendaElement>();
  const localByUid = new Map<string, AgendaElement>();
  for (const l of localElements) {
    const id = Math.trunc(Number(l.id_element));
    localById.set(id, l);
    const uid = normalizeItemUid(l.uid);
    if (uid) localByUid.set(uid, l);
  }

  const remoteById = new Map<number, AgendaElement>();
  const remoteByUid = new Map<string, AgendaElement>();
  for (const r of remoteElements) {
    const id = Math.trunc(Number(r.id_element));
    remoteById.set(id, r);
    const uid = normalizeItemUid(r.uid);
    if (uid) remoteByUid.set(uid, r);
  }

  const localDeletedSet = new Set<number>();
  for (const id of [...(params.local.deletedElementIds || []), ...(params.localDeletedElementIds || [])]) {
    const n = Math.trunc(Number(id));
    if (Number.isFinite(n) && n >= 1 && !localById.has(n)) localDeletedSet.add(n);
  }
  for (const b of baseElements) {
    const bId = Math.trunc(Number(b.id_element));
    const bUid = normalizeItemUid(b.uid);
    const stillInLocal = (bUid && localByUid.has(bUid)) || (!bUid && localById.has(bId));
    if (!stillInLocal) localDeletedSet.add(bId);
  }

  const remoteDeletedSet = new Set<number>();
  if (!params.suspiciousRemoteWipe) {
    for (const id of [...(params.remote.deletedElementIds || []), ...(params.remoteDeletedElementIds || [])]) {
      const n = Math.trunc(Number(id));
      if (Number.isFinite(n) && n >= 1 && !remoteById.has(n)) remoteDeletedSet.add(n);
    }
    for (const b of baseElements) {
      const bId = Math.trunc(Number(b.id_element));
      const bUid = normalizeItemUid(b.uid);
      const stillInRemote = (bUid && remoteByUid.has(bUid)) || (!bUid && remoteById.has(bId));
      if (!stillInRemote) remoteDeletedSet.add(bId);
    }
  }

  const handledBaseIds = new Set<number>();

  for (const baseEl of baseElements) {
    const bId = Math.trunc(Number(baseEl.id_element));
    const bUid = normalizeItemUid(baseEl.uid);
    const localEl = bUid
      ? localByUid.get(bUid) ?? (!normalizeItemUid(localById.get(bId)?.uid) ? localById.get(bId) : undefined)
      : localById.get(bId);
    const remoteEl = bUid
      ? remoteByUid.get(bUid) ?? (!normalizeItemUid(remoteById.get(bId)?.uid) ? remoteById.get(bId) : undefined)
      : remoteById.get(bId);

    if (localEl && remoteEl) {
      const normalizedLocalForCmp: AgendaElement = { ...localEl, id_element: bId };
      const normalizedRemoteForCmp: AgendaElement = { ...remoteEl, id_element: bId };
      const localChanged = !areElementsContentIdentical(baseEl, normalizedLocalForCmp);
      const remoteChanged = !areElementsContentIdentical(baseEl, normalizedRemoteForCmp);

      if (
        localChanged &&
        remoteChanged &&
        !areElementsContentIdentical(normalizedLocalForCmp, normalizedRemoteForCmp)
      ) {
        const reconciledRecurring = tryAutoReconcileRecurringElement3Way(
          baseEl,
          normalizedLocalForCmp,
          normalizedRemoteForCmp
        );
        if (!reconciledRecurring) {
          handledBaseIds.add(bId);
          conflicts.push({
            conflictId: `${cleanAgendaId}:both_mod:${bUid || bId}`,
            agendaId: cleanAgendaId,
            agendaName: cleanAgendaName,
            kind: 'both_modified_element',
            elementId: Math.trunc(Number(remoteEl.id_element)),
            ...(bUid ? { elementUid: bUid } : {}),
            title: localEl.titre_element || remoteEl.titre_element || baseEl.titre_element || `Élément #${bId}`,
            localSummary: `Modifié sur cet appareil : ${formatElementBriefSummary(localEl)}`,
            remoteSummary: `Modifié sur l'autre appareil : ${formatElementBriefSummary(remoteEl)}`,
            localElement: structuredClone(localEl),
            remoteElement: structuredClone(remoteEl),
          });
        }
      }
      continue;
    }

    if (!localEl && localDeletedSet.has(bId) && remoteEl) {
      const normalizedRemoteForCmp: AgendaElement = { ...remoteEl, id_element: bId };
      if (!areElementsContentIdentical(baseEl, normalizedRemoteForCmp)) {
        handledBaseIds.add(bId);
        conflicts.push({
          conflictId: `${cleanAgendaId}:loc_del_rem_mod:${bUid || bId}`,
          agendaId: cleanAgendaId,
          agendaName: cleanAgendaName,
          kind: 'local_deleted_remote_modified_element',
          elementId: Math.trunc(Number(remoteEl.id_element)),
          ...(bUid ? { elementUid: bUid } : {}),
          title: remoteEl.titre_element || baseEl.titre_element || `Élément #${bId}`,
          localSummary: `Supprimé sur cet appareil`,
          remoteSummary: `Modifié sur l'autre appareil : ${formatElementBriefSummary(remoteEl)}`,
          remoteElement: structuredClone(remoteEl),
        });
      }
      continue;
    }

    if (localEl && !remoteEl && remoteDeletedSet.has(bId)) {
      const normalizedLocalForCmp: AgendaElement = { ...localEl, id_element: bId };
      if (!areElementsContentIdentical(baseEl, normalizedLocalForCmp)) {
        handledBaseIds.add(bId);
        conflicts.push({
          conflictId: `${cleanAgendaId}:rem_del_loc_mod:${bUid || bId}`,
          agendaId: cleanAgendaId,
          agendaName: cleanAgendaName,
          kind: 'remote_deleted_local_modified_element',
          elementId: Math.trunc(Number(localEl.id_element)),
          ...(bUid ? { elementUid: bUid } : {}),
          title: localEl.titre_element || baseEl.titre_element || `Élément #${bId}`,
          localSummary: `Modifié sur cet appareil : ${formatElementBriefSummary(localEl)}`,
          remoteSummary: `Supprimé sur l'autre appareil`,
          localElement: structuredClone(localEl),
        });
      }
      continue;
    }
  }

  // Cas 1C : Élément parent supprimé d'un côté (sans avoir été modifié lui-même de l'autre),
  // alors qu'au moins un sous-élément lui a été nouvellement rattaché ou modifié de l'autre côté.
  for (const baseParent of baseElements) {
    const pId = Math.trunc(Number(baseParent.id_element));
    if (handledBaseIds.has(pId)) continue;
    const pUid = normalizeItemUid(baseParent.uid);

    if (remoteDeletedSet.has(pId) && !localDeletedSet.has(pId)) {
      const affectedLocalChildren = localElements.filter((ch) => {
        if (getEffectiveParentId(ch) !== pId) return false;
        const chId = Math.trunc(Number(ch.id_element));
        const chUid = normalizeItemUid(ch.uid);
        const baseCh = chUid ? baseByUid.get(chUid) : baseById.get(chId);
        if (!baseCh) return true;
        return !areElementsContentIdentical(baseCh, { ...ch, id_element: baseCh.id_element });
      });
      if (affectedLocalChildren.length > 0) {
        const localParent = localById.get(pId) || baseParent;
        conflicts.push({
          conflictId: `${cleanAgendaId}:parent_rem_del:${pUid || pId}`,
          agendaId: cleanAgendaId,
          agendaName: cleanAgendaName,
          kind: 'parent_deleted_child_modified_element',
          elementId: pId,
          parentElementId: pId,
          ...(pUid ? { elementUid: pUid } : {}),
          title: localParent.titre_element || `Élément parent #${pId}`,
          localSummary: `${affectedLocalChildren.length} sous-élément(s) créé(s) ou modifié(s) sous ce parent sur cet appareil`,
          remoteSummary: `Élément parent supprimé sur l'autre appareil`,
          parentElementBackup: structuredClone(localParent),
          parentDeletedOnSide: 'remote',
          affectedChildIds: affectedLocalChildren.map((c) => Math.trunc(Number(c.id_element))),
          affectedChildrenBackups: affectedLocalChildren.map((c) => structuredClone(c)),
        });
        const childIdSet = new Set(affectedLocalChildren.map((c) => Math.trunc(Number(c.id_element))));
        for (let i = conflicts.length - 2; i >= 0; i--) {
          const prev = conflicts[i]!;
          if (
            prev.kind === 'remote_deleted_local_modified_element' &&
            prev.elementId !== undefined &&
            childIdSet.has(prev.elementId)
          ) {
            conflicts.splice(i, 1);
          }
        }
      }
    } else if (localDeletedSet.has(pId) && !remoteDeletedSet.has(pId)) {
      const affectedRemoteChildren = remoteElements.filter((ch) => {
        if (getEffectiveParentId(ch) !== pId) return false;
        const chId = Math.trunc(Number(ch.id_element));
        const chUid = normalizeItemUid(ch.uid);
        const baseCh = chUid ? baseByUid.get(chUid) : baseById.get(chId);
        if (!baseCh) return true;
        return !areElementsContentIdentical(baseCh, { ...ch, id_element: baseCh.id_element });
      });
      if (affectedRemoteChildren.length > 0) {
        const remoteParent = remoteById.get(pId) || baseParent;
        conflicts.push({
          conflictId: `${cleanAgendaId}:parent_loc_del:${pUid || pId}`,
          agendaId: cleanAgendaId,
          agendaName: cleanAgendaName,
          kind: 'parent_deleted_child_modified_element',
          elementId: pId,
          parentElementId: pId,
          ...(pUid ? { elementUid: pUid } : {}),
          title: remoteParent.titre_element || `Élément parent #${pId}`,
          localSummary: `Élément parent supprimé sur cet appareil`,
          remoteSummary: `${affectedRemoteChildren.length} sous-élément(s) créé(s) ou modifié(s) sous ce parent sur l'autre appareil`,
          parentElementBackup: structuredClone(remoteParent),
          parentDeletedOnSide: 'local',
          affectedChildIds: affectedRemoteChildren.map((c) => Math.trunc(Number(c.id_element))),
          affectedChildrenBackups: affectedRemoteChildren.map((c) => structuredClone(c)),
        });
        const childIdSet = new Set(affectedRemoteChildren.map((c) => Math.trunc(Number(c.id_element))));
        for (let i = conflicts.length - 2; i >= 0; i--) {
          const prev = conflicts[i]!;
          if (
            prev.kind === 'local_deleted_remote_modified_element' &&
            prev.elementId !== undefined &&
            childIdSet.has(prev.elementId)
          ) {
            conflicts.splice(i, 1);
          }
        }
      }
    }
  }

  return conflicts;
}

/**
 * Applique les choix d'arbitrage (individuels ou groupés « Appliquer à tous ») sur le résultat de la fusion 3-voies.
 */
export function applyGranularConflictDecisions(params: {
  mergedSnapshot: SyncMergeSnapshot;
  conflicts: readonly GranularSyncConflictItem[];
  decisions: Record<string, SyncConflictResolutionChoice>;
}): { resolved: SyncMergeSnapshot; changedFromMerged: boolean } {
  if (!params.conflicts.length) {
    return { resolved: params.mergedSnapshot, changedFromMerged: false };
  }

  const elemMap = new Map<number, AgendaElement>();
  let maxId = 0;
  for (const el of params.mergedSnapshot.elements || []) {
    if (!el || el.isVirtualRecurrence || !(Number(el.id_element) >= 1)) continue;
    const id = Math.trunc(Number(el.id_element));
    if (id > maxId) maxId = id;
    elemMap.set(id, structuredClone(el));
  }
  const deletedSet = new Set<number>(
    (params.mergedSnapshot.deletedElementIds || [])
      .map((n) => Math.trunc(Number(n)))
      .filter((n) => Number.isFinite(n) && n >= 1)
  );

  const findExistingIdForConflict = (c: GranularSyncConflictItem): number | null => {
    if (c.elementUid) {
      for (const [id, el] of elemMap.entries()) {
        if (normalizeItemUid(el.uid) === c.elementUid) return id;
      }
    }
    if (typeof c.elementId === 'number' && Number.isFinite(c.elementId) && c.elementId >= 1) {
      return Math.trunc(c.elementId);
    }
    return null;
  };

  for (const conflict of params.conflicts) {
    const choice: SyncConflictResolutionChoice = params.decisions[conflict.conflictId] || 'keep_both';
    const targetId = findExistingIdForConflict(conflict);

    if (conflict.kind === 'both_modified_element') {
      const resolvedId =
        targetId ??
        Math.trunc(
          Number(conflict.remoteElement?.id_element || conflict.localElement?.id_element || ++maxId)
        );
      if (resolvedId > maxId) maxId = resolvedId;

      if (choice === 'keep_local' && conflict.localElement) {
        elemMap.set(resolvedId, {
          ...structuredClone(conflict.localElement),
          id_element: resolvedId,
          ...(conflict.elementUid ? { uid: conflict.elementUid } : {}),
        });
        deletedSet.delete(resolvedId);
      } else if (choice === 'keep_remote' && conflict.remoteElement) {
        elemMap.set(resolvedId, {
          ...structuredClone(conflict.remoteElement),
          id_element: resolvedId,
          ...(conflict.elementUid ? { uid: conflict.elementUid } : {}),
        });
        deletedSet.delete(resolvedId);
      } else if (choice === 'keep_both' && conflict.localElement && conflict.remoteElement) {
        elemMap.set(resolvedId, {
          ...structuredClone(conflict.remoteElement),
          id_element: resolvedId,
          ...(conflict.elementUid ? { uid: conflict.elementUid } : {}),
        });
        deletedSet.delete(resolvedId);
        const copyId = ++maxId;
        const baseTitle = (conflict.localElement.titre_element || 'Élément').trim();
        const copyTitle = baseTitle.endsWith('(copie locale)')
          ? baseTitle
          : `${baseTitle} (copie locale)`;
        elemMap.set(copyId, {
          ...structuredClone(conflict.localElement),
          id_element: copyId,
          uid: generatePermanentItemUid('el'),
          titre_element: copyTitle,
          updatedAt: new Date().toISOString(),
        });
      }
      continue;
    }

    if (conflict.kind === 'local_deleted_remote_modified_element') {
      const resolvedId = targetId ?? Math.trunc(Number(conflict.remoteElement?.id_element || 0));
      if (resolvedId < 1) continue;
      if (choice === 'keep_local') {
        elemMap.delete(resolvedId);
        deletedSet.add(resolvedId);
      } else if (conflict.remoteElement) {
        if (resolvedId > maxId) maxId = resolvedId;
        elemMap.set(resolvedId, {
          ...structuredClone(conflict.remoteElement),
          id_element: resolvedId,
        });
        deletedSet.delete(resolvedId);
      }
      continue;
    }

    if (conflict.kind === 'remote_deleted_local_modified_element') {
      const resolvedId = targetId ?? Math.trunc(Number(conflict.localElement?.id_element || 0));
      if (resolvedId < 1) continue;
      if (choice === 'keep_remote') {
        elemMap.delete(resolvedId);
        deletedSet.add(resolvedId);
      } else if (conflict.localElement) {
        if (resolvedId > maxId) maxId = resolvedId;
        elemMap.set(resolvedId, {
          ...structuredClone(conflict.localElement),
          id_element: resolvedId,
        });
        deletedSet.delete(resolvedId);
      }
      continue;
    }

    if (conflict.kind === 'parent_deleted_child_modified_element') {
      const pId = conflict.parentElementId ?? targetId ?? 0;
      if (pId < 1) continue;
      const shouldDeleteBranch =
        (conflict.parentDeletedOnSide === 'remote' && choice === 'keep_remote') ||
        (conflict.parentDeletedOnSide === 'local' && choice === 'keep_local');

      if (shouldDeleteBranch) {
        elemMap.delete(pId);
        deletedSet.add(pId);
        for (const chId of conflict.affectedChildIds || []) {
          elemMap.delete(chId);
          deletedSet.add(chId);
        }
      } else if (conflict.parentElementBackup) {
        if (pId > maxId) maxId = pId;
        elemMap.set(pId, {
          ...structuredClone(conflict.parentElementBackup),
          id_element: pId,
        });
        deletedSet.delete(pId);
        for (const chBackup of conflict.affectedChildrenBackups || []) {
          const chId = Math.trunc(Number(chBackup.id_element));
          if (chId < 1) continue;
          if (chId > maxId) maxId = chId;
          const existingCh = elemMap.get(chId);
          elemMap.set(chId, {
            ...structuredClone(existingCh || chBackup),
            id_element: chId,
            parentId: pId,
          });
          deletedSet.delete(chId);
        }
      }
    }
  }

  const sanitized = sanitizeAgendaRelationalIntegrity({
    parametres: params.mergedSnapshot.parametres,
    personnes: params.mergedSnapshot.personnes,
    elements: Array.from(elemMap.values()).sort((a, b) => a.id_element - b.id_element),
    refTables: params.mergedSnapshot.refTables,
  });

  const aliveIds = new Set<number>(sanitized.elements.map((e) => e.id_element));
  const finalDeletedElements = Array.from(deletedSet)
    .filter((id) => !aliveIds.has(id))
    .slice(-500);

  const resolved: SyncMergeSnapshot = {
    ...params.mergedSnapshot,
    parametres: params.mergedSnapshot.parametres,
    personnes: sanitized.personnes,
    elements: sanitized.elements,
    refTables: sanitized.refTables,
    ...(finalDeletedElements.length > 0 ? { deletedElementIds: finalDeletedElements } : { deletedElementIds: undefined }),
  };

  const beforeSig = JSON.stringify({
    elements: (params.mergedSnapshot.elements || []).map((e) => ({ ...e, updatedAt: undefined })),
    deleted: params.mergedSnapshot.deletedElementIds || [],
  });
  const afterSig = JSON.stringify({
    elements: (resolved.elements || []).map((e) => ({ ...e, updatedAt: undefined })),
    deleted: resolved.deletedElementIds || [],
  });

  return {
    resolved,
    changedFromMerged: beforeSig !== afterSig,
  };
}

/**
 * Préserve automatiquement tout acteur (`Personne`) ou entrée de table de référence (`Priorité`, `Statut`, `Catégorie`)
 * qui a été supprimé sur un appareil mais utilisé hors-ligne par un élément créé ou modifié sur l'autre appareil.
 */
export function collectOfflineUsedActorAndRefIds(params: {
  localElements: readonly AgendaElement[];
  baseElements?: readonly AgendaElement[];
}): {
  usedPersonIds: Set<number>;
  usedPrioriteIds: Set<string>;
  usedStatutIds: Set<string>;
  usedCategorieIds: Set<string>;
} {
  const usedPersonIds = new Set<number>();
  const usedPrioriteIds = new Set<string>();
  const usedStatutIds = new Set<string>();
  const usedCategorieIds = new Set<string>();

  const baseById = new Map<number, AgendaElement>();
  const baseByUid = new Map<string, AgendaElement>();
  for (const b of params.baseElements || []) {
    if (!b || b.isVirtualRecurrence || !(Number(b.id_element) >= 1)) continue;
    baseById.set(Math.trunc(Number(b.id_element)), b);
    const uid = normalizeItemUid(b.uid);
    if (uid) baseByUid.set(uid, b);
  }

  for (const el of params.localElements || []) {
    if (!el || el.isVirtualRecurrence || !(Number(el.id_element) >= 1)) continue;
    const id = Math.trunc(Number(el.id_element));
    const uid = normalizeItemUid(el.uid);
    const baseEl = uid ? baseByUid.get(uid) : baseById.get(id);
    if (baseEl && areElementsContentIdentical(baseEl, { ...el, id_element: baseEl.id_element })) {
      continue;
    }
    for (const fk of [
      el.id_responsable,
      el.id_demandeur,
      el.id_executant,
      el.id_fournisseur,
      el.id_sous_traitant,
    ]) {
      if (typeof fk === 'number' && Number.isFinite(fk) && fk >= 1) {
        usedPersonIds.add(Math.trunc(fk));
      }
    }
    if (el.prioriteId) usedPrioriteIds.add(el.prioriteId);
    if (el.statutId) usedStatutIds.add(el.statutId);
    for (const cId of getElementCategoryIds(el)) {
      if (cId) usedCategorieIds.add(cId);
    }
  }

  return { usedPersonIds, usedPrioriteIds, usedStatutIds, usedCategorieIds };
}

export function restoreDeletedRefItemsUsedOffline(
  mergedList: RefTableItem[],
  sourceCandidates: readonly RefTableItem[],
  requiredIds: ReadonlySet<string>
): { list: RefTableItem[]; restored: boolean } {
  if (requiredIds.size === 0) return { list: mergedList, restored: false };
  const existingIds = new Set(mergedList.map((it) => it.id));
  let restored = false;
  const next = [...mergedList];
  for (const reqId of requiredIds) {
    if (existingIds.has(reqId)) continue;
    const found = sourceCandidates.find((it) => it.id === reqId);
    if (found) {
      next.push({ ...found, ordre: next.length + 1 });
      existingIds.add(reqId);
      restored = true;
    }
  }
  return { list: next, restored };
}
