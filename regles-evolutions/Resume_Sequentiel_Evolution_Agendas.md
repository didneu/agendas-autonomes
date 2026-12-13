# Résumé Séquentiel et Exhaustif des Évolutions — « Cami le Carmalin » *(ex-« Mes Agendas Autonomes »)*

> **Demande initiale du développeur : (à respecter pour les mises à jour de ce document)** 
>  *« En te basant Sur les fichiers descriptifs d'évolution (Fichier principal des réflexions et ses annexes), Fais-moi un résumé (inclus et détaille individuellement chacune des phases prévues) séquentiel Simple court et exhaustifs De toutes les choses à faire Qui sont déjà prévues. Intercale En gras Les paragraphes (avec le même niveau de résumé) de tout ce qu'il manque pour arriver À finaliser l'évolution de l'application. »  
>  
> **Source documentaire :** Fichier Maître (`Reflexion_Generalisation_Agendas_Universels.md`), Stratégie de bascule (`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`), Règles UI (`REGLES_UI.md`) et les 3 annexes spécialisées (`ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md`, `ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`, `ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md`).  
> **Méthodologie :** Pipeline officiel en 10 phases régi par `/regles-evolutions/REGLES_EVOLUTIONS.md`.  
> **Convention de lecture :** Les sections et actions prévues sont présentées en texte standard ; **les paragraphes en gras intercalés détaillent de manière concise tout ce qu'il manque pour parvenir à finaliser l'évolution**.

---

## Table des matières

- **1. Phase 1 — Assainissement préalable du socle existant (« Socle sain »)** — *Portée : Jalons `S.1` à `S.3`, retrait `jsPDF` (`v1.8.0.8`), `Jalon S.4` gelé pour l'UI et arbitrage de bascule*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **2. Phase 2 — Cadrage stratégique et périmètre de l'évolution (`🔒 VERROUILLÉE`)** — *Portée : vision « Cami le Carmalin » (56 Carnets) et synthèse des 10 blocs / 19 arbitrages validés*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **3. Phase 3 — Spécifications fonctionnelles détaillées (Annexe 1)** — *Portée : 56 archétypes, 4 régimes, 7 regroupements, transfert inter-Carnets, Écran d'Accueil, création libre Mode Simple / Mode Expert, multi-médias audio, capteurs et fiches unitaires restantes*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **4. Phase 4 — Spécifications techniques & Contrats d'architecture (Annexe 2)** — *Portée : Micro-Noyau Strict (< 15 %), 6 compartiments étanches, 2 Workers (`DataWorker`/`ComputeWorker`), 6 prises extensibles Jour 1, Templates JSON purs, Magasin Canonique Indépendant (`records`, `links`, `spaces`, `derived_indexes`, `sync_journal + media_blobs`), capteurs PWA/Capacitor, `DeltaSync`, `.apk` et schémas SQL à compléter*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **5. Phase 5 — Feuille de route globale des Paliers et Jalons d'Évolution (Annexe 3)** — *Portée : module `États` achevé (`11/11`), bascule `v1 ➔ Remix`, Paliers `3A–3C` (avec `Lot Précurseur` en `3B`, Mode Simple & `Lot E.2.2` en `3C`) et jalons `E.1` à `E.7`*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **6. Phase 6 — Découpage en lots du jalon actif** — *Portée : règles de découpage en paquets autonomes sans dépendance circulaire*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **7. Phase 7 — Préparation des ressources** — *Portée : inventaire et vérification préalable des outils, hébergements ou SDK externes*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **8. Phase 8 — Préparation du contexte & Rédaction des Prompts** — *Portée : inspection ciblée, découpage en étapes (`1/N`) et rédaction des prompts Obsidian*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **9. Phase 9 — Implémentation chirurgicale** — *Portée : intégration du code étape par étape sans raccourci ni régression*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **10. Phase 10 — Validation, Verrouillage & Boucles de progression** — *Portée : chaîne de tests, recette humaine, documentation, push GitHub et boucles de progression*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser

---

## 1. Phase 1 — Assainissement préalable du socle existant (« Socle sain »)

### Déjà prévu au plan d'action (Annexe 3 §1)
- **Jalon S.1 :** Audit et correction des cas limites de calculs dans le domaine pur (`src/domain/` : dates ISO/FR, calculs de fin de mois et années bissextiles, récurrences cycliques, compteurs et arborescence hiérarchique WBS) avec pose de tests automatisés de non-régression.
- **Jalon S.2 :** Audit et renforcement du moteur de stockage et de synchronisation (`src/storage/`), contrôle de robustesse du coffre-fort chiffré (`PBKDF2 / AES-GCM`), vérification des écritures atomiques et des flux virtuels Android SAF / FSA.
- **Jalon S.3 :** *(Option 1 validée)* Élagage du code mort et retrait du DOM des boutons/onglets factices, masquage propre sans bouton grisé en préservant en coulisses le socle Serveur PHP et le Coffre PIN. *(Sous-lot `<symbol>` accompli en `v1.8.0.6` ; suppression de `jsPDF` et des 2 entrées PDF obsolètes accomplie en `v1.8.0.8`.)*
- **Jalon S.4 (Volet Développeur) :** Finitions utilisateur *(gelé pour toute retouche cosmétique sur l'ancienne UI suite à la stratégie de bascule `v1 ➔ Remix`, strictement réservé aux éventuels bogues bloquants)*.

### Ce qu'il manque pour finaliser cette étape
**L'Étape 0 (`Figeage et sanctuarisation de la v1.8.0.8 comme Référentiel d'Or`, `275/275` tests, `/REPRISE_TRAVAIL.md` `INACTIF`) est officiellement validée et verrouillée (`🔒 VERROUILLÉE` le `13/12/2026`), et le plan chronologique détaillé de l'Étape 1 (`Phases 1A–1D`, démarrage `v2.0.0.0`, `"name": "Cami le Carmalin"`) est consigné dans [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md §4.2`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md). Il ne reste plus qu'à lancer la Phase `1A` (dernier Push v1, nouveau dépôt GitHub vide et Remix AI Studio) pour exécuter l'Étape 1.**

---

## 2. Phase 2 — Cadrage stratégique et périmètre de l'évolution (`🔒 VERROUILLÉE`)

### Déjà prévu au plan d'action (Fichier Maître §1–§2)
- Cadrage de la vision de **« Cami le Carmalin »** (*Le Carnet Malin à votre Image*), plateforme de **56 Carnets Universels à parité** (28 Grand public + 28 Petites entreprises avec notices particulières, 4 régimes temporels, PWA + APK Android, `SQLite-Wasm + OPFS` et `DeltaSync`).
- Enregistrement des **10 blocs structurants** regroupant les **19 arbitrages** validés (`Reflexion §1`) :
  1. *Socle sain préalable :* audit, correction et élagage des boutons grisés en Phase 1 ;
  2. *Distribution PWA + APK :* abandon définitif du monolithe HTML de l'application entière (les documentations et exports passent en HTML autonome hors-ligne précaché dans `docs/`) ;
  3. *Architecture mobile Local-First :* Micro-Noyau Strict (< 15 %) + 6 compartiments étanches + 2 Workers mutualisés (`DataWorker`/`ComputeWorker`) + Templates JSON purs, base SQLite-Wasm OPFS (`opfs-sahpool` sans en-têtes COOP/COEP) et DeltaSync bi-transport ;
  4. *Invariants métier :* **7 Statuts système verrouillés** (`Activé`, `Nouveau`, `En attente`, `Bloqué`, `Reporté`, `Terminé`, `Supprimé`) + **1er module indépendant « États personnalisés »** (`Sélection de modules`), tables partagées (`shared_catalogs`), Thème « Léger » et poignées invisibles (`REGLES_UI.md`) ;
  5. *Ordonnancement séquentiel des jalons :* enchaînement logique validé de E.1 à E.6, suivi de l'extension `Jalon E.7` (Mode Expert) ;
  6. *Biens mixtes (Voilier / Locatif) :* **Poste unique comptable** + **Étiquettes/Biens héritées** sans double comptage, rendement locatif net ($\text{Recettes} - \text{Charges}$) et couverture des charges ;
  7. *Patrimoine & Simulateur :* 4 poches, **quote-part `%`**, **suivi unitaire `Quantité × Valeur`** hors-ligne et **simulateur pluriannuel « Et si ? »** (1–10 ans) non destructif ;
  8. *Dettes & Apports entre amis :* calcul journalier exact ($C \times t \times \frac{j}{365}$), amortissement, supplément, multi-prêteurs, apports en nature (barèmes, abattements, Annuaire) ;
  9. *Découplage progressif :* migration validée des **26 paramètres** codés en dur/locaux vers `AppState.parametres` (`spaces` — configuration du Carnet & `app_global_preferences` en cible) avec rétrocompatibilité totale ;
  10. *Arbitrage stratégique vers la Mère Déclarative from scratch (`12/12/2026`), Magasin Canonique (`Option 2`), Micro-Noyau Strict (`Option B`) & Création Libre Mode Simple / Mode Expert (`13/12/2026`) :* bascule officielle vers une (ré)implantation propre via Remix AI Studio en sanctuarisant la `v1.8.0.8` dans `/reference_historique_v1/` selon le protocole en 4 étapes détaillé dans [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md), adossée au Magasin Canonique Indépendant (`ANNEXE_2 §2`), au Micro-Noyau Strict (`ANNEXE_2 §1`) et aux **6 prises extensibles Jour 1** (`ANNEXE_2 §10`).

### Ce qu'il manque pour finaliser cette étape
**Aucun point en attente : la Phase 2 est officiellement validée et verrouillée (`🔒 VERROUILLÉE`).**

---

## 3. Phase 3 — Spécifications fonctionnelles détaillées (Annexe 1)

### Déjà prévu au plan d'action (Annexe 1 §1–§8)
- Spécification des **56 archétypes de Carnets à parité** présentés en **2 onglets + filtre** (*Particuliers & Famille* `#1`–`#28` : RDV, Objets, Idées, Projets, Comptes, Amis, Santé, Occasion, Locations, Entretien, Abonnements, Fêtes, Cuisine/Anti-Gaspi, Courses, Garanties, Jardin/Plantes, Habitudes, Valises, Voyages, Animaux, Cadeaux, Corvées, Révisions, Sport, Cave FIFO, Garde alternée/Aidants, Congés/RTT, Bénévolat ; *Petites entreprises & Indépendants* `#29`–`#56` : Chantiers, Stock seuils, Devis/Factures, Flotte, Éditorial, RDV clientèle, Sur-mesure, Gîtes, SAV comptoir, Marchés, Prospects, Fournisseurs, Sous-traitants, Équipe, Forfaits d'heures, HACCP, EPI, Formations, Échéances TPE, Notes de frais, Dépôt-vente, Lots prod., Photo/Livrables, Contrats entretien, Conciergerie, Livraisons, Bons cadeaux, Sinistres).
- Définition des 4 régimes temporels transversaux : Horaire strict, Journée entière, Multi-journées, Intemporel sans date.
- Spécification des fonctionnalités transversales : **7 regroupements documentés** (public 2 onglets, cartographie des 10 briques `Annexe 2 §6.4`, **Pivot central + 6 bassins de ponts inter-Carnets** `Annexe 1 §3.9`, gabarits d'écran, confidentialité/valeur probante, capteurs/terrain et 4 vagues de priorité `Annexe 1 §3.10`), boucle `Cuisine ⇄ Courses`, connecteurs gratuits non figés, notices HTML (`Documentation`), Prêts & Emprunts, scan caméra hors-ligne, 9 vues, exports (`.zip`, `.xlsx`, `.ics`, `.html`) et **Création Libre en 2 niveaux (`Annexe 1 §8`)** : Mode Simple (Carnets/Modèles perso, 12 champs utiles dont médias audio/vidéo/docs et capteurs avec repli manuel) vs futur Mode Expert (`Jalon E.7`).

### Ce qu'il manque pour finaliser cette étape
**Il manque l'approfondissement unitaire des 56 fiches d'archétypes et la rédaction des cas limites fonctionnels accompagnés d'exemples chiffrés d'entrée/sortie vérifiés (balances d'équité entre amis au centime près, simulation patrimoniale chiffrée, fiches santé), puis votre validation formelle et le verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 3.**

---

## 4. Phase 4 — Spécifications techniques & Contrats d'architecture (Annexe 2)

### Déjà prévu au plan d'action (Annexe 2 §1–§10)
- Architecture **Micro-Noyau Strict (< 15 %)** (`Option B` validée le `13/12/2026`, `index.html < 150` l., `TypeScript pur + DOM natif` sans framework UI, `src/contracts/` 0 octet runtime + **6 prises extensibles Jour 1**, `src/kernel/` avec `CommandBus` + **`Undo/Redo` 30 actions**, **CSS natif pur `src/theme/` (zéro Tailwind) & `src/ui-kit/` + `FieldRegistry`**, **`src/i18n/fr.json`**, `DataWorker` paginant 30–80 lignes + `ComputeWorker` paresseux avec futur sandbox AST sans `eval()`, `UniversalRenderer` + Vues en `import()`, 10 Briques étanches sans import croisé et 56 Templates en manifestes JSON purs) verrouillée mécaniquement par `architectureGuard.test.ts`.
- Modèle de stockage Local-First `SQLite-Wasm + OPFS` (`opfs-sahpool` sans `COOP/COEP`, micro-cache visuel anti-flash `<= 3` clés dans `localStorage` resynchronisé depuis `spaces`) structuré en **Magasin Canonique Indépendant du Code (`Option 2` validée le `13/12/2026`)** autour de **5 structures fixes** (`records` avec `facets.custom`/`facets.u_<id>`, `links`, `spaces` typé par `kind` incluant `user_blueprint`, `user_module`, `shared_catalog` & `app_global_preferences`, `derived_indexes` locaux reconstructibles avec `derived_field_values`, `sync_journal + media_blobs` multi-médias audio/vidéo/docs hors SQLite), doté des **5 invariants Jour 1** (**`UUIDv7`**, **`HLC`** + tombstones + fusion champ par champ, `schema_version` + **« Unknown-Field Pass-Through »**, **`PRAGMA quick_check`** + sauvegarde OPFS pré-migration), avec projections déclaratives par Carnet/Brique, isolation `owner_carnet_id` / `facets.<brique_id>` (« Zéro Trace »), chiffrement sélectif `vault_scope` et persistance durable `Lot E.2.2`.
- Contrats normalisés des briques (`BriquePlugin` : cycle `mount`/`unmount` « Zéro Trace », `Option B` sur `facets.<brique_id>`, préparation aux transferts inter-Carnets, audit pré-récupération des anciens Carnets), des templates JSON (`CarnetBlueprint`/`CarnetInstance`), des capteurs (`SensorAdapterContract` : `WebSensorBridge` PWA + `NativeCapacitorSensorBridge` `.apk`) et du module isolé de migration historique v1 (`carnet1LegacyMigrator.ts`).
- Moteur différentiel `DeltaSync` bi-transport sur `sync_journal` avec fusion champ par champ par `HLC` (Drives virtuels/SAF OU serveur PHP/MySQL avec CORS), encapsulation Android `.apk` (`Capacitor`, `hasFragileUserData="true"`) et gouverneur d'énergie `powerGovernor.ts`.

### Ce qu'il manque pour finaliser cette étape
**Il manque l'écriture du DDL SQL exact des 5 briques fixes du Magasin Canonique (`records`, `links`, `spaces`, `derived_indexes` dont `FTS5` et `derived_field_values`, `sync_journal`, `media_blobs` multi-médias, clés étrangères, index B-Tree `UUIDv7`/`HLC` et enveloppe `vault_scope`), la formalisation définitive des contrats TypeScript de `src/contracts/` (`CommandBus` + `Undo/Redo`, `BriquePlugin`, `ViewPlugin`, `CarnetBlueprint`, `FieldDefinition`, `SavedViewConfig`, `UserBlueprint`, `UserModuleDefinition`, `FormulaAstNode`, `SensorAdapterContract`, `UniversalRenderer`, `carnet1LegacyMigrator`) et les schémas de migration JSON `v1.7.1.7` ➔ Magasin Canonique SQLite, suivis du verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 4.**

---

## 5. Phase 5 — Feuille de route globale des Paliers et Jalons d'Évolution (Annexe 3)

### Déjà prévu au plan d'action (Annexe 3 §2)
- Module `États personnalisés` entièrement achevé sur la base `v1.8.0.8` (**1–11/11 ✅** + correctif `Option B & Zéro Trace`, `275/275` tests) servant de référence comportementale aux futures briques.
- Découpage incrémental de la nouvelle implantation en **3 Paliers (`3A ➔ 3B ➔ 3C`) + Extension `Jalon E.7`** intégrant les jalons `E.1` à `E.7` (le protocole de transition `v1 ➔ Remix` étant piloté par [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md §4`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)) :
  - *Palier `3A` (Socle Mère, Magasin Canonique SQLite & 6 Prises Jour 1) :* coquille `< 150` l., `TypeScript DOM pur` (`0` framework), `src/contracts/` (dont prises extensibles), CSS natif `src/theme/` (zéro Tailwind) + `src/ui-kit/` + `FieldRegistry`, `src/i18n/fr.json`, micro-cache visuel `<= 3` clés, `SQLite-Wasm + OPFS` (`records`, `links`, `spaces.kind`, `derived_field_values`, `sync_journal + media_blobs` multi-médias, `UUIDv7`/`HLC`, `PRAGMA quick_check`, Unknown-Field Pass-Through), `DeltaSync`, OAuth2/SAF, coffre, `shared_catalogs`, Micro-Noyau (`Undo/Redo`) & Écran d'Accueil.
  - *Palier `3B` (Parité fonctionnelle v1 + Lot Précurseur reporté) :* **Template `#1 Carnet d'échéances`**, Socle Commun complet, `carnet1LegacyMigrator.ts`, **Brique E `États personnalisés`** et **Lot Précurseur reporté (`Annuaire Email` + `Passerelle .ics` RFC 5545)**.
  - *Palier `3C` (Montée en gamme `E.2.2`, Mode Simple & `E.3`–`E.6`) :* **Lot `E.2.2`** (personnalisation guidée des couleurs/récurrences), **Briques `A`–`J`**, **56 Templates à parité en 2 onglets** déployés selon les **4 vagues de priorité** (`ANNEXE_1 §3.10`), **Création Libre Mode Simple** (Carnets/Modèles perso, 12 champs utiles dont audio & `WebSensorBridge`), Prêts/Emprunts, scan caméra hors-ligne, vues calendaires `E.5`, Livre des comptes/Amis/alarmes/`Capacitor` `.apk` + `NativeCapacitorSensorBridge` (`E.6`).
  - *Extension `Jalon E.7` (Mode « Expert » & Studio Créatif) :* Studio de Carnet avancé (multi-sections, conditionnel, multi-vues, KPI, liens, capteurs périodiques), Modules déclaratifs (`UserModuleDefinition`), moteur de formules AST sécurisé dans `ComputeWorker` (zéro `eval()`/`new Function()`), règles bornées, gabarits HTML déclaratifs et partage JSON audité.

### Ce qu'il manque pour finaliser cette étape
**Les arbitrages stratégiques (`Paliers 3A–3C`, report du `Lot Précurseur` en `3B` et du `Lot E.2.2` en `3C`, consolidation de `REGLES_UI.md` en `Étape 2`) étant intégrés dans l'Annexe 3 et la Stratégie, il manque votre validation formelle de cette feuille de route consolidée et son verrouillage officiel (`🔒 VERROUILLÉE`) au titre de la Phase 5.**

---

## 6. Phase 6 — Découpage en lots du jalon actif

### Déjà prévu au plan d'action (Pipeline §2.6)
- Découpage séquentiel du jalon actif (de E.1 à E.6) en petits lots autonomes, bornés et sans cycle (`Domaine ➔ Stockage ➔ Interface ➔ Impressions/Exports & Tests`).
- Respect des règles de calibrage légères : 1 seule couche DAG, 1 à 3 fichiers cibles et max 350–400 lignes modifiées par étape.

### Ce qu'il manque pour finaliser cette étape
**Pour chaque jalon abordé, il manque la formalisation de la liste de ses lots unitaires, la vérification de l'absence de cycle de dépendance, la validation par vos soins et le verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 6.**

---

## 7. Phase 7 — Préparation des ressources

### Déjà prévu au plan d'action (Pipeline §2.7)
- Identification et inventaire préalable de tous les prérequis externes pour le lot ou jalon actif : hébergement PHP/MySQL avec CORS autorisé (si synchro serveur), keystore Android et SDK/outils PC pour compilation locale `.apk`, ou acte formel d'absence de dépendance externe.

### Ce qu'il manque pour finaliser cette étape
**Pour chaque jalon ou lot requérant des ressources externes, il manque l'installation, la configuration, la documentation et la vérification opérationnelle des accès, suivies de votre confirmation formelle et du verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 7 avant toute rédaction de prompt.**

---

## 8. Phase 8 — Préparation du contexte & Rédaction des Prompts

### Déjà prévu au plan d'action (Pipeline §2.8)
- Inspection ciblée (`grep` + plage de lignes) des fichiers concernés et rédaction dans `Nouveaux_Prompts.md` au format Obsidian (blocs à quatre accents graves ````).
- Découpage systématique en micro-étapes autonomes (`Étape 1/N`, `<= 350–400 lignes`, max 1 module `⚠` par étape) avec ordre technique imposé : `npm run lint` (`tsc --noEmit`) en premier, puis test unitaire ciblé.

### Ce qu'il manque pour finaliser cette étape
**Pour chaque lot, il manque la rédaction effective du prompt (ou de la séquence d'étapes `1/N`), la levée explicite de tous les cas limites d'entrée/sortie, votre relecture attentive, votre accord formel et le verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 8 avant toute injection de code.**

---

## 9. Phase 9 — Implémentation chirurgicale

### Déjà prévu au plan d'action (Pipeline §2.9)
- Intégration chirurgicale du code d'une seule étape à la fois dans le strict périmètre du prompt verrouillé, sans raccourci, en préservant l'autonomie PWA hors-ligne, les flux SAF/FSA et les plafonds modulaires.

### Ce qu'il manque pour finaliser cette étape
**Pour chaque étape ou prompt de lot, il manque l'exécution technique du code, la résolution des éventuelles erreurs de compilation immédiates et la livraison d'un code compilable sans erreur (`compile_applet`) pour entrée directe en Phase 10.**

---

## 10. Phase 10 — Validation, Verrouillage & Boucles de progression

### Déjà prévu au plan d'action (Pipeline §2.10)
- Contrôles automatisés gradués (`npm run lint` en premier, test unitaire ciblé par étape, puis `npm test` + build PWA + contrôle des plafonds `architectureGuard.test.ts` en fin de lot).
- Recette humaine, mise à jour documentaire (`/ARCHITECTURE_MAP.md`, Bloc Exécutif du Fichier Maître, Résumé séquentiel), commit/push GitHub systématique et application des 3 boucles (d'étapes, de lots, de jalons).

### Ce qu'il manque pour finaliser cette étape
**Pour chaque étape, lot ou jalon, il manque l'exécution complète de la chaîne de vérification technique, votre recette fonctionnelle humaine, votre validation écrite explicite, l'envoi du commit sur GitHub et le verrouillage formel (`🔒 VERROUILLÉE`) actant la fin de l'itération avant d'enchaîner sur la suivante jusqu'à finalisation intégrale de l'application.**
