# Planification Séquentielle — « Mes Agendas » (Base inspectée : v1.7.2.5)

Ce document réunit la série minimale optimisée de **3 prompts séquentiels autonomes** couvrant l'intégralité des 8 demandes techniques des Lots A, B et C, établie après inspection de `/ARCHITECTURE_MAP.md` et des modules réels du dépôt.

Chaque section `## Prompt X` est pliable nativement dans Obsidian et contient un cadre de code brut à quatre accents graves sans langage déclaré afin d'afficher directement le bouton **« Copier »** en un clic, sans chevron ni imbrication.

---

## Prompt 1 : Corrections des bugs visuels et ergonomiques, synchronisation immédiate, copier-coller natif et ordre par défaut du bouton « Développer l'arborescence »

````
### **1. ROLE, EXECUTION MAITRISEE ET CONTEXTE MINIMAL**

- **Posture :** Tu es un ingénieur logiciel senior expert en React, TypeScript et architecture web moderne.

- **Qualité du code :** Produis un code fonctionnel, concis, typé strictement (TypeScript), doté de messages d'erreur explicites, sans commentaires superflus et sans aucun raccourci (interdiction formelle des mentions de type `// le reste du code ici` sur les blocs modifiés).

- **Contexte minimal :** Lis d'abord `/ARCHITECTURE_MAP.md` avant toute recherche afin de cibler uniquement les fichiers et scripts de test concernés (`npm run test:domain`, `npm run test:storage`, `npm run test:ui`, `npm run test:bundle`).

- **Chirurgie du code :** Ne modifie que les fichiers et lignes strictement nécessaires ; ne réécris jamais un fichier entier ni les composants non concernés et ne supprime aucun bloc fonctionnel existant.

- **Garde-fous de volumétrie (`src/__tests__/architectureGuard.test.ts`) :** Maintiens `index.html` sous 2 700 lignes, chaque module `.ts` de `src/` sous 4 200 lignes (`src/ui/views/listAndDailyViews.ts` compte ~4 178 lignes : déporte tout utilitaire d'arbitrage sélection/glisser-déposer dans `src/domain/hierarchyAndSelection.ts` ou dans un module dédié sous `src/ui/views/`), et chaque fichier de test sous 5 000 lignes (place les nouveaux tests UI/CSS dans `src/__tests__/standaloneBundleAndUiAudit.test.ts`).

- **Exécution directe (1 passe) :** Applique directement en une seule passe les 4 demandes ci-dessous, qui constituent des corrections de bugs évidents et un positionnement par défaut strictement univoque sans impact sur le schéma de stockage.

- **Validation préalable obligatoire (2 passes max) :** Uniquement si tu découvres en cours d'inspection une ambiguïté fonctionnelle imprévue, un choix d'architecture multiple, une modification de `src/storage/`, un impact significatif non prévu sur `src/ui/` ou une suppression majeure, présente d'abord un plan court (3 à 5 lignes maximum) et attends ma validation avant de coder.

- **Dépendances :** N'ajoute aucune dépendance externe sauf nécessité absolue.

### **2. INVARIANTS METIER, TECHNIQUES ET VERSIONNAGE**

- **Vocabulaire métier obligatoire :** Emploie exclusivement « élément / sous-élément » (jamais « tâche / sous-tâche ») dans tous les textes visibles, boutons, infobulles, messages et exports PDF/impression.

- **Autonomie 100 % hors-ligne :** N'utilise aucun CDN externe et n'écris jamais la sous-chaîne littérale `<script` dans un fichier `.ts` (afin de préserver l'inlining HTML5 de `mes_agendas_autonomes_v<VERSION>.html`) ; valide systématiquement par `npm run build && npm run test:bundle`.

- **Architecture DAG sans cycle :** Respecte strictement le sens `domain -> storage -> ui/core -> ui/views -> ui/modals -> bootstrapApp` (communication ascendante uniquement via `src/ui/core/appStateStore.ts`).

- **Ergonomie verrouillée :** N'introduis aucun effet de zoom (`scale`) au survol ou au toucher (hors `#brand-logo`), maintiens le découplage strict entre `#btn-header-auth` et `#header-sync-badge`, et conserve toute notification d'erreur ou d'alerte critique affichée jusqu'à fermeture manuelle (interdiction de `window.alert`, `window.confirm`, `window.open`).

- **Versionnage automatique (+1) :** Incrémente `APP_VERSION` (`src/domain/datesAndIdentity.ts`) de +1 sur le dernier segment numérique via `npm run bump-version` suivi de `npm run check-version` avant la compilation finale, sans jamais modifier `"name"` dans `metadata.json` ni les clés `localStorage` / `IndexedDB` existantes ni `STORAGE_SCHEMA_VERSION`.

- **Sécurité & Rétrocompatibilité 100 % descendante :** N'expose aucun secret en clair côté client et utilise des parseurs défensifs acceptant tous les anciens formats JSON, CSV, Excel, ZIP, caches navigateur (`IndexedDB`/`localStorage`) et coffres-forts chiffrés (PBKDF2 / AES-GCM) sans écraser de champs existants par `undefined` ou `null`.

### **3. SPECIFICATIONS TECHNIQUES DETAILLEES**

#### **3.1. Contraste dynamique de l'icône du sélecteur de date selon le thème (Demande 1)**

- **Fichiers cibles :** Interviens dans `src/styles/01-themes-and-base.css`, `src/styles/05-modals-forms-media.css`, `src/styles/02-header-and-popovers.css` et `src/ui/core/themeAndTypographyUi.ts`.

- **Adaptation `color-scheme` :** Définis `color-scheme: dark` sur `:root, [data-theme="sombre"]` et `color-scheme: light` sur `[data-theme="clair"]`, et mets à jour dynamiquement `color-scheme` sur `document.documentElement` dans `themeAndTypographyUi.ts` selon la luminance du fond lorsqu'un thème personnalisé est appliqué.

- **Habillage de l'indicateur calendrier :** Stylise `input[type="date"]::-webkit-calendar-picker-indicator` sur tous les champs date (`#element-form-date`, `#element-form-rec-end`, `#filter-date-start`, `#filter-date-end`, `#bulk-print-start`, `#bulk-print-end`, `#bulk-edit-date`) avec un fond `var(--btn-neutral-bg)`, une bordure `1px solid var(--btn-neutral-border)`, un survol `var(--btn-neutral-bg-hover)` (sans `scale`) et une icône vectorielle SVG colorée par `var(--btn-neutral-fg)` (via `mask-image` ou SVG data-URI thématisé).

- **Garde-fou d'affichage :** Vérifie que la zone tactile de l'icône reste confortable sans tronquer la date `JJ/MM/AAAA` dans les grilles `.form-grid-2`.

#### **3.2. Déclenchement immédiat de l'animation et de la synchronisation au toucher/clic (Demande 2)**

- **Fichiers cibles :** Interviens dans `src/ui/modals/storageVaultAndConflictModals.ts` (`bindStorageVaultAndConflictEvents`, `handleHeaderSyncBadgeClick`), `src/pwaManager.ts` (`updateHeaderSyncBadge`), `src/ui/core/persistenceAndSyncUi.ts` et `src/styles/02-header-and-popovers.css`.

- **Verrouillage anti-rebond :** Ajoute un drapeau synchrone `isManualSyncInFlight` bloquant immédiatement tout appui supplémentaire tant qu'une synchronisation manuelle ou une opération I/O est déjà en cours.

- **Activation visuelle synchrone immédiate :** Écoute `pointerdown` (bouton principal uniquement, hors glisser-déposer de réorganisation d'en-tête) et `touchstart` sur `#header-sync-badge` (avec repli sur `click` pour le clavier `Enter`/`Space` sans double exécution sur le même geste pointeur).

- **Exécution sans latence préalable :** Lorsque le coffre est déverrouillé (`!vault?.locked`) et qu'un stockage (`php`, `webdav`, `cloud`, `fsa`) est connecté, active dès le tout premier tick synchrone (avant tout `await`, y compris avant `flushPendingSaves()`) la classe `.is-io-active`, `data-sync-level="busy"` et `aria-busy="true"` sur `#header-sync-badge` (avec reflow léger `void badge.offsetWidth`), puis lance simultanément `flushPendingSaves()` et `StandaloneStorage.syncNow()`.

- **Restauration garantie et cas limites :** Libère systématiquement `isManualSyncInFlight` et restaure l'état réel dans un bloc `try / finally` (avec un maintien visuel minimal d'environ `250 ms` en cas d'opération locale quasi instantanée), tout en conservant l'ouverture sur `click` de `#modal-vault-unlock` ou `openStorageSecurityModal()` si non connecté et sans jamais impacter `#btn-header-auth`.

#### **3.3. Activation complète du copier-coller sur tous les champs et textes d'éléments (Demande 3)**

- **Fichiers cibles :** Interviens dans `src/styles/03-list-and-hierarchy.css`, `src/styles/04-calendars-and-zoom.css`, `src/styles/05-modals-forms-media.css`, `src/ui/views/listAndDailyViews.ts`, `src/ui/views/calendarViews.ts` et un module utilitaire dédié sous `src/domain/hierarchyAndSelection.ts` ou `src/ui/views/`.

- **Déblocage CSS de la sélection :** Remplace le blocage hérité de `user-select: none` sur `.element-card` et `.daily-element-item` en autorisant explicitement `user-select: text; -webkit-user-select: text;` sur tous les textes affichés des éléments (titres, descriptions, notes, dates/horaires, libellés de critères/personnes, aperçus modaux et puces calendrier) ainsi que sur tous les champs éditables (`input`, `textarea`, `[contenteditable="true"]`), tout en gardant `user-select: none` uniquement sur les boutons, icônes, chevrons et cases à cocher.

- **Intégrité des événements presse-papiers :** Vérifie qu'aucun gestionnaire (`keydown`, `copy`, `cut`, `paste`, `contextmenu`) ne bloque `Ctrl/Cmd+C`, `Ctrl/Cmd+V`, `Ctrl/Cmd+X`, le menu contextuel natif ni la sélection tactile par appui long.

- **Arbitrage sélection de texte / Drag & Drop :** Lorsque `pointerdown` démarre directement sur un texte sélectionnable d'un élément ou qu'une sélection de texte non vide (`window.getSelection()?.toString()`) est active, suspends temporairement `draggable` sur la carte (ou annule `dragstart`) pour laisser la sélection s'effectuer librement, et réactive immédiatement `draggable="true"` dès que la saisie s'effectue sur le cadre, les marges hors texte ou l'en-tête de la carte.

- **Garde-fou anti-ouverture involontaire :** Empêche l'ouverture de `#modal-element` lors du `click` consécutif au relâchement d'une sélection de texte non vide (`window.getSelection()?.toString().trim().length` strictement positif).

#### **3.4. Positionnement par défaut du bouton « Développer l'arborescence » (Demande 4)**

- **Fichiers cibles :** Interviens dans `src/domain/uiLayoutAndTypography.ts` (`DEFAULT_HEADER_LAYOUT.row3`, lignes 573-582) et `index.html` (ainsi que dans `#modal-main-menu` si ces actions y figurent groupées).

- **Nouvel ordre par défaut :** Positionne `'hdr-succinct-tree'` (`#btn-header-succinct-tree`, « Développer l'arborescence ») exactement entre `'hdr-dnd-nesting'` (`#btn-header-dnd-nesting`, « Imbrication verrouillée ») et `'hdr-toggle-expand-all'` (`#btn-header-toggle-expand-all`, « Tout développer »), soit `['hdr-hide-completed', 'hdr-hide-occurrences', 'hdr-select-all', 'hdr-dnd-nesting', 'hdr-succinct-tree', 'hdr-toggle-expand-all', 'hdr-frame-height', 'hdr-font-size']`.

- **Préservation de l'ordre personnalisé :** Ne rajoute pas l'ordre précédent dans `isLegacyDefaultHeaderLayout` afin qu'aucune disposition personnalisée déjà sauvegardée (`parametres.header_layout` / `localStorage`) ne soit écrasée au démarrage (application uniquement sur un agenda neuf sans disposition enregistrée ou lors d'une réinitialisation explicite `#btn-reset-menu-orders`).

### **4. CONSIGNES DE COMPTE-RENDU APRES EXECUTION**

1. **Première ligne obligatoire :** Affiche impérativement `Version : v<ANCIENNE> -> v<NOUVELLE>` tout en haut de ta réponse.

2. **Cause identifiée :** Explique simplement l'origine de chacun des 3 bugs corrigés (contraste de l'icône calendrier, délai de l'animation de synchronisation, blocage du copier-coller sur les textes d'éléments).

3. **Corrections et modifications appliquées :** Résume factuellement les changements effectués (y compris le positionnement par défaut de « Développer l'arborescence » et la nouvelle version).

4. **Vérifications effectuées :** Détaille les résultats de compilation, des tests ciblés, de `npm test`, du bundle autonome et des contrôles de rétrocompatibilité.

### **5. PROTOCOLE DE VERIFICATION (CHECKLIST)**

- [ ] **Synchronisation de version :** `npm run bump-version && npm run check-version` s'exécutent sans aucune incohérence.

- [ ] **Tests automatisés ajoutés :** `src/__tests__/standaloneBundleAndUiAudit.test.ts` couvre le contraste CSS de `input[type="date"]::-webkit-calendar-picker-indicator`, le verrou anti-rebond et l'activation synchrone immédiate de `#header-sync-badge`, les règles `user-select: text` sur les textes d'éléments et la séquence `['hdr-dnd-nesting', 'hdr-succinct-tree', 'hdr-toggle-expand-all']` dans `DEFAULT_HEADER_LAYOUT.row3`.

- [ ] **Suite complète et bundle autonome :** `npm test` ainsi que `npm run build && npm run test:bundle` passent à 100 % en respectant tous les plafonds de `architectureGuard.test.ts` (`listAndDailyViews.ts` sous 4 200 lignes).

- [ ] **Contrôle manuel du calendrier :** L'icône du sélecteur de date offre un contraste net en thème Sombre, en thème Clair et avec un thème personnalisé.

- [ ] **Contrôle manuel de la synchronisation :** Un clic ou toucher répété sur `#header-sync-badge` démarre la rotation dès le premier contact, ignore les appuis concurrents et laisse `#btn-header-auth` inchangé.

- [ ] **Contrôle manuel du copier-coller et du Drag & Drop :** La sélection et la copie (`Ctrl/Cmd+C`, menu contextuel, appui long) fonctionnent sur les textes affichés comme dans les champs éditables sans ouvrir la fiche par erreur, et le déplacement Drag & Drop d'éléments parents et sous-éléments depuis le cadre de la carte reste fluide.

- [ ] **Contrôle manuel de l'ordre du menu :** Sur un nouvel agenda ou après réinitialisation de disposition, « Développer l'arborescence » apparaît exactement entre « Imbrication verrouillée » et « Tout développer ».
````

---

## Prompt 2 : Modale de réglage granulaire des tailles d'affichage, suppression de la recherche par mots-clés (Regex exclusive) et persistance exhaustive au démarrage

````
### **1. ROLE, EXECUTION MAITRISEE ET CONTEXTE MINIMAL**

- **Posture :** Tu es un ingénieur logiciel senior expert en React, TypeScript et architecture web moderne.

- **Qualité du code :** Produis un code fonctionnel, concis, typé strictement (TypeScript), doté de messages d'erreur explicites, sans commentaires superflus et sans aucun raccourci (interdiction formelle des mentions de type `// le reste du code ici` sur les blocs modifiés).

- **Contexte minimal :** Lis d'abord `/ARCHITECTURE_MAP.md` avant toute recherche afin de cibler uniquement les fichiers et scripts de test concernés (`npm run test:domain`, `npm run test:storage`, `npm run test:ui`, `npm run test:bundle`).

- **Chirurgie du code :** Ne modifie que les fichiers et lignes strictement nécessaires ; ne réécris jamais un fichier entier ni les composants non concernés.

- **Garde-fous de volumétrie (`src/__tests__/architectureGuard.test.ts`) :** Maintiens `index.html` sous 2 700 lignes (le retrait du bloc HTML de recherche par mots-clés libère de l'espace pour `#modal-display-sizes`), chaque module `.ts` sous 4 200 lignes, `src/logic.ts` sous 500 lignes, `src/ui/bootstrapApp.ts` sous 600 lignes, chaque contrôleur de `src/ui/modals/` entre 80 et 3 500 lignes (crée un module dédié `src/ui/modals/displaySizesModal.ts` de plus de 80 lignes et référence-le en une ligne dans `/ARCHITECTURE_MAP.md` maintenu entre 35 et 120 lignes, ou intègre-le proprement dans `src/ui/modals/settingsAndRefTablesModal.ts` sous 3 500 lignes), et chaque fichier de test sous 5 000 lignes (place les nouveaux tests de persistance dans `src/__tests__/importExportAndSecurity.test.ts` ou `src/__tests__/storageIoAndSync.test.ts` et les tests UI dans `src/__tests__/standaloneBundleAndUiAudit.test.ts`).

- **Validation préalable obligatoire (2 passes max) :** Ce lot comportant une suppression fonctionnelle majeure (recherche par mots-clés), un impact significatif sur `src/ui/` (nouvelle modale dédiée) et une extension des paramètres persistés, présente d'abord en Passe 1 un plan court (3 à 5 lignes maximum précisant les clés ajoutées dans `Parametres`, les bornes min/max/défaut des 3 groupes et les fichiers ciblés) et attends ma validation avant d'écrire le code en Passe 2.

- **Dépendances :** N'ajoute aucune dépendance externe sauf nécessité absolue.

### **2. INVARIANTS METIER, TECHNIQUES ET VERSIONNAGE**

- **Vocabulaire métier obligatoire :** Emploie exclusivement « élément / sous-élément » (jamais « tâche / sous-tâche ») dans tous les textes visibles, boutons, infobulles, messages et exports PDF/impression (y compris `src/userManualPdf.ts`).

- **Autonomie 100 % hors-ligne :** N'utilise aucun CDN externe et n'écris jamais la sous-chaîne littérale `<script` dans un fichier `.ts` (pour préserver l'inlining HTML5 de `mes_agendas_autonomes_v<VERSION>.html`) ; valide systématiquement par `npm run build && npm run test:bundle`.

- **Architecture DAG sans cycle :** Respecte strictement le sens `domain -> storage -> ui/core -> ui/views -> ui/modals -> bootstrapApp` (communication ascendante uniquement via `src/ui/core/appStateStore.ts`).

- **Ergonomie verrouillée :** N'introduis aucun effet `scale` au survol ou au toucher (hors `#brand-logo`), place systématiquement un bouton de fermeture « × » en haut à droite de la nouvelle modale, respecte le découplage `#btn-header-auth` / `#header-sync-badge`, et garde toute notification d'erreur critique affichée jusqu'à fermeture manuelle.

- **Versionnage automatique (+1) :** Lors de la Passe 2 d'exécution, incrémente `APP_VERSION` (`src/domain/datesAndIdentity.ts`) de +1 via `npm run bump-version && npm run check-version` avant la compilation finale, sans jamais modifier `"name"` dans `metadata.json` ni les clés `localStorage` / `IndexedDB` existantes ni `STORAGE_SCHEMA_VERSION`.

- **Sécurité & Rétrocompatibilité 100 % descendante :** N'expose aucun secret en clair côté client, applique des parseurs défensifs acceptant les anciens formats JSON, CSV, Excel, ZIP, caches navigateur (`IndexedDB`/`localStorage`) et coffres-forts chiffrés (PBKDF2 / AES-GCM) sans écraser de champs existants par `undefined` ou `null`, et couvre toute évolution de schéma par des tests unitaires.

### **3. SPECIFICATIONS TECHNIQUES DETAILLEES**

#### **3.1. Modale dédiée au réglage granulaire des tailles d'affichage par groupes (Demande 5)**

- **Fichiers cibles :** Interviens dans `index.html`, `src/domain/uiLayoutAndTypography.ts`, `src/ui/core/themeAndTypographyUi.ts`, `src/ui/views/headerController.ts`, `src/ui/modals/modalManager.ts`, `src/ui/modals/mainMenuAndPrintModals.ts`, `src/ui/modals/displaySizesModal.ts` (ou `settingsAndRefTablesModal.ts`), `src/ui/bootstrapApp.ts` et `src/styles/01-themes-and-base.css` … `06-print-touch-responsive.css`.

- **Bouton d'ouverture après le choix des polices :** Insère dans `DEFAULT_HEADER_LAYOUT.row3` et `index.html`, juste après le bouton de choix des polices de caractères (`hdr-font-size` / `#btn-header-font-size`), un nouveau bouton `hdr-display-sizes` (`#btn-header-display-sizes`), ainsi que son entrée juste après le choix des polices dans `#modal-main-menu` (`MAIN_MENU_FAVORITE_CATALOG`).

- **Insertion non destructive sur les dispositions existantes :** Dans `sanitizeHeaderLayout` (`uiLayoutAndTypography.ts`), si un `header_layout` déjà personnalisé par l'utilisateur ne contient pas encore `'hdr-display-sizes'`, injecte-le automatiquement juste après `'hdr-font-size'` dans la même ligne sans altérer l'ordre des autres boutons.

- **Groupe 1 — Les boutons du menu :** Dans la nouvelle modale `#modal-display-sizes` (dotée d'un bouton « × » en haut à droite), permets de régler la taille d'affichage des boutons de l'en-tête 5 lignes et des boutons du Menu Principal via une variable CSS réactive (`--ui-menu-btn-scale` modulant `--header-ctrl-h`, `--header-icon-w`, `--app-btn-h`, bornes cohérentes ex. `75 %` à `155 %`, défaut `100 %`, sans débordement horizontal).

- **Groupe 2 — Les cases à cocher :** Permets de régler indépendamment la taille des cases à cocher dans les vues en liste/quotidienne et les modales via `--ui-checkbox-size-px` modulant `--ctrl-box-2x` (bornes cohérentes ex. `16 px` à `44 px`, défaut `28 px`, tout en préservant la compacité dans les cellules des grilles Mensuelle et Hebdomadaire).

- **Groupe 3 — Les boutons permettant de plier/déplier l'affichage des éléments imbriqués :** Permets de régler indépendamment la taille des chevrons et contrôles de pliage/dépliage des éléments imbriqués et listes hiérarchiques (`.btn-subelement-collapse`, `.parent-tree-toggle`, accordéons `.mm-acc-trigger`) via `--ui-collapse-btn-size-px` modulant `--ctrl-chevron-size` (bornes cohérentes ex. `18 px` à `48 px`, défaut `32 px`, icône interne proportionnelle sans `scale` au survol).

- **Aperçu temps réel et réinitialisation :** Affiche pour chaque groupe un curseur `input[type="range"]`, des boutons `-` / `+`, la valeur courante avec aperçu immédiat en direct, une remise par défaut individuelle et un bouton global de réinitialisation aux valeurs par défaut.

#### **3.2. Suppression complète de la recherche par mots-clés et conservation stricte des Regex (Demande 6)**

- **Fichiers cibles :** Interviens dans `index.html`, `src/domain/filtersSearchAndSort.ts`, `src/logic.ts`, `src/ui/core/appStateStore.ts`, `src/ui/core/backupImportExportUi.ts`, `src/ui/views/headerController.ts`, `src/ui/modals/mainMenuAndPrintModals.ts` et `src/userManualPdf.ts`.

- **Nettoyage complet de l'interface :** Retire de `#modal-filter` (`index.html`) tous les contrôles liés à la recherche par mots-clés (`#search-input-modal`, `#btn-clear-search-modal`, `#search-results-list`, options, infobulles et raccourcis associés) et harmonise les libellés en « Filtres & Recherche Regex ».

- **Nettoyage du store et du domaine sans code mort :** Supprime l'état `searchQuery`, les écouteurs associés et la branche de filtrage par mots-clés dans `filterElements` (`filtersSearchAndSort.ts`), sans laisser aucun code mort ni état orphelin, tout en ignorant défensivement sans erreur d'éventuelles anciennes clés dans des sauvegardes historiques.

- **Maintien intégral de la recherche Regex :** Conserve à 100 % la recherche par expressions régulières (`#regex-pattern-input`, options casse/accents, champs ciblés, compteur temps réel, gestion explicite d'une Regex invalide, `expandRegexContextualBranchElements`, focus direct à l'ouverture et indicateur actif sur `#btn-header-multifilter`).

#### **3.3. Persistance exhaustive des paramètres d'affichage dès le démarrage (Demande 7)**

- **Fichiers cibles :** Interviens dans `src/domain/datesAndIdentity.ts` (`Parametres`), `src/domain/referenceTablesAndSchema.ts` (`TABLE_DEFAULT_COLUMNS.parametres`), `src/domain/filtersSearchAndSort.ts` (`mergeAgendaStateForRemoteSync`), `src/offlineStorage.ts`, `src/zipLocalSync.ts`, `src/excelSync.ts`, `src/ui/core/appStateStore.ts` et `src/ui/bootstrapApp.ts`.

- **Couverture exhaustive des tailles et préférences :** Sauvegarde systématiquement dans `Parametres` les 3 nouvelles tailles par groupe (`menu_button_scale`, `checkbox_size`, `collapse_button_size`), les hauteurs de lignes/cadres d'éléments (`element_frame_height`), le choix de fonte et la taille de police (`view_font_family`, `view_font_size`) ainsi que les zooms calendriers personnalisés (`calendar_month_zoom`, `calendar_week_zoom`).

- **Export, import et fusion inter-appareils :** Intègre l'ensemble de ces clés dans `offlineStorage.ts`, `zipLocalSync.ts` (JSON et CSV `.zip` simple/global), `excelSync.ts` (`Parametres`) et `mergeAgendaStateForRemoteSync` (y compris dans la branche rapide ligne ~1668 lorsque `!localHasUnsyncedChanges && !hasPendingTombstones` face à un fichier distant ancien ne possédant pas encore ces clés).

- **Restauration immédiate au démarrage :** Applique automatiquement au DOM (`themeAndTypographyUi.ts`) toutes ces préférences dès `initApp()` (`src/ui/bootstrapApp.ts`) et lors de chaque `applyAgendaRecordToAppState()` (changement d'agenda, import ou synchronisation).

### **4. CONSIGNES DE COMPTE-RENDU APRES EXECUTION**

1. **Première ligne obligatoire :** Affiche impérativement `Version : v<ANCIENNE> -> v<NOUVELLE>` tout en haut de ta réponse finale (Passe 2).

2. **Cause identifiée :** Précise tout paramètre d'affichage qui n'était pas encore intégralement persisté ou restauré dans toutes les branches de démarrage et de synchronisation.

3. **Corrections et modifications appliquées :** Résume la création de la modale des tailles par groupes, la suppression intégrale de la recherche par mots-clés au profit exclusif de Regex et la persistance complète au démarrage (avec la nouvelle version).

4. **Vérifications effectuées :** Indique les résultats de compilation, des tests ciblés, de `npm test`, du bundle autonome et des tests de rétrocompatibilité.

### **5. PROTOCOLE DE VERIFICATION (CHECKLIST)**

- [ ] **Synchronisation de version :** `npm run bump-version && npm run check-version` s'exécutent sans erreur.

- [ ] **Tests unitaires de non-régression et de schéma :** `hierarchyAndFilters.test.ts`, `importExportAndSecurity.test.ts` et `standaloneBundleAndUiAudit.test.ts` valident l'absence totale de `#search-input-modal` et de `searchQuery`, le maintien à 100 % des recherches Regex, l'insertion douce de `'hdr-display-sizes'` après `'hdr-font-size'`, le chargement tolérant d'anciens fichiers sans nouvelles clés et l'aller-retour complet JSON / CSV `.zip` / `.xlsx` + synchronisation de toutes les tailles et polices.

- [ ] **Suite complète et bundle autonome :** `npm test` ainsi que `npm run build && npm run test:bundle` passent à 100 % (`index.html` sous 2 700 lignes et tous plafonds `architectureGuard.test.ts` respectés).

- [ ] **Contrôle manuel de la modale des tailles :** Le nouveau bouton placé juste après celui des polices ouvre `#modal-display-sizes`, ajuste en temps réel les boutons du menu, les cases à cocher et les boutons plier/déplier dans leurs bornes min/max, et le bouton de réinitialisation rétablit les valeurs par défaut.

- [ ] **Contrôle manuel de la recherche Regex :** La modale de filtres n'affiche plus aucun champ de recherche par mots-clés et conserve toute la puissance de la recherche Regex.

- [ ] **Contrôle manuel de la persistance au démarrage :** Après modification des tailles, hauteurs et police puis rechargement complet de l'application (ainsi qu'après export/réimport), tous les réglages visuels sont fidèlement restaurés dès l'ouverture.
````

---

## Prompt 3 : Persistance multi-appareils et réinitialisation par groupe des ré-dispositions manuelles (Drag & Drop)

````
### **1. ROLE, EXECUTION MAITRISEE ET CONTEXTE MINIMAL**

- **Posture :** Tu es un ingénieur logiciel senior expert en React, TypeScript et architecture web moderne.

- **Qualité du code :** Produis un code fonctionnel, concis, typé strictement (TypeScript), doté de messages d'erreur explicites, sans commentaires superflus et sans aucun raccourci (interdiction formelle des mentions de type `// le reste du code ici` sur les blocs modifiés).

- **Contexte minimal :** Lis d'abord `/ARCHITECTURE_MAP.md` avant toute recherche afin de cibler uniquement les fichiers et scripts de test concernés (`npm run test:domain`, `npm run test:storage`, `npm run test:ui`, `npm run test:bundle`).

- **Chirurgie du code :** Ne modifie que les fichiers et lignes strictement nécessaires ; ne réécris jamais un fichier entier ni les composants non concernés.

- **Garde-fous de volumétrie (`src/__tests__/architectureGuard.test.ts`) :** Maintiens `index.html` sous 2 700 lignes, chaque module `.ts` de `src/` sous 4 200 lignes (`src/ui/views/listAndDailyViews.ts` avoisinant 4 178 lignes, place toute logique pure de normalisation, purge d'orphelins, remappage d'IDs et réinitialisation d'ordre dans `src/domain/hierarchyAndSelection.ts` ou `src/domain/filtersSearchAndSort.ts`), chaque contrôleur de `src/ui/modals/` sous 3 500 lignes, et chaque fichier de test sous 5 000 lignes (place les nouveaux tests dans `src/__tests__/storageIoAndSync.test.ts` et `src/__tests__/importExportAndSecurity.test.ts`).

- **Validation préalable obligatoire (2 passes max) :** Ce lot modifiant la persistance/synchronisation multi-appareils (`src/domain/filtersSearchAndSort.ts`, `src/offlineStorage.ts`, `src/zipLocalSync.ts`, `src/excelSync.ts`) et l'UI de réinitialisation par groupe, présente d'abord en Passe 1 un plan court (3 à 5 lignes maximum détaillant la sérialisation/fusion 3-voies des ordres manuels et l'emplacement des boutons de réinitialisation par groupe) et attends ma validation avant d'exécuter la Passe 2.

- **Dépendances :** N'ajoute aucune dépendance externe sauf nécessité absolue.

### **2. INVARIANTS METIER, TECHNIQUES ET VERSIONNAGE**

- **Vocabulaire métier obligatoire :** Emploie exclusivement « élément / sous-élément » (jamais « tâche / sous-tâche ») dans tous les textes visibles, boutons, confirmations internes, infobulles, messages et exports.

- **Autonomie 100 % hors-ligne :** N'utilise aucun CDN externe et n'écris jamais la sous-chaîne littérale `<script` dans un fichier `.ts` (pour préserver l'inlining HTML5 de `mes_agendas_autonomes_v<VERSION>.html`) ; valide systématiquement par `npm run build && npm run test:bundle`.

- **Architecture DAG sans cycle :** Respecte strictement le sens `domain -> storage -> ui/core -> ui/views -> ui/modals -> bootstrapApp` (communication ascendante uniquement via `src/ui/core/appStateStore.ts`).

- **Ergonomie verrouillée :** N'introduis aucun effet `scale` au survol ou au toucher (hors `#brand-logo`), n'utilise jamais `window.confirm` ni `window.alert` (passe uniquement par les confirmations modales internes de l'application dotées d'un bouton « × » en haut à droite), préserve le découplage `#btn-header-auth` / `#header-sync-badge`, et garde toute notification d'erreur critique affichée jusqu'à fermeture manuelle.

- **Versionnage automatique (+1) :** Lors de la Passe 2 d'exécution, incrémente `APP_VERSION` (`src/domain/datesAndIdentity.ts`) de +1 via `npm run bump-version && npm run check-version` avant la compilation finale, sans modifier `"name"` dans `metadata.json` ni les clés `localStorage` / `IndexedDB` existantes (`mes_agendas_v1711_intraday_order_*` est conservée en repli rétrocompatible) ni `STORAGE_SCHEMA_VERSION`.

- **Sécurité & Rétrocompatibilité 100 % descendante :** N'expose aucun secret en clair côté client, applique des parseurs défensifs acceptant les anciens formats JSON, CSV, Excel, ZIP, caches navigateur (`IndexedDB`/`localStorage`) et coffres-forts chiffrés (PBKDF2 / AES-GCM) sans écraser de champs ou d'ordres existants par `undefined` ou `null`, et couvre toute évolution de schéma et de fusion par des tests unitaires.

### **3. SPECIFICATIONS TECHNIQUES DETAILLEES**

#### **3.1. Persistance multi-appareils de l'ordre manuel des éléments dans les vues (Demande 8 — Volet Vues)**

- **Fichiers cibles :** Interviens dans `src/domain/datesAndIdentity.ts` (`Parametres`), `src/domain/referenceTablesAndSchema.ts` (`TABLE_DEFAULT_COLUMNS.parametres`), `src/domain/hierarchyAndSelection.ts`, `src/domain/filtersSearchAndSort.ts`, `src/offlineStorage.ts`, `src/zipLocalSync.ts`, `src/excelSync.ts`, `src/ui/core/appStateStore.ts` et `src/ui/views/listAndDailyViews.ts`.

- **Persistance sur le modèle des boutons du menu :** Ajoute `intra_day_order_map?: Record<string, number>` dans `Parametres` et `TABLE_DEFAULT_COLUMNS.parametres` afin que `AppState.intraDayOrderMap` (clés `real:<id>` et `occ:<sourceId>:<date>`, jusqu'ici confiné à `localStorage`) soit sauvegardé et restauré dans `offlineStorage.ts`, `zipLocalSync.ts` (JSON unitaire, `.zip` CSV d'un agenda et `.zip` global) et `excelSync.ts` (`Parametres`), avec repli défensif sur `localStorage` lorsqu'un ancien agenda ne contient pas encore ce champ.

- **Intégrité et remappage des identifiants :** Nettoie automatiquement les clés `real:<id>` et `occ:<id>:<date>` orphelines correspondant à des éléments supprimés, et remappe ces clés (`oldId -> newId`) lors des imports/fusions réattribuant les identifiants d'éléments afin de conserver intacte la disposition importée.

- **Propagation automatique et fusion 3-voies :** À chaque glisser-déposer d'un élément ou sous-élément dans les vues (`element.ordre` et/ou `intraDayOrderMap`), mets à jour `AppState.parametres.intra_day_order_map`, appelle `markLocalAgendaDirty()` et déclenche l'autosauvegarde, puis fusionne `intra_day_order_map` en 3-voies dans `mergeAgendaStateForRemoteSync` (`tombstones?.baseSnapshot?.parametres?.intra_day_order_map`, `local.parametres`, `remote.parametres`, y compris dans la branche rapide `!localHasUnsyncedChanges && !hasPendingTombstones`) sans jamais écraser un ordre existant par `undefined`.

#### **3.2. Persistance multi-appareils de l'ordre manuel des critères dans les paramètres (Demande 8 — Volet Critères)**

- **Fichier cible :** Interviens dans `src/domain/filtersSearchAndSort.ts` (`mergeTwoRefTableLists`, lignes 1551-1582, et `mergeAgendaStateForRemoteSync`, lignes 1692-1706).

- **Cause du bug de perte inter-appareils à corriger :** Actuellement, `mergeTwoRefTableLists(remoteRefTables[k], localRef[k], k)` ne teste `isRefTableCustomOrdered` que sur `incoming` (`localRef`) et retombe sur `sortRefTableItemsAlphabetically`, ce qui écrase un ordre manuel Drag & Drop défini sur un autre appareil dès que l'appareil local modifie un élément quelconque avec `localRef[k].customOrder === false`.

- **Fusion 3-voies fidèle des 4 tables de critères :** Implémente une fusion 3-voies s'appuyant sur `tombstones?.baseSnapshot?.refTables` et les horodatages `localDocUpdatedAt` / `remoteDocUpdatedAt` pour les 4 tables (`priorites`, `statuts`, `periodicites`, `categories`), de sorte que tout ordre manuel (`customOrder: true` et `ordre`) défini ou modifié sur un appareil soit intégralement préservé et propagé aux autres appareils, et ne revienne en tri alphabétique (`customOrder: false`) qu'en cas de réinitialisation explicite par rapport à `baseSnapshot`.

- **Préservation des règles de tri personnalisé :** Vérifie que `custom_sort_config` (ordre Drag & Drop des critères dans `#modal-custom-sort`) demeure également préservé sans perte dans toutes les branches de synchronisation et d'import/export.

#### **3.3. Fonctionnalité de réinitialisation ciblée par groupe (Demande 8 — Volet Réinitialisation)**

- **Fichiers cibles :** Interviens dans `index.html`, `src/ui/modals/settingsAndRefTablesModal.ts` et `src/ui/modals/mainMenuAndPrintModals.ts`.

- **Groupe « Boutons du menu » :** Expose clairement dans `#modal-main-menu` et dans l'onglet Système/Disposition de `#modal-parametres` l'action protégée par confirmation modale interne permettant de réinitialiser uniquement l'ordre des boutons du menu (`header_layout` et `main_menu_favorites`), sans affecter ni les critères des paramètres ni l'ordre des éléments dans les vues.

- **Groupe « Critères des paramètres » :** Conserve dans `#modal-parametres` le tri A-Z de la table courante et ajoute un bouton explicite (avec confirmation modale interne) permettant de réinitialiser uniquement l'ordre manuel des 4 tables de critères (`priorites`, `statuts`, `periodicites`, `categories` repassées à `customOrder = false` en ordre alphabétique), sans toucher aux boutons du menu ni à l'ordre des éléments dans les vues (tout en gardant indépendante dans `#modal-custom-sort` la réinitialisation des règles `custom_sort_config`).

- **Groupe « Ordre des éléments dans les vues » :** Ajoute dans `#modal-custom-sort`, `#modal-parametres` et `#modal-main-menu` un bouton explicite (avec confirmation modale interne) permettant de réinitialiser uniquement la ré-disposition manuelle des éléments (`AppState.intraDayOrderMap = {}`, `AppState.parametres.intra_day_order_map = {}` et remise à zéro des positions manuelles `element.ordre` des éléments et sous-éléments de l'agenda actif), sans modifier ni l'ordre des boutons du menu ni l'ordre des critères des paramètres.

### **4. CONSIGNES DE COMPTE-RENDU APRES EXECUTION**

1. **Première ligne obligatoire :** Affiche impérativement `Version : v<ANCIENNE> -> v<NOUVELLE>` tout en haut de ta réponse finale (Passe 2).

2. **Cause identifiée :** Explique simplement pourquoi `intraDayOrderMap` restait local à un seul navigateur et pourquoi `mergeTwoRefTableLists` réécrasait en ordre alphabétique l'ordre manuel des critères défini sur un autre appareil.

3. **Corrections et modifications appliquées :** Résume la persistance et la fusion 3-voies des ordres manuels d'éléments et de critères ainsi que les commandes de réinitialisation séparées par groupe (incluant la nouvelle version).

4. **Vérifications effectuées :** Détaille les résultats de compilation, des tests ciblés (`test:domain`, `test:storage`, `test:ui`, `test:bundle`), de `npm test` et des tests de rétrocompatibilité.

### **5. PROTOCOLE DE VERIFICATION (CHECKLIST)**

- [ ] **Synchronisation de version :** `npm run bump-version && npm run check-version` s'exécutent sans incohérence.

- [ ] **Tests unitaires de persistance et de fusion 3-voies :** `src/__tests__/storageIoAndSync.test.ts` et `src/__tests__/importExportAndSecurity.test.ts` couvrent l'aller-retour JSON / CSV `.zip` / `.xlsx` de `intra_day_order_map`, le chargement défensif d'anciens formats sans ce champ, le remappage d'IDs à l'import, la préservation de `remoteRefTables[k].customOrder === true` dans `mergeAgendaStateForRemoteSync` même quand `localRef[k].customOrder === false`, et l'isolation stricte des 3 réinitialisations par groupe.

- [ ] **Suite complète et bundle autonome :** `npm test` ainsi que `npm run build && npm run test:bundle` passent à 100 % en respectant tous les plafonds de `architectureGuard.test.ts` (`listAndDailyViews.ts` sous 4 200 lignes).

- [ ] **Contrôle manuel de persistance et d'export/import :** Après réorganisation par Drag & Drop d'éléments dans une vue, de critères dans `#modal-parametres` et de boutons du menu, un rechargement de page ainsi qu'un export/import JSON ou ZIP reproduisent à l'identique les 3 dispositions.

- [ ] **Contrôle manuel des réinitialisations séparées :** L'exécution successive de chacune des 3 actions de réinitialisation par groupe (boutons du menu, critères des paramètres, éléments des vues) ne réinitialise que le groupe ciblé et laisse les deux autres strictement intacts.
````
