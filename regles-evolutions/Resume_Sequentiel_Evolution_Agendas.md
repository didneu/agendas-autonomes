# Résumé Séquentiel et Exhaustif des Évolutions — « Cami le Carmalin » *(ex-« Mes Agendas Autonomes »)*

> **Demande initiale du développeur : (à respecter pour les mises à jour de ce document)** 
>  *« En te basant Sur les fichiers descriptifs d'évolution (Fichier principal des réflexions et ses annexes), Fais-moi un résumé (inclus et détaille individuellement chacune des phases prévues) séquentiel Simple court et exhaustifs De toutes les choses à faire Qui sont déjà prévues. Intercale En gras Les paragraphes (avec le même niveau de résumé) de tout ce qu'il manque pour arriver À finaliser l'évolution de l'application. »  
>  
> **Source documentaire :** Fichier Maître (`/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`) et ses 3 annexes spécialisées (`ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md`, `ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`, `ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md`).  
> **Méthodologie :** Pipeline officiel en 10 phases régi par `/regles-evolutions/REGLES_EVOLUTIONS.md`.  
> **Convention de lecture :** Les sections et actions prévues sont présentées en texte standard ; **les paragraphes en gras intercalés détaillent de manière concise tout ce qu'il manque pour parvenir à finaliser l'évolution**.

---

## Table des matières

- **1. Phase 1 — Assainissement préalable du socle (« Socle sain »)** — *Portée : Jalons `S.1` à `S.3` (domaine, stockage/SAF, retrait des boutons grisés), `Jalon S.4` (finitions développeur) et travaux restants*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **2. Phase 2 — Cadrage stratégique et périmètre (`🔒 VERROUILLÉE`)** — *Portée : vision « Cami le Carmalin » (56 Carnets) et synthèse des 9 arbitrages validés*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **3. Phase 3 — Spécifications fonctionnelles détaillées (Annexe 1)** — *Portée : 56 archétypes, 4 régimes, 7 regroupements, cas d'usage et fiches détaillées restantes*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **4. Phase 4 — Spécifications techniques & Contrats d'architecture (Annexe 2)** — *Portée : App Mère, SQLite-Wasm + OPFS, DeltaSync, `.apk` et schémas SQL / interfaces TypeScript à compléter*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **5. Phase 5 — Feuille de route globale des Jalons (Annexe 3)** — *Portée : ordonnancement du Lot Précurseur (`Email + .ics`), module `États` et jalons `E.1` à `E.6`*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **6. Phase 6 — Découpage en lots du jalon actif** — *Portée : règles de découpage en paquets autonomes sans dépendance circulaire*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **7. Phase 7 — Préparation des ressources** — *Portée : inventaire et vérification préalable des outils, hébergements ou SDK externes*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **8. Phase 8 — Préparation du contexte & Rédaction des Prompts** — *Portée : inspection ciblée, découpage en étapes (`1/N`) et rédaction des prompts Obsidian*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **9. Phase 9 — Implémentation chirurgicale** — *Portée : intégration du code étape par étape sans raccourci ni régression*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser
- **10. Phase 10 — Validation, Verrouillage & Boucles de progression** — *Portée : chaîne de tests, recette humaine, documentation, push GitHub et boucles de progression*
  - Déjà prévu au plan d'action · Ce qu'il manque pour finaliser

---

## 1. Phase 1 — Assainissement préalable du socle existant (« Socle sain »)

### Déjà prévu au plan d'action (Annexe 3 §1)
- **Jalon S.1 :** Audit et correction des cas limites de calculs dans le domaine pur (`src/domain/` : dates ISO/FR, calculs de fin de mois et années bissextiles, récurrences cycliques, compteurs et arborescence hiérarchique WBS) avec pose de tests automatisés de non-régression.
- **Jalon S.2 :** Audit et renforcement du moteur de stockage et de synchronisation (`src/storage/`), contrôle de robustesse du coffre-fort chiffré (`PBKDF2 / AES-GCM`), vérification des écritures atomiques et des flux virtuels Android SAF / FSA.
- **Jalon S.3 :** *(Option 1 validée)* Élagage du code mort et retrait du DOM des boutons/onglets factices (*Statistiques*, *Multi-utilisateurs*, *Pomodoro*, *WBS réflexif*, *Verrouillage collaboratif*, *Local Universel*, *WebDAV*, *Google Sheets · En validation*), tout en masquant proprement sans bouton grisé et en préservant en coulisses le socle Serveur PHP et le Coffre-fort PIN. *(Sous-lot S.3.3 `<symbol>` déjà accompli en v1.8.0.6).*
- **Jalon S.4 (Volet Développeur — exécution souple avant verrouillage final) :** Affinage de fonctionnalités existantes, corrections d'interface visuelle et derniers ajouts ou suppressions ciblés souhaités par le développeur sur le socle actuel avant la clôture de la Phase 1.

### Ce qu'il manque pour finaliser cette étape
**L'arbitrage S.3 (Option 1) est validé ; il manque l'exécution effective du code des jalons techniques S.1, S.2 et S.3, le traitement au fil de l'eau de vos retours pour le Jalon S.4, puis votre recette et le verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 1.**

---

## 2. Phase 2 — Cadrage stratégique et périmètre de l'évolution (`🔒 VERROUILLÉE`)

### Déjà prévu au plan d'action (Fichier Maître §1–§2)
- Cadrage de la vision de **« Cami le Carmalin »** (*Le Carnet Malin à votre Image*), plateforme de **56 Carnets Universels à parité** (28 Grand public + 28 Petites entreprises avec notices particulières, 4 régimes temporels, PWA + APK Android, `SQLite-Wasm + OPFS` et `DeltaSync`).
- Enregistrement de 9 arbitrages structurants déjà validés et verrouillés :
  1. *Socle sain préalable :* audit, correction et élagage des boutons grisés en Phase 1 ;
  2. *Distribution PWA + APK :* abandon définitif du monolithe HTML de l'application entière (les documentations et exports passent en HTML autonome hors-ligne précaché dans `docs/`) ;
  3. *Architecture mobile Local-First :* Application Mère (< 20 %) + Satellites dynamiques, base SQLite-Wasm OPFS (`opfs-sahpool` sans en-têtes COOP/COEP) et DeltaSync bi-transport ;
  4. *Invariants métier :* **7 Statuts système verrouillés** (`Activé`, `Nouveau`, `En attente`, `Bloqué`, `Reporté`, `Terminé`, `Supprimé`) + **1er module indépendant « États personnalisés »** (`Sélection de modules`), tables partagées (`SharedCatalogs`), Thème « Léger » et poignées invisibles (`REGLES_UI.md`) ;
  5. *Ordonnancement séquentiel des jalons :* enchaînement logique validé de E.1 à E.6 ;
  6. *Biens mixtes (Voilier / Locatif) :* **Poste unique comptable** + **Étiquettes/Biens héritées** sans double comptage, rendement locatif net ($\text{Recettes} - \text{Charges}$) et couverture des charges ;
  7. *Patrimoine & Simulateur :* 4 poches, **quote-part `%`**, **suivi unitaire `Quantité × Valeur`** hors-ligne et **simulateur pluriannuel « Et si ? »** (1–10 ans) non destructif ;
  8. *Dettes & Apports entre amis :* calcul journalier exact ($C \times t \times \frac{j}{365}$), amortissement, supplément, multi-prêteurs, apports en nature (barèmes, abattements, Annuaire) ;
  9. *Découplage progressif :* migration validée des **26 paramètres** codés en dur/locaux vers `AppState.parametres` avec rétrocompatibilité totale.

### Ce qu'il manque pour finaliser cette étape
**Aucun point en attente : la Phase 2 est officiellement validée et verrouillée (`🔒 VERROUILLÉE`).**

---

## 3. Phase 3 — Spécifications fonctionnelles détaillées (Annexe 1)

### Déjà prévu au plan d'action (Annexe 1 §1–§5)
- Spécification des **56 archétypes de Carnets à parité** présentés en **2 onglets + filtre** (*Particuliers & Famille* `#1`–`#28` : RDV, Objets, Idées, Projets, Comptes, Amis, Santé, Occasion, Locations, Entretien, Abonnements, Fêtes, Cuisine/Anti-Gaspi, Courses, Garanties, Jardin/Plantes, Habitudes, Valises, Voyages, Animaux, Cadeaux, Corvées, Révisions, Sport, Cave FIFO, Garde alternée/Aidants, Congés/RTT, Bénévolat ; *Petites entreprises & Indépendants* `#29`–`#56` : Chantiers, Stock seuils, Devis/Factures, Flotte, Éditorial, RDV clientèle, Sur-mesure, Gîtes, SAV comptoir, Marchés, Prospects, Fournisseurs, Sous-traitants, Équipe, Forfaits d'heures, HACCP, EPI, Formations, Échéances TPE, Notes de frais, Dépôt-vente, Lots prod., Photo/Livrables, Contrats entretien, Conciergerie, Livraisons, Bons cadeaux, Sinistres).
- Définition des 4 régimes temporels transversaux : Horaire strict, Journée entière, Multi-journées, Intemporel sans date.
- Spécification des fonctionnalités transversales : **7 regroupements documentés** (public 2 onglets, 10 briques `Annexe 2 §6.4`, **Pivot central + 6 bassins de ponts inter-Carnets** `Annexe 1 §3.9`, gabarits d'écran, confidentialité/valeur probante, capteurs/terrain et 4 vagues `§3.10`), boucle `Cuisine ⇄ Courses`, connecteurs gratuits non figés, notices HTML (`Documentation`), Prêts & Emprunts, scan caméra hors-ligne, 9 vues et exports (`.zip`, `.xlsx`, `.ics`, `.html`).

### Ce qu'il manque pour finaliser cette étape
**Il manque l'approfondissement unitaire des 56 fiches d'archétypes et la rédaction des cas limites fonctionnels accompagnés d'exemples chiffrés d'entrée/sortie vérifiés (balances d'équité entre amis au centime près, simulation patrimoniale chiffrée, fiches santé), puis votre validation formelle et le verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 3.**

---

## 4. Phase 4 — Spécifications techniques & Contrats d'architecture (Annexe 2)

### Déjà prévu au plan d'action (Annexe 2 §1–§5)
- Découpage architectural « Application Mère ultra-légère (< 20 % du code au boot) + Modules Satellites chargés à la demande (`import()`) » respectant le graphe DAG strict sans cycle.
- Modèle de stockage Local-First `SQLite-Wasm + OPFS` dans un Web Worker avec le pilote `opfs-sahpool` (compatible avec les sous-dossiers GitHub Pages sans en-têtes serveurs COOP/COEP).
- Moteur unique de synchronisation différentielle `DeltaSync` (`sync_outbox`) avec ses deux transports au choix (Drives virtuels / SAF sans conflit d'écriture OU serveur externe optionnel PHP/MySQL avec CORS).
- Encapsulation Android autonome `.apk` (`Capacitor` avec protection des données `android:hasFragileUserData="true"`) et stratégies d'économie de batterie / CPU sur mobile (`powerGovernor.ts`, virtualisation DOM, miniatures OPFS).

### Ce qu'il manque pour finaliser cette étape
**Il manque l'écriture complète du schéma relationnel SQL (définition exacte des tables `agendas`, `elements`, `ref_tables`, `annuaire`, `sync_outbox`, `vault_blobs`, clés étrangères et index), la spécification des contrats d'interfaces TypeScript des modules satellites, et le protocole de migration descendante/ascendante garantissant la reprise transparente des données JSON `v1.7.1.7` existantes vers SQLite, suivi du verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 4.**

---

## 5. Phase 5 — Feuille de route globale des Jalons d'Évolution (Annexe 3)

### Déjà prévu au plan d'action (Annexe 3 §2)
- Ordonnancement séquentiel formel des 6 grands jalons d'évolution (+ **Lot Précurseur Urgent** prioritaire) :
  - *Lot Précurseur Urgent (Annuaire Email + Passerelle `.ics`) :* champ `email` intégré partout dans l'Annuaire (`Lot A`) et passerelle universelle `.ics` RFC 5545 sans API (`Lot B`, icône `73B`, notes/description décochées par défaut, listes de destinataires sauvegardées, téléchargement + partage natif si supporté), séquencé en 7 étapes ; module `États personnalisés` à `9/11 ✅` (`4–6/11` le 11/12/2026, `7–9/11` le 12/12/2026, reste `10/11–11/11`).
  - *Jalon E.1 :* Socle technique, Application Mère et moteur financier exact aux centimes (`financialEngine.ts`).
  - *Jalon E.2 :* Ergonomie générale, recueil `REGLES_UI.md`, gabarits A4 + passage complet des docs/exports au HTML autonome hors-ligne (`v1.8.0.8`, retrait `jsPDF` et 2 entrées PDF obsolètes) ; **Lot E.2.2 différé** (personnalisation guidée des couleurs de thèmes et occurrences récurrentes conservée en table persistante/synchronisée).
  - *Jalon E.3 :* Régimes temporels, tables de référence partagées (`SharedCatalogs`), Annuaire, socle SQLite-Wasm + OPFS et connecteur DeltaSync.
  - *Jalon E.4 :* Identité « Cami le Carmalin » (terme **Carnet**), 56 templates à parité en 2 onglets (28 Grand public + 28 TPE/Artisans, notices HTML autonomes dédiées, connecteurs gratuits non figés), Prêts & Emprunts, scan caméra et fusions virtuelles colorées.
  - *Jalon E.5 :* Nouvelles vues calendaires (Semaine par colonnes, Planning multi-semaines, Année thermique).
  - *Jalon E.6 :* Finances personnelles (Livre des comptes & Patrimoine), Comptes entre amis, alarmes locales et chaîne de compilation APK Android.

### Ce qu'il manque pour finaliser cette étape
**Il manque l'exécution prioritaire des 7 étapes `Annuaire Email + Passerelle .ics` puis la finalisation des étapes `10/11–11/11` (*États personnalisés*, `1–9/11 ✅` dont `4–6/11` le 11/12/2026 et `7–9/11` le 12/12/2026), la formalisation consolidée de la feuille de route et son verrouillage officiel (`🔒 VERROUILLÉE`) au titre de la Phase 5.**

---

## 6. Phase 6 — Découpage en lots du jalon actif

### Déjà prévu au plan d'action (Pipeline §2.6)
- Découpage séquentiel du jalon actif (de E.1 à E.6) en petits lots autonomes, bornés et sans cycle (`Domaine ➔ Stockage ➔ Interface ➔ Impressions/Exports & Tests`).
- Respect des règles de calibrage légères : 1 seule couche DAG, 1 à 3 fichiers cibles et max 350–400 lignes modifiées par étape.

### Ce qu'il manque pour finaliser cette étape
**Pour chaque jalon abordé, il manque la formalisation de la liste de ses lots unitaires, la vérification de l'absence de cycle de dépendance, la validation par vos soins et le verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 6.**

---

## 7. Phase 7 — Préparation des ressources

### Déjà prévu au plan d'action (Pipeline §2.7)
- Identification et inventaire préalable de tous les prérequis externes pour le lot ou jalon actif : hébergement PHP/MySQL avec CORS autorisé (si synchro serveur), keystore Android et SDK/outils PC pour compilation locale `.apk`, ou acte formel d'absence de dépendance externe.

### Ce qu'il manque pour finaliser cette étape
**Pour chaque jalon ou lot requérant des ressources externes, il manque l'installation, la configuration, la documentation et la vérification opérationnelle des accès, suivies de votre confirmation formelle et du verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 7 avant toute rédaction de prompt.**

---

## 8. Phase 8 — Préparation du contexte & Rédaction des Prompts

### Déjà prévu au plan d'action (Pipeline §2.8)
- Inspection ciblée (`grep` + plage de lignes) des fichiers concernés et rédaction dans `Nouveaux_Prompts.md` au format Obsidian (blocs à quatre accents graves ````).
- Découpage systématique en micro-étapes autonomes (`Étape 1/N`, `<= 350–400 lignes`, max 1 module `⚠` par étape) avec ordre technique imposé : `npm run lint` (`tsc --noEmit`) en premier, puis test unitaire ciblé.

### Ce qu'il manque pour finaliser cette étape
**Pour chaque lot, il manque la rédaction effective du prompt (ou de la séquence d'étapes `1/N`), la levée explicite de tous les cas limites d'entrée/sortie, votre relecture attentive, votre accord formel et le verrouillage officiel (`🔒 VERROUILLÉE`) de la Phase 8 avant toute injection de code.**

---

## 9. Phase 9 — Implémentation chirurgicale

### Déjà prévu au plan d'action (Pipeline §2.9)
- Intégration chirurgicale du code d'une seule étape à la fois dans le strict périmètre du prompt verrouillé, sans raccourci, en préservant l'autonomie PWA hors-ligne, les flux SAF/FSA et les plafonds modulaires.

### Ce qu'il manque pour finaliser cette étape
**Pour chaque étape ou prompt de lot, il manque l'exécution technique du code, la résolution des éventuelles erreurs de compilation immédiates et la livraison d'un code compilable sans erreur (`compile_applet`) pour entrée directe en Phase 10.**

---

## 10. Phase 10 — Validation, Verrouillage & Boucles de progression

### Déjà prévu au plan d'action (Pipeline §2.10)
- Contrôles automatisés gradués (`npm run lint` en premier, test unitaire ciblé par étape, puis `npm test` + build PWA + contrôle des plafonds `architectureGuard.test.ts` en fin de lot).
- Recette humaine, mise à jour documentaire (`/ARCHITECTURE_MAP.md`, Bloc Exécutif du Fichier Maître, Résumé séquentiel), commit/push GitHub systématique et application des 3 boucles (d'étapes, de lots, de jalons).

### Ce qu'il manque pour finaliser cette étape
**Pour chaque étape, lot ou jalon, il manque l'exécution complète de la chaîne de vérification technique, votre recette fonctionnelle humaine, votre validation écrite explicite, l'envoi du commit sur GitHub et le verrouillage formel (`🔒 VERROUILLÉE`) actant la fin de l'itération avant d'enchaîner sur la suivante jusqu'à finalisation intégrale de l'application.**
