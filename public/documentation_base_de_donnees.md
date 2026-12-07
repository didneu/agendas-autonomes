# Documentation Technique de la Base de Données — Mes Agendas

- **Version de l’application** : `1.7.2.21`
- **Version du schéma de stockage (`STORAGE_SCHEMA_VERSION`)** : `1.7.1.7`
- **Moteur local `IndexedDB`** : `MesAgendasStandaloneEngine_v1` (version `1`)

---

## Table des matières

1. [Vue d’ensemble de l’architecture de persistance](#1-vue-densemble-de-larchitecture-de-persistance)
2. [Couche physique — Catalogue maître, conteneurs JSON, journaux et binaires](#2-couche-physique--catalogue-maître-conteneurs-json-journaux-et-binaires)
3. [Couche logique — Les 6 tables métier relationnelles par agenda](#3-couche-logique--les-6-tables-métier-relationnelles-par-agenda)
4. [Couche navigateur — Magasins `IndexedDB`, `localStorage` et `sessionStorage`](#4-couche-navigateur--magasins-indexeddb-localstorage-et-sessionstorage)
5. [Inventaire exhaustif des index (persistés et en mémoire vive)](#5-inventaire-exhaustif-des-index-persistés-et-en-mémoire-vive)
6. [Schéma relationnel, cardinalités et règles d’intégrité référentielle](#6-schéma-relationnel-cardinalités-et-règles-dintégrité-référentielle)
7. [Mécanismes de synchronisation, verrous et tolérance aux pannes](#7-mécanismes-de-synchronisation-verrous-et-tolérance-aux-pannes)

---

## 1. Vue d’ensemble de l’architecture de persistance

L’application fonctionne en totale autonomie sans serveur SQL externe. Son moteur de données repose sur une architecture hybride à **trois niveaux synchronisés** :

1. **Modèle relationnel typé en mémoire vive (6 tables par agenda)** : garantit les clés primaires, les clés étrangères, la détection de cycles hiérarchiques, les renommages en cascade et l’absence totale d’enregistrements orphelins.
2. **Persistance documentaire JSON et binaire adressée par contenu (CAS)** : structure de fichiers strictement identique sur les **5 modes de stockage** (`fsa` dossier local, `browser` navigateur seul, `php` via `storage_bridge.php`, `webdav`, `cloud` Google Drive / OneDrive), convertible sans perte vers **6 fichiers CSV RFC-4180 UTF-8 BOM** (archive `.zip`), **6 feuilles Excel (`.xlsx`)** ou **6 onglets Google Sheets**.
3. **Cache transactionnel local (`IndexedDB` + `localStorage`)** : assure l’ouverture instantanée hors-ligne, la journalisation avant écriture (*Write-Ahead Log*), la conservation d’un ancêtre commun pour la fusion 3-voies et le chiffrement AES-GCM 256 des identifiants distants.

---

## 2. Couche physique — Catalogue maître, conteneurs JSON, journaux et binaires

Sur tout support de stockage principal, l’arborescence physique comprend 5 entités :

### 2.1. `index_agendas.json` (`AgendaIndexDocument`) — Catalogue maître global
Point d’entrée unique listant tous les agendas disponibles sans ouvrir chaque conteneur individuel.

| Champ | Type | Contraintes et rôle |
| :--- | :--- | :--- |
| `schemaVersion` | `string` | Version du schéma (`"1.7.1.7"`). |
| `revision` | `number` | Entier monotone `>= 1` (verrou optimiste lors des mises à jour du catalogue). |
| `lastModified` | `string` | Horodatage ISO-8601 UTC. |
| `lastUpdatedBy` | `string?` | Identifiant de l’appareil émetteur (`dev_<24hex>`). |
| `activeAgendaId` | `string` | Clé étrangère logique désignant l’agenda actif par défaut (`agendas[].agendaId`). |
| `agendas` | `AgendaIndexEntry[]` | Liste indexée des agendas enregistrés (voir tableau ci-dessous). |
| `payloadSha256` | `string?` | Condensat hexadécimal SHA-256 (64 caractères) garantissant l’intégrité du fichier. |
| `payloadSha256For` | `string?` | Signature canonique couverte par `payloadSha256`. |

**Structure d’une entrée `AgendaIndexEntry` (`agendas[]`)** :
* **`agendaId`** (`string`, **Clé primaire PK**) : identifiant immuable respectant `^[a-zA-Z0-9_-]{1,80}$`.
* `nom` (`string`) : libellé affiché de l’agenda.
* `file` (`string`) : nom du fichier conteneur associé (`agenda_<agendaId>.json`).
* `revision` (`number >= 1`) : dernière révision connue de l’agenda.
* `lastModified` (`string`) : horodatage ISO-8601 de dernière écriture.
* `elementCount` (`number >= 0`) : compteur pré-calculé des éléments actifs (hors corbeille).

---

### 2.2. `agenda_[agendaId].json` (`AgendaFileDocument`) — Conteneur relationnel d’un agenda
Encapsule de manière atomique l’intégralité des **6 tables métier** d’un agenda ainsi que ses métadonnées de réplication.

| Champ | Type | Contraintes et rôle |
| :--- | :--- | :--- |
| `schemaVersion` | `string` | Version du schéma (`"1.7.1.7"`). |
| **`agendaId`** | `string` | **Clé primaire (PK)** de l’agenda (`^[a-zA-Z0-9_-]{1,80}$`). |
| `nom` | `string` | Nom courant de l’agenda. |
| `revision` | `number` | Entier monotone `>= 1` contrôlé à chaque écriture (anti-écrasement HTTP `409 Conflict`). |
| `lastModified` | `string` | Horodatage ISO-8601 UTC. |
| `lastUpdatedBy` / `deviceId` | `string?` | Identifiant de l’appareil ayant produit la révision. |
| `elements` | `AgendaElement[]` | Table des éléments et sous-éléments (Section 3.1). |
| `personnes` | `Personne[]` | Table des acteurs physiques et moraux (Section 3.2). |
| `parametres` | `Parametres` | Table singleton de configuration de l’agenda (Section 3.3). |
| `refTables` | `AgendaReferenceTables` | Regroupe les 3 tables `priorites`, `statuts`, `categories` (Sections 3.4 à 3.6). |
| `deletedElementIds` | `number[]?` | *Tombstones* de synchronisation (jusqu’aux 500 derniers `id_element` purgés définitivement). |
| `deletedPersonIds` | `number[]?` | *Tombstones* de synchronisation (jusqu’aux 500 derniers `id_personne` supprimés). |
| `payloadSha256` / `payloadSha256For` | `string?` | Empreinte cryptographique SHA-256 de vérification d’intégrité à la lecture. |

> **Miroirs de secours `.bak`** : chaque fichier `index_agendas.json` et `agenda_[agendaId].json` possède un double atomique (`index_agendas.json.bak`, `agenda_[agendaId].json.bak`) utilisé automatiquement en cas de corruption partielle ou d’interruption d’écriture.

---

### 2.3. `agenda_[agendaId].ops.json` (`AgendaFastOpsDocument`) — Journal différentiel rapide
Activé automatiquement lorsque l’agenda dépasse `40` éléments et qu’une action modifie au plus `5` éléments :
* Champs d’en-tête : `schemaVersion`, `agendaId` (FK vers `agenda_[agendaId].json`), `baseFile`, `baseRevision`, `headRevision`, `revision`, `lastModified`, `lastUpdatedBy`, `payloadSha256`.
* Collection `ops[]` (`AgendaFastLogOperation`) : enregistre uniquement le delta (`baseRevision`, `targetRevision`, `timestamp`, `deviceId`, `upsertedElements`, `removedElementIds`, `deletedElementIds`, `intraDayOrderMap`).
* **Compaction automatique** : fusionné dans `agenda_[agendaId].json` puis purgé dès `20` opérations accumulées ou après `2,5 s` d’inactivité.

---

### 2.4. `medias/[sha256].[ext]` — Magasin binaire dédupliqué (CAS)
* Externalise hors des fichiers JSON toutes les images et vidéos associées aux éléments et aux acteurs.
* **Clé primaire** : condensat SHA-256 hexadécimal sur 64 caractères suivi d’une extension autorisée (`png`, `jpg`, `jpeg`, `webp`, `gif`, `bmp`, `avif`, `mp4`, `webm`, `ogg`, `mov`, `m4v`, `mp3`, `wav`, `m4a`, `aac` — plafond `64 Mo` par fichier ; format SVG interdit par sécurité anti-XSS).

---

### 2.5. `backups/*.zip` et `backups/manifest.json` (`BackupManifest`)
* Sauvegardes autonomes au format PKZIP v2.0 (`scope: 'single' | 'full'`), indexées dans `manifest.json` avec rotation automatique gouvernée par `parametres.max_server_backups` (défaut `10`, borné entre `1` et `500`).

---

## 3. Couche logique — Les 6 tables métier relationnelles par agenda

Chaque agenda contient exactement **6 tables relationnelles**, exportées à l’identique dans les archives ZIP (6 fichiers `.csv`), les classeurs Excel (6 feuilles) et Google Sheets (6 onglets).

*(Note de migration ascendante automatique : lors de l’ouverture ou de l’import d’anciennes archives contenant les anciens champs `periode` / `periodiciteId` ou une ancienne table `periodicites`, `normalizeElementSchema` convertit à la volée toute périodicité héritée vers les champs d’unités de périodicité `recurrence_unit` / `recurrence_interval`, puis purge définitivement les propriétés et tables obsolètes lors de la réécriture).*

### 3.1. Table `elements` (`elements.csv` / feuille `Elements`)
Table centrale regroupant les éléments racines, la hiérarchie multi-niveaux de sous-éléments et les exceptions d’occurrences récurrentes.

| Colonne / Propriété | Type TypeScript | Nullabilité / Défaut | Rôle métier et contraintes techniques |
| :--- | :--- | :--- | :--- |
| **`id_element`** | `number` | `NOT NULL` (`>= 1`) | **Clé primaire (PK)** locale à l’agenda pour tout élément réel persisté. *(En mémoire vive uniquement, les occurrences récurrentes projetées reçoivent un ID négatif déterministe `-(parent_element_id * 100000 + seq)` avec `isVirtualRecurrence = true` et ne sont jamais écrites sur disque).* |
| **`uid`** | `string` | `NOT NULL` (`el_<uuid>`) | **Identifiant global immuable** servant de pivot lors des fusions 3-voies multi-appareils. |
| `titre_element` | `string` | `NOT NULL` | Intitulé principal de l’élément. |
| `date_prevue` | `string` | `NOT NULL` (`YYYY-MM-DD`) | Date planifiée (ou date de départ $D_0$ d’une série récurrente). |
| `selection` | `boolean` | `false` | État de coche / sélection dans l’interface. |
| `duree_prevue` | `number` | `0` (`>= 0`) | Charge ou durée prévue. |
| `duree_reelle` | `number` | `0` (`>= 0`) | Charge ou durée réellement consommée. |
| `ordre` | `number?` | Optionnel | Rang numérique global pour le tri personnalisé. |
| `desc` | `string?` | `""` | Description synthétique. |
| `notes` | `string?` | `""` | Notes détaillées libres. |
| `updatedAt` | `string?` | ISO-8601 | Date de dernière modification (arbitrage *Last-Write-Wins* par champ et calcul d’expiration dans la corbeille). |
| **`prioriteId`** | `string` | `NOT NULL` | **Clé étrangère (FK)** obligatoire vers `priorites.id`. |
| `priorite` | `string` | `NOT NULL` | Libellé dénormalisé synchronisé automatiquement avec `priorites.nom`. |
| **`statutId`** | `string` | `NOT NULL` | **Clé étrangère (FK)** obligatoire vers `statuts.id` (le statut portant `systemCode = "supprime"` matérialise la corbeille). |
| `statut` | `string` | `NOT NULL` | Libellé dénormalisé synchronisé avec `statuts.nom`. |
| **`categoryIds`** | `string[]` | `[]` | **Tableau de clés étrangères (relation N–N ordonnée)** vers `categories.id` (sérialisé sous la forme `id1;id2` en CSV/Excel). |
| `categorieId` | `string \| null` | `null` | Miroir de rétrocompatibilité égal à `categoryIds[0] ?? null`. |
| **`id_responsable`** | `number` | `NOT NULL` (`>= 1`) | **Clé étrangère (FK) obligatoire** vers `personnes.id_personne`. |
| **`id_demandeur`** | `number \| null` | `null` | **Clé étrangère (FK) optionnelle** vers `personnes.id_personne`. |
| **`id_executant`** | `number \| null` | `null` | **Clé étrangère (FK) optionnelle** vers `personnes.id_personne`. |
| **`id_fournisseur`** | `number \| null` | `null` | **Clé étrangère (FK) optionnelle** vers `personnes.id_personne`. |
| **`id_sous_traitant`** | `number \| null` | `null` | **Clé étrangère (FK) optionnelle** vers `personnes.id_personne`. |
| **`parentId`** | `number \| null` | `null` | **Auto-FK hiérarchique WBS** vers `elements.id_element` (parent direct d’un sous-élément, profondeur illimitée, strictement sans cycle). |
| **`id_element_parent`** | `number \| null` | `null` | **Auto-FK d’exception de récurrence** vers `elements.id_element` (relie une occurrence dissociée/déplacée à sa série récurrente d’origine). |
| `date_exception_source` | `string?` | `YYYY-MM-DD` | Date théorique du créneau remplacé dans la série récurrente mère. |
| `exception_occurrence_index` | `number?` | Entier `>= 1` | Rang intra-journalier remplacé lorsque la série génère plusieurs occurrences le même jour. |
| `recursif` | `boolean` | `false` | Active ou désactive le moteur de projection récurrente. |
| `recurrence_unit` | `RecurrenceUnit` | `'aucune'` | Unité de cadence : `'aucune' \| 'jour' \| 'semaine' \| 'mois' \| 'annee'`. |
| `recurrence_frequency` | `number` | `1` (`>= 1`) | Nombre d’occurrences par unité retenue. |
| `recurrence_interval` | `number` | `1` (`>= 1`) | Pas de répétition (tous les $X$ jours / semaines / mois / années). |
| `recurrence_days_of_week` | `number[]` | `[]` | Jours ISO sélectionnés (`1` = Lundi … `7` = Dimanche). |
| `recurrence_weeks_of_month` | `number[]` | `[]` | Semaines du mois sélectionnées (`1` à `5`). |
| `recurrence_week_days_map` | `Record<string, number[]>` | `{}` | Jours ISO spécifiques par semaine du mois (`"1".."5" -> [1..7]`). |
| `recurrence_months` | `number[]` | `[]` | Mois de l’année sélectionnés (`1` = Janvier … `12` = Décembre). |
| `medias` | `MediaAttachment[]?` | `[]` (max `3`) | Pièces médias (`id`, `kind: 'image'\|'video'`, `mimeType`, `name`, `sha256`, `mediaFile: "medias/<sha256>.<ext>"`). |
| `photo` | `string?` | `""` | Première image de `medias` conservée pour compatibilité tabulaire. |

---

### 3.2. Table `personnes` (`personnes.csv` / feuille `Personnes`)
Annuaire des acteurs de l’agenda. **Invariant métier** : cette table comporte toujours **au moins 1 enregistrement valide**.

| Colonne / Propriété | Type TypeScript | Nullabilité / Défaut | Rôle métier et contraintes techniques |
| :--- | :--- | :--- | :--- |
| **`id_personne`** | `number` | `NOT NULL` (`>= 1`) | **Clé primaire (PK)** locale à l’agenda. |
| **`uid`** | `string` | `NOT NULL` (`pe_<uuid>`) | **Identifiant global immuable** pour la fusion 3-voies inter-appareils. |
| `type_acteur` | `1 \| 2` | `2` | `1` = Entité / Personne morale ; `2` = Personne physique. |
| `prenom` | `string` | `NOT NULL` | Prénom (ou dénomination sociale lorsque `type_acteur === 1`). |
| `nom` | `string?` | `""` | Nom de famille. |
| `entreprise` | `string?` | `""` | Société ou organisation. |
| `fonction` | `string?` | `""` | Fonction ou poste occupé. |
| `role` | `RoleActeur \| string` | `'Contact'` | `'Contact' \| 'Demandeur' \| 'Responsable' \| 'Exécutant' \| 'Fournisseur' \| 'Sous-traitant'` (ou texte libre). |
| `departement` | `string?` | `""` | Service ou département. |
| `email` | `string?` | `""` | Adresse électronique. |
| `tel_gsm` | `string?` | `""` | Numéro de téléphone. |
| `medias` / `photo` | `MediaAttachment[]?` | `[]` (max `3`) | Médias associés à l’acteur, dédupliqués dans `medias/[sha256].[ext]`. |
| `updatedAt` | `string?` | ISO-8601 | Horodatage de dernière modification de la fiche acteur. |

---

### 3.3. Table `parametres` (`parametres.csv` / feuille `Parametres`)
Table **singleton (relation 1–1 avec l’agenda : exactement 1 ligne)** stockant l’ensemble des réglages fonctionnels, visuels et d’ordonnancement.

| Groupe fonctionnel | Colonnes / Propriétés | Types et contraintes |
| :--- | :--- | :--- |
| **Identité & localisation** | `liste_nom`, `liste_fichier`, `dernier_mois`, `langue`, `fuseau_horaire` | `string` (`fuseau_horaire` ex. `'Europe/Brussels'`, `'1er_jour_semaine'`: `'Lundi' \| 'Dimanche'`). |
| **Jours ouvrés & capacité** | `jours_ouvres_auto`, `jours_non_travailles`, `nb_max_elements_jour` | `boolean`, `WeekdayName[]`, entier `1..999` (défaut `5`). |
| **Cycle de vie & sauvegardes** | `suppression_jours`, `sauvegarde_auto_delai_minutes`, `max_server_backups`, `notifications_actives`, `notifications_muette` | `suppression_jours`: `1..365` (défaut `7`) ; `max_server_backups`: `1..500` (défaut `10`). |
| **Récurrences par défaut** | `default_recurrence_unit`, `default_recurrence_frequency`, `default_recurrence_interval`, `recurrence_projection_horizon_months` | Horizon de projection borné à `1..60` mois (défaut `12`). |
| **Apparence & typographie** | `interface_mode` (`'succinct'\|'étendu'`), `theme` (`'sombre'\|'clair'`), `element_color_criterion` (`'priorites'\|'statuts'\|'categories'`), `element_frame_height` (`1..6`), `view_font_family`, `view_font_size`, `menu_button_scale`, `checkbox_size`, `collapse_button_size`, `calendar_month_zoom`, `calendar_week_zoom` | Paramètres visuels persistés par agenda. |
| **Disposition d’en-tête & favoris** | `header_layout` (`HeaderLayoutMap`), `header_rows_visibility` (`row2..row5`), `main_menu_favorites` (`string[]`) | Placement personnalisable des 10 zones d’outils sur 5 lignes. |
| **Tri & index intra-journalier** | `custom_sort_config` (`SortRule[]`), **`intra_day_order_map`** (`Record<string, number>`) | Règles de tri multi-niveaux et index d’ordre manuel au sein d’une même journée. |

---

### 3.4 à 3.6. Les 3 tables de référence (`RefTableItem[]`)
Partagent un schéma tabulaire uniforme :

| Colonne | Type | Contraintes et rôle |
| :--- | :--- | :--- |
| **`id`** | `string` | **Clé primaire (PK)** stable (`prio_*`, `stat_*`, `cat_*`). |
| `nom` | `string` | Libellé modifiable par l’utilisateur. |
| `couleur` | `string` | Couleur hexadécimale normalisée `#rrggbb`. |
| `systemCode` | `string?` | Code système immuable permettant à la logique métier d’identifier un comportement spécial même après renommage. |
| `ordre` | `number` | Position d’affichage par défaut (`>= 1`). |
| `customOrder` | `number?` | Rang personnalisé dans les tris métier. |

Détail des 3 tables :
1. **`priorites`** (`priorites.csv` / feuille `Priorites`, **minimum 1 ligne**) — codes système : `important`, `normale`, `super_critique`, `urgent`.
2. **`statuts`** (`statuts.csv` / feuille `Statuts`, **minimum 1 ligne**) — codes système : `active`, `blocage`, `en_attente`, `nouveau`, `reporte`, `supprime` (corbeille), `termine` (clôturé).
3. **`categories`** (`categories.csv` / feuille `Categories`, **`0..N` lignes**, peut être vide) — entrées initiales : `cat_administratif`, `cat_general`, `cat_personnel`, `cat_projet`, `cat_travail`.

---

## 4. Couche navigateur — Magasins `IndexedDB`, `localStorage` et `sessionStorage`

### 4.1. Base `IndexedDB` : `MesAgendasStandaloneEngine_v1` (version `1`)
Composée de **7 `objectStores` natifs** :

| `objectStore` | Clé primaire (`keyPath`) | Structure stockée et rôle technique |
| :--- | :--- | :--- |
| **`mirror_json`** | `keyPath: "file"` | `StoredMirrorEntry` (`file`, `data`, `size`, `mtimeMs`, `mtimeIso`, `revision`, `lastModified`) : cache miroir hors-ligne de `index_agendas.json` et des `agenda_[id].json`. |
| **`mirror_meta`** | `keyPath: "file"` | `StoredMirrorMeta` (`file`, `baseRevision`, `lastSyncedAt`, `baseData`) : conserve l’ancêtre commun de référence indispensable à la fusion 3-voies. |
| **`browser_json`** | `keyPath: "file"` | Stockage primaire des documents JSON lorsque le mode de connexion actif est `'browser'`. |
| **`browser_backups`** | `keyPath: "file"` | `StoredBackupBlob` (`file`, `bytes: Uint8Array`, `size`, `mtimeMs`, `mtimeIso`) : archives `.zip` locales en mode `'browser'`. |
| **`pending_sync_queue`** | `keyPath: "file"` | `PendingSyncItem` (`file`, `op: 'write'\|'delete'`, `data?`, `expectedBaseRevision?`, `queuedAt`) : file d’attente persistante rejouée dans l’ordre chronologique (`queuedAt`) dès le retour de la connexion. |
| **`fsa_handles`** | Clé hors-ligne `'primary_agenda_dir'` (+ `writable_file_v1:*`) | Conserve le `FileSystemDirectoryHandle` du dossier local ainsi que les handles d’écriture directe compatibles répertoires virtuels SAF/Drive. |
| **`crypto_keys`** | Clés hors-ligne préfixées | Magasin clé-valeur polymorphe subdivisé en **6 espaces de noms** (détaillés ci-dessous). |

**Détail des 6 espaces de clés de `crypto_keys`** :
1. `'quick_vault_aes_key_v1'` : clé `CryptoKey` WebCrypto AES-GCM 256 bits **non-extractible** protégeant le coffre-fort en mode rapide.
2. `'vault_envelope_backup_v1'` et `'vault_quick_secret_backup_v1'` : répliques de secours du coffre-fort résistantes aux purges automatiques du navigateur.
3. `'wal_v1:<agendaId>'` : entrées `WalJournalEntry` du journal *Write-Ahead Log* affectées d’un numéro de séquence monotone `walSeq`.
4. `'form_draft_v1:<agendaId>:<element|personne>'` : brouillons continus des formulaires modaux (purge automatique après `7 jours`).
5. `'media_blob:v1:<sha256>.<ext>'` : cache binaire local (`Uint8Array` + `mimeType`) des médias dédupliqués.
6. `'browser_media_ref:v1:<sha256>.<ext>'` et `'browser_ops:v1:<opsFilename>'` : références binaires et journaux différentiels `.ops.json` propres à l’adaptateur `'browser'`.

*(Note de migration ascendante : lors d’une première ouverture sur un navigateur contenant des données d’une ancienne génération v1.6, un lecteur de migration inspecte en lecture seule les magasins `agendas` et `settings` de l’ancienne base locale pour convertir automatiquement son contenu vers `MesAgendasStandaloneEngine_v1`).*

---

### 4.2. Clés `localStorage` et `sessionStorage`

| Magasin | Clé ou préfixe | Rôle technique |
| :--- | :--- | :--- |
| `localStorage` | `mes_agendas_v1632_ui_meta` | État léger d’interface (`activeAgendaId`, `dirtySinceExport`, `lastExportedAt`). |
| `localStorage` | `mes_agendas_v1632_device_id` | Identifiant unique persistant de l’appareil (`dev_<24hex>`). |
| `localStorage` | `mes_agendas_v1632_encrypted_vault` | Enveloppe chiffrée `StoredVaultEnvelope` (PBKDF2-HMAC-SHA256 `210 000` itérations + AES-GCM 256 bits). |
| `localStorage` | `mes_agendas_v1632_quick_seed` | Graine aléatoire 256 bits associée au mode de déverrouillage rapide. |
| `localStorage` | `mes_agendas_v172_wal:<agendaId>` | Miroir synchrone d’urgence du WAL (`<= 480 Ko`) capturant l’état lors d’une fermeture brusque d’onglet (`pagehide` / `beforeunload`). |
| `localStorage` | `mes_agendas_v172_form_draft:<agendaId>:<kind>` | Miroir synchrone des brouillons en cours de saisie (`<= 240 Ko`). |
| `localStorage` | `mes_agendas_v172_tab_lease:<resourceKey>` | Bail atomique inter-onglets à expiration (`TTL 8 s`, renouvellement `1,5 s`) en repli de `navigator.locks` (`mes_agendas_v172_lock:<resourceKey>`). |
| `localStorage` | `mes_agendas_fsa_full_path_hint`, `agenda_v162_excel_mapping`, `agenda_v1632_recent_sheets_standalone`, `mes_agendas_v1632_json_migration_state` | Préférences d’assistants d’import/export et état de migration initiale. |
| `sessionStorage` | `mes_agendas_v1711_session_vault` | Configuration de connexion volatile lorsque l’utilisateur choisit le mode éphémère (`'none'`). |

---

## 5. Inventaire exhaustif des index (persistés et en mémoire vive)

Le moteur n’emploie aucun `IDBIndex` secondaire dans `IndexedDB` afin d’éviter tout surcoût d’écriture transactionnelle : tous les accès disque s’effectuent en **O(1)** par clé primaire, complétés par des index spécialisés sur disque et en mémoire vive.

### 5.1. Index persistés
1. **Index de catalogue (`index_agendas.json`)** : associe chaque `agendaId` à son fichier `agenda_<agendaId>.json`, sa `revision` et son `elementCount`.
2. **Index primaires `keyPath: "file"` (`IndexedDB`)** : adressage direct O(1) dans `mirror_json`, `mirror_meta`, `browser_json`, `browser_backups` et `pending_sync_queue`.
3. **Index de préfixes dans `crypto_keys`** : partitionnement logique par préfixes (`wal_v1:`, `form_draft_v1:`, `media_blob:v1:`, `browser_media_ref:v1:`, `browser_ops:v1:`).
4. **Index d’adressage par contenu SHA-256 (`medias/[sha256].[ext]`)** : garantit en O(1) qu’une même photo ou vidéo utilisée sur plusieurs éléments, fiches acteurs ou agendas n’est stockée qu’une seule fois.
5. **Index d’ordonnancement intra-journalier (`parametres.intra_day_order_map`)** : associe une position numérique stable aux clés composites :
   * `real:<id_element>` pour un élément réel,
   * `virt:<parent_element_id>:<YYYY-MM-DD>` (ou `virt:<parent_element_id>:<YYYY-MM-DD>:<occurrenceIndex>`) pour une occurrence récurrente projetée.

### 5.2. Index calculés en mémoire vive
6. **Cache maître multi-agendas (`cachedAgendas: Map<agendaId, AgendaRecord>`)** : maintient en RAM les agendas ouverts et réconciliés avec le journal WAL.
7. **Index topologique hiérarchique `ElementsHierarchyIndex` (`src/domain/hierarchyAndSelection.ts`)** — construit en **O(N)** linéaire et interrogé en **O(1)** :
   * `byId: Map<number, AgendaElement>` : résolution directe par `id_element`.
   * `rootAncestorById: Map<number, AgendaElement>` : résolution immédiate de l’ancêtre racine WBS de n’importe quel sous-élément profond.
   * `activeDescendantCountById: Map<number, number>` : décompte exact des descendants actifs sur toute la profondeur `N+1 .. N+k`.
   * `leafCountsById: Map<number, SubElementCompletionRatio>` : agrégation par parcours DFS des feuilles terminées/actives (`completedLeafSubElements`, `activeLeafSubElements`, `totalLeafSubElements`, `percent`).
8. **Cache incrémental de projection et de tri `IncrementalAgendaProjectionCache` (`src/domain/incrementalViewCache.ts`)** :
   * `recurrencePerElementWindowCache` (**LRU max 1 024 entrées**, clé `"<id_element>@<startIso>..<endIso>"` + signature de récurrence) : lors de l’édition d’un élément, seules ses propres occurrences sont recalculées.
   * `childrenByParentId: Map<number, AgendaElement[]>` : indexe les exceptions réelles par `id_element_parent` pour masquer en O(1) les occurrences théoriques remplacées.
   * `sortCache: Map<fullSortKey, AgendaElement[]>` (**LRU max 24 entrées**) : mémorise les listes triées selon la combinaison exacte de vue, filtres et règles de tri.

---

## 6. Schéma relationnel, cardinalités et règles d’intégrité référentielle

### 6.1. Diagramme global des relations

```text
[index_agendas.json] 1 ────────── N [agenda_<agendaId>.json]
                                              │
          ┌───────────────────────────────────┼───────────────────────────────────┐
          │ 1                                 │ 1                                 │ 1
          ▼ 1                                 ▼ 1..N                              ▼ 0..N
    [parametres]                         [personnes]                         [elements]
    (1 ligne / agenda)                   (PK : id_personne)                  (PK : id_element)
                                         (Sync : uid)                        (Sync : uid)
                                              ▲                                   │
          ┌───────────────────────────────────┴────────┐                          ├──► parentId ──────────► elements.id_element  (Auto-relation 1–N : Hiérarchie WBS)
          │ 5 clés étrangères N–1 depuis [elements]    │                          ├──► id_element_parent ─► elements.id_element  (Auto-relation 1–N : Exception récurrente)
          ├─ id_responsable   (NOT NULL — obligatoire) │                          ├──► prioriteId ────────► priorites.id         (N–1 obligatoire)
          ├─ id_demandeur     (NULLABLE — optionnel)   │                          ├──► statutId ──────────► statuts.id           (N–1 obligatoire)
          ├─ id_executant     (NULLABLE — optionnel)   │                          ├──► categoryIds[] ─────► categories.id        (N–N optionnelle)
          ├─ id_fournisseur   (NULLABLE — optionnel)   │                          └──► medias[].mediaFile ► medias/<sha256>.<ext> (N–1 CAS partagée avec [personnes])
          └─ id_sous_traitant (NULLABLE — optionnel)   │
```

---

### 6.2. Tableau récapitulatif des politiques référentielles (`sanitizeAgendaRelationalIntegrity`)

| Relation source -> cible | Cardinalité | Obligatoire | Sur modification (`ON UPDATE`) | Sur suppression (`ON DELETE`) / Réparation d’orphelin |
| :--- | :--- | :--- | :--- | :--- |
| `elements.id_responsable` -> `personnes.id_personne` | `N–1` | **Oui** | ID numérique stable | Suppression du dernier acteur interdite. Sinon **réaffectation obligatoire** vers un acteur restant valide (`fallbackPersonId`). |
| `elements.{id_demandeur, id_executant, id_fournisseur, id_sous_traitant}` -> `personnes.id_personne` | `N–1` (x4) | Non (`null`) | ID numérique stable | **`SET NULL`** par défaut (ou réaffectation vers un acteur choisi lors de la suppression). |
| `elements.prioriteId` -> `priorites.id` | `N–1` | **Oui** | **`CASCADE`** sur le champ dénormalisé `priorite` | Dernière priorité protégée. Sinon **réaffectation automatique** vers une priorité restante ; recréation auto à l’import si inconnue. |
| `elements.statutId` -> `statuts.id` | `N–1` | **Oui** | **`CASCADE`** sur le champ dénormalisé `statut` | Dernier statut protégé. Sinon **réaffectation automatique** ; recréation auto à l’import si inconnu. |
| `elements.categoryIds[]` <-> `categories.id` | `N–N` | Non (`[]`) | IDs stables dans le tableau | Retrait propre de l’ID supprimé (ou remplacement dédupliqué) et recalcul de `categorieId = categoryIds[0] ?? null`. |
| `elements.parentId` -> `elements.id_element` | `1–N` (DAG) | Non (`null`) | Anti-cycle permanent (rupture vers `null` si boucle) | **Verrou ascendant** tant qu’un descendant actif existe ; sinon **cascade descendante** (corbeille / suppression définitive / duplication / transfert). |
| `elements.id_element_parent` -> `elements.id_element` | `1–N` | Non (`null`) | Masquage du créneau `date_exception_source` | **`SET NULL`** si la série récurrente mère est supprimée définitivement (l’exception est préservée comme élément autonome). |
| `{elements, personnes}.medias[]` -> `medias/[sha256].[ext]` | `N–1` | Non (`[]`) | Immuable par condensat SHA-256 | Déduplication globale par contenu ; nettoyage des binaires non référencés uniquement hors partage actif. |

---

### 6.3. Détail des invariants hiérarchiques et temporels

1. **Double auto-relation distincte sur `elements`** :
   * `parentId` gouverne exclusivement la **décomposition arborescente WBS** (élément parent -> sous-élément -> sous-sous-élément, sans limite de profondeur). Toute auto-référence (`parentId === id_element`) ou cycle indirect (`A -> B -> C -> A`) est automatiquement rompu (`parentId = null`).
   * `id_element_parent` gouverne exclusivement les **exceptions matérialisées d’une série récurrente** : lorsqu’une occurrence projetée est modifiée individuellement, elle devient un élément réel autonome relié à sa série mère afin d’éteindre uniquement le créneau d’origine (`date_exception_source` et `exception_occurrence_index`).
2. **Verrou ascendant sur l’arborescence (`validateParentHierarchyTransition`)** :
   * Un élément parent ne peut être ni marqué comme « Terminé », ni placé à la corbeille, ni supprimé définitivement tant qu’au moins un sous-élément direct ou indirect (`N+1 .. N+k`) demeure actif.
3. **Purge automatique de la corbeille (`purgeExpiredTrashElements`)** :
   * Tout élément portant le statut système `supprime` dont l’ancienneté `updatedAt` dépasse `parametres.suppression_jours` est définitivement purgé, inscrit dans `deletedElementIds` et retiré de `parametres.intra_day_order_map`.

---

## 7. Mécanismes de synchronisation, verrous et tolérance aux pannes

1. **Journalisation avant écriture (*Write-Ahead Log*)** :
   * Avant toute écriture disque ou réseau, chaque mutation d’agenda incrémente `walSeq` et persiste l’état complet dans `crypto_keys` (`wal_v1:<agendaId>`) avec repli synchrone dans `localStorage` (`mes_agendas_v172_wal:<agendaId>`). Au redémarrage après une coupure brutale, `OfflineDB` compare les horodatages et restaure automatiquement toute mutation non encore acquittée par le stockage distant.
2. **Contrôle de concurrence optimiste et fusion 3-voies sans perte** :
   * Chaque sauvegarde vérifie la `revision` attendue. En cas de modification concurrente par un second appareil (`409 Conflict` ou divergence de `revision`), le moteur charge l’ancêtre commun depuis `mirror_meta` (`baseData`), réconcilie les enregistrements par identifiant global immuable (`uid` sur `elements` et `personnes`), arbitre champ par champ via `updatedAt`, respecte les *tombstones* (`deletedElementIds`, `deletedPersonIds`) et repasse l’agenda fusionné dans `sanitizeAgendaRelationalIntegrity` avant validation finale.
3. **Exclusion mutuelle multi-onglets** :
   * Les écritures concurrentes entre plusieurs onglets du même navigateur sont sérialisées par l’API Web Locks (`navigator.locks`) doublée d’un bail atomique à renouvellement périodique dans `localStorage` (`mes_agendas_v172_tab_lease:*`).
