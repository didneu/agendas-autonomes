# Planning Prudent d'Exécution des Prompts — Palier Free Tier & Anti-Compaction

> **FICHIER DYNAMIQUE REMPLACÉ À CHAQUE NOUVELLE GÉNÉRATION DE `Nouveaux_Prompts.md` :**
> Conformément à [`/REGLES_PROJET.md §1.2`](../REGLES_PROJET.md), ce fichier est **entièrement remplacé** après chaque création ou mise à jour de [`/Nouveaux_Prompts.md`](../Nouveaux_Prompts.md).
> **Politique retenue :** calendrier prudent exclusif (aucune variante courte risquée), calibré sur **2 à 3 prompts/jour** en mode `Défaut` (et **1 à 2 prompts/jour** en cas d'utilisation de `Plan`/`Max` sur des modules `⚠` > 1 500 lignes) afin d'éviter la compaction de contexte et l'épuisement du quota quotidien.

---

## 1. Planning en cours : Module « États personnalisés » & « Sélection de modules » (11 Étapes)

- **Source :** [`/Nouveaux_Prompts.md`](../Nouveaux_Prompts.md) (`Étape 1/11` à `Étape 11/11`)
- **Durée prudente recommandée :** **4 jours** (5 jours si vous forcez le mode `Plan`/`Max` sur les gros modules `⚠`)

### Jour 1 — Socle Domaine cœur (Prompts 1 à 3)
1. **Prompt 1 (`Étape 1/11`)** — `Mode Plan` *(ou `Défaut` rigoureux)* : `src/domain/modulesAndStates.ts` + `src/domain/datesAndIdentity.ts` (contrats TypeScript et modèles d'États).
2. *(Ouvrir un **nouveau chat vierge**, puis repasser en Mode `Défaut`)* **Prompt 2 (`Étape 2/11`)** — `Mode Défaut` : `src/domain/referenceTablesAndSchema.ts` (7 Statuts système verrouillés, migration `'Active'`/`'Blocage'`, séparation vers `etats`).
3. **Prompt 3 (`Étape 3/11`)** — `Mode Défaut` : `recurrenceEngine.ts` (statut présent avant cochage), `uiLayoutAndTypography.ts` (entrée menu `menu-modules`), façade `src/logic.ts`. *(Ouvrir un nouveau chat si le contexte approche la compaction après le Prompt 2.)*

### Jour 2 — Fin Domaine, Stockage & UI Core (Prompts 4 à 6)
1. *(Ouvrir un **nouveau chat vierge**)* **Prompt 4 (`Étape 4/11`)** — `Mode Défaut` : `src/domain/filtersSearchAndSort.ts` (`⚠`) + tests Domaine (`datesAndRecurrence.test.ts`, `hierarchyAndFilters.test.ts`).
2. *(Ouvrir un **nouveau chat vierge** pour libérer la couche Domaine du contexte)* **Prompt 5 (`Étape 5/11`)** — `Mode Défaut` : `src/zipLocalSync.ts` + contrôle `storageSyncEngine.ts` (`⚠`) + `importExportAndSecurity.test.ts`.
3. **Prompt 6 (`Étape 6/11`)** — `Mode Défaut` : `src/ui/core/appStateStore.ts` (> 1 500 l., état réactif et cycle de vie du module). *(Ouvrir un nouveau chat avant le Prompt 6 si le Prompt 5 a nécessité plusieurs échanges.)*

### Jour 3 — Interface Modales (Prompts 7 à 9)
> **Consigne critique :** les modules de modales dépassent 1 500 à 2 500 lignes (`⚠`). Ouvrir impérativement un **nouveau chat vierge avant CHAQUE prompt** ci-dessous.

1. *(Nouveau chat vierge)* **Prompt 7 (`Étape 7/11`)** — `Mode Défaut` : `index.html` + nouveaux contrôleurs courts `modulesSelectionModal.ts` et `etatsManagerModal.ts`.
2. *(Nouveau chat vierge)* **Prompt 8 (`Étape 8/11`)** — `Mode Défaut` : `settingsAndRefTablesModal.ts` (`⚠`) + `mainMenuAndPrintModals.ts`.
3. *(Nouveau chat vierge)* **Prompt 9 (`Étape 9/11`)** — `Mode Défaut` : `elementEditorAndMediaModal.ts` (`⚠`).

### Jour 4 — Vues, Styles, Câblage & Recette Finale (Prompts 10 à 11)
1. *(Nouveau chat vierge)* **Prompt 10 (`Étape 10/11`)** — `Mode Défaut` : `listAndDailyViews.ts` (`⚠`), `surgicalAndProgressiveView.ts`, CSS (badge d'État juste à gauche du badge de Statut).
2. *(Nouveau chat vierge)* **Prompt 11 (`Étape 11/11`)** — `Mode Défaut` : `bootstrapApp.ts`, `printAndSpreadsheetUi.ts` (`⚠`), `standaloneBundleAndUiAudit.test.ts`, `/ARCHITECTURE_MAP.md`, puis validation intégrale (`npm test` et `npm run build && npm run test:bundle`).
3. *(Fin de quota du Jour 4 réservée au contrôle visuel manuel de l'application et aux éventuels micro-correctifs.)*

---

## 2. Règles opérationnelles d'économie de quota & anti-compaction

- **Garde-fou Mode `Max` / `Plan` :** si vous exécutez des prompts sur modules `⚠` en mode `Plan` ou `Max` plutôt qu'en mode `Défaut`, limitez la cadence à **1 à 2 prompts/jour** (étalement sur 5 jours) avec un **nouveau chat vierge** par prompt.
- **Hygiène GitHub après chaque Étape validée :** effectuez un **Commit & Push GitHub** (avec `Pull` préalable si nécessaire) avant de fermer le chat et d'ouvrir le chat vierge du prompt suivant.
- **Correctifs mineurs :** si un test échoue sur une étape, corrigez-le dans le même chat avant de passer à la suite ; si un chat se rapproche de sa limite de contexte, clôturez l'étape en cours puis repartez d'un chat vierge.
