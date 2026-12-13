# Étude Stratégique, Fonctionnelle & Architecturale — « Cami le Carmalin » (56 Carnets Universels Multi-Usages)

> **RAPPEL AU LECTEUR & CARTOGRAPHIE DU DOSSIER D'ÉVOLUTION (`/regles-evolutions/`) :**
> Ce document constitue le **Fichier Maître Cockpit** du projet d'évolution. Il offre la vision synthétique de l'état d'avancement, résume la stratégie globale et gère la grille d'arbitrage vivante.
> Pour le détail technique, fonctionnel ou opérationnel, se référer aux 3 annexes spécialisées du dossier :
> - **[`ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md)** : 56 archétypes de Carnets à parité (28 Particuliers + 28 Petites entreprises, à approfondir 1 par 1), 7 regroupements transversaux, 4 régimes temporels et 9 vues.
> - **[`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)** : Application Mère & Modules Satellites, base locale `SQLite-Wasm + OPFS`, synchronisation `DeltaSync`, PWA hors-ligne & `.apk` Android, gouverneur d'énergie et cadre standard des briques.
> - **[`ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md)** : Jalons d'assainissement préalable et finitions développeur (`S.1`–`S.4`), feuille de route des jalons d'évolution (`E.1`–`E.6`) et calibrage strict des lots et étapes.
> - **[`Resume_Sequentiel_Evolution_Agendas.md`](./Resume_Sequentiel_Evolution_Agendas.md)** : Synthèse séquentielle et exhaustive des actions prévues et des éléments manquants (en gras) phase par phase.
> - **[`Inventaire_Elements_Codes_En_Dur_Et_Parametrage.md`](./Inventaire_Elements_Codes_En_Dur_Et_Parametrage.md)** : Inventaire des 26 paramètres codés en dur ou locaux à migrer dans la table unifiée `AppState.parametres`.
> - **[`REGLES_UI.md`](./REGLES_UI.md)** : Recueil d'ergonomie, thèmes (dont Léger), modales, poignées invisibles et contrastes WCAG AA (sans plafond de lignes).
> - **[`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md)** : Règles normatives de conception et de développement propres à « Cami le Carmalin » (architecture code Option B, données Option 2, contrats briques/templates, hors-ligne/SAF, tests).
> - **[`REGLES_EVOLUTIONS.md`](./REGLES_EVOLUTIONS.md)** : Méthodologie universelle du Pipeline en 10 phases, obligations de lecture/relecture anti-oubli, Juste Verbalisation et règles d'arbitrage `[< 300 l.]`.
> - **Plannings d'exécution Free Tier (`*-Planning_Execution_Prompts_FreeTier.md`) :** générés dynamiquement lors de chaque passe de prompts (`REGLES_PROJET.md §1.2`) ; les deux anciens plannings `v1` ont été retirés avant bascule.
> - **[`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)** : Source unique de vérité pour le protocole de bascule `v1 ➔ Remix` en 4 étapes (`Étape 0 🔒 VERROUILLÉE`, `Plan Étape 1 Phases 1A–1D` validé le `13/12/2026`), le diagnostic `v1.8.0.8` et l'inventaire d'extraction depuis `/reference_historique_v1/`.
> **Plafond de lecture rapide :** seule la tête de ce fichier (`Table des matières` + `§1 Bloc Exécutif < 90 l.`) reste synthétique (`< 120 l.`) ; les sections `§2` à `§4` ainsi que `REGLES_UI.md` et les annexes croissent librement sans plafond global (`REGLES_EVOLUTIONS.md §1.3`).

---

## Table des matières

- **1. Bloc Exécutif de Reprise Rapide (Niveau 1 — Lecture Économique)** — *`[Transversal]` Portée : état courant du Pipeline, synthèse des 19 arbitrages validés et prochaine mise en œuvre en 4 étapes*
- **2. Résumé Exécutif de la Situation & Synthèse Stratégique** — *Portée : vision globale « Cami le Carmalin », 6 axes d'évolution, cas concrets clés, Pipeline et répartition des documents*
  - 2.1. Évolution générale vers « Cami le Carmalin » (Carnets universels hors-ligne)
  - 2.2. Les 6 grands axes d'évolution prévus (Métier, Ergonomie, App Mère, SQLite-Wasm, DeltaSync, PWA/.apk)
  - 2.3. Exemples et cas concrets clés (Voilier, Amis, Prêts, Maillage inter-Carnets, Scan caméra)
  - 2.4. Pipeline officiel d'action en 10 phases
  - 2.5. Feuille de route des jalons d'assainissement, Paliers `3A–3C` et jalons `E.1`–`E.7`
  - 2.6. Typologie et répartition entre Fichier Maître, Stratégie de bascule et Annexes
  - 2.7. Plan détaillé du dossier d'évolution
- **3. Protocole d'Intégration des Demandes Additionnelles** — *`[Transversal]` Portée : audit critique préalable, détection de redondances et intégration synthétique après accord*
- **4. Grille d'Arbitrage Vivante** — *Portée : historique figé des décisions du développeur (`4.1`), questions ouvertes de l'IA (`4.2`) et renvoi vers l'inventaire séquentiel (`4.3`)*
  - 4.1. Questions du développeur et arbitrages actés *(4.1.1 Phase 1 préalable · 4.1.2 App Mère + Satellites · 4.1.3 SQLite-Wasm + DeltaSync · 4.1.4 Thème Léger & REGLES_UI · 4.1.5 Zéro bouton grisé · 4.1.6 Archives 1M+ & Synchro Drive · 4.1.7 APK Android hors-ligne · 4.1.8 Ouverture TPE/Artisans 56 Carnets · 4.1.9 Remplacement PDF par HTML autonome · 4.1.10 Annuaire Email & Passerelle `.ics` · 4.1.11 Identité « Cami le Carmalin » & vocable « Carnet » · 4.1.12 Arbitrage vers la Mère Déclarative from scratch · 4.1.13 Magasin Canonique Indépendant du Code — Option 2 · 4.1.14 Micro-Noyau Strict & 6 Compartiments — Option B · 4.1.15 5 Invariants Fondateurs v2 · 4.1.16 Socle UI TS DOM pur, CSS natif, micro-cache anti-flash & bascule Phase 1C · 4.1.17 Création Libre Mode Simple / Mode Expert, Multi-Médias audio, Capteurs & 6 Prises Jour 1)*
  - 4.2. Questions de l'IA en suspens *(régies par le protocole de traitement en 7 temps)*
  - 4.3. Liste résumée des choses faites et restantes à faire *(renvoi vers le Résumé Séquentiel)*

---

## 1. Bloc Exécutif de Reprise Rapide (Niveau 1 — Lecture Économique < 90 lignes)

- **État courant du Pipeline :** `Protocole de bascule v1 ➔ Remix (Strategie_Reimplantation_FromScratch_Mere_Declarative.md)` · `Étape 0 (Gel v1.8.0.8) : 🔒 VERROUILLÉE (13/12/2026)` · `Plan Étape 1 (1A–1D, v2.0.0.0) : ✅ Validé` · `Phase 2 : 🔒 VERROUILLÉE`.
- **Arbitrages déjà validés (`🔒` — 19 décisions structurantes) :**
  1. **Phase 1 préalable (« Socle sain ») :** audit & correction des bogues (`S.1`–`S.2`), élagage des options grisées et factorisation `<symbol>` (`S.3`, retrait `jsPDF` en `v1.8.0.8`), puis figeage de la `v1.8.0.8` comme Référentiel d'Or (module `États` `11/11 ✅` et correctif `Option B / Zéro Trace` achevés, `275/275` tests).
  2. **PWA 100 % hors-ligne (`sw.js`) + `.apk` Android autonome (`Capacitor` + `hasFragileUserData="true"`)** avec double chaîne de compilation (GitHub Actions & `npm run build:apk`). Abandon définitif du monolithe `.html` unique de l'application entière (`✅ fait en v1.8.0.6`), tout en adoptant le **HTML 100 % autonome hors-ligne** pour la documentation (`docs/mode-d-emploi.html` précaché + nouvel onglet, futures notices) et les exports (`✅ v1.8.0.8`, suppression `jsPDF` et des 2 entrées PDF cassées, voir `§4.1.9`).
  3. **Stockage & Légèreté mobile :** architecture **Micro-Noyau Strict (< 15 %) + Modules/Vues (`import()`) + 2 Workers mutualisés**, base locale **`SQLite-Wasm + OPFS`** (`opfs-sahpool` sans `COOP/COEP`, archives à vie `1M+` d'éléments pour `~15–25 Mo` RAM) et moteur unique **`DeltaSync` (`sync_journal`)** bi-transport (*Drives virtuels/SAF `Snapshots + Deltas` par appareil* **ou** serveur optionnel `PHP/MySQL`).
  4. **Invariants métier validés :** **7 Statuts système verrouillés** (`Activé` ex-`Active`, `Nouveau`, `En attente`, `Bloqué` ex-`Blocage`, `Reporté`, `Terminé`, `Supprimé`, hors modules ; récurrences conservant le statut présent avant cochage sans repli) ; tables partagées & Annuaire (`shared_catalogs`) ; **Thème « Léger »** et poignées invisibles (`REGLES_UI.md`) ; Livre des comptes (4 axes, Patrimoine 4 poches, Double Prévisionnel) ; Comptes entre amis (apports en nature, parts fixes, solidarité).
  5. **Ordonnancement des Jalons E.1 à E.6 :** séquence logique validée (`E.1` Socle ➔ `E.2` Ergonomie ➔ `E.3` Temps/SQLite ➔ `E.4` Collections ➔ `E.5` Vues ➔ `E.6` Comptes/Amis/.apk).
  6. **Biens mixtes (Voilier / Locatif) :** calcul automatisé du rendement locatif net ($\text{Recettes} - \text{Charges}$) et indicateur de taux de couverture des charges annuelles (Annexe 1 §4.1).
  7. **Dettes entre amis avec intérêts :** calcul journalier exact au centime près ($C \times t \times \frac{j}{365}$), amortissement à mensualités fixes ou *in fine*, supplément forfaitaire, multi-prêteurs, recalcul immédiat sur remboursement anticipé et rappel doux d'échéance (Annexe 1 §4.3).
  8. **Apports en nature entre amis :** crédit direct, barèmes unitaires paramétrables (km, nuitée, matériel), abattement de quote-part et fiches modèles mémorisées dans l'Annuaire (Annexe 1 §4.3).
  9. **Simplicité universelle (« Monsieur et Madame tout le monde » + Petites entreprises / Artisans / Indépendants) :** ouverture autorisée aux TPE, artisans, indépendants et associations en complément des particuliers, tout en conservant une prise en main immédiate et zéro jargon ERP/technocratique [`REGLES_EVOLUTIONS.md §1.5`, révision actée en `§4.1.8`].
  10. **1er Module indépendant « États personnalisés » & « Sélection de modules » :** séparation stricte entre **Statuts** (7 système permanents hors modules) et **États** (libres utilisateur, avancement ou matériel, zéro verrouillage, badge affiché juste à gauche du badge de statut, modèles + modèle `Vierge`, double confirmation sur changement de modèle ou purge). Les propriétés financières (*solde restant dû*, *gratuité totale*) restent rattachées à leurs archétypes de Carnets [Annexe 1 §1 & §3.6 ; Annexe 2 §6].
  11. **Comptabilité, Patrimoine & Paramétrage :** **Poste unique comptable** (balances exactes) + **Étiquettes/Biens héritées** sans double comptage (`Annexe 1 §4.1`) ; **quote-part `%`**, **suivi unitaire `Quantité × Valeur`** et **simulateur pluriannuel 1–10 ans non destructif** (`Annexe 1 §4.2`) ; **découplage progressif des 26 paramètres** vers `spaces` (paramètres du Carnet & `app_global_preferences`) avec rétrocompatibilité 100 % descendante.
  12. **Lot Précurseur — Annuaire Email (en dur) & Passerelle universelle `.ics` (reporté au Palier 3B de la Mère Déclarative) :** aucune API supplémentaire ; champ `email` dans l'Annuaire ; icône dédiée `73B`, description/notes décochées par défaut, destinataires + listes enregistrées, sorties Télécharger + Partager `.ics` [`Annexe 1 §7` ; `Annexe 2 §9`].
  13. **Identité cible « Cami le Carmalin », Vocabulaire « Carnet » & 7 Regroupements (`56` modèles `28+28`) :** le logiciel devient **« Cami le Carmalin »** (*« Le Carnet Malin à votre Image — L'ami de vos journées, projets et activités »*) ; chaque modèle s'appelle un **Carnet** (vues temporelles nommées *Calendriers*, et *Agenda* non réservé), sans modifier les clés internes historiques (`§4.1.11`), et structuré en **7 regroupements** (catalogue `Annexe 1 §1`, bassins & vagues `§3.9–§3.10` ; 10 briques `Annexe 2 §6.4`) à approfondir 1 par 1.
  14. **Arbitrage stratégique de bascule `v1 ➔ Remix` (`12/12/2026`, `Voie B`) :** arrêt des évolutions sur l'ancien code impératif pour conduire une (ré)implantation propre from scratch autour de la Mère Déclarative, selon le protocole en 4 étapes (`Étape 0` à `Étape 3` / `Paliers 3A–3C`) consigné en source unique dans [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md).
  15. **Architecture des données — Magasin Canonique Indépendant du Code (`13/12/2026`, `Option 2`, `§4.1.13`) :** indépendance totale données ↔ code autour de **5 structures fixes** (`records`, `links`, `spaces`, `derived_indexes` locaux jetables, `sync_journal + media_blobs`) répliquées sur l'appareil dans `SQLite-Wasm + OPFS` ; les Carnets/Briques opèrent en projections déclaratives avec isolation `owner_carnet_id`, cloisonnement `facets.<brique_id>` (« Zéro Trace ») et chiffrement ciblé `vault_scope` [`Annexe 2 §2 & §6`].
  16. **Architecture du code — Micro-Noyau Strict & 6 Compartiments Étanches (`13/12/2026`, `Option B`, `§4.1.14`) :** `src/contracts/` (0 octet runtime), `src/kernel/` (< 15 %, aveugle aux Briques/Templates), `DataWorker` (pagination 30–80 lignes) + `ComputeWorker` paresseux (0 Mo au repos), Vues/Briques en `import()` avec **zéro import croisé** (verrouillé par `architectureGuard.test.ts`), et **56 Templates en manifestes JSON purs** [`Annexe 2 §1`].
  17. **5 Invariants Fondateurs Jour 1 (`13/12/2026`, `§4.1.15`) :** identifiants **`UUIDv7`** + horloges **`HLC`** + tombstones + fusion champ par champ (`DeltaSync`) ; **`Undo/Redo`** transactionnel natif (30 actions, `CommandBus` + toast *Annuler*) ; couche unique **`src/theme/` (Design Tokens) + `src/ui-kit/` (6 primitives)** ; tolérance inter-versions **« Unknown-Field Pass-Through »** + `PRAGMA quick_check`/sauvegarde OPFS pré-migration ; et micro-dictionnaire **`src/i18n/fr.json`** sans UI de langue factice [`Annexe 2 §1–§3` ; `REGLES_UI.md §2.4 & §3.4`].
  18. **Socle UI/CSS sans framework, micro-cache anti-flash & bascule Phase `1C` (`13/12/2026`, `§4.1.16`) :** rendu v2 en **TypeScript pur + DOM natif (`0` framework)** et **CSS natif pur (`src/theme/*.css`, zéro Tailwind)** avec garde-fou anti-couleurs en dur ; micro-cache visuel anti-flash toléré dans `localStorage` (`<= 3` clés jetables resynchronisées depuis `spaces`) ; `/REGLES_PROJET.md` préservé intact sur `v1.8.0.8` puis basculé en **Phase `1C`** [`Annexe 2 §1–§2` ; `REGLES_UI.md §2.4` ; `Strategie §4.2`].
  19. **Création Libre Mode Simple / Mode Expert (`E.7`), Multi-Médias (Audio), Capteurs & 6 Prises Jour 1 (`13/12/2026`, `§4.1.17`) :** création guidée en **Mode Simple (`Palier 3C`)** (Carnet perso, `UserBlueprint`, 12 champs utiles dont audio/vidéo/docs et capteurs avec repli manuel) ; création avancée, Modules déclaratifs (`UserModuleDefinition`) et moteur de formules AST sans `eval()` réservés au **Mode Expert (`Jalon E.7`)** ; **6 prises architecturales posées dès `Palier 3A`** (`field_id` UUIDv7, `FieldRegistry`, `spaces.kind` + `facets.custom`/`u_<id>`, `derived_field_values`, `media_blobs` multi-médias, `SensorAdapterContract` bi-couche PWA/Capacitor) [`Annexe 1 §8` ; `Annexe 2 §10` ; `REGLES_CONCEPTION_DEV.md §4.4`].
- **Prochaine étape opérationnelle :** Étape 0 **`🔒 VERROUILLÉE`**, plan détaillé de l'**Étape 1** (`Phases 1A–1D`, `v2.0.0.0`, `"name": "Cami le Carmalin"`) consigné dans `Strategie §4.2` et **Phase `1A` étape 1 (`Push final v1.8.0.8`) `✅ FAIT` (`13/12/2026`)** ; suite attendue : dernier Push de consolidation documentaire puis étapes 2–7 de la **Phase `1A`** par le développeur (nouveau dépôt GitHub vide + Remix AI Studio) puis lancement de la **Phase `1B`** (`Flash`).

---

## 2. Résumé Exécutif de la Situation & Synthèse Stratégique

### 2.1. Résumé bref de l'évolution générale prévue
Transformation de l'application historique (*Mes Agendas Autonomes*) vers **Cami le Carmalin** — une plateforme complète de **Carnets Universels Multi-Usages 100 % autonomes hors-ligne** (rendez-vous précis, bibliothèques/inventaires, idées, projets, finances personnelles, vacances partagées, suivi TPE/artisans), avec fusions virtuelles dynamiques et coloration distinctive par Carnet.

### 2.2. Résumé succinct des 6 grands axes d'évolution prévus
1. **Axe A (Métier & Temps) :** 56 archétypes de Carnets à parité stricte (28 Grand public + 28 Petites entreprises / Artisans / Indépendants, structurés selon **7 regroupements** — public 2 onglets, 10 briques architecturales, pivot + 6 bassins de ponts, 6 gabarits d'écran, confidentialité/valeur probante, capteurs/terrain, 4 vagues de priorité — à approfondir 1 par 1) et 4 régimes temporels transversaux. *[Détail : Annexe 1 §1–§3 & Annexe 2 §6.4]*
2. **Axe B (Ergonomie & Design) :** écrans aérés, divulgation progressive, thème tempéré « Léger », poignées de déplacement invisibles, modales standardisées avec croix `×`, contrastes WCAG AA. *[Détail : `REGLES_UI.md`]*
3. **Axe C (Architecture logicielle) :** découpage en « Micro-Noyau Strict (< 15 %) + 6 compartiments étanches (`src/contracts/` 0 octet runtime, `DataWorker` + `ComputeWorker` paresseux, Vues/Briques en `import()` sans import croisé, 56 Templates en JSON purs) » verrouillé par `architectureGuard.test.ts`. *[Détail : Annexe 2 §1]*
4. **Axe D (Stockage Local-First) :** base relationnelle locale `SQLite-Wasm + OPFS` via `opfs-sahpool` sans `COOP/COEP` (compatible sous-dossier GitHub Pages), capable de conserver 1 000 000 d'éléments pour 15–25 Mo de RAM. *[Détail : Annexe 2 §2]*
5. **Axe E (Synchronisation unifiée) :** moteur différentiel `DeltaSync` (`sync_journal`) bi-transport : sans serveur sur Drives virtuels/SAF (Snapshots + Deltas par appareil) OU serveur externe optionnel `PHP/MySQL`. *[Détail : Annexe 2 §3]*
6. **Axe F (Double distribution autonome hors-ligne) :** Progressive Web App installable (`sw.js`) servie en chemins relatifs `./` + encapsulation Android `.apk` autonome (`Capacitor` avec `hasFragileUserData="true"`). *[Détail : Annexe 2 §4]*

### 2.3. Résumé des exemples et cas concrets à mettre en place
- **Exemple 1 (Le cas du Voilier) :** modèle des 4 facettes analytiques séparant nature économique, bien rattaché et domaines de vie hérités sans double comptage. *[Annexe 1 §4.1]*
- **Exemple 2 (Comptes vacances entre amis) :** calcul des soldes, dettes à postériori avec intérêts simples/forfaitaires, avances et valorisation des apports matériels en nature. *[Annexe 1 §4.3]*
- **Exemple 3 (Prêts & Emprunts de livres/objets) :** liaison native avec l'Annuaire des personnes et rappel automatique d'échéance de retour sur les vues calendriers. *[Annexe 1 §3.1]*
- **Exemple 4 (Maillage inter-Carnets & détection horaire) :** liens croisés cliquables entre fiches et alerte douce non bloquante en cas de chevauchement horaire. *[Annexe 1 §3.2–§3.3]*
- **Exemple 5 (Scan de codes-barres caméra) :** reconnaissance ISBN / EAN 100 % hors-ligne sans dépendance réseau. *[Annexe 1 §3.5]*

### 2.4. Résumé des phases et du plan d'action prévu (Pipeline officiel en 10 phases)
Application stricte du Pipeline officiel régi par [`/regles-evolutions/REGLES_EVOLUTIONS.md`](./REGLES_EVOLUTIONS.md) : Phase 1 (Socle sain / audit & élagage) ➔ Phase 2 (Cadrage) ➔ Phase 3 (Spécifications fonctionnelles) ➔ Phase 4 (Spécifications techniques) ➔ Phase 5 (Feuille de route) ➔ Phase 6 (Découpage en lots) ➔ Phase 7 (Ressources) ➔ Phase 8 (Prompts) ➔ Phase 9 (Implémentation) ➔ Phase 10 (Validation & Verrouillage).

### 2.5. Feuille de route des jalons d'assainissement, Paliers `3A–3C` et jalons `E.1`–`E.7`
Ordonnancement logique formalisé dans l'Annexe 3 (`§1`–`§2`) et piloté pour la bascule `v1 ➔ Remix` par `Strategie_Reimplantation_FromScratch_Mere_Declarative.md` :
- **Jalons d'assainissement & finitions (Phase 1 sur v1) :** `S.1` (Domaine pur), `S.2` (Stockage & Robustesse Virtual SAF), `S.3` (Élagage des options grisées, `<symbol>` en `v1.8.0.6`, suppression `jsPDF` en `v1.8.0.8`) et `S.4` (Volet Développeur — gelé pour les retouches cosmétiques suite au passage vers le Remix, réservé aux éventuels bogues bloquants).
- **Paliers d'implantation & jalons d'évolution (Phase 5) :** progression par **Paliers `3A` (Socle/SQLite/Mère + 6 prises extensibles Jour 1) ➔ `3B` (Parité v1, Template `#1`, migration v1, Brique E `États` & `Lot Précurseur` `.ics`/Email reporté) ➔ `3C` (Briques `A`–`J`, `Templates #2–#56` en 4 vagues, Création Libre Mode Simple & `Lot E.2.2`) ➔ Extension `Jalon E.7` (Mode Expert & Studio Créatif)**, couvrant les jalons séquentiels `E.1` à `E.7`.

### 2.6. Typologie et répartition entre Fichier Maître, Stratégie de bascule et Annexes
- **Fichier Maître :** synthèse d'avancement (`§1`), vision macroscopique (`§2`), protocole d'audit (`§3`) et grille d'arbitrage vivante (`§4`).
- **Stratégie de bascule (`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`) :** constat `v1.8.0.8`, comparatif Voie A/B, protocole en 4 étapes `v1 ➔ Remix` et inventaire chirurgical d'extraction depuis `/reference_historique_v1/`.
- **Annexes spécialisées & UI :** ergonomie (`REGLES_UI.md`), spécifications fonctionnelles & 56 archétypes (`Annexe 1`), architecture technique, Magasin Canonique Indépendant & contrats des briques/templates (`Annexe 2`), paliers `3A–3C`, jalons `E.1–E.6` et calibrage des lots (`Annexe 3`).

### 2.7. Plan détaillé du fichier principal et de ses 3 annexes
Cartographie des sections consultable dans la table des matières en tête du présent fichier et de chaque annexe.

---

## 3. Protocole d'Intégration des Demandes Additionnelles

Conformément à [`/REGLES_PROJET.md §2.1`](../REGLES_PROJET.md), toute nouvelle demande ou suggestion formulée par le développeur fait l'objet d'un **audit critique préalable** :
1. Détection des redondances avec l'existant, des incohérences logiques et des omissions (cas limites, hors-ligne, mobile).
2. Soumission immédiate d'une alerte constructive avec 1 à 3 options concrètes.
3. Suspension de toute écriture définitive tant que l'accord explicite du développeur n'a pas été formulé.
4. Intégration synthétique directement dans la section ou l'annexe compétente (sans transcription brute des prompts pour préserver la concision).

---

## 4. Grille d'Arbitrage Vivante

### 4.1. Questions du développeur
*(Questions posées par le développeur, archivées avec leurs réponses d'ingénierie validées)*

#### 4.1.1 Repérage et correction préalable des bogues existants
- **Question développeur :** Priorité absolue à la résolution des bogues existants avant d'entamer de nouvelles évolutions.
- **Réponse actée :** Constitue l'intégralité de la Phase 1 (« Socle sain »), exécutée via les 3 jalons d'assainissement `S.1` (Domaine), `S.2` (Stockage) et `S.3` (Élagage), avec pose de tests automatisés de non-régression. *[Annexe 3 §1]*

#### 4.1.2 Allègement pour smartphones & architecture « App Mère + Satellites »
- **Question développeur :** Risque de surcharge sur smartphones et petits appareils, faisabilité d'une App Mère appelant des modules satellites.
- **Réponse actée :** Architecture validée « App Mère ultra-légère (< 20 %) + Modules Satellites chargés via `import()` ». Complétée par 7 mécanismes d'économie (virtualisation DOM, mode éco `powerGovernor.ts`, miniatures OPFS, `Web Worker`). *[Annexe 2 §1 & §5]*

#### 4.1.3 Choix technologique : PHP/MySQL vs JS/JSON vs Mix relationnel unifié
- **Question développeur :** Opportunité d'un développement PHP/MySQL ou maintien de JavaScript/JSON pour concilier fluidité et travail hors-ligne continu.
- **Réponse actée :** Solution unifiée retenue : **`SQLite-Wasm + OPFS` en local** (0 ms de latence, continuité totale hors réseau) + **moteur différentiel `DeltaSync`** bi-transport (sans serveur sur Drives virtuels OU serveur optionnel PHP/MySQL). *[Annexe 2 §2–§3]*

#### 4.1.4 Ergonomie aérée, Thème « Léger » et refonte impressions/exports
- **Question développeur :** Écrans aérés, création du thème intermédiaire « Léger », inspiration de références réputées et gabarits A4.
- **Réponse actée :** Thème officiel « Léger » accompli (`v1.8.0.8`). Recueil canonique d'ergonomie [`/regles-evolutions/REGLES_UI.md`](./REGLES_UI.md) activé (poignées de déplacement invisibles, modales standardisées, WCAG AA) et gabarits d'impression A4 épurés. *[Annexe 1 §5 & `REGLES_UI.md`]*

#### 4.1.5 Sobriété, purge du code mort et sort des options grisées
- **Question développeur :** Rester simple, léger et efficace, éliminer l'inutile et statuer sur les parties grisées des menus.
- **Réponse actée :** Règle stricte « Zéro bouton grisé pour développement ultérieur ». Proposition de purge des 6 options factices et préservation en coulisses du socle Serveur PHP et du verrouillage PIN du coffre-fort. *[Annexe 3 §1 — Jalon S.3]*

#### 4.1.6 Archives à vie sur smartphone et synchronisation sans serveur sur Drives virtuels
- **Question développeur :** Volume maximal de données sur smartphone et maintien de la synchro multi-appareils sans serveur obligatoire.
- **Réponse actée :** Quota SQLite/OPFS jusqu'à 60 % de l'espace libre (capacité `1 000 000+` d'éléments à vie pour `~15–25 Mo` de RAM). Synchro sans serveur assurée via `Snapshots + Deltas par appareil` sur Google Drive / OneDrive / Android SAF. *[Annexe 2 §2–§3]*

#### 4.1.7 Encapsulation Android `.apk` autonome réinstallable hors réseau
- **Question développeur :** Protection contre la désinstallation accidentelle de la PWA et compilation autonome d'un `.apk` hors-ligne.
- **Réponse actée :** Solution validée : coquille native `Capacitor` avec `android:hasFragileUserData="true"`, sauvegardes visibles dans `Documents/`, clé `keystore.jks` partagée et double chaîne de compilation (workflow GitHub Actions en ligne + script local `npm run build:apk`). *[Annexe 2 §4]*

#### 4.1.8 Simplicité universelle : ouverture maîtrisée « Monsieur et Madame tout le monde » + Petites entreprises, artisans & indépendants
- **Question développeur :** Assurer que « Monsieur et Madame tout le monde » puissent tout utiliser aisément, puis élargir aux archétypes couvrant aussi les petites entreprises, artisans et indépendants *(révision de règle explicitement autorisée par le développeur)*.
- **Réponse actée :** Règle mise à jour dans `REGLES_EVOLUTIONS.md §1.5` : maintien impératif d'une simplicité immédiate sans jargon ERP ou comptable lourd, tout en autorisant une **parité stricte à 56 archétypes** dans `Annexe 1 §1` (`28` modèles du quotidien *Particuliers & Famille* + `28` modèles *Petites entreprises, Artisans & Indépendants*, organisés en 2 onglets).

#### 4.1.9 Remplacement intégral des PDF par du HTML 100 % autonome hors-ligne
- **Question développeur :** Remplacer les documentations et exports PDF par des fichiers HTML entièrement autonomes en un seul fichier, pré-téléchargés et mis à jour (uniquement si nécessaire) en même temps que l'application, ouverts dans un nouvel onglet, et supprimer les deux entrées obsolètes (`Cahier des charges`, `Captures d'écran`).
- **Réponse actée :** Évolution validée et réalisée en `v1.8.0.8` : suppression de `jsPDF`, de `src/userManualPdf.ts` et des 2 entrées PDF cassées ; génération incrémentale de `docs/mode-d-emploi.html` (88 Ko) et futur socle des notices d'archétypes en HTML 100 % autonome, précachés par `sw.js` lors des mises à jour de l'application et ouverts dans un nouvel onglet ; remplacement de l'export PDF par `Export HTML autonome (.html)` (impression/PDF natif navigateur conservé). *[Annexe 1 §3.8 & §5 ; Annexe 2 §1, §4.1 & §8]*

#### 4.1.10 Annuaire Email en dur & Passerelle universelle d'éléments vers agendas externes (`.ics`)
- **Question développeur :** Pouvoir transférer un élément ou une sélection d'éléments vers Google Calendar et autres agendas externes (standard `.ics`, zéro API supplémentaire), avec choix d'inclusion des descriptions/notes, envoi vers des destinataires (Annuaire doté d'adresses `email` en dur + plusieurs emails libres séparés par espace + listes enregistrées réutilisables/modifiables), en restant simple et fiable (`REGLES_EVOLUTIONS.md §1.5`) via un lot prioritaire découpé en prompts.
- **Réponse actée :** Spécification complète consignée en [`Annexe 1 §7`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md), [`Annexe 2 §9`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) et [`Annexe 3 §2`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md) : Lot A (`email` Annuaire dans `#modal-personnes`, brouillons et fiche A4) + Lot B (Passerelle `.ics` RFC 5545 sans `mailto:` ni SAF, icône dédiée `73B` dans `#selection-action-bar` et `#modal-element`, options notes/description décochées par défaut, presets destinataires dans `AppState.parametres`, actions strictes Télécharger `.ics` + Partager `.ics` si supporté), initialement séquencés dans [`/Invitations-agenda-ICS-Nouveaux_Prompts.md`](../Invitations-agenda-ICS-Nouveaux_Prompts.md) et **reportés au `Palier 3B`** de la Mère Déclarative.

#### 4.1.11 Identité officielle « Cami le Carmalin » & Terme générique « Carnet »
- **Question développeur :** Comme tous les modèles n'ont pas de date, remplacer le terme générique *« agenda »* par **« Carnet »**, et renommer l'application **« Cami le Carmalin »** *(ex-« Mes Agendas Autonomes »)*.
- **Réponse actée :** Identité validée pour le passage cible (`REGLES_EVOLUTIONS.md §1.5` & `REGLES_UI.md §1.1`, sans modifier les clés internes `agendaId` / `mes_agendas_*` ; sur le nouveau dépôt Remix, `"name"` passe à `"Cami le Carmalin"` dès la Phase `1B`) :
  - *Nom officiel / Nom court (icône & en-tête) :* **`Cami le Carmalin`** *(forme compacte : `Cami · Carmalin`)* ;
  - *Slogan :* **`Cami, le Carmalin — L'ami de vos journées, projets et activités`** ;
  - *Définition courte (accueil / bienvenue) :* **`Cami, le Carmalin — Le Carnet Malin à votre Image`** ;
  - *Présentation complète (« À propos » / store / documentation) :* *« Cami, c'est le premier Carmalin (Carnet Malin à votre Image) : un compagnon gratuit sur mesure, jamais perdu même sans son web, qui réunit 56 Carnets prêts à l'emploi et tout plein d'autres en libre création. Pour Monsieur et Madame tout le monde comme pour les petites entreprises — avec liens complets faciles à configurer entre tous vos repères, moments de vie, idées, porte-monnaie en tous genres, connaissances et amis. »*
  - *Ajustements de cohérence :* `#3 Idées, Notes & Pense-bête`, `#10 Entretien Maison & Véhicules`, `#43 Pointage & Forfaits d'Heures Prépayés` ; le Template `#1` devient le **« Carnet d'échéances »** (nom d'usine immuable, instances utilisateur renommables), les vues temporelles sont des « Calendriers » et « Agenda » n'est plus réservé par le système.

#### 4.1.12 Arbitrage stratégique vers la Mère Déclarative from scratch *(adopté le 12/12/2026)*
- **Question développeur :** Choisir la voie la plus simple à créer et maintenir, la plus rapide à développer, la plus factorisée et la plus facile/complète à paramétrer par l'utilisateur : continuer à fignoler puis faire évoluer l'application existante, ou analyser l'existant pour tout recréer autour d'une Application Mère, de templates archétypaux et de modules fonctionnels archétypaux.
- **Réponse actée :** **Voie B** *(ex-Option 3)* adoptée le `12/12/2026` — **Étape 0 `🔒 VERROUILLÉE` et Plan chronologique Étape 1 (`1A–1D`, `v2.0.0.0`) validés le `13/12/2026`** : arrêt des évolutions sur l'ancien code impératif pour conduire une (ré)implantation propre from scratch via un Remix AI Studio en sanctuarisant la `v1.8.0.8` dans `/reference_historique_v1/` (avec report du `Lot Précurseur` `.ics`/Email au `Palier 3B`). Le protocole officiel en 4 étapes (`Étape 0` à `Étape 3`) et l'inventaire d'extraction résident en source unique dans [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md), tandis que les contrats architecturaux et paliers `3A–3C` sont détaillés dans l'[`Annexe 2`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) et l'[`Annexe 3 §2`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md).

#### 4.1.13 Indépendance totale des données par rapport au code : Magasin Canonique Indépendant & Projections par Carnets *(Option 2, adoptée le 13/12/2026)*
- **Question développeur :** Ne vaudrait-il pas mieux revoir complètement l'architecture des données, pour une indépendance totale des données par rapport au code et pour une meilleure performance, tout en gardant la duplication des données sur l'appareil pour exécution et mode hors ligne ?
- **Réponse actée :** **Option 2 — Magasin Canonique Indépendant du Code + Projections par Carnets** validée le `13/12/2026` (sans remettre en cause la Phase 2 verrouillée, la Phase 4 étant ouverte). L'ancien découpage en tables SQLite créées par Carnet/Brique (`carnet_<id>_elements`, `brique_<id>_data`) est remplacé par **5 structures de stockage fixes et pérennes** (`records`, `links`, `spaces`, `derived_indexes` locaux jetables/reconstructibles, `sync_journal + media_blobs`) répliquées sur chaque appareil dans `SQLite-Wasm + OPFS` pour exécution instantanée (`< 5 ms`, mode avion 100 %). Les 56 Carnets et 10 Briques opèrent en projections déclaratives sans table propre ; les garanties « Zéro Trace » (`facets.<brique_id>`), la suppression propre d'un Carnet (`owner_carnet_id`), la sanctuarisation de l'Annuaire (`owner_carnet_id IS NULL` / `shared_catalogs`) et le chiffrement ciblé (`vault_scope`) restent intégralement assurés. *[`Annexe 2 §2, §3 & §6`]*

#### 4.1.14 Indépendance totale des parties du code : Micro-Noyau Strict, 6 Compartiments Étanches, 2 Workers & Templates JSON *(Option B, adoptée le 13/12/2026)*
- **Question développeur :** Ne vaudrait-il pas mieux revoir également complètement l'architecture du code de l'application, pour une indépendance totale de ses parties (socle mère, modules, templates, carnets, etc.) et pour une meilleure performance individuelle des parties et globale de toute l'application ?
- **Réponse actée :** **Option B — Micro-Noyau Strict + Contrats Zéro-Couplage + 2 Workers Mutualisés + Templates JSON purs** validée le `13/12/2026` (et transcrite immédiatement dans `REGLES_EVOLUTIONS.md §1.5 & §2.4` sur accord explicite). Le code s'organise en **6 compartiments étanches** au sein du dépôt Vite unique (`src/contracts/` 0 octet runtime, `src/kernel/` < 15 % aveugle aux Briques/Templates, `src/data-engine/` dans `DataWorker` paginant 30–80 lignes, `src/compute/` dans `ComputeWorker` paresseux à 0 Mo au repos, `src/renderer/` + `src/views/` en chunks dynamiques, `src/briques/` sans aucun import croisé + `src/templates/` en 56 manifestes JSON purs). L'étanchéité inter-compartiments est verrouillée mécaniquement par `architectureGuard.test.ts`. *[`Annexe 2 §1` ; `REGLES_EVOLUTIONS.md §1.5`]*

#### 4.1.15 Cinq invariants fondateurs Jour 1 (Sync sans conflit, Undo/Redo, Design Tokens, Tolérance de version & i18n léger) *(tous validés le 13/12/2026)*
- **Question développeur :** Identifier et définir dès maintenant toute autre amélioration architecturale importante devant être posée avant le démarrage du Remix.
- **Réponse actée :** **Les 5 invariants fondateurs proposés sont tous validés et inscrits dans `ANNEXE_2 §1–§3`, `REGLES_EVOLUTIONS.md §1.5 & §2.4` et `REGLES_UI.md §1.1, §2.4 & §3.4` :** (1) identifiants **`UUIDv7`** + **Horloges Logiques Hybrides (`HLC`)** + tombstones datés + **fusion champ par champ** dans `DeltaSync` ; (2) **`Undo / Redo` transactionnel universel** (30 actions de session dans le `CommandBus` + toast *Annuler* + `Ctrl+Z`/`Ctrl+Y`) ; (3) couche unique **`src/theme/` (Design Tokens CSS sémantiques) + `src/ui-kit/` (6 primitives UI partagées)** ; (4) **`schema_version` + règle « Unknown-Field Pass-Through »** (préservation des champs/facettes inconnus entre versions d'appareils) + contrôle silencieux **`PRAGMA quick_check`** et copie de sécurité OPFS avant migration ; (5) micro-dictionnaire **`src/i18n/fr.json`** (~30 lignes de helper `t()`, zéro dépendance, zéro bouton de langue factice tant que seul le français est actif).

#### 4.1.16 Socle UI sans framework (`TS DOM pur`), CSS natif pur (`zéro Tailwind`), micro-cache anti-flash & bascule `/REGLES_PROJET.md` en Phase `1C` *(arbitré le 13/12/2026)*
- **Question développeur :** Trancher les 4 points d'attention détectés lors de l'audit complet de la documentation en vue de la création de la nouvelle application.
- **Réponse actée :** **Option 1 retenue sur les 4 points et consignée dans `ANNEXE_2 §1–§2`, `REGLES_UI.md §2.4`, `REGLES_EVOLUTIONS.md §1.5 & §2.4` et `Strategie §4.2` :** (1) interface v2 en **TypeScript pur + DOM natif (`0` framework UI — ni React, ni Preact)** pour garantir `0 Ko` de runtime et le contrôle chirurgical « Zéro Trace » ; (2) styles en **CSS natif pur + Design Tokens (`src/theme/*.css`, zéro Tailwind)** avec contrôle `architectureGuard.test.ts` interdisant toute couleur codée en dur hors `src/theme/` ; (3) exception strictement bornée dans `localStorage` à **`<= 3` clés visuelles jetables anti-flash** (`theme`, teinte `Lot E.2.2`, densité) toujours resynchronisées depuis la source de vérité `spaces` (`app_global_preferences`) dès l'éveil de `DataWorker` (zéro donnée métier) ; (4) maintien intact de `/REGLES_PROJET.md` sur la `v1.8.0.8` figée, avec bascule complète vers les règles v2 et le nouveau `architectureGuard.test.ts` en **Phase `1C`** (et actualisation des références v1 en **Phase `1D`**).

#### 4.1.17 Création Libre de Carnets/Modèles & Champs Utiles (Mode Simple), Multi-Médias (Audio), Capteurs & Futur Mode « Expert » (`Jalon E.7`) *(validé le 13/12/2026)*
- **Question développeur :** Prévoir dès maintenant l'architecture permettant la création simple de nouveaux Carnets (et Modèles) et champs utiles (incluant tous les médias dont audio et l'acquisition depuis les capteurs disponibles des appareils, ex. nombre de pas sur une période) dans la version standard, ainsi que le futur Mode « Expert » (création plus avancée de Carnets, nouveaux Modules déclaratifs, calculs et manipulations de données) avec sécurité et ouverture maximales.
- **Réponse actée :** **Architecture à 2 niveaux + 6 Prises Extensibles Jour 1 (`Palier 3A`) validées et consignées dans `ANNEXE_1 §8`, `ANNEXE_2 §10`, `ANNEXE_3 §2`, `REGLES_CONCEPTION_DEV.md §4.4`, `REGLES_UI.md §1.2–§1.3` et `Strategie` :**
  1. **Mode Simple (`Palier 3C` — version standard) :** création de Carnet vierge ou adapté, sauvegarde en Modèle personnel (`UserBlueprint` dans `spaces`), palette des **12 types de champs utiles** (incluant **Médias typés** : photo, **note vocale/audio**, vidéo courte, document dans `media_blobs` hors SQLite ; et **Mesures de capteurs** via `SensorAdapterContract` avec repli manuel universel) et réglages simples des affichages/colonnes/vues.
  2. **Mode Expert (`Jalon E.7` ultérieur — zéro bouton grisé tant que non livré) :** **Studio de Carnet avancé** (multi-sections/onglets, affichage conditionnel, multi-vues nommées `SavedViewConfig`, compteurs KPI, liens inter-Carnets, capteurs périodiques, packaging complet), **Modules Déclaratifs Utilisateur (`UserModuleDefinition`)** avec parité « Zéro Trace » (`facets.u_<id>`), **moteur de formules/calculs sans code** en AST JSON pur dans `ComputeWorker` (zéro `eval()`/`new Function()`, DAG anti-cycle, quotas, centimes `INTEGER`, isolation `vault_scope`), règles bornées, gabarits HTML déclaratifs et partage JSON audité.
  3. **6 Prises Architecturales Jour 1 (`Palier 3A`) :** `field_id` UUIDv7 immuable distinct du `label` ; `FieldRegistry` déclaratif unique ; `spaces.kind` + `facets.custom`/`facets.u_<id>` ; table locale `derived_field_values` dans `derived_indexes` ; `media_blobs` multi-médias (`image`/`audio`/`video`/`document`, lazy loading + révocation `Blob URL`) et `SensorAdapterContract` bi-couche (`WebSensorBridge` PWA + `NativeCapacitorSensorBridge` `.apk` en `E.6`).

---

### 4.2. Questions de l'IA (Régies par le protocole `REGLES_EVOLUTIONS.md §3.3`)
*(Aucune question d'arbitrage en suspens : les 4 dernières questions — Voilier Poste unique/Étiquettes héritées, Placements `Quantité × Valeur` & Quote-part `%`, Simulateur pluriannuel non destructif et Découplage des 26 paramètres — ont été arbitrées, intégrées dans les spécifications et purgées selon le protocole §3.3).*

---

### 4.3. Liste résumée des choses faites et restantes à faire
*(Redirection vers l'inventaire séquentiel et exhaustif des actions du Pipeline)*

Pour consulter l'inventaire séquentiel, simple et exhaustif des actions déjà prévues au plan de développement ainsi que les éléments manquants intercalés en gras à chaque étape pour finaliser l'évolution globale de l'application, se référer au document dédié :
➔ **[`Resume_Sequentiel_Evolution_Agendas.md`](./Resume_Sequentiel_Evolution_Agendas.md)** *(Synthèse séquentielle et exhaustive des évolutions prévues et restantes)*.
