# Résumé du Suivi Global du Projet — « Cami le Carmalin » (Pipeline en 10 Phases & État d'Avancement)

> **RÉFÉRENTIEL OFFICIEL :** Ce document synthétise la feuille de route consolidée du projet « Cami le Carmalin » ordonnée selon le Pipeline officiel en 10 phases, retraçant précisément ce qui a déjà été accompli (**FAIT**) et ce qui reste à exécuter. *(Exempté de Table des matières au titre de [`REGLES_EVOLUTIONS.md §1.3`](./REGLES_EVOLUTIONS.md) en tant que sommaire global en 10 phases.)*

---

## 1. Phase 1 — Assainissement préalable du socle existant (« Socle sain »)
- **1.1. Jalon S.1 :** Audit et correction des cas limites de calculs dans le domaine pur *(en attente ; bascule vers la nouvelle implantation décidée le 12/12/2026)*.
- **1.2. Jalon S.2 :** Audit et renforcement du moteur de stockage et du coffre-fort chiffré *(en attente ; repris par les suites de non-régression de la nouvelle implantation)*.
- **1.3. FAIT partiel (Jalon S.3) :** Factorisation SVG `<symbol>` accomplie en `v1.8.0.6` ; suppression de `jsPDF` et des 2 entrées PDF obsolètes accomplie en `v1.8.0.8` *(retrait des boutons grisés restants gelé avec la `v1.8.0.8` : la coquille vierge `index.html < 150` l. de la Mère Déclarative élimine nativement tout HTML mort)*.
- **1.4. Jalon S.4 (Volet Développeur) :** Finitions utilisateur et retouches visuelles *(gelé pour les retouches cosmétiques suite à l'arbitrage vers la Mère Déclarative, réservé aux éventuels bogues bloquants ; [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md §4.1`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md))*.
- **1.5. FAIT — Étape 0 (`🔒 VERROUILLÉE`), Plan Étape 1 (`1A–1D`) validé & Push final v1 effectué (`13/12/2026`) :** Figeage officiel de la `v1.8.0.8` (`275/275` tests, `/REPRISE_TRAVAIL.md` `INACTIF`) comme **Référentiel d'Or**, consignation du plan chronologique de bascule (`Phases 1A–1D`, version initiale **`v2.0.0.0`**, `"name": "Cami le Carmalin"` dès `1B`, conseil Free Tier 2 temps, [`Strategie §4.2`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)) et **Push final v1.8.0.8 sur le dépôt GitHub v1 réalisé (`Phase 1A étape 1 ✅ FAIT`)** ; suite attendue : `Phase 1A` étapes 2–7 puis `Phase 1B`.

## 2. Phase 2 — Cadrage stratégique et périmètre de l'évolution (`🔒 VERROUILLÉE`)
- **2.1. FAIT :** Cadrage de l'identité cible « Cami le Carmalin », du vocable « Carnet », des 56 archétypes (`28 + 28`) et des **10 blocs / 19 arbitrages** structurants (dont la séparation Mode Simple / futur Mode Expert `E.7`).
- **2.2. FAIT :** Abandon du monolithe HTML et adoption de la PWA 100 % hors-ligne + documentation HTML autonome (`v1.8.0.8`).
- **2.3. FAIT :** Arbitrage stratégique vers la **Mère Déclarative from scratch** via Remix AI Studio (`Voie B`), sanctuarisation prévue de la `v1.8.0.8` dans `/reference_historique_v1/` et protocole officiel de bascule en 4 étapes consignés dans [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md).

## 3. Phase 3 — Spécifications fonctionnelles détaillées (Annexe 1)
- **3.1. FAIT :** Formalisation des 56 archétypes de Carnets, des 7 regroupements documentés, de l'Écran d'Accueil au premier lancement, de la préparation modulaire lors des transferts inter-Carnets, ainsi que de la **création libre Mode Simple (12 champs utiles dont audio/vidéo/docs et capteurs) et du futur Mode Expert (`ANNEXE_1 §8`)**.
- **3.2. Approfondissement unitaire :** Rédaction des fiches individuelles, cas limites et exemples chiffrés d'entrée/sortie *(à finaliser avant verrouillage Phase 3)*.

## 4. Phase 4 — Spécifications techniques & Contrats d'architecture (Annexe 2)
- **4.1. FAIT :** Consolidation du **Micro-Noyau Strict (< 15 %, `Option B` : `index.html < 150` l., `TypeScript DOM pur` sans framework, `src/contracts/` 0 octet + 6 prises extensibles Jour 1, 6 compartiments étanches sans import croisé, `CommandBus` avec `Undo/Redo`, CSS natif `src/theme/` sans Tailwind + `src/ui-kit/` + `FieldRegistry`, `src/i18n/fr.json`, `DataWorker` + `ComputeWorker` paresseux avec futur sandbox AST sans `eval()`, Vues/Briques en `import()`, 56 Templates JSON purs)**, du **Magasin Canonique Indépendant du Code (`Option 2` : `records` avec `facets.custom`/`facets.u_<id>`, `links`, `spaces` typé par `kind`, `derived_indexes` avec `derived_field_values`, `sync_journal + media_blobs` multi-médias dont audio hors SQLite, `UUIDv7` + `HLC` + fusion champ par champ + « Unknown-Field Pass-Through » + `PRAGMA quick_check` + micro-cache visuel anti-flash `<= 3` clés dans `SQLite-Wasm + OPFS` sans `COOP/COEP`)**, du pont capteurs `SensorAdapterContract` (PWA + `.apk` Capacitor), de `DeltaSync`, de `.apk` Capacitor, du `Triptyque Universel`, du contrat `BriquePlugin` (Zéro Trace, `Option B`, transfert inter-Carnets, audit pré-récupération), de `CarnetBlueprint`/`CarnetInstance` et de `carnet1LegacyMigrator.ts`.
- **4.2. Schéma & Contrats finaux :** Rédaction complète du DDL SQL des 5 briques fixes du Magasin Canonique (dont `FTS5`, `derived_field_values`, `media_blobs` multi-médias et `vault_scope`) et des interfaces finales de `src/contracts/` *(à finaliser avant verrouillage Phase 4)*.

## 5. Phase 5 — Feuille de route globale des Paliers et Jalons d'Évolution (Annexe 3)
- **5.1. FAIT :** Consolidation des **Paliers `3A ➔ 3B ➔ 3C` + Extension `Jalon E.7` (Mode Expert)** (incluant les 6 prises Jour 1 en `3A`, le report du `Lot Précurseur` en `3B`, le Mode Simple & `Lot E.2.2` en `3C`) articulés avec les jalons `E.1` à `E.7` (`ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md §2`).
- **5.2. FAIT :** Intégration du socle `E.2` (`REGLES_UI.md` avec `VisualSignature`, divulgation progressive Mode Simple/Expert, médias légers et inspirations ergonomiques, thème « Léger », exports HTML autonomes en `v1.8.0.8`).

## 6. Phase 6 — Découpage en lots du jalon actif
- **6.1. Séquencement :** Découpage séquentiel des paliers/jalons en lots et sous-modules équilibrés (`150` à `400–600` l.) respectant le DAG sans cycle (`ANNEXE_3 §3`).

## 7. Phase 7 — Préparation des ressources
- **7.1. Prérequis :** Identification et vérification préalable des prérequis (dépôt Remix AI Studio, SDK Android `.apk`, hébergement PHP/MySQL CORS optionnel).

## 8. Phase 8 — Préparation du contexte & Rédaction des Prompts
- **8.1. FAIT :** Rédaction des 11 prompts du module « États personnalisés » (`/Module-Etats-personalisés-Nouveaux_Prompts.md`) et des 7 prompts du Lot Précurseur *Annuaire Email & Passerelle `.ics`* (`/Invitations-agenda-ICS-Nouveaux_Prompts.md`, conservé en référence pour réadaptation au `Palier 3B`).

## 9. Phase 9 — Implémentation chirurgicale
- **9.1. FAIT :** Implémentation intégrale du module **« États personnalisés »** (`1–11/11 ✅` achevés les `11–12/12/2026`) et de son correctif **Option B & parité « Zéro Trace »** (`275/275` tests validés sur `v1.8.0.8`, `/REPRISE_TRAVAIL.md` `INACTIF`).
- **9.2. Lot Précurseur (`Annuaire Email & Passerelle .ics`) :** Reporté pour intégration directe dans le **Palier `3B`** de la Mère Déclarative ([`Strategie_Reimplantation_FromScratch_Mere_Declarative.md §4.1`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)).
- **9.3. Paliers `3A ➔ 3B ➔ 3C` (`E.1`–`E.6`) & Extension `Jalon E.7` :** Implémentation incrémentale à lancer après validation des Étapes `0`, `1` et `2` (`verrouillage REGLES_UI.md`).

## 10. Phase 10 — Validation, Verrouillage & Boucles de progression
- **10.1. Vérification :** Exécution systématique de la chaîne de vérification (`npm run lint`, tests unitaires ciblés, `npm test`, parité « Zéro Trace », build PWA et garde-fous `architectureGuard.test.ts`).
- **10.2. Recette & Publication :** Recette fonctionnelle humaine, mise à jour documentaire, commit et push sur GitHub.
