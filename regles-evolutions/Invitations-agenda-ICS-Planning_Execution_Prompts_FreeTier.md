# Planning Prudent d'Exécution des Prompts — Palier Free Tier & Anti-Compaction

> **FICHIER DYNAMIQUE REMPLACÉ À CHAQUE NOUVELLE GÉNÉRATION DE `Nouveaux_Prompts.md` :**
> Conformément à [`/REGLES_PROJET.md §1.2`](../REGLES_PROJET.md), ce fichier est **entièrement remplacé** après chaque création ou mise à jour de [`/Nouveaux_Prompts.md`](../Nouveaux_Prompts.md).
> **Politique retenue :** calendrier prudent exclusif (aucune variante courte risquée), calibré sur **2 prompts/jour** dès qu'un module `⚠` (> 1 500 l.) ou le mode `Plan` est mobilisé, avec ouverture d'un **nouveau chat vierge** entre les couches et avant chaque gros module afin d'éviter toute compaction de contexte et tout dépassement du quota Free Tier.

---

## 1. Planning prioritaire en cours : Annuaire Email (Lot A) & Passerelle Universelle `.ics` (Lot B) — 7 Étapes

- **Source :** [`/Nouveaux_Prompts.md`](../Nouveaux_Prompts.md) (`Section 1 : Étape 1/7` à `Étape 7/7`)
- **Durée prudente recommandée :** **4 jours** *(puis reprise sur 1 jour des étapes `10/11` et `11/11` restantes pour le module « États personnalisés », `1/11`–`9/11 ✅` dont `4–6/11` le 11/12/2026 et `7–9/11` le 12/12/2026)*

### Jour 1 — Couche Domaine pur & Tests unitaires RFC 5545 (Prompts 1 à 2)
1. **Prompt 1 (`Étape 1/7`)** — `Mode Plan` *(ou `Défaut` rigoureux)* : création de `src/domain/calendarTransferGateway.ts` (< 400 l.), extension rétrocompatible de `Parametres` dans `src/domain/datesAndIdentity.ts` et ré-export dans `src/logic.ts`.
2. *(Ouvrir un **nouveau chat vierge**, repasser en Mode `Défaut`)* **Prompt 2 (`Étape 2/7`)** — `Mode Défaut` : couverture unitaire complète dans `src/__tests__/datesAndRecurrence.test.ts` (RFC 5545 CRLF/pliage UTF-8, `UID` déterministe, descriptions/notes décochées par défaut + séparateur, multi-emails, presets destinataires, rétrocompatibilité).

### Jour 2 — Lot A : Persistance Brouillons, Store `AppState` & Modale Annuaire (Prompts 3 à 4)
> **Consigne critique :** les Prompts 3 et 4 modifient chacun un fichier `⚠` (`appStateStore.ts` puis `settingsAndRefTablesModal.ts`). Ouvrir impérativement un **nouveau chat vierge avant CHAQUE prompt**.

1. *(Nouveau chat vierge)* **Prompt 3 (`Étape 3/7`)** — `Mode Défaut` : `src/ui/core/appStateStore.ts` (`⚠`, normalisation sûre de `calendar_transfer_config`) + `src/ui/core/formDraftPersistenceUi.ts` (brouillon du champ `email` dans le formulaire d'acteur).
2. *(Nouveau chat vierge)* **Prompt 4 (`Étape 4/7`)** — `Mode Défaut` : `index.html` (`#personne-form-email` + colonne Email dans `#modal-personnes`) + `src/ui/modals/settingsAndRefTablesModal.ts` (`⚠`, édition/enregistrement/tableau/validation douce d'email).

### Jour 3 — Lot A Fiche Imprimable, Icône `73B` & Modale Passerelle `.ics` (Prompts 5 à 6)
1. *(Nouveau chat vierge)* **Prompt 5 (`Étape 5/7`)** — `Mode Défaut` : `src/ui/core/printAndSpreadsheetUi.ts` (`⚠`, affichage `Email` dans `generatePersonFicheInnerHtml`) + `src/ui/core/clay3dIcons.ts` (ajout de l'icône dédiée `'73B'`).
2. *(Nouveau chat vierge pour libérer le contexte de `printAndSpreadsheetUi.ts`)* **Prompt 6 (`Étape 6/7`)** — `Mode Défaut` : `index.html` (2 boutons icône-seul `73B` dans `#selection-action-bar` et `#modal-element`, plus `#modal-calendar-transfer`) + création de `src/ui/modals/calendarTransferModal.ts` (< 400 l.) + styles dans `src/styles/05-modals-forms-media.css`.

### Jour 4 — Câblage `bootstrapApp.ts`, Audit Tests & Recette Complète (Prompt 7)
1. *(Nouveau chat vierge)* **Prompt 7 (`Étape 7/7`)** — `Mode Défaut` : câblage concis dans `src/ui/bootstrapApp.ts` (< 600 l.), assertions d'audit dans `src/__tests__/standaloneBundleAndUiAudit.test.ts`, mise à jour `/ARCHITECTURE_MAP.md` (`<= 120` l.), puis validation intégrale (`npm run lint`, `npm test`, `npm run build && npm run test:bundle`).
2. *(Reste du quota du Jour 4 réservé à votre test réel dans l'application : saisie d'emails dans l'Annuaire, création d'une liste de destinataires, export `.ics` sur un élément et une sélection, import test dans Google Calendar et Mobile Share.)*

---

## 2. Suite planifiée après validation du Lot Passerelle `.ics`

- **Reprise du module « États personnalisés » (`Module-Etats-personalisés-Nouveaux_Prompts.md`) :** les étapes `1/11` à `9/11` sont **déjà accomplies** (dont **Prompts 4, 5 et 6/11 exécutés le 11/12/2026** et **Prompts 7, 8 et 9/11 exécutés le 12/12/2026** : modales/HTML, Paramètres/Menu Principal et éditeur d'élément) ; il ne restera qu'à exécuter les **Étapes `10/11` et `11/11`** (1 jour au rythme prudent de **2 prompts/jour** avec chat vierge entre chaque module `⚠`).

---

## 3. Règles opérationnelles d'économie de quota & anti-compaction

- **Garde-fou Mode `Max` / `Plan` :** en dehors du Prompt 1, restez en **Mode `Défaut`** sur les Prompts 2 à 7 (leurs plages de lignes et contrats sont entièrement verrouillés). Si vous forcez `Plan`/`Max` sur un module `⚠`, limitez-vous à **1 prompt par jour**.
- **Hygiène GitHub après chaque Étape validée :** effectuez un **Commit & Push GitHub** (avec `Pull` préalable si nécessaire) avant de fermer le chat et d'ouvrir le chat vierge du prompt suivant.
- **Correctifs mineurs :** en cas de blocage sur un test lors d'une étape, corrigez-le dans le même chat avant de passer à l'étape suivante, puis ouvrez un nouveau chat vierge ensuite.
