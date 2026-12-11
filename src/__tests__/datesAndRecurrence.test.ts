import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isElementCritique,
  getPriorityMeta,
  getPriorityColor,
  getDailyElementDisplayColor,
  adjustToNextBusinessDay,
  calculateNextOccurrence,
  toggleElementCompleteWithRecurrence,
  generateVirtualRecurrences,
  normalizeMaxElementsPerDay,
  isMonthlyDayOverloaded,
  normalizeNonWorkingDays,
  formatDateISO,
  applySelectionAction,
  filterElements,
  filterAndSearchElements,
  filterElementsForYear,
  formatPersonName,
  sortElements,
  DEFAULT_SORT_CONFIG,
  serializeTableToCsv,
  parseCsvWithDelimiter,
  UTF8_BOM,
  TABLE_DEFAULT_COLUMNS,
  serializeTableToStandardCsv,
  detectCsvDelimiter,
  parseUniversalCsv,
  buildDefaultZipFilename,
  resolveAgendaZipFilename,
  inferAgendaNameFromZipFilename,
  sanitizeAgendaId,
  integrateElementsLogic,
  normalizeExcelDateValue,
  autoDetectExcelMapping,
  applyExcelMappingToRows,
  moveElementToDate,
  reorderElements,
  countAgendaElements,
  countActiveElementsForAgenda,
  isElementActiveForAgendaCount,
  deleteElementsFromList,
  countCalendarElements,
  extractFinalSpeechTranscript,
  extractLatestSpeechTranscript,
  shouldAutoStartVoiceDictation,
  computeReorderedIds,
  getElementIntraDayKey,
  canDropElementOnDate,
  reorderIntraDayElements,
  filterElementsByDateRange,
  extractSpreadsheetId,
  mergeAgendaStateForRemoteSync,
  normalizeAppTheme,
  DEFAULT_APP_THEME,
  normalizeMediaList,
  getPrimaryPhotoFromMedias,
  formatDateFR,
  formatDayHeaderFR,
  formatDateLongFR,
  stripDicteeActionFromUrl,
  countVisibleElements,
  transferElementsBetweenAgendas,
  computeMenuDropPosition,
  reorderElementListByVisibleOrder,
  dissociateVirtualOccurrence,
  getActiveOrderDirection,
  shouldUpdateDateOnElementDrop,
  buildGlobalBackupZipFilename,
  sanitizeZipFolderName,
  detectBatchAgendaConflicts,
  APP_NAME,
  APP_VERSION,
  APP_FULL_TITLE,
  createDefaultReferenceTables,
  cloneReferenceTables,
  ensureReferenceTablesForElements,
  updateReferenceTableItemAndSyncElements,
  deleteReferenceTableItemWithReassignment,
  reparentAndReorderElementHierarchy,
  duplicateElementsWithCascade,
  purgeExpiredTrashElements,
  normalizeRecurrenceWeekDaysMap,
  applyAgendaOccurrenceOrElementDrop,
  reconcileMovedRecurringException,
  purgeObsoleteVirtualIntraDayKeys,
  getRecurrenceExceptionParentId,
  getRecurrenceExceptionOriginDate,
  IncrementalAgendaProjectionCache,
  AgendaElement,
  Personne,
  Parametres,
  type BusinessDaysConfig,
} from '../logic.ts';
import {
  DEFAULT_STATUTS,
  normalizeRefTableItems,
  normalizeEtatRefTableItems,
  migrateLegacyAgendaStatusesAndModules,
  getEffectiveStatusSystemCode,
} from '../domain/referenceTablesAndSchema.ts';
import OfflineDB from '../offlineStorage.ts';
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

const today = '2026-11-07';


test('isElementCritique correctly identifies urgent overdue element as critique', () => {
  assert.equal(isElementCritique(mockElements[0], today), true);
  assert.equal(isElementCritique(mockElements[1], today), false); // super critique, not calculated critique
  assert.equal(isElementCritique(mockElements[3], today), false); // terminé
});

test('getPriorityMeta returns textual badge without colored circles/symbols (Point 31)', () => {
  const meta0 = getPriorityMeta(mockElements[0], today);
  assert.equal(meta0.label, 'Critique');
  assert.equal(meta0.colorClass, 'badge-critique');
  assert.equal((meta0 as any).symbol, undefined);

  const meta1 = getPriorityMeta(mockElements[1], today);
  assert.equal(meta1.label, 'Super Critique');
  assert.equal(meta1.colorClass, 'badge-super-critique');

  const meta2 = getPriorityMeta(mockElements[2], today);
  assert.equal(meta2.label, 'Important');
  assert.equal(meta2.colorClass, 'badge-important');
});

test('adjustToNextBusinessDay shifts Saturday and Sunday to Monday', () => {
  const saturday = new Date(2026, 10, 7);
  const adjustedSat = adjustToNextBusinessDay(saturday);
  assert.equal(adjustedSat.getDay(), 1); // Monday (2026-11-09)
  assert.equal(adjustedSat.getDate(), 9);

  const sunday = new Date(2026, 10, 8);
  const adjustedSun = adjustToNextBusinessDay(sunday);
  assert.equal(adjustedSun.getDay(), 1); // Monday
  assert.equal(adjustedSun.getDate(), 9);

  const tuesday = new Date(2026, 10, 10);
  const adjustedTue = adjustToNextBusinessDay(tuesday);
  assert.equal(adjustedTue.getDay(), 2); // stays Tuesday
});

test('calculateNextOccurrence computes recurrence and shifts weekend if needed', () => {
  const nextDaily = calculateNextOccurrence('2026-11-06', { recursif: true, recurrence_unit: 'jour' });
  assert.equal(nextDaily, '2026-11-09');

  const nextWeekly = calculateNextOccurrence('2026-11-03', { recursif: true, recurrence_unit: 'semaine' });
  assert.equal(nextWeekly, '2026-11-10');
});

test('toggleElementCompleteWithRecurrence generates next occurrence and resets completed recurring element to aucune', () => {
  const recurringParent: AgendaElement = {
    id_element: 100,
    titre_element: 'Point hebdomadaire équipe',
    date_prevue: '2026-11-12',
    priorite: 'Important',
    statut: 'Active',
    recurrence_unit: 'semaine',
    selection: false,
    duree_prevue: 30,
    duree_reelle: 15,
    id_responsable: 1,
    recursif: true,
  };

  // 1. Marquer comme terminée -> génère la copie suivante (semaine) et passe l'élément initial en ponctuel (aucune)
  const step1 = toggleElementCompleteWithRecurrence([recurringParent], 100);
  assert.equal(step1.reactivated, false);
  assert.equal(step1.nextDate, '2026-11-19');
  assert.equal(step1.elements.length, 2);

  const completedInitial = step1.elements.find((t) => t.id_element === 100)!;
  const generatedNext = step1.elements.find((t) => t.id_element === 101)!;
  assert.equal(completedInitial.statut, 'Terminé');
  assert.equal(completedInitial.recurrence_unit, 'aucune');
  assert.equal(completedInitial.recursif, false);

  assert.equal(generatedNext.statut, 'Activé');
  assert.equal(generatedNext.date_prevue, '2026-11-19');
  assert.equal(generatedNext.recurrence_unit, 'semaine');
  assert.equal(generatedNext.recursif, true);
  assert.equal(generatedNext.duree_reelle, 0);

  // 2. Annuler l'état Terminé (réactiver l'élément initial) puis le re-terminer -> aucun doublon généré
  const step2 = toggleElementCompleteWithRecurrence(step1.elements, 100);
  assert.equal(step2.reactivated, true);
  const reactivated = step2.elements.find((t) => t.id_element === 100)!;
  assert.equal(reactivated.statut, 'Activé');
  assert.equal(reactivated.recurrence_unit, 'aucune');
  assert.equal(reactivated.recursif, false);

  const step3 = toggleElementCompleteWithRecurrence(step2.elements, 100);
  assert.equal(step3.nextDate, null);
  assert.equal(step3.elements.length, 2, 'Aucune nouvelle occurrence dupliquée ne doit être créée');
});

test('filterElements filters by status, delay, priority and person', () => {
  const toutes = filterElements(mockElements, 'toutes', today);
  assert.equal(toutes.length, 4); // ignores Supprimé

  const actives = filterElements(mockElements, 'actives', today);
  assert.equal(actives.length, 3);

  const terminees = filterElements(mockElements, 'terminees', today);
  assert.equal(terminees.length, 1);
  assert.equal(terminees[0].id_element, 4);

  const retard = filterElements(mockElements, 'en_retard', today);
  assert.equal(retard.length, 1);
  assert.equal(retard[0].id_element, 1);

  const selectionnees = filterElements(mockElements, 'selectionnees', today);
  assert.equal(selectionnees.length, 1);
  assert.equal(selectionnees[0].id_element, 2);

  // Filter on person
  const person1Elements = filterElements(mockElements, 'toutes', today, false, 1);
  assert.equal(person1Elements.length, 2); // id 1 and 3

  const person2Elements = filterElements(mockElements, 'toutes', today, false, 2);
  assert.equal(person2Elements.length, 1); // id 2

  const withExtraStatuses: AgendaElement[] = [
    ...mockElements,
    { ...mockElements[0], id_element: 90, statut: 'En attente' },
    { ...mockElements[0], id_element: 91, statut: 'Blocage' },
    { ...mockElements[0], id_element: 92, statut: 'Reporté' },
    { ...mockElements[0], id_element: 93, statut: 'Active', isTrash: true },
  ];
  assert.equal(filterElements(withExtraStatuses, 'actives', today).length, 6);
});

test('sortElements sorts strictly by date_prevue then priority weight then title (Point 32)', () => {
  const elementsToSort: AgendaElement[] = [
    { ...mockElements[2], date_prevue: '2026-11-10', priorite: 'Normale', titre_element: 'B' },
    { ...mockElements[1], date_prevue: '2026-11-10', priorite: 'Super Critique', titre_element: 'A' },
    { ...mockElements[0], date_prevue: '2026-11-05', priorite: 'Urgent', titre_element: 'Z' },
  ];

  const sorted = sortElements(elementsToSort);
  assert.equal(sorted[0].date_prevue, '2026-11-05'); // earliest date first
  assert.equal(sorted[1].priorite, 'Super Critique'); // higher priority first on same date
  assert.equal(sorted[2].priorite, 'Normale');
});

test('serializeTableToCsv and parseCsvWithDelimiter use strict RFC-4180 comma/semicolon without custom "///" separator', () => {
  const originalRows = [
    { id: 1, titre: 'Élément A, "Urgent"', desc: 'Ligne 1\nLigne 2', active: true },
    { id: 2, titre: 'Élément B', desc: 'Sans retour', active: false },
  ];

  const csv = serializeTableToCsv(originalRows);
  assert.ok(csv.startsWith(UTF8_BOM));
  assert.ok(!csv.includes('///'), 'Custom separator "///" must not be emitted in v1.6.2');
  assert.ok(csv.includes('id,titre,desc,active'));

  const parsed = parseCsvWithDelimiter(csv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].id, '1');
  assert.equal(parsed[0].titre, 'Élément A, "Urgent"');
  assert.equal(parsed[0].desc, 'Ligne 1\nLigne 2');
  assert.equal(parsed[0].active, '1');
});

test('formatPersonName outputs readable person string', () => {
  const p: Personne = {
    id_personne: 1,
    type_acteur: 2,
    nom: 'Dupont',
    prenom: 'Jean',
    entreprise: 'Acme Corp',
    role: 'Responsable',
  };
  assert.equal(formatPersonName(p), 'Dupont Jean');
  assert.equal(formatPersonName(undefined), 'Non assigné');
});

test('integrateElementsLogic replaces and merges elements and maintains sort', () => {
  const incoming = [
    { titre_element: 'Élément B', date_prevue: '2026-11-20', priorite: 'Normale' as const, ordre: 10 },
    { titre_element: 'Élément A', date_prevue: '2026-11-10', priorite: 'Super Critique' as const, ordre: 5 },
  ];
  const replaced = integrateElementsLogic(mockElements, incoming, 'replace');
  assert.equal(replaced.length, 2);
  assert.equal(replaced[0].titre_element, 'Élément A'); // sorted earlier date
  assert.equal(replaced[0].ordre, 5);
  assert.equal(replaced[0].statut, 'Activé');
  assert.equal(replaced[1].titre_element, 'Élément B');
  assert.equal(replaced[1].ordre, 10);
  assert.equal(replaced[1].statut, 'Activé');

  const legacyImported = integrateElementsLogic(
    [],
    [
      { id_element: 501, titre_element: 'Hérité A', date_prevue: '2026-11-10', priorite: 'Normale', statut: 'Active' },
      { id_element: 502, titre_element: 'Hérité B', date_prevue: '2026-11-11', priorite: 'Normale', statut: 'Blocage' },
    ],
    'replace'
  );
  assert.equal(legacyImported.find((e) => e.id_element === 501)?.statut, 'Active');
  assert.equal(legacyImported.find((e) => e.id_element === 502)?.statut, 'Blocage');
  const normalizedLegacy = ensureReferenceTablesForElements(undefined, legacyImported);
  assert.equal(normalizedLegacy.elements.find((e) => e.id_element === 501)?.statut, 'Activé');
  assert.equal(normalizedLegacy.elements.find((e) => e.id_element === 502)?.statut, 'Bloqué');
});

test('moveElementToDate updates date_prevue of specified element', () => {
  const updated = moveElementToDate(mockElements, 1, '2026-11-25');
  const element1 = updated.find((t) => t.id_element === 1);
  assert.equal(element1?.date_prevue, '2026-11-25');
  // Original array remains immutable
  assert.equal(mockElements[0].date_prevue, '2026-11-05');
});

test('moveElementToDate handles non-existent or invalid date gracefully', () => {
  const unchanged1 = moveElementToDate(mockElements, 9999, '2026-11-25');
  assert.equal(unchanged1.length, mockElements.length);

  const unchanged2 = moveElementToDate(mockElements, 1, 'invalid-date');
  assert.equal(unchanged2, mockElements);
});

test('reorderElements repositions element before or after target element', () => {
  const elements: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, titre_element: 'AgendaElement 1' },
    { ...mockElements[1], id_element: 2, titre_element: 'AgendaElement 2' },
    { ...mockElements[2], id_element: 3, titre_element: 'AgendaElement 3' },
  ];

  // Move AgendaElement 3 before AgendaElement 1
  const reordered1 = reorderElements(elements, 3, 1, 'before');
  assert.deepEqual(reordered1.map((t) => t.id_element), [3, 1, 2]);

  // Move AgendaElement 1 after AgendaElement 3
  const reordered2 = reorderElements(elements, 1, 3, 'after');
  assert.deepEqual(reordered2.map((t) => t.id_element), [2, 3, 1]);

  // Move AgendaElement 1 after AgendaElement 2 and change date
  const reorderedWithDate = reorderElements(elements, 1, 2, 'after', '2026-12-01');
  assert.deepEqual(reorderedWithDate.map((t) => t.id_element), [2, 1, 3]);
  assert.equal(reorderedWithDate[1].date_prevue, '2026-12-01');
});

test('formatPersonName outputs clean Nom Prénom without [object Object] (Bug Fix)', () => {
  const p1 = { id_personne: 1, prenom: 'David', nom: 'Neuwels', entreprise: 'DN Pro' };
  assert.equal(formatPersonName(p1), 'Neuwels David');

  const p2 = { id_personne: 2, prenom: 'Claire', nom: '' };
  assert.equal(formatPersonName(p2), 'Claire');

  const p3 = { id_personne: 3, entreprise: 'Cloud SAS' };
  assert.equal(formatPersonName(p3), 'Cloud SAS');

  // Verify it never produces [object Object]
  assert.ok(!formatPersonName(p1).includes('object'));
});

test('getPriorityColor returns unified List view hex colors in light and dark modes and cyan for virtual recurrences', () => {
  assert.equal(getPriorityColor(mockElements[0], today), '#b91c1c'); // critique (urgent en retard)
  assert.equal(getPriorityColor(mockElements[1], today), '#7e22ce'); // super critique
  assert.equal(getPriorityColor(mockElements[2], today), '#15803d'); // important (vert)
  assert.equal(getPriorityColor(mockElements[3], today), '#475569'); // normale (ardoise)

  // Occurrences virtuelles doivent toujours être en cyan
  const virtualElement: AgendaElement = {
    ...mockElements[1],
    id_element: -20001,
    isVirtualRecurrence: true,
  };
  assert.equal(getPriorityColor(virtualElement, today), '#06b6d4');
  assert.equal(getPriorityColor(mockElements[2], today, true), '#4ade80'); // important sombre
});

test('getDailyElementDisplayColor harmonizes priority colors with List view, cyan for virtual recurrences, and grey for completed elements', () => {
  const activeUrgentToday: AgendaElement = { ...mockElements[2], priorite: 'Urgent', date_prevue: today, statut: 'Active' };
  const activeNormale: AgendaElement = { ...mockElements[3], statut: 'Active', priorite: 'Normale', date_prevue: today };
  const virtualElement: AgendaElement = { ...mockElements[1], id_element: -20002, isVirtualRecurrence: true, statut: 'Active' };

  // Thème clair : couleurs harmonisées avec la vue Agenda des éléments
  assert.equal(getDailyElementDisplayColor(mockElements[1], today), '#7e22ce'); // Super Critique
  assert.equal(getDailyElementDisplayColor(mockElements[0], today), '#b91c1c'); // Critique (Urgent en retard)
  assert.equal(getDailyElementDisplayColor(activeUrgentToday, today), '#1d4ed8'); // Urgent (bleu)
  assert.equal(getDailyElementDisplayColor(mockElements[2], today), '#15803d'); // Important (vert)
  assert.equal(getDailyElementDisplayColor(activeNormale, today), '#475569'); // Normale (ardoise)

  // Terminée -> gris (#888888), même si priorité élevée
  assert.equal(getDailyElementDisplayColor(mockElements[3], today), '#888888');
  assert.equal(getDailyElementDisplayColor({ ...mockElements[1], statut: 'Terminé' }, today), '#888888');

  // Occurrence virtuelle -> toujours cyan (#06b6d4)
  assert.equal(getDailyElementDisplayColor(virtualElement, today), '#06b6d4');

  // Thème sombre -> variantes contrastées de chaque priorité
  assert.equal(getDailyElementDisplayColor(mockElements[1], today, true), '#c084fc');
  assert.equal(getDailyElementDisplayColor(mockElements[0], today, true), '#f87171');
  assert.equal(getDailyElementDisplayColor(activeUrgentToday, today, true), '#60a5fa');
  assert.equal(getDailyElementDisplayColor(mockElements[2], today, true), '#4ade80');
  assert.equal(getDailyElementDisplayColor(activeNormale, today, true), '#cbd5e1');
});

test('generateVirtualRecurrences creates virtual future occurrences without duplicate stacking on Mondays', () => {
  // Élément quotidienne commençant un vendredi
  const dailyElement: AgendaElement = {
    id_element: 20,
    titre_element: 'Rapport quotidien du matin',
    date_prevue: '2026-11-06', // Vendredi
      priorite: 'Urgent',
    statut: 'Active',
    recurrence_unit: 'jour',
    selection: false,
    duree_prevue: 15,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
  };

  const start = new Date(Date.UTC(2026, 10, 6)); // Vendredi 6 Nov
  const end = new Date(Date.UTC(2026, 10, 10)); // Mardi 10 Nov

  const virtuals = generateVirtualRecurrences([dailyElement], start, end);
  // Vérifier qu'il n'y a PAS plusieurs occurrences sur le Lundi 2026-11-09
  const mondayOccurrences = virtuals.filter((v) => v.date_prevue === '2026-11-09');
  assert.equal(mondayOccurrences.length, 1, 'Il ne doit y avoir qu UNE SEULE occurrence le lundi (pas de triplon)');

  // Vérifier que toutes les occurrences sont virtuelles et portent bien isVirtualRecurrence
  assert.ok(virtuals.length > 0);
  assert.ok(virtuals.every((v) => v.isVirtualRecurrence === true));
});

test('generateVirtualRecurrences creates virtual future occurrences using RRule without DB duplication', () => {
  const recurringElement: AgendaElement = {
    id_element: 10,
    titre_element: 'Point hebdomadaire d\'équipe',
    date_prevue: '2026-11-02', // Lundi
    priorite: 'Important',
    statut: 'Active',
    recurrence_unit: 'semaine',
    selection: false,
    duree_prevue: 45,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
  };

  const start = new Date(Date.UTC(2026, 10, 1));
  const end = new Date(Date.UTC(2026, 10, 30));

  const virtuals = generateVirtualRecurrences([recurringElement], start, end);
  assert.ok(virtuals.length >= 3, `Expected at least 3 occurrences, got ${virtuals.length}`);
  assert.ok(virtuals.every((v) => v.isVirtualRecurrence === true));
  assert.ok(virtuals.every((v) => v.parent_element_id === 10));
  // Original date 2026-11-02 must be excluded from virtuals
  assert.ok(!virtuals.some((v) => v.date_prevue === '2026-11-02'));
  // Occurrences must have negative IDs
  assert.ok(virtuals.every((v) => v.id_element < 0));
});

test('generateVirtualRecurrences preserves weekly, daily, and weekend-shifted occurrences at local midnight boundaries', () => {
  const weeklyElement: AgendaElement = {
    id_element: 30,
    titre_element: 'Revue hebdo',
    date_prevue: '2026-11-12', // Jeudi
    priorite: 'Important',
    statut: 'Active',
    recurrence_unit: 'semaine',
    selection: false,
    duree_prevue: 30,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
  };
  const sundayElement: AgendaElement = {
    id_element: 31,
    titre_element: 'Point mensuel dimanche -> lundi',
    date_prevue: '2026-10-15',
    priorite: 'Normale',
    statut: 'Active',
    recurrence_unit: 'mois', // 2026-11-15 est Dimanche -> décalé au Lundi 2026-11-16
    selection: false,
    duree_prevue: 20,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
  };

  // Fenêtre hebdomadaire Lundi 2026-11-16 au Dimanche 2026-11-22 en minuit local
  const weekStart = new Date(2026, 10, 16);
  const weekEnd = new Date(2026, 10, 22);
  const weekVirtuals = generateVirtualRecurrences([weeklyElement, sundayElement], weekStart, weekEnd);
  assert.ok(weekVirtuals.some((v) => v.parent_element_id === 30 && v.date_prevue === '2026-11-19'));
  assert.ok(weekVirtuals.some((v) => v.parent_element_id === 31 && v.date_prevue === '2026-11-16'));

  // Fenêtre journalière unique sur 2026-11-19 en minuit local
  const singleDay = new Date(2026, 10, 19);
  const dayVirtuals = generateVirtualRecurrences([weeklyElement], singleDay, singleDay);
  assert.equal(dayVirtuals.length, 1);
  assert.equal(dayVirtuals[0].date_prevue, '2026-11-19');
});

test('applySelectionAction selects only visible elements when true, and deselects all when false', () => {
  const all: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, selection: false },
    { ...mockElements[1], id_element: 2, selection: false },
    { ...mockElements[2], id_element: 3, selection: false },
  ];
  const visible = [all[1]]; // only element 2 visible

  // When true: only element 2 is selected
  const selected = applySelectionAction(all, visible, true);
  assert.equal(selected.find((t) => t.id_element === 1)?.selection, false);
  assert.equal(selected.find((t) => t.id_element === 2)?.selection, true);
  assert.equal(selected.find((t) => t.id_element === 3)?.selection, false);

  // When false: all elements are deselected
  const deselected = applySelectionAction(selected, visible, false);
  assert.ok(deselected.every((t) => t.selection === false));
});

test('countAgendaElements counts only active real elements excluding trash, completed, and virtual occurrences', () => {
  const elements: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, statut: 'Active' },
    { ...mockElements[1], id_element: 2, statut: 'Terminé' },
    { ...mockElements[2], id_element: 3, statut: 'Active', isTrash: true },
    { ...mockElements[3], id_element: -101, statut: 'Active', isVirtualRecurrence: true },
    { ...mockElements[0], id_element: 4, statut: 'Active' },
  ];

  // Only element 1 and element 4 should be counted
  assert.equal(countAgendaElements(elements), 2);
});

test('countCalendarElements counts active elements including virtual occurrences but excluding trash and completed', () => {
  const elements: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, statut: 'Active' },
    { ...mockElements[1], id_element: 2, statut: 'Terminé' },
    { ...mockElements[2], id_element: 3, statut: 'Active', isTrash: true },
    { ...mockElements[3], id_element: -101, statut: 'Active', isVirtualRecurrence: true },
    { ...mockElements[0], id_element: 4, statut: 'Active' },
  ];

  // AgendaElement 1, virtual occurrence -101, and element 4 should be counted (total 3)
  assert.equal(countCalendarElements(elements), 3);
});

test('serializeTableToStandardCsv emits UTF-8 BOM and RFC-4180 quoted multiline cells', () => {
  const rows = [
    {
      id_element: 1,
      titre_element: 'Réunion "Budget", Q4',
      desc: 'Ligne 1\nLigne 2',
      selection: true,
    },
  ];
  const csv = serializeTableToStandardCsv(rows, TABLE_DEFAULT_COLUMNS.elements);
  assert.ok(csv.startsWith(UTF8_BOM), 'CSV must start with UTF-8 BOM for Excel');
  assert.ok(csv.includes('"Réunion ""Budget"", Q4"'));
  assert.ok(csv.includes('"Ligne 1\nLigne 2"'));

  const parsed = parseUniversalCsv(csv);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].titre_element, 'Réunion "Budget", Q4');
  assert.equal(parsed[0].desc, 'Ligne 1\nLigne 2');
  assert.equal(parsed[0].selection, '1');
});

test('parseUniversalCsv auto-detects BOM + comma and semicolon RFC-4180 delimiters', () => {
  const semiCsv = `${UTF8_BOM}id_element;titre_element;priorite\r\n12;"Audit; Complet";Urgent\r\n`;
  assert.equal(detectCsvDelimiter(semiCsv), ';');
  const p1 = parseUniversalCsv(semiCsv);
  assert.equal(p1.length, 1);
  assert.equal(p1[0].id_element, '12');
  assert.equal(p1[0].titre_element, 'Audit; Complet');

  const commaCsv = 'id_element,titre_element,desc\r\n5,Test,"A\nB"';
  assert.equal(detectCsvDelimiter(commaCsv), ',');
  const p2 = parseUniversalCsv(commaCsv);
  assert.equal(p2.length, 1);
  assert.equal(p2[0].desc, 'A\nB');
});

test('buildDefaultZipFilename, resolveAgendaZipFilename, inferAgendaNameFromZipFilename and sanitizeAgendaId handle accents and spaces cleanly', () => {
  assert.equal(buildDefaultZipFilename('Projet X', '2026-11-12'), 'agenda_Projet_X_2026-11-12.zip');
  assert.equal(resolveAgendaZipFilename('Nouvel Agenda', '', '2026-11-12'), 'agenda_Nouvel_Agenda_2026-11-12.zip');
  assert.equal(resolveAgendaZipFilename('Nouvel Agenda', undefined, '2026-11-12'), 'agenda_Nouvel_Agenda_2026-11-12.zip');
  assert.equal(resolveAgendaZipFilename('Nouvel Agenda', 'mon_export', '2026-11-12'), 'mon_export.zip');
  assert.equal(inferAgendaNameFromZipFilename('agenda_Projet_X_2026-11-12.zip'), 'Projet X');
  assert.equal(inferAgendaNameFromZipFilename('Travail.zip'), 'Travail');
  assert.equal(sanitizeAgendaId('Privé / Maison 2026!'), 'prive_maison_2026');
});

test('normalizeNonWorkingDays handles CSV strings, arrays, numeric codes, empty selections, and fallbacks', () => {
  assert.deepEqual(normalizeNonWorkingDays(undefined), ['Samedi', 'Dimanche']);
  assert.deepEqual(normalizeNonWorkingDays(''), []);
  assert.deepEqual(normalizeNonWorkingDays([]), []);
  assert.deepEqual(normalizeNonWorkingDays('Dimanche,Vendredi,mercredi,Dimanche'), ['Mercredi', 'Vendredi', 'Dimanche']);
  assert.deepEqual(normalizeNonWorkingDays('5;6'), ['Vendredi', 'Samedi']);
});

test('adjustToNextBusinessDay and calculateNextOccurrence honor enabled flag and custom non-working days', () => {
  // Disabled: Saturday stays Saturday, daily element on Friday lands on Saturday
  const saturday = new Date(2026, 10, 7);
  assert.equal(formatDateISO(adjustToNextBusinessDay(saturday, { enabled: false, nonWorkingDays: ['Samedi', 'Dimanche'] })), '2026-11-07');
  assert.equal(
    calculateNextOccurrence('2026-11-06', { recursif: true, recurrence_unit: 'jour' }, { enabled: false, nonWorkingDays: ['Samedi', 'Dimanche'] }),
    '2026-11-07'
  );

  // Custom non-working days: Mercredi + Samedi + Dimanche (4-day workweek)
  // Tuesday 2026-11-10 + jour -> Wednesday 2026-11-11 (non-working) -> shifts to Thursday 2026-11-12
  assert.equal(
    calculateNextOccurrence('2026-11-10', { recursif: true, recurrence_unit: 'jour' }, { enabled: true, nonWorkingDays: ['Mercredi', 'Samedi', 'Dimanche'] }),
    '2026-11-12'
  );

  // Custom Middle East workweek: Vendredi + Samedi non-working -> Thursday 2026-11-05 + jour shifts to Sunday 2026-11-08
  assert.equal(
    calculateNextOccurrence('2026-11-05', { recursif: true, recurrence_unit: 'jour' }, { enabled: true, nonWorkingDays: ['Vendredi', 'Samedi'] }),
    '2026-11-08'
  );
});

test('generateVirtualRecurrences respects disabled business days and custom non-working days', () => {
  const dailyElement: AgendaElement = {
    id_element: 88,
    titre_element: 'Contrôle quotidien',
    date_prevue: '2026-11-06', // Friday
    priorite: 'Normale',
    statut: 'Active',
    recurrence_unit: 'jour',
    selection: false,
    duree_prevue: 15,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
  };
  const start = new Date(2026, 10, 6);
  const end = new Date(2026, 10, 10);

  // Disabled -> generates Saturday (07) and Sunday (08)
  const disabledVirtuals = generateVirtualRecurrences([dailyElement], start, end, {
    enabled: false,
    nonWorkingDays: ['Samedi', 'Dimanche'],
  });
  assert.deepEqual(
    disabledVirtuals.map((v) => v.date_prevue),
    ['2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10']
  );

  // Custom non-working days: Dimanche + Lundi -> Saturday (07) kept, Sunday (08) & Monday (09) skipped, Tuesday (10) kept
  const customVirtuals = generateVirtualRecurrences([dailyElement], start, end, {
    enabled: true,
    nonWorkingDays: ['Dimanche', 'Lundi'],
  });
  assert.deepEqual(
    customVirtuals.map((v) => v.date_prevue),
    ['2026-11-07', '2026-11-10']
  );

  // Weekly element landing on configured non-working Wednesday shifts to Thursday
  const weeklyElement: AgendaElement = {
    ...dailyElement,
    id_element: 89,
    date_prevue: '2026-11-04', // Wednesday
    recurrence_unit: 'semaine',
  };
  const weeklyCustom = generateVirtualRecurrences(
    [weeklyElement],
    new Date(2026, 10, 4),
    new Date(2026, 10, 14),
    { enabled: true, nonWorkingDays: ['Mercredi', 'Samedi', 'Dimanche'] }
  );
  assert.deepEqual(
    weeklyCustom.map((v) => v.date_prevue),
    ['2026-11-12'] // 2026-11-11 (Wednesday) shifted to Thursday 2026-11-12
  );
});

test('parametres CSV round-trips jours_ouvres_auto, jours_non_travailles, and nb_max_elements_jour cleanly', () => {
  const csv = serializeTableToStandardCsv(
    [
      {
        liste_nom: 'Bureau',
        jours_ouvres_auto: false,
        jours_non_travailles: ['Mercredi', 'Vendredi'].join(','),
        nb_max_elements_jour: 8,
      },
    ],
    TABLE_DEFAULT_COLUMNS.parametres
  );
  const parsed = parseUniversalCsv(csv);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].jours_ouvres_auto, '0');
  assert.deepEqual(normalizeNonWorkingDays(parsed[0].jours_non_travailles), ['Mercredi', 'Vendredi']);
  assert.equal(normalizeMaxElementsPerDay(parsed[0].nb_max_elements_jour), 8);
});

test('normalizeMaxElementsPerDay and isMonthlyDayOverloaded enforce strict greater-than threshold', () => {
  assert.equal(normalizeMaxElementsPerDay(undefined), 5);
  assert.equal(normalizeMaxElementsPerDay('0'), 5);
  assert.equal(normalizeMaxElementsPerDay('12'), 12);
  assert.equal(isMonthlyDayOverloaded(5, 5), false);
  assert.equal(isMonthlyDayOverloaded(6, 5), true);
  assert.equal(isMonthlyDayOverloaded(3, 2), true);
  assert.equal(isMonthlyDayOverloaded(2, 2), false);
});

test('Nouveau status is always sorted first and displays contrasted yellow in light and dark modes (v1.6.2)', () => {
  const newElementFutureLow: AgendaElement = {
    ...mockElements[2],
    id_element: 901,
    titre_element: 'Note dictée à la volée',
    date_prevue: '2027-12-31',
    priorite: 'Normale',
    statut: 'Nouveau',
  };
  const urgentToday: AgendaElement = {
    ...mockElements[1],
    id_element: 902,
    date_prevue: '2026-01-01',
    priorite: 'Super Critique',
    statut: 'Active',
  };

  // Even under reversed/priority/date custom sort, Nouveau stays on top
  const defaultSorted = sortElements([urgentToday, newElementFutureLow], DEFAULT_SORT_CONFIG);
  assert.equal(defaultSorted[0].id_element, 901);

  const customSorted = sortElements([urgentToday, newElementFutureLow], [
    { field: 'priorite', direction: 'desc' },
    { field: 'date_prevue', direction: 'asc' },
  ]);
  assert.equal(customSorted[0].id_element, 901);

  // Contrasted yellow in both themes
  assert.equal(getDailyElementDisplayColor(newElementFutureLow, today, false), '#b45309');
  assert.equal(getDailyElementDisplayColor(newElementFutureLow, today, true), '#fde047');
});

test('filterAndSearchElements applies hideRecurrences, filters, and search identically across elements and virtual occurrences', () => {
  const recurring: AgendaElement = {
    ...mockElements[2],
    id_element: 50,
    titre_element: 'Point hebdo sécurité',
    date_prevue: '2026-11-09',
    priorite: 'Urgent',
    statut: 'Active',
    recurrence_unit: 'semaine',
    recursif: true,
    id_responsable: 2,
  };
  const normal: AgendaElement = {
    ...mockElements[0],
    id_element: 51,
    titre_element: 'Préparer budget',
    date_prevue: '2026-11-10',
    priorite: 'Normale',
    statut: 'Active',
    id_responsable: 1,
  };
  const virtuals = generateVirtualRecurrences([recurring], new Date(2026, 10, 1), new Date(2026, 10, 30));
  const combined = [recurring, normal, ...virtuals];

  // With hideRecurrences=false and regexFilter='sécurité', matches parent + all virtual occurrences
  const withVirt = filterAndSearchElements(combined, {
    filterKey: 'toutes',
    todayStr: today,
    hideRecurrences: false,
    regexFilter: 'sécurité',
  });
  assert.ok(withVirt.length > 1);
  assert.ok(withVirt.some((t) => t.isVirtualRecurrence));

  // With hideRecurrences=true, excludes all virtual occurrences while preserving standard elements
  const hiddenVirt = filterAndSearchElements(combined, {
    filterKey: 'toutes',
    todayStr: today,
    hideRecurrences: true,
  });
  assert.equal(hiddenVirt.some((t) => t.isVirtualRecurrence), false);
  assert.equal(hiddenVirt.length, 2);
});

test('filterElementsForYear strictly isolates calendar year to prevent false non-zero counts in previous empty years', () => {
  const elementsIn2026: AgendaElement[] = [
    { ...mockElements[0], date_prevue: '2026-01-05' },
    { ...mockElements[1], date_prevue: '2026-11-07' },
  ];
  assert.equal(filterElementsForYear(elementsIn2026, 2025).length, 0);
  assert.equal(filterElementsForYear(elementsIn2026, 2026).length, 2);
  assert.equal(filterElementsForYear(elementsIn2026, 2027).length, 0);
});

test('Excel autoDetectExcelMapping, date normalization, and row mapping transform arbitrary spreadsheets accurately', () => {
  assert.equal(normalizeExcelDateValue('18/11/2026'), '2026-11-18');
  assert.equal(normalizeExcelDateValue(46333), '2026-11-07');

  const headers = ['Libellé', 'Échéance', 'Urgence', 'Colonne Inconnue'];
  const mapping = autoDetectExcelMapping(headers);
  assert.equal(mapping['Libellé'], 'titre_element');
  assert.equal(mapping['Échéance'], 'date_prevue');
  assert.equal(mapping['Urgence'], 'priorite');
  assert.equal(mapping['Colonne Inconnue'], '');

  const rows = [
    { 'Libellé': 'Auditer contrats', 'Échéance': '20/11/2026', 'Urgence': 'Important', 'Statut Excel': 'Nouveau' },
  ];
  const fullMapping = { ...mapping, 'Statut Excel': 'statut' };
  const mappedElements = applyExcelMappingToRows(rows, fullMapping);
  assert.equal(mappedElements.length, 1);
  assert.equal(mappedElements[0].titre_element, 'Auditer contrats');
  assert.equal(mappedElements[0].date_prevue, '2026-11-20');
  assert.equal(mappedElements[0].statut, 'Nouveau');
});

test('extractFinalSpeechTranscript filters out interim results to prevent voice duplicates (§1.2)', () => {
  const mixedResults = [
    { isFinal: false, 0: { transcript: 'Acheter du pain' } },
    { isFinal: false, 0: { transcript: 'Acheter du pain demain' } },
  ];
  assert.equal(extractFinalSpeechTranscript(mixedResults, 0), '');

  const finalResults = [
    { isFinal: false, 0: { transcript: 'Acheter' } },
    { isFinal: true, 0: { transcript: 'Acheter du pain demain' } },
  ];
  assert.equal(extractFinalSpeechTranscript(finalResults, 0), 'Acheter du pain demain');
  assert.equal(extractFinalSpeechTranscript(finalResults, 1), 'Acheter du pain demain');
  assert.equal(extractFinalSpeechTranscript(finalResults, 2), '');
});

test('computeReorderedIds persists exact before/after menu item order (§2.1)', () => {
  const initial = ['btn-a', 'btn-b', 'btn-c', 'btn-d'];
  assert.deepEqual(computeReorderedIds(initial, 'btn-d', 'btn-b', 'before'), ['btn-a', 'btn-d', 'btn-b', 'btn-c']);
  assert.deepEqual(computeReorderedIds(initial, 'btn-a', 'btn-c', 'after'), ['btn-b', 'btn-c', 'btn-a', 'btn-d']);
  assert.deepEqual(computeReorderedIds(initial, 'unknown', 'btn-c', 'before'), initial);
});

test('Drag & Drop allows moving recurring occurrences both intra-day and across dates', () => {
  const day = '2026-11-12';
  const realA: AgendaElement = { ...mockElements[0], id_element: 101, date_prevue: day, titre_element: 'Élément réelle A', ordre: 1 };
  const realB: AgendaElement = { ...mockElements[1], id_element: 102, date_prevue: day, titre_element: 'Élément réelle B', ordre: 2 };
  const virtC: AgendaElement = {
    ...mockElements[2],
    id_element: -90001,
    parent_element_id: 9,
    date_prevue: day,
    titre_element: 'Réunion hebdo (occurrence)',
    isVirtualRecurrence: true,
  };
  const otherDayElement: AgendaElement = { ...mockElements[0], id_element: 103, date_prevue: '2026-11-13', titre_element: 'Autre jour' };

  assert.equal(canDropElementOnDate(virtC, day), true);
  assert.equal(canDropElementOnDate(virtC, '2026-11-13'), true);
  assert.equal(canDropElementOnDate(realA, '2026-11-13'), true);

  // Move virtual occurrence before realA on the same date
  const sameDayRes = reorderIntraDayElements(
    [realA, realB, virtC],
    getElementIntraDayKey(virtC),
    getElementIntraDayKey(realA),
    'before',
    {}
  );
  assert.equal(sameDayRes.ok, true);
  assert.deepEqual(sameDayRes.orderedKeys, ['virt:9:2026-11-12', 'real:101', 'real:102']);
  assert.equal(sameDayRes.realElementOrders[101], 2);

  // Sorting using updated intraDayOrderMap places virtual occurrence before realA!
  const sorted = sortElements([realA, realB, virtC], [{ field: 'ordre', direction: 'asc' }], sameDayRes.nextMap);
  assert.equal(sorted[0].isVirtualRecurrence, true);
  assert.equal(sorted[1].id_element, 101);

  // Cross-date drop onto another day's element is also permitted
  const crossDayRes = reorderIntraDayElements(
    [virtC, otherDayElement],
    getElementIntraDayKey(virtC),
    getElementIntraDayKey(otherDayElement),
    'before',
    {}
  );
  assert.equal(crossDayRes.ok, true);
  assert.deepEqual(crossDayRes.orderedKeys, ['virt:9:2026-11-12', 'real:103']);
});

test('filterElementsByDateRange and extractSpreadsheetId support bulk printing (§6.2) and Google Sheets (§5)', () => {
  const filtered = filterElementsByDateRange(mockElements, '2026-11-01', '2026-11-10');
  assert.deepEqual(filtered.map((t) => t.id_element), [1, 2, 4]); // excludes id 3 (Nov 15) and id 5 (Supprimé)

  assert.equal(
    extractSpreadsheetId('https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(
    extractSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
});

test('mergeAgendaStateForRemoteSync lets remote win when local is clean and strictly updates elements by ID when local has offline edits', () => {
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

  const cloudElement1: AgendaElement = { ...mockElements[0], id_element: 1, titre_element: 'Élément PC #1', date_prevue: '2026-11-10' };
  const cloudElement2: AgendaElement = { ...mockElements[1], id_element: 2, titre_element: 'Élément PC #2', date_prevue: '2026-11-12' };
  const phoneElement2Edited: AgendaElement = { ...mockElements[1], id_element: 2, titre_element: 'Élément PC #2 mise à jour', date_prevue: '2026-11-20' };
  const phoneElement3New: AgendaElement = { ...mockElements[2], id_element: 3, titre_element: 'Élément Smartphone offline', date_prevue: '2026-11-25' };

  // 1. Local clean: Remote wins (even if local had stale element #2)
  const cleanRes = mergeAgendaStateForRemoteSync(
    { parametres: baseParams, personnes: testPersonnes, elements: [cloudElement1, phoneElement2Edited] },
    { parametres: baseParams, personnes: testPersonnes, elements: [cloudElement1, cloudElement2] },
    false
  );
  assert.equal(cleanRes.needsRemotePush, false);
  assert.deepEqual(
    cleanRes.merged.elements.map((t) => t.titre_element),
    ['Élément PC #1', 'Élément PC #2']
  );

  // 2. Local dirty: Modified element #2 strictly updates existing element #2 in place, and new element #3 is added
  const dirtyRes = mergeAgendaStateForRemoteSync(
    { parametres: baseParams, personnes: testPersonnes, elements: [cloudElement1, phoneElement2Edited, phoneElement3New] },
    { parametres: baseParams, personnes: testPersonnes, elements: [cloudElement1, cloudElement2] },
    true
  );
  assert.equal(dirtyRes.needsRemotePush, true);
  assert.equal(dirtyRes.merged.elements.length, 3);
  assert.deepEqual(
    dirtyRes.merged.elements.map((t) => [t.id_element, t.titre_element, t.date_prevue]),
    [
      [1, 'Élément PC #1', '2026-11-10'],
      [2, 'Élément PC #2 mise à jour', '2026-11-20'],
      [3, 'Élément Smartphone offline', '2026-11-25'],
    ]
  );
});

test('shouldAutoStartVoiceDictation detects ?action=dictee accurately across URL and hash variations', () => {
  assert.equal(shouldAutoStartVoiceDictation('?action=dictee'), true);
  assert.equal(shouldAutoStartVoiceDictation('action=dictee'), true);
  assert.equal(shouldAutoStartVoiceDictation('?foo=1&action=dictee&bar=2'), true);
  assert.equal(shouldAutoStartVoiceDictation('?action=DICTEE'), true);
  assert.equal(shouldAutoStartVoiceDictation('?action=dict%C3%A9e'), true);
  assert.equal(shouldAutoStartVoiceDictation('?action=%20dictee%20'), true);
  assert.equal(shouldAutoStartVoiceDictation('', '#?action=dictee'), true);
  assert.equal(shouldAutoStartVoiceDictation('', '#/?action=dictee'), true);
  assert.equal(shouldAutoStartVoiceDictation('', '#action=dictee'), true);
  assert.equal(shouldAutoStartVoiceDictation('', '#/liste?foo=1&action=dict%C3%A9e'), true);

  assert.equal(shouldAutoStartVoiceDictation(''), false);
  assert.equal(shouldAutoStartVoiceDictation(null), false);
  assert.equal(shouldAutoStartVoiceDictation(undefined), false);
  assert.equal(shouldAutoStartVoiceDictation('?action='), false);
  assert.equal(shouldAutoStartVoiceDictation('?action=autre'), false);
  assert.equal(shouldAutoStartVoiceDictation('?mode=dictee'), false);
  assert.equal(shouldAutoStartVoiceDictation('', '#autre'), false);
});

test('extractLatestSpeechTranscript captures interim speech to rescue premature onend', () => {
  const interimOnly = [
    { isFinal: false, 0: { transcript: 'Rappeler Marc' } },
    { isFinal: false, 0: { transcript: 'à 15h' } },
  ];
  assert.equal(extractFinalSpeechTranscript(interimOnly, 0), '');
  assert.equal(extractLatestSpeechTranscript(interimOnly, 0), 'Rappeler Marc à 15h');
  assert.equal(extractLatestSpeechTranscript(null, 0), '');
});

test('v1.6.2.5 / thème Léger : normalizeAppTheme defaults to sombre and maps legacy/official themes to sombre/clair/leger', () => {
  assert.equal(DEFAULT_APP_THEME, 'sombre');
  assert.equal(normalizeAppTheme(undefined), 'sombre');
  assert.equal(normalizeAppTheme('ardoise'), 'sombre');
  assert.equal(normalizeAppTheme('dark_glass'), 'sombre');
  assert.equal(normalizeAppTheme('star_trek'), 'sombre');
  assert.equal(normalizeAppTheme('clair'), 'clair');
  assert.equal(normalizeAppTheme('classique'), 'clair');
  assert.equal(normalizeAppTheme('emeraude'), 'clair');
  assert.equal(normalizeAppTheme('minimaliste'), 'clair');
  assert.equal(normalizeAppTheme('leger'), 'leger');
  assert.equal(normalizeAppTheme('léger'), 'leger');
  assert.equal(normalizeAppTheme(' LÉGER '), 'leger');
  assert.equal(normalizeAppTheme('soft'), 'leger');
  assert.equal(normalizeAppTheme('soft-light'), 'leger');
});

test('v1.6.2.5 strict French date formatters render JJ/MM/AAAA and French weekday abbreviations', () => {
  assert.equal(formatDateFR('2026-11-15'), '15/11/2026');
  assert.equal(formatDayHeaderFR('2026-11-15'), 'Dim. 15/11/2026');
  assert.equal(formatDayHeaderFR('2026-11-16'), 'Lun. 16/11/2026');
  assert.equal(formatDateLongFR('2026-11-15'), 'dimanche 15 novembre 2026');
  assert.equal(formatDateLongFR('2026-11-15', false), '15 novembre 2026');
});

test('v1.6.2.5 stripDicteeActionFromUrl cleans ?action=dictee and prevents reload re-trigger', () => {
  assert.equal(stripDicteeActionFromUrl('https://example.com/?action=dictee'), 'https://example.com/');
  assert.equal(
    stripDicteeActionFromUrl('https://example.com/?foo=1&action=dict%C3%A9e&bar=2'),
    'https://example.com/?foo=1&bar=2'
  );
  assert.equal(stripDicteeActionFromUrl('/?action=dictee'), '/');
  assert.equal(stripDicteeActionFromUrl('/#/liste?action=dictee&vue=journee'), '/#/liste?vue=journee');
  const cleaned = stripDicteeActionFromUrl('https://example.com/?action=dictee');
  assert.equal(shouldAutoStartVoiceDictation(new URL(cleaned).search, new URL(cleaned).hash), false);
});

test('v1.6.2.5 normalizeMediaList enforces 3-media quota and distinguishes photo vs video', () => {
  const raw = [
    { id: 'm1', kind: 'image', dataUrl: 'data:image/jpeg;base64,AAA' },
    { id: 'm2', kind: 'video', dataUrl: 'data:video/webm;base64,BBB' },
    { id: 'm3', dataUrl: 'data:image/png;base64,CCC' },
    { id: 'm4', dataUrl: 'data:image/jpeg;base64,DDD' },
  ];
  const normalized = normalizeMediaList(raw);
  assert.equal(normalized.length, 3);
  assert.equal(normalized[0].kind, 'image');
  assert.equal(normalized[1].kind, 'video');
  assert.equal(normalized[2].kind, 'image');
  assert.equal(getPrimaryPhotoFromMedias(normalized), 'data:image/jpeg;base64,AAA');
});

test('v1.6.2.5 countVisibleElements counts exact visible elements including completed and virtual occurrences', () => {
  const visible = [
    mockElements[0],
    mockElements[3], // Terminé
    { ...mockElements[2], id_element: -30001, isVirtualRecurrence: true },
  ];
  assert.equal(countVisibleElements(visible), 3);
});

test('v1.6.2.5 transferElementsBetweenAgendas copies and moves elements with media and remapped actors', () => {
  const srcPeople: Personne[] = [
    { id_personne: 1, type_acteur: 2, prenom: 'Alice', nom: 'Martin', role: 'Responsable' },
    { id_personne: 2, type_acteur: 2, prenom: 'Bob', nom: 'Dupont', role: 'Exécutant' },
  ];
  const elementToTransfer: AgendaElement = {
    ...mockElements[0],
    id_element: 10,
    titre_element: 'Acheter fournitures',
    id_responsable: 2,
    medias: [{ id: 'm1', kind: 'image', dataUrl: 'data:image/jpeg;base64,IMG' }],
    photo: 'data:image/jpeg;base64,IMG',
  };
  const targets = {
    courses: {
      personnes: [{ id_personne: 1, type_acteur: 2 as const, prenom: 'Moi', role: 'Responsable' }],
      elements: [],
    },
    maison: {
      personnes: [],
      elements: [{ ...mockElements[1], id_element: 5, id_responsable: 1 }],
    },
  };

  const copyRes = transferElementsBetweenAgendas({
    sourceAgendaId: 'travail',
    sourceElements: [elementToTransfer, mockElements[1]],
    sourcePeople: srcPeople,
    selectedElementIds: [10],
    targetAgendas: targets,
    targetAgendaIds: ['courses', 'maison'],
    mode: 'copy',
  });
  assert.equal(copyRes.transferredCount, 1);
  assert.equal(copyRes.targetAgendaCount, 2);
  assert.equal(copyRes.sourceElements.length, 2); // unchanged on copy
  assert.equal(copyRes.updatedTargets.courses.elements.length, 1);
  assert.equal(copyRes.updatedTargets.courses.elements[0].medias?.[0].dataUrl, 'data:image/jpeg;base64,IMG');
  assert.equal(copyRes.updatedTargets.courses.personnes.some((p) => p.prenom === 'Bob'), true);
  assert.equal(copyRes.updatedTargets.maison.elements.length, 2);
  assert.equal(copyRes.updatedTargets.maison.elements[1].id_element, 6);

  const moveRes = transferElementsBetweenAgendas({
    sourceAgendaId: 'travail',
    sourceElements: [elementToTransfer, mockElements[1]],
    sourcePeople: srcPeople,
    selectedElementIds: [10],
    targetAgendas: targets,
    targetAgendaIds: ['courses'],
    mode: 'move',
  });
  assert.equal(moveRes.sourceElements.length, 1);
  assert.equal(moveRes.sourceElements[0].id_element, 2);
  assert.equal(moveRes.updatedTargets.courses.elements.length, 1);
});

test('v1.6.2.5 filterElements supports all statuses, categories, priorities, and recurrence units', () => {
  const today = '2026-11-15';
  const sample: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, statut: 'Nouveau', priorite: 'Super Critique', recurrence_unit: 'aucune', date_prevue: '2026-11-15', selection: true, recursif: false },
    { ...mockElements[0], id_element: 2, statut: 'Active', priorite: 'Urgent', recurrence_unit: 'jour', date_prevue: '2026-11-10', selection: false, recursif: true },
    { ...mockElements[0], id_element: 3, statut: 'En attente', priorite: 'Important', recurrence_unit: 'semaine', date_prevue: '2026-11-18', selection: false, recursif: true },
    { ...mockElements[0], id_element: 4, statut: 'Blocage', priorite: 'Normale', recurrence_unit: 'semaine', recurrence_interval: 2, date_prevue: '2026-11-25', selection: false, recursif: true },
    { ...mockElements[0], id_element: 5, statut: 'Reporté', priorite: 'Important', recurrence_unit: 'mois', date_prevue: '2026-12-05', selection: false, recursif: true },
    { ...mockElements[0], id_element: 6, statut: 'Active', priorite: 'Normale', recurrence_unit: 'annee', date_prevue: '2027-01-15', selection: false, recursif: true, photo: 'data:image/png;base64,X' },
    { ...mockElements[0], id_element: 7, statut: 'Active', priorite: 'Urgent', recurrence_unit: 'jour', recurrence_frequency: 2, date_prevue: '2026-11-15', selection: false, recursif: true },
    { ...mockElements[0], id_element: 8, statut: 'Active', priorite: 'Normale', recurrence_unit: 'mois', recurrence_interval: 3, date_prevue: '2026-11-14', selection: false, recursif: true },
    { ...mockElements[0], id_element: 9, statut: 'Terminé', priorite: 'Normale', recurrence_unit: 'aucune', date_prevue: '2026-11-12', selection: false, recursif: false },
    { ...mockElements[0], id_element: 10, statut: 'Supprimé', priorite: 'Normale', recurrence_unit: 'aucune', date_prevue: '2026-11-12', selection: false, recursif: false },
  ];

  // Statuts
  assert.deepEqual(filterElements(sample, 'statut_nouveau', today, true).map((t) => t.id_element), [1]);
  assert.deepEqual(filterElements(sample, 'statut_active', today, true).map((t) => t.id_element), [2, 6, 7, 8]);
  assert.deepEqual(filterElements(sample, 'statut_en_attente', today, true).map((t) => t.id_element), [3]);
  assert.deepEqual(filterElements(sample, 'statut_blocage', today, true).map((t) => t.id_element), [4]);
  assert.deepEqual(filterElements(sample, 'statut_reporte', today, true).map((t) => t.id_element), [5]);
  assert.deepEqual(filterElements(sample, 'terminees', today, true).map((t) => t.id_element), [9]);
  assert.deepEqual(filterElements(sample, 'supprimees', today, true).map((t) => t.id_element), [10]);

  // Priorités
  assert.deepEqual(filterElements(sample, 'super_critique', today, true).map((t) => t.id_element), [1]);
  assert.deepEqual(filterElements(sample, 'critique', today, true).map((t) => t.id_element), [2]);
  assert.deepEqual(filterElements(sample, 'urgent', today, true).map((t) => t.id_element), [2, 7]);
  assert.deepEqual(filterElements(sample, 'important', today, true).map((t) => t.id_element), [3, 5]);
  assert.deepEqual(filterElements(sample, 'normale', today, true).map((t) => t.id_element), [4, 6, 8]);

  // Unités de périodicité
  assert.deepEqual(filterElements(sample, 'unit:aucune', today, true).map((t) => t.id_element), [1]);
  assert.deepEqual(filterElements(sample, 'unit:jour', today, true).map((t) => t.id_element), [2, 7]);
  assert.deepEqual(filterElements(sample, 'unit:semaine', today, true).map((t) => t.id_element), [3, 4]);
  assert.deepEqual(filterElements(sample, 'unit:mois', today, true).map((t) => t.id_element), [5, 8]);
  assert.deepEqual(filterElements(sample, 'unit:annee', today, true).map((t) => t.id_element), [6]);

  // Catégories supplémentaires
  assert.deepEqual(filterElements(sample, 'recurrentes', today, true).map((t) => t.id_element), [2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(filterElements(sample, 'uniques', today, true).map((t) => t.id_element), [1]);
  assert.deepEqual(filterElements(sample, 'avec_medias', today, true).map((t) => t.id_element), [6]);
  assert.deepEqual(filterElements(sample, 'ce_mois', today, true).map((t) => t.id_element), [1, 2, 3, 4, 7, 8]);
  assert.deepEqual(filterElements(sample, 'cette_annee', today, true).map((t) => t.id_element), [1, 2, 3, 4, 5, 7, 8]);
});

test('v1.6.2.5 countActiveElementsForAgenda normalizes statuses and excludes virtual/completed/deleted elements', () => {
  const mixed: Array<Partial<AgendaElement>> = [
    { id_element: 1, statut: 'Nouveau' },
    { id_element: 2, statut: 'Active' },
    { id_element: 3, statut: 'En attente' },
    { id_element: 4, statut: 'Blocage' },
    { id_element: 5, statut: 'Reporté' },
    { id_element: 6, statut: 'Terminé' },
    { id_element: 7, statut: 'terminé ' as AgendaElement['statut'] },
    { id_element: 8, statut: 'Supprimé' },
    { id_element: 9, statut: 'Active', isTrash: true },
    { id_element: -10001, statut: 'Active', isVirtualRecurrence: true },
    { id_element: 0, statut: 'Active' },
  ];
  assert.equal(isElementActiveForAgendaCount(mixed[0]), true);
  assert.equal(isElementActiveForAgendaCount(mixed[6]), false);
  assert.equal(countActiveElementsForAgenda(mixed), 5);
});

test('v1.6.2.5 deleteElementsFromList defaults to trash and supports permanent deletion with parent cleanup', () => {
  const base: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, statut: 'Active', selection: true },
    { ...mockElements[1], id_element: 2, statut: 'Nouveau', selection: true, id_element_parent: 1 },
    { ...mockElements[2], id_element: 3, statut: 'Active', selection: false, id_element_parent: 1 },
  ];

  // Default mode: trash
  const trashed = deleteElementsFromList(base, [1]);
  assert.equal(trashed.affectedCount, 1);
  assert.equal(trashed.elements.length, 3);
  assert.equal(trashed.elements.find((t) => t.id_element === 1)?.statut, 'Supprimé');
  assert.equal(trashed.elements.find((t) => t.id_element === 1)?.selection, false);

  // Permanent mode: removes record and clears dangling id_element_parent
  const permanent = deleteElementsFromList(base, [1], 'permanent');
  assert.equal(permanent.affectedCount, 1);
  assert.equal(permanent.elements.length, 2);
  assert.equal(permanent.elements.some((t) => t.id_element === 1), false);
  assert.equal(permanent.elements.find((t) => t.id_element === 2)?.id_element_parent, null);
  assert.equal(permanent.elements.find((t) => t.id_element === 3)?.id_element_parent, null);
});

test('computeMenuDropPosition handles horizontal toolbar/grid and vertical 1-column stack accurately', () => {
  const rect = { left: 100, top: 200, width: 120, height: 40 };
  // Horizontal layout (default): midpoint X = 160
  assert.equal(computeMenuDropPosition(rect, 130, 235, false), 'before');
  assert.equal(computeMenuDropPosition(rect, 185, 205, false), 'after');
  // Vertical layout (mobile 1-column menu): midpoint Y = 220
  assert.equal(computeMenuDropPosition(rect, 195, 210, true), 'before');
  assert.equal(computeMenuDropPosition(rect, 110, 232, true), 'after');
});

test('reorderElementListByVisibleOrder reorders according to displayed sequence, preserves hidden elements, and updates intraDayOrderMap', () => {
  const t1: AgendaElement = { ...mockElements[0], id_element: 1, date_prevue: '2026-11-20', statut: 'Active' };
  const t2: AgendaElement = { ...mockElements[1], id_element: 2, date_prevue: '2026-11-12', statut: 'Active' };
  const t3: AgendaElement = { ...mockElements[2], id_element: 3, date_prevue: '2026-11-18', statut: 'Terminé' }; // hidden completed
  const t4: AgendaElement = { ...mockElements[0], id_element: 4, date_prevue: '2026-11-10', statut: 'Active' };

  // Displayed order on screen: [t4, t2, t1] (sorted by date asc; t3 hidden)
  const visible = [t4, t2, t1];
  const all = [t1, t2, t3, t4];

  // Drag t1 before t4 without mutating t1's date_prevue in flat list view
  const res = reorderElementListByVisibleOrder(all, visible, 1, 4, 'before', {
    existingIntraDayMap: { 'virt:9:2026-11-12': 1 },
  });
  assert.equal(res.changed, true);
  assert.deepEqual(res.elements.map((t) => t.id_element), [1, 4, 2, 3]);
  assert.equal(res.elements[0].date_prevue, '2026-11-20'); // preserved!
  assert.equal(res.elements[0].ordre, 1);
  assert.equal(res.elements[1].ordre, 2);
  assert.equal(res.elements[2].ordre, 3);
  assert.equal(res.elements[3].ordre, 4);
  assert.equal(res.nextMap['real:1'], 1);
  assert.equal(res.nextMap['virt:9:2026-11-12'], 1);

  // Sorting with [{ field: 'ordre', direction: 'asc' }] produces exact dropped order
  const sortedVisible = sortElements(
    res.elements.filter((t) => t.statut !== 'Terminé'),
    [{ field: 'ordre', direction: 'asc' }],
    res.nextMap
  );
  assert.deepEqual(sortedVisible.map((t) => t.id_element), [1, 4, 2]);

  // Cross-date calendar drop onto chip updates date_prevue when newDate is supplied
  const calRes = reorderElementListByVisibleOrder(res.elements, sortedVisible, 2, 1, 'after', {
    newDate: '2026-11-25',
    existingIntraDayMap: res.nextMap,
  });
  assert.equal(calRes.elements.find((t) => t.id_element === 2)?.date_prevue, '2026-11-25');
});

test('dissociateVirtualOccurrence isolates only the moved occurrence without altering parent recurrence or sibling occurrences', () => {
  const parentSeries: AgendaElement = {
    id_element: 10,
    date_prevue: '2026-11-09', // Monday
    priorite: 'Important',
    statut: 'Active',
    titre_element: 'Standup Quotidien',
    recurrence_unit: 'jour',
    recursif: true,
    duree_prevue: 30,
    duree_reelle: 0,
    id_responsable: 1,
    selection: false,
  };

  const rangeStart = new Date(2026, 10, 9);  // Mon Nov 9
  const rangeEnd = new Date(2026, 10, 13);   // Fri Nov 13
  const bCfg = { enabled: true, nonWorkingDays: ['Samedi', 'Dimanche'] as ('Samedi' | 'Dimanche')[] };

  const initialVirtuals = generateVirtualRecurrences([parentSeries], rangeStart, rangeEnd, bCfg);
  assert.deepEqual(
    initialVirtuals.map((v) => v.date_prevue),
    ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13']
  );

  // Move ONLY Tuesday Nov 10 occurrence onto Wednesday Nov 11
  const tueOccurrence = initialVirtuals.find((v) => v.date_prevue === '2026-11-10')!;
  const dissoc = dissociateVirtualOccurrence([parentSeries], tueOccurrence, {
    targetDate: '2026-11-11',
    ordre: 1,
    existingIntraDayMap: { 'virt:10:2026-11-10': 2 },
  });

  assert.equal(dissoc.createdException.id_element, 11);
  assert.equal(dissoc.createdException.recurrence_unit, 'aucune');
  assert.equal(dissoc.createdException.recursif, false);
  assert.equal(dissoc.createdException.id_element_parent, 10);
  assert.equal(dissoc.createdException.date_exception_source, '2026-11-10');
  assert.equal(dissoc.createdException.date_prevue, '2026-11-11');
  assert.equal(dissoc.createdException.isVirtualRecurrence, undefined);
  assert.equal('virt:10:2026-11-10' in dissoc.nextMap, false);
  assert.equal(dissoc.nextMap['real:11'], 1);

  // Parent rule is untouched
  const storedParent = dissoc.elements.find((t) => t.id_element === 10)!;
  assert.equal(storedParent.recurrence_unit, 'jour');
  assert.equal(storedParent.recursif, true);
  assert.equal(storedParent.date_prevue, '2026-11-09');

  // Re-generating virtual occurrences suppresses ONLY 2026-11-10 while preserving 2026-11-11, 12, 13!
  const afterVirtuals = generateVirtualRecurrences(dissoc.elements, rangeStart, rangeEnd, bCfg);
  assert.deepEqual(
    afterVirtuals.map((v) => v.date_prevue),
    ['2026-11-11', '2026-11-12', '2026-11-13']
  );
});

test('Active sort order helpers strictly preserve DEFAULT_SORT_CONFIG and custom sort rules on drop', () => {
  // Default sort: date_prevue asc -> ordre asc -> priorite desc
  assert.equal(getActiveOrderDirection(null), 'asc');
  assert.equal(shouldUpdateDateOnElementDrop(null, true), true);

  // Custom sort with ordre desc first
  const customOrdreDesc = [
    { field: 'ordre' as const, direction: 'desc' as const },
    { field: 'date_prevue' as const, direction: 'asc' as const },
  ];
  assert.equal(getActiveOrderDirection(customOrdreDesc), 'desc');
  assert.equal(shouldUpdateDateOnElementDrop(customOrdreDesc, true), false);

  const day = '2026-11-18';
  const lowElement: AgendaElement = { ...mockElements[1], id_element: 21, date_prevue: day, priorite: 'Normale', statut: 'Active', ordre: 1 };
  const highElement: AgendaElement = { ...mockElements[0], id_element: 22, date_prevue: day, priorite: 'Urgent', statut: 'Active', ordre: 2 };

  // Custom sort with priorite DESC as primary key: even if lowElement gets ordre=1 and highElement gets ordre=2,
  // sortElements strictly enforces priorite DESC first without mutating the custom sort config!
  const customPrioFirst = [
    { field: 'priorite' as const, direction: 'desc' as const },
    { field: 'date_prevue' as const, direction: 'asc' as const },
    { field: 'ordre' as const, direction: 'asc' as const },
  ];
  const sortedByPrio = sortElements([lowElement, highElement], customPrioFirst, { 'real:21': 1, 'real:22': 2 });
  assert.deepEqual(sortedByPrio.map((t) => t.id_element), [22, 21]);

  // Under DEFAULT_SORT_CONFIG (date_prevue asc, ordre asc), same-day drop order (21 before 22) is respected!
  const sortedByDefault = sortElements([highElement, lowElement], DEFAULT_SORT_CONFIG, { 'real:21': 1, 'real:22': 2 });
  assert.deepEqual(sortedByDefault.map((t) => t.id_element), [21, 22]);
});

test('Global Batch ZIP export and selective reimport round-trip subfolders, CSV tables, and conflict detection', async () => {
  assert.equal(buildGlobalBackupZipFilename('2026-11-15'), 'sauvegarde_globale_agendas_2026-11-15.zip');

  const usedFolders = new Set<string>();
  assert.equal(sanitizeZipFolderName('Projet : Alpha / 2026', usedFolders), 'Projet_Alpha_2026');
  assert.equal(sanitizeZipFolderName('Projet : Alpha / 2026', usedFolders), 'Projet_Alpha_2026_2');

  const conflicts = detectBatchAgendaConflicts(
    ['Travail', 'Nouveau Projet', 'privé'],
    [
      { agendaId: 'travail', nom: 'Travail' },
      { agendaId: 'prive', nom: 'Privé' },
    ]
  );
  assert.deepEqual(conflicts.map((c) => c.existingAgendaId), ['travail', 'prive']);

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
  const people: Personne[] = [{ id_personne: 1, type_acteur: 2, prenom: 'Didier', nom: 'N', role: 'Responsable' }];
  const progressCalls: string[] = [];

  const exportRes = await ZipLocalSync.exportGlobalAgendasZip({
    dateIso: '2026-11-15',
    skipBrowserDownload: true,
    onProgress: (cur, tot, name) => {
      progressCalls.push(`${cur}/${tot}:${name}`);
    },
    agendas: [
      {
        agendaId: 'travail',
        nom: 'Travail',
        parametres: baseParams,
        personnes: people,
        elements: [
          {
            ...mockElements[0],
            id_element: 1,
            titre_element: 'Audit Architecture',
            date_exception_source: '2026-11-09',
          },
        ],
      },
      {
        agendaId: 'perso',
        nom: 'Personnel Été',
        parametres: { ...baseParams, liste_nom: 'Personnel Été' },
        personnes: people,
        elements: [
          { ...mockElements[1], id_element: 1, titre_element: 'Réserver billets' },
          { ...mockElements[2], id_element: 2, titre_element: 'Préparer valise' },
        ],
      },
    ],
  });

  assert.equal(exportRes.filename, 'sauvegarde_globale_agendas_2026-11-15.zip');
  assert.equal(exportRes.exportedCount, 2);
  assert.deepEqual(progressCalls, ['1/2:Travail', '2/2:Personnel Été']);

  const arrayBuf = await exportRes.blob.arrayBuffer();
  const inspected = await ZipLocalSync.inspectGlobalAgendasZip(arrayBuf, exportRes.filename);
  assert.equal(inspected.agendas.length, 2);

  const persoEntry = inspected.agendas.find((a) => a.agendaName === 'Personnel Été')!;
  const travailEntry = inspected.agendas.find((a) => a.agendaName === 'Travail')!;
  assert.ok(persoEntry);
  assert.ok(travailEntry);
  assert.equal(persoEntry.folderName, 'Personnel_Été');
  assert.equal(persoEntry.elementCount, 2);
  assert.equal(travailEntry.folderName, 'Travail');
  assert.equal(travailEntry.elementCount, 1);

  const reimportedElements = ZipLocalSync.normalizeIncomingElements(travailEntry.elementsRows);
  assert.equal(reimportedElements[0].date_exception_source, '2026-11-09');
});

test('v1.7.1.7 Section 1 & 2: Identity constants and 3 dynamic reference tables CRUD + orphan-free reassignment', () => {
  assert.equal(APP_NAME, 'Mes Agendas Autonomes');
  assert.equal(APP_VERSION, '1.8.0.8');
  assert.equal(APP_FULL_TITLE, 'Mes Agendas Autonomes v1.8.0.8');

  const defaults = createDefaultReferenceTables();
  const cloned = cloneReferenceTables(defaults);
  assert.deepEqual(Object.keys(cloned), ['priorites', 'statuts', 'categories']);
  assert.equal(cloned.priorites.length >= 4, true);
  assert.equal(cloned.statuts.length >= 7, true);
  assert.equal(cloned.categories.length >= 5, true);

  // Add a custom category and link a element
  const addedCat = updateReferenceTableItemAndSyncElements(cloned, [], 'categories', {
    nom: 'Client VIP',
    couleur: '#e11d48',
  });
  assert.equal(addedCat.item.nom, 'Client VIP');
  assert.equal(addedCat.item.couleur, '#e11d48');

  // Rename an existing priority and verify linked elements sync both prioriteId & priorite
  const baseElements: AgendaElement[] = [
    {
      ...mockElements[0],
      id_element: 1,
      priorite: 'Urgent',
      prioriteId: 'prio_urgent',
      categorieId: addedCat.item.id,
    },
  ];
  const renamedPrio = updateReferenceTableItemAndSyncElements(
    addedCat.refTables,
    baseElements,
    'priorites',
    { id: 'prio_urgent', nom: 'Urgence Absolue', couleur: '#dc2626' }
  );
  assert.equal(renamedPrio.updatedElementCount, 1);
  assert.equal(renamedPrio.elements[0].priorite, 'Urgence Absolue');
  assert.equal(renamedPrio.elements[0].prioriteId, 'prio_urgent');

  // Delete category without replacement -> resets categorieId to null (no orphan ID!)
  const delCat = deleteReferenceTableItemWithReassignment(
    renamedPrio.refTables,
    renamedPrio.elements,
    'categories',
    addedCat.item.id,
    null
  );
  assert.equal(delCat.ok, true);
  assert.equal(delCat.reassignedElementCount, 1);
  assert.equal(delCat.elements[0].categorieId, null);

  // Delete priority WITH replacement -> reassigns elements cleanly
  const delPrio = deleteReferenceTableItemWithReassignment(
    delCat.refTables,
    delCat.elements,
    'priorites',
    'prio_urgent',
    'prio_normale'
  );
  assert.equal(delPrio.ok, true);
  assert.equal(delPrio.reassignedElementCount, 1);
  assert.equal(delPrio.elements[0].prioriteId, 'prio_normale');
  assert.equal(delPrio.elements[0].priorite, 'Normale');
});

test('v1.6.2.6 Section 3 & 4: Legacy backup fallback initialization, ZIP 3-ref-table round-trip, and category filtering', async () => {
  // Legacy elements without *Id or refTables initialize defaults & preserve custom labels
  const legacyElements: AgendaElement[] = [
    { ...mockElements[0], id_element: 1, priorite: 'Priorité Héritée', statut: 'Active', categorieId: 'cat_travail' },
    { ...mockElements[1], id_element: 2, priorite: 'Normale', statut: 'Active', categorieId: null },
  ];
  const ensured = ensureReferenceTablesForElements(undefined, legacyElements);
  assert.equal(ensured.refTables.priorites.some((p) => p.nom === 'Priorité Héritée'), true);
  assert.equal(ensured.elements[0].categorieId, 'cat_travail');

  // Filter by specific category and by uncategorized (__none__)
  const today = '2026-11-16';
  assert.deepEqual(
    filterElements(ensured.elements, 'catId:cat_travail', today, true, null, null, ensured.refTables).map((t) => t.id_element),
    [1]
  );
  assert.deepEqual(
    filterElements(ensured.elements, 'catId:__none__', today, true, null, null, ensured.refTables).map((t) => t.id_element),
    [2]
  );
  assert.deepEqual(
    filterElements(ensured.elements, 'toutes', today, true, null, 'cat_travail', ensured.refTables).map((t) => t.id_element),
    [1]
  );

  // Single-agenda ZIP export/import preserves all 3 reference tables (6 CSV tables total)
  const customRefs = updateReferenceTableItemAndSyncElements(ensured.refTables, ensured.elements, 'categories', {
    nom: 'Chantier BTP',
    couleur: '#f97316',
  });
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
  const globalZip = await ZipLocalSync.exportGlobalAgendasZip({
    agendas: [
      {
        agendaId: 'travail',
        nom: 'Travail',
        parametres: baseParams,
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Didier', role: 'Responsable' }],
        elements: customRefs.elements,
        refTables: customRefs.refTables,
      },
    ],
    dateIso: '2026-11-16',
    skipBrowserDownload: true,
  });
  const parsedZip = await ZipLocalSync.inspectGlobalAgendasZip(
    await globalZip.blob.arrayBuffer(),
    globalZip.filename
  );
  assert.equal(parsedZip.agendas.length, 1);
  assert.equal(parsedZip.agendas[0].refTables.categories.some((c) => c.nom === 'Chantier BTP'), true);
  assert.equal(parsedZip.agendas[0].refTables.priorites.some((p) => p.nom === 'Priorité Héritée'), true);
  assert.equal(parsedZip.agendas[0].tables.length, 6);
});

test('v1.7.2.8 Section 1: Moteur hiérarchique déterministe (Jour/Semaine/Mois/Année, multi-occurrences intra-journalières, 5e/dernière semaine, fin de mois & 29 février, dissociation)', async () => {
  const {
    generateVirtualRecurrences,
    formatElementDisplayTitle,
    formatRecurrenceHumanSummary,
    resolveNthWeekdayInMonthIso,
    dissociateVirtualOccurrence,
    resetElementRecurrenceToNone,
    calculateNextOccurrence,
  } = await import('../logic.ts');

  const noSkipCfg: BusinessDaysConfig = { enabled: false, nonWorkingDays: [] };

  // 1. Multi-occurrences intra-journalières (Jour, N=2 fois/jour, tous les X=3 jours)
  const medElement: AgendaElement = {
    id_element: 10,
    titre_element: 'Prendre médicament',
    date_prevue: '2026-12-01', // Mardi
    priorite: 'Urgent',
    statut: 'Active',
    recursif: true,
    recurrence_unit: 'jour',
    recurrence_frequency: 2,
    recurrence_interval: 3,
    selection: false,
    duree_prevue: 5,
    duree_reelle: 0,
    id_responsable: 1,
  };

  // Vérifie aucune projection strictement avant D0 (2026-11-28)
  const virts = generateVirtualRecurrences(
    [medElement],
    new Date(2026, 10, 25), // 2026-11-25
    new Date(2026, 11, 7),  // 2026-12-07
    noSkipCfg
  );

  // Sur D0 (2026-12-01) : uniquement (2) généré car (1) est l'élément réel non préfixé
  const d0Virts = virts.filter((v) => v.date_prevue === '2026-12-01');
  assert.equal(d0Virts.length, 1);
  assert.equal(d0Virts[0].occurrence_index, 2);
  assert.equal(d0Virts[0].occurrence_total, 2);
  assert.equal(d0Virts[0].titre_element, 'Prendre médicament');
  assert.equal(formatElementDisplayTitle(medElement), 'Prendre médicament');
  assert.equal(formatElementDisplayTitle(d0Virts[0]), '(2) Prendre médicament');

  // Sur D0 + 3j (2026-12-04) et D0 + 6j (2026-12-07) : (1) et (2) générés
  const d3Virts = virts.filter((v) => v.date_prevue === '2026-12-04');
  assert.equal(d3Virts.length, 2);
  assert.deepEqual(
    d3Virts.map((v) => formatElementDisplayTitle(v)),
    ['(1) Prendre médicament', '(2) Prendre médicament']
  );
  assert.equal(virts.some((v) => v.date_prevue < '2026-12-01'), false);

  // Dissociation ciblée d'une seule occurrence intra-journalière ((2) du 2026-12-04) sans masquer (1)
  const dissoc = dissociateVirtualOccurrence([medElement], d3Virts[1], { targetDate: '2026-12-05' });
  assert.ok(dissoc.createdException);
  assert.equal(dissoc.createdException.exception_occurrence_index, 2);
  const virtsAfterDissoc = generateVirtualRecurrences(
    dissoc.elements,
    new Date(2026, 11, 4),
    new Date(2026, 11, 4),
    noSkipCfg
  );
  assert.equal(virtsAfterDissoc.length, 1);
  assert.equal(virtsAfterDissoc[0].occurrence_index, 1);

  // 2. Semaine 5 = 5e ou dernière occurrence effective du jour dans le mois (sans déborder sur le mois suivant)
  // Février 2026 compte 4 vendredis (6, 13, 20, 27) -> weekOfMonth=5 doit cibler le 2026-02-27
  // Janvier 2026 compte 5 vendredis (2, 9, 16, 23, 30) -> weekOfMonth=5 doit cibler le 2026-01-30
  assert.equal(resolveNthWeekdayInMonthIso(2026, 2, 5, 5), '2026-02-27');
  assert.equal(resolveNthWeekdayInMonthIso(2026, 1, 5, 5), '2026-01-30');

  const monthlyLastFriday: AgendaElement = {
    ...medElement,
    id_element: 11,
    titre_element: 'Clôture mensuelle',
    date_prevue: '2026-01-30',
    recurrence_unit: 'mois',
    recurrence_frequency: 1,
    recurrence_interval: 1,
    recurrence_weeks_of_month: [5],
    recurrence_week_days_map: { '5': [5] },
  };
  const monthlyVirts = generateVirtualRecurrences(
    [monthlyLastFriday],
    new Date(2026, 1, 1),
    new Date(2026, 2, 31),
    noSkipCfg
  );
  assert.deepEqual(
    monthlyVirts.map((v) => v.date_prevue),
    ['2026-02-27', '2026-03-27']
  );

  // 3. Fin de mois (31 -> 28/30) et année bissextile (29 février 2024 -> 28 février 2025, 29 février 2028)
  const monthEndEl: AgendaElement = {
    ...medElement,
    id_element: 12,
    titre_element: 'Relevé fin de mois',
    date_prevue: '2026-01-31',
    recurrence_unit: 'mois',
    recurrence_frequency: 1,
    recurrence_interval: 1,
  };
  assert.equal(calculateNextOccurrence('2026-01-31', monthEndEl, noSkipCfg), '2026-02-28');

  const leapEl: AgendaElement = {
    ...medElement,
    id_element: 13,
    titre_element: 'Anniversaire bissextile',
    date_prevue: '2024-02-29',
    recurrence_unit: 'annee',
    recurrence_frequency: 1,
    recurrence_interval: 1,
  };
  const leapVirts = generateVirtualRecurrences(
    [leapEl],
    new Date(2025, 0, 1),
    new Date(2028, 11, 31),
    noSkipCfg
  );
  assert.deepEqual(
    leapVirts.map((v) => v.date_prevue),
    ['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']
  );

  // 4. Ajustement jour ouvré appliqué APRÈS le calcul théorique (2026-02-28 est un samedi -> lundi 2026-03-02)
  const bizCfg: BusinessDaysConfig = { enabled: true, nonWorkingDays: ['Samedi', 'Dimanche'] };
  assert.equal(calculateNextOccurrence('2026-01-31', monthEndEl, bizCfg), '2026-03-02');

  // 5. Résumé humain & réinitialisation propre vers 'aucune'
  const summary = formatRecurrenceHumanSummary(medElement);
  assert.match(summary, /2 fois par jour/i);
  assert.match(summary, /tous les 3 jours/i);
  const resetEl = resetElementRecurrenceToNone(monthlyLastFriday);
  assert.equal(resetEl.recurrence_unit, 'aucune');
  assert.equal(resetEl.recursif, false);
  assert.deepEqual(resetEl.recurrence_weeks_of_month ?? [], []);
  assert.deepEqual(resetEl.recurrence_week_days_map ?? {}, {});
});

test('v1.7.2.8 Section 5: Tri par prochaine_occurrence, filtrage cumulatif par unité/statut et recherche Regex sur (2) titre', async () => {
  const {
    sortElements,
    normalizeCustomSortConfig,
    filterElementsByMultiCriteria,
    buildMultiCriteriaGroups,
    buildExpandedElementSearchCorpus,
    generateVirtualRecurrences,
    createDefaultReferenceTables,
  } = await import('../logic.ts');

  const refs = createDefaultReferenceTables();
  const nowAnchor = new Date();
  nowAnchor.setHours(12, 0, 0, 0);
  const shiftAnchorDate = (deltaDays: number): Date => {
    const d = new Date(nowAnchor.getTime());
    d.setDate(d.getDate() + deltaDays);
    return d;
  };
  const dJourDate = shiftAnchorDate(-2);
  const dJourIso = formatDateISO(dJourDate);
  const dJourSlowIso = formatDateISO(shiftAnchorDate(3));
  const dAnneeIso = formatDateISO(shiftAnchorDate(8));
  const dPonctuelIso = formatDateISO(shiftAnchorDate(18));

  const ePonctuel: AgendaElement = {
    id_element: 1,
    titre_element: 'Rendez-vous unique',
    date_prevue: dPonctuelIso,
    priorite: 'Normale',
    statut: 'Active',
    recursif: false,
    recurrence_unit: 'aucune',
    selection: false,
    duree_prevue: 30,
    duree_reelle: 0,
    id_responsable: 1,
  };
  const eJour: AgendaElement = {
    ...ePonctuel,
    id_element: 2,
    titre_element: 'Prendre médicament',
    date_prevue: dJourIso,
    recursif: true,
    recurrence_unit: 'jour',
    recurrence_frequency: 2,
    recurrence_interval: 2,
  };
  const eAnnee: AgendaElement = {
    ...ePonctuel,
    id_element: 3,
    titre_element: 'Bilan fiscal',
    date_prevue: dAnneeIso,
    recursif: true,
    recurrence_unit: 'annee',
    recurrence_frequency: 1,
    recurrence_interval: 1,
  };

  // Tri par prochaine_occurrence ascendant
  const sortedNext = sortElements(
    [ePonctuel, eAnnee, eJour],
    [{ field: 'prochaine_occurrence', direction: 'asc' }],
    {},
    refs
  );
  assert.equal(sortedNext[0].id_element, 2);

  // Filtre multicritère cumulatif par unité ('unit:jour') et statut ('__recurrent__' / '__ponctuel__')
  const groups = buildMultiCriteriaGroups(refs, []);
  const perGroup = groups.find((g) => g.key === 'unites_periodicite');
  assert.ok(perGroup?.options.some((o) => o.id === 'unit:jour'));
  assert.ok(perGroup?.options.some((o) => o.id === '__recurrent__'));

  const onlyJour = filterElementsByMultiCriteria(
    [ePonctuel, eJour, eAnnee],
    { categories: [], priorites: [], statuts: [], unites_periodicite: ['unit:jour'], personnes: [], onlyDuplicates: false },
    refs,
    [],
    [ePonctuel, eJour, eAnnee]
  );
  assert.deepEqual(onlyJour.map((x) => x.id_element), [2]);

  const onlyPonctuel = filterElementsByMultiCriteria(
    [ePonctuel, eJour, eAnnee],
    { categories: [], priorites: [], statuts: [], unites_periodicite: ['__ponctuel__'], personnes: [], onlyDuplicates: false },
    refs,
    [],
    [ePonctuel, eJour, eAnnee]
  );
  assert.deepEqual(onlyPonctuel.map((x) => x.id_element), [1]);

  // Recherche Regex sur l'occurrence préfixée "(2) Prendre médicament", le résumé naturel et les unités canoniques ("Année", "Ponctuel")
  const virts = generateVirtualRecurrences(
    [eJour],
    new Date(dJourDate.getFullYear(), dJourDate.getMonth(), dJourDate.getDate()),
    new Date(dJourDate.getFullYear(), dJourDate.getMonth(), dJourDate.getDate()),
    { enabled: false, nonWorkingDays: [] },
    refs
  );
  assert.equal(virts.length, 1);
  assert.equal(virts[0].id_element, -200001);
  const virtCorpus = buildExpandedElementSearchCorpus(virts[0], { refTables: refs });
  assert.match(virtCorpus, /\(2\) Prendre médicament/);
  assert.match(virtCorpus, /2 fois par jour/i);
  assert.match(buildExpandedElementSearchCorpus(eAnnee, { refTables: refs }), /\bAnnée\b/);
  assert.match(buildExpandedElementSearchCorpus(ePonctuel, { refTables: refs }), /\bPonctuel\b/);

  // Tri par prochaine_occurrence et purge automatique de l'ancien critère 'periode'
  const sanitizedSort = normalizeCustomSortConfig([{ field: 'periode', direction: 'asc' } as unknown as { field: 'date_prevue'; direction: 'asc' }]);
  assert.equal(sanitizedSort.some((r) => (r.field as string) === 'periode'), false);

  const eJourSlow: AgendaElement = {
    ...eJour,
    id_element: 4,
    titre_element: 'Arroser plante',
    date_prevue: dJourSlowIso,
    recurrence_unit: 'jour',
    recurrence_frequency: 1,
    recurrence_interval: 5,
  };
  const sortedByNextOcc = sortElements(
    [ePonctuel, eAnnee, eJourSlow, eJour],
    [{ field: 'prochaine_occurrence', direction: 'asc' }],
    {},
    refs
  );
  assert.deepEqual(
    sortedByNextOcc.map((x) => x.id_element),
    [2, 4, 3, 1]
  );

  // Filtre direct filterElements avec alias 'unit:jour' / 'unit:aucune' combiné à personne et catégorie
  assert.deepEqual(
    filterElements([ePonctuel, eJour, eAnnee], 'unit:jour', dJourIso, false, 1, null, refs).map(
      (x) => x.id_element
    ),
    [2]
  );
  assert.deepEqual(
    filterElements([ePonctuel, eJour, eAnnee], 'unit:aucune', dJourIso, false, 1, null, refs).map(
      (x) => x.id_element
    ),
    [1]
  );

  // Duplication et transfert inter-agendas préservant intégralement toute la structure recurrence_*
  const complexMonthly: AgendaElement = {
    ...ePonctuel,
    id_element: 5,
    titre_element: 'Comité mensuel',
    recursif: true,
    recurrence_unit: 'annee',
    recurrence_frequency: 2,
    recurrence_interval: 2,
    recurrence_months: [3, 10],
    recurrence_weeks_of_month: [1, 5],
    recurrence_week_days_map: { '1': [1], '5': [4] },
  };
  const dupRes = duplicateElementsWithCascade([complexMonthly], [5]);
  const cloned = dupRes.elements.find((x) => x.id_element !== 5);
  assert.ok(cloned);
  assert.equal(cloned.recurrence_unit, 'annee');
  assert.equal(cloned.recurrence_frequency, 2);
  assert.equal(cloned.recurrence_interval, 2);
  assert.deepEqual(cloned.recurrence_months, [3, 10]);
  assert.deepEqual(cloned.recurrence_weeks_of_month, [1, 5]);
  assert.deepEqual(cloned.recurrence_week_days_map, { '1': [1], '5': [4] });

  const transferRes = transferElementsBetweenAgendas({
    sourceAgendaId: 'src_ag',
    sourceElements: [complexMonthly],
    sourcePeople: [{ id_personne: 1, type_acteur: 2, prenom: 'Alice', role: 'Responsable' }],
    sourceRefTables: refs,
    selectedElementIds: [5],
    targetAgendas: {
      dst_ag: {
        elements: [],
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Bob', role: 'Responsable' }],
        refTables: createDefaultReferenceTables(),
      },
    },
    targetAgendaIds: ['dst_ag'],
    mode: 'copy',
  });
  const dstEl = transferRes.updatedTargets.dst_ag.elements[0];
  assert.ok(dstEl);
  assert.equal(dstEl.recurrence_unit, 'annee');
  assert.deepEqual(dstEl.recurrence_months, [3, 10]);
  assert.deepEqual(dstEl.recurrence_weeks_of_month, [1, 5]);
  assert.deepEqual(dstEl.recurrence_week_days_map, { '1': [1], '5': [4] });
});

test('Prompt 1 — Clés "M:W" spécifiques à un mois dans recurrence_week_days_map en mode annee et purge automatique corbeille (suppression_jours)', () => {
  const normMap = normalizeRecurrenceWeekDaysMap({
    '1': [1],
    '3:1': [2],
    '10:1': [4],
    '13:1': [5],
  });
  assert.deepEqual(normMap, { '1': [1], '3:1': [2], '10:1': [4] });

  const refs = createDefaultReferenceTables();
  const annualSpecific: AgendaElement = {
    id_element: 77,
    selection: false,
    titre_element: 'Comité saisonnier',
    date_prevue: '2026-01-01',
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
    priorite: 'Normale',
    statut: 'Active',
    recursif: true,
    recurrence_unit: 'annee',
    recurrence_frequency: 1,
    recurrence_interval: 1,
    recurrence_months: [3, 10],
    recurrence_weeks_of_month: [1],
    recurrence_week_days_map: { '3:1': [2], '10:1': [4] },
  };
  const occs = generateVirtualRecurrences(
    [annualSpecific],
    new Date(2026, 0, 1),
    new Date(2026, 11, 31),
    { enabled: false, nonWorkingDays: [] },
    refs
  );
  const dates = occs.map((o) => o.date_prevue);
  // 1er mardi de mars 2026 = 2026-03-03 ; 1er jeudi d'octobre 2026 = 2026-10-01
  assert.deepEqual(dates, ['2026-03-03', '2026-10-01']);

  const nowMs = Date.parse('2026-06-15T12:00:00.000Z');
  const elementsForPurge: AgendaElement[] = [
    {
      id_element: 1,
      selection: false,
      titre_element: 'Actif conservé',
      date_prevue: '2026-06-15',
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      priorite: 'Normale',
      statut: 'Active',
      statutId: 'stat_active',
      recursif: false,
    },
    {
      id_element: 2,
      selection: false,
      titre_element: 'Corbeille expirée (10j)',
      date_prevue: '2026-06-01',
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      priorite: 'Normale',
      statut: 'Supprimé',
      statutId: 'stat_supprime',
      recursif: false,
      updatedAt: '2026-06-04T10:00:00.000Z',
    },
    {
      id_element: 3,
      selection: false,
      titre_element: 'Corbeille récente (2j)',
      date_prevue: '2026-06-13',
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      priorite: 'Normale',
      statut: 'Supprimé',
      statutId: 'stat_supprime',
      recursif: false,
      updatedAt: '2026-06-13T10:00:00.000Z',
    },
    {
      id_element: 4,
      selection: false,
      titre_element: 'Corbeille ancienne archive sans updatedAt',
      date_prevue: '2026-01-01',
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      priorite: 'Normale',
      statut: 'Supprimé',
      statutId: 'stat_supprime',
      recursif: false,
    },
  ];

  const purge7 = purgeExpiredTrashElements(elementsForPurge, 7, refs, nowMs);
  assert.deepEqual(purge7.purgedIds, [2]);
  assert.equal(purge7.stampedCount, 1);
  assert.deepEqual(
    purge7.elements.map((e) => e.id_element),
    [1, 3, 4]
  );
  assert.ok(purge7.elements.find((e) => e.id_element === 4)?.updatedAt);

  // Réduire suppression_jours à 1 jour purge immédiatement l'élément vieux de 2 jours (#3)
  const purge1 = purgeExpiredTrashElements(purge7.elements, 1, refs, nowMs);
  assert.deepEqual(purge1.purgedIds, [3]);
  assert.deepEqual(
    purge1.elements.map((e) => e.id_element),
    [1, 4]
  );
});

test('Étape 1 — Bug 2 : récurrence annuelle (fréquence N fois par an, intervalle X ans, mois ciblés et résumé humain)', async () => {
  const {
    formatRecurrenceHumanSummary,
    formatRecurrenceShortLabel,
    generateTheoreticalOccurrenceSlots,
  } = await import('../domain/recurrenceMath');
  const {
    createInitialRecurrenceDraftForNewElement,
    buildElementRecurrencePatchFromDraft,
    countSelectedSubSlotsForDraft,
  } = await import('../ui/core/recurrenceBuilderUi');

  // 1. Nouveau brouillon basculé en unité "annee" ne force plus le mois d'ancrage par défaut
  const initDraft = createInitialRecurrenceDraftForNewElement('2026-12-01');
  assert.deepEqual(initDraft.months, []);

  // 2. Résumé humain toujours explicite pour toutes les combinaisons annuelles (jamais vide)
  const summary3xEvery2Years = formatRecurrenceHumanSummary({
    recurrence_unit: 'annee',
    recurrence_frequency: 3,
    recurrence_interval: 2,
    recurrence_months: [],
    date_prevue: '2026-12-01',
  } as any);
  assert.match(summary3xEvery2Years, /3 fois par an/i);
  assert.match(summary3xEvery2Years, /tous les 2 ans/i);

  const summaryShort = formatRecurrenceShortLabel({
    recurrence_unit: 'annee',
    recurrence_frequency: 4,
    recurrence_interval: 1,
    recurrence_months: [],
    date_prevue: '2026-01-15',
  } as any);
  assert.match(summaryShort, /4 fois par an/i);
  assert.match(summaryShort, /chaque année/i);

  const summaryWithMonths = formatRecurrenceHumanSummary({
    recurrence_unit: 'annee',
    recurrence_frequency: 3,
    recurrence_interval: 1,
    recurrence_months: [1, 5, 9],
    date_prevue: '2026-01-10',
  } as any);
  assert.match(summaryWithMonths, /en janvier, mai et septembre/i);
  assert.match(summaryWithMonths, /3 fois par an/i);
  assert.match(summaryWithMonths, /chaque année/i);

  // 3. Distribution calendaire vers l'avant (3 fois par an, tous les 2 ans à partir du 2026-12-01) :
  //    aucune occurrence perdue par repli arrière avant d0Iso, espacement de 4 mois (déc 2026, avr 2027, août 2027, puis déc 2028)
  const slots3xEvery2Y = generateTheoreticalOccurrenceSlots(
    {
      date_prevue: '2026-12-01',
      recurrence_unit: 'annee',
      recurrence_frequency: 3,
      recurrence_interval: 2,
      recurrence_days_of_week: [],
      recurrence_weeks_of_month: [],
      recurrence_week_days_map: {},
      recurrence_months: [],
    },
    '2026-12-01',
    '2029-12-31'
  );
  const dates3xEvery2Y = slots3xEvery2Y.map((s) => s.theoreticalIso);
  assert.deepEqual(dates3xEvery2Y.slice(0, 6), [
    '2026-12-01',
    '2027-04-01',
    '2027-08-01',
    '2028-12-01',
    '2029-04-01',
    '2029-08-01',
  ]);

  // 4. Fréquence non diviseur de 12 (ex. 5 fois par an, chaque année à partir du 2026-01-01) -> exactement 5 occurrences en 2026
  const slots5x = generateTheoreticalOccurrenceSlots(
    {
      date_prevue: '2026-01-01',
      recurrence_unit: 'annee',
      recurrence_frequency: 5,
      recurrence_interval: 1,
      recurrence_days_of_week: [],
      recurrence_weeks_of_month: [],
      recurrence_week_days_map: {},
      recurrence_months: [],
    },
    '2026-01-01',
    '2026-12-31'
  );
  assert.equal(slots5x.length, 5);
  assert.equal(slots5x[0].theoreticalIso, '2026-01-01');

  // 5. Préservation des clés 'M:W' dans buildElementRecurrencePatchFromDraft et comptage des créneaux
  const customDraft = {
    mode: 'element' as const,
    unit: 'annee' as const,
    frequency: 2,
    interval: 1,
    daysOfWeek: [],
    weeksOfMonth: [1] as any,
    weekDaysMap: { '3:1': [1], '9:1': [5] } as any,
    months: [3, 9] as any,
    referenceDateIso: '2026-03-02',
    previewTitle: 'Test annuel',
  };
  assert.equal(countSelectedSubSlotsForDraft(customDraft), 2);
  const patch = buildElementRecurrencePatchFromDraft(customDraft);
  assert.ok(patch);
  assert.deepEqual(patch.recurrence_week_days_map, { '3:1': [1], '9:1': [5] });

  // 6. Isolation stricte du patch 'aucune' (ne doit jamais écraser id_element, priorite, statut, titre_element ni date_prevue)
  const nonePatch = buildElementRecurrencePatchFromDraft({
    ...customDraft,
    unit: 'aucune',
  });
  assert.ok(nonePatch);
  assert.equal(nonePatch.recurrence_unit, 'aucune');
  assert.equal(nonePatch.recursif, false);
  assert.equal('id_element' in nonePatch, false);
  assert.equal('priorite' in nonePatch, false);
  assert.equal('statut' in nonePatch, false);
  assert.equal('titre_element' in nonePatch, false);
  assert.equal('date_prevue' in nonePatch, false);
});

test('Étape 1 — Bug 1 : déplacements hiérarchiques universels (racine <-> sous-élément <-> sous-niveau profond) et persistance DnD', async () => {
  const baseElements: AgendaElement[] = [
    {
      id_element: 10,
      selection: false,
      titre_element: 'Racine A',
      date_prevue: '2026-05-10',
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      priorite: 'Normale',
      statut: 'À faire',
      recursif: false,
      parentId: null,
      ordre: 1,
    },
    {
      id_element: 20,
      selection: false,
      titre_element: 'Racine B',
      date_prevue: '2026-05-10',
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      priorite: 'Normale',
      statut: 'À faire',
      recursif: false,
      parentId: null,
      ordre: 2,
    },
    {
      id_element: 30,
      selection: false,
      titre_element: 'Racine C',
      date_prevue: '2026-05-10',
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
      priorite: 'Normale',
      statut: 'À faire',
      recursif: false,
      parentId: null,
      ordre: 3,
    },
  ];

  // 1. Racine B -> sous-élément de Racine A ('inside')
  const step1 = reparentAndReorderElementHierarchy(baseElements, 20, 'inside', 10);
  assert.equal(step1.ok, true);
  assert.equal(step1.newParentId, 10);

  // 2. Racine C -> sous-élément profond de B ('inside' un sous-élément)
  const step2 = reparentAndReorderElementHierarchy(step1.elements, 30, 'inside', 20);
  assert.equal(step2.ok, true);
  assert.equal(step2.newParentId, 20);

  // 3. Anti-cycle : impossible de déplacer A à l'intérieur de son petit-enfant C
  const cycleAttempt = reparentAndReorderElementHierarchy(step2.elements, 10, 'inside', 30);
  assert.equal(cycleAttempt.ok, false);
  assert.equal(cycleAttempt.reason, 'cycle_detected');

  // 4. Sous-élément profond C -> frère après B sous A ('after' 20)
  const step3 = reparentAndReorderElementHierarchy(step2.elements, 30, 'after', 20);
  assert.equal(step3.ok, true);
  assert.equal(step3.newParentId, 10);

  // 5. Sous-élément C -> retour à la racine avant A ('before' 10)
  const step4 = reparentAndReorderElementHierarchy(step3.elements, 30, 'before', 10);
  assert.equal(step4.ok, true);
  assert.equal(step4.newParentId, null);
  assert.equal(step4.elements[0].id_element, 30);

  // 6. Sous-élément B -> détachement direct vers zone racine ('root')
  const step5 = reparentAndReorderElementHierarchy(step4.elements, 20, 'root', null);
  assert.equal(step5.ok, true);
  assert.equal(step5.newParentId, null);
});

test('Étape 6 / Proposition 13 : IncrementalAgendaProjectionCache mémorise individuellement chaque série récurrente, l’index WBS et les tris, et produit un résultat 100 % identique au calcul complet', async () => {
  const L = await import('../logic');
  const refs = L.createDefaultReferenceTables();
  const cache = new L.IncrementalAgendaProjectionCache();
  const bizCfg = { enabled: true, nonWorkingDays: ['Samedi' as const, 'Dimanche' as const] };
  const periodStart = new Date(2026, 0, 1);
  const periodEnd = new Date(2026, 11, 31);

  // Construction de 40 éléments récurrents hétérogènes (hebdomadaires, mensuels, annuels multi-fréquence, quotidiens) + 1 exception rattachée
  const elements: any[] = [];
  for (let i = 1; i <= 40; i++) {
    const mode = i % 4;
    elements.push({
      id_element: i,
      selection: false,
      titre_element: `Série Récurrente #${i}`,
      date_prevue: `2026-01-${String(((i - 1) % 20) + 2).padStart(2, '0')}`,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Active',
      statutId: 'stat_active',
      recursif: true,
      recurrence_unit: mode === 0 ? 'annee' : mode === 1 ? 'semaine' : mode === 2 ? 'mois' : 'jour',
      recurrence_frequency: mode === 0 ? 3 : 1,
      recurrence_interval: mode === 3 ? 5 : 1,
      parentId: null,
    });
  }
  // Exception dissociée rattachée à la série #2
  elements.push({
    id_element: 999,
    id_element_parent: 2,
    date_exception_source: '2026-01-17',
    exception_occurrence_index: 1,
    selection: false,
    titre_element: 'Exception dissociée Série #2',
    date_prevue: '2026-01-19',
    duree_prevue: 30,
    duree_reelle: 0,
    id_responsable: 1,
    priorite: 'Urgent',
    prioriteId: 'prio_urgent',
    statut: 'Active',
    statutId: 'stat_active',
    recursif: false,
    recurrence_unit: 'aucune',
    parentId: null,
  });

  // 1er appel : 40 misses, 0 hit, parité stricte avec generateVirtualRecurrences
  const expected1 = L.generateVirtualRecurrences(elements, periodStart, periodEnd, bizCfg, refs);
  const actual1 = cache.getVirtualRecurrences(elements, periodStart, periodEnd, bizCfg, refs);
  assert.deepEqual(actual1, expected1);
  assert.equal(cache.getStats().recurrenceElementMisses, 40);
  assert.equal(cache.getStats().recurrenceElementHits, 0);

  // 2e appel sans changement : 40 hits O(1), 0 nouveau miss
  const actual2 = cache.getVirtualRecurrences(elements, periodStart, periodEnd, bizCfg, refs);
  assert.deepEqual(actual2, expected1);
  assert.equal(cache.getStats().recurrenceElementMisses, 40);
  assert.equal(cache.getStats().recurrenceElementHits, 40);

  // Modification d'UN SEUL élément récurrent (#16 : changement de fréquence annuelle 3 -> 2) :
  // exactement 1 miss supplémentaire (41) et 39 hits supplémentaires (79) !
  const mutatedElements = elements.map((el) =>
    el.id_element === 16 ? { ...el, recurrence_frequency: 2, updatedAt: '2026-06-01T10:00:00Z' } : el
  );
  const expectedMutated = L.generateVirtualRecurrences(
    mutatedElements,
    periodStart,
    periodEnd,
    bizCfg,
    refs
  );
  const actualMutated = cache.getVirtualRecurrences(
    mutatedElements,
    periodStart,
    periodEnd,
    bizCfg,
    refs
  );
  assert.deepEqual(actualMutated, expectedMutated);
  assert.equal(cache.getStats().recurrenceElementMisses, 41);
  assert.equal(cache.getStats().recurrenceElementHits, 79);

  // Index hiérarchique WBS incrémental : hit lors d'une modification de notes/titre, miss lors d'un changement de parentId ou statut
  const treeEls: any[] = [
    { ...elements[0], id_element: 1, parentId: null, titre_element: 'Parent A' },
    { ...elements[1], id_element: 2, parentId: 1, titre_element: 'Enfant A1', recurrence_unit: 'aucune', recursif: false },
    { ...elements[2], id_element: 3, parentId: 1, titre_element: 'Enfant A2', recurrence_unit: 'aucune', recursif: false },
  ];
  const h1 = cache.getHierarchyIndex(treeEls, refs);
  assert.equal(h1.leafCountsById.get(1)?.totalLeafSubElements, 2);
  assert.equal(cache.getStats().hierarchyMisses, 1);
  assert.equal(cache.getStats().hierarchyHits, 0);

  const renamedTreeEls = [
    { ...treeEls[0], titre_element: 'Parent A Renommé', notes: 'Note mise à jour' },
    treeEls[1],
    treeEls[2],
  ];
  const h2 = cache.getHierarchyIndex(renamedTreeEls, refs);
  assert.equal(cache.getStats().hierarchyHits, 1, 'Aucun recalcul transitif requis si parentId/statuts sont inchangés');
  assert.equal(h2.byId.get(1)?.titre_element, 'Parent A Renommé', 'byId doit pointer sur la référence fraîche');

  const completedChildEls = [
    renamedTreeEls[0],
    { ...treeEls[1], statut: 'Terminé', statutId: 'stat_termine' },
    treeEls[2],
  ];
  const h3 = cache.getHierarchyIndex(completedChildEls, refs);
  assert.equal(cache.getStats().hierarchyMisses, 2);
  assert.equal(h3.leafCountsById.get(1)?.activeLeafSubElements, 1);

  // Tri mémorisé : hit sur appels répétés, invalidation immédiate même sur édition de notes de même longueur
  const customNotesSort = [{ field: 'notes' as const, direction: 'asc' as const }];
  const noteListA: any[] = [
    { ...treeEls[1], id_element: 10, notes: 'Zeta' },
    { ...treeEls[2], id_element: 11, notes: 'Alfa' },
  ];
  const s1 = cache.getSortedElements(noteListA, customNotesSort, {}, refs);
  assert.deepEqual(s1.map((x) => x.id_element), [11, 10]);
  assert.equal(cache.getStats().sortMisses, 1);

  const s2 = cache.getSortedElements(noteListA, customNotesSort, {}, refs);
  assert.deepEqual(s2.map((x) => x.id_element), [11, 10]);
  assert.equal(cache.getStats().sortHits, 1);

  // Même longueur de chaîne ('Alfa' -> 'Zulu', 4 caractères) mais ordre inversé -> doit invalider le cache !
  const noteListB: any[] = [
    { ...noteListA[0], notes: 'Beta' },
    { ...noteListA[1], notes: 'Zulu' },
  ];
  const s3 = cache.getSortedElements(noteListB, customNotesSort, {}, refs);
  assert.deepEqual(s3.map((x) => x.id_element), [10, 11]);
  assert.equal(cache.getStats().sortMisses, 2);
});

test('Étape 6 / Proposition 13 : canApplySurgicalCardPatch et computeProgressiveRootSlices qualifient avec précision les mises à jour chirurgicales et le rendu par tranches', async () => {
  const L = await import('../logic');
  const refs = L.createDefaultReferenceTables();

  // 1. Découpage progressif des racines (> 80 racines -> tranches de 60)
  assert.deepEqual(L.computeProgressiveRootSlices(0), []);
  assert.deepEqual(L.computeProgressiveRootSlices(50), [{ start: 0, end: 50 }]);
  assert.deepEqual(L.computeProgressiveRootSlices(80), [{ start: 0, end: 80 }]);
  assert.deepEqual(L.computeProgressiveRootSlices(145), [
    { start: 0, end: 60 },
    { start: 60, end: 120 },
    { start: 120, end: 145 },
  ]);

  const baseEl: any = {
    id_element: 42,
    selection: false,
    titre_element: 'Audit trimestriel',
    date_prevue: '2026-07-15',
    duree_prevue: 60,
    duree_reelle: 15,
    id_responsable: 1,
    priorite: 'Important',
    prioriteId: 'prio_important',
    statut: 'Active',
    statutId: 'stat_active',
    recursif: false,
    recurrence_unit: 'aucune',
    categoryIds: ['cat_travail'],
    parentId: 5,
    desc: 'Description initiale',
    notes: 'Notes initiales',
  };

  // 2. Éditions unitaires éligibles au patch chirurgical (notes, desc, durée réelle, responsable, sélection, sous-traitant, bascule terminé quand affiché)
  assert.equal(
    L.canApplySurgicalCardPatch(
      baseEl,
      { ...baseEl, notes: 'Notes enrichies', desc: 'Nouvelle description', duree_reelle: 45, id_responsable: 2, id_sous_traitant: 3, selection: true },
      { refTables: refs, hideCompleted: false, isFilterOrSearchActive: false }
    ),
    true
  );
  assert.equal(
    L.canApplySurgicalCardPatch(
      baseEl,
      { ...baseEl, statut: 'Terminé', statutId: 'stat_termine' },
      { refTables: refs, hideCompleted: false, isFilterOrSearchActive: false }
    ),
    true
  );

  // 3. Cas exigeant un re-rendu complet (masquage des éléments terminés, changement de parent, de date, de priorité, de titre, de catégorie ou de récurrence)
  assert.equal(
    L.canApplySurgicalCardPatch(
      baseEl,
      { ...baseEl, categoryIds: ['cat_projet'] },
      { refTables: refs, hideCompleted: false, isFilterOrSearchActive: false }
    ),
    false,
    'Modifier categoryIds doit invalider le patch chirurgical lorsque le critère ou les badges changent'
  );
  assert.equal(
    L.canApplySurgicalCardPatch(
      baseEl,
      { ...baseEl, statut: 'Terminé', statutId: 'stat_termine' },
      { refTables: refs, hideCompleted: true, isFilterOrSearchActive: false }
    ),
    false,
    'Lorsque hideCompleted est actif, terminer un élément doit déclencher un re-rendu retirant la carte'
  );
  assert.equal(
    L.canApplySurgicalCardPatch(baseEl, { ...baseEl, parentId: null }, { refTables: refs }),
    false
  );
  assert.equal(
    L.canApplySurgicalCardPatch(baseEl, { ...baseEl, date_prevue: '2026-07-20' }, { refTables: refs }),
    false
  );
  assert.equal(
    L.canApplySurgicalCardPatch(
      baseEl,
      { ...baseEl, priorite: 'Urgent', prioriteId: 'prio_urgent' },
      { refTables: refs }
    ),
    false
  );
  assert.equal(
    L.canApplySurgicalCardPatch(
      baseEl,
      { ...baseEl, recurrence_unit: 'semaine', recursif: true },
      { refTables: refs }
    ),
    false
  );

  // 4. Migration transparente de l'alias francisé `categorieIds` -> `categoryIds`
  const migratedAlias = L.normalizeElementSchema({
    id_element: 99,
    titre_element: 'Import externe',
    categorieIds: ['cat_travail', 'cat_projet'],
  }) as any;
  assert.deepEqual(migratedAlias.categoryIds, ['cat_travail', 'cat_projet']);
  assert.equal('categorieIds' in migratedAlias, false);
  assert.deepEqual(L.getElementCategoryIds({ categorieIds: ['cat_administratif'] } as any), ['cat_administratif']);
});

test('Audit Édition multiple de dates par lots : date de référence, arithmétique UTC sans dérive DST/bissextile, lots mixtes, 100 % sans date et occurrences virtuelles', async () => {
  const L = await import('../logic');
  // 1. Calcul automatique de la date de référence (min lexicographique ISO parmi les seuls éléments datés) et aperçu signé temps réel
  const mixedSelection = [
    { id_element: 10, date_prevue: '' },
    { id_element: 11, date_prevue: '2026-06-18' },
    { id_element: 12, date_prevue: undefined },
    { id_element: 13, date_prevue: '2026-06-05' },
    { id_element: 14, date_prevue: '2025-02-29' }, // date calendaire invalide ignorée
    { id_element: 15, date_prevue: '2026-06-12' },
  ];
  const autoRef = L.computeDefaultBulkReferenceDate(mixedSelection, '2026-12-03');
  assert.equal(autoRef, '2026-06-05', 'Doit retenir la date valide la plus ancienne en ignorant les éléments sans date ou invalides');

  assert.equal(L.formatBulkDateOffsetPreview('2026-06-05', '2026-06-12'), '+7 jours');
  assert.equal(L.formatBulkDateOffsetPreview('2026-06-05', '2026-06-02'), '-3 jours');
  assert.equal(L.formatBulkDateOffsetPreview('2026-06-05', '2026-06-06'), '+1 jour');
  assert.equal(L.formatBulkDateOffsetPreview('2026-06-05', '2026-06-04'), '-1 jour');
  assert.equal(L.formatBulkDateOffsetPreview('2026-06-05', '2026-06-05'), '0 jour (aucun décalage)');
  assert.equal(L.formatBulkDateOffsetPreview('', '2026-06-12'), '—');
  assert.equal(L.formatBulkDateOffsetPreview('2026-06-05', ''), '—');
  assert.equal(L.formatBulkDateOffsetPreview('2025-02-29', '2026-06-12'), '—');

  // Recalcul immédiat lorsque l'utilisateur modifie manuellement la date de référence
  assert.equal(L.formatBulkDateOffsetPreview('2026-06-15', '2026-06-12'), '-3 jours');

  // 2. Exactitude calendaire UTC sans dérive DST (fin mars / fin octobre) et sur 29 février bissextile
  // Passage à l'heure d'été Europe/Paris (dimanche 29 mars 2026 : journée locale de 23h)
  assert.equal(L.computeCalendarDaysDelta('2026-03-28', '2026-03-30'), 2);
  assert.equal(L.computeCalendarDaysDelta('2026-03-30', '2026-03-28'), -2);
  assert.equal(L.addCalendarDaysToIso('2026-03-28', 2), '2026-03-30');
  assert.equal(L.addCalendarDaysToIso('2026-03-27', 7), '2026-04-03');
  assert.equal(L.addCalendarDaysToIso('2026-04-03', -7), '2026-03-27');

  // Passage à l'heure d'hiver Europe/Paris (dimanche 25 octobre 2026 : journée locale de 25h)
  assert.equal(L.computeCalendarDaysDelta('2026-10-24', '2026-10-26'), 2);
  assert.equal(L.computeCalendarDaysDelta('2026-10-26', '2026-10-24'), -2);
  assert.equal(L.addCalendarDaysToIso('2026-10-24', 2), '2026-10-26');
  assert.equal(L.addCalendarDaysToIso('2026-10-23', 7), '2026-10-30');

  // Année bissextile (2024-02-29) vs année commune (2025)
  assert.equal(L.parseStrictIsoUtcMs('2024-02-29') !== null, true);
  assert.equal(L.parseStrictIsoUtcMs('2025-02-29'), null);
  assert.equal(L.addCalendarDaysToIso('2024-02-28', 1), '2024-02-29');
  assert.equal(L.addCalendarDaysToIso('2024-02-28', 2), '2024-03-01');
  assert.equal(L.computeCalendarDaysDelta('2024-02-28', '2024-03-01'), 2);
  assert.equal(L.addCalendarDaysToIso('2025-02-28', 1), '2025-03-01');
  assert.equal(L.computeCalendarDaysDelta('2025-02-28', '2025-03-01'), 1);

  const dstBulkPlan = L.computeBulkDateUpdates(
    [
      { id_element: 1, date_prevue: '2026-03-28' },
      { id_element: 2, date_prevue: '2026-03-29' },
      { id_element: 3, date_prevue: '2026-10-24' },
    ],
    'offset',
    '2026-03-30',
    '2026-03-28'
  );
  assert.equal(dstBulkPlan.deltaDays, 2);
  assert.deepEqual(
    dstBulkPlan.updates.map(({ id_element, newDate }) => ({ id_element, newDate })),
    [
      { id_element: 1, newDate: '2026-03-30' },
      { id_element: 2, newDate: '2026-03-31' },
      { id_element: 3, newDate: '2026-10-26' },
    ]
  );

  // 3. Lot mixte (éléments datés + éléments sans date) : Mode 1 vs Mode 2 + conservation des écarts
  const mixedLot = [
    { id_element: 21, date_prevue: '2026-05-10' },
    { id_element: 22, date_prevue: '' },
    { id_element: 23, date_prevue: '2026-05-15' },
    { id_element: 24, date_prevue: null as any },
  ];

  const fixedPlan = L.computeBulkDateUpdates(mixedLot, 'fixed', '2026-05-25', '2026-05-10');
  assert.equal(fixedPlan.skippedUndatedCount, 0);
  assert.deepEqual(
    fixedPlan.updates.map(({ id_element, newDate, changed }) => ({ id_element, newDate, changed })),
    [
      { id_element: 21, newDate: '2026-05-25', changed: true },
      { id_element: 22, newDate: '2026-05-25', changed: true },
      { id_element: 23, newDate: '2026-05-25', changed: true },
      { id_element: 24, newDate: '2026-05-25', changed: true },
    ]
  );

  const offsetPlan = L.computeBulkDateUpdates(mixedLot, 'offset', '2026-05-17', '2026-05-10');
  assert.equal(offsetPlan.deltaDays, 7);
  assert.equal(offsetPlan.skippedUndatedCount, 2);
  assert.deepEqual(
    offsetPlan.updates.map(({ id_element, oldDate, newDate }) => ({ id_element, oldDate, newDate })),
    [
      { id_element: 21, oldDate: '2026-05-10', newDate: '2026-05-17' },
      { id_element: 23, oldDate: '2026-05-15', newDate: '2026-05-22' },
    ]
  );
  assert.equal(
    L.computeCalendarDaysDelta(offsetPlan.updates[0].newDate, offsetPlan.updates[1].newDate),
    L.computeCalendarDaysDelta('2026-05-10', '2026-05-15'),
    'Les écarts calendaires initiaux entre éléments datés doivent être intégralement conservés'
  );

  // Si la date de référence explicite est vidée en Mode 2, aucun repli silencieux ne doit décaler les éléments
  const emptyRefOffsetPlan = L.computeBulkDateUpdates(mixedLot, 'offset', '2026-05-17', '');
  assert.equal(emptyRefOffsetPlan.updates.length, 0);

  // Protection WBS : un sous-élément déjà sélectionné en Mode 1 ne doit pas subir un second décalage en cascade
  const wbsElements: any[] = [
    { id_element: 30, titre_element: 'Parent', date_prevue: '2026-05-20', parentId: null },
    { id_element: 31, titre_element: 'Sous-élément sélectionné', date_prevue: '2026-05-20', parentId: 30 },
    { id_element: 32, titre_element: 'Sous-élément non sélectionné', date_prevue: '2026-05-12', parentId: 30 },
  ];
  const { elements: shiftedWbs, shiftedCount: shiftedDescCount } = L.shiftBulkMovedElementsDescendantsDates(
    wbsElements,
    [{ id: 30, oldDate: '2026-05-10', newDate: '2026-05-20' }],
    new Set([30, 31])
  );
  assert.equal(shiftedDescCount, 1);
  assert.equal(shiftedWbs.find((x) => x.id_element === 31)?.date_prevue, '2026-05-20', 'Le sous-élément sélectionné garde la date fixe choisie');
  assert.equal(shiftedWbs.find((x) => x.id_element === 32)?.date_prevue, '2026-05-22', 'Le sous-élément non sélectionné suit le décalage du parent');
  assert.equal(Boolean(shiftedWbs.find((x) => x.id_element === 32)?.updatedAt), true);

  // Occurrences virtuelles négatives : résolution et dédoublonnage propre vers l'élément maître réel sans fantôme
  const allRealElements = [
    { id_element: 7, date_prevue: '2026-08-03' },
    { id_element: 8, date_prevue: '2026-08-10' },
  ];
  const virtualSelection = [
    { id_element: -700001, parent_element_id: 7, isVirtualRecurrence: true, date_prevue: '2026-08-17' },
    { id_element: -700002, isVirtualRecurrence: true, date_prevue: '2026-08-24' }, // -(7 * 100000 + 2)
    { id_element: -99900001, isVirtualRecurrence: true, date_prevue: '2026-09-01' }, // maître inexistant -> ignoré sans fantôme
    { id_element: 8, date_prevue: '2026-08-10' },
  ];
  assert.equal(L.computeDefaultBulkReferenceDate(virtualSelection, '2026-12-03', allRealElements), '2026-08-03');
  const virtualPlan = L.computeBulkDateUpdates(virtualSelection, 'offset', '2026-08-06', '2026-08-03', allRealElements);
  assert.deepEqual(
    virtualPlan.updates.map(({ id_element, newDate }) => ({ id_element, newDate })),
    [
      { id_element: 7, newDate: '2026-08-06' },
      { id_element: 8, newDate: '2026-08-13' },
    ]
  );

  // 4. Sélection composée à 100 % d'éléments sans date initiale
  const allUndated = [
    { id_element: 41, date_prevue: '' },
    { id_element: 42, date_prevue: undefined },
  ];
  const fallbackRef = L.computeDefaultBulkReferenceDate(allUndated, '2026-12-03');
  assert.equal(fallbackRef, '2026-12-03', 'Doit initialiser proprement la référence sur fallbackTodayIso sans Invalid Date ni undefined');

  const undatedOffsetPlan = L.computeBulkDateUpdates(allUndated, 'offset', '2026-12-10', fallbackRef);
  assert.equal(undatedOffsetPlan.deltaDays, 7);
  assert.equal(undatedOffsetPlan.updates.length, 0);
  assert.equal(undatedOffsetPlan.skippedUndatedCount, 2);

  const undatedFixedPlan = L.computeBulkDateUpdates(allUndated, 'fixed', '2026-12-10', fallbackRef);
  assert.equal(undatedFixedPlan.skippedUndatedCount, 0);
  assert.deepEqual(
    undatedFixedPlan.updates.map(({ id_element, oldDate, newDate }) => ({ id_element, oldDate, newDate })),
    [
      { id_element: 41, oldDate: '', newDate: '2026-12-10' },
      { id_element: 42, oldDate: '', newDate: '2026-12-10' },
    ]
  );
});

test('Prompt 8 (1/4) — Tri Périodicité : ponctuels (aucune, recursif=false, anciens Unique) en tête puis Jour < Semaine < Mois < Année et hiérarchie WBS', async () => {
  const L = (await import('../logic.ts')) as Record<string, any>;

  const makeItem = (id: number, title: string, extra: Record<string, unknown>): AgendaElement =>
    ({
      id_element: id,
      titre_element: title,
      date_prevue: '2026-12-10',
      priorite: 'Normale',
      statut: 'Active',
      selection: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
      ...extra,
    }) as unknown as AgendaElement;

  // Jeu mêlant éléments ponctuels modernes/anciens et unités modernes/anciennes dans le désordre
  const mixedItems: AgendaElement[] = [
    makeItem(10, 'Annuel moderne', { recursif: true, recurrence_unit: 'annee', recurrence_frequency: 1, recurrence_interval: 1 }),
    makeItem(11, 'Mois moderne', { recursif: true, recurrence_unit: 'mois', recurrence_frequency: 1, recurrence_interval: 1 }),
    makeItem(1, 'Ponctuel moderne aucune', { recursif: false, recurrence_unit: 'aucune' }),
    makeItem(12, 'Semaine héritée Hebdomadaire', { recursif: true, periode: 'Hebdomadaire' }),
    makeItem(2, 'Ponctuel recursif=false malgré unité résiduelle', { recursif: false, recurrence_unit: 'jour' }),
    makeItem(13, 'Jour moderne', { recursif: true, recurrence_unit: 'jour', recurrence_frequency: 1, recurrence_interval: 1 }),
    makeItem(3, 'Ponctuel ancien periode Unique', { periode: 'Unique' }),
    makeItem(14, 'Annuel hérité per_annuel', { recursif: true, periodiciteId: 'per_annuel' }),
    makeItem(4, 'Ponctuel ancien per_unique même si recursif omis', { periodiciteId: 'per_unique' }),
    makeItem(15, 'Jour hérité Quotidien sans recurrence_unit', { recursif: true, periode: 'Quotidien' }),
    makeItem(5, 'Ponctuel sans aucune périodicité définie', {}),
    makeItem(16, 'Mois hérité Mensuel', { recursif: true, periode: 'Mensuel' }),
  ];

  const ascRules = [
    { field: 'periodicite_unite_frequence' as const, direction: 'asc' as const },
    { field: 'id_element' as any, direction: 'asc' as const },
  ];
  const sorted = sortElements(mixedItems, [
    { field: 'periodicite_unite_frequence', direction: 'asc' },
    { field: 'titre_element', direction: 'asc' },
  ]);

  // Les 5 éléments ponctuels (ids 1..5) arrivent systématiquement en tête avant les quotidiens
  const firstFiveIds = sorted.slice(0, 5).map((e) => e.id_element).sort((a, b) => a - b);
  assert.deepEqual(firstFiveIds, [1, 2, 3, 4, 5], 'Tous les éléments ponctuels doivent occuper le rang 0 en tête');

  // Puis Jour (13, 15) < Semaine (12) < Mois (11, 16) < Année (10, 14)
  const unitSequence = sorted.slice(5).map((e) => L.normalizeElementRecurrenceConfig(e).recurrence_unit);
  assert.deepEqual(unitSequence, ['jour', 'jour', 'semaine', 'mois', 'mois', 'annee', 'annee']);
  assert.equal(ascRules.length, 2);

  // Vérification du tri WBS sur les racines ET les sous-éléments à chaque niveau hiérarchique
  const wbsPool: AgendaElement[] = [
    makeItem(100, 'Racine Mois', { recursif: true, recurrence_unit: 'mois', parentId: null }),
    makeItem(200, 'Racine Ponctuelle', { recursif: false, recurrence_unit: 'aucune', parentId: null }),
    makeItem(101, 'Sous-élément Année', { recursif: true, recurrence_unit: 'annee', parentId: 100 }),
    makeItem(102, 'Sous-élément Ponctuel', { recursif: false, recurrence_unit: 'aucune', parentId: 100 }),
    makeItem(103, 'Sous-élément Semaine', { recursif: true, recurrence_unit: 'semaine', parentId: 100 }),
  ];
  const perSortCfg = [{ field: 'periodicite_unite_frequence' as const, direction: 'asc' as const }];
  const sortedRootsInput = sortElements(wbsPool, perSortCfg);
  const tree = L.buildNestedElementTree(sortedRootsInput, wbsPool, undefined, {
    sortFn: (subItems: AgendaElement[]) => sortElements(subItems, perSortCfg),
  });
  assert.deepEqual(
    tree.map((n: any) => n.element.id_element),
    [200, 100],
    'La racine ponctuelle (200) doit précéder la racine mensuelle (100)'
  );
  assert.deepEqual(
    tree[1].children.map((n: any) => n.element.id_element),
    [102, 103, 101],
    'Les sous-éléments doivent suivre Ponctuel (102) < Semaine (103) < Année (101)'
  );
});

test('Prompt 8 (2/4) — Tri secondaire par cadence effective normalisée décroissante, sous-sélections, départage d’intervalle et invalidation du cache', async () => {
  const L = (await import('../logic.ts')) as Record<string, any>;

  const makeRec = (id: number, title: string, extra: Record<string, unknown>): AgendaElement =>
    ({
      id_element: id,
      titre_element: title,
      date_prevue: '2026-12-07',
      priorite: 'Normale',
      statut: 'Active',
      recursif: true,
      selection: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
      ...extra,
    }) as unknown as AgendaElement;

  // 1. Semaine : 3x/sem (jours cochés Lun/Mer/Ven malgré frequency=1) > 2x/sem > 1x/sem (interval=1) > 2x/2sem (interval=2) > Bi-hebdomadaire ancien (0.5)
  const weeklySet: AgendaElement[] = [
    makeRec(1, 'Bi-hebdomadaire ancien (0.5)', { periode: 'Bi-hebdomadaire' }),
    makeRec(2, '2x toutes les 2 semaines (cadence 1, int 2)', {
      recurrence_unit: 'semaine',
      recurrence_frequency: 2,
      recurrence_interval: 2,
    }),
    makeRec(3, '2x par semaine (cadence 2)', {
      recurrence_unit: 'semaine',
      recurrence_frequency: 2,
      recurrence_interval: 1,
    }),
    makeRec(4, '1x par semaine (cadence 1, int 1)', {
      recurrence_unit: 'semaine',
      recurrence_frequency: 1,
      recurrence_interval: 1,
    }),
    makeRec(5, 'Lun-Mer-Ven cochés avec frequency=1 (cadence effective 3)', {
      recurrence_unit: 'semaine',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recurrence_days_of_week: [1, 3, 5],
    }),
  ];

  const sortedWeekly = sortElements(weeklySet, [
    { field: 'periodicite_unite_frequence', direction: 'asc' },
  ]);
  assert.deepEqual(
    sortedWeekly.map((e) => e.id_element),
    [5, 3, 4, 2, 1],
    'Attendu : 3x/sem effectif (5) > 2x/sem (3) > 1x/sem int=1 (4) > 2x/2sem int=2 (2) > Bi-hebdo 0.5 (1)'
  );

  // 2. Mois : 1re et 3e semaines le lundi (effective=2, cadence=2) > 3x tous les 2 mois (1.5) > 1x/mois (1) > tous les 2 mois (0.5) > Trimestriel ancien (1/3)
  const monthlySet: AgendaElement[] = [
    makeRec(11, 'Tous les 2 mois (0.5)', { recurrence_unit: 'mois', recurrence_frequency: 1, recurrence_interval: 2 }),
    makeRec(12, '1x par mois (1)', { recurrence_unit: 'mois', recurrence_frequency: 1, recurrence_interval: 1 }),
    makeRec(13, 'Trimestriel ancien (0.333)', { periode: 'Trimestriel' }),
    makeRec(14, '3x tous les 2 mois (1.5)', { recurrence_unit: 'mois', recurrence_frequency: 3, recurrence_interval: 2 }),
    makeRec(15, '1er et 3e lundi du mois avec frequency=1 (2)', {
      recurrence_unit: 'mois',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recurrence_weeks_of_month: [1, 3],
      recurrence_week_days_map: { '1': [1], '3': [1] },
    }),
  ];
  const sortedMonthly = sortElements(monthlySet, [
    { field: 'periodicite_unite_frequence', direction: 'asc' },
  ]);
  assert.deepEqual(sortedMonthly.map((e) => e.id_element), [15, 14, 12, 11, 13]);

  // 3. Année : 2 mois cochés x 2 semaines cochées (effective=4) > 2 mois cochés (effective=2) > 1x/an (1) > tous les 2 ans (0.5)
  const annualSet: AgendaElement[] = [
    makeRec(21, '1x par an (1)', { recurrence_unit: 'annee', recurrence_frequency: 1, recurrence_interval: 1 }),
    makeRec(22, 'Tous les 2 ans (0.5)', { recurrence_unit: 'annee', recurrence_frequency: 1, recurrence_interval: 2 }),
    makeRec(23, 'Mars et Septembre cochés avec frequency=1 (2)', {
      recurrence_unit: 'annee',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recurrence_months: [3, 9],
    }),
    makeRec(24, 'Mars et Septembre, 1re et 3e semaines le lundi (4)', {
      recurrence_unit: 'annee',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recurrence_months: [3, 9],
      recurrence_weeks_of_month: [1, 3],
      recurrence_week_days_map: { '3:1': [1], '3:3': [1], '9:1': [1], '9:3': [1] },
    }),
  ];
  const sortedAnnual = sortElements(annualSet, [
    { field: 'periodicite_unite_frequence', direction: 'asc' },
  ]);
  assert.deepEqual(sortedAnnual.map((e) => e.id_element), [24, 23, 21, 22]);

  // 4. Invalidation immédiate du cache de tri incrémental et refus du patch chirurgical si les sous-sélections changent
  const cache = new L.IncrementalAgendaProjectionCache();
  const sortRule = [{ field: 'periodicite_unite_frequence' as const, direction: 'asc' as const }];
  const baseA = makeRec(31, 'A', { recurrence_unit: 'semaine', recurrence_frequency: 2, recurrence_interval: 1 });
  const baseB = makeRec(32, 'B', { recurrence_unit: 'semaine', recurrence_frequency: 1, recurrence_interval: 1 });
  const firstCached = cache.getSortedElements([baseA, baseB], sortRule);
  assert.deepEqual(firstCached.map((e: AgendaElement) => e.id_element), [31, 32]);

  const updatedBWith3Days: AgendaElement = { ...baseB, recurrence_days_of_week: [1, 3, 5] };
  const secondCached = cache.getSortedElements([baseA, updatedBWith3Days], sortRule);
  assert.deepEqual(
    secondCached.map((e: AgendaElement) => e.id_element),
    [32, 31],
    'La modification de recurrence_days_of_week doit invalider le cache de tri immédiatement'
  );
  assert.equal(
    L.canApplySurgicalCardPatch(baseB, updatedBWith3Days, { sortRules: sortRule }),
    false,
    'Le patch chirurgical doit être refusé quand la cadence effective change sous un tri périodicité actif'
  );
});

test('Prompt 8 (3/4) — Cohérence stricte et antisymétrie de l’inversion globale du sens de tri (asc <-> desc)', async () => {
  const L = (await import('../logic.ts')) as Record<string, any>;

  const makeEl = (id: number, title: string, extra: Record<string, unknown>): AgendaElement =>
    ({
      id_element: id,
      titre_element: title,
      date_prevue: '2026-12-10',
      priorite: 'Normale',
      statut: 'Active',
      selection: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
      ...extra,
    }) as unknown as AgendaElement;

  const distinctDataset: AgendaElement[] = [
    makeEl(1, 'Ponctuel', { recursif: false, recurrence_unit: 'aucune' }),
    makeEl(2, 'Jour 3x/j', { recursif: true, recurrence_unit: 'jour', recurrence_frequency: 3, recurrence_interval: 1 }),
    makeEl(3, 'Jour 1x/2j', { recursif: true, recurrence_unit: 'jour', recurrence_frequency: 1, recurrence_interval: 2 }),
    makeEl(4, 'Semaine 3 jours cochés', { recursif: true, recurrence_unit: 'semaine', recurrence_frequency: 1, recurrence_interval: 1, recurrence_days_of_week: [1, 3, 5] }),
    makeEl(5, 'Semaine 1x/sem', { recursif: true, recurrence_unit: 'semaine', recurrence_frequency: 1, recurrence_interval: 1 }),
    makeEl(6, 'Semaine 1x/2sem', { recursif: true, recurrence_unit: 'semaine', recurrence_frequency: 1, recurrence_interval: 2 }),
    makeEl(7, 'Mois 3x/2mois', { recursif: true, recurrence_unit: 'mois', recurrence_frequency: 3, recurrence_interval: 2 }),
    makeEl(8, 'Mois 1x/2mois', { recursif: true, recurrence_unit: 'mois', recurrence_frequency: 1, recurrence_interval: 2 }),
    makeEl(9, 'Année 2 mois cochés', { recursif: true, recurrence_unit: 'annee', recurrence_frequency: 1, recurrence_interval: 1, recurrence_months: [1, 7] }),
    makeEl(10, 'Année 1x/an', { recursif: true, recurrence_unit: 'annee', recurrence_frequency: 1, recurrence_interval: 1 }),
  ];

  // Vérification de l'antisymétrie mathématique paire à paire : compareDesc(a, b) === -compareAsc(a, b) (sans -0)
  for (const a of distinctDataset) {
    for (const b of distinctDataset) {
      const rawAsc = L.compareElementsByPeriodicityUnitAndFrequency(a, b);
      const cmpAsc = rawAsc === 0 ? 0 : rawAsc;
      const cmpDesc = rawAsc === 0 ? 0 : -rawAsc;
      assert.ok(cmpDesc === -cmpAsc, 'compareDesc(a, b) === -compareAsc(a, b) doit toujours être vrai');
      if (cmpAsc === 0) {
        assert.equal(Object.is(cmpAsc, 0), true);
        assert.equal(Object.is(cmpDesc, 0), true, 'Aucun zéro négatif (-0) ne doit être produit');
      } else {
        assert.equal(cmpDesc, -cmpAsc);
      }
      const swappedAsc = L.compareElementsByPeriodicityUnitAndFrequency(b, a);
      assert.ok(cmpAsc === -swappedAsc);
    }
  }

  const ascSorted = sortElements(distinctDataset, [
    { field: 'periodicite_unite_frequence', direction: 'asc' },
  ]);
  const descSorted = sortElements(distinctDataset, [
    { field: 'periodicite_unite_frequence', direction: 'desc' },
  ]);

  assert.deepEqual(ascSorted.map((e) => e.id_element), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(
    descSorted.map((e) => e.id_element),
    [10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
    'En mode desc, Année > Mois > Semaine > Jour > Ponctuel et les fréquences les plus faibles précèdent les plus élevées'
  );
});

test('Prompt 8 (4/4) — Présence, libellé exact « Périodicité (Unité puis fréquence) » et persistance complète dans l’UI', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const L = (await import('../logic.ts')) as Record<string, any>;
  const store = await import('../ui/core/appStateStore.ts');

  // 1. Présence dans ALL_SORT_CRITERION_FIELDS et libellé exact dans SORT_CRITERIA_LABELS
  assert.ok(
    L.ALL_SORT_CRITERION_FIELDS.includes('periodicite_unite_frequence'),
    'ALL_SORT_CRITERION_FIELDS doit contenir periodicite_unite_frequence'
  );
  assert.equal(
    store.SORT_CRITERIA_LABELS.periodicite_unite_frequence,
    'Périodicité (Unité puis fréquence)',
    'Le libellé UI doit être exactement « Périodicité (Unité puis fréquence) »'
  );

  // 2. Persistance et restauration sans perte (paramètres sérialisés + localStorage)
  const customCfg = [
    { field: 'periodicite_unite_frequence' as const, direction: 'desc' as const },
    { field: 'date_prevue' as const, direction: 'asc' as const },
  ];
  const serialized = L.serializeCustomSortConfigParam(customCfg);
  const restored = L.parseCustomSortConfigParam(serialized);
  assert.ok(Array.isArray(restored));
  assert.equal(restored[0].field, 'periodicite_unite_frequence');
  assert.equal(restored[0].direction, 'desc');
  assert.equal(L.isDefaultSortConfig(restored), false);

  // Vérifie que les critères optionnels ajoutés en queue par #modal-custom-sort en sens asc restent reconnus comme tri standard
  const modalDefaultExpanded = [
    ...DEFAULT_SORT_CONFIG,
    { field: 'prochaine_occurrence' as const, direction: 'asc' as const },
    { field: 'periodicite_unite_frequence' as const, direction: 'asc' as const },
    { field: 'duree_prevue' as const, direction: 'asc' as const },
  ];
  assert.equal(
    L.isDefaultSortConfig(modalDefaultExpanded),
    true,
    'Les critères optionnels en fin de liste à leur direction par défaut ne doivent pas fausser isDefaultSortConfig'
  );

  const prevLocalStorage = (globalThis as any).localStorage;
  const memMap = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (memMap.has(k) ? memMap.get(k)! : null),
    setItem: (k: string, v: string) => {
      memMap.set(k, String(v));
    },
    removeItem: (k: string) => {
      memMap.delete(k);
    },
  };
  try {
    const saved = store.saveCustomSortConfig(customCfg);
    assert.equal(saved[0].field, 'periodicite_unite_frequence');
    assert.equal(saved[0].direction, 'desc');
    const loaded = store.loadCustomSortConfig();
    assert.equal(loaded[0].field, 'periodicite_unite_frequence');
    assert.equal(loaded[0].direction, 'desc');
  } finally {
    (globalThis as any).localStorage = prevLocalStorage;
  }

  // 3. Vérification des points d'entrée HTML (en-tête, Menu Principal, Paramètres et modale #modal-custom-sort)
  const htmlSource = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(htmlSource.includes('id="btn-header-custom-sort"'), 'Bouton de tri présent dans l’en-tête');
  assert.ok(htmlSource.includes('id="menu-btn-custom-sort"'), 'Entrée de tri présente dans le Menu Principal');
  assert.ok(htmlSource.includes('id="btn-param-open-custom-sort"'), 'Bouton de tri présent dans les Paramètres');
  assert.ok(htmlSource.includes('id="modal-custom-sort"'), 'Modale de tri multicritères #modal-custom-sort présente');
  assert.ok(htmlSource.includes('id="custom-sort-rules-list"'), 'Conteneur des règles de tri présent');
});

/* ==========================================================================
   LOT 1 — BESOINS 1.1 & 1.2 : OCCURRENCES RÉCURRENTES, EXCEPTIONS & POSITIONS
   ========================================================================== */

test('Lot 1 (1.1) : réordonnancement intra-journée sans exception, sans doublon, rattachement intact et persistance complète', async () => {
  const refs = createDefaultReferenceTables();
  const cfg: BusinessDaysConfig = { nonWorkingDays: [] };
  const baseElements: AgendaElement[] = [
    {
      id_element: 10,
      titre_element: 'Point quotidien équipe',
      date_prevue: '2026-06-01',
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: true,
      recurrence_unit: 'jour',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      ordre: 1,
    },
    {
      id_element: 20,
      titre_element: 'Revue budget J1',
      date_prevue: '2026-06-03',
      priorite: 'Haute',
      prioriteId: 'prio_haute',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 45,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
      recurrence_unit: 'aucune',
      ordre: 1,
    },
    {
      id_element: 30,
      titre_element: 'Validation livrable J1',
      date_prevue: '2026-06-03',
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 20,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
      recurrence_unit: 'aucune',
      ordre: 2,
    },
  ];

  const cache = new IncrementalAgendaProjectionCache();
  const virtsJune = cache.getVirtualRecurrences(
    baseElements,
    new Date(2026, 5, 1),
    new Date(2026, 5, 7),
    cfg,
    refs
  );
  const occJ1 = virtsJune.find((v) => v.date_prevue === '2026-06-03');
  assert.ok(occJ1, 'L’occurrence virtuelle du 2026-06-03 doit exister');
  const occKeyJ1 = getElementIntraDayKey(occJ1!);
  assert.equal(occKeyJ1, 'virt:10:2026-06-03');

  // Dépôt sur sa propre journée sans cible : aucune dissociation ni exception
  const sameDayCellNoop = applyAgendaOccurrenceOrElementDrop({
    elements: baseElements,
    visibleElements: [...baseElements, ...virtsJune],
    draggedKey: occKeyJ1,
    targetDate: '2026-06-03',
    existingIntraDayMap: {},
    config: cfg,
    refTables: refs,
  });
  assert.equal(sameDayCellNoop.changed, false);
  assert.equal(sameDayCellNoop.wasDissociated, false);
  assert.equal(sameDayCellNoop.elements.length, 3);

  // Réordonnancement intra-journée : placer l'occurrence récurrente entre #20 et #30 sur 2026-06-03
  const visibleJ1 = [baseElements[1], baseElements[2], occJ1!];
  const dropIntra = applyAgendaOccurrenceOrElementDrop({
    elements: baseElements,
    visibleElements: visibleJ1,
    draggedKey: occKeyJ1,
    targetKey: 'real:20',
    position: 'after',
    adoptTargetDate: true,
    existingIntraDayMap: {},
    config: cfg,
    refTables: refs,
  });

  assert.equal(dropIntra.changed, true);
  assert.equal(dropIntra.wasDissociated, false, 'Zéro dissociation lors d’un réordonnancement intra-journée');
  assert.equal(dropIntra.elements.length, 3, 'Aucun élément détaché ne doit être ajouté');
  assert.equal(
    dropIntra.elements.some((e) => Boolean(getRecurrenceExceptionParentId(e)) || Boolean(getRecurrenceExceptionOriginDate(e))),
    false,
    'Zéro exception de récurrence créée dans la série parente'
  );
  assert.deepEqual(
    [
      dropIntra.intraDayOrderMap['real:20'],
      dropIntra.intraDayOrderMap['virt:10:2026-06-03'],
      dropIntra.intraDayOrderMap['real:30'],
    ],
    [1, 2, 3]
  );

  // Zéro doublon après recalcul du cache incrémental et tri
  cache.clear();
  const virtsAfter = cache.getVirtualRecurrences(
    dropIntra.elements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  assert.equal(virtsAfter.length, 1, 'Une seule occurrence virtuelle sur J1 (zéro doublon)');
  const j1Pool = [
    ...dropIntra.elements.filter((e) => e.date_prevue === '2026-06-03'),
    ...virtsAfter,
  ];
  const sortedJ1 = cache.getSortedElements(j1Pool, DEFAULT_SORT_CONFIG, dropIntra.intraDayOrderMap, refs);
  assert.deepEqual(
    sortedJ1.map((e) => getElementIntraDayKey(e)),
    ['real:20', 'virt:10:2026-06-03', 'real:30'],
    'L’ordre intra-journée exact [20, virt:10, 30] est respecté'
  );

  // Persistance durable après sauvegarde/rechargement OfflineDB + archive .zip + synchro 3-voies
  const baseParams: Parametres = {
    liste_nom: 'Agenda Lot 1',
    liste_fichier: 'Agenda_Lot_1.zip',
    interface_mode: 'étendu',
    langue: 'fr',
    suppression_jours: 7,
    notifications_actives: true,
    notifications_muette: false,
    '1er_jour_semaine': 'Lundi',
    sauvegarde_auto_delai_minutes: 5,
    theme: 'clair',
    intra_day_order_map: dropIntra.intraDayOrderMap,
  };
  const people: Personne[] = [{ id_personne: 1, type_acteur: 2, nom: 'Martin', prenom: 'Claire', role: 'Responsable' }];
  await OfflineDB.initAndLoad({
    parametres: baseParams,
    personnes: people,
    elements: dropIntra.elements,
    refTables: refs,
  });
  await OfflineDB.saveActiveAgenda(
    'agenda_lot1',
    { parametres: baseParams, personnes: people, elements: dropIntra.elements, refTables: refs },
    { immediate: true, debounce: false, setActive: true }
  );
  const reloadedLocal = OfflineDB.getAgenda('agenda_lot1')!;
  assert.equal(reloadedLocal.parametres.intra_day_order_map?.['virt:10:2026-06-03'], 2);

  const zipExport = await ZipLocalSync.exportGlobalAgendasZip({
    dateIso: '2026-06-03',
    skipBrowserDownload: true,
    agendas: [
      {
        agendaId: 'agenda_lot1',
        nom: 'Agenda Lot 1',
        parametres: baseParams,
        personnes: people,
        elements: dropIntra.elements,
        refTables: refs,
      },
    ],
  });
  const zipInspected = await ZipLocalSync.inspectGlobalAgendasZip(
    await zipExport.blob.arrayBuffer(),
    zipExport.filename
  );
  const zipEntry = zipInspected.agendas[0];
  const parsedZipParams = ZipLocalSync.normalizeIncomingParametres(
    zipEntry.parametresRows[0],
    'Agenda Lot 1',
    { ...baseParams, intra_day_order_map: {} }
  );
  const parsedZipElements = ZipLocalSync.normalizeIncomingElements(zipEntry.elementsRows);
  assert.equal(parsedZipParams.intra_day_order_map?.['virt:10:2026-06-03'], 2);
  const sortedAfterZip = sortElements(
    [
      ...parsedZipElements.filter((e) => e.date_prevue === '2026-06-03'),
      ...generateVirtualRecurrences(parsedZipElements, new Date(2026, 5, 3), new Date(2026, 5, 3), cfg, refs),
    ],
    DEFAULT_SORT_CONFIG,
    parsedZipParams.intra_day_order_map,
    refs
  );
  assert.deepEqual(sortedAfterZip.map((e) => getElementIntraDayKey(e)), ['real:20', 'virt:10:2026-06-03', 'real:30']);

  const syncMerged = mergeAgendaStateForRemoteSync(
    {
      parametres: baseParams,
      personnes: people,
      elements: dropIntra.elements,
      refTables: refs,
    },
    {
      parametres: { ...baseParams, intra_day_order_map: {} },
      personnes: people,
      elements: dropIntra.elements,
      refTables: refs,
    },
    true
  );
  assert.equal(syncMerged.merged.parametres.intra_day_order_map?.['virt:10:2026-06-03'], 2);

  // Rattachement intact à la série : modification du titre de la règle parente -> répercutée sur l'occurrence réordonnée
  const renamedElements = dropIntra.elements.map((el) =>
    el.id_element === 10 ? { ...el, titre_element: 'Point quotidien renommé' } : el
  );
  const occRenamed = generateVirtualRecurrences(
    renamedElements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  assert.equal(occRenamed.length, 1);
  assert.equal(occRenamed[0].titre_element, 'Point quotidien renommé');

  // Rattachement intact lors de la complétion du maître #10 -> migration propre de la clé vers le nouveau maître #31
  const completedStep = toggleElementCompleteWithRecurrence(
    renamedElements,
    10,
    cfg,
    refs,
    dropIntra.intraDayOrderMap
  );
  assert.equal(completedStep.ok, true);
  assert.equal(completedStep.nextDate, '2026-06-02');
  assert.equal(completedStep.nextIntraDayMap?.['virt:10:2026-06-03'], undefined, 'Ancienne clé virt:10 nettoyée');
  assert.equal(completedStep.nextIntraDayMap?.['virt:31:2026-06-03'], 2, 'Clé migrée vers le nouveau maître #31');
  const virtsAfterAdvance = generateVirtualRecurrences(
    completedStep.elements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  const sortedAfterAdvance = sortElements(
    [...completedStep.elements.filter((e) => e.date_prevue === '2026-06-03'), ...virtsAfterAdvance],
    DEFAULT_SORT_CONFIG,
    completedStep.nextIntraDayMap,
    refs
  );
  assert.deepEqual(sortedAfterAdvance.map((e) => getElementIntraDayKey(e)), ['real:20', 'virt:31:2026-06-03', 'real:30']);

  // Suppression définitive de la série #31 -> nettoyage des clés virt:31:*
  const delSeries = deleteElementsFromList(completedStep.elements, [31], 'permanent', refs);
  const cleanedMap = purgeObsoleteVirtualIntraDayKeys(completedStep.nextIntraDayMap, [31]);
  assert.equal(cleanedMap['virt:31:2026-06-03'], undefined);
  assert.equal(
    generateVirtualRecurrences(delSeries.elements, new Date(2026, 5, 3), new Date(2026, 5, 3), cfg, refs).length,
    0
  );
});

test('Lot 1 (1.2 - J1 -> J2 & complétion) : déplacement vers J2 avec position persistée et maintien définitif de l’exception après complétion', async () => {
  const refs = createDefaultReferenceTables();
  const cfg: BusinessDaysConfig = { nonWorkingDays: [] };
  const initialElements: AgendaElement[] = [
    {
      id_element: 10,
      titre_element: 'Contrôle sécurité quotidien',
      date_prevue: '2026-06-01',
      priorite: 'Haute',
      prioriteId: 'prio_haute',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: true,
      recurrence_unit: 'jour',
      recurrence_frequency: 1,
      recurrence_interval: 1,
    },
    {
      id_element: 40,
      titre_element: 'Premier élément J2',
      date_prevue: '2026-06-05',
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 15,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
      recurrence_unit: 'aucune',
      ordre: 1,
    },
    {
      id_element: 41,
      titre_element: 'Dernier élément J2',
      date_prevue: '2026-06-05',
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 15,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
      recurrence_unit: 'aucune',
      ordre: 2,
    },
  ];

  const allVirts = generateVirtualRecurrences(
    initialElements,
    new Date(2026, 5, 1),
    new Date(2026, 5, 7),
    cfg,
    refs
  );
  const occJ1 = allVirts.find((v) => v.date_prevue === '2026-06-03')!;
  assert.ok(occJ1);

  // Déplacement J1 (2026-06-03) -> J2 (2026-06-05) juste après #40 (donc avant #41 et l'occurrence normale du 05/06)
  const moveJ1ToJ2 = applyAgendaOccurrenceOrElementDrop({
    elements: initialElements,
    visibleElements: [...initialElements, ...allVirts],
    draggedKey: getElementIntraDayKey(occJ1),
    targetKey: 'real:40',
    position: 'after',
    adoptTargetDate: true,
    existingIntraDayMap: {},
    config: cfg,
    refTables: refs,
  });

  assert.equal(moveJ1ToJ2.changed, true);
  assert.equal(moveJ1ToJ2.wasDissociated, true);
  const movedEl = moveJ1ToJ2.createdException!;
  assert.ok(movedEl);
  assert.equal(movedEl.date_prevue, '2026-06-05');
  assert.equal(getRecurrenceExceptionParentId(movedEl), 10);
  assert.equal(getRecurrenceExceptionOriginDate(movedEl), '2026-06-03');

  // J1 doit être vide ; J2 contient l'occurrence normale du 05/06 + l'occurrence déplacée du 03/06 sans doublon, à la position #2
  const virtsJ1 = generateVirtualRecurrences(
    moveJ1ToJ2.elements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  assert.equal(virtsJ1.length, 0, 'J1 doit rester vide tant que l’occurrence déplacée existe');

  const virtsJ2 = generateVirtualRecurrences(
    moveJ1ToJ2.elements,
    new Date(2026, 5, 5),
    new Date(2026, 5, 5),
    cfg,
    refs
  );
  assert.equal(virtsJ2.length, 1, 'Une seule occurrence virtuelle native sur J2');
  const sortedJ2 = sortElements(
    [...moveJ1ToJ2.elements.filter((e) => e.date_prevue === '2026-06-05'), ...virtsJ2],
    DEFAULT_SORT_CONFIG,
    moveJ1ToJ2.intraDayOrderMap,
    refs
  );
  assert.equal(sortedJ2[0].id_element, 40);
  assert.equal(sortedJ2[1].id_element, movedEl.id_element, 'Position choisie dans J2 immédiatement respectée');

  // Persistance durable de J2 et de sa position après sauvegarde/rechargement ZIP & OfflineDB
  const j2Params: Parametres = {
    liste_nom: 'Agenda J1->J2',
    liste_fichier: 'Agenda_J1_J2.zip',
    interface_mode: 'étendu',
    langue: 'fr',
    suppression_jours: 7,
    notifications_actives: true,
    notifications_muette: false,
    '1er_jour_semaine': 'Lundi',
    sauvegarde_auto_delai_minutes: 5,
    theme: 'clair',
    intra_day_order_map: moveJ1ToJ2.intraDayOrderMap,
  };
  const j2People: Personne[] = [{ id_personne: 1, type_acteur: 2, nom: 'Durand', prenom: 'Paul', role: 'Responsable' }];
  const reloadedJ2Local = await OfflineDB.saveActiveAgenda(
    'ag_j1_j2',
    { parametres: j2Params, personnes: j2People, elements: moveJ1ToJ2.elements, refTables: refs },
    { immediate: true, debounce: false, setActive: true }
  );
  assert.equal(reloadedJ2Local.parametres.intra_day_order_map?.[`real:${movedEl.id_element}`], 2);
  const zipJ2Export = await ZipLocalSync.exportGlobalAgendasZip({
    dateIso: '2026-06-05',
    skipBrowserDownload: true,
    agendas: [
      {
        agendaId: 'ag_j1_j2',
        nom: 'Agenda J1->J2',
        parametres: j2Params,
        personnes: j2People,
        elements: moveJ1ToJ2.elements,
        refTables: refs,
      },
    ],
  });
  const zipJ2Inspected = await ZipLocalSync.inspectGlobalAgendasZip(
    await zipJ2Export.blob.arrayBuffer(),
    zipJ2Export.filename
  );
  const zipRestoredElements = ZipLocalSync.normalizeIncomingElements(zipJ2Inspected.agendas[0].elementsRows);
  const zipRestoredParams = ZipLocalSync.normalizeIncomingParametres(
    zipJ2Inspected.agendas[0].parametresRows[0],
    'Agenda J1->J2',
    { ...j2Params, intra_day_order_map: {} }
  );
  const virtsJ1Reloaded = generateVirtualRecurrences(
    zipRestoredElements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  assert.equal(virtsJ1Reloaded.length, 0, 'J1 reste vide après rechargement complet');
  const virtsJ2Reloaded = generateVirtualRecurrences(
    zipRestoredElements,
    new Date(2026, 5, 5),
    new Date(2026, 5, 5),
    cfg,
    refs
  );
  const sortedJ2Reloaded = sortElements(
    [...zipRestoredElements.filter((e) => e.date_prevue === '2026-06-05'), ...virtsJ2Reloaded],
    DEFAULT_SORT_CONFIG,
    zipRestoredParams.intra_day_order_map,
    refs
  );
  assert.equal(sortedJ2Reloaded[0].id_element, 40);
  assert.equal(
    sortedJ2Reloaded[1].id_element,
    movedEl.id_element,
    'Position exacte dans J2 conservée après rechargement'
  );

  // Complétion de l'occurrence déplacée sur J2 -> l'exception sur J1 demeure définitivement active
  const completedJ2 = toggleElementCompleteWithRecurrence(
    zipRestoredElements,
    movedEl.id_element,
    cfg,
    refs,
    zipRestoredParams.intra_day_order_map
  );
  assert.equal(completedJ2.ok, true);
  assert.equal(completedJ2.nextDate, null, 'L’exception ponctuelle terminée ne crée pas de nouvelle série');
  const cacheAfterComplete = new IncrementalAgendaProjectionCache();
  const virtsJ1AfterComplete = cacheAfterComplete.getVirtualRecurrences(
    completedJ2.elements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  assert.equal(
    virtsJ1AfterComplete.length,
    0,
    'J1 reste définitivement vide après complétion de l’occurrence déplacée sur J2'
  );
});

test('Lot 1 (1.2 - Suppression définitive & série supprimée) : annulation immédiate de l’exception sur J1 et restitution de l’occurrence', () => {
  const refs = createDefaultReferenceTables();
  const cfg: BusinessDaysConfig = { nonWorkingDays: [] };
  const parentSeries: AgendaElement = {
    id_element: 10,
    titre_element: 'Sauvegarde serveur',
    date_prevue: '2026-06-01',
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut: 'Active',
    statutId: 'stat_active',
    selection: false,
    duree_prevue: 15,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: true,
    recurrence_unit: 'jour',
    recurrence_frequency: 1,
    recurrence_interval: 1,
  };
  const extraPunctual: AgendaElement = {
    id_element: 11,
    titre_element: 'Note annexe',
    date_prevue: '2026-06-05',
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut: 'Active',
    statutId: 'stat_active',
    selection: false,
    duree_prevue: 10,
    duree_reelle: 0,
    id_responsable: 1,
    recursif: false,
    recurrence_unit: 'aucune',
  };

  const cache = new IncrementalAgendaProjectionCache();
  const virts0 = cache.getVirtualRecurrences(
    [parentSeries, extraPunctual],
    new Date(2026, 5, 1),
    new Date(2026, 5, 7),
    cfg,
    refs
  );
  const occJ1 = virts0.find((v) => v.date_prevue === '2026-06-03')!;

  // Déplacement J1 -> J2 avec enregistrement explicite dans parent.recurrence_exceptions également
  const movedStep = applyAgendaOccurrenceOrElementDrop({
    elements: [parentSeries, extraPunctual],
    visibleElements: [parentSeries, extraPunctual, ...virts0],
    draggedKey: getElementIntraDayKey(occJ1),
    targetDate: '2026-06-05',
    existingIntraDayMap: {},
    config: cfg,
    refTables: refs,
  });
  const movedId = movedStep.createdException!.id_element;
  const withExplicitParentTable = movedStep.elements.map((el) =>
    el.id_element === 10
      ? {
          ...el,
          recurrence_exceptions: [{ origin_date: '2026-06-03', moved_element_id: movedId }],
        }
      : el
  );

  assert.equal(
    cache.getVirtualRecurrences(withExplicitParentTable, new Date(2026, 5, 3), new Date(2026, 5, 3), cfg, refs).length,
    0
  );

  // 1) Suppression définitive unitaire -> annulation immédiate de l'exception sur J1 et réapparition sur J1
  const singleDel = deleteElementsFromList(withExplicitParentTable, [movedId], 'permanent', refs);
  assert.equal(singleDel.ok, true);
  assert.equal(singleDel.restoredRecurrenceExceptions?.length, 1);
  assert.deepEqual(singleDel.restoredRecurrenceExceptions?.[0], {
    parentId: 10,
    originDate: '2026-06-03',
    occurrenceIndex: 1,
  });
  const updatedParent = singleDel.elements.find((e) => e.id_element === 10)!;
  assert.equal(updatedParent.recurrence_exceptions, undefined, 'Table recurrence_exceptions nettoyée');

  cache.clear();
  const restoredJ1 = cache.getVirtualRecurrences(
    singleDel.elements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  assert.equal(restoredJ1.length, 1, 'L’occurrence réapparaît immédiatement sur J1 après suppression définitive');
  assert.equal(restoredJ1[0].date_prevue, '2026-06-03');

  // 2) Suppression définitive par lot (multi-sélection) après J1 -> J2 -> J3
  const movedToJ3 = applyAgendaOccurrenceOrElementDrop({
    elements: withExplicitParentTable,
    visibleElements: withExplicitParentTable,
    draggedKey: `real:${movedId}`,
    targetDate: '2026-06-07',
    existingIntraDayMap: movedStep.intraDayOrderMap,
    config: cfg,
    refTables: refs,
  });
  const bulkDel = deleteElementsFromList(movedToJ3.elements, [movedId, 11], 'permanent', refs);
  assert.equal(bulkDel.ok, true);
  cache.clear();
  const restoredAfterJ3Bulk = cache.getVirtualRecurrences(
    bulkDel.elements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  assert.equal(
    restoredAfterJ3Bulk.length,
    1,
    'Suppression par lot depuis J3 lève bien l’exception d’origine sur J1'
  );

  // 3) Cas limite : l'élément maître #10 a été supprimé entre-temps -> suppression propre sans crash ni fantôme
  const withoutMaster = deleteElementsFromList(movedToJ3.elements, [10], 'permanent', refs);
  assert.equal(withoutMaster.ok, true);
  const delOrphanMoved = deleteElementsFromList(withoutMaster.elements, [movedId], 'permanent', refs);
  assert.equal(delOrphanMoved.ok, true);
  assert.equal(delOrphanMoved.elements.some((e) => e.id_element === movedId), false);
  assert.equal(
    generateVirtualRecurrences(delOrphanMoved.elements, new Date(2026, 5, 1), new Date(2026, 5, 7), cfg, refs).length,
    0,
    'Aucune recréation fantôme si la série parente a été supprimée'
  );
});

test('Lot 1 (1.2 - Déplacements successifs J1 -> J2 -> J3 et retour J1 -> J2 -> J1) : unicité de l’exception et réconciliation sans doublon', () => {
  const refs = createDefaultReferenceTables();
  const cfg: BusinessDaysConfig = { nonWorkingDays: [] };
  const initialElements: AgendaElement[] = [
    {
      id_element: 10,
      titre_element: 'Revue qualité quotidienne',
      date_prevue: '2026-06-01',
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 25,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: true,
      recurrence_unit: 'jour',
      recurrence_frequency: 1,
      recurrence_interval: 1,
    },
    {
      id_element: 20,
      titre_element: 'Atelier client sur J1',
      date_prevue: '2026-06-03',
      priorite: 'Haute',
      prioriteId: 'prio_haute',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 60,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
      recurrence_unit: 'aucune',
      ordre: 2,
    },
    {
      id_element: 50,
      titre_element: 'Jalon sur J2',
      date_prevue: '2026-06-04',
      priorite: 'Normale',
      prioriteId: 'prio_normale',
      statut: 'Active',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
      recursif: false,
      recurrence_unit: 'aucune',
      ordre: 1,
    },
  ];

  const virtsInit = generateVirtualRecurrences(
    initialElements,
    new Date(2026, 5, 1),
    new Date(2026, 5, 8),
    cfg,
    refs
  );
  const occJ1 = virtsInit.find((v) => v.date_prevue === '2026-06-03')!;

  // Étape 1 : J1 (2026-06-03) -> J2 (2026-06-04) avant #50
  const stepJ1ToJ2 = applyAgendaOccurrenceOrElementDrop({
    elements: initialElements,
    visibleElements: [...initialElements, ...virtsInit],
    draggedKey: getElementIntraDayKey(occJ1),
    targetKey: 'real:50',
    position: 'before',
    adoptTargetDate: true,
    existingIntraDayMap: {},
    config: cfg,
    refTables: refs,
  });
  const movedId = stepJ1ToJ2.createdException!.id_element;
  assert.ok(stepJ1ToJ2.intraDayOrderMap[`real:${movedId}`] !== undefined);

  // Étape 2 : J2 (2026-06-04) -> J3 (2026-06-06)
  const virtsAfterJ2 = generateVirtualRecurrences(
    stepJ1ToJ2.elements,
    new Date(2026, 5, 1),
    new Date(2026, 5, 8),
    cfg,
    refs
  );
  const stepJ2ToJ3 = applyAgendaOccurrenceOrElementDrop({
    elements: stepJ1ToJ2.elements,
    visibleElements: [...stepJ1ToJ2.elements, ...virtsAfterJ2],
    draggedKey: `real:${movedId}`,
    targetDate: '2026-06-06',
    existingIntraDayMap: stepJ1ToJ2.intraDayOrderMap,
    config: cfg,
    refTables: refs,
  });

  const exceptionsAfterJ3 = stepJ2ToJ3.elements.filter((e) => getRecurrenceExceptionParentId(e) === 10);
  assert.equal(exceptionsAfterJ3.length, 1, 'Une seule et unique exception conservée après J1 -> J2 -> J3');
  assert.equal(
    getRecurrenceExceptionOriginDate(exceptionsAfterJ3[0]),
    '2026-06-03',
    'La date d’origine J1 (2026-06-03) est intégralement préservée'
  );
  assert.equal(exceptionsAfterJ3[0].date_prevue, '2026-06-06');
  assert.equal(
    stepJ2ToJ3.intraDayOrderMap[`real:${movedId}`],
    undefined,
    'Ordre intra-journée obsolète de J2 nettoyé lors du départ vers J3'
  );

  // J1 reste vide, J2 conserve uniquement sa propre occurrence normale du 2026-06-04 (aucune exception fantôme sur J2)
  assert.equal(
    generateVirtualRecurrences(stepJ2ToJ3.elements, new Date(2026, 5, 3), new Date(2026, 5, 3), cfg, refs).length,
    0
  );
  assert.equal(
    generateVirtualRecurrences(stepJ2ToJ3.elements, new Date(2026, 5, 4), new Date(2026, 5, 4), cfg, refs).length,
    1
  );

  // Étape 3A : Retour sur la date d'origine J1 (J3 -> J1) d'une occurrence non modifiée, déposée AVANT #20
  const virtsBeforeReturn = generateVirtualRecurrences(
    stepJ2ToJ3.elements,
    new Date(2026, 5, 1),
    new Date(2026, 5, 8),
    cfg,
    refs
  );
  const returnToJ1 = applyAgendaOccurrenceOrElementDrop({
    elements: stepJ2ToJ3.elements,
    visibleElements: [...stepJ2ToJ3.elements, ...virtsBeforeReturn],
    draggedKey: `real:${movedId}`,
    targetKey: 'real:20',
    position: 'before',
    adoptTargetDate: true,
    existingIntraDayMap: stepJ2ToJ3.intraDayOrderMap,
    config: cfg,
    refTables: refs,
  });

  assert.equal(returnToJ1.changed, true);
  assert.equal(returnToJ1.reabsorbedToVirtual, true, 'L’occurrence non modifiée est réabsorbée dans la série sur J1');
  assert.equal(returnToJ1.deletedExceptionId, movedId);
  assert.equal(
    returnToJ1.elements.some((e) => getRecurrenceExceptionParentId(e) === 10),
    false,
    'Zéro exception résiduelle après retour à J1'
  );

  const virtsOnJ1AfterReturn = generateVirtualRecurrences(
    returnToJ1.elements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  assert.equal(virtsOnJ1AfterReturn.length, 1, 'Zéro doublon sur J1 après réconciliation');
  const sortedJ1AfterReturn = sortElements(
    [...returnToJ1.elements.filter((e) => e.date_prevue === '2026-06-03'), ...virtsOnJ1AfterReturn],
    DEFAULT_SORT_CONFIG,
    returnToJ1.intraDayOrderMap,
    refs
  );
  assert.deepEqual(
    sortedJ1AfterReturn.map((e) => getElementIntraDayKey(e)),
    ['virt:10:2026-06-03', 'real:20'],
    'La position choisie dans J1 (avant #20) est fidèlement conservée'
  );

  // Étape 3B : Retour sur J1 (J2 -> J1) d'une occurrence MODIFIÉE (titre personnalisé) -> zéro doublon et position conservée
  const modifiedOnJ2 = stepJ1ToJ2.elements.map((el) =>
    el.id_element === movedId ? { ...el, titre_element: 'Revue qualité exceptionnelle J1' } : el
  );
  const returnModifiedToJ1 = applyAgendaOccurrenceOrElementDrop({
    elements: modifiedOnJ2,
    visibleElements: modifiedOnJ2,
    draggedKey: `real:${movedId}`,
    targetKey: 'real:20',
    position: 'after',
    adoptTargetDate: true,
    existingIntraDayMap: stepJ1ToJ2.intraDayOrderMap,
    config: cfg,
    refTables: refs,
  });
  assert.equal(returnModifiedToJ1.reabsorbedToVirtual, false, 'L’occurrence modifiée conserve ses changements');
  const virtsOnJ1WithModified = generateVirtualRecurrences(
    returnModifiedToJ1.elements,
    new Date(2026, 5, 3),
    new Date(2026, 5, 3),
    cfg,
    refs
  );
  assert.equal(virtsOnJ1WithModified.length, 0, 'Zéro doublon virtuel face à l’exception modifiée revenue sur J1');
  const sortedJ1Modified = sortElements(
    [...returnModifiedToJ1.elements.filter((e) => e.date_prevue === '2026-06-03'), ...virtsOnJ1WithModified],
    DEFAULT_SORT_CONFIG,
    returnModifiedToJ1.intraDayOrderMap,
    refs
  );
  assert.deepEqual(sortedJ1Modified.map((e) => e.id_element), [20, movedId]);
});

test('Lot 1 (Rétrocompatibilité alias recurrence_source_parent_id & recurrence_origin_date) : import et normalisation sans perte', () => {
  const refs = createDefaultReferenceTables();
  const cfg: BusinessDaysConfig = { nonWorkingDays: [] };
  const legacyImported = integrateElementsLogic(
    [],
    [
      {
        id_element: 100,
        titre_element: 'Série hebdo',
        date_prevue: '2026-06-01',
        statut: 'Active',
        priorite: 'Normale',
        recursif: true,
        recurrence_unit: 'semaine',
        recurrence_frequency: 1,
        recurrence_interval: 1,
      },
      {
        id_element: 101,
        titre_element: 'Série hebdo (déplacée)',
        date_prevue: '2026-06-09',
        statut: 'Active',
        priorite: 'Normale',
        recursif: false,
        recurrence_unit: 'aucune',
        recurrence_source_parent_id: 100,
        recurrence_origin_date: '2026-06-08',
      },
    ],
    'replace'
  );

  const moved = legacyImported.find((e) => e.id_element === 101)!;
  assert.equal(moved.id_element_parent, 100);
  assert.equal(moved.date_exception_source, '2026-06-08');
  assert.equal(
    generateVirtualRecurrences(legacyImported, new Date(2026, 5, 8), new Date(2026, 5, 8), cfg, refs).length,
    0,
    'L’exception importée via les alias explicites masque bien le 2026-06-08'
  );

  const rec = reconcileMovedRecurringException(legacyImported, 101, '2026-06-10', {
    config: cfg,
    refTables: refs,
  });
  assert.equal(rec.elements.find((e) => e.id_element === 101)?.date_exception_source, '2026-06-08');
});

test('Étape 2/11 : Verrouillage des 7 Statuts système, normalisation Active/Blocage, CRUD États et migration rétrocompatible', () => {
  assert.deepEqual(
    DEFAULT_STATUTS.map((s) => s.nom),
    ['Activé', 'Bloqué', 'En attente', 'Nouveau', 'Reporté', 'Supprimé', 'Terminé']
  );
  assert.equal(getEffectiveStatusSystemCode({ statut: 'Bloqué' }), 'blocage');

  // normalizeRefTableItems('statuts') : normalise Active/Blocage sans doublon, injecte les manquants et filtre tout statut libre
  const normalizedStats = normalizeRefTableItems(
    [
      { id: 'stat_active', nom: 'Active', couleur: '#1d4ed8', systemCode: 'active' },
      { id: 'stat_active_dup', nom: 'Activé', couleur: '#999999' },
      { id: 'stat_blocage', nom: 'Blocage', couleur: '#dc2626', systemCode: 'blocage' },
      { id: 'stat_colis_expedie', nom: 'Colis expédié', couleur: '#0ea5e9' },
    ],
    'statuts'
  );
  assert.equal(normalizedStats.length, 7);
  assert.equal(normalizedStats.find((s) => s.id === 'stat_active')?.nom, 'Activé');
  assert.equal(normalizedStats.find((s) => s.id === 'stat_active')?.couleur, '#1d4ed8');
  assert.equal(normalizedStats.find((s) => s.id === 'stat_blocage')?.nom, 'Bloqué');
  assert.equal(normalizedStats.find((s) => s.id === 'stat_blocage')?.couleur, '#dc2626');
  assert.equal(normalizedStats.some((s) => s.id === 'stat_colis_expedie'), false);

  // normalizeEtatRefTableItems : autorise liste vide [] (modèle Vierge) sans injection système
  assert.deepEqual(normalizeEtatRefTableItems([]), []);
  assert.deepEqual(normalizeRefTableItems([], 'etats'), []);

  // Cas limite 1 : ancien JSON avec Active & Blocage uniquement -> module États reste désactivé
  const legacyOnlySystem = migrateLegacyAgendaStatusesAndModules(
    {
      statuts: [
        { id: 'stat_active', nom: 'Active', couleur: '#3b82f6' },
        { id: 'stat_blocage', nom: 'Blocage', couleur: '#ef4444' },
      ],
    },
    [
      { ...mockElements[0], id_element: 1, statut: 'Active', statutId: 'stat_active' },
      { ...mockElements[1], id_element: 2, statut: 'Blocage', statutId: 'stat_blocage' },
      { ...mockElements[2], id_element: 3, statut: 'Terminé', statutId: 'stat_termine' },
      { ...mockElements[3], id_element: 4, statut: 'Supprimé', statutId: 'stat_supprime' },
    ],
    { liste_nom: 'Ancien', theme: 'sombre' }
  );
  assert.deepEqual(legacyOnlySystem.parametres.enabled_modules, []);
  assert.equal(legacyOnlySystem.refTables.etats, undefined);
  assert.equal(legacyOnlySystem.migratedCustomEtats, false);
  assert.equal(legacyOnlySystem.elements[0].statut, 'Activé');
  assert.equal(legacyOnlySystem.elements[1].statut, 'Bloqué');
  assert.equal(legacyOnlySystem.elements[2].statut, 'Terminé');
  assert.equal(legacyOnlySystem.elements[3].statut, 'Supprimé');

  // Cas limite 2 : ancien JSON avec libellé personnalisé -> active etats_personnalises et migre vers etats
  const legacyWithCustom = migrateLegacyAgendaStatusesAndModules(
    {
      statuts: [
        { id: 'stat_active', nom: 'Active', couleur: '#3b82f6' },
        { id: 'stat_colis_expedie', nom: 'Colis expédié', couleur: '#0ea5e9' },
      ],
    },
    [
      { ...mockElements[0], id_element: 10, statut: 'Colis expédié', statutId: 'stat_colis_expedie' },
      { ...mockElements[1], id_element: 11, statut: 'Terminé', statutId: 'stat_termine' },
    ],
    { liste_nom: 'Boutique', theme: 'clair' }
  );
  assert.deepEqual(legacyWithCustom.parametres.enabled_modules, ['etats_personnalises']);
  assert.equal(legacyWithCustom.migratedCustomEtats, true);
  assert.equal(legacyWithCustom.refTables.etats?.length, 1);
  assert.equal(legacyWithCustom.refTables.etats?.[0].nom, 'Colis expédié');
  assert.equal(legacyWithCustom.refTables.etats?.[0].couleur, '#0ea5e9');
  assert.equal(legacyWithCustom.elements[0].etat, 'Colis expédié');
  assert.equal(legacyWithCustom.elements[0].etatId, 'stat_colis_expedie');
  assert.equal(legacyWithCustom.elements[0].statut, 'Activé');
  assert.equal(legacyWithCustom.elements[0].statutId, 'stat_active');
  assert.equal(legacyWithCustom.elements[1].statut, 'Terminé');

  // Choix utilisateur explicite enabled_modules: [] respecté même si des résidus existent
  const explicitDisabled = migrateLegacyAgendaStatusesAndModules(
    { etats: [{ id: 'etat_a', nom: 'À vérifier', couleur: '#2563eb' }] },
    [{ ...mockElements[0], id_element: 20, statut: 'Activé', etat: 'À vérifier', etatId: 'etat_a' }],
    { liste_nom: 'Simple', theme: 'sombre', enabled_modules: [] }
  );
  assert.equal(explicitDisabled.refTables.etats, undefined);
  assert.equal(explicitDisabled.elements[0].etat, undefined);
  assert.equal(explicitDisabled.elements[0].etatId, undefined);

  // ensureReferenceTablesForElements sans module actif ne crée aucun état fictif
  const withoutModule = ensureReferenceTablesForElements(undefined, [
    { ...mockElements[0], id_element: 30, statut: 'Terminé', statutId: 'stat_termine' },
  ]);
  assert.equal(withoutModule.refTables.etats, undefined);
  assert.equal(withoutModule.elements[0].statut, 'Terminé');

  // Verrouillage strict sur statuts : suppression impossible, renommage impossible, ajout d'un 8e impossible, couleur OK
  const refs = createDefaultReferenceTables();
  const delLocked = deleteReferenceTableItemWithReassignment(refs, [], 'statuts', 'stat_active');
  assert.equal(delLocked.ok, false);
  assert.equal(delLocked.reason, 'system-status-locked');

  assert.throws(() =>
    updateReferenceTableItemAndSyncElements(refs, [], 'statuts', {
      id: 'stat_active',
      nom: 'Statut Piraté',
      couleur: '#123456',
    })
  );
  assert.throws(() =>
    updateReferenceTableItemAndSyncElements(refs, [], 'statuts', {
      nom: 'Huitième Statut',
      couleur: '#123456',
    })
  );
  const recoloredStat = updateReferenceTableItemAndSyncElements(refs, [], 'statuts', {
    id: 'stat_blocage',
    nom: 'Bloqué',
    couleur: '#991b1b',
  });
  assert.equal(recoloredStat.item.nom, 'Bloqué');
  assert.equal(recoloredStat.item.couleur, '#991b1b');

  // CRUD complet sur 'etats' y compris suppression jusqu'à [] avec réattribution à null
  const refsWithEtats = { ...refs, etats: [] };
  const addedEtat = updateReferenceTableItemAndSyncElements(refsWithEtats, [], 'etats' as never, {
    nom: 'Neuf',
    couleur: '#15803d',
  });
  assert.equal(addedEtat.refTables.etats?.length, 1);
  const elWithEtat: AgendaElement[] = [
    { ...mockElements[0], id_element: 99, statut: 'Activé', etat: 'Neuf', etatId: addedEtat.item.id },
  ];
  const renamedEtat = updateReferenceTableItemAndSyncElements(
    addedEtat.refTables,
    elWithEtat,
    'etats' as never,
    { id: addedEtat.item.id, nom: 'Très bon état', couleur: '#0e7490' }
  );
  assert.equal(renamedEtat.updatedElementCount, 1);
  assert.equal(renamedEtat.elements[0].etat, 'Très bon état');
  const deletedEtat = deleteReferenceTableItemWithReassignment(
    renamedEtat.refTables,
    renamedEtat.elements,
    'etats' as never,
    addedEtat.item.id,
    null
  );
  assert.equal(deletedEtat.ok, true);
  assert.deepEqual(deletedEtat.refTables.etats, []);
  assert.equal(deletedEtat.elements[0].etatId, null);
  assert.equal(deletedEtat.elements[0].etat, undefined);
});

test('toggleElementCompleteWithRecurrence preserves active status before check, etat/etatId, virtual display and logic.ts exports', async () => {
  const logic = await import('../logic');
  const refs = createDefaultReferenceTables();

  // 1. Élément récurrent En attente + état Expédié -> coché -> terminé passe à Terminé, suivante naît En attente + Expédié
  const waitingRec: AgendaElement = {
    id_element: 201,
    titre_element: 'Suivi colis récurrent',
    date_prevue: '2026-12-01',
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut: 'En attente',
    statutId: 'stat_en_attente',
    etat: 'Expédié',
    etatId: 'etat_expedie',
    recurrence_unit: 'semaine',
    recursif: true,
    selection: false,
    duree_prevue: 15,
    duree_reelle: 10,
    id_responsable: 1,
  };
  const virtuals = generateVirtualRecurrences(
    [waitingRec],
    new Date(2026, 11, 1),
    new Date(2026, 11, 20),
    undefined,
    refs
  );
  assert.ok(virtuals.length >= 1);
  assert.equal(virtuals[0].statut, 'En attente');
  assert.equal(virtuals[0].statutId, 'stat_en_attente');
  assert.equal(virtuals[0].etat, 'Expédié');
  assert.equal(virtuals[0].etatId, 'etat_expedie');

  const resWaiting = toggleElementCompleteWithRecurrence([waitingRec], 201, undefined, refs);
  assert.equal(resWaiting.ok, true);
  assert.equal(resWaiting.reactivated, false);
  const doneWaiting = resWaiting.elements.find((e) => e.id_element === 201)!;
  const nextWaiting = resWaiting.elements.find((e) => e.id_element === 202)!;
  assert.equal(doneWaiting.statut, 'Terminé');
  assert.equal(doneWaiting.statutId, 'stat_termine');
  assert.equal(doneWaiting.etat, 'Expédié');
  assert.equal(nextWaiting.statut, 'En attente');
  assert.equal(nextWaiting.statutId, 'stat_en_attente');
  assert.equal(nextWaiting.etat, 'Expédié');
  assert.equal(nextWaiting.etatId, 'etat_expedie');

  // 2. Élément récurrent Nouveau (micro) & Blocage (hérité) -> nouvelle occurrence garde Nouveau / Bloqué
  const nouveauRec: AgendaElement = { ...waitingRec, id_element: 205, statut: 'Nouveau', statutId: 'stat_nouveau' };
  const resNouveau = toggleElementCompleteWithRecurrence([nouveauRec], 205, undefined, refs);
  const nextNouveau = resNouveau.elements.find((e) => e.id_element === 206)!;
  assert.equal(nextNouveau.statut, 'Nouveau');
  assert.equal(nextNouveau.statutId, 'stat_nouveau');

  const legacyBlocageRec: AgendaElement = { ...waitingRec, id_element: 210, statut: 'Blocage', statutId: 'stat_blocage' };
  const resBlocage = toggleElementCompleteWithRecurrence([legacyBlocageRec], 210);
  const nextBlocage = resBlocage.elements.find((e) => e.id_element === 211)!;
  assert.equal(nextBlocage.statut, 'Bloqué');
  assert.equal(nextBlocage.statutId, 'stat_blocage');

  // 3. Décochage d'un élément créé directement à Terminé ou Supprimé -> repasse à Activé (stat_active)
  const createdDone: AgendaElement = { ...waitingRec, id_element: 220, statut: 'Terminé', statutId: 'stat_termine' };
  const resUncheckDone = toggleElementCompleteWithRecurrence([createdDone], 220, undefined, refs);
  assert.equal(resUncheckDone.reactivated, true);
  assert.equal(resUncheckDone.elements[0].statut, 'Activé');
  assert.equal(resUncheckDone.elements[0].statutId, 'stat_active');

  const createdDeleted: AgendaElement = { ...waitingRec, id_element: 221, statut: 'Supprimé', statutId: 'stat_supprime', isTrash: true };
  const resUncheckDel = toggleElementCompleteWithRecurrence([createdDeleted], 221, undefined, refs);
  assert.equal(resUncheckDel.reactivated, true);
  assert.equal(resUncheckDel.elements[0].statut, 'Activé');
  assert.equal(resUncheckDel.elements[0].statutId, 'stat_active');
  assert.equal(resUncheckDel.elements[0].isTrash, undefined);

  // 4. Catalogue menu-modules et exports façade logic.ts
  const idxParam = logic.ALL_UNLOCKED_MAIN_MENU_ITEM_IDS.indexOf('menu-parametres');
  assert.equal(logic.ALL_UNLOCKED_MAIN_MENU_ITEM_IDS[idxParam + 1], 'menu-modules');
  const modEntry = logic.MAIN_MENU_FAVORITE_CATALOG.find((e) => e.id === 'menu-modules');
  assert.deepEqual(modEntry, {
    id: 'menu-modules',
    icon: '🧩',
    label: 'Sélection de modules',
    sectionLabel: 'Configuration & Outils',
  });
  assert.ok(Array.isArray(logic.ARCHETYPE_MODULES_CATALOG) && logic.ARCHETYPE_MODULES_CATALOG.length >= 1);
  assert.equal(logic.ETAT_CYCLE_TEMPLATES.length, 5);
  assert.equal(logic.SYSTEM_LOCKED_STATUS_SPECS.length, 7);
});

test('Étape 4/11 : toggleElementCompleteWithRecurrence conserve les 5 statuts actifs et etat/etatId sans repli forcé sur Terminé/Supprimé', () => {
  const refs = {
    ...createDefaultReferenceTables(),
    etats: [{ id: 'etat_prep', nom: 'En préparation', couleur: '#0ea5e9', ordre: 1 }],
  };
  const activeStatuses: Array<{ input: AgendaElement['statut']; expected: AgendaElement['statut']; id: string }> = [
    { input: 'Nouveau', expected: 'Nouveau', id: 'stat_nouveau' },
    { input: 'En attente', expected: 'En attente', id: 'stat_en_attente' },
    { input: 'Bloqué', expected: 'Bloqué', id: 'stat_blocage' },
    { input: 'Reporté', expected: 'Reporté', id: 'stat_reporte' },
    { input: 'Activé', expected: 'Activé', id: 'stat_active' },
    { input: 'Active', expected: 'Activé', id: 'stat_active' },
    { input: 'Blocage', expected: 'Bloqué', id: 'stat_blocage' },
  ];

  for (let i = 0; i < activeStatuses.length; i++) {
    const spec = activeStatuses[i];
    const baseId = 300 + i * 10;
    const recItem: AgendaElement = {
      ...mockElements[0],
      id_element: baseId,
      titre_element: `Récurrent ${spec.input}`,
      date_prevue: '2026-12-01',
      statut: spec.input,
      statutId: spec.id,
      etat: 'En préparation',
      etatId: 'etat_prep',
      recursif: true,
      recurrence_unit: 'jour',
      recurrence_frequency: 1,
      recurrence_interval: 1,
    };
    const res = toggleElementCompleteWithRecurrence([recItem], baseId, undefined, refs);
    assert.equal(res.ok, true);
    assert.equal(res.reactivated, false);
    const completed = res.elements.find((e) => e.id_element === baseId)!;
    const spawned = res.elements.find((e) => e.id_element === baseId + 1)!;
    assert.equal(completed.statut, 'Terminé');
    assert.equal(completed.statutId, 'stat_termine');
    assert.equal(completed.etat, 'En préparation');
    assert.equal(completed.etatId, 'etat_prep');
    assert.equal(spawned.statut, spec.expected);
    assert.equal(spawned.statutId, spec.id);
    assert.equal(spawned.etat, 'En préparation');
    assert.equal(spawned.etatId, 'etat_prep');
  }

  // Création directe à Terminé ou Supprimé : aucun repli forcé vers Activé à l'import, à la normalisation ou lors du cochage d'un tiers
  const directTerminal = integrateElementsLogic(
    [],
    [
      { id_element: 401, titre_element: 'Créé terminé', date_prevue: '2026-12-01', statut: 'Terminé', statutId: 'stat_termine', etat: 'En préparation', etatId: 'etat_prep' },
      { id_element: 402, titre_element: 'Créé supprimé', date_prevue: '2026-12-01', statut: 'Supprimé', statutId: 'stat_supprime', isTrash: true },
      { id_element: 403, titre_element: 'Actif voisin', date_prevue: '2026-12-01', statut: 'Reporté', statutId: 'stat_reporte', recursif: true, recurrence_unit: 'semaine' },
    ],
    'replace'
  );
  assert.equal(directTerminal.find((e) => e.id_element === 401)?.statut, 'Terminé');
  assert.equal(directTerminal.find((e) => e.id_element === 402)?.statut, 'Supprimé');
  const ensured = ensureReferenceTablesForElements(refs, directTerminal);
  assert.equal(ensured.elements.find((e) => e.id_element === 401)?.statut, 'Terminé');
  assert.equal(ensured.elements.find((e) => e.id_element === 402)?.statut, 'Supprimé');
  const migrated = migrateLegacyAgendaStatusesAndModules(refs, directTerminal, { liste_nom: 'Test', theme: 'sombre', enabled_modules: ['etats_personnalises'] });
  assert.equal(migrated.elements.find((e) => e.id_element === 401)?.statut, 'Terminé');
  assert.equal(migrated.elements.find((e) => e.id_element === 402)?.statut, 'Supprimé');
  const toggledNeighbor = toggleElementCompleteWithRecurrence(migrated.elements, 403, undefined, migrated.refTables);
  assert.equal(toggledNeighbor.elements.find((e) => e.id_element === 401)?.statut, 'Terminé');
  assert.equal(toggledNeighbor.elements.find((e) => e.id_element === 402)?.statut, 'Supprimé');
});
