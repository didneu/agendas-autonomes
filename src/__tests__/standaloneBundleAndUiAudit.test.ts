import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MemoryLocalStorage,
  buildTestParametres,
  collectNonTestSrcFiles,
  readIndexHtmlWithStyles,
  readIndexHtmlWithStylesAndUi,
  readStorageEngineSources,
  readUiModulesSources,
} from './testHelpers.ts';
import {
  APP_VERSION,
  createDefaultReferenceTables,
  type Parametres,
  type AgendaElement,
} from '../logic';
import { ZipLocalSync } from '../zipLocalSync';
import {
  AGENDA_INDEX_FILENAME,
  FsaStorageAdapter,
  STORAGE_SCHEMA_VERSION,
  StorageEngine,
  StorageEngineError,
  appPowerGovernor,
  buildAgendaJsonFilename,
  type FsaDirectoryHandle,
  type FsaFileHandle,
} from '../storageEngine';
import {
  GoogleSheetsHybridEngine,
  NativeZipEngine,
} from '../autonomousEngines';
import {
  CLAY_ICON_SPECS,
  CLAY_SHARED_DEFS_SVG,
  clayIconSvg,
  type ClayIconCode,
} from '../ui/core/clay3dIcons';
import { StorageModeController } from '../storageModeController';
import { storageEngine as sharedStorageEngine } from '../standaloneCore';
import OfflineDB from '../offlineStorage';
import { appActivityTracker } from '../activityTracker';
import { ACTIVE_IO_TOOLTIP, updateHeaderSyncBadge } from '../pwaManager';


test('Étape 4 — Interface terminology uses « élément / sous-élément » with French agreements while preserving full technical backward compatibility', () => {
  const stripCodeComments = (src: string): string =>
    src
      .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
      .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
      .replace(/(^|\s)\/\/.*$/gm, '$1');

  const rootDir = process.cwd();
  const filesToAudit = [
    path.resolve(rootDir, 'index.html'),
    ...collectNonTestSrcFiles(path.resolve(rootDir, 'src'), ['.ts', '.tsx', '.css']),
  ];

  for (const filePath of filesToAudit) {
    const clean = stripCodeComments(fs.readFileSync(filePath, 'utf8'));
    assert.equal(
      /tâch/i.test(clean),
      false,
      `Aucune occurrence visible de « élément / sous-élément » ne doit subsister hors commentaires dans ${path.basename(filePath)}`
    );
    assert.equal(
      /\b(une|la|cette|aucune|nouvelle|toutes\s+les)\s+(sous-)?éléments?\b/i.test(clean),
      false,
      `Aucun accord féminin erroné devant « élément / sous-élément » dans ${path.basename(filePath)}`
    );
  }

  const indexHtml = stripCodeComments(
    `${fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8')}\n${readUiModulesSources(rootDir)}`
  );
  assert.ok(indexHtml.includes('Nouvel élément'));
  assert.ok(indexHtml.includes('Nouveau sous-élément'));
  assert.ok(indexHtml.includes('Élément parent'));
  assert.ok(indexHtml.includes('(Aucun — Élément racine)'));
  assert.ok(indexHtml.includes('Dicter un élément vocal'));
  assert.ok(indexHtml.includes('Aucun élément valide sélectionné'));
  assert.ok(indexHtml.includes('Aucun élément ne correspond'));

  // Rétrocompatibilité technique impérative : clés JSON, DOM IDs et noms de fichiers d'export préservés
  assert.ok(indexHtml.includes('elements.csv'));
  assert.ok(indexHtml.includes('titre_element'));
  assert.ok(indexHtml.includes('parent_element_id'));
  assert.ok(indexHtml.includes('id_element'));
  assert.ok(indexHtml.includes('nb_max_elements_jour'));

  // Vérification de l'import tableur rétrocompatible (anciens en-têtes « Tâche » + nouveaux en-têtes « Élément »)
  const hybridEngine = new GoogleSheetsHybridEngine({
    storageEngine: new StorageEngine(),
    protocolOverride: 'file:',
  });
  const legacyCsv = '\uFEFFID Tâche;Titre de la tâche;Tâche parente;Date prévue\n1;Acheter du lait;;2026-11-20\n2;Briques bio;1;2026-11-20\n';
  const newCsv = "\uFEFFID Élément;Titre de l'élément;Élément parent;Date prévue\n10;Réunion client;;2026-11-21\n";

  return (async () => {
    const legInspected = await hybridEngine.inspectLocalSpreadsheet({
      name: 'taches.csv',
      bytes: new TextEncoder().encode(legacyCsv),
    });
    assert.equal(legInspected.detectedMapping['ID Tâche'], 'id_element');
    assert.equal(legInspected.detectedMapping['Titre de la tâche'], 'titre_element');
    assert.equal(legInspected.detectedMapping['Tâche parente'], 'parentId');

    const newInspected = await hybridEngine.inspectLocalSpreadsheet({
      name: 'elements.csv',
      bytes: new TextEncoder().encode(newCsv),
    });
    assert.equal(newInspected.detectedMapping['ID Élément'], 'id_element');
    assert.equal(newInspected.detectedMapping["Titre de l'élément"], 'titre_element');
    assert.equal(newInspected.detectedMapping['Élément parent'], 'parentId');
  })();
});

test('Interface HTML v1.7.1.7 : suppression totale des zooms survol/tactile, mise en page colonne du Cadre 1, verrouillage grisé des options non testées, et 4 choix d’arbitrage de conflit', () => {
  const html = readIndexHtmlWithStylesAndUi(process.cwd());
  // 1. Aucun zoom au survol / focus / toucher (dimensions strictement fixes)
  assert.doesNotMatch(html, /transform:\s*scale\(1\.07\)/);
  assert.doesNotMatch(html, /transform:\s*scale\(1\.14\)/);
  assert.doesNotMatch(html, /transform:\s*scale\(0\.97\)/);
  assert.doesNotMatch(html, /translateY\(-1px\)/);
  assert.match(html, /transform:\s*none\s*!important/);

  // 2. Cadre 1 (#storage-active-status-box) en colonne verticale + texte en paragraphe pleine largeur + 2 boutons en dessous
  assert.match(html, /#storage-active-status-box\s*\{[\s\S]*?flex-direction:\s*column;/);
  assert.match(html, /#storage-active-summary-text\s*\{[\s\S]*?display:\s*block;[\s\S]*?width:\s*100%;[\s\S]*?white-space:\s*normal;[\s\S]*?word-break:\s*normal;/);
  assert.match(html, /class="storage-status-actions"[\s\S]*?id="btn-restore-storage-auth"[\s\S]*?id="btn-storage-sync-now"/);

  // 3. Verrouillage et mise en grisé des modes non testés + Cadre 2 Coffre-fort + entrées de menu associées
  assert.match(html, /\.is-untested-option-locked\s*\{[\s\S]*?opacity:\s*0\.45\s*!important;[\s\S]*?filter:\s*grayscale\(100%\)\s*!important;[\s\S]*?pointer-events:\s*none\s*!important;/);
  assert.match(html, /Bientôt disponible \/ En cours de validation/);
  assert.match(html, /id="storage-vault-frame-2"[^>]*class="[^"]*is-untested-option-locked[^"]*"/);
  assert.match(html, /class="[^"]*is-untested-option-locked[^"]*"[^>]*id="btn-header-vault-lock"[^>]*disabled/);
  assert.match(html, /class="[^"]*is-untested-option-locked[^"]*"[^>]*id="menu-btn-export-gsheet"[^>]*disabled/);
  assert.match(html, /class="[^"]*is-untested-option-locked[^"]*"[^>]*id="menu-btn-import-gsheet"[^>]*disabled/);
  assert.match(html, /aria-selected="true"[^>]*data-storage-mode-tab="fsa"/);

  // 4. Modale de conflit multi-appareils à 4 options d'arbitrage
  assert.match(html, /id="btn-conflict-wait-retry"/);
  assert.match(html, /id="btn-conflict-use-remote"/);
  assert.match(html, /id="btn-conflict-duplicate-copy"/);
  assert.match(html, /id="btn-conflict-overwrite-remote"/);

  // 5. Préservation des contrôles existants
  assert.match(html, /aspect-ratio:\s*1\s*\/\s*1\s*!important/);
  assert.match(html, /id="param-form-view-font-family"/);
  assert.match(html, /id="param-form-view-font-size"/);
  assert.match(html, /id="btn-header-font-size"/);
  assert.match(html, /id="auth-renewal-banner"/);
  assert.match(html, /Rétablir l'autorisation/);
  assert.match(html, /window\.StandaloneStorage\.autoConnectAndSync\(\)/);
});

test('Interface HTML : Jour précédant dans Vue de la Journée, icônes animées sans libellé positionnées au-dessus de Synchro & Pliage menu, et cadres d’éléments compacts', () => {
  const html = readIndexHtmlWithStylesAndUi(process.cwd());

  // 1. "Jour précédant" dans l'entête de la vue de la journée (avec icône Clay 3D Satiné 30B)
  assert.match(
    html,
    /id="btn-day-prev"[^>]*data-btn-icon-only="1"[^>]*title="Jour précédant"[^>]*aria-label="Jour précédant"[^>]*><svg[^>]*data-clay-icon="30B"[^>]*>[\s\S]*?<\/svg><\/button>/
  );
  assert.doesNotMatch(html, /Journée précédente/);

  // 2. Centralisation exclusive des animations d'activité sur #header-sync-badge (.is-io-active) et aucune animation sur #btn-header-auth
  assert.doesNotMatch(html, /id="app-busy-hourglass-label"/);
  assert.doesNotMatch(html, /id="app-io-indicator-label"/);
  assert.match(html, /\.header-connection-box\s*\{[\s\S]*?animation:\s*none\s*!important;/);
  assert.match(html, /\.header-sync-badge\.is-io-active[\s\S]*?\.sync-status-dot[\s\S]*?animation:\s*headerSync(?:Io)?Spin/);

  // 3. Vérification unique au démarrage (aucun appel à monitor.startPolling dans index.html)
  assert.match(html, /monitor\.checkOnceAtStartup\(\)/);
  assert.doesNotMatch(html, /monitor\.startPolling\(/);

  // 4. Hauteur des cadres d'éléments + bouton hdr-frame-height suivi en dernière position par hdr-font-size dans #header-row-3-left + sauvegarde dans Paramètres
  assert.match(html, /\.element-card\s*\{[\s\S]*?padding:\s*var\(--elem-card-py,\s*3px\)\s+var\(--elem-card-px,\s*8px\);/);
  assert.match(html, /\.daily-element-item\s*\{[\s\S]*?padding:\s*var\(--elem-card-py,\s*3px\)\s+var\(--elem-card-px,\s*8px\);/);
  assert.match(html, /\.element-row-top\s*\{[\s\S]*?min-height:\s*var\(--elem-row-min-h,\s*20px\);/);
  assert.match(html, /\.daily-element-title-row\s*\{[\s\S]*?min-height:\s*var\(--elem-row-min-h,\s*20px\);/);
  assert.match(html, /\.cal-day-cell\s+\.cal-element-chip\s*\{[\s\S]*?padding:\s*var\(--cal-chip-py,\s*2px\)\s+var\(--cal-chip-px,\s*5px\)\s*!important;/);
  assert.match(html, /id="header-row-3-left"[\s\S]*?id="btn-header-dnd-nesting"[\s\S]*?id="btn-header-succinct-tree"[\s\S]*?id="btn-header-toggle-expand-all"[\s\S]*?id="header-frame-height-wrap"[^>]*data-menu-item-id="hdr-frame-height"[\s\S]*?id="header-font-size-wrap"[^>]*data-menu-item-id="hdr-font-size"[\s\S]*?id="btn-header-display-sizes"[^>]*data-menu-item-id="hdr-display-sizes"[\s\S]*?<\/button>\s*<\/div>/);
  assert.match(html, /id="param-form-frame-height"/);
});

test('Indicateurs d’en-tête FSA (#header-sync-badge & #btn-header-auth) : animation I/O centralisée, validation JSON assouplie et réinitialisation complète au vert après succès', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevWin = (globalThis as { window?: unknown }).window;
  const prevDoc = (globalThis as { document?: unknown }).document;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  // Mini DOM léger pour #btn-header-auth et #header-sync-badge
  function makeMockElement(id: string, initialClasses: string[]) {
    const classSet = new Set(initialClasses);
    const attrs = new Map<string, string>();
    const children: unknown[] = [];
    const classList = {
      add: (...cls: string[]) => cls.forEach((c) => classSet.add(c)),
      remove: (...cls: string[]) => cls.forEach((c) => classSet.delete(c)),
      toggle: (c: string, force?: boolean) => {
        const next = force === undefined ? !classSet.has(c) : Boolean(force);
        if (next) classSet.add(c);
        else classSet.delete(c);
        return next;
      },
      contains: (c: string) => classSet.has(c),
    };
    return {
      id,
      title: '',
      textContent: '',
      classList,
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      querySelector: (sel: string) => (sel === '.sync-status-dot' ? children[0] || null : null),
      append: (child: unknown) => children.push(child),
    };
  }

  const authBtn = makeMockElement('btn-header-auth', ['header-connection-box', 'is-auth-disconnected']);
  const syncBadge = makeMockElement('header-sync-badge', ['header-sync-badge', 'sync-unsynced', 'sync-error']);
  syncBadge.append(makeMockElement('dot', ['sync-status-dot']));

  (globalThis as { document?: unknown }).document = {
    getElementById: (id: string) => (id === 'btn-header-auth' ? authBtn : id === 'header-sync-badge' ? syncBadge : null),
    querySelectorAll: (sel: string) => (sel.includes('header-sync-badge') ? [syncBadge] : []),
    createElement: () => makeMockElement('dot', ['sync-status-dot']),
  };
  (globalThis as { window?: unknown }).window = {
    isSecureContext: true,
    OfflineDB,
    dispatchEvent: () => true,
    addEventListener: () => {},
  };

  const diskFiles = new Map<string, { content: string; mtimeMs: number }>();
  let clockMs = 1_765_000_000_000;

  // Fichiers JSON minimaux SANS champs optionnels de métadonnées (schemaVersion, revision, agendaId, agendas, parametres...)
  diskFiles.set(AGENDA_INDEX_FILENAME, {
    content: JSON.stringify({}),
    mtimeMs: clockMs,
  });
  diskFiles.set(buildAgendaJsonFilename('agd_minimal'), {
    content: JSON.stringify({
      elements: [{ id_element: 1, titre_element: 'Élément valide sans métadonnées optionnelles' }],
    }),
    mtimeMs: clockMs,
  });

  const mockDirHandle: FsaDirectoryHandle = {
    kind: 'directory',
    name: 'Dossier_Drive_Local',
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getFileHandle: async (name: string, options?: { create?: boolean }): Promise<FsaFileHandle> => {
      if (!diskFiles.has(name) && !options?.create) {
        const err = new Error(`File not found: ${name}`);
        err.name = 'NotFoundError';
        throw err;
      }
      return {
        kind: 'file',
        name,
        getFile: async () => {
          const entry = diskFiles.get(name);
          if (!entry) {
            const err = new Error(`File not found: ${name}`);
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
            write: async (data: string | Uint8Array | Blob) => {
              if (typeof data === 'string') buf = data;
              else if (data instanceof Uint8Array) buf = new TextDecoder().decode(data);
              else buf = await data.text();
            },
            close: async () => {
              clockMs += 10;
              diskFiles.set(name, { content: buf, mtimeMs: clockMs });
            },
          };
        },
      } as FsaFileHandle;
    },
    getDirectoryHandle: async () => mockDirHandle,
    removeEntry: async (name: string) => {
      diskFiles.delete(name);
    },
    async *entries() {
      for (const [k] of diskFiles.entries()) {
        const fh = await mockDirHandle.getFileHandle(k);
        yield [k, Object.assign(fh, { kind: 'file' as const })];
      }
    },
  };

  try {
    (globalThis as { window?: unknown }).window = {
      isSecureContext: true,
      OfflineDB,
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
      showDirectoryPicker: async () => mockDirHandle,
    };

    await StorageModeController.resetVault();
    appActivityTracker.disposeAll();

    await StorageModeController.pickFsaDirectory({ mode: 'quick' });
    await StorageModeController.configureMode({ mode: 'fsa' }, { mode: 'quick' });
    // Réinjecte le fichier minimal index_agendas.json ({}) après l'initialisation du dossier
    diskFiles.set(AGENDA_INDEX_FILENAME, {
      content: JSON.stringify({}),
      mtimeMs: clockMs + 50,
    });

    // 1. Validation JSON assouplie : aucun faux positif CORRUPT_JSON_FILE sur index_agendas.json ({}) ni agenda_agd_minimal.json sans métadonnées
    const loadedIdx = await sharedStorageEngine.loadAgendasIndex();
    assert.ok(loadedIdx && Array.isArray(loadedIdx.agendas), 'index_agendas.json minimal ({}) doit être accepté sans erreur');

    const loadedMinimalAgenda = await sharedStorageEngine.readDirectFromAdapter<{
      agendaId?: string;
      elements?: Array<{ titre_element?: string }>;
    }>(buildAgendaJsonFilename('agd_minimal'));
    assert.equal(
      loadedMinimalAgenda?.data?.elements?.[0]?.titre_element,
      'Élément valide sans métadonnées optionnelles',
      'agenda_[id].json sans métadonnées optionnelles doit être lu sans faux positif'
    );
    assert.equal(loadedMinimalAgenda?.data?.agendaId, 'agd_minimal');

    const mirroredMinimalAgenda = await sharedStorageEngine.readJsonWithMirror<{
      elements?: Array<{ titre_element?: string }>;
    }>(buildAgendaJsonFilename('agd_minimal'));
    assert.equal(
      mirroredMinimalAgenda?.elements?.[0]?.titre_element,
      'Élément valide sans métadonnées optionnelles'
    );

    // 2. Simuler un état d'erreur rouge bloqué sur les 2 boutons puis vérifier la réinitialisation complète après lecture/écriture réussie
    updateHeaderSyncBadge({
      ...sharedStorageEngine.getStatus(),
      badgeColor: 'red',
      badgeCode: 'auth_or_config_error',
      lastError: 'Fichier JSON incomplet simulé',
      fsaDirectoryAuthorized: false,
    });
    assert.equal(authBtn.classList.contains('is-auth-disconnected'), true);
    assert.equal(syncBadge.classList.contains('sync-unsynced'), true);

    // Écriture réussie -> réinitialisation complète de lastError, hasPendingWrites et passage des 2 boutons au vert
    await sharedStorageEngine.writeVersionedJson<
      { revision: number; lastModified: string } & Record<string, unknown>
    >(buildAgendaJsonFilename('agd_minimal'), {
      agendaId: 'agd_minimal',
      parametres: { liste_nom: 'Minimal' },
      personnes: [],
      elements: [{ id_element: 1, titre_element: 'Élément réécrit proprement' }],
    });
    updateHeaderSyncBadge();

    const cleanStatus = sharedStorageEngine.getStatus();
    assert.equal(cleanStatus.lastError, null, 'lastError doit être effacé après succès');
    assert.equal(cleanStatus.hasPendingWrites, false, 'hasPendingWrites doit être false après succès');
    assert.equal(cleanStatus.badgeColor, 'green', 'Le statut FSA autorisé doit être vert');

    assert.equal(authBtn.classList.contains('is-auth-ok'), true, '#btn-header-auth doit recevoir is-auth-ok');
    assert.equal(authBtn.classList.contains('is-auth-disconnected'), false, '#btn-header-auth doit perdre is-auth-disconnected');
    assert.equal(syncBadge.classList.contains('sync-online'), true, '#header-sync-badge doit recevoir sync-online');
    assert.equal(syncBadge.classList.contains('sync-ok'), true, '#header-sync-badge doit recevoir sync-ok');
    assert.equal(syncBadge.classList.contains('sync-unsynced'), false, '#header-sync-badge doit perdre sync-unsynced');
    assert.equal(syncBadge.classList.contains('sync-error'), false, '#header-sync-badge doit perdre sync-error');

    // 3. Pendant une opération I/O active : animation exclusivement sur #header-sync-badge + infobulle « Lecture/Écriture en cours... », arrêt immédiat dès la fin
    const endIo = appActivityTracker.beginOperation('write');
    updateHeaderSyncBadge();
    assert.equal(syncBadge.classList.contains('is-io-active'), true, '#header-sync-badge doit afficher .is-io-active pendant une écriture');
    assert.equal(syncBadge.title, ACTIVE_IO_TOOLTIP, 'Infobulle attendue pendant une lecture/écriture');
    assert.equal(authBtn.classList.contains('is-io-active'), false, '#btn-header-auth ne doit jamais recevoir .is-io-active');
    assert.equal(authBtn.classList.contains('is-auth-ok'), true, '#btn-header-auth reste vert fixe en mode FSA autorisé');

    endIo();
    updateHeaderSyncBadge();
    assert.equal(syncBadge.classList.contains('is-io-active'), false, 'L’animation doit s’arrêter immédiatement dès la fin de l’opération');
    assert.equal(syncBadge.classList.contains('sync-online'), true);
    assert.equal(syncBadge.classList.contains('sync-ok'), true);

    // 4. Stabilité stricte de #btn-header-auth : aucun clignotement de couleur pendant une opération I/O même hors dossier lié
    const unlinkedStatus = {
      ...sharedStorageEngine.getStatus(),
      badgeColor: 'orange' as const,
      badgeCode: 'offline_pending' as const,
      fsaDirectoryAuthorized: false,
      hasPendingWrites: true,
    };
    updateHeaderSyncBadge(unlinkedStatus);
    assert.equal(authBtn.classList.contains('is-auth-disconnected'), true);
    assert.equal(authBtn.classList.contains('is-auth-ok'), false);

    const endUnlinkedIo = appActivityTracker.beginOperation('read');
    updateHeaderSyncBadge(unlinkedStatus);
    assert.equal(syncBadge.classList.contains('is-io-active'), true);
    assert.equal(authBtn.classList.contains('is-auth-disconnected'), true, '#btn-header-auth ne doit pas clignoter en vert pendant une lecture');
    assert.equal(authBtn.classList.contains('is-auth-ok'), false);
    endUnlinkedIo();
  } finally {
    appActivityTracker.disposeAll();
    await StorageModeController.resetVault().catch(() => {});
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

test('Nettoyage & Consolidation : zéro trace Firebase/JSZip/__app_revision.json, moteur ZIP unique NativeZipEngine, mutex par fichier, reprises rapides HTTP/FSA, intégrité JSON et coalescence anti-rafale', async () => {
  const rootDir = process.cwd();
  const pkgJson = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8')) as {
    version?: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const metadataJson = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'metadata.json'), 'utf8')) as {
    name?: string;
    description?: string;
  };
  const viteConfigSrc = fs.readFileSync(path.resolve(rootDir, 'vite.config.ts'), 'utf8');

  // 1. Vérification du nettoyage + versionnage v1.8.0.8 + exclusions strictes
  assert.equal(pkgJson.version, '1.8.0.8');
  assert.equal(metadataJson.name, 'Liste de tâches');
  assert.equal(/v1\.8\.0\.8/.test(metadataJson.description || ''), true);
  assert.equal(
    viteConfigSrc.includes('./src/domain/datesAndIdentity.ts') &&
      viteConfigSrc.includes('`v${APP_VERSION}`') &&
      !viteConfigSrc.includes('mes_agendas_autonomes_v') &&
      !viteConfigSrc.includes('standaloneCodeFormatter'),
    true,
    'vite.config.ts doit lire APP_VERSION depuis src/domain/datesAndIdentity.ts pour revisionId et sw.js sans générer de fichier HTML autonome'
  );
  assert.equal(STORAGE_SCHEMA_VERSION, '1.7.1.7');
  assert.equal(pkgJson.dependencies?.jszip, undefined, 'jszip doit être retiré des dépendances');
  assert.equal(pkgJson.devDependencies?.['@types/jszip'], undefined, '@types/jszip doit être retiré des devDependencies');

  const srcFiles = collectNonTestSrcFiles(path.resolve(rootDir, 'src'), ['.ts', '.tsx']);
  for (const fileAbs of srcFiles) {
    const relLabel = path.relative(rootDir, fileAbs).split(path.sep).join('/');
    const content = fs.readFileSync(fileAbs, 'utf8');
    assert.equal(
      /firestore/i.test(content),
      false,
      `Aucune référence Firestore ne doit subsister dans ${relLabel}`
    );
    if (relLabel !== 'src/storage/connection/googleWorkspaceAuth.ts') {
      assert.equal(
        /firebase/i.test(content),
        false,
        `Aucune référence Firebase hors googleWorkspaceAuth.ts ne doit subsister dans ${relLabel}`
      );
    }
    assert.equal(
      /__app_revision\.json/.test(content),
      false,
      `Aucune requête vers __app_revision.json dans ${relLabel}`
    );
    assert.equal(
      /from ['"]jszip['"]/.test(content),
      false,
      `Aucun import jszip dans ${relLabel}`
    );
  }

  const indexHtmlContent = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  assert.equal(
    /firebase|firestore/i.test(indexHtmlContent),
    false,
    'Aucune référence Firebase/Firestore dans index.html'
  );
  assert.equal(
    /<title>Mes Agendas Autonomes - Version 1\.8\.0\.8<\/title>/.test(indexHtmlContent),
    true,
    'Le titre HTML doit afficher Version 1.8.0.8'
  );
  assert.equal(
    /name="app-build-revision"\s+content="v1\.8\.0\.8"/.test(indexHtmlContent),
    true,
    'La balise meta app-build-revision doit afficher v1.8.0.8'
  );
  assert.equal(
    /data-menu-item-id="hdr-storage-auth"/.test(indexHtmlContent),
    true,
    'Le bouton de connexion d’en-tête doit utiliser data-menu-item-id="hdr-storage-auth"'
  );
  const storageEngineSrc = readStorageEngineSources(rootDir);
  const offlineStorageSrc = fs.readFileSync(path.resolve(rootDir, 'src/offlineStorage.ts'), 'utf8');
  const autonomousEnginesSrc = fs.readFileSync(path.resolve(rootDir, 'src/autonomousEngines.ts'), 'utf8');
  assert.equal(/mes_agendas_v1632_/.test(storageEngineSrc), true, 'Clés localStorage v1632 préservées dans storageEngine.ts');
  assert.equal(/mes_agendas_v1632_/.test(offlineStorageSrc), true, 'Clés localStorage v1632 préservées dans offlineStorage.ts');
  assert.equal(/AgendaDesTachesDB_v161/.test(autonomousEnginesSrc), true, 'Base IndexedDB AgendaDesTachesDB_v161 préservée');
  assert.equal(/MesAgendasStandaloneEngine_v1/.test(storageEngineSrc), true, 'Base IndexedDB MesAgendasStandaloneEngine_v1 préservée');

  // 2. Moteur ZIP unifié (ZipLocalSync via NativeZipEngine) : aller-retour complet mono-agenda et multi-agendas
  const singleZipBytes = await NativeZipEngine.createZip([
    {
      name: 'parametres.csv',
      data: 'liste_nom,interface_mode\nAgenda Unifié,succinct\n',
    },
    {
      name: 'elements.csv',
      data: 'id_element,titre_element,date_prevue,priorite,statut,periode,recursif,duree_prevue,duree_reelle,id_responsable\n1,Vérification NativeZipEngine,2026-11-22,Urgent,Active,Unique,false,30,0,1\n',
    },
  ]);
  const reInspectedSingle = await ZipLocalSync.inspectZipFile(singleZipBytes, 'agenda_unifie.zip');
  assert.equal(reInspectedSingle.elementsRows.length, 1);
  assert.equal(reInspectedSingle.elementsRows[0].titre_element, 'Vérification NativeZipEngine');

  const globalZipRes = await ZipLocalSync.exportGlobalAgendasZip({
    agendas: [
      {
        agendaId: 'unifie',
        nom: 'Agenda Unifié',
        parametres: buildTestParametres('Agenda Unifié'),
        personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Claire', role: 'Responsable' }],
        elements: [
          {
            id_element: 1,
            selection: false,
            titre_element: 'Vérification NativeZipEngine',
            date_prevue: '2026-11-22',
            priorite: 'Urgent',
            statut: 'Active',
            recursif: false,
            duree_prevue: 30,
            duree_reelle: 0,
            id_responsable: 1,
          },
        ],
        refTables: createDefaultReferenceTables(),
      },
    ],
    skipBrowserDownload: true,
  });
  const reInspectedGlobal = await ZipLocalSync.inspectGlobalAgendasZip(globalZipRes.blob, globalZipRes.filename);
  assert.equal(reInspectedGlobal.agendas.length, 1);
  assert.equal(reInspectedGlobal.agendas[0].elementsRows[0].titre_element, 'Vérification NativeZipEngine');

  // 3. Mutex par fichier : 5 écritures concurrentes sur le MÊME agenda se sérialisent sans chevauchement ni perte de révision,
  //    tandis que 2 agendas distincts s'écrivent en parallèle !
  const prevFetch = globalThis.fetch;
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const memLs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    const webdavStore = new Map<string, string>();
    const activeWritesByFile = new Map<string, number>();
    const maxConcurrentWritesByFile = new Map<string, number>();
    let totalSimultaneousAcrossDifferentFiles = 0;
    let peakSimultaneousAcrossDifferentFiles = 0;
    let transient503Remaining = 0;
    let returnTruncatedJsonForFile: string | null = null;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const decodedPath = decodeURIComponent(new URL(urlStr).pathname);
      const fileKey = decodedPath.split('/').filter(Boolean).pop() || '';

      if (transient503Remaining > 0 && (method === 'PUT' || method === 'GET')) {
        transient503Remaining--;
        return new Response('Service Unavailable', { status: 503 });
      }

      if (method === 'PROPFIND') {
        if (urlStr.endsWith('/')) {
          return new Response('<d:multistatus xmlns:d="DAV:"></d:multistatus>', { status: 207 });
        }
        const existing = webdavStore.get(fileKey);
        if (!existing) return new Response('Not Found', { status: 404 });
        const len = new TextEncoder().encode(existing).byteLength;
        return new Response(
          `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/${fileKey}</d:href><d:propstat><d:prop><d:getcontentlength>${len}</d:getcontentlength><d:getlastmodified>Sat, 21 Nov 2026 20:00:00 GMT</d:getlastmodified></d:prop></d:propstat></d:response></d:multistatus>`,
          { status: 207 }
        );
      }

      if (method === 'GET') {
        if (returnTruncatedJsonForFile === fileKey) {
          return new Response('{"agendaId":"travail","elements":[', { status: 200 });
        }
        const existing = webdavStore.get(fileKey);
        if (!existing) return new Response('Not Found', { status: 404 });
        return new Response(existing, { status: 200 });
      }

      if (method === 'PUT') {
        const currentForFile = (activeWritesByFile.get(fileKey) || 0) + 1;
        activeWritesByFile.set(fileKey, currentForFile);
        maxConcurrentWritesByFile.set(
          fileKey,
          Math.max(maxConcurrentWritesByFile.get(fileKey) || 0, currentForFile)
        );
        totalSimultaneousAcrossDifferentFiles++;
        peakSimultaneousAcrossDifferentFiles = Math.max(
          peakSimultaneousAcrossDifferentFiles,
          totalSimultaneousAcrossDifferentFiles
        );

        await new Promise((r) => setTimeout(r, 25));
        const bodyText = typeof init?.body === 'string' ? init.body : '';
        webdavStore.set(fileKey, bodyText);

        activeWritesByFile.set(fileKey, Math.max(0, (activeWritesByFile.get(fileKey) || 1) - 1));
        totalSimultaneousAcrossDifferentFiles = Math.max(0, totalSimultaneousAcrossDifferentFiles - 1);
        return new Response(null, { status: 201 });
      }

      if (method === 'MKCOL' || method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      return new Response('OK', { status: 200 });
    }) as typeof fetch;

    const mutexEngine = new StorageEngine();
    await mutexEngine.configureAdapter(
      {
        mode: 'webdav',
        webdav: {
          baseUrl: 'https://sync.exemple.fr/dav',
          authType: 'bearer',
          bearerToken: 'tok_test',
        },
      },
      { mode: 'none' }
    );

    // 3a. 5 écritures lancées simultanément sur `travail` -> sérialisées (max concurrence = 1, révision finale = 5)
    const sameFileResults = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        mutexEngine.saveAgenda({
          agendaId: 'travail',
          nom: 'Travail',
          parametres: buildTestParametres('Travail'),
          personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Alice', role: 'Responsable' }],
          elements: [
            {
              id_element: i,
              selection: false,
              titre_element: `Étape séquentielle #${i}`,
              date_prevue: '2026-11-22',
              priorite: 'Normale',
              statut: 'Active',
              recursif: false,
              duree_prevue: 0,
              duree_reelle: 0,
              id_responsable: 1,
            },
          ],
        })
      )
    );

    assert.equal(
      maxConcurrentWritesByFile.get('agenda_travail.json'),
      1,
      'Aucune écriture concurrente ne doit se chevaucher sur un même fichier'
    );
    assert.deepEqual(
      sameFileResults.map((r) => r.revision),
      [1, 2, 3, 4, 5],
      'Les révisions d’un même fichier doivent s’incrémenter séquentiellement sans collision'
    );

    // 3b. Deux agendas différents (`alpha` et `beta`) lancés ensemble ne se bloquent pas mutuellement
    peakSimultaneousAcrossDifferentFiles = 0;
    await Promise.all([
      mutexEngine.saveAgenda({
        agendaId: 'alpha',
        nom: 'Alpha',
        parametres: buildTestParametres('Alpha'),
        personnes: [],
        elements: [],
      }),
      mutexEngine.saveAgenda({
        agendaId: 'beta',
        nom: 'Beta',
        parametres: buildTestParametres('Beta'),
        personnes: [],
        elements: [],
      }),
    ]);
    assert.equal(
      peakSimultaneousAcrossDifferentFiles >= 2,
      true,
      'Les écritures sur des fichiers d’agendas distincts doivent pouvoir s’exécuter en parallèle'
    );

    // 4. Reprise automatique rapide (Retry HTTP 503 x2 puis 200) : transparente sans erreur ni perte
    transient503Remaining = 2;
    const recoveredAfter503 = await mutexEngine.saveAgenda({
      agendaId: 'travail',
      nom: 'Travail',
      parametres: buildTestParametres('Travail'),
      personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Alice', role: 'Responsable' }],
      elements: [],
    });
    assert.equal(transient503Remaining, 0, 'Les 2 erreurs HTTP 503 transitoires ont été réessayées');
    assert.equal(recoveredAfter503.revision, 6);
    assert.equal(mutexEngine.getStatus().badgeColor, 'green');
    assert.equal(mutexEngine.getStatus().lastError, null);

    // 5. Protection contre lecture partielle/tronquée : rejette le JSON corrompu sans écraser le cache miroir sain
    returnTruncatedJsonForFile = 'agenda_travail.json';
    await assert.rejects(
      () => mutexEngine.readJsonWithMirror('agenda_travail.json'),
      (err: unknown) => err instanceof StorageEngineError && err.code === 'CORRUPT_JSON_FILE'
    );
    returnTruncatedJsonForFile = null;

    // En passant hors-ligne juste après l'échec de lecture corrompue, le miroir local sain (révision 6) est toujours intact !
    (mutexEngine as unknown as { boundHandleOffline: () => void }).boundHandleOffline();
    const preservedMirror = await mutexEngine.loadAgenda('travail');
    assert.equal(preservedMirror?.revision, 6, 'Le cache miroir IndexedDB ne doit jamais être écrasé par une lecture corrompue');
    (mutexEngine as unknown as { boundHandleOnline: () => void }).boundHandleOnline();

    // 6. Reprise automatique FSA sur verrouillage transitoire Google Drive Desktop / OneDrive (`InvalidStateError`)
    let fsaLockFailuresLeft = 2;
    let persistedFsaContent = '';
    const lockedFsaDir: FsaDirectoryHandle = {
      kind: 'directory',
      name: 'LockedDriveFolder',
      async queryPermission() {
        return 'granted';
      },
      async getFileHandle(name: string) {
        return {
          kind: 'file',
          name,
          async getFile() {
            const bytes = new TextEncoder().encode(persistedFsaContent);
            return {
              name,
              size: bytes.byteLength,
              lastModified: Date.now(),
              async text() {
                return persistedFsaContent;
              },
              async arrayBuffer() {
                return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
              },
            } as unknown as File;
          },
          async createWritable() {
            if (fsaLockFailuresLeft > 0) {
              fsaLockFailuresLeft--;
              const lockErr = new Error('The file is temporarily locked by another process');
              (lockErr as { name: string }).name = 'InvalidStateError';
              throw lockErr;
            }
            let buf = '';
            return {
              async write(chunk: string | Blob | BufferSource) {
                if (typeof chunk === 'string') buf += chunk;
              },
              async close() {
                persistedFsaContent = buf;
              },
            };
          },
        };
      },
      async getDirectoryHandle(sub: string) {
        return { ...lockedFsaDir, name: sub };
      },
      async removeEntry() {},
      async *entries() {},
    };

    const fsaRetryEngine = new StorageEngine({
      defaultMode: 'fsa',
      fsaWriteRetryCount: 2,
      fsaWriteRetryDelayMs: 10,
    });
    const fsaAdapter = fsaRetryEngine.getActiveAdapter() as FsaStorageAdapter;
    await fsaAdapter.setDirectoryHandle(lockedFsaDir, true);
    const savedOnLockedFsa = await fsaRetryEngine.saveAgenda({
      agendaId: 'fsa_retry',
      nom: 'FSA Retry',
      parametres: buildTestParametres('FSA Retry'),
      personnes: [],
      elements: [],
    });
    assert.equal(fsaLockFailuresLeft, 0, 'Le verrouillage transitoire FSA a bien été réessayé automatiquement');
    assert.equal(savedOnLockedFsa.revision, 1);
    assert.equal(fsaRetryEngine.getStatus().badgeColor, 'green');
    fsaRetryEngine.dispose();

    // 7. Coalescence haute performance des écritures rapides en rafale dans OfflineDB
    let slowPutCountForBurst = 0;
    await StorageModeController.configureMode(
      {
        mode: 'webdav',
        webdav: {
          baseUrl: 'https://sync.exemple.fr/dav',
          authType: 'bearer',
          bearerToken: 'tok_test',
        },
      },
      { mode: 'none' }
    );
    const burstAgenda = await OfflineDB.createAgenda('Agenda Rafale');
    await OfflineDB.switchAgenda(burstAgenda.agendaId);
    const burstFile = buildAgendaJsonFilename(burstAgenda.agendaId);

    const baseFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      if (method === 'PUT' && decodeURIComponent(urlStr).includes(burstFile)) {
        slowPutCountForBurst++;
        await new Promise((r) => setTimeout(r, 40));
      }
      return baseFetch(input, init);
    }) as typeof fetch;

    const burstPromises: Array<Promise<unknown>> = [];
    for (let k = 1; k <= 8; k++) {
      const elems: AgendaElement[] = Array.from({ length: k }, (_, idx) => ({
        id_element: idx + 1,
        selection: false,
        titre_element: `Rafale #${idx + 1}`,
        date_prevue: '2026-11-22',
        priorite: 'Normale',
        statut: 'Active',
        periode: 'Unique',
        recursif: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
      }));
      burstPromises.push(
        OfflineDB.saveActiveAgenda(
          burstAgenda.agendaId,
          {
            parametres: buildTestParametres('Agenda Rafale'),
            personnes: [{ id_personne: 1, type_acteur: 2, prenom: 'Alice', role: 'Responsable' }],
            elements: elems,
          },
          { immediate: true }
        )
      );
    }
    await Promise.all(burstPromises);
    await OfflineDB.flushPendingSaves();

    assert.equal(
      slowPutCountForBurst <= 2,
      true,
      `8 mutations rapides en rafale doivent être coalescées en <= 2 écritures réseau (observé: ${slowPutCountForBurst})`
    );
    const persistedBurstJson = JSON.parse(webdavStore.get(burstFile) || '{}') as {
      elements?: AgendaElement[];
    };
    assert.equal(persistedBurstJson.elements?.length, 8, 'Les 8 éléments finaux sont intégralement sauvegardés sans perte');

    mutexEngine.dispose();
    await StorageModeController.resetVault();
  } finally {
    globalThis.fetch = prevFetch;
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('v1.7.1.10 : validité syntaxique stricte des balises <script>, sélecteur de polices système, découplage #btn-header-auth / #header-sync-badge, bouton unique #btn-header-toggle-expand-all, relief 3D 3.5px et couleur uniforme #btn-main-menu', async () => {
  const esbuild = await import('esbuild');
  const rootDir = process.cwd();
  const rawIndexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const indexHtml = readIndexHtmlWithStyles(rootDir);
  const viteCfg = fs.readFileSync(path.resolve(rootDir, 'vite.config.ts'), 'utf8');
  const pwaManagerSrc = fs.readFileSync(path.resolve(rootDir, 'src/pwaManager.ts'), 'utf8');

  // 1. Le hack regex pdfobject et jsPDF ont été intégralement supprimés de vite.config.ts
  assert.equal(
    viteCfg.includes('pdfobject') || viteCfg.includes('jspdf'),
    false,
    'vite.config.ts ne doit plus référencer pdfobject ni jsPDF'
  );

  // Vérifie que tous les blocs <script> inline de index.html (et du build autonome dist/ s’il existe) se compilent sans aucune SyntaxError
  const assertAllInlineScriptsParseCleanly = (htmlContent: string, label: string) => {
    const scriptBlocks = [...htmlContent.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    assert.equal(scriptBlocks.length >= 2, true, `${label} doit contenir les blocs <script> attendus`);
    for (let i = 0; i < scriptBlocks.length; i++) {
      const attrs = scriptBlocks[i][1] || '';
      const code = scriptBlocks[i][2] || '';
      if (/\bsrc\s*=/.test(attrs) && !code.trim()) continue;
      assert.equal(
        /<\/?script\b/i.test(code),
        false,
        `Aucune balise <script> ou </script> brute ne doit figurer dans le bloc script #${i + 1} de ${label}`
      );
      const isModule = /\btype\s*=\s*["']module["']/i.test(attrs);
      esbuild.transformSync(code, {
        loader: 'js',
        format: isModule ? 'esm' : 'iife',
        target: 'es2022',
      });
    }
  };

  assertAllInlineScriptsParseCleanly(rawIndexHtml, 'index.html');
  const builtDistIndexPath = path.resolve(rootDir, 'dist/index.html');
  if (fs.existsSync(builtDistIndexPath)) {
    const builtDistHtml = fs.readFileSync(builtDistIndexPath, 'utf8');
    const inlineOnlyBlocks = [...builtDistHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(
      (m) => !/\bsrc\s*=/.test(m[1] || '') && Boolean((m[2] || '').trim())
    );
    for (const blk of inlineOnlyBlocks) {
      esbuild.transformSync(blk[2], {
        loader: 'js',
        format: /\btype\s*=\s*["']module["']/i.test(blk[1] || '') ? 'esm' : 'iife',
        target: 'es2022',
      });
    }
  }
  assert.equal(
    fs.existsSync(path.resolve(rootDir, `dist/mes_agendas_autonomes_v${APP_VERSION}.html`)),
    false,
    'Aucun fichier dist/mes_agendas_autonomes_v*.html ne doit être généré'
  );

  // 2. Étape 1 : Sélecteur de polices système plié par défaut et scrollable dans Paramètres et popover d'en-tête
  const uiAndHtmlCombined = readIndexHtmlWithStylesAndUi(rootDir);
  assert.equal(/id="param-sys-font-picker"/.test(indexHtml), true, '#param-sys-font-picker présent dans Paramètres');
  assert.equal(/id="header-sys-font-picker"/.test(uiAndHtmlCombined), true, '#header-sys-font-picker présent dans le popover d’en-tête');
  assert.equal(
    /\.sys-font-picker-panel\s*\{\s*display:\s*none;/.test(indexHtml),
    true,
    '.sys-font-picker-panel est plié par défaut (display: none)'
  );
  assert.equal(
    /\.sys-font-picker-list\s*\{[\s\S]*?max-height:\s*196px;[\s\S]*?overflow-y:\s*auto;/.test(indexHtml),
    true,
    '.sys-font-picker-list est scrollable verticalement (max-height: 196px; overflow-y: auto)'
  );
  assert.equal(/queryLocalFonts/.test(uiAndHtmlCombined), true, 'Détection dynamique via queryLocalFonts présente');

  // 3. Étape 2 : Icône SVG de synchronisation pleine taille et séparation stricte Connexion vs Synchronisation
  assert.equal(
    /id="header-sync-badge"[^\n]*<svg\s+viewBox="0 0 24 24"/.test(indexHtml),
    true,
    '#header-sync-badge contient le symbole SVG de synchronisation'
  );
  assert.equal(
    /const isFileIoActive = Boolean\(activity\.ioActive\)/.test(pwaManagerSrc),
    true,
    'pwaManager limite l’animation aux opérations read/write (activity.ioActive)'
  );
  assert.equal(
    /headerAuthBtn\.classList\.add\(['"]is-io-active['"]\)/.test(pwaManagerSrc),
    false,
    '#btn-header-auth ne reçoit jamais la classe d’animation is-io-active'
  );

  // 4. Étape 3 : Fusion en un bouton bascule unique #btn-header-toggle-expand-all (aucun doublon statique #btn-header-expand-all / #btn-header-collapse-all)
  assert.equal(
    /id="btn-header-toggle-expand-all"[^>]*data-menu-item-id="hdr-toggle-expand-all"/.test(indexHtml),
    true,
    '#btn-header-toggle-expand-all est présent sur #header-row-3'
  );
  assert.equal(/id="btn-header-expand-all"/.test(indexHtml), false, 'Ancien #btn-header-expand-all supprimé du DOM');
  assert.equal(/id="btn-header-collapse-all"/.test(indexHtml), false, 'Ancien #btn-header-collapse-all supprimé du DOM');

  // 5. Réduction progressive de la droite vers la gauche sur #header-row-3
  assert.equal(
    /#header-row-3-right\s*\{[\s\S]*?flex:\s*0\s+65536\s+auto\s*!important/.test(indexHtml),
    true,
    '#header-row-3-right doit rétrécir prioritairement avant #header-row-3-left'
  );
  assert.equal(
    /header\.app-header\s+#header-row-3\s+#header-row-3-left\s*>\s*\*,[\s\S]*?width:\s*var\(--app-btn-h,\s*36px\)\s*!important/.test(
      indexHtml
    ),
    true,
    'Chaque bouton de #header-row-3 doit conserver sa pleine largeur var(--app-btn-h, 36px) lorsque la largeur disponible suffit'
  );
  assert.equal(
    /#header-row-3-left\s*>\s*\*:nth-child\(1\)\s*\{\s*flex-shrink:\s*1\s*!important;\s*\}[\s\S]*?#header-row-3-left\s*>\s*\*:nth-child\(9\)\s*\{\s*flex-shrink:\s*65536\s*!important;\s*\}/.test(
      indexHtml
    ),
    true,
    'Les boutons de #header-row-3-left doivent avoir un flex-shrink croissant de gauche à droite (réduction de droite à gauche)'
  );
  assert.equal(
    /#header-row-3-right\s*>\s*\*:nth-child\(1\)\s*\{\s*flex-shrink:\s*1048576\s*!important;\s*\}[\s\S]*?#header-row-3-right\s*>\s*\*:nth-child\(3\)\s*\{\s*flex-shrink:\s*16777216\s*!important;\s*\}/.test(
      indexHtml
    ),
    true,
    'Les boutons de #header-row-3-right doivent avoir un flex-shrink supérieur à #header-row-3-left et croissant de gauche à droite'
  );

  // 6. Étape 4 : Relief 3D renforcé (3.5px + ombres portées multi-couches), couleur uniforme #btn-main-menu (--btn-primary-bg) et exception stricte pour .btn-quick-voice
  assert.equal(/border-bottom:\s*3\.5px\s+solid/.test(indexHtml), true, 'Les boutons doivent intégrer un relief 3D renforcé de 3.5px');
  assert.equal(
    /background:\s*var\(--btn-primary-bg\)\s*!important/.test(indexHtml),
    true,
    'Les boutons à icônes doivent appliquer uniformément le fond --btn-primary-bg de #btn-main-menu'
  );
  assert.equal(
    /\.btn-quick-voice\s*\{[\s\S]*?background:\s*linear-gradient\(180deg,\s*#ef4444\s+0%,\s*#dc2626\s+100%\)\s*!important/.test(
      indexHtml
    ),
    true,
    'Le bouton .btn-quick-voice conserve exclusivement le fond rouge vif'
  );
});

test('v1.7.1.13 Phase 2 : refonte définitive hybride de #modal-main-menu (Accès rapide + Accordéons) et suppression totale du comparateur temporaire', async () => {
  const rootDir = process.cwd();
  const indexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const appEntrySrc = fs.readFileSync(path.resolve(rootDir, 'src/appEntry.ts'), 'utf8');

  // 1. Suppression complète du module temporaire de prévisualisation comparative
  assert.equal(
    fs.existsSync(path.resolve(rootDir, 'src/menuRedesignPreview.ts')),
    false,
    'src/menuRedesignPreview.ts doit être intégralement supprimé'
  );
  assert.equal(
    /menuRedesignPreview|modal-menu-redesign-preview|btn-open-menu-redesign-preview|menu-redesign-CompareBanner/.test(appEntrySrc),
    false,
    'Aucune référence résiduelle au comparateur temporaire dans src/appEntry.ts'
  );
  assert.equal(
    /menuRedesignPreview|modal-menu-redesign-preview|btn-open-menu-redesign-preview|menu-redesign-CompareBanner/.test(indexHtml),
    false,
    'Aucune référence résiduelle au comparateur temporaire dans index.html'
  );

  // 2. Structure hybride définitive de #modal-main-menu
  const mainMenuStart = indexHtml.indexOf('<div class="modal-backdrop" id="modal-main-menu"');
  assert.ok(mainMenuStart > 0, '#modal-main-menu doit exister dans index.html');
  const nextModalStart = indexHtml.indexOf('<div class="modal-backdrop" id="modal-print-preview"', mainMenuStart);
  assert.ok(nextModalStart > mainMenuStart, 'Délimitation de #modal-main-menu trouvée');
  const mainMenuHtml = indexHtml.slice(mainMenuStart, nextModalStart);

  // Premier groupe "Accès rapide — Commandes favorites" déplié par défaut
  assert.equal(
    /data-mm-panel="favorites"[\s\S]*?aria-expanded="true"/.test(mainMenuHtml),
    true,
    'Le groupe Accès rapide doit être déplié par défaut (aria-expanded="true")'
  );
  assert.equal(
    /id="main-menu-favorites-grid"/.test(mainMenuHtml),
    true,
    'La grille #main-menu-favorites-grid doit être présente dans Accès rapide'
  );

  // Les 5 groupes thématiques suivants doivent être pliés par défaut (aria-expanded="false" + hidden)
  for (const sec of ['elements', 'sync', 'config', 'docs', 'future']) {
    assert.equal(
      new RegExp(`id="mm-acc-trigger-${sec}"[^>]*aria-expanded="false"`).test(mainMenuHtml),
      true,
      `Le tiroir accordéon "${sec}" doit être plié par défaut`
    );
    assert.equal(
      new RegExp(`id="mm-acc-body-${sec}"[^>]*hidden`).test(mainMenuHtml),
      true,
      `Le corps d'accordéon "${sec}" doit porter l'attribut hidden par défaut`
    );
  }

  // Aucune barre d'en-tête interne (.mm-acc-toolbar) ni texte d'aide supérieur dans le corps du menu
  assert.equal(/class="mm-acc-toolbar"/.test(mainMenuHtml), false, 'Le cadre supérieur .mm-acc-toolbar doit être supprimé');
  assert.equal(
    /Cliquez sur ☆ dans une rubrique pour épingler/.test(mainMenuHtml),
    false,
    'Le texte d’aide supérieur concernant l’épinglage doit être supprimé'
  );

  // Pied de modale : [Réinitialiser] — [Favoris par défaut + Tout déplier centrés] — [Fermer le menu]
  const footerStart = mainMenuHtml.indexOf('<div class="modal-footer');
  assert.ok(footerStart > 0, 'Le pied de modale .modal-footer doit exister dans #modal-main-menu');
  const footerHtml = mainMenuHtml.slice(footerStart);
  const idxResetOrders = footerHtml.indexOf('id="btn-reset-menu-orders"');
  const idxResetFavs = footerHtml.indexOf('id="btn-mm-reset-favorites"');
  const idxToggleAll = footerHtml.indexOf('id="btn-main-menu-toggle-all"');
  const idxCloseMenu = footerHtml.indexOf('data-close-modal="modal-main-menu"');
  assert.ok(idxResetOrders >= 0, '#btn-reset-menu-orders présent dans le pied du menu');
  assert.ok(idxResetFavs > idxResetOrders, '#btn-mm-reset-favorites placé après #btn-reset-menu-orders dans le pied du menu');
  assert.ok(idxToggleAll > idxResetFavs, '#btn-main-menu-toggle-all placé après #btn-mm-reset-favorites dans le pied du menu');
  assert.ok(idxCloseMenu > idxToggleAll, 'Fermer le menu placé après les 2 boutons centrés dans le pied du menu');

  // Parité des 31 commandes et des 24 étoiles d'épinglage actives (sans menu-download-app, menu-doc-cdc ni menu-doc-shots)
  const htmlMenuIds: string[] = [];
  const itemRegex = /data-menu-item-id="(menu-[^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = itemRegex.exec(mainMenuHtml)) !== null) {
    htmlMenuIds.push(m[1]);
  }
  assert.equal(htmlMenuIds.length, 31, '#modal-main-menu doit exposer exactement ses 31 commandes');
  assert.equal(htmlMenuIds.includes('menu-download-app'), false, 'La commande menu-download-app doit être absente du menu');
  assert.equal(htmlMenuIds.includes('menu-doc-cdc'), false, 'La commande menu-doc-cdc doit être absente du menu');
  assert.equal(htmlMenuIds.includes('menu-doc-shots'), false, 'La commande menu-doc-shots doit être absente du menu');
  assert.equal(htmlMenuIds.includes('menu-export-pdf'), false, 'La commande menu-export-pdf doit être remplacée par menu-export-html');
  assert.equal(htmlMenuIds.includes('menu-export-html'), true, 'La commande menu-export-html doit être présente dans le menu');
  assert.equal(
    mainMenuHtml.includes('<span id="mm-acc-count-config">7 commandes</span>'),
    true,
    'Le compteur #mm-acc-count-config doit afficher 7 commandes'
  );
  assert.equal(
    mainMenuHtml.includes('<span id="mm-acc-count-docs">1 commande</span>'),
    true,
    'Le compteur #mm-acc-count-docs doit afficher 1 commande'
  );

  const pinIds: string[] = [];
  const pinRegex = /data-fav-pin="(menu-[^"]+)"/g;
  while ((m = pinRegex.exec(mainMenuHtml)) !== null) {
    pinIds.push(m[1]);
  }
  assert.equal(pinIds.length, 24, 'Les 24 commandes actives doivent disposer de leur étoile d’épinglage data-fav-pin');

  const { ALL_MAIN_MENU_ITEM_IDS, ALL_UNLOCKED_MAIN_MENU_ITEM_IDS } = await import( '../logic');
  assert.deepEqual([...htmlMenuIds].sort(), [...ALL_MAIN_MENU_ITEM_IDS].sort());
  assert.deepEqual([...pinIds].sort(), [...ALL_UNLOCKED_MAIN_MENU_ITEM_IDS].sort());

  // Glisser-déposer et persistance des favoris dans Accès rapide (#main-menu-favorites-grid)
  const htmlAndUi = readIndexHtmlWithStylesAndUi(rootDir);
  assert.equal(
    htmlAndUi.includes("favRow.className = 'mm-fav-item-row menu-reorder-item'"),
    true,
    'Chaque favori d’Accès rapide doit porter la classe .menu-reorder-item'
  );
  assert.equal(
    htmlAndUi.includes('bindFavoriteRowDragAndDrop') &&
      htmlAndUi.includes('commitFavoritesReorder'),
    true,
    'Les gestionnaires de glisser-déposer et de persistance des favoris doivent être câblés'
  );
  assert.equal(
    appEntrySrc.includes('reorderMainMenuFavoriteIds'),
    true,
    'reorderMainMenuFavoriteIds doit être exposé sur window.AgendaLogic via src/appEntry.ts'
  );
});

test('v1.7.1.18 Phase 1 / 6 : extraction modulaire intégrale du CSS en 6 feuilles thématiques ordonnées sous src/styles/ et inlining Single-File', () => {
  const rootDir = process.cwd();
  const rawIndexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const appEntrySrc = fs.readFileSync(path.resolve(rootDir, 'src/appEntry.ts'), 'utf8');
  const viteCfgSrc = fs.readFileSync(path.resolve(rootDir, 'vite.config.ts'), 'utf8');

  // 1. Aucun bloc <style> HTML ne subsiste hors <script> dans index.html source
  const htmlOutsideScripts = rawIndexHtml.replace(/<script\b[\s\S]*?<\/script>/gi, '');
  assert.equal(
    /<style\b/i.test(htmlOutsideScripts),
    false,
    'Aucun bloc <style> résiduel ne doit subsister dans le DOM/head de index.html source après Phase 1'
  );

  // 2. Les 6 feuilles CSS thématiques existent sous src/styles/, ont des accolades équilibrées et sont importées dans l’ordre exact
  const expectedCssModules = [
    '01-themes-and-base.css',
    '02-header-and-popovers.css',
    '03-list-and-hierarchy.css',
    '04-calendars-and-zoom.css',
    '05-modals-forms-media.css',
    '06-print-touch-responsive.css',
  ];

  let lastImportIdx = -1;
  let totalCssLines = 0;
  for (const fileName of expectedCssModules) {
    const absPath = path.resolve(rootDir, 'src/styles', fileName);
    assert.equal(fs.existsSync(absPath), true, `Le fichier CSS modulaire src/styles/${fileName} doit exister`);
    const cssContent = fs.readFileSync(absPath, 'utf8');
    totalCssLines += cssContent.split('\n').length;

    // Équilibre strict des accolades hors commentaires CSS
    const stripped = cssContent.replace(/\/\*[\s\S]*?\*\//g, '');
    let braceDepth = 0;
    for (const ch of stripped) {
      if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth--;
      assert.equal(braceDepth >= 0, true, `Accolade fermante orpheline détectée dans src/styles/${fileName}`);
    }
    assert.equal(braceDepth, 0, `Accolades équilibrées exigées dans src/styles/${fileName} (reste: ${braceDepth})`);

    const importStmt = `import './styles/${fileName}';`;
    const idx = appEntrySrc.indexOf(importStmt);
    assert.equal(idx >= 0, true, `src/appEntry.ts doit importer ./styles/${fileName}`);
    assert.equal(
      idx > lastImportIdx,
      true,
      `Ordre de cascade CSS strict exigé dans src/appEntry.ts pour ${fileName}`
    );
    lastImportIdx = idx;
  }
  assert.equal(totalCssLines > 7000, true, `Volume CSS complet attendu (> 7000 lignes), trouvé : ${totalCssLines}`);

  // 3. computeWorkspaceRevisionStamp parcourt récursivement src/ en incluant les .css
  assert.equal(
    viteCfgSrc.includes("entry.name.endsWith('.css')") && viteCfgSrc.includes('walkSrcDir'),
    true,
    'vite.config.ts doit parcourir récursivement src/ et inclure les fichiers .css dans le hash de révision'
  );

  // 4. Si le build PWA dist/ est construit, vérifier la présence des assets CSS/JS compilés et l'absence de bundle Single-File
  const builtIndexPath = path.resolve(rootDir, 'dist/index.html');
  if (fs.existsSync(builtIndexPath)) {
    assert.equal(
      fs.existsSync(path.resolve(rootDir, `dist/mes_agendas_autonomes_v${APP_VERSION}.html`)),
      false,
      'Aucun fichier HTML autonome monolithique ne doit exister dans dist/'
    );
    const distAssetsDir = path.resolve(rootDir, 'dist/assets');
    assert.equal(fs.existsSync(distAssetsDir), true, 'Le dossier dist/assets doit contenir les feuilles CSS et modules JS compilés');
    const assetFiles = fs.readdirSync(distAssetsDir);
    assert.equal(assetFiles.some((f) => f.endsWith('.css')), true, 'Au moins une feuille CSS compilée doit exister dans dist/assets/');
    assert.equal(assetFiles.some((f) => f.endsWith('.js')), true, 'Au moins un bundle JS compilé doit exister dans dist/assets/');
  }
});

test('Phase 2 / 6 : découpage modulaire de src/logic.ts en 6 sous-modules purs sans cycle sous src/domain/ + synchronisation automatique de version', async () => {
  const rootDir = process.cwd();
  const expectedDomainModules = [
    'datesAndIdentity.ts',
    'uiLayoutAndTypography.ts',
    'referenceTablesAndSchema.ts',
    'filtersSearchAndSort.ts',
    'hierarchyAndSelection.ts',
    'recurrenceEngine.ts',
    'incrementalViewCache.ts',
  ];

  // 1. Existence des 6 sous-modules métier purs, absence de couplage DOM, et absence totale de cycle d'imports
  const importGraph = new Map<string, string[]>();
  for (const modName of expectedDomainModules) {
    const abs = path.resolve(rootDir, 'src/domain', modName);
    assert.equal(fs.existsSync(abs), true, `Le sous-module métier src/domain/${modName} doit exister`);
    const raw = fs.readFileSync(abs, 'utf8');
    const codeOnly = raw
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/(^|\s)\/\/.*$/gm, ' ');

    assert.equal(
      /\b(?:document|window)\s*\./.test(codeOnly),
      false,
      `src/domain/${modName} doit rester de la logique pure sans dépendance au DOM (document/window)`
    );

    const deps: string[] = [];
    const impRe = /from\s+['"]\.\/([A-Za-z0-9_.-]+)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = impRe.exec(codeOnly)) !== null) {
      const target = m[1].endsWith('.ts') ? m[1] : `${m[1]}.ts`;
      deps.push(target);
    }
    importGraph.set(modName, deps);
  }

  // Détection DFS stricte de cycle d'imports dans src/domain/
  const state = new Map<string, 'visiting' | 'visited'>();
  const visit = (node: string, stack: string[]) => {
    const cur = state.get(node);
    if (cur === 'visiting') {
      assert.fail(`Cycle d'imports interdit détecté dans src/domain/ : ${[...stack, node].join(' -> ')}`);
    }
    if (cur === 'visited') return;
    state.set(node, 'visiting');
    for (const dep of importGraph.get(node) || []) {
      visit(dep, [...stack, node]);
    }
    state.set(node, 'visited');
  };
  for (const modName of expectedDomainModules) {
    visit(modName, []);
  }

  // 2. Façade légère src/logic.ts (< 900 lignes, REGLES_PROJET §2.2) ré-exportant 100 % de l'API publique
  const logicFacadeRaw = fs.readFileSync(path.resolve(rootDir, 'src/logic.ts'), 'utf8');
  assert.equal(
    logicFacadeRaw.split('\n').length < 900,
    true,
    `src/logic.ts doit être une façade légère (< 900 lignes), trouvé : ${logicFacadeRaw.split('\n').length}`
  );
  const logicExports = await import( '../logic.ts');
  const domainIdentity = await import( '../domain/datesAndIdentity.ts');
  assert.equal(logicExports.APP_VERSION, domainIdentity.APP_VERSION);
  assert.equal(typeof logicExports.normalizeElementSchema, 'function');
  assert.equal(typeof logicExports.generateVirtualRecurrences, 'function');
  assert.equal(typeof logicExports.buildNestedElementTree, 'function');
  assert.equal(typeof logicExports.filterAndSearchElements, 'function');
  assert.equal(typeof logicExports.normalizeHeaderLayout, 'function');

  // 3. Outil de contrôle automatique de version (scripts/syncVersion.ts --check)
  const { checkWorkspaceVersionConsistency } = await import( '../../scripts/syncVersion.ts');
  const checkResult = checkWorkspaceVersionConsistency(rootDir);
  assert.deepEqual(checkResult.errors, [], `syncVersion --check ne doit remonter aucune erreur : ${checkResult.errors.join(' | ')}`);
});

test('Phase 3 / 6 : découpage du moteur de stockage en 3 pôles acycliques (connection, vault, ioAndSync) et contrat ValidatedStorageSession', async () => {
  const rootDir = process.cwd();
  const storageDir = path.resolve(rootDir, 'src/storage');

  // 1. Présence des 3 pôles et des modules attendus
  const expectedStorageModules = [
    'connection/computeWorkerPool.ts', 'connection/googleDriveAccountSession.ts',
    'connection/googleWorkspaceAuth.ts', 'connection/oneDriveAccountSession.ts',
    'connection/powerGovernor.ts', 'connection/storageTypesAndSession.ts',
    'connection/idbAndConnectionHelpers.ts', 'vault/credentialVault.ts',
    'ioAndSync/cloudAccountSessionBridge.ts', 'ioAndSync/jsonIntegrityAndFilenames.ts',
    'ioAndSync/localAdapters.ts', 'ioAndSync/httpAdapters.ts',
    'ioAndSync/cloudRestAdapter.ts', 'ioAndSync/mediaAndFastOpsLog.ts',
    'ioAndSync/storageSyncEngine.ts', 'ioAndSync/tabLockAndWal.ts',
  ];
  for (const relMod of expectedStorageModules) {
    const fullPath = path.join(storageDir, relMod);
    assert.equal(fs.existsSync(fullPath), true, `Module de stockage manquant : src/storage/${relMod}`);
  }

  // 2. Vérification stricte de l'absence totale de cycles (DFS) ET du DAG inter-pôles :
  //    connection -> (aucun pôle storage)
  //    vault      -> connection uniquement (jamais ioAndSync)
  //    ioAndSync  -> connection et/ou vault
  const allStorageFiles = collectNonTestSrcFiles(storageDir, ['.ts']).map((abs) =>
    path.relative(storageDir, abs).replace(/\\/g, '/')
  );
  assert.deepEqual(
    [...allStorageFiles].sort(),
    [...expectedStorageModules].sort(),
    'La liste des fichiers sous src/storage/ doit correspondre exactement aux modules des 3 pôles'
  );

  const getPole = (relFromStorage: string): 'connection' | 'vault' | 'ioAndSync' => {
    const seg = relFromStorage.split('/')[0];
    if (seg === 'connection' || seg === 'vault' || seg === 'ioAndSync') return seg;
    throw new Error(`Pôle inconnu pour ${relFromStorage}`);
  };

  const importGraph = new Map<string, string[]>();
  const importRegex = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  for (const relMod of allStorageFiles) {
    const absMod = path.join(storageDir, relMod);
    const src = fs.readFileSync(absMod, 'utf8');
    const pole = getPole(relMod);
    const deps: string[] = [];
    let match: RegExpExecArray | null;
    importRegex.lastIndex = 0;
    while ((match = importRegex.exec(src)) !== null) {
      const spec = match[1];
      assert.equal(
        spec.includes('storageEngine'),
        false,
        `src/storage/${relMod} ne doit jamais ré-importer la façade storageEngine.ts (${spec})`
      );
      if (spec.startsWith('.')) {
        const resolvedAbs = path.resolve(path.dirname(absMod), spec.endsWith('.ts') ? spec : `${spec}.ts`);
        if (resolvedAbs.startsWith(storageDir + path.sep)) {
          const targetRel = path.relative(storageDir, resolvedAbs).replace(/\\/g, '/');
          const targetPole = getPole(targetRel);
          if (pole === 'connection' && targetPole !== 'connection') {
            assert.fail(
              `Violation DAG : le Pôle 1 (connection/${path.basename(relMod)}) ne doit jamais importer ${targetPole} (${targetRel})`
            );
          }
          if (pole === 'vault' && targetPole === 'ioAndSync') {
            assert.fail(
              `Violation DAG : le Pôle 2 (vault/${path.basename(relMod)}) ne doit jamais importer ioAndSync (${targetRel})`
            );
          }
          deps.push(targetRel);
        }
      }
    }
    importGraph.set(relMod, deps);
  }

  const visitState = new Map<string, 'visiting' | 'visited'>();
  const dfsVisit = (node: string, stack: string[]) => {
    const st = visitState.get(node);
    if (st === 'visiting') {
      assert.fail(`Cycle d'imports interdit dans src/storage/ : ${[...stack, node].join(' -> ')}`);
    }
    if (st === 'visited') return;
    visitState.set(node, 'visiting');
    for (const dep of importGraph.get(node) || []) {
      dfsVisit(dep, [...stack, node]);
    }
    visitState.set(node, 'visited');
  };
  for (const mod of allStorageFiles) {
    dfsVisit(mod, []);
  }

  // 3. Façade légère src/storageEngine.ts (< 250 lignes) et exports complets
  const facadeLines = fs.readFileSync(path.resolve(rootDir, 'src/storageEngine.ts'), 'utf8').split('\n').length;
  assert.equal(
    facadeLines < 250,
    true,
    `src/storageEngine.ts doit rester une façade légère (< 250 lignes), trouvé : ${facadeLines}`
  );

  const storageFacade = await import( '../storageEngine.ts');
  assert.equal(storageFacade.STORAGE_SCHEMA_VERSION, '1.7.1.7');
  assert.equal(typeof storageFacade.StorageEngine, 'function');
  assert.equal(typeof storageFacade.CredentialVault, 'function');
  assert.equal(typeof storageFacade.VaultInactivityController, 'function');
  assert.equal(typeof storageFacade.FsaStorageAdapter, 'function');
  assert.equal(typeof storageFacade.BrowserStorageAdapter, 'function');
  assert.equal(typeof storageFacade.PhpBridgeStorageAdapter, 'function');
  assert.equal(typeof storageFacade.WebDavStorageAdapter, 'function');
  assert.equal(typeof storageFacade.CloudRestStorageAdapter, 'function');
  assert.equal(typeof storageFacade.createValidatedStorageSession, 'function');
  assert.equal(typeof storageFacade.assertSafeRemoteAdapterUrls, 'function');

  // 4. Vérifications sécurité & articulation bout-en-bout des 3 pôles (Pôle 1 + Pôle 2 + Pôle 3)
  assert.throws(
    () =>
      storageFacade.assertSafeRemoteAdapterUrls({
        mode: 'webdav',
        webdav: { baseUrl: 'javascript:alert(1)', authType: 'basic' },
      }),
    /Schéma/i,
    'Les schémas non-HTTP(S) doivent être bloqués'
  );
  assert.throws(
    () =>
      storageFacade.assertSafeRemoteAdapterUrls({
        mode: 'webdav',
        webdav: { baseUrl: 'https://alice:secret@cloud.example.com/dav', authType: 'basic' },
      }),
    /identifiants intégrés/i,
    'Les URL avec identifiants user:pass@host intégrés doivent être rejetées'
  );
  assert.doesNotThrow(() =>
    storageFacade.assertSafeRemoteAdapterUrls({
      mode: 'webdav',
      webdav: { baseUrl: 'https://cloud.example.com/remote.php/dav/files/alice', authType: 'basic' },
    })
  );

  // Simulation d'un StorageEngine complet articulant Pôle 1 (session), Pôle 2 (PIN PBKDF2/AES-GCM + .key.json) et Pôle 3 (I/O atomique)
  const engine = storageFacade.createStorageEngine();

  await engine.configureAdapter(
    {
      mode: 'browser',
    },
    { mode: 'pin', masterPin: '4829' }
  );

  const session = engine.getValidatedSession();
  assert.ok(session, 'getValidatedSession() doit retourner un contrat ValidatedStorageSession actif');
  assert.equal(session.mode, 'browser');
  assert.equal(session.isRemoteNetworkAdapter, false);
  assert.equal(engine.isPinSessionUnlocked(), true);

  await engine.saveAgenda({
    agendaId: 'phase3_trois_poles',
    nom: 'Agenda Phase 3 Trois Pôles',
    parametres: {
      liste_nom: 'Agenda Phase 3 Trois Pôles',
      liste_fichier: 'Agenda Phase 3 Trois Pôles.zip',
      interface_mode: 'succinct',
    } as unknown as Parametres,
    personnes: [],
    elements: [
      {
        id_element: 1,
        titre_element: 'Validation découpage 3 pôles',
        date_prevue: '2026-11-25',
        priorite: 'Normal',
        statut: 'Active',
        periode: 'Unique',
        recursif: false,
        duree_prevue: 15,
        duree_reelle: 0,
        id_responsable: 1,
      } as unknown as AgendaElement,
    ],
  });

  const loadedDoc = await engine.loadAgenda('phase3_trois_poles');
  assert.ok(loadedDoc, 'loadAgenda doit relire le document sauvegardé');
  assert.equal(loadedDoc.nom, 'Agenda Phase 3 Trois Pôles');
  assert.equal(loadedDoc.elements.length, 1);

  const exportedKey = await engine.exportVaultFile({ triggerDownload: false });
  assert.equal(exportedKey.filename, storageFacade.VAULT_KEY_FILENAME);
  assert.equal(exportedKey.persistenceMode, 'pin');

  const didLock = await engine.lockVault('manual');
  assert.equal(didLock, true, 'lockVault doit verrouiller la session PIN active');
  assert.equal(engine.isPinSessionUnlocked(), false);

  const unlockedCfg = await engine.unlockAndActivateSavedVault('4829');
  assert.equal(unlockedCfg?.mode, 'browser');
  assert.equal(engine.isPinSessionUnlocked(), true);
  assert.equal(engine.getValidatedSession().mode, 'browser');

  const reimported = await engine.importVaultFile(exportedKey.jsonContent);
  assert.equal(reimported.modeHint, 'browser');
  assert.equal(reimported.persistenceMode, 'pin');
  assert.equal(reimported.requiresPin, true);

  await engine.resetVault({ clearLocalMirror: true });
  engine.dispose();
});

test('Phase 4 / 6 : extraction du noyau d’état UI, thèmes/typographie, impression/tableurs et sauvegardes ZIP sous src/ui/core/ + ordre d’exécution Single-File sécurisé', async () => {
  const rootDir = process.cwd();
  const uiCoreDir = path.resolve(rootDir, 'src/ui/core');
  const expectedUiCoreModules = [
    'appStateStore.ts',
    'persistenceAndSyncUi.ts',
    'themeAndTypographyUi.ts',
    'printAndSpreadsheetUi.ts',
    'backupImportExportUi.ts',
  ];

  // 1. Présence des 5 modules TypeScript sous src/ui/core/ et absence totale de cycle d'imports (DFS)
  const importGraph = new Map<string, string[]>();
  const importRegex = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;

  for (const modName of expectedUiCoreModules) {
    const absPath = path.join(uiCoreDir, modName);
    assert.equal(fs.existsSync(absPath), true, `Module UI Core manquant : src/ui/core/${modName}`);
    const src = fs.readFileSync(absPath, 'utf8');
    const deps: string[] = [];
    importRegex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = importRegex.exec(src)) !== null) {
      const spec = m[1];
      assert.equal(
        spec.includes('appEntry'),
        false,
        `src/ui/core/${modName} ne doit jamais importer src/appEntry.ts`
      );
      if (spec.startsWith('./')) {
        const target = spec.slice(2).endsWith('.ts') ? spec.slice(2) : `${spec.slice(2)}.ts`;
        deps.push(target);
      }
    }
    importGraph.set(modName, deps);
  }

  const visitState = new Map<string, 'visiting' | 'visited'>();
  const dfsVisit = (node: string, stack: string[]) => {
    const st = visitState.get(node);
    if (st === 'visiting') {
      assert.fail(`Cycle d'imports interdit dans src/ui/core/ : ${[...stack, node].join(' -> ')}`);
    }
    if (st === 'visited') return;
    visitState.set(node, 'visiting');
    for (const dep of importGraph.get(node) || []) {
      dfsVisit(dep, [...stack, node]);
    }
    visitState.set(node, 'visited');
  };
  for (const modName of expectedUiCoreModules) {
    dfsVisit(modName, []);
  }

  // 2. Rétrocompatibilité stricte des clés localStorage et du canal BroadcastChannel
  const appStateMod = await import( '../ui/core/appStateStore.ts');
  assert.equal(appStateMod.STORAGE_KEY_ACTIVE_VIEW, 'agenda_v162_active_view');
  assert.equal(appStateMod.STORAGE_KEY_HIDE_OCCURRENCES, 'agenda_v162_hide_occurrences');
  assert.equal(appStateMod.STORAGE_KEY_SHOW_OCCURRENCES, 'agenda_v1626_show_occurrences');
  assert.equal(appStateMod.STORAGE_KEY_SORT_CONFIG, 'agenda_v162_sort_config');
  assert.equal(appStateMod.STORAGE_KEY_MENU_ORDERS, 'agenda_v1622_menu_orders');
  assert.equal(appStateMod.STORAGE_KEY_HEADER_LAYOUT, 'agenda_v1632_header_layout');
  assert.equal(appStateMod.STORAGE_KEY_HEADER_ROWS_VISIBILITY, 'agenda_v1632_header_rows_visibility');
  assert.equal(appStateMod.STORAGE_KEY_ELEMENT_COLOR_CRITERION, 'agenda_v1711_element_color_criterion');
  assert.equal(appStateMod.STORAGE_KEY_ELEMENT_FRAME_HEIGHT, 'agenda_v1714_element_frame_height');
  assert.equal(appStateMod.STORAGE_KEY_VIEW_FONT_FAMILY, 'agenda_v1716_view_font_family');
  assert.equal(appStateMod.STORAGE_KEY_VIEW_FONT_SIZE, 'agenda_v1716_view_font_size');
  assert.equal(appStateMod.STORAGE_KEY_INTRADAY_PREFIX, 'agenda_v1622_intraday_');
  assert.equal(appStateMod.STORAGE_KEY_DND_NESTING, 'agenda_v1626_dnd_nesting');

  const persistenceSrc = fs.readFileSync(path.join(uiCoreDir, 'persistenceAndSyncUi.ts'), 'utf8');
  assert.equal(
    persistenceSrc.includes("BroadcastChannel('mes_agendas_autonomes_v1711_sync')"),
    true,
    "Le canal inter-onglets BroadcastChannel('mes_agendas_autonomes_v1711_sync') doit rester strictement préservé"
  );

  // 3. Basculement synchrone instantané (0 ms) d'agenda via activateAgendaImmediately
  const prevWin = (globalThis as { window?: unknown }).window;
  let closedModalId = '';
  let renderedAfterSwitch = false;
  try {
    (globalThis as { window?: unknown }).window = {
      OfflineDB: {
        isDirty: () => false,
        stageActiveAgendaInMemory: () => {},
        switchAgendaSync: (targetId: string) => ({
          agendaId: targetId,
          nom: 'Agenda Perso Rapide',
          parametres: { liste_nom: 'Agenda Perso Rapide', theme: 'sombre' },
          personnes: [],
          elements: [],
          refTables: createDefaultReferenceTables(),
        }),
      },
    };
    appStateMod.AppState.activeAgendaId = 'travail';
    appStateMod.registerUiCoreCallbacks({
      closeModal: (id: string) => {
        closedModalId = id;
      },
      renderActiveView: () => {
        renderedAfterSwitch = true;
      },
      triggerSilentRemoteSyncCheck: async () => {},
    });

    appStateMod.activateAgendaImmediately('perso_rapide');
    // Vérification synchrone immédiate (avant toute micro-tâche)
    assert.equal(closedModalId, 'modal-agendas', 'modal-agendas doit se fermer de façon synchrone (0 ms)');
    assert.equal(appStateMod.AppState.activeAgendaId, 'perso_rapide', 'activeAgendaId mis à jour en 0 ms');
    assert.equal(renderedAfterSwitch, true, 'renderActiveView exécuté immédiatement en 0 ms');
  } finally {
    if (prevWin === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWin;
    }
  }

  // 4. Ordre d'exécution sécurisé des scripts dans index.html et absence des marqueurs Single-File obsolètes
  const rawIndexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const appEntryIdx = rawIndexHtml.indexOf('<script type="module" src="/src/appEntry.ts"></script>');
  const bootCallIdx = rawIndexHtml.indexOf('window.AgendaUiBootstrap?.bootAgendaApp?.()');
  assert.equal(appEntryIdx > 0, true, 'appEntry.ts module script présent dans index.html');
  assert.equal(bootCallIdx > appEntryIdx, true, 'L’amorçage bootAgendaApp() doit suivre appEntry.ts');
  assert.equal(
    rawIndexHtml.includes('__STANDALONE_SINGLEFILE__') || rawIndexHtml.includes('__INITIAL_STANDALONE_HTML__'),
    false,
    'Aucun script de capture Single-File ne doit subsister dans index.html'
  );

  const builtDistIndex = path.resolve(rootDir, 'dist/index.html');
  if (fs.existsSync(builtDistIndex)) {
    const builtHtml = fs.readFileSync(builtDistIndex, 'utf8');
    assert.equal(builtHtml.includes('__STANDALONE_SINGLEFILE__'), false);
    assert.equal(
      fs.existsSync(path.resolve(rootDir, `dist/mes_agendas_autonomes_v${APP_VERSION}.html`)),
      false,
      'Aucun fichier HTML autonome ne doit exister dans dist/'
    );
  }
});

test('Phase 5 / 6 : extraction modulaire de l’en-tête 5 lignes, des 5 vues métier, des zooms calendriers et des infobulles tactiles sous src/ui/views/ sans cycle', async () => {
  const rootDir = process.cwd();
  const viewsDir = path.join(rootDir, 'src', 'ui', 'views');
  const coreDir = path.join(rootDir, 'src', 'ui', 'core');
  const expectedViewFiles = [
    'calendarZoomAndTouchTooltips.ts',
    'headerController.ts',
    'listAndDailyViews.ts',
    'calendarViews.ts',
  ];

  for (const fileName of expectedViewFiles) {
    const fullPath = path.join(viewsDir, fileName);
    assert.equal(fs.existsSync(fullPath), true, `Le module UI ${fileName} doit exister dans src/ui/views/`);
    const content = fs.readFileSync(fullPath, 'utf8');
    assert.equal(content.length > 5000, true, `${fileName} doit contenir sa logique métier extraite`);
    assert.equal(/<\/?script/i.test(content), false, `Aucune balise script littérale ne doit figurer dans ${fileName}`);
  }

  const rawIndexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const indexLineCount = rawIndexHtml.split('\n').length;
  assert.equal(
    indexLineCount < 10000,
    true,
    `index.html doit être réduit sous 10 000 lignes après la Phase 5 (actuel : ${indexLineCount} lignes)`
  );

  const appEntrySrc = fs.readFileSync(path.join(rootDir, 'src', 'appEntry.ts'), 'utf8');
  assert.equal(/AgendaUiViews/.test(appEntrySrc), true, 'appEntry.ts doit exposer window.AgendaUiViews');
  for (const fileName of expectedViewFiles) {
    assert.equal(
      appEntrySrc.includes(`./ui/views/${fileName}`),
      true,
      `appEntry.ts doit importer ./ui/views/${fileName}`
    );
  }

  // Vérification stricte de l'absence de cycles d'imports dans tout src/ui/**/*.ts et de l'isolation src/ui/core -> !src/ui/views
  const allUiFiles: string[] = [];
  for (const dir of [coreDir, viewsDir]) {
    for (const entry of fs.readdirSync(dir)) {
      if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) {
        allUiFiles.push(path.join(dir, entry));
      }
    }
  }

  const adj = new Map<string, string[]>();
  const importRegex = /from\s+['"](\.[^'"]+)['"]/g;
  for (const filePath of allUiFiles) {
    const src = fs.readFileSync(filePath, 'utf8');
    const deps: string[] = [];
    let match: RegExpExecArray | null;
    importRegex.lastIndex = 0;
    while ((match = importRegex.exec(src)) !== null) {
      const rel = match[1];
      let resolved = path.resolve(path.dirname(filePath), rel);
      if (!resolved.endsWith('.ts')) resolved += '.ts';
      if (filePath.startsWith(coreDir)) {
        assert.equal(
          resolved.startsWith(viewsDir),
          false,
          `Violation DAG : le module socle ${path.basename(filePath)} ne doit jamais importer ${path.basename(resolved)} depuis src/ui/views/`
        );
      }
      if (allUiFiles.includes(resolved)) {
        deps.push(resolved);
      }
    }
    adj.set(filePath, deps);
  }

  const state = new Map<string, number>();
  const detectCycle = (node: string, stack: string[]): void => {
    state.set(node, 1);
    for (const next of adj.get(node) || []) {
      const nextState = state.get(next) || 0;
      if (nextState === 1) {
        const cycleChain = [...stack, node, next].map((p) => path.relative(rootDir, p)).join(' -> ');
        assert.fail(`Cycle d'imports détecté dans src/ui/ : ${cycleChain}`);
      }
      if (nextState === 0) {
        detectCycle(next, [...stack, node]);
      }
    }
    state.set(node, 2);
  };
  for (const filePath of allUiFiles) {
    if ((state.get(filePath) || 0) === 0) {
      detectCycle(filePath, []);
    }
  }

  const combinedViewsSrc = expectedViewFiles
    .map((f) => fs.readFileSync(path.join(viewsDir, f), 'utf8'))
    .join('\n');
  assert.equal(combinedViewsSrc.includes('is-dnd-dragging'), true, 'Classe is-dnd-dragging préservée dans src/ui/views/');
  assert.equal(combinedViewsSrc.includes('is-header-dnd-active'), true, 'Classe is-header-dnd-active préservée dans src/ui/views/');
  assert.equal(combinedViewsSrc.includes('is-dnd-nesting-locked'), true, 'Classe is-dnd-nesting-locked préservée dans src/ui/views/');

  const zoomMod = await import( '../ui/views/calendarZoomAndTouchTooltips.ts');
  const headerMod = await import( '../ui/views/headerController.ts');

  assert.equal(zoomMod.clampCalendarZoom(0.2, zoomMod.MIN_MONTHLY_ZOOM, zoomMod.MAX_MONTHLY_ZOOM), zoomMod.MIN_MONTHLY_ZOOM);
  assert.equal(zoomMod.clampCalendarZoom(9.5, zoomMod.MIN_WEEKLY_ZOOM, zoomMod.MAX_WEEKLY_ZOOM), zoomMod.MAX_WEEKLY_ZOOM);
  assert.equal(zoomMod.clampCalendarZoom(1.254, zoomMod.MIN_MONTHLY_ZOOM, zoomMod.MAX_MONTHLY_ZOOM), 1.25);

  const tipAbove = zoomMod.computeTouchTooltipPosLocal({
    contactX: 195,
    contactY: 400,
    targetRect: { top: 390, left: 175, right: 215, bottom: 420 },
    tooltipWidth: 160,
    tooltipHeight: 34,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(tipAbove.placement, 'above');
  assert.equal(tipAbove.top < 390, true);

  const normalizedLayout = headerMod.normalizeHeaderLayoutLocal(null);
  assert.deepEqual(normalizedLayout.row1_right, ['hdr-row-visibility']);
  const afterLockedAttempt = headerMod.moveHeaderItemInLayoutLocal(
    normalizedLayout,
    'hdr-row-visibility',
    'row3',
    { targetItemId: null, position: 'end' }
  );
  assert.deepEqual(
    afterLockedAttempt.row1_right,
    ['hdr-row-visibility'],
    'hdr-row-visibility doit rester verrouillé sur row1_right'
  );
});

test('Phase 1 (n°01, n°11, n°12) : icône disquette Sauvegarder l’agenda en 1 clic sans modale ni mention Quitter, champ Chemin complet FSA et démarrage Nouvel Agenda', async () => {
  const rootDir = process.cwd();
  const rawIndexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const manualSrc = fs.readFileSync(path.resolve(rootDir, 'src/userManualHtml.ts'), 'utf8');

  // 1. En-tête initial sur « Nouvel Agenda », icône disquette sur #btn-exit-save et suppression totale de #modal-exit-save / « Quitter »
  assert.match(
    rawIndexHtml,
    /id="header-list-name"[^>]*>Nouvel Agenda<\/button>/,
    '#header-list-name doit afficher « Nouvel Agenda » par défaut dans index.html'
  );
  assert.match(
    rawIndexHtml,
    /id="btn-exit-save"[^>]*title="Sauvegarder l'agenda"[^>]*aria-label="Sauvegarder l'agenda"/,
    '#btn-exit-save doit porter title et aria-label « Sauvegarder l’agenda »'
  );
  assert.match(
    rawIndexHtml,
    /id="btn-exit-save"[^>]*><svg[^>]*data-clay-icon="6B"[\s\S]{0,650}M15 13 H42 L49 20/,
    '#btn-exit-save doit afficher l’icône SVG Clay 3D Satiné 6B de disquette'
  );
  assert.equal(
    rawIndexHtml.includes('id="modal-exit-save"'),
    false,
    'La modale intermédiaire #modal-exit-save doit être intégralement supprimée'
  );
  assert.equal(
    /Quitter/i.test(rawIndexHtml),
    false,
    'Aucune mention « Quitter » ne doit subsister dans index.html'
  );
  assert.equal(
    /Quitter/i.test(manualSrc),
    false,
    'Aucune mention « Quitter » ne doit subsister dans src/userManualHtml.ts'
  );
  assert.equal(
    manualSrc.includes('Sauvegarder l’agenda'),
    true,
    'src/userManualHtml.ts doit documenter « Sauvegarder l’agenda »'
  );

  // 2. Champ facultatif « Chemin complet (aide-mémoire) » dans #storage-mode-panel-fsa
  assert.match(
    rawIndexHtml,
    /id="storage-mode-panel-fsa"[\s\S]*?id="storage-fsa-full-path-input"/,
    '#storage-fsa-full-path-input doit être présent dans #storage-mode-panel-fsa'
  );
  assert.match(
    rawIndexHtml,
    /Chemin complet \(aide-mémoire\)/,
    'Le libellé « Chemin complet (aide-mémoire) » doit figurer dans le panneau FSA'
  );

  // 3. Exécution en 1 clic de executeDirectAgendaSave (avec stockage externe connecté vs sans stockage externe)
  const appStateMod = await import('../ui/core/appStateStore.ts');
  const persistenceMod = await import('../ui/core/persistenceAndSyncUi.ts');
  const prevWin = (globalThis as { window?: unknown }).window;

  let savedImmediateCalls = 0;
  let flushedCalls = 0;
  let syncNowCalls = 0;
  let markedSyncedCalls = 0;
  let exportedZipArg: string | undefined;
  let openedModalId: string | null = null;

  try {
    appStateMod.AppState.activeAgendaId = 'nouvel_agenda';
    appStateMod.AppState.parametres = {
      ...appStateMod.INITIAL_PARAMETRES,
      liste_nom: 'Nouvel Agenda',
      liste_fichier: 'Nouvel Agenda.zip',
    };
    appStateMod.AppState.elements = [];

    appStateMod.registerUiCoreCallbacks({
      openModal: (id: string) => {
        openedModalId = id;
      },
      buildAutonomousBackupFilename: (nom?: string) => `backup_${(nom || 'Nouvel_Agenda').replace(/\s+/g, '_')}_test.zip`,
      executeExportZipFromModal: async (customName?: string) => {
        exportedZipArg = customName;
      },
    });

    // Cas A : Dossier local FSA connecté -> enregistrement hors-ligne + syncNow immédiate + markExportedOrSynced (0 téléchargement ZIP, 0 modale)
    (globalThis as { window?: unknown }).window = {
      OfflineDB: {
        saveActiveAgenda: async () => {
          savedImmediateCalls++;
        },
        flushPendingSaves: async () => {
          flushedCalls++;
        },
        markExportedOrSynced: () => {
          markedSyncedCalls++;
        },
        getActiveAgendaId: () => 'nouvel_agenda',
        getAgenda: () => null,
      },
      StandaloneStorage: {
        getStatus: () => ({ mode: 'fsa', fsaDirectoryAuthorized: true }),
        getVaultSummary: () => ({ locked: false }),
        isFsaDirectoryAuthorized: () => true,
        getLinkedFsaDirectoryName: () => 'MonDossierAgendas',
        syncNow: async () => {
          syncNowCalls++;
          return { flushed: 1, remaining: 0 };
        },
      },
      ZipLocalSync: {
        isFileSystemAccessSupported: () => true,
        getLinkedDirectoryName: () => '',
      },
      PWAManager: {
        updateHeaderSyncBadge: () => {},
      },
    };

    await persistenceMod.executeDirectAgendaSave();
    assert.equal(savedImmediateCalls, 1, 'saveActiveAgenda doit être appelé immédiatement');
    assert.equal(flushedCalls, 1, 'flushPendingSaves doit être appelé immédiatement');
    assert.equal(syncNowCalls, 1, 'syncNow doit être déclenché lorsque le dossier FSA est connecté');
    assert.equal(markedSyncedCalls, 1, 'markExportedOrSynced doit être appelé');
    assert.equal(exportedZipArg, undefined, 'Aucun téléchargement ZIP ne doit partir si un dossier externe est connecté');
    assert.equal(openedModalId, null, 'Aucune modale intermédiaire ne doit s’ouvrir');

    // Cas B : Aucun stockage externe connecté -> enregistrement hors-ligne + téléchargement direct de l'archive .zip de l'agenda actif
    (globalThis as { window?: any }).window.StandaloneStorage.isFsaDirectoryAuthorized = () => false;
    (globalThis as { window?: any }).window.StandaloneStorage.getLinkedFsaDirectoryName = () => '';
    (globalThis as { window?: any }).window.StandaloneStorage.getStatus = () => ({
      mode: 'fsa',
      fsaDirectoryAuthorized: false,
      usingOfflineFallback: false,
    });

    await persistenceMod.executeDirectAgendaSave();
    assert.equal(savedImmediateCalls, 2);
    assert.equal(flushedCalls, 2);
    assert.equal(exportedZipArg, 'backup_Nouvel_Agenda_test.zip', 'Téléchargement direct du .zip de l’agenda actif attendu hors connexion externe');
    assert.equal(openedModalId, null, 'Aucune modale intermédiaire ne doit s’ouvrir');
  } finally {
    if (prevWin === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWin;
    }
  }
});

test('Phase 2 (Demandes n°13 & n°09) : modale unifiée « ⚡ Filtres & Recherche », retrait du bouton Loupe et boutons « × » systématiques en haut à droite', () => {
  const rootDir = process.cwd();
  const rawHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const headerCtrlSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/views/headerController.ts'), 'utf8');
  const elemEditorSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/elementEditorAndMediaModal.ts'), 'utf8');
  const conflictModalSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/storageVaultAndConflictModals.ts'), 'utf8');
  const themeTypoSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/core/themeAndTypographyUi.ts'), 'utf8');

  // 1. Suppression du bouton Loupe #btn-header-regex et des anciennes modales séparées #modal-search / #modal-regex
  assert.equal(rawHtml.includes('id="btn-header-regex"'), false, '#btn-header-regex doit être supprimé de index.html');
  assert.equal(rawHtml.includes('id="header-multifilter-popover"'), false, '#header-multifilter-popover séparé doit être retiré');
  assert.equal(rawHtml.includes('id="modal-search"'), false, '#modal-search séparée doit être fusionnée dans #modal-filter');
  assert.equal(rawHtml.includes('id="modal-regex"'), false, '#modal-regex séparée doit être fusionnée dans #modal-filter');
  assert.equal(rawHtml.includes('data-menu-item-id="menu-search"'), false, 'menu-search ne doit plus apparaître dans #modal-main-menu');
  assert.equal(rawHtml.includes('data-menu-item-id="menu-regex"'), false, 'menu-regex ne doit plus apparaître dans #modal-main-menu');

  // 2. Modale unifiée #modal-filter (« ⚡ Filtres & Recherche ») avec compteur en direct, Réinitialiser tout et tous les critères
  assert.equal(rawHtml.includes('id="modal-filter"'), true, '#modal-filter unifiée doit être présente');
  assert.equal(/⚡\s*Filtres\s*&(?:amp;)?\s*Recherche/.test(rawHtml), true, 'Titre « ⚡ Filtres & Recherche » requis');
  assert.equal(
    /id="menu-btn-filter"[^>]*><svg[^>]*data-clay-icon="17B"[\s\S]*?Filtres\s*&(?:amp;)?\s*Recherche/.test(rawHtml),
    true,
    'Entrée unifiée « Filtres & Recherche » avec icône Clay 3D 17B requise dans le menu principal'
  );
  assert.equal(rawHtml.includes('id="search-results-summary"'), true, 'Compteur en direct requis dans #modal-filter');
  assert.equal(rawHtml.includes('id="btn-reset-filters-top"'), true, 'Bouton global « Réinitialiser tout » supérieur requis');
  assert.equal(rawHtml.includes('id="btn-reset-filters"'), true, 'Bouton global « Réinitialiser tout » en pied de modale requis');
  assert.equal(rawHtml.includes('id="search-input-modal"'), false, 'Champ recherche mots-clés retiré au profit du moteur Regex exclusif');
  assert.equal(rawHtml.includes('id="btn-clear-search"'), false, '#btn-clear-search retiré de #modal-filter');
  assert.equal(rawHtml.includes('id="search-results-list"'), false, '#search-results-list retiré de #modal-filter');
  assert.equal(rawHtml.includes('id="regex-pattern-input"'), true, 'Champ recherche avancée Regex requis dans #modal-filter');
  assert.equal(rawHtml.includes('id="modal-filter-select"'), true, 'Sélecteur période/statut rapide requis dans #modal-filter');
  assert.equal(rawHtml.includes('id="modal-filter-personne"'), true, 'Sélecteur personne rapide requis dans #modal-filter');
  assert.equal(rawHtml.includes('id="modal-filter-multicriteria"'), true, 'Accordéons multicritères requis dans #modal-filter');

  // 3. Boutons de fermeture « × » systématiques en haut à droite sur modales et popovers
  assert.equal(rawHtml.includes('data-close-modal="modal-filter"'), true, 'Bouton × requis sur #modal-filter');
  assert.equal(rawHtml.includes('id="btn-conflict-close-x"'), true, 'Bouton × requis sur #modal-version-conflict');
  assert.equal(conflictModalSrc.includes("getElementById('btn-conflict-close-x')"), true, '#btn-conflict-close-x doit être câblé');
  assert.equal(rawHtml.includes('data-close-sys-font-picker="1"'), true, 'Bouton × requis sur #param-sys-font-picker-panel');
  assert.equal(themeTypoSrc.includes('[data-close-sys-font-picker]'), true, 'Fermeture × câblée dans bindSystemFontPickerElement');
  assert.equal(headerCtrlSrc.includes('data-close-hdr-rows-popover="1"'), true, 'Bouton × requis sur #header-row-visibility-popover');
  assert.equal(headerCtrlSrc.includes('data-close-frame-height-popover="1"'), true, 'Bouton × requis sur #header-frame-height-popover');
  assert.equal(headerCtrlSrc.includes('data-close-font-size-popover="1"'), true, 'Bouton × requis sur #header-font-size-popover');
  assert.equal(headerCtrlSrc.includes('data-close-sys-font-picker="1"'), true, 'Bouton × requis sur #header-sys-font-picker-panel');
  assert.equal(elemEditorSrc.includes('data-close-parent-popover="1"'), true, 'Bouton × requis sur #element-form-parent-popover');
});

test('Phase 3 (Demandes n°02, n°06, n°07, n°10, n°03) : contrôles ×2 ciblés, corbeilles SVG rouges sur fond neutre, bordures orange d’icônes actives, nuancier élargi des 4 tables de référence et bouton « Enregistrer »', () => {
  const rootDir = process.cwd();
  const rawHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const css01 = fs.readFileSync(path.resolve(rootDir, 'src/styles/01-themes-and-base.css'), 'utf8');
  const css02 = fs.readFileSync(path.resolve(rootDir, 'src/styles/02-header-and-popovers.css'), 'utf8');
  const css03 = fs.readFileSync(path.resolve(rootDir, 'src/styles/03-list-and-hierarchy.css'), 'utf8');
  const css05 = fs.readFileSync(path.resolve(rootDir, 'src/styles/05-modals-forms-media.css'), 'utf8');
  const css06 = fs.readFileSync(path.resolve(rootDir, 'src/styles/06-print-touch-responsive.css'), 'utf8');
  const settingsModalSrc = fs.readFileSync(
    path.resolve(rootDir, 'src/ui/modals/settingsAndRefTablesModal.ts'),
    'utf8'
  );
  const allUiCombined = readIndexHtmlWithStylesAndUi(rootDir);

  // 1. Demande n°02 + Tailles par groupes : pilotage par variables CSS (--ctrl-chevron-size, --ctrl-box-2x) en vues liste/quotidienne et modales, conservation compacte en calendriers Mensuel/Hebdo
  assert.match(
    css03,
    /\.btn-subelement-collapse\s*\{[\s\S]*?width:\s*var\(--ctrl-chevron-size,\s*32px\);[\s\S]*?height:\s*var\(--ctrl-chevron-size,\s*32px\);/,
    'Les chevrons de sous-éléments en vues liste/quotidienne doivent utiliser var(--ctrl-chevron-size, 32px)'
  );
  assert.match(
    css03,
    /\.btn-subelement-collapse\.cal-subelement-chevron\s*\{[\s\S]*?width:\s*13px;[\s\S]*?height:\s*13px;/,
    'Les chevrons dans les cellules des calendriers Mensuel et Hebdomadaire restent compacts (13×13 px)'
  );
  assert.match(
    css03,
    /\.cal-subelement-check-complete\s*\{[\s\S]*?width:\s*11px;[\s\S]*?height:\s*11px;/,
    'Les cases à cocher de sous-éléments en calendriers Mensuel/Hebdomadaire restent compactes (11×11 px)'
  );
  assert.match(
    css03,
    /\.element-check-custom-select\s*\{[\s\S]*?width:\s*var\(--ctrl-box-2x,\s*28px\);[\s\S]*?height:\s*var\(--ctrl-box-2x,\s*28px\);/,
    'La case de sélection multiple en vues liste/quotidienne doit utiliser var(--ctrl-box-2x, 28px)'
  );
  assert.match(
    css03,
    /\.element-check-complete\s*\{[\s\S]*?width:\s*var\(--ctrl-box-2x,\s*28px\);[\s\S]*?height:\s*var\(--ctrl-box-2x,\s*28px\);/,
    'La case de complétion en vues liste/quotidienne doit utiliser var(--ctrl-box-2x, 28px)'
  );
  assert.match(
    css05,
    /\.parent-tree-toggle\s*\{[\s\S]*?width:\s*var\(--ctrl-chevron-size,\s*32px\);[\s\S]*?height:\s*var\(--ctrl-chevron-size,\s*32px\);/,
    'Les chevrons .parent-tree-toggle dans la modale d’élément doivent utiliser var(--ctrl-chevron-size, 32px)'
  );
  assert.match(
    css05,
    /\.modal-backdrop input\[type="checkbox"\][\s\S]*?width:\s*(?:var\(--ctrl-box-2x,\s*28px\)|28px);[\s\S]*?height:\s*(?:var\(--ctrl-box-2x,\s*28px\)|28px);/,
    'Toutes les cases à cocher des modales doivent être au standard 28×28 px (ou modulées par --ctrl-box-2x)'
  );
  assert.match(
    css02,
    /\.multifilter-option input\[type="checkbox"\]\s*\{[\s\S]*?width:\s*(?:var\(--ctrl-box-2x,\s*28px\)|28px);[\s\S]*?height:\s*(?:var\(--ctrl-box-2x,\s*28px\)|28px);/,
    'Les cases à cocher des filtres multicritères doivent être au standard 28×28 px (ou modulées par --ctrl-box-2x)'
  );

  // 2. Demande n°06 : zéro emoji corbeille dans l’UI, icône vectorielle SVG rouge vif sur fond neutre standard
  assert.equal(/🗑️|🗑/.test(allUiCombined), false, 'Aucun emoji corbeille 🗑️ / 🗑 ne doit subsister dans index.html ni src/ui/');
  assert.equal(rawHtml.includes('class="trash-icon-svg"'), true, 'L’icône vectorielle SVG .trash-icon-svg doit être présente dans index.html');
  assert.match(css01, /--trash-icon-color:\s*#ef4444;/, 'Rouge vif #ef4444 attendu pour la corbeille en thème Sombre');
  assert.match(css01, /\[data-theme="clair"\][\s\S]*?--trash-icon-color:\s*#dc2626;/, 'Rouge vif #dc2626 attendu pour la corbeille en thème Clair');
  assert.match(
    css06,
    /\.btn-trash-icon,[\s\S]*?#btn-bulk-delete,[\s\S]*?#btn-delete-element-modal,[\s\S]*?background:\s*var\(--btn-neutral-bg\)\s*!important;/,
    'Les boutons de suppression doivent appliquer le fond neutre standard (--btn-neutral-bg)'
  );

  // 3. Demande n°07 : suppression du petit symbole ✓ ::after sur les icônes actives et bordure périphérique orange contrastée
  assert.equal(
    /header-check-completed:has\(input:checked\)::after[\s\S]*?content:\s*"✓"/.test(css02),
    false,
    'Le petit symbole ✓ (::after) sur les icônes actives doit être supprimé'
  );
  assert.match(
    css01,
    /--active-icon-border:\s*#fb923c;\s*\n\s*--active-icon-ring:\s*#f97316;/,
    'Bordure orange lumineuse (#fb923c / #f97316) requise en thème Sombre'
  );
  assert.match(
    css01,
    /\[data-theme="clair"\][\s\S]*?--active-icon-border:\s*#ea580c;\s*\n\s*--active-icon-ring:\s*#c2410c;/,
    'Bordure orange soutenue à fort contraste (#ea580c / #c2410c) requise en thème Clair'
  );
  assert.match(
    css02,
    /header\.app-header\s+\.header-check-completed:has\(input:checked\)[\s\S]*?border:\s*2px\s+solid\s+var\(--active-icon-border\)\s*!important;/,
    'Les icônes actives de l’en-tête doivent afficher la bordure périphérique orange'
  );

  // 4. Demande n°10 : nuancier élargi en 1 clic + sélecteur système natif <input type="color"> + code #RRGGBB sur les 4 tables de référence uniquement
  assert.equal(
    settingsModalSrc.includes('REF_TABLE_EXTENDED_SWATCHES') &&
      settingsModalSrc.includes('param-ref-hex-input') &&
      settingsModalSrc.includes('ref-color-palette-popover') &&
      settingsModalSrc.includes('data-close-ref-palette'),
    true,
    'Le gestionnaire des 4 tables de référence doit proposer le nuancier élargi en 1 clic (avec fermeture ×), le code #RRGGBB et le sélecteur système <input type="color">'
  );

  // 5. Demande n°03 : bouton « Enregistrer » (sans « l’élément ») dans le pied de #modal-element
  assert.equal(
    rawHtml.includes("Enregistrer l'élément"),
    false,
    'Le libellé « Enregistrer l’élément » ne doit plus figurer dans index.html'
  );
  assert.match(
    rawHtml,
    /id="modal-element"[\s\S]*?<button type="submit" class="btn btn-primary">Enregistrer<\/button>/,
    'Le pied de #modal-element doit afficher le bouton « Enregistrer »'
  );
});

test('Audit Phase 4 : Champs + Titre auto-extensibles (50dvh), Édition/Création directe Personne & Favoris chargés à l’ouverture (n°08, n°05, n°04)', () => {
  const rootDir = process.cwd();
  const rawHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const css05 = fs.readFileSync(path.resolve(rootDir, 'src/styles/05-modals-forms-media.css'), 'utf8');
  const modalManagerSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/modalManager.ts'), 'utf8');
  const elementModalSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/elementEditorAndMediaModal.ts'), 'utf8');
  const settingsModalSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/settingsAndRefTablesModal.ts'), 'utf8');
  const appStateStoreSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/core/appStateStore.ts'), 'utf8');

  // 1. Demande n°08 : #element-form-titre et #voice-fallback-title-input en <textarea rows="1"> auto-extensible plafonné à 50dvh / 50vh
  assert.match(
    rawHtml,
    /<textarea[^>]*id="element-form-titre"[^>]*>\s*<\/textarea>/,
    '#element-form-titre doit être un <textarea>'
  );
  assert.match(
    rawHtml,
    /<textarea(?=[^>]*id="element-form-titre")(?=[^>]*rows="1")(?=[^>]*form-auto-expand)[^>]*>/,
    '#element-form-titre doit posséder rows="1" et .form-auto-expand'
  );
  assert.match(
    rawHtml,
    /<textarea(?=[^>]*id="voice-fallback-title-input")(?=[^>]*rows="1")(?=[^>]*form-auto-expand)[^>]*>\s*<\/textarea>/,
    '#voice-fallback-title-input doit être un <textarea rows="1"> doté de .form-auto-expand'
  );
  assert.match(
    css05,
    /\.modal-backdrop\s+textarea:not\(\[readonly\]\),\s*\.form-auto-expand\s*\{[\s\S]*?max-height:\s*50vh;[\s\S]*?max-height:\s*50dvh;[\s\S]*?overflow-y:\s*auto;/,
    'Les champs multilignes de modales doivent être plafonnés à 50vh / 50dvh avec défilement vertical automatique'
  );
  assert.equal(
    modalManagerSrc.includes('export function syncAutoExpandTextarea') &&
      modalManagerSrc.includes('export function syncModalAutoExpandTextareas'),
    true,
    'modalManager.ts doit exposer syncAutoExpandTextarea et syncModalAutoExpandTextareas'
  );

  // 2. Demande n°05 : Édition directe (double-clic + ✏️) et création directe (➕ + option dédiée) sur les 4 acteurs de #modal-element
  for (const field of ['responsable', 'demandeur', 'executant', 'fournisseur']) {
    assert.match(
      rawHtml,
      new RegExp(`class="actor-select-inline-group"[\\s\\S]*?id="element-form-${field}"[\\s\\S]*?btn-actor-quick-edit[\\s\\S]*?data-actor-edit-for="element-form-${field}"[\\s\\S]*?btn-actor-quick-create[\\s\\S]*?data-actor-create-for="element-form-${field}"`),
      `Le sélecteur #element-form-${field} doit être accompagné des boutons rapides ✏️ et ➕`
    );
  }
  assert.match(
    css05,
    /#modal-personnes\s*\{\s*z-index:\s*1150\s*!important;\s*\}/,
    '#modal-personnes doit s’empiler au-dessus de #modal-element (z-index: 1150)'
  );
  assert.equal(
    elementModalSrc.includes('CREATE_NEW_PERSON_OPTION_VALUE') &&
      elementModalSrc.includes('refreshElementFormActorSelectsPreservingValues') &&
      settingsModalSrc.includes('openPersonModalFromElementActor'),
    true,
    'Le flux complet de création/édition directe d’une personne avec rafraîchissement sans perte doit être câblé'
  );

  // 3. Demande n°04 : 5e onglet « ★ Favoris du Menu » dans Paramètres (sans sélecteur de couleur) + chargement à l’ouverture de l’agenda
  assert.equal(
    settingsModalSrc.includes('data-ref-tab="favoris_menu"') &&
      settingsModalSrc.includes('★ Favoris du Menu') &&
      settingsModalSrc.includes('btn-reset-param-menu-favorites'),
    true,
    'settingsAndRefTablesModal.ts doit exposer le 5e onglet « ★ Favoris du Menu » et le bouton de réinitialisation'
  );
  const favorisTabBranch = settingsModalSrc.split("if (activeParamRefTab === 'favoris_menu')")[1]?.split('const activeRefKind')[0] || '';
  assert.equal(
    favorisTabBranch.length > 100 &&
      !favorisTabBranch.includes('type="color"') &&
      !favorisTabBranch.includes('param-ref-hex-input'),
    true,
    'Le 5e onglet « ★ Favoris du Menu » ne doit comporter aucun sélecteur de couleur (réservé aux 4 tables de référence)'
  );
  assert.equal(
    appStateStoreSrc.includes('main_menu_favorites') &&
      appStateStoreSrc.includes('__refreshMainMenuFavoritesUI'),
    true,
    'applyAgendaRecordToAppState doit restaurer main_menu_favorites dès l’ouverture ou le changement d’agenda'
  );
});

test('Audit Lot 8 demandes : rotation synchrone #header-sync-badge (400 ms + verrou), contraste calendrier multi-thèmes, #modal-display-sizes, copier-coller libre, 3 réinitialisations séparées et Regex exclusive', () => {
  const rootDir = process.cwd();
  const rawHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const css01 = fs.readFileSync(path.resolve(rootDir, 'src/styles/01-themes-and-base.css'), 'utf8');
  const css03 = fs.readFileSync(path.resolve(rootDir, 'src/styles/03-list-and-hierarchy.css'), 'utf8');
  const css04 = fs.readFileSync(path.resolve(rootDir, 'src/styles/04-calendars-and-zoom.css'), 'utf8');
  const css05 = fs.readFileSync(path.resolve(rootDir, 'src/styles/05-modals-forms-media.css'), 'utf8');
  const storageModalSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/storageVaultAndConflictModals.ts'), 'utf8');
  const themeTypoSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/core/themeAndTypographyUi.ts'), 'utf8');
  const displaySizesSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/displaySizesModal.ts'), 'utf8');
  const bootstrapSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/bootstrapApp.ts'), 'utf8');
  const elemEditorSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/elementEditorAndMediaModal.ts'), 'utf8');
  const listDailySrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/views/listAndDailyViews.ts'), 'utf8');
  const settingsSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/settingsAndRefTablesModal.ts'), 'utf8');
  const mainMenuSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/mainMenuAndPrintModals.ts'), 'utf8');
  const manualHtmlSrc = fs.readFileSync(path.resolve(rootDir, 'src/userManualHtml.ts'), 'utf8');

  // 1.1 #header-sync-badge : pointerdown + touchstart + click clavier, .is-io-active synchrone, isManualSyncInFlight, 400 ms, try/finally
  assert.equal(storageModalSrc.includes('isManualSyncInFlight'), true, 'Verrou synchrone isManualSyncInFlight requis');
  assert.equal(storageModalSrc.includes('pointerdown') && storageModalSrc.includes('touchstart'), true, 'Écouteurs pointerdown et touchstart requis');
  assert.equal(
    storageModalSrc.includes("classList.add('is-io-active')") &&
      storageModalSrc.includes("setAttribute('data-sync-level', 'busy')") &&
      storageModalSrc.includes("setAttribute('aria-busy', 'true')") &&
      storageModalSrc.includes('offsetWidth'),
    true,
    'Activation synchrone immédiate avec reflow léger requise sur #header-sync-badge'
  );
  assert.equal(storageModalSrc.includes('400') && storageModalSrc.includes('finally'), true, 'Maintien minimal 400 ms et bloc finally requis');

  // 1.2 Contraste icône sélecteur de date multi-thèmes + états :hover (sans scale) / :focus-visible / :disabled
  assert.match(css01, /:root,\s*\[data-theme="sombre"\][\s\S]*?color-scheme:\s*dark;/, 'color-scheme: dark requis sur le thème sombre');
  assert.match(css01, /\[data-theme="clair"\][\s\S]*?color-scheme:\s*light;/, 'color-scheme: light requis sur le thème clair');
  assert.equal(themeTypoSrc.includes('colorScheme'), true, 'Calcul dynamique de documentElement.style.colorScheme requis dans themeAndTypographyUi.ts');
  assert.equal(css01.includes('--date-picker-icon-fg') && css01.includes('--date-picker-icon-bg') && css01.includes('--date-picker-icon-border'), true);
  assert.match(css05, /::-webkit-calendar-picker-indicator:hover[\s\S]*?background-color:/, 'État :hover requis sur ::-webkit-calendar-picker-indicator');
  assert.equal(/::-webkit-calendar-picker-indicator:hover\s*\{[^}]*scale\s*\(/.test(css05), false, 'Aucun effet scale() sur le survol du calendrier');
  assert.match(css05, /::-webkit-calendar-picker-indicator:focus-visible/, 'État :focus-visible requis');
  assert.match(css05, /input\[type="date"\]:disabled::-webkit-calendar-picker-indicator/, 'État :disabled requis');

  // 4.1 Modale #modal-display-sizes, indépendance vis-à-vis de la police globale et restauration synchrone dans initApp()
  assert.equal(rawHtml.includes('id="btn-header-display-sizes"'), true, '#btn-header-display-sizes requis dans index.html');
  assert.equal(rawHtml.includes('id="modal-display-sizes"'), true, '#modal-display-sizes requise dans index.html');
  assert.equal(rawHtml.includes('data-close-modal="modal-display-sizes"'), true, 'Bouton × requis sur #modal-display-sizes');
  assert.equal(
    themeTypoSrc.includes('--ui-menu-btn-scale') &&
      themeTypoSrc.includes('--ui-checkbox-size-px') &&
      themeTypoSrc.includes('--ui-collapse-btn-size-px'),
    true,
    'Variables dédiées des 3 groupes requises dans themeAndTypographyUi.ts'
  );
  assert.equal(
    displaySizesSrc.includes('display-size-menu-range') &&
      displaySizesSrc.includes('display-size-checkbox-range') &&
      displaySizesSrc.includes('display-size-collapse-range') &&
      displaySizesSrc.includes('resetAllDisplaySizes'),
    true,
    'Curseurs, boutons +/- et réinitialisations individuelles/globale requis dans displaySizesModal.ts'
  );
  assert.equal(
    bootstrapSrc.includes('applyDisplaySizesToDOM') &&
      bootstrapSrc.includes('bindDisplaySizesModalEvents'),
    true,
    'Restauration synchrone des 3 groupes de tailles dès initApp() requise'
  );

  // 4.2 Copier-coller libre en lecture/édition et arbitrage avec le glisser-déposer
  assert.match(css03, /\.element-card\s*\{[\s\S]*?user-select:\s*text;/, 'user-select: text requis sur les éléments de vue Liste');
  assert.match(css04, /\.cal-element-chip[\s\S]*?user-select:\s*text;/, 'user-select: text requis sur les éléments des calendriers');
  assert.equal(elemEditorSrc.includes('sanitizeSingleLinePasteText') && elemEditorSrc.includes("addEventListener('paste'"), true);
  assert.equal(
    listDailySrc.includes('shouldSuppressElementDragForTextSelection') &&
      listDailySrc.includes('shouldSuppressElementClickForTextSelection'),
    true,
    'Arbitrage sélection de texte vs glisser-déposer et ouverture de fiche câblé dans listAndDailyViews.ts'
  );

  // 4.3 Trois réinitialisations par groupe indépendantes avec confirmation modale interne + absence de recherche par mots-clés
  assert.equal(
    settingsSrc.includes('confirmAndResetCriteriaOrder') &&
      settingsSrc.includes('confirmAndResetElementsManualOrder') &&
      mainMenuSrc.includes('btn-mm-reset-elements-order'),
    true,
    'Les réinitialisations séparées par groupe doivent être exposées et protégées par confirmation modale interne'
  );
  assert.equal(
    /recherche\s+par\s+mots[- ]clés/i.test(manualHtmlSrc),
    false,
    'Aucune mention fonctionnelle de la recherche par mots-clés ne doit subsister dans userManualHtml.ts'
  );

  // Option 5 tactile : appui long 1 doigt restauré sur mobile + déverrouillage texte par appui court simultané à 2 doigts
  const css06 = fs.readFileSync(path.resolve(rootDir, 'src/styles/06-print-touch-responsive.css'), 'utf8');
  const calZoomTouchSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/views/calendarZoomAndTouchTooltips.ts'), 'utf8');
  assert.equal(
    css06.includes('is-touch-text-unlocked') &&
      calZoomTouchSrc.includes('setupTouchTwoFingerTextUnlock') &&
      bootstrapSrc.includes('setupTouchTwoFingerTextUnlock'),
    true,
    'Le déverrouillage tactile du texte par appui court simultané à 2 doigts (Option 5) doit être câblé'
  );
});

test('v1.7.2.8 Sections 3 & 4 — Audit exhaustif des 34 clés dans #modal-parametres (6 sections thématiques), transactionnalité Annuler/Échap et configurateur de périodicité dans #modal-element', async () => {
  const { TABLE_DEFAULT_COLUMNS } = await import('../logic.ts');
  const rootDir = process.cwd();
  const rawHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const settingsSrc = fs.readFileSync(
    path.resolve(rootDir, 'src/ui/modals/settingsAndRefTablesModal.ts'),
    'utf8'
  );
  const recBuilderSrc = fs.readFileSync(
    path.resolve(rootDir, 'src/ui/core/recurrenceBuilderUi.ts'),
    'utf8'
  );

  // 1. Les 35 clés persistées de TABLE_DEFAULT_COLUMNS.parametres sont toutes lues/écrites dans settingsAndRefTablesModal.ts
  assert.equal(TABLE_DEFAULT_COLUMNS.parametres.length, 35);
  for (const paramKey of TABLE_DEFAULT_COLUMNS.parametres) {
    assert.equal(
      settingsSrc.includes(paramKey),
      true,
      `La clé de paramètre "${paramKey}" doit être gérée dans settingsAndRefTablesModal.ts`
    );
  }

  // 2. Présence des 6 sections thématiques et des nouveaux contrôles de #modal-parametres dans index.html
  const paramModalMatch = rawHtml.match(/id="modal-parametres"[\s\S]*?<\/form>/);
  assert.ok(paramModalMatch, '#modal-parametres doit contenir #form-parametres');
  const paramModalHtml = paramModalMatch[0];
  const sectionCount = (paramModalHtml.match(/class="param-thematic-section"/g) || []).length;
  assert.equal(sectionCount, 6, 'Exactement 6 sections thématiques (.param-thematic-section) attendues dans #modal-parametres');

  const requiredParamControlIds = [
    'param-form-nom',
    'param-form-fichier',
    'param-form-langue',
    'param-form-fuseau-horaire',
    'param-form-notifications-actives',
    'param-form-notifications-muette',
    'param-form-retention',
    'param-form-theme',
    'param-form-interface-mode',
    'param-form-color-criterion',
    'param-form-frame-height',
    'param-form-view-font-family',
    'param-form-view-font-size',
    'param-form-menu-button-scale',
    'param-form-checkbox-size',
    'param-form-collapse-button-size',
    'param-form-cal-month-zoom',
    'param-form-cal-week-zoom',
    'param-form-dernier-mois',
    'param-form-jour-semaine',
    'param-form-max-elements-day',
    'param-form-jours-ouvres-auto',
    'param-form-jours-non-travailles',
    'param-form-default-rec-unit',
    'param-form-default-rec-freq',
    'param-form-default-rec-interval',
    'param-form-rec-horizon-months',
    'param-form-header-rows-vis',
    'param-form-autosave-delay',
    'param-form-max-server-backups',
    'btn-param-open-custom-sort',
    'param-ref-tables-manager',
  ];
  for (const cid of requiredParamControlIds) {
    assert.equal(
      paramModalHtml.includes(`id="${cid}"`),
      true,
      `Contrôle #${cid} requis dans #modal-parametres`
    );
  }

  // 3. Transactionnalité stricte : snapshot à l'ouverture et rollback à la fermeture non validée
  assert.equal(
    settingsSrc.includes('parametresModalSnapshot') &&
      settingsSrc.includes('rollbackParametresModalSnapshot') &&
      settingsSrc.includes('registerModalCloseHook') &&
      settingsSrc.includes("id === 'modal-parametres'"),
    true,
    'Snapshot transactionnel et rollback sur fermeture non soumise requis pour #modal-parametres'
  );

  // 4. Configurateur dynamique dans #modal-element et #modal-bulk-edit + Mode d'emploi PDF + vocabulaire strict « élément / sous-élément »
  assert.equal(rawHtml.includes('id="element-recurrence-builder"'), true);
  assert.equal(rawHtml.includes('id="bulk-edit-recurrence-builder"'), true);
  assert.equal(rawHtml.includes('id="element-form-periode"'), false, 'Ancien select caché #element-form-periode supprimé');
  assert.equal(rawHtml.includes('id="bulk-edit-periode"'), false, 'Ancien select caché #bulk-edit-periode supprimé');
  assert.equal(
    recBuilderSrc.includes('Aucun jour coché : répartition automatique') &&
      recBuilderSrc.includes('if (this.state.daysOfWeek.length > 0)') &&
      recBuilderSrc.includes('daysOfWeek = cleanDays.length > 0 ? cleanDays : undefined'),
    true,
    'Semaine doit autoriser 0 jour coché (répartition automatique depuis D0) et synchroniser Fréquence sur les jours actifs'
  );
  const elemEditorSrc = fs.readFileSync(
    path.resolve(rootDir, 'src/ui/modals/elementEditorAndMediaModal.ts'),
    'utf8'
  );
  assert.equal(
    elemEditorSrc.includes('Math.floor(absId / 100000)'),
    true,
    'openElementModal doit décoder les identifiants virtuels négatifs sans collision (/ 100000)'
  );
  const manualHtmlSrc = fs.readFileSync(path.resolve(rootDir, 'src/userManualHtml.ts'), 'utf8');
  assert.equal(
    manualHtmlSrc.includes('Périodicité hiérarchique, occurrences intra-journalières et dissociation') &&
      manualHtmlSrc.includes('Prochaine occurrence active'),
    true,
    'userManualHtml.ts doit documenter le configurateur hiérarchique, les occurrences (2) et le tri par Prochaine occurrence active'
  );
  assert.equal(/\bsous-t[aâ]ches?\b|\bt[aâ]ches?\b/i.test(recBuilderSrc), false, 'Zéro vocabulaire tâche/sous-tâche dans recurrenceBuilderUi.ts');
  assert.equal(/\bsous-t[aâ]ches?\b|\bt[aâ]ches?\b/i.test(manualHtmlSrc), false, 'Zéro vocabulaire tâche/sous-tâche dans userManualHtml.ts');
});

test('Prompt 3 — Exhaustivité 34/34 de PARAMETRES_MODAL_CONTROL_REGISTRY, transactionnalité Annuler/Échap vs Enregistrer et fiche récapitulative 6 sections', async () => {
  const { TABLE_DEFAULT_COLUMNS } = await import('../logic.ts');
  const {
    PARAMETRES_MODAL_CONTROL_REGISTRY,
    openParametresModal,
    buildDraftParametresFromModalForm,
    handleParametresSubmit,
    syncNotificationsMuteUI,
  } = await import('../ui/modals/settingsAndRefTablesModal.ts');
  const { closeModal } = await import('../ui/modals/modalManager.ts');
  const { AppState, STORAGE_KEY_CHECKBOX_SIZE, getTodayISO } = await import(
    '../ui/core/appStateStore.ts'
  );
  const { getActiveDefaultZipFilename } = await import('../ui/core/backupImportExportUi.ts');
  const { buildParamsRowsList, generateParametresFicheInnerHtml } = await import(
    '../ui/core/printAndSpreadsheetUi.ts'
  );

  const rootDir = process.cwd();
  const rawHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const paramModalMatch = rawHtml.match(/id="modal-parametres"[\s\S]*?<\/form>/);
  assert.ok(paramModalMatch, '#modal-parametres doit être présent dans index.html');
  const paramModalHtml = paramModalMatch[0];

  // 1. Couverture bijective 35/35 entre TABLE_DEFAULT_COLUMNS.parametres et PARAMETRES_MODAL_CONTROL_REGISTRY
  const expectedKeys = [...TABLE_DEFAULT_COLUMNS.parametres].sort();
  const registryKeys = Object.keys(PARAMETRES_MODAL_CONTROL_REGISTRY).sort();
  assert.equal(expectedKeys.length, 35);
  assert.deepEqual(
    registryKeys,
    expectedKeys,
    'PARAMETRES_MODAL_CONTROL_REGISTRY doit couvrir exactement les 35 clés persistées de Parametres'
  );

  // Chaque clé pointe vers une section thématique valide (1..6) et un contrôle DOM réel dans #modal-parametres
  const seenSections = new Set<number>();
  for (const [paramKey, meta] of Object.entries(PARAMETRES_MODAL_CONTROL_REGISTRY)) {
    assert.equal(
      meta.section >= 1 && meta.section <= 6,
      true,
      `Section invalide pour ${paramKey}`
    );
    seenSections.add(meta.section);
    assert.equal(
      paramModalHtml.includes(`id="${meta.controlId}"`),
      true,
      `Le contrôle #${meta.controlId} déclaré pour "${paramKey}" doit exister dans #modal-parametres`
    );
  }
  assert.deepEqual([...seenSections].sort(), [1, 2, 3, 4, 5, 6]);

  // Contrôles couplés curseurs + numériques et bornes HTML conformes aux bornes domaine
  assert.equal(paramModalHtml.includes('id="param-timezone-datalist"'), true);
  assert.equal(paramModalHtml.includes('id="param-form-menu-button-scale-range"'), true);
  assert.equal(paramModalHtml.includes('id="param-form-element-badge-button-scale-range"'), true);
  assert.equal(paramModalHtml.includes('id="param-form-checkbox-size-range"'), true);
  assert.equal(paramModalHtml.includes('id="param-form-collapse-button-size-range"'), true);
  assert.equal(paramModalHtml.includes('id="param-form-cal-month-zoom-range"'), true);
  assert.equal(paramModalHtml.includes('id="param-form-cal-week-zoom-range"'), true);
  assert.equal(paramModalHtml.includes('data-param-hdr-row-fixed="row1"'), true);

  // 2. Test unitaire transactionnel (ouverture -> édition brouillon -> annulation par closeModal -> rollback intégral)
  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  const prevLs = (globalThis as any).localStorage;
  const memLs = new MemoryLocalStorage();
  memLs.setItem(STORAGE_KEY_CHECKBOX_SIZE, '28');

  const controls = new Map<string, any>();
  const makeControl = (id: string, initialValue = '', initialChecked = false) => {
    const classes = new Set<string>();
    const attrs = new Map<string, string>();
    const ctrl: any = {
      id,
      value: initialValue,
      checked: initialChecked,
      disabled: false,
      placeholder: '',
      innerHTML: '',
      textContent: '',
      style: {
        fontFamily: '',
        colorScheme: '',
        setProperty(k: string, v: string) {
          (this as Record<string, unknown>)[k] = v;
        },
        removeProperty(k: string) {
          delete (this as Record<string, unknown>)[k];
        },
      },
      dataset: {},
      classList: {
        add: (...names: string[]) => names.forEach((n) => classes.add(n)),
        remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
        toggle: (n: string, force?: boolean) => {
          if (force === undefined) {
            if (classes.has(n)) {
              classes.delete(n);
              return false;
            }
            classes.add(n);
            return true;
          }
          if (force) classes.add(n);
          else classes.delete(n);
          return force;
        },
        contains: (n: string) => classes.has(n),
      },
      setAttribute: (k: string, v: string) => attrs.set(k, String(v)),
      getAttribute: (k: string) => (attrs.has(k) ? attrs.get(k)! : null),
      removeAttribute: (k: string) => attrs.delete(k),
      querySelector: () => null,
      querySelectorAll: () => [],
      appendChild: () => {},
      focus: () => {},
    };
    controls.set(id, ctrl);
    return ctrl;
  };

  for (const meta of Object.values(PARAMETRES_MODAL_CONTROL_REGISTRY)) {
    makeControl(meta.controlId);
  }
  [
    'modal-parametres',
    'param-timezone-datalist',
    'param-lbl-notifications-muette',
    'param-form-menu-button-scale-range',
    'param-form-element-badge-button-scale-range',
    'param-form-checkbox-size-range',
    'param-form-collapse-button-size-range',
    'param-form-cal-month-zoom-range',
    'param-form-cal-week-zoom-range',
  ].forEach((id) => {
    if (!controls.has(id)) makeControl(id);
  });

  const nwdSamedi = makeControl('nwd-sam', 'Samedi', true);
  const nwdDimanche = makeControl('nwd-dim', 'Dimanche', true);
  const hdrRow2 = makeControl('hdr-r2', '', false);
  hdrRow2.dataset.paramHdrRow = 'row2';
  const hdrRow3 = makeControl('hdr-r3', '', true);
  hdrRow3.dataset.paramHdrRow = 'row3';
  const docElem = makeControl('html-root');
  const bodyElem = makeControl('body-root');

  const fakeDoc: any = {
    documentElement: docElem,
    body: bodyElem,
    activeElement: null,
    getElementById: (id: string) => controls.get(id) ?? null,
    querySelector: () => null,
    querySelectorAll: (sel: string) => {
      if (sel.includes('#param-form-jours-non-travailles')) return [nwdSamedi, nwdDimanche];
      if (sel.includes('#param-form-header-rows-vis')) return [hdrRow2, hdrRow3];
      if (sel === '.modal-overlay.is-open') return [];
      return [];
    },
  };

  const savedParamsSnapshot = JSON.parse(JSON.stringify(AppState.parametres));
  const savedMonthZoom = AppState.calMonthlyZoom;
  const savedWeekZoom = AppState.calWeeklyZoom;

  try {
    (globalThis as any).localStorage = memLs;
    (globalThis as any).document = fakeDoc;
    (globalThis as any).window = { document: fakeDoc, localStorage: memLs };

    AppState.parametres = {
      ...buildTestParametres('Agenda Initial'),
      theme: 'sombre',
      interface_mode: 'étendu',
      element_color_criterion: 'priorites',
      checkbox_size: 28,
      calendar_month_zoom: 1.15,
      calendar_week_zoom: 1.25,
      default_recurrence_unit: 'mois',
      recurrence_projection_horizon_months: 24,
    };
    AppState.calMonthlyZoom = 1.15;
    AppState.calWeeklyZoom = 1.25;

    openParametresModal();
    controls.get('modal-parametres')!.classList.add('is-open');

    assert.equal(controls.get('param-form-nom')!.value, 'Agenda Initial');
    assert.equal(controls.get('param-form-checkbox-size')!.value, '28');
    assert.equal(controls.get('param-form-cal-month-zoom-range')!.value, '115');

    // Désactivation des notifications -> verrouillage de notifications_muette
    controls.get('param-form-notifications-actives')!.checked = false;
    syncNotificationsMuteUI();
    assert.equal(controls.get('param-form-notifications-muette')!.disabled, true);

    // Modification de champs brouillon dans le formulaire (sans soumettre)
    controls.get('param-form-nom')!.value = 'Brouillon Non Soumis';
    controls.get('param-form-theme')!.value = 'clair';
    controls.get('param-form-interface-mode')!.value = 'succinct';
    controls.get('param-form-menu-button-scale')!.value = '135';
    controls.get('param-form-element-badge-button-scale')!.value = '140';
    controls.get('param-form-checkbox-size')!.value = '40';
    controls.get('param-form-cal-month-zoom')!.value = '2.25';
    controls.get('param-form-default-rec-unit')!.value = 'semaine';
    controls.get('param-form-rec-horizon-months')!.value = '36';
    bodyElem.setAttribute('data-preview-color-criterion', 'statuts');

    // Le constructeur de brouillon lit bien les 35 clés modifiées pour l'aperçu d'impression
    const draft = buildDraftParametresFromModalForm();
    assert.equal(draft.liste_nom, 'Brouillon Non Soumis');
    assert.equal(draft.liste_fichier, 'Brouillon Non Soumis.zip');
    assert.equal(draft.interface_mode, 'succinct');
    assert.equal(draft.menu_button_scale, 135);
    assert.equal(draft.element_badge_button_scale, 140);
    assert.equal(draft.checkbox_size, 40);
    assert.equal(draft.calendar_month_zoom, 2.25);
    assert.equal(draft.default_recurrence_unit, 'semaine');
    assert.equal(draft.recurrence_projection_horizon_months, 36);

    // Mais AppState.parametres n'a pas été muté prématurément avant validation
    assert.equal(AppState.parametres.liste_nom, 'Agenda Initial');
    assert.equal(AppState.parametres.menu_button_scale ?? 100, 100);
    assert.equal(AppState.parametres.element_badge_button_scale ?? 100, 100);
    assert.equal(AppState.parametres.checkbox_size, 28);

    // Fermeture sans validation (Annuler / Échap / ×) -> rollback transactionnel intégral
    closeModal('modal-parametres');
    assert.equal(AppState.parametres.liste_nom, 'Agenda Initial');
    assert.equal(AppState.parametres.theme, 'sombre');
    assert.equal(AppState.parametres.interface_mode, 'étendu');
    assert.equal(AppState.parametres.menu_button_scale ?? 100, 100);
    assert.equal(AppState.parametres.element_badge_button_scale ?? 100, 100);
    assert.equal(AppState.parametres.checkbox_size, 28);
    assert.equal(AppState.calMonthlyZoom, 1.15);
    assert.equal(memLs.getItem(STORAGE_KEY_CHECKBOX_SIZE), '28');
    assert.equal(bodyElem.getAttribute('data-preview-color-criterion'), null);

    // 3. Validation (handleParametresSubmit) -> prise en compte et exécution immédiate de tous les paramètres
    const savedElements = [...AppState.elements];
    const savedCalDate = AppState.calDate;
    AppState.calDate = new Date(2026, 11, 15);
    AppState.parametres.interface_mode = 'succinct';
    AppState.expandedElements.clear();
    AppState.expandedDailyElements.clear();
    AppState.elements = [
      {
        id_element: 101,
        selection: false,
        titre_element: 'Élément actif test',
        date_prevue: '2026-12-15',
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
        priorite: 'Normale',
        statut: 'Active',
        statutId: 'stat_active',
        recursif: false,
      },
      {
        id_element: 102,
        selection: false,
        titre_element: 'Élément corbeille expiré',
        date_prevue: '2026-10-01',
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
        priorite: 'Normale',
        statut: 'Supprimé',
        statutId: 'stat_supprime',
        recursif: false,
        updatedAt: '2020-01-01T00:00:00.000Z',
      },
    ];

    openParametresModal();
    controls.get('modal-parametres')!.classList.add('is-open');
    controls.get('param-form-nom')!.value = 'Agenda Validé';
    controls.get('param-form-fichier')!.value = 'Archive_Client_Speciale';
    controls.get('param-form-langue')!.value = 'en';
    controls.get('param-form-fuseau-horaire')!.value = 'Pacific/Kiritimati';
    controls.get('param-form-retention')!.value = '3';
    controls.get('param-form-dernier-mois')!.value = '2'; // Mars (index 2)
    controls.get('param-form-interface-mode')!.value = 'étendu';
    controls.get('param-form-cal-month-zoom')!.value = '1.5';
    controls.get('param-form-cal-week-zoom')!.value = '1.4';
    controls.get('param-form-default-rec-unit')!.value = 'jour';
    controls.get('param-form-default-rec-freq')!.value = '3';
    controls.get('param-form-default-rec-interval')!.value = '2';
    controls.get('param-form-rec-horizon-months')!.value = '18';

    await handleParametresSubmit({ preventDefault: () => {} } as unknown as Event);

    assert.equal(AppState.parametres.liste_nom, 'Agenda Validé');
    assert.equal(AppState.parametres.liste_fichier, 'Archive_Client_Speciale.zip');
    assert.equal(getActiveDefaultZipFilename(), 'Archive_Client_Speciale.zip');
    assert.equal(docElem.lang, 'en');
    assert.equal(AppState.parametres.fuseau_horaire, 'Pacific/Kiritimati');
    assert.equal(getTodayISO(new Date('2026-05-10T22:30:00.000Z')), '2026-05-11');
    assert.equal(AppState.calDate.getMonth(), 2, 'dernier_mois doit positionner immédiatement calDate sur Mars');
    assert.equal(AppState.expandedElements.has(101), true, 'interface_mode étendu doit déplier immédiatement la Liste');
    assert.equal(AppState.expandedDailyElements.has(101), true, 'interface_mode étendu doit déplier immédiatement la Vue Journée');
    assert.equal(
      AppState.elements.some((el) => el.id_element === 102),
      false,
      'suppression_jours doit purger immédiatement les éléments expirés de la corbeille'
    );
    assert.equal(AppState.calMonthlyZoom, 1.5);
    assert.equal(AppState.calWeeklyZoom, 1.4);
    assert.equal(AppState.parametres.default_recurrence_unit, 'jour');
    assert.equal(AppState.parametres.default_recurrence_frequency, 3);
    assert.equal(AppState.parametres.default_recurrence_interval, 2);
    assert.equal(AppState.parametres.recurrence_projection_horizon_months, 18);

    AppState.elements = savedElements;
    AppState.calDate = savedCalDate;

    // 4. Fiche récapitulative des paramètres (6 sections thématiques & 34 paramètres en 22 lignes consolidées)
    const rows = buildParamsRowsList(draft);
    assert.equal(rows.length, 22, 'Toutes les 22 lignes consolidées des 6 sections doivent être générées');
    const ficheHtml = generateParametresFicheInnerHtml(draft);
    assert.equal(ficheHtml.includes('01. Identité &amp; Comportement général'), true);
    assert.equal(ficheHtml.includes('02. Affichage, Thème &amp; Typographie des Vues'), true);
    assert.equal(ficheHtml.includes('03. Jours prestés, Semaine &amp; Capacité journalière'), true);
    assert.equal(ficheHtml.includes('04. Périodicités &amp; Récurrences par défaut'), true);
    assert.equal(ficheHtml.includes('05. Disposition de l&#039;En-tête, Favoris &amp; Ordres personnalisés'), true);
    assert.equal(ficheHtml.includes('06. Import / Export &amp; Sauvegarde automatique'), true);
    assert.equal(/\bsous-t[aâ]ches?\b|\bt[aâ]ches?\b/i.test(ficheHtml), false);
  } finally {
    if (AppState.autosaveIntervalId) {
      clearInterval(AppState.autosaveIntervalId);
      AppState.autosaveIntervalId = null;
    }
    if (AppState.remotePullIntervalId) {
      clearInterval(AppState.remotePullIntervalId);
      AppState.remotePullIntervalId = null;
    }
    appPowerGovernor.dispose();
    AppState.parametres = savedParamsSnapshot;
    AppState.calMonthlyZoom = savedMonthZoom;
    AppState.calWeeklyZoom = savedWeekZoom;
    AppState.expandedElements.clear();
    AppState.expandedDailyElements.clear();
    AppState.expandedListControls.clear();
    AppState.expandedDailyControls.clear();
    (globalThis as any).document = prevDoc;
    (globalThis as any).window = prevWin;
    (globalThis as any).localStorage = prevLs;
  }
});

test('Étape 6 / Proposition 13 : surgicalAndProgressiveView génère le balisage de carte sans fuite de vocabulaire, respecte les plafonds modulaires et pilote le rendu progressif', async () => {
  const rootDir = process.cwd();
  const surgicalViewSrc = fs.readFileSync(
    path.resolve(rootDir, 'src/ui/views/surgicalAndProgressiveView.ts'),
    'utf8'
  );
  const incrementalCacheSrc = fs.readFileSync(
    path.resolve(rootDir, 'src/domain/incrementalViewCache.ts'),
    'utf8'
  );

  // 1. Conformité stricte au vocabulaire exclusif « élément / sous-élément »
  assert.equal(/\bt[aâ]ch/i.test(surgicalViewSrc), false);
  assert.equal(/\bt[aâ]ch/i.test(incrementalCacheSrc), false);

  // 2. Présence des mécanismes clés de mise à jour chirurgicale et de rendu progressif pausable
  assert.equal(surgicalViewSrc.includes('replaceListCardElementShellInDom'), true);
  assert.equal(surgicalViewSrc.includes('renderListRootTreeWithProgressiveSupport'), true);
  assert.equal(surgicalViewSrc.includes('progressive-list-sentinel'), true);
  assert.equal(surgicalViewSrc.includes('appPowerGovernor.isSleeping()'), true);

  // 3. Test direct des générateurs HTML de carte et des compteurs progressifs
  const SP = await import('../ui/views/surgicalAndProgressiveView');
  const L = await import('../logic');
  const refs = L.createDefaultReferenceTables();
  const sampleElements: any[] = [
    { id_element: 1, selection: false, titre_element: 'Programme Directeur', date_prevue: '2026-09-10', duree_prevue: 120, duree_reelle: 30, id_responsable: 1, priorite: 'Urgent', prioriteId: 'prio_urgent', statut: 'Active', statutId: 'stat_active', recursif: false, parentId: null, notes: 'Note stratégique' },
    { id_element: 2, selection: false, titre_element: 'Sous-volet Opérationnel', date_prevue: '2026-09-11', duree_prevue: 45, duree_reelle: 0, id_responsable: 1, priorite: 'Normale', prioriteId: 'prio_normale', statut: 'Active', statutId: 'stat_active', recursif: false, parentId: 1 },
  ];
  const hIdx = L.defaultIncrementalProjectionCache.getHierarchyIndex(sampleElements, refs);
  const tree = L.buildNestedElementTree(sampleElements, sampleElements, refs, { hierarchyIndex: hIdx });
  assert.equal(tree.length, 1);

  const cardHtml = SP.buildListCardNodeHtml(tree[0], hIdx, '2026-09-01');
  assert.equal(cardHtml.includes('data-element-key="real:1"'), true);
  assert.equal(cardHtml.includes('Programme Directeur'), true);
  assert.equal(cardHtml.includes('element-subelement-count'), true);
  assert.equal(/\bt[aâ]ch/i.test(cardHtml), false);

  SP.cancelPendingProgressiveListRender();
  const progStats = SP.getProgressiveRenderStats();
  assert.equal(progStats.isStreaming, false);
  assert.equal(progStats.threshold, 80);
});

test('Audit Global — Prise en charge complète du 5e rôle Sous-traitant (modale élément, édition en masse, brouillons temps réel et impression fiche)', async () => {
  const html = readIndexHtmlWithStyles(process.cwd());
  assert.equal(html.includes('id="element-form-sous-traitant"'), true, 'index.html doit exposer #element-form-sous-traitant dans #modal-element');
  assert.equal(html.includes('id="bulk-edit-sous-traitant"'), true, 'index.html doit exposer #bulk-edit-sous-traitant dans #modal-bulk-edit');

  const DraftUi = await import('../ui/core/formDraftPersistenceUi.ts');
  const baseDraft = { editingElementId: 10, date_prevue: '2026-10-01', prioriteId: 'prio_normale', titre_element: 'Audit lot sous-traitance', statutId: 'stat_active', categoryIds: [], parentId: '', desc: '', notes: '', id_responsable: '1', id_demandeur: '', id_executant: '', id_fournisseur: '', id_sous_traitant: '', duree_prevue: '0', duree_reelle: '0', medias: [], recurrenceDraft: null };
  const sigA = DraftUi.buildComparableElementDraftSignature(baseDraft);
  const sigB = DraftUi.buildComparableElementDraftSignature({ ...baseDraft, id_sous_traitant: '4' });
  assert.notEqual(sigA, sigB, 'Modifier id_sous_traitant doit modifier la signature de brouillon temps réel');
});

test('Série complète Colonne B ("Clay 3D Satiné", 1B..72B) : SVG vectoriels 100 % autonomes hors-ligne et définitions partagées #clay-3d-shared-defs', () => {
  const indexHtml = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  assert.ok(
    indexHtml.includes('id="clay-3d-shared-defs"'),
    'index.html doit embarquer le bloc SVG partagé #clay-3d-shared-defs'
  );
  assert.ok(
    CLAY_SHARED_DEFS_SVG.includes('id="clayWhite"') &&
      CLAY_SHARED_DEFS_SVG.includes('id="clayBg_blue"') &&
      CLAY_SHARED_DEFS_SVG.includes('id="clayAcc_emerald"'),
    'CLAY_SHARED_DEFS_SVG doit définir clayWhite et les dégradés radiaux Clay 3D'
  );

  for (let i = 1; i <= 72; i += 1) {
    const code = `${i}B` as ClayIconCode;
    assert.ok(CLAY_ICON_SPECS[code], `L'icône Colonne B ${code} doit être définie`);
    const svg = clayIconSvg(code, { size: 20 });
    assert.match(svg, new RegExp(`^<svg[^>]*data-clay-icon="${code}"[^>]*>[\\s\\S]+<\\/svg>$`));
    assert.doesNotMatch(svg, /https?:\/\/|\/icones_catalogue\//i);
  }

  for (const variant of ['11B_unlocked', '13B_collapse', '39B_collapse'] as ClayIconCode[]) {
    const svg = clayIconSvg(variant, { size: 20 });
    assert.match(svg, new RegExp(`data-clay-icon="${variant}"`));
    assert.doesNotMatch(svg, /https?:\/\/|\/icones_catalogue\//i);
  }

  const trashSvg = clayIconSvg('43B', { className: 'trash-icon-svg', size: 16 });
  assert.ok(
    trashSvg.includes('class="trash-icon-svg"') && trashSvg.includes('data-clay-icon="43B"'),
    'L’icône de suppression 43B doit préserver strictement la classe .trash-icon-svg'
  );
});

test('Boutons à icône 100 % transparents et adaptation automatique des tailles d’icônes (sur boutons et hors boutons)', () => {
  const indexHtml = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  const css01 = fs.readFileSync(path.join(process.cwd(), 'src/styles/01-themes-and-base.css'), 'utf8');
  const css06 = fs.readFileSync(path.join(process.cwd(), 'src/styles/06-print-touch-responsive.css'), 'utf8');

  // 1. Cadrage plein-bord du coussin Clay 3D (viewBox="4.5 4.5 55.5 55.5" et viewBox24 calibré)
  const sampleBtnSvg = clayIconSvg('19B', { size: 20 });
  assert.match(sampleBtnSvg, /viewBox="4\.5 4\.5 55\.5 55\.5"/);
  const sampleSyncSvg = clayIconSvg('4B', { viewBox24: true });
  assert.match(sampleSyncSvg, /viewBox="0 0 24 24"[\s\S]*translate\(-1\.946 -1\.946\)\s*scale\(0\.43243\)/);
  assert.doesNotMatch(
    indexHtml,
    /viewBox="0 0 64 64"[^>]*data-clay-icon=/,
    'Aucune icône Clay 3D statique dans index.html ne doit conserver une marge morte viewBox="0 0 64 64"'
  );

  // 2. Variable standard auto-adaptative --clay-std-icon-size
  assert.match(
    css01,
    /--clay-std-icon-size:\s*round\(calc\(var\(--app-btn-h,\s*36px\)\s*\*\s*var\(--ui-menu-btn-scale,\s*1\)\),\s*1px\);/
  );

  // 3. Transparence totale de tous les boutons portant une icône (fond, bordure, ombre supprimés)
  assert.match(
    css06,
    /:is\(html,\s*#__clay_a#__clay_b#__clay_c\)\s*:is\([\s\S]*?button:has\(svg\[data-clay-icon\]\)[\s\S]*?background:\s*transparent\s*!important;[\s\S]*?border:\s*none\s*!important;[\s\S]*?box-shadow:\s*none\s*!important;[\s\S]*?color:\s*var\(--color-text\)\s*!important;/
  );

  // 4. Adaptation automatique 1:1 des icônes sur boutons (100 % hauteur en ratio 1:1 sur icône+texte, 100 % × 100 % sur icône seule)
  assert.match(
    css06,
    /button:has\(svg\[data-clay-icon\]\),[\s\S]*?\.mm-acc-icon\s*\)\s*svg\[data-clay-icon\][\s\S]*?height:\s*100%\s*!important;[\s\S]*?width:\s*auto\s*!important;[\s\S]*?aspect-ratio:\s*1\s*\/\s*1\s*!important;/
  );
  assert.match(
    css06,
    /header\.app-header\s+button:has\(svg\[data-clay-icon\]\)[\s\S]*?\)\s*svg\[data-clay-icon\][\s\S]*?width:\s*100%\s*!important;\s*height:\s*100%\s*!important;/
  );

  // 5. Adaptation automatique des icônes hors boutons à la taille standard --clay-std-icon-size
  assert.match(
    css06,
    /#list-view-title\s+svg\[data-clay-icon\],[\s\S]*?\.param-menu-fav-title\s+svg\[data-clay-icon\][\s\S]*?width:\s*var\(--clay-std-icon-size\)\s*!important;\s*height:\s*var\(--clay-std-icon-size\)\s*!important;/
  );
});

test('Audit Étape 1 — Modale persistante #modal-startup-storage-error : blocage clic extérieur, fermeture × / Fermer / Échap, user-select: text, copie presse-papiers avec repli et zéro scale()', async () => {
  const rootDir = process.cwd();
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const css05 = fs.readFileSync(path.join(rootDir, 'src/styles/05-modals-forms-media.css'), 'utf8');
  const modalSrc = fs.readFileSync(
    path.join(rootDir, 'src/ui/modals/storageVaultAndConflictModals.ts'),
    'utf8'
  );

  // 1. Vérifications déclaratives HTML & CSS
  assert.match(
    indexHtml,
    /<div[^>]*id="modal-startup-storage-error"[^>]*data-no-backdrop-close="1"[^>]*role="alertdialog"[^>]*aria-modal="true"/
  );
  assert.match(
    indexHtml,
    /<button[^>]*id="btn-startup-storage-error-x"[^>]*data-close-modal="modal-startup-storage-error"/
  );
  assert.match(
    indexHtml,
    /<button[^>]*id="btn-close-startup-storage-error"[^>]*data-close-modal="modal-startup-storage-error"[^>]*>Fermer<\/button>/
  );
  assert.match(indexHtml, /<button[^>]*id="btn-copy-startup-storage-error"[^>]*>[\s\S]*?Copier le message<\/button>/);
  assert.match(indexHtml, /<button[^>]*id="btn-retry-startup-storage-auth"[^>]*>[\s\S]*?Autoriser l'accès au dossier…<\/button>/);

  assert.match(
    css05,
    /#modal-startup-storage-error\s+\.startup-storage-diagnostic-box\s*\{[\s\S]*?user-select:\s*text\s*!important;[\s\S]*?-webkit-user-select:\s*text\s*!important;/
  );
  assert.match(
    css05,
    /#modal-startup-storage-error\s+\.modal-body,[\s\S]*?user-select:\s*text\s*!important;[\s\S]*?-webkit-user-select:\s*text\s*!important;/
  );
  assert.match(
    css05,
    /#modal-startup-storage-error\s+button,[\s\S]*?#modal-startup-storage-error\s+button:hover,[\s\S]*?transform:\s*none\s*!important;/
  );
  assert.equal(/scale\s*\(/i.test(modalSrc), false, 'Aucun effet scale() dans storageVaultAndConflictModals.ts');
  assert.equal(
    /window\.(alert|confirm)\s*\(/.test(modalSrc),
    false,
    'Interdiction absolue de window.alert / window.confirm'
  );

  // 2. Test comportemental interactif de la modale persistante, pile Échap, copie presse-papiers et reconnexion
  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  type Listener = (ev: any) => any;
  const makeMockEl = (id: string, attrs: Record<string, string> = {}) => {
    const classes = new Set<string>(attrs.class ? attrs.class.split(/\s+/).filter(Boolean) : []);
    const listeners = new Map<string, Listener[]>();
    const dataset: Record<string, string> = {};
    if (attrs['data-close-modal']) dataset.closeModal = attrs['data-close-modal'];
    const attrMap = new Map<string, string>(Object.entries(attrs));
    const el: any = {
      id,
      dataset,
      style: {},
      textContent: '',
      value: '',
      innerHTML: '',
      classList: {
        add: (...names: string[]) => names.forEach((n) => classes.add(n)),
        remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
        contains: (n: string) => classes.has(n),
        toggle: (n: string, force?: boolean) => {
          const next = force === undefined ? !classes.has(n) : Boolean(force);
          if (next) classes.add(n);
          else classes.delete(n);
          return next;
        },
      },
      getAttribute: (k: string) => (attrMap.has(k) ? attrMap.get(k)! : null),
      setAttribute: (k: string, v: string) => attrMap.set(k, String(v)),
      addEventListener: (type: string, fn: Listener) => {
        const arr = listeners.get(type) || [];
        arr.push(fn);
        listeners.set(type, arr);
      },
      dispatch: async (type: string, extra: Record<string, any> = {}) => {
        let stopped = false;
        let defaultPrevented = false;
        const ev = {
          type,
          target: el,
          currentTarget: el,
          ...extra,
          get defaultPrevented() {
            return defaultPrevented;
          },
          preventDefault() {
            defaultPrevented = true;
          },
          stopPropagation() {
            stopped = true;
          },
          stopImmediatePropagation() {
            stopped = true;
          },
        };
        for (const fn of listeners.get(type) || []) {
          await fn(ev);
          if (stopped) break;
        }
        return ev;
      },
      querySelector: (sel: string) => {
        if (sel === '[data-close-modal]' && id === 'modal-startup-storage-error') {
          return closeXBtn;
        }
        return null;
      },
      querySelectorAll: () => [],
      focus() {},
      select() {},
    };
    return el;
  };

  const modalBackdrop = makeMockEl('modal-startup-storage-error', {
    class: 'modal-backdrop',
    'data-no-backdrop-close': '1',
  });
  const titleEl = makeMockEl('modal-startup-storage-error-title');
  const leadEl = makeMockEl('startup-storage-error-lead');
  const diagEl = makeMockEl('startup-storage-error-diagnostic');
  const feedbackEl = makeMockEl('startup-storage-copy-feedback');
  const closeXBtn = makeMockEl('btn-startup-storage-error-x', {
    'data-close-modal': 'modal-startup-storage-error',
  });
  const closeFooterBtn = makeMockEl('btn-close-startup-storage-error', {
    'data-close-modal': 'modal-startup-storage-error',
  });
  const copyBtn = makeMockEl('btn-copy-startup-storage-error');
  const retryBtn = makeMockEl('btn-retry-startup-storage-auth');

  const byId = new Map<string, any>([
    ['modal-startup-storage-error', modalBackdrop],
    ['modal-startup-storage-error-title', titleEl],
    ['startup-storage-error-lead', leadEl],
    ['startup-storage-error-diagnostic', diagEl],
    ['startup-storage-copy-feedback', feedbackEl],
    ['btn-startup-storage-error-x', closeXBtn],
    ['btn-close-startup-storage-error', closeFooterBtn],
    ['btn-copy-startup-storage-error', copyBtn],
    ['btn-retry-startup-storage-auth', retryBtn],
  ]);

  const docListeners = new Map<string, Listener[]>();
  let execCommandCopiedText = '';
  const appendedTempNodes: any[] = [];

  const mockDoc: any = {
    activeElement: null,
    getElementById: (id: string) => byId.get(id) || null,
    querySelector: () => null,
    querySelectorAll: (sel: string) => {
      if (sel === '[data-close-modal]') return [closeXBtn, closeFooterBtn];
      if (sel.includes('.modal-backdrop.is-open')) {
        return modalBackdrop.classList.contains('is-open') ? [modalBackdrop] : [];
      }
      if (sel.includes('.modal-backdrop')) return [modalBackdrop];
      return [];
    },
    addEventListener: (type: string, fn: Listener) => {
      const arr = docListeners.get(type) || [];
      arr.push(fn);
      docListeners.set(type, arr);
    },
    createElement: (tag: string) => {
      const node = makeMockEl(`tmp_${tag}`);
      appendedTempNodes.push(node);
      return node;
    },
    execCommand: (cmd: string) => {
      if (cmd === 'copy') {
        const lastTa = appendedTempNodes[appendedTempNodes.length - 1];
        execCommandCopiedText = lastTa?.value || '';
        return true;
      }
      return false;
    },
    body: {
      ...makeMockEl('doc-body'),
      appendChild() {},
      removeChild() {},
    },
  };

  let degradedFlagInBridge = false;
  let synchronousPrepareCalledBeforeAwait = false;
  let clipboardWriteValue = '';
  let clipboardShouldFail = false;

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        async writeText(txt: string) {
          if (clipboardShouldFail) throw new Error('NotAllowedError: Clipboard blocked in iframe');
          clipboardWriteValue = txt;
        },
      },
    },
  });

  let inSyncCallStack = false;
  (globalThis as any).document = mockDoc;
  (globalThis as any).window = {
    addEventListener() {},
    getComputedStyle: () => ({ zIndex: '1200' }),
    StandaloneStorage: {
      setDegradedLocalSession(v: boolean) {
        degradedFlagInBridge = v;
      },
      isDegradedLocalSession() {
        return degradedFlagInBridge;
      },
      prepareFsaUserGestureIfActive() {
        if (inSyncCallStack) synchronousPrepareCalledBeforeAwait = true;
      },
      async ensureExternalDirectoryOrServerConnected() {
        await Promise.resolve();
        return { connected: true, synced: true, directoryName: 'Mes-agendas_autonomes' };
      },
      getStatus: () => ({ mode: 'fsa', fsaDirectoryAuthorized: true }),
      getLinkedFsaDirectoryName: () => 'Mes-agendas_autonomes',
      isFsaSupported: () => true,
    },
  };

  try {
    const MM = await import('../ui/modals/modalManager');
    const SVM = await import('../ui/modals/storageVaultAndConflictModals');
    MM.bindModalManagerEvents();
    SVM.bindStartupStorageErrorModalEvents();

    const diagPayload = StorageModeController.buildDirectoryFailureDiagnostic({
      reasonCode: 'permission_denied',
      folderName: 'Mes-agendas_autonomes',
      detail: 'NotAllowedError: Permission denied by user',
    });
    SVM.openStartupStorageErrorModal(diagPayload);

    assert.equal(modalBackdrop.classList.contains('is-open'), true);
    assert.equal(modalBackdrop.dataset.startupMode, 'error');
    assert.ok(titleEl.textContent.includes('Accès au répertoire synchronisé refusé'));
    assert.ok(diagEl.textContent.includes('NotAllowedError'));

    // Persistance absolue : ni clic sur l'arrière-plan, ni minuterie ne ferment la modale
    await modalBackdrop.dispatch('click', { target: modalBackdrop, currentTarget: modalBackdrop });
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(
      modalBackdrop.classList.contains('is-open'),
      true,
      'Le clic sur .modal-backdrop et l’attente temporelle ne doivent jamais refermer la modale critique'
    );

    // Copie presse-papiers directe via navigator.clipboard.writeText
    await copyBtn.dispatch('click');
    assert.ok(clipboardWriteValue.includes('NotAllowedError'));
    assert.ok(clipboardWriteValue.includes('Marche à suivre'));
    assert.equal(feedbackEl.textContent, '✓ Message copié dans le presse-papiers');

    // Repli document.execCommand('copy') hors contexte HTTPS / iframe restreinte
    clipboardShouldFail = true;
    feedbackEl.textContent = '';
    await copyBtn.dispatch('click');
    assert.ok(execCommandCopiedText.includes('NotAllowedError'));
    assert.equal(feedbackEl.textContent, '✓ Message copié dans le presse-papiers');

    // Fermeture explicite par bouton × -> active le mode dégradé
    SVM.setStartupDirectoryDegradedDismissed(false);
    await closeXBtn.dispatch('click');
    assert.equal(modalBackdrop.classList.contains('is-open'), false);
    assert.equal(SVM.isStartupDirectoryDegradedDismissed(), true);
    assert.equal(degradedFlagInBridge, true);

    // Fermeture explicite par bouton « Fermer »
    SVM.setStartupDirectoryDegradedDismissed(false);
    SVM.openStartupStorageErrorModal(diagPayload);
    await closeFooterBtn.dispatch('click');
    assert.equal(modalBackdrop.classList.contains('is-open'), false);
    assert.equal(SVM.isStartupDirectoryDegradedDismissed(), true);

    // Fermeture explicite par touche Échap (Escape) dans modalManager.ts
    SVM.setStartupDirectoryDegradedDismissed(false);
    SVM.openStartupStorageErrorModal(diagPayload);
    for (const fn of docListeners.get('keydown') || []) {
      fn({ key: 'Escape', defaultPrevented: false, preventDefault() {} });
    }
    assert.equal(modalBackdrop.classList.contains('is-open'), false);
    assert.equal(SVM.isStartupDirectoryDegradedDismissed(), true);

    // Clic sur « Autoriser l'accès au dossier… » : capture synchrone avant await + fermeture propre sans repasser en dégradé
    SVM.openStartupStorageErrorModal({
      ...StorageModeController.buildDirectoryFailureDiagnostic({
        reasonCode: 'gesture_required',
        folderName: 'Mes-agendas_autonomes',
      }),
    });
    assert.equal(modalBackdrop.dataset.startupMode, 'gesture');
    inSyncCallStack = true;
    const retryPromise = retryBtn.dispatch('click');
    inSyncCallStack = false;
    await retryPromise;
    assert.equal(
      synchronousPrepareCalledBeforeAwait,
      true,
      'prepareFsaUserGestureIfActive doit être appelé synchronement avant tout await au clic sur Autoriser'
    );
    assert.equal(modalBackdrop.classList.contains('is-open'), false);
    assert.equal(
      SVM.isStartupDirectoryDegradedDismissed(),
      false,
      'Après octroi de permission, le drapeau de refus dégradé doit rester à false'
    );
  } finally {
    if (prevNavDesc) {
      Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    }
    (globalThis as any).document = prevDoc;
    (globalThis as any).window = prevWin;
  }
});

test('Étape 2 — Uniformisation proportionnelle de menu_button_scale et groupe indépendant element_badge_button_scale (CSS, DOM, #modal-display-sizes, fiche imprimée)', async () => {
  const {
    AppState,
    STORAGE_KEY_MENU_BUTTON_SCALE,
    STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE,
    STORAGE_KEY_CHECKBOX_SIZE,
    STORAGE_KEY_COLLAPSE_BUTTON_SIZE,
  } = await import('../ui/core/appStateStore.ts');
  const { applyDisplaySizesToDOM } = await import('../ui/core/themeAndTypographyUi.ts');
  const { openDisplaySizesModal, bindDisplaySizesModalEvents } = await import('../ui/modals/displaySizesModal.ts');
  const { generateParametresFicheInnerHtml } = await import('../ui/core/printAndSpreadsheetUi.ts');

  const rootDir = process.cwd();
  const rawHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const cssFiles = [
    '01-themes-and-base.css',
    '02-header-and-popovers.css',
    '03-list-and-hierarchy.css',
    '04-calendars-and-zoom.css',
    '05-modals-forms-media.css',
    '06-print-touch-responsive.css',
  ];
  const allCss = cssFiles
    .map((f) => fs.readFileSync(path.resolve(rootDir, 'src/styles', f), 'utf8'))
    .join('\n');

  // 1. Audit statique HTML & CSS : 4 groupes dans #modal-display-sizes, flex-wrap actif, zéro scale() sur les boutons (hors #brand-logo)
  const displayModalMatch = rawHtml.match(/id="modal-display-sizes"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
  assert.ok(displayModalMatch, '#modal-display-sizes doit exister dans index.html');
  assert.equal(rawHtml.includes('id="display-size-menu-range"'), true);
  assert.equal(rawHtml.includes('id="display-size-element-badge-range"'), true);
  assert.equal(rawHtml.includes('id="display-size-checkbox-range"'), true);
  assert.equal(rawHtml.includes('id="display-size-collapse-range"'), true);

  // Variables CSS dédiées présentes dans 01-themes-and-base.css et utilisées dans les feuilles de vues/en-tête
  assert.match(allCss, /--ui-menu-btn-scale:/);
  assert.match(allCss, /--menu-btn-gap:/);
  assert.match(allCss, /--ui-elem-badge-btn-scale:/);
  assert.match(allCss, /--elem-btn-h:/);
  assert.match(allCss, /--elem-btn-font-size:/);
  assert.match(allCss, /--elem-btn-icon-size:/);
  assert.match(allCss, /--elem-badge-min-h:/);
  assert.match(allCss, /--elem-badge-font-size:/);
  assert.match(allCss, /--elem-badge-pad-x:/);
  assert.match(allCss, /--elem-badge-gap:/);

  // Vérification flex-wrap sur les lignes d'en-tête, barres secondaires et lignes d'éléments
  assert.match(allCss, /#header-row-5-left\s*\{[\s\S]*?flex-wrap:\s*wrap\s*!important/);
  assert.match(allCss, /\.monthly-zoom-bar\s*\{[\s\S]*?flex-wrap:\s*wrap\s*!important/);
  assert.match(allCss, /\.element-row-top\s*\{[\s\S]*?flex-wrap:\s*wrap/);
  assert.match(allCss, /\.daily-element-title-row\s*\{[\s\S]*?flex-wrap:\s*wrap/);
  assert.match(allCss, /\.cal-element-chip-meta\s*\{[\s\S]*?flex-wrap:\s*wrap/);

  // Vérification que les sélecteurs de badges et boutons d'éléments utilisent bien --elem-btn-* et --elem-badge-* dans Liste, Journée et Calendriers
  assert.match(allCss, /\.badge-priority\s*\{[\s\S]*?var\(--elem-badge-font-size/);
  assert.match(allCss, /\.badge-category\s*\{[\s\S]*?var\(--elem-badge-font-size/);
  assert.match(allCss, /\.btn-toggle-element-categories\s*\{[\s\S]*?var\(--elem-badge-min-h/);
  assert.match(allCss, /\.cal-chip-badge\s*\{[\s\S]*?var\(--elem-badge-font-size/);
  assert.match(allCss, /\.annual-month-open-btn\s*\{[\s\S]*?var\(--elem-badge-font-size/);
  assert.match(allCss, /\.btn-add-subelement[\s\S]*?width:\s*var\(--elem-btn-h/);

  // Zéro transform: scale(...) sur les boutons (seule exception autorisée : #brand-logo / @keyframes modalPop)
  const cssWithoutComments = allCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const scaleMatches = [...cssWithoutComments.matchAll(/([^{}]+)\{([^{}]*\bscale\([^)]+\)[^{}]*)\}/g)];
  for (const [, selector] of scaleMatches) {
    const cleanSel = selector.trim();
    const isAllowed =
      cleanSel.includes('#brand-logo') ||
      cleanSel === 'from' ||
      cleanSel === 'to' ||
      cleanSel.includes('%');
    assert.equal(
      isAllowed,
      true,
      `Aucun sélecteur de bouton ne doit appliquer scale() (trouvé sur : ${cleanSel})`
    );
  }

  // 2. Test dynamique de applyDisplaySizesToDOM et de #modal-display-sizes (aperçu temps réel, pas -/+, réinitialisation, persistance)
  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  const prevLs = (globalThis as any).localStorage;
  const memLs = new MemoryLocalStorage();

  const domMap = new Map<string, any>();
  const makeNode = (id: string) => {
    const listeners = new Map<string, Array<(e?: any) => any>>();
    const classes = new Set<string>();
    const attrs = new Map<string, string>();
    const props = new Map<string, string>();
    const node: any = {
      id,
      value: '',
      textContent: '',
      disabled: false,
      dataset: {},
      style: {
        setProperty: (k: string, v: string) => props.set(k, String(v)),
        getPropertyValue: (k: string) => props.get(k) ?? '',
        removeProperty: (k: string) => props.delete(k),
      },
      classList: {
        add: (...names: string[]) => names.forEach((n) => classes.add(n)),
        remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
        toggle: (n: string, force?: boolean) => {
          const next = force === undefined ? !classes.has(n) : Boolean(force);
          if (next) classes.add(n);
          else classes.delete(n);
          return next;
        },
        contains: (n: string) => classes.has(n),
      },
      setAttribute: (k: string, v: string) => attrs.set(k, String(v)),
      getAttribute: (k: string) => (attrs.has(k) ? attrs.get(k)! : null),
      removeAttribute: (k: string) => attrs.delete(k),
      addEventListener: (ev: string, fn: (e?: any) => any) => {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev)!.push(fn);
      },
      dispatch: (ev: string) => {
        for (const fn of listeners.get(ev) || []) {
          fn({ preventDefault() {}, stopPropagation() {} });
        }
      },
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    domMap.set(id, node);
    return node;
  };

  [
    'html-root',
    'body-root',
    'modal-display-sizes',
    'btn-header-display-sizes',
    'display-size-menu-range',
    'display-size-menu-value',
    'btn-display-size-menu-dec',
    'btn-display-size-menu-inc',
    'btn-display-size-menu-reset',
    'display-size-element-badge-range',
    'display-size-element-badge-value',
    'btn-display-size-element-badge-dec',
    'btn-display-size-element-badge-inc',
    'btn-display-size-element-badge-reset',
    'display-size-checkbox-range',
    'display-size-checkbox-value',
    'btn-display-size-checkbox-dec',
    'btn-display-size-checkbox-inc',
    'btn-display-size-checkbox-reset',
    'display-size-collapse-range',
    'display-size-collapse-value',
    'btn-display-size-collapse-dec',
    'btn-display-size-collapse-inc',
    'btn-display-size-collapse-reset',
    'btn-display-sizes-reset-all',
  ].forEach(makeNode);

  const rootNode = domMap.get('html-root')!;
  const bodyNode = domMap.get('body-root')!;
  const fakeDoc: any = {
    documentElement: rootNode,
    body: bodyNode,
    activeElement: null,
    getElementById: (id: string) => domMap.get(id) ?? null,
    querySelector: () => null,
    querySelectorAll: () => [],
  };

  const savedParams = JSON.parse(JSON.stringify(AppState.parametres));

  try {
    (globalThis as any).localStorage = memLs;
    (globalThis as any).document = fakeDoc;
    (globalThis as any).window = {
      document: fakeDoc,
      localStorage: memLs,
      getComputedStyle: () => ({ fontSize: '14px' }),
    };

    const applied = applyDisplaySizesToDOM(150, 34, 40, 125);
    assert.equal(applied.menuButtonScale, 150);
    assert.equal(applied.elementBadgeButtonScale, 125);
    assert.equal(applied.checkboxSize, 34);
    assert.equal(applied.collapseButtonSize, 40);

    // Vérification proportionnelle exacte des variables CSS des 4 groupes indépendants
    assert.equal(rootNode.style.getPropertyValue('--ui-menu-btn-scale'), '1.50');
    assert.equal(rootNode.style.getPropertyValue('--menu-btn-h'), '54px');
    assert.equal(rootNode.style.getPropertyValue('--menu-btn-font-size'), '20.5px');
    assert.equal(rootNode.style.getPropertyValue('--menu-btn-icon-size'), '30px');
    assert.equal(rootNode.style.getPropertyValue('--menu-btn-gap'), '9px');
    assert.equal(rootNode.style.getPropertyValue('--clay-std-icon-size'), '54px');
    assert.equal(rootNode.style.getPropertyValue('--header-sq-size'), '54px');

    assert.equal(rootNode.style.getPropertyValue('--ui-elem-badge-btn-scale'), '1.25');
    assert.equal(rootNode.style.getPropertyValue('--elem-btn-h'), '45px');
    assert.equal(rootNode.style.getPropertyValue('--elem-btn-font-size'), '14.5px');
    assert.equal(rootNode.style.getPropertyValue('--elem-btn-icon-size'), '23px');
    assert.equal(rootNode.style.getPropertyValue('--elem-badge-min-h'), '25px');
    assert.equal(rootNode.style.getPropertyValue('--elem-badge-font-size'), '13px');
    assert.equal(rootNode.style.getPropertyValue('--elem-badge-pad-x'), '8px');
    assert.equal(rootNode.style.getPropertyValue('--elem-badge-gap'), '5px');
    assert.equal(rootNode.style.getPropertyValue('--elem-badge-icon-size'), '15px');

    // Indépendance stricte vis-à-vis de checkbox_size et collapse_button_size
    assert.equal(rootNode.style.getPropertyValue('--ui-checkbox-size-px'), '34px');
    assert.equal(rootNode.style.getPropertyValue('--ui-collapse-btn-size-px'), '40px');
    assert.equal(bodyNode.getAttribute('data-menu-button-scale'), '150');
    assert.equal(bodyNode.getAttribute('data-element-badge-button-scale'), '125');
    assert.equal(domMap.get('btn-header-display-sizes')!.classList.contains('is-custom-display-sizes'), true);

    // Workflow #modal-display-sizes : ouverture -> réinitialisation globale -> curseurs + boutons -/+ -> persistance immédiate
    AppState.parametres = {
      ...savedParams,
      menu_button_scale: 110,
      element_badge_button_scale: 115,
      checkbox_size: 30,
      collapse_button_size: 34,
    };
    bindDisplaySizesModalEvents();
    openDisplaySizesModal();

    assert.equal(domMap.get('display-size-menu-range')!.value, '110');
    assert.equal(domMap.get('display-size-menu-value')!.textContent, '110%');
    assert.equal(domMap.get('display-size-element-badge-range')!.value, '115');
    assert.equal(domMap.get('display-size-element-badge-value')!.textContent, '115%');

    domMap.get('btn-display-sizes-reset-all')!.dispatch('click');
    assert.equal(domMap.get('display-size-menu-range')!.value, '100');
    assert.equal(domMap.get('display-size-element-badge-range')!.value, '100');
    assert.equal(domMap.get('display-size-checkbox-range')!.value, '28');
    assert.equal(domMap.get('display-size-collapse-range')!.value, '32');

    domMap.get('display-size-menu-range')!.value = '130';
    domMap.get('display-size-menu-range')!.dispatch('input');
    domMap.get('btn-display-size-menu-inc')!.dispatch('click');
    assert.equal(AppState.parametres.menu_button_scale, 135);

    domMap.get('display-size-element-badge-range')!.value = '135';
    domMap.get('display-size-element-badge-range')!.dispatch('input');
    domMap.get('btn-display-size-element-badge-inc')!.dispatch('click');
    assert.equal(AppState.parametres.element_badge_button_scale, 140);

    assert.equal(memLs.getItem(STORAGE_KEY_MENU_BUTTON_SCALE), '135');
    assert.equal(memLs.getItem(STORAGE_KEY_ELEMENT_BADGE_BUTTON_SCALE), '140');
    assert.equal(memLs.getItem(STORAGE_KEY_CHECKBOX_SIZE), '28');
    assert.equal(memLs.getItem(STORAGE_KEY_COLLAPSE_BUTTON_SIZE), '32');

    // Fiche imprimée des paramètres : présence explicite des deux groupes d'échelles
    const printedHtml = generateParametresFicheInnerHtml(AppState.parametres);
    assert.equal(printedHtml.includes('Boutons menu 135 %'), true);
    assert.equal(printedHtml.includes('Boutons &amp; badges éléments 140 %'), true);
  } finally {
    AppState.parametres = savedParams;
    (globalThis as any).document = prevDoc;
    (globalThis as any).window = prevWin;
    (globalThis as any).localStorage = prevLs;
  }
});

test('Prompt 4 — Imbrication Glisser-Déposer désactivée par défaut au démarrage, verrouillage strict de parentId, bascule volontaire en session et retour à désactivé au redémarrage', async () => {
  const {
    AppState,
    DND_NESTING_HEADER_ACTIVE_TITLE,
    DND_NESTING_HEADER_LOCKED_TITLE,
    DND_NESTING_MENU_ACTIVE_TITLE,
    DND_NESTING_MENU_LOCKED_TITLE,
    STORAGE_KEY_DND_NESTING,
    applyAgendaRecordToAppState,
    loadSavedDndNesting,
  } = await import('../ui/core/appStateStore.ts');
  const {
    syncDndNestingButtonsUI,
    toggleDndNestingModeUI,
    updateHeaderUI,
  } = await import('../ui/views/headerController.ts');
  const {
    bindLongPressElementDrag,
    handleHierarchyDropUI,
    renderActiveView,
  } = await import('../ui/views/listAndDailyViews.ts');
  const { bootAgendaApp } = await import('../ui/bootstrapApp.ts');

  // 1. État initial mémoire forcé à false même en environnement Node dépourvu de localStorage initial
  assert.equal(
    AppState.allowDndNesting,
    false,
    'AppState.allowDndNesting doit être initialisé à false dès le chargement du module'
  );

  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  const prevLs = (globalThis as any).localStorage;
  const prevSs = (globalThis as any).sessionStorage;
  const prevElCtor = (globalThis as any).Element;
  const prevHtmlElCtor = (globalThis as any).HTMLElement;
  const prevRaf = (globalThis as any).requestAnimationFrame;
  const prevCaf = (globalThis as any).cancelAnimationFrame;
  const memLs = new MemoryLocalStorage();
  const memSs = new MemoryLocalStorage();
  const savedElements = AppState.elements.map((el) => ({ ...el }));
  const savedParams = JSON.parse(JSON.stringify(AppState.parametres));
  const savedActiveAgendaId = AppState.activeAgendaId;

  class MockDomNode {
    id: string;
    tagName: string;
    title = '';
    textContent = '';
    innerHTML = '';
    value = '';
    checked = false;
    disabled = false;
    style: Record<string, any> = {
      setProperty() {},
      getPropertyValue: () => '',
      removeProperty() {},
    };
    dataset: Record<string, string> = {};
    parentElement: MockDomNode | null = null;
    children: MockDomNode[] = [];
    ondragenter: ((e: any) => void) | null = null;
    ondragover: ((e: any) => void) | null = null;
    ondrop: ((e: any) => void) | null = null;
    private _classes = new Set<string>();
    private _attrs = new Map<string, string>();
    private _listeners = new Map<string, Array<{ fn: (e?: any) => any; options?: any }>>();
    private _rect = { left: 0, top: 0, right: 320, bottom: 48, width: 320, height: 48 };

    constructor(id = '', tagName = 'DIV', initialClasses: string[] = []) {
      this.id = id;
      this.tagName = tagName.toUpperCase();
      initialClasses.forEach((c) => this._classes.add(c));
    }

    setRect(top: number, height = 48) {
      this._rect = { left: 0, top, right: 320, bottom: top + height, width: 320, height };
    }
    getBoundingClientRect() {
      return { ...this._rect };
    }
    get firstChild(): MockDomNode | null {
      return this.children[0] || null;
    }
    get firstElementChild(): MockDomNode | null {
      return this.children[0] || null;
    }
    appendChild(child: MockDomNode) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child: MockDomNode, refNode: MockDomNode | null) {
      child.parentElement = this;
      const idx = refNode ? this.children.indexOf(refNode) : -1;
      if (idx >= 0) this.children.splice(idx, 0, child);
      else this.children.push(child);
      return child;
    }
    contains(other: any): boolean {
      if (!other) return false;
      if (other === this) return true;
      return this.children.some((c) => c.contains(other));
    }
    matches(selector: string): boolean {
      return selector
        .split(',')
        .map((s) => s.trim())
        .some((part) => {
          if (!part) return false;
          if (part === this.tagName.toLowerCase()) return true;
          if (part.startsWith('#')) return this.id === part.slice(1);
          if (part.startsWith('.')) return this._classes.has(part.slice(1));
          if (part === '[data-drag-handle="1"]') return this.dataset.dragHandle === '1';
          if (part === '[data-is-virtual]') return this._attrs.has('data-is-virtual') || 'isVirtual' in this.dataset;
          return false;
        });
    }
    closest(selector: string): MockDomNode | null {
      let cur: MockDomNode | null = this;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    classList = {
      add: (...names: string[]) => names.forEach((n) => n && this._classes.add(n)),
      remove: (...names: string[]) => names.forEach((n) => this._classes.delete(n)),
      toggle: (n: string, force?: boolean) => {
        const next = force === undefined ? !this._classes.has(n) : Boolean(force);
        if (next) this._classes.add(n);
        else this._classes.delete(n);
        return next;
      },
      contains: (n: string) => this._classes.has(n),
      toArray: () => Array.from(this._classes),
    };
    setAttribute(k: string, v: string) {
      this._attrs.set(k, String(v));
      if (k === 'title') this.title = String(v);
    }
    getAttribute(k: string): string | null {
      if (k === 'title' && !this._attrs.has('title') && this.title) return this.title;
      return this._attrs.has(k) ? this._attrs.get(k)! : null;
    }
    hasAttribute(k: string): boolean {
      return this._attrs.has(k);
    }
    removeAttribute(k: string) {
      this._attrs.delete(k);
    }
    addEventListener(ev: string, fn: (e?: any) => any, options?: any) {
      if (!this._listeners.has(ev)) this._listeners.set(ev, []);
      this._listeners.get(ev)!.push({ fn, options });
    }
    removeEventListener(ev: string, fn: (e?: any) => any) {
      const arr = this._listeners.get(ev);
      if (!arr) return;
      this._listeners.set(
        ev,
        arr.filter((entry) => entry.fn !== fn)
      );
    }
    getListenerEntries(ev: string) {
      return this._listeners.get(ev) || [];
    }
    dispatch(ev: string, payload: Record<string, any> = {}) {
      let defaultPrevented = false;
      const eventObj = {
        type: ev,
        target: payload.target || this,
        currentTarget: this,
        cancelable: payload.cancelable !== false,
        preventDefault() {
          defaultPrevented = true;
        },
        stopPropagation() {},
        ...payload,
      };
      for (const entry of [...(this._listeners.get(ev) || [])]) {
        entry.fn(eventObj);
      }
      return { defaultPrevented, eventObj };
    }
    querySelector(sel: string): MockDomNode | null {
      return this.querySelectorAll(sel)[0] || null;
    }
    querySelectorAll(sel: string): MockDomNode[] {
      const out: MockDomNode[] = [];
      const visit = (node: MockDomNode) => {
        for (const child of node.children) {
          if (child.matches(sel)) out.push(child);
          visit(child);
        }
      };
      visit(this);
      return out;
    }
    normalize() {}
    cloneNode(): any {
      return this;
    }
    get outerHTML(): string {
      const cls = this.classList.toArray().join(' ');
      const ariaPressed = this.getAttribute('aria-pressed');
      const titleAttr = this.getAttribute('title');
      const ariaLbl = this.getAttribute('aria-label');
      return `<html data-theme="sombre"><body class="${bodyNode.classList.toArray().join(' ')}"><button id="btn-header-dnd-nesting" class="${hdrDndBtn.classList.toArray().join(' ')}" aria-pressed="${hdrDndBtn.getAttribute('aria-pressed') || 'false'}" title="${hdrDndBtn.getAttribute('title') || ''}" aria-label="${hdrDndBtn.getAttribute('aria-label') || ''}">${hdrDndBtn.innerHTML}</button><button id="menu-btn-dnd-nesting" class="${menuDndBtn.classList.toArray().join(' ')}" aria-pressed="${menuDndBtn.getAttribute('aria-pressed') || 'false'}" title="${menuDndBtn.getAttribute('title') || ''}" aria-label="${menuDndBtn.getAttribute('aria-label') || ''}">${menuDndBtn.innerHTML}</button>${cls ? '' : ''}${ariaPressed ? '' : ''}${titleAttr ? '' : ''}${ariaLbl ? '' : ''}</body></html>`;
    }
  }

  const domById = new Map<string, MockDomNode>();
  const registerNode = (node: MockDomNode) => {
    if (node.id) domById.set(node.id, node);
    return node;
  };

  const htmlRoot = registerNode(new MockDomNode('html-root', 'HTML'));
  const bodyNode = registerNode(new MockDomNode('body-root', 'BODY', ['is-dnd-nesting-locked']));
  htmlRoot.appendChild(bodyNode);

  const hdrDndBtn = registerNode(
    new MockDomNode('btn-header-dnd-nesting', 'BUTTON', ['btn', 'is-nesting-locked'])
  );
  hdrDndBtn.setAttribute('aria-pressed', 'false');
  bodyNode.appendChild(hdrDndBtn);

  const menuDndBtn = registerNode(
    new MockDomNode('menu-btn-dnd-nesting', 'BUTTON', ['btn', 'is-nesting-locked'])
  );
  menuDndBtn.setAttribute('aria-pressed', 'false');
  bodyNode.appendChild(menuDndBtn);

  const badgeEl = registerNode(new MockDomNode('dnd-hierarchy-floating-badge', 'DIV'));
  bodyNode.appendChild(badgeEl);

  const liveListContainer = registerNode(
    new MockDomNode('element-list-items', 'DIV', ['element-list'])
  );
  bodyNode.appendChild(liveListContainer);

  const listRoot = registerNode(new MockDomNode('dnd-audit-list-root', 'DIV', ['element-list']));
  listRoot.setRect(100, 300);
  bodyNode.appendChild(listRoot);

  const makeCard = (id: number, parentId: number | null, top: number) => {
    const card = new MockDomNode(`card-${id}`, 'DIV', ['element-card']);
    card.dataset.elementId = String(id);
    card.dataset.elementKey = `real:${id}`;
    card.dataset.elementDate = '2026-12-04';
    card.dataset.parentId = parentId ? String(parentId) : '';
    card.dataset.isVirtual = '0';
    card.setAttribute('data-is-virtual', '0');
    card.setRect(top, 48);
    const handle = new MockDomNode(`handle-${id}`, 'SPAN', ['drag-handle']);
    handle.dataset.dragHandle = '1';
    card.appendChild(handle);
    listRoot.appendChild(card);
    return { card, handle };
  };

  const { card: card1, handle: handle1 } = makeCard(101, null, 110);
  const { card: card2 } = makeCard(102, null, 170);
  const { card: subCard3 } = makeCard(103, 102, 230);

  const winListeners = new Map<string, Array<{ fn: (e?: any) => any; options?: any }>>();
  let hitStackAtPoint: MockDomNode[] = [];

  const fakeDoc: any = {
    readyState: 'complete',
    visibilityState: 'hidden',
    hidden: true,
    documentElement: htmlRoot,
    body: bodyNode,
    activeElement: null,
    createTextNode: (txt: string) => ({ textContent: txt }),
    createElement: (tag: string) => new MockDomNode('', tag),
    getElementById: (id: string) => domById.get(id) ?? null,
    querySelector: (sel: string) => htmlRoot.querySelector(sel),
    querySelectorAll: (sel: string) => {
      if (sel === 'body') return [bodyNode];
      return htmlRoot.querySelectorAll(sel);
    },
    elementsFromPoint: () => hitStackAtPoint,
    elementFromPoint: () => hitStackAtPoint[0] || null,
    addEventListener() {},
    removeEventListener() {},
  };

  const fakeWin: any = {
    __agendaAppBooted: false,
    document: fakeDoc,
    localStorage: memLs,
    sessionStorage: memSs,
    location: { search: '?autostart=1', hash: '' },
    innerHeight: 900,
    innerWidth: 1440,
    OfflineDB: {
      initAndLoad: async (def: any) => ({
        activeAgenda: {
          ...def,
          parametres: { ...def.parametres, allowDndNesting: true, allow_dnd_nesting: true },
        },
      }),
      markDirty: () => {},
      saveActiveState: async () => {},
      saveActiveAgenda: async () => {},
      flushPendingSaves: async () => {},
      hasPendingSaves: () => false,
    },
    StandaloneStorage: {
      ensureFsaDefaultMode: async () => {},
      getStatus: () => ({ mode: 'fsa', usingOfflineFallback: true, pendingOperations: 0 }),
      autoConnectAndSync: async () => ({ synced: false, updatedFromRemote: false }),
      getVaultSummary: () => ({ locked: false, persistenceMode: 'none' }),
      setMaxServerBackups: () => {},
    },
    ZipLocalSync: { isFileSystemAccessSupported: () => false },
    ExcelSync: {},
    GoogleSheetsSync: {},
    AppActivityTracker: { subscribe: () => () => {}, getSnapshot: () => ({ active: false }) },
    AppRevisionMonitor: {
      getCurrentStampFromDOM: () => ({ revisionId: 'v1.8.0.8' }),
      onNotice: () => () => {},
      checkOnceAtStartup: async () => {},
    },
    getSelection: () => ({ toString: () => '', removeAllRanges() {} }),
    getComputedStyle: () => ({ fontSize: '14px' }),
    requestAnimationFrame: (cb: () => void) => {
      cb();
      return 1;
    },
    cancelAnimationFrame() {},
    scrollBy() {},
    addEventListener(ev: string, fn: (e?: any) => any, options?: any) {
      if (!winListeners.has(ev)) winListeners.set(ev, []);
      winListeners.get(ev)!.push({ fn, options });
    },
    removeEventListener(ev: string, fn: (e?: any) => any) {
      const arr = winListeners.get(ev);
      if (!arr) return;
      winListeners.set(
        ev,
        arr.filter((entry) => entry.fn !== fn)
      );
    },
    dispatchEvent() {
      return true;
    },
  };

  try {
    (globalThis as any).Element = MockDomNode;
    (globalThis as any).HTMLElement = MockDomNode;
    (globalThis as any).requestAnimationFrame = fakeWin.requestAnimationFrame;
    (globalThis as any).cancelAnimationFrame = fakeWin.cancelAnimationFrame;
    (globalThis as any).localStorage = memLs;
    (globalThis as any).sessionStorage = memSs;
    (globalThis as any).document = fakeDoc;
    (globalThis as any).window = fakeWin;

    // 1b. Non-persistance inter-sessions : même si localStorage / sessionStorage / Parametres contenaient '1' ou true
    memLs.setItem(STORAGE_KEY_DND_NESTING, '1');
    memSs.setItem(STORAGE_KEY_DND_NESTING, 'true');
    assert.equal(loadSavedDndNesting(), false);
    assert.equal(memLs.getItem(STORAGE_KEY_DND_NESTING), 'locked');
    assert.equal(memSs.getItem(STORAGE_KEY_DND_NESTING), null);

    const baseElements: AgendaElement[] = [
      {
        id_element: 101,
        titre_element: 'Élément Alpha',
        date_prevue: '2026-12-04',
        statut: 'Active',
        priorite: 'Normale',
        parentId: null,
        ordre: 1,
      } as AgendaElement,
      {
        id_element: 102,
        titre_element: 'Élément Bêta',
        date_prevue: '2026-12-04',
        statut: 'Active',
        priorite: 'Normale',
        parentId: null,
        ordre: 2,
      } as AgendaElement,
      {
        id_element: 103,
        titre_element: 'Sous-élément Gamma',
        date_prevue: '2026-12-04',
        statut: 'Active',
        priorite: 'Normale',
        parentId: 102,
        ordre: 3,
      } as AgendaElement,
    ];

    applyAgendaRecordToAppState({
      agendaId: 'audit_dnd',
      nom: 'Audit DnD',
      parametres: {
        ...buildTestParametres('Audit DnD'),
        allowDndNesting: true,
        allow_dnd_nesting: true,
        dnd_nesting: '1',
      } as any,
      personnes: [],
      elements: baseElements,
      refTables: createDefaultReferenceTables(),
    });
    assert.equal(AppState.allowDndNesting, false, 'Aucune clé parasite de Parametres ne doit activer allowDndNesting');
    assert.equal('allowDndNesting' in AppState.parametres, false);
    assert.equal('allow_dnd_nesting' in AppState.parametres, false);
    assert.equal('dnd_nesting' in AppState.parametres, false);

    syncDndNestingButtonsUI();
    assert.equal(hdrDndBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(hdrDndBtn.classList.contains('is-nesting-active'), false);
    assert.equal(hdrDndBtn.classList.contains('is-nesting-locked'), true);
    assert.equal(hdrDndBtn.getAttribute('title'), DND_NESTING_HEADER_LOCKED_TITLE);
    assert.equal(hdrDndBtn.getAttribute('aria-label'), DND_NESTING_HEADER_LOCKED_TITLE);
    assert.match(hdrDndBtn.getAttribute('title') || '', /élément \/ sous-élément/i);
    assert.equal(menuDndBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(menuDndBtn.classList.contains('is-nesting-active'), false);
    assert.equal(menuDndBtn.getAttribute('title'), DND_NESTING_MENU_LOCKED_TITLE);
    assert.equal(bodyNode.classList.contains('is-dnd-nesting-locked'), true);

    // 2. Verrouillage effectif contre toute imbrication accidentelle lorsque l'option est désactivée
    bindLongPressElementDrag({
      rootEl: listRoot as unknown as HTMLElement,
      itemSelector: '.element-card',
      reorderTargetSelector: '.element-card',
      onReorder: () => {
        // Le réordonnancement entre frères de même niveau ne modifie jamais parentId
      },
      onHierarchyDrop: (dragInfo, dropSpec) => {
        handleHierarchyDropUI(dragInfo, dropSpec, AppState.elements, { preserveDate: true });
      },
    });

    // 2a. Survol et dépôt HTML5 au centre vertical exact de card2 (y = 194, zone qui serait 'inside' si activé)
    hitStackAtPoint = [card2];
    card1.dispatch('dragstart', {
      target: handle1,
      dataTransfer: { effectAllowed: 'move', setData() {} },
    });
    listRoot.ondragenter?.({ preventDefault() {}, target: card2 });
    listRoot.ondragover?.({
      clientX: 120,
      clientY: 194,
      target: card2,
      dataTransfer: { dropEffect: 'move' },
      preventDefault() {},
    });
    assert.equal(
      card2.classList.contains('drag-over-inside'),
      false,
      'Aucun indicateur visuel trompeur drag-over-inside lorsque désactivé'
    );
    assert.equal(card2.classList.contains('drag-over-root'), false);
    assert.equal(card2.classList.contains('drag-over-root-edge'), false);
    listRoot.ondrop?.({
      clientX: 120,
      clientY: 194,
      target: card2,
      preventDefault() {},
      stopPropagation() {},
    });
    card1.dispatch('dragend');

    assert.equal(
      AppState.elements.find((x) => x.id_element === 101)?.parentId ?? null,
      null,
      'parentId de l’élément 101 strictement inchangé après glisser-déposer sur un autre élément'
    );

    // 2b. Tentative de glisser un sous-élément (103, parentId=102) sur un élément racine (101) + appels directs à handleHierarchyDropUI
    hitStackAtPoint = [card1];
    subCard3.dispatch('dragstart', {
      target: subCard3,
      dataTransfer: { effectAllowed: 'move', setData() {} },
    });
    assert.equal(
      bodyNode.classList.contains('is-dnd-dragging-subelement'),
      false,
      'Aucune classe is-dnd-dragging-subelement lorsque l’imbrication est désactivée'
    );
    listRoot.ondragover?.({
      clientX: 120,
      clientY: 130,
      target: card1,
      dataTransfer: { dropEffect: 'move' },
      preventDefault() {},
    });
    listRoot.ondrop?.({
      clientX: 120,
      clientY: 130,
      target: card1,
      preventDefault() {},
      stopPropagation() {},
    });
    subCard3.dispatch('dragend');

    assert.equal(
      handleHierarchyDropUI({ id: 101, parentId: 0, isVirtual: false }, { mode: 'inside', targetId: 102 }, AppState.elements),
      false
    );
    assert.equal(
      handleHierarchyDropUI({ id: 103, parentId: 102, isVirtual: false }, { mode: 'root', rootPos: 'end' }, AppState.elements),
      false
    );
    assert.equal(
      handleHierarchyDropUI({ id: 103, parentId: 102, isVirtual: false }, { mode: 'before', targetId: 101 }, AppState.elements),
      false
    );
    assert.equal(AppState.elements.find((x) => x.id_element === 101)?.parentId ?? null, null);
    assert.equal(AppState.elements.find((x) => x.id_element === 103)?.parentId, 102);

    // 2c. Fluidité tactile : pointermove enregistré en mode passif lors d'un défilement tactile vertical/horizontal
    card1.dispatch('pointerdown', {
      isPrimary: true,
      pointerType: 'touch',
      pointerId: 77,
      clientX: 100,
      clientY: 120,
      target: card1,
    });
    const touchMoveListeners = winListeners.get('pointermove') || [];
    assert.equal(
      touchMoveListeners.some((l) => l.options && l.options.passive === true),
      true,
      'Le suivi pointermove tactile doit être passif tant que le maintien long nest pas engagé'
    );
    for (const entry of [...touchMoveListeners]) {
      entry.fn({ pointerId: 77, clientX: 100, clientY: 165, cancelable: true, preventDefault() {} });
    }
    assert.equal((winListeners.get('touchmove') || []).length, 0, 'Aucun blocage touchmove lors dun simple défilement tactile');

    // 3. Activation volontaire en cours de session via le bouton dédié, cohérence UI, imbrication autorisée et retour à désactivé au redémarrage
    hdrDndBtn.addEventListener('click', toggleDndNestingModeUI);
    hdrDndBtn.dispatch('click');

    assert.equal(AppState.allowDndNesting, true);
    assert.equal(hdrDndBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(hdrDndBtn.classList.contains('is-nesting-active'), true);
    assert.equal(hdrDndBtn.classList.contains('is-nesting-locked'), false);
    assert.equal(hdrDndBtn.getAttribute('title'), DND_NESTING_HEADER_ACTIVE_TITLE);
    assert.equal(menuDndBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(menuDndBtn.classList.contains('is-nesting-active'), true);
    assert.equal(menuDndBtn.getAttribute('title'), DND_NESTING_MENU_ACTIVE_TITLE);
    assert.equal(bodyNode.classList.contains('is-dnd-nesting-locked'), false);
    assert.equal(
      memLs.getItem(STORAGE_KEY_DND_NESTING),
      'locked',
      'L’activation en cours de session ne doit jamais persister "1" dans localStorage'
    );

    // Synchronisation maintenue après re-rendu de vue et changement d'agenda pendant la session active
    renderActiveView();
    applyAgendaRecordToAppState({
      agendaId: 'second_agenda_session',
      nom: 'Second Agenda',
      parametres: buildTestParametres('Second Agenda'),
      personnes: [],
      elements: baseElements.map((el) => ({ ...el })),
      refTables: createDefaultReferenceTables(),
    });
    updateHeaderUI();
    assert.equal(AppState.allowDndNesting, true, 'L’état activé reste maintenu durant la session active après changement d’agenda');
    assert.equal(hdrDndBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(menuDndBtn.getAttribute('aria-pressed'), 'true');

    // Imbrication effective autorisée en cours de session lorsque le bouton est actif
    hitStackAtPoint = [card2];
    card1.dispatch('dragstart', {
      target: handle1,
      dataTransfer: { effectAllowed: 'move', setData() {} },
    });
    listRoot.ondragover?.({
      clientX: 120,
      clientY: 194,
      target: card2,
      dataTransfer: { dropEffect: 'move' },
      preventDefault() {},
    });
    assert.equal(card2.classList.contains('drag-over-inside'), true);
    listRoot.ondrop?.({
      clientX: 120,
      clientY: 194,
      target: card2,
      preventDefault() {},
      stopPropagation() {},
    });
    card1.dispatch('dragend');
    assert.equal(
      AppState.elements.find((x) => x.id_element === 101)?.parentId,
      102,
      'Une fois activé manuellement en session, le glisser-déposer rattache bien l’élément 101 comme sous-élément de 102'
    );

    // Réinitialisation bootAgendaApp() (nouveau démarrage / rechargement) -> retour forcé à désactivé
    memLs.setItem(STORAGE_KEY_DND_NESTING, '1');
    fakeWin.__agendaAppBooted = false;
    bootAgendaApp();
    await new Promise((r) => setTimeout(r, 25));

    assert.equal(AppState.allowDndNesting, false, 'bootAgendaApp() doit réinitialiser allowDndNesting à false');
    assert.equal(hdrDndBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(hdrDndBtn.classList.contains('is-nesting-active'), false);
    assert.equal(hdrDndBtn.classList.contains('is-nesting-locked'), true);
    assert.equal(menuDndBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(bodyNode.classList.contains('is-dnd-nesting-locked'), true);
  } finally {
    AppState.allowDndNesting = false;
    AppState.activeAgendaId = savedActiveAgendaId;
    AppState.parametres = savedParams;
    AppState.elements = savedElements;
    if (prevElCtor === undefined) delete (globalThis as any).Element;
    else (globalThis as any).Element = prevElCtor;
    if (prevHtmlElCtor === undefined) delete (globalThis as any).HTMLElement;
    else (globalThis as any).HTMLElement = prevHtmlElCtor;
    if (prevRaf === undefined) delete (globalThis as any).requestAnimationFrame;
    else (globalThis as any).requestAnimationFrame = prevRaf;
    if (prevCaf === undefined) delete (globalThis as any).cancelAnimationFrame;
    else (globalThis as any).cancelAnimationFrame = prevCaf;
    (globalThis as any).document = prevDoc;
    (globalThis as any).window = prevWin;
    (globalThis as any).localStorage = prevLs;
    (globalThis as any).sessionStorage = prevSs;
  }
});

test('Audit UI Édition multiple de dates (#modal-bulk-date & #modal-bulk-edit) : sélecteur radio, date de référence modifiable, aperçu temps réel, lots mixtes et 100 % sans date', async () => {
  const rootDir = process.cwd();
  const rawHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const modalsCss = fs.readFileSync(path.resolve(rootDir, 'src/styles/05-modals-forms-media.css'), 'utf8');

  // 1. Audit statique de structure HTML/CSS et des invariants métier
  assert.match(rawHtml, /id="modal-bulk-date"/);
  assert.match(rawHtml, /<input[^>]*type="radio"[^>]*name="bulk-date-mode"[^>]*id="bulk-date-mode-fixed"[^>]*value="fixed"/);
  assert.match(rawHtml, /<input[^>]*type="radio"[^>]*name="bulk-date-mode"[^>]*id="bulk-date-mode-offset"[^>]*value="offset"/);
  assert.match(rawHtml, /<input[^>]*type="date"[^>]*id="bulk-date-ref-input"/);
  assert.match(rawHtml, /id="bulk-date-delta-preview"/);
  assert.match(rawHtml, /id="bulk-date-undated-notice"/);
  assert.match(rawHtml, /<input[^>]*type="radio"[^>]*name="bulk-edit-date-mode"[^>]*id="bulk-edit-date-mode-fixed"[^>]*value="fixed"/);
  assert.match(rawHtml, /<input[^>]*type="radio"[^>]*name="bulk-edit-date-mode"[^>]*id="bulk-edit-date-mode-offset"[^>]*value="offset"/);
  assert.match(rawHtml, /<input[^>]*type="date"[^>]*id="bulk-edit-ref-date"/);
  assert.match(rawHtml, /id="bulk-edit-delta-preview"/);
  assert.match(rawHtml, /id="bulk-edit-undated-notice"/);
  assert.doesNotMatch(modalsCss, /\.bulk-date[\s\S]*?scale\(/);

  // 2. Test interactif DOM de bout en bout sur #modal-bulk-date (lot mixte DST + lot 100 % sans date)
  const { defaultIncrementalProjectionCache } = await import('../logic.ts');
  const { AppState, applyAgendaRecordToAppState } = await import('../ui/core/appStateStore.ts');
  const { bindElementMediaVoiceAndBulkEvents } = await import('../ui/modals/elementEditorAndMediaModal.ts');

  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  const prevLs = (globalThis as any).localStorage;
  const savedElements = AppState.elements.map((el) => ({ ...el }));
  const savedParams = JSON.parse(JSON.stringify(AppState.parametres));
  const savedActiveAgendaId = AppState.activeAgendaId;
  const memLs = new MemoryLocalStorage();

  class BulkNode {
    id: string;
    tagName: string;
    name = '';
    type = '';
    value = '';
    checked = false;
    disabled = false;
    textContent = '';
    innerHTML = '';
    style: Record<string, any> = { display: '', setProperty() {}, getPropertyValue: () => '', removeProperty() {} };
    dataset: Record<string, string> = {};
    options: BulkNode[] = [];
    children: BulkNode[] = [];
    parentElement: BulkNode | null = null;
    private _classes = new Set<string>();
    private _listeners = new Map<string, Array<(e?: any) => any>>();
    constructor(id = '', tagName = 'DIV', attrs: Partial<{ name: string; type: string; value: string; checked: boolean }> = {}) {
      this.id = id;
      this.tagName = tagName.toUpperCase();
      if (attrs.name) this.name = attrs.name;
      if (attrs.type) this.type = attrs.type;
      if (attrs.value !== undefined) this.value = attrs.value;
      if (attrs.checked !== undefined) this.checked = attrs.checked;
    }
    classList = {
      add: (...c: string[]) => c.forEach((x) => x && this._classes.add(x)),
      remove: (...c: string[]) => c.forEach((x) => this._classes.delete(x)),
      toggle: (c: string, force?: boolean) => {
        const next = force === undefined ? !this._classes.has(c) : Boolean(force);
        if (next) this._classes.add(c);
        else this._classes.delete(c);
        return next;
      },
      contains: (c: string) => this._classes.has(c),
    };
    setAttribute(_k: string, _v: string) {}
    getAttribute(_k: string): string | null { return null; }
    removeAttribute(_k: string) {}
    focus() {}
    appendChild(child: BulkNode) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    matches(sel: string): boolean {
      if (sel.startsWith('#') && sel.endsWith('.is-open')) return this.id === sel.slice(1, -8) && this._classes.has('is-open');
      if (sel === 'input[name="bulk-date-mode"]') return this.tagName === 'INPUT' && this.name === 'bulk-date-mode';
      if (sel === 'input[name="bulk-date-mode"]:checked') return this.tagName === 'INPUT' && this.name === 'bulk-date-mode' && this.checked;
      if (sel === 'input[name="bulk-edit-date-mode"]') return this.tagName === 'INPUT' && this.name === 'bulk-edit-date-mode';
      if (sel === 'input[name="bulk-edit-date-mode"]:checked') return this.tagName === 'INPUT' && this.name === 'bulk-edit-date-mode' && this.checked;
      return false;
    }
    querySelectorAll(sel: string): BulkNode[] {
      const out: BulkNode[] = [];
      const walk = (n: BulkNode) => {
        for (const c of n.children) {
          if (c.matches(sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel: string): BulkNode | null { return this.querySelectorAll(sel)[0] || null; }
    addEventListener(ev: string, fn: (e?: any) => any) {
      if (!this._listeners.has(ev)) this._listeners.set(ev, []);
      this._listeners.get(ev)!.push(fn);
    }
    dispatch(ev: string, extra: Record<string, any> = {}) {
      const e = { type: ev, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra };
      for (const fn of [...(this._listeners.get(ev) || [])]) fn(e);
    }
  }

  const byId = new Map<string, BulkNode>();
  const root = new BulkNode('doc-root', 'HTML');
  const body = root.appendChild(new BulkNode('body', 'BODY'));
  const reg = (id: string, tag = 'DIV', attrs?: ConstructorParameters<typeof BulkNode>[2]) => {
    const n = new BulkNode(id, tag, attrs);
    if (id) byId.set(id, n);
    body.appendChild(n);
    return n;
  };

  const modalBulkDate = reg('modal-bulk-date');
  const descEl = reg('modal-bulk-date-desc', 'P');
  const radioFixed = reg('bulk-date-mode-fixed', 'INPUT', { name: 'bulk-date-mode', type: 'radio', value: 'fixed', checked: true });
  const radioOffset = reg('bulk-date-mode-offset', 'INPUT', { name: 'bulk-date-mode', type: 'radio', value: 'offset', checked: false });
  reg('bulk-date-mode-card-fixed', 'LABEL');
  reg('bulk-date-mode-card-offset', 'LABEL');
  const refGroup = reg('bulk-date-ref-group');
  const refInput = reg('bulk-date-ref-input', 'INPUT', { type: 'date' });
  const refHint = reg('bulk-date-ref-hint', 'SPAN');
  const dateInput = reg('bulk-date-input', 'INPUT', { type: 'date' });
  const deltaBanner = reg('bulk-date-delta-banner');
  const deltaPreview = reg('bulk-date-delta-preview', 'STRONG');
  const undatedNotice = reg('bulk-date-undated-notice');
  const btnOpenBulkDate = reg('btn-bulk-date', 'BUTTON');
  const btnConfirmBulkDate = reg('btn-confirm-bulk-date', 'BUTTON');

  let persistCount = 0;
  const fakeDoc: any = {
    documentElement: root,
    body,
    activeElement: null,
    getElementById: (id: string) => byId.get(id) ?? null,
    querySelector: (sel: string) => root.querySelector(sel),
    querySelectorAll: (sel: string) => root.querySelectorAll(sel),
    createElement: (tag: string) => new BulkNode('', tag),
    addEventListener() {},
  };
  const fakeWin: any = {
    document: fakeDoc,
    localStorage: memLs,
    OfflineDB: {
      markDirty: () => {},
      saveActiveState: async () => { persistCount++; },
      saveActiveAgenda: async () => { persistCount++; },
    },
    StandaloneStorage: { getStatus: () => ({ mode: 'fsa', usingOfflineFallback: true, pendingOperations: 0 }) },
    requestAnimationFrame: (cb: () => void) => { cb(); return 1; },
  };

  try {
    (globalThis as any).localStorage = memLs;
    (globalThis as any).document = fakeDoc;
    (globalThis as any).window = fakeWin;
    bindElementMediaVoiceAndBulkEvents();

    // Scénario A : Lot mixte (2 éléments datés à cheval sur DST mars + 1 élément sans date)
    applyAgendaRecordToAppState({
      agendaId: 'bulk_date_audit',
      nom: 'Audit Dates Lot',
      parametres: buildTestParametres('Audit Dates Lot'),
      personnes: [],
      elements: [
        { id_element: 1, titre_element: 'Élément daté récent', date_prevue: '2026-04-02', statut: 'Active', priorite: 'Normale', selection: true } as AgendaElement,
        { id_element: 2, titre_element: 'Élément sans date', date_prevue: '', statut: 'Active', priorite: 'Normale', selection: true } as AgendaElement,
        { id_element: 3, titre_element: 'Élément daté ancien', date_prevue: '2026-03-28', statut: 'Active', priorite: 'Normale', selection: true } as AgendaElement,
      ],
      refTables: createDefaultReferenceTables(),
    });
    // Alimente le cache incrémental pour vérifier son invalidation à la validation
    defaultIncrementalProjectionCache.clear();
    defaultIncrementalProjectionCache.resetStats();
    defaultIncrementalProjectionCache.getHierarchyIndex(AppState.elements, AppState.refTables);
    defaultIncrementalProjectionCache.getHierarchyIndex(AppState.elements, AppState.refTables);
    assert.equal(defaultIncrementalProjectionCache.getStats().hierarchyHits, 1);

    btnOpenBulkDate.dispatch('click');
    assert.equal(modalBulkDate.classList.contains('is-open'), true);
    assert.equal(refInput.value, '2026-03-28', 'Date de référence auto = date la plus ancienne parmi les éléments datés');
    assert.match(descEl.textContent, /2 daté\(s\), 1 sans date/);
    assert.equal(refGroup.style.display, 'none');

    // Bascule en Mode 2 (Décalage relatif) et vérification de l'aperçu temps réel sur input / change
    radioFixed.checked = false;
    radioOffset.checked = true;
    radioOffset.dispatch('change');
    assert.equal(refGroup.style.display, 'flex');
    assert.equal(deltaBanner.style.display, 'flex');
    assert.equal(deltaPreview.textContent, '0 jour (aucun décalage)');
    assert.equal(undatedNotice.style.display, 'block');
    assert.match(undatedNotice.textContent, /1 élément\(s\) sans date resteront sans date/);

    dateInput.value = '2026-04-04';
    dateInput.dispatch('input');
    assert.equal(deltaPreview.textContent, '+7 jours');

    refInput.value = '2026-04-07';
    refInput.dispatch('input');
    assert.equal(deltaPreview.textContent, '-3 jours');

    refInput.value = '2026-03-28';
    refInput.dispatch('change');
    assert.equal(deltaPreview.textContent, '+7 jours');

    const missesBeforeConfirm = defaultIncrementalProjectionCache.getStats().hierarchyMisses;
    btnConfirmBulkDate.dispatch('click');
    assert.equal(modalBulkDate.classList.contains('is-open'), false);
    defaultIncrementalProjectionCache.getHierarchyIndex(AppState.elements, AppState.refTables);
    assert.equal(
      defaultIncrementalProjectionCache.getStats().hierarchyMisses > missesBeforeConfirm,
      true,
      'Le cache incrémental des vues doit être invalidé'
    );
    assert.equal(persistCount > 0, true, 'La sauvegarde persistante doit être déclenchée');

    const el1 = AppState.elements.find((x) => x.id_element === 1)!;
    const el2 = AppState.elements.find((x) => x.id_element === 2)!;
    const el3 = AppState.elements.find((x) => x.id_element === 3)!;
    assert.equal(el3.date_prevue, '2026-04-04', '2026-03-28 + 7 jours sans dérive DST mars = 2026-04-04');
    assert.equal(el1.date_prevue, '2026-04-09', '2026-04-02 + 7 jours = 2026-04-09 (écart de 5 jours conservé)');
    assert.equal(el2.date_prevue, '', 'Élément initialement sans date reste strictement sans date en Mode 2');
    assert.equal(Boolean(el1.updatedAt && el3.updatedAt), true, 'updatedAt mis à jour sur les éléments modifiés');

    // Scénario B : Sélection composée à 100 % d'éléments sans date initiale
    AppState.elements.forEach((x) => {
      x.selection = x.id_element === 2;
    });
    AppState.elements.push({
      id_element: 4, titre_element: 'Second élément sans date', date_prevue: '', statut: 'Active', priorite: 'Normale', selection: true,
    } as AgendaElement);

    btnOpenBulkDate.dispatch('click');
    assert.match(refInput.value, /^\d{4}-\d{2}-\d{2}$/, 'Référence initialisée proprement sans Invalid Date ni undefined');
    assert.match(refHint.textContent, /Aucun élément sélectionné n'est daté/);

    radioFixed.checked = false;
    radioOffset.checked = true;
    radioOffset.dispatch('change');
    assert.equal(undatedNotice.classList.contains('is-warning'), true);
    dateInput.value = '2026-06-20';
    dateInput.dispatch('input');
    btnConfirmBulkDate.dispatch('click');
    assert.equal(AppState.elements.find((x) => x.id_element === 2)?.date_prevue, '', 'Mode 2 sur lot 100 % sans date ne modifie aucun élément');
    assert.equal(AppState.elements.find((x) => x.id_element === 4)?.date_prevue, '');

    // Mode 1 (Date fixe) sur ce même lot 100 % sans date : attribue la date fixe choisie à tous
    btnOpenBulkDate.dispatch('click');
    radioFixed.checked = true;
    radioOffset.checked = false;
    radioFixed.dispatch('change');
    dateInput.value = '2026-06-20';
    dateInput.dispatch('change');
    btnConfirmBulkDate.dispatch('click');
    assert.equal(AppState.elements.find((x) => x.id_element === 2)?.date_prevue, '2026-06-20');
    assert.equal(AppState.elements.find((x) => x.id_element === 4)?.date_prevue, '2026-06-20');
  } finally {
    AppState.activeAgendaId = savedActiveAgendaId;
    AppState.parametres = savedParams;
    AppState.elements = savedElements;
    (globalThis as any).document = prevDoc;
    (globalThis as any).window = prevWin;
    (globalThis as any).localStorage = prevLs;
  }
});

test('Prompt 6 — Audit de purge intégrale du générateur HTML autonome/jsPDF et d’intégrité du build PWA hors-ligne (zéro minification, zéro CDN externe, sw.js + docs HTML + dist_pret_a_heberger)', () => {
  const rootDir = process.cwd();
  const viteCfgSrc = fs.readFileSync(path.resolve(rootDir, 'vite.config.ts'), 'utf8');
  const rawIndexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const swSrc = fs.readFileSync(path.resolve(rootDir, 'public/sw.js'), 'utf8');
  const pkgJson = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
  };

  // 1. Interdiction de minification conservée + suppression totale de jsPDF/pdfExport/userManualPdf + synchronisation documentaire HTML
  assert.match(viteCfgSrc, /\bminify:\s*false\b/);
  assert.match(viteCfgSrc, /\bcssMinify:\s*false\b/);
  assert.match(viteCfgSrc, /\bcompact:\s*false\b/);
  assert.match(viteCfgSrc, /\bindent:\s*['"] {2}['"]/);
  assert.equal(viteCfgSrc.includes('standaloneCodeFormatter'), false);
  assert.equal(viteCfgSrc.includes('mes_agendas_autonomes_v'), false);
  assert.equal(viteCfgSrc.includes('jspdf'), false, 'jsPDF ne doit plus être référencé dans vite.config.ts');
  assert.equal(Boolean(pkgJson.dependencies?.jspdf), false, 'jspdf doit être retiré de package.json');
  assert.equal(Boolean(pkgJson.dependencies?.['jspdf-autotable']), false, 'jspdf-autotable doit être retiré de package.json');
  assert.equal(fs.existsSync(path.resolve(rootDir, 'src/pdfExport.ts')), false, 'src/pdfExport.ts doit être supprimé');
  assert.equal(fs.existsSync(path.resolve(rootDir, 'src/userManualPdf.ts')), false, 'src/userManualPdf.ts doit être supprimé');
  assert.equal(fs.existsSync(path.resolve(rootDir, 'src/emptyOptionalDep.ts')), false, 'src/emptyOptionalDep.ts doit être supprimé');
  assert.equal(viteCfgSrc.includes('syncGeneratedDocsIfNeeded'), true, 'vite.config.ts doit synchroniser docs/mode-d-emploi.html');

  // 2. Suppression physique complète du module mort standaloneCodeFormatter.ts et de tous les symboles/boutons obsolètes
  assert.equal(
    fs.existsSync(path.resolve(rootDir, 'src/domain/standaloneCodeFormatter.ts')),
    false,
    'src/domain/standaloneCodeFormatter.ts doit être supprimé'
  );

  const forbiddenTokens = [
    'standaloneCodeFormatter',
    'formatStandaloneHtmlDocument',
    'annotateTopLevelJsFunctions',
    'describeFunctionRoleUppercase',
    'formatEmbeddedCssSource',
    'downloadAppHtml',
    'buildCleanStandaloneHtmlSnapshot',
    'menu-download-app',
    'menu-btn-download-app',
    '__STANDALONE_SINGLEFILE__',
    '__INITIAL_STANDALONE_HTML__',
    'btn-print-download-pdf',
  ];

  for (const token of forbiddenTokens) {
    assert.equal(
      rawIndexHtml.includes(token),
      false,
      `Jeton obsolète "${token}" interdit dans index.html`
    );
  }
  assert.match(rawIndexHtml, /href="\.\/docs\/mode-d-emploi\.html"[^>]*target="_blank"/);

  for (const srcFile of collectNonTestSrcFiles(path.resolve(rootDir, 'src'), ['.ts', '.tsx'])) {
    const rel = path.relative(rootDir, srcFile).split(path.sep).join('/');
    const content = fs.readFileSync(srcFile, 'utf8');
    for (const token of forbiddenTokens) {
      assert.equal(
        content.includes(token),
        false,
        `Jeton obsolète "${token}" interdit dans ${rel}`
      );
    }
    if (rel === 'src/userManualHtml.ts') {
      assert.equal(
        content.includes('mes_agendas_autonomes_v') || content.includes("Télécharger l'App (HTML autonome)"),
        false,
        'src/userManualHtml.ts ne doit plus mentionner le téléchargement ni le fichier HTML autonome de l’app'
      );
    }
  }

  // 3. Le Service Worker PWA pré-met en cache ./docs/mode-d-emploi.html et découvre les imports ESM relatifs (./ et ../)
  assert.equal(
    swSrc.includes('\\.\\.?\\/') && swSrc.includes('discoverSameOriginModuleAndAssetUrls'),
    true,
    'public/sw.js doit découvrir les imports ESM relatifs (./ et ../) pour pré-mettre en cache les chunks hors-ligne'
  );
  assert.equal(
    swSrc.includes('./docs/mode-d-emploi.html'),
    true,
    'public/sw.js doit pré-mettre en cache ./docs/mode-d-emploi.html pour mise à jour synchrone avec l’application'
  );

  // 4. Contrôle du build PWA hors-ligne (dist/ et dist_pret_a_heberger/) lorsqu’il est présent
  const distDir = path.resolve(rootDir, 'dist');
  const hostReadyDir = path.resolve(rootDir, 'dist_pret_a_heberger');
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    for (const targetDir of [distDir, hostReadyDir]) {
      assert.equal(fs.existsSync(path.join(targetDir, 'index.html')), true);
      assert.equal(fs.existsSync(path.join(targetDir, 'sw.js')), true);
      assert.equal(fs.existsSync(path.join(targetDir, 'manifest.webmanifest')), true);
      assert.equal(fs.existsSync(path.join(targetDir, 'assets')), true);
      assert.equal(fs.existsSync(path.join(targetDir, 'docs', 'mode-d-emploi.html')), true);
      const htmlFiles = fs.readdirSync(targetDir).filter((f) => /^mes_agendas_autonomes_.*\.html$/i.test(f));
      assert.deepEqual(htmlFiles, [], `Aucun fichier mes_agendas_autonomes_*.html ne doit figurer dans ${path.basename(targetDir)}/`);
    }

    const builtHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    assert.doesNotMatch(builtHtml, /https?:\/\/cdnjs\.cloudflare\.com/i, 'Aucun CDN externe dans dist/index.html');
    for (const assetName of fs.readdirSync(path.join(distDir, 'assets')).filter((f) => f.endsWith('.js'))) {
      const jsChunk = fs.readFileSync(path.join(distDir, 'assets', assetName), 'utf8');
      assert.doesNotMatch(
        jsChunk,
        /https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/pdfobject\//i,
        `L'URL CDN morte pdfobject doit être absente de dist/assets/${assetName}`
      );
    }
  }
});

test('Prompt 7 — Audit exhaustif refonte icônes 3D : 72 icônes CLAY_ICON_SPECS (1B..72B), validité SVG sans dimensions figées, accessibilité, re-rendus dynamiques et échelles CSS', async () => {
  const rootDir = process.cwd();
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const css06 = fs.readFileSync(
    path.join(rootDir, 'src/styles/06-print-touch-responsive.css'),
    'utf8'
  );
  const uiSources = readUiModulesSources(rootDir);

  // 1. Audit des 72 icônes retenues (1B..72B) dans clay3dIcons.ts
  for (let n = 1; n <= 72; n += 1) {
    const codeB = `${n}B` as ClayIconCode;
    const specB = CLAY_ICON_SPECS[codeB];
    assert.ok(specB, `Entrée ${codeB} requise dans CLAY_ICON_SPECS`);
    assert.ok(specB.motif.trim().length > 0, `Motif SVG non vide requis pour ${codeB}`);
  }

  // 2. Validité SVG (viewBox propre, zéro width/height/style bloquant, aria-hidden="true" + focusable="false")
  assert.match(CLAY_SHARED_DEFS_SVG, /aria-hidden="true"\s+focusable="false"/);
  for (const code of Object.keys(CLAY_ICON_SPECS) as ClayIconCode[]) {
    for (const rendered of [clayIconSvg(code, { size: 20 }), clayIconSvg(code, { viewBox24: true, size: 24 })]) {
      assert.match(rendered, /viewBox="(4\.5 4\.5 55\.5 55\.5|0 0 24 24)"/);
      assert.match(rendered, /aria-hidden="true"\s+focusable="false"/);
      const openTag = (rendered.match(/^<svg\b[^>]*>/) || [''])[0];
      assert.doesNotMatch(openTag, /\b(width|height)=|style=/i, `Aucune dimension figée sur ${code}`);
    }
  }
  const staticClayOpenTags = [...indexHtml.matchAll(/<svg\b[^>]*\bdata-clay-icon="[^"]+"[^>]*>/g)].map((m) => m[0]);
  assert.ok(staticClayOpenTags.length >= 280);
  for (const openTag of staticClayOpenTags) {
    assert.match(openTag, /\bviewBox="(4\.5 4\.5 55\.5 55\.5|4\.5 4\.5 111 55\.5|0 0 24 24)"/);
    assert.match(openTag, /\baria-hidden="true"/);
    assert.match(openTag, /\bfocusable="false"/);
    assert.doesNotMatch(openTag, /\b(width|height)=|style=/i, `SVG statique sans width/height en ligne : ${openTag}`);
  }

  // 3. Accessibilité (title + aria-label sur 100 % des boutons à icône seule et d'en-tête), re-rendus dynamiques et échelles CSS
  const ctrlRegex = /<(button|a|label)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let ctrlMatch: RegExpExecArray | null;
  while ((ctrlMatch = ctrlRegex.exec(indexHtml)) !== null) {
    if (!ctrlMatch[3].includes('data-clay-icon=')) continue;
    const textOnly = ctrlMatch[3]
      .replace(/<svg[\s\S]*?<\/svg>/gi, '')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (textOnly === '') {
      assert.match(ctrlMatch[2], /\btitle="[^"]+"/, `title requis sur contrôle à icône seule : ${ctrlMatch[2]}`);
      assert.match(ctrlMatch[2], /\baria-label="[^"]+"/, `aria-label requis sur contrôle à icône seule : ${ctrlMatch[2]}`);
    }
  }

  // Vérification dynamique : updateHeaderSyncBadge() préserve 4B Clay 3D (et non un SVG filaire)
  const prevDoc = (globalThis as any).document;
  try {
    const dotNode: any = { innerHTML: '' };
    const badgeNode: any = {
      dataset: {},
      title: '',
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      getAttribute: () => null,
      removeAttribute() {},
      setAttribute(k: string, v: string) {
        if (k === 'title') this.title = v;
      },
      querySelector: (sel: string) => (sel === '.sync-status-dot' ? dotNode : null),
    };
    (globalThis as any).document = {
      querySelectorAll: (sel: string) => (sel.includes('header-sync-badge') ? [badgeNode] : []),
      getElementById: (id: string) => (id === 'header-sync-badge' ? badgeNode : null),
    };
    updateHeaderSyncBadge();
    assert.match(dotNode.innerHTML, /data-clay-icon="4B"/);
    assert.match(dotNode.innerHTML, /focusable="false"/);

    // Vérification dynamique : modalManager (syncDeleteModeUI) conserve 41B (reset) et 43B (.trash-icon-svg) + title/aria-label
    const { openConfirmDeleteModal, syncDeleteModeUI } = await import('../ui/modals/modalManager');
    const modalNodes = new Map<string, any>();
    const mkNode = (checked = false) => ({
      checked,
      innerHTML: '',
      textContent: '',
      title: '',
      style: { display: '', color: '' },
      dataset: {} as Record<string, string>,
      attrs: {} as Record<string, string>,
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      querySelectorAll: () => [],
      setAttribute(k: string, v: string) {
        this.attrs[k] = v;
      },
    });
    modalNodes.set('modal-confirm-delete', mkNode());
    modalNodes.set('confirm-delete-message', mkNode());
    modalNodes.set('modal-confirm-delete-title', mkNode());
    modalNodes.set('modal-confirm-delete-security-note', mkNode());
    modalNodes.set('delete-mode-choices', mkNode());
    modalNodes.set('delete-mode-trash', mkNode(false));
    modalNodes.set('delete-mode-permanent', mkNode(true));
    modalNodes.set('label-delete-mode-trash', mkNode());
    modalNodes.set('label-delete-mode-permanent', mkNode());
    const proceedBtn = mkNode();
    modalNodes.set('btn-confirm-delete-proceed', proceedBtn);
    (globalThis as any).document = {
      getElementById: (id: string) => modalNodes.get(id) ?? null,
      querySelectorAll: () => [],
    };

    openConfirmDeleteModal('Réinitialiser ?', () => {}, { variant: 'reset', confirmLabel: '↺ Réinitialiser' });
    assert.match(proceedBtn.innerHTML, /data-clay-icon="41B"/);
    assert.equal(proceedBtn.attrs['aria-label'], 'Réinitialiser');

    openConfirmDeleteModal('Supprimer ?', () => {}, { allowTrashChoice: true });
    modalNodes.get('delete-mode-trash')!.checked = false;
    modalNodes.get('delete-mode-permanent')!.checked = true;
    syncDeleteModeUI();
    assert.match(proceedBtn.innerHTML, /class="trash-icon-svg"[^>]*data-clay-icon="43B"/);
    assert.ok(proceedBtn.title.length > 0 && proceedBtn.attrs['aria-label'] === proceedBtn.title);
  } finally {
    if (prevDoc === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = prevDoc;
  }

  // Préservation des icônes 3D dans les gestionnaires UI dynamiques et échelles CSS proportionnelles
  assert.doesNotMatch(uiSources, /retryBtn\.textContent\s*=|confirmBtn\.textContent\s*=\s*\n?\s*gsheetMode/);
  assert.match(css06, /\.spreadsheet-mode-tab:has\(svg\[data-clay-icon\]\)[\s\S]*?height:\s*var\(--menu-btn-h/);
  assert.match(css06, /\.cal-chip-badge[\s\S]*?svg\[data-clay-icon\][\s\S]*?width:\s*var\(--elem-badge-icon-size/);

  // 4. Zéro emoji 🗑️ dans l'UI/DOM et maintien strict du rendu original (A) sur les boutons non remplacés
  assert.equal(indexHtml.includes('🗑️'), false);
  for (const filePath of collectNonTestSrcFiles(path.join(rootDir, 'src'), ['.ts', '.tsx', '.css'])) {
    assert.equal(fs.readFileSync(filePath, 'utf8').includes('🗑️'), false, `Zéro emoji 🗑️ dans ${path.basename(filePath)}`);
  }
  for (const unreplacedId of ['btn-batch-zip-confirm', 'btn-media-zoom-reset', 'btn-gsheet-google-login', 'btn-day-today', 'btn-week-today', 'btn-month-today', 'btn-year-today']) {
    const tagMatch = indexHtml.match(new RegExp(`<button[^>]*id="${unreplacedId}"[^>]*>[\\s\\S]*?<\\/button>`));
    assert.ok(tagMatch, `Le bouton non remplacé #${unreplacedId} doit exister`);
    assert.doesNotMatch(tagMatch[0], /data-clay-icon=/, `#${unreplacedId} (choix A) doit conserver son rendu original`);
  }
  const gsheetLoginMatch = indexHtml.match(/<button[^>]*id="btn-gsheet-google-login"[^>]*>[\s\S]*?<\/button>/);
  assert.match(gsheetLoginMatch![0], /class="gsi-material-button-icon"/, 'Le logo Google officiel (A) doit rester intact');
});

test('Prompt 9 — Audit UI & CSS de l’Assistant avancé d’Import / Export Tableurs (Profils CRUD complet, Sans en-tête, Aperçu à badges et parité Google Sheets)', () => {
  const rootDir = process.cwd();
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const css05 = fs.readFileSync(path.join(rootDir, 'src', 'styles', '05-modals-forms-media.css'), 'utf8');
  const spreadsheetUi = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'core', 'printAndSpreadsheetUi.ts'), 'utf8');

  for (const requiredId of ['excel-import-has-headers', 'excel-import-date-order', 'excel-mapping-profile-select', 'btn-excel-profile-load', 'btn-excel-profile-save', 'btn-excel-profile-rename', 'btn-excel-profile-delete', 'btn-excel-add-missing-rule', 'excel-periodicity-overrides-box', 'excel-preview-tbody', 'spreadsheet-export-fields-grid', 'gsheet-import-has-headers', 'btn-gsheet-open-in-wizard', 'gsheet-export-fields-grid']) {
    assert.equal(indexHtml.includes(`id="${requiredId}"`), true, `Contrôle #${requiredId} requis dans index.html`);
  }
  for (const badgeCls of ['.spreadsheet-badge.is-ok', '.spreadsheet-badge.is-fk', '.spreadsheet-badge.is-warn', '.spreadsheet-badge.is-err', '.spreadsheet-default-rule-row', '.spreadsheet-export-col-item']) {
    assert.equal(css05.includes(badgeCls), true, `Sélecteur CSS ${badgeCls} requis dans 05-modals-forms-media.css`);
  }
  assert.doesNotMatch(css05.slice(css05.indexOf('.spreadsheet-badge')), /scale\s*\(/i, 'Aucun effet de zoom scale() sur les badges ou contrôles de l’assistant tableur');
  assert.doesNotMatch(spreadsheetUi, /\bwindow\.(?:alert|confirm|prompt|open)\s*\(/, 'Aucune API modale/popup native interdite dans printAndSpreadsheetUi.ts');
});

test('Prompt 5 — Lot 5 (Besoin 2.2) : éléments 100 % non développés à l’ouverture/rechargement, suppression du bouton Développer, bascule exclusive sur le titre, 2e ligne & boutons espacés au-dessus du contenu complet', async () => {
  const rootDir = process.cwd();
  const css03 = fs.readFileSync(path.join(rootDir, 'src/styles/03-list-and-hierarchy.css'), 'utf8');
  const css06 = fs.readFileSync(path.join(rootDir, 'src/styles/06-print-touch-responsive.css'), 'utf8');
  const surgicalSrc = fs.readFileSync(path.join(rootDir, 'src/ui/views/surgicalAndProgressiveView.ts'), 'utf8');
  const dailySrc = fs.readFileSync(path.join(rootDir, 'src/ui/views/listAndDailyViews.ts'), 'utf8');

  // 1. Suppression intégrale du bouton individuel « Développer » et préservation du chevron d'arborescence WBS
  for (const src of [surgicalSrc, dailySrc, css03, css06]) {
    assert.equal(src.includes('btn-toggle-expand'), false, 'Zéro bouton individuel Développer (.btn-toggle-expand*) résiduel');
  }
  assert.equal(surgicalSrc.includes('btn-subelement-collapse'), true, 'Le chevron hiérarchique WBS .btn-subelement-collapse doit rester intact');
  assert.equal(dailySrc.includes('btn-subelement-collapse'), true, 'Le chevron hiérarchique WBS en Vue Journée doit rester intact');

  // 2. Ergonomie tactile CSS : espacement généreux (gap 10px / 10px 12px mobile), flex-wrap: wrap, zéro troncature et zéro scale()
  assert.match(css03, /\.element-actions,\s*\.element-actions-row\s*\{[\s\S]*?flex-wrap:\s*wrap;[\s\S]*?gap:\s*10px;/);
  assert.match(css03, /@media\s*\(pointer:\s*coarse\),\s*\(max-width:\s*768px\)[\s\S]*?\.element-actions-row\s*\{[\s\S]*?gap:\s*10px\s+12px;/);
  assert.match(css03, /\.element-row-bottom,\s*\.element-second-line\s*\{[\s\S]*?flex-wrap:\s*wrap;/);
  assert.match(css03, /\.element-col-desc\s*\{[\s\S]*?-webkit-line-clamp:\s*unset;[\s\S]*?line-clamp:\s*unset;[\s\S]*?max-height:\s*none;/);
  assert.match(css03, /\.element-col-notes\s*\{[\s\S]*?-webkit-line-clamp:\s*unset;[\s\S]*?line-clamp:\s*unset;[\s\S]*?max-height:\s*none;/);
  assert.doesNotMatch(css03, /\bscale\s*\(/i, 'Zéro effet transform: scale() dans 03-list-and-hierarchy.css');

  // 3. Vérification fonctionnelle : état non développé par défaut, bascule au clic/clavier sur le titre, isolation et ordre DOM
  const Core = await import('../ui/core/appStateStore');
  const SP = await import('../ui/views/surgicalAndProgressiveView');
  const Views = await import('../ui/views/listAndDailyViews');
  const L = await import('../logic');

  const savedElements = [...Core.AppState.elements];
  const savedView = Core.AppState.activeView;
  const savedLastView = Core.AppState.lastRenderedViewKey;
  try {
    const refs = L.createDefaultReferenceTables();
    const elemParent: any = { id_element: 501, selection: false, titre_element: 'Livrable Lot 5', date_prevue: '2026-12-10', duree_prevue: 90, duree_reelle: 15, id_responsable: 1, priorite: 'Critique', prioriteId: 'prio_critique', statut: 'Active', statutId: 'stat_active', recursif: false, parentId: null, desc: 'Description intégrale sans coupure', notes: 'Notes détaillées multi-lignes' };
    const elemChild: any = { id_element: 502, selection: false, titre_element: 'Sous-élément Lot 5', date_prevue: '2026-12-10', duree_prevue: 30, duree_reelle: 0, id_responsable: 1, priorite: 'Normale', prioriteId: 'prio_normale', statut: 'Active', statutId: 'stat_active', recursif: false, parentId: 501 };
    Core.AppState.elements = [elemParent, elemChild];

    // Simule un état résiduel avant ouverture/rechargement d'une vue : doit revenir à 100 % non développé
    Core.setListCardExpanded(elemParent, true);
    Core.setDailyCardExpanded(elemParent, true);
    Core.AppState.activeView = 'list_succinct';
    Core.AppState.lastRenderedViewKey = null;
    Views.renderActiveView();
    assert.equal(Core.isListCardExpanded(elemParent), false, '100 % non développé à l’ouverture de la vue');
    assert.equal(Core.isDailyCardExpanded(elemParent), false, '100 % non développé en vue journalière à l’ouverture');

    const hIdx = L.defaultIncrementalProjectionCache.getHierarchyIndex(Core.AppState.elements, refs);
    const tree = L.buildNestedElementTree(Core.AppState.elements, Core.AppState.elements, refs, { hierarchyIndex: hIdx });
    const collapsedParentHtml = SP.buildListCardNodeHtml(tree[0], hIdx, '2026-12-05');
    assert.match(collapsedParentHtml, /class="element-title-dynamic[^"]*"[^>]*role="button"[^>]*tabindex="0"[^>]*aria-expanded="false"/);
    assert.equal(collapsedParentHtml.includes('element-check-complete'), false, 'Parent verrouillé par un sous-élément actif : case à cocher terminé non affichée');
    const idxParentDate = collapsedParentHtml.indexOf('element-col-date');
    const idxParentDrag = collapsedParentHtml.indexOf('drag-handle');
    const idxParentChevron = collapsedParentHtml.indexOf('btn-subelement-collapse');
    const idxParentTitle = collapsedParentHtml.indexOf('element-title-dynamic');
    assert.ok(idxParentDate > 0 && idxParentDrag > idxParentDate && idxParentChevron > idxParentDrag && idxParentTitle > idxParentChevron, 'Carnet de Route (parent) : date tout à gauche avant poignée et chevron');

    const collapsedChildHtml = SP.buildListCardNodeHtml(tree[0].children[0], hIdx, '2026-12-05');
    assert.equal(collapsedChildHtml.includes('element-check-complete'), true, 'Feuille active disponible : case à cocher terminé affichée');
    const idxColDate = collapsedChildHtml.indexOf('element-col-date');
    const idxDrag = collapsedChildHtml.indexOf('drag-handle');
    const idxCheckComplete = collapsedChildHtml.indexOf('element-check-complete');
    const idxTitleSpan = collapsedChildHtml.indexOf('element-title-dynamic');
    assert.ok(idxColDate > 0 && idxDrag > idxColDate && idxCheckComplete > idxDrag && idxTitleSpan > idxCheckComplete, 'Carnet de Route (feuille) : date tout à gauche avant poignée, case à cocher terminé et titre');
    assert.match(collapsedChildHtml, /<span class="element-col-date\s*" title="Date prévue">10\/12\/2026<\/span>/);
    assert.equal(collapsedParentHtml.includes('element-second-line'), false, 'Aucune 2e ligne hors état développé');
    assert.equal(collapsedParentHtml.includes('element-actions-row'), false, 'Boutons d’action masqués hors état développé');
    assert.equal(collapsedParentHtml.includes('element-extended-row'), false, 'Contenu détaillé masqué hors état développé');

    const virtNode: any = { element: { ...elemChild, id_element: -502, parent_element_id: 502, isVirtualRecurrence: true }, children: [], depth: 0, totalSubElementCount: 0, activeSubElementCount: 0 };
    assert.equal(SP.buildListCardNodeHtml(virtNode, hIdx, '2026-12-05').includes('element-check-complete'), false, 'Occurrence virtuelle : case à cocher terminé non affichée');

    // Vérifie le marquage rouge .overdue sur la ligne de titre lorsqu'une échéance est dépassée
    const overdueCollapsedHtml = SP.buildListCardNodeHtml(tree[0], hIdx, '2026-12-20');
    assert.match(overdueCollapsedHtml, /<span class="element-col-date overdue" title="Date prévue">10\/12\/2026<\/span>/);

    // Bascule à l'état développé : boutons d'action (.trash-icon-svg) tout en haut JUSTE AU-DESSUS de la ligne du titre + date, puis statut/métadonnées (sans doublon de date), puis contenu complet
    Core.setListCardExpanded(elemParent, true);
    const expandedHtml = SP.buildListCardNodeHtml(tree[0], hIdx, '2026-12-05');
    assert.match(expandedHtml, /aria-expanded="true"/);
    const idxActions = expandedHtml.indexOf('element-actions-row');
    const idxTitle = expandedHtml.indexOf('element-row-top');
    const idxExpDate = expandedHtml.indexOf('element-col-date');
    const idxExpTitleSpan = expandedHtml.indexOf('element-title-dynamic');
    const idxSecondLine = expandedHtml.indexOf('element-second-line');
    const idxContent = expandedHtml.indexOf('element-extended-row');
    assert.ok(idxActions > 0 && idxTitle > idxActions && idxExpDate > idxTitle && idxExpTitleSpan > idxExpDate && idxSecondLine > idxExpTitleSpan && idxContent > idxSecondLine, 'Ordre strict : boutons d’action -> ligne titre (avec date tout à gauche) -> statut/métadonnées -> contenu principal');
    assert.equal((expandedHtml.match(/class="element-col-date/g) || []).length, 1, 'La date ne doit pas être dupliquée sur la 2e ligne du Carnet de Route');
    assert.equal(expandedHtml.includes('<strong>Statut :</strong>'), true);
    assert.equal(expandedHtml.includes('trash-icon-svg'), true);
    assert.equal(expandedHtml.includes('🗑️'), false);
    assert.equal(expandedHtml.includes('Description intégrale sans coupure'), true);
    assert.equal(expandedHtml.includes('Notes détaillées multi-lignes'), true);

    // Changement de vue -> réinitialise l'état développé à non développé
    Core.AppState.activeView = 'cal_daily';
    Views.renderActiveView();
    assert.equal(Core.isListCardExpanded(elemParent), false, 'Le changement de vue réinitialise les cartes à l’état non développé');
  } finally {
    Core.resetAllListAndDailyExpandedCards();
    Core.AppState.elements = savedElements;
    Core.AppState.activeView = savedView;
    Core.AppState.lastRenderedViewKey = savedLastView;
  }
});

test('Lot E.2.1 — Thème officiel « Léger » (CSS, HTML, UI Core et contraste)', async () => {
  const rootDir = process.cwd();
  const css01 = fs.readFileSync(path.resolve(rootDir, 'src/styles/01-themes-and-base.css'), 'utf8');
  const html = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const storageModalSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/modals/storageVaultAndConflictModals.ts'), 'utf8');

  assert.match(
    css01,
    /\[data-theme="leger"\][\s\S]*?color-scheme:\s*light;[\s\S]*?--color-primary:\s*#1d4ed8;[\s\S]*?--color-bg:\s*#dfe5ee;[\s\S]*?--color-surface:\s*#edf1f7;[\s\S]*?--color-text:\s*#0f172a;[\s\S]*?--color-text-muted:\s*#334155;[\s\S]*?--badge-nouveau-text:\s*#78350f;[\s\S]*?--active-icon-border:\s*#ea580c;[\s\S]*?--trash-icon-color:\s*#dc2626;[\s\S]*?--color-recurrence-text:\s*#0e7490;/,
    'La palette [data-theme="leger"] doit définir color-scheme: light, #dfe5ee, #edf1f7, les textes assombris (#0f172a, #334155, #78350f, #0e7490), #ea580c et #dc2626'
  );
  assert.equal(html.includes('data-theme-name="leger"') && html.includes('<option value="leger">'), true, 'Le thème Léger doit être sélectionnable dans #modal-theme et #param-form-theme');
  assert.equal(storageModalSrc.includes("theme === 'clair' || AppState.parametres?.theme === 'leger'"), true, 'Le contraste foncé des alertes de stockage doit couvrir le thème Léger');

  const Logic = await import('../logic');
  const Core = await import('../ui/core/appStateStore');
  const ThemeUi = await import('../ui/core/themeAndTypographyUi');
  const prevTheme = Core.AppState.parametres.theme;
  try {
    Core.AppState.parametres.theme = 'leger';
    assert.equal(ThemeUi.normalizeAppThemeLocal('léger'), 'leger');
    assert.equal(ThemeUi.isDarkThemeActive(), false);
    assert.equal(ThemeUi.isLegerThemeActive(), true);
    assert.equal(ThemeUi.syncDocumentColorSchemeFromTheme('leger'), 'light');

    // Les teintes claires / jaunes / cyan doivent être suffisamment assombries pour WCAG AA sur #edf1f7 et #d3dbe7
    for (const brightHex of ['#ffffff', '#fef08a', '#eab308', '#f59e0b', '#06b6d4', '#10b981']) {
      const adapted = Logic.ensureReadableElementTextColor(brightHex, false, 'leaf');
      const lum = ThemeUi.computeCssColorRelativeLuminance(adapted);
      assert.ok(lum !== null && lum <= 0.145, `Couleur ${brightHex} insuffisamment assombrie : ${adapted} (L=${lum})`);
    }
    assert.equal(ThemeUi.adaptElementColorForActiveTheme('#06b6d4', false, 'leaf'), '#0e7490');
    assert.equal(ThemeUi.adaptElementColorForActiveTheme('#888888', false, 'leaf'), '#475569');
    assert.equal(ThemeUi.adaptElementColorForActiveTheme('#b45309', false, 'leaf'), '#78350f');
  } finally {
    Core.AppState.parametres.theme = prevTheme;
  }
});

test('Invisibilité permanente de toutes les poignées de déplacement des éléments et objets', () => {
  const rootDir = process.cwd();
  const css03 = fs.readFileSync(path.resolve(rootDir, 'src/styles/03-list-and-hierarchy.css'), 'utf8');
  const css05 = fs.readFileSync(path.resolve(rootDir, 'src/styles/05-modals-forms-media.css'), 'utf8');

  assert.match(
    css03,
    /\.drag-handle,\s*\.cal-drag-handle,\s*\.element-drag-handle\s*\{[\s\S]*?display:\s*none\s*!important;/,
    'Les poignées de déplacement des éléments (.drag-handle, .cal-drag-handle, .element-drag-handle) doivent être invisibles (display: none !important)'
  );
  assert.match(
    css05,
    /\.param-ref-drag-handle\s*\{[\s\S]*?display:\s*none\s*!important;/,
    'Les poignées de déplacement des objets/références (.param-ref-drag-handle) doivent être invisibles (display: none !important)'
  );
});

test('Prompt 11 — Audit UI/DOM complet « Zéro Trace & Option B multi-modules » : zéro DOM statique, mount/unmount physique (#modal-etats & champs éditeur/lot), filtres réactifs et impressions/tableurs', async () => {
  const rootDir = process.cwd();
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const bootstrapSrc = fs.readFileSync(path.join(rootDir, 'src/ui/bootstrapApp.ts'), 'utf8');
  const modalMgrSrc = fs.readFileSync(path.join(rootDir, 'src/ui/modals/modalManager.ts'), 'utf8');
  const modulesModalSrc = fs.readFileSync(path.join(rootDir, 'src/ui/modals/modulesSelectionModal.ts'), 'utf8');
  const etatsModalSrc = fs.readFileSync(path.join(rootDir, 'src/ui/modals/etatsManagerModal.ts'), 'utf8');
  const printUiSrc = fs.readFileSync(path.join(rootDir, 'src/ui/core/printAndSpreadsheetUi.ts'), 'utf8');

  // 1. Zéro Trace dans index.html : aucune modale #modal-etats ni aucun groupe État statique (même hidden)
  assert.equal(indexHtml.includes('data-menu-item-id="menu-modules"'), true);
  assert.equal(indexHtml.includes('id="modal-modules-selection"'), true);
  assert.equal(indexHtml.includes('id="modal-etats"'), false, 'Zéro modale #modal-etats statique dans index.html');
  assert.equal(indexHtml.includes('id="element-form-etat-group"'), false, 'Zéro champ #element-form-etat-group statique dans index.html');
  assert.equal(indexHtml.includes('id="bulk-edit-etat-group"'), false, 'Zéro champ #bulk-edit-etat-group statique dans index.html');

  const modModalBlockMatch = indexHtml.match(/id="modal-modules-selection"[\s\S]*?id="toast-container"/);
  assert.ok(modModalBlockMatch);
  assert.match(modModalBlockMatch[0], /class="modal-close-btn"\s+data-close-modal="modal-modules-selection"/);
  assert.doesNotMatch(modModalBlockMatch[0], /\bdisabled\b|is-untested-option-locked|pointer-events:\s*none/i);

  for (const [label, src] of [['index.html', indexHtml], ['modulesSelectionModal.ts', modulesModalSrc], ['etatsManagerModal.ts', etatsModalSrc], ['bootstrapApp.ts', bootstrapSrc], ['printAndSpreadsheetUi.ts', printUiSrc]] as const) {
    assert.equal(src.includes('🗑️'), false, `Zéro emoji 🗑️ dans ${label}`);
  }
  assert.doesNotMatch(modulesModalSrc, /\bdisabled\b|is-untested-option-locked|pointer-events:\s*none|Bientôt disponible/i);
  assert.equal(bootstrapSrc.includes('bindModulesSelectionModalEvents'), true);
  assert.equal(bootstrapSrc.includes('bindEtatsManagerModalEvents'), true);
  assert.match(bootstrapSrc, /registerAllModalCallbacks[\s\S]*?openModulesSelectionModal[\s\S]*?openEtatsManagerModal[\s\S]*?unmountEtatsManagerModal/);
  assert.equal(etatsModalSrc.includes('mountEtatsManagerModalDom') && etatsModalSrc.includes('unmountEtatsManagerModal'), true);
  assert.match(modalMgrSrc, /target\?\.closest\?\.<HTMLElement>\('\[data-close-modal\]'\)/);
  assert.doesNotMatch(printUiSrc, /\|\|\s*['"]Active['"]/);

  const Core = await import('../ui/core/appStateStore');
  const SP = await import('../ui/views/surgicalAndProgressiveView');
  const Print = await import('../ui/core/printAndSpreadsheetUi');
  const Settings = await import('../ui/modals/settingsAndRefTablesModal');
  const EtatsModal = await import('../ui/modals/etatsManagerModal');
  const L = await import('../logic');

  const prevDoc = (globalThis as { document?: unknown }).document;
  const prevWin = (globalThis as { window?: unknown }).window;
  const savedElements = [...Core.AppState.elements];
  const savedParams = { ...Core.AppState.parametres };
  const savedRefs = L.cloneReferenceTables(Core.AppState.refTables);
  const savedView = Core.AppState.activeView;
  const savedCalDate = new Date(Core.AppState.calDate.getTime());

  try {
    const paramContainer = { innerHTML: '', children: [] as unknown[], querySelectorAll: () => [], querySelector: () => null };
    (globalThis as { document?: unknown }).document = {
      getElementById: (id: string) => (id === 'param-ref-tables-manager' ? paramContainer : null),
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener: () => {},
    };
    (globalThis as { window?: unknown }).window = { addEventListener: () => {} };
    Core.AppState.parametres = { ...savedParams, enabled_modules: [] };
    Core.AppState.refTables = L.createDefaultReferenceTables();
    Core.AppState.elements = [{ id_element: 901, selection: false, titre_element: 'Livraison Audit Prompt 11', date_prevue: '2026-12-12', duree_prevue: 45, duree_reelle: 10, id_responsable: 1, priorite: 'Normale', prioriteId: 'prio_normale', statut: 'Activé', statutId: 'stat_active', recursif: false, parentId: null }];

    // A) Module activé + élément doté d'un état : .badge-element-etat juste à gauche de .badge-element-status & impressions/tableurs
    const etatsList = Core.activateEtatsModuleLocal('standard', 'replace');
    assert.ok(etatsList.length > 0);
    const chosenEtat = etatsList[0];
    Core.AppState.elements[0] = { ...Core.AppState.elements[0], etatId: chosenEtat.id, etat: chosenEtat.nom };
    Core.setListCardExpanded(Core.AppState.elements[0], true);

    const hIdxActive = L.defaultIncrementalProjectionCache.getHierarchyIndex(Core.AppState.elements, Core.AppState.refTables);
    const treeActive = L.buildNestedElementTree(Core.AppState.elements, Core.AppState.elements, Core.AppState.refTables, { hierarchyIndex: hIdxActive });
    const activeCardHtml = SP.buildListCardNodeHtml(treeActive[0], hIdxActive, '2026-12-12');
    assert.match(activeCardHtml, /<span class="badge-element-etat"[^>]*>[\s\S]*?<\/span>\s*<span class="badge-element-status">/);
    assert.equal(activeCardHtml.includes(chosenEtat.nom), true);

    const activeFicheHtml = Print.generateElementFicheInnerHtml(Core.AppState.elements[0], '2026-12-12');
    assert.match(activeFicheHtml, /class="badge-element-etat"[^>]*><strong>État :<\/strong>[^<]+<\/span>\s*&nbsp;\|&nbsp;\s*<strong>Statut :<\/strong>\s*Activé/);

    Core.AppState.activeView = 'list_succinct';
    assert.match(Print.generatePrintDocumentHtml(), new RegExp(`class="badge-element-etat"[^>]*>${chosenEtat.nom}<\\/span>Activé`));
    Core.AppState.activeView = 'cal_daily';
    Core.AppState.calDate = new Date(2026, 11, 12);
    assert.match(Print.generatePrintDocumentHtml(), new RegExp(`class="badge-element-etat"[^>]*>${chosenEtat.nom}<\\/span>Activé`));

    Settings.renderParamRefTablesManager();
    assert.equal(paramContainer.innerHTML.includes('id="btn-param-open-etats"'), true);

    // A2) Montage & démontage dynamique réel (#modal-etats, #element-form-etat-group, #bulk-edit-etat-group, #modal-filter-select)
    const nodesById = new Map<string, any>();
    const makeDomNode = (tag: string, initialId = ''): any => {
      const children: any[] = [];
      const attrs = new Map<string, string>();
      const classes = new Set<string>();
      const node: any = {
        tagName: tag.toUpperCase(),
        id: initialId,
        className: '',
        htmlFor: '',
        textContent: '',
        value: '',
        _innerHTML: '',
        parentElement: null as any,
        dataset: {} as Record<string, string>,
        style: {} as Record<string, string>,
        children,
        options: [] as Array<{ value: string }>,
        get nextSibling() {
          if (!node.parentElement) return null;
          const idx = node.parentElement.children.indexOf(node);
          return idx >= 0 ? node.parentElement.children[idx + 1] || null : null;
        },
        get innerHTML() {
          return node._innerHTML;
        },
        set innerHTML(val: string) {
          node._innerHTML = String(val);
          const optRe = /<option\s+value="([^"]*)"/g;
          const nextOpts: Array<{ value: string }> = [];
          let m: RegExpExecArray | null;
          while ((m = optRe.exec(node._innerHTML)) !== null) nextOpts.push({ value: m[1] });
          node.options = nextOpts;
        },
        appendChild(child: any) {
          child.parentElement = node;
          children.push(child);
          if (child.id) nodesById.set(child.id, child);
          return child;
        },
        insertBefore(newChild: any, refChild: any) {
          newChild.parentElement = node;
          const idx = refChild ? children.indexOf(refChild) : -1;
          if (idx >= 0) children.splice(idx, 0, newChild);
          else children.push(newChild);
          if (newChild.id) nodesById.set(newChild.id, newChild);
          return newChild;
        },
        remove() {
          if (node.parentElement) {
            const idx = node.parentElement.children.indexOf(node);
            if (idx >= 0) node.parentElement.children.splice(idx, 1);
            node.parentElement = null;
          }
          if (node.id && nodesById.get(node.id) === node) nodesById.delete(node.id);
          for (const c of children) {
            if (c.id && nodesById.get(c.id) === c) nodesById.delete(c.id);
          }
        },
        setAttribute(k: string, v: string) {
          attrs.set(k, String(v));
          if (k === 'id') {
            node.id = String(v);
            nodesById.set(node.id, node);
          }
        },
        getAttribute(k: string) {
          return attrs.get(k) ?? null;
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: () => {},
        classList: {
          add: (...xs: string[]) => xs.forEach((x) => classes.add(x)),
          remove: (...xs: string[]) => xs.forEach((x) => classes.delete(x)),
          contains: (x: string) => classes.has(x),
          toggle: (x: string, force?: boolean) => {
            const add = force === undefined ? !classes.has(x) : Boolean(force);
            if (add) classes.add(x);
            else classes.delete(x);
            return add;
          },
        },
      };
      if (initialId) nodesById.set(initialId, node);
      return node;
    };

    const mockBody = makeDomNode('body', 'mock-body');
    const toastNode = makeDomNode('div', 'toast-container');
    mockBody.appendChild(toastNode);
    const formEl = makeDomNode('form', 'form-element');
    const statGrp = makeDomNode('div', 'mock-stat-grp');
    const statSel = makeDomNode('select', 'element-form-statut');
    statGrp.appendChild(statSel);
    formEl.appendChild(statGrp);
    mockBody.appendChild(formEl);

    const bulkForm = makeDomNode('form', 'form-bulk-edit');
    const bulkStatGrp = makeDomNode('div', 'mock-bulk-stat-grp');
    const bulkStatSel = makeDomNode('select', 'bulk-edit-statut');
    bulkStatGrp.appendChild(bulkStatSel);
    bulkForm.appendChild(bulkStatGrp);
    mockBody.appendChild(bulkForm);

    const modalFilterSel = makeDomNode('select', 'modal-filter-select');
    mockBody.appendChild(modalFilterSel);

    (globalThis as { document?: unknown }).document = {
      body: mockBody,
      createElement: (tag: string) => makeDomNode(tag),
      getElementById: (id: string) => {
        if (id === 'param-ref-tables-manager') return paramContainer;
        return nodesById.get(id) || null;
      },
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener: () => {},
    };

    const EditorModal = await import('../ui/modals/elementEditorAndMediaModal');
    const HeaderCtrl = await import('../ui/views/headerController');

    const mountedModal = EtatsModal.mountEtatsManagerModalDom();
    assert.ok(mountedModal);
    const etatsBodyEl = makeDomNode('div', 'etats-manager-body');
    mountedModal.appendChild(etatsBodyEl);
    EtatsModal.renderEtatsManagerModal();
    assert.equal(etatsBodyEl.innerHTML.length > 0, true);

    EditorModal.refreshDynamicRefControls();
    assert.ok(nodesById.get('element-form-etat-group'), '#element-form-etat-group doit être monté quand actif');
    assert.ok(nodesById.get('bulk-edit-etat-group'), '#bulk-edit-etat-group doit être monté quand actif');
    assert.equal(modalFilterSel.innerHTML.includes('Tous les états personnalisés'), true);
    assert.equal(HeaderCtrl.buildMultiCriteriaGroupsLocal().some((g: { key?: string }) => g.key === 'etats'), true);

    // B) Option B multi-modules & Désactivation : purge ciblée + retrait physique (.remove()) sans aucune trace DOM
    Core.AppState.parametres.enabled_modules = ['etats_personnalises', 'autre_module_optionnel'];
    const optBPurged = L.purgeModuleData('etats_personnalises', Core.AppState.refTables, Core.AppState.elements, Core.AppState.parametres);
    assert.deepEqual(optBPurged.parametres.enabled_modules, ['autre_module_optionnel'], 'Option B doit préserver tout autre module actif');

    Core.AppState.multiCriteriaFilter = L.createEmptyMultiCriteriaFilter({ parametres: Core.AppState.parametres });
    Core.AppState.multiCriteriaFilter.etats = ['etat_1'];
    Core.AppState.currentFilter = 'etatId:etat_1';
    Core.deactivateAndPurgeEtatsModuleLocal();
    EtatsModal.unmountEtatsManagerModal();
    EditorModal.refreshDynamicRefControls();

    assert.equal('etats' in (Core.AppState.multiCriteriaFilter || {}), false, 'Aucune clé multiCriteriaFilter.etats résiduelle après désactivation');
    assert.equal('filter_etats' in (Core.AppState.multiCriteriaFilter || {}), false, 'Aucune clé filter_etats résiduelle après désactivation');
    assert.equal(Core.AppState.currentFilter, 'toutes', 'Le filtre simple état doit être remis à toutes');
    assert.equal('etats' in Core.AppState.refTables, false, 'Aucune clé refTables.etats résiduelle');
    assert.equal('etats_template_id' in Core.AppState.parametres, false, 'Aucune clé etats_template_id résiduelle');

    assert.equal(nodesById.get('modal-etats'), undefined, '#modal-etats doit être physiquement retiré du DOM');
    assert.equal(etatsBodyEl.innerHTML, '', '#etats-manager-body doit être vidé');
    assert.equal(nodesById.get('element-form-etat-group'), undefined, '#element-form-etat-group doit être physiquement retiré du DOM');
    assert.equal(nodesById.get('bulk-edit-etat-group'), undefined, '#bulk-edit-etat-group doit être physiquement retiré du DOM');
    assert.equal(modalFilterSel.innerHTML.includes('etatId:'), false);
    assert.equal(HeaderCtrl.buildMultiCriteriaGroupsLocal().some((g: { key?: string }) => g.key === 'etats'), false);

    Core.setListCardExpanded(Core.AppState.elements[0], true);
    const hIdxOff = L.defaultIncrementalProjectionCache.getHierarchyIndex(Core.AppState.elements, Core.AppState.refTables);
    const treeOff = L.buildNestedElementTree(Core.AppState.elements, Core.AppState.elements, Core.AppState.refTables, { hierarchyIndex: hIdxOff });
    const offCardHtml = SP.buildListCardNodeHtml(treeOff[0], hIdxOff, '2026-12-12');
    assert.equal(offCardHtml.includes('badge-element-etat'), false);
    assert.equal(offCardHtml.includes('badge-element-status'), true);

    const offFicheHtml = Print.generateElementFicheInnerHtml(Core.AppState.elements[0], '2026-12-12');
    assert.equal(offFicheHtml.includes('badge-element-etat'), false);
    assert.equal(offFicheHtml.includes('<strong>Statut :</strong> Activé'), true);

    Core.AppState.activeView = 'list_succinct';
    assert.equal(Print.generatePrintDocumentHtml().includes('badge-element-etat'), false);

    Settings.renderParamRefTablesManager();
    assert.equal(paramContainer.innerHTML.includes('btn-param-open-etats'), false);
    assert.equal(paramContainer.innerHTML.includes('btn-param-open-modules'), true);
  } finally {
    Core.resetAllListAndDailyExpandedCards();
    Core.AppState.elements = savedElements;
    Core.AppState.parametres = savedParams;
    Core.AppState.refTables = savedRefs;
    Core.AppState.activeView = savedView;
    Core.AppState.calDate = savedCalDate;
    if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = prevDoc;
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('Zéro Trace CSV dossier local — handleLocalPull d’un Carnet sans états démonte #modal-etats, purge refTables/filtres et resynchronise le DOM', async () => {
  const Core = await import('../ui/core/appStateStore');
  const SyncUi = await import('../ui/core/persistenceAndSyncUi');
  const L = await import('../logic');
  const prevWin = (globalThis as { window?: unknown }).window;

  const savedParams = { ...Core.AppState.parametres };
  const savedRefs = L.cloneReferenceTables(Core.AppState.refTables);
  const savedElements = [...Core.AppState.elements];
  const savedFilter = Core.AppState.currentFilter;
  const savedMulti = Core.AppState.multiCriteriaFilter;

  const calls: string[] = [];
  let confirmAction: (() => Promise<void>) | null = null;

  try {
    Core.registerUiCoreCallbacks({
      openConfirmDeleteModal: (_msg: string, onConfirm: () => Promise<void> | void) => {
        confirmAction = async () => {
          await onConfirm();
        };
      },
      unmountEtatsManagerModal: () => calls.push('unmountEtatsManagerModal'),
      syncModuleVisibilityInDom: () => calls.push('syncModuleVisibilityInDom'),
      refreshDynamicRefControls: () => calls.push('refreshDynamicRefControls'),
      refreshMultiCriteriaFilterUI: () => calls.push('refreshMultiCriteriaFilterUI'),
      updateHeaderUI: () => calls.push('updateHeaderUI'),
      renderPersonnesTable: () => calls.push('renderPersonnesTable'),
      renderAgendasList: () => calls.push('renderAgendasList'),
      renderActiveView: () => calls.push('renderActiveView'),
      closeModal: () => calls.push('closeModal'),
    });

    Core.AppState.parametres = {
      ...buildTestParametres('Audit Local Pull'),
      enabled_modules: ['etats_personnalises'],
      etats_template_id: 'standard',
    };
    Core.AppState.refTables = {
      ...createDefaultReferenceTables(),
      etats: [{ id: 'etat_x', nom: 'En cours', couleur: '#0ea5e9', ordre: 1 }],
    };
    Core.AppState.elements = [
      {
        id_element: 1,
        selection: false,
        titre_element: 'Ancien avec état',
        date_prevue: '2026-12-12',
        prioriteId: 'prio_normale',
        priorite: 'Normale',
        statutId: 'stat_active',
        statut: 'Activé',
        etatId: 'etat_x',
        etat: 'En cours',
        recursif: false,
        duree_prevue: 0,
        duree_reelle: 0,
        id_responsable: 1,
      },
    ];
    Core.AppState.currentFilter = 'etatId:etat_x';
    Core.AppState.multiCriteriaFilter = {
      ...L.createEmptyMultiCriteriaFilter({ parametres: Core.AppState.parametres }),
      etats: ['etat_x'],
    };

    (globalThis as { window?: unknown }).window = {
      ZipLocalSync: {
        inspectLocalDirectoryAgenda: async () => ({
          directoryName: 'MonDossierCSV',
          filesFound: ['audit_parametres.csv', 'audit_elements.csv'],
          parametresRows: [{ liste_nom: 'Audit Local Pull', enabled_modules: '[]' }],
          elementsRows: [{ id_element: '2', titre_element: 'Propre CSV', date_prevue: '2026-12-13' }],
          personnesRows: [],
          prioritesRows: [],
          statutsRows: [],
          categoriesRows: [],
          etatsRows: [],
          refTables: createDefaultReferenceTables(),
        }),
        normalizeIncomingElements: ZipLocalSync.normalizeIncomingElements,
        normalizeIncomingParametres: ZipLocalSync.normalizeIncomingParametres,
        normalizeIncomingPersonnes: ZipLocalSync.normalizeIncomingPersonnes,
      },
    };

    await SyncUi.handleLocalPull();
    assert.ok(confirmAction, 'La confirmation de rechargement local doit être proposée');
    await (confirmAction as () => Promise<void>)();

    assert.deepEqual(Core.AppState.parametres.enabled_modules, []);
    assert.equal('etats_template_id' in Core.AppState.parametres, false);
    assert.equal('etats' in Core.AppState.refTables, false);
    assert.equal(Core.AppState.elements.length, 1);
    assert.equal('etat' in Core.AppState.elements[0], false);
    assert.equal('etatId' in Core.AppState.elements[0], false);
    assert.equal('etats' in (Core.AppState.multiCriteriaFilter || {}), false);
    assert.equal(Core.AppState.currentFilter, 'toutes');
    assert.equal(calls.includes('unmountEtatsManagerModal'), true);
    assert.equal(calls.includes('syncModuleVisibilityInDom'), true);
    assert.equal(calls.includes('refreshDynamicRefControls'), true);
    assert.equal(calls.includes('refreshMultiCriteriaFilterUI'), true);
  } finally {
    Core.AppState.parametres = savedParams;
    Core.AppState.refTables = savedRefs;
    Core.AppState.elements = savedElements;
    Core.AppState.currentFilter = savedFilter;
    Core.AppState.multiCriteriaFilter = savedMulti;
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

