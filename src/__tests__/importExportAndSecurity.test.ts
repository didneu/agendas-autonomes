import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  MemoryLocalStorage,
  buildTestParametres,
  readIndexHtmlWithStylesAndUi,
  readLogicAndDomainSources,
  readUiModulesSources,
} from './testHelpers.ts';
import {
  APP_VERSION,
  createDefaultReferenceTables,
  normalizeElementSchema,
  wasLegacySchemaMigrated,
  hasLegacyElementSchema,
  normalizeElementColumnMapping,
  normalizeElementFilename,
  detectCsvDelimiter,
  parseUniversalCsv,
  normalizeExcelDateValue,
  SPREADSHEET_IGNORE_COLUMN_VALUE,
  SPREADSHEET_TARGET_FIELDS,
  autoDetectAdvancedColumnMapping,
  buildColumnsAndRowObjectsFromMatrix,
  buildReadableSpreadsheetExportTable,
  decodeSpreadsheetCsvBytes,
  detectDateOrderHintFromSample,
  formatExplicitSpreadsheetPeriodicity,
  parseFlexibleSpreadsheetDate,
  parseRawCsvMatrix,
  parseSpreadsheetPeriodicityText,
  serializeReadableSpreadsheetToCsvWithBom,
  transformAdvancedSpreadsheetImport,
  ETAT_CYCLE_TEMPLATES,
  ensureReferenceTablesForElements,
  normalizeEnabledModuleIds,
  purgeModuleData,
  type Parametres,
  type AgendaElement,
  type Personne,
} from '../logic';
import { ExcelSync, parseParametresSheetRow } from '../excelSync';
import { GoogleSheetsSync } from '../googleSheetsSync';
import { ZipLocalSync } from '../zipLocalSync';
import {
  ADAPTIVE_SYNC_BACKOFF_STEPS_MS,
  ADAPTIVE_SYNC_MAX_IDLE_MS,
  CloudRestStorageAdapter,
  ComputeWorkerPool,
  CredentialVault,
  FsaStorageAdapter,
  LOW_POWER_INTERVAL_MULTIPLIER,
  PowerAndSyncGovernor,
  StandaloneIdbStore,
  StorageEngine,
  VaultInvalidPinError,
  appPowerGovernor,
  createInMemoryScriptWorkerForTest,
  type FsaDirectoryHandle,
  type FsaFileHandle,
  type StorageVaultConfig,
} from '../storageEngine';
import { shouldSuppressEscapeForHeaderState } from '../playfulLogoEscape';
import {
  BackupZipManager,
  GoogleSheetsHybridEngine,
  NativeZipEngine,
  importManualJsonFilesToStorage,
} from '../autonomousEngines';
import { StorageModeController } from '../storageModeController';
import { storageEngine as sharedStorageEngine } from '../standaloneCore';
import OfflineDB from '../offlineStorage';


test('Étape 2 & 3 — GoogleSheetsHybridEngine: file:// auto-detection & offline .csv UTF-8 BOM + .xlsx round-trip', async () => {
  const engine = new StorageEngine();
  const hybridFileEngine = new GoogleSheetsHybridEngine({
    storageEngine: engine,
    protocolOverride: 'file:',
  });

  assert.equal(hybridFileEngine.isLocalFileProtocol(), true);
  assert.equal(hybridFileEngine.getOperatingMode(), 'local_file_fallback');

  const sampleElements: AgendaElement[] = [
    {
      id_element: 10,
      selection: false,
      titre_element: 'Vérifier export CSV UTF-8 BOM accents éàç',
      date_prevue: '2026-11-22',
      priorite: 'Urgente',
      statut: 'Active',
      recursif: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
    },
  ];

  // Export CSV UTF-8 avec BOM (EF BB BF)
  const csvExp = hybridFileEngine.exportLocalSpreadsheet(sampleElements, {
    format: 'csv',
    agendaName: 'Travail',
    refTables: createDefaultReferenceTables(),
    triggerDownload: false,
  });
  assert.equal(csvExp.bytes[0], 0xef);
  assert.equal(csvExp.bytes[1], 0xbb);
  assert.equal(csvExp.bytes[2], 0xbf);

  const inspectedCsv = await hybridFileEngine.inspectLocalSpreadsheet({
    name: csvExp.filename,
    bytes: csvExp.bytes,
  });
  assert.equal(inspectedCsv.rows.length, 1);
  assert.equal(inspectedCsv.detectedMapping['titre_element'], 'titre_element');

  const integrated = hybridFileEngine.applyMappingAndIntegrate(
    [],
    inspectedCsv.rows,
    inspectedCsv.detectedMapping,
    'replace',
    createDefaultReferenceTables()
  );
  assert.equal(integrated.importedCount, 1);
  assert.equal(integrated.elements[0].titre_element, 'Vérifier export CSV UTF-8 BOM accents éàç');

  // Export .xlsx multi-onglets (Elements + 4 tables de référence)
  const xlsxExp = hybridFileEngine.exportLocalSpreadsheet(sampleElements, {
    format: 'xlsx',
    agendaName: 'Travail',
    refTables: createDefaultReferenceTables(),
    triggerDownload: false,
  });
  const inspectedXlsx = await hybridFileEngine.inspectLocalSpreadsheet({
    name: xlsxExp.filename,
    bytes: xlsxExp.bytes,
  });
  assert.ok(inspectedXlsx.sheetNames.includes('Elements'));
  assert.ok(inspectedXlsx.sheetNames.includes('Priorites'));
  assert.equal(inspectedXlsx.sheetNames.includes('Periodicites'), false, 'Ancienne feuille Periodicites supprimée des exports .xlsx');
  assert.equal(inspectedXlsx.rows.length, 1);
});

test('Étape 1 & 3 — NativeZipEngine round-trips binary ZIP archives and public/storage_bridge.php enforces Bearer auth & Path Traversal protection (v1.7.1.7)', async () => {
  const archive = await NativeZipEngine.createZip([
    { name: 'manifest.json', data: JSON.stringify({ type: 'single', version: '1.7.1.7' }) },
    { name: 'agenda_test.json', data: JSON.stringify({ agendaId: 'test', elements: [1, 2, 3] }) },
  ]);
  const extracted = await NativeZipEngine.extractZip(archive);
  assert.equal(extracted.size, 2);
  const parsedManifest = NativeZipEngine.readJson<{ version: string }>(extracted, 'manifest.json');
  assert.equal(parsedManifest?.version, '1.7.1.7');

  const phpPath = path.resolve(process.cwd(), 'public/storage_bridge.php');
  const phpSource = fs.readFileSync(phpPath, 'utf8');
  assert.match(phpSource, /STORAGE_BRIDGE_TOKEN/);
  assert.match(phpSource, new RegExp(`'version'\\s*=>\\s*'${APP_VERSION.replace(/\./g, '\\.')}'`));
  assert.match(phpSource, /Bearer/i);
  assert.match(phpSource, /basename\(/);
  assert.match(phpSource, /writeBinary/);
  assert.match(phpSource, /listBackups/);
  assert.match(phpSource, /deleteBackup/);
});

test('Étape 5 — normalizeElementSchema, StorageEngine resave, BackupZipManager, ZipLocalSync & source refactoring', async () => {
  const memLs = new MemoryLocalStorage();
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    // 1. Migration à la volée via normalizeElementSchema(data)
    const legacyAgendaPayload = {
      schemaVersion: '1.6.3.2',
      agendaId: 'ancien',
      nom: 'Ancien Agenda',
      parametres: {
        liste_nom: 'Ancien Agenda',
        liste_fichier: 'taches.csv',
        nb_max_taches_jour: 8,
        task_color_criterion: 'priorite',
        custom_sort_config: {
          enabled: true,
          levels: [{ criterion: 'titre_task', direction: 'asc' }],
        },
        header_layout: {
          rows: {
            row1: ['hdr-total-tasks', 'hdr-new-task'],
            row2: [],
            row3: [],
          },
        },
      },
      taches: [
        {
          id_task: 101,
          titre_task: 'Élément parent migré',
          date_prevue: '2026-11-20',
          priorite: 'Haute',
          statut: 'Active',
          periode: 'Unique',
        },
        {
          id_task: 102,
          titre_task: 'Sous-élément migré via parent_task_id',
          parent_task_id: 101,
          date_prevue: '2026-11-20',
          priorite: 'Normale',
          statut: 'Active',
          periode: 'Unique',
        },
        {
          id_task: 103,
          titre_task: 'Sous-élément migré via id_tache_parente',
          id_tache_parente: 101,
          date_prevue: '2026-11-21',
          priorite: 'Basse',
          statut: 'Active',
          periode: 'Unique',
        },
      ],
    };

    assert.equal(hasLegacyElementSchema(legacyAgendaPayload), true);
    const normalizedAgenda = normalizeElementSchema(legacyAgendaPayload) as unknown as {
      elements: Array<Record<string, unknown>>;
      parametres: Record<string, unknown>;
    };
    assert.equal(wasLegacySchemaMigrated(normalizedAgenda), true);
    assert.equal(hasLegacyElementSchema(normalizedAgenda), false);
    assert.equal(normalizedAgenda.elements.length, 3);
    assert.equal(normalizedAgenda.elements[0].id_element, 101);
    assert.equal(normalizedAgenda.elements[0].titre_element, 'Élément parent migré');
    assert.equal(normalizedAgenda.elements[1].parent_element_id, 101);
    assert.equal(normalizedAgenda.elements[2].id_element_parent, 101);
    assert.equal(normalizedAgenda.parametres.nb_max_elements_jour, 8);
    assert.equal(normalizedAgenda.parametres.element_color_criterion, 'priorite');
    assert.equal(normalizedAgenda.parametres.liste_fichier, 'elements.csv');

    const legacyIndex = {
      schemaVersion: '1.6.3.2',
      activeAgendaId: 'ancien',
      agendas: [{ agendaId: 'ancien', nom: 'Ancien Agenda', file: 'agenda_ancien.json', revision: 1, taskCount: 3 }],
    };
    const normalizedIndex = normalizeElementSchema(legacyIndex) as unknown as {
      agendas: Array<{ elementCount?: number; taskCount?: number }>;
    };
    assert.equal(wasLegacySchemaMigrated(normalizedIndex), true);
    assert.equal(normalizedIndex.agendas[0].elementCount, 3);
    assert.equal(normalizedIndex.agendas[0].taskCount, undefined);

    // Mapping tableur & noms de fichiers rétrocompatibles
    assert.deepEqual(normalizeElementFilename('taches.csv'), { filename: 'elements.csv', migrated: true });
    assert.deepEqual(normalizeElementFilename('agenda_taches.csv'), { filename: 'agenda_elements.csv', migrated: true });
    assert.deepEqual(
      normalizeElementColumnMapping({ ColA: 'id_task', ColB: 'titre_task', ColC: 'id_tache_parente' }),
      {
        mapping: { ColA: 'id_element', ColB: 'titre_element', ColC: 'id_element_parent' },
        migrated: true,
      }
    );

    // 2. StorageEngine : lecture d'un ancien fichier agenda_ancien.json -> marquage needsSchemaResave -> réenregistrement propre
    const engine = new StorageEngine();
    await engine.getActiveAdapter().writeJson('agenda_ancien.json', {
      ...legacyAgendaPayload,
      revision: 1,
      lastModified: '2026-11-20T09:00:00.000Z',
    });

    const loadedLegacy = await engine.loadAgenda('ancien');
    assert.ok(loadedLegacy);
    assert.equal(loadedLegacy.elements.length, 3);
    assert.equal(loadedLegacy.elements[0].id_element, 101);
    assert.equal(loadedLegacy.elements[0].titre_element, 'Élément parent migré');
    assert.equal(loadedLegacy.parametres.nb_max_elements_jour, 8);
    assert.equal(engine.needsSchemaResave('ancien'), true);

    await engine.saveAgenda({
      agendaId: loadedLegacy.agendaId,
      nom: loadedLegacy.nom,
      parametres: loadedLegacy.parametres,
      personnes: loadedLegacy.personnes || [],
      elements: loadedLegacy.elements,
      refTables: loadedLegacy.refTables,
    });
    assert.equal(engine.needsSchemaResave('ancien'), false);

    const rawAfterResave = await engine.getActiveAdapter().readJson<Record<string, unknown>>('agenda_ancien.json');
    assert.ok(rawAfterResave?.data);
    assert.equal(hasLegacyElementSchema(rawAfterResave.data), false);
    assert.ok(Array.isArray(rawAfterResave.data.elements));
    assert.equal('taches' in rawAfterResave.data, false);

    // 3. BackupZipManager : archive .zip contenant un ancien agenda_legacy_zip.json avec clé "taches"
    const legacyZipBytes = await NativeZipEngine.createZip([
      {
        name: 'manifest.json',
        data: JSON.stringify({ type: 'single', version: '1.6.3.2', createdAt: '2026-11-20T09:00:00Z' }),
      },
      {
        name: 'agenda_legacy_zip.json',
        data: JSON.stringify({
          schemaVersion: '1.6.3.2',
          agendaId: 'legacy_zip',
          nom: 'Archive Legacy',
          revision: 1,
          lastModified: '2026-11-20T09:00:00Z',
          parametres: { liste_nom: 'Archive Legacy', nb_max_taches_jour: 6 },
          personnes: [],
          taches: [
            { id_task: 7, titre_task: 'Restauré depuis ancien ZIP', date_prevue: '2026-11-22', priorite: 'Haute', statut: 'Active', periode: 'Unique' },
          ],
        }),
      },
    ]);

    const zipMgr = new BackupZipManager(engine);
    const inspectedLegacyBackup = await zipMgr.inspectBackupArchive(legacyZipBytes);
    assert.equal(inspectedLegacyBackup.agendas.length, 1);
    assert.equal(inspectedLegacyBackup.agendas[0].elements.length, 1);
    assert.equal(inspectedLegacyBackup.agendas[0].elements[0].id_element, 7);
    assert.equal(inspectedLegacyBackup.agendas[0].elements[0].titre_element, 'Restauré depuis ancien ZIP');

    await zipMgr.restoreBackupArchive(legacyZipBytes, { defaultConflictAction: 'overwrite' });
    const restoredFromBackup = await engine.loadAgenda('legacy_zip');
    assert.equal(restoredFromBackup?.elements[0].titre_element, 'Restauré depuis ancien ZIP');
    assert.equal(restoredFromBackup?.parametres.nb_max_elements_jour, 6);

    // 4. ZipLocalSync : import d'une archive CSV contenant taches.csv + parametres.csv avec anciennes colonnes
    const legacyCsvZipBytes = await NativeZipEngine.createZip([
      {
        name: 'taches.csv',
        data: 'id_task;titre_task;id_tache_parente;date_prevue;priorite;statut;periode\n1;Parent CSV;;2026-11-20;Haute;Active;Unique\n2;Enfant CSV;1;2026-11-20;Normale;Active;Unique\n',
      },
      {
        name: 'parametres.csv',
        data: 'liste_nom;liste_fichier;nb_max_taches_jour\nMon Agenda CSV;taches.csv;9\n',
      },
    ]);
    const legacyCsvZipFile = new File([new Uint8Array(legacyCsvZipBytes)], 'mon_agenda_csv.zip', { type: 'application/zip' });
    const inspectedCsvZip = await ZipLocalSync.inspectZipFile(legacyCsvZipFile);
    assert.equal(inspectedCsvZip.migratedLegacySchema, true);
    assert.equal(inspectedCsvZip.elementsRows.length, 2);
    assert.equal(inspectedCsvZip.elementsRows[0].id_element, '1');
    assert.equal(inspectedCsvZip.elementsRows[0].titre_element, 'Parent CSV');
    assert.equal(inspectedCsvZip.elementsRows[1].id_element_parent, '1');
    assert.equal(inspectedCsvZip.parametresRows[0].nb_max_elements_jour, '9');

    // 5. Vérification du code source refactorisé (identifiants DOM, CSS et JS/TS)
    const rootDir = process.cwd();
    const indexHtmlRaw = readIndexHtmlWithStylesAndUi(rootDir);
    const logicTsRaw = readLogicAndDomainSources(rootDir);

    assert.ok(indexHtmlRaw.includes('AppState.elements'));
    assert.ok(indexHtmlRaw.includes('openElementModal'));
    assert.ok(indexHtmlRaw.includes('.element-card'));
    assert.ok(indexHtmlRaw.includes('id="modal-element"'));
    assert.ok(indexHtmlRaw.includes('id="btn-quick-new-element"'));
    assert.ok(indexHtmlRaw.includes('id="hdr-total-elements"'));
    assert.ok(indexHtmlRaw.includes('id="hdr-new-element"'));
    assert.equal(indexHtmlRaw.includes('AppState.taches'), false);
    assert.equal(indexHtmlRaw.includes('openTaskModal'), false);
    assert.equal(indexHtmlRaw.includes('.task-card'), false);
    assert.equal(indexHtmlRaw.includes('id="modal-task"'), false);
    assert.ok(logicTsRaw.includes('export function normalizeElementSchema'));
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Passe 3 — Custom-filename local ZIP download never pollutes or purges server /backups/, locked PIN vault is protected in setClientId, OneDrive uses conflictBehavior=fail, and manual JSON + CSV medias round-trip cleanly', async () => {
  const memLs = new MemoryLocalStorage();
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = memLs;
  const prevFetch = globalThis.fetch;

  try {
    // 1. Custom-filename local backup must NEVER upload to or purge server /backups/
    const engine = new StorageEngine();
    await engine.saveAgenda({
      agendaId: 'travail',
      nom: 'Travail',
      parametres: buildTestParametres('Travail'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Claire', nom: 'Martin', role: 'Responsable' }],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Audit sécurité Passe 3',
          date_prevue: '2026-11-20',
          priorite: 'Urgent',
          statut: 'Active',
          recursif: false,
          duree_prevue: 0,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });

    const zipMgr = new BackupZipManager(engine, { maxServerBackups: 1 });
    const s1 = await zipMgr.createSingleAgendaBackup('travail', {
      destination: 'server',
      now: new Date('2026-11-20T09:00:00Z'),
    });
    assert.equal((await engine.listBackupZips()).length, 1);

    // Local download with custom filename while maxServerBackups = 1: s1 MUST remain intact on server!
    const localCustom = await zipMgr.createSingleAgendaBackup('travail', {
      destination: 'download',
      customDownloadFilename: 'ma_copie_locale_personnalisee',
      now: new Date('2026-11-20T09:30:00Z'),
    });
    assert.equal(localCustom.filename, 'ma_copie_locale_personnalisee.zip');
    assert.equal(localCustom.serverMeta, undefined);
    assert.equal(localCustom.purgedOldFiles, undefined);
    const serverAfterLocal = await engine.listBackupZips();
    assert.equal(serverAfterLocal.length, 1);
    assert.equal(serverAfterLocal[0].file, s1.filename);

    // 2. GoogleSheetsHybridEngine.setClientId must NOT overwrite a locked PIN vault without the master PIN
    const pinEngine = new StorageEngine();
    await pinEngine.vault.saveConfig(
      {
        mode: 'webdav',
        webdav: {
          baseUrl: 'https://nas.local/dav/Agendas/',
          authType: 'basic',
          username: 'admin',
          password: 'secret-webdav-password',
        },
      },
      'pin',
      '7531'
    );
    const reloadedPinEngine = new StorageEngine();
    assert.equal(reloadedPinEngine.vault.getStateSummary().locked, true);
    const sheetsWithLockedVault = new GoogleSheetsHybridEngine({ storageEngine: reloadedPinEngine });

    await assert.rejects(
      async () => sheetsWithLockedVault.setClientId('new-client-id.apps.googleusercontent.com', { mode: 'quick' }),
      /verrouillé|PIN/i,
      'Must refuse overwriting a locked PIN vault when masterPin is not provided'
    );

    // Providing the valid master PIN preserves the existing WebDAV config while adding googleSheetsClientId
    await sheetsWithLockedVault.setClientId('new-client-id.apps.googleusercontent.com', {
      mode: 'pin',
      masterPin: '7531',
    });
    const unlockedMerged = reloadedPinEngine.vault.getUnlockedConfig();
    assert.equal(unlockedMerged?.mode, 'webdav');
    assert.equal(unlockedMerged?.webdav?.password, 'secret-webdav-password');
    assert.equal(unlockedMerged?.googleSheetsClientId, 'new-client-id.apps.googleusercontent.com');

    // 3. OneDrive folder creation sends '@microsoft.graph.conflictBehavior': 'fail' directly (no 'Cached' 400 round-trip)
    const oneDrivePostBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') {
        oneDrivePostBodies.push(JSON.parse(String(init.body || '{}')) as Record<string, unknown>);
        return new Response(JSON.stringify({ id: 'folder_ok' }), { status: 201 });
      }
      if (init?.method === 'PUT') {
        return new Response(JSON.stringify({ size: 3, lastModifiedDateTime: '2026-11-20T09:00:00Z' }), { status: 200 });
      }
      if (url.includes('/root:/MesAgendasAutonomes?') || url.includes('/root:/MesAgendas?')) {
        return new Response(JSON.stringify({ error: { code: 'itemNotFound' } }), { status: 404 });
      }
      return new Response(JSON.stringify({ value: [] }), { status: 200 });
    }) as typeof fetch;

    const odAdapter = new CloudRestStorageAdapter({
      provider: 'onedrive',
      accessToken: 'tok_od_test',
    });
    await odAdapter.writeBackupZip('backup_test_2026-11-20_09-00.zip', new Uint8Array([1, 2, 3]));
    assert.equal(oneDrivePostBodies.length, 2);
    for (const body of oneDrivePostBodies) {
      assert.equal(body['@microsoft.graph.conflictBehavior'], 'fail');
    }

    // 4. importManualJsonFilesToStorage & ZipLocalSync round-trip
    const badFile = new File(['{ json invalide'], 'agenda_corrompu.json', { type: 'application/json' });
    await assert.rejects(
      async () => importManualJsonFilesToStorage(engine, [badFile]),
      /agenda_corrompu\.json/
    );

    const validImportFile = new File(
      [
        JSON.stringify({
          agendaId: 'import_manuel',
          nom: 'Import Manuel',
          parametres: { liste_nom: 'Import Manuel', max_server_backups: 24 },
          personnes: [],
          elements: [
            {
              id_element: 1,
              titre_element: 'Élément réel',
              date_prevue: '2026-11-21',
              priorite: 'Importante',
              statut: 'Active',
              periode: 'Unique',
              id_responsable: 999, // acteur inexistant -> réaffecté proprement par sanitizeAgendaRelationalIntegrity
            },
            {
              id_element: 2,
              titre_element: 'Occurrence virtuelle parasite',
              date_prevue: '2026-11-28',
              priorite: 'Normale',
              statut: 'Active',
              periode: 'Unique',
              isVirtualRecurrence: true,
            },
          ],
        }),
      ],
      'agenda_import_manuel.json',
      { type: 'application/json' }
    );
    const manualRes = await importManualJsonFilesToStorage(engine, [validImportFile]);
    assert.deepEqual(manualRes.importedFiles, ['agenda_import_manuel.json']);
    const loadedManual = await engine.loadAgenda('import_manuel');
    assert.equal(loadedManual?.elements.length, 1);
    assert.equal(loadedManual?.elements[0].id_responsable, 1);
    const updatedIdx = await engine.loadAgendasIndex();
    const manualEntry = updatedIdx?.agendas.find((e) => e.agendaId === 'import_manuel');
    assert.equal(manualEntry?.elementCount, 1);

    const normParams = ZipLocalSync.normalizeIncomingParametres(
      { liste_nom: 'Bureau', max_server_backups: '35' },
      'Bureau',
      buildTestParametres('Travail')
    );
    assert.equal(normParams.max_server_backups, 35);

    // 5. Absence de génération du fichier HTML autonome monolithique dans dist/
    const obsoleteStandaloneFiles = fs.existsSync(path.resolve(process.cwd(), 'dist'))
      ? fs.readdirSync(path.resolve(process.cwd(), 'dist')).filter((f) => /^mes_agendas_autonomes_.*\.html$/i.test(f))
      : [];
    assert.deepEqual(obsoleteStandaloneFiles, [], 'Aucun fichier HTML autonome monolithique ne doit être produit dans dist/');
    const distIndexPath = path.resolve(process.cwd(), 'dist/index.html');
    if (fs.existsSync(distIndexPath)) {
      const distHtml = fs.readFileSync(distIndexPath, 'utf8');
      assert.equal(distHtml.includes('__STANDALONE_SINGLEFILE__'), false, 'Zéro marqueur __STANDALONE_SINGLEFILE__ dans dist/index.html');
    }
  } finally {
    globalThis.fetch = prevFetch;
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('v1.7.1.6 — Rétrocompatibilité descendante JSON/ZIP sans view_font_family/view_font_size + basculement synchrone 0ms switchAgendaSync et 3 compteurs feuilles', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    await StorageModeController.resetVault();
    // Injecter un ancien fichier agenda_legacy.json (v1.6.x/v1.7.1.5) sans view_font_family ni view_font_size
    await sharedStorageEngine.saveAgenda({
      agendaId: 'legacy_v16',
      nom: 'Ancien Agenda v1.6',
      revision: 1,
      lastModified: '2026-10-01T08:00:00.000Z',
      parametres: {
        liste_nom: 'Ancien Agenda v1.6',
        interface_mode: 'succinct',
        '1er_jour_semaine': 'Lundi',
        suppression_jours: 7,
        sauvegarde_auto_delai_minutes: 5,
        theme: 'sombre',
      } as Parametres,
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: 'Responsable' }],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Tâche statut Nouveau',
          date_prevue: '2026-11-21',
          priorite: 'Normale',
          statut: 'Nouveau',
          recursif: false,
          duree_prevue: 0,
          duree_reelle: 0,
          id_responsable: 1,
        },
        {
          id_element: 2,
          selection: false,
          titre_element: 'Tâche Terminée',
          date_prevue: '2026-11-21',
          priorite: 'Normale',
          statut: 'Terminé',
          recursif: false,
          duree_prevue: 0,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });
    await sharedStorageEngine.saveAgendasIndex({
      activeAgendaId: 'legacy_v16',
      agendas: [{ agendaId: 'legacy_v16', nom: 'Ancien Agenda v1.6', file: 'agenda_legacy_v16.json', elementCount: 2, revision: 1, lastModified: '2026-10-01T08:00:00.000Z' }],
    });

    const boot = await OfflineDB.initAndLoad({
      agendaId: 'travail',
      parametres: {
        liste_nom: 'Travail',
        interface_mode: 'succinct',
        '1er_jour_semaine': 'Lundi',
        suppression_jours: 7,
        sauvegarde_auto_delai_minutes: 5,
        langue: 'fr',
        notifications_actives: false,
        notifications_muette: true,
        theme: 'sombre',
      },
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: 'Responsable' }],
      elements: [],
      refTables: createDefaultReferenceTables(),
    });
    assert.equal(boot.activeAgenda.agendaId, 'legacy_v16');
    assert.equal(boot.activeAgenda.parametres.view_font_family, 'system');
    assert.equal(boot.activeAgenda.parametres.view_font_size, 13);

    // Créer un second agenda avec police personnalisée Georgia 16px, puis tester le basculement synchrone 0ms
    const createdPriveInit = await OfflineDB.createAgenda('Privé', boot.activeAgenda.personnes, 'sombre');
    const createdPrive = await OfflineDB.saveActiveAgenda(
      createdPriveInit.agendaId,
      {
        parametres: {
          ...createdPriveInit.parametres,
          liste_nom: 'Privé',
          view_font_family: 'georgia',
          view_font_size: 16,
        },
        personnes: createdPriveInit.personnes,
        elements: [],
        refTables: createdPriveInit.refTables,
      },
      { immediate: true }
    );
    assert.equal(createdPrive.parametres.view_font_family, 'georgia');
    assert.equal(createdPrive.parametres.view_font_size, 16);

    const summaries = OfflineDB.listAgendas();
    const legacySummary = summaries.find((s) => s.agendaId === 'legacy_v16');
    assert.ok(legacySummary);
    assert.equal(legacySummary.activeCount, 1); // 'Nouveau' bien compté dans les actifs
    assert.equal(legacySummary.completedCount, 1);
    assert.equal(legacySummary.trashCount, 0);

    // Basculement synchrone immédiat sans await
    const switchedInstant = OfflineDB.switchAgendaSync('legacy_v16');
    assert.ok(switchedInstant);
    assert.equal(switchedInstant.agendaId, 'legacy_v16');
    assert.equal(OfflineDB.getActiveAgendaId(), 'legacy_v16');
  } finally {
    await StorageModeController.resetVault().catch(() => {});
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('v1.7.1.15 Phase 4 (Point 3.2) : fidélité 100 % aller-retour (export -> réimport) sur ZIP individuel, ZIP global, Excel .xlsx et CSV universel (parentId, 5 acteurs, médias >32 Ko, exceptions récurrence, tables de réf & typographie)', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    // 1. Jeu de données métier complet couvrant tous les cas limites
    const customRefTables = createDefaultReferenceTables();
    customRefTables.priorites[0] = {
      ...customRefTables.priorites[0],
      customOrder: true,
      ordre: 1,
    };
    customRefTables.categories.push({
      id: 'cat_audit_p4',
      nom: 'Audit Qualité',
      couleur: '#0ea5e9',
      ordre: 99,
      customOrder: true,
    });

    const richParams: Parametres = {
      ...buildTestParametres('Chantier Principal'),
      liste_fichier: 'Chantier_Principal_Archive.zip',
      '1er_jour_semaine': 'Dimanche',
      jours_ouvres_auto: false,
      jours_non_travailles: ['Mercredi', 'Dimanche'],
      nb_max_elements_jour: 9,
      element_color_criterion: 'statuts',
      element_frame_height: 5,
      view_font_family: 'sysfont:Fira Code',
      view_font_size: 16,
      fuseau_horaire: 'Europe/Brussels',
      custom_sort_config: [
        { field: 'titre_element', direction: 'desc' },
        { field: 'date_prevue', direction: 'desc' },
      ],
    };

    const richPersonnes: Personne[] = [
      { id_personne: 1, type_acteur: 1, nom: 'Martin', prenom: 'Alice', role: 'Responsable', entreprise: 'MOE' },
      { id_personne: 2, type_acteur: 2, nom: 'Leroy', prenom: 'Bruno', role: 'Demandeur', entreprise: 'Client SA' },
      { id_personne: 3, type_acteur: 1, nom: 'Moreau', prenom: 'Claire', role: 'Exécutant', entreprise: 'Interne' },
      { id_personne: 4, type_acteur: 2, nom: 'Dupont', prenom: 'Denis', role: 'Fournisseur', entreprise: 'Matériaux Pro' },
      { id_personne: 5, type_acteur: 2, nom: 'Bernard', prenom: 'Élodie', role: 'Sous-traitant', entreprise: 'Élec Sud' },
    ];

    // Média > 34 Ko pour prouver l'absence de troncature à 32 767 caractères dans CSV & ZIP
    const largeImagePayload = `data:image/png;base64,${'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo='.repeat(1000)}`;
    assert.ok(largeImagePayload.length > 34_000);
    const smallMediaPayload = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const richElements: AgendaElement[] = [
      {
        id_element: 10,
        parentId: null,
        selection: false,
        titre_element: 'Lot 1 — Inspection périodique',
        date_prevue: '2026-11-16',
        priorite: 'Urgent',
        statut: 'Active',
        recursif: true,
        recurrence_unit: 'semaine',
        duree_prevue: 120,
        duree_reelle: 60,
        id_responsable: 1,
        id_demandeur: 2,
        id_executant: 3,
        id_fournisseur: 4,
        id_sous_traitant: 5,
        categoryIds: ['cat_audit_p4'],
        desc: 'Élément maître périodique avec 5 acteurs',
        notes: 'Notes maîtres',
        photo: smallMediaPayload,
        medias: [
          {
            id: 'med_small_1',
            kind: 'image',
            name: 'plan_1x1.png',
            mimeType: 'image/png',
            dataUrl: smallMediaPayload,
          },
          {
            id: 'med_video_2',
            kind: 'video',
            name: 'clip_inspection.webm',
            mimeType: 'video/webm',
            dataUrl: 'data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////',
          },
        ],
      },
      {
        id_element: 11,
        parentId: 10,
        selection: false,
        titre_element: 'Sous-tâche 1.1 — Vérification armoire haute tension',
        date_prevue: '2026-11-17',
        priorite: 'Important',
        statut: 'En cours',
        recursif: false,
        duree_prevue: 45,
        duree_reelle: 20,
        id_responsable: 1,
        id_demandeur: 2,
        id_executant: 3,
        id_fournisseur: 4,
        id_sous_traitant: 5,
        categoryIds: ['cat_audit_p4'],
        desc: 'Sous-élément hiérarchique avec média haute résolution >34 Ko',
        notes: 'Sous-traitant Élec Sud confirmé',
        photo: largeImagePayload,
        medias: [
          {
            id: 'med_hd_11',
            kind: 'image',
            name: 'photo_hd_armoire.png',
            mimeType: 'image/png',
            dataUrl: largeImagePayload,
          },
        ],
      },
      {
        id_element: 12,
        parentId: null,
        id_element_parent: 10,
        date_exception_source: '2026-11-23',
        selection: false,
        titre_element: 'Lot 1 — Occurrence dissociée du 23/11 décalée au 24/11',
        date_prevue: '2026-11-24',
        priorite: 'Urgent',
        statut: 'Active',
        recursif: false,
        duree_prevue: 90,
        duree_reelle: 0,
        id_responsable: 1,
        id_fournisseur: 4,
        id_sous_traitant: 5,
        categoryIds: ['cat_audit_p4'],
      },
    ];

    // ---- A. Aller-retour ZIP JSON individuel & global (`BackupZipManager`) + tombstones ----
    const srcEngine = new StorageEngine({ defaultMode: 'browser' });
    await srcEngine.saveAgenda({
      agendaId: 'chantier',
      nom: 'Chantier Principal',
      parametres: richParams,
      personnes: richPersonnes,
      elements: richElements,
      refTables: customRefTables,
      deletedElementIds: [999],
      deletedPersonIds: [888],
    });
    await srcEngine.saveAgenda({
      agendaId: 'secondaire',
      nom: 'Agenda Secondaire',
      parametres: buildTestParametres('Agenda Secondaire'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Luc', role: 'Responsable' }],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Élément secondaire',
          date_prevue: '2026-11-28',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 15,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
    });
    await srcEngine.saveAgendasIndex({
      activeAgendaId: 'chantier',
      agendas: [
        { agendaId: 'chantier', nom: 'Chantier Principal', file: 'agenda_chantier.json', revision: 1, lastModified: new Date().toISOString(), elementCount: 3 },
        { agendaId: 'secondaire', nom: 'Agenda Secondaire', file: 'agenda_secondaire.json', revision: 1, lastModified: new Date().toISOString(), elementCount: 1 },
      ],
    });

    const srcZipMgr = new BackupZipManager(srcEngine);
    const singleJsonZip = await srcZipMgr.createSingleAgendaBackup('chantier', { destination: 'server' });
    const fullJsonZip = await srcZipMgr.createFullBackup({ destination: 'server' });

    // Restauration dans un moteur vierge
    memLs.clear();
    const dstEngine = new StorageEngine({ defaultMode: 'browser' });
    const dstZipMgr = new BackupZipManager(dstEngine);
    await dstZipMgr.restoreBackupArchive(singleJsonZip.bytes, { defaultConflictAction: 'overwrite' });
    const restoredSingleJson = await dstEngine.loadAgenda('chantier');
    assert.ok(restoredSingleJson, 'Agenda restauré depuis ZIP JSON individuel');
    assert.equal(restoredSingleJson.parametres.liste_fichier, 'Chantier_Principal_Archive.zip');
    assert.equal(restoredSingleJson.parametres.view_font_family, 'sysfont:Fira Code');
    assert.equal(restoredSingleJson.parametres.view_font_size, 16);
    assert.equal(restoredSingleJson.parametres.element_frame_height, 5);
    assert.equal(restoredSingleJson.parametres.element_color_criterion, 'statuts');
    assert.equal(restoredSingleJson.parametres.fuseau_horaire, 'Europe/Brussels');
    assert.deepEqual(restoredSingleJson.deletedElementIds, [999]);
    assert.deepEqual(restoredSingleJson.deletedPersonIds, [888]);
    const rChildJson = restoredSingleJson.elements.find((e) => e.id_element === 11)!;
    assert.equal(rChildJson.parentId, 10);
    assert.equal(rChildJson.id_fournisseur, 4);
    assert.equal(rChildJson.id_sous_traitant, 5);
    assert.equal(rChildJson.medias?.[0]?.dataUrl.length, largeImagePayload.length);
    const rExJson = restoredSingleJson.elements.find((e) => e.id_element === 12)!;
    assert.equal(rExJson.id_element_parent, 10);
    assert.equal(rExJson.date_exception_source, '2026-11-23');
    assert.equal(
      restoredSingleJson.refTables?.categories.some((c) => c.id === 'cat_audit_p4' && c.customOrder === true),
      true
    );

    memLs.clear();
    const dstFullEngine = new StorageEngine({ defaultMode: 'browser' });
    const dstFullZipMgr = new BackupZipManager(dstFullEngine);
    const fullRestoreRes = await dstFullZipMgr.restoreBackupArchive(fullJsonZip.bytes, { defaultConflictAction: 'overwrite' });
    assert.equal(fullRestoreRes.restoredAgendas.length, 2, 'Les 2 agendas de la sauvegarde globale JSON sont restaurés');

    // ---- B. Aller-retour ZIP CSV universel mono-agenda & global (`ZipLocalSync`) ----
    const globalCsvZip = await ZipLocalSync.exportGlobalAgendasZip({
      agendas: [
        {
          agendaId: 'chantier',
          nom: 'Chantier Principal',
          parametres: richParams,
          personnes: richPersonnes,
          elements: richElements,
          refTables: customRefTables,
        },
      ],
      skipBrowserDownload: true,
    });
    const inspectedGlobalCsv = await ZipLocalSync.exportGlobalAgendasZip
      ? await ZipLocalSync.inspectGlobalAgendasZip(globalCsvZip.blob, globalCsvZip.filename)
      : null!;
    assert.equal(inspectedGlobalCsv.agendas.length, 1);
    const csvAg = inspectedGlobalCsv.agendas[0];
    const normCsvParams = ZipLocalSync.normalizeIncomingParametres(
      csvAg.parametresRows[0],
      csvAg.agendaName,
      buildTestParametres('Défaut')
    );
    const normCsvPersons = ZipLocalSync.normalizeIncomingPersonnes(csvAg.personnesRows);
    const normCsvRefs = csvAg.refTables;
    const normCsvElems = ZipLocalSync.normalizeIncomingElements(csvAg.elementsRows);

    assert.equal(normCsvParams.view_font_family, 'sysfont:Fira Code');
    assert.equal(normCsvParams.view_font_size, 16);
    assert.equal(normCsvParams.element_frame_height, 5);
    assert.equal(normCsvParams.element_color_criterion, 'statuts');
    assert.equal(normCsvParams.fuseau_horaire, 'Europe/Brussels');
    assert.equal(normCsvParams.custom_sort_config?.[0]?.field, 'titre_element');
    assert.equal(normCsvParams.custom_sort_config?.[0]?.direction, 'desc');
    assert.equal(normCsvPersons.length, 5);
    assert.equal(normCsvPersons.find((p) => p.id_personne === 5)?.role, 'Sous-traitant');
    assert.equal(normCsvRefs.categories.some((c) => c.id === 'cat_audit_p4' && c.customOrder === true), true);

    const csvMaster = normCsvElems.find((e) => e.id_element === 10)!;
    const csvChild = normCsvElems.find((e) => e.id_element === 11)!;
    const csvEx = normCsvElems.find((e) => e.id_element === 12)!;
    assert.equal(csvMaster.medias?.length, 2, 'Les 2 pièces jointes (image + audio) sont préservées dans le ZIP CSV');
    assert.equal(csvChild.parentId, 10, 'parentId préservé dans le ZIP CSV');
    assert.equal(csvChild.id_demandeur, 2);
    assert.equal(csvChild.id_executant, 3);
    assert.equal(csvChild.id_fournisseur, 4);
    assert.equal(csvChild.id_sous_traitant, 5);
    assert.equal(
      csvChild.medias?.[0]?.dataUrl,
      largeImagePayload,
      'Média >34 Ko intégralement préservé sans troncature dans le ZIP CSV'
    );
    assert.equal(csvEx.id_element_parent, 10);
    assert.equal(csvEx.date_exception_source, '2026-11-23');

    // ---- C. Aller-retour Excel `.xlsx` (`ExcelSync` & `GoogleSheetsHybridEngine`) ----
    // Pour Excel .xlsx (limite cellule 32 767 car.), on teste avec les 2 médias standards de l'élément #10 + exception #12 + sous-tâche avec média compact
    const xlsxInputElements: AgendaElement[] = richElements.map((el) =>
      el.id_element === 11
        ? {
            ...el,
            photo: smallMediaPayload,
            medias: [
              {
                id: 'med_xlsx_11',
                kind: 'image',
                name: 'armoire_compact.png',
                mimeType: 'image/png',
                dataUrl: smallMediaPayload,
              },
            ],
          }
        : el
    );

    const xlsxBytes = ExcelSync.buildWorkbookBytes(xlsxInputElements, customRefTables);
    const fakeXlsxFile = {
      name: 'export_complet.xlsx',
      async arrayBuffer() {
        return xlsxBytes.buffer.slice(xlsxBytes.byteOffset, xlsxBytes.byteOffset + xlsxBytes.byteLength);
      },
    } as unknown as File;

    const inspectedXlsx = await ExcelSync.inspectExcelFile(fakeXlsxFile);
    const activeSheet = inspectedXlsx.sheets.find((s) => s.name === inspectedXlsx.defaultSheet)!;
    const reimportedXlsxReplace = ExcelSync.applyMappingAndIntegrate(
      [],
      activeSheet.rows,
      inspectedXlsx.detectedMapping,
      'replace',
      undefined,
      inspectedXlsx.importedRefTables
    );

    assert.equal(reimportedXlsxReplace.elements.length, 3);
    const xMaster = reimportedXlsxReplace.elements.find((e) => e.id_element === 10)!;
    const xChild = reimportedXlsxReplace.elements.find((e) => e.id_element === 11)!;
    const xEx = reimportedXlsxReplace.elements.find((e) => e.id_element === 12)!;
    assert.equal(xMaster.medias?.length, 2, 'Les 2 médias (image + audio) sont préservés après aller-retour Excel .xlsx');
    assert.equal(xChild.parentId, 10, 'parentId préservé après aller-retour Excel .xlsx');
    assert.equal(xChild.id_demandeur, 2);
    assert.equal(xChild.id_executant, 3);
    assert.equal(xChild.id_fournisseur, 4);
    assert.equal(xChild.id_sous_traitant, 5);
    assert.deepEqual(xChild.categoryIds, ['cat_audit_p4']);
    assert.equal(xEx.id_element_parent, 10, 'id_element_parent préservé après aller-retour Excel .xlsx');
    assert.equal(xEx.date_exception_source, '2026-11-23', 'date_exception_source préservé après aller-retour Excel .xlsx');
    assert.equal(
      reimportedXlsxReplace.refTables.categories.some((c) => c.id === 'cat_audit_p4' && c.customOrder === true),
      true,
      'customOrder et catégories personnalisées préservés dans les onglets de référence .xlsx'
    );

    // Vérification du mode `merge` :
    // 1) Avec `id_element` mappé : l'élément existant #1 est intact, #10 est mis à jour en place, #11 et #12 sont ajoutés avec relations intactes
    const existingSeed: AgendaElement[] = [
      {
        id_element: 1,
        selection: false,
        titre_element: 'Élément existant #1 conservé intact',
        date_prevue: '2026-11-01',
        priorite: 'Normale',
        statut: 'Active',
        recursif: false,
        duree_prevue: 10,
        duree_reelle: 0,
        id_responsable: 1,
      },
      {
        id_element: 10,
        selection: false,
        titre_element: 'Ancienne version de #10 avant fusion',
        date_prevue: '2026-11-02',
        priorite: 'Normale',
        statut: 'Active',
        recursif: false,
        duree_prevue: 15,
        duree_reelle: 0,
        id_responsable: 1,
      },
    ];
    const reimportedXlsxMerge = ExcelSync.applyMappingAndIntegrate(
      existingSeed,
      activeSheet.rows,
      inspectedXlsx.detectedMapping,
      'merge',
      customRefTables,
      inspectedXlsx.importedRefTables
    );
    assert.equal(reimportedXlsxMerge.elements.length, 4);
    assert.equal(
      reimportedXlsxMerge.elements.find((e) => e.id_element === 1)?.titre_element,
      'Élément existant #1 conservé intact'
    );
    const mergedMaster = reimportedXlsxMerge.elements.find((e) => e.id_element === 10)!;
    const mergedChild = reimportedXlsxMerge.elements.find((e) => e.id_element === 11)!;
    const mergedEx = reimportedXlsxMerge.elements.find((e) => e.id_element === 12)!;
    assert.equal(mergedMaster.titre_element, 'Lot 1 — Inspection périodique');
    assert.equal(mergedChild.parentId, 10);
    assert.equal(mergedEx.id_element_parent, 10);
    assert.equal(mergedEx.date_exception_source, '2026-11-23');

    // 2) Sans colonne `id_element` mappée en mode `merge` : les nouvelles lignes reçoivent des IDs libres > 10 sans jamais écraser #1 !
    const mappingWithoutId = { ...inspectedXlsx.detectedMapping, id_element: '' };
    const appendedWithoutId = ExcelSync.applyMappingAndIntegrate(
      existingSeed,
      activeSheet.rows,
      mappingWithoutId,
      'merge',
      customRefTables,
      inspectedXlsx.importedRefTables
    );
    assert.equal(appendedWithoutId.elements.length, 5, 'Sans id_element mappé en mode merge, les 3 lignes sont ajoutées sans écraser #1 ni #10');
    assert.equal(
      appendedWithoutId.elements.find((e) => e.id_element === 1)?.titre_element,
      'Élément existant #1 conservé intact',
      'L’élément #1 existant n’est jamais écrasé par index+1 lors d’un import merge sans colonne ID'
    );

    // ---- D. Aller-retour CSV universel (`GoogleSheetsHybridEngine` UTF-8 BOM + détection séparateurs `,`/`;`/`\t`/`|` + dates série Excel) ----
    const sheetsEngine = new GoogleSheetsHybridEngine();
    const exportedCsv = sheetsEngine.exportLocalSpreadsheet(richElements, {
      format: 'csv',
      agendaName: 'Chantier Principal',
      refTables: customRefTables,
      triggerDownload: false,
      csvDelimiter: ';',
    });
    assert.equal(
      exportedCsv.bytes[0] === 0xef && exportedCsv.bytes[1] === 0xbb && exportedCsv.bytes[2] === 0xbf,
      true,
      'Les octets binaires du CSV exporté commencent bien par le BOM UTF-8 (EF BB BF)'
    );
    const decodedCsv = new TextDecoder('utf-8', { ignoreBOM: true }).decode(exportedCsv.bytes);
    assert.equal(decodedCsv.startsWith('\uFEFF'), true, 'Le CSV exporté commence bien par le BOM UTF-8 (\\uFEFF)');

    const inspectedCsv = await sheetsEngine.inspectLocalSpreadsheet({
      name: exportedCsv.filename,
      bytes: exportedCsv.bytes,
    });
    const reimportedFromCsv = ExcelSync.applyMappingAndIntegrate(
      [],
      inspectedCsv.rows,
      inspectedCsv.detectedMapping,
      'replace',
      customRefTables
    );
    const cChild = reimportedFromCsv.elements.find((e) => e.id_element === 11)!;
    const cEx = reimportedFromCsv.elements.find((e) => e.id_element === 12)!;
    assert.equal(cChild.parentId, 10);
    assert.equal(cChild.id_fournisseur, 4);
    assert.equal(cChild.id_sous_traitant, 5);
    assert.equal(
      cChild.medias?.[0]?.dataUrl,
      largeImagePayload,
      'Le CSV universel conserve les médias >34 Ko intacts après export -> réimport'
    );
    assert.equal(cEx.id_element_parent, 10);
    assert.equal(cEx.date_exception_source, '2026-11-23');

    // Détection automatique des 4 séparateurs CSV (`,`, `;`, `\t`, `|`) et dates numériques Excel sous forme de chaîne
    assert.equal(detectCsvDelimiter('id_element,titre_element,date_prevue\n1,"A,B",46348\n'), ',');
    assert.equal(detectCsvDelimiter('id_element;titre_element;date_prevue\n1;"A;B";46348\n'), ';');
    assert.equal(detectCsvDelimiter('id_element\ttitre_element\tdate_prevue\n1\tTest\t46348\n'), '\t');
    assert.equal(detectCsvDelimiter('id_element|titre_element|date_prevue\n1|Test|46348\n'), '|');

    const tabCsvRows = parseUniversalCsv('\uFEFFid_element\ttitre_element\tdate_prevue\n1\tImport TSV Excel\t46348\n');
    assert.equal(tabCsvRows.length, 1);
    const expectedSerialIso = normalizeExcelDateValue(46348);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(expectedSerialIso));
    assert.equal(normalizeExcelDateValue('46348'), expectedSerialIso, 'Les dates série Excel sous forme texte sont converties en ISO');

    srcEngine.dispose();
    dstEngine.dispose();
    dstFullEngine.dispose();
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

function forgeRawZipBuffer(entryName: string, method: number, compressedPayload: Uint8Array, declaredUncompressedSize: number): Uint8Array {
  const nameBytes = new TextEncoder().encode(entryName);
  const localHeaderLen = 30 + nameBytes.byteLength;
  const cdHeaderLen = 46 + nameBytes.byteLength;
  const eocdLen = 22;
  const totalLen = localHeaderLen + compressedPayload.byteLength + cdHeaderLen + eocdLen;
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);

  // Local file header
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(8, method, true);
  view.setUint32(14, 0, true); // crc32 (checked after path/bomb checks)
  view.setUint32(18, compressedPayload.byteLength, true);
  view.setUint32(22, declaredUncompressedSize, true);
  view.setUint16(26, nameBytes.byteLength, true);
  out.set(nameBytes, 30);
  out.set(compressedPayload, localHeaderLen);

  // Central directory header
  const cdOffset = localHeaderLen + compressedPayload.byteLength;
  view.setUint32(cdOffset, 0x02014b50, true);
  view.setUint16(cdOffset + 4, 20, true);
  view.setUint16(cdOffset + 6, 20, true);
  view.setUint16(cdOffset + 10, method, true);
  view.setUint32(cdOffset + 16, 0, true);
  view.setUint32(cdOffset + 20, compressedPayload.byteLength, true);
  view.setUint32(cdOffset + 24, declaredUncompressedSize, true);
  view.setUint16(cdOffset + 28, nameBytes.byteLength, true);
  view.setUint32(cdOffset + 42, 0, true); // localHeaderOffset = 0
  out.set(nameBytes, cdOffset + 46);

  // End of Central Directory
  const eocdOffset = cdOffset + cdHeaderLen;
  view.setUint32(eocdOffset, 0x06054b50, true);
  view.setUint16(eocdOffset + 8, 1, true);
  view.setUint16(eocdOffset + 10, 1, true);
  view.setUint32(eocdOffset + 12, cdHeaderLen, true);
  view.setUint32(eocdOffset + 16, cdOffset, true);

  return out;
}

test('v1.7.1.16 Phase 5 (Volet C — Validation défensive des imports) : blocage des chemins relatifs ZIP, bombes ZIP en flux, clés .key.json piégées et fichiers Excel/JSON corrompus', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = new MemoryLocalStorage();

  try {
    // 1. Chemins relatifs `..`, chemins absolus `/etc/passwd` et préfixes lecteur `C:\` bloqués dans `NativeZipEngine.extractZip`
    const payload = new TextEncoder().encode('{"ok":true}');
    for (const hostilePath of ['../evil.json', 'agendas/../../passwd', '/etc/passwd', '\\windows\\win.ini', 'C:evil.json']) {
      const forgedTraversalZip = forgeRawZipBuffer(hostilePath, 0, payload, payload.byteLength);
      await assert.rejects(
        () => NativeZipEngine.extractZip(forgedTraversalZip),
        /Zip Slip|Chemin ZIP non sécurisé|interdit/i,
        `Le chemin ZIP hostile "${hostilePath}" doit être rejeté immédiatement`
      );
    }

    // 2. Bombe ZIP par flux Deflate (en-tête falsifié annonçant 128 octets mais décompressant 65 Mo > plafond de 64 Mo)
    const deflated65MbZeros = new Uint8Array(zlib.deflateRawSync(Buffer.alloc(65 * 1024 * 1024, 0)));
    assert.ok(deflated65MbZeros.byteLength < 200_000, 'La bombe Deflate compressée pèse moins de 200 Ko');
    const spoofedZipBomb = forgeRawZipBuffer('agenda_travail.json', 8, deflated65MbZeros, 128);
    await assert.rejects(
      () => NativeZipEngine.extractZip(spoofedZipBomb),
      /protection anti-bombe ZIP|taille décompressée excessive/i,
      'La décompression en flux doit avorter immédiatement dès le dépassement du plafond mémoire'
    );

    // 3. Durcissement des clés `.key.json` (`StorageEngine.importVaultFile`) : PBKDF2 DoS, taille > 1 Mo et URLs javascript:/data:
    const vaultEngine = new StorageEngine();
    try {
      await assert.rejects(
        () =>
          vaultEngine.importVaultFile(
            JSON.stringify({
              persistenceMode: 'pin',
              saltBase64: Buffer.alloc(16, 1).toString('base64'),
              ivBase64: Buffer.alloc(12, 2).toString('base64'),
              ciphertextBase64: Buffer.alloc(32, 3).toString('base64'),
              iterations: 999_999_999,
            })
          ),
        /hors bornes de sécurité \(PBKDF2\)/i
      );

      const oversizedVaultText = ' '.repeat(1024 * 1024 + 64) + '{}';
      await assert.rejects(
        () => vaultEngine.importVaultFile(oversizedVaultText),
        /taille maximale autorisée|volumineux/i
      );

      // Clé portable `quick` dont php.bridgeUrl contient un schéma interdit `javascript:` -> rejeté à l'import ET à l'instanciation
      const unsafeQuickKey = JSON.stringify({
        persistenceMode: 'quick',
        encodedConfigBase64: Buffer.from(
          JSON.stringify({
            mode: 'php',
            php: {
              bridgeUrl: 'javascript:alert(1)',
              apiToken: 'tok_test',
              rootFolder: '/MesAgendasData',
            },
          }),
          'utf8'
        ).toString('base64'),
      });
      await assert.rejects(
        () => vaultEngine.importVaultFile(unsafeQuickKey),
        /Schéma d'URL de passerelle PHP interdit par sécurité/i
      );
    } finally {
      vaultEngine.dispose();
    }

    // 4. Validation défensive des classeurs Excel / CSV vides ou corrompus
    await assert.rejects(
      () => ExcelSync.inspectExcelFile(new File([], 'vide.xlsx')),
      /vide/i
    );
    const sheetsHybrid = new GoogleSheetsHybridEngine();
    await assert.rejects(
      () => sheetsHybrid.inspectLocalSpreadsheet(new File([], 'vide.xlsx')),
      /vide/i
    );

    // 5. Rejet explicite d'un fichier JSON manuel au schéma inconnu ou vide
    const jsonImportEngine = new StorageEngine();
    try {
      await assert.rejects(
        () =>
          importManualJsonFilesToStorage(jsonImportEngine, [
            new File([JSON.stringify({ foo: 'bar', hello: 123 })], 'inconnu.json', {
              type: 'application/json',
            }),
          ]),
        /Structure JSON non reconnue/i
      );
      await assert.rejects(
        () =>
          importManualJsonFilesToStorage(jsonImportEngine, [
            new File(['   '], 'vide.json', { type: 'application/json' }),
          ]),
        /vide/i
      );
    } finally {
      jsonImportEngine.dispose();
    }
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('v1.7.1.16 Phase 5 (Volet C — Audit statique sécurité DOM, propreté mémoire & en-têtes CSP)', () => {
  const rootDir = process.cwd();
  const indexHtml = `${fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8')}\n${readUiModulesSources(rootDir)}`;
  const phpSrc = fs.readFileSync(path.resolve(rootDir, 'public/storage_bridge.php'), 'utf8');

  // 1. Zéro gestionnaire inline dynamique `onclick="window...."` dans index.html et src/ui/
  assert.equal(
    /onclick\s*=\s*["']window\.openElementDirect/i.test(indexHtml),
    false,
    'Aucun attribut inline onclick="window.openElementDirect(...)" ne doit subsister dans index.html ou src/ui/'
  );
  assert.equal(
    indexHtml.includes('data-regex-open-id='),
    true,
    'La modale de recherche Regex utilise un attribut data-regex-open-id typé avec addEventListener'
  );

  // 2. Validation stricte http(s) sur openLink.href (Google Sheets)
  assert.equal(
    /const safeSheetUrl\s*=\s*\/\^https\?:\\\/\\\/\/i\.test\(rawSheetUrl\)/.test(indexHtml),
    true,
    'openLink.href vérifie explicitement le schéma http(s)://'
  );

  // 3. Révocation systématique de tous les URL.createObjectURL dans index.html + src/ui/ (3 créations = 3 révocations)
  const createObjMatches = indexHtml.match(/URL\.createObjectURL\(/g) || [];
  const revokeObjMatches = indexHtml.match(/URL\.revokeObjectURL\(/g) || [];
  assert.equal(
    createObjMatches.length,
    revokeObjMatches.length,
    `Chaque URL.createObjectURL (${createObjMatches.length}) doit disposer de son URL.revokeObjectURL (${revokeObjMatches.length})`
  );

  // 4. Écouteurs visualViewport enregistrés une seule fois (via setupVirtualKeyboardScrollManagement)
  const vvResizeMatches = indexHtml.match(/visualViewport(?:\?\.)?\.addEventListener\(\s*['"]resize['"]|visualViewport\.addEventListener\(\s*['"]resize['"]/g) || [];
  assert.equal(
    vvResizeMatches.length,
    1,
    `L'écouteur visualViewport resize ne doit pas être dupliqué (trouvé : ${vvResizeMatches.length})`
  );

  // 5. En-têtes de sécurité CSP et plafond de lecture flux dans storage_bridge.php
  assert.equal(
    phpSrc.includes("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'"),
    true,
    'storage_bridge.php envoie un en-tête Content-Security-Policy strict'
  );
  assert.equal(
    phpSrc.includes('Referrer-Policy: no-referrer'),
    true,
    'storage_bridge.php envoie Referrer-Policy: no-referrer'
  );
  assert.equal(
    phpSrc.includes('PAYLOAD_TOO_LARGE'),
    true,
    'storage_bridge.php plafonne la taille des corps HTTP entrants avant décodage JSON'
  );
});

test('Lot 8 demandes — Stockage ZIP / XLSX / Coffre chiffré : aller-retour exhaustif des 3 tailles par groupes, préférences visuelles, intra_day_order_map et ignorance défensive de searchQuery', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = new MemoryLocalStorage();
  try {
    const { reorderRefTableItems } = await import('../logic');
    const customRefs = createDefaultReferenceTables();
    customRefs.priorites = reorderRefTableItems(
      customRefs.priorites,
      customRefs.priorites[2].id,
      customRefs.priorites[0].id,
      'before'
    );

    const fullParams: Parametres = {
      ...buildTestParametres('Direction'),
      theme: 'clair',
      element_frame_height: 5,
      view_font_family: 'roboto',
      view_font_size: 16,
      element_color_criterion: 'categories',
      calendar_month_zoom: 1.25,
      calendar_week_zoom: 1.15,
      menu_button_scale: 125,
      checkbox_size: 34,
      collapse_button_size: 40,
      main_menu_favorites: ['menu-new-element', 'menu-display-sizes'],
      intra_day_order_map: { 'real:1': 2, 'real:2': 1, 'occ:1:2026-12-05': 3 },
    };
    const elements: AgendaElement[] = [
      {
        id_element: 1,
        selection: false,
        titre_element: 'Élément Alpha',
        date_prevue: '2026-12-01',
        priorite: 'Urgent',
        statut: 'Active',
        recursif: true,
        recurrence_unit: 'semaine',
        duree_prevue: 45,
        duree_reelle: 0,
        id_responsable: 1,
        ordre: 2,
      },
      {
        id_element: 2,
        selection: false,
        titre_element: 'Élément Bêta',
        date_prevue: '2026-12-01',
        priorite: 'Normale',
        statut: 'Active',
        recursif: false,
        duree_prevue: 30,
        duree_reelle: 0,
        id_responsable: 1,
        ordre: 1,
      },
    ];
    const personnes: Personne[] = [
      { id_personne: 1, prenom: 'Claire', nom: 'Martin', entreprise: 'DN', role: 'Responsable', photo: '', type_acteur: 2 },
    ];

    // 1. Aller-retour archive .zip CSV (avec injection d'une colonne legacy searchQuery ignorée sans erreur)
    const exportedZip = await ZipLocalSync.exportGlobalAgendasZip({
      agendas: [{ agendaId: 'direction', nom: 'Direction', parametres: fullParams, elements, personnes, refTables: customRefs }],
      skipBrowserDownload: true,
    });
    const zipBytes = new Uint8Array(await exportedZip.blob.arrayBuffer());
    const inspectedZip = await ZipLocalSync.inspectZipFile(zipBytes, 'direction.zip');
    const rowWithLegacySearch = { ...inspectedZip.parametresRows[0], searchQuery: 'ancien_mot_cle', search_query: 'legacy' };
    const restoredZipParams = ZipLocalSync.normalizeIncomingParametres(
      rowWithLegacySearch,
      'Direction',
      buildTestParametres('Direction')
    );
    assert.equal(restoredZipParams.menu_button_scale, 125);
    assert.equal(restoredZipParams.checkbox_size, 34);
    assert.equal(restoredZipParams.collapse_button_size, 40);
    assert.equal(restoredZipParams.element_frame_height, 5);
    assert.equal(restoredZipParams.view_font_family, 'roboto');
    assert.equal(restoredZipParams.view_font_size, 16);
    assert.equal(restoredZipParams.theme, 'clair');
    assert.equal(restoredZipParams.element_color_criterion, 'categories');
    assert.equal(restoredZipParams.calendar_month_zoom, 1.25);
    assert.equal(restoredZipParams.calendar_week_zoom, 1.15);
    assert.deepEqual(restoredZipParams.main_menu_favorites, ['menu-new-element', 'menu-display-sizes']);
    assert.deepEqual(restoredZipParams.intra_day_order_map, { 'real:1': 2, 'real:2': 1, 'occ:1:2026-12-05': 3 });
    assert.equal('searchQuery' in (restoredZipParams as unknown as Record<string, unknown>), false);

    // 2. Aller-retour classeur Excel .xlsx
    const xlsxBytes = ExcelSync.buildWorkbookBytes(elements, customRefs, fullParams);
    const xlsxFile = new File([new Uint8Array(xlsxBytes)], 'direction.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const inspectedXlsx = await ExcelSync.inspectExcelFile(xlsxFile);
    assert.equal(inspectedXlsx.importedParametres?.menu_button_scale, 125);
    assert.equal(inspectedXlsx.importedParametres?.checkbox_size, 34);
    assert.equal(inspectedXlsx.importedParametres?.collapse_button_size, 40);
    assert.deepEqual(inspectedXlsx.importedParametres?.intra_day_order_map, {
      'real:1': 2,
      'real:2': 1,
      'occ:1:2026-12-05': 3,
    });

    // 3. Remappage oldId -> newId lors de duplications / fusions
    const { remapIntraDayOrderMapIds } = await import('../logic');
    const remapped = remapIntraDayOrderMapIds(
      { 'real:1': 2, 'real:2': 1, 'occ:1:2026-12-05': 3 },
      new Map<number, number>([[1, 10], [2, 20]])
    );
    assert.deepEqual(remapped, { 'real:10': 2, 'real:20': 1, 'occ:10:2026-12-05': 3 });
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('v1.7.2.8 Section 2: Aller-retour intégral des 35 clés Parametres et des 8 champs de périodicité hiérarchique (.zip CSV, Excel .xlsx, fusion 3-voies et migration ascendante)', async () => {
  const {
    TABLE_DEFAULT_COLUMNS,
    createDefaultReferenceTables,
    mergeAgendaStateForRemoteSync,
    normalizeElementRecurrenceConfig,
  } = await import('../logic.ts');

  assert.equal(
    TABLE_DEFAULT_COLUMNS.parametres.length,
    35,
    'TABLE_DEFAULT_COLUMNS.parametres doit exposer exactement les 35 clés persistées'
  );

  const customRefs = createDefaultReferenceTables();
  const params34: Parametres = {
    ...buildTestParametres(' Médical '),
    liste_nom: 'Médical',
    liste_fichier: 'Medical.zip',
    menu_button_scale: 130,
    element_badge_button_scale: 125,
    default_recurrence_unit: 'semaine',
    default_recurrence_frequency: 2,
    default_recurrence_interval: 3,
    recurrence_projection_horizon_months: 18,
    max_server_backups: 35,
  };

  const complexElements: AgendaElement[] = [
    {
      id_element: 1,
      selection: false,
      titre_element: 'Contrôle mensuel complexe',
      date_prevue: '2026-12-04',
      priorite: 'Urgent',
      statut: 'Active',
      recursif: true,
      recurrence_unit: 'mois',
      recurrence_frequency: 2,
      recurrence_interval: 2,
      recurrence_weeks_of_month: [1, 5],
      recurrence_week_days_map: { '1': [1, 3], '5': [5] },
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
    },
    {
      id_element: 2,
      selection: false,
      titre_element: 'Échéance annuelle ciblée',
      date_prevue: '2026-03-15',
      priorite: 'Important',
      statut: 'Active',
      recursif: true,
      recurrence_unit: 'annee',
      recurrence_frequency: 1,
      recurrence_interval: 1,
      recurrence_months: [3, 9],
      recurrence_weeks_of_month: [2],
      recurrence_week_days_map: { '2': [2] },
      duree_prevue: 60,
      duree_reelle: 0,
      id_responsable: 1,
    },
  ];
  const personnes: Personne[] = [
    { id_personne: 1, prenom: 'Jean', nom: 'Dupont', entreprise: 'Cabinet', role: 'Responsable', photo: '', type_acteur: 2 },
  ];

  // 1. Archive .zip CSV
  const exportedZip = await ZipLocalSync.exportGlobalAgendasZip({
    agendas: [{ agendaId: 'medical', nom: 'Médical', parametres: params34, elements: complexElements, personnes, refTables: customRefs }],
    skipBrowserDownload: true,
  });
  const parsedGlobal = await ZipLocalSync.inspectGlobalAgendasZip(
    await exportedZip.blob.arrayBuffer(),
    'medical.zip'
  );
  const zAgenda = parsedGlobal.agendas[0];
  const zParams = ZipLocalSync.normalizeIncomingParametres(
    zAgenda.parametresRows[0],
    'Médical',
    buildTestParametres('Médical')
  );
  const zElements = ZipLocalSync.normalizeIncomingElements(zAgenda.elementsRows);
  assert.equal(zParams.default_recurrence_unit, 'semaine');
  assert.equal(zParams.default_recurrence_frequency, 2);
  assert.equal(zParams.default_recurrence_interval, 3);
  assert.equal(zParams.recurrence_projection_horizon_months, 18);
  const zEl1 = zElements.find((e) => e.id_element === 1)!;
  const zEl2 = zElements.find((e) => e.id_element === 2)!;
  assert.equal(zEl1.recurrence_unit, 'mois');
  assert.equal(zEl1.recurrence_frequency, 2);
  assert.equal(zEl1.recurrence_interval, 2);
  assert.deepEqual(zEl1.recurrence_weeks_of_month, [1, 5]);
  assert.deepEqual(zEl1.recurrence_week_days_map, { '1': [1, 3], '5': [5] });
  assert.deepEqual(zEl2.recurrence_months, [3, 9]);

  // 2. Classeur Excel .xlsx
  const xlsxBytes = ExcelSync.buildWorkbookBytes(complexElements, customRefs, params34);
  const xlsxFile = new File([new Uint8Array(xlsxBytes)], 'medical.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const inspectedXlsx = await ExcelSync.inspectExcelFile(xlsxFile);
  assert.equal(inspectedXlsx.importedParametres?.default_recurrence_unit, 'semaine');
  assert.equal(inspectedXlsx.importedParametres?.default_recurrence_frequency, 2);
  assert.equal(inspectedXlsx.importedParametres?.default_recurrence_interval, 3);
  assert.equal(inspectedXlsx.importedParametres?.recurrence_projection_horizon_months, 18);
  const mainSheet = inspectedXlsx.sheets.find((s) => s.name === inspectedXlsx.defaultSheet)!;
  const mappedRows = ExcelSync.applyMappingAndIntegrate(
    [],
    mainSheet.rows,
    inspectedXlsx.detectedMapping,
    'replace',
    customRefs,
    inspectedXlsx.importedRefTables
  );
  const xEl1 = mappedRows.elements.find((e) => e.titre_element === 'Contrôle mensuel complexe')!;
  const xEl2 = mappedRows.elements.find((e) => e.titre_element === 'Échéance annuelle ciblée')!;
  assert.equal(xEl1.recurrence_unit, 'mois');
  assert.deepEqual(xEl1.recurrence_weeks_of_month, [1, 5]);
  assert.deepEqual(xEl1.recurrence_week_days_map, { '1': [1, 3], '5': [5] });
  assert.deepEqual(xEl2.recurrence_months, [3, 9]);

  // 3. Migration ascendante et purge définitive d'un ancien élément Bi-hebdomadaire sans recurrence_unit
  const rawLegacyArchive = {
    agendaId: 'legacy_per',
    nom: 'Ancien Agenda Périodicités',
    parametres: {
      liste_nom: 'Ancien Agenda Périodicités',
      element_color_criterion: 'periodicites',
      custom_sort_config: [
        { field: 'periode', direction: 'asc' },
        { field: 'date_prevue', direction: 'asc' },
      ],
    },
    refTables: {
      ...customRefs,
      periodicites: [{ id: 'per_bi_hebdomadaire', nom: 'Bi-hebdomadaire', couleur: '#06b6d4', systemCode: 'bi_hebdomadaire', ordre: 4 }],
    },
    elements: [
      {
        id_element: 99,
        titre_element: 'Ancien bi-hebdo',
        date_prevue: '2026-12-02',
        priorite: 'Normale',
        statut: 'Active',
        periode: 'Bi-hebdomadaire',
        periodiciteId: 'per_bi_hebdomadaire',
        recursif: true,
        selection: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
      },
    ],
  };
  const migratedLegacyDoc = normalizeElementSchema(rawLegacyArchive) as Record<string, any>;
  assert.equal(wasLegacySchemaMigrated(migratedLegacyDoc), true);
  assert.equal('periodicites' in migratedLegacyDoc.refTables, false, 'Table periodicites purgée');
  assert.equal(migratedLegacyDoc.parametres.element_color_criterion, 'priorites', 'Critère couleur periodicites ramené à priorites');
  assert.deepEqual(migratedLegacyDoc.parametres.custom_sort_config, [{ field: 'date_prevue', direction: 'asc' }]);
  const legacyBiWeekly = normalizeElementRecurrenceConfig(migratedLegacyDoc.elements[0]);
  assert.equal(legacyBiWeekly.recurrence_unit, 'semaine');
  assert.equal(legacyBiWeekly.recurrence_interval, 2);
  assert.equal('periode' in migratedLegacyDoc.elements[0], false, 'Champ periode purgé');
  assert.equal('periodiciteId' in migratedLegacyDoc.elements[0], false, 'Champ periodiciteId purgé');

  // 4. Fusion 3-voies : préservation croisée d'une modification distante sur recurrence_week_days_map et locale sur recurrence_months
  const baseSnap = { elements: complexElements, personnes, parametres: params34, refTables: customRefs };
  const localEdited = {
    ...baseSnap,
    elements: [
      complexElements[0],
      { ...complexElements[1], recurrence_months: [3, 6, 9] as any },
    ],
  };
  const remoteModified = {
    ...baseSnap,
    elements: [
      { ...complexElements[0], recurrence_week_days_map: { '1': [2, 4], '5': [5] } as any },
      complexElements[1],
    ],
  };
  const merged = mergeAgendaStateForRemoteSync(localEdited, remoteModified, true, { baseSnapshot: baseSnap });
  assert.equal(merged.needsRemotePush, true);
  assert.deepEqual(merged.merged.elements[0].recurrence_week_days_map, { '1': [2, 4], '5': [5] });
  assert.deepEqual(merged.merged.elements[1].recurrence_months, [3, 6, 9]);
});

test('Étape 5 — Proposition 10 : Worker interne autonome (ZIP Deflate/Store, SHA-256, PBKDF2-AES-GCM, non-détachement des tampons, terminaison auto & repli transparent)', async () => {
  const pool = new ComputeWorkerPool({
    idleTerminateMs: 25,
    workerFactory: () => createInMemoryScriptWorkerForTest(),
  });

  try {
    // 1. SHA-256 binaire dans le Worker sans détacher le Uint8Array appelant
    const sampleBytes = new TextEncoder().encode('abc');
    const digestHex = await pool.sha256Hex(sampleBytes);
    assert.equal(
      digestHex,
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    assert.equal(sampleBytes.byteLength, 3, 'Le tampon appelant ne doit jamais être détaché');

    // 2. Création et extraction .zip (DeflateRaw + Store) dans le Worker + protections anti-Zip-Slip et CRC32
    const repetitiveJson = new TextEncoder().encode(
      JSON.stringify({ items: Array.from({ length: 120 }, (_, i) => ({ id: i + 1, nom: 'Élément autonome' })) })
    );
    const tinyPngLike = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const zipBytes = await pool.createZip([
      { name: 'agenda_principal.json', bytes: repetitiveJson, lastModifiedMs: 1_760_000_000_000 },
      { name: 'medias/vignette.png', bytes: tinyPngLike, forceStore: true },
    ]);
    assert.equal(repetitiveJson.byteLength > 0, true);
    assert.equal(tinyPngLike.byteLength, 12);

    const extracted = await pool.extractZip(zipBytes);
    assert.equal(extracted.length, 2);
    assert.equal(extracted[0].name, 'agenda_principal.json');
    assert.deepEqual(extracted[0].bytes, repetitiveJson);
    assert.equal(extracted[1].name, 'medias/vignette.png');
    assert.equal(extracted[1].method, 0);
    assert.deepEqual(extracted[1].bytes, tinyPngLike);

    await assert.rejects(
      () => pool.createZip([{ name: '../evasion.json', bytes: sampleBytes }]),
      /Zip Slip/
    );

    const corruptedZip = new Uint8Array(zipBytes);
    corruptedZip[60] ^= 0xff;
    await assert.rejects(() => pool.extractZip(corruptedZip));

    // 3. Chiffrement / déchiffrement PBKDF2-SHA256 + AES-GCM 256 bits dans le Worker + rejet mauvais PIN
    const salt = new Uint8Array(16).map((_, idx) => (idx * 17 + 5) & 0xff);
    const iv = new Uint8Array(12).map((_, idx) => (idx * 29 + 3) & 0xff);
    const plainPayload = new TextEncoder().encode('{"cloudAccessToken":"jeton-ultra-confidentiel"}');
    const cipherBytes = await pool.encryptAesGcmPbkdf2({
      secret: '9472',
      salt,
      iv,
      iterations: 10_000,
      plaintext: plainPayload,
    });
    assert.equal(plainPayload.byteLength > 0, true);
    const decryptedBytes = await pool.decryptAesGcmPbkdf2({
      secret: '9472',
      salt,
      iv,
      iterations: 10_000,
      ciphertext: cipherBytes,
    });
    assert.equal(
      new TextDecoder().decode(decryptedBytes),
      '{"cloudAccessToken":"jeton-ultra-confidentiel"}'
    );
    await assert.rejects(() =>
      pool.decryptAesGcmPbkdf2({
        secret: '0000',
        salt,
        iv,
        iterations: 10_000,
        ciphertext: cipherBytes,
      })
    );

    const statsBeforeIdle = pool.getStats();
    assert.equal(statsBeforeIdle.dispatchedToWorkerCount >= 5, true);
    assert.equal(statsBeforeIdle.fallbackExecutionCount, 0);
    assert.equal(statsBeforeIdle.hasLiveWorker, true);

    // 4. Terminaison automatique du Worker après la période d'inactivité
    await new Promise((r) => setTimeout(r, 45));
    assert.equal(pool.getStats().hasLiveWorker, false);

    // 5. Repli transparent sur le fil courant lorsque Worker est indisponible + coffre PIN de bout en bout
    const fallbackPool = new ComputeWorkerPool({ workerFactory: () => null });
    const fbDigest = await fallbackPool.sha256Hex(sampleBytes);
    assert.equal(fbDigest, digestHex);
    assert.equal(fallbackPool.getStats().fallbackExecutionCount, 1);
    fallbackPool.dispose();

    const idb = new StandaloneIdbStore();
    const vault = new CredentialVault(idb);
    const secretConfig: StorageVaultConfig = {
      mode: 'webdav',
      webdav: {
        baseUrl: 'https://cloud.exemple.fr/remote.php/dav/files/user/Agendas/',
        authType: 'basic',
        username: 'alice',
        password: 'mot-de-passe-fort',
      },
    };
    await vault.saveConfig(secretConfig, 'pin', '2580');
    vault.lockSession();
    await assert.rejects(() => vault.unlockConfig('9999'), (err: unknown) => err instanceof VaultInvalidPinError);
    const unlocked = await vault.unlockConfig('2580');
    assert.equal(unlocked?.webdav?.password, 'mot-de-passe-fort');

    const engineZip = await NativeZipEngine.createZip([
      { name: 'controle.txt', data: 'Intégrité OK' },
    ]);
    const engineExtracted = await NativeZipEngine.extractZip(engineZip);
    assert.equal(engineExtracted.size, 1);
    assert.equal(
      new TextDecoder().decode(engineExtracted.get('controle.txt')!.bytes),
      'Intégrité OK'
    );
  } finally {
    pool.dispose();
  }
});

test('Étape 5 — Propositions 11, 12 & 14 : Veille adaptative, FileSystemObserver natif, sommeil 0 % en arrière-plan et mode économie sur batterie faible', async () => {
  let fakeNowMs = 1_765_000_000_000;
  const gov = new PowerAndSyncGovernor({ now: () => fakeNowMs });
  let syncChecks = 0;

  try {
    // 1. Proposition 11 : Recul progressif (15s -> 30s -> 60s -> 120s -> 300s) puis arrêt complet à >= 5 min d'inactivité
    gov.configureTimers({
      baseAutosaveDelayMs: 300_000,
      storageMode: 'cloud',
      onAdaptiveSyncCheck: async () => {
        syncChecks++;
        return false;
      },
      onSecondaryAutosaveTick: () => {},
    });
    assert.equal(gov.getSnapshot().nextSyncDelayMs, ADAPTIVE_SYNC_BACKOFF_STEPS_MS[0]);
    assert.equal(gov.getSnapshot().hasActiveSyncTimer, true);

    for (let step = 1; step < ADAPTIVE_SYNC_BACKOFF_STEPS_MS.length; step++) {
      await (gov as any).executeAdaptiveTick();
      assert.equal(gov.getSnapshot().backoffStepIndex, step);
      assert.equal(gov.getSnapshot().nextSyncDelayMs, ADAPTIVE_SYNC_BACKOFF_STEPS_MS[step]);
    }

    fakeNowMs += ADAPTIVE_SYNC_MAX_IDLE_MS + 1_000;
    await (gov as any).executeAdaptiveTick();
    assert.equal(syncChecks, ADAPTIVE_SYNC_BACKOFF_STEPS_MS.length);
    assert.equal(gov.getSnapshot().pausedForInactivity, true);
    assert.equal(gov.getSnapshot().hasActiveSyncTimer, false);
    assert.equal(gov.getSnapshot().nextSyncDelayMs, null);

    // Réveil instantané à 15 s sur activité utilisateur
    fakeNowMs += 5_000;
    gov.notifyUserActivity(true);
    assert.equal(gov.getSnapshot().pausedForInactivity, false);
    assert.equal(gov.getSnapshot().backoffStepIndex, 0);
    assert.equal(gov.getSnapshot().nextSyncDelayMs, 15_000);
    assert.equal(gov.getSnapshot().hasActiveSyncTimer, true);

    // En mode 'browser' ou sous observateur natif actif : 0 minuteur périodique de synchronisation
    gov.setActiveStorageMode('browser');
    assert.equal(gov.getSnapshot().hasActiveSyncTimer, false);
    gov.setActiveStorageMode('fsa');
    assert.equal(gov.getSnapshot().hasActiveSyncTimer, true);
    gov.setNativeObserverActive(true);
    assert.equal(gov.getSnapshot().hasActiveSyncTimer, false);
    gov.setNativeObserverActive(false);
    assert.equal(gov.getSnapshot().hasActiveSyncTimer, true);

    // 2. Proposition 14 : Batterie faible (non branchée, <= 20 %) -> espacement x3 + attribut DOM data-low-power="1" + suppression fuite logo
    const prevDoc = (globalThis as any).document;
    const mockDocEl: { dataset: Record<string, string | undefined> } = { dataset: {} };
    (globalThis as any).document = { hidden: false, documentElement: mockDocEl };
    try {
      gov.setManualBatteryStateForTest({ charging: false, level: 0.15 });
      assert.equal(gov.isLowPowerMode(), true);
      assert.equal(gov.getSecondaryIntervalMultiplier(), LOW_POWER_INTERVAL_MULTIPLIER);
      assert.equal(gov.getSnapshot().nextSyncDelayMs, 15_000 * LOW_POWER_INTERVAL_MULTIPLIER);
      assert.equal(mockDocEl.dataset.lowPower, '1');
      assert.equal(
        shouldSuppressEscapeForHeaderState({
          isDndDragging: false,
          isHeaderDndActive: false,
          isLogoMenuDragging: false,
          isLogoDraggableAttr: false,
          directLogoPressActive: false,
          hasOpenModalWhenIdle: false,
          isLowPowerMode: true,
          mode: 'idle',
        }),
        true
      );

      // Retour sur secteur : retour immédiat au cadencement nominal et retrait de data-low-power
      gov.setManualBatteryStateForTest({ charging: true, level: 0.15 });
      assert.equal(gov.isLowPowerMode(), false);
      assert.equal(gov.getSnapshot().nextSyncDelayMs, 15_000);
      assert.equal(mockDocEl.dataset.lowPower, undefined);
    } finally {
      (globalThis as any).document = prevDoc;
    }

    // 3. Proposition 12 : Sommeil total 0 % en arrière-plan (0 minuteur actif + suppression immédiate animation logo)
    gov.enterSleep();
    assert.equal(gov.getSnapshot().sleeping, true);
    assert.equal(gov.getSnapshot().activeTimerCount, 0);
    assert.equal(gov.getSnapshot().hasActiveSyncTimer, false);
    assert.equal(gov.getSnapshot().hasActiveSecondaryAutosaveTimer, false);
    assert.equal(
      shouldSuppressEscapeForHeaderState({
        isDndDragging: false,
        isHeaderDndActive: false,
        isLogoMenuDragging: false,
        isLogoDraggableAttr: false,
        directLogoPressActive: false,
        hasOpenModalWhenIdle: false,
        isDocumentHidden: true,
        mode: 'escaping',
      }),
      true
    );

    // 4. Surveillance native `FileSystemObserver` sur FsaStorageAdapter (filtrage .tmp/.bak et notification .json)
    const prevFsObserver = (globalThis as any).FileSystemObserver;
    let capturedCallback: ((records: any[]) => void) | null = null;
    let disconnected = false;
    (globalThis as any).FileSystemObserver = class MockFileSystemObserver {
      constructor(cb: (records: any[]) => void) {
        capturedCallback = cb;
      }
      async observe(): Promise<void> {}
      disconnect(): void {
        disconnected = true;
      }
    };

    try {
      let wakeCount = 0;
      appPowerGovernor.configureTimers({
        baseAutosaveDelayMs: 300_000,
        storageMode: 'fsa',
        onAdaptiveSyncCheck: async () => false,
        onSecondaryAutosaveTick: () => {},
        onWakeCheck: () => {
          wakeCount++;
        },
      });
      const mockDir: FsaDirectoryHandle = {
        kind: 'directory',
        name: 'DossierAgendas',
        async getFileHandle(name: string): Promise<FsaFileHandle> {
          return {
            kind: 'file',
            name,
            async getFile() {
              return new File(['{}'], name);
            },
            async createWritable() {
              return { async write() {}, async close() {} };
            },
          };
        },
        async getDirectoryHandle(name: string): Promise<FsaDirectoryHandle> {
          return { ...mockDir, name };
        },
        async removeEntry(): Promise<void> {},
        async *entries(): AsyncIterableIterator<[string, FsaFileHandle | FsaDirectoryHandle]> {},
      };
      const fsa = new FsaStorageAdapter(new StandaloneIdbStore());
      await fsa.setDirectoryHandle(mockDir, true);
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(appPowerGovernor.getSnapshot().nativeObserverActive, true);
      assert.equal(appPowerGovernor.getSnapshot().hasActiveSyncTimer, false);
      assert.equal(typeof capturedCallback, 'function');

      // Les écritures temporaires (.tmp / .bak) sont ignorées
      capturedCallback!([{ relativePathComponents: ['agenda.json.tmp'] }, { relativePathComponents: ['agenda.json.bak'] }]);
      await new Promise((r) => setTimeout(r, 260));
      assert.equal(wakeCount, 0);

      // Une modification externe d'un fichier .json réveille immédiatement le gouverneur
      capturedCallback!([{ relativePathComponents: ['agenda_famille.json'] }]);
      await new Promise((r) => setTimeout(r, 260));
      assert.equal(wakeCount, 1);

      fsa.disposeDirectoryObserver();
      assert.equal(disconnected, true);
      assert.equal(appPowerGovernor.getSnapshot().nativeObserverActive, false);
    } finally {
      (globalThis as any).FileSystemObserver = prevFsObserver;
      appPowerGovernor.dispose();
    }
  } finally {
    gov.dispose();
  }
});

test('Étape 2 — Persistance multi-supports et rétrocompatibilité descendante de menu_button_scale & element_badge_button_scale (OfflineDB, JSON, ZIP CSV, Excel .xlsx, Google Sheets, fusion 3-voies)', async () => {
  const {
    DEFAULT_MENU_BUTTON_SCALE,
    DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
    normalizeMenuButtonScale,
    stepMenuButtonScale,
    normalizeElementBadgeButtonScale,
    stepElementBadgeButtonScale,
    createDefaultReferenceTables,
    mergeAgendaStateForRemoteSync,
  } = await import('../logic.ts');

  // 1. Normalisation et pas de 5 % bornés sur [75..150]
  assert.equal(normalizeMenuButtonScale(undefined), DEFAULT_MENU_BUTTON_SCALE);
  assert.equal(normalizeElementBadgeButtonScale(undefined), DEFAULT_ELEMENT_BADGE_BUTTON_SCALE);
  assert.equal(normalizeElementBadgeButtonScale(null), 100);
  assert.equal(normalizeElementBadgeButtonScale(''), 100);
  assert.equal(normalizeElementBadgeButtonScale(40), 75);
  assert.equal(normalizeElementBadgeButtonScale(190), 150);
  assert.equal(normalizeElementBadgeButtonScale(118), 120);
  assert.equal(stepElementBadgeButtonScale(100, 5), 105);
  assert.equal(stepElementBadgeButtonScale(150, 5), 150);
  assert.equal(stepElementBadgeButtonScale(75, -5), 75);
  assert.equal(stepMenuButtonScale(100, 10), 110);

  const refs = createDefaultReferenceTables();
  const sizedParams: Parametres = {
    ...buildTestParametres('Agenda Tailles'),
    menu_button_scale: 135,
    element_badge_button_scale: 125,
    checkbox_size: 32,
    collapse_button_size: 36,
  };
  const sampleElements: AgendaElement[] = [
    {
      id_element: 1,
      selection: false,
      titre_element: 'Élément test dimensionnement',
      date_prevue: '2026-12-05',
      priorite: 'Urgent',
      statut: 'Active',
      recursif: false,
      duree_prevue: 15,
      duree_reelle: 0,
      id_responsable: 1,
    },
  ];
  const samplePersonnes: Personne[] = [
    { id_personne: 1, prenom: 'Claire', nom: 'Martin', entreprise: 'Atelier', role: 'Responsable', photo: '', type_acteur: 2 },
  ];

  // 2. OfflineDB (persistance d'enregistrement complet + rétrocompatibilité sans element_badge_button_scale)
  const { record: normalizedFull } = await OfflineDB.upsertAgendaFromBatchImport({
    forceAgendaId: 'ag_sizes_step2',
    nom: 'Agenda Tailles',
    parametres: sizedParams,
    elements: sampleElements,
    personnes: samplePersonnes,
    refTables: refs,
  });
  assert.equal(normalizedFull.parametres.menu_button_scale, 135);
  assert.equal(normalizedFull.parametres.element_badge_button_scale, 125);

  const legacyPartialParams = { ...buildTestParametres('Ancien Agenda'), menu_button_scale: 115 } as Record<string, unknown>;
  delete legacyPartialParams.element_badge_button_scale;
  const { record: legacyWithoutElemScale } = await OfflineDB.upsertAgendaFromBatchImport({
    forceAgendaId: 'ag_legacy_step2',
    nom: 'Ancien Agenda',
    parametres: legacyPartialParams as unknown as Parametres,
    elements: sampleElements,
    personnes: samplePersonnes,
    refTables: refs,
  });
  assert.equal(legacyWithoutElemScale.parametres.menu_button_scale, 115);
  assert.equal(
    legacyWithoutElemScale.parametres.element_badge_button_scale,
    100,
    'Une sauvegarde antérieure dépourvue de element_badge_button_scale doit retomber proprement sur 100 %'
  );

  // 3. Archive .zip CSV globale & unitaire + rétrocompatibilité CSV ancien sans colonne element_badge_button_scale
  const zipExport = await ZipLocalSync.exportGlobalAgendasZip({
    agendas: [
      {
        agendaId: 'ag_sizes',
        nom: 'Agenda Tailles',
        parametres: sizedParams,
        elements: sampleElements,
        personnes: samplePersonnes,
        refTables: refs,
      },
    ],
    skipBrowserDownload: true,
  });
  const parsedZip = await ZipLocalSync.inspectGlobalAgendasZip(await zipExport.blob.arrayBuffer(), 'sizes.zip');
  const restoredZipParams = ZipLocalSync.normalizeIncomingParametres(
    parsedZip.agendas[0].parametresRows[0],
    'Agenda Tailles',
    buildTestParametres('Agenda Tailles')
  );
  assert.equal(restoredZipParams.menu_button_scale, 135);
  assert.equal(restoredZipParams.element_badge_button_scale, 125);

  const legacyCsvParams = ZipLocalSync.normalizeIncomingParametres(
    { liste_nom: 'Ancien CSV', menu_button_scale: '120' },
    'Ancien CSV',
    buildTestParametres('Ancien CSV')
  );
  assert.equal(legacyCsvParams.menu_button_scale, 120);
  assert.equal(legacyCsvParams.element_badge_button_scale, 100);

  // 4. Classeur Excel .xlsx (aller-retour + rétrocompatibilité feuille Parametres sans la nouvelle clé)
  const xlsxBytes = ExcelSync.buildWorkbookBytes(sampleElements, refs, sizedParams);
  const xlsxFile = new File([new Uint8Array(xlsxBytes)], 'sizes.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const inspectedXlsx = await ExcelSync.inspectExcelFile(xlsxFile);
  assert.equal(inspectedXlsx.importedParametres?.menu_button_scale, 135);
  assert.equal(inspectedXlsx.importedParametres?.element_badge_button_scale, 125);

  const parsedLegacyExcelParam = parseParametresSheetRow({
    liste_nom: 'Ancien Excel',
    menu_button_scale: '110',
  });
  assert.equal(parsedLegacyExcelParam?.menu_button_scale, 110);
  assert.equal(parsedLegacyExcelParam?.element_badge_button_scale, undefined);
  const hydratedLegacyExcelParam: Parametres = {
    ...buildTestParametres('Ancien Excel'),
    ...parsedLegacyExcelParam,
  };
  assert.equal(hydratedLegacyExcelParam.menu_button_scale, 110);
  assert.equal(normalizeElementBadgeButtonScale(hydratedLegacyExcelParam.element_badge_button_scale), 100);
  const preservedExistingScale: Parametres = {
    ...buildTestParametres('Ancien Excel'),
    element_badge_button_scale: 130,
    ...parsedLegacyExcelParam,
  };
  assert.equal(preservedExistingScale.element_badge_button_scale, 130);

  // 5. Fusion 3-voies (mergeAgendaStateForRemoteSync) : préservation indépendante des 2 échelles
  const baseState = {
    elements: sampleElements,
    personnes: samplePersonnes,
    parametres: { ...buildTestParametres('Sync'), menu_button_scale: 100, element_badge_button_scale: 100 },
    refTables: refs,
  };
  const localState = {
    ...baseState,
    parametres: { ...baseState.parametres, element_badge_button_scale: 140 },
  };
  const remoteState = {
    ...baseState,
    parametres: { ...baseState.parametres, menu_button_scale: 125 },
  };
  const merged3Way = mergeAgendaStateForRemoteSync(localState, remoteState, true, { baseSnapshot: baseState });
  assert.equal(merged3Way.merged.parametres.menu_button_scale, 125);
  assert.equal(merged3Way.merged.parametres.element_badge_button_scale, 140);
  assert.equal(merged3Way.needsRemotePush, true);
});

test('Prompt 3 — Export CSV lisible & Archives CSV : 3 options de destination, UTF-8 BOM, geste SAF synchrone et résilience Option 3', async () => {
  const refs = createDefaultReferenceTables();
  const sampleElements: AgendaElement[] = [
    {
      id_element: 101,
      selection: false,
      titre_element: 'Vérification accents éàçùô & export CSV',
      date_prevue: '2026-12-03',
      priorite: 'Urgente',
      statut: 'Active',
      recursif: false,
      duree_prevue: 30,
      duree_reelle: 10,
      id_responsable: 1,
    },
  ];
  const samplePersonnes: Personne[] = [
    { id_personne: 1, type_acteur: 2, prenom: 'Élodie', nom: 'Benoît', role: 'Interne' },
  ];

  // 1. Vérification du BOM UTF-8 (\uFEFF) dans les archives CSV individuelles et globales
  const indivZip = await ZipLocalSync.exportAgendaZipWithBytes({
    agendaName: 'Agenda Études',
    parametres: buildTestParametres('Agenda Études'),
    elements: sampleElements,
    personnes: samplePersonnes,
    refTables: refs,
    skipBrowserDownload: true,
    now: new Date(2026, 11, 3, 9, 5, 0),
  });
  assert.equal(indivZip.filename, 'backup_agenda_etudes_2026-12-03_09-05_csv.zip');
  const indivExtracted = await NativeZipEngine.extractZip(indivZip.bytes);
  for (const csvTable of [
    'elements.csv',
    'personnes.csv',
    'parametres.csv',
    'priorites.csv',
    'statuts.csv',
    'categories.csv',
  ]) {
    const entry = indivExtracted.get(csvTable);
    assert.ok(entry, `La table ${csvTable} doit être présente dans l'archive CSV individuelle`);
    assert.equal(entry.bytes[0], 0xef, `${csvTable} doit débuter par UTF-8 BOM (0xEF)`);
    assert.equal(entry.bytes[1], 0xbb, `${csvTable} doit débuter par UTF-8 BOM (0xBB)`);
    assert.equal(entry.bytes[2], 0xbf, `${csvTable} doit débuter par UTF-8 BOM (0xBF)`);
  }

  const globalZip = await ZipLocalSync.exportGlobalAgendasZip({
    agendas: [
      {
        agendaId: 'etudes',
        nom: 'Agenda Études',
        parametres: buildTestParametres('Agenda Études'),
        personnes: samplePersonnes,
        elements: sampleElements,
        refTables: refs,
      },
    ],
    skipBrowserDownload: true,
    now: new Date(2026, 11, 3, 9, 5, 0),
  });
  assert.equal(globalZip.filename, 'backup_complet_2026-12-03_09-05_csv.zip');
  const globalExtracted = await NativeZipEngine.extractZip(globalZip.bytes);
  const globalElementsCsv = Array.from(globalExtracted.values()).find((e) =>
    e.name.endsWith('/elements.csv')
  );
  assert.ok(globalElementsCsv, 'elements.csv doit être présent dans le sous-dossier de sauvegarde globale CSV');
  assert.equal(globalElementsCsv.bytes[0], 0xef);
  assert.equal(globalElementsCsv.bytes[1], 0xbb);
  assert.equal(globalElementsCsv.bytes[2], 0xbf);
  assert.ok(
    new TextDecoder('utf-8').decode(globalElementsCsv.bytes).includes('Vérification accents éàçùô')
  );

  // 2. Exécution séparée des 3 options sur ExcelSync.exportReadableSpreadsheetFile (format CSV)
  const writtenExternal = new Map<string, string | Uint8Array>();

  // Option 1 : Local uniquement (triggerBrowserDownload: true, externalWriter: null)
  // En environnement Node sans document, triggerCsvOrBytesDownload ne jette pas d'erreur et marque downloaded: true
  const prevDoc = (globalThis as { document?: unknown }).document;
  const prevUrlCreate = URL.createObjectURL;
  const prevUrlRevoke = URL.revokeObjectURL;
  let browserDownloadClicks = 0;
  try {
    (URL as { createObjectURL: (b: Blob) => string }).createObjectURL = () => 'blob:mock-csv';
    (URL as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => {};
    (globalThis as { document?: unknown }).document = {
      body: {
        appendChild() {},
        removeChild() {},
      },
      createElement() {
        return {
          href: '',
          download: '',
          style: {},
          click() {
            browserDownloadClicks += 1;
          },
        };
      },
    };

    // Option 1 (download) : téléchargement navigateur seul, aucune écriture distante
    browserDownloadClicks = 0;
    writtenExternal.clear();
    const csvOpt1 = await ExcelSync.exportReadableSpreadsheetFile({
      agendaName: 'Agenda Études',
      format: 'csv',
      elements: sampleElements,
      refTables: refs,
      personnes: samplePersonnes,
      triggerBrowserDownload: true,
      externalWriter: null,
    });
    assert.match(csvOpt1.filename, /^export_agenda_etudes_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.csv$/);
    assert.equal(csvOpt1.downloaded, true);
    assert.equal(csvOpt1.wroteToDirectory, false);
    assert.equal(browserDownloadClicks, 1);
    assert.equal(writtenExternal.size, 0);
    assert.equal(csvOpt1.bytes[0], 0xef);
    assert.equal(csvOpt1.bytes[1], 0xbb);
    assert.equal(csvOpt1.bytes[2], 0xbf);

    // Option 2 (server) : écriture distante seule sans aucun téléchargement navigateur
    browserDownloadClicks = 0;
    writtenExternal.clear();
    const csvOpt2 = await ExcelSync.exportReadableSpreadsheetFile({
      agendaName: 'Agenda Études',
      format: 'csv',
      elements: sampleElements,
      refTables: refs,
      personnes: samplePersonnes,
      triggerBrowserDownload: false,
      externalWriter: async (fname, payload) => {
        writtenExternal.set(fname, payload);
      },
    });
    assert.equal(csvOpt2.downloaded, false);
    assert.equal(csvOpt2.wroteToDirectory, true);
    assert.equal(browserDownloadClicks, 0, 'Option 2 ne doit déclencher aucun téléchargement navigateur');
    assert.equal(writtenExternal.size, 1);
    const writtenText = String(writtenExternal.get(csvOpt2.filename) || '');
    assert.equal(writtenText.startsWith('\uFEFF'), true, 'Le contenu CSV distant doit débuter par UTF-8 BOM');

    // Option 3 (both) : téléchargement local + écriture distante simultanés
    browserDownloadClicks = 0;
    writtenExternal.clear();
    const csvOpt3 = await ExcelSync.exportReadableSpreadsheetFile({
      agendaName: 'Agenda Études',
      format: 'csv',
      elements: sampleElements,
      refTables: refs,
      personnes: samplePersonnes,
      triggerBrowserDownload: true,
      externalWriter: async (fname, payload) => {
        writtenExternal.set(fname, payload);
      },
    });
    assert.equal(csvOpt3.downloaded, true);
    assert.equal(csvOpt3.wroteToDirectory, true);
    assert.equal(browserDownloadClicks, 1);
    assert.equal(writtenExternal.size, 1);

    // Option 3 avec échec d'écriture distante / refus SAF : le téléchargement local réussit intégralement + directoryWriteError explicite
    browserDownloadClicks = 0;
    const csvOpt3FailedRemote = await ExcelSync.exportReadableSpreadsheetFile({
      agendaName: 'Agenda Études',
      format: 'csv',
      elements: sampleElements,
      refTables: refs,
      personnes: samplePersonnes,
      triggerBrowserDownload: true,
      externalWriter: async () => {
        throw new Error('Permission refusée sur le répertoire virtuel');
      },
    });
    assert.equal(
      csvOpt3FailedRemote.downloaded,
      true,
      'En Option 3, le téléchargement local doit aboutir même si l’écriture distante échoue'
    );
    assert.equal(csvOpt3FailedRemote.wroteToDirectory, false);
    assert.match(csvOpt3FailedRemote.directoryWriteError || '', /Permission refusée/);
    assert.equal(browserDownloadClicks, 1);

    // Option 2 avec échec d'écriture distante : lève l'erreur et ne déclenche aucun téléchargement navigateur
    browserDownloadClicks = 0;
    await assert.rejects(
      async () => {
        await ExcelSync.exportReadableSpreadsheetFile({
          agendaName: 'Agenda Études',
          format: 'csv',
          elements: sampleElements,
          refTables: refs,
          personnes: samplePersonnes,
          triggerBrowserDownload: false,
          externalWriter: async () => {
            throw new Error('Répertoire non connecté');
          },
        });
      },
      /Répertoire non connecté/
    );
    assert.equal(browserDownloadClicks, 0);
  } finally {
    URL.createObjectURL = prevUrlCreate;
    URL.revokeObjectURL = prevUrlRevoke;
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }

  // 3. Vérification statique de capture synchrone du geste SAF et d'alerte modale sur les contrôleurs UI
  const uiSources = readUiModulesSources(process.cwd());
  assert.ok(
    uiSources.includes('prepareFsaUserGestureIfActive?.({ forceManual: true })'),
    'Les contrôleurs UI doivent capturer le geste utilisateur SAF de manière synchrone avant tout await'
  );
  assert.ok(
    uiSources.includes('openStartupStorageErrorModal('),
    'Les contrôleurs UI doivent ouvrir une modale explicite fermable manuellement lorsque la connexion au répertoire fait défaut ou échoue'
  );
  assert.equal(
    uiSources.includes('Boolean(\n          await win.StandaloneStorage?.ensureExternalDirectoryOrServerConnected?.()\n        )'),
    false,
    "L'ancien bug d'évaluation booléenne d'objet sur ensureExternalDirectoryOrServerConnected ne doit plus exister"
  );
});

test('Prompt 9 — Audit exhaustif Sous-modules A, B, C, D & E (Mapping sans en-tête, Profils CRUD, Colonnes ignorées/calculées, Clés étrangères dédoublonnées x5, Périodicités aller-retour, Excel 1900 / CP1252 / RFC 4180 / .xls)', async () => {
  // --- SOUS-MODULE A : Sans en-tête (Colonne A..Z, Colonne AA, zéro perte de la ligne 1), similitude lexicale sans doublon & Profils CRUD ---
  const wideRow1 = Array.from({ length: 28 }, (_, i) => `Valeur_L1_${i + 1}`);
  const wideRow2 = Array.from({ length: 28 }, (_, i) => `Valeur_L2_${i + 1}`);
  const headerless = buildColumnsAndRowObjectsFromMatrix([wideRow1, wideRow2], false);
  assert.equal(headerless.columns[0], 'Colonne A');
  assert.equal(headerless.columns[25], 'Colonne Z');
  assert.equal(headerless.columns[26], 'Colonne AA');
  assert.equal(headerless.columns[27], 'Colonne AB');
  assert.equal(headerless.rows.length, 2, 'La 1ère ligne ne doit jamais être perdue lorsque hasHeaders = false');
  assert.equal(headerless.rows[0]['Colonne A'], 'Valeur_L1_1');
  assert.equal(headerless.rows[0]['Colonne AA'], 'Valeur_L1_27');

  const synColumns = [
    'TîTRÉ_de_l’Élément',
    'Subject duplicate',
    'Due_Date / Échéance',
    'Périodicité_Récurrence',
    'Exécutant terrain',
    'Sous-Traitant',
    'Colonne Inconnue XYZ',
  ];
  const detectedMap = autoDetectAdvancedColumnMapping(synColumns);
  assert.equal(detectedMap['TîTRÉ_de_l’Élément'], 'titre_element');
  assert.equal(
    detectedMap['Subject duplicate'],
    SPREADSHEET_IGNORE_COLUMN_VALUE,
    'Zéro doublon involontaire d’un même champ cible sur deux colonnes'
  );
  assert.equal(detectedMap['Due_Date / Échéance'], 'date_prevue');
  assert.equal(detectedMap['Périodicité_Récurrence'], 'periodicite');
  assert.equal(detectedMap['Exécutant terrain'], 'personne_executant');
  assert.equal(detectedMap['Sous-Traitant'], 'personne_sous_traitant');
  assert.equal(detectedMap['Colonne Inconnue XYZ'], SPREADSHEET_IGNORE_COLUMN_VALUE);

  const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: unknown }).localStorage = memLs;
  try {
    const saved1 = ExcelSync.upsertSavedProfile({
      name: 'Profil Import Chantier',
      hasHeaders: false,
      dateOrder: 'dmy',
      columnToFieldMap: {
        'Colonne A': 'titre_element',
        'Colonne B': SPREADSHEET_IGNORE_COLUMN_VALUE,
      },
      missingFieldRules: {
        date_prevue: { mode: 'today' },
        notes: { mode: 'concat', concatTemplate: 'Réf: {Colonne A}' },
      },
      exportSelectedFields: ['titre_element', 'date_prevue', 'periodicite'],
    });
    assert.equal(ExcelSync.loadMappingProfiles().length, 1);
    const loaded1 = ExcelSync.loadMappingProfiles()[0];
    assert.equal(loaded1.hasHeaders, false);
    assert.equal(loaded1.columnToFieldMap['Colonne B'], SPREADSHEET_IGNORE_COLUMN_VALUE);
    assert.equal(loaded1.missingFieldRules.date_prevue?.mode, 'today');
    assert.deepEqual(loaded1.exportSelectedFields, ['titre_element', 'date_prevue', 'periodicite']);

    const afterRename = ExcelSync.renameSavedProfile(saved1.saved.id, 'Profil Chantier V2');
    assert.equal(afterRename[0].name, 'Profil Chantier V2');

    const afterDelete = ExcelSync.deleteSavedProfile(saved1.saved.id);
    assert.equal(afterDelete.length, 0);
    assert.equal(ExcelSync.loadMappingProfiles().length, 0);
  } finally {
    if (prevLs === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = prevLs;
  }

  // --- SOUS-MODULES B & C : Colonnes ignorées, Règles calculées (Fixe, Date du jour, Incrément, Concaténation) & Lot dédoublonné 5 lignes ---
  const batchRows = [
    { RefCode: 'A1', ExtraCol: 'ignore-1', Cat: 'Projet Alpha', Prio: 'Haute Critique', Stat: 'En validation', Resp: 'Jean Dupont' },
    { RefCode: 'A2', ExtraCol: 'ignore-2', Cat: ' projet alpha ', Prio: 'haute critique', Stat: ' EN VALIDATION ', Resp: '  jean   dupont ' },
    { RefCode: 'A3', ExtraCol: 'ignore-3', Cat: 'PROJET ALPHA', Prio: 'HAUTE   CRITIQUE', Stat: 'en   validation', Resp: 'JEAN DUPONT' },
    { RefCode: 'A4', ExtraCol: 'ignore-4', Cat: 'Prôjet   Alpha', Prio: 'Haute   critique', Stat: 'En  Validation', Resp: 'Dupont Jean' },
    { RefCode: 'A5', ExtraCol: 'ignore-5', Cat: 'projet alpha', Prio: 'haute critique', Stat: 'en validation', Resp: 'jean dupont' },
  ];
  const baseRefs = createDefaultReferenceTables();
  const initialCatsCount = baseRefs.categories.length;
  const initialPriosCount = baseRefs.priorites.length;
  const initialStatsCount = baseRefs.statuts.length;

  const batchImport = transformAdvancedSpreadsheetImport({
    rows: batchRows,
    columnToFieldMap: {
      RefCode: SPREADSHEET_IGNORE_COLUMN_VALUE,
      ExtraCol: SPREADSHEET_IGNORE_COLUMN_VALUE,
      Cat: 'categories',
      Prio: 'priorite',
      Stat: 'statut',
      Resp: 'personne_assigne',
    },
    missingFieldRules: {
      titre_element: { mode: 'increment', incrementPrefix: 'Lot-', incrementStart: 1 },
      date_prevue: { mode: 'today' },
      notes: { mode: 'concat', concatTemplate: 'Code {RefCode} / {Cat}' },
      duree_prevue: { mode: 'fixed', fixedValue: '45' },
    },
    existingElements: [],
    existingRefTables: baseRefs,
    existingPersonnes: [],
    todayIso: '2026-12-04',
    previewRowLimit: 10,
  });

  assert.equal(batchImport.elements.length, 5);
  assert.equal(batchImport.previewRows.length, 5);
  assert.equal(batchImport.elements[0].titre_element, 'Lot-1');
  assert.equal(batchImport.elements[4].titre_element, 'Lot-5');
  assert.equal(batchImport.elements[0].date_prevue, '2026-12-04');
  assert.equal(batchImport.elements[0].notes, 'Code A1 / Projet Alpha');
  assert.equal(batchImport.elements[0].duree_prevue, 45);

  assert.equal(
    batchImport.refTables.categories.length,
    initialCatsCount + 1,
    'Les 5 variantes de "Projet Alpha" ne doivent créer qu’UNE SEULE catégorie'
  );
  assert.equal(
    batchImport.refTables.priorites.length,
    initialPriosCount + 1,
    'Les 5 variantes de "Haute Critique" ne doivent créer qu’UNE SEULE priorité'
  );
  assert.equal(
    batchImport.refTables.statuts.length,
    initialStatsCount + 1,
    'Les 5 variantes de "En validation" ne doivent créer qu’UN SEUL statut'
  );
  assert.equal(
    batchImport.personnes.length,
    1,
    'Les 5 variantes de "Jean Dupont" / "Dupont Jean" ne doivent créer qu’UNE SEULE personne'
  );
  const sharedCatId = batchImport.elements[0].categorieId;
  const sharedPrioId = batchImport.elements[0].prioriteId;
  const sharedStatId = batchImport.elements[0].statutId;
  const sharedRespId = batchImport.elements[0].id_responsable;
  assert.ok(sharedCatId && sharedPrioId && sharedStatId && sharedRespId > 0);
  for (const el of batchImport.elements) {
    assert.equal(el.categorieId, sharedCatId);
    assert.equal(el.prioriteId, sharedPrioId);
    assert.equal(el.statutId, sharedStatId);
    assert.equal(el.id_responsable, sharedRespId);
  }

  // --- SOUS-MODULE D : Périodicités libres, non-blocage des ambiguïtés & aller-retour Export -> Import ---
  const periodicityCases: Array<{
    expr: string;
    recurring: boolean;
    unit: string;
    freq: number;
    interval: number;
  }> = [
    { expr: 'ponctuel', recurring: false, unit: 'aucune', freq: 1, interval: 1 },
    { expr: 'unique', recurring: false, unit: 'aucune', freq: 1, interval: 1 },
    { expr: 'aucune', recurring: false, unit: 'aucune', freq: 1, interval: 1 },
    { expr: 'quotidien', recurring: true, unit: 'jour', freq: 1, interval: 1 },
    { expr: 'hebdomadaire', recurring: true, unit: 'semaine', freq: 1, interval: 1 },
    { expr: 'bi-hebdomadaire', recurring: true, unit: 'semaine', freq: 2, interval: 1 },
    { expr: 'bi-mensuel', recurring: true, unit: 'mois', freq: 2, interval: 1 },
    { expr: 'mensuel', recurring: true, unit: 'mois', freq: 1, interval: 1 },
    { expr: 'annuel', recurring: true, unit: 'annee', freq: 1, interval: 1 },
    { expr: '1x/sem', recurring: true, unit: 'semaine', freq: 1, interval: 1 },
    { expr: '2 x par 2 mois', recurring: true, unit: 'mois', freq: 2, interval: 2 },
    { expr: '4 fois par an', recurring: true, unit: 'annee', freq: 4, interval: 1 },
    { expr: '3x/jour', recurring: true, unit: 'jour', freq: 3, interval: 1 },
    { expr: 'tous les 15 jours', recurring: true, unit: 'jour', freq: 1, interval: 15 },
    { expr: 'tous les 15j', recurring: true, unit: 'jour', freq: 1, interval: 15 },
    { expr: 'toutes les 2 semaines', recurring: true, unit: 'semaine', freq: 1, interval: 2 },
    { expr: 'tous les 3 mois', recurring: true, unit: 'mois', freq: 1, interval: 3 },
  ];
  for (const tc of periodicityCases) {
    const p = parseSpreadsheetPeriodicityText(tc.expr);
    assert.equal(p.recognized, true, `L'expression "${tc.expr}" doit être reconnue`);
    assert.equal(p.isRecurring, tc.recurring, `isRecurring incorrect pour "${tc.expr}"`);
    assert.equal(p.unit, tc.unit, `unit incorrecte pour "${tc.expr}"`);
    assert.equal(p.frequency, tc.freq, `frequency incorrecte pour "${tc.expr}"`);
    assert.equal(p.interval, tc.interval, `interval incorrect pour "${tc.expr}"`);

    const exportedLabel = formatExplicitSpreadsheetPeriodicity({
      isRecurring: p.isRecurring,
      unit: p.unit,
      frequency: p.frequency,
      interval: p.interval,
    });
    const reParsed = parseSpreadsheetPeriodicityText(exportedLabel);
    assert.equal(reParsed.recognized, true, `Le libellé exporté "${exportedLabel}" doit être ré-importable`);
    assert.equal(reParsed.isRecurring, tc.recurring);
    assert.equal(reParsed.unit, tc.unit);
    assert.equal(reParsed.frequency, tc.freq);
    assert.equal(reParsed.interval, tc.interval);
  }

  // Expression non reconnue : signalée par badge d'alerte sans bloquer les autres lignes + correction à la volée
  const mixedPerRows = [
    { Titre: 'Ligne valide', Periodicite: '2 x par 2 mois' },
    { Titre: 'Ligne floue', Periodicite: 'quand il pleut' },
  ];
  const scanUnrecognized = transformAdvancedSpreadsheetImport({
    rows: mixedPerRows,
    columnToFieldMap: { Titre: 'titre_element', Periodicite: 'periodicite' },
    existingElements: [],
    existingRefTables: createDefaultReferenceTables(),
    existingPersonnes: [],
    todayIso: '2026-12-04',
  });
  assert.equal(scanUnrecognized.elements.length, 2, 'Aucune ligne valide ne doit être bloquée');
  assert.equal(scanUnrecognized.elements[0].recursif, true);
  assert.equal(scanUnrecognized.elements[0].recurrence_unit, 'mois');
  assert.equal(scanUnrecognized.elements[0].recurrence_frequency, 2);
  assert.equal(scanUnrecognized.elements[0].recurrence_interval, 2);
  assert.deepEqual(scanUnrecognized.unrecognizedPeriodicities, ['quand il pleut']);
  assert.equal(
    scanUnrecognized.previewRows[1].badges.some((b) => b.kind === 'periodicity_unrecognized'),
    true,
    'La prévisualisation doit signaler visuellement la périodicité non reconnue'
  );

  const overridden = transformAdvancedSpreadsheetImport({
    rows: mixedPerRows,
    columnToFieldMap: { Titre: 'titre_element', Periodicite: 'periodicite' },
    periodicityOverrides: {
      'quand il pleut': { mode: 'custom', unit: 'semaine', frequency: 3, interval: 1 },
    },
    existingElements: [],
    existingRefTables: createDefaultReferenceTables(),
    existingPersonnes: [],
    todayIso: '2026-12-04',
  });
  assert.equal(overridden.elements[1].recursif, true);
  assert.equal(overridden.elements[1].recurrence_unit, 'semaine');
  assert.equal(overridden.elements[1].recurrence_frequency, 3);

  // --- SOUS-MODULE B & C (EXPORT) : Exclusion de colonnes & conversion ID -> Libellé sur CSV, XLSX, XLS et Google Sheets ---
  const parentElement: AgendaElement = {
    ...batchImport.elements[0],
    id_element: 100,
    titre_element: 'Chantier Principal',
    recursif: true,
    recurrence_unit: 'semaine',
    recurrence_frequency: 2,
    recurrence_interval: 1,
  };
  const childElement: AgendaElement = {
    ...batchImport.elements[1],
    id_element: 101,
    titre_element: 'Sous-lot Électricité',
    parentId: 100,
    recursif: true,
    recurrence_unit: 'jour',
    recurrence_frequency: 1,
    recurrence_interval: 15,
  };
  const subsetFields: Array<(typeof SPREADSHEET_TARGET_FIELDS)[number]['key']> = [
    'titre_element',
    'categories',
    'periodicite',
    'parent_label',
    'personne_assigne',
  ];
  const readableTable = buildReadableSpreadsheetExportTable({
    elements: [parentElement, childElement],
    refTables: batchImport.refTables,
    personnes: batchImport.personnes,
    selectedFields: subsetFields,
  });
  assert.deepEqual(readableTable.headers, [
    'Titre',
    'Catégories',
    'Périodicité',
    'Élément parent',
    'Assigné à',
  ]);
  assert.equal(readableTable.rows[0]['Périodicité'], '2 fois par semaine');
  assert.equal(readableTable.rows[1]['Périodicité'], 'Tous les 15 jours');
  assert.equal(readableTable.rows[1]['Élément parent'], 'Chantier Principal');
  assert.equal(readableTable.rows[0]['Catégories'], 'Projet Alpha');
  assert.match(String(readableTable.rows[0]['Assigné à'] ?? ''), /Dupont/i);

  const csvWithBom = serializeReadableSpreadsheetToCsvWithBom(
    {
      elements: [parentElement, childElement],
      refTables: batchImport.refTables,
      personnes: batchImport.personnes,
      selectedFields: subsetFields,
    },
    ';'
  );
  assert.equal(csvWithBom.startsWith('\uFEFF'), true, 'Le marqueur UTF-8 BOM est obligatoire en tête du CSV exporté');

  const gsEngine = new GoogleSheetsHybridEngine({
    storageEngine: new StorageEngine(),
    protocolOverride: 'file:',
  });
  const gsReadableCsv = gsEngine.exportLocalSpreadsheet([parentElement, childElement], {
    format: 'csv',
    agendaName: 'Travail',
    refTables: batchImport.refTables,
    readableMode: true,
    selectedFields: subsetFields,
    personnes: batchImport.personnes,
    triggerDownload: false,
  });
  const gsCsvText = new TextDecoder('utf-8').decode(gsReadableCsv.bytes);
  assert.ok(gsCsvText.includes('2 fois par semaine'));
  assert.ok(gsCsvText.includes('Chantier Principal'));
  assert.equal(gsCsvText.includes('Date prévue'), false, 'Les colonnes exclues ne doivent pas être exportées');

  // --- SOUS-MODULE E : Dates Excel 1900 (bogue Lotus 29/02/1900 = série 60 + fractions d'heures UTC), scan colonne entière MM/JJ/AAAA, CP1252, RFC 4180 multi-lignes & .xls ---
  const serial59 = parseFlexibleSpreadsheetDate(59, 'auto_dmy');
  const serial60 = parseFlexibleSpreadsheetDate(60, 'auto_dmy');
  const serial61 = parseFlexibleSpreadsheetDate(61, 'auto_dmy');
  const serialFrac = parseFlexibleSpreadsheetDate(46113.75, 'auto_dmy');
  assert.equal(serial59.isoDate, '1900-02-28');
  assert.equal(serial60.isoDate, '1900-02-28', 'Série 60 (fictif 29/02/1900 Lotus 1-2-3) doit rester en UTC sans décalage');
  assert.equal(serial61.isoDate, '1900-03-01');
  assert.equal(serialFrac.isoDate, '2026-04-01');
  assert.equal(serialFrac.timeHHMM, '18:00');
  assert.equal(normalizeExcelDateValue(60), '1900-02-28');
  assert.equal(normalizeExcelDateValue(61), '1900-03-01');

  // Détection MM/JJ/AAAA au-delà de la 50e ligne (scan intégral de la colonne) + levée d'ambiguïté <= 12
  const sixtyRowsMdy = Array.from({ length: 60 }, (_, idx) => ({
    Titre: `Item ${idx + 1}`,
    DateCol: idx === 58 ? '04/25/2026' : '04/05/2026',
  }));
  const hint60 = detectDateOrderHintFromSample(sixtyRowsMdy, 'DateCol');
  assert.equal(hint60.suggestedPreference, 'mdy', 'Le scan de date doit inspecter toute la colonne au-delà de 50 lignes');
  const importedMdyAuto = transformAdvancedSpreadsheetImport({
    rows: sixtyRowsMdy,
    columnToFieldMap: { Titre: 'titre_element', DateCol: 'date_prevue' },
    dateOrder: 'auto_dmy',
    existingElements: [],
    existingRefTables: createDefaultReferenceTables(),
    existingPersonnes: [],
    todayIso: '2026-12-04',
  });
  assert.equal(importedMdyAuto.elements[0].date_prevue, '2026-04-05', '04/05/2026 résolu en 5 avril grâce à la ligne 59 (04/25/2026)');
  assert.equal(importedMdyAuto.elements[58].date_prevue, '2026-04-25');

  assert.equal(parseFlexibleSpreadsheetDate('04/05/2026', 'dmy').isoDate, '2026-05-04');
  assert.equal(parseFlexibleSpreadsheetDate('04/05/2026', 'mdy').isoDate, '2026-04-05');

  // Auto-détection Windows-1252 / ANSI sur octets accentués non-UTF-8 + séparateur hors guillemets + cellules multi-lignes RFC 4180
  // "Réunion; interne",2026-12-10,"Ligne 1\n""Ligne 2""\nLigne 3" encodé en Windows-1252 ('é' = 0xE9, '€' = 0x80)
  const rawAnsiString = 'Titre,Date,Notes\r\n"R\xE9union; budget \x80",10/12/2026,"   Ligne 1\r\n""Ligne 2; suite""\r\nLigne 3   "\r\n\r\n';
  const ansiBytes = Uint8Array.from(Array.from(rawAnsiString, (ch) => ch.charCodeAt(0)));
  const decodedAnsi = decodeSpreadsheetCsvBytes(ansiBytes);
  assert.equal(decodedAnsi.encoding, 'windows-1252');
  assert.equal(decodedAnsi.delimiter, ',', 'Le point-virgule entre guillemets ne doit pas fausser la détection de la virgule');
  assert.equal(detectCsvDelimiter('"Col;A","Col;B","Col;C"\n1,2,3'), ',');

  const rfcMatrix = parseRawCsvMatrix(decodedAnsi.text, decodedAnsi.delimiter);
  assert.equal(rfcMatrix.rows.length, 2, 'Les sauts de ligne internes entre guillemets ne doivent jamais scinder la ligne CSV');
  assert.equal(rfcMatrix.rows[1][0], 'Réunion; budget €');
  const builtRfc = buildColumnsAndRowObjectsFromMatrix(rfcMatrix.rows, true);
  assert.equal(builtRfc.rows[0]['Notes'], 'Ligne 1\n"Ligne 2; suite"\nLigne 3');

  // Support .xls BIFF8, .xls HTML-table et rejet explicite de binaire corrompu
  const xlsExport = await ExcelSync.exportReadableSpreadsheetFile({
    agendaName: 'TestXls',
    format: 'xls',
    elements: [parentElement],
    refTables: batchImport.refTables,
    personnes: batchImport.personnes,
    triggerBrowserDownload: false,
  });
  const xlsFileObj = new File([xlsExport.bytes.buffer as ArrayBuffer], 'export_legacy.xls', {
    type: 'application/vnd.ms-excel',
  });
  const inspectedBiffXls = await ExcelSync.inspectSpreadsheetFile(xlsFileObj);
  assert.equal(inspectedBiffXls.sheets[0].rowCount, 1);
  assert.equal(inspectedBiffXls.sheets[0].rows[0]['Titre'], 'Chantier Principal');

  const htmlXlsContent =
    '<html><head><meta charset="utf-8"></head><body><table><tr><th>Titre</th><th>Périodicité</th></tr><tr><td>Export ERP HTML</td><td>tous les 3 mois</td></tr></table></body></html>';
  const htmlXlsFile = new File([new TextEncoder().encode(htmlXlsContent)], 'erp_export.xls', {
    type: 'application/vnd.ms-excel',
  });
  const inspectedHtmlXls = await ExcelSync.inspectSpreadsheetFile(htmlXlsFile);
  assert.equal(inspectedHtmlXls.sheets[0].rowCount, 1);
  assert.equal(inspectedHtmlXls.sheets[0].rows[0]['Titre'], 'Export ERP HTML');

  const corruptBytes = new Uint8Array([0x13, 0x00, 0xff, 0x00, 0x89, 0x42, 0x00, 0x7f]);
  const corruptXlsFile = new File([corruptBytes], 'corrompu.xls', {
    type: 'application/vnd.ms-excel',
  });
  await assert.rejects(
    async () => {
      await ExcelSync.inspectSpreadsheetFile(corruptXlsFile);
    },
    /illisible|corrompu/i
  );
});

test('Étape 5/11: Aller-retour .zip CSV avec module etats_personnalises, rétrocompatibilité Active/Blocage et statuts personnalisés legacy, purge & fusion 3-voies', async () => {
  const {
    createDefaultReferenceTables,
    ensureReferenceTablesForElements,
    ETAT_CYCLE_TEMPLATES,
    mergeAgendaStateForRemoteSync,
    purgeEtatsModuleData,
  } = await import('../logic.ts');

  const baseRefs = createDefaultReferenceTables();
  const achatsTpl = ETAT_CYCLE_TEMPLATES.find((t) => t.id === 'achats_ventes')!;
  const activeEtats = achatsTpl.items.map((it) => ({ ...it }));
  const expedieEtat = activeEtats.find((it) => it.nom === 'Expédié')!;

  const activeParams: Parametres = {
    ...buildTestParametres('Suivi Commandes'),
    enabled_modules: ['etats_personnalises'],
    etats_template_id: 'achats_ventes',
  };
  const activeElements: AgendaElement[] = [
    {
      id_element: 1,
      selection: false,
      titre_element: 'Colis fournisseur A',
      date_prevue: '2026-12-10',
      priorite: 'Haute',
      statut: 'Activé',
      etat: expedieEtat.nom,
      etatId: expedieEtat.id,
      recursif: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
    },
    {
      id_element: 2,
      selection: false,
      titre_element: 'Dossier bloqué douane',
      date_prevue: '2026-12-11',
      priorite: 'Urgent',
      statut: 'Bloqué',
      recursif: false,
      duree_prevue: 45,
      duree_reelle: 0,
      id_responsable: 1,
    },
  ];
  const personnes: Personne[] = [
    { id_personne: 1, type_acteur: 2, prenom: 'Camille', nom: 'Durand', role: 'Responsable' },
  ];

  // 1. Export / Import .zip individuel avec module actif (etats.csv + etat/etatId + enabled_modules/etats_template_id)
  const singleExport = await ZipLocalSync.exportAgendaZipWithBytes({
    agendaName: 'Suivi Commandes',
    parametres: activeParams,
    elements: activeElements,
    personnes,
    refTables: { ...baseRefs, etats: activeEtats },
    skipBrowserDownload: true,
    now: new Date('2026-12-11T10:00:00Z'),
  });
  const inspectedSingle = await ZipLocalSync.inspectZipFile(
    singleExport.bytes,
    singleExport.filename
  );
  assert.equal(inspectedSingle.tables.some((t) => t.tableName === 'etats'), true);
  assert.equal(inspectedSingle.refTables.etats?.length, activeEtats.length);
  assert.equal(inspectedSingle.refTables.etats?.some((e) => e.id === expedieEtat.id), true);

  const reimportedElemsSingle = ZipLocalSync.normalizeIncomingElements(inspectedSingle.elementsRows);
  const reimportedEl1 = reimportedElemsSingle.find((e) => e.id_element === 1)!;
  const reimportedEl2 = reimportedElemsSingle.find((e) => e.id_element === 2)!;
  assert.equal(reimportedEl1.statut, 'Activé');
  assert.equal(reimportedEl1.etat, 'Expédié');
  assert.equal(reimportedEl1.etatId, expedieEtat.id);
  assert.equal(reimportedEl2.statut, 'Bloqué');
  assert.equal(reimportedEl2.etat, undefined);

  const reimportedParamsSingle = ZipLocalSync.normalizeIncomingParametres(
    inspectedSingle.parametresRows[0],
    'Suivi Commandes',
    buildTestParametres('Autre')
  );
  assert.deepEqual(reimportedParamsSingle.enabled_modules, ['etats_personnalises']);
  assert.equal(reimportedParamsSingle.etats_template_id, 'achats_ventes');

  // Aller-retour global multi-agendas avec module actif
  const globalExport = await ZipLocalSync.exportGlobalAgendasZip({
    agendas: [
      {
        agendaId: 'suivi_commandes',
        nom: 'Suivi Commandes',
        parametres: activeParams,
        elements: activeElements,
        personnes,
        refTables: { ...baseRefs, etats: activeEtats },
      },
    ],
    dateIso: '2026-12-11',
    skipBrowserDownload: true,
  });
  const inspectedGlobal = await ZipLocalSync.inspectGlobalAgendasZip(
    globalExport.bytes,
    globalExport.filename
  );
  assert.equal(inspectedGlobal.agendas[0].tables.some((t) => t.tableName === 'etats'), true);
  assert.equal(inspectedGlobal.agendas[0].refTables.etats?.length, activeEtats.length);

  // 2. Purge du module : export sans etats.csv et ré-import sans fuite depuis un AppState actif
  const purged = purgeEtatsModuleData(
    { ...baseRefs, etats: activeEtats },
    activeElements,
    activeParams
  );
  const purgedExport = await ZipLocalSync.exportAgendaZipWithBytes({
    agendaName: 'Suivi Commandes',
    parametres: purged.parametres,
    elements: purged.elements,
    personnes,
    refTables: purged.refTables,
    skipBrowserDownload: true,
    now: new Date('2026-12-11T10:05:00Z'),
  });
  const inspectedPurged = await ZipLocalSync.inspectZipFile(
    purgedExport.bytes,
    purgedExport.filename
  );
  assert.equal(inspectedPurged.tables.some((t) => t.tableName === 'etats'), false);
  assert.equal(inspectedPurged.tables.length, 6);
  assert.equal(inspectedPurged.refTables.etats, undefined);

  const purgedParamsImported = ZipLocalSync.normalizeIncomingParametres(
    inspectedPurged.parametresRows[0],
    'Suivi Commandes',
    activeParams
  );
  assert.deepEqual(purgedParamsImported.enabled_modules, []);
  assert.equal(purgedParamsImported.etats_template_id, undefined);
  const purgedElemsImported = ZipLocalSync.normalizeIncomingElements(inspectedPurged.elementsRows);
  assert.equal(purgedElemsImported.every((e) => e.etat === undefined && e.etatId === undefined), true);

  // 3. Rétrocompatibilité ancien .zip sans etats.csv avec 'Active' / 'Blocage' uniquement
  const legacyActiveBlocageBytes = await NativeZipEngine.createZip([
    {
      name: 'parametres.csv',
      data: 'liste_nom,liste_fichier,theme\nLegacy Simple,legacy.zip,sombre\n',
    },
    {
      name: 'elements.csv',
      data:
        'id_element,titre_element,date_prevue,priorite,statut\n' +
        '1,Tache Legacy Active,2026-12-12,Normale,Active\n' +
        '2,Tache Legacy Blocage,2026-12-13,Haute,Blocage\n',
    },
    {
      name: 'statuts.csv',
      data:
        'id,nom,couleur,ordre,customOrder\n' +
        'stat_active,Active,#3b82f6,1,1\n' +
        'stat_blocage,Blocage,#ef4444,2,1\n',
    },
  ]);
  const inspectedLegacySimple = await ZipLocalSync.inspectZipFile(
    legacyActiveBlocageBytes,
    'legacy_simple.zip'
  );
  assert.equal(inspectedLegacySimple.refTables.etats, undefined);
  const legacySimpleElems = ensureReferenceTablesForElements(
    inspectedLegacySimple.refTables,
    ZipLocalSync.normalizeIncomingElements(inspectedLegacySimple.elementsRows)
  ).elements;
  assert.equal(legacySimpleElems.find((e) => e.id_element === 1)?.statut, 'Activé');
  assert.equal(legacySimpleElems.find((e) => e.id_element === 2)?.statut, 'Bloqué');
  const legacySimpleParams = ZipLocalSync.normalizeIncomingParametres(
    inspectedLegacySimple.parametresRows[0],
    'Legacy Simple',
    activeParams
  );
  assert.equal(legacySimpleParams.enabled_modules, undefined);
  assert.equal(legacySimpleParams.etats_template_id, undefined);

  // 4. Rétrocompatibilité ancien .zip sans etats.csv avec ancien statut personnalisé + 'Active'/'Blocage'
  const legacyCustomStatusBytes = await NativeZipEngine.createZip([
    {
      name: 'parametres.csv',
      data: 'liste_nom,liste_fichier,theme\nLegacy Custom,legacy_custom.zip,sombre\n',
    },
    {
      name: 'elements.csv',
      data:
        'id_element,titre_element,date_prevue,priorite,statut\n' +
        '1,Verifier devis,2026-12-14,Normale,En validation\n' +
        '2,Relancer client,2026-12-15,Haute,Active\n' +
        '3,Attente piece,2026-12-16,Urgent,Blocage\n',
    },
    {
      name: 'statuts.csv',
      data:
        'id,nom,couleur,ordre,customOrder\n' +
        'stat_active,Active,#3b82f6,1,1\n' +
        'stat_blocage,Blocage,#ef4444,2,1\n' +
        'stat_custom_val,En validation,#15803d,3,1\n',
    },
  ]);
  const inspectedLegacyCustom = await ZipLocalSync.inspectZipFile(
    legacyCustomStatusBytes,
    'legacy_custom.zip'
  );
  assert.ok(Array.isArray(inspectedLegacyCustom.refTables.etats));
  assert.equal(
    inspectedLegacyCustom.refTables.etats?.some((e) => e.nom === 'En validation' && e.couleur === '#15803d'),
    true
  );
  const migratedCustomElements = ensureReferenceTablesForElements(
    inspectedLegacyCustom.refTables,
    ZipLocalSync.normalizeIncomingElements(inspectedLegacyCustom.elementsRows)
  ).elements;
  const migratedEl1 = migratedCustomElements.find((e) => e.id_element === 1)!;
  assert.equal(migratedEl1.statut, 'Activé');
  assert.equal(migratedEl1.etat, 'En validation');
  assert.ok(migratedEl1.etatId);
  assert.equal(migratedCustomElements.find((e) => e.id_element === 3)?.statut, 'Bloqué');
  const legacyCustomParams = ZipLocalSync.normalizeIncomingParametres(
    inspectedLegacyCustom.parametresRows[0],
    'Legacy Custom',
    buildTestParametres('Défaut')
  );
  assert.deepEqual(legacyCustomParams.enabled_modules, ['etats_personnalises']);

  // 5. Fusion 3-voies (mergeAgendaStateForRemoteSync) : préservation active & propagation de purge
  const syncedBase = ensureReferenceTablesForElements(
    { ...baseRefs, etats: activeEtats },
    activeElements,
    { parametres: activeParams }
  );
  const baseSnap = {
    parametres: { ...activeParams },
    personnes,
    elements: syncedBase.elements,
    refTables: syncedBase.refTables,
    updatedAt: '2026-12-11T09:00:00.000Z',
  };
  const customNewEtat = {
    id: 'etat_controle_ok',
    nom: 'Contrôle OK',
    couleur: '#15803d',
    ordre: activeEtats.length + 1,
    customOrder: true,
  };
  const localEditedMerge = {
    ...baseSnap,
    refTables: {
      ...baseSnap.refTables,
      etats: [...(baseSnap.refTables.etats || []), customNewEtat],
    },
    elements: baseSnap.elements.map((el) =>
      el.id_element === 1 ? { ...el, etat: customNewEtat.nom, etatId: customNewEtat.id } : el
    ),
    updatedAt: '2026-12-11T09:05:00.000Z',
  };
  const remoteEditedMerge = {
    ...baseSnap,
    elements: baseSnap.elements.map((el) =>
      el.id_element === 2 ? { ...el, titre_element: 'Dossier bloqué douane (MAJ distant)' } : el
    ),
    updatedAt: '2026-12-11T09:04:00.000Z',
  };
  const activeMergeRes = mergeAgendaStateForRemoteSync(localEditedMerge, remoteEditedMerge, true, {
    baseSnapshot: baseSnap,
  });
  assert.deepEqual(activeMergeRes.merged.parametres.enabled_modules, ['etats_personnalises']);
  assert.equal(activeMergeRes.merged.parametres.etats_template_id, 'achats_ventes');
  assert.equal(
    activeMergeRes.merged.refTables?.etats?.some((e) => e.id === customNewEtat.id),
    true
  );
  assert.equal(
    activeMergeRes.merged.elements.find((e) => e.id_element === 1)?.etatId,
    customNewEtat.id
  );
  assert.equal(
    activeMergeRes.merged.elements.find((e) => e.id_element === 2)?.titre_element,
    'Dossier bloqué douane (MAJ distant)'
  );

  // Purge confirmée localement propagée face à un état distant non purgé
  const purgedLocalMergeState = purgeEtatsModuleData(
    baseSnap.refTables,
    baseSnap.elements,
    baseSnap.parametres
  );
  const purgeMergeRes = mergeAgendaStateForRemoteSync(
    {
      parametres: purgedLocalMergeState.parametres,
      personnes,
      elements: purgedLocalMergeState.elements,
      refTables: purgedLocalMergeState.refTables,
      updatedAt: '2026-12-11T09:10:00.000Z',
    },
    remoteEditedMerge,
    true,
    { baseSnapshot: baseSnap }
  );
  assert.equal(purgeMergeRes.needsRemotePush, true);
  assert.deepEqual(purgeMergeRes.merged.parametres.enabled_modules, []);
  assert.equal(purgeMergeRes.merged.parametres.etats_template_id, undefined);
  assert.equal(purgeMergeRes.merged.refTables?.etats, undefined);
  assert.equal(
    purgeMergeRes.merged.elements.every((e) => e.etat === undefined && e.etatId === undefined),
    true
  );
  assert.equal(
    purgeMergeRes.merged.elements.find((e) => e.id_element === 2)?.titre_element,
    'Dossier bloqué douane (MAJ distant)'
  );
});

test('Correctif Zéro Trace & Option B — Persistance tableurs (.xlsx / .csv / Google Sheets), enabled_modules: [] et préservation multi-modules', async () => {
  const baseRefs = createDefaultReferenceTables();
  const achatsTpl = ETAT_CYCLE_TEMPLATES.find((t) => t.id === 'achats_ventes')!;
  const activeEtats = achatsTpl.items.map((it) => ({ ...it }));
  const expedieEtat = activeEtats.find((it) => it.nom === 'Expédié')!;

  const personnes: Personne[] = [
    { id_personne: 1, type_acteur: 2, prenom: 'Camille', nom: 'Martin', role: 'Responsable' },
  ];
  const activeParams: Parametres = {
    ...buildTestParametres('Suivi Multi-Modules'),
    enabled_modules: ['etats_personnalises'],
    etats_template_id: 'achats_ventes',
  };
  const activeElements: AgendaElement[] = [
    {
      id_element: 11,
      selection: false,
      titre_element: 'Commande #11',
      date_prevue: '2026-12-12',
      priorite: 'Haute',
      statut: 'Activé',
      etat: expedieEtat.nom,
      etatId: expedieEtat.id,
      recursif: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
    },
  ];

  // 1. Export / ré-import .xlsx complet via ExcelSync + inspectExcelFile
  const activeXlsxBytes = ExcelSync.buildWorkbookBytes(
    activeElements,
    { ...baseRefs, etats: activeEtats },
    activeParams
  );
  const activeXlsxFile = new File([activeXlsxBytes.buffer as ArrayBuffer], 'active_modules.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const inspectedActiveXlsx = await ExcelSync.inspectExcelFile(activeXlsxFile);
  assert.equal(inspectedActiveXlsx.sheets.some((s) => s.name === 'Etats'), true);
  assert.deepEqual(inspectedActiveXlsx.importedParametres?.enabled_modules, ['etats_personnalises']);
  assert.equal(inspectedActiveXlsx.importedParametres?.etats_template_id, 'achats_ventes');
  assert.equal(inspectedActiveXlsx.importedRefTables?.etats?.length, activeEtats.length);

  // 2. Garde-fou explicite enabled_modules: [] vs legacy undefined dans .xlsx & ZipLocalSync
  const explicitEmptyParams: Parametres = {
    ...buildTestParametres('Sans Modules Explicite'),
    enabled_modules: [],
  };
  const explicitEmptyXlsxBytes = ExcelSync.buildWorkbookBytes(
    [{ ...activeElements[0], etat: undefined, etatId: undefined }],
    baseRefs,
    explicitEmptyParams
  );
  const explicitEmptyXlsxFile = new File(
    [explicitEmptyXlsxBytes.buffer as ArrayBuffer],
    'explicit_empty.xlsx',
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
  );
  const inspectedEmptyXlsx = await ExcelSync.inspectExcelFile(explicitEmptyXlsxFile);
  assert.equal(inspectedEmptyXlsx.sheets.some((s) => s.name === 'Etats'), false);
  assert.deepEqual(inspectedEmptyXlsx.importedParametres?.enabled_modules, []);
  assert.equal(inspectedEmptyXlsx.importedParametres?.etats_template_id, undefined);
  assert.equal(inspectedEmptyXlsx.importedRefTables?.etats, undefined);

  const normalizedExplicitZip = ZipLocalSync.normalizeIncomingParametres(
    { liste_nom: 'Reinstall', enabled_modules: '[]' },
    'Reinstall',
    activeParams
  );
  assert.deepEqual(normalizedExplicitZip.enabled_modules, []);

  const normalizedLegacyZip = ZipLocalSync.normalizeIncomingParametres(
    { liste_nom: 'Legacy Sans Colonne' },
    'Legacy Sans Colonne',
    activeParams
  );
  assert.equal(normalizedLegacyZip.enabled_modules, undefined);

  // 3. Export lisible .xlsx / .csv & GoogleSheetsSync local (Zéro Trace quand désactivé, colonne présente quand actif)
  const readableActiveXlsx = await ExcelSync.exportReadableSpreadsheetFile({
    agendaName: 'Suivi',
    format: 'xlsx',
    elements: activeElements,
    refTables: { ...baseRefs, etats: activeEtats },
    personnes,
    parametres: activeParams,
    triggerBrowserDownload: false,
  });
  const readableActiveFile = new File(
    [readableActiveXlsx.bytes.buffer as ArrayBuffer],
    readableActiveXlsx.filename,
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
  );
  const inspectedReadableActive = await GoogleSheetsSync.inspectLocalSpreadsheetFile(
    readableActiveFile,
    undefined,
    { parametres: activeParams }
  );
  assert.equal(
    inspectedReadableActive.headers.some((h) => h.toLowerCase().includes('état')),
    true,
    'La colonne État personnalisé doit être exportée quand le module est actif'
  );
  assert.equal(inspectedReadableActive.detectedMapping['État personnalisé'] || inspectedReadableActive.detectedMapping['État'], 'etat');

  const readableDisabledCsv = await ExcelSync.exportReadableSpreadsheetFile({
    agendaName: 'Suivi',
    format: 'csv',
    elements: activeElements,
    refTables: { ...baseRefs, etats: activeEtats },
    personnes,
    parametres: explicitEmptyParams,
    triggerBrowserDownload: false,
  });
  const readableDisabledFile = new File([readableDisabledCsv.bytes.buffer as ArrayBuffer], readableDisabledCsv.filename, {
    type: 'text/csv',
  });
  const inspectedReadableDisabled = await GoogleSheetsSync.inspectLocalSpreadsheetFile(
    readableDisabledFile,
    undefined,
    { parametres: explicitEmptyParams }
  );
  assert.equal(
    inspectedReadableDisabled.headers.some((h) => h.toLowerCase().includes('état')),
    false,
    'Zéro Trace : aucune colonne État ne doit fuiter dans l’export CSV quand le module est désactivé'
  );

  // 4. GoogleSheetsSync.exportLocalSpreadsheet + inspectLocalSpreadsheetFile + applyMappingAndIntegrate
  const localGsheetExport = GoogleSheetsSync.exportLocalSpreadsheet({
    format: 'xlsx',
    agendaName: 'GSheet Multi',
    elements: activeElements,
    refTables: { ...baseRefs, etats: activeEtats },
    personnes,
    parametres: activeParams,
    triggerDownload: false,
    readableMode: false,
  });
  const localGsheetFile = new File(
    [localGsheetExport.bytes.buffer as ArrayBuffer],
    localGsheetExport.filename,
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
  );
  const inspectedGsheet = await GoogleSheetsSync.inspectLocalSpreadsheetFile(localGsheetFile, undefined, {
    parametres: activeParams,
  });
  assert.equal(inspectedGsheet.sheetNames.includes('Etats'), true);
  assert.deepEqual(inspectedGsheet.importedParametres?.enabled_modules, ['etats_personnalises']);

  const integratedDisabled = GoogleSheetsSync.applyMappingAndIntegrate(
    [],
    inspectedGsheet.rows,
    inspectedGsheet.detectedMapping,
    'replace',
    baseRefs,
    inspectedGsheet.importedRefTables,
    { parametres: explicitEmptyParams }
  );
  assert.equal(integratedDisabled.refTables.etats, undefined);
  assert.equal(
    integratedDisabled.elements.every((e) => e.etat === undefined && e.etatId === undefined),
    true,
    'Zéro Trace à l’intégration tableur lorsque le module cible est désactivé'
  );

  // 5. Option B multi-modules : préservation d'un second module lors de la purge ciblée + ré-import .xlsx/.zip
  const multiModuleParams = {
    ...activeParams,
    enabled_modules: ['etats_personnalises', 'autre_module'],
  } as unknown as Parametres;
  assert.deepEqual(normalizeEnabledModuleIds(multiModuleParams.enabled_modules), [
    'etats_personnalises',
    'autre_module',
  ]);

  const multiXlsxBytes = ExcelSync.buildWorkbookBytes(
    activeElements,
    { ...baseRefs, etats: activeEtats },
    multiModuleParams
  );
  const inspectedMultiXlsx = await ExcelSync.inspectExcelFile(
    new File([multiXlsxBytes.buffer as ArrayBuffer], 'multi_modules.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  );
  assert.deepEqual(inspectedMultiXlsx.importedParametres?.enabled_modules, [
    'etats_personnalises',
    'autre_module',
  ]);

  const purgedSingleFromMulti = purgeModuleData(
    'etats_personnalises',
    { ...baseRefs, etats: activeEtats },
    activeElements,
    multiModuleParams
  );
  assert.deepEqual(purgedSingleFromMulti.parametres.enabled_modules, ['autre_module']);
  assert.equal(purgedSingleFromMulti.parametres.etats_template_id, undefined);
  assert.equal(purgedSingleFromMulti.refTables.etats, undefined);
  assert.equal(
    purgedSingleFromMulti.elements.every((e) => e.etat === undefined && e.etatId === undefined),
    true
  );

  const multiZipExport = await ZipLocalSync.exportAgendaZipWithBytes({
    agendaName: 'Multi Modules',
    parametres: purgedSingleFromMulti.parametres,
    elements: purgedSingleFromMulti.elements,
    personnes,
    refTables: purgedSingleFromMulti.refTables,
    skipBrowserDownload: true,
    now: new Date('2026-12-12T12:00:00Z'),
  });
  const inspectedMultiZip = await ZipLocalSync.inspectZipFile(multiZipExport.bytes, multiZipExport.filename);
  const reimportedMultiParams = ZipLocalSync.normalizeIncomingParametres(
    inspectedMultiZip.parametresRows[0],
    'Multi Modules',
    buildTestParametres('Fallback')
  );
  assert.deepEqual(reimportedMultiParams.enabled_modules, ['autre_module']);
});

test('Zéro Trace dossier local CSV — pushToLocalDirectory supprime le fichier <prefix>_etats.csv obsolète après désinstallation', async () => {
  const files = new Map<string, string>();
  const makeDir = (): FileSystemDirectoryHandle =>
    ({
      kind: 'directory',
      name: 'CsvLocalSyncTestDir',
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
      getFileHandle: async (name: string, opts?: { create?: boolean }) => {
        if (!files.has(name)) {
          if (!opts?.create) {
            const err = new Error(`File not found: ${name}`);
            err.name = 'NotFoundError';
            throw err;
          }
          files.set(name, '');
        }
        return {
          kind: 'file',
          name,
          getFile: async () => new File([files.get(name) || ''], name, { type: 'text/csv' }),
          createWritable: async () => {
            let buffer = '';
            return {
              write: async (chunk: unknown) => {
                if (typeof chunk === 'string') {
                  buffer += chunk;
                } else if (chunk instanceof Uint8Array) {
                  buffer += new TextDecoder().decode(chunk);
                } else if (chunk instanceof Blob) {
                  buffer += await chunk.text();
                }
              },
              close: async () => {
                files.set(name, buffer);
              },
            };
          },
        } as unknown as FileSystemFileHandle;
      },
      removeEntry: async (name: string) => {
        if (!files.has(name)) {
          const err = new Error(`Not found: ${name}`);
          err.name = 'NotFoundError';
          throw err;
        }
        files.delete(name);
      },
    }) as unknown as FileSystemDirectoryHandle;

  const prevWin = (globalThis as { window?: unknown }).window;
  try {
    (globalThis as { window?: unknown }).window = {
      showDirectoryPicker: async () => makeDir(),
    };
    await ZipLocalSync.pickLocalDirectory();

    const baseRefs = createDefaultReferenceTables();
    const activeParams = {
      ...buildTestParametres('Chantier Local'),
      enabled_modules: ['etats_personnalises'],
      etats_template_id: 'standard',
    } as Parametres;
    const activeEtats = [{ id: 'etat_prep', nom: 'En préparation', couleur: '#0284c7', ordre: 1 }];
    const activeElements: AgendaElement[] = [
      {
        id_element: 1,
        selection: false,
        titre_element: 'Pose fenêtre',
        date_prevue: '2026-12-12',
        prioriteId: 'prio_normale',
        priorite: 'Normale',
        statutId: 'stat_active',
        statut: 'Activé',
        etatId: 'etat_prep',
        etat: 'En préparation',
        recursif: false,
        duree_prevue: 30,
        duree_reelle: 0,
        id_responsable: 1,
      },
    ];

    const pushWithModule = await ZipLocalSync.pushToLocalDirectory({
      agendaName: 'Chantier Local',
      parametres: activeParams,
      elements: activeElements,
      personnes: [],
      refTables: { ...baseRefs, etats: activeEtats },
    });
    assert.equal(pushWithModule.filesWritten.includes('chantier_local_etats.csv'), true);
    assert.equal(files.has('chantier_local_etats.csv'), true);

    const purged = purgeModuleData(
      'etats_personnalises',
      { ...baseRefs, etats: activeEtats },
      activeElements,
      activeParams
    );
    const pushWithoutModule = await ZipLocalSync.pushToLocalDirectory({
      agendaName: 'Chantier Local',
      parametres: purged.parametres,
      elements: purged.elements,
      personnes: [],
      refTables: purged.refTables,
    });
    assert.equal(pushWithoutModule.filesWritten.includes('chantier_local_etats.csv'), false);
    assert.equal(files.has('chantier_local_etats.csv'), false, 'Le fichier _etats.csv obsolète doit être supprimé du dossier local');

    const reinspected = await ZipLocalSync.inspectLocalDirectoryAgenda('Chantier Local');
    assert.equal(reinspected.refTables.etats, undefined);
    assert.equal(reinspected.filesFound.some((f) => f.endsWith('_etats.csv')), false);
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});








