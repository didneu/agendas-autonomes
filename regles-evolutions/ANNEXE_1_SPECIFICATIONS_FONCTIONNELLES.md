# Annexe 1 — Spécifications Fonctionnelles & Métier Approfondies

> **RÔLE DE CE FICHIER (ANNEXE DU FICHIER MAÎTRE `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`) :**
> Ce document consigne l'ensemble des règles métier détaillées, les 56 archétypes de Carnets universels (28 Grand public + 28 Petites entreprises), les 4 régimes temporels, les modèles mathématiques d'arbitrage (Voilier, Comptes entre amis, Livre des comptes) et les spécifications d'affichage et d'export.
> **Gouvernance :** sans plafond global de lignes (`REGLES_EVOLUTIONS.md §1.3`). Lire intégralement toute section marquée `[Transversal]` applicable au contexte ainsi que chaque section dont la `Portée` correspond au besoin.

---

## Table des matières

- **1. Les 56 Archétypes de Carnets Universels (28 Grand public + 28 Petites entreprises)** — *Portée : distinction Modèle d'usine vs Carnet utilisateur, catalogue complet des 56 modèles de Carnets en 2 volets et présentation par onglets*
  - 1.1. Volet « Particuliers & Famille » (modèles 1 à 28 : RDV, bibliothèque, notes, projets, comptes, amis, santé, petites annonces, locations, entretien, abonnements, fêtes, cuisine, courses, garanties, jardin, habitudes, valises, voyages, animaux, cadeaux, ménage, apprentissage, sport, cave, garde alternée, congés, bénévolat)
  - 1.2. Volet « Petites entreprises, Artisans & Indépendants » (modèles 29 à 56 : chantiers, stock atelier, devis/factures, flotte, éditorial, RDV clientèle, commandes sur-mesure, gîtes, SAV, marchés, prospects, fournisseurs, sous-traitants, équipe, forfaits d'heures, HACCP, EPI, formations, échéances TPE, notes de frais, dépôt-vente, lots prod., livrables photo, contrats entretien, conciergerie, livraisons, bons cadeaux, sinistres)
- **2. Les 4 Régimes Temporels Transversaux** — *`[Transversal]` Portée : créneaux horaires stricts, journées entières, périodes multi-journées et fiches intemporelles sans date*
- **3. Interactions et Maillage Inter-Carnets** — *Portée : mécanismes transversaux partagés entre Carnets, liens croisés, règles statuts/états et regroupements de conception*
  - 3.1. Gestion native des Prêts & Emprunts — *Portée : suivi d'objets prêtés/empruntés lié à l'Annuaire et rappels de restitution*
  - 3.2. Maillage d'éléments et références croisées (« Liens transversaux ») — *`[Transversal]` Portée : fiches parent/enfant et ponts cliquables entre Carnets différents*
  - 3.3. Détection préventive des chevauchements horaires — *`[Transversal]` Portée : alerte douce non bloquante en cas de conflit horaire inter-Carnets*
  - 3.4. Transformateur et transfert d'éléments inter-types / inter-Carnets — *Portée : conversion en 1 clic d'une note ou d'un objet vers un rendez-vous ou un projet, et copie/déplacement vers un autre Carnet avec préparation préalable des champs et briques*
  - 3.5. Scan de codes-barres 100 % hors-ligne — *Portée : lecture ISBN/EAN locale par caméra pour inventaires et stocks*
  - 3.6. Séparation « Statuts système » / 1er Module indépendant « États personnalisés » — *`[Transversal]` Portée : 7 statuts système verrouillés (`Activé`, `Nouveau`, `En attente`, `Bloqué`, `Reporté`, `Terminé`, `Supprimé`), états libres utilisateur, modèles, badges, récurrences*
  - 3.7. Boucle bidirectionnelle `Cuisine ⇄ Listes de Courses` & Connecteurs gratuits non figés — *Portée : passerelle frigo/recettes/courses et propositions web optionnelles*
  - 3.8. Notice explicative particulière de chaque template d'archétype — *`[Transversal]` Portée : fiche d'accueil à la première ouverture et notices HTML autonomes*
  - 3.9. Regroupement n°3 — Pivot Central de Convergence & 6 Bassins de Ponts Inter-Carnets — *Portée : socle d'agenda central et 6 groupes d'échanges fonctionnels entre Carnets*
  - 3.10. Regroupements Complémentaires de Conception (`n°4 à n°7`) — *Portée : gabarits d'écran, confidentialité/valeur probante, capteurs terrain et 4 vagues de priorité*
- **4. Modèles Fonctionnels Approfondis des Cas Complexes** — *Portée : règles métier et formules exactes des cas financiers, matériels et collectifs*
  - 4.1. Le cas du Voilier — Modèle des 4 facettes — *Portée : poste unique comptable, étiquettes/biens hérités sans double comptage et rendement locatif net*
  - 4.2. Livre des Comptes, Patrimoine & Simulateur « Et si ? » — *Portée : 4 poches, quote-part `%`, quantité × valeur et simulation pluriannuelle 1–10 ans non destructive*
  - 4.3. Comptes Vacances & Séjours entre Amis — *Portée : répartition équitable, dettes avec calcul d'intérêt journalier exact, remboursement anticipé et apports en nature*
- **5. Les 9 Vues d'Interface Cibles, Écran d'Accueil & Gabarits d'Export** — *Portée : écran d'accueil au premier lancement, vues calendaires/listes/inventaires, impressions A4 et exports HTML autonome, `.xlsx`, `.zip`*
- **6. Personnalisation Guidée des Thèmes & Occurrences Récurrentes (`Lot E.2.2`)** — *Portée : couleurs par teinte d'accentuation, contraste automatique et mémorisation des occurrences par thème*
- **7. Spécification Fonctionnelle — Annuaire Email (`Lot A`) & Passerelle Universelle `.ics` (`Lot B`)** — *Portée : lot précurseur d'invitations et de transfert vers agendas externes sans API (reporté au `Palier 3B`)*
  - 7.1. Volet A — Champ `Email` intégré en dur dans l'Annuaire — *Portée : saisie, validation douce, tableau, brouillons et fiche imprimable de `#modal-personnes`*
  - 7.2. Volet B — Passerelle Universelle vers agendas externes (`.ics`) — *Portée : export RFC 5545, icône `73B`, notes décochées par défaut, listes de destinataires, Télécharger et Partager `.ics`*
- **8. Création Libre de Carnets, Champs Utiles (Médias & Capteurs) & Futur Mode « Expert »** — *Portée : séparation Mode Simple (version standard) vs Mode Expert (`Jalon E.7`), palette des 12 champs utiles, multi-médias dont audio, capteurs matériels PWA/APK et Studio de Modules & Formules déclaratifs*
  - 8.1. Mode « Simple » (version standard) : Carnets sur-mesure, Modèles personnels & 12 Champs utiles — *Portée : création guidée, 12 types de champs atomiques, choix simples d'affichages et sauvegarde en `UserBlueprint`*
  - 8.2. Mode « Expert » (`Jalon E.7`) : Studio de Carnet Avancé, Modules Déclaratifs & Formules sans code — *Portée : formulaires multi-sections/conditionnels, multi-vues nommées, compteurs KPI, `UserModuleDefinition`, formules/agrégations AST, règles bornées, gabarits HTML et partage JSON*
  - 8.3. Multi-Médias (dont Audio & Vidéo) & Capteurs Matériels de l'Appareil (PWA vs `.apk` Capacitor) — *Portée : formats médias supportés, cartographie des capteurs disponibles selon plateforme, consentement explicite et repli manuel garanti*

---

## 1. Les 56 Archétypes de Carnets Universels (28 Grand public + 28 Petites entreprises)

Conformément à la règle d'accessibilité universelle sans jargon ERP (`REGLES_EVOLUTIONS.md §1.5`), au cadre de non-redondance des briques ([`ANNEXE_2 §6`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)) et au sélecteur en **2 onglets + filtre rapide** ([`REGLES_UI.md §5.2`](./REGLES_UI.md)), chaque modèle d'usine (**Template d'archétype**, immuable dans le catalogue) instancie librement un ou plusieurs **Carnets utilisateur** (librement renommables et personnalisables en titre, icône, couleur et briques actives — par exemple plusieurs Carnets distincts issus du même modèle `#1`). Les 56 archétypes sont classés ci-dessous selon le **Regroupement n°1 (par public / UI)**, mappés techniquement selon le **Regroupement n°2 (10 Briques fonctionnelles, [`ANNEXE_2 §6.4`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md))** et structurés transversalement selon les **Regroupements n°3 à n°7 (bassins de ponts, gabarits, confidentialité, capteurs et 4 vagues, `§3.9`–`§3.10`)**. *Statut de cadrage : base de travail complète à approfondir template par template en Phase 3–4 avant développement.*

### 1.1. Volet « Particuliers & Famille » (1 à 28)

1. **Carnet d'échéances (Réincarnation du modèle historique) :** suivi d'éléments structurés et datés (date unique d'échéance sans grille horaire), arborescence hiérarchique WBS illimitée, priorités, statuts, récurrences, adaptable à tout type de suivi d'actions personnelles ou professionnelles.
2. **Bibliothèque, Objets & Collections Familiales :** inventaire de livres, disques, outillage ou collections, scan de codes-barres ISBN/EAN sans réseau par la caméra, et module de Prêts & Emprunts rattaché à l'Annuaire.
3. **Idées, Notes & Pense-bête :** capture rapide de mémos texte, notes vocales et listes d'envies sans contrainte de date, convertible en 1 clic vers un rendez-vous ou une action.
4. **Projets Personnels, Bricolage & Chantiers de la Maison :** découpage simple en sous-éléments hiérarchiques (`parentId`), étapes clés, photos d'avancement et suivi pas à pas des travaux.
5. **Livre des Comptes du Foyer & Patrimoine Simple :** finances personnelles accessibles (trésorerie disponible, dépenses récurrentes, épargne, valeur estimée des biens du foyer).
6. **Vacances, Sorties & Comptes entre Amis :** répartition équitable des dépenses partagées, valorisation simple des apports en nature (voiture, hébergement, matériel) et règlement des dettes amicales.
7. **Santé & Suivi Médical Familial (Coffre Chiffré) :** prises médicamenteuses, renouvellement d'ordonnances, relevés de constantes (tension, poids) et stockage sécurisé des ordonnances.
8. **Achats & Ventes en Ligne / Petites Annonces (LeBonCoin, Vinted, Brocante, Neuf/Occasion) :** cycle complet de bout en bout pour particuliers (*1. Annonce/Recherche ➔ 2. Contact acheteur/vendeur ➔ 3. Accord & Paiement ➔ 4. Colis expédié avec n° de suivi ➔ 5. Réception & Transaction validée*), prix convenu, frais de port et photos de l'état de l'objet.
9. **Locations & Prêts de Biens entre Particuliers (Vacances, Véhicules, Matériel) :** suivi bi-directionnel immédiat (*« Je mets en location »* ou *« Je prends en location »*), option de gratuité totale (prêt gracieux entre proches), module d'**États** adapté (*Proposition ➔ Réservé ➔ En cours ➔ Restitué ➔ Clôturé*), dates de séjour multi-journées (`date_debut` ➔ `date_fin`), calcul automatique du solde restant dû (Loyer total − Acompte versé), suivi de la caution et photos de l'état des lieux d'entrée/sortie.
10. **Entretien de la Maison & des Véhicules :** rappels hybrides temps / compteur (vidange auto à X km ou 12 mois, contrôle technique, révision chaudière, ramonage, factures d'artisans).
11. **Abonnements & Contrats du Foyer :** suivi des charges fixes (téléphonie, streaming, assurances, énergie), coût annuel consolidé et alerte 1 mois avant la date limite de résiliation.
12. **Fêtes, Cérémonies & Événements Familiaux :** compte à rebours jusqu'au jour J (mariage, anniversaire, cousinade), déroulé minute par minute du jour J et liste des intervenants/convives.
13. **Cuisine, Repas de la Semaine & Anti-Gaspi (Garde-manger / Congélateur) :** créneaux Midi/Soir, alertes de péremption (`À finir vite`), stock frigo/congélateur, matching 100 % hors-ligne sur les recettes déjà enregistrées + bouton de proposition de **recettes sur Internet** avec les ingrédients disponibles.
14. **Listes de Courses — par Types de Courses & par Magasins :** double classement instantané par **Magasin / Enseigne** et par **Type de courses / Rayon**, quantité + unité, favoris habituels en 1 tap et mode Caddie au pouce synchronisable, relié en aller-retour à l'archétype Cuisine (§3.7).
15. **Garanties, Factures SAV & Démarches Administratives / Litiges :** tickets/factures datés, calcul automatique de fin de garantie, journal des échanges et compteur de jours sans réponse pour les relances.
16. **Potager, Jardin & Soin des Plantes d'Intérieur :** suivi biologique saisonnier (semis, arrosage, rempotage, taille, récolte, hivernage), luminosité + option de **pré-remplissage automatique d'une fiche plante sur Internet** à partir de sa dénomination ou d'une photo.
17. **Habitudes, Rythme de Vie & Petits Défis Personnels :** suivi de régularité hebdomadaire sans culpabilité, séries réussies et bouton *« Pause / Vacances »*.
18. **Valises, Trousses & Checklists Réutilisables :** listes par contenant/sac réinitialisables en 1 clic avant chaque départ et rappel de péremption des trousses d'urgence.
19. **Voyages, Road-trips & Itinéraires Multi-Étapes :** étapes chronologiques multi-fuseaux horaires, titres de transport/QR accessibles hors-ligne et budget prévisionnel *(ponts `#18` Valises, `#1` RDV, `#6` Amis)*.
20. **Animaux de Compagnie & Suivi Vétérinaire :** fiches multi-animaux (puce, poids, vaccins/vermifuges cycliques, rations et consignes pet-sitter) *(ponts `#1` RDV, `#14` Courses, `#5` Comptes)*.
21. **Cadeaux, Attentions & Mémoire Anti-Doublon :** matrice Personne × Occasion verrouillable par PIN, pipeline *Idée ➔ Acheté ➔ Emballé ➔ Offert* et historique anti-doublon inter-années *(ponts `Annuaire`, `#12` Fêtes)*.
22. **Ménage, Rangement & Corvées Tournantes (Foyer / Colocation) :** rotation automatique équitable entre personnes par pièce/zone et bilan hebdomadaire équilibré *(ponts `#14` Courses, `#36` Gîtes)*.
23. **Apprentissage, Langues & Révisions Espacées :** planification automatique par intervalles croissants (`J+1`, `J+3`, `J+7`, `J+21`, `J+60`), cartes recto-verso et niveau de maîtrise *(ponts `#2` Bibliothèque, `#1` RDV)*.
24. **Sport, Entraînements & Usure d'Équipement :** séries, répétitions, allures, records personnels, minuteur de repos local et compteur km d'usure matériel *(ponts `#7` Santé, `#10` Renouvellement)*.
25. **Cave à Vin, Bocaux & Stock Longue Durée (Maturité FIFO) :** fenêtres d'apogée (*À garder ➔ Apogée ➔ À finir*), emplacement casier/étagère et décrémentation en 1 tap *(ponts `#13` Cuisine, `#12` Fêtes)*.
26. **Garde Alternée, Vie Scolaire & Coordination Familiale / Aidants :** alternance asymétrique + vacances scolaires et fiches de transmission parent/aidant *(ponts `#1` Calendrier, `#18` Sacs, `#7` Santé, `#6` Partage frais)*.
27. **Congés, RTT, Heures Supplémentaires & Ponts Optimisés :** compteurs de soldes en jours/heures et suggestion automatique des ponts optimisés autour des jours fériés *(ponts `#1` Calendrier, `#19` Voyages)*.
28. **Bénévolat, Association & Planning de Permanences :** créneaux d'engagement avec jauge de places disponibles et suivi des adhésions/cotisations *(ponts `Annuaire`, `.ics`, `#5` Comptes)*.

### 1.2. Volet « Petites entreprises, Artisans & Indépendants » (29 à 56)
29. **Interventions, Dépannages & Fiches Chantier Clients :** heure début/fin réelle vs prévue, photos Avant/Après, pièces posées et récapitulatif client HTML imprimable *(ponts `Annuaire`, `.ics`, `#30` Stock, `#31` Devis)*.
30. **Stock d'Atelier, Camionnette & Réapprovisionnement sur Seuils :** quantité consommable, seuil d'alerte mini, emplacement bac/camionnette et scan EAN entrée/sortie *(ponts `#29` Chantiers, `#40` Fournisseurs)*.
31. **Devis, Factures & Relances Clients TPE (Simple, sans usine comptable) :** pipeline *Demande ➔ Devis ➔ Acompte ➔ Réalisé ➔ Facture ➔ Payée*, compteur de retard et document A4 HTML *(ponts `#29`, `#5` Comptes, `#56` Litiges)*.
32. **Flotte de Véhicules & Matériel Partagé d'Équipe :** réservation anti-double-affectation entre équipiers, relevé km/heures et signalement de panne *(ponts `#10` Entretien, `#1` Calendrier, `#48` Indemnités km)*.
33. **Calendrier Éditorial, Contenus & Communication Locale :** pipeline *Idée ➔ Rédaction ➔ Visuels ➔ Programmé ➔ Publié* multi-supports et recyclage saisonnier *(ponts `#3` Idées, `#29` Photos chantiers)*.
34. **Prises de RDV Clientèle & Fiches Habitudes (Salon, Cabinet, Bien-être) :** durée par prestation, temps tampon nettoyage/désinfection, préférences client et relance de retour à X semaines *(ponts `Annuaire`, `.ics`)*.
35. **Commandes Sur-Mesure & Fabrications Atelier :** cotes/personnalisation/allergènes, date butoir de retrait, acompte versé et suivi *Atelier ➔ Finitions ➔ Prêt à retirer ➔ Remis* *(pont `#31` Factures)*.
36. **Gîtes, Chambres d'Hôtes & Meublés :** calendrier multi-hébergements sans chevauchement, battement automatique de ménage (`#22`), calcul de taxe de séjour et arrivée autonome *(ponts `#22`, `#5` Comptes)*.
37. **SAV Comptoir, Réparations & Matériel de Courtoisie :** ticket de dépôt client, panne déclarée, attente pièce, prêt d'un appareil de remplacement et avis de mise à disposition *(ponts `#2` Prêts, `Annuaire`)*.
38. **Marchés, Foires, Salons & Ventes Éphémères :** calendrier d'emplacements avec n° de place, redevance, météo prévue, checklist chargement stand (`#18`) et rentabilité nette par marché *(ponts `#18`, `#5` Comptes)*.
39. **Prospects, Demandes Entrantes & Bouche-à-Oreille :** pipeline commercial doux avant devis (*Premier contact ➔ Visite calée ➔ Relance J+7 ➔ Converti / Sans suite*) et suivi d'apporteur d'affaires *(ponts `Annuaire`, `#31`)*.
40. **Fournisseurs, Commandes Réassort & Comparatif Délais/Prix :** franco de port, délais réels constatés, historique des prix unitaires et contrôle de réception partielle *(ponts `#30` Stock, `#5` Comptes)*.
41. **Sous-Traitants & Coordination Inter-Corps de Métier :** enchaînement et dépendance bloquante entre intervenants d'un même chantier, plus validité des attestations *(ponts `Annuaire`, `#29`)*.
42. **Planning d'Équipe, Astres & Remplacements :** répartition des plages d'ouverture, tours de garde/astreinte rémunérés et repos compensateurs pour petite équipe *(ponts `#1` Calendrier, `#27`)*.
43. **Pointage & Forfaits d'Heures Prépayés :** chronomètre local ou saisie par tranches sur enveloppes prépayées (`X h / forfait`), alerte à 80 % et justificatif vers facture *(pont `#31`)*.
44. **Traçabilité Hygiène, Chaîne du Froid & Nettoyage (HACCP simplifié) :** relevés horodatés de températures frigo/congélateur, DLC d'ouverture et fiches de désinfection signables pour contrôle sanitaire.
45. **Sécurité, Équipements de Protection (EPI) & Habilitations :** échéances CACES, SST, extincteurs, harnais et vérifications réglementaires avec alerte d'interdiction d'emploi si expiré.
46. **Formations, Ateliers & Suivi des Participants :** sessions datées avec jauge d'inscrits/liste d'attente, feuille d'émargement HTML imprimable et attestation de présence *(ponts `Annuaire`, `.ics`)*.
47. **Échéances Fiscales, Sociales, Assurances & Baux TPE :** calendrier TVA, URSSAF, CFE, RC Pro, décennale et loyers avec estimation de provision à mettre de côté *(pont `#5` Trésorerie)*.
48. **Notes de Frais, Indemnités Kilométriques & Export Comptable :** photo rapide du ticket terrain, ventilation HT/TVA simple, barème km véhicule (`#32`) et lot mensuel prêt pour le comptable *(ponts `#32`, `#5`)*.
49. **Dépôt-Vente, Consignation & Rétrocession Créateurs :** suivi des articles confiés, taux de commission, état vendu/invendu et bordereau de reversement périodique *(ponts `Annuaire`, `#5`)*.
50. **Lots de Production, Récoltes & Artisanat Alimentaire :** numéros de lots de production/récolte, rendement par parcelle/ruche/fournée et calibrage pour vente directe *(ponts `#38` Marchés, `#44` Traçabilité)*.
51. **Tournages, Séances Photo & Livraison de Livrables :** repérage, autorisation d'image, checklist matériel (`#18`), suivi *Tri ➔ Retouche ➔ Galerie envoyée ➔ Archivé* et échéance sauvegarde *(ponts `#18`, `#31`)*.
52. **Contrats d'Entretien & Maintenance Clientèle Récurrents :** portefeuille de contrats payés par les clients (visites trimestrielles/annuelles), génération automatique de la prochaine visite et reconduction *(ponts `#29`, `#31`)*.
53. **Tournées de Nettoyage & Conciergerie Multi-Sites :** tournée par adresse avec codes d'accès/boîte à clés en coffre chiffré, checklist du site et signalement incident avec photo *(ponts `#22`, `#36`)*.
54. **Livraisons Locales, Tournées & Emballages Consignés :** ordre de passage par secteur, créneau promis, preuve de dépôt (photo/nom) et suivi des bacs/emballages consignés *(pont `#35`)*.
55. **Bons Cadeaux, Avoirs & Fidélité Locale :** suivi des bons émis (n°, solde restant, date d'expiration) et opérations promotionnelles locales sans logiciel de caisse lourd *(pont `#5` Comptes)*.
56. **Réclamations Clients, Sinistres & Litiges Assurance Pro :** ouverture de dossier SAV/sinistre client, chronologie horodatée, photos constat, suivi expertise et avoir/geste accordé *(ponts `#31`, `Annuaire`)*.

---

## 2. Les 4 Régimes Temporels Transversaux

Chaque élément peut adopter l'un des 4 régimes temporels ci-dessous, quel que soit le Carnet d'appartenance :

1. **Horaire strict :** date et créneau horaire définis (`YYYY-MM-DD HH:mm` ➔ `HH:mm`), avec calcul de durée en minutes et détection des chevauchements.
2. **Journée entière :** actif sur une date donnée du matin au soir, sans heure bloquante (ex. anniversaire, fête, jalon quotidien).
3. **Multi-journées :** élément s'étendant sur une plage de dates consécutives (`date_debut` ➔ `date_fin`), matérialisé par une barre continue sur les vues calendriers (ex. vacances, congrès, chantier).
4. **Intemporel (sans date) :** élément conservé en réserve ou en liste thématique, positionnable dans le temps par simple glisser-déposer sur le calendrier.

---

## 3. Interactions et Maillage Inter-Carnets

### 3.1. Gestion native des Prêts & Emprunts
- Tout élément d'un Carnet *Bibliothèque / Objets* peut être marqué comme **Prêté** ou **Emprunté**.
- Liaison directe avec une fiche de la **Table des Ressources / Annuaire des Personnes** (*« Prêté à : Marc D. — Date limite de restitution : 15/12/2026 »*).
- L'échéance de restitution apparaît automatiquement dans la vue fusionnée de l'utilisateur à la date prévue avec un rappel visuel, sans double saisie.

### 3.2. Maillage d'éléments et références croisées (« Liens transversaux »)
- Possibilité d'associer un élément d'un Carnet donné à un ou plusieurs éléments d'autres Carnets (*ex. un Rendez-vous « RDV Notaire » lié à un élément de Idées « Questions succession » et à une Archive « Titre de propriété »*).
- Un clic sur la puce de référence croisée ouvre directement la fiche liée dans son Carnet respectif.

### 3.3. Détection préventive des chevauchements horaires
- Lors de la saisie d'un créneau horaire dans un Carnet actif, l'application vérifie en local les autres Carnets ouverts et affiche un avertissement discret non bloquant en cas de collision (*« Conflit détecté : Dentiste (14h00–14h45) dans Agenda Perso »*).

### 3.4. Transformateur et transfert d'éléments inter-types / inter-Carnets
- Commande *« Transférer / Convertir vers… »* permettant de transformer une note rapide en rendez-vous horaire ou en élément de projet sans perte de métadonnées, descriptions ou médias attachés.
- **Copie ou déplacement vers un autre Carnet (`Copier / Déplacer`) :** lorsque les éléments effectivement sélectionnés (descendance incluse) utilisent des données d'une brique absente du Carnet de destination, l'utilisateur en est informé avec choix pré-coché d'activer cette brique et de créer ses champs/tables manquants **avant** le transfert, afin que le Carnet de destination gère intégralement ces données à son ouverture suivante (contrat générique des briques détaillé dans l'Annexe 2 Architecture Technique [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md §6.1`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)).

### 3.5. Scan de codes-barres 100 % hors-ligne
- Intégration de l'API navigateur native `BarcodeDetector` (avec repli local Wasm léger) pour lire les codes ISBN / EAN via la caméra sans connexion internet et pré-remplir les fiches d'inventaire.

### 3.6. Séparation « Statuts système » / 1er Module indépendant « États personnalisés »
- **Socle permanent des 7 Statuts système (hors modules) :** présents en permanence dans tous les Carnets avec gestion complète conservée dans `#modal-parametres` : **`Activé`** *(ex-`Active`)*, **`Nouveau`** *(création vocale micro)*, **`En attente`**, **`Bloqué`** *(ex-`Blocage`)*, **`Reporté`**, **`Terminé`**, **`Supprimé`**. Aucun repli si un élément est créé directement à `Terminé` ou `Supprimé` ; les occurrences récurrentes conservent toujours le statut présent de l'élément source (statut avant cochage lors de la complétion).
- **1er Module indépendant sélectionnable « États personnalisés » (`Sélection de modules`) :**
  - *Usage universel et liberté totale :* étapes d'avancement ou états matériels (`cassé`, `réparable`, `disparu`, `neuf`, `emballé`, etc.) — **aucun état n'est verrouillé**.
  - *Modèles prêts à l'emploi + Modèle `Vierge` :* Standard, Achats & Ventes entre particuliers, Prêts & Locations, État matériel & Entretien, et un modèle **`Vierge`** enrichissable de zéro ; double confirmation avant modification/fusion/suppression si un modèle existait déjà.
  - *Affichage sobre :* badge d'état affiché **juste à gauche du badge de statut** (zéro encombrement de la ligne 1, zéro interaction rapide tactile/clic sur le badge).
  - *Cycle de vie par Carnet :* à l'ouverture ou l'import d'un ancien Carnet contenant des libellés ou données d'une brique non encore sélectionnée, l'utilisateur est averti avant récupération avec proposition pré-cochée de resélectionner la brique et choix individuel par brique ; toute brique laissée décochée entraîne une perte définitive de ses données (considérées comme obsolètes) après **double confirmation**. À la désélection volontaire, **double confirmation** puis purge totale remettant le Carnet sans aucune trace dans l'état exact où il n'aurait jamais reçu le module, sans toucher aux Statuts système ni aux autres briques actives (cadre technique général des briques dans l'Annexe 2 [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md §6.1`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)).
  - *Propriétés financières :* les notions de *solde restant dû* et de *gratuité totale* restent propres aux archétypes financiers et transactionnels (Comptes `#5`, Amis `#6`, Occasion `#8`, Locations `#9` et équivalents TPE `#31`, `#35`, `#36`, `#48`, `#49`, `#55`) et ne font pas partie de ce module.

### 3.7. Boucle bidirectionnelle `Cuisine ⇄ Listes de Courses` & Connecteurs gratuits non figés
- **Aller-retour `Cuisine ⇄ Courses` :** *Sens 1 (`Cuisine ➔ Courses`)* envoie les ingrédients manquants (quantité + unité) vers le Carnet Listes de Courses ; *Sens 2 (`Courses ➔ Cuisine`)* à la clôture du caddie réapprovisionne automatiquement l'inventaire Cuisine pour les rayons alimentaires configurés, y compris les nouveaux produits ajoutés librement en magasin.
- **Connecteurs Internet gratuits, optionnels et non figés (`Cuisine` & `Plantes`) :** matching 100 % hors-ligne sur les données locales ; en ligne, annuaire de sources ouvertes gratuites et connecteur photo optionnel (type *Pl@ntNet*) configurables, ordonnables et modifiables par l'utilisateur avec bascule automatique et mise en cache locale à vie.

### 3.8. Notice explicative particulière de chaque template d'archétype
- Tout archétype proposé sous forme de template embarque sa propre notice claire présentée automatiquement à la **1ʳᵉ ouverture** (avec option *« Ne plus afficher automatiquement »*).
- Dans le **Menu Principal ➔ section `Documentation`** (au même endroit que `Mode d'emploi complet (HTML)`, précaché hors-ligne et ouvert dans un nouvel onglet), l'utilisateur accède à l'**ensemble des notices HTML autonomes de tous les archétypes disponibles** (avec mise en avant de l'archétype actif) pour découvrir librement toutes les possibilités de l'application.

### 3.9. Regroupement n°3 — Pivot Central de Convergence & 6 Bassins de Ponts Inter-Carnets
S'appuyant sur le **Magasin Canonique Indépendant du Code** (`records`, `links`, `spaces` / `shared_catalogs`, `facets.<brique_id>`, sans silo entre Carnets — [`ANNEXE_2 §2`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)), les 56 archétypes échangent leurs données sans double saisie autour d'un **Pivot Central** et de **6 Bassins fonctionnels** :
- **Pivot Central de Convergence *(+ `Annuaire` & `.ics` transversaux)* :**
  - *Temps (`#1` Carnet d'échéances & Calendriers fusionnés) :* lecture directe de toutes les dates/échéances émises par les autres Carnets (`#2`, `#20`, `#23`, `#29`, `#34`, `#36`, `#46`, `#47`, `.ics`).
  - *Argent (`#5` Livre des Comptes & Trésorerie) :* consolidation sans double comptage de tous les flux financiers (`#8`, `#9`, `#11`, `#19`, `#28`, `#31`, `#38`, `#40`, `#48`, `#49`, `#55`).
  - *Sas d'entrée (`#3` Idées, Notes & Pense-bête) :* capture rapide convertible en 1 clic vers tout autre Carnet (`#4`, `#13`, `#21`, `#33`, `#39`).
- **Les 6 Bassins de Ponts Inter-Carnets :**
  1. *Flux Matières, Consommation, DLC & Réassort :* Foyer (`#16` Potager ➔ `#13` Cuisine ⇄ `#14` Courses ; `#25` Cave FIFO ⇄ `#13` / `#12` ; `#20` Animaux & `#22` Ménage ➔ `#14`) et TPE (`#50` Lots prod. ➔ `#44` HACCP / `#38` Marchés / `#54` Livraisons ; `#30` Stock Atelier ⇄ `#40` Fournisseurs ➔ `#29` / `#35` / `#37`).
  2. *Chaîne Commerciale & Prestation Clientèle :* `#39` Prospects ➔ `#31` Devis ➔ (`#29` Chantiers / `#35` Sur-Mesure / `#43` Heures / `#51` Photo) ➔ `#31` Factures ➔ `#5` Comptes *(repli `#37` SAV / `#56` Litiges Pro)* ; plus `#41` Sous-Traitants ⇄ `#29`, `#52` Contrats ➔ `#29`, `#33` Éditorial ⇄ `#29`/`#51`.
  3. *Biens Physiques, Flotte, Usure & Checklists :* `#2` Objets ⇄ `#9` Locations / `#37` Courtoisie / `#49` Dépôt-Vente ; `#10` Entretien ⇄ `#32` Flotte ➔ `#48` Indemnités Km *(+ `#24` Usure sport, `#45` EPI)* ; `#18` Valises/Checklists ➔ `#19` Voyages, `#26` Sacs garde, `#38` Stand marchés, `#51` Sac photo.
  4. *Foyer, Séjours, Famille & Coordination Humaine :* `#12` Fêtes ⇄ `#21` Cadeaux / `#13` Cuisine / `#25` Cave / `#6` Amis ; `#19` Voyages ⇄ `#27` Congés + `#6` Amis + `#20` Pet-sitting ; `#26` Garde alternée/Aidants ⇄ `#1` + `#7` Santé + `#6` ; `#22` Ménage tournant ➔ `#36` Gîtes *(battement)* & `#53` Conciergerie.
  5. *Temps Humain, Équipes, Droits & Contrats :* `#27` Congés/RTT ⇄ `#42` Planning d'Équipe ; `#28` Bénévolat ⇄ `#46` Formations *(jauges + `.ics`)* ; `#43` Heures ➔ `#31` ; `#47` Échéances TPE ➔ `#5` ; `#11` Abonnements Foyer ⇄ `#15` Garanties/Litiges Perso.
  6. *Connaissance, Habitudes & Fidélisation :* `#2` Bibliothèque ➔ `#23` Révisions Espacées ; `#17` Habitudes ⇄ `#24` Sport / `#7` Santé ; `#55` Bons Cadeaux/Avoirs ⇄ `#34` RDV Clientèle / `#35` Sur-Mesure.

### 3.10. Regroupements Complémentaires de Conception (`n°4 à n°7` — à intégrer à l'approfondissement)
1. **Regroupement n°4 — Par Gabarit d'Écran d'ouverture (`6` gabarits visuels) :**
   - *Grille horaire / Calendrier :* `#1`, `#19`, `#27`, `#28`, `#32`, `#34`, `#36`, `#42`, `#46`.
   - *Tableau / Colonnes d'avancement (`Étape 1 ➔ N`) :* `#4`, `#8`, `#15`, `#29`, `#33`, `#35`, `#39`, `#41`, `#51`, `#56`.
   - *Compteurs rapides `+1 / -1` au pouce (Stock & Seuils) :* `#13`, `#14`, `#25`, `#30`, `#40`, `#44`, `#50`.
   - *Checklist 1-clic & Tournées :* `#17`, `#18`, `#22`, `#38`, `#53`, `#54`.
   - *Galerie visuelle / Fiches illustrées :* `#2`, `#16`, `#20`, `#37`, `#49`.
   - *Tableau chiffré / Matrice :* `#5`, `#6`, `#9`, `#21`, `#31`, `#43`, `#47`, `#48`, `#55` *(+ saisie libre `#3`)*.
2. **Regroupement n°5 — Par Niveau de Confidentialité & Valeur Probante :**
   - *Partage facile (famille/équipe/public) :* `#13`, `#14`, `#18`, `#28`, `#33`, `#46`.
   - *Coffre chiffré / Code PIN recommandé par défaut :* `#7` Santé, `#21` Cadeaux *(anti-indiscrétion)*, `#53` Codes d'accès conciergerie, `#5`/`#47` Finances & Fisc, `#56` Sinistres.
   - *Archive horodatée non modifiable (valeur justificative) :* `#44` HACCP, `#45` Sécurité/EPI, `#31` Factures, `#48` Notes de frais.
3. **Regroupement n°6 — Par Capteurs Matériels & Terrain :**
   - *Photo / Scan Caméra (ISBN/EAN, Avant/Après, tickets) :* `#2`, `#8`, `#9`, `#16`, `#29`, `#30`, `#48`, `#51`, `#54`.
   - *Dictée vocale rapide mains prises :* `#3` Idées au vol, `#14` Courses, `#29` Compte-rendu chantier, `#39` Mémo prospect.
   - *Chronomètre / Minuteur local :* `#24` Sport, `#43` Pointage heures, `#13` Cuisine *(cuisson)*.
4. **Regroupement n°7 — Par Vagues de Priorité de Développement :**
   - *Vague 1 (Noyau Pivot) :* `#1` Carnet d'échéances, `#3` Idées, `#5` Comptes, `#2` Objets/Prêts, `#4` Projets.
   - *Vague 2 (Champions quotidien & artisans) :* `#13`/`#14` *(Cuisine ⇄ Courses)*, `#10`/`#11` *(Entretien/Abonnements)*, `#29`/`#30`/`#31` *(Chantiers + Stock + Devis/Factures)*.
   - *Vague 3 (Grappes rapides via briques V1–V2) :* `#8`, `#9`, `#19`, `#22`, `#34`, `#36`, `#48`, etc.
   - *Vague 4 (Spécialistes de niche) :* `#25` Cave FIFO, `#44` HACCP, `#49` Dépôt-vente, `#50` Lots production, etc.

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

## 5. Les 9 Vues d'Interface Cibles, Écran d'Accueil & Gabarits d'Export

- **Écran d'Accueil au premier lancement (`First-Run`) :** lorsqu'aucun Carnet n'existe encore dans la base locale, l'application accueille l'utilisateur avec un message rassurant sur son fonctionnement libre, gratuit et 100 % hors-ligne sans compte obligatoire, et propose deux actions immédiates : **`[ + Créer mon premier Carnet ]`** (ouverture du catalogue des 56 modèles avec mise en avant du modèle `#1 Carnet d'échéances`) et **`[ 📥 Importer une sauvegarde v1 ou externe ]`** (reprise complète d'une ancienne archive *Mes Agendas Autonomes* ; présentation visuelle définie dans [`REGLES_UI.md §5.3`](./REGLES_UI.md)).
1. **Vue Liste Hiérarchique (WBS) :** arborescence dépliable, filtres par colonnes, glisser-déposer sans poignée visible.
2. **Vue Journée Détaillée :** fil conducteur horaire, éléments de la journée et rappels en un coup d'œil.
3. **Vue Semaine par Colonnes :** grille temporelle 7 jours avec affichage simultané des Carnets fusionnés et repérage couleur.
4. **Vue Planning Multi-Semaines :** vision synthétique des éléments multi-journées et des jalons.
5. **Vue Mois Calendrier :** cases journalières compactes avec indicateurs visuels de densité.
6. **Vue Année Thermique :** carte de chaleur et volume d'activité sur 12 mois.
7. **Vue Galerie & Collections :** affichage en cartes imagées pour les bibliothèques et inventaires d'objets.
8. **Vue Balance & Équité Financière :** matrice des soldes *« Qui doit quoi à qui »* et graphiques de dépenses.
9. **Vue Fusions Virtuelles Multi-Carnets :** superposition temporaire de Carnets choisis avec coloration personnalisée.
- **Rapports d'impression A4 :** paginés, aérés, conformes aux styles épurés de `REGLES_UI.md`.
- **Exports universels :** `.zip` (base locale + médias), `.xlsx` multi-onglets typé, `.csv`, `.ics` (iCalendar standard) et `.html` autonome 100 % hors-ligne (impression/PDF natif navigateur conservé).

---

## 6. Personnalisation Guidée des Thèmes & Occurrences Récurrentes (`Lot E.2.2` différé)

*Différé au Palier `3C` de la nouvelle implantation ([`ANNEXE_3 §2`](./ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md)) :*
- **Adaptation guidée des thèmes (`🎨 Thèmes de couleurs` / `menu-themes`) :** choix d'une **teinte d'accentuation / dominante** par thème (`Sombre`, `Clair`, `Léger`) avec dérivation automatique des fonds/bordures et garantie stricte de lisibilité WCAG AA (`REGLES_UI.md §2.2`), plus bouton *« Couleurs d'origine »*.
- **Couleur des occurrences d'éléments récurrents :** personnalisation libre **mémorisée séparément pour chaque thème** (`--color-recurrence-text`, `-border`, `-bg`), avec adaptation du contraste et réinitialisation en un clic.
- **Portée & Persistance durable :** réglage global à l'application (homogène entre Carnets), conservé en table persistante et synchronisée (hors `localStorage` volatile) pour survivre aux mises à jour comme à la suppression/réinstallation de l'application.

---

## 7. Spécification Fonctionnelle — Annuaire Email (Lot A) & Passerelle Universelle `.ics` (Lot B)

Conformément à la directive de simplicité et de fiabilité (`REGLES_EVOLUTIONS.md §1.5`), ce **lot précurseur verrouillé** — **reporté pour intégration directe au `Palier 3B`** de la nouvelle implantation ([`Strategie_Reimplantation_FromScratch_Mere_Declarative.md §4.1`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)) — couvre deux volets complémentaires :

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

---

## 8. Création Libre de Carnets, Champs Utiles (Médias & Capteurs) & Futur Mode « Expert »

Afin d'allier prise en main immédiate pour le grand public (`REGLES_CONCEPTION_DEV.md §1`) et ouverture créative maximale pour des usages encore non imaginés (`Reflexion §4.1.17`), la personnalisation structurelle s'organise en **deux niveaux progressifs** partageant un socle technique commun posé dès le Jour 1 ([`ANNEXE_2 §10`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)) :

### 8.1. Mode « Simple » *(version standard — `Palier 3C`)* : Carnets sur-mesure, Modèles personnels & 12 Champs utiles
- **Créer un Carnet sur-mesure en quelques clics :** partir d'un **Carnet vierge** *(socle commun : titre, arborescence WBS, 7 Statuts système, régime temporel choisi, pièces jointes, Annuaire)* ou **dupliquer/adapter** l'un des 56 modèles d'usine (ou un modèle personnel existant), régler son identité visuelle (nom, icône Clay 3D, liseré, régime temporel) et activer/désactiver les Briques natives utiles (`Sélection de modules`).
- **Enregistrer comme Modèle personnel (`UserBlueprint`) :** en 1 clic depuis les paramètres d'un Carnet, sauvegarder sa structure vide (champs, briques actives, affichages — **sans aucune donnée privée `records`**) dans `spaces` pour la réutiliser dans le sélecteur de création (section *« Mes modèles »*, synchronisée entre appareils).
- **Palette des 12 types de « Champs utiles » personnalisés *(ajoutables directement à un Carnet sans jargon)* :**
  1. *Texte court* (référence, lieu, numéro de série) ;
  2. *Texte long / Notes* ;
  3. *Nombre entier* (pages, répétitions, compteur) ;
  4. *Nombre décimal avec unité libre* (`kg`, `m²`, `°C`, `L`, `km`) ;
  5. *Montant monétaire* (stocké automatiquement en centimes `INTEGER` exacts) ;
  6. *Date* ou *Date + Heure* ;
  7. *Case à cocher Oui / Non* ;
  8. *Liste déroulante (choix unique)* avec couleurs de badges ;
  9. *Étiquettes multiples (choix multiples)* ;
  10. *Note visuelle* (1 à 5 étoiles ou jauge simple) ;
  11. *Lien / Coordonnée* (Contact de l'Annuaire, lien vers un autre élément/Carnet via `links`, URL, téléphone, email) ;
  12. **Média / Fichier typé** *(Photo/Image, **Note vocale / Audio**, Vidéo courte, Document/Fichier libre — voir `§8.3`)* **et** option **Mesure de capteur** *(nombre de pas, position GPS, etc., avec repli saisie manuelle systématique — voir `§8.3`)*.
  - *Réglages simples par champ :* libellé modifiable à volonté sans jamais casser les données (identifiant technique `field_id` immuable), unité/options, obligatoire ou facultatif, visibilité sur les cartes/lignes, filtrable/triable et ordre d'affichage.
- **Paramétrage simple des affichages du Carnet :** choisir les vues autorisées parmi les vues existantes (`Liste WBS`, `Galerie/Cartes`, `Kanban`, `Calendriers`), fixer la vue par défaut, sélectionner les colonnes/badges affichés (3 à 5 conseillés pour garder l'écran aéré), le champ de regroupement Kanban et la date pivot des Calendriers.

### 8.2. Mode « Expert » *(Studio Créatif ultérieur — `Jalon E.7`, totalement masqué tant que non livré)*
Activé volontairement dans les Paramètres lorsque le `Jalon E.7` est disponible, le Mode Expert débloque quatre capacités créatives avancées 100 % déclaratives et sécurisées (zéro code JavaScript libre) :
1. **Création & Édition Avancée de Carnets et Modèles Expert (`Studio de Carnet`) :** nettement plus riche que le Mode Simple :
   - *Formulaires multi-sections & conditionnels :* organiser les champs en onglets, accordéons ou grilles multi-colonnes (1–3 colonnes) et afficher/masquer dynamiquement un champ ou une section selon une condition (`SI([Type] == "Location", ...)`).
   - *Multi-vues nommées sauvegardées par Carnet (`SavedViewConfig`) :* définir plusieurs vues personnalisées préréglées sur un même Carnet (ex. *« Urgences de la semaine »*, *« Tableau financier »*, *« Kanban par client »*, *« Galerie audio/photo »*) avec filtres, tris, colonnes et regroupements propres, commutables en 1 clic.
   - *Compteurs & Synthèses d'en-tête (`KPI`) :* afficher 1 à 4 indicateurs calculés en haut du Carnet (ex. *Total des pas sur 7 jours*, *Budget restant*, *Taux d'avancement*) et des lignes de sous-totaux par groupe.
   - *Relations typées inter-Carnets :* déclarer des ponts nominaux vers d'autres Carnets via `links` pour agréger ou afficher des fiches liées sans duplication.
   - *Packaging complet de Modèle Expert :* associer une **Notice explicative personnalisée** (affichée à la 1ʳᵉ ouverture), des exemples de démarrage facultatifs et des Modules déclaratifs embarqués.
2. **Créateur de Modules Déclaratifs Utilisateur (`UserModuleDefinition`) :** regrouper dans un module autonome nommé des champs typés, listes de référence, champs calculés, règles de validation et options d'affichage/export, activable et désactivable sur plusieurs Carnets via *Sélection de modules* avec les mêmes garanties **« Zéro Trace » (`Option B`)** et transfert inter-Carnets que les 10 Briques natives.
3. **Moteur de Formules, Calculs & Manipulations sans code *(assistant visuel cliquable)* :**
   - *Arithmétique exacte :* `+`, `-`, `*`, `/`, `ARRONDIR`, `MIN`, `MAX`, `ABS` (calcul exact aux centimes dès qu'un champ monétaire intervient) ;
   - *Logique & Conditions :* `SI`, `ET`, `OU`, `NON`, `VIDE` ;
   - *Dates & Textes :* `JOURS_ENTRE`, `AJOUTER_JOURS`, `AUJOURDHUI`, `CONCAT`, `MAJUSCULE`, `CONTIENT` ;
   - *Agrégations hiérarchiques WBS, périodiques & inter-Carnets :* `SOMME`, `MOYENNE`, `COMPTER`, `COMPTER_SI` sur `enfants.*`, sur une plage de dates (ex. *somme des pas sur les 7 derniers jours*) ou sur des fiches liées via `links`.
4. **Automatisations locales bornées, Gabarits HTML déclaratifs & Partage JSON :**
   - *Règles « Quand … Alors … » locales sans boucle :* validations multi-champs (ex. empêcher `[Date fin] < [Date début]`), mise en forme conditionnelle utilisant exclusivement les jetons sémantiques `src/theme/` (respect WCAG AA des 4 thèmes), et pré-remplissages locaux vérifiés sans cycle.
   - *Gabarits d'affichage/impression HTML A4 par blocs structurés* (En-tête, Grille de champs, Sous-éléments, Totaux, Notes — zéro HTML brut libre).
   - *Export / Import communautaire (`.cami-template.json` / `.cami-module.json`) :* garanti sans aucune donnée privée `records`, soumis à un **écran d'audit préalable** listant en français clair tous les champs, capteurs demandés, formules et règles avant installation.

### 8.3. Multi-Médias *(dont Audio & Vidéo)* & Capteurs Matériels de l'Appareil *(PWA vs `.apk` Capacitor)*
- **Médias enrichis utilisables dans tout Carnet :**
  - *Photo / Image :* capture caméra ou galerie, vignette légère `~10 Ko` ;
  - *Note vocale / Audio :* enregistrement microphone natif (`MediaRecorder` en codec léger `Opus/WebM` ou `AAC/M4A` avec repli, si disponible sur l'appareil) ou import de fichier audio, lecteur intégré affichant durée et titre, utile pour journaux vocaux, répétitions musicales, notes de chantier ou comptes rendus rapides ;
  - *Vidéo courte :* capture caméra ou import local, miniature première image générée à l'import, avertissement de taille/quota ;
  - *Document / Fichier libre :* PDF, texte, CSV, croquis, fiche technique.
  - Les binaires restent **100 % hors-ligne** dans `media_blobs` (OPFS / dossier SAF `medias/`) et sont chargés uniquement à la demande pour préserver la mémoire des petits appareils.
- **Acquisition depuis les capteurs disponibles sur l'appareil (ex. suivi du nombre de pas sur une période) :**
  - *Transparence selon plateforme :*
    - **Sur PWA Web (navigateur pur) :** accès aux capteurs exposés par le navigateur après permission explicite (*Caméra*, *Microphone*, *Géolocalisation GPS*, *Mouvement/Orientation en premier plan*, et selon OS/navigateur *NFC* ou *Bluetooth*). Les compteurs système continus en arrière-plan (comme un **podomètre sur la journée**) ne sont pas exposés de manière fiable par un navigateur web pur.
    - **Sur Android `.apk` autonome (`Capacitor`, `Jalon E.6`+) :** accès aux **capteurs matériels natifs Android** via le même contrat unifié (*Podomètre matériel cumulatif / `Health Connect`* pour calculer automatiquement la progression en pas sur une période donnée, *GPS natif*, *Baromètre/Altimètre*, *NFC*, etc.), toujours 100 % hors-ligne.
  - *Règles d'usage universelles :* consentement explicite par capteur et par Carnet (zéro collecte silencieuse, zéro envoi externe), **zéro bouton grisé** (le bouton d'acquisition automatique n'apparaît que si le capteur est réellement disponible sur l'appareil courant), et **repli manuel ou import CSV/JSON garanti à 100 %** sur tout appareil dépourvu du capteur (ex. consultation ou saisie sur PC).

