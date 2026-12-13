# Présentation & Résumé Développeur — « Cami le Carmalin » (`v2.0.0.0+`)

> **Objet :** Présentation synthétique et résumé architectural orientés développeur de la future application **Cami le Carmalin**, rédigés en français simple et alignés sur l'ensemble des 19 arbitrages consolidés avant Remix (`v1.8.0.8 ➔ v2.0.0.0`).

---

## Table des matières

- **1. Présentation courte du projet (Vision & Architecture cible)** — *Portée : identité produit, bascule `v1 ➔ Remix` et philosophie d'indépendance données/code*
- **2. Résumé de l'architecture et de toutes les capacités techniques** — *Portée : code modulaire, magasin de données, étendue fonctionnelle, extensibilité Simple/Expert, médias/capteurs, sync/distribution et qualité*
  - 2.1. Architecture du code : Micro-Noyau Strict et 6 compartiments étanches (`Option B`)
  - 2.2. Architecture des données : Magasin Canonique Indépendant (`Option 2`)
  - 2.3. Périmètre fonctionnel natif : Socle commun, 10 Briques et 56 Templates JSON
  - 2.4. Création libre Mode Simple, Multi-Médias (audio), Capteurs & futur Mode Expert (`Jalon E.7`)
  - 2.5. Synchronisation, distribution hors-ligne et budget petits appareils
  - 2.6. Garde-fous qualité, gouvernance des règles et trajectoire de réalisation

---

## 1. Présentation courte du projet *(Vision & Architecture cible)*

**Cami le Carmalin** (`v2.0.0.0+`) est la réimplantation propre, à partir d'une base neuve (*Remix AI Studio* depuis la `v1.8.0.8` sanctuarisée dans `/reference_historique_v1/`), d'une **plateforme modulaire 100 % hors-ligne de Carnets universels** destinée autant aux particuliers qu'aux artisans et petites entreprises.

Son principe directeur est la **séparation radicale entre les données, le moteur applicatif et les métiers** :
- côté données, un **Magasin Canonique fixe à 5 structures** stocké en local (`SQLite-Wasm + OPFS`), totalement indépendant du code ;
- côté code, un **Micro-Noyau Strict** en TypeScript pur et CSS natif (sans framework UI lourd), qui assemble à la volée des vues, 10 Briques fonctionnelles étanches et 56 Templates en données JSON pures ;
- côté évolution, **6 prises architecturales posées dès le Jour 1** permettant la création simple de Carnets/Modèles/Champs en version standard, puis le branchement sans refonte d'un futur Mode Expert déclaratif et sécurisé.

---

## 2. Résumé de l'architecture et de toutes les capacités techniques

### 2.1. Architecture du code : Micro-Noyau Strict et 6 compartiments étanches (`Option B`)
- **Socle ultra-léger sans framework :** coquille vierge `index.html < 150` lignes, rendu en **TypeScript pur + DOM natif** (`0` framework UI — ni React, ni Preact), styles en **CSS natif + Design Tokens (`src/theme/*.css`, zéro Tailwind)**, 6 primitives UI partagées (`src/ui-kit/`), un **`FieldRegistry` déclaratif unique** et un micro-dictionnaire `src/i18n/fr.json` (`t()`, sans sélecteur de langue factice).
- **6 compartiments en graphe dirigé acyclique (DAG) strict :**
  1. `src/contracts/` : types et interfaces TypeScript pures (`0 octet` en production) ;
  2. `src/kernel/` (`< 15 %` au démarrage) : totalement aveugle aux Briques et Templates ; gère le `CommandBus` typé, l'**`Undo / Redo` transactionnel sur 30 actions** (avec toast *Annuler*), les slots UI et le cycle `mount()`/`unmount()` ;
  3. `src/data-engine/` (**`DataWorker`**, Worker n°1 permanent) : pilote SQLite, filtre/trie/pagine et ne renvoie à l'UI que la tranche visible (`30` à `80` lignes) ;
  4. `src/compute/` (**`ComputeWorker`**, Worker n°2 paresseux dormant à `0 Mo` au repos — plafond strict de 2 Workers) : calculs lourds sans DOM (récurrences, finances exactes, `PBKDF2 / AES-GCM`, ZIP `DeflateRaw`, vignettes `OffscreenCanvas`, scan ISBN/EAN, et futur moteur de formules AST) ;
  5. `src/renderer/` + `src/views/` : `UniversalRenderer` piloté par `spaces` et vues autonomes (`ViewPlugin`) chargées à la demande (`import()`) ;
  6. `src/briques/` + `src/templates/` : 10 Briques chargées dynamiquement avec **zéro import croisé** et 56 Templates en manifestes JSON purs (`0 octet` JS au boot).

### 2.2. Architecture des données : Magasin Canonique Indépendant (`Option 2`)
- **Base locale `SQLite-Wasm + OPFS` (`opfs-sahpool`, identique sur PC Windows/macOS/Linux et Mobile) :** fonctionne sans `SharedArrayBuffer` ni en-têtes `COOP/COEP` (compatible GitHub Pages et popups OAuth2), protégée par trois garde-fous : coordination multi-onglets (`navigator.locks` + `BroadcastChannel`), mode privé/Incognito borné (`~10–15 Mo` sans chargement massif de médias + avertissement permanent/`beforeunload`), et `storage.persist()` couplé aux sauvegardes externes.
- **5 structures fixes et pérennes (zéro table SQL créée par Carnet ou par Brique) :**
  1. `records` : entités et éléments identifiés en **`UUIDv7`**, colonnes cœur indexées (`owner_carnet_id`, `parent_id`, `status_code`, `vault_scope`, `hlc_updated`, `deleted_at`) et colonne JSON cloisonnée `facets` (`facets.<brique_id>`, `facets.custom` indexé par `field_id` UUIDv7 immuable, `facets.u_<id>` pour les futurs modules utilisateur) ;
  2. `links` : graphe relationnel natif inter-éléments et inter-Carnets sans duplication de données ;
  3. `spaces` : registre déclaratif typé par `kind` (`'carnet'`, `'user_blueprint'`, `'user_module'`, `'shared_catalog'`, `'app_global_preferences'`), hébergeant aussi les 26 paramètres découplés ;
  4. `derived_indexes` : index **100 % locaux, jetables, reconstructibles et jamais synchronisés** (`FTS5`, projections financières/calendaires et table générique `derived_field_values` pour trier/filtrer en `< 5 ms` sur tout champ personnalisé ou calculé) ;
  5. `sync_journal` & `media_blobs` : journal canonique d'opérations estampillées par **Horloges Logiques Hybrides (`HLC`)** et magasin binaire multi-médias hors SQLite (`OPFS` / dossier SAF `medias/`).
- **Résilience & exactitude dès le Jour 1 :** montants financiers stockés en **centimes entiers (`INTEGER`)**, tolérance inter-versions (**« Unknown-Field Pass-Through »**), contrôle silencieux **`PRAGMA quick_check`** + sauvegarde OPFS avant migration, chiffrement ciblé `AES-GCM` (`vault_scope`), et interdiction de toute donnée métier dans `localStorage` (seule exception : un micro-cache visuel jetable `<= 3` clés anti-flash resynchronisé depuis `spaces`).

### 2.3. Périmètre fonctionnel natif : Socle commun, 10 Briques et 56 Templates JSON
- **Socle permanent intangible :** arborescence hiérarchique WBS illimitée, **7 Statuts système verrouillés**, 4 régimes temporels (horaire, journée, multi-jours, intemporel), Annuaire universel (avec `email` en dur), passerelle universelle `.ics` RFC 5545, médias OPFS/SAF, filtres/tris/Regex, coffre PIN et exports HTML 100 % autonomes (zéro `jsPDF`).
- **10 Briques fonctionnelles réutilisables (`A` à `J`) & 56 Templates (`28 + 28`) :** couvrant temps/tampons, cycles date/compteur, stocks FIFO/DLC, catalogues/scan/prêts, pipelines d'états personnalisés, moteur financier exact (Voilier poste unique + étiquettes héritées, patrimoine 4 poches, simulateur 1–10 ans, comptes amis $C \times t \times \frac{j}{365}$), rotations/tournées, jauges/chrono, capture/coffre et documents HTML A4.
- **Contrat strict « Zéro Trace » (`Option B`) & reprise v1 :** toute Brique possède un cycle `mount()`/`unmount()` propre, une purge atomique ne laissant strictement aucune trace dans le Carnet tout en préservant les autres briques actives, une détection automatique lors des transferts inter-Carnets et à l'import ; la lecture complète du format historique `v1` est isolée dans `carnet1LegacyMigrator.ts`.

### 2.4. Création libre Mode Simple, Multi-Médias *(audio)*, Capteurs & futur Mode Expert (`Jalon E.7`)
- **Mode Simple (`Palier 3C` — interface standard) :** création de Carnet vierge ou adapté, sauvegarde en Modèle personnel (`UserBlueprint`), palette des **12 champs utiles** (incluant **Médias typés** : photo, **note vocale/audio `MediaRecorder`**, vidéo courte, document dans `media_blobs` avec lecture paresseuse et révocation des `Blob URL` au `unmount()` ; et **Mesures de capteurs**), et réglages simples des vues/colonnes/groupements.
- **Capteurs multi-plateformes (`SensorAdapterContract`) :** interface unifiée implémentée en deux couches sans bouton grisé : **`WebSensorBridge`** en PWA (caméra, micro, GPS, mouvement, NFC/BT selon navigateur) et **`NativeCapacitorSensorBridge`** sur `.apk` Android (`Jalon E.6`, podomètre cumulatif / `Health Connect` sur période, baromètre, NFC), avec consentement explicite, zéro polling continu énergivore et **repli saisie manuelle garanti sur 100 % des appareils**.
- **Futur Mode Expert (`Jalon E.7` — totalement masqué tant que non livré) :**
  - *Studio de Carnet avancé :* formulaires multi-sections/conditionnels, multi-vues nommées sauvegardées (`SavedViewConfig`), compteurs d'en-tête (`KPI`), relations typées inter-Carnets via `links`, capteurs périodiques et packaging complet de Modèles ;
  - *Modules Déclaratifs Utilisateur (`UserModuleDefinition` sur `facets.u_<id>`) :* même garantie « Zéro Trace » que les Briques natives ;
  - *Sécurité absolue :* moteur de formules et agrégations en **AST JSON pur** dans `ComputeWorker` (**interdiction absolue d'`eval()`, de `new Function()` et d'HTML brut non échappé**), vérification DAG sans cycle, quotas stricts, exactitude aux centimes `INTEGER`, isolation des Carnets chiffrés `vault_scope` et audit préalable à l'import de `.cami-template.json` / `.cami-module.json`.

### 2.5. Synchronisation, distribution hors-ligne et budget petits appareils
- **Synchronisation différentielle `DeltaSync` :** fusion champ par champ par `HLC` et tombstones datés, bi-transport symétrique — soit **sans serveur** sur Google Drive / OneDrive / Android SAF (Snapshots + Deltas par appareil + primitives défensives SAF transplantées de la v1), soit sur **serveur externe optionnel PHP/MySQL** avec CORS.
- **Double distribution 100 % autonome :** **PWA installable** (`base: './'`, `sw.js` précachant l'app et les notices `docs/*.html`, compatible GitHub Pages) et **`.apk` Android autonome (`Capacitor`)** avec `android:hasFragileUserData="true"`, sauvegardes visibles dans `Documents/` et double build (GitHub Actions + script local).
- **Performance mobile :** budget RAM borné à **`15–25 Mo`** même au-delà de `1 000 000` d'éléments, virtualisation DOM (`30–80` lignes), registre SVG `<symbol>` unique et gouverneur d'énergie `powerGovernor.ts`.

### 2.6. Garde-fous qualité, gouvernance des règles et trajectoire de réalisation
- **Triptyque de règles sans duplication (« Test des 3 OUI ») :** `REGLES_EVOLUTIONS.md` (méthodologie universelle en 10 phases), `REGLES_CONCEPTION_DEV.md` (invariants techniques/métier propres à Cami), `REGLES_UI.md` (ergonomie, thèmes, contrastes WCAG AA), complétés par les Annexes `1`, `2`, `3` et la Stratégie de bascule.
- **Verrouillage mécanique (`architectureGuard.test.ts` + `node:test`) :** contrôle automatique des plafonds modulaires (`150–400/600` l.), du DAG sans cycle ni import horizontal, de zéro couleur codée en dur hors `src/theme/`, de zéro donnée métier dans `localStorage`, de zéro `eval()`/`new Function()`, des suites de non-régression transplantées (récurrences, SAF, coffre) et d'un **test de parité « Zéro Trace » obligatoire par Brique**.
- **Séquence officielle d'exécution :** `Étape 0 🔒` (Gel `v1.8.0.8`) ➔ `Étape 1` (`Phases 1A–1D` : Remix, archivage `/reference_historique_v1/`, bascule règles `1C`, révision docs `1D`) ➔ `Étape 2` (Look & Feel et verrouillage `REGLES_UI.md`) ➔ `Étape 3` (**`Palier 3A`** Socle + 6 prises Jour 1 ➔ **`Palier 3B`** Parité v1 + `#1` + `.ics`/Email ➔ **`Palier 3C`** Briques `A`–`J`, `55` Templates, Mode Simple & `.apk`) ➔ **`Jalon E.7`** (Mode Expert & Studio Créatif).
