# Plan d'Exécution en 3 Étapes Séquentielles — Implémentation du « Badge de Statut de Transaction » Factorisé

> **Mode d'emploi & Conformité aux règles :** Ce plan d'exécution met en œuvre la brique archétypale factorisée du **« Badge de statut de transaction visible immédiatement »** telle que spécifiée dans `/regles-evolutions/ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md §3.6` et `/regles-evolutions/ANNEXE_2_ARCHITECTURE_TECHNIQUE.md §6`.
> Chaque prompt est strictement borné à **1 couche DAG et 1 à 3 fichiers max**, respecte le **Mode `Défaut`**, la rétrocompatibilité 100 % descendante (coût nul en mémoire et zéro impact visuel pour les éléments sans transaction) et les plafonds de `/src/__tests__/architectureGuard.test.ts`.
> **Protocole d'exécution :** Copiez-collez chaque prompt dans l'ordre (`Prompt 1` à `Prompt 3`) dans une nouvelle session ou un nouvel échange, attendez la validation des tests de l'étape avant de passer à la suivante, et appliquez les rappels de commit GitHub entre les étapes.

---

## Prompt 1 : Étape 1 / 3 — Domaine, Schéma & Normalisation Défensive (`AgendaElement`, `transaction_step`) [Mode Défaut]

````
CONTEXTE OBLIGATOIRE ET REGLES D'ETAPE INTERMEDIAIRE (ETAPE 1 / 3 — COUCHE DOMAINE)
=================================================================================

▸ MODE IA RECOMMANDE : Défaut (étape bornée sur 3 fichiers du domaine, 1 seule couche DAG).

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute modification, lis intégralement `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`.
  • Respecte strictement le graphe DAG (`src/domain/` uniquement à cette étape), le vocabulaire exclusif « élément / sous-élément » (jamais « tâche / sous-tâche »), la rétrocompatibilité 100 % descendante et les plafonds de `src/__tests__/architectureGuard.test.ts`.
  • NE MODIFIE PAS `src/styles/*`, `src/ui/*` ni `index.html` dans cette Étape 1.
  • N'INCRÉMENTE PAS `APP_VERSION` (`REGLES_PROJET.md §4` : uniquement sur demande explicite de l'utilisateur).

1. PERIMETRE TECHNIQUE DE L'ETAPE 1 (3 FICHIERS)
================================================

▸ FICHIERS CIBLES A LIRE PAR PLAGE DE LIGNES ET MODIFIER :
  • `src/domain/datesAndIdentity.ts` (lignes 220 à 260 : interfaces et types).
  • `src/domain/referenceTablesAndSchema.ts` (lignes 40 à 80 : interface AgendaElement).
  • `src/domain/filtersSearchAndSort.ts` (lignes 3550 à 3650 : normalisation défensive).
  • `src/__tests__/datesAndRecurrence.test.ts` (fin de fichier : ajout des tests unitaires).

2. SPECIFICATIONS DETAILLEES A METTRE EN OEUVRE
===============================================

▸ 2.1. EXTENSION DU SCHÉMA ET DES TYPES DU CYCLE DE TRANSACTION :
  • Dans `src/domain/datesAndIdentity.ts` et `src/domain/referenceTablesAndSchema.ts` :
    - Définis les types TypeScript purs :
      ```ts
      export type TransactionLifecycleKind = 'vente' | 'location' | 'pret' | 'dette' | 'contrat' | 'projet' | 'generique';

      export interface TransactionStepItem {
        id: string;
        nom: string;
        couleur: string;
        ordre: number;
        isClosing?: boolean;
      }
      ```
    - Définis le catalogue d'étapes standard par défaut `DEFAULT_TRANSACTION_STEPS` (adapté à chaque usage : Achats/Ventes LeBonCoin/Vinted, Locations/Prêts, Dettes, Abonnements, Travaux) :
      - Ventes/Achats : `annonce` (Recherche/Mise en ligne), `contact` (Contact établi), `accord` (Accord & Paiement), `expedie` (Colis expédié), `cloture` (Réceptionné & Clôturé).
      - Locations/Prêts : `reservation` (Réservation), `acompte` (Acompte versé/reçu), `en_cours` (En cours / Remise des clés), `restitue` (Restitué / État des lieux retour), `cloture` (Clôturé & Caution libérée).
      - Gratuit : support du prêt gracieux entre proches.
    - Étends l'interface `AgendaElement` avec 3 champs optionnels rétrocompatibles :
      ```ts
      transaction_step?: string;        // Identifiant de l'étape active (ex. 'expedie', 'acompte')
      transaction_solde_du?: number;    // Montant restant dû éventuel (au centime près)
      transaction_gratuit?: boolean;    // true si prêt gracieux / gratuité totale
      ```

▸ 2.2. FONCTIONS DE NORMALISATION DEFENSIVE DANS `src/domain/filtersSearchAndSort.ts` :
  • Crée et exporte :
    - `normalizeTransactionStep(raw: unknown): string | null` : nettoie la chaîne, retourne l'id d'étape valide ou `null` si non défini/vide.
    - `normalizeTransactionSolde(raw: unknown): number | null` : retourne le nombre positif arrondi à 2 décimales ou `null`.
    - `normalizeTransactionGratuit(raw: unknown): boolean` : retourne `Boolean(raw)`.
  • Intègre cette normalisation dans le parseur d'éléments afin que les anciens fichiers JSON/ZIP conservent `undefined` sans surcoût.

3. TESTS UNITAIRES ET VERIFICATION TECHNIQUE DE L'ETAPE 1
=========================================================

  • Dans `src/__tests__/datesAndRecurrence.test.ts` :
    - Ajoute une suite de tests unitaires vérifiant :
      1. La validité des étapes par défaut et la détection d'étapes de clôture.
      2. Le comportement défensif de `normalizeTransactionStep`, `normalizeTransactionSolde` et `normalizeTransactionGratuit`.
      3. L'étanchéité totale : un `AgendaElement` historique sans aucun champ de transaction reste 100 % valide.
  • Exécute uniquement les tests rapides ciblés :
    `npm run lint && npm run test:domain`
  • Respecte strictement le format de compte-rendu de `/REGLES_PROJET.md §4` (incluant `Version : v1.8.0.8 (inchangée)` et le message de commit GitHub prêt à copier).
````

---

## Prompt 2 : Étape 2 / 3 — Composant Visuel & Intégration Vues Liste et Calendrier (`src/styles/` & `src/ui/views/`) [Mode Défaut]

````
CONTEXTE OBLIGATOIRE ET REGLES D'ETAPE INTERMEDIAIRE (ETAPE 2 / 3 — STYLES & RENDU UI)
======================================================================================

▸ MODE IA RECOMMANDE : Défaut (étape bornée sur 2-3 fichiers, couche Styles & Vues).

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute modification, lis intégralement `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`.
  • Respecte scrupuleusement [`/regles-evolutions/REGLES_UI.md`](./regles-evolutions/REGLES_UI.md) : poignées invisibles, zéro emoji corbeille dans le DOM, contrastes WCAG AA garantis sur les 3 thèmes (Sombre, Clair et Léger `data-theme="leger"`).
  • Ne modifie pas `src/ui/modals/` dans cette étape (réservé à l'Étape 3).
  • N'INCRÉMENTE PAS `APP_VERSION`.

1. PERIMETRE TECHNIQUE DE L'ETAPE 2 (3 FICHIERS)
================================================

▸ FICHIERS CIBLES :
  • `src/styles/02-components.css` (fin de fichier : règles CSS du badge).
  • `src/ui/core/themeAndTypographyUi.ts` (helper de rendu pur du badge).
  • `src/ui/views/listAndDailyViews.ts` (injection dans le rendu des cartes).

2. SPECIFICATIONS DETAILLEES A METTRE EN OEUVRE
===============================================

▸ 2.1. STYLES CSS DU BADGE DE TRANSACTION (`src/styles/02-components.css`) :
  • Définis les classes CSS pour `.badge-transaction-step` :
    - Format compact, respirant, bordure semi-transparente, pastille colorée `.badge-transaction-dot` (6px).
    - Variantes de statut adaptées avec bon contraste texte/fond sur sombre, clair et léger (`data-theme="leger"`).
    - Pastille spécifique pour le solde restant dû : `.badge-transaction-solde` (ex. `Reste : 45,00 €`).
    - Pastille spécifique pour la gratuité : `.badge-transaction-gratuit` (ex. `Prêt gratuit`).
    - Infobulle native (`title`) descriptive au survol/toucher.

▸ 2.2. HELPER DE RENDU PUR (`src/ui/core/themeAndTypographyUi.ts`) :
  • Exporte la fonction pure :
    ```ts
    export function renderTransactionStatusBadgeHtml(element: AgendaElement): string
    ```
  • Si l'élément ne possède ni `transaction_step`, ni `transaction_solde_du`, ni `transaction_gratuit`, retourne immédiatement `''` (coût DOM nul).
  • Si présent, génère le conteneur `<span class="badge-transaction-step ...">` avec pastille de couleur, nom de l'étape, et mention éventuelle du solde restant dû ou du prêt gracieux.

▸ 2.3. INJECTION DANS LES CARTES D'ÉLÉMENTS (`src/ui/views/listAndDailyViews.ts`) :
  • Dans le gabarit de rendu des cartes d'éléments de la Vue Liste succincte, de la Vue Liste étendue et de la Vue Journalière :
    - Insère l'appel à `renderTransactionStatusBadgeHtml(t)` à côté ou dans la ligne d'en-tête de la carte (près des badges de statut/priorité), avec alignement flex fluide.

3. TESTS ET VERIFICATION TECHNIQUE DE L'ETAPE 2
===============================================

  • Exécute uniquement les tests ciblés :
    `npm run lint && npm run test:ui`
  • Vérifie visuellement que l'affichage reste strictement inchangé pour tous les éléments existants n'ayant pas d'étape de transaction, et que les badges s'affichent nettement avec les 3 thèmes.
  • Respecte strictement le format de compte-rendu de `/REGLES_PROJET.md §4`.
````

---

## Prompt 3 : Étape 3 / 3 — Modale d'Édition (`elementEditorAndMediaModal.ts`), Solde Restant Dû, Gratuité & Tests [Mode Défaut]

````
CONTEXTE OBLIGATOIRE ET REGLES D'ETAPE FINALE (ETAPE 3 / 3 — MODALES & VALIDATION COMPLETE)
===========================================================================================

▸ MODE IA RECOMMANDE : Défaut (étape bornée sur la modale d'édition et les tests globaux).

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute modification, lis `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`.
  • Respecte le plafond de lignes de `src/ui/modals/elementEditorAndMediaModal.ts` (< 3 500 lignes).
  • N'ajoute aucune dépendance externe.
  • N'INCRÉMENTE PAS `APP_VERSION` sauf demande explicite de l'utilisateur.

1. PERIMETRE TECHNIQUE DE L'ETAPE 3 (3 FICHIERS)
================================================

▸ FICHIERS CIBLES :
  • `src/ui/modals/elementEditorAndMediaModal.ts` (lignes 400 à 700 et 1100 à 1300 : formulaire d'édition).
  • `src/__tests__/hierarchyAndFilters.test.ts` (test d'intégration).
  • `src/__tests__/architectureGuard.test.ts` (garde-fous architecturaux).

2. SPECIFICATIONS DETAILLEES A METTRE EN OEUVRE
===============================================

▸ 2.1. SECTIONS DE TRANSACTION DANS L'ÉDITEUR D'ÉLÉMENT :
  • Dans `src/ui/modals/elementEditorAndMediaModal.ts` :
    - Ajoute un bloc épuré « Cycle & Statut de Transaction » dans le formulaire d'édition (rétractable ou discret) :
      1. Sélecteur d'étape : liste déroulante ou boutons pas à pas affichant les étapes standard (*Non défini*, *Proposition/Recherche*, *Contact établi*, *Accord/Réservé*, *En cours*, *Expédié*, *Restitué*, *Clôturé & Validé*).
      2. Case à cocher : *« Prêt gracieux / Gratuit (0 €) »* (id: `element-transaction-gratuit`).
      3. Champ numérique : *« Solde restant dû (€) »* (id: `element-transaction-solde`, masqué ou désactivé si la case Gratuit est cochée).
    - À l'ouverture de l'éditeur (`openElementEditor`) : pré-remplis les champs à partir de `element.transaction_step`, `element.transaction_solde_du`, `element.transaction_gratuit`.
    - À l'enregistrement de l'élément : récupère proprement ces valeurs avec normalisation et enregistre-les dans l'objet `AgendaElement`.

▸ 2.2. TESTS D'INTÉGRATION ET GARDE-FOUS ARCHITECTURAUX :
  • Dans `src/__tests__/hierarchyAndFilters.test.ts` :
    - Ajoute un test validant le cycle complet : création d'un élément, assignation d'une étape `expedie`, solde restant dû `25.50`, persistance et présence du badge dans le rendu HTML généré.
    - Vérifie que la case « Gratuit » neutralise correctement le solde.
  • Dans `src/__tests__/architectureGuard.test.ts` :
    - Vérifie qu'aucun plafond de modularité ni de lignes n'est dépassé.

3. VALIDATION COMPLETE ET DEPLOIEMENT DU LOT
============================================

  • Exécute la chaîne intégrale de validation :
    `npm run lint && npm test && npx tsx --test src/__tests__/architectureGuard.test.ts`
  • Fournis le compte-rendu complet conforme à `/REGLES_PROJET.md §4` et le message de commit GitHub pour débloquer le Push.
````
