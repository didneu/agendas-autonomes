# Plan d'Exécution en 6 Étapes Séquentielles — Implémentation du 3e Thème Officiel « Léger » (`data-theme="leger"`)

> **Mode d'emploi & Conformité aux règles :** Ce plan met en œuvre le **Lot E.2.1** décrit dans `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md` (§5.11.1, §6.3.2 et §7.2.4) en suivant le découpage strict `1 couche DAG / 1 à 3 fichiers max par étape` adapté au **Mode `Défaut`** et au plan gratuit. Copiez-collez chaque prompt dans l'ordre (`Prompt 1` à `Prompt 6`), attendez la validation des tests ciblés de l'étape en cours avant de passer à la suivante, et appliquez les rappels GitHub entre étapes. *(Note : le pipeline global des Phases 1–7 reste en attente de vos arbitrages ; cette génération de prompts porte exclusivement sur le Thème « Léger » demandé.)*

---

## Prompt 1 : Étape 1 / 6 — Domaine & Tests Unitaires (`AppTheme`, `normalizeAppTheme`) [Mode Défaut]

````
CONTEXTE OBLIGATOIRE ET REGLES D'ETAPE INTERMEDIAIRE (ETAPE 1 / 6 — COUCHE DOMAINE)
=================================================================================

▸ MODE IA RECOMMANDE : Défaut (étape bornée sur 2 fichiers, 1 seule couche DAG).

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute modification, lis intégralement `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`.
  • Respecte strictement le graphe DAG (`src/domain/` uniquement à cette étape), le vocabulaire exclusif « élément / sous-élément » (jamais « tâche / sous-tâche »), la rétrocompatibilité 100 % descendante et les plafonds de `src/__tests__/architectureGuard.test.ts`.
  • NE MODIFIE PAS `src/styles/*`, `src/ui/*` ni `index.html` dans cette Étape 1.
  • N'INCRÉMENTE PAS `APP_VERSION` (`REGLES_PROJET.md §4` : uniquement sur demande explicite).

1. PERIMETRE TECHNIQUE DE L'ETAPE 1 (2 FICHIERS)
================================================

▸ FICHIERS CIBLES A LIRE PAR PLAGE DE LIGNES ET MODIFIER :
  • `src/domain/datesAndIdentity.ts` (lignes 85 à 120 uniquement).
  • `src/__tests__/datesAndRecurrence.test.ts` (lignes 1020 à 1050 uniquement — fichier volumineux, ne pas lire en entier).

2. SPECIFICATIONS DETAILLEES A METTRE EN OEUVRE
===============================================

▸ 2.1. EXTENSION DU TYPE `AppTheme` ET DE `normalizeAppTheme` (`src/domain/datesAndIdentity.ts`, lignes 92–111) :
  • Étends `export type AppTheme = 'sombre' | 'clair' | 'leger';` tout en conservant `export const DEFAULT_APP_THEME: AppTheme = 'sombre';`.
  • Dans `normalizeAppTheme(raw: unknown): AppTheme` :
    - Normalise la chaîne (`String(raw ?? '').trim().toLowerCase()`).
    - Retourne `'leger'` pour `'leger'`, `'léger'`, `'soft'`, `'soft_light'`, `'soft-light'`.
    - Conserve à l'identique la rétrocompatibilité de `'clair'` (`'clair'`, `'classique'`, `'emeraude'`, `'monochrome'`, `'minimaliste'`, `'light'`).
    - Conserve `'sombre'` en valeur de repli par défaut pour toute autre valeur (`undefined`, `null`, `''`, `'ardoise'`, `'dark_glass'`, `'star_trek'`, inconnue).
  • Vérifie que `src/logic.ts`, `src/domain/filtersSearchAndSort.ts`, `src/offlineStorage.ts`, `src/zipLocalSync.ts`, `src/autonomousEngines.ts` et `src/excelSync.ts` ré-exportent ou consomment déjà `AppTheme` / `normalizeAppTheme` sans nécessiter de duplication.

3. TESTS UNITAIRES ET VERIFICATION DE L'ETAPE 1
===============================================

  • Dans `src/__tests__/datesAndRecurrence.test.ts` (lignes 1028–1038) :
    - Mets à jour le libellé et les assertions du test `normalizeAppTheme` pour vérifier :
      1. `DEFAULT_APP_THEME === 'sombre'` et `normalizeAppTheme(undefined) === 'sombre'`,
      2. Tous les alias historiques `'sombre'` et `'clair'` restent inchangés (rétrocompatibilité 100 %),
      3. `normalizeAppTheme('leger') === 'leger'`, `normalizeAppTheme('léger') === 'leger'`, `normalizeAppTheme(' LÉGER ') === 'leger'`, `normalizeAppTheme('soft') === 'leger'`.
  • Exécute uniquement les tests rapides ciblés :
    `npm run lint && npm run test:domain`
  • Respecte strictement le format de compte-rendu de `/REGLES_PROJET.md §4` (incluant `Version : v1.8.0.8 (inchangée)` et un message de commit prêt à copier pour le push GitHub).
````

---

## Prompt 2 : Étape 2 / 6 — Palette CSS Principale `[data-theme="leger"]` (`01-themes-and-base.css`) [Mode Défaut]

````
CONTEXTE OBLIGATOIRE ET REGLES D'ETAPE INTERMEDIAIRE (ETAPE 2 / 6 — STYLES BASE)
==============================================================================

▸ MODE IA RECOMMANDE : Défaut (étape bornée sur 1 seul fichier CSS).

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute modification, lis intégralement `/REGLES_PROJET.md`, `/ARCHITECTURE_MAP.md` et `/src/styles/01-themes-and-base.css` (387 lignes).
  • Respecte strictement les invariants UI : zéro `scale()` au survol/toucher, zéro CDN externe, contraste WCAG élevé.
  • N'INCRÉMENTE PAS `APP_VERSION` (`REGLES_PROJET.md §4`).

1. PERIMETRE TECHNIQUE DE L'ETAPE 2 (1 FICHIER)
===============================================

▸ FICHIER CIBLE :
  • `src/styles/01-themes-and-base.css` (blocs `[data-theme="clair"]` lignes 140–254 et `@media (max-width: 640px)` lignes 371–377).

2. SPECIFICATIONS VISUELLES DU THEME « LEGER » (`[data-theme="leger"]`)
========================================================================

▸ 2.1. DEFINITION DE LA PALETTE « PIERRE DOUCE & ARDOISE CLAIRE » (NI SOMBRE, NI EBLOUISSANT) :
  • Ajoute un bloc dédié `[data-theme="leger"]` juste après `[data-theme="clair"]` avec :
    - `color-scheme: light;`
    - **Zéro blanc pur `#ffffff` en fond principal, surface de carte ou branche d'arbre** (objectif anti-fatigue oculaire) :
      • `--color-bg: #dfe5ee;`
      • `--color-surface: #edf1f7;`
      • `--color-surface-hover: #e2e8f0;`
      • `--color-border: #b9c4d4;`
      • `--color-border-dark: #94a3b8;`
      • `--color-primary: #2563eb;` (ou `#1d4ed8` / `#2563eb` adouci), `--color-primary-hover: #1d4ed8;`, `--color-primary-light: #dbeafe;`
      • `--color-text: #1e293b;`, `--color-text-muted: #475569;`, `--color-text-subtle: #64748b;`, `--color-element-title-auto: #1e293b;`
    - **Variables de mise en page des boutons et contrôles :** reprends les métriques d'ergonomie de `[data-theme="clair"]` (`--menu-btn-*`, `--elem-btn-*`, `--elem-badge-*`, `--ctrl-box-2x`, `--ctrl-chevron-size`).
    - **Icône du sélecteur de date (`input[type="date"]`) :** contraste foncé `#1e293b` (`--date-picker-icon-fg: #1e293b;`, `--date-picker-icon-bg: rgba(30, 41, 59, 0.08);`, `--date-picker-icon-bg-hover: rgba(37, 99, 235, 0.16);`, `--date-picker-icon-border: #64748b;`, `--date-picker-icon-border-hover: #2563eb;`, et `--date-picker-icon-svg` avec stroke/fill `%231e293b`).
    - **Arborescence WBS & Calendriers :**
      • `--cal-header-bg: #334155;`, `--cal-day-num-bg: #475569;`
      • `--tree-branch-bg: #d3dbe7;`, `--tree-branch-bg-hover: #c8d2e0;`, `--tree-sub-branch-bg: #cdd6e3;`, `--tree-branch-border: #9fb0c7;`, `--tree-branch-border-bottom: #7e94b3;`, `--tree-branch-text: #1e293b;`
      • `--tree-leaf-bg: #edf1f7;`, `--tree-leaf-bg-hover: #e4eaf3;`, `--tree-sub-leaf-bg: #e9eef6;`, `--tree-leaf-border: #c2cddc;`, `--tree-leaf-text: #334155;`
    - **Badges priorités, statut Nouveau, boutons 3D & icônes critiques :**
      • Fonds doux assortis à `#edf1f7` / `#dfe5ee` (zéro `#ffffff` pur sur les boutons neutres : `--btn-neutral-bg: linear-gradient(180deg, #f1f5f9 0%, #cfd9e7 100%);`, `--btn-neutral-fg: #1e293b;`),
      • Conserve impérativement `--trash-icon-color: #dc2626;`, `--active-icon-border: #ea580c;`, `--active-icon-ring: #c2410c;`, `--color-overload-red: #dc2626;` et `--color-status-nouveau: #b45309;`.
  • Dans `@media (max-width: 640px)` (lignes 371–377), ajoute `[data-theme="leger"]` à côté de `[data-theme="sombre"]` et `[data-theme="clair"]` pour `--ui-chrome-font-size: 12.5px;`.

3. VERIFICATION DE L'ETAPE 2
=============================

  • Exécute uniquement :
    `npm run lint && npm run test:ui`
  • Respecte le format de compte-rendu `/REGLES_PROJET.md §4` (`Version : v1.8.0.8 (inchangée)` + message de commit prêt à copier).
````

---

## Prompt 3 : Étape 3 / 6 — Déclinaisons CSS Spécifiques (`02-header`, `03-list`, `05-modals`) [Mode Défaut]

````
CONTEXTE OBLIGATOIRE ET REGLES D'ETAPE INTERMEDIAIRE (ETAPE 3 / 6 — STYLES COMPOSANTS)
====================================================================================

▸ MODE IA RECOMMANDE : Défaut (étape bornée sur 3 fichiers CSS complémentaires).

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute modification, lis `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`, puis inspecte uniquement par fenêtre de lignes les sélecteurs `[data-theme="clair"]` des 3 fichiers CSS ci-dessous (afin d'éviter que ces composants ne retombent sur les couleurs sombres par défaut `:root` lorsque `data-theme="leger"` est actif).
  • Respecte strictement : zéro `scale()` au survol/toucher, zéro style inline ajouté dans le TS/HTML.
  • N'INCRÉMENTE PAS `APP_VERSION` (`REGLES_PROJET.md §4`).

1. PERIMETRE TECHNIQUE DE L'ETAPE 3 (3 FICHIERS)
================================================

▸ FICHIERS CIBLES ET PLAGES DE LIGNES A INSPECTER :
  • `src/styles/02-header-and-popovers.css` : lignes 540–745, 968–995, 1310–1560 et 2398–2425.
  • `src/styles/03-list-and-hierarchy.css` : lignes 1700–1730.
  • `src/styles/05-modals-forms-media.css` : lignes 570–590, 1135–1355, 3315–3400 et 3630–3740.

2. SPECIFICATIONS DETAILLEES A METTRE EN OEUVRE
===============================================

▸ 2.1. `src/styles/02-header-and-popovers.css` :
  • Étends à `[data-theme="leger"]` tous les sélecteurs `[data-theme="clair"]` listés ci-dessus :
    - Pastilles d'état connexion/synchro (`.header-connection-box.*`, `.header-sync-badge.*`, `.btn-vault-quick-lock`),
    - Sur-lignes responsive `@media` autour des lignes 972–987,
    - Sélecteur de vues (`.header-select.select-views`), boutons actifs d'en-tête (`#btn-header-regex.is-regex-active`, `#btn-header-custom-sort.is-custom-sort-active`, `#btn-header-dnd-nesting.*`, `#btn-header-succinct-tree.is-succinct-expanded`, `#btn-header-toggle-expand-all.is-all-expanded`, `.multifilter-trigger-btn.is-filter-active`),
    - Alertes de recherche inline (`.search-inline-alert.is-regex-error`, `.search-inline-alert.is-syntax-warning`).
  • Si l'une de ces règles `[data-theme="clair"]` utilise un fond blanc pur `#ffffff` trop vif, ajoute une variante dédiée `[data-theme="leger"]` avec surface douce `#edf1f7` / `#e2e8f0` et encre `#1e293b`.

▸ 2.2. `src/styles/03-list-and-hierarchy.css` :
  • Étends aux lignes 1708–1713 les sélecteurs `.is-search-context-ancestor` (cartes liste, vue du jour, colonnes hebdomadaires et cellules mensuelles) à `[data-theme="leger"]` afin que les ancêtres de recherche conservent une lisibilité optimale sur fond pierre douce.

▸ 2.3. `src/styles/05-modals-forms-media.css` :
  • Étends à `[data-theme="leger"]` tous les sélecteurs `[data-theme="clair"]` suivants :
    - `.btn-quick-voice.is-listening` (ligne 579),
    - Panneau Favoris du Menu Principal (`.mm-acc-panel.mm-acc-favorites*`, `.mm-icon-cmd-label.mm-danger-label`, `.mm-fav-pin-btn.is-pinned` — lignes 1144–1340),
    - Badges tableur (`.spreadsheet-badge.is-ok` / `.is-fk` / `.is-warn` / `.is-err`, lignes 3321–3348),
    - Titres de la modale d'erreur démarrage (`#modal-startup-storage-error-title`, lignes 3385–3391),
    - Champ regex invalide (`#regex-pattern-input.is-regex-invalid`, lignes 3635–3636) et pilules PWA hors-ligne (`.pwa-offline-pill.is-ready` / `.is-offline`, lignes 3722–3730).

3. VERIFICATION DE L'ETAPE 3
=============================

  • Vérifie par `grep -rn '\[data-theme="clair"\]' src/styles/` qu'aucun sélecteur clair important n'a été oublié pour `[data-theme="leger"]`.
  • Exécute uniquement :
    `npm run lint && npm run test:ui`
  • Respecte le format de compte-rendu `/REGLES_PROJET.md §4` (`Version : v1.8.0.8 (inchangée)` + message de commit prêt à copier).
````

---

## Prompt 4 : Étape 4 / 6 — Couche UI Core (`appStateStore`, `themeAndTypographyUi`, `printAndSpreadsheetUi`) [Mode Défaut]

````
CONTEXTE OBLIGATOIRE ET REGLES D'ETAPE INTERMEDIAIRE (ETAPE 4 / 6 — COUCHE UI CORE)
===================================================================================

▸ MODE IA RECOMMANDE : Défaut (étape bornée sur 3 fichiers de `src/ui/core/`).

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute modification, lis `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`, puis inspecte uniquement les plages de lignes cibles des 3 fichiers `src/ui/core/` ci-dessous.
  • Respecte strictement le DAG (`ui/core/` ne doit jamais importer `ui/views/` ni `ui/modals/`).
  • N'INCRÉMENTE PAS `APP_VERSION` (`REGLES_PROJET.md §4`).

1. PERIMETRE TECHNIQUE DE L'ETAPE 4 (3 FICHIERS)
================================================

▸ FICHIERS CIBLES ET PLAGES DE LIGNES :
  • `src/ui/core/appStateStore.ts` : lignes 190–212 et 1985–2000 (importer `type AppTheme` depuis `../../logic.ts` si absent).
  • `src/ui/core/themeAndTypographyUi.ts` : lignes 1–167.
  • `src/ui/core/printAndSpreadsheetUi.ts` : lignes 820–845 (fichier marqué `⚠`, ne lire que cette plage).

2. SPECIFICATIONS DETAILLEES A METTRE EN OEUVRE
===============================================

▸ 2.1. `src/ui/core/appStateStore.ts` :
  • Mets à jour le type de callback `normalizeAppThemeLocal?: (raw: unknown) => AppTheme;` (ligne 198).
  • Aux lignes 1988–1992, mets à jour le repli sans callback pour préserver `'leger'` (y compris `'léger'`) en plus de `'clair'` et `'sombre'`.

▸ 2.2. `src/ui/core/themeAndTypographyUi.ts` (lignes 72–165) :
  • Mets à jour la signature `normalizeAppThemeLocal(raw: unknown): AppTheme` (`'sombre' | 'clair' | 'leger'`, en important `type AppTheme` depuis `../../logic.ts`).
  • Conserve `isDarkThemeActive()` retournant `normalizeAppThemeLocal(currentTheme) === 'sombre'` (important : `'leger'` utilise un fond pierre douce `#dfe5ee` / `#edf1f7`, il doit donc recevoir le contraste d'encre foncée `isDark = false` pour les titres, priorités et badges d'éléments !).
  • Dans `syncDocumentColorSchemeFromTheme(cleanTheme: AppTheme): 'dark' | 'light'` (ligne 118) :
    - Initialise `scheme = cleanTheme === 'clair' || cleanTheme === 'leger' ? 'light' : 'dark';` (en conservant la vérification dynamique via luminance `--color-bg`).
  • Dans `applyTheme(themeName: unknown, shouldSave = true)` (lignes 142–165) :
    - Mets à jour `meta[name="theme-color"]` : `'#475569'` lorsque `cleanTheme === 'leger'`, `'#2563eb'` lorsque `cleanTheme === 'clair'`, et `'#0b1120'` lorsque `cleanTheme === 'sombre'`.

▸ 2.3. `src/ui/core/printAndSpreadsheetUi.ts` (ligne 829) :
  • Remplace le ternaire binaire `themeLabel` par :
    `const normTheme = normalizeAppThemeLocal(p.theme);`
    `const themeLabel = normTheme === 'clair' ? 'Clair' : normTheme === 'leger' ? 'Léger' : 'Sombre';`

3. VERIFICATION DE L'ETAPE 4
=============================

  • Exécute uniquement :
    `npm run lint && npm run test:ui`
  • Respecte le format de compte-rendu `/REGLES_PROJET.md §4` (`Version : v1.8.0.8 (inchangée)` + message de commit prêt à copier).
````

---

## Prompt 5 : Étape 5 / 6 — HTML & Modales de Thèmes / Paramètres (`index.html`, `mainMenuAndPrintModals`, `settingsAndRefTablesModal`) [Mode Défaut]

````
CONTEXTE OBLIGATOIRE ET REGLES D'ETAPE INTERMEDIAIRE (ETAPE 5 / 6 — UI MODALES & HTML)
======================================================================================

▸ MODE IA RECOMMANDE : Défaut (étape bornée sur 3 fichiers UI).

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute modification, lis `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`, puis inspecte uniquement les plages de lignes cibles ci-dessous.
  • ATTENTION PLAFONDS DE LIGNES (`architectureGuard.test.ts`) :
    - `index.html` est actuellement à 2 583 lignes pour un plafond strict `< 2 700` lignes (116 lignes de marge) : ajoute un balisage compact (~12–15 lignes max).
    - `src/ui/modals/settingsAndRefTablesModal.ts` doit rester `< 3 500` lignes.
  • Respecte le vocabulaire « élément / sous-élément », zéro `scale()` au survol/toucher, zéro `window.alert`.
  • N'INCRÉMENTE PAS `APP_VERSION` (`REGLES_PROJET.md §4`).

1. PERIMETRE TECHNIQUE DE L'ETAPE 5 (3 FICHIERS)
================================================

▸ FICHIERS CIBLES ET PLAGES DE LIGNES :
  • `index.html` : lignes 788–829 (`#modal-theme`) et lignes 1126–1139 (`#param-form-theme`).
  • `src/ui/modals/mainMenuAndPrintModals.ts` : lignes 1538–1555.
  • `src/ui/modals/settingsAndRefTablesModal.ts` : lignes 329–344, 1940–1957 et 2110–2118 (fichier marqué `⚠`, ne lire que ces plages).

2. SPECIFICATIONS DETAILLEES A METTRE EN OEUVRE
===============================================

▸ 2.1. `index.html` :
  • Dans `#modal-theme` (`#themes-colors-container`, lignes 791–822) :
    - Passe `max-width: 520px` de `.modal-card` à `max-width: 640px` et mets `.themes-grid` sur `grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));` pour afficher proprement les 3 cartes côte à côte sur desktop et en pile propre sur smartphone.
    - Ajoute la 3e carte après `clair` :
      • `class="theme-card-option" data-theme-name="leger"`
      • 3 pastilles d'aperçu : `#dfe5ee`, `#edf1f7`, `#334155`
      • Titre : `🌤️ Léger`
      • Sous-titre : `Pierre douce & ardoise claire (reposant)`
  • Dans `#param-form-theme` (ligne 1132), ajoute `<option value="leger">Léger (pierre douce &amp; ardoise claire)</option>` après `<option value="clair">Clair</option>`.

▸ 2.2. `src/ui/modals/mainMenuAndPrintModals.ts` (lignes 1540–1545) :
  • Ajoute `leger: 'Léger',` dans `THEME_LABELS` pour que le toast confirme `Thème "Léger" appliqué !`.

▸ 2.3. `src/ui/modals/settingsAndRefTablesModal.ts` :
  • Dans `previewThemeOnDOMOnly` (ligne 337), aligne `meta[name="theme-color"]` sur `applyTheme` (`'leger' ? '#475569' : 'clair' ? '#2563eb' : '#0b1120'`).
  • Aux lignes 1946 et 2113, ajoute `&& rawTheme !== 'leger'` (resp. `&& rawThemeVal !== 'leger'`) afin que `'leger'` soit reconnu comme thème officiel dans `#param-form-theme` et ne soit jamais traité comme un thème personnalisé inconnu.

3. VERIFICATION DE L'ETAPE 5
=============================

  • Exécute uniquement :
    `npm run lint && npm run test:ui`
  • Respecte le format de compte-rendu `/REGLES_PROJET.md §4` (`Version : v1.8.0.8 (inchangée)` + message de commit prêt à copier).
````

---

## Prompt 6 : Étape 6 / 6 — Contraste Stockage/Conflits, Tests UI & Validation Finale [Mode Défaut]

````
CONTEXTE OBLIGATOIRE ET CLOTURE DU LOT (ETAPE 6 / 6 — MODALE STOCKAGE, TESTS & BUILD)
=====================================================================================

▸ MODE IA RECOMMANDE : Défaut (étape finale bornée sur 2 fichiers + recette complète).

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute modification, lis `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`, puis inspecte uniquement les plages de lignes cibles des 2 fichiers ci-dessous.
  • Vérifie que `src/__tests__/standaloneBundleAndUiAudit.test.ts` reste strictement `< 5 000` lignes (actuellement 4 805 lignes).
  • N'INCRÉMENTE PAS `APP_VERSION` sauf demande explicite de l'utilisateur (`/REGLES_PROJET.md §4`).

1. PERIMETRE TECHNIQUE DE L'ETAPE 6 (2 FICHIERS)
================================================

▸ FICHIERS CIBLES ET PLAGES DE LIGNES :
  • `src/ui/modals/storageVaultAndConflictModals.ts` : lignes 320–385 et 1258–1280 (fichier marqué `⚠`, ne lire que ces plages).
  • `src/__tests__/standaloneBundleAndUiAudit.test.ts` : lignes 2065–2105, 2230–2250 et 2615–2660 (fichier marqué `⚠`, ne lire que ces plages).

2. SPECIFICATIONS DETAILLEES A METTRE EN OEUVRE
===============================================

▸ 2.1. `src/ui/modals/storageVaultAndConflictModals.ts` :
  • Aux lignes 326, 352, 376 et 1263, remplace les tests stricts `AppState.parametres?.theme === 'clair'` par `AppState.parametres?.theme === 'clair' || AppState.parametres?.theme === 'leger'` afin que les alertes et erreurs inline utilisent `#b91c1c` / `#b45309` (contraste foncé lisible) sur le fond pierre douce `#edf1f7` du thème Léger.

▸ 2.2. `src/__tests__/standaloneBundleAndUiAudit.test.ts` :
  • Ajoute les assertions d'audit CSS & HTML vérifiant :
    1. La présence du bloc `[data-theme="leger"]` dans `01-themes-and-base.css` avec `color-scheme: light;`, `--color-bg: #dfe5ee;`, `--color-surface: #edf1f7;`, `--trash-icon-color: #dc2626;` et `--active-icon-border: #ea580c;`,
    2. La présence dans `index.html` de la carte `.theme-card-option[data-theme-name="leger"]` et de `<option value="leger">` dans `#param-form-theme`,
    3. La prise en compte de `'leger'` lors de l'application/prévisualisation dans `themeAndTypographyUi.ts` (`isDarkThemeActive() === false` et `syncDocumentColorSchemeFromTheme('leger') === 'light'`).
  • Vérifie que `standaloneBundleAndUiAudit.test.ts` reste `< 5 000` lignes.

3. VALIDATION FINALE INTEGRALE ET CONTROLE VISUEL
=================================================

  • Exécute la suite complète exigée en fin de lot (`/REGLES_PROJET.md §4`) :
    1. `npm run lint`
    2. `npm test`
    3. `npm run build && npm run test:bundle`
    4. `compile_applet` + `lint_applet` conjointement.
  • Si disponible dans l'environnement, vérifie visuellement dans le navigateur (`playwright-cli`) le basculement entre **Sombre**, **Clair** et **Léger** (zéro erreur console, contraste lisible sur l'en-tête, la liste, le calendrier et les modales).
  • Respecte strictement le format de compte-rendu `/REGLES_PROJET.md §4` (`Version : v1.8.0.8 (inchangée)` sauf demande contraire, synthèse factuelle, vérifications effectuées, et message de commit prêt à copier pour le push GitHub).
````
