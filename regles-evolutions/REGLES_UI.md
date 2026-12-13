# Règles Officielles d'Ergonomie et d'Interface Utilisateur (UI / UX) — « Cami le Carmalin »

> **RÔLE DE CE FICHIER (APPELÉ DEPUIS `/REGLES_PROJET.md §2.0` ET `/regles-evolutions/REGLES_EVOLUTIONS.md §1.3`) :**
> Ce document rassemble et formalise en source unique l'ensemble des règles d'ergonomie, de design visuel, de chartes graphiques, de gestion des modales, des menus, des poignées invisibles et des interactions tactiles/souris du projet *Cami le Carmalin* *(ex-Mes Agendas Autonomes)*.
> **Gouvernance :** sans plafond global de lignes (`REGLES_EVOLUTIONS.md §1.3`). Lors de toute tâche touchant à un élément visuel, consulter cette table puis lire intégralement toute section marquée `[Transversal]` ainsi que chaque section dont la `Portée` correspond au composant modifié.

---

## Table des matières

- **1. Principes Cardinaux d'Ergonomie & Sobriété Visuelle** — *`[Transversal]` Portée : vocabulaire « élément / sous-élément » et « Carnet », écrans aérés, vignettes légères, zéro bouton grisé factice, zéro emoji corbeille `🗑️`, zéro zoom `scale()`, empreinte visuelle par Carnet et inspirations ergonomiques*
  - 1.1. Règle absolue de vocabulaire métier
  - 1.2. Aération visuelle, divulgation progressive et vignettes légères
  - 1.3. Interdiction des options et boutons grisés (« Zéro élément factice »)
  - 1.4. Invariants graphiques et vectoriels
  - 1.5. Empreinte visuelle par Carnet (`VisualSignature`)
  - 1.6. Inspirations ergonomiques de référence (Étape 2)
- **2. Thèmes Graphiques, Couleurs, Design Tokens & Primitives UI** — *`[Transversal]` Portée : 4 thèmes officiels (`dark`, `light`, `forest`, `leger`), contrastes WCAG AA du thème « Léger », accès unifié et couche unique `src/theme/` + `src/ui-kit/`*
  - 2.1. Thèmes officiels supportés
  - 2.2. Spécifications du Thème « Léger »
  - 2.3. Accès unifié aux thèmes
  - 2.4. Couche unique de Design Tokens CSS & 6 Primitives UI (`src/theme/` & `src/ui-kit/`)
- **3. Modales, Formulaires & Notifications** — *Portée : structure des modales, bouton `×`, touche `Échap`, interdiction `window.alert`/`confirm`/`open`, erreurs persistantes, libellés, focus formulaires et bouton discret `Annuler` (`Undo/Redo`)*
  - 3.1. Structure standardisée des modales
  - 3.2. Proscription des boîtes système bloquantes
  - 3.3. Ergonomie des formulaires
  - 3.4. Retour « Annuler / Rétablir » discret dans les notifications (`Undo / Redo` universel)
- **4. Interactions Tactiles, Souris & Déplacement d'Éléments** — *Portée : poignées de déplacement invisibles, glisser-déposer naturel, cibles tactiles mobiles `44 × 44 px`, prévention des clics pendant le scroll*
  - 4.1. Poignées de déplacement invisibles
  - 4.2. Cibles tactiles et usage mobile
- **5. Menus, En-Tête & Tiroirs de Navigation** — *Portée : en-tête respirant, découplage `#btn-header-auth` / `#header-sync-badge`, tiroirs repliables, sélecteur d'archétypes en 2 onglets et écran d'accueil au premier lancement*
  - 5.1. En-tête respirant et découpé
  - 5.2. Tiroirs et panneaux repliables
  - 5.3. Écran d'Accueil au Premier Lancement (First-Run)

---

## 1. Principes Cardinaux d'Ergonomie & Sobriété Visuelle

### 1.1. Règle absolue de vocabulaire métier
- Emploie exclusivement les termes **« élément / sous-élément »** (jamais *« tâche / sous-tâche »*) dans l'intégralité des textes visibles de l'interface : libellés, boutons, titres de modales, infobulles, messages de confirmation, impressions et exports.
- En évolution cible (`Cami le Carmalin`), chaque modèle porte le nom générique **« Carnet »** *(ex. « Créer un Carnet »)* ; les vues temporelles s'appellent des **« Calendriers »**, et le mot **« Agenda »** n'est plus réservé par le système (nom d'usage éventuel pour de futurs carnets à grille horaire précise).
- **Centralisation des libellés (`src/i18n/fr.json`) :** tous les textes visibles de la v2 sont appelés via le micro-dictionnaire `t('cle')` (`ANNEXE_2 §1`) pour garantir mécaniquement la cohérence du vocabulaire et préparer le multi-langues, sans afficher aucun sélecteur de langue tant que seul le français est actif (`§1.3`).

### 1.2. Aération visuelle, divulgation progressive et médias légers
- Les écrans doivent être aérés, épurés et respirants, sans surcharge d'informations ou de commandes secondaires, en évitant de multiplier les boutons redondants ou points d'entrée en double pour une même action.
- **Divulgation progressive (`Mode Simple` par défaut vs futur `Mode Expert`) :** les vues et formulaires présentent en premier plan les champs et actions essentiels (3 à 5 champs principaux adaptés au type de Carnet) ; la création simple de Carnets, Modèles personnels et champs utiles reste guidée en quelques clics sans jargon, tandis que les capacités créatives avancées (Studio de Carnet Expert, Modules déclaratifs, formules, règles) restent totalement masquées derrière l'activation volontaire du **Mode Expert** (uniquement une fois son jalon livré, `§1.3`).
- **Affichage allégé des médias (Images, Audio, Vidéo, Documents) :** les listes, tableaux et galeries chargent et affichent exclusivement des vignettes optimisées (`loading="lazy"`) ou des badges compacts de durée/type (audio/document) ; le média original pleine résolution ou le flux audio/vidéo n'est chargé en mémoire qu'à la demande explicite lors de l'ouverture/lecture, avec libération immédiate à la fermeture [`ANNEXE_2_ARCHITECTURE_TECHNIQUE.md §5 & §10`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md).

### 1.3. Interdiction des options et boutons grisés (« Zéro élément factice »)
- **Règle stricte :** interdiction absolue de livrer à l'utilisateur des boutons, icônes, options ou entrées de menu grisées avec mention « réservé pour développement ultérieur » (y compris tout interrupteur « Mode Expert » avant l'implémentation réelle de son jalon).
- Toute commande affichée à l'écran doit être pleinement implémentée, testée et fonctionnelle sur l'appareil courant. En particulier, les boutons de capture micro/caméra ou d'acquisition automatique par capteur matériel (podomètre, GPS, NFC…) ne s'affichent **que si la capacité est détectée et supportée sur l'appareil courant**, avec repli transparent en saisie manuelle ou import local. Une fonctionnalité en cours de conception ou non finalisée ne doit pas apparaître dans le DOM.

### 1.4. Invariants graphiques et vectoriels
- **Zéro caractère ou emoji corbeille `🗑️` :** utilise exclusivement l'icône vectorielle SVG `.trash-icon-svg`.
- **Aucun effet de grossissement `scale()` :** interdiction de tout effet d'agrandissement `scale()` au survol (`:hover`) ou au toucher sur les boutons, cartes ou éléments interactifs (à la seule exception ludique du logo `#brand-logo`).
- Les retours visuels d'interaction s'effectuent par de légères variations de teinte d'arrière-plan, de bordure ou d'élévation d'ombre douce.
- **Icônes dédiées et distinctes :** chaque nouvelle commande ou brique reçoit une icône vectorielle Clay 3D visuellement distincte (jamais réutilisée à contre-emploi) avec infobulle explicite (`title` / `aria-label`) ; sur une barre déjà dense, un bouton icône seule (`§4.2`) peut être utilisé dès lors que le pictogramme et son infobulle restent immédiatement compréhensibles.

### 1.5. Empreinte visuelle par Carnet (`VisualSignature`)
- Chaque Carnet affirme son identité propre par un **liseré supérieur d'accentuation**, un **cartouche d'en-tête cliquable** `[ Icône Clay 3D + Nom ]` et un **tampon de contexte** rappelé dans chaque modale (`Nouvel élément ▸ [ Nom du Carnet ]`).
- Les vues temporelles associées s'intitulent **« Calendriers »** (le mot *Agenda* n'étant plus réservé par le système).

### 1.6. Inspirations ergonomiques de référence (Étape 2)
Pour la consolidation visuelle de la nouvelle interface, les références suivantes guident les choix ergonomiques sans alourdir l'écran :
- **Notion & Craft (Modularité et Vues) :** blocs fluides, divulgation progressive et bascule naturelle entre vue Liste, Cartes/Galerie et Calendriers.
- **Apple Reminders & Things 3 (Clarté et Tactile) :** listes aérées, typographie hiérarchisée, pastilles nettes et manipulation immédiate au doigt sur smartphone.
- **Google Calendar & TimeTree (Lisibilité calendaire) :** grilles temporelles claires sans troncature de texte, séparateurs de journées distincts et badges colorés lisibles.
- **Tricount & Splitwise (Simplicité d'équité) :** matrices de soldes limpides indiquant en un coup d'œil *« qui doit combien à qui »* sans jargon comptable.
- **Obsidian & Bear (Sobriété et Liens) :** fiches de notes épurées avec séparateurs fins et liens croisés cliquables entre un bien, une personne et un Carnet.

---

## 2. Thèmes Graphiques, Couleurs, Design Tokens & Primitives UI

### 2.1. Thèmes officiels supportés
L'application supporte 4 thèmes officiels commutables via l'attribut racine `data-theme` :
1. **Sombre (`data-theme="dark"`) :** fond sombre profond, texte blanc/gris clair, contrastes reposants pour faible luminosité.
2. **Clair (`data-theme="light"`) :** fond blanc/gris très clair classique, texte sombre.
3. **Forêt (`data-theme="forest"`) :** tonalités végétales équilibrées, ardoise et verts doux.
4. **Léger (`data-theme="leger"`) :** thème intermédiaire tempéré (« ni trop sombre, ni trop clair »).

### 2.2. Spécifications du Thème « Léger »
- **Fonds tempérés :** palette pierre douce, lin et ardoise claire (`#dfe5ee` / `#edf1f7`) évitant l'éblouissement d'un fond blanc pur `#ffffff`.
- **Contrastes et lisibilité des textes :** interdiction stricte des textes en blanc, jaune clair ou teintes délavées sur les fonds clairs. Tous les textes, libellés, compteurs et icônes textuelles doivent s'assombrir automatiquement (anthracite `#1e293b` ou ardoise soutenue `#334155`) pour assurer une lisibilité immédiate.
- **Conformité aux contrastes WCAG AA :** ratio minimal de contraste de 4.5:1 pour le texte courant et de 3:1 pour les titres, grands textes et composants interactifs.

### 2.3. Accès unifié aux thèmes
- Tous les thèmes officiels doivent être accessibles de manière parfaitement homogène dans le sélecteur de thème de la modale de configuration générale, sans omission.

### 2.4. Couche unique de Design Tokens en CSS natif pur & 6 Primitives UI (`src/theme/` & `src/ui-kit/`)
- **CSS natif pur (`src/theme/*.css`, zéro Tailwind) & Zéro couleur codée en dur :** toutes les Vues (`src/views/`) et Briques (`src/briques/`) reposent sur du CSS natif et consomment exclusivement les **variables CSS sémantiques** centralisées dans `src/theme/` (`--cami-surface`, `--cami-ink`, `--cami-accent`, `--cami-border`, `--cami-space-*`, `--cami-radius-*`) — verrouillé par `architectureGuard.test.ts` — afin que les 4 thèmes, la personnalisation des teintes (`Lot E.2.2`), les contrastes WCAG AA, l'impression A4 (`@media print`), les exports HTML autonomes et les profils de densité multi-appareils s'appliquent automatiquement aux 56 Carnets.
- **Micro-cache visuel anti-flash (`localStorage`, `<= 3` clés jetables) :** seules `theme`, la teinte d'accentuation (`Lot E.2.2`) et la densité d'affichage peuvent être lues en synchrone au démarrage pour prévenir tout flash visuel avant l'éveil de `DataWorker`, puis immédiatement resynchronisées depuis la source de vérité `spaces` (`app_global_preferences`).
- **6 Primitives UI partagées en TypeScript pur + DOM natif (`src/ui-kit/`, `0` framework UI) :** Modale standardisée (avec croix `×` et pile `Échap`), Bouton (`>= 44 × 44 px`, zéro `scale()`), Champ de formulaire, Carte, Badge et Barre d'actions — toute duplication locale de ces contrôles dans une Vue ou une Brique est proscrite.

---

## 3. Modales, Formulaires & Notifications

### 3.1. Structure standardisée des modales
- Toute modale comporte un bandeau d'en-tête clair avec un titre explicite et un bouton de fermeture croix `×` (`.btn-modal-close`) positionné en haut à droite.
- Fermeture fluide au clic sur l'arrière-plan translucide (`backdrop`) ou par appui sur la touche `Échap`, en préservant les données en cours ou en demandant confirmation si une saisie importante est non enregistrée.

### 3.2. Proscription des boîtes système bloquantes
- **Interdiction formelle** de `window.alert()`, `window.confirm()` et `window.open()`.
- Les erreurs et alertes critiques doivent être affichées sous forme de bannières ou de toasts visibles dans l'interface, et rester affichées jusqu'à leur fermeture manuelle par l'utilisateur.

### 3.3. Ergonomie des formulaires
- Les libellés sont positionnés de manière claire au-dessus ou à côté des champs.
- Les états de focus, d'erreur et de validation sont visibles sans ambiguïté (bordure de couleur distincte, message d'explication textuel clair).

### 3.4. Retour « Annuler / Rétablir » discret dans les notifications (`Undo / Redo` universel)
- Toute action destructrice ou de réorganisation (suppression, déplacement hiérarchique WBS, édition en lot, conversion) affiche une notification toast sobre intégrant un bouton **`Annuler`** cliquable pendant quelques secondes, en complément des raccourcis clavier `Ctrl+Z` / `Ctrl+Y` branchés sur la pile transactionnelle du `CommandBus` (`ANNEXE_2 §1`, 30 actions de session).

---

## 4. Interactions Tactiles, Souris & Déplacement d'Éléments

### 4.1. Poignées de déplacement invisibles
- **Invisibilité des poignées à l'écran :** afin de préserver une interface propre, sobre et non encombrée, toutes les poignées visuelles de déplacement (drag handle, picots, icônes de drag) des éléments et objets doivent être rendues **invisibles**.
- Le déplacement (glisser-déposer / réordonnancement) reste pleinement opérationnel et fluide, déclenché directement par la zone de l'élément au clic/toucher prolongé ou au glissement naturel, sans encombrer l'œil d'artefacts visuels permanents.

### 4.2. Cibles tactiles et usage mobile
- Les boutons, zones d'action et éléments cliquables doivent présenter une zone d'interaction minimale confortable (taille cible recommandée d'au moins `44 × 44 px` sur écran tactile) afin d'éviter tout clic accidentel sur smartphone.
- Prévention des déclenchements intempestifs lors du défilement tactile : gestion propre des seuils de mouvement (`touchmove` vs `tap`).

---

## 5. Menus, En-Tête & Tiroirs de Navigation

### 5.1. En-tête respirant et découpé
- L'en-tête principal de l'application est conçu pour rester discret et aéré (1 à 2 lignes de commandes au maximum au repos).
- **Découplage strict :** séparation technique et visuelle totale entre le bouton d'authentification utilisateur (`#btn-header-auth`) et l'indicateur d'état de synchronisation (`#header-sync-badge`).

### 5.2. Tiroirs et panneaux repliables
- Les filtres avancés, les critères de tri secondaires et les panneaux d'outils contextuels se logent dans des tiroirs repliables ou des volets latéraux qui ne s'ouvrent que sur sollicitation explicite de l'utilisateur, libérant ainsi l'espace central pour la vue principale.
- **Sélecteur d'archétypes en 2 onglets (`56` modèles) :** lors de la création d'un Carnet, les archétypes sont obligatoirement séparés en **2 onglets distincts** (*« Particuliers & Famille »* | *« Petites entreprises & Indépendants »*) accompagnés d'un champ de filtre rapide, évitant tout défilement excessif sur smartphone.

### 5.3. Écran d'Accueil au Premier Lancement (First-Run)
- Lors du tout premier démarrage de l'application neuve (quand aucun Carnet n'existe encore), l'interface présente un Écran d'Accueil bienveillant et aéré : logo vectoriel officiel avec animation ludique douce au clic/survol, numéro de version de l'application, texte d'accueil chaleureux rappelant la gratuité et la vie privée 100 % hors réseau, et deux boutons d'action majeurs mis en valeur (`[ + Créer mon premier Carnet ]` et `[ 📥 Importer une sauvegarde v1 ou externe ]`).
