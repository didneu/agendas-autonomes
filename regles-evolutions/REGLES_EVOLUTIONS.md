# Règles Officielles Générales du Mode d'Évolution (Méthodologie Universelle en 10 Phases)

> **RÔLE DE CE FICHIER (APPELÉ DEPUIS `/REGLES_PROJET.md §5`) :**
> Ce document constitue la **source unique des règles méthodologiques généralistes d'évolution** (applicables à toute application présente ou à venir) ainsi que des **obligations de lecture et de relecture des fichiers du projet**.
> Dès son ouverture (imposée intégralement par `/REGLES_PROJET.md §5`), **applique impérativement le protocole de lecture obligatoire (`§1.1`)** couvrant les **Règles de Conception & Développement propres à l'application ([`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md))**, les **Règles d'Ergonomie/UI ([`REGLES_UI.md`](./REGLES_UI.md))**, la **Stratégie Fondatrice**, la **tête du Fichier Maître** et la **sélection ciblée dynamique via les Tables des matières** avant toute analyse, proposition, génération de prompts ou modification.
> **Plafond strict de volumétrie :** ce document doit demeurer sous le plafond de **300 lignes** (`REGLES_PROJET.md §2.2`).

---

## 1. Principes Cardinaux de Gouvernance, Relectures Obligatoires & Hygiène Documentaire

### 1.1. Protocole de lecture et relecture obligatoire anti-oubli & Audit préalable
Afin d'économiser la fenêtre de contexte sans jamais omettre une règle ni une décision critique lors d'un démarrage, d'un chat vierge, d'une compaction ou d'une interruption :
- **Relecture obligatoire systématique aux moments critiques (démarrage, chat vierge, compaction, interruption) :**
  1. `/REGLES_PROJET.md` et `/REPRISE_TRAVAIL.md` (intégralement) ;
  2. le présent fichier (`/regles-evolutions/REGLES_EVOLUTIONS.md`, intégralement) ;
  3. les **Règles de Conception et de Développement propres à l'application** (**[`/regles-evolutions/REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md)**, intégralement — ou ses sections `[Transversal]` + sections pertinentes si volumineux) ;
  4. la **Stratégie Fondatrice** (**[`/regles-evolutions/Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)**, intégralement) afin de maintenir en mémoire active l'ordonnancement officiel des étapes et contrats de transition ;
  5. la **tête de pilotage du Fichier Maître** (`Table des matières` + `§1 Bloc Exécutif de Reprise Rapide < 90 lignes` de `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`).
- **Sélection dynamique par les Tables des matières & Lecture intégrale en temps réel (`Niveau 2`) :** une table des matières sert de carte d'aiguillage et **ne remplace jamais la lecture du contenu**. À chaque intervention (conception, prompt, code ou documentation), consulter les Tables des matières de [`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md), [`REGLES_UI.md`](./REGLES_UI.md) et des documents d'étude/annexes de `/regles-evolutions/`, puis — sans figer de liste statique de domaines ni de numéros de lignes — localiser en temps réel (`grep` sur les titres `#`) et **lire intégralement (`StartLine`/`EndLine`)** toute section marquée `[Transversal]` applicable au contexte ainsi que toute section dont la `Portée` recoupe un aspect quelconque du besoin en cours.
- **Audit critique préalable universel :** Avant toute analyse, reformulation ou proposition d'évolution, appliquer obligatoirement l'audit critique et le devoir d'alerte universel défini dans **[`/REGLES_PROJET.md §2.1`](../REGLES_PROJET.md)**.

### 1.2. Porte de Validation & Verrouillage obligatoire à chaque Phase
- **Gouvernance et intangibilité :** Conformément à **[`/REGLES_PROJET.md §2.0`](../REGLES_PROJET.md)**, aucune règle de méthodologie, de conception/développement, d'UI ou du projet ne peut être créée, modifiée ou supprimée sans accord explicite préalable du développeur.
- **Aucune transition d'une phase du pipeline à la phase suivante n'est autorisée sans la validation explicite de l'utilisateur et le verrouillage formel (`🔒 VERROUILLÉE`) de la phase achevée.**
- Tant que l'utilisateur n'a pas donné son accord explicite pour clore et verrouiller la phase active, tu restes strictement dans le périmètre de cette phase (zéro anticipation de code, zéro génération prématurée de `Nouveaux_Prompts.md`).
- **Porte après accord sur une proposition :** Tout accord du développeur sur une proposition d'évolution enclenche exclusivement l'enregistrement documentaire dans `/regles-evolutions/` (`§3.2`–`§3.3`), suivi de la question explicite : *« Souhaitez-vous en rester à la documentation / aux prompts, ou lancer l'implémentation du code ? »* (verrou anti-compaction régi par [`/REGLES_PROJET.md §5`](../REGLES_PROJET.md)).
- Une phase verrouillée constitue une référence intangible : toute modification ultérieure d'un élément appartenant à une phase déjà verrouillée requiert une demande ou une autorisation explicite de déverrouillage ciblé par l'utilisateur.

### 1.3. Unicité absolue des règles et des fichiers de suivi (« Source unique de vérité », zéro redondance, zéro copie miroir)
- **Répartition canonique des règles par domaine (zéro duplication) :** En vertu de **[`/REGLES_PROJET.md §2.0`](../REGLES_PROJET.md)**, chaque règle réside une seule fois dans son document dédié :
  1. **`/REGLES_PROJET.md`** : invariants système permanents du dépôt, gouvernance, versionnage et déploiement ;
  2. **`/regles-evolutions/REGLES_EVOLUTIONS.md`** *(présent fichier)* : règles méthodologiques généralistes du Pipeline en 10 Phases, obligations de lecture/relecture et calibrage d'évolution (réutilisables pour toute application) ;
  3. **`/regles-evolutions/REGLES_CONCEPTION_DEV.md`** : règles normatives de conception et de développement propres à l'application en cours ;
  4. **`/regles-evolutions/REGLES_UI.md`** : règles d'ergonomie, de design visuel, de modales, d'interactions tactiles/souris et de thèmes propres à l'application.
- **Critère d'aiguillage vers `REGLES_CONCEPTION_DEV.md` (« Test des 3 OUI ») :** une décision, contrainte ou exigence doit être inscrite dans `REGLES_CONCEPTION_DEV.md` *(et jamais dupliquée ailleurs)* **si et seulement si** elle répond **OUI** aux 3 critères suivants :
  1. **Normative (« Doit / Ne doit jamais ») :** elle impose une règle, une interdiction, un invariant ou un contrat obligatoire à vérifier lors de chaque conception, prompt ou écriture de code *(et non une description de fonctionnalité, un exemple chiffré ou une tâche de planning)* ;
  2. **Transversale :** elle s'applique à l'ensemble de l'application ou à toute une famille récurrente de composants *(toutes les briques, tous les templates, tout accès stockage/sync, tous les tests)* et non à un cas isolé ;
  3. **Spécifique à l'application & hors pure UI :** elle dépend des choix techniques ou métier propres à l'application en cours.
  - *Aiguillage si au moins une réponse est NON :* méthode, Pipeline, relectures, Free Tier, calibrage ou GitHub valables pour toute application ➔ **`REGLES_EVOLUTIONS.md`** ; apparence, thèmes, contrastes, modales, boutons, ergonomie ou interactions tactiles/souris ➔ **`REGLES_UI.md`** ; catalogue fonctionnel, règles métier détaillées et exemples chiffrés (« le Quoi ») ➔ **`ANNEXE_1`** ; schémas détaillés, DDL SQL, diagrammes, interfaces complètes et cartographies (« le Comment » détaillé) ➔ **`ANNEXE_2`** *(ou `Inventaire` pour les listes de paramètres)* ; ordonnancement, paliers, jalons et protocole de transition ponctuel ➔ **`ANNEXE_3`** *(ou `Strategie`)* ; journal daté d'arbitrage et suivi d'avancement ➔ **`Reflexion §4.1` / `§1`** *(et résumés de suivi)*.
  - *Cas frontière mixte :* lorsqu'une règle normative s'appuie sur un schéma, un catalogue ou un exemple détaillé, inscrire **uniquement l'injonction normative concise** dans `REGLES_CONCEPTION_DEV.md` et **le détail technique/fonctionnel** dans l'annexe compétente, reliés par un lien direct (zéro copie miroir), toujours après validation explicite du développeur ([`/REGLES_PROJET.md §2.0`](../REGLES_PROJET.md)).
- **Unicité du dossier d'étude et de suivi :** L'étude d'évolution réside exclusivement dans `/regles-evolutions/` au travers du Fichier Maître Cockpit, de sa Stratégie de transition, de ses annexes spécialisées (fonctionnelle, technique, feuille de route) et de ses résumés de suivi, sans doublon à la racine `/` ni copie miroir dans le répertoire d'artefacts système.
- **Table des matières enrichie obligatoire & Non-plafonnage :** `REGLES_CONCEPTION_DEV.md`, `REGLES_UI.md` ainsi que tous les documents d'étude, d'annexes et de suivi de `/regles-evolutions/` (présents et futurs — à l'exclusion des fichiers de prompts `*-Nouveaux_Prompts.md`, des plannings `*-Planning_Execution_Prompts_FreeTier.md` et de `REGLES_EVOLUTIONS.md`) **ne sont soumis à aucun plafond global de lignes** (seule la tête du Fichier Maître reste synthétique) et comportent **en tout début de fichier** *(sauf `Resume_Suivi_Global_Projet.md`, qui est déjà en lui-même un sommaire global en 10 phases)* une `## Table des matières` maintenue à jour par l'IA lors de toute évolution de contenu :
  - *Format lisible Humain + IA (zéro numéro de ligne figé) :* liste chaque section (`##`) et sous-section (`###`, avec sous-repères concis uniquement si une sous-section regroupe plusieurs sujets indépendants) avec son **titre exact en français clair**, un bref repère **`Portée : ...`** décrivant les sujets/composants couverts, et le marqueur **`[Transversal]`** sur les sections à appliquer systématiquement dans ce contexte. Aucun numéro de ligne n'y est inscrit afin que le développeur puisse éditer librement le corps des fichiers *(le développeur ne modifie jamais ni les titres existants ni la Table des matières, et signale à l'IA tout ajout thématique majeur)*.
- **Règle de « Juste Verbalisation » & « Zéro référence nue » (ni trop court, ni trop long) :** dans tous les documents évolutifs et fichiers de règles, **interdiction absolue d'écrire une référence numérotée seule** (`§3.10`, `E.4`, `#14`) **ou un sigle technique sans explication** — toujours écrire d'abord l'intitulé en français courant et son sens utile, suivi de la référence entre parenthèses. À l'inverse, proscrire toute prose littéraire, phrase de remplissage ou redite entre fichiers (le détail complet reste dans son fichier dédié) : chaque entrée importante est rédigée en **1 à 3 phrases naturelles complètes** précisant quoi, pourquoi et les détails capitaux (exemples chiffrés, cas limites, comportement visible).

### 1.4. Hiérarchie terminologique stricte et invariante (`Phases ➔ Jalons ➔ Lots ➔ Étapes`)
Pour proscrire toute ambiguïté de vocabulaire dans les échanges, les plans et les prompts :
- **Phase** (`Phase 1` à `Phase 10`) : désigne exclusivement l'un des **10 temps méthodologiques du Pipeline officiel** défini en section 2.
- **Jalon** : désigne une grande unité cohérente et priorisée de la **Feuille de route** définie en Phase 5 (ou un jalon d'assainissement de la Phase 1).
- **Lot** : désigne un paquet de travail autonome, borné et sans cycle issu du découpage du jalon actif en **Phase 6**.
- **Étape** (`Étape 1/N`, `Étape 2/N`…) : désigne exclusivement la **subdivision d'un prompt de lot trop volumineux** en **Phase 8** afin d'éviter toute surcharge ou compaction de la fenêtre de contexte de l'IA.

### 1.5. Principes généralistes de sobriété (« Rester léger, simple et efficace »)
Principes transversaux valables pour **toute application** *(les règles d'architecture, de données, de distribution et de métier propres à l'application en cours résident dans [`/regles-evolutions/REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md) et [`/regles-evolutions/REGLES_UI.md`](./REGLES_UI.md))* :
- **Ergonomie & Simplicité pratique :** écrans aérés, divulgation progressive des options, inspiration des meilleures références existantes sans réinventer la roue, **interdiction absolue de livrer des boutons ou menus grisés « pour développement ultérieur »** (soit une fonction est prête, testée et active, soit elle n'apparaît pas à l'écran), proscription des flux fragiles ou déroutants, et affichage exclusif d'actions 100 % fiables et effectivement supportées sur l'appareil courant.
- **Accessibilité universelle :** toute interface grand public ou métier doit demeurer immédiatement compréhensible et utilisable sans compétence informatique avancée, en bannissant tout jargon technocratique inutile.
- **Code & Performance sur petits appareils :** élimination systématique du code mort ou redondant, découpage modulaire en fichiers courts sans dépendance circulaire, absence de dépendance externe superflue, virtualisation des grandes listes et économie CPU / RAM / Batterie sur smartphones et petits ordinateurs.
- **Fiabilité des données :** proscrire le stockage navigateur volatile (`localStorage`) pour les données métier persistantes, privilégier les formats ouverts, la rétrocompatibilité descendante et la séparation stricte entre données utilisateur et code applicatif.

### 1.6. Pilotage des modes IA, Économie Free Tier & Contraintes d'envoi/hébergement GitHub
Pour mener à terme toute feuille de route avec un modèle léger, un quota journalier limité et un hébergement GitHub fiable :
- **Matrice officielle des modes (`Défaut` / `Plan` / `Max`) & Correspondance Free Tier en 2 temps (`Flash Lite`, `Flash`, `Hydrogen`, `Neon`) :**
  1. **Génération des prompts (`Phase 8` / `Nouveaux_Prompts.md`) & Conception (`Phases 2 à 6` — Mode `Plan` / `Max`) :** privilégier **`Neon`** *(ou **`Hydrogen`** sur sujet moyen / quota `Neon` entamé ; **`Flash`** uniquement pour un micro-prompt évident sur 1 seul fichier ; éviter `Flash Lite`)*. **Proposition préalable (Option `M1`) :** avant toute rédaction de prompts, annoncer explicitement le modèle recommandé au développeur ; **suspendre la rédaction uniquement si le modèle actif est inférieur au modèle conseillé** *(afin que le développeur puisse basculer de modèle)*, sinon indiquer que le modèle actif convient et enchaîner directement.
  2. **Exécution d'un prompt validé vers le code (`Phases 9–10`) :** utiliser **`Flash`** par défaut *(Mode `Défaut`, ≈ 70–80 % des cas : UI, vues, modales, thèmes, formulaires, exports, petits modules bien cadrés)*, **`Hydrogen`** pour une logique métier intermédiaire, et **`Neon`** *(Mode `Max`)* pour le cœur critique *(stockage/base locale, synchronisation, calculs exacts, chiffrement, socle architectural, ou escalade après 1 échec de `Flash`)* ; réserver **`Flash Lite`** aux questions courtes ou relectures simples sans écriture de code.
  3. **Escalade dynamique sur blocage (`Flash / Défaut ➔ Neon / Max ➔ Flash / Défaut`) & arbitrage du chat :** régie par [`/REGLES_PROJET.md §2.2`](../REGLES_PROJET.md).
- **Économie de requêtes et de jetons :** appliquer le protocole cyclique de questions-réponses ou le bloc d'arbitrage selon **[`/REGLES_PROJET.md §2.3`](../REGLES_PROJET.md)** ; privilégier la lecture ciblée (`grep` + fenêtre de lignes) sur les fichiers volumineux `⚠` ; ne déclencher `npm test` complet et les vérifications navigateur lourdes qu'en fin de Lot (tests ciblés uniquement sur les étapes intermédiaires).
- **Contraintes d'envoi GitHub (`Push` AI Studio) & Filet de sécurité Git :**
  - Effectuer un **commit / push GitHub après chaque Étape ou Lot validé** (et un **Pull** préalable si le dépôt distant est en avance) pour garder un point de repli immédiat et rester très en dessous du plafond de **500 fichiers par envoi**.
  - Respecter strictement la limite de **`< 10 Mo` par fichier** de l'API GitHub et maintenir `/.gitignore` à jour (sorties de build, artefacts lourds, dossiers temporaires et secrets).
  - Conserver `package-lock.json` et `--legacy-peer-deps` dans les workflows CI afin que les compilations automatisées restent reproductibles.
  - **Rappel systématique à chaque modification de fichier :** l'utilisateur devant saisir un message dans le champ **Commit message** pour débloquer le bouton **Push** d'AI Studio (remis à vide après chaque envoi), toujours lui rappeler en fin de tour d'effectuer le push et lui fournir un **message de commit prêt à copier-coller** (plus rappel `Pull` préalable / `Ctrl + F5` en cas de blocage persistant).

---

## 2. Le Pipeline Officiel d'Ingénierie Logicielle Pilotée par l'IA (10 Phases)

### 2.1. Phase 1 — Socle sain *(exécuté par lots et étapes selon la mécanique des Phases 6 à 10)*
Audit complet de l'application existante (ou préparation du socle initial), repérage et correction des bogues logiques (code et métier), purge du code mort et des options grisées inutiles, allègement structurel et couverture par des tests automatisés de non-régression.
- 🔒 *Porte de sortie Phase 1 : Validation complète du socle assaini par l'utilisateur, sauvegarde de référence et **verrouillage formel de la Phase 1** avant passage à la Phase 2.*

### 2.2. Phase 2 — Cadrage
Définition claire de la vision globale, des objectifs, des principes de sobriété/légèreté et du périmètre exact du projet d'évolution.
- 🔒 *Porte de sortie Phase 2 : Validation formelle du périmètre par l'utilisateur et **verrouillage de la Phase 2** avant passage à la Phase 3.*

### 2.3. Phase 3 — Spécifications fonctionnelles *(le « Quoi »)*
Rédaction exhaustive et sans aucune ambiguïté des règles métier, des formules de calcul avec **exemples chiffrés vérifiés d'entrée/sortie**, des cas particuliers et limites, de l'ergonomie aérée des écrans, des rapports d'impression et des exportations de fichiers — en langage clair orienté usage.
- 🔒 *Porte de sortie Phase 3 : Validation intégrale des règles fonctionnelles par l'utilisateur et **verrouillage de la Phase 3** avant passage à la Phase 4.*

### 2.4. Phase 4 — Spécifications techniques *(le « Comment »)*
Traduction des spécifications fonctionnelles verrouillées en architecture technique légère, modulaire, testable et rétrocompatible, dans le strict respect des règles d'architecture, de stockage, de synchronisation, de sécurité et de performance définies dans **[`/regles-evolutions/REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md)** (et détaillées dans l'annexe technique du projet) : contrats d'interfaces, schéma de données, protocole de synchronisation, découpage en sous-modules courts sans cycle, garde-fous automatisés, budget mémoire/batterie et stratégie de distribution.
- 🔒 *Porte de sortie Phase 4 : Validation de l'architecture technique par l'utilisateur et **verrouillage de la Phase 4** avant passage à la Phase 5.*

### 2.5. Phase 5 — Feuille de route
Définition des grands **jalons** cohérents et de leur ordre logique strict de priorité (sans dates ni délais imposés sauf demande explicite).
- 🔒 *Porte de sortie Phase 5 : Validation de l'ordonnancement des jalons par l'utilisateur et **verrouillage de la Phase 5** avant passage à la Phase 6.*

### 2.6. Phase 6 — Découpage en lots du jalon actif
Division du jalon en cours en petits **lots** autonomes et bornés (*1 lot = 1 unité de travail claire et autonome pour l'IA*), ordonnés selon le graphe sans cycle (`Domaine / Contrats ➔ Stockage / Données ➔ Interface ➔ Exports & Tests`).
- 🔒 *Porte de sortie Phase 6 : Validation de la liste des lots du jalon actif par l'utilisateur et **verrouillage de la Phase 6** avant passage à la Phase 7.*

### 2.7. Phase 7 — Préparation des ressources
Identification et vérification préalable de toutes les ressources externes, API, clés d'accès, hébergements, outils de compilation, comptes ou appareils cibles requis par le jalon ou le lot en cours (selon les besoins consignés dans [`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md)) : s'assurer qu'elles sont **à disposition, installées, fonctionnelles et documentées** avant de passer à la phase des prompts *(ou acter explicitement que le jalon/lot est 100 % interne et ne requiert aucune nouvelle ressource externe)*.
- 🔒 *Porte de sortie Phase 7 : Confirmation que toutes les ressources requises sont opérationnelles et documentées, validation par l'utilisateur et **verrouillage de la Phase 7** avant passage à la Phase 8.*

### 2.8. Phase 8 — Préparation du contexte & Rédaction des Prompts (subdivision systématique en micro-étapes si besoin)
- **Proposition préalable du modèle (`§1.6`, Option `M1`) :** avant de rédiger les prompts, proposer le modèle Free Tier adapté à cette génération et suspendre uniquement si le modèle actif est insuffisant ;
- Relecture du **Bloc Exécutif**, de [`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md), de [`REGLES_UI.md`](./REGLES_UI.md) (si UI), de `/ARCHITECTURE_MAP.md` et des sections d'annexes concernées (`§1.1`), suivie de l'inspection ciblée (`grep` + plage de lignes) des seuls fichiers du dépôt concernés par le lot ;
- Rédaction dans `/Nouveaux_Prompts.md` (au format Obsidian à quatre accents graves ```` sans nom de langage), en mentionnant le **modèle Free Tier conseillé pour l'exécution (`Flash` / `Hydrogen` / `Neon`, `§1.6`)**, les **plages de lignes des fichiers `⚠`**, les **cas limites explicites** et la **commande de test ciblée** :
  - **1 prompt unique** uniquement si le lot reste `<= 3 fichiers`, sur `1 seule couche DAG` et `<= 400 lignes modifiées` sans logique critique ;
  - **sinon, subdivision obligatoire en `N` étapes autonomes plus petites** (`Étape 1/N`, `Étape 2/N`…), chacune laissant l'application compilable et saine (sans incrément automatique de `APP_VERSION` ; procédure `/REGLES_PROJET.md §4` exécutée uniquement sur demande explicite).
- Mettre à jour en remplacement intégral `/regles-evolutions/Planning_Execution_Prompts_FreeTier.md` et afficher le planning journalier prudent en inscrivant le **modèle IA recommandé en tête de ligne pour chaque prompt** *(ex. `- [Flash] Prompt 1 : ...`, `- [Neon] Prompt 2 : ...`)* selon [`/REGLES_PROJET.md §1.2`](../REGLES_PROJET.md).
- 🔒 *Porte de sortie Phase 8 : Validation du prompt (ou de la séquence d'étapes) par l'utilisateur et **verrouillage de la Phase 8** avant tout lancement de la Phase 9.*

### 2.9. Phase 9 — Implémentation
Génération et intégration chirurgicale du code d'**une seule étape** (ou du prompt unique du lot) à la fois, dans le strict respect du périmètre verrouillé en Phase 8, des règles de [`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md), de [`REGLES_UI.md`](./REGLES_UI.md) et des invariants de `/REGLES_PROJET.md`.
- 🔒 *Porte de sortie Phase 9 : Compilation sans erreur du code intégré et **verrouillage du livrable de code** pour entrée immédiate en Phase 10.*

### 2.10. Phase 10 — Validation, Verrouillage & Boucles de progression
- **2.10.1. Contrôles techniques automatisés (conformes à [`/REGLES_PROJET.md §4`](../REGLES_PROJET.md)) :**
  - *Fin d'Étape intermédiaire (`Étape 1/N`) :* ordre de vérification systématique : exécuter **`npm run lint` (`tsc --noEmit`) en premier** pour valider l'intégrité du typage, puis la commande de test ciblée sur la couche modifiée.
  - *Fin de Lot complet ou livraison autonome :* exécuter la suite intégrale `npm test`, le build de distribution et la vérification des garde-fous architecturaux (`architectureGuard.test.ts`).
  - *Modifications purement documentaires (`.md`) :* aucune exécution de test applicatif ni de build n'est requise.
- **2.10.2. Recette humaine, documentation & sauvegarde :** relecture et **validation explicite par l'utilisateur**, mise à jour documentaire systématique si concerné (`/ARCHITECTURE_MAP.md`, **Bloc Exécutif** du Fichier Maître, fichier de **Stratégie** et suivi global), sauvegarde (**commit / push GitHub systématique**) et **verrouillage officiel** de l'étape, du lot ou du jalon.
- **2.10.3. Trois boucles strictes de progression :**
  1. *Boucle d'étapes (intra-lot subdivisé)* : une fois l'étape courante validée et verrouillée, retour à la **Phase 9** (`2.9`) pour implémenter l'étape suivante jusqu'à achèvement du lot ;
  2. *Boucle de lots (intra-jalon)* : une fois le lot entier validé et verrouillé, retour à la **Phase 8** (`2.8`) — ou à la **Phase 7** (`2.7`) si le lot suivant requiert une ressource externe non encore préparée — pour le lot suivant du même jalon ;
  3. *Boucle de jalons (fin de jalon)* : une fois tous les lots du jalon validés, recette globale du jalon, sauvegarde de référence et **verrouillage définitif du jalon**, puis retour à la **Phase 6** (`2.6`, suivie de `2.7`) pour le jalon suivant de la feuille de route.

---

## 3. Continuité Inter-Sessions et Calibrage des Lots / Étapes

### 3.1. Calibrage strict « Free Tier & Modèle léger » des Lots (Phase 6) et des Étapes (Phase 8)
- Cibler **1 seule couche cohérente** du graphe DAG, portant sur **1 à 3 fichiers** (et **`1 à 2 fichiers` / `<= 350–400 lignes modifiées` par Étape `1/N`**) afin de prévenir tout oubli, toute erreur de typage et toute saturation de contexte.
- **Interdiction formelle de modifier plusieurs modules volumineux marqués `⚠` (> 1 500 lignes) au cours d'une même étape :** si une évolution traverse deux gros modules, la scinder obligatoirement en étapes séquentielles distinctes.
- Privilégier systématiquement l'extraction ou la création de **nouveaux sous-modules courts (`< 400` lignes)** plutôt que d'alourdir des contrôleurs existants.
- Garantir qu'à la fin de chaque **Étape** comme de chaque **Lot**, l'application compile proprement et passe les tests associés, tout en respectant les plafonds stricts de volumétrie définis dans [`/REGLES_PROJET.md §2.2`](../REGLES_PROJET.md) et [`REGLES_CONCEPTION_DEV.md §2`](./REGLES_CONCEPTION_DEV.md).

### 3.2. Obligation de tenir à jour le « Bloc Exécutif », la Stratégie, `/REPRISE_TRAVAIL.md` et `/regles-evolutions/Resume_Suivi_Global_Projet.md` contre les interruptions
- Le Fichier Maître (`/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`) comporte une table des matières en tête (`§1.3`) suivie d'un **Bloc Exécutif de Reprise Rapide** (`§1`, `< 90 lignes`) incluant l'encadré **« État courant du Pipeline »** (`En attente`, `En cours`, `🔒 Verrouillée`, Jalon/Lot/Étape actifs) et le rappel condensé des arbitrages verrouillés et des questions en attente.
- Le fichier de **Stratégie** du projet (pour l'application en cours : [`/regles-evolutions/Strategie_Reimplantation_FromScratch_Mere_Declarative.md`](./Strategie_Reimplantation_FromScratch_Mere_Declarative.md)) fait **partie intégrante de la documentation vivante à mettre systématiquement à jour** dès qu'un arbitrage, une évolution d'architecture (données, code, règles), une adaptation de feuille de route ou la validation d'une étape/jalon modifie la trajectoire ou les contrats de transition.
- Le fichier `/regles-evolutions/Resume_Suivi_Global_Projet.md` doit **toujours être tenu à jour, complet et rigoureusement structuré selon le format en 10 phases numérotées** (libellés officiels des phases, sous-points détaillés, phrases naturelles compréhensibles par un être humain et préfixe explicite **« FAIT : »** pour chaque élément réalisé).
- Ce bloc et la Stratégie sont relus à chaque reprise (`§1.1`) et mis à jour à chaque validation/verrouillage prononcé par l'utilisateur. Pour le suivi granulaire en cours d'intervention multi-étapes, `/REPRISE_TRAVAIL.md` (< 25 lignes) trace l'étape `[>]` active après chaque étape et repasse à `INACTIF` à la fin.
- **Consignation et traitement incrémental des questions du développeur dans l'Arbitrage :** Toute nouvelle question, interrogation d'architecture ou besoin de clarification formulé par le développeur doit être consigné dans le Fichier Maître au sein de la sous-section `### 4.1 Questions du développeur`, sous un nouveau sous-titre numéroté chronologiquement (`4.1.x`) reprenant fidèlement les termes de la demande. L'IA produit son analyse technique et ses propositions d'arbitrage **exclusivement sous cette nouvelle entrée**, sans réécrire, répéter ni modifier les questions et réponses déjà actées. L'index et le résumé du Bloc Exécutif (`§1`) en tête de document sont simultanément mis à jour pour signaler cette nouvelle entrée.

### 3.3. Protocole de traitement, résolution et cycle de vie des questions de l'IA (Arbitrage)
Lorsque le développeur soumet une réponse à l'une des questions explicitement placées (à sa demande selon [`/REGLES_PROJET.md §2.3`](../REGLES_PROJET.md)) dans la sous-section `### 4.2 Questions de l'IA`, l'IA applique obligatoirement le workflow en 7 temps ci-dessous :
1. **Analyse critique de la réponse :** L'IA analyse la réponse sous tous ses angles (faisabilité technique, respect des invariants DAG et hors-ligne, impact sur les performances des petits appareils et cohérence avec le modèle métier).
2. **Formulation des remarques et suggestions :** L'IA présente au développeur son retour d'analyse, signale les éventuels cas limites ou arbitrages dérivés, et soumet ses propositions et suggestions d'ajustement concrètes.
3. **Porte d'accord obligatoire :** L'IA suspend toute modification documentaire et attend formellement la validation explicite du développeur avant de poursuivre.
4. **Intégration transversale après accord :** Une fois l'accord reçu, l'IA traduit la décision en enrichissant, complétant et adaptant l'ensemble des sections concernées du Fichier Maître, de la **Stratégie**, de [`REGLES_CONCEPTION_DEV.md`](./REGLES_CONCEPTION_DEV.md) / [`REGLES_UI.md`](./REGLES_UI.md) (avec accord), de ses annexes spécialisées et des résumés de suivi.
5. **Validation de l'avancement dans la Feuille de route :** L'IA coche et valide formellement les éléments et critères d'acceptation résolus dans la Feuille de route, le Résumé séquentiel ainsi que le Bloc Exécutif (`§1`) du Fichier Maître.
6. **Purge de la question résolue :** La question arbitrée et sa réponse sont définitivement retirées de la sous-section `### 4.2 Questions de l'IA` de la Grille d'Arbitrage, afin de préserver la concision du Fichier Maître et de n'y maintenir en permanence que les sujets ouverts.
7. **Consignation des nouvelles questions émergentes :** Si de nouvelles interrogations, choix techniques alternatifs ou suggestions sont apparus lors du traitement, l'IA les inscrit immédiatement dans la sous-section `### 4.2 Questions de l'IA` pour soumission au développeur.
