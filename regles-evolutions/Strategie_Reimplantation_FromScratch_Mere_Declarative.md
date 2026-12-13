# Stratégie Fondatrice de Bascule `v1 ➔ Remix` (« Cami le Carmalin »)

> **STATUT DU DOCUMENT :** Feuille de route stratégique adoptée le `12/12/2026` — **Étape 0 `🔒 VERROUILLÉE` (`13/12/2026`) et Plan chronologique de l'Étape 1 (`Phases 1A–1D`, `v2.0.0.0`) validé (`13/12/2026`)**, Étapes 2 et 3 prêtes à suivre. Ce document constitue la **source unique de vérité pour le protocole de transition `v1.8.0.8 ➔ Remix AI Studio`**, le diagnostic comparatif `Voie A vs Voie B` et l'inventaire d'extraction depuis `/reference_historique_v1/`.
> **Répartition avec les annexes :** les règles d'ergonomie et d'interface résident dans [`REGLES_UI.md`](./REGLES_UI.md), les spécifications métier/écrans dans [`ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md), les contrats techniques, partitions et briques dans [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) (`§1` Architecture Mère, `§2` 6 Partitions, `§6` Contrats Briques/Templates), et le découpage incrémental en paliers/jalons dans [`ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md) (`§2` Paliers `3A–3C` & Jalons `E.1–E.6`).
> **Lien Fichier Maître :** Rattaché à l'arbitrage stratégique de [`Reflexion_Generalisation_Agendas_Universels.md`](./Reflexion_Generalisation_Agendas_Universels.md) (*Grille d'arbitrage, `§4.1.12`*).

---

## Table des matières

- **1. Origine & Question Fondatrice du Développeur** — *Portée : contexte d'arbitrage après le 1er module « États personnalisés » et décision stratégique vers la Mère Déclarative*
- **2. Constat Factuel & Diagnostic de l'Existant (`v1.8.0.8`)** — *Portée : volumétrie réelle mesurée (`99 081` l. TS, `2 602` l. HTML, `275/275` tests), saturation de l'UI impérative vs capital algorithmique des couches basses*
- **3. Analyse Comparative des Voies (`Voie A` vs `Voie B adoptée`)** — *Portée : comparaison maintenabilité, rapidité/risque et factorisation utilisateur*
- **4. Protocole Officiel de Bascule `v1 ➔ Remix` en 4 Étapes** — *`[Transversal]` Portée : séquence officielle (`Étape 0` à `Étape 3`), gel `v1.8.0.8`, report du `Lot Précurseur`, archivage `/reference_historique_v1/`, protocole préalable d'adaptation des règles (`1C`), révision de la documentation (`1D`) et renvoi vers les paliers `3A–3C`*
  - 4.1. Étape 0 : Sanctuarisation & Figeage du Référentiel d'Or (`v1.8.0.8`) — `🔒 VERROUILLÉE (13/12/2026)`
  - 4.2. Étape 1 : Remix AI Studio, Archivage Historique, Adaptation des Règles (`1C`) & Révision de la Documentation (`1D`) — *Plan `1A–1D` validé (`13/12/2026`)*
  - 4.3. Étape 2 : Définition Prioritaire du Look & Feel & Verrouillage de `REGLES_UI.md`
  - 4.4. Étape 3 : Lancement de la (Ré)implantation Incrémentale (`Paliers 3A, 3B, 3C`)
- **5. Inventaire Chirurgical d'Extraction depuis `/reference_historique_v1/` vs Conceptions Neuves** — *Portée : algorithmes éprouvés à transplanter sans réécriture à l'aveugle et modules neufs à prompter*
- **6. Statut Vivant du Document & Prochain Point d'Action** — *Portée : état courant et action immédiate attendue*

---

## 1. Origine & Question Fondatrice du Développeur

À l'issue de l'achèvement complet du 1er module indépendant *« États personnalisés » & « Sélection de modules »* (`Prompts 1 à 11/11`, correctif `Option B` et parité « Zéro Trace » validés sur la `v1.8.0.8`, `/REPRISE_TRAVAIL.md` repassé à `INACTIF`), la mise en œuvre a démontré la solidité du modèle modulaire tout en révélant la lourdeur d'évolution d'une interface HTML impérative historique. Le **Lot Précurseur** (*Annuaire Email + Passerelle `.ics`*, 7 prompts prêts) ainsi que les Jalons `E.1` à `E.6` ont donc été évalués au regard de la trajectoire la plus durable :

> *« Qu'est-ce qui serait à la fois le plus simple à créer et à maintenir, le plus rapide à développer, le plus généralisé (factorisation de l'application entière), le plus facile et complet à paramétrer par l'utilisateur : continuer à partir de l'application existante en la fignolant avant de la faire évoluer vers une version plus factorisée ; ou analyser l'application pour la recréer entièrement ensuite, sous forme de template archétypal et de ses modules fonctionnels archétypaux, après avoir pensé et généré le corps de la partie mère de l'application ? »*

---

## 2. Constat Factuel & Diagnostic de l'Existant (`v1.8.0.8`)

L'audit direct du dépôt (`v1.8.0.8`, `275/275` tests réussis) révèle une nette asymétrie entre la saturation de la couche visuelle impérative et la grande maturité des couches techniques basses :

- **Volumétrie réelle mesurée :** **`99 081` lignes** de TypeScript applicatif hors tests, **`2 602` lignes** de HTML statique dans `index.html`, et **`31 854` lignes** de tests automatisés.
- **Concentration des contrôleurs historiques (comparée aux plafonds de [`/REGLES_PROJET.md §2.2`](../REGLES_PROJET.md)) :**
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

## 3. Analyse Comparative des Voies (`Voie A` vs `Voie B adoptée`)

| Critère | Voie A : Évolution incrémentale sur l'existant | Voie B adoptée : (Ré)implantation from scratch autour de la Mère Déclarative |
| :--- | :--- | :--- |
| **Simplicité & maintenance** | **Faible :** impose de manipuler des contrôleurs UI de 3 500–4 200 lignes tout en les refactorant à chaud. | **Optimale dès l'origine :** sous-modules courts, typés et déclaratifs (`150` à `400–600` l.) selon un DAG strict. |
| **Rapidité & risque** | **Illusoire :** rapide sur une retouche locale, lente et risquée sur 56 archétypes. | **Rapide et sécurisée :** zéro réécriture à l'aveugle grâce à la transplantation chirurgicale depuis `/reference_historique_v1/`. |
| **Factorisation & paramétrage** | **Partielle :** chaque réglage et vue reste couplé au HTML statique. | **Natifs :** un moteur de rendu unique (`UniversalRenderer`) génère vues, formulaires et personnalisations depuis le schéma de chaque Carnet. |

---

## 4. Protocole Officiel de Bascule `v1 ➔ Remix` en 4 Étapes

```
Étape 0 (Gel v1.8.0.8) ➔ Étape 1 (Remix, /reference_historique_v1/ & Règles 1b)
➔ Étape 2 (Look & Feel & Verrouillage REGLES_UI.md) ➔ Étape 3 (Paliers 3A ➔ 3B ➔ 3C)
```

### 4.1. Étape 0 : Sanctuarisation & Figeage du Référentiel d'Or (`v1.8.0.8`) — `🔒 VERROUILLÉE (13/12/2026)`
- **Statut :** **`🔒 VALIDÉE ET VERROUILLÉE` le `13/12/2026` par le développeur.** Le correctif `Option B & Zéro Trace` sur les États personnalisés et la synchro CSV locale étant achevé (`/REPRISE_TRAVAIL.md` `INACTIF`, `275/275` tests validés), la **`v1.8.0.8` est officiellement gelée et sanctuarisée comme Référentiel d'Or** (le `Jalon S.4` est gelé pour toute retouche cosmétique et réservé aux seuls éventuels bogues bloquants).
- **Report acté du Lot Précurseur (`Annuaire Email + Passerelle .ics`) :** afin de préserver un gel propre de la `v1.8.0.8`, le Lot Précurseur est **reporté pour être intégré directement dans le Palier `3B`** de la nouvelle implantation, en réutilisant intégralement sa spécification verrouillée ([`ANNEXE_1 §7`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md) ; [`ANNEXE_2 §9`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)).

### 4.2. Étape 1 : Remix AI Studio, Archivage Historique, Adaptation des Règles (`1C`) & Révision de la Documentation (`1D`) — *Plan `1A–1D` validé (`13/12/2026`)*
- **Conseil — Choix du modèle IA (Plan gratuit Free Tier : `Flash Lite`, `Flash`, `Hydrogen`, `Neon`) :**
  - *Règle générale en 2 temps (Génération de prompts ➔ Exécution du code) :*
    - **Pour générer les prompts (`Phase 8` / `Nouveaux_Prompts.md`) :** privilégier **`Neon`** *(ou **`Hydrogen`** sur sujet moyen / quota `Neon` entamé ; **`Flash`** uniquement pour un micro-prompt évident sur 1 seul fichier ; éviter `Flash Lite`)*.
    - **Pour exécuter un prompt validé et générer le code (`Phases 9–10`) :** utiliser **`Flash`** par défaut *(≈ 70–80 % des cas : UI, vues, modales, thèmes, formulaires, exports, petits modules bien cadrés)*, **`Hydrogen`** pour une logique métier intermédiaire, et **`Neon`** pour le cœur critique *(`SQLite-Wasm / OPFS`, `DeltaSync`, calculs financiers exacts, chiffrement, socle Application Mère, ou escalade après 1 échec de `Flash`)* ; réserver **`Flash Lite`** aux questions courtes ou relectures simples sans écriture de code.
  - *Application spécifique à l'Étape 1 :* **Phase `1A`** (`[Développeur]`, aucun modèle requis) ; **Phase `1B`** (`Flash`) ; **Phase `1C` / `Étape 1b`** (`Neon` ou `Hydrogen` pour la proposition, puis `Flash` pour l'application validée) ; **Phase `1D`** (`Flash`, ou `Hydrogen` si arbitrage transversal dense).
- **Arbitrages validés pour le nouveau dépôt Remix (`13/12/2026`) :**
  - *Version initiale du nouveau projet :* **`v2.0.0.0`** *(distincte de la `v1.8.0.8` figée)* ;
  - *Identité `metadata.json` :* passage du champ `"name"` à **`"Cami le Carmalin"`** dès la Phase `1B` *(en plus du titre HTML, du manifeste PWA et de la description)* ;
  - *Principe anti-empiétement :* le développeur gère exclusivement AI Studio, GitHub et les validations ; l'IA gère exclusivement les fichiers internes du dépôt.

#### Phase 1A — Duplication, isolation GitHub et ouverture du nouveau projet
1. **`[Développeur] -`** `✅ FAIT (13/12/2026)` — Sauvegarder l'état figé actuel (`v1.8.0.8`, incluant le verrouillage de l'Étape 0 et ce plan) par un dernier **Push** sur le dépôt GitHub actuel de la v1 *(ce dépôt v1 ne sera plus jamais modifié)*.
2. **`[Développeur] -`** Créer un **nouveau dépôt GitHub vide** dédié à la nouvelle application *(ex. `cami-le-carmalin`, sans fichier README initial)*.
3. **`[Développeur] -`** Dans Google AI Studio, cliquer sur **Remix** *(ou Dupliquer)* à partir du projet `v1.8.0.8` actuel pour créer le nouveau projet autonome.
4. **`[Développeur] -`** Renommer le nouveau projet AI Studio en **« Cami le Carmalin »** dans la barre supérieure d'AI Studio.
5. **`[Développeur] -`** Dans le panneau **GitHub** du nouveau projet AI Studio, connecter ce projet au **nouveau dépôt GitHub vide** *(jamais à l'ancien dépôt v1)*.
6. **`[Développeur] -`** Ouvrir le panneau **System Instructions** du nouveau projet AI Studio et vérifier que la règle de `/REGLE_SYSTEME_AI_STUDIO.md` est bien présente ; si elle est vide, la copier-coller intégralement.
7. **`[Développeur] -`** Ne déplacer aucun fichier à la main ; ouvrir un **nouveau chat vierge** dans le nouveau projet et envoyer l'ordre de lancement : *« Lance la Phase 1B de l'Étape 1 : archivage dans `/reference_historique_v1/` et identité Cami le Carmalin (`v2.0.0.0`) »*.

#### Phase 1B — Archivage du Référentiel d'Or et coquille neuve *(par l'IA)*
8. **`[IA] -`** Lire `/REGLES_PROJET.md`, `/REPRISE_TRAVAIL.md`, `/regles-evolutions/REGLES_EVOLUTIONS.md` et la présente Stratégie de bascule.
9. **`[IA] -`** Vérifier que `/reference_historique_v1/` n'existe pas encore, puis déplacer l'ancien `src/` *(84 fichiers, tests inclus)* et l'ancien `index.html` vers `/reference_historique_v1/` *(~170 opérations fichiers, bien sous la limite GitHub de 500 fichiers)*.
10. **`[IA] -`** Archiver dans `/reference_historique_v1/` les anciens fichiers de prompts racine (`Module-Etats-personalisés-Nouveaux_Prompts.md` terminé et `Invitations-agenda-ICS-Nouveaux_Prompts.md` conservé en référence pour le `Palier 3B`), ainsi que `firebase-applet-config.json` s'il reste inutilisé ; conserver actifs à la racine `/regles-evolutions/`, `.github/`, `scripts/` *(adaptés ensuite)* et les assets utiles de `public/` *(icônes PWA, `sw.js`, `storage_bridge.php`, `manifest.webmanifest`)*.
11. **`[IA] -`** Exclure `/reference_historique_v1/` dans `tsconfig.json` et `vite.config.ts` afin que le compilateur et la PWA ne chargent plus l'ancien code.
12. **`[IA] -`** Poser une coquille neutre minimale et compilable (`index.html` < 150 lignes + `src/appEntry.ts` minimal affichant un écran temporaire *« Cami le Carmalin — Socle en préparation (`v2.0.0.0`) »*) afin que l'aperçu AI Studio reste sain sans erreur.
13. **`[IA] -`** Mettre à jour l'identité du nouveau projet : version initiale **`v2.0.0.0`**, `metadata.json` (`"name": "Cami le Carmalin"` + description), `index.html` (`<title>` et métadonnées), `public/manifest.webmanifest` et `/README.md`.
14. **`[IA] -`** Vérifier la compilation propre (`compile_applet` + `lint_applet`) et fournir au développeur un message de commit prêt à copier.
15. **`[Développeur] -`** Vérifier rapidement que l'aperçu affiche l'écran temporaire sans erreur, puis faire un **Push** vers le **nouveau dépôt GitHub** avec le message fourni.

#### Phase 1C (`Étape 1b`) — Protocole d'adaptation des règles *(sous accord explicite du développeur)*
16. **`[IA] -`** Ne modifier encore **aucun** fichier de règles ; conformément à [`/REGLES_PROJET.md §2.0`](../REGLES_PROJET.md), analyser et présenter point par point les adaptations proposées pour :
    - `/REGLES_PROJET.md` *(nouveaux plafonds 150–400/600 l., `index.html < 150` l., nouvelle arborescence DAG, invariants PWA/SAF/Zéro Trace, version de départ `v2.0.0.0` et `"name": "Cami le Carmalin"`)* ;
    - `/regles-evolutions/REGLES_EVOLUTIONS.md` *(intégration du cycle Mère ➔ Templates ➔ Briques et Paliers `3A–3C`)* ;
    - `/ARCHITECTURE_MAP.md` *(carte vierge prête pour la nouvelle arborescence)* ;
    - `/REGLE_SYSTEME_AI_STUDIO.md` *(vérification si un ajustement est utile)* ;
    - un nouveau `src/__tests__/architectureGuard.test.ts` adapté aux nouveaux plafonds et à la nouvelle liste de TOC *(en gardant `REGLES_UI.md` ouvert pour l'Étape 2)*.
17. **`[IA] -`** **S'arrêter et attendre** la validation écrite explicite du développeur.
18. **`[Développeur] -`** Relire les propositions d'adaptation, demander d'éventuelles corrections, puis donner son accord écrit (*« J'approuve les adaptations des règles de l'Étape 1b »*).
19. **`[IA] -`** Appliquer exactement les adaptations validées, exécuter le nouveau `architectureGuard.test.ts` et fournir le message de commit.
20. **`[Développeur] -`** Si `/REGLE_SYSTEME_AI_STUDIO.md` a changé, copier-coller la nouvelle version dans le panneau **System Instructions** d'AI Studio, puis faire un **Push** sur le nouveau dépôt GitHub.

#### Phase 1D — Révision et adaptation de la documentation d'évolution pour le déroulement Remix
21. **`[IA] -`** Auditer et adapter l'ensemble du dossier `/regles-evolutions/` au nouveau point de départ `v2.0.0.0` du dépôt Remix :
    - actualiser les références d'emplacements de code *(renvoi vers `/reference_historique_v1/` pour les références v1 dans `Inventaire`, `ANNEXE_2 §9`, `ANNEXE_1 §7`)* ;
    - aligner les statuts du Pipeline et des jalons dans `Reflexion`, `ANNEXE_3`, `Resume_Sequentiel` et `Resume_Suivi_Global` sur la trajectoire active **Étape 2 ➔ Paliers `3A` ➔ `3B` ➔ `3C`** *(sans redites v1 inutiles)* ;
    - préparer l'ordre du jour opérationnel de l'**Étape 2** *(revue et verrouillage de `REGLES_UI.md`)* ;
    - vérifier la cohérence inter-fichiers, les liens Markdown et toutes les `## Table des matières`, puis exécuter `architectureGuard.test.ts`.
22. **`[IA] -`** Présenter le récapitulatif des adaptations documentaires effectuées et fournir le message de commit prêt à copier.
23. **`[Développeur] -`** Relire la documentation d'évolution adaptée, faire un **Push** sur le nouveau dépôt GitHub, puis donner son accord pour **verrouiller l'Étape 1 (`🔒 VERROUILLÉE`)** et passer à l'**Étape 2** (*Look & Feel* et verrouillage de `REGLES_UI.md`) dans un **nouveau chat vierge**.

### 4.3. Étape 2 : Définition Prioritaire du Look & Feel & Verrouillage de `REGLES_UI.md`
Avant de coder l'Application Mère Déclarative, l'identité visuelle, l'ergonomie tactile et les gabarits d'interface sont consolidés à partir des acquis de la `v1.8.0.8` (catalogue des 72+1 icônes Clay 3D, Thème « Léger », contrastes WCAG AA, poignées invisibles, zéro `scale()`, croix `×`, `VisualSignature`) et des inspirations ergonomiques de référence consignés dans [`REGLES_UI.md`](./REGLES_UI.md) (`§1`–`§5`).
- **Porte de sortie formelle :** **verrouillage officiel de [`REGLES_UI.md`](./REGLES_UI.md)** par le développeur avant le démarrage de l'Étape 3.

### 4.4. Étape 3 : Lancement de la (Ré)implantation Incrémentale (`Paliers 3A, 3B, 3C`)
La construction démarre sur une coquille vierge (`index.html < 150 l.`) selon les contrats de [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) (`§1` Mère Déclarative, `§2` 6 Partitions, `§6` Contrats Briques/Templates) et la progression en **3 paliers testables (`3A ➔ 3B ➔ 3C`)** articulée avec les jalons `E.1`–`E.6` dans [`ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md §2`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md) :
- **Palier `3A` :** Socle technique (`SQLite-Wasm + OPFS` sans `COOP/COEP`, `DeltaSync`, OAuth2/SAF, coffre, `shared_catalogs`), Application Mère Déclarative & Écran d'Accueil premier lancement ;
- **Palier `3B` :** Parité fonctionnelle v1 (**Template `#1 Carnet d'échéances`**, Socle Commun complet, `carnet1LegacyMigrator.ts`, **Brique E `États personnalisés`** et **Lot Précurseur reporté `Annuaire Email + .ics`**) ;
- **Palier `3C` :** Montée en gamme modulaire (**Briques `A`–`J`**, **Templates `#2–#56`** selon les 4 vagues et **Lot `E.2.2`**).

---

## 5. Inventaire Chirurgical d'Extraction depuis `/reference_historique_v1/` vs Conceptions Neuves

| Nature | Composants concernés | Origine / Traitement cible |
| :--- | :--- | :--- |
| **Algorithmes transplantés** *(éprouvés en `v1.8.0.8`)* | Moteur hiérarchique de récurrences (`recurrenceMath.ts`, `recurrenceEngine.ts`) · Primitives FSA / Android SAF (`readSafCompatibleBytes`, `openSafCompatibleWritable`, repli Base64, `writable_file_v1`) · Fusion 3-voies & résolution de conflits · Connecteurs OAuth2 Google Drive / OneDrive & coffre `PBKDF2 / AES-GCM` (`CredentialVault`) · Catalogue des 72+1 icônes Clay 3D & générateur HTML autonome (`docs/*.html`, impressions A4) · Moteur ZIP (`DeflateRaw`) & adaptateurs `.xlsx` / CSV. | Extraction chirurgicale et adaptation aux contrats de [`ANNEXE_2`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) sans réécriture spéculative, accompagnée de leurs suites de tests de non-régression. |
| **Conceptions neuves** *(prompts dédiés)* | Application Mère Déclarative, coquille `< 150` l., `UniversalRenderer` et Écran d'Accueil · Socle `SQLite-Wasm + OPFS` (`opfs-sahpool`) & `DeltaSync` · Générateur de vignettes légères côté client (`Canvas`) & gouverneur d'énergie · Module `.ics` RFC 5545 (spécifié en `Annexe 1 §7` et `Annexe 2 §9`, intégré au `Palier 3B`) · Moteur financier exact aux centimes (`financialEngine.ts`), scan caméra hors-ligne et module isolé `carnet1LegacyMigrator.ts`. | Conception neuve en sous-modules courts (`150` à `400–600` l.) conformes au DAG et aux garde-fous de parité « Zéro Trace » (`ANNEXE_2 §1 & §6.1`). |

---

## 6. Statut Vivant du Document & Prochain Point d'Action

1. **Statut :** **Étape 0 `🔒 VALIDÉE ET VERROUILLÉE` le `13/12/2026`** (`v1.8.0.8` sanctuarisée comme Référentiel d'Or) ; **Plan chronologique détaillé de l'Étape 1 (`Phases 1A–1D`, `v2.0.0.0`, `"name": "Cami le Carmalin"`) validé et consigné le `13/12/2026`** ; Étapes 2 et 3 prêtes à suivre.
2. **Prochain point d'action :** Phase `1A` étape 1 (*Push final v1.8.0.8*) `✅ FAIT le 13/12/2026` ; poursuivre les **étapes 2 à 7 de la Phase `1A`** par le développeur (création du nouveau dépôt GitHub vide, Remix AI Studio, renommage, connexion au nouveau dépôt, vérification des System Instructions), puis lancer la **Phase `1B`** par l'IA (`Flash`) dans un nouveau chat vierge du projet Remix.
