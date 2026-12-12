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
> - **[`REGLES_EVOLUTIONS.md`](./REGLES_EVOLUTIONS.md)** : Méthodologie officielle du Pipeline en 10 phases, lecture dynamique anti-oubli, Juste Verbalisation et règles d'arbitrage `[< 220 l.]`.
> - **[`Planning_Execution_Prompts_FreeTier.md`](./Planning_Execution_Prompts_FreeTier.md)** : Planning journalier prudent des prompts courants de `Nouveaux_Prompts.md` (Free Tier & anti-compaction).
> - **[`Analyse_Strategie_Mere_Declarative_Vs_Evolution.md`](./Analyse_Strategie_Mere_Declarative_Vs_Evolution.md)** : Étude comparative ouverte (évolution incrémentale vs refonte intégrale vs Mère Déclarative sur socle conservé, en attente d'arbitrage `§4.1.12`).
> **Plafond de lecture rapide :** seule la tête de ce fichier (`Table des matières` + `§1 Bloc Exécutif < 90 l.`) reste synthétique (`< 120 l.`) ; les sections `§2` à `§4` ainsi que `REGLES_UI.md` et les annexes croissent librement sans plafond global (`REGLES_EVOLUTIONS.md §1.3`).

---

## Table des matières

- **1. Bloc Exécutif de Reprise Rapide (Niveau 1 — Lecture Économique)** — *`[Transversal]` Portée : état courant du Pipeline, synthèse des 13 arbitrages validés et actions en attente*
- **2. Résumé Exécutif de la Situation & Synthèse Stratégique** — *Portée : vision globale « Cami le Carmalin », 6 axes d'évolution, cas concrets clés, Pipeline et répartition des documents*
  - 2.1. Évolution générale vers « Cami le Carmalin » (Carnets universels hors-ligne)
  - 2.2. Les 6 grands axes d'évolution prévus (Métier, Ergonomie, App Mère, SQLite-Wasm, DeltaSync, PWA/.apk)
  - 2.3. Exemples et cas concrets clés (Voilier, Amis, Prêts, Maillage, Scan caméra)
  - 2.4. Pipeline officiel d'action en 10 phases
  - 2.5. Feuille de route des jalons d'assainissement et d'évolution
  - 2.6. Typologie et répartition entre Fichier Maître et Annexes
  - 2.7. Plan détaillé du dossier d'évolution
- **3. Protocole d'Intégration des Demandes Additionnelles** — *`[Transversal]` Portée : audit critique préalable, détection de redondances et intégration synthétique après accord*
- **4. Grille d'Arbitrage Vivante** — *Portée : historique figé des décisions du développeur (`4.1`), questions ouvertes de l'IA (`4.2`) et renvoi vers l'inventaire séquentiel (`4.3`)*
  - 4.1. Questions du développeur et arbitrages actés *(4.1.1 Phase 1 préalable · 4.1.2 App Mère + Satellites · 4.1.3 SQLite-Wasm + DeltaSync · 4.1.4 Thème Léger & REGLES_UI · 4.1.5 Zéro bouton grisé · 4.1.6 Archives 1M+ & Synchro Drive · 4.1.7 APK Android hors-ligne · 4.1.8 Ouverture TPE/Artisans 56 Carnets · 4.1.9 Remplacement PDF par HTML autonome · 4.1.10 Annuaire Email & Passerelle `.ics` · 4.1.11 Identité « Cami le Carmalin » & vocable « Carnet » · 4.1.12 Remise en cause stratégie : Évolution vs Mère Déclarative [En attente])*
  - 4.2. Questions de l'IA en suspens *(régies par le protocole de traitement en 7 temps)*
  - 4.3. Liste résumée des choses faites et restantes à faire *(renvoi vers le Résumé Séquentiel)*

---

## 1. Bloc Exécutif de Reprise Rapide (Niveau 1 — Lecture Économique < 90 lignes)

- **État courant du Pipeline :** `Phase 1 : ⏳ Prête à démarrer (Option 1 S.3 validée ; Lot S.3.3 fait en v1.8.0.6)` · `Jalon E.2 : Lot E.2.1 Thème « Léger » + Docs/Exports HTML autonomes ✅ faits en v1.8.0.8` · `Lot Précurseur Urgent (Annuaire Email + Passerelle .ics) : 📝 Spécifications consignées & Prompts 1–7/7 prêts dans /Invitations-agenda-ICS-Nouveaux_Prompts.md` · `Phase 2 : 🔒 VERROUILLÉE` · `Phases 3–5 : 📝 Formalisation amont` · `Module États personnalisés : Étapes 1–9/11 ✅ faites (4–6/11 le 11/12/2026 ; 7–9/11 le 12/12/2026) · 10–11/11 restantes`.
- **Arbitrages déjà validés (`🔒`) :**
  1. **Phase 1 préalable (« Socle sain ») :** audit & correction des bogues (`S.1`–`S.2`), élagage des 9 options grisées et factorisation `<symbol>` (`S.3`), puis finitions utilisateur, retouches visuelles et derniers ajouts/retraits ciblés exécutés de manière souple avant verrouillage final (`Jalon S.4`, Volet Développeur).
  2. **PWA 100 % hors-ligne (`sw.js`) + `.apk` Android autonome (`Capacitor` + `hasFragileUserData="true"`)** avec double chaîne de compilation (GitHub Actions & `npm run build:apk`). Abandon définitif du monolithe `.html` unique de l'application entière (`✅ fait en v1.8.0.6`), tout en adoptant le **HTML 100 % autonome hors-ligne** pour la documentation (`docs/mode-d-emploi.html` precaché + nouvel onglet, futures notices) et les exports (`✅ v1.8.0.8`, suppression `jsPDF` et des 2 entrées PDF cassées, voir `§4.1.9`).
  3. **Stockage & Légèreté mobile :** architecture **Application Mère (< 20 %) + Modules Satellites (`import()`)**, base locale **`SQLite-Wasm + OPFS`** (`opfs-sahpool` sans `COOP/COEP`, archives à vie `1M+` d'éléments pour `~15–25 Mo` RAM) et moteur unique **`DeltaSync` (`sync_outbox`)** bi-transport (*Drives virtuels/SAF `Snapshots + Deltas` par appareil* **ou** serveur optionnel `PHP/MySQL`).
  4. **Invariants métier validés :** **7 Statuts système verrouillés** (`Activé` ex-`Active`, `Nouveau`, `En attente`, `Bloqué` ex-`Blocage`, `Reporté`, `Terminé`, `Supprimé`, hors modules ; récurrences conservant le statut présent avant cochage sans repli) ; tables personnalisées & Annuaire (`SharedCatalogs`) ; **Thème « Léger »** et poignées invisibles (`REGLES_UI.md`) ; Livre des comptes (4 axes, Patrimoine 4 poches, Double Prévisionnel) ; Comptes entre amis (apports en nature, parts fixes, solidarité).
  5. **Ordonnancement des Jalons E.1 à E.6 :** séquence logique validée (`E.1` Socle ➔ `E.2` Ergonomie ➔ `E.3` Temps/SQLite ➔ `E.4` Collections ➔ `E.5` Vues ➔ `E.6` Comptes/Amis/.apk).
  6. **Biens mixtes (Voilier / Locatif) :** calcul automatisé du rendement locatif net ($\text{Recettes} - \text{Charges}$) et indicateur de taux de couverture des charges annuelles (Annexe 1 §4.1).
  7. **Dettes entre amis avec intérêts :** calcul journalier exact au centime près ($C \times t \times \frac{j}{365}$), amortissement à mensualités fixes ou *in fine*, supplément forfaitaire, multi-prêteurs, recalcul immédiat sur remboursement anticipé et rappel doux d'échéance (Annexe 1 §4.3).
  8. **Apports en nature entre amis :** crédit direct, barèmes unitaires paramétrables (km, nuitée, matériel), abattement de quote-part et fiches modèles mémorisées dans l'Annuaire (Annexe 1 §4.3).
  9. **Simplicité universelle (« Monsieur et Madame tout le monde » + Petites entreprises / Artisans / Indépendants) :** ouverture autorisée aux TPE, artisans, indépendants et associations en complément des particuliers, tout en conservant une prise en main immédiate et zéro jargon ERP/technocratique [`REGLES_EVOLUTIONS.md §1.5`, révision actée en `§4.1.8`].
  10. **1er Module indépendant « États personnalisés » & « Sélection de modules » :** séparation stricte entre **Statuts** (7 système permanents hors modules) et **États** (libres utilisateur, avancement ou matériel, zéro verrouillage, badge affiché juste à gauche du badge de statut, modèles + modèle `Vierge`, double confirmation sur changement de modèle ou purge). Les propriétés financières (*solde restant dû*, *gratuité totale*) restent rattachées à leurs archétypes d'agendas [Annexe 1 §1 & §3.6 ; Annexe 2 §6].
  11. **Comptabilité, Patrimoine & Paramétrage :** **Poste unique comptable** (balances exactes) + **Étiquettes/Biens héritées** sans double comptage (`Annexe 1 §4.1`) ; **quote-part `%`**, **suivi unitaire `Quantité × Valeur`** et **simulateur pluriannuel 1–10 ans non destructif** (`Annexe 1 §4.2`) ; **découplage progressif des 26 paramètres** vers `AppState.parametres` avec rétrocompatibilité 100 % descendante.
  12. **Lot Précurseur Urgent — Annuaire Email (en dur) & Passerelle universelle d'éléments vers agendas (`.ics`) :** aucune API supplémentaire ; champ `email` câblé partout dans l'Annuaire ; déclenchement via icône Clay 3D dédiée (`73B`, sans libellé) dans `#selection-action-bar` et `#modal-element` ; description et notes de suivi **décochées par défaut** (séparateur `────────────────────`) ; destinataires (Annuaire + plusieurs emails libres séparés par espace + **listes enregistrées réutilisables/modifiables** en `AppState.parametres`) ; uniquement 2 sorties fiables : **Télécharger `.ics`** (toujours) + **Partager `.ics`** (`navigator.canShare`, masqué si non supporté) [`Annexe 1 §7` ; `Annexe 2 §9`].
  13. **Identité cible « Cami le Carmalin », Vocabulaire « Carnet » & 7 Regroupements (`56` modèles `28+28`) :** le logiciel devient **« Cami le Carmalin »** (*« Le Carnet Malin à votre Image — L'ami de vos journées, projets et activités »*) ; chaque modèle s'appelle un **Carnet** (*Agenda* réservé à `#1` et aux vues calendaires), sans modifier les clés internes historiques (`§4.1.11`), et structuré en **7 regroupements** (`Annexe 1 §1, §3.9–§3.10` ; `Annexe 2 §6.4`) à approfondir 1 par 1.
- **En attente de votre validation :** arbitrage stratégique ouvert [`§4.1.12`](./Analyse_Strategie_Mere_Declarative_Vs_Evolution.md) (*Option 1 incrémentale vs Option 2 table rase vs Option 3 recommandée « Mère Déclarative sur socle conservé »*), finalisation des étapes `10/11`–`11/11` (*États personnalisés*, `1/11`–`9/11` ✅ accomplies dont `4–6/11` le 11/12/2026 et `7–9/11` le 12/12/2026), exécution des **Prompts 1 à 7/7** du lot *Annuaire Email + Passerelle `.ics`*, **approfondissement unitaire des 56 Carnets (`Annexe 1`)** avant clôture de la **Phase 3**, et exécution de la **Phase 1 (`S.1`–`S.3` + `Jalon S.4` souple sur vos retours)**.

---

## 2. Résumé Exécutif de la Situation & Synthèse Stratégique

### 2.1. Résumé bref de l'évolution générale prévue
Transformation de l'application historique (*Mes Agendas Autonomes*) vers **Cami le Carmalin** — une plateforme complète de **Carnets Universels Multi-Usages 100 % autonomes hors-ligne** (rendez-vous précis, bibliothèques/inventaires, idées, projets, finances personnelles, vacances partagées, suivi TPE/artisans), avec fusions virtuelles dynamiques et coloration distinctive par Carnet.

### 2.2. Résumé succinct des 6 grands axes d'évolution prévus
1. **Axe A (Métier & Temps) :** 56 archétypes de Carnets à parité stricte (28 Grand public + 28 Petites entreprises / Artisans / Indépendants, structurés selon **7 regroupements** — public 2 onglets, 10 briques architecturales, pivot + 6 bassins de ponts, 6 gabarits d'écran, confidentialité/valeur probante, capteurs/terrain, 4 vagues de priorité — à approfondir 1 par 1) et 4 régimes temporels transversaux. *[Détail : Annexe 1 §1–§3 & Annexe 2 §6.4]*
2. **Axe B (Ergonomie & Design) :** écrans aérés, divulgation progressive, thème tempéré « Léger », poignées de déplacement invisibles, modales standardisées avec croix `×`, contrastes WCAG AA. *[Détail : `REGLES_UI.md`]*
3. **Axe C (Architecture logicielle) :** découpage en « Application Mère ultra-légère (< 20 %) + Modules Satellites chargés à la demande (`import()`) » respectant le graphe DAG strict sans cycle. *[Détail : Annexe 2 §1]*
4. **Axe D (Stockage Local-First) :** base relationnelle locale `SQLite-Wasm + OPFS` via `opfs-sahpool` sans `COOP/COEP` (compatible sous-dossier GitHub Pages), capable de conserver 1 000 000 d'éléments pour 15–25 Mo de RAM. *[Détail : Annexe 2 §2]*
5. **Axe E (Synchronisation unifiée) :** moteur différentiel `DeltaSync` (`sync_outbox`) bi-transport : sans serveur sur Drives virtuels/SAF (Snapshots + Deltas par appareil) OU serveur externe optionnel `PHP/MySQL`. *[Détail : Annexe 2 §3]*
6. **Axe F (Double distribution autonome hors-ligne) :** Progressive Web App installable (`sw.js`) servie en chemins relatifs `./` + encapsulation Android `.apk` autonome (`Capacitor` avec `hasFragileUserData="true"`). *[Détail : Annexe 2 §4]*

### 2.3. Résumé des exemples et cas concrets à mettre en place
- **Exemple 1 (Le cas du Voilier) :** modèle des 4 facettes analytiques séparant nature économique, bien rattaché et domaines de vie hérités sans double comptage. *[Annexe 1 §4.1]*
- **Exemple 2 (Comptes vacances entre amis) :** calcul des soldes, dettes à postériori avec intérêts simples/forfaitaires, avances et valorisation des apports matériels en nature. *[Annexe 1 §4.3]*
- **Exemple 3 (Prêts & Emprunts de livres/objets) :** liaison native avec l'Annuaire des personnes et rappel automatique d'échéance de retour sur les vues calendriers. *[Annexe 1 §3.1]*
- **Exemple 4 (Maillage inter-agendas & détection horaire) :** liens croisés cliquables entre fiches et alerte douce non bloquante en cas de chevauchement horaire. *[Annexe 1 §3.2–§3.3]*
- **Exemple 5 (Scan de codes-barres caméra) :** reconnaissance ISBN / EAN 100 % hors-ligne sans dépendance réseau. *[Annexe 1 §3.5]*

### 2.4. Résumé des phases et du plan d'action prévu (Pipeline officiel en 10 phases)
Application stricte du Pipeline officiel régi par [`/regles-evolutions/REGLES_EVOLUTIONS.md`](./REGLES_EVOLUTIONS.md) : Phase 1 (Socle sain / audit & élagage) ➔ Phase 2 (Cadrage) ➔ Phase 3 (Spécifications fonctionnelles) ➔ Phase 4 (Spécifications techniques) ➔ Phase 5 (Feuille de route) ➔ Phase 6 (Découpage en lots) ➔ Phase 7 (Ressources) ➔ Phase 8 (Prompts) ➔ Phase 9 (Implémentation) ➔ Phase 10 (Validation & Verrouillage).

### 2.5. Résumé des différentes phases d'action et réflexions prévues (Feuille de route des Jalons)
Ordonnancement logique formalisé dans l'Annexe 3 :
- **Jalons d'assainissement & finitions (Phase 1) :** `S.1` (Domaine pur), `S.2` (Stockage & Robustesse Virtual SAF), `S.3` (Élagage des 9 options grisées & factorisation vectorielle) et `S.4` (Volet Développeur — finitions, retouches visuelles et derniers ajouts ou retraits ciblés, ouvert de manière souple avant verrouillage final de la Phase 1).
- **Jalons d'évolution (Phase 5) :** `E.1` (Socle App Mère & Satellites) ➔ `E.2` (Ergonomie, Thème Léger & Impressions) ➔ `E.3` (Temps, Tables partagées & SQLite-Wasm) ➔ `E.4` (Archétypes, Prêts & Scan) ➔ `E.5` (Nouvelles vues calendaires) ➔ `E.6` (Livre des comptes, Patrimoine, Amis & .apk).

### 2.6. Typologie des informations à consigner dans le fichier principal et dans ses annexes
- **Fichier Maître :** Synthèse d'avancement, feuille de route macroscopique, protocole d'évolution et arbitrage des questions ouvertes.
- **Annexes spécialisées :** Définitions complètes des archétypes et formules de calcul (Annexe 1), spécifications d'architecture et de synchronisation (Annexe 2), découpage détaillé des jalons et calibrage des lots (Annexe 3).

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
- **Réponse actée :** Spécification complète consignée en [`Annexe 1 §7`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md), [`Annexe 2 §9`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) et [`Annexe 3 §2`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md) : Lot A (`email` Annuaire dans `#modal-personnes`, brouillons et fiche A4) + Lot B (Passerelle `.ics` RFC 5545 sans `mailto:` ni SAF, icône dédiée `73B` dans `#selection-action-bar` et `#modal-element`, options notes/description décochées par défaut, presets destinataires dans `AppState.parametres`, actions strictes Télécharger `.ics` + Partager `.ics` si supporté), séquencés en 7 étapes dans [`/Nouveaux_Prompts.md`](../Nouveaux_Prompts.md).

#### 4.1.11 Identité officielle « Cami le Carmalin » & Terme générique « Carnet »
- **Question développeur :** Comme tous les modèles n'ont pas de date, remplacer le terme générique *« agenda »* par **« Carnet »**, et renommer l'application **« Cami le Carmalin »** *(ex-« Mes Agendas Autonomes »)*.
- **Réponse actée :** Identité validée pour le passage cible (`REGLES_EVOLUTIONS.md §1.5` & `REGLES_UI.md §1.1`, sans modifier les clés internes `agendaId` / `mes_agendas_*` ni `"name"` de `metadata.json`) :
  - *Nom officiel / Nom court (icône & en-tête) :* **`Cami le Carmalin`** *(forme compacte : `Cami · Carmalin`)* ;
  - *Slogan :* **`Cami, le Carmalin — L'ami de vos journées, projets et activités`** ;
  - *Définition courte (accueil / bienvenue) :* **`Cami, le Carmalin — Le Carnet Malin à votre Image`** ;
  - *Présentation complète (« À propos » / store / documentation) :* *« Cami, c'est le premier Carmalin (Carnet Malin à votre Image) : un compagnon gratuit sur mesure, jamais perdu même sans son web, qui réunit 56 Carnets prêts à l'emploi et tout plein d'autres en libre création. Pour Monsieur et Madame tout le monde comme pour les petites entreprises — avec liens complets faciles à configurer entre tous vos repères, moments de vie, idées, porte-monnaie en tous genres, connaissances et amis. »*
  - *Ajustements de cohérence :* `#3 Idées, Notes & Pense-bête`, `#10 Entretien Maison & Véhicules`, `#43 Pointage & Forfaits d'Heures Prépayés` ; « Agenda » réservé à `#1` et aux vues calendaires.

#### 4.1.12 Remise en cause stratégique : évolution incrémentale vs refonte autour d'une Mère Déclarative (`⏳ En attente d'arbitrage`)
- **Question développeur :** Choisir la voie la plus simple à créer et maintenir, la plus rapide à développer, la plus factorisée et la plus facile/complète à paramétrer par l'utilisateur : continuer à fignoler puis faire évoluer l'application existante, ou analyser l'existant pour tout recréer autour d'une Application Mère, de templates archétypaux et de modules fonctionnels archétypaux.
- **Analyse & Propositions consignées :** Constat de saturation des contrôleurs UI (`index.html` 2 621 l., `elementEditorAndMediaModal.ts` 3 487 l., `filtersSearchAndSort.ts` 4 193 l.) face à des couches basses éprouvées (SAF/Drive, chiffrement, fusion 3-voies, ZIP/XLSX, 31 000 l. de tests). Trois options soumises (*Option 1 incrémentale*, *Option 2 table rase intégrale*, *Option 3 recommandée : Mère Déclarative + Briques neuves raccordées au socle bas-niveau conservé*). *[Détail complet et grille de reprise : [`Analyse_Strategie_Mere_Declarative_Vs_Evolution.md`](./Analyse_Strategie_Mere_Declarative_Vs_Evolution.md)]*

---

### 4.2. Questions de l'IA (Régies par le protocole `REGLES_EVOLUTIONS.md §3.3`)
*(Aucune question d'arbitrage en suspens : les 4 dernières questions — Voilier Poste unique/Étiquettes héritées, Placements `Quantité × Valeur` & Quote-part `%`, Simulateur pluriannuel non destructif et Découplage des 26 paramètres — ont été arbitrées, intégrées dans les spécifications et purgées selon le protocole §3.3).*

---

### 4.3. Liste résumée des choses faites et restantes à faire
*(Redirection vers l'inventaire séquentiel et exhaustif des actions du Pipeline)*

Pour consulter l'inventaire séquentiel, simple et exhaustif des actions déjà prévues au plan de développement ainsi que les éléments manquants intercalés en gras à chaque étape pour finaliser l'évolution globale de l'application, se référer au document dédié :
➔ **[`Resume_Sequentiel_Evolution_Agendas.md`](./Resume_Sequentiel_Evolution_Agendas.md)** *(Synthèse séquentielle et exhaustive des évolutions prévues et restantes)*.
