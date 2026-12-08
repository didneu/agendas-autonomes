# Étude Stratégique, Fonctionnelle & Architecturale — Généralisation vers des « Agendas Universels Multi-Usages »

> **Emplacement canonique unique :** `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md` *(régi par `/REGLES_PROJET.md §2.0` et `/regles-evolutions/REGLES_EVOLUTIONS.md` — plafond strict `< 900 lignes`)*.
> **Application concernée :** *Mes Agendas Autonomes* (`v1.8.0.8` — générateur `.html` autonome purgé en `v1.8.0.6`, déploiement GitHub Pages configuré).
> **État courant du Pipeline :** `Phase 1 : ⏳ Non démarrée (Lot S.3.3 exécuté par anticipation en v1.8.0.6)` · `Jalon E.2 : Lot E.2.1 Thème « Léger » ✅ accompli par anticipation en v1.8.0.8 (6/6 étapes) + REGLES_UI.md activé` · `Phases 2–5 : 📝 En réflexion amont (attente de vos réponses en Section 7.2)` · `Phases 6–10 : ⏸️ En attente` · `Jalon / Lot / Étape actifs : Aucun`.

---

## 0. Bloc Exécutif de Reprise Rapide *(Lecture Économique Niveau 1 — Plan Gratuit < 90 lignes)*

- **Arbitrages déjà validés (`🔒`) :**
  1. **Phase 1 préalable (« Socle sain ») :** audit & correction des bogues (`S.1`–`S.2`), puis élagage des 9 options grisées et factorisation `<symbol>` (`S.3`).
  2. **Abandon définitif du `.html` unique autonome (`✅ fait en v1.8.0.6`)** au profit de la **PWA 100 % hors-ligne (`sw.js`)** + **`.apk` Android autonome (`Capacitor` + `hasFragileUserData="true"` + clé `keystore.jks` partagée GitHub Actions & `npm run build:apk`)**.
  3. **Stockage & Légèreté mobile :** architecture **Application Mère (< 20 %) + Modules Satellites (`import()`)**, base locale **`SQLite-Wasm + OPFS`** (`opfs-sahpool` sans `COOP/COEP`, `Web Locks`, `navigator.storage.persist()`, archives à vie `100k–1M+` pour `~15–25 Mo` RAM) et moteur unique **`DeltaSync` (`sync_outbox`)** bi-transport (*Drives virtuels/SAF `Snapshots + Deltas` par appareil* **ou** serveur optionnel `PHP/MySQL`).
  4. **Invariants métier validés :** lignes système **Option B** (`id`/`systemCode`/`nom`/présence verrouillés ; `couleur`/`ordre` modifiables) ; tables personnalisées & **Table des Ressources / Annuaire** partageables inter-agendas (`SharedCatalogs`) ; **Thème « Léger » (`✅ Accompli en v1.8.0.8`) & Recueil d'Ergonomie ([`/regles-evolutions/REGLES_UI.md`](./REGLES_UI.md) activé)** ; Livre des comptes (4 axes analytiques, Patrimoine 4 poches, Double Prévisionnel) ; Comptes entre amis (apports en nature, parts fixes, solidarité vs dettes avec/sans intérêts).
- **En attente de votre validation :** réponses groupées aux **7 questions d'arbitrage de la Section 7.2** *(avant verrouillage de la Phase 2 Cadrage)* + choix final sur les **9 options grisées (Section 5.8.3)**.
- **Stratégie Free Tier / Modèle léger :**
  - **Mode `Plan` (ou `Max` si disponible)** : Phases 2–6 et 4 zones critiques (`S.2.1`, `E.1.3`, `E.1.4`, `E.3.4`, `E.6.1`–`E.6.4`).
  - **Mode `Défaut`** : Phase 1 (`S.1`, `S.3`) et tous les lots UI/vues/exports bien bornés.
  - **Calibrage strict :** chaque Lot est découpé en **micro-étapes (`1/N`, 1–3 fichiers max, `<= 400` lignes)** ; tests ciblés (`test:domain`/`test:storage`/`test:ui`) entre étapes, `npm test` + `build` + **commit GitHub** en fin de lot.
- **Contraintes d'envoi & d'hébergement GitHub (Push AI Studio + GitHub Pages/Actions) :**
  - *Push AI Studio :* rester sous **`< 500` fichiers modifiés** et **`< 10 Mo` par fichier** (`.gitignore` exclut `dist*`, `*.pdf`, `public/icones_catalogue/`, `public/assets/`, `.aistudio/`, `*.jks`, `.env*`) ; pousser à chaque Étape/Lot (Pull préalable si le dépôt distant est en avance).
  - *GitHub Pages (`/.github/workflows/deploy.yml` avec `--legacy-peer-deps`) :* hébergement statique sous sous-dossier `/<repo>/` sans en-têtes `COOP/COEP` ➔ **`base: './'`** + chemins relatifs obligatoires (`sw.js`, Satellites `import()`), **`opfs-sahpool` sans `SharedArrayBuffer`** obligatoire pour garder OAuth2 actif, et **CORS explicite** sur tout serveur externe `PHP/MySQL`.
- **Index des sections (Lecture ciblée Niveau 2 via `StartLine` / `EndLine`) :**
  - `§1` Demandes brutes d'origine : **lignes 35–115**
  - `§2` Protocole demandes additionnelles : **lignes 116–139**
  - `§3` Vision consolidée, 7 archétypes, 4 régimes temporels, 9 vues : **lignes 140–232**
  - `§4` Fondations préalables (`4.1` à `4.12`) : **lignes 233–276**
  - `§5` Analyses approfondies (`5.1` à `5.11` : Voilier, Amis, Bogues/9 grisées, App Mère/`.apk`, `SQLite+OPFS`/`DeltaSync`, Thème Léger) : **lignes 277–502**
  - `§6` Planification générale (`S.1`–`S.3`, Phases `2–4`, Jalons `E.1`–`E.6` & calibrage Free Tier/GitHub) : **lignes 503–593**
  - `§7` Grille d'arbitrage (`§7.1` Questions du développeur / `§7.2` **7 questions de l'IA en attente**) : **lignes 594–705**

---

## 1 Votre demande brute non reformulée

N'exécute rien de ce qui suit répond juste aux questions que je vais poser.

Demandes :
	Je voudrais maintenant généraliser cette application de manière à ce qu'elle puisse Ne plus être juste Une liste d'éléments qui ressemble à une liste de tâches, Mais qu'elles deviennent Un agenda De listes d'éléments En tout genre A part entière
	
	(ex. : Liste de rendez-vous Avec gestion Horaire précise, Et rappels ; Liste de bibliothèque Comme des livres Des CD de musique Des archives, etc. ; Liste d'idées ou de notes diverses et variées ; etc.) 

	le tout avec des vues supplémentaires adaptées et la possibilité d'afficher plusieurs types d'agenda en même temps (fusions virtuelles d'agendas, avec coloration des éléments par agenda) ; et des éléments actifs sur plusieurs journées ou sur toute une journée.

1.1 **Gestion native des « Prêts & Emprunts » dans les agendas Bibliothèque / Objets / Archives**
   - En connectant un livre, un CD ou un dossier d'archive à une fiche de votre **Annuaire des Personnes** (*Prêté à : Marc — Retour prévu le : 20/11/2026*), l'ouvrage apparaît automatiquement dans votre vue fusionnée du `20/11/2026` avec un rappel optionnel, sans aucune double saisie !
   
1.2 **Maillage entre agendas (« Éléments liés / Références croisées »)**
   - Pouvoir lier un élément d'un agenda à un élément d'un *autre* agenda : par exemple relier un **Rendez-vous** (*Réunion notaire 14h30*) à une **Note préparatoire** (*Questions à poser*) et à une **Archive** (*Acte de propriété — Boîte 2*). Un clic sur le lien ouvre directement la fiche liée.

1.3 **Détection préventive des chevauchements horaires inter-agendas**
   - Lorsque vous saisissez un nouveau rendez-vous de `10h00` à `11h00` dans votre *Agenda Pro*, l'application peut vérifier discrètement en local si un créneau entre en conflit dans votre *Agenda Personnel* et afficher un avertissement doux non bloquant (*« Créneau déjà occupé dans Agenda Perso : Dentiste (10h30–11h15) »*).

1.4 **Transformateur d'éléments inter-types (« Convertir une Idée en Rendez-vous ou Projet »)**
   - Une note rapide capturée dans votre *Carnet d'idées* peut, d'un clic sur *« Promouvoir / Transférer vers… »*, devenir un **Rendez-vous horaire** ou un **Élément de projet** dans un autre agenda en conservant son titre, sa description et ses médias.

1.5 **Scan de codes-barres ISBN / EAN 100 % hors-ligne via la caméra**
   - Pour les agendas *Livres / CD / Inventaire*, utiliser la caméra de l'appareil avec reconnaissance locale du code-barres (`BarcodeDetector` lorsqu'elle est disponible sur le navigateur) afin de remplir le code ISBN/EAN sans réseau et détecter immédiatement les doublons dans votre collection.

1.6 **Modèles pré-configurés mais 100 % modifiables (« Catalogue de démarrage rapide »)**
   - Proposer à la création d'un agenda des modèles prêts à l'emploi (*Agenda de Rendez-vous*, *Ma Bibliothèque*, *Ma Discothèque*, *Mes Archives*, *Boîte à Idées*, *Suivi de Projet*), chacun livré avec ses statuts, ses catégories colorées, ses champs personnalisés et sa vue par défaut — tout restant librement modifiable ensuite par l'utilisateur.

1.7 **Sanctuarisation et auto-cicatrisation des entrées système des tables de critères**
	certaine lignes de certaines tables de critères sont adressées directement dans le code, car elles sont nécessaires telles quelles à son bon fonctionnement. Comment fautdra t il faire pour que ces valeurs particulières soient toujours présente, mais non modifiables (ni supprimables, ni copiables) par l'utilisateur ?

1.8 **Moteur relationnel extensible**
	Puisque l'utilisateur pourra ajouter des champs personnalisés, il devrait aussi pouvoir ajouter des tables de critères personalisées et des tables de donées personalisées. Nous devrons lui rendre ça possible, tout en veillant nous mêmes aux bons référencements des identifiants relationnels inter tables personalisées et tables existantes. Comment faire ?

1.9 **Table transversale et réutilisable des « Ressources »**
	Prévoir dans les exemples une table des ressources pour aller avec les projets; les pêts; les achats; les idées; etc...

1.10 **Archétype d'agenda financier « Livre des comptes » multi-comptes, trésorerie, prêts/emprunts & comptabilité analytique multi-niveaux :**
	Prévoir un agenda "livre des comptes" multi compte bancaires, liquide, prèts et emprunts (vers ou depuis un organisme ou une personne), avec gesrtion budgétaire analytique à plusieurs niveaux et échéancier de payements/remboursements, avec rappels et alarmes.

1.11 **Archétype d'agenda collaboratif « Comptes vacances entre amis » et partage ventilé des dépenses de groupe :**
	Prévoir un agenda "Comptes vacances entre amis", reprenant les notes de frais, tiquets de caisses ventillés en fonction des personnes impliquées dans la dépense, permettant de dire en fin d'évènement qui doit combien à qui et pourquoi, avec rappels et alarmes ?

1.12 **Précisions, arbitrages et nouveaux besoins bruts issus de la première revue d'orientation :**
	- Validation du Jalon 0 préparatoire sur l'application actuelle (`oui je le confirme`).
	- Immuabilité des lignes système : choix de l'**option B** (*verrouiller strictement présence + suppression + copie + code + libellé tout en autorisant l'ajustement de la nuance de couleur et de la position*).
	- Validation du partage optionnel inter-agendas de la Table des Ressources et de l'Annuaire tout en gardant la liberté de tables locales (`oui je le confirme`).
	- Sur le « Livre des comptes » : `non, je n'en suis pas certains. 1- La gestion et la valeur du patrimoine n'ont pas encore été abordé dans cette réflexion. 2- LEs notions budgétaires de catégories et sous postes sufisent elles pour couvrir tous les cas complexes (ex. : j'achète un voilier et je dois l'assurer, le remettre en état etc. dans quelles catégories faut il mettre ces déoensse ; l'achat et les frais d'entretiens peuvent dans la catégorie loisirs ou véhicules qui devraient toutes deux etre des catégories principales; et les frais d'assurances (ou taxes, etc.) devraient aller dans les catégories véhicules ou loisirs ou assurances ... ? 3- Les prévisions de recettes/dépensses ou de gains/pertes, n'ont pas encore non plus été abordés dans cette réflexion. 4- les points 1, 2 et 3 de ma réponse ne sont pas du tout clairs ni évidents pour moi. Donne moi ton avis sur ces sujets et fait moi des propositions pour débroussailler tout cela.`
	- Sur « Comptes vacances entre amis » : `oui je valide, mais rajoutes ces 3 dernières considérations : 1- Parts fixes décidées collectivement pour certains participants (avec ou sans remboursements et intérèts à postériori à l'un ou plusieurs des autres membres du groupe) . 2- Pondérations pour durées/quantitées inégales entre participants et pondération arbitraire volontaire décidée collectivement (ex. : pour insuffisance de moyens de certains participants, qui se trouvent dès lors soit en partie "invité" par les autres membres du groupe, soit avec une dette à rembourser avec ou sans intérèts à postériori à l'un ou plusieurs des autres membres du groupe). 3- Part réduite pour certains participants qui apporteraient certains moyens matériels (ex. : logement gratuit dans leur maison, ... ) ou service supplémentaires (ex. : mise à disposition de leur propre véhicule, ... ).`
	- Sur la suite et la planification : `oui, il va encore falloir enrichir énormément cette réflexion. Nous ne pouvons pas encore passer à la génération de prompts. Nous en sommes encore loin, car il reste plusieurs étapes de réflexions, d'analyses, de planification, de découpage et de détaillage des phases et de révisions de tout ce processus. MAis tu peux déjà commencer à plannifier. Détaille, enrichis et mets de l'ordre dans ce plan, mais pas encore de dates ni de délais. Fait tout cela dans une nouvelle section de ce document de réflexion.`

1.13 **Liste complémentaire brute de remarques et questions sur les bogues existants, la légèreté mobile, le choix PHP/MySQL vs JS/JSON, l'ergonomie (Thème « Léger ») et l'élagage du code :**
	- `"Des bogues (logiques code et métiers) persistent certainement, il faudra les repérer etr les régler avant toutes choses.`
	- `L'application ne risque t elle pas de devenir trop lourde pour smartphone Et petits ordinateurs ? Si c'est le cas, est-il possible de diviser la future application évoluée en plusieurs plus petites aplication, travaillant sur les meme données et étant appelées par un application mêre centralisant tout le système ?. Quels sont les autres solution pour alléger en fonction du peu de puissance et de mémoire et de batterie des petits appareils ?`
	- `Faut il envisager un développement web PHP my SQL plutôt que javascript JSON, Pour fluidifier le travail Face à Une structure plus complexe et un plus gros Volume de données, ou faut il plutôt Rester En pur javascript json, Ou faut il plutôt envisager un mix des 2 Afin d'avoir à la fois Rapidité fluidité Du système Standard PFP My SQL en ligne en gardant Sécurité Et poursuite du travail (persistance et continuité ininterrompue)  Avec le système Javascript JSON En cas de coupure de réseau ?`
	- `Affinner et simplifier l'interface utilisateur. Introduire un nouveau thème dit "léger", c'est à dire ni trop sombre ni trop clair. Redéfinir les écrans en s'inspirant éventuellement D'autres applications existantes (Pour ne pas réinventer la roue comme on dit). "Aérer" la présentation visuelle des écrans. Repenser tous les affichages, mais aussi tous les rapports d'impressions et toutes les exportations de fichiers.`
	- `A la fois pour l'interface utilisateur et pour la structure du code et pour la structure des données : Restez léger simple et efficace.  Simplifier Le code de l'application. Éliminer toutes les parties inutiles ou jamais utilisées.  Eliminer éventuellement (ou pas si elle doivent servir) les parties qui ont été grisées grisées dans les menus pour développement ultérieur."`

1.14 **Arbitrages structurants sur le stockage massif PWA (`SQLite-Wasm + OPFS`), l'abandon du fichier `.html` autonome, les archives pluriannuelles conservées indéfiniment et la synchronisation sans serveur via Drives virtuels :**
	- Pertinence du couple **`SQLite sur WebAssembly (Wasm) + Origin Private File System (OPFS)`** (`navigator.storage.persist()`) par rapport à `IndexedDB` / `localStorage` et convergence directe avec un éventuel moteur serveur `PHP / MySQL`.
	- `1- on pourrait totalement laissé tomber la règle du fichier  .html 100% autonome et ne plus le produire du tout, puisque en mode PWA installé, l'application reste fonctionnelle hors réseau.`
	- `2- je n'ai aucune idée si 30000 éléments c'est beaucoup ou peu dans le cadre d'une application évolutive multi agendas croisés. Car je constate qu'il y à beaucoup de données d'archives qui restent dans la base de données, juste pour référence même si elle ne sont plus jamais utilisées (ex. mes tâches terminées ne sont jamais supprimées, juste parce qu'il est possible qu'un jour je doive rendre de s comptes sur ce que j'ai fait à telle ou telle date. Donc, je me dis que les bases de données vont peut être vite grossir meme si ce n'est pas forcément très utile.`
	- `approfondissont d'abord le point suivant : php/my sql en ligne est une option non obligatoire, car tout le monde ne dispose pas d'un accès serveur. que devient notre nouvelle solution dans ce cas (données devant rester accessible via drive virtuels par d'autres appareils et/ou utilisateurs) ?`
	- Vérification du modèle décentralisé (`SQLite + OPFS` sur chaque appareil + `Snapshots` et `Deltas` en ligne sur Drive virtuel ou `PHP/MySQL`), vérification du volume maximal stockable sur smartphone, puis accord explicite validé (`ben, ca fait longtemps que l'as mon accord, mais j'était trop timide (ou dubitatif) pour oser te le dire plutot ;-D`).

1.15 **Encapsulation Android `.apk` réinstallable 100 % hors-ligne, génération gratuite automatique via GitHub Actions et compilation locale en une commande sur PC *(Arbitrage validé)* :**
	- `Il est très facile de désinstaller 1PWA même par simple accident En glissant et déplaçant L'icône au mauvais endroit Et elle se désinstalle sans rien demander. Autrement dit un utilisateur hors ré Pourrait se retrouver par accident Dans l'impossibilité de consulter ces données. YAT il moyen d'encapsuler L'application dans 1APK Qu'il pourrait réinstaller Même en étant totalement hors ligne?`
	- Validation explicite : `Oui. Ainsi que la génération du fichier APK automatiquement et gratuitement via un petit script GitHub Action à chaque nouvelle version. Et aussi la mise en place sur mon PC des moyens de le faire moi-même en une commande.`

### Questions :
	1. Cela te paraît-il possible, sans perte d'aucune des fonctionnalités existante ?
	2. cela te paraît-il simple ou très complexe ou quelque part entre les deux ?
	3. Quels sont les meilleurs façon d'y arriver ? 
	4. Comment structurer et organiser ces réflexions ? 

### Action :
	Note tout ce que je viens de dire en le formulant et le structurant mieux, suivis de toutes tes réponses et idées supplémentaires, dans un fichier MD téléchargeable.

---

## 2 Demandes additionnelles à prendre en compte

>		1. **Reformulation des demandes avec intégration et développement des idées :** 
>		> 	Pour chacune des suggestions numérotées figurant **uniquement** pluis bas dans cette section (et sous réserve qu'il en existe qui soient nurmérotées (ex:1,2,etc.), applique strictement les deux protocoles suivants (A et B) :

> 				**A. Amélioration et insertion :**  

> 					Rédige une version optimisée, plus claire et mieux structurée de chaque suggestion. Insère cette reformulation directement sous la demande originale correspondante, tout en conservant le texte d'origine intact juste au-dessus.

> 				**B. Intégration, développement et mise en cohérence :**

>					- **Intégration ciblée :** Incorpore l'ensemble de ces suggestions au sein des sections pertinentes du document de réflexion (à l'exception de la présente section, où elles figurent déjà).

>					- **Développement :** Approfondis chaque idée de manière pertinente et créative, en l'alignant sur les objectifs propres à chaque section.

>					- **Cohérence globale :** Analyse et répercute les implications et conséquences de ces ajouts sur les éléments déjà rédigés afin de préserver l'harmonie de l'ensemble.

>					- **Enrichissement proactif :** Complète le document de réflexion avec tout élément complémentaire que tu jugeras pertinent et utile au regard des cas mentionnés et de leurs impacts.

>				
>			>1. ...

---

## 3 Reformulation structurée de votre vision et des arbitrages consolidés

Aujourd'hui, **Mes Agendas Autonomes** excelle dans la gestion structurée d'éléments datés (suivi d'actions, projets en arborescence élément/sous-élément, périodicités, acteurs, priorités, statuts et catégories).

Votre ambition est de **franchir un cap majeur tout en gagnant en légèreté, en clarté visuelle et en sobriété technique** : faire de ce socle un **gestionnaire universel d'agendas relationnels, temporels, documentaires, patrimoniaux et financiers**, où chaque agenda adopte le comportement, les tables, la rigueur mathématique et les écrans épurés adaptés à son sujet, tout en restant fluide sur un modeste smartphone comme sur un ordinateur, avec ou sans réseau.

### 3.1 Synthèse des piliers structurants et des décisions déjà arbitrées

- **Obtention préalable d'un « Socle sain », Abandon définitif du fichier `.html` monolithique & Double distribution Hors-Ligne `PWA` + `.apk` Android *(Arbitrages validés)* :**
  Repérer et corriger méthodiquement les bogues logiques (code et métier) encore présents dans l'application actuelle, purger le code mort ou dupliqué, statuer proprement sur les **9 options actuellement grisées**, **cesser définitivement de produire le fichier `.html` unique autonome (`file://`)** puisque la **PWA installée (`sw.js`) garantit déjà 100 % d'autonomie hors réseau**, et y adjoindre sur Android une **encapsulation `.apk` autonome (`Capacitor` + `android:hasFragileUserData="true"`, `~5–10 Mo`)** réinstallable en plein mode avion, générée à la fois **automatiquement et gratuitement via GitHub Actions à chaque nouvelle version** et **localement sur votre PC en une seule commande (`npm run build:apk`)**.

- **Moteur relationnel local décentralisé `SQLite-Wasm + OPFS` & Synchronisation unifiée `DeltaSync` bi-transport *(Arbitrage validé)* :**
  Remplacer `localStorage` (proscrit pour les données métier) et le chargement JSON monolithique en RAM par une vraie base relationnelle **`SQLite-Wasm` adossée à l'`OPFS`** sur chaque appareil (capable de conserver à vie **`100 000` à `1 000 000+` éléments d'archives et écritures comptables** pour traçabilité sans alourdir la mémoire vive active limitée à `~15–25 Mo`). Un **unique moteur différentiel (`DeltaSync` / `sync_outbox`)** synchronise ces données au choix :
  1. **sans aucun serveur** via les **Drives virtuels / Dossiers partagés / Android SAF** (*Google Drive, OneDrive, NAS/local*), où chaque agenda combine des **`Snapshots` consolidés** (100 % des données sécurisées en ligne) et des **fichiers de `Deltas` séparés par appareil (`append-only`, zéro conflit)** ;
  2. ou via un **serveur optionnel `PHP + MySQL`** (`api_sync.php`) utilisant exactement le même schéma relationnel et les mêmes deltas.

- **Sanctuarisation des entrées système des tables de critères *(Arbitrage validé : Option B)* :**
  Les entrées de référence directement sollicitées par le code métier (`systemCode` tel que `termine`, `supprime`, `nouveau`, `active`, `urgent`, `super_critique`, `prevu`, `engage`, `pointe`) sont **auto-cicatrisées** pour être présentes en permanence. Leur **présence, identifiant, code système et libellé sont strictement verrouillés** (ni modifiables, ni supprimables, ni copiables), tandis que l'utilisateur **conserve la liberté d'ajuster leur nuance de couleur et leur position d'affichage** dans la table.

- **Moteur relationnel extensible & Référentiels hybrides *(Arbitrage validé)* :**
  Au-delà des champs personnalisés, l'utilisateur peut créer ses propres **tables de critères personnalisées** et **tables de données personnalisées**, qui peuvent être soit **propres à un agenda**, soit **partagées entre plusieurs agendas** (*Catalogue commun des Ressources*, *Annuaire partagé des Personnes & Organismes*), avec garantie automatique d'intégrité référentielle et repli autonome à l'export.

- **Table transversale et réutilisable des « Ressources » *(Arbitrage validé)* :**
  Un référentiel structuré centralise les matériels, équipements, biens, matériaux/consommables, articles à acheter, salles/véhicules ou services externes (*désignation, code/EAN, nature, coût unitaire, unité, stock, emplacement, fournisseur lié, visuel/notice*) afin de les associer sans ressaisie aux **projets**, **prêts d'objets**, **listes d'achats**, **idées** et **écritures comptables**.

- **Archétype financier complet « Livre des comptes, Analytique Multi-Dimensionnel, Prévisions & Patrimoine » :**
  Un système financier personnel et patrimonial cohérent distinguant clairement :
  1. la **Trésorerie multi-comptes** (*banques, espèces/liquide, épargne, prêts accordés et emprunts contractés, virements internes équilibrés, pointage*) ;
  2. la **Qualification analytique multi-dimensionnelle** (*Nature économique × Domaine(s) de vie × Bien/Actif rattaché × Projet/Événement*, résolvant sans ambiguïté les cas transversaux complexes comme l'achat, la remise en état, l'assurance et les taxes d'un voilier) ;
  3. le **Suivi et la Valorisation du Patrimoine** (*Actifs liquides, placements, biens immobilisés avec valeur d'achat, travaux valorisants, amortissement/estimation actuelle, créances, dettes restantes, Patrimoine Brut & Net et Coût complet de possession*) ;
  4. le **Moteur Prévisionnel double** (*Prévisions de Trésorerie Recettes/Dépenses* et *Prévisions d'Enrichissement Gains/Pertes*, complétées par des scénarios simulés *« Et si ? »* et des échéanciers assortis d'alarmes).

- **Archétype collaboratif avancé « Comptes vacances entre amis » (Partage, Solidarité, Apports en nature & Dettes différées) :**
  Un gestionnaire d'événements et de vie partagée (*vacances, week-end, colocation, événement associatif*) prenant en charge les tickets photographiés, le multi-devises hors-ligne et **toute la finesse humaine des accords de groupe** :
  - ventilation par parts égales, coefficients de durée/quantité réelle ou détail ligne par ligne du ticket ;
  - **parts fixes plafonnées** ou **pondérations volontaires de solidarité** (prise en charge collective en tant qu'*« invité partiel »* **ou** transformation du reliquat en **dette différée remboursable à postériori, avec ou sans intérêts**, envers un ou plusieurs membres prêteurs du groupe) ;
  - **réduction de part pour apports matériels ou services** (*hébergement gratuit dans sa maison, prêt/conduite de son véhicule, logistique*), avec justification transparente du *« qui doit combien à qui et pourquoi »* et alarmes de règlement.

### 3.2 Les grandes familles d'agendas visées (« Archétypes ») et le Catalogue de démarrage rapide

Dès la création d'un agenda, un **Catalogue de démarrage rapide** proposera des modèles prêts à l'emploi (*Suivi de Projet*, *Agenda de Rendez-vous*, *Ma Bibliothèque*, *Ma Discothèque*, *Mes Archives*, *Boîte à Idées & Achats*, *Livre des Comptes, Budget & Patrimoine*, *Comptes Vacances & Frais Partagés*, ou *Agenda vierge sur-mesure*), entièrement modifiables par la suite.

| Archétype d'agenda                                                    | Exemples d'usages concrets                                                                                | Spécificités & briques fonctionnelles intégrées                                                                                                                                                                                                                                                                                                 |
| :-------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Suivi & Projets** *(socle actuel enrichi)*                       | Chantiers, feuilles de route, démarches administratives, remise en état d'un bien, listes d'achats        | Arborescence illimitée élément/sous-élément, priorités, statuts, catégories, 5 rôles d'acteurs, durées prévue/réelle, jours ouvrés, périodicité, **allocation de Ressources** et maillage vers notes/comptes/biens.                                                                                                                             |
| **2. Agenda Horaire & Rendez-vous**                                   | Consultations, réunions, cours, astreintes, déplacements, congés, événements                              | **Heure de début & heure de fin** précises (`HH:mm`), éléments **« toute la journée »**, éléments sur **plusieurs journées**, réservation de salle/ressource, **rappels/alarmes**, **détection préventive des chevauchements intra et inter-agendas**, liens vers notes/pièces.                                                                 |
| **3. Bibliothèque, Discothèque, Archives & Objets**                   | Livres, BD, CD/vinyles, films, boîtes d'archives, cave, outillage et collections de valeur                | **Date facultative**, visuels mis en avant (couverture, pochette, photo), tables dédiées (*Auteurs, Éditeurs, Emplacements, Ressources*), valeur estimée optionnelle, **scan caméra ISBN/EAN 100 % hors-ligne** et **Prêts & Emprunts d'objets** reliés à l'Annuaire.                                                                           |
| **4. Carnet d'Idées, Notes, Mémos & Envies d'achats**                 | Idées de projets, notes de lecture, recettes, envies d'achats chiffrées, scénarios préliminaires          | **Aucune date requise**, saisie rapide épurée, **épinglage** en tête, rattachement à la **Table des Ressources**, recherche plein texte & Regex, et **promotion en 1 clic** vers un Projet, un Rendez-vous ou une Simulation/Dépense comptable.                                                                                                 |
| **5. Livre des Comptes, Analytique, Prévisions & Patrimoine**         | Comptes bancaires, liquide, placements, immobilier/véhicules/voilier, prêts & emprunts, budget pluriannuel | **Multi-comptes & virements internes**, **prêts/emprunts avec échéancier**, **analytique multi-axes** (*Nature × Sphères de vie × Bien/Actif × Projet*), **bilan patrimonial Brut/Net & TCO par bien**, **prévisions Recettes/Dépenses et Gains/Pertes** + scénarios *« Et si ? »*, rappels et alarmes.                                         |
| **6. Comptes Partagés (« Comptes vacances entre amis & Colocation »)**| Séjours entre amis, week-ends, colocations, frais ménagers partagés, événements de groupe                 | **Tickets ventilés**, multi-devises hors-ligne, **durées/quantités inégales**, **parts fixes**, **solidarité (« invité ») ou dette à postériori avec/sans intérêts**, **valorisation d'apports en nature/services** (logement, voiture), bilan justifié *« qui doit combien à qui et pourquoi »* et alarmes.                                    |
| **7. Modèle Libre / Sur-mesure**                                      | Tout registre métier, associatif, patrimonial, technique ou comptable spécifique                          | Activation à la carte de toutes les briques fonctionnelles et création libre de **champs personnalisés**, de **tables de critères personnalisées** et de **tables de données personnalisées** (locales ou partagées).                                                                                                                           |

### 3.3 Les 4 régimes temporels d'un élément et les ponts temporels intelligents

Chaque élément vit selon **4 modalités temporelles de base**, enrichies par **3 automatismes transversaux** :
1. **Intemporel (sans date)** : l'élément existe hors calendrier (livre, fiche ressource, bien patrimonial permanent, note d'idée).
2. **Journée entière (`all-day`)** : attaché à un jour précis `AAAA-MM-JJ` sans heure imposée (fête, jalon, écriture comptable, réévaluation patrimoniale datée).
3. **Créneau horaire précis** : attaché à une date avec `heure_debut` et `heure_fin` (`HH:mm`, y compris à cheval sur minuit).
4. **Période multi-journées** : étendu d'une `date_prevue` à une `date_fin` (séjour, chantier, présence individuelle de chaque participant du `03/08` au `10/08` dans des vacances de groupe, servant même à calculer automatiquement ses nuitées !).
5. **Pont temporel des « Prêts & Emprunts d'objets ou de ressources »** : projection automatique à la date de retour prévue.
6. **Pont temporel des « Échéanciers financiers, Prévisions & Dettes post-événement »** : projection calendaire des mensualités d'emprunts, factures récurrentes, primes d'assurance annuelles et échéances de remboursement convenues entre amis (avec ou sans intérêts), assorties d'alarmes jusqu'au règlement effectif.
7. **Vigilance temporelle et matérielle inter-agendas** : détection préventive en `< 1 ms` des conflits horaires et des doubles réservations d'une même Ressource.

### 3.4 De nouvelles vues adaptées à chaque nature d'information

Aux 5 vues existantes (*Carnet de Route, Vue de la Journée, Semaine, Mois, Année*) s'ajoutent **9 vues spécialisées complémentaires**, inspirées des meilleures références existantes et chargées uniquement lorsqu'elles sont sollicitées :
- **Vue Grille Horaire (Journée & Semaine `00h–24h`)** : axe horaire gradué aéré, sous-colonnes de chevauchements et bandeau supérieur figé (multi-jours, retours de prêts, échéances financières).
- **Vue Frise Chronologique (Timeline / Planning & Occupation des Ressources)** : vision horizontale continue des séquences multi-jours, présences des participants et réservations de ressources.
- **Vue Galerie / Rayonnage** : cartes visuelles (couvertures, pochettes, miniatures de biens/ressources/tickets), statut de prêt et accès direct au **scan caméra ISBN/EAN hors-ligne**.
- **Vue Tableau d'Inventaire Multi-Colonnes (avec Totaux & Sous-totaux)** : grille claire triable/filtrable avec ligne de synthèse mathématique (*Somme, Moyenne, Min, Max, Valeur cumulée*).
- **Vue Mur de Notes / Fiches d'Idées** : cartes épinglables épurées avec chiffrage de ressources liées et promotion rapide vers un autre agenda.
- **Vue par Colonnes (Kanban)** : colonnes sobres pilotées par n'importe quelle table de critères native ou personnalisée.
- **Vue Grand-Livre, Trésorerie & Analyse Multi-Axes** *(Livre des comptes)* : soldes par compte (*Pointé / Courant / Projeté*), journal à solde progressif et **explorateur analytique croisé** (*Par Nature, Par Domaine de vie, Par Bien/Actif, Par Projet*).
- **Vue Bilan Patrimonial & Prévisions Pluriannuelles (Trésorerie + Gains/Pertes + « Et si ? »)** *(Livre des comptes)* : photographie nette *Actifs Liquides + Placements + Biens immobilisés − Dettes = Patrimoine Net*, courbes prévisionnelles de trésorerie (recettes/dépenses) et de résultat (gains/pertes), avec interrupteur d'activation des **scénarios simulés « Et si ? »**.
- **Vue Bilan d'Équité de Groupe, Solidarité & Échéancier Post-Séjour** *(Comptes entre amis)* : récapitulatif transparent par participant (*Payé, Apports en nature valorisés, Consommation théorique, Ajustement forfaitaire/solidaire, Solde immédiat à régler et éventuelle Dette différée post-événement avec/sans intérêts*), plan minimal de virements et fiches PDF individuelles justificatives.

### 3.5 Fusions virtuelles multi-agendas, Maillage transversal & Flux inter-agendas

- **Superposition virtuelle multi-agendas & Coloration par agenda** : lecture SQL unifiée ultra-rapide (`WHERE agenda_uid IN (...)`) de plusieurs agendas hétérogènes tout en préservant l'isolation logique et le partage sélectif de chaque agenda (`agendas/agenda_<uid>/` sur Drive virtuel).
- **Maillage transversal (`linked_items`)** : relier par exemple la fiche Bien **« Voilier »** à la fois à son **Chantier de remise en état** (*Agenda Projets*), à ses **Polices et Contrats** (*Agenda Archives*), à ses **Navigations** (*Agenda Rendez-vous*) et à toutes ses **Dépenses d'achat, d'assurance et de port** (*Livre des comptes*).
- **Passerelles financières intelligentes** : promotion d'une *Idée d'achat* en **Scénario « Et si ? »** puis en **Dépense réelle**, et transfert en 1 clic des **dettes post-vacances entre amis** vers le module *Prêts & Créances* du *Livre des comptes*.

### 3.6 Principes transversaux de sobriété, légèreté mobile, architecture `SQLite-Wasm + OPFS` et refonte ergonomique

Pour éviter toute usine à gaz au fur et à mesure que l'application gagne en polyvalence et que les archives s'accumulent sur plusieurs années, **5 axes directeurs** orientent la conception :
1. **Légèreté sur smartphones et petits ordinateurs & Double distribution 100 % hors-ligne (`PWA` + `.apk` Android autonome)** : abandon du fichier `.html` unique au profit d'une **Application Mère Ultra-Légère + Modules Satellites chargés à la demande (`import()`)** servis hors-ligne par le Service Worker (`sw.js`) sur tous les navigateurs **et** embarqués intégralement dans un fichier **`.apk` Android (`Capacitor`)** réinstallable sans aucun réseau (produit automatiquement via GitHub Actions et en une commande `npm run build:apk` sur votre PC), accompagnés de la virtualisation du DOM, des miniatures binaires dans l'`OPFS` et du mode économie d'énergie/batterie automatique.
2. **Socle relationnel décentralisé « Local-First » (`SQLite-Wasm + OPFS`) & Synchronisation `DeltaSync` universelle** : requêtes SQL indexées en `< 5 ms` sur smartphone même avec des centaines de milliers d'éléments terminés conservés à vie pour justification, et synchronisation différentielle fonctionnant **aussi bien sans serveur (Drives virtuels : `Snapshots + Deltas par appareil`) qu'avec un serveur optionnel `PHP + MySQL`**.
3. **Interface utilisateur affinée, aérée et inspirée de l'état de l'art** : divulgation progressive des champs selon le type d'agenda (ne montrer que l'utile), suppression de la surcharge visuelle et inspiration assumée des meilleures applications existantes de chaque domaine.
4. **Nouveau Thème visuel « Léger » (`data-theme="leger"`)** : troisième thème équilibré, ni trop sombre ni trop éblouissant, conçu pour le confort oculaire prolongé.
5. **Refonte complète des affichages, des rapports d'impression A4 et des exportations ouvertes** : gabarits d'impression éditoriaux propres et exports universels pérennes (`.zip` contenant `.sqlite` + `.json` frugal + `medias/`, `.xlsx` multi-tables, `.csv`, `.ics`, `.pdf` vectoriel A4) adaptés à chaque archétype.

---

## 4 Fondations préalables sur l'application actuelle avant déploiement des nouveaux archétypes

Avant d'introduire les nouveaux archétypes d'agendas, l'application actuelle (`v1.8.0.6`) sera successivement assainie (`4.1`) puis dotée de ses briques d'abstraction génériques et frugales (`4.2` à `4.12`) :

### 4.1 Obtention du « Socle sain » : Chasse aux bogues existants, purge du code mort, nettoyage des menus grisés et retrait déjà effectué du générateur `.html` unique
- **Chasse méthodique aux bogues logiques et métier** : audit complet des calculs de dates/périodicités, de l'arborescence élément/sous-élément, des compteurs, des filtres/tris, de la synchronisation multi-appareils/SAF et des modales, avec création systématique d'un test de non-régression pour chaque anomalie corrigée.
- **Simplification et dégraissage du code** : élimination des branches mortes, des fonctions redondantes et des duplications DOM/SVG (sprite SVG unique `<symbol>`). *(Note : le retrait complet de la machinerie de génération et de téléchargement du fichier `.html` autonome unique — `standaloneCodeFormatter.ts`, `buildCleanStandaloneHtmlSnapshot`, `downloadAppHtml`, menu/modales associés et mise à jour de `/REGLES_PROJET.md` & `/ARCHITECTURE_MAP.md` — est **déjà réalisé depuis la `v1.8.0.6`**).*
- **Arbitrage et nettoyage des 9 éléments actuellement grisés (`is-untested-option-locked`)** : suppression pure et simple des fonctions abandonnées ou redondantes, et masquage propre de celles conservées pour un jalon ultérieur *(voir inventaire détaillé en section 5.8.3)*.

### 4.2 Sanctuarisation déclarative et auto-cicatrisation des lignes système selon l'Option B (`SystemRowLock`)
- Sur toutes les entrées marquées `systemLocked: true` (`termine`, `supprime`, `nouveau`, `active`, `urgent`, `super_critique`…), verrouiller la **présence** (auto-réinjection), l'**identifiant `id`**, le **`systemCode`**, le **libellé `nom`**, l'**interdiction de suppression** et l'**interdiction de copie/duplication**, tout en **laissant l'utilisateur personnaliser leur `couleur` et leur `ordre`**.

### 4.3 Généralisation du moteur relationnel (`RelationalSchemaRegistry` & CRUD générique sans orphelins)
- Unifier les tables actuelles (`priorites`, `statuts`, `categories`, `personnes`, `elements`) sous un contrat relationnel déclaratif unique mappé directement en tables `SQLite` locales (et `MySQL` en option), gérant les clés étrangères `1–N`, `N–N`, les hiérarchies sans cycle et les politiques de suppression (`restrict | archive | reassign | set_null | remove_from_list`).

### 4.4 Descripteurs déclaratifs de champs (`FieldDescriptorRegistry`), Colonnes SQL & Sobriété des échanges
- Piloter formulaires, validations, filtres SQL, recherche, tris, totaux et exports depuis un registre unique de métadonnées, en combinant colonnes SQL indexées pour les axes fréquents et **sérialisation JSON frugale (sans clés optionnelles vides)** pour les extensions dynamiques, snapshots et exports.

### 4.5 Moteur local `SQLite-Wasm + OPFS` en `Web Worker` dédié & Fenêtre mémoire légère (`15–25 Mo` RAM)
- Déléguer le stockage et l'interrogation à **`SQLite-Wasm` sur `OPFS`** (`opfs-sahpool` sans `COOP/COEP`, coordonné par `Web Locks` et protégé par `navigator.storage.persist()`) : les dizaines ou centaines de milliers d'éléments d'archives restent sur la mémoire flash du téléphone (requêtables par index SQL en `< 5 ms`), tandis que l'interface ne monte en RAM que la fenêtre active d'affichage et un micro-index léger des créneaux occupés (`BusySlotsIndex`).

### 4.6 Généralisation de l'identité universelle (`uid` permanent & `EntityRef`) et valorisation de `Personne.type_acteur`
- Garantir un `uid` immuable (UUID/ULID) sur chaque entité pour les fusions et deltas sans collision, et exploiter pleinement `Personne.type_acteur` (`1 = Organisme / Banque / Assureur / Fournisseur`, `2 = Personne physique / Ami / Membre`).

### 4.7 Moteur mathématique exact en centimes (`ExactMoneyAndRatioEngine`), calculs d'intérêts & agrégateurs multi-axes
- Manipuler tous les montants en **centimes entiers (`INTEGER` SQL / `SafeInteger` JS)**, gérer la répartition au **Plus Fort Reste**, les formules d'**intérêts simples et composés / tableaux d'amortissement** et les agrégateurs d'arbre (`computeTreeRollup`) et de facettes croisées (`computeMultiAxisRollup`).

### 4.8 Support architectural des « Référentiels partagés inter-agendas » (`SharedCatalogs` — *validé*)
- Permettre le partage optionnel de tables transversales (`shared_personnes`, `shared_ressources`, `shared_biens_patrimoine`) entre plusieurs agendas (tables partagées en local `SQLite` / `MySQL` et espace dédié `catalogs/shared_<type>/` sur Drive virtuel), avec repli autonome complet à l'export unitaire.

### 4.9 Architecture modulaire « Noyau Mère + Satellites chargés à la demande (`import()`) », Médias `OPFS` & Gouverneur Batterie
- Grâce à l'abandon du `.html` monolithique, découper nativement l'application en chunks Vite mis en cache par `sw.js` et chargés à la demande (`import()`), stocker les photos/couvertures et leurs miniatures (`~10 Ko`) en binaire brut dans l'`OPFS`, ne monter dans le DOM que la vue active virtualisée et activer un **Mode Éco automatique** sur les petits appareils.

### 4.10 Journal transactionnel unifié (`sync_outbox`) & Synchronisation `DeltaSync` Bi-Transport (Drives Virtuels sans serveur ou `PHP/MySQL` optionnel)
- Enregistrer atomiquement dans `SQLite` chaque modification métier et son entrée de journal différentiel (`sync_outbox`), puis propager exactement ces mêmes deltas soit **sans serveur sur un Drive virtuel / SAF** (*Snapshots périodiques + fichier de Deltas `append-only` propre à chaque appareil*), soit vers la **passerelle serveur optionnelle `PHP / MySQL`** (`api_sync.php`).

### 4.11 Refonte ergonomique aérée, Thème « Léger » intermédiaire & Gabarits unifiés d'Impression / Export
- Aérer les écrans actuels, introduire le 3e thème officiel **`Léger`** (ni trop sombre ni trop clair) et moderniser l'architecture des impressions A4 et des exports avant d'y décliner les nouvelles vues.

### 4.12 Encapsulation Android `.apk` 100 % hors-ligne (`Capacitor`), Protection `hasFragileUserData` & Double chaîne de build (GitHub Actions + Commande unique PC)
- À partir de la **même base de code unique** (`dist/`), encapsuler l'application dans un fichier **`.apk` autonome léger (`~5–10 Mo`)** protégeant les données contre toute suppression accidentelle hors réseau, assorti d'un workflow gratuit **GitHub Actions** à chaque nouvelle version et d'un script **`npm run build:apk`** exécutable en une commande sur votre PC avec la même clé de signature.

---

## 5 Analyses architecturales et fonctionnelles approfondies

### 5.1 Faisabilité à 100 % sans aucune perte des fonctionnalités ni des données existantes

Toutes les extensions et simplifications envisagées restent **100 % rétrocompatibles** avec vos données `v1.8.0.5` :
- Au premier lancement du nouveau moteur, un importateur automatique sans perte migrera de façon transparente vos anciens fichiers `agenda_[id].json`, caches `IndexedDB` et sauvegardes `.zip` directement dans la base locale **`SQLite-Wasm + OPFS`** sous l'archétype **« Suivi & Projets »**.
- Les moteurs existants (arborescence élément/sous-élément, récurrences avec exceptions unitaires, annuaire `personnes`, coffre chiffré `AES-GCM`, déduplication `medias/<sha256>`, sauvegarde ouverte `.zip`) sont intégralement conservés, assainis et mutualisés ; seul l'ancien livrable `.html` monolithique (`file://`) est volontairement abandonné au profit de la **PWA installable 100 % hors-ligne (`sw.js`)**.

---

### 5.2 Évaluation de la complexité et maîtrise des défis techniques structurants

La richesse fonctionnelle visée est celle d'une **suite personnelle intégrée**, mais elle reste **légère, maintenable et maîtrisée** grâce à deux leviers :
1. **Tout ramener à un petit nombre de briques génériques pures** dans `src/domain/` (tables relationnelles déclaratives, descripteurs de champs, arithmétique entière en centimes, index temporel `O(1)`), au lieu d'empiler du code spécifique redondant pour chaque type d'agenda ;
2. **Séparer le noyau central minimal des modules spécialisés chargés uniquement à la demande**, afin que la richesse fonctionnelle globale ne se traduise jamais par une lourdeur d'interface ni par une surcharge mémoire sur petit appareil.

---

### 5.3 Architecture cible du socle commun (Capacités composables, Modèle temporel, Fusions, Scan & Ressources)

- **Profils composables (`AgendaCapabilities`) :** chaque agenda active uniquement les briques dont il a besoin (`enableTimeSlots`, `enableMultiDay`, `enableReminders`, `enableConflictCheck`, `enablePinning`, `enableHierarchy`, `enableResourcesCatalog`, `enableLoans`, `enableBarcodeScan`, `enableCrossLinks`, `enableMultiAccounts`, `enableMultiAxisAnalytics`, `enablePatrimonyAndForecasts`, `enableExpenseSplitting`), ce qui **allège automatiquement les menus et les formulaires** en masquant tout ce qui est hors sujet pour cet agenda.
- **Table des Ressources (`ResourceCatalog`) :** gère les matériels, matériaux, consommables, salles, véhicules et achats prévus, avec suivi de stock optionnel, coût de référence et liaison directe `resource_allocations` depuis les projets, idées, prêts et dépenses.

---

### 5.4 Débroussaillage approfondi & Propositions sur le « Livre des comptes » : Patrimoine, Casse-tête des Catégories (cas du Voilier) et Prévisions

#### 5.4.1 Diagnostic sur votre exemple du « Voilier » : pourquoi l'arbre classique de catégories échoue toujours
Avec un simple arbre « Catégories ➔ Sous-catégories », un sous-poste n'a qu'**un seul parent**, alors que pour votre **voilier** (`25 000 €` d'achat, `4 000 €` de remise en état, `800 €` d'assurance, `1 200 €` de taxes/port), vous avez légitimement besoin de voir ces montants remonter à la fois dans **Assurances**, dans **Loisirs**, dans **Véhicules & Nautisme** et sur la fiche du bien **Voilier**, tout en distinguant ce qui relève d'un **actif revendable** (`25 000 €`) de ce qui relève d'une **consommation pure** (`800 €`).

#### 5.4.2 Proposition n°1 — Les 4 facettes analytiques simples avec héritage automatique (Saisie en 2 clics)

| Facette analytique | À quelle question répond-elle ? | Cardinalité | Application concrète au cas du **Voilier** |
| :--- | :--- | :--- | :--- |
| **1. Nature économique (`Quoi ?`)** | Quelle est la nature intrinsèque du flux ? | **1 choix** (arbre court et universel) | • Achat du voilier : *Acquisition de bien / Immobilisation*<br>• Remise en état : *Travaux valorisants* ou *Entretien & Réparations*<br>• Prime annuelle : **Assurances**<br>• Droit annuel : **Impôts & Taxes** |
| **2. Bien / Actif ou Ressource rattaché(e) (`Sur quel objet ?`)** | À quel élément concret de ma vie ou de mon patrimoine se rapporte ce flux ? | **Optionnel (0 ou 1)** | Fiche Bien : **« Voilier »** *(créée une seule fois)* |
| **3. Sphères / Domaines de vie (`Pour quel domaine ?`)** | Dans quel(s) grand(s) domaine(s) budgétaire(s) principal(aux) classer cet usage ? | **Multi-étiquettes (1 ou plusieurs)** | La fiche **« Voilier »** porte une fois pour toutes les **2 sphères principales** : `[Loisirs]` **ET** `[Véhicules & Nautisme]` |
| **4. Projet / Événement (`Dans quel cadre ponctuel ?`)** | S'inscrit-il dans une opération temporaire chiffrée ? | **Optionnel (0 ou 1)** | Ex. *« Remise à neuf Voilier »* ou *« Croisière Été »* |

Lorsque vous saisissez la prime d'assurance de `800 €`, vous indiquez uniquement **`Nature = Assurance`** et **`Bien = Voilier`** : l'écriture hérite automatiquement des sphères `[Loisirs]` et `[Véhicules & Nautisme]`, remonte dans chacune des analyses thématiques, alimente le coût complet du voilier, et **n'est comptée qu'une seule fois** dans le total général grâce au dédoublonnage par `uid` d'écriture.

#### 5.4.3 Proposition n°2 — Structurer la Gestion et la Valeur du Patrimoine en 4 poches claires
1. **Trésorerie disponible (Liquidités immédiates)** : comptes courants et espèces/liquide.
2. **Épargne & Placements financiers** : livrets, assurance-vie, dépôts à terme, portefeuilles titres.
3. **Biens patrimoniaux / Actifs physiques** (*Immobilier, Voitures, **Voilier**, Équipements durables, Collections*) : quote-part de détention (`%`), valeur d'acquisition, **travaux valorisants (CAPEX)**, **valeur actuelle estimée** (manuelle ou amortissement indicatif) et cumul des **frais d'usage (OPEX)**.
4. **Passifs & Dettes** : capital restant dû sur chaque emprunt bancaire ou dette personnelle.
- Calcul automatique temps réel : **Patrimoine Brut**, **Patrimoine Net** (*Brut − Dettes restantes*) et **Coût économique réel de détention (TCO)** par bien.

#### 5.4.4 Proposition n°3 — Double Prévisionnel (« Recettes / Dépenses » vs « Gains / Pertes ») & Scénarios « Et si ? »
- **A. Prévision de Recettes / Dépenses *(Trésorerie / Cash-flow)*** : projette toutes les entrées et sorties d'argent liquide compte par compte pour anticiper le solde disponible et prévenir tout découvert.
- **B. Prévision de Gains / Pertes *(Résultat économique & Variation du Patrimoine Net)*** : projette l'enrichissement ou l'appauvrissement réel (hors transferts de capital et hors part de capital remboursé d'un emprunt, mais en intégrant revenus, charges courantes, intérêts d'emprunt et décote/appréciation estimée des biens).
- **C. Simulateur « Et si ? »** : hypothèses activables/désactivables en un clic recalculant les deux courbes sans toucher aux écritures réelles.

---

### 5.5 Modélisation complète des « Comptes vacances entre amis » : Parts fixes, Solidarité vs Dettes à postériori (avec ou sans intérêts) et Apports en nature / Services

Le moteur d'équité exécute une **séquence de calcul transparente en 4 niveaux** :

#### 5.5.1 Niveau 1 — Consommation brute individuelle
Parts égales, pondération objective par durée/quantité réelle (ex. nuitées de présence) ou ventilation ligne à ligne du ticket, en multi-devises hors-ligne.

#### 5.5.2 Niveau 2 — Valorisation des apports en nature matériels et de services
Pour un *logement gratuit dans sa maison* ou un *véhicule personnel mis à disposition* : soit par **crédit non monétaire valorisé** (ex. `+500 €` ou barème kilométrique/nuitée crédité à l'apporteur), soit par **abattement/pondération réduite de part**.

#### 5.5.3 Niveau 3 — Parts fixes plafonnées & Pondérations volontaires
L'écart `Δ` entre la part théorique et la contribution immédiate retenue est traité au choix selon :
- **Mode A — « Solidarité / Invité partiel »** (pris en charge définitivement par le groupe, zéro dette ultérieure) ;
- **Mode B — « Avance / Prêt post-événement »** (pris en charge à la clôture par un ou plusieurs membres prêteurs du groupe, générant une **dette à postériori sans intérêts `0 %` ou avec intérêts**, échéancier, alarmes et export en 1 clic vers le *Livre des comptes*).

#### 5.5.4 Niveau 4 — Double bilan de clôture
Plan minimal de virements immédiats (`Min-Cash-Flow`) + échéancier justifié des engagements post-séjour.

---

### 5.6 Sanctuarisation des lignes système selon l'Option B validée

- **Verrouillés par le code** : présence permanente (auto-réinjection), `id`, `systemCode`, `nom`, interdiction de suppression et interdiction de duplication/copie.
- **Personnalisables par l'utilisateur** : nuance de `couleur` (avec bouton de retour à la couleur d'origine) et `ordre` d'affichage.

---

### 5.7 Moteur relationnel extensible & Référentiels partagés (`SharedCatalogs`)

- Tables de critères (`custom_criteria_tables`) et de données (`custom_data_tables`) à identifiants immuables (`uid`), stockées nativement dans `SQLite-Wasm` (et `MySQL` en option), locales à un agenda ou partagées entre agendas (`SharedCatalogs`), protégées par vérification référentielle SQL indexée en `< 1 ms` et archivage sécurisé des entités comptables déjà mouvementées.

---

### 5.8 Stratégie préalable d'éradication des bogues (code & métier), de simplification du code et d'arbitrage des options grisées

#### 5.8.1 Protocole en 4 volets pour repérer et éliminer les bogues logiques (code et métier)
1. **Audit des invariants métier (`src/domain/`)** : vérification systématique des cas limites sur les dates/fuseaux horaires (bascule heure d'été/hiver, fins de mois `28/29/30/31`), les occurrences récurrentes modifiées ou supprimées unitairement, les re-calculs d'arborescence élément/sous-élément lors de déplacements/suppressions, les filtres combinés et le tri personnalisé.
2. **Audit des transitions d'état et de stockage (`src/storage/` & `src/ui/core/`)** : élimination des courses critiques (*race conditions*) entre édition rapide, sauvegarde automatique différée, journal `.ops.json` et fusion 3-voies ; durcissement de la reprise sur poignée de fichier Android SAF après mise en veille ; vérification de l'absence de fuite d'écouteurs d'événements DOM.
3. **Audit visuel et interactif bout-en-bout (PC + Mobile tactile)** : vérification systématique de chaque modale, chaque compteur d'en-tête, chaque glisser-déposer et chaque import/export sur agendas vides, agendas standards et agendas très volumineux.
4. **Verrouillage anti-retour** : chaque bogue identifié fait l'objet d'un test automatisé dédié (`node:test`) garantissant qu'il ne pourra plus jamais réapparaître lors des jalons suivants.

#### 5.8.2 Simplification structurelle du code et des données
Aujourd'hui, l'application totalise environ `~101 000` lignes (HTML + TypeScript). Pour **réduire massivement et simplifier le code** au lieu de l'alourdir :
- **Suppression complète de l'usine d'assemblage du fichier `.html` unique autonome** (`standaloneCodeFormatter.ts`, `buildCleanStandaloneHtmlSnapshot`, réécriture/indentation d'AST HTML/JS et contournements `<script` associés) : économise d'un seul coup plusieurs milliers de lignes de code complexe et lève tous les verrous qui empêchaient l'usage natif des `Web Workers`, du `Wasm` et du découpage dynamique `import()`.
- **Factorisation d'un registre unique de symboles SVG (`<symbol id="...">` + `<use href="#...">`)** : centraliser les dégradés et chemins vectoriels des icônes 3D en symboles réutilisables réduira immédiatement le poids du DOM et d'`index.html` de plusieurs centaines de lignes.
- **Remplacement du code répétitif par des composants déclaratifs génériques** et **unification du moteur de stockage/requêtage autour du SQL relationnel** (`SQLite-Wasm` en local = même logique que `MySQL` en ligne, au lieu de maintenir deux mondes incompatibles).
- **Échanges et sauvegardes frugaux (« Sparse JSON » / Deltas compacts)** : ne sérialiser dans les deltas et exports JSON que les propriétés utiles, sans métadonnées temporaires d'interface.

#### 5.8.3 Inventaire exhaustif et propositions d'arbitrage sur les **9 parties actuellement grisées** (`is-untested-option-locked`) dans le code

Une inspection complète du code actuel (`index.html`, `mainMenuAndPrintModals.ts`, `storageVaultAndConflictModals.ts`) montre exactement **9 fonctionnalités grisées** (« En validation / Bientôt disponible ») :

| Élément actuellement grisé dans l'application | Emplacement actuel | Recommandation d'arbitrage | Justification pragmatique |
| :--- | :--- | :--- | :--- |
| **1. Onglet `Serveur PHP`** (`storage-mode-tab="php"`) | Modale Stockage | **GARDER le socle technique, MASQUER tant que non activé, puis RÉUTILISER** | Fondation directe du futur **Transport B optionnel `PHP / MySQL` à synchronisation différentielle** (voir 5.10). |
| **2. Coffre-fort PIN & export `.key.json` + cadenas d'en-tête** (`#storage-vault-frame-2`, `#btn-header-vault-lock`) | Modale Stockage & En-tête | **GARDER & FINALISER proprement (ou masquer d'ici là)** | Précieux dès qu'on gère son **Livre des comptes** et son **Patrimoine** (`AES-GCM` déjà codé dans `src/storage/vault/`, applicable aux packs et deltas sur Drive). |
| **3. Onglet `Local Universel`** (`storage-mode-tab="browser"`) | Modale Stockage | **ÉLIMINER l'onglet grisé** | Redondant : le socle local natif (`SQLite-Wasm + OPFS` + PWA hors-ligne + sauvegardes `.zip`) fonctionne d'office sur tout appareil sans configuration. |
| **4. Onglet `Serveur WebDAV`** (`storage-mode-tab="webdav"`) | Modale Stockage | **ÉLIMINER (sauf si vous avez un NAS WebDAV personnel)** | Si *Dossier local/SAF + Google Drive + OneDrive + Serveur PHP/MySQL* couvrent tous vos usages, supprimer WebDAV allège `httpAdapters.ts` et la modale Stockage. |
| **5. `Exporter / Importer Google Sheets · En validation`** (`menu-btn-export-gsheet` / `import-gsheet`) | Menu Principal | **ÉLIMINER (ou retirer par défaut)** | Le connecteur `.xlsx` hors-ligne s'ouvre déjà dans Excel, LibreOffice **et** Google Sheets sans OAuth supplémentaire ; supprimer `googleSheetsSync.ts` économise un gros bloc de code inutilisé. |
| **6. `Statistiques & Vélocité`** (`future_stats`) | Menu Principal (Futur) | **SUPPRIMER ce bouton grisé** | Remplacé par les synthèses intégrées aux vues (*Totaux d'inventaire, Analytique & Patrimoine, Bilan d'équité*). |
| **7. `Gestion Multi-Utilisateurs & Profils`** (`future_profils`) | Menu Principal (Futur) | **ÉLIMINER** | Redondant avec l'Annuaire des Personnes, les participants d'un agenda de groupe et le partage par Drive virtuel ou `PHP/MySQL`. |
| **8. `Chronomètre & Timer Pomodoro`** (`future_chrono`) | Menu Principal (Futur) | **ÉLIMINER** | Fonction accessoire hors cœur de cible qui alourdirait l'interface inutilement. |
| **9. `Dépendances réflexives WBS` (`future_wbs`) & `Verrouillage collaboratif` (`future_lock`)** | Menu Principal (Futur) | **SUPPRIMER ces 2 boutons grisés** | Le maillage `linked_items` remplace `future_wbs`, et la synchronisation par deltas sans conflit remplace tout verrouillage manuel. |

---

### 5.9 Légèreté sur smartphones et petits ordinateurs : Architecture PWA « Application Mère + Modules Satellites » et les 7 leviers d'économie CPU, Mémoire et Batterie

#### 5.9.1 Le risque de lourdeur est-il réel ? Oui, si le code et les archives restaient chargés d'un seul bloc en RAM
Sur un smartphone d'entrée/milieu de gamme (2 à 4 Go de RAM, processeur mobile économe) ou un petit PC portable, charger d'un seul bloc en mémoire vive toutes les librairies internes, toutes les modales HTML, 14 vues simultanées et des dizaines ou centaines de milliers d'éléments d'archives ralentirait le démarrage et consommerait inutilement de la batterie.

#### 5.9.2 Architecture retenue : « Application Mère Ultra-Légère (Hub Central) » + « Modules Satellites Indépendants » en PWA hors-ligne
Grâce à l'abandon du fichier `.html` unique (`file://`), la compilation Vite produit nativement une architecture modulaire mise en cache à 100 % hors réseau par le Service Worker (`sw.js`) :
- Au lancement, seule l'**Application Mère** démarre (`~15 à 20 %` du code applicatif : sélecteur d'agendas, barre épurée, connecteur au `Web Worker SQLite/OPFS`, synchronisation et vue par défaut de l'agenda courant).
- Les briques spécialisées sont isolées en **Modules Satellites indépendants** chargés à la volée par `import()` (*Satellite Projets & Arborescence*, *Satellite Horaire & Planning*, *Satellite Collections & Scan EAN*, *Satellite Livre des Comptes & Patrimoine*, *Satellite Comptes entre Amis*, *Satellite Impression/PDF/Excel*).
- Tant qu'un type d'agenda n'est pas ouvert sur le téléphone, son satellite n'occupe **`0 Mo` de RAM**, tout en interrogeant **exactement la même base locale `SQLite-Wasm + OPFS`** (y compris pour les **fusions virtuelles multi-agendas**).

#### 5.9.3 Les 7 leviers complémentaires pour économiser puissance CPU, mémoire RAM et batterie
1. **Zéro chargement complet en RAM grâce à `SQLite-Wasm + OPFS`** : que la base locale contienne `500` ou `500 000` éléments archivés, le moteur SQLite sur mémoire flash ne lit que les pages `4 Ko` nécessaires via ses index B-Tree (`~15 à 25 Mo` de RAM active constante).
2. **Millésimes d'archives froides (`archive_YYYY.pack`) pour la synchronisation** : figer les années clôturées en packs immuables évite de les re-synchroniser sur le réseau, tout en les laissant **100 % interrogeables localement en `< 5 ms`** dans `SQLite` pour rendre compte d'un historique ancien à n'importe quelle date.
3. **Montage DOM exclusif et virtualisation des listes** : ne construire dans le DOM **que la vue active** et ne rendre à l'écran que la fenêtre visible de `30 à 50` éléments (`LIMIT / OFFSET` ou curseur indexé) lors du défilement.
4. **Médias et miniatures binaires bruts dans l'`OPFS` (`~10 Ko` par miniature)** : stocker les photos, tickets et couvertures directement en octets bruts dans `OPFS/medias/` (sans gonflement Base64 `+33 %`), afficher uniquement les miniatures légères dans les listes/galeries et ne lire la haute résolution qu'à l'ouverture plein écran.
5. **Mode « Éco / Appareil Léger » automatique et manuel (`powerGovernor.ts`)** : coupure automatique sur petits appareils des effets GPU gourmands (`backdrop-filter: blur`, ombres complexes, animations décoratives) et suspension à 100 % des traitements d'arrière-plan écran éteint.
6. **Exécution hors fil principal dans le `Web Worker` dédié** : toutes les requêtes SQL, recherches plein texte (`FTS5`), agrégations comptables multi-axes, imports Excel et lectures/écritures synchrones `OPFS` tournent dans un thread séparé sans jamais figer le défilement tactile (`60 fps`).
7. **Écritures unitaires instantanées par Deltas (`sync_outbox`)** : chaque validation d'élément n'écrit que quelques centaines d'octets en `< 2 ms` au lieu de réécrire tout un agenda.

#### 5.9.4 Continuité absolue en cas de désinstallation accidentelle hors réseau : Encapsulation `.apk` autonome (`Capacitor`) + Double usine de génération (GitHub Actions gratuite & Commande unique PC)

Sur smartphone Android, glisser par mégarde l'icône d'une PWA vers *« Désinstaller / Supprimer »* alors que l'on est coupé du monde (montagne, mer, voyage à l'étranger sans réseau) peut empêcher de relancer l'application si le Service Worker est invalidé. Pour offrir une parade **100 % hors-ligne** sans dupliquer une seule ligne du code métier :

1. **Choix architectural : `Capacitor` (embarquant `100 %` de `dist/`) plutôt que `TWA / PWABuilder`** :
   - Contrairement à une enveloppe `TWA` (coquille vide de `~1 Mo` qui tente de télécharger l'URL web et échoue hors réseau), un `.apk` **`Capacitor`** embarque physiquement tous les fichiers compilés de `dist/` (`index.html`, `JS` de l'App Mère et des Satellites, `CSS`, binaire `SQLite-Wasm`, icônes) dans `assets/public/` et s'appuie sur le moteur système `Android System WebView` déjà intégré à Android (`~5 à 10 Mo` au total).
   - L'utilisateur conserve simplement le fichier `mes-agendas-autonomes.apk` dans un dossier de son téléphone (`Téléchargements` / `Documents` ou clé USB-C) : même en **Mode Avion total (`0 réseau`)**, toucher ce fichier dans l'application *Fichiers* d'Android réinstalle toute l'application en quelques secondes.
   - **Bonus natif Android optionnel :** ce conteneur `Capacitor` permet en outre de programmer de **vraies alarmes et notifications locales système** (`@capacitor/local-notifications`) qui sonnent à l'heure exacte même lorsque l'application est fermée depuis plusieurs jours.

2. **Triple bouclier de préservation des données lors d'une désinstallation accidentelle d'`.apk`** :
   Par défaut sur Android, désinstaller un `.apk` efface son bac à sable interne privé (`/data/data/...`). Nous verrouillons donc **3 niveaux de protection complémentaires** :
   - **Niveau 1 (`AndroidManifest.xml`) :** activation systématique de l'attribut officiel **`android:hasFragileUserData="true"`**, qui interdit la purge silencieuse lors d'une désinstallation et affiche à l'utilisateur la case *« Conserver les données de l'application »* (préservant ainsi la base interne jusqu'à la réinstallation hors-ligne de l'`.apk`).
   - **Niveau 2 (Dossier visible `Documents/Mes-agendas_autonomes` via SAF / Filesystem) :** les `Snapshots + Deltas` synchronisés dans un dossier personnel choisi sur le téléphone **ne sont jamais supprimés par Android lors de la désinstallation d'un `.apk` ou d'une PWA**. Sitôt l'`.apk` réinstallé hors-ligne, repointer vers ce dossier local reconstruit `100 %` de la base `SQLite` en quelques secondes sans Internet.
   - **Niveau 3 (Archives `.zip` ouvertes)** : sauvegardes automatiques ou en 1 clic dans ce même dossier personnel survécues à toute désinstallation.

3. **Règle d'or d'interopérabilité : Clé de signature unique (`keystore.jks`) partagée entre votre PC et GitHub Actions** :
   - Android n'autorise la mise à jour transparente d'un `.apk` par-dessus une version déjà installée (sans désinstaller) **que si les deux fichiers `.apk` ont été signés avec le même certificat cryptographique**.
   - Une clé privée unique `mes-agendas-release.jks` sera générée une seule fois (gardée précieusement hors du code source Git via `.gitignore` sur votre PC, et déposée chiffrée dans les * Encrypted Secrets* de votre dépôt GitHub). Ainsi, un `.apk` compilé automatiquement par GitHub Actions et un `.apk` compilé sur votre PC seront **100 % interchangeables** sur vos appareils.

4. **Canal 1 — Génération automatique et gratuite à chaque version via GitHub Actions (`.github/workflows/build-android-apk.yml`)** :
   - À chaque nouveau tag de version (`v*`, aligné sur `APP_VERSION`) ou sur simple clic manuel (*Run workflow*), une machine virtuelle Ubuntu gratuite de GitHub Actions installe Node.js + Java 21 (Temurin) + Android SDK Command-Line Tools, exécute `npm ci && npm run test && npm run build`, synchronise `npx cap sync android`, compile `./gradlew assembleRelease`, signe l'`.apk` avec les secrets du dépôt et publie automatiquement **`mes-agendas-autonomes-vX.Y.Z.W.apk`** directement téléchargeable dans l'onglet **Releases** de GitHub.

5. **Canal 2 — Compilation autonome sur votre PC en une seule commande (`npm run build:apk`)** :
   - Mise en place légère et documentée sur votre PC (**JDK 21 + Android SDK Command-Line Tools** légers en ligne de commande — sans même avoir besoin d'ouvrir l'interface lourde d'Android Studio au quotidien — + fichier local `.apk-signing.env` non versionné pointant vers votre `mes-agendas-release.jks`).
   - Une **unique commande `npm run build:apk`** (`scripts/buildAndroidApk.ts`) vérifiera automatiquement les variables `JAVA_HOME` / `ANDROID_HOME`, lancera la compilation web `npm run build`, mettra à jour automatiquement `versionName` (`APP_VERSION`) et `versionCode` dans `android/app/build.gradle`, compilera et signera l'`.apk` final puis le déposera prêt à copier sur smartphone dans **`dist_apk/mes-agendas-autonomes-v<APP_VERSION>.apk`**.

---

### 5.10 Architecture Unifiée de Stockage & Synchronisation : Base Locale Décentralisée « `SQLite-Wasm + OPFS` » et Moteur `DeltaSync` Bi-Mode (Drives Virtuels sans serveur ou `PHP/MySQL` optionnel)

#### 5.10.1 Pourquoi le duo « PWA hors-ligne + `SQLite-Wasm` sur `OPFS` » change la donne (et précautions techniques impératives)
- **Fin de `localStorage` et du JSON monolithique en RAM** : `localStorage` (synchrone, bloquant et plafonné à `~5 Mo`) est proscrit pour les données métier ; l'`Origin Private File System (OPFS)` offre un accès binaire direct à la mémoire flash du smartphone via `createSyncAccessHandle()` dans un `Web Worker`, propulsant le véritable moteur relationnel **SQLite (`@sqlite.org/sqlite-wasm`)** à des vitesses quasi natives (`Android Chrome/Edge/Firefox` et `iOS Safari 16.4+`).
- **4 règles d'or techniques retenues pour une fiabilité mobile et Cloud sans faille :**
  1. **VFS `opfs-sahpool` dans un `Web Worker` dédié — SANS `SharedArrayBuffer` ni en-têtes HTTP `COOP / COEP`** : l'utilisation du pool `opfs-sahpool` offre toute la vitesse synchrone de l'`OPFS` **sans imposer l'isolation cross-origin (`COOP/COEP`)**, ce qui garantit que les fenêtres d'authentification OAuth2 **Google Drive** et **OneDrive** continuent de fonctionner à 100 %.
  2. **Coordination multi-onglets par `Web Locks` + `BroadcastChannel`** : `createSyncAccessHandle()` prenant un verrou exclusif sur les fichiers `OPFS`, un onglet « leader » unique pilote le Worker SQLite et sert de façon transparente d'éventuels onglets secondaires ouverts sur le même navigateur.
  3. **Verrouillage proactif du quota mobile via `navigator.storage.persist()`** dès l'installation/ouverture de la PWA afin d'empêcher toute purge automatique par l'OS lorsque le téléphone manque d'espace.
  4. **Séparation propre dans l'`OPFS`** : les tables relationnelles et l'index plein texte `FTS5` vivent dans le fichier SQLite, tandis que les photos, tickets de caisse et miniatures résident à côté en fichiers binaires bruts dédupliqués (`OPFS/medias/<sha256>`).

#### 5.10.2 Volumétrie pluriannuelle des archives conservées à vie & Capacité maximale réelle sur Smartphone
Lorsque l'on ne supprime jamais ses éléments terminés ni ses écritures passées afin de pouvoir justifier à tout moment de ce qui a été fait ou payé des années plus tôt, la base grossit naturellement (`~80 000 à 150 000` enregistrements sur 10 ans en usage intensif multi-agendas, soit `~80 à 150 Mo` index inclus) :

| Échelle de volume conservé sur Smartphone | Taille disque `SQLite + Index` dans l'`OPFS` | Mémoire vive (RAM) consommée | Temps d'une recherche / filtre SQL indexé |
| :--- | :--- | :--- | :--- |
| **`30 000` éléments** *(2–3 ans actifs)* | `~20 à 30 Mo` | **`~15 Mo`** | **`< 2 ms`** *(instantané)* |
| **`150 000` éléments** *(10 ans complets tout gardé)* | `~100 à 150 Mo` | **`~18 Mo`** | **`2 à 5 ms`** *(imperceptible)* |
| **`1 000 000` d'éléments** *(1 million de fiches !)* | `~700 Mo à 1 Go` | **`~20 à 25 Mo`** | **`5 à 15 ms`** *(fluide)* |
| **Plafond réel du navigateur mobile (`OPFS`)** | **Jusqu'à `60 %` de l'espace libre** sur Android (`~5 Go à 35+ Go` sur un téléphone standard) et plusieurs Go persistants sur iOS 17+ | Stable (`~25 Mo`) | Stable grâce aux index SQL B-Tree |

- **Conclusion sur le volume :** vous pouvez conserver **100 % de vos éléments terminés et écritures d'archives à vie** sans jamais ralentir votre téléphone (la seule vraie limite physique sera l'espace disque pris par vos **photos/PDF joints**, eux-mêmes optimisés par compression intelligente et miniatures `~10 Ko`).

#### 5.10.3 Un seul moteur `DeltaSync` (`sync_outbox`) pour deux transports au choix — 100 % des données sécurisées en ligne même sans serveur PHP/MySQL

L'architecture sépare proprement **la base de travail locale** et **le canal de synchronisation en ligne** :
- **Sur chaque appareil autorisé (Smartphone, Tablette, PC)** : réside une réplique relationnelle locale complète **`SQLite-Wasm + OPFS`** (contenant uniquement les agendas auxquels cet appareil/utilisateur a accès).
- **À chaque création ou modification locale** : la transaction SQLite met à jour la table métier **et** ajoute une ligne dans la table locale `sync_outbox` (`op_id`, `agenda_uid`, `table_name`, `row_uid`, `hlc_timestamp`, `device_id`, `patch_json`).
- **En ligne**, un **moteur `DeltaSync` unique** pousse et tire ces deltas via **l'un des deux connecteurs suivants au choix** :

| Caractéristique | **Transport A (Par défaut, 100 % sans serveur)** : **Drives Virtuels / Dossiers partagés / Android SAF** *(Google Drive, OneDrive, NAS, Dossier local)* | **Transport B (Optionnel)** : **Serveur Web `PHP 8+ / MySQL`** (`api_sync.php`) |
| :--- | :--- | :--- |
| **Prérequis utilisateur** | **Aucun serveur requis** (simple dossier Drive, OneDrive ou local) | Hébergement PHP + base MySQL/MariaDB personnelle ou pro |
| **Où résident 100 % des données consolidées en ligne ?** | Dans `agendas/agenda_<uid>/snapshots/` (**`base_active.pack` + archives immuables `archive_YYYY.pack`**) + `medias/<sha256>` *(si tous vos appareils sont perdus ou cassés, un téléphone neuf reconstruit 100 % de sa base SQLite depuis le Drive en quelques secondes !)* | Dans les **tables relationnelles `MySQL`** consolidées du serveur (miroir exact du schéma `SQLite` local) + stockage médias serveur |
| **Comment transitent les mises à jour courantes ?** | **Un fichier `append-only` par appareil** dans `agendas/agenda_<uid>/deltas/dev_<id_appareil>.jsonl` : chaque appareil **n'écrit que dans son propre fichier** et lit ceux des autres en lecture seule | Requêtes HTTPS légères `pushDelta` / `pullDelta` échangeant exactement les mêmes lots JSON de deltas ligne par ligne |
| **Conflits multi-appareils / multi-amis & Blocage Android SAF** | **Éliminés par construction** : jamais de gros binaire `.sqlite` partagé sur le Drive, zéro écriture concurrente sur un même fichier, et **disparition structurelle du verrouillage Android SAF (`isAndroidSafWriteBlockedError`)** sur les fichiers créés par un autre appareil | **Éliminés par transactions ACID MySQL** et fusion déterministe colonne par colonne (`HLC / Last-Write-Wins`) |
| **Partage sélectif & Confidentialité** | Partage dossier par dossier (`agenda_<uid>` *Vacances entre amis* partagé sans jamais exposer *Livre des comptes*), compatible chiffrement **`AES-GCM` par code PIN** | Droits d'accès par jeton / agenda côté `api_sync.php` |

- **Filet de sécurité universel et pérennité à 20 ans :** quel que soit le mode choisi, le bouton **Sauvegarde `.zip`** génère une archive ouverte standard contenant le fichier `.sqlite` natif (ouvrable dans n'importe quel lecteur SQLite universel), l'export `.json` frugal / `.xlsx` multi-onglets et le dossier `medias/`.

---

### 5.11 Affinement de l'Interface Utilisateur : Nouveau Thème « Léger », Aération visuelle, Inspirations éprouvées et Refonte des Impressions & Exportations

#### 5.11.1 Création du 3e thème officiel : le Thème « Léger » (`data-theme="leger"`)
Troisième thème équilibré à mi-chemin entre *Sombre* et *Clair* (**Pierre douce & Ardoise claire — ni trop sombre, ni trop clair**) : fond général gris-perle doux (`#dfe5ee`), surfaces reposantes sans blanc éblouissant (`#edf1f7`), en-têtes nuancés (`#d3dbe7`), bordures fines adoucies (`#b9c4d4`) et texte anthracite haute lisibilité (`#1e293b`).

#### 5.11.2 « Aérer » et simplifier les écrans en s'inspirant des meilleures applications existantes
- **En-tête épuré sur 1 à 2 lignes respirantes par défaut**, filtres et outils secondaires logés dans un tiroir latéral/repliable propre pour maximiser la surface utile sur smartphone et petit écran.
- **Formulaires à divulgation progressive** : affichage en premier plan des seuls 3 à 5 champs essentiels à l'archétype actif.
- **Inspirations assumées** : *Google / Apple / Proton Calendar* (grilles horaires), *Things 3 / Todoist / Notion* (listes et tables sobres), *Calibre / CLZ Books* (collections), *HomeBank / Actual Budget / Finary* (comptes et patrimoine), *Tricount / Splitwise* (saisie rapide entre amis).

#### 5.11.3 Repenser tous les rapports d'impression A4 et toutes les exportations de fichiers
- **Moteur d'impression A4 éditorial unifié (`ReportTemplateEngine`)** : rapports A4 aérés, économes en encre, paginés `Page X / Y`, sans fiches coupées en deux, déclinés pour chaque archétype.
- **Gamme d'exportations cohérente et universelle** : `.zip` / `.json` (fidélité 100 %), `.xlsx` multi-onglets typé avec formules de totaux, `.csv` UTF-8, `.ics` iCalendar et `.pdf` vectoriel A4.

---

## 6 Planification Générale du Projet (Socle sain & Feuille de route des Jalons et Lots — sans dates ni délais)

> *Note : L'exécution de cette planification obéit intégralement aux règles et au Pipeline définis dans `/regles-evolutions/REGLES_EVOLUTIONS.md`.*
> *Calibrage Plan Gratuit & Modèle Léger :* chaque lot annoté **[Critique — Mode `Plan`/`Max` + micro-étapes `1/N`]`** exige des contrats TypeScript et exemples chiffrés verrouillés en Phases 3–4 puis un découpage strict en étapes de `1–2 fichiers` (`<= 400` lignes). Les lots **[Standard — Mode `Défaut`]`** s'exécutent directement par étapes de `1–3 fichiers` une fois leur prompt verrouillé.

### 6.1 Plan d'assainissement de la Phase 1 (« Socle sain ») : Jalons `S.1` à `S.3` et leurs Lots

*(Ressources externes nouvelles à prévoir en Phase 7 : aucune — environnement local Node/Tests uniquement.)*

#### 6.1.1 Jalon S.1 — Audit exhaustif & Éradication des bogues de logique métier (`src/domain/`)
- **Lot S.1.1 `[Standard — Mode Défaut]` :** Audit diagnostique complet en lecture seule (ciblé par couches et plages de lignes) et cartographie précise des bogues logiques/métiers, courses critiques et zones de code mort.
- **Lot S.1.2 `[Standard — Mode Défaut]` :** Correction des bogues et cas limites sur les dates, fuseaux horaires, jours ouvrés et récurrences complexes (fins de mois, occurrences déplacées ou supprimées) + tests `test:domain`.
- **Lot S.1.3 `[Standard — Mode Défaut]` :** Correction des bogues et cas limites sur l'arborescence élément/sous-élément (`parentId`, compteurs feuilles, réordonnancement `intra_day_order_map`), les filtres combinés et le tri multicritères + tests `test:domain`.

#### 6.1.2 Jalon S.2 — Éradication des bogues de stockage, de synchronisation et d'interface (`src/storage/` & `src/ui/`)
- **Lot S.2.1 `[Critique — Mode Plan/Max · subdivisé en 2–3 micro-étapes]` :** Élimination des courses critiques entre saisie rapide, brouillons, écriture différée, journal `.ops.json` et synchronisation Cloud / Android SAF + tests `test:storage`.
- **Lot S.2.2 `[Standard — Mode Défaut]` :** Correction des anomalies d'interface et d'interaction (compteurs d'en-tête, pile de fermeture des modales, édition en lot, transfert inter-agendas, tactile et clavier virtuel mobile) + tests `test:ui`.

#### 6.1.3 Jalon S.3 — Élagage des options grisées, purge du code mort, allègement DOM/SVG & retrait propre du générateur `.html` autonome
- **Lot S.3.1 `[Standard — Mode Défaut]` :** Application de votre arbitrage sur les **9 options actuellement grisées** : suppression propre des options et fichiers écartés, masquage propre en coulisses des briques techniques conservées.
- **Lot S.3.2 `[Standard — Mode Défaut · par couche]` :** Purge du code mort/dupliqué dans les contrôleurs volumineux et factorisation des icônes vectorielles en registre `<symbol>` unique (`<use href="#...">`) pour alléger immédiatement `index.html` et la RAM mobile.
- **Lot S.3.3 *(✅ Déjà exécuté par anticipation en `v1.8.0.6`)* :** Retrait complet et propre de la chaîne de génération et de téléchargement du fichier `.html` monolithique autonome (`standaloneCodeFormatter.ts`, `buildCleanStandaloneHtmlSnapshot`, `downloadAppHtml`, assemblage single-file dans `vite.config.ts` et boutons/mentions associés dans les menus et modales), consolidation du cache hors-ligne multi-assets de la PWA (`sw.js`) et mise à jour coordonnée de `/REGLES_PROJET.md`, `/ARCHITECTURE_MAP.md`, du Mode d'emploi PDF et des tests de build.

---

### 6.2 Travaux documentaires des Phases 2, 3 et 4 (Cadrage, Spécifications fonctionnelles & Spécifications techniques)

1. **Contenu à consolider en Phase 2 (Cadrage — `Mode Plan`) :** arbitrages finaux de la Section 7.1 et périmètre définitif des 7 archétypes.
2. **Contenu à consolider en Phase 3 (Spécifications fonctionnelles — le « Quoi » — `Mode Plan`) :**
   - Règles exactes du *Livre des comptes* (4 facettes analytiques, Registre du Patrimoine en 4 poches, quotes-parts `%`, CAPEX/OPEX, rendement d'un bien, double prévisionnel *Recettes/Dépenses* vs *Gains/Pertes*, scénarios *« Et si ? »*) **avec cas numériques chiffrés de référence** ;
   - Règles exactes des *Comptes vacances entre amis* (séquence à 4 niveaux, apports en nature/services, parts fixes, solidarité *« invité »* vs dettes post-événement avec/sans intérêts et multi-prêteurs) **avec scénarios chiffrés vérifiés** ;
   - Règles exactes des 4 régimes temporels, des prêts d'objets, du scan ISBN/EAN, des fusions virtuelles, de la charte ergonomique aérée (Thème *« Léger »*), des rapports d'impression A4 et des exports.
3. **Contenu à consolider en Phase 4 (Spécifications techniques — le « Comment » — `Mode Plan/Max`) :**
   - Contrats de types TypeScript précis, schéma relationnel unifié (`SQLite-Wasm + OPFS` local via `opfs-sahpool` sans `COOP/COEP` compatible **GitHub Pages** + `Web Locks`, et miroir `MySQL` sur serveur PHP externe avec **CORS** autorisant GitHub Pages), index B-Tree / `FTS5`, liste complète des lignes `systemLocked` (Option B), format exact des `Snapshots` (`base_active.pack`, `archive_YYYY.pack`) et des `Deltas` par appareil (`deltas/dev_<id>.jsonl`) sur Drive virtuel ainsi que du contrat `api_sync.php` ;
   - Découpage modulaire exact *Application Mère + Modules Satellites* (`import()` dynamique et `sw.js` en **chemins relatifs `./`** compatibles sous-dossier GitHub Pages, sous-modules `< 400–600` lignes), budget CPU/RAM/Batterie mobile, et architecture d'encapsulation Android `.apk` hors-ligne (`Capacitor`, manifeste `android:hasFragileUserData="true"`, clé `keystore.jks` exclue de Git et injectée via *GitHub Encrypted Secrets* dans `.github/workflows/build-android-apk.yml` avec `--legacy-peer-deps`, et script PC `npm run build:apk`).

---

### 6.3 Feuille de route prévisionnelle de la Phase 5 : Grands Jalons d'évolution `E.1` à `E.6` et leurs Lots

#### 6.3.1 Jalon E.1 — Socle Relationnel `SQLite-Wasm + OPFS`, Sanctuarisation Option B & Architecture Légère « Application Mère + Satellites »
- *Ressources à préparer (Phase 7) :* Aucune ressource externe nouvelle (paquet Wasm local servi hors-ligne par la PWA sous `base: './'`).
- **Lot E.1.1 `[Standard — Mode Défaut]` :** Identités permanentes (`uid` / `EntityRef`), sérialisation JSON frugale sans clés vides (*Sparse JSON*) et implémentation de `SystemRowLock` selon l'**Option B** (présence, `id`, `systemCode`, `nom`, non-suppression et non-copie verrouillés ; `couleur` et `ordre` personnalisables dans `#modal-settings`).
- **Lot E.1.2 `[Standard — Mode Défaut]` :** Moteur relationnel déclaratif sans orphelins (`RelationalSchemaRegistry`) et registre unifié de descripteurs de champs (`FieldDescriptorRegistry`), avec définition du schéma SQL socle.
- **Lot E.1.3 `[Critique — Mode Plan/Max · 2 micro-étapes]` :** Moteur mathématique exact en centimes (`ExactMoneyAndRatioEngine`), répartition au *Plus Fort Reste*, formules d'intérêts simples/composés, échéanciers d'amortissement et agrégateurs génériques (`computeTreeRollup` & `computeMultiAxisRollup` sans double comptage), validés sur jeux d'essais chiffrés.
- **Lot E.1.4 `[Critique — Mode Plan/Max · subdivisé en 4 micro-étapes obligatoires]` :**
  - *Étape 1/4 :* `Web Worker SQLite-Wasm + OPFS` (`opfs-sahpool` sans `COOP/COEP` compatible GitHub Pages & OAuth2, `Web Locks`, `navigator.storage.persist()`) et table `sync_outbox`.
  - *Étape 2/4 :* Migration automatique sans perte des anciens agendas JSON/`IndexedDB` + stockage binaire des médias/miniatures dans l'`OPFS`.
  - *Étape 3/4 :* Découpage en **Noyau Mère ultra-léger + Satellites chargés à la demande (`import()`)** en chemins relatifs `./` (compatibles sous-dossier GitHub Pages & `sw.js`) et catalogues partagés (`SharedCatalogs`).
  - *Étape 4/4 :* Virtualisation DOM générique et **Mode Éco batterie** (`powerGovernor.ts`).

#### 6.3.2 Jalon E.2 — Refonte Ergonomique Aérée, Nouveau Thème « Léger » & Modernisation des Impressions A4 et Exportations
- *Ressources à préparer (Phase 7) :* Jeux d'agendas représentatifs (petits et très volumineux `100 000+` éléments) et profils d'écrans cibles (smartphone étroit, tablette, PC).
- **Lot E.2.1 `[✅ Accompli par anticipation en v1.8.0.8 — 6/6 étapes]` :** Création et intégration complète du 3e thème officiel **« Léger » (`data-theme="leger"`)** — palette pierre douce & ardoise claire (`#dfe5ee` / `#edf1f7`), ni trop sombre ni trop claire, anti-fatigue oculaire.
- **Lot E.2.2 `[Standard — Mode Défaut · 2 étapes]` :** Aération et simplification des écrans existants : barre d'en-tête épurée sur 1–2 lignes respirantes par défaut, tiroir repliable pour filtres/outils secondaires, et formulaires/modales à divulgation progressive.
- **Lot E.2.3 `[Standard — Mode Défaut · 2 étapes]` :** Nouveau moteur éditorial de **rapports d'impression A4 / PDF (`ReportTemplateEngine`)** et harmonisation de l'assistant d'exportations ouvertes universelles (`.zip` incluant `.sqlite` + `.json` + `medias/`, `.xlsx` multi-onglets typé, `.csv` UTF-8, `.pdf` vectoriel).

#### 6.3.3 Jalon E.3 — Socle Temporel Universel, Tables Personnalisées, Table des Ressources & Synchronisation `DeltaSync` Bi-Transport (Drives Virtuels & `PHP / MySQL` optionnel)
- *Ressources à préparer (Phase 7) :* Dossier de test Drive virtuel / local pour le Transport A (aucun serveur requis) ; et, **uniquement pour la validation du connecteur optionnel Transport B du Lot E.3.4**, **serveur cible PHP 8+ & MySQL/MariaDB opérationnel, accessible et documenté** (base de test dédiée, droits SQL, jeton d'authentification et URL d'accès).
- **Lot E.3.1 `[Standard — Mode Défaut]` :** Extension aux **4 régimes temporels** (sans date, journée entière, créneau `HH:mm` y compris minuit, période multi-jours `date_prevue..date_fin`, épinglage), adaptation des récurrences et détection préventive des chevauchements horaires inter-agendas (`BusySlotsIndex`).
- **Lot E.3.2 `[Standard — Mode Défaut]` :** Création et administration aérées des **champs personnalisés**, des **tables de critères personnalisées** et des **tables de données personnalisées** (locales ou partagées dans `SQLite`/`MySQL`), reliés automatiquement aux filtres, à la coloration, au tri et à l'export `.xlsx`.
- **Lot E.3.3 `[Standard — Mode Défaut]` :** Déploiement du catalogue standard partageable **« Table des Ressources » (`ResourceCatalog`)**, allocations `resource_allocations` sur les éléments et détection de double réservation temporelle.
- **Lot E.3.4 `[Critique — Mode Plan/Max · subdivisé en 3 micro-étapes obligatoires]` :**
  - *Étape 1/3 :* Moteur générique `DeltaSync` sur `sync_outbox` + résolution déterministe HLC.
  - *Étape 2/3 :* **Transport A sans serveur** sur Drives virtuels / Dossiers partagés / Android SAF (`Snapshots` + `deltas/dev_<device>.jsonl` sans conflit ni blocage SAF + chiffrement `AES-GCM` optionnel).
  - *Étape 3/3 :* **Transport B optionnel** `api_sync.php` (hébergement PHP externe avec **CORS** autorisant GitHub Pages) + base relationnelle `MySQL` miroir.

#### 6.3.4 Jalon E.4 — Archétypes Documentaires, Prêts d'Objets, Scan Caméra ISBN / EAN Hors-Ligne & Fusions Virtuelles Multi-Agendas
- *Ressources à préparer (Phase 7) :* Appareil doté d'une caméra (smartphone / webcam) et échantillon réel de codes-barres `ISBN-13 / EAN-13`.
- **Lot E.4.1 `[Standard — Mode Défaut]` :** Profils de capacités par agenda (`AgendaCapabilities` épurant automatiquement l'UI selon l'agenda) et assistant du **Catalogue de démarrage rapide**.
- **Lot E.4.2 `[Standard — Mode Défaut · 2 étapes]` :** Satellite `loan_state` (**Prêts & Emprunts d'objets/ressources** reliés à l'Annuaire avec projection calendaire des retours) et **Scanner caméra ISBN / EAN 100 % hors-ligne** (`BarcodeDetector` + décodeur Canvas `EAN-13`) avec détection immédiate des doublons.
- **Lot E.4.3 `[Standard — Mode Défaut]` :** **Fusions virtuelles multi-agendas** (requêtes SQL multi-agendas instantanées, fusions favorites, coloration *« Par agenda »*), **maillage bidirectionnel `linked_items`** et **Promoteur inter-types** (*Idée ➔ Projet / Rendez-vous / Scénario ou Dépense*).

#### 6.3.5 Jalon E.5 — Satellites des Nouvelles Vues Temporelles, Visuelles & Documentaires
- *Ressources à préparer (Phase 7) :* Jeux d'essai volumineux pour contrôle de fluidité 60 fps sur mobile.
- **Lot E.5.1 `[Standard — Mode Défaut · 2 étapes]` :** Satellites **Vue Grille Horaire (Journée & Semaine `00h–24h`)** et **Vue Frise Chronologique (Timeline / Occupation des Ressources)**, avec leurs gabarits d'impression A4 dédiés.
- **Lot E.5.2 `[Standard — Mode Défaut · 2 à 4 étapes]` :** Satellites **Vue Galerie / Rayonnage** (miniatures binaires `OPFS`), **Vue Tableau d'Inventaire Multi-Colonnes** (avec totaux/sous-totaux SQL temps réel), **Vue Mur de Notes** et **Vue Kanban universel**, avec leurs rapports A4 et exports `.xlsx` dédiés.

#### 6.3.6 Jalon E.6 — Satellites Financiers (*Livre des Comptes, Patrimoine, Prévisions*), Collaboratifs (*Comptes entre Amis*), Alarmes Unifiées, Encapsulation `.apk` Hors-Ligne & Finalisation
- *Ressources à préparer (Phase 7) :* Cas tests chiffrés de référence (tableaux d'amortissement vérifiés, cas complet du Voilier, scénario complet de vacances multi-devises avec apports en nature et dettes post-séjour, fichiers CSV bancaires types) ; et, pour le **Lot E.6.6** *(qui pourra aussi être anticipé dès la fin du Jalon E.1 si souhaité)*, **dépôt GitHub configuré avec les 4 secrets du `keystore.jks` de signature** ainsi que **JDK 21 + Android Command-Line Tools installés sur votre PC**.
- **Lot E.6.1 `[Critique — Mode Plan/Max · 2 micro-étapes]` :** Satellite socle **« Livre des comptes »** : Table des Comptes (*banques, liquide, épargne, prêts, emprunts*), soldes (*Pointé, Courant, Projeté*), virements internes équilibrés, opérations ventilées, justificatifs photo optimisés dans l'`OPFS`, contrats de prêts/emprunts avec échéancier capital/intérêts et **packs d'archives froides par millésime (`archive_YYYY.pack`)**.
- **Lot E.6.2 `[Critique — Mode Plan/Max · 2 micro-étapes]` :** **Comptabilité analytique à 4 facettes** (cas du Voilier + rendement net par bien sans double comptage) et **Registre du Patrimoine** (quotes-parts `%`, CAPEX/OPEX, valorisation/décote, TCO par bien, Patrimoine Brut & Net).
- **Lot E.6.3 `[Critique — Mode Plan/Max]` :** **Double moteur prévisionnel** (*Recettes/Dépenses* de trésorerie et *Gains/Pertes* de patrimoine net) et gestionnaire de **Scénarios simulés « Et si ? »**.
- **Lot E.6.4 `[Critique — Mode Plan/Max · subdivisé en 2 micro-étapes]` :**
  - *Étape 1/2 :* Moteur pur d'équité (`domain`) : tickets multi-payeurs/multi-devises, durées/quantités inégales, apports matériels/services, parts fixes, solidarité vs dettes avec/sans intérêts et algorithme `Min-Cash-Flow` testé sur cas chiffrés.
  - *Étape 2/2 :* Satellite UI collaboratif **« Comptes vacances entre amis »** + passerelle vers le *Livre des comptes*.
- **Lot E.6.5 `[Standard — Mode Défaut · 2 étapes]` :** Vues financières/collaboratives aérées + rapports PDF/Excel officiels, **Moteur unifié de Rappels & Alarmes hors-ligne**, interopérabilité `.ics` / CSV bancaire, mise à jour complète du **Mode d'emploi PDF** et recette globale de la **PWA installable hors-ligne (`sw.js` + `SQLite-Wasm/OPFS` + sauvegarde universelle `.zip`)**.
- **Lot E.6.6 `[Standard — Mode Défaut · activable plus tôt dès E.1 si souhaité]` :** **Encapsulation Android `.apk` 100 % réinstallable hors-ligne (`Capacitor` + `android:hasFragileUserData="true"` + alarmes locales natives Android)**, workflow gratuit **GitHub Actions** (`.github/workflows/build-android-apk.yml` avec `--legacy-peer-deps`, secrets chiffrés `keystore.jks` et publication dans GitHub Releases sans déposer l'`.apk` dans le dépôt Git) et outillage clé en main sur votre PC (**commande unique `npm run build:apk`** via `scripts/buildAndroidApk.ts`, sortie exclue via `.gitignore` dans `dist_apk/`).

---

## 7 Grille d'arbitrage

### 7.1 Questions du développeur
*(Questions posées par le développeur, chacune suivie de la réponse détaillée et des propositions de l'IA. Conformément à `/regles-evolutions/REGLES_EVOLUTIONS.md §3.2`, toute nouvelle question est ajoutée de façon incrémentale à la suite — 7.1.8, 7.1.9… — sans modifier ni répéter les points 7.1.1 à 7.1.7 déjà actés)*

#### 7.1.1 Repérage et correction préalable des bogues existants
> *« Des bogues (logiques code et métiers) persistent certainement, il faudra les repérer etr les régler avant toutes choses. »*

- **Ma réponse :**
  **100 % d'accord, et cela constitue la Phase 1 (« Socle sain ») de la planification (détaillée en sections 5.8.1 et 6.1).**
  Nous procèderons d'abord à un **audit méthodique en 3 jalons d'assainissement** (*Jalon S.1 : Domaine métier pur `src/domain/`*, *Jalon S.2 : Stockage, SAF/Cloud & Interface `src/storage/` + `src/ui/`*, *Jalon S.3 : Élagage des options grisées & factorisation DOM/SVG*), en commençant par un lot diagnostique en lecture seule et en posant un **test automatisé de non-régression sur chaque bogue corrigé** avant d'entamer les évolutions.

---

#### 7.1.2 Poids sur smartphones / petits ordinateurs, découpage en « Application Mère + Modules Satellites » et autres solutions d'allègement
> *« L'application ne risque t elle pas de devenir trop lourde pour smartphone Et petits ordinateurs ? Si c'est le cas, est-il possible de diviser la future application évoluée en plusieurs plus petites aplication, travaillant sur les meme données et étant appelées par un application mêre centralisant tout le système ?. Quels sont les autres solution pour alléger en fonction du peu de puissance et de mémoire et de batterie des petits appareils ? »*

- **Ma réponse :**
  1. **Le risque existe-t-il ?** **Oui**, si l'on gardait une grosse application monolithique chargeant tout son code, ses 14 vues et toutes ses archives simultanément dans la RAM d'un petit smartphone.
  2. **Peut-on diviser le système autour d'une « Application Mère » appelant de plus petites applications travaillant sur les mêmes données ?** **OUI, absolument !** Grâce à l'abandon validé du fichier `.html` unique au profit de la **PWA installable hors-ligne (`sw.js`)** (section 5.9.2), une **Application Mère centrale ultra-légère** (`< 20 %` du code chargé au démarrage) appelle à la volée des **Modules Satellites indépendants** (*Satellite Rendez-vous*, *Satellite Collections*, *Satellite Livre des comptes*, *Satellite Vacances entre amis*, *Satellite Impressions/PDF*) mis en cache hors-ligne par le Service Worker mais **chargés en mémoire vive uniquement quand vous ouvrez un agenda de ce type**, tout en interrogeant la même base locale **`SQLite-Wasm + OPFS`** (y compris pour les fusions virtuelles).
  3. **Les 7 autres solutions d'allègement CPU, RAM et Batterie (section 5.9.3) :** stockage sur mémoire flash `SQLite-Wasm + OPFS` ne consommant que `~15 à 25 Mo` de RAM quel que soit le volume d'archives, packs d'archives froides (`archive_YYYY.pack`) par millésime, montage DOM d'une seule vue virtualisée à la fois, miniatures photos binaires dans l'`OPFS` (`~10 Ko`), registre unique de symboles SVG (`<symbol>`), **Mode « Éco / Petit Appareil » automatique** (`powerGovernor.ts`) et exécution SQL/calculs hors fil principal dans un `Web Worker` dédié.

---

#### 7.1.3 Faut-il passer en PHP / MySQL, rester en pur JavaScript / JSON, ou adopter un Mix relationnel unifié ?
> *« Faut il envisager un développement web PHP my SQL plutôt que javascript JSON, Pour fluidifier le travail Face à Une structure plus complexe et un plus gros Volume de données, ou faut il plutôt Rester En pur javascript json, Ou faut il plutôt envisager un mix des 2 Afin d'avoir à la fois Rapidité fluidité Du système Standard PFP My SQL en ligne en gardant Sécurité Et poursuite du travail (persistance et continuité ininterrompue) Avec le système Javascript JSON En cas de coupure de réseau ? »*

- **Ma réponse (consolidée avec votre arbitrage validé en 7.1.6) :**
  **La solution idéale — désormais retenue et validée (section 5.10) — va encore plus loin que le simple mix JS/JSON + MySQL : c'est l'unification relationnelle complète « `SQLite-Wasm + OPFS` en local + Moteur `DeltaSync` bi-transport » :**
  - **En local et hors-ligne :** chaque appareil exécute un véritable moteur **SQLite en WebAssembly sur l'`OPFS`** (`0 ms` de latence réseau, **continuité totale sans aucune interruption hors réseau**, schéma SQL quasi identique à `MySQL`).
  - **En ligne :** un **unique moteur de deltas (`sync_outbox`)** fonctionne aussi bien **sans aucun serveur** via un **Drive virtuel / SAF** (`Snapshots + Deltas par appareil`) qu'avec un **serveur optionnel `PHP / MySQL`** (`api_sync.php`), tout en préservant à tout instant des sauvegardes ouvertes `.zip` (`.sqlite` + `.json` + `.xlsx` + `medias/`).

---

#### 7.1.4 Simplifier et aérer l'UI, créer le thème « Léger », s'inspirer de l'existant et repenser impressions & exports
> *« Affinner et simplifier l'interface utilisateur. Introduire un nouveau thème dit "léger", c'est à dire ni trop sombre ni trop clair. Redéfinir les écrans en s'inspirant éventuellement D'autres applications existantes (Pour ne pas réinventer la roue comme on dit). "Aérer" la présentation visuelle des écrans. Repenser tous les affichages, mais aussi tous les rapports d'impressions et toutes les exportations de fichiers. »*

- **Ma réponse :**
  Intégré intégralement en **section 5.11** et dans le **Jalon E.2 (section 6.3.2)** dédié :
  1. **Nouveau Thème « Léger » (`data-theme="leger"`) `[✅ Accompli en v1.8.0.8 — 6/6 étapes]`** : palette tempérée pierre douce / ardoise claire (`#dfe5ee` / `#edf1f7`, zéro blanc pur éblouissant, texte anthracite `#1e293b`).
  2. **Aération visuelle et divulgation progressive** : en-tête ramené à 1–2 barres respirantes par défaut, tiroir repliable propre pour les filtres/outils secondaires, et formulaires n'exposant en premier plan que les 3 à 5 champs utiles au type d'agenda ouvert.
  3. **Inspiration des meilleures références existantes** : *Google/Apple Calendar*, *Things 3 / Todoist / Notion*, *Calibre*, *HomeBank / Actual Budget / Finary*, *Tricount / Splitwise*.
  4. **Refonte des impressions A4 et des exportations** : gabarits éditoriaux A4 aérés, paginés et économes en encre (`ReportTemplateEngine`) + gamme cohérente d'exports (`.zip`, `.json`, `.xlsx` multi-onglets typé, `.csv`, `.ics`, `.pdf` vectoriel).

---

#### 7.1.5 Rester léger, simple et efficace (UI, code, données), purger l'inutile et trancher le sort des parties grisées dans les menus
> *« A la fois pour l'interface utilisateur et pour la structure du code et pour la structure des données : Restez léger simple et efficace. Simplifier Le code de l'application. Éliminer toutes les parties inutiles ou jamais utilisées. Eliminer éventuellement (ou pas si elle doivent servir) les parties qui ont été grisées grisées dans les menus pour développement ultérieur. »*

- **Ma réponse :**
  L'inventaire complet des **9 parties actuellement grisées** dans le code figure en **section 5.8.3** :
  - **Proposition soumise à votre validation :** supprimer définitivement du code et du HTML *Local Universel*, *Pomodoro*, *Multi-utilisateurs interne*, *Dépendances réflexives WBS*, *Verrouillage manuel*, *Statistiques & Vélocité* (ainsi que *Google Sheets* et *WebDAV* si vous n'en avez pas besoin), et conserver uniquement en coulisses (masqués tant que non finalisés) le socle **Serveur PHP** (pour le futur connecteur optionnel `PHP/MySQL`) et le **verrouillage PIN du coffre-fort** (pour protéger le *Livre des comptes* et le *Patrimoine*).

---

#### 7.1.6 Arbitrages validés : Abandon du `.html` autonome, adoption de `SQLite-Wasm + OPFS`, capacité d'archives à vie sur Smartphone et synchronisation sans serveur sur Drives virtuels
> *« 1- on pourrait totalement laissé tomber la règle du fichier .html 100% autonome et ne plus le produire du tout, puisque en mode PWA installé, l'application reste fonctionnelle hors réseau. 2- [...] il y à beaucoup de données d'archives qui restent dans la base de données, juste pour référence [...] php/my sql en ligne est une option non obligatoire, car tout le monde ne dispose pas d'un accès serveur. que devient notre nouvelle solution dans ce cas (données devant rester accessible via drive virtuels par d'autres appareils et/ou utilisateurs) ? [...] Quel est le volume Maximum que l'on pourrait obtenir de données sur Smartphone ? »*

- **Synthèse des décisions actées et validées (détaillées en section 5.10) :**
  1. **Abandon définitif du fichier `.html` unique autonome (`file://`) *(appliqué dès la `v1.8.0.6`)* :** la PWA installable (`sw.js`) garantissant déjà 100 % d'autonomie hors réseau, toute l'usine complexe de génération et de téléchargement du `.html` unique ainsi que l'obligation associée dans les règles de projet ont été purgées, ce qui allège massivement le code et débloque le découpage natif en satellites ainsi que `SQLite-Wasm + OPFS`.
  2. **Base relationnelle locale `SQLite-Wasm + OPFS` sur chaque appareil :** exécutée dans un `Web Worker` dédié via le VFS **`opfs-sahpool` sans `COOP/COEP`** (préservant OAuth2 Google Drive / OneDrive), coordonnée par `Web Locks` et verrouillée par `navigator.storage.persist()`.
  3. **Volume maximal sur smartphone largement supérieur à toute une vie d'archives :** avec un quota allant jusqu'à `60 %` de l'espace libre sur Android (`~5 Go à 35+ Go`) et plusieurs Go persistants sur iOS 17+, même **`1 000 000` d'éléments conservés à vie** n'occupent que `~700 Mo à 1 Go` sur flash, ne consomment que **`~15 à 25 Mo` de RAM** et répondent en **`< 5 à 15 ms`** grâce aux index SQL. Vous n'aurez donc jamais besoin d'effacer vos éléments terminés.
  4. **100 % des données sécurisées en ligne même sans serveur `PHP/MySQL` :** sur un Drive virtuel (*Google Drive, OneDrive, NAS, Android SAF*), chaque agenda (`agendas/agenda_<uid>/`) combine des **`Snapshots` consolidés** (`base_active.pack` + `archive_YYYY.pack` + `medias/`, permettant de tout reconstruire si tous vos appareils sont perdus) et des **fichiers de `Deltas` séparés par appareil** (`deltas/dev_<id_appareil>.jsonl`, éliminant tout conflit multi-utilisateurs et tout blocage d'écriture Android SAF), tandis qu'un serveur **`PHP / MySQL`** optionnel branche simplement `api_sync.php` sur ce même flux de deltas.

---

#### 7.1.7 Arbitrage validé : Encapsulation `.apk` réinstallable 100 % hors-ligne + Génération automatique gratuite via GitHub Actions + Compilation locale en une commande sur votre PC
> *« Il est très facile de désinstaller 1PWA même par simple accident En glissant et déplaçant L'icône au mauvais endroit Et elle se désinstalle sans rien demander. Autrement dit un utilisateur hors ré Pourrait se retrouver par accident Dans l'impossibilité de consulter ces données. YAT il moyen d'encapsuler L'application dans 1APK Qu'il pourrait réinstaller Même en étant totalement hors ligne? »*
> *« Oui. Ainsi que la génération du fichier APK automatiquement et gratuitement via un petit script GitHub Action à chaque nouvelle version. Et aussi la mise en place sur mon PC des moyens de le faire moi-même en une commande. »*

- **Synthèse des décisions actées et intégrées (détaillées en sections 4.12, 5.9.4 et Lot E.6.6) :**
  1. **Encapsulation `.apk` autonome hors-ligne (`Capacitor`, `~5–10 Mo`) :** embarque `100 %` du build compilé `dist/` dans l'`.apk` (sans dépendre d'aucun réseau à la réinstallation, contrairement à une coquille `TWA`), tout en partageant la même base de code unique que la PWA.
  2. **Triple protection des données contre toute désinstallation accidentelle :** drapeau `android:hasFragileUserData="true"` dans `AndroidManifest.xml` (proposant de conserver les données internes à la désinstallation) + persistance des `Snapshots + Deltas` et des sauvegardes `.zip` dans un dossier visible choisi sur le téléphone (`Documents/Mes-agendas_autonomes`), jamais supprimé par Android et permettant une reconstruction hors-ligne immédiate après réinstallation de l'`.apk`.
  3. **Clé de signature unique (`keystore.jks`) partagée :** garantit qu'un `.apk` généré sur GitHub Actions et un `.apk` généré sur votre PC peuvent se mettre à jour l'un par-dessus l'autre sur le téléphone sans jamais exiger de désinstallation.
  4. **Double chaîne de production clé en main :**
     - **En ligne (automatique & gratuit) :** workflow `.github/workflows/build-android-apk.yml` générant, signant et publiant automatiquement l'`.apk` dans *GitHub Releases* à chaque nouvelle version ;
     - **Sur votre PC (en 1 commande) :** installation légère documentée en Phase 7 (*JDK 21 + Android SDK Command-Line Tools*, sans lourdeur inutile) et commande unique **`npm run build:apk`** (`scripts/buildAndroidApk.ts`) produisant directement `dist_apk/mes-agendas-autonomes-v<APP_VERSION>.apk`.

---

### 7.2 Questions de l'IA
*(Questions d'arbitrage et de cadrage soumises par l'IA au développeur, en attente de sa validation)*

1. **Clarté de la solution aux « 4 facettes analytiques » (Section 5.4.2 — cas du Voilier) :**
   La séparation entre **1. Nature économique** (*Assurance, Taxes, Travaux, Achat d'actif…*), **2. Bien rattaché** (*Voilier*) et **3. Domaines de vie hérités automatiquement du Bien** (*Loisirs + Véhicules*, avec anti-double comptage dans le total général) résout-elle clairement le casse-tête que vous souleviez, ou voyez-vous un autre cas tordu que nous devrions tester contre ce modèle ?

2. **Périmètre exact du Patrimoine et des Placements (Section 5.4.3) :**
   Outre les biens physiques (*immobilier, voiture, voilier, collections*), les comptes bancaires et les prêts/emprunts :
   - souhaitez-vous suivre les placements financiers simplement par **montant global réévalué périodiquement** (ex. solde d'un contrat d'assurance-vie ou d'un livret), **ou** souhaitez-vous aussi pouvoir gérer des **lignes en quantité × valeur unitaire** (ex. nombre d'actions/parts/pièces d'or × cours saisi hors-ligne) ?
   - confirmez-vous l'utilité du champ **« Quote-part de détention (`%`) »** sur un bien ou un compte (ex. maison ou voilier détenu à `50 %` en indivision/couple) pour ne compter que votre part réelle dans votre Patrimoine Net ?

3. **Fonctionnement des Prévisions et du Simulateur « Et si ? » (Section 5.4.4) :**
   La distinction proposée entre **Prévision de Trésorerie (Recettes/Dépenses — liquidités sur les comptes)** et **Prévision de Résultat/Patrimoine (Gains/Pertes — enrichissement ou appauvrissement net incluant décotes et intérêts)** correspond-elle bien à ce que vous aviez en tête ? Souhaitez-vous pouvoir comparer côte à côte plusieurs scénarios *« Et si ? »* sur 1 an, 5 ans ou 10 ans ?

4. **Modalités des intérêts sur les dettes à postériori dans « Comptes vacances entre amis » (Section 5.5) :**
   Lorsqu'un participant bénéficie d'une part plafonnée ou réduite qui génère une **dette remboursable à postériori avec intérêts** envers un ou plusieurs amis du groupe :
   - quels modes de calcul souhaitez-vous proposer : **taux d'intérêt annuel simple** (calculé au prorata du nombre exact de jours jusqu'au remboursement réel), **mensualités constantes**, et/ou **supplément forfaitaire convenu d'avance** ?
   - lorsque plusieurs amis avancent la somme (ex. Marc et Sophie financent l'avance de Léo), la répartition de cette avance entre Marc et Sophie doit-elle pouvoir être choisie librement (ex. `70 % Marc / 30 % Sophie`) ou au prorata de leurs soldes créditeurs ?

5. **Valorisation des apports matériels et de services entre amis (Section 5.5) :**
   Confirmez-vous l'intérêt de laisser le groupe combiner librement les **3 façons de récompenser un apport en nature** (*maison prêtée gratuitement, véhicule personnel mis à disposition, service rendu*) :
   - *soit un crédit forfaitaire en euros* (ex. `400 €` crédités à l'hôte),
   - *soit un barème unitaire* (ex. `X € / nuit` ou `X € / km` pour la voiture),
   - *soit une réduction/exonération de coefficient* sur tout le séjour ou sur certaines catégories de dépenses ?

6. **Suggestion proactive — Gestion de la fiscalité / TVA ou séparation « Usage Perso vs Pro/Locatif » :**
   Dans le cas d'un bien mixte (par exemple une voiture utilisée à la fois à titre personnel et professionnel, ou un logement/voilier parfois loué quelques semaines pour couvrir ses frais !), souhaitez-vous que le *Livre des comptes* permette de calculer le **rendement net d'un bien** (*Recettes générées par ce bien − Charges & Assurances & Taxes de ce bien*) ? *(Grâce à la facette « Bien rattaché » proposée en 5.4.2, nous pouvons l'obtenir presque gratuitement !)*

7. **Validation ou ajustement de l'ordre des Jalons dans la Feuille de route (Section 6.3) :**
   L'enchaînement proposé des jalons d'évolution (**Jalon E.1** Socle & App Mère/Satellites ➔ **Jalon E.2** Ergonomie, Thème « Léger » & Impressions/Exports ➔ **Jalon E.3** Temps, Tables personnalisées, Ressources & Mode hybride PHP/MySQL ➔ **Jalon E.4** Archétypes documentaires, Prêts, Scan & Fusions ➔ **Jalon E.5** Nouvelles vues calendaires/documentaires ➔ **Jalon E.6** Livre des comptes, Patrimoine, Prévisions, Comptes entre amis & Alarmes) vous convient-il dans cet ordre, ou préférez-vous remonter le **Jalon E.6 financier** plus tôt ?

