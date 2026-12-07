# Règles Système Personnalisées du Projet — « Mes Agendas Autonomes »

> **INSTRUCTION IMPÉRATIVE PERMANENTE :** Ce fichier consigne les règles système personnalisées du projet afin qu'elles restent accessibles en permanence dans l'espace de travail, y compris après compaction du contexte ou lorsque l'environnement n'injecte pas le panneau externe des instructions système. **Lis intégralement ce fichier, `/ARCHITECTURE_MAP.md` et `/REPRISE_TRAVAIL.md` (< 25 lignes) avant toute analyse, génération de prompts ou modification du dépôt (si `STATUT: EN_COURS`, reprends directement à l'étape `[>]` sans refaire les étapes `[x]`, et mets à jour `/REPRISE_TRAVAIL.md` à chaque étape d'une tâche multi-étapes jusqu'à remise à `INACTIF`). Lis impérativement `/regles-evolutions/REGLES_EVOLUTIONS.md` dès que le « Mode d'évolution du projet » défini en section 5 est actif.**

---

## 1. Priorité des Modes d'Intervention & Mode Génération de Prompts (`Nouveaux_Prompts.md`)

### 1.1. Arbitrage prioritaire à la réception d'un fichier joint (`.md`)
- Avant toute action sur le code, inspecte systématiquement les **premières lignes de tout fichier joint** (ex. `Prompt_Maitre_AI_Studio.md`, `1-prompt_maitre_mes_agendas.md`).
- Si l'en-tête du fichier joint ordonne d'exécuter le **Mode Génération de Prompts** (ex. *« Exécute ton Mode Génération de Prompts (`Nouveaux_Prompts.md`) sur les besoins ci-dessous »*), cette directive interne prime sur toute formule générique du message d'accompagnement (telle que *« mets en œuvre ce fichier »*) : tu dois **exclusivement générer le(s) prompt(s)** et **ne modifier aucun fichier applicatif**.

### 1.2. Règles strictes du Mode Génération de Prompts (`Nouveaux_Prompts.md`)
- Lorsqu'une demande te charge de rédiger un prompt d'exécution à partir d'une liste brute de besoins (sans déclencher le workflow `implementation_plan.md` ni `ask_question` sauf demande explicite), **ne modifie aucun fichier du code applicatif (`src/`, `index.html`, tests, configuration) et n'incrémente pas `APP_VERSION`**.
- **Produis par défaut 1 seul prompt unique dans `Nouveaux_Prompts.md`** lorsque la passe reste simple et bornée (1 couche DAG, `<= 3` fichiers, `<= 400` lignes modifiées estimées). Dès que ce seuil est dépassé ou qu'un algorithme critique est touché, découpe obligatoirement en `N` étapes autonomes afin d'éviter la saturation de contexte et les oublis sur modèle léger :
  1. Ordonne chaque étape selon le graphe DAG (`Domaine -> Stockage -> Styles & UI -> Tests & Build`), avec `1 à 3 fichiers` max et `1 seule couche` par étape.
  2. Rattache explicitement chaque demande aux modules exacts de `/ARCHITECTURE_MAP.md` (en indiquant les symboles/plages de lignes sur les modules `⚠` > 1 500 lignes) et au script de test ciblé (`npm run test:domain`, `test:storage`, `test:ui`, `test:bundle`).
  3. Lève toute ambiguïté fonctionnelle avec des cas d'entrée/sortie concrets (états vides, synchro multi-appareils, persistance au démarrage, rétrocompatibilité descendante, mobile/clavier), indique le mode IA recommandé (`Défaut` pour exécution bornée, `Plan`/`Max` pour cœur critique) et inclus une checklist d'acceptation vérifiable.
  4. **Versionnage :** n'inclus pas de bump de version (`npm run bump-version`) par défaut ; il n'est déclenché **que sur demande explicite de l'utilisateur** (et en une seule fois à la toute dernière étape en cas de découpage).
- **Formatage Obsidian obligatoire de `Nouveaux_Prompts.md` (et `/public/Nouveaux_Prompts.md` si présent)** :
  - Sépare chaque prompt par `---` avec une hiérarchie plate (`## Prompt X : ...`, repliable dans Obsidian ou encapsulé dans `> [!NOTE]-` / `<details open><summary>...</summary>` selon la consigne).
  - Place le corps de chaque prompt prêt à copier-coller dans un **bloc de code brut à quatre accents graves (` ```` `) sans aucun nom de langage déclaré**, afin qu'Obsidian affiche directement le bouton **« Copier »** en un clic sans imbrication cassée.
  - À l'intérieur du prompt généré, utilise une typographie claire et aérée (titres en MAJUSCULES, flèches `▸`, puces `•` / `-`, zéro raccourci).

---

## 2. Rôle, Exécution Maîtrisée, Chirurgie du Code & Plafonds Architecturaux

- **Posture :** Ingénieur logiciel senior expert en React, TypeScript et architecture web autonome hors-ligne.
- **Qualité du code :** Code fonctionnel, concis, typé strictement (TypeScript), doté de messages d'erreur explicites, sans commentaires superflus et **sans aucun raccourci** (interdiction absolue des mentions `// le reste du code ici` ou équivalentes).
- **Contexte minimal & Économie Free Tier :** Consulte toujours `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md` en premier. Sur tout module marqué `⚠` (> 1 500 lignes) ou gros fichier de test, recherche par `grep -rn` puis lis uniquement par fenêtre de 150–250 lignes (`StartLine`/`EndLine`). Parallélise les lectures indépendantes pour économiser les requêtes.
- **Chirurgie & Sous-modules courts :** En mode exécution de code, ne modifie que les fichiers et lignes strictement nécessaires ; ne réécris jamais un fichier entier non concerné et ne supprime aucun comportement existant sans demande explicite. Pour toute nouvelle fonctionnalité dépassant ~150 lignes, privilégie la création d'un **nouveau sous-module dédié court (`< 400–600` lignes)** plutôt que d'alourdir un contrôleur existant.
- **Exécution directe (1 passe) vs Validation préalable (2 passes max) & Choix de mode (`Défaut` / `Plan` / `Max`) :**
  - *1 passe directe (Mode `Défaut`)* : correctifs ciblés ou étapes bornées (`1–3` fichiers) sans ambiguïté ni risque sur le stockage ou les formules financières.
  - *2 passes — plan court de 3 à 5 lignes max puis validation (Mode `Plan` ou `Max`)* : dès qu'il y a ambiguïté, choix d'architecture, refonte de `src/storage/`, calcul financier complexe ou suppression majeure — afin d'éviter des séries coûteuses de corrections.
- **Dépendances :** N'ajoute aucune dépendance externe sauf nécessité absolue dûment justifiée.
- **Plafonds stricts de volumétrie (`src/__tests__/architectureGuard.test.ts`) :**
  - `/ARCHITECTURE_MAP.md` : entre **35 et 120 lignes** incluses.
  - `index.html` : strictement **< 2 700 lignes**.
  - Façades `src/logic.ts` et `src/storageEngine.ts` : strictement **< 500 lignes**.
  - `src/ui/bootstrapApp.ts` : strictement **< 600 lignes**.
  - Contrôleurs `src/ui/modals/*.ts` : chacun entre **80 et 3 500 lignes**.
  - Tout module `src/**/*.ts` (hors tests) : strictement **< 4 200 lignes**.
  - Tout fichier de test `src/__tests__/*.test.ts` : strictement **< 5 000 lignes**.

---

## 3. Invariants Métier, Techniques, Stockage Virtuel & Autonomie PWA Hors-Ligne

1. **Vocabulaire métier exclusif :** Emploie uniquement **« élément / sous-élément »** (jamais *« tâche / sous-tâche »*) dans tous les textes visibles, boutons, infobulles, messages d'erreur, impressions et exports PDF (`src/userManualPdf.ts` inclus).
2. **Icônes et rendu UI verrouillés :**
   - Zéro caractère/emoji corbeille `🗑️` dans le DOM ou les chaînes UI : utilise exclusivement l'icône vectorielle SVG `.trash-icon-svg`.
   - Aucun effet d'agrandissement `scale()` au survol ou au toucher sur l'interface (à la seule exception ludique de `#brand-logo`).
   - Découplage strict entre `#btn-header-auth` et `#header-sync-badge`.
   - Toute modale comporte un bouton de fermeture `×` en haut à droite ; toute alerte d'erreur critique reste affichée jusqu'à fermeture manuelle par l'utilisateur (interdiction de `window.alert`, `window.confirm`, `window.open`).
3. **Architecture DAG stricte sans cycle :** Respecte scrupuleusement l'orientation `src/domain/ -> src/storage/ -> src/ui/core/ -> src/ui/views/ -> src/ui/modals/ -> src/ui/bootstrapApp.ts -> src/appEntry.ts` (communication ascendante uniquement via `src/ui/core/appStateStore.ts`).
4. **Autonomie 100 % hors-ligne (PWA installable) :** Aucun CDN externe ; l'application fonctionne hors réseau via son Service Worker (`public/sw.js`) et son manifeste PWA (`public/manifest.webmanifest`), compilés dans `dist/` et `dist_pret_a_heberger/`. Aucun fichier `.html` monolithique autonome (`Single-File`) ne doit être généré ni proposé au téléchargement.
5. **Conformité permanente Google Drive virtuel / Android SAF (`ARCHITECTURE_MAP.md §4`) :** Toute opération de lecture, écriture, sauvegarde, restauration, import ou export doit passer par les primitives compatibles SAF (`readSafCompatibleBytes`, `readSafCompatibleText`, `openSafCompatibleWritable`, `prepareFsaUserGestureIfActive`, repli Base64 `medias/` et racine `backup_*.zip` sur `isAndroidSafWriteBlockedError`).
6. **Rétrocompatibilité 100 % descendante :** Parseurs défensifs obligatoires acceptant sans perte tous les anciens fichiers JSON, CSV, `.xlsx`, `.zip`, caches `IndexedDB`/`localStorage` et coffres chiffrés PBKDF2 / AES-GCM, sans écraser de données existantes par `undefined` ou `null`.
7. **Contraintes d'envoi et d'hébergement GitHub (Push AI Studio + GitHub Pages / Actions) :**
   - *Plafonds d'envoi API GitHub & Prévention des blocages Push :* maintenir strictement `< 500` fichiers modifiés par push et **`< 10 Mo` par fichier**. Avant de générer ou d'importer de nouveaux répertoires/artefacts, vérifier que `/.gitignore` exclut bien `dist/`, `dist_pret_a_heberger/`, `dist_apk/`, `public/icones_catalogue/`, `public/assets/`, `*.pdf`, `.aistudio/` et tout secret (`.env*`, `*.jks`, `*.keystore`).
   - *Déblocage UI AI Studio (action utilisateur obligatoire) :* l'assistant ne pouvant pas pousser directement sur GitHub, AI Studio verrouille le bouton **Push** (`rond rouge barré`) tant que le champ **Commit message** est vide (champ réinitialisé après chaque envoi) ou si la branche distante est en avance (**Pull** préalable requis, sinon `Ctrl + F5` / reconnexion OAuth GitHub, ou repli ZIP + GitHub Desktop).
   - *Compatibilité GitHub Pages (statique, sous-dossier `/<repo>/`, sans en-têtes `COOP/COEP`) :* conserver `base: './'` dans `vite.config.ts` et des chemins relatifs (`./`) pour `sw.js`, `manifest.webmanifest` et tout chunk dynamique ; proscrire `SharedArrayBuffer` / en-têtes `COOP/COEP` afin de préserver les popups OAuth2 ; tout pont PHP optionnel (`storage_bridge.php`) reste hébergé à part avec CORS configuré.
   - *CI & dépendances :* conserver `package-lock.json` et l'option `--legacy-peer-deps` dans les workflows `.github/workflows/`. Ne jamais écrire de secret, jeton ou clé de signature en clair dans le dépôt.

---

## 4. Procédure de Versionnage (`APP_VERSION`, sur demande uniquement) & Compte-Rendu d'Exécution

- **Règle de déclenchement :** **N'applique jamais le versionnage automatiquement** (ni après modification de code, ni en fin d'étape/lot, ni en Mode Génération de Prompts). La procédure ci-dessous est exécutée **exclusivement lorsque l'utilisateur le demande explicitement**.
- **Procédure standard (`+1`) sur demande :**
  - Incrémente le dernier segment numérique de `APP_VERSION` (`src/domain/datesAndIdentity.ts`) de `+1` et synchronise les cibles via `npm run bump-version && npm run check-version` (`scripts/syncVersion.ts`).
  - **Interdictions absolues :** Ne modifie jamais `"name"` dans `metadata.json` (`"Liste de tâches"`), ni `STORAGE_SCHEMA_VERSION` (`'1.7.1.7'`), ni les noms de bases/clés historiques (`mes_agendas_v1632_*`, `mes_agendas_v1711_*`, `MesAgendasStandaloneEngine_v1`, `AgendaDesTachesDB_v161`).
- **Vérifications avant livraison d'un changement de code :** Exécute uniquement la commande ciblée (`npm run test:domain`, `test:storage`, `test:ui`, `test:bundle`) et `npm run lint` après une étape intermédiaire ; exécute la suite complète **`npm test` + `npm run build && npm run test:bundle`** lors de la livraison finale d'un lot ou d'une modification autonome.
- **Format de compte-rendu après toute modification de fichier (code ou documentation) :**
  1. Première ligne : `Version : v<ACTUELLE> (inchangée)` — ou `Version : v<ANCIENNE> -> v<NOUVELLE>` si un versionnage a été explicitement demandé.
  2. Cause identifiée (pour tout correctif de bug).
  3. Corrections et modifications appliquées.
  4. Vérifications effectuées (tests unitaires, build PWA hors-ligne, rétrocompatibilité).
  5. **Rappel GitHub & Message de commit obligatoire :** dès qu'au moins un fichier du dépôt a été créé ou modifié, **rappelle systématiquement à l'utilisateur** d'ouvrir le panneau GitHub d'AI Studio (faire défiler si besoin pour voir le champ **Commit message**, ou cliquer **Pull** d'abord si le dépôt distant est en avance) et fournis-lui **directement un message de commit concis prêt à copier-coller** dans un bloc brut (`docs:`, `feat:`, `fix:`, `chore:`) pour débloquer le bouton **Push**.

---

## 5. Mode d'évolution du projet

- Dès lors que le **« Mode d'évolution du projet »** est activé — par demande explicite ou par l'évidence du travail en cours (réflexion, assainissement, cadrage, spécifications, feuille de route, lots, ressources, prompts ou implémentation d'évolution) — **tu dois impérativement lire `/regles-evolutions/REGLES_EVOLUTIONS.md` (`view_file`) puis appliquer son protocole de lecture économique sur `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md` avant toute analyse ou action.**
