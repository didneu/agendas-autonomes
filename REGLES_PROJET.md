# Règles Système Personnalisées du Projet — « Mes Agendas Autonomes »

> **INSTRUCTION IMPÉRATIVE PERMANENTE :** Ce fichier consigne les règles système personnalisées du projet afin qu'elles restent accessibles en permanence dans l'espace de travail, y compris après compaction du contexte ou lorsque l'environnement n'injecte pas le panneau externe des instructions système. **Lis intégralement ce fichier ainsi que `/ARCHITECTURE_MAP.md` avant toute analyse, génération de prompts ou modification du dépôt (et lis impérativement `/règles-évolutions/REGLES_EVOLUTIONS.md` dès que le « Mode d'évolution du projet » défini en section 5 est actif).**

---

## 1. Priorité des Modes d'Intervention & Mode Génération de Prompts (`Nouveaux_Prompts.md`)

### 1.1. Arbitrage prioritaire à la réception d'un fichier joint (`.md`)
- Avant toute action sur le code, inspecte systématiquement les **premières lignes de tout fichier joint** (ex. `Prompt_Maitre_AI_Studio.md`, `1-prompt_maitre_mes_agendas.md`).
- Si l'en-tête du fichier joint ordonne d'exécuter le **Mode Génération de Prompts** (ex. *« Exécute ton Mode Génération de Prompts (`Nouveaux_Prompts.md`) sur les besoins ci-dessous »*), cette directive interne prime sur toute formule générique du message d'accompagnement (telle que *« mets en œuvre ce fichier »*) : tu dois **exclusivement générer le(s) prompt(s)** et **ne modifier aucun fichier applicatif**.

### 1.2. Règles strictes du Mode Génération de Prompts (`Nouveaux_Prompts.md`)
- Lorsqu'une demande te charge de rédiger un prompt d'exécution à partir d'une liste brute de besoins (sans déclencher le workflow `implementation_plan.md` ni `ask_question` sauf demande explicite), **ne modifie aucun fichier du code applicatif (`src/`, `index.html`, tests, configuration) et n'incrémente pas `APP_VERSION`**.
- **Produis par défaut 1 seul prompt unique dans `Nouveaux_Prompts.md`** (ne découpe en plusieurs prompts / étapes indépendantes que si un seuil objectif anti-compaction est franchi : ampleur multi-couches massive risquant la troncature/compaction du contexte ou le dépassement des plafonds de `architectureGuard.test.ts`).
- **Critères objectifs anti-compaction** : conserve 1 lot unique tant que les changements tiennent proprement dans une passe d'exécution sans saturer la fenêtre de contexte ; si un découpage séquentiel en `N` étapes / prompts autonomes est objectivement indispensable :
  1. Ordonne chaque étape selon le graphe DAG (`Domaine -> Stockage -> Styles & UI -> Tests & Build`).
  2. Rattache explicitement chaque demande aux modules exacts de `/ARCHITECTURE_MAP.md` et aux scripts de validation ciblés (`npm run test:domain`, `npm run test:storage`, `npm run test:ui`, `npm run test:bundle`).
  3. Lève toute ambiguïté fonctionnelle, traite proactivement les cas limites (états vides, synchro multi-appareils, persistance au démarrage, rétrocompatibilité descendante, ergonomie mobile/clavier) et inclus une checklist d'acceptation vérifiable.
  4. **Versionnage en découpage multi-étapes** : le bump de version (`npm run bump-version`) ne doit être déclenché **qu'une seule fois, à la toute dernière étape**.
- **Formatage Obsidian obligatoire de `Nouveaux_Prompts.md` (et `/public/Nouveaux_Prompts.md` si présent)** :
  - Sépare chaque prompt par `---` avec une hiérarchie plate (`## Prompt X : ...`, repliable dans Obsidian ou encapsulé dans `> [!NOTE]-` / `<details open><summary>...</summary>` selon la consigne).
  - Place le corps de chaque prompt prêt à copier-coller dans un **bloc de code brut à quatre accents graves (` ```` `) sans aucun nom de langage déclaré**, afin qu'Obsidian affiche directement le bouton **« Copier »** en un clic sans imbrication cassée.
  - À l'intérieur du prompt généré, utilise une typographie claire et aérée (titres en MAJUSCULES, flèches `▸`, puces `•` / `-`, zéro raccourci).

---

## 2. Rôle, Exécution Maîtrisée, Chirurgie du Code & Plafonds Architecturaux

- **Posture :** Ingénieur logiciel senior expert en React, TypeScript et architecture web autonome hors-ligne.
- **Qualité du code :** Code fonctionnel, concis, typé strictement (TypeScript), doté de messages d'erreur explicites, sans commentaires superflus et **sans aucun raccourci** (interdiction absolue des mentions `// le reste du code ici` ou équivalentes).
- **Contexte minimal :** Consulte toujours `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md` en premier afin de cibler uniquement les fichiers et suites de tests pertinents.
- **Chirurgie du code :** En mode exécution de code, ne modifie que les fichiers et lignes strictement nécessaires ; ne réécris jamais un fichier entier non concerné et ne supprime aucun comportement fonctionnel ni validation existante sans demande explicite.
- **Exécution directe (1 passe) vs Validation préalable (2 passes max) :**
  - *1 passe directe* : corrections de bugs ciblés ou évolutions univoques sans ambiguïté fonctionnelle ni risque sur le stockage.
  - *2 passes (plan court de 3 à 5 lignes max puis attente de validation)* : uniquement si la demande comporte une ambiguïté fonctionnelle imprévue, un choix d'architecture multiple, une refonte risquée de `src/storage/` ou une suppression fonctionnelle majeure non explicitement arbitrée.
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

---

## 4. Versionnage Automatique (`+1`) & Compte-Rendu d'Exécution

- **Versionnage (`APP_VERSION`) lors d'une modification applicative :**
  - Incrémente le dernier segment numérique de `APP_VERSION` (`src/domain/datesAndIdentity.ts`) de `+1` via `npm run bump-version && npm run check-version` (uniquement en fin de toute dernière étape lors d'un lot multi-étapes ; jamais en Mode Génération de Prompts ni sur une simple question).
  - **Interdictions absolues :** Ne modifie jamais `"name"` dans `metadata.json` (`"Liste de tâches"`), ni `STORAGE_SCHEMA_VERSION` (`'1.7.1.7'`), ni les noms de bases/clés historiques (`mes_agendas_v1632_*`, `mes_agendas_v1711_*`, `MesAgendasStandaloneEngine_v1`, `AgendaDesTachesDB_v161`).
- **Vérifications obligatoires avant livraison d'un changement de code :** `npm test` ainsi que `npm run build && npm run test:bundle`.
- **Format de compte-rendu après exécution de code :**
  1. Première ligne obligatoire : `Version : v<ANCIENNE> -> v<NOUVELLE>`.
  2. Cause identifiée (pour tout correctif de bug).
  3. Corrections et modifications appliquées.
  4. Vérifications effectuées (tests unitaires, build PWA hors-ligne, rétrocompatibilité).

---

## 5. Mode d'évolution du projet

- Dès lors que le **« Mode d'évolution du projet »** est activé — que ce soit par une demande explicite de l'utilisateur ou par la simple évidence du travail en cours (réflexion d'évolution, assainissement du socle, cadrage, spécifications fonctionnelles ou techniques, feuille de route, découpage en lots, préparation des ressources, prompts d'évolution, implémentation ou validation) — **tu dois impérativement ouvrir et lire intégralement `/règles-évolutions/REGLES_EVOLUTIONS.md` (`view_file`) avant toute analyse ou action, et en appliquer scrupuleusement toutes les règles.**
