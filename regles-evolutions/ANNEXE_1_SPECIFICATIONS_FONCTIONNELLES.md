# Annexe 1 — Spécifications Fonctionnelles & Métier Approfondies

> **RÔLE DE CE FICHIER (ANNEXE DU FICHIER MAÎTRE `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`) :**
> Ce document consigne l'ensemble des règles métier détaillées, les 18 archétypes d'agendas universels, les 4 régimes temporels, les modèles mathématiques d'arbitrage (Voilier, Comptes entre amis, Livre des comptes) et les spécifications d'affichage et d'export.
> **Plafond strict de volumétrie :** ce document doit demeurer sous le plafond de **400 lignes**.

---

## 1. Les Archétypes d'Agendas Universels pour « Monsieur et Madame Tout le Monde »

Conformément à la règle cardinale de simplicité grand public (`REGLES_EVOLUTIONS.md §1.5`) et au cadre standard de création des modules et templates ([`ANNEXE_2 §6`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)), chaque archétype est conçu pour être immédiatement compréhensible par un particulier ou une famille, sans aucun jargon technique ou commercial :

1. **Rendez-vous & Événements Quotidiens :** gestion horaire claire (début, fin, durée), alertes douces de rappel, détection automatique des chevauchements inter-agendas et vue journalière / hebdomadaire aérée.
2. **Bibliothèque, Objets & Collections Familiales :** inventaire de livres, disques, outillage ou collections, scan de codes-barres ISBN/EAN sans réseau par la caméra, et module de Prêts & Emprunts rattaché à l'Annuaire.
3. **Carnet d'Idées, Notes & Pense-bête :** capture rapide de mémos texte, notes vocales et listes d'envies sans contrainte de date, convertible en 1 clic vers un rendez-vous ou une action.
4. **Projets Personnels, Bricolage & Chantiers de la Maison :** découpage simple en sous-éléments hiérarchiques (`parentId`), étapes clés, photos d'avancement et suivi pas à pas des travaux.
5. **Livre des Comptes du Foyer & Patrimoine Simple :** finances personnelles accessibles (trésorerie disponible, dépenses récurrentes, épargne, valeur estimée des biens du foyer).
6. **Vacances, Sorties & Comptes entre Amis :** répartition équitable des dépenses partagées, valorisation simple des apports en nature (voiture, hébergement, matériel) et règlement des dettes amicales.
7. **Santé & Suivi Médical Familial (Coffre Chiffré) :** prises médicamenteuses, renouvellement d'ordonnances, relevés de constantes (tension, poids) et stockage sécurisé des ordonnances.
8. **Achats & Ventes en Ligne / Petites Annonces (LeBonCoin, Vinted, Brocante, Neuf/Occasion) :** cycle complet de bout en bout pour particuliers (*1. Annonce/Recherche ➔ 2. Contact acheteur/vendeur ➔ 3. Accord & Paiement ➔ 4. Colis expédié avec n° de suivi ➔ 5. Réception & Transaction validée*), prix convenu, frais de port et photos de l'état de l'objet.
9. **Locations & Prêts de Biens entre Particuliers (Vacances, Véhicules, Matériel) :** suivi bi-directionnel immédiat (*« Je mets en location »* ou *« Je prends en location »*), option de gratuité totale (prêt gracieux entre proches), module d'**États** adapté (*Proposition ➔ Réservé ➔ En cours ➔ Restitué ➔ Clôturé*), dates de séjour multi-journées (`date_debut` ➔ `date_fin`), calcul automatique du solde restant dû (Loyer total − Acompte versé), suivi de la caution et photos de l'état des lieux d'entrée/sortie.
10. **Carnet d'Entretien de la Maison & des Véhicules :** rappels hybrides temps / compteur (vidange auto à X km ou 12 mois, contrôle technique, révision chaudière, ramonage, factures d'artisans).
11. **Abonnements & Contrats du Foyer :** suivi des charges fixes (téléphonie, streaming, assurances, énergie), coût annuel consolidé et alerte 1 mois avant la date limite de résiliation.
12. **Fêtes, Cérémonies & Événements Familiaux :** compte à rebours jusqu'au jour J (mariage, anniversaire, cousinade), déroulé minute par minute du jour J et liste des intervenants/convives.
13. **Cuisine, Repas de la Semaine & Anti-Gaspi (Garde-manger / Congélateur) :** créneaux Midi/Soir, alertes de péremption (`À finir vite`), stock frigo/congélateur, matching 100 % hors-ligne sur les recettes déjà enregistrées + bouton de proposition de **recettes sur Internet** avec les ingrédients disponibles.
14. **Listes de Courses — par Types de Courses & par Magasins :** double classement instantané par **Magasin / Enseigne** et par **Type de courses / Rayon**, quantité + unité, favoris habituels en 1 tap et mode Caddie au pouce synchronisable, relié en aller-retour à l'archétype Cuisine (§3.7).
15. **Garanties, Factures SAV & Démarches Administratives / Litiges :** tickets/factures datés, calcul automatique de fin de garantie, journal des échanges et compteur de jours sans réponse pour les relances.
16. **Potager, Jardin & Soin des Plantes d'Intérieur :** suivi biologique saisonnier (semis, arrosage, rempotage, taille, récolte, hivernage), luminosité + option de **pré-remplissage automatique d'une fiche plante sur Internet** à partir de sa dénomination ou d'une photo.
17. **Habitudes, Rythme de Vie & Petits Défis Personnels :** suivi de régularité hebdomadaire sans culpabilité, séries réussies et bouton *« Pause / Vacances »*.
18. **Valises, Trousses & Checklists Réutilisables :** listes par contenant/sac réinitialisables en 1 clic avant chaque départ et rappel de péremption des trousses d'urgence.

---

## 2. Les 4 Régimes Temporels Transversaux

Chaque élément peut adopter l'un des 4 régimes temporels ci-dessous, quel que soit l'agenda d'appartenance :

1. **Horaire strict :** date et créneau horaire définis (`YYYY-MM-DD HH:mm` ➔ `HH:mm`), avec calcul de durée en minutes et détection des chevauchements.
2. **Journée entière :** actif sur une date donnée du matin au soir, sans heure bloquante (ex. anniversaire, fête, jalon quotidien).
3. **Multi-journées :** élément s'étendant sur une plage de dates consécutives (`date_debut` ➔ `date_fin`), matérialisé par une barre continue sur les vues calendriers (ex. vacances, congrès, chantier).
4. **Intemporel (sans date) :** élément conservé en réserve ou en liste thématique, positionnable dans le temps par simple glisser-déposer sur le calendrier.

---

## 3. Interactions et Maillage Inter-Agendas

### 3.1. Gestion native des Prêts & Emprunts
- Tout élément d'un agenda *Bibliothèque / Objets* peut être marqué comme **Prêté** ou **Emprunté**.
- Liaison directe avec une fiche de la **Table des Ressources / Annuaire des Personnes** (*« Prêté à : Marc D. — Date limite de restitution : 15/12/2026 »*).
- L'échéance de restitution apparaît automatiquement dans la vue fusionnée de l'utilisateur à la date prévue avec un rappel visuel, sans double saisie.

### 3.2. Maillage d'éléments et références croisées (« Liens transversaux »)
- Possibilité d'associer un élément d'un agenda donné à un ou plusieurs éléments d'autres agendas (*ex. un Rendez-vous « RDV Notaire » lié à un élément de Carnet d'idées « Questions succession » et à une Archive « Titre de propriété »*).
- Un clic sur la puce de référence croisée ouvre directement la fiche liée dans son agenda respectif.

### 3.3. Détection préventive des chevauchements horaires
- Lors de la saisie d'un créneau horaire dans un agenda actif, l'application vérifie en local les autres agendas ouverts et affiche un avertissement discret non bloquant en cas de collision (*« Conflit détecté : Dentiste (14h00–14h45) dans Agenda Perso »*).

### 3.4. Transformateur d'éléments inter-types
- Commande *« Transférer / Convertir vers… »* permettant de transformer une note rapide en rendez-vous horaire ou en élément de projet sans perte de métadonnées, descriptions ou médias attachés.

### 3.5. Scan de codes-barres 100 % hors-ligne
- Intégration de l'API navigateur native `BarcodeDetector` (avec repli local Wasm léger) pour lire les codes ISBN / EAN via la caméra sans connexion internet et pré-remplir les fiches d'inventaire.

### 3.6. Séparation « Statuts système » / 1er Module indépendant « États personnalisés »
- **Socle permanent des 7 Statuts système (hors modules) :** présents en permanence dans tous les agendas avec gestion complète conservée dans `#modal-parametres` : **`Activé`** *(ex-`Active`)*, **`Nouveau`** *(création vocale micro)*, **`En attente`**, **`Bloqué`** *(ex-`Blocage`)*, **`Reporté`**, **`Terminé`**, **`Supprimé`**. Aucun repli si un élément est créé directement à `Terminé` ou `Supprimé` ; les occurrences récurrentes conservent toujours le statut présent de l'élément source (statut avant cochage lors de la complétion).
- **1er Module indépendant sélectionnable « États personnalisés » (`Sélection de modules`) :**
  - *Usage universel et liberté totale :* étapes d'avancement ou états matériels (`cassé`, `réparable`, `disparu`, `neuf`, `emballé`, etc.) — **aucun état n'est verrouillé**.
  - *Modèles prêts à l'emploi + Modèle `Vierge` :* Standard, Achats & Ventes entre particuliers, Prêts & Locations, État matériel & Entretien, et un modèle **`Vierge`** enrichissable de zéro ; double confirmation avant modification/fusion/suppression si un modèle existait déjà.
  - *Affichage sobre :* badge d'état affiché **juste à gauche du badge de statut** (zéro encombrement de la ligne 1, zéro interaction rapide tactile/clic sur le badge).
  - *Cycle de vie par agenda :* sur agendas existants, activé automatiquement si l'agenda disposait déjà de libellés personnalisés et désactivé sinon ; à la désélection, **double confirmation** puis purge propre des données d'états sans toucher aux Statuts système.
  - *Propriétés financières :* les notions de *solde restant dû* et de *gratuité totale* restent propres aux archétypes financiers/transactionnels (§1 points 5, 6, 8, 9) et ne font pas partie de ce module.

### 3.7. Boucle bidirectionnelle `Cuisine ⇄ Listes de Courses` & Connecteurs gratuits non figés
- **Aller-retour `Cuisine ⇄ Courses` :** *Sens 1 (`Cuisine ➔ Courses`)* envoie les ingrédients manquants (quantité + unité) vers l'agenda Listes de Courses ; *Sens 2 (`Courses ➔ Cuisine`)* à la clôture du caddie réapprovisionne automatiquement l'inventaire Cuisine pour les rayons alimentaires configurés, y compris les nouveaux produits ajoutés librement en magasin.
- **Connecteurs Internet gratuits, optionnels et non figés (`Cuisine` & `Plantes`) :** matching 100 % hors-ligne sur les données locales ; en ligne, annuaire de sources ouvertes gratuites et connecteur photo optionnel (type *Pl@ntNet*) configurables, ordonnables et modifiables par l'utilisateur avec bascule automatique et mise en cache locale à vie.

### 3.8. Notice explicative particulière de chaque template d'archétype
- Tout archétype proposé sous forme de template embarque sa propre notice claire présentée automatiquement à la **1ʳᵉ ouverture** (avec option *« Ne plus afficher automatiquement »*).
- Dans le **Menu Principal ➔ section `Documentation`** (au même endroit que `Mode d'emploi complet (HTML)`, précaché hors-ligne et ouvert dans un nouvel onglet), l'utilisateur accède à l'**ensemble des notices HTML autonomes de tous les archétypes disponibles** (avec mise en avant de l'archétype actif) pour découvrir librement toutes les possibilités de l'application.

---

## 4. Modèles Fonctionnels Approfondis des Cas Complexes

### 4.1. Le cas du Voilier — Modèle des 4 facettes (`Poste unique` + `Étiquettes / Biens hérités`)
Pour résoudre le rattachement multicritères sans jargon complexe ni double comptage :
1. **Poste principal / Nature économique (`1 choix unique obligatoire`) :** nature intrinsèque de l'opération (*Entretien, Assurance, Carburant, Amortissement, Achat d'actif, Taxe portuaire*). Sert **exclusivement** aux balances comptables exactes à 100 % (*« Où passe mon argent ? »*).
2. **Bien / Actif rattaché (`optionnel`) :** lien direct avec l'objet physique (*Voilier « Éole »*).
3. **Étiquettes / Domaines hérités (`choix multiples facultatifs`) :** héritage automatique des domaines portés par le bien (*Loisirs* + *Transports maritimes*) sans ressaisie à chaque opération. Les vues par projet/étiquette affichent ce périmètre dédié sans jamais additionner plusieurs étiquettes chevauchantes dans les totaux globaux réels.
4. **Régime / finalité & Rendement net :** marquage *Usage Privé pur* vs *Mise en location / Activité rémunératrice* avec calcul automatisé du rendement locatif net ($\text{Rendement Net} = \text{Recettes locatives perçues} - \text{Charges réelles directes}$) et indicateur du taux de couverture des charges annuelles ($\frac{\text{Recettes}}{\text{Charges}} \times 100$).

### 4.2. Livre des Comptes, Patrimoine & Simulateur « Et si ? »
- **Modèle en double prévisionnel & Simulateur pluriannuel non destructif :**
  - *Prévisionnel de Trésorerie :* suivi au centime près des flux d'encaissement et de décaissement réels (*« Ce que j'aurai sur mes comptes »*).
  - *Prévisionnel de Résultat & Patrimoine Net :* amortissements, décotes et intérêts d'emprunts (*« Ce que je vaudrai au total »*).
  - *Simulateur « Et si ? » (1 à 10 ans) :* comparaison de scénarios pluriannuels virtuels isolés des écritures réelles (avec curseur optionnel d'inflation à `0 %` par défaut).
- **Patrimoine en 4 poches, Quote-part & Placements unitaires :** Liquidités, Placements & Actifs financiers, Biens matériels & Immobiliers réévalués, Dettes & Emprunts résiduels. Chaque bien ou placement supporte une **quote-part de détention (`%`, `100 %` par défaut)** et, pour les placements, le choix entre **Solde global réévalué** ou **Suivi unitaire `Quantité × Valeur` hors-ligne** (quantités décimales autorisées, arrondi exact au centime et historique daté des valorisations).

### 4.3. Comptes Vacances & Séjours entre Amis
- **Solidarité et parts pondérées :** chaque participant dispose d'un coefficient ou d'une part personnalisée (adulte, enfant, présence partielle en jours).
- **Gestion des Dettes à postériori avec intérêts (multi-modalités) :**
  - *Calcul journalier exact au centime près :* formule $\text{Intérêts} = C \times t \times \frac{j}{365}$ ($C$ capital restant, $t$ taux annuel, $j$ jours réels écoulés) sans dérive flottante.
  - *Modalités d'amortissement flexibles :* mensualités fixes d'amortissement ou remboursement *in fine*.
  - *Supplément forfaitaire fixe :* montant forfaitaire convenu d'avance en substitution ou complément des intérêts.
  - *Avance multi-prêteurs :* dette unique ventilée solidairement entre plusieurs amis prêteurs avec montant/part nominative par prêteur.
  - *Remboursement anticipé partiel ou total :* recalcul instantané du capital restant dû et des intérêts futurs sans pénalité.
  - *Rappel doux d'échéance :* inscription automatique discrète de la date convenue dans l'agenda sans alerte agressive.
- **Valorisation des apports en nature réutilisables :**
  - *Crédit direct en euros :* valorisation brute injectée au pot commun comme une dépense avancée par l'apporteur.
  - *Barème unitaire paramétrable :* calcul automatique à l'unité (indemnité kilométrique pour trajet partagé, forfait par nuitée pour logement, forfait par jour pour matériel/véhicule).
  - *Abattement de coefficient de participation :* réduction ou exonération ciblée de la quote-part de l'hôte sur le poste concerné (ex. part hébergement = 0).
  - *Fiches modèles réutilisables (Annuaire des Ressources) :* mémorisation dans l'Annuaire d'équipements ou logements avec leur barème par défaut, réutilisables pour tout futur séjour.

---

## 5. Les 9 Vues d'Interface Cibles & Gabarits d'Export

1. **Vue Liste Hiérarchique (WBS) :** arborescence dépliable, filtres par colonnes, glisser-déposer sans poignée visible.
2. **Vue Journée Détaillée :** fil conducteur horaire, éléments de la journée et rappels en un coup d'œil.
3. **Vue Semaine par Colonnes :** grille temporelle 7 jours avec affichage simultané des agendas fusionnés et repérage couleur.
4. **Vue Planning Multi-Semaines :** vision synthétique des éléments multi-journées et des jalons.
5. **Vue Mois Calendrier :** cases journalières compactes avec indicateurs visuels de densité.
6. **Vue Année Thermique :** carte de chaleur et volume d'activité sur 12 mois.
7. **Vue Galerie & Collections :** affichage en cartes imagées pour les bibliothèques et inventaires d'objets.
8. **Vue Balance & Équité Financière :** matrice des soldes *« Qui doit quoi à qui »* et graphiques de dépenses.
9. **Vue Fusions Virtuelles Multi-Agendas :** superposition temporaire d'agendas choisis avec coloration personnalisée.
- **Rapports d'impression A4 :** paginés, aérés, conformes aux styles épurés de `REGLES_UI.md`.
- **Exports universels :** `.zip` (base locale + médias), `.xlsx` multi-onglets typé, `.csv`, `.ics` (iCalendar standard) et `.html` autonome 100 % hors-ligne (impression/PDF natif navigateur conservé).

---

## 6. Personnalisation Guidée des Thèmes & Occurrences Récurrentes (`Lot E.2.2` différé)

*Exécuté uniquement après validation complète des étapes en cours de `Nouveaux_Prompts.md` :*
- **Adaptation guidée des thèmes (`🎨 Thèmes de couleurs` / `menu-themes`) :** choix d'une **teinte d'accentuation / dominante** par thème (`Sombre`, `Clair`, `Léger`) avec dérivation automatique des fonds/bordures et garantie stricte de lisibilité WCAG AA (`REGLES_UI.md §2.2`), plus bouton *« Couleurs d'origine »*.
- **Couleur des occurrences d'éléments récurrents :** personnalisation libre **mémorisée séparément pour chaque thème** (`--color-recurrence-text`, `-border`, `-bg`), avec adaptation du contraste et réinitialisation en un clic.
- **Portée & Persistance durable :** réglage global à l'application (homogène entre agendas), conservé en table persistante et synchronisée (hors `localStorage` volatile) pour survivre aux mises à jour comme à la suppression/réinstallation de l'application.

---

## 7. Spécification Fonctionnelle — Annuaire Email (Lot A) & Passerelle Universelle `.ics` (Lot B)

Conformément à la directive de simplicité et de fiabilité (`REGLES_EVOLUTIONS.md §1.5`) et dans l'attente du déploiement complet des 4 régimes temporels (`E.3`) et des connecteurs de `E.4`, un **lot précurseur prioritaire** couvre deux volets complémentaires :

### 7.1. Volet A — Champ `Email` intégré en dur dans l'Annuaire des Personnes
- **Périmètre :** ajout complet de la saisie, de l'affichage et de la conservation du champ `email` (déjà prévu dans le type `Personne` sans rupture de schéma `STORAGE_SCHEMA_VERSION`) :
  - modale `#modal-personnes` : champ `<input type="email" id="personne-form-email">` avec validation douce non bloquante si format invalide, colonne **Email** dans le tableau des acteurs, réinitialisation propre sur « Vider » ;
  - persistance des brouillons non enregistrés (`formDraftPersistenceUi.ts`) incluant `email` ;
  - restitution lisible sur la fiche imprimable d'acteur (`generatePersonFicheInnerHtml`) lorsque l'email est renseigné.

### 7.2. Volet B — Passerelle Universelle d'Éléments vers Agendas Externes (`.ics`)
- **Principe sans API & compatibilité multi-fournisseurs :** génération 100 % locale et hors-ligne d'un fichier universel iCalendar (`.ics`, RFC 5545) importable dans Google Calendar, Apple Calendrier, Outlook, Thunderbird, Nextcloud, Proton Calendar, etc., **sans connexion API ni authentification supplémentaire**.
- **Sémantique côté agenda récepteur (Google / Apple / Outlook) & Mode hors-ligne :**
  - chaque élément exporté génère un événement `VEVENT` (compatible tous agendas externes, car Google Calendar importe les `.ics` uniquement comme événements et non dans Google Tasks) ;
  - si des destinataires (`ATTENDEE`) sont inclus, l'agenda récepteur de l'utilisateur les détecte automatiquement lors de l'import ; en mode avion ou hors-ligne, l'import local dans l'agenda s'effectue normalement et l'envoi réel des courriels d'invitation aux tiers est différé/proposé par le client agenda dès le retour du réseau.
- **Points d'entrée uniques (zéro texte visible, icône dédiée `73B`, `>= 44×44 px`, infobulle `title`) :**
  1. barre collante bleue de sélection multiple (`#selection-action-bar`, bouton `#btn-bulk-calendar-transfer`, à l'exclusion de `#modal-bulk-edit`) ;
  2. pied de la modale d'édition d'un élément (`#modal-element`, bouton `#btn-element-calendar-transfer`).
- **Contenu & Ergonomie de la modale dédiée (`#modal-calendar-transfer`) :**
  - *Résumé & éléments sans date :* décompte clair des éléments sélectionnés ; si certains n'ont pas de `date_prevue`, choix simple entre **Ignorer les éléments sans date** (par défaut) ou **Appliquer une date de repli**.
  - *Options de texte séparées (**toutes deux décochées par défaut**) :*
    - `[ ] Inclure la description` ;
    - `[ ] Inclure les notes de suivi` ;
    - *Règle de concaténation :* aucune cochée ➔ date + titre uniquement ; 1 cochée ➔ ce texte seul ; les 2 cochées ➔ `Description`, ligne de séparation `────────────────────`, `Notes de suivi`.
  - *Destinataires & Listes enregistrées (optionnel) :*
    - liste à cocher des contacts de l'Annuaire disposant d'un email (avec indication discrète si d'autres contacts n'ont pas encore d'email) ;
    - champ libre multi-adresses (plusieurs emails séparés par un espace, tolérant virgule/point-virgule) ;
    - **Listes enregistrées réutilisables et modifiables** (sélecteur + Enregistrer/Mettre à jour, Renommer, Supprimer) mémorisées dans `AppState.parametres` (sans écraser une liste tant que l'utilisateur ne valide pas la mise à jour).
  - *Strictement 2 actions de sortie fiables (suppression des modes fragiles `mailto:` et écriture SAF) :*
    1. **Télécharger le fichier (.ics)** *(bouton principal, toujours affiché, 100 % hors-ligne)* ;
    2. **Partager le fichier (.ics)** *(bouton secondaire, affiché uniquement lorsque l'appareil supporte `navigator.canShare({ files })`, masqué sinon selon `REGLES_UI.md §1.3`)*.

