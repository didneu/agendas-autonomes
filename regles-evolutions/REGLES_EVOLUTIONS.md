# Règles Officielles du Mode d'Évolution du Projet — « Cami le Carmalin » *(ex-« Mes Agendas Autonomes »)*

> **RÔLE DE CE FICHIER (APPELÉ DEPUIS `/REGLES_PROJET.md §5`) :**
> Ce document constitue la source unique des règles méthodologiques et du Pipeline lorsque le **« Mode d'évolution du projet »** est actif. Dès son ouverture, **applique le protocole de lecture économique en 2 niveaux sur le Fichier Maître `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md` et ses annexes** avant toute analyse, proposition, génération de prompts ou modification.
> **Plafond strict de volumétrie :** ce document doit demeurer sous le plafond de **220 lignes**.

---

## 1. Principes Cardinaux de Gouvernance et d'Hygiène Documentaire

### 1.1. Lecture économique en 2 niveaux du dossier de réflexion & Audit préalable
Afin d'économiser le quota journalier et la fenêtre de contexte de l'IA, le dossier de réflexion est scindé en un Fichier Maître, 3 annexes spécialisées et 1 résumé séquentiel :
- **Niveau 1 (systématique et léger — 1 seul appel `view_file`) :** lire impérativement le **Bloc Exécutif de Reprise Rapide** en tête du Fichier Maître (`/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md §1`, `< 90 lignes`), qui contient à jour l'*État courant du Pipeline*, la synthèse des arbitrages verrouillés, l'index cartographique et les questions ouvertes.
- **Niveau 2 (ciblé à la demande) :** n'ouvrir ensuite **que l'annexe ou la section précise** concernée par la phase ou le lot actif via `StartLine` / `EndLine` :
  - *Annexe 1 (`ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md`)* : archétypes, régimes temporels, formules et cas d'usage (Voilier, Amis, Comptes) ;
  - *Annexe 2 (`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`)* : App Mère, SQLite-Wasm + OPFS, DeltaSync, PWA/.apk, économie CPU/batterie ;
  - *Annexe 3 (`ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md`)* : Jalons d'assainissement S.1–S.3 et Jalons d'évolution E.1–E.6 ;
  - *Résumé Séquentiel (`Resume_Sequentiel_Evolution_Agendas.md`)* : inventaire séquentiel et exhaustif des actions prévues et des éléments manquants (en gras), maintenu à jour à chaque jalon et phase.
- **Audit critique préalable universel :** Avant toute analyse, reformulation ou proposition d'évolution, appliquer obligatoirement l'audit critique et le devoir d'alerte universel défini dans **[`/REGLES_PROJET.md §2.1`](../REGLES_PROJET.md)**.

### 1.2. Porte de Validation & Verrouillage obligatoire à chaque Phase
- **Gouvernance et intangibilité :** Conformément à **[`/REGLES_PROJET.md §2.0`](../REGLES_PROJET.md)**, aucune règle de méthodologie ou du projet ne peut être créée, modifiée ou supprimée sans accord explicite préalable du développeur.
- **Aucune transition d'une phase du pipeline à la phase suivante n'est autorisée sans la validation explicite de l'utilisateur et le verrouillage formel (`🔒 VERROUILLÉE`) de la phase achevée.**
- Tant que l'utilisateur n'a pas donné son accord explicite pour clore et verrouiller la phase active, tu restes strictement dans le périmètre de cette phase (zéro anticipation de code, zéro génération prématurée de `Nouveaux_Prompts.md`).
- **Porte après accord sur une proposition :** Tout accord du développeur sur une proposition d'évolution enclenche exclusivement l'enregistrement documentaire dans `/regles-evolutions/` (`§3.2`–`§3.3`), suivi de la question explicite : *« Souhaitez-vous en rester à la documentation / aux prompts, ou lancer l'implémentation du code ? »* (verrou anti-compaction régi par [`/REGLES_PROJET.md §5`](../REGLES_PROJET.md)).
- Une phase verrouillée constitue une référence intangible : toute modification ultérieure d'un élément appartenant à une phase déjà verrouillée requiert une demande ou une autorisation explicite de déverrouillage ciblé par l'utilisateur.

### 1.3. Unicité absolue des règles et des fichiers de suivi (« Source unique de vérité », zéro redondance, zéro copie miroir)
- **Lieu unique des règles et du Pipeline :** En vertu de **[`/REGLES_PROJET.md §2.0`](../REGLES_PROJET.md)**, chaque règle réside dans son document dédié : le présent fichier (`/regles-evolutions/REGLES_EVOLUTIONS.md`) héberge la définition intégrale du Pipeline en 10 Phases et les règles de calibrage d'évolution, tandis que les règles d'ergonomie et d'interface sont centralisées dans **`/regles-evolutions/REGLES_UI.md`**, évitant toute redondance inutile dans la fenêtre de contexte.
- **Unicité du dossier d'étude et de suivi :** L'étude d'évolution réside exclusivement dans `/regles-evolutions/` au travers de son **Fichier Maître Cockpit** (`Reflexion_Generalisation_Agendas_Universels.md`), de ses **3 annexes spécialisées** (`ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md`, `ANNEXE_2_ARCHITECTURE_TECHNIQUE.md` — incluant en `§6` le cadre standard de création de tout nouveau module/template —, `ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md`) et de son **Résumé séquentiel des évolutions** (`Resume_Sequentiel_Evolution_Agendas.md`), sans doublon à la racine `/` ni copie miroir dans le répertoire d'artefacts système.

### 1.4. Hiérarchie terminologique stricte et invariante (`Phases ➔ Jalons ➔ Lots ➔ Étapes`)
Pour proscrire toute ambiguïté de vocabulaire dans les échanges, les plans et les prompts :
- **Phase** (`Phase 1` à `Phase 10`) : désigne exclusivement l'un des **10 temps méthodologiques du Pipeline officiel** défini en section 2.
- **Jalon** : désigne une grande unité cohérente et priorisée de la **Feuille de route** définie en Phase 5 (ou un jalon d'assainissement de la Phase 1).
- **Lot** : désigne un paquet de travail autonome, borné et sans cycle issu du découpage du jalon actif en **Phase 6**.
- **Étape** (`Étape 1/N`, `Étape 2/N`…) : désigne exclusivement la **subdivision d'un prompt de lot trop volumineux** en **Phase 8** afin d'éviter toute surcharge ou compaction de la fenêtre de contexte de l'IA.

### 1.5. Sobriété intégrale (« Rester léger, simple et efficace »)
- **Interface utilisateur & Règles d'UI/UX :** écrans aérés, divulgation progressive des options selon le type d'agenda, inspiration des meilleures références existantes sans réinventer la roue, support du thème intermédiaire **« Léger »** (`ni trop sombre, ni trop clair`), poignées de déplacement invisibles et **interdiction absolue de livrer des boutons ou menus grisés « pour développement ultérieur »** (soit une fonction est prête, testée et active, soit elle n'apparaît pas à l'écran). *L'ensemble des règles détaillées d'ergonomie, de modales, d'interactions tactiles/souris, de thèmes et de contrastes est consigné dans [`/regles-evolutions/REGLES_UI.md`](./REGLES_UI.md).*
- **Directives d'ergonomie pratique (*« Rester simple et efficace et rencontrer le moins de problèmes et difficultés possibles pour l'utilisateur »*) :** proscrire systématiquement tout mode d'export, de partage ou de transfert technique fragile, tronqué ou déroutant (ex. liens `mailto:` sans pièce jointe `.ics` limités en longueur, écritures dossier non demandées ou contournements manuels complexes), et n'exposer à l'écran que des actions 100 % fiables et effectivement supportées sur l'appareil courant.
- **Accessibilité universelle & Simplicité (« Monsieur et Madame tout le monde » + Petites entreprises, artisans & indépendants) :** Tous les modèles archétypaux de **Carnets** *(socle de « Cami le Carmalin » — Le Carnet Malin à votre Image)* doivent demeurer immédiatement compréhensibles et utilisables sans aucune compétence technique, comptable ou informatique avancée. L'application est un outil gratuit, bienveillant et hors-ligne au service aussi bien des particuliers, familles, passionnés et associations (vie quotidienne, achats/ventes d'occasion type LeBonCoin/Vinted, petites locations, entretien maison/auto, abonnements, santé familiale, voyages) que des petites entreprises, artisans et travailleurs indépendants (interventions clients, stock d'atelier/camionnette, devis/factures simples sans usine comptable, flotte partagée). Tout jargon technocratique ou ERP lourd est strictement proscrit.
- **Code, Performance petits appareils & Double distribution Hors-Ligne (`PWA` + `.apk` Android réinstallable sans réseau) :** élimination systématique du code mort ou redondant — incluant l'**abandon définitif du monolithe `.html` de l'application entière (`file://`)**, remplacé par la **PWA installable 100 % fonctionnelle hors réseau (`sw.js`)** servie en **chemins strictement relatifs (`base: './'`)** pour compatibilité native avec un sous-dossier **GitHub Pages** (`https://<user>.github.io/<repo>/`), tandis que les documentations (`docs/*.html` précachées et mises à jour avec l'app par `sw.js`, ouvertes dans un nouvel onglet) et exports remplacent le PDF par du HTML 100 % autonome hors-ligne, et complété sur Android par une **encapsulation `.apk` autonome optionnelle (`Capacitor` embarquant `100 %` de `dist/` + `android:hasFragileUserData="true"`, réinstallable en mode avion et compilable via GitHub Actions avec secrets chiffrés et en local via `npm run build:apk`)** —, respect strict des plafonds de `/src/__tests__/architectureGuard.test.ts`, architecture modulaire native **« Application Mère Légère + Modules Satellites chargés à la demande (`import()`) »**, virtualisation DOM et économie CPU / RAM / Batterie sur smartphones et petits ordinateurs.
- **Données, Stockage Local-First (`SQLite-Wasm + OPFS`) & Synchronisation Unifiée (`DeltaSync`) :** interdiction de `localStorage` pour les données métier ; adoption sur chaque appareil d'une base relationnelle locale décentralisée **`SQLite-Wasm + OPFS`** (exécutée dans un `Web Worker` dédié via le VFS **`opfs-sahpool` sans `SharedArrayBuffer` ni en-têtes `COOP/COEP`** — **indispensable sur GitHub Pages qui ne permet pas ces en-têtes** tout en préservant les popups OAuth2 Google Drive / OneDrive —, coordonnée entre onglets par **`Web Locks`**, verrouillée par **`navigator.storage.persist()`** et accompagnée du stockage binaire brut des médias/miniatures dans l'**OPFS**). Un moteur unique de journalisation différentielle (**`DeltaSync` / `sync_outbox`**) alimente au choix deux transports symétriques garantissant tous deux 100 % des données consolidées en sécurité en ligne : **1) Sans serveur via Drives virtuels / Dossiers partagés / Android SAF** (*Snapshots périodiques + fichiers de Deltas `append-only` séparés par appareil, sans aucun conflit d'écriture*) ou **2) Serveur externe optionnel `PHP / MySQL`** (`api_sync.php` hébergé hors GitHub Pages avec en-têtes **CORS** autorisant l'origine GitHub Pages), complétés par des sauvegardes ouvertes universelles `.zip` (`.sqlite` + JSON frugal sans clés vides / `.xlsx` + `medias/`).

### 1.6. Pilotage des modes IA, Économie Free Tier & Contraintes d'envoi/hébergement GitHub
Pour mener à terme toute la feuille de route avec un modèle plus léger, un quota journalier limité et un hébergement GitHub fiable :
- **Matrice officielle des modes (`Défaut` / `Plan` / `Max`) :**
  1. **Mode `Plan` (ou `Max` si quota disponible)** : réservé aux **Phases 2 à 6** (cadrage, spécifications, schéma SQLite, découpage en lots) et aux **4 lots à haute criticité technique** (*audit synchro `S.2`*, *moteur exact centimes `E.1.3`*, *socle `SQLite-Wasm + OPFS` `E.1.4`*, *moteur `DeltaSync` `E.3.4`* et *cœur financier/équité `E.6.1`–`E.6.4`*).
  2. **Mode `Défaut`** : recommandé pour la **Phase 1 (`S.1`, `S.3`)** et l'ensemble des **lots/étapes UI, vues, tables de critères, exports et impressions** une fois leurs spécifications verrouillées en Phase 8 (`1 à 3 fichiers` max).
  3. **Escalade dynamique sur blocage (`Défaut ➔ Max ➔ Défaut`) & arbitrage du chat :** régie par [`/REGLES_PROJET.md §2.2`](../REGLES_PROJET.md).
- **Économie de requêtes et de jetons :** appliquer le protocole cyclique de questions-réponses ou le bloc d'arbitrage selon **[`/REGLES_PROJET.md §2.3`](../REGLES_PROJET.md)** ; privilégier la lecture ciblée (`grep` + fenêtre de lignes) sur les fichiers `⚠` ; ne déclencher `npm test` complet et les vérifications navigateur lourdes qu'en fin de Lot (tests ciblés uniquement sur les étapes intermédiaires).
- **Contraintes d'envoi GitHub (`Push` AI Studio) & Filet de sécurité Git :**
  - Effectuer un **commit / push GitHub après chaque Étape ou Lot validé** (et un **Pull** préalable si le dépôt distant est en avance) pour garder un point de repli immédiat et rester très en dessous du plafond de **500 fichiers par envoi**.
  - Respecter strictement la limite de **`< 10 Mo` par fichier** de l'API GitHub et maintenir `/.gitignore` à jour (`dist/`, `dist_pret_a_heberger/`, `dist_apk/`, `*.pdf`, `public/icones_catalogue/`, `public/assets/`, `.aistudio/`, `*.jks`, `.env*`).
  - Conserver `package-lock.json` et `--legacy-peer-deps` dans les workflows `.github/workflows/*.yml` afin que GitHub Actions compile `./dist` sans erreur de peer dependencies.
  - **Rappel systématique à chaque modification de fichier :** l'utilisateur devant saisir un message dans le champ **Commit message** pour débloquer le bouton **Push** d'AI Studio (remis à vide après chaque envoi), toujours lui rappeler en fin de tour d'effectuer le push et lui fournir un **message de commit prêt à copier-coller** (plus rappel `Pull` préalable / `Ctrl + F5` en cas de blocage persistant).

---

## 2. Le Pipeline Officiel d'Ingénierie Logicielle Pilotée par l'IA (10 Phases)

### 2.1. Phase 1 — Socle sain *(exécuté par lots et étapes selon la mécanique des Phases 6 à 10)*
Audit complet de l'application existante, repérage et correction des bogues logiques (code et métier), purge du code mort et des options grisées inutiles, allègement structurel et couverture par des tests automatisés de non-régression.
- 🔒 *Porte de sortie Phase 1 : Validation complète du socle assaini par l'utilisateur, sauvegarde de référence et **verrouillage formel de la Phase 1** avant passage à la Phase 2.*

### 2.2. Phase 2 — Cadrage
Définition claire de la vision globale, des objectifs, des principes de sobriété/légèreté et du périmètre exact du projet d'évolution.
- 🔒 *Porte de sortie Phase 2 : Validation formelle du périmètre par l'utilisateur et **verrouillage de la Phase 2** avant passage à la Phase 3.*

### 2.3. Phase 3 — Spécifications fonctionnelles *(le « Quoi »)*
Rédaction exhaustive et sans aucune ambiguïté des règles métier, des formules de calcul avec **exemples chiffrés vérifiés d'entrée/sortie**, des cas particuliers et limites, de l'ergonomie aérée des écrans, des rapports d'impression A4 et des exportations de fichiers — en langage clair orienté usage.
- 🔒 *Porte de sortie Phase 3 : Validation intégrale des règles fonctionnelles par l'utilisateur et **verrouillage de la Phase 3** avant passage à la Phase 4.*

### 2.4. Phase 4 — Spécifications techniques *(le « Comment »)*
Traduction des spécifications fonctionnelles verrouillées en architecture technique légère, modulaire et rétrocompatible : **contrats de types TypeScript précis**, schéma relationnel unifié (`SQLite-Wasm + OPFS` local via `opfs-sahpool` sans `COOP/COEP` et `MySQL` serveur externe optionnel avec CORS), protocole `DeltaSync` bi-transport *Snapshots + Deltas par appareil sur Drive virtuel* et *API `PHP / MySQL`*, index SQL et `O(1)`, découpage en **sous-modules courts (`< 400–600` lignes)** selon le graphe DAG sans cycle et compatible **chemins relatifs `./` sous-dossier GitHub Pages** (`import()` + `sw.js`), budget mémoire/batterie mobile, sécurité et chiffrement `AES-GCM`, encapsulation Android `.apk` hors-ligne `Capacitor`.
- 🔒 *Porte de sortie Phase 4 : Validation de l'architecture technique par l'utilisateur et **verrouillage de la Phase 4** avant passage à la Phase 5.*

### 2.5. Phase 5 — Feuille de route
Définition des grands **jalons** cohérents et de leur ordre logique strict de priorité (sans dates ni délais imposés sauf demande explicite).
- 🔒 *Porte de sortie Phase 5 : Validation de l'ordonnancement des jalons par l'utilisateur et **verrouillage de la Phase 5** avant passage à la Phase 6.*

### 2.6. Phase 6 — Découpage en lots du jalon actif
Division du jalon en cours en petits **lots** autonomes et bornés (*1 lot = 1 unité de travail claire et autonome pour l'IA*), ordonnés selon le graphe sans cycle (`Domaine ➔ Stockage ➔ Interface ➔ Impressions/Exports & Tests`).
- 🔒 *Porte de sortie Phase 6 : Validation de la liste des lots du jalon actif par l'utilisateur et **verrouillage de la Phase 6** avant passage à la Phase 7.*

### 2.7. Phase 7 — Préparation des ressources
Identification et vérification préalable de toutes les ressources externes, API, clés d'accès, serveurs (ex. hébergement PHP/MySQL externe avec CORS autorisant GitHub Pages), outillages de compilation et d'hébergement (dépôt GitHub + Pages activé sur workflow Actions, secrets de signature keystore pour `.apk`, JDK + Android Command-Line Tools sur le PC pour `npm run build:apk`), machines ou appareils cibles requis par le jalon ou le lot en cours : s'assurer qu'elles sont **à disposition, installées, fonctionnelles et documentées** avant de passer à la phase des prompts *(ou acter explicitement que le jalon/lot est 100 % interne et ne requiert aucune nouvelle ressource externe)*.
- 🔒 *Porte de sortie Phase 7 : Confirmation que toutes les ressources requises sont opérationnelles et documentées, validation par l'utilisateur et **verrouillage de la Phase 7** avant passage à la Phase 8.*

### 2.8. Phase 8 — Préparation du contexte & Rédaction des Prompts (subdivision systématique en micro-étapes si besoin)
- Vérification dans le **Bloc Exécutif + section active** de `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md` et dans `/ARCHITECTURE_MAP.md` (ainsi que lecture obligatoire de [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md §6`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md) pour tout nouveau module indépendant ou template d'archétype), suivie de l'inspection ciblée (`grep` + plage de lignes) des seuls fichiers du dépôt concernés par le lot ;
- Rédaction dans `/Nouveaux_Prompts.md` (au format Obsidian à quatre accents graves ```` sans nom de langage), en mentionnant le **mode IA conseillé (`Défaut` vs `Plan/Max`)**, les **plages de lignes des fichiers `⚠`**, les **cas limites explicites** et la **commande de test ciblée** :
  - **1 prompt unique** uniquement si le lot reste `<= 3 fichiers`, sur `1 seule couche DAG` et `<= 400 lignes modifiées` sans logique critique ;
  - **sinon, subdivision obligatoire en `N` étapes autonomes plus petites** (`Étape 1/N`, `Étape 2/N`…), chacune laissant l'application compilable et saine (sans incrément automatique de `APP_VERSION` ; procédure `/REGLES_PROJET.md §4` exécutée uniquement sur demande explicite).
- Mettre à jour en remplacement intégral `/regles-evolutions/Planning_Execution_Prompts_FreeTier.md` et afficher le planning journalier prudent selon [`/REGLES_PROJET.md §1.2`](../REGLES_PROJET.md).
- 🔒 *Porte de sortie Phase 8 : Validation du prompt (ou de la séquence d'étapes) par l'utilisateur et **verrouillage de la Phase 8** avant tout lancement de la Phase 9.*

### 2.9. Phase 9 — Implémentation
Génération et intégration chirurgicale du code d'**une seule étape** (ou du prompt unique du lot) à la fois, dans le strict respect du périmètre verrouillé en Phase 8 et des invariants de `/REGLES_PROJET.md`.
- 🔒 *Porte de sortie Phase 9 : Compilation sans erreur du code intégré et **verrouillage du livrable de code** pour entrée immédiate en Phase 10.*

### 2.10. Phase 10 — Validation, Verrouillage & Boucles de progression
- **2.10.1. Contrôles techniques automatisés (conformes à [`/REGLES_PROJET.md §4`](../REGLES_PROJET.md)) :**
  - *Fin d'Étape intermédiaire (`Étape 1/N`) :* ordre de vérification systématique : exécuter **`npm run lint` (`tsc --noEmit`) en premier** pour valider l'intégrité du typage, puis la commande de test ciblée sur la couche modifiée (`npm run test:domain`, `npm run test:storage`, `npm run test:ui` ou `npm run test:bundle`).
  - *Fin de Lot complet ou livraison autonome :* exécuter la suite intégrale `npm test`, le build de distribution `npm run build && npm run test:bundle` et la vérification des plafonds modulaires (`architectureGuard.test.ts`).
  - *Modifications purement documentaires (`.md`) :* aucune exécution de test applicatif ni de build n'est requise.
- **2.10.2. Recette humaine, documentation & sauvegarde :** relecture et **validation explicite par l'utilisateur**, mise à jour documentaire si nécessaire (`/ARCHITECTURE_MAP.md` et **Bloc Exécutif** de `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md`), sauvegarde (**commit / push GitHub systématique**) et **verrouillage officiel** de l'étape, du lot ou du jalon.
- **2.10.3. Trois boucles strictes de progression :**
  1. *Boucle d'étapes (intra-lot subdivisé)* : une fois l'étape courante validée et verrouillée, retour à la **Phase 9** (`2.9`) pour implémenter l'étape suivante jusqu'à achèvement du lot ;
  2. *Boucle de lots (intra-jalon)* : une fois le lot entier validé et verrouillé, retour à la **Phase 8** (`2.8`) — ou à la **Phase 7** (`2.7`) si le lot suivant requiert une ressource externe non encore préparée — pour le lot suivant du même jalon ;
  3. *Boucle de jalons (fin de jalon)* : une fois tous les lots du jalon validés, recette globale du jalon, sauvegarde de référence et **verrouillage définitif du jalon**, puis retour à la **Phase 6** (`2.6`, suivie de `2.7`) pour le jalon suivant de la feuille de route.

---

## 3. Continuité Inter-Sessions et Calibrage des Lots / Étapes

### 3.1. Calibrage strict « Free Tier & Modèle léger » des Lots (Phase 6) et des Étapes (Phase 8)
- Cibler **1 seule couche cohérente** du graphe DAG (`src/domain/` *ou* `src/storage/` *ou* `src/ui/`), portant sur **1 à 3 fichiers** (et **`1 à 2 fichiers` / `<= 350–400 lignes modifiées` par Étape `1/N`**) afin de prévenir tout oubli, toute erreur de typage et toute saturation de contexte.
- **Interdiction formelle de modifier plusieurs modules marqués `⚠` (> 1 500 lignes) au cours d'une même étape :** si une évolution traverse deux gros modules, la scinder obligatoirement en étapes séquentielles distinctes.
- Privilégier systématiquement l'extraction ou la création de **nouveaux sous-modules courts (`< 400` lignes)** plutôt que de modifier en masse les contrôleurs historiques volumineux.
- Garantir qu'à la fin de chaque **Étape** comme de chaque **Lot**, l'application compile proprement et passe les tests associés, tout en respectant les plafonds stricts de volumétrie (`/REGLES_PROJET.md < 160`, `/regles-evolutions/REGLES_EVOLUTIONS.md < 220`, `/regles-evolutions/REGLES_UI.md < 150`, `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md < 250`, `ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md < 400`, `ANNEXE_2_ARCHITECTURE_TECHNIQUE.md < 400`, `ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md < 350`, `Resume_Sequentiel_Evolution_Agendas.md < 150`, `ARCHITECTURE_MAP.md <= 120`, `REPRISE_TRAVAIL.md < 25`, `index.html < 2 700`, `src/logic.ts` et `src/storageEngine.ts < 500`, `src/ui/bootstrapApp.ts < 600`, `src/ui/modals/*.ts < 3 500`, `src/**/*.ts < 4 200`).

### 3.2. Obligation de tenir à jour le « Bloc Exécutif », `/REPRISE_TRAVAIL.md` et `/regles-evolutions/Resume_Suivi_Global_Projet.md` contre les interruptions
- Le fichier `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md` comporte en tout début de document un **Bloc Exécutif de Reprise Rapide** (`§1`, `< 90 lignes`) incluant :
  - l'encadré **« État courant du Pipeline »** (`En attente`, `En cours`, `🔒 Verrouillée`, Jalon/Lot/Étape actifs) ;
  - le rappel condensé des arbitrages verrouillés et des questions en attente ;
  - l'**Index cartographique des sections avec plages de lignes exactes** permettant une lecture ciblée en 1 appel.
- De plus, le fichier `/regles-evolutions/Resume_Suivi_Global_Projet.md` doit **toujours être tenu à jour, complet et rigoureusement structuré selon le format précis en 10 phases numérotées** (avec les libellés officiels des phases, des sous-points détaillés par étape ou jalon, des phrases explicites et naturelles compréhensibles par un être humain, et le préfixe explicite **« FAIT : »** pour chaque élément réalisé).
- Ce bloc est relu à chaque reprise (Niveau 1) et mis à jour à chaque validation/verrouillage prononcé par l'utilisateur. Pour le suivi granulaire en cours d'intervention multi-étapes, `/REPRISE_TRAVAIL.md` (< 25 lignes) trace l'étape `[>]` active après chaque étape et repasse à `INACTIF` à la fin.
- **Consignation et traitement incrémental des questions du développeur dans l'Arbitrage :** Toute nouvelle question, interrogation d'architecture ou besoin de clarification formulé par le développeur doit être consigné dans `/regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md` au sein de la sous-section `### 4.1 Questions du développeur`, sous un nouveau sous-titre numéroté chronologiquement (`4.1.8`, `4.1.9`…) reprenant fidèlement les termes de la demande. L'IA produit son analyse technique et ses propositions d'arbitrage **exclusivement sous cette nouvelle entrée**, sans réécrire, répéter ni modifier les questions et réponses déjà actées (les points `4.1.1` à `4.1.7` demeurent figés). L'index et le résumé du Bloc Exécutif (`§1`) en tête de document sont simultanément mis à jour pour signaler cette nouvelle entrée.

### 3.3. Protocole de traitement, résolution et cycle de vie des questions de l'IA (Arbitrage)
Lorsque le développeur soumet une réponse à l'une des questions explicitement placées (à sa demande selon [`/REGLES_PROJET.md §2.3`](../REGLES_PROJET.md)) dans la sous-section `### 4.2 Questions de l'IA`, l'IA applique obligatoirement le workflow en 7 temps ci-dessous :
1. **Analyse critique de la réponse :** L'IA analyse la réponse sous tous ses angles (faisabilité technique, respect des invariants DAG et hors-ligne, impact sur les performances des petits appareils et cohérence avec le modèle métier).
2. **Formulation des remarques et suggestions :** L'IA présente au développeur son retour d'analyse, signale les éventuels cas limites ou arbitrages dérivés, et soumet ses propositions et suggestions d'ajustement concrètes.
3. **Porte d'accord obligatoire :** L'IA suspend toute modification documentaire et attend formellement la validation explicite du développeur avant de poursuivre.
4. **Intégration transversale après accord :** Une fois l'accord reçu, l'IA traduit la décision en enrichissant, complétant et adaptant l'ensemble des sections concernées du Fichier Maître (`Reflexion_Generalisation_Agendas_Universels.md`), de ses annexes spécialisées (`ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md`, `ANNEXE_2_ARCHITECTURE_TECHNIQUE.md`) et de son Résumé séquentiel (`Resume_Sequentiel_Evolution_Agendas.md`).
5. **Validation de l'avancement dans la Feuille de route :** L'IA coche et valide formellement les éléments et critères d'acceptation résolus au sein de `ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md`, du Résumé séquentiel (`Resume_Sequentiel_Evolution_Agendas.md`) ainsi que dans le Bloc Exécutif (`§1`) du Fichier Maître.
6. **Purge de la question résolue :** La question arbitrée et sa réponse sont définitivement retirées de la sous-section `### 4.2 Questions de l'IA` de la Grille d'Arbitrage, afin de préserver la concision du Fichier Maître et de n'y maintenir en permanence que les sujets ouverts.
7. **Consignation des nouvelles questions émergentes :** Si de nouvelles interrogations, choix techniques alternatifs ou suggestions sont apparus lors du traitement, l'IA les inscrit immédiatement dans la sous-section `### 4.2 Questions de l'IA` pour soumission au développeur.
