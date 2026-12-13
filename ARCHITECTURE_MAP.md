# Carte d'Architecture — Mes Agendas Autonomes

> **RÈGLE IMPÉRATIVE PRÉALABLE :** Avant toute analyse, planification, génération de prompts (`Nouveaux_Prompts.md`) ou modification de fichier, **tu dois obligatoirement ouvrir et lire le contenu intégral de `/REGLES_PROJET.md`** (`view_file`), qui consigne les règles système personnalisées permanentes du projet et les conditions strictes de lecture seule du Mode Génération de Prompts — **ainsi que `/regles-evolutions/REGLES_EVOLUTIONS.md` et `/regles-evolutions/REGLES_CONCEPTION_DEV.md` dès que le Mode d'évolution du projet est actif**, et **`/regles-evolutions/REGLES_UI.md` pour toute modification d'ergonomie, thèmes, modales ou styles**.

Ce guide synthétique indique **quel fichier ouvrir immédiatement** selon le besoin fonctionnel, sans parcourir tout le projet.

## 1. Vue d'ensemble des couches (Graphe orienté sans cycle — DAG)

`src/domain/` ➔ `src/storage/` ➔ `src/ui/core/` ➔ `src/ui/views/` ➔ `src/ui/modals/` ➔ `src/ui/bootstrapApp.ts` ➔ `src/appEntry.ts`

- **`index.html`** : Structure HTML déclarative (en-tête 5 lignes, 5 vues, modales) et amorçage de `bootAgendaApp()`.
- **`src/appEntry.ts`** : Point d'entrée unique agrégeant les feuilles CSS, les ponts autonomes et les modules UI.
- **`vite.config.ts`** : Compilation web et PWA autonome hors-ligne (`base: './'`, `dist/` et `dist_pret_a_heberger/` avec estampillage `sw.js`, zéro fichier `.html` monolithique).
- **`.github/workflows/deploy.yml` & `.gitignore`** : Build/déploiement GitHub Pages (`./dist`, `--legacy-peer-deps`) et exclusions strictes (`dist*`, `*.pdf`, `public/icones_catalogue/`, `public/assets/`, `.aistudio/`, clés).
- **`scripts/syncVersion.ts`** : Synchronisation automatique (`npm run bump-version`) et vérification (`npm run check-version`) de `APP_VERSION`.

## 2. Table d'orientation rapide par fonctionnalité *(⚠ = module > 1 500 lignes : lire par `grep` + plage de lignes)*

| Fonctionnalité / Besoin métier | Fichier(s) cible(s) à ouvrir |
| :--- | :--- |
| **Identité, version `APP_VERSION`, dates ISO/FR, jours ouvrés, moteur hiérarchique de périodicité & cache incrémental** | `src/domain/datesAndIdentity.ts`, `src/domain/recurrenceMath.ts`, `src/domain/recurrenceEngine.ts`, `src/domain/incrementalViewCache.ts` |
| **Modèles TypeScript, tables de référence (Priorités, Statuts, Catégories), CSV, migration schéma, transfert inter-agendas** | `src/domain/referenceTablesAndSchema.ts` |
| **Modules archétypaux (`etats_personnalises`), 7 statuts système verrouillés & 5 modèles d'États libres** | `src/domain/modulesAndStates.ts` |
| **Arborescence WBS illimitée (`parentId`), compteurs feuilles, ordres manuels `intra_day_order_map`, arbitrage sélection/DnD** | `src/domain/hierarchyAndSelection.ts` *(⚠)* |
| **Filtres multicritères, recherche Regex contextuelle exclusive, doublons, tri personnalisé & fusion 3-voies** | `src/domain/filtersSearchAndSort.ts` *(⚠)* |
| **Disposition de l'en-tête 5 lignes, thèmes (dont Léger), tailles par groupes, hauteur de cadre, polices système (`REGLES_UI.md`)** | `src/domain/uiLayoutAndTypography.ts`, `/regles-evolutions/REGLES_UI.md` |
| **Façade publique rétrocompatible du domaine métier (`window.AgendaLogic`)** | `src/logic.ts` |
| **Adaptateurs de stockage (Dossier local FSA + `FileSystemObserver`, PHP, WebDAV, Google Drive / OneDrive OAuth2, Worker & veille)** | `src/storage/connection/`, `googleDriveAccountSession.ts`, `oneDriveAccountSession.ts`, `googleWorkspaceAuth.ts`, `computeWorkerPool.ts`, `powerGovernor.ts`, `src/storageModeController.ts` |
| **Coffre-fort chiffré (PBKDF2 / AES-GCM hors fil d'affichage), modes `none` / `quick` / `pin`, portabilité `.key.json`** | `src/storage/vault/` |
| **Écritures atomiques `.tmp`/`.bak`, `SHA-256`, médias, `.ops.json`, Cloud REST (`createUploadSession`), WAL & conflits** | `src/storage/ioAndSync/storageSyncEngine.ts` *(⚠)*, `localAdapters.ts` *(⚠)*, `cloudRestAdapter.ts`, `cloudAccountSessionBridge.ts`, `mediaAndFastOpsLog.ts`, `tabLockAndWal.ts`, `src/offlineStorage.ts` *(⚠)* |
| **Façade publique rétrocompatible du moteur de stockage** | `src/storageEngine.ts`, `src/standaloneBridge.ts` |
| **Moteur ZIP natif (`DeflateRaw`), sauvegardes `/backups/`, connecteur Excel (`.xlsx`) et Google Sheets** | `src/autonomousEngines.ts`, `src/zipLocalSync.ts`, `src/excelSync.ts`, `src/googleSheetsSync.ts` |
| **Génération du Mode d'emploi HTML 100 % autonome hors-ligne (`docs/mode-d-emploi.html`)** | `src/userManualHtml.ts` |
| **État réactif central `AppState`, icônes vectorielles Clay 3D Satiné (`1B`–`72B`), configurateur de récurrence UI, callbacks, toasts** | `src/ui/core/appStateStore.ts`, `src/ui/core/clay3dIcons.ts`, `src/ui/core/recurrenceBuilderUi.ts` |
| **Persistance locale, mode avion PWA (`sw.js`), indicateurs d'en-tête & installation hors-ligne, brouillons, révision** | `src/ui/core/persistenceAndSyncUi.ts`, `src/pwaManager.ts`, `public/sw.js`, `src/ui/core/formDraftPersistenceUi.ts`, `src/activityTracker.ts`, `src/revisionMonitor.ts` |
| **Application DOM des thèmes, couleurs, contrastes, tailles par groupes et polices locales (`REGLES_UI.md`)** | `src/ui/core/themeAndTypographyUi.ts`, `/regles-evolutions/REGLES_UI.md` |
| **Orchestration UI des imports/exports ZIP unitaires & par lot** | `src/ui/core/backupImportExportUi.ts` |
| **Aperçu d'impression A4, export HTML 100 % autonome et modales d'import/mappage Excel & Google Sheets** | `src/ui/core/printAndSpreadsheetUi.ts` *(⚠)* |
| **En-tête 5 lignes repliables, glisser-déposer inter-lignes, menus déroulants multicritères, compteurs d'en-tête** | `src/ui/views/headerController.ts` |
| **Feuille de route (Liste WBS), rendu progressif/chirurgical, Vue de la Journée, glisser-déposer hiérarchique & sélection** | `src/ui/views/listAndDailyViews.ts` *(⚠)*, `src/ui/views/surgicalAndProgressiveView.ts` |
| **Vues Calendriers (Semaine, Mois, Année) et navigation temporelle** | `src/ui/views/calendarViews.ts` |
| **Zooms calendriers (pincement tactile / molette), infobulles tactiles et gestion du clavier virtuel** | `src/ui/views/calendarZoomAndTouchTooltips.ts` |
| **Ouverture/fermeture des modales, pile `Échap`, confirmation et croix systématique `×` (`REGLES_UI.md §3`)** | `src/ui/modals/modalManager.ts`, `/regles-evolutions/REGLES_UI.md` |
| **Modale dédiée des tailles d'affichage par groupes (menu, boutons/badges des éléments, cases, pliage/dépliage)** | `src/ui/modals/displaySizesModal.ts` |
| **Gestionnaire multi-agendas, création/renommage, transfert inter-agendas, dossier local & quitter/sauvegarder** | `src/ui/modals/agendasManagerModal.ts` |
| **Modale Stockage, Hébergement & Sécurité, déverrouillage PIN et arbitrage des conflits multi-appareils** | `src/ui/modals/storageVaultAndConflictModals.ts` *(⚠)* |
| **Éditeur d'élément, sélecteur d'élément parent en arbre, médias/caméra/visionneuse, dictée vocale & édition en lot** | `src/ui/modals/elementEditorAndMediaModal.ts` *(⚠)* |
| **Paramètres de l'agenda, éditeur des 3 tables de référence (Priorités, Statuts, Catégories), annuaire des acteurs & tri personnalisé** | `src/ui/modals/settingsAndRefTablesModal.ts` *(⚠)* |
| **Sélection de modules par agenda (`#modal-modules-selection`) & Gestionnaire des États personnalisés (`#modal-etats`)** | `src/ui/modals/modulesSelectionModal.ts`, `src/ui/modals/etatsManagerModal.ts` |
| **Menu Principal Hybride (Favoris + Accordéons), Filtres / Regex exclusive, impression fiches/période** | `src/ui/modals/mainMenuAndPrintModals.ts` |
| **Séquence de démarrage `initApp()` / `bootAgendaApp()`** | `src/ui/bootstrapApp.ts` |
| **Feuilles de styles CSS modulaires (thèmes, en-tête, arborescence, calendriers, modales, poignées invisibles `REGLES_UI.md`)** | `src/styles/01-themes-and-base.css` … `src/styles/06-print-touch-responsive.css`, `/regles-evolutions/REGLES_UI.md` |

## 3. Protocole d'économie de contexte, Hygiène GitHub & Tests ciblés

- **Lecture économique :** Sur tout fichier marqué *(⚠)* ou suite `src/__tests__/*.test.ts`, localiser d'abord par `grep -rn` puis lire par fenêtre de 150–250 lignes (`StartLine`/`EndLine`). Privilégier la création de nouveaux sous-modules courts (`< 400` lignes) et cibler **1 couche DAG et 1–3 fichiers** par lot/étape.
- **Contraintes GitHub (Push & Pages) :** Conserver tous les chemins d'assets/PWA/SW strictement relatifs (`base: './'`), ne jamais ajouter de fichier `>= 10 Mo` ni dépasser `500` fichiers modifiés/suivis (`.gitignore` exclut sorties de build, PDFs lourds et catalogues statiques).
- `npm run test:domain` | `npm run test:storage` | `npm run test:ui` | `npm run test:bundle` : Validation rapide ciblée pendant la mise au point (n'exécuter `npm test` intégral qu'en validation finale de lot/livraison).

## 4. Invariant permanent — Conformité aux répertoires virtuels Google Drive / Android SAF (`Mes-agendas_autonomes`)

**À consulter obligatoirement avant toute modification de lecture, écriture, sauvegarde, restauration, import ou export :**

1. **Principe intangible** : Les fichiers JSON (`index_agendas.json`, `agenda_[id].json`), médias et archives `backup_*.zip` d'un répertoire virtuel Google Drive / Android SAF doivent résider et fonctionner **directement dans ce répertoire virtuel** (aucune obligation de dossier local pur sur smartphone ; utilisation exclusive d'API standard W3C FSA / Android SAF).
2. **Lecture & Import (`File`, `Blob`, `FsaFileHandle`)** : Toujours lire via `readSafCompatibleBytes()` et `readSafCompatibleText()` (`src/storageEngine.ts`, repli `FileReader` pour les flux pipe `content://`). Toujours charger les handles persistés `writable_file_v1:<folderKey>:<filename>` (`ensureWritableOverridesLoaded` / `listFsaFileHandlesByPrefix`) lors de toute découverte, lecture ou surveillance (`listAgendaJsonFiles`, `peekRemoteFileChanges`, `listBackups`).
3. **Geste utilisateur, Écriture, Remplacement & Suppression** :
   - Capturer l'activation utilisateur (`prepareFsaUserGestureIfActive` / `resumeFsaSessionOnUserGesture`) **avant** tout `await` asynchrone (IndexedDB, compression ZIP, analyse tableur).
   - Ne jamais imposer `FileSystemFileHandle.move()` sur mobile/SAF ; ouvrir les flux via `openSafCompatibleWritable` (`{ keepExistingData: false }` ➔ `{ keepExistingData: false, mode: 'siloed' }` ➔ `createWritable()`).
   - Si une entrée synchronisée depuis un autre appareil refuse l'écriture (`isAndroidSafWriteBlockedError`, absence de `FLAG_SUPPORTS_WRITE`), sauvegarder dans `.bak`, vérifier `typeof dir.removeEntry === 'function'`, supprimer puis recréer dans le dossier virtuel ; si l'arbre bloque `create: true`, basculer sur `showSaveFilePicker({ startIn: root })` et persister le handle dans `STORE_FSA_HANDLES`.
4. **Médias, Fusion 3-voies, Conflits & Restauration** : Toujours intercepter `isAndroidSafWriteBlockedError` / `FSA_WRITE_NOT_SUPPORTED` lors des accès au sous-dossier `medias/` (`saveAgenda`, `pushDocumentWithConflictCheck`, `importMediaBlobFromBackup`) afin de conserver les médias en Base64 intégré dans `agenda_[id].json` sans jamais interrompre l'opération.
5. **Sauvegardes `.zip` & Dossiers CSV** : Si `backups/` est bloqué, écrire/lire/lister/purger `backup_*.zip` directement à la racine du dossier virtuel (`writeBackupZipToVirtualRoot`) en excluant `VALID_BACKUP_FILENAME_REGEX` du scan JSON. Pour les dossiers CSV (`ZipLocalSync`), passer par `writeSafCompatibleCsvFile` et `readSafCompatibleText`.
6. **Évolution de cette solution** : Toute évolution future du mécanisme virtuel SAF/FSA doit centraliser ses primitives dans `src/storage/connection/idbAndConnectionHelpers.ts` et `src/storage/ioAndSync/localAdapters.ts`, préserver la rétrocompatibilité des clés `writable_file_v1:*` dans IndexedDB, mettre à jour la présente section et enrichir le test de bout en bout dédié dans `src/__tests__/storageConnection.test.ts` sur les 6 familles d'opérations.
