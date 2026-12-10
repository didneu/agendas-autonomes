# Nouveaux Prompts d'Exécution — « Mes Agendas Autonomes »

> **Organisation de ce document :**
> - **Section 1 (Priorité immédiate — 7 Étapes DAG) :** Lot Précurseur **Annuaire Email (`Lot A` en dur)** + **Passerelle Universelle d'Éléments vers Agendas `.ics` (`Lot B`, RFC 5545)**, conforme à la directive de simplicité et fiabilité (`REGLES_EVOLUTIONS.md §1.5`).
> - **Section 2 (En attente après Section 1 — Étapes `5/11` à `11/11`) :** Suite du module indépendant **« États personnalisés » & « Sélection de modules »** *(les étapes Domaine `1/11` à `4/11` sont déjà intégrées dans `src/domain/`)*.
>
> **Ordre impératif d'exécution :** Exécuter les Prompts de la **Section 1 (`1/7` à `7/7`) dans l'ordre exact** (1 seule couche DAG et au maximum 1 module `⚠ > 1 500 l.` par étape). Ne pas incrémenter `APP_VERSION` (`v1.8.0.8` inchangée sauf demande explicite).

---

# Section 1 — Lot Prioritaire : Annuaire Email (Lot A) & Passerelle Universelle `.ics` (Lot B)

## Prompt 1 : Étape 1/7 — Domaine pur (`Lot B`) : Moteur RFC 5545, Destinataires & Configuration

````
MISSION (ÉTAPE 1/7 — COUCHE DOMAINE PUR : src/domain/)
Mode IA recommandé : Plan (ou Défaut rigoureux) — Périmètre strict : création de `src/domain/calendarTransferGateway.ts` (< 400 l.) + extension rétrocompatible de `Parametres` dans `src/domain/datesAndIdentity.ts` + ré-export dans `src/logic.ts` (< 500 l.). Ne modifier aucun fichier UI, Storage ou HTML. Ne pas modifier APP_VERSION.

OBLIGATIONS PRÉALABLES
1. Lire intégralement `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`.
2. Respecter strictement le graphe DAG (aucun import depuis `src/storage/` ou `src/ui/`).
3. Vocabulaire métier exclusif : « élément / sous-élément » (jamais « tâche / sous-tâche »).
4. Zéro écriture de la sous-chaîne `<script` dans les fichiers `.ts` et strict respect du plafond `src/logic.ts < 500` lignes (actuel : 493 l. — utiliser `export * from './domain/calendarTransferGateway.ts';`).

FICHIERS CIBLES
▸ 1) Créer src/domain/calendarTransferGateway.ts (< 400 lignes)
▸ 2) Modifier src/domain/datesAndIdentity.ts (interface `Parametres`, lignes 158–197 uniquement)
▸ 3) Modifier src/logic.ts (1 ligne de ré-export en fin de fichier, garder total < 500 lignes)

SPÉCIFICATIONS EXACTES

A. Nouveau module `src/domain/calendarTransferGateway.ts` (< 400 lignes) :
• Contrats TypeScript rétrocompatibles & prêts pour futures évolutions (`E.3` / `E.4`) :
  - `CalendarTransferRecipientPreset`:
    `{ id: string; name: string; personIds: number[]; freeEmails: string[]; }`
  - `CalendarTransferFutureMapping`:
    `{ dateField?: string; titleField?: string; textFields?: string[]; defaultTargetType?: 'VEVENT' | 'VTODO'; }` (purement déclaratif en domaine, aucune UI grisée exposée aujourd'hui).
  - `CalendarTransferConfig`:
    `{ defaultIncludeDescription: false; defaultIncludeNotes: false; savedRecipientPresets: CalendarTransferRecipientPreset[]; futureMapping?: CalendarTransferFutureMapping; }`
  - `DEFAULT_CALENDAR_TRANSFER_CONFIG` avec `defaultIncludeDescription: false`, `defaultIncludeNotes: false`, `savedRecipientPresets: []`.
  - Normalisateur défensif `normalizeCalendarTransferConfig(raw)`: accepte `undefined`/`null`/ancien format sans erreur, garantit `defaultIncludeDescription` / `defaultIncludeNotes` booléens (false par défaut), dédoublonne et nettoie `savedRecipientPresets` (filtre IDs invalides, noms non vides, emails propres).
  - Helpers purs CRUD immuables sur presets :
    * `upsertRecipientPreset(config, { id?, name, personIds, freeEmails })`: crée ou met à jour sans jamais écraser un autre preset ni modifier silencieusement sans appel explicite ;
    * `renameRecipientPreset(config, id, newName)` ;
    * `deleteRecipientPreset(config, id)`.
• Parsing et validation multi-emails :
  - `CALENDAR_TEXT_SEPARATOR = '────────────────────'` (20 tirets box-drawing U+2500).
  - `parseMultiEmailInput(raw: string): { validEmails: string[]; invalidTokens: string[] }`:
    * Sépare sur les espaces (et tolère également `,` / `;` pour robustesse grand public).
    * Valide une syntaxe email saine (`/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/`), dédoublonne insensiblement à la casse tout en préservant l'ordre.
  - `resolveCalendarRecipients(selectedPersonIds, persons, freeEmailsRaw)`: résout `{ cn?: string; email: string }[]` à partir des fiches Annuaire sélectionnées ayant `person.email` valide + `parseMultiEmailInput(freeEmailsRaw)`, dédoublonné par email en minuscules.
• Concaténation et préparation d'événements :
  - `buildCalendarEventDescription(element, { includeDescription: boolean; includeNotes: boolean })`:
    * les deux décochés (`false`, `false`) ➔ `''` ;
    * description cochée seule ➔ `desc.trim()` ;
    * notes cochées seules ➔ `notes.trim()` ;
    * les deux cochés ➔ si les deux non vides : `${desc.trim()}\n${CALENDAR_TEXT_SEPARATOR}\n${notes.trim()}`, sinon celui qui est non vide.
  - `prepareCalendarTransferEvents(elements, opts)`:
    * Accepte `includeDescription` (défaut `false`), `includeNotes` (défaut `false`), `undatedMode: 'ignore' | 'fallback'`, `fallbackDateIso?: string`, `agendaId?: string`, `recipients?: Array<{ cn?: string; email: string }>`.
    * Retourne `{ events, skippedUndatedElements, warnings }`.
    * Dates en journée entière (`YYYY-MM-DD`) : `DTSTART;VALUE=DATE:YYYYMMDD`, `DTEND;VALUE=DATE:YYYYMMDD_PLUS_1` (date exclusive conforme RFC 5545 via calcul calendaire exact sans décalage fuseau horaire UTC !).
    * `UID` déterministe (jamais aléatoire entre deux exports du même élément pour éviter les doublons lors d'une réimportation Google Calendar) : `${safeAgendaId}-${element.uid || 'el-' + element.id_element}${occurrenceSuffix}@mes-agendas-autonomes.local`.
• Générateur strict RFC 5545 :
  - `escapeIcsText(text)`: échappe `\` ➔ `\\`, `,` ➔ `\,`, `;` ➔ `\;`, sauts de ligne CRLF/LF ➔ `\n`.
  - `foldIcsLine(line)`: découpe impérativement par **<= 75 octets UTF-8** (sans jamais couper un caractère multi-octets accentué ou emoji au milieu !) avec suite `\r\n ` (espace de continuation RFC 5545).
  - `buildIcsCalendarDocument(events, options?)`: produit `BEGIN:VCALENDAR` (`VERSION:2.0`, `PRODID:-//Mes Agendas Autonomes//Passerelle ICS//FR`, `CALSCALE:GREGORIAN`, `METHOD:PUBLISH` ou `REQUEST` si `ATTENDEE` présents), chaque `VEVENT` (`UID`, `DTSTAMP`, `DTSTART;VALUE=DATE`, `DTEND;VALUE=DATE`, `SUMMARY`, `DESCRIPTION` si non vide, `ATTENDEE;CN=...;RSVP=TRUE:mailto:...`, `STATUS`), terminé par `END:VCALENDAR` avec **fins de ligne `\r\n` strictes**.
  - Aucune génération de lien `mailto:` ni d'écriture SAF.

B. Modification de `src/domain/datesAndIdentity.ts` (lignes 158–197) :
• Ajouter `calendar_transfer_config?: CalendarTransferConfig;` à l'interface `Parametres` (en important le type depuis `./calendarTransferGateway.ts` — aucun cycle car `calendarTransferGateway.ts` peut importer uniquement les types `AgendaElement`/`Personne` ou définir des interfaces structurelles compatibles / importer depuis un sous-bloc sans cycle). ATTENTION : vérifier l'absence totale de cycle (`datesAndIdentity.ts <-> calendarTransferGateway.ts`) ! Solution la plus propre sans aucun cycle : `calendarTransferGateway.ts` n'importe PAS `datesAndIdentity.ts` (ou utilise `import type` ? Même avec `import type`, `architectureGuard.test.ts` analyse les regex `import ... from` y compris `import type` !). Donc `calendarTransferGateway.ts` définit des types structurels simples (`CalendarTransferElementInput`, `CalendarTransferPersonInput`) ou importe `parseIsoDateParts` depuis un utilitaire plus bas si besoin, et `datesAndIdentity.ts` importe `type { CalendarTransferConfig }` depuis `./calendarTransferGateway.ts` ➔ ZÉRO cycle garanti par construction !

C. Modification de `src/logic.ts` :
• Ajouter en fin de fichier : `export * from './domain/calendarTransferGateway.ts';` (total < 500 lignes).

CAS LIMITES EXPLICITES
• Éviter tout cycle dans `src/domain/` : `calendarTransferGateway.ts` NE DOIT PAS importer `datesAndIdentity.ts` ni `logic.ts` (`architectureGuard.test.ts` scanne aussi `import type`!). Implémenter directement le petit helper local `addDaysToIsoDate('YYYY-MM-DD', 1)` en arithmétique pure (sans `datesAndIdentity.ts`) afin que `calendarTransferGateway.ts` n'ait aucune dépendance sortante cyclique.
• Titres/descriptions contenant accents (`é à ç œ`), emojis, virgules, points-virgules et retours à la ligne sur plus de 100 octets : pliage UTF-8 strict à <= 75 octets par ligne sans caractère corrompu.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:domain

CHECKLIST D'ACCEPTATION
[ ] `src/domain/calendarTransferGateway.ts` créé (< 400 lignes) avec zéro import UI/Storage et zéro cycle DAG.
[ ] `Parametres.calendar_transfer_config` ajouté rétrocompatiblement et ré-exporté via `src/logic.ts` (< 500 l.).
[ ] `npm run lint` et `npm run test:domain` passent à 100 %.
````

---

## Prompt 2 : Étape 2/7 — Tests Unitaires Domaine (`Lot B`) : RFC 5545, Destinataires & Rétrocompatibilité

````
MISSION (ÉTAPE 2/7 — TESTS DOMAINE PUR : src/__tests__/datesAndRecurrence.test.ts)
Mode IA recommandé : Défaut — Périmètre strict : 1 seul fichier de test (`src/__tests__/datesAndRecurrence.test.ts`, actuellement 4 109 l. / plafond 5 000 l.). Ne modifier aucun code source ni UI dans cette étape.

OBLIGATIONS PRÉALABLES
1. Lire `/REGLES_PROJET.md §4` et inspecter les 60 dernières lignes de `src/__tests__/datesAndRecurrence.test.ts` (lignes 4050 à 4109).
2. Vérifier que le total de `datesAndRecurrence.test.ts` reste confortablement sous `5 000` lignes.

FICHIER CIBLE UNIQUE
▸ src/__tests__/datesAndRecurrence.test.ts

SPÉCIFICATIONS EXACTES
Ajouter un bloc de tests unitaires complet couvrant `calendarTransferGateway.ts` (importé via `../logic.ts`) :
1. Concaténation & Valeurs par défaut :
   • Par défaut (`includeDescription: false, includeNotes: false`) : `DESCRIPTION` absente dans le `.ics`, seuls date et titre (`SUMMARY`) présents.
   • Description seule ➔ texte de `desc` sans séparateur.
   • Notes seules ➔ texte de `notes` sans séparateur.
   • Description + Notes ➔ `desc`, puis ligne `────────────────────`, puis `notes`.
2. Conformité RFC 5545 stricte :
   • Fins de ligne exclusivement `\r\n`.
   • `DTSTART;VALUE=DATE` et `DTEND;VALUE=DATE` au lendemain exact (y compris changement de mois `2026-02-28` ➔ `2026-03-01` et fin d'année `2026-12-31` ➔ `2027-01-01`).
   • Échappement `\\`, `\,`, `\;`, `\n`.
   • Pliage à `<= 75 octets` UTF-8 vérifié octet par octet sur une description longue riche en accents et emojis (zéro caractère UTF-8 cassé au repli).
   • `UID` déterministe identique sur deux appels successifs pour le même élément, distinct pour deux occurrences virtuelles récurrentes de dates différentes.
3. Éléments sans date :
   • Mode `'ignore'` : exclus des `events` mais listés dans `skippedUndatedElements`.
   • Mode `'fallback'` avec `fallbackDateIso` : inclus à la date de repli.
4. Destinataires multi-emails & Presets sauvegardés :
   • `parseMultiEmailInput('alice@ex.fr  bob@ex.fr, ALICE@EX.FR ; invalide')` ➔ dédoublonne sans casser la casse d'origine, isole `'invalide'` dans `invalidTokens`.
   • `resolveCalendarRecipients` combine contacts Annuaire ayant `email` + emails libres sans doublon et génère `ATTENDEE;CN=...;RSVP=TRUE:mailto:...`.
   • CRUD presets (`upsertRecipientPreset`, `renameRecipientPreset`, `deleteRecipientPreset`) immuable.
5. Rétrocompatibilité descendante :
   • `normalizeCalendarTransferConfig(undefined)` et ancien JSON sans `calendar_transfer_config` ni `Personne.email` ne lèvent aucune erreur et retournent les valeurs par défaut sûres.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:domain

CHECKLIST D'ACCEPTATION
[ ] Tous les cas limites RFC 5545, multi-emails, presets et rétrocompatibilité couverts.
[ ] `datesAndRecurrence.test.ts` reste < 5 000 lignes.
[ ] `npm run lint` et `npm run test:domain` passent à 100 %.
````

---

## Prompt 3 : Étape 3/7 — Couche UI Core (`Lot A` 1/2 & Config) : État `AppState` & Brouillons Email

````
MISSION (ÉTAPE 3/7 — COUCHE UI CORE : appStateStore.ts `⚠` + formDraftPersistenceUi.ts)
Mode IA recommandé : Défaut — Périmètre strict : 1 seule couche (`src/ui/core/`), 2 fichiers uniquement (`appStateStore.ts` seul `⚠` + `formDraftPersistenceUi.ts` 533 l.). Ne toucher ni à `index.html`, ni aux modales, ni aux vues.

OBLIGATIONS PRÉALABLES
1. Lire `/ARCHITECTURE_MAP.md` et vérifier le DAG strict (`src/ui/core/` n'importe jamais `views/`, `modals/` ou `bootstrapApp.ts`).
2. Inspecter uniquement par fenêtres de lignes :
   - `src/ui/core/appStateStore.ts` (lignes 1–105 et 2245–2320) ;
   - `src/ui/core/formDraftPersistenceUi.ts` (lignes 48–60, 194–270, 495–533).

FICHIERS CIBLES
▸ 1) src/ui/core/appStateStore.ts (`⚠`)
▸ 2) src/ui/core/formDraftPersistenceUi.ts

SPÉCIFICATIONS EXACTES
1. Dans `src/ui/core/appStateStore.ts` :
   • Importer `normalizeCalendarTransferConfig` et `DEFAULT_CALENDAR_TRANSFER_CONFIG` depuis `../../logic.ts`.
   • Dans `INITIAL_PARAMETRES` (vérifier par `grep -n "INITIAL_PARAMETRES"`), initialiser `calendar_transfer_config: { ...DEFAULT_CALENDAR_TRANSFER_CONFIG, savedRecipientPresets: [] }`.
   • Dans `applyAgendaRecordToAppState` (lignes ~2253–2310), ajouter :
     `calendar_transfer_config: normalizeCalendarTransferConfig(rawParams.calendar_transfer_config),`
     afin de garantir qu'aucun chargement d'ancien agenda ou fusion multi-appareils n'écrase la configuration ni les listes enregistrées par `undefined` ou `null`.
2. Dans `src/ui/core/formDraftPersistenceUi.ts` :
   • Étendre `PersonFormDraftPayload` (lignes 48–55) avec `email?: string;` (optionnel pour 100 % rétrocompatibilité avec un brouillon déjà stocké avant mise à jour).
   • Dans `captureCurrentPersonFormPayload()` (lignes 194–206) : lire `email: readInputValue('personne-form-email')`.
   • Dans `buildComparablePersonDraftSignature()` (lignes 208–217) : inclure `email: payload.email || ''`.
   • Dans `captureAndPersistPersonDraftNow()` (lignes 255–260) : inclure `!String(payload.email || '').trim()` dans la condition `isBlankNewPerson`.
   • Dans `restorePendingFormDraftsAfterBoot()` (lignes 509–516) : restaurer `writeInputValue('personne-form-email', p.email || '');`.

CAS LIMITES EXPLICITES
• Ancien brouillon `PersonFormDraftPayload` persisté en IndexedDB sans propriété `email` ➔ restauré sans `undefined` dans l'input et sans exception.
• Ancien agenda sans `calendar_transfer_config` ➔ normalisé proprement avec `savedRecipientPresets: []`.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:ui

CHECKLIST D'ACCEPTATION
[ ] `AppState.parametres.calendar_transfer_config` normalisé et préservé au chargement sans fuite `undefined`/`null`.
[ ] Champ `personne-form-email` capturé, comparé et restauré dans `formDraftPersistenceUi.ts`.
[ ] Zéro violation DAG ; `npm run lint` et `npm run test:ui` passent.
````

---

## Prompt 4 : Étape 4/7 — Annuaire HTML & Contrôleur (`Lot A` 2/2) : Champ `Email` dans `#modal-personnes`

````
MISSION (ÉTAPE 4/7 — ANNUAIRE DES PERSONNES : index.html + settingsAndRefTablesModal.ts `⚠`)
Mode IA recommandé : Défaut — Périmètre strict : `index.html` (section `#modal-personnes` uniquement) + `src/ui/modals/settingsAndRefTablesModal.ts` (seul `⚠`). Ne modifier aucune autre modale ni `printAndSpreadsheetUi.ts` dans cette étape.

OBLIGATIONS PRÉALABLES
1. Lire `/regles-evolutions/REGLES_UI.md` et `/REGLES_PROJET.md`.
2. Lire uniquement :
   - `index.html` lignes 1015–1087 (`#modal-personnes`) ;
   - `src/ui/modals/settingsAndRefTablesModal.ts` lignes 520–580, 670–736 et 2414–2425.

FICHIERS CIBLES
▸ 1) index.html
▸ 2) src/ui/modals/settingsAndRefTablesModal.ts (`⚠`)

SPÉCIFICATIONS EXACTES
1. Dans `index.html` (`#modal-personnes`, lignes 1015–1087) :
   • Ajouter le champ `<input type="email" id="personne-form-email" class="form-input" placeholder="exemple@domaine.fr" autocomplete="email" />` avec son `<label class="form-label" for="personne-form-email">Email</label>` proprement aligné dans `#form-personne` (ex. juste avant « Médias (max 3) »).
   • Dans le tableau `#modal-personnes table thead tr` (lignes 1070–1077), ajouter `<th style="padding: 4px;">Email</th>` (entre `Entreprise` et `Rôle`, ou juste après `Rôle`).
2. Dans `src/ui/modals/settingsAndRefTablesModal.ts` :
   • Dans `renderPersonnesTable()` (lignes 527–540) : ajouter la cellule `<td>` correspondante affichant `escapeHtml(p.email || '—')` (ou lien sobre/texte lisible sans débordement, `word-break: break-word`).
   • Dans le handler `.btn-edit-p` (lignes 556–577) : lire `const emailInp = document.getElementById('personne-form-email') as HTMLInputElement | null;` et assigner `if (emailInp) emailInp.value = p.email || '';`.
   • Dans `handlePersonneFormSubmit()` (lignes 670–736) :
     - Lire `const rawEmail = emailInp?.value?.trim() || '';`
     - Si `rawEmail` est non vide et ne respecte pas le format email basique (`!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail)`), afficher un `showToast("Format d'adresse email invalide.", 'warning')` et interrompre la soumission (avec `emailInp?.focus()`, sans `window.alert`) — tout en laissant la saisie vide totalement facultative !
     - Inclure `email: rawEmail` dans `pData`.
     - S'assurer que le reset du formulaire remet bien `#personne-form-email` à `''` (y compris sur `#btn-cancel-personne`, lignes 2415–2423).

CAS LIMITES EXPLICITES
• Champ Email laissé vide ➔ autorisé (beaucoup de contacts de l'Annuaire peuvent rester sans email).
• Adresse invalide saisie (`jean@`) ➔ toast clair + focus sur le champ sans effacer les autres saisies déjà remplies.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:ui

CHECKLIST D'ACCEPTATION
[ ] `#personne-form-email` présent dans `#modal-personnes`, éditable, validé doucement si non vide et sauvegardé sur `Personne`.
[ ] Colonne Email visible dans le tableau des acteurs sans décalage de colonnes (`thead`/`tbody`).
[ ] `index.html` reste < 2 700 lignes ; `npm run lint` et `npm run test:ui` passent.
````

---

## Prompt 5 : Étape 5/7 — UI Core (`Lot A` Impression + `Lot B` Icône `73B`)

````
MISSION (ÉTAPE 5/7 — COUCHE UI CORE : printAndSpreadsheetUi.ts `⚠` + clay3dIcons.ts)
Mode IA recommandé : Défaut — Périmètre strict : 1 seule couche (`src/ui/core/`), 2 fichiers uniquement (`printAndSpreadsheetUi.ts` seul `⚠` + `clay3dIcons.ts` 481 l.). Ne toucher ni à `index.html` ni aux modales.

OBLIGATIONS PRÉALABLES
1. Lire `/regles-evolutions/REGLES_UI.md §1–§2` et vérifier l'interdiction absolue d'écrire `<script` en littéral dans les `.ts`.
2. Lire uniquement :
   - `src/ui/core/printAndSpreadsheetUi.ts` lignes 854–892 (`generatePersonFicheInnerHtml`) ;
   - `src/ui/core/clay3dIcons.ts` lignes 1–105 et 425–482.

FICHIERS CIBLES
▸ 1) src/ui/core/printAndSpreadsheetUi.ts (`⚠`)
▸ 2) src/ui/core/clay3dIcons.ts

SPÉCIFICATIONS EXACTES
1. Dans `src/ui/core/printAndSpreadsheetUi.ts` (`generatePersonFicheInnerHtml`, lignes 854–889) :
   • Si `person.email && person.email.trim()` est renseigné, afficher proprement `<strong>Email :</strong> ${escapeHtml(person.email.trim())}` dans la fiche imprimable d'acteur (sinon afficher `—` ou ne rien ajouter d'encombrant). Vérifier par `grep -n "email" src/excelSync.ts src/zipLocalSync.ts` que l'export existant conserve déjà `person.email` (sans casser le schéma).
2. Dans `src/ui/core/clay3dIcons.ts` :
   • Ajouter `'73B'` à l'union `ClayIconCode` (ligne ~80).
   • Définir `'73B'` dans `CLAY_ICON_SPECS` avec un motif **bien distinct** de `'38B'` (Copier/Déplacer entre agendas) et de `'42B'` (Déplacer la date) :
     - fond `bg: 'teal'` ou `'cyan'`, accent `acc: 'amber'` ou `'blue'` ;
     - motif vectoriel satiné Clay 3D de **passerelle / export de fiche vers l'extérieur** : une fiche blanche/argentée épurée (sans grille calendrier, sans spirale, zéro emoji) accompagnée d'une grande flèche diagonale sortante bien lisible en haut à droite vers un cadre cible ouvert.
   • Mettre à jour le commentaire d'en-tête (`1B à 73B`).

CAS LIMITES EXPLICITES
• Aucune représentation de calendrier à spirales ou d'emoji dans l'icône `'73B'` (arbitrage utilisateur validé : icône dédiée de transfert de données bien distincte).
• Respect strict du style Clay 3D Satiné existant (`#clayWhite`, `#clayAcc_*`) sans `scale()` CSS.

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:ui

CHECKLIST D'ACCEPTATION
[ ] Fiche imprimable d'acteur affiche l'email lorsqu'il est présent.
[ ] Icône `'73B'` ajoutée dans `ClayIconCode` et `CLAY_ICON_SPECS`, visuellement distincte de `'38B'` et `'42B'`.
[ ] `npm run lint` et `npm run test:ui` passent à 100 %.
````

---

## Prompt 6 : Étape 6/7 — Modale Passerelle `.ics` (`Lot B`) : HTML, Contrôleur court & CSS

````
MISSION (ÉTAPE 6/7 — UI MODALE PASSERELLE .ics : index.html + calendarTransferModal.ts + 05-modals-forms-media.css)
Mode IA recommandé : Défaut — Périmètre strict : 3 fichiers (`index.html`, nouveau sous-module court `src/ui/modals/calendarTransferModal.ts` < 400 l., `src/styles/05-modals-forms-media.css`). ZÉRO fichier `⚠` dans cette étape ! Ne pas modifier `elementEditorAndMediaModal.ts` ni `listAndDailyViews.ts`.

OBLIGATIONS PRÉALABLES
1. Lire `/regles-evolutions/REGLES_UI.md` intégralement :
   - Zéro bouton grisé/inactif (`§1.3`) ;
   - Zéro effet `scale()` (`§1.4`) ;
   - Cibles tactiles `>= 44×44 px` ;
   - Modale standard avec bouton croix `×` `44B` `.modal-close-btn` (`§3`), fermeture Échap + clic extérieur ;
   - Zéro `window.alert`/`window.confirm`/`window.open` ;
   - Vocabulaire « élément / sous-élément » uniquement ;
   - Zéro sous-chaîne `<script` dans le `.ts` ;
   - `index.html` doit rester impérativement sous `2 700` lignes (actuel ~2 590 l. : garder les ajouts HTML concis <= 65 lignes au total !).
2. Lire :
   - `index.html` lignes 165–180 (`#selection-action-bar`) et 995–1007 (`#modal-element` footer) ;
   - `src/styles/05-modals-forms-media.css` lignes 3850–3878.

FICHIERS CIBLES
▸ 1) index.html
▸ 2) Créer src/ui/modals/calendarTransferModal.ts (< 400 lignes)
▸ 3) src/styles/05-modals-forms-media.css

SPÉCIFICATIONS EXACTES
1. Dans `index.html` (ajouts concis <= 65 lignes, total < 2 700 l.) :
   • Dans `#selection-action-bar .selection-actions-right` (NOT dans `#modal-bulk-edit` !), ajouter un bouton **icône seule (zéro texte visible)** `#btn-bulk-calendar-transfer` (`class="btn btn-sm btn-secondary menu-reorder-item btn-icon-only"`, `data-menu-item-id="sel-cal-ics"`, `title="Transférer la sélection vers un agenda externe (.ics)"`, `aria-label="Transférer la sélection vers un agenda externe (.ics)"`) contenant le SVG inline de l'icône Clay 3D `73B`.
   • Dans le pied gauche de `#modal-element` (lignes 996–1001, à côté de `#btn-transfer-element-modal`), ajouter un bouton **icône seule (zéro texte visible)** `#btn-element-calendar-transfer` (`class="btn btn-secondary btn-icon-only"`, `title="Transférer cet élément vers un agenda externe (.ics)"`, `aria-label="Transférer cet élément vers un agenda externe (.ics)"`) contenant l'icône `73B`.
   • Ajouter la modale `#modal-calendar-transfer` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="modal-calendar-transfer-title"`) comprenant :
     - En-tête standard avec titre `Transférer vers un agenda (.ics)` et bouton croix `×` `44B` `.modal-close-btn` (`data-close-modal="modal-calendar-transfer"`).
     - Résumé compact `#cal-transfer-summary` + bloc conditionnel `#cal-transfer-undated-box` (`Ignorer les éléments sans date` par défaut vs `Utiliser une date de repli` + `<input type="date" id="cal-transfer-fallback-date">`).
     - Deux cases à cocher séparées (**TOUTES DEUX DÉCOCHÉES PAR DÉFAUT** — aucun attribut `checked`) :
       * `<input type="checkbox" id="cal-transfer-include-desc">` *Inclure la description*
       * `<input type="checkbox" id="cal-transfer-include-notes">` *Inclure les notes de suivi*
     - Zone optionnelle « Destinataires / Autres agendas » :
       * Sélecteur `#cal-transfer-preset-select` (« Listes enregistrées ») + boutons compacts « Enregistrer / Mettre à jour », « Renommer », « Supprimer » (sans `window.prompt`/`window.confirm` : petit panneau inline de nommage/suppression dans la modale si utilisé !).
       * Liste `#cal-transfer-annuaire-list` (cases à cocher des contacts Annuaire ayant un email + mention discrète du nombre éventuel de contacts sans email).
       * Champ texte `#cal-transfer-free-emails` pour plusieurs emails libres séparés par un espace (`placeholder="nom@exemple.fr autre@exemple.fr"`).
     - Zone d'aide discrète `#cal-transfer-hint` (rappel hors-ligne + import Google Calendar / Apple / Outlook).
     - Pied de modale avec bouton `Fermer` (`data-close-modal="modal-calendar-transfer"`) et **strictement 2 boutons de sortie** :
       1. `#btn-cal-transfer-download` : **Télécharger le fichier (.ics)** *(bouton principal `btn-primary`, toujours visible)* ;
       2. `#btn-cal-transfer-share` : **Partager le fichier (.ics)** *(bouton secondaire `btn-secondary`, masqué par défaut et affiché uniquement si `canNativeShareIcsFile()` est vrai)*.
2. Dans `src/ui/modals/calendarTransferModal.ts` (< 400 lignes) :
   • Importer uniquement depuis `../../logic.ts`, `../core/appStateStore.ts`, `../views/listAndDailyViews.ts` (`getSelectedElementsForBulkActionLocal`) et `./modalManager.ts` (`openModal`, `closeModal`) — zéro cycle DAG !
   • `openCalendarTransferModalForElements(elements, contextLabel?)` : réinitialise systématiquement les deux cases description/notes à `false` (`checked = false`), affiche le résumé et le bloc sans date si applicable, peuple les presets et les contacts Annuaire avec email, détecte `navigator.canShare?.({ files: [new File(['BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'], 'test.ics', { type: 'text/calendar' })] })` pour afficher/masquer `#btn-cal-transfer-share`.
   • `openCalendarTransferModalFromElementEditor()` : lit directement les champs courants `#element-form-titre`, `#element-form-date`, `#element-form-desc`, `#element-form-notes`, `#element-form-id` (afin que même un élément non encore sauvegardé ou fraîchement modifié fonctionne sans toucher à `elementEditorAndMediaModal.ts` `⚠` !). Si le titre est vide, affiche un toast doux et bloque l'ouverture.
   • `bindCalendarTransferModalEvents()` : branche `#btn-bulk-calendar-transfer` (via `getSelectedElementsForBulkActionLocal()`), `#btn-element-calendar-transfer`, les actions presets (persistées via `saveStateToStorage()` dans `AppState.parametres.calendar_transfer_config`), le téléchargement Blob `.ics` (`text/calendar;charset=utf-8`) et `navigator.share({ files: [icsFile], title })` avec gestion propre de `AbortError`.
   • Zéro lien `mailto:`, zéro écriture SAF, zéro copier-coller texte brut.
3. Dans `src/styles/05-modals-forms-media.css` :
   • Garantir que `.btn-icon-only` (`#btn-bulk-calendar-transfer`, `#btn-element-calendar-transfer`) respecte `min-width: 44px; min-height: 44px; padding: 4px; display: inline-flex; align-items: center; justify-content: center; transform: none !important;` et styliser sobrement `#modal-calendar-transfer` (listes scrollables, champs, panneau inline preset) avec contrastes WCAG AA sur les 4 thèmes (`dark`, `light`, `forest`, `leger`).

VÉRIFICATION TECHNIQUE OBLIGATOIRE (ORDRE STRICT)
1. npm run lint
2. npm run test:ui

CHECKLIST D'ACCEPTATION
[ ] Boutons `#btn-bulk-calendar-transfer` et `#btn-element-calendar-transfer` strictement icône-seul (`73B`, `>= 44×44 px`, infobulle, zéro texte).
[ ] `#modal-calendar-transfer` : 2 cases description/notes décochées par défaut, multi-emails libres + Annuaire + presets enregistrés, uniquement Télécharger + Partager conditionnel.
[ ] `index.html` < 2 700 lignes ; `calendarTransferModal.ts` < 400 lignes ; zéro `<script` dans le `.ts`.
[ ] `npm run lint` et `npm run test:ui` passent.
````

---

## Prompt 7 : Étape 7/7 — Câblage `bootstrapApp.ts`, Tests d'Audit UI, `ARCHITECTURE_MAP.md` & Recette Finale

````
MISSION (ÉTAPE 7/7 — CÂBLAGE FINAL, AUDIT UI/TESTS, CARTOGRAPHIE & RECETTE COMPLÈTE DU LOT)
Mode IA recommandé : Défaut — Périmètre strict : `src/ui/bootstrapApp.ts` (< 600 l.), `src/__tests__/standaloneBundleAndUiAudit.test.ts` (< 5 000 l.) et `/ARCHITECTURE_MAP.md` (strictement entre 35 et 120 lignes). Ne pas incrémenter `APP_VERSION` (`v1.8.0.8` inchangée sauf demande explicite).

OBLIGATIONS PRÉALABLES
1. Lire `/REGLES_PROJET.md` (§2.2 plafonds + §4 vérifications finales).
2. Inspecter :
   - `src/ui/bootstrapApp.ts` (lignes 1–135 et 520–592 — attention : actuellement à 591 lignes / plafond `< 600` ! Regrouper 2 ou 3 imports multi-lignes existants sur moins de lignes pour libérer >= 15 lignes de marge sûre avant d'ajouter l'import + l'appel `bindCalendarTransferModalEvents()`);
   - les dernières lignes de `src/__tests__/standaloneBundleAndUiAudit.test.ts` (lignes 4780–4845 — plafond `< 5 000` l.) ;
   - `/ARCHITECTURE_MAP.md` intégral (71 lignes / plafond `<= 120` l.).

FICHIERS CIBLES
▸ 1) src/ui/bootstrapApp.ts (< 600 lignes impératif)
▸ 2) src/__tests__/standaloneBundleAndUiAudit.test.ts (< 5 000 lignes impératif)
▸ 3) /ARCHITECTURE_MAP.md (<= 120 lignes impératif)

SPÉCIFICATIONS EXACTES
1. `src/ui/bootstrapApp.ts` :
   • Importer `bindCalendarTransferModalEvents` depuis `./modals/calendarTransferModal.ts`.
   • Appeler `bindCalendarTransferModalEvents();` au même endroit que les autres modales dans `initApp()`.
   • Compacter légèrement les imports multi-lignes existants si nécessaire afin de rester confortablement sous `600` lignes (ex. ~575–585 lignes).
2. `src/__tests__/standaloneBundleAndUiAudit.test.ts` :
   • Ajouter un test d'audit UI vérifiant dans `index.html` et les styles :
     - présence de `#personne-form-email` et de l'en-tête `Email` dans `#modal-personnes` ;
     - présence de `#btn-bulk-calendar-transfer` (dans `#selection-action-bar`) et `#btn-element-calendar-transfer` (dans `#modal-element`), utilisant tous deux `data-clay-icon="73B"`, avec attributs `title` et `aria-label` et **aucun texte visible** à l'intérieur du `<button>` hors SVG ;
     - présence de `#modal-calendar-transfer` avec croix `×` `.modal-close-btn`, cases `#cal-transfer-include-desc` et `#cal-transfer-include-notes` **décochées par défaut** (sans attribut `checked`), bloc presets, `#btn-cal-transfer-download` et `#btn-cal-transfer-share`, et **zéro** lien `mailto:` ;
     - respect de l'absence de `scale(` sur les nouveaux sélecteurs CSS et de la conservation de `AppState.parametres.calendar_transfer_config` dans `applyAgendaRecordToAppState`.
3. `/ARCHITECTURE_MAP.md` :
   • Mettre à jour la ligne de `clay3dIcons.ts` (`1B`–`73B`) et mentionner `src/domain/calendarTransferGateway.ts` ainsi que `src/ui/modals/calendarTransferModal.ts` dans la table d'orientation, en conservant le fichier strictement entre `35` et `120` lignes.

VÉRIFICATION TECHNIQUE FINALE OBLIGATOIRE (ORDRE STRICT — FIN DE LOT COMPLET)
1. npm run lint
2. npm test
3. npm run build && npm run test:bundle

CHECKLIST D'ACCEPTATION FINALE
[ ] `npm run lint` (`tsc --noEmit`) : 0 erreur.
[ ] `npm test` (incluant `architectureGuard.test.ts` — DAG acyclique + tous plafonds de lignes dont `bootstrapApp.ts < 600`, `logic.ts < 500`, `index.html < 2 700`) : 100 % vert.
[ ] `npm run build && npm run test:bundle` : PWA hors-ligne et chemins relatifs `./` valides, zéro balise `<script` parasite.
[ ] Compte-rendu final conforme à `/REGLES_PROJET.md §4` avec `Version : v1.8.0.8 (inchangée)` et message de commit prêt à copier-coller.
````

---

# Section 2 — Séquence en attente (À reprendre après validation complète du Lot Passerelle `.ics`)

> **État d'avancement constaté sur le dépôt (`v1.8.0.8`) :** Les **Étapes `1/11` à `4/11`** (couche Domaine pur `modulesAndStates.ts`, `referenceTablesAndSchema.ts`, `recurrenceEngine.ts`, `filtersSearchAndSort.ts`) sont **déjà intégrées**. Une fois la **Section 1 (`1/7`–`7/7`)** terminée et validée, enchaîner directement avec les **Étapes `5/11` à `11/11`** ci-dessous.

## Prompt 5/11 : Étape 5/11 — Couche Stockage & Exports : Préservation rétrocompatible de `etats`, `etatId` et `enabled_modules`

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

## Prompt 6/11 : Étape 6/11 — Couche UI Core : État réactif `AppState` & Helpers de cycle de vie du module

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

## Prompt 7/11 : Étape 7/11 — HTML & Nouveaux Contrôleurs Courts : « Sélection de modules » & « Gestion des États »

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

## Prompt 8/11 : Étape 8/11 — Modales Paramètres & Menu Principal (`settingsAndRefTablesModal.ts` + `mainMenuAndPrintModals.ts`)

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

## Prompt 9/11 : Étape 9/11 — Modale Éditeur d'Élément & Actions en Lot (`elementEditorAndMediaModal.ts`)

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

## Prompt 10/11 : Étape 10/11 — UI Vues & Styles : Badge d'État juste à gauche du badge de Statut

````
MISSION (ÉTAPE 10/11 — VUES PRINCIPALES & FEUILLES DE STYLES)
Mode IA recommandé : Défaut — Périmètre strict : `src/ui/views/listAndDailyViews.ts` (seul `⚠`), `src/ui/views/surgicalAndProgressiveView.ts` (< 1 200 l.) et `src/styles/05-modals-forms-media.css`.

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

## Prompt 11/11 : Étape 11/11 — Câblage `bootstrapApp.ts`, Impressions/Tableurs & Recette Finale Complète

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
