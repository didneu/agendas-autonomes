import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MemoryLocalStorage,
  buildTestParametres,
  collectNonTestSrcFiles,
} from './testHelpers.ts';
import {
  DEFAULT_INITIAL_AGENDA_ID,
  DEFAULT_INITIAL_AGENDA_NAME,
  DEFAULT_MAX_SERVER_BACKUPS,
  LS_FSA_PATH_HINT_KEY,
  buildTimestampedBackupArchiveFilename,
  buildTimestampedReadableExportFilename,
  normalizeBackupZipArchiveFilename,
  normalizeMaxServerBackups,
  createDefaultReferenceTables,
  mergeAgendaStateForRemoteSync,
  readFsaFullPathHint,
  writeFsaFullPathHint,
  type AgendaElement,
} from '../logic';
import { ZipLocalSync } from '../zipLocalSync';
import {
  AGENDA_INDEX_FILENAME,
  CloudRestStorageAdapter,
  DEFAULT_CLOUD_ROOT_FOLDER,
  DEFAULT_PERSONAL_GDRIVE_FOLDER,
  FsaStorageAdapter,
  LEGACY_CLOUD_ROOT_FOLDER,
  LOCAL_WRITE_FOCUS_COOLDOWN_MS,
  SCOPES,
  STORAGE_SCHEMA_VERSION,
  StorageEngine,
  StorageEngineError,
  buildAgendaJsonFilename,
  getGoogleWorkspaceAccessToken,
  readSafCompatibleBytes,
  readSafCompatibleText,
  sanitizeAndParseStorageJson,
  setGoogleWorkspaceSignInOverrideForTests,
  signInWithGoogleWorkspacePopup,
  writeSafCompatibleCsvFile,
  type AgendaFileDocument,
  type FsaDirectoryHandle,
  type FsaFileHandle,
} from '../storageEngine';
import {
  BackupZipManager,
  importManualJsonFilesToStorage,
} from '../autonomousEngines';
import { StorageModeController } from '../storageModeController';
import { storageEngine as sharedStorageEngine } from '../standaloneCore';
import OfflineDB, { AUTO_SYNC_DEBOUNCE_MS, isVirginInitialDefaultAgenda } from '../offlineStorage';
import {
  formatHeaderAuthTooltip,
  resolveStorageLocationDetails,
  updateHeaderSyncBadge,
} from '../pwaManager';
import { handleHeaderSyncBadgeClick } from '../ui/modals/storageVaultAndConflictModals';


test('Étape 3 — Parametres.max_server_backups normalizes bounds and defaults to 10', () => {
  assert.equal(DEFAULT_MAX_SERVER_BACKUPS, 10);
  assert.equal(normalizeMaxServerBackups(undefined), 10);
  assert.equal(normalizeMaxServerBackups('25'), 25);
  assert.equal(normalizeMaxServerBackups(0), 10);
  assert.equal(normalizeMaxServerBackups(1), 1);
  assert.equal(normalizeMaxServerBackups(999), 500);
});

test('Rebranding Mes Agendas Autonomes — CloudRestStorageAdapter creates /MesAgendasAutonomes/ by default and detects legacy /MesAgendas/ when present', async () => {
  assert.equal(DEFAULT_CLOUD_ROOT_FOLDER, 'MesAgendasAutonomes');
  assert.equal(LEGACY_CLOUD_ROOT_FOLDER, 'MesAgendas');

  const prevFetch = globalThis.fetch;
  try {
    // 1. Google Drive : compte vierge -> crée /MesAgendasAutonomes/
    const createdFoldersGDrive: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST' && url.includes('/drive/v3/files')) {
        const parsed = JSON.parse(String(init.body || '{}')) as { name: string };
        createdFoldersGDrive.push(parsed.name);
        return new Response(JSON.stringify({ id: `folder_${parsed.name}` }), { status: 200 });
      }
      return new Response(JSON.stringify({ files: [] }), { status: 200 });
    }) as typeof fetch;

    const freshGDrive = new CloudRestStorageAdapter({
      provider: 'gdrive',
      accessToken: 'tok_fresh',
    });
    assert.equal(await freshGDrive.isReady(), true);
    assert.equal(freshGDrive.getResolvedRootFolderName(), 'MesAgendasAutonomes');
    assert.deepEqual(createdFoldersGDrive, ['MesAgendasAutonomes']);

    // 2. Google Drive : ancien dossier /MesAgendas/ déjà présent -> réutilisé automatiquement
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = decodeURIComponent(String(input));
      if (!init?.method || init.method === 'GET') {
        if (url.includes("name = 'MesAgendas'")) {
          return new Response(
            JSON.stringify({ files: [{ id: 'legacy_folder_id', name: 'MesAgendas' }] }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }
      throw new Error('Must not create a new folder when legacy /MesAgendas/ exists');
    }) as typeof fetch;

    const legacyGDrive = new CloudRestStorageAdapter({
      provider: 'gdrive',
      accessToken: 'tok_legacy',
    });
    assert.equal(await legacyGDrive.isReady(), true);
    assert.equal(legacyGDrive.getResolvedRootFolderName(), 'MesAgendas');

    // 3. OneDrive : ancien dossier /MesAgendas/ déjà présent -> réutilisé automatiquement
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!init?.method || init.method === 'GET') {
        if (url.includes('/root:/MesAgendasAutonomes?')) {
          return new Response(JSON.stringify({ error: { code: 'itemNotFound' } }), { status: 404 });
        }
        if (url.includes('/root:/MesAgendas?')) {
          return new Response(JSON.stringify({ id: 'od_legacy', name: 'MesAgendas', folder: {} }), {
            status: 200,
          });
        }
      }
      return new Response(JSON.stringify({ id: 'ok' }), { status: 200 });
    }) as typeof fetch;

    const legacyOneDrive = new CloudRestStorageAdapter({
      provider: 'gdrive',
      accessToken: 'tok_od_legacy',
    });
    // Restore OneDrive check as originally written
    void legacyOneDrive;
    const realLegacyOneDrive = new CloudRestStorageAdapter({
      provider: 'onedrive',
      accessToken: 'tok_od_legacy',
    });
    assert.equal(await realLegacyOneDrive.isReady(), true);
    assert.equal(realLegacyOneDrive.getResolvedRootFolderName(), 'MesAgendas');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('Smartphone Android SAF + Google Drive + PIN : 0-byte files, duplicate handles, auto-rebuild index, and read-only orphan cleanup never throw Unexpected end of JSON input', async () => {
  // 1. sanitizeAndParseStorageJson handles empty, BOM, NUL padding, and truncated JSON cleanly
  assert.deepEqual(sanitizeAndParseStorageJson('', 'index_agendas.json'), { empty: true });
  assert.deepEqual(sanitizeAndParseStorageJson('\uFEFF\u0000   \n\t\u0000', 'index_agendas.json'), { empty: true });
  const bomParsed = sanitizeAndParseStorageJson<{ ok: boolean }>('\uFEFF{"ok":true}\u0000\u0000', 'agenda_test.json');
  assert.equal(bomParsed.empty, false);
  if (!bomParsed.empty) {
    assert.equal(bomParsed.data.ok, true);
  }
  await assert.rejects(
    async () => {
      sanitizeAndParseStorageJson('{"schemaVersion":"1.7', 'index_agendas.json');
    },
    (err: unknown) =>
      err instanceof StorageEngineError &&
      err.code === 'CORRUPT_JSON_FILE' &&
      !err.message.includes('Unexpected end of JSON input')
  );

  // Helper pour simuler un dossier Android SAF / Google Drive en mémoire
  function createMockSafDirectory(options: {
    name: string;
    initialFiles?: Array<{ name: string; content: string; mtimeMs?: number; hydrateOnSecondRead?: boolean }>;
    blockWritesWithReadOnly?: boolean;
  }) {
    const entriesList: Array<{ name: string; content: string; mtimeMs: number; reads: number; hydrateContent?: string }> =
      (options.initialFiles ?? []).map((f) => ({
        name: f.name,
        content: f.hydrateOnSecondRead ? '' : f.content,
        hydrateContent: f.hydrateOnSecondRead ? f.content : undefined,
        mtimeMs: f.mtimeMs ?? Date.now(),
        reads: 0,
      }));

    const makeFileHandle = (rec: (typeof entriesList)[number]): FsaFileHandle => ({
      kind: 'file',
      name: rec.name,
      async getFile() {
        rec.reads += 1;
        if (rec.reads >= 2 && rec.hydrateContent !== undefined) {
          rec.content = rec.hydrateContent;
        }
        return new File([rec.content], rec.name, {
          type: 'application/json',
          lastModified: rec.mtimeMs,
        });
      },
      async createWritable() {
        if (options.blockWritesWithReadOnly) {
          const domErr = new Error('Cannot write to a read-only file.');
          domErr.name = 'NoModificationAllowedError';
          throw domErr;
        }
        let buffer = '';
        return {
          async write(chunk) {
            buffer += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk as ArrayBuffer);
          },
          async close() {
            rec.content = buffer;
            rec.mtimeMs = Date.now();
          },
        };
      },
    });

    const dirHandle: FsaDirectoryHandle = {
      kind: 'directory',
      name: options.name,
      async queryPermission() {
        return 'granted';
      },
      async requestPermission() {
        return 'granted';
      },
      async getFileHandle(fileName: string, opts?: { create?: boolean }) {
        // Comme Android SAF, getFileHandle renvoie la première entrée correspondante (qui peut être un fichier 0 octet !)
        const existing = entriesList.find((e) => e.name === fileName);
        if (existing) return makeFileHandle(existing);
        if (opts?.create) {
          const created = { name: fileName, content: '', mtimeMs: Date.now(), reads: 0 };
          entriesList.push(created);
          return makeFileHandle(created);
        }
        const notFound = new Error(`File not found: ${fileName}`);
        notFound.name = 'NotFoundError';
        throw notFound;
      },
      async getDirectoryHandle() {
        const notFound = new Error('Subdir not found');
        notFound.name = 'NotFoundError';
        throw notFound;
      },
      async removeEntry(fileName: string) {
        const idx = entriesList.findIndex((e) => e.name === fileName);
        if (idx >= 0) entriesList.splice(idx, 1);
      },
      async *entries() {
        for (const item of [...entriesList]) {
          yield [item.name, makeFileHandle(item)] as [string, FsaFileHandle];
        }
      },
    };

    return { dirHandle, entriesList };
  }

  // 2. Cas Google Drive SAF avec doublon : un `index_agendas.json` de 0 octet + le vrai `index_agendas.json` synchronisé + hydratation différée
  const validAgendaPayload = JSON.stringify({
    schemaVersion: STORAGE_SCHEMA_VERSION,
    agendaId: 'famille',
    nom: 'Famille Drive',
    revision: 4,
    lastModified: '2026-11-21T08:00:00.000Z',
    parametres: buildTestParametres('Famille Drive'),
    personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: 'Responsable' }],
    elements: [
      {
        id_element: 10,
        titre_element: 'Rendez-vous pédiatre',
        date_prevue: '2026-11-22',
        priorite: 'Importante',
        statut: 'Active',
        periode: 'Unique',
        id_responsable: 1,
      },
    ],
  });

  const validIndexPayload = JSON.stringify({
    schemaVersion: STORAGE_SCHEMA_VERSION,
    revision: 3,
    lastModified: '2026-11-21T08:00:00.000Z',
    activeAgendaId: 'famille',
    agendas: [
      {
        agendaId: 'famille',
        nom: 'Famille Drive',
        file: 'agenda_famille.json',
        revision: 4,
        lastModified: '2026-11-21T08:00:00.000Z',
        elementCount: 1,
      },
    ],
  });

  const dupMock = createMockSafDirectory({
    name: 'MonGoogleDrive',
    initialFiles: [
      { name: AGENDA_INDEX_FILENAME, content: '' }, // 0-byte orphan hit first by getFileHandle()!
      { name: AGENDA_INDEX_FILENAME, content: validIndexPayload }, // Real synced file in Google Drive!
      { name: 'agenda_famille.json', content: validAgendaPayload, hydrateOnSecondRead: true },
    ],
  });

  const engineDup = new StorageEngine();
  const fsaDup = engineDup.createCandidateFsaAdapter();
  await fsaDup.setDirectoryHandle(dupMock.dirHandle);
  await engineDup.configureAdapter({ mode: 'fsa' }, undefined, fsaDup);

  const loadedIdx = await engineDup.loadAgendasIndex();
  assert.ok(loadedIdx);
  assert.equal(loadedIdx?.activeAgendaId, 'famille');
  const loadedFamille = await engineDup.loadAgenda('famille');
  assert.equal(loadedFamille?.elements.length, 1);
  assert.equal(loadedFamille?.elements[0].titre_element, 'Rendez-vous pédiatre');

  // 3. Cas où `index_agendas.json` est un unique fichier de 0 octet (ou tronqué) mais `agenda_famille.json` existe :
  //    rebuildIndexFromDiscoveredAgendas reconstruit automatiquement l'index sans perdre aucun agenda !
  const orphanIndexMock = createMockSafDirectory({
    name: 'DriveSansIndexValide',
    initialFiles: [
      { name: AGENDA_INDEX_FILENAME, content: '' },
      { name: 'agenda_famille.json', content: validAgendaPayload },
    ],
  });
  const engineRebuild = new StorageEngine();
  const fsaRebuild = engineRebuild.createCandidateFsaAdapter();
  await fsaRebuild.setDirectoryHandle(orphanIndexMock.dirHandle);
  await engineRebuild.configureAdapter({ mode: 'fsa' }, undefined, fsaRebuild);

  assert.equal(await engineRebuild.loadAgendasIndex(), null);
  const rebuiltIdx = await engineRebuild.rebuildIndexFromDiscoveredAgendas();
  assert.ok(rebuiltIdx);
  assert.equal(rebuiltIdx?.agendas.length, 1);
  assert.equal(rebuiltIdx?.agendas[0].agendaId, 'famille');

  // 4. Cas dossier virtuel Google Drive Android en lecture seule (createWritable -> NoModificationAllowedError) :
  //    aucun fichier orphelin 0 octet ne doit subsister et le message d'erreur français explique clairement la marche à suivre.
  const readOnlyEmptyMock = createMockSafDirectory({
    name: 'Mon Drive (Virtuel)',
    initialFiles: [],
    blockWritesWithReadOnly: true,
  });
  const engineRo = new StorageEngine();
  const fsaRo = engineRo.createCandidateFsaAdapter();
  await fsaRo.setDirectoryHandle(readOnlyEmptyMock.dirHandle);
  await assert.rejects(
    async () => fsaRo.writeJson(AGENDA_INDEX_FILENAME, { revision: 1 }),
    (err: unknown) =>
      err instanceof StorageEngineError &&
      err.code === 'FSA_WRITE_NOT_SUPPORTED' &&
      err.message.includes('Écriture directe refusée')
  );
  assert.equal(
    readOnlyEmptyMock.entriesList.length,
    0,
    'Zero-byte orphan file created by getFileHandle({create:true}) must be cleaned up when createWritable fails'
  );
});

test('Smartphone FSA « Enregistrer & Activer » : préservation du dirHandle autorisé, résilience IndexedDB tx.onabort et PIN de session déverrouillé', async () => {
  const memLs = new MemoryLocalStorage();
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevIndexedDB = (globalThis as { indexedDB?: unknown }).indexedDB;
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

    // 1. Simule un IndexedDB mobile Android dont les transactions readwrite sur CryptoKey / FsaDirectoryHandle
    //    avortent de manière asynchrone (`tx.onabort` sans jamais déclencher `req.onsuccess` ni `req.onerror`).
    let txAbortCount = 0;
    const abortingMobileIdb = {
      open(dbName: string) {
        const openReq: Record<string, unknown> = {};
        setTimeout(() => {
          const isLegacyDb = String(dbName || '').includes('v1632') || String(dbName || '').includes('MesAgendasDB');
          const fakeDb = {
            objectStoreNames: {
              contains: (s: string) => (!isLegacyDb ? true : s === '__none__'),
            },
            createObjectStore: () => ({}),
            close: () => {},
            transaction(_storeName: string | string[], mode: string) {
              const txObj: {
                onabort?: (() => void) | null;
                onerror?: (() => void) | null;
                oncomplete?: (() => void) | null;
                objectStore: () => unknown;
              } = {
                onabort: null,
                onerror: null,
                oncomplete: null,
                objectStore() {
                  return {
                    get() {
                      const r: { onsuccess?: (() => void) | null; onerror?: (() => void) | null; result?: unknown } = {};
                      setTimeout(() => {
                        r.result = undefined;
                        r.onsuccess?.();
                        txObj.oncomplete?.();
                      }, 2);
                      return r;
                    },
                    getAll() {
                      const r: { onsuccess?: (() => void) | null; onerror?: (() => void) | null; result?: unknown } = {};
                      setTimeout(() => {
                        r.result = [];
                        r.onsuccess?.();
                        txObj.oncomplete?.();
                      }, 2);
                      return r;
                    },
                    put() {
                      const r: { onsuccess?: (() => void) | null; onerror?: (() => void) | null } = {};
                      // Avortement asynchrone typique Android SAF / CryptoKey : seul tx.onabort se déclenche !
                      setTimeout(() => {
                        txAbortCount += 1;
                        txObj.onabort?.();
                      }, 4);
                      return r;
                    },
                    delete() {
                      const r: { onsuccess?: (() => void) | null; onerror?: (() => void) | null } = {};
                      setTimeout(() => {
                        r.onsuccess?.();
                        if (mode !== 'readonly') txObj.oncomplete?.();
                      }, 2);
                      return r;
                    },
                    clear() {
                      const r: { onsuccess?: (() => void) | null; onerror?: (() => void) | null } = {};
                      setTimeout(() => {
                        r.onsuccess?.();
                        if (mode !== 'readonly') txObj.oncomplete?.();
                      }, 2);
                      return r;
                    },
                  };
                },
              };
              return txObj;
            },
          };
          openReq.result = fakeDb;
          (openReq.onsuccess as (() => void) | undefined)?.();
        }, 2);
        return openReq;
      },
    };

    // 2. Simule un dossier Android SAF choisi via `showDirectoryPicker` :
    //    après les opérations async (PBKDF2), `queryPermission` renvoie 'prompt' et `requestPermission` lève SecurityError !
    const filesMap = new Map<string, string>();
    let requestPermissionCalls = 0;
    const makeAndroidFileHandle = (filename: string): FsaFileHandle => ({
      kind: 'file',
      name: filename,
      async getFile() {
        const content = filesMap.get(filename) ?? '';
        const bytes = new TextEncoder().encode(content);
        return {
          name: filename,
          size: bytes.byteLength,
          lastModified: Date.now(),
          async text() {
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
          async write(chunk: string | BufferSource | Blob) {
            if (typeof chunk === 'string') buf += chunk;
            else if (chunk instanceof Uint8Array) buf += new TextDecoder().decode(chunk);
          },
          async close() {
            filesMap.set(filename, buf);
          },
          async abort() {},
        };
      },
    });

    const androidSafDirHandle: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'Documents_Smartphone',
      async queryPermission() {
        return 'prompt';
      },
      async requestPermission() {
        requestPermissionCalls += 1;
        const secErr = new Error('User activation is required to request permissions.');
        (secErr as { name: string }).name = 'SecurityError';
        throw secErr;
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        if (!filesMap.has(name)) {
          if (!opts?.create) {
            const err = new Error(`NotFoundError: ${name}`);
            (err as { name: string }).name = 'NotFoundError';
            throw err;
          }
          filesMap.set(name, '');
        }
        return makeAndroidFileHandle(name);
      },
      async getDirectoryHandle(sub: string) {
        return { ...androidSafDirHandle, name: sub };
      },
      async removeEntry(name: string) {
        filesMap.delete(name);
      },
      async *entries() {
        for (const k of Array.from(filesMap.keys())) {
          yield [k, makeAndroidFileHandle(k)] as [string, FsaFileHandle];
        }
      },
    };

    try {
      (globalThis as { indexedDB?: unknown }).indexedDB = abortingMobileIdb;
      (globalThis as { window?: unknown }).window = {
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent() {
          return true;
        },
        async showDirectoryPicker() {
          return androidSafDirHandle;
        },
      };

      await OfflineDB.initAndLoad({
        parametres: buildTestParametres('Travail'),
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Mobile', nom: 'User', role: 'Admin' }],
        elements: [
          {
            id_element: 1,
            selection: false,
            titre_element: 'Élément créé sur smartphone',
            date_prevue: '2026-11-21',
            priorite: 'Urgente',
            statut: 'Active',
            recursif: false,
            duree_prevue: 0,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
        refTables: createDefaultReferenceTables(),
      });

      // Étape A : L'utilisateur choisit le dossier et accorde lecture/écriture (« 📁 Choisir un dossier... »)
      const picked = await StorageModeController.pickFsaDirectory({ mode: 'quick' });
      assert.equal(picked.directoryName, 'Documents_Smartphone');
      assert.equal(sharedStorageEngine.getActiveAdapter().mode, 'fsa');
      assert.equal(StorageModeController.getLinkedFsaDirectoryName(), 'Documents_Smartphone');
      assert.equal(requestPermissionCalls, 0, 'Session-authorized handle from showDirectoryPicker must not re-trigger requestPermission');

      // Étape B : L'utilisateur clique ensuite sur « 💾 Enregistrer & Activer » dans la modale Stockage & Hébergement !
      // Ne doit ni bloquer sur tx.onabort IndexedDB, ni perdre dirHandle, ni appeler requestPermission après PBKDF2.
      const activated = await Promise.race([
        StorageModeController.configureMode({ mode: 'fsa' }, { mode: 'quick' }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('HANG_DETECTED_ON_CONFIGURE_MODE')), 2500)
        ),
      ]);
      assert.equal(activated.activeAgendaId, 'travail');
      assert.equal(sharedStorageEngine.getActiveAdapter().mode, 'fsa');
      assert.equal(StorageModeController.getLinkedFsaDirectoryName(), 'Documents_Smartphone');
      assert.equal(requestPermissionCalls, 0, 'configureMode must reuse the live authorized FsaStorageAdapter without losing permission');
      assert.ok(filesMap.has('index_agendas.json'), 'index_agendas.json must be written to smartphone folder');
      assert.ok(filesMap.has('agenda_travail.json'), 'agenda_travail.json must be written to smartphone folder');

      // Étape C : Coffre-fort PIN déverrouillé en début de session → clic sur « Enregistrer & Activer » avec champ PIN laissé vide
      await StorageModeController.configureMode({ mode: 'fsa' }, { mode: 'pin', masterPin: '4826' });
      assert.equal(StorageModeController.hasUnlockedSessionPin(), true);
      const reSavedWithoutRetypingPin = await StorageModeController.configureMode(
        { mode: 'fsa' },
        { mode: 'pin', masterPin: '' }
      );
      assert.equal(reSavedWithoutRetypingPin.activeAgendaId, 'travail');
      assert.equal(sharedStorageEngine.vault.getStateSummary().persistenceMode, 'pin');

      // Étape D : Instance fraîche `StorageEngine` créée pendant qu'`abortingMobileIdb` est actif :
      //           `putFsaHandle` + `putCryptoKey` déclenchent `tx.onabort` mais ne suspendent jamais la promesse !
      const freshMobileEngine = new StorageEngine();
      const freshFsa = freshMobileEngine.createCandidateFsaAdapter();
      await freshFsa.pickDirectory();
      await freshMobileEngine.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, freshFsa);
      await freshMobileEngine.configureAdapter({ mode: 'fsa' }, { mode: 'quick' });
      assert.ok(txAbortCount >= 2, 'abortingMobileIdb must have triggered real tx.onabort events without hanging');
      assert.equal(freshMobileEngine.getActiveAdapter(), freshFsa, 'configureAdapter must preserve the live FsaStorageAdapter instance');
      freshMobileEngine.dispose();

      await StorageModeController.resetVault();
      assert.equal(StorageModeController.hasUnlockedSessionPin(), false);
    } finally {
      if (prevLs === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as { localStorage?: Storage }).localStorage = prevLs;
      }
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
      if (prevIndexedDB === undefined) {
        delete (globalThis as { indexedDB?: unknown }).indexedDB;
      } else {
        (globalThis as { indexedDB?: unknown }).indexedDB = prevIndexedDB;
      }
    }
});

test('Quasi-immediate Smartphone activation (< 150 ms) and Google Drive 2-device sync with 1-request idle polling & cached PATCH', async () => {
  const memLs = new MemoryLocalStorage();
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevFetch = globalThis.fetch;
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    // 1. Vérifier que le clic sur « Enregistrer & Activer » après « Choisir un dossier » sur smartphone
    //    ne recalcule pas PBKDF2 inutilement, ne relit pas le dossier en boucle et s'exécute en < 100 ms.
    let entriesScanCount = 0;
    const fastSafFiles = new Map<string, { content: string; mtimeMs: number }>();
    const makeSafHandle = (name: string): FsaFileHandle => ({
      kind: 'file',
      name,
      async getFile() {
        const rec = fastSafFiles.get(name) ?? { content: '', mtimeMs: Date.now() };
        const bytes = new TextEncoder().encode(rec.content);
        return new File([new Blob([bytes])], name, {
          type: 'application/json',
          lastModified: rec.mtimeMs,
        });
      },
      async createWritable() {
        let buf = '';
        return {
          async write(c) {
            buf += typeof c === 'string' ? c : new TextDecoder().decode(c as Uint8Array);
          },
          async close() {
            fastSafFiles.set(name, { content: buf, mtimeMs: Date.now() });
          },
        };
      },
    });
    const fastSafDir: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'Smartphone_Fast_Dir',
      async queryPermission() {
        return 'granted';
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        if (!fastSafFiles.has(name)) {
          if (!opts?.create) {
            const e = new Error('NotFoundError');
            (e as { name: string }).name = 'NotFoundError';
            throw e;
          }
          fastSafFiles.set(name, { content: '', mtimeMs: Date.now() });
        }
        return makeSafHandle(name);
      },
      async getDirectoryHandle(sub: string) {
        return { ...fastSafDir, name: sub };
      },
      async removeEntry(name: string) {
        fastSafFiles.delete(name);
      },
      async *entries() {
        entriesScanCount++;
        for (const k of fastSafFiles.keys()) {
          yield [k, makeSafHandle(k)] as [string, FsaFileHandle];
        }
      },
    };

    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
      async showDirectoryPicker() {
        return fastSafDir;
      },
    };

    const tPickStart = performance.now();
    await StorageModeController.pickFsaDirectory({ mode: 'pin', masterPin: '7391' });
    const pickElapsedMs = performance.now() - tPickStart;
    const scansAfterPick = entriesScanCount;

    const tActivateStart = performance.now();
    await StorageModeController.configureMode({ mode: 'fsa' }, { mode: 'pin', masterPin: '7391' });
    const activateElapsedMs = performance.now() - tActivateStart;

    assert.ok(
      pickElapsedMs < 400,
      `pickFsaDirectory with PIN should be fast (got ${pickElapsedMs.toFixed(1)} ms)`
    );
    assert.ok(
      activateElapsedMs < 40,
      `configureMode ('Enregistrer & Activer') right after pickFsaDirectory must be near-instantaneous < 40 ms (got ${activateElapsedMs.toFixed(1)} ms)`
    );
    assert.equal(
      entriesScanCount,
      scansAfterPick,
      'configureMode right after pickFsaDirectory must not re-scan the Android SAF directory'
    );

    // 2. Simuler un Google Drive REST v3 partagé entre le PC (OfflineDB) et un Smartphone distant :
    //    - Le polling toutes les 3 s (`pullAndMergeFromRemoteStorage`) quand rien n'a changé ne doit faire
    //      qu'UNE SEULE requête légère de liste de métadonnées et ZÉRO téléchargement `?alt=media`.
    //    - Dès que le Smartphone met à jour `agenda_travail.json` sur Google Drive, le prochain poll
    //      récupère uniquement le fichier modifié et met à jour le PC quasi immédiatement.
    interface MockGDriveEntry {
      id: string;
      name: string;
      parentId: string;
      mimeType: string;
      content: string;
      modifiedTime: string;
    }
    const driveStore = new Map<string, MockGDriveEntry>();
    driveStore.set('root_mes_agendas', {
      id: 'root_mes_agendas',
      name: 'MesAgendasAutonomes',
      parentId: 'root',
      mimeType: 'application/vnd.google-apps.folder',
      content: '',
      modifiedTime: '2026-11-21T10:00:00.000Z',
    });

    let mediaDownloadCount = 0;
    let metadataRequestCount = 0;
    let patchRequestCount = 0;
    let driveClockCounter = 1;
    const nextIso = () => `2026-11-21T10:00:${String(driveClockCounter++).padStart(2, '0')}.000Z`;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const rawUrl = String(input);
      const method = (init?.method || 'GET').toUpperCase();

      // Téléchargement de contenu (?alt=media)
      if (method === 'GET' && rawUrl.includes('alt=media')) {
        mediaDownloadCount++;
        const m = /\/drive\/v3\/files\/([^?]+)/.exec(rawUrl);
        const fileId = m ? decodeURIComponent(m[1]) : '';
        const item = driveStore.get(fileId);
        if (!item) return new Response('Not Found', { status: 404 });
        return new Response(item.content, { status: 200 });
      }

      // Recherche / liste de métadonnées Google Drive
      if (method === 'GET' && rawUrl.includes('/drive/v3/files')) {
        metadataRequestCount++;
        const u = new URL(rawUrl);
        const q = u.searchParams.get('q') || '';
        const nameMatch = /name = '([^']+)'/.exec(q);
        const parentMatch = /'([^']+)' in parents/.exec(q);
        const isFolderQuery = q.includes("mimeType = 'application/vnd.google-apps.folder'");
        const wantedName = nameMatch ? nameMatch[1] : null;
        const wantedParent = parentMatch ? parentMatch[1] : null;

        const matches = Array.from(driveStore.values())
          .filter((entry) => {
            if (wantedParent && entry.parentId !== wantedParent) return false;
            if (isFolderQuery && entry.mimeType !== 'application/vnd.google-apps.folder') return false;
            if (wantedName && entry.name !== wantedName) return false;
            return true;
          })
          .sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))
          .map((e) => ({
            id: e.id,
            name: e.name,
            size: String(new TextEncoder().encode(e.content).byteLength),
            modifiedTime: e.modifiedTime,
          }));

        return new Response(JSON.stringify({ files: matches }), { status: 200 });
      }

      // Mise à jour PATCH d'un fichier existant par son ID
      if (method === 'PATCH' && rawUrl.includes('/upload/drive/v3/files/')) {
        patchRequestCount++;
        const m = /\/upload\/drive\/v3\/files\/([^?]+)/.exec(rawUrl);
        const fileId = m ? decodeURIComponent(m[1]) : '';
        const existing = driveStore.get(fileId);
        if (!existing) return new Response('Not Found', { status: 404 });
        const bodyBytes = new Uint8Array(init?.body as ArrayBuffer);
        existing.content = new TextDecoder().decode(bodyBytes);
        existing.modifiedTime = nextIso();
        return new Response(
          JSON.stringify({
            id: existing.id,
            name: existing.name,
            size: String(bodyBytes.byteLength),
            modifiedTime: existing.modifiedTime,
          }),
          { status: 200 }
        );
      }

      // Création multipart POST
      if (method === 'POST' && rawUrl.includes('/upload/drive/v3/files')) {
        const rawBody = new TextDecoder().decode(new Uint8Array(init?.body as ArrayBuffer));
        const parts = rawBody.split(/\r\n--[^\r\n]+/);
        const metaJsonMatch = /\{[^\r\n]+\}/.exec(parts[0] || rawBody);
        const meta = metaJsonMatch
          ? (JSON.parse(metaJsonMatch[0]) as { name: string; parents?: string[] })
          : { name: 'unknown.json', parents: ['root_mes_agendas'] };
        const jsonStart = rawBody.indexOf('\r\n\r\n', rawBody.indexOf('application/json', 40));
        const contentPart = rawBody
          .slice(jsonStart >= 0 ? jsonStart + 4 : 0)
          .replace(/\r\n--[^\r\n]+--\s*$/, '');
        const newId = `gdrive_${driveStore.size + 1}_${meta.name}`;
        const modIso = nextIso();
        driveStore.set(newId, {
          id: newId,
          name: meta.name,
          parentId: meta.parents?.[0] || 'root_mes_agendas',
          mimeType: 'application/json',
          content: contentPart,
          modifiedTime: modIso,
        });
        return new Response(
          JSON.stringify({
            id: newId,
            name: meta.name,
            size: String(new TextEncoder().encode(contentPart).byteLength),
            modifiedTime: modIso,
          }),
          { status: 200 }
        );
      }

      return new Response(JSON.stringify({ files: [] }), { status: 200 });
    }) as typeof fetch;

    await StorageModeController.configureMode(
      { mode: 'cloud', cloud: { provider: 'gdrive', accessToken: 'tok_sync_fast' } },
      { mode: 'quick' }
    );
    assert.ok(
      Array.from(driveStore.values()).some((f) => f.name === 'agenda_travail.json'),
      'Initial agenda_travail.json must be pushed to Google Drive'
    );

    // A. Poll à vide (rien n'a changé sur l'autre appareil) -> 1 requête métadonnées, 0 téléchargement ?alt=media !
    mediaDownloadCount = 0;
    metadataRequestCount = 0;
    const idlePoll = await OfflineDB.pullAndMergeFromRemoteStorage();
    assert.equal(idlePoll.updated, false);
    assert.equal(mediaDownloadCount, 0, 'Idle 3-second poll must download 0 JSON bodies when nothing changed');
    assert.equal(metadataRequestCount, 1, 'Idle 3-second poll must execute only 1 single metadata list request');

    // B. Sauvegarde locale d'un nouvel élément sur PC -> utilise directement PATCH sur l'ID mis en cache !
    patchRequestCount = 0;
    mediaDownloadCount = 0;
    const activeBefore = OfflineDB.getAgenda(OfflineDB.getActiveAgendaId())!;
    await OfflineDB.saveActiveAgenda(
      activeBefore.agendaId,
      {
        parametres: activeBefore.parametres,
        personnes: activeBefore.personnes,
        elements: [
          ...activeBefore.elements,
          {
            id_element: 42,
            selection: false,
            titre_element: 'Ajout rapide PC',
            date_prevue: '2026-11-22',
            priorite: 'Importante',
            statut: 'Active',
            recursif: false,
            duree_prevue: 0,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
        refTables: activeBefore.refTables,
      },
      { markDirty: true, immediate: true }
    );
    await OfflineDB.flushPendingSaves();
    assert.equal(
      mediaDownloadCount,
      0,
      'Saving when remote mtime has not changed must skip redundant pre-write JSON body downloads'
    );
    assert.equal(patchRequestCount, 2, 'Agenda + index must be PATCHed directly by cached Google Drive file IDs');

    // C. Le Smartphone écrit maintenant un nouvel élément #77 directement dans Google Drive :
    const gdriveAgendaEntry = Array.from(driveStore.values()).find((f) => f.name === 'agenda_travail.json')!;
    const parsedRemoteAgenda = JSON.parse(gdriveAgendaEntry.content) as {
      revision: number;
      lastModified: string;
      elements: AgendaElement[];
    };
    parsedRemoteAgenda.revision += 1;
    parsedRemoteAgenda.lastModified = nextIso();
    parsedRemoteAgenda.elements.push({
      id_element: 77,
      selection: false,
      titre_element: 'Synchronisé quasi immédiatement depuis Smartphone',
      date_prevue: '2026-11-23',
      priorite: 'Urgente',
      statut: 'Active',
      recursif: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
    });
    gdriveAgendaEntry.content = JSON.stringify(parsedRemoteAgenda, null, 2);
    gdriveAgendaEntry.modifiedTime = parsedRemoteAgenda.lastModified;

    // Le PC détecte immédiatement la nouvelle modifiedTime de `agenda_travail.json` (même si `index_agendas.json` n'a pas encore bougé !)
    mediaDownloadCount = 0;
    metadataRequestCount = 0;
    const fastPull = await OfflineDB.pullAndMergeFromRemoteStorage();
    assert.equal(fastPull.updated, true);
    assert.deepEqual(fastPull.updatedAgendaIds, ['travail']);
    assert.equal(metadataRequestCount, 1, 'Change detection + file ID lookup takes 1 metadata request');
    assert.equal(mediaDownloadCount, 1, 'Only the 1 modified agenda_travail.json is downloaded (index_agendas.json skipped)');
    assert.equal(
      OfflineDB.getAgenda('travail')?.elements.some(
        (e) => e.titre_element === 'Synchronisé quasi immédiatement depuis Smartphone'
      ),
      true
    );

    await StorageModeController.resetVault();
  } finally {
    globalThis.fetch = prevFetch;
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('Phase 01 & 02 — Démarrage vierge prêt à l’emploi sans agenda d’exemple, autoConnectAndSync immédiat et repli authRenewalRequired sans perte', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevSs = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  const prevFetch = globalThis.fetch;
  const memLs = new MemoryLocalStorage();
  const memSs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;
  (globalThis as { sessionStorage?: Storage }).sessionStorage = memSs;

  try {
    await StorageModeController.resetVault();

    // Nettoyer tout agenda résiduel sur sharedStorageEngine
    const prevIdx = await sharedStorageEngine.loadAgendasIndex().catch(() => null);
    if (prevIdx?.agendas) {
      for (const a of prevIdx.agendas) {
        await sharedStorageEngine.deleteAgenda(a.agendaId).catch(() => false);
      }
    }
    const discovered = await sharedStorageEngine.rebuildIndexFromDiscoveredAgendas().catch(() => null);
    if (discovered?.agendas) {
      for (const a of discovered.agendas) {
        await sharedStorageEngine.deleteAgenda(a.agendaId).catch(() => false);
      }
    }
    await sharedStorageEngine.saveAgendasIndex({ activeAgendaId: 'travail', agendas: [] });

    // 1. Démarrage sans aucun agenda existant -> état vierge immédiat 'Travail' (0 élément), persisté directement
    const boot = await OfflineDB.initAndLoad({
      agendaId: 'travail',
      parametres: buildTestParametres('Travail'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: 'Responsable' }],
      elements: [],
      refTables: createDefaultReferenceTables(),
    });
    assert.equal(boot.activeAgenda.agendaId, 'travail');
    assert.equal(boot.activeAgenda.nom, 'Travail');
    assert.equal(boot.activeAgenda.elements.length, 0);

    const savedIdx = await sharedStorageEngine.loadAgendasIndex();
    assert.equal(savedIdx?.agendas.length, 1);
    assert.equal(savedIdx?.agendas[0]?.agendaId, 'travail');

    // Suppression du dernier agenda : vide proprement l'agenda sans reproposer d'agenda d'exemple
    await OfflineDB.saveActiveAgenda(
      'travail',
      {
        parametres: boot.activeAgenda.parametres,
        personnes: boot.activeAgenda.personnes,
        elements: [
          {
            id_element: 1,
            selection: false,
            titre_element: 'Élément test temporaire',
            date_prevue: '2026-11-21',
            priorite: 'Normale',
            statut: 'Active',
            recursif: false,
            duree_prevue: 0,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
        refTables: boot.activeAgenda.refTables,
      },
      { immediate: true }
    );
    const delRes = await OfflineDB.deleteAgenda('travail');
    assert.equal(delRes.wasLast, true);
    assert.equal(delRes.switchedTo?.agendaId, 'travail');
    assert.equal(delRes.switchedTo?.elements.length, 0);

    // 2. autoConnectAndSync() en Mode 2 ('quick') se connecte et synchronise dès le chargement sans clic utilisateur
    const remoteFiles = new Map<string, string>();
    let rejectWith401 = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (rejectWith401) {
        return new Response(
          JSON.stringify({ ok: false, error: 'INVALID_BEARER_TOKEN', message: 'Jeton expiré' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const urlObj = new URL(String(input));
      let bodyJson: Record<string, unknown> = {};
      if (init?.body && typeof init.body === 'string') {
        try {
          bodyJson = JSON.parse(init.body) as Record<string, unknown>;
        } catch {
          bodyJson = {};
        }
      }
      const action = String(bodyJson.action || urlObj.searchParams.get('action') || '');
      const file = String(bodyJson.file || urlObj.searchParams.get('file') || '');
      if (action === 'ping') {
        return new Response(JSON.stringify({ ok: true, version: '1.7.1.7' }), { status: 200 });
      }
      if (action === 'stat') {
        const exists = remoteFiles.has(file);
        const content = remoteFiles.get(file) || '';
        return new Response(
          JSON.stringify({
            ok: true,
            file,
            exists,
            size: content.length,
            mtimeMs: exists ? 1763730000000 : null,
            mtimeIso: exists ? '2026-11-21T13:00:00.000Z' : null,
          }),
          { status: 200 }
        );
      }
      if (action === 'read') {
        if (!remoteFiles.has(file)) {
          return new Response(JSON.stringify({ ok: false, exists: false, error: 'FILE_NOT_FOUND' }), {
            status: 404,
          });
        }
        const raw = remoteFiles.get(file)!;
        return new Response(
          JSON.stringify({
            ok: true,
            file,
            exists: true,
            size: raw.length,
            mtimeMs: 1763730000000,
            mtimeIso: '2026-11-21T13:00:00.000Z',
            data: JSON.parse(raw),
          }),
          { status: 200 }
        );
      }
      if (action === 'write') {
        const serialized = JSON.stringify(bodyJson.data ?? {});
        remoteFiles.set(file, serialized);
        return new Response(
          JSON.stringify({
            ok: true,
            file,
            exists: true,
            size: serialized.length,
            mtimeMs: 1763730005000,
            mtimeIso: '2026-11-21T13:00:05.000Z',
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: true, backups: [] }), { status: 200 });
    }) as typeof fetch;

    await StorageModeController.configureMode(
      {
        mode: 'php',
        php: {
          bridgeUrl: 'https://synchro.exemple.fr/storage_bridge.php',
          bearerToken: 'valid-token-v1715',
        },
      },
      { mode: 'quick' }
    );
    assert.equal(sharedStorageEngine.getStatus().badgeColor, 'green');
    assert.ok(remoteFiles.has(AGENDA_INDEX_FILENAME));

    // Simule l'ajout distant d'un élément depuis un autre appareil avant le rafraîchissement
    const remoteTravail = JSON.parse(remoteFiles.get('agenda_travail.json')!);
    remoteTravail.revision = (remoteTravail.revision || 1) + 1;
    remoteTravail.lastModified = '2026-11-21T13:10:00.000Z';
    remoteTravail.elements = [
      {
        id_element: 42,
        selection: false,
        titre_element: 'Synchronisé automatiquement au démarrage',
        date_prevue: '2026-11-22',
        priorite: 'Urgente',
        statut: 'Active',
        periode: 'Unique',
        recursif: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
      },
    ];
    remoteFiles.set('agenda_travail.json', JSON.stringify(remoteTravail));

    const autoSyncOk = await StorageModeController.autoConnectAndSync();
    assert.equal(autoSyncOk.connected, true);
    assert.equal(autoSyncOk.badgeColor, 'green');
    assert.equal(autoSyncOk.authRenewalRequired, false);
    assert.equal(OfflineDB.getAgenda('travail')?.elements.length, 1);
    assert.equal(
      OfflineDB.getAgenda('travail')?.elements[0]?.titre_element,
      'Synchronisé automatiquement au démarrage'
    );

    // 3. Expiration du jeton (HTTP 401) au redémarrage sur smartphone : bascule propre sur le cache local
    //    avec authRenewalRequired = true, sans erreur bloquante ni perte des données locales !
    rejectWith401 = true;
    await sharedStorageEngine.loadAgendasIndex();
    const expiredStatus = sharedStorageEngine.getStatus();
    assert.equal(expiredStatus.authRenewalRequired, true);
    assert.equal(expiredStatus.usingOfflineFallback, true);
    assert.equal(expiredStatus.lastError, null);
    assert.equal(expiredStatus.badgeColor, 'orange');
    assert.equal(OfflineDB.getAgenda('travail')?.elements.length, 1);

    // Dès rétablissement du jeton valide : repasse au vert immédiatement
    rejectWith401 = false;
    const restoredSync = await StorageModeController.autoConnectAndSync();
    await sharedStorageEngine.loadAgendasIndex();
    assert.equal(restoredSync.locked, false);
    assert.equal(sharedStorageEngine.getStatus().authRenewalRequired, false);
    assert.equal(sharedStorageEngine.getStatus().badgeColor, 'green');
  } finally {
    globalThis.fetch = prevFetch;
    await StorageModeController.resetVault().catch(() => {});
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

test('v1.7.1.7 — FsaStorageAdapter : mutex local par fichier (writeLock), fermeture writable garantie en finally, 5 re-tentatives (200ms) sur JSON vide/tronqué et dossier vierge initialisé', async () => {
  const diskFiles = new Map<string, { content: string; mtimeMs: number }>();
  let clockMs = 1_766_000_000_000;
  let activeConcurrentOpsOnIndex = 0;
  let maxObservedConcurrentOpsOnIndex = 0;
  let closeCalledAfterWriteThrow = false;
  let shouldThrowOnceOnWrite = false;
  let transientCorruptReadsRemaining = 0;

  const makeHandle = (fname: string): FsaFileHandle => ({
    kind: 'file',
    name: fname,
    async getFile() {
      if (fname === AGENDA_INDEX_FILENAME) {
        activeConcurrentOpsOnIndex++;
        maxObservedConcurrentOpsOnIndex = Math.max(maxObservedConcurrentOpsOnIndex, activeConcurrentOpsOnIndex);
      }
      try {
        await new Promise((r) => setTimeout(r, 5));
        if (fname === AGENDA_INDEX_FILENAME && transientCorruptReadsRemaining > 0) {
          transientCorruptReadsRemaining--;
          // Alterne 0 octet et JSON tronqué comme pendant une synchro Google Drive Desktop en cours
          const partial = transientCorruptReadsRemaining % 2 === 0 ? '' : '{"schemaVersion":"1.7.1.7","agendas":[';
          const bytes = new TextEncoder().encode(partial);
          return {
            name: fname,
            size: bytes.byteLength,
            lastModified: clockMs,
            async text() {
              return partial;
            },
            async arrayBuffer() {
              return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
            },
          } as unknown as File;
        }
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
      } finally {
        if (fname === AGENDA_INDEX_FILENAME) {
          activeConcurrentOpsOnIndex--;
        }
      }
    },
    async createWritable() {
      let buf = '';
      if (fname === AGENDA_INDEX_FILENAME) {
        activeConcurrentOpsOnIndex++;
        maxObservedConcurrentOpsOnIndex = Math.max(maxObservedConcurrentOpsOnIndex, activeConcurrentOpsOnIndex);
      }
      return {
        async write(chunk: string | Blob | BufferSource) {
          await new Promise((r) => setTimeout(r, 8));
          if (shouldThrowOnceOnWrite) {
            shouldThrowOnceOnWrite = false;
            throw new Error('Disk full simulated during write');
          }
          if (typeof chunk === 'string') buf += chunk;
          else if (ArrayBuffer.isView(chunk)) buf += new TextDecoder().decode(chunk);
          else if (chunk instanceof ArrayBuffer) buf += new TextDecoder().decode(new Uint8Array(chunk));
        },
        async close() {
          if (fname === 'agenda_fail_close.json') {
            closeCalledAfterWriteThrow = true;
          }
          if (fname === AGENDA_INDEX_FILENAME) {
            activeConcurrentOpsOnIndex--;
          }
          if (buf.length > 0) {
            clockMs += 100;
            diskFiles.set(fname, { content: buf, mtimeMs: clockMs });
          }
        },
      };
    },
  });

  const dirHandle: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'SharedFolder_MultiPC',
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
      return { ...dirHandle, name: sub };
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

  // 1. Dossier vierge : loadAgendasIndex initialise automatiquement un index_agendas.json valide sur disque
  const engine = new StorageEngine({ fsaReadRetryCount: 5, fsaReadRetryDelayMs: 200 });
  const adapter = engine.createCandidateFsaAdapter();
  await adapter.setDirectoryHandle(dirHandle, true);
  await engine.configureAdapter({ mode: 'fsa' }, undefined, adapter);
  const blankIndex = await engine.loadAgendasIndex();
  assert.ok(blankIndex, 'Un dossier vierge doit initialiser proprement un index_agendas.json valide');
  assert.deepEqual(blankIndex?.agendas, []);
  assert.ok(diskFiles.has(AGENDA_INDEX_FILENAME));
  const diskIndexParsed = JSON.parse(diskFiles.get(AGENDA_INDEX_FILENAME)!.content);
  assert.equal(diskIndexParsed.schemaVersion, '1.7.1.7');
  assert.equal(typeof diskIndexParsed.lastUpdatedBy, 'string');
  assert.ok(diskIndexParsed.lastUpdatedBy.startsWith('inst_'));

  // 2. Mutex local (writeLock) : 6 lectures/écritures simultanées sur index_agendas.json sont strictement sérialisées (concurrence max = 1)
  maxObservedConcurrentOpsOnIndex = 0;
  await Promise.all([
    adapter.writeJson(AGENDA_INDEX_FILENAME, { schemaVersion: '1.7.1.7', revision: 2, lastModified: '2026-11-21T16:00:00.000Z', activeAgendaId: 'a', agendas: [] }),
    adapter.readJson(AGENDA_INDEX_FILENAME),
    adapter.writeJson(AGENDA_INDEX_FILENAME, { schemaVersion: '1.7.1.7', revision: 3, lastModified: '2026-11-21T16:00:01.000Z', activeAgendaId: 'b', agendas: [] }),
    adapter.readJson(AGENDA_INDEX_FILENAME),
    adapter.writeJson(AGENDA_INDEX_FILENAME, { schemaVersion: '1.7.1.7', revision: 4, lastModified: '2026-11-21T16:00:02.000Z', activeAgendaId: 'c', agendas: [] }),
    adapter.readJson(AGENDA_INDEX_FILENAME),
  ]);
  assert.equal(maxObservedConcurrentOpsOnIndex, 1, 'Le verrou mutex par fichier doit sérialiser toutes les lectures/écritures concurrentes');

  // 3. Fermeture garantie du flux writable dans finally même si write() lève une exception
  shouldThrowOnceOnWrite = true;
  closeCalledAfterWriteThrow = false;
  await assert.rejects(
    () => adapter.writeJson('agenda_fail_close.json', { test: 1 }),
    /Disk full simulated/
  );
  assert.equal(closeCalledAfterWriteThrow, true, 'writable.close() doit toujours être appelé dans le bloc finally');

  // 4. Lecture tolérante aux verrous externes : 3 lectures transitoires à 0 octet / JSON tronqué réussissent grâce aux re-tentatives (5 x 200ms)
  transientCorruptReadsRemaining = 3;
  const recovered = await adapter.readJson<{ activeAgendaId: string }>(AGENDA_INDEX_FILENAME);
  assert.ok(recovered, 'La lecture doit réussir après la fin du verrou externe transitoire');
  assert.equal(recovered?.data.activeAgendaId, 'c');
  assert.equal(transientCorruptReadsRemaining, 0);
});

test('v1.7.1.7 — Performances fsa : Debounce <= 300ms, Delta Sync (0 réécriture inutile de index_agendas.json), parallélisation Promise.all (< 200ms) et surveillance passive au focus', async () => {
  assert.ok(AUTO_SYNC_DEBOUNCE_MS <= 300, `Expected AUTO_SYNC_DEBOUNCE_MS <= 300ms, got ${AUTO_SYNC_DEBOUNCE_MS}ms`);

  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevWin = (globalThis as { window?: unknown }).window;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  const diskFiles = new Map<string, { content: string; mtimeMs: number }>();
  const writeCountByFile = new Map<string, number>();
  let clockMs = 1_766_200_000_000;
  const simulatedIoLatencyMs = 25;

  const makeHandle = (fname: string): FsaFileHandle => ({
    kind: 'file',
    name: fname,
    async getFile() {
      await new Promise((r) => setTimeout(r, simulatedIoLatencyMs));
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
          await new Promise((r) => setTimeout(r, simulatedIoLatencyMs));
          if (typeof chunk === 'string') buf += chunk;
          else if (ArrayBuffer.isView(chunk)) buf += new TextDecoder().decode(chunk);
          else if (chunk instanceof ArrayBuffer) buf += new TextDecoder().decode(new Uint8Array(chunk));
        },
        async close() {
          clockMs += 500;
          diskFiles.set(fname, { content: buf, mtimeMs: clockMs });
          writeCountByFile.set(fname, (writeCountByFile.get(fname) || 0) + 1);
        },
      };
    },
  });

  const fastDir: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'FastLocalFSA',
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
      return { ...fastDir, name: sub };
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

  try {
    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
      async showDirectoryPicker() {
        return fastDir;
      },
    };

    await StorageModeController.resetVault();
    await StorageModeController.pickFsaDirectory({ mode: 'quick' });
    await StorageModeController.configureMode({ mode: 'fsa' }, { mode: 'quick' });

    const a1 = await OfflineDB.createAgenda('Agenda Alpha');
    const a2 = await OfflineDB.createAgenda('Agenda Beta');
    const a3 = await OfflineDB.createAgenda('Agenda Gamma');

    // Ajoute 1 élément initial dans Agenda Gamma (le compteur passe de 0 à 1 -> index_agendas.json est mis à jour une fois)
    await OfflineDB.saveActiveAgenda(
      a3.agendaId,
      {
        parametres: a3.parametres,
        personnes: a3.personnes,
        elements: [
          {
            id_element: 10,
            selection: false,
            titre_element: 'Élément initial',
            date_prevue: '2026-11-21',
            priorite: 'Normale',
            statut: 'Active',
            recursif: false,
            duree_prevue: 0,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
        refTables: a3.refTables,
      },
      { immediate: true }
    );

    // 1. Test Delta Sync : modifier le titre/notes/priorité d'un élément existant N'ÉCRIT QUE agenda_gamma.json (0 écriture sur index_agendas.json ni sur alpha/beta)
    writeCountByFile.clear();
    const currentGamma = OfflineDB.getAgenda(a3.agendaId)!;
    await OfflineDB.saveActiveAgenda(
      a3.agendaId,
      {
        parametres: { ...currentGamma.parametres, view_font_size: 15 },
        personnes: currentGamma.personnes,
        elements: [
          {
            ...currentGamma.elements[0],
            titre_element: 'Élément modifié rapidement (Delta Sync)',
            priorite: 'Haute',
          },
        ],
        refTables: currentGamma.refTables,
      },
      { immediate: true }
    );

    assert.equal(writeCountByFile.get(buildAgendaJsonFilename(a3.agendaId)), 1, 'Seul l’agenda modifié doit être écrit');
    assert.equal(writeCountByFile.get(AGENDA_INDEX_FILENAME) || 0, 0, 'index_agendas.json ne doit PAS être réécrit quand ni le nom ni le nombre d’éléments ni la liste des agendas n’ont changé');
    assert.equal(writeCountByFile.get(buildAgendaJsonFilename(a1.agendaId)) || 0, 0);
    assert.equal(writeCountByFile.get(buildAgendaJsonFilename(a2.agendaId)) || 0, 0);

    // 2. Parallélisation Promise.all : la synchronisation complète des 3 agendas prend < 200 ms malgré la latence I/O simulée
    const t0 = performance.now();
    await OfflineDB.pushAllLocalAgendasToActiveAdapter();
    const elapsedMs = performance.now() - t0;
    assert.ok(elapsedMs < 200, `Expected full parallel sync < 200ms, took ${elapsedMs.toFixed(1)}ms`);

    // 3. Surveillance passive au focus (`checkExternalUpdatesOnFocus`) : recharge silencieusement une modification externe si aucune sauvegarde locale n'est en attente
    const gammaFile = buildAgendaJsonFilename(a3.agendaId);
    const gammaOnDisk = JSON.parse(diskFiles.get(gammaFile)!.content);
    gammaOnDisk.revision += 1;
    gammaOnDisk.lastUpdatedBy = 'inst_autre_pc_focus';
    gammaOnDisk.lastModified = '2026-11-21T19:00:00.000Z';
    gammaOnDisk.elements[0].titre_element = 'Mis à jour par un autre PC pendant que l’onglet était en arrière-plan';
    clockMs += 5000;
    diskFiles.set(gammaFile, { content: JSON.stringify(gammaOnDisk, null, 2), mtimeMs: clockMs });

    assert.equal(OfflineDB.hasPendingSaves(), false);

    // Pendant les 1 500 ms qui suivent une écriture locale (lastLocalWriteTimestamp), la relecture focus est ignorée
    assert.equal(sharedStorageEngine.isWithinLocalWriteCooldown(LOCAL_WRITE_FOCUS_COOLDOWN_MS), true);
    const ignoredDuringCooldown = await OfflineDB.checkExternalUpdatesOnFocus();
    assert.equal(ignoredDuringCooldown.updated, false, 'La relecture focus doit être ignorée pendant la fenêtre de 1 500 ms post-écriture locale');

    // Passé le délai de 1 500 ms, la relecture focus charge normalement la mise à jour externe
    sharedStorageEngine.setLastLocalWriteTimestampForTest(Date.now() - (LOCAL_WRITE_FOCUS_COOLDOWN_MS + 100));
    const focusRes = await OfflineDB.checkExternalUpdatesOnFocus();
    assert.equal(focusRes.updated, true);
    assert.equal(
      OfflineDB.getAgenda(a3.agendaId)?.elements[0].titre_element,
      'Mis à jour par un autre PC pendant que l’onglet était en arrière-plan'
    );
  } finally {
    await StorageModeController.resetVault().catch(() => {});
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

test('v1.7.1.15 Phase 4 (Point 3.1a) : écritures atomiques FSA/PHP avec validation JSON avant/après et fermeture garantie writable.close() en finally', async () => {
  const rootDir = process.cwd();
  const phpSrc = fs.readFileSync(path.resolve(rootDir, 'public/storage_bridge.php'), 'utf8');

  // 1. Audit statique du pont PHP atomique (écriture temporaire verrouillée + flush + rename + relecture JSON post-écriture)
  assert.equal(phpSrc.includes("'version' => '1.8.0.8'"), true, 'storage_bridge.php expose la version 1.8.0.8');
  assert.equal(phpSrc.includes('@flock($fp, LOCK_EX)'), true, 'storage_bridge.php verrouille exclusivement le fichier temporaire');
  assert.equal(phpSrc.includes('@fflush($fp)'), true, 'storage_bridge.php vide les tampons avant fermeture/renommage');
  assert.equal(phpSrc.includes('@rename($tempPath, $targetPath)'), true, 'storage_bridge.php renomme atomiquement le fichier temporaire');
  assert.equal(
    phpSrc.includes('POST_WRITE_JSON_VERIFICATION_FAILED'),
    true,
    'storage_bridge.php valide le JSON relu sur disque après renommage atomique'
  );

  // 2. Audit dynamique FSA : fermeture garantie `writable.close()` en `finally` même sur erreur d'écriture,
  //    et rejet `CORRUPT_JSON_FILE` si le disque renvoie un fichier tronqué/vide après `close()`
  let closeCalls = 0;
  let abortCalls = 0;
  let mode: 'fail_write' | 'corrupt_after_close' | 'ok' = 'fail_write';
  let diskContent = '';

  const fsaTestDir: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'AtomicFsaDir',
    async queryPermission() {
      return 'granted';
    },
    async getFileHandle(name: string) {
      return {
        kind: 'file',
        name,
        async getFile() {
          const bytes = new TextEncoder().encode(diskContent);
          return {
            name,
            size: bytes.byteLength,
            lastModified: Date.now(),
            async text() {
              return diskContent;
            },
            async arrayBuffer() {
              return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
            },
          } as unknown as File;
        },
        async createWritable() {
          let pendingBuf = '';
          return {
            async write(chunk: string | Blob | BufferSource) {
              if (mode === 'fail_write') {
                throw new Error('DiskQuotaExceededDuringStream');
              }
              if (typeof chunk === 'string') pendingBuf += chunk;
            },
            async abort() {
              abortCalls++;
            },
            async close() {
              closeCalls++;
              if (mode === 'corrupt_after_close') {
                diskContent = '{"agendaId":"travail","broken":';
              } else if (mode === 'ok') {
                diskContent = pendingBuf;
              }
            },
          };
        },
      };
    },
    async getDirectoryHandle(sub: string) {
      return { ...fsaTestDir, name: sub };
    },
    async removeEntry() {
      diskContent = '';
    },
    async *entries() {},
  };

  const fsaEng = new StorageEngine({ defaultMode: 'fsa', fsaWriteRetryCount: 0 });
  const adapter = fsaEng.getActiveAdapter() as FsaStorageAdapter;
  await adapter.setDirectoryHandle(fsaTestDir, false);

  await assert.rejects(
    () => adapter.writeJson('agenda_travail.json', { agendaId: 'travail', nom: 'Travail', elements: [] }),
    /DiskQuotaExceededDuringStream/
  );
  assert.equal(abortCalls, 1, 'writable.abort() doit être appelé lors d’une erreur de flux');
  assert.equal(closeCalls, 1, 'writable.close() doit être garanti dans le bloc finally même après échec de write()');

  mode = 'corrupt_after_close';
  await assert.rejects(
    () => adapter.writeJson('agenda_travail.json', { agendaId: 'travail', nom: 'Travail', elements: [] }),
    (err: unknown) => err instanceof StorageEngineError && err.code === 'CORRUPT_JSON_FILE'
  );
  assert.equal(closeCalls, 2, 'writable.close() appelé avant la vérification JSON post-écriture');

  mode = 'ok';
  const statOk = await adapter.writeJson('agenda_travail.json', {
    agendaId: 'travail',
    nom: 'Travail',
    revision: 3,
    elements: [],
  });
  assert.equal(statOk.exists, true);
  assert.ok(statOk.size > 20, 'La taille vérifiée post-écriture doit refléter le fichier valide sur disque');
  fsaEng.dispose();
});

test('Phase 1 (n°11) : démarrage initial sur « Nouvel Agenda » (agenda_nouvel_agenda.json) sans altérer la catégorie métier « Travail », protection anti-écrasement à la liaison de dossier et suffixage sans perte si déjà alimenté', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevWin = (globalThis as { window?: unknown }).window;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs as unknown as Storage;

  const createInMemoryFsaDir = (
    dirName: string,
    initialFiles: Record<string, unknown>
  ): {
    handle: FsaDirectoryHandle;
    diskFiles: Map<string, { content: string; mtimeMs: number }>;
    writeCountByFile: Map<string, number>;
  } => {
    let clockMs = 1764000000000;
    const diskFiles = new Map<string, { content: string; mtimeMs: number }>();
    const writeCountByFile = new Map<string, number>();
    for (const [fname, payload] of Object.entries(initialFiles)) {
      diskFiles.set(fname, {
        content: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
        mtimeMs: clockMs,
      });
    }

    const makeFileHandle = (fname: string): FsaFileHandle => ({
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
            clockMs += 500;
            diskFiles.set(fname, { content: buf, mtimeMs: clockMs });
            writeCountByFile.set(fname, (writeCountByFile.get(fname) || 0) + 1);
          },
        };
      },
    });

    const handle: FsaDirectoryHandle = {
      kind: 'directory',
      name: dirName,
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
        return makeFileHandle(name);
      },
      async getDirectoryHandle(sub: string) {
        return { ...handle, name: sub };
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

    return { handle, diskFiles, writeCountByFile };
  };

  try {
    assert.equal(DEFAULT_INITIAL_AGENDA_NAME, 'Nouvel Agenda');
    assert.equal(DEFAULT_INITIAL_AGENDA_ID, 'nouvel_agenda');
    assert.equal(buildAgendaJsonFilename(DEFAULT_INITIAL_AGENDA_ID), 'agenda_nouvel_agenda.json');

    // La catégorie métier historique cat_travail reste intacte dans les tables de référence
    const defaultRefs = createDefaultReferenceTables();
    assert.equal(
      defaultRefs.categories.some((c) => c.id === 'cat_travail'),
      true,
      'La catégorie métier cat_travail doit rester intacte'
    );

    // 1. Premier démarrage à froid : création de « Nouvel Agenda » vierge
    await StorageModeController.resetVault({ clearLocalMirror: true });
    memLs.clear();

    const boot = await OfflineDB.initAndLoad({
      agendaId: DEFAULT_INITIAL_AGENDA_ID,
      parametres: buildTestParametres(DEFAULT_INITIAL_AGENDA_NAME),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: '' }],
      elements: [],
      refTables: createDefaultReferenceTables(),
    });

    assert.equal(boot.activeAgenda.agendaId, 'nouvel_agenda');
    assert.equal(boot.activeAgenda.nom, 'Nouvel Agenda');
    assert.equal(isVirginInitialDefaultAgenda(boot.activeAgenda), true);
    assert.equal(OfflineDB.hasOnlyVirginInitialDefaultAgenda(), true);

    // 2. Liaison ultérieure d'un dossier contenant déjà un agenda « Travail » :
    //    le « Nouvel Agenda » vierge initial ne doit ni écraser « Travail » ni polluer le dossier
    const existingTravailFolder = createInMemoryFsaDir('DossierTravailExistant', {
      [AGENDA_INDEX_FILENAME]: {
        schemaVersion: STORAGE_SCHEMA_VERSION,
        revision: 4,
        lastModified: '2026-11-26T10:00:00.000Z',
        activeAgendaId: 'travail',
        agendas: [
          {
            agendaId: 'travail',
            nom: 'Travail',
            filename: 'agenda_travail.json',
            elementCount: 1,
            updatedAt: '2026-11-26T10:00:00.000Z',
            revision: 4,
          },
        ],
      },
      'agenda_travail.json': {
        schemaVersion: STORAGE_SCHEMA_VERSION,
        agendaId: 'travail',
        nom: 'Travail',
        revision: 4,
        lastModified: '2026-11-26T10:00:00.000Z',
        parametres: buildTestParametres('Travail'),
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '' }],
        elements: [
          {
            id_element: 1,
            selection: false,
            titre_element: 'Élément existant dans Travail',
            date_prevue: '2026-11-27',
            priorite: 'Normale',
            statut: 'Active',
            periode: 'Unique',
            recursif: false,
            duree_prevue: 30,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
        refTables: createDefaultReferenceTables(),
      },
    });

    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
      async showDirectoryPicker() {
        return existingTravailFolder.handle;
      },
    };

    await StorageModeController.pickFsaDirectory({ mode: 'quick' });
    const agendasAfterTravailLink = OfflineDB.listAgendas();
    assert.deepEqual(
      agendasAfterTravailLink.map((a) => a.agendaId),
      ['travail'],
      'Seul l’agenda existant du dossier lié doit être chargé lorsqu’on part d’un Nouvel Agenda vierge'
    );
    assert.equal(OfflineDB.getActiveAgendaId(), 'travail');
    assert.equal(OfflineDB.getAgenda('travail')?.elements.length, 1);
    assert.equal(
      existingTravailFolder.diskFiles.has('agenda_nouvel_agenda.json'),
      false,
      'Un Nouvel Agenda initial vierge ne doit jamais être écrit dans un dossier contenant déjà des agendas'
    );

    // 3. Liaison d'un dossier contenant déjà « Nouvel Agenda » alors que l'utilisateur a DÉJÀ saisi un élément localement :
    //    aucune perte de données -> l'agenda du dossier est préservé et la saisie locale est conservée sous un suffixe « Nouvel Agenda (2) »
    await StorageModeController.resetVault({ clearLocalMirror: true });
    memLs.clear();

    await OfflineDB.initAndLoad({
      agendaId: DEFAULT_INITIAL_AGENDA_ID,
      parametres: buildTestParametres(DEFAULT_INITIAL_AGENDA_NAME),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: '' }],
      elements: [],
      refTables: createDefaultReferenceTables(),
    });
    await OfflineDB.saveActiveAgenda(
      DEFAULT_INITIAL_AGENDA_ID,
      {
        parametres: buildTestParametres(DEFAULT_INITIAL_AGENDA_NAME),
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: '' }],
        elements: [
          {
            id_element: 1,
            selection: false,
            titre_element: 'Élément saisi localement avant liaison',
            date_prevue: '2026-11-27',
            priorite: 'Urgent',
            statut: 'Active',
            recursif: false,
            duree_prevue: 15,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
        refTables: createDefaultReferenceTables(),
      },
      { immediate: true }
    );
    assert.equal(OfflineDB.hasOnlyVirginInitialDefaultAgenda(), false);

    const existingNouvelAgendaFolder = createInMemoryFsaDir('DossierCollisionNouvelAgenda', {
      [AGENDA_INDEX_FILENAME]: {
        schemaVersion: STORAGE_SCHEMA_VERSION,
        revision: 7,
        lastModified: '2026-11-26T12:00:00.000Z',
        activeAgendaId: 'nouvel_agenda',
        agendas: [
          {
            agendaId: 'nouvel_agenda',
            nom: 'Nouvel Agenda',
            filename: 'agenda_nouvel_agenda.json',
            elementCount: 1,
            updatedAt: '2026-11-26T12:00:00.000Z',
            revision: 7,
          },
        ],
      },
      'agenda_nouvel_agenda.json': {
        schemaVersion: STORAGE_SCHEMA_VERSION,
        agendaId: 'nouvel_agenda',
        nom: 'Nouvel Agenda',
        revision: 7,
        lastModified: '2026-11-26T12:00:00.000Z',
        parametres: buildTestParametres('Nouvel Agenda'),
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '' }],
        elements: [
          {
            id_element: 99,
            selection: false,
            titre_element: 'Élément déjà présent dans le dossier lié',
            date_prevue: '2026-11-28',
            priorite: 'Normale',
            statut: 'Active',
            periode: 'Unique',
            recursif: false,
            duree_prevue: 45,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
        refTables: createDefaultReferenceTables(),
      },
    });

    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
      async showDirectoryPicker() {
        return existingNouvelAgendaFolder.handle;
      },
    };

    await StorageModeController.pickFsaDirectory({ mode: 'quick' });

    const remotePreserved = OfflineDB.getAgenda('nouvel_agenda');
    const localSuffixed = OfflineDB.getAgenda('nouvel_agenda_2');
    assert.ok(remotePreserved, 'L’agenda Nouvel Agenda du dossier lié doit rester intact');
    assert.equal(remotePreserved.elements[0]?.titre_element, 'Élément déjà présent dans le dossier lié');
    assert.ok(localSuffixed, 'L’agenda local non vide doit être préservé sous nouvel_agenda_2');
    assert.equal(localSuffixed.nom, 'Nouvel Agenda (2)');
    assert.equal(localSuffixed.elements[0]?.titre_element, 'Élément saisi localement avant liaison');
  } finally {
    await StorageModeController.resetVault({ clearLocalMirror: true }).catch(() => {});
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

test('Phase 1 (n°12) : infobulle explicite Connecté / Non connecté sur #btn-header-auth avec nom du dossier et chemin complet (FSA aide-mémoire + URL PHP/WebDAV/Cloud)', () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevWin = (globalThis as { window?: unknown }).window;
  const prevDoc = (globalThis as { document?: unknown }).document;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs as unknown as Storage;

  try {
    assert.equal(LS_FSA_PATH_HINT_KEY, 'mes_agendas_fsa_full_path_hint');
    assert.equal(readFsaFullPathHint(), '');
    assert.equal(writeFsaFullPathHint('  D:\\Documents\\MesAgendas  '), 'D:\\Documents\\MesAgendas');
    assert.equal(readFsaFullPathHint(), 'D:\\Documents\\MesAgendas');

    // Mode FSA connecté avec nom de dossier + chemin complet aide-mémoire
    const fsaDetails = resolveStorageLocationDetails(
      { mode: 'fsa' },
      {
        StandaloneStorage: {
          getLinkedFsaDirectoryName: () => 'MesAgendas',
        },
      }
    );
    assert.equal(fsaDetails.folderName, 'MesAgendas');
    assert.equal(fsaDetails.fullPath, 'D:\\Documents\\MesAgendas');
    const fsaConnectedTip = formatHeaderAuthTooltip({
      connected: true,
      mode: 'fsa',
      modeLabel: 'Dossier local PC / Mac (File System Access)',
      ...fsaDetails,
    });
    assert.equal(
      fsaConnectedTip,
      'Connecté — Dossier : MesAgendas — Chemin : D:\\Documents\\MesAgendas'
    );

    // Modes PHP, WebDAV et Cloud Distant
    const phpDetails = resolveStorageLocationDetails(
      { mode: 'php' },
      {
        StandaloneStorage: {
          getActiveConfigSnapshot: () => ({
            mode: 'php',
            php: { endpointUrl: 'https://exemple.fr/agendas/storage_bridge.php' },
          }),
        },
      }
    );
    assert.equal(phpDetails.folderName, 'agendas');
    assert.equal(phpDetails.fullPath, 'https://exemple.fr/agendas/storage_bridge.php');
    assert.equal(
      formatHeaderAuthTooltip({
        connected: true,
        mode: 'php',
        modeLabel: 'Hébergement PHP autonome',
        ...phpDetails,
      }),
      'Connecté — Dossier : agendas — Chemin : https://exemple.fr/agendas/storage_bridge.php'
    );

    const webdavDetails = resolveStorageLocationDetails(
      { mode: 'webdav' },
      {
        StandaloneStorage: {
          getActiveConfigSnapshot: () => ({
            mode: 'webdav',
            webdav: { baseUrl: 'https://cloud.exemple.fr/remote.php/dav/files/alice/MesAgendasAutonomes/' },
          }),
        },
      }
    );
    assert.equal(webdavDetails.folderName, 'MesAgendasAutonomes');
    assert.equal(
      webdavDetails.fullPath,
      'https://cloud.exemple.fr/remote.php/dav/files/alice/MesAgendasAutonomes/'
    );

    const cloudDetails = resolveStorageLocationDetails(
      { mode: 'cloud' },
      {
        StandaloneStorage: {
          getActiveConfigSnapshot: () => ({
            mode: 'cloud',
            cloud: { provider: 'gdrive', rootFolderPath: '/Équipe/MesAgendasAutonomes/' },
          }),
        },
      }
    );
    assert.equal(cloudDetails.folderName, 'MesAgendasAutonomes');
    assert.equal(
      cloudDetails.fullPath,
      'https://www.googleapis.com/drive/v3/Équipe/MesAgendasAutonomes (Google Drive)'
    );

    // Vérification DOM sur #btn-header-auth (title, aria-label et data-touch-tooltip tactile actif)
    const attrs = new Map<string, string>();
    const classSet = new Set<string>(['header-connection-box']);
    const fakeAuthBtn = {
      title: '',
      classList: {
        add: (...cls: string[]) => cls.forEach((c) => classSet.add(c)),
        remove: (...cls: string[]) => cls.forEach((c) => classSet.delete(c)),
        contains: (c: string) => classSet.has(c),
        toggle: (c: string, force?: boolean) => {
          const shouldHave = force !== undefined ? force : !classSet.has(c);
          if (shouldHave) classSet.add(c);
          else classSet.delete(c);
          return shouldHave;
        },
      },
      getAttribute: (k: string) => (attrs.has(k) ? attrs.get(k)! : null),
      setAttribute: (k: string, v: string) => {
        attrs.set(k, String(v));
      },
      hasAttribute: (k: string) => attrs.has(k),
    };

    (globalThis as { document?: unknown }).document = {
      getElementById(id: string) {
        if (id === 'btn-header-auth') return fakeAuthBtn;
        return null;
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
    };
    (globalThis as { window?: unknown }).window = {
      StandaloneStorage: {
        STORAGE_MODE_LABELS: { fsa: 'Dossier local PC / Mac (File System Access)' },
        getStatus: () => ({
          mode: 'fsa',
          fsaDirectoryAuthorized: false,
          authRenewalRequired: true,
          authRenewalMessage: 'Autorisation expirée',
        }),
        getVaultSummary: () => ({ locked: false }),
        getLinkedFsaDirectoryName: () => 'MesAgendas',
        isFsaDirectoryAuthorized: () => false,
      },
    };

    updateHeaderSyncBadge();
    assert.equal(
      fakeAuthBtn.title,
      'Non connecté — Dossier : MesAgendas — Chemin : D:\\Documents\\MesAgendas (autorisation requise)'
    );
    assert.equal(fakeAuthBtn.getAttribute('aria-label'), fakeAuthBtn.title);

    // En cours d'appui tactile (data-touch-tooltip présent), l'infobulle tactile est également synchronisée
    attrs.set('data-touch-tooltip', 'Ancienne infobulle');
    (globalThis as { window?: any }).window.StandaloneStorage.getStatus = () => ({
      mode: 'fsa',
      fsaDirectoryAuthorized: true,
      authRenewalRequired: false,
    });
    (globalThis as { window?: any }).window.StandaloneStorage.isFsaDirectoryAuthorized = () => true;
    updateHeaderSyncBadge();
    assert.equal(
      fakeAuthBtn.getAttribute('data-touch-tooltip'),
      'Connecté — Dossier : MesAgendas — Chemin : D:\\Documents\\MesAgendas'
    );
    assert.equal(
      fakeAuthBtn.getAttribute('aria-label'),
      'Connecté — Dossier : MesAgendas — Chemin : D:\\Documents\\MesAgendas'
    );
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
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

test('Smartphone dossier virtuel « Mes-agendas_autonomes » : repli move(), verrou siloed, remplacement d\'entrées PC non réinscriptibles, showSaveFilePicker et geste tactile', async () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  const prevDoc = (globalThis as { document?: unknown }).document;
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  const setMockNavigator = (val: { userAgent: string; onLine: boolean; userActivation?: { isActive: boolean } }) => {
    Object.defineProperty(globalThis, 'navigator', {
      value: val,
      configurable: true,
      writable: true,
    });
  };

  try {
    // 1. Chrome Android 132+ exposant `fileHandle.move` mais refusant `.tmp` / `move()` sur un dossier virtuel SAF
    //    et refusant le verrou exclusif par défaut (`keepExistingData: false` sans `mode: 'siloed'`)
    const virtualFiles1 = new Map<string, { content: string; mtimeMs: number }>();
    let moveThrowsCount = 0;
    let siloedWriteCount = 0;

    const makeSafMoveBlockedHandle = (name: string): FsaFileHandle => ({
      kind: 'file',
      name,
      async getFile() {
        const rec = virtualFiles1.get(name) ?? { content: '', mtimeMs: Date.now() };
        const bytes = new TextEncoder().encode(rec.content);
        return new File([new Blob([bytes])], name, {
          type: 'application/json',
          lastModified: rec.mtimeMs,
        });
      },
      async move() {
        moveThrowsCount += 1;
        const err = new Error('NoModificationAllowedError: SAF virtual provider blocks move()');
        (err as { name: string }).name = 'NoModificationAllowedError';
        throw err;
      },
      async createWritable(opts) {
        if (opts && opts.mode !== 'siloed') {
          const lockErr = new Error('NoModificationAllowedError: exclusive lock rejected on virtual provider');
          (lockErr as { name: string }).name = 'NoModificationAllowedError';
          throw lockErr;
        }
        if (opts?.mode === 'siloed') {
          siloedWriteCount += 1;
        }
        let buf = '';
        return {
          async write(c) {
            buf += typeof c === 'string' ? c : new TextDecoder().decode(c as Uint8Array);
          },
          async close() {
            virtualFiles1.set(name, { content: buf, mtimeMs: Date.now() });
          },
          async abort() {},
        };
      },
    });

    const safDir1: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'Mes-agendas_autonomes',
      async queryPermission() {
        return 'granted';
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        if (!virtualFiles1.has(name)) {
          if (!opts?.create) {
            const e = new Error(`NotFoundError: ${name}`);
            (e as { name: string }).name = 'NotFoundError';
            throw e;
          }
          virtualFiles1.set(name, { content: '', mtimeMs: Date.now() });
        }
        return makeSafMoveBlockedHandle(name);
      },
      async getDirectoryHandle(sub: string) {
        // Dossier virtuel refusant la création de sous-dossiers `medias/` ou `backups/`
        const e = new Error(`NoModificationAllowedError: virtual folder blocks subdir ${sub}`);
        (e as { name: string }).name = 'NoModificationAllowedError';
        throw e;
      },
      async removeEntry(name: string) {
        virtualFiles1.delete(name);
      },
      async *entries() {
        for (const k of Array.from(virtualFiles1.keys())) {
          yield [k, makeSafMoveBlockedHandle(k)] as [string, FsaFileHandle];
        }
      },
    };

    // Même avec un User-Agent "Version Bureau" sur smartphone (où `move()` est tenté au 1er essai),
    // `writeJson` intercepte le refus de `move()`, nettoie `.tmp`, bascule sur `mode: 'siloed'` et écrit dans `Mes-agendas_autonomes` !
    setMockNavigator({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36',
      onLine: true,
      userActivation: { isActive: true },
    });

    const engine1 = new StorageEngine({ fsaReadRetryDelayMs: 0, fsaWriteRetryDelayMs: 0 });
    const fsa1 = engine1.createCandidateFsaAdapter();
    await fsa1.setDirectoryHandle(safDir1, true);
    await engine1.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, fsa1);

    const tinyPngBase64 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const savedAg1 = await engine1.saveAgenda({
      agendaId: 'perso',
      nom: 'Personnel',
      parametres: buildTestParametres('Personnel'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Alex', nom: 'Martin', role: 'Resp', photo: tinyPngBase64 }],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Rendez-vous synchronisé dans le dossier virtuel',
          date_prevue: '2026-12-02',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 30,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });
    assert.equal(savedAg1.revision, 1);
    assert.equal(moveThrowsCount, 1, 'Atomic move attempted once then disabled after virtual SAF rejection');
    assert.ok(siloedWriteCount >= 1, 'Fallback to siloed writable stream succeeded');
    assert.equal(virtualFiles1.has('agenda_perso.json.tmp'), false, 'Temporary .tmp file cleaned up');
    assert.equal(virtualFiles1.has('agenda_perso.json'), true, 'agenda_perso.json written directly in virtual folder');
    const rawSaved1 = JSON.parse(virtualFiles1.get('agenda_perso.json')!.content);
    assert.equal(
      rawSaved1.personnes[0].photo,
      tinyPngBase64,
      'Inline Base64 media preserved in agenda_perso.json when virtual folder blocks medias/ subdirectory'
    );
    const backupMeta = await fsa1.writeBackupZip(
      'backup_2026-12-02_10-00-00.zip',
      new Uint8Array([80, 75, 5, 6, 0, 0, 0, 0])
    );
    assert.equal(backupMeta.file, 'backup_2026-12-02_10-00-00.zip');
    engine1.dispose();

    // 2. Fichier préexistant dans « Mes-agendas_autonomes » synchronisé depuis PC (FLAG_SUPPORTS_WRITE absent sur l'entrée existante) :
    //    `createWritable()` échoue sur l'entrée PC existante, mais le dossier virtuel autorise création `.bak` + `removeEntry` + recréation Chrome !
    const virtualFiles2 = new Map<string, { content: string; mtimeMs: number; pcReadOnlyEntry: boolean }>();
    const initialPcIndex = JSON.stringify({
      schemaVersion: STORAGE_SCHEMA_VERSION,
      revision: 3,
      lastModified: '2026-12-01T10:00:00.000Z',
      activeAgendaId: 'perso',
      agendas: [{ agendaId: 'perso', file: 'agenda_perso.json', nom: 'Personnel', revision: 3, lastModified: '2026-12-01T10:00:00.000Z', countElements: 1 }],
    });
    virtualFiles2.set(AGENDA_INDEX_FILENAME, {
      content: initialPcIndex,
      mtimeMs: Date.now() - 5000,
      pcReadOnlyEntry: true,
    });

    const makePcSyncedHandle = (name: string, boundReadOnly: boolean): FsaFileHandle => ({
      kind: 'file',
      name,
      async getFile() {
        const rec = virtualFiles2.get(name) ?? { content: '', mtimeMs: Date.now(), pcReadOnlyEntry: false };
        const bytes = new TextEncoder().encode(rec.content);
        return new File([new Blob([bytes])], name, {
          type: 'application/json',
          lastModified: rec.mtimeMs,
        });
      },
      async createWritable() {
        if (boundReadOnly) {
          const roErr = new Error('NoModificationAllowedError: PC-owned virtual document cannot be overwritten in-place');
          (roErr as { name: string }).name = 'NoModificationAllowedError';
          throw roErr;
        }
        let buf = '';
        return {
          async write(c) {
            buf += typeof c === 'string' ? c : new TextDecoder().decode(c as Uint8Array);
          },
          async close() {
            virtualFiles2.set(name, { content: buf, mtimeMs: Date.now(), pcReadOnlyEntry: false });
          },
          async abort() {},
        };
      },
    });

    const safDir2: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'Mes-agendas_autonomes',
      async queryPermission() {
        return 'granted';
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        const existing = virtualFiles2.get(name);
        if (!existing) {
          if (!opts?.create) {
            const e = new Error(`NotFoundError: ${name}`);
            (e as { name: string }).name = 'NotFoundError';
            throw e;
          }
          const created = { content: '', mtimeMs: Date.now(), pcReadOnlyEntry: false };
          virtualFiles2.set(name, created);
          return makePcSyncedHandle(name, false);
        }
        return makePcSyncedHandle(name, existing.pcReadOnlyEntry);
      },
      async getDirectoryHandle(sub: string) {
        return { ...safDir2, name: sub };
      },
      async removeEntry(name: string) {
        virtualFiles2.delete(name);
      },
      async *entries() {
        for (const [k, v] of Array.from(virtualFiles2.entries())) {
          yield [k, makePcSyncedHandle(k, v.pcReadOnlyEntry)] as [string, FsaFileHandle];
        }
      },
    };

    setMockNavigator({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/134.0.0.0 Mobile Safari/537.36',
      onLine: true,
      userActivation: { isActive: true },
    });

    const engine2 = new StorageEngine({ fsaReadRetryDelayMs: 0, fsaWriteRetryDelayMs: 0 });
    const fsa2 = engine2.createCandidateFsaAdapter();
    await fsa2.setDirectoryHandle(safDir2, true);
    const updatedIdx = await fsa2.writeJson(AGENDA_INDEX_FILENAME, {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      revision: 4,
      lastModified: '2026-12-01T12:00:00.000Z',
      activeAgendaId: 'perso',
      agendas: [],
    });
    assert.equal(updatedIdx.exists, true);
    assert.equal(virtualFiles2.get(AGENDA_INDEX_FILENAME)?.pcReadOnlyEntry, false);
    assert.equal(JSON.parse(virtualFiles2.get(AGENDA_INDEX_FILENAME)!.content).revision, 4);
    engine2.dispose();

    // 3. Dossier virtuel strictement en lecture seule sur `dirHandle` (`ACTION_OPEN_DOCUMENT_TREE`),
    //    mais autorisant `window.showSaveFilePicker` (`ACTION_CREATE_DOCUMENT`) dans « Mes-agendas_autonomes » :
    //    - Sans geste utilisateur (autosave arrière-plan) : mise en file d'attente propre (`pendingCount > 0`, `lastError === null`), ZÉRO erreur « Écriture directe refusée » !
    //    - Au tap utilisateur sur Synchroniser (`userActivation.isActive === true`) : `showSaveFilePicker` obtient un handle persistant dans `Mes-agendas_autonomes` et vide la file ;
    //    - Les écritures suivantes réutilisent ce handle sans redemander `showSaveFilePicker` !
    const virtualSaveStore = new Map<string, { content: string; mtimeMs: number }>();
    let savePickerCalls = 0;

    const strictReadOnlyTree: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'Mes-agendas_autonomes',
      async queryPermission() {
        return 'granted';
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        if (opts?.create) {
          const e = new Error('NoModificationAllowedError: virtual tree blocks direct file creation');
          (e as { name: string }).name = 'NoModificationAllowedError';
          throw e;
        }
        const saved = virtualSaveStore.get(name);
        if (!saved) {
          const nf = new Error(`NotFoundError: ${name}`);
          (nf as { name: string }).name = 'NotFoundError';
          throw nf;
        }
        return {
          kind: 'file',
          name,
          async getFile() {
            const bytes = new TextEncoder().encode(saved.content);
            return new File([new Blob([bytes])], name, {
              type: 'application/json',
              lastModified: saved.mtimeMs,
            });
          },
          async createWritable() {
            const e = new Error('NoModificationAllowedError: read-only tree handle');
            (e as { name: string }).name = 'NoModificationAllowedError';
            throw e;
          },
        };
      },
      async getDirectoryHandle() {
        const e = new Error('NoModificationAllowedError');
        (e as { name: string }).name = 'NoModificationAllowedError';
        throw e;
      },
      async removeEntry() {
        const e = new Error('NoModificationAllowedError');
        (e as { name: string }).name = 'NoModificationAllowedError';
        throw e;
      },
      async *entries() {
        for (const [k, v] of Array.from(virtualSaveStore.entries())) {
          yield [
            k,
            {
              kind: 'file' as const,
              name: k,
              async getFile() {
                const bytes = new TextEncoder().encode(v.content);
                return new File([new Blob([bytes])], k, {
                  type: 'application/json',
                  lastModified: v.mtimeMs,
                });
              },
              async createWritable() {
                const e = new Error('NoModificationAllowedError');
                (e as { name: string }).name = 'NoModificationAllowedError';
                throw e;
              },
            },
          ] as [string, FsaFileHandle];
        }
      },
    };

    const makeWritableDocumentHandleInVirtualFolder = (targetName: string): FsaFileHandle => ({
      kind: 'file',
      name: targetName,
      async queryPermission() {
        return 'granted';
      },
      async getFile() {
        const rec = virtualSaveStore.get(targetName) ?? { content: '', mtimeMs: Date.now() };
        const bytes = new TextEncoder().encode(rec.content);
        return new File([new Blob([bytes])], targetName, {
          type: 'application/json',
          lastModified: rec.mtimeMs,
        });
      },
      async createWritable() {
        let buf = '';
        return {
          async write(c) {
            buf += typeof c === 'string' ? c : new TextDecoder().decode(c as Uint8Array);
          },
          async close() {
            virtualSaveStore.set(targetName, { content: buf, mtimeMs: Date.now() });
          },
          async abort() {},
        };
      },
    });

    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
      async showSaveFilePicker(opts?: { suggestedName?: string }) {
        savePickerCalls += 1;
        const target = opts?.suggestedName || AGENDA_INDEX_FILENAME;
        return makeWritableDocumentHandleInVirtualFolder(target);
      },
    };

    // 3.a Autosave en arrière-plan sans geste utilisateur actif -> mise en file d'attente silencieuse
    setMockNavigator({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/134.0.0.0 Mobile Safari/537.36',
      onLine: true,
      userActivation: { isActive: false },
    });

    const engine3 = new StorageEngine({ fsaReadRetryDelayMs: 0, fsaWriteRetryDelayMs: 0 });
    const fsa3 = engine3.createCandidateFsaAdapter();
    await fsa3.setDirectoryHandle(strictReadOnlyTree, true);
    await engine3.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, fsa3);

    const queuedIdx = await engine3.saveAgendasIndex({
      activeAgendaId: 'perso',
      agendas: [{ agendaId: 'perso', file: 'agenda_perso.json', nom: 'Personnel', revision: 1, lastModified: '2026-12-02T09:00:00.000Z', elementCount: 1 }],
    });
    assert.equal(queuedIdx.revision, 1);
    assert.equal(savePickerCalls, 0, 'Background autosave without gesture must not invoke showSaveFilePicker');
    assert.equal(engine3.getStatus().pendingCount, 1, 'Pending write queued cleanly for next user tap');
    assert.equal(engine3.getStatus().lastError, null, 'No red error banner on background autosave');

    // 3.b Tap utilisateur sur Synchroniser (`userActivation.isActive === true`) -> vide la file vers `Mes-agendas_autonomes`
    setMockNavigator({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/134.0.0.0 Mobile Safari/537.36',
      onLine: true,
      userActivation: { isActive: true },
    });
    await engine3.resumeFsaSessionOnUserGesture({ skipAutoFlush: true });
    const flushed = await engine3.flushPendingSyncQueue();
    assert.equal(flushed.remaining, 0);
    assert.equal(savePickerCalls, 1, 'showSaveFilePicker invoked once during active user gesture');
    assert.equal(virtualSaveStore.has(AGENDA_INDEX_FILENAME), true, 'index_agendas.json stored inside virtual folder');

    // 3.c Autosave suivant en arrière-plan (`userActivation.isActive === false`) -> réutilise le handle persistant sans re-demander !
    setMockNavigator({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/134.0.0.0 Mobile Safari/537.36',
      onLine: true,
      userActivation: { isActive: false },
    });
    const savedAgain = await engine3.saveAgendasIndex({
      activeAgendaId: 'perso',
      agendas: [{ agendaId: 'perso', file: 'agenda_perso.json', nom: 'Personnel Mis à Jour', revision: 2, lastModified: '2026-12-02T09:05:00.000Z', elementCount: 2 }],
    });
    assert.equal(savedAgain.revision, 2);
    assert.equal(savePickerCalls, 1, 'Subsequent writes reuse persisted FsaFileHandle without re-prompting');
    assert.equal(engine3.getStatus().pendingCount, 0);
    const readBack = await engine3.loadAgendasIndex();
    assert.equal(readBack?.revision, 2);
    assert.equal(readBack?.agendas[0]?.nom, 'Personnel Mis à Jour');
    engine3.dispose();

    // 4. Séquence tactile smartphone sur `#header-sync-badge` (`pointerdown` touch -> `click`) :
    //    `press` tactile active immédiatement `.is-io-active` SANS consommer `click`, et `click` appelle
    //    `resumeFsaSessionOnUserGesture()` AVANT `OfflineDB.flushPendingSaves()` puis `syncNow()` !
    const callOrder: string[] = [];
    const badgeClasses = new Set<string>(['sync-unsynced']);
    const badgeAttrs = new Map<string, string>();
    const mockBadgeEl: any = {
      id: 'header-sync-badge',
      dataset: {},
      offsetWidth: 32,
      classList: {
        add: (...cls: string[]) => cls.forEach((c) => badgeClasses.add(c)),
        remove: (...cls: string[]) => cls.forEach((c) => badgeClasses.delete(c)),
        contains: (c: string) => badgeClasses.has(c),
        toggle: (c: string, f?: boolean) => {
          const on = f !== undefined ? f : !badgeClasses.has(c);
          if (on) badgeClasses.add(c);
          else badgeClasses.delete(c);
          return on;
        },
      },
      setAttribute: (k: string, v: string) => badgeAttrs.set(k, String(v)),
      getAttribute: (k: string) => badgeAttrs.get(k) ?? null,
      removeAttribute: (k: string) => badgeAttrs.delete(k),
      hasAttribute: (k: string) => badgeAttrs.has(k),
    };

    (globalThis as { document?: unknown }).document = {
      body: { classList: { contains: () => false } },
      getElementById(id: string) {
        if (id === 'header-sync-badge') return mockBadgeEl;
        return null;
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
    };
    (globalThis as { window?: unknown }).window = {
      StandaloneStorage: {
        STORAGE_MODE_LABELS: { fsa: 'Dossier local' },
        getStatus: () => ({
          mode: 'fsa',
          fsaDirectoryAuthorized: false,
          authRenewalRequired: true,
          pendingCount: 1,
        }),
        getVaultSummary: () => ({ locked: false }),
        getLinkedFsaDirectoryName: () => 'Mes-agendas_autonomes',
        isFsaDirectoryAuthorized: () => false,
        async resumeFsaSessionOnUserGesture() {
          callOrder.push('resumeFsaSessionOnUserGesture');
          return true;
        },
        async syncNow() {
          callOrder.push('syncNow');
          return { synced: 1, remaining: 0, updatedFromRemote: false };
        },
      },
      OfflineDB: {
        async flushPendingSaves() {
          callOrder.push('flushPendingSaves');
        },
        markExportedOrSynced() {},
      },
    };

    await handleHeaderSyncBadgeClick({ pointerType: 'touch' } as any, 'press');
    assert.equal(badgeClasses.has('is-io-active'), true, 'Touch press immediately activates CSS spinner');
    assert.deepEqual(callOrder, [], 'Touch press waits for click so Android userActivation.isActive is true');

    await handleHeaderSyncBadgeClick({ type: 'click' } as any, 'click');
    assert.deepEqual(
      callOrder,
      ['resumeFsaSessionOnUserGesture', 'flushPendingSaves', 'syncNow'],
      'Click renews FSA write gesture permission BEFORE flushing pending saves and running syncNow'
    );
  } finally {
    if (prevNav) {
      Object.defineProperty(globalThis, 'navigator', prevNav);
    }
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
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Conformité intégrale Lecture / Écriture / Sauvegarde / Restauration / Export / Import avec le dossier virtuel smartphone « Mes-agendas_autonomes »', async () => {
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevWin = (globalThis as { window?: unknown }).window;

  try {
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/134.0.0.0 Mobile Safari/537.36',
        onLine: true,
        userActivation: { isActive: true },
      },
      configurable: true,
      writable: true,
    });

    // Dossier virtuel smartphone `Mes-agendas_autonomes` :
    // - bloque `move()`
    // - bloque le verrou exclusif (`keepExistingData: false` sans `mode: 'siloed'`)
    // - bloque la création de sous-dossiers (`medias/` et `backups/`)
    // - stocke les octets réels (JSON UTF-8 et archives binaires `.zip`) directement dans le dossier virtuel
    const virtualEntries = new Map<
      string,
      { bytes: Uint8Array; mtimeMs: number; pcReadOnly?: boolean }
    >();

    const toUint8 = (chunk: unknown): Uint8Array => {
      if (typeof chunk === 'string') return new TextEncoder().encode(chunk);
      if (chunk instanceof Uint8Array) return chunk.slice();
      if (chunk instanceof ArrayBuffer) return new Uint8Array(chunk).slice();
      if (ArrayBuffer.isView(chunk)) {
        return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength).slice();
      }
      return new Uint8Array(0);
    };

    const toArrayBuf = (bytes: Uint8Array): ArrayBuffer => {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return copy.buffer;
    };

    const makeVirtualSafHandle = (name: string, boundReadOnly = false): FsaFileHandle => ({
      kind: 'file',
      name,
      async getFile() {
        const rec = virtualEntries.get(name);
        if (!rec) {
          const e = new Error(`NotFoundError: ${name}`);
          (e as { name: string }).name = 'NotFoundError';
          throw e;
        }
        return new File([new Blob([toArrayBuf(rec.bytes)])], name, {
          type: name.endsWith('.zip') ? 'application/zip' : 'application/json',
          lastModified: rec.mtimeMs,
        });
      },
      async move() {
        const e = new Error('NoModificationAllowedError: SAF virtual provider blocks move()');
        (e as { name: string }).name = 'NoModificationAllowedError';
        throw e;
      },
      async createWritable(opts) {
        if (boundReadOnly) {
          const e = new Error('NoModificationAllowedError: PC-synced virtual entry lacks FLAG_SUPPORTS_WRITE');
          (e as { name: string }).name = 'NoModificationAllowedError';
          throw e;
        }
        if (opts && opts.mode !== 'siloed') {
          const e = new Error('NoModificationAllowedError: exclusive lock rejected on virtual provider');
          (e as { name: string }).name = 'NoModificationAllowedError';
          throw e;
        }
        const chunks: Uint8Array[] = [];
        return {
          async write(c) {
            chunks.push(toUint8(c));
          },
          async close() {
            const total = chunks.reduce((acc, b) => acc + b.byteLength, 0);
            const merged = new Uint8Array(total);
            let offset = 0;
            for (const b of chunks) {
              merged.set(b, offset);
              offset += b.byteLength;
            }
            virtualEntries.set(name, { bytes: merged, mtimeMs: Date.now(), pcReadOnly: false });
          },
          async abort() {},
        };
      },
    });

    const virtualSafDir: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'Mes-agendas_autonomes',
      async queryPermission() {
        return 'granted';
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        const existing = virtualEntries.get(name);
        if (!existing) {
          if (!opts?.create) {
            const e = new Error(`NotFoundError: ${name}`);
            (e as { name: string }).name = 'NotFoundError';
            throw e;
          }
          virtualEntries.set(name, { bytes: new Uint8Array(0), mtimeMs: Date.now(), pcReadOnly: false });
          return makeVirtualSafHandle(name, false);
        }
        return makeVirtualSafHandle(name, Boolean(existing.pcReadOnly));
      },
      async getDirectoryHandle(sub: string) {
        const e = new Error(`NoModificationAllowedError: virtual folder blocks subdir ${sub}`);
        (e as { name: string }).name = 'NoModificationAllowedError';
        throw e;
      },
      async removeEntry(name: string) {
        virtualEntries.delete(name);
      },
      async *entries() {
        for (const k of Array.from(virtualEntries.keys())) {
          const rec = virtualEntries.get(k);
          yield [k, makeVirtualSafHandle(k, Boolean(rec?.pcReadOnly))] as [string, FsaFileHandle];
        }
      },
    };

    const tinyPngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    // Pré-remplir un agenda synchronisé depuis PC (entrée initiale sans FLAG_SUPPORTS_WRITE)
    const pcAgendaInit = JSON.stringify({
      schemaVersion: STORAGE_SCHEMA_VERSION,
      agendaId: 'famille',
      nom: 'Famille',
      revision: 2,
      lastModified: '2026-12-01T08:00:00.000Z',
      deviceId: 'pc_desk',
      parametres: buildTestParametres('Famille'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Camille', nom: 'Durand', role: 'Parent', photo: tinyPngDataUrl }],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Dîner de famille',
          date_prevue: '2026-12-05',
          priorite: 'Normale',
          statut: 'Active',
          periode: 'Unique',
          recursif: false,
          duree_prevue: 60,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });
    virtualEntries.set('agenda_famille.json', {
      bytes: new TextEncoder().encode(pcAgendaInit),
      mtimeMs: Date.now() - 10_000,
      pcReadOnly: true,
    });

    const engine = new StorageEngine({ fsaReadRetryDelayMs: 0, fsaWriteRetryDelayMs: 0 });
    const fsa = engine.createCandidateFsaAdapter();
    await fsa.setDirectoryHandle(virtualSafDir, true);
    await engine.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, fsa);
    const backupMgr = new BackupZipManager(engine, { maxServerBackups: 2 });

    // 1. LECTURE & DÉCOUVERTE : liste les agendas JSON présents dans le dossier virtuel
    const discovered = await fsa.listAgendaJsonFiles();
    assert.deepEqual(discovered, ['agenda_famille.json']);
    const loadedFamille = await engine.loadAgenda('famille');
    assert.ok(loadedFamille);
    assert.equal(loadedFamille!.nom, 'Famille');
    assert.equal(loadedFamille!.personnes[0]?.photo, tinyPngDataUrl);

    // 2. ÉCRITURE, CRÉATION, MISE À JOUR D'ENTRÉE PC & SUPPRESSION dans le dossier virtuel
    const updatedFamille = await engine.saveAgenda({
      agendaId: 'famille',
      nom: 'Famille Mobile',
      parametres: buildTestParametres('Famille Mobile'),
      personnes: loadedFamille!.personnes,
      elements: [
        ...loadedFamille!.elements,
        {
          id_element: 2,
          selection: false,
          titre_element: 'Ajout depuis smartphone',
          date_prevue: '2026-12-06',
          priorite: 'Haute',
          statut: 'Active',
          recursif: false,
          duree_prevue: 45,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
      refTables: loadedFamille!.refTables,
    });
    assert.equal(updatedFamille.revision, 3);
    assert.equal(virtualEntries.get('agenda_famille.json')?.pcReadOnly, false);

    const createdPro = await engine.saveAgenda({
      agendaId: 'pro',
      nom: 'Professionnel',
      parametres: buildTestParametres('Professionnel'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Sam', nom: 'Leroy', role: 'Chef', photo: tinyPngDataUrl }],
      elements: [
        {
          id_element: 10,
          selection: false,
          titre_element: 'Point projet',
          date_prevue: '2026-12-07',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 30,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });
    assert.equal(createdPro.revision, 1);
    await engine.saveAgendasIndex({
      activeAgendaId: 'famille',
      agendas: [
        {
          agendaId: 'famille',
          nom: 'Famille Mobile',
          file: 'agenda_famille.json',
          revision: updatedFamille.revision,
          lastModified: updatedFamille.lastModified,
          elementCount: 2,
        },
        {
          agendaId: 'pro',
          nom: 'Professionnel',
          file: 'agenda_pro.json',
          revision: createdPro.revision,
          lastModified: createdPro.lastModified,
          elementCount: 1,
        },
      ],
    });

    // Test de fusion 3-voies silencieuse avec photo intégrée quand un autre appareil modifie `agenda_pro.json`
    const remoteProConcurrent = JSON.stringify({
      ...createdPro,
      revision: 5,
      lastModified: new Date(Date.now() + 2000).toISOString(),
      lastUpdatedBy: 'other_pc_instance',
      elements: [
        ...createdPro.elements,
        {
          id_element: 11,
          selection: false,
          titre_element: 'Ajout distant PC',
          date_prevue: '2026-12-08',
          priorite: 'Normale',
          statut: 'Active',
          periode: 'Unique',
          recursif: false,
          duree_prevue: 20,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
    });
    virtualEntries.set('agenda_pro.json', {
      bytes: new TextEncoder().encode(remoteProConcurrent),
      mtimeMs: Date.now() + 2000,
      pcReadOnly: true,
    });
    const mergedPro = await engine.saveAgenda({
      agendaId: 'pro',
      nom: 'Professionnel',
      parametres: createdPro.parametres,
      personnes: createdPro.personnes,
      elements: [
        ...createdPro.elements,
        {
          id_element: 12,
          selection: false,
          titre_element: 'Ajout local smartphone',
          date_prevue: '2026-12-09',
          priorite: 'Haute',
          statut: 'Active',
          recursif: false,
          duree_prevue: 15,
          duree_reelle: 0,
          id_responsable: 1,
        },
      ],
      refTables: createdPro.refTables,
    });
    assert.equal(mergedPro.elements.length, 3, '3-way merge succeeded on virtual folder without medias/ subdir');
    assert.equal(mergedPro.personnes[0]?.photo, tinyPngDataUrl, 'Inline Base64 photo preserved after 3-way merge');

    // 3. SAUVEGARDE (.zip) DANS LE DOSSIER VIRTUEL `Mes-agendas_autonomes` + PURGE AUTO (`maxServerBackups = 2`)
    const b1 = await backupMgr.createSingleAgendaBackup('famille', {
      destination: 'server',
      now: new Date('2026-12-02T09:00:00Z'),
    });
    const b2 = await backupMgr.createSingleAgendaBackup('pro', {
      destination: 'server',
      now: new Date('2026-12-02T10:00:00Z'),
    });
    const b3 = await backupMgr.createFullBackup({
      destination: 'server',
      now: new Date('2026-12-02T11:00:00Z'),
    });
    assert.ok(b1.serverMeta && b2.serverMeta && b3.serverMeta);
    assert.deepEqual(b3.purgedOldFiles, [b1.serverMeta!.file], 'Oldest server backup purged from virtual folder');
    assert.equal(virtualEntries.has(b1.serverMeta!.file), false);
    assert.equal(virtualEntries.has(b2.serverMeta!.file), true, 'Backup .zip stored directly in virtual folder');
    assert.equal(virtualEntries.has(b3.serverMeta!.file), true, 'Full backup .zip stored directly in virtual folder');

    const listedBackups = await engine.listBackupZips();
    assert.equal(listedBackups.length, 2);
    // Vérifier que les fichiers `.zip` à la racine ne polluent jamais `listAgendaJsonFiles()`
    const jsonFilesOnly = await fsa.listAgendaJsonFiles();
    assert.deepEqual(jsonFilesOnly.sort(), ['agenda_famille.json', 'agenda_pro.json']);

    // 4. RESTAURATION (.zip) AVEC PHOTOS DEPUIS LE DOSSIER VIRTUEL (écrasement & copie nouvel ID)
    const readFullZipBytes = await engine.loadBackupZip(b3.serverMeta!.file);
    assert.ok(readFullZipBytes && readFullZipBytes.byteLength > 100);

    // Supprimer `pro` puis le restaurer depuis l'archive `.zip` stockée dans `Mes-agendas_autonomes`
    await engine.deleteAgenda('pro');
    assert.equal(virtualEntries.has('agenda_pro.json'), false);

    const inspectedFull = await backupMgr.inspectBackupArchive(readFullZipBytes!);
    assert.equal(inspectedFull.agendas.length, 2);
    const restoreRes = await backupMgr.restoreBackupArchive(inspectedFull, {
      conflictResolutions: { famille: 'copy_new_id' },
      defaultConflictAction: 'overwrite',
    });
    assert.equal(restoreRes.restoredAgendas.length, 2);
    assert.equal(virtualEntries.has('agenda_pro.json'), true, 'Deleted agenda restored into virtual folder');
    const restoredProRaw = JSON.parse(new TextDecoder().decode(virtualEntries.get('agenda_pro.json')!.bytes));
    assert.equal(
      restoredProRaw.personnes[0]?.photo,
      tinyPngDataUrl,
      'Restored agenda keeps inline Base64 photo inside virtual folder when medias/ subdir is blocked'
    );

    // 5. IMPORT MANUEL JSON (avec flux SAF simulé où `file.text()` échoue et bascule sur binaire)
    const importedJsonPayload = JSON.stringify({
      agendaId: 'sport',
      nom: 'Sport & Santé',
      parametres: buildTestParametres('Sport & Santé'),
      personnes: [],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Course matinale',
          date_prevue: '2026-12-10',
          priorite: 'Normale',
          statut: 'Active',
          periode: 'Unique',
          recursif: false,
          duree_prevue: 40,
          duree_reelle: 0,
          id_responsable: null,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });
    const safPipeJsonFile = new File([new Blob([importedJsonPayload])], 'agenda_sport.json', {
      type: 'application/json',
    });
    Object.defineProperty(safPipeJsonFile, 'text', {
      value: async () => {
        throw new Error('SAF pipe stream text() unsupported');
      },
    });
    const manualImportRes = await importManualJsonFilesToStorage(engine, [safPipeJsonFile], 'famille');
    assert.deepEqual(manualImportRes.importedFiles, ['agenda_sport.json']);
    assert.equal(virtualEntries.has('agenda_sport.json'), true, 'Imported JSON written directly into virtual folder');

    // 6. EXPORT / IMPORT CSV DOSSIER VIRTUEL (`ZipLocalSync.pushToLocalDirectory` & `inspectLocalDirectoryAgenda`)
    // Pré-injecter un CSV synchronisé depuis PC sans FLAG_SUPPORTS_WRITE
    virtualEntries.set('sport_sante_elements.csv', {
      bytes: new TextEncoder().encode('id_element,titre_element\n99,Ancien PC'),
      mtimeMs: Date.now() - 5000,
      pcReadOnly: true,
    });
    (globalThis as { window?: unknown }).window = {
      showDirectoryPicker: async () => virtualSafDir as unknown as FileSystemDirectoryHandle,
    };
    await ZipLocalSync.pickLocalDirectory();
    const csvPushRes = await ZipLocalSync.pushToLocalDirectory({
      agendaName: 'sport_sante',
      parametres: buildTestParametres('Sport & Santé'),
      elements: [
        {
          id_element: 7,
          selection: false,
          titre_element: 'Séance natation',
          date_prevue: '2026-12-11',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 45,
          duree_reelle: 0,
          id_responsable: 0,
        },
      ],
      personnes: [],
      refTables: createDefaultReferenceTables(),
    });
    assert.equal(csvPushRes.filesWritten.length, 6);
    assert.equal(csvPushRes.filesWritten.some((f) => f.includes('periodicites')), false);
    assert.equal(virtualEntries.get('sport_sante_elements.csv')?.pcReadOnly, false);

    const csvInspectRes = await ZipLocalSync.inspectLocalDirectoryAgenda('sport_sante');
    assert.equal(csvInspectRes.elementsRows.length, 1);
    assert.equal(csvInspectRes.elementsRows[0]?.titre_element, 'Séance natation');

    // 7. PERSISTANCE DES HANDLES `showSaveFilePicker` AU RECHARGEMENT (dossier virtuel strict)
    const strictEntries = new Map<string, Uint8Array>();
    const makeStrictPickedHandle = (fname: string): FsaFileHandle => ({
      kind: 'file',
      name: fname,
      async getFile() {
        const b = strictEntries.get(fname) ?? new Uint8Array(0);
        return new File([new Blob([toArrayBuf(b)])], fname, { lastModified: Date.now() });
      },
      async createWritable() {
        const chunks: Uint8Array[] = [];
        return {
          async write(c) {
            chunks.push(toUint8(c));
          },
          async close() {
            const total = chunks.reduce((acc, x) => acc + x.byteLength, 0);
            const out = new Uint8Array(total);
            let off = 0;
            for (const x of chunks) {
              out.set(x, off);
              off += x.byteLength;
            }
            strictEntries.set(fname, out);
          },
          async abort() {},
        };
      },
    });

    const strictVirtualDir: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'Mes-agendas_autonomes_strict',
      async queryPermission() {
        return 'granted';
      },
      async getFileHandle(fname: string, opts?: { create?: boolean }) {
        if (opts?.create) {
          const e = new Error('NoModificationAllowedError: strict tree blocks create');
          (e as { name: string }).name = 'NoModificationAllowedError';
          throw e;
        }
        const e = new Error(`NotFoundError: ${fname}`);
        (e as { name: string }).name = 'NotFoundError';
        throw e;
      },
      async getDirectoryHandle() {
        const e = new Error('NoModificationAllowedError: strict tree blocks subdir');
        (e as { name: string }).name = 'NoModificationAllowedError';
        throw e;
      },
      async removeEntry() {
        const e = new Error('NoModificationAllowedError: strict tree blocks removeEntry');
        (e as { name: string }).name = 'NoModificationAllowedError';
        throw e;
      },
      async *entries() {
        // Simule un fournisseur SAF dont `entries()` tarde à indexer les fichiers créés via `showSaveFilePicker`
      },
    };

    (globalThis as { window?: unknown }).window = {
      showSaveFilePicker: async (opts?: { suggestedName?: string }) =>
        makeStrictPickedHandle(String(opts?.suggestedName || 'output.bin')),
    };

    const strictEngine1 = new StorageEngine({ fsaReadRetryDelayMs: 0, fsaWriteRetryDelayMs: 0 });
    const strictFsa1 = strictEngine1.createCandidateFsaAdapter();
    await strictFsa1.setDirectoryHandle(strictVirtualDir, true);
    await strictEngine1.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, strictFsa1);

    await strictEngine1.saveAgenda({
      agendaId: 'voyage',
      nom: 'Voyage',
      parametres: buildTestParametres('Voyage'),
      personnes: [],
      elements: [],
      refTables: createDefaultReferenceTables(),
    });
    const strictBackupMgr1 = new BackupZipManager(strictEngine1, { maxServerBackups: 5 });
    const strictBkp = await strictBackupMgr1.createSingleAgendaBackup('voyage', {
      destination: 'server',
      now: new Date('2026-12-03T12:00:00Z'),
    });
    assert.ok(strictBkp.serverMeta);
    assert.equal(strictEntries.has('agenda_voyage.json'), true);
    assert.equal(strictEntries.has(strictBkp.serverMeta!.file), true);

    // Simuler un nouvel adaptateur rechargeant les handles `writable_file_v1:...` depuis `StandaloneIdbStore`
    const strictFsaReloaded = strictEngine1.createCandidateFsaAdapter();
    await strictFsaReloaded.setDirectoryHandle(strictVirtualDir, false);
    const rediscoveredJson = await strictFsaReloaded.listAgendaJsonFiles();
    assert.deepEqual(rediscoveredJson, ['agenda_voyage.json'], 'Reloaded adapter discovers agenda via persisted override handle');
    const rediscoveredBackups = await strictFsaReloaded.listBackups();
    assert.equal(rediscoveredBackups.length, 1);
    assert.equal(rediscoveredBackups[0]?.file, strictBkp.serverMeta!.file);
    const reloadedZipBytes = await strictFsaReloaded.readBackupZip(strictBkp.serverMeta!.file);
    assert.ok(reloadedZipBytes && reloadedZipBytes.byteLength > 50);

    strictEngine1.dispose();
    engine.dispose();
  } finally {
    if (prevNav) {
      Object.defineProperty(globalThis, 'navigator', prevNav);
    }
    if (prevWin === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWin;
    }
  }
});

test('Audit Étape 1 — Vérification immédiate au démarrage, piège geste utilisateur W3C FSA/SAF, synchro initiale complète, diagnostics de refus et mode dégradé sans boucle', async () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: unknown }).localStorage = memLs;

  let mockUserActivationActive = false;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      ...(prevNavDesc?.value || {}),
      onLine: true,
      userActivation: {
        get isActive() {
          return mockUserActivationActive;
        },
        get hasBeenActive() {
          return mockUserActivationActive;
        },
      },
    },
  });

  const makeSafVirtualDirectory = (
    dirName: string,
    initialJsonFiles: Record<string, unknown>,
    opts: {
      initialPerm?: 'granted' | 'prompt' | 'denied';
      onRequestPerm?: () => 'granted' | 'denied' | 'prompt' | Promise<'granted' | 'denied' | 'prompt'>;
    } = {}
  ) => {
    const files = new Map<string, { content: string; mtimeMs: number }>();
    let clock = 1_765_000_000_000;
    for (const [k, v] of Object.entries(initialJsonFiles)) {
      clock += 100;
      files.set(k, { content: JSON.stringify(v, null, 2), mtimeMs: clock });
    }
    let permState: 'granted' | 'prompt' | 'denied' = opts.initialPerm ?? 'granted';
    let queryCount = 0;
    let requestCount = 0;
    let readCount = 0;

    const makeSafStreamFileHandle = (fname: string): FsaFileHandle => ({
      kind: 'file',
      name: fname,
      async getFile() {
        readCount += 1;
        const entry = files.get(fname);
        if (!entry) {
          const e = new Error(`NotFoundError: ${fname}`);
          (e as { name: string }).name = 'NotFoundError';
          throw e;
        }
        const bytes = new TextEncoder().encode(entry.content);
        // Simule un flux content:// Android SAF où Blob.stream() fonctionne via readSafCompatibleText
        const realBlob = new Blob([bytes], { type: 'application/json' });
        Object.defineProperty(realBlob, 'lastModified', { value: entry.mtimeMs });
        Object.defineProperty(realBlob, 'name', { value: fname });
        return realBlob as unknown as File;
      },
      async createWritable() {
        let buf = '';
        return {
          async write(chunk: string | Blob | BufferSource) {
            if (typeof chunk === 'string') buf += chunk;
            else if (ArrayBuffer.isView(chunk)) buf += new TextDecoder().decode(chunk);
            else if (chunk instanceof ArrayBuffer) buf += new TextDecoder().decode(new Uint8Array(chunk));
            else if (chunk instanceof Blob) buf += await chunk.text();
          },
          async close() {
            clock += 250;
            files.set(fname, { content: buf, mtimeMs: clock });
          },
        };
      },
    });

    const handle: FsaDirectoryHandle = {
      kind: 'directory',
      name: dirName,
      async queryPermission() {
        queryCount += 1;
        return permState;
      },
      async requestPermission() {
        requestCount += 1;
        if (opts.onRequestPerm) {
          const next = await opts.onRequestPerm();
          permState = next;
          return next;
        }
        permState = 'granted';
        return permState;
      },
      async getFileHandle(fname: string, options?: { create?: boolean }) {
        if (!files.has(fname)) {
          if (!options?.create) {
            const e = new Error(`NotFoundError: ${fname}`);
            (e as { name: string }).name = 'NotFoundError';
            throw e;
          }
          files.set(fname, { content: '', mtimeMs: clock });
        }
        return makeSafStreamFileHandle(fname);
      },
      async getDirectoryHandle(sub: string) {
        return { ...handle, name: sub };
      },
      async removeEntry(fname: string) {
        files.delete(fname);
      },
      async *entries() {
        for (const k of files.keys()) {
          yield [k, makeSafStreamFileHandle(k)] as [string, FsaFileHandle];
        }
      },
    };

    return {
      handle,
      files,
      getPermState: () => permState,
      setPermState: (s: 'granted' | 'prompt' | 'denied') => {
        permState = s;
      },
      getQueryCount: () => queryCount,
      getRequestCount: () => requestCount,
      getReadCount: () => readCount,
    };
  };

  const remoteSeedFiles = {
    [AGENDA_INDEX_FILENAME]: {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      revision: 12,
      lastModified: '2026-12-03T09:00:00.000Z',
      activeAgendaId: 'equipe_terrain',
      agendas: [
        {
          agendaId: 'equipe_terrain',
          nom: 'Équipe Terrain',
          filename: 'agenda_equipe_terrain.json',
          elementCount: 2,
          updatedAt: '2026-12-03T09:00:00.000Z',
          revision: 12,
        },
      ],
    },
    'agenda_equipe_terrain.json': {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      agendaId: 'equipe_terrain',
      nom: 'Équipe Terrain',
      revision: 12,
      lastModified: '2026-12-03T09:00:00.000Z',
      parametres: buildTestParametres('Équipe Terrain'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Camille', nom: 'Martin' }],
      elements: [
        {
          id_element: 10,
          selection: false,
          titre_element: 'Élément principal synchronisé au démarrage',
          date_prevue: '2026-12-04',
          priorite: 'Urgent',
          statut: 'Active',
          recursif: false,
          duree_prevue: 45,
          duree_reelle: 0,
          id_responsable: 1,
          parentId: null,
        },
        {
          id_element: 11,
          selection: false,
          titre_element: 'Sous-élément synchronisé au démarrage',
          date_prevue: '2026-12-04',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 20,
          duree_reelle: 0,
          id_responsable: 1,
          parentId: 10,
        },
      ],
      refTables: createDefaultReferenceTables(),
    },
  };

  try {
    // =========================================================================
    // 1. Ouverture avec permission déjà accordée (`granted`) -> synchro immédiate complète
    // =========================================================================
    await StorageModeController.resetVault({ clearLocalMirror: true });
    memLs.clear();
    await OfflineDB.initAndLoad({
      agendaId: DEFAULT_INITIAL_AGENDA_ID,
      parametres: buildTestParametres(DEFAULT_INITIAL_AGENDA_NAME),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: '' }],
      elements: [],
      refTables: createDefaultReferenceTables(),
    });

    const dirGranted = makeSafVirtualDirectory('Mes-agendas_autonomes', remoteSeedFiles, {
      initialPerm: 'granted',
    });
    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => true,
      showDirectoryPicker: async () => dirGranted.handle,
    };

    const preAuthFsa = sharedStorageEngine.createCandidateFsaAdapter();
    await preAuthFsa.setDirectoryHandle(dirGranted.handle, false);
    await sharedStorageEngine.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, preAuthFsa);

    const startupGrantedRes = await StorageModeController.verifyStartupDirectoryAndInitialSync();
    assert.equal(startupGrantedRes.ok, true);
    assert.equal(startupGrantedRes.connected, true);
    assert.equal(startupGrantedRes.synced, true);
    assert.equal(startupGrantedRes.folderName, 'Mes-agendas_autonomes');
    assert.ok(dirGranted.getQueryCount() >= 1, 'queryPermission({ mode: readwrite }) doit être vérifié dès le démarrage');
    assert.ok(dirGranted.getReadCount() >= 2, 'index_agendas.json et agenda_[id].json doivent être lus immédiatement');
    assert.equal(OfflineDB.getActiveAgendaId(), 'equipe_terrain');
    assert.equal(OfflineDB.getAgenda('equipe_terrain')?.elements.length, 2);

    // =========================================================================
    // 2. Ouverture sans permission active (`prompt`) + piège geste utilisateur W3C FSA / Android SAF
    // =========================================================================
    await StorageModeController.resetVault({ clearLocalMirror: true });
    memLs.clear();
    await OfflineDB.initAndLoad({
      agendaId: DEFAULT_INITIAL_AGENDA_ID,
      parametres: buildTestParametres(DEFAULT_INITIAL_AGENDA_NAME),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: '' }],
      elements: [],
      refTables: createDefaultReferenceTables(),
    });

    let gestureWasActiveAtRequestMoment = false;
    const dirGestureTrap = makeSafVirtualDirectory('Drive_Virtuel_SAF', remoteSeedFiles, {
      initialPerm: 'prompt',
      onRequestPerm: () => {
        // Simule Chromium/Android SAF : hors geste utilisateur synchrone, requestPermission lève SecurityError
        if (!mockUserActivationActive) {
          const secErr = new Error("Failed to execute 'requestPermission': User activation is required.");
          (secErr as { name: string }).name = 'SecurityError';
          throw secErr;
        }
        gestureWasActiveAtRequestMoment = true;
        return 'granted';
      },
    });

    const fsaTrapAdapter = sharedStorageEngine.createCandidateFsaAdapter();
    await fsaTrapAdapter.setDirectoryHandle(dirGestureTrap.handle, false);
    await sharedStorageEngine.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, fsaTrapAdapter);

    mockUserActivationActive = false;
    const bootTrapRes = await StorageModeController.verifyStartupDirectoryAndInitialSync();
    assert.equal(bootTrapRes.ok, false);
    assert.equal(bootTrapRes.reasonCode, 'gesture_required');
    assert.ok(bootTrapRes.diagnosticTitle?.includes('Autorisation'));
    assert.ok(bootTrapRes.diagnosticMessage?.includes('éléments et sous-éléments'));
    assert.equal(/tâch/i.test(bootTrapRes.diagnosticMessage || ''), false);

    // L'utilisateur clique sur « Autoriser l'accès au dossier… » : le geste est actif uniquement sur la pile synchrone !
    // On désactive `mockUserActivationActive` dès le prochain microtask pour prouver que `requestPermission` a été appelé AVANT tout `await`.
    mockUserActivationActive = true;
    queueMicrotask(() => {
      mockUserActivationActive = false;
    });
    const grantAfterGestureRes = await StorageModeController.ensureExternalDirectoryOrServerConnected();
    assert.equal(
      gestureWasActiveAtRequestMoment,
      true,
      'requestPermission() doit être invoqué synchronement avant tout await pour préserver le geste utilisateur Android SAF'
    );
    assert.equal(grantAfterGestureRes.connected, true);
    assert.equal(grantAfterGestureRes.synced, true);
    assert.equal(grantAfterGestureRes.directoryName, 'Drive_Virtuel_SAF');
    assert.equal(OfflineDB.getActiveAgendaId(), 'equipe_terrain');
    assert.equal(OfflineDB.getAgenda('equipe_terrain')?.elements.length, 2);

    // =========================================================================
    // 3. Cas de refus (`AbortError`, `NotAllowedError`, `denied`) -> diagnostics français explicites
    // =========================================================================
    await StorageModeController.resetVault({ clearLocalMirror: true });
    memLs.clear();
    await sharedStorageEngine.configureAdapter({ mode: 'fsa' });

    // 3a. Annulation du sélecteur (`AbortError`)
    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => true,
      showDirectoryPicker: async () => {
        const abortErr = new Error('The user aborted a request.');
        (abortErr as { name: string }).name = 'AbortError';
        throw abortErr;
      },
    };
    const abortRes = await StorageModeController.ensureExternalDirectoryOrServerConnected();
    assert.equal(abortRes.connected, false);
    assert.equal(abortRes.reasonCode, 'user_cancelled');
    assert.ok(abortRes.errorMessage?.includes('Cause précise'));
    assert.ok(abortRes.errorMessage?.includes('Marche à suivre'));
    assert.equal(/tâch/i.test(abortRes.errorMessage || ''), false);

    // 3b. Refus explicite (`NotAllowedError` / permission `denied`)
    const dirDenied = makeSafVirtualDirectory('Dossier_Refuse', remoteSeedFiles, {
      initialPerm: 'denied',
    });
    const deniedAdapter = sharedStorageEngine.createCandidateFsaAdapter();
    await deniedAdapter.setDirectoryHandle(dirDenied.handle, false);
    await sharedStorageEngine.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, deniedAdapter);

    const deniedBootRes = await StorageModeController.verifyStartupDirectoryAndInitialSync();
    assert.equal(deniedBootRes.ok, false);
    assert.equal(deniedBootRes.reasonCode, 'permission_denied');
    assert.ok(deniedBootRes.diagnosticTitle?.includes('refusé'));
    assert.ok(deniedBootRes.diagnosticMessage?.includes('éléments et sous-éléments'));
    assert.equal(/tâch/i.test(deniedBootRes.diagnosticMessage || ''), false);

    // =========================================================================
    // 4. Mode dégradé propre sans boucle infinie + reconnexion manuelle fonctionnelle
    // =========================================================================
    await OfflineDB.initAndLoad({
      agendaId: DEFAULT_INITIAL_AGENDA_ID,
      parametres: buildTestParametres(DEFAULT_INITIAL_AGENDA_NAME),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: '' }],
      elements: [],
      refTables: createDefaultReferenceTables(),
    });

    let unexpectedPromptCount = 0;
    const dirPromptGuarded = makeSafVirtualDirectory('Dossier_Reconnexion_Manuelle', remoteSeedFiles, {
      initialPerm: 'prompt',
      onRequestPerm: () => {
        unexpectedPromptCount += 1;
        return 'granted';
      },
    });
    (globalThis as { window?: unknown }).window = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => true,
      showDirectoryPicker: async () => {
        unexpectedPromptCount += 1;
        return dirPromptGuarded.handle;
      },
    };
    const promptAdapter = sharedStorageEngine.createCandidateFsaAdapter();
    await promptAdapter.setDirectoryHandle(dirPromptGuarded.handle, false);
    await sharedStorageEngine.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, promptAdapter);

    // L'utilisateur ferme manuellement la modale de refus -> activation du mode dégradé de session
    StorageModeController.setDegradedLocalSession(true);
    assert.equal(StorageModeController.isDegradedLocalSession(), true);

    // Saisie locale d'un élément pendant le mode dégradé : conservé intégralement en mémoire locale, zéro prompt FSA
    mockUserActivationActive = true;
    await StorageModeController.prepareFsaUserGestureIfActive();
    await OfflineDB.saveActiveAgenda(
      DEFAULT_INITIAL_AGENDA_ID,
      {
        parametres: buildTestParametres(DEFAULT_INITIAL_AGENDA_NAME),
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Utilisateur', nom: '', role: '' }],
        elements: [
          {
            id_element: 77,
            selection: false,
            titre_element: 'Élément créé hors-ligne en mode dégradé',
            date_prevue: '2026-12-05',
            priorite: 'Normale',
            statut: 'Active',
            recursif: false,
            duree_prevue: 30,
            duree_reelle: 0,
            id_responsable: 1,
          } as AgendaElement,
        ],
        refTables: createDefaultReferenceTables(),
      },
      { immediate: true }
    );
    assert.equal(
      OfflineDB.getAgenda(DEFAULT_INITIAL_AGENDA_ID)?.elements[0]?.titre_element,
      'Élément créé hors-ligne en mode dégradé'
    );
    assert.equal(
      unexpectedPromptCount,
      0,
      'Aucune sauvegarde locale ni geste utilisateur ordinaire ne doit redéclencher requestPermission en mode dégradé'
    );

    // Reconnexion volontaire manuelle depuis le menu / l'en-tête : réinitialise le drapeau dégradé et synchronise tout
    const manualReconnectRes = await StorageModeController.ensureExternalDirectoryOrServerConnected();
    assert.equal(StorageModeController.isDegradedLocalSession(), false);
    assert.equal(unexpectedPromptCount, 1, 'La reconnexion volontaire relance bien la demande d’autorisation');
    assert.equal(manualReconnectRes.connected, true);
    assert.equal(manualReconnectRes.synced, true);
    assert.ok(
      OfflineDB.listAgendas().some((a) => a.agendaId === 'equipe_terrain'),
      'L’agenda du répertoire est synchronisé lors de la reconnexion manuelle'
    );
    assert.ok(
      OfflineDB.listAgendas().some((a) =>
        (OfflineDB.getAgenda(a.agendaId)?.elements || []).some(
          (el) => el.titre_element === 'Élément créé hors-ligne en mode dégradé'
        )
      ),
      'Aucune donnée locale créée en mode dégradé ne doit être perdue lors de la reconnexion'
    );
  } finally {
    await StorageModeController.resetVault({ clearLocalMirror: true }).catch(() => {});
    StorageModeController.setDegradedLocalSession(false);
    if (prevNavDesc) {
      Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    }
    if (prevWin === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWin;
    }
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevLs;
    }
  }
});

test('Prompt 3 — Alignement CSV/JSON : writeSafCompatibleCsvFile (BOM + repli racine SAF), exclusion des scans JSON et parité des 3 destinations', async () => {
  // 1. Parité exacte de nommage et d'horodatage entre JSON et CSV (individuel, global et export lisible)
  const fixedDate = new Date(2026, 11, 3, 14, 35, 0);
  const singleJsonName = buildTimestampedBackupArchiveFilename({
    agendaName: 'Équipe & Projets 2026',
    format: 'json',
    isGlobal: false,
    now: fixedDate,
  });
  const singleCsvName = buildTimestampedBackupArchiveFilename({
    agendaName: 'Équipe & Projets 2026',
    format: 'csv',
    isGlobal: false,
    now: fixedDate,
  });
  const globalJsonName = buildTimestampedBackupArchiveFilename({
    format: 'json',
    isGlobal: true,
    now: fixedDate,
  });
  const globalCsvName = buildTimestampedBackupArchiveFilename({
    format: 'csv',
    isGlobal: true,
    now: fixedDate,
  });
  const readableCsvName = buildTimestampedReadableExportFilename({
    agendaName: 'Équipe & Projets 2026',
    extension: 'csv',
    now: fixedDate,
  });

  assert.equal(singleJsonName, 'backup_equipe_projets_2026_2026-12-03_14-35.zip');
  assert.equal(singleCsvName, 'backup_equipe_projets_2026_2026-12-03_14-35_csv.zip');
  assert.equal(globalJsonName, 'backup_complet_2026-12-03_14-35.zip');
  assert.equal(globalCsvName, 'backup_complet_2026-12-03_14-35_csv.zip');
  assert.equal(readableCsvName, 'export_equipe_projets_2026_2026-12-03_14-35.csv');
  assert.equal(
    normalizeBackupZipArchiveFilename('backup_Travail_2026-12-03_14-35.zip', { format: 'csv' }),
    'backup_Travail_2026-12-03_14-35_csv.zip'
  );
  assert.equal(
    normalizeBackupZipArchiveFilename('backup_Travail_2026-12-03_14-35_csv.zip', { format: 'json' }),
    'backup_Travail_2026-12-03_14-35.zip'
  );

  // 2. Compatibilité Android SAF : writeSafCompatibleCsvFile garantit UTF-8 BOM et repli racine si sous-dossier bloqué
  const rootFiles = new Map<string, Uint8Array>();
  const makeMemoryFileHandle = (store: Map<string, Uint8Array>, fname: string): FsaFileHandle => ({
    kind: 'file',
    name: fname,
    async getFile() {
      const b = store.get(fname) || new Uint8Array(0);
      return new File([b as Uint8Array<ArrayBuffer>], fname, {
        type: 'text/csv;charset=utf-8',
        lastModified: 1700000000000,
      });
    },
    async createWritable() {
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
          } else if (data instanceof Blob) {
            chunks.push(new Uint8Array(await data.arrayBuffer()));
          }
        },
        async close() {
          const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
          const merged = new Uint8Array(total);
          let off = 0;
          for (const c of chunks) {
            merged.set(c, off);
            off += c.byteLength;
          }
          store.set(fname, merged);
        },
      };
    },
  });

  const safBlockedSubfolderDir: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'Drive_Virtuel_SAF',
    async queryPermission() {
      return 'granted';
    },
    async requestPermission() {
      return 'granted';
    },
    async getFileHandle(fname: string, opts?: { create?: boolean }) {
      if (!rootFiles.has(fname)) {
        if (!opts?.create) {
          const e = new Error('NotFoundError');
          (e as { name: string }).name = 'NotFoundError';
          throw e;
        }
        rootFiles.set(fname, new Uint8Array(0));
      }
      return makeMemoryFileHandle(rootFiles, fname);
    },
    async getDirectoryHandle(subName: string, opts?: { create?: boolean }) {
      if (opts?.create) {
        const safErr = new Error(
          `NotAllowedError: Android SAF virtual provider blocked directory creation (${subName})`
        );
        (safErr as { name: string }).name = 'NotAllowedError';
        throw safErr;
      }
      const nf = new Error('NotFoundError');
      (nf as { name: string }).name = 'NotFoundError';
      throw nf;
    },
    async removeEntry(fname: string) {
      rootFiles.delete(fname);
    },
    async *entries() {
      for (const fname of rootFiles.keys()) {
        yield [fname, makeMemoryFileHandle(rootFiles, fname)] as [string, FsaFileHandle];
      }
    },
  };

  const safCsvWriteRes = await writeSafCompatibleCsvFile(
    safBlockedSubfolderDir,
    readableCsvName,
    'ID;Titre\r\n1;Élément accentué éàç\r\n',
    { preferredSubdir: 'backups' }
  );
  assert.equal(
    safCsvWriteRes.savedInRootFallback,
    true,
    'Si le sous-dossier SAF est bloqué par isAndroidSafWriteBlockedError, writeSafCompatibleCsvFile doit replier à la racine virtuelle'
  );
  const writtenCsvBytes = rootFiles.get(readableCsvName);
  assert.ok(writtenCsvBytes && writtenCsvBytes.length > 3);
  assert.equal(writtenCsvBytes[0], 0xef);
  assert.equal(writtenCsvBytes[1], 0xbb);
  assert.equal(writtenCsvBytes[2], 0xbf);
  assert.ok(new TextDecoder('utf-8').decode(writtenCsvBytes).includes('Élément accentué éàç'));

  // 3. Vérification de non-confusion lors des scans JSON (`listAgendaJsonFiles`, `peekRemoteFileChanges`)
  const agendaPayload = JSON.stringify({
    schemaVersion: STORAGE_SCHEMA_VERSION,
    agendaId: 'travail',
    nom: 'Travail',
    revision: 1,
    lastModified: '2026-12-03T10:00:00.000Z',
    parametres: buildTestParametres('Travail'),
    personnes: [],
    elements: [],
    refTables: createDefaultReferenceTables(),
  });
  rootFiles.set('agenda_travail.json', new TextEncoder().encode(agendaPayload));
  rootFiles.set(singleCsvName, new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
  rootFiles.set(globalCsvName, new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
  rootFiles.set('elements.csv', writtenCsvBytes);

  const testEngine = new StorageEngine();
  const fsaAdapter = testEngine.createCandidateFsaAdapter();
  await fsaAdapter.setDirectoryHandle(safBlockedSubfolderDir, false);
  // Même si un override SAF writable_file_v1 pointe vers un .csv ou un .zip, peekRemoteFileChanges l'ignore
  (
    fsaAdapter as unknown as { writableFileHandleOverrides: Map<string, FsaFileHandle> }
  ).writableFileHandleOverrides.set(
    readableCsvName,
    makeMemoryFileHandle(rootFiles, readableCsvName)
  );
  (
    fsaAdapter as unknown as { writableFileHandleOverrides: Map<string, FsaFileHandle> }
  ).writableFileHandleOverrides.set(
    singleCsvName,
    makeMemoryFileHandle(rootFiles, singleCsvName)
  );

  await testEngine.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, fsaAdapter);
  const discoveredJson = await fsaAdapter.listAgendaJsonFiles();
  assert.deepEqual(
    discoveredJson,
    ['agenda_travail.json'],
    'Aucun fichier .csv ni archive *_csv.zip ne doit être confondu avec agenda_[id].json'
  );
  const peekedAfterCsvWrite = await fsaAdapter.peekRemoteFileChanges();
  assert.ok(peekedAfterCsvWrite);
  assert.deepEqual(
    Array.from(peekedAfterCsvWrite.keys()),
    ['agenda_travail.json'],
    'Les fichiers .csv et archives .zip (y compris overrides SAF) ne doivent jamais apparaître dans peekRemoteFileChanges'
  );

  // 4. Exécution séparée et exacte des 3 options (1 = download, 2 = server, 3 = both) pour CSV individuel et global
  const downloadedPayloads: Array<{ filename: string; bytes: Uint8Array }> = [];
  const backupMgr = new BackupZipManager({
    storageEngine: testEngine,
    downloadTrigger: (filename, bytes) => {
      downloadedPayloads.push({ filename, bytes: new Uint8Array(bytes) });
    },
  });

  const sampleCsvZip = await ZipLocalSync.exportAgendaZipWithBytes({
    agendaName: 'Travail',
    parametres: buildTestParametres('Travail'),
    elements: [
      {
        id_element: 1,
        selection: false,
        titre_element: 'Élément CSV test accents éèê',
        date_prevue: '2026-12-03',
        priorite: 'Normale',
        statut: 'Active',
        recursif: false,
        duree_prevue: 15,
        duree_reelle: 0,
        id_responsable: 1,
      },
    ],
    personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Alice', nom: 'Dupont', role: 'Interne' }],
    refTables: createDefaultReferenceTables(),
    skipBrowserDownload: true,
    now: fixedDate,
  });
  assert.equal(sampleCsvZip.filename, 'backup_travail_2026-12-03_14-35_csv.zip');

  // Option 1 (download) : téléchargement navigateur seul, aucune écriture distante
  rootFiles.delete(sampleCsvZip.filename);
  const opt1Res = await backupMgr.deliverCsvBackupArchive({
    filename: sampleCsvZip.filename,
    bytes: sampleCsvZip.bytes,
    destination: 'download',
  });
  assert.equal(opt1Res.downloaded, true);
  assert.equal(Boolean(opt1Res.serverMeta), false);
  assert.equal(downloadedPayloads.length, 1);
  assert.equal(rootFiles.has(sampleCsvZip.filename), false);

  // Option 2 (server) : écriture directe SAF/répertoire (avec repli racine SAF automatique si /backups/ bloqué), zéro téléchargement navigateur
  downloadedPayloads.length = 0;
  const opt2Res = await backupMgr.deliverCsvBackupArchive({
    filename: sampleCsvZip.filename,
    bytes: sampleCsvZip.bytes,
    destination: 'server',
  });
  assert.equal(opt2Res.downloaded, false);
  assert.equal(Boolean(opt2Res.serverMeta), true);
  assert.equal(downloadedPayloads.length, 0);
  assert.equal(
    rootFiles.has(sampleCsvZip.filename),
    true,
    'En cas de blocage SAF du sous-dossier /backups/, l’archive CSV est écrite à la racine virtuelle sans téléchargement navigateur'
  );

  // Option 3 (both) avec répertoire connecté : téléchargement navigateur + écriture distante simultanés
  downloadedPayloads.length = 0;
  const globalCsvExport = await ZipLocalSync.exportGlobalAgendasZip({
    agendas: [
      {
        agendaId: 'travail',
        nom: 'Travail',
        parametres: buildTestParametres('Travail'),
        personnes: [],
        elements: [],
        refTables: createDefaultReferenceTables(),
      },
    ],
    skipBrowserDownload: true,
    now: fixedDate,
  });
  assert.equal(globalCsvExport.filename, 'backup_complet_2026-12-03_14-35_csv.zip');
  const opt3Res = await backupMgr.deliverCsvBackupArchive({
    filename: globalCsvExport.filename,
    bytes: globalCsvExport.bytes,
    destination: 'both',
    isGlobal: true,
  });
  assert.equal(opt3Res.downloaded, true);
  assert.equal(Boolean(opt3Res.serverMeta), true);
  assert.equal(downloadedPayloads.length, 1);
  assert.equal(rootFiles.has(globalCsvExport.filename), true);

  // 5. Cas sans répertoire connecté / refus d'autorisation sur Option 2 vs Option 3
  const disconnectedEngine = new StorageEngine();
  const unconnectedFsa = disconnectedEngine.createCandidateFsaAdapter();
  await disconnectedEngine.configureAdapter({ mode: 'fsa' }, { mode: 'quick' }, unconnectedFsa);
  const disconnectedMgr = new BackupZipManager({
    storageEngine: disconnectedEngine,
    downloadTrigger: (filename, bytes) => {
      downloadedPayloads.push({ filename, bytes: new Uint8Array(bytes) });
    },
  });

  // Option 2 sans répertoire : lève une erreur explicite et ne déclenche AUCUN téléchargement navigateur
  downloadedPayloads.length = 0;
  await assert.rejects(
    async () => {
      await disconnectedMgr.deliverCsvBackupArchive({
        filename: sampleCsvZip.filename,
        bytes: sampleCsvZip.bytes,
        destination: 'server',
      });
    },
    /dossier|répertoire|autoris|permission|sélectionné/i
  );
  assert.equal(downloadedPayloads.length, 0);

  // Option 3 sans répertoire ou sur échec distant : préserve intégralement le téléchargement local + remonte serverWriteError
  downloadedPayloads.length = 0;
  const opt3FallbackRes = await disconnectedMgr.deliverCsvBackupArchive({
    filename: sampleCsvZip.filename,
    bytes: sampleCsvZip.bytes,
    destination: 'both',
  });
  assert.equal(
    opt3FallbackRes.downloaded,
    true,
    'En Option 3, la copie locale doit être téléchargée intégralement même si le répertoire distant échoue'
  );
  assert.equal(Boolean(opt3FallbackRes.serverMeta), false);
  assert.ok((opt3FallbackRes.serverWriteError || '').length > 0);
  assert.equal(downloadedPayloads.length, 1);
  assert.equal(downloadedPayloads[0].bytes.byteLength, sampleCsvZip.bytes.byteLength);
});

// ============================================================================
// LOT 2 — CONNEXION INDIVIDUELLE GOOGLE DRIVE PERSONNEL (BESOIN 4.1)
// ============================================================================

interface MockDriveStoredFile {
  id: string;
  name: string;
  parentId: string;
  mimeType: string;
  bytes: Uint8Array;
  modifiedTime: string;
}

interface MockDriveUserSpace {
  email: string;
  displayName: string;
  googleUserId: string;
  foldersById: Map<string, { id: string; name: string; parentId: string }>;
  filesById: Map<string, MockDriveStoredFile>;
}

function createMockPersonalGoogleDriveServer() {
  const tokenToAccountKey = new Map<string, string>();
  const accounts = new Map<string, MockDriveUserSpace>();
  const expiredTokens = new Set<string>();
  const revokedTokens: string[] = [];
  const requestLog: Array<{ method: string; url: string; token: string | null }> = [];
  let networkOffline = false;
  let seq = 1;

  function registerUserToken(params: {
    token: string;
    email: string;
    displayName: string;
    googleUserId: string;
  }): MockDriveUserSpace {
    const key = params.googleUserId;
    let space = accounts.get(key);
    if (!space) {
      space = {
        email: params.email,
        displayName: params.displayName,
        googleUserId: params.googleUserId,
        foldersById: new Map(),
        filesById: new Map(),
      };
      accounts.set(key, space);
    }
    tokenToAccountKey.set(params.token, key);
    expiredTokens.delete(params.token);
    return space;
  }

  function extractBearer(init?: RequestInit): string | null {
    const h = init?.headers;
    if (!h) return null;
    if (h instanceof Headers) {
      const raw = h.get('Authorization') || h.get('authorization');
      return raw?.startsWith('Bearer ') ? raw.slice(7).trim() : null;
    }
    if (Array.isArray(h)) {
      for (const [k, v] of h) {
        if (k.toLowerCase() === 'authorization' && v.startsWith('Bearer ')) {
          return v.slice(7).trim();
        }
      }
      return null;
    }
    const rec = h as Record<string, string>;
    const raw = rec.Authorization || rec.authorization;
    return typeof raw === 'string' && raw.startsWith('Bearer ') ? raw.slice(7).trim() : null;
  }

  async function readBodyBytes(body: BodyInit | null | undefined): Promise<Uint8Array> {
    if (!body) return new Uint8Array(0);
    if (typeof body === 'string') return new TextEncoder().encode(body);
    if (body instanceof Uint8Array) return new Uint8Array(body);
    if (body instanceof ArrayBuffer) return new Uint8Array(body);
    if (typeof Blob !== 'undefined' && body instanceof Blob) {
      return new Uint8Array(await body.arrayBuffer());
    }
    return new TextEncoder().encode(String(body));
  }

  function parseMultipartUpload(
    rawBytes: Uint8Array,
    contentType: string
  ): { metadata: { name: string; parents?: string[]; mimeType?: string }; payload: Uint8Array } {
    const boundaryMatch = contentType.match(/boundary=([^\s;]+)/i);
    const boundary = boundaryMatch ? boundaryMatch[1].replace(/^"+|"+$/g, '') : '';
    const rawText = new TextDecoder().decode(rawBytes);
    const contentParts = (boundary ? rawText.split(`--${boundary}`) : [rawText]).filter((p) =>
      p.includes('Content-Type:')
    );
    let metaJson = '{}';
    let fileText = '';
    if (contentParts.length >= 1) {
      const idx = contentParts[0].indexOf('\r\n\r\n');
      if (idx >= 0) {
        metaJson = contentParts[0].slice(idx + 4).replace(/\r\n$/g, '').trim();
      }
    }
    if (contentParts.length >= 2) {
      const idx = contentParts[1].indexOf('\r\n\r\n');
      if (idx >= 0) {
        fileText = contentParts[1].slice(idx + 4);
        if (fileText.endsWith('\r\n')) {
          fileText = fileText.slice(0, -2);
        }
      }
    }
    const metadata = JSON.parse(metaJson) as {
      name: string;
      parents?: string[];
      mimeType?: string;
    };
    return {
      metadata,
      payload: new TextEncoder().encode(fileText),
    };
  }

  const fetchImpl: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    const token = extractBearer(init);
    requestLog.push({ method, url, token });

    if (networkOffline) {
      throw new TypeError('Failed to fetch: network unreachable');
    }

    if (url.includes('oauth2.googleapis.com/revoke')) {
      const bodyTxt = new TextDecoder().decode(await readBodyBytes(init?.body));
      const params = new URLSearchParams(bodyTxt);
      const tok = params.get('token');
      if (tok) {
        revokedTokens.push(tok);
        expiredTokens.add(tok);
      }
      return new Response('{}', { status: 200 });
    }

    if (!token || expiredTokens.has(token) || !tokenToAccountKey.has(token)) {
      return new Response(
        JSON.stringify({
          error: { code: 401, message: 'Invalid Credentials', status: 'UNAUTHENTICATED' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const accountKey = tokenToAccountKey.get(token)!;
    const space = accounts.get(accountKey)!;

    if (url.includes('/drive/v3/about')) {
      return new Response(
        JSON.stringify({
          user: {
            displayName: space.displayName,
            emailAddress: space.email,
            permissionId: space.googleUserId,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Création multipart de fichier : POST /upload/drive/v3/files?uploadType=multipart
    if (method === 'POST' && url.includes('/upload/drive/v3/files')) {
      const headersRec = (init?.headers || {}) as Record<string, string>;
      const ct = headersRec['Content-Type'] || headersRec['content-type'] || '';
      const bodyBytes = await readBodyBytes(init?.body);
      const { metadata, payload } = parseMultipartUpload(bodyBytes, ct);
      const parentId = metadata.parents?.[0] || 'root';
      if (parentId !== 'root' && !space.foldersById.has(parentId)) {
        return new Response(
          JSON.stringify({ error: { code: 403, message: 'Cross-account folderId forbidden' } }),
          { status: 403 }
        );
      }
      const id = `file_${space.googleUserId}_${seq++}`;
      const stored: MockDriveStoredFile = {
        id,
        name: metadata.name,
        parentId,
        mimeType: metadata.mimeType || 'application/octet-stream',
        bytes: payload,
        modifiedTime: new Date().toISOString(),
      };
      space.filesById.set(id, stored);
      return new Response(JSON.stringify({ id, name: stored.name }), { status: 200 });
    }

    // Mise à jour d'un fichier existant : PATCH /upload/drive/v3/files/<id>?uploadType=media
    if (method === 'PATCH' && url.includes('/upload/drive/v3/files/')) {
      const match = url.match(/\/upload\/drive\/v3\/files\/([^/?]+)/);
      const fileId = match ? decodeURIComponent(match[1]) : '';
      const existing = space.filesById.get(fileId);
      if (!existing) {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'File not found in user Drive' } }),
          { status: 404 }
        );
      }
      existing.bytes = await readBodyBytes(init?.body);
      existing.modifiedTime = new Date(Date.now() + seq++).toISOString();
      return new Response(JSON.stringify({ id: existing.id, name: existing.name }), {
        status: 200,
      });
    }

    // Création de dossier : POST /drive/v3/files
    if (method === 'POST' && url.includes('/drive/v3/files')) {
      const rawTxt = new TextDecoder().decode(await readBodyBytes(init?.body));
      const parsed = JSON.parse(rawTxt) as {
        name: string;
        mimeType?: string;
        parents?: string[];
      };
      const parentId = parsed.parents?.[0] || 'root';
      if (parentId !== 'root' && !space.foldersById.has(parentId)) {
        return new Response(
          JSON.stringify({ error: { code: 403, message: 'Cross-account parent folder forbidden' } }),
          { status: 403 }
        );
      }
      const id = `folder_${space.googleUserId}_${parsed.name}_${seq++}`;
      space.foldersById.set(id, { id, name: parsed.name, parentId });
      return new Response(JSON.stringify({ id, name: parsed.name }), { status: 200 });
    }

    // Recherche / listage : GET /drive/v3/files?q=...
    if (method === 'GET' && url.includes('/drive/v3/files?')) {
      const parsedUrl = new URL(url);
      const q = parsedUrl.searchParams.get('q') || '';
      const parentMatch = q.match(/'([^']+)'\s+in\s+parents/);
      const nameMatch = q.match(/name\s*=\s*'([^']+)'/);
      const wantsFolder = q.includes("mimeType = 'application/vnd.google-apps.folder'");
      const parentId = parentMatch ? parentMatch[1] : 'root';

      if (parentId !== 'root' && !space.foldersById.has(parentId)) {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'Folder not owned by this user' } }),
          { status: 404 }
        );
      }

      if (wantsFolder) {
        const folders = Array.from(space.foldersById.values()).filter(
          (f) => f.parentId === parentId && (!nameMatch || f.name === nameMatch[1])
        );
        return new Response(JSON.stringify({ files: folders }), { status: 200 });
      }

      const files = Array.from(space.filesById.values())
        .filter((f) => f.parentId === parentId && (!nameMatch || f.name === nameMatch[1]))
        .map((f) => ({
          id: f.id,
          name: f.name,
          size: String(f.bytes.byteLength),
          modifiedTime: f.modifiedTime,
        }));
      return new Response(JSON.stringify({ files }), { status: 200 });
    }

    // Lecture binaire ou métadonnées d'un fichier : GET /drive/v3/files/<id>
    if (method === 'GET' && url.includes('/drive/v3/files/')) {
      const parsedUrl = new URL(url);
      const match = parsedUrl.pathname.match(/\/drive\/v3\/files\/([^/]+)$/);
      const fileId = match ? decodeURIComponent(match[1]) : '';
      const existing = space.filesById.get(fileId);
      if (!existing) {
        return new Response(JSON.stringify({ error: { code: 404, message: 'Not found' } }), {
          status: 404,
        });
      }
      if (parsedUrl.searchParams.get('alt') === 'media') {
        return new Response(existing.bytes.slice().buffer, {
          status: 200,
          headers: { 'Content-Type': existing.mimeType },
        });
      }
      return new Response(
        JSON.stringify({
          id: existing.id,
          name: existing.name,
          size: String(existing.bytes.byteLength),
          modifiedTime: existing.modifiedTime,
        }),
        { status: 200 }
      );
    }

    // Suppression : DELETE /drive/v3/files/<id>
    if (method === 'DELETE' && url.includes('/drive/v3/files/')) {
      const match = url.match(/\/drive\/v3\/files\/([^/?]+)/);
      const fileId = match ? decodeURIComponent(match[1]) : '';
      space.filesById.delete(fileId);
      return new Response('', { status: 204 });
    }

    return new Response(JSON.stringify({ files: [] }), { status: 200 });
  };

  return {
    fetchImpl,
    registerUserToken,
    expireToken: (tok: string) => expiredTokens.add(tok),
    setNetworkOffline: (offline: boolean) => {
      networkOffline = offline;
    },
    revokedTokens,
    requestLog,
    accounts,
  };
}

test('Lot 2 (§2.2 & §3.1) — Isolation stricte entre Utilisateur A et Utilisateur B : zéro fuite de jeton, de folderId ou d’agendas lors du basculement de compte', async () => {
  const prevFetch = globalThis.fetch;
  const mockDrive = createMockPersonalGoogleDriveServer();
  globalThis.fetch = mockDrive.fetchImpl;

  const engine = new StorageEngine();
  try {
    mockDrive.registerUserToken({
      token: 'tok_alice_secret_1',
      email: 'alice@drive.test',
      displayName: 'Alice Martin',
      googleUserId: 'uid_alice_01',
    });
    mockDrive.registerUserToken({
      token: 'tok_bob_secret_2',
      email: 'bob@drive.test',
      displayName: 'Bob Bernard',
      googleUserId: 'uid_bob_02',
    });

    // 1. Connexion de l'Utilisateur A (Alice) sur son répertoire virtuel personnel
    const connAlice = await engine.connectGoogleDriveAccount({
      accessToken: 'tok_alice_secret_1',
      rootFolderName: DEFAULT_PERSONAL_GDRIVE_FOLDER,
      persistence: { mode: 'quick' },
    });
    assert.equal(connAlice.sessionMeta.accountEmail, 'alice@drive.test');
    assert.equal(connAlice.sessionMeta.rootFolderName, 'Mes-agendas_autonomes');
    assert.ok(connAlice.sessionMeta.cachedRootFolderId?.includes('uid_alice_01'));
    const aliceProfileId = connAlice.sessionMeta.profileId;

    await engine.saveAgenda({
      agendaId: 'secret_alice',
      nom: 'Agenda Confidentiel Alice',
      parametres: buildTestParametres('Agenda Confidentiel Alice'),
      personnes: [],
      elements: [
        {
          id_element: 101,
          selection: false,
          titre_element: 'Élément privé Alice uniquement',
          date_prevue: '2026-12-05',
          priorite: 'Haute',
          statut: 'Active',
          recursif: false,
          duree_prevue: 30,
          duree_reelle: 0,
          id_responsable: 0,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });

    const aliceStatus = engine.getStatus();
    assert.equal(aliceStatus.connectedAccountEmail, 'alice@drive.test');
    assert.equal(aliceStatus.targetFolderName, 'Mes-agendas_autonomes');

    // 2. Connexion de l'Utilisateur B (Bob) sans saisir de profil manuel : cloisonnement automatique
    const logIndexBeforeBob = mockDrive.requestLog.length;
    const connBob = await engine.connectGoogleDriveAccount({
      accessToken: 'tok_bob_secret_2',
      rootFolderName: DEFAULT_PERSONAL_GDRIVE_FOLDER,
      persistence: { mode: 'quick' },
    });

    assert.equal(connBob.switchedProfile, true, 'Le passage d’Alice à Bob doit isoler le profil');
    assert.notEqual(connBob.sessionMeta.profileId, aliceProfileId);
    assert.equal(connBob.sessionMeta.accountEmail, 'bob@drive.test');
    assert.ok(connBob.sessionMeta.cachedRootFolderId?.includes('uid_bob_02'));
    assert.notEqual(
      connBob.sessionMeta.cachedRootFolderId,
      connAlice.sessionMeta.cachedRootFolderId,
      'Aucun folderId d’Alice ne doit être réutilisé pour Bob'
    );

    // Vérifie qu'aucune requête depuis l'arrivée de Bob n'utilise le jeton d'Alice ni son folderId
    const bobRequests = mockDrive.requestLog.slice(logIndexBeforeBob);
    assert.ok(bobRequests.length > 0);
    for (const req of bobRequests) {
      assert.notEqual(req.token, 'tok_alice_secret_1', 'Zéro fuite du jeton OAuth d’Alice');
      assert.equal(
        req.url.includes('uid_alice_01'),
        false,
        `Aucune URL de Bob ne doit référencer un identifiant Drive d’Alice (${req.url})`
      );
    }

    // Bob ne doit voir aucun agenda d'Alice ni en distant ni dans le miroir local
    const bobReadAliceAgenda = await engine.loadAgenda('secret_alice');
    assert.equal(
      bobReadAliceAgenda,
      null,
      'Les agendas locaux/synchronisés d’Alice doivent être invisibles pour Bob'
    );

    await engine.saveAgenda({
      agendaId: 'perso_bob',
      nom: 'Agenda Personnel Bob',
      parametres: buildTestParametres('Agenda Personnel Bob'),
      personnes: [],
      elements: [
        {
          id_element: 202,
          selection: false,
          titre_element: 'Élément exclusif Bob',
          date_prevue: '2026-12-06',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 45,
          duree_reelle: 0,
          id_responsable: 0,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });

    // 3. Retour sur le profil d'Alice : ses données sont intactes et isolées de celles de Bob
    const switchedBack = await engine.switchUserProfile(aliceProfileId);
    assert.equal(switchedBack.restoredCloudSession, true);
    assert.equal(switchedBack.sessionMeta?.accountEmail, 'alice@drive.test');

    const aliceDocReloaded = await engine.loadAgenda('secret_alice');
    assert.ok(aliceDocReloaded);
    assert.equal(aliceDocReloaded.elements.length, 1);
    assert.equal(aliceDocReloaded.elements[0].titre_element, 'Élément privé Alice uniquement');
    assert.equal(await engine.loadAgenda('perso_bob'), null);
  } finally {
    engine.dispose();
    globalThis.fetch = prevFetch;
  }
});

test('Lot 2 (§2.3, §2.4 & §3.2) — Cycle complet PC/Mac <-> Smartphone (fusion 3-voies), état de connexion/en-tête découplé et déconnexion conservant 100 % des données locales', async () => {
  const prevFetch = globalThis.fetch;
  const mockDrive = createMockPersonalGoogleDriveServer();
  globalThis.fetch = mockDrive.fetchImpl;

  const pcEngine = new StorageEngine();
  const smartphoneEngine = new StorageEngine();
  try {
    mockDrive.registerUserToken({
      token: 'tok_claire_pc',
      email: 'claire@drive.test',
      displayName: 'Claire Dupont',
      googleUserId: 'uid_claire_03',
    });
    mockDrive.registerUserToken({
      token: 'tok_claire_mobile',
      email: 'claire@drive.test',
      displayName: 'Claire Dupont',
      googleUserId: 'uid_claire_03',
    });

    // 1. Connexion PC et synchronisation initiale dans Mes-agendas_autonomes
    await pcEngine.connectGoogleDriveAccount({
      accessToken: 'tok_claire_pc',
      rootFolderName: DEFAULT_PERSONAL_GDRIVE_FOLDER,
      persistence: { mode: 'quick' },
    });

    const baseElement: AgendaElement = {
      id_element: 1,
      selection: false,
      titre_element: 'Élément partagé initial',
      date_prevue: '2026-12-05',
      priorite: 'Normale',
      statut: 'Active',
      recursif: false,
      duree_prevue: 20,
      duree_reelle: 0,
      id_responsable: 0,
      updatedAt: '2026-12-05T08:00:00.000Z',
    };

    const initialDoc = await pcEngine.saveAgenda({
      agendaId: 'equipe',
      nom: 'Agenda Multi-Appareils',
      parametres: buildTestParametres('Agenda Multi-Appareils'),
      personnes: [],
      elements: [baseElement],
      refTables: createDefaultReferenceTables(),
    });

    const pcStatus = pcEngine.getStatus();
    assert.equal(pcStatus.mode, 'cloud');
    assert.equal(pcStatus.connectedAccountEmail, 'claire@drive.test');
    assert.equal(pcStatus.targetFolderName, 'Mes-agendas_autonomes');
    assert.ok(pcStatus.lastSyncedAt, 'L’horodatage de dernière synchro doit être renseigné');
    assert.equal(pcStatus.badgeCode, 'synced');
    assert.equal(pcStatus.badgeColor, 'green');

    // Vérifie l'infobulle d'authentification et le découplage avec le badge de synchro
    const locDetails = resolveStorageLocationDetails('cloud', pcEngine.vault.getUnlockedConfig());
    assert.equal(locDetails.folderName, 'Mes-agendas_autonomes');
    assert.ok(locDetails.fullPath.includes('claire@drive.test'));
    const authTooltip = formatHeaderAuthTooltip({
      connected: true,
      mode: 'cloud',
      modeLabel: 'Google Drive',
      folderName: locDetails.folderName,
      fullPath: locDetails.fullPath,
    });
    assert.ok(authTooltip.includes('claire@drive.test'));
    assert.ok(authTooltip.includes('Mes-agendas_autonomes'));

    // 2. Smartphone (sans showDirectoryPicker) se connecte au même compte Google Drive personnel
    await smartphoneEngine.connectGoogleDriveAccount({
      accessToken: 'tok_claire_mobile',
      rootFolderName: DEFAULT_PERSONAL_GDRIVE_FOLDER,
      persistence: { mode: 'quick' },
    });

    const pulledOnMobileRes = await smartphoneEngine.readDirectFromAdapter<AgendaFileDocument>(
      buildAgendaJsonFilename('equipe')
    );
    assert.ok(pulledOnMobileRes?.data);
    assert.equal(pulledOnMobileRes.data.elements.length, 1);
    assert.equal(pulledOnMobileRes.data.elements[0].titre_element, 'Élément partagé initial');

    // Modifications concurrentes PC (+ élément #2) et Smartphone (+ élément #3) fusionnées en 3-voies
    const pcUpdated = await pcEngine.saveAgenda({
      agendaId: 'equipe',
      nom: 'Agenda Multi-Appareils',
      parametres: buildTestParametres('Agenda Multi-Appareils'),
      personnes: [],
      elements: [
        baseElement,
        {
          id_element: 2,
          uid: 'uid_pc_el_2',
          selection: false,
          titre_element: 'Élément créé sur PC',
          date_prevue: '2026-12-06',
          priorite: 'Haute',
          statut: 'Active',
          recursif: false,
          duree_prevue: 30,
          duree_reelle: 0,
          id_responsable: 0,
          updatedAt: '2026-12-05T08:10:00.000Z',
        },
      ],
      refTables: createDefaultReferenceTables(),
    });

    const mobileConcurrentElements: AgendaElement[] = [
      ...initialDoc.elements,
      {
        id_element: 3,
        uid: 'uid_mobile_el_3',
        selection: false,
        titre_element: 'Élément créé sur Smartphone',
        date_prevue: '2026-12-07',
        priorite: 'Normale',
        statut: 'Active',
        recursif: false,
        duree_prevue: 15,
        duree_reelle: 0,
        id_responsable: 0,
        updatedAt: '2026-12-05T08:12:00.000Z',
      },
    ];

    const remoteLatestRes = await smartphoneEngine.readDirectFromAdapter<AgendaFileDocument>(
      buildAgendaJsonFilename('equipe')
    );
    assert.ok(remoteLatestRes?.data);
    const remoteLatestOnMobile = remoteLatestRes.data;
    const { merged: merged3Way } = mergeAgendaStateForRemoteSync(
      {
        elements: mobileConcurrentElements,
        personnes: [],
        parametres: buildTestParametres('Agenda Multi-Appareils'),
        refTables: createDefaultReferenceTables(),
      },
      {
        elements: remoteLatestOnMobile.elements,
        personnes: remoteLatestOnMobile.personnes,
        parametres: remoteLatestOnMobile.parametres,
        refTables: remoteLatestOnMobile.refTables,
      },
      true
    );

    assert.equal(merged3Way.elements.length, 3);
    await smartphoneEngine.saveAgenda({
      agendaId: 'equipe',
      nom: 'Agenda Multi-Appareils',
      parametres: merged3Way.parametres,
      personnes: merged3Way.personnes,
      elements: merged3Way.elements,
      refTables: merged3Way.refTables,
      revision: pcUpdated.revision,
    });

    const finalSyncedRes = await pcEngine.readDirectFromAdapter<AgendaFileDocument>(
      buildAgendaJsonFilename('equipe')
    );
    assert.ok(finalSyncedRes?.data);
    assert.deepEqual(
      finalSyncedRes.data.elements.map((e) => e.titre_element).sort(),
      ['Élément créé sur PC', 'Élément créé sur Smartphone', 'Élément partagé initial']
    );

    // 3. Déconnexion sur Smartphone : révocation OAuth + suppression des jetons locaux + 100 % des données locales intactes
    const discRes = await smartphoneEngine.disconnectGoogleDriveAccount({
      fallbackMode: 'browser',
    });
    assert.equal(discRes.revokedOnline, true);
    assert.ok(mockDrive.revokedTokens.includes('tok_claire_mobile'));
    assert.equal(smartphoneEngine.getGoogleDriveSessionMeta(), null);
    assert.equal(smartphoneEngine.getStatus().connectedAccountEmail ?? null, null);

    const localAfterDisconnect = await smartphoneEngine.loadAgenda('equipe');
    assert.ok(
      localAfterDisconnect,
      'Les agendas locaux ne doivent jamais être supprimés lors de la déconnexion Google Drive'
    );
    assert.equal(localAfterDisconnect.elements.length, 3);
  } finally {
    pcEngine.dispose();
    smartphoneEngine.dispose();
    globalThis.fetch = prevFetch;
  }
});

test('Lot 2 (§2.5 & §3.3) — Expiration de jeton (HTTP 401) et coupure réseau : zéro perte locale, zéro boucle infinie et reprise après ré-authentification', async () => {
  const prevFetch = globalThis.fetch;
  const mockDrive = createMockPersonalGoogleDriveServer();
  globalThis.fetch = mockDrive.fetchImpl;

  const engine = new StorageEngine();
  try {
    mockDrive.registerUserToken({
      token: 'tok_david_initial',
      email: 'david@drive.test',
      displayName: 'David Moreau',
      googleUserId: 'uid_david_04',
    });

    await engine.connectGoogleDriveAccount({
      accessToken: 'tok_david_initial',
      rootFolderName: DEFAULT_PERSONAL_GDRIVE_FOLDER,
      persistence: { mode: 'quick' },
    });

    await engine.saveAgenda({
      agendaId: 'missions',
      nom: 'Missions David',
      parametres: buildTestParametres('Missions David'),
      personnes: [],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Élément synchronisé avant expiration',
          date_prevue: '2026-12-05',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 25,
          duree_reelle: 0,
          id_responsable: 0,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });
    assert.equal(engine.getStatus().authRenewalRequired, false);

    // 1. Simulation d'expiration du jeton OAuth (HTTP 401 Invalid Credentials)
    mockDrive.expireToken('tok_david_initial');

    await engine.saveAgenda({
      agendaId: 'missions',
      nom: 'Missions David',
      parametres: buildTestParametres('Missions David'),
      personnes: [],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Élément synchronisé avant expiration',
          date_prevue: '2026-12-05',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 25,
          duree_reelle: 0,
          id_responsable: 0,
        },
        {
          id_element: 2,
          selection: false,
          titre_element: 'Élément sauvegardé malgré HTTP 401',
          date_prevue: '2026-12-06',
          priorite: 'Haute',
          statut: 'Active',
          recursif: false,
          duree_prevue: 40,
          duree_reelle: 0,
          id_responsable: 0,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });

    const expiredStatus = engine.getStatus();
    assert.equal(expiredStatus.authRenewalRequired, true, 'L’état d’expiration OAuth doit être signalé');
    assert.equal(expiredStatus.badgeCode, 'offline_pending');
    assert.equal(expiredStatus.badgeColor, 'orange');
    assert.ok((expiredStatus.authRenewalMessage || '').length > 0);
    assert.ok(expiredStatus.pendingCount >= 1, 'L’écriture locale doit être mise en file d’attente');

    // Vérifie l'absence totale de boucle infinie de requêtes tant que authRenewalRequired est actif
    const requestsAfter401 = mockDrive.requestLog.length;
    await engine.flushPendingSyncQueue();
    await engine.flushPendingSyncQueue();
    await engine.peekAdapterChanges();
    await engine.checkFileTimestampChanged(buildAgendaJsonFilename('missions'));
    assert.equal(
      mockDrive.requestLog.length,
      requestsAfter401,
      'Aucune boucle de requêtes réseau ne doit se produire tant que le jeton expiré n’est pas renouvelé'
    );

    // 2. Simulation de coupure réseau complète : ajout d'un 3e élément conservé à 100 % en local
    mockDrive.setNetworkOffline(true);
    await engine.saveAgenda({
      agendaId: 'missions',
      nom: 'Missions David',
      parametres: buildTestParametres('Missions David'),
      personnes: [],
      elements: [
        {
          id_element: 1,
          selection: false,
          titre_element: 'Élément synchronisé avant expiration',
          date_prevue: '2026-12-05',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 25,
          duree_reelle: 0,
          id_responsable: 0,
        },
        {
          id_element: 2,
          selection: false,
          titre_element: 'Élément sauvegardé malgré HTTP 401',
          date_prevue: '2026-12-06',
          priorite: 'Haute',
          statut: 'Active',
          recursif: false,
          duree_prevue: 40,
          duree_reelle: 0,
          id_responsable: 0,
        },
        {
          id_element: 3,
          selection: false,
          titre_element: 'Élément ajouté hors-ligne',
          date_prevue: '2026-12-07',
          priorite: 'Normale',
          statut: 'Active',
          recursif: false,
          duree_prevue: 15,
          duree_reelle: 0,
          id_responsable: 0,
        },
      ],
      refTables: createDefaultReferenceTables(),
    });

    const localPreserved = await engine.loadAgenda('missions');
    assert.ok(localPreserved);
    assert.equal(localPreserved.elements.length, 3, '100 % des modifications locales sont préservées');

    // 3. Retour du réseau et reconnexion OAuth avec un nouveau jeton valide : reprise sans perte
    mockDrive.setNetworkOffline(false);
    mockDrive.registerUserToken({
      token: 'tok_david_renewed',
      email: 'david@drive.test',
      displayName: 'David Moreau',
      googleUserId: 'uid_david_04',
    });

    await engine.reconnectGoogleDriveAccount({
      accessToken: 'tok_david_renewed',
      persistence: { mode: 'quick' },
    });
    const flushAfterRenew = await engine.flushPendingSyncQueue();
    assert.equal(flushAfterRenew.remaining, 0);

    const recoveredStatus = engine.getStatus();
    assert.equal(recoveredStatus.authRenewalRequired, false);
    assert.equal(recoveredStatus.pendingCount, 0);
    assert.equal(recoveredStatus.badgeCode, 'synced');

    const remoteVerifyRes = await engine.readDirectFromAdapter<AgendaFileDocument>(
      buildAgendaJsonFilename('missions')
    );
    assert.ok(remoteVerifyRes?.data);
    assert.equal(remoteVerifyRes.data.elements.length, 3);
    assert.deepEqual(
      remoteVerifyRes.data.elements.map((e) => e.titre_element),
      [
        'Élément synchronisé avant expiration',
        'Élément sauvegardé malgré HTTP 401',
        'Élément ajouté hors-ligne',
      ]
    );
  } finally {
    engine.dispose();
    globalThis.fetch = prevFetch;
  }
});

test('Lot 2 (§3.4) — Non-régression des primitives W3C FSA / Android SAF et absence stricte de balise script littérale dans les modules src/**/*.ts', async () => {
  // 1. Scan intégral des modules applicatifs src/**/*.ts (hors tests) + ce fichier de test
  const forbiddenOpen = `<${'scr' + 'ipt'}`;
  const forbiddenClose = `</${'scr' + 'ipt'}`;
  const srcRoot = path.resolve(process.cwd(), 'src');

  const appTsFiles = [
    ...collectNonTestSrcFiles(srcRoot, ['.ts']),
    path.resolve(process.cwd(), 'src', '__tests__', 'storageConnection.test.ts'),
  ];
  assert.ok(appTsFiles.length >= 25);
  for (const filePath of appTsFiles) {
    const content = fs.readFileSync(filePath, 'utf8');
    const lower = content.toLowerCase();
    assert.equal(
      lower.includes(forbiddenOpen),
      false,
      `Sous-chaîne interdite détectée dans ${path.relative(process.cwd(), filePath)}`
    );
    assert.equal(
      lower.includes(forbiddenClose),
      false,
      `Sous-chaîne fermante interdite détectée dans ${path.relative(process.cwd(), filePath)}`
    );
    const relPosix = path.relative(process.cwd(), filePath).split(path.sep).join('/');
    const forbiddenStoreWord = 'fire' + 'store';
    const forbiddenBaseWord = 'fire' + 'base';
    assert.equal(
      lower.includes(forbiddenStoreWord),
      false,
      `Dépendance distante interdite détectée dans ${relPosix}`
    );
    if (relPosix !== 'src/storage/connection/googleWorkspaceAuth.ts') {
      assert.equal(
        lower.includes(forbiddenBaseWord),
        false,
        `Dépendance d'authentification hors module isolé détectée dans ${relPosix}`
      );
    }
  }

  // 2. Non-régression des primitives SAF de lecture (readSafCompatibleBytes / readSafCompatibleText)
  const samplePayload = JSON.stringify({ nom: 'Test SAF Google Drive Virtuel', elements: [] });
  const blob = new Blob([samplePayload], { type: 'application/json' });
  const readBytes = await readSafCompatibleBytes(blob);
  assert.equal(new TextDecoder().decode(readBytes), samplePayload);
  const readTxt = await readSafCompatibleText(blob);
  assert.equal(readTxt, samplePayload);
});

test('Lot 2 (§3.5) — Authentification Google directe en 1 clic : cache jeton en mémoire vive uniquement et purge immédiate au changement de profil ou à la déconnexion', async () => {
  assert.deepEqual([...SCOPES], ['https://www.googleapis.com/auth/drive']);
  assert.equal(getGoogleWorkspaceAccessToken(), null);

  setGoogleWorkspaceSignInOverrideForTests(async (opts) => ({
    accessToken: `tok_1click_${opts?.loginHintEmail || 'dneuwels'}`,
    tokenExpiresAt: Date.now() + 3600_000,
    email: opts?.loginHintEmail || 'dneuwels@gmail.com',
    displayName: 'Utilisateur Gmail',
    googleUserId: 'uid_dneuwels_1',
  }));

  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input);
    if (u.includes('/drive/v3/about')) {
      return new Response(
        JSON.stringify({
          user: {
            emailAddress: 'dneuwels@gmail.com',
            displayName: 'Utilisateur Gmail',
            permissionId: 'uid_dneuwels_1',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/drive/v3/files') && !u.includes('upload')) {
      return new Response(JSON.stringify({ files: [{ id: 'root_1click_id', name: 'Mes-agendas_autonomes' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  try {
    const popupRes = await signInWithGoogleWorkspacePopup();
    assert.equal(popupRes.email, 'dneuwels@gmail.com');
    assert.equal(getGoogleWorkspaceAccessToken(), 'tok_1click_dneuwels');

    const engine = new StorageEngine();
    await engine.connectGoogleDriveAccount({
      accessToken: popupRes.accessToken,
      tokenExpiresAt: popupRes.tokenExpiresAt,
      rootFolderName: 'Mes-agendas_autonomes',
    });
    assert.equal(engine.getStatus().connectedAccountEmail, 'dneuwels@gmail.com');

    // Changement de profil -> purge immédiate du jeton 1-clic en mémoire vive
    await engine.switchUserProfile('autre_profil');
    assert.equal(getGoogleWorkspaceAccessToken(), null);

    // Reconnexion puis déconnexion explicite -> purge immédiate en mémoire vive
    const popupRes2 = await signInWithGoogleWorkspacePopup({ loginHintEmail: 'dneuwels@gmail.com' });
    assert.equal(getGoogleWorkspaceAccessToken(), 'tok_1click_dneuwels@gmail.com');
    await engine.switchUserProfile('default');
    await engine.disconnectGoogleDriveAccount();
    assert.equal(getGoogleWorkspaceAccessToken(), null);
  } finally {
    globalThis.fetch = prevFetch;
    setGoogleWorkspaceSignInOverrideForTests(null);
  }
});

