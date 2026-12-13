# Annexe 2 — Spécifications Techniques, Stockage Local-First & Distribution

> **RÔLE DE CE FICHIER (ANNEXE DU FICHIER MAÎTRE `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`) :**
> Ce document formalise l'architecture technique modulaire, le moteur de stockage local décentralisé `SQLite-Wasm + OPFS`, le protocole différentiel `DeltaSync`, la double distribution hors-ligne (PWA + APK Android) et l'optimisation CPU/RAM/Batterie pour petits appareils.
> **Gouvernance :** sans plafond global de lignes (`REGLES_EVOLUTIONS.md §1.3`). Lire intégralement toute section marquée `[Transversal]` applicable au contexte ainsi que chaque section dont la `Portée` correspond au besoin.

---

## Table des matières

- **1. Architecture Modulaire du Code : Micro-Noyau Strict, 6 Compartiments Étanches, 2 Workers & Templates JSON** — *`[Transversal]` Portée : coquille `< 150 l.`, `src/contracts/` (0 octet runtime, dont contrats extensibles), `src/kernel/` (< 15 %, `CommandBus` + `Undo/Redo`), `src/theme/` & `src/ui-kit/` + `FieldRegistry`, `src/i18n/`, `DataWorker` + `ComputeWorker` paresseux, vues/briques en `import()`, 56 templates JSON purs et verrouillage anti-couplage (`architectureGuard.test.ts`)*
- **2. Socle Relationnel Local-First (`SQLite-Wasm + OPFS`) : Magasin Canonique Indépendant du Code & Projections par Carnets** — *`[Transversal]` Portée : `DataWorker` (`opfs-sahpool` sans `COOP/COEP`), 5 briques fixes (`records`, `links`, `spaces` typé par `kind`, `derived_indexes` incluant `derived_field_values`, `sync_journal + media_blobs` multi-médias dont audio/vidéo), `UUIDv7`, `schema_version`, « Unknown-Field Pass-Through », `PRAGMA quick_check`, isolation `owner_carnet_id` / `facets.custom` / `facets.u_<id>`, chiffrement `vault_scope` et adaptation multi-OS*
- **3. Protocole Unifié de Synchronisation Différentielle : `DeltaSync`** — *Portée : journal canonique `sync_journal`, horloges logiques hybrides `HLC`, tombstones datés, fusion champ par champ, exclusion des index dérivés locaux et synchronisation multi-appareils*
  - 3.1. Transport 1 : Sans serveur (Drives virtuels / Android SAF) — *Portée : snapshots périodiques et fichiers de deltas séparés par appareil sur stockage virtuel*
  - 3.2. Transport 2 : Serveur externe optionnel (`PHP / MySQL`) — *Portée : API externe hébergée avec autorisation CORS pour GitHub Pages*
- **4. Double Distribution 100 % Autonome Hors Réseau** — *`[Transversal]` Portée : exécution sans réseau, chemins strictement relatifs `./`, absence de `COOP/COEP` et sauvegarde des données utilisateur*
  - 4.1. Progressive Web App (PWA) — *Portée : Service Worker `sw.js`, manifeste, contraintes GitHub Pages/`< 10 Mo` et précache des notices HTML autonomes*
  - 4.2. Encapsulation Android `.apk` autonome (`Capacitor`) — *Portée : application Android réinstallable hors-ligne, conservation des données, pont capteurs natifs et builds PC/GitHub Actions*
- **5. Stratégie d'Économie CPU, RAM & Batterie sur Petits Appareils** — *`[Transversal]` Portée : rendu virtualisé, gouverneur d'énergie `powerGovernor.ts`, allègement des médias audio/vidéo en OPFS et sobriété énergétique des capteurs*
- **6. Cadre Standard des Modules Indépendants (« Briques ») & Templates d'Archétypes** — *`[Transversal]` Portée : Triptyque universel, renvoi vers les règles normatives (`REGLES_CONCEPTION_DEV.md §4`), application de référence États et cartographie `56 templates ⇄ 10 Briques`*
  - 6.1. Règles générales de création de tout futur Module indépendant (`BriquePlugin`) — *Portée : renvoi en source unique vers `REGLES_CONCEPTION_DEV.md §4.2`*
  - 6.2. Règles générales de création de tout futur Template d'Archétype (`CarnetBlueprint`) & Migration v1 — *Portée : renvoi en source unique vers `REGLES_CONCEPTION_DEV.md §4.3`*
  - 6.3. Application au 1er Module Indépendant (« États personnalisés ») — *Portée : implémentation de référence du module États et de sa sélection*
  - 6.4. Regroupement n°2 — Cartographie `56 templates ⇄ 10 Briques` — *Portée : partage des 10 briques architecturales entre les 56 modèles*
- **7. Persistance Durable des Préférences de Thèmes & Couleurs (`Lot E.2.2`)** — *Portée : table dédiée synchronisée résistant aux mises à jour pour teintes et couleurs de récurrences*
- **8. Connecteurs Web Gratuits Non Figés & Notices HTML Autonomes par Archétype** — *Portée : requêtes optionnelles externes (recettes, plantes) avec repli hors-ligne et documentation HTML autonome*
- **9. Architecture Technique — Passerelle Universelle `.ics` & Presets Destinataires** — *Portée : modules `calendarTransferGateway.ts`, `calendarTransferModal.ts`, générateur RFC 5545 et stockage des listes d'emails*
- **10. Socle Extensible Jour 1 — Création Libre, Multi-Médias (Audio), Capteurs & Moteur Déclaratif « Expert »** — *`[Transversal]` Portée : 6 prises architecturales (`Palier 3A`), contrats `FieldDefinition`/`UserBlueprint`/`UserModuleDefinition`/`FormulaAstNode`/`SensorAdapterContract`, `derived_field_values`, `media_blobs` multi-médias, ponts capteurs PWA/Capacitor et sandbox de calcul AST sans `eval()` dans `ComputeWorker`*

---

## 1. Architecture Modulaire du Code : Micro-Noyau Strict, 6 Compartiments Étanches, 2 Workers & Templates JSON

En symétrie directe avec le Magasin Canonique Indépendant côté données (`§2`), l'application adopte côté code le patron **« Micro-Noyau Strict (< 15 %) + Contrats Zéro-Couplage + 2 Workers Mutualisés + Vues/Briques Étanches (`import()`) + Templates JSON Purs »** (arbitrage `Option B` validé le `13/12/2026`, [`Reflexion §4.1.14`](./Reflexion_Generalisation_Agendas_Universels.md)) :

- **Les 6 compartiments étanches du dépôt Vite unique (zéro dépendance circulaire, zéro import horizontal) :**
  1. **`src/contracts/` *(0 octet en production)* :** exclusivement des types et interfaces TypeScript pures (`Record`, `Link`, `Space`, `BriquePlugin`, `ViewPlugin`, `CarnetBlueprint`, `CommandBus`, ainsi que les contrats extensibles Jour 1 `FieldDefinition`, `SavedViewConfig`, `UserBlueprint`, `UserModuleDefinition`, `FormulaAstNode` et `SensorAdapterContract`, `§10`). Tous les compartiments lisent `src/contracts/` ; **aucun n'importe l'implémentation d'un voisin**.
  2. **`src/kernel/` *(Micro-Noyau ultra-léger < 15 % du bundle de démarrage)* :**
     - *Coquille épurée (`index.html` < 150 lignes) :* strictement limitée au `<head>` (métadonnées, manifeste PWA, polices locales), au conteneur racine vide (`<div id="cami-root"></div>`) et au script d'amorçage (`src/appEntry.ts`). Aucune modale ni menu n'est écrit en dur dans le HTML.
     - *Orchestration aveugle au métier & `Undo / Redo` universel :* gère l'amorçage, le `CommandBus` typé, le registre des slots d'interface, le cycle `mount()`/`unmount()` et le chargement dynamique `import()`. Toute mutation utilisateur passant par une commande atomique enregistre automatiquement son inverse dans une pile locale d'annulation (**`Undo / Redo` natif sur 30 actions de session**, `Ctrl+Z` / `Ctrl+Y` et bouton discret *Annuler* dans la notification — [`REGLES_UI.md §3.4`](./REGLES_UI.md)). **Le noyau ignore totalement l'existence et le code des 56 Templates et des 10 Briques.**
  3. **`src/data-engine/` *(exécuté dans `DataWorker` — Worker n°1 permanent)* :** propriétaire exclusif de `SQLite-Wasm + OPFS`, du Magasin Canonique (`records`, `links`, `spaces`, `derived_indexes`), de `DeltaSync` (`sync_journal`) et des médias OPFS/SAF. Filtre, trie et pagine directement dans SQLite et **ne renvoie au fil d'affichage UI que la tranche virtualisée visible (`30` à `80` lignes max)** afin de proscrire toute latence de sérialisation.
  4. **`src/compute/` *(exécuté à la demande dans `ComputeWorker` — Worker n°2 paresseux)* :** rassemble les moteurs de calcul purs et sans DOM déportés hors du fil d'affichage uniquement lorsqu'ils sont sollicités (récurrences hiérarchiques sur plusieurs années, moteur financier exact aux centimes, simulateur patrimonial, chiffrement `PBKDF2 / AES-GCM`, compression ZIP `DeflateRaw`, vignettes image/vidéo `OffscreenCanvas`, scan caméra ISBN/EAN, et futur évaluateur déclaratif AST `formulaEngine.ts` du Mode Expert). **Dort à `0 Mo` de RAM tant qu'il n'est pas appelé.** *(Maximum strict de 2 Workers mutualisés : interdiction d'instancier un Worker ou une iframe par Brique afin de préserver la RAM et la batterie mobile.)*
  5. **`src/renderer/`, `src/views/`, `src/theme/`, `src/ui-kit/` & `src/i18n/` *(Rendu Universel TS DOM pur, Vues, CSS natif & Dictionnaire i18n)* :**
     - *Socle UI sans framework (`TypeScript pur + DOM natif`, `0` framework — ni React, ni Preact) :* `UniversalRenderer` lit le registre déclaratif `spaces` pour monter le sélecteur, le cartouche `[ Icône Clay 3D + Nom ]` (ou l'Écran d'Accueil s'il n'existe aucun Carnet) et générer les formulaires/filtres via un **`FieldRegistry` unique** (partagé entre les 56 Templates, les champs personnalisés du Mode Simple et les futurs Modules Expert) ; chaque vue (`Liste WBS`, `Journée`, `Semaine`, `Mois`, `Année`, `Kanban`, `Galerie`, `Finances`) est un chunk autonome `ViewPlugin` chargé à la volée via `import()`, garantissant `0 Ko` de runtime ajouté et un contrôle chirurgical « Zéro Trace » (`mount()`/`unmount()`).
     - *Couche unique Design Tokens en CSS natif pur & 6 Primitives UI (`src/theme/*.css` + `src/ui-kit/`, zéro Tailwind — [`REGLES_UI.md §2.4`](./REGLES_UI.md)) :* toutes les Vues et Briques consomment exclusivement les variables CSS sémantiques (`--cami-surface`, `--cami-ink`, `--cami-accent`, etc.) et les 6 primitives UI partagées (Modale `×`/`Échap`, Bouton, Champ, Carte, Badge, Barre d'actions), garantissant la cohérence des 4 thèmes (`Léger`, `Sombre`, `Lot E.2.2`), des contrastes WCAG AA, de l'impression A4 et des exports HTML autonomes sur les 56 Carnets.
     - *Préparation multi-langues légère (`src/i18n/fr.json` + helper `t()` ~30 lignes, zéro librairie externe) :* tous les libellés d'interface passent par `t('cle')` dès la ligne 1, verrouillant mécaniquement le vocabulaire métier (« élément / sous-élément / Carnet ») sans exposer aucun sélecteur de langue tant que seul le français est actif (`REGLES_UI.md §1.3`).
  6. **`src/briques/` *(10 Briques étanches)* & `src/templates/` *(56 Manifestes déclaratifs JSON purs)* :**
     - *Frontière Socle Commun vs 10 Briques :* le socle permanent couvre l'arborescence WBS, les **7 Statuts système verrouillés**, les récurrences, médias OPFS/SAF + vignettes, filtres/tris/Regex, Annuaire universel (avec Email), coffre chiffré et passerelle `.ics` ; les **10 Briques Satellites (`A` à `J`, `§6.4`)** se chargent à la demande (`import()`) avec **interdiction mécanique absolue d'import croisé entre deux Briques** (elles coopèrent exclusivement via `records`, `links` et le `CommandBus`).
     - *56 Templates en données JSON pures (`0` octet JS au démarrage) :* chaque archétype (`CarnetBlueprint`) est un manifeste JSON déclaratif chargé uniquement à l'ouverture du sélecteur de création ou de sa notice ; un **Carnet** ne possède aucun code propre (simple configuration dans `spaces` assemblant 1 manifeste + N briques actives + 1 vue active).
- **Arborescence DAG stricte & Garde-fous automatisés (`architectureGuard.test.ts`) :**
  - *Orientation stricte :* `src/contracts/` ➔ (`src/i18n/` | `src/theme/` | `src/ui-kit/` | `src/data-engine/` | `src/compute/` | `src/kernel/` | `src/renderer/` | `src/views/` | `src/briques/` | `src/templates/*.json`) ➔ `src/appEntry.ts` *(avec verrouillage mécanique : zéro cycle, zéro import horizontal entre Briques ou entre Vues, zéro import des Briques/Templates depuis `src/kernel/` ou `src/renderer/`)*.
  - *Plafonds directeurs équilibrés (sans micro-fragmentation artificielle) :* `150` à `400` lignes par module (`450–600` l. si cohérence logique).
  - *Garde-fous automatisés dès le démarrage :* contrôle DAG anti-cycles, anti-imports horizontaux et plafonds de taille, **interdiction mécanique de toute couleur codée en dur hors `src/theme/` et de toute donnée métier dans `localStorage` (hors micro-cache visuel `<= 3` clés)**, tests unitaires rapides en `node:test` de chaque moteur pur (`src/compute/`, `src/data-engine/`, `src/briques/`), suites de non-régression historiques (dates, récurrences, SAF, fusion 3-voies, coffre) et **test automatisé de parité « Zéro Trace » obligatoire par brique**.

---

## 2. Socle Relationnel Local-First (`SQLite-Wasm + OPFS`) : Magasin Canonique Indépendant du Code & Projections par Carnets

L'application abandonne à la fois le stockage brut en `localStorage`/JSON monolithique **et** le couplage DDL de tables physiques créées par Carnet ou par Brique, au profit d'un **Magasin Canonique de Données 100 % indépendant du code applicatif** (arbitrage `Option 2` validé le `13/12/2026`, [`Reflexion §4.1.13`](./Reflexion_Generalisation_Agendas_Universels.md)), répliqué intégralement sur chaque appareil dans un moteur relationnel local standardisé :

- **Exécution hors fil d'affichage & Duplication locale hors-ligne :** SQLite compilé en WebAssembly s'exécute dans le Worker permanent dédié (**`DataWorker`**, `src/data-engine/`) et maintient sur l'appareil la **réplique complète matérialisée** du magasin canonique, garantissant une exécution à **0 ms de latence**, une pagination stricte vers l'UI (`30`–`80` lignes), une interface fluide à 60 fps et une autonomie totale en mode avion.
- **Système de fichiers OPFS (`opfs-sahpool`) — Identique sur PC *(Windows, macOS, Linux)* & Mobile *(Android, iOS)* :**
  - Utilisation du pilote `opfs-sahpool` (SyncAccessHandle Pool) qui ne nécessite ni `SharedArrayBuffer` ni en-têtes serveurs `COOP/COEP`, compatible nativement sur Chrome/Edge/Brave, Firefox (`111+`) et Safari (`15.2+` macOS & iOS).
  - **Indispensable pour GitHub Pages :** ce choix permet à l'application de fonctionner sur un sous-dossier statique GitHub Pages tout en maintenant pleinement opérationnelles les popups OAuth2 (Google Drive, OneDrive).
- **Verrouillage multi-onglets, Mode Privé/Incognito borné, Pérennité & Performance multi-Carnets :**
  - *Multi-onglets simultanés (fréquent sur PC) :* coordination stricte par **`navigator.locks` (Web Locks)** + **`BroadcastChannel`** garantissant qu'un seul onglet leader écrit dans `opfs-sahpool` à la fois (zéro corruption SQLite ; un second onglet détecte l'onglet actif et propose *« Basculer l'édition sur cet onglet »*).
  - *Mode Privé / Incognito (quand OPFS est refusé ou restreint par le navigateur) :* **pas de chargement massif en RAM / `IndexedDB`** (blocage du téléchargement automatique des `media_blobs` lourds et des archives complètes, plafond mémoire strict `~10–15 Mo` pour SQLite en mémoire afin de prévenir tout `QuotaExceededError` ou crash mobile) ; affichage d'un **bandeau permanent** recommandant une fenêtre normale (ou un dossier local/Drive si disponible) tout en autorisant une *« Session temporaire légère »* avec bouton `Exporter (.zip)` / `Synchroniser` direct et garde-fou **`beforeunload`** sur modifications non exportées.
  - *Pérennité hors purge navigateur :* activation de `navigator.storage.persist()` contre l'éviction automatique, complétée par la synchronisation `DeltaSync` (dossier local PC, Drives virtuels, serveur PHP) et les exports `.zip` ouverts (l'OPFS restant effacé si l'utilisateur vide manuellement toutes les données de sites).
  - *Performance :* indexation SQL B-Tree globale unique (`(owner_carnet_id, start_at)`, `(start_at)`, `(parent_id)`, `(status_code)`) + recherche plein texte `FTS5` : les vues fusionnées multi-Carnets, la recherche globale et les liens croisés s'exécutent en **1 seule requête SQL (`< 5 ms`)** au lieu de `UNION ALL` dynamiques, avec une consommation RAM bornée entre **15 et 25 Mo** même avec **1 000 000 d'éléments archivés à vie**.
- **Contrat du Magasin Canonique Indépendant (`CanonicalDataStoreContract`) — 5 briques de stockage fixes et pérennes :**
  Même si l'application passe de `56` à `200` archétypes de Carnets, le schéma physique SQL ne change jamais ; les Carnets et les Briques ne possèdent **aucune table SQLite dédiée** et opèrent comme des **projections déclaratives** sur ces 5 structures universelles (garantissant une **restauration intégrale à 100 % après suppression et réinstallation** et une lisibilité pérenne des données sans le code de l'application) :
  1. **`records` *(table canonique unique des entités et éléments)* :** regroupe toutes les fiches métier et entités transversales identifiées par **`UUIDv7`** *(128 bits préfixé par le temps : zéro collision multi-appareils hors-ligne et écritures B-Tree séquentielles rapides)*, dotées d'un `schema_version` et de **colonnes cœur strictement typées et indexées** (`id`, `owner_carnet_id` — `NULL` pour les entités transversales partagées comme l'Annuaire `shared_catalogs`, les devises, les catégories communes ou les presets `.ics` —, `parent_id` pour l'arborescence WBS, `kind`, `title`, `start_at`, `end_at`, `status_code` parmi les 7 statuts système verrouillés, `vault_scope`, `hlc_updated`, `deleted_at` pour les suppressions douces *tombstones*) + une colonne JSONB/JSON auto-descriptive et versionnée **`facets`** strictement cloisonnée par `brique_id` *(ex. `facets.etats`, `facets.finance` avec montants entiers exacts aux centimes, `facets.stock`, ainsi que **`facets.custom`** indexé par `field_id` UUIDv7 pour les champs personnalisés d'un Carnet et **`facets.u_<module_uuid>`** pour les futurs Modules déclaratifs utilisateur, `§10`)*.
  2. **`links` *(graphe relationnel natif inter-entités et inter-Carnets)* :** table unique de liens typés identifiés en **`UUIDv7`** (`id`, `source_id`, `target_id`, `relation_type`, `meta`, `hlc_updated`, `deleted_at`) matérialisant sans aucune duplication de donnée les liens entre un élément, un Contact de l'Annuaire, un Bien physique (ex. *Voilier*), une Recette et un article de *Courses*, ou deux Carnets distincts ; convertir une *Idée* (`#3`) en *Projet* (`#4`) ou *Échéance* (`#1`) devient une simple mise à jour atomique sans copie destructive.
  3. **`spaces` *(registre déclaratif typé par `kind` : Carnets, Modèles personnels, Modules utilisateur, catalogues & préférences)* :** conserve en documents de configuration déclaratifs (`UUIDv7` + `schema_version` + colonne `kind` parmi `'carnet'`, `'user_blueprint'`, `'user_module'`, `'shared_catalog'`, `'app_global_preferences'`) indépendants du code :
     - la définition de chaque Carnet (`kind = 'carnet'`, ex-`carnet_registry` & `carnet_<id>_meta` : titre libre, Template d'origine, icône Clay 3D, liseré, régime temporel, `enabled_modules`, champs personnalisés `custom_fields`, vues sauvegardées `saved_views` et paramètres propres issus du découplage des **26 réglages historiques**, [`Inventaire_Elements_Codes_En_Dur_Et_Parametrage.md`](./Inventaire_Elements_Codes_En_Dur_Et_Parametrage.md)) ;
     - les **Modèles personnels (`kind = 'user_blueprint'`)** créés en Mode Simple ou Expert, et les **Modules déclaratifs utilisateur (`kind = 'user_module'`)** créés en Mode Expert (`§10`) ;
     - les **catalogues transversaux partagés (`kind = 'shared_catalog'`)** *(référentiels de rôles, catégories communes, devises, presets `.ics`, barèmes d'apports en nature)* ;
     - les **préférences globales d'application et d'appareils (`kind = 'app_global_preferences'`)** *(thème actif, personnalisations de teintes et couleurs de récurrences par thème `Lot E.2.2`, profils d'affichage par format d'appareil sur Apple iOS/macOS, Windows, Linux et Android, options de synchro, consentements capteurs par appareil et métadonnées du coffre chiffré `PBKDF2 / AES-GCM`)*. **Exception micro-cache anti-flash (`localStorage`) :** au maximum `3` clés purement visuelles et jetables (`theme`, teinte d'accentuation `Lot E.2.2`, densité d'affichage) sont autorisées en miroir synchrone au démarrage pour éviter tout flash avant l'éveil de `DataWorker`, et sont **systématiquement resynchronisées depuis `app_global_preferences`** dès que SQLite répond ; zéro donnée métier ni identifiant dans `localStorage`.
  4. **`derived_indexes` *(index matériels et vues de performance 100 % locaux, jetables et reconstructibles)* :** index SQL spécialisés (`FTS5` plein texte, tables/index projetés pour les balances financières en centimes `INTEGER`, calendriers multi-Carnets, filtres de briques actives, et table générique **`derived_field_values`** indexant les champs personnalisés filtrables/triables et les résultats pré-calculés des futures formules Expert) recalculés automatiquement en local sur l'appareil depuis `records` et `links`, **jamais synchronisés**, garantissant vitesse maximale (`< 5 ms`) et zéro dérive entre appareils.
  5. **`sync_journal` & `media_blobs` *(journal canonique d'opérations & magasin binaire multi-médias hors-ligne)* :**
     - **`sync_journal` :** journal immuable d'opérations atomiques estampillées par **Horloge Logique Hybride (`HLC`)** et agnostique du code applicatif, servant de source unique au moteur `DeltaSync` pour la réplication multi-appareils ;
     - **`media_blobs` :** métadonnées universelles (`id` UUIDv7, `sha256`, `media_kind` `'image' | 'audio' | 'video' | 'document'`, `mime_type`, `byte_size`, `duration_ms`, `thumbnail_blob_id`, `vault_scope`) pointant vers les binaires bruts complets et vignettes légères (`~10 Ko`) conservés **strictement hors SQLite** dans l'OPFS / dossier virtuel SAF `medias/`, répliqués en tant que fichiers binaires indépendants.
- **Règles d'isolation « Zéro Trace », tolérance de version croisée, intégrité & chiffrement sélectif :**
  - *Suppression volontaire d'un Carnet :* purge exclusivement les lignes de `records` portant `owner_carnet_id = <id>`, leurs liens rattachés dans `links`, leurs médias orphelins et l'entrée correspondante dans `spaces`, **en sanctuarisant les entités transversales (`owner_carnet_id IS NULL` / `shared_catalogs`), `app_global_preferences` et tous les autres Carnets**.
  - *Désinstallation d'une Brique (`Option B`) :* supprime en une transaction atomique la clé `facets.<brique_id>` sur les enregistrements du Carnet concerné et détruit sa projection locale dans `derived_indexes`, ne laissant **strictement aucune trace** tout en préservant intactes les autres briques actives.
  - *Tolérance de version croisée (« Unknown-Field Pass-Through ») & Auto-vérification d'intégrité :* un appareil exécutant une version antérieure préserve intégralement et réémet sans jamais les effacer les champs ou facettes inconnus créés par une version plus récente (`schema_version`) ; au démarrage et avant toute migration de schéma, `DataWorker` exécute un contrôle silencieux **`PRAGMA quick_check`** et crée automatiquement une copie de sécurité locale dans l'OPFS avant migration.
  - *Chiffrement ciblé par Carnet sensible (`#7 Santé`, `#21 Cadeaux` sous PIN) :* chaque enregistrement et média sensible peut être encapsulé dans une enveloppe `AES-GCM` identifiée par son `vault_scope` / `owner_carnet_id`, isolant cryptographiquement les données privées sans casser le magasin unifié.

---

## 3. Protocole Unifié de Synchronisation Différentielle : `DeltaSync`

Le moteur de synchronisation s'appuie exclusivement sur le journal canonique local d'opérations atomiques indépendant du code (**`sync_journal`**, remplaçant l'ancien terme `sync_outbox` ; les `derived_indexes` locaux ne sont jamais transmis). Chaque opération est identifiée par **`UUIDv7`** et ordonnée par une **Horloge Logique Hybride (`HLC`, ~20 lignes)** immunisée contre les décalages d'horloge système : la **fusion champ par champ** réconcilie automatiquement deux modifications distinctes effectuées hors-ligne sur deux appareils sans faux conflit, tandis que les **tombstones datés (`deleted_at`, purgés seulement après compaction de snapshot)** empêchent toute résurrection fantôme d'éléments supprimés. Un protocole unique bi-transport garantit la continuité absolue du travail hors réseau et en ligne :

```
[ Opérations canoniques (records/links/spaces) ] ➔ [ sync_journal local ] ➔ [ Réplique SQLite-Wasm OPFS + derived_indexes ]
                                                            │
                                          ┌─────────────────┴─────────────────┐
            ▼                                     ▼
   Transport 1 : Sans Serveur            Transport 2 : Serveur Externe
   (Drives virtuels / Android SAF)       (Serveur PHP / MySQL optionnel)
   - Snapshots consolidés (.pack)        - Script unifié api_sync.php
   - Fichiers de Deltas par appareil     - Authentification sécurisée
     (deltas/dev_<id>.jsonl)             - En-têtes CORS autorisant Pages
```

### 3.1. Transport 1 : Sans serveur (Drives virtuels / Android SAF)
- Adapté aux utilisateurs sans hébergement web (Google Drive, OneDrive, dossier partagé local, carte SD).
- **Zéro conflit multi-appareils :** chaque appareil écrit exclusivement dans son propre fichier de deltas incrémental (`deltas/dev_<id_appareil>.jsonl` en mode append-only).
- **Snapshots consolidés :** création périodique d'archives compactes (`base_active.pack` et `archive_YYYY.pack`) permettant de restaurer l'intégralité d'un Carnet sur un nouvel appareil sans rejouer des millions de deltas.
- **Compatibilité Android SAF :** utilisation exclusive des primitives défensives de `src/storageEngine.ts` (`readSafCompatibleBytes`, `openSafCompatibleWritable`) surmontant les limitations du framework SAF d'Android.

### 3.2. Transport 2 : Serveur externe optionnel (`PHP / MySQL`)
- Pour les utilisateurs disposant d'un hébergement mutualisé ou dédié.
- Script d'API unifié `api_sync.php` branché sur la même table de deltas avec schéma MySQL symétrique.
- En-têtes CORS stricts autorisant le domaine GitHub Pages de l'utilisateur.

---

## 4. Double Distribution 100 % Autonome Hors Réseau

L'application garantit une utilisation et une réinstallation complètes même en mode avion sans connexion :

### 4.1. Progressive Web App (PWA)
- Fichier Service Worker pré-mis en cache (`public/sw.js`) couvrant 100 % des assets compilés dans `dist/` ainsi que les documentations HTML autonomes (`docs/mode-d-emploi.html` et futures notices), téléchargées et mises à jour automatiquement uniquement si nécessaire lors des mises à jour de l'application.
- Manifeste PWA complet (`manifest.webmanifest`) permettant l'installation sur smartphone et PC (Apple iOS/macOS, Windows, Linux, Android).
- Chemins strictement relatifs (`base: './'` dans `vite.config.ts`), interdiction d'en-têtes `COOP/COEP` (préservation OAuth2 sur GitHub Pages) et respect de la limite Git `< 10 Mo` par fichier.

### 4.2. Encapsulation Android `.apk` autonome (`Capacitor`)
- Protection anti-désinstallation accidentelle : drapeau `android:hasFragileUserData="true"` dans le manifeste Android pour conserver les données internes en cas de manipulation involontaire.
- Stockage externe visible : copies de sauvegarde automatiques dans `Documents/Mes-agendas_autonomes`.
- Double chaîne de compilation avec clé de signature unique (`keystore.jks`) partagée :
  1. *Automatique en ligne :* workflow gratuit GitHub Actions (`.github/workflows/build-android-apk.yml`) publiant l'`.apk` signé dans GitHub Releases.
  2. *Sur votre PC en 1 commande :* script `npm run build:apk` (`scripts/buildAndroidApk.ts`) générant le fichier `.apk` dans `dist_apk/` (exclu de Git).

---

## 5. Stratégie d'Économie CPU, RAM & Batterie sur Petits Appareils

1. **Virtualisation DOM :** seules les lignes ou cartes visibles dans le viewport de l'utilisateur sont injectées dans le DOM ; les listes de milliers d'éléments ne surchargent jamais le moteur de rendu.
2. **Gouverneur d'énergie (`powerGovernor.ts`) & Sobriété capteurs :** détection du niveau de batterie et du profil de l'appareil (`navigator.getBattery()`, mémoire matérielle) pour réduire automatiquement les animations, espacer les cycles de vérification de synchro et proscrire tout polling capteur continu énergivore (lecture à la demande ou compteurs cumulatifs OS/Health Connect uniquement).
3. **Magasin des médias complets *(Images, Audio, Vidéo, Documents)* & Vignettes légères dans l'OPFS :** les photos, notes vocales/audio (`Opus/WebM` ou `AAC/M4A`), vidéos courtes et documents attachés sont stockés sous forme binaire brute hors SQLite dans l'OPFS (ou sous-dossier virtuel SAF `medias/`), garantissant une **disponibilité totale 100 % hors-ligne** et une réplication fiable par fichier binaire indépendant via `DeltaSync`. Les vignettes optimisées (`~10 Ko`) sont générées à l'import dans `ComputeWorker` ; les flux audio/vidéo et originaux pleine résolution ne sont chargés qu'à la lecture avec **révocation systématique des `Blob URL` au `unmount()`** afin de maintenir la RAM dans `15–25 Mo`.
4. **Registre unique vectoriel :** factorisation de tous les symboles d'icônes SVG dans un registre `<symbol>` unique, évitant la duplication de nœuds DOM.

---

## 6. Cadre Standard des Modules Indépendants (« Briques ») & Templates d'Archétypes

Afin de préserver la légèreté du code, l'indépendance totale des données et la liberté pour chaque utilisateur d'activer uniquement les outils utiles à son Carnet, chaque Template et chaque Carnet repose sur un **Triptyque Universel** indissociable — **1. Schéma déclaratif** *(modèle d'origine + surcharges utilisateur stockés dans `spaces`)*, **2. Briques Modulaires actives** *(`enabled_modules` sélectionnables dans `#modal-modules-selection`)*, **3. Projections canoniques cloisonnées** *(enregistrements `records` rattachés par `owner_carnet_id`, liens typés `links`, facettes isolées `facets.<brique_id>` et index locaux `derived_indexes`)* — complété par les contrats ci-dessous.

### 6.1. Règles générales de création de tout futur Module indépendant (`BriquePlugin`)
- **Source unique de vérité :** l'ensemble des règles normatives impératives de création, de cycle `mount()`/`unmount()` « Zéro Trace », de purge chirurgicale `Option B`, de transfert inter-Carnets (`detecterUsageDansDonnees` & `preparerDestinationAvantTransfert`), d'audit pré-récupération des anciens Carnets, de confidentialité par défaut et de gestion des presets est consigné dans **[`REGLES_CONCEPTION_DEV.md §4.2`](./REGLES_CONCEPTION_DEV.md)**.

### 6.2. Règles générales de création de tout futur Template d'Archétype (`CarnetBlueprint`) & Migration v1
- **Source unique de vérité :** l'ensemble des règles normatives d'unicité métier, d'assemblage déclaratif JSON (`CarnetBlueprint`/`CarnetInstance`), de notice particulière obligatoire et d'isolation du module de migration historique `carnet1LegacyMigrator.ts` est consigné dans **[`REGLES_CONCEPTION_DEV.md §4.3`](./REGLES_CONCEPTION_DEV.md)**.

### 6.3. Application au 1er Module Indépendant (« États personnalisés »)
- **Séparation socle / module :**
  - **Socle permanent (hors modules) :** les **7 Statuts système verrouillés** (`Activé`, `Nouveau`, `En attente`, `Bloqué`, `Reporté`, `Terminé`, `Supprimé`), leur table `refTables.statuts`, leur gestion complète dans `#modal-parametres`, le critère de couleur et les statuts de départ/récurrence demeurent toujours actifs.
  - **1er Module indépendant (`etats_personnalises`) :** gère exclusivement la table libre `refTables.etats` (modèles prêts à l'emploi + modèle `Vierge`), les champs optionnels `AgendaElement.etat` / `etatId`, les réglages `enabled_modules` / `etats_template_id`, le bouton dédié dans `#modal-parametres`, la nouvelle modale autonome `#modal-etats`, le sélecteur dans l'éditeur d'élément et le badge `.badge-element-etat` affiché juste à gauche de `.badge-element-status`.
- **Cycle de vie et rétrocompatibilité :**
  - *Agendas existants :* migration douce vers `Activé`/`Bloqué` sans doublon ; module activé si des libellés non système existaient déjà (migrés vers `refTables.etats`), désactivé sinon.
  - *Désactivation / Changement de modèle :* **double confirmation** obligatoire avant purge complète des données d'états (`etats`, `etat`, `etatId`) ou fusion/écrasement d'un modèle existant.
  - *Propriétés financières :* `solde_du`, `gratuit`, acomptes et intérêts restent portés par les briques financières des archétypes concernés, totalement découplés de ce module.

### 6.4. Regroupement n°2 — Cartographie par Briques Fonctionnelles Architecturales (`56 templates ⇄ 10 Briques`)
Afin d'éviter 56 développements isolés, chaque archétype de l'`ANNEXE_1 §1` résulte de l'assemblage déclaratif d'un socle commun (`WBS`, `7 Statuts`, `Médias OPFS`, `Annuaire`, `.ics`) et des **10 Briques réutilisables** ci-dessous (les 56 fiches restent des définitions initiales à approfondir individuellement avant codage) :
1. **Brique A — Temps, Collisions & Tampons (`9` templates) :** `#1` Carnet d'échéances, `#12` Fêtes, `#19` Voyages *(fuseaux)*, `#27` Congés/RTT, `#28` Bénévolat, `#32` Flotte partagée, `#34` RDV Clientèle *(temps tampon)*, `#36` Gîtes *(anti-collision + battement)*, `#42` Planning d'équipe/Astres.
2. **Brique B — Cycles Hybrides Date / Compteur & Alertes (`10` templates) :** `#10` Entretien Maison/Auto, `#11` Abonnements Foyer, `#16` Jardin/Plantes, `#17` Habitudes, `#20` Animaux/Vétérinaire, `#23` Révisions Espacées *(J+1…J+60)*, `#24` Sport & Usure matériel, `#45` Sécurité/EPI/Habilitations, `#47` Échéances Fiscales/Assurances TPE, `#52` Contrats Entretien Clientèle.
3. **Brique C — Stock Quantifié, Seuils Mini, FIFO/DLC & Réassort (`7` templates) :** `#13` Cuisine/Anti-Gaspi, `#14` Courses, `#25` Cave/Bocaux *(FIFO)*, `#30` Stock Atelier/Camionnette, `#40` Fournisseurs, `#44` Traçabilité Hygiène/HACCP, `#50` Lots de Production/Récoltes.
4. **Brique D — Catalogue, Scan Caméra (ISBN/EAN) & Prêts / Consignation (`4` templates) :** `#2` Bibliothèque/Objets, `#18` Valises/Checklists *(reset 1 clic)*, `#37` SAV Comptoir & Courtoisie, `#49` Dépôt-Vente & Consignation.
5. **Brique E — Pipelines d'Avancement / Module « États personnalisés » (`10` templates) :** `#4` Projets/Chantiers (`WBS`), `#8` Achats/Ventes occasion, `#15` Garanties/Litiges perso, `#29` Interventions/Chantiers pro, `#33` Éditorial, `#35` Commandes Sur-Mesure, `#39` Prospects, `#41` Sous-Traitants *(dépendances)*, `#51` Photo/Livrables, `#56` Réclamations/Sinistres pro.
6. **Brique F — Moteur Financier Exact (Centimes, Acompte, Km, Patrimoine) (`6` templates) :** `#5` Comptes & Patrimoine, `#6` Comptes entre Amis, `#9` Locations Particuliers, `#31` Devis/Factures/Relances TPE, `#48` Notes de Frais & Km, `#55` Bons Cadeaux & Avoirs.
7. **Brique G — Rotation Équitable, Alternance & Tournées Multi-Sites (`5` templates) :** `#22` Ménage/Corvées tournantes, `#26` Garde alternée/Aidants, `#38` Marchés/Foires, `#53` Conciergerie Multi-Sites, `#54` Livraisons locales/Consignes.
8. **Brique H — Jauge d'Inscrits & Chrono / Forfaits d'Heures (`2` templates) :** `#43` Pointage & Forfaits d'heures prépayés, `#46` Formations & Émargement *(mutualise la jauge de `#28` et le chrono de `#24`)*.
9. **Brique I — Capture Libre, Matrice Relationnelle & Coffre Chiffré (`3` templates) :** `#3` Idées & Notes *(convertisseur inter-types)*, `#7` Santé *(Coffre AES-GCM)*, `#21` Cadeaux Anti-Doublon *(Matrice Personne × Occasion + PIN)*.
10. **Brique transverse J — Exports & Documents HTML A4 Autonomes :** devis/factures (`#31`), fiches chantier (`#29`), émargement (`#46`), bordereaux (`#49`), fiches transmission (`#26`), états de lieux (`#9`), notices templates.

---

## 7. Persistance Durable des Préférences de Thèmes & Couleurs (`Lot E.2.2`)

- **Existant :** le thème actif (`AppState.parametres.theme`) est déjà sauvegardé dans la table `parametres` de chaque Carnet (JSON / `.zip`), et non dans le seul `localStorage`.
- **Évolution prévue (`Lot E.2.2`, différé au `Palier 3C`) :** les réglages globaux de teinte d'accentuation et de couleur des occurrences d'éléments récurrents (stockés **par thème**) sont enregistrés dans la section globale synchronisée **`app_global_preferences`** de `spaces` (`ANNEXE_2 §2`, + `index_agendas.json` en schéma v1, archives `.zip` et dossier Drive/SAF), garantissant leur conservation après mise à jour comme après suppression/réinstallation de l'application.

---

## 8. Connecteurs Web Gratuits Non Figés & Notices HTML Autonomes par Archétype

- **Annuaire de connecteurs configurables (zéro dépendance figée) :** les sources en ligne pour les propositions de recettes (`Cuisine`) et l'identification/pré-remplissage botanique par nom ou photo (`Plantes`) sont décrites dans un registre éditable par l'utilisateur (ordre de priorité, bascule automatique sur source suivante si une API change ou disparaît, cache local SQLite/OPFS des fiches importées).
- **Flux inter-Carnets `Cuisine ⇄ Courses` :** échanges atomiques par lot (détection par rayon alimentaire configurable) via `links` sans duplication de code entre templates.
- **Notices particulières de templates :** contenus embarqués hors-ligne pour la modale de 1ʳᵉ ouverture et générés en fichiers HTML 100 % autonomes (`docs/*.html`, à l'image de `docs/mode-d-emploi.html`), mis à jour uniquement si modifié au build, précachés par `sw.js` et ouverts dans un nouvel onglet depuis `Menu Principal ➔ Documentation`.

---

## 9. Architecture Technique — Passerelle Universelle `.ics` & Presets Destinataires

Conformément au cadre modulaire (`§6`) et à la règle de légèreté du graphe DAG (`src/domain/ ➔ src/storage/ ➔ src/ui/`), la passerelle `.ics` (**reportée au `Palier 3B`** de la nouvelle implantation, à adapter aux modules neufs de la Mère Déclarative) est isolée en deux sous-modules courts (`< 400` lignes chacun) sans aucune dépendance externe :

- **Domaine pur (`src/domain/calendarTransferGateway.ts`, `< 400 l.`) :**
  - *Contrats TypeScript extensibles :* `CalendarTransferRecipientPreset` (`{ id, name, personIds, freeEmails }`) et `CalendarTransferConfig` (`{ defaultIncludeDescription, defaultIncludeNotes, savedRecipientPresets, futureMapping? }`) rattachés à `Parametres.calendar_transfer_config` (champ optionnel, **zéro changement de `STORAGE_SCHEMA_VERSION`** `'1.7.1.7'`, et stockés dans `spaces` — `shared_catalogs` / configuration du Carnet — sur le socle `v2`). Le modèle est prêt à accueillir ultérieurement les champs personnalisés et les 4 régimes temporels (`E.3` : horaire strict, journée, multi-jours, intemporel) ainsi que `VTODO`/`VALARM` sans exposer aucun contrôle grisé prématuré dans l'UI actuelle.
  - *Conformité stricte RFC 5545 :* fins de ligne `\r\n`, pliage à **75 octets UTF-8** (sûr sur accents et emojis), échappement `\\` / `\,` / `\;` / `\n`, `UID` déterministe (`${agendaId}-el-${id_element}` ou suffixe occurrence virtuelle pour éviter les doublons à la réimportation Google Calendar), `DTEND;VALUE=DATE` exclusif (`date + 1 jour`), `ATTENDEE;CN=...;RSVP=TRUE:mailto:...`.
  - *Helpers purs testables :* parsing multi-emails (séparateur espace, tolérance virgule/point-virgule) avec validation et dédoublonnage insensible à la casse, concaténation avec séparateur `────────────────────`, CRUD immuable des presets de destinataires et parseur défensif 100 % rétrocompatible avec les anciens agendas JSON/ZIP.
- **Interface & Câblage UI (`src/ui/modals/calendarTransferModal.ts`, `< 400 l.`) :**
  - *Composant vectoriel dédié :* ajout de l'icône Clay 3D satinée `'73B'` dans `src/ui/core/clay3dIcons.ts` (carte cyan/turquoise + flèche diagonale d'envoi sortant, distincte de `'38B'`/`'42B'`, zéro emoji ni grille calendrier), rendue en bouton icône-seul (`>= 44×44 px`, `title` + `aria-label`, zéro `scale()`) dans `#selection-action-bar` et `#modal-element`.
  - *Isolation & économie :* `#btn-element-calendar-transfer` et `#btn-bulk-calendar-transfer` sont câblés directement depuis `calendarTransferModal.ts`, évitant toute surcharge des contrôleurs d'édition et respectant le plafond de `src/ui/bootstrapApp.ts` (`< 950` lignes en v1, `REGLES_PROJET.md §2.2`).
  - *Persistance synchronisée :* les listes enregistrées de destinataires sont conservées en stockage synchronisé (`spaces` — `shared_catalogs` / configuration du Carnet — en cible v2 ; `AppState.parametres.calendar_transfer_config` en schéma v1), jamais en `localStorage` volatile.

---

## 10. Socle Extensible Jour 1 — Création Libre, Multi-Médias (Audio), Capteurs & Moteur Déclaratif « Expert »

Pour permettre l'implantation naturelle du **Mode Simple** (`Palier 3C`) puis le branchement sans refonte du **Mode Expert** (`Jalon E.7`) spécifiés dans [`ANNEXE_1 §8`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md) et encadrés par [`REGLES_CONCEPTION_DEV.md §4.4`](./REGLES_CONCEPTION_DEV.md), **6 prises architecturales légères** sont intégrées dès le **`Palier 3A`** :

1. **Contrats déclaratifs unifiés dans `src/contracts/` (`0 octet` runtime) :**
   - `FieldDefinition` : `{ field_id: UUIDv7, kind: 'text' | 'multiline' | 'integer' | 'decimal' | 'money_cents' | 'date' | 'datetime' | 'boolean' | 'select' | 'multiselect' | 'rating' | 'contact_ref' | 'record_ref' | 'url_email_tel' | 'media_ref' | 'sensor_reading' | 'computed', label, unit?, options?, media_subtypes?, sensor_binding?, formula_ast?, validation?, visible_if?, required?, show_in_list?, filterable?, sortable? }`. L'identifiant `field_id` est **immuable** et distinct de `label`.
   - `SavedViewConfig` : `{ view_id, name, view_plugin_id, visible_fields, group_by_field?, calendar_date_field?, filters?, sort?, header_kpis? }` (utilisé en mono-vue simple en Mode Simple et en multi-vues nommées en Mode Expert).
   - `UserBlueprint` & `UserModuleDefinition` : structures JSON versionnées (`schema_version`) stockées dans `spaces` (`kind = 'user_blueprint' | 'user_module'`), exportables sans donnée privée (`.cami-template.json` / `.cami-module.json`).
   - `FormulaAstNode` : contrat réservé d'arbre syntaxique pur (opérateurs typés, références par `field_id`, agrégations `children`/`links`/`period`) sans aucune exposition UI avant `Jalon E.7`.
2. **Un seul `FieldRegistry` déclaratif (`src/ui-kit/` + `src/renderer/`) :**
   - `UniversalRenderer` délègue le rendu de tout champ (formulaire, badge, colonne, filtre, tri) à ce registre unique de types atomiques, éliminant toute duplication entre les 56 Templates d'usine, les champs du Mode Simple et les futurs Modules Expert.
3. **Espace canonique unifié (`spaces.kind` + `facets.custom` / `facets.u_<id>`) :**
   - Champs personnalisés d'un Carnet stockés dans `records.facets.custom[field_id]` ; données d'un futur Module utilisateur dans `records.facets['u_' + module_uuid]` (identifiant `u_<module_uuid>` inscrit dans `enabled_modules`).
   - Garantit dès le Jour 1 la compatibilité native avec `DeltaSync` (`HLC` + fusion champ par champ), `Unknown-Field Pass-Through`, purge chirurgicale **« Zéro Trace » (`Option B`)** et transferts inter-Carnets.
4. **Index local générique `derived_field_values` dans `derived_indexes` (`DataWorker`) :**
   - Table SQLite locale reconstruite automatiquement et **jamais synchronisée** : `(owner_carnet_id, field_key, record_id, val_num, val_text, val_date)` indexée sur `(owner_carnet_id, field_key, val_num)` et `(owner_carnet_id, field_key, val_date)`.
   - Permet de filtrer, trier et paginer (`30–80` lignes en `< 5 ms`) sur tout champ personnalisé (Mode Simple) comme sur les résultats pré-calculés des futures formules (Mode Expert), sans recalcul au défilement.
5. **Stockage multi-médias (`media_blobs`) & Interface universelle capteurs (`SensorAdapterContract`) :**
   - *Médias enrichis :* `media_blobs` gère dès le Jour 1 les sous-types `'image' | 'audio' | 'video' | 'document'` avec `mime_type`, `byte_size`, `duration_ms`, `sha256`, `thumbnail_blob_id` et chiffrement `vault_scope` si Carnet sensible ; capture audio via `MediaRecorder` (`Opus/WebM` ou `AAC/M4A`) si supporté, lecture paresseuse et révocation immédiate des `Blob URL` au `unmount()`.
   - *Capteurs à 2 couches (`SensorAdapterContract`) :* contrat léger dans `src/contracts/` décrivant `sensor_kind` (`'steps' | 'geolocation' | 'audio_level' | 'orientation' | 'barometer' | 'nfc' | 'bluetooth_generic' | 'custom_import'`), `acquisition_mode` (`'instant_capture' | 'periodic_delta'`), `unit`, `isAvailableOnCurrentDevice()`, `requestConsent()` et `readMeasurement(period?)` :
     - **`WebSensorBridge`** (PWA navigateur) expose uniquement les APIs présentes sur l'appareil courant (Caméra, Micro, GPS, Mouvement, NFC/BT selon navigateur) ;
     - **`NativeCapacitorSensorBridge`** (branché sur `.apk` Android en `Jalon E.6`/`E.7`) implémente le même contrat pour les capteurs matériels natifs (Podomètre cumulatif `TYPE_STEP_COUNTER` / `Health Connect` pour le suivi de pas sur période, baromètre, NFC natif) ;
     - *Repli universel :* si `isAvailableOnCurrentDevice() === false`, aucun bouton capteur n'est affiché et la valeur reste pleinement saisissable à la main ou importable.
6. **Sandbox de calcul déclaratif AST pur (`src/compute/formulaEngine.ts` — `Jalon E.7`) :**
   - Exécuté exclusivement dans le `ComputeWorker` paresseux existant (zéro Worker additionnel, zéro accès DOM/réseau, zéro accès aux Carnets chiffrés `vault_scope` verrouillés).
   - **Interdiction mécanique d'`eval()` et de `new Function()`** (vérifiée par `architectureGuard.test.ts`), validation d'un graphe **DAG sans cycle** à la sauvegarde de chaque formule/règle, quotas stricts de profondeur (max `32`) et d'opérations par évaluation, calcul monétaire exact en centimes `INTEGER` et génération d'exports HTML A4 par blocs déclaratifs échappés (zéro XSS).

