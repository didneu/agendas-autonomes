# Nouveaux Prompts d'Exécution — « Mes Agendas Autonomes »

> **Objet de la séquence (11 étapes autonomes DAG) :** Implémenter la séparation stricte entre les **7 Statuts système verrouillés** (socle permanent hors modules, dont `Activé` ex-`Active`, `Bloqué` ex-`Blocage`, `En attente`, `Reporté`, et récurrences conservant le statut présent avant cochage), la nouvelle entrée de menu **`Sélection de modules`** (`#modal-modules-selection`), et le **1er module indépendant sélectionnable « États personnalisés »** (`#modal-etats`, modèles prêts à l'emploi + modèle **`Vierge`**, zéro état verrouillé, double confirmations, purge propre, badge d'état juste à gauche du badge de statut).
>
> **Ordre impératif d'exécution :** Exécuter les Prompts **1 à 11 dans l'ordre exact** (1 seule couche DAG et au maximum 1 module volumineux `> 1 500 l.` par étape). Ne pas incrémenter `APP_VERSION`.

---

## ⁠1 ⁠Prompt 1 : Étape 1/11 — Domaine 1/4 : Catalogue modulaire, Modèles d'États & Contrats TypeScript

````
MISSION (ÉTAPE 1/11 — COUCHE DOMAINE PUR : src/domain/)
Mode IA recommandé : Plan (ou Défaut rigoureux) — Périmètre strict : 2 fichiers uniquement (1 nouveau sous-module court < 400 lignes + 1 fichier existant). Ne modifier aucun fichier d'UI, de stockage ou HTML. Ne pas modifier APP_VERSION.

OBLIGATIONS PRÉALABLES
1. Lire intégralement /REGLES_PROJET.md et /ARCHITECTURE_MAP.md.
2. Respecter strictement le graphe DAG (aucun import depuis src/storage/ ou src/ui/).
3. Vocabulaire métier exclusif : « élément / sous-élément » (jamais « tâche / sous-tâche »).

FICHIERS CIBLES
▸ 1) Créer src/domain/modulesAndStates.ts (< 400 lignes)
▸ 2) Modifier src/domain/datesAndIdentity.ts (lignes 225 à 360 env.)

SPÉCIFICATIONS EXACTES

A. Nouveau module src/domain/modulesAndStates.ts :
• Catalogue officiel des modules archétypaux sélectionnables par agenda :
  - Définir `ArchetypeModuleId = 'etats_personnalises'` et `ARCHETYPE_MODULES_CATALOG`.
  - Premier module unique actif (zéro module grisé « à venir ») :
    id: 'etats_personnalises',
    titre: 'États personnalisés',
    description: 'Ajoutez vos propres états libres (étapes de suivi ou états matériels : neuf, cassé, réparable, expédié...) avec modèles prêts à l’emploi ou modèle vierge.'
• Constante des 7 Statuts système verrouillés (`SYSTEM_LOCKED_STATUS_SPECS`) :
  - `Statuts` = socle système permanent hors modules (présence, `id`, `systemCode` et libellé exact verrouillés ; seule la couleur reste personnalisable) :
    1. id: 'stat_active',    systemCode: 'active',     nom: 'Activé',     couleur: '#3b82f6'
    2. id: 'stat_nouveau',   systemCode: 'nouveau',    nom: 'Nouveau',    couleur: '#eab308'
    3. id: 'stat_en_attente',systemCode: 'en_attente', nom: 'En attente', couleur: '#f59e0b'
    4. id: 'stat_blocage',   systemCode: 'blocage',    nom: 'Bloqué',     couleur: '#ef4444'
    5. id: 'stat_reporte',   systemCode: 'reporte',    nom: 'Reporté',    couleur: '#8b5cf6'
    6. id: 'stat_termine',   systemCode: 'termine',    nom: 'Terminé',    couleur: '#10b981'
    7. id: 'stat_supprime',  systemCode: 'supprime',   nom: 'Supprimé',   couleur: '#6b7280'
  - Helper `getSystemLockedStatusSpec(itemOrCodeOrId)` et `isSystemLockedStatusItem(item)` reconnaissant aussi les libellés historiques `'Active'` et `'Blocage'`.
• Modèles d'États libres (`ETAT_CYCLE_TEMPLATES`) — AUCUN état verrouillé, ZÉRO propriété financière (aucun champ solde/gratuit ici) :
  1. id: 'vierge',          nom: 'Vierge (liste vide à enrichir)', items: []
  2. id: 'standard',        nom: 'Standard (Suivi simple)',        items: ['À vérifier', 'En attente de retour', 'Validé']
  3. id: 'achats_ventes',   nom: 'Achats & Ventes (Particuliers)', items: ['Annonce', 'Contact', 'Paiement', 'Expédié', 'Réceptionné', 'Litige / Retour']
  4. id: 'locations_prets', nom: 'Locations & Prêts simples',      items: ['Proposition', 'Réservé', 'En cours', 'Restitué', 'Abîmé / Perdu']
  5. id: 'etat_materiel',   nom: 'État matériel & Entretien',      items: ['Neuf', 'Bon état', 'À réparer', 'Cassé', 'Disparu']
  Chaque entrée génère des `RefTableItem` propres (`id` préfixé `etat_`, `nom`, `couleur` hexadécimale accessible WCAG AA, `ordre`, `customOrder: true`), SANS `systemCode` verrouillé.
• Helpers purs de cycle de vie modulaire par agenda :
  - `normalizeEnabledModuleIds(raw)`: retourne un tableau dédoublonné d'IDs valides présents dans le catalogue.
  - `isArchetypeModuleEnabled(parametres, moduleId)`: retourne `true` uniquement si `moduleId` est dans `parametres?.enabled_modules`.
  - `extractCustomLegacyStatusItems(rawStatuts, elements)`: détecte tous les statuts non-système présents dans une ancienne table `statuts` (ou portés uniquement par des `elements`) afin de savoir si un agenda existant disposait déjà de libellés personnalisés.
  - `applyEtatTemplateToList(existingEtats, templateId, mode: 'replace' | 'merge')`:
    * Si `mode === 'replace'` : remplace par les items du modèle (y compris `[]` si `templateId === 'vierge'`).
    * Si `mode === 'merge'` : conserve les états existants et ajoute ceux du modèle sans doublon de libellé normalisé.
  - `purgeEtatsModuleData(refTables, elements, parametres)`:
    * Retourne de nouveaux objets immutables sans `refTables.etats` (ou `etats` supprimé), sans `etat` ni `etatId` sur chaque élément, sans `etats_template_id` dans `parametres`, et avec `'etats_personnalises'` retiré de `parametres.enabled_modules`.
    * NE TOUCHE JAMAIS aux 7 Statuts système (`statuts`, `statut`, `statutId`).

B. Modification de src/domain/datesAndIdentity.ts (lignes 225 à 360 env.) :
• Mettre à jour `ElementStatus` pour utiliser `'Activé'` et `'Bloqué'` tout en conservant `(string & {})` pour la rétrocompatibilité des anciens JSON contenant `'Active'` ou `'Blocage'`.
• Dans `AgendaReferenceTables` : ajouter `etats?: RefTableItem[];` (optionnel : absent quand le module est désactivé).
• Dans `AgendaElement` : ajouter `etat?: string; etatId?: string | null;` (optionnels).
• Dans `Parametres` : ajouter `enabled_modules?: string[]; etats_template_id?: string;` (optionnels).

CAS LIMITES EXPLICITES
• Si `parametres.enabled_modules` est `undefined` dans le helper pur `isArchetypeModuleEnabled`, renvoyer `false` par défaut (la détection rétrocompatible sur agendas existants est orchestrée dans `referenceTablesAndSchema.ts` à l'étape 2).
• Un modèle `'vierge'` appliqué en `'replace'` doit produire `etats: []` sans erreur.
• `purgeEtatsModuleData` ne doit jamais supprimer ou réinitialiser `statut`, `statutId`, `isTrash` ni `refTables.statuts`.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:domain

CHECKLIST D'ACCEPTATION
[ ] `src/domain/modulesAndStates.ts` créé (< 400 lignes) sans import UI/Storage.
[ ] 7 Statuts système définis avec `Activé` et `Bloqué` + 5 modèles d'États incluant `Vierge`.
[ ] Types TypeScript `AgendaElement`, `AgendaReferenceTables` et `Parametres` mis à jour rétrocompatiblement.
[ ] `npm run lint` et `npm run test:domain` passent à 100 %.
````

---

## ⁠2 ⁠Prompt 2 : Étape 2/11 — Domaine 2/4 : Verrouillage des 7 Statuts système, Migration `'Active'`/`'Blocage'` & Séparation vers `etats`

````
MISSION (ÉTAPE 2/11 — COUCHE DOMAINE PUR : src/domain/referenceTablesAndSchema.ts)
Mode IA recommandé : Défaut — Périmètre strict : 1 seul fichier volumineux (`src/domain/referenceTablesAndSchema.ts`). Ne pas modifier `filtersSearchAndSort.ts`, `recurrenceEngine.ts`, l'UI ou le stockage dans cette étape.

OBLIGATIONS PRÉALABLES
1. Lire /REGLES_PROJET.md et inspecter uniquement les plages cibles de `src/domain/referenceTablesAndSchema.ts` (lignes 178–205, 350–450, 1625–1760, 2200–2375 et le parseur de `Parametres`).
2. Respecter l'architecture DAG et 100 % de rétrocompatibilité descendante.

FICHIER CIBLE UNIQUE
▸ src/domain/referenceTablesAndSchema.ts

SPÉCIFICATIONS EXACTES
1. `DEFAULT_STATUTS` (lignes 185–193) :
   • Remplacer `nom: 'Active'` par `nom: 'Activé'` et `nom: 'Blocage'` par `nom: 'Bloqué'`, en conservant strictement les mêmes `id` (`stat_active`, `stat_blocage`) et `systemCode` (`active`, `blocage`) et tous les 7 statuts (`Activé`, `Bloqué`, `En attente`, `Nouveau`, `Reporté`, `Terminé`, `Supprimé`).
2. Normalisation et Verrouillage des 7 Statuts système dans `normalizeRefTableItems` :
   • Lorsque `kind === 'statuts'` :
     - Normaliser automatiquement `'Active'` (id `stat_active` ou systemCode `active`) ➔ `'Activé'` et `'Blocage'` (id `stat_blocage` ou systemCode `blocage`) ➔ `'Bloqué'` sans créer de doublon.
     - Injecter tout statut manquant parmi les 7 statuts système verrouillés (`SYSTEM_LOCKED_STATUS_SPECS`).
     - Ne conserver dans `refTables.statuts` QUE les 7 Statuts système (tout ancien libellé personnalisé non-système est extrait/migré vers `refTables.etats` lors de la normalisation complète de l'agenda).
   • Ajouter/normaliser le cas `kind === 'etats'` (ou fonction dédiée `normalizeEtatRefTableItems`) : AUCUN item verrouillé, liste vide autorisée (modèle `Vierge`), pas d'injection forcée de statuts système dans `etats`.
3. Rétrocompatibilité des agendas existants dans `ensureReferenceTablesForElements` (+ migration optionnelle avec `parametres`) :
   • Créer une fonction pure dédiée `migrateLegacyAgendaStatusesAndModules(rawRefTables, rawElements, rawParametres)` (ou étendre rétrocompatiblement `ensureReferenceTablesForElements`) qui :
     - Si `rawParametres?.enabled_modules` est déjà un tableau défini : respecte le choix de l'utilisateur (`etats` conservée si module `etats_personnalises` activé, absente/ignorée sinon).
     - Si `rawParametres?.enabled_modules` est absent (ancien agenda existant) :
       * Inspecte `rawRefTables?.statuts` et les valeurs `statut` / `statutId` des `rawElements` (hors les 7 statuts système et hors `'Active'`/`'Blocage'`).
       * S'il existe au moins un libellé personnalisé non-système : active `'etats_personnalises'` dans `enabled_modules`, crée `refTables.etats` avec ces libellés (sans doublon, couleurs préservées), attache `etatId`/`etat` aux éléments correspondants, et maintient sur ces éléments leur statut système valide (`stat_active` / `'Activé'` si le statut initial n'était qu'un libellé libre).
       * S'il n'existe aucun libellé personnalisé : laisse `'etats_personnalises'` DÉSACTIVÉ (`enabled_modules: []`) sans créer de `refTables.etats`.
   • Dans `ensureReferenceTablesForElements` : normaliser aussi `etatId`/`etat` des éléments si `refTables.etats` est fournie, SANS jamais créer d'état fictif si le module n'est pas actif et SANS écraser un élément créé directement à `Terminé` ou `Supprimé`.
4. Verrouillage strict dans `updateReferenceTableItemAndSyncElements` et `deleteReferenceTableItemWithReassignment` :
   • Pour `kind === 'statuts'` et un item système (`isSystemLockedStatusItem`) :
     - `deleteReferenceTableItemWithReassignment` doit refuser la suppression (`ok: false, reason: 'system-status-locked'`).
     - `updateReferenceTableItemAndSyncElements` doit interdire le renommage du libellé système (conserver le libellé système officiel exact `Activé`, `Nouveau`, `En attente`, `Bloqué`, `Reporté`, `Terminé`, `Supprimé`, ou rejeter explicitement si une tentative change `nom` sur un statut système), tout en autorisant la modification de `couleur` et du réordonnancement.
     - Interdire l'ajout d'un 8e statut libre dans `refTables.statuts` (les libellés libres vont dans le module `etats`).
   • Pour `etats` (fonctions dédiées ou `kind` étendu) : création, renommage, couleur, ordre et suppression libre (avec réattribution optionnelle à `null` si utilisé par des éléments, même jusqu'à liste vide `[]`).

CAS LIMITES EXPLICITES
• Ancien JSON avec `{ statut: 'Active', statutId: 'stat_active' }` + `{ statut: 'Blocage', statutId: 'stat_blocage' }` ➔ migré vers `'Activé'` et `'Bloqué'`, `enabled_modules` reste `[]` (module États désactivé).
• Ancien JSON avec `{ statut: 'Colis expédié', statutId: 'stat_colis_expedie' }` ➔ `'etats_personnalises'` activé automatiquement, `'Colis expédié'` migré dans `refTables.etats` et affecté à `element.etat`/`element.etatId`, `element.statut` normalisé à `'Activé'`.
• Élément créé directement avec `statut: 'Terminé'` ou `'Supprimé'` ➔ conservé intact sans repli.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:domain

CHECKLIST D'ACCEPTATION
[ ] Les 7 Statuts système ont exactement les libellés `Activé`, `Nouveau`, `En attente`, `Bloqué`, `Reporté`, `Terminé`, `Supprimé`.
[ ] Suppression et renommage des 7 Statuts système impossibles ; couleur modifiable.
[ ] Anciens agendas migrés sans perte (module États activé uniquement si anciens libellés personnalisés présents).
[ ] `npm run lint` et `npm run test:domain` passent.
````

---

## ⁠3 ⁠Prompt 3 : Étape 3/11 — Domaine 3/4 : Récurrences (Statut avant cochage), Catalogue Menu `menu-modules` & Façade `logic.ts`

````
MISSION (ÉTAPE 3/11 — COUCHE DOMAINE PUR : Récurrences, Catalogue Menu & Façade)
Mode IA recommandé : Défaut — Périmètre strict : 3 fichiers (`recurrenceEngine.ts` < 1 500 l., `uiLayoutAndTypography.ts` seul > 1 500 l., et façade `src/logic.ts`).

OBLIGATIONS PRÉALABLES
1. Lire /REGLES_PROJET.md et inspecter uniquement :
   - `src/domain/recurrenceEngine.ts` (lignes 140 à 275)
   - `src/domain/uiLayoutAndTypography.ts` (lignes 2000 à 2060 et 2135 à 2175)
   - `src/logic.ts` (lignes 180 à 230)
   - `src/__tests__/hierarchyAndFilters.test.ts` (ligne 4012 uniquement, car il vérifie la longueur exacte de `ALL_UNLOCKED_MAIN_MENU_ITEM_IDS`)

FICHIERS CIBLES
▸ 1) src/domain/recurrenceEngine.ts
▸ 2) src/domain/uiLayoutAndTypography.ts
▸ 3) src/logic.ts (+ ajustement compteur ligne 4012 de `src/__tests__/hierarchyAndFilters.test.ts` si nécessaire pour garder `test:domain` vert à la fin de l'étape)

SPÉCIFICATIONS EXACTES
1. `src/domain/recurrenceEngine.ts` (lignes 140–275, `toggleElementCompleteWithRecurrence`) :
   • Lorsqu'un élément récurrent actif (ex. statut `Activé`, `Nouveau`, `En attente`, `Bloqué` ou `Reporté` juste avant le cochage) passe à `Terminé` :
     - La nouvelle occurrence générée (`newOccurrence`) doit conserver **le statut présent qu'avait `target` juste avant l'action de cochage** (`statut: targetStatItem.nom`, `statutId: targetStatItem.id` avec normalisation `'Active'`➔`'Activé'` / `'Blocage'`➔`'Bloqué'`), au lieu de forcer aveuglément `stat_active` / `'Activé'`.
     - Elle conserve également `etat` et `etatId` de `target` s'ils existent (`...target` préservé).
   • Si un élément récurrent a été créé directement à `Terminé` ou `Supprimé`, ne jamais appliquer de repli automatique à la création ou au chargement ; uniquement lorsqu'on le **décoche** (`reactivated: true`), il repasse à `Activé` (`stat_active`).
   • Les occurrences virtuelles projetées (`generateVirtualRecurrences`) continuent d'afficher le statut présent (et l'état présent) de l'élément source.
2. `src/domain/uiLayoutAndTypography.ts` :
   • Ajouter `'menu-modules'` dans `ALL_UNLOCKED_MAIN_MENU_ITEM_IDS` (juste après `'menu-parametres'`).
   • Ajouter `{ id: 'menu-modules', icon: '🧩', label: 'Sélection de modules', sectionLabel: 'Configuration & Outils' }` dans `MAIN_MENU_FAVORITE_CATALOG` à la même position relative.
   • Mettre à jour l'assertion de longueur de `ALL_UNLOCKED_MAIN_MENU_ITEM_IDS` dans `src/__tests__/hierarchyAndFilters.test.ts` (passer de `25` à `26`) afin que le test reste passant.
3. `src/logic.ts` :
   • Ré-exporter proprement tous les types, constantes (`ARCHETYPE_MODULES_CATALOG`, `ETAT_CYCLE_TEMPLATES`, `SYSTEM_LOCKED_STATUS_SPECS`) et helpers publics de `src/domain/modulesAndStates.ts` et les éventuels helpers ajoutés à `referenceTablesAndSchema.ts`.

CAS LIMITES EXPLICITES
• Élément récurrent au statut `En attente` + état `Expédié` ➔ l'utilisateur coche la case pour le terminer ➔ l'élément terminé passe à `Terminé` (et garde son historique), la nouvelle occurrence suivante naît au statut `En attente` et à l'état `Expédié`.
• Élément récurrent au statut `Nouveau` (dicté au micro) ➔ coché ➔ la nouvelle occurrence suivante naît au statut `Nouveau`.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:domain

CHECKLIST D'ACCEPTATION
[ ] `newOccurrence` dans `toggleElementCompleteWithRecurrence` conserve le statut présent avant cochage + `etat`/`etatId`.
[ ] `'menu-modules'` (« Sélection de modules ») présent dans `ALL_UNLOCKED_MAIN_MENU_ITEM_IDS` et `MAIN_MENU_FAVORITE_CATALOG`.
[ ] `src/logic.ts` exporte les nouveaux symboles sans cycle d'imports.
[ ] `npm run lint` et `npm run test:domain` passent à 100 %.
````

---

## ⁠4 ⁠Prompt 4 : Étape 4/11 — Domaine 4/4 : Filtres/Tris `'Activé'`/`'Bloqué'` & États + Tests unitaires Domaine

````
MISSION (ÉTAPE 4/11 — COUCHE DOMAINE PUR & TESTS : Filtres/Tris + Suite Domaine)
Mode IA recommandé : Défaut — Périmètre strict : 1 seul fichier `⚠` (`src/domain/filtersSearchAndSort.ts`) + les 2 suites de tests Domaine (`datesAndRecurrence.test.ts`, `hierarchyAndFilters.test.ts`).

OBLIGATIONS PRÉALABLES
1. Sur `src/domain/filtersSearchAndSort.ts` (`⚠`), localiser via `grep -n` les occurrences de `'Active'`, `'Blocage'`, `statut`, `getEffectiveStatusSystemCode`, `refTables.statuts` et des clés de filtre/tri.
2. Vérifier que les tris et filtres par `etat` / `etatId` restent 100 % neutres/inactifs quand le module `etats_personnalises` est désactivé.

FICHIERS CIBLES
▸ 1) src/domain/filtersSearchAndSort.ts (`⚠`)
▸ 2) src/__tests__/datesAndRecurrence.test.ts
▸ 3) src/__tests__/hierarchyAndFilters.test.ts

SPÉCIFICATIONS EXACTES
1. `src/domain/filtersSearchAndSort.ts` :
   • Remplacer les fallbacks `'Active'` par `'Activé'` tout en continuant de reconnaître `'Active'` et `'Blocage'` dans la résolution rétrocompatible des critères de filtres/recherche textuelle.
   • Ajouter la prise en charge optionnelle du filtre par état (`etatId` / clé `etat:<id>` ou `filter_etats`) uniquement lorsque l'agenda active le module `etats_personnalises` (si le module est désactivé, aucun élément n'est bloqué par un résidu de filtre d'état).
2. `src/__tests__/datesAndRecurrence.test.ts` :
   • Mettre à jour les assertions qui attendaient `'Active'` ou `'Blocage'` vers `'Activé'` et `'Bloqué'`, tout en conservant des cas de test explicites sur l'import d'anciens éléments `'Active'` et `'Blocage'`.
   • Ajouter un test unitaire complet vérifiant que `toggleElementCompleteWithRecurrence` :
     - conserve le statut présent avant cochage (`Nouveau`, `En attente`, `Bloqué`, `Reporté`, `Activé`) ainsi que `etat` / `etatId` sur la nouvelle occurrence ;
     - ne force aucun repli si un élément est créé directement à `Terminé` ou `Supprimé`.
3. `src/__tests__/hierarchyAndFilters.test.ts` :
   • Ajouter des tests couvrant :
     - le verrouillage strict des 7 Statuts système (suppression refusée, renommage refusé, modification de couleur autorisée) ;
     - l'absence totale de verrouillage sur `etats` (création, renommage, suppression jusqu'à liste vide `Vierge`) ;
     - la migration rétrocompatible : agenda existant avec libellés non système ➔ module activé + migration vers `etats` ; agenda existant sans libellés personnalisés ➔ module désactivé ;
     - `purgeEtatsModuleData` : suppression totale de `etats`, `etat`, `etatId`, `etats_template_id` sans altérer aucun des 7 Statuts système.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:domain

CHECKLIST D'ACCEPTATION
[ ] Filtres et recherche reconnaissent `'Activé'`/`'Active'` et `'Bloqué'`/`'Blocage'`, plus filtre optionnel `etat`.
[ ] Tests unitaires complets verts sans aucune régression de hiérarchie, récurrence ou catalogue menu.
[ ] `npm run lint` et `npm run test:domain` passent à 100 %.
````

---

## ⁠5 ⁠Prompt 5 : Étape 5/11 — Couche Stockage & Exports : Préservation rétrocompatible de `etats`, `etatId` et `enabled_modules`

````
MISSION (ÉTAPE 5/11 — COUCHE STOCKAGE & ARCHIVES ZIP/CSV)
Mode IA recommandé : Défaut — Périmètre strict : `src/zipLocalSync.ts` + contrôle ciblé de `src/storage/ioAndSync/storageSyncEngine.ts` (`⚠`) + `src/__tests__/importExportAndSecurity.test.ts`. Ne pas toucher aux fichiers UI.

OBLIGATIONS PRÉALABLES
1. Lire `/ARCHITECTURE_MAP.md §4` (Invariant Google Drive virtuel / Android SAF) avant de toucher `src/zipLocalSync.ts` ou `storageSyncEngine.ts`.
2. Lire par fenêtres ciblées `src/zipLocalSync.ts` (lignes 160–200, 315–360, 700–835, 975–1060, 1260–1460) et rechercher `refTables` / `statut` dans `src/storage/ioAndSync/storageSyncEngine.ts`.

FICHIERS CIBLES
▸ 1) src/zipLocalSync.ts
▸ 2) src/storage/ioAndSync/storageSyncEngine.ts (`⚠` — lecture/vérification ciblée et ajustement minimal uniquement si fusion 3-voies ou sérialisation omet `etat`/`etatId`/`etats`/`enabled_modules`)
▸ 3) src/__tests__/importExportAndSecurity.test.ts

SPÉCIFICATIONS EXACTES
1. `src/zipLocalSync.ts` :
   • À l'export CSV/JSON dans un `.zip` :
     - Si l'agenda contient `refTables.etats` (module actif), inclure `etats.csv` (optionnel) et préserver `etat` / `etatId` sur les éléments ainsi que `enabled_modules` / `etats_template_id` dans `parametres` (sans exporter `etats.csv` si le module est désactivé ou purgé).
     - En mode CSV/JSON d'import : si `etats.csv` est absent (ancien ZIP), ne lever aucune erreur et appliquer la règle de rétrocompatibilité domaine (migration des anciens libellés personnalisés éventuels vers `etats`, `'Active'` ➔ `'Activé'`, `'Blocage'` ➔ `'Bloqué'`).
2. `src/storage/ioAndSync/storageSyncEngine.ts` :
   • Vérifier que le chargement, la fusion 3-voies et le coffre-fort conservent intégralement `element.etat`, `element.etatId`, `refTables.etats`, `parametres.enabled_modules` et `parametres.etats_template_id` sans les écraser par `undefined` ou `null` (et propagent proprement la suppression lorsque l'utilisateur confirme la purge du module).
3. `src/__tests__/importExportAndSecurity.test.ts` :
   • Ajouter un test aller-retour `.zip` vérifiant la conservation d'un agenda avec module `etats_personnalises` activé (et l'absence d'erreur sur import d'un ancien `.zip` avec `Active`/`Blocage`).

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:storage

CHECKLIST D'ACCEPTATION
[ ] Zéro régression sur les chemins virtuels Android SAF / Google Drive.
[ ] Anciens `.zip` / `.json` restaurés sans perte ni erreur ; nouveaux champs persistés et purgés fidèlement.
[ ] `npm run lint` et `npm run test:storage` passent.
````

---

## ⁠6 ⁠Prompt 6 : Étape 6/11 — Couche UI Core : État réactif `AppState` & Helpers de cycle de vie du module

````
MISSION (ÉTAPE 6/11 — COUCHE UI CORE : src/ui/core/appStateStore.ts uniquement)
Mode IA recommandé : Défaut — Périmètre strict : 1 seul fichier (`src/ui/core/appStateStore.ts`, > 1 500 l.). Ne modifier aucune vue ni aucune modale dans cette étape.

OBLIGATIONS PRÉALABLES
1. Respecter strictement le DAG : `src/ui/core/appStateStore.ts` n'importe jamais `src/ui/views/`, `src/ui/modals/` ou `src/ui/bootstrapApp.ts`.
2. Lire uniquement les fenêtres cibles de `src/ui/core/appStateStore.ts` (lignes 445–500 et les helpers `applyAgendaRecordToAppState`, `syncRefTablesAndElements`, `getUiCoreCallbacks`, `getElementRefItem`).

FICHIER CIBLE UNIQUE
▸ src/ui/core/appStateStore.ts

SPÉCIFICATIONS EXACTES
1. `FALLBACK_REF_TABLES` (lignes 452–478) :
   • Mettre à jour `stat_active` (`nom: 'Activé'`) et `stat_blocage` (`nom: 'Bloqué'`), en conservant exactement les 7 statuts système verrouillés.
2. Synchronisation au chargement d'un agenda (`applyAgendaRecordToAppState` & `syncRefTablesAndElements`) :
   • Appeler la migration rétrocompatible du domaine (`migrateLegacyAgendaStatusesAndModules`) afin que :
     - tout ancien agenda ayant des libellés personnalisés voie le module `'etats_personnalises'` activé automatiquement avec ses `refTables.etats` et `etat`/`etatId` préservés ;
     - tout ancien agenda n'ayant que les statuts système standard démarre avec `'etats_personnalises'` désactivé ;
     - tout agenda ayant déjà `enabled_modules` explicite le conserve tel quel.
3. Helpers UI Core exportés :
   • `isEtatsModuleEnabledLocal()`: retourne `true` si `'etats_personnalises'` est activé dans `AppState.parametres`.
   • `activateEtatsModuleLocal(templateId: string = 'standard', mergeMode: 'replace' | 'merge' = 'merge')`: active `'etats_personnalises'` dans `AppState.parametres.enabled_modules`, initialise `AppState.refTables.etats` si absent (ou applique le modèle), mémorise `etats_template_id`, marque l'agenda dirty et rafraîchit contrôles/vues.
   • `applyEtatTemplateToActiveAgendaLocal(templateId: string, mode: 'replace' | 'merge')`: applique un modèle d'états (incluant `'vierge'`) sur l'agenda actif en mettant à jour proprement les éléments si des états ont disparu (mise à `null` de `etatId`/`etat` des orphelins).
   • `deactivateAndPurgeEtatsModuleLocal()`: appelle `purgeEtatsModuleData(AppState.refTables, AppState.elements, AppState.parametres)` — purge complète de `refTables.etats`, `etat`, `etatId`, `etats_template_id`, retrait de `'etats_personnalises'`, nettoyage d'éventuels filtres d'état actifs — SANS jamais modifier les 7 Statuts système ni leurs valeurs sur les éléments.
   • Étendre `getElementRefItem(kind, element)` pour supporter `'etats'` quand `refTables.etats` existe, et ajouter des callbacks optionnels dans `registerUiCoreCallbacks` si nécessaire (`openModulesSelectionModal`, `openEtatsManagerModal`, `syncModuleVisibilityInDom`).

CAS LIMITES EXPLICITES
• Basculer d'un agenda A (module États activé) vers un agenda B (module États désactivé) doit immédiatement refléter l'état réel de l'agenda B dans `isEtatsModuleEnabledLocal()` sans fuite d'état mémoire.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:ui

CHECKLIST D'ACCEPTATION
[ ] `FALLBACK_REF_TABLES` à jour avec `Activé` et `Bloqué`.
[ ] Helpers purs d'activation, application de modèle et purge câblés dans `appStateStore.ts`.
[ ] Aucune violation DAG (aucun import vers `views/` ou `modals/`).
[ ] `npm run lint` et `npm run test:ui` passent.
````

---

## ⁠7 ⁠Prompt 7 : Étape 7/11 — HTML & Nouveaux Contrôleurs Courts : « Sélection de modules » & « Gestion des États »

````
MISSION (ÉTAPE 7/11 — STRUCTURE HTML & 2 NOUVEAUX CONTRÔLEURS DE MODALES COURTS)
Mode IA recommandé : Défaut — Périmètre strict : `index.html` (< 2 700 lignes) + création de 2 nouveaux sous-modules courts (< 450 lignes chacun) dans `src/ui/modals/`. Ne pas modifier `settingsAndRefTablesModal.ts` ni `elementEditorAndMediaModal.ts` dans cette étape.

OBLIGATIONS PRÉALABLES
1. Lire `/regles-evolutions/REGLES_UI.md` intégralement (croix `×` en haut à droite, zéro bouton grisé, zéro `window.alert`/`confirm`/`open`, zéro emoji corbeille `🗑️` ➔ `.trash-icon-svg`, poignées invisibles, WCAG AA sur les 4 thèmes dont `Léger`, vocabulaire « élément / sous-élément »).
2. Vérifier le nombre de lignes d'`index.html` avant/après (impérativement `< 2 700` lignes). Lire `index.html` lignes 445–485 (Configuration & Outils) et 890–930 (`#modal-element` champ statut).

FICHIERS CIBLES
▸ 1) index.html
▸ 2) Créer src/ui/modals/modulesSelectionModal.ts (< 400 lignes)
▸ 3) Créer src/ui/modals/etatsManagerModal.ts (< 450 lignes)

SPÉCIFICATIONS EXACTES
1. Dans `index.html` :
   • Menu Principal ➔ Section « Configuration & Outils » (lignes 452–482) :
     - Ajouter l'entrée **`Sélection de modules`** (`data-menu-item-id="menu-modules"`, bouton `#menu-btn-modules` avec icône Clay 3D SVG cohérente, bouton épingle favoris `data-fav-pin="menu-modules"`).
     - Mettre à jour `#mm-acc-count-config` de `6 commandes` à `7 commandes`.
   • Dans `#modal-element` (juste au-dessus ou à côté de `#element-form-statut`, lignes ~898–910) :
     - Ajouter le conteneur `#element-form-etat-group` (`hidden` par défaut quand le module est désactivé) contenant le label `État personnalisé` et `<select id="element-form-etat" class="form-select"></select>`.
   • Ajouter les 2 nouvelles modales standardisées (avec bouton croix `×` `.modal-close-btn` et `data-close-modal`) :
     - `#modal-modules-selection` (« 🧩 Sélection de modules ») :
       * Indique clairement le nom de l'agenda actif.
       * Liste les modules sélectionnables (uniquement le 1er module réel « États personnalisés », zéro carte grisée « à venir »).
       * Pour le module « États personnalisés » : état Actif / Désactivé, sélecteur du modèle initial lors de l'activation (`Vierge`, `Standard`, `Achats & Ventes`, `Locations & Prêts`, `État matériel`), bouton d'activation/désactivation, et bouton raccourci « Configurer les États… » lorsque actif.
       * Bloc intégré de **double confirmation visuelle** (étape 1 : avertissement explicite de purge des états de cet agenda ; étape 2 : confirmation finale explicite) lors de la désactivation — sans jamais utiliser `window.confirm`.
     - `#modal-etats` (« 🏷️ États personnalisés de l'agenda ») :
       * Bouton optionnel « ◂ Retour aux Paramètres » quand ouverte depuis `#modal-parametres`.
       * Sélecteur de **Modèle d'états** (`Vierge`, `Standard`, `Achats & Ventes`, `Locations & Prêts`, `État matériel`) + bouton « Appliquer ce modèle ».
       * Si des états ou un modèle existaient déjà sur l'agenda : panneau intégré de **double confirmation** avant d'appliquer un nouveau modèle (permettant au choix la fusion additive ou le remplacement complet avec réaffectation/nettoyage).
       * Liste simple, plate et 100 % libre des états : pastille couleur WCAG AA, libellé librement éditable, boutons Monter/Descendre + glisser-déposer sans poignée visible, bouton Enregistrer et icône corbeille SVG `.trash-icon-svg` (aucun verrou sur aucun état, suppression autorisée jusqu'à liste vide) + formulaire d'ajout d'un nouvel état.
2. Dans `src/ui/modals/modulesSelectionModal.ts` :
   • Exporter `openModulesSelectionModal(options?)`, `renderModulesSelectionModal()`, `bindModulesSelectionModalEvents()`.
   • Gérer l'activation (création des états si absents selon le modèle choisi, ou conservation si déjà présents) et la **désactivation avec double confirmation** appelant `deactivateAndPurgeEtatsModuleLocal()`, puis sauvegarde, re-rendu de la vue active et toast explicite.
3. Dans `src/ui/modals/etatsManagerModal.ts` :
   • Exporter `openEtatsManagerModal(options?: { returnToParametres?: boolean })`, `renderEtatsManagerModal()`, `bindEtatsManagerModalEvents()`.
   • Si le module n'est pas activé sur l'agenda courant, fermer proprement ou rediriger vers `#modal-modules-selection`.
   • Gérer création, renommage, changement de couleur, réordonnancement (drag & drop avec poignée invisible + boutons accessibles), suppression libre (avec réattribution si utilisé par des éléments, option `(Aucun état)` incluse) et changement de modèle avec **double confirmation obligatoire**.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:ui

CHECKLIST D'ACCEPTATION
[ ] `index.html` reste strictement < 2 700 lignes ; aucune icône `🗑️` texte ; croix `×` sur les 2 nouvelles modales.
[ ] Zéro bouton ou carte grisée dans `#modal-modules-selection` (`REGLES_UI.md §1.3`).
[ ] Double confirmation sans `window.confirm` fonctionnelle tant pour la désactivation/purge que pour le changement de modèle.
[ ] `npm run lint` et `npm run test:ui` passent.
````

---

## ⁠8 ⁠Prompt 8 : Étape 8/11 — Modales Paramètres & Menu Principal (`settingsAndRefTablesModal.ts` + `mainMenuAndPrintModals.ts`)

````
MISSION (ÉTAPE 8/11 — PARAMÈTRES, VERROUILLAGE VISUEL DES 7 STATUTS SYSTÈME & MENU PRINCIPAL)
Mode IA recommandé : Défaut — Périmètre strict : `src/ui/modals/settingsAndRefTablesModal.ts` (seul module `⚠` de l'étape) + `src/ui/modals/mainMenuAndPrintModals.ts` (< 1 800 l., branchement court du clic menu).

OBLIGATIONS PRÉALABLES
1. Lire uniquement les fenêtres cibles de `src/ui/modals/settingsAndRefTablesModal.ts` (onglets `tabDefs`, `renderParamRefTablesManager` lignes 1085–1320, handlers sauvegarde/suppression refTables) et le bloc des clics de `Configuration & Outils` dans `src/ui/modals/mainMenuAndPrintModals.ts`.
2. IMPORTANT : Ne PAS supprimer l'onglet `📌 Statuts` ni le critère de couleur `Statut` de `#modal-parametres` ! Les Statuts système gardent intégralement leur place et leur gestion actuelle dans Paramètres.

FICHIERS CIBLES
▸ 1) src/ui/modals/settingsAndRefTablesModal.ts (`⚠`)
▸ 2) src/ui/modals/mainMenuAndPrintModals.ts

SPÉCIFICATIONS EXACTES
1. Dans `src/ui/modals/settingsAndRefTablesModal.ts` :
   • Conserver l'onglet `📌 Statuts` dans `#param-ref-tables-manager` et l'option `statuts` (`Statut`) dans `#param-form-color-criterion`.
   • Dans l'onglet `📌 Statuts` :
     - Pour chacun des **7 Statuts système verrouillés** (`Activé`, `Nouveau`, `En attente`, `Bloqué`, `Reporté`, `Terminé`, `Supprimé`) :
       * Empêcher la modification du libellé (affichage clair non éditable du nom officiel + mention sobre « Système » — sans aspect bouton grisé factice) et retirer/bloquer la suppression (aucune action destructrice possible sur ces 7 statuts).
       * Laisser le sélecteur de couleur et le réordonnancement pleinement fonctionnels.
       * Retirer/bloquer le formulaire d'ajout de statut libre dans l'onglet `📌 Statuts`, remplacé par une note claire orientant vers le module « États personnalisés » pour les libellés libres.
   • Bouton d'appel vers `#modal-etats` dans `#modal-parametres` :
     - Ajouter dans la zone des tables de référence / paramètres un bouton dédié **`🏷️ Gérer les États personnalisés…`** qui **apparaît uniquement lorsque `isEtatsModuleEnabledLocal()` est vrai**, et disparaît totalement du DOM lorsqu'il est faux.
     - Au clic : ferme temporairement `#modal-parametres` (ou ouvre par-dessus avec retour fluide) et appelle `openEtatsManagerModal({ returnToParametres: true })`.
     - Ajouter également un raccourci discret **`🧩 Sélection de modules…`** ouvrant `#modal-modules-selection` avec retour possible vers Paramètres.
2. Dans `src/ui/modals/mainMenuAndPrintModals.ts` :
   • Brancher le clic sur `#menu-btn-modules` (`menu-modules`) : ferme `#modal-main-menu` et ouvre `openModulesSelectionModal()`.

CAS LIMITES EXPLICITES
• Si le module `etats_personnalises` est désactivé sur l'agenda actif : le bouton `Gérer les États personnalisés…` ne doit pas exister dans `#modal-parametres`, tandis que l'onglet `📌 Statuts` reste 100 % présent et opérationnel avec ses 7 statuts système.
• S'il est activé puis désactivé : le prochain affichage de `#modal-parametres` met immédiatement à jour la visibilité du bouton sans rechargement de page.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:ui

CHECKLIST D'ACCEPTATION
[ ] Onglet `📌 Statuts` et critère couleur `Statut` conservés dans `#modal-parametres`.
[ ] 7 Statuts système non supprimables et non renommables ; couleurs personnalisables.
[ ] Bouton `Gérer les États personnalisés…` visible uniquement si module activé ; entrée menu `Sélection de modules` fonctionnelle.
[ ] `npm run lint` et `npm run test:ui` passent.
````

---

## ⁠9 ⁠Prompt 9 : Étape 9/11 — Modale Éditeur d'Élément & Actions en Lot (`elementEditorAndMediaModal.ts`)

````
MISSION (ÉTAPE 9/11 — ÉDITEUR D'ÉLÉMENT, STATUTS DE DÉPART, RÉCURRENCES & CHAMP ÉTAT DYNAMIQUE)
Mode IA recommandé : Défaut — Périmètre strict : 1 seul fichier (`src/ui/modals/elementEditorAndMediaModal.ts`, `⚠`). Ne modifier aucune autre modale ni aucune vue dans cette étape.

OBLIGATIONS PRÉALABLES
1. Lire uniquement les fenêtres cibles de `src/ui/modals/elementEditorAndMediaModal.ts` (lignes 410–450, 725–820, 955–1065, 1740–1785, 3100–3275).
2. Ne modifier en rien le fonctionnement des statuts de départ `Nouveau` (création rapide micro) et `Activé` (toute autre création sauf choix utilisateur).

FICHIER CIBLE UNIQUE
▸ src/ui/modals/elementEditorAndMediaModal.ts (`⚠`)

SPÉCIFICATIONS EXACTES
1. Remplacer les chaînes de repli `'Active'` par `'Activé'` et `'Blocage'` par `'Bloqué'` tout en conservant `resolveRefItemBySystemCode('statuts', 'active', 'Activé')`.
2. Peuplement et visibilité dynamique de `#element-form-etat-group` / `#element-form-etat` :
   • Dans `refreshDynamicRefControls` et `openElementModal` :
     - Si `isEtatsModuleEnabledLocal()` est **vrai** : afficher `#element-form-etat-group` (`hidden = false`), peupler `<select id="element-form-etat">` avec l'option `"" ➔ "(Aucun état)"` suivie des items de `AppState.refTables.etats`, et pré-sélectionner `t.etatId` en édition (ou `""` en création).
     - Si `isEtatsModuleEnabledLocal()` est **faux** : masquer `#element-form-etat-group` (`hidden = true`) et vider ses options.
   • Lors de la sauvegarde du formulaire d'élément :
     - Si le module est actif et qu'un `etatId` non vide est choisi : enregistrer `etatId` et `etat` (libellé correspondant) sur l'élément ; si `""` est choisi, supprimer/omettre `etat` et `etatId`.
     - Si le module est désactivé : ne pas écrire `etat` ni `etatId`.
   • Dans la modale d'édition en lot (`#modal-bulk-edit`) : si le module est actif, permettre également le changement d'état en lot (sinon masquer le contrôle).
3. Conservation du statut présent sur les occurrences récurrentes :
   • À la ligne `1035–1046` (édition sauvegardée passant un élément récurrent à `Terminé`) : la `nextOccurrence` générée reprend **`statutId: prevElement.statutId || activeStat?.id || 'stat_active'` et `statut: prevElement.statut || activeStat?.nom || 'Activé'`** (c.-à-d. le statut qu'avait l'élément juste avant cette transition vers `Terminé`), ainsi que son `etat` / `etatId`.
   • Aux lignes `3114–3124` (édition en lot) et `3218–3227` (`btn-bulk-complete`) : même conservation exacte du statut présent juste avant le passage à `Terminé` (plus `etat` / `etatId`).
   • Aucun repli si l'utilisateur crée directement un élément à `Terminé` ou `Supprimé`.

CAS LIMITES EXPLICITES
• Création rapide au micro (`createAndSaveQuickNewElement`) ➔ démarre toujours au statut `Nouveau` (aucun état forcé par défaut).
• Création standard d'un élément ou sous-élément ➔ démarre au statut `Activé` (sauf choix explicite dans `#element-form-statut`).
• Enregistrement d'un élément avec module États désactivé ➔ `element.etat` et `element.etatId` restent absents de l'objet sauvegardé.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:ui

CHECKLIST D'ACCEPTATION
[ ] Champ `#element-form-etat` visible et éditable uniquement si `etats_personnalises` est actif.
[ ] Fallbacks `'Active'`/`'Blocage'` migrés vers `'Activé'`/`'Bloqué'`.
[ ] Passage à `Terminé` d'un élément récurrent (unitaire ou lot) conserve le statut juste avant cochage + `etat`/`etatId`.
[ ] `npm run lint` et `npm run test:ui` passent.
````

---

## ⁠10 ⁠Prompt 10 : Étape 10/11 — UI Vues & Styles : Badge d'État juste à gauche du badge de Statut

````
MISSION (ÉTAPE 10/11 — VUES PRINCIPALES & FEUILLES DE STYLES)
Mode IA recommandé : Défaut — Périmètre strict : `src/ui/views/listAndDailyViews.ts` (seul `⚠`), `src/ui/views/surgicalAndProgressiveView.ts` (< 1 200 l.) et `src/styles/03-list-and-hierarchy.css` / `05-modals-forms-media.css` (choisir 1 seul fichier CSS si suffisant, sinon grouper avec parcimonie).

OBLIGATIONS PRÉALABLES
1. Lire `/regles-evolutions/REGLES_UI.md` (§1 sobriété, §2 contrastes WCAG AA des 4 thèmes dont `Léger`, §4 poignées invisibles).
2. Lire uniquement `src/ui/views/listAndDailyViews.ts` (lignes 3565–3688) et `src/ui/views/surgicalAndProgressiveView.ts` (lignes 255–370).
3. CONTRAINTES STRICTES DE SOBRIÉTÉ :
   • Laisser la 1re ligne des éléments (`.element-row-top` / `.daily-element-title-row`) STRICTEMENT INTACTE.
   • Laisser `.badge-element-status` exactement à sa place actuelle.
   • N'ajouter AUCUNE mention satellite et AUCUNE interaction rapide (ni clic, ni toucher, ni menu contextuel) sur le badge d'état ou le badge de statut.

FICHIERS CIBLES
▸ 1) src/ui/views/listAndDailyViews.ts (`⚠`)
▸ 2) src/ui/views/surgicalAndProgressiveView.ts
▸ 3) src/styles/05-modals-forms-media.css (styles `.badge-element-etat`, `#modal-modules-selection`, `#modal-etats` et poignées invisibles)

SPÉCIFICATIONS EXACTES
1. Dans `listAndDailyViews.ts` (Vue de la Journée + éventuelle liste complète) et `surgicalAndProgressiveView.ts` (Feuille de route WBS) :
   • Remplacer `|| 'Active'` par `|| 'Activé'`.
   • Construire un helper partagé propre (ou local pur dans `surgicalAndProgressiveView.ts` importé par `listAndDailyViews.ts` si DAG respecté) `renderElementEtatBadgeHtml(element)` :
     - Retourne `''` si `!isEtatsModuleEnabledLocal()` ou si l'élément ne possède aucun état résolu dans `AppState.refTables.etats`.
     - Sinon retourne `<span class="badge-element-etat" style="--etat-accent: ${safeHex};"><strong>État :</strong> ${escapeHtml(etatLabel)}</span>`.
   • Insérer ce badge **immédiatement à gauche** de `<span class="badge-element-status"><strong>Statut :</strong> ${escapeHtml(statLabel)}</span>` dans `.element-second-line` / `.daily-element-controls-meta`.
   • Ne mettre aucun attribut `role="button"`, aucun `onclick`, aucun curseur `pointer` sur `.badge-element-etat` ou `.badge-element-status`.
2. Dans `src/styles/05-modals-forms-media.css` :
   • Styliser sobrement `.badge-element-etat` avec respect strict des contrastes WCAG AA sur les 4 thèmes (`dark`, `light`, `forest`, `leger`), dont texte sombre `#1e293b` et fond lisible en thème `leger`.
   • Styliser les cartes et doubles confirmations intégrées de `#modal-modules-selection` et `#modal-etats`, ainsi que l'invisibilité de toute poignée de drag (`opacity: 0` / masquée visuellement conformément à `REGLES_UI.md §4.1`).
   • Respecter zéro effet `scale()` au survol/toucher (`REGLES_UI.md §1.4`).

CAS LIMITES EXPLICITES
• Module `etats_personnalises` désactivé ➔ strictement aucun `.badge-element-etat` dans le DOM, rendu identique à l'existant.
• Module activé, élément sans état attribué ➔ aucun `.badge-element-etat` vide affiché sur cet élément ; seul `.badge-element-status` apparaît.
• Module activé, élément avec état `Cassé` et statut `Bloqué` ➔ `.badge-element-etat` (« État : Cassé ») s'affiche juste à gauche de `.badge-element-status` (« Statut : Bloqué »).

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:ui

CHECKLIST D'ACCEPTATION
[ ] Badge d'état rendu exactement à gauche du badge de statut quand actif et renseigné ; zéro clic rapide dessus.
[ ] Ligne 1 des cartes et emplacement de `.badge-element-status` 100 % intacts.
[ ] Contrastes WCAG AA respectés sur les 4 thèmes (`dark`, `light`, `forest`, `leger`) sans `scale()` ni poignée visible.
[ ] `npm run lint` et `npm run test:ui` passent.
````

---

## ⁠11 ⁠Prompt 11 : Étape 11/11 — Câblage `bootstrapApp.ts`, Impressions/Tableurs & Recette Finale Complète

````
MISSION (ÉTAPE 11/11 — FINALISATION, CÂBLAGE BOOTSTRAP, IMPRESSIONS & VALIDATION GLOBALE)
Mode IA recommandé : Défaut — Périmètre strict : `src/ui/bootstrapApp.ts` (< 600 l.), `src/ui/core/printAndSpreadsheetUi.ts` (seul `⚠`), `src/__tests__/standaloneBundleAndUiAudit.test.ts` + mise à jour de `/ARCHITECTURE_MAP.md` (strictement entre 35 et 120 lignes). Ne pas incrémenter `APP_VERSION` sauf demande explicite.

OBLIGATIONS PRÉALABLES
1. Lire `/REGLES_PROJET.md` (§2.2 plafonds + §4 vérifications finales).
2. Inspecter `src/ui/bootstrapApp.ts` (lignes 100–210 et zone de liaison des modales) et les occurrences ciblées dans `src/ui/core/printAndSpreadsheetUi.ts` (`grep -n "'Active'" src/ui/core/printAndSpreadsheetUi.ts`).

FICHIERS CIBLES
▸ 1) src/ui/bootstrapApp.ts
▸ 2) src/ui/core/printAndSpreadsheetUi.ts (`⚠`)
▸ 3) src/__tests__/standaloneBundleAndUiAudit.test.ts (et `/ARCHITECTURE_MAP.md` pour référencer `modulesAndStates.ts`, `modulesSelectionModal.ts` et `etatsManagerModal.ts`)

SPÉCIFICATIONS EXACTES
1. `src/ui/bootstrapApp.ts` :
   • Importer et appeler `bindModulesSelectionModalEvents()` et `bindEtatsManagerModalEvents()` au démarrage (`bootAgendaApp`), et enregistrer `openModulesSelectionModal` / `openEtatsManagerModal` dans `registerAllModalCallbacks()`.
   • Rester impérativement sous le plafond de `600` lignes.
2. `src/ui/core/printAndSpreadsheetUi.ts` :
   • Remplacer les fallbacks `'Active'` par `'Activé'`.
   • Lorsque `isEtatsModuleEnabledLocal()` est actif et qu'un élément possède un `etat`, afficher discrètement l'état juste à gauche du statut dans les fiches d'impression et exports tabulaires.
3. `src/__tests__/standaloneBundleAndUiAudit.test.ts` :
   • Ajouter les vérifications d'audit UI/DOM :
     - présence dans `index.html` de `data-menu-item-id="menu-modules"`, `#modal-modules-selection`, `#modal-etats`, croix `×` `.modal-close-btn`, zéro emoji `🗑️`, zéro bouton grisé dans `#modal-modules-selection` ;
     - vérification de l'ordre DOM `.badge-element-etat` juste à gauche de `.badge-element-status` lorsque le module est actif et l'élément doté d'un état ;
     - vérification de l'absence totale de `.badge-element-etat` et du bouton Paramètres des états lorsque le module est désactivé.
4. `/ARCHITECTURE_MAP.md` :
   • Ajouter une mention synthétique pour `src/domain/modulesAndStates.ts`, `src/ui/modals/modulesSelectionModal.ts` et `src/ui/modals/etatsManagerModal.ts` en restant impérativement entre `35` et `120` lignes incluses.

VÉRIFICATION TECHNIQUE FINALE OBLIGATOIRE (ORDRE STRICT — FIN DE LOT COMPLET)
1. npm run lint
2. npm test
3. npm run build && npm run test:bundle

CHECKLIST D'ACCEPTATION FINALE
[ ] `npm run lint` (`tsc --noEmit`) : 0 erreur.
[ ] `npm test` (incluant `architectureGuard.test.ts` — DAG acyclique + tous plafonds de lignes) : 100 % vert.
[ ] `npm run build && npm run test:bundle` : PWA hors-ligne et chemins relatifs `./` valides.
[ ] Compte-rendu final conforme à `/REGLES_PROJET.md §4` avec `Version : v1.8.0.8 (inchangée)` et message de commit prêt à copier-coller.
````
