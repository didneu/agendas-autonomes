# Plan d'Exécution en 2 Prompts Séquentiels — Connexion Microsoft OneDrive & Partage de Répertoires entre Collègues (OneDrive + Google Drive)

> **Mode d'emploi :** Copiez-collez d'abord le **Prompt 1** dans une nouvelle fenêtre de chat, attendez sa validation complète (tests stockage et domaine au vert, sans changement de version), puis envoyez le **Prompt 2** (dans la même fenêtre ou une nouvelle fenêtre) qui réalisera l'interface dédiée, les tests finaux, le versionnage unique (`+1`) et la génération du fichier HTML autonome.

---

## Prompt 1 : Lot 1 / 2 — Moteur OAuth 2.0 + PKCE Microsoft OneDrive, Adaptation Microsoft Graph (> 4 Mo) et Dossiers Partagés entre Collègues (OneDrive & Google Drive)

````
CONTEXTE OBLIGATOIRE ET REGLES DE LOT INTERMEDIAIRE (LOT 1 / 2 — COUCHE STOCKAGE)
=================================================================================

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute analyse ou modification, lis intégralement `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`.
  • Respecte strictement l'architecture orientée sans cycle DAG (`src/domain/ -> src/storage/ -> src/ui/core/ -> src/ui/views/ -> src/ui/modals/ -> src/ui/bootstrapApp.ts -> src/appEntry.ts`), le vocabulaire métier exclusif « élément / sous-élément » (jamais « tâche / sous-tâche »), l'autonomie 100 % hors-ligne (zéro CDN externe, zéro sous-chaîne littérale `<script` dans `src/**/*.ts`), la rétrocompatibilité 100 % descendante et tous les plafonds de `src/__tests__/architectureGuard.test.ts`.
  • Attention aux plafonds proches actuels :
    - `src/storageEngine.ts` doit rester strictement `< 500` lignes.
    - `src/__tests__/storageConnection.test.ts` est déjà à ~4 934 lignes (plafond strict `< 5 000` lignes) : place donc les nouveaux tests unitaires de ce lot dans un fichier existant disposant d'une large marge (ex. `src/__tests__/storageIoAndSync.test.ts` ou `src/__tests__/masterSpecFeatures.test.ts`) en vérifiant que chaque fichier `src/__tests__/*.test.ts` reste strictement `< 5 000` lignes.

▸ INTERDICTION STRICTE DE LOT INTERMEDIAIRE (LOT 1 / 2) :
  • Ne modifie PAS encore `index.html` ni les modales UI (`src/ui/modals/*`) dans ce Lot 1.
  • N'exécute PAS `npm run bump-version`, n'incrémente PAS `APP_VERSION` et ne génère PAS le livrable HTML autonome final (opérations réservées exclusivement à la fin du Prompt 2).

1. PERIMETRE TECHNIQUE DU LOT 1 (STOCKAGE, AUTHENTIFICATION PKCE & DOSSIERS PARTAGES)
=====================================================================================

▸ FICHIERS CIBLES A CREER OU METTRE A JOUR :
  • Nouveau module dédié : `src/storage/connection/oneDriveAccountSession.ts` (symétrique à `src/storage/connection/googleDriveAccountSession.ts`).
  • Types & Sessions : `src/storage/connection/storageTypesAndSession.ts`.
  • Adaptateur Cloud REST (Google Drive v3 & Microsoft Graph v1.0) : `src/storage/ioAndSync/cloudRestAdapter.ts`.
  • Moteur de synchronisation, façades & contrôleur : `src/storage/ioAndSync/storageSyncEngine.ts`, `src/storageEngine.ts`, `src/standaloneBridge.ts`, `src/storageModeController.ts`.
  • Documentation d'architecture : mise à jour concise de `ARCHITECTURE_MAP.md` (maintenir impérativement entre 35 et 120 lignes incluses).

2. SPECIFICATIONS DETAILLEES A METTRE EN OEUVRE
===============================================

▸ 2.1. AUTHENTIFICATION MICROSOFT ONEDRIVE 100 % NAVIGATEUR (OAUTH 2.0 + PKCE SPA, ZERO SERVEUR) :
  • Dans `src/storage/connection/oneDriveAccountSession.ts`, implémente le flux complet Microsoft Identity Platform v2.0 pour *Single-Page Application (SPA)* sans aucun `client_secret` ni serveur intermédiaire :
    - Endpoints officiels `/common/` (compatibles à la fois avec les comptes **Microsoft personnels** `@outlook.com`/`@hotmail.com`/`@live.com` et les comptes **professionnels Microsoft 365 / Entra ID**) :
      - Autorisation : `https://login.microsoftonline.com/common/oauth2/v2.0/authorize`
      - Échange & Rafraîchissement CORS : `https://login.microsoftonline.com/common/oauth2/v2.0/token`
    - Permissions déléguées (`scope`) : `openid profile email User.Read offline_access Files.ReadWrite.All` (en mode délégué Microsoft, `Files.ReadWrite.All` limite strictement l'accès aux fichiers de l'utilisateur connecté ET aux dossiers que ses collègues ont explicitement partagés avec lui).
    - Flux **Authorization Code + PKCE (`code_challenge_method=S256`)** :
      - Ouverture directe de l'URL Microsoft dans une popup (`window.open` déclenché sur geste utilisateur pour fonctionner y compris dans une iframe telle qu'AI Studio Preview), avec `redirect_uri = ${window.location.origin}${window.location.pathname}` et `response_mode=query` (ou fragment géré proprement), relais immédiat par `window.opener.postMessage` + fermeture auto de la popup, et repli par redirection pleine page sur navigateur mobile autonome hors iframe.
      - Échange `POST /token` (`grant_type=authorization_code`, `client_id`, `code`, `redirect_uri`, `code_verifier`) récupérant `access_token`, `refresh_token` et `expires_in`.
      - Rafraîchissement silencieux natif sans cookies tiers via `POST /token` (`grant_type=refresh_token`, `client_id`, `refresh_token`, `scope`), avec mise à jour automatique du nouveau `refresh_token` glissant renvoyé par Microsoft et déduplication des appels concurrents.
      - Configuration du `Client ID` : lecture de `VITE_ONEDRIVE_CLIENT_ID` si défini, surchargeable par un `clientId` saisi par l'utilisateur et mémorisé dans les métadonnées de session, plus support d'un jeton d'accès collé manuellement pour l'usage en fichier `.html` local (`file:`).
    - Vérification d'identité du compte Microsoft (`fetchOneDriveAccountIdentity`) via `https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName` (avec repli sur `/v1.0/me/drive?$select=id,driveType,owner` si `mail` est vide sur certains comptes personnels).

▸ 2.2. CLOISONNEMENT STRICT ET CHIFFREMENT AES-GCM DES SESSIONS ONEDRIVE (`OneDriveSessionManager`) :
  • Crée `OneDriveSessionManager` sur le modèle éprouvé de `GoogleDriveSessionManager`, mais avec ses propres préfixes `IndexedDB` dédiés (`onedrive_aes_key_v1:`, `onedrive_token_enc_v1:`, `onedrive_session_meta_v1:`, `onedrive_active_profile_v1`, `onedrive_pending_oauth_state_v1`) afin qu'un utilisateur puisse configurer Google Drive ET Microsoft OneDrive sur le même navigateur sans aucune collision ni écrasement.
  • Chiffre en **AES-GCM 256 bits** (`CryptoKey` non extractible dans `IndexedDB`) l'objet jeton complet (`accessToken`, `refreshToken`, `tokenExpiresAt`, `savedAtIso`).
  • Garantit l'isolation automatique des profils (`deriveIsolatedOneDriveProfileIdForAccount`) lorsqu'un second compte Microsoft distinct se connecte, et la purge immédiate en mémoire vive lors d'une déconnexion ou d'un changement de profil, tout en préservant les données locales hors-ligne.

▸ 2.3. ADAPTATION AUX EXIGENCES TECHNIQUES MICROSOFT GRAPH v1.0 DANS `CloudRestStorageAdapter` :
  • Limite des 4 Mo sur OneDrive — Envoi fragmenté résiliable (`createUploadSession`) obligatoire :
    - Au-delà de `3 800 000` octets (~3,8 Mo), `PUT .../content` échoue sur Microsoft Graph (`HTTP 413`). Implémente une méthode générique `uploadOneDriveLargePayloadViaSession(createSessionUrl, bytes, mimeType)` utilisée automatiquement dès que `bytes.byteLength > 3_800_000` pour `writeJson`, `writeBackupZip`, `writeMediaBlob` et `writeOpsLog` :
      - `POST ...:/createUploadSession` avec `{"item": {"@microsoft.graph.conflictBehavior": "replace"}}`
      - Envoi séquentiel des tranches par multiples exacts de 320 KiB (`3_276_800` octets = 10 × 320 KiB) avec en-têtes `Content-Length` et `Content-Range: bytes start-end/total` (sans en-tête `Authorization: Bearer` sur l' `uploadUrl` pré-signée Microsoft afin d'éviter tout rejet CORS/401 sur Azure Blob), avec jusqu'à 2 réessais sur erreur réseau transitoire ou `5xx`.
  • Pagination `@odata.nextLink` :
    - Dans toutes les opérations OneDrive listant `:/children` (`peekRemoteFileChanges`, `listBackups`, `listMediaFiles`), suis systématiquement `@odata.nextLink` jusqu'à épuisement des pages (avec garde-fou ex. max 25 pages) pour ne jamais tronquer un répertoire contenant plus de 200 éléments/médias/sauvegardes.
  • Résilience `HTTP 429` (throttling) et `HTTP 423 Locked` (verrou de synchro OneDrive Desktop) :
    - Dans `cloudFetch`, intercepte `HTTP 429` et `HTTP 423` (jusqu'à 2 réessais bornés en respectant l'en-tête `Retry-After` plafonné à 5 s, ou un délai court exponentiel `600 ms / 1 500 ms`) avant de lever une erreur explicite.

▸ 2.4. PARTAGE D'UN MEME REPERTOIRE DE DONNEES ENTRE COLLEGUES (ONEDRIVE ET GOOGLE DRIVE) :
  • Sur **Microsoft OneDrive** (`provider === 'onedrive'`) :
    - Ajoute la résolution transparente d'une cible racine OneDrive (`OneDriveResolvedRootTarget` : soit `{ kind: 'meRootPath', folderName }`, soit `{ kind: 'driveItem', driveId, itemId, folderName, isShared: boolean }`) mise en cache dans l'adaptateur et dans les métadonnées de session :
      1. Si l'utilisateur saisit un identifiant explicite de dossier partagé (`driveId!itemId` ou URL de dossier OneDrive contenant `resid=`/`id=`), résous directement ce dossier.
      2. Sinon, interroge `/me/drive/root:/<folderName>?$select=id,name,folder,remoteItem,parentReference` :
         - Si l'élément existe et possède `remoteItem` (cas d'un dossier partagé par un collègue sur lequel l'utilisateur a cliqué *« Ajouter un raccourci à Mes fichiers »*), extrais `remoteItem.parentReference.driveId` et `remoteItem.id` !
         - Si l'élément est un dossier natif (`folder`), utilise-le normalement.
      3. Si absent de `/me/drive/root`, interroge `/me/drive/sharedWithMe?$select=id,name,folder,remoteItem` pour vérifier si un collègue a partagé un dossier portant exactement le nom demandé (`<folderName>`, ou repli `MesAgendasAutonomes` / `MesAgendas` si nom par défaut) : s'il existe, extrais `remoteItem.parentReference.driveId` + `remoteItem.id` (au lieu de créer à tort un dossier vide homonyme dans le Drive personnel du collègue !).
      4. Si aucun dossier personnel ni partagé n'existe, crée le dossier dans `/me/drive/root/children`.
    - Adapte toutes les constructions d'URL OneDrive de `CloudRestStorageAdapter` (`getOneDrivePathUrlAsync`, création des sous-dossiers `backups` et `medias`, lecture/écriture/suppression/stat JSON, `createUploadSession`, `backups/*.zip`, `medias/*`, `.ops.json` et doublons de conflit) pour fonctionner de façon 100 % transparente via `/drives/${driveId}/items/${rootItemId}:/${subPath}...` (et `/drives/${driveId}/items/${rootItemId}/children`) dès qu'une cible `driveId + itemId` (personnelle ou partagée par un collègue) est résolue.
  • Sur **Google Drive** (`provider === 'gdrive'`) :
    - Mets à niveau `findExistingGDriveFolder` et `ensureGDriveRootFolder` dans `CloudRestStorageAdapter` (sans modifier `GOOGLE_DRIVE_OAUTH_SCOPE`, qui vaut déjà `https://www.googleapis.com/auth/drive`) :
      1. Permets aussi de renseigner directement un ID de dossier Google Drive (ou une URL `https://drive.google.com/drive/folders/<ID>`) dans `rootFolderName` : si détecté, vérifie le dossier via `GET /drive/v3/files/<ID>?fields=id,name,mimeType,trashed&supportsAllDrives=true` et utilise directement cet ID.
      2. Lors de la recherche par nom dans `'root' in parents` : accepte à la fois `mimeType = 'application/vnd.google-apps.folder'` ET les **raccourcis Google Drive** (`mimeType = 'application/vnd.google-apps.shortcut'`) en demandant `fields=files(id,name,mimeType,modifiedTime,shortcutDetails(targetId,targetMimeType))` et `supportsAllDrives=true&includeItemsFromAllDrives=true` ; si un raccourci pointe vers `targetMimeType === 'application/vnd.google-apps.folder'`, résous `shortcutDetails.targetId` !
      3. Si aucun dossier ni raccourci portant ce nom n'est trouvé dans `'root' in parents`, recherche dans **« Partagés avec moi »** (`sharedWithMe = true and name = '<nom>' and mimeType = 'application/vnd.google-apps.folder' and trashed = false` avec `supportsAllDrives=true&includeItemsFromAllDrives=true`) avant de créer un nouveau dossier dans `'root'` ! Privilégie toujours le candidat contenant déjà `index_agendas.json` ou `agenda_*.json`.
      4. Ajoute `supportsAllDrives=true` et `includeItemsFromAllDrives=true` sur les requêtes Google Drive de lecture/écriture/recherche/création de fichiers et sous-dossiers dans `CloudRestStorageAdapter` pour garantir une compatibilité totale avec les dossiers partagés entre collègues.

▸ 2.5. INTEGRATION COMPLETE AU MOTEUR `StorageEngine` ET RECONNEXION AUTOMATIQUE :
  • Dans `src/storage/ioAndSync/storageSyncEngine.ts`, `src/storageEngine.ts`, `src/standaloneBridge.ts` et `src/storageModeController.ts` :
    - Expose `onedriveSessions: OneDriveSessionManager` et les méthodes publiques symétriques à Google Drive :
      `connectPersonalOneDrive(...)`, `reconnectPersonalOneDrive(...)`, `disconnectPersonalOneDrive(...)`, `switchOneDriveProfile(...)`, `getOneDriveSessionMeta()`, `consumePendingOneDriveOAuthRedirectIfAny()`.
    - Mémorise quel fournisseur Cloud (`'gdrive' | 'onedrive'`) a été activé en dernier afin qu'au redémarrage de l'application (`autoConnectAndSync` / restauration de session), `StorageEngine` restaure automatiquement le bon fournisseur (`gdrive` ou `onedrive`), rafraîchisse silencieusement son jeton (`refresh_token` OneDrive ou refresh Google Drive) et synchronise avec détection/fusion granulaire des conflits multi-utilisateurs (notamment lorsque deux collègues travaillent sur le même répertoire partagé !).

3. TESTS AUTOMATISES ET VALIDATION DU LOT 1
===========================================

  • Ajoute des tests unitaires complets et déterministes (via `fetch` mocké, zéro appel réseau réel) couvrant :
    1. Génération PKCE, échange de `code` OAuth2 Microsoft contre `access_token` + `refresh_token`, chiffrement AES-GCM dans `OneDriveSessionManager`, isolation entre comptes Microsoft et absence totale de collision avec `GoogleDriveSessionManager`.
    2. Rafraîchissement transparent du `refresh_token` OneDrive avant expiration et sur réponse `HTTP 401`.
    3. Bascule automatique sur `createUploadSession` par tranches de 3,2 Mo pour un fichier/archive > 3,8 Mo, suivi de `@odata.nextLink` sur plusieurs pages, et réessai automatique sur `HTTP 429` (`Retry-After`) / `HTTP 423`.
    4. Résolution d'un répertoire partagé par un collègue :
       - sur **OneDrive** (via raccourci `remoteItem` dans `/me/drive/root` et via `/me/drive/sharedWithMe` -> adressage `/drives/{driveId}/items/{itemId}` sans recréer de dossier vide),
       - sur **Google Drive** (via raccourci `application/vnd.google-apps.shortcut`, via `sharedWithMe = true` et via URL/ID de dossier partagé).
  • Exécute et vérifie le succès intégral de :
    `npm run test:storage`, `npm test`, `npm run lint` (`lint_applet`) et `tsx --test src/__tests__/architectureGuard.test.ts`.
  • Rappelle-toi : **NE PAS incrémenter `APP_VERSION` (`v1.8.0.0` reste inchangée à la fin de ce Lot 1)**.
````

---

## Prompt 2 : Lot 2 / 2 — Interface Onglet Dédié « Microsoft OneDrive », Aide `Client ID` Entra, Indicateurs d'En-tête, Tests Globaux, Versionnage (`+1`) et Livrable HTML Autonome

````
CONTEXTE OBLIGATOIRE ET CLOTURE FINALE (LOT 2 / 2 — INTERFACE UI, TESTS & LIVRABLE)
===================================================================================

▸ LECTURE PREALABLE ET INVARIANTS IMPERATIFS :
  • Avant toute analyse ou modification, lis intégralement `/REGLES_PROJET.md` et `/ARCHITECTURE_MAP.md`, puis inspecte le moteur Microsoft OneDrive et dossiers partagés implémenté au Lot 1 (`src/storage/connection/oneDriveAccountSession.ts`, `src/storage/ioAndSync/cloudRestAdapter.ts`, `src/storage/ioAndSync/storageSyncEngine.ts`, `src/storageEngine.ts`, `src/standaloneBridge.ts`).
  • Respecte strictement tous les invariants du projet :
    - Vocabulaire exclusif « élément / sous-élément » (jamais « tâche / sous-tâche »).
    - Zéro emoji corbeille `🗑️`, zéro effet `scale()` au survol/toucher sur les boutons/contrôles, zéro `window.alert` / `window.confirm` (modales maison avec bouton `×` en haut à droite).
    - Découplage strict entre `#btn-header-auth` (Connexion) et `#header-sync-badge` (Synchronisation).
    - Maintien strict du verrouillage grisé (`.is-untested-option-locked` + `disabled`) sur les modes non testés (`browser`, `php`, `webdav`), sur le Cadre 2 Coffre-fort (`#storage-vault-frame-2`) et sur les boutons Google Sheets verrouillés.
  • ATTENTION CRITIQUE AUX PLAFONDS DE LIGNES (`src/__tests__/architectureGuard.test.ts`) :
    - `index.html` est déjà à ~2 647 lignes pour un plafond strict `< 2 700` lignes (seulement ~52 lignes de marge !). Conçois donc un balisage HTML ultra-compact dans `index.html` (ou génère/hydrate dynamiquement les sous-blocs détaillés de l'onglet OneDrive et de l'aide `Client ID` depuis `src/ui/modals/storageVaultAndConflictModals.ts`) afin que `index.html` reste confortablement sous `2 690` lignes !
    - `src/ui/modals/storageVaultAndConflictModals.ts` doit rester `< 3 500` lignes.
    - Chaque fichier de test `src/__tests__/*.test.ts` doit rester `< 5 000` lignes.

1. PERIMETRE TECHNIQUE DU LOT 2 (UI, EN-TETE, CONFIGURATION & CLOTURE)
======================================================================

▸ FICHIERS CIBLES A METTRE A JOUR :
  • Déclaration HTML & variables d'exemple : `index.html`, `.env.example`.
  • Contrôleur de la modale Stockage : `src/ui/modals/storageVaultAndConflictModals.ts` (et styles associés dans `src/styles/05-modals-forms-media.css` si nécessaire, sans aucun `scale()`).
  • Gestionnaire d'indicateurs d'en-tête : `src/pwaManager.ts`.
  • Séquence de démarrage UI (consommation d'un éventuel retour OAuth OneDrive mobile/popup) : `src/ui/bootstrapApp.ts` (< 600 lignes) / `src/ui/core/persistenceAndSyncUi.ts`.
  • Suites de tests UI & Bundle : `src/__tests__/standaloneBundleAndUiAudit.test.ts` (vérifier `< 5 000` lignes) et `src/__tests__/masterSpecFeatures.test.ts`.

2. SPECIFICATIONS FONCTIONNELLES ET ERGONOMIQUES A METTRE EN OEUVRE
===================================================================

▸ 2.1. ONGLET DEDIE « MICROSOFT ONEDRIVE » DANS `#modal-storage-vault` (SYMETRIQUE A GOOGLE DRIVE) :
  • Dans la barre d'onglets `.storage-modes-tablist` de `#modal-storage-vault`, ajoute un onglet actif (non verrouillé) **« Microsoft OneDrive »** (`data-storage-mode-tab="onedrive"` ou sous-mode dédié pilotant `mode: 'cloud'` avec `provider: 'onedrive'`) juste à côté de l'onglet **« Google Drive »**, afin que l'utilisateur voie clairement côte à côte ses 3 modes opérationnels :
    1. **Dossier PC/Mac**
    2. **Google Drive**
    3. **Microsoft OneDrive**
    *(tout en laissant `Local Universel`, `Serveur PHP` et `Serveur WebDAV` verrouillés/grisés comme actuellement, sans casser aucun test existant de `standaloneBundleAndUiAudit.test.ts` qui vérifie `[data-storage-mode-tab="fsa"]`, `[data-storage-mode-tab="cloud"]`, etc.).*
  • Fournis dans le panneau **Microsoft OneDrive** exactement la même ergonomie claire et rassurante que pour Google Drive :
    1. **Carte d'état en temps réel (`#onedrive-connection-status-card`)** affichant :
       - *Compte Microsoft lié* (nom + e-mail ou « Non connecté »),
       - *Répertoire virtuel cible* (ex. `Mes-agendas_autonomes`, avec badge indiquant clairement s'il s'agit d'un **dossier personnel** ou d'un **dossier partagé par un collègue**),
       - *Dernière synchro réussie*,
       - *État courant* + bloc diagnostic sélectionnable et copiable (`user-select: text`) avec bouton *« Relancer l'authentification »* et *« Copier le diagnostic »* en cas d'expiration de session ou d'erreur.
    2. **Boutons d'action principaux** :
       - Bouton officiel **« Se connecter avec Microsoft »** (`#btn-onedrive-ms-signin`, icône vectorielle SVG inline des 4 carrés Microsoft `#F25022`, `#7FBA00`, `#00A4EF`, `#FFB900` — 100 % hors-ligne sans image externe),
       - Bouton **« Synchroniser maintenant »** (`#btn-onedrive-sync-now`),
       - Bouton **« Déconnecter le compte »** (`#btn-onedrive-disconnect`, avec confirmation propre précisant que les données locales restent intactes).
    3. **Champ « Répertoire virtuel (ou dossier partagé) »** (`Mes-agendas_autonomes` par défaut) + mention claire (aussi rappelée sur le panneau Google Drive) expliquant que pour travailler à plusieurs collègues sur les mêmes agendas, il suffit que le propriétaire partage ce dossier en modification avec son collègue sur OneDrive ou Google Drive : le collègue s'y connecte automatiquement avec le même nom de dossier (ou un raccourci / lien de dossier).
    4. **Configuration simple et guidée de l'identifiant d'application Microsoft (`Client ID`)** :
       - Si `VITE_ONEDRIVE_CLIENT_ID` n'est pas préconfiguré dans l'environnement et qu'aucun `Client ID` n'est encore enregistré localement, affiche directement un champ clair **« Identifiant d'application Microsoft (Client ID) »** (mémorisé automatiquement dès la saisie) accompagné d'un petit guide dépliable *« Comment obtenir gratuitement mon Client ID Microsoft en 2 minutes ? »* qui affiche avec un bouton **« Copier l'URL de redirection »** l'URI exacte courante (`${window.location.origin}${window.location.pathname}`) à coller sur `https://portal.azure.com` (*Inscriptions d'applications -> Nouvelle inscription -> Comptes personnels et organisationnels -> Plateforme : Application à page unique (SPA)*).
       - Si l'utilisateur clique sur *« Se connecter avec Microsoft »* sans `Client ID` renseigné, ouvre/mets en évidence ce champ avec un message d'aide clair au lieu d'une erreur brute.
    5. **Options avancées dépliables** :
       - *Profil local isolé* (`default` + bouton *Changer de profil*),
       - *Jeton d'accès OAuth2 manuel* pour utilisation exceptionnelle depuis un fichier `.html` ouvert en `file://`.
  • Documente `VITE_ONEDRIVE_CLIENT_ID=` (sans aucun secret) dans `.env.example`.

▸ 2.2. BANDEAU D'AUTORISATION, EN-TETE (`#btn-header-auth` / `#header-sync-badge`) ET BASCULE ENTRE MODES :
  • Mets à jour `src/pwaManager.ts` et `src/ui/modals/storageVaultAndConflictModals.ts` pour que :
    - `resolveStorageLocationDetails` et `formatHeaderAuthTooltip` exploitent `storageEngine.getOneDriveSessionMeta()` lorsque `cfg.cloud.provider === 'onedrive'` (affichage du compte Microsoft lié, du nom du dossier personnel ou partagé et du chemin Graph).
    - Le bouton *« Rétablir l'autorisation »* (`#btn-restore-storage-auth`, `#auth-renewal-banner` et la modale d'erreur au démarrage `#modal-startup-storage-error`) relance automatiquement `reconnectPersonalOneDrive` lorsque le mode actif est Microsoft OneDrive, ou `reconnectPersonalGoogleDrive` lorsque c'est Google Drive.
    - La bascule entre **Dossier PC/Mac**, **Google Drive** et **Microsoft OneDrive** fonctionne sans friction, en conservant en sécurité les sessions chiffrées de chaque fournisseur pour pouvoir revenir à l'un ou l'autre en 1 clic.

3. VERIFICATIONS EXHAUSTIVES, VERSIONNAGE UNIQUE (+1) ET LIVRABLE FINAL
=======================================================================

  • Ajoute les tests UI et d'audit statique/comportemental vérifiant :
    - La présence et l'accessibilité de l'onglet Microsoft OneDrive, du bouton SVG inline Microsoft, de la copie d'URI de redirection et du maintien strict des options verrouillées (`.is-untested-option-locked`),
    - Le respect de `index.html < 2 700` lignes et de tous les plafonds de `architectureGuard.test.ts`,
    - L'affichage exact des infobulles d'en-tête (`pwaManager.ts`) en mode OneDrive connecté / expiré / hors-ligne.
  • Une fois tous les développements et tests terminés :
    1. Exécute **une seule et unique fois** le versionnage automatique :
       `npm run bump-version && npm run check-version`
    2. Lance la suite intégrale de tests et la compilation du livrable autonome Single-File :
       `npm test && npm run build && npm run test:bundle`
    3. Exécute conjointement `compile_applet` et `lint_applet`, redémarre le serveur de développement et vérifie visuellement dans le navigateur (`playwright-cli`) l'onglet **Microsoft OneDrive** et l'onglet **Google Drive** dans la modale Stockage (zéro erreur console, mise en page nette).
  • Dans ton compte-rendu final :
    - Commence obligatoirement par `Version : v<ANCIENNE> -> v<NOUVELLE>`,
    - Résume les nouveautés mises en place,
    - Rappelle en 4 lignes les URL exactes de redirection (`Development App URL` et `Shared App URL`) à déclarer dans l'inscription SPA du portail Microsoft Entra si `VITE_ONEDRIVE_CLIENT_ID` n'est pas encore renseigné.
````
