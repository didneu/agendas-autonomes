# Stratégie Fondatrice de Bascule `v1 ➔ Remix` (« Cami le Carmalin »)

> **STATUT DU DOCUMENT :** Feuille de route stratégique adoptée le `12/12/2026` et consolidée le `13/12/2026` — **Étape 0 `🔒 VERROUILLÉE`**, **Plan chronologique de l'Étape 1 (`Phases 1A–1D`, `v2.0.0.0`) validé**, et **refontes fondatrices intégrées** (*Magasin Canonique Indépendant `Option 2`*, *Micro-Noyau Strict à 6 Compartiments `Option B` + 5 Invariants Jour 1 + TS DOM pur / CSS natif*, *séparation canonique `REGLES_EVOLUTIONS.md` généraliste / `REGLES_CONCEPTION_DEV.md` propre à l'app*, et **6 Prises Extensibles Jour 1 pour la création libre Mode Simple / futur Mode Expert, Multi-Médias dont Audio et Capteurs PWA/Capacitor**). Ce document constitue la **source unique de vérité pour le protocole de transition `v1.8.0.8 ➔ Remix AI Studio`**, le diagnostic `v1.8.0.8` et l'inventaire d'extraction depuis `/reference_historique_v1/`.
> **Répartition avec les règles & annexes (Source unique de vérité, [`REGLES_EVOLUTIONS.md §1.3`](./REGLES_EVOLUTIONS.md)) :** la méthodologie universelle en 10 phases et le critère d'aiguillage (« Test des 3 OUI ») résident dans [`REGLES_EVOLUTIONS.md`](./REGLES_EVOLUTIONS.md), les règles normatives de conception et de développement propres à *Cami le Carmalin* dans [`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md), les règles d'ergonomie et d'interface dans [`REGLES_UI.md`](./REGLES_UI.md), les spécifications métier/écrans dans [`ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md), les schémas techniques détaillés dans [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) (`§1`–`§10`), et le découpage en paliers/jalons dans [`ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md) (`§2`).
> **Lien Fichier Maître :** Rattaché aux arbitrages stratégiques et architecturaux de [`Reflexion_Generalisation_Agendas_Universels.md`](./Reflexion_Generalisation_Agendas_Universels.md) (*Grille d'arbitrage, `§4.1.12` à `§4.1.17` — 19 arbitrages validés*).

---

## Table des matières

- **1. Origine & Question Fondatrice du Développeur** — *Portée : contexte d'arbitrage après le 1er module « États personnalisés » et décision stratégique vers la Mère Déclarative*
- **2. Constat Factuel & Diagnostic de l'Existant (`v1.8.0.8`)** — *Portée : volumétrie réelle mesurée (`99 081` l. TS, `2 602` l. HTML, `275/275` tests), saturation de l'UI impérative vs capital algorithmique des couches basses*
- **3. Analyse Comparative & Les 3 Piliers Consolidés de la Cible v2** — *`[Transversal]` Portée : comparaison `Voie A vs Voie B adoptée` et synthèse opérationnelle des 3 refontes + 6 prises extensibles Jour 1 (Données `Option 2`, Code `Option B` + TS DOM/CSS natif + `FieldRegistry` + multi-médias audio + capteurs, Gouvernance des Règles Groupe 1 / Groupe 2)*
  - 3.1. Comparatif des Voies (`Voie A` vs `Voie B adoptée`)
  - 3.2. Synthèse des 3 Piliers Architecturaux Consolidés (`Données`, `Code` & `Règles`) & 6 Prises Extensibles Jour 1
- **4. Protocole Officiel de Bascule `v1 ➔ Remix` en 4 Étapes** — *`[Transversal]` Portée : séquence officielle (`Étape 0` à `Étape 3`), gel `v1.8.0.8`, report du `Lot Précurseur`, archivage `/reference_historique_v1/`, protocole préalable d'adaptation des règles (`1C`), révision documentaire (`1D`), Look & Feel (`Étape 2`) et paliers `3A–3C` + `Jalon E.7`*
  - 4.1. Étape 0 : Sanctuarisation & Figeage du Référentiel d'Or (`v1.8.0.8`) — `🔒 VERROUILLÉE (13/12/2026)`
  - 4.2. Étape 1 : Remix AI Studio, Archivage Historique, Adaptation des Règles (`1C`) & Révision de la Documentation (`1D`) — *Plan `1A–1D` validé (`13/12/2026`)*
  - 4.3. Étape 2 : Définition Prioritaire du Look & Feel & Verrouillage de `REGLES_UI.md`
  - 4.4. Étape 3 : Lancement de la (Ré)implantation Incrémentale (`Paliers 3A, 3B, 3C` & Extension `Jalon E.7`)
- **5. Inventaire Chirurgical d'Extraction depuis `/reference_historique_v1/` vs Conceptions Neuves** — *Portée : algorithmes éprouvés à transplanter par compartiment v2 (`DataWorker`, `ComputeWorker`, `Theme/Renderer`) et modules neufs à prompter (incluant prises extensibles, multi-médias audio, capteurs et moteur AST)*
- **6. Statut Vivant du Document & Prochain Point d'Action** — *Portée : état courant consolidé (19 arbitrages + triptyque de règles) et actions immédiates attendues*

---

## 1. Origine & Question Fondatrice du Développeur

À l'issue de l'achèvement complet du 1er module indépendant *« États personnalisés » & « Sélection de modules »* (`Prompts 1 à 11/11`, correctif `Option B` et parité « Zéro Trace » validés sur la `v1.8.0.8`, `/REPRISE_TRAVAIL.md` repassé à `INACTIF`), la mise en œuvre a démontré la solidité du modèle modulaire tout en révélant la lourdeur d'évolution d'une interface HTML impérative historique. Le **Lot Précurseur** (*Annuaire Email + Passerelle `.ics`*, 7 prompts prêts) ainsi que les Jalons `E.1` à `E.6` ont donc été évalués au regard de la trajectoire la plus durable :

> *« Qu'est-ce qui serait à la fois le plus simple à créer et à maintenir, le plus rapide à développer, le plus généralisé (factorisation de l'application entière), le plus facile et complet à paramétrer par l'utilisateur : continuer à partir de l'application existante en la fignolant avant de la faire évoluer vers une version plus factorisée ; ou analyser l'application pour la recréer entièrement ensuite, sous forme de template archétypal et de ses modules fonctionnels archétypaux, après avoir pensé et généré le corps de la partie mère de l'application ? »*

Cette décision a ensuite été approfondie avant le Remix (`13/12/2026`) par trois refontes structurantes visant une **indépendance totale des données vis-à-vis du code**, une **étanchéité mécanique des compartiments de code**, et une **séparation nette entre règles méthodologiques universelles et règles propres à l'application**.

---

## 2. Constat Factuel & Diagnostic de l'Existant (`v1.8.0.8`)

L'audit direct du dépôt (`v1.8.0.8`, `275/275` tests réussis) révèle une nette asymétrie entre la saturation de la couche visuelle impérative et la grande maturité des couches techniques basses :

- **Volumétrie réelle mesurée :** **`99 081` lignes** de TypeScript applicatif hors tests, **`2 602` lignes** de HTML statique dans `index.html`, et **`31 854` lignes** de tests automatisés.
- **Concentration des contrôleurs historiques (comparée aux plafonds v1 de [`/REGLES_PROJET.md §2.2`](../REGLES_PROJET.md)) :**
  - `src/domain/filtersSearchAndSort.ts` : **4 224** l. *(plafond < 5 500 l.)* ;
  - `src/storage/ioAndSync/storageSyncEngine.ts` : **4 121** l. *(plafond < 5 500 l.)* ;
  - `src/ui/views/listAndDailyViews.ts` : **4 045** l. *(plafond < 5 500 l.)* ;
  - `src/ui/modals/elementEditorAndMediaModal.ts` : **3 548** l. *(modale < 4 800 l.)* ;
  - `src/ui/bootstrapApp.ts` : **594** l. *(plafond < 950 l.)* et `src/logic.ts` : **503** l. *(façade < 900 l.)* ;
  - `index.html` : **2 602** l. *(plafond < 3 000 l.)*.
- **Diagnostic architectural :**
  1. **UI impérative non factorisable à 56 modèles :** chaque champ et dialogue repose sur du HTML codé en dur manipulé impérativement ; greffer 56 archétypes et 10 briques sur ce socle multiplierait le couplage et les régressions.
  2. **Capital technique éprouvé dans les couches basses :** primitives Android SAF / Google Drive virtuel, fusion 3-voies, connecteurs OAuth2 Google Drive / OneDrive, coffre `PBKDF2 / AES-GCM`, moteurs ZIP (`DeflateRaw`) et tableurs `.xlsx` / CSV, récurrences hiérarchiques WBS, Service Worker PWA et générateur HTML autonome.

---

## 3. Analyse Comparative & Les 3 Piliers Consolidés de la Cible v2

### 3.1. Comparatif des Voies (`Voie A` vs `Voie B adoptée`)

| Critère | Voie A : Évolution incrémentale sur l'existant | Voie B adoptée : (Ré)implantation from scratch autour du Micro-Noyau & Magasin Canonique |
| :--- | :--- | :--- |
| **Simplicité & maintenance** | **Faible :** impose de manipuler des contrôleurs UI de 3 500–4 200 lignes tout en les refactorant à chaud. | **Optimale dès l'origine :** 6 compartiments étanches en sous-modules courts (`150` à `400–600` l.) en TypeScript DOM pur + CSS natif, verrouillés par `architectureGuard.test.ts`. |
| **Rapidité & risque** | **Illusoire :** rapide sur une retouche locale, lente et risquée sur 56 archétypes. | **Rapide et sécurisée :** zéro réécriture à l'aveugle grâce à la transplantation chirurgicale depuis `/reference_historique_v1/` et à des Templates JSON purs (`0` octet JS au boot). |
| **Indépendance & performance** | **Partielle :** données et UI restent couplées au schéma v1 monolithique. | **Totales :** Magasin Canonique fixe (`5` structures dans `SQLite-Wasm + OPFS`), pagination `30–80` l. dans `DataWorker`, `ComputeWorker` paresseux et `56` Carnets en projections déclaratives. |

### 3.2. Synthèse des 3 Piliers Architecturaux Consolidés (`Données`, `Code` & `Règles`) & 6 Prises Extensibles Jour 1

Avant le lancement du Remix, trois refontes structurantes et un socle d'extensibilité créative ont verrouillé l'architecture cible (les règles normatives complètes résident en source unique dans [`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md) et les schémas détaillés dans [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)) :

1. **Pilier Données — Magasin Canonique Indépendant du Code (`Option 2` + Invariants Jour 1, [`REGLES_CONCEPTION_DEV.md §3`](./REGLES_CONCEPTION_DEV.md)) :**
   - Indépendance absolue entre données utilisateur et code applicatif : **5 structures fixes** (`records`, `links`, `spaces` typé par `kind` `'carnet' | 'user_blueprint' | 'user_module' | 'shared_catalog' | 'app_global_preferences'`, `derived_indexes` locaux jetables non synchronisés incluant `derived_field_values`, et `sync_journal + media_blobs` multi-médias `image`/`audio`/`video`/`document` strictement hors SQLite) répliquées intégralement sur chaque appareil (PC Windows/macOS/Linux & Mobile) dans **`SQLite-Wasm + OPFS`** (`opfs-sahpool` sans `COOP/COEP`, coordination multi-onglets `Web Locks` + `BroadcastChannel`, mode privé/Incognito borné `~10–15 Mo` sans chargement massif de médias + bandeau d'avertissement/`beforeunload`, et `storage.persist()` + sauvegarde externe).
   - Aucune table SQL créée par Carnet ou par Brique : chaque Carnet et chaque Brique opère en projection déclarative (`owner_carnet_id`, `facets.<brique_id>`, conventions réservées **`facets.custom`** indexé par `field_id` UUIDv7 immuable et **`facets.u_<module_uuid>`** pour les futurs Modules utilisateur, chiffrement ciblé `vault_scope` `AES-GCM`, montants financiers en centimes `INTEGER`).
   - **Résilience & Sync sans conflit dès le Jour 1 :** identifiants **`UUIDv7`** (y compris `field_id`), horloges **`HLC`** + tombstones datés (`deleted_at`) + **fusion champ par champ** dans `DeltaSync` (bi-transport Drives/SAF et `PHP/MySQL` CORS), **`schema_version` + « Unknown-Field Pass-Through »**, **`PRAGMA quick_check` + sauvegarde OPFS** avant migration, et exception strictement bornée d'un **micro-cache visuel anti-flash (`<= 3` clés jetables dans `localStorage`)** resynchronisé depuis `spaces`.
2. **Pilier Code — Micro-Noyau Strict, 6 Compartiments Étanches & Prises Créatives/Capteurs (`Option B`, [`REGLES_CONCEPTION_DEV.md §2 & §4.4`](./REGLES_CONCEPTION_DEV.md)) :**
   - Coquille vierge `index.html < 150` l., **TypeScript pur + DOM natif (`0` framework UI — ni React, ni Preact)** et **CSS natif pur (`src/theme/*.css`, zéro Tailwind)** + 6 primitives partagées `src/ui-kit/` + **`FieldRegistry` déclaratif unique** (partagé entre 56 Templates, champs personnalisés Mode Simple et futurs Modules Expert) + micro-dictionnaire `src/i18n/fr.json` (`t()`, zéro sélecteur de langue factice).
   - 6 compartiments étanches : `src/contracts/` (`0` octet runtime, embarquant dès le Jour 1 `FieldDefinition`, `SavedViewConfig`, `UserBlueprint`, `UserModuleDefinition`, `FormulaAstNode` et `SensorAdapterContract`), `src/kernel/` (`< 15 %`, aveugle aux Briques/Templates, `CommandBus` + **`Undo/Redo` 30 actions** avec toast *Annuler*), `src/data-engine/` (`DataWorker` permanent paginant `30–80` l.), `src/compute/` (`ComputeWorker` paresseux `0 Mo` au repos — max `2` Workers, futur hôte du sandbox AST sans code), `src/renderer/` + `src/views/` (`import()`), `src/briques/` (10 Briques en `import()`, **zéro import croisé**) & `src/templates/` (56 manifestes JSON purs).
   - **Capteurs & Sécurité absolue :** pont capteurs bi-couche **`WebSensorBridge`** (PWA) / **`NativeCapacitorSensorBridge`** (Android `.apk`, ex. podomètre cumulatif / `Health Connect`) avec consentement explicite et repli manuel garanti ; verrouillage mécanique dans `architectureGuard.test.ts` (anti-cycles, anti-imports horizontaux, zéro couleur codée en dur hors `src/theme/`, zéro donnée métier dans `localStorage`, **zéro `eval()` / `new Function()`**, test de parité « Zéro Trace » obligatoire par Brique).
3. **Pilier Gouvernance — Séparation stricte des Règles (`Groupe 1` vs `Groupe 2` + « Test des 3 OUI ») :**
   - **`REGLES_EVOLUTIONS.md`** ne porte plus que la méthodologie universelle en 10 phases (réutilisable sur toute future application), les obligations de lecture/relecture anti-oubli et le **« Test des 3 OUI »** (`§1.3`) ;
   - **`REGLES_CONCEPTION_DEV.md`** centralise en source unique les règles normatives de conception et de développement propres à *Cami le Carmalin* (y compris `BriquePlugin` `§4.2`, `CarnetBlueprint` `§4.3`, et Création Libre / Multi-Médias / Capteurs / Sécurité Mode Expert `§4.4`) ;
   - **`REGLES_UI.md`** centralise l'ergonomie, la divulgation progressive `Mode Simple` / futur `Mode Expert` (zéro bouton grisé), l'affichage léger multi-médias, les thèmes, `src/theme/` et les interactions ;
   - `/REGLE_SYSTEME_AI_STUDIO.md` et `/ARCHITECTURE_MAP.md` imposent déjà la lecture de `REGLES_CONCEPTION_DEV.md` dès l'amorce, tandis que `/REGLES_PROJET.md` reste aligné sur la `v1.8.0.8` figée jusqu'à sa bascule officielle en **Phase `1C`**.

---

## 4. Protocole Officiel de Bascule `v1 ➔ Remix` en 4 Étapes

```
Étape 0 (Gel v1.8.0.8 & Consolidation règles/archi)
➔ Étape 1 (Remix 1A ➔ Archivage 1B ➔ Bascule Règles 1C ➔ Révision Docs 1D)
➔ Étape 2 (Look & Feel, Design Tokens CSS natif & Verrouillage REGLES_UI.md)
➔ Étape 3 (Implantation Incrémentale Paliers 3A ➔ 3B ➔ 3C, puis Extension Jalon E.7 Mode Expert)
```

### 4.1. Étape 0 : Sanctuarisation & Figeage du Référentiel d'Or (`v1.8.0.8`) — `🔒 VERROUILLÉE (13/12/2026)`
- **Statut :** **`🔒 VALIDÉE ET VERROUILLÉE` le `13/12/2026` par le développeur.** Le correctif `Option B & Zéro Trace` sur les États personnalisés et la synchro CSV locale étant achevé (`/REPRISE_TRAVAIL.md` `INACTIF`, `275/275` tests validés), la **`v1.8.0.8` est officiellement gelée et sanctuarisée comme Référentiel d'Or** (le `Jalon S.4` est gelé pour toute retouche cosmétique et réservé aux seuls éventuels bogues bloquants).
- **Consolidation documentaire pré-Remix achevée (`13/12/2026`) :** l'ensemble des **19 arbitrages** (`Option 2` Données, `Option B` Code, 5 Invariants Jour 1, TS DOM pur / CSS natif / micro-cache anti-flash, **Création libre Mode Simple / futur Mode Expert + Multi-Médias audio + Capteurs PWA/Capacitor + 6 prises Jour 1**) ainsi que la création de `REGLES_CONCEPTION_DEV.md`, le dédoublonnage des annexes (`ANNEXE_2 §6.1–§6.2`, `ANNEXE_3 §3`) et la mise à jour de `/REGLE_SYSTEME_AI_STUDIO.md` ont été finalisés avant duplication. Un **dernier Push v1** embarque cet état complet juste avant la création du Remix.
- **Report acté du Lot Précurseur (`Annuaire Email + Passerelle .ics`) :** afin de préserver un gel propre de la `v1.8.0.8`, le Lot Précurseur est **reporté pour être intégré directement dans le Palier `3B`** de la nouvelle implantation, en réutilisant intégralement sa spécification verrouillée ([`ANNEXE_1 §7`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md) ; [`ANNEXE_2 §9`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)).

### 4.2. Étape 1 : Remix AI Studio, Archivage Historique, Adaptation des Règles (`1C`) & Révision de la Documentation (`1D`) — *Plan `1A–1D` validé (`13/12/2026`)*
- **Conseil — Choix du modèle IA (Plan gratuit Free Tier : `Flash Lite`, `Flash`, `Hydrogen`, `Neon`, [`REGLES_EVOLUTIONS.md §1.6`](./REGLES_EVOLUTIONS.md)) :**
  - *Application à l'Étape 1 :* **Phase `1A`** (`[Développeur]`, aucun modèle requis) ; **Phase `1B`** (`Flash`) ; **Phase `1C` / `Étape 1b`** (`Neon` ou `Hydrogen` pour la proposition, puis `Flash` pour l'application validée) ; **Phase `1D`** (`Flash`, ou `Hydrogen` si arbitrage transversal dense).
- **Arbitrages validés pour le nouveau dépôt Remix (`13/12/2026`) :**
  - *Version initiale du nouveau projet :* **`v2.0.0.0`** *(distincte de la `v1.8.0.8` figée)* ;
  - *Identité `metadata.json` :* passage du champ `"name"` à **`"Cami le Carmalin"`** dès la Phase `1B` *(en plus du titre HTML, du manifeste PWA et de la description)* ;
  - *Principe anti-empiétement :* le développeur gère exclusivement AI Studio, GitHub et les validations ; l'IA gère exclusivement les fichiers internes du dépôt.

#### Phase 1A — Duplication, isolation GitHub et ouverture du nouveau projet
1. **`[Développeur] -`** Effectuer le **Push final de consolidation documentaire** sur le dépôt GitHub actuel de la v1 *(push initial v1.8.0.8 déjà effectué le `13/12/2026` ; ce dernier push fige aussi `REGLES_CONCEPTION_DEV.md`, les 19 arbitrages et le nouveau `/REGLE_SYSTEME_AI_STUDIO.md` avant de ne plus jamais modifier le dépôt v1)*.
2. **`[Développeur] -`** Créer un **nouveau dépôt GitHub vide** dédié à la nouvelle application *(ex. `cami-le-carmalin`, sans fichier README initial)*.
3. **`[Développeur] -`** Dans Google AI Studio, cliquer sur **Remix** *(ou Dupliquer)* à partir du projet `v1.8.0.8` actuel pour créer le nouveau projet autonome.
4. **`[Développeur] -`** Renommer le nouveau projet AI Studio en **« Cami le Carmalin »** dans la barre supérieure d'AI Studio.
5. **`[Développeur] -`** Dans le panneau **GitHub** du nouveau projet AI Studio, connecter ce projet au **nouveau dépôt GitHub vide** *(jamais à l'ancien dépôt v1)*.
6. **`[Développeur] -`** Ouvrir le panneau **System Instructions** du nouveau projet AI Studio et y copier-coller intégralement la nouvelle règle de `/REGLE_SYSTEME_AI_STUDIO.md` *(incluant `REGLES_CONCEPTION_DEV.md`)*.
7. **`[Développeur] -`** Ne déplacer aucun fichier à la main ; ouvrir un **nouveau chat vierge** dans le nouveau projet et envoyer l'ordre de lancement : *« Lance la Phase 1B de l'Étape 1 : archivage dans `/reference_historique_v1/` et identité Cami le Carmalin (`v2.0.0.0`) »*.

#### Phase 1B — Archivage du Référentiel d'Or et coquille neuve *(par l'IA)*
8. **`[IA] -`** Lire `/REGLES_PROJET.md`, `/REPRISE_TRAVAIL.md`, `/regles-evolutions/REGLES_EVOLUTIONS.md`, `/regles-evolutions/REGLES_CONCEPTION_DEV.md` et la présente Stratégie de bascule.
9. **`[IA] -`** Vérifier que `/reference_historique_v1/` n'existe pas encore, puis déplacer l'ancien `src/` *(84 fichiers, tests inclus)* et l'ancien `index.html` vers `/reference_historique_v1/` *(~170 opérations fichiers, bien sous la limite GitHub de 500 fichiers)*.
10. **`[IA] -`** Archiver dans `/reference_historique_v1/` les anciens fichiers de prompts racine (`Module-Etats-personalisés-Nouveaux_Prompts.md` terminé et `Invitations-agenda-ICS-Nouveaux_Prompts.md` conservé en référence pour le `Palier 3B`), ainsi que `firebase-applet-config.json` s'il reste inutilisé ; auditer `package.json` pour retirer les dépendances devenues mortes (ex. `firebase` inutilisé) ; conserver actifs à la racine `/regles-evolutions/`, `.github/`, `scripts/` *(adaptés ensuite)* et les assets utiles de `public/` *(icônes PWA, `sw.js`, `storage_bridge.php`, `manifest.webmanifest`)*.
11. **`[IA] -`** Exclure `/reference_historique_v1/` dans `tsconfig.json` et `vite.config.ts` afin que le compilateur et la PWA ne chargent plus l'ancien code.
12. **`[IA] -`** Poser une coquille neutre minimale et compilable en **TypeScript pur + DOM natif (`0` framework)** et **CSS natif (`zéro Tailwind`)** (`index.html < 150` lignes avec `<div id="cami-root"></div>` + `src/appEntry.ts` minimal affichant *« Cami le Carmalin — Socle en préparation (`v2.0.0.0`) »*) afin que l'aperçu AI Studio reste sain sans erreur.
13. **`[IA] -`** Mettre à jour l'identité du nouveau projet : version initiale **`v2.0.0.0`**, `metadata.json` (`"name": "Cami le Carmalin"` + description), `index.html` (`<title>` et métadonnées), `public/manifest.webmanifest` et `/README.md`.
14. **`[IA] -`** Vérifier la compilation propre (`compile_applet` + `lint_applet`) et fournir au développeur un message de commit prêt à copier.
15. **`[Développeur] -`** Vérifier rapidement que l'aperçu affiche l'écran temporaire sans erreur, puis faire un **Push** vers le **nouveau dépôt GitHub** avec le message fourni.

#### Phase 1C (`Étape 1b`) — Protocole d'adaptation des règles *(sous accord explicite du développeur)*
16. **`[IA] -`** Ne modifier encore **aucun** fichier de règles ; conformément à [`/REGLES_PROJET.md §2.0`](../REGLES_PROJET.md), analyser et présenter point par point les adaptations proposées pour :
    - `/REGLES_PROJET.md` *(basculé uniquement ici afin de préserver la cohérence v1 jusqu'à la Phase `1B` : ajout de `REGLES_CONCEPTION_DEV.md` dans la liste canonique `§2.0` & `§5`, nouveaux plafonds `150–400/600` l., `index.html < 150` l., DAG étanche à 6 compartiments sans import horizontal, **TypeScript pur + DOM natif sans framework UI**, **CSS natif `src/theme/` sans Tailwind**, **micro-cache visuel anti-flash `<= 3` clés dans `localStorage` resynchronisé depuis `spaces`**, invariants PWA/SAF/Zéro Trace, version de départ `v2.0.0.0` et `"name": "Cami le Carmalin"`)* ;
    - `/ARCHITECTURE_MAP.md` *(carte vierge prête pour la nouvelle arborescence à 6 compartiments, avec **migration du détail normatif des 6 règles Android SAF `§4` vers `REGLES_CONCEPTION_DEV.md §5`** et simple lien retour)* ;
    - `/regles-evolutions/REGLES_EVOLUTIONS.md` & `/regles-evolutions/REGLES_CONCEPTION_DEV.md` *(vérification finale de cohérence entre règles généralistes Groupe 1 et règles propres à Cami le Carmalin Groupe 2)* ;
    - `/REGLE_SYSTEME_AI_STUDIO.md` *(vérification si un ajustement complémentaire est utile)* ;
    - un nouveau `src/__tests__/architectureGuard.test.ts` verrouillant mécaniquement : plafonds de taille, étanchéité DAG (zéro cycle, zéro import horizontal entre Briques ou Vues, zéro import des Briques/Templates depuis le noyau/rendu), **interdiction de toute couleur codée en dur hors `src/theme/`**, **interdiction de toute donnée métier dans `localStorage` (hors micro-cache visuel `<= 3` clés)**, **interdiction absolue d'`eval()` et de `new Function()`** et présence des `## Table des matières` incluant `REGLES_CONCEPTION_DEV.md` *(en gardant `REGLES_UI.md` ouvert pour l'Étape 2)*.
17. **`[IA] -`** **S'arrêter et attendre** la validation écrite explicite du développeur.
18. **`[Développeur] -`** Relire les propositions d'adaptation, demander d'éventuelles corrections, puis donner son accord écrit (*« J'approuve les adaptations des règles de l'Étape 1b »*).
19. **`[IA] -`** Appliquer exactement les adaptations validées, exécuter le nouveau `architectureGuard.test.ts` et fournir le message de commit.
20. **`[Développeur] -`** Si `/REGLE_SYSTEME_AI_STUDIO.md` a changé, copier-coller la nouvelle version dans le panneau **System Instructions** d'AI Studio, puis faire un **Push** sur le nouveau dépôt GitHub.

#### Phase 1D — Révision et adaptation de la documentation d'évolution pour le déroulement Remix
21. **`[IA] -`** Auditer et adapter l'ensemble du dossier `/regles-evolutions/` au nouveau point de départ `v2.0.0.0` du dépôt Remix selon le **« Test des 3 OUI »** (`REGLES_EVOLUTIONS.md §1.3`) :
    - actualiser les références d'emplacements de code et d'identifiants DOM v1 (`AppState.parametres`, `#modal-personnes`, `#modal-element`, `#selection-action-bar`, `src/storageEngine.ts`) vers `/reference_historique_v1/` et les cibles v2 (`spaces`, `DataWorker`, `src/ui-kit/`) dans `Inventaire`, `ANNEXE_1 §7` et `ANNEXE_2 §9` ;
    - aligner les statuts du Pipeline et des jalons dans `Reflexion`, `ANNEXE_3`, `Resume_Sequentiel` et `Resume_Suivi_Global` sur la trajectoire active **Étape 2 ➔ Paliers `3A` ➔ `3B` ➔ `3C` ➔ `Jalon E.7`** *(sans redites v1 inutiles)* ;
    - préparer l'ordre du jour opérationnel de l'**Étape 2** *(revue et verrouillage de `REGLES_UI.md`)* ;
    - vérifier la cohérence inter-fichiers, les liens Markdown, la non-duplication et toutes les `## Table des matières`, puis exécuter `architectureGuard.test.ts`.
22. **`[IA] -`** Présenter le récapitulatif des adaptations documentaires effectuées et fournir le message de commit prêt à copier.
23. **`[Développeur] -`** Relire la documentation d'évolution adaptée, faire un **Push** sur le nouveau dépôt GitHub, puis donner son accord pour **verrouiller l'Étape 1 (`🔒 VERROUILLÉE`)** et passer à l'**Étape 2** (*Look & Feel* et verrouillage de `REGLES_UI.md`) dans un **nouveau chat vierge**.

### 4.3. Étape 2 : Définition Prioritaire du Look & Feel & Verrouillage de `REGLES_UI.md`
Avant de coder le Micro-Noyau et `UniversalRenderer`, l'identité visuelle, l'ergonomie tactile et les gabarits d'interface sont consolidés dans [`REGLES_UI.md`](./REGLES_UI.md) (`§1`–`§5`) sur la base du socle UI v2 verrouillé : **CSS natif pur (`src/theme/*.css`, zéro Tailwind)**, **6 Primitives UI en TypeScript DOM pur (`src/ui-kit/`) + `FieldRegistry`**, **dictionnaire `src/i18n/fr.json` (`t()`)**, **micro-cache visuel anti-flash `<= 3` clés**, **toast discret *Annuler* (`Undo/Redo`)**, **ergonomie légère multi-médias (images, notes vocales audio, vidéo, documents) et divulgation progressive Mode Simple** (sans exposer aucun contrôle « Mode Expert » ni bouton capteur absent), catalogue des 72+1 icônes Clay 3D, 4 thèmes WCAG AA (dont le Thème « Léger »), `VisualSignature`, poignées invisibles, zéro `scale()`, croix `×`, sélecteur en 2 onglets (+ *Mes modèles*) et Écran d'Accueil First-Run.
- **Porte de sortie formelle :** **verrouillage officiel de [`REGLES_UI.md`](./REGLES_UI.md)** par le développeur avant le démarrage de l'Étape 3 *(et finalisation du DDL SQL exact — dont `derived_field_values` et `media_blobs` multi-médias — + interfaces `src/contracts/` pour verrouiller la Phase 4 avant le Palier `3A`)*.

### 4.4. Étape 3 : Lancement de la (Ré)implantation Incrémentale (`Paliers 3A, 3B, 3C` & Extension `Jalon E.7`)
La construction démarre sur la coquille vierge (`index.html < 150` l.) dans le strict respect de [`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md) et des schémas de [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) (`§1`–`§10`), selon les **3 paliers testables (`3A ➔ 3B ➔ 3C`) suivis de l'extension `Jalon E.7`** articulés avec les jalons `E.1`–`E.7` dans [`ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md §2`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md) :
- **Palier `3A` *(Socle, Magasin Canonique, Micro-Noyau & 6 Prises Extensibles Jour 1)* :** `src/contracts/` (`0` octet runtime, incluant `FieldDefinition`, `SavedViewConfig`, `UserBlueprint`, `UserModuleDefinition`, `FormulaAstNode`, `SensorAdapterContract`), `src/theme/*.css` (CSS natif zéro Tailwind) + `src/ui-kit/` (6 primitives TS DOM pur + `FieldRegistry`), `src/i18n/fr.json` (`t()`), micro-cache visuel `<= 3` clés anti-flash, `DataWorker` (`SQLite-Wasm + OPFS` `opfs-sahpool` sans `COOP/COEP` identique PC & Mobile, garde-fous multi-onglets `Web Locks`/`BroadcastChannel`, mode privé/Incognito borné `~10–15 Mo` sans médias lourds + `beforeunload`, `storage.persist()`, 5 structures fixes dont `spaces.kind`, `facets.custom`/`facets.u_<id>`, `derived_field_values` et `media_blobs` multi-médias audio/vidéo/docs hors SQLite, `UUIDv7`/`HLC`/`Unknown-Field Pass-Through`/`PRAGMA quick_check`, `DeltaSync`, OAuth2/SAF, coffre `AES-GCM`, `shared_catalogs`), `ComputeWorker` paresseux, `src/kernel/` (`< 15 %`, `CommandBus` + `Undo/Redo` 30 actions), `UniversalRenderer` & Écran d'Accueil premier lancement ;
- **Palier `3B` *(Parité fonctionnelle v1 + `.ics`)* :** **Template JSON `#1 Carnet d'échéances`**, Socle Commun complet (`WBS`, 7 Statuts verrouillés, récurrences, filtres/tris/Regex, Annuaire, médias OPFS/SAF multi-médias + vignettes, exports HTML/A4), module isolé **`carnet1LegacyMigrator.ts`**, **Brique E `États personnalisés`** (avec test automatisé de parité « Zéro Trace ») et **Lot Précurseur reporté (`Annuaire Email` + `Passerelle .ics` RFC 5545)** ;
- **Palier `3C` *(Montée en gamme modulaire, Mode Simple & `.apk`)* :** **Briques `A`–`J`** étanches (zéro import croisé, chacune avec son test « Zéro Trace »), **55 autres Templates JSON (`#2–#56`)** déployés selon les 4 vagues, **Création Libre Mode Simple** (Carnet vierge ou adapté, sauvegarde en `UserBlueprint`, 12 champs utiles dont audio `MediaRecorder` et mesures de capteurs via `WebSensorBridge` + repli manuel), **Lot `E.2.2`** (personnalisation des teintes/récurrences par thème), vues calendaires `E.5` et finances/amis/alarmes/`.apk` Capacitor + **`NativeCapacitorSensorBridge`** (`E.6`) ;
- **Extension `Jalon E.7` *(Mode « Expert » & Studio Créatif — branché sans refonte)* :** interrupteur *Mode Expert*, Studio de Carnet avancé (multi-sections, conditionnel, multi-vues nommées, KPI, liens inter-Carnets, capteurs périodiques), Modules déclaratifs (`UserModuleDefinition` sur `facets.u_<id>`), moteur de formules AST sécurisé dans `ComputeWorker` (`formulaEngine.ts`, zéro `eval()`/`new Function()`), règles bornées, gabarits HTML déclaratifs et partage JSON audité.

---

## 5. Inventaire Chirurgical d'Extraction depuis `/reference_historique_v1/` vs Conceptions Neuves

| Nature | Composants concernés | Compartiment v2 & Traitement cible |
| :--- | :--- | :--- |
| **Algorithmes transplantés** *(éprouvés en `v1.8.0.8`)* | Moteur hiérarchique de récurrences (`recurrenceMath.ts`, `recurrenceEngine.ts`) · Moteur ZIP (`DeflateRaw`) & adaptateurs `.xlsx` / CSV · Chiffrement `PBKDF2 / AES-GCM` (`CredentialVault`). | **`src/compute/` (`ComputeWorker` paresseux)** : extraction chirurgicale sans réécriture spéculative + suites de tests `node:test` transplantées. |
| **Primitives stockage & synchro transplantées** *(éprouvés en `v1.8.0.8`)* | Primitives FSA / Android SAF (`readSafCompatibleBytes`, `openSafCompatibleWritable`, repli Base64, `writable_file_v1`) · Connecteurs OAuth2 Google Drive / OneDrive · Logique de fusion multi-appareils. | **`src/data-engine/` (`DataWorker` permanent)** : adaptation aux contrats `DeltaSync` (`HLC`, fusion champ par champ) + tests de non-régression SAF (6 familles). |
| **Assets & exports transplantés** *(éprouvés en `v1.8.0.8`)* | Catalogue des 72+1 icônes Clay 3D (`<symbol>`) · Générateur HTML 100 % autonome (`docs/*.html`, impressions A4) · Service Worker PWA (`sw.js`). | **`src/theme/`, `src/ui-kit/`, `src/renderer/` & `public/`** : intégration directe en CSS natif + TS DOM pur (zéro `jsPDF`). |
| **Conceptions neuves** *(prompts dédiés)* | `src/contracts/` (`0` octet, incluant `FieldDefinition`, `SavedViewConfig`, `UserBlueprint`, `UserModuleDefinition`, `FormulaAstNode`, `SensorAdapterContract`) · `src/kernel/` (`< 15 %`, `CommandBus` + `Undo/Redo` 30 actions) · `src/theme/*.css` (Design Tokens) + `src/ui-kit/` (6 primitives TS DOM pur + `FieldRegistry` dont lecteur/enregistreur audio) + `src/i18n/fr.json` (`t()`) · `DataWorker` (Magasin Canonique `5` structures `UUIDv7`/`HLC`/`Pass-Through`/`PRAGMA quick_check`, `spaces.kind`, `derived_field_values`, `media_blobs` multi-médias hors SQLite + `DeltaSync` + pagination `30–80` l.) · `ComputeWorker` (vignettes image/vidéo `OffscreenCanvas`, moteur financier exact centimes `INTEGER`, scan ISBN/EAN, futur `formulaEngine.ts` AST pur en `E.7`) · Ponts capteurs `WebSensorBridge` (`3C`) & `NativeCapacitorSensorBridge` (`E.6`) · `UniversalRenderer`, `ViewPlugin` (`import()`), Écran d'Accueil, 10 Briques étanches, 56 Templates JSON, éditeur Mode Simple (`3C`) & Studio Mode Expert (`E.7`) · `carnet1LegacyMigrator.ts` · `calendarTransferGateway.ts` (`.ics` RFC 5545 en `3B`) · `powerGovernor.ts`. | Conception neuve en sous-modules courts (`150` à `400–600` l.) conformes à [`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md) (DAG étanche, zéro import croisé, zéro couleur hors `src/theme/`, zéro `eval()`/`new Function()`, parité « Zéro Trace » obligatoire par Brique). |

---

## 6. Statut Vivant du Document & Prochain Point d'Action

1. **Statut consolidé (`13/12/2026`) :** **Étape 0 `🔒 VALIDÉE ET VERROUILLÉE`** (`v1.8.0.8`, `275/275` tests, `/REPRISE_TRAVAIL.md` `INACTIF`) ; **19 arbitrages** validés (`§4.1.1`–`§4.1.17`, incluant Données `Option 2`, Code `Option B`, 5 Invariants Jour 1, TS DOM pur / CSS natif / micro-cache anti-flash, **Création Libre Mode Simple / futur Mode Expert `E.7`, Multi-Médias audio, Capteurs PWA/Capacitor & 6 prises Jour 1**) ; **triptyque de règles** opérationnel (`REGLES_EVOLUTIONS.md` généraliste + Test des 3 OUI · `REGLES_CONCEPTION_DEV.md` propre à *Cami le Carmalin* · `REGLES_UI.md`) ; **Plan chronologique de l'Étape 1 (`Phases 1A–1D`, `v2.0.0.0`, `"name": "Cami le Carmalin"`)** prêt à exécuter.
2. **Prochain point d'action :**
   - Vérifier que les **System Instructions** d'AI Studio contiennent bien la version à jour de `/REGLE_SYSTEME_AI_STUDIO.md` *(incluant `REGLES_CONCEPTION_DEV.md`)* ;
   - Effectuer le **dernier Push v1** sur le dépôt GitHub actuel pour figer l'ensemble de cette consolidation documentaire ;
   - Exécuter les **étapes 2 à 7 de la Phase `1A`** (nouveau dépôt GitHub vide, Remix AI Studio, renommage, connexion au nouveau dépôt, copie des System Instructions), puis lancer la **Phase `1B`** (`Flash`) dans un nouveau chat vierge du projet Remix.
