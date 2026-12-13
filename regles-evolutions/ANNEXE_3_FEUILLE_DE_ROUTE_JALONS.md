# Annexe 3 — Feuille de Route Détaillée des Jalons & Découpage

> **RÔLE DE CE FICHIER (ANNEXE DU FICHIER MAÎTRE `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`) :**
> Ce document définit la séquence logique stricte de réalisation des grands jalons cohérents (Phase 1 d'assainissement préalable et Jalons d'évolution E.1 à E.6 de la Phase 5), leurs livrables associés et les règles de calibrage des lots.
> **Gouvernance :** sans plafond global de lignes (`REGLES_EVOLUTIONS.md §1.3`). Lire intégralement toute section marquée `[Transversal]` applicable au contexte ainsi que chaque section dont la `Portée` correspond au besoin.

---

## Table des matières

- **1. Phase 1 — Jalons d'Assainissement Préalable (« Socle Sain »)** — *Portée : remise à niveau complète du code existant avant les grandes évolutions (`S.1`–`S.3`) et volet finitions du développeur (`S.4`)*
  - Jalon S.1 : Audit & Assainissement du Domaine Métier Pur — *Portée : dates, récurrences, arborescence WBS et tests de non-régression dans `src/domain/`*
  - Jalon S.2 : Audit Stockage, Synchronisation & Robustesse Virtual SAF — *Portée : écritures atomiques, conflits multi-appareils, Google Drive/Android SAF et coffre-fort chiffré*
  - Jalon S.3 : Élagage des Options Grisées & Factorisation Vectorielle — *Portée : retrait des entrées factices, préservation PHP/PIN et refactorisation SVG `<symbol>`*
  - Jalon S.4 : Finitions Utilisateur, Ajustements Visuels & Derniers Ajouts ou Retraits Ciblés (Volet Développeur) — *Portée : affinage fonctionnel, retouches d'interface visuelle et ajustements bornés exécutés de manière souple avant verrouillage de la Phase 1*
- **2. Phase 5 — Feuille de Route des Paliers & Jalons d'Évolution (`Paliers 3A–3C` et `E.1`–`E.6`)** — *Portée : découpage opérationnel en 3 paliers incrémentaux (`3A`, `3B`, `3C`), ordonnancement des jalons, Lot Précurseur reporté en `3B` et mode IA recommandé*
  - Découpage incrémental de la nouvelle implantation (`Paliers 3A, 3B, 3C`) — *Portée : progression Socle/Mère ➔ Parité v1 + `.ics` ➔ Briques `A`–`J` et 56 Templates par vagues*
  - Lot Précurseur (reporté au `Palier 3B`) : Annuaire Email (`Lot A`) & Passerelle Universelle `.ics` (`Lot B`) — *Portée : champ email dans l'Annuaire, transfert `.ics` multi-destinataires et spécification verrouillée*
  - Jalon E.1 : Socle Technique, Application Mère Déclarative & Premier Module Satellite — *Portée : allègement du démarrage, chargement dynamique et calculs financiers exacts aux centimes*
  - Jalon E.2 : Ergonomie Générale, Thème « Léger » & Gabarits d'Édition — *Portée : thème Léger (accompli), personnalisation différée des couleurs/récurrences (`Lot E.2.2`) et exports HTML autonomes*
  - Jalon E.3 : Régimes Temporels, Tables Partagées, Paramètres & SQLite-Wasm — *Portée : 4 régimes, tables partagées `SharedCatalogs`, 26 paramètres, base SQLite-Wasm + OPFS et `DeltaSync`*
  - Jalon E.4 : Les 56 Archétypes de Carnets, Prêts, Scan & Fusions — *Portée : identité « Cami le Carmalin », déploiement en 4 vagues des 56 Carnets, notices, connecteurs web, prêts et scan caméra*
  - Jalon E.5 : Nouvelles Vues Calendaires & Restructuration d'Affichage — *Portée : vue Semaine par colonnes, Planning multi-semaines, Année thermique et défilement fluide*
  - Jalon E.6 : Finances Personnelles, Amis, Alarmes & APK Android — *Portée : Livre des comptes/Patrimoine, Comptes entre amis, alarmes locales et empaquetage `.apk` Capacitor*
- **3. Règles de Calibrage Strict des Lots (Phase 6) et des Étapes (Phase 8)** — *`[Transversal]` Portée : limite d'une couche, max 1 à 3 fichiers par étape, interdiction de modifier plusieurs modules lourds simultanément et ordre des tests*

---

## 1. Phase 1 — Jalons d'Assainissement Préalable (« Socle Sain »)

Avant de lancer le développement des nouveaux archétypes de Carnets, le socle existant est audité et allégé :

### Jalon S.1 : Audit & Assainissement du Domaine Métier Pur (`src/domain/`)
- **Objectifs :** Détection et résolution des bogues résiduels sur les calculs de dates, récurrences et arborescences WBS.
- **Livrables :**
  - Correction des cas limites identifiés sur les fins de mois et années bissextiles.
  - Couverture systématique par tests automatisés de non-régression dans `src/__tests__/`.
- **Statut :** `⏳ En attente de démarrage Phase 1`.

### Jalon S.2 : Audit Stockage, Synchronisation & Robustesse Virtual SAF
- **Objectifs :** Vérification des écritures atomiques, gestion des conflits multi-appareils et résilience en cas de coupure réseau.
- **Livrables :**
  - Validation des flux FSA / SAF avec le test d'intégration `storageConnection.test.ts`.
  - Contrôle de l'absence de régression sur le coffre-fort chiffré (`PBKDF2 / AES-GCM`).
- **Statut :** `⏳ En attente de démarrage Phase 1`.

### Jalon S.3 : Élagage des Options Grisées & Factorisation Vectorielle *(Option 1 validée)*
- **Objectifs :** Élimination du code mort ou factice (« Zéro bouton grisé pour développement ultérieur »).
- **Livrables :**
  - Retrait du code et du DOM des boutons/onglets grisés non actifs (*Statistiques & Vélocité*, *Multi-utilisateurs*, *Pomodoro*, *WBS réflexif*, *Verrouillage collaboratif*, *Local Universel*, *WebDAV* et boutons *Google Sheets · En validation*).
  - Masquage propre de l'UI (sans bouton grisé) avec préservation en coulisses du socle **Serveur PHP** et du **Coffre-fort chiffré PIN (`PBKDF2 / AES-GCM`)**.
  - Factorisation des symboles vectoriels SVG via `<symbol>` (`✅ fait en v1.8.0.6`) et suppression de `jsPDF` + des 2 entrées PDF obsolètes (`menu-doc-cdc`, `menu-doc-shots`, `✅ fait en v1.8.0.8`).
- **Statut :** `⏳ Option 1 validée — retirée pour le surplus cosmétique suite au gel v1.8.0.8`.

### Jalon S.4 : Finitions Utilisateur, Ajustements Visuels & Derniers Ajouts ou Retraits Ciblés *(Volet Développeur)*
- **Objectifs :** Stabiliser une base agréable et exempte de bogue bloquant avant d'engager les grandes évolutions structurelles.
- **Périmètre & Exécution :** Les fignolages et retouches cosmétiques sur l'ancienne UI sont **officiellement gelés** en vue du passage vers la nouvelle architecture (bascule décrite dans [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)). Le Jalon `S.4` est strictement circonscrit à la résolution des éventuels bogues bloquants résiduels signalés sur l'existant.
- **Statut :** `⏳ Gelé pour les retouches d'interface (strictement réservé aux éventuels bogues bloquants de production)`.

---

## 2. Phase 5 — Feuille de Route des Paliers & Jalons d'Évolution (`Paliers 3A–3C` et `E.1`–`E.6`)

L'ordre logique de succession des paliers et jalons garantit que chaque brique repose sur des fondations préalablement testées et verrouillées (la mécanique de transition `v1 ➔ Remix` en 4 étapes est pilotée par [`Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)) :

### Découpage incrémental de la nouvelle implantation (`Paliers 3A, 3B, 3C`)
- **Palier `3A` — Socle Technique, Application Mère & Écran d'Accueil :** coquille HTML épurée (`< 150` l.), moteur `SQLite-Wasm + OPFS`, `DeltaSync`, connecteurs OAuth2 Drive/OneDrive & Android SAF, coffre chiffré (`PBKDF2 / AES-GCM`), partition partagée `shared_catalogs` (Annuaire universel) et Écran d'Accueil premier lancement *(recoupe `E.1` et socle `E.3`)*.
- **Palier `3B` — Parité Fonctionnelle Complète v1 :** **Template `#1 Carnet d'échéances`**, socle commun complet (WBS, 7 Statuts verrouillés, récurrences hiérarchiques, médias OPFS + vignettes, filtres/tris/recherche, impressions/exports HTML autonomes, `.zip`, `.xlsx`/CSV), **Module de migration historique v1**, **Brique E (`États personnalisés`)** et **Lot Précurseur reporté (`Email` Annuaire + Passerelle `.ics` RFC 5545)** *(recoupe `E.1`, `E.2` et `Lot Précurseur`)*.
- **Palier `3C` — Montée en Gamme Modulaire (`Briques A–J` & `Templates #2–#56`) :** implémentation progressive des briques fonctionnelles restantes et des archétypes selon les **4 vagues de priorité** (`ANNEXE_1 §3.10`), incluant moteur financier exact aux centimes, scan caméra hors-ligne, prêts/locations et personnalisation guidée des thèmes (`Lot E.2.2`) *(recoupe `E.3` à `E.6`)*.

### Lot Précurseur (reporté au Palier `3B`) : Annuaire Email (`Lot A`) & Passerelle Universelle `.ics` (`Lot B`)
- **Positionnement :** spécification verrouillée sans rupture de schéma (`1.7.1.7`), faisant suite à l'achèvement complet du module `États personnalisés` (**`11/11 ✅` + correctif « Zéro Trace » achevé**) et **reportée pour intégration directe dans le Palier `3B`** afin de préserver un gel propre de la `v1.8.0.8`.
- **Contenu :**
  - *Lot A (en dur dans l'Annuaire) :* saisie, validation douce, colonne tableau, persistance brouillon et fiche imprimable du champ `email` des acteurs (`#modal-personnes`).
  - *Lot B (Passerelle `.ics` RFC 5545) :* module domaine `calendarTransferGateway.ts` + modale `calendarTransferModal.ts` + icône dédiée `73B` (`#selection-action-bar` et `#modal-element`), options description/notes décochées par défaut, destinataires multi-emails & listes enregistrées dans `AppState.parametres`, actions strictes Télécharger `.ics` + Partager `.ics` (si supporté).
- **Découpage Free Tier (`Nouveaux_Prompts.md`) :** 7 étapes séquentielles (`1` couche DAG et max `1` module `⚠` par étape), en **Mode `Plan`** pour l'étape 1 (Domaine pur) puis **Mode `Défaut`** pour les étapes 2 à 7 *(à adapter aux modules neufs lors du Palier `3B`)*.

### Jalon E.1 : Socle Technique, Application Mère Déclarative & Premier Module Satellite
- **Prérequis :** validation du protocole de bascule et verrouillage préalable de [`REGLES_UI.md`](./REGLES_UI.md) selon la feuille de route de transition ([`Strategie_Reimplantation_FromScratch_Mere_Declarative.md §4`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)).
- **Contenu (`Paliers 3A` et `3B`) :**
  - Construction de l'**Application Mère Déclarative** ultra-légère (`< 20 %` du code au boot, coquille `< 150` l., Écran d'Accueil, Moteur de Rendu Universel, 6 partitions synchronisées) ;
  - Implantation du **Template `#1 Carnet d'échéances`** réincarnant fidèlement l'application historique, avec ses briques modulaires, le module isolé de migration v1 et le magasin des médias OPFS/SAF avec vignettes ;
  - Implémentation des capacités neuves avec prompts dédiés (moteur financier exact aux centimes sans dérive flottante, passerelle `.ics` RFC 5545) et des premières briques réutilisables (150–400/600 l.).
- **Mode IA conseillé :** `Mode Plan / Max` (criticité architecturale).

### Jalon E.2 : Ergonomie Générale, Thème « Léger » & Gabarits d'Édition
- **Contenu :**
  - *Lot E.2.1 Thème « Léger » (`data-theme="leger"`) :* `✅ Accompli par anticipation en v1.8.0.8 (6/6 étapes validées)`.
  - *Lot E.2.2 Personnalisation guidée des couleurs de thèmes & occurrences récurrentes (différé au `Palier 3C` de la nouvelle implantation) :* adaptation par teinte d'accentuation + nuances auto-contrastées WCAG AA, couleur des occurrences d'éléments récurrents mémorisée par thème et conservée dans `app_global_preferences` (résistante aux mises à jour et réinstallations).
  - Intégration et validation du recueil d'ergonomie [`/regles-evolutions/REGLES_UI.md`](./REGLES_UI.md) (poignées de déplacement invisibles, modales avec croix `×`, contrastes WCAG AA).
  - Nouveaux gabarits éditoriaux A4 aérés et remplacement intégral des documentations/exports PDF par du **HTML 100 % autonome hors-ligne** (`docs/mode-d-emploi.html` précaché par `sw.js` + nouvel onglet, `Export HTML autonome (.html)` — `✅ fait en v1.8.0.8`).
- **Mode IA conseillé :** `Mode Défaut`.

### Jalon E.3 : Régimes Temporels, Tables Partagées, Paramètres & Socle SQLite-Wasm
- **Contenu :**
  - Prise en charge universelle des 4 régimes temporels (horaire, journée, multi-jours, intemporel).
  - Tables de référence personnalisées partagées inter-agendas (`SharedCatalogs`), Annuaire des Acteurs et intégration progressive des 26 réglages dans `AppState.parametres` (sans régression).
  - Intégration du moteur relationnel local `SQLite-Wasm + OPFS` (VFS `opfs-sahpool` sans `COOP/COEP`).
  - Première version du connecteur différentiel `DeltaSync`.
- **Mode IA conseillé :** `Mode Plan / Max`.

### Jalon E.4 : Les 56 Archétypes de Carnets (« Cami le Carmalin » : 28 Grand public + 28 Petites entreprises), Prêts, Scan & Fusions
- **Contenu :**
  - Bascule du vocable applicatif vers **« Cami le Carmalin »** (terme générique **Carnet**, sélecteur en **2 onglets + recherche rapide**) et déploiement progressif par **4 vagues de priorité** (`ANNEXE_1 §3.10` *Regroupement n°7* : *Vague 1 Noyau Pivot* ➔ *Vague 2 Quotidien/Artisans* ➔ *Vague 3 Grappes rapides* ➔ *Vague 4 Spécialistes*) des **56 templates à parité stricte** (*Particuliers & Famille* `#1`–`#28` et *Petites entreprises & Indépendants* `#29`–`#56`).
  - Notices explicatives particulières embarquées par template (affichage à la 1ʳᵉ ouverture + catalogue complet des notices HTML autonomes précachées dans `Menu Principal ➔ Documentation`).
  - Connecteurs Internet gratuits, optionnels et non figés (propositions de recettes depuis le stock frigo, pré-remplissage plante par nom ou photo) avec repli hors-ligne et cache local.
  - Module natif de Prêts & Emprunts connecté à l'Annuaire des Personnes, scan de codes-barres ISBN/EAN hors-ligne via la caméra et moteur de fusions virtuelles de Carnets.
- **Mode IA conseillé :** `Mode Défaut`.

### Jalon E.5 : Nouvelles Vues Calendaires & Restructuration d'Affichage
- **Contenu :**
  - Vue Semaine par Colonnes avec affichage superposé des agendas fusionnés.
  - Vue Planning multi-semaines et Vue Année thermique.
  - Navigation temporelle réactive, zoom tactile et défilement virtualisé sans saccade.
- **Mode IA conseillé :** `Mode Défaut`.

### Jalon E.6 : Finances Personnelles, Amis, Alarmes & Encapsulation Android .apk
- **Statut de cadrage :** `🔒 Ordonnancement séquentiel E.1 ➔ E.6 validé et verrouillé par l'utilisateur`.
- **Contenu :**
  - Archétype *Livre des Comptes & Patrimoine* (Poste principal unique + Étiquettes/Biens héritées sans double comptage, 4 poches, quote-part `%`, suivi unitaire `Quantité × Valeur`, double prévisionnel + simulateur pluriannuel 1–10 ans « Et si ? », rendement net et couverture des charges).
  - Archétype *Comptes Vacances entre Amis* (dettes avec calcul journalier exact $C \times t \times \frac{j}{365}$, amortissement, supplément forfaitaire, multi-prêteurs, recalcul immédiat sur remboursement anticipé, rappel doux d'échéance et apports en nature avec modèles d'équipements/véhicules/hébergements réutilisables dans l'Annuaire).
  - Alarmes locales natives et gestionnaire de réveils programmables.
  - Encapsulation Android `.apk` autonome (`Capacitor` + `android:hasFragileUserData="true"` + scripts de build PC et GitHub Actions).
- **Mode IA conseillé :** `Mode Plan / Max`.

---

## 3. Règles de Calibrage Strict des Lots (Phase 6) et des Étapes (Phase 8)

Pour éviter les compactions de contexte et les échecs de compilation sur modèle léger :
- **1 seul axe et 1 seule couche DAG par lot :** Un lot cible soit le Domaine (`src/domain/`), soit le Stockage (`src/storage/`), soit l'UI (`src/ui/`).
- **Plafond par Étape :** Chaque étape modifie au maximum **1 à 3 fichiers** et **<= 350 à 400 lignes**, laissant l'application saine et testable à chaque palier.
- **Interdiction formelle de modifier plusieurs modules `⚠` (> 1 500 lignes) dans une même étape :** si une intervention concerne deux gros modules, la scinder obligatoirement en étapes séquentielles distinctes.
- **Ordre systématique des vérifications techniques :** exécuter obligatoirement le contrôle de types `npm run lint` (`tsc --noEmit`) en premier pour valider l'intégrité du typage avant de lancer la commande de test ciblée (`npm run test:domain`, `test:storage`, `test:ui` ou `test:bundle`). Suite intégrale `npm test` + build PWA + push GitHub en fin de lot complet.
