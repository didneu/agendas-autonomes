# Stratégie Fondatrice de Bascule `v1 ➔ Remix` (« Cami le Carmalin »)

> **STATUT DU DOCUMENT :** Feuille de route stratégique adoptée le `12/12/2026`, **en cours d'approfondissement** (non verrouillée tant que le développeur ne l'a pas formellement déclarée comme telle). Ce document constitue la **source unique de vérité pour le protocole de transition `v1.8.0.8 ➔ Remix AI Studio`**, le diagnostic comparatif `Voie A vs Voie B` et l'inventaire d'extraction depuis `/reference_historique_v1/`.
> **Répartition avec les annexes :** les règles d'ergonomie et d'interface résident dans [`REGLES_UI.md`](./REGLES_UI.md), les spécifications métier/écrans dans [`ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md), les contrats techniques, partitions et briques dans [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) (`§1`, `§2`, `§6`), et le découpage incrémental en paliers/jalons dans [`ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md) (`§2`).
> **Lien Fichier Maître :** Rattaché à [`Reflexion_Generalisation_Agendas_Universels.md`](./Reflexion_Generalisation_Agendas_Universels.md) (`§4.1.12`).

---

## Table des matières

- **1. Origine & Question Fondatrice du Développeur** — *Portée : contexte d'arbitrage après le 1er module « États personnalisés » et décision stratégique vers la Mère Déclarative*
- **2. Constat Factuel & Diagnostic de l'Existant (`v1.8.0.8`)** — *Portée : volumétrie réelle mesurée (`99 081` l. TS, `2 602` l. HTML, `275/275` tests), saturation de l'UI impérative vs capital algorithmique des couches basses*
- **3. Analyse Comparative des Voies (`Voie A` vs `Voie B adoptée`)** — *Portée : comparaison maintenabilité, rapidité/risque et factorisation utilisateur*
- **4. Protocole Officiel de Bascule `v1 ➔ Remix` en 4 Étapes** — *`[Transversal]` Portée : séquence officielle (`Étape 0` à `Étape 3`), gel `v1.8.0.8`, report du `Lot Précurseur`, archivage `/reference_historique_v1/`, protocole préalable d'adaptation des règles (`1b`) et renvoi vers les paliers `3A–3C`*
  - 4.1. Étape 0 : Sanctuarisation & Figeage du Référentiel d'Or (`v1.8.0.8`)
  - 4.2. Étape 1 : Remix AI Studio, Archivage Historique & Protocole d'Adaptation des Règles (`1b`)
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

### 4.1. Étape 0 : Sanctuarisation & Figeage du Référentiel d'Or (`v1.8.0.8`)
- Le correctif `Option B & Zéro Trace` sur les États personnalisés et la synchro CSV locale étant achevé (`/REPRISE_TRAVAIL.md` `INACTIF`, `275/275` tests validés), la `v1.8.0.8` est prête à être **officiellement gelée et sanctuarisée** comme **Référentiel d'Or** (le `Jalon S.4` est gelé pour toute retouche cosmétique et réservé aux seuls éventuels bogues bloquants).
- **Report acté du Lot Précurseur (`Annuaire Email + Passerelle .ics`) :** afin de conserver une base historique saine avant bascule, le Lot Précurseur est **reporté pour être intégré directement dans le Palier `3B`** de la nouvelle implantation, en réutilisant intégralement sa spécification verrouillée ([`ANNEXE_1 §7`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md) ; [`ANNEXE_2 §9`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)).

### 4.2. Étape 1 : Remix AI Studio, Archivage Historique & Protocole d'Adaptation des Règles (`1b`)
1. **Remix AI Studio & Identité cible :** duplication en 1 clic vers un dépôt neuf autonome (le dépôt `v1.8.0.8` demeurant intact en sauvegarde) et renommage applicatif en **« Cami le Carmalin »** (`metadata.json` adapté au nouveau dépôt, manifeste PWA, titre HTML).
2. **Archivage du Référentiel d'Or :** déplacement de l'ancien `src/` et de l'ancien `index.html` dans `/reference_historique_v1/` (exclu du build Vite/PWA, mais conservé comme source de référence immédiate pour l'extraction des algorithmes).
3. **Étape 1b — Protocole préalable d'adaptation des règles (soumis à validation développeur) :** conformément à [`/REGLES_PROJET.md §2.0`](../REGLES_PROJET.md), avant toute écriture de code neuf, les propositions d'ajustement de `/REGLES_PROJET.md` (nouveaux plafonds 150–600 l., nouvelle arborescence DAG, invariants PWA/SAF/Zéro Trace), de [`REGLES_EVOLUTIONS.md`](./REGLES_EVOLUTIONS.md) (cycle Mère ➔ Templates ➔ Briques) et de [`REGLES_UI.md`](./REGLES_UI.md) sont soumises à **l'accord explicite du développeur**. L'intégralité du corpus `/regles-evolutions/` est conservée active dans le nouveau dépôt.

### 4.3. Étape 2 : Définition Prioritaire du Look & Feel & Verrouillage de `REGLES_UI.md`
Avant de coder l'Application Mère Déclarative, l'identité visuelle, l'ergonomie tactile et les gabarits d'interface sont consolidés à partir des acquis de la `v1.8.0.8` (catalogue des 72+1 icônes Clay 3D, Thème « Léger », contrastes WCAG AA, poignées invisibles, zéro `scale()`, croix `×`, `VisualSignature`) et des inspirations ergonomiques de référence consignés dans [`REGLES_UI.md`](./REGLES_UI.md) (`§1`–`§5`).
- **Porte de sortie formelle :** **verrouillage officiel de [`REGLES_UI.md`](./REGLES_UI.md)** par le développeur avant le démarrage de l'Étape 3.

### 4.4. Étape 3 : Lancement de la (Ré)implantation Incrémentale (`Paliers 3A, 3B, 3C`)
La construction démarre sur une coquille vierge (`index.html < 150 l.`) selon les contrats de [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) (`§1`, `§2`, `§6`) et la progression en **3 paliers testables (`3A ➔ 3B ➔ 3C`)** articulée avec les jalons `E.1`–`E.6` dans [`ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md §2`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md) :
- **Palier `3A` :** Socle technique (`SQLite-Wasm + OPFS` sans `COOP/COEP`, `DeltaSync`, OAuth2/SAF, coffre, `shared_catalogs`), Application Mère Déclarative & Écran d'Accueil premier lancement ;
- **Palier `3B` :** Parité fonctionnelle v1 (**Template `#1 Carnet d'échéances`**, Socle Commun complet, `carnet1LegacyMigrator.ts`, **Brique E `États personnalisés`** et **Lot Précurseur reporté `Annuaire Email + .ics`**) ;
- **Palier `3C` :** Montée en gamme modulaire (**Briques `A`–`J`**, **Templates `#2–#56`** selon les 4 vagues et **Lot `E.2.2`**).

---

## 5. Inventaire Chirurgical d'Extraction depuis `/reference_historique_v1/` vs Conceptions Neuves

| Nature | Composants concernés | Origine / Traitement cible |
| :--- | :--- | :--- |
| **Algorithmes transplantés** *(éprouvés en `v1.8.0.8`)* | Moteur hiérarchique de récurrences (`recurrenceMath.ts`, `recurrenceEngine.ts`) · Primitives FSA / Android SAF (`readSafCompatibleBytes`, `openSafCompatibleWritable`, repli Base64, `writable_file_v1`) · Fusion 3-voies & résolution de conflits · Connecteurs OAuth2 Google Drive / OneDrive & coffre `PBKDF2 / AES-GCM` (`CredentialVault`) · Catalogue des 72+1 icônes Clay 3D & générateur HTML autonome (`docs/*.html`, impressions A4) · Moteur ZIP (`DeflateRaw`) & adaptateurs `.xlsx` / CSV. | Extraction chirurgicale et adaptation aux contrats de [`ANNEXE_2`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) sans réécriture spéculative, accompagnée de leurs suites de tests de non-régression. |
| **Conceptions neuves** *(prompts dédiés)* | Application Mère Déclarative, coquille `< 150` l., `UniversalRenderer` et Écran d'Accueil · Socle `SQLite-Wasm + OPFS` (`opfs-sahpool`) & `DeltaSync` · Générateur de vignettes légères côté client (`Canvas`) & gouverneur d'énergie · Module `.ics` RFC 5545 (`ANNEXE_1 §7` / `ANNEXE_2 §9`, intégré au `Palier 3B`) · Moteur financier exact aux centimes (`financialEngine.ts`), scan caméra hors-ligne et module isolé `carnet1LegacyMigrator.ts`. | Conception neuve en sous-modules courts (`150` à `400–600` l.) conformes au DAG et aux garde-fous de parité « Zéro Trace » (`ANNEXE_2 §1 & §6.1`). |

---

## 6. Statut Vivant du Document & Prochain Point d'Action

1. **Statut :** document stratégique **en cours d'approfondissement** (non verrouillé tant que le développeur ne le déclare pas formellement verrouillé).
2. **Prochain point d'action :** lorsque vous le déciderez, acter officiellement le **figeage de la `v1.8.0.8` (`Étape 0`)** puis lancer l'**`Étape 1`** (Remix AI Studio, archivage `/reference_historique_v1/` et validation des adaptations de règles `1b`), avant de verrouiller [`REGLES_UI.md`](./REGLES_UI.md) (`Étape 2`) puis de démarrer les `Paliers 3A ➔ 3B ➔ 3C` (`Étape 3`).
