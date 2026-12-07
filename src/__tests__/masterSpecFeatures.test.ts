import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_VERSION,
  DEFAULT_DND_NESTING_ENABLED,
  SPREADSHEET_IGNORE_COLUMN_VALUE,
  UTF8_BOM,
  autoDetectAdvancedColumnMapping,
  buildColumnsAndRowObjectsFromMatrix,
  buildReadableSpreadsheetExportTable,
  buildTimestampedBackupArchiveFilename,
  compareElementsByPeriodicityUnitAndFrequency,
  computeBulkDateUpdates,
  computeDefaultBulkReferenceDate,
  createDefaultReferenceTables,
  decodeSpreadsheetCsvBytes,
  deleteMappingProfile,
  detectDateOrderHintFromSample,
  formatExplicitSpreadsheetPeriodicity,
  formatSignedDaysDeltaFR,
  parseFlexibleSpreadsheetDate,
  parseRawCsvMatrix,
  parseSpreadsheetPeriodicityText,
  renameMappingProfile,
  MAIN_MENU_FAVORITE_CATALOG,
  MAX_CALENDAR_ZOOM,
  MAX_VIEW_ZOOM_PERCENT,
  MIN_CALENDAR_ZOOM,
  MIN_VIEW_ZOOM_PERCENT,
  STEP_VIEW_ZOOM_PERCENT,
  clampZoomPercent,
  normalizeCalendarZoom,
  parseDirectZoomPercentInput,
  serializeReadableSpreadsheetToCsvWithBom,
  sortElements,
  stepGlobalZoomPercent,
  transformAdvancedSpreadsheetImport,
  upsertMappingProfile,
  type AgendaElement,
  type Personne,
} from '../logic';
import { CLAY_ICON_SPECS, clayIconSvg } from '../ui/core/clay3dIcons';
import {
  formatHeaderAuthTooltip,
  resolveStorageLocationDetails,
  updateHeaderSyncBadge,
} from '../pwaManager';
import { appActivityTracker } from '../activityTracker';
import { storageEngine as sharedStorageEngine } from '../standaloneCore';
import {
  StorageEngine,
  getConfiguredOneDriveClientId,
  writeSavedOneDriveClientId,
} from '../storageEngine';
import { executeDirectAgendaSave } from '../ui/core/persistenceAndSyncUi';
import { AppState } from '../ui/core/appStateStore';
import {
  openInlineZoomEditor,
  setGlobalViewZoom,
} from '../ui/views/calendarZoomAndTouchTooltips';

function makeElement(partial: Partial<AgendaElement> & { id_element: number; titre_element: string }): AgendaElement {
  return {
    uid: `el_test_${partial.id_element}`,
    parentId: null,
    ordre: partial.id_element,
    desc: '',
    date_prevue: '',
    duree_prevue: 0,
    duree_reelle: 0,
    selection: false,
    priorite: 'Normale',
    prioriteId: 'prio_normale',
    statut: 'Active',
    statutId: 'stat_active',
    categorieId: null,
    id_responsable: 1,
    id_demandeur: null,
    id_executant: null,
    id_fournisseur: null,
    id_sous_traitant: null,
    id_element_parent: null,
    recursif: false,
    recurrence_unit: 'aucune',
    recurrence_frequency: 1,
    recurrence_interval: 1,
    medias: [],
    notes: '',
    ...partial,
  };
}

test('Version synchronisée du lot Cahier des charges Mes Agendas', () => {
  assert.equal(APP_VERSION, '1.8.0.8');
});

test('Section 3: buildTimestampedBackupArchiveFilename formats individual & global JSON/CSV ZIP names', () => {
  const fixedDate = new Date(2026, 3, 2, 14, 30, 0);
  assert.equal(
    buildTimestampedBackupArchiveFilename({
      format: 'json',
      agendaName: 'Mon Agenda Pro',
      now: fixedDate,
    }),
    'backup_mon_agenda_pro_2026-04-02_14-30.zip'
  );
  assert.equal(
    buildTimestampedBackupArchiveFilename({
      format: 'csv',
      agendaName: 'Mon Agenda Pro',
      now: fixedDate,
    }),
    'backup_mon_agenda_pro_2026-04-02_14-30_csv.zip'
  );
  assert.equal(
    buildTimestampedBackupArchiveFilename({
      isGlobal: true,
      format: 'csv',
      now: fixedDate,
    }),
    'backup_complet_2026-04-02_14-30_csv.zip'
  );
});

test('Section 4: Hierarchy drag-and-drop nesting defaults to locked (false) at startup', () => {
  assert.equal(DEFAULT_DND_NESTING_ENABLED, false);
});

test('Section 5: Bulk date updates support fixed date and relative signed day offsets while preserving undated items in offset mode', () => {
  const items: AgendaElement[] = [
    makeElement({ id_element: 1, titre_element: 'A', date_prevue: '2026-04-12' }),
    makeElement({ id_element: 2, titre_element: 'B', date_prevue: '2026-04-10' }),
    makeElement({ id_element: 3, titre_element: 'Sans date', date_prevue: '' }),
  ];

  const defaultRef = computeDefaultBulkReferenceDate(items, '2026-04-01');
  assert.equal(defaultRef, '2026-04-10');

  assert.equal(formatSignedDaysDeltaFR(5), '+5 jours');
  assert.equal(formatSignedDaysDeltaFR(-1), '-1 jour');
  assert.equal(formatSignedDaysDeltaFR(0), '0 jour');

  // Offset mode: target 2026-04-15 vs ref 2026-04-10 => +5 days; undated item #3 remains untouched
  const offsetRes = computeBulkDateUpdates(items, 'offset', '2026-04-15', '2026-04-10');
  assert.equal(offsetRes.deltaDays, 5);
  assert.equal(offsetRes.skippedUndatedCount, 1);
  assert.deepEqual(offsetRes.updates, [
    { id_element: 1, oldDate: '2026-04-12', newDate: '2026-04-17', changed: true },
    { id_element: 2, oldDate: '2026-04-10', newDate: '2026-04-15', changed: true },
  ]);

  // Negative offset: target 2026-04-07 vs ref 2026-04-10 => -3 days
  const negRes = computeBulkDateUpdates(items, {
    mode: 'offset',
    targetDateIso: '2026-04-07',
    referenceDateIso: '2026-04-10',
  });
  assert.equal(negRes.deltaDays, -3);
  assert.deepEqual(negRes.updates, [
    { id_element: 1, oldDate: '2026-04-12', newDate: '2026-04-09', changed: true },
    { id_element: 2, oldDate: '2026-04-10', newDate: '2026-04-07', changed: true },
  ]);

  // Fixed mode: assigns exact target date to every selected item including undated #3
  const fixedRes = computeBulkDateUpdates(items, 'fixed', '2026-05-01');
  assert.equal(fixedRes.updates.length, 3);
  assert.ok(fixedRes.updates.every((u) => u.newDate === '2026-05-01'));
});

test('Section 6: Standalone single-file HTML generator and menu download command are cleanly removed', async () => {
  const logicMod = await import('../logic');
  assert.equal('formatStandaloneHtmlDocument' in logicMod, false);
  assert.equal(
    MAIN_MENU_FAVORITE_CATALOG.some((entry) => entry.id === 'menu-download-app'),
    false,
    'menu-download-app must no longer appear in MAIN_MENU_FAVORITE_CATALOG'
  );
});

test('Section 8: Multi-level periodicity sort orders Ponctuel < Jour < Semaine < Mois < Année, then descending normalized frequency', () => {
  const ponctuel = makeElement({ id_element: 1, titre_element: 'Ponctuel', recursif: false, recurrence_unit: 'aucune' });
  const jour1 = makeElement({
    id_element: 2,
    titre_element: '1x/jour',
    recursif: true,
    recurrence_unit: 'jour',
    recurrence_frequency: 1,
    recurrence_interval: 1,
  });
  const jour3 = makeElement({
    id_element: 3,
    titre_element: '3x/jour',
    recursif: true,
    recurrence_unit: 'jour',
    recurrence_frequency: 3,
    recurrence_interval: 1,
  });
  const sem3 = makeElement({
    id_element: 4,
    titre_element: '3x/sem',
    recursif: true,
    recurrence_unit: 'semaine',
    recurrence_frequency: 3,
    recurrence_interval: 1,
  });
  const sem2 = makeElement({
    id_element: 5,
    titre_element: '2x/sem',
    recursif: true,
    recurrence_unit: 'semaine',
    recurrence_frequency: 2,
    recurrence_interval: 1,
  });
  const sem1 = makeElement({
    id_element: 6,
    titre_element: '1x/sem',
    recursif: true,
    recurrence_unit: 'semaine',
    recurrence_frequency: 1,
    recurrence_interval: 1,
  });
  const semQuinzaine = makeElement({
    id_element: 7,
    titre_element: '1x/2sem',
    recursif: true,
    recurrence_unit: 'semaine',
    recurrence_frequency: 1,
    recurrence_interval: 2,
  });
  const mois1 = makeElement({
    id_element: 8,
    titre_element: 'Mensuel',
    recursif: true,
    recurrence_unit: 'mois',
    recurrence_frequency: 1,
    recurrence_interval: 1,
  });
  const annee4 = makeElement({
    id_element: 9,
    titre_element: '4x/an',
    recursif: true,
    recurrence_unit: 'annee',
    recurrence_frequency: 4,
    recurrence_interval: 1,
  });

  const shuffled = [annee4, sem1, ponctuel, sem3, mois1, semQuinzaine, jour1, sem2, jour3];
  const ascSorted = sortElements(
    shuffled,
    [{ field: 'periodicite_unite_frequence', direction: 'asc' }],
    undefined,
    createDefaultReferenceTables()
  );
  assert.deepEqual(
    ascSorted.map((e) => e.titre_element),
    ['Ponctuel', '3x/jour', '1x/jour', '3x/sem', '2x/sem', '1x/sem', '1x/2sem', 'Mensuel', '4x/an']
  );

  // Descending direction inverts the hierarchy cleanly
  const descSorted = sortElements(
    shuffled,
    [{ field: 'periodicite_unite_frequence', direction: 'desc' }],
    undefined,
    createDefaultReferenceTables()
  );
  assert.deepEqual(
    descSorted.map((e) => e.titre_element),
    ['4x/an', 'Mensuel', '1x/2sem', '1x/sem', '2x/sem', '3x/sem', '1x/jour', '3x/jour', 'Ponctuel']
  );
  assert.ok(compareElementsByPeriodicityUnitAndFrequency(sem3, sem1) < 0);
});

test('Section 9 (A–E): Advanced spreadsheet engine handles lexical mapping, profiles, rules, batch FK dedup, French periodicity, dates, and UTF-8 BOM CSV', () => {
  // A. Lexical auto-detection & reusable profiles
  const detected = autoDetectAdvancedColumnMapping([
    'Intitulé de l’action',
    'Échéance',
    'Urgence',
    'Étiquettes',
    'Rythme',
    'Colonne Inconnue XYZ',
  ]);
  assert.equal(detected['Intitulé de l’action'], 'titre_element');
  assert.equal(detected['Échéance'], 'date_prevue');
  assert.equal(detected['Urgence'], 'priorite');
  assert.equal(detected['Étiquettes'], 'categories');
  assert.equal(detected['Rythme'], 'periodicite');
  assert.equal(detected['Colonne Inconnue XYZ'], SPREADSHEET_IGNORE_COLUMN_VALUE);

  const up1 = upsertMappingProfile([], {
    name: 'Import Client',
    hasHeaders: true,
    dateOrder: 'dmy',
    columnToFieldMap: detected,
    missingFieldRules: { statut: { mode: 'fixed', fixedValue: 'En revue' } },
  });
  assert.equal(up1.profiles.length, 1);
  const renamed = renameMappingProfile(up1.profiles, up1.saved.id, 'Import Client V2');
  assert.equal(renamed[0].name, 'Import Client V2');
  assert.equal(deleteMappingProfile(renamed, up1.saved.id).length, 0);

  // D. Periodicity parser & explicit formatter
  assert.equal(parseSpreadsheetPeriodicityText('quotidien').unit, 'jour');
  const p2x2m = parseSpreadsheetPeriodicityText('2 x par 2 mois');
  assert.equal(p2x2m.recognized, true);
  assert.equal(p2x2m.unit, 'mois');
  assert.equal(p2x2m.frequency, 2);
  assert.equal(p2x2m.interval, 2);
  assert.equal(formatExplicitSpreadsheetPeriodicity(p2x2m), '2 fois tous les 2 mois');
  assert.equal(parseSpreadsheetPeriodicityText('toutes les lunes bleues').recognized, false);

  // E. Flexible dates (ISO, DMY, MDY, Excel 1900 serial, invalid) & Windows-1252 + multiline CSV
  assert.equal(parseFlexibleSpreadsheetDate('15/04/2026', 'auto_dmy').isoDate, '2026-04-15');
  assert.equal(parseFlexibleSpreadsheetDate('04/05/2026', 'dmy').isoDate, '2026-05-04');
  assert.equal(parseFlexibleSpreadsheetDate('04/05/2026', 'mdy').isoDate, '2026-04-05');
  assert.equal(parseFlexibleSpreadsheetDate(46113).isoDate, '2026-04-01');
  assert.equal(parseFlexibleSpreadsheetDate('31/02/2026').valid, false);

  // Windows-1252 bytes for "Titre;Notes\r\nRéunion;\"Ligne 1\nLigne 2\"\r\n" (é = 0xe9)
  const win1252Bytes = new Uint8Array([
    0x54, 0x69, 0x74, 0x72, 0x65, 0x3b, 0x4e, 0x6f, 0x74, 0x65, 0x73, 0x0d, 0x0a,
    0x52, 0xe9, 0x75, 0x6e, 0x69, 0x6f, 0x6e, 0x3b, 0x22, 0x4c, 0x69, 0x67, 0x6e,
    0x65, 0x20, 0x31, 0x0a, 0x4c, 0x69, 0x67, 0x6e, 0x65, 0x20, 0x32, 0x22, 0x0d, 0x0a,
  ]);
  const decoded = decodeSpreadsheetCsvBytes(win1252Bytes);
  assert.equal(decoded.encoding, 'windows-1252');
  assert.equal(decoded.delimiter, ';');
  const matrix = parseRawCsvMatrix(decoded.text, decoded.delimiter);
  const builtWithHeaders = buildColumnsAndRowObjectsFromMatrix(matrix.rows, true);
  assert.equal(builtWithHeaders.rows.length, 1);
  assert.equal(builtWithHeaders.rows[0]['Titre'], 'Réunion');
  assert.equal(builtWithHeaders.rows[0]['Notes'], 'Ligne 1\nLigne 2');

  const builtNoHeaders = buildColumnsAndRowObjectsFromMatrix(matrix.rows, false);
  assert.deepEqual(builtNoHeaders.columns, ['Colonne A', 'Colonne B']);
  assert.equal(builtNoHeaders.rows.length, 2);

  // B + C + D + E: Full batch transformation with single FK creation per unique normalized label
  const baseRefs = createDefaultReferenceTables();
  const basePersonnes: Personne[] = [
    {
      id_personne: 1,
      uid: 'pe_1',
      type_acteur: 1,
      prenom: 'Claire',
      nom: 'Martin',
      entreprise: '',
      fonction: '',
      role: 'Responsable',
      departement: '',
      email: '',
      tel_gsm: '',
    },
  ];
  const sampleRows = [
    {
      Code: 'PRJ-01',
      Sujet: 'Audit financier',
      Date: '15/04/2026',
      Cat: 'Finance, Juridique',
      Resp: 'Jean Dupont',
      Freq: '2x/sem',
    },
    {
      Code: 'PRJ-02',
      Sujet: 'Clôture trimestrielle',
      Date: '31/02/2026', // invalid date -> counted without blocking batch
      Cat: 'finance', // same normalized label -> must NOT create a duplicate category!
      Resp: 'jean dupont', // same normalized actor -> must NOT create a duplicate personne!
      Freq: 'cadence mystere',
      Parent: 'PRJ-01 - Audit financier',
    },
  ];

  const hint = detectDateOrderHintFromSample(sampleRows, 'Date');
  assert.equal(hint.suggestedPreference, 'dmy');

  const imported = transformAdvancedSpreadsheetImport({
    rows: sampleRows,
    columnToFieldMap: {
      Code: SPREADSHEET_IGNORE_COLUMN_VALUE,
      Sujet: SPREADSHEET_IGNORE_COLUMN_VALUE,
      Date: 'date_prevue',
      Cat: 'categories',
      Resp: 'personne_assigne',
      Freq: 'periodicite',
      Parent: 'parent_label',
    },
    missingFieldRules: {
      titre_element: { mode: 'concat', concatTemplate: '{Code} - {Sujet}' },
      statut: { mode: 'fixed', fixedValue: 'En validation' },
    },
    existingRefTables: baseRefs,
    existingPersonnes: basePersonnes,
    todayIso: '2026-04-02',
    periodicityOverrides: {
      'cadence mystere': { mode: 'custom', unit: 'mois', frequency: 1, interval: 3 },
    },
    previewRowLimit: 10,
  });

  assert.equal(imported.elements.length, 2);
  assert.equal(imported.elements[0].titre_element, 'PRJ-01 - Audit financier');
  assert.equal(imported.elements[1].parentId, imported.elements[0].id_element);
  assert.equal(imported.dateFormatErrorsCount, 1);
  assert.equal(imported.elements[1].recurrence_unit, 'mois');
  assert.equal(imported.elements[1].recurrence_interval, 3);

  // Verify single FK creation across batch: 2 categories ('Finance', 'Juridique'), 1 statut ('En validation'), 1 personne ('Jean Dupont') = 4 total
  const createdCats = imported.createdForeignKeys.filter((fk) => fk.table === 'categories');
  const createdPers = imported.createdForeignKeys.filter((fk) => fk.table === 'personnes');
  assert.equal(createdCats.length, 2);
  assert.equal(createdPers.length, 1);

  // Readable export converts all internal IDs back to human labels + explicit French periodicity + UTF-8 BOM
  const exportedTable = buildReadableSpreadsheetExportTable({
    elements: imported.elements,
    refTables: imported.refTables,
    personnes: imported.personnes,
  });
  assert.equal(exportedTable.rows[0]['Catégories'], 'Finance, Juridique');
  assert.equal(exportedTable.rows[0]['Assigné à'], 'Jean Dupont');
  assert.equal(exportedTable.rows[0]['Périodicité'], '2 fois par semaine');
  assert.equal(exportedTable.rows[1]['Périodicité'], 'Tous les 3 mois');
  assert.equal(exportedTable.rows[1]['Élément parent'], 'PRJ-01 - Audit financier');

  const csvOut = serializeReadableSpreadsheetToCsvWithBom({
    elements: imported.elements,
    refTables: imported.refTables,
    personnes: imported.personnes,
  });
  assert.ok(csvOut.startsWith(UTF8_BOM));
  assert.ok(csvOut.includes('2 fois par semaine'));
});

test('Cadre d’actions par lot (#selection-action-bar) : maintien strict en position sticky sous l’en-tête lors du défilement en portrait comme en paysage', () => {
  const css03 = fs.readFileSync(
    path.resolve(process.cwd(), 'src/styles/03-list-and-hierarchy.css'),
    'utf8'
  );
  const landscapeMatch = css03.match(/@media\s*\(\s*orientation\s*:\s*landscape\s*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(landscapeMatch, 'Bloc @media (orientation: landscape) attendu dans 03-list-and-hierarchy.css');
  assert.doesNotMatch(
    landscapeMatch[0],
    /selection-action/i,
    'Le cadre #selection-action-bar / .selection-actions-bar ne doit jamais être forcé en position: static en orientation paysage'
  );
  assert.match(
    css03,
    /#selection-action-bar,\s*\.selection-actions-bar\s*\{[\s\S]*?position:\s*sticky\s*!important;[\s\S]*?top:\s*calc\(var\(--app-header-height,\s*52px\)\s*\+\s*4px\)\s*!important;/,
    'Le cadre #selection-action-bar doit rester position: sticky sous --app-header-height'
  );
  assert.match(
    css03,
    /#selection-action-bar::before,\s*\.selection-actions-bar::before\s*\{[\s\S]*?background:\s*var\(--color-bg\);/,
    'Un bandeau supérieur opaque ::before doit masquer proprement le défilement des éléments sous #selection-action-bar'
  );
});

/* ==========================================================================
   LOT 3 — RECHERCHE REGEX DIFFÉRÉE (3.1), OPÉRATEURS BOOLÉENS (3.2)
   ET ISOLATION / RÉINITIALISATION EN ARBORESCENCE WBS (3.3)
   ========================================================================== */

test('Lot 3 (Besoin 3.2) : Évaluateur booléen complet (ET/OU/NON, mots entiers, guillemets, parenthèses imbriquées, priorités, syntaxe défensive, sélecteur de polices et contournement Regex)', async () => {
  const L = await import('../logic');

  // 1. Insensibilité à la casse et non-coupure absolue des mots contenant les syllabes et / ou / non
  const corpusSyllabes = 'Projet routier : annonce importante nonobstant le retour fournisseur';
  assert.equal(L.evaluateTextFilterQuery(corpusSyllabes, 'projet ET routier ET annonce ET nonobstant ET retour'), true);
  assert.equal(L.evaluateTextFilterQuery(corpusSyllabes, 'PROJET et ROUTIER ou ABSENT'), true);
  assert.equal(L.evaluateTextFilterQuery(corpusSyllabes, 'roue'), false);
  assert.equal(L.evaluateTextFilterQuery(corpusSyllabes, 'projet ET NON nonobstant'), false);
  assert.equal(L.evaluateTextFilterQuery(corpusSyllabes, 'projet ET NON inexistant'), true);

  // 2. Expressions exactes entre guillemets droits "..." et littéraux d'opérateurs forcés
  assert.equal(L.evaluateTextFilterQuery('Rédiger le compte rendu hebdomadaire', '"compte rendu"'), true);
  assert.equal(L.evaluateTextFilterQuery('Rédiger le compte global rendu hier', '"compte rendu"'), false);
  assert.equal(L.evaluateTextFilterQuery('Clause A ET B validée', '"ET"'), true);
  assert.equal(L.evaluateTextFilterQuery('Clause A B validée', '"ET"'), false);
  assert.equal(L.evaluateTextFilterQuery('Option OU exclusive', '"OU" ET exclusive'), true);
  assert.equal(L.evaluateTextFilterQuery('Réponse NON définitive', '"NON" ET définitive'), true);

  // 3. Parenthèses imbriquées arbitraires et juxtaposition implicite équivalente à ET
  const q1 = '(Urgent OU Important) ET NON Terminé';
  assert.equal(L.evaluateTextFilterQuery('Dossier Urgent en cours', q1), true);
  assert.equal(L.evaluateTextFilterQuery('Dossier Important en cours', q1), true);
  assert.equal(L.evaluateTextFilterQuery('Dossier Urgent Terminé', q1), false);
  assert.equal(L.evaluateTextFilterQuery('Dossier Mineur en cours', q1), false);

  const q2 = '(("Client A" OU "Client B") ET Facture) ET NON Payé';
  assert.equal(L.evaluateTextFilterQuery('Facture mensuelle — Client A (En attente)', q2), true);
  assert.equal(L.evaluateTextFilterQuery('Facture annuelle — Client B (Relance)', q2), true);
  assert.equal(L.evaluateTextFilterQuery('Facture mensuelle — Client A (Payé)', q2), false);
  assert.equal(L.evaluateTextFilterQuery('Devis mensuel — Client B (En attente)', q2), false);
  assert.equal(L.evaluateTextFilterQuery('Facture mensuelle — Client C (En attente)', q2), false);

  const q2Unquoted = '((Client Nord OU Client Sud) ET Facture) ET NON Payé';
  assert.equal(L.evaluateTextFilterQuery('Facture Client Nord ouverte', q2Unquoted), true);
  assert.equal(L.evaluateTextFilterQuery('Facture Client Est ouverte', q2Unquoted), false);

  // 4. Priorité stricte sans parenthèses : () > NON (y compris NON NON) > ET / espace > OU
  // "Alpha OU Beta ET Gamma" doit être évalué comme "Alpha OU (Beta ET Gamma)"
  assert.equal(L.evaluateTextFilterQuery('Alpha uniquement', 'Alpha OU Beta ET Gamma'), true);
  assert.equal(L.evaluateTextFilterQuery('Beta uniquement', 'Alpha OU Beta ET Gamma'), false);
  assert.equal(L.evaluateTextFilterQuery('Beta et Gamma réunis', 'Alpha OU Beta ET Gamma'), true);
  assert.equal(L.evaluateTextFilterQuery('Alpha uniquement', '(Alpha OU Beta) ET Gamma'), false);
  assert.equal(L.evaluateTextFilterQuery('Élément Critique', 'NON NON Critique'), true);
  assert.equal(L.evaluateTextFilterQuery('Élément Normal', 'NON NON Critique'), false);

  // 5. Gestion défensive des cas limites syntaxiques sans crash ni blocage
  const edgeQueries = [
    '(Urgent OU Important',
    'Urgent OU Important)',
    '))Urgent((',
    'ET Urgent',
    'OU Urgent',
    'Urgent ET',
    'Urgent OU',
    'Urgent ET OU Important',
    'Urgent NON',
    'NON',
    '()',
    '"expression non fermée',
  ];
  for (const eq of edgeQueries) {
    const astRes = L.parseBooleanSearchQuery(eq);
    assert.equal(astRes.hasSyntaxAnomaly, true, `Doit signaler l'anomalie syntaxique sur "${eq}"`);
    assert.ok(astRes.syntaxWarning.length > 0, `Message d'avertissement non vide attendu sur "${eq}"`);
    assert.equal(typeof L.evaluateTextFilterQuery('Urgent Important expression non fermée', eq), 'boolean');
  }

  // 6. Contournement du parseur booléen lorsque le mode Regex exclusif est actif
  assert.equal(L.evaluateTextFilterQuery('Migration Serveur Cloud', '^(migration|audit)\\s+serveur', { isRegex: true }), true);
  assert.equal(L.validateRegexFilterPattern('[abc').isValid, false);
});

test('Lot 3 (Besoin 3.1) : Validation différée en mode Regex, absence de filtrage à la frappe, gestion try/catch avec contour rouge aria-invalid + role="alert" et priorité du bouton × sur blur', async () => {
  const {
    AppState,
    registerUiCoreCallbacks,
    handleSearchFieldTyping,
    commitSearchSubmission,
    setSearchRegexMode,
    resetActiveSearchAndRestoreTree,
  } = await import('../ui/core/appStateStore');
  const {
    syncSearchControlsUI,
    shouldSkipDeferredRegexBlur,
    markSuppressNextSearchBlurValidation,
  } = await import('../ui/views/headerController');
  const { getFilteredElements } = await import('../ui/views/listAndDailyViews');

  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;

  const makeMockEl = (id: string) => {
    const attrs = new Map<string, string>();
    const classes = new Set<string>();
    const el: any = {
      id,
      value: '',
      placeholder: '',
      title: '',
      textContent: '',
      hidden: false,
      dataset: {},
      setAttribute: (k: string, v: string) => attrs.set(k, String(v)),
      getAttribute: (k: string) => (attrs.has(k) ? attrs.get(k)! : null),
      removeAttribute: (k: string) => attrs.delete(k),
      classList: {
        add: (...names: string[]) => names.forEach((n) => classes.add(n)),
        remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
        toggle: (n: string, force?: boolean) => {
          const shouldAdd = force !== undefined ? force : !classes.has(n);
          if (shouldAdd) classes.add(n);
          else classes.delete(n);
          return shouldAdd;
        },
        contains: (n: string) => classes.has(n),
      },
      closest: (sel: string) => {
        if (id === 'btn-modal-search-reset' && sel.includes('.btn-search-fast-reset')) return el;
        return null;
      },
    };
    return el;
  };

  const domControls = new Map<string, any>();
  [
    'regex-pattern-input',
    'btn-modal-search-reset',
    'btn-modal-search-regex-mode',
    'btn-modal-search-submit',
    'modal-search-error',
    'btn-header-multifilter',
  ].forEach((id) => domControls.set(id, makeMockEl(id)));

  const fakeDoc: any = {
    getElementById: (id: string) => domControls.get(id) ?? null,
    querySelector: () => null,
    querySelectorAll: () => [],
  };

  const savedElements = [...AppState.elements];
  const savedHideCompleted = AppState.hideCompleted;
  let renderCount = 0;

  try {
    (globalThis as any).document = fakeDoc;
    (globalThis as any).window = { document: fakeDoc };

    registerUiCoreCallbacks({
      syncSearchControlsUI,
      renderActiveView: () => {
        renderCount += 1;
      },
      updateHeaderUI: () => {},
      updateFilterModalCounts: () => {},
    });

    AppState.hideCompleted = false;
    AppState.currentFilter = 'toutes';
    AppState.elements = [
      makeElement({ id_element: 1, titre_element: 'Alpha Rapport', date_prevue: '2026-04-10' }),
      makeElement({ id_element: 2, titre_element: 'Beta Facture', date_prevue: '2026-04-11' }),
      makeElement({ id_element: 3, titre_element: 'Gamma Archive', date_prevue: '2026-04-12' }),
    ];
    resetActiveSearchAndRestoreTree();
    setSearchRegexMode(false);
    renderCount = 0;

    // 1. Activation du mode Regex : la frappe ordinaire (handleSearchFieldTyping) NE DOIT PAS évaluer ni re-filtrer
    setSearchRegexMode(true);
    assert.equal(domControls.get('btn-modal-search-regex-mode')!.getAttribute('aria-pressed'), 'true');
    assert.equal(domControls.get('btn-modal-search-reset')!.hidden, true);

    const rendersBeforeTyping = renderCount;
    handleSearchFieldTyping('[abc');
    assert.equal(renderCount, rendersBeforeTyping, 'Aucune réévaluation ni re-rendu ne doit se produire à la frappe en mode Regex');
    assert.equal(AppState.regexFilter, null);
    assert.equal(AppState.searchRegexError, '');
    assert.equal(domControls.get('regex-pattern-input')!.getAttribute('aria-invalid'), null);
    assert.equal(domControls.get('modal-search-error')!.hidden, true);
    assert.equal(domControls.get('btn-modal-search-reset')!.hidden, false, 'Le bouton × doit apparaître dès qu’un texte est présent');
    assert.equal(getFilteredElements().length, 3, 'La liste affichée reste intacte pendant la frappe Regex non validée');

    // 2. Validation explicite (Entrée / bouton / blur) d'une Regex invalide -> erreur interceptée sans plantage
    const invalidCommit = commitSearchSubmission('[abc');
    assert.equal(invalidCommit.isValid, false);
    assert.match(invalidCommit.errorMessage, /Expression régulière invalide/i);
    assert.equal(domControls.get('regex-pattern-input')!.value, '[abc', 'La saisie utilisateur ne doit jamais être perdue');
    assert.equal(domControls.get('regex-pattern-input')!.getAttribute('aria-invalid'), 'true');
    assert.equal(domControls.get('regex-pattern-input')!.classList.contains('is-regex-invalid'), true);
    assert.equal(domControls.get('modal-search-error')!.hidden, false);
    assert.match(domControls.get('modal-search-error')!.textContent, /Expression régulière invalide/i);
    assert.equal(getFilteredElements().length, 3, 'Les éléments affichés ne sont pas silencieusement vidés en cas d’erreur Regex');

    // 3. Priorité du clic sur × face au blur : aucun déclenchement d'erreur transitoire lors du clic sur ×
    markSuppressNextSearchBlurValidation();
    assert.equal(shouldSkipDeferredRegexBlur({ relatedTarget: null } as unknown as FocusEvent), true);

    // 4. Correction par une Regex valide puis validation -> disparition immédiate du contour rouge et filtrage effectif
    const validCommit = commitSearchSubmission('^(alpha|beta)\\b');
    assert.equal(validCommit.isValid, true);
    assert.equal(AppState.searchRegexError, '');
    assert.equal(domControls.get('regex-pattern-input')!.getAttribute('aria-invalid'), null);
    assert.equal(domControls.get('regex-pattern-input')!.classList.contains('is-regex-invalid'), false);
    assert.equal(domControls.get('modal-search-error')!.hidden, true);
    assert.deepEqual(
      getFilteredElements().map((e) => e.id_element),
      [1, 2]
    );

    // 5. Bascule du mode Regex OFF sur une erreur résiduelle -> effacement immédiate de l'erreur et réévaluation booléenne
    commitSearchSubmission('(unclosed');
    assert.equal(domControls.get('regex-pattern-input')!.getAttribute('aria-invalid'), 'true');
    setSearchRegexMode(false);
    assert.equal(AppState.searchRegexError, '');
    assert.equal(domControls.get('regex-pattern-input')!.getAttribute('aria-invalid'), null);
    assert.equal(domControls.get('regex-pattern-input')!.classList.contains('is-regex-invalid'), false);
  } finally {
    resetActiveSearchAndRestoreTree();
    setSearchRegexMode(false);
    AppState.elements = savedElements;
    AppState.hideCompleted = savedHideCompleted;
    (globalThis as any).document = prevDoc;
    (globalThis as any).window = prevWin;
  }
});

test('Lot 3 (Besoin 3.3) : Snapshot exact avant recherche (y compris recherches enchaînées), dépliage automatique des ancêtres, mise en évidence directe vs ancêtre, isolement WBS et restauration intégrale via ×', async () => {
  const {
    AppState,
    registerUiCoreCallbacks,
    handleSearchFieldTyping,
    resetActiveSearchAndRestoreTree,
    setSearchRegexMode,
  } = await import('../ui/core/appStateStore');
  const { getFilteredElements, getSubElementAccordionKey } = await import('../ui/views/listAndDailyViews');
  const { buildListCardNodeHtml } = await import('../ui/views/surgicalAndProgressiveView');
  const { buildNestedElementTree } = await import('../logic');

  const savedElements = [...AppState.elements];
  const savedHideCompleted = AppState.hideCompleted;

  try {
    registerUiCoreCallbacks({
      syncSearchControlsUI: () => {},
      renderActiveView: () => {},
      updateHeaderUI: () => {},
      updateFilterModalCounts: () => {},
    });

    // Arborescence WBS à 3 niveaux + branche sœur indépendante :
    // - 100 (Branche Racine A — initialement PLIÉE)
    //   ├── 101 (Enfant A1 non pertinent)
    //   └── 102 (Sous-branche A2 — initialement PLIÉE)
    //       ├── 103 (Sous-élément cible : "Livrable Alpha Critique")
    //       └── 104 (Sous-élément frère : "Documentation Beta")
    // - 200 (Branche Racine B — initialement DÉPLIÉE par l'utilisateur avant recherche)
    //   └── 201 (Enfant B1 : "Maintenance Serveur")
    const treeElements: AgendaElement[] = [
      makeElement({ id_element: 100, parentId: null, titre_element: 'Programme Transformation', date_prevue: '2026-04-10' }),
      makeElement({ id_element: 101, parentId: 100, titre_element: 'Atelier Cadrage', date_prevue: '2026-04-10' }),
      makeElement({ id_element: 102, parentId: 100, titre_element: 'Lot Architecture', date_prevue: '2026-04-11' }),
      makeElement({ id_element: 103, parentId: 102, titre_element: 'Livrable Alpha Critique', date_prevue: '2026-04-12' }),
      makeElement({ id_element: 104, parentId: 102, titre_element: 'Documentation Beta', date_prevue: '2026-04-13' }),
      makeElement({ id_element: 200, parentId: null, titre_element: 'Opérations Courantes', date_prevue: '2026-04-14' }),
      makeElement({ id_element: 201, parentId: 200, titre_element: 'Maintenance Serveur', date_prevue: '2026-04-15' }),
    ];

    AppState.hideCompleted = false;
    AppState.currentFilter = 'toutes';
    AppState.elements = treeElements;
    setSearchRegexMode(false);
    resetActiveSearchAndRestoreTree();

    // État initial précis choisi par l'utilisateur AVANT recherche :
    // 200 est déplié ; 100 et 102 sont explicitement pliés.
    const key100 = getSubElementAccordionKey(treeElements[0], '');
    const key102 = getSubElementAccordionKey(treeElements[2], '');
    const key200 = getSubElementAccordionKey(treeElements[5], '');
    AppState.expandedSubElements.clear();
    AppState.collapsedSubElements.clear();
    AppState.collapsedBranchKeys.clear();
    AppState.expandedSubElements.add(key200);
    AppState.collapsedSubElements.add(key100);
    AppState.collapsedSubElements.add(key102);
    AppState.collapsedBranchKeys.add('el:100');
    AppState.collapsedBranchKeys.add('el:102');
    AppState.headerExpandAllMode = 'collapse';

    // 1. Première recherche "Alpha" : capture du snapshot d'origine + isolement visuel WBS
    handleSearchFieldTyping('Alpha');
    assert.ok(AppState.preSearchTreeSnapshot !== null, 'Le snapshot initial doit être capturé dès la 1re recherche');
    assert.deepEqual(AppState.preSearchTreeSnapshot!.expandedSubElements, [key200]);
    assert.deepEqual(AppState.preSearchTreeSnapshot!.collapsedSubElements.sort(), [key100, key102].sort());

    const isolatedAlpha = getFilteredElements();
    const isolatedAlphaIds = isolatedAlpha.map((e) => e.id_element).sort((a, b) => a - b);
    assert.deepEqual(
      isolatedAlphaIds,
      [100, 102, 103],
      'Seuls la correspondance directe (103) et ses ancêtres porteurs de contexte (100, 102) doivent être retenus ; 101, 104, 200 et 201 sont isolés/masqués'
    );
    assert.equal(AppState.searchDirectMatchRealIds.has(103), true);
    assert.equal(AppState.searchDirectMatchRealIds.has(100), false);
    assert.equal(AppState.searchAncestorBranchRealIds.has(100), true);
    assert.equal(AppState.searchAncestorBranchRealIds.has(102), true);

    // Vérification de l'arbre WBS et du rendu HTML : ancêtres dépliés + classes distinctes direct vs ancestor
    const nestedAlpha = buildNestedElementTree(isolatedAlpha, treeElements, AppState.refTables, {
      isolateSearchMatches: true,
      directSearchMatchRealIds: AppState.searchDirectMatchRealIds,
      directSearchMatchKeys: AppState.searchDirectMatchKeys,
    });
    assert.equal(nestedAlpha.length, 1);
    assert.equal(nestedAlpha[0].isSearchContextAncestor, true);
    assert.equal(Boolean(nestedAlpha[0].isSearchDirectMatch), false);
    assert.equal(nestedAlpha[0].children[0].isSearchContextAncestor, true);
    assert.equal(nestedAlpha[0].children[0].children[0].isSearchDirectMatch, true);

    const renderedHtml = buildListCardNodeHtml(nestedAlpha[0], null, '2026-04-10');
    assert.match(renderedHtml, /is-search-context-ancestor/, 'La branche parente de contexte doit porter .is-search-context-ancestor (grisée)');
    assert.match(renderedHtml, /data-search-match="ancestor"/);
    assert.doesNotMatch(renderedHtml, /is-search-direct-match/, 'Les résultats directs conservent leur style normal sans surbrillance .is-search-direct-match');
    assert.match(renderedHtml, /data-search-match="direct"/);
    assert.doesNotMatch(renderedHtml, /Atelier Cadrage|Documentation Beta|Opérations Courantes|Maintenance Serveur/, 'Les branches et feuilles non concernées ne sont pas affichées');

    // 2. Recherche enchaînée "Beta" SANS repasser par l'état vide (avec mutation intermédiaire des nœuds dépliés)
    AppState.expandedSubElements.add(key100);
    AppState.collapsedSubElements.delete(key100);
    handleSearchFieldTyping('Beta');

    assert.ok(AppState.preSearchTreeSnapshot !== null, 'Le snapshot ne doit pas être perdu lors de recherches successives');
    assert.deepEqual(
      AppState.preSearchTreeSnapshot!.expandedSubElements,
      [key200],
      'Le snapshot initial d’avant "Alpha" doit être intégralement préservé malgré l’enchaînement vers "Beta"'
    );
    assert.deepEqual(
      AppState.preSearchTreeSnapshot!.collapsedSubElements.sort(),
      [key100, key102].sort()
    );
    assert.deepEqual(
      getFilteredElements().map((e) => e.id_element).sort((a, b) => a - b),
      [100, 102, 104]
    );

    // 3. Cas d'une correspondance directe sur un élément parent (sans sous-élément correspondant) :
    // le parent conserve son style normal (non grisé, non surligné) et son sous-élément non concerné (201) n'est pas affiché
    handleSearchFieldTyping('"Opérations Courantes"');
    const parentOnlyFiltered = getFilteredElements();
    assert.deepEqual(parentOnlyFiltered.map((e) => e.id_element), [200]);
    const nestedParentMatch = buildNestedElementTree(parentOnlyFiltered, treeElements, AppState.refTables, {
      isolateSearchMatches: true,
      directSearchMatchRealIds: AppState.searchDirectMatchRealIds,
      directSearchMatchKeys: AppState.searchDirectMatchKeys,
    });
    assert.equal(nestedParentMatch.length, 1);
    assert.equal(nestedParentMatch[0].element.id_element, 200);
    assert.equal(nestedParentMatch[0].children.length, 0, 'Le sous-élément non concerné 201 ne doit pas être affiché');
    assert.equal(nestedParentMatch[0].isSearchDirectMatch, true);
    assert.equal(Boolean(nestedParentMatch[0].isSearchContextAncestor), false);
    const parentDirectHtml = buildListCardNodeHtml(nestedParentMatch[0], null, '2026-04-10');
    assert.doesNotMatch(parentDirectHtml, /is-search-context-ancestor|is-search-direct-match|Maintenance Serveur/);

    // 4. Clic sur le bouton rapide × (resetActiveSearchAndRestoreTree) : restauration EXACTE de l'arborescence initiale
    resetActiveSearchAndRestoreTree();
    assert.equal(AppState.searchRawInput, '');
    assert.equal(AppState.searchActiveQuery, '');
    assert.equal(AppState.preSearchTreeSnapshot, null, 'Le snapshot doit être libéré après restauration');
    assert.deepEqual(Array.from(AppState.expandedSubElements), [key200]);
    assert.deepEqual(Array.from(AppState.collapsedSubElements).sort(), [key100, key102].sort());
    assert.deepEqual(Array.from(AppState.collapsedBranchKeys).sort(), ['el:100', 'el:102']);
    assert.equal(AppState.headerExpandAllMode, 'collapse');
    assert.equal(getFilteredElements().length, 7, 'Tous les éléments de la vue hors recherche sont réaffichés');
  } finally {
    resetActiveSearchAndRestoreTree();
    AppState.elements = savedElements;
    AppState.hideCompleted = savedHideCompleted;
  }
});

test('Lot 3 — Audit HTML & CSS : attributs accessibilité des boutons × ("Réinitialiser la recherche"), alertes role="alert" et absence d’effet scale()', () => {
  const rootDir = process.cwd();
  const indexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const css02 = fs.readFileSync(path.resolve(rootDir, 'src/styles/02-header-and-popovers.css'), 'utf8');
  const css03 = fs.readFileSync(path.resolve(rootDir, 'src/styles/03-list-and-hierarchy.css'), 'utf8');
  const css05 = fs.readFileSync(path.resolve(rootDir, 'src/styles/05-modals-forms-media.css'), 'utf8');

  // Ligne 3 de l'en-tête : absence stricte de champ de recherche redondant ; seul le bouton Filtres & Recherche demeure
  assert.doesNotMatch(indexHtml, /id="header-search-bar"|id="header-search-input"/);
  assert.match(indexHtml, /id="btn-header-multifilter"/);

  // Modale Filtres & Recherche : présence du champ, du bouton × accessible et du conteneur d'erreur role="alert"
  assert.match(indexHtml, /id="regex-pattern-input"/);
  assert.match(indexHtml, /id="btn-modal-search-reset"[^>]*title="Réinitialiser la recherche"[^>]*aria-label="Réinitialiser la recherche"/);
  assert.match(indexHtml, /id="modal-search-error"[^>]*role="alert"/);

  // Classes CSS : zéro surbrillance sur les résultats directs et grisage ciblé des branches parentes de contexte
  assert.match(css02, /\.btn-search-fast-reset/);
  assert.match(css02, /\.search-inline-alert/);
  assert.doesNotMatch(css03, /\.is-search-direct-match/);
  assert.match(css03, /\.is-search-context-ancestor\s*>\s*\.element-row-top/);
  assert.match(css05, /#regex-pattern-input\.is-regex-invalid/);
});

test('Menu & En-tête : suppression icône vue, largeur 2x Menu/Micro, états Rouge/Orange/Vert + rotation connexion/synchro/sauvegarde et différenciation des icônes 13B/14B/18B/19B vs 7B', async () => {
  const rootDir = process.cwd();
  const indexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const css02 = fs.readFileSync(path.resolve(rootDir, 'src/styles/02-header-and-popovers.css'), 'utf8');
  const css06 = fs.readFileSync(path.resolve(rootDir, 'src/styles/06-print-touch-responsive.css'), 'utf8');

  // 1. Suppression de l'icône « Choisir une vue » : seule la liste <select id="select-views"> subsiste dans #header-select-views-wrap
  assert.doesNotMatch(indexHtml, /id="header-active-view-clay-icon"/);
  assert.match(indexHtml, /id="header-select-views-wrap"[\s\S]*?<select id="select-views"/);

  // 2. Largeur doublée (2:1) pour #btn-main-menu (19B) et #btn-quick-voice-element (26B)
  const wide19B = clayIconSvg('19B', { wide2x: true });
  const wide26B = clayIconSvg('26B', { wide2x: true });
  assert.match(wide19B, /viewBox="4\.5 4\.5 111 55\.5"/);
  assert.match(wide19B, /transform="translate\(28 0\)"/);
  assert.match(wide26B, /viewBox="4\.5 4\.5 111 55\.5"/);
  assert.match(indexHtml, /id="btn-main-menu"[^>]*><svg viewBox="4\.5 4\.5 111 55\.5" data-clay-icon="19B"/);
  assert.match(indexHtml, /id="btn-quick-voice-element"[^>]*><svg viewBox="4\.5 4\.5 111 55\.5" data-clay-icon="26B"/);
  assert.match(css02, /#btn-main-menu[\s\S]*?calc\(var\(--header-sq-size\)\s*\*\s*2\)/);
  assert.match(css06, /header\.app-header\s+#btn-main-menu:has\(svg\[data-clay-icon\]\)[\s\S]*?aspect-ratio:\s*2\s*\/\s*1/);

  // 3. Différenciation nette des motifs vectoriels 13B / 13B_collapse vs 14B, 18B explicite et 19B distinct de 7B
  assert.notEqual(CLAY_ICON_SPECS['13B'].motif, CLAY_ICON_SPECS['14B'].motif);
  assert.match(CLAY_ICON_SPECS['13B'].motif, /M24 24 L14 14/);
  assert.match(CLAY_ICON_SPECS['13B_collapse'].motif, /M13 13 L23 23/);
  assert.match(CLAY_ICON_SPECS['14B'].motif, /points="37\.5,23 43,15\.5 48\.5,23"/);
  assert.match(CLAY_ICON_SPECS['18B'].motif, /points="35\.5,39 43,50 50\.5,39"/);
  assert.notEqual(CLAY_ICON_SPECS['19B'].motif, CLAY_ICON_SPECS['7B'].motif);
  assert.match(CLAY_ICON_SPECS['19B'].motif, /width="15\.5" height="15\.5" rx="4\.8"/);

  // 4. Transitions Rouge / Orange (+ rotation) / Vert de #btn-header-auth et #header-sync-badge + rotation de #btn-exit-save
  assert.match(css06, /#btn-header-auth\.is-auth-disconnected[\s\S]*?url\(#clayBg_rose\)/);
  assert.match(css06, /#btn-header-auth\.is-auth-connecting[\s\S]*?url\(#clayBg_orange\)/);
  assert.match(css06, /#btn-header-auth\.is-auth-ok[\s\S]*?url\(#clayBg_emerald\)/);
  assert.match(css02, /\.header-connection-box\.is-auth-connecting\s+svg[\s\S]*?headerSyncSpin/);
  assert.match(css06, /\.header-sync-badge\.sync-unsynced[\s\S]*?url\(#clayBg_rose\)/);
  assert.match(css06, /\.header-sync-badge\.is-io-active[\s\S]*?url\(#clayBg_orange\)/);
  assert.match(css06, /\.header-sync-badge\.sync-online[\s\S]*?url\(#clayBg_emerald\)/);
  assert.match(css02, /\.btn-exit-save\.is-saving-spin\s+svg[\s\S]*?headerSyncSpin/);

  const makeClassList = (initial: string[] = []) => {
    const set = new Set<string>(initial);
    return {
      add: (...cls: string[]) => cls.forEach((c) => set.add(c)),
      remove: (...cls: string[]) => cls.forEach((c) => set.delete(c)),
      toggle: (c: string, force?: boolean) => {
        const next = force === undefined ? !set.has(c) : Boolean(force);
        if (next) set.add(c);
        else set.delete(c);
        return next;
      },
      contains: (c: string) => set.has(c),
    };
  };

  const prevDoc = (globalThis as { document?: unknown }).document;
  try {
    const dotNode = { innerHTML: '' };
    const syncBadge = {
      dataset: {} as Record<string, string>,
      title: '',
      attrs: new Map<string, string>(),
      classList: makeClassList(),
      getAttribute(k: string) {
        return this.attrs.get(k) ?? null;
      },
      setAttribute(k: string, v: string) {
        this.attrs.set(k, v);
        if (k === 'title') this.title = v;
      },
      removeAttribute(k: string) {
        this.attrs.delete(k);
      },
      querySelector: (sel: string) => (sel === '.sync-status-dot' ? dotNode : null),
    };

    const authBtn = {
      dataset: {} as Record<string, string>,
      title: '',
      attrs: new Map<string, string>(),
      classList: makeClassList(),
      getAttribute(k: string) {
        return this.attrs.get(k) ?? null;
      },
      setAttribute(k: string, v: string) {
        this.attrs.set(k, v);
        if (k === 'title') this.title = v;
      },
      removeAttribute(k: string) {
        this.attrs.delete(k);
      },
    };

    (globalThis as { document?: unknown }).document = {
      querySelectorAll: (sel: string) => {
        if (sel.includes('header-sync-badge')) return [syncBadge];
        if (sel.includes('btn-header-auth')) return [authBtn];
        return [];
      },
      getElementById: (id: string) => {
        if (id === 'header-sync-badge') return syncBadge;
        if (id === 'btn-header-auth') return authBtn;
        return null;
      },
    };

    const baseStatus = sharedStorageEngine.getStatus();

    // État A : Non connecté / Non synchronisé -> Rouge sur les deux icônes, sans rotation
    updateHeaderSyncBadge({
      ...baseStatus,
      mode: 'browser',
      badgeColor: 'orange',
      badgeCode: 'offline_pending',
      fsaDirectoryAuthorized: false,
      hasPendingWrites: true,
    });
    assert.equal(authBtn.classList.contains('is-auth-disconnected'), true);
    assert.equal(authBtn.classList.contains('is-auth-connecting'), false);
    assert.equal(authBtn.classList.contains('is-auth-ok'), false);
    assert.equal(syncBadge.classList.contains('sync-unsynced'), true);
    assert.equal(syncBadge.classList.contains('is-io-active'), false);
    assert.equal(syncBadge.classList.contains('sync-online'), false);

    // État B : Connexion en cours -> #btn-header-auth passe en Orange + rotation (.is-auth-connecting)
    const endConnect = appActivityTracker.beginOperation('connect', 'Connexion en cours...');
    updateHeaderSyncBadge({
      ...baseStatus,
      mode: 'fsa',
      badgeColor: 'orange',
      badgeCode: 'offline_pending',
      fsaDirectoryAuthorized: false,
      hasPendingWrites: false,
    });
    assert.equal(authBtn.classList.contains('is-auth-connecting'), true);
    assert.equal(authBtn.attrs.get('aria-busy'), 'true');
    assert.equal(authBtn.classList.contains('is-auth-disconnected'), false);
    endConnect();

    // État C : Connecté + Synchronisation en cours -> #btn-header-auth Vert fixe, #header-sync-badge Orange + rotation (.is-io-active)
    const endSync = appActivityTracker.beginOperation('sync', 'Synchronisation...');
    updateHeaderSyncBadge({
      ...baseStatus,
      mode: 'fsa',
      badgeColor: 'green',
      badgeCode: 'synced',
      fsaDirectoryAuthorized: true,
      hasPendingWrites: false,
    });
    assert.equal(authBtn.classList.contains('is-auth-ok'), true);
    assert.equal(authBtn.classList.contains('is-auth-connecting'), false);
    assert.equal(syncBadge.classList.contains('is-io-active'), true);
    assert.equal(syncBadge.classList.contains('sync-online'), false);
    endSync();

    // État D : Connecté + Synchronisation terminée -> #btn-header-auth Vert et #header-sync-badge Vert (.sync-online.sync-ok)
    updateHeaderSyncBadge({
      ...baseStatus,
      mode: 'fsa',
      badgeColor: 'green',
      badgeCode: 'synced',
      fsaDirectoryAuthorized: true,
      hasPendingWrites: false,
    });
    assert.equal(authBtn.classList.contains('is-auth-ok'), true);
    assert.equal(syncBadge.classList.contains('is-io-active'), false);
    assert.equal(syncBadge.classList.contains('sync-online'), true);
    assert.equal(syncBadge.classList.contains('sync-ok'), true);
    assert.equal(syncBadge.classList.contains('sync-unsynced'), false);

    // État E : Sauvegarde directe (#btn-exit-save) -> .is-saving-spin activé pendant la sauvegarde puis retiré
    let observedSpinDuringSave = false;
    const saveSet = new Set<string>();
    const saveBtn = {
      attrs: new Map<string, string>(),
      classList: {
        add(...cls: string[]) {
          for (const c of cls) {
            if (c === 'is-saving-spin') observedSpinDuringSave = true;
            saveSet.add(c);
          }
        },
        remove(...cls: string[]) {
          cls.forEach((c) => saveSet.delete(c));
        },
        toggle(c: string, force?: boolean) {
          const next = force === undefined ? !saveSet.has(c) : Boolean(force);
          if (c === 'is-saving-spin' && next) observedSpinDuringSave = true;
          if (next) saveSet.add(c);
          else saveSet.delete(c);
          return next;
        },
        contains(c: string) {
          return saveSet.has(c);
        },
      },
      setAttribute(k: string, v: string) {
        this.attrs.set(k, v);
      },
      removeAttribute(k: string) {
        this.attrs.delete(k);
      },
    };
    (globalThis as { document?: unknown }).document = {
      querySelectorAll: () => [],
      getElementById: (id: string) => (id === 'btn-exit-save' ? saveBtn : null),
    };
    await executeDirectAgendaSave();
    assert.equal(observedSpinDuringSave, true, '#btn-exit-save doit activer .is-saving-spin pendant la sauvegarde');
    assert.equal(saveBtn.classList.contains('is-saving-spin'), false, '#btn-exit-save doit arrêter .is-saving-spin une fois la sauvegarde terminée');
    assert.equal(saveBtn.attrs.get('aria-busy'), 'false');
  } finally {
    appActivityTracker.disposeAll();
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Lot 4 (Besoin 2.6) : Moteur de zoom global 25 % – 400 %, pas de 5 %, paliers sur valeur libre et validation saisie directe', () => {
  assert.equal(MIN_CALENDAR_ZOOM, 0.25);
  assert.equal(MAX_CALENDAR_ZOOM, 4.0);
  assert.equal(MIN_VIEW_ZOOM_PERCENT, 25);
  assert.equal(MAX_VIEW_ZOOM_PERCENT, 400);
  assert.equal(STEP_VIEW_ZOOM_PERCENT, 5);

  assert.equal(normalizeCalendarZoom(0.1), 0.25);
  assert.equal(normalizeCalendarZoom(0.25), 0.25);
  assert.equal(normalizeCalendarZoom(1.13), 1.13);
  assert.equal(normalizeCalendarZoom(4.0), 4.0);
  assert.equal(normalizeCalendarZoom(5.5), 4.0);

  // Pas de 5 % standard et bornes strictes
  assert.equal(stepGlobalZoomPercent(100, 1), 105);
  assert.equal(stepGlobalZoomPercent(100, -1), 95);
  assert.equal(stepGlobalZoomPercent(25, -1), 25);
  assert.equal(stepGlobalZoomPercent(25, 1), 30);
  assert.equal(stepGlobalZoomPercent(400, 1), 400);
  assert.equal(stepGlobalZoomPercent(400, -1), 395);

  // Valeur personnalisée non multiple de 5 (ex: 113 %) -> + monte à 115 %, - descend à 110 %
  assert.equal(stepGlobalZoomPercent(113, 1), 115);
  assert.equal(stepGlobalZoomPercent(113, -1), 110);
  assert.equal(stepGlobalZoomPercent(27, -1), 25);
  assert.equal(stepGlobalZoomPercent(398, 1), 400);

  // Saisie directe : valide, bornage < 25 / > 400, et rejet propre des saisies invalides
  assert.equal(parseDirectZoomPercentInput('135', 100), 135);
  assert.equal(parseDirectZoomPercentInput(' 113 % ', 100), 113);
  assert.equal(parseDirectZoomPercentInput('127,6%', 100), 128);
  assert.equal(parseDirectZoomPercentInput('10', 135), 25);
  assert.equal(parseDirectZoomPercentInput('1%', 135), 25);
  assert.equal(parseDirectZoomPercentInput('450', 135), 400);
  assert.equal(parseDirectZoomPercentInput('999 %', 135), 400);

  assert.equal(parseDirectZoomPercentInput('', 135), 135);
  assert.equal(parseDirectZoomPercentInput('   ', 135), 135);
  assert.equal(parseDirectZoomPercentInput('abc', 135), 135);
  assert.equal(parseDirectZoomPercentInput('0', 135), 135);
  assert.equal(parseDirectZoomPercentInput('-15', 135), 135);
  assert.equal(clampZoomPercent(NaN, 120), 120);
});

test('Lot 4 (Besoin 2.6 DOM) : Saisie directe inline (Entrée, blur, Échap sans propagation) et désactivation aux bornes 25 % / 400 % sur les 5 vues', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const prevViewZoom = AppState.viewZoom;
  const prevMonthZoom = AppState.calMonthlyZoom;
  const prevWeekZoom = AppState.calWeeklyZoom;

  type Listener = (ev: Record<string, unknown>) => void;
  interface MockEl {
    id: string;
    tagName: string;
    type?: string;
    inputMode?: string;
    className: string;
    value: string;
    textContent: string;
    title: string;
    hidden: boolean;
    disabled: boolean;
    autocomplete?: string;
    spellcheck?: boolean;
    focused?: boolean;
    selected?: boolean;
    parentNode: MockEl | null;
    nextSibling: MockEl | null;
    children: MockEl[];
    style: Record<string, unknown> & { setProperty: (k: string, v: string) => void };
    attrs: Map<string, string>;
    listeners: Map<string, Listener[]>;
    classList: {
      set: Set<string>;
      add: (...c: string[]) => void;
      remove: (...c: string[]) => void;
      toggle: (c: string, force?: boolean) => boolean;
      contains: (c: string) => boolean;
    };
    setAttribute: (k: string, v: string) => void;
    getAttribute: (k: string) => string | null;
    addEventListener: (type: string, fn: Listener) => void;
    dispatch: (type: string, extra?: Record<string, unknown>) => Record<string, unknown>;
    insertBefore: (node: MockEl, ref: MockEl | null) => MockEl;
    remove: () => void;
    querySelector: (sel: string) => MockEl | null;
    focus: () => void;
    select: () => void;
  }

  const elementsById = new Map<string, MockEl>();
  const makeMockEl = (tagName: string, id = ''): MockEl => {
    const clsSet = new Set<string>();
    const styleProps: Record<string, unknown> = {};
    const el: MockEl = {
      id,
      tagName: tagName.toUpperCase(),
      className: '',
      value: '',
      textContent: '',
      title: '',
      hidden: false,
      disabled: false,
      parentNode: null,
      nextSibling: null,
      children: [],
      style: Object.assign(styleProps, {
        setProperty(k: string, v: string) {
          styleProps[k] = v;
        },
      }),
      attrs: new Map<string, string>(),
      listeners: new Map<string, Listener[]>(),
      classList: {
        set: clsSet,
        add: (...c: string[]) => c.forEach((x) => clsSet.add(x)),
        remove: (...c: string[]) => c.forEach((x) => clsSet.delete(x)),
        toggle: (c: string, force?: boolean) => {
          const next = force === undefined ? !clsSet.has(c) : Boolean(force);
          if (next) clsSet.add(c);
          else clsSet.delete(c);
          return next;
        },
        contains: (c: string) => clsSet.has(c),
      },
      setAttribute(k: string, v: string) {
        this.attrs.set(k, v);
      },
      getAttribute(k: string) {
        return this.attrs.get(k) ?? null;
      },
      addEventListener(type: string, fn: Listener) {
        const arr = this.listeners.get(type) ?? [];
        arr.push(fn);
        this.listeners.set(type, arr);
      },
      dispatch(type: string, extra: Record<string, unknown> = {}) {
        const ev: Record<string, unknown> = {
          type,
          defaultPrevented: false,
          propagationStopped: false,
          preventDefault() {
            ev.defaultPrevented = true;
          },
          stopPropagation() {
            ev.propagationStopped = true;
          },
          ...extra,
        };
        for (const fn of this.listeners.get(type) ?? []) fn(ev);
        return ev;
      },
      insertBefore(node: MockEl, ref: MockEl | null) {
        node.parentNode = this;
        const idx = ref ? this.children.indexOf(ref) : -1;
        if (idx >= 0) this.children.splice(idx, 0, node);
        else this.children.push(node);
        for (let i = 0; i < this.children.length; i++) {
          this.children[i].nextSibling = this.children[i + 1] ?? null;
        }
        return node;
      },
      remove() {
        if (!this.parentNode) return;
        const p = this.parentNode;
        const idx = p.children.indexOf(this);
        if (idx >= 0) p.children.splice(idx, 1);
        for (let i = 0; i < p.children.length; i++) {
          p.children[i].nextSibling = p.children[i + 1] ?? null;
        }
        this.parentNode = null;
      },
      querySelector(sel: string) {
        if (sel === 'input.zoom-percent-input') {
          return this.children.find((c) => c.tagName === 'INPUT' && c.className === 'zoom-percent-input') ?? null;
        }
        return null;
      },
      focus() {
        this.focused = true;
      },
      select() {
        this.selected = true;
      },
    };
    if (id) elementsById.set(id, el);
    return el;
  };

  const zoomBars = [
    ['list-zoom-bar', 'btn-list-zoom-out', 'btn-list-zoom-reset', 'btn-list-zoom-in'],
    ['daily-zoom-bar', 'btn-day-zoom-out', 'btn-day-zoom-reset', 'btn-day-zoom-in'],
    ['weekly-zoom-bar', 'btn-week-zoom-out', 'btn-week-zoom-reset', 'btn-week-zoom-in'],
    ['monthly-zoom-bar', 'btn-zoom-out', 'btn-zoom-reset', 'btn-zoom-in'],
    ['annual-zoom-bar', 'btn-year-zoom-out', 'btn-year-zoom-reset', 'btn-year-zoom-in'],
  ] as const;

  for (const [barId, outId, indId, inId] of zoomBars) {
    const bar = makeMockEl('div', barId);
    bar.insertBefore(makeMockEl('button', outId), null);
    const ind = makeMockEl('button', indId);
    ind.textContent = '100%';
    bar.insertBefore(ind, null);
    bar.insertBefore(makeMockEl('button', inId), null);
  }
  for (const id of ['element-list-items', 'cal-daily-container', 'cal-annual-grid', 'cal-monthly-grid', 'cal-weekly-grid', 'cal-monthly-viewport', 'cal-weekly-viewport', 'view-cal-monthly', 'view-cal-weekly']) {
    makeMockEl('div', id);
  }

  try {
    (globalThis as { document?: unknown }).document = {
      documentElement: makeMockEl('html'),
      getElementById: (id: string) => elementsById.get(id) ?? null,
      createElement: (tag: string) => makeMockEl(tag),
      querySelectorAll: () => [],
    };

    // 1. Vérification des états disabled aux bornes 25 % et 400 % sur les 5 vues
    setGlobalViewZoom(0.25);
    for (const [, outId, indId, inId] of zoomBars) {
      assert.equal(elementsById.get(outId)?.disabled, true, `${outId} doit être désactivé à 25 %`);
      assert.equal(elementsById.get(outId)?.getAttribute('aria-disabled'), 'true');
      assert.equal(elementsById.get(inId)?.disabled, false, `${inId} doit rester actif à 25 %`);
      assert.equal(elementsById.get(indId)?.textContent, '25%');
    }

    setGlobalViewZoom(4.0);
    for (const [, outId, indId, inId] of zoomBars) {
      assert.equal(elementsById.get(inId)?.disabled, true, `${inId} doit être désactivé à 400 %`);
      assert.equal(elementsById.get(inId)?.getAttribute('aria-disabled'), 'true');
      assert.equal(elementsById.get(outId)?.disabled, false, `${outId} doit rester actif à 400 %`);
      assert.equal(elementsById.get(indId)?.textContent, '400%');
    }

    setGlobalViewZoom(1.35);
    for (const [, outId, indId, inId] of zoomBars) {
      assert.equal(elementsById.get(outId)?.disabled, false);
      assert.equal(elementsById.get(inId)?.disabled, false);
      assert.equal(elementsById.get(indId)?.textContent, '135%');
    }

    // 2. Saisie directe : validation par Entrée (ex. 113 %)
    const listIndicator = elementsById.get('btn-list-zoom-reset')!;
    let committedZoom = 1.35;
    const inputEnter = openInlineZoomEditor(
      listIndicator as unknown as HTMLButtonElement,
      () => committedZoom,
      (z) => {
        committedZoom = z;
      }
    ) as unknown as MockEl;
    assert.ok(inputEnter, 'Le champ de saisie directe doit être créé');
    assert.equal(inputEnter.value, '135');
    assert.equal(inputEnter.focused, true);
    assert.equal(inputEnter.selected, true);
    assert.equal(listIndicator.hidden, true);

    inputEnter.value = '113';
    const enterEv = inputEnter.dispatch('keydown', { key: 'Enter' });
    assert.equal(enterEv.defaultPrevented, true);
    assert.equal(enterEv.propagationStopped, true);
    assert.equal(committedZoom, 1.13);
    assert.equal(listIndicator.hidden, false);

    // 3. Saisie directe : annulation par Échap suivie d'un blur (ne doit PAS valider la saisie en cours)
    const inputEsc = openInlineZoomEditor(
      listIndicator as unknown as HTMLButtonElement,
      () => committedZoom,
      (z) => {
        committedZoom = z;
      }
    ) as unknown as MockEl;
    inputEsc.value = '250';
    const escEv = inputEsc.dispatch('keydown', { key: 'Escape' });
    assert.equal(escEv.defaultPrevented, true);
    assert.equal(escEv.propagationStopped, true);
    inputEsc.dispatch('blur');
    assert.equal(committedZoom, 1.13, 'Échap + blur subséquent doit conserver la valeur précédente 113 %');
    assert.equal(listIndicator.textContent, '113%');

    // 4. Saisie directe : validation au blur avec bornage (< 25 -> 25 %, invalide -> conserve précédent)
    const inputBlurClamp = openInlineZoomEditor(
      listIndicator as unknown as HTMLButtonElement,
      () => committedZoom,
      (z) => {
        committedZoom = z;
      }
    ) as unknown as MockEl;
    inputBlurClamp.value = '10';
    inputBlurClamp.dispatch('blur');
    assert.equal(committedZoom, 0.25);

    const inputBlurInvalid = openInlineZoomEditor(
      listIndicator as unknown as HTMLButtonElement,
      () => 1.4,
      (z) => {
        committedZoom = z;
      }
    ) as unknown as MockEl;
    inputBlurInvalid.value = 'abc';
    inputBlurInvalid.dispatch('blur');
    assert.equal(committedZoom, 1.4);
  } finally {
    AppState.viewZoom = prevViewZoom;
    AppState.calMonthlyZoom = prevMonthZoom;
    AppState.calWeeklyZoom = prevWeekZoom;
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Lot 4 (Besoins 2.1, 2.3, 2.4, 2.5, 2.6, 2.7) : Invariants HTML & CSS (1ère ligne sans retour, titre scrollable, scroll en-têtes de vues, (auj.), navigation condensée, boutons Imprimer)', () => {
  const rootDir = process.cwd();
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const cssHeader = fs.readFileSync(path.join(rootDir, 'src/styles/02-header-and-popovers.css'), 'utf8');
  const cssList = fs.readFileSync(path.join(rootDir, 'src/styles/03-list-and-hierarchy.css'), 'utf8');
  const cssCal = fs.readFileSync(path.join(rootDir, 'src/styles/04-calendars-and-zoom.css'), 'utf8');
  const dailySrc = fs.readFileSync(path.join(rootDir, 'src/ui/views/listAndDailyViews.ts'), 'utf8');
  const editorSrc = fs.readFileSync(path.join(rootDir, 'src/ui/modals/elementEditorAndMediaModal.ts'), 'utf8');

  // 1. Zéro occurrence de "(aujourd'hui)" dans index.html et src/ (hors tests), présence exacte de "(auj.)"
  assert.doesNotMatch(indexHtml, /\(\s*aujourd['’]hui\s*\)/i);
  assert.doesNotMatch(dailySrc, /\(\s*aujourd['’]hui\s*\)/i);
  assert.doesNotMatch(editorSrc, /\(\s*aujourd['’]hui\s*\)/i);
  assert.match(indexHtml, /Actuels \(auj\.\)/);
  assert.match(dailySrc, /\(auj\.\)/);
  assert.match(editorSrc, /Actuels \(auj\.\)/);

  // 2. Présence des 5 barres de zoom dans les 5 vues
  for (const zoomBarId of ['list-zoom-bar', 'daily-zoom-bar', 'weekly-zoom-bar', 'monthly-zoom-bar', 'annual-zoom-bar']) {
    assert.equal(indexHtml.includes(`id="${zoomBarId}"`), true, `Barre de zoom #${zoomBarId} présente dans index.html`);
  }

  // 3. Boutons de navigation condensés (flèches iconiques avec title/aria-label + Auj.)
  for (const navBtnId of ['btn-month-prev', 'btn-month-next', 'btn-year-prev', 'btn-year-next', 'btn-week-prev', 'btn-week-next', 'btn-day-prev', 'btn-day-next']) {
    const re = new RegExp(`id="${navBtnId}"[^>]*data-btn-icon-only="1"[^>]*title="[^"]+"[^>]*aria-label="[^"]+"[^>]*><svg[^>]*data-clay-icon="(?:30B|31B)"[\\s\\S]*?<\\/svg><\\/button>`);
    assert.match(indexHtml, re, `#${navBtnId} doit être condensé en icône fléchée avec title et aria-label`);
  }
  for (const todayBtnId of ['btn-month-today', 'btn-year-today', 'btn-week-today', 'btn-day-today']) {
    const re = new RegExp(`id="${todayBtnId}"[^>]*title="[^"]+"[^>]*aria-label="[^"]+"[^>]*>Auj\\.<\\/button>`);
    assert.match(indexHtml, re, `#${todayBtnId} doit afficher le libellé court « Auj. » avec title et aria-label`);
  }

  // 4. Simplification des boutons d'impression en « Imprimer » (et « Imprimer (période) » dans le Menu Principal) tout en préservant title/aria-label
  const visibleHtmlText = indexHtml.replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(visibleHtmlText, /Imprimer la fiche|Imprimer la vue active|Aperçu &amp; Imprimer|Impression groupée \(Période\)/);
  assert.equal(MAIN_MENU_FAVORITE_CATALOG.find((x) => x.id === 'menu-print')?.label, 'Imprimer');
  assert.equal(MAIN_MENU_FAVORITE_CATALOG.find((x) => x.id === 'menu-bulk-print')?.label, 'Imprimer (période)');
  for (const printBtnId of ['menu-btn-print', 'btn-print-element-fiche', 'btn-print-personne-fiche', 'btn-print-parametres-fiche', 'btn-confirm-bulk-print']) {
    const re = new RegExp(`id="${printBtnId}"[^>]*>[\\s\\S]*?<\\/svg>\\s*Imprimer<\\/button>`);
    assert.match(indexHtml, re, `#${printBtnId} doit porter le libellé court « Imprimer »`);
  }
  assert.match(indexHtml, /id="menu-btn-bulk-print"[^>]*>[\s\S]*?<\/svg>\s*Imprimer \(période\)<\/button>/);

  // 5. 1ère ligne du menu (#header-row-1) : flex-wrap: nowrap strict et titre .brand-list-name scrollable sans ellipsis
  assert.match(cssHeader, /#header-row-1\.header-row-split\s*\{[\s\S]*?flex-wrap:\s*nowrap\s*!important;/);
  assert.match(cssHeader, /#header-row-1-left\s*>\s*\*:not\(\.brand-list-name\)[\s\S]*?flex-shrink:\s*0\s*!important;/);
  assert.match(cssHeader, /\.brand-list-name\s*\{[\s\S]*?overflow-x:\s*auto;[\s\S]*?text-overflow:\s*clip;/);
  assert.doesNotMatch(cssHeader, /\.brand-list-name[^{]*\{[^}]*text-overflow:\s*ellipsis/);
  assert.match(cssHeader, /#rename-agenda-name-input\s*\{[\s\S]*?overflow-x:\s*auto\s*!important;/);

  // 6. En-têtes de vue : défilement naturel (position: static), grille 3 zones sans débordement (overflow: hidden) et coexistence sélection multiple (sticky)
  assert.match(cssList, /\.view-header-bar\s*\{[\s\S]*?position:\s*static\s*!important;[\s\S]*?display:\s*grid\s*!important;[\s\S]*?white-space:\s*nowrap\s*!important;[\s\S]*?overflow:\s*hidden\s*!important;/);
  assert.match(cssList, /\.list-controls-bar\s*\{[\s\S]*?position:\s*static\s*!important;[\s\S]*?display:\s*grid\s*!important;[\s\S]*?white-space:\s*nowrap\s*!important;[\s\S]*?overflow:\s*hidden\s*!important;/);
  assert.doesNotMatch(cssList, /\.(?:view-header-bar|list-controls-bar)\s*\{[^}]*position:\s*sticky/);
  assert.match(cssList, /#selection-action-bar,\s*\.selection-actions-bar\s*\{[\s\S]*?position:\s*sticky\s*!important;/);
  assert.match(cssCal, /#view-cal-monthly\.active-view\s*\{[\s\S]*?overflow:\s*visible\s*!important;/);
  assert.match(cssCal, /#view-cal-weekly\.active-view:not\(\.is-zoomed\),\s*#view-cal-weekly\.active-view\.is-zoomed\s*\{[\s\S]*?overflow:\s*visible\s*!important;/);
});

test('Lot 5 (Besoin 2.2) : bindElementTitleExpandToggle bascule au clic/toucher et Enter/Espace mais ignore le scroll tactile (> 10px), le glisser-déposer et les contrôles imbriqués', async () => {
  const { bindElementTitleExpandToggle } = await import('../ui/views/surgicalAndProgressiveView');

  type Handler = (ev: any) => void;
  const listeners = new Map<string, Handler[]>();
  const fakeTitle: any = {
    dataset: { key: 'real:77' },
    closest: () => null,
    addEventListener(type: string, fn: Handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type)!.push(fn);
    },
  };
  const emit = (type: string, ev: Record<string, any> = {}) => {
    for (const fn of listeners.get(type) || []) {
      fn({
        type,
        target: fakeTitle,
        stopPropagation() {},
        preventDefault() {},
        ...ev,
      });
    }
  };

  let dragActive = false;
  const toggleCalls: boolean[] = [];
  bindElementTitleExpandToggle(fakeTitle as HTMLElement, {
    isDragActive: () => dragActive,
    onToggle: (isKeyboard) => {
      toggleCalls.push(isKeyboard);
    },
  });

  // 1. Simple clic / toucher court (< 10px) -> bascule (isKeyboard = false)
  emit('pointerdown', { clientX: 100, clientY: 120 });
  emit('pointermove', { clientX: 103, clientY: 124 });
  emit('click', { clientX: 103, clientY: 124 });
  assert.deepEqual(toggleCalls, [false]);

  // 2. Clavier Enter et Espace -> bascule (isKeyboard = true)
  emit('keydown', { key: 'Enter' });
  emit('keydown', { key: ' ' });
  emit('keydown', { key: 'Escape' });
  assert.deepEqual(toggleCalls, [false, true, true]);

  // 3. Geste de défilement tactile (pointermove > 10px ou touchmove > 10px) -> aucune bascule au relâchement
  emit('pointerdown', { clientX: 100, clientY: 100 });
  emit('pointermove', { clientX: 100, clientY: 126 });
  emit('click', { clientX: 100, clientY: 126 });
  assert.equal(toggleCalls.length, 3, 'Un mouvement pointermove > 10px ne doit pas déclencher la bascule');

  emit('touchstart', { touches: [{ clientX: 80, clientY: 200 }] });
  emit('touchmove', { touches: [{ clientX: 82, clientY: 225 }] });
  emit('click', { clientX: 82, clientY: 225 });
  assert.equal(toggleCalls.length, 3, 'Un scroll tactile touchmove > 10px ne doit pas déclencher la bascule');

  // 4. Glisser-déposer actif -> aucune bascule
  dragActive = true;
  emit('pointerdown', { clientX: 50, clientY: 50 });
  emit('click', { clientX: 50, clientY: 50 });
  assert.equal(toggleCalls.length, 3, 'Un glisser-déposer actif ne doit jamais basculer l’état développé');
  dragActive = false;

  // 5. Isolation stricte si la cible interne est un lien ou un bouton imbriqué
  const nestedLink: any = {
    closest: (sel: string) => (sel.includes('a') ? nestedLink : null),
  };
  emit('pointerdown', { clientX: 40, clientY: 40 });
  emit('click', { target: nestedLink });
  assert.equal(toggleCalls.length, 3, 'Un clic sur un lien/bouton imbriqué ne doit jamais basculer l’état développé');
});

test('Épuration et structuration 3 zones des barres d’en-tête des 5 vues, dates éditables sur 2 chiffres (4 chiffres en vue Annuelle), menus figés au scroll et fond blanc des cases terminé', async () => {
  const L = await import('../logic');
  assert.equal(L.formatTwoDigitYear(2026), '26');
  assert.equal(L.formatTwoDigitYear(2005), '05');
  assert.equal(L.formatDateShortYearFR('2026-12-05'), '05/12/26');
  assert.equal(L.formatDateShortYearFR('01/03/2026'), '01/03/26');
  assert.equal(L.formatDayHeaderShortYearFR('2026-12-05'), 'Sam. 05/12/26');

  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  for (const removedPrintBtnId of [
    'btn-list-print',
    'btn-daily-print',
    'btn-weekly-print',
    'btn-monthly-print',
    'btn-annual-print',
  ]) {
    assert.equal(
      indexHtml.includes(`id="${removedPrintBtnId}"`),
      false,
      `Le bouton d'impression #${removedPrintBtnId} doit être retiré de la barre d'en-tête de vue`
    );
  }
  // Vérifie la structure 3 zones (zoom à gauche, titre au centre, navigation à droite) sur les 5 vues
  assert.match(
    indexHtml,
    /<section id="view-list"[\s\S]*?<div class="view-header-left">\s*<div[^>]*id="list-zoom-bar"[\s\S]*?<div class="view-header-center">\s*<span[^>]*id="list-view-title"[^>]*>\(0\)<\/span>\s*<\/div>\s*<div class="view-header-right"/
  );
  for (const [secId, zoomId, titleId, navAttr] of [
    ['view-cal-monthly', 'monthly-zoom-bar', 'cal-monthly-title', 'view-monthly-nav'],
    ['view-cal-annual', 'annual-zoom-bar', 'cal-annual-title', 'view-annual-nav'],
    ['view-cal-weekly', 'weekly-zoom-bar', 'cal-weekly-title', 'view-weekly-nav'],
    ['view-cal-daily', 'daily-zoom-bar', 'cal-daily-title', 'view-daily-nav'],
  ] as const) {
    const secRegex = new RegExp(
      `<section id="${secId}"[\\s\\S]*?<div class="view-header-left">\\s*<div[^>]*id="${zoomId}"[\\s\\S]*?<div class="view-header-center">\\s*<div class="view-title" id="${titleId}">\\(0\\)<\\/div>\\s*<\\/div>\\s*<div class="view-nav-buttons view-header-right" data-menu-container="${navAttr}">`
    );
    assert.match(indexHtml, secRegex, `La vue #${secId} doit placer le zoom à gauche, le titre au centre et la navigation à droite`);
  }

  const listDailySrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/views/listAndDailyViews.ts'), 'utf8');
  const calSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/views/calendarViews.ts'), 'utf8');
  assert.match(listDailySrc, /viewTitleEl\.textContent\s*=\s*`\(\$\{visibleCount\}\)`/);
  assert.doesNotMatch(listDailySrc, /Carnet de Route \(\$\{visibleCount\}\)/);
  assert.match(listDailySrc, /const dayHeaderText = formatDayHeaderShortYearFR\(curDate\);/);
  assert.match(listDailySrc, /data-editable-view="daily"/);
  assert.match(listDailySrc, /class="cal-day-element-count view-header-count /);
  assert.doesNotMatch(listDailySrc, /clayIconSvg\('21B'/);

  assert.match(calSrc, /const monthLabel = `\$\{monthNames\[month\]\} \$\{formatTwoDigitYear\(year\)\}`;/);
  assert.match(calSrc, /data-editable-view="monthly"/);
  assert.match(calSrc, /data-editable-view="annual"/);
  assert.doesNotMatch(calSrc, /Calendrier Annuel \$\{year\}/);
  assert.match(calSrc, /<span class="view-header-prefix">Du<\/span> <button type="button" class="view-editable-date-trigger" data-editable-view="weekly"/);
  assert.doesNotMatch(calSrc, /au \$\{formatDateShortYearFR\(endOfWeek\)\}/);
  assert.doesNotMatch(calSrc, /Semaine du \$\{formatDate/);

  const css01 = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/01-themes-and-base.css'), 'utf8');
  const css02 = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/02-header-and-popovers.css'), 'utf8');
  const css03 = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/03-list-and-hierarchy.css'), 'utf8');
  assert.match(css01, /body\s*\{[\s\S]*?padding-top:\s*var\(--app-header-height,\s*52px\);/);
  assert.match(css02, /header\.app-header\s*\{[\s\S]*?position:\s*fixed\s*!important;[\s\S]*?top:\s*0\s*!important;[\s\S]*?left:\s*0\s*!important;[\s\S]*?right:\s*0\s*!important;/);
  assert.match(css03, /\.view-header-bar\s*\{[\s\S]*?position:\s*static\s*!important;/);
  assert.match(css03, /\.list-controls-bar\s*\{[\s\S]*?position:\s*static\s*!important;/);
  assert.match(css03, /\.view-title \.cal-day-element-count,\s*\.view-header-count\s*\{[\s\S]*?font-size:\s*inherit\s*!important;/);
  assert.match(css03, /\.element-check-complete\s*\{[\s\S]*?background-color:\s*#ffffff\s*!important;/);
  assert.match(css03, /\.element-check-complete:checked\s*\{[\s\S]*?background-color:\s*#ffffff\s*!important;/);
  assert.match(css03, /\.cal-subelement-check-complete\s*\{[\s\S]*?background-color:\s*#ffffff\s*!important;/);
});

test('Édition directe des dates d’en-tête : parseEditableDayInput, parseEditableMonthInput, parseEditableYearInput et recalage snapIsoToWeekStart (Lundi / Dimanche)', async () => {
  const L = await import('../logic');

  // Années (4 chiffres et 2 chiffres autorisés ou refusés selon le mode)
  assert.equal(L.expandTwoDigitYear(26), 2026);
  assert.equal(L.expandTwoDigitYear(99), 1999);
  assert.equal(L.parseEditableYearInput('2026', false), 2026);
  assert.equal(L.parseEditableYearInput('26', false), null);
  assert.equal(L.parseEditableYearInput('26', true), 2026);
  assert.equal(L.parseEditableYearInput('1850', true), null);

  // Jours (ISO, JJ/MM/AA, JJ/MM/AAAA, préfixes FR "Sam. 05/12/26 (auj.)" et "Du 30/11/26")
  assert.deepEqual(L.parseEditableDayInput('2026-12-05'), {
    y: 2026,
    m: 12,
    d: 5,
    iso: '2026-12-05',
  });
  assert.deepEqual(L.parseEditableDayInput('Sam. 05/12/26 (auj.)'), {
    y: 2026,
    m: 12,
    d: 5,
    iso: '2026-12-05',
  });
  assert.deepEqual(L.parseEditableDayInput('Du 30/11/26'), {
    y: 2026,
    m: 11,
    d: 30,
    iso: '2026-11-30',
  });
  assert.equal(L.parseEditableDayInput('31/02/26'), null);

  // Mois (nom français + 2 ou 4 chiffres, MM/AA, YYYY-MM)
  assert.deepEqual(L.parseEditableMonthInput('Novembre 26'), { y: 2026, m: 11 });
  assert.deepEqual(L.parseEditableMonthInput('février 2028'), { y: 2028, m: 2 });
  assert.deepEqual(L.parseEditableMonthInput('08/27'), { y: 2027, m: 8 });
  assert.deepEqual(L.parseEditableMonthInput('2026-12'), { y: 2026, m: 12 });
  assert.equal(L.parseEditableMonthInput('13/26'), null);

  // Recalage automatique au 1er jour de la semaine configurée (Lundi vs Dimanche)
  // Mercredi 16/12/2026 -> Lundi 14/12/2026 (si Lundi) ou Dimanche 13/12/2026 (si Dimanche)
  assert.equal(L.snapIsoToWeekStart('2026-12-16', 'Lundi'), '2026-12-14');
  assert.equal(L.snapIsoToWeekStart('2026-12-16', 'Dimanche'), '2026-12-13');
  // Dimanche 06/12/2026 -> Lundi 30/11/2026 (si Lundi, franchissement de mois) ou Dimanche 06/12/2026 (si Dimanche)
  assert.equal(L.snapIsoToWeekStart('2026-12-06', 'Lundi'), '2026-11-30');
  assert.equal(L.snapIsoToWeekStart('2026-12-06', 'Dimanche'), '2026-12-06');
  // Franchissement d'année : Vendredi 02/01/2026 -> Lundi 29/12/2025
  assert.equal(L.snapIsoToWeekStart('2026-01-02', 'Lundi'), '2025-12-29');
});

test('Icônes d’installation PWA / natives haute résolution (192×192, 512×512, maskable, 180×180, ICO, SVG) et nouveau logo principal HD autonome (#brand-logo)', () => {
  const rootDir = process.cwd();
  const readPngDimensions = (relPath: string): { width: number; height: number; bytes: number } => {
    const buf = fs.readFileSync(path.resolve(rootDir, relPath));
    // Signature PNG standard : 89 50 4E 47 0D 0A 1A 0A + chunk IHDR
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${relPath} doit être un vrai PNG binaire`);
    assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', `${relPath} doit débuter par un en-tête IHDR`);
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
      bytes: buf.length,
    };
  };

  assert.deepEqual(
    { w: readPngDimensions('public/pwa-192x192.png').width, h: readPngDimensions('public/pwa-192x192.png').height },
    { w: 192, h: 192 }
  );
  assert.deepEqual(
    { w: readPngDimensions('public/pwa-512x512.png').width, h: readPngDimensions('public/pwa-512x512.png').height },
    { w: 512, h: 512 }
  );
  assert.deepEqual(
    {
      w: readPngDimensions('public/pwa-maskable-512x512.png').width,
      h: readPngDimensions('public/pwa-maskable-512x512.png').height,
    },
    { w: 512, h: 512 }
  );
  assert.deepEqual(
    { w: readPngDimensions('public/apple-touch-icon.png').width, h: readPngDimensions('public/apple-touch-icon.png').height },
    { w: 180, h: 180 }
  );

  const icoBuf = fs.readFileSync(path.resolve(rootDir, 'public/favicon.ico'));
  assert.equal(icoBuf.readUInt16LE(0), 0);
  assert.equal(icoBuf.readUInt16LE(2), 1, 'public/favicon.ico doit être un binaire ICO valide');
  assert.equal(icoBuf.readUInt16LE(4), 3, 'public/favicon.ico doit embarquer 3 résolutions (16, 32, 48)');

  const iconSvg = fs.readFileSync(path.resolve(rootDir, 'public/icon.svg'), 'utf8');
  assert.match(iconSvg, /viewBox="0 0 512 512"[\s\S]*data:image\/png;base64,/);

  const manifest = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'public/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.icons.length, 3);
  assert.deepEqual(
    manifest.icons.map((ic: { sizes: string; purpose: string }) => `${ic.sizes}:${ic.purpose}`),
    ['192x192:any', '512x512:any', '512x512:maskable']
  );

  const indexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  assert.match(indexHtml, /<link\s+rel="manifest"\s+href="\.\/manifest\.webmanifest"\s*\/>/);
  assert.match(indexHtml, /<link\s+rel="apple-touch-icon"\s+sizes="180x180"\s+href="data:image\/png;base64,[^"]+"\s*\/>/);
  assert.match(indexHtml, /<link\s+rel="icon"\s+type="image\/png"\s+sizes="48x48"\s+href="data:image\/png;base64,[^"]+"\s*\/>/);

  const brandLogoMatch = indexHtml.match(/<div[^>]*id="brand-logo"[^>]*>[\s\S]*?<div class="brand-logo-tooltip">/);
  assert.ok(brandLogoMatch, '#brand-logo doit être présent dans l’en-tête');
  assert.match(
    brandLogoMatch[0],
    /<div class="brand-logo-icon"><svg class="brand-logo-hd-svg" viewBox="4\.5 4\.5 55\.5 55\.5" aria-hidden="true" focusable="false">[\s\S]*?<image href="data:image\/webp;base64,[^"]+"/
  );
  assert.doesNotMatch(brandLogoMatch[0], /https?:\/\//i, '#brand-logo doit rester 100 % autonome hors-ligne');
});

test('Lot 2 OneDrive — Onglet dédié « Microsoft OneDrive », logo vectoriel 4 carrés Microsoft, aide Client ID SPA, conseils de dossiers partagés collègues et respect strict des plafonds et verrouillages', () => {
  const rootDir = process.cwd();
  const indexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const envExample = fs.readFileSync(path.resolve(rootDir, '.env.example'), 'utf8');
  const modalsCss = fs.readFileSync(path.resolve(rootDir, 'src/styles/05-modals-forms-media.css'), 'utf8');
  const storageModalTs = fs.readFileSync(
    path.resolve(rootDir, 'src/ui/modals/storageVaultAndConflictModals.ts'),
    'utf8'
  );

  // 1. Plafond strict < 2 700 lignes sur index.html et déclaration .env.example sans secret
  const indexLineCount = indexHtml.split('\n').length;
  assert.ok(
    indexLineCount < 2700,
    `index.html doit rester strictement sous 2 700 lignes (actuel : ${indexLineCount})`
  );
  assert.match(envExample, /^#\s*VITE_ONEDRIVE_CLIENT_ID=""/m);
  assert.doesNotMatch(envExample, /^VITE_ONEDRIVE_CLIENT_ID\s*=/m);
  assert.doesNotMatch(envExample, /^\s*[A-Z0-9_]*CLIENT_SECRET\s*=/im);

  // 2. Les 3 onglets opérationnels (fsa, cloud, onedrive) sont actifs côte à côte, et browser/php/webdav restent verrouillés
  for (const activeTab of ['fsa', 'cloud', 'onedrive']) {
    const tabMatch = indexHtml.match(
      new RegExp(`<button[^>]*data-storage-mode-tab="${activeTab}"[^>]*>`)
    );
    assert.ok(tabMatch, `L'onglet [data-storage-mode-tab="${activeTab}"] doit exister`);
    assert.doesNotMatch(
      tabMatch[0],
      /\bdisabled\b|is-untested-option-locked/,
      `L'onglet ${activeTab} doit être actif et déverrouillé`
    );
  }
  for (const lockedTab of ['browser', 'php', 'webdav']) {
    const tabMatch = indexHtml.match(
      new RegExp(`<button[^>]*data-storage-mode-tab="${lockedTab}"[^>]*>`)
    );
    assert.ok(tabMatch, `L'onglet verrouillé [data-storage-mode-tab="${lockedTab}"] doit être présent`);
    assert.match(tabMatch[0], /\bdisabled\b/);
    assert.match(tabMatch[0], /is-untested-option-locked/);
  }
  assert.match(indexHtml, /id="storage-vault-frame-2"[^>]*is-untested-option-locked/);

  // 3. Panneau #storage-mode-panel-onedrive complet + SVG officiel 4 carrés Microsoft 100 % inline
  for (const requiredId of [
    'storage-mode-panel-onedrive',
    'onedrive-connection-status-card',
    'onedrive-account-identity',
    'onedrive-target-folder-badge',
    'onedrive-folder-kind-label',
    'onedrive-last-sync-label',
    'onedrive-sync-state-label',
    'onedrive-error-diagnostic-box',
    'onedrive-error-diagnostic-text',
    'btn-onedrive-reconnect-oauth',
    'btn-copy-onedrive-diagnostic',
    'btn-onedrive-ms-signin',
    'btn-onedrive-sync-now',
    'btn-onedrive-disconnect',
    'storage-onedrive-folder-input',
    'storage-onedrive-client-id-input',
    'onedrive-client-id-help',
    'onedrive-redirect-uri-display',
    'btn-copy-onedrive-redirect-uri',
    'onedrive-advanced-oauth-details',
    'storage-onedrive-profile-id-input',
    'btn-onedrive-switch-profile',
    'storage-onedrive-token-input',
    'btn-onedrive-connect-now',
    'btn-startup-onedrive-signin',
  ]) {
    assert.ok(
      indexHtml.includes(`id="${requiredId}"`),
      `#${requiredId} doit être déclaré dans index.html`
    );
  }
  for (const msHex of ['#F25022', '#7FBA00', '#00A4EF', '#FFB900']) {
    assert.ok(
      indexHtml.includes(`fill="${msHex}"`),
      `Le logo SVG Microsoft doit embarquer le carré officiel ${msHex}`
    );
  }

  // 4. Conseils de partage entre collègues sur les deux panneaux Cloud + styles sans scale() ni emoji corbeille
  const sharedTips = indexHtml.match(/class="cloud-shared-folder-tip"/g) || [];
  assert.ok(
    sharedTips.length >= 2,
    'Les onglets Google Drive et Microsoft OneDrive doivent chacun afficher le guide de dossier partagé entre collègues'
  );
  const msBtnCssBlock = modalsCss.slice(modalsCss.indexOf('.ms-signin-button'));
  assert.match(msBtnCssBlock, /\.ms-signin-button\s*\{/);
  assert.match(msBtnCssBlock, /\.cloud-shared-folder-tip\s*\{/);
  assert.doesNotMatch(
    msBtnCssBlock,
    /scale\s*\(/i,
    'Aucun effet scale() autorisé sur .ms-signin-button et ses états hover/active/focus'
  );
  assert.doesNotMatch(storageModalTs, /\bsous-tâche|\btâches?\b/i);
  assert.equal(storageModalTs.includes('🗑️'), false);
});

test('Lot 2 OneDrive — Indicateurs d’en-tête découplés (dossier personnel vs dossier partagé par un collègue, jeton expiré), persistance Client ID localStorage et bascule 1-clic entre fournisseurs Cloud', async () => {
  // 1. Persistance localStorage du Client ID Microsoft SPA
  const prevLs = (globalThis as Record<string, unknown>).localStorage;
  const memLs = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => (memLs.has(k) ? memLs.get(k)! : null),
    setItem: (k: string, v: string) => {
      memLs.set(k, String(v));
    },
    removeItem: (k: string) => {
      memLs.delete(k);
    },
  };

  try {
    writeSavedOneDriveClientId('  11111111-2222-3333-4444-555555555555  ');
    assert.equal(getConfiguredOneDriveClientId(), '11111111-2222-3333-4444-555555555555');
    writeSavedOneDriveClientId('');
    assert.equal(getConfiguredOneDriveClientId(), '');

    // 2. Détails d'emplacement OneDrive personnel vs dossier partagé par un collègue
    const personalLoc = resolveStorageLocationDetails('cloud', {
      mode: 'cloud',
      cloud: {
        provider: 'onedrive',
        rootFolderName: 'Mes-agendas_autonomes',
        accessToken: 'tok_pers',
        accountEmail: 'alice@outlook.com',
        cachedOneDriveRootTarget: {
          kind: 'personalPath',
          cleanPath: 'Mes-agendas_autonomes',
          isShared: false,
        },
      },
    });
    assert.equal(personalLoc.folderName, 'Mes-agendas_autonomes');
    assert.equal(
      personalLoc.fullPath,
      'https://graph.microsoft.com/v1.0/me/drive/root:/Mes-agendas_autonomes (Microsoft OneDrive · alice@outlook.com)'
    );
    const personalTooltip = formatHeaderAuthTooltip({
      connected: true,
      mode: 'cloud',
      modeLabel: 'Microsoft OneDrive',
      ...personalLoc,
    });
    assert.match(personalTooltip, /^Connecté — Dossier : Mes-agendas_autonomes — Chemin : https:\/\/graph\.microsoft\.com\/v1\.0\/me\/drive\/root:\/Mes-agendas_autonomes \(Microsoft OneDrive · alice@outlook\.com\)$/);

    const sharedLoc = resolveStorageLocationDetails('cloud', {
      mode: 'cloud',
      cloud: {
        provider: 'onedrive',
        rootFolderName: 'Equipe_Projet_2026',
        accessToken: 'tok_shared',
        accountEmail: 'bruno@entreprise.fr',
        cachedOneDriveRootTarget: {
          kind: 'driveItem',
          driveId: 'DRV_COLLEGUE_99',
          itemId: 'ITM_DOSSIER_42',
          folderName: 'Equipe_Projet_2026',
          isShared: true,
        },
      },
    });
    assert.equal(sharedLoc.folderName, 'Equipe_Projet_2026');
    assert.equal(
      sharedLoc.fullPath,
      'https://graph.microsoft.com/v1.0/drives/DRV_COLLEGUE_99/items/ITM_DOSSIER_42 (Microsoft OneDrive · dossier partagé · bruno@entreprise.fr)'
    );

    // 3. Découplage strict #btn-header-auth / #header-sync-badge sur expiration de jeton OneDrive
    const prevDoc = (globalThis as Record<string, unknown>).document;
    const prevWin = (globalThis as Record<string, unknown>).window;
    const makeClassList = () => {
      const set = new Set<string>();
      return {
        add: (...cls: string[]) => cls.forEach((c) => set.add(c)),
        remove: (...cls: string[]) => cls.forEach((c) => set.delete(c)),
        toggle: (c: string, force?: boolean) => {
          const next = force === undefined ? !set.has(c) : Boolean(force);
          if (next) set.add(c);
          else set.delete(c);
          return next;
        },
        contains: (c: string) => set.has(c),
      };
    };
    const syncBadgeEl: any = {
      id: 'header-sync-badge',
      title: '',
      innerHTML: '',
      dataset: {},
      classList: makeClassList(),
      attrs: new Map<string, string>(),
      getAttribute(k: string) {
        return this.attrs.get(k) ?? null;
      },
      setAttribute(k: string, v: string) {
        this.attrs.set(k, v);
      },
      removeAttribute(k: string) {
        this.attrs.delete(k);
      },
      querySelector() {
        return null;
      },
      append() {},
      appendChild() {},
    };
    const authBtnEl: any = {
      id: 'btn-header-auth',
      title: '',
      classList: makeClassList(),
      attrs: new Map<string, string>(),
      getAttribute(k: string) {
        return this.attrs.get(k) ?? null;
      },
      setAttribute(k: string, v: string) {
        this.attrs.set(k, v);
      },
    };
    (globalThis as Record<string, unknown>).document = {
      querySelectorAll: (sel: string) => (sel.includes('header-sync-badge') ? [syncBadgeEl] : []),
      getElementById: (id: string) => (id === 'btn-header-auth' ? authBtnEl : null),
      createElement: () => ({ className: '', textContent: '', setAttribute() {} }),
    };
    (globalThis as Record<string, unknown>).window = {
      OfflineDB: {
        getSyncHealth: () => ({ localSaveOk: true, lastLocalSaveError: null }),
      },
      StandaloneStorage: {
        STORAGE_MODE_LABELS: { cloud: 'Cloud OAuth2' },
        getActiveConfigSnapshot: () => ({
          mode: 'cloud',
          cloud: {
            provider: 'onedrive',
            rootFolderName: 'Equipe_Projet_2026',
            accountEmail: 'bruno@entreprise.fr',
            cachedOneDriveRootTarget: {
              kind: 'driveItem',
              driveId: 'DRV_COLLEGUE_99',
              itemId: 'ITM_DOSSIER_42',
              folderName: 'Equipe_Projet_2026',
              isShared: true,
            },
          },
        }),
      },
    };
    try {
      updateHeaderSyncBadge({
        mode: 'cloud',
        state: 'idle',
        online: true,
        syncing: false,
        pendingCount: 2,
        pendingOperations: 2,
        usingOfflineFallback: true,
        lastSyncedAt: null,
        lastError: null,
        badgeColor: 'orange',
        badgeCode: 'auth_renewal_required',
        badgeLabel: '',
        authRenewalRequired: true,
        authRenewalMessage: '',
        connectedAccountEmail: 'bruno@entreprise.fr',
      } as any);
      assert.equal(authBtnEl.classList.contains('is-auth-disconnected'), true);
      assert.equal(authBtnEl.classList.contains('is-auth-ok'), false);
      assert.equal(
        authBtnEl.title,
        'Non connecté — Dossier : Equipe_Projet_2026 — Chemin : https://graph.microsoft.com/v1.0/drives/DRV_COLLEGUE_99/items/ITM_DOSSIER_42 (Microsoft OneDrive · dossier partagé · bruno@entreprise.fr) (autorisation requise)'
      );
      assert.equal(syncBadgeEl.classList.contains('sync-unsynced'), true);
      assert.equal(
        syncBadgeEl.title,
        'Jeton Microsoft OneDrive expiré — modifications conservées localement (cliquez pour reconnecter)'
      );
    } finally {
      (globalThis as Record<string, unknown>).document = prevDoc;
      (globalThis as Record<string, unknown>).window = prevWin;
    }

    // 4. Bascule 1-clic entre sessions sauvegardées Google Drive et Microsoft OneDrive sans ressaisie OAuth
    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes('googleapis.com/drive/v3/about')) {
        return new Response(
          JSON.stringify({
            user: {
              emailAddress: 'alice@gmail.com',
              displayName: 'Alice G',
              permissionId: 'gd_uid_1',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('googleapis.com/drive/v3/files')) {
        return new Response(JSON.stringify({ files: [{ id: 'gd_root_1', name: 'Mes-agendas_autonomes' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('graph.microsoft.com/v1.0/me') && !u.includes('/drive/')) {
        return new Response(
          JSON.stringify({
            id: 'od_uid_1',
            displayName: 'Alice M',
            mail: 'alice@outlook.com',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('graph.microsoft.com/v1.0/me/drive/root:/Mes-agendas_autonomes')) {
        return new Response(
          JSON.stringify({ id: 'od_root_1', name: 'Mes-agendas_autonomes', folder: {} }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ value: [], files: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const engine = new StorageEngine();
    try {
      await engine.connectGoogleDriveAccount({
        accessToken: 'gd_tok_active',
        tokenExpiresAt: Date.now() + 3600_000,
        rootFolderName: 'Mes-agendas_autonomes',
        profileId: 'default',
        persistence: { mode: 'quick' },
      });
      await engine.connectPersonalOneDrive({
        accessToken: 'od_tok_active',
        refreshToken: 'od_ref_active',
        tokenExpiresAt: Date.now() + 3600_000,
        clientId: 'client_spa_1',
        rootFolderName: 'Mes-agendas_autonomes',
        profileId: 'default',
        persistence: { mode: 'quick' },
      });
      assert.equal(engine.vault.getUnlockedConfig()?.cloud?.provider, 'onedrive');
      assert.equal(engine.getStatus().connectedAccountEmail, 'alice@outlook.com');

      const switchedToGdrive = await engine.activateSavedCloudProvider('gdrive', 'default', {
        mode: 'quick',
      });
      assert.equal(switchedToGdrive, true);
      assert.equal(engine.vault.getUnlockedConfig()?.cloud?.provider, 'gdrive');
      assert.equal(engine.getStatus().connectedAccountEmail, 'alice@gmail.com');

      const switchedBackToOneDrive = await engine.activateSavedCloudProvider('onedrive', 'default', {
        mode: 'quick',
      });
      assert.equal(switchedBackToOneDrive, true);
      assert.equal(engine.vault.getUnlockedConfig()?.cloud?.provider, 'onedrive');
      assert.equal(engine.getStatus().connectedAccountEmail, 'alice@outlook.com');
    } finally {
      await engine.resetVault({ clearLocalMirror: true }).catch(() => {});
      globalThis.fetch = prevFetch;
    }
  } finally {
    (globalThis as Record<string, unknown>).localStorage = prevLs;
  }
});

test('v1.8.0.4 : Mode Avion PWA (public/sw.js + PWAManager) — Pré-cache hors-ligne, contournement strict OAuth/Cloud REST et bannière d’installation intégrée', async () => {
  const rootDir = process.cwd();
  const swSource = fs.readFileSync(path.resolve(rootDir, 'public/sw.js'), 'utf8');
  assert.equal(/tâche/i.test(swSource), false, 'Zéro mot interdit dans public/sw.js');

  const pwaMod = await import('../pwaManager.ts');

  // 1. Règles d'éligibilité Service Worker (HTTPS & localhost autorisés, file:// et HTTP distant exclus)
  assert.equal(
    pwaMod.canRegisterOfflineServiceWorker(
      { protocol: 'https:', hostname: 'agendas.exemple.fr' },
      { serviceWorker: {} }
    ),
    true
  );
  assert.equal(
    pwaMod.canRegisterOfflineServiceWorker(
      { protocol: 'http:', hostname: 'localhost' },
      { serviceWorker: {} }
    ),
    true
  );
  assert.equal(
    pwaMod.canRegisterOfflineServiceWorker(
      { protocol: 'file:', hostname: '' },
      { serviceWorker: {} }
    ),
    false
  );
  assert.equal(
    pwaMod.canRegisterOfflineServiceWorker(
      { protocol: 'http:', hostname: '192.168.1.42' },
      { serviceWorker: {} }
    ),
    false
  );

  // 2. Détection iPhone / iPad / iPadOS vs Desktop Mac
  assert.equal(
    pwaMod.detectIosInstallableBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
      'iPhone',
      5
    ),
    true
  );
  assert.equal(
    pwaMod.detectIosInstallableBrowser(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
      'MacIntel',
      5
    ),
    true
  );
  assert.equal(
    pwaMod.detectIosInstallableBrowser(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      'MacIntel',
      0
    ),
    false
  );

  // 3. Simulation complète du Service Worker en Mode Avion et contournement OAuth / Cloud REST
  const vm = await import('node:vm');
  const listeners = new Map<string, Array<(ev: any) => void>>();
  const cacheBuckets = new Map<string, Map<string, Response>>();
  let skipWaitingCalled = false;
  let clientsClaimCalled = false;
  let simulatedOnline = true;
  let networkCalls = 0;

  const normalizeCacheKey = (reqOrUrl: Request | string): string => {
    const raw = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
    return new URL(raw, 'https://agendas.exemple.fr/').href;
  };

  const mockCaches = {
    async open(name: string) {
      let bucket = cacheBuckets.get(name);
      if (!bucket) {
        bucket = new Map<string, Response>();
        cacheBuckets.set(name, bucket);
      }
      return {
        async put(reqOrUrl: Request | string, resp: Response) {
          bucket!.set(normalizeCacheKey(reqOrUrl), resp.clone());
        },
        async add(url: string) {
          const r = await mockFetch(url);
          bucket!.set(normalizeCacheKey(url), r.clone());
        },
        async match(reqOrUrl: Request | string) {
          const hit = bucket!.get(normalizeCacheKey(reqOrUrl));
          return hit ? hit.clone() : undefined;
        },
      };
    },
    async keys() {
      return Array.from(cacheBuckets.keys());
    },
    async delete(name: string) {
      return cacheBuckets.delete(name);
    },
  };

  const mockFetch = async (input: Request | string): Promise<Response> => {
    networkCalls += 1;
    if (!simulatedOnline) {
      throw new TypeError('Failed to fetch (Airplane Mode)');
    }
    const href = normalizeCacheKey(input);
    if (href.endsWith('/') || href.endsWith('/index.html')) {
      return new Response(
        '<!DOCTYPE html><html><head><title>Offline Ready</title></head><body><script type="module" src="/src/appEntry.ts"></script>OK</body></html>',
        {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8', Vary: 'Origin' },
        }
      );
    }
    if (href.endsWith('/src/appEntry.ts')) {
      return new Response('import { boot } from "/src/ui/bootstrapApp.ts";\nboot();\n', {
        status: 200,
        headers: { 'Content-Type': 'application/javascript; charset=utf-8', Vary: '*' },
      });
    }
    if (href.endsWith('/src/ui/bootstrapApp.ts')) {
      return new Response('export function boot() { return "booted-offline"; }\n', {
        status: 200,
        headers: { 'Content-Type': 'application/javascript; charset=utf-8', Vary: 'Origin' },
      });
    }
    return new Response('asset-ok', { status: 200 });
  };

  const swSelf: Record<string, any> = {
    location: new URL('https://agendas.exemple.fr/sw.js'),
    get navigator() {
      return { onLine: simulatedOnline };
    },
    skipWaiting: async () => {
      skipWaitingCalled = true;
    },
    clients: {
      claim: async () => {
        clientsClaimCalled = true;
      },
    },
    addEventListener(type: string, cb: (ev: any) => void) {
      const list = listeners.get(type) || [];
      list.push(cb);
      listeners.set(type, list);
    },
  };

  vm.runInNewContext(swSource, {
    self: swSelf,
    caches: mockCaches,
    fetch: mockFetch,
    URL,
    Headers,
    Response,
    Request,
    setTimeout,
    clearTimeout,
  });

  // Exécuter install + activate (pré-cache + découverte automatique du graphe ESM + purge d'un ancien cache obsolète)
  cacheBuckets.set('mes-agendas-autonomes-pwa-v1.0.0.0-old', new Map());
  const waitPromises: Promise<unknown>[] = [];
  for (const fn of listeners.get('install') || []) {
    fn({ waitUntil: (p: Promise<unknown>) => waitPromises.push(p) });
  }
  await Promise.all(waitPromises);
  assert.equal(skipWaitingCalled, true);

  waitPromises.length = 0;
  for (const fn of listeners.get('activate') || []) {
    fn({ waitUntil: (p: Promise<unknown>) => waitPromises.push(p) });
  }
  await Promise.all(waitPromises);
  assert.equal(clientsClaimCalled, true);
  assert.equal(cacheBuckets.has('mes-agendas-autonomes-pwa-v1.0.0.0-old'), false);

  // Vérifier le contournement strict des appels OAuth / Cloud REST / POST / PHP Bridge
  const bypassedTargets = [
    new Request('https://www.googleapis.com/drive/v3/files', { method: 'GET' }),
    new Request('https://graph.microsoft.com/v1.0/me/drive/root', { method: 'GET' }),
    new Request('https://login.microsoftonline.com/common/oauth2/v2.0/token', { method: 'POST' }),
    new Request('https://agendas.exemple.fr/storage_bridge.php?action=ping', { method: 'GET' }),
    new Request('https://agendas.exemple.fr/api/health', { method: 'GET' }),
  ];
  for (const req of bypassedTargets) {
    let intercepted = false;
    for (const fn of listeners.get('fetch') || []) {
      fn({
        request: req,
        respondWith: () => {
          intercepted = true;
        },
      });
    }
    assert.equal(intercepted, false, `La requête ${req.url} ne doit jamais être interceptée par sw.js`);
  }

  // Basculer en Mode Avion (onLine = false) et vérifier que la navigation ET les sous-modules ESM répondent sans réseau
  simulatedOnline = false;
  const callsBeforeOfflineNav = networkCalls;
  let navResponsePromise = null as Promise<Response> | null;
  const offlineNavReq = {
    url: 'https://agendas.exemple.fr/?autostart=1',
    method: 'GET',
    mode: 'navigate',
    destination: 'document',
    cache: 'default',
    headers: new Headers({ accept: 'text/html' }),
  };
  for (const fn of listeners.get('fetch') || []) {
    fn({
      request: offlineNavReq,
      respondWith: (p: Promise<Response>) => {
        navResponsePromise = p;
      },
    });
  }
  if (!navResponsePromise) {
    assert.fail('La navigation hors-ligne doit être prise en charge par sw.js');
  }
  const offlineResp: Response = await navResponsePromise;
  assert.equal(offlineResp.status, 200);
  const offlineHtml = await offlineResp.text();
  assert.match(offlineHtml, /Offline Ready/);

  let esmResponsePromise = null as Promise<Response> | null;
  const offlineEsmReq = new Request('https://agendas.exemple.fr/src/ui/bootstrapApp.ts', {
    method: 'GET',
    headers: { Origin: 'https://agendas.exemple.fr' },
  });
  for (const fn of listeners.get('fetch') || []) {
    fn({
      request: offlineEsmReq,
      respondWith: (p: Promise<Response>) => {
        esmResponsePromise = p;
      },
    });
  }
  if (!esmResponsePromise) {
    assert.fail('Le module ESM hors-ligne doit être servi par sw.js');
  }
  const offlineEsmResp: Response = await esmResponsePromise;
  assert.equal(offlineEsmResp.status, 200);
  assert.equal(offlineEsmResp.headers.get('Vary'), 'Origin');
  assert.match(await offlineEsmResp.text(), /booted-offline/);
  assert.equal(networkCalls, callsBeforeOfflineNav, 'Zéro requête réseau émise en mode avion explicite');

  // 4. Vérification du flux UI d'installation PWA (beforeinstallprompt -> acceptation -> masquage standalone)
  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevWin = (globalThis as Record<string, unknown>).window;
  try {
    const makeMount = (id: string) => {
      const attrs = new Map<string, string>([['hidden', '']]);
      return {
        id,
        innerHTML: '',
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        removeAttribute: (k: string) => attrs.delete(k),
        hasAttribute: (k: string) => attrs.has(k),
        addEventListener: () => {},
      };
    };
    const menuBannerEl = makeMount('pwa-install-banner');
    const storageBoxEl = makeMount('storage-pwa-offline-box');

    (globalThis as Record<string, unknown>).window = {
      location: {
        protocol: 'https:',
        hostname: 'agendas.exemple.fr',
        href: 'https://agendas.exemple.fr/',
        origin: 'https://agendas.exemple.fr',
      },
      matchMedia: () => ({ matches: false }),
    };
    (globalThis as Record<string, unknown>).document = {
      getElementById: (id: string) =>
        id === 'pwa-install-banner'
          ? menuBannerEl
          : id === 'storage-pwa-offline-box'
            ? storageBoxEl
            : null,
    };

    let promptInvoked = false;
    pwaMod.setDeferredInstallPromptForTesting(
      {
        prompt: async () => {
          promptInvoked = true;
        },
        userChoice: Promise.resolve({ outcome: 'accepted' as const }),
      } as any,
      { installed: false, swReady: true, guideOpen: false }
    );

    assert.equal(menuBannerEl.hasAttribute('hidden'), false);
    assert.match(menuBannerEl.innerHTML, /id="btn-pwa-install-app"/);
    assert.match(menuBannerEl.innerHTML, /Cache mode avion prêt/);
    assert.equal(/tâche/i.test(menuBannerEl.innerHTML), false);
    assert.equal(menuBannerEl.innerHTML.includes('🗑️'), false);

    const accepted = await pwaMod.triggerPwaInstallPrompt();
    assert.equal(accepted, true);
    assert.equal(promptInvoked, true);
    assert.equal(
      menuBannerEl.hasAttribute('hidden'),
      true,
      'La bannière du menu principal se masque automatiquement une fois installée en mode standalone'
    );
    assert.equal(storageBoxEl.hasAttribute('hidden'), false);
    assert.match(storageBoxEl.innerHTML, /Application installée sur cet appareil/);
  } finally {
    pwaMod.setDeferredInstallPromptForTesting(null, {
      installed: false,
      swReady: false,
      guideOpen: false,
    });
    (globalThis as Record<string, unknown>).document = prevDoc;
    (globalThis as Record<string, unknown>).window = prevWin;
  }
});



