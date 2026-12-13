# Annexe 3 — Feuille de Route Détaillée des Jalons & Découpage

> **RÔLE DE CE FICHIER (ANNEXE DU FICHIER MAÎTRE `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`) :**
> Ce document définit la séquence logique stricte de réalisation des grands jalons cohérents (Phase 1 d'assainissement préalable et Jalons d'évolution E.1 à E.6 de la Phase 5), leurs livrables associés et les règles de calibrage des lots.
> **Gouvernance :** sans plafond global de lignes (`REGLES_EVOLUTIONS.md §1.3`). Lire intégralement toute section marquée `[Transversal]` applicable au contexte ainsi que chaque section dont la `Portée` correspond au besoin.

---

## Table des matières

- **1. Phase 1 — Jalons d'Assainissement Préalable (« Socle Sain »)** — *Portée : remise à niveau complète du code existant avant les grandes évolutions (`S.1`–`S.3`) et volet finitions du développeur (`S.4`)*
  - Jalon S.1 : Audit & Assainissement du Domaine Métier Pur — *Portée : dates, récurrences, arborescence WBS et tests de non-régression dans `src/domain/`*
  - Jalon S.2 : Audit Stockage, Synchronisation & Robustesse Virtual SAF — *Portée : écritures atomiques, conflits multi-appareils, Google Drive/Android SAF et coffre-fort chiffré*
  - Jalon S.3 : Élagage des Options Grisées & Factorisation Vectorielle — *Portée : retrait des entrées factices, préservation PHP/PIN et refactorisation SVG `<symbol>`*
  - Jalon S.4 : Finitions Utilisateur, Ajustements Visuels & Derniers Ajouts ou Retraits Ciblés (Volet Développeur) — *Portée : affinage fonctionnel, retouches d'interface visuelle et ajustements bornés exécutés de manière souple avant verrouillage de la Phase 1*
- **2. Phase 5 — Feuille de Route des Paliers & Jalons d'Évolution (`Paliers 3A–3C` et `E.1`–`E.7`)** — *Portée : tableau de correspondance `Paliers 3A–3C ⇄ Jalons`, Lot Précurseur reporté en `3B`, détail des jalons `E.1`–`E.7` et modèle IA Free Tier recommandé*
  - Tableau de correspondance des Paliers (`3A, 3B, 3C`) et des Jalons — *Portée : articulation Socle/Mère (`3A`) ➔ Parité v1 + `.ics` (`3B`) ➔ Briques `A`–`J`, 56 Templates & Mode Simple (`3C`) ➔ Mode Expert (`E.7`)*
  - Lot Précurseur (reporté au `Palier 3B`) : Annuaire Email (`Lot A`) & Passerelle Universelle `.ics` (`Lot B`) — *Portée : champ email dans l'Annuaire, transfert `.ics` multi-destinataires et spécification verrouillée*
  - Jalon E.1 : Socle Technique, Application Mère Déclarative & Premier Module Satellite — *Portée : allègement du démarrage, chargement dynamique, 6 prises extensibles Jour 1 et calculs financiers exacts aux centimes*
  - Jalon E.2 : Ergonomie Générale, Thème « Léger » & Gabarits d'Édition — *Portée : thème Léger (accompli), personnalisation différée des couleurs/récurrences (`Lot E.2.2`) et exports HTML autonomes*
  - Jalon E.3 : Régimes Temporels, Tables Partagées, Paramètres & SQLite-Wasm — *Portée : 4 régimes, catalogues partagés (`shared_catalogs`), 26 paramètres, Magasin Canonique `SQLite-Wasm + OPFS` (`derived_field_values`, `media_blobs` multi-médias) et `DeltaSync`*
  - Jalon E.4 : Les 56 Archétypes de Carnets, Création Libre Mode Simple, Prêts, Scan & Fusions — *Portée : identité « Cami le Carmalin », déploiement en 4 vagues des 56 Carnets, Mode Simple (Carnets/Modèles perso, 12 champs utiles dont audio & capteurs PWA), notices, connecteurs web, prêts et scan caméra*
  - Jalon E.5 : Nouvelles Vues Calendaires & Restructuration d'Affichage — *Portée : vue Semaine par colonnes, Planning multi-semaines, Année thermique et défilement fluide*
  - Jalon E.6 : Finances Personnelles, Amis, Alarmes, Capteurs Natifs & APK Android — *Portée : Livre des comptes/Patrimoine, Comptes entre amis, alarmes locales, pont `NativeCapacitorSensorBridge` et empaquetage `.apk` Capacitor*
  - Jalon E.7 : Mode « Expert » & Studio Créatif Déclaratif *(ultérieur)* — *Portée : interrupteur Mode Expert, Studio de Carnet avancé, Modules déclaratifs utilisateur (`UserModuleDefinition`), moteur de formules AST sécurisé dans `ComputeWorker`, règles bornées, gabarits HTML et partage JSON*
- **3. Règles de Calibrage Strict des Lots (Phase 6) et des Étapes (Phase 8)** — *`[Transversal]` Portée : renvoi en source unique vers `REGLES_EVOLUTIONS.md §3.1 & §2.10.1`*

---

## 1. Phase 1 — Jalons d'Assainissement Préalable (« Socle Sain »)

Avant de lancer le développement des nouveaux archétypes de Carnets, le socle existant est audité et allégé :

### Jalon S.1 : Audit & Assainissement du Domaine Métier Pur (`src/domain/`)
- **Objectifs :** Détection et résolution des bogues résiduels sur les calculs de dates, récurrences et arborescences WBS.
- **Livrables :**
  - Correction des cas limites identifiés sur les fins de mois et années bissextiles.
  - Couverture systématique par tests automatisés de non-régression dans `src/__tests__/`.
- **Statut :** `🔒 Gelé sur v1.8.0.8 (Étape 0 verrouillée le 13/12/2026 — suites de non-régression reprises en Paliers 3A/3B)`.

### Jalon S.2 : Audit Stockage, Synchronisation & Robustesse Virtual SAF
- **Objectifs :** Vérification des écritures atomiques, gestion des conflits multi-appareils et résilience en cas de coupure réseau.
- **Livrables :**
  - Validation des flux FSA / SAF avec le test d'intégration `storageConnection.test.ts`.
  - Contrôle de l'absence de régression sur le coffre-fort chiffré (`PBKDF2 / AES-GCM`).
- **Statut :** `🔒 Gelé sur v1.8.0.8 (Étape 0 verrouillée le 13/12/2026 — repris par la transplantation SAF/Coffre du Palier 3A)`.

### Jalon S.3 : Élagage des Options Grisées & Factorisation Vectorielle *(Option 1 validée)*
- **Objectifs :** Élimination du code mort ou factice (« Zéro bouton grisé pour développement ultérieur »).
- **Livrables :**
  - Retrait du code et du DOM des boutons/onglets grisés non actifs (*Statistiques & Vélocité*, *Multi-utilisateurs*, *Pomodoro*, *WBS réflexif*, *Verrouillage collaboratif*, *Local Universel*, *WebDAV* et boutons *Google Sheets · En validation*).
  - Masquage propre de l'UI (sans bouton grisé) avec préservation en coulisses du socle **Serveur PHP** et du **Coffre-fort chiffré PIN (`PBKDF2 / AES-GCM`)**.
  - Factorisation des symboles vectoriels SVG via `<symbol>` (`✅ fait en v1.8.0.6`) et suppression de `jsPDF` + des 2 entrées PDF obsolètes (`menu-doc-cdc`, `menu-doc-shots`, `✅ fait en v1.8.0.8`).
- **Statut :** `🔒 Gelé sur v1.8.0.8 (la coquille vierge < 150 l. de la Mère Déclarative élimine nativement tout HTML mort)`.

### Jalon S.4 : Finitions Utilisateur, Ajustements Visuels & Derniers Ajouts ou Retraits Ciblés *(Volet Développeur)*
- **Objectifs :** Stabiliser une base agréable et exempte de bogue bloquant avant d'engager les grandes évolutions structurelles.
- **Périmètre & Exécution :** Les fignolages et retouches cosmétiques sur l'ancienne UI sont **officiellement gelés** en vue du passage vers la nouvelle architecture (bascule décrite dans [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)). Le Jalon `S.4` est strictement circonscrit à la résolution des éventuels bogues bloquants résiduels signalés sur l'existant.
- **Statut :** `🔒 Gelé pour les retouches d'interface (Étape 0 verrouillée le 13/12/2026 ; réservé aux seuls éventuels bogues bloquants)`.

---

## 2. Phase 5 — Feuille de Route des Paliers & Jalons d'Évolution (`Paliers 3A–3C` et `E.1`–`E.7`)

L'ordre logique de succession des paliers et jalons garantit que chaque brique repose sur des fondations préalablement testées et verrouillées (la mécanique de transition `v1 ➔ Remix` en 4 étapes est pilotée par [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)) :

### Tableau de correspondance des Paliers (`3A, 3B, 3C`) et des Jalons

| Palier d'implantation | Objectif opérationnel | Jalons & Lots couverts (détails ci-dessous) |
| :--- | :--- | :--- |
| **Palier `3A`** *(Socle & Mère)* | Disposer d'une base neuve compilable, synchronisée, extensible et testable avec Écran d'Accueil. | Socle `E.1` (coquille `< 150` l., Micro-Noyau Strict + `Undo/Redo`, `src/theme/` & `src/ui-kit/` + `FieldRegistry`, `src/i18n/fr.json`, contrats extensibles Jour 1 `ANNEXE_2 §10`, Écran d'Accueil) + socle stockage `E.3` (Magasin Canonique `UUIDv7`/`HLC`/`Pass-Through`/`PRAGMA quick_check`, `spaces.kind`, `derived_field_values`, `media_blobs` multi-médias dont audio, `SQLite-Wasm + OPFS`, `DeltaSync`, OAuth2/SAF, coffre, `shared_catalogs`). |
| **Palier `3B`** *(Parité v1 + `.ics`)* | Retrouver 100 % des usages quotidiens v1 sur base neuve + reprise des anciens agendas. | Fin `E.1` (Template `#1 Carnet d'échéances`, Socle Commun, `carnet1LegacyMigrator.ts`, Brique E `États`) + `E.2` (exports HTML/A4) + **`Lot Précurseur` reporté** (`Email` Annuaire + Passerelle `.ics`). |
| **Palier `3C`** *(Montée en gamme & Mode Simple)* | Déployer les 9 autres briques (`A`–`J`), les 55 autres Templates (`4 vagues`), le **Mode Simple de création libre** et l'`.apk`. | `Lot E.2.2` (couleurs/récurrences) + fin `E.3` (4 régimes, 26 paramètres) + `E.4` (`56` Carnets, **Mode Simple : Carnets/Modèles perso & 12 champs utiles dont médias audio & `WebSensorBridge`**, prêts, scan) + `E.5` (vues calendaires) + `E.6` (finances, amis, alarmes, `.apk` Capacitor + `NativeCapacitorSensorBridge`). |
| **Extension `Jalon E.7`** *(Mode Expert)* | Ouvrir la création avancée sécurisée sans aucune refonte du socle. | `E.7` : interrupteur *Mode Expert*, Studio de Carnet avancé (multi-sections, conditionnel, multi-vues, KPI), Modules déclaratifs (`UserModuleDefinition`), moteur de formules AST dans `ComputeWorker`, règles bornées, gabarits HTML et partage JSON audité. |

### Lot Précurseur (reporté au `Palier 3B`) : Annuaire Email (`Lot A`) & Passerelle Universelle `.ics` (`Lot B`)
- **Positionnement :** spécification verrouillée sans rupture de schéma (`1.7.1.7`), faisant suite à l'achèvement complet du module `États personnalisés` (**`11/11 ✅` + correctif « Zéro Trace » achevé**) et **reportée pour intégration directe dans le Palier `3B`** afin de préserver un gel propre de la `v1.8.0.8`.
- **Contenu :**
  - *Lot A (en dur dans l'Annuaire) :* saisie, validation douce, colonne tableau, persistance brouillon et fiche imprimable du champ `email` des acteurs (`#modal-personnes`).
  - *Lot B (Passerelle `.ics` RFC 5545) :* module domaine `calendarTransferGateway.ts` + modale `calendarTransferModal.ts` + icône dédiée `73B` (`#selection-action-bar` et `#modal-element`), options description/notes décochées par défaut, destinataires multi-emails & listes enregistrées dans `spaces` (`shared_catalogs` / configuration du Carnet), actions strictes Télécharger `.ics` + Partager `.ics` (si supporté).
- **Référence de prompts :** séquence initiale conservée dans `Invitations-agenda-ICS-Nouveaux_Prompts.md` *(archivée dans `/reference_historique_v1/` en Phase `1B`, à réadapter aux modules neufs lors du `Palier 3B`)*.

### Jalon E.1 : Socle Technique, Application Mère Déclarative & Premier Module Satellite
- **Prérequis :** validation du protocole de bascule et verrouillage préalable de [`REGLES_UI.md`](./REGLES_UI.md) selon la feuille de route de transition ([`Strategie_Reimplantation_FromScratch_Mere_Declarative.md §4`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)).
- **Contenu (`Paliers 3A` et `3B`) :**
  - Construction du **Micro-Noyau Strict** (`< 15 %` du code au boot, coquille `< 150` l., `src/contracts/` incluant les **6 prises extensibles Jour 1** `FieldDefinition`/`SavedViewConfig`/`UserBlueprint`/`UserModuleDefinition`/`FormulaAstNode`/`SensorAdapterContract`, `CommandBus` avec `Undo/Redo` 30 actions, `src/theme/` Design Tokens + `src/ui-kit/` 6 primitives + `FieldRegistry`, `src/i18n/fr.json`, `DataWorker` + `ComputeWorker` paresseux, Écran d'Accueil, Moteur de Rendu Universel, Magasin Canonique Indépendant `records`/`links`/`spaces` typé par `kind`/`derived_field_values`/`media_blobs` multi-médias en `UUIDv7`/`HLC`/`Unknown-Field Pass-Through`/`PRAGMA quick_check` et verrouillage anti-couplage `architectureGuard.test.ts` interdisant aussi `eval()`/`new Function()`) ;
  - Implantation du **Template `#1 Carnet d'échéances`** réincarnant fidèlement l'application historique, avec ses briques modulaires (`Brique E` États), le module isolé de migration v1 (`carnet1LegacyMigrator.ts`) et le magasin des médias OPFS/SAF multi-médias (images, audio, vidéo, documents) avec vignettes ;
  - Implémentation des capacités neuves avec prompts dédiés (moteur financier exact aux centimes sans dérive flottante, passerelle `.ics` RFC 5545) et des premières briques réutilisables (150–400/600 l.).
- **Modèle IA Free Tier conseillé :** **`Neon`** *(ou `Hydrogen`, criticité architecturale)*.

### Jalon E.2 : Ergonomie Générale, Thème « Léger » & Gabarits d'Édition
- **Contenu :**
  - *Lot E.2.1 Thème « Léger » (`data-theme="leger"`) :* `✅ Accompli par anticipation en v1.8.0.8 (6/6 étapes validées)`.
  - *Lot E.2.2 Personnalisation guidée des couleurs de thèmes & occurrences récurrentes (différé au `Palier 3C` de la nouvelle implantation) :* adaptation par teinte d'accentuation + nuances auto-contrastées WCAG AA, couleur des occurrences d'éléments récurrents mémorisée par thème et conservée dans `app_global_preferences` (résistante aux mises à jour et réinstallations).
  - Intégration et validation du recueil d'ergonomie [`/regles-evolutions/REGLES_UI.md`](./REGLES_UI.md) (poignées de déplacement invisibles, modales avec croix `×`, contrastes WCAG AA).
  - Nouveaux gabarits éditoriaux A4 aérés et remplacement intégral des documentations/exports PDF par du **HTML 100 % autonome hors-ligne** (`docs/mode-d-emploi.html` précaché par `sw.js` + nouvel onglet, `Export HTML autonome (.html)` — `✅ fait en v1.8.0.8`).
- **Modèle IA Free Tier conseillé :** **`Flash`**.

### Jalon E.3 : Régimes Temporels, Tables Partagées, Paramètres & Socle SQLite-Wasm
- **Contenu :**
  - Prise en charge universelle des 4 régimes temporels (horaire, journée, multi-jours, intemporel).
  - Tables de référence personnalisées partagées inter-Carnets (`shared_catalogs`), Annuaire des Acteurs et intégration progressive des 26 réglages dans `spaces` (configuration du Carnet & `app_global_preferences`, sans régression).
  - Intégration du moteur relationnel local `SQLite-Wasm + OPFS` (VFS `opfs-sahpool` sans `COOP/COEP`).
  - Première version du connecteur différentiel `DeltaSync`.
- **Modèle IA Free Tier conseillé :** **`Neon`** *(ou `Hydrogen`)*.

### Jalon E.4 : Les 56 Archétypes de Carnets (« Cami le Carmalin »), Création Libre Mode Simple, Prêts, Scan & Fusions
- **Contenu :**
  - Bascule du vocable applicatif vers **« Cami le Carmalin »** (terme générique **Carnet**, sélecteur en **2 onglets + recherche rapide** + section *« Mes modèles »*) et déploiement progressif par **4 vagues de priorité** (`ANNEXE_1 §3.10` *Regroupement n°7* : *Vague 1 Noyau Pivot* ➔ *Vague 2 Quotidien/Artisans* ➔ *Vague 3 Grappes rapides* ➔ *Vague 4 Spécialistes*) des **56 templates à parité stricte** (*Particuliers & Famille* `#1`–`#28` et *Petites entreprises & Indépendants* `#29`–`#56`).
  - **Création libre Mode Simple (`ANNEXE_1 §8.1 & §8.3`) :** création guidée d'un Carnet vierge ou adapté, enregistrement en **Modèle personnel (`UserBlueprint`)**, ajout des **12 types de champs utiles** (incluant **médias typés : Photo, Note vocale/Audio `MediaRecorder`, Vidéo courte, Document** et **mesures de capteurs** via `WebSensorBridge` avec repli saisie manuelle systématique) et paramétrage simple des vues/colonnes/groupements.
  - Notices explicatives particulières embarquées par template (affichage à la 1ʳᵉ ouverture + catalogue complet des notices HTML autonomes précachées dans `Menu Principal ➔ Documentation`).
  - Connecteurs Internet gratuits, optionnels et non figés (propositions de recettes depuis le stock frigo, pré-remplissage plante par nom ou photo) avec repli hors-ligne et cache local.
  - Module natif de Prêts & Emprunts connecté à l'Annuaire des Personnes, scan de codes-barres ISBN/EAN hors-ligne via la caméra et moteur de fusions virtuelles de Carnets.
- **Modèle IA Free Tier conseillé :** **`Flash`**.

### Jalon E.5 : Nouvelles Vues Calendaires & Restructuration d'Affichage
- **Contenu :**
  - Vue Semaine par Colonnes avec affichage superposé des Carnets fusionnés.
  - Vue Planning multi-semaines et Vue Année thermique.
  - Navigation temporelle réactive, zoom tactile et défilement virtualisé sans saccade.
- **Modèle IA Free Tier conseillé :** **`Flash`**.

### Jalon E.6 : Finances Personnelles, Amis, Alarmes, Capteurs Natifs & Encapsulation Android .apk
- **Statut de cadrage :** `🔒 Ordonnancement séquentiel E.1 ➔ E.6 validé et verrouillé par l'utilisateur (suivi du Jalon E.7 Mode Expert)`.
- **Contenu :**
  - Archétype *Livre des Comptes & Patrimoine* (Poste principal unique + Étiquettes/Biens héritées sans double comptage, 4 poches, quote-part `%`, suivi unitaire `Quantité × Valeur`, double prévisionnel + simulateur pluriannuel 1–10 ans « Et si ? », rendement net et couverture des charges).
  - Archétype *Comptes Vacances entre Amis* (dettes avec calcul journalier exact $C \times t \times \frac{j}{365}$, amortissement, supplément forfaitaire, multi-prêteurs, recalcul immédiat sur remboursement anticipé, rappel doux d'échéance et apports en nature avec modèles d'équipements/véhicules/hébergements réutilisables dans l'Annuaire).
  - Alarmes locales natives et gestionnaire de réveils programmables.
  - Encapsulation Android `.apk` autonome (`Capacitor` + `android:hasFragileUserData="true"` + scripts de build PC et GitHub Actions) **+ branchement du pont `NativeCapacitorSensorBridge`** exposant les capteurs matériels natifs Android (podomètre cumulatif / `Health Connect` sur période, baromètre, NFC) sur le même `SensorAdapterContract`.
- **Modèle IA Free Tier conseillé :** **`Neon`** *(ou `Hydrogen`)*.

### Jalon E.7 : Mode « Expert » & Studio Créatif Déclaratif *(ultérieur, branché sans refonte sur les prises `Palier 3A`)*
- **Positionnement :** totalement invisible dans l'interface jusqu'à son développement effectif (`REGLES_UI.md §1.3`), puis activable volontairement via un interrupteur dédié dans les Paramètres.
- **Contenu (`ANNEXE_1 §8.2` ; `ANNEXE_2 §10`) :**
  - **Studio de Carnet Expert :** mise en page multi-sections/onglets/grilles, champs et sections conditionnels, multi-vues nommées sauvegardées par Carnet (`SavedViewConfig`), compteurs/totaux d'en-tête (`KPI`), relations typées inter-Carnets via `links`, sources de capteurs périodiques et packaging complet de Modèles Expert (notice + exemples).
  - **Studio de Modules Déclaratifs Utilisateur (`UserModuleDefinition`) :** création de modules nommés réutilisables sur plusieurs Carnets (`facets.u_<id>`), soumis aux mêmes garanties « Zéro Trace » (`Option B`) et transfert inter-Carnets que les Briques natives.
  - **Moteur de Formules & Calculs sans code (`src/compute/formulaEngine.ts`) :** évaluateur AST JSON pur dans `ComputeWorker` (zéro `eval()`/`new Function()`, DAG anti-cycle, quotas stricts, exactitude aux centimes `INTEGER`, agrégations WBS/périodiques/liens), assistant visuel cliquable de construction de formules.
  - **Automatisations locales bornées, Gabarits d'export HTML déclaratifs & Partage JSON audité** (`.cami-template.json` / `.cami-module.json` sans donnée privée).
- **Modèle IA Free Tier conseillé :** **`Neon`** *(criticité sécurité sandbox AST & DAG)*.

---

## 3. Règles de Calibrage Strict des Lots (Phase 6) et des Étapes (Phase 8)

- **Source unique de vérité :** les règles méthodologiques généralistes de calibrage des Lots et des Étapes (ciblage d'une seule couche DAG, plafond de `1` à `3` fichiers et `<= 350–400` lignes par étape, interdiction de modifier plusieurs modules `⚠` dans une même étape et ordre systématique `npm run lint` avant les tests ciblés) résident exclusivement dans **[`REGLES_EVOLUTIONS.md §3.1 & §2.10.1`](./REGLES_EVOLUTIONS.md)** ; les garde-fous et tests spécifiques à *Cami le Carmalin* résident dans **[`REGLES_CONCEPTION_DEV.md §6`](./REGLES_CONCEPTION_DEV.md)**.
