# Inventaire et Plan de Découplage des Éléments Codés en Dur vers la Table des Paramètres (`AppState.parametres`)

> **Cadre méthodologique :** Ce document consigne l'inventaire exhaustif et ordonné de tous les comportements, seuils, quotas, vues initiales et formats actuellement codés en dur ou confinés dans le stockage local du navigateur (`localStorage`), avec leur plan de migration progressive vers la table unifiée `AppState.parametres` (**validé et verrouillé en Phase 2**).
> **Principe de non-régression :** Chaque nouveau paramètre introduit disposera d'une valeur de repli défensive strictement identique à la constante actuelle, garantissant 100 % de rétrocompatibilité descendante.

---

## Table des matières

- **1. Synthèse des Bénéfices Métier & Techniques** — *Portée : portabilité multi-appareils dans `spaces` (configuration du Carnet & `app_global_preferences`), spécialisation par archétype et intégrité de schéma*
- **2. Inventaire Exhaustif par Domaine Fonctionnel** — *Portée : les 26 réglages codés en dur ou en stockage navigateur local et leur clé cible*
  - 2.1. Création d'éléments & Valeurs par défaut — *Portée : priorité, statut, responsable, durée prévue et limites/résolution des médias*
  - 2.2. Vues, Navigation & Démarrage — *Portée : vue initiale, masquage terminés/récurrences, glisser-déposer et dépliage WBS*
  - 2.3. Gestion Temporelle & Calendriers — *Portée : plage horaire de journée, pas des créneaux et capacité journalière*
  - 2.4. Impression & Exports HTML autonomes / Tableurs — *Portée : format papier, orientation, marges, contenu imprimable et tableur par défaut*
  - 2.5. Stockage, Synchronisation & Sécurité — *Portée : dossier racine Drive/SAF, rotation `.zip`, fréquence synchro et itérations de chiffrement*
  - 2.6. Règles Métier & Généralisation aux Carnets Universels (`56` modèles / `E.1` à `E.6`) — *Portée : devise, calcul d'intérêts, barème kilométrique et report automatique des éléments échus*
- **3. Plan d'Intégration, Stockage Cible & Respect des Plafonds** — *`[Transversal]` Portée : rattachement modale Paramètres, ventilation vers `spaces` (configuration du Carnet & `app_global_preferences`, `ANNEXE_2 §2`) et normalisation défensive*

---

## 1. Synthèse des Bénéfices Métier & Techniques

1. **Portabilité intégrale multi-appareils :** Lors du partage, de l'export ou de la synchronisation d'un Carnet *(ex-agenda)* sur smartphone, tablette ou PC via Google Drive, OneDrive ou SAF Android, tous les réglages opérationnels (vue de démarrage, format d'impression, filtres d'ouverture) suivent désormais le Carnet plutôt que d'être confinés au `localStorage` du navigateur d'origine.
2. **Spécialisation par archétype (`56` Carnets, [`ANNEXE_1 §1`](./ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md)) :** Un Carnet « Chantiers / Projets », « Vacances entre amis », « Livre des comptes » ou « RDV clientèle » adopte ses valeurs par défaut adaptées (durée de créneau, vue d'ouverture, devise, quotas de médias).
3. **Sécurité et intégrité :** Les paramètres font partie du schéma validé et normalisé (`filtersSearchAndSort.ts` en `v1` et `spaces` — configuration du Carnet & `app_global_preferences` — en cible), évitant les pertes de préférences lors du vidage des caches navigateur.

---

## 2. Inventaire Exhaustif par Domaine Fonctionnel

### 2.1. Création d'éléments & Valeurs par défaut

| Élément à découpler | Emplacement actuel dans le code | Valeur actuelle codée en dur | Clé cible proposée dans `Parametres` | Valeur par défaut & Bénéfice de paramétrage |
| :--- | :--- | :--- | :--- | :--- |
| **Priorité par défaut** | `elementEditorAndMediaModal.ts` (l. 2058) | `'Normale'` | `default_element_priorite` | `'Normale'`. Permet aux agendas critiques ou d'urgences de créer des éléments directement en `Important` ou `Urgent`. |
| **Statut par défaut** | `elementEditorAndMediaModal.ts` (l. 2060) | `'Activé'` (`'Nouveau'` au micro) | `default_element_statut` | `'Activé'` (`'Nouveau'` en dictée vocale ; `'Active'` migré sans perte). |
| **Responsable par défaut** | `elementEditorAndMediaModal.ts` (l. 2039) | `personnes[0].id` (`1`) | `default_responsable_id` | `1` (« Utilisateur »). Permet d'assigner automatiquement un acteur précis lors de la création d'éléments sur un poste dédié. |
| **Durée prévue par défaut** | `elementEditorAndMediaModal.ts` (l. 2065) | `0 min` | `default_duree_prevue_minutes` | `0` (ou créneau configurable : 15, 30, 60 min pour les agendas de rendez-vous ou consultations). |
| **Plafond maximal de médias** | `referenceTablesAndSchema.ts` (l. 41) | `3` (`MAX_MEDIA_ITEMS`) | `max_medias_par_element` | `3` (extensible à 5, 8 ou 10 pour le suivi de chantiers, inventaires ou fiches techniques). |
| **Poids maximal de fichier média** | `elementEditorAndMediaModal.ts` (l. 1380 & 1396) | Audio `4.5 Mo`, Image/PDF `15 Mo` | `max_media_file_size_mo` | `15` Mo. Permet de brider les tailles pour économiser la RAM mobile ou d'autoriser des documents plus lourds. |
| **Résolution des vignettes d'images** | `elementEditorAndMediaModal.ts` (l. 1302) | `320 px` max | `media_thumbnail_resolution` | `320` px. Permet d'arbitrer entre netteté visuelle et compacité du fichier d'agenda. |

---

### 2.2. Vues, Navigation & Démarrage

| Élément à découpler | Emplacement actuel | Valeur actuelle | Clé cible proposée dans `Parametres` | Valeur par défaut & Bénéfice de paramétrage |
| :--- | :--- | :--- | :--- | :--- |
| **Vue par défaut à l'ouverture** | `localStorage` (`agenda_v162_active_view`) | Repli `'list_succinct'` | `vue_par_defaut` | `'list_succinct'`. Permet à un agenda de rendez-vous de s'ouvrir en vue mensuelle ou hebdomadaire, et un carnet de notes en vue liste. |
| **Masquage initial des terminés** | `appStateStore.ts` (l. 773) | `true` en dur | `hide_completed_par_defaut` | `true`. Définit si l'agenda s'ouvre toujours en masquant les éléments terminés ou en affichant l'historique complet. |
| **Affichage initial des récurrences** | `localStorage` (`STORAGE_KEY_HIDE_OCCURRENCES`) | Stockage local navigateur | `hide_recurrences_par_defaut` | `false`. Permet de choisir si les occurrences futures récurrentes sont affichées d'office ou épurées au démarrage. |
| **Verrouillage du glisser-déposer hiérarchique** | `localStorage` (`STORAGE_KEY_DND_NESTING = 'locked'`) | Stockage local navigateur | `allow_dnd_nesting_par_defaut` | `false` (verrouillé). Sécurise ou autorise la réorganisation WBS parent/enfant selon la sensibilité de l'agenda. |
| **Niveau initial de dépliage WBS** | `appStateStore.ts` | Tous repliés | `depliage_wbs_par_defaut` | `'replie'` (options : `'replie'`, `'niveau_1'`, `'tout_deplie'`) pour embrasser d'un coup d'œil l'ensemble d'un projet. |

---

### 2.3. Gestion Temporelle & Calendriers

| Élément à découpler | Emplacement actuel dans le code | Valeur actuelle codée en dur | Clé cible proposée dans `Parametres` | Valeur par défaut & Bénéfice de paramétrage |
| :--- | :--- | :--- | :--- | :--- |
| **Heure de début de la journée** | Vues journalières et créneaux | `08:00` | `heure_debut_journee` | `'08:00'`. Adaptable aux horaires réels (ex. travail de nuit, restauration, commerces matinaux). |
| **Heure de fin de la journée** | Vues journalières et créneaux | `20:00` | `heure_fin_journee` | `'20:00'`. Évite d'afficher des plages horaires inutiles sur les vues de planning. |
| **Granularité / Pas horaire des créneaux** | Vues calendaires | Fixe (30 / 60 min) | `pas_creneau_minutes` | `30` min (options : 15, 30, 60 min selon la précision requise). |
| **Exclusion des terminés dans la capacité max** | `filtersSearchAndSort.ts` | Éléments terminés toujours comptabilisés | `exclure_termines_capacite_jour` | `false`. Permet de ne pas déclencher d'alerte visuelle de surcharge si les éléments du jour sont déjà terminés. |

---

### 2.4. Impression & Exports HTML autonomes / Tableurs

| Élément à découpler | Emplacement actuel dans le code | Valeur actuelle codée en dur | Clé cible proposée dans `Parametres` | Valeur par défaut & Bénéfice de paramétrage |
| :--- | :--- | :--- | :--- | :--- |
| **Format papier d'impression** | `printAndSpreadsheetUi.ts` (l. 1332) | `A4` | `print_format_papier` | `'A4'`. Prise en charge des standards internationaux (`'A4'`, `'Letter'`, `'Legal'`). |
| **Orientation de l'impression** | `printAndSpreadsheetUi.ts` (l. 1332) | `portrait` | `print_orientation` | `'portrait'`. Permet de basculer en mode paysage (`'landscape'`) pour imprimer lisiblement les plannings larges. |
| **Marges de page** | `printAndSpreadsheetUi.ts` (l. 1332) | `10mm` | `print_marges_mm` | `10` mm (ajustable de 5 mm pour compacité à 15 mm pour reliure). |
| **Options de contenu imprimable** | `printAndSpreadsheetUi.ts` | Gabarit fixe | `print_inclure_photos`, `print_inclure_notes_longues` | `true`. Permet d'imprimer des fiches allégées et économes en encre. |
| **Format d'export tableur par défaut** | `printAndSpreadsheetUi.ts` (l. 1592) | `.xlsx` | `default_spreadsheet_format` | `'xlsx'` (options : `'xlsx'` ou `'csv'`). |

---

### 2.5. Stockage, Synchronisation & Sécurité

| Élément à découpler | Emplacement actuel dans le code | Valeur actuelle codée en dur | Clé cible proposée dans `Parametres` | Valeur par défaut & Bénéfice de paramétrage |
| :--- | :--- | :--- | :--- | :--- |
| **Dossier racine virtuel Drive / SAF** | `storageTypesAndSession.ts` | `'Mes-agendas_autonomes'` | `root_folder_name` | `'Mes-agendas_autonomes'`. Permet à l'utilisateur de nommer son propre dossier cloud distant. |
| **Rotation des sauvegardes locales `.zip`** | Gestionnaire de secours local | Seuil fixe | `max_local_backups` | `10` archives de secours en rotation sur le stockage interne. |
| **Fréquence du heartbeat distant** | Boucle de synchronisation | Fixe | `remote_sync_heartbeat_secondes` | `60` secondes. Espaçable pour ménager la batterie mobile et le forfait data hors Wi-Fi. |
| **Itérations PBKDF2 du coffre-fort** | `credentialVault.ts` | `100 000` (PIN) / `10 000` (rapide) | `vault_pbkdf2_iterations` | `100000`. Permet d'adapter l'effort cryptographique sur les appareils mobiles plus anciens. |

---

### 2.6. Règles Métier & Généralisation aux Carnets Universels (`56` modèles / `E.1` à `E.6`)

| Élément à découpler | Emplacement actuel dans le code | Valeur actuelle codée en dur | Clé cible proposée dans `Parametres` | Valeur par défaut & Bénéfice de paramétrage |
| :--- | :--- | :--- | :--- | :--- |
| **Symbole de la devise monétaire** | Gabarits d'affichage & Livre des comptes | `€` | `devise_symbole` | `'€'`. Indispensable pour gérer d'autres monnaies (`'$'`, `'CHF'`, `'£'`, `'CAD'`). |
| **Position du symbole monétaire** | Gabarits d'affichage | `'après'` (12,50 €) | `devise_position` | `'apres'` (options : `'avant'` comme `$12.50` ou `'apres'`). |
| **Base de calcul des intérêts (prêts/dettes)** | Formules financières | `365 jours` | `base_calcul_interets` | `'365_exact'` (options : `'365_exact'` ou `'360_commercial'`). |
| **Barème kilométrique (apports en nature)** | Comptes entre amis | Valeur type | `bareme_km_apport_nature` | `0.45` €/km. Ajustable selon le barème officiel ou l'accord du groupe. |
| **Report automatique des éléments échus** | Logique de date | Inexistant (reste en retard) | `auto_report_echus_a_aujourdhui` | `false`. Déplace automatiquement à la date du jour les éléments non réalisés lors de l'ouverture. |

---

## 3. Plan d'Intégration, Stockage Cible & Respect des Plafonds

- **Section de rattachement dans la modale Paramètres (`PARAMETRES_MODAL_CONTROL_REGISTRY`) :**
  En référence `v1`, ces contrôles enrichissent les 6 sections thématiques existantes (`src/ui/modals/settingsAndRefTablesModal.ts`) via des sélecteurs natifs compacts et valeurs par défaut pré-renseignées.
- **Ventilation dans le Magasin Canonique de la Mère Déclarative ([`ANNEXE_2 §2`](./ANNEXE_2_ARCHITECTURE_TECHNIQUE.md)) :**
  - *Paramètres propres à chaque Carnet (`spaces`, section configuration du Carnet) :* valeurs par défaut d'élément (`§2.1`), vues/démarrage (`§2.2`), plages horaires (`§2.3`), mise en page d'impression/export (`§2.4`) et options métier (`§2.6`).
  - *Préférences globales d'application & d'appareils (`spaces`, section `app_global_preferences`) :* thème, personnalisations `Lot E.2.2`, dossier racine Drive/SAF, heartbeat de synchro, rotation `.zip`, itérations PBKDF2 (`§2.5`) et densité tactile par appareil.
- **Normalisation défensive :**
  Chaque paramètre dispose d'un parseur défensif (`normalizeXxx()` dans `src/domain/filtersSearchAndSort.ts` et son équivalent cible), garantissant que tout fichier d'ancien agenda `v1` continue de fonctionner sans aucune perte.
