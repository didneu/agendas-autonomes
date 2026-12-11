# Annexe 2 — Spécifications Techniques, Stockage Local-First & Distribution

> **RÔLE DE CE FICHIER (ANNEXE DU FICHIER MAÎTRE `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`) :**
> Ce document formalise l'architecture technique modulaire, le moteur de stockage local décentralisé `SQLite-Wasm + OPFS`, le protocole différentiel `DeltaSync`, la double distribution hors-ligne (PWA + APK Android) et l'optimisation CPU/RAM/Batterie pour petits appareils.
> **Gouvernance :** sans plafond global de lignes (`REGLES_EVOLUTIONS.md §1.3`). Lire intégralement toute section marquée `[Transversal]` applicable au contexte ainsi que chaque section dont la `Portée` correspond au besoin.

---

## Table des matières

- **1. Architecture Modulaire : Application Mère & Modules Satellites** — *`[Transversal]` Portée : séparation Application Mère (< 20 % au démarrage) / chargement dynamique `import()`, isolation des couches sans cycle*
- **2. Socle Relationnel Local-First : `SQLite-Wasm + OPFS`** — *Portée : base SQLite en Web Worker, système de fichiers navigateur `opfs-sahpool` sans en-têtes `COOP/COEP` (compatible GitHub Pages), verrous multi-onglets et indexation*
- **3. Protocole Unifié de Synchronisation Différentielle : `DeltaSync`** — *Portée : journalisation différentielle unique `sync_outbox` et synchronisation multi-appareils*
  - 3.1. Transport 1 : Sans serveur (Drives virtuels / Android SAF) — *Portée : snapshots périodiques et fichiers de deltas séparés par appareil sur stockage virtuel*
  - 3.2. Transport 2 : Serveur externe optionnel (`PHP / MySQL`) — *Portée : API externe hébergée avec autorisation CORS pour GitHub Pages*
- **4. Double Distribution 100 % Autonome Hors Réseau** — *`[Transversal]` Portée : exécution sans réseau, chemins strictement relatifs `./` et sauvegarde des données utilisateur*
  - 4.1. Progressive Web App (PWA) — *Portée : Service Worker `sw.js`, manifeste et précache des notices HTML autonomes*
  - 4.2. Encapsulation Android `.apk` autonome (`Capacitor`) — *Portée : application Android réinstallable hors-ligne, conservation des données et builds PC/GitHub Actions*
- **5. Stratégie d'Économie CPU, RAM & Batterie sur Petits Appareils** — *`[Transversal]` Portée : rendu virtualisé, gouverneur d'énergie `powerGovernor.ts` et allègement des médias en OPFS*
- **6. Cadre Standard des Modules Indépendants (« Briques ») & Templates d'Archétypes** — *`[Transversal]` Portée : contrat obligatoire de création de tout module optionnel et de tout modèle de Carnet*
  - 6.1. Règles générales de création de tout futur Module indépendant — *Portée : registre modulaire, séparation des responsabilités, cycle d'activation/purge*
  - 6.2. Règles générales de création de tout futur Template d'archétype — *Portée : gabarits de configuration, champs initiaux, vues et tables de référence*
  - 6.3. Application au 1er Module Indépendant (« États personnalisés ») — *Portée : implémentation de référence du module États et de sa sélection*
  - 6.4. Regroupement n°2 — Cartographie `56 templates ⇄ 10 Briques` — *Portée : partage des 10 briques architecturales entre les 56 modèles*
- **7. Persistance Durable des Préférences de Thèmes & Couleurs (`Lot E.2.2`)** — *Portée : table dédiée synchronisée résistant aux mises à jour pour teintes et couleurs de récurrences*
- **8. Connecteurs Web Gratuits Non Figés & Notices HTML Autonomes par Archétype** — *Portée : requêtes optionnelles externes (recettes, plantes) avec repli hors-ligne et documentation HTML autonome*
- **9. Architecture Technique — Passerelle Universelle `.ics` & Presets Destinataires** — *Portée : modules `calendarTransferGateway.ts`, `calendarTransferModal.ts`, générateur RFC 5545 et stockage des listes d'emails*

---

## 1. Architecture Modulaire : Application Mère & Modules Satellites

Afin de préserver une empreinte mémoire minimale sur smartphone et petits ordinateurs, le code applicatif est structuré selon le patron **« Application Mère Légère + Modules Satellites chargés à la demande »** :

- **Application Mère centrale (< 20 % du code total) :**
  - Point d'entrée unique, routeur léger, cadre d'affichage et barre d'en-tête respirante.
  - Initialisation de la persistance locale et ouverture du Worker de stockage.
  - Registre central d'état réactif (`appStateStore.ts`) et système de notifications/modales.
- **Modules Satellites dynamiques (chargés via `import()` à la demande) :**
  - *Satellite Rendez-vous & Vues Calendriers :* chargé uniquement lors de l'ouverture d'un Carnet temporel ou de vues Semaine/Mois.
  - *Satellite Collections, Bibliothèque & Scan caméra :* embarquant le moteur de décodage de codes-barres.
  - *Satellite Livre des Comptes & Prévisionnels :* moteur de calcul financier exact aux centimes (`financialEngine.ts`).
  - *Satellite Vacances entre Amis :* algorithme de balance et de compensation de dettes.
  - *Satellite Impression & Exports :* gabarits A4 épurés, exports `.html` autonomes hors-ligne et tableurs volumineux (`xlsx`) — suppression de `jspdf`.
- **Isolation stricte et orientation DAG :**
  - `src/domain/` ➔ `src/storage/` ➔ `src/ui/core/` ➔ `src/ui/views/` ➔ `src/ui/modals/` ➔ `src/appEntry.ts`. Zéro dépendance circulaire.

---

## 2. Socle Relationnel Local-First : `SQLite-Wasm + OPFS`

L'application abandonne le stockage brut en `localStorage` ou en simple fichier JSON monolithique pour ses données métier au profit d'un véritable moteur relationnel standardisé :

- **Exécution hors fil d'affichage :** SQLite compilé en WebAssembly s'exécute dans un `Web Worker` dédié (`sqliteWorker.ts`), garantissant une interface fluide à 60 fps sans aucun blocage lors des requêtes lourdes.
- **Système de fichiers OPFS (`opfs-sahpool`) :**
  - Utilisation du pilote `opfs-sahpool` (SyncAccessHandle Pool) qui ne nécessite ni `SharedArrayBuffer` ni en-têtes serveurs `COOP/COEP`.
  - **Indispensable pour GitHub Pages :** ce choix permet à l'application de fonctionner sur un sous-dossier statique GitHub Pages tout en maintenant pleinement opérationnelles les popups OAuth2 (Google Drive, OneDrive).
- **Verrouillage de la mémoire et multi-onglets :**
  - Coordination inter-onglets assurée par l'API native standard `navigator.locks` (Web Locks).
  - Persistance garantie contre l'éviction par le navigateur via `navigator.storage.persist()`.
- **Performance et passage à l'échelle :**
  - Indexation SQL B-Tree sur les colonnes clés (`agenda_id`, `date_start`, `parent_id`, `status`).
  - Consommation RAM bornée entre **15 et 25 Mo**, même avec **1 000 000 d'éléments archivés à vie**. Temps de réponse moyen d'une requête indexée `< 5 à 15 ms`.

---

## 3. Protocole Unifié de Synchronisation Différentielle : `DeltaSync`

Le moteur de synchronisation s'appuie sur une table locale de journalisation des opérations atomiques (`sync_outbox`). Un protocole unique bi-transport garantit la continuité absolue du travail hors réseau et en ligne :

```
[ Éléments modifiés ] ➔ [ sync_outbox locale ]
                               │
            ┌──────────────────┴──────────────────┐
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
- Manifeste PWA complet (`manifest.webmanifest`) permettant l'installation sur smartphone et PC.
- Chemins strictement relatifs (`base: './'` dans `vite.config.ts`) assurant le fonctionnement direct dans un sous-dossier GitHub Pages (`https://<user>.github.io/<repo>/`).

### 4.2. Encapsulation Android `.apk` autonome (`Capacitor`)
- Protection anti-désinstallation accidentelle : drapeau `android:hasFragileUserData="true"` dans le manifeste Android pour conserver les données internes en cas de manipulation involontaire.
- Stockage externe visible : copies de sauvegarde automatiques dans `Documents/Mes-agendas_autonomes`.
- Double chaîne de compilation avec clé de signature unique (`keystore.jks`) partagée :
  1. *Automatique en ligne :* workflow gratuit GitHub Actions (`.github/workflows/build-android-apk.yml`) publiant l'`.apk` signé dans GitHub Releases.
  2. *Sur votre PC en 1 commande :* script `npm run build:apk` (`scripts/buildAndroidApk.ts`) générant le fichier `.apk` dans `dist_apk/` (exclu de Git).

---

## 5. Stratégie d'Économie CPU, RAM & Batterie sur Petits Appareils

1. **Virtualisation DOM :** seules les lignes ou cartes visibles dans le viewport de l'utilisateur sont injectées dans le DOM ; les listes de milliers d'éléments ne surchargent jamais le moteur de rendu.
2. **Gouverneur d'énergie (`powerGovernor.ts`) :** détection du niveau de batterie et du profil de l'appareil (`navigator.getBattery()`, mémoire matérielle) pour réduire automatiquement les animations et espacer les cycles de vérification de synchro.
3. **Miniatures légères dans l'OPFS :** les photos et documents attachés sont compressés localement et stockés sous forme binaire brute dans l'OPFS (`~10 Ko` par miniature), sans alourdir la base de données SQL.
4. **Registre unique vectoriel :** factorisation de tous les symboles d'icônes SVG dans un registre `<symbol>` unique, évitant la duplication de nœuds DOM.

---

## 6. Cadre Standard des Modules Indépendants (« Briques ») & Templates d'Archétypes

Afin de préserver la légèreté du code et de permettre à chaque utilisateur d'activer uniquement les outils utiles à son Carnet, les fonctionnalités spécialisées deviennent des **modules archétypaux sélectionnables par Carnet** via l'entrée **`Sélection de modules`** (*Menu Principal ➔ Configuration & Outils* ➔ modale `#modal-modules-selection`).

### 6.1. Règles générales de création de tout futur Module indépendant (Brique)
- **Réutilisation & non-redondance préalable :** avant de créer une nouvelle brique, auditer obligatoirement le catalogue des briques existantes ; si une brique existante peut couvrir le besoin par simple adaptation/généralisation rétrocompatible (sans alourdir ni casser ses usages actuels), la **modifier/adapter** plutôt que de créer un doublon.
- **Invariants transversaux :** simplicité grand public (*Monsieur et Madame tout le monde*, 3–5 champs essentiels), vocabulaire exclusif **« élément / sous-élément »**, zéro bouton grisé/factice (`REGLES_UI.md §1.3`), le socle permanent (**7 Statuts système verrouillés**) reste intact hors modules, et zéro mélange de domaines (pas de champ financier dans un module générique).
- **Encapsulation & DAG :** activation réversible à la création ou sur Carnet existant (`Sélection de modules`), création paresseuse (*lazy init*) des données au premier usage, UI/modale/champs auto-portés (apparaissent à la sélection, disparaissent à la désélection sans clic rapide piégeux), code isolé en **sous-module court (`< 400–600` l.)** chargé via `import()` pour les briques lourdes, respectant le graphe DAG.
- **Protection des données & Persistance durable :** modèles prêts à l'emploi + modèle `Vierge` libre (aucun libellé utilisateur verrouillé), **double confirmation** obligatoire avant fusion/écrasement d'un modèle ou purge à la désactivation, détection automatique sur agendas existants, rétrocompatibilité 100 % descendante et sauvegarde en table persistante/synchronisée (hors `localStorage` volatile).
- **Frontière « Socle en dur vs Brique modulaire » :** lorsqu'une évolution fait apparaître une donnée transversale utile à plusieurs usages de l'application (ex. `Email` dans l'Annuaire), l'intégrer en dur dans le socle commun (saisie, tableau, brouillons, impression) ; n'encapsuler dans la brique modulaire que le traitement métier spécialisé.
- **Standards ouverts & Autonomie hors-ligne :** pour toute brique impliquant un échange de données avec l'extérieur, privilégier en priorité un format standard ouvert et interopérable fonctionnant 100 % hors-ligne sans connexion API ni fournisseur figé ; si un service Web reste pertinent, il demeure strictement optionnel avec repli local (`§8`), et seules les sorties 100 % fiables sur l'appareil courant sont affichées (`REGLES_EVOLUTIONS.md §1.5` ; `REGLES_UI.md §1.3`).
- **Confidentialité par défaut & Cas limites explicites :** lors de toute opération d'export, de partage ou d'échange, les champs secondaires ou sensibles (notes privées, descriptions, détails personnels) restent séparés et **décochés par défaut** ; toute donnée source incomplète fait l'objet d'une gestion transparente (exclusion signalée ou valeur de repli explicite) plutôt que d'une erreur silencieuse.
- **Presets réutilisables sous contrôle explicite (si applicable) :** lorsqu'une brique comporte des sélections ou réglages répétitifs (listes de destinataires, modèles d'équipements, checklists), proposer des presets nommés réutilisables conservés en stockage synchronisé ; **ne jamais créer automatiquement un preset ni écraser un preset existant** à l'usage sans demande explicite de l'utilisateur (clic sur *« Enregistrer / Mettre à jour »* ou case à cocher optionnelle **décochée par défaut**).
- **Extensibilité déclarative sans régression ni UI factice :** concevoir dès l'origine les types TypeScript et parseurs défensifs de la brique avec des champs optionnels propres aux jalons futurs identifiés (`E.3`–`E.6`), afin d'absorber les évolutions sans casser `STORAGE_SCHEMA_VERSION` ni les anciens fichiers, tout en n'exposant aucun contrôle prématuré dans l'interface (`REGLES_UI.md §1.3`).

### 6.2. Règles générales de création de tout futur Template d'Archétype
- **Unicité métier :** chaque nouvel archétype doit apporter une mécanique ou un cycle de vie réellement distinct des existants (zéro clone cosmétique) ; en cas d'échange inter-agendas (ex. `Cuisine ⇄ Courses`), frontières et flux bidirectionnels sont explicités sans doublon.
- **Audit de briques & Assemblage déclaratif :** pour chaque fonctionnalité attendue du template, vérifier d'abord si une brique existante existe déjà (et l'adapter/étendre proprement au besoin) avant d'en concevoir une nouvelle ; le template combine par configuration un régime temporel par défaut, des briques pré-cochées réversibles, des modèles de listes/états et des paramètres d'ouverture (`AppState.parametres`).
- **Notice particulière obligatoire :** chaque template embarque sa propre notice (présentée automatiquement à la **1ʳᵉ ouverture** avec case *« Ne plus afficher »* et intégrée au catalogue complet HTML autonome précaché dans `Menu Principal ➔ Documentation`).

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
1. **Brique A — Temps, Collisions & Tampons (`9` templates) :** `#1` RDV, `#12` Fêtes, `#19` Voyages *(fuseaux)*, `#27` Congés/RTT, `#28` Bénévolat, `#32` Flotte partagée, `#34` RDV Clientèle *(temps tampon)*, `#36` Gîtes *(anti-collision + battement)*, `#42` Planning d'équipe/Astres.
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
- **Évolution prévue (`Lot E.2.2`) :** les réglages globaux de teinte d'accentuation et de couleur des occurrences d'éléments récurrents (stockés **par thème**) sont enregistrés dans une **table dédiée persistante et synchronisée** (`index_agendas.json` / future table `app_preferences` SQLite + archives `.zip` et dossier Drive/SAF), garantissant leur conservation après mise à jour comme après suppression/réinstallation de l'application.

---

## 8. Connecteurs Web Gratuits Non Figés & Notices HTML Autonomes par Archétype

- **Annuaire de connecteurs configurables (zéro dépendance figée) :** les sources en ligne pour les propositions de recettes (`Cuisine`) et l'identification/pré-remplissage botanique par nom ou photo (`Plantes`) sont décrites dans un registre éditable par l'utilisateur (ordre de priorité, bascule automatique sur source suivante si une API change ou disparaît, cache local SQLite/OPFS des fiches importées).
- **Flux inter-Carnets `Cuisine ⇄ Courses` :** échanges atomiques par lot (détection par rayon alimentaire configurable) sans duplication de code entre templates.
- **Notices particulières de templates :** contenus embarqués hors-ligne pour la modale de 1ʳᵉ ouverture et générés en fichiers HTML 100 % autonomes (`docs/*.html`, à l'image de `docs/mode-d-emploi.html`), mis à jour uniquement si modifié au build, précachés par `sw.js` et ouverts dans un nouvel onglet depuis `Menu Principal ➔ Documentation`.

---

## 9. Architecture Technique — Passerelle Universelle `.ics` & Presets Destinataires

Conformément au cadre modulaire (`§6`) et à la règle de légèreté du graphe DAG (`src/domain/ ➔ src/storage/ ➔ src/ui/`), la passerelle `.ics` est isolée en deux sous-modules courts (`< 400` lignes chacun) sans aucune dépendance externe :

- **Domaine pur (`src/domain/calendarTransferGateway.ts`, `< 400 l.`) :**
  - *Contrats TypeScript extensibles :* `CalendarTransferRecipientPreset` (`{ id, name, personIds, freeEmails }`) et `CalendarTransferConfig` (`{ defaultIncludeDescription, defaultIncludeNotes, savedRecipientPresets, futureMapping? }`) rattachés à `Parametres.calendar_transfer_config` (champ optionnel, **zéro changement de `STORAGE_SCHEMA_VERSION`** `'1.7.1.7'`). Le modèle est prêt à accueillir ultérieurement les champs personnalisés et les 4 régimes temporels (`E.3` : horaire strict, journée, multi-jours, intemporel) ainsi que `VTODO`/`VALARM` sans exposer aucun contrôle grisé prématuré dans l'UI actuelle.
  - *Conformité stricte RFC 5545 :* fins de ligne `\r\n`, pliage à **75 octets UTF-8** (sûr sur accents et emojis), échappement `\\` / `\,` / `\;` / `\n`, `UID` déterministe (`${agendaId}-el-${id_element}` ou suffixe occurrence virtuelle pour éviter les doublons à la réimportation Google Calendar), `DTEND;VALUE=DATE` exclusif (`date + 1 jour`), `ATTENDEE;CN=...;RSVP=TRUE:mailto:...`.
  - *Helpers purs testables :* parsing multi-emails (séparateur espace, tolérance virgule/point-virgule) avec validation et dédoublonnage insensible à la casse, concaténation avec séparateur `────────────────────`, CRUD immuable des presets de destinataires et parseur défensif 100 % rétrocompatible avec les anciens agendas JSON/ZIP.
- **Interface & Câblage UI (`src/ui/modals/calendarTransferModal.ts`, `< 400 l.`) :**
  - *Composant vectoriel dédié :* ajout de l'icône Clay 3D satinée `'73B'` dans `src/ui/core/clay3dIcons.ts` (carte cyan/turquoise + flèche diagonale d'envoi sortant, distincte de `'38B'`/`'42B'`, zéro emoji ni grille calendrier), rendue en bouton icône-seul (`>= 44×44 px`, `title` + `aria-label`, zéro `scale()`) dans `#selection-action-bar` et `#modal-element`.
  - *Isolation & économie :* `#btn-element-calendar-transfer` et `#btn-bulk-calendar-transfer` sont câblés directement depuis `calendarTransferModal.ts` (en lisant les saisies courantes de `#modal-element` ou la sélection active `getSelectedElementsForBulkActionLocal()`), évitant toute modification du contrôleur volumineux `elementEditorAndMediaModal.ts` (`⚠`) et respectant strictement la limite `< 600` lignes de `src/ui/bootstrapApp.ts`.
  - *Persistance synchronisée :* les listes enregistrées de destinataires sont conservées dans `AppState.parametres.calendar_transfer_config` et persistées via `saveStateToStorage()` (et donc sauvegardées automatiquement dans les exports JSON/ZIP et synchronisations Cloud/SAF, jamais en `localStorage` volatile).

