import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  MemoryLocalStorage,
  buildTestParametres,
  readIndexHtmlWithStylesAndUi,
} from './testHelpers.ts';
import {
  APP_VERSION,
  applyGranularConflictDecisions,
  createDefaultReferenceTables,
  detectGranularSyncConflicts,
  generatePermanentItemUid,
  isSuspiciousAgendaRemoteWipe,
  mergeAgendaStateForRemoteSync,
  mergeRecurrenceExceptions3Way,
  stampAgendaItemsUpdatedAt,
  type GranularSyncConflictItem,
  type SyncConflictResolutionChoice,
  type Parametres,
  type AgendaElement,
  type Personne,
} from '../logic';
import { ZipLocalSync } from '../zipLocalSync';
import {
  AGENDA_INDEX_FILENAME,
  BACKUPS_SUBDIR_NAME,
  CROSS_TAB_LOCK_PREFIX,
  FORM_DRAFT_LS_PREFIX,
  FsaStorageAdapter,
  MEDIAS_SUBDIR_NAME,
  STORAGE_SCHEMA_VERSION,
  StorageEngine,
  StorageEngineError,
  TAB_LEASE_LS_PREFIX,
  WAL_LS_KEY_PREFIX,
  attachPayloadSha256,
  buildAgendaJsonFilename,
  buildAgendaOpsFilename,
  buildGoogleDriveOAuthUrlParams,
  buildGoogleWorkspacePopupCustomParameters,
  clearCachedGoogleWorkspaceToken,
  computeCanonicalPayloadSha256,
  getGoogleWorkspaceAccessToken,
  parseInlineMediaDataUrl,
  parseSyncConflictDuplicateFilename,
  sanitizeAndParseStorageJson,
  setSilentGoogleDriveRefreshOverrideForTests,
  sha256Hex,
  verifyPayloadSha256IfPresent,
  withCrossTabStorageLock,
  type AgendaFileDocument,
  type FsaDirectoryHandle,
  type FsaFileHandle,
  type FsaWritableFileStream,
  type ConflictResolutionChoice,
} from '../storageEngine';
import {
  BackupZipManager,
  LegacyMigrationEngine,
  NativeZipEngine,
} from '../autonomousEngines';
import { StorageModeController } from '../storageModeController';
import { storageEngine as sharedStorageEngine } from '../standaloneCore';
import OfflineDB from '../offlineStorage';
import { ActivityTracker } from '../activityTracker';
import {
  BrowserRevisionMonitor,
  STORAGE_KEY_SEEN_APP_REVISION,
  evaluateBootRevisionNotice,
  evaluateLiveServerRevision,
  parseRevisionStampFromHtml,
  readSeenRevisionRecord,
  saveSeenRevisionRecord,
} from '../revisionMonitor';


test('Étape 1, 2 & 3 — StorageEngine + BackupZipManager: single/full ZIP backups, auto-purge in /backups/, conflict detection, and overwrite vs copy_new_id', async () => {
  const memLs = new MemoryLocalStorage();
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    const engine = new StorageEngine();

    await engine.saveAgenda({
      agendaId: 'travail',
      nom: 'Travail',
      parametres: buildTestParametres('Travail'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Jean', nom: 'Dupont', role: 'Responsable' }],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Préparer comité projet',
          date_prevue: '2026-11-20',
          priorite: 'Haute',
          statut: 'Active',
          recursif: false,
          duree_prevue: 0,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });
    await engine.saveAgendasIndex({
      activeAgendaId: 'travail',
      agendas: [
        {
          agendaId: 'travail',
          nom: 'Travail',
          file: buildAgendaJsonFilename('travail'),
          revision: 1,
          lastModified: new Date().toISOString(),
          elementCount: 1,
        },
      ],
    });

    const zipManager = new BackupZipManager(engine, {
      maxServerBackups: 2,
    });

    // Créer 3 sauvegardes serveur avec maxServerBackups = 2 -> la plus ancienne est purgée automatiquement
    const b1 = await zipManager.createSingleAgendaBackup('travail', {
      destination: 'server',
      now: new Date('2026-11-20T08:00:00Z'),
    });
    assert.match(b1.filename, /^backup_travail_.*\.zip$/);
    await new Promise((r) => setTimeout(r, 5));

    const b2 = await zipManager.createSingleAgendaBackup('travail', {
      destination: 'server',
      now: new Date('2026-11-20T08:05:00Z'),
    });
    await new Promise((r) => setTimeout(r, 5));

    const b3 = await zipManager.createFullBackup({
      destination: 'server',
      now: new Date('2026-11-20T08:10:00Z'),
    });
    assert.match(b3.filename, /^backup_complet_.*\.zip$/);
    assert.deepEqual(b3.purgedOldFiles, [b1.filename]);

    const remainingBackups = await engine.listBackupZips();
    assert.equal(remainingBackups.length, 2);
    assert.equal(remainingBackups[0].file, b3.filename);
    assert.equal(remainingBackups[1].file, b2.filename);

    // Inspection & détection de conflit d'ID sur 'travail'
    const inspected = await zipManager.inspectBackupArchive(b2.bytes);
    assert.equal(inspected.manifest.type, 'single');
    assert.equal(inspected.manifest.version, APP_VERSION);
    assert.equal(STORAGE_SCHEMA_VERSION, '1.7.1.7');
    assert.equal(inspected.conflicts.length, 1);
    assert.equal(inspected.conflicts[0].agendaId, 'travail');

    // Restauration intelligente en mode 'copy_new_id' -> nouvel agenda indépendant créé
    const copyRes = await zipManager.restoreBackupArchive(b2.bytes, {
      defaultConflictAction: 'copy_new_id',
    });
    assert.equal(copyRes.restoredAgendas.length, 1);
    assert.equal(copyRes.restoredAgendas[0].actionApplied, 'copied_new_id');
    assert.notEqual(copyRes.restoredAgendas[0].finalAgendaId, 'travail');

    const updatedIndex = await engine.loadAgendasIndex();
    assert.equal(updatedIndex?.agendas.length, 2);
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Étape 2 & 3 — LegacyMigrationEngine converts v1.6.3.2 legacy agendas into index_agendas.json + agenda_[id].json', async () => {
  const memLs = new MemoryLocalStorage();
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    const engine = new StorageEngine();
    const migrator = new LegacyMigrationEngine(engine, {
      probeOverride: {
        activeAgendaId: 'perso',
        agendas: [
          {
            agendaId: 'perso',
            nom: 'Personnel',
            parametres: { liste_nom: 'Personnel', theme: 'clair' },
            personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Marie', nom: 'Curie', role: 'Responsable' }],
            elements: [
              {
                id_element: 1,
                titre_element: 'Rédiger synthèse annuelle',
                date_prevue: '2026-11-25',
                priorite: 'Haute',
                statut: 'Active',
                recursif: false,
                id_responsable: 1,
              },
            ],
          },
        ],
      },
    });

    const proposal = await migrator.detectPendingMigration();
    assert.ok(proposal, 'Legacy v1.6.3.2 data must be detected when index_agendas.json does not exist yet');
    assert.equal(proposal.agendas.length, 1);
    assert.equal(proposal.agendas[0].agendaId, 'perso');

    const migrated = await migrator.convertLegacyAgendasToJson(proposal);
    assert.equal(migrated.convertedCount, 1);
    assert.equal(migrated.activeAgendaId, 'perso');
    assert.ok(migrated.agendaFiles.includes('agenda_perso.json'));
    assert.equal(migrated.indexDocument.agendas.length, 1);

    const savedIndex = await engine.loadAgendasIndex();
    assert.equal(savedIndex?.activeAgendaId, 'perso');
    assert.ok(AGENDA_INDEX_FILENAME.endsWith('.json'));

    const savedDoc = await engine.loadAgenda('perso');
    assert.equal(savedDoc?.nom, 'Personnel');
    assert.equal(savedDoc?.elements.length, 1);
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Smartphone ↔ PC shared Google Drive sync: 3-way auto-merge, sequential ID collision remapping, tombstones, duplicate Drive files, and pullAndMergeFromRemoteStorage', async () => {
  interface SharedDriveEntry {
    name: string;
    content: string;
    mtimeMs: number;
  }

  function createSharedGoogleDriveFolder(initial: SharedDriveEntry[] = []) {
    const files: SharedDriveEntry[] = initial.map((e) => ({ ...e }));

    const makeHandle = (entry: SharedDriveEntry): FsaFileHandle => ({
      kind: 'file',
      name: entry.name,
      async getFile() {
        const bytes = new TextEncoder().encode(entry.content);
        const blob = new Blob([bytes], { type: 'application/json' });
        return new File([blob], entry.name, {
          type: 'application/json',
          lastModified: entry.mtimeMs,
        });
      },
      async createWritable() {
        let nextBuf = '';
        return {
          async write(chunk) {
            nextBuf += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk as Uint8Array);
          },
          async close() {
            entry.content = nextBuf;
            entry.mtimeMs = Date.now();
          },
        };
      },
    });

    const dirHandle: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'MesAgendasAutonomes_GDrive',
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        // Simule Google Drive retournant la première entrée de ce nom
        let found = files.find((f) => f.name === name);
        if (!found) {
          if (!opts?.create) {
            const err = new Error(`NotFoundError: ${name}`);
            (err as { name: string }).name = 'NotFoundError';
            throw err;
          }
          found = { name, content: '', mtimeMs: Date.now() };
          files.push(found);
        }
        return makeHandle(found);
      },
      async getDirectoryHandle(sub: string) {
        return { ...dirHandle, name: sub };
      },
      async removeEntry(name: string) {
        const idx = files.findIndex((f) => f.name === name);
        if (idx >= 0) files.splice(idx, 1);
      },
      async *entries() {
        for (const f of [...files]) {
          yield [f.name, makeHandle(f)] as [string, FsaFileHandle];
        }
      },
    };

    return { dirHandle, files };
  }

  const sharedDrive = createSharedGoogleDriveFolder();

  let pcRemoteReloadDoc: unknown = null;
  const engineSmartphone = new StorageEngine();
  const enginePC = new StorageEngine({
    onRemoteReload: (payload) => {
      pcRemoteReloadDoc = payload.data;
    },
  });

  const fsaPhone = engineSmartphone.createCandidateFsaAdapter();
  await fsaPhone.setDirectoryHandle(sharedDrive.dirHandle);
  await engineSmartphone.configureAdapter({ mode: 'fsa' }, undefined, fsaPhone);

  const fsaPC = enginePC.createCandidateFsaAdapter();
  await fsaPC.setDirectoryHandle(sharedDrive.dirHandle);
  await enginePC.configureAdapter({ mode: 'fsa' }, undefined, fsaPC);

  const baseParams = buildTestParametres('Travail');
  const basePeople = [{ id_personne: 1, type_acteur: 2 as const, prenom: 'Utilisateur', nom: '', role: 'Responsable' }];
  const elem1: AgendaElement = {
    id_element: 1,
    selection: false,
    titre_element: 'Élément initial partagé',
    date_prevue: '2026-11-20',
    priorite: 'Normale',
    statut: 'Active',
    recursif: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
  };

  // 1. Smartphone initialise l'agenda partagé (revision 1) et PC le charge (revision 1)
  const rev1 = await engineSmartphone.saveAgenda({
    agendaId: 'travail',
    nom: 'Travail',
    parametres: baseParams,
    personnes: basePeople,
    elements: [elem1],
    refTables: createDefaultReferenceTables(),
  });
  assert.equal(rev1.revision, 1);

  const pcInitial = await enginePC.loadAgenda('travail');
  assert.equal(pcInitial?.revision, 1);
  assert.equal(pcInitial?.elements.length, 1);

  // 2. Smartphone enregistre un nouvel élément #2 (revision 2) pendant que le PC est encore à revision 1 en RAM.
  //    Avant même de rafraîchir, l'utilisateur sur PC crée AUSSI un nouvel élément (qui reçoit aussi l'ID séquentiel #2 + un sous-élément #3 lié à #2) !
  const phoneElem2: AgendaElement = {
    id_element: 2,
    selection: false,
    titre_element: 'Créé sur Smartphone',
    date_prevue: '2026-11-21',
    priorite: 'Urgente',
    statut: 'Active',
    recursif: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
  };
  const rev2Phone = await engineSmartphone.saveAgenda({
    agendaId: 'travail',
    nom: 'Travail',
    revision: 1,
    parametres: baseParams,
    personnes: basePeople,
    elements: [elem1, phoneElem2],
    refTables: createDefaultReferenceTables(),
  });
  assert.equal(rev2Phone.revision, 2);

  const pcConcurrentElem2: AgendaElement = {
    id_element: 2, // Collision séquentielle d'ID avec phoneElem2 !
    selection: false,
    titre_element: 'Créé sur PC simultanément',
    date_prevue: '2026-11-22',
    priorite: 'Importante',
    statut: 'Active',
    recursif: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
  };
  const pcSubElem3: AgendaElement = {
    id_element: 3,
    id_element_parent: 2,
    selection: false,
    titre_element: 'Sous-élément PC rattaché',
    date_prevue: '2026-11-22',
    priorite: 'Normale',
    statut: 'Active',
    recursif: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
  };

  const mergedOnPC = await enginePC.saveAgenda({
    agendaId: 'travail',
    nom: 'Travail',
    revision: 1,
    parametres: baseParams,
    personnes: basePeople,
    elements: [elem1, pcConcurrentElem2, pcSubElem3],
    refTables: createDefaultReferenceTables(),
  });

  // Aucun élément ne doit être perdu : Smartphone #2 ET PC #2 (renuméroté #4) + son sous-élément (renuméroté #5 avec parent=#4) coexistent !
  assert.equal(mergedOnPC.revision, 3);
  assert.equal(mergedOnPC.elements.length, 4);
  const titles = mergedOnPC.elements.map((e) => e.titre_element);
  assert.ok(titles.includes('Élément initial partagé'));
  assert.ok(titles.includes('Créé sur Smartphone'));
  assert.ok(titles.includes('Créé sur PC simultanément'));
  assert.ok(titles.includes('Sous-élément PC rattaché'));

  const remappedParent = mergedOnPC.elements.find((e) => e.titre_element === 'Créé sur PC simultanément')!;
  const remappedChild = mergedOnPC.elements.find((e) => e.titre_element === 'Sous-élément PC rattaché')!;
  assert.notEqual(remappedParent.id_element, 2, 'PC colliding new element ID must be remapped cleanly');
  assert.equal(remappedChild.id_element_parent, remappedParent.id_element, 'Sub-element parent link must follow remapped parent ID');
  assert.ok(pcRemoteReloadDoc, 'PC UI listener must be notified immediately of merged Smartphone elements');

  // 3. Smartphone récupère l'état fusionné (rev 3), puis supprime définitivement #1 et passe #2 en « Terminée » (rev 4),
  //    pendant que le PC (encore sur rev 3) ajoute un nouvel élément sans toucher à #1 ni #2.
  const phoneSyncedRev3 = await engineSmartphone.readDirectFromAdapter<typeof mergedOnPC>('agenda_travail.json');
  assert.equal(phoneSyncedRev3?.data.elements.length, 4);
  await engineSmartphone.adoptRemoteDocumentInMirror('agenda_travail.json', phoneSyncedRev3!.data);

  const phoneUpdatedElements = phoneSyncedRev3!.data.elements
    .filter((e) => e.id_element !== 1)
    .map((e) => (e.id_element === 2 ? { ...e, statut: 'Terminée', statutId: undefined } : e));
  const rev4Phone = await engineSmartphone.saveAgenda({
    agendaId: 'travail',
    nom: 'Travail',
    revision: 3,
    parametres: baseParams,
    personnes: basePeople,
    elements: phoneUpdatedElements,
    deletedElementIds: [1],
    refTables: createDefaultReferenceTables(),
  });
  assert.equal(rev4Phone.revision, 4);

  const pcAddedElem: AgendaElement = {
    id_element: 99,
    selection: false,
    titre_element: 'Ajout PC après suppression Smartphone',
    date_prevue: '2026-11-25',
    priorite: 'Normale',
    statut: 'Active',
    recursif: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
  };
  const rev5Merged = await enginePC.saveAgenda({
    agendaId: 'travail',
    nom: 'Travail',
    revision: 3,
    parametres: baseParams,
    personnes: basePeople,
    elements: [...mergedOnPC.elements, pcAddedElem],
    refTables: createDefaultReferenceTables(),
  });
  assert.equal(rev5Merged.revision, 5);
  assert.equal(
    rev5Merged.elements.some((e) => e.id_element === 1),
    false,
    'Deleted element #1 from Smartphone must NOT be resurrected by untouched PC copy'
  );
  assert.equal(
    rev5Merged.elements.find((e) => e.id_element === 2)?.statut,
    'Terminée',
    'Status update on Smartphone must be preserved when PC did not touch element #2'
  );
  assert.equal(
    rev5Merged.elements.some((e) => e.titre_element === 'Ajout PC après suppression Smartphone'),
    true
  );

  // 4. Cas de doublons Google Drive non vides portant le même nom (`agenda_travail.json` rev 2 et rev 9) :
  //    `FsaStorageAdapter.readJson` doit impérativement sélectionner la révision 9 (et non s'arrêter au premier handle rev 2).
  const dupNonEmptyDrive = createSharedGoogleDriveFolder([
    {
      name: 'agenda_travail.json',
      mtimeMs: 1000,
      content: JSON.stringify({
        schemaVersion: STORAGE_SCHEMA_VERSION,
        agendaId: 'travail',
        nom: 'Travail',
        revision: 2,
        lastModified: '2026-11-20T10:00:00.000Z',
        parametres: baseParams,
        personnes: basePeople,
        elements: [elem1],
      }),
    },
    {
      name: 'agenda_travail.json',
      mtimeMs: 9000,
      content: JSON.stringify({
        schemaVersion: STORAGE_SCHEMA_VERSION,
        agendaId: 'travail',
        nom: 'Travail',
        revision: 9,
        lastModified: '2026-11-21T10:00:00.000Z',
        parametres: baseParams,
        personnes: basePeople,
        elements: [elem1, phoneElem2],
      }),
    },
  ]);
  const fsaDupRev = new StorageEngine().createCandidateFsaAdapter();
  await fsaDupRev.setDirectoryHandle(dupNonEmptyDrive.dirHandle);
  const pickedBest = await fsaDupRev.readJson<{ revision: number; elements: AgendaElement[] }>('agenda_travail.json');
  assert.equal(pickedBest?.data.revision, 9);
  assert.equal(pickedBest?.data.elements.length, 2);
});

test('Modification 02 : ActivityTracker distingue le sablier (connect/sync/unlock) et Lecture/Écriture (read/write) sans retarder les Promises', async () => {
  const tracker = new ActivityTracker({ minVisualHoldMs: 0 });
  const events: Array<{ hg: boolean; hgKind: string | null; io: boolean; ioDir: string | null }> = [];
  const unsub = tracker.subscribe((snap) => {
    events.push({
      hg: snap.hourglassActive,
      hgKind: snap.hourglassKind,
      io: snap.ioActive,
      ioDir: snap.ioDirection,
    });
  });

  // État initial au repos
  assert.equal(tracker.getSnapshot().hourglassActive, false);
  assert.equal(tracker.getSnapshot().ioActive, false);

  // Opération sablier : déverrouillage + connexion simultanés
  const endUnlock = tracker.beginOperation('unlock', 'Déverrouillage PIN…');
  assert.equal(tracker.getSnapshot().hourglassActive, true);
  assert.equal(tracker.getSnapshot().hourglassKind, 'unlock');
  assert.equal(tracker.getSnapshot().hourglassLabel, 'Déverrouillage PIN…');

  const endSync = tracker.beginOperation('sync', 'Synchronisation distante…');
  assert.equal(tracker.getSnapshot().hourglassCount, 2);
  assert.equal(tracker.getSnapshot().hourglassKind, 'sync');

  endSync();
  assert.equal(tracker.getSnapshot().hourglassActive, true);
  assert.equal(tracker.getSnapshot().hourglassKind, 'unlock');

  endUnlock();
  assert.equal(tracker.getSnapshot().hourglassActive, false);

  // Opérations Lecture / Écriture simultanées -> read_write
  const endRead = tracker.beginOperation('read', 'Lecture agenda…');
  assert.equal(tracker.getSnapshot().ioActive, true);
  assert.equal(tracker.getSnapshot().ioDirection, 'read');

  const endWrite = tracker.beginOperation('write', 'Écriture agenda…');
  assert.equal(tracker.getSnapshot().ioDirection, 'read_write');
  assert.equal(tracker.getSnapshot().readCount, 1);
  assert.equal(tracker.getSnapshot().writeCount, 1);

  endRead();
  assert.equal(tracker.getSnapshot().ioDirection, 'write');
  endWrite();
  assert.equal(tracker.getSnapshot().ioActive, false);

  // trackPromise résout immédiatement même si minVisualHoldMs > 0
  const visualTracker = new ActivityTracker({ minVisualHoldMs: 500 });
  const t0 = performance.now();
  const value = await visualTracker.trackPromise('connect', 'Test connexion…', async () => 42);
  const elapsed = performance.now() - t0;
  assert.equal(value, 42);
  assert.ok(elapsed < 80, `trackPromise ne doit ajouter aucune latence métier (mesuré ${Math.round(elapsed)} ms)`);
  assert.equal(visualTracker.getSnapshot().hourglassActive, true);
  visualTracker.disposeAll();
  assert.equal(visualTracker.getSnapshot().hourglassActive, false);

  unsub();
  assert.ok(events.length >= 6);
});

test('Modification 04 : RevisionMonitor affiche un numéro de version simplifié (v1.7.1.7), détecte les révisions modifiées (démarrage & serveur en direct) et attend la fermeture explicite', () => {
  const storage = new MemoryLocalStorage();

  const parsed = parseRevisionStampFromHtml(
    '<!DOCTYPE html><html><head><meta name="app-build-revision" content="v1.7.1.7" data-revision-hash="a1b2c3d4e5f6" data-built-at="2026-11-21T12:00:00.000Z" /></head></html>'
  );
  assert.deepEqual(parsed, {
    revisionId: 'v1.7.1.7',
    buildHash: 'a1b2c3d4e5f6',
    builtAtIso: '2026-11-21T12:00:00.000Z',
  });

  // Rétrocompatibilité : un ancien identifiant avec suffixe hexadécimal est simplifié à l'affichage tout en gardant son empreinte
  const legacyParsed = parseRevisionStampFromHtml(
    '<!DOCTYPE html><html><head><meta name="app-build-revision" content="v1.7.1.1-90415a3519a8" data-built-at="2026-11-21T09:00:00.000Z" /></head></html>'
  );
  assert.deepEqual(legacyParsed, {
    revisionId: 'v1.7.1.1',
    buildHash: '90415a3519a8',
    builtAtIso: '2026-11-21T09:00:00.000Z',
  });

  // 1. Première ouverture sur un navigateur vierge : enregistre silencieusement la révision sans modale intempestive
  const firstBoot = evaluateBootRevisionNotice(
    { revisionId: 'v1.7.1.7', buildHash: 'rev001', builtAtIso: '2026-11-21T10:00:00.000Z' },
    storage,
    '2026-11-21T10:01:00.000Z'
  );
  assert.equal(firstBoot.kind, 'none');
  assert.equal(readSeenRevisionRecord(storage)?.revisionId, 'v1.7.1.7');
  assert.equal(readSeenRevisionRecord(storage)?.buildHash, 'rev001');

  // 2. Même révision au rechargement suivant : aucune alerte
  const sameBoot = evaluateBootRevisionNotice(
    { revisionId: 'v1.7.1.7', buildHash: 'rev001', builtAtIso: '2026-11-21T10:00:00.000Z' },
    storage
  );
  assert.equal(sameBoot.kind, 'none');

  // 3. Nouvelle révision chargée : retourne `updated_loaded` avec affichage simplifié `v1.7.1.7` et NE remplace PAS localStorage tant que l'utilisateur n'a pas fermé la modale
  const updatedBoot = evaluateBootRevisionNotice(
    { revisionId: 'v1.7.1.7', buildHash: 'rev002', builtAtIso: '2026-11-21T11:30:00.000Z' },
    storage
  );
  assert.equal(updatedBoot.kind, 'updated_loaded');
  if (updatedBoot.kind === 'updated_loaded') {
    assert.equal(updatedBoot.previous.revisionId, 'v1.7.1.7');
    assert.equal(updatedBoot.current.revisionId, 'v1.7.1.7');
    assert.equal(updatedBoot.previous.buildHash, 'rev001');
    assert.equal(updatedBoot.current.buildHash, 'rev002');
  }
  assert.equal(
    JSON.parse(storage.getItem(STORAGE_KEY_SEEN_APP_REVISION) || '{}').buildHash,
    'rev001'
  );

  // Acquittement explicite par clic utilisateur sur Fermer
  saveSeenRevisionRecord(
    storage,
    { revisionId: 'v1.7.1.7', buildHash: 'rev002', builtAtIso: '2026-11-21T11:30:00.000Z' },
    '2026-11-21T11:31:00.000Z'
  );
  assert.equal(
    evaluateBootRevisionNotice(
      { revisionId: 'v1.7.1.7', buildHash: 'rev002', builtAtIso: '2026-11-21T11:30:00.000Z' },
      storage
    ).kind,
    'none'
  );

  // 4. Modification côté serveur pendant que l'onglet du navigateur est déjà ouvert (`stale_in_browser`)
  const staleStatus = evaluateLiveServerRevision(
    { revisionId: 'v1.7.1.7', buildHash: 'rev002', builtAtIso: '2026-11-21T11:30:00.000Z' },
    { revisionId: 'v1.7.1.7', buildHash: 'rev003', builtAtIso: '2026-11-21T12:15:00.000Z' },
    null
  );
  assert.equal(staleStatus.kind, 'stale_in_browser');
  if (staleStatus.kind === 'stale_in_browser') {
    assert.equal(staleStatus.serverLatest.revisionId, 'v1.7.1.7');
    assert.equal(staleStatus.serverLatest.buildHash, 'rev003');
  }

  assert.equal(
    evaluateLiveServerRevision(
      { revisionId: 'v1.7.1.7', buildHash: 'rev002', builtAtIso: '2026-11-21T11:30:00.000Z' },
      { revisionId: 'v1.7.1.7', buildHash: 'rev003', builtAtIso: '2026-11-21T12:15:00.000Z' },
      'v1.7.1.7#rev003'
    ).kind,
    'none'
  );
  assert.equal(
    evaluateLiveServerRevision(
      { revisionId: 'v1.7.1.7', buildHash: 'rev002', builtAtIso: '2026-11-21T11:30:00.000Z' },
      { revisionId: 'v1.7.1.7', buildHash: 'rev004', builtAtIso: '2026-11-21T12:45:00.000Z' },
      'v1.7.1.7#rev003'
    ).kind,
    'stale_in_browser'
  );
});

test('Révision App : vérification unique au démarrage ou sur demande explicite dans le menu, sans scrutation périodique permanente', async () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  const prevDoc = (globalThis as { document?: unknown }).document;
  const prevFetch = globalThis.fetch;

  let fetchCalls = 0;
  let windowFocusListeners = 0;
  let docVisibilityListeners = 0;
  const memLs = new MemoryLocalStorage();

  try {
    (globalThis as { document?: unknown }).document = {
      hidden: false,
      querySelector(sel: string) {
        if (sel === 'meta[name="app-build-revision"]') {
          return {
            getAttribute(attr: string) {
              if (attr === 'content') return 'v1.7.1.7';
              if (attr === 'data-revision-hash') return 'hash_init';
              if (attr === 'data-built-at') return '2026-11-21T10:00:00.000Z';
              return '';
            },
          };
        }
        return null;
      },
      addEventListener(type: string) {
        if (type === 'visibilitychange') docVisibilityListeners++;
      },
      removeEventListener() {},
    };

    (globalThis as { window?: unknown }).window = {
      location: {
        protocol: 'https:',
        href: 'https://exemple.fr/index.html',
      },
      localStorage: memLs,
      addEventListener(type: string) {
        if (type === 'focus') windowFocusListeners++;
      },
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
    };

    const requestedUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetchCalls++;
      requestedUrls.push(String(input));
      return new Response(
        '<!doctype html><html><head><meta name="app-build-revision" content="v1.7.1.7" data-revision-hash="hash_init" data-built-at="2026-11-21T10:00:00.000Z"></head><body></body></html>',
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }) as typeof fetch;

    const monitor = new BrowserRevisionMonitor();
    const s1 = await monitor.checkOnceAtStartup();
    assert.equal(
      requestedUrls.some((u) => u.includes('__app_revision.json')),
      false,
      'Aucune requête vers __app_revision.json ne doit être émise'
    );
    assert.equal(s1.kind, 'none');
    assert.equal(fetchCalls, 1, 'Une seule requête serveur doit avoir lieu au démarrage');
    assert.equal(windowFocusListeners, 0, 'Aucun écouteur focus permanent ne doit être enregistré');
    assert.equal(docVisibilityListeners, 0, 'Aucun écouteur visibilitychange permanent ne doit être enregistré');

    // Un second appel automatique ou startPolling() ne relance aucune requête périodique
    await monitor.checkOnceAtStartup();
    monitor.startPolling(5000);
    assert.equal(fetchCalls, 1, 'Aucune scrutation régulière ne doit relancer de requête serveur');

    // En revanche, une demande explicite de l'utilisateur dans le menu interroge bien le serveur immédiatement
    const manualStatus = await monitor.checkServerNow({ manual: true });
    assert.equal(manualStatus.kind, 'up_to_date_manual');
    assert.equal(fetchCalls, 2);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevWin === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWin;
    }
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Synchronisation silencieuse : vérifie uniquement l’horodatage de l’agenda actif (0 lecture complète inutile ni lecture des autres agendas)', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevSs = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  const prevWin = (globalThis as { window?: unknown }).window;
  const memLs = new MemoryLocalStorage();
  const memSs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;
  (globalThis as { sessionStorage?: Storage }).sessionStorage = memSs;

  const diskFiles = new Map<string, { content: string; mtimeMs: number }>();
  const readCountByFile = new Map<string, number>();
  const statCountByFile = new Map<string, number>();
  let dirEntriesScans = 0;
  let fakeClockMs = 1_763_720_000_000;

  const makeHandle = (fname: string): FsaFileHandle => ({
    kind: 'file',
    name: fname,
    async getFile() {
      const rec = diskFiles.get(fname);
      const content = rec?.content ?? '';
      const mtimeMs = rec?.mtimeMs ?? fakeClockMs;
      const bytes = new TextEncoder().encode(content);
      return {
        name: fname,
        size: bytes.byteLength,
        lastModified: mtimeMs,
        async text() {
          readCountByFile.set(fname, (readCountByFile.get(fname) || 0) + 1);
          return content;
        },
        async arrayBuffer() {
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        },
      } as unknown as File;
    },
    async createWritable() {
      let buf = '';
      return {
        async write(chunk: string | Blob | BufferSource) {
          if (typeof chunk === 'string') buf += chunk;
          else if (ArrayBuffer.isView(chunk)) buf += new TextDecoder().decode(chunk);
          else if (chunk instanceof ArrayBuffer) buf += new TextDecoder().decode(new Uint8Array(chunk));
        },
        async close() {
          fakeClockMs += 1000;
          diskFiles.set(fname, { content: buf, mtimeMs: fakeClockMs });
        },
      };
    },
  });

  const sharedDir: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'Shared_GDrive_Desktop',
    async queryPermission() {
      return 'granted';
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!diskFiles.has(name)) {
        if (!opts?.create) {
          const err = new Error('NotFoundError');
          (err as { name: string }).name = 'NotFoundError';
          throw err;
        }
        fakeClockMs += 1000;
        diskFiles.set(name, { content: '', mtimeMs: fakeClockMs });
      }
      statCountByFile.set(name, (statCountByFile.get(name) || 0) + 1);
      return makeHandle(name);
    },
    async getDirectoryHandle(sub: string) {
      return { ...sharedDir, name: sub };
    },
    async removeEntry(name: string) {
      diskFiles.delete(name);
    },
    async *entries() {
      dirEntriesScans++;
      for (const k of diskFiles.keys()) {
        yield [k, makeHandle(k)] as [string, FsaFileHandle];
      }
    },
  };

  try {
    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
      async showDirectoryPicker() {
        return sharedDir;
      },
    };

    await StorageModeController.resetVault();
    await StorageModeController.pickFsaDirectory({ mode: 'quick' });
    await StorageModeController.configureMode({ mode: 'fsa' }, { mode: 'quick' });

    // Crée 2 agendas : 'perso' (inactif) et 'pro' (actif)
    const perso = await OfflineDB.createAgenda('Agenda Perso Secondaire');
    const pro = await OfflineDB.createAgenda('Agenda Pro Actif');
    await OfflineDB.switchAgenda(pro.agendaId);
    assert.equal(OfflineDB.getActiveAgendaId(), pro.agendaId);

    // Réinitialise les compteurs d'opérations pour mesurer uniquement la surveillance périodique
    readCountByFile.clear();
    statCountByFile.clear();
    dirEntriesScans = 0;

    // 1. 5 vérifications consécutives sans changement : 0 lecture JSON complète, 0 scan de dossier, uniquement stat de l'agenda actif !
    for (let i = 0; i < 5; i++) {
      const res = await OfflineDB.pullAndMergeFromRemoteStorage();
      assert.equal(res.updated, false);
    }
    assert.equal(readCountByFile.size, 0, 'Aucun contenu JSON ne doit être relu quand l’horodatage de l’agenda actif est inchangé');
    assert.equal(dirEntriesScans, 0, 'Aucun listage complet du répertoire ne doit être exécuté');
    assert.equal(statCountByFile.get(AGENDA_INDEX_FILENAME) || 0, 0, 'index_agendas.json ne doit pas être interrogé');
    assert.equal(statCountByFile.get(buildAgendaJsonFilename(perso.agendaId)) || 0, 0, 'Les agendas inactifs ne doivent pas être interrogés');
    assert.equal(statCountByFile.get(buildAgendaJsonFilename(pro.agendaId)), 5, 'Seul l’horodatage de l’agenda actif doit être vérifié');

    // 2. Même si un agenda INACTIF ('perso') change sur le disque, la vérification silencieuse ne relit pas tous les agendas
    const persoFile = buildAgendaJsonFilename(perso.agendaId);
    const persoRaw = JSON.parse(diskFiles.get(persoFile)!.content);
    persoRaw.revision += 1;
    persoRaw.lastModified = '2026-11-21T14:00:00.000Z';
    fakeClockMs += 5000;
    diskFiles.set(persoFile, { content: JSON.stringify(persoRaw, null, 2), mtimeMs: fakeClockMs });

    readCountByFile.clear();
    const resInactiveEdited = await OfflineDB.pullAndMergeFromRemoteStorage();
    assert.equal(resInactiveEdited.updated, false);
    assert.equal(readCountByFile.size, 0, 'Une modification sur un agenda non actif ne doit déclencher aucune lecture en arrière-plan');

    // 3. Dès que l'agenda ACTIF ('pro') voit son horodatage avancer (modifié sur un autre appareil), seul l'agenda actif est lu et fusionné !
    const proFile = buildAgendaJsonFilename(pro.agendaId);
    const proRaw = JSON.parse(diskFiles.get(proFile)!.content);
    proRaw.revision += 1;
    proRaw.lastModified = '2026-11-21T14:05:00.000Z';
    proRaw.elements.push({
      id_element: 999,
      selection: false,
      titre_element: 'Nouvel élément reçu depuis mobile',
      date_prevue: '2026-11-22',
      priorite: 'Urgent',
      statut: 'Active',
      periode: 'Unique',
      recursif: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
    });
    fakeClockMs += 5000;
    diskFiles.set(proFile, { content: JSON.stringify(proRaw, null, 2), mtimeMs: fakeClockMs });

    readCountByFile.clear();
    const resActiveEdited = await OfflineDB.pullAndMergeFromRemoteStorage();
    assert.equal(resActiveEdited.updated, true);
    assert.deepEqual(resActiveEdited.updatedAgendaIds, [pro.agendaId]);
    assert.equal(readCountByFile.get(proFile), 1, 'Seul le fichier JSON de l’agenda actif doit être lu');
    assert.equal(readCountByFile.get(persoFile) || 0, 0, 'Les agendas inactifs ne sont pas relus');
    assert.equal(readCountByFile.get(AGENDA_INDEX_FILENAME) || 0, 0, 'index_agendas.json n’est pas relu inutilement');
    assert.ok(
      OfflineDB.getAgenda(pro.agendaId)?.elements.some((e) => e.id_element === 999),
      'Le nouvel élément de l’agenda actif est bien fusionné'
    );

    // 4. Vérification suivante après fusion : l'horodatage mis à jour est mémorisé -> 0 nouvelle lecture !
    readCountByFile.clear();
    const resAfterSync = await OfflineDB.pullAndMergeFromRemoteStorage();
    assert.equal(resAfterSync.updated, false);
    assert.equal(readCountByFile.size, 0);

    await StorageModeController.resetVault();
  } finally {
    if (prevWin === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWin;
    }
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
    if (prevSs === undefined) {
      delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    } else {
      (globalThis as { sessionStorage?: Storage }).sessionStorage = prevSs;
    }
  }
});

test('v1.7.1.6 — Démarrage en mode Dossier Local (FSA) sans geste utilisateur : 0 erreur "Permission d’accès au dossier local refusée ou expirée", repli miroir propre et reprise sur geste', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevWin = (globalThis as { window?: unknown }).window;
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  let userGestureActive = false;
  let permissionState: 'prompt' | 'granted' | 'denied' = 'granted';
  const diskFiles = new Map<string, { content: string; mtimeMs: number }>();
  let clockMs = 1_765_500_000_000;

  const makeFileHandle = (name: string): FsaFileHandle => ({
    kind: 'file',
    name,
    async getFile() {
      const rec = diskFiles.get(name);
      if (!rec) {
        const err = new Error('NotFoundError');
        (err as { name: string }).name = 'NotFoundError';
        throw err;
      }
      const bytes = new TextEncoder().encode(rec.content);
      return {
        name,
        size: bytes.byteLength,
        lastModified: rec.mtimeMs,
        async text() {
          return rec.content;
        },
        async arrayBuffer() {
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        },
      } as unknown as File;
    },
    async createWritable() {
      let buf = '';
      return {
        async write(chunk: string | Blob | BufferSource) {
          if (typeof chunk === 'string') buf += chunk;
          else if (ArrayBuffer.isView(chunk)) buf += new TextDecoder().decode(chunk);
          else if (chunk instanceof ArrayBuffer) buf += new TextDecoder().decode(new Uint8Array(chunk));
        },
        async close() {
          clockMs += 1000;
          diskFiles.set(name, { content: buf, mtimeMs: clockMs });
        },
      };
    },
  });

  const dirHandle: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'MonDossierAgendaLocal',
    async queryPermission() {
      return permissionState;
    },
    async requestPermission() {
      if (!userGestureActive) {
        throw new Error('SecurityError: Failed to execute requestPermission on FileSystemHandle: User activation is required.');
      }
      permissionState = 'granted';
      return 'granted';
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!diskFiles.has(name)) {
        if (!opts?.create) {
          const err = new Error('NotFoundError');
          (err as { name: string }).name = 'NotFoundError';
          throw err;
        }
        clockMs += 1000;
        diskFiles.set(name, { content: '', mtimeMs: clockMs });
      }
      return makeFileHandle(name);
    },
    async getDirectoryHandle(sub: string) {
      return { ...dirHandle, name: sub };
    },
    async removeEntry(name: string) {
      diskFiles.delete(name);
    },
    async *entries() {
      for (const k of diskFiles.keys()) {
        yield [k, makeFileHandle(k)] as [string, FsaFileHandle];
      }
    },
  };

  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        onLine: true,
        get userActivation() {
          return { isActive: userGestureActive, hasBeenActive: userGestureActive };
        },
      },
    });
    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
      async showDirectoryPicker() {
        return dirHandle;
      },
    };

    // Session 1 : l'utilisateur choisit un dossier local et enregistre un agenda avec hauteur des cadres personnalisée (niveau 5)
    userGestureActive = true;
    permissionState = 'granted';
    await StorageModeController.resetVault();
    await StorageModeController.pickFsaDirectory({ mode: 'quick' });
    await StorageModeController.configureMode({ mode: 'fsa' }, { mode: 'quick' });

    const created = await OfflineDB.createAgenda('Agenda Bureau Local');
    await OfflineDB.saveActiveAgenda(
      created.agendaId,
      {
        parametres: { ...created.parametres, element_frame_height: 5 },
        personnes: created.personnes,
        elements: created.elements,
        refTables: created.refTables,
      },
      { immediate: true }
    );
    assert.ok(diskFiles.has(buildAgendaJsonFilename(created.agendaId)));

    // Session 2 (Redémarrage complet de la page navigateur) : sessionAuthorizedReadWrite retombe à false,
    // queryPermission() renvoie 'prompt' et aucun geste utilisateur n'a encore eu lieu
    userGestureActive = false;
    permissionState = 'prompt';
    (
      sharedStorageEngine as unknown as {
        adapter: { sessionAuthorizedReadWrite: boolean };
      }
    ).adapter.sessionAuthorizedReadWrite = false;

    const boot = await OfflineDB.initAndLoad({
      agendaId: 'exemple',
      parametres: created.parametres,
      personnes: [],
      elements: [],
      refTables: createDefaultReferenceTables(),
    });
    assert.equal(boot.activeAgenda.agendaId, created.agendaId);
    assert.equal(boot.activeAgenda.parametres.element_frame_height, 5);

    const bootStatus = sharedStorageEngine.getStatus();
    assert.equal(bootStatus.mode, 'fsa');
    assert.equal(bootStatus.lastError, null, 'Aucune erreur de permission ne doit être émise au démarrage');
    assert.notEqual(bootStatus.badgeCode, 'auth_or_config_error');

    // Même une écriture déclenchée au démarrage sans geste utilisateur est mise en file d'attente proprement sans lever FSA_PERMISSION_DENIED
    await OfflineDB.saveActiveAgenda(
      created.agendaId,
      {
        parametres: { ...boot.activeAgenda.parametres, element_frame_height: 2 },
        personnes: boot.activeAgenda.personnes,
        elements: boot.activeAgenda.elements,
        refTables: boot.activeAgenda.refTables,
      },
      { immediate: true }
    );
    assert.equal(sharedStorageEngine.getStatus().lastError, null);
    assert.equal(sharedStorageEngine.getStatus().usingOfflineFallback, true);
    assert.ok(sharedStorageEngine.getStatus().pendingCount >= 1);

    // Dès le premier geste utilisateur, la permission est réactivée et la file d'attente est vidée vers le dossier local
    userGestureActive = true;
    const resumed = await StorageModeController.resumeFsaSessionOnUserGesture();
    assert.equal(resumed, true);
    assert.equal(sharedStorageEngine.getStatus().lastError, null);
    assert.equal(sharedStorageEngine.getStatus().usingOfflineFallback, false);
    assert.equal(sharedStorageEngine.getStatus().pendingCount, 0);

    const diskSaved = JSON.parse(diskFiles.get(buildAgendaJsonFilename(created.agendaId))!.content);
    assert.equal(diskSaved.parametres.element_frame_height, 2);

    // Vérifie aussi que l'export/import CSV/ZIP autonome préserve element_frame_height
    const exportedGlobal = await ZipLocalSync.exportGlobalAgendasZip({
      agendas: [
        {
          agendaId: created.agendaId,
          nom: 'Agenda Bureau Local',
          parametres: { ...boot.activeAgenda.parametres, element_frame_height: 5 },
          elements: boot.activeAgenda.elements,
          personnes: boot.activeAgenda.personnes,
          refTables: boot.activeAgenda.refTables,
        },
      ],
      skipBrowserDownload: true,
    });
    const zipFile = new File([exportedGlobal.blob], exportedGlobal.filename, { type: 'application/zip' });
    const inspectedGlobal = await ZipLocalSync.inspectGlobalAgendasZip(zipFile);
    assert.equal(inspectedGlobal.agendas.length, 1);
    const reimportedParams = ZipLocalSync.normalizeIncomingParametres(
      inspectedGlobal.agendas[0].parametresRows[0],
      'Agenda Bureau Local',
      created.parametres
    );
    assert.equal(reimportedParams.element_frame_height, 5);
    assert.equal(reimportedParams.view_font_family, 'system');
    assert.equal(reimportedParams.view_font_size, 13);
  } finally {
    await StorageModeController.resetVault();
    if (prevNav) {
      Object.defineProperty(globalThis, 'navigator', prevNav);
    }
    if (prevWin === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWin;
    }
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('v1.7.1.7 — Conflits multi-appareils (instanceId + revision + lastModified) : détection avant écriture et résolution selon les 4 choix d’arbitrage', async () => {
  const diskFiles = new Map<string, { content: string; mtimeMs: number }>();
  let clockMs = 1_766_100_000_000;

  const makeHandle = (fname: string): FsaFileHandle => ({
    kind: 'file',
    name: fname,
    async getFile() {
      const rec = diskFiles.get(fname);
      if (!rec) {
        const err = new Error('NotFoundError');
        (err as { name: string }).name = 'NotFoundError';
        throw err;
      }
      const bytes = new TextEncoder().encode(rec.content);
      return {
        name: fname,
        size: bytes.byteLength,
        lastModified: rec.mtimeMs,
        async text() {
          return rec.content;
        },
        async arrayBuffer() {
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        },
      } as unknown as File;
    },
    async createWritable() {
      let buf = '';
      return {
        async write(chunk: string | Blob | BufferSource) {
          if (typeof chunk === 'string') buf += chunk;
          else if (ArrayBuffer.isView(chunk)) buf += new TextDecoder().decode(chunk);
          else if (chunk instanceof ArrayBuffer) buf += new TextDecoder().decode(new Uint8Array(chunk));
        },
        async close() {
          clockMs += 1000;
          diskFiles.set(fname, { content: buf, mtimeMs: clockMs });
        },
      };
    },
  });

  const sharedDir: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'OneDrive_Shared',
    async queryPermission() {
      return 'granted';
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!diskFiles.has(name)) {
        if (!opts?.create) {
          const err = new Error('NotFoundError');
          (err as { name: string }).name = 'NotFoundError';
          throw err;
        }
        diskFiles.set(name, { content: '', mtimeMs: clockMs });
      }
      return makeHandle(name);
    },
    async getDirectoryHandle(sub: string) {
      return { ...sharedDir, name: sub };
    },
    async removeEntry(name: string) {
      diskFiles.delete(name);
    },
    async *entries() {
      for (const k of diskFiles.keys()) {
        yield [k, makeHandle(k)] as [string, FsaFileHandle];
      }
    },
  };

  // Deux instances distinctes (PC Fixe vs PC Portable) pointant sur le même dossier partagé
  const pcFixe = new StorageEngine({ conflictRetryDelayMs: 20 });
  const adapterFixe = pcFixe.createCandidateFsaAdapter();
  await adapterFixe.setDirectoryHandle(sharedDir, true);
  await pcFixe.configureAdapter({ mode: 'fsa' }, undefined, adapterFixe);

  const pcPortable = new StorageEngine({ conflictRetryDelayMs: 20 });
  const adapterPortable = pcPortable.createCandidateFsaAdapter();
  await adapterPortable.setDirectoryHandle(sharedDir, true);
  await pcPortable.configureAdapter({ mode: 'fsa' }, undefined, adapterPortable);

  assert.notEqual(pcFixe.getInstanceId(), pcPortable.getInstanceId());

  const baseParams: Parametres = {
    liste_nom: 'Projet Partagé',
    interface_mode: 'succinct',
    '1er_jour_semaine': 'Lundi',
    suppression_jours: 7,
    sauvegarde_auto_delai_minutes: 5,
    langue: 'fr',
    notifications_actives: false,
    notifications_muette: true,
    theme: 'sombre',
  };

  // PC Fixe crée la révision 1
  const rev1 = await pcFixe.saveAgenda({
    agendaId: 'partage',
    nom: 'Projet Partagé',
    parametres: baseParams,
    personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Alice', nom: '', role: 'Responsable' }],
    elements: [
      {
        id_element: 1,
        selection: false,
        titre_element: 'Version initiale v1',
        date_prevue: '2026-11-21',
        priorite: 'Normale',
        statut: 'Active',
        recursif: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
      },
    ],
  });
  assert.equal(rev1.revision, 1);
  assert.equal(rev1.lastUpdatedBy, pcFixe.getInstanceId());

  // PC Portable charge la révision 1 en mémoire
  const loadedOnPortable = await pcPortable.loadAgenda('partage');
  assert.equal(loadedOnPortable?.revision, 1);

  // Entre-temps, PC Fixe enregistre une révision 2 sur le disque
  const rev2OnFixe = await pcFixe.saveAgenda({
    agendaId: 'partage',
    nom: 'Projet Partagé',
    parametres: baseParams,
    personnes: loadedOnPortable!.personnes,
    elements: [
      {
        ...loadedOnPortable!.elements[0],
        titre_element: 'Modifié par PC Fixe (rev 2)',
      },
    ],
  });
  assert.equal(rev2OnFixe.revision, 2);

  // Choix 1 -> 'wait_and_retry' suivi de Choix 2 -> 'use_remote'
  const choicesQueue: ConflictResolutionChoice[] = ['wait_and_retry', 'use_remote'];
  let conflictTriggeredCount = 0;
  pcPortable.setVersionConflictHandler(async (ctx) => {
    conflictTriggeredCount++;
    assert.equal(ctx.remoteLastUpdatedBy, pcFixe.getInstanceId());
    assert.equal(ctx.remoteRevision, 2);
    return choicesQueue.shift() || 'use_remote';
  });

  const resolvedRemote = await pcPortable.saveAgenda({
    agendaId: 'partage',
    nom: 'Projet Partagé',
    parametres: baseParams,
    personnes: loadedOnPortable!.personnes,
    elements: [
      {
        ...loadedOnPortable!.elements[0],
        titre_element: 'Essai local PC Portable',
      },
    ],
  });
  assert.equal(conflictTriggeredCount, 2, 'wait_and_retry doit patienter puis revérifier et représenter le conflit s’il persiste');
  assert.equal(resolvedRemote.elements[0].titre_element, 'Modifié par PC Fixe (rev 2)');

  // Nouveau conflit : PC Fixe passe en rev 3 pendant que PC Portable modifie sa copie -> test 'duplicate_as_copy'
  let lastDupCtx: { duplicatedAgendaId?: string } | null = null;
  pcPortable.setVersionConflictHandler(async (ctx) => {
    lastDupCtx = ctx;
    return 'duplicate_as_copy' as const;
  });

  const rawOnDisk = JSON.parse(diskFiles.get('agenda_partage.json')!.content);
  rawOnDisk.revision = 4;
  rawOnDisk.lastUpdatedBy = 'inst_autre_poste_externe';
  rawOnDisk.lastModified = '2026-11-21T18:00:00.000Z';
  rawOnDisk.elements[0].titre_element = 'Version distante rev 4';
  clockMs += 2000;
  diskFiles.set('agenda_partage.json', { content: JSON.stringify(rawOnDisk, null, 2), mtimeMs: clockMs });

  const afterDup = await pcPortable.saveAgenda({
    agendaId: 'partage',
    nom: 'Projet Partagé',
    parametres: baseParams,
    personnes: loadedOnPortable!.personnes,
    elements: [{ ...loadedOnPortable!.elements[0], titre_element: 'Ma variante locale sauvegardée en copie' }],
  });
  assert.equal(afterDup.elements[0].titre_element, 'Version distante rev 4', 'L’agenda original conserve la version distante sans écrasement');
  const duplicatedIdSeen = (lastDupCtx as { duplicatedAgendaId?: string } | null)?.duplicatedAgendaId;
  assert.ok(duplicatedIdSeen, 'Un nouvel identifiant de copie doit être attribué');
  const copiedDoc = await pcPortable.loadAgenda(duplicatedIdSeen!);
  assert.ok(copiedDoc, 'La copie dupliquée doit exister sur le disque sous son nouvel ID');
  assert.equal(copiedDoc?.elements[0].titre_element, 'Ma variante locale sauvegardée en copie');

  // Enfin test 'overwrite_remote' : force l'écriture locale et incrémente la révision au-dessus de la révision distante
  rawOnDisk.revision = 5;
  rawOnDisk.lastUpdatedBy = 'inst_autre_poste_externe';
  rawOnDisk.lastModified = '2026-11-21T18:05:00.000Z';
  clockMs += 2000;
  diskFiles.set('agenda_partage.json', { content: JSON.stringify(rawOnDisk, null, 2), mtimeMs: clockMs });

  pcPortable.setVersionConflictHandler(async () => 'overwrite_remote' as const);
  const overwritten = await pcPortable.saveAgenda({
    agendaId: 'partage',
    nom: 'Projet Partagé',
    parametres: baseParams,
    personnes: loadedOnPortable!.personnes,
    elements: [{ ...loadedOnPortable!.elements[0], titre_element: 'Version locale forcée (rev 6)' }],
  });
  assert.equal(overwritten.revision, 6);
  assert.equal(overwritten.lastUpdatedBy, pcPortable.getInstanceId());
  assert.equal(overwritten.elements[0].titre_element, 'Version locale forcée (rev 6)');
});

test('v1.7.1.11 : synchronisation multi-appareils 100% silencieuse avec consolidation 3 voies + ré-indexation index_agendas.json sans boucle, dépliage récursif #btn-header-toggle-expand-all, et harmonisation typographique --ui-chrome-font-size', async () => {
  const rootDir = process.cwd();
  const indexHtml = readIndexHtmlWithStylesAndUi(rootDir);
  const standaloneCoreSrc = fs.readFileSync(path.resolve(rootDir, 'src/standaloneCore.ts'), 'utf8');

  // 1. Suppression totale de l'ouverture de la modale de conflit
  assert.equal(
    /setVersionConflictHandler/.test(standaloneCoreSrc),
    false,
    'standaloneCore.ts ne doit plus enregistrer de gestionnaire interactif ouvrant #modal-version-conflict'
  );
  assert.equal(
    /#modal-version-conflict\s*\{[\s\S]*?display:\s*none\s*!important/.test(indexHtml),
    true,
    '#modal-version-conflict doit être strictement masquée en CSS'
  );

  // 2. Consolidation multi-appareils silencieuse entre 2 instances StorageEngine partageant un répertoire commun
  const diskFiles = new Map<string, { content: string; mtimeMs: number; writes: number }>();
  let clockMs = 1_765_000_000_000;

  const makeHandle = (fname: string): FsaFileHandle => ({
    kind: 'file',
    name: fname,
    async getFile() {
      const rec = diskFiles.get(fname);
      if (!rec) {
        const err = new Error('NotFoundError');
        (err as { name: string }).name = 'NotFoundError';
        throw err;
      }
      const bytes = new TextEncoder().encode(rec.content);
      return {
        name: fname,
        size: bytes.byteLength,
        lastModified: rec.mtimeMs,
        async text() {
          return rec.content;
        },
        async arrayBuffer() {
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteLength);
        },
      } as unknown as File;
    },
    async createWritable() {
      let buf = '';
      return {
        async write(chunk: string | Blob | BufferSource) {
          if (typeof chunk === 'string') buf += chunk;
          else if (ArrayBuffer.isView(chunk)) buf += new TextDecoder().decode(chunk);
          else if (chunk instanceof ArrayBuffer) buf += new TextDecoder().decode(new Uint8Array(chunk));
        },
        async close() {
          clockMs += 1000;
          const prev = diskFiles.get(fname);
          diskFiles.set(fname, {
            content: buf,
            mtimeMs: clockMs,
            writes: (prev?.writes ?? 0) + 1,
          });
        },
      };
    },
  });

  const sharedDir: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'SharedMultiDeviceDir',
    async queryPermission() {
      return 'granted';
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!diskFiles.has(name)) {
        if (!opts?.create) {
          const err = new Error('NotFoundError');
          (err as { name: string }).name = 'NotFoundError';
          throw err;
        }
        diskFiles.set(name, { content: '', mtimeMs: clockMs, writes: 0 });
      }
      return makeHandle(name);
    },
    async getDirectoryHandle(sub: string) {
      return { ...sharedDir, name: sub };
    },
    async removeEntry(name: string) {
      diskFiles.delete(name);
    },
    async *entries() {
      for (const k of diskFiles.keys()) {
        yield [k, makeHandle(k)] as [string, FsaFileHandle];
      }
    },
  };

  const deviceA = new StorageEngine({ conflictRetryDelayMs: 10 });
  const adapterA = deviceA.createCandidateFsaAdapter();
  await adapterA.setDirectoryHandle(sharedDir, true);
  await deviceA.configureAdapter({ mode: 'fsa' }, undefined, adapterA);

  const deviceB = new StorageEngine({ conflictRetryDelayMs: 10 });
  const adapterB = deviceB.createCandidateFsaAdapter();
  await adapterB.setDirectoryHandle(sharedDir, true);
  await deviceB.configureAdapter({ mode: 'fsa' }, undefined, adapterB);

  const baseParams: Parametres = {
    liste_nom: 'Équipe Terrain',
    interface_mode: 'succinct',
    '1er_jour_semaine': 'Lundi',
    suppression_jours: 7,
    sauvegarde_auto_delai_minutes: 5,
    langue: 'fr',
    notifications_actives: false,
    notifications_muette: true,
    theme: 'sombre',
  };

  const mkEl = (id: number, titre: string): AgendaElement => ({
    id_element: id,
    selection: false,
    titre_element: titre,
    date_prevue: '2026-11-22',
    priorite: 'Normale',
    statut: 'Active',
    recursif: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
  });

  // Device A initialise l'agenda (rev 1) et index_agendas.json
  const initialDoc = await deviceA.saveAgenda({
    agendaId: 'equipe',
    nom: 'Équipe Terrain',
    parametres: baseParams,
    personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Nadia', nom: '', role: 'Pilote' }],
    elements: [mkEl(1, 'Tâche initiale #1'), mkEl(2, 'Tâche à supprimer #2')],
  });
  await deviceA.saveAgendasIndex({
    activeAgendaId: 'equipe',
    agendas: [
      {
        agendaId: 'equipe',
        nom: 'Équipe Terrain',
        file: 'agenda_equipe.json',
        revision: 1,
        lastModified: initialDoc.lastModified,
        elementCount: 2,
      },
    ],
  });
  assert.equal(initialDoc.revision, 1);

  // Device B charge la rev 1 en cache local
  const loadedOnB = await deviceB.loadAgenda('equipe');
  assert.equal(loadedOnB?.revision, 1);

  // Device A travaille hors connaissance de B : supprime #2 (tombstone) et crée un nouvel élément #3 -> rev 2
  const savedOnA = await deviceA.saveAgenda({
    agendaId: 'equipe',
    nom: 'Équipe Terrain',
    parametres: baseParams,
    personnes: initialDoc.personnes,
    elements: [initialDoc.elements[0], mkEl(3, 'Créée sur Appareil A')],
    deletedElementIds: [2],
  });
  assert.equal(savedOnA.revision, 2);

  // Device B (toujours sur sa base rev 1) modifie #1 et crée concurremment un nouvel élément #3 !
  // Sans modale de conflit, saveAgenda consolide automatiquement les 2 états -> rev 3
  const consolidatedOnB = await deviceB.saveAgenda({
    agendaId: 'equipe',
    nom: 'Équipe Terrain',
    parametres: baseParams,
    personnes: loadedOnB!.personnes,
    elements: [
      { ...loadedOnB!.elements[0], titre_element: 'Tâche #1 enrichie sur Appareil B' },
      loadedOnB!.elements[1],
      mkEl(3, 'Créée sur Appareil B'),
    ],
  });

  assert.equal(consolidatedOnB.revision, 3, 'La révision consolidée doit être incrémentée proprement à 3');
  assert.equal(consolidatedOnB.elements.some((e) => e.id_element === 2), false, 'La suppression tombstone #2 de A est respectée');
  assert.equal(
    consolidatedOnB.elements.find((e) => e.id_element === 1)?.titre_element,
    'Tâche #1 enrichie sur Appareil B',
    'La modification la plus récente sur #1 est conservée'
  );
  assert.equal(
    consolidatedOnB.elements.some((e) => e.titre_element === 'Créée sur Appareil A'),
    true,
    'La nouvelle tâche créée sur A est conservée'
  );
  assert.equal(
    consolidatedOnB.elements.some((e) => e.titre_element === 'Créée sur Appareil B'),
    true,
    'La nouvelle tâche créée sur B est conservée avec ID remappé sans collision'
  );
  assert.equal(consolidatedOnB.elements.length, 3);

  // Vérifie que index_agendas.json a été ré-indexé proprement avec elementCount = 3
  const reindexed = JSON.parse(diskFiles.get(AGENDA_INDEX_FILENAME)!.content);
  const equipeMeta = reindexed.agendas.find((a: { agendaId: string }) => a.agendaId === 'equipe');
  assert.equal(equipeMeta?.elementCount, 3, 'index_agendas.json doit refléter le nombre consolidé d’éléments actifs (3)');

  // Vérifie l'absence de boucle de réécriture : si Device A sauvegarde un état déjà contenu dans le distant rev 3, 0 écriture disque additionnelle
  const writesBeforeNoop = diskFiles.get('agenda_equipe.json')!.writes;
  const syncedOnA = await deviceA.saveAgenda({
    agendaId: 'equipe',
    nom: 'Équipe Terrain',
    parametres: baseParams,
    personnes: consolidatedOnB.personnes,
    elements: consolidatedOnB.elements,
    deletedElementIds: consolidatedOnB.deletedElementIds,
  });
  // Simule un décalage de révision sur disque avec contenu identique pour vérifier l'adoption sans réécriture
  const rawEq = JSON.parse(diskFiles.get('agenda_equipe.json')!.content);
  rawEq.revision = (syncedOnA.revision || 3) + 1;
  rawEq.lastUpdatedBy = 'inst_autre_appareil';
  diskFiles.set('agenda_equipe.json', {
    content: JSON.stringify(rawEq, null, 2),
    mtimeMs: clockMs + 500,
    writes: writesBeforeNoop,
  });
  const adoptedWithoutRewrite = await deviceA.saveAgenda({
    agendaId: 'equipe',
    nom: 'Équipe Terrain',
    parametres: baseParams,
    personnes: consolidatedOnB.personnes,
    elements: consolidatedOnB.elements,
    deletedElementIds: consolidatedOnB.deletedElementIds,
  });
  assert.equal(adoptedWithoutRewrite.revision, rawEq.revision);
  assert.equal(
    diskFiles.get('agenda_equipe.json')!.writes,
    writesBeforeNoop,
    'Aucune boucle de réécriture ne doit se produire lorsque l’état consolidé correspond déjà au distant'
  );

  // 3. Bouton « Tout développer / Tout replier » récursif + détails complets (fournisseur, sous-traitant, cartes, puces calendrier)
  assert.equal(
    /function getActiveViewTreesForSuccinctToggle\(\)/.test(indexHtml),
    true,
    'getActiveViewTreesForSuccinctToggle doit inspecter les arbres de la vue active'
  );
  assert.equal(
    /collapsedBranchKeys:\s*new Set\(\)/.test(indexHtml),
    true,
    'AppState.collapsedBranchKeys doit permettre de replier les branches même lorsqu’un filtre ou une recherche est actif'
  );
  assert.equal(
    /id_fournisseur[\s\S]{0,600}id_sous_traitant/.test(indexHtml),
    true,
    'Les détails étendus des cartes doivent afficher Fournisseur et Sous-traitant'
  );
  assert.equal(
    /\.cal-element-chip\.is-chip-expanded/.test(indexHtml),
    true,
    'Les puces des vues Calendrier Hebdomadaire/Mensuel doivent supporter le mode développé .is-chip-expanded'
  );

  // 4. Harmonisation typographique sur l'en-tête de la Vue de la Journée (--ui-chrome-font-family / --ui-chrome-font-size)
  assert.equal(
    /--ui-chrome-font-family:\s*var\(--font-family\);[\s\S]*?--ui-chrome-font-size:\s*14px;/.test(indexHtml),
    true,
    'Les variables globales --ui-chrome-font-family et --ui-chrome-font-size (14px) doivent être définies sur :root'
  );
  assert.equal(
    /@media\s*\(max-width:\s*640px\)\s*\{[\s\S]{0,120}--ui-chrome-font-size:\s*12\.5px;/.test(indexHtml),
    true,
    'La taille harmonisée --ui-chrome-font-size doit s’adapter à 12.5px sur mobile <= 640px'
  );
});

test('v1.7.1.15 Phase 4 (Point 3.1b) : basculement rapide d’agenda sans écrasement croisé, reprise hors-ligne et consolidation 3 voies complète (paramètres + tombstones + index + zéro boucle)', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    await StorageModeController.configureMode({ mode: 'browser' }, { mode: 'none' });
    const agA = await OfflineDB.createAgenda('Agenda Rapide A');
    const agB = await OfflineDB.createAgenda('Agenda Rapide B');
    await OfflineDB.switchAgenda(agA.agendaId);

    // 1. Basculement ultra-rapide : sauvegarde temporisée lancée sur A, puis switch immédiat sur B avant expiration du debounce !
    const paramsA: Parametres = {
      ...buildTestParametres('Agenda Rapide A'),
      view_font_family: 'georgia',
      view_font_size: 16,
    };
    const saveAPromise = OfflineDB.saveActiveAgenda(
      agA.agendaId,
      {
        parametres: paramsA,
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Alice', role: 'Responsable' }],
        elements: [
          {
            id_element: 1,
            selection: false,
            titre_element: 'Tâche exclusive A',
            date_prevue: '2026-11-23',
            priorite: 'Urgent',
            statut: 'Active',
            recursif: false,
            duree_prevue: 30,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
      },
      { debounce: true, immediate: false }
    );

    // Basculement immédiat sur B pendant que le timer de A est encore en attente
    await OfflineDB.switchAgenda(agB.agendaId);
    assert.equal(OfflineDB.getActiveAgendaId(), agB.agendaId);

    const paramsB: Parametres = {
      ...buildTestParametres('Agenda Rapide B'),
      view_font_family: 'sysfont:JetBrains Mono',
      view_font_size: 12,
    };
    const saveBPromise = OfflineDB.saveActiveAgenda(
      agB.agendaId,
      {
        parametres: paramsB,
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Bruno', role: 'Exécutant' }],
        elements: [
          {
            id_element: 1,
            selection: false,
            titre_element: 'Tâche exclusive B',
            date_prevue: '2026-11-24',
            priorite: 'Normale',
            statut: 'Active',
            recursif: false,
            duree_prevue: 45,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
      },
      { debounce: true, immediate: false }
    );

    assert.equal(OfflineDB.hasPendingSaves(), true, 'Des sauvegardes temporisées sont en attente avant vidage');
    await OfflineDB.flushPendingSaves();
    await Promise.all([saveAPromise, saveBPromise]);
    assert.equal(OfflineDB.hasPendingSaves(), false, 'Toutes les sauvegardes temporisées ont été vidées proprement');
    assert.equal(
      OfflineDB.getActiveAgendaId(),
      agB.agendaId,
      'Le flush en arrière-plan de A ne doit JAMAIS ré-écraser activeAgendaId vers A après basculement sur B'
    );

    const reloadedB = await OfflineDB.switchAgenda(agB.agendaId);
    assert.equal(reloadedB?.elements[0]?.titre_element, 'Tâche exclusive B');
    assert.equal(reloadedB?.parametres.view_font_family, 'sysfont:JetBrains Mono');

    const reloadedA = await OfflineDB.switchAgenda(agA.agendaId);
    assert.equal(reloadedA?.elements[0]?.titre_element, 'Tâche exclusive A');
    assert.equal(reloadedA?.parametres.view_font_family, 'georgia');

    // 2. Consolidation 3 voies silencieuse entre 2 appareils partageant un disque FSA simulé :
    //    - Appareil 1 modifie la police/hauteur et supprime l'élément #2 + la personne #2 (tombstones)
    //    - Appareil 2 modifie le critère de couleur + le tri personnalisé + fuseau horaire et ajoute l'élément #3
    const sharedFiles = new Map<string, { content: string; mtimeMs: number; writes: number }>();
    let simClock = 1_770_000_000_000;
    const mkSharedHandle = (fname: string): FsaFileHandle => ({
      kind: 'file',
      name: fname,
      async getFile() {
        const rec = sharedFiles.get(fname);
        if (!rec) {
          const e = new Error('NotFoundError');
          (e as { name: string }).name = 'NotFoundError';
          throw e;
        }
        const bytes = new TextEncoder().encode(rec.content);
        return {
          name: fname,
          size: bytes.byteLength,
          lastModified: rec.mtimeMs,
          async text() {
            return rec.content;
          },
          async arrayBuffer() {
            return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
          },
        } as unknown as File;
      },
      async createWritable() {
        let buf = '';
        return {
          async write(chunk: string | Blob | BufferSource) {
            if (typeof chunk === 'string') buf += chunk;
          },
          async close() {
            simClock += 1000;
            const prev = sharedFiles.get(fname);
            sharedFiles.set(fname, { content: buf, mtimeMs: simClock, writes: (prev?.writes || 0) + 1 });
          },
        };
      },
    });

    const sharedDir: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'MultiDeviceSharedDir',
      async queryPermission() {
        return 'granted';
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        if (!sharedFiles.has(name) && !opts?.create) {
          const e = new Error('NotFoundError');
          (e as { name: string }).name = 'NotFoundError';
          throw e;
        }
        return mkSharedHandle(name);
      },
      async getDirectoryHandle(sub: string) {
        return { ...sharedDir, name: sub };
      },
      async removeEntry(name: string) {
        sharedFiles.delete(name);
      },
      async *entries() {
        for (const k of sharedFiles.keys()) {
          yield [k, mkSharedHandle(k)] as [string, FsaFileHandle];
        }
      },
    };

    const dev1 = new StorageEngine({ defaultMode: 'fsa' });
    const dev2 = new StorageEngine({ defaultMode: 'fsa' });
    await (dev1.getActiveAdapter() as FsaStorageAdapter).setDirectoryHandle(sharedDir, false);
    await (dev2.getActiveAdapter() as FsaStorageAdapter).setDirectoryHandle(sharedDir, false);

    // Base commune (révision 1)
    const baseSaved = await dev1.saveAgenda({
      agendaId: 'equipe',
      nom: 'Équipe',
      parametres: {
        ...buildTestParametres('Équipe'),
        view_font_family: 'system',
        view_font_size: 13,
        element_frame_height: 3,
        element_color_criterion: 'priorites',
        fuseau_horaire: 'Europe/Paris',
      },
      personnes: [
        { id_personne: 1, type_acteur: 1, prenom: 'Alice', role: 'Responsable' },
        { id_personne: 2, type_acteur: 2, prenom: 'AncienSousTraitant', role: 'Sous-traitant' },
      ],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Élément conservé #1',
          date_prevue: '2026-11-22',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 30,
          duree_reelle: 0,
          id_responsable: 1,
        },
        {
          id_element: 2,
          selection: false,
          titre_element: 'Élément à supprimer #2',
          date_prevue: '2026-11-23',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 15,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
    });
    await dev1.saveAgendasIndex({
      activeAgendaId: 'equipe',
      agendas: [
        {
          agendaId: 'equipe',
          nom: 'Équipe',
          file: 'agenda_equipe.json',
          revision: baseSaved.revision,
          lastModified: baseSaved.lastModified,
          elementCount: 2,
        },
      ],
    });

    // Appareil 2 charge la base (révision 1)
    const loadedOnDev2 = await dev2.loadAgenda('equipe');
    assert.equal(loadedOnDev2?.revision, 1);

    // Appareil 1 pousse la révision 2 : supprime l'élément #2 + personne #2 et personnalise la police/hauteur
    await dev1.saveAgenda({
      agendaId: 'equipe',
      nom: 'Équipe',
      deletedElementIds: [2],
      deletedPersonIds: [2],
      parametres: {
        ...baseSaved.parametres,
        view_font_family: 'roboto',
        view_font_size: 15,
        element_frame_height: 5,
      },
      personnes: [{ id_personne: 1, type_acteur: 1, prenom: 'Alice', role: 'Responsable' }],
      elements: [baseSaved.elements[0]],
    });

    // Appareil 2 (encore sur sa base locale révision 1) modifie le critère de couleur, le tri personnalisé, le fuseau horaire et ajoute #3
    const mergedFromDev2 = await dev2.saveAgenda({
      agendaId: 'equipe',
      nom: 'Équipe',
      parametres: {
        ...loadedOnDev2!.parametres,
        element_color_criterion: 'categories',
        fuseau_horaire: 'America/Montreal',
        custom_sort_config: [
          { field: 'titre_element', direction: 'desc' },
          { field: 'priorite', direction: 'asc' },
        ],
      },
      personnes: loadedOnDev2!.personnes,
      elements: [
        ...loadedOnDev2!.elements,
        {
          id_element: 3,
          selection: false,
          titre_element: 'Nouvel élément Appareil 2 #3',
          date_prevue: '2026-11-25',
          priorite: 'Urgent',
          statut: 'Active',
          recursif: false,
          duree_prevue: 60,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
    });

    assert.equal(mergedFromDev2.revision, 3, 'La consolidation 3 voies incrémente proprement la révision à 3');
    assert.deepEqual(
      mergedFromDev2.elements.map((e) => e.id_element).sort((a, b) => a - b),
      [1, 3],
      'Le tombstone deletedElementIds=[2] d’Appareil 1 est honoré tout en conservant #1 et #3'
    );
    assert.deepEqual(
      mergedFromDev2.personnes.map((p) => p.id_personne),
      [1],
      'Le tombstone deletedPersonIds=[2] d’Appareil 1 est honoré'
    );
    assert.equal(mergedFromDev2.parametres.view_font_family, 'roboto', 'Police modifiée sur Appareil 1 préservée');
    assert.equal(mergedFromDev2.parametres.view_font_size, 15, 'Taille modifiée sur Appareil 1 préservée');
    assert.equal(mergedFromDev2.parametres.element_frame_height, 5, 'Hauteur modifiée sur Appareil 1 préservée');
    assert.equal(
      mergedFromDev2.parametres.element_color_criterion,
      'categories',
      'Critère couleur modifié sur Appareil 2 préservé'
    );
    assert.equal(
      mergedFromDev2.parametres.fuseau_horaire,
      'America/Montreal',
      'Fuseau horaire modifié sur Appareil 2 préservé'
    );
    assert.equal(mergedFromDev2.parametres.custom_sort_config?.[0]?.field, 'titre_element', 'Tri personnalisé d’Appareil 2 préservé');
    assert.equal(mergedFromDev2.parametres.custom_sort_config?.[0]?.direction, 'desc', 'Direction du tri personnalisé d’Appareil 2 préservée');

    // Vérification zéro boucle de réécriture lors d'un pullRemoteToLocal sur Appareil 1
    await dev2.saveAgendasIndex({
      activeAgendaId: 'equipe',
      agendas: [
        {
          agendaId: 'equipe',
          nom: 'Équipe',
          file: 'agenda_equipe.json',
          revision: mergedFromDev2.revision,
          lastModified: mergedFromDev2.lastModified,
          elementCount: 2,
        },
      ],
    });
    const writesBeforePull = sharedFiles.get('agenda_equipe.json')?.writes || 0;
    const check1 = await dev1.checkFileTimestampChanged('agenda_equipe.json');
    assert.equal(check1.changed, true, 'Appareil 1 détecte la révision 3 distante');
    const remoteRead1 = await dev1.readDirectFromAdapter<{ revision: number }>('agenda_equipe.json');
    assert.equal(remoteRead1?.data.revision, 3);
    await dev1.adoptRemoteDocumentInMirror('agenda_equipe.json', remoteRead1!.data, remoteRead1!.stat);
    assert.equal(
      sharedFiles.get('agenda_equipe.json')?.writes,
      writesBeforePull,
      'adoptRemoteDocumentInMirror ne doit déclencher aucune réécriture disque parasite (zéro boucle)'
    );
    const check2 = await dev1.checkFileTimestampChanged('agenda_equipe.json');
    assert.equal(check2.changed, false, 'Un second contrôle consécutif sans changement est un no-op strict');

    dev1.dispose();
    dev2.dispose();
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Lot 8 demandes — Fusion 3-voies multi-appareils, branche rapide, coffre chiffré AES-GCM et repli legacy mes_agendas_v1711_intraday_order_', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;
  try {
    const {
      mergeAgendaStateForRemoteSync,
      purgeDeletedFromIntraDayOrderMap,
      insertNewElementsIntoIntraDayOrderMap,
      reorderRefTableItems,
      isRefTableCustomOrdered,
    } = await import('../logic');

    // 1. Repli rétrocompatible sur mes_agendas_v1711_intraday_order_ + purge des éléments supprimés + ignorance de searchQuery
    memLs.setItem(
      'mes_agendas_v1711_intraday_order_agd_legacy',
      JSON.stringify({ 'real:1': 2, 'real:999': 1, 'occ:1:2026-12-01': 3 })
    );
    const loadedLegacy = await OfflineDB.saveAgendaSnapshot('agd_legacy', {
      parametres: {
        ...buildTestParametres('Legacy'),
        ...({ searchQuery: 'obsolete' } as Record<string, unknown>),
      } as Parametres,
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Survivant',
          date_prevue: '2026-12-01',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 30,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
      personnes: [],
    });
    assert.ok(loadedLegacy);
    assert.equal('searchQuery' in (loadedLegacy.parametres as unknown as Record<string, unknown>), false);
    assert.equal(loadedLegacy.parametres.intra_day_order_map?.['real:999'], undefined, 'L’ID supprimé 999 est purgé');
    assert.equal(loadedLegacy.parametres.intra_day_order_map?.['real:1'], 2);

    // 2. Purge et insertion déterministe de nouveaux éléments sans altérer l'ordre personnalisé existant
    const purged = purgeDeletedFromIntraDayOrderMap(
      { 'real:1': 5, 'real:2': 2, 'occ:3:2026-12-02': 9 },
      { aliveRealIds: [1, 2], deletedIds: [3] }
    );
    assert.deepEqual(purged, { 'real:1': 5, 'real:2': 2 });
    const withInserted = insertNewElementsIntoIntraDayOrderMap(
      purged,
      [
        { id_element: 1, date_prevue: '2026-12-01' },
        { id_element: 2, date_prevue: '2026-12-01' },
        { id_element: 4, date_prevue: '2026-12-01' },
      ],
      'asc'
    );
    assert.equal(withInserted['real:2'] < withInserted['real:1'], true, 'L’ordre relatif existant 2 avant 1 est intact');
    assert.equal(withInserted['real:4'] > withInserted['real:1'], true, 'Le nouvel élément #4 est inséré en fin sans perturber 2 et 1');

    // 3. Fusion 3-voies : remoteRefTables[k] en ordre personnalisé (customOrder=true) préservé quand local customOrder=false, puis propagation d'une remise à zéro volontaire
    const baseRefs = createDefaultReferenceTables();
    const remoteCustomRefs = createDefaultReferenceTables();
    remoteCustomRefs.priorites = reorderRefTableItems(
      remoteCustomRefs.priorites,
      remoteCustomRefs.priorites[3].id,
      remoteCustomRefs.priorites[0].id,
      'before'
    );

    const localDefaultState = {
      updatedAt: '2026-12-01T10:05:00.000Z',
      elements: [{ id_element: 1, selection: false, titre_element: 'A', date_prevue: '2026-12-01', priorite: 'Urgent', statut: 'Active', recursif: false, duree_prevue: 30, duree_reelle: 0, id_responsable: 1 }],
      personnes: [],
      refTables: createDefaultReferenceTables(),
      parametres: {
        ...buildTestParametres('Test'),
        menu_button_scale: 115,
        checkbox_size: 32,
        collapse_button_size: 36,
        intra_day_order_map: { 'real:1': 1 },
      },
    };
    const remoteCustomState = {
      updatedAt: '2026-12-01T10:06:00.000Z',
      elements: [
        ...localDefaultState.elements,
        { id_element: 2, selection: false, titre_element: 'B', date_prevue: '2026-12-01', priorite: 'Normale', statut: 'Active', recursif: false, duree_prevue: 30, duree_reelle: 0, id_responsable: 1 },
      ],
      personnes: [],
      refTables: remoteCustomRefs,
      parametres: {
        ...buildTestParametres('Test'),
        menu_button_scale: 130,
        checkbox_size: 38,
        collapse_button_size: 42,
        intra_day_order_map: { 'real:2': 1, 'real:1': 2 },
      },
    };

    // 3a. Branche rapide (!localHasUnsyncedChanges && !hasPendingTombstones) préserve les 3 tailles + intra_day_order_map + customOrder
    const fastMerged = mergeAgendaStateForRemoteSync(localDefaultState as any, remoteCustomState as any, false);
    assert.equal(fastMerged.merged.parametres.menu_button_scale, 130);
    assert.equal(fastMerged.merged.parametres.checkbox_size, 38);
    assert.equal(fastMerged.merged.parametres.collapse_button_size, 42);
    assert.deepEqual(fastMerged.merged.parametres.intra_day_order_map, { 'real:2': 1, 'real:1': 2 });
    assert.equal(isRefTableCustomOrdered(fastMerged.merged.refTables?.priorites), true);
    assert.equal(fastMerged.merged.refTables?.priorites[0]?.id, remoteCustomRefs.priorites[0].id);

    // 3b. Branche 3-voies complète : local n'a pas touché l'ordre des critères (base customOrder=false, local customOrder=false), remote a personnalisé (customOrder=true)
    const threeWayPreserved = mergeAgendaStateForRemoteSync(
      localDefaultState as any,
      remoteCustomState as any,
      true,
      {
        deletedElementIds: [],
        deletedPersonIds: [],
        baseSnapshot: {
          capturedAt: '2026-12-01T10:00:00.000Z',
          refTables: baseRefs,
          parametres: buildTestParametres('Test'),
        } as any,
      }
    );
    assert.equal(isRefTableCustomOrdered(threeWayPreserved.merged.refTables?.priorites), true);
    assert.equal(threeWayPreserved.merged.refTables?.priorites[0]?.id, remoteCustomRefs.priorites[0].id);

    // 3c. Réinitialisation volontaire sur l'appareil local (base avait customOrder=true, local remet customOrder=false plus récemment)
    const intentionalReset = mergeAgendaStateForRemoteSync(
      { ...localDefaultState, updatedAt: '2026-12-01T10:15:00.000Z' } as any,
      remoteCustomState as any,
      true,
      {
        deletedElementIds: [],
        deletedPersonIds: [],
        baseSnapshot: {
          capturedAt: '2026-12-01T10:00:00.000Z',
          refTables: remoteCustomRefs,
          parametres: remoteCustomState.parametres,
        } as any,
      }
    );
    assert.equal(isRefTableCustomOrdered(intentionalReset.merged.refTables?.priorites), false);

    // 4. Stockage moteur + Coffre-fort chiffré AES-GCM (mode PIN) : sauvegarde et lecture intégrale des nouvelles propriétés
    const vaultFiles = new Map<string, { content: string; mtimeMs: number }>();
    let mtime = 1_770_000_000_000;
    const mkHandle = (name: string): FsaFileHandle =>
      ({
        kind: 'file',
        name,
        getFile: async () => {
          const it = vaultFiles.get(name);
          if (!it) {
            const e = new Error('Not found');
            e.name = 'NotFoundError';
            throw e;
          }
          return {
            text: async () => it.content,
            arrayBuffer: async () => new TextEncoder().encode(it.content).buffer,
            size: it.content.length,
            lastModified: it.mtimeMs,
          };
        },
        createWritable: async () => {
          let buf = '';
          return {
            write: async (d: string | Uint8Array | Blob) => {
              buf = typeof d === 'string' ? d : d instanceof Uint8Array ? new TextDecoder().decode(d) : await d.text();
            },
            close: async () => {
              mtime += 10;
              vaultFiles.set(name, { content: buf, mtimeMs: mtime });
            },
          };
        },
      }) as FsaFileHandle;

    const mockDir: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'Vault_Dir',
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
      getFileHandle: async (name: string, opts?: { create?: boolean }): Promise<FsaFileHandle> => {
        if (!vaultFiles.has(name) && !opts?.create) {
          const e = new Error('Not found');
          e.name = 'NotFoundError';
          throw e;
        }
        return mkHandle(name);
      },
      getDirectoryHandle: async () => mockDir,
      removeEntry: async (n: string) => {
        vaultFiles.delete(n);
      },
      async *entries() {
        for (const k of vaultFiles.keys()) yield [k, mkHandle(k)] as [string, FsaFileHandle];
      },
    };

    const vaultEngine = new StorageEngine({ defaultMode: 'fsa' });
    await (vaultEngine.getActiveAdapter() as FsaStorageAdapter).setDirectoryHandle(mockDir, false);
    await vaultEngine.vault.saveConfig({ mode: 'fsa' }, 'pin', '4321');
    await vaultEngine.saveAgenda({
      agendaId: 'agd_vault',
      nom: 'Coffre',
      parametres: remoteCustomState.parametres,
      refTables: remoteCustomRefs,
      personnes: [],
      elements: remoteCustomState.elements as AgendaElement[],
    });
    const loadedDoc = await vaultEngine.loadAgenda('agd_vault');
    assert.equal(loadedDoc?.parametres.menu_button_scale, 130);
    assert.equal(loadedDoc?.parametres.checkbox_size, 38);
    assert.equal(loadedDoc?.parametres.collapse_button_size, 42);
    assert.deepEqual(loadedDoc?.parametres.intra_day_order_map, { 'real:2': 1, 'real:1': 2 });
    assert.equal(isRefTableCustomOrdered(loadedDoc?.refTables?.priorites), true);
    vaultEngine.dispose();
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Étape 2 / 6 — Verrouillage exclusif inter-onglets (navigator.locks + bail localStorage), journal WAL anti-crash et brouillons continus de formulaires', async () => {
  const memLs = new MemoryLocalStorage();
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const navObj = (globalThis as unknown as { navigator?: Record<string, unknown> }).navigator;
  const prevNavLocks = navObj ? navObj.locks : undefined;
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  const mkTestElem = (id: number, titre: string, date: string): AgendaElement => ({
    id_element: id,
    selection: false,
    titre_element: titre,
    date_prevue: date,
    priorite: 'Moyenne',
    statut: 'Active',
    recursif: false,
    duree_prevue: 0,
    duree_reelle: 0,
    id_responsable: 1,
  });

  try {
    // 1. Coordination exclusive inter-onglets via `navigator.locks` (zéro chevauchement, zéro auto-deadlock réentrant, fusion 3-voies sans perte)
    const lockQueues = new Map<string, Promise<unknown>>();
    const activeByLockName = new Map<string, number>();
    const acquiredLockEvents: string[] = [];
    let maxConcurrentCriticalSections = 0;

    const mockNavLocks = {
      request: async <R>(
        name: string,
        options: { mode: 'exclusive' | 'shared' },
        cb: (lock: unknown) => Promise<R>
      ): Promise<R> => {
        assert.equal(options.mode, 'exclusive');
        assert.ok(name.startsWith(CROSS_TAB_LOCK_PREFIX));
        const prev = lockQueues.get(name) ?? Promise.resolve();
        const run = prev.then(async () => {
          acquiredLockEvents.push(`enter:${name}`);
          const nextActive = (activeByLockName.get(name) ?? 0) + 1;
          activeByLockName.set(name, nextActive);
          maxConcurrentCriticalSections = Math.max(maxConcurrentCriticalSections, nextActive);
          try {
            return await cb({ name });
          } finally {
            activeByLockName.set(name, (activeByLockName.get(name) ?? 1) - 1);
            acquiredLockEvents.push(`exit:${name}`);
          }
        });
        lockQueues.set(name, run.then(() => undefined, () => undefined));
        return run;
      },
    };

    if (navObj) {
      Object.defineProperty(navObj, 'locks', {
        value: mockNavLocks,
        configurable: true,
        writable: true,
      });
    }

    const sharedFiles = new Map<string, { content: string; mtimeMs: number }>();
    let sharedMtime = 1_780_000_000_000;
    const mkSharedHandle = (name: string): FsaFileHandle =>
      ({
        kind: 'file',
        name,
        getFile: async () => {
          await new Promise((r) => setTimeout(r, 8));
          const entry = sharedFiles.get(name);
          if (!entry) {
            const err = new Error('Not found');
            err.name = 'NotFoundError';
            throw err;
          }
          return {
            text: async () => entry.content,
            arrayBuffer: async () => new TextEncoder().encode(entry.content).buffer,
            size: entry.content.length,
            lastModified: entry.mtimeMs,
          };
        },
        createWritable: async () => {
          let buf = '';
          return {
            write: async (d: string | Uint8Array | Blob) => {
              await new Promise((r) => setTimeout(r, 8));
              buf =
                typeof d === 'string'
                  ? d
                  : d instanceof Uint8Array
                    ? new TextDecoder().decode(d)
                    : await d.text();
            },
            close: async () => {
              sharedMtime += 10;
              sharedFiles.set(name, { content: buf, mtimeMs: sharedMtime });
            },
          };
        },
      }) as FsaFileHandle;

    const sharedDir: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'Shared_MultiTab_Dir',
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
      getFileHandle: async (name: string, opts?: { create?: boolean }): Promise<FsaFileHandle> => {
        if (!sharedFiles.has(name) && !opts?.create) {
          const err = new Error('Not found');
          err.name = 'NotFoundError';
          throw err;
        }
        return mkSharedHandle(name);
      },
      getDirectoryHandle: async () => sharedDir,
      removeEntry: async (n: string) => {
        sharedFiles.delete(n);
      },
      async *entries() {
        for (const k of sharedFiles.keys()) yield [k, mkSharedHandle(k)] as [string, FsaFileHandle];
      },
    };

    const tabA = new StorageEngine({ defaultMode: 'fsa' });
    const tabB = new StorageEngine({ defaultMode: 'fsa' });
    await (tabA.getActiveAdapter() as FsaStorageAdapter).setDirectoryHandle(sharedDir, false);
    await (tabB.getActiveAdapter() as FsaStorageAdapter).setDirectoryHandle(sharedDir, false);

    const baseElem = mkTestElem(1, 'Élément socle commun', '2026-06-01');
    const seedSaved = await tabA.saveAgenda({
      agendaId: 'equipe',
      nom: 'Équipe',
      parametres: buildTestParametres('Équipe'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Camille', nom: 'Martin', role: 'Responsable' }],
      elements: [baseElem],
    });
    const tabBLoaded = await tabB.loadAgenda('equipe');
    assert.equal(tabBLoaded?.revision, seedSaved.revision);

    const elemFromTabA = mkTestElem(2, 'Ajout concurrent Onglet A', '2026-06-02');
    const elemFromTabB = mkTestElem(3, 'Ajout concurrent Onglet B', '2026-06-03');

    await Promise.all([
      tabA.saveAgenda({
        agendaId: 'equipe',
        nom: 'Équipe',
        parametres: buildTestParametres('Équipe'),
        personnes: seedSaved.personnes,
        elements: [baseElem, elemFromTabA],
        revision: seedSaved.revision,
      }),
      tabB.saveAgenda({
        agendaId: 'equipe',
        nom: 'Équipe',
        parametres: buildTestParametres('Équipe'),
        personnes: seedSaved.personnes,
        elements: [baseElem, elemFromTabB],
        revision: seedSaved.revision,
      }),
    ]);

    assert.equal(
      maxConcurrentCriticalSections,
      1,
      'Les sections critiques inter-onglets sur agenda_equipe.json doivent être strictement exclusives (max 1)'
    );
    assert.ok(
      acquiredLockEvents.includes(`enter:${CROSS_TAB_LOCK_PREFIX}json:agenda_equipe.json`),
      'Le verrou Web Locks exclusif doit couvrir json:agenda_equipe.json sans auto-deadlock réentrant'
    );

    const mergedAfterBothTabs = await tabA.loadAgenda('equipe');
    assert.ok(mergedAfterBothTabs);
    const mergedTitles = mergedAfterBothTabs.elements.map((e) => e.titre_element).sort();
    assert.deepEqual(mergedTitles, [
      'Ajout concurrent Onglet A',
      'Ajout concurrent Onglet B',
      'Élément socle commun',
    ]);
    assert.equal(mergedAfterBothTabs.revision, seedSaved.revision + 2);

    tabA.dispose();
    tabB.dispose();

    // 2. Repli automatique par bail `localStorage` : reprise immédiate d'un bail expiré (onglet planté) + sérialisation stricte
    const staleResourceKey = 'json:agenda_bail_test.json';
    memLs.setItem(
      `${TAB_LEASE_LS_PREFIX}${staleResourceKey}`,
      JSON.stringify({
        token: 'crashed_tab_stale_token',
        ownerId: 'dead_tab',
        acquiredAtMs: Date.now() - 30_000,
        expiresAtMs: Date.now() - 5_000,
      })
    );

    const fallbackOrder: string[] = [];
    await Promise.all([
      withCrossTabStorageLock(
        staleResourceKey,
        'tab_1',
        async () => {
          fallbackOrder.push('start_1');
          await new Promise((r) => setTimeout(r, 25));
          fallbackOrder.push('end_1');
        },
        { forceFallbackLease: true, leaseTtlMs: 2_000, waitTimeoutMs: 2_000 }
      ),
      withCrossTabStorageLock(
        staleResourceKey,
        'tab_2',
        async () => {
          fallbackOrder.push('start_2');
          await new Promise((r) => setTimeout(r, 10));
          fallbackOrder.push('end_2');
        },
        { forceFallbackLease: true, leaseTtlMs: 2_000, waitTimeoutMs: 2_000 }
      ),
    ]);

    assert.deepEqual(fallbackOrder, ['start_1', 'end_1', 'start_2', 'end_2']);
    assert.equal(
      memLs.getItem(`${TAB_LEASE_LS_PREFIX}${staleResourceKey}`),
      null,
      'Le bail localStorage doit être nettoyé proprement en bloc finally'
    );

    // 3. Journal WAL instantané (`WalJournalStore` + `OfflineDB.initAndLoad`) : 0 % de perte après crash brutal avant fin d'écriture disque
    OfflineDB.clearInMemoryCacheForReset();
    await sharedStorageEngine.resetVault({ clearLocalMirror: true });

    const initialBoot = await OfflineDB.initAndLoad({
      agendaId: 'agenda_resilience_wal',
      parametres: buildTestParametres('Agenda Résilience WAL'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Lucie', nom: 'Bernard', role: 'Responsable' }],
      elements: [
        mkTestElem(10, 'Élément initial persisté', '2026-07-10'),
        mkTestElem(11, 'Élément à supprimer avant crash', '2026-07-11'),
      ],
    });
    await OfflineDB.flushPendingSaves();
    const walAgendaId = initialBoot.activeAgenda.agendaId;

    // L'adaptateur contient uniquement révision 1 (id 10 et id 11).
    // On simule une mutation + suppression inscrites dans le WAL juste avant une coupure brutale (persistInBackground: false).
    OfflineDB.recordDeletedElementIds(walAgendaId, [11]);
    OfflineDB.stageActiveAgendaInMemory(
      walAgendaId,
      {
        parametres: {
          ...initialBoot.activeAgenda.parametres,
          nb_max_elements_jour: 9,
        },
        personnes: initialBoot.activeAgenda.personnes,
        elements: [
          mkTestElem(10, 'Élément initial persisté (édité avant crash)', '2026-07-10'),
          mkTestElem(12, 'Nouvel élément créé 50 ms avant crash', '2026-07-12'),
        ],
        refTables: initialBoot.activeAgenda.refTables,
      },
      { markDirty: true, persistInBackground: false }
    );

    assert.ok(
      memLs.getItem(`${WAL_LS_KEY_PREFIX}${walAgendaId}`),
      'Le pointeur synchrone WAL localStorage doit être écrit immédiatement avant tout debounce'
    );
    const uncommittedBeforeCrash = await sharedStorageEngine.listUncommittedWalMutations();
    assert.ok(uncommittedBeforeCrash.some((w) => w.agendaId === walAgendaId));

    // Simulation d'un redémarrage à froid après crash de l'onglet (RAM vidée mais WAL conservé)
    OfflineDB.clearInMemoryCacheForReset({ keepWal: true });

    const recoveredBoot = await OfflineDB.initAndLoad({
      parametres: buildTestParametres('Nouvel Agenda'),
      personnes: [],
      elements: [],
    });

    assert.deepEqual(OfflineDB.getLastWalRecoveredAgendaIds(), [walAgendaId]);
    assert.equal(recoveredBoot.activeAgenda.parametres.nb_max_elements_jour, 9);
    const recoveredIds = recoveredBoot.activeAgenda.elements.map((e) => e.id_element).sort((a, b) => a - b);
    assert.deepEqual(
      recoveredIds,
      [10, 12],
      'L’élément supprimé #11 ne doit pas ressusciter et le nouvel élément #12 doit être intégralement restauré'
    );
    assert.equal(
      recoveredBoot.activeAgenda.elements.find((e) => e.id_element === 10)?.titre_element,
      'Élément initial persisté (édité avant crash)'
    );

    const uncommittedAfterRecovery = await sharedStorageEngine.listUncommittedWalMutations();
    assert.equal(
      uncommittedAfterRecovery.length,
      0,
      'Une fois rejoué et persisté au démarrage, le journal WAL doit être purgé proprement'
    );

    // 4. Persistance continue des brouillons de formulaires (`FormDraftStore` : élément avec média volumineux + acteur)
    const bigBase64Photo = `data:image/png;base64,${'A'.repeat(280_000)}`;
    await OfflineDB.saveFormDraft(
      walAgendaId,
      'element',
      {
        editingElementId: null,
        titre_element: 'Brouillon élément anti-crash',
        date_prevue: '2026-08-15',
        medias: [{ id: 'med_big', name: 'schema_hd.png', kind: 'image', dataUrl: bigBase64Photo }],
        recurrenceDraft: {
          unit: 'year',
          frequency: 2,
          interval: 1,
          daysOfWeek: [],
          weeksOfMonth: [],
          weekDaysMap: {},
          months: [3, 9],
        },
      },
      'baseline_sig_v1'
    );

    const lsEmergencyDraftRaw = memLs.getItem(`${FORM_DRAFT_LS_PREFIX}${walAgendaId}:element`);
    assert.ok(lsEmergencyDraftRaw && lsEmergencyDraftRaw.length < 240_000);

    const loadedElementDraft = await OfflineDB.loadFormDraft<{
      titre_element: string;
      medias: Array<{ dataUrl: string }>;
      recurrenceDraft: { unit: string; frequency: number };
    }>(walAgendaId, 'element');
    assert.ok(loadedElementDraft);
    assert.equal(loadedElementDraft.payload.titre_element, 'Brouillon élément anti-crash');
    assert.equal(loadedElementDraft.payload.recurrenceDraft.unit, 'year');
    assert.equal(loadedElementDraft.payload.recurrenceDraft.frequency, 2);
    assert.equal(
      loadedElementDraft.payload.medias[0]?.dataUrl.length,
      bigBase64Photo.length,
      'IndexedDB conserve le média complet même lorsque la copie d’urgence localStorage est allégée'
    );

    await OfflineDB.saveFormDraft(
      walAgendaId,
      'personne',
      {
        editingPersonId: null,
        prenom: 'Nadia',
        nom: 'Khelifi',
        entreprise: 'Atelier Nord',
        role: 'Responsable',
        medias: [],
      },
      'person_baseline_v1'
    );
    const loadedPersonDraft = await OfflineDB.loadFormDraft<{ prenom: string; nom: string }>(
      walAgendaId,
      'personne'
    );
    assert.equal(loadedPersonDraft?.payload.prenom, 'Nadia');
    assert.equal(loadedPersonDraft?.payload.nom, 'Khelifi');

    await OfflineDB.clearFormDraft(walAgendaId, 'element');
    await OfflineDB.clearFormDraft(walAgendaId, 'personne');
    assert.equal(await OfflineDB.loadFormDraft(walAgendaId, 'element'), null);
    assert.equal(await OfflineDB.loadFormDraft(walAgendaId, 'personne'), null);
    assert.equal(memLs.getItem(`${FORM_DRAFT_LS_PREFIX}${walAgendaId}:element`), null);
    assert.equal(memLs.getItem(`${FORM_DRAFT_LS_PREFIX}${walAgendaId}:personne`), null);
  } finally {
    if (navObj) {
      if (prevNavLocks === undefined) {
        delete navObj.locks;
      } else {
        Object.defineProperty(navObj, 'locks', {
          value: prevNavLocks,
          configurable: true,
          writable: true,
        });
      }
    }
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Étape 3 : écriture atomique .tmp/.bak, intégrité SHA-256, UID permanents sans collision hors-ligne, relecture pré-écriture, bouclier anti-vidage et fusion/archivage des doublons de conflit dans backups/', async () => {
  // 1. Parité cryptographique FIPS 180-4 (`sha256Hex` vs `node:crypto`) & vérification `payloadSha256`
  for (const sample of [
    '',
    'Mes Agendas Autonomes — Été 2026 (éèêëàâîïôùûç)',
    'X'.repeat(300) + JSON.stringify({ id_element: 42, titre_element: 'Contrôle annuel' }),
  ]) {
    const expectedHex = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
    assert.equal(sha256Hex(sample), expectedHex);
  }

  const signedSample = attachPayloadSha256({
    schemaVersion: STORAGE_SCHEMA_VERSION,
    agendaId: 'integrite_sha',
    nom: 'Intégrité SHA',
    revision: 4,
    lastModified: '2026-08-15T10:00:00.000Z',
    lastUpdatedBy: 'inst_a',
    elements: [{ id_element: 1, titre_element: 'Élément signé' }],
  });
  assert.match(signedSample.payloadSha256 || '', /^[a-f0-9]{64}$/);
  assert.equal(signedSample.payloadSha256For, '4|2026-08-15T10:00:00.000Z|inst_a');
  verifyPayloadSha256IfPresent(signedSample, 'agenda_integrite_sha.json');

  // Altération silencieuse sur disque avec la même révision => rejet immédiat CORRUPT_JSON_FILE
  const tamperedSameStamp = {
    ...signedSample,
    elements: [{ id_element: 1, titre_element: 'Élément altéré sur disque !' }],
  };
  assert.throws(
    () => sanitizeAndParseStorageJson(JSON.stringify(tamperedSameStamp), 'agenda_integrite_sha.json'),
    (err: unknown) => err instanceof StorageEngineError && err.code === 'CORRUPT_JSON_FILE'
  );

  // Rétrocompatibilité ascendante : un ancien client incrémente `revision` sans mettre à jour `payloadSha256For`
  const updatedByLegacyClient = {
    ...signedSample,
    revision: 5,
    lastModified: '2026-08-15T11:00:00.000Z',
    elements: [{ id_element: 1, titre_element: 'Élément modifié par ancien client' }],
  };
  const parsedLegacyUpgrade = sanitizeAndParseStorageJson<{ revision: number }>(
    JSON.stringify(updatedByLegacyClient),
    'agenda_integrite_sha.json'
  );
  assert.equal(parsedLegacyUpgrade.empty, false);
  if (!parsedLegacyUpgrade.empty) {
    assert.equal(parsedLegacyUpgrade.data.revision, 5);
  }

  // 2. Écriture atomique `.tmp` -> `.move()` + miroir `.bak` et auto-réparation transparente sur troncature/corruption
  interface AtomicMockFsaDir {
    handle: FsaDirectoryHandle;
    files: Map<string, { bytes: Uint8Array; mtimeMs: number }>;
    subdirs: Map<string, AtomicMockFsaDir>;
    getMoveCalls: () => number;
    writeRawString: (name: string, content: string, mtimeMs?: number) => void;
    readRawString: (name: string) => string | null;
  }
  const createAtomicInMemoryFsaDir = (dirName: string): AtomicMockFsaDir => {
    const files = new Map<string, { bytes: Uint8Array; mtimeMs: number }>();
    const subdirs = new Map<string, AtomicMockFsaDir>();
    let moveCalls = 0;

    const makeFileHandle = (currentName: string): FsaFileHandle => {
      let boundName = currentName;
      return {
        kind: 'file',
        get name() {
          return boundName;
        },
        async getFile() {
          const entry = files.get(boundName);
          if (!entry) {
            const notFound = new Error(`Fichier introuvable : ${boundName}`);
            notFound.name = 'NotFoundError';
            throw notFound;
          }
          const copy = new Uint8Array(entry.bytes);
          return {
            name: boundName,
            size: copy.byteLength,
            lastModified: entry.mtimeMs,
            async text() {
              return new TextDecoder().decode(copy);
            },
            async arrayBuffer() {
              return copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
            },
          } as unknown as File;
        },
        async createWritable(): Promise<FsaWritableFileStream> {
          const chunks: Uint8Array[] = [];
          return {
            async write(data: string | BufferSource | Blob) {
              if (typeof data === 'string') {
                chunks.push(new TextEncoder().encode(data));
              } else if (data instanceof Uint8Array) {
                chunks.push(new Uint8Array(data));
              } else if (ArrayBuffer.isView(data)) {
                chunks.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
              } else if (data instanceof ArrayBuffer) {
                chunks.push(new Uint8Array(data));
              }
            },
            async close() {
              const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
              const merged = new Uint8Array(total);
              let offset = 0;
              for (const c of chunks) {
                merged.set(c, offset);
                offset += c.byteLength;
              }
              files.set(boundName, { bytes: merged, mtimeMs: Date.now() });
            },
          };
        },
        async move(targetName: string) {
          const entry = files.get(boundName);
          if (!entry) {
            throw new Error(`Impossible de renommer ${boundName}`);
          }
          files.delete(boundName);
          files.set(targetName, { bytes: new Uint8Array(entry.bytes), mtimeMs: Date.now() });
          boundName = targetName;
          moveCalls += 1;
        },
      };
    };

    const handle: FsaDirectoryHandle = {
      kind: 'directory',
      name: dirName,
      async queryPermission() {
        return 'granted';
      },
      async requestPermission() {
        return 'granted';
      },
      async getFileHandle(name: string, options?: { create?: boolean }) {
        if (!files.has(name)) {
          if (!options?.create) {
            const err = new Error(`NotFoundError: ${name}`);
            err.name = 'NotFoundError';
            throw err;
          }
          files.set(name, { bytes: new Uint8Array(0), mtimeMs: Date.now() });
        }
        return makeFileHandle(name);
      },
      async getDirectoryHandle(name: string, options?: { create?: boolean }) {
        let sub = subdirs.get(name);
        if (!sub) {
          if (!options?.create) {
            const err = new Error(`NotFoundError dir: ${name}`);
            err.name = 'NotFoundError';
            throw err;
          }
          sub = createAtomicInMemoryFsaDir(name);
          subdirs.set(name, sub);
        }
        return sub.handle;
      },
      async removeEntry(name: string) {
        if (!files.delete(name) && !subdirs.delete(name)) {
          const err = new Error(`NotFoundError remove: ${name}`);
          err.name = 'NotFoundError';
          throw err;
        }
      },
      async *entries(): AsyncIterableIterator<[string, FsaDirectoryHandle | FsaFileHandle]> {
        for (const fname of Array.from(files.keys())) {
          yield [fname, makeFileHandle(fname)];
        }
        for (const [dname, sub] of Array.from(subdirs.entries())) {
          yield [dname, sub.handle];
        }
      },
    };

    return {
      handle,
      files,
      subdirs,
      getMoveCalls: () => moveCalls,
      writeRawString(name: string, content: string, mtimeMs = Date.now()) {
        files.set(name, { bytes: new TextEncoder().encode(content), mtimeMs });
      },
      readRawString(name: string): string | null {
        const entry = files.get(name);
        return entry ? new TextDecoder().decode(entry.bytes) : null;
      },
    };
  };

  const fsaMock = createAtomicInMemoryFsaDir('AgendasEtape3');
  const engineA = new StorageEngine({ conflictRetryDelayMs: 0 });
  const adapterA = engineA.createCandidateFsaAdapter();
  await adapterA.setDirectoryHandle(fsaMock.handle, true);
  await engineA.configureAdapter({ mode: 'fsa' }, undefined, adapterA);

  const savedV1 = await engineA.saveAgenda({
    agendaId: 'etape3_atomic',
    nom: 'Agenda Atomique',
    parametres: buildTestParametres('Agenda Atomique'),
    personnes: [
      { id_personne: 1, type_acteur: 2, role: 'Responsable', nom: 'Durand', prenom: 'Claire', email: 'c@test.fr' },
    ],
    elements: [
      {
        id_element: 1,
        titre_element: 'Élément racine protégé',
        date_prevue: '2026-08-20',
        statut: 'À faire',
        priorite: 'Haute',
      } as AgendaElement,
    ],
  });
  assert.ok(fsaMock.getMoveCalls() >= 1, 'L’écriture atomique doit utiliser fileHandle.move() depuis le .tmp');
  assert.equal(fsaMock.files.has('agenda_etape3_atomic.json.tmp'), false, 'Aucun résidu .tmp ne doit subsister');
  assert.equal(fsaMock.files.has('agenda_etape3_atomic.json.bak'), true, 'Le miroir .bak doit être créé automatiquement');
  assert.match(savedV1.elements[0]?.uid || '', /^el_/);
  assert.match(savedV1.personnes[0]?.uid || '', /^pe_/);
  assert.match(savedV1.payloadSha256 || '', /^[a-f0-9]{64}$/);

  // Simulation d'une coupure électrique tronquant le fichier principal à 0 octet
  fsaMock.writeRawString('agenda_etape3_atomic.json', '');
  const engineReader = new StorageEngine({ conflictRetryDelayMs: 0 });
  const adapterReader = engineReader.createCandidateFsaAdapter();
  await adapterReader.setDirectoryHandle(fsaMock.handle, true);
  await engineReader.configureAdapter({ mode: 'fsa' }, undefined, adapterReader);
  const healedFromZeroByte = await engineReader.readDirectFromAdapter<AgendaFileDocument>(
    'agenda_etape3_atomic.json'
  );
  assert.ok(healedFromZeroByte?.data);
  assert.equal(healedFromZeroByte!.data.elements[0]?.titre_element, 'Élément racine protégé');
  assert.ok(
    (fsaMock.readRawString('agenda_etape3_atomic.json') || '').includes('Élément racine protégé'),
    'La bascule sur .bak doit auto-réparer le fichier principal tronqué'
  );

  // Simulation d'une corruption d'octet invalidant l'empreinte SHA-256 du fichier principal
  const intactRaw = fsaMock.readRawString('agenda_etape3_atomic.json')!;
  fsaMock.writeRawString(
    'agenda_etape3_atomic.json',
    intactRaw.replace('Élément racine protégé', 'Élément racine CORROMPU')
  );
  const healedFromBadSha = await engineReader.readDirectFromAdapter<AgendaFileDocument>(
    'agenda_etape3_atomic.json'
  );
  assert.equal(healedFromBadSha?.data.elements[0]?.titre_element, 'Élément racine protégé');

  // 3. Proposition 5 : UID permanents & résolution sans perte des collisions d'identifiants numériques hors-ligne
  const uidBaseEl = generatePermanentItemUid('el');
  const uidBasePe = generatePermanentItemUid('pe');
  const baseParams = buildTestParametres('Fusion UID Hors-Ligne');
  const baseElements: AgendaElement[] = [
    {
      id_element: 1,
      uid: uidBaseEl,
      titre_element: 'Socle commun',
      date_prevue: '2026-09-01',
      statut: 'À faire',
      priorite: 'Moyenne',
      updatedAt: '2026-08-01T08:00:00.000Z',
    } as AgendaElement,
  ];
  const basePersonnes: Personne[] = [
    {
      id_personne: 1,
      type_acteur: 2,
      role: 'Responsable',
      uid: uidBasePe,
      nom: 'Martin',
      prenom: 'Luc',
      email: 'luc@test.fr',
      updatedAt: '2026-08-01T08:00:00.000Z',
    },
  ];

  // Appareil A (local) crée hors-ligne personne #2 + parent #2 + sous-élément #3
  const stampedLocal = stampAgendaItemsUpdatedAt(
    [
      ...baseElements,
      {
        id_element: 2,
        titre_element: 'Branche locale A',
        date_prevue: '2026-09-02',
        id_responsable: 2,
        statut: 'En cours',
        priorite: 'Haute',
      } as AgendaElement,
      {
        id_element: 3,
        parentId: 2,
        id_element_parent: 2,
        titre_element: 'Sous-élément local A.1',
        date_prevue: '2026-09-02',
        id_responsable: 2,
        statut: 'À faire',
        priorite: 'Haute',
      } as AgendaElement,
    ],
    baseElements,
    [
      ...basePersonnes,
      { id_personne: 2, type_acteur: 2, role: 'Responsable', nom: 'Local', prenom: 'Alice', email: 'alice@local.fr' },
    ],
    basePersonnes,
    '2026-08-10T10:00:00.000Z'
  );

  // Appareil B (distant) crée aussi hors-ligne personne #2 + parent #2 + sous-élément #3 (mêmes IDs numériques, UID distincts !)
  const stampedRemote = stampAgendaItemsUpdatedAt(
    [
      ...baseElements,
      {
        id_element: 2,
        titre_element: 'Branche distante B',
        date_prevue: '2026-09-02',
        id_responsable: 2,
        statut: 'À faire',
        priorite: 'Moyenne',
      } as AgendaElement,
      {
        id_element: 3,
        parentId: 2,
        id_element_parent: 2,
        titre_element: 'Sous-élément distant B.1',
        date_prevue: '2026-09-02',
        id_responsable: 2,
        statut: 'À faire',
        priorite: 'Moyenne',
      } as AgendaElement,
    ],
    baseElements,
    [
      ...basePersonnes,
      { id_personne: 2, type_acteur: 2, role: 'Responsable', nom: 'Distant', prenom: 'Bruno', email: 'bruno@remote.fr' },
    ],
    basePersonnes,
    '2026-08-10T10:05:00.000Z'
  );

  // Vérifie la résolution de collision AVEC et SANS `baseSnapshot`
  for (const withBase of [true, false]) {
    const uidMerge = mergeAgendaStateForRemoteSync(
      {
        parametres: { ...baseParams, intra_day_order_map: { 'real:2': 10, 'real:3': 20 } },
        personnes: stampedLocal.personnes,
        elements: stampedLocal.elements,
        updatedAt: '2026-08-10T10:00:00.000Z',
      },
      {
        parametres: { ...baseParams, intra_day_order_map: { 'real:2': 5 } },
        personnes: stampedRemote.personnes,
        elements: stampedRemote.elements,
        updatedAt: '2026-08-10T10:05:00.000Z',
      },
      true,
      withBase
        ? {
            baseSnapshot: {
              parametres: baseParams,
              personnes: basePersonnes,
              elements: baseElements,
              updatedAt: '2026-08-01T08:00:00.000Z',
            },
          }
        : undefined
    );

    assert.equal(uidMerge.needsRemotePush, true);
    assert.equal(
      uidMerge.merged.elements.length,
      5,
      `Aucun élément hors-ligne ne doit être écrasé lors d'une collision numérique (withBase=${withBase})`
    );
    assert.equal(
      uidMerge.merged.personnes.length,
      3,
      `Aucun acteur hors-ligne ne doit être écrasé lors d'une collision numérique (withBase=${withBase})`
    );
    const localParentMerged = uidMerge.merged.elements.find((e) => e.titre_element === 'Branche locale A')!;
    const localChildMerged = uidMerge.merged.elements.find((e) => e.titre_element === 'Sous-élément local A.1')!;
    const aliceMerged = uidMerge.merged.personnes.find((p) => p.prenom === 'Alice')!;
    assert.ok(localParentMerged.id_element >= 4);
    assert.equal(localChildMerged.parentId, localParentMerged.id_element);
    assert.equal(localParentMerged.id_responsable, aliceMerged.id_personne);
    assert.equal(
      uidMerge.merged.parametres.intra_day_order_map?.[`real:${localParentMerged.id_element}`],
      10
    );
  }

  // 4. Proposition 3 : Relecture pré-écriture sous verrou exclusif détectant une édition externe même sans hausse de révision ni horloge plus récente
  const externalRaw = JSON.parse(fsaMock.readRawString('agenda_etape3_atomic.json')!) as AgendaFileDocument;
  const externalEditedWithoutRevBump = {
    ...externalRaw,
    // Révision identique + horodatage plus ancien (décalage d'horloge), mais contenu modifié par une autre instance
    revision: externalRaw.revision,
    lastModified: '2020-01-01T00:00:00.000Z',
    lastUpdatedBy: 'external_skewed_device',
    elements: [
      ...externalRaw.elements,
      {
        id_element: 2,
        uid: generatePermanentItemUid('el'),
        titre_element: 'Ajout externe sous horloge décalée',
        date_prevue: '2026-08-21',
        statut: 'À faire',
        priorite: 'Moyenne',
        updatedAt: '2026-08-21T09:00:00.000Z',
      } as AgendaElement,
    ],
  };
  delete (externalEditedWithoutRevBump as { payloadSha256?: string }).payloadSha256;
  delete (externalEditedWithoutRevBump as { payloadSha256For?: string }).payloadSha256For;
  fsaMock.writeRawString('agenda_etape3_atomic.json', JSON.stringify(externalEditedWithoutRevBump, null, 2));

  const mergedOnPush = await engineA.saveAgenda({
    agendaId: 'etape3_atomic',
    nom: 'Agenda Atomique',
    parametres: buildTestParametres('Agenda Atomique'),
    personnes: savedV1.personnes,
    elements: [
      ...savedV1.elements,
      {
        id_element: 2,
        uid: generatePermanentItemUid('el'),
        titre_element: 'Ajout local simultané',
        date_prevue: '2026-08-22',
        statut: 'À faire',
        priorite: 'Basse',
      } as AgendaElement,
    ],
  });
  const mergedTitlesAfterPreWriteCheck = mergedOnPush.elements.map((e) => e.titre_element);
  assert.ok(mergedTitlesAfterPreWriteCheck.includes('Élément racine protégé'));
  assert.ok(
    mergedTitlesAfterPreWriteCheck.includes('Ajout externe sous horloge décalée'),
    'La relecture pré-écriture par empreinte SHA-256 sur baseData doit préserver la modification externe'
  );
  assert.ok(mergedTitlesAfterPreWriteCheck.includes('Ajout local simultané'));
  assert.equal(
    computeCanonicalPayloadSha256(mergedOnPush).length,
    64
  );
  engineA.dispose();
  engineReader.dispose();

  // 5. Proposition 6a & 6b : Bouclier anti-vidage accidentel + fusion/archivage dans backups/ des doublons de conflit
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs as unknown as Storage;

  try {
    OfflineDB.clearInMemoryCacheForReset();
    await sharedStorageEngine.resetVault({ clearLocalMirror: true });
    const wipeFsa = createAtomicInMemoryFsaDir('AgendasWipeAndConflicts');
    const sharedFsaAdapter = sharedStorageEngine.createCandidateFsaAdapter();
    await sharedFsaAdapter.setDirectoryHandle(wipeFsa.handle, true);
    await sharedStorageEngine.configureAdapter({ mode: 'fsa' }, undefined, sharedFsaAdapter);

    const bootWipe = await OfflineDB.initAndLoad({
      agendaId: 'conflit_drive',
      parametres: buildTestParametres('Agenda Protégé Drive'),
      personnes: [
        { id_personne: 1, type_acteur: 2, role: 'Responsable', nom: 'Bernard', prenom: 'Sophie', email: 's@test.fr' },
      ],
      elements: [
        {
          id_element: 10,
          uid: 'el_protected_10',
          titre_element: 'Élément critique 10',
          date_prevue: '2026-10-01',
          statut: 'À faire',
          priorite: 'Haute',
        } as AgendaElement,
        {
          id_element: 11,
          uid: 'el_protected_11',
          titre_element: 'Élément critique 11',
          date_prevue: '2026-10-02',
          statut: 'En cours',
          priorite: 'Moyenne',
        } as AgendaElement,
      ],
    });
    assert.equal(bootWipe.activeAgenda.elements.length, 2);

    // 5a. Écrasement distant accidentel par un fichier vide SANS tombstones `deletedElementIds`
    const currentOnDisk = JSON.parse(wipeFsa.readRawString('agenda_conflit_drive.json')!) as AgendaFileDocument;
    const accidentalEmptyRemote = attachPayloadSha256({
      ...currentOnDisk,
      revision: currentOnDisk.revision + 10,
      lastModified: new Date(Date.now() + 60_000).toISOString(),
      lastUpdatedBy: 'broken_remote_client',
      elements: [],
      deletedElementIds: [],
    });
    wipeFsa.writeRawString('agenda_conflit_drive.json', JSON.stringify(accidentalEmptyRemote, null, 2));

    assert.equal(
      isSuspiciousAgendaRemoteWipe({
        localElements: bootWipe.activeAgenda.elements,
        remoteElements: [],
        remoteDeletedElementIds: [],
      }),
      true
    );
    // Mise à la corbeille légitime (`isTrash: true`) => JAMAIS bloquée comme vidage suspect
    assert.equal(
      isSuspiciousAgendaRemoteWipe({
        localElements: bootWipe.activeAgenda.elements,
        remoteElements: bootWipe.activeAgenda.elements.map((e) => ({ ...e, isTrash: true })),
        remoteDeletedElementIds: [],
      }),
      false
    );

    await OfflineDB.pullAndMergeFromRemoteStorage({ forceFullCheck: true });
    const afterBlockedWipe = OfflineDB.getAgenda(OfflineDB.getActiveAgendaId());
    assert.equal(
      afterBlockedWipe?.elements.length,
      2,
      'Le bouclier anti-vidage doit bloquer un fichier distant vidé sans tombstones explicites'
    );
    const healedDiskAfterWipe = JSON.parse(wipeFsa.readRawString('agenda_conflit_drive.json')!) as AgendaFileDocument;
    assert.equal(healedDiskAfterWipe.elements.length, 2, 'Le fichier distant vidé accidentellement doit être restauré');

    // 5b. Détection des motifs de noms de doublons de conflit (Google Drive, OneDrive, Syncthing/Nextcloud)
    assert.deepEqual(parseSyncConflictDuplicateFilename('agenda_conflit_drive (1).json'), {
      canonicalFile: 'agenda_conflit_drive.json',
      agendaId: 'conflit_drive',
    });
    assert.deepEqual(parseSyncConflictDuplicateFilename('agenda_conflit_drive (Copie de PC-Fixe).json'), {
      canonicalFile: 'agenda_conflit_drive.json',
      agendaId: 'conflit_drive',
    });
    assert.deepEqual(parseSyncConflictDuplicateFilename('agenda_conflit_drive - Copy.json'), {
      canonicalFile: 'agenda_conflit_drive.json',
      agendaId: 'conflit_drive',
    });
    assert.deepEqual(parseSyncConflictDuplicateFilename('agenda_conflit_drive.sync-conflict-20261001-120000.json'), {
      canonicalFile: 'agenda_conflit_drive.json',
      agendaId: 'conflit_drive',
    });
    assert.deepEqual(parseSyncConflictDuplicateFilename('index_agendas (conflit).json'), {
      canonicalFile: 'index_agendas.json',
      agendaId: null,
    });
    assert.equal(parseSyncConflictDuplicateFilename('agenda_conflit_drive.json'), null);
    assert.equal(parseSyncConflictDuplicateFilename('agenda_conflit_drive.json.bak'), null);

    // Injection de 2 doublons de conflit dans la racine du dossier (Google Drive `(1)` + OneDrive `(conflit PC-Portable)`)
    const baseConflictDoc = JSON.parse(wipeFsa.readRawString('agenda_conflit_drive.json')!) as AgendaFileDocument;
    const driveDupDoc = {
      ...baseConflictDoc,
      revision: baseConflictDoc.revision + 1,
      lastModified: new Date(Date.now() + 120_000).toISOString(),
      lastUpdatedBy: 'drive_mobile_client',
      elements: [
        ...baseConflictDoc.elements,
        {
          id_element: 12,
          uid: 'el_from_drive_dup_1',
          titre_element: 'Élément issu du doublon Google Drive (1)',
          date_prevue: '2026-10-05',
          statut: 'À faire',
          priorite: 'Haute',
          updatedAt: '2026-10-05T08:00:00.000Z',
        },
      ],
    };
    delete (driveDupDoc as { payloadSha256?: string }).payloadSha256;
    delete (driveDupDoc as { payloadSha256For?: string }).payloadSha256For;

    const oneDriveDupDoc = {
      ...baseConflictDoc,
      revision: baseConflictDoc.revision + 1,
      lastModified: new Date(Date.now() + 130_000).toISOString(),
      lastUpdatedBy: 'onedrive_laptop_client',
      elements: [
        ...baseConflictDoc.elements,
        {
          // Même id_element = 12 que le doublon Drive mais UID différent => les deux doivent survivre !
          id_element: 12,
          uid: 'el_from_onedrive_dup_2',
          titre_element: 'Élément issu du doublon OneDrive (conflit)',
          date_prevue: '2026-10-06',
          statut: 'À faire',
          priorite: 'Moyenne',
          updatedAt: '2026-10-06T09:00:00.000Z',
        },
      ],
    };
    delete (oneDriveDupDoc as { payloadSha256?: string }).payloadSha256;
    delete (oneDriveDupDoc as { payloadSha256For?: string }).payloadSha256For;

    wipeFsa.writeRawString('agenda_conflit_drive (1).json', JSON.stringify(driveDupDoc, null, 2));
    wipeFsa.writeRawString(
      'agenda_conflit_drive (conflit PC-Portable).json',
      JSON.stringify(oneDriveDupDoc, null, 2)
    );

    const pullAfterConflictFiles = await OfflineDB.pullAndMergeFromRemoteStorage({ forceFullCheck: true });
    assert.equal(pullAfterConflictFiles.updated, true);

    // Les doublons ont disparu de la racine du dossier
    assert.equal(wipeFsa.files.has('agenda_conflit_drive (1).json'), false);
    assert.equal(wipeFsa.files.has('agenda_conflit_drive (conflit PC-Portable).json'), false);

    // Leurs éléments ont tous été fusionnés sans écrasement dans l'agenda actif et sur disque
    const mergedActiveAfterConflicts = OfflineDB.getAgenda(OfflineDB.getActiveAgendaId())!;
    const allMergedTitles = mergedActiveAfterConflicts.elements.map((e) => e.titre_element);
    assert.equal(mergedActiveAfterConflicts.elements.length, 4);
    assert.ok(allMergedTitles.includes('Élément critique 10'));
    assert.ok(allMergedTitles.includes('Élément critique 11'));
    assert.ok(allMergedTitles.includes('Élément issu du doublon Google Drive (1)'));
    assert.ok(allMergedTitles.includes('Élément issu du doublon OneDrive (conflit)'));

    // Et chaque doublon a été rangé proprement sous forme d'archive .zip dans le sous-dossier backups/
    const backupsList = await sharedStorageEngine.listBackupZips();
    const conflictArchives = backupsList.filter((b) => b.file.startsWith('conflit_conflit_drive_'));
    assert.equal(
      conflictArchives.length,
      2,
      'Les 2 fichiers doublons de conflit doivent être archivés dans le sous-dossier backups/'
    );

    const firstArchiveBytes = await sharedStorageEngine.loadBackupZip(conflictArchives[0]!.file);
    assert.ok(firstArchiveBytes && firstArchiveBytes.byteLength > 0);
    const extractedEntries = await NativeZipEngine.extractZip(firstArchiveBytes!);
    const manifestObj = NativeZipEngine.readJson<{ kind: string; canonicalFile: string }>(
      extractedEntries,
      'manifest.json'
    );
    assert.ok(manifestObj, 'Chaque archive de conflit dans backups/ doit contenir un manifest.json');
    assert.equal(manifestObj!.kind, 'sync_conflict_duplicate_archive');
    assert.equal(manifestObj!.canonicalFile, 'agenda_conflit_drive.json');
    assert.equal(wipeFsa.subdirs.has(BACKUPS_SUBDIR_NAME), true);

    // Enfin, une suppression définitive LÉGITIME avec tombstones explicites (`deletedElementIds`) est bien honorée
    const postConflictDisk = JSON.parse(wipeFsa.readRawString('agenda_conflit_drive.json')!) as AgendaFileDocument;
    const legitimateEmptyWithTombstones = attachPayloadSha256({
      ...postConflictDisk,
      revision: postConflictDisk.revision + 1,
      lastModified: new Date(Date.now() + 200_000).toISOString(),
      lastUpdatedBy: 'legitimate_cleaner_device',
      elements: [],
      deletedElementIds: postConflictDisk.elements.map((e) => e.id_element),
    });
    wipeFsa.writeRawString(
      'agenda_conflit_drive.json',
      JSON.stringify(legitimateEmptyWithTombstones, null, 2)
    );
    await OfflineDB.pullAndMergeFromRemoteStorage({ forceFullCheck: true });
    assert.equal(
      OfflineDB.getAgenda(OfflineDB.getActiveAgendaId())?.elements.length,
      0,
      'Une suppression définitive accompagnée de tombstones deletedElementIds explicites doit être acceptée'
    );
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

// ============================================================================
// ÉTAPE 4 — PROPOSITIONS 7, 8 & 9 : MÉDIAS DÉDUPLIQUÉS `medias/`, ACCÈS O(1) & JOURNAL `.ops.json`
// ============================================================================

function createInstrumentedEtape4FsaFolder() {
  let clockMs = 1_780_000_000_000;
  const rootFiles = new Map<string, { bytes: Uint8Array; mtimeMs: number }>();
  const subdirs = new Map<string, Map<string, { bytes: Uint8Array; mtimeMs: number }>>();

  const metrics = {
    rootEntriesScans: 0,
    mediasEntriesScans: 0,
    rootGetFileHandleCalls: new Map<string, number>(),
    rootFullTextReads: new Map<string, number>(),
    rootFullArrayBufferReads: new Map<string, number>(),
    rootSliceReads: new Map<string, number>(),
    rootWrites: new Map<string, number>(),
    mediaHasChecks: new Map<string, number>(),
    mediaWrites: new Map<string, number>(),
    mediaReads: new Map<string, number>(),
  };

  const toUint8 = (chunk: string | Blob | BufferSource): Promise<Uint8Array> => {
    if (typeof chunk === 'string') {
      return Promise.resolve(new TextEncoder().encode(chunk));
    }
    if (chunk instanceof Uint8Array) {
      return Promise.resolve(chunk.slice());
    }
    if (ArrayBuffer.isView(chunk)) {
      return Promise.resolve(
        new Uint8Array(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength))
      );
    }
    if (chunk instanceof ArrayBuffer) {
      return Promise.resolve(new Uint8Array(chunk.slice(0)));
    }
    return (chunk as Blob).arrayBuffer().then((ab) => new Uint8Array(ab));
  };

  const makeFileHandle = (
    store: Map<string, { bytes: Uint8Array; mtimeMs: number }>,
    fname: string,
    scope: 'root' | 'sub',
    subName?: string
  ): FsaFileHandle => ({
    kind: 'file',
    name: fname,
    async getFile() {
      const rec = store.get(fname);
      if (!rec) {
        const err = new Error(`NotFoundError: ${fname}`);
        (err as { name: string }).name = 'NotFoundError';
        throw err;
      }
      if (scope === 'sub' && subName === MEDIAS_SUBDIR_NAME) {
        metrics.mediaReads.set(fname, (metrics.mediaReads.get(fname) ?? 0) + 1);
      }
      const snap = rec.bytes.slice();
      return {
        name: fname,
        size: snap.byteLength,
        lastModified: rec.mtimeMs,
        async text() {
          if (scope === 'root') {
            metrics.rootFullTextReads.set(fname, (metrics.rootFullTextReads.get(fname) ?? 0) + 1);
          }
          return new TextDecoder('utf-8').decode(snap);
        },
        async arrayBuffer() {
          if (scope === 'root') {
            metrics.rootFullArrayBufferReads.set(
              fname,
              (metrics.rootFullArrayBufferReads.get(fname) ?? 0) + 1
            );
          }
          return snap.buffer.slice(snap.byteOffset, snap.byteOffset + snap.byteLength);
        },
        slice(start?: number, end?: number) {
          if (scope === 'root') {
            metrics.rootSliceReads.set(fname, (metrics.rootSliceReads.get(fname) ?? 0) + 1);
          }
          const sliced = snap.subarray(start ?? 0, end ?? snap.byteLength);
          return new Blob([sliced]);
        },
      } as unknown as File;
    },
    async createWritable(): Promise<FsaWritableFileStream> {
      const parts: Uint8Array[] = [];
      return {
        async write(data: string | Blob | BufferSource) {
          parts.push(await toUint8(data));
        },
        async close() {
          let total = 0;
          for (const p of parts) total += p.byteLength;
          const merged = new Uint8Array(total);
          let off = 0;
          for (const p of parts) {
            merged.set(p, off);
            off += p.byteLength;
          }
          clockMs += 15;
          store.set(fname, { bytes: merged, mtimeMs: clockMs });
          if (scope === 'root') {
            metrics.rootWrites.set(fname, (metrics.rootWrites.get(fname) ?? 0) + 1);
          } else if (subName === MEDIAS_SUBDIR_NAME && !fname.endsWith('.tmp')) {
            metrics.mediaWrites.set(fname, (metrics.mediaWrites.get(fname) ?? 0) + 1);
          }
        },
      };
    },
  });

  const makeSubDirHandle = (subName: string): FsaDirectoryHandle => {
    let subStore = subdirs.get(subName);
    if (!subStore) {
      subStore = new Map();
      subdirs.set(subName, subStore);
    }
    return {
      kind: 'directory',
      name: subName,
      async queryPermission() {
        return 'granted';
      },
      async requestPermission() {
        return 'granted';
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        if (subName === MEDIAS_SUBDIR_NAME && !opts?.create) {
          metrics.mediaHasChecks.set(name, (metrics.mediaHasChecks.get(name) ?? 0) + 1);
        }
        if (!subStore!.has(name)) {
          if (!opts?.create) {
            const err = new Error(`NotFoundError: ${subName}/${name}`);
            (err as { name: string }).name = 'NotFoundError';
            throw err;
          }
          clockMs += 15;
          subStore!.set(name, { bytes: new Uint8Array(0), mtimeMs: clockMs });
        }
        return makeFileHandle(subStore!, name, 'sub', subName);
      },
      async getDirectoryHandle(nested: string) {
        return makeSubDirHandle(`${subName}/${nested}`);
      },
      async removeEntry(name: string) {
        subStore!.delete(name);
      },
      async *entries() {
        if (subName === MEDIAS_SUBDIR_NAME) {
          metrics.mediasEntriesScans++;
        }
        for (const fname of subStore!.keys()) {
          yield [fname, makeFileHandle(subStore!, fname, 'sub', subName)] as [string, FsaFileHandle];
        }
      },
    };
  };

  const dirHandle: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'Etape4_Instrumented_Dir',
    async queryPermission() {
      return 'granted';
    },
    async requestPermission() {
      return 'granted';
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      metrics.rootGetFileHandleCalls.set(name, (metrics.rootGetFileHandleCalls.get(name) ?? 0) + 1);
      if (!rootFiles.has(name)) {
        if (!opts?.create) {
          const err = new Error(`NotFoundError: ${name}`);
          (err as { name: string }).name = 'NotFoundError';
          throw err;
        }
        clockMs += 15;
        rootFiles.set(name, { bytes: new Uint8Array(0), mtimeMs: clockMs });
      }
      return makeFileHandle(rootFiles, name, 'root');
    },
    async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
      if (!subdirs.has(name) && !opts?.create) {
        const err = new Error(`NotFoundError dir: ${name}`);
        (err as { name: string }).name = 'NotFoundError';
        throw err;
      }
      return makeSubDirHandle(name);
    },
    async removeEntry(name: string) {
      rootFiles.delete(name);
    },
    async *entries() {
      metrics.rootEntriesScans++;
      for (const fname of rootFiles.keys()) {
        yield [fname, makeFileHandle(rootFiles, fname, 'root')] as [string, FsaFileHandle];
      }
    },
  };

  return {
    dirHandle,
    rootFiles,
    subdirs,
    metrics,
    advanceClock(ms: number) {
      clockMs += ms;
    },
    readRootUtf8(fname: string): string | null {
      const hit = rootFiles.get(fname);
      return hit ? new TextDecoder('utf-8').decode(hit.bytes) : null;
    },
    writeRootUtf8(fname: string, content: string): void {
      clockMs += 20;
      rootFiles.set(fname, { bytes: new TextEncoder().encode(content), mtimeMs: clockMs });
    },
    writePreexistingMediaFile(fname: string, bytes: Uint8Array): void {
      let mediaStore = subdirs.get(MEDIAS_SUBDIR_NAME);
      if (!mediaStore) {
        mediaStore = new Map();
        subdirs.set(MEDIAS_SUBDIR_NAME, mediaStore);
      }
      clockMs += 20;
      mediaStore.set(fname, { bytes: bytes.slice(), mtimeMs: clockMs });
    },
  };
}

test('Proposition 7 — Externalisation dédupliquée dans medias/[sha256].[ext], migration sélective des agendas existants (sans retransférer les médias déjà présents), cache binaire 0 lecture disque et sauvegarde/restauration .zip', async () => {
  const fsa = createInstrumentedEtape4FsaFolder();
  const engine = new StorageEngine({ fastOpsIdleCompactDelayMs: 0 });
  const adapter = engine.createCandidateFsaAdapter();
  await adapter.setDirectoryHandle(fsa.dirHandle, true);
  await engine.configureAdapter({ mode: 'fsa' }, undefined, adapter);

  // Génère deux images PNG binaires distinctes (avec en-tête PNG valide)
  const makeSyntheticPngDataUrl = (seedByte: number, payloadLen: number): string => {
    const raw = new Uint8Array(payloadLen);
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < raw.length; i++) {
      raw[i] = i < pngSig.length ? pngSig[i]! : (seedByte + i * 31) & 0xff;
    }
    return `data:image/png;base64,${Buffer.from(raw).toString('base64')}`;
  };

  const photoSharedDataUrl = makeSyntheticPngDataUrl(0x42, 4096);
  const photoSecondDataUrl = makeSyntheticPngDataUrl(0x99, 3072);
  const parsedShared = parseInlineMediaDataUrl(photoSharedDataUrl)!;
  const parsedSecond = parseInlineMediaDataUrl(photoSecondDataUrl)!;
  assert.ok(parsedShared && parsedSecond);
  assert.notEqual(parsedShared.filename, parsedSecond.filename);

  const baseParams = buildTestParametres('Carnet Photos Chantier');

  // 1. Écriture initiale avec déduplication : la même photo partagée sur 2 éléments + 1 personne n'est écrite qu'1 seule fois dans medias/
  const saved = await engine.saveAgenda({
    agendaId: 'chantier_photos',
    nom: 'Carnet Photos Chantier',
    parametres: baseParams,
    personnes: [
      {
        id_personne: 1,
        type_acteur: 2,
        prenom: 'Claire',
        nom: 'Architecte',
        role: 'Responsable',
        photo: photoSharedDataUrl,
        medias: [
          {
            id: 'pers_m1',
            kind: 'image',
            name: 'portrait.png',
            mimeType: 'image/png',
            dataUrl: photoSharedDataUrl,
          },
        ],
      },
    ],
    elements: [
      {
        id_element: 1,
        selection: false,
        titre_element: 'Relevé façade nord',
        date_prevue: '2026-11-02',
        priorite: 'Haute',
        statut: 'À faire',
        recursif: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
        photo: photoSharedDataUrl,
        medias: [
          {
            id: 'el1_m1',
            kind: 'image',
            name: 'facade_nord.png',
            mimeType: 'image/png',
            dataUrl: photoSharedDataUrl,
          },
        ],
      },
      {
        id_element: 2,
        selection: false,
        titre_element: 'Détail charpente',
        date_prevue: '2026-11-03',
        priorite: 'Normale',
        statut: 'À faire',
        recursif: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
        photo: photoSharedDataUrl,
        medias: [
          {
            id: 'el2_m1',
            kind: 'image',
            name: 'facade_bis.png',
            mimeType: 'image/png',
            dataUrl: photoSharedDataUrl,
          },
          {
            id: 'el2_m2',
            kind: 'image',
            name: 'charpente.png',
            mimeType: 'image/png',
            dataUrl: photoSecondDataUrl,
          },
        ],
      },
    ],
  });

  // L'appelant UI reçoit toujours les URLs data:image/png;base64,... prêtes à afficher
  assert.equal(saved.elements[0]!.photo, photoSharedDataUrl);
  assert.equal(saved.elements[1]!.medias![1]!.dataUrl, photoSecondDataUrl);
  assert.equal(saved.personnes[0]!.photo, photoSharedDataUrl);

  // Sur disque, `agenda_chantier_photos.json` ne contient plus AUCUN bloc Base64 inline mais uniquement `medias/<sha256>.png`
  const rawDiskJson = fsa.readRootUtf8('agenda_chantier_photos.json')!;
  assert.ok(rawDiskJson);
  assert.equal(rawDiskJson.includes('data:image/png;base64,'), false);
  assert.ok(rawDiskJson.includes(`medias/${parsedShared.filename}`));
  assert.ok(rawDiskJson.includes(`medias/${parsedSecond.filename}`));
  assert.ok(
    rawDiskJson.length < photoSharedDataUrl.length,
    'Le fichier JSON sur disque doit être drastiquement allégé par rapport au Base64 inline'
  );

  // Déduplication : `photoShared` (utilisée 3 fois) n'a été écrite qu'1 seule fois dans `medias/`
  const mediasDirStore = fsa.subdirs.get(MEDIAS_SUBDIR_NAME)!;
  assert.ok(mediasDirStore);
  assert.equal(mediasDirStore.size, 2);
  assert.equal(fsa.metrics.mediaWrites.get(parsedShared.filename), 1);
  assert.equal(fsa.metrics.mediaWrites.get(parsedSecond.filename), 1);

  // 2. Réhydratation 0 lecture disque grâce au cache binaire local (RAM + IndexedDB)
  fsa.metrics.mediaReads.clear();
  const reloadedCached = await engine.loadAgenda('chantier_photos');
  assert.ok(reloadedCached);
  assert.equal(reloadedCached!.elements[0]!.photo, photoSharedDataUrl);
  assert.equal(reloadedCached!.elements[1]!.medias![1]!.dataUrl, photoSecondDataUrl);
  assert.equal(
    fsa.metrics.mediaReads.size,
    0,
    'La réhydratation depuis le cache binaire local ne doit déclencher aucune relecture disque dans medias/'
  );

  // 3. Migration automatique à l'ouverture d'un agenda existant contenant 2 photos Base64 inline :
  //    - `photoAlreadyPresent` est DÉJÀ dans `medias/` -> NE DOIT PAS être réécrite (`mediaWrites === 0`)
  //    - `photoToTransfer` n'est pas encore dans `medias/` -> DOIT être transférée automatiquement (`mediaWrites === 1`)
  const photoAlreadyPresentUrl = makeSyntheticPngDataUrl(0x21, 2048);
  const photoToTransferUrl = makeSyntheticPngDataUrl(0x77, 2048);
  const parsedAlreadyPresent = parseInlineMediaDataUrl(photoAlreadyPresentUrl)!;
  const parsedToTransfer = parseInlineMediaDataUrl(photoToTransferUrl)!;

  // Pré-dépose uniquement `parsedAlreadyPresent` dans le sous-dossier `medias/`
  fsa.writePreexistingMediaFile(parsedAlreadyPresent.filename, parsedAlreadyPresent.bytes);
  fsa.metrics.mediaWrites.clear();
  fsa.metrics.mediaHasChecks.clear();

  const legacyInlineAgendaDoc = {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    agendaId: 'existant_inline',
    nom: 'Agenda Existant Inline',
    revision: 3,
    lastModified: '2026-10-15T08:00:00.000Z',
    parametres: buildTestParametres('Agenda Existant Inline'),
    personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Marc', nom: '', role: 'Responsable' }],
    elements: [
      {
        id_element: 10,
        selection: false,
        titre_element: 'Photo déjà présente dans medias',
        date_prevue: '2026-10-16',
        priorite: 'Normale',
        statut: 'À faire',
        periode: 'Unique',
        recursif: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
        photo: photoAlreadyPresentUrl,
        medias: [
          {
            id: 'leg_m1',
            kind: 'image',
            name: 'deja_la.png',
            mimeType: 'image/png',
            dataUrl: photoAlreadyPresentUrl,
            createdAt: '2026-10-15T08:00:00.000Z',
          },
        ],
      },
      {
        id_element: 11,
        selection: false,
        titre_element: 'Photo à transférer vers medias',
        date_prevue: '2026-10-17',
        priorite: 'Haute',
        statut: 'À faire',
        periode: 'Unique',
        recursif: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
        photo: photoToTransferUrl,
        medias: [
          {
            id: 'leg_m2',
            kind: 'image',
            name: 'a_transferer.png',
            mimeType: 'image/png',
            dataUrl: photoToTransferUrl,
            createdAt: '2026-10-15T08:01:00.000Z',
          },
        ],
      },
    ],
  };
  fsa.writeRootUtf8('agenda_existant_inline.json', JSON.stringify(legacyInlineAgendaDoc, null, 2));

  // Nouvelle instance ouvrant cet agenda existant
  const engineMigration = new StorageEngine({ fastOpsIdleCompactDelayMs: 0 });
  const adapterMigration = engineMigration.createCandidateFsaAdapter();
  await adapterMigration.setDirectoryHandle(fsa.dirHandle, true);
  await engineMigration.configureAdapter({ mode: 'fsa' }, undefined, adapterMigration);

  const migratedLoaded = await engineMigration.loadAgenda('existant_inline');
  assert.ok(migratedLoaded);
  assert.equal(migratedLoaded!.elements[0]!.photo, photoAlreadyPresentUrl);
  assert.equal(migratedLoaded!.elements[1]!.photo, photoToTransferUrl);

  assert.equal(
    fsa.metrics.mediaWrites.get(parsedAlreadyPresent.filename) ?? 0,
    0,
    'Le média déjà présent dans medias/ ne doit JAMAIS être réécrit lors de la migration automatique'
  );
  assert.equal(
    fsa.metrics.mediaWrites.get(parsedToTransfer.filename),
    1,
    'Le média absent de medias/ doit être transféré automatiquement vers medias/'
  );
  const migratedDiskJson = fsa.readRootUtf8('agenda_existant_inline.json')!;
  assert.equal(migratedDiskJson.includes('data:image/png;base64,'), false);
  assert.ok(migratedDiskJson.includes(`medias/${parsedAlreadyPresent.filename}`));
  assert.ok(migratedDiskJson.includes(`medias/${parsedToTransfer.filename}`));
  verifyPayloadSha256IfPresent(JSON.parse(migratedDiskJson), 'agenda_existant_inline.json');

  // 4. Sauvegarde `.zip` et restauration complète incluant le sous-dossier `medias/[sha256].[ext]`
  await engine.saveAgendasIndex({
    activeAgendaId: 'chantier_photos',
    agendas: [
      {
        agendaId: 'chantier_photos',
        nom: 'Carnet Photos Chantier',
        file: 'agenda_chantier_photos.json',
        revision: saved.revision,
        lastModified: saved.lastModified,
        elementCount: 2,
      },
    ],
  });
  const backupMgr = new BackupZipManager(engine);
  const fullZip = await backupMgr.createFullBackup({ destination: 'memory' });
  const zipEntries = await NativeZipEngine.extractZip(fullZip.bytes);
  assert.ok(zipEntries.has(`medias/${parsedShared.filename}`));
  assert.ok(zipEntries.has(`medias/${parsedSecond.filename}`));
  assert.equal(
    zipEntries.get(`medias/${parsedShared.filename}`)!.method,
    0,
    'Les images PNG déjà compressées doivent être stockées en mode Store (méthode 0) sans double compression inutile'
  );
  const zipAgendaJsonText = NativeZipEngine.readText(zipEntries, 'agenda_chantier_photos.json')!;
  assert.equal(zipAgendaJsonText.includes('data:image/png;base64,'), false);

  // Restauration dans un dossier vierge et contrôle d'intégrité SHA-256 des médias
  const destFsa = createInstrumentedEtape4FsaFolder();
  const destEngine = new StorageEngine({ fastOpsIdleCompactDelayMs: 0 });
  const destAdapter = destEngine.createCandidateFsaAdapter();
  await destAdapter.setDirectoryHandle(destFsa.dirHandle, true);
  await destEngine.configureAdapter({ mode: 'fsa' }, undefined, destAdapter);
  const destBackupMgr = new BackupZipManager(destEngine);

  const restoreRes = await destBackupMgr.restoreBackupArchive(fullZip.bytes);
  assert.equal(restoreRes.restoredAgendas.length, 1);
  const restoredAgenda = await destEngine.loadAgenda('chantier_photos');
  assert.ok(restoredAgenda);
  assert.equal(restoredAgenda!.elements[0]!.photo, photoSharedDataUrl);
  assert.equal(restoredAgenda!.elements[1]!.medias![1]!.dataUrl, photoSecondDataUrl);
  assert.ok(destFsa.subdirs.get(MEDIAS_SUBDIR_NAME)?.has(parsedShared.filename));
  assert.ok(destFsa.subdirs.get(MEDIAS_SUBDIR_NAME)?.has(parsedSecond.filename));

  // Un média altéré dans une archive ZIP (collision/altération SHA-256) doit être rejeté
  const corruptedBytes = parsedShared.bytes.slice();
  corruptedBytes[corruptedBytes.length - 1] ^= 0xff;
  const tamperedZip = await NativeZipEngine.createZip([
    { name: 'manifest.json', data: NativeZipEngine.readText(zipEntries, 'manifest.json')! },
    { name: 'agenda_chantier_photos.json', data: zipAgendaJsonText },
    { name: `medias/${parsedShared.filename}`, data: corruptedBytes, forceStore: true },
  ]);
  await assert.rejects(
    () => destBackupMgr.inspectBackupArchive(tamperedZip),
    /SHA-256 invalide/
  );

  engine.dispose();
  engineMigration.dispose();
  destEngine.dispose();
});

test('Proposition 8 — Accès direct O(1) aux fichiers FSA sans re-scan de dossier ni relecture/re-parse JSON post-écriture complète', async () => {
  const fsa = createInstrumentedEtape4FsaFolder();
  const engine = new StorageEngine({ fastOpsIdleCompactDelayMs: 0 });
  const adapter = engine.createCandidateFsaAdapter();
  await adapter.setDirectoryHandle(fsa.dirHandle, true);
  await engine.configureAdapter({ mode: 'fsa' }, undefined, adapter);

  const params = buildTestParametres('Agenda Direct O1');
  let currentRev = 0;
  for (let i = 1; i <= 8; i++) {
    // Espace virtuel >= 5 ms pour activer le court-circuit O(1) `statJson` sur la même instance
    await new Promise((r) => setTimeout(r, 5));
    const saved = await engine.saveAgenda({
      agendaId: 'direct_o1',
      nom: 'Agenda Direct O1',
      revision: currentRev || undefined,
      parametres: params,
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Léa', nom: '', role: 'Responsable' }],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: `Étape O(1) itération #${i}`,
          date_prevue: '2026-11-10',
          priorite: 'Normale',
          statut: 'À faire',
          recursif: false,
          duree_prevue: 0,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
    });
    currentRev = saved.revision;
  }

  assert.equal(currentRev, 8);
  assert.equal(
    fsa.metrics.rootEntriesScans,
    1,
    'Le répertoire racine ne doit être parcouru qu’une seule fois à l’initialisation (0 re-scan redondant sur les écritures suivantes)'
  );
  assert.equal(
    fsa.metrics.rootFullArrayBufferReads.get('agenda_direct_o1.json') ?? 0,
    0,
    'La vérification post-écriture ne doit plus relire l’intégralité du fichier via arrayBuffer()'
  );
  assert.ok(
    (fsa.metrics.rootSliceReads.get('agenda_direct_o1.json') ?? 0) >= 8,
    'La vérification post-écriture doit contrôler uniquement la taille et la tranche finale (slice <= 256 octets)'
  );
  assert.equal(
    fsa.metrics.rootFullTextReads.get('agenda_direct_o1.json') ?? 0,
    0,
    'Sur la même instance sans modification externe de mtime/taille, saveAgenda ne doit pas relire ni re-parser tout le JSON avant chaque écriture'
  );

  const loaded = await engine.loadAgenda('direct_o1');
  assert.equal(loaded?.elements[0]?.titre_element, 'Étape O(1) itération #8');
  engine.dispose();
});

test('Proposition 9 — Journal d’opérations rapides léger (agenda_[id].ops.json) sur grand agenda (>= 40 éléments), rejeu déterministe après crash et compactage automatique', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    const fsa = createInstrumentedEtape4FsaFolder();
    const engineWriter = new StorageEngine({
      fastOpsMinElementsThreshold: 40,
      fastOpsIdleCompactDelayMs: 0, // Désactive le minuteur auto pour inspecter précisément `.ops.json` sur disque avant compactage
    });
    const adapterWriter = engineWriter.createCandidateFsaAdapter();
    await adapterWriter.setDirectoryHandle(fsa.dirHandle, true);
    await engineWriter.configureAdapter({ mode: 'fsa' }, undefined, adapterWriter);

    const params = buildTestParametres('Grand Agenda 45 Éléments');
    const initialElements: AgendaElement[] = Array.from({ length: 45 }, (_, idx) => ({
      id_element: idx + 1,
      uid: `el_bulk_${idx + 1}`,
      selection: false,
      titre_element: `Élément volumineux n°${idx + 1}`,
      description: 'Notes détaillées de suivi opérationnel pour simuler un agenda dense.',
      date_prevue: '2026-11-15',
      priorite: 'Normale',
      statut: 'À faire',
      periode: 'Unique',
      recursif: false,
      duree_prevue: 30,
      duree_reelle: 0,
      id_responsable: 1,
    }));

    // Révision 1 : écriture complète initiale de `agenda_grand_45.json`
    const rev1 = await engineWriter.saveAgenda({
      agendaId: 'grand_45',
      nom: 'Grand Agenda 45 Éléments',
      parametres: params,
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Nadia', nom: '', role: 'Responsable' }],
      elements: initialElements,
    });
    assert.equal(rev1.revision, 1);

    const baseJsonFile = buildAgendaJsonFilename('grand_45');
    const opsJsonFile = buildAgendaOpsFilename('grand_45');
    const baseJsonBytesLen = fsa.rootFiles.get(baseJsonFile)!.bytes.byteLength;
    fsa.metrics.rootWrites.clear();

    // 3 mutations unitaires rapides (cochage statut, réordonnancement intra-journalier, renommage d'un élément)
    let workingElements = structuredClone(rev1.elements);
    let workingParams = structuredClone(rev1.parametres);

    // Opération rapide #1 (rev 2) : bascule le statut de l'élément #7
    await new Promise((r) => setTimeout(r, 5));
    workingElements[6] = { ...workingElements[6]!, statut: 'Fait' };
    const rev2 = await engineWriter.saveAgenda({
      agendaId: 'grand_45',
      nom: 'Grand Agenda 45 Éléments',
      revision: 1,
      parametres: workingParams,
      personnes: rev1.personnes,
      elements: workingElements,
    });
    assert.equal(rev2.revision, 2);

    // Opération rapide #2 (rev 3) : changement d'ordre intra-journalier par glisser-déposer
    await new Promise((r) => setTimeout(r, 5));
    workingParams = {
      ...workingParams,
      intra_day_order_map: { '2026-11-15::7': 0, '2026-11-15::1': 1 },
    };
    const rev3 = await engineWriter.saveAgenda({
      agendaId: 'grand_45',
      nom: 'Grand Agenda 45 Éléments',
      revision: 2,
      parametres: workingParams,
      personnes: rev1.personnes,
      elements: workingElements,
    });
    assert.equal(rev3.revision, 3);

    // Opération rapide #3 (rev 4) : suppression d'un élément (#45) et édition du titre de #12
    await new Promise((r) => setTimeout(r, 5));
    workingElements = workingElements
      .filter((e) => e.id_element !== 45)
      .map((e) => (e.id_element === 12 ? { ...e, titre_element: 'Élément #12 mis à jour vite' } : e));
    const rev4 = await engineWriter.saveAgenda({
      agendaId: 'grand_45',
      nom: 'Grand Agenda 45 Éléments',
      revision: 3,
      parametres: workingParams,
      personnes: rev1.personnes,
      elements: workingElements,
      deletedElementIds: [45],
    });
    assert.equal(rev4.revision, 4);

    // Vérifie que `agenda_grand_45.json` n'a PAS été réécrit une seule fois pendant la rafale : seul `agenda_grand_45.ops.json` a été écrit !
    assert.equal(
      fsa.metrics.rootWrites.get(baseJsonFile) ?? 0,
      0,
      'Le gros fichier agenda_grand_45.json ne doit pas être réécrit sur disque lors de petites mutations rapides'
    );
    assert.equal(
      fsa.metrics.rootWrites.get(opsJsonFile),
      3,
      'Les 3 petites mutations rapides doivent être journalisées dans agenda_grand_45.ops.json'
    );
    const opsBytesLen = fsa.rootFiles.get(opsJsonFile)!.bytes.byteLength;
    assert.ok(
      opsBytesLen < baseJsonBytesLen * 0.25,
      `Le journal .ops.json (${opsBytesLen} o) doit être bien plus léger que le fichier complet (${baseJsonBytesLen} o)`
    );
    assert.equal(engineWriter.hasPendingFastOps('grand_45'), true);

    // Simulation d'un redémarrage brutal AVANT compactage : une nouvelle instance `StorageEngine` relit `agenda_grand_45.json` (rev 1)
    // et rejoue automatiquement les 3 entrées de `agenda_grand_45.ops.json` pour restituer l'état exact de la révision 4 !
    const engineAfterCrash = new StorageEngine({
      fastOpsMinElementsThreshold: 40,
      fastOpsIdleCompactDelayMs: 0,
    });
    const adapterAfterCrash = engineAfterCrash.createCandidateFsaAdapter();
    await adapterAfterCrash.setDirectoryHandle(fsa.dirHandle, true);
    await engineAfterCrash.configureAdapter({ mode: 'fsa' }, undefined, adapterAfterCrash);

    const replayedDoc = await engineAfterCrash.loadAgenda('grand_45');
    assert.ok(replayedDoc);
    assert.equal(replayedDoc!.revision, 4);
    assert.equal(replayedDoc!.elements.length, 44);
    assert.equal(replayedDoc!.elements.find((e) => e.id_element === 7)?.statut, 'Fait');
    assert.equal(
      replayedDoc!.elements.find((e) => e.id_element === 12)?.titre_element,
      'Élément #12 mis à jour vite'
    );
    assert.equal(replayedDoc!.elements.some((e) => e.id_element === 45), false);
    assert.deepEqual(replayedDoc!.deletedElementIds, [45]);
    assert.deepEqual(replayedDoc!.parametres.intra_day_order_map, {
      '2026-11-15::7': 0,
      '2026-11-15::1': 1,
    });

    // Consolidation explicite (`compactPendingFastOps`) : fusionne dans `agenda_grand_45.json` et supprime `agenda_grand_45.ops.json`
    const compactedCount = await engineWriter.compactPendingFastOps();
    assert.equal(compactedCount, 1);
    assert.equal(engineWriter.hasPendingFastOps('grand_45'), false);
    assert.equal(
      fsa.rootFiles.has(opsJsonFile),
      false,
      'Le fichier secondaire .ops.json doit être supprimé dès que l’agenda principal est consolidé'
    );

    const consolidatedDiskDoc = JSON.parse(fsa.readRootUtf8(baseJsonFile)!) as AgendaFileDocument;
    verifyPayloadSha256IfPresent(consolidatedDiskDoc, baseJsonFile);
    assert.equal(consolidatedDiskDoc.revision, 4);
    assert.equal(consolidatedDiskDoc.elements.length, 44);
    assert.equal(consolidatedDiskDoc.elements.find((e) => e.id_element === 7)?.statut, 'Fait');

    engineWriter.dispose();
    engineAfterCrash.dispose();
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Google Drive OAuth2 (Option A) : paramètres de reconnexion express en 1 clic sans sélection forcée de compte', () => {
  assert.deepEqual(buildGoogleWorkspacePopupCustomParameters(), {
    prompt: 'select_account',
  });
  assert.deepEqual(
    buildGoogleWorkspacePopupCustomParameters({ loginHintEmail: 'alice@gmail.com' }),
    {
      prompt: 'select_account',
      login_hint: 'alice@gmail.com',
    }
  );
  assert.deepEqual(
    buildGoogleWorkspacePopupCustomParameters({
      loginHintEmail: 'alice@gmail.com',
      isReconnect: true,
    }),
    {
      login_hint: 'alice@gmail.com',
    }
  );
  assert.deepEqual(
    buildGoogleWorkspacePopupCustomParameters({
      loginHintEmail: 'alice@gmail.com',
      isReconnect: true,
      forceAccountSelection: true,
    }),
    {
      prompt: 'select_account',
      login_hint: 'alice@gmail.com',
    }
  );

  const silentParams = buildGoogleDriveOAuthUrlParams({
    clientId: 'cid-test.apps.googleusercontent.com',
    redirectUri: 'https://app.local/',
    oauthState: 'gdrive_silent_abc',
    loginHintEmail: 'alice@gmail.com',
    mode: 'silent',
  });
  assert.equal(silentParams.get('prompt'), 'none');
  assert.equal(silentParams.get('login_hint'), 'alice@gmail.com');

  const reconnectParams = buildGoogleDriveOAuthUrlParams({
    clientId: 'cid-test.apps.googleusercontent.com',
    redirectUri: 'https://app.local/',
    oauthState: 'gdrive_rec_abc',
    loginHintEmail: 'alice@gmail.com',
    mode: 'reconnect',
  });
  assert.equal(reconnectParams.has('prompt'), false);
  assert.equal(reconnectParams.get('login_hint'), 'alice@gmail.com');

  const interactiveParams = buildGoogleDriveOAuthUrlParams({
    clientId: 'cid-test.apps.googleusercontent.com',
    redirectUri: 'https://app.local/',
    oauthState: 'gdrive_int_abc',
    loginHintEmail: 'alice@gmail.com',
    mode: 'interactive',
  });
  assert.equal(interactiveParams.get('prompt'), 'select_account');
});

test('Google Drive OAuth2 (Option A) : renouvellement silencieux pré-expiration (< 5 min), reprise transparente sur HTTP 401 et repli propre si cookies tiers bloqués', async () => {
  const prevFetch = globalThis.fetch;
  let currentValidToken = 'tok_initial_1h';
  const seenBearerTokens: string[] = [];
  const storedFiles = new Map<string, { id: string; content: string; modifiedTime: string }>();

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers || {});
    const authHeader = headers.get('Authorization') || '';
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    seenBearerTokens.push(bearer);

    if (bearer !== currentValidToken) {
      return new Response(
        JSON.stringify({
          error: { code: 401, message: 'Invalid Credentials' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/drive/v3/about')) {
      return new Response(
        JSON.stringify({
          user: {
            emailAddress: 'agenda.user@gmail.com',
            displayName: 'Agenda User',
            permissionId: 'perm_uid_42',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/upload/drive/v3/files')) {
      const rawBody = typeof init?.body === 'string' ? init.body : '';
      const jsonMatch = rawBody.match(/\{\s*"schemaVersion"[\s\S]*\}/);
      const content = jsonMatch ? jsonMatch[0] : rawBody;
      const nowIso = new Date().toISOString();
      storedFiles.set(AGENDA_INDEX_FILENAME, {
        id: 'file_idx_1',
        content,
        modifiedTime: nowIso,
      });
      return new Response(
        JSON.stringify({
          id: 'file_idx_1',
          name: AGENDA_INDEX_FILENAME,
          size: String(content.length),
          modifiedTime: nowIso,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/drive/v3/files')) {
      const decodedQ = decodeURIComponent(url);
      if (decodedQ.includes("mimeType = 'application/vnd.google-apps.folder'")) {
        return new Response(
          JSON.stringify({
            files: [{ id: 'root_folder_42', name: 'Mes-agendas_autonomes' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const idxEntry = storedFiles.get(AGENDA_INDEX_FILENAME);
      return new Response(
        JSON.stringify({
          files: idxEntry
            ? [
                {
                  id: idxEntry.id,
                  name: AGENDA_INDEX_FILENAME,
                  size: String(idxEntry.content.length),
                  modifiedTime: idxEntry.modifiedTime,
                },
              ]
            : [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  const engine = new StorageEngine();
  try {
    // 1. Connexion initiale avec un jeton arrivant à expiration dans 3 minutes (< fenêtre proactive de 5 min)
    await engine.connectGoogleDriveAccount({
      accessToken: 'tok_initial_1h',
      tokenExpiresAt: Date.now() + 3 * 60_000,
      rootFolderName: 'Mes-agendas_autonomes',
      persistence: { mode: 'quick' },
    });
    assert.equal(engine.getStatus().authRenewalRequired, false);

    // Cas 1A : Cookies tiers bloqués (refresh silencieux -> null), mais le jeton a encore 3 min de validité :
    // l'écriture doit continuer à réussir avec `tok_initial_1h` sans déclencher d'erreur prématurée !
    setSilentGoogleDriveRefreshOverrideForTests(async () => null);
    await engine.saveAgendasIndex({
      activeAgendaId: 'principal',
      agendas: [
        {
          agendaId: 'principal',
          nom: 'Agenda Principal',
          file: 'agenda_principal.json',
          revision: 1,
          lastModified: new Date().toISOString(),
        },
      ],
    });
    assert.equal(engine.getStatus().authRenewalRequired, false);

    // Cas 1B : Le renouvellement silencieux proactif réussit avant l'expiration (< 5 min)
    let silentCalls = 0;
    setSilentGoogleDriveRefreshOverrideForTests(async (params) => {
      silentCalls += 1;
      assert.equal(params.loginHintEmail, 'agenda.user@gmail.com');
      assert.equal(Boolean(params.clientId), true);
      currentValidToken = 'tok_silently_renewed_2h';
      return {
        accessToken: 'tok_silently_renewed_2h',
        expiresInSec: 3600,
        tokenExpiresAt: Date.now() + 3600_000,
      };
    });

    await engine.saveAgendasIndex({
      activeAgendaId: 'principal',
      agendas: [
        {
          agendaId: 'principal',
          nom: 'Agenda Principal Proactif',
          file: 'agenda_principal.json',
          revision: 2,
          lastModified: new Date().toISOString(),
        },
      ],
    });
    assert.equal(silentCalls, 1);
    assert.equal(engine.getStatus().authRenewalRequired, false);
    assert.equal(getGoogleWorkspaceAccessToken(), 'tok_silently_renewed_2h');
    const persistedEncrypted = await engine.gdriveSessions.loadEncryptedTokenForProfile('default');
    assert.equal(persistedEncrypted?.accessToken, 'tok_silently_renewed_2h');
    assert.equal(engine.vault.getUnlockedConfig()?.cloud?.accessToken, 'tok_silently_renewed_2h');

    // Cas 2 : Expiration inattendue côté serveur Google (HTTP 401 Invalid Credentials alors que tokenExpiresAt est futur)
    // -> renouvellement silencieux réactif + rejeu automatique transparent sans bandeau orange !
    currentValidToken = 'tok_recovered_on_401';
    setSilentGoogleDriveRefreshOverrideForTests(async () => ({
      accessToken: 'tok_recovered_on_401',
      expiresInSec: 3600,
      tokenExpiresAt: Date.now() + 3600_000,
    }));

    await engine.saveAgendasIndex({
      activeAgendaId: 'principal',
      agendas: [
        {
          agendaId: 'principal',
          nom: 'Agenda Après 401 Transparent',
          file: 'agenda_principal.json',
          revision: 3,
          lastModified: new Date().toISOString(),
        },
      ],
    });
    assert.equal(engine.getStatus().authRenewalRequired, false);
    assert.equal(engine.getStatus().pendingCount, 0);
    const persistedAfter401 = await engine.gdriveSessions.loadEncryptedTokenForProfile('default');
    assert.equal(persistedAfter401?.accessToken, 'tok_recovered_on_401');

    // Cas 3 : Jeton expiré côté Google ET cookies tiers bloqués (renouvellement silencieux -> null)
    // -> sauvegarde locale en file d'attente sans perte + signalement propre `authRenewalRequired`,
    // puis guérison automatique via `tryProactiveCloudTokenRenewal()` dès qu'une session Google redevient disponible.
    currentValidToken = 'tok_after_wakeup';
    setSilentGoogleDriveRefreshOverrideForTests(async () => null);

    await engine.saveAgendasIndex({
      activeAgendaId: 'principal',
      agendas: [
        {
          agendaId: 'principal',
          nom: 'Agenda Protégé Hors-Ligne',
          file: 'agenda_principal.json',
          revision: 4,
          lastModified: new Date().toISOString(),
        },
      ],
    });
    assert.equal(engine.getStatus().authRenewalRequired, true);
    assert.equal(engine.getStatus().pendingCount, 1);

    setSilentGoogleDriveRefreshOverrideForTests(async () => ({
      accessToken: 'tok_after_wakeup',
      expiresInSec: 3600,
      tokenExpiresAt: Date.now() + 3600_000,
    }));
    const healed = await engine.tryProactiveCloudTokenRenewal();
    assert.equal(healed, true);
    assert.equal(engine.getStatus().authRenewalRequired, false);
    assert.equal(engine.getStatus().pendingCount, 0);
  } finally {
    engine.dispose();
    globalThis.fetch = prevFetch;
    setSilentGoogleDriveRefreshOverrideForTests(null);
    clearCachedGoogleWorkspaceToken();
  }
});

// ============================================================================
// OPTION C CONSOLIDÉE — ZÉRO ÉCRITURE PASSIVE, PROTECTION POST-HORS-LIGNE,
// SAUVEGARDE `/backups/` & ARBITRAGE CIBLÉ / GROUPÉ (« APPLIQUER À TOUS »)
// ============================================================================

test('Option C consolidée (Scénario Smartphone hors-ligne toute la journée + ouverture PC le soir + reconnexion) : 0 écriture passive, 0 perte hors-ligne, fusion 3-voies récurrente et sauvegarde ZIP /backups/', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs as unknown as Storage;

  let isSmartphoneOffline = false;
  let arbitratorCalls = 0;

  try {
    OfflineDB.clearInMemoryCacheForReset();
    OfflineDB.setGranularConflictArbitrator(async (conflicts) => {
      arbitratorCalls++;
      const out: Record<string, SyncConflictResolutionChoice> = {};
      for (const c of conflicts) out[c.conflictId] = 'keep_both';
      return out;
    });
    await sharedStorageEngine.resetVault({ clearLocalMirror: true });

    const rawFolder = createInstrumentedEtape4FsaFolder();
    const baseGetFileHandle = rawFolder.dirHandle.getFileHandle.bind(rawFolder.dirHandle);
    const baseGetDirHandle = rawFolder.dirHandle.getDirectoryHandle.bind(rawFolder.dirHandle);
    const baseEntries = rawFolder.dirHandle.entries.bind(rawFolder.dirHandle);
    const wrapToggleableFileHandle = (fh: FsaFileHandle): FsaFileHandle => ({
      kind: 'file',
      name: fh.name,
      async getFile() {
        if (isSmartphoneOffline) {
          throw new Error('NetworkError: Smartphone hors connexion');
        }
        return fh.getFile();
      },
      async createWritable(opts) {
        if (isSmartphoneOffline) {
          throw new Error('NetworkError: Smartphone hors connexion');
        }
        return fh.createWritable(opts);
      },
    });
    const toggleableDirHandle: FsaDirectoryHandle = {
      ...rawFolder.dirHandle,
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        if (isSmartphoneOffline) {
          throw new Error('NetworkError: Smartphone hors connexion');
        }
        return wrapToggleableFileHandle(await baseGetFileHandle(name, opts));
      },
      async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
        if (isSmartphoneOffline) {
          throw new Error('NetworkError: Smartphone hors connexion');
        }
        return baseGetDirHandle(name, opts);
      },
      async *entries() {
        if (isSmartphoneOffline) {
          throw new Error('NetworkError: Smartphone hors connexion');
        }
        for await (const [k, fh] of baseEntries()) {
          if (fh.kind === 'file') {
            yield [k, wrapToggleableFileHandle(fh)] as [string, FsaFileHandle];
          } else {
            yield [k, fh];
          }
        }
      },
    };

    const sharedFsaAdapter = sharedStorageEngine.createCandidateFsaAdapter();
    await sharedFsaAdapter.setDirectoryHandle(toggleableDirHandle, true);
    await sharedStorageEngine.configureAdapter({ mode: 'fsa' }, undefined, sharedFsaAdapter);

    const morningElements: AgendaElement[] = [
      {
        id_element: 1,
        uid: 'el_matin_1',
        titre_element: 'Visite chantier matin',
        date_prevue: '2026-11-23',
        statut: 'À faire',
        priorite: 'Haute',
        updatedAt: '2026-11-23T07:30:00.000Z',
      } as unknown as AgendaElement,
      {
        id_element: 2,
        uid: 'el_rec_hebdo_2',
        titre_element: 'Point sécurité quotidien',
        date_prevue: '2026-11-23',
        recursif: true,
        periode: 'Quotidien',
        statut: 'À faire',
        priorite: 'Moyenne',
        recurrence_exceptions: [],
        updatedAt: '2026-11-23T07:30:00.000Z',
      } as unknown as AgendaElement,
      {
        id_element: 3,
        uid: 'el_obsolete_3',
        titre_element: 'Ancien brouillon à supprimer',
        date_prevue: '2026-11-23',
        statut: 'À faire',
        priorite: 'Basse',
        updatedAt: '2026-11-23T07:30:00.000Z',
      } as unknown as AgendaElement,
    ];

    const boot = await OfflineDB.initAndLoad({
      agendaId: 'journee_mobile',
      parametres: buildTestParametres('Agenda Terrain'),
      personnes: [{ id_personne: 1, type_acteur: 2, role: 'Responsable', prenom: 'Luc', nom: 'Martin' }],
      elements: morningElements,
    });
    await OfflineDB.flushPendingSaves();
    assert.equal(boot.activeAgenda.elements.length, 3);
    assert.equal(await OfflineDB.hasOfflineUnsyncedAgendas(), false);

    // 1. ZÉRO écriture passive à la simple consultation / pliage-dépliage (`markDirty: false` / `skipCloudSchedule: true`)
    const agendaFile = buildAgendaJsonFilename('journee_mobile');
    const docBeforePassive = JSON.parse(rawFolder.readRootUtf8(agendaFile)!) as AgendaFileDocument;
    const writesBeforePassive = rawFolder.metrics.rootWrites.get(agendaFile) ?? 0;

    await OfflineDB.saveActiveAgenda(
      'journee_mobile',
      {
        parametres: boot.activeAgenda.parametres,
        personnes: boot.activeAgenda.personnes,
        elements: boot.activeAgenda.elements,
        refTables: boot.activeAgenda.refTables,
      },
      { markDirty: false, immediate: true }
    );
    await OfflineDB.saveActiveAgenda(
      'journee_mobile',
      {
        parametres: boot.activeAgenda.parametres,
        personnes: boot.activeAgenda.personnes,
        elements: boot.activeAgenda.elements.map((e) => (e.id_element === 1 ? { ...e, isCollapsed: true } : e)),
        refTables: boot.activeAgenda.refTables,
      },
      { markDirty: false, skipCloudSchedule: true }
    );

    const docAfterPassive = JSON.parse(rawFolder.readRootUtf8(agendaFile)!) as AgendaFileDocument;
    assert.equal(
      rawFolder.metrics.rootWrites.get(agendaFile) ?? 0,
      writesBeforePassive,
      'Une ouverture ou un pliage/dépliage local ne doit déclencher AUCUNE réécriture du fichier distant'
    );
    assert.equal(docAfterPassive.revision, docBeforePassive.revision);
    assert.equal(docAfterPassive.lastModified, docBeforePassive.lastModified);

    // 2. Travail toute la journée hors connexion sur le smartphone
    isSmartphoneOffline = true;
    OfflineDB.recordDeletedElementIds('journee_mobile', [3]);
    const offlineSmartphoneElements: AgendaElement[] = [
      {
        ...morningElements[0]!,
        titre_element: 'Visite chantier finalisée hors-ligne sur smartphone',
        statut: 'Terminé',
        updatedAt: '2026-11-23T11:15:00.000Z',
      },
      {
        ...morningElements[1]!,
        recurrence_exceptions: [{ origin_date: '2026-11-23' }],
        updatedAt: '2026-11-23T12:00:00.000Z',
      },
      {
        id_element: 4,
        uid: 'el_mobile_created_4',
        titre_element: 'Relevé métrés ajouté hors-ligne',
        date_prevue: '2026-11-24',
        statut: 'À faire',
        priorite: 'Haute',
        updatedAt: '2026-11-23T15:40:00.000Z',
      } as AgendaElement,
    ];

    await OfflineDB.saveActiveAgenda(
      'journee_mobile',
      {
        parametres: boot.activeAgenda.parametres,
        personnes: boot.activeAgenda.personnes,
        elements: offlineSmartphoneElements,
        refTables: boot.activeAgenda.refTables,
      },
      { immediate: true, markDirty: true }
    );
    assert.equal(await OfflineDB.hasOfflineUnsyncedAgendas(), true, 'Le registre hors-ligne doit marquer l’agenda non synchronisé');

    // Fermeture / redémarrage de l'application sur le smartphone avant le retour du réseau
    OfflineDB.clearInMemoryCacheForReset({ keepWal: true });
    await OfflineDB.initAndLoad({
      agendaId: 'journee_mobile',
      parametres: boot.activeAgenda.parametres,
      personnes: boot.activeAgenda.personnes,
      elements: [],
    });
    assert.equal(
      await OfflineDB.hasOfflineUnsyncedAgendas(),
      true,
      'Le registre hors-ligne doit survivre à la fermeture et réouverture de l’application'
    );

    // 3. Le soir sur le PC : horodatage plus récent (+8h), coche du mardi sur l'élément récurrent #2 et ajout d'un élément #5,
    // tandis que #1 et #3 sur le PC sont restés dans leur état non modifié du matin !
    rawFolder.advanceClock(28_800_000);
    const pcEveningDoc = attachPayloadSha256({
      ...docBeforePassive,
      revision: docBeforePassive.revision + 2,
      lastModified: '2026-11-23T20:00:00.000Z',
      lastUpdatedBy: 'pc_bureau_soir',
      elements: [
        morningElements[0]!,
        {
          ...morningElements[1]!,
          recurrence_exceptions: [{ origin_date: '2026-11-24' }],
          updatedAt: '2026-11-23T20:00:00.000Z',
        },
        morningElements[2]!,
        {
          id_element: 5,
          uid: 'el_pc_evening_5',
          titre_element: 'Note préparatoire ajoutée sur PC le soir',
          date_prevue: '2026-11-25',
          statut: 'À faire',
          priorite: 'Moyenne',
          updatedAt: '2026-11-23T20:00:00.000Z',
        } as AgendaElement,
      ],
    });
    rawFolder.writeRootUtf8(agendaFile, JSON.stringify(pcEveningDoc, null, 2));

    // 4. Le smartphone retrouve Internet et déclenche un rechargement/reconnexion complet (`reloadFromStorageEngine`)
    isSmartphoneOffline = false;
    const reconnected = await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: true });
    const finalElements = reconnected.activeAgenda!.elements;

    assert.equal(arbitratorCalls, 0, 'Aucune modale de conflit ne doit s’ouvrir en l’absence de contradiction réelle');
    assert.equal(
      finalElements.find((e) => e.uid === 'el_matin_1')?.titre_element,
      'Visite chantier finalisée hors-ligne sur smartphone',
      'La modification hors-ligne du matin ne doit JAMAIS être écrasée par la version plus récente non modifiée du PC'
    );
    assert.equal(
      finalElements.some((e) => e.uid === 'el_obsolete_3'),
      false,
      'L’élément supprimé hors-ligne sur le smartphone ne doit pas ressusciter'
    );
    assert.equal(
      finalElements.some((e) => e.uid === 'el_mobile_created_4'),
      true,
      'L’élément créé hors-ligne sur le smartphone doit être conservé'
    );
    assert.equal(
      finalElements.some((e) => e.uid === 'el_pc_evening_5'),
      true,
      'L’élément créé sur le PC le soir doit également être fusionné'
    );
    const mergedRecurring = finalElements.find((e) => e.uid === 'el_rec_hebdo_2');
    assert.deepEqual(
      (mergedRecurring?.recurrence_exceptions || []).map((ex) => ex.origin_date).sort(),
      ['2026-11-23', '2026-11-24'],
      'Les occurrences cochées à deux dates différentes (lundi sur smartphone, mardi sur PC) doivent fusionner automatiquement'
    );

    const backups = await sharedStorageEngine.listBackupZips();
    assert.ok(
      backups.length >= 1,
      'Une archive .zip de sécurité doit être créée automatiquement dans /backups/ avant fusion post-hors-ligne'
    );
    assert.equal(
      await OfflineDB.hasOfflineUnsyncedAgendas(),
      false,
      'Une fois la synchronisation distante réussie, le registre hors-ligne est proprement acquitté'
    );
  } finally {
    OfflineDB.setGranularConflictArbitrator(null);
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Option C consolidée : Sauvetage des acteurs/catégories utilisés hors-ligne & Arbitrage groupé (« Appliquer à tous ») des vraies contradictions', () => {
  const baseRefs = createDefaultReferenceTables();
  baseRefs.categories.push({ id: 'cat_terrain', nom: 'Terrain', couleur: '#0ea5e9', ordre: 99 });
  const remoteRefsWithoutCat = createDefaultReferenceTables();
  const baseParam = buildTestParametres('Arbitrage Groupé');
  const baseActor: Personne = { id_personne: 7, uid: 'pers_7', type_acteur: 2, role: 'Expert', prenom: 'Claire', nom: 'Moreau' };

  const baseSnap = {
    parametres: baseParam,
    personnes: [baseActor],
    refTables: baseRefs,
    elements: [
      { id_element: 10, uid: 'el_both_10', titre_element: 'Budget annuel', date_prevue: '2026-12-01', statut: 'À faire', priorite: 'Haute' } as AgendaElement,
      { id_element: 20, uid: 'el_del_mod_20', titre_element: 'Audit fournisseur', date_prevue: '2026-12-02', statut: 'À faire', priorite: 'Moyenne' } as AgendaElement,
      { id_element: 30, uid: 'el_parent_30', titre_element: 'Lot Gros Œuvre', date_prevue: '2026-12-03', statut: 'À faire', priorite: 'Haute' } as AgendaElement,
      { id_element: 31, uid: 'el_child_31', parentId: 30, titre_element: 'Coulage dalle', date_prevue: '2026-12-04', statut: 'À faire', priorite: 'Haute' } as AgendaElement,
    ],
  };

  const localSnap = {
    parametres: baseParam,
    personnes: [baseActor],
    refTables: baseRefs,
    elements: [
      { ...baseSnap.elements[0]!, titre_element: 'Budget annuel (révisé mobile)', notes: 'Chiffrage terrain', updatedAt: '2026-12-01T10:00:00.000Z' },
      { ...baseSnap.elements[1]!, titre_element: 'Audit fournisseur complété hors-ligne', statut: 'Terminé', updatedAt: '2026-12-01T11:00:00.000Z' },
      baseSnap.elements[2]!,
      { ...baseSnap.elements[3]!, titre_element: 'Coulage dalle terminé hors-ligne', statut: 'Terminé', updatedAt: '2026-12-01T12:00:00.000Z' },
      {
        id_element: 40,
        uid: 'el_offline_ref_40',
        titre_element: 'Inspection créée hors-ligne avec Claire & catégorie Terrain',
        date_prevue: '2026-12-05',
        id_responsable: 7,
        categorieIds: ['cat_terrain'],
        statut: 'À faire',
        priorite: 'Haute',
        updatedAt: '2026-12-01T14:00:00.000Z',
      } as unknown as AgendaElement,
    ],
  };

  // Sur l'autre appareil : #10 modifié différemment, #20 supprimé, #30 (parent) + #31 supprimés, et acteur #7 + cat_terrain supprimés
  const remoteSnap = {
    parametres: baseParam,
    personnes: [],
    deletedPersonIds: [7],
    refTables: remoteRefsWithoutCat,
    deletedElementIds: [20, 30, 31],
    elements: [
      { ...baseSnap.elements[0]!, titre_element: 'Budget annuel (validé direction PC)', notes: 'Plafond voté', updatedAt: '2026-12-01T18:00:00.000Z' },
    ],
  };

  // 1. Fusion 3-voies : l'acteur #7 et la catégorie `cat_terrain` utilisés hors-ligne par #40 sont sauvés automatiquement !
  const merged = mergeAgendaStateForRemoteSync(localSnap, remoteSnap, true, {
    baseSnapshot: baseSnap,
  });
  assert.equal(merged.merged.personnes.some((p) => p.id_personne === 7), true, 'L’acteur utilisé hors-ligne est restauré');
  assert.equal(
    merged.merged.refTables!.categories.some((c) => c.id === 'cat_terrain'),
    true,
    'La catégorie utilisée hors-ligne est restaurée'
  );

  // 2. Détection des 3 vraies contradictions uniquement (#40 créé hors-ligne ne génère aucun conflit !)
  const conflicts: GranularSyncConflictItem[] = detectGranularSyncConflicts({
    agendaId: 'chantier',
    agendaName: 'Chantier',
    local: localSnap,
    remote: remoteSnap,
    baseSnapshot: baseSnap,
    remoteDeletedElementIds: [20, 30, 31],
  });
  const kinds = conflicts.map((c) => c.kind).sort();
  assert.deepEqual(kinds, [
    'both_modified_element',
    'parent_deleted_child_modified_element',
    'remote_deleted_local_modified_element',
  ]);

  // 3. Application groupée d'un même choix (« Appliquer ce même choix à tous les cas restants » = keep_both)
  const batchKeepBothDecisions: Record<string, SyncConflictResolutionChoice> = {};
  for (const c of conflicts) batchKeepBothDecisions[c.conflictId] = 'keep_both';

  const resolvedKeepBoth = applyGranularConflictDecisions({
    mergedSnapshot: merged.merged,
    conflicts,
    decisions: batchKeepBothDecisions,
  });
  const resolvedTitles = resolvedKeepBoth.resolved.elements.map((e) => e.titre_element);
  assert.ok(resolvedTitles.includes('Budget annuel (validé direction PC)'));
  assert.ok(resolvedTitles.includes('Budget annuel (révisé mobile) (copie locale)'));
  assert.ok(resolvedTitles.includes('Audit fournisseur complété hors-ligne'));
  assert.ok(resolvedTitles.includes('Lot Gros Œuvre'), 'Le parent supprimé à distance est restauré pour accueillir le sous-élément modifié');
  assert.ok(resolvedTitles.includes('Coulage dalle terminé hors-ligne'));

  // Et vérification rapide de la fusion d'exceptions récurrentes sur LA MÊME date mais avec report contradictoire -> conflit signalé
  const sameDateClash = mergeRecurrenceExceptions3Way(
    [],
    [{ origin_date: '2026-12-10', target_date: '2026-12-11', moved_element_id: 101 }],
    [{ origin_date: '2026-12-10', target_date: '2026-12-14', moved_element_id: 202 }]
  );
  assert.equal(sameDateClash.hasSameOccurrenceConflict, true);
});





