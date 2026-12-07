/**
 * @file src/domain/incrementalViewCache.ts
 * @description Proposition 13 — Moteur pur de mémorisation incrémentale des occurrences périodiques projetées
 * (par élément récurrent et par fenêtre temporelle), de l'index hiérarchique WBS (`ElementsHierarchyIndex`),
 * des tris personnalisés, ainsi que le classifieur d'éligibilité aux mises à jour chirurgicales d'une seule carte
 * et le découpage par tranches pour le rendu progressif des très grands agendas.
 *
 * Aucune dépendance au DOM : 100 % logique métier pure et testable sous Node.
 */

import {
  type AgendaElement,
  type AgendaReferenceTables,
  type BusinessDaysConfig,
  type SortRule,
  adjustToNextBusinessDay,
  extractCalendarParts,
  formatDateISO,
  getElementIntraDayKey,
  getRecurrenceExceptionParentId,
  getRecurrenceExceptionOriginDate,
  getNonWorkingDayIndices,
  parseIsoDateParts,
} from './datesAndIdentity.ts';
import {
  getEffectiveStatusSystemCode,
  getElementCategoryIds,
} from './referenceTablesAndSchema.ts';
import {
  generateTheoreticalOccurrenceSlots,
  isElementEffectivelyRecurring,
  resolveEffectiveRecurrenceSpec,
} from './recurrenceMath.ts';
import {
  type ElementsHierarchyIndex,
  createElementsHierarchyIndex,
} from './hierarchyAndSelection.ts';
import {
  DEFAULT_SORT_CONFIG,
  compareElementsByPeriodicityUnitAndFrequency,
  sortElements as domainSortElements,
} from './filtersSearchAndSort.ts';

export const PROGRESSIVE_RENDER_ROOT_THRESHOLD = 80;
export const INITIAL_PROGRESSIVE_CHUNK_SIZE = 60;
export const NEXT_PROGRESSIVE_CHUNK_SIZE = 60;

export interface ProgressiveChunkRange {
  start: number;
  end: number;
}

/**
 * Découpe une liste de nœuds racines en tranches déterministes lorsque la taille dépasse le seuil progressif.
 */
export function computeProgressiveRootSlices(
  totalRootCount: number,
  initialChunkSize: number = INITIAL_PROGRESSIVE_CHUNK_SIZE,
  nextChunkSize: number = NEXT_PROGRESSIVE_CHUNK_SIZE,
  threshold: number = PROGRESSIVE_RENDER_ROOT_THRESHOLD
): ProgressiveChunkRange[] {
  const total = Math.max(0, Math.trunc(Number(totalRootCount) || 0));
  if (total === 0) return [];
  const safeInitial = Math.max(1, Math.trunc(Number(initialChunkSize) || INITIAL_PROGRESSIVE_CHUNK_SIZE));
  const safeNext = Math.max(1, Math.trunc(Number(nextChunkSize) || NEXT_PROGRESSIVE_CHUNK_SIZE));
  const safeThreshold = Math.max(safeInitial, Math.trunc(Number(threshold) || PROGRESSIVE_RENDER_ROOT_THRESHOLD));

  if (total <= safeThreshold) {
    return [{ start: 0, end: total }];
  }

  const slices: ProgressiveChunkRange[] = [];
  const firstEnd = Math.min(total, safeInitial);
  slices.push({ start: 0, end: firstEnd });
  let cursor = firstEnd;
  while (cursor < total) {
    const nextEnd = Math.min(total, cursor + safeNext);
    slices.push({ start: cursor, end: nextEnd });
    cursor = nextEnd;
  }
  return slices;
}

export interface SurgicalPatchContext {
  sortConfig?: readonly SortRule[] | null;
  intraDayOrderMap?: Readonly<Record<string, number>> | null;
  refTables?: Partial<AgendaReferenceTables>;
  hideCompleted?: boolean;
  isFilterOrSearchActive?: boolean;
  elementsLengthChanged?: boolean;
  siblingElements?: readonly AgendaElement[] | null;
}

function serializeCategorySet(el: AgendaElement): string {
  return getElementCategoryIds(el).slice().sort().join(',');
}

function serializeRecurrenceIdentity(el: AgendaElement, refTables?: Partial<AgendaReferenceTables>): string {
  const spec = resolveEffectiveRecurrenceSpec(el, refTables);
  const dow = spec.daysOfWeek.join(',');
  const wom = spec.weeksOfMonth.join(',');
  const months = spec.months.join(',');
  const wdMap = Object.keys(spec.weekDaysMap)
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => `${k}:${(spec.weekDaysMap[Number(k) as 1 | 2 | 3 | 4 | 5] || []).join(',')}`)
    .join(';');
  return `${spec.unit}|${spec.frequency}|${spec.interval}|${dow}|${wom}|${wdMap}|${months}`;
}

/**
 * Détermine si la modification unitaire d'un élément (`prevElement -> nextElement`) peut être appliquée
 * par remplacement chirurgical direct de sa carte DOM sans re-trier ni reconstruire toute la vue.
 */
export function canApplySurgicalCardPatch(
  prevElement: AgendaElement | null | undefined,
  nextElement: AgendaElement | null | undefined,
  context: SurgicalPatchContext = {}
): boolean {
  if (!prevElement || !nextElement) return false;
  if (prevElement.isVirtualRecurrence || nextElement.isVirtualRecurrence) return false;
  if (prevElement.id_element <= 0 || prevElement.id_element !== nextElement.id_element) return false;
  if (context.elementsLengthChanged) return false;

  // Changement de parent hiérarchique -> re-construction de branche requise
  const prevParent =
    typeof prevElement.parentId === 'number' && prevElement.parentId > 0
      ? Math.trunc(prevElement.parentId)
      : 0;
  const nextParent =
    typeof nextElement.parentId === 'number' && nextElement.parentId > 0
      ? Math.trunc(nextElement.parentId)
      : 0;
  if (prevParent !== nextParent) return false;

  // Changement d'état corbeille / supprimé -> impacte la visibilité globale
  const prevStatus = getEffectiveStatusSystemCode(prevElement, context.refTables);
  const nextStatus = getEffectiveStatusSystemCode(nextElement, context.refTables);
  if (Boolean(prevElement.isTrash) !== Boolean(nextElement.isTrash)) return false;
  if (prevStatus === 'supprime' || nextStatus === 'supprime') return false;

  // Si un filtre / recherche actif est en cours et qu'un champ filtrable a changé, re-filtrage complet prudent
  if (context.isFilterOrSearchActive) {
    const onlySelectionChanged =
      prevElement.titre_element === nextElement.titre_element &&
      prevElement.date_prevue === nextElement.date_prevue &&
      prevStatus === nextStatus &&
      (prevElement.prioriteId || prevElement.priorite) ===
        (nextElement.prioriteId || nextElement.priorite) &&
      serializeCategorySet(prevElement) === serializeCategorySet(nextElement) &&
      (prevElement.desc || '') === (nextElement.desc || '') &&
      (prevElement.notes || '') === (nextElement.notes || '') &&
      (prevElement.id_responsable || 0) === (nextElement.id_responsable || 0) &&
      (prevElement.id_demandeur || 0) === (nextElement.id_demandeur || 0) &&
      (prevElement.id_executant || 0) === (nextElement.id_executant || 0) &&
      (prevElement.id_fournisseur || 0) === (nextElement.id_fournisseur || 0) &&
      (prevElement.id_sous_traitant || 0) === (nextElement.id_sous_traitant || 0);
    if (!onlySelectionChanged) return false;
  }

  // Si les éléments terminés sont masqués et que l'élément change d'état terminé, il entre/sort de la liste
  if (context.hideCompleted && (prevStatus === 'termine') !== (nextStatus === 'termine')) {
    return false;
  }

  // Le statut 'nouveau' est toujours épinglé en tête par le comparateur de tri
  if ((prevStatus === 'nouveau') !== (nextStatus === 'nouveau')) {
    return false;
  }

  // Changement de règle de récurrence ou de date sur un élément récurrent -> impacte les occurrences virtuelles projetées
  const prevRecSig = serializeRecurrenceIdentity(prevElement, context.refTables);
  const nextRecSig = serializeRecurrenceIdentity(nextElement, context.refTables);
  if (prevRecSig !== nextRecSig) return false;
  if (
    isElementEffectivelyRecurring(nextElement, context.refTables) &&
    (prevElement.date_prevue !== nextElement.date_prevue ||
      prevElement.titre_element !== nextElement.titre_element)
  ) {
    return false;
  }

  // Si la liste des éléments frères est fournie, vérifier l'invariance exacte de position dans la fratrie triée
  if (Array.isArray(context.siblingElements)) {
    if (context.siblingElements.length <= 1) {
      return true;
    }
    const activeSortRules =
      Array.isArray(context.sortConfig) && context.sortConfig.length > 0
        ? [...context.sortConfig]
        : [...DEFAULT_SORT_CONFIG];
    const orderMap = (context.intraDayOrderMap || {}) as Record<string, number>;
    const beforeList = context.siblingElements.map((el) =>
      !el.isVirtualRecurrence && el.id_element === prevElement.id_element ? prevElement : el
    );
    const afterList = context.siblingElements.map((el) =>
      !el.isVirtualRecurrence && el.id_element === nextElement.id_element ? nextElement : el
    );
    const sortedBefore = domainSortElements(
      beforeList,
      activeSortRules,
      orderMap,
      context.refTables as AgendaReferenceTables
    );
    const sortedAfter = domainSortElements(
      afterList,
      activeSortRules,
      orderMap,
      context.refTables as AgendaReferenceTables
    );
    const idxBefore = sortedBefore.findIndex(
      (el) => !el.isVirtualRecurrence && el.id_element === prevElement.id_element
    );
    const idxAfter = sortedAfter.findIndex(
      (el) => !el.isVirtualRecurrence && el.id_element === nextElement.id_element
    );
    return idxBefore !== -1 && idxBefore === idxAfter;
  }

  // Sans liste de fratrie (vérification unitaire autonome) : vérifier les critères de tri structurels ou explicites
  const structuralSortFields: ReadonlyArray<string> =
    Array.isArray(context.sortConfig) && context.sortConfig.length > 0
      ? context.sortConfig.map((r) => r.field)
      : ['date_prevue', 'ordre', 'priorite', 'categorie', 'titre_element'];

  for (const field of structuralSortFields) {
    switch (field) {
      case 'ordre': {
        const key = getElementIntraDayKey(nextElement);
        const mapped = context.intraDayOrderMap ? context.intraDayOrderMap[key] : undefined;
        const ordPrev = typeof mapped === 'number' ? mapped : prevElement.ordre;
        const ordNext = typeof mapped === 'number' ? mapped : nextElement.ordre;
        if (ordPrev !== ordNext) return false;
        break;
      }
      case 'date_prevue':
      case 'prochaine_occurrence':
        if ((prevElement.date_prevue || '') !== (nextElement.date_prevue || '')) return false;
        break;
      case 'priorite':
        if (
          (prevElement.prioriteId || '') !== (nextElement.prioriteId || '') ||
          (prevElement.priorite || '') !== (nextElement.priorite || '')
        ) {
          return false;
        }
        break;
      case 'statut':
        if (
          prevStatus !== nextStatus ||
          (prevElement.statutId || '') !== (nextElement.statutId || '') ||
          (prevElement.statut || '') !== (nextElement.statut || '')
        ) {
          return false;
        }
        break;
      case 'categorie':
        if (serializeCategorySet(prevElement) !== serializeCategorySet(nextElement)) return false;
        break;
      case 'titre_element':
        if ((prevElement.titre_element || '') !== (nextElement.titre_element || '')) return false;
        break;
      case 'desc':
        if ((prevElement.desc || '') !== (nextElement.desc || '')) return false;
        break;
      case 'notes':
        if ((prevElement.notes || '') !== (nextElement.notes || '')) return false;
        break;
      case 'duree_prevue':
        if ((prevElement.duree_prevue || 0) !== (nextElement.duree_prevue || 0)) return false;
        break;
      case 'periodicite_unite_frequence':
        if (
          compareElementsByPeriodicityUnitAndFrequency(
            prevElement,
            nextElement,
            context.refTables
          ) !== 0
        ) {
          return false;
        }
        break;
    }
  }

  return true;
}

export interface IncrementalProjectionCacheStats {
  recurrenceElementHits: number;
  recurrenceElementMisses: number;
  hierarchyHits: number;
  hierarchyMisses: number;
  sortHits: number;
  sortMisses: number;
}

interface CachedRecurringElementSeriesEntry {
  signature: string;
  occurrences: AgendaElement[];
}

function buildBusinessDaysSignature(config?: BusinessDaysConfig): string {
  if (!config || config.enabled === false) return 'off';
  const indices = Array.from(getNonWorkingDayIndices(config)).sort((a, b) => a - b);
  return `on:${indices.join(',')}`;
}

function buildRefTablesSignature(refTables?: Partial<AgendaReferenceTables>): string {
  if (!refTables) return 'default';
  const parts: string[] = [];
  for (const kind of ['priorites', 'statuts', 'categories'] as const) {
    const arr = refTables[kind];
    if (!Array.isArray(arr)) {
      parts.push(`${kind}:_`);
      continue;
    }
    parts.push(
      `${kind}:` +
        arr.map((it) => `${it.id}:${it.systemCode || ''}:${it.nom}:${it.ordre ?? ''}`).join(',')
    );
  }
  return parts.join('|');
}

function buildRefStatusSignature(refTables?: Partial<AgendaReferenceTables>): string {
  if (!refTables) return 'default';
  return Array.isArray(refTables.statuts)
    ? refTables.statuts.map((it) => `${it.id}:${it.systemCode || ''}:${it.nom}`).join(',')
    : '_';
}

/**
 * Cache incrémental pur sans état DOM :
 * 1. Mémorise les occurrences virtuelles générées **individuellement par élément récurrent** et par fenêtre `[startIso, endIso]`.
 * 2. Mémorise l'index hiérarchique WBS (`ElementsHierarchyIndex`) tant que la topologie `parentId` + statuts ne change pas.
 * 3. Mémorise les résultats de tri tant que les champs impactant l'ordre ne changent pas.
 */
export class IncrementalAgendaProjectionCache {
  private readonly recurrencePerElementWindowCache = new Map<string, CachedRecurringElementSeriesEntry>();
  private readonly maxRecurrenceCacheEntries: number;

  private lastHierarchyKey = '';
  private lastHierarchyIndex: ElementsHierarchyIndex | null = null;

  private readonly sortCache = new Map<string, AgendaElement[]>();
  private readonly maxSortCacheEntries: number;

  private recurrenceElementHits = 0;
  private recurrenceElementMisses = 0;
  private hierarchyHits = 0;
  private hierarchyMisses = 0;
  private sortHits = 0;
  private sortMisses = 0;

  constructor(options?: { maxRecurrenceCacheEntries?: number; maxSortCacheEntries?: number }) {
    this.maxRecurrenceCacheEntries = Math.max(64, options?.maxRecurrenceCacheEntries ?? 1024);
    this.maxSortCacheEntries = Math.max(8, options?.maxSortCacheEntries ?? 24);
  }

  getStats(): IncrementalProjectionCacheStats {
    return {
      recurrenceElementHits: this.recurrenceElementHits,
      recurrenceElementMisses: this.recurrenceElementMisses,
      hierarchyHits: this.hierarchyHits,
      hierarchyMisses: this.hierarchyMisses,
      sortHits: this.sortHits,
      sortMisses: this.sortMisses,
    };
  }

  clear(): void {
    this.recurrencePerElementWindowCache.clear();
    this.lastHierarchyKey = '';
    this.lastHierarchyIndex = null;
    this.sortCache.clear();
  }

  resetStats(): void {
    this.recurrenceElementHits = 0;
    this.recurrenceElementMisses = 0;
    this.hierarchyHits = 0;
    this.hierarchyMisses = 0;
    this.sortHits = 0;
    this.sortMisses = 0;
  }

  /**
   * Génère ou restitue incrémentalement les occurrences virtuelles de `[periodStart, periodEnd]`.
   * Si un seul élément d'un grand agenda est modifié, seuls ses créneaux sont recalculés ;
   * toutes les autres séries récurrentes sont restituées en O(1) depuis le cache.
   */
  getVirtualRecurrences(
    elements: AgendaElement[],
    periodStart: Date,
    periodEnd: Date,
    config?: BusinessDaysConfig,
    refTables?: Partial<AgendaReferenceTables>
  ): AgendaElement[] {
    if (!Array.isArray(elements) || elements.length === 0) return [];

    const startParts = extractCalendarParts(periodStart);
    const endParts = extractCalendarParts(periodEnd);
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const startIso = `${startParts.y}-${pad2(startParts.m + 1)}-${pad2(startParts.d)}`;
    const endIso = `${endParts.y}-${pad2(endParts.m + 1)}-${pad2(endParts.d)}`;
    if (endIso < startIso) return [];

    const configSig = buildBusinessDaysSignature(config);
    const refSig = buildRefStatusSignature(refTables);
    const nonWorkingSet = getNonWorkingDayIndices(config);

    // Pré-indexation O(N) des exceptions rattachées et des éléments actifs partageant le même titre
    const childrenByParentId = new Map<number, AgendaElement[]>();
    const activeDatesByTitle = new Map<
      string,
      Array<{ id: number; date: string; exceptionParentId: number }>
    >();
    const aliveRealIds = new Set<number>();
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

    const result: AgendaElement[] = [];

    for (const element of elements) {
      if (!element || element.isVirtualRecurrence || element.isTrash) continue;
      const stCode = getEffectiveStatusSystemCode(element, refTables);
      if (stCode === 'supprime' || stCode === 'termine') continue;

      const spec = resolveEffectiveRecurrenceSpec(element, refTables);
      if (spec.unit === 'aucune') continue;

      const d0Iso = String(element.date_prevue || '').trim();
      if (!parseIsoDateParts(d0Iso)) continue;

      const suppressedFullDates = new Set<string>();
      const occupiedSlots = new Set<string>();
      occupiedSlots.add(`${d0Iso}#1`);

      const linkedChildren = childrenByParentId.get(element.id_element);
      if (linkedChildren) {
        for (const t of linkedChildren) {
          if (t.id_element === element.id_element) continue;
          const isTrashed =
            Boolean(t.isTrash) || getEffectiveStatusSystemCode(t, refTables) === 'supprime';
          const originIso = getRecurrenceExceptionOriginDate(t);
          if (originIso) {
            if (
              typeof t.exception_occurrence_index === 'number' &&
              t.exception_occurrence_index >= 1
            ) {
              occupiedSlots.add(
                `${originIso}#${Math.trunc(t.exception_occurrence_index)}`
              );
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

      const sameTitleList = element.titre_element
        ? activeDatesByTitle.get(element.titre_element)
        : undefined;
      if (sameTitleList) {
        for (const sibling of sameTitleList) {
          if (sibling.id !== element.id_element && sibling.exceptionParentId !== element.id_element) {
            occupiedSlots.add(`${sibling.date}#1`);
          }
        }
      }

      const suppressedSig = Array.from(suppressedFullDates).sort().join(',');
      const occupiedSig = Array.from(occupiedSlots).sort().join(',');
      const visualFieldsSig = [
        element.titre_element || '',
        element.prioriteId || element.priorite || '',
        element.statutId || element.statut || '',
        serializeCategorySet(element),
        element.parentId ?? '',
        element.id_responsable ?? '',
        element.id_demandeur ?? '',
        element.id_executant ?? '',
        element.id_fournisseur ?? '',
        element.id_sous_traitant ?? '',
        element.duree_prevue ?? 0,
        element.duree_reelle ?? 0,
        element.desc || '',
        element.notes || '',
        element.medias ? element.medias.length : 0,
        element.updatedAt || '',
      ].join('\x1f');

      const cacheSlotKey = `${element.id_element}@${startIso}..${endIso}`;
      const fullElementSig = `${d0Iso}|${serializeRecurrenceIdentity(element, refTables)}|${configSig}|${refSig}|${suppressedSig}|${occupiedSig}|${visualFieldsSig}`;

      const cached = this.recurrencePerElementWindowCache.get(cacheSlotKey);
      if (cached && cached.signature === fullElementSig) {
        this.recurrenceElementHits++;
        for (const occ of cached.occurrences) {
          result.push(occ);
        }
        continue;
      }

      this.recurrenceElementMisses++;
      const generatedForElement: AgendaElement[] = [];
      const theoreticalSlots = generateTheoreticalOccurrenceSlots(
        element,
        startIso,
        endIso,
        refTables
      );
      let virtualSeq = 0;

      for (const slot of theoreticalSlots) {
        if (slot.theoreticalIso < d0Iso) continue;
        if (slot.theoreticalIso === d0Iso && slot.occurrenceIndex === 1) continue;
        if (suppressedFullDates.has(slot.theoreticalIso)) continue;
        if (occupiedSlots.has(`${slot.theoreticalIso}#${slot.occurrenceIndex}`)) continue;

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

        if (suppressedFullDates.has(adjustedIso)) continue;
        const adjustedSlotKey = `${adjustedIso}#${slot.occurrenceIndex}`;
        if (occupiedSlots.has(adjustedSlotKey)) continue;
        occupiedSlots.add(adjustedSlotKey);

        if (adjustedIso < startIso || adjustedIso > endIso) continue;

        virtualSeq++;
        generatedForElement.push({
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

      if (
        !this.recurrencePerElementWindowCache.has(cacheSlotKey) &&
        this.recurrencePerElementWindowCache.size >= this.maxRecurrenceCacheEntries
      ) {
        const oldestKey = this.recurrencePerElementWindowCache.keys().next().value;
        if (oldestKey !== undefined) {
          this.recurrencePerElementWindowCache.delete(oldestKey);
        }
      }
      this.recurrencePerElementWindowCache.set(cacheSlotKey, {
        signature: fullElementSig,
        occurrences: generatedForElement,
      });

      for (const occ of generatedForElement) {
        result.push(occ);
      }
    }

    return result;
  }

  /**
   * Restitue l'index hiérarchique WBS (`ElementsHierarchyIndex`) en O(1) tant que la topologie
   * parent/sous-élément et les statuts d'éléments n'ont pas changé.
   */
  getHierarchyIndex(
    elements: AgendaElement[],
    refTables?: Partial<AgendaReferenceTables>,
    options?: { includeTrashedInTotal?: boolean }
  ): ElementsHierarchyIndex {
    const includeTrashed = Boolean(options?.includeTrashedInTotal);
    const statusSig = Array.isArray(refTables?.statuts)
      ? refTables!.statuts.map((s) => `${s.id}:${s.systemCode || ''}:${s.nom}`).join(',')
      : '_';

    // Attention : `byId.get(id)` doit toujours pointer sur l'objet `AgendaElement` à jour (ex. titre modifié)
    const parts: string[] = [includeTrashed ? 'T1' : 'T0', statusSig];
    if (Array.isArray(elements)) {
      for (const el of elements) {
        if (!el || el.isVirtualRecurrence || !(el.id_element > 0)) continue;
        parts.push(
          `${el.id_element}:${el.parentId ?? ''}:${el.statutId || ''}:${el.statut || ''}:${el.isTrash ? 1 : 0}`
        );
      }
    }
    const topoKey = parts.join('|');

    if (this.lastHierarchyIndex && this.lastHierarchyKey === topoKey) {
      this.hierarchyHits++;
      // Rafraîchir les références d'objets dans `byId` en O(N) léger sans recalculer les clôtures transitives d'arborescence
      if (Array.isArray(elements)) {
        for (const el of elements) {
          if (el && !el.isVirtualRecurrence && el.id_element > 0) {
            this.lastHierarchyIndex.byId.set(el.id_element, el);
          }
        }
      }
      return this.lastHierarchyIndex;
    }

    this.hierarchyMisses++;
    const computed = createElementsHierarchyIndex(elements || [], refTables, {
      includeTrashedInTotal: includeTrashed,
    });
    this.lastHierarchyKey = topoKey;
    this.lastHierarchyIndex = computed;
    return computed;
  }

  /**
   * Mémorise le résultat de `sortElements` pour éviter les tris redondants multiples dans un même cycle d'affichage.
   */
  getSortedElements(
    elements: AgendaElement[],
    customConfig?: SortRule[] | null,
    intraDayOrderMap?: Record<string, number>,
    refTables?: AgendaReferenceTables
  ): AgendaElement[] {
    if (!Array.isArray(elements) || elements.length <= 1) {
      return Array.isArray(elements) ? [...elements] : [];
    }

    const activeConfig =
      Array.isArray(customConfig) && customConfig.length > 0 ? customConfig : DEFAULT_SORT_CONFIG;
    const configSig = activeConfig.map((r) => `${r.field}:${r.direction}`).join(',');
    const refSig = buildRefTablesSignature(refTables);

    const elemParts: string[] = new Array(elements.length);
    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      if (!el) {
        elemParts[i] = '_';
        continue;
      }
      const key = getElementIntraDayKey(el);
      const altOccKey = el.isVirtualRecurrence
        ? `occ:${el.parent_element_id || Math.abs(el.id_element)}:${el.date_prevue || ''}`
        : '';
      const mappedOrd =
        intraDayOrderMap && typeof intraDayOrderMap[key] === 'number'
          ? intraDayOrderMap[key]
          : altOccKey && intraDayOrderMap && typeof intraDayOrderMap[altOccKey] === 'number'
            ? intraDayOrderMap[altOccKey]
            : '';
      const rawEl = el as unknown as Record<string, unknown>;
      const recDaysSig = Array.isArray(el.recurrence_days_of_week)
        ? el.recurrence_days_of_week.join(',')
        : '';
      const recWeeksSig = Array.isArray(el.recurrence_weeks_of_month)
        ? el.recurrence_weeks_of_month.join(',')
        : '';
      const recMonthsSig = Array.isArray(el.recurrence_months)
        ? el.recurrence_months.join(',')
        : '';
      const recMapSig =
        el.recurrence_week_days_map && typeof el.recurrence_week_days_map === 'object'
          ? Object.keys(el.recurrence_week_days_map)
              .sort()
              .map((k) => `${k}=${(el.recurrence_week_days_map?.[k] || []).join(',')}`)
              .join(';')
          : '';
      elemParts[i] =
        `${key}:${mappedOrd}:${el.ordre ?? ''}:${el.date_prevue || ''}:${el.prioriteId || el.priorite || ''}:` +
        `${el.statutId || el.statut || ''}:${el.isTrash ? 1 : 0}:` +
        `${el.recursif ?? ''}:${el.recurrence_unit || ''}:${el.recurrence_frequency ?? ''}:${el.recurrence_interval ?? ''}:` +
        `${recDaysSig}:${recWeeksSig}:${recMonthsSig}:${recMapSig}:${rawEl.periode ?? ''}:${rawEl.periodiciteId ?? ''}:` +
        `${serializeCategorySet(el)}:${el.titre_element || ''}:${el.duree_prevue ?? 0}:` +
        `${(el.desc || '').length}:${(el.desc || '').slice(0, 64)}:${(el.notes || '').length}:${(el.notes || '').slice(0, 64)}`;
    }

    const fullSortKey = `${configSig}||${refSig}||${elemParts.join('\x1e')}`;
    const cached = this.sortCache.get(fullSortKey);
    if (cached && cached.length === elements.length) {
      // S'assurer de retourner les instances d'objets exactes passées par l'appelant dans l'ordre mis en cache
      const byIntraKey = new Map<string, AgendaElement>();
      for (const item of elements) {
        if (item) byIntraKey.set(getElementIntraDayKey(item), item);
      }
      const remapped: AgendaElement[] = [];
      let allMatched = true;
      for (const c of cached) {
        const cur = byIntraKey.get(getElementIntraDayKey(c));
        if (!cur) {
          allMatched = false;
          break;
        }
        remapped.push(cur);
      }
      if (allMatched && remapped.length === cached.length) {
        this.sortHits++;
        return remapped;
      }
    }

    this.sortMisses++;
    const sorted = domainSortElements(elements, activeConfig, intraDayOrderMap, refTables);
    if (!this.sortCache.has(fullSortKey) && this.sortCache.size >= this.maxSortCacheEntries) {
      const firstKey = this.sortCache.keys().next().value;
      if (firstKey !== undefined) {
        this.sortCache.delete(firstKey);
      }
    }
    this.sortCache.set(fullSortKey, [...sorted]);
    return sorted;
  }
}

export const defaultIncrementalProjectionCache = new IncrementalAgendaProjectionCache();
