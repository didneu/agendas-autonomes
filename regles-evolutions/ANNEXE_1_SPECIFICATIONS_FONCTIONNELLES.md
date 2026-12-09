# Annexe 1 — Spécifications Fonctionnelles & Métier Approfondies

> **RÔLE DE CE FICHIER (ANNEXE DU FICHIER MAÎTRE `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`) :**
> Ce document consigne l'ensemble des règles métier détaillées, les 7 archétypes d'agendas universels, les 4 régimes temporels, les modèles mathématiques d'arbitrage (Voilier, Comptes entre amis, Livre des comptes) et les spécifications d'affichage et d'export.
> **Plafond strict de volumétrie :** ce document doit demeurer sous le plafond de **400 lignes**.

---

## 1. Les 7 Archétypes d'Agendas Universels

L'application évolue d'une structure uniforme vers 7 archétypes spécialisés partageant le même socle de données :

1. **Agenda Rendez-vous & Événements :** gestion horaire fine (heure de début, heure de fin, durée), rappels programmables, alarme de début, détection de conflits horaires inter-agendas et vue journalière / hebdomadaire détaillée.
2. **Agenda Bibliothèque, Objets & Archives :** gestion de collections (livres, disques, dossiers, pièces de collection, outillage), scan de codes-barres ISBN/EAN hors-ligne via la caméra, statut de disponibilité, et module natif de Prêts & Emprunts rattaché à l'Annuaire.
3. **Carnet d'Idées, Notes & Veille :** capture rapide d'éléments textuels, mémos vocaux, liens documentaires, étiquettes libres, sans contrainte temporelle initiale, avec bouton de conversion immédiate vers un autre agenda (« Promouvoir vers Rendez-vous ou Projet »).
4. **Agenda Projets & Suivi d'Actions :** décomposition hiérarchique WBS illimitée (`parentId`), dépendances antécédent/successeur légères, priorités, statuts configurables et jalons d'avancement.
5. **Livre des Comptes & Patrimoine :** écritures financières en double prévisionnel (trésorerie vs résultat net), modèle des 4 axes analytiques, ventilation multi-poches de patrimoine et suivi de valeur des biens.
6. **Comptes Vacances & Séjours entre Amis :** répartition équitable des dépenses partagées, gestion des apports matériels/nature, parts pondérées et calcul d'équité avec gestion des dettes à postériori avec/sans intérêts.
7. **Agenda Santé & Suivi Périodique :** récurrences cycliques, suivi de constantes, prises de rendez-vous médicaux et archivage d'ordonnances/comptes-rendus médicaux chiffrés dans le coffre-fort local.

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

---

## 4. Modèles Fonctionnels Approfondis des Cas Complexes

### 4.1. Le cas du Voilier — Modèle des 4 facettes analytiques
Pour résoudre les interrogations de rattachement multicritères soulevées par le développeur (ex. *une dépense liée à un voilier relève-t-elle des loisirs, des transports ou d'un bien d'investissement ?*), le système sépare strictement 4 facettes indépendantes :
1. **Nature économique de l'écriture :** nature intrinsèque de l'opération (*Entretien, Assurance, Carburant, Amortissement, Achat d'actif, Taxe portuaire*).
2. **Bien / Actif rattaché :** lien direct avec l'objet physique (*Voilier « Éole »*).
3. **Domaines de vie hérités du bien :** le bien porte en lui-même ses rattachements (*Loisirs* + *Transports maritimes*). Les rapports globaux évitent le double comptage en consolidant par Nature ou par Bien.
4. **Régime fiscal / finalité & Rendement net :** marquage *Usage Privé pur* vs *Mise en location / Activité rémunératrice* avec calcul automatisé du rendement locatif net ($\text{Rendement Net} = \text{Recettes locatives perçues} - \text{Charges réelles directes}$ incluant entretien, assurance, port/frais, amortissement) et indicateur du taux de couverture des charges annuelles ($\frac{\text{Recettes}}{\text{Charges}} \times 100$) pour évaluer si l'exploitation locative compense les coûts sans altérer l'usage plaisir.

### 4.2. Livre des Comptes & Patrimoine
- **Modèle en double prévisionnel :**
  - *Prévisionnel de Trésorerie :* suivi au centime près des flux d'encaissement et de décaissement réels pour anticiper le solde bancaire au jour le jour.
  - *Prévisionnel de Résultat & Enrichissement :* prise en compte des amortissements, décotes des biens matériels et intérêts d'emprunts pour calculer la variation réelle du Patrimoine Net.
- **Patrimoine en 4 poches :** Liquidités, Placements & Actifs financiers, Biens matériels & Immobiliers réévalués, Dettes & Emprunts résiduels. Prise en charge du champ *« Quote-part de détention (%) »* pour les détentions en couple ou indivision.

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
- **Exports universels :** `.zip` (base locale + médias), `.xlsx` multi-onglets typé, `.csv`, `.ics` (iCalendar standard) et `.pdf` vectoriel.
