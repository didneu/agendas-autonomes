import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isElementCritique,
  getPriorityColor,
  getDailyElementDisplayColor,
  toggleElementCompleteWithRecurrence,
  generateVirtualRecurrences,
  filterElements,
  filterAndSearchElements,
  filterElementsForYear,
  sortElements,
  deduplicateElements,
  DEFAULT_SORT_CONFIG,
  TABLE_DEFAULT_COLUMNS,
  serializeTableToStandardCsv,
  parseUniversalCsv,
  integrateElementsLogic,
  moveElementToDate,
  deleteElementsFromList,
  mergeAgendaStateForRemoteSync,
  stampAgendaItemsUpdatedAt,
  normalizeMediaList,
  transferElementsBetweenAgendas,
  reorderElementListByVisibleOrder,
  dissociateVirtualOccurrence,
  shouldUpdateDateOnElementDrop,
  APP_VERSION,
  createDefaultReferenceTables,
  ensureReferenceTablesForElements,
  deleteReferenceTableItemWithReassignment,
  canAssignParentElement,
  buildHierarchicalElementList,
  getSubElementCounts,
  getSubElementCompletionRatio,
  getElementTreeNodeKind,
  simulateElementParentSelection,
  getElementTreeTitleColor,
  formatElementTitleWithSubElementCount,
  buildNestedElementTree,
  computeHierarchyHoverZone,
  reparentAndReorderElementHierarchy,
  collectVisibleSelectableElementIdsFromTree,
  applyGlobalSelectAllToggle,
  computeSelectAllCheckboxState,
  resolveHideCompletedFromShowCheckbox,
  resolveHideRecurrencesFromShowCheckbox,
  parseSavedShowOccurrences,
  computeTouchTooltipPosition,
  buildParentPickerTree,
  duplicateElementsWithCascade,
  getActiveDescendantIds,
  hasActiveDescendants,
  validateParentHierarchyTransition,
  reopenAncestorsForActiveElements,
  computeCalendarDaysDelta,
  addCalendarDaysToIso,
  shiftElementDescendantsDates,
  shiftBulkMovedElementsDescendantsDates,
  collectActiveLeafElementKeysFromTree,
  countActiveLeafElementsInTree,
  filterActiveLeafElements,
  collectTreeBranchAccordionKeys,
  formatDisplayedLeafElementsBadge,
  countGlobalHeaderElements,
  formatGlobalHeaderElementsBadge,
  DEFAULT_DND_NESTING_ENABLED,
  MULTI_CRITERIA_GROUP_KEYS,
  createEmptyMultiCriteriaFilter,
  buildMultiCriteriaGroups,
  isMultiCriteriaFilterActive,
  toggleMultiCriteriaGroupAll,
  toggleMultiCriteriaOption,
  filterElementsByMultiCriteria,
  formatMultiCriteriaSummary,
  buildExpandedElementSearchCorpus,
  HEADER_ZONE_IDS,
  LOCKED_HEADER_RIGHT_ITEM_ID,
  DEFAULT_HEADER_LAYOUT,
  ALL_HEADER_ITEM_IDS,
  cloneDefaultHeaderLayout,
  normalizeHeaderLayout,
  serializeHeaderLayoutParam,
  parseHeaderLayoutParam,
  moveHeaderItemInLayout,
  COLLAPSIBLE_HEADER_ROW_IDS,
  DEFAULT_HEADER_ROWS_VISIBILITY,
  cloneDefaultHeaderRowsVisibility,
  isLegacyDefaultHeaderLayout,
  isPreviousAllVisibleRowsDefault,
  upgradeHeaderRowsVisibilityForLayout,
  toggleHeaderRowVisibility,
  setAllHeaderRowsVisibility,
  countVisibleCollapsibleHeaderRows,
  serializeHeaderRowsVisibilityParam,
  parseHeaderRowsVisibilityParam,
  resolveSyncIndicatorState,
  getElementCategoryIds,
  normalizeDuplicateTitleKey,
  findDuplicateElementTitleKeys,
  filterDuplicateElements,
  normalizeCustomSortConfig,
  isDefaultSortConfig,
  serializeCustomSortConfigParam,
  parseCustomSortConfigParam,
  isRefTableCustomOrdered,
  reorderRefTableItems,
  resetRefTableOrderToAlphabetical,
  resetAllRefTablesOrderToAlphabetical,
  MIN_ELEMENT_FRAME_HEIGHT,
  MAX_ELEMENT_FRAME_HEIGHT,
  DEFAULT_ELEMENT_FRAME_HEIGHT,
  normalizeElementFrameHeight,
  stepElementFrameHeight,
  getElementFrameHeightMetrics,
  getElementFrameHeightLabel,
  VIEW_FONT_FAMILY_OPTIONS,
  STANDARD_SYSTEM_FONT_CANDIDATES,
  DEFAULT_VIEW_FONT_FAMILY,
  MIN_VIEW_FONT_SIZE,
  MAX_VIEW_FONT_SIZE,
  DEFAULT_VIEW_FONT_SIZE,
  sanitizeSystemFontFamilyName,
  encodeSystemFontFamilyKey,
  normalizeViewFontFamily,
  getViewFontFamilyCss,
  getViewFontFamilyLabel,
  normalizeViewFontSize,
  stepViewFontSize,
  expandRegexContextualBranchElements,
  computeAgendaLeafStatusBreakdown,
  formatAgendaLeafStatusBreakdown,
  orderElementCategoryIdsByRefTable,
  DEFAULT_ELEMENT_COLOR_CRITERION,
  ALL_ELEMENT_COLOR_CRITERIA,
  normalizeElementColorCriterion,
  getElementColorCriterionLabel,
  ensureReadableElementTextColor,
  buildMultiColorStripeGradient,
  resolveElementCriterionColorMeta,
  HEADER_ROW_CHOICE_LABELS,
  formatHeaderRowChoiceLabel,
  ensureValidPersonnesList,
  deletePersonneWithReassignment,
  sanitizeAgendaRelationalIntegrity,
  HEADER_SMARTPHONE_MAX_WIDTH_PX,
  resolveHeaderViewportAlignmentMode,
  getPrioritySortWeight,
  compareElementsByRefTableCriterion,
  compareElementsByCategoriesCriterion,
  isSafeMediaUrl,
  normalizeHexColor,
  isPersistentErrorNotification,
  createElementsHierarchyIndex,
  AgendaElement,
  Personne,
  Parametres,
} from '../logic.ts';
import { ZipLocalSync } from '../zipLocalSync.ts';

const mockElements: AgendaElement[] = [
  {
    id_element: 1,
    titre_element: 'Préparer le rapport financier annuel',
    date_prevue: '2026-11-05', // en retard si today = 2026-11-07
    priorite: 'Urgent',
    statut: 'Active',
    selection: false,
    duree_prevue: 120,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  },
  {
    id_element: 2,
    titre_element: 'Audit de sécurité des serveurs',
    date_prevue: '2026-11-07', // aujourd'hui
    priorite: 'Super Critique',
    statut: 'Active',
    selection: true,
    duree_prevue: 180,
    duree_reelle: 45,
    id_responsable: 2,
    recursif: false,
  },
  {
    id_element: 3,
    titre_element: 'Mise à jour documentaire ISO',
    date_prevue: '2026-11-15', // futur
    priorite: 'Important',
    statut: 'Active',
    recurrence_unit: 'mois',
    selection: false,
    duree_prevue: 60,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
  },
  {
    id_element: 4,
    titre_element: 'Commande des fournitures de bureau',
    date_prevue: '2026-11-01',
    priorite: 'Normale',
    statut: 'Terminé',
    recurrence_unit: 'semaine',
    selection: false,
    duree_prevue: 30,
    duree_reelle: 25,
    id_responsable: 3,
    recursif: true,
  },
  {
    id_element: 5,
    titre_element: 'Ancienne élément archivée',
    date_prevue: '2026-10-20',
    priorite: 'Normale',
    statut: 'Supprimé',
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  },
];


test('v1.6.2.6 Section 5: Unlimited recursive subElements (parentId), cycle guard, cascade duplicate & cascade agenda transfer', () => {
  const tree: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, titre_element: 'Projet Racine', parentId: null, statut: 'Active' },
    { ...mockElements[0], id_element: 2, titre_element: 'Lot N+1', parentId: 1, statut: 'Active' },
    { ...mockElements[0], id_element: 3, titre_element: 'Sous-lot N+2', parentId: 2, statut: 'Active' },
    { ...mockElements[0], id_element: 4, titre_element: 'Action N+3', parentId: 3, statut: 'Active' },
  ];

  // Cycle guard blocks self and any descendant at depth N+k
  assert.equal(canAssignParentElement(tree, 1, 1), false);
  assert.equal(canAssignParentElement(tree, 1, 4), false);
  assert.equal(canAssignParentElement(tree, 2, 3), false);
  assert.equal(canAssignParentElement(tree, 4, 1), true);

  // Hierarchical rendering computes depth 0..3 and hides subtree when collapsed
  const fullFlat = buildHierarchicalElementList(tree, tree, new Set());
  assert.deepEqual(
    fullFlat.map((n) => ({ id: n.element.id_element, depth: n.depth, directKids: n.childCount })),
    [
      { id: 1, depth: 0, directKids: 1 },
      { id: 2, depth: 1, directKids: 1 },
      { id: 3, depth: 2, directKids: 1 },
      { id: 4, depth: 3, directKids: 0 },
    ]
  );
  const collapsedRoot = buildHierarchicalElementList(tree, tree, new Set([1]));
  assert.deepEqual(collapsedRoot.map((n) => n.element.id_element), [1]);

  // Cascade duplication clones entire 4-level tree with remapped parentId links
  const dup = duplicateElementsWithCascade(tree, [1]);
  assert.equal(dup.clonedCount, 4);
  assert.equal(dup.elements.length, 8);
  const clonedRoot = dup.elements.find((t) => t.id_element === 5)!;
  const clonedL1 = dup.elements.find((t) => t.id_element === 6)!;
  const clonedL2 = dup.elements.find((t) => t.id_element === 7)!;
  const clonedL3 = dup.elements.find((t) => t.id_element === 8)!;
  assert.equal(clonedRoot.parentId, null);
  assert.equal(clonedL1.parentId, clonedRoot.id_element);
  assert.equal(clonedL2.parentId, clonedL1.id_element);
  assert.equal(clonedL3.parentId, clonedL2.id_element);

  // Cascade transfer to another agenda copies entire hierarchy with remapped parentIds
  const transfer = transferElementsBetweenAgendas({
    sourceAgendaId: 'travail',
    sourceElements: tree,
    sourcePeople: [{ id_personne: 1, type_acteur: 2, prenom: 'Alice', role: 'Responsable' }],
    selectedElementIds: [1],
    targetAgendas: {
      cible: {
        personnes: [],
        elements: [{ ...mockElements[1], id_element: 10, titre_element: 'Existante', parentId: null }],
      },
    },
    targetAgendaIds: ['cible'],
    mode: 'copy',
  });
  assert.equal(transfer.transferredCount, 4);
  const targetElements = transfer.updatedTargets.cible.elements;
  assert.equal(targetElements.length, 5);
  const tRoot = targetElements.find((t) => t.titre_element === 'Projet Racine')!;
  const tL1 = targetElements.find((t) => t.titre_element === 'Lot N+1')!;
  const tL2 = targetElements.find((t) => t.titre_element === 'Sous-lot N+2')!;
  const tL3 = targetElements.find((t) => t.titre_element === 'Action N+3')!;
  assert.equal(tRoot.parentId, null);
  assert.equal(tL1.parentId, tRoot.id_element);
  assert.equal(tL2.parentId, tL1.id_element);
  assert.equal(tL3.parentId, tL2.id_element);
});

test('v1.6.2.6 Section 6: Recursive hierarchical integrity locks block complete/trash/permanent on parent while ANY deep N+k descendant is active', () => {
  const refs = createDefaultReferenceTables();

  // Parent (#1) -> Completed Child N+1 (#2) -> Completed Grandchild N+2 (#3) -> ACTIVE Great-Grandchild N+3 (#4)
  const deepTree: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, titre_element: 'Parent Racine', parentId: null, statut: 'Active', statutId: 'stat_active' },
    { ...mockElements[0], id_element: 2, titre_element: 'Enfant N+1 Terminé', parentId: 1, statut: 'Terminé', statutId: 'stat_termine' },
    { ...mockElements[0], id_element: 3, titre_element: 'Petit-enfant N+2 Corbeille', parentId: 2, statut: 'Supprimé', statutId: 'stat_supprime' },
    { ...mockElements[0], id_element: 4, titre_element: 'Arrière-petit-enfant N+3 Actif', parentId: 3, statut: 'En attente', statutId: 'stat_en_attente' },
  ];

  // Even though N+1 is Terminé and N+2 is Supprimé, N+3 is still active -> #1, #2, and #3 all have an active descendant!
  assert.deepEqual(getActiveDescendantIds(deepTree, [1], refs), [4]);
  assert.equal(hasActiveDescendants(deepTree, 1, refs), true);
  assert.equal(hasActiveDescendants(deepTree, 2, refs), true);
  assert.equal(hasActiveDescendants(deepTree, 4, refs), false);

  // Validation helper rejects complete, trash, and permanent on Parent #1
  assert.equal(validateParentHierarchyTransition(deepTree, [1], 'complete', refs).allowed, false);
  assert.equal(validateParentHierarchyTransition(deepTree, [1], 'trash', refs).allowed, false);
  assert.equal(validateParentHierarchyTransition(deepTree, [1], 'permanent', refs).allowed, false);

  // 1) toggleElementCompleteWithRecurrence MUST block completing Parent #1
  const blockedComplete = toggleElementCompleteWithRecurrence(deepTree, 1, undefined, refs);
  assert.equal(blockedComplete.ok, false);
  assert.equal(blockedComplete.blockedByActiveDescendants, true);
  assert.ok(blockedComplete.message && blockedComplete.message.length > 10);
  assert.equal(blockedComplete.elements.find((t) => t.id_element === 1)?.statut, 'Active');

  // 2) deleteElementsFromList ('trash') MUST block trashing Parent #1
  const blockedTrash = deleteElementsFromList(deepTree, [1], 'trash', refs);
  assert.equal(blockedTrash.ok, false);
  assert.deepEqual(blockedTrash.blockedParentIds, [1]);
  assert.deepEqual(blockedTrash.activeDescendantIds, [4]);
  assert.equal(blockedTrash.elements.find((t) => t.id_element === 1)?.statut, 'Active');

  // 3) deleteElementsFromList ('permanent') MUST block permanently deleting Parent #1
  const blockedPerm = deleteElementsFromList(deepTree, [1], 'permanent', refs);
  assert.equal(blockedPerm.ok, false);
  assert.equal(blockedPerm.elements.length, 4);

  // Now complete N+3 (#4) -> entire descendant tree (#2 Terminé, #3 Supprimé, #4 Terminé) is closed!
  const stepCompleteLeaf = toggleElementCompleteWithRecurrence(deepTree, 4, undefined, refs);
  assert.equal(stepCompleteLeaf.ok, true);
  assert.equal(stepCompleteLeaf.blockedByActiveDescendants, undefined);
  assert.equal(hasActiveDescendants(stepCompleteLeaf.elements, 1, refs), false);

  // Parent #1 can now be marked completed!
  const parentCompleted = toggleElementCompleteWithRecurrence(stepCompleteLeaf.elements, 1, undefined, refs);
  assert.equal(parentCompleted.ok, true);
  assert.equal(parentCompleted.blockedByActiveDescendants, undefined);
  assert.equal(parentCompleted.elements.find((t) => t.id_element === 1)?.statut, 'Terminé');

  // Parent #1 can now be trashed in cascade (moves #1, #2, #4 to Supprimé; #3 was already Supprimé)
  const parentTrashed = deleteElementsFromList(parentCompleted.elements, [1], 'trash', refs);
  assert.equal(parentTrashed.ok, true);
  assert.equal(parentTrashed.elements.every((t) => t.statut === 'Supprimé'), true);

  // Parent #1 can now be permanently deleted in cascade (removes all 4 nodes)
  const parentPermDeleted = deleteElementsFromList(parentTrashed.elements, [1], 'permanent', refs);
  assert.equal(parentPermDeleted.ok, true);
  assert.equal(parentPermDeleted.affectedCount, 4);
  assert.equal(parentPermDeleted.elements.length, 0);
});

test("Prompt 02 Section 1: dynamic active subElement counter (Titre de l'élément (X)) updates on add, complete/uncomplete, and delete", () => {
  const refs = createDefaultReferenceTables();
  const baseElement = (id: number, titre: string, parentId: number | null, statut = 'Active', statutId = 'stat_active'): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-16',
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut,
    statutId,
    parentId,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  // Standalone element without subElements -> no parentheses
  let elements: AgendaElement[] = [
    baseElement(1, 'Préparer la réunion', null),
    baseElement(10, 'Élément autonome simple', null),
  ];
  const standaloneCounts = getSubElementCounts(elements, 10, refs);
  assert.deepEqual(standaloneCounts, { totalSubElements: 0, activeSubElements: 0 });
  assert.equal(
    formatElementTitleWithSubElementCount('Élément autonome simple', standaloneCounts.totalSubElements, standaloneCounts.activeSubElements),
    'Élément autonome simple'
  );

  // 1. Add 3 active subElements -> "Préparer la réunion (3)"
  elements = [
    ...elements,
    baseElement(2, 'Rédiger ordre du jour', 1),
    baseElement(3, 'Réserver salle', 1),
    baseElement(4, 'Envoyer invitations', 1),
  ];
  let c1 = getSubElementCounts(elements, 1, refs);
  assert.deepEqual(c1, { totalSubElements: 3, activeSubElements: 3 });
  assert.equal(formatElementTitleWithSubElementCount('Préparer la réunion', c1.totalSubElements, c1.activeSubElements), 'Préparer la réunion (3)');

  // Virtual occurrence of Parent #1 also displays "Préparer la réunion (3)"
  const virtualParent: AgendaElement = {
    ...elements[0],
    id_element: -10001,
    parent_element_id: 1,
    date_prevue: '2026-11-23',
    isVirtualRecurrence: true,
  };
  const cv = getSubElementCounts(elements, virtualParent, refs);
  assert.deepEqual(cv, { totalSubElements: 3, activeSubElements: 3 });

  // 2. Delete (trash) 1 subElement (#4) -> "Préparer la réunion (2)"
  const afterTrash = deleteElementsFromList(elements, [4], 'trash', refs);
  assert.equal(afterTrash.ok, true);
  elements = afterTrash.elements;
  c1 = getSubElementCounts(elements, 1, refs);
  assert.deepEqual(c1, { totalSubElements: 2, activeSubElements: 2 });
  assert.equal(formatElementTitleWithSubElementCount('Préparer la réunion', c1.totalSubElements, c1.activeSubElements), 'Préparer la réunion (2)');

  // 3. Complete subElement #2 -> "Préparer la réunion (1)", then complete #3 -> "Préparer la réunion (0)"
  elements = toggleElementCompleteWithRecurrence(elements, 2, undefined, refs).elements;
  c1 = getSubElementCounts(elements, 1, refs);
  assert.deepEqual(c1, { totalSubElements: 2, activeSubElements: 1 });
  assert.equal(formatElementTitleWithSubElementCount('Préparer la réunion', c1.totalSubElements, c1.activeSubElements), 'Préparer la réunion (1)');

  elements = toggleElementCompleteWithRecurrence(elements, 3, undefined, refs).elements;
  c1 = getSubElementCounts(elements, 1, refs);
  assert.deepEqual(c1, { totalSubElements: 2, activeSubElements: 0 });
  assert.equal(formatElementTitleWithSubElementCount('Préparer la réunion', c1.totalSubElements, c1.activeSubElements), 'Préparer la réunion (0)');

  // 4. Reactivate (uncheck) subElement #3 -> back to "Préparer la réunion (1)"
  elements = toggleElementCompleteWithRecurrence(elements, 3, undefined, refs).elements;
  c1 = getSubElementCounts(elements, 1, refs);
  assert.deepEqual(c1, { totalSubElements: 2, activeSubElements: 1 });
  assert.equal(formatElementTitleWithSubElementCount('Préparer la réunion', c1.totalSubElements, c1.activeSubElements), 'Préparer la réunion (1)');
});

test('Prompt 02 Section 2: buildNestedElementTree strictly nests subElements inside parent containers and never at root level', () => {
  const refs = createDefaultReferenceTables();
  const mk = (id: number, titre: string, date: string, parentId: number | null, statut = 'Active', statutId = 'stat_active'): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: date,
    priorite: 'Important',
    prioriteId: 'prio_important',
    statut,
    statutId,
    parentId,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  const allElements: AgendaElement[] = [
    mk(1, 'Préparer la réunion', '2026-11-16', null),
    mk(2, 'Ordre du jour', '2026-11-16', 1),
    mk(3, 'Valider les points financiers', '2026-11-17', 2), // N+2 nested subElement on next day
    mk(4, 'Envoyer compte-rendu', '2026-11-16', 1, 'Terminé', 'stat_termine'),
    mk(5, 'Appeler le client', '2026-11-16', null),
  ];

  // List mode (even if filterElements with hideCompleted=true only returned active elements 1, 2, 3, 5):
  const activeFiltered = filterElements(allElements, 'toutes', '2026-11-16', true, null, null, refs);
  const listTree = buildNestedElementTree(activeFiltered, allElements, refs);

  // Root level MUST contain ONLY root elements (#1 and #5), NEVER #2, #3, or #4
  assert.deepEqual(listTree.map((n) => n.element.id_element), [1, 5]);
  assert.equal(listTree.every((n) => !n.element.parentId), true);
  // Leaf subElements of #1 displayed in listTree (hideCompleted=false): #3 (active leaf under container #2) + #4 (completed leaf displayed) -> (2)!
  assert.equal(listTree[0].formattedTitle, 'Préparer la réunion (2)');
  assert.equal(listTree[1].formattedTitle, 'Appeler le client');
  // And when completed elements are hidden (hideCompleted=true), #4 is hidden so #1 displays (1):
  const listTreeHiddenDone = buildNestedElementTree(activeFiltered, allElements, refs, { hideCompleted: true });
  assert.equal(listTreeHiddenDone[0].formattedTitle, 'Préparer la réunion (1)');

  // Inside #1: children are #2 (which itself has child #3 -> "Ordre du jour (1)") and #4 (Terminé)
  assert.deepEqual(listTree[0].children.map((c) => c.element.id_element), [2, 4]);
  assert.equal(listTree[0].children[0].formattedTitle, 'Ordre du jour (1)');
  assert.deepEqual(listTree[0].children[0].children.map((gc) => gc.element.id_element), [3]);
  assert.equal(listTree[0].children[0].children[0].formattedTitle, 'Valider les points financiers');

  // Search/Daily filter matching ONLY nested subElement #3 on 2026-11-17:
  // In List/Daily mode (includeAncestorShellsForVisibleSubElements: true), #1 wraps #2 -> #3 at root level
  const dailyTreeNov17 = buildNestedElementTree([allElements[2]], allElements, refs, {
    includeAncestorShellsForVisibleSubElements: true,
  });
  assert.deepEqual(dailyTreeNov17.map((n) => n.element.id_element), [1]);
  assert.equal(dailyTreeNov17[0].isFilterContextShell, true);
  assert.equal(dailyTreeNov17[0].children[0].children[0].element.id_element, 3);

  // In Monthly/Weekly calendar cell mode for 2026-11-17 (includeAncestorShellsForVisibleSubElements: false):
  // SubElement #3 MUST NOT appear as an independent top-level chip in the 2026-11-17 cell!
  const calCellNov17 = buildNestedElementTree([allElements[2]], allElements, refs, {
    includeAncestorShellsForVisibleSubElements: false,
  });
  assert.equal(calCellNov17.length, 0);

  // Meanwhile in the 2026-11-16 cell (where Parent #1 is scheduled), Parent #1 embeds #2, #3, and #4!
  const calCellNov16 = buildNestedElementTree(
    allElements.filter((t) => t.date_prevue === '2026-11-16'),
    allElements,
    refs,
    { includeAncestorShellsForVisibleSubElements: false }
  );
  assert.deepEqual(calCellNov16.map((n) => n.element.id_element), [1, 5]);
  assert.equal(calCellNov16[0].formattedTitle, 'Préparer la réunion (2)');
  assert.deepEqual(calCellNov16[0].children.map((c) => c.element.id_element), [2, 4]);
});

test('Prompt 03 Section 1: global Select All selects ONLY currently visible elements (view + filters + accordion) and uncheck clears entire DB', () => {
  const refs = createDefaultReferenceTables();
  const mk = (id: number, titre: string, date: string, catId: string | null, parentId: number | null = null, sel = false): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: date,
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut: 'Active',
    statutId: 'stat_active',
    categorieId: catId,
    parentId,
    selection: sel,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  let dbElements: AgendaElement[] = [
    mk(1, 'Élément Travail Jour 1', '2026-11-16', 'cat_travail', null, true), // hidden when filtering cat_projet!
    mk(2, 'Parent Projet Jour 1', '2026-11-16', 'cat_projet', null, false),
    mk(3, 'Sous-élément Projet', '2026-11-16', 'cat_projet', 2, false),
    mk(4, 'Élément Projet Autre Mois', '2026-12-20', 'cat_projet', null, false),
  ];

  // Filter active: cat_projet AND Daily View on 2026-11-16 -> only #2 (and #3 in DB, collapsed by default)
  const dayCandidates = dbElements.filter((t) => t.date_prevue === '2026-11-16');
  const filtered = filterElements(dayCandidates, 'toutes', '2026-11-16', true, null, 'cat_projet', refs);
  const matchedIds = new Set(filtered.map((t) => t.id_element));
  const tree = buildNestedElementTree(filtered, dbElements, refs, { hideCompleted: true });

  // Collapsed state: only root #2 is visible on screen (#3 is collapsed, #1 is filtered out, #4 is on another date)
  const visibleCollapsed = collectVisibleSelectableElementIdsFromTree(tree, matchedIds, new Set());
  assert.deepEqual(visibleCollapsed, [2]);

  // Checking Select All selects ONLY #2 (clears hidden #1, leaves #3 & #4 unselected)
  dbElements = applyGlobalSelectAllToggle(dbElements, true, visibleCollapsed);
  assert.deepEqual(
    dbElements.filter((t) => t.selection).map((t) => t.id_element),
    [2]
  );
  assert.deepEqual(computeSelectAllCheckboxState(dbElements, visibleCollapsed), {
    checked: true,
    indeterminate: false,
  });

  // Expand #2's accordion -> now #2 and #3 are both visible on screen; checkbox becomes indeterminate (1 of 2 selected)
  const expandedSet = new Set(['real:2']);
  const visibleExpanded = collectVisibleSelectableElementIdsFromTree(tree, matchedIds, expandedSet);
  assert.deepEqual(visibleExpanded, [2, 3]);
  assert.deepEqual(computeSelectAllCheckboxState(dbElements, visibleExpanded), {
    checked: false,
    indeterminate: true,
  });

  // Check Select All while expanded -> selects #2 and #3 ONLY (#1 and #4 remain unselected)
  dbElements = applyGlobalSelectAllToggle(dbElements, true, visibleExpanded);
  assert.deepEqual(
    dbElements.filter((t) => t.selection).map((t) => t.id_element),
    [2, 3]
  );

  // Suppose hidden element #4 also got selected earlier; unchecking Select All MUST deselect ALL elements in the entire DB
  dbElements[3] = { ...dbElements[3], selection: true };
  dbElements = applyGlobalSelectAllToggle(dbElements, false, visibleExpanded);
  assert.equal(dbElements.some((t) => t.selection), false);
  assert.deepEqual(computeSelectAllCheckboxState(dbElements, visibleExpanded), {
    checked: false,
    indeterminate: false,
  });
});

test('Prompt 03 Sections 2 & 3: explicit show checkboxes invert completed & periodic occurrence visibility', () => {
  const refs = createDefaultReferenceTables();
  // Section 2: Checked = completed elements displayed (hideCompleted=false); Unchecked = completed elements hidden (hideCompleted=true)
  assert.equal(resolveHideCompletedFromShowCheckbox(true), false);
  assert.equal(resolveHideCompletedFromShowCheckbox(false), true);

  // Section 3: Checked = periodic occurrences displayed (hideRecurrences=false); Unchecked = hidden (hideRecurrences=true)
  assert.equal(resolveHideRecurrencesFromShowCheckbox(true), false);
  assert.equal(resolveHideRecurrencesFromShowCheckbox(false), true);
  assert.equal(parseSavedShowOccurrences('1', null), true);
  assert.equal(parseSavedShowOccurrences('0', null), false);
  assert.equal(parseSavedShowOccurrences(null, '1'), false); // migrates legacy hide='1' -> show=false
  assert.equal(parseSavedShowOccurrences(null, '0'), true);  // migrates legacy hide='0' -> show=true

  const elements: AgendaElement[] = [
    {
      id_element: 1,
      titre_element: 'Parent actif',
      date_prevue: '2026-11-16',
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Active',
      statutId: 'stat_active',
      parentId: null,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 2,
      titre_element: 'Sous-élément terminée',
      date_prevue: '2026-11-16',
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Terminé',
      statutId: 'stat_termine',
      parentId: 1,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 3,
      titre_element: 'Élément racine terminée',
      date_prevue: '2026-11-16',
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Terminé',
      statutId: 'stat_termine',
      parentId: null,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
  ];

  // Unchecked (showCompleted = false -> hideCompleted = true): both root #3 and subElement #2 are hidden, while #1 keeps "(0)"
  const hideComp = resolveHideCompletedFromShowCheckbox(false);
  const filteredWhenUnchecked = filterElements(elements, 'toutes', '2026-11-16', hideComp, null, null, refs);
  const treeWhenUnchecked = buildNestedElementTree(filteredWhenUnchecked, elements, refs, { hideCompleted: hideComp });
  assert.deepEqual(treeWhenUnchecked.map((n) => n.element.id_element), [1]);
  assert.equal(treeWhenUnchecked[0].formattedTitle, 'Parent actif (0)');
  assert.equal(treeWhenUnchecked[0].children.length, 0);

  // Checked (showCompleted = true -> hideCompleted = false): both root #3 and subElement #2 are displayed!
  const showComp = resolveHideCompletedFromShowCheckbox(true);
  const filteredWhenChecked = filterElements(elements, 'toutes', '2026-11-16', showComp, null, null, refs);
  const treeWhenChecked = buildNestedElementTree(filteredWhenChecked, elements, refs, { hideCompleted: showComp });
  assert.deepEqual(treeWhenChecked.map((n) => n.element.id_element), [1, 3]);
  assert.deepEqual(treeWhenChecked[0].children.map((c) => c.element.id_element), [2]);
});

test('Prompt 03 Section 4: computeTouchTooltipPosition keeps tooltips inside viewport and clear of finger contact point', () => {
  // 1. Mid-screen touch on smartphone (390x844): places tooltip well above finger (>= 44px clearance)
  const mid = computeTouchTooltipPosition({
    contactX: 195,
    contactY: 420,
    targetRect: { top: 405, left: 160, right: 230, bottom: 435 },
    tooltipWidth: 200,
    tooltipHeight: 34,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(mid.placement, 'above');
  assert.ok(mid.top + 34 <= 405 - 44, 'Tooltip bottom must clear finger above target');
  assert.ok(mid.left >= 10 && mid.left + 200 <= 380);

  // 2. Top-right header button touch on smartphone (x=340, y=28): no room above -> shifts to left of finger!
  const topHeaderRight = computeTouchTooltipPosition({
    contactX: 340,
    contactY: 28,
    targetRect: { top: 12, left: 320, right: 360, bottom: 44 },
    tooltipWidth: 190,
    tooltipHeight: 32,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(topHeaderRight.placement, 'left');
  assert.ok(topHeaderRight.left + 190 <= 340 - 48, 'Tooltip right edge must stay left of finger');
  assert.ok(topHeaderRight.top >= 10);

  // 3. Top-center narrow touch with wide tooltip: falls back cleanly below finger pad without viewport clipping
  const topCenterWide = computeTouchTooltipPosition({
    contactX: 195,
    contactY: 24,
    targetRect: { top: 10, left: 140, right: 250, bottom: 42 },
    tooltipWidth: 260,
    tooltipHeight: 40,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(topCenterWide.placement, 'below-offset');
  assert.ok(topCenterWide.top >= 42 + 68, 'Tooltip top must sit well below finger contact zone');
  assert.ok(topCenterWide.left >= 10 && topCenterWide.left + 260 <= 380);
});

test('Prompt 03 Section 5: buildParentPickerTree builds hierarchical tree without IDs, excludes cycles, and follows active sort config', () => {
  const refs = createDefaultReferenceTables();
  const mk = (id: number, titre: string, date: string, prio: string, prioId: string, parentId: number | null = null): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: date,
    priorite: prio,
    prioriteId: prioId,
    statut: 'Active',
    statutId: 'stat_active',
    parentId,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  const elements: AgendaElement[] = [
    mk(10, 'Zêta Projet', '2026-11-20', 'Normale', 'prio_normale', null),
    mk(20, 'Alpha Projet', '2026-11-18', 'Super Critique', 'prio_super_critique', null),
    mk(21, 'Sous-étape B', '2026-11-19', 'Normale', 'prio_normale', 20),
    mk(22, 'Sous-étape A', '2026-11-18', 'Urgent', 'prio_urgent', 20),
    mk(23, 'Sous-sous-étape', '2026-11-18', 'Normale', 'prio_normale', 22),
  ];

  // Sort by title ascending
  const sortByTitleAsc = (arr: AgendaElement[]) =>
    sortElements(arr, [{ field: 'titre_element', direction: 'asc' }]);

  const treeAsc = buildParentPickerTree(elements, null, { sortFn: sortByTitleAsc, refTables: refs });
  assert.deepEqual(treeAsc.map((n) => n.id), [20, 10]); // Alpha Projet before Zêta Projet
  // Labels must NOT contain #ID, and must reflect leaf-only active subElement counter (#21 leaf + #23 leaf = 2)
  assert.equal(treeAsc[0].label, 'Alpha Projet (2)');
  assert.equal(treeAsc[1].label, 'Zêta Projet');
  assert.equal(treeAsc.some((n) => n.label.includes('#')), false);
  // Children of Alpha Projet (#20) are also sorted by title ascending: Sous-étape A (#22) before Sous-étape B (#21)
  assert.deepEqual(treeAsc[0].children.map((c) => c.id), [22, 21]);
  assert.equal(treeAsc[0].children[0].label, 'Sous-étape A (1)');
  assert.deepEqual(treeAsc[0].children[0].children.map((gc) => gc.id), [23]);
  assert.equal(treeAsc[0].children[0].children[0].label, 'Sous-sous-étape');

  // Dynamic sort change: sort by title DESCENDING -> Zêta Projet first, and Sous-étape B before Sous-étape A!
  const sortByTitleDesc = (arr: AgendaElement[]) =>
    sortElements(arr, [{ field: 'titre_element', direction: 'desc' }]);
  const treeDesc = buildParentPickerTree(elements, null, { sortFn: sortByTitleDesc, refTables: refs });
  assert.deepEqual(treeDesc.map((n) => n.id), [10, 20]);
  assert.deepEqual(treeDesc[1].children.map((c) => c.id), [21, 22]);

  // Cycle protection: when editing element #22 ("Sous-étape A"), #22 and its descendant #23 are excluded from tree!
  const treeEditing22 = buildParentPickerTree(elements, 22, { sortFn: sortByTitleAsc, refTables: refs });
  assert.deepEqual(treeEditing22[0].children.map((c) => c.id), [21]);
});

test('Prompt 04 Section 2: subElement counters and completion ratios count ONLY terminal leaf subElements (excluding intermediate parent containers)', () => {
  const refs = createDefaultReferenceTables();
  const mk = (
    id: number,
    titre: string,
    parentId: number | null,
    statut = 'Active',
    statutId = 'stat_active',
    isTrash = false
  ): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-16',
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut,
    statutId,
    parentId,
    isTrash,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  // Exact concrete example from Prompt 04 Section 2:
  // Élément A (#1) -> Sous-élément A1 (#2, leaf) + Sous-élément A2 (#3, container) -> A2.1 (#4, leaf) + A2.2 (#5, leaf)
  const elements: AgendaElement[] = [
    mk(1, 'Élément A', null),
    mk(2, 'Sous-élément A1', 1),
    mk(3, 'Sous-élément A2', 1),
    mk(4, 'Sous-élément A2.1', 3),
    mk(5, 'Sous-élément A2.2', 3),
  ];

  const countsA = getSubElementCounts(elements, 1, refs);
  assert.equal(countsA.totalSubElements, 3, 'Élément A must count 3 leaf subElements (A1, A2.1, A2.2), NOT 4');
  assert.equal(countsA.activeSubElements, 3);

  const countsA2 = getSubElementCounts(elements, 3, refs);
  assert.equal(countsA2.totalSubElements, 2);
  assert.equal(countsA2.activeSubElements, 2);

  const countsA1 = getSubElementCounts(elements, 2, refs);
  assert.equal(countsA1.totalSubElements, 0);
  assert.equal(countsA1.activeSubElements, 0);

  // Tree titles & picker labels must also show (3) for Élément A and (2) for A2
  const tree = buildNestedElementTree(elements, elements, refs);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].formattedTitle, 'Élément A (3)');
  assert.equal(tree[0].totalSubElementCount, 3);
  assert.equal(tree[0].activeSubElementCount, 3);
  assert.equal(tree[0].children[0].formattedTitle, 'Sous-élément A1');
  assert.equal(tree[0].children[1].formattedTitle, 'Sous-élément A2 (2)');

  const flatRows = buildHierarchicalElementList(elements, elements);
  assert.equal(flatRows[0].totalDescendantCount, 3);

  // Completion ratio X / Y when A1 (#2) and A2.1 (#4) are completed (even if container A2 is still Active):
  // Numerator X = 2 completed leaves, Denominator Y = 3 total leaves -> 2 / 3 (67%), active = 1!
  elements[1] = mk(2, 'Sous-élément A1', 1, 'Terminé', 'stat_termine');
  elements[3] = mk(4, 'Sous-élément A2.1', 3, 'Terminé', 'stat_termine');

  const ratioA = getSubElementCompletionRatio(elements, 1, refs);
  assert.deepEqual(ratioA, {
    completedLeafSubElements: 2,
    activeLeafSubElements: 1,
    totalLeafSubElements: 3,
    percent: 67,
  });

  // Lorsque les éléments terminés sont masquées (hideCompleted: true), seule la feuille active (#5) est comptée -> (1)
  const treeHiddenCompleted = buildNestedElementTree(
    elements.filter((t) => t.statut !== 'Terminé'),
    elements,
    refs,
    { hideCompleted: true }
  );
  assert.equal(treeHiddenCompleted[0].formattedTitle, 'Élément A (1)');
  assert.equal(treeHiddenCompleted[0].displayedSubElementCount, 1);
  assert.equal(treeHiddenCompleted[0].children[0].formattedTitle, 'Sous-élément A2 (1)');

  // Lorsque les éléments terminés sont affichées (hideCompleted: false), les feuilles terminées (#2, #4) sont comptées avec l'active (#5) -> (3)
  const treeAfterComplete = buildNestedElementTree(elements, elements, refs, { hideCompleted: false });
  assert.equal(treeAfterComplete[0].formattedTitle, 'Élément A (3)');
  assert.equal(treeAfterComplete[0].displayedSubElementCount, 3);
  const childA2AfterComplete = treeAfterComplete[0].children.find((c) => c.element.id_element === 3)!;
  assert.equal(childA2AfterComplete.formattedTitle, 'Sous-élément A2 (2)');
  assert.deepEqual(treeAfterComplete[0].children.map((c) => c.element.id_element), [3, 2]);

  // If A2.1 & A2.2 are both trashed, A2 has 0 eligible children so A2 itself becomes a leaf of Élément A!
  const withTrashedGrandkids: AgendaElement[] = [
    mk(1, 'Élément A', null),
    mk(2, 'Sous-élément A1', 1),
    mk(3, 'Sous-élément A2', 1),
    mk(4, 'Sous-élément A2.1', 3, 'Supprimé', 'stat_supprime', true),
    mk(5, 'Sous-élément A2.2', 3, 'Supprimé', 'stat_supprime', true),
  ];
  assert.deepEqual(getSubElementCounts(withTrashedGrandkids, 1, refs), {
    totalSubElements: 2,
    activeSubElements: 2,
  });
});

test('Prompt 04 Section 1: hierarchical Drag & Drop moves subElements (with subtree) to another parent or to root, updates counters, and prevents cycles', () => {
  const refs = createDefaultReferenceTables();
  const mk = (id: number, titre: string, parentId: number | null, ordre: number): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-16',
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut: 'Active',
    statutId: 'stat_active',
    parentId,
    ordre,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  // 1. Hover zone geometry check
  assert.equal(computeHierarchyHoverZone({ clientY: 105, rowTop: 100, rowHeight: 40, allowInside: true }), 'before');
  assert.equal(computeHierarchyHoverZone({ clientY: 120, rowTop: 100, rowHeight: 40, allowInside: true }), 'inside');
  assert.equal(computeHierarchyHoverZone({ clientY: 136, rowTop: 100, rowHeight: 40, allowInside: true }), 'after');
  // When expanded subElements sit directly below the header, bottom of header stays 'inside'
  assert.equal(
    computeHierarchyHoverZone({
      clientY: 136,
      rowTop: 100,
      rowHeight: 40,
      allowInside: true,
      hasExpandedSubElementsBelow: true,
    }),
    'inside'
  );

  // Initial hierarchy:
  // Élément A (#1) -> A1 (#2, leaf), A2 (#3, container) -> A2.1 (#4, leaf), A2.2 (#5, leaf)
  // Élément B (#6, independent root element)
  let elements: AgendaElement[] = [
    mk(1, 'Élément A', null, 1),
    mk(2, 'Sous-élément A1', 1, 2),
    mk(3, 'Sous-élément A2', 1, 3),
    mk(4, 'Sous-élément A2.1', 3, 4),
    mk(5, 'Sous-élément A2.2', 3, 5),
    mk(6, 'Élément B', null, 6),
  ];

  // 2. Move A2 (#3, with its subtree #4 & #5) INSIDE Élément B (#6)
  const moveInsideB = reparentAndReorderElementHierarchy(elements, 3, 'inside', 6);
  assert.equal(moveInsideB.ok, true);
  assert.equal(moveInsideB.previousParentId, 1);
  assert.equal(moveInsideB.newParentId, 6);
  elements = moveInsideB.elements;

  assert.equal(elements.find((t) => t.id_element === 3)?.parentId, 6);
  // Subtree of A2 is preserved intact!
  assert.equal(elements.find((t) => t.id_element === 4)?.parentId, 3);
  assert.equal(elements.find((t) => t.id_element === 5)?.parentId, 3);
  // Counters recalculated immediately: Élément A drops from 3 -> 1, Élément B rises from 0 -> 2!
  assert.equal(getSubElementCounts(elements, 1, refs).totalSubElements, 1);
  assert.equal(getSubElementCounts(elements, 6, refs).totalSubElements, 2);

  // 3. Cycle prevention: attempting to drop Élément B (#6) inside its own direct child A2 (#3) or grandchild A2.2 (#5) MUST fail!
  const invalidDirectCycle = reparentAndReorderElementHierarchy(elements, 6, 'inside', 3);
  assert.equal(invalidDirectCycle.ok, false);
  assert.equal(invalidDirectCycle.reason, 'cycle_detected');
  assert.equal(invalidDirectCycle.elements.find((t) => t.id_element === 6)?.parentId, null);

  const invalidIndirectCycle = reparentAndReorderElementHierarchy(elements, 6, 'inside', 5);
  assert.equal(invalidIndirectCycle.ok, false);
  assert.equal(invalidIndirectCycle.reason, 'cycle_detected');
  // Even 'before' or 'after' a grandchild (#5, whose parentId is #3) would assign parentId = #3 to #6 -> MUST also fail!
  const invalidSiblingOfDescendant = reparentAndReorderElementHierarchy(elements, 6, 'after', 5);
  assert.equal(invalidSiblingOfDescendant.ok, false);
  assert.equal(invalidSiblingOfDescendant.reason, 'cycle_detected');

  // 4. Move A2 (#3) to ROOT level (mode = 'root') -> parentId becomes null, Élément B counter drops to 0, A2 keeps (2)
  const moveToRoot = reparentAndReorderElementHierarchy(elements, 3, 'root', null, { rootInsertPosition: 'end' });
  assert.equal(moveToRoot.ok, true);
  assert.equal(moveToRoot.previousParentId, 6);
  assert.equal(moveToRoot.newParentId, null);
  elements = moveToRoot.elements;

  assert.equal(elements.find((t) => t.id_element === 3)?.parentId, null);
  assert.equal(getSubElementCounts(elements, 6, refs).totalSubElements, 0);
  assert.equal(getSubElementCounts(elements, 3, refs).totalSubElements, 2);

  // 5. Detaching leaf A1 (#2, child of #1) to root by dropping 'before' root Élément B (#6)
  const detachViaBeforeRoot = reparentAndReorderElementHierarchy(elements, 2, 'before', 6);
  assert.equal(detachViaBeforeRoot.ok, true);
  assert.equal(detachViaBeforeRoot.previousParentId, 1);
  assert.equal(detachViaBeforeRoot.newParentId, null);
  elements = detachViaBeforeRoot.elements;
  assert.equal(elements.find((t) => t.id_element === 2)?.parentId, null);
  assert.equal(getSubElementCounts(elements, 1, refs).totalSubElements, 0);
});

test('Prompt 05 Section 1: branch vs leaf element classification updates dynamically on add, delete, drag-and-drop, and parent picker selection', () => {
  const refs = createDefaultReferenceTables();
  const mk = (
    id: number,
    titre: string,
    parentId: number | null,
    statut: AgendaElement['statut'] = 'Active',
    statutId: string = 'stat_active',
    isTrash: boolean = false
  ): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-20',
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut,
    statutId,
    parentId,
    isTrash,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  // Initial hierarchy:
  // #1 Élément A (branch) -> #2 Sous-élément A1 (leaf), #3 Sous-élément A2 (branch) -> #4 A2.1 (leaf), #5 A2.2 (leaf)
  // #6 Élément B (root leaf)
  let elements: AgendaElement[] = [
    mk(1, 'Élément A', null),
    mk(2, 'Sous-élément A1', 1),
    mk(3, 'Sous-élément A2', 1),
    mk(4, 'Sous-élément A2.1', 3),
    mk(5, 'Sous-élément A2.2', 3),
    mk(6, 'Élément B', null),
  ];

  // 1. Direct classification via getElementTreeNodeKind & buildNestedElementTree & buildHierarchicalElementList
  assert.equal(getElementTreeNodeKind(elements, 1, refs), 'branch');
  assert.equal(getElementTreeNodeKind(elements, 2, refs), 'leaf');
  assert.equal(getElementTreeNodeKind(elements, 3, refs), 'branch');
  assert.equal(getElementTreeNodeKind(elements, 4, refs), 'leaf');
  assert.equal(getElementTreeNodeKind(elements, 5, refs), 'leaf');
  assert.equal(getElementTreeNodeKind(elements, 6, refs), 'leaf');

  const tree = buildNestedElementTree(elements, elements, refs);
  assert.equal(tree.length, 2);
  assert.equal(tree[0].nodeKind, 'branch');
  assert.equal(tree[0].isBranch, true);
  assert.equal(tree[0].isLeaf, false);
  assert.equal(tree[0].children[0].nodeKind, 'leaf');
  assert.equal(tree[0].children[0].isLeaf, true);
  assert.equal(tree[0].children[1].nodeKind, 'branch');
  assert.equal(tree[0].children[1].isBranch, true);
  assert.equal(tree[0].children[1].children[0].nodeKind, 'leaf');
  assert.equal(tree[1].nodeKind, 'leaf');
  assert.equal(tree[1].isLeaf, true);

  const flat = buildHierarchicalElementList(elements, elements);
  assert.equal(flat.find((r) => r.element.id_element === 1)?.nodeKind, 'branch');
  assert.equal(flat.find((r) => r.element.id_element === 2)?.nodeKind, 'leaf');
  assert.equal(flat.find((r) => r.element.id_element === 3)?.nodeKind, 'branch');
  assert.equal(flat.find((r) => r.element.id_element === 6)?.nodeKind, 'leaf');

  // 2. Parent picker live simulation (selecting leaf Élément B #6 while creating a new element or editing a element)
  const pickerDefault = buildParentPickerTree(elements, null, { refTables: refs });
  assert.equal(pickerDefault.find((n) => n.id === 1)?.nodeKind, 'branch');
  assert.equal(pickerDefault.find((n) => n.id === 6)?.nodeKind, 'leaf');

  const pickerCreateUnderB = buildParentPickerTree(elements, null, {
    refTables: refs,
    pendingParentId: 6,
  });
  const nodeBWhenSelected = pickerCreateUnderB.find((n) => n.id === 6);
  assert.equal(nodeBWhenSelected?.nodeKind, 'branch');
  assert.equal(nodeBWhenSelected?.isBranch, true);
  assert.equal(nodeBWhenSelected?.label, 'Élément B (1)');

  // 3. Dynamic transition on Drag & Drop: move A2 (#3) inside Élément B (#6), then detach A1 (#2) to root
  elements = reparentAndReorderElementHierarchy(elements, 3, 'inside', 6).elements;
  assert.equal(getElementTreeNodeKind(elements, 6, refs), 'branch');
  assert.equal(getElementTreeNodeKind(elements, 1, refs), 'branch'); // still has A1 (#2)

  // Selecting parent=null while editing A1 (#2) in the form immediately previews Élément A (#1) becoming a leaf!
  const simulatedDetachA1 = simulateElementParentSelection(elements, 2, null);
  assert.equal(getElementTreeNodeKind(simulatedDetachA1, 1, refs), 'leaf');
  const pickerDetachA1 = buildParentPickerTree(elements, 2, {
    refTables: refs,
    pendingParentId: null,
  });
  assert.equal(pickerDetachA1.find((n) => n.id === 1)?.nodeKind, 'leaf');
  assert.equal(pickerDetachA1.find((n) => n.id === 1)?.label, 'Élément A');

  // Apply actual DnD detach of A1 (#2) to root -> Élément A (#1) becomes a leaf
  elements = reparentAndReorderElementHierarchy(elements, 2, 'root', null).elements;
  assert.equal(getElementTreeNodeKind(elements, 1, refs), 'leaf');

  // 4. Dynamic transition on trashing subElements -> parent reverts from branch to leaf
  elements = elements.map((t) =>
    t.id_element === 4 || t.id_element === 5
      ? { ...t, statut: 'Supprimé', statutId: 'stat_supprime', isTrash: true }
      : t
  );
  // A2 (#3) has all its children in trash -> A2 becomes a leaf of Élément B (#6), while Élément B remains a branch (containing leaf A2)
  assert.equal(getElementTreeNodeKind(elements, 3, refs), 'leaf');
  assert.equal(getElementTreeNodeKind(elements, 6, refs), 'branch');

  // Trash A2 (#3) as well -> Élément B (#6) now has 0 active/eligible subElements and becomes a leaf!
  elements = elements.map((t) =>
    t.id_element === 3 ? { ...t, statut: 'Supprimé', statutId: 'stat_supprime', isTrash: true } : t
  );
  assert.equal(getElementTreeNodeKind(elements, 6, refs), 'leaf');

  // 5. Contrast color helper differentiates default Normale branch vs leaf in both dark & light themes while preserving priority/status colors
  const normalElement = mk(10, 'Normale', null);
  assert.notEqual(
    getElementTreeTitleColor(normalElement, '2026-11-16', true, 'branch', refs),
    getElementTreeTitleColor(normalElement, '2026-11-16', true, 'leaf', refs)
  );
  assert.notEqual(
    getElementTreeTitleColor(normalElement, '2026-11-16', false, 'branch', refs),
    getElementTreeTitleColor(normalElement, '2026-11-16', false, 'leaf', refs)
  );
  const nouveauElement = mk(11, 'Nouveau', null, 'Nouveau', 'stat_nouveau');
  assert.equal(getElementTreeTitleColor(nouveauElement, '2026-11-16', true, 'branch', refs), '#fde047');
  assert.equal(getElementTreeTitleColor(nouveauElement, '2026-11-16', false, 'leaf', refs), '#b45309');
});

test('Prompt 06 Section 1: buildNestedElementTree masks empty branches and keeps only matching leaves plus direct ancestors when filter or search is active', () => {
  const refs = createDefaultReferenceTables();
  const mk = (
    id: number,
    titre: string,
    parentId: number | null,
    catId = 'cat_travail',
    statut = 'Active',
    statutId = 'stat_active'
  ): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-16',
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut,
    statutId,
    categorieId: catId,
    parentId,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  const allElements: AgendaElement[] = [
    // Branche 1 : contient une seule feuille correspondante profondément imbriquée (#4)
    mk(1, 'Projet Alpha', null),
    mk(2, 'Sous-branche Design', 1),
    mk(3, 'Feuille Maquette', 2), // ne correspond pas
    mk(4, 'Feuille Facture Client', 2, 'cat_projet'), // correspond !
    mk(5, 'Sous-branche Logistique', 1), // aucune feuille correspondante -> doit être masquée
    mk(6, 'Feuille Transport', 5), // ne correspond pas
    // Branche 2 : aucune feuille correspondante, même si le titre du parent (#7) contient le mot-clé !
    mk(7, 'Facture Projet Beta', null),
    mk(8, 'Feuille Réunion Beta', 7), // ne correspond pas
    // Branche 3 : racine feuille sans enfant qui correspond directement
    mk(9, 'Facture Fournisseur', null, 'cat_projet'),
    // Branche 4 : racine feuille qui ne correspond pas
    mk(10, 'Note diverse', null),
  ];

  // 1. Recherche textuelle sur "Facture" -> #4, #7, #9 matchent le texte, mais #7 est une branche sans feuille matchante !
  const searchMatches = allElements.filter((t) => t.titre_element.toLowerCase().includes('facture'));
  const filteredTree = buildNestedElementTree(searchMatches, allElements, refs, {
    isFilterOrSearchActive: true,
    includeAncestorShellsForVisibleSubElements: true,
  });

  // Seules Branche 1 (#1) et Feuille #9 doivent rester au niveau racine (#7 et #10 sont masquées)
  assert.deepEqual(filteredTree.map((n) => n.element.id_element), [1, 9]);
  // Dans Branche 1 (#1) : seule Sous-branche Design (#2) est conservée (Sous-branche Logistique #5 est masquée)
  assert.deepEqual(filteredTree[0].children.map((c) => c.element.id_element), [2]);
  // Dans Sous-branche Design (#2) : seule Feuille Facture Client (#4) est conservée (#3 Maquette est masquée)
  assert.deepEqual(filteredTree[0].children[0].children.map((gc) => gc.element.id_element), [4]);

  // 2. Filtre par catégorie 'cat_projet' -> feuilles #4 et #9
  const catFiltered = filterElements(allElements, 'toutes', '2026-11-16', true, null, 'cat_projet', refs);
  const catTree = buildNestedElementTree(catFiltered, allElements, refs, {
    isFilterOrSearchActive: true,
    hideCompleted: true,
  });
  assert.deepEqual(catTree.map((n) => n.element.id_element), [1, 9]);
  assert.deepEqual(catTree[0].children.map((c) => c.element.id_element), [2]);
  assert.deepEqual(catTree[0].children[0].children.map((gc) => gc.element.id_element), [4]);

  // 3. Sans filtre ni recherche actif (isFilterOrSearchActive: false), toutes les branches restent visibles normalement
  const unfilteredTree = buildNestedElementTree(allElements, allElements, refs, {
    isFilterOrSearchActive: false,
  });
  assert.deepEqual(unfilteredTree.map((n) => n.element.id_element), [1, 7, 9, 10]);
  assert.deepEqual(unfilteredTree[0].children.map((c) => c.element.id_element), [2, 5]);
});

test('Prompt 08 Section 1: view header counters count ONLY displayed active leaf elements and exclude branches, completed, and filtered-out elements', () => {
  const refs = createDefaultReferenceTables();
  const mk = (
    id: number,
    titre: string,
    date: string,
    parentId: number | null = null,
    statut = 'Active',
    statutId = 'stat_active',
    catId: string | null = null
  ): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: date,
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut,
    statutId,
    categorieId: catId,
    parentId,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  const allElements: AgendaElement[] = [
    mk(1, 'Projet Alpha', '2026-11-17', null), // branche racine
    mk(2, 'Sous-branche Backend', '2026-11-17', 1), // sous-branche
    mk(3, 'API Auth', '2026-11-18', 2, 'Active', 'stat_active', 'cat_projet'), // feuille active #1
    mk(4, 'Tests Unitaires', '2026-11-19', 2, 'Active', 'stat_active', 'cat_travail'), // feuille active #2
    mk(5, 'Ancienne spec', '2026-11-17', 1, 'Terminé', 'stat_termine', 'cat_projet'), // feuille terminée -> exclue !
    mk(6, 'Appeler comptable', '2026-11-17', null, 'Active', 'stat_active', 'cat_projet'), // feuille racine active #3
    mk(7, 'Facture archivée', '2026-11-17', null, 'Terminé', 'stat_termine', 'cat_projet'), // feuille racine terminée -> exclue !
    mk(8, 'Brouillon supprimé', '2026-11-17', null, 'Supprimé', 'stat_supprime'), // corbeille -> exclue !
  ];

  // 1) Lorsque « Afficher les éléments terminés » est décoché (hideCompleted = true) :
  //    seules les 3 feuilles actives (#3, #4, #6) sont affichées et comptées (branches #1, #2 et terminées masquées #5, #7 exclues)
  const visibleWithoutCompleted = filterElements(allElements, 'toutes', '2026-11-17', true, null, null, refs);
  const activeOnlyTree = buildNestedElementTree(visibleWithoutCompleted, allElements, refs, { hideCompleted: true });
  assert.equal(countActiveLeafElementsInTree(activeOnlyTree, refs, { includeCompleted: false }), 3);
  assert.deepEqual(collectActiveLeafElementKeysFromTree(activeOnlyTree, refs, { includeCompleted: false }), ['real:3', 'real:4', 'real:6']);
  assert.equal(activeOnlyTree[0].formattedTitle, 'Projet Alpha (2)');
  assert.deepEqual(filterActiveLeafElements(visibleWithoutCompleted, allElements, refs, { includeCompleted: false }).map((t) => t.id_element), [3, 4, 6]);

  // 2) Lorsque « Afficher les éléments terminés » est coché (hideCompleted = false) :
  //    les feuilles terminées affichées (#5, #7) DOIVENT être comptabilisées avec les feuilles actives (#3, #4, #6) -> total = 5 feuilles !
  //    (les branches #1, #2 et l'élément en corbeille #8 restent strictement exclues)
  const visibleWithCompleted = filterElements(allElements, 'toutes', '2026-11-17', false, null, null, refs);
  const fullTree = buildNestedElementTree(visibleWithCompleted, allElements, refs, { hideCompleted: false });
  assert.equal(countActiveLeafElementsInTree(fullTree, refs), 5);
  assert.deepEqual(collectActiveLeafElementKeysFromTree(fullTree, refs), ['real:3', 'real:4', 'real:5', 'real:6', 'real:7']);
  assert.equal(fullTree[0].formattedTitle, 'Projet Alpha (3)');
  assert.equal(formatDisplayedLeafElementsBadge(countActiveLeafElementsInTree(fullTree, refs)), '(5 Affichés)');

  // En vue Calendrier Annuel (liste plate avec terminées affichées) : conserve les 5 feuilles affichées (#3, #4, #5, #6, #7)
  const annualLeavesWithCompleted = filterActiveLeafElements(visibleWithCompleted, allElements, refs);
  assert.deepEqual(annualLeavesWithCompleted.map((t) => t.id_element), [3, 4, 5, 6, 7]);

  // 3) Avec filtre « Statut : Terminé » (terminees) : seules les 2 feuilles terminées (#5, #7) sont affichées -> compteur = 2, Projet Alpha = (1)
  const completedOnlyFiltered = filterElements(allElements, 'terminees', '2026-11-17', false, null, null, refs);
  const completedOnlyTree = buildNestedElementTree(completedOnlyFiltered, allElements, refs, {
    hideCompleted: false,
    isFilterOrSearchActive: true,
  });
  assert.equal(countActiveLeafElementsInTree(completedOnlyTree, refs), 2);
  assert.equal(completedOnlyTree[0].formattedTitle, 'Projet Alpha (1)');

  // 4) Avec filtre catégorie 'cat_projet' :
  //    - hideCompleted = true -> #3 et #6 (2 feuilles)
  //    - hideCompleted = false -> #3, #5, #6 et #7 (4 feuilles, dont 2 terminées affichées)
  const catFilteredHidden = filterElements(allElements, 'toutes', '2026-11-17', true, null, 'cat_projet', refs);
  const catTreeHidden = buildNestedElementTree(catFilteredHidden, allElements, refs, {
    hideCompleted: true,
    isFilterOrSearchActive: true,
  });
  assert.equal(countActiveLeafElementsInTree(catTreeHidden, refs, { includeCompleted: false }), 2);

  const catFilteredShown = filterElements(allElements, 'toutes', '2026-11-17', false, null, 'cat_projet', refs);
  const catTreeShown = buildNestedElementTree(catFilteredShown, allElements, refs, {
    hideCompleted: false,
    isFilterOrSearchActive: true,
  });
  assert.equal(countActiveLeafElementsInTree(catTreeShown, refs), 4);
  assert.equal(catTreeShown[0].formattedTitle, 'Projet Alpha (2)');
});

test('Prompt 08 Section 2: computeHierarchyHoverZone with allowInside=false strictly blocks inside nesting and restricts to before/after', () => {
  for (const clientY of [100, 105, 115, 119.9]) {
    assert.equal(
      computeHierarchyHoverZone({
        clientY,
        rowTop: 100,
        rowHeight: 40,
        allowInside: false,
        hasExpandedSubElementsBelow: true,
      }),
      'before'
    );
  }
  for (const clientY of [120, 125, 135, 140]) {
    assert.equal(
      computeHierarchyHoverZone({
        clientY,
        rowTop: 100,
        rowHeight: 40,
        allowInside: false,
        hasExpandedSubElementsBelow: true,
      }),
      'after'
    );
  }
});

test('Prompt 08 Section 4: modifying a parent branch date shifts all descendants (sub-branches and leaves) preserving exact relative day intervals', () => {
  const mk = (id: number, titre: string, date: string, parentId: number | null = null): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: date,
    priorite: 'Normale',
    statut: 'Active',
    parentId,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  const initial: AgendaElement[] = [
    mk(1, 'Lancement Produit', '2026-03-25', null), // parent racine
    mk(2, 'Phase Préparation', '2026-03-27', 1), // +2j (sous-branche, traverse changement d'heure DST fin mars !)
    mk(3, 'Rédaction dossier', '2026-03-30', 2), // +5j par rapport à #1, +3j par rapport à #2 (feuille N+2)
    mk(4, 'Teasing J-3', '2026-03-22', 1), // -3j par rapport à #1 (feuille N+1 avant le parent)
    mk(5, 'Élément indépendante', '2026-03-26', null), // hors descendance -> ne doit pas bouger
  ];

  // Décalage positif de +10 jours sur #1 (2026-03-25 -> 2026-04-04)
  assert.equal(computeCalendarDaysDelta('2026-03-25', '2026-04-04'), 10);
  const shiftedPlus = shiftElementDescendantsDates(initial, 1, '2026-03-25', '2026-04-04');
  assert.equal(shiftedPlus.deltaDays, 10);
  assert.equal(shiftedPlus.shiftedCount, 3);

  const byIdPlus = new Map(shiftedPlus.elements.map((t) => [t.id_element, t.date_prevue]));
  // Mise à jour simulée du parent à 2026-04-04 : vérification de l'invariant strict d'écart relatif !
  assert.equal(byIdPlus.get(2), '2026-04-06'); // 2026-04-04 + 2j
  assert.equal(byIdPlus.get(3), '2026-04-09'); // 2026-04-04 + 5j
  assert.equal(byIdPlus.get(4), '2026-04-01'); // 2026-04-04 - 3j
  assert.equal(byIdPlus.get(5), '2026-03-26'); // intacte !

  assert.equal(computeCalendarDaysDelta('2026-04-04', byIdPlus.get(2)!), 2);
  assert.equal(computeCalendarDaysDelta('2026-04-04', byIdPlus.get(3)!), 5);
  assert.equal(computeCalendarDaysDelta('2026-04-04', byIdPlus.get(4)!), -3);

  // Décalage négatif (-5 jours) et cas groupé où parent #1 et sous-branche #2 sont tous deux sélectionnés (aucun double décalage sur #3)
  const bulkMoved = shiftBulkMovedElementsDescendantsDates(initial, [
    { id: 1, oldDate: '2026-03-25', newDate: '2026-03-20' }, // -5j
    { id: 2, oldDate: '2026-03-27', newDate: '2026-03-20' }, // -7j (ancêtre direct le plus proche de #3)
  ]);
  const byIdBulk = new Map(bulkMoved.elements.map((t) => [t.id_element, t.date_prevue]));
  assert.equal(byIdBulk.get(3), '2026-03-23'); // décalée de -7j (ancêtre #2), pas -12j !
  assert.equal(byIdBulk.get(4), '2026-03-17'); // décalée de -5j (ancêtre #1)
  assert.equal(addCalendarDaysToIso('2026-12-30', 5), '2027-01-04');
});

test('Prompt 08 Section 7: collectTreeBranchAccordionKeys gathers all nested branch keys for global succinct expand/collapse', () => {
  const refs = createDefaultReferenceTables();
  const mk = (id: number, titre: string, parentId: number | null = null): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-17',
    priorite: 'Normale',
    statut: 'Active',
    parentId,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  const elements = [
    mk(1, 'Racine A', null),
    mk(2, 'Sous-branche A1', 1),
    mk(3, 'Feuille A1a', 2),
    mk(4, 'Racine Feuille B', null),
  ];
  const tree = buildNestedElementTree(elements, elements, refs);
  assert.deepEqual(collectTreeBranchAccordionKeys([{ nodes: tree }]), ['real:1', 'real:2']);
  assert.deepEqual(
    collectTreeBranchAccordionKeys([{ nodes: tree, contextPrefix: '2026-11-17' }]),
    ['2026-11-17:real:1', '2026-11-17:real:2']
  );
});

test('Prompt 09 Sections 1 & 2: leaf-only Affichés badge and 5-row default header structure', () => {
  assert.equal(APP_VERSION, '1.8.0.8');
  assert.equal(formatDisplayedLeafElementsBadge(0), '(0 Affiché)');
  assert.equal(formatDisplayedLeafElementsBadge(1), '(1 Affiché)');
  assert.equal(formatDisplayedLeafElementsBadge(3), '(3 Affichés)');

  // Verify leaf-only restriction with parent branch + 2 leaf subElements + 1 standalone leaf = 3 Affichés (NOT 4)
  const refs = createDefaultReferenceTables();
  const mk = (id: number, titre: string, parentId: number | null = null): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-17',
    priorite: 'Normale',
    statut: 'Active',
    parentId,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });
  const elements = [
    mk(1, 'Projet Parent (Branche)', null),
    mk(2, 'Sous-élément Feuille 1', 1),
    mk(3, 'Sous-élément Feuille 2', 1),
    mk(4, 'Élément Autonome Feuille 3', null),
  ];
  const tree = buildNestedElementTree(elements, elements, refs);
  const leafCount = countActiveLeafElementsInTree(tree, refs);
  assert.equal(leafCount, 3);
  assert.equal(filterActiveLeafElements(elements, elements, refs).length, 3);
  assert.equal(formatDisplayedLeafElementsBadge(leafCount), '(3 Affichés)');

  // Verify exact 5-row / 11-zone default structure (v1.7.1.6)
  assert.deepEqual(HEADER_ZONE_IDS, [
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
  ]);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row1, [
    'hdr-logo',
    'hdr-storage-auth',
    'hdr-sync-badge',
    'hdr-agenda-selector',
    'hdr-rename-agenda',
    'hdr-total-elements',
    'hdr-exit-save',
  ]);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row1_right, [
    'hdr-row-visibility',
  ]);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row2, []);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row2_right, []);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row3, [
    'hdr-hide-completed',
    'hdr-hide-occurrences',
    'hdr-select-all',
    'hdr-dnd-nesting',
    'hdr-succinct-tree',
    'hdr-toggle-expand-all',
    'hdr-frame-height',
    'hdr-font-size',
    'hdr-display-sizes',
  ]);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row3_right, [
    'hdr-multifilter',
    'hdr-custom-sort',
  ]);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row4_left, ['hdr-main-menu']);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row4_center, ['hdr-select-views']);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row4_right, ['hdr-new-element', 'hdr-quick-voice']);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row5_left, []);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row5_right, []);
  assert.equal(ALL_HEADER_ITEM_IDS.length, 23);
});

test('Prompt 09 Section 3: intra-row reorder, inter-row Drag & Drop across all 5 rows, persistence normalization, and reset', () => {
  let layout = cloneDefaultHeaderLayout();

  // 1. Intra-row reorder on Ligne 3 right: move hdr-custom-sort before hdr-multifilter
  layout = moveHeaderItemInLayout(layout, 'hdr-custom-sort', 'row3_right', {
    targetItemId: 'hdr-multifilter',
    position: 'before',
  });
  assert.deepEqual(layout.row3_right, [
    'hdr-custom-sort',
    'hdr-multifilter',
  ]);

  // 2. Inter-row move: move hdr-hide-completed from Ligne 3 to Ligne 1 after hdr-logo
  layout = moveHeaderItemInLayout(layout, 'hdr-hide-completed', 'row1', {
    targetItemId: 'hdr-logo',
    position: 'after',
  });
  assert.equal(layout.row3.includes('hdr-hide-completed'), false);
  assert.deepEqual(layout.row1, [
    'hdr-logo',
    'hdr-hide-completed',
    'hdr-storage-auth',
    'hdr-sync-badge',
    'hdr-agenda-selector',
    'hdr-rename-agenda',
    'hdr-total-elements',
    'hdr-exit-save',
  ]);

  // 3. Inter-row move into Ligne 5 empty dropzone ('row5_left')
  layout = moveHeaderItemInLayout(layout, 'hdr-quick-voice', 'row5_left', { position: 'end' });
  assert.deepEqual(layout.row4_right, ['hdr-new-element']);
  assert.deepEqual(layout.row5_left, ['hdr-quick-voice']);

  // 4. Persistence round-trip via JSON + deduplication / missing-item recovery
  const persistedJson = JSON.stringify(layout);
  const reloaded = normalizeHeaderLayout(JSON.parse(persistedJson));
  assert.deepEqual(reloaded, layout);

  // Partial/corrupted saved payload recovers missing known items into their default row without duplicates
  const partialSaved = {
    row1: ['hdr-new-element', 'hdr-logo', 'unknown-obsolete-id'],
    row2: ['hdr-logo'], // duplicate hdr-logo ignored
    row3: [], // intentionally emptied row3 recovers missing items defaulting to row3
  };
  const recovered = normalizeHeaderLayout(partialSaved);
  assert.equal(recovered.row1[0], 'hdr-new-element');
  assert.equal(recovered.row1[1], 'hdr-logo');
  assert.equal(recovered.row2.includes('hdr-logo'), false);
  const flatRecovered = HEADER_ZONE_IDS.flatMap((z) => recovered[z]);
  assert.equal(flatRecovered.length, ALL_HEADER_ITEM_IDS.length);
  assert.equal(new Set(flatRecovered).size, ALL_HEADER_ITEM_IDS.length);

  // 5. Reset restores exact default 5-row layout (with Row 2 & Row 5 empty dropzones and Row 3 right = recherche, filtrage, triage)
  const reset = normalizeHeaderLayout(null);
  assert.deepEqual(reset, cloneDefaultHeaderLayout());
  assert.deepEqual(reset.row1_right, ['hdr-row-visibility']);
  assert.deepEqual(reset.row2, []);
  assert.deepEqual(reset.row3_right, ['hdr-multifilter', 'hdr-custom-sort']);
  assert.deepEqual(reset.row4_left, ['hdr-main-menu']);
  assert.deepEqual(reset.row4_center, ['hdr-select-views']);
  assert.deepEqual(reset.row4_right, ['hdr-new-element', 'hdr-quick-voice']);
  assert.deepEqual(reset.row5_left, []);
  assert.deepEqual(reset.row5_right, []);
});

test('Prompt 1 Section 1: multi-criteria multi-select filter across 5 dynamic reference groups, global Toutes/Tous toggle, and compact summary', () => {
  const refs = createDefaultReferenceTables();
  refs.categories = [
    { id: 'cat_fin', nom: 'Finance', couleur: '#10b981', ordre: 1 },
    { id: 'cat_rh', nom: 'Ressources Humaines', couleur: '#f59e0b', ordre: 2 },
  ];
  const people: Personne[] = [
    {
      id_personne: 1,
      type_acteur: 1,
      prenom: 'Claire',
      nom: 'DUPONT',
      entreprise: 'Acme',
      fonction: 'DAF',
      role: 'Responsable',
      departement: 'Finance',
      email: 'claire@acme.fr',
      tel_gsm: '0601020304',
      photo: '',
    },
    {
      id_personne: 2,
      type_acteur: 1,
      prenom: 'Marc',
      nom: 'MARTIN',
      entreprise: 'Acme',
      fonction: 'DRH',
      role: 'Demandeur',
      departement: 'RH',
      email: 'marc@acme.fr',
      tel_gsm: '0605060708',
      photo: '',
    },
  ];

  const groups = buildMultiCriteriaGroups(refs, people);
  assert.deepEqual(
    groups.map((g) => g.key),
    [...MULTI_CRITERIA_GROUP_KEYS]
  );
  // Grammatical agreement of 1st global option per group: Toutes / Tous
  assert.equal(groups.find((g) => g.key === 'categories')?.allLabel, 'Toutes');
  assert.equal(groups.find((g) => g.key === 'priorites')?.allLabel, 'Toutes');
  assert.equal(groups.find((g) => g.key === 'statuts')?.allLabel, 'Tous');
  assert.equal(groups.find((g) => g.key === 'unites_periodicite')?.allLabel, 'Toutes');
  assert.equal(groups.find((g) => g.key === 'personnes')?.allLabel, 'Toutes');

  let state = createEmptyMultiCriteriaFilter();
  assert.equal(isMultiCriteriaFilterActive(state), false);
  assert.equal(formatMultiCriteriaSummary(state, groups), 'Tous critères');

  // Toggle global "Toutes" on categories selects all, then toggling again deselects all
  state = toggleMultiCriteriaGroupAll(state, 'categories', groups);
  assert.equal(state.categories.length, 3); // Sans catégorie + Finance + RH
  assert.equal(formatMultiCriteriaSummary(state, groups), 'Toutes catégories');
  state = toggleMultiCriteriaGroupAll(state, 'categories', groups);
  assert.equal(state.categories.length, 0);
  assert.equal(isMultiCriteriaFilterActive(state), false);

  // Multi-select withinPriorités (Urgent + Important) AND Catégories (Finance) AND Personnes (Claire)
  const prioUrgentId = refs.priorites.find((p) => p.nom === 'Urgent')!.id;
  const prioImpId = refs.priorites.find((p) => p.nom === 'Important')!.id;
  const prioNormId = refs.priorites.find((p) => p.nom === 'Normale')!.id;

  state = toggleMultiCriteriaOption(state, 'categories', 'cat_fin', groups);
  state = toggleMultiCriteriaOption(state, 'priorites', prioUrgentId, groups);
  state = toggleMultiCriteriaOption(state, 'priorites', prioImpId, groups);
  state = toggleMultiCriteriaOption(state, 'personnes', '1', groups);

  assert.equal(
    formatMultiCriteriaSummary(state, groups),
    'Finance · Important · Urgent · DUPONT Claire'
  );

  const sampleElements: AgendaElement[] = [
    {
      id_element: 10,
      titre_element: 'Clôture trimestrielle',
      date_prevue: '2026-11-20',
      priorite: 'Urgent',
      prioriteId: prioUrgentId,
      statut: 'Active',
      categorieId: 'cat_fin',
      selection: false,
      duree_prevue: 2,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 11,
      titre_element: 'Audit budget',
      date_prevue: '2026-11-21',
      priorite: 'Important',
      prioriteId: prioImpId,
      statut: 'Active',
      recurrence_unit: 'mois',
      categorieId: 'cat_fin',
      selection: false,
      duree_prevue: 3,
      duree_reelle: 0,
      id_responsable: 2,
      id_demandeur: 1, // Claire is demandeur -> matches person 1!
      recursif: true,
    },
    {
      id_element: 12,
      titre_element: 'Archivage factures',
      date_prevue: '2026-11-22',
      priorite: 'Normale',
      prioriteId: prioNormId,
      statut: 'Active',
      categorieId: 'cat_fin',
      selection: false,
      duree_prevue: 1,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 13,
      titre_element: 'Entretien annuel',
      date_prevue: '2026-11-22',
      priorite: 'Urgent',
      prioriteId: prioUrgentId,
      statut: 'Active',
      recurrence_unit: 'annee',
      categorieId: 'cat_rh',
      selection: false,
      duree_prevue: 1,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: true,
    },
  ];

  const matched = filterElementsByMultiCriteria(sampleElements, state, refs, people);
  assert.deepEqual(
    matched.map((t) => t.id_element),
    [10, 11]
  );
});

test('Prompt 1 Section 2: extended Regex search inspects all direct properties and joined relational labels', () => {
  const refs = createDefaultReferenceTables();
  refs.categories = [{ id: 'cat_infra', nom: 'Infrastructure Cloud', couleur: '#3b82f6', ordre: 1 }];
  refs.statuts = [
    ...refs.statuts.map((s) =>
      s.systemCode === 'active' ? { ...s, nom: 'Validation Qualité' } : s
    ),
  ];
  refs.priorites = [
    ...refs.priorites.map((p) =>
      p.systemCode === 'urgent' ? { ...p, nom: 'Priorité Haute Métier' } : p
    ),
  ];

  const people: Personne[] = [
    {
      id_personne: 7,
      type_acteur: 1,
      prenom: 'Sophie',
      nom: 'LEFEBVRE',
      entreprise: 'CyberCorp',
      fonction: 'Architecte SRE',
      role: 'Responsable',
      departement: 'Infra',
      email: 'sophie.lefebvre@cybercorp.io',
      tel_gsm: '0699887766',
      photo: '',
    },
  ];

  const element: AgendaElement = {
    id_element: 404,
    titre_element: 'Migration cluster',
    desc: 'Bascule progressive',
    notes: 'Ticket interne 98765',
    date_prevue: '2026-11-01', // overdue on 2026-11-17 -> dynamic label Critique also present
    priorite: 'Urgent',
    prioriteId: refs.priorites.find((p) => p.systemCode === 'urgent')!.id,
    statut: 'Active',
    statutId: refs.statuts.find((s) => s.systemCode === 'active')!.id,
    recurrence_unit: 'mois',
    categorieId: 'cat_infra',
    selection: false,
    duree_prevue: 14.5,
    duree_reelle: 6.25,
    id_responsable: 7,
    recursif: true,
  };

  const corpus = buildExpandedElementSearchCorpus(element, {
    todayStr: '2026-11-17',
    refTables: refs,
    personnes: people,
  });

  // Direct fields (numeric, ISO & FR date, notes)
  assert.match(corpus, /#404/);
  assert.match(corpus, /14\.5/);
  assert.match(corpus, /6\.25/);
  assert.match(corpus, /01\/11\/2026/);
  assert.match(corpus, /98765/);

  // Linked relational labels (person full name both orders, status, priority, category, recurrence unit)
  assert.equal(
    filterAndSearchElements([element], {
      todayStr: '2026-11-17',
      refTables: refs,
      personnes: people,
      regexFilter: 'LEFEBVRE Sophie',
    }).length,
    1
  );
  assert.equal(
    filterAndSearchElements([element], {
      todayStr: '2026-11-17',
      refTables: refs,
      personnes: people,
      regexFilter: 'Sophie LEFEBVRE',
    }).length,
    1
  );
  assert.equal(
    filterAndSearchElements([element], {
      todayStr: '2026-11-17',
      refTables: refs,
      personnes: people,
      regexFilter: 'Validation Qualité',
    }).length,
    1
  );
  assert.equal(
    filterAndSearchElements([element], {
      todayStr: '2026-11-17',
      refTables: refs,
      personnes: people,
      regexFilter: 'Priorité Haute Métier',
    }).length,
    1
  );
  assert.equal(
    filterAndSearchElements([element], {
      todayStr: '2026-11-17',
      refTables: refs,
      personnes: people,
      regexFilter: 'Infrastructure Cloud',
    }).length,
    1
  );
  assert.equal(
    filterAndSearchElements([element], {
      todayStr: '2026-11-17',
      refTables: refs,
      personnes: people,
      regexFilter: 'mois',
    }).length,
    1
  );
});

test('Prompt 1 Section 3: global main-menu element counter queries entire DB, excludes recurrences, respects completed toggle, and formats "hors récurrences"', () => {
  const refs = createDefaultReferenceTables();
  const dbAndVirtuals: AgendaElement[] = [
    {
      id_element: 1,
      titre_element: 'Parent conteneur',
      date_prevue: '2026-11-17',
      priorite: 'Normale',
      statut: 'Active',
      parentId: null,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 2,
      titre_element: 'Feuille active 1',
      date_prevue: '2026-11-17',
      priorite: 'Urgent',
      statut: 'Active',
      parentId: 1,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 3,
      titre_element: 'Feuille terminée',
      date_prevue: '2026-11-17',
      priorite: 'Normale',
      statut: 'Terminée',
      parentId: 1,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 4,
      titre_element: 'Modèle récurrent maître en base',
      date_prevue: '2026-11-18',
      priorite: 'Normale',
      statut: 'Active',
      recurrence_unit: 'jour',
      parentId: null,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: true,
    },
    {
      id_element: -4001,
      titre_element: 'Occurrence générée virtuelle',
      date_prevue: '2026-11-19',
      priorite: 'Normale',
      statut: 'Active',
      recurrence_unit: 'jour',
      parentId: null,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: true,
      isVirtualRecurrence: true,
    },
    {
      id_element: 5,
      titre_element: 'Élément en corbeille',
      date_prevue: '2026-11-17',
      priorite: 'Normale',
      statut: 'Supprimé',
      isTrash: true,
      parentId: null,
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
  ];

  // Completed unchecked -> counts active leaf #2 and active recurring master #4 = 2 (never virtual #-4001, never trash #5, never parent #1)
  const countWithoutDone = countGlobalHeaderElements(dbAndVirtuals, refs, { includeCompleted: false });
  assert.equal(countWithoutDone, 2);
  assert.equal(formatGlobalHeaderElementsBadge(countWithoutDone), '(2)');

  // Completed checked -> also includes completed leaf #3 = 3
  const countWithDone = countGlobalHeaderElements(dbAndVirtuals, refs, { includeCompleted: true });
  assert.equal(countWithDone, 3);
  assert.equal(formatGlobalHeaderElementsBadge(countWithDone), '(3)');
  assert.equal(formatGlobalHeaderElementsBadge(0), '(0)');
});

test('Prompt 1 Sections 4 & 5: DnD nesting defaults to locked (false), Row 5 defaults empty, and header_layout round-trips in parametres CSV', () => {
  assert.equal(DEFAULT_DND_NESTING_ENABLED, false);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row1_right, [
    'hdr-row-visibility',
  ]);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row2, []);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row3_right, [
    'hdr-multifilter',
    'hdr-custom-sort',
  ]);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row4_left, ['hdr-main-menu']);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row4_center, ['hdr-select-views']);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row4_right, ['hdr-new-element', 'hdr-quick-voice']);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row5_left, []);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row5_right, []);

  // Custom layout moving mic to row1 round-trips through parametres.csv export & import
  const customLayout = moveHeaderItemInLayout(null, 'hdr-quick-voice', 'row1', {
    targetItemId: 'hdr-logo',
    position: 'after',
  });
  const serialized = serializeHeaderLayoutParam(customLayout);
  const csv = serializeTableToStandardCsv(
    [
      {
        liste_nom: 'Travail',
        liste_fichier: 'Travail.zip',
        header_layout: serialized,
      },
    ],
    TABLE_DEFAULT_COLUMNS.parametres
  );
  const parsedRows = parseUniversalCsv(csv);
  assert.equal(parsedRows.length, 1);
  const restoredLayout = parseHeaderLayoutParam(parsedRows[0].header_layout);
  assert.deepEqual(restoredLayout, customLayout);

  const normalizedParams = ZipLocalSync.normalizeIncomingParametres(
    parsedRows[0],
    'Travail',
    {
      liste_nom: 'Travail',
      liste_fichier: 'Travail.zip',
      dernier_mois: 10,
      interface_mode: 'succinct',
      langue: 'fr',
      suppression_jours: 7,
      notifications_actives: true,
      notifications_muette: false,
      '1er_jour_semaine': 'Lundi',
      sauvegarde_auto_delai_minutes: 5,
      theme: 'sombre',
    }
  );
  assert.deepEqual(normalizedParams.header_layout, customLayout);
});

test('Specification: deduplicateElements eliminates duplicate elements sharing the same id_element and preserves virtual recurrences', () => {
  const elementsWithDuplicates: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, titre_element: 'Élément 1 initiale', date_prevue: '2026-11-10' },
    { ...mockElements[0], id_element: 1, titre_element: 'Élément 1 doublon', date_prevue: '2026-11-12' },
    { ...mockElements[1], id_element: 2, titre_element: 'Élément 2', date_prevue: '2026-11-15' },
    { ...mockElements[0], id_element: -10001, isVirtualRecurrence: true, titre_element: 'Élément 1 virtuelle', date_prevue: '2026-11-17' },
    { ...mockElements[0], id_element: -10002, isVirtualRecurrence: true, titre_element: 'Élément 1 virtuelle', date_prevue: '2026-11-24' },
  ];

  const deduped = deduplicateElements(elementsWithDuplicates);
  assert.equal(deduped.length, 4);
  assert.deepEqual(
    deduped.map((t) => [t.id_element, t.titre_element, t.date_prevue]),
    [
      [1, 'Élément 1 initiale', '2026-11-10'],
      [2, 'Élément 2', '2026-11-15'],
      [-10001, 'Élément 1 virtuelle', '2026-11-17'],
      [-10002, 'Élément 1 virtuelle', '2026-11-24'],
    ]
  );
});

test('Specification: element modifications (date, title, notes) strictly update existing record by ID and never generate duplicate elements across views or sync', () => {
  const initialElements: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, titre_element: 'Audit compta', date_prevue: '2026-11-10', notes: 'Notes v1' },
    { ...mockElements[1], id_element: 2, titre_element: 'Réunion hebdo', date_prevue: '2026-11-12', recurrence_unit: 'semaine', recursif: true },
  ];

  // 1. Déplacement de date d'un élément simple
  const movedSimple = moveElementToDate(initialElements, 1, '2026-11-20');
  assert.equal(movedSimple.length, 2);
  const updatedSimple = movedSimple.find((t) => t.id_element === 1);
  assert.equal(updatedSimple?.date_prevue, '2026-11-20');
  assert.equal(movedSimple.filter((t) => t.id_element === 1).length, 1);

  // 2. Déplacement de date d'un élément récurrent
  const movedRecurring = moveElementToDate(movedSimple, 2, '2026-11-19');
  assert.equal(movedRecurring.length, 2);
  const updatedRecurring = movedRecurring.find((t) => t.id_element === 2);
  assert.equal(updatedRecurring?.date_prevue, '2026-11-19');
  assert.equal(movedRecurring.filter((t) => t.id_element === 2).length, 1);

  // 3. Fusion Cloud après modification locale de titre et date : aucun dédoublement parasite
  const baseParams: Parametres = {
    liste_nom: 'Travail',
    liste_fichier: 'Travail.zip',
    interface_mode: 'étendu',
    langue: 'fr',
    suppression_jours: 7,
    notifications_actives: true,
    notifications_muette: false,
    '1er_jour_semaine': 'Lundi',
    sauvegarde_auto_delai_minutes: 5,
    theme: 'classique',
  };
  const testPersonnes: Personne[] = [
    { id_personne: 1, type_acteur: 2, prenom: 'Alice', role: 'Responsable' },
  ];

  const cloudState = {
    parametres: baseParams,
    personnes: testPersonnes,
    elements: initialElements,
  };
  const localEditedState = {
    parametres: baseParams,
    personnes: testPersonnes,
    elements: [
      { ...initialElements[0], titre_element: 'Audit compta Q4 révisé', date_prevue: '2026-11-25', notes: 'Notes v2' },
      { ...initialElements[1], date_prevue: '2026-11-19' },
    ],
  };

  const mergeResult = mergeAgendaStateForRemoteSync(localEditedState, cloudState, true);
  assert.equal(mergeResult.needsRemotePush, true);
  assert.equal(mergeResult.merged.elements.length, 2);
  assert.deepEqual(
    mergeResult.merged.elements.map((t) => [t.id_element, t.titre_element, t.date_prevue]),
    [
      [1, 'Audit compta Q4 révisé', '2026-11-25'],
      [2, 'Réunion hebdo', '2026-11-19'],
    ]
  );

  // 4. Intégration en mode merge : mise à jour par ID sans doublon
  const incomingRows: Partial<AgendaElement>[] = [
    { id_element: 1, titre_element: 'Audit compta finalisé', date_prevue: '2026-11-30' },
  ];
  const integrated = integrateElementsLogic(initialElements, incomingRows, 'merge');
  assert.equal(integrated.length, 2);
  assert.equal(integrated.filter((t) => t.id_element === 1).length, 1);
  assert.equal(integrated.find((t) => t.id_element === 1)?.titre_element, 'Audit compta finalisé');
  assert.equal(integrated.find((t) => t.id_element === 1)?.date_prevue, '2026-11-30');
});

test('Multi-categories & backward compatibility: legacy single categorieId, 0 category, and multiple categoryIds migrate, filter, and reassign cleanly', () => {
  const refs = createDefaultReferenceTables();
  refs.categories = [
    { id: 'cat_travail', nom: 'Travail', couleur: '#2563eb', ordre: 1 },
    { id: 'cat_finance', nom: 'Finance', couleur: '#16a34a', ordre: 2 },
    { id: 'cat_urgent_ops', nom: 'Opérations', couleur: '#ea580c', ordre: 3 },
  ];

  const legacySingleElement: AgendaElement = {
    id_element: 1,
    titre_element: 'Élément héritée monocatégorie',
    date_prevue: '2026-11-18',
    priorite: 'Normale',
    statut: 'Active',
    categorieId: 'cat_travail',
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  };
  const legacyNoCatElement: AgendaElement = {
    ...legacySingleElement,
    id_element: 2,
    titre_element: 'Élément sans catégorie',
    categorieId: null,
  };
  const multiCatElement: AgendaElement = {
    ...legacySingleElement,
    id_element: 3,
    titre_element: 'Élément multicatégories',
    categoryIds: ['cat_finance', 'cat_urgent_ops', 'cat_finance'],
    categorieId: 'cat_finance',
  };

  assert.deepEqual(getElementCategoryIds(legacySingleElement), ['cat_travail']);
  assert.deepEqual(getElementCategoryIds(legacyNoCatElement), []);
  assert.deepEqual(getElementCategoryIds(multiCatElement), ['cat_finance', 'cat_urgent_ops']);

  const synced = ensureReferenceTablesForElements(refs, [legacySingleElement, legacyNoCatElement, multiCatElement]);
  assert.deepEqual(synced.elements[0].categoryIds, ['cat_travail']);
  assert.equal(synced.elements[0].categorieId, 'cat_travail');
  assert.deepEqual(synced.elements[1].categoryIds, []);
  assert.equal(synced.elements[1].categorieId, null);
  assert.deepEqual(synced.elements[2].categoryIds, ['cat_finance', 'cat_urgent_ops']);
  assert.equal(synced.elements[2].categorieId, 'cat_finance');

  // Filtering by secondary category matches multi-category element
  const opsFiltered = filterElements(synced.elements, 'catId:cat_urgent_ops', '2026-11-18', false, null, null, synced.refTables);
  assert.deepEqual(opsFiltered.map((t) => t.id_element), [3]);

  const noneFiltered = filterElements(synced.elements, 'catId:__none__', '2026-11-18', false, null, null, synced.refTables);
  assert.deepEqual(noneFiltered.map((t) => t.id_element), [2]);

  // Deleting cat_finance reassigning to cat_travail updates categoryIds & primary categorieId without duplicates
  const reassigned = deleteReferenceTableItemWithReassignment(
    synced.refTables,
    synced.elements,
    'categories',
    'cat_finance',
    'cat_travail'
  );
  assert.equal(reassigned.ok, true);
  assert.deepEqual(reassigned.elements[2].categoryIds, ['cat_travail', 'cat_urgent_ops']);
  assert.equal(reassigned.elements[2].categorieId, 'cat_travail');
});

test('Centralized transferElementsBetweenAgendas duplicates into sourceAgendaId (current agenda) and copies/moves to external agendas with full subElement hierarchy and categoryIds', () => {
  const refs = createDefaultReferenceTables();
  refs.categories = [
    { id: 'cat_alpha', nom: 'Alpha', couleur: '#3b82f6', ordre: 1 },
    { id: 'cat_beta', nom: 'Beta', couleur: '#10b981', ordre: 2 },
  ];
  const people: Personne[] = [
    { id_personne: 1, type_acteur: 2, prenom: 'Camille', nom: 'DURAND', role: 'Responsable' },
  ];

  const sourceElements: AgendaElement[] = [
    {
      id_element: 10,
      titre_element: 'Projet Lancement',
      date_prevue: '2026-11-18',
      priorite: 'Urgent',
      statut: 'Active',
      categoryIds: ['cat_alpha', 'cat_beta'],
      categorieId: 'cat_alpha',
      parentId: null,
      selection: true,
      duree_prevue: 60,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 11,
      titre_element: 'Étape 1 : Maquette',
      date_prevue: '2026-11-18',
      priorite: 'Important',
      statut: 'Active',
      categoryIds: ['cat_beta'],
      categorieId: 'cat_beta',
      parentId: 10,
      selection: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 12,
      titre_element: 'Sous-étape 1.1 : Validation',
      date_prevue: '2026-11-19',
      priorite: 'Normale',
      statut: 'Active',
      categoryIds: ['cat_alpha'],
      categorieId: 'cat_alpha',
      parentId: 11,
      selection: false,
      duree_prevue: 15,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
  ];

  // 1. Dupliquer dans l'agenda courant (sourceAgendaId dans targetAgendaIds en mode copy)
  const dupRes = transferElementsBetweenAgendas({
    sourceAgendaId: 'travail',
    sourceElements,
    sourcePeople: people,
    sourceRefTables: refs,
    selectedElementIds: [10],
    targetAgendas: {},
    targetAgendaIds: ['travail'],
    mode: 'copy',
  });

  assert.equal(dupRes.transferredCount, 3);
  assert.equal(dupRes.targetAgendaCount, 1);
  assert.equal(dupRes.sourceElements.length, 6);

  const clonedRoot = dupRes.sourceElements.find((t) => t.id_element !== 10 && t.titre_element === 'Projet Lancement (copie)');
  assert.ok(clonedRoot);
  assert.equal(clonedRoot!.parentId, null);
  assert.deepEqual(clonedRoot!.categoryIds, ['cat_alpha', 'cat_beta']);

  const clonedChild = dupRes.sourceElements.find((t) => t.id_element !== 11 && t.titre_element === 'Étape 1 : Maquette');
  assert.ok(clonedChild);
  assert.equal(clonedChild!.parentId, clonedRoot!.id_element);

  const clonedGrandChild = dupRes.sourceElements.find((t) => t.id_element !== 12 && t.titre_element === 'Sous-étape 1.1 : Validation');
  assert.ok(clonedGrandChild);
  assert.equal(clonedGrandChild!.parentId, clonedChild!.id_element);

  // 2. Déplacer vers un autre agenda embarque systématiquement tous les sous-éléments et catégories
  const moveRes = transferElementsBetweenAgendas({
    sourceAgendaId: 'travail',
    sourceElements,
    sourcePeople: people,
    sourceRefTables: refs,
    selectedElementIds: [10],
    targetAgendas: {
      perso: {
        parametres: {
          liste_nom: 'Perso',
          liste_fichier: 'Perso.zip',
          interface_mode: 'succinct',
          langue: 'fr',
          suppression_jours: 7,
          notifications_actives: false,
          notifications_muette: false,
          '1er_jour_semaine': 'Lundi',
          sauvegarde_auto_delai_minutes: 5,
          theme: 'sombre',
        },
        personnes: [],
        elements: [],
        refTables: createDefaultReferenceTables(),
      },
    },
    targetAgendaIds: ['perso'],
    mode: 'move',
  });

  assert.equal(moveRes.transferredCount, 3);
  assert.equal(moveRes.sourceElements.length, 0);
  assert.equal(moveRes.updatedTargets.perso.elements.length, 3);
  const movedRoot = moveRes.updatedTargets.perso.elements.find((t) => t.titre_element === 'Projet Lancement')!;
  const movedChild = moveRes.updatedTargets.perso.elements.find((t) => t.titre_element === 'Étape 1 : Maquette')!;
  const movedGrand = moveRes.updatedTargets.perso.elements.find((t) => t.titre_element === 'Sous-étape 1.1 : Validation')!;
  assert.equal(movedChild.parentId, movedRoot.id_element);
  assert.equal(movedGrand.parentId, movedChild.id_element);
  assert.equal(movedRoot.categoryIds?.length, 2);
});

test('Duplicate detection filter ("Doublons") strictly enforces non-virtual, non-completed, and >= 2 matching normalized titles, and createEmptyMultiCriteriaFilter resets all criteria', () => {
  const refs = createDefaultReferenceTables();
  const elements: AgendaElement[] = [
    {
      id_element: 1,
      titre_element: 'Relancer fournisseur fibre',
      date_prevue: '2026-11-18',
      priorite: 'Urgent',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 2,
      titre_element: '  relancer   FOURNISSEUR fibre  ',
      date_prevue: '2026-11-20',
      priorite: 'Normale',
      statut: 'Nouveau',
      statutId: 'stat_nouveau',
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      // Terminée avec le même titre -> NE DOIT PAS être retenue ni compter comme doublon
      id_element: 3,
      titre_element: 'Relancer fournisseur fibre',
      date_prevue: '2026-11-10',
      priorite: 'Normale',
      statut: 'Terminé',
      statutId: 'stat_termine',
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      // 1 active + 1 terminée partageant le même titre -> 1 seule active, donc PAS un doublon !
      id_element: 4,
      titre_element: 'Payer facture électricité',
      date_prevue: '2026-11-18',
      priorite: 'Important',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      id_element: 5,
      titre_element: 'Payer facture électricité',
      date_prevue: '2026-10-18',
      priorite: 'Important',
      statut: 'Terminé',
      statutId: 'stat_termine',
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
    },
    {
      // Élément récurrente + son occurrence virtuelle -> l'occurrence virtuelle ne doit jamais déclencher un doublon
      id_element: 6,
      titre_element: 'Sauvegarde serveur',
      date_prevue: '2026-11-18',
      priorite: 'Normale',
      statut: 'Active',
      statutId: 'stat_active',
      recurrence_unit: 'semaine',
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: true,
    },
    {
      id_element: -60001,
      parent_element_id: 6,
      isVirtualRecurrence: true,
      titre_element: 'Sauvegarde serveur',
      date_prevue: '2026-11-25',
      priorite: 'Normale',
      statut: 'Active',
      statutId: 'stat_active',
      recurrence_unit: 'semaine',
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: true,
    },
  ];

  assert.equal(normalizeDuplicateTitleKey('  relancer   FOURNISSEUR fibre '), 'relancer fournisseur fibre');
  const dupKeys = findDuplicateElementTitleKeys(elements, refs);
  assert.deepEqual(Array.from(dupKeys), ['relancer fournisseur fibre']);

  const isolated = filterDuplicateElements(elements, refs);
  assert.deepEqual(isolated.map((t) => t.id_element), [1, 2]);

  const viaPrimaryFilter = filterElements(elements, 'doublons', '2026-11-18', false, null, null, refs);
  assert.deepEqual(viaPrimaryFilter.map((t) => t.id_element), [1, 2]);

  // Even when filtering a single day's slice ([elements[0], elements[3], elements[5]]), passing allElementsPool detects id_element 1 as duplicate with id_element 2 on 2026-11-20!
  const mcDupState = {
    ...createEmptyMultiCriteriaFilter(),
    onlyDuplicates: true,
  };
  assert.equal(isMultiCriteriaFilterActive(mcDupState), true);
  const dailyFiltered = filterElementsByMultiCriteria([elements[0], elements[3], elements[5]], mcDupState, refs, [], elements);
  assert.deepEqual(dailyFiltered.map((t) => t.id_element), [1]);

  // Reset returns clean inactive state
  const resetState = createEmptyMultiCriteriaFilter();
  assert.equal(resetState.onlyDuplicates, false);
  assert.equal(isMultiCriteriaFilterActive(resetState), false);
});

test('v1.6.3.1 Sync Indicator: resolveSyncIndicatorState handles all 3 real sync levels (online green, local orange, unsynced red)', () => {
  // 1. Online & remote storage connected -> En ligne - synchronisé (green)
  const onlineState = resolveSyncIndicatorState({
    isBrowserOnline: true,
    isRemoteStorageConfigured: true,
    hasRemoteAuth: true,
    remoteConnectionOk: true,
    remoteIsSyncing: false,
    remoteHasPendingWrites: false,
    remoteStorageError: null,
    localSaveOk: true,
    localSaveError: null,
  });
  assert.equal(onlineState.level, 'online');
  assert.equal(onlineState.label, 'En ligne - synchronisé');
  assert.equal(onlineState.dotColor, 'green');
  assert.equal(onlineState.cssClass, 'sync-online');

  // 2a. Local mode (no remote storage active, local save OK) -> Local - synchronisé (orange)
  const localProfileState = resolveSyncIndicatorState({
    isBrowserOnline: true,
    isRemoteStorageConfigured: false,
    hasRemoteAuth: false,
    localSaveOk: true,
  });
  assert.equal(localProfileState.level, 'local');
  assert.equal(localProfileState.label, 'Local - synchronisé');
  assert.equal(localProfileState.dotColor, 'orange');
  assert.equal(localProfileState.cssClass, 'sync-local');

  // 2b. Network offline while remote storage configured, local save OK -> Local - synchronisé (orange)
  const offlineFallbackState = resolveSyncIndicatorState({
    isBrowserOnline: false,
    isRemoteStorageConfigured: true,
    hasRemoteAuth: true,
    remoteConnectionOk: false,
    localSaveOk: true,
  });
  assert.equal(offlineFallbackState.level, 'local');
  assert.equal(offlineFallbackState.label, 'Local - synchronisé');
  assert.equal(offlineFallbackState.dotColor, 'orange');
  assert.equal(offlineFallbackState.cssClass, 'sync-local');

  // 3. Neither online nor local persistence working -> Non synchronisé (red)
  const unsyncedState = resolveSyncIndicatorState({
    isBrowserOnline: false,
    isRemoteStorageConfigured: false,
    hasRemoteAuth: false,
    localSaveOk: false,
    localSaveError: 'Quota disque saturé',
  });
  assert.equal(unsyncedState.level, 'unsynced');
  assert.equal(unsyncedState.label, 'Non synchronisé');
  assert.equal(unsyncedState.dotColor, 'red');
  assert.equal(unsyncedState.cssClass, 'sync-unsynced');

  // 4. Local PC/Mac (fsa) directory authorized & accessible without remote account -> Synchronisé (green)
  const fsaAuthorizedState = resolveSyncIndicatorState({
    isBrowserOnline: false,
    isRemoteStorageConfigured: false,
    hasRemoteAuth: false,
    isLocalFolderAuthorized: true,
    localSaveOk: true,
    localSaveError: null,
  });
  assert.equal(fsaAuthorizedState.level, 'online');
  assert.equal(fsaAuthorizedState.dotColor, 'green');
  assert.equal(fsaAuthorizedState.cssClass, 'sync-online');
});

test('v1.6.3.2 Legacy HeaderLayout migration: upgrades untouched legacy defaults (4-row, v1.6.3.1 pass 1 & pass 2) and preserves customized placements', () => {
  // 1. Exact untouched legacy 4-row default upgrades cleanly to the new v1.6.3.2 5-row default
  const untouchedLegacy4Row = {
    row1: ['hdr-logo', 'hdr-agenda-label', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements'],
    row2: ['hdr-select-views', 'hdr-new-element', 'hdr-quick-voice'],
    row3: ['hdr-exit-save', 'hdr-cloud-auth', 'hdr-sync-badge'],
    row4_left: [
      'hdr-hide-completed',
      'hdr-hide-occurrences',
      'hdr-select-all',
      'hdr-regex-quick',
      'hdr-succinct-tree',
      'hdr-dnd-nesting',
    ],
    row4_right: ['hdr-main-menu'],
  };
  const autoUpgraded = normalizeHeaderLayout(untouchedLegacy4Row);
  assert.deepEqual(autoUpgraded, cloneDefaultHeaderLayout());
  assert.deepEqual(autoUpgraded.row1, [
    'hdr-logo',
    'hdr-storage-auth',
    'hdr-sync-badge',
    'hdr-agenda-selector',
    'hdr-rename-agenda',
    'hdr-total-elements',
    'hdr-exit-save',
  ]);
  assert.deepEqual(autoUpgraded.row1_right, ['hdr-row-visibility']);
  assert.deepEqual(autoUpgraded.row2, []);
  assert.deepEqual(autoUpgraded.row3_right, ['hdr-multifilter', 'hdr-custom-sort']);
  assert.deepEqual(autoUpgraded.row4_right, ['hdr-new-element', 'hdr-quick-voice']);
  assert.deepEqual(autoUpgraded.row5_left, []);

  // 1b. Previous v1.6.3.1 pass-1, pass-2, and v1.6.3.2 pass-1 defaults auto-upgrade to current default layout
  const prevV1631Pass1 = {
    row1: ['hdr-logo', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements'],
    row1_right: ['hdr-multifilter', 'hdr-regex-quick', 'hdr-custom-sort', 'hdr-row-visibility'],
    row2: ['hdr-exit-save', 'hdr-cloud-auth', 'hdr-sync-badge'],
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
  };
  const prevV1631Pass2 = {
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
    row3_right: ['hdr-exit-save', 'hdr-cloud-auth', 'hdr-sync-badge'],
    row4_left: ['hdr-main-menu'],
    row4_center: ['hdr-select-views'],
    row4_right: ['hdr-new-element', 'hdr-quick-voice'],
    row5_left: [],
    row5_right: [],
  };
  const prevV1632Pass1 = {
    row1: [
      'hdr-logo',
      'hdr-cloud-auth',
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
  };
  assert.equal(isLegacyDefaultHeaderLayout(prevV1631Pass1), true);
  assert.equal(isLegacyDefaultHeaderLayout(prevV1631Pass2), true);
  assert.equal(isLegacyDefaultHeaderLayout(prevV1632Pass1), true);
  assert.equal(isPreviousAllVisibleRowsDefault({ row2: true, row3: true, row4: true, row5: true }), true);
  assert.deepEqual(normalizeHeaderLayout(prevV1631Pass1), cloneDefaultHeaderLayout());
  assert.deepEqual(normalizeHeaderLayout(prevV1631Pass2), cloneDefaultHeaderLayout());
  assert.deepEqual(normalizeHeaderLayout(prevV1632Pass1), cloneDefaultHeaderLayout());
  assert.deepEqual(
    upgradeHeaderRowsVisibilityForLayout({ row2: true, row3: true, row4: true, row5: true }, prevV1631Pass1),
    { row2: false, row3: true, row4: true, row5: false }
  );
  // Explicit "Tout afficher" on v1.6.3.2 pass-1 or current default layout is strictly preserved
  assert.deepEqual(
    upgradeHeaderRowsVisibilityForLayout({ row2: true, row3: true, row4: true, row5: true }, prevV1632Pass1),
    { row2: true, row3: true, row4: true, row5: true }
  );
  assert.deepEqual(
    upgradeHeaderRowsVisibilityForLayout({ row2: true, row3: true, row4: true, row5: true }, cloneDefaultHeaderLayout()),
    { row2: true, row3: true, row4: true, row5: true }
  );

  // 2. Customized legacy 4-row layout preserves user DnD placements in row5_left / row5_right and inserts missing items into their new default zones
  const customLegacy4Row = {
    row1: ['hdr-logo', 'hdr-quick-voice', 'hdr-agenda-label', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements'],
    row2: ['hdr-new-element', 'hdr-select-views'],
    row3: ['hdr-exit-save', 'hdr-cloud-auth', 'hdr-sync-badge'],
    row4_left: ['hdr-hide-completed', 'hdr-hide-occurrences', 'hdr-select-all', 'hdr-succinct-tree', 'hdr-dnd-nesting'],
    row4_right: ['hdr-regex-quick', 'hdr-main-menu'],
  };
  const migratedCustom = normalizeHeaderLayout(customLegacy4Row);
  assert.equal(migratedCustom.row1[1], 'hdr-quick-voice');
  assert.equal(migratedCustom.row1[2], 'hdr-agenda-selector');
  assert.deepEqual(migratedCustom.row1_right, [
    'hdr-row-visibility',
  ]);
  assert.deepEqual(migratedCustom.row2, ['hdr-new-element', 'hdr-select-views']);
  assert.deepEqual(migratedCustom.row3, [
    'hdr-exit-save',
    'hdr-storage-auth',
    'hdr-sync-badge',
    'hdr-toggle-expand-all',
    'hdr-frame-height',
    'hdr-font-size',
    'hdr-display-sizes',
  ]);
  assert.deepEqual(migratedCustom.row3_right, [
    'hdr-multifilter',
    'hdr-custom-sort',
  ]);
  assert.deepEqual(migratedCustom.row5_left, [
    'hdr-hide-completed',
    'hdr-hide-occurrences',
    'hdr-select-all',
    'hdr-succinct-tree',
    'hdr-dnd-nesting',
  ]);
  assert.deepEqual(migratedCustom.row5_right, ['hdr-main-menu']);
});

test('v1.6.3.1 Header Rows Visibility: default folded rows 2 & 5, individual folding of rows 2..5, row1 immunity, and CSV persistence round-trip', () => {
  assert.deepEqual(COLLAPSIBLE_HEADER_ROW_IDS, ['row2', 'row3', 'row4', 'row5']);
  assert.deepEqual(DEFAULT_HEADER_ROWS_VISIBILITY, { row2: false, row3: true, row4: true, row5: false });
  assert.deepEqual(cloneDefaultHeaderRowsVisibility(), DEFAULT_HEADER_ROWS_VISIBILITY);
  assert.equal(countVisibleCollapsibleHeaderRows(null), 2);

  // Unfold row2 & row5 and fold row3 & row4 individually; attempting to pass row1 is safely ignored
  let vis = toggleHeaderRowVisibility(null, 'row2', true);
  vis = toggleHeaderRowVisibility(vis, 'row5', true);
  vis = toggleHeaderRowVisibility(vis, 'row3', false);
  vis = toggleHeaderRowVisibility(vis, 'row4', false);
  vis = toggleHeaderRowVisibility(vis, 'row1', false);
  assert.deepEqual(vis, { row2: true, row3: false, row4: false, row5: true });
  assert.equal('row1' in vis, false);
  assert.equal(countVisibleCollapsibleHeaderRows(vis), 2);

  // Fold all / unfold all helpers
  assert.deepEqual(setAllHeaderRowsVisibility(false), { row2: false, row3: false, row4: false, row5: false });
  assert.deepEqual(setAllHeaderRowsVisibility(true), { row2: true, row3: true, row4: true, row5: true });

  // CSV serialization + ZipLocalSync.normalizeIncomingParametres round-trip
  const serializedVis = serializeHeaderRowsVisibilityParam(vis);
  const csv = serializeTableToStandardCsv(
    [
      {
        liste_nom: 'Travail',
        liste_fichier: 'Travail.zip',
        header_rows_visibility: serializedVis,
      },
    ],
    TABLE_DEFAULT_COLUMNS.parametres
  );
  const parsedRows = parseUniversalCsv(csv);
  assert.equal(parsedRows.length, 1);
  assert.deepEqual(parseHeaderRowsVisibilityParam(parsedRows[0].header_rows_visibility), vis);

  const normalizedParams = ZipLocalSync.normalizeIncomingParametres(
    parsedRows[0],
    'Travail',
    {
      liste_nom: 'Travail',
      liste_fichier: 'Travail.zip',
      dernier_mois: 10,
      interface_mode: 'succinct',
      langue: 'fr',
      suppression_jours: 7,
      notifications_actives: true,
      notifications_muette: false,
      '1er_jour_semaine': 'Lundi',
      sauvegarde_auto_delai_minutes: 5,
      theme: 'sombre',
    }
  );
  assert.deepEqual(normalizedParams.header_rows_visibility, vis);
});

test('Synchronized custom_sort_config: normalization, reset detection, CSV round-trip, and multi-device merge', () => {
  assert.equal(isDefaultSortConfig(DEFAULT_SORT_CONFIG), true);
  assert.equal(isDefaultSortConfig(null), true);
  assert.equal(
    isDefaultSortConfig([
      ...DEFAULT_SORT_CONFIG,
      { field: 'statut', direction: 'asc' },
      { field: 'duree_prevue', direction: 'asc' },
    ]),
    true
  );

  const customSort = normalizeCustomSortConfig([
    { field: 'priorite', direction: 'desc' },
    { field: 'titre_element', direction: 'desc' },
  ]);
  assert.equal(isDefaultSortConfig(customSort), false);
  assert.equal(customSort[0].field, 'priorite');
  assert.equal(customSort[0].direction, 'desc');
  assert.equal(customSort[1].field, 'titre_element');
  assert.equal(customSort[1].direction, 'desc');
  // Remaining default fields are appended automatically without duplicates
  assert.ok(customSort.some((r) => r.field === 'date_prevue'));

  // CSV serialization & ZipLocalSync round-trip
  const csv = serializeTableToStandardCsv(
    [
      {
        liste_nom: 'Travail',
        liste_fichier: 'Travail.zip',
        custom_sort_config: serializeCustomSortConfigParam(customSort),
      },
    ],
    TABLE_DEFAULT_COLUMNS.parametres
  );
  const parsed = parseUniversalCsv(csv);
  assert.deepEqual(parseCustomSortConfigParam(parsed[0].custom_sort_config), customSort);

  // Cloud merge propagates local offline custom_sort_config changes and resets
  const baseParams: Parametres = {
    liste_nom: 'Travail',
    liste_fichier: 'Travail.zip',
    interface_mode: 'étendu',
    langue: 'fr',
    suppression_jours: 7,
    notifications_actives: true,
    notifications_muette: false,
    '1er_jour_semaine': 'Lundi',
    sauvegarde_auto_delai_minutes: 5,
    theme: 'sombre',
  };
  const mergeCustom = mergeAgendaStateForRemoteSync(
    { parametres: { ...baseParams, custom_sort_config: customSort }, personnes: [], elements: [] },
    { parametres: baseParams, personnes: [], elements: [] },
    true
  );
  assert.equal(mergeCustom.needsRemotePush, true);
  assert.deepEqual(mergeCustom.merged.parametres.custom_sort_config, customSort);

  // Resetting to DEFAULT_SORT_CONFIG locally overwrites remote customSort on sync
  const mergeReset = mergeAgendaStateForRemoteSync(
    { parametres: { ...baseParams, custom_sort_config: DEFAULT_SORT_CONFIG }, personnes: [], elements: [] },
    { parametres: { ...baseParams, custom_sort_config: customSort }, personnes: [], elements: [] },
    true
  );
  assert.equal(mergeReset.needsRemotePush, true);
  assert.equal(isDefaultSortConfig(mergeReset.merged.parametres.custom_sort_config), true);
});

test('Criteria groups default alphabetical order, Drag-and-Drop reordering, reset to A->Z, and dynamic propagation to multi-criteria filter & element categories', () => {
  const defaults = createDefaultReferenceTables();

  // 1. All 3 reference groups are sorted alphabetically by default and NOT flagged as customOrder
  assert.equal(isRefTableCustomOrdered(defaults.priorites), false);
  assert.equal(isRefTableCustomOrdered(defaults.statuts), false);
  assert.equal(isRefTableCustomOrdered(defaults.categories), false);

  assert.deepEqual(
    defaults.priorites.map((p) => p.nom),
    ['Important', 'Normale', 'Super Critique', 'Urgent']
  );
  assert.deepEqual(
    defaults.statuts.map((s) => s.nom),
    ['Activé', 'Bloqué', 'En attente', 'Nouveau', 'Reporté', 'Supprimé', 'Terminé']
  );
  assert.deepEqual(
    defaults.categories.map((c) => c.nom),
    ['Administratif', 'Général', 'Personnel', 'Projet', 'Travail']
  );

  // 2. Zero regression on element priority sorting even with alphabetical priorites
  const pElements: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, date_prevue: '2026-11-20', priorite: 'Normale', statut: 'Active' },
    { ...mockElements[0], id_element: 2, date_prevue: '2026-11-20', priorite: 'Super Critique', statut: 'Active' },
    { ...mockElements[0], id_element: 3, date_prevue: '2026-11-20', priorite: 'Urgent', statut: 'Active' },
    { ...mockElements[0], id_element: 4, date_prevue: '2026-11-20', priorite: 'Important', statut: 'Active' },
  ];
  const sortedByDefault = sortElements(pElements);
  assert.deepEqual(
    sortedByDefault.map((t) => t.priorite),
    ['Super Critique', 'Urgent', 'Important', 'Normale']
  );

  // 3. Reorder Catégories & Statuts via Drag-and-Drop
  let reorderedCats = reorderRefTableItems(defaults.categories, 'cat_travail', 'cat_administratif', 'before');
  reorderedCats = reorderRefTableItems(reorderedCats, 'cat_projet', 'cat_administratif', 'before');
  assert.equal(isRefTableCustomOrdered(reorderedCats), true);
  assert.deepEqual(
    reorderedCats.map((c) => c.nom),
    ['Travail', 'Projet', 'Administratif', 'Général', 'Personnel']
  );

  const reorderedStats = reorderRefTableItems(defaults.statuts, 'stat_termine', 'stat_active', 'before');
  assert.equal(isRefTableCustomOrdered(reorderedStats), true);
  assert.equal(reorderedStats[0].nom, 'Terminé');

  // 4. Multi-criteria filter groups & element category ordering reflect exact custom order
  const customRefs = {
    ...defaults,
    categories: reorderedCats,
    statuts: reorderedStats,
  };
  const filterGroups = buildMultiCriteriaGroups(customRefs, []);
  const catGroup = filterGroups.find((g) => g.key === 'categories')!;
  const statGroup = filterGroups.find((g) => g.key === 'statuts')!;
  assert.deepEqual(
    catGroup.options.map((o) => o.label),
    ['Sans catégorie', 'Travail', 'Projet', 'Administratif', 'Général', 'Personnel']
  );
  assert.equal(statGroup.options[0].label, 'Terminé');

  // AgendaElement multi-category display order follows categories reference table
  assert.deepEqual(
    orderElementCategoryIdsByRefTable(['cat_administratif', 'cat_travail', 'cat_projet'], reorderedCats),
    ['cat_travail', 'cat_projet', 'cat_administratif']
  );

  // 5. Resetting single group or all groups restores alphabetical order everywhere
  const resetCats = resetRefTableOrderToAlphabetical(reorderedCats);
  assert.equal(isRefTableCustomOrdered(resetCats), false);
  assert.deepEqual(
    resetCats.map((c) => c.nom),
    ['Administratif', 'Général', 'Personnel', 'Projet', 'Travail']
  );

  const resetAll = resetAllRefTablesOrderToAlphabetical(customRefs);
  assert.equal(isRefTableCustomOrdered(resetAll.statuts), false);
  assert.equal(resetAll.statuts[0].nom, 'Activé');
  assert.deepEqual(
    orderElementCategoryIdsByRefTable(['cat_travail', 'cat_administratif', 'cat_projet'], resetAll.categories),
    ['cat_administratif', 'cat_projet', 'cat_travail']
  );
});

test('resolveElementCriterionColorMeta preserves zero-regression priority colors and dynamically computes Statut, multi-Catégorie, and neutral fallbacks', () => {
  assert.equal(DEFAULT_ELEMENT_COLOR_CRITERION, 'priorites');
  assert.deepEqual(ALL_ELEMENT_COLOR_CRITERIA, ['priorites', 'statuts', 'categories']);
  assert.equal(normalizeElementColorCriterion(undefined), 'priorites');
  assert.equal(normalizeElementColorCriterion('Statut'), 'statuts');
  assert.equal(normalizeElementColorCriterion('Périodicité'), 'priorites');
  assert.equal(normalizeElementColorCriterion('Catégorie'), 'categories');
  assert.equal(getElementColorCriterionLabel('categories'), 'Catégorie');

  const refs = createDefaultReferenceTables();
  // Custom Drag-and-Drop order on categories: Projet (#8b5cf6) BEFORE Travail (#3b82f6)
  refs.categories = [
    { id: 'cat_projet', nom: 'Projet', couleur: '#8b5cf6', ordre: 1, customOrder: true },
    { id: 'cat_travail', nom: 'Travail', couleur: '#3b82f6', ordre: 2, customOrder: true },
    { id: 'cat_admin', nom: 'Administratif', couleur: '#f59e0b', ordre: 3, customOrder: true },
  ];
  refs.statuts = [
    { id: 'stat_active', nom: 'Active', couleur: '#10b981', ordre: 1, systemCode: 'active' },
    { id: 'stat_blocage', nom: 'Blocage', couleur: '#ef4444', ordre: 2, systemCode: 'blocage' },
    { id: 'stat_termine', nom: 'Terminé', couleur: '#64748b', ordre: 3, systemCode: 'termine' },
  ];

  const multiCatElement: AgendaElement = {
    id_element: 42,
    titre_element: 'Refonte architecture design system',
    date_prevue: '2026-11-20',
    priorite: 'Urgent',
    statut: 'Blocage',
    statutId: 'stat_blocage',
    recurrence_unit: 'semaine',
    // Stored in reverse order on element, must resolve according to refs.categories custom order (Projet first!)
    categoryIds: ['cat_travail', 'cat_projet'],
    categorieId: 'cat_travail',
    selection: false,
    duree_prevue: 60,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
  };

  // 1. Default mode 'priorites' -> exact match with legacy getPriorityColor / getDailyElementDisplayColor / getElementTreeTitleColor
  const prioMeta = resolveElementCriterionColorMeta(multiCatElement, {
    criterion: 'priorites',
    todayStr: '2026-11-18',
    isDarkTheme: true,
    nodeKind: 'leaf',
    refTables: refs,
  });
  assert.equal(prioMeta.criterion, 'priorites');
  assert.equal(prioMeta.hasCriterionColor, true);
  assert.equal(prioMeta.accentHex, getPriorityColor(multiCatElement, '2026-11-18', true, refs));
  assert.equal(prioMeta.borderColor, getDailyElementDisplayColor(multiCatElement, '2026-11-18', true, refs));
  assert.equal(prioMeta.titleColor, getElementTreeTitleColor(multiCatElement, '2026-11-18', true, 'leaf', refs));

  // 2. Mode 'statuts' -> uses Blocage (#ef4444)
  const statMeta = resolveElementCriterionColorMeta(multiCatElement, {
    criterion: 'statuts',
    todayStr: '2026-11-18',
    isDarkTheme: true,
    nodeKind: 'leaf',
    refTables: refs,
  });
  assert.equal(statMeta.hasCriterionColor, true);
  assert.equal(statMeta.label, 'Blocage');
  assert.equal(statMeta.accentHex, '#ef4444');
  assert.equal(statMeta.borderColor, '#ef4444');

  // 3. Mode 'categories' with multiple categories -> picks Projet (#8b5cf6) first per custom order + multi-stop stripe gradient
  const catMeta = resolveElementCriterionColorMeta(multiCatElement, {
    criterion: 'categories',
    todayStr: '2026-11-18',
    isDarkTheme: true,
    nodeKind: 'leaf',
    refTables: refs,
  });
  assert.equal(catMeta.hasCriterionColor, true);
  assert.equal(catMeta.label, 'Projet, Travail');
  assert.equal(catMeta.accentHex, '#8b5cf6');
  assert.deepEqual(catMeta.secondaryHexes, ['#8b5cf6', '#3b82f6']);
  assert.match(catMeta.stripeBackground, /linear-gradient\(to bottom, #8b5cf6 0\.00%, #8b5cf6 50\.00%, #3b82f6 50\.00%, #3b82f6 100\.00%\)/);

  // 5. Mode 'categories' with NO category -> clean neutral fallback
  const uncategorizedElement: AgendaElement = {
    ...multiCatElement,
    id_element: 43,
    categoryIds: [],
    categorieId: null,
  };
  const neutralDark = resolveElementCriterionColorMeta(uncategorizedElement, {
    criterion: 'categories',
    todayStr: '2026-11-18',
    isDarkTheme: true,
    nodeKind: 'leaf',
    refTables: refs,
  });
  assert.equal(neutralDark.hasCriterionColor, false);
  assert.equal(neutralDark.label, 'Sans catégorie');
  assert.equal(neutralDark.titleColor, '#cbd5e1');
  assert.equal(neutralDark.borderColor, '#475569');

  const neutralLight = resolveElementCriterionColorMeta(uncategorizedElement, {
    criterion: 'categories',
    todayStr: '2026-11-18',
    isDarkTheme: false,
    nodeKind: 'leaf',
    refTables: refs,
  });
  assert.equal(neutralLight.hasCriterionColor, false);
  assert.equal(neutralLight.titleColor, '#475569');
  assert.equal(neutralLight.borderColor, '#94a3b8');

  // 6. Contrast readability helper adapts very dark colors on dark theme & very pale colors on light theme
  const lightenedOnDark = ensureReadableElementTextColor('#1e1b4b', true, 'leaf');
  assert.notEqual(lightenedOnDark, '#1e1b4b');
  const darkenedOnLight = ensureReadableElementTextColor('#fef08a', false, 'leaf');
  assert.notEqual(darkenedOnLight, '#fef08a');
  assert.equal(buildMultiColorStripeGradient(['#10b981']), '#10b981');
});

test('element_color_criterion round-trips through CSV/ZIP and propagates in mergeAgendaStateForRemoteSync, and header row labels match streamlined format', () => {
  // Header row choice labels
  assert.equal(HEADER_ROW_CHOICE_LABELS.row1, 'Ligne 1 (toujours visible)');
  assert.equal(formatHeaderRowChoiceLabel(1), 'Ligne 1 (toujours visible)');
  assert.equal(formatHeaderRowChoiceLabel(2), 'Ligne 2');
  assert.equal(formatHeaderRowChoiceLabel(3), 'Ligne 3');
  assert.equal(formatHeaderRowChoiceLabel(4), 'Ligne 4');
  assert.equal(formatHeaderRowChoiceLabel(5), 'Ligne 5');

  // CSV round-trip of element_color_criterion
  assert.ok(TABLE_DEFAULT_COLUMNS.parametres.includes('element_color_criterion'));
  const baseParam: Parametres = {
    liste_nom: 'Mon Agenda',
    interface_mode: 'étendu',
    langue: 'fr',
    suppression_jours: 7,
    notifications_actives: true,
    notifications_muette: false,
    '1er_jour_semaine': 'Lundi',
    sauvegarde_auto_delai_minutes: 5,
    theme: 'sombre',
    element_color_criterion: 'categories',
  };
  const normalizedParams = ZipLocalSync.normalizeIncomingParametres(
    {
      liste_nom: 'Mon Agenda',
      theme: 'sombre',
      element_color_criterion: 'categories',
    },
    'Mon Agenda',
    { ...baseParam, element_color_criterion: 'priorites' }
  );
  assert.equal(normalizedParams.element_color_criterion, 'categories');

  // Remote merge detects local element_color_criterion change and requests push
  const merged = mergeAgendaStateForRemoteSync(
    { elements: [], personnes: [], parametres: baseParam },
    { elements: [], personnes: [], parametres: { ...baseParam, element_color_criterion: 'priorites' } },
    true
  );
  assert.equal(merged.needsRemotePush, true);
  assert.equal(merged.merged.parametres.element_color_criterion, 'categories');
});

test('locked row1_right fold/unfold icon, previous 5-row default migration, and cloud sync of header_layout & header_rows_visibility', () => {
  assert.equal(LOCKED_HEADER_RIGHT_ITEM_ID, 'hdr-row-visibility');
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row1_right, [
    'hdr-row-visibility',
  ]);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row3_right, [
    'hdr-multifilter',
    'hdr-custom-sort',
  ]);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row5_left, []);
  assert.deepEqual(DEFAULT_HEADER_LAYOUT.row5_right, []);

  // 1. Attempting to drag/move hdr-row-visibility is strictly blocked
  const afterAttemptedVisibilityMove = moveHeaderItemInLayout(null, 'hdr-row-visibility', 'row2', {
    position: 'end',
  });
  assert.equal(
    afterAttemptedVisibilityMove.row1_right[afterAttemptedVisibilityMove.row1_right.length - 1],
    'hdr-row-visibility'
  );
  assert.equal(afterAttemptedVisibilityMove.row2.includes('hdr-row-visibility'), false);

  // 2. Dropping another item onto row1_right or targeting hdr-row-visibility inserts right before hdr-row-visibility (which remains last)
  const afterDropOnRow1Right = moveHeaderItemInLayout(null, 'hdr-quick-voice', 'row1_right', {
    targetItemId: 'hdr-row-visibility',
    position: 'after',
  });
  assert.deepEqual(afterDropOnRow1Right.row1_right, [
    'hdr-quick-voice',
    'hdr-row-visibility',
  ]);

  // 3. Untouched previous 5-row split default (row5_right: ['hdr-main-menu']) auto-upgrades to the new 5-row default
  const upgradedFromPrevSplit = normalizeHeaderLayout({
    row1: [
      'hdr-logo',
      'hdr-agenda-label',
      'hdr-agenda-selector',
      'hdr-rename-agenda',
      'hdr-total-elements',
    ],
    row1_right: ['hdr-row-visibility'],
    row2: ['hdr-select-views', 'hdr-new-element', 'hdr-regex-quick', 'hdr-quick-voice'],
    row3: ['hdr-exit-save', 'hdr-cloud-auth', 'hdr-sync-badge'],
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
  });
  assert.deepEqual(upgradedFromPrevSplit, cloneDefaultHeaderLayout());

  // 3b. Untouched previous 5-row left-aligned default (row5_left ending with 'hdr-main-menu') also auto-upgrades cleanly
  const upgradedFromPrevLeft = normalizeHeaderLayout({
    row1: [
      'hdr-logo',
      'hdr-agenda-label',
      'hdr-agenda-selector',
      'hdr-rename-agenda',
      'hdr-total-elements',
    ],
    row1_right: ['hdr-row-visibility'],
    row2: ['hdr-select-views', 'hdr-new-element', 'hdr-regex-quick', 'hdr-quick-voice'],
    row3: ['hdr-exit-save', 'hdr-cloud-auth', 'hdr-sync-badge'],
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
  });
  assert.deepEqual(upgradedFromPrevLeft, cloneDefaultHeaderLayout());

  // 4. Tampered layout putting hdr-row-visibility in row2 keeps hdr-row-visibility locked last in row1_right
  const sanitizedTampered = normalizeHeaderLayout({
    row1: ['hdr-logo', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements'],
    row1_right: ['hdr-main-menu'],
    row2: ['hdr-row-visibility', 'hdr-exit-save', 'hdr-cloud-auth', 'hdr-sync-badge'],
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
    row4_center: ['hdr-select-views'],
    row4_right: ['hdr-new-element'],
    row5_left: [],
    row5_right: [],
  });
  assert.equal(
    sanitizedTampered.row1_right[sanitizedTampered.row1_right.length - 1],
    'hdr-row-visibility'
  );
  assert.equal(sanitizedTampered.row2.includes('hdr-row-visibility'), false);
  assert.equal(sanitizedTampered.row1_right.includes('hdr-main-menu'), true);

  // 5. Cloud sync propagates header_layout and header_rows_visibility in parametres
  const baseParam: Parametres = {
    liste_nom: 'Mon Agenda',
    interface_mode: 'étendu',
    langue: 'fr',
    suppression_jours: 7,
    notifications_actives: true,
    notifications_muette: false,
    '1er_jour_semaine': 'Lundi',
    sauvegarde_auto_delai_minutes: 5,
    theme: 'sombre',
    header_layout: afterDropOnRow1Right,
    header_rows_visibility: { row2: true, row3: false, row4: true, row5: true },
  };
  const merged = mergeAgendaStateForRemoteSync(
    { elements: [], personnes: [], parametres: baseParam },
    {
      elements: [],
      personnes: [],
      parametres: {
        ...baseParam,
        header_layout: cloneDefaultHeaderLayout(),
        header_rows_visibility: cloneDefaultHeaderRowsVisibility(),
      },
    },
    true
  );
  assert.equal(merged.needsRemotePush, true);
  assert.deepEqual(merged.merged.parametres.header_layout, afterDropOnRow1Right);
  assert.deepEqual(merged.merged.parametres.header_rows_visibility, {
    row2: true,
    row3: false,
    row4: true,
    row5: true,
  });
});

test('ensureValidPersonnesList deduplicates actors, filters invalid IDs, and guarantees a fallback actor', () => {
  const emptyFallback = ensureValidPersonnesList([]);
  assert.equal(emptyFallback.length, 1);
  assert.equal(emptyFallback[0].id_personne, 1);
  assert.equal(emptyFallback[0].prenom, 'Utilisateur');

  const messy: Array<Partial<Personne>> = [
    { id_personne: 0, prenom: 'Invalide' },
    { id_personne: -3, prenom: 'Negatif' },
    { id_personne: 2, prenom: 'Sophie', nom: 'Martin', role: 'Responsable' },
    { id_personne: 2, prenom: 'Doublon', role: 'Autre' },
    { id_personne: 1, prenom: 'Alice', role: '' },
  ];
  const cleaned = ensureValidPersonnesList(messy);
  assert.deepEqual(
    cleaned.map((p) => [p.id_personne, p.prenom, p.role]),
    [
      [1, 'Alice', 'Contact'],
      [2, 'Sophie', 'Responsable'],
    ]
  );
});

test('deletePersonneWithReassignment blocks last actor deletion, reassigns id_responsable, and clears secondary FKs', () => {
  const actors: Personne[] = [
    { id_personne: 1, type_acteur: 1, prenom: 'Alice', role: 'Responsable' },
    { id_personne: 2, type_acteur: 2, prenom: 'Sophie', nom: 'Martin', role: 'Exécutant' },
  ];
  const elements: AgendaElement[] = [
    {
      ...mockElements[0],
      id_element: 10,
      id_responsable: 2,
      id_demandeur: 2,
      id_executant: 1,
      id_fournisseur: 2,
      id_sous_traitant: 2,
    },
    {
      ...mockElements[1],
      id_element: 11,
      id_responsable: 1,
      id_executant: 2,
    },
  ];

  // Deleting actor #2 reassigns element #10 id_responsable -> 1 and clears optional FKs referencing #2
  const res = deletePersonneWithReassignment(actors, elements, 2);
  assert.equal(res.ok, true);
  assert.equal(res.fallbackPersonId, 1);
  assert.equal(res.reassignedResponsibleCount, 1);
  assert.equal(res.clearedOptionalRefsCount, 4);
  assert.deepEqual(res.personnes.map((p) => p.id_personne), [1]);

  const t10 = res.elements.find((t) => t.id_element === 10)!;
  assert.equal(t10.id_responsable, 1);
  assert.equal(t10.id_demandeur, null);
  assert.equal(t10.id_executant, 1);
  assert.equal(t10.id_fournisseur, null);
  assert.equal(t10.id_sous_traitant, null);

  const t11 = res.elements.find((t) => t.id_element === 11)!;
  assert.equal(t11.id_responsable, 1);
  assert.equal(t11.id_executant, null);

  // Deleting the sole remaining actor is blocked cleanly
  const blocked = deletePersonneWithReassignment(res.personnes, res.elements, 1);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'last_person');
  assert.equal(blocked.personnes.length, 1);
});

test('sanitizeAgendaRelationalIntegrity repairs orphan person FKs, orphan/self parentId, and parentId cycles', () => {
  const people: Personne[] = [{ id_personne: 3, type_acteur: 2, prenom: 'Marc', role: 'Responsable' }];
  const cyclicAndOrphanElements: AgendaElement[] = [
    {
      ...mockElements[0],
      id_element: 1,
      id_responsable: 99, // orphan -> repaired to 3
      id_demandeur: 99, // orphan -> cleared to null
      parentId: 2, // cycle 1 <-> 2
      id_element_parent: 999, // orphan -> cleared to null
    },
    {
      ...mockElements[1],
      id_element: 2,
      id_responsable: 3,
      parentId: 1, // cycle 2 <-> 1
    },
    {
      ...mockElements[2],
      id_element: 3,
      id_responsable: 0, // invalid -> repaired to 3
      parentId: 3, // self-parent -> cleared to null
    },
    {
      ...mockElements[0],
      id_element: 4,
      id_responsable: 3,
      parentId: 888, // non-existent parent -> cleared to null
    },
  ];

  const sanitized = sanitizeAgendaRelationalIntegrity({
    personnes: people,
    elements: cyclicAndOrphanElements,
  });

  const t1 = sanitized.elements.find((t) => t.id_element === 1)!;
  const t2 = sanitized.elements.find((t) => t.id_element === 2)!;
  const t3 = sanitized.elements.find((t) => t.id_element === 3)!;
  const t4 = sanitized.elements.find((t) => t.id_element === 4)!;

  assert.equal(t1.id_responsable, 3);
  assert.equal(t1.id_demandeur, null);
  assert.equal(t1.id_element_parent, null);
  assert.equal(t3.id_responsable, 3);
  assert.equal(t3.parentId, null);
  assert.equal(t4.parentId, null);
  // Cycle between 1 and 2 must be broken (at least one has parentId === null)
  assert.equal(t1.parentId === 2 && t2.parentId === 1, false);
});

test('mergeAgendaStateForRemoteSync honors person/element deletion tombstones and detects FK/actor field updates', () => {
  const baseParams: Parametres = {
    liste_nom: 'Agenda Mobile',
    interface_mode: 'étendu',
    langue: 'fr',
    suppression_jours: 7,
    notifications_actives: true,
    notifications_muette: false,
    '1er_jour_semaine': 'Lundi',
    sauvegarde_auto_delai_minutes: 5,
    theme: 'sombre',
  };

  const cloudPeople: Personne[] = [
    { id_personne: 1, type_acteur: 1, prenom: 'Alice', role: 'Responsable' },
    { id_personne: 2, type_acteur: 2, prenom: 'Sophie', role: 'Exécutant' },
  ];
  const cloudElements: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, id_responsable: 2, id_demandeur: 2 },
    { ...mockElements[1], id_element: 2, id_responsable: 1 },
  ];

  // Smartphone deleted person #2 and element #2 locally, then tapped manual sync
  const localAfterDelete = deletePersonneWithReassignment(
    cloudPeople,
    cloudElements.filter((t) => t.id_element !== 2),
    2
  );

  const mergedRes = mergeAgendaStateForRemoteSync(
    {
      parametres: baseParams,
      personnes: localAfterDelete.personnes,
      elements: localAfterDelete.elements,
      deletedPersonIds: [2],
      deletedElementIds: [2],
    },
    {
      parametres: baseParams,
      personnes: cloudPeople,
      elements: cloudElements,
    },
    true
  );

  assert.equal(mergedRes.needsRemotePush, true);
  // Deleted person #2 and deleted element #2 are NEVER resurrected from remote!
  assert.deepEqual(mergedRes.merged.personnes.map((p) => p.id_personne), [1]);
  assert.deepEqual(mergedRes.merged.elements.map((t) => t.id_element), [1]);
  assert.equal(mergedRes.merged.elements[0].id_responsable, 1);
  assert.equal(mergedRes.merged.elements[0].id_demandeur, null);

  // Changing ONLY id_responsable on an element or role/entreprise on a person also triggers needsRemotePush
  const fkChangeRes = mergeAgendaStateForRemoteSync(
    {
      parametres: baseParams,
      personnes: [
        cloudPeople[0],
        { ...cloudPeople[1], entreprise: 'ACME Mobile' },
      ],
      elements: [
        { ...cloudElements[0], id_responsable: 1 },
        cloudElements[1],
      ],
    },
    {
      parametres: baseParams,
      personnes: cloudPeople,
      elements: cloudElements,
    },
    true
  );
  assert.equal(fkChangeRes.needsRemotePush, true);
  assert.equal(fkChangeRes.merged.elements.find((t) => t.id_element === 1)?.id_responsable, 1);
  assert.equal(fkChangeRes.merged.personnes.find((p) => p.id_personne === 2)?.entreprise, 'ACME Mobile');
});

test('Responsive header alignment mode: smartphone-split (<= 640px) vs wide-left (> 640px) preserves shared remote layout', () => {
  assert.equal(HEADER_SMARTPHONE_MAX_WIDTH_PX, 640);

  // Smartphones (portrait & compact widths <= 640px) keep default split/centered/right layout
  for (const w of [320, 360, 375, 390, 412, 430, 480, 640, 0, Number.NaN]) {
    assert.equal(
      resolveHeaderViewportAlignmentMode(w),
      'smartphone-split',
      `expected smartphone-split for width ${w}`
    );
  }

  // Tablets & computers (> 640px) automatically align all header rows & zones to the left from startup
  for (const w of [641, 768, 820, 1024, 1280, 1440, 1920, 2560]) {
    assert.equal(
      resolveHeaderViewportAlignmentMode(w),
      'wide-left',
      `expected wide-left for width ${w}`
    );
  }

  // Underlying persisted header_layout stays identical across smartphone & PC (no cross-device remote overwrite)
  const defaultLayout = cloneDefaultHeaderLayout();
  assert.deepEqual(normalizeHeaderLayout(defaultLayout), defaultLayout);
  assert.equal(
    defaultLayout.row1_right[defaultLayout.row1_right.length - 1],
    LOCKED_HEADER_RIGHT_ITEM_ID
  );
  assert.deepEqual(defaultLayout.row4_left, ['hdr-main-menu']);
  assert.deepEqual(defaultLayout.row4_center, ['hdr-select-views']);
  assert.deepEqual(defaultLayout.row4_right, ['hdr-new-element', 'hdr-quick-voice']);
});

test('AgendaElement sorting dynamically reflects user-defined criteria order in Paramètres (Priorités, Statuts, Périodicités, Catégories) and migrates legacy default sort config', () => {
  const baseRefs = createDefaultReferenceTables();

  // 1. Legacy 7-item default sort config transparently upgrades to new 9-item DEFAULT_SORT_CONFIG
  const legacySavedDefault = [
    { field: 'date_prevue', direction: 'asc' },
    { field: 'ordre', direction: 'asc' },
    { field: 'priorite', direction: 'desc' },
    { field: 'titre_element', direction: 'asc' },
    { field: 'periode', direction: 'asc' },
    { field: 'desc', direction: 'asc' },
    { field: 'notes', direction: 'asc' },
  ];
  const upgraded = normalizeCustomSortConfig(legacySavedDefault);
  assert.deepEqual(upgraded, DEFAULT_SORT_CONFIG);
  assert.equal(isDefaultSortConfig(legacySavedDefault), true);
  assert.equal(
    isDefaultSortConfig([
      ...legacySavedDefault,
      { field: 'statut', direction: 'asc' },
      { field: 'duree_prevue', direction: 'asc' },
    ]),
    true
  );

  // 2. Priorités: un-customized A->Z keeps Super Critique > Urgent > Important > Normale;
  //    reordering Priorités in Paramètres (e.g. Normale -> Important -> Urgent -> Super Critique) immediately drives sortElements!
  const sameDay = '2026-11-25';
  const mkElement = (id: number, overrides: Partial<AgendaElement>): AgendaElement => ({
    id_element: id,
    titre_element: `Élément ${id}`,
    date_prevue: sameDay,
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut: 'Active',
    statutId: 'stat_active',
    categorieId: null,
    categoryIds: [],
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
    ...overrides,
  });

  const prioElements: AgendaElement[] = [
    mkElement(1, { titre_element: 'Zêta Normale', priorite: 'Normale', prioriteId: 'prio_normale' }),
    mkElement(2, { titre_element: 'Alpha Super Critique', priorite: 'Super Critique', prioriteId: 'prio_super_critique' }),
    mkElement(3, { titre_element: 'Bêta Important', priorite: 'Important', prioriteId: 'prio_important' }),
    mkElement(4, { titre_element: 'Gamma Urgent', priorite: 'Urgent', prioriteId: 'prio_urgent' }),
  ];

  assert.deepEqual(
    sortElements(prioElements, DEFAULT_SORT_CONFIG, undefined, baseRefs).map((t) => t.priorite),
    ['Super Critique', 'Urgent', 'Important', 'Normale']
  );

  // User reorders Priorités in Paramètres: Normale (#1), Important (#2), Urgent (#3), Super Critique (#4)
  let customPriorites = reorderRefTableItems(baseRefs.priorites, 'prio_normale', 'prio_important', 'before');
  customPriorites = reorderRefTableItems(customPriorites, 'prio_urgent', 'prio_super_critique', 'before');
  assert.deepEqual(
    customPriorites.map((p) => p.nom),
    ['Normale', 'Important', 'Urgent', 'Super Critique']
  );
  const refsCustomPrio = { ...baseRefs, priorites: customPriorites };
  assert.equal(getPrioritySortWeight(prioElements[0], refsCustomPrio), 4);
  assert.equal(getPrioritySortWeight(prioElements[1], refsCustomPrio), 1);

  assert.deepEqual(
    sortElements(prioElements, DEFAULT_SORT_CONFIG, undefined, refsCustomPrio).map((t) => t.priorite),
    ['Normale', 'Important', 'Urgent', 'Super Critique']
  );
  // Reversing direction to 'asc' reverses the Paramètres priority order (#4 -> #1)
  assert.deepEqual(
    sortElements(prioElements, [{ field: 'priorite', direction: 'asc' }], undefined, refsCustomPrio).map((t) => t.priorite),
    ['Super Critique', 'Urgent', 'Important', 'Normale']
  );
  // Resetting Priorités back to A->Z restores business hierarchy Super Critique > Urgent > Important > Normale
  const resetPrioRefs = { ...baseRefs, priorites: resetRefTableOrderToAlphabetical(customPriorites) };
  assert.deepEqual(
    sortElements(prioElements, DEFAULT_SORT_CONFIG, undefined, resetPrioRefs).map((t) => t.priorite),
    ['Super Critique', 'Urgent', 'Important', 'Normale']
  );

  // 3. Statuts: custom order in Paramètres breaks ties BEFORE titre_element, while 'Nouveau' stays pinned at top!
  let customStatuts = reorderRefTableItems(baseRefs.statuts, 'stat_reporte', 'stat_active', 'before');
  customStatuts = reorderRefTableItems(customStatuts, 'stat_en_attente', 'stat_active', 'before');
  const refsCustomStatuts = { ...baseRefs, statuts: customStatuts };
  const statusElements: AgendaElement[] = [
    mkElement(10, { titre_element: 'AAA Active', statut: 'Active', statutId: 'stat_active' }),
    mkElement(11, { titre_element: 'ZZZ Reporté', statut: 'Reporté', statutId: 'stat_reporte' }),
    mkElement(12, { titre_element: 'MMM En attente', statut: 'En attente', statutId: 'stat_en_attente' }),
    mkElement(13, { titre_element: 'TTT Nouveau', statut: 'Nouveau', statutId: 'stat_nouveau', date_prevue: '2026-12-31' }),
  ];
  // Even though 'AAA Active' comes first alphabetically by title, Paramètres order puts Reporté -> En attente -> Active, with Nouveau pinned #1!
  assert.equal(compareElementsByRefTableCriterion(statusElements[1], statusElements[0], 'statuts', refsCustomStatuts) < 0, true);
  assert.deepEqual(
    sortElements(statusElements, DEFAULT_SORT_CONFIG, undefined, refsCustomStatuts).map((t) => t.id_element),
    [13, 11, 12, 10]
  );

  // 4. Catégories: custom order in Paramètres (Projet -> Travail -> Personnel), multi-category elements, and uncategorized elements last
  let customCategories = reorderRefTableItems(baseRefs.categories, 'cat_projet', 'cat_administratif', 'before');
  customCategories = reorderRefTableItems(customCategories, 'cat_travail', 'cat_administratif', 'before');
  const refsCustomCats = { ...baseRefs, categories: customCategories };
  const catElements: AgendaElement[] = [
    mkElement(30, { titre_element: 'AAA Sans catégorie', categorieId: null, categoryIds: [] }),
    mkElement(31, { titre_element: 'BBB Administratif', categorieId: 'cat_administratif', categoryIds: ['cat_administratif'] }),
    mkElement(32, { titre_element: 'ZZZ Travail seul', categorieId: 'cat_travail', categoryIds: ['cat_travail'] }),
    mkElement(33, { titre_element: 'YYY Projet + Administratif', categorieId: 'cat_administratif', categoryIds: ['cat_administratif', 'cat_projet'] }),
  ];
  assert.equal(compareElementsByCategoriesCriterion(catElements[3], catElements[2], refsCustomCats) < 0, true);
  // Default tie-breaking (same date, same priority, same status, same periodicity):
  // #33 (has Projet = #1) -> #32 (Travail = #2) -> #31 (Administratif = #3) -> #30 (uncategorized last), beating alphabetical titles!
  assert.deepEqual(
    sortElements(catElements, DEFAULT_SORT_CONFIG, undefined, refsCustomCats).map((t) => t.id_element),
    [33, 32, 31, 30]
  );
  // Primary sort by categorie desc reverses the order
  assert.deepEqual(
    sortElements(catElements, [{ field: 'categorie', direction: 'desc' }], undefined, refsCustomCats).map((t) => t.id_element),
    [30, 31, 32, 33]
  );
});

test('Passe 2: dissociateVirtualOccurrence resets recurrence_unit to aucune so relational sync never reverts exception back to recurring', () => {
  const refs = createDefaultReferenceTables();
  const baseRecurring: AgendaElement = {
    id_element: 10,
    titre_element: 'Réunion hebdo',
    date_prevue: '2026-11-02',
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut: 'Active',
    statutId: 'stat_active',
    recurrence_unit: 'semaine',
    selection: false,
    duree_prevue: 30,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
  };

  const virtuals = generateVirtualRecurrences(
    [baseRecurring],
    new Date(2026, 10, 1),
    new Date(2026, 10, 20),
    { enabled: true, nonWorkingDays: ['Samedi', 'Dimanche'] },
    refs
  );
  assert.ok(virtuals.length >= 2, 'Must generate virtual weekly occurrences');

  const dissoc = dissociateVirtualOccurrence([baseRecurring], virtuals[0], {
    targetDate: '2026-11-10',
    refTables: refs,
  });
  assert.equal(dissoc.createdException.recurrence_unit, 'aucune');
  assert.equal(dissoc.createdException.recursif, false);

  const sanitized = sanitizeAgendaRelationalIntegrity({
    personnes: [{ id_personne: 1, nom: 'Dupont', prenom: 'Jean', role: 'Responsable', type_acteur: 1 }],
    elements: dissoc.elements,
    refTables: refs,
  });
  const afterSync = sanitized.elements.find((e) => e.id_element === dissoc.createdException.id_element)!;
  assert.equal(afterSync.recurrence_unit, 'aucune');
  assert.equal(afterSync.recursif, false);
});

test('Passe 2: generateVirtualRecurrences skips trashed elements and supports renamed reference table labels via systemCode', () => {
  const refs = createDefaultReferenceTables();
  refs.statuts = refs.statuts.map((s) =>
    s.systemCode === 'nouveau' ? { ...s, nom: 'À qualifier' } : s
  );
  refs.priorites = refs.priorites.map((pr) =>
    pr.systemCode === 'urgent' ? { ...pr, nom: 'Prioritaire' } : pr
  );

  const activeRenamedRecurring: AgendaElement = {
    id_element: 1,
    titre_element: 'Point client',
    date_prevue: '2026-11-02',
    priorite: 'Prioritaire',
    prioriteId: 'prio_urgent',
    statut: 'À qualifier',
    statutId: 'stat_nouveau',
    recurrence_unit: 'semaine',
    selection: false,
    duree_prevue: 15,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
  };
  const trashedRecurring: AgendaElement = {
    ...activeRenamedRecurring,
    id_element: 2,
    titre_element: 'Ancien point supprimé',
    isTrash: true,
  };

  const virtuals = generateVirtualRecurrences(
    [activeRenamedRecurring, trashedRecurring],
    new Date(2026, 10, 1),
    new Date(2026, 10, 20),
    { enabled: true, nonWorkingDays: ['Samedi', 'Dimanche'] },
    refs
  );
  assert.ok(virtuals.length >= 2);
  assert.equal(virtuals.every((v) => v.parent_element_id === 1), true, 'Trashed recurring element must never spawn virtual occurrences');

  // Critique & filterElements & daily display color also honor renamed systemCodes
  assert.equal(isElementCritique(activeRenamedRecurring, '2026-11-10', refs), true);
  assert.equal(getDailyElementDisplayColor(activeRenamedRecurring, '2026-11-10', false, refs), '#b45309');
  assert.equal(getDailyElementDisplayColor(activeRenamedRecurring, '2026-11-10', true, refs), '#fde047');
  const filteredNouvelles = filterElements([activeRenamedRecurring], 'nouvelles', '2026-11-10', false, null, null, refs);
  assert.equal(filteredNouvelles.length, 1);
});

test('v1.7.1.5: Element frame height levels (1..6), monotonic metrics, header layout placement at end of row3, and Cloud merge persistence', () => {
  assert.equal(MIN_ELEMENT_FRAME_HEIGHT, 1);
  assert.equal(MAX_ELEMENT_FRAME_HEIGHT, 6);
  assert.equal(DEFAULT_ELEMENT_FRAME_HEIGHT, 3);

  assert.equal(normalizeElementFrameHeight(undefined), 3);
  assert.equal(normalizeElementFrameHeight(null), 3);
  assert.equal(normalizeElementFrameHeight(''), 3);
  assert.equal(normalizeElementFrameHeight(-5), 1);
  assert.equal(normalizeElementFrameHeight(0), 1);
  assert.equal(normalizeElementFrameHeight(99), 6);
  assert.equal(normalizeElementFrameHeight('4'), 4);

  assert.equal(stepElementFrameHeight(1, -1), 1);
  assert.equal(stepElementFrameHeight(1, 1), 2);
  assert.equal(stepElementFrameHeight(3, 2), 5);
  assert.equal(stepElementFrameHeight(6, 1), 6);

  for (let lvl = 1; lvl < 6; lvl++) {
    const cur = getElementFrameHeightMetrics(lvl);
    const nxt = getElementFrameHeightMetrics(lvl + 1);
    assert.ok(nxt.cardPy > cur.cardPy, `cardPy must increase from level ${lvl} to ${lvl + 1}`);
    assert.ok(nxt.rowMinH > cur.rowMinH, `rowMinH must increase from level ${lvl} to ${lvl + 1}`);
    assert.ok(nxt.calChipPy > cur.calChipPy, `calChipPy must increase from level ${lvl} to ${lvl + 1}`);
    assert.ok(nxt.weeklyRowStep > cur.weeklyRowStep, `weeklyRowStep must increase from level ${lvl} to ${lvl + 1}`);
  }
  assert.match(getElementFrameHeightLabel(1), /^1 — Minimale/);
  assert.match(getElementFrameHeightLabel(6), /^6 — Maximale/);

  // Les boutons hdr-frame-height, hdr-font-size puis hdr-display-sizes terminent la zone d'affichage (row3)
  assert.equal(DEFAULT_HEADER_LAYOUT.row3[DEFAULT_HEADER_LAYOUT.row3.length - 3], 'hdr-frame-height');
  assert.equal(DEFAULT_HEADER_LAYOUT.row3[DEFAULT_HEADER_LAYOUT.row3.length - 2], 'hdr-font-size');
  assert.equal(DEFAULT_HEADER_LAYOUT.row3[DEFAULT_HEADER_LAYOUT.row3.length - 1], 'hdr-display-sizes');

  // Migration automatique depuis la disposition par défaut v1.7.1.3/v1.7.1.5 sans hdr-frame-height / hdr-font-size
  const legacyV1713Default = {
    ...cloneDefaultHeaderLayout(),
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
  };
  assert.equal(isLegacyDefaultHeaderLayout(legacyV1713Default), true);
  const migratedFromV1713 = normalizeHeaderLayout(legacyV1713Default);
  assert.deepEqual(migratedFromV1713, cloneDefaultHeaderLayout());
  assert.equal(migratedFromV1713.row3[migratedFromV1713.row3.length - 3], 'hdr-frame-height');
  assert.equal(migratedFromV1713.row3[migratedFromV1713.row3.length - 2], 'hdr-font-size');
  assert.equal(migratedFromV1713.row3[migratedFromV1713.row3.length - 1], 'hdr-display-sizes');

  const legacyV1715Default = {
    ...cloneDefaultHeaderLayout(),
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
  };
  assert.equal(isLegacyDefaultHeaderLayout(legacyV1715Default), true);
  assert.deepEqual(normalizeHeaderLayout(legacyV1715Default), cloneDefaultHeaderLayout());
});

test('v1.7.1.6: View typography customization (10 native fonts, 10px..20px default 13px) and leaf-only agenda counters including Nouveau', () => {
  assert.equal(VIEW_FONT_FAMILY_OPTIONS.length, 10);
  assert.equal(DEFAULT_VIEW_FONT_FAMILY, 'system');
  assert.equal(MIN_VIEW_FONT_SIZE, 10);
  assert.equal(MAX_VIEW_FONT_SIZE, 20);
  assert.equal(DEFAULT_VIEW_FONT_SIZE, 13);

  assert.equal(normalizeViewFontFamily(undefined), 'system');
  assert.equal(normalizeViewFontFamily(''), 'system');
  assert.equal(normalizeViewFontFamily('Georgia'), 'georgia');
  assert.equal(normalizeViewFontFamily('Courier New / Monospace'), 'courier');
  assert.equal(normalizeViewFontFamily('Trebuchet MS'), 'trebuchet');
  assert.match(getViewFontFamilyCss('georgia'), /Georgia/);
  assert.equal(getViewFontFamilyLabel('courier'), 'Courier New / Monospace');

  assert.equal(normalizeViewFontSize(undefined), 13);
  assert.equal(normalizeViewFontSize(null), 13);
  assert.equal(normalizeViewFontSize(''), 13);
  assert.equal(normalizeViewFontSize('15px'), 15);
  assert.equal(normalizeViewFontSize(4), 10);
  assert.equal(normalizeViewFontSize(42), 20);
  assert.equal(stepViewFontSize(13, 1), 14);
  assert.equal(stepViewFontSize(20, 1), 20);
  assert.equal(stepViewFontSize(10, -1), 10);

  // Leaf-only counters per agenda: parent branch excluded, 'Nouveau' counted in active, Terminé in completed, Corbeille in trash
  const refs = createDefaultReferenceTables();
  const mk = (
    id: number,
    titre: string,
    statut: string,
    parentId: number | null = null,
    extra: Partial<AgendaElement> = {}
  ): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-21',
    priorite: 'Normale',
    statut,
    parentId,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
    ...extra,
  });

  const agendaElements: AgendaElement[] = [
    mk(1, 'Projet Parent (ne doit PAS être compté car branche)', 'Active', null),
    mk(2, 'Sous-tâche finale Active', 'Active', 1),
    mk(3, 'Sous-tâche finale Nouveau (DOIT être comptée dans actifs)', 'Nouveau', 1),
    mk(4, 'Tâche autonome En attente', 'En attente', null),
    mk(5, 'Tâche finale Terminée 1', 'Terminé', null),
    mk(6, 'Sous-tâche finale Terminée 2', 'Terminé', 1),
    mk(7, 'Tâche dans la corbeille (statut Supprimé)', 'Supprimé', null),
    mk(8, 'Tâche dans la corbeille (isTrash)', 'Active', null, { isTrash: true }),
    mk(9, 'Occurrence virtuelle ignorée', 'Active', null, { isVirtualRecurrence: true }),
  ];

  const breakdown = computeAgendaLeafStatusBreakdown(agendaElements, refs);
  assert.deepEqual(breakdown, {
    activeCount: 3,
    completedCount: 2,
    trashCount: 2,
  });
  const formatted = formatAgendaLeafStatusBreakdown(breakdown);
  assert.equal(formatted, '3 actifs · 2 terminés · 2 à supprimer');
  assert.doesNotMatch(formatted, /feuille|HR/i);

  const singular = formatAgendaLeafStatusBreakdown({ activeCount: 1, completedCount: 1, trashCount: 0 });
  assert.equal(singular, '1 actif · 1 terminé · 0 à supprimer');
});

test('v1.7.1.10 : polices système dynamiques (sysfont:), migration hdr-expand-all/hdr-collapse-all -> hdr-toggle-expand-all, et recherche Regex intégrale avec arborescence contextuelle complète (ascendants, descendants et frères)', () => {
  // 1. Étape 1 : Polices système dynamiques
  assert.ok(STANDARD_SYSTEM_FONT_CANDIDATES.length >= 40);
  assert.equal(sanitizeSystemFontFamilyName('  "Calibri"\n; '), 'Calibri');
  const encodedCalibri = encodeSystemFontFamilyKey('Calibri');
  assert.equal(encodedCalibri, 'sysfont:Calibri');
  assert.equal(normalizeViewFontFamily('sysfont:Calibri'), 'sysfont:Calibri');
  assert.equal(getViewFontFamilyLabel('sysfont:Calibri'), 'Calibri');
  assert.match(getViewFontFamilyCss('sysfont:Calibri'), /^'Calibri',/);
  assert.equal(normalizeViewFontFamily('sysfont:   '), 'system');

  // 2. Étape 3 : Rétrocompatibilité des layouts contenant hdr-expand-all / hdr-collapse-all
  const prevV1719Default = {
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
  };
  assert.equal(isLegacyDefaultHeaderLayout(prevV1719Default), true);
  assert.deepEqual(normalizeHeaderLayout(prevV1719Default), cloneDefaultHeaderLayout());

  const customWithLegacyButtons = normalizeHeaderLayout({
    row1: ['hdr-logo', 'hdr-storage-auth', 'hdr-sync-badge', 'hdr-agenda-selector', 'hdr-rename-agenda', 'hdr-total-elements', 'hdr-exit-save'],
    row1_right: ['hdr-row-visibility'],
    row2: ['hdr-expand-all', 'hdr-collapse-all'],
    row2_right: [],
    row3: ['hdr-hide-completed', 'hdr-hide-occurrences', 'hdr-select-all', 'hdr-succinct-tree', 'hdr-dnd-nesting', 'hdr-frame-height', 'hdr-font-size'],
    row3_right: ['hdr-regex-quick', 'hdr-multifilter', 'hdr-custom-sort'],
    row4_left: ['hdr-main-menu'],
    row4_center: ['hdr-select-views'],
    row4_right: ['hdr-new-element', 'hdr-quick-voice'],
    row5_left: [],
    row5_right: [],
  });
  assert.deepEqual(customWithLegacyButtons.row2, ['hdr-toggle-expand-all']);

  // 3. Étape 5 : Recherche Regex sur tous les champs + arborescence contextuelle (ascendants + descendants + frères)
  const refs = createDefaultReferenceTables();
  const actors: Personne[] = [
    {
      id_personne: 7,
      type_acteur: 1,
      nom: 'Delacroix',
      prenom: 'Camille',
      role: 'Architecte Réseau',
      entreprise: 'InfraNova SAS',
    },
  ];
  const mkEl = (
    id: number,
    titre: string,
    parentId: number | null,
    extra: Partial<AgendaElement> = {}
  ): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-22',
    priorite: 'Normale',
    statut: 'Active',
    parentId,
    selection: false,
    duree_prevue: 30,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
    ...extra,
  });

  const treeData: AgendaElement[] = [
    mkEl(100, 'Programme Migration Cloud', null),
    mkEl(101, 'Lot 1 — Réseau Cœur', 100, {
      notes: 'Ticket interne INC-98421 validé',
      id_executant: 7,
      medias: [
        {
          id: 'm1',
          kind: 'image',
          name: 'schema_parefeu_v3.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,AA==',
        },
      ],
    }),
    mkEl(102, 'Lot 2 — Sauvegardes (Frère de même niveau)', 100),
    mkEl(103, 'Sous-tâche 1.1 — Audit VLAN', 101),
    mkEl(104, 'Sous-sous-tâche 1.1.a — Tests bascule', 103),
    mkEl(200, 'Autre Projet Indépendant (Hors branche)', null),
    mkEl(201, 'Sous-tâche autre projet', 200),
  ];

  // Match Regex sur entreprise d'acteur ("InfraNova"), nom de pièce jointe ("schema_parefeu_v3"), note ("INC-98421") et ID ("\\b101\\b")
  for (const patternStr of ['InfraNova', 'schema_parefeu_v3', 'INC-98421', '\\b101\\b']) {
    const matchedContextual = filterAndSearchElements(treeData, {
      filterKey: 'toutes',
      todayStr: '2026-11-22',
      regexFilter: patternStr,
      personnes: actors,
      refTables: refs,
    });
    const matchedIds = matchedContextual.map((e) => e.id_element).sort((a, b) => a - b);
    // Doit inclure : ancêtre #100, élément matché #101, frère #102, et descendants récursifs #103 & #104 ; exclure #200 & #201
    assert.deepEqual(matchedIds, [100, 101, 102, 103, 104]);

    const nestedTree = buildNestedElementTree(matchedContextual, treeData, refs, {
      isFilterOrSearchActive: true,
      preserveRegexContextualBranches: true,
    });
    assert.equal(nestedTree.length, 1);
    assert.equal(nestedTree[0].element.id_element, 100);
    assert.deepEqual(
      nestedTree[0].children.map((c) => c.element.id_element),
      [101, 102]
    );
    assert.equal(nestedTree[0].children[0].children[0].element.id_element, 103);
    assert.equal(nestedTree[0].children[0].children[0].children[0].element.id_element, 104);
  }

  // Vérifie également expandRegexContextualBranchElements direct sur un sous-élément profond (#103)
  const expandedFrom103 = expandRegexContextualBranchElements([treeData[3]], treeData, refs);
  assert.deepEqual(
    expandedFrom103.map((e) => e.id_element).sort((a, b) => a - b),
    [100, 101, 103, 104]
  );
});

test('v1.7.1.11 : horodatage granulaire stampAgendaItemsUpdatedAt et fusion intelligente à 3 voies (créations concurrentes avec collision d’ID, modifications distinctes ou concurrentes par updatedAt, et tombstones)', () => {
  const mkItem = (id: number, titre: string, extra: Partial<AgendaElement> = {}): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: '2026-11-22',
    priorite: 'Normale',
    statut: 'Active',
    parentId: null,
    selection: false,
    duree_prevue: 30,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
    ...extra,
  });

  const baseElements: AgendaElement[] = [
    mkItem(1, 'Tâche commune #1', { updatedAt: '2026-11-22T08:00:00.000Z' }),
    mkItem(2, 'Tâche commune #2', { updatedAt: '2026-11-22T08:00:00.000Z' }),
    mkItem(3, 'Tâche à supprimer à distance #3', { updatedAt: '2026-11-22T08:00:00.000Z' }),
  ];
  const basePersonnes: Personne[] = [
    { id_personne: 1, type_acteur: 2, prenom: 'Alice', nom: 'Martin', role: 'Chef projet', updatedAt: '2026-11-22T08:00:00.000Z' },
    { id_personne: 2, type_acteur: 1, prenom: 'Bruno', nom: 'Vidal', role: 'À retirer', updatedAt: '2026-11-22T08:00:00.000Z' },
  ];

  // Appareil A (local, 09:00) : modifie #1, crée un nouvel élément séquentiel #4, crée sa sous-tâche #5 (parentId: 4)
  const localStamped = stampAgendaItemsUpdatedAt(
    [
      mkItem(1, 'Tâche #1 modifiée sur Appareil A'),
      baseElements[1],
      baseElements[2],
      mkItem(4, 'Nouvelle tâche créée sur Appareil A'),
      mkItem(5, 'Sous-tâche de la nouvelle tâche A', { parentId: 4 }),
    ],
    baseElements,
    [
      ...basePersonnes,
      { id_personne: 3, type_acteur: 1, prenom: 'Chloé', nom: 'Durand', role: 'Fournisseur A' },
    ],
    basePersonnes,
    '2026-11-22T09:00:00.000Z'
  );
  assert.equal(localStamped.elements[0].updatedAt, '2026-11-22T09:00:00.000Z');
  assert.equal(localStamped.elements[1].updatedAt, '2026-11-22T08:00:00.000Z', 'L’élément #2 non modifié conserve son horodatage initial');

  // Appareil B (distant, 10:00) : modifie aussi #1 plus récemment (10:00 > 09:00), modifie #2, supprime #3 et personne #2 via tombstones, et crée aussi un élément séquentiel #4 !
  const remoteStamped = stampAgendaItemsUpdatedAt(
    [
      mkItem(1, 'Tâche #1 modifiée plus récemment sur Appareil B'),
      mkItem(2, 'Tâche #2 modifiée sur Appareil B'),
      mkItem(4, 'Nouvelle tâche créée concurremment sur Appareil B'),
    ],
    baseElements,
    [
      { ...basePersonnes[0], role: 'Directrice Projet B' },
    ],
    basePersonnes,
    '2026-11-22T10:00:00.000Z'
  );

  const baseParams: Parametres = {
    liste_nom: 'Agenda Test 3 Voies',
    interface_mode: 'succinct',
    '1er_jour_semaine': 'Lundi',
    suppression_jours: 7,
    sauvegarde_auto_delai_minutes: 5,
    langue: 'fr',
    notifications_actives: false,
    notifications_muette: true,
    theme: 'sombre',
  };

  const mergeOut = mergeAgendaStateForRemoteSync(
    {
      parametres: baseParams,
      elements: localStamped.elements,
      personnes: localStamped.personnes,
      deletedElementIds: [],
      deletedPersonIds: [],
      updatedAt: '2026-11-22T09:00:00.000Z',
    },
    {
      parametres: baseParams,
      elements: remoteStamped.elements,
      personnes: remoteStamped.personnes,
      deletedElementIds: [3],
      deletedPersonIds: [2],
      updatedAt: '2026-11-22T10:00:00.000Z',
    },
    true,
    {
      baseSnapshot: {
        parametres: baseParams,
        elements: baseElements,
        personnes: basePersonnes,
        deletedElementIds: [],
        deletedPersonIds: [],
        updatedAt: '2026-11-22T08:00:00.000Z',
      },
    }
  );
  const merged = mergeOut.merged;

  // 1. #3 est supprimé par tombstone distant
  assert.equal(merged.elements.some((e) => e.id_element === 3), false, 'Le tombstone deletedElementIds=[3] doit être respecté');
  assert.equal((merged.deletedElementIds || []).includes(3), true);

  // 2. #1 a été modifié sur les deux appareils -> l'horodatage le plus récent (Appareil B à 10:00) gagne
  const el1 = merged.elements.find((e) => e.id_element === 1);
  assert.equal(el1?.titre_element, 'Tâche #1 modifiée plus récemment sur Appareil B');

  // 3. #2 modifié uniquement sur Appareil B -> conservé
  const el2 = merged.elements.find((e) => e.id_element === 2);
  assert.equal(el2?.titre_element, 'Tâche #2 modifiée sur Appareil B');

  // 4. Les deux nouvelles créations concurrentes ayant toutes deux pris l'ID #4 sont toutes deux conservées sans écrasement, et la sous-tâche de A pointe vers l'ID remappé de son parent !
  const createdB = merged.elements.find((e) => e.titre_element === 'Nouvelle tâche créée concurremment sur Appareil B');
  const createdA = merged.elements.find((e) => e.titre_element === 'Nouvelle tâche créée sur Appareil A');
  const subCreatedA = merged.elements.find((e) => e.titre_element === 'Sous-tâche de la nouvelle tâche A');
  assert.ok(createdB, 'La création distante #4 doit être conservée');
  assert.ok(createdA, 'La création locale #4 doit être remappée et conservée');
  assert.ok(subCreatedA, 'La sous-tâche locale doit être conservée');
  assert.notEqual(createdA!.id_element, createdB!.id_element, 'Les IDs séquentiels en collision doivent être distincts après consolidation');
  assert.equal(subCreatedA!.parentId, createdA!.id_element, 'Le parentId de la sous-tâche doit suivre l’ID remappé du parent');

  // 5. Personnes : #2 supprimé par tombstone, #1 mis à jour par B, #3 créé sur A conservé -> needsRemotePush = true
  assert.equal(merged.personnes.some((p) => p.id_personne === 2), false, 'Le tombstone deletedPersonIds=[2] doit être respecté');
  assert.equal(merged.personnes.find((p) => p.id_personne === 1)?.role, 'Directrice Projet B');
  assert.equal(merged.personnes.some((p) => p.prenom === 'Chloé'), true);
  assert.equal(mergeOut.needsRemotePush, true, 'Les créations locales doivent déclencher la persistance consolidée');
});

test('v1.7.1.13 Phase 2 : Menu Principal hybride (Accès rapide favoris épinglables + Tiroirs accordéon + suppression du comparateur temporaire)', async () => {
  const {
    MAIN_MENU_FAVORITES_STORAGE_KEY,
    MAIN_MENU_ACCORDION_IDS,
    DEFAULT_MAIN_MENU_OPEN_ACCORDIONS,
    ALL_UNLOCKED_MAIN_MENU_ITEM_IDS,
    ALL_LOCKED_MAIN_MENU_ITEM_IDS,
    ALL_MAIN_MENU_ITEM_IDS,
    DEFAULT_MAIN_MENU_FAVORITE_IDS,
    normalizeMainMenuFavoriteIds,
    toggleMainMenuFavoriteId,
    reorderMainMenuFavoriteIds,
    areAllMainMenuAccordionsOpen,
    computeNextMainMenuAccordionsOnToggleAll,
  } = await import( '../logic');

  assert.equal(MAIN_MENU_FAVORITES_STORAGE_KEY, 'mes_agendas_v1632_main_menu_favorites_v1');
  assert.deepEqual(MAIN_MENU_ACCORDION_IDS, ['favorites', 'elements', 'sync', 'config', 'docs', 'future']);
  assert.deepEqual(DEFAULT_MAIN_MENU_OPEN_ACCORDIONS, ['favorites']);
  assert.equal(ALL_UNLOCKED_MAIN_MENU_ITEM_IDS.length, 24);
  assert.equal(ALL_LOCKED_MAIN_MENU_ITEM_IDS.length, 7);
  assert.equal(ALL_MAIN_MENU_ITEM_IDS.length, 31);
  assert.equal(new Set(ALL_MAIN_MENU_ITEM_IDS).size, 31);

  // Premier lancement (null) -> retourne les 6 commandes favorites par défaut
  assert.deepEqual(normalizeMainMenuFavoriteIds(null, true), [...DEFAULT_MAIN_MENU_FAVORITE_IDS]);
  assert.equal(DEFAULT_MAIN_MENU_FAVORITE_IDS.length, 6);

  // Liste vide explicitement sauvegardée par l'utilisateur ("[]") -> respectée sans réimposer les défauts
  assert.deepEqual(normalizeMainMenuFavoriteIds('[]', true), []);

  // Filtrage des doublons, anciens identifiants retirés (menu-download-app, menu-doc-cdc, menu-doc-shots), remappage menu-export-pdf -> menu-export-html, identifiants inconnus et options verrouillées
  const sanitized = normalizeMainMenuFavoriteIds(
    JSON.stringify(['menu-themes', 'menu-themes', 'menu-download-app', 'menu-doc-cdc', 'menu-doc-shots', 'menu-export-pdf', 'menu-future-stats', 'menu-export-gsheet', 'inconnu']),
    true
  );
  assert.deepEqual(sanitized, ['menu-themes', 'menu-export-html']);

  // Épinglage / désépinglage par étoile ☆/★
  const added = toggleMainMenuFavoriteId(['menu-new-element', 'menu-filter'], 'menu-themes');
  assert.deepEqual(added, ['menu-new-element', 'menu-filter', 'menu-themes']);
  const removed = toggleMainMenuFavoriteId(added, 'menu-filter');
  assert.deepEqual(removed, ['menu-new-element', 'menu-themes']);

  // Impossible d'épingler une commande verrouillée "À venir" ou Google Sheets en validation
  assert.deepEqual(toggleMainMenuFavoriteId(removed, 'menu-future-wbs'), ['menu-new-element', 'menu-themes']);

  // Réorganisation par glisser-déposer dans Accès rapide (avant / après / début / fin / préservation de l'ordre personnalisé)
  const baseFavs = ['menu-new-element', 'menu-filter', 'menu-agendas', 'menu-parametres'];
  const movedBeforeFirst = reorderMainMenuFavoriteIds(baseFavs, 'menu-parametres', 'menu-new-element', 'before');
  assert.deepEqual(movedBeforeFirst, ['menu-parametres', 'menu-new-element', 'menu-filter', 'menu-agendas']);
  const movedAfterSecond = reorderMainMenuFavoriteIds(movedBeforeFirst, 'menu-parametres', 'menu-filter', 'after');
  assert.deepEqual(movedAfterSecond, ['menu-new-element', 'menu-filter', 'menu-parametres', 'menu-agendas']);
  // Identifiants identiques ou absents -> aucun changement destructif
  assert.deepEqual(reorderMainMenuFavoriteIds(movedAfterSecond, 'menu-filter', 'menu-filter', 'before'), movedAfterSecond);
  assert.deepEqual(reorderMainMenuFavoriteIds(movedAfterSecond, 'inconnu', 'menu-filter', 'before'), movedAfterSecond);
  // L'épinglage / désépinglage ultérieur conserve l'ordre personnalisé
  const afterPinNew = toggleMainMenuFavoriteId(movedAfterSecond, 'menu-themes');
  assert.deepEqual(afterPinNew, ['menu-new-element', 'menu-filter', 'menu-parametres', 'menu-agendas', 'menu-themes']);
  const afterUnpinMiddle = toggleMainMenuFavoriteId(afterPinNew, 'menu-filter');
  assert.deepEqual(afterUnpinMiddle, ['menu-new-element', 'menu-parametres', 'menu-agendas', 'menu-themes']);

  // Bouton "+ Tout déplier / - Tout replier"
  assert.equal(areAllMainMenuAccordionsOpen(['favorites']), false);
  const expandedAll = computeNextMainMenuAccordionsOnToggleAll(['favorites']);
  assert.deepEqual(expandedAll, ['favorites', 'elements', 'sync', 'config', 'docs', 'future']);
  assert.equal(areAllMainMenuAccordionsOpen(expandedAll), true);
  const collapsedAll = computeNextMainMenuAccordionsOnToggleAll(expandedAll);
  assert.deepEqual(collapsedAll, []);
  assert.equal(areAllMainMenuAccordionsOpen(collapsedAll), false);
});

test('v1.7.1.14 Phase 3 (Volet A) : Cohérence des occurrences périodiques sur 5 vues lors de reports multi-jours ouvrés et dissociations', () => {
  const refs = createDefaultReferenceTables();
  const baseRecurring: AgendaElement = {
    id_element: 10,
    titre_element: 'Comité hebdomadaire',
    date_prevue: '2026-04-30', // Jeudi
    priorite: 'Important',
    statut: 'Active',
    recurrence_unit: 'semaine',
    recursif: true,
    selection: false,
    duree_prevue: 30,
    duree_reelle: 0,
    id_responsable: 1,
    notes: '',
    isTrash: false,
  };

  // 4 jours consécutifs non travaillés (Jeudi -> Dimanche) : l'occurrence théorique du jeudi 2026-05-07 est reportée au lundi 2026-05-11 (+4 jours)
  const bCfg = {
    enabled: true,
    nonWorkingDays: ['Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as ('Jeudi' | 'Vendredi' | 'Samedi' | 'Dimanche')[],
  };

  const monthVirtuals = generateVirtualRecurrences([baseRecurring], new Date(2026, 4, 1), new Date(2026, 4, 31), bCfg, refs);
  const weekVirtuals = generateVirtualRecurrences([baseRecurring], new Date(2026, 4, 11), new Date(2026, 4, 17), bCfg, refs);
  const dayVirtuals = generateVirtualRecurrences([baseRecurring], new Date(2026, 4, 11), new Date(2026, 4, 11), bCfg, refs);
  const yearVirtuals = generateVirtualRecurrences([baseRecurring], new Date(2026, 0, 1), new Date(2026, 11, 31), bCfg, refs);

  assert.equal(monthVirtuals.some((v) => v.date_prevue === '2026-05-11'), true);
  assert.equal(weekVirtuals.length, 1);
  assert.equal(weekVirtuals[0].date_prevue, '2026-05-11');
  assert.equal(dayVirtuals.length, 1);
  assert.equal(dayVirtuals[0].date_prevue, '2026-05-11');
  assert.equal(yearVirtuals.some((v) => v.date_prevue === '2026-05-11'), true);

  // Dissociation d'une occurrence virtuelle (2026-05-11) déplacée au 2026-05-18 :
  // le créneau source 2026-05-11 reste exclu (y compris si l'exception est ensuite mise à la corbeille) tandis que la série continue normalement.
  const virtualMay11 = dayVirtuals[0];
  const dissociated = dissociateVirtualOccurrence([baseRecurring], virtualMay11, {
    targetDate: '2026-05-18',
    refTables: refs,
  });
  assert.equal(dissociated.createdException.date_exception_source, '2026-05-11');
  assert.equal(dissociated.createdException.date_prevue, '2026-05-18');
  assert.equal(dissociated.createdException.id_element_parent, 10);

  const virtualsAfterMove = generateVirtualRecurrences(
    dissociated.elements,
    new Date(2026, 4, 1),
    new Date(2026, 4, 31),
    bCfg,
    refs
  );
  assert.equal(virtualsAfterMove.some((v) => v.date_prevue === '2026-05-11'), false);
  assert.equal(virtualsAfterMove.some((v) => v.date_prevue === '2026-05-18'), true);

  // Si l'exception dissociée est mise à la corbeille, la source 2026-05-11 reste exclue
  const withTrashedException = dissociated.elements.map((el) =>
    el.id_element === dissociated.createdException.id_element
      ? { ...el, statut: 'Supprimé' as const, isTrash: true }
      : el
  );
  const virtualsAfterTrash = generateVirtualRecurrences(
    withTrashedException,
    new Date(2026, 4, 1),
    new Date(2026, 4, 31),
    bCfg,
    refs
  );
  assert.equal(virtualsAfterTrash.some((v) => v.date_prevue === '2026-05-11'), false);
  assert.equal(virtualsAfterTrash.some((v) => v.date_prevue === '2026-05-18'), true);
});

test('v1.7.1.14 Phase 3 (Volet A) : Cohérence inter-vues des doublons multi-dates, Regex contextuelle et feuilles sélectionnables Annuelles', () => {
  const refs = createDefaultReferenceTables();
  const personnes: Personne[] = [
    { id_personne: 1, type_acteur: 2, nom: 'Martin', prenom: 'Claire', fonction: 'PM', role: 'Responsable', email: '' },
  ];
  const mk = (id: number, titre: string, date: string, parentId: number | null = null, notes = ''): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: date,
    priorite: 'Normale',
    statut: 'Active',
    recursif: false,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    parentId,
    notes,
    isTrash: false,
  });

  // Deux éléments portant le même titre sur deux dates/années différentes + une branche hiérarchique
  const allElements: AgendaElement[] = [
    mk(1, 'Revue Architecture', '2026-06-10'),
    mk(2, 'Revue Architecture', '2027-01-15'),
    mk(3, 'Projet Migration', '2026-06-10', null),
    mk(4, 'Sous-tâche Regex [URG-42]', '2026-06-10', 3, 'Ticket critique'),
    mk(5, 'Autre tâche isolée', '2026-06-10'),
  ];

  // Vue de la Journée (2026-06-10) : le filtre "doublons" doit détecter #1 grâce à options.allElements même si #2 est en 2027
  const dailySlice = allElements.filter((el) => el.date_prevue === '2026-06-10');
  const dailyDuplicatesWithoutPool = filterElements(dailySlice, 'doublons', '2026-06-10', false, null, null, refs);
  assert.equal(dailyDuplicatesWithoutPool.length, 0);

  const dailyDuplicatesWithPool = filterAndSearchElements(dailySlice, {
    filterKey: 'doublons',
    todayStr: '2026-06-10',
    personnes,
    refTables: refs,
    allElements,
  });
  assert.deepEqual(dailyDuplicatesWithPool.map((e) => e.id_element), [1]);

  // Même cohérence via multiCriteriaFilter.onlyDuplicates sur une tranche journalière ou annuelle
  const mcDup = { ...createEmptyMultiCriteriaFilter(), onlyDuplicates: true };
  const year2026Slice = filterElementsForYear(allElements, 2026, refs);
  const annualDuplicates = filterAndSearchElements(year2026Slice, {
    filterKey: 'toutes',
    todayStr: '2026-06-10',
    personnes,
    multiCriteriaFilter: mcDup,
    refTables: refs,
    allElements,
  });
  assert.deepEqual(annualDuplicates.map((e) => e.id_element), [1]);

  // Recherche Regex contextuelle sur Vue Annuelle : #4 matche URG-\d+, l'expansion contextuelle remonte #3 + #4,
  // et filterActiveLeafElements ne garde que la feuille #4 (pas le parent #3) pour l'affichage annuel et le Tout sélectionner
  const regexContextual = filterAndSearchElements(allElements, {
    filterKey: 'toutes',
    regexFilter: 'URG-\\d+',
    todayStr: '2026-06-10',
    personnes,
    refTables: refs,
    allElements,
  });
  assert.deepEqual(regexContextual.map((e) => e.id_element).sort((a, b) => a - b), [3, 4]);
  const annualLeaves = filterActiveLeafElements(regexContextual, allElements, refs);
  assert.deepEqual(annualLeaves.map((e) => e.id_element), [4]);
});

test('v1.7.1.14 Phase 3 (Volet A) : Règles strictes parent / sous-éléments (blocage unitaire & groupé, réouverture des ancêtres, cycles, décalage dates et intégrité)', () => {
  const refs = createDefaultReferenceTables();
  const mk = (
    id: number,
    titre: string,
    statut: AgendaElement['statut'],
    parentId: number | null,
    date = '2026-07-10',
    isTrash = false
  ): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: date,
    priorite: 'Normale',
    statut,
    recursif: false,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    parentId,
    notes: '',
    isTrash,
  });

  // 1. Interdiction stricte de clôturer ou supprimer (corbeille/définitif) un parent ayant un sous-élément actif (unitaire ET sélection groupée)
  const treeActive: AgendaElement[] = [
    mk(1, 'Parent racine', 'Active', null, '2026-07-10'),
    mk(2, 'Sous-élément N1', 'Active', 1, '2026-07-12'),
    mk(3, 'Sous-élément N2 actif', 'En attente', 2, '2026-07-15'),
  ];
  assert.equal(validateParentHierarchyTransition(treeActive, [1], 'complete', refs).allowed, false);
  assert.equal(validateParentHierarchyTransition(treeActive, [1], 'trash', refs).allowed, false);
  assert.equal(validateParentHierarchyTransition(treeActive, [1], 'permanent', refs).allowed, false);
  // Même si le parent ET tous ses sous-éléments sont cochés simultanément en action groupée, le parent reste bloqué tant que les sous-éléments sont actifs
  assert.equal(validateParentHierarchyTransition(treeActive, [1, 2, 3], 'complete', refs).allowed, false);
  assert.equal(validateParentHierarchyTransition(treeActive, [1, 2, 3], 'trash', refs).allowed, false);
  assert.equal(validateParentHierarchyTransition(treeActive, [1, 2, 3], 'permanent', refs).allowed, false);
  // En revanche, l'action sur la feuille seule #3 est autorisée
  assert.equal(validateParentHierarchyTransition(treeActive, [3], 'complete', refs).allowed, true);

  // 2. Réouverture automatique des ancêtres clôturés/supprimés lorsqu'un descendant redevient actif ou est rattaché sous un parent terminé
  const closedChain: AgendaElement[] = [
    mk(10, 'Grand-parent terminé', 'Terminé', null, '2026-07-10'),
    mk(11, 'Parent en corbeille', 'Supprimé', 10, '2026-07-11', true),
    mk(12, 'Feuille terminée', 'Terminé', 11, '2026-07-12'),
  ];
  const afterToggleLeaf = toggleElementCompleteWithRecurrence(closedChain, 12, undefined, refs);
  assert.equal(afterToggleLeaf.ok, true);
  assert.equal(afterToggleLeaf.reactivated, true);
  const gpAfter = afterToggleLeaf.elements.find((e) => e.id_element === 10)!;
  const pAfter = afterToggleLeaf.elements.find((e) => e.id_element === 11)!;
  const leafAfter = afterToggleLeaf.elements.find((e) => e.id_element === 12)!;
  assert.equal(leafAfter.statut, 'Activé');
  assert.equal(pAfter.statut, 'Activé');
  assert.equal(Boolean(pAfter.isTrash), false);
  assert.equal(gpAfter.statut, 'Activé');

  // Rattachement par glisser-déposer hiérarchique ('inside') d'une tâche active sous un parent Terminé -> réouvre le parent et décale les descendants si changement de date
  const dndPool: AgendaElement[] = [
    mk(20, 'Dossier Terminé', 'Terminé', null, '2026-08-01'),
    mk(21, 'Branche active déplacée', 'Active', null, '2026-08-05'),
    mk(22, 'Enfant de la branche (+3j)', 'Active', 21, '2026-08-08'),
  ];
  const reparented = reparentAndReorderElementHierarchy(dndPool, 21, 'inside', 20, {
    newDate: '2026-08-10', // +5 jours par rapport au 2026-08-05
    refTables: refs,
  });
  assert.equal(reparented.ok, true);
  const d20 = reparented.elements.find((e) => e.id_element === 20)!;
  const d21 = reparented.elements.find((e) => e.id_element === 21)!;
  const d22 = reparented.elements.find((e) => e.id_element === 22)!;
  assert.equal(d20.statut, 'Activé', 'Le dossier parent Terminé doit se rouvrir automatiquement');
  assert.equal(d21.parentId, 20);
  assert.equal(d21.date_prevue, '2026-08-10');
  assert.equal(d22.date_prevue, '2026-08-13', 'Le sous-élément #22 doit conserver son écart relatif (+3j -> 2026-08-13)');

  // 3. Prévention stricte des cycles hiérarchiques (directs et profonds)
  assert.equal(canAssignParentElement(reparented.elements, 20, 20), false);
  assert.equal(canAssignParentElement(reparented.elements, 20, 21), false);
  assert.equal(canAssignParentElement(reparented.elements, 20, 22), false);
  const blockedCycle = reparentAndReorderElementHierarchy(reparented.elements, 20, 'inside', 22, {
    refTables: refs,
  });
  assert.equal(blockedCycle.ok, false);
  assert.equal(blockedCycle.reason, 'cycle_detected');

  // 4. Assainissement relationnel complet : zéro ID en doublon, zéro cycle parentId, zéro acteur/parent orphelin
  const corruptedElements: AgendaElement[] = [
    { ...mk(50, 'Tâche A', 'Active', 51), id_responsable: 999, id_demandeur: 888, id_element_parent: 777 },
    { ...mk(51, 'Tâche B cycle', 'Active', 50), id_responsable: 1 },
    { ...mk(50, 'Doublon ID 50', 'Active', 9999), id_responsable: 1 },
  ];
  const sanitized = sanitizeAgendaRelationalIntegrity({
    elements: corruptedElements,
    personnes: [{ id_personne: 1, type_acteur: 2, nom: 'Dupont', prenom: 'Jean', fonction: '', role: 'Responsable', email: '' }],
    refTables: refs,
  });
  const uniqueIds = new Set(sanitized.elements.map((e) => e.id_element));
  assert.equal(uniqueIds.size, sanitized.elements.length, 'Aucun identifiant en doublon ne doit subsister');
  assert.equal(sanitized.elements.length, 2, 'Le doublon strict id_element=50 est éliminé par deduplicateElements');
  for (const el of sanitized.elements) {
    assert.equal(el.id_responsable, 1, 'Tout id_responsable orphelin doit être rattaché à un acteur valide');
    assert.equal(el.id_demandeur, null, 'Tout id_demandeur orphelin doit être nettoyé');
    assert.equal(el.id_element_parent == null, true, 'Tout id_element_parent orphelin doit être nettoyé');
    if (el.parentId != null) {
      assert.equal(uniqueIds.has(el.parentId), true, 'Aucun parentId orphelin ne doit subsister');
    }
  }
  // Vérifier qu'aucun cycle ne subsiste après assainissement
  const reOpenCheck = reopenAncestorsForActiveElements(sanitized.elements, Array.from(uniqueIds), refs);
  assert.equal(reOpenCheck.elements.length, 2);
});

test('v1.7.1.16 Phase 5 (Volet C — Sécurité XSS & validation des entrées) : filtrage strict des URLs médias, couleurs CSS, polices système, bornes CSV et persistance des erreurs critiques', () => {
  // 1. Filtrage strict des URLs médias (rejet XSS javascript:, data:text/html, data:image/svg+xml, .svg, caractères de contrôle)
  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const validVideo = 'data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////';

  assert.equal(isSafeMediaUrl(validPng), true);
  assert.equal(isSafeMediaUrl(validVideo), true);
  assert.equal(isSafeMediaUrl('https://cdn.example.com/photo.jpg'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('  JaVaScRiPt:alert(document.cookie) '), false);
  assert.equal(isSafeMediaUrl('vbscript:msgbox(1)'), false);
  assert.equal(isSafeMediaUrl('file:///etc/passwd'), false);
  assert.equal(isSafeMediaUrl('//evil.example.com/payload.jpg'), false);
  assert.equal(isSafeMediaUrl('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='), false);
  assert.equal(isSafeMediaUrl('data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+'), false);
  assert.equal(isSafeMediaUrl('https://evil.example.com/xss.svg?x=1'), false);
  assert.equal(isSafeMediaUrl('./local/exploit.svgz#frag'), false);
  assert.equal(isSafeMediaUrl('https://example.com/photo.jpg\u0000<script>'), false);

  const sanitizedMedias = normalizeMediaList(
    [
      { id: 'bad"><script>', kind: 'image', dataUrl: 'javascript:alert(1)', name: 'evil\u0000.png' },
      { id: 'svg_xss', kind: 'image', dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+', mimeType: 'image/svg+xml' },
      { id: 'ok"><img src=x onerror=alert(1)>', kind: 'image', dataUrl: validPng, mimeType: 'image/png', name: 'capture\u0007_ok.png' },
    ],
    'javascript:evil()'
  );
  assert.equal(sanitizedMedias.length, 1, 'Seul le média bitmap sûr doit être conservé');
  assert.equal(sanitizedMedias[0].dataUrl, validPng);
  assert.equal(/[<>"]/g.test(sanitizedMedias[0].id), false, 'L’identifiant média est assaini contre toute injection d’attribut');
  assert.equal(sanitizedMedias[0].name, 'capture_ok.png');

  // 2. Assainissement CSS des noms de polices système et couleurs hexadécimales
  const injectedFont = `sysfont:Arial"); background:url("javascript:alert(1)"); /*`;
  const cleanFont = sanitizeSystemFontFamilyName(injectedFont);
  assert.equal(/["'<>\\{};:()/*&,]/.test(cleanFont), false, 'Aucun caractère d’échappement CSS ne doit subsister dans le nom de police');
  const fontCss = getViewFontFamilyCss(normalizeViewFontFamily(injectedFont));
  assert.equal(fontCss.includes('url('), false);
  assert.equal(fontCss.includes(';'), false);

  assert.equal(normalizeHexColor('#2563eb'), '#2563eb');
  assert.equal(normalizeHexColor('red; background:url(javascript:alert(1))', '#64748b'), '#64748b');

  // 3. Bornes défensives du parseur CSV universel (colonnes excessives)
  const excessiveHeader = Array.from({ length: 600 }, (_, idx) => `col_${idx}`).join(';');
  assert.throws(
    () => parseUniversalCsv(`${excessiveHeader}\n${Array.from({ length: 600 }, () => 'x').join(';')}`),
    /nombre de colonnes excessif/i
  );

  // 4. Persistance garantie des notifications d'erreurs critiques
  assert.equal(isPersistentErrorNotification('Archive ZIP corrompue', 'danger'), true);
  assert.equal(isPersistentErrorNotification('Erreur import Excel : format invalide', 'warning'), true);
  assert.equal(isPersistentErrorNotification('Échec de connexion WebDAV', 'info'), true);
  assert.equal(isPersistentErrorNotification('Sauvegarde terminée avec succès', 'success'), false);
});

test('v1.7.1.16 Phase 5 (Volet C — Performances grands volumes) : indexation hiérarchique O(N), filtrage, tri et construction d’arbres fluides sur 1 200+ éléments et sous-éléments', () => {
  const refs = createDefaultReferenceTables();
  const largePool: AgendaElement[] = [];

  // Génère 1 200 éléments réels structurés sur 3 niveaux :
  // - 150 projets racines (id 1..150)
  // - 450 sous-branches de niveau 1 (id 151..600, 3 par racine)
  // - 600 sous-éléments feuilles de niveau 2 (id 601..1200, alternant Active / Terminé)
  for (let r = 1; r <= 150; r++) {
    const day = String(((r - 1) % 28) + 1).padStart(2, '0');
    largePool.push({
      id_element: r,
      titre_element: `Projet Racine #${r}`,
      desc: `Description du lot principal ${r}`,
      date_prevue: `2026-11-${day}`,
      priorite: r % 4 === 0 ? 'Urgent' : 'Importante',
      statut: 'Active',
      recurrence_unit: r % 10 === 0 ? 'semaine' : 'aucune',
      parentId: null,
      selection: false,
      duree_prevue: 120,
      duree_reelle: 30,
      id_responsable: (r % 3) + 1,
      recursif: r % 10 === 0,
    });
  }
  for (let b = 151; b <= 600; b++) {
    const rootId = ((b - 151) % 150) + 1;
    const day = String(((b - 1) % 28) + 1).padStart(2, '0');
    largePool.push({
      id_element: b,
      titre_element: `Lot intermédiaire #${b}`,
      date_prevue: `2026-11-${day}`,
      priorite: 'Normale',
      statut: 'Active',
      parentId: rootId,
      selection: false,
      duree_prevue: 60,
      duree_reelle: 15,
      id_responsable: 1,
      recursif: false,
    });
  }
  for (let l = 601; l <= 1200; l++) {
    const branchId = ((l - 601) % 450) + 151;
    const day = String(((l - 1) % 28) + 1).padStart(2, '0');
    const isDone = l % 2 === 0;
    largePool.push({
      id_element: l,
      titre_element: `Intervention feuille #${l}`,
      date_prevue: `2026-11-${day}`,
      priorite: l % 5 === 0 ? 'Urgent' : 'Normale',
      statut: isDone ? 'Terminé' : 'Active',
      parentId: branchId,
      selection: false,
      duree_prevue: 30,
      duree_reelle: isDone ? 30 : 0,
      id_responsable: 2,
      recursif: false,
    });
  }

  const t0 = performance.now();
  const virtuals = generateVirtualRecurrences(largePool, new Date(2026, 10, 1), new Date(2026, 10, 30));
  const combined = [...largePool, ...virtuals];
  const filtered = filterElements(combined, 'toutes', '2026-11-15', false, null, null, refs);
  const sorted = sortElements(filtered, undefined, undefined, refs);
  const hierarchyIndex = createElementsHierarchyIndex(largePool, refs, { includeTrashedInTotal: false });
  const nestedTree = buildNestedElementTree(sorted, largePool, refs, {
    includeAncestorShellsForVisibleSubElements: true,
    sortFn: (arr) => sortElements(arr, undefined, undefined, refs),
    hierarchyIndex,
  });
  const flatTree = buildHierarchicalElementList(largePool, largePool, new Set<number>());
  const pickerTree = buildParentPickerTree(largePool, 1, { refTables: refs });
  const elapsedMs = performance.now() - t0;

  assert.equal(nestedTree.length >= 150, true, 'Les 150 projets racines et leurs occurrences sont construits');
  assert.equal(flatTree.length, 1200, 'La liste hiérarchique plate contient exactement les 1 200 éléments réels');
  assert.equal(pickerTree.length, 149, 'Le sélecteur de parent construit les 149 autres racines (racine #1 exclue)');
  assert.ok(
    elapsedMs < 500,
    `Le pipeline complet sur 1 200+ éléments doit rester ultra-fluide (< 500 ms), mesuré : ${elapsedMs.toFixed(1)} ms`
  );

  // Vérification d'exactitude 100 % entre l'index O(N) et les fonctions unitaires de référence
  for (const sampleId of [1, 42, 150, 151, 300, 601, 1200]) {
    const idxCounts = hierarchyIndex.leafCountsById.get(sampleId) || {
      completedLeafSubElements: 0,
      activeLeafSubElements: 0,
      totalLeafSubElements: 0,
      percent: 0,
    };
    const refRatio = getSubElementCompletionRatio(largePool, sampleId, refs, { includeTrashedInTotal: false });
    assert.equal(idxCounts.totalLeafSubElements, refRatio.totalLeafSubElements, `totalLeafSubElements exact pour #${sampleId}`);
    assert.equal(idxCounts.activeLeafSubElements, refRatio.activeLeafSubElements, `activeLeafSubElements exact pour #${sampleId}`);
    assert.equal(idxCounts.completedLeafSubElements, refRatio.completedLeafSubElements, `completedLeafSubElements exact pour #${sampleId}`);

    const idxActiveDesc = hierarchyIndex.activeDescendantCountById.get(sampleId) || 0;
    const refActiveDesc = getActiveDescendantIds(largePool, [sampleId], refs).length;
    assert.equal(idxActiveDesc, refActiveDesc, `activeDescendantCount exact pour #${sampleId}`);
  }
});

test('Drag & Drop d’éléments parents : parent avec sous-élément anticipé (J-k), coque d’ancêtre et sous-branche intermédiaire', () => {
  const refs = createDefaultReferenceTables();
  const mk = (
    id: number,
    titre: string,
    datePrevue: string,
    parentId: number | null = null,
    ordre = id
  ): AgendaElement => ({
    id_element: id,
    titre_element: titre,
    date_prevue: datePrevue,
    priorite: 'Normale',
    statut: 'Active',
    parentId,
    ordre,
    selection: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
  });

  // 1. Un parent racine directement visible (#1 au 25/03) possédant un sous-élément anticipé (#4 au 22/03, J-3)
  // ne doit pas être retenu en amont par la date de son sous-élément lorsqu'on le déplace après #5 (26/03).
  const initialPool: AgendaElement[] = [
    mk(1, 'Projet Parent A', '2026-03-25', null, 1),
    mk(2, 'Sous-branche A1', '2026-03-27', 1, 2),
    mk(3, 'Sous-élément feuille A1a', '2026-03-30', 2, 3),
    mk(4, 'Sous-élément anticipé J-3', '2026-03-22', 1, 4),
    mk(5, 'Élément indépendant B', '2026-03-26', null, 5),
  ];

  // Déplacement du parent #1 après #5 au 2026-03-26 (+1 jour pour toute la descendance)
  const reorderedRootRes = reorderElementListByVisibleOrder(initialPool, initialPool, 1, 5, 'after', {
    newDate: '2026-03-26',
    existingIntraDayMap: {},
    orderDirection: 'asc',
  });
  assert.equal(reorderedRootRes.changed, true);
  const shiftedRootDesc = shiftElementDescendantsDates(
    reorderedRootRes.elements,
    1,
    '2026-03-25',
    '2026-03-26'
  );
  const sortedAfterRootDrag = sortElements(
    shiftedRootDesc.elements,
    undefined,
    reorderedRootRes.nextMap,
    refs
  );
  const treeAfterRootDrag = buildNestedElementTree(sortedAfterRootDrag, sortedAfterRootDrag, refs, {
    includeAncestorShellsForVisibleSubElements: true,
    sortFn: (arr) => sortElements(arr, undefined, reorderedRootRes.nextMap, refs),
  });

  assert.deepEqual(
    treeAfterRootDrag.map((n) => n.element.id_element),
    [5, 1],
    'Le parent #1 déplacé après #5 doit rester positionné après #5 malgré son sous-élément anticipé au 23/03'
  );
  assert.equal(Boolean(treeAfterRootDrag[1].isFilterContextShell), false);
  const shiftedChild4 = sortedAfterRootDrag.find((x) => x.id_element === 4)!;
  assert.equal(shiftedChild4.date_prevue, '2026-03-23', 'Le sous-élément J-3 conserve son écart relatif (+1j)');

  // Vérification complémentaire : en vue filtrée/journalière où seul le sous-élément #4 (23/03) est dans visibleElements,
  // le parent #1 est toujours bien remonté comme coque de contexte (isFilterContextShell = true).
  const dayOnlySub = sortedAfterRootDrag.filter((x) => x.date_prevue === '2026-03-23');
  const shellTree = buildNestedElementTree(dayOnlySub, sortedAfterRootDrag, refs, {
    includeAncestorShellsForVisibleSubElements: true,
  });
  assert.equal(shellTree.length, 1);
  assert.equal(shellTree[0].element.id_element, 1);
  assert.equal(shellTree[0].isFilterContextShell, true);

  // 2. Réordonnancement d'une sous-branche intermédiaire (#2, parentId = 1, avec enfant #3) après un frère #6 à une date ultérieure
  const withSecondSubBranch: AgendaElement[] = [
    ...sortedAfterRootDrag,
    mk(6, 'Sous-branche A2', '2026-03-29', 1, 10),
  ];
  const adoptDateForSibling = shouldUpdateDateOnElementDrop(undefined, true);
  assert.equal(adoptDateForSibling, true);

  const subBranchDrop = reparentAndReorderElementHierarchy(withSecondSubBranch, 2, 'after', 6, {
    visibleElements: withSecondSubBranch,
    newDate: adoptDateForSibling ? '2026-03-29' : null,
    existingIntraDayMap: reorderedRootRes.nextMap,
    orderDirection: 'asc',
    refTables: refs,
  });
  assert.equal(subBranchDrop.ok, true);
  const sortedAfterSubDrag = sortElements(
    subBranchDrop.elements,
    undefined,
    subBranchDrop.nextMap,
    refs
  );
  const treeAfterSubDrag = buildNestedElementTree(sortedAfterSubDrag, sortedAfterSubDrag, refs, {
    includeAncestorShellsForVisibleSubElements: true,
    sortFn: (arr) => sortElements(arr, undefined, subBranchDrop.nextMap, refs),
  });
  const parentNode = treeAfterSubDrag.find((n) => n.element.id_element === 1)!;
  assert.deepEqual(
    parentNode.children.map((c) => c.element.id_element),
    [4, 6, 2],
    'La sous-branche #2 déplacée après sa sœur #6 conserve sa nouvelle position après tri'
  );
  const movedBranch2 = sortedAfterSubDrag.find((x) => x.id_element === 2)!;
  const movedLeaf3 = sortedAfterSubDrag.find((x) => x.id_element === 3)!;
  assert.equal(movedBranch2.date_prevue, '2026-03-29');
  assert.equal(movedLeaf3.date_prevue, '2026-04-01', 'Le sous-élément #3 de la sous-branche #2 est décalé du même delta (+1j)');
});

test('Phase 2 (Demande n°13) : Migration rétrocompatible de la disposition d’en-tête sans hdr-regex-quick et fusion des favoris menu-search / menu-regex vers menu-filter', async () => {
  const {
    remapLegacyMainMenuItemId,
    normalizeMainMenuFavoriteIds,
    toggleMainMenuFavoriteId,
    reorderMainMenuFavoriteIds,
  } = await import('../logic');

  // 1. Disposition par défaut v1.7.2.0..v1.8.0.8 (avec hdr-regex-quick en row3_right) : auto-migration transparente
  const prevV1722Default = {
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
  };
  assert.equal(isLegacyDefaultHeaderLayout(prevV1722Default), true);
  const upgradedDefault = normalizeHeaderLayout(prevV1722Default);
  assert.deepEqual(upgradedDefault, cloneDefaultHeaderLayout());
  assert.deepEqual(upgradedDefault.row3_right, ['hdr-multifilter', 'hdr-custom-sort']);

  // 2. Disposition personnalisée contenant hdr-regex-quick : retrait propre de hdr-regex-quick sans altérer les placements utilisateur
  const customWithRegex = {
    ...prevV1722Default,
    row2: ['hdr-quick-voice', 'hdr-regex-quick'],
    row4_right: ['hdr-new-element'],
  };
  assert.equal(isLegacyDefaultHeaderLayout(customWithRegex), false);
  const migratedCustom = normalizeHeaderLayout(customWithRegex);
  assert.deepEqual(migratedCustom.row2, ['hdr-quick-voice']);
  assert.deepEqual(migratedCustom.row3_right, ['hdr-multifilter', 'hdr-custom-sort']);
  assert.equal(
    HEADER_ZONE_IDS.flatMap((z) => migratedCustom[z]).includes('hdr-regex-quick' as any),
    false
  );

  // 3. Remappage et déduplication des anciens favoris menu-search / menu-regex vers menu-filter
  assert.equal(remapLegacyMainMenuItemId('menu-search'), 'menu-filter');
  assert.equal(remapLegacyMainMenuItemId('menu-regex'), 'menu-filter');
  assert.equal(remapLegacyMainMenuItemId('menu-filter'), 'menu-filter');
  assert.equal(remapLegacyMainMenuItemId('menu-themes'), 'menu-themes');

  const migratedFavs = normalizeMainMenuFavoriteIds(
    JSON.stringify(['menu-new-element', 'menu-search', 'menu-regex', 'menu-filter', 'menu-themes']),
    true
  );
  assert.deepEqual(migratedFavs, ['menu-new-element', 'menu-filter', 'menu-themes']);

  const toggledLegacy = toggleMainMenuFavoriteId(['menu-new-element', 'menu-search'], 'menu-regex');
  assert.deepEqual(toggledLegacy, ['menu-new-element']);

  const reorderedLegacy = reorderMainMenuFavoriteIds(
    ['menu-new-element', 'menu-search', 'menu-themes'],
    'menu-themes',
    'menu-regex',
    'before'
  );
  assert.deepEqual(reorderedLegacy, ['menu-new-element', 'menu-themes', 'menu-filter']);
});

test('Phase 4 (n°04) : Catalogue des favoris du menu, persistance par agenda et fusion rétrocompatible', async () => {
  const {
    ALL_UNLOCKED_MAIN_MENU_ITEM_IDS,
    DEFAULT_MAIN_MENU_FAVORITE_IDS,
    MAIN_MENU_FAVORITE_CATALOG,
    TABLE_DEFAULT_COLUMNS,
    parseMainMenuFavoritesParam,
    serializeMainMenuFavoritesParam,
    mergeAgendaStateForRemoteSync,
  } = await import('../logic');

  // 1. Catalogue aligné sur les 25 entrées déverrouillées du Menu Principal et exempt d’emoji corbeille
  assert.equal(MAIN_MENU_FAVORITE_CATALOG.length, ALL_UNLOCKED_MAIN_MENU_ITEM_IDS.length);
  assert.deepEqual(
    MAIN_MENU_FAVORITE_CATALOG.map((e) => e.id),
    [...ALL_UNLOCKED_MAIN_MENU_ITEM_IDS]
  );
  for (const entry of MAIN_MENU_FAVORITE_CATALOG) {
    assert.equal(/🗑️|🗑/.test(entry.icon + entry.label), false);
  }

  // 2. Schéma CSV parametres.csv inclut main_menu_favorites
  assert.equal(TABLE_DEFAULT_COLUMNS.parametres.includes('main_menu_favorites'), true);

  // 3. Lecture/sérialisation tolérante : absence -> undefined ; liste vide explicite -> [] ; anciens IDs remappés
  assert.equal(parseMainMenuFavoritesParam(undefined), undefined);
  assert.equal(parseMainMenuFavoritesParam(null), undefined);
  assert.equal(parseMainMenuFavoritesParam('   '), undefined);
  assert.equal(parseMainMenuFavoritesParam('non-json'), undefined);
  assert.deepEqual(parseMainMenuFavoritesParam('[]'), []);
  assert.deepEqual(parseMainMenuFavoritesParam([]), []);
  assert.deepEqual(
    parseMainMenuFavoritesParam(JSON.stringify(['menu-themes', 'menu-search', 'menu-regex', 'inconnu'])),
    ['menu-themes', 'menu-filter']
  );

  const serialized = serializeMainMenuFavoritesParam(['menu-themes', 'menu-new-element', 'menu-themes']);
  assert.equal(serialized, JSON.stringify(['menu-themes', 'menu-new-element']));
  assert.equal(
    serializeMainMenuFavoritesParam(undefined),
    JSON.stringify([...DEFAULT_MAIN_MENU_FAVORITE_IDS])
  );

  // 4. Fusion multi-appareils : ne jamais écraser main_menu_favorites existant par undefined / null
  const localCustomized = {
    elements: [],
    personnes: [],
    parametres: {
      nom_agenda: 'Test',
      autosave_interval_minutes: 5,
      main_menu_favorites: ['menu-themes', 'menu-new-element'],
    },
  };
  const remoteLegacyWithoutFavs = {
    elements: [],
    personnes: [],
    parametres: {
      nom_agenda: 'Test',
      autosave_interval_minutes: 10,
    },
  };

  const mergedFromLocal = mergeAgendaStateForRemoteSync(localCustomized as any, remoteLegacyWithoutFavs as any, true);
  assert.deepEqual(mergedFromLocal.merged.parametres?.main_menu_favorites, ['menu-themes', 'menu-new-element']);

  const mergedCleanLocal = mergeAgendaStateForRemoteSync(localCustomized as any, remoteLegacyWithoutFavs as any, false);
  assert.deepEqual(mergedCleanLocal.merged.parametres?.main_menu_favorites, ['menu-themes', 'menu-new-element']);
});

test('Lot 8 demandes — Domaine : ordre row3, tailles par groupes, copier-coller monoligne, arbitrage sélection/DnD, réinitialisations séparées et Regex exclusive', async () => {
  const L = await import('../logic');
  assert.deepEqual(L.DEFAULT_HEADER_LAYOUT.row3, [
    'hdr-hide-completed', 'hdr-hide-occurrences', 'hdr-select-all',
    'hdr-dnd-nesting', 'hdr-succinct-tree', 'hdr-toggle-expand-all',
    'hdr-frame-height', 'hdr-font-size', 'hdr-display-sizes',
  ]);
  const base = L.cloneDefaultHeaderLayout();
  const reversedRow2 = [...base.row2].reverse();
  const customSaved = L.normalizeHeaderLayout({
    ...base,
    row2: reversedRow2,
    row3: ['hdr-dnd-nesting', 'hdr-toggle-expand-all', 'hdr-font-size'],
  });
  assert.equal(
    customSaved.row3.indexOf('hdr-succinct-tree'),
    customSaved.row3.indexOf('hdr-dnd-nesting') + 1
  );
  assert.equal(
    customSaved.row3.indexOf('hdr-display-sizes'),
    customSaved.row3.indexOf('hdr-font-size') + 1
  );
  assert.deepEqual(customSaved.row2.slice(0, reversedRow2.length), reversedRow2);

  assert.equal(L.normalizeMenuButtonScale(undefined), 100);
  assert.equal(L.normalizeMenuButtonScale(NaN), 100);
  assert.equal(L.normalizeMenuButtonScale(50), 75);
  assert.equal(L.normalizeMenuButtonScale(200), 150);
  assert.equal(L.normalizeCheckboxSize(undefined), 28);
  assert.equal(L.normalizeCheckboxSize(10), 18);
  assert.equal(L.normalizeCheckboxSize(60), 44);
  assert.equal(L.normalizeCollapseButtonSize(undefined), 32);
  assert.equal(L.normalizeCollapseButtonSize(10), 20);
  assert.equal(L.normalizeCollapseButtonSize(80), 48);

  assert.equal(
    L.sanitizeSingleLinePasteText('', '<p>Réunion\r\n<b>Client &amp; Co</b><br>Urgent</p>'),
    'Réunion Client & Co Urgent'
  );
  assert.equal(L.sanitizeSingleLinePasteText('Ligne 1\r\nLigne 2\tLigne 3'), 'Ligne 1 Ligne 2 Ligne 3');
  assert.equal(L.shouldSuppressElementDragForTextSelection({ isInsideSelectableText: true }), true);
  assert.equal(L.shouldSuppressElementDragForTextSelection({ pointerType: 'touch', isInsideSelectableText: true, isTouchTextUnlocked: false }), false);
  assert.equal(L.shouldSuppressElementDragForTextSelection({ pointerType: 'touch', isInsideSelectableText: true, isTouchTextUnlocked: true }), true);
  assert.equal(L.shouldSuppressElementDragForTextSelection({ pointerType: 'touch', targetTagName: 'BUTTON', isTouchTextUnlocked: false }), true);
  assert.equal(L.shouldSuppressElementDragForTextSelection({ selectionText: 'Copie' }), true);
  assert.equal(L.shouldSuppressElementDragForTextSelection({ isInsideExplicitDragHandle: true, isInsideSelectableText: true }), false);
  assert.equal(L.shouldSuppressElementDragForTextSelection({ targetTagName: 'DIV' }), false);
  assert.equal(L.shouldSuppressElementClickForTextSelection('Texte sélectionné'), true);
  assert.equal(L.shouldSuppressElementClickForTextSelection('   ', false), false);
  assert.equal(L.shouldSuppressElementClickForTextSelection('   ', true), true);
  assert.equal(L.isValidTwoFingerTapUnlockGesture({ maxTouchCount: 2, secondFingerDelayMs: 35, durationMs: 140, finger1MovePx: 4, finger2MovePx: 5, distanceDeltaPx: 3, hasTargetItem: true }), true);
  assert.equal(L.isValidTwoFingerTapUnlockGesture({ maxTouchCount: 1, durationMs: 120, finger1MovePx: 2, finger2MovePx: 0, distanceDeltaPx: 0, hasTargetItem: true }), false);
  assert.equal(L.isValidTwoFingerTapUnlockGesture({ maxTouchCount: 2, durationMs: 240, finger1MovePx: 30, finger2MovePx: 28, distanceDeltaPx: 52, hasTargetItem: true }), false);
  assert.equal(L.isValidTwoFingerTapUnlockGesture({ maxTouchCount: 2, durationMs: 520, finger1MovePx: 2, finger2MovePx: 2, distanceDeltaPx: 2, hasTargetItem: true }), false);

  const els: AgendaElement[] = [
    { id_element: 1, selection: false, titre_element: 'Réunion Budget', date_prevue: '2026-11-30', priorite: 'Urgent', statut: 'Active', recursif: false, duree_prevue: 30, duree_reelle: 0, id_responsable: 1, ordre: 2 },
    { id_element: 2, selection: false, titre_element: 'Clôture Annuelle', date_prevue: '2026-11-30', priorite: 'Normale', statut: 'Active', recursif: false, duree_prevue: 30, duree_reelle: 0, id_responsable: 1, ordre: 1 },
  ];
  const resetRes = L.resetManualElementsOrder(els);
  assert.equal(resetRes.changed, true);
  assert.deepEqual(resetRes.intraDayOrderMap, {});
  assert.equal(resetRes.elements.every((e) => e.ordre === undefined), true);

  assert.equal(L.validateRegexFilterPattern('[abc').isValid, false);
  assert.equal(L.filterAndSearchElements(els, { filterKey: 'toutes', todayStr: '2026-11-30', regexFilter: '[abc' }).length, 2);
  assert.equal(L.filterAndSearchElements(els, { filterKey: 'toutes', todayStr: '2026-11-30', regexFilter: 'réunion' }).length, 1);
});

test('Lot 3 — Domaine : opérateurs booléens ET/OU/NON, guillemets, parenthèses, priorité logique, contournement Regex et isolation WBS', async () => {
  const L = await import('../logic');
  // Non-coupure des mots contenant et / ou / non
  assert.equal(L.evaluateTextFilterQuery('Projet routier nonobstant l’annonce', 'projet ET routier ET nonobstant'), true);
  assert.equal(L.evaluateTextFilterQuery('Projet routier', 'roue'), false);
  // Casse insensible + guillemets littéraux (y compris opérateurs forcés entre guillemets)
  assert.equal(L.evaluateTextFilterQuery('Compte rendu Urgent validé', '"compte rendu" et non terminé'), true);
  assert.equal(L.evaluateTextFilterQuery('Contrat A ET B signé', '"ET"'), true);
  // Priorité stricte : () > NON > ET (et juxtaposition) > OU : A OU B ET C == A OU (B ET C)
  assert.equal(L.evaluateTextFilterQuery('Alpha seul', 'Alpha OU Beta ET Gamma'), true);
  assert.equal(L.evaluateTextFilterQuery('Alpha seul', '(Alpha OU Beta) ET Gamma'), false);
  assert.equal(L.evaluateTextFilterQuery('Client A Facture ouverte', '((Client A OU Client B) ET Facture) ET NON Payé'), true);
  assert.equal(L.evaluateTextFilterQuery('Client A Facture Payé', '((Client A OU Client B) ET Facture) ET NON Payé'), false);
  assert.equal(L.evaluateTextFilterQuery('Important actif', 'NON NON Important'), true);
  // Tolérance défensive aux anomalies syntaxiques (sans exception)
  for (const malformed of ['(Urgent OU Important', 'Urgent)', 'ET Urgent', 'Urgent OU', 'Urgent ET OU Important', 'Urgent NON', '"compte rendu']) {
    const parsed = L.parseBooleanSearchQuery(malformed);
    assert.equal(parsed.hasSyntaxAnomaly, true, `Anomalie attendue pour: ${malformed}`);
    assert.doesNotThrow(() => L.evaluateTextFilterQuery('Urgent compte rendu', malformed));
  }
  // Mode Regex exclusif : parenthèses évaluées comme Regex pure et non comme AST booléen
  assert.equal(L.evaluateTextFilterQuery(' Serveur Cloud ', '(audit|cloud)', { isRegex: true }), true);
  assert.equal(L.validateRegexFilterPattern('[abc').isValid, false);
});

test('Étape 4/11 : Verrouillage des 7 Statuts, liberté des États, migration rétrocompatible et purgeEtatsModuleData', async () => {
  const L = await import('../logic');
  const refs = createDefaultReferenceTables();
  assert.equal(refs.statuts.length, 7);

  for (const s of refs.statuts) {
    const del = deleteReferenceTableItemWithReassignment(refs, [], 'statuts', s.id);
    assert.equal(del.ok, false);
    assert.equal(del.reason, 'system-status-locked');
    assert.throws(() => L.updateReferenceTableItemAndSyncElements(refs, [], 'statuts', { id: s.id, nom: `${s.nom} X`, couleur: s.couleur }));
  }
  assert.throws(() => L.updateReferenceTableItemAndSyncElements(refs, [], 'statuts', { nom: 'Statut Libre', couleur: '#123456' }));
  const colored = L.updateReferenceTableItemAndSyncElements(refs, [], 'statuts', { id: 'stat_active', nom: 'Activé', couleur: '#15803d' });
  assert.equal(colored.item.nom, 'Activé');
  assert.equal(colored.item.couleur, '#15803d');

  // États libres sans verrouillage (création, renommage, suppression jusqu'à liste vide Vierge)
  const created = L.updateReferenceTableItemAndSyncElements({ ...colored.refTables, etats: [] }, [], 'etats', { nom: 'En cours', couleur: '#0284c7' });
  const elList: AgendaElement[] = [{ ...mockElements[0], id_element: 901, statut: 'Activé', statutId: 'stat_active', etat: 'En cours', etatId: created.item.id }];
  const renamed = L.updateReferenceTableItemAndSyncElements(created.refTables, elList, 'etats', { id: created.item.id, nom: 'Validé client', couleur: '#16a34a' });
  assert.equal(renamed.elements[0].etat, 'Validé client');
  const emptied = deleteReferenceTableItemWithReassignment(renamed.refTables, renamed.elements, 'etats', created.item.id, null);
  assert.equal(emptied.ok, true);
  assert.deepEqual(emptied.refTables.etats, []);
  assert.equal(emptied.elements[0].etatId, null);
  assert.equal(emptied.elements[0].etat, undefined);

  // Migration rétrocompatible avec et sans libellés personnalisés
  const migCustom = L.migrateLegacyAgendaStatusesAndModules(
    { statuts: [{ id: 'stat_active', nom: 'Active', couleur: '#3b82f6' }, { id: 'stat_colis', nom: 'Colis expédié', couleur: '#0ea5e9' }] },
    [{ ...mockElements[0], id_element: 1, statut: 'Colis expédié', statutId: 'stat_colis' }],
    { liste_nom: 'Boutique', theme: 'sombre' }
  );
  assert.deepEqual(migCustom.parametres.enabled_modules, ['etats_personnalises']);
  assert.equal(migCustom.refTables.etats?.[0]?.nom, 'Colis expédié');
  assert.equal(migCustom.elements[0].statut, 'Activé');
  assert.equal(migCustom.elements[0].etat, 'Colis expédié');
  assert.equal(migCustom.elements[0].etatId, 'stat_colis');

  const migSysOnly = L.migrateLegacyAgendaStatusesAndModules(
    { statuts: [{ id: 'stat_active', nom: 'Active', couleur: '#3b82f6' }, { id: 'stat_blocage', nom: 'Blocage', couleur: '#ef4444' }] },
    [{ ...mockElements[0], id_element: 2, statut: 'Active' }, { ...mockElements[0], id_element: 3, statut: 'Blocage' }],
    { liste_nom: 'Standard', theme: 'sombre' }
  );
  assert.deepEqual(migSysOnly.parametres.enabled_modules, []);
  assert.equal(migSysOnly.refTables.etats, undefined);
  assert.equal(migSysOnly.elements[0].statut, 'Activé');
  assert.equal(migSysOnly.elements[1].statut, 'Bloqué');

  // purgeEtatsModuleData : suppression totale des données États sans altérer les 7 Statuts (ni leur couleur personnalisée)
  const purged = L.purgeEtatsModuleData(
    { ...colored.refTables, etats: [{ id: 'e1', nom: 'Test', couleur: '#0ea5e9', ordre: 1 }] },
    [{ ...mockElements[0], id_element: 10, statut: 'Activé', statutId: 'stat_active', etat: 'Test', etatId: 'e1' }],
    { liste_nom: 'Boutique', theme: 'sombre', enabled_modules: ['etats_personnalises'], etats_template_id: 'logistique' }
  );
  assert.equal(purged.refTables.etats, undefined);
  assert.equal(purged.refTables.statuts.length, 7);
  assert.equal(purged.refTables.statuts.find((s) => s.id === 'stat_active')?.couleur, '#15803d');
  assert.equal(purged.elements[0].etat, undefined);
  assert.equal(purged.elements[0].etatId, undefined);
  assert.equal(purged.parametres.etats_template_id, undefined);
  assert.deepEqual(purged.parametres.enabled_modules, []);
});

test('Étape 4/11 : Filtres, recherche et tri rétrocompatibles Activé/Active, Bloqué/Blocage et etat conditionné au module', async () => {
  const L = await import('../logic');
  const today = '2026-12-01';
  const baseRefs = createDefaultReferenceTables();
  const refsWithEtats = {
    ...baseRefs,
    etats: [
      { id: 'e1', nom: 'En transit', couleur: '#0284c7', ordre: 1 },
      { id: 'e2', nom: 'Livré', couleur: '#16a34a', ordre: 2 },
    ],
  };
  const items: AgendaElement[] = integrateElementsLogic([], [
    { id_element: 1, titre_element: 'Colis A', date_prevue: today, statut: 'Active', etat: 'En transit', etatId: 'e1' },
    { id_element: 2, titre_element: 'Colis B', date_prevue: today, statut: 'Activé', statutId: 'stat_active', etat: 'Livré', etatId: 'e2' },
    { id_element: 3, titre_element: 'Colis C', date_prevue: today, statut: 'Blocage' },
    { id_element: 4, titre_element: 'Colis D', date_prevue: today, statut: 'Bloqué', statutId: 'stat_blocage' },
    { id_element: 5, titre_element: 'Colis E', date_prevue: today },
  ], 'replace');
  assert.equal(items.find((e) => e.id_element === 5)?.statut, 'Activé');

  assert.deepEqual(filterElements(items, 'statut_activé', today, false, null, null, baseRefs).map((e) => e.id_element), [1, 2, 5]);
  assert.deepEqual(filterElements(items, 'statut_active', today, false, null, null, baseRefs).map((e) => e.id_element), [1, 2, 5]);
  assert.deepEqual(filterElements(items, 'statId:stat_active', today, false, null, null, baseRefs).map((e) => e.id_element), [1, 2, 5]);
  assert.deepEqual(filterElements(items, 'statut_bloqué', today, false, null, null, baseRefs).map((e) => e.id_element), [3, 4]);
  assert.deepEqual(filterElements(items, 'statut_blocage', today, false, null, null, baseRefs).map((e) => e.id_element), [3, 4]);
  assert.deepEqual(filterElements(items, 'statId:stat_blocage', today, false, null, null, baseRefs).map((e) => e.id_element), [3, 4]);

  assert.deepEqual(filterAndSearchElements(items, { filterKey: 'toutes', todayStr: today, searchQuery: 'Activé', refTables: baseRefs }).map((e) => e.id_element), [1, 2, 5]);
  assert.deepEqual(filterAndSearchElements(items, { filterKey: 'toutes', todayStr: today, searchQuery: 'Active', refTables: baseRefs }).map((e) => e.id_element), [1, 2, 5]);
  assert.deepEqual(filterAndSearchElements(items, { filterKey: 'toutes', todayStr: today, searchQuery: 'Bloqué', refTables: baseRefs }).map((e) => e.id_element), [3, 4]);
  assert.deepEqual(filterAndSearchElements(items, { filterKey: 'toutes', todayStr: today, searchQuery: 'Blocage', refTables: baseRefs }).map((e) => e.id_element), [3, 4]);

  // Module etats_personnalises actif : filtres, multicritères, corpus et tri actifs
  assert.deepEqual(filterElements(items, 'etat:e1', today, false, null, null, refsWithEtats, { enabledModules: ['etats_personnalises'] }).map((e) => e.id_element), [1]);
  assert.deepEqual(filterElements(items, 'toutes', today, false, null, null, refsWithEtats, { filterEtatId: 'e2', enabledModules: ['etats_personnalises'] }).map((e) => e.id_element), [2]);
  assert.deepEqual(filterElements(items, 'toutes', today, false, null, null, refsWithEtats, { filter_etats: ['e1', '__none__'], enabledModules: ['etats_personnalises'] }).map((e) => e.id_element), [1, 5, 3, 4]);
  assert.equal(buildMultiCriteriaGroups(refsWithEtats, [], { enabledModules: ['etats_personnalises'] }).some((g) => g.key === 'etats'), true);
  assert.deepEqual(filterElementsByMultiCriteria(items, { ...createEmptyMultiCriteriaFilter(), etats: ['e1'] }, refsWithEtats, [], items, { enabledModules: ['etats_personnalises'] }).map((e) => e.id_element), [1]);
  assert.ok(L.compareElementsByRefTableCriterion(items[0], items[1], 'etats', refsWithEtats, { enabledModules: ['etats_personnalises'] }) < 0);

  // Module etats_personnalises désactivé : 100 % neutre/inactif (aucun élément bloqué)
  assert.equal(filterElements(items, 'etat:e1', today, false, null, null, refsWithEtats, { enabledModules: [] }).length, 5);
  assert.equal(filterElements(items, 'toutes', today, false, null, null, refsWithEtats, { filterEtatId: 'e1', filter_etats: ['e2'], parametres: { enabled_modules: [] } }).length, 5);
  assert.equal(buildMultiCriteriaGroups(refsWithEtats, [], { enabledModules: [] }).some((g) => g.key === 'etats'), false);
  assert.equal(isMultiCriteriaFilterActive({ ...createEmptyMultiCriteriaFilter(), etats: ['e1'] }, { refTables: refsWithEtats, enabledModules: [] }), false);
  assert.equal(filterElementsByMultiCriteria(items, { ...createEmptyMultiCriteriaFilter(), etats: ['e1'] }, refsWithEtats, [], items, { enabledModules: [] }).length, 5);
  assert.equal(L.compareElementsByRefTableCriterion(items[0], items[1], 'etats', refsWithEtats, { enabledModules: [] }), 0);
  assert.equal(buildExpandedElementSearchCorpus(items[0], { refTables: refsWithEtats, enabledModules: [] }).includes('En transit'), false);
});




